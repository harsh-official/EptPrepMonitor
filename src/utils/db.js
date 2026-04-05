// Database helper for EPT Preparation Monitor
import {
  db, doc, getDoc, setDoc, updateDoc,
  collection, query, where, getDocs, orderBy, limit, addDoc, deleteDoc, serverTimestamp
} from '../firebase-config.js';

// ============================================================
// DEMO DATA (used when Firebase is not configured)
// ============================================================
const DEMO_SUBJECTS = [
  {
    id: 'dsa', name: 'Data Structures & Algorithms', color: '#818cf8', isCustom: false,
    totalHours: 80, completedHours: 52,
    topics: [
      { name: 'Arrays & Strings', hours: 8, videoLecture: true, pyqCompleted: true, practiceQuestions: true, revision: false, mockTest: false },
      { name: 'Trees & BST', hours: 10, videoLecture: true, pyqCompleted: true, practiceQuestions: false, revision: false, mockTest: false },
      { name: 'Graphs', hours: 12, videoLecture: true, pyqCompleted: false, practiceQuestions: false, revision: false, mockTest: false },
      { name: 'Dynamic Programming', hours: 15, videoLecture: false, pyqCompleted: false, practiceQuestions: false, revision: false, mockTest: false },
      { name: 'Sorting & Searching', hours: 6, videoLecture: true, pyqCompleted: true, practiceQuestions: true, revision: true, mockTest: false },
      { name: 'Linked Lists', hours: 7, videoLecture: true, pyqCompleted: true, practiceQuestions: true, revision: false, mockTest: false },
      { name: 'Hashing', hours: 5, videoLecture: true, pyqCompleted: true, practiceQuestions: true, revision: true, mockTest: true },
      { name: 'Stacks & Queues', hours: 6, videoLecture: true, pyqCompleted: true, practiceQuestions: true, revision: false, mockTest: false },
    ]
  },
  {
    id: 'os', name: 'Operating Systems', color: '#34d399', isCustom: false,
    totalHours: 60, completedHours: 24,
    topics: [
      { name: 'Process Management', hours: 10, videoLecture: true, pyqCompleted: true, practiceQuestions: false, revision: false, mockTest: false },
      { name: 'CPU Scheduling', hours: 8, videoLecture: true, pyqCompleted: false, practiceQuestions: false, revision: false, mockTest: false },
      { name: 'Memory Management', hours: 10, videoLecture: false, pyqCompleted: false, practiceQuestions: false, revision: false, mockTest: false },
      { name: 'File Systems', hours: 6, videoLecture: false, pyqCompleted: false, practiceQuestions: false, revision: false, mockTest: false },
      { name: 'Deadlocks', hours: 8, videoLecture: true, pyqCompleted: false, practiceQuestions: false, revision: false, mockTest: false },
      { name: 'Synchronization', hours: 10, videoLecture: false, pyqCompleted: false, practiceQuestions: false, revision: false, mockTest: false },
    ]
  },
  {
    id: 'dbms', name: 'Database Management', color: '#f472b6', isCustom: false,
    totalHours: 50, completedHours: 27.5,
    topics: [
      { name: 'ER Model', hours: 6, videoLecture: true, pyqCompleted: true, practiceQuestions: true, revision: false, mockTest: false },
      { name: 'Normalization', hours: 8, videoLecture: true, pyqCompleted: true, practiceQuestions: false, revision: false, mockTest: false },
      { name: 'SQL', hours: 10, videoLecture: true, pyqCompleted: true, practiceQuestions: true, revision: false, mockTest: false },
      { name: 'Transactions', hours: 8, videoLecture: true, pyqCompleted: false, practiceQuestions: false, revision: false, mockTest: false },
      { name: 'Indexing & Hashing', hours: 6, videoLecture: false, pyqCompleted: false, practiceQuestions: false, revision: false, mockTest: false },
      { name: 'Relational Algebra', hours: 7, videoLecture: true, pyqCompleted: false, practiceQuestions: false, revision: false, mockTest: false },
    ]
  },
  {
    id: 'cn', name: 'Computer Networks', color: '#fb923c', isCustom: false,
    totalHours: 50, completedHours: 15,
    topics: [
      { name: 'OSI & TCP/IP Model', hours: 6, videoLecture: true, pyqCompleted: false, practiceQuestions: false, revision: false, mockTest: false },
      { name: 'Data Link Layer', hours: 8, videoLecture: true, pyqCompleted: false, practiceQuestions: false, revision: false, mockTest: false },
      { name: 'Network Layer', hours: 10, videoLecture: false, pyqCompleted: false, practiceQuestions: false, revision: false, mockTest: false },
      { name: 'Transport Layer', hours: 10, videoLecture: false, pyqCompleted: false, practiceQuestions: false, revision: false, mockTest: false },
      { name: 'Application Layer', hours: 6, videoLecture: false, pyqCompleted: false, practiceQuestions: false, revision: false, mockTest: false },
    ]
  },
  {
    id: 'math', name: 'Engineering Mathematics', color: '#a78bfa', isCustom: false,
    totalHours: 60, completedHours: 27,
    topics: [
      { name: 'Linear Algebra', hours: 12, videoLecture: true, pyqCompleted: true, practiceQuestions: false, revision: false, mockTest: false },
      { name: 'Probability', hours: 10, videoLecture: true, pyqCompleted: false, practiceQuestions: false, revision: false, mockTest: false },
      { name: 'Calculus', hours: 10, videoLecture: true, pyqCompleted: false, practiceQuestions: false, revision: false, mockTest: false },
      { name: 'Discrete Mathematics', hours: 12, videoLecture: false, pyqCompleted: false, practiceQuestions: false, revision: false, mockTest: false },
      { name: 'Set Theory', hours: 8, videoLecture: false, pyqCompleted: false, practiceQuestions: false, revision: false, mockTest: false },
    ]
  },
  {
    id: 'apt', name: 'Aptitude & Reasoning', color: '#fbbf24', isCustom: false,
    totalHours: 40, completedHours: 28,
    topics: [
      { name: 'Time & Work', hours: 6, videoLecture: true, pyqCompleted: true, practiceQuestions: true, revision: true, mockTest: false },
      { name: 'Percentages', hours: 5, videoLecture: true, pyqCompleted: true, practiceQuestions: true, revision: false, mockTest: false },
      { name: 'Verbal Ability', hours: 10, videoLecture: true, pyqCompleted: true, practiceQuestions: false, revision: false, mockTest: false },
      { name: 'Logical Reasoning', hours: 8, videoLecture: true, pyqCompleted: false, practiceQuestions: false, revision: false, mockTest: false },
      { name: 'Data Interpretation', hours: 6, videoLecture: false, pyqCompleted: false, practiceQuestions: false, revision: false, mockTest: false },
    ]
  }
];

