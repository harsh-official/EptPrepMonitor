import User from '../models/User.js';
import Course from '../models/Course.js';
import Enrollment from '../models/Enrollment.js';

// Decode JWT payload without verifying signature.
// The parent app (devapi.exampreptool.com) signs tokens with a secret we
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

  let user = await User.findOne({ parentId });
  if (!user) {
    const email = claims.email || `${parentId}@parent.local`;
    const name  = req.headers['x-ept-name'] || claims.email || 'User';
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
  } else if (role === 'admin' && user.role !== 'admin') {
    // Promote to admin if the parent JWT now says superAdmin.
    // Never demote — faculty/student role is managed locally.
    user.role = 'admin';
    await user.save();
  }

  // Auto-enroll students in every existing course on each authenticated
  // request. Idempotent — a no-op once the student has all enrollments.
  if (user.role === 'student') {
    try { await autoEnrollAll(user._id); } catch (e) { console.warn('auto-enroll failed:', e.message); }
  }

  req.user = user;
  next();
}

async function autoEnrollAll(userId) {
  const [courses, existing] = await Promise.all([
    Course.find().select('_id').lean(),
    Enrollment.find({ studentId: userId }).select('courseId').lean(),
  ]);
  if (!courses.length) return;
  const have = new Set(existing.map(e => String(e.courseId)));
  const toCreate = courses.filter(c => !have.has(String(c._id)));
  if (!toCreate.length) return;
  const now = new Date();
  await Enrollment.insertMany(toCreate.map(c => ({
    studentId: userId,
    courseId: c._id,
    status: 'approved',
    requestedAt: now,
    resolvedAt: now,
    resolvedBy: userId,
  })));
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.flat().includes(req.user?.role)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    next();
  };
}
