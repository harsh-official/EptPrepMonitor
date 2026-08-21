import mongoose from 'mongoose';
import Subject from '../models/Subject.js';
import CourseSubject from '../models/CourseSubject.js';
import Enrollment from '../models/Enrollment.js';

/**
 * Ensure a student has a personal Subject document for every course-subject
 * template of the courses they are approved for. Idempotent.
 *
 * Lives here rather than in routes/subjects.js because two callers need it:
 * a student loading their own tracker, and an admin opening that student's
 * detail page. Without the second call an admin could not see — let alone
 * correct — the progress of anyone who had not opened the app yet, because
 * their Subject rows had never been created.
 *
 * @param {string|ObjectId} userId
 * @param {string} [courseIdFilter] Restrict to a single course.
 */
export async function syncTemplatesForStudent(userId, courseIdFilter) {
  const enrollFilter = { studentId: userId, status: 'approved' };
  if (courseIdFilter && mongoose.isValidObjectId(courseIdFilter)) {
    enrollFilter.courseId = courseIdFilter;
  }
  let enrollments;
  try {
    enrollments = await Enrollment.find(enrollFilter).select('courseId');
  } catch {
    return;
  }
  if (!enrollments.length) return;
  const courseIds = enrollments.map(e => String(e.courseId));

  const templates = await CourseSubject.find({ courseId: { $in: courseIds } }).lean();
  if (!templates.length) return;

  const existing = await Subject.find({
    userId,
    courseId: { $in: courseIds },
  }).select('courseId name');
  const have = new Set(existing.map(s => `${s.courseId}::${s.name}`));

  const toCreate = templates
    .filter(t => !have.has(`${t.courseId}::${t.name}`))
    .map(t => ({
      userId,
      courseId: t.courseId,
      name:     t.name,
      color:    t.color || '#818cf8',
      isCustom: false,
      activities: (t.activities || []).map(a => ({ ...a, value: 0 })),
    }));
  if (toCreate.length) await Subject.insertMany(toCreate);
}