const DEMO_STUDENTS = [
  { id: 's1', name: 'Harsh Kumar', rollNo: 'CS2024001', email: 'harsh@example.com', progress: 45, streak: 12, lastActive: '2 hrs ago', course: 'GATE CS' },
  { id: 's2', name: 'Priya Sharma', rollNo: 'CS2024002', email: 'priya@example.com', progress: 72, streak: 21, lastActive: '30 mins ago', course: 'GATE CS' },
  { id: 's3', name: 'Rahul Verma', rollNo: 'CS2024003', email: 'rahul@example.com', progress: 38, streak: 5, lastActive: '1 hr ago', course: 'GATE CS' },
  { id: 's4', name: 'Anita Singh', rollNo: 'CS2024004', email: 'anita@example.com', progress: 85, streak: 30, lastActive: '15 mins ago', course: 'GATE CS' },
  { id: 's5', name: 'Vikram Patel', rollNo: 'CS2024005', email: 'vikram@example.com', progress: 22, streak: 2, lastActive: '1 day ago', course: 'GATE CS' },
  { id: 's6', name: 'Neha Gupta', rollNo: 'CS2024006', email: 'neha@example.com', progress: 55, streak: 14, lastActive: '45 mins ago', course: 'GATE CS' },
  { id: 's7', name: 'Amit Joshi', rollNo: 'CS2024007', email: 'amit@example.com', progress: 18, streak: 0, lastActive: '3 days ago', course: 'GATE CS' },
  { id: 's8', name: 'Sanya Mehta', rollNo: 'CS2024008', email: 'sanya@example.com', progress: 67, streak: 18, lastActive: '1 hr ago', course: 'GATE CS' },
  { id: 's9', name: 'Karan Reddy', rollNo: 'CS2024009', email: 'karan@example.com', progress: 41, streak: 8, lastActive: '4 hrs ago', course: 'GATE CS' },
  { id: 's10', name: 'Divya Nair', rollNo: 'CS2024010', email: 'divya@example.com', progress: 61, streak: 16, lastActive: '20 mins ago', course: 'GATE CS' },
];

