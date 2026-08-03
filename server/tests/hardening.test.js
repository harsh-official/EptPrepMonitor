import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import mongoose from 'mongoose';
import request from 'supertest';
import app from '../app.js';
import { connectTestDB, clearTestDB, closeTestDB } from './setup.js';
import { makeAuthedUser } from './helpers.js';
import User from '../models/User.js';
import Course from '../models/Course.js';
import Enrollment from '../models/Enrollment.js';

beforeAll(connectTestDB);
afterAll(closeTestDB);
beforeEach(clearTestDB);
// One test drops the unique index to emulate an older database — put it back
// so it can't leak into whatever runs next.
afterEach(async () => {
  await Enrollment.syncIndexes().catch(() => {});
});

describe('malformed ids are rejected, not fatal', () => {
  // Each of these used to reject inside an un-awaited handler: Express never
  // answered and Node's unhandled-rejection default killed the process.
  const cases = [
    ['/api/enrollments?courseId=not-an-id', 'student'],
    ['/api/enrollments?studentId=not-an-id', 'admin'],
    ['/api/students/nope', 'admin'],
    ['/api/students/subject-rankings/nope', 'student'],
    ['/api/students/rankings?courseId=nope', 'student'],
    ['/api/users/nope', 'admin'],
  ];

  for (const [path, role] of cases) {
    it(`answers ${path}`, async () => {
      const { token } = await makeAuthedUser({ role, email: `${role}-${path.length}@e.com` });
      const res = await request(app).get(path).set('Authorization', `Bearer ${token}`);
      expect(res.status).toBeLessThan(500);
    });
  }

  it('returns JSON 404 for an unknown API path instead of the SPA shell', async () => {
    const res = await request(app).get('/api/does-not-exist');
    expect(res.status).toBe(404);
    expect(res.body.error).toBeDefined();
  });
});

describe('enrollment ownership', () => {
  it('a student cannot read another student\'s enrollments', async () => {
    const { token } = await makeAuthedUser({ role: 'student', email: 'snoop@e.com' });
    const { id: victim } = await makeAuthedUser({ role: 'student', email: 'victim@e.com' });
    const course = await Course.create({ name: 'Private' });
    await Enrollment.create({ studentId: victim, courseId: course._id, status: 'approved' });

    const res = await request(app).get(`/api/enrollments?studentId=${victim}`)
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('an admin still can', async () => {
    const { token } = await makeAuthedUser({ role: 'admin', email: 'admin@e.com' });
    const { id: student } = await makeAuthedUser({ role: 'student', email: 'stu@e.com' });
    const course = await Course.create({ name: 'Private' });
    await Enrollment.create({ studentId: student, courseId: course._id, status: 'approved' });

    const res = await request(app).get(`/api/enrollments?studentId=${student}`)
      .set('Authorization', `Bearer ${token}`);
    expect(res.body).toHaveLength(1);
  });
});

describe('contact details in rankings', () => {
  async function seedPeer() {
    const { id: peer } = await makeAuthedUser({ role: 'student', email: 'peer@e.com' });
    await User.findByIdAndUpdate(peer, { phone: '9998887777' });
    const course = await Course.create({ name: 'Shared' });
    await Enrollment.create({ studentId: peer, courseId: course._id, status: 'approved' });
  }

  it('a student does not receive peers\' phone or email', async () => {
    await seedPeer();
    const { token } = await makeAuthedUser({ role: 'student', email: 'me@e.com' });
    const res = await request(app).get('/api/students/rankings')
      .set('Authorization', `Bearer ${token}`);
    expect(res.body.length).toBeGreaterThan(0);
    for (const row of res.body) {
      expect(row.phone).toBeUndefined();
      expect(row.email).toBeUndefined();
      expect(row.name).toBeDefined();   // leaderboard still works
    }
  });

  it('an admin does', async () => {
    await seedPeer();
    const { token } = await makeAuthedUser({ role: 'admin', email: 'admin@e.com' });
    const res = await request(app).get('/api/students/rankings')
      .set('Authorization', `Bearer ${token}`);
    expect(res.body[0].phone).toBe('9998887777');
    expect(res.body[0].email).toBe('peer@e.com');
  });
});

describe('profile updates', () => {
  it('ignores fields outside the allowed set', async () => {
    const { token, id, user } = await makeAuthedUser({ role: 'student', email: 'mass@e.com' });
    const res = await request(app).put('/api/users/profile')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'New Name', phone: '12345', parentId: 'HIJACKED', progress: 999, email: 'other@e.com' });
    expect(res.status).toBe(200);

    const after = await User.findById(id).lean();
    expect(after.name).toBe('New Name');
    expect(after.phone).toBe('12345');
    expect(after.parentId).toBe(user.parentId);   // session key untouched
    expect(after.email).toBe('mass@e.com');
    expect(after.progress).toBe(0);
  });

  it('serves the new name immediately, not the cached one', async () => {
    const { token } = await makeAuthedUser({ role: 'student', email: 'cache@e.com', name: 'Old' });
    await request(app).get('/api/me').set('Authorization', `Bearer ${token}`);   // warm the cache
    await request(app).put('/api/users/profile')
      .set('Authorization', `Bearer ${token}`).send({ name: 'Fresh' });

    const me = await request(app).get('/api/me').set('Authorization', `Bearer ${token}`);
    expect(me.body.user.name).toBe('Fresh');
  });
});

