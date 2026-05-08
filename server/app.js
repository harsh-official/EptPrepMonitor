import express from 'express';
import cors from 'cors';
import compression from 'compression';
import path from 'path';
import { fileURLToPath } from 'url';

import authRoutes       from './routes/auth.js';
import subjectRoutes    from './routes/subjects.js';
import courseSubjectRoutes from './routes/courseSubjects.js';
import studyPlanRoutes  from './routes/studyPlans.js';
import courseRoutes     from './routes/courses.js';
import enrollmentRoutes from './routes/enrollments.js';
import studentRoutes    from './routes/students.js';
import facultyRoutes    from './routes/faculty.js';
import userRoutes       from './routes/users.js';

const app = express();

app.use(compression());      // gzip responses — large JSON arrays compress 5-10×
app.use(cors({ origin: process.env.CLIENT_ORIGIN || '*', credentials: true }));
app.use(express.json());

app.use('/api/auth',        authRoutes);
app.use('/api/subjects',    subjectRoutes);
app.use('/api/course-subjects', courseSubjectRoutes);
app.use('/api/study-plans', studyPlanRoutes);
app.use('/api/courses',     courseRoutes);
app.use('/api/enrollments', enrollmentRoutes);
app.use('/api/students',    studentRoutes);
app.use('/api/faculty',     facultyRoutes);
app.use('/api/users',       userRoutes);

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
