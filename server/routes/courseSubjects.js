import express from 'express';
import mongoose from 'mongoose';
import CourseSubject from '../models/CourseSubject.js';
import Subject from '../models/Subject.js';
import Enrollment from '../models/Enrollment.js';
import { protect, requireRole } from '../middleware/auth.js';
import { ah } from '../middleware/asyncHandler.js';
import { propagateSubjectActivities } from '../services/activityPropagation.js';
import { recalcCourseScores } from '../services/enrollmentScore.js';
import { invalidateRankingsCache } from './students.js';

const router = express.Router();
router.use(protect);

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

// Exported so other routes that mutate course subjects (e.g. a course's
// default-activity template) can drop this cache too.
export { clearCache as clearCourseSubjectCache };

function safe(t) {
  const obj = t.toObject ? t.toObject() : { ...t };
  const { _id, __v, ...rest } = obj;
  return { id: String(_id), ...rest };
}

// GET /api/course-subjects?courseId=...  — any authenticated user
router.get('/', ah(async (req, res) => {
  const courseId = req.query.courseId || '';
  const cacheKey = `cs:${courseId}`;
  const cached = getCached(cacheKey);
  if (cached) return res.json(cached);

  const filter = {};
  if (courseId) filter.courseId = courseId;
  const templates = await CourseSubject.find(filter).lean();
  const result = templates.map(t => ({ id: String(t._id), ...t, _id: undefined, __v: undefined }));
  setCache(cacheKey, result);
  res.json(result);
}));

// GET /api/course-subjects/:id
router.get('/:id', ah(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' });
  const t = await CourseSubject.findById(req.params.id).lean();
  if (!t) return res.status(404).json({ error: 'Not found' });
  res.json({ id: String(t._id), ...t, _id: undefined, __v: undefined });
}));

// POST /api/course-subjects  (admin) — create or update template, then propagate
router.post('/', requireRole('admin'), async (req, res) => {
  try {
    const { id, name, color, courseId, activities } = req.body;
    if (!name || !courseId) return res.status(400).json({ error: 'name and courseId required' });

    let template = id ? await CourseSubject.findById(id).catch(() => null) : null;
    if (template) {
      Object.assign(template, { name, color, courseId, activities });
      await template.save();
    } else {
      template = await CourseSubject.create({ name, color, courseId, activities });
    }

    // Students who already have this subject keep their copy — refresh its
    // activity list so an admin edit isn't invisible to them. Earned points
    // survive for activities whose id is unchanged.
    if (Array.isArray(activities) && activities.length) {
      await propagateSubjectActivities(courseId, name, activities);
      // Dropping an activity, or lowering its max, takes points away from
      // every student who had scored under it — so every denormalised score
      // in the course can move.
      await recalcCourseScores(courseId);
      invalidateRankingsCache();
    }

    // Propagate to all enrolled students who don't have this subject yet.
    // Enrollment.courseId is an ObjectId; skip propagation for non-ObjectId courseIds.
    if (!mongoose.isValidObjectId(courseId)) {
      clearCache();
      return res.json({ success: true, id: String(template._id) });
    }
    const enrolled = await Enrollment.find({ courseId, status: 'approved' }).select('studentId');
    const studentIds = enrolled.map(e => e.studentId);
    if (studentIds.length) {
      const existing = await Subject.find({
        userId: { $in: studentIds },
        courseId,
        name,
      }).select('userId');
      const haveIt = new Set(existing.map(s => String(s.userId)));
      const toCreate = studentIds
        .filter(uid => !haveIt.has(String(uid)))
        .map(uid => ({
          userId: uid,
          courseId,
          name,
          color: color || '#818cf8',
          isCustom: false,
          activities: (activities || []).map(a => ({ ...a, value: 0 })),
        }));
      if (toCreate.length) await Subject.insertMany(toCreate);
    }

    clearCache();
    // New copies start at zero points, but a student may have had no enrolment
    // score written yet — keep the two in step either way.
    await recalcCourseScores(courseId);
    res.json({ success: true, id: String(template._id) });
  } catch (err) {
    if (err?.code === 11000) {
      return res.status(409).json({ error: 'Subject with this name already exists for this course' });
    }
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// DELETE /api/course-subjects/:id  (admin) — delete template + all student copies
router.delete('/:id', requireRole('admin'), async (req, res) => {
  try {
    const template = await CourseSubject.findById(req.params.id);
    if (!template) return res.status(404).json({ error: 'Not found' });
    await Subject.deleteMany({ courseId: template.courseId, name: template.name });
    await template.deleteOne();
    clearCache();
    // A whole subject's worth of points just disappeared for every student.
    await recalcCourseScores(template.courseId);
    invalidateRankingsCache();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

export default router;
