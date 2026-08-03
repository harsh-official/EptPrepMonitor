import mongoose from 'mongoose';

const enrollmentSchema = new mongoose.Schema({
  studentId:  { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  courseId:   { type: mongoose.Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
  // 'withdrawn' is a student unenrolling themselves. It is a status rather than
  // a deleted row on purpose: auto-enrolment would immediately recreate a
  // deleted row for the default course, and keeping the row also lets a
  // re-enrol pick up where they left off.
  status:     { type: String, enum: ['pending', 'approved', 'rejected', 'withdrawn'], default: 'pending', index: true },
  requestedAt:{ type: Date, default: Date.now },
  resolvedAt: { type: Date, default: null },
  resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
}, { timestamps: true });

enrollmentSchema.index({ studentId: 1, status: 1 });

// A student can only be enrolled in a course once. Without this, concurrent
// auto-enrol upserts from a single page load could both insert, leaving the
// student duplicated in the rankings. Databases created before this index may
// already hold duplicates — run scripts/dedupe-enrollments.js once, otherwise
// the index build fails and the constraint silently never applies.
enrollmentSchema.index({ studentId: 1, courseId: 1 }, { unique: true });

export default mongoose.model('Enrollment', enrollmentSchema);
