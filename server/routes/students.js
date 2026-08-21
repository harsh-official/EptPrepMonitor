import express from 'express';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Subject from '../models/Subject.js';
import StudyPlan from '../models/StudyPlan.js';
import Enrollment from '../models/Enrollment.js';
import Course from '../models/Course.js';
import CourseSubject from '../models/CourseSubject.js';
import { protect, requireRole } from '../middleware/auth.js';
import { ah, escapeRegex } from '../middleware/asyncHandler.js';
import { syncTemplatesForStudent } from '../services/subjectSync.js';
import { extractPhone } from '../services/parentPhone.js';

const router = express.Router();
router.use(protect);

// ── Server-side response cache for expensive endpoints ──
const _responseCache = new Map();
const RESP_CACHE_TTL = 120_000; // 2 minutes — rankings change infrequently

function getCachedResponse(key) {
  const hit = _responseCache.get(key);
  if (hit && hit.expiresAt > Date.now()) return hit.data;
  return null;
}

function setCachedResponse(key, data) {
  _responseCache.set(key, { data, expiresAt: Date.now() + RESP_CACHE_TTL });
}

// In-flight ranking computations, keyed the same way as the cache.
//
// An admin page load asks for the summary and the first table page at the same
// moment. On a cold cache both missed and both ran the full computation
// concurrently, doubling the most expensive query in the app at exactly the
// point it hurts most. Share the promise instead.
const _inflightRankings = new Map();

// Bumped on every write. A computation that started before the write is still
// running against pre-write data, so its result must not be cached afterwards.
let _rankingsGeneration = 0;

/** Invalidate all cached responses (call after writes). */
export function invalidateRankingsCache() {
  _responseCache.clear();
  _rankingsGeneration++;
  _inflightRankings.clear();
}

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
router.get('/', requireRole('admin'), ah(async (req, res) => {
  const { search, courseId } = req.query;
  const cacheKey = `students:${search || ''}:${courseId || ''}`;
  const cached = getCachedResponse(cacheKey);
  if (cached) return res.json(cached);

  const filter = { role: 'student' };
  if (search) {
    // Unescaped, a search for "(" or "C++" is an invalid pattern and the query
    // throws instead of returning no matches.
    const term = escapeRegex(search);
    filter.$or = [
      { name:   { $regex: term, $options: 'i' } },
      { rollNo: { $regex: term, $options: 'i' } },
      { email:  { $regex: term, $options: 'i' } },
      { phone:  { $regex: term, $options: 'i' } },
    ];
  }
  let students = await User.find(filter).select('-password').sort({ name: 1 });
  if (courseId) {
    const enrolled = await Enrollment.find({ courseId, status: 'approved' }).select('studentId');
    const ids = new Set(enrolled.map(e => String(e.studentId)));
    students = students.filter(s => ids.has(String(s._id)));
  }
  const result = students.map(safeUser);
  setCachedResponse(cacheKey, result);
  res.json(result);
}));

