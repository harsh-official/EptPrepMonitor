import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { connectTestDB, clearTestDB, closeTestDB } from './setup.js';

beforeAll(connectTestDB);
afterAll(closeTestDB);
beforeEach(clearTestDB);

async function createUser(role, email) {
  const User = (await import('../models/User.js')).default;
  const user = await User.create({ name: role, email, password: 'password123', role });
  const res  = await request(app).post('/api/auth/login').send({ email, password: 'password123' });
  return { token: res.body.token, id: user._id.toString() };
}

describe('GET /api/students', () => {
  it('faculty can list students', async () => {
    const { token } = await createUser('faculty', 'f@example.com');
    await createUser('student', 's1@example.com');
    await createUser('student', 's2@example.com');

    const res = await request(app).get('/api/students')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.length).toBeGreaterThanOrEqual(2);
    // Should never expose passwords
    res.body.forEach(s => expect(s.password).toBeUndefined());
  });

  it('admin can list students', async () => {
    const { token } = await createUser('admin', 'a@example.com');
    const res = await request(app).get('/api/students').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
  });

  it('student cannot list students (403)', async () => {
    const { token } = await createUser('student', 's@example.com');
    const res = await request(app).get('/api/students').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
  });

  it('search filters by name', async () => {
    const { token } = await createUser('faculty', 'f@example.com');
    await createUser('student', 'harsh@example.com');
    await createUser('student', 'priya@example.com');

    const User = (await import('../models/User.js')).default;
    await User.findOneAndUpdate({ email: 'harsh@example.com' }, { name: 'Harsh Kumar' });

    const res = await request(app).get('/api/students?search=harsh')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.length).toBe(1);
    expect(res.body[0].name.toLowerCase()).toContain('harsh');
  });
});

describe('GET /api/students/:id', () => {
  it('faculty can get a specific student with subjects and plans', async () => {
    const { token }      = await createUser('faculty', 'f@example.com');
    const { id: stuId }  = await createUser('student', 's@example.com');

    const res = await request(app).get(`/api/students/${stuId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.student).toBeDefined();
    expect(res.body.subjects).toBeDefined();
    expect(res.body.plans).toBeDefined();
    expect(Array.isArray(res.body.subjects)).toBe(true);
    expect(Array.isArray(res.body.plans)).toBe(true);
    expect(res.body.student.password).toBeUndefined();
  });

  it('returns 404 for unknown student id', async () => {
    const { token } = await createUser('faculty', 'f@example.com');
    const res = await request(app).get('/api/students/000000000000000000000000')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(404);
  });
});

describe('GET /api/students/rankings', () => {
  it('returns students sorted by total points (descending)', async () => {
    const { token } = await createUser('faculty', 'f@example.com');
    const { token: st1, id: id1 } = await createUser('student', 's1@example.com');
    const { token: st2, id: id2 } = await createUser('student', 's2@example.com');

    // Give s1 more subjects/points
    await request(app).post('/api/subjects').set('Authorization', `Bearer ${st1}`)
      .send({ name: 'DSA', courseId: 'gate-cs', activities: [{ id: 'l', label: 'Lecture', max: 10, value: 9 }] });

    const res = await request(app).get('/api/students/rankings')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    // Verify it's sorted descending
    for (let i = 0; i < res.body.length - 1; i++) {
      expect(res.body[i].totalPoints).toBeGreaterThanOrEqual(res.body[i + 1].totalPoints);
    }
  });
});
