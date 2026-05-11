import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { connectTestDB, clearTestDB, closeTestDB } from './setup.js';
import { makeAuthedUser } from './helpers.js';

beforeAll(connectTestDB);
afterAll(closeTestDB);
beforeEach(clearTestDB);

async function getToken(email = 'user@example.com') {
  const { token } = await makeAuthedUser({ role: 'student', email, name: 'Student' });
  return token;
}

const plan = {
  date: '2026-05-10',
  subject: 'Data Structures',
  topic: 'Trees',
  type: 'Video Lecture',
  startTime: '09:00',
  endTime: '11:00',
  completed: false,
};

describe('GET /api/study-plans', () => {
  it('returns empty array for a new user', async () => {
    const token = await getToken();
    const res = await request(app).get('/api/study-plans')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('filters by date', async () => {
    const token = await getToken();
    await request(app).post('/api/study-plans')
      .set('Authorization', `Bearer ${token}`).send(plan);
    await request(app).post('/api/study-plans')
      .set('Authorization', `Bearer ${token}`).send({ ...plan, date: '2026-05-11' });

    const res = await request(app).get('/api/study-plans?date=2026-05-10')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].date).toBe('2026-05-10');
  });

  it('each user only sees their own plans', async () => {
    const tokenA = await getToken('a@example.com');
    const tokenB = await getToken('b@example.com');

    await request(app).post('/api/study-plans')
      .set('Authorization', `Bearer ${tokenA}`).send(plan);

    const res = await request(app).get('/api/study-plans')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(res.body).toHaveLength(0);
  });
});

describe('POST /api/study-plans', () => {
  it('creates a study plan', async () => {
    const token = await getToken();
    const res = await request(app).post('/api/study-plans')
      .set('Authorization', `Bearer ${token}`).send(plan);
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.id).toBeDefined();
  });

  it('updates plan when id is provided', async () => {
    const token = await getToken();
    const { body: { id } } = await request(app).post('/api/study-plans')
      .set('Authorization', `Bearer ${token}`).send(plan);

    const update = await request(app).post('/api/study-plans')
      .set('Authorization', `Bearer ${token}`)
      .send({ ...plan, id, completed: true });
    expect(update.status).toBe(200);

    const list = await request(app).get('/api/study-plans')
      .set('Authorization', `Bearer ${token}`);
    expect(list.body[0].completed).toBe(true);
  });

  it('returns 401 without token', async () => {
    expect((await request(app).post('/api/study-plans').send(plan)).status).toBe(401);
  });
});

describe('DELETE /api/study-plans/:id', () => {
  it('owner can delete their plan', async () => {
    const token = await getToken();
    const { body: { id } } = await request(app).post('/api/study-plans')
      .set('Authorization', `Bearer ${token}`).send(plan);

    const res = await request(app).delete(`/api/study-plans/${id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);

    const list = await request(app).get('/api/study-plans')
      .set('Authorization', `Bearer ${token}`);
    expect(list.body).toHaveLength(0);
  });
});
