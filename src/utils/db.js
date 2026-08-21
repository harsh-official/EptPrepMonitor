// Database helper — REST API calls to Express/MongoDB backend.
import { api } from './api.js';
import { getCurrentUserData } from './auth.js';

// ============================================================
// CLIENT-SIDE ROLE GUARDS
// ============================================================
function _role()             { return getCurrentUserData()?.role; }
function _currentId()        { return getCurrentUserData()?.id; }
function _isAdmin()          { return _role() === 'admin'; }
function _denied()           { return { success: false, error: 'Not found' }; }

// ============================================================
// REQUEST CACHE + DEDUPLICATION
// ============================================================
const _cache    = new Map();
const _inflight = new Map();
const TTL_SHORT = 10_000;
const TTL_LONG  = 120_000;

async function _cachedGet(path, ttl = TTL_SHORT) {
  const hit = _cache.get(path);
  if (hit && hit.expiresAt > Date.now()) return hit.data;
  if (_inflight.has(path)) return _inflight.get(path);
  const promise = api.get(path)
    .then(data => { _cache.set(path, { data, expiresAt: Date.now() + ttl }); return data; })
    .finally(() => _inflight.delete(path));
  _inflight.set(path, promise);
  return promise;
}

function _invalidate(prefix) {
  for (const key of _cache.keys()) if (key.startsWith(prefix)) _cache.delete(key);
}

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

export const ACTIVITY_CONFIG = Object.fromEntries(
  DEFAULT_ACTIVITY_TEMPLATE.map(a => [a.id, { label: a.label, max: a.max }])
);
export const MAX_POINTS_PER_SUBJECT = DEFAULT_ACTIVITY_TEMPLATE.reduce((s, a) => s + a.max, 0);

// ============================================================
// PURE CALCULATION FUNCTIONS (no I/O)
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
// SUBJECTS
// ============================================================
export async function getUserSubjects(userId, courseId) {
  const qs = courseId ? `?courseId=${courseId}` : '';
  return _cachedGet(`/subjects${qs}`);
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
  if (!_isAdmin() && userId !== _currentId()) return _denied();
  if (!subject || typeof subject !== 'object') return _denied();
  const name = String(subject.name || '').trim();
  if (!name || name.length > 80) return _denied();
  const activities = subject.activities ? _sanitizeActivities(subject.activities) : getDefaultActivities();
  if (!activities) return _denied();
  const clean = {
    id: subject.id || _slugify(name) || ('subj-' + Date.now()),
    name,
    color: String(subject.color || '#818cf8').slice(0, 24),
    isCustom: !!subject.isCustom,
    courseId: String(subject.courseId || '').trim(),
    activities,
  };
  const result = await api.post('/subjects', { ...clean, userId });
  _invalidate('/subjects');
  return result;
}

export async function deleteSubject(subjectId) {
  const result = await api.delete(`/subjects/${subjectId}`);
  _invalidate('/subjects');
  return result;
}

// ============================================================
// ACTIVITY MUTATIONS (admin only)
// ============================================================
export async function addSubjectActivity(subjectId, data) {
  if (!_isAdmin()) return _denied();
  const result = await api.post(`/subjects/${subjectId}/activities`, data);
  _invalidate('/subjects');
  return result;
}

export async function updateSubjectActivity(subjectId, activityId, data) {
  if (!_isAdmin()) return _denied();
  const result = await api.put(`/subjects/${subjectId}/activities/${activityId}`, data);
  _invalidate('/subjects');
  return result;
}

export async function deleteSubjectActivity(subjectId, activityId) {
  if (!_isAdmin()) return _denied();
  const result = await api.delete(`/subjects/${subjectId}/activities/${activityId}`);
  _invalidate('/subjects');
  return result;
}

// ============================================================
// STUDY PLANS
// ============================================================
export async function getStudyPlans(userId, dateStr) {
  const qs = dateStr ? `?date=${dateStr}` : '';
  return _cachedGet(`/study-plans${qs}`);
}

