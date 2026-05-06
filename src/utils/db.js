// Database helper — REST API calls to Express/MongoDB backend.
// Falls back to in-memory demo data when the API is unreachable.
import { api } from './api.js';
import { getCurrentUserData } from './auth.js';

// ============================================================
// CLIENT-SIDE ROLE GUARDS
// Mirrors server guards for instant UI feedback (not a security
// boundary — the server re-checks every request).
// ============================================================
function _role()            { return getCurrentUserData()?.role; }
function _currentId()       { return getCurrentUserData()?.id; }
function _isAdmin()         { return _role() === 'admin'; }
function _isFacultyOrAdmin(){ const r = _role(); return r === 'faculty' || r === 'admin'; }
function _denied()          { return { success: false, error: 'Not found' }; }

// ============================================================
// ACTIVITY MODEL
// ============================================================
export const DEFAULT_ACTIVITY_TEMPLATE = Object.freeze([
  { id: 'lecture',   label: 'Lecture',    max: 10 },
  { id: 'pyq',       label: 'PYQ',        max: 10 },
  { id: 'mock',      label: 'Mock',       max: 5  },
  { id: 'revision1', label: 'Revision 1', max: 5  },
  { id: 'revision2', label: 'Revision 2', max: 5  },
]);

export function getDefaultActivities() {
  return DEFAULT_ACTIVITY_TEMPLATE.map(a => ({ ...a, value: 0 }));
}

function _pts(values = []) {
  const out = {};
  DEFAULT_ACTIVITY_TEMPLATE.forEach((a, i) => {
    const v = Number(values[i]);
    out[a.id] = Number.isFinite(v) ? Math.max(0, Math.min(v, a.max)) : 0;
  });
  return out;
}

function _mkActivities(values) {
  return DEFAULT_ACTIVITY_TEMPLATE.map((a, i) => {
    const v = Number(values?.[i]);
    return { ...a, value: Number.isFinite(v) ? Math.max(0, Math.min(v, a.max)) : 0 };
  });
}

export const ACTIVITY_CONFIG = Object.fromEntries(
  DEFAULT_ACTIVITY_TEMPLATE.map(a => [a.id, { label: a.label, max: a.max }])
);
export const MAX_POINTS_PER_SUBJECT = DEFAULT_ACTIVITY_TEMPLATE.reduce((s, a) => s + a.max, 0);

// ============================================================
// DEMO DATA (used as offline / development fallback)
// ============================================================
const DEMO_COURSES = [
  { id: 'gate-cs', name: 'GATE CS', description: 'GATE Computer Science' },
  { id: 'gate-ec', name: 'GATE EC', description: 'GATE Electronics & Communication' },
];

let demoSubjects = [
  { id: 'dsa',     name: 'Data Structures & Algorithms', color: '#818cf8', isCustom: false, courseId: 'gate-cs', activities: _mkActivities([7, 8, 3, 5, 2]) },
  { id: 'os',      name: 'Operating Systems',            color: '#34d399', isCustom: false, courseId: 'gate-cs', activities: _mkActivities([4, 3, 1, 2, 0]) },
  { id: 'dbms',    name: 'Database Management',          color: '#f472b6', isCustom: false, courseId: 'gate-cs', activities: _mkActivities([6, 5, 4, 3, 1]) },
  { id: 'cn',      name: 'Computer Networks',            color: '#fb923c', isCustom: false, courseId: 'gate-cs', activities: _mkActivities([2, 1, 0, 1, 0]) },
  { id: 'math',    name: 'Engineering Mathematics',      color: '#a78bfa', isCustom: false, courseId: 'gate-cs', activities: _mkActivities([5, 4, 2, 3, 1]) },
  { id: 'apt',     name: 'Aptitude & Reasoning',         color: '#fbbf24', isCustom: false, courseId: 'gate-cs', activities: _mkActivities([8, 7, 4, 5, 3]) },
  { id: 'signals', name: 'Signals & Systems',            color: '#38bdf8', isCustom: false, courseId: 'gate-ec', activities: _mkActivities([6, 5, 3, 4, 2]) },
  { id: 'analog',  name: 'Analog Circuits',              color: '#fb7185', isCustom: false, courseId: 'gate-ec', activities: _mkActivities([3, 2, 1, 2, 0]) },
  { id: 'digital', name: 'Digital Electronics',          color: '#4ade80', isCustom: false, courseId: 'gate-ec', activities: _mkActivities([7, 6, 4, 5, 3]) },
  { id: 'comms',   name: 'Communication Systems',        color: '#c084fc', isCustom: false, courseId: 'gate-ec', activities: _mkActivities([4, 3, 2, 3, 1]) },
  { id: 'emf',     name: 'Electromagnetic Fields',       color: '#facc15', isCustom: false, courseId: 'gate-ec', activities: _mkActivities([2, 1, 0, 1, 0]) },
];

