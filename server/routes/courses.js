import express from 'express';
import Course from '../models/Course.js';
import { protect, requireRole } from '../middleware/auth.js';

const router = express.Router();

// GET /api/courses  — PUBLIC (used on signup to populate course dropdown)
router.get('/', async (req, res) => {
  const courses = await Course.find().sort({ name: 1 }).lean();
  res.json(courses.map(c => ({ id: String(c._id), ...c, _id: undefined, __v: undefined })));
});

// All write routes below require auth + admin role
router.use(protect);

// POST /api/courses  (admin)
router.post('/', requireRole('admin'), async (req, res) => {
  try {
    const { id, name, description, threshold } = req.body;
    let course = id ? await Course.findById(id).catch(() => null) : null;
    if (course) {
      Object.assign(course, { name, description, threshold });
      await course.save();
    } else {
      course = await Course.create({ name, description, threshold });
    }
    res.json({ success: true, id: String(course._id) });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// DELETE /api/courses/:id  (admin)
router.delete('/:id', requireRole('admin'), async (req, res) => {
  await Course.findByIdAndDelete(req.params.id);
  res.json({ success: true });
});

export default router;