// GET /api/students/rankings?courseId=  — accessible to any authenticated user.
// Returns one row per (student × course) with totalPoints, progress%, course, streak.
//
// Two response shapes:
//   • no `limit`  → the full sorted array (admin/global dashboards need every row).
//   • `limit=N`   → a compact { top:[N rows], me, myRank, total } object so a
//                   student page never has to download the whole roster (which
//                   is what made the Stats page hang for large courses).
// The expensive aggregation is computed once and cached under the base key;
// the compact slice is derived per-request (no per-student cache growth).
async function computeRankings(courseId) {
  // Load courses + per-course max-points from CourseSubject templates.
  const allCourses = await Course.find().lean();
  const courseById = new Map(allCourses.map(c => [String(c._id), c]));
  const templates  = await CourseSubject.find().lean();
  const maxByCourse = new Map();
  for (const t of templates) {
    const m = (t.activities || []).reduce((s, a) => s + (Number(a.max) || 0), 0);
    maxByCourse.set(String(t.courseId), (maxByCourse.get(String(t.courseId)) || 0) + m);
  }

  // Find approved enrollments to determine each student's course(s).
  const enrollFilter = { status: 'approved' };
  if (courseId) enrollFilter.courseId = courseId;
  const allEnrollments = await Enrollment.find(enrollFilter).lean();
  const studentIds = [...new Set(allEnrollments.map(e => String(e.studentId)))];

  if (studentIds.length === 0) return [];

  // One row per (student, course). Concurrent auto-enroll used to insert the
  // same pair more than once, which showed the student twice in the leaderboard
  // — and any rows already written that way are still in the database.
  const seenPairs = new Set();
  const enrollments = allEnrollments.filter(e => {
    const pair = `${e.studentId}::${e.courseId}`;
    if (seenPairs.has(pair)) return false;
    seenPairs.add(pair);
    return true;
  });

  // Only the fields a ranking row actually uses. `-password` still pulled every
  // other column — settings, streak history, courseIds, timestamps — for every
  // enrolled student, which at scale is the single largest read on this path.
  const students = await User.find({ _id: { $in: studentIds }, role: 'student' })
    .select('name rollNo email phone streak.current lastLogin').lean();
  const studentById = new Map(students.map(s => [String(s._id), s]));

  // Aggregate per (userId, courseId) inside MongoDB. This used to pull every
  // Subject document for every student into Node and reduce them here — with
  // ~17k students x ~10 subjects that is ~170k documents (each carrying its
  // full activity array) crossing the wire on every cache miss, which is what
  // made the first admin page load after a cache expiry take tens of seconds.
  // The $group below returns one small row per (student, course) instead.
  const objectIds = studentIds
    .filter(id => mongoose.isValidObjectId(id))
    .map(id => new mongoose.Types.ObjectId(id));

  const totalsAgg = await Subject.aggregate([
    { $match: { userId: { $in: objectIds }, ...(courseId ? { courseId: String(courseId) } : {}) } },
    { $group: {
        _id:         { userId: '$userId', courseId: '$courseId' },
        total:       { $sum: { $sum: '$activities.value' } },
        lastUpdated: { $max: '$updatedAt' },
    } },
  ]);

  const totalsByKey = new Map();        // key = userId::courseId
  const lastUpdateByKey = new Map();
  for (const row of totalsAgg) {
    const key = `${row._id.userId}::${row._id.courseId}`;
    totalsByKey.set(key, Number(row.total) || 0);
    lastUpdateByKey.set(key, row.lastUpdated || null);
  }

  const result = enrollments.map(e => {
    const u  = studentById.get(String(e.studentId));
    if (!u) return null;
    const cid = String(e.courseId);
    const c   = courseById.get(cid);
    const key = `${e.studentId}::${cid}`;
    const totalPoints = totalsByKey.get(key) || 0;
    const courseMax   = maxByCourse.get(cid) || 0;
    const progress    = courseMax > 0 ? Math.round((totalPoints / courseMax) * 100) : 0;
    return {
      id:              String(u._id),
      name:            u.name,
      rollNo:          u.rollNo || '',
      email:           u.email || '',
      phone:           u.phone || '',
      streak:          u.streak?.current || 0,
      lastLogin:       u.lastLogin || null,
      lastDataUpdated: lastUpdateByKey.get(key) || null,
      courseId:        cid,
      course:          c?.name || cid,
      totalPoints,
      courseMax,
      progress,
    };
  }).filter(Boolean);

  result.sort((a, b) => b.totalPoints - a.totalPoints);
  return result;
}

// Contact details belong to staff. Students use these endpoints for their own
// leaderboard, so strip peers' phone/email before the response leaves.
function stripContact(rows, isAdmin) {
  if (isAdmin) return rows;
  return rows.map(({ phone, email, lastLogin, ...rest }) => rest);
}

// Free-text filter over a ranking row. Peers' phone/email are stripped for
// students before this runs, so a student search can never confirm a contact
// detail it is not allowed to see.
function matchesRankingSearch(row, term) {
  if (!term) return true;
  return [row.name, row.rollNo, row.email, row.phone, row.course]
    .some(v => String(v || '').toLowerCase().includes(term));
}

// Resolve (and cache) the full ranking array for a course filter.
async function rankingsFor(courseId) {
  const cacheKey = `rankings:${courseId || 'all'}`;
  const cached = getCachedResponse(cacheKey);
  if (cached) return cached;

  const pending = _inflightRankings.get(cacheKey);
  if (pending) return pending;

  const generation = _rankingsGeneration;
  const promise = computeRankings(courseId)
    .then(rows => {
      if (generation === _rankingsGeneration) setCachedResponse(cacheKey, rows);
      return rows;
    })
    .finally(() => {
      // Only clear our own entry — an invalidation may already have replaced it.
      if (_inflightRankings.get(cacheKey) === promise) _inflightRankings.delete(cacheKey);
    });
  _inflightRankings.set(cacheKey, promise);
  return promise;
}