function _cloneSubject(s) {
  return { ...s, activities: (s.activities || []).map(a => ({ ...a })) };
}

const DEMO_ENROLLMENTS = [
  { id: 'e1',  studentId: 's1',  courseId: 'gate-cs', status: 'approved', requestedAt: '2026-03-01T10:00:00Z', resolvedAt: '2026-03-02T09:00:00Z', resolvedBy: 'f1' },
  { id: 'e2',  studentId: 's2',  courseId: 'gate-cs', status: 'approved', requestedAt: '2026-03-01T11:00:00Z', resolvedAt: '2026-03-02T09:30:00Z', resolvedBy: 'f1' },
  { id: 'e3',  studentId: 's3',  courseId: 'gate-cs', status: 'approved', requestedAt: '2026-03-02T08:00:00Z', resolvedAt: '2026-03-02T14:00:00Z', resolvedBy: 'a1' },
  { id: 'e4',  studentId: 's4',  courseId: 'gate-cs', status: 'approved', requestedAt: '2026-03-01T09:00:00Z', resolvedAt: '2026-03-01T15:00:00Z', resolvedBy: 'f1' },
  { id: 'e5',  studentId: 's5',  courseId: 'gate-cs', status: 'approved', requestedAt: '2026-03-03T10:00:00Z', resolvedAt: '2026-03-04T08:00:00Z', resolvedBy: 'f1' },
  { id: 'e6',  studentId: 's6',  courseId: 'gate-cs', status: 'approved', requestedAt: '2026-03-01T12:00:00Z', resolvedAt: '2026-03-02T10:00:00Z', resolvedBy: 'f1' },
  { id: 'e7',  studentId: 's7',  courseId: 'gate-cs', status: 'approved', requestedAt: '2026-03-04T09:00:00Z', resolvedAt: '2026-03-05T08:00:00Z', resolvedBy: 'a1' },
  { id: 'e8',  studentId: 's8',  courseId: 'gate-cs', status: 'approved', requestedAt: '2026-03-01T14:00:00Z', resolvedAt: '2026-03-02T11:00:00Z', resolvedBy: 'f1' },
  { id: 'e9',  studentId: 's9',  courseId: 'gate-cs', status: 'approved', requestedAt: '2026-03-02T09:00:00Z', resolvedAt: '2026-03-03T08:00:00Z', resolvedBy: 'f1' },
  { id: 'e10', studentId: 's10', courseId: 'gate-cs', status: 'approved', requestedAt: '2026-03-01T16:00:00Z', resolvedAt: '2026-03-02T12:00:00Z', resolvedBy: 'f1' },
  { id: 'e11', studentId: 's11', courseId: 'gate-ec', status: 'approved', requestedAt: '2026-03-01T10:00:00Z', resolvedAt: '2026-03-02T08:00:00Z', resolvedBy: 'f2' },
  { id: 'e12', studentId: 's12', courseId: 'gate-ec', status: 'approved', requestedAt: '2026-03-01T11:00:00Z', resolvedAt: '2026-03-02T09:00:00Z', resolvedBy: 'f2' },
  { id: 'e13', studentId: 's13', courseId: 'gate-ec', status: 'approved', requestedAt: '2026-03-02T08:00:00Z', resolvedAt: '2026-03-03T08:00:00Z', resolvedBy: 'f2' },
  { id: 'e14', studentId: 's14', courseId: 'gate-ec', status: 'approved', requestedAt: '2026-03-03T09:00:00Z', resolvedAt: '2026-03-04T08:00:00Z', resolvedBy: 'f2' },
  { id: 'e15', studentId: 's1',  courseId: 'gate-ec', status: 'approved', requestedAt: '2026-04-08T10:00:00Z', resolvedAt: '2026-04-09T08:00:00Z', resolvedBy: 'f2' },
  { id: 'e16', studentId: 's4',  courseId: 'gate-ec', status: 'pending',  requestedAt: '2026-04-09T14:00:00Z', resolvedAt: null, resolvedBy: null },
  { id: 'e17', studentId: 's7',  courseId: 'gate-ec', status: 'rejected', requestedAt: '2026-04-05T09:00:00Z', resolvedAt: '2026-04-06T10:00:00Z', resolvedBy: 'f2' },
];

const DEMO_FACULTY = [
  { id: 'f1', name: 'Prof. Sharma', email: 'sharma@ept.com', role: 'faculty', courseIds: ['gate-cs'], createdAt: '2026-01-15T10:00:00Z', lastLogin: '2026-04-10T09:00:00Z' },
  { id: 'f2', name: 'Dr. Gupta',    email: 'gupta@ept.com',  role: 'faculty', courseIds: ['gate-ec'], createdAt: '2026-01-20T10:00:00Z', lastLogin: '2026-04-09T16:00:00Z' },
  { id: 'f3', name: 'Dr. Menon',    email: 'menon@ept.com',  role: 'faculty', courseIds: ['gate-cs', 'gate-ec'], createdAt: '2026-02-10T10:00:00Z', lastLogin: '2026-04-08T11:00:00Z' },
];

