// The leaderboard reads Enrollment.totalPoints rather than aggregating every
// Subject on demand. That is only safe while the two stay in agreement, so
// these tests cover each write path that can move a total.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { connectTestDB, clearTestDB, closeTestDB } from './setup.js';
import { makeAuthedUser } from './helpers.js';
import { backfillAllScores } from '../services/enrollmentScore.js';
import Course from '../models/Course.js';
import CourseSubject from '../models/CourseSubject.js';
import Enrollment from '../models/Enrollment.js';
import Subject from '../models/Subject.js';

beforeAll(connectTestDB);
afterAll(closeTestDB);
beforeEach(clearTestDB);

const ACTIVITIES = [
  { id: 'lecture', label: 'Lecture', max: 10 },
  { id: 'pyq',     label: 'PYQ',     max: 10 },
];

async function setup() {
  const course = await Course.create({ name: 'GATE CS', description: '' });
  const courseId = String(course._id);
  await CourseSubject.create({ courseId, name: 'Networks', activities: ACTIVITIES });

  const student = await makeAuthedUser({ role: 'student', email: 'stu@example.com', name: 'Stu' });
  const admin = await makeAuthedUser({ role: 'admin', email: 'admin@example.com', name: 'Admin' });
  await Enrollment.create({ studentId: student.id, courseId: course._id, status: 'approved' });

  return { course, courseId, student, admin };
}

const scoreOf = async (studentId, course) =>
  (await Enrollment.findOne({ studentId, courseId: course._id }).lean())?.totalPoints;

