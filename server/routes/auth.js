import express from 'express';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { protect } from '../middleware/auth.js';

const router = express.Router();

function makeToken(id) {
  return jwt.sign({ id }, process.env.JWT_SECRET || 'dev-secret', { expiresIn: '7d' });
}

function safeUser(u) {
  const obj = u.toObject ? u.toObject() : { ...u };
  const { _id, password, __v, ...rest } = obj;
  return { id: String(_id), ...rest };
}

// POST /api/auth/login
router.post('/login', async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'Email and password required' });
  try {
    const user = await User.findOne({ email: email.toLowerCase() });
    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    user.lastLogin = new Date();
    await user.save();
    res.json({ token: makeToken(user._id), user: safeUser(user) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/auth/register  (students self-register)
router.post('/register', async (req, res) => {
  const { email, password, name, courseIds = [] } = req.body;
  if (!email || !password || !name) {
    return res.status(400).json({ error: 'Name, email, and password required' });
  }
  try {
    const exists = await User.findOne({ email: email.toLowerCase() });
    if (exists) return res.status(409).json({ error: 'An account with this email already exists' });
    const user = await User.create({
      name,
      email: email.toLowerCase(),
      password,
      role: 'student',
      courseIds,
    });
    res.status(201).json({ token: makeToken(user._id), user: safeUser(user) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/auth/demo  — instant demo student (no password required)
router.post('/demo', async (req, res) => {
  try {
    let demo = await User.findOne({ email: 'demo@ept.local' });
    if (!demo) {
      demo = await User.create({
        name: 'Demo Student',
        email: 'demo@ept.local',
        role: 'student',
        rollNo: 'DEMO001',
        settings: {
          dailyStudyHours: 6, theme: 'dark',
          revisionReminder: true, dailyReminder: true,
          reminderTime: '08:00', streakAlert: true, weeklyReport: true,
        },
        streak: { current: 5, longest: 10, lastActive: new Date().toISOString() },
      });
    }
    res.json({ token: makeToken(demo._id), user: safeUser(demo) });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/auth/me
router.get('/me', protect, (req, res) => {
  res.json({ user: safeUser(req.user) });
});

export default router;
