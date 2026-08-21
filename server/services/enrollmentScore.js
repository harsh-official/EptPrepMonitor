// Keeps Enrollment.totalPoints in step with the Subject documents it summarises.
//
// The number is derived data — Subject.activities[].value is the source of
// truth — so everything here is idempotent and safe to re-run. If the two ever
// drift (a script writing subjects directly, a restore from backup), running
// backfillAllScores() puts them back in agreement.
//
// Call recalcEnrollmentScore after any write that can move one student's total,
// and recalcCourseScores after a bulk edit that can move many.

import mongoose from 'mongoose';
import Subject from '../models/Subject.js';
import Enrollment from '../models/Enrollment.js';

function toObjectId(value) {
  if (value instanceof mongoose.Types.ObjectId) return value;
  return mongoose.isValidObjectId(value) ? new mongoose.Types.ObjectId(String(value)) : null;
}

/**
 * Recompute one student's score in one course.
 * No-op when the ids are unusable or there is no enrolment row to write to.
 */
export async function recalcEnrollmentScore(userId, courseId) {
  const uid = toObjectId(userId);
  const cid = toObjectId(courseId);
  // Subject.courseId is a string, Enrollment.courseId an ObjectId. Courses
  // created before that split have non-ObjectId ids and simply have no
  // enrolment row to update.
  if (!uid || !cid) return null;

  const [agg] = await Subject.aggregate([
    { $match: { userId: uid, courseId: String(courseId) } },
    { $group: { _id: null, total: { $sum: { $sum: '$activities.value' } } } },
  ]);
  const totalPoints = Number(agg?.total) || 0;

  await Enrollment.updateOne(
    { studentId: uid, courseId: cid },
    { $set: { totalPoints, pointsUpdatedAt: new Date() } },
  );
  return totalPoints;
}

/**
 * Recompute every student's score in one course. Used after a bulk edit —
 * an activity removed from a course template, or a subject deleted — where
 * thousands of totals move at once.
 */
export async function recalcCourseScores(courseId) {
  const cid = toObjectId(courseId);
  if (!cid) return 0;

  const totals = await Subject.aggregate([
    { $match: { courseId: String(courseId) } },
    { $group: { _id: '$userId', total: { $sum: { $sum: '$activities.value' } } } },
  ]);
  const byUser = new Map(totals.map(t => [String(t._id), Number(t.total) || 0]));

  // Enrolled students with no subjects at all are absent from the aggregation
  // and must still be reset to zero, so drive the writes off the enrolments.
  const enrollments = await Enrollment.find({ courseId: cid }).select('studentId totalPoints').lean();
  const now = new Date();
  const ops = [];
  for (const e of enrollments) {
    const totalPoints = byUser.get(String(e.studentId)) || 0;
    if (totalPoints === (Number(e.totalPoints) || 0)) continue;   // nothing to write
    ops.push({
      updateOne: {
        filter: { _id: e._id },
        update: { $set: { totalPoints, pointsUpdatedAt: now } },
      },
    });
  }
  return writeInBatches(ops);
}

/**
 * Rebuild every score from the subjects. Safe to run on a live database.
 * @returns {Promise<number>} number of enrolment rows corrected.
 */
export async function backfillAllScores() {
  const totals = await Subject.aggregate([
    { $group: { _id: { userId: '$userId', courseId: '$courseId' }, total: { $sum: { $sum: '$activities.value' } } } },
  ]);
  const byPair = new Map(totals.map(t => [`${t._id.userId}::${t._id.courseId}`, Number(t.total) || 0]));

  const enrollments = await Enrollment.find().select('studentId courseId totalPoints').lean();
  const now = new Date();
  const ops = [];
  for (const e of enrollments) {
    const totalPoints = byPair.get(`${e.studentId}::${e.courseId}`) || 0;
    if (totalPoints === (Number(e.totalPoints) || 0)) continue;
    ops.push({
      updateOne: {
        filter: { _id: e._id },
        update: { $set: { totalPoints, pointsUpdatedAt: now } },
      },
    });
  }
  return writeInBatches(ops);
}

// bulkWrite has a document-count cap and a 16MB command limit; chunking keeps
// a full-database backfill from hitting either.
async function writeInBatches(ops, size = 2000) {
  for (let i = 0; i < ops.length; i += size) {
    await Enrollment.bulkWrite(ops.slice(i, i + size), { ordered: false });
  }
  return ops.length;
}
