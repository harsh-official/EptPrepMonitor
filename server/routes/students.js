import express from 'express';
import User from '../models/User.js';
import Subject from '../models/Subject.js';
import StudyPlan from '../models/StudyPlan.js';
import Enrollment from '../models/Enrollment.js';
import { protect, requireRole } from '../middleware/auth.js';

const router = express.Router();
router.use(protect, requireRole('faculty', 'admin'));

function safeUser(u) {
  const obj = u.toObject ? u.toObject() : { ...u };
  const { _id, password, __v, ...rest } = obj;
  return { id: String(_id), ...rest };
}
function safeDoc(d) {
  const obj = d.toObject ? d.toObject() : { ...d };
  const { _id, __v, ...rest } = obj;
  return { id: String(_id), ...rest };
}

// GET /api/students?search=&courseId=
router.get('/', async (req, res) => {
  const { search, courseId } = req.query;
  const filter = { role: 'student' };
  if (search) {
    filter.$or = [
      { name:   { $regex: search, $options: 'i' } },
      { rollNo: { $regex: search, $options: 'i' } },
      { email:  { $regex: search, $options: 'i' } },
    ];
  }
  let students = await User.find(filter).select('-password').sort({ name: 1 });
  if (courseId) {
    const enrolled = await Enrollment.find({ courseId, status: 'approved' }).select('studentId');
    const ids = new Set(enrolled.map(e => String(e.studentId)));
    students = students.filter(s => ids.has(String(s._id)));
  }
  res.json(students.map(safeUser));
});

// GET /api/students/rankings  (must come before /:id)
router.get('/rankings', async (req, res) => {
  const students = await User.find({ role: 'student' }).select('-password');
  const result = await Promise.all(students.map(async s => {
    const subjects = await Subject.find({ userId: s._id });
    const totalPoints = subjects.reduce((sum, subj) =>
      sum + (subj.activities || []).reduce((t, a) => t + (Number(a.value) || 0), 0), 0);
    return { ...safeUser(s), totalPoints };
  }));
  res.json(result.sort((a, b) => b.totalPoints - a.totalPoints));
});

// GET /api/students/subject-rankings/:subjectName?courseId=
router.get('/subject-rankings/:subjectId', async (req, res) => {
  const subjects = await Subject.find({ _id: req.params.subjectId });
  const result = subjects.map(s => ({
    ...safeDoc(s),
    total: (s.activities || []).reduce((t, a) => t + (Number(a.value) || 0), 0),
  }));
  res.json(result.sort((a, b) => b.total - a.total));
});

// GET /api/students/:id
router.get('/:id', async (req, res) => {
  const student = await User.findById(req.params.id).select('-password');
  if (!student) return res.status(404).json({ error: 'Not found' });
  const subjects  = await Subject.find({ userId: req.params.id });
  const plans     = await StudyPlan.find({ userId: req.params.id });
  res.json({
    student:  safeUser(student),
    subjects: subjects.map(safeDoc),
    plans:    plans.map(safeDoc),
  });
});

export default router;
