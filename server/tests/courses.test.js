import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { connectTestDB, clearTestDB, closeTestDB } from './setup.js';

beforeAll(connectTestDB);
afterAll(closeTestDB);
beforeEach(clearTestDB);

async function getToken(role = 'student', email = 'user@example.com') {
  const User = (await import('../models/User.js')).default;
  // Pass plaintext — the User model's pre('save') hook handles hashing
  await User.create({ name: role, email, password: 'password123', role });
  const res = await request(app).post('/api/auth/login').send({ email, password: 'password123' });
  return res.body.token;
}

const demoCourse = { name: 'GATE CS', description: 'GATE Computer Science' };

describe('GET /api/courses', () => {
  it('returns courses list for any authenticated user', async () => {
    const token = await getToken('student');
    const res = await request(app).get('/api/courses').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('is public — returns 200 with no token (used by signup page)', async () => {
    const res = await request(app).get('/api/courses');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });
});

describe('POST /api/courses', () => {
  it('admin can create a course', async () => {
    const token = await getToken('admin', 'admin@example.com');
    const res = await request(app).post('/api/courses')
      .set('Authorization', `Bearer ${token}`).send(demoCourse);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.id).toBeDefined();
  });

  it('student cannot create a course (403)', async () => {
    const token = await getToken('student', 'student@example.com');
    const res = await request(app).post('/api/courses')
      .set('Authorization', `Bearer ${token}`).send(demoCourse);
    expect(res.status).toBe(403);
  });

  it('faculty cannot create a course (403)', async () => {
    const token = await getToken('faculty', 'faculty@example.com');
    const res = await request(app).post('/api/courses')
      .set('Authorization', `Bearer ${token}`).send(demoCourse);
    expect(res.status).toBe(403);
  });

  it('admin can update an existing course', async () => {
    const token = await getToken('admin', 'admin@example.com');
    const { body: { id } } = await request(app).post('/api/courses')
      .set('Authorization', `Bearer ${token}`).send(demoCourse);

    const res = await request(app).post('/api/courses')
      .set('Authorization', `Bearer ${token}`)
      .send({ id, name: 'GATE CS Updated', description: 'Updated desc' });
    expect(res.status).toBe(200);
  });
});

describe('DELETE /api/courses/:id', () => {
  it('admin can delete a course', async () => {
    const token = await getToken('admin', 'admin@example.com');
    const { body: { id } } = await request(app).post('/api/courses')
      .set('Authorization', `Bearer ${token}`).send(demoCourse);

    const res = await request(app).delete(`/api/courses/${id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
  });

  it('student cannot delete a course (403)', async () => {
    const adminToken   = await getToken('admin',   'admin@example.com');
    const studentToken = await getToken('student', 'student@example.com');
    const { body: { id } } = await request(app).post('/api/courses')
      .set('Authorization', `Bearer ${adminToken}`).send(demoCourse);

    const res = await request(app).delete(`/api/courses/${id}`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(res.status).toBe(403);
  });
});
