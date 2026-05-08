import express from 'express';
import Subject from '../models/Subject.js';
import { protect, requireRole } from '../middleware/auth.js';

const router = express.Router();
router.use(protect);

function safe(s) {
  const obj = s.toObject ? s.toObject() : { ...s };
  const { _id, __v, userId, ...rest } = obj;
  return { id: String(_id), ...rest };
}

// GET /api/subjects?courseId=...
router.get('/', async (req, res) => {
  const filter = { userId: req.user._id };
  if (req.query.courseId) filter.courseId = req.query.courseId;
  const subjects = await Subject.find(filter).lean();
  res.json(subjects.map(s => ({ id: String(s._id), ...s, _id: undefined, __v: undefined, userId: undefined })));
});

// POST /api/subjects  (create or update)
router.post('/', async (req, res) => {
  try {
    const { id, name, color, isCustom, courseId, activities } = req.body;
    const targetUserId = req.body.userId || req.user._id;

    const isFacultyOrAdmin = ['faculty', 'admin'].includes(req.user.role);
    if (!isFacultyOrAdmin && String(targetUserId) !== String(req.user._id)) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    let subject = id ? await Subject.findById(id).catch(() => null) : null;
    if (subject) {
      Object.assign(subject, { name, color, isCustom, courseId, activities });
      await subject.save();
    } else {
      subject = await Subject.create({ userId: targetUserId, name, color, isCustom, courseId, activities });
    }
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

    const isFacultyOrAdmin = ['faculty', 'admin'].includes(req.user.role);
    if (!isFacultyOrAdmin && String(subject.userId) !== String(req.user._id)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    await subject.deleteOne();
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
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

export default router;
