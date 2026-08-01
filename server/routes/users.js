import express from 'express';
import mongoose from 'mongoose';
import User from '../models/User.js';
import { protect, requireRole, invalidateUserCache } from '../middleware/auth.js';
import { ah } from '../middleware/asyncHandler.js';

const router = express.Router();
router.use(protect);

function safeUser(u) {
  const obj = u.toObject ? u.toObject() : { ...u };
  const { _id, password, __v, ...rest } = obj;
  return { id: String(_id), ...rest };
}

// Fields a profile update is allowed to touch. Everything else in the body is
// dropped: the handler used to pass req.body through minus role/password, which
// let anyone rewrite their own parentId, email, progress or streak — parentId
// is what auth resolves the session by, so it must never be client-writable.
const PROFILE_FIELDS = ['name', 'phone', 'rollNo', 'enrollmentNo'];

function pick(body, fields) {
  const out = {};
  for (const f of fields) {
    if (body?.[f] !== undefined) out[f] = body[f];
  }
  return out;
}

// Resolve the row to write to. Admins may target another user via ?userId=.
function targetIdFor(req) {
  if (req.user.role === 'admin' && req.query.userId && mongoose.isValidObjectId(req.query.userId)) {
    return req.query.userId;
  }
  return req.user._id;
}

// PUT /api/users/profile  (own profile; admin may update any via ?userId=)
router.put('/profile', ah(async (req, res) => {
  const targetId = targetIdFor(req);
  const updates = pick(req.body, PROFILE_FIELDS);
  const updated = await User.findByIdAndUpdate(targetId, updates, { new: true });
  if (!updated) return res.status(404).json({ error: 'Not found' });
  invalidateUserCache(updated.parentId);
  res.json({ success: true });
}));

// PUT /api/users/settings
router.put('/settings', ah(async (req, res) => {
  const targetId = targetIdFor(req);
  const updated = await User.findByIdAndUpdate(targetId, { settings: req.body }, { new: true });
  if (!updated) return res.status(404).json({ error: 'Not found' });
  invalidateUserCache(updated.parentId);
  res.json({ success: true });
}));

// PUT /api/users/streak
router.put('/streak', ah(async (req, res) => {
  const targetId = targetIdFor(req);
  const updated = await User.findByIdAndUpdate(targetId, { streak: req.body }, { new: true });
  if (!updated) return res.status(404).json({ error: 'Not found' });
  invalidateUserCache(updated.parentId);
  res.json({ success: true });
}));

// GET /api/users/:id  (admin only — get any user)
router.get('/:id', requireRole('admin'), ah(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' });
  const user = await User.findById(req.params.id).select('-password');
  if (!user) return res.status(404).json({ error: 'Not found' });
  res.json(safeUser(user));
}));

export default router;
