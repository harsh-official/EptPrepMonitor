import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { connectTestDB, clearTestDB, closeTestDB } from './setup.js';
import { makeAuthedUser } from './helpers.js';
import Course from '../models/Course.js';
import CourseSubject from '../models/CourseSubject.js';
import Enrollment from '../models/Enrollment.js';
import Subject from '../models/Subject.js';
import { backfillAllScores } from '../services/enrollmentScore.js';

beforeAll(connectTestDB);
afterAll(closeTestDB);
beforeEach(clearTestDB);

/** A course with one subject template, and `count` students enrolled in it. */
async function seedCourse({ count = 3, courseName = 'GATE CS' } = {}) {
  const course = await Course.create({ name: courseName, description: '' });
  const courseId = String(course._id);
  await CourseSubject.create({
    courseId,
    name: 'Networks',
    activities: [
      { id: 'lecture', label: 'Lecture', max: 10 },
      { id: 'pyq',     label: 'PYQ',     max: 10 },
    ],
  });

  const students = [];
  for (let i = 0; i < count; i++) {
    const s = await makeAuthedUser({
      role: 'student',
      email: `stu${i}@example.com`,
      name: `Student ${i}`,
    });
    await Enrollment.create({ studentId: s.id, courseId: course._id, status: 'approved' });
    await Subject.create({
      userId: s.id,
      courseId,
      name: 'Networks',
      activities: [
        { id: 'lecture', label: 'Lecture', max: 10, value: i },
        { id: 'pyq',     label: 'PYQ',     max: 10, value: i },
      ],
    });
    students.push(s);
  }
  // These rows go in behind the API, so nothing has written the denormalised
  // enrolment score the leaderboard reads. This is the same situation a
  // database that predates the field is in, and the same call fixes it — the
  // server runs it at startup and scripts/backfill-enrollment-scores.js on
  // demand.
  await backfillAllScores();
  return { course, courseId, students };
}

// ─── Rankings: paging + search ────────────────────────────────
describe('GET /api/students/rankings — paged mode', () => {
  it('returns a slice plus the totals, not the whole array', async () => {
    const { students } = await seedCourse({ count: 5 });
    const { token } = await makeAuthedUser({ role: 'admin', email: 'admin@example.com' });

    const res = await request(app)
      .get('/api/students/rankings?page=1&pageSize=2')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.rows).toHaveLength(2);
    expect(res.body.total).toBe(students.length);
    expect(res.body.page).toBe(1);
    expect(res.body.pageSize).toBe(2);
    // Highest scorer first — Student 4 had value 4 on both activities.
    expect(res.body.rows[0].name).toBe('Student 4');
  });

  it('page 2 continues where page 1 stopped', async () => {
    await seedCourse({ count: 5 });
    const { token } = await makeAuthedUser({ role: 'admin', email: 'admin@example.com' });

    const p1 = await request(app).get('/api/students/rankings?page=1&pageSize=2')
      .set('Authorization', `Bearer ${token}`);
    const p2 = await request(app).get('/api/students/rankings?page=2&pageSize=2')
      .set('Authorization', `Bearer ${token}`);

    const names = [...p1.body.rows, ...p2.body.rows].map(r => r.name);
    expect(new Set(names).size).toBe(4);
    expect(p2.body.rows[0].name).toBe('Student 2');
  });

  it('search narrows the result and the total', async () => {
    await seedCourse({ count: 5 });
    const { token } = await makeAuthedUser({ role: 'admin', email: 'admin@example.com' });

    const res = await request(app)
      .get('/api/students/rankings?page=1&pageSize=20&search=Student 3')
      .set('Authorization', `Bearer ${token}`);

    expect(res.body.total).toBe(1);
    expect(res.body.rows[0].name).toBe('Student 3');
    expect(res.body.grandTotal).toBe(5);
  });

  it('without `page` the response is still the plain array', async () => {
    await seedCourse({ count: 3 });
    const { token } = await makeAuthedUser({ role: 'admin', email: 'admin@example.com' });

    const res = await request(app).get('/api/students/rankings')
      .set('Authorization', `Bearer ${token}`);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body).toHaveLength(3);
  });

  it('a student searching cannot match on a peer\'s phone number', async () => {
    const { students } = await seedCourse({ count: 2 });
    const User = (await import('../models/User.js')).default;
    await User.findByIdAndUpdate(students[0].id, { phone: '9876543210' });

    const res = await request(app)
      .get('/api/students/rankings?page=1&pageSize=20&search=9876543210')
      .set('Authorization', `Bearer ${students[1].token}`);

    // Phone is stripped before the filter runs, so it matches nothing.
    expect(res.body.total).toBe(0);
    expect(res.body.rows).toHaveLength(0);
  });
});

