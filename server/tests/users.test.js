import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { connectTestDB, clearTestDB, closeTestDB } from './setup.js';
import { makeAuthedUser } from './helpers.js';

beforeAll(connectTestDB);
afterAll(closeTestDB);
beforeEach(clearTestDB);

describe('PUT /api/users/profile', () => {
  it('user can update their own name', async () => {
    const { token } = await makeAuthedUser();
    const res = await request(app).put('/api/users/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'New Name' });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('cannot escalate role via profile update', async () => {
    const { token } = await makeAuthedUser();
    await request(app).put('/api/users/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ role: 'admin' });

    const me = await request(app).get('/api/me').set('Authorization', `Bearer ${token}`);
    expect(me.body.user.role).toBe('student');
  });

  it('returns 401 without token', async () => {
    const res = await request(app).put('/api/users/profile').send({ name: 'X' });
    expect(res.status).toBe(401);
  });
});

describe('PUT /api/users/settings', () => {
  it('user can update settings', async () => {
    const { token } = await makeAuthedUser();
    const res = await request(app).put('/api/users/settings')
      .set('Authorization', `Bearer ${token}`)
      .send({ theme: 'light', dailyStudyHours: 8 });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  it('returns 401 without token', async () => {
    expect((await request(app).put('/api/users/settings').send({})).status).toBe(401);
  });
});

describe('PUT /api/users/streak', () => {
  it('user can update their streak', async () => {
    const { token } = await makeAuthedUser();
    const res = await request(app).put('/api/users/streak')
      .set('Authorization', `Bearer ${token}`)
      .send({ current: 5, longest: 10, lastActive: new Date().toISOString() });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });
});
