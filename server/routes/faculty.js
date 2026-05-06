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

// GET /api/faculty  (faculty + admin)
router.get('/', requireRole('faculty', 'admin'), async (req, res) => {
  const faculty = await User.find({ role: 'faculty' }).select('-password').sort({ name: 1 });
  res.json(faculty.map(safe));
});

// POST /api/faculty  (admin only — creates a faculty account)
router.post('/', requireRole('admin'), async (req, res) => {
  try {
    const { name, email, courseIds = [], password = 'changeme123' } = req.body;
    const faculty = await User.create({
      name,
      email: email.toLowerCase(),
      password,
      role: 'faculty',
      courseIds,
    });
    res.status(201).json({ success: true, faculty: safe(faculty) });
  } catch (err) {
    if (err.code === 11000) return res.status(409).json({ error: 'Email already in use' });
    res.status(500).json({ error: 'Server error' });
  }
});

// DELETE /api/faculty/:id  (admin only)
router.delete('/:id', requireRole('admin'), async (req, res) => {
  await User.findByIdAndDelete(req.params.id);
  res.json({ success: true });
});

export default router;