router.get('/rankings', ah(async (req, res) => {
  const courseId = req.query.courseId && mongoose.isValidObjectId(req.query.courseId)
    ? req.query.courseId
    : undefined;
  // Cache the full rows once, then redact per requester — caching the redacted
  // shape would leak whichever version landed first to everyone.
  const result = stripContact(await rankingsFor(courseId), req.user.role === 'admin');

  const limit = parseInt(req.query.limit);
  if (Number.isFinite(limit) && limit > 0) {
    const meId = req.query.meId ? String(req.query.meId) : '';
    const myIdx = meId ? result.findIndex(r => r.id === meId) : -1;
    return res.json({
      top:    result.slice(0, limit),
      me:     myIdx >= limit ? result[myIdx] : null,
      myRank: myIdx >= 0 ? myIdx + 1 : 0,
      total:  result.length,
    });
  }

  // Paged mode. Admin tables used to download the entire ranking array (one row
  // per student, with course/contact fields) just to show 20 rows, so the page
  // waited on a multi-megabyte JSON body. `page` opts into a slice instead.
  // Without `page` the response shape is unchanged.
  const page = parseInt(req.query.page);
  if (Number.isFinite(page) && page > 0) {
    const pageSize = Math.min(Math.max(parseInt(req.query.pageSize) || 20, 1), 200);
    const term = String(req.query.search || '').trim().toLowerCase();
    const filtered = term ? result.filter(r => matchesRankingSearch(r, term)) : result;
    const start = (page - 1) * pageSize;
    return res.json({
      rows:       filtered.slice(start, start + pageSize),
      total:      filtered.length,
      grandTotal: result.length,
      page,
      pageSize,
    });
  }

  return res.json(result);
}));

// GET /api/students/rankings-summary?courseId=  (admin only)
// Counts only — lets the admin dashboard render its stat cards and per-course
// student counts without downloading a single ranking row.
router.get('/rankings-summary', requireRole('admin'), ah(async (req, res) => {
  const courseId = req.query.courseId && mongoose.isValidObjectId(req.query.courseId)
    ? req.query.courseId
    : undefined;
  const rows = await rankingsFor(courseId);
  const byCourse = {};
  let sum = 0;
  for (const r of rows) {
    byCourse[r.courseId] = (byCourse[r.courseId] || 0) + 1;
    sum += Number(r.totalPoints) || 0;
  }
  res.json({
    total:   rows.length,
    byCourse,
    // rows are sorted by totalPoints descending, so the leader is row 0.
    highest: rows.length ? Number(rows[0].totalPoints) || 0 : 0,
    average: rows.length ? Math.round(sum / rows.length) : 0,
  });
}));

// GET /api/students/subject-rankings/:subjectId
// Accepts either a Subject doc id OR a CourseSubject template id, and returns
// all students' progress on the matching (courseId, name) subject.
async function computeSubjectRankings(subjectId) {
  let ref = await Subject.findById(subjectId).lean().catch(() => null);
  if (!ref) ref = await CourseSubject.findById(subjectId).lean().catch(() => null);
  if (!ref) return [];
  const peers = await Subject.find({
    courseId: ref.courseId,
    name:     ref.name,
  }).lean();
  const userIds = peers.map(p => p.userId);
  const users = await User.find({ _id: { $in: userIds } }).select('name rollNo phone email streak').lean();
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
      phone:     u.phone || '',
      email:     u.email || '',
      streak:    u.streak?.current || 0,
      activityPoints,
      subjectTotal,
    };
  });
  result.sort((a, b) => b.subjectTotal - a.subjectTotal);
  return result;
}

router.get('/subject-rankings/:subjectId', ah(async (req, res) => {
  const subjectId = req.params.subjectId;
  if (!mongoose.isValidObjectId(subjectId)) return res.json([]);
  const cacheKey = `subj-rank:${subjectId}`;
  let cachedResult = getCachedResponse(cacheKey);
  if (!cachedResult) {
    cachedResult = await computeSubjectRankings(subjectId);
    setCachedResponse(cacheKey, cachedResult);
  }
  const result = stripContact(cachedResult, req.user.role === 'admin');

  const limit = parseInt(req.query.limit);
  if (Number.isFinite(limit) && limit > 0) {
    const meId = req.query.meId ? String(req.query.meId) : '';
    const myIdx = meId ? result.findIndex(r => r.id === meId) : -1;
    return res.json({
      top:    result.slice(0, limit),
      me:     myIdx >= limit ? result[myIdx] : null,
      myRank: myIdx >= 0 ? myIdx + 1 : 0,
      total:  result.length,
    });
  }
  return res.json(result);
}));

