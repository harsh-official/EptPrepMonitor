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

/** Invalidate all cached responses (call after writes). */
export function invalidateRankingsCache() {
  _responseCache.clear();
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
// Three response shapes:
//   • `limit=N`  → { top:[N rows], me, myRank, total } for student pages.
//   • `page=N`   → { rows, total, grandTotal, page, pageSize } for admin tables.
//   • neither    → the full sorted array. Nothing in the app asks for this any
//                  more; it is kept so an existing integration does not break.
//
// All three read Enrollment.totalPoints, which is maintained on write by
// services/enrollmentScore.js and covered by a { status, totalPoints } index.
// The leaderboard used to be derived here instead: read every approved
// enrolment, every matching user, and aggregate every subject, then sort the
// lot in Node — hundreds of milliseconds and tens of thousands of documents to
// render twenty rows. Now MongoDB walks the index and stops after a page.

// Per-course maximum, summed from the CourseSubject templates. Small and
// cached; needed to turn a score into a percentage.
async function courseMetaMap() {
  const [allCourses, templates] = await Promise.all([
    Course.find().select('name').lean(),
    CourseSubject.find().select('courseId activities').lean(),
  ]);
  const maxByCourse = new Map();
  for (const t of templates) {
    const m = (t.activities || []).reduce((sum, a) => sum + (Number(a.max) || 0), 0);
    maxByCourse.set(String(t.courseId), (maxByCourse.get(String(t.courseId)) || 0) + m);
  }
  return {
    nameById: new Map(allCourses.map(c => [String(c._id), c.name])),
    maxByCourse,
  };
}

function rankingFilter(courseId) {
  return { status: 'approved', ...(courseId ? { courseId } : {}) };
}

// Turn enrolment rows (with their student populated) into ranking rows.
//
// One row per (student, course). Concurrent auto-enrol used to insert the same
// pair twice, which showed the student twice in the leaderboard; the unique
// index stops new ones, but databases created before it may still hold some.
// Deduping here can leave a page one row short on such a database — run
// scripts/dedupe-enrollments.js to clear them out for good.
function toRankingRows(enrollments, meta) {
  const seen = new Set();
  return enrollments.map(e => {
    const u = e.studentId;
    // A row whose user was deleted has nothing to show.
    if (!u || !u._id || u.role !== 'student') return null;
    const cid = String(e.courseId);
    const pair = `${u._id}::${cid}`;
    if (seen.has(pair)) return null;
    seen.add(pair);
    const totalPoints = Number(e.totalPoints) || 0;
    const courseMax = meta.maxByCourse.get(cid) || 0;
    return {
      id:              String(u._id),
      name:            u.name,
      rollNo:          u.rollNo || '',
      email:           u.email || '',
      phone:           u.phone || '',
      streak:          u.streak?.current || 0,
      lastLogin:       u.lastLogin || null,
      lastDataUpdated: e.pointsUpdatedAt || null,
      courseId:        cid,
      course:          meta.nameById.get(cid) || cid,
      totalPoints,
      courseMax,
      progress:        courseMax > 0 ? Math.round((totalPoints / courseMax) * 100) : 0,
    };
  }).filter(Boolean);
}

const STUDENT_FIELDS = 'name rollNo email phone streak.current lastLogin role';

// One page of the leaderboard, straight off the index.
async function fetchRankingPage(courseId, { skip = 0, limit = 20 } = {}) {
  const meta = await courseMetaMap();
  const rows = await Enrollment.find(rankingFilter(courseId))
    .sort({ totalPoints: -1, _id: 1 })     // _id breaks ties so paging is stable
    .skip(skip)
    .limit(limit)
    .populate('studentId', STUDENT_FIELDS)
    .lean();
  return toRankingRows(rows, meta);
}

async function countRankings(courseId) {
  return Enrollment.countDocuments(rankingFilter(courseId));
}

// Rank = how many people are strictly ahead of you, plus one.
async function rankOf(courseId, studentId) {
  if (!mongoose.isValidObjectId(studentId)) return { rank: 0, row: null };
  const meta = await courseMetaMap();
  const mine = await Enrollment.findOne({ ...rankingFilter(courseId), studentId })
    .populate('studentId', STUDENT_FIELDS)
    .lean();
  if (!mine) return { rank: 0, row: null };
  const ahead = await Enrollment.countDocuments({
    ...rankingFilter(courseId),
    totalPoints: { $gt: Number(mine.totalPoints) || 0 },
  });
  return { rank: ahead + 1, row: toRankingRows([mine], meta)[0] || null };
}

// Free-text search. Contact fields are matched only for admins — for a student
// they are stripped from the response, so allowing a search on them would let
// a student confirm a peer's phone number they are not allowed to see.
async function searchRankingIds(term, isAdmin) {
  const rx = { $regex: escapeRegex(term), $options: 'i' };
  const or = [{ name: rx }, { rollNo: rx }];
  if (isAdmin) or.push({ email: rx }, { phone: rx });
  const users = await User.find({ role: 'student', $or: or }).select('_id').lean();
  return users.map(u => u._id);
}

// Contact details belong to staff. Students use these endpoints for their own
// leaderboard, so strip peers' phone/email before the response leaves.
function stripContact(rows, isAdmin) {
  if (isAdmin) return rows;
  return rows.map(({ phone, email, lastLogin, ...rest }) => rest);
}

router.get('/rankings', ah(async (req, res) => {
  const courseId = req.query.courseId && mongoose.isValidObjectId(req.query.courseId)
    ? req.query.courseId
    : undefined;
  const isAdmin = req.user.role === 'admin';

  // Compact mode for student pages: the top N plus where the caller sits.
  const limit = parseInt(req.query.limit);
  if (Number.isFinite(limit) && limit > 0) {
    const capped = Math.min(limit, 100);
    const [top, total, me] = await Promise.all([
      fetchRankingPage(courseId, { limit: capped }),
      countRankings(courseId),
      req.query.meId ? rankOf(courseId, String(req.query.meId)) : Promise.resolve({ rank: 0, row: null }),
    ]);
    return res.json({
      top:    stripContact(top, isAdmin),
      // Only send "me" separately when they fell outside the top slice.
      me:     me.rank > capped ? stripContact([me.row], isAdmin)[0] : null,
      myRank: me.rank,
      total,
    });
  }

  // Paged mode for admin tables.
  const page = parseInt(req.query.page);
  if (Number.isFinite(page) && page > 0) {
    const pageSize = Math.min(Math.max(parseInt(req.query.pageSize) || 20, 1), 200);
    const term = String(req.query.search || '').trim();
    const skip = (page - 1) * pageSize;

    if (!term) {
      const [rows, total] = await Promise.all([
        fetchRankingPage(courseId, { skip, limit: pageSize }),
        countRankings(courseId),
      ]);
      return res.json({ rows: stripContact(rows, isAdmin), total, grandTotal: total, page, pageSize });
    }

    // Searching means resolving matching students first, then paging the
    // enrolments that belong to them — still index-backed, still one page.
    const [ids, grandTotal] = await Promise.all([
      searchRankingIds(term, isAdmin),
      countRankings(courseId),
    ]);
    const filter = { ...rankingFilter(courseId), studentId: { $in: ids } };
    const [rawRows, total, meta] = await Promise.all([
      Enrollment.find(filter)
        .sort({ totalPoints: -1, _id: 1 })
        .skip(skip)
        .limit(pageSize)
        .populate('studentId', STUDENT_FIELDS)
        .lean(),
      Enrollment.countDocuments(filter),
      courseMetaMap(),
    ]);
    return res.json({
      rows: stripContact(toRankingRows(rawRows, meta), isAdmin),
      total,
      grandTotal,
      page,
      pageSize,
    });
  }

  // Full array. No page in the app asks for this any more; it stays for
  // compatibility and is capped so a stray call cannot pull the whole roster.
  const all = await fetchRankingPage(courseId, { limit: 5000 });
  return res.json(stripContact(all, isAdmin));
}));

// GET /api/students/rankings-summary?courseId=  (admin only)
// Counts and aggregates only — no rows. Everything here is answered by an
// index or a grouped count, so the admin stat cards cost the same whether the
// database holds fifty students or fifty thousand.
router.get('/rankings-summary', requireRole('admin'), ah(async (req, res) => {
  const courseId = req.query.courseId && mongoose.isValidObjectId(req.query.courseId)
    ? req.query.courseId
    : undefined;
  const cacheKey = `rank-summary:${courseId || 'all'}`;
  const cached = getCachedResponse(cacheKey);
  if (cached) return res.json(cached);

  const filter = rankingFilter(courseId);
  const [overall, perCourse] = await Promise.all([
    Enrollment.aggregate([
      { $match: filter },
      { $group: { _id: null, total: { $sum: 1 }, highest: { $max: '$totalPoints' }, sum: { $sum: '$totalPoints' } } },
    ]),
    Enrollment.aggregate([
      { $match: filter },
      { $group: { _id: '$courseId', count: { $sum: 1 } } },
    ]),
  ]);

  const agg = overall[0];
  const total = agg?.total || 0;
  const payload = {
    total,
    byCourse: Object.fromEntries(perCourse.map(c => [String(c._id), c.count])),
    highest:  Number(agg?.highest) || 0,
    average:  total ? Math.round((Number(agg?.sum) || 0) / total) : 0,
  };
  setCachedResponse(cacheKey, payload);
  res.json(payload);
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
