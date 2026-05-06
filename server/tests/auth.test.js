import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { connectTestDB, clearTestDB, closeTestDB } from './setup.js';

beforeAll(connectTestDB);
afterAll(closeTestDB);
beforeEach(clearTestDB);

// ─── helpers ────────────────────────────────────────────────
const register = (overrides = {}) =>
  request(app).post('/api/auth/register').send({
    name: 'Test User', email: 'test@example.com', password: 'password123',
    ...overrides,
  });

const login = (email = 'test@example.com', password = 'password123') =>
  request(app).post('/api/auth/login').send({ email, password });

// ─── Registration ────────────────────────────────────────────
describe('POST /api/auth/register', () => {
  it('creates a student account and returns a JWT', async () => {
    const res = await register();
    expect(res.status).toBe(201);
    expect(res.body.token).toBeDefined();
    expect(res.body.user.role).toBe('student');
    expect(res.body.user.email).toBe('test@example.com');
    expect(res.body.user.password).toBeUndefined(); // never leak password
  });

  it('rejects duplicate email with 409', async () => {
    await register();
    const res = await register();
    expect(res.status).toBe(409);
    expect(res.body.error).toMatch(/already exists/i);
  });

  it('rejects missing name with 400', async () => {
    const res = await register({ name: '' });
    expect(res.status).toBe(400);
  });

  it('rejects missing email with 400', async () => {
    const res = await register({ email: '' });
    expect(res.status).toBe(400);
  });

  it('rejects missing password with 400', async () => {
    const res = await register({ password: '' });
    expect(res.status).toBe(400);
  });
});

// ─── Login ───────────────────────────────────────────────────
describe('POST /api/auth/login', () => {
  beforeEach(() => register());

  it('returns JWT on valid credentials', async () => {
    const res = await login();
    expect(res.status).toBe(200);
    expect(res.body.token).toBeDefined();
    expect(res.body.user.email).toBe('test@example.com');
  });

  it('rejects wrong password with 401', async () => {
    const res = await login('test@example.com', 'wrongpassword');
    expect(res.status).toBe(401);
    expect(res.body.error).toMatch(/invalid/i);
  });

  it('rejects unknown email with 401', async () => {
    const res = await login('nobody@example.com', 'password123');
    expect(res.status).toBe(401);
  });

  it('rejects missing fields with 400', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'test@example.com' });
    expect(res.status).toBe(400);
  });
});

// ─── Demo login ──────────────────────────────────────────────
describe('POST /api/auth/demo', () => {
  it('creates a demo user and returns a JWT', async () => {
    const res = await request(app).post('/api/auth/demo').send({});
    expect(res.status).toBe(200);
    expect(res.body.token).toBeDefined();
    expect(res.body.user.email).toBe('demo@ept.local');
  });

  it('returns the same demo user on repeated calls (idempotent)', async () => {
    await request(app).post('/api/auth/demo').send({});
    const res = await request(app).post('/api/auth/demo').send({});
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe('demo@ept.local');
  });
});

// ─── /me ─────────────────────────────────────────────────────
describe('GET /api/auth/me', () => {
  it('returns the current user with a valid token', async () => {
    const { body: { token } } = await register();
    const res = await request(app).get('/api/auth/me')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe('test@example.com');
    expect(res.body.user.password).toBeUndefined();
  });

  it('returns 401 with no token', async () => {
    const res = await request(app).get('/api/auth/me');
    expect(res.status).toBe(401);
  });

  it('returns 401 with a malformed token', async () => {
    const res = await request(app).get('/api/auth/me')
      .set('Authorization', 'Bearer not-a-real-token');
    expect(res.status).toBe(401);
  });
});