const DEMO_STUDY_PLANS = [
  { id: 'p1', date: '2026-04-04', subject: 'Data Structures', topic: 'Trees & Graphs', type: 'Video Lecture', startTime: '09:00', endTime: '11:00', completed: false },
  { id: 'p2', date: '2026-04-04', subject: 'Operating Systems', topic: 'Process Scheduling', type: 'PYQ Practice', startTime: '11:30', endTime: '12:30', completed: false },
  { id: 'p3', date: '2026-04-04', subject: 'DBMS', topic: 'Normalization', type: 'Practice Questions', startTime: '14:00', endTime: '15:30', completed: true },
  { id: 'p4', date: '2026-04-04', subject: 'Aptitude', topic: 'Time & Work', type: 'Revision', startTime: '16:00', endTime: '17:00', completed: false },
  { id: 'p5', date: '2026-04-05', subject: 'Computer Networks', topic: 'OSI Model', type: 'Video Lecture', startTime: '09:00', endTime: '10:30', completed: false },
  { id: 'p6', date: '2026-04-05', subject: 'Mathematics', topic: 'Linear Algebra', type: 'Practice Questions', startTime: '11:00', endTime: '13:00', completed: false },
  { id: 'p7', date: '2026-04-06', subject: 'Data Structures', topic: 'Dynamic Programming', type: 'Video Lecture', startTime: '10:00', endTime: '12:00', completed: false },
  { id: 'p8', date: '2026-04-07', subject: 'Operating Systems', topic: 'Memory Management', type: 'Video Lecture', startTime: '09:00', endTime: '11:00', completed: false },
];

// ============================================================
// DATA ACCESS FUNCTIONS
// ============================================================

// Get subjects for a user
export async function getUserSubjects(userId) {
  try {
    const q = query(collection(db, 'subjects'), where('userId', '==', userId));
    const snapshot = await getDocs(q);
    if (snapshot.empty) return [...DEMO_SUBJECTS];
    return snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
  } catch {
    return [...DEMO_SUBJECTS];
  }
}

// Save/update a subject
export async function saveSubject(userId, subject) {
  try {
    const ref = subject.id
      ? doc(db, 'subjects', subject.id)
      : doc(collection(db, 'subjects'));
    await setDoc(ref, { ...subject, userId }, { merge: true });
    return { success: true, id: ref.id };
  } catch {
    return { success: true, id: subject.id || 'local-' + Date.now() };
  }
}

// Get study plans for a user
export async function getStudyPlans(userId, dateStr) {
  try {
    let q;
    if (dateStr) {
      q = query(collection(db, 'studyPlans'), where('userId', '==', userId), where('date', '==', dateStr));
    } else {
      q = query(collection(db, 'studyPlans'), where('userId', '==', userId));
    }
    const snapshot = await getDocs(q);
    if (snapshot.empty) return dateStr
      ? DEMO_STUDY_PLANS.filter(p => p.date === dateStr)
      : [...DEMO_STUDY_PLANS];
    return snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
  } catch {
    return dateStr
      ? DEMO_STUDY_PLANS.filter(p => p.date === dateStr)
      : [...DEMO_STUDY_PLANS];
  }
}

