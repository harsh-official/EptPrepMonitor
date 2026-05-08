import express from 'express';
import User from '../models/User.js';
import Subject from '../models/Subject.js';
import StudyPlan from '../models/StudyPlan.js';
import Enrollment from '../models/Enrollment.js';
import { protect, requireRole } from '../middleware/auth.js';

const router = express.Router();
router.use(protect);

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

// GET /api/students?search=&courseId=  (faculty/admin)
router.get('/', requireRole('faculty', 'admin'), async (req, res) => {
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

// GET /api/students/rankings?courseId=  — accessible to any authenticated user.
// Aggregates total points across all the student's subjects (optionally scoped to courseId).
router.get('/rankings', async (req, res) => {
  const courseId = req.query.courseId;

  // If courseId is given, restrict to enrolled+approved students for that course.
  let studentFilter = { role: 'student' };
  if (courseId) {
    const enrolled = await Enrollment.find({ courseId, status: 'approved' }).select('studentId');
    studentFilter._id = { $in: enrolled.map(e => e.studentId) };
  }
  const students = await User.find(studentFilter).select('-password').lean();

  // Compute totals via a single aggregation across all matching userIds.
  const ids = students.map(s => s._id);
  const subjFilter = { userId: { $in: ids } };
  if (courseId) subjFilter.courseId = courseId;
  const subjects = await Subject.find(subjFilter).select('userId activities').lean();
  const totalsByUser = new Map();
  for (const s of subjects) {
    const t = (s.activities || []).reduce((sum, a) => sum + (Number(a.value) || 0), 0);
    totalsByUser.set(String(s.userId), (totalsByUser.get(String(s.userId)) || 0) + t);
  }

  const result = students.map(s => ({
    id:           String(s._id),
    name:         s.name,
    rollNo:       s.rollNo || '',
    email:        s.email,
    streak:       s.streak?.current || 0,
    totalPoints:  totalsByUser.get(String(s._id)) || 0,
  }));
  result.sort((a, b) => b.totalPoints - a.totalPoints);
  res.json(result);
});

// GET /api/students/subject-rankings/:subjectId
// Returns all students' progress on the same-named subject (template) as the given subject.
router.get('/subject-rankings/:subjectId', async (req, res) => {
  const ref = await Subject.findById(req.params.subjectId).lean();
  if (!ref) return res.json([]);
  const peers = await Subject.find({
    courseId: ref.courseId,
    name:     ref.name,
  }).lean();
  const userIds = peers.map(p => p.userId);
  const users = await User.find({ _id: { $in: userIds } }).select('name rollNo streak').lean();
  const userMap = new Map(users.map(u => [String(u._id), u]));

  const result = peers.map(p => {
    const u = userMap.get(String(p.userId)) || {};
    const activityPoints = Object.fromEntries(
      (p.activities || []).map(a => [a.id, Number(a.value) || 0])
    );
    const subjectTotal = (p.activities || []).reduce((s, a) => s + (Number(a.value) || 0), 0);
    return {
      id:        String(p.userId),
      name:      u.name || 'Student',
      rollNo:    u.rollNo || '',
      streak:    u.streak?.current || 0,
      activityPoints,
      subjectTotal,
    };
  });
  result.sort((a, b) => b.subjectTotal - a.subjectTotal);
  res.json(result);
});

// GET /api/students/:id  (faculty/admin)
router.get('/:id', requireRole('faculty', 'admin'), async (req, res) => {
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
