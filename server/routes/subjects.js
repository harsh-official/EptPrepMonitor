import express from 'express';
import mongoose from 'mongoose';
import Subject from '../models/Subject.js';
import { protect, requireRole } from '../middleware/auth.js';
import { ah } from '../middleware/asyncHandler.js';
import { invalidateRankingsCache } from './students.js';
import { syncTemplatesForStudent } from '../services/subjectSync.js';
import { recalcEnrollmentScore } from '../services/enrollmentScore.js';

const router = express.Router();
router.use(protect);

const MAX_ACTIVITIES = 40;

// Normalise the activity array a client sent for a subject.
//
// Values used to be written through verbatim, so anyone could POST
// { value: 999999 } for their own subject and sit at the top of the
// leaderboard — the totals the rankings are built from come straight out of
// this field. Non-admins additionally cannot restructure a subject: the label
// and max of an existing activity are admin-owned (they come from the course
// template), so for a known activity id only `value` is taken and it is
// clamped to the stored max.
function sanitizeActivities(incoming, existing, isAdmin) {
  if (!Array.isArray(incoming)) return null;
  const stored = new Map((existing?.activities || []).map(a => [String(a.id), a]));
  const seen = new Set();
  const out = [];

  for (const a of incoming.slice(0, MAX_ACTIVITIES)) {
    if (!a || typeof a !== 'object') continue;
    const id = String(a.id || '').trim();
    if (!id || seen.has(id)) continue;

    const prev = stored.get(id);
    // A non-admin may only ever touch activities that already exist, and only
    // their value. Anything new or renamed is dropped.
    if (!isAdmin && existing && !prev) continue;

    const label = String((!isAdmin && prev ? prev.label : a.label) || '').trim().slice(0, 60);
    if (!label) continue;

    const rawMax = Number(!isAdmin && prev ? prev.max : a.max);
    if (!Number.isFinite(rawMax)) continue;
    const max = Math.min(Math.max(Math.round(rawMax), 1), 100);

    const rawValue = Number(a.value);
    const value = Number.isFinite(rawValue) ? Math.min(Math.max(Math.round(rawValue), 0), max) : 0;

    seen.add(id);
    out.push({ id, label, max, value });
  }

  // A non-admin update must not silently drop activities it left out of the
  // payload — keep the stored ones it did not mention.
  if (!isAdmin && existing) {
    for (const [id, prev] of stored) {
      if (!seen.has(id)) out.push({ id, label: prev.label, max: prev.max, value: prev.value });
    }
  }
  return out;
}

function safe(s) {
  const obj = s.toObject ? s.toObject() : { ...s };
  const { _id, __v, userId, ...rest } = obj;
  return { id: String(_id), ...rest };
}

// GET /api/subjects?courseId=...
router.get('/', ah(async (req, res) => {
  const filter = { userId: req.user._id };
  if (req.query.courseId) filter.courseId = req.query.courseId;
  if (req.user.role === 'student') {
    await syncTemplatesForStudent(req.user._id, req.query.courseId);
  }
  const subjects = await Subject.find(filter).lean();
  res.json(subjects.map(s => ({ id: String(s._id), ...s, _id: undefined, __v: undefined, userId: undefined })));
}));

// POST /api/subjects  (create or update)
router.post('/', async (req, res) => {
  try {
    const { id, name, color, isCustom, courseId, activities } = req.body;
    const targetUserId = req.body.userId || req.user._id;

    const isAdmin = req.user.role === 'admin';
    if (!isAdmin && String(targetUserId) !== String(req.user._id)) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    let subject = id ? await Subject.findById(id).catch(() => null) : null;
    // The id in the body names an arbitrary document — without this check a
    // student could pass someone else's subject id and overwrite their points.
    if (subject && !isAdmin && String(subject.userId) !== String(req.user._id)) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const cleanActivities = sanitizeActivities(activities, subject, isAdmin);
    if (!cleanActivities) return res.status(400).json({ error: 'Invalid activities' });

    if (subject) {
      Object.assign(subject, { name, color, isCustom, courseId, activities: cleanActivities });
      await subject.save();
    } else {
      subject = await Subject.create({
        userId: targetUserId, name, color, isCustom, courseId, activities: cleanActivities,
      });
    }

    // The leaderboard reads a denormalised score off the enrolment row, so it
    // has to move with the points that just changed.
    await recalcEnrollmentScore(targetUserId, subject.courseId);

    // An admin editing someone else's progress expects to see it in the
    // rankings straight away. Self-saves deliberately do not clear the cache:
    // every student saving on every slider drag would leave it permanently
    // cold and push the expensive recompute onto whoever loads next.
    if (isAdmin && String(targetUserId) !== String(req.user._id)) invalidateRankingsCache();

    res.json({ success: true, id: String(subject._id) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// DELETE /api/subjects/:id
router.delete('/:id', async (req, res) => {
  try {
    const subject = await Subject.findById(req.params.id);
    if (!subject) return res.status(404).json({ error: 'Not found' });

    const isAdmin = req.user.role === 'admin';
    if (!isAdmin && String(subject.userId) !== String(req.user._id)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    const { userId, courseId } = subject;
    await subject.deleteOne();
    await recalcEnrollmentScore(userId, courseId);
    invalidateRankingsCache();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/subjects/:id/activities  (admin only)
router.post('/:id/activities', requireRole('admin'), async (req, res) => {
  try {
    const subject = await Subject.findById(req.params.id);
    if (!subject) return res.status(404).json({ error: 'Not found' });
    const { label, max } = req.body;
    const id = String(label || '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    subject.activities.push({ id, label, max: Number(max), value: 0 });
    await subject.save();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// PUT /api/subjects/:id/activities/:actId  (admin only)
router.put('/:id/activities/:actId', requireRole('admin'), async (req, res) => {
  try {
    const subject = await Subject.findById(req.params.id);
    if (!subject) return res.status(404).json({ error: 'Not found' });
    const act = subject.activities.find(a => a.id === req.params.actId);
    if (!act) return res.status(404).json({ error: 'Activity not found' });
    if (req.body.label !== undefined) act.label = req.body.label;
    if (req.body.max  !== undefined) act.max   = Number(req.body.max);
    await subject.save();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// DELETE /api/subjects/:id/activities/:actId  (admin only)
router.delete('/:id/activities/:actId', requireRole('admin'), async (req, res) => {
  try {
    const subject = await Subject.findById(req.params.id);
    if (!subject) return res.status(404).json({ error: 'Not found' });
    if (subject.activities.length <= 1) {
      return res.status(400).json({ error: 'Must keep at least one activity' });
    }
    subject.activities = subject.activities.filter(a => a.id !== req.params.actId);
    await subject.save();
    // Removing an activity removes the points scored under it.
    await recalcEnrollmentScore(subject.userId, subject.courseId);
    invalidateRankingsCache();
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

export default router;
