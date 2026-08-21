import express from 'express';
import Course from '../models/Course.js';
import { protect, requireRole } from '../middleware/auth.js';
import { ah } from '../middleware/asyncHandler.js';
import { clearCourseSubjectCache } from './courseSubjects.js';
import { invalidateRankingsCache } from './students.js';
import { propagateCourseActivities } from '../services/activityPropagation.js';
import { recalcCourseScores } from '../services/enrollmentScore.js';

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

export { clearCache as clearCourseCache };

// GET /api/courses  — PUBLIC (used on signup to populate course dropdown)
router.get('/', ah(async (req, res) => {
  const cached = getCached('courses');
  if (cached) return res.json(cached);
  const courses = await Course.find().sort({ name: 1 }).lean();
  const result = courses.map(c => ({ id: String(c._id), ...c, _id: undefined, __v: undefined }));
  setCache('courses', result);
  res.json(result);
}));

// All write routes below require auth + admin role
router.use(protect);

// Validate + normalize an incoming default-activities list. Returns
// `undefined` when the caller didn't send the field (leave untouched),
// or a cleaned array (possibly empty → clears the per-course template).
function sanitizeDefaultActivities(raw) {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const cleaned = [];
  for (const a of raw.slice(0, 15)) {
    if (!a || typeof a !== 'object') continue;
    const label = String(a.label || '').trim().slice(0, 60);
    const max = Number(a.max);
    if (!label || !Number.isFinite(max) || max < 1 || max > 100) continue;
    let id = String(a.id || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
      || label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
      || ('act-' + (cleaned.length + 1));
    while (seen.has(id)) id = id + '-' + (cleaned.length + 1);
    seen.add(id);
    cleaned.push({ id, label, max: Math.round(max) });
  }
  return cleaned;
}

// POST /api/courses  (admin)
router.post('/', requireRole('admin'), async (req, res) => {
  try {
    const { id, name, description, threshold } = req.body;
    const defaultActivities = sanitizeDefaultActivities(req.body.defaultActivities);
    const applyToExisting = req.body.applyToExisting === true;
    let course = id ? await Course.findById(id).catch(() => null) : null;
    if (course) {
      Object.assign(course, { name, description, threshold });
      if (defaultActivities !== undefined) {
        course.defaultActivities = defaultActivities.length ? defaultActivities : undefined;
      }
      await course.save();
    } else {
      course = await Course.create({
        name, description, threshold,
        ...(defaultActivities && defaultActivities.length ? { defaultActivities } : {}),
      });
    }

    // Reinitialising every existing subject is a deliberate act, not something
    // that rides along with any save that happens to carry the template. The
    // caller must ask for it (the Settings "Apply to all" button does); merely
    // storing defaultActivities only affects subjects created from here on, so
    // per-subject edits made after a reinit are never quietly undone.
    let propagated;
    if (applyToExisting && defaultActivities && defaultActivities.length) {
      propagated = await propagateCourseActivities(String(course._id), defaultActivities);
      // Reinitialising the activity set clamps and drops values across every
      // subject in the course, so every denormalised score can move.
      await recalcCourseScores(String(course._id));
      // Rankings embed per-activity points, so their cache is stale now too.
      clearCourseSubjectCache();
      invalidateRankingsCache();
    }

    clearCache();
    res.json({ success: true, id: String(course._id), ...(propagated ? { propagated } : {}) });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// DELETE /api/courses/:id  (admin)
router.delete('/:id', requireRole('admin'), ah(async (req, res) => {
  await Course.findByIdAndDelete(req.params.id);
  clearCache();
  res.json({ success: true });
}));

export default router;

