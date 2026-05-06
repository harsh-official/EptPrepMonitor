import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { connectTestDB, clearTestDB, closeTestDB } from './setup.js';

beforeAll(connectTestDB);
afterAll(closeTestDB);
beforeEach(clearTestDB);

// ─── helpers ────────────────────────────────────────────────
async function getToken(role = 'student', email = 'user@example.com') {
  if (role === 'student') {
    const res = await request(app).post('/api/auth/register')
      .send({ name: 'Student', email, password: 'password123' });
    return res.body.token;
  }
  // admin / faculty — create directly (plaintext; pre('save') hashes it)
  const User = (await import('../models/User.js')).default;
  await User.create({ name: role, email, password: 'password123', role });
  const res = await request(app).post('/api/auth/login').send({ email, password: 'password123' });
  return res.body.token;
}

const demoSubject = {
  name: 'Data Structures',
  color: '#818cf8',
  isCustom: false,
  courseId: 'gate-cs',
  activities: [
    { id: 'lecture', label: 'Lecture', max: 10, value: 7 },
    { id: 'pyq',     label: 'PYQ',     max: 10, value: 5 },
  ],
};

// ─── GET /api/subjects ────────────────────────────────────────
describe('GET /api/subjects', () => {
  it('returns empty array for a new user', async () => {
    const token = await getToken();
    const res = await request(app).get('/api/subjects')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('returns 401 without a token', async () => {
    const res = await request(app).get('/api/subjects');
    expect(res.status).toBe(401);
  });

  it('filters by courseId', async () => {
    const token = await getToken();
    await request(app).post('/api/subjects').set('Authorization', `Bearer ${token}`)
      .send({ ...demoSubject, courseId: 'gate-cs' });
    await request(app).post('/api/subjects').set('Authorization', `Bearer ${token}`)
      .send({ ...demoSubject, name: 'Signals', courseId: 'gate-ec' });

    const res = await request(app).get('/api/subjects?courseId=gate-cs')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].courseId).toBe('gate-cs');
  });
});

// ─── POST /api/subjects ───────────────────────────────────────
describe('POST /api/subjects', () => {
  it('creates a subject and returns its id', async () => {
    const token = await getToken();
    const res = await request(app).post('/api/subjects')
      .set('Authorization', `Bearer ${token}`)
      .send(demoSubject);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.id).toBeDefined();
  });

  it('updates an existing subject when id is provided', async () => {
    const token = await getToken();
    const create = await request(app).post('/api/subjects')
      .set('Authorization', `Bearer ${token}`).send(demoSubject);
    const id = create.body.id;

    const update = await request(app).post('/api/subjects')
      .set('Authorization', `Bearer ${token}`)
      .send({ ...demoSubject, id, name: 'DSA Updated' });
    expect(update.status).toBe(200);

    const list = await request(app).get('/api/subjects')
      .set('Authorization', `Bearer ${token}`);
    expect(list.body[0].name).toBe('DSA Updated');
  });

  it('returns 401 without a token', async () => {
    const res = await request(app).post('/api/subjects').send(demoSubject);
    expect(res.status).toBe(401);
  });
});

// ─── DELETE /api/subjects/:id ────────────────────────────────
describe('DELETE /api/subjects/:id', () => {
  it('owner can delete their subject', async () => {
    const token = await getToken();
    const { body: { id } } = await request(app).post('/api/subjects')
      .set('Authorization', `Bearer ${token}`).send(demoSubject);

    const res = await request(app).delete(`/api/subjects/${id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('another student cannot delete someone else\'s subject', async () => {
    const tokenA = await getToken('student', 'a@example.com');
    const tokenB = await getToken('student', 'b@example.com');

    const { body: { id } } = await request(app).post('/api/subjects')
      .set('Authorization', `Bearer ${tokenA}`).send(demoSubject);

    const res = await request(app).delete(`/api/subjects/${id}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(res.status).toBe(403);
  });

  it('admin can delete any subject', async () => {
    const studentToken = await getToken('student', 'student@example.com');
    const adminToken   = await getToken('admin',   'admin@example.com');

    const { body: { id } } = await request(app).post('/api/subjects')
      .set('Authorization', `Bearer ${studentToken}`).send(demoSubject);

    const res = await request(app).delete(`/api/subjects/${id}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(res.status).toBe(200);
  });
});

// ─── Activity CRUD (admin only) ───────────────────────────────
describe('Subject activity management', () => {
  it('admin can add an activity to a subject', async () => {
    const studentToken = await getToken('student', 'student@example.com');
    const adminToken   = await getToken('admin',   'admin@example.com');

    const { body: { id } } = await request(app).post('/api/subjects')
      .set('Authorization', `Bearer ${studentToken}`).send(demoSubject);

    const res = await request(app).post(`/api/subjects/${id}/activities`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ label: 'Mock Test', max: 5 });
    expect(res.status).toBe(200);
  });

  it('non-admin cannot add activities', async () => {
    const token = await getToken('student', 'student@example.com');
    const { body: { id } } = await request(app).post('/api/subjects')
      .set('Authorization', `Bearer ${token}`).send(demoSubject);

    const res = await request(app).post(`/api/subjects/${id}/activities`)
      .set('Authorization', `Bearer ${token}`)
      .send({ label: 'Mock Test', max: 5 });
    expect(res.status).toBe(403);
  });
});