let enrollments = [...DEMO_ENROLLMENTS];
let faculty     = [...DEMO_FACULTY];

const DEMO_STUDENTS = [
  { id: 's1',  name: 'Harsh Kumar',  rollNo: 'CS2024001', email: 'harsh@example.com',  progress: 45, streak: 12, lastActive: '2 hrs ago',   lastDataUpdated: '2026-04-10T07:45:00Z', course: 'GATE CS', courseId: 'gate-cs', lastLogin: '2026-04-10T08:30:00Z',
    subjectPoints: { dsa: _pts([7,8,3,5,2]),  os: _pts([4,3,1,2,0]),  dbms: _pts([6,5,4,3,1]),  cn: _pts([2,1,0,1,0]),  math: _pts([5,4,2,3,1]),  apt: _pts([8,7,4,5,3]) } },
  { id: 's2',  name: 'Priya Sharma', rollNo: 'CS2024002', email: 'priya@example.com',  progress: 72, streak: 21, lastActive: '30 mins ago',  lastDataUpdated: '2026-04-10T09:00:00Z', course: 'GATE CS', courseId: 'gate-cs', lastLogin: '2026-04-10T09:15:00Z',
    subjectPoints: { dsa: _pts([10,9,5,5,4]), os: _pts([7,6,3,5,2]),  dbms: _pts([8,7,4,5,3]),  cn: _pts([5,4,2,3,1]),  math: _pts([6,5,3,4,2]),  apt: _pts([9,8,5,5,4]) } },
  { id: 's3',  name: 'Rahul Verma',  rollNo: 'CS2024003', email: 'rahul@example.com',  progress: 38, streak: 5,  lastActive: '1 hr ago',     lastDataUpdated: '2026-04-09T17:30:00Z', course: 'GATE CS', courseId: 'gate-cs', lastLogin: '2026-04-09T18:00:00Z',
    subjectPoints: { dsa: _pts([5,4,2,3,1]),  os: _pts([3,2,1,1,0]),  dbms: _pts([4,3,2,2,1]),  cn: _pts([3,2,1,2,0]),  math: _pts([4,3,1,2,1]),  apt: _pts([6,5,3,4,2]) } },
  { id: 's4',  name: 'Anita Singh',  rollNo: 'CS2024004', email: 'anita@example.com',  progress: 85, streak: 30, lastActive: '15 mins ago',  lastDataUpdated: '2026-04-10T09:50:00Z', course: 'GATE CS', courseId: 'gate-cs', lastLogin: '2026-04-10T10:00:00Z',
    subjectPoints: { dsa: _pts([10,10,5,5,5]),os: _pts([8,7,4,5,3]),  dbms: _pts([9,8,5,5,4]),  cn: _pts([6,5,3,4,2]),  math: _pts([7,6,4,5,3]),  apt: _pts([10,9,5,5,4]) } },
  { id: 's5',  name: 'Vikram Patel', rollNo: 'CS2024005', email: 'vikram@example.com', progress: 22, streak: 2,  lastActive: '1 day ago',    lastDataUpdated: '2026-04-08T13:00:00Z', course: 'GATE CS', courseId: 'gate-cs', lastLogin: '2026-04-08T14:30:00Z',
    subjectPoints: { dsa: _pts([3,2,1,1,0]),  os: _pts([2,1,0,1,0]),  dbms: _pts([3,2,1,1,0]),  cn: _pts([1,1,0,0,0]),  math: _pts([2,2,1,1,0]),  apt: _pts([4,3,2,3,1]) } },
  { id: 's6',  name: 'Neha Gupta',   rollNo: 'CS2024006', email: 'neha@example.com',   progress: 55, streak: 14, lastActive: '45 mins ago',  lastDataUpdated: '2026-04-10T07:00:00Z', course: 'GATE CS', courseId: 'gate-cs', lastLogin: '2026-04-10T07:45:00Z',
    subjectPoints: { dsa: _pts([8,6,4,5,3]),  os: _pts([5,4,2,3,1]),  dbms: _pts([6,5,3,4,2]),  cn: _pts([3,2,1,2,1]),  math: _pts([5,4,2,3,1]),  apt: _pts([7,6,3,5,2]) } },
  { id: 's7',  name: 'Amit Joshi',   rollNo: 'CS2024007', email: 'amit@example.com',   progress: 18, streak: 0,  lastActive: '3 days ago',   lastDataUpdated: '2026-04-06T15:00:00Z', course: 'GATE CS', courseId: 'gate-cs', lastLogin: '2026-04-07T11:00:00Z',
    subjectPoints: { dsa: _pts([3,2,1,1,0]),  os: _pts([1,1,0,0,0]),  dbms: _pts([2,1,1,1,0]),  cn: _pts([1,0,0,0,0]),  math: _pts([2,1,0,1,0]),  apt: _pts([4,3,2,3,1]) } },
  { id: 's8',  name: 'Sanya Mehta',  rollNo: 'CS2024008', email: 'sanya@example.com',  progress: 67, streak: 18, lastActive: '1 hr ago',     lastDataUpdated: '2026-04-10T05:45:00Z', course: 'GATE CS', courseId: 'gate-cs', lastLogin: '2026-04-10T06:30:00Z',
    subjectPoints: { dsa: _pts([9,8,4,5,3]),  os: _pts([6,5,3,4,2]),  dbms: _pts([7,6,4,5,3]),  cn: _pts([4,3,2,3,1]),  math: _pts([6,5,3,4,2]),  apt: _pts([8,7,4,5,3]) } },
  { id: 's9',  name: 'Karan Reddy',  rollNo: 'CS2024009', email: 'karan@example.com',  progress: 41, streak: 8,  lastActive: '4 hrs ago',    lastDataUpdated: '2026-04-10T03:30:00Z', course: 'GATE CS', courseId: 'gate-cs', lastLogin: '2026-04-10T04:00:00Z',
    subjectPoints: { dsa: _pts([6,5,2,4,1]),  os: _pts([3,2,1,2,0]),  dbms: _pts([5,4,2,3,1]),  cn: _pts([2,1,1,1,0]),  math: _pts([4,3,2,2,1]),  apt: _pts([6,5,3,4,2]) } },
  { id: 's10', name: 'Divya Nair',   rollNo: 'CS2024010', email: 'divya@example.com',  progress: 61, streak: 16, lastActive: '20 mins ago',  lastDataUpdated: '2026-04-10T09:20:00Z', course: 'GATE CS', courseId: 'gate-cs', lastLogin: '2026-04-10T09:45:00Z',
    subjectPoints: { dsa: _pts([8,7,4,5,3]),  os: _pts([5,4,2,3,1]),  dbms: _pts([7,6,3,5,2]),  cn: _pts([4,3,1,2,1]),  math: _pts([5,4,3,3,2]),  apt: _pts([7,6,4,5,3]) } },
  { id: 's11', name: 'Rohit Bose',   rollNo: 'EC2024001', email: 'rohit@example.com',  progress: 58, streak: 10, lastActive: '1 hr ago',     lastDataUpdated: '2026-04-10T06:30:00Z', course: 'GATE EC', courseId: 'gate-ec', lastLogin: '2026-04-10T07:00:00Z',
    subjectPoints: { signals: _pts([7,6,3,5,2]), analog: _pts([4,3,1,2,1]), digital: _pts([8,7,4,5,3]), comms: _pts([5,4,2,3,1]), emf: _pts([3,2,1,2,0]) } },
  { id: 's12', name: 'Meera Iyer',   rollNo: 'EC2024002', email: 'meera@example.com',  progress: 74, streak: 22, lastActive: '10 mins ago',  lastDataUpdated: '2026-04-10T10:00:00Z', course: 'GATE EC', courseId: 'gate-ec', lastLogin: '2026-04-10T10:20:00Z',
    subjectPoints: { signals: _pts([9,8,4,5,3]), analog: _pts([6,5,3,4,2]), digital: _pts([9,8,5,5,4]), comms: _pts([6,5,3,4,2]), emf: _pts([4,3,2,3,1]) } },
  { id: 's13', name: 'Arjun Rao',    rollNo: 'EC2024003', email: 'arjun@example.com',  progress: 42, streak: 6,  lastActive: '3 hrs ago',    lastDataUpdated: '2026-04-09T19:00:00Z', course: 'GATE EC', courseId: 'gate-ec', lastLogin: '2026-04-09T20:00:00Z',
    subjectPoints: { signals: _pts([5,4,2,3,1]), analog: _pts([3,2,1,1,0]), digital: _pts([6,5,3,4,2]), comms: _pts([3,2,1,2,1]), emf: _pts([2,2,1,1,0]) } },
  { id: 's14', name: 'Pooja Das',    rollNo: 'EC2024004', email: 'pooja@example.com',  progress: 31, streak: 3,  lastActive: '5 hrs ago',    lastDataUpdated: '2026-04-09T14:00:00Z', course: 'GATE EC', courseId: 'gate-ec', lastLogin: '2026-04-09T15:30:00Z',
    subjectPoints: { signals: _pts([4,3,1,2,1]), analog: _pts([2,1,0,1,0]), digital: _pts([5,4,2,3,1]), comms: _pts([3,2,1,2,0]), emf: _pts([2,1,0,1,0]) } },
];