// Save a study plan
export async function saveStudyPlan(userId, plan) {
  try {
    const ref = plan.id ? doc(db, 'studyPlans', plan.id) : doc(collection(db, 'studyPlans'));
    await setDoc(ref, { ...plan, userId }, { merge: true });
    return { success: true, id: ref.id };
  } catch {
    return { success: true, id: plan.id || 'local-' + Date.now() };
  }
}

// Delete a study plan
export async function deleteStudyPlan(planId) {
  try {
    await deleteDoc(doc(db, 'studyPlans', planId));
    return { success: true };
  } catch {
    return { success: true };
  }
}

// Get all students (for faculty)
export async function getAllStudents(searchQuery = '') {
  try {
    const q = query(collection(db, 'users'), where('role', '==', 'student'));
    const snapshot = await getDocs(q);
    if (snapshot.empty) return filterStudents(DEMO_STUDENTS, searchQuery);
    const students = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
    return filterStudents(students, searchQuery);
  } catch {
    return filterStudents(DEMO_STUDENTS, searchQuery);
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

// Get student details (subjects, plans, streak)
export async function getStudentDetail(studentId) {
  const subjects = await getUserSubjects(studentId);
  const plans = await getStudyPlans(studentId);
  const student = DEMO_STUDENTS.find(s => s.id === studentId) || {};
  return { student, subjects, plans };
}

// Update user profile
export async function updateUserProfile(userId, data) {
  try {
    await updateDoc(doc(db, 'users', userId), data);
    return { success: true };
  } catch {
    return { success: true };
  }
}

// Update user settings
export async function updateUserSettings(userId, settings) {
  try {
    await updateDoc(doc(db, 'users', userId), { settings });
    return { success: true };
  } catch {
    return { success: true };
  }
}

// Update streak
export async function updateStreak(userId, streak) {
  try {
    await updateDoc(doc(db, 'users', userId), { streak });
    return { success: true };
  } catch {
    return { success: true };
  }
}

// Calculate overall progress from subjects
export function calculateOverallProgress(subjects) {
  const totalHours = subjects.reduce((sum, s) => sum + s.totalHours, 0);
  const completedHours = subjects.reduce((sum, s) => sum + s.completedHours, 0);
  return totalHours > 0 ? Math.round((completedHours / totalHours) * 100) : 0;
}

// Calculate topic completion count
export function countCompletedTopics(subjects) {
  let completed = 0;
  let total = 0;
  subjects.forEach(s => {
    s.topics.forEach(t => {
      total++;
      if (t.videoLecture && t.pyqCompleted && t.practiceQuestions && t.revision && t.mockTest) {
        completed++;
      }
    });
  });
  return { completed, total };
}

// Get demo subjects (exported for direct use)
export function getDemoSubjects() {
  return [...DEMO_SUBJECTS];
}

// Get demo students
export function getDemoStudents() {
  return [...DEMO_STUDENTS];
}

// Get demo study plans
export function getDemoStudyPlans() {
  return [...DEMO_STUDY_PLANS];
}

// Generate heatmap data (last 90 days)
export function generateHeatmapData() {
  const data = [];
  const now = new Date();
  for (let i = 89; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const level = Math.random() > 0.3 ? Math.floor(Math.random() * 4) + 1 : 0;
    data.push({ date: d.toISOString().split('T')[0], level });
  }
  return data;
}

// Generate weekly hours data
export function generateWeeklyData() {
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const today = new Date().getDay();
  return days.map((day, i) => ({
    day,
    hours: i <= (today === 0 ? 6 : today - 1) ? +(Math.random() * 6 + 1).toFixed(1) : 0,
    isToday: i === (today === 0 ? 6 : today - 1)
  }));
}
