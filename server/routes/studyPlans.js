import express from 'express';
import StudyPlan from '../models/StudyPlan.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();
router.use(protect);

function safe(p) {
  const obj = p.toObject ? p.toObject() : { ...p };
  const { _id, __v, userId, ...rest } = obj;
  return { id: String(_id), ...rest };
}

// GET /api/study-plans?date=YYYY-MM-DD
router.get('/', async (req, res) => {
  const filter = { userId: req.user._id };
  if (req.query.date) filter.date = req.query.date;
  const plans = await StudyPlan.find(filter).sort({ date: 1, startTime: 1 }).lean();
  res.json(plans.map(p => ({ id: String(p._id), ...p, _id: undefined, __v: undefined, userId: undefined })));
});

// POST /api/study-plans  (create or update)
router.post('/', async (req, res) => {
  try {
    const { id, date, subject, topic, type, startTime, endTime, completed } = req.body;
    let plan = id ? await StudyPlan.findById(id).catch(() => null) : null;
    if (plan && String(plan.userId) !== String(req.user._id)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    if (plan) {
      Object.assign(plan, { date, subject, topic, type, startTime, endTime, completed });
      await plan.save();
    } else {
      plan = await StudyPlan.create({ userId: req.user._id, date, subject, topic, type, startTime, endTime, completed });
    }
    res.json({ success: true, id: String(plan._id) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// DELETE /api/study-plans/:id
router.delete('/:id', async (req, res) => {
  try {
    const plan = await StudyPlan.findById(req.params.id);
    if (plan && String(plan.userId) !== String(req.user._id)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    await StudyPlan.findByIdAndDelete(req.params.id);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

export default router;