export async function saveStudyPlan(userId, plan) {
  if (!_isAdmin() && userId !== _currentId()) return _denied();
  const result = await api.post('/study-plans', plan);
  _invalidate('/study-plans');
  return result;
}

export async function deleteStudyPlan(planId) {
  const result = await api.delete(`/study-plans/${planId}`);
  _invalidate('/study-plans');
  return result;
}

// ============================================================
// STUDENTS  (faculty / admin only)
// ============================================================
export async function getAllStudents(searchQuery = '') {
  if (!_isAdmin()) return [];
  const qs = searchQuery ? `?search=${encodeURIComponent(searchQuery)}` : '';
  return _cachedGet(`/students${qs}`);
}

// Admin-only: bulk-create local profiles for every student in the parent app.
// The backend forwards the admin's parent JWT to
// api.exampreptool.com/api/search/students and upserts a User per parentId,
// then enrolls each into the default course (GATE CS). Idempotent.
// Kick off the bulk-create background job. Returns immediately; poll
// getBulkCreateStatus() to learn progress / completion.
export async function bulkCreateStudentsFromParent() {
  if (!_isAdmin()) return { success: false, error: 'Forbidden' };
  try {
    // No role header: the server derives the role from the signed token, and
    // sending one from client storage is what allowed privilege escalation.
    const session = JSON.parse(localStorage.getItem('ept_session') || '{}');
    const headers = {};
    if (session.name) headers['X-EPT-Name'] = session.name;
    const result = await api.post('/students/bulk-create-from-parent', {}, { headers });
    return result;
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function getBulkCreateStatus() {
  if (!_isAdmin()) return { state: 'idle' };
  try {
    // No role header: the server derives the role from the signed token, and
    // sending one from client storage is what allowed privilege escalation.
    const session = JSON.parse(localStorage.getItem('ept_session') || '{}');
    const headers = {};
    if (session.name) headers['X-EPT-Name'] = session.name;
    return await api.get('/students/bulk-create-status', { headers });
  } catch (err) {
    return { state: 'error', lastError: err.message };
  }
}

export async function getAllStudentsByCourse(courseId, searchQuery = '') {
  if (!_isAdmin()) return [];
  const params = new URLSearchParams();
  if (courseId)    params.set('courseId', courseId);
  if (searchQuery) params.set('search', searchQuery);
  return _cachedGet(`/students?${params}`);
}

export async function getStudentDetail(studentId) {
  if (!_isAdmin()) return { student: {}, subjects: [], plans: [] };
  return api.get(`/students/${studentId}`);
}

// ============================================================
// USER PROFILE / SETTINGS / STREAK
// ============================================================
export async function updateUserProfile(userId, data) {
  if (!_isAdmin() && userId !== _currentId()) return _denied();
  if (data && 'role' in data) { const { role, ...safe } = data; data = safe; }
  const qs = _isAdmin() && userId !== _currentId() ? `?userId=${userId}` : '';
  return api.put(`/users/profile${qs}`, data);
}

export async function updateUserSettings(userId, settings) {
  if (!_isAdmin() && userId !== _currentId()) return _denied();
  const qs = _isAdmin() && userId !== _currentId() ? `?userId=${userId}` : '';
  return api.put(`/users/settings${qs}`, settings);
}

export async function updateStreak(userId, streak) {
  if (!_isAdmin() && userId !== _currentId()) return _denied();
  return api.put('/users/streak', streak);
}

// ============================================================
// COURSES
// ============================================================
export async function getCourses() {
  return _cachedGet('/courses', TTL_LONG);
}

export async function saveCourse(course) {
  if (!_isAdmin()) return _denied();
  const result = await api.post('/courses', course);
  _invalidate('/courses');
  // A reinitialise rewrites every subject in the course, so any cached subject
  // list is now stale. Storing the template alone touches nothing existing.
  if (course?.applyToExisting) {
    _invalidate('/course-subjects');
    _invalidate('/subjects');
    _invalidate('/students');
  }
  return result;
}

export async function deleteCourse(courseId) {
  if (!_isAdmin()) return _denied();
  const result = await api.delete(`/courses/${courseId}`);
  _invalidate('/courses');
  return result;
}

// ============================================================
// COURSE-SUBJECT TEMPLATES (admin-managed, propagate to enrolled students)
// ============================================================
export async function getCourseSubjectTemplates(courseId) {
  const qs = courseId ? `?courseId=${encodeURIComponent(courseId)}` : '';
  return _cachedGet(`/course-subjects${qs}`, TTL_LONG);
}

export async function saveCourseSubjectTemplate(template) {
  if (!_isAdmin()) return _denied();
  const result = await api.post('/course-subjects', template);
  _invalidate('/course-subjects');
  _invalidate('/subjects');
  return result;
}

export async function deleteCourseSubjectTemplate(templateId) {
  if (!_isAdmin()) return _denied();
  const result = await api.delete(`/course-subjects/${templateId}`);
  _invalidate('/course-subjects');
  _invalidate('/subjects');
  return result;
}

// Course-scoped subject list for admin dashboard — pulls templates.
export async function getSubjectsByCourse(courseId) {
  if (!courseId) return [];
  return getCourseSubjectTemplates(courseId);
}

// Fetch ALL templates in one request (avoids N requests for N courses).
export async function getAllCourseSubjectTemplates() {
  return _cachedGet('/course-subjects', TTL_LONG);
}

export async function getSubjectById(subjectId) {
  if (!subjectId) return null;
  try { return await api.get(`/course-subjects/${subjectId}`); }
  catch { return null; }
}

// Pass { limit, meId } to get a compact { top, me, myRank, total } payload
// instead of the full array — used by student pages so they never download the
// whole roster. Called without options, both still return the full array.
export async function getStudentSubjectRankings(subjectId, { limit, meId } = {}) {
  if (!subjectId) return [];
  const params = new URLSearchParams();
  if (limit != null) params.set('limit', String(limit));
  if (meId)          params.set('meId', meId);
  const qs = params.toString();
  return _cachedGet(`/students/subject-rankings/${subjectId}${qs ? `?${qs}` : ''}`, TTL_LONG);
}

export async function getGlobalRankings(courseId, { limit, meId } = {}) {
  const params = new URLSearchParams();
  if (courseId) params.set('courseId', courseId);
  if (limit != null) params.set('limit', String(limit));
  if (meId)          params.set('meId', meId);
  const qs = params.toString();
  return _cachedGet(`/students/rankings${qs ? `?${qs}` : ''}`, TTL_LONG);
}

// One page of the ranking table, filtered and sliced by the server.
// Admin tables use this instead of getGlobalRankings() so the browser never
// downloads a row per student just to paint twenty of them.
// Resolves to { rows, total, grandTotal, page, pageSize }.
export async function getRankingsPage({ courseId, page = 1, pageSize = 20, search = '' } = {}) {
  const params = new URLSearchParams();
  if (courseId) params.set('courseId', courseId);
  params.set('page', String(page));
  params.set('pageSize', String(pageSize));
  if (search) params.set('search', search);
  return _cachedGet(`/students/rankings?${params}`, TTL_SHORT);
}

// Counts only — student totals overall and per course, for the admin stat
// cards. Cheap enough to sit in front of a full page render.
export async function getRankingsSummary(courseId) {
  if (!_isAdmin()) return { total: 0, byCourse: {} };
  const qs = courseId ? `?courseId=${encodeURIComponent(courseId)}` : '';
  try { return await _cachedGet(`/students/rankings-summary${qs}`, TTL_LONG); }
  catch { return { total: 0, byCourse: {} }; }
}

// Admin-only: write one of a student's subjects (their per-activity points).
// Mirrors what a student does on their own Progress Updates page.
export async function saveStudentSubject(studentId, subject) {
  if (!_isAdmin()) return _denied();
  const result = await saveSubject(studentId, subject);
  // The student's totals feed the rankings and the admin user table, so those
  // cached reads are stale the moment this lands.
  _invalidate('/students');
  return result;
}


// ============================================================
// ENROLLMENTS
// ============================================================
export async function getEnrollments(filters = {}) {
  const params = new URLSearchParams(filters);
  return _cachedGet(`/enrollments?${params}`, TTL_LONG);
}

export async function getStudentEnrollments(studentId) {
  return getEnrollments({ studentId });
}

export async function getStudentApprovedCourseIds(studentId) {
  const all = await getEnrollments({ studentId, status: 'approved' });
  return all.map(e => e.courseId);
}

// Pages keep the chosen course in module state, which outlives a re-render.
// Unenrolling would otherwise leave that page still showing the course the
// student just left, so re-check the selection against what's approved now.
export function resolveSelectedCourse(selectedId, approvedCourses) {
  const list = approvedCourses || [];
  if (selectedId && list.some(c => c.id === selectedId)) return selectedId;
  return list[0]?.id || '';
}

export async function getStudentApprovedCourses(studentId) {
  const [ids, courses] = await Promise.all([
    getStudentApprovedCourseIds(studentId),
    getCourses(),
  ]);
  return courses.filter(c => ids.includes(c.id));
}

export async function requestEnrollment(studentId, courseId) {
  if (!_isAdmin() && studentId !== _currentId()) return _denied();
  const result = await api.post('/enrollments/request', { courseId });
  _invalidateEnrollmentViews();
  return result;
}

// Unenrol from a course. The enrolment is marked withdrawn, not deleted, so
// the subjects and points stay put and re-enrolling resumes where you left off.
export async function withdrawEnrollment(studentId, courseId) {
  if (!_isAdmin() && studentId !== _currentId()) return _denied();
  const result = await api.post('/enrollments/withdraw', {
    courseId,
    ...(_isAdmin() && studentId !== _currentId() ? { studentId } : {}),
  });
  _invalidateEnrollmentViews();
  return result;
}

// Enrolment changes move a student in and out of course subject lists and
// rankings, so those cached reads have to go too.
function _invalidateEnrollmentViews() {
  _invalidate('/enrollments');
  _invalidate('/subjects');
  _invalidate('/students');
}

// ============================================================
// BOOT PREFETCH
// ============================================================
// Warm the reads every page of a given role needs, as soon as the session is
// known. Without this the first page waited on /api/me, then on its own module
// chunk, then started fetching — three round trips in series before anything
// appeared. These go out during the chunk download instead, and the page's own
// calls join the in-flight request rather than issuing a second one.
//
// Fire-and-forget by design: a failure here is not an error, the page will ask
// again and report it properly.
export function prefetchForRole(user) {
  if (!user) return;
  const swallow = (p) => { p?.catch?.(() => {}); };

  swallow(getCourses());

  if (user.role === 'admin') {
    swallow(getAllCourseSubjectTemplates());
    swallow(getRankingsSummary());
    return;
  }

  swallow(getEnrollments({ studentId: user.id, status: 'approved' }));
  swallow(getStudyPlans(user.id, new Date().toISOString().split('T')[0]));
}

// ============================================================
// CHART HELPERS (pure, no I/O)
// ============================================================
// Daily activity is not tracked yet — return zeroed data so the heatmap
// renders as an empty grid instead of misleading randomized values.
export function generateHeatmapData() {
  const data = [];
  const now = new Date();
  for (let i = 89; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    data.push({ date: d.toISOString().split('T')[0], level: 0 });
  }
  return data;
}

export function generateWeeklyData() {
  const days  = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const today = new Date().getDay();
  const todayIdx = today === 0 ? 6 : today - 1;
  return days.map((day, i) => ({ day, hours: 0, isToday: i === todayIdx }));
}