// ─── Rankings summary ─────────────────────────────────────────
describe('GET /api/students/rankings-summary', () => {
  it('returns counts and aggregates without any rows', async () => {
    const { courseId } = await seedCourse({ count: 4 });
    const { token } = await makeAuthedUser({ role: 'admin', email: 'admin@example.com' });

    const res = await request(app).get('/api/students/rankings-summary')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(4);
    expect(res.body.byCourse[courseId]).toBe(4);
    // Values 0,1,2,3 on two activities each → 0, 2, 4, 6.
    expect(res.body.highest).toBe(6);
    expect(res.body.average).toBe(3);
    expect(res.body.rows).toBeUndefined();
  });

  it('is admin-only', async () => {
    const { students } = await seedCourse({ count: 1 });
    const res = await request(app).get('/api/students/rankings-summary')
      .set('Authorization', `Bearer ${students[0].token}`);
    expect(res.status).toBe(403);
  });

  // The admin dashboard asks for the summary and the first table page at the
  // same moment. Both resolve through one shared in-flight computation, so
  // they must agree — a bug in the sharing would show up as one of them
  // getting the other's payload.
  it('agrees with a concurrently issued page request', async () => {
    await seedCourse({ count: 6 });
    const { token } = await makeAuthedUser({ role: 'admin', email: 'admin@example.com' });

    const [summary, page] = await Promise.all([
      request(app).get('/api/students/rankings-summary').set('Authorization', `Bearer ${token}`),
      request(app).get('/api/students/rankings?page=1&pageSize=3').set('Authorization', `Bearer ${token}`),
    ]);

    expect(summary.status).toBe(200);
    expect(page.status).toBe(200);
    expect(summary.body.total).toBe(page.body.grandTotal);
    expect(summary.body.highest).toBe(page.body.rows[0].totalPoints);
    expect(page.body.rows).toHaveLength(3);
  });
});

// ─── Admin viewing / editing a student's points ───────────────
describe('Admin student progress', () => {
  it('GET /api/students/:id materialises subjects for a student who never opened the app', async () => {
    const course = await Course.create({ name: 'GATE EC', description: '' });
    await CourseSubject.create({
      courseId: String(course._id),
      name: 'Signals',
      activities: [{ id: 'lecture', label: 'Lecture', max: 10 }],
    });
    const student = await makeAuthedUser({ role: 'student', email: 'fresh@example.com', name: 'Fresh' });
    await Enrollment.create({ studentId: student.id, courseId: course._id, status: 'approved' });
    const { token } = await makeAuthedUser({ role: 'admin', email: 'admin@example.com' });

    expect(await Subject.countDocuments({ userId: student.id })).toBe(0);

    const res = await request(app).get(`/api/students/${student.id}`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.subjects).toHaveLength(1);
    expect(res.body.subjects[0].name).toBe('Signals');
  });

  it('admin can write another student\'s activity points', async () => {
    const { students } = await seedCourse({ count: 1 });
    const { token } = await makeAuthedUser({ role: 'admin', email: 'admin@example.com' });
    const stored = await Subject.findOne({ userId: students[0].id }).lean();

    const res = await request(app).post('/api/subjects')
      .set('Authorization', `Bearer ${token}`)
      .send({
        id: String(stored._id),
        userId: students[0].id,
        name: stored.name,
        courseId: stored.courseId,
        activities: [
          { id: 'lecture', label: 'Lecture', max: 10, value: 8 },
          { id: 'pyq',     label: 'PYQ',     max: 10, value: 3 },
        ],
      });

    expect(res.status).toBe(200);
    const after = await Subject.findById(stored._id).lean();
    expect(after.activities.map(a => a.value)).toEqual([8, 3]);
    expect(String(after.userId)).toBe(students[0].id);
  });

  it('an admin edit is reflected in the rankings immediately', async () => {
    const { students } = await seedCourse({ count: 2 });
    const { token } = await makeAuthedUser({ role: 'admin', email: 'admin@example.com' });

    // Warm the rankings cache.
    const before = await request(app).get('/api/students/rankings')
      .set('Authorization', `Bearer ${token}`);
    expect(before.body[0].name).toBe('Student 1');

    // Push the trailing student to the top.
    const stored = await Subject.findOne({ userId: students[0].id }).lean();
    await request(app).post('/api/subjects')
      .set('Authorization', `Bearer ${token}`)
      .send({
        id: String(stored._id), userId: students[0].id,
        name: stored.name, courseId: stored.courseId,
        activities: [
          { id: 'lecture', label: 'Lecture', max: 10, value: 10 },
          { id: 'pyq',     label: 'PYQ',     max: 10, value: 10 },
        ],
      });

    const after = await request(app).get('/api/students/rankings')
      .set('Authorization', `Bearer ${token}`);
    expect(after.body[0].name).toBe('Student 0');
    expect(after.body[0].totalPoints).toBe(20);
  });
});

