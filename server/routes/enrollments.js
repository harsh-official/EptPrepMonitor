import express from 'express';
import Enrollment from '../models/Enrollment.js';
import Course from '../models/Course.js';
import { protect, requireRole } from '../middleware/auth.js';

const router = express.Router();
router.use(protect);

function safe(e) {
  const obj = e.toObject ? e.toObject() : { ...e };
  const { _id, __v, ...rest } = obj;
  return {
    id: String(_id),
    studentId: String(rest.studentId),
    courseId:  String(rest.courseId),
    resolvedBy: rest.resolvedBy ? String(rest.resolvedBy) : null,
    ...rest,
  };
}

// GET /api/enrollments?studentId=&courseId=&status=
router.get('/', async (req, res) => {
  const filter = {};
  if (req.user.role === 'student') filter.studentId = req.user._id;
  if (req.query.studentId) filter.studentId = req.query.studentId;
  if (req.query.courseId)  filter.courseId  = req.query.courseId;
  if (req.query.status)    filter.status    = req.query.status;
  const enrollments = await Enrollment.find(filter).sort({ requestedAt: -1 }).lean();
  res.json(enrollments.map(e => ({
    id: String(e._id),
    studentId: String(e.studentId),
    courseId:  String(e.courseId),
    status: e.status,
    requestedAt: e.requestedAt,
    resolvedAt:  e.resolvedAt,
    resolvedBy:  e.resolvedBy ? String(e.resolvedBy) : null,
  })));
});

// GET /api/enrollments/pending?courseId=  (faculty/admin)
router.get('/pending', requireRole('faculty', 'admin'), async (req, res) => {
  const filter = { status: 'pending' };
  if (req.query.courseId) filter.courseId = req.query.courseId;
  const enrollments = await Enrollment.find(filter)
    .populate('studentId', 'name email')
    .populate('courseId',  'name')
    .sort({ requestedAt: 1 });
  res.json(enrollments.map(e => {
    const obj = e.toObject();
    return {
      id:           String(obj._id),
      studentId:    String(obj.studentId._id),
      studentName:  obj.studentId.name,
      studentEmail: obj.studentId.email,
      courseId:     String(obj.courseId._id),
      courseName:   obj.courseId.name,
      status:       obj.status,
      requestedAt:  obj.requestedAt,
    };
  }));
});

// POST /api/enrollments/request
router.post('/request', async (req, res) => {
  try {
    const { courseId } = req.body;
    const studentId = req.user._id;

    const course = await Course.findById(courseId);
    if (!course) return res.status(404).json({ error: 'Course not found' });

    const existing = await Enrollment.findOne({ studentId, courseId, status: { $ne: 'rejected' } });
    if (existing) return res.status(409).json({ error: 'Enrollment already exists' });

    const hasApproved = await Enrollment.findOne({ studentId, status: 'approved' });
    const enrollment = await Enrollment.create({
      studentId,
      courseId,
      status:      hasApproved ? 'pending' : 'approved',
      requestedAt: new Date(),
      resolvedAt:  hasApproved ? null : new Date(),
      resolvedBy:  hasApproved ? null : req.user._id,
    });
    res.json({ success: true, enrollment: safe(enrollment), autoApproved: !hasApproved });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// PUT /api/enrollments/:id/approve  (faculty/admin)
router.put('/:id/approve', requireRole('faculty', 'admin'), async (req, res) => {
  const e = await Enrollment.findById(req.params.id);
  if (!e) return res.status(404).json({ error: 'Not found' });
  e.status     = 'approved';
  e.resolvedAt = new Date();
  e.resolvedBy = req.user._id;
  await e.save();
  res.json({ success: true });
});

// PUT /api/enrollments/:id/reject  (faculty/admin)
router.put('/:id/reject', requireRole('faculty', 'admin'), async (req, res) => {
  const e = await Enrollment.findById(req.params.id);
  if (!e) return res.status(404).json({ error: 'Not found' });
  e.status     = 'rejected';
  e.resolvedAt = new Date();
  e.resolvedBy = req.user._id;
  await e.save();
  res.json({ success: true });
});

export default router;