// GET /api/students/:id  (faculty/admin)
router.get('/:id', requireRole('admin'), ah(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: 'Not found' });
  const student = await User.findById(req.params.id).select('-password');
  if (!student) return res.status(404).json({ error: 'Not found' });
  // Materialise the course templates first. A student who has never opened the
  // app has no Subject rows yet, and the admin needs them to exist before they
  // can view or correct that student's points.
  if (student.role === 'student') {
    try { await syncTemplatesForStudent(student._id); }
    catch (err) { console.warn('subject sync for admin view failed:', err.message); }
  }
  const subjects  = await Subject.find({ userId: req.params.id });
  const plans     = await StudyPlan.find({ userId: req.params.id });
  res.json({
    student:  safeUser(student),
    subjects: subjects.map(safeDoc),
    plans:    plans.map(safeDoc),
  });
}));

// Background job state for bulk-create. Reset on process restart.
// Synchronous endpoint timed out at Nginx (60s) for 17k+ users, so the work
// runs in the background and the admin polls /bulk-create-status.
let bulkJob = {
  state: 'idle',          // idle | running | done | error
  startedAt: null,
  finishedAt: null,
  created: 0,
  alreadyExisted: 0,
  enrolled: 0,
  totalScanned: 0,
  parentTotal: null,
  defaultCourseMissing: false,
  errors: [],
  lastError: null,
};

// Status endpoint — deliberately lightweight. NO `protect` middleware so
// it can return while the bulk job is still hammering the Mongo connection
// pool. Read-only, no DB access, no PII. Safe to expose.
export function bulkCreateStatus(_req, res) {
  res.json({
    state:                bulkJob.state,
    startedAt:            bulkJob.startedAt,
    finishedAt:           bulkJob.finishedAt,
    created:              bulkJob.created,
    alreadyExisted:       bulkJob.alreadyExisted,
    enrolled:             bulkJob.enrolled,
    totalScanned:         bulkJob.totalScanned,
    parentTotal:          bulkJob.parentTotal,
    defaultCourseMissing: bulkJob.defaultCourseMissing,
    errorCount:           bulkJob.errors.length,
    errors:               bulkJob.errors.slice(0, 20),
    lastError:            bulkJob.lastError,
  });
}

// POST /api/students/bulk-create-from-parent  (admin only)
// Kicks off a background job that paginates exampreptool.com/api/search/students
// using the admin's parent JWT, upserts a local User per parent studentId._id,
// and enrolls each in the default course (case-insensitive "GATE CS").
// Idempotent on parentId. Returns immediately; poll /bulk-create-status.
router.post('/bulk-create-from-parent', requireRole('admin'), async (req, res) => {
  const incomingAuth = req.headers.authorization;
  if (!incomingAuth?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing admin Bearer token' });
  }
  if (bulkJob.state === 'running') {
    return res.status(409).json({ error: 'A bulk-create is already running.', state: bulkJob });
  }

  // Reset job state.
  bulkJob = {
    state: 'running',
    startedAt: new Date(),
    finishedAt: null,
    created: 0,
    alreadyExisted: 0,
    enrolled: 0,
    totalScanned: 0,
    parentTotal: null,
    defaultCourseMissing: false,
    errors: [],
    lastError: null,
  };

  // Respond immediately so Nginx doesn't time out the HTTP request.
  res.status(202).json({ success: true, state: 'running', startedAt: bulkJob.startedAt });

  // Run the actual work in the background. setImmediate ensures the response
  // has been flushed before we start hammering the parent API.
  setImmediate(() => runBulkCreate(incomingAuth).catch(err => {
    console.error('bulk-create background failed:', err);
    bulkJob.state = 'error';
    bulkJob.finishedAt = new Date();
    bulkJob.lastError = err.message;
  }));
});

