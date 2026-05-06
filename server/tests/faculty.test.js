import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { connectTestDB, clearTestDB, closeTestDB } from './setup.js';

beforeAll(connectTestDB);
afterAll(closeTestDB);
beforeEach(clearTestDB);

async function getToken(role, email) {
  const User = (await import('../models/User.js')).default;
  await User.create({ name: role, email, password: 'password123', role });
  const res = await request(app).post('/api/auth/login').send({ email, password: 'password123' });
  return res.body.token;
}

describe('GET /api/faculty', () => {
  it('admin can list faculty', async () => {
    const token = await getToken('admin', 'admin@example.com');
    const res   = await request(app).get('/api/faculty').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
  });

  it('faculty can list faculty', async () => {
    const token = await getToken('faculty', 'f@example.com');
    const res   = await request(app).get('/api/faculty').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
  });

  it('student cannot list faculty (403)', async () => {
    const token = await getToken('student', 's@example.com');
    const res   = await request(app).get('/api/faculty').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
  });
});

describe('POST /api/faculty', () => {
  it('admin can create a faculty member', async () => {
    const token = await getToken('admin', 'admin@example.com');
    const res   = await request(app).post('/api/faculty')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Prof. Sharma', email: 'sharma@example.com', courseIds: [] });
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.faculty.role).toBe('faculty');
    expect(res.body.faculty.password).toBeUndefined();
  });

  it('duplicate email returns 409', async () => {
    const token = await getToken('admin', 'admin@example.com');
    await request(app).post('/api/faculty').set('Authorization', `Bearer ${token}`)
      .send({ name: 'A', email: 'dup@example.com' });
    const res = await request(app).post('/api/faculty').set('Authorization', `Bearer ${token}`)
      .send({ name: 'B', email: 'dup@example.com' });
    expect(res.status).toBe(409);
  });

  it('faculty member cannot create faculty (403)', async () => {
    const token = await getToken('faculty', 'f@example.com');
    const res   = await request(app).post('/api/faculty')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'New', email: 'new@example.com' });
    expect(res.status).toBe(403);
  });
});

describe('DELETE /api/faculty/:id', () => {
  it('admin can delete a faculty member', async () => {
    const token  = await getToken('admin', 'admin@example.com');
    const create = await request(app).post('/api/faculty')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Prof', email: 'prof@example.com' });
    const id = create.body.faculty.id;

    const res = await request(app).delete(`/api/faculty/${id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
  });

  it('student cannot delete faculty (403)', async () => {
    const adminToken   = await getToken('admin',   'admin@example.com');
    const studentToken = await getToken('student', 's@example.com');

    const create = await request(app).post('/api/faculty')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Prof', email: 'prof@example.com' });

    const res = await request(app).delete(`/api/faculty/${create.body.faculty.id}`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(res.status).toBe(403);
  });
});
