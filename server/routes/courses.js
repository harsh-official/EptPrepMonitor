import express from 'express';
import Course from '../models/Course.js';
import { protect, requireRole } from '../middleware/auth.js';

const router = express.Router();

// ── Server-side response cache ──
const _cache = new Map();
const CACHE_TTL = 120_000; // 2 minutes

function getCached(key) {
  const hit = _cache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.data;
  return null;
}
function setCache(key, data) { _cache.set(key, { data, expiresAt: Date.now() + CACHE_TTL }); }
function clearCache() { _cache.clear(); }

// GET /api/courses  — PUBLIC (used on signup to populate course dropdown)
router.get('/', async (req, res) => {
  const cached = getCached('courses');
  if (cached) return res.json(cached);
  const courses = await Course.find().sort({ name: 1 }).lean();
  const result = courses.map(c => ({ id: String(c._id), ...c, _id: undefined, __v: undefined }));
  setCache('courses', result);
  res.json(result);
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
    clearCache();
    res.json({ success: true, id: String(course._id) });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// DELETE /api/courses/:id  (admin)
router.delete('/:id', requireRole('admin'), async (req, res) => {
  await Course.findByIdAndDelete(req.params.id);
  clearCache();
  res.json({ success: true });
});

export default router;

