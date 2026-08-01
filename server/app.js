import express from 'express';
import cors from 'cors';
import compression from 'compression';
import path from 'path';
import { fileURLToPath } from 'url';

import subjectRoutes    from './routes/subjects.js';
import courseSubjectRoutes from './routes/courseSubjects.js';
import studyPlanRoutes  from './routes/studyPlans.js';
import courseRoutes     from './routes/courses.js';
import enrollmentRoutes from './routes/enrollments.js';
import studentRoutes, { bulkCreateStatus } from './routes/students.js';
import userRoutes       from './routes/users.js';
import { protect }      from './middleware/auth.js';

const app = express();

app.use(compression());      // gzip responses — large JSON arrays compress 5-10×
app.use(cors({ origin: process.env.CLIENT_ORIGIN || '*', credentials: true }));
app.use(express.json());

// Strip /mentor prefix — the frontend lives at /mentor/ on the parent domain,
// so requests arrive as /mentor/api/*. Rewrite to /api/* for our routes.
app.use((req, _res, next) => {
  if (req.url.startsWith('/mentor/')) {
    req.url = req.url.slice('/mentor'.length);
  }
  next();
});

// /api/me — returns the local User row resolved from the parent JWT.
// Used by the frontend on boot to hydrate session.
app.get('/api/me', protect, (req, res) => {
  const u = req.user.toObject();
  res.json({
    user: {
      id:       String(u._id),
      parentId: u.parentId,
      name:     u.name,
      email:    u.email,
      role:     u.role,
      rollNo:   u.rollNo,
      phone:    u.phone,
      courseIds:u.courseIds,
      settings: u.settings,
      streak:   u.streak,
      progress: u.progress,
      lastLogin:u.lastLogin,
    },
  });
});

// Bulk-create progress poll — mounted BEFORE protected /api/students so it
// bypasses the Mongo-touching auth middleware. In-memory read only.
app.get('/api/students/bulk-create-status', bulkCreateStatus);

app.use('/api/subjects',    subjectRoutes);
app.use('/api/course-subjects', courseSubjectRoutes);
app.use('/api/study-plans', studyPlanRoutes);
app.use('/api/courses',     courseRoutes);
app.use('/api/enrollments', enrollmentRoutes);
app.use('/api/students',    studentRoutes);
app.use('/api/users',       userRoutes);

// Unknown API paths must not fall through to the SPA catch-all below —
// the client would get index.html with a 200 and fail parsing it as JSON.
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

// Serve built frontend in production
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir   = path.join(__dirname, '..', 'dist');
app.use(express.static(distDir));
app.get('*', (_req, res) => res.sendFile(path.join(distDir, 'index.html')));

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error' });
});

export default app;
