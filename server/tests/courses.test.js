import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { connectTestDB, clearTestDB, closeTestDB } from './setup.js';
import { makeAuthedUser } from './helpers.js';
import CourseSubject from '../models/CourseSubject.js';
import Subject from '../models/Subject.js';

beforeAll(connectTestDB);
afterAll(closeTestDB);
beforeEach(clearTestDB);

async function getToken(role = 'student', email = 'user@example.com') {
  const { token } = await makeAuthedUser({ role, email, name: role });
  return token;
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

describe('POST /api/courses — default activities propagate course-wide', () => {
  // Course with one template subject and one student copy that already has points.
  async function seed(token) {
    const { body: { id: courseId } } = await request(app).post('/api/courses')
      .set('Authorization', `Bearer ${token}`).send(demoCourse);

    const activities = [
      { id: 'lecture', label: 'Lecture', max: 10 },
      { id: 'mock',    label: 'Mock',    max: 5  },
    ];
    await CourseSubject.create({ courseId, name: 'Algorithms', activities });
    const { id: studentId } = await makeAuthedUser({ role: 'student', email: 'stu@example.com' });
    await Subject.create({
      userId: studentId, courseId, name: 'Algorithms',
      activities: activities.map((a, i) => ({ ...a, value: i === 0 ? 7 : 4 })),
    });
    return { courseId, studentId };
  }

  const saveTemplate = (token, courseId, defaultActivities, applyToExisting = true) =>
    request(app).post('/api/courses')
      .set('Authorization', `Bearer ${token}`)
      .send({ ...demoCourse, id: courseId, defaultActivities, applyToExisting });

  it('rewrites existing course templates and student copies', async () => {
    const token = await getToken('admin', 'admin@example.com');
    const { courseId } = await seed(token);

    const res = await saveTemplate(token, courseId, [
      { id: 'lecture', label: 'Lecture', max: 10 },
      { id: 'mock',    label: 'Mock',    max: 5  },
      { label: 'Revision', max: 5 },
    ]);
    expect(res.status).toBe(200);
    expect(res.body.propagated).toEqual({ templates: 1, subjects: 1 });

    const tpl = await CourseSubject.findOne({ courseId }).lean();
    expect(tpl.activities.map(a => a.id)).toEqual(['lecture', 'mock', 'revision']);

    const sub = await Subject.findOne({ courseId }).lean();
    expect(sub.activities.map(a => [a.id, a.value])).toEqual([
      ['lecture', 7], ['mock', 4], ['revision', 0],   // earned points survive, new one starts at 0
    ]);
  });

  it('keeps points through a label rename and drops removed activities', async () => {
    const token = await getToken('admin', 'admin@example.com');
    const { courseId } = await seed(token);

    await saveTemplate(token, courseId, [{ id: 'lecture', label: 'Video Lecture', max: 10 }]);

    const sub = await Subject.findOne({ courseId }).lean();
    expect(sub.activities).toHaveLength(1);
    expect(sub.activities[0]).toMatchObject({ id: 'lecture', label: 'Video Lecture', value: 7 });
  });

  it('caps a student above the new max', async () => {
    const token = await getToken('admin', 'admin@example.com');
    const { courseId } = await seed(token);

    await saveTemplate(token, courseId, [{ id: 'lecture', label: 'Lecture', max: 5 }]);

    const sub = await Subject.findOne({ courseId }).lean();
    expect(sub.activities[0].value).toBe(5);
  });

  it('leaves subjects in other courses alone', async () => {
    const token = await getToken('admin', 'admin@example.com');
    const { courseId } = await seed(token);
    const { body: { id: otherId } } = await request(app).post('/api/courses')
      .set('Authorization', `Bearer ${token}`).send({ name: 'GATE ME' });
    const { id: studentId } = await makeAuthedUser({ role: 'student', email: 'other@example.com' });
    await Subject.create({
      userId: studentId, courseId: otherId, name: 'Thermo',
      activities: [{ id: 'lecture', label: 'Lecture', max: 10, value: 3 }],
    });

    await saveTemplate(token, courseId, [{ id: 'lecture', label: 'Lecture', max: 2 }]);

    const untouched = await Subject.findOne({ courseId: otherId }).lean();
    expect(untouched.activities[0]).toMatchObject({ max: 10, value: 3 });
  });

  it('stores the template without touching subjects unless a reinit is asked for', async () => {
    const token = await getToken('admin', 'admin@example.com');
    const { courseId } = await seed(token);

    // Same payload, applyToExisting omitted — the template is saved for future
    // subjects, but nothing already in the course is rewritten.
    const res = await saveTemplate(token, courseId, [{ id: 'lecture', label: 'Lecture', max: 3 }], false);
    expect(res.status).toBe(200);
    expect(res.body.propagated).toBeUndefined();

    const sub = await Subject.findOne({ courseId }).lean();
    expect(sub.activities.map(a => [a.id, a.value])).toEqual([['lecture', 7], ['mock', 4]]);

    const tpl = await CourseSubject.findOne({ courseId }).lean();
    expect(tpl.activities).toHaveLength(2);
  });

  it('does not touch subjects when the request omits defaultActivities', async () => {
    const token = await getToken('admin', 'admin@example.com');
    const { courseId } = await seed(token);

    const res = await request(app).post('/api/courses')
      .set('Authorization', `Bearer ${token}`)
      .send({ id: courseId, name: 'Renamed', description: 'x' });
    expect(res.body.propagated).toBeUndefined();

    const sub = await Subject.findOne({ courseId }).lean();
    expect(sub.activities).toHaveLength(2);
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