DEMO_STUDENTS.forEach(s => {
  s.totalPoints = Object.values(s.subjectPoints).reduce(
    (sum, sp) => sum + Object.values(sp).reduce((t, v) => t + (Number(v) || 0), 0), 0
  );
});

const DEMO_STUDY_PLANS = [
  { id: 'p1', date: '2026-04-09', subject: 'Data Structures', topic: 'Trees & Graphs',      type: 'Video Lecture',       startTime: '09:00', endTime: '11:00', completed: false },
  { id: 'p2', date: '2026-04-09', subject: 'Operating Systems', topic: 'Process Scheduling', type: 'PYQ Practice',        startTime: '11:30', endTime: '12:30', completed: false },
  { id: 'p3', date: '2026-04-09', subject: 'DBMS',            topic: 'Normalization',        type: 'Practice Questions',  startTime: '14:00', endTime: '15:30', completed: true  },
  { id: 'p4', date: '2026-04-09', subject: 'Aptitude',         topic: 'Time & Work',         type: 'Revision',            startTime: '16:00', endTime: '17:00', completed: false },
  { id: 'p5', date: '2026-04-10', subject: 'Computer Networks',topic: 'OSI Model',           type: 'Video Lecture',       startTime: '09:00', endTime: '10:30', completed: false },
  { id: 'p6', date: '2026-04-10', subject: 'Mathematics',      topic: 'Linear Algebra',      type: 'Practice Questions',  startTime: '11:00', endTime: '13:00', completed: false },
  { id: 'p7', date: '2026-04-11', subject: 'Data Structures',  topic: 'Dynamic Programming', type: 'Video Lecture',       startTime: '10:00', endTime: '12:00', completed: false },
  { id: 'p8', date: '2026-04-12', subject: 'Operating Systems',topic: 'Memory Management',   type: 'Video Lecture',       startTime: '09:00', endTime: '11:00', completed: false },
];