async function runBulkCreate(incomingAuth) {
  const PARENT_BASE = process.env.PARENT_API_URL || 'https://exampreptool.com';
  const DEFAULT_COURSE_NAME = 'GATE CS';
  const PAGE_SIZE = 100;
  const MAX_PAGES = 1000;
  const PAGE_DELAY_MS = 50;

  let defaultCourse = await Course.findOne({
    name: { $regex: `^${DEFAULT_COURSE_NAME}$`, $options: 'i' },
  }).select('_id').lean();

  // Auto-create the default course if it doesn't exist yet.
  if (!defaultCourse) {
    const created = await Course.create({ name: DEFAULT_COURSE_NAME });
    defaultCourse = { _id: created._id };
    console.log(`[bulk-create] Auto-created default course "${DEFAULT_COURSE_NAME}"`);
  }
  bulkJob.defaultCourseMissing = false;

  function nameFor(s) {
    const u = s.studentId || {};
    if (typeof u.name === 'string' && u.name.trim()) return u.name.trim();
    if (typeof u.email === 'string' && u.email.includes('@')) return u.email.split('@')[0];
    return `Student #${String(u._id || s._id || '').slice(-6)}`;
  }

  try {
    for (let page = 1; page <= MAX_PAGES; page++) {
      const url = `${PARENT_BASE}/api/search/students?page=${page}&limit=${PAGE_SIZE}`;
      const r = await fetch(url, {
        redirect: 'follow',
        headers: {
          Authorization: incomingAuth,
          Accept: 'application/json',
          'User-Agent': 'EptMentorshipModule/1.0',
        },
      });
      if (!r.ok) {
        const text = await r.text().catch(() => '');
        bulkJob.lastError = `Parent API returned ${r.status} on page ${page}: ${text.slice(0, 200)}`;
        bulkJob.state = 'error';
        bulkJob.finishedAt = new Date();
        return;
      }
      const body = await r.json();
      if (!body.success) {
        bulkJob.lastError = `Parent API rejected: ${body.message || 'unknown'}`;
        bulkJob.state = 'error';
        bulkJob.finishedAt = new Date();
        return;
      }
      if (bulkJob.parentTotal === null && body.extraData?.totalCount != null) {
        bulkJob.parentTotal = body.extraData.totalCount;
      }
      const records = Array.isArray(body.data) ? body.data : [];
      if (records.length === 0) break;

      for (const record of records) {
        bulkJob.totalScanned++;
        const su = record.studentId;
        if (!su || !su._id) continue;
        if (su.deleted === 'yes') continue;

        const parentId = String(su._id);
        const email = (su.email && String(su.email).toLowerCase().trim()) || `parent-${parentId}@ept.local`;
        const name  = nameFor(record);
        const phone = extractPhone(record);

        try {
          let user;
          let wasCreated = false;
          try {
            const before = await User.findOne({ parentId }).select('_id').lean();
            user = await User.findOneAndUpdate(
              { parentId },
              { $setOnInsert: { parentId, email, name, role: 'student', ...(phone ? { phone } : {}) } },
              { new: true, upsert: true, setDefaultsOnInsert: true },
            );
            wasCreated = !before;
          } catch (err) {
            if (err?.code !== 11000) {
              bulkJob.errors.push({ parentId, message: err.message });
              continue;
            }
            const byParent = await User.findOne({ parentId }).select('_id').lean();
            if (byParent) {
              user = byParent;
            } else {
              user = await User.findOneAndUpdate(
                { email },
                { $set: { parentId } },
                { new: true },
              );
              if (!user) {
                bulkJob.errors.push({ parentId, message: 'E11000 but no matching parentId or email row found' });
                continue;
              }
            }
            wasCreated = false;
          }

          if (wasCreated) bulkJob.created++; else bulkJob.alreadyExisted++;

          // Backfill on re-run: populate phone, and upgrade placeholder emails
          // (parent-*@ept.local) to a real address when the parent now has one.
          if (!wasCreated) {
            if (phone) {
              // Only write when it actually changed — avoids a redundant write
              // per user on every re-run for tens of thousands of rows.
              try { await User.updateOne({ _id: user._id, phone: { $ne: phone } }, { $set: { phone } }); } catch { /* non-fatal */ }
            }
            if (su.email && !email.endsWith('@ept.local')) {
              try {
                await User.updateOne(
                  { _id: user._id, email: { $regex: '@ept\\.local$' } },
                  { $set: { email } },
                );
              } catch { /* email collision — leave existing address as-is */ }
            }
          }

          const now = new Date();
          const upd = await Enrollment.updateOne(
            { studentId: user._id, courseId: defaultCourse._id },
            { $setOnInsert: {
                studentId:   user._id,
                courseId:    defaultCourse._id,
                status:      'approved',
                requestedAt: now,
                resolvedAt:  now,
                resolvedBy:  user._id,
            } },
            { upsert: true },
          );
          if (upd.upsertedCount > 0) bulkJob.enrolled++;
        } catch (err) {
          bulkJob.errors.push({ parentId, message: err.message });
        }
      }

      if (records.length < PAGE_SIZE) break;
      await new Promise(r => setTimeout(r, PAGE_DELAY_MS));
    }

    bulkJob.state = 'done';
    bulkJob.finishedAt = new Date();
  } catch (err) {
    console.error('bulk-create background failed:', err);
    bulkJob.state = 'error';
    bulkJob.finishedAt = new Date();
    bulkJob.lastError = err.message;
  }
}

export default router;
