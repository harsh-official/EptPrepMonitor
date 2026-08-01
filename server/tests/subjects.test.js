import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { connectTestDB, clearTestDB, closeTestDB } from './setup.js';
import { makeAuthedUser } from './helpers.js';
import mongoose from 'mongoose';
import Subject from '../models/Subject.js';

beforeAll(connectTestDB);
afterAll(closeTestDB);
beforeEach(clearTestDB);

async function getToken(role = 'student', email = 'user@example.com') {
  const { token } = await makeAuthedUser({ role, email, name: role });
  return token;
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

describe('POST /api/course-subjects — edits reach existing student copies', () => {
  it('updates an enrolled student\'s subject while keeping earned points', async () => {
    const { token: adminToken } = await makeAuthedUser({ role: 'admin', email: 'admin2@example.com' });
    const { id: studentId } = await makeAuthedUser({ role: 'student', email: 'stu2@example.com' });
    const courseId = new mongoose.Types.ObjectId().toString();

    await Subject.create({
      userId: studentId, courseId, name: 'Networks',
      activities: [{ id: 'lecture', label: 'Lecture', max: 10, value: 6 }],
    });

    const res = await request(app).post('/api/course-subjects')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Networks', courseId,
        activities: [
          { id: 'lecture', label: 'Lecture', max: 10 },
          { id: 'mock',    label: 'Mock',    max: 5  },
        ],
      });
    expect(res.status).toBe(200);

    const sub = await Subject.findOne({ courseId, name: 'Networks' }).lean();
    expect(sub.activities.map(a => [a.id, a.value])).toEqual([['lecture', 6], ['mock', 0]]);
  });
});