describe('settings persistence', () => {
  it('keeps the fields the settings page writes', async () => {
    const { token } = await makeAuthedUser({ role: 'student', email: 'prefs@e.com' });
    await request(app).put('/api/users/settings')
      .set('Authorization', `Bearer ${token}`)
      .send({ preferredTime: 'night', adminDigest: false, errorReports: false, dailyStudyHours: 9 });

    const me = await request(app).get('/api/me').set('Authorization', `Bearer ${token}`);
    // These three used to be absent from the schema and were dropped on save,
    // so the dropdown and both toggles reset on every reload.
    expect(me.body.user.settings.preferredTime).toBe('night');
    expect(me.body.user.settings.adminDigest).toBe(false);
    expect(me.body.user.settings.errorReports).toBe(false);
    expect(me.body.user.settings.dailyStudyHours).toBe(9);
  });
});

describe('student search', () => {
  it('handles regex metacharacters as literal text', async () => {
    const { token } = await makeAuthedUser({ role: 'admin', email: 'admin@e.com' });
    await makeAuthedUser({ role: 'student', email: 'cpp@e.com', name: 'C++ Learner' });

    const broken = await request(app).get('/api/students?search=%28')
      .set('Authorization', `Bearer ${token}`);
    expect(broken.status).toBe(200);

    const literal = await request(app).get('/api/students?search=C%2B%2B')
      .set('Authorization', `Bearer ${token}`);
    expect(literal.status).toBe(200);
    expect(literal.body.map(s => s.name)).toContain('C++ Learner');
  });
});

describe('auto-enrolment', () => {
  it('creates exactly one row under concurrent requests', async () => {
    await Course.create({ name: 'GATE CS' });
    const { token } = await makeAuthedUser({ role: 'student', email: 'race@e.com' });

    await Promise.all(Array.from({ length: 6 }, () =>
      request(app).get('/api/study-plans').set('Authorization', `Bearer ${token}`)));

    expect(await Enrollment.countDocuments({})).toBe(1);
  });

  it('does not list a student twice when duplicate rows already exist', async () => {
    const course = await Course.create({ name: 'Dup' });
    const { id: student } = await makeAuthedUser({ role: 'student', email: 'dup@e.com' });

    // Reproduce a database written before the unique index existed: drop it,
    // insert the duplicate pair, and confirm the rankings still show one row.
    const col = mongoose.connection.db.collection('enrollments');
    await col.dropIndex('studentId_1_courseId_1').catch(() => {});
    const pair = {
      studentId: new mongoose.Types.ObjectId(student),
      courseId: course._id,
      status: 'approved',
      requestedAt: new Date(),
    };
    await col.insertMany([{ ...pair }, { ...pair }]);
    expect(await col.countDocuments({})).toBe(2);

    const { token } = await makeAuthedUser({ role: 'admin', email: 'admin@e.com' });
    const res = await request(app).get('/api/students/rankings')
      .set('Authorization', `Bearer ${token}`);
    expect(res.body.filter(r => r.id === student)).toHaveLength(1);
  });
});

describe('role escalation', () => {
  // A student sent X-EPT-Role: admin and was promoted in the database for
  // good, which is how a shared browser turned a student into an admin.
  it('ignores the X-EPT-Role header', async () => {
    const { token, id } = await makeAuthedUser({ role: 'student', email: 'climber@e.com' });

    const me = await request(app).get('/api/me')
      .set('Authorization', `Bearer ${token}`)
      .set('X-EPT-Role', 'admin');
    expect(me.body.user.role).toBe('student');
    expect((await User.findById(id).lean()).role).toBe('student');

    const adminOnly = await request(app).get('/api/students')
      .set('Authorization', `Bearer ${token}`)
      .set('X-EPT-Role', 'admin');
    expect(adminOnly.status).toBe(403);
  });

  it('does not let the header provision a new account as admin', async () => {
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({
      id: 'brand-new-parent-id', email: 'fresh@e.com',
      exp: Math.floor(Date.now() / 1000) + 3600,
    })}.sig`;

    const me = await request(app).get('/api/me')
      .set('Authorization', `Bearer ${token}`)
      .set('X-EPT-Role', 'admin');
    expect(me.body.user.role).toBe('student');
  });

  it('still grants admin from the signed superAdmin claim', async () => {
    const { token } = await makeAuthedUser({ role: 'admin', email: 'realadmin@e.com' });
    const me = await request(app).get('/api/me').set('Authorization', `Bearer ${token}`);
    expect(me.body.user.role).toBe('admin');
    expect((await request(app).get('/api/students')
      .set('Authorization', `Bearer ${token}`)).status).toBe(200);
  });
});

describe('expired tokens', () => {
  it('rejects an exp expressed in milliseconds', async () => {
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({
      id: 'abc123', email: 'exp@e.com',
      exp: Date.now() - 60_000,   // ms, already past
    })}.sig`;

    const res = await request(app).get('/api/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
  });
});