// ─── Activity value hardening ─────────────────────────────────
describe('POST /api/subjects — activity values are not client-trusted', () => {
  it('clamps a value above the activity max', async () => {
    const { token } = await makeAuthedUser({ role: 'student', email: 'cheat@example.com' });
    const create = await request(app).post('/api/subjects')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'DSA', courseId: 'gate-cs',
        activities: [{ id: 'lecture', label: 'Lecture', max: 10, value: 5 }],
      });

    await request(app).post('/api/subjects')
      .set('Authorization', `Bearer ${token}`)
      .send({
        id: create.body.id, name: 'DSA', courseId: 'gate-cs',
        activities: [{ id: 'lecture', label: 'Lecture', max: 10, value: 999999 }],
      });

    const stored = await Subject.findById(create.body.id).lean();
    expect(stored.activities[0].value).toBe(10);
  });

  it('clamps a negative value to zero', async () => {
    const { token } = await makeAuthedUser({ role: 'student', email: 'neg@example.com' });
    const create = await request(app).post('/api/subjects')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'DSA', courseId: 'gate-cs',
        activities: [{ id: 'lecture', label: 'Lecture', max: 10, value: 5 }],
      });

    await request(app).post('/api/subjects')
      .set('Authorization', `Bearer ${token}`)
      .send({
        id: create.body.id, name: 'DSA', courseId: 'gate-cs',
        activities: [{ id: 'lecture', label: 'Lecture', max: 10, value: -50 }],
      });

    const stored = await Subject.findById(create.body.id).lean();
    expect(stored.activities[0].value).toBe(0);
  });

  it('a student cannot raise their own activity max', async () => {
    const { token } = await makeAuthedUser({ role: 'student', email: 'max@example.com' });
    const create = await request(app).post('/api/subjects')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'DSA', courseId: 'gate-cs',
        activities: [{ id: 'lecture', label: 'Lecture', max: 10, value: 5 }],
      });

    await request(app).post('/api/subjects')
      .set('Authorization', `Bearer ${token}`)
      .send({
        id: create.body.id, name: 'DSA', courseId: 'gate-cs',
        activities: [{ id: 'lecture', label: 'Lecture', max: 100, value: 100 }],
      });

    const stored = await Subject.findById(create.body.id).lean();
    expect(stored.activities[0].max).toBe(10);
    expect(stored.activities[0].value).toBe(10);
  });

  it('a student cannot invent a new activity on their own subject', async () => {
    const { token } = await makeAuthedUser({ role: 'student', email: 'invent@example.com' });
    const create = await request(app).post('/api/subjects')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'DSA', courseId: 'gate-cs',
        activities: [{ id: 'lecture', label: 'Lecture', max: 10, value: 5 }],
      });

    await request(app).post('/api/subjects')
      .set('Authorization', `Bearer ${token}`)
      .send({
        id: create.body.id, name: 'DSA', courseId: 'gate-cs',
        activities: [
          { id: 'lecture', label: 'Lecture', max: 10, value: 5 },
          { id: 'bonus',   label: 'Bonus',   max: 100, value: 100 },
        ],
      });

    const stored = await Subject.findById(create.body.id).lean();
    expect(stored.activities.map(a => a.id)).toEqual(['lecture']);
  });

  it('a student cannot overwrite another student\'s subject by passing its id', async () => {
    const victim  = await makeAuthedUser({ role: 'student', email: 'victim@example.com' });
    const attacker = await makeAuthedUser({ role: 'student', email: 'attacker@example.com' });

    const stored = await Subject.create({
      userId: victim.id, courseId: 'gate-cs', name: 'DSA',
      activities: [{ id: 'lecture', label: 'Lecture', max: 10, value: 4 }],
    });

    const res = await request(app).post('/api/subjects')
      .set('Authorization', `Bearer ${attacker.token}`)
      .send({
        id: String(stored._id), name: 'DSA', courseId: 'gate-cs',
        activities: [{ id: 'lecture', label: 'Lecture', max: 10, value: 10 }],
      });

    expect(res.status).toBe(403);
    const after = await Subject.findById(stored._id).lean();
    expect(after.activities[0].value).toBe(4);
  });

  it('an admin may still restructure activities', async () => {
    const { token: adminToken } = await makeAuthedUser({ role: 'admin', email: 'admin@example.com' });
    const student = await makeAuthedUser({ role: 'student', email: 'stu@example.com' });
    const stored = await Subject.create({
      userId: student.id, courseId: 'gate-cs', name: 'DSA',
      activities: [{ id: 'lecture', label: 'Lecture', max: 10, value: 4 }],
    });

    await request(app).post('/api/subjects')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        id: String(stored._id), userId: student.id, name: 'DSA', courseId: 'gate-cs',
        activities: [
          { id: 'lecture', label: 'Video Lecture', max: 20, value: 15 },
          { id: 'mock',    label: 'Mock',          max: 5,  value: 5  },
        ],
      });

    const after = await Subject.findById(stored._id).lean();
    expect(after.activities.map(a => [a.id, a.label, a.max, a.value])).toEqual([
      ['lecture', 'Video Lecture', 20, 15],
      ['mock',    'Mock',          5,  5],
    ]);
  });
});
