import User from '../models/User.js';
import Course from '../models/Course.js';
import Enrollment from '../models/Enrollment.js';

// ── Auth user cache — avoids 2-3 MongoDB Atlas roundtrips per request ──
const _userCache    = new Map();
const USER_CACHE_TTL = 60_000; // 60 seconds

// Decode JWT payload without verifying signature.
// The parent app (api.exampreptool.com) signs tokens with a secret we
// don't have, and exposes no /me endpoint to verify against. We trust the
// claims after checking exp. Known limitation: see CLAUDE.md / handoff notes.
function decodeJwt(token) {
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Malformed token');
  const payload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
  const pad = payload.length % 4 === 0 ? '' : '='.repeat(4 - (payload.length % 4));
  const json = Buffer.from(payload + pad, 'base64').toString('utf8');
  return JSON.parse(json);
}

function mapRole(claims, headers) {
  if (claims.role === 'superAdmin' || headers['x-ept-role'] === 'admin') return 'admin';
  return 'student';
}

export async function protect(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Not authenticated' });
  }
  const token = header.slice(7);

  let claims;
  try {
    claims = decodeJwt(token);
  } catch {
    return res.status(401).json({ error: 'Invalid token' });
  }
  if (!claims.id) return res.status(401).json({ error: 'Token missing user id' });
  if (claims.exp && claims.exp * 1000 < Date.now() && claims.exp < 1e12) {
    return res.status(401).json({ error: 'Token expired' });
  }

  const role = mapRole(claims, req.headers);
  const parentId = String(claims.id);

  // ── In-memory user cache (avoids Atlas roundtrip on every request) ──
  const cached = _userCache.get(parentId);
  if (cached && cached.expiresAt > Date.now()) {
    req.user = cached.user;
    return next();
  }

  let user = await User.findOne({ parentId });
  if (!user) {
    const email = claims.email || `${parentId}@parent.local`;
    const name  = req.headers['x-ept-name'] || claims.name || (claims.email ? claims.email.split('@')[0] : '') || 'User';
    try {
      user = await User.create({ parentId, email, name, role });
    } catch (err) {
      // Race or pre-existing row with same email — attach parentId and reuse.
      if (err?.code === 11000) {
        user = await User.findOneAndUpdate(
          { email },
          { $set: { parentId }, $setOnInsert: { name, role } },
          { new: true, upsert: true },
        );
      } else {
        return res.status(500).json({ error: 'Auth provisioning failed' });
      }
    }
  } else {
    // Fix existing users whose name was stored as their email address.
    const betterName = req.headers['x-ept-name'] || claims.name;
    if (betterName && user.name && user.name.includes('@')) {
      user.name = betterName;
      await user.save();
    }
    if (role === 'admin' && user.role !== 'admin') {
      // Promote to admin if the parent JWT now says superAdmin.
      // Never demote — faculty/student role is managed locally.
      user.role = 'admin';
      await user.save();
    }
  }

  // Auto-enroll students in the default course (GATE CS) once per cache cycle.
  if (user.role === 'student') {
    try { await autoEnrollDefault(user._id); } catch (e) { console.warn('auto-enroll failed:', e.message); }
  }

  // Cache user for 60 seconds — eliminates 2-3 Atlas queries per page navigation
  _userCache.set(parentId, { user, expiresAt: Date.now() + USER_CACHE_TTL });

  req.user = user;
  next();
}

const DEFAULT_COURSE_NAME = 'GATE CS';

async function autoEnrollDefault(userId) {
  // Match the canonical default course by name (case-insensitive). If it
  // doesn't exist yet (e.g. fresh DB before admin seeds), do nothing.
  const course = await Course.findOne({
    name: { $regex: `^${DEFAULT_COURSE_NAME}$`, $options: 'i' },
  }).select('_id').lean();
  if (!course) return;

  const exists = await Enrollment.findOne({ studentId: userId, courseId: course._id }).select('_id').lean();
  if (exists) return;

  const now = new Date();
  await Enrollment.create({
    studentId: userId,
    courseId: course._id,
    status: 'approved',
    requestedAt: now,
    resolvedAt: now,
    resolvedBy: userId,
  });
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.flat().includes(req.user?.role)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    next();
  };
}
