import express from 'express';
import User from '../models/User.js';
import Subject from '../models/Subject.js';
import StudyPlan from '../models/StudyPlan.js';
import Enrollment from '../models/Enrollment.js';
import Course from '../models/Course.js';
import CourseSubject from '../models/CourseSubject.js';
import { protect, requireRole } from '../middleware/auth.js';

const router = express.Router();
router.use(protect);

// ── Server-side response cache for expensive endpoints ──
const _responseCache = new Map();
const RESP_CACHE_TTL = 30_000; // 30 seconds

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
router.get('/', requireRole('admin'), async (req, res) => {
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
// Returns one row per (student × course) with totalPoints, progress%, course, streak.
router.get('/rankings', async (req, res) => {
  const courseId = req.query.courseId;
  const cacheKey = `rankings:${courseId || 'all'}`;
  const cached = getCachedResponse(cacheKey);
  if (cached) return res.json(cached);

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
  const enrollments = await Enrollment.find(enrollFilter).lean();
  const studentIds = [...new Set(enrollments.map(e => String(e.studentId)))];

  if (studentIds.length === 0) return res.json([]);

  const students = await User.find({ _id: { $in: studentIds }, role: 'student' })
    .select('-password').lean();
  const studentById = new Map(students.map(s => [String(s._id), s]));

  // Aggregate per (userId, courseId).
  const subjects = await Subject.find({
    userId:   { $in: studentIds },
    ...(courseId ? { courseId } : {}),
  }).select('userId courseId activities updatedAt').lean();

  const totalsByKey = new Map();        // key = userId::courseId
  const lastUpdateByKey = new Map();
  for (const s of subjects) {
    const key = `${s.userId}::${s.courseId}`;
    const t = (s.activities || []).reduce((sum, a) => sum + (Number(a.value) || 0), 0);
    totalsByKey.set(key, (totalsByKey.get(key) || 0) + t);
    const prev = lastUpdateByKey.get(key);
    if (!prev || (s.updatedAt && new Date(s.updatedAt) > new Date(prev))) {
      lastUpdateByKey.set(key, s.updatedAt);
    }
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
      email:           u.email,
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
  setCachedResponse(cacheKey, result);
  res.json(result);
});

// GET /api/students/subject-rankings/:subjectId
// Accepts either a Subject doc id OR a CourseSubject template id, and returns
// all students' progress on the matching (courseId, name) subject.
router.get('/subject-rankings/:subjectId', async (req, res) => {
  const subjectId = req.params.subjectId;
  const cacheKey = `subj-rank:${subjectId}`;
  const cached = getCachedResponse(cacheKey);
  if (cached) return res.json(cached);

  let ref = await Subject.findById(subjectId).lean().catch(() => null);
  if (!ref) ref = await CourseSubject.findById(subjectId).lean().catch(() => null);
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
  setCachedResponse(cacheKey, result);
  res.json(result);
});

// GET /api/students/:id  (faculty/admin)
router.get('/:id', requireRole('admin'), async (req, res) => {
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

// Single-flight gate so concurrent admin clicks don't race against
// each other (both still safe due to DB unique indexes, but wasteful).
let bulkCreateInFlight = false;

// POST /api/students/bulk-create-from-parent  (admin only)
// Paginates exampreptool.com/api/search/students using the admin's
// parent JWT (passed through from the incoming Authorization header), upserts
// a local User per parent studentId._id, and enrolls each in the default
// course (case-insensitive "GATE CS"). Idempotent on parentId.
router.post('/bulk-create-from-parent', requireRole('admin'), async (req, res) => {
  const PARENT_BASE = process.env.PARENT_API_URL || 'https://exampreptool.com';
  const DEFAULT_COURSE_NAME = 'GATE CS';
  const PAGE_SIZE = 100;
  const MAX_PAGES = 1000;          // safety cap (≈100k records)
  const PAGE_DELAY_MS = 200;

  const incomingAuth = req.headers.authorization;
  if (!incomingAuth?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing admin Bearer token' });
  }
  if (bulkCreateInFlight) {
    return res.status(409).json({ error: 'A bulk-create is already running. Wait for it to finish before retrying.' });
  }
  bulkCreateInFlight = true;

  const defaultCourse = await Course.findOne({
    name: { $regex: `^${DEFAULT_COURSE_NAME}$`, $options: 'i' },
  }).select('_id').lean();
  const enrollDefault = !!defaultCourse;

  let created = 0;
  let alreadyExisted = 0;
  let enrolled = 0;
  let totalScanned = 0;
  let totalCount = null;
  const errors = [];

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
        return res.status(502).json({
          error: `Parent API returned ${r.status} on page ${page}`,
          parentBody: text.slice(0, 400),
          parentUrl: url,
        });
      }
      const body = await r.json();
      if (!body.success) {
        return res.status(502).json({ error: `Parent API rejected: ${body.message || 'unknown'}` });
      }
      if (totalCount === null && body.extraData?.totalCount != null) {
        totalCount = body.extraData.totalCount;
      }
      const records = Array.isArray(body.data) ? body.data : [];
      if (records.length === 0) break;

      for (const record of records) {
        totalScanned++;
        const su = record.studentId;
        if (!su || !su._id) continue;
        if (su.deleted === 'yes') continue;

        const parentId = String(su._id);
        const email = (su.email && String(su.email).toLowerCase().trim()) || `parent-${parentId}@ept.local`;
        const name  = nameFor(record);

        try {
          // ─── User upsert — atomic on the unique parentId index ───────
          // The DB-level unique index on parentId serialises concurrent
          // attempts. If a row already has this parentId, $setOnInsert is
          // ignored and we get the existing doc back. No duplicate users.
          let user;
          let wasCreated = false;
          try {
            const before = await User.findOne({ parentId }).select('_id').lean();
            user = await User.findOneAndUpdate(
              { parentId },
              { $setOnInsert: { parentId, email, name, role: 'student' } },
              { new: true, upsert: true, setDefaultsOnInsert: true },
            );
            wasCreated = !before;
          } catch (err) {
            // Possible E11000 paths:
            //  (a) parentId race — the other request just inserted; refetch.
            //  (b) email collision — a different parentId already owns this
            //      email. Attach our parentId to that row instead of creating
            //      a sibling. Last writer wins on the parentId field, which
            //      is acceptable since email is the human identifier.
            if (err?.code !== 11000) {
              errors.push({ parentId, message: err.message });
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
                errors.push({ parentId, message: 'E11000 but no matching parentId or email row found' });
                continue;
              }
            }
            // Treat as "already existed" — we did not add a new identity.
            wasCreated = false;
          }

          if (wasCreated) created++; else alreadyExisted++;

          // ─── Enrollment upsert — atomic on a (studentId, courseId) compound ──
          // No compound unique index exists, so we use updateOne with upsert.
          // findOneAndUpdate guarantees at most one row even on parallel runs,
          // because the upsert's match clause prevents a second insert.
          if (enrollDefault) {
            const now = new Date();
            const r = await Enrollment.updateOne(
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
            if (r.upsertedCount > 0) enrolled++;
          }
        } catch (err) {
          errors.push({ parentId, message: err.message });
        }
      }

      // If we got fewer than a full page, we're done.
      if (records.length < PAGE_SIZE) break;
      // Honest pause between pages.
      await new Promise(r => setTimeout(r, PAGE_DELAY_MS));
    }

    res.json({
      success: true,
      created,
      alreadyExisted,
      enrolled,
      totalScanned,
      parentTotal: totalCount,
      defaultCourse: enrollDefault ? DEFAULT_COURSE_NAME : null,
      defaultCourseMissing: !enrollDefault,
      errorCount: errors.length,
      errors: errors.slice(0, 20),    // truncate
    });
  } catch (err) {
    console.error('bulk-create failed:', err);
    res.status(500).json({ error: 'Bulk create failed', message: err.message });
  } finally {
    bulkCreateInFlight = false;
  }
});

export default router;
