import User from '../models/User.js';
import Course from '../models/Course.js';
import Enrollment from '../models/Enrollment.js';
import { ah } from './asyncHandler.js';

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

// Role comes from the parent's signed token and nothing else.
//
// This used to also accept an X-EPT-Role: admin request header, which the
// client filled in from localStorage. Anyone could send that header with their
// own token and be promoted — permanently, because the promotion below writes
// to the database and there was no matching demotion. It also leaked between
// people sharing a browser: the header survived from an admin's session into
// the next person's, and their account was promoted for real.
function mapRole(claims) {
  return claims.role === 'superAdmin' ? 'admin' : 'student';
}

async function protectInner(req, res, next) {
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
  // exp is seconds by the spec, but some issuers emit milliseconds. Normalise
  // instead of skipping the check — the old guard bailed out on ms timestamps,
  // so those tokens never expired at all.
  if (claims.exp) {
    const expMs = claims.exp < 1e12 ? claims.exp * 1000 : claims.exp;
    if (expMs < Date.now()) return res.status(401).json({ error: 'Token expired' });
  }

  const role = mapRole(claims);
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
      // Promote when the parent's signed token says superAdmin.
      user.role = 'admin';
      await user.save();
    }
    // Deliberately no automatic demotion. The token is the only role signal we
    // have, and demoting on a token that merely omits the claim would lock out
    // every admin if the parent ever stops sending it. Accounts wrongly
    // promoted by the old header path have to be corrected explicitly:
    //   node scripts/set-role.js --list
    //   node scripts/set-role.js --email someone@example.com --role student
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

export const protect = ah(protectInner);

// Drop a user from the auth cache after their row changes, so /api/me doesn't
// serve the pre-edit name or settings for the rest of the TTL.
export function invalidateUserCache(parentId) {
  if (parentId) _userCache.delete(String(parentId));
  else _userCache.clear();
}

const DEFAULT_COURSE_NAME = 'GATE CS';

async function autoEnrollDefault(userId) {
  // Match the canonical default course by name (case-insensitive). If it
  // doesn't exist yet (e.g. fresh DB before admin seeds), do nothing.
  const course = await Course.findOne({
    name: { $regex: `^${DEFAULT_COURSE_NAME}$`, $options: 'i' },
  }).select('_id').lean();
  if (!course) return;

  // A single page load fires several API calls at once, and each one runs this.
  // find-then-create let them all miss and all insert — one student ended up
  // with three enrollment rows, so they appeared three times in the rankings.
  // A single upsert collapses the race into one row.
  const now = new Date();
  try {
    await Enrollment.updateOne(
      { studentId: userId, courseId: course._id },
      { $setOnInsert: {
          studentId: userId,
          courseId: course._id,
          status: 'approved',
          requestedAt: now,
          resolvedAt: now,
          resolvedBy: userId,
      } },
      { upsert: true },
    );
  } catch (err) {
    // The unique index rejected a concurrent insert — the row exists, which is
    // all we wanted. Anything else is a real failure.
    if (err?.code !== 11000) throw err;
  }
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.flat().includes(req.user?.role)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    next();
  };
}