// ============================================================
// PURE CALCULATION FUNCTIONS (unchanged — no I/O)
// ============================================================
export function getSubjectActivities(subject) {
  if (subject && Array.isArray(subject.activities)) return subject.activities;
  if (subject && DEFAULT_ACTIVITY_TEMPLATE.some(a => a.id in subject)) {
    return DEFAULT_ACTIVITY_TEMPLATE.map(a => ({ ...a, value: Number(subject[a.id]) || 0 }));
  }
  if (subject && ('videoLecture' in subject || 'mockTest' in subject)) {
    const legacyMap = [['videoLecture', 10], ['pyq', 10], ['practiceQuestions', 5], ['revision', 10], ['mockTest', 5]];
    return DEFAULT_ACTIVITY_TEMPLATE.map((a, i) => {
      const [legacyKey, legacyMax] = legacyMap[i] || [];
      const raw = Number(subject[legacyKey]) || 0;
      const scaled = legacyMax > a.max ? Math.round((raw / legacyMax) * a.max) : raw;
      return { ...a, value: Math.max(0, Math.min(scaled, a.max)) };
    });
  }
  return getDefaultActivities();
}

export function getSubjectTotalPoints(subject) {
  return getSubjectActivities(subject).reduce((sum, a) => sum + (Number(a.value) || 0), 0);
}

export function getSubjectMaxPoints(subject) {
  return getSubjectActivities(subject).reduce((sum, a) => sum + (Number(a.max) || 0), 0);
}

export function calculateOverallProgress(subjects) {
  if (!subjects || subjects.length === 0) return 0;
  const totalPoints = subjects.reduce((sum, s) => sum + getSubjectTotalPoints(s), 0);
  const maxPoints   = subjects.reduce((sum, s) => sum + getSubjectMaxPoints(s), 0);
  return maxPoints > 0 ? Math.round((totalPoints / maxPoints) * 100) : 0;
}

export function countCompletedSubjects(subjects) {
  let completed = 0;
  const total = subjects.length;
  subjects.forEach(s => {
    const max = getSubjectMaxPoints(s);
    if (max > 0 && getSubjectTotalPoints(s) === max) completed++;
  });
  return { completed, total };
}

// ============================================================
// SUBJECTS  (API → demo fallback)
// ============================================================
export async function getUserSubjects(userId, courseId) {
  try {
    const qs = courseId ? `?courseId=${courseId}` : '';
    return await api.get(`/subjects${qs}`);
  } catch {
    const cid = courseId || 'gate-cs';
    return demoSubjects.filter(s => s.courseId === cid).map(_cloneSubject);
  }
}

function _sanitizeActivities(activities) {
  if (!Array.isArray(activities)) return null;
  if (activities.length === 0 || activities.length > 15) return null;
  const seenIds = new Set();
  const cleaned = [];
  for (const a of activities) {
    if (!a || typeof a !== 'object') return null;
    const label = String(a.label || '').trim();
    if (!label || label.length > 60) return null;
    const max = Number(a.max);
    if (!Number.isFinite(max) || max < 1 || max > 100) return null;
    const value = Math.max(0, Math.min(Number(a.value) || 0, max));
    let id = String(a.id || '').trim() || label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || ('act-' + (cleaned.length + 1));
    while (seenIds.has(id)) id = id + '-' + (cleaned.length + 1);
    seenIds.add(id);
    cleaned.push({ id, label, max: Math.round(max), value });
  }
  return cleaned;
}

