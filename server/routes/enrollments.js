import express from 'express';
import mongoose from 'mongoose';
import Enrollment from '../models/Enrollment.js';
import Course from '../models/Course.js';
import { protect } from '../middleware/auth.js';
import { ah } from '../middleware/asyncHandler.js';
import { invalidateRankingsCache } from './students.js';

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
      // Covers re-enrolling after a withdrawal — the row is reused, so the
      // subjects and points from the first enrolment are still attached.
      if (existing.status !== 'approved') {
        existing.status     = 'approved';
        existing.resolvedAt = new Date();
        existing.resolvedBy = req.user._id;
        await existing.save();
        invalidateRankingsCache();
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
    invalidateRankingsCache();
    res.json({ success: true, enrollment: safe(enrollment), autoApproved: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/enrollments/withdraw — student unenrols themselves from a course.
// Admins may act for a student via { studentId }.
//
// The row is marked withdrawn rather than deleted. Deleting it would not stick:
// auto-enrolment recreates a missing row for the default course on the very
// next request. Keeping it also preserves the student's subjects and points, so
// re-enrolling later resumes instead of starting over.
router.post('/withdraw', ah(async (req, res) => {
  const { courseId } = req.body;
  if (!courseId || !mongoose.isValidObjectId(courseId)) {
    return res.status(400).json({ error: 'A valid courseId is required' });
  }

  const isAdmin = req.user.role === 'admin';
  const studentId = (isAdmin && req.body.studentId && mongoose.isValidObjectId(req.body.studentId))
    ? req.body.studentId
    : req.user._id;

  const enrollment = await Enrollment.findOne({ studentId, courseId });
  if (!enrollment) return res.status(404).json({ error: 'You are not enrolled in that course' });

  if (enrollment.status !== 'withdrawn') {
    enrollment.status     = 'withdrawn';
    enrollment.resolvedAt = new Date();
    enrollment.resolvedBy = req.user._id;
    await enrollment.save();
    invalidateRankingsCache();
  }
  res.json({ success: true, enrollment: safe(enrollment) });
}));

export default router;
