import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { connectTestDB, clearTestDB, closeTestDB } from './setup.js';
import { makeAuthedUser } from './helpers.js';

beforeAll(connectTestDB);
afterAll(closeTestDB);
beforeEach(clearTestDB);

async function setupUsers() {
  const Course = (await import('../models/Course.js')).default;
  const course = await Course.create({ name: 'GATE CS', description: '' });
  const s = await makeAuthedUser({ role: 'student', email: 'student@example.com', name: 'Student' });
  return { studentToken: s.token, courseId: course._id.toString(), studentId: s.id };
}

describe('POST /api/enrollments/request — auto-approves every course', () => {
  it('first course is auto-approved', async () => {
    const { studentToken, courseId } = await setupUsers();
    const res = await request(app).post('/api/enrollments/request')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ courseId });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.autoApproved).toBe(true);
    expect(res.body.enrollment.status).toBe('approved');
  });

  it('second course is also auto-approved (no pending state)', async () => {
    const { studentToken, courseId } = await setupUsers();
    const Course = (await import('../models/Course.js')).default;
    const course2 = await Course.create({ name: 'GATE EC', description: '' });

    await request(app).post('/api/enrollments/request')
      .set('Authorization', `Bearer ${studentToken}`).send({ courseId });

    const res = await request(app).post('/api/enrollments/request')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ courseId: course2._id.toString() });
    expect(res.body.enrollment.status).toBe('approved');
    expect(res.body.autoApproved).toBe(true);
  });

  it('duplicate request is idempotent — returns the existing approved enrollment', async () => {
    const { studentToken, courseId } = await setupUsers();
    await request(app).post('/api/enrollments/request')
      .set('Authorization', `Bearer ${studentToken}`).send({ courseId });
    const res = await request(app).post('/api/enrollments/request')
      .set('Authorization', `Bearer ${studentToken}`).send({ courseId });
    expect(res.status).toBe(200);
    expect(res.body.enrollment.status).toBe('approved');
  });

  it('returns 401 without token', async () => {
    const { courseId } = await setupUsers();
    expect((await request(app).post('/api/enrollments/request').send({ courseId })).status).toBe(401);
  });
});

describe('POST /api/enrollments/withdraw', () => {
  const withdraw = (token, body) => request(app).post('/api/enrollments/withdraw')
    .set('Authorization', `Bearer ${token}`).send(body);

  it('marks the enrolment withdrawn and drops the course from the approved list', async () => {
    const { studentToken, courseId } = await setupUsers();
    await request(app).post('/api/enrollments/request')
      .set('Authorization', `Bearer ${studentToken}`).send({ courseId });

    const res = await withdraw(studentToken, { courseId });
    expect(res.status).toBe(200);
    expect(res.body.enrollment.status).toBe('withdrawn');

    const approved = await request(app).get('/api/enrollments?status=approved')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(approved.body).toEqual([]);
  });

  it('removes the student from the course rankings', async () => {
    const { studentToken, courseId, studentId } = await setupUsers();
    await request(app).post('/api/enrollments/request')
      .set('Authorization', `Bearer ${studentToken}`).send({ courseId });

    const { token: adminToken } = await makeAuthedUser({ role: 'admin', email: 'admin@example.com' });
    const before = await request(app).get('/api/students/rankings')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(before.body.some(r => r.id === studentId)).toBe(true);

    await withdraw(studentToken, { courseId });

    const after = await request(app).get('/api/students/rankings')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(after.body.some(r => r.id === studentId)).toBe(false);
  });

  it('is not undone by auto-enrolment into the default course', async () => {
    // The course seeded by setupUsers is "GATE CS", the one auth auto-enrols
    // into — a deleted row would simply reappear on the next request.
    const { studentToken, courseId } = await setupUsers();
    await request(app).get('/api/study-plans').set('Authorization', `Bearer ${studentToken}`);
    await withdraw(studentToken, { courseId });

    for (let i = 0; i < 3; i++) {
      await request(app).get('/api/study-plans').set('Authorization', `Bearer ${studentToken}`);
    }

    const approved = await request(app).get('/api/enrollments?status=approved')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(approved.body).toEqual([]);
  });

  it('re-enrolling restores the course with its earlier points intact', async () => {
    const { studentToken, courseId, studentId } = await setupUsers();
    await request(app).post('/api/enrollments/request')
      .set('Authorization', `Bearer ${studentToken}`).send({ courseId });

    const Subject = (await import('../models/Subject.js')).default;
    await Subject.create({
      userId: studentId, courseId, name: 'Algorithms',
      activities: [{ id: 'lecture', label: 'Lecture', max: 10, value: 8 }],
    });

    await withdraw(studentToken, { courseId });
    const back = await request(app).post('/api/enrollments/request')
      .set('Authorization', `Bearer ${studentToken}`).send({ courseId });
    expect(back.body.enrollment.status).toBe('approved');

    const subjects = await request(app).get(`/api/subjects?courseId=${courseId}`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(subjects.body).toHaveLength(1);
    expect(subjects.body[0].activities[0].value).toBe(8);
  });

  it('a student cannot withdraw someone else', async () => {
    const { studentToken } = await setupUsers();
    const Course = (await import('../models/Course.js')).default;
    // A course outside the auto-enrolled default, so only the victim is in it.
    const solo = await Course.create({ name: 'GATE EC' });
    const victim = await makeAuthedUser({ role: 'student', email: 'victim@example.com' });
    await request(app).post('/api/enrollments/request')
      .set('Authorization', `Bearer ${victim.token}`).send({ courseId: solo._id.toString() });

    // studentId in the body is ignored for non-admins, so this resolves to the
    // caller's own (non-existent) enrolment rather than the victim's.
    const res = await withdraw(studentToken, {
      courseId: solo._id.toString(),
      studentId: victim.id,
    });
    expect(res.status).toBe(404);

    const stillIn = await request(app).get(`/api/enrollments?status=approved&courseId=${solo._id}`)
      .set('Authorization', `Bearer ${victim.token}`);
    expect(stillIn.body).toHaveLength(1);
  });

  it('an admin can withdraw on a student\'s behalf', async () => {
    const { courseId, studentId, studentToken } = await setupUsers();
    await request(app).post('/api/enrollments/request')
      .set('Authorization', `Bearer ${studentToken}`).send({ courseId });
    const { token: adminToken } = await makeAuthedUser({ role: 'admin', email: 'admin@example.com' });

    const res = await withdraw(adminToken, { courseId, studentId });
    expect(res.status).toBe(200);
    expect(res.body.enrollment.status).toBe('withdrawn');
  });

  it('rejects a course the student is not enrolled in, and a malformed id', async () => {
    const { studentToken } = await setupUsers();
    const Course = (await import('../models/Course.js')).default;
    const other = await Course.create({ name: 'Untouched' });

    expect((await withdraw(studentToken, { courseId: other._id.toString() })).status).toBe(404);
    expect((await withdraw(studentToken, { courseId: 'nope' })).status).toBe(400);
    expect((await withdraw(studentToken, {})).status).toBe(400);
  });
});
