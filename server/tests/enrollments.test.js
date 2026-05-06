import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { connectTestDB, clearTestDB, closeTestDB } from './setup.js';

beforeAll(connectTestDB);
afterAll(closeTestDB);
beforeEach(clearTestDB);

async function setupUsers() {
  const User   = (await import('../models/User.js')).default;
  const Course = (await import('../models/Course.js')).default;

  const course  = await Course.create({ name: 'GATE CS', description: '' });
  const student = await User.create({ name: 'Student', email: 'student@example.com', password: 'password123', role: 'student' });
  const faculty = await User.create({ name: 'Faculty', email: 'faculty@example.com', password: 'password123', role: 'faculty' });

  const sRes = await request(app).post('/api/auth/login').send({ email: 'student@example.com', password: 'password123' });
  const fRes = await request(app).post('/api/auth/login').send({ email: 'faculty@example.com', password: 'password123' });

  return { studentToken: sRes.body.token, facultyToken: fRes.body.token, courseId: course._id.toString(), studentId: student._id.toString() };
}

describe('POST /api/enrollments/request', () => {
  it('student can request enrollment; first course is auto-approved', async () => {
    const { studentToken, courseId } = await setupUsers();
    const res = await request(app).post('/api/enrollments/request')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ courseId });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.autoApproved).toBe(true);
    expect(res.body.enrollment.status).toBe('approved');
  });

  it('second course goes to pending', async () => {
    const { studentToken, courseId } = await setupUsers();
    const Course = (await import('../models/Course.js')).default;
    const course2 = await Course.create({ name: 'GATE EC', description: '' });

    await request(app).post('/api/enrollments/request')
      .set('Authorization', `Bearer ${studentToken}`).send({ courseId });

    const res = await request(app).post('/api/enrollments/request')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ courseId: course2._id.toString() });
    expect(res.body.enrollment.status).toBe('pending');
    expect(res.body.autoApproved).toBe(false);
  });

  it('duplicate request returns 409', async () => {
    const { studentToken, courseId } = await setupUsers();
    await request(app).post('/api/enrollments/request')
      .set('Authorization', `Bearer ${studentToken}`).send({ courseId });
    const res = await request(app).post('/api/enrollments/request')
      .set('Authorization', `Bearer ${studentToken}`).send({ courseId });
    expect(res.status).toBe(409);
  });

  it('returns 401 without token', async () => {
    const { courseId } = await setupUsers();
    expect((await request(app).post('/api/enrollments/request').send({ courseId })).status).toBe(401);
  });
});

describe('GET /api/enrollments/pending', () => {
  it('faculty can list pending enrollments', async () => {
    const { studentToken, facultyToken, courseId } = await setupUsers();
    const Course = (await import('../models/Course.js')).default;
    const course2 = await Course.create({ name: 'GATE EC' });

    await request(app).post('/api/enrollments/request')
      .set('Authorization', `Bearer ${studentToken}`).send({ courseId });
    await request(app).post('/api/enrollments/request')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ courseId: course2._id.toString() });

    const res = await request(app).get('/api/enrollments/pending')
      .set('Authorization', `Bearer ${facultyToken}`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    // Second request should be pending
    expect(res.body.length).toBeGreaterThanOrEqual(1);
  });

  it('student cannot view pending enrollments (403)', async () => {
    const { studentToken } = await setupUsers();
    const res = await request(app).get('/api/enrollments/pending')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(res.status).toBe(403);
  });
});

describe('PUT /api/enrollments/:id/approve and /reject', () => {
  it('faculty can approve a pending enrollment', async () => {
    const { studentToken, facultyToken, courseId } = await setupUsers();
    const Course = (await import('../models/Course.js')).default;
    const c2 = await Course.create({ name: 'GATE EC' });

    await request(app).post('/api/enrollments/request')
      .set('Authorization', `Bearer ${studentToken}`).send({ courseId });
    const { body: { enrollment } } = await request(app).post('/api/enrollments/request')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ courseId: c2._id.toString() });

    const res = await request(app).put(`/api/enrollments/${enrollment.id}/approve`)
      .set('Authorization', `Bearer ${facultyToken}`).send({});
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('faculty can reject a pending enrollment', async () => {
    const { studentToken, facultyToken, courseId } = await setupUsers();
    const Course = (await import('../models/Course.js')).default;
    const c2 = await Course.create({ name: 'GATE EC' });

    await request(app).post('/api/enrollments/request')
      .set('Authorization', `Bearer ${studentToken}`).send({ courseId });
    const { body: { enrollment } } = await request(app).post('/api/enrollments/request')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ courseId: c2._id.toString() });

    const res = await request(app).put(`/api/enrollments/${enrollment.id}/reject`)
      .set('Authorization', `Bearer ${facultyToken}`).send({});
    expect(res.status).toBe(200);
  });

  it('student cannot approve enrollments (403)', async () => {
    const { studentToken, courseId } = await setupUsers();
    const { body: { enrollment } } = await request(app).post('/api/enrollments/request')
      .set('Authorization', `Bearer ${studentToken}`).send({ courseId });

    const res = await request(app).put(`/api/enrollments/${enrollment.id}/approve`)
      .set('Authorization', `Bearer ${studentToken}`).send({});
    expect(res.status).toBe(403);
  });
});