describe('Enrollment.totalPoints tracks the subjects it summarises', () => {
  it('rises when a student saves their own progress', async () => {
    const { course, courseId, student } = await setup();

    const created = await request(app).post('/api/subjects')
      .set('Authorization', `Bearer ${student.token}`)
      .send({
        name: 'Networks', courseId,
        activities: [
          { id: 'lecture', label: 'Lecture', max: 10, value: 7 },
          { id: 'pyq',     label: 'PYQ',     max: 10, value: 4 },
        ],
      });
    expect(created.status).toBe(200);
    expect(await scoreOf(student.id, course)).toBe(11);
  });

  it('follows an admin editing another student\'s points', async () => {
    const { course, courseId, student, admin } = await setup();
    const subject = await Subject.create({
      userId: student.id, courseId, name: 'Networks',
      activities: [{ id: 'lecture', label: 'Lecture', max: 10, value: 2 }],
    });
    await backfillAllScores();
    expect(await scoreOf(student.id, course)).toBe(2);

    await request(app).post('/api/subjects')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        id: String(subject._id), userId: student.id, name: 'Networks', courseId,
        activities: [{ id: 'lecture', label: 'Lecture', max: 10, value: 9 }],
      });

    expect(await scoreOf(student.id, course)).toBe(9);
  });

  it('falls when a subject is deleted', async () => {
    const { course, courseId, student } = await setup();
    const a = await Subject.create({
      userId: student.id, courseId, name: 'Networks',
      activities: [{ id: 'lecture', label: 'Lecture', max: 10, value: 6 }],
    });
    await Subject.create({
      userId: student.id, courseId, name: 'DBMS',
      activities: [{ id: 'lecture', label: 'Lecture', max: 10, value: 5 }],
    });
    await backfillAllScores();
    expect(await scoreOf(student.id, course)).toBe(11);

    await request(app).delete(`/api/subjects/${a._id}`)
      .set('Authorization', `Bearer ${student.token}`);

    expect(await scoreOf(student.id, course)).toBe(5);
  });

  it('falls when an admin deletes an activity from a subject', async () => {
    const { course, courseId, student, admin } = await setup();
    const subject = await Subject.create({
      userId: student.id, courseId, name: 'Networks',
      activities: [
        { id: 'lecture', label: 'Lecture', max: 10, value: 6 },
        { id: 'pyq',     label: 'PYQ',     max: 10, value: 3 },
      ],
    });
    await backfillAllScores();
    expect(await scoreOf(student.id, course)).toBe(9);

    await request(app).delete(`/api/subjects/${subject._id}/activities/pyq`)
      .set('Authorization', `Bearer ${admin.token}`);

    expect(await scoreOf(student.id, course)).toBe(6);
  });

  it('falls when an activity is dropped from the course template', async () => {
    const { course, courseId, student, admin } = await setup();
    await Subject.create({
      userId: student.id, courseId, name: 'Networks',
      activities: [
        { id: 'lecture', label: 'Lecture', max: 10, value: 8 },
        { id: 'pyq',     label: 'PYQ',     max: 10, value: 5 },
      ],
    });
    await backfillAllScores();
    expect(await scoreOf(student.id, course)).toBe(13);

    // Re-save the template with PYQ removed — propagation strips it from every
    // student's copy, taking those five points with it. The id is what makes
    // this an edit rather than a create; without it the unique (courseId, name)
    // index rejects the write, which is what the admin UI relies on too.
    const tpl = await CourseSubject.findOne({ courseId, name: 'Networks' });
    const res = await request(app).post('/api/course-subjects')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ id: String(tpl._id), name: 'Networks', courseId, activities: [{ id: 'lecture', label: 'Lecture', max: 10 }] });
    expect(res.status).toBe(200);

    expect(await scoreOf(student.id, course)).toBe(8);
  });

  it('is clamped when the template lowers an activity max', async () => {
    const { course, courseId, student, admin } = await setup();
    await Subject.create({
      userId: student.id, courseId, name: 'Networks',
      activities: [{ id: 'lecture', label: 'Lecture', max: 10, value: 10 }],
    });
    await backfillAllScores();

    const tpl = await CourseSubject.findOne({ courseId, name: 'Networks' });
    const res = await request(app).post('/api/course-subjects')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ id: String(tpl._id), name: 'Networks', courseId, activities: [{ id: 'lecture', label: 'Lecture', max: 4 }] });
    expect(res.status).toBe(200);

    expect(await scoreOf(student.id, course)).toBe(4);
  });

  it('falls to zero when the whole subject template is deleted', async () => {
    const { course, courseId, student, admin } = await setup();
    await Subject.create({
      userId: student.id, courseId, name: 'Networks',
      activities: [{ id: 'lecture', label: 'Lecture', max: 10, value: 7 }],
    });
    await backfillAllScores();

    const tpl = await CourseSubject.findOne({ courseId, name: 'Networks' });
    await request(app).delete(`/api/course-subjects/${tpl._id}`)
      .set('Authorization', `Bearer ${admin.token}`);

    expect(await scoreOf(student.id, course)).toBe(0);
  });
});

describe('backfillAllScores', () => {
  it('repairs a score written behind the API', async () => {
    const { course, courseId, student } = await setup();
    await Subject.create({
      userId: student.id, courseId, name: 'Networks',
      activities: [{ id: 'lecture', label: 'Lecture', max: 10, value: 6 }],
    });
    // Simulate drift: a stale value nobody kept in step.
    await Enrollment.updateOne({ studentId: student.id }, { $set: { totalPoints: 999 } });

    const corrected = await backfillAllScores();

    expect(corrected).toBe(1);
    expect(await scoreOf(student.id, course)).toBe(6);
  });

  it('is idempotent — a second run corrects nothing', async () => {
    const { student, courseId } = await setup();
    await Subject.create({
      userId: student.id, courseId, name: 'Networks',
      activities: [{ id: 'lecture', label: 'Lecture', max: 10, value: 6 }],
    });
    await backfillAllScores();
    expect(await backfillAllScores()).toBe(0);
  });

  it('zeroes a student who has no subjects at all', async () => {
    const { course, student } = await setup();
    await Enrollment.updateOne({ studentId: student.id }, { $set: { totalPoints: 42 } });
    await backfillAllScores();
    expect(await scoreOf(student.id, course)).toBe(0);
  });
});
