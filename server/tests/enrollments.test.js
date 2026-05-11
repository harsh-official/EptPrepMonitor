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
