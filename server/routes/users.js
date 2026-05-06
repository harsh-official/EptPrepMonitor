import express from 'express';
import User from '../models/User.js';
import { protect, requireRole } from '../middleware/auth.js';

const router = express.Router();
router.use(protect);

function safe(u) {
  const obj = u.toObject ? u.toObject() : { ...u };
  const { _id, password, __v, ...rest } = obj;
  return { id: String(_id), ...rest };
}

// PUT /api/users/profile  (own profile; admin may update any via ?userId=)
router.put('/profile', async (req, res) => {
  const targetId = (req.user.role === 'admin' && req.query.userId) ? req.query.userId : req.user._id;
  // Never allow role escalation via profile update
  const { role, password, ...safe } = req.body;
  await User.findByIdAndUpdate(targetId, safe, { new: true });
  res.json({ success: true });
});

// PUT /api/users/settings
router.put('/settings', async (req, res) => {
  const targetId = (req.user.role === 'admin' && req.query.userId) ? req.query.userId : req.user._id;
  await User.findByIdAndUpdate(targetId, { settings: req.body });
  res.json({ success: true });
});

// PUT /api/users/streak
router.put('/streak', async (req, res) => {
  const targetId = (req.user.role === 'admin' && req.query.userId) ? req.query.userId : req.user._id;
  await User.findByIdAndUpdate(targetId, { streak: req.body });
  res.json({ success: true });
});

// GET /api/users/:id  (admin only — get any user)
router.get('/:id', requireRole('admin'), async (req, res) => {
  const user = await User.findById(req.params.id).select('-password');
  if (!user) return res.status(404).json({ error: 'Not found' });
  res.json(safe(user));
});

export default router;