function _slugify(name) {
  return String(name || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

export async function saveSubject(userId, subject) {
  if (!_isFacultyOrAdmin() && userId !== _currentId()) return _denied();
  if (!subject || typeof subject !== 'object') return _denied();
  const name = String(subject.name || '').trim();
  if (!name || name.length > 80) return _denied();
  const activities = subject.activities ? _sanitizeActivities(subject.activities) : getDefaultActivities();
  if (!activities) return _denied();
  const clean = {
    id: subject.id || _slugify(name) || ('subj-' + Date.now()),
    name, color: String(subject.color || '#818cf8').slice(0, 24),
    isCustom: !!subject.isCustom, courseId: String(subject.courseId || '').trim(), activities,
  };
  try {
    return await api.post('/subjects', { ...clean, userId });
  } catch {
    const idx = demoSubjects.findIndex(s => s.id === clean.id);
    if (idx >= 0) demoSubjects[idx] = { ...demoSubjects[idx], ...clean };
    else demoSubjects.push(clean);
    return { success: true, id: clean.id };
  }
}

export async function deleteSubject(subjectId) {
  try {
    return await api.delete(`/subjects/${subjectId}`);
  } catch {
    demoSubjects = demoSubjects.filter(s => s.id !== subjectId);
    return { success: true };
  }
}

// ============================================================
// ACTIVITY MUTATIONS (admin only)
// ============================================================
export async function addSubjectActivity(subjectId, data) {
  if (!_isAdmin()) return _denied();
  try {
    return await api.post(`/subjects/${subjectId}/activities`, data);
  } catch {
    const s = demoSubjects.find(x => x.id === subjectId);
    if (!s) return _denied();
    const next = [...(s.activities || []), { label: data?.label, max: data?.max, value: 0 }];
    const cleaned = _sanitizeActivities(next);
    if (!cleaned) return _denied();
    s.activities = cleaned;
    return { success: true };
  }
}

export async function updateSubjectActivity(subjectId, activityId, data) {
  if (!_isAdmin()) return _denied();
  try {
    return await api.put(`/subjects/${subjectId}/activities/${activityId}`, data);
  } catch {
    const s = demoSubjects.find(x => x.id === subjectId);
    if (!s) return _denied();
    const next = (s.activities || []).map(a =>
      a.id === activityId
        ? { ...a, ...(data?.label !== undefined ? { label: data.label } : {}), ...(data?.max !== undefined ? { max: data.max } : {}) }
        : a
    );
    const cleaned = _sanitizeActivities(next);
    if (!cleaned) return _denied();
    s.activities = cleaned;
    return { success: true };
  }
}

export async function deleteSubjectActivity(subjectId, activityId) {
  if (!_isAdmin()) return _denied();
  try {
    return await api.delete(`/subjects/${subjectId}/activities/${activityId}`);
  } catch {
    const s = demoSubjects.find(x => x.id === subjectId);
    if (!s) return _denied();
    const next = (s.activities || []).filter(a => a.id !== activityId);
    if (next.length === 0) return _denied();
    s.activities = next;
    return { success: true };
  }
}

// ============================================================
// STUDY PLANS  (API → demo fallback)
// ============================================================
export async function getStudyPlans(userId, dateStr) {
  try {
    const qs = dateStr ? `?date=${dateStr}` : '';
    return await api.get(`/study-plans${qs}`);
  } catch {
    return dateStr ? DEMO_STUDY_PLANS.filter(p => p.date === dateStr) : [...DEMO_STUDY_PLANS];
  }
}

export async function saveStudyPlan(userId, plan) {
  if (!_isFacultyOrAdmin() && userId !== _currentId()) return _denied();
  try {
    return await api.post('/study-plans', plan);
  } catch {
    return { success: true, id: plan.id || 'local-' + Date.now() };
  }
}

export async function deleteStudyPlan(planId) {
  try {
    return await api.delete(`/study-plans/${planId}`);
  } catch {
    return { success: true };
  }
}

// ============================================================
// STUDENTS  (faculty / admin only)
// ============================================================
export async function getAllStudents(searchQuery = '') {
  if (!_isFacultyOrAdmin()) return [];
  try {
    const qs = searchQuery ? `?search=${encodeURIComponent(searchQuery)}` : '';
    return await api.get(`/students${qs}`);
  } catch {
    return filterStudents(DEMO_STUDENTS, searchQuery);
  }
}

export async function getAllStudentsByCourse(courseId, searchQuery = '') {
  if (!_isFacultyOrAdmin()) return [];
  try {
    const params = new URLSearchParams();
    if (courseId)     params.set('courseId', courseId);
    if (searchQuery)  params.set('search', searchQuery);
    return await api.get(`/students?${params}`);
  } catch {
    const students = filterStudents(DEMO_STUDENTS, searchQuery);
    return courseId ? students.filter(s => s.courseId === courseId) : students;
  }
}

function filterStudents(students, searchQuery) {
  if (!searchQuery) return students;
  const q = searchQuery.toLowerCase();
  return students.filter(s =>
    s.name.toLowerCase().includes(q) ||
    (s.rollNo || '').toLowerCase().includes(q) ||
    (s.enrollmentNo || '').toLowerCase().includes(q)
  );
}

export async function getStudentDetail(studentId) {
  if (!_isFacultyOrAdmin()) return { student: {}, subjects: [], plans: [] };
  try {
    return await api.get(`/students/${studentId}`);
  } catch {
    const student  = DEMO_STUDENTS.find(s => s.id === studentId) || {};
    const subjects = await getUserSubjects(studentId);
    const plans    = await getStudyPlans(studentId);
    return { student, subjects, plans };
  }
}

// ============================================================
// USER PROFILE / SETTINGS / STREAK
// ============================================================
export async function updateUserProfile(userId, data) {
  if (!_isAdmin() && userId !== _currentId()) return _denied();
  if (data && 'role' in data) { const { role, ...safe } = data; data = safe; }
  try {
    const qs = _isAdmin() && userId !== _currentId() ? `?userId=${userId}` : '';
    return await api.put(`/users/profile${qs}`, data);
  } catch { return { success: true }; }
}

export async function updateUserSettings(userId, settings) {
  if (!_isAdmin() && userId !== _currentId()) return _denied();
  try {
    const qs = _isAdmin() && userId !== _currentId() ? `?userId=${userId}` : '';
    return await api.put(`/users/settings${qs}`, settings);
  } catch { return { success: true }; }
}

export async function updateStreak(userId, streak) {
  if (!_isAdmin() && userId !== _currentId()) return _denied();
  try {
    return await api.put('/users/streak', streak);
  } catch { return { success: true }; }
}

// ============================================================
// COURSES  (API → demo fallback)
// ============================================================
export async function getCourses() {
  try {
    return await api.get('/courses');
  } catch { return [...DEMO_COURSES]; }
}

export async function saveCourse(course) {
  if (!_isAdmin()) return _denied();
  try {
    return await api.post('/courses', course);
  } catch { return { success: true, id: course.id || 'local-' + Date.now() }; }
}

export async function deleteCourse(courseId) {
  if (!_isAdmin()) return _denied();
  try {
    return await api.delete(`/courses/${courseId}`);
  } catch { return { success: true }; }
}

// ============================================================
// SUBJECT QUERIES (sync — use demo data; async API versions below)
// ============================================================
export function getSubjectsByCourse(courseId) {
  return demoSubjects.filter(s => s.courseId === courseId).map(_cloneSubject);
}

export function getSubjectById(subjectId) {
  const s = demoSubjects.find(x => x.id === subjectId);
  return s ? _cloneSubject(s) : null;
}

export function getStudentSubjectRankings(subjectId) {
  const subject    = demoSubjects.find(x => x.id === subjectId);
  const activities = subject?.activities || DEFAULT_ACTIVITY_TEMPLATE;
  return DEMO_STUDENTS
    .filter(s => s.subjectPoints && s.subjectPoints[subjectId])
    .map(s => {
      const pts   = s.subjectPoints[subjectId] || {};
      const total = activities.reduce((sum, a) => sum + (Number(pts[a.id]) || 0), 0);
      return { ...s, subjectTotal: total, activityPoints: pts };
    })
    .sort((a, b) => b.subjectTotal - a.subjectTotal);
}

export async function getGlobalRankings() {
  try {
    return await api.get('/students/rankings');
  } catch {
    return [...DEMO_STUDENTS].sort((a, b) => b.totalPoints - a.totalPoints);
  }
}

// ============================================================
// THRESHOLD  (stored on the Course document; local state for now)
// ============================================================
let _threshold = 100;
export function getThreshold()     { return _threshold; }
export function setThreshold(value) {
  if (!_isAdmin()) return _denied();
  _threshold = Math.max(0, Math.min(value, 240));
  return { success: true };
}

// ============================================================
// DEMO DATA EXPORTS
// ============================================================
export function getDemoSubjects()    { return demoSubjects.map(_cloneSubject); }
export function getDemoStudents()    { return [...DEMO_STUDENTS]; }
export function getDemoStudyPlans()  { return [...DEMO_STUDY_PLANS]; }
export function getDemoCourses()     { return [...DEMO_COURSES]; }
export function getDemoFaculty()     { return faculty.map(f => ({ ...f })); }

// ============================================================
// ENROLLMENT MANAGEMENT  (API → demo fallback)
// ============================================================
export async function getEnrollments(filters = {}) {
  try {
    const params = new URLSearchParams(filters);
    return await api.get(`/enrollments?${params}`);
  } catch {
    let result = [...enrollments];
    if (filters.studentId) result = result.filter(e => e.studentId === filters.studentId);
    if (filters.courseId)  result = result.filter(e => e.courseId  === filters.courseId);
    if (filters.status)    result = result.filter(e => e.status    === filters.status);
    return result;
  }
}

export async function getStudentEnrollments(studentId) {
  return getEnrollments({ studentId });
}

export async function getStudentApprovedCourseIds(studentId) {
  const all = await getEnrollments({ studentId, status: 'approved' });
  return all.map(e => e.courseId);
}

export async function getStudentApprovedCourses(studentId) {
  const ids = await getStudentApprovedCourseIds(studentId);
  const courses = await getCourses();
  return courses.filter(c => ids.includes(c.id));
}

export async function requestEnrollment(studentId, courseId) {
  if (!_isAdmin() && studentId !== _currentId()) return _denied();
  try {
    return await api.post('/enrollments/request', { courseId });
  } catch (err) {
    const exists = enrollments.find(e => e.studentId === studentId && e.courseId === courseId && e.status !== 'rejected');
    if (exists) return { success: false, error: 'Enrollment already exists' };
    const hasApproved = enrollments.some(e => e.studentId === studentId && e.status === 'approved');
    const now = new Date().toISOString();
    const enrollment = {
      id: 'e-' + Date.now(), studentId, courseId,
      status: hasApproved ? 'pending' : 'approved',
      requestedAt: now, resolvedAt: hasApproved ? null : now, resolvedBy: hasApproved ? null : 'auto',
    };
    enrollments.push(enrollment);
    return { success: true, enrollment, autoApproved: !hasApproved };
  }
}

export async function approveEnrollment(enrollmentId, resolvedBy) {
  if (!_isFacultyOrAdmin()) return _denied();
  try {
    return await api.put(`/enrollments/${enrollmentId}/approve`, {});
  } catch {
    const e = enrollments.find(en => en.id === enrollmentId);
    if (!e) return { success: false, error: 'Not found' };
    e.status = 'approved'; e.resolvedAt = new Date().toISOString(); e.resolvedBy = resolvedBy;
    return { success: true };
  }
}

export async function rejectEnrollment(enrollmentId, resolvedBy) {
  if (!_isFacultyOrAdmin()) return _denied();
  try {
    return await api.put(`/enrollments/${enrollmentId}/reject`, {});
  } catch {
    const e = enrollments.find(en => en.id === enrollmentId);
    if (!e) return { success: false, error: 'Not found' };
    e.status = 'rejected'; e.resolvedAt = new Date().toISOString(); e.resolvedBy = resolvedBy;
    return { success: true };
  }
}

export async function getPendingEnrollments(courseId) {
  if (!_isFacultyOrAdmin()) return [];
  try {
    const qs = courseId ? `?courseId=${courseId}` : '';
    return await api.get(`/enrollments/pending${qs}`);
  } catch {
    let result = enrollments.filter(e => e.status === 'pending');
    if (courseId) result = result.filter(e => e.courseId === courseId);
    return result.map(e => {
      const student = DEMO_STUDENTS.find(s => s.id === e.studentId);
      const course  = DEMO_COURSES.find(c => c.id === e.courseId);
      return { ...e, studentName: student?.name || 'Unknown', studentEmail: student?.email || '', courseName: course?.name || e.courseId };
    });
  }
}

// ============================================================
// FACULTY MANAGEMENT (admin only)
// ============================================================
export async function createFaculty(data) {
  if (!_isAdmin()) return _denied();
  try {
    return await api.post('/faculty', data);
  } catch {
    const newFaculty = {
      id: 'f-' + Date.now(), name: data.name, email: data.email,
      role: 'faculty', courseIds: data.courseIds || [],
      createdAt: new Date().toISOString(), lastLogin: null,
    };
    faculty.push(newFaculty);
    return { success: true, faculty: newFaculty };
  }
}

export async function deleteFaculty(facultyId) {
  if (!_isAdmin()) return _denied();
  try {
    return await api.delete(`/faculty/${facultyId}`);
  } catch {
    faculty = faculty.filter(f => f.id !== facultyId);
    return { success: true };
  }
}

export async function getAllFaculty() {
  if (!_isFacultyOrAdmin()) return [];
  try {
    return await api.get('/faculty');
  } catch {
    return faculty.map(f => ({ ...f }));
  }
}

// ============================================================
// CHART HELPERS (pure, no I/O)
// ============================================================
export function generateHeatmapData() {
  const data = [];
  const now = new Date();
  for (let i = 89; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    data.push({ date: d.toISOString().split('T')[0], level: Math.random() > 0.3 ? Math.floor(Math.random() * 4) + 1 : 0 });
  }
  return data;
}

export function generateWeeklyData() {
  const days  = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const today = new Date().getDay();
  return days.map((day, i) => ({
    day,
    hours:   i <= (today === 0 ? 6 : today - 1) ? +(Math.random() * 6 + 1).toFixed(1) : 0,
    isToday: i === (today === 0 ? 6 : today - 1),
  }));
}
