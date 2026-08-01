import express from 'express';
import mongoose from 'mongoose';
import Enrollment from '../models/Enrollment.js';
import Course from '../models/Course.js';
import { protect } from '../middleware/auth.js';
import { ah } from '../middleware/asyncHandler.js';

const router = express.Router();
router.use(protect);

function safe(e) {
  const obj = e.toObject ? e.toObject() : { ...e };
  const { _id, __v, ...rest } = obj;
  // Spread first: the ObjectId fields in `rest` would otherwise overwrite the
  // string versions below and undo the conversion.
  return {
    ...rest,
    id: String(_id),
    studentId: String(rest.studentId),
    courseId:  String(rest.courseId),
    resolvedBy: rest.resolvedBy ? String(rest.resolvedBy) : null,
  };
}

// GET /api/enrollments?studentId=&courseId=&status=
router.get('/', ah(async (req, res) => {
  const filter = {};
  if (req.query.courseId && mongoose.isValidObjectId(req.query.courseId)) {
    filter.courseId = req.query.courseId;
  }
  if (req.query.status) filter.status = req.query.status;
  // Apply the ownership guard LAST. It used to come first, so a student could
  // pass ?studentId=<someone else> and read another student's enrollments.
  if (req.user.role === 'student') {
    filter.studentId = req.user._id;
  } else if (req.query.studentId && mongoose.isValidObjectId(req.query.studentId)) {
    filter.studentId = req.query.studentId;
  }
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
}));

// POST /api/enrollments/request — auto-approves every course for the student.
router.post('/request', async (req, res) => {
  try {
    const { courseId } = req.body;
    const studentId = req.user._id;

    const course = await Course.findById(courseId);
    if (!course) return res.status(404).json({ error: 'Course not found' });

    const existing = await Enrollment.findOne({ studentId, courseId });
    if (existing) {
      // Already enrolled — make sure it's approved (idempotent) and return it.
      if (existing.status !== 'approved') {
        existing.status     = 'approved';
        existing.resolvedAt = new Date();
        existing.resolvedBy = req.user._id;
        await existing.save();
      }
      return res.json({ success: true, enrollment: safe(existing), autoApproved: true });
    }

    const enrollment = await Enrollment.create({
      studentId,
      courseId,
      status:      'approved',
      requestedAt: new Date(),
      resolvedAt:  new Date(),
      resolvedBy:  req.user._id,
    });
    res.json({ success: true, enrollment: safe(enrollment), autoApproved: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

export default router;
