// Admin Dashboard — hierarchical Courses → Subjects → Activities
import { renderSidebar, initSidebarEvents } from '../components/sidebar.js';
import {
  getCourses, saveCourse, deleteCourse,
  getAllCourseSubjectTemplates, saveCourseSubjectTemplate, deleteCourseSubjectTemplate,
  getSubjectActivities, getSubjectMaxPoints,
  getDefaultActivities,
  getGlobalRankings,
  getRankingsPage, getRankingsSummary,
  bulkCreateStudentsFromParent,
  getBulkCreateStatus,
} from '../utils/db.js';
import { isAdmin, getRoleHome } from '../utils/auth.js';
import { router } from '../router.js';
import { showToast, showModal, getInitials, escapeHtml } from '../utils/ui.js';
import { shareToppers, toTopperRows } from '../utils/share.js';

let courses = [];
let allSubjects = [];

// Users table pagination + search — both resolved by the server now, so the
// page never holds more than one screenful of students at a time.
let userPage = 1;
let userPageSize = 20;
let userSearch = '';
let userTotal = 0;
// Monotonic request id. Typing in the search box fires overlapping requests
// and a slow earlier one must not repaint over a newer result.
let userReqSeq = 0;

// Pre-computed: courseId → student count
let courseStudentCounts = new Map();

// Accordion state preserved across re-renders
const expandedCourseIds = new Set();
const expandedSubjectIds = new Set();

export async function renderAdminDashboard() {
  if (!isAdmin()) { router.navigate(getRoleHome()); return; }
  const app = document.getElementById('app');
  // Parallel fetches — all 3 independent calls at once (single HTTP each).
  // The student list is deliberately NOT among them: this used to pull the
  // whole ranking array (one row per enrolled student, contact details and
  // all) just to count students and paint twenty table rows, and with tens of
  // thousands of users that single response was what the admin was waiting on.
  // Counts come from a summary endpoint; rows are fetched a page at a time.
  userPage = 1;
  userSearch = '';
  // Fire the first table page now rather than after the render. It used to
  // start only once the calls below had resolved and the page had painted,
  // which made it a second round trip in series; the request is deduplicated
  // by path, so renderUsersTable() below joins this one instead of repeating
  // it. The catch is only here to keep a failure from surfacing as an
  // unhandled rejection — renderUsersTable reports it properly.
  getRankingsPage({ page: userPage, pageSize: userPageSize }).catch(() => null);

  let summary;
  try {
    [courses, summary, allSubjects] = await Promise.all([
      getCourses(), getRankingsSummary(), getAllCourseSubjectTemplates()
    ]);
  } catch (err) {
    console.error('Admin dashboard load error:', err);
    showToast('Failed to load dashboard data. Please refresh.', 'error');
    return;
  }

  const totalStudents = summary?.total || 0;
  const totalSubjects = allSubjects.length;
  const totalCourses = courses.length;

  courseStudentCounts = new Map(Object.entries(summary?.byCourse || {}));
  userTotal = totalStudents;

  app.innerHTML = `
    <div class="app-layout">
      ${renderSidebar('admin-dashboard')}
      <main class="main-content">
        <div class="page-header">
          <h1 class="page-title">Dashboard</h1>
        </div>

        <div class="stat-cards" style="margin-bottom: var(--space-xl);">
          <div class="stat-card">
            <div class="stat-card-icon">\uD83D\uDCDA</div>
            <div class="stat-card-value">${totalCourses}</div>
            <div class="stat-card-label">Courses</div>
          </div>
          <div class="stat-card">
            <div class="stat-card-icon">\uD83D\uDCD6</div>
            <div class="stat-card-value">${totalSubjects}</div>
            <div class="stat-card-label">Subjects</div>
          </div>
          <div class="stat-card">
            <div class="stat-card-icon">\uD83D\uDC65</div>
            <div class="stat-card-value">${totalStudents}</div>
            <div class="stat-card-label">Students</div>
          </div>
        </div>

        <!-- Bulk-create student profiles from parent app -->
        <div class="admin-section">
          <div class="card" style="padding:var(--space-md);display:flex;align-items:center;gap:var(--space-md);flex-wrap:wrap;">
            <div style="flex:1;min-width:240px;">
              <div style="font:var(--font-label-lg);color:var(--on-surface);">Bulk-Create Student Profiles</div>
              <div style="font:var(--font-label-sm);color:var(--on-surface-variant);">
                Pull every student from ExamPrepTool and create a local profile (default course: GATE CS).
                Idempotent — safe to re-run.
              </div>
            </div>
            <button class="btn btn-primary btn-sm" id="bulk-create-students-btn">📥 Bulk Create</button>
          </div>
        </div>

        <!-- Courses → Subjects → Activities accordion -->
        <div class="admin-section">
          <div class="admin-section-header">
            <h3 class="admin-section-title">Courses</h3>
            <button class="btn btn-primary btn-sm" id="add-course-btn">+ Add Course</button>
          </div>
          <div id="courses-accordion">
            ${renderCoursesAccordion()}
          </div>
        </div>

        <!-- Users Section -->
        <div class="admin-section">
          <div class="admin-section-header">
            <h3 class="admin-section-title">Users</h3>
            <button class="btn btn-secondary btn-sm" id="share-toppers-btn">🏆 Share toppers</button>
          </div>

          <div class="table-controls">
            <div class="sort-controls">
              <input type="text" id="user-search" class="input-field" placeholder="Search by name, email, phone, or roll no…" style="width:280px;">
            </div>
            <div class="pagination-controls">
              <label>Show:</label>
              <select id="user-page-size" class="input-field" style="width:70px;">
                ${[20, 50, 100].map(n => `<option value="${n}" ${n === userPageSize ? 'selected' : ''}>${n}</option>`).join('')}
              </select>
              <span class="page-info" id="user-page-info"></span>
              <button class="btn btn-secondary btn-sm" id="user-prev-btn">&larr;</button>
              <button class="btn btn-secondary btn-sm" id="user-next-btn">&rarr;</button>
            </div>
          </div>

          <div class="card" style="overflow-x: auto;">
            <table class="data-table">
              <thead>
                <tr>
                  <th>S.No</th>
                  <th>User</th>
                  <th>Phone</th>
                  <th>Course</th>
                  <th>Total Points</th>
                  <th>Last Login</th>
                </tr>
              </thead>
              <tbody id="users-tbody"></tbody>
            </table>
          </div>
        </div>
      </main>
    </div>
  `;

  initSidebarEvents();
  renderUsersTable();
  initAdminEvents();
}

// ===== Accordion renderers =====

function renderCoursesAccordion() {
  if (courses.length === 0) {
    return `<div class="card" style="padding:var(--space-xl);text-align:center;color:var(--on-surface-variant);">No courses yet. Add one to get started.</div>`;
  }
  return courses.map(c => {
    const subs = allSubjects.filter(s => s.courseId === c.id);
    const stuCount = courseStudentCounts.get(c.id) || 0;
    const expanded = expandedCourseIds.has(c.id);
    return `
      <div class="admin-course-row card" style="margin-bottom:var(--space-md);padding:0;overflow:hidden;">
        <div class="admin-course-header" data-course-id="${escapeHtml(c.id)}" style="display:flex;align-items:center;gap:var(--space-md);padding:var(--space-md) var(--space-lg);cursor:pointer;min-width:0;">
          <span style="font-size:1.1rem;transform:rotate(${expanded ? 90 : 0}deg);transition:transform .15s;flex-shrink:0;">&#9656;</span>
          <div style="flex:1;min-width:0;overflow:hidden;">
            <div style="font-weight:600;font:var(--font-title-md);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(c.name)}</div>
            <div style="font:var(--font-label-sm);color:var(--on-surface-variant);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(c.description || '')}</div>
          </div>
          <div style="font:var(--font-label-md);color:var(--on-surface-variant);white-space:nowrap;flex-shrink:0;">${subs.length} subjects &middot; ${stuCount} students &middot; threshold ${Number(c.threshold) || 0} pts</div>
          <div style="display:flex;gap:6px;" data-stop="1">
            <button class="btn btn-ghost btn-sm edit-course-btn" data-id="${escapeHtml(c.id)}">Edit</button>
            <button class="btn btn-ghost btn-sm delete-course-btn" data-id="${escapeHtml(c.id)}" style="color:var(--danger);">Delete</button>
          </div>
        </div>
        ${expanded ? `
          <div class="admin-course-body" style="padding:var(--space-md) var(--space-lg) var(--space-lg);border-top:1px solid rgba(70,69,85,0.08);background:var(--surface-container);">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:var(--space-md);">
              <div style="font:var(--font-label-lg);color:var(--on-surface);">Subjects</div>
              <button class="btn btn-secondary btn-sm add-subject-btn" data-course-id="${escapeHtml(c.id)}">+ Add Subject</button>
            </div>
            ${subs.length === 0
              ? `<div style="color:var(--on-surface-variant);font:var(--font-body-sm);padding:var(--space-md) 0;">No subjects yet.</div>`
              : subs.map(renderSubjectRow).join('')}
          </div>
        ` : ''}
      </div>
    `;
  }).join('');
}

function renderSubjectRow(s) {
  const expanded = expandedSubjectIds.has(s.id);
  const activities = getSubjectActivities(s);
  const maxPts = getSubjectMaxPoints(s);
  return `
    <div class="admin-subject-row" style="border:1px solid rgba(70,69,85,0.08);border-radius:8px;margin-bottom:var(--space-sm);background:var(--surface);">
      <div class="admin-subject-header" data-subject-id="${escapeHtml(s.id)}" style="display:flex;align-items:center;gap:var(--space-md);padding:var(--space-sm) var(--space-md);cursor:pointer;min-width:0;">
        <span style="transform:rotate(${expanded ? 90 : 0}deg);transition:transform .15s;flex-shrink:0;">&#9656;</span>
        <div class="color-dot" style="background:${escapeHtml(s.color)};width:12px;height:12px;border-radius:50%;flex-shrink:0;"></div>
        <div style="flex:1;font-weight:500;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(s.name)}</div>
        <div style="font:var(--font-label-sm);color:var(--on-surface-variant);white-space:nowrap;flex-shrink:0;">${activities.length} activities &middot; ${Number(maxPts) || 0} pts max</div>
        <div style="display:flex;gap:6px;" data-stop="1">
          <button class="btn btn-ghost btn-sm view-rankings-btn" data-id="${escapeHtml(s.id)}">📊 Rankings</button>
          <button class="btn btn-ghost btn-sm edit-subject-btn" data-id="${escapeHtml(s.id)}">Edit</button>
          <button class="btn btn-ghost btn-sm delete-subject-btn" data-id="${escapeHtml(s.id)}" style="color:var(--danger);">Delete</button>
        </div>
      </div>
      ${expanded ? renderActivityEditor(s, activities) : ''}
    </div>
  `;
}

function renderActivityEditor(s, activities) {
  return `
    <div class="admin-activity-editor" style="padding:var(--space-sm) var(--space-md) var(--space-md);border-top:1px solid rgba(70,69,85,0.06);background:var(--surface-container);">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:var(--space-sm);">
        <div style="font:var(--font-label-md);color:var(--on-surface-variant);">Activities</div>
        <button class="btn btn-secondary btn-sm add-activity-btn" data-subject-id="${escapeHtml(s.id)}">+ Add Activity</button>
      </div>
      ${activities.map(a => `
        <div class="admin-activity-row" style="display:flex;align-items:center;gap:var(--space-md);padding:6px 0;">
          <input type="text" maxlength="60"
                 value="${escapeHtml(a.label)}"
                 class="input-field activity-label-input"
                 style="flex:1;min-width:0;"
                 title="Rename this activity"
                 data-subject-id="${escapeHtml(s.id)}"
                 data-activity-id="${escapeHtml(a.id)}">
          <label style="font:var(--font-label-sm);color:var(--on-surface-variant);">max</label>
          <input type="number" min="1" max="100"
                 value="${Number(a.max) || 1}"
                 class="input-field activity-max-input"
                 style="width:80px;"
                 data-subject-id="${escapeHtml(s.id)}"
                 data-activity-id="${escapeHtml(a.id)}">
          <button class="btn btn-ghost btn-sm delete-activity-btn"
                  data-subject-id="${escapeHtml(s.id)}"
                  data-activity-id="${escapeHtml(a.id)}"
                  style="color:var(--danger);"
                  ${activities.length <= 1 ? 'disabled title="At least one activity is required"' : ''}>Delete</button>
        </div>
      `).join('')}
    </div>
  `;
}

// Fetch and paint one page of the users table.
//
// Both the search and the slice happen on the server. The whole roster used to
// be held in memory and filtered here, which meant the page could not paint
// until every student had been downloaded.
async function renderUsersTable() {
  const tbody = document.getElementById('users-tbody');
  if (!tbody) return;

  const seq = ++userReqSeq;
  tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--on-surface-variant);padding:var(--space-xl);">Loading…</td></tr>`;

  let res;
  try {
    res = await getRankingsPage({ page: userPage, pageSize: userPageSize, search: userSearch });
  } catch (err) {
    console.error('Users table load error:', err);
    if (seq === userReqSeq) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center;color:var(--danger);padding:var(--space-xl);">Could not load users. Please refresh.</td></tr>`;
    }
    return;
  }
  // A newer keystroke already has a request out (or won) — drop this response.
  if (seq !== userReqSeq) return;

  const rows = res?.rows || [];
  userTotal = res?.total || 0;
  const totalPages = Math.max(1, Math.ceil(userTotal / userPageSize));
  const start = (userPage - 1) * userPageSize;

  tbody.innerHTML = rows.length === 0
    ? `<tr><td colspan="6" style="text-align:center;color:var(--on-surface-variant);padding:var(--space-xl);">No users found</td></tr>`
    : rows.map((u, i) => {
      const sno = start + i + 1;
      const loginTime = u.lastLogin ? new Date(u.lastLogin).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '-';
      const phone = String(u.phone || '').trim();
      return `
        <tr class="user-row" data-sid="${escapeHtml(u.id)}" style="cursor:pointer;" title="Open this student">
          <td style="font:var(--font-label-md);color:var(--on-surface-variant);">${sno}</td>
          <td>
            <div style="display: flex; align-items: center; gap: 10px;">
              <div class="sidebar-avatar" style="width: 32px; height: 32px; font-size: 0.65rem;">${escapeHtml(getInitials(u.name || ''))}</div>
              <div>
                <div style="font-weight: 500;">${escapeHtml(u.name || '')}</div>
                <div style="font: var(--font-label-sm); color: var(--on-surface-variant);">${escapeHtml(u.email || '')}</div>
              </div>
            </div>
          </td>
          <td>${phone
            ? `<a href="tel:${escapeHtml(phone)}" class="cell-link" data-stop="1">${escapeHtml(phone)}</a>`
            : `<span class="cell-missing" title="No phone number on this profile — re-run Bulk Create to pull it from ExamPrepTool">Not on file</span>`}</td>
          <td>${escapeHtml(u.course || '-')}</td>
          <td>${u.totalPoints != null ? Number(u.totalPoints) || 0 : '-'}</td>
          <td>${loginTime}</td>
        </tr>
      `;
    }).join('');

  // Row click opens the student detail page (where their points can be edited).
  tbody.querySelectorAll('.user-row').forEach(row => {
    row.addEventListener('click', (e) => {
      if (e.target.closest('[data-stop]')) return;
      router.navigate(`/admin/student/${row.dataset.sid}`);
    });
  });

  const pageInfo = document.getElementById('user-page-info');
  if (pageInfo) pageInfo.textContent = userTotal > 0 ? `${start + 1}-${Math.min(start + userPageSize, userTotal)} of ${userTotal}` : '0';

  const prevBtn = document.getElementById('user-prev-btn');
  const nextBtn = document.getElementById('user-next-btn');
  if (prevBtn) prevBtn.disabled = userPage <= 1;
  if (nextBtn) nextBtn.disabled = userPage >= totalPages;
}

// ===== Event wiring =====

function initAdminEvents() {
  bindStaticEvents();
  bindAccordionEvents();
}

// Re-render ONLY the courses accordion + re-bind its events. Expand/collapse
// used to call renderAdminDashboard(), which re-ran the data fetches and
// rebuilt the entire page (stat cards, users table, per-course counts over
// every student). With tens of thousands of users that made every toggle
// visibly hang. This touches just the accordion subtree instead.
function refreshAccordion() {
  const el = document.getElementById('courses-accordion');
  if (!el) return;
  el.innerHTML = renderCoursesAccordion();
  bindAccordionEvents();
}

// Events bound once per full render and never invalidated by an accordion
// re-render (they live outside #courses-accordion).
function bindStaticEvents() {
  // Add course
  document.getElementById('add-course-btn')?.addEventListener('click', showAddCourseModal);

  // Users table: search
  let searchTimer = null;
  document.getElementById('user-search')?.addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      userSearch = e.target.value.trim();
      userPage = 1;
      renderUsersTable();
    }, 250);
  });

  // Users table: page size
  document.getElementById('user-page-size')?.addEventListener('change', (e) => {
    userPageSize = parseInt(e.target.value);
    userPage = 1;
    renderUsersTable();
  });

  // Users table: prev/next
  document.getElementById('user-prev-btn')?.addEventListener('click', () => {
    if (userPage > 1) { userPage--; renderUsersTable(); }
  });
  document.getElementById('user-next-btn')?.addEventListener('click', () => {
    const totalPages = Math.ceil(userTotal / userPageSize);
    if (userPage < totalPages) { userPage++; renderUsersTable(); }
  });

  // Share the top ten as an image.
  document.getElementById('share-toppers-btn')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const orig = btn.textContent;
    btn.disabled = true;
    btn.textContent = 'Preparing…';
    try {
      const res = await getGlobalRankings('', { limit: 10 });
      const top = Array.isArray(res) ? res.slice(0, 10) : (res?.top || []);
      if (top.length === 0) { showToast('No ranked students to share yet', 'info'); return; }
      shareToppers({
        title: 'Top Performers',
        subtitle: 'All courses',
        toppers: toTopperRows(top),
        footnote: `Top ${top.length} of ${res?.total ?? top.length} students`,
      });
    } catch (err) {
      console.error('Share toppers failed:', err);
      showToast('Could not load the leaderboard', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = orig;
    }
  });

  // Bulk-create students from parent (background job)
  document.getElementById('bulk-create-students-btn')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    if (!confirm('This will pull every student from ExamPrepTool and create a local profile for each one (default course: GATE CS). It runs in the background; you can leave this page. Continue?')) return;
    btn.disabled = true;
    const orig = btn.textContent;
    btn.textContent = 'Starting…';
    try {
      const startRes = await bulkCreateStudentsFromParent();
      if (!startRes?.success && startRes?.state?.state !== 'running') {
        showToast(startRes?.error || 'Could not start bulk-create', 'error');
        btn.disabled = false;
        btn.textContent = orig;
        return;
      }
      showToast('Bulk-create started in background', 'info');

      // Poll every 3s until done/error.
      const tick = async () => {
        if (!document.body.contains(btn)) return; // navigated away
        const s = await getBulkCreateStatus();
        if (!s || s.state === 'running') {
          const scanned = s?.totalScanned ?? 0;
          const total = s?.parentTotal != null ? `/${s.parentTotal}` : '';
          btn.textContent = `Running… ${scanned}${total}`;
          setTimeout(tick, 3000);
          return;
        }
        if (s.state === 'done') {
          const parts = [
            `Created ${s.created}`,
            `Already existed ${s.alreadyExisted}`,
            `Enrolled ${s.enrolled}`,
            `Scanned ${s.totalScanned}`,
          ];
          if (s.parentTotal != null) parts.push(`Parent total ${s.parentTotal}`);
          if (s.defaultCourseMissing) parts.push('⚠️ GATE CS missing — users created, no enrollment');
          showToast(parts.join(' · '), s.errorCount ? 'warning' : 'success');
          renderAdminDashboard();
        } else if (s.state === 'error') {
          showToast(s.lastError || 'Bulk-create failed', 'error');
          btn.disabled = false;
          btn.textContent = orig;
        } else {
          btn.disabled = false;
          btn.textContent = orig;
        }
      };
      setTimeout(tick, 1500);
      return;       // keep button disabled until polling resolves
    } catch (err) {
      showToast(err.message || 'Bulk create failed', 'error');
    } finally {
      // No-op for the polling path; the catch above only fires on the
      // initial start call. The poll handles button state itself.
    }
  });
}

// Events bound to elements inside #courses-accordion. Must be re-bound every
// time the accordion is re-rendered (its innerHTML is replaced).
function bindAccordionEvents() {
  // Course header toggle (expand/collapse)
  document.querySelectorAll('.admin-course-header').forEach(header => {
    header.addEventListener('click', (e) => {
      if (e.target.closest('[data-stop]')) return;
      const id = header.dataset.courseId;
      if (expandedCourseIds.has(id)) expandedCourseIds.delete(id);
      else expandedCourseIds.add(id);
      refreshAccordion();
    });
  });

  // Subject header toggle
  document.querySelectorAll('.admin-subject-header').forEach(header => {
    header.addEventListener('click', (e) => {
      if (e.target.closest('[data-stop]')) return;
      const id = header.dataset.subjectId;
      if (expandedSubjectIds.has(id)) expandedSubjectIds.delete(id);
      else expandedSubjectIds.add(id);
      refreshAccordion();
    });
  });

  // Edit course
  document.querySelectorAll('.edit-course-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const c = courses.find(x => x.id === btn.dataset.id);
      if (c) showEditCourseModal(c);
    });
  });

  // Delete course
  document.querySelectorAll('.delete-course-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = btn.dataset.id;
      const c = courses.find(x => x.id === id);
      if (!c) return;
      if (!confirm(`Delete course "${c.name}"? Subjects belonging to it will be orphaned.`)) return;
      await deleteCourse(id);
      expandedCourseIds.delete(id);
      showToast('Course removed', 'success');
      renderAdminDashboard();
    });
  });

  // Add subject (course-scoped)
  document.querySelectorAll('.add-subject-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      showAddSubjectModal(btn.dataset.courseId);
    });
  });

  // View subject-wise rankings
  document.querySelectorAll('.view-rankings-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      router.navigate(`/admin/subject/${btn.dataset.id}`);
    });
  });

  // Edit subject
  document.querySelectorAll('.edit-subject-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const s = allSubjects.find(x => x.id === btn.dataset.id);
      if (s) showEditSubjectModal(s);
    });
  });

  // Delete subject
  document.querySelectorAll('.delete-subject-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const id = btn.dataset.id;
      const s = allSubjects.find(x => x.id === id);
      if (!s) return;
      if (!confirm(`Delete subject "${s.name}"? This will remove it for all enrolled students.`)) return;
      await deleteCourseSubjectTemplate(id);
      expandedSubjectIds.delete(id);
      showToast('Subject removed', 'success');
      renderAdminDashboard();
    });
  });

  // Add activity
  document.querySelectorAll('.add-activity-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      showAddActivityModal(btn.dataset.subjectId);
    });
  });

  // Rename an activity inline (save on blur) — re-saves the whole template.
  // The id is left alone, so every student keeps the points they already
  // scored under the old name.
  document.querySelectorAll('.activity-label-input').forEach(inp => {
    inp.addEventListener('click', e => e.stopPropagation());
    // Enter commits without having to click away.
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') inp.blur(); });
    inp.addEventListener('blur', async () => {
      const subjectId = inp.dataset.subjectId;
      const activityId = inp.dataset.activityId;
      const subj = allSubjects.find(s => s.id === subjectId);
      if (!subj) return;

      const current = (subj.activities || []).find(a => a.id === activityId);
      const newLabel = inp.value.trim();
      if (!current || newLabel === current.label) return;   // nothing to save
      if (!newLabel) {
        showToast('An activity needs a name', 'error');
        inp.value = current.label;
        return;
      }

      const activities = (subj.activities || []).map(a =>
        a.id === activityId ? { ...a, label: newLabel } : a
      );
      const res = await saveCourseSubjectTemplate({
        id: subj.id, name: subj.name, color: subj.color, courseId: subj.courseId,
        activities: activities.map(({ id, label, max }) => ({ id, label, max })),
      });
      if (res?.success) {
        showToast('Activity renamed', 'success');
        renderAdminDashboard();
      } else {
        showToast(res?.error || 'Could not rename activity', 'error');
        inp.value = current.label;
      }
    });
  });

  // Edit activity max inline (save on blur) — re-saves whole template.
  document.querySelectorAll('.activity-max-input').forEach(inp => {
    inp.addEventListener('click', e => e.stopPropagation());
    inp.addEventListener('blur', async () => {
      const subjectId = inp.dataset.subjectId;
      const activityId = inp.dataset.activityId;
      const newMax = parseInt(inp.value);
      if (!Number.isFinite(newMax) || newMax < 1 || newMax > 100) {
        showToast('Max must be between 1 and 100', 'error');
        renderAdminDashboard();
        return;
      }
      const subj = allSubjects.find(s => s.id === subjectId);
      if (!subj) return;
      const activities = (subj.activities || []).map(a =>
        a.id === activityId ? { ...a, max: newMax } : a
      );
      const res = await saveCourseSubjectTemplate({
        id: subj.id, name: subj.name, color: subj.color, courseId: subj.courseId,
        activities: activities.map(({ id, label, max }) => ({ id, label, max })),
      });
      if (res?.success) {
        showToast('Activity updated', 'success');
        renderAdminDashboard();
      } else {
        showToast('Could not update activity', 'error');
      }
    });
  });

  // Delete activity
  document.querySelectorAll('.delete-activity-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (btn.disabled) return;
      const subjectId = btn.dataset.subjectId;
      const activityId = btn.dataset.activityId;
      if (!confirm('Delete this activity?')) return;
      const subj = allSubjects.find(s => s.id === subjectId);
      if (!subj) return;
      const activities = (subj.activities || []).filter(a => a.id !== activityId);
      if (activities.length === 0) {
        showToast('Cannot delete — a subject must have at least one activity', 'error');
        return;
      }
      const res = await saveCourseSubjectTemplate({
        id: subj.id, name: subj.name, color: subj.color, courseId: subj.courseId,
        activities: activities.map(({ id, label, max }) => ({ id, label, max })),
      });
      if (res?.success) {
        showToast('Activity deleted', 'success');
        renderAdminDashboard();
      } else {
        showToast('Could not delete activity', 'error');
      }
    });
  });
}

// ===== Modals =====

function showAddCourseModal() {
  const content = `
    <div class="input-group" style="margin-bottom: 16px;">
      <label>Course Name</label>
      <input type="text" id="new-course-name" class="input-field" placeholder="e.g., GATE ME" maxlength="80">
    </div>
    <div class="input-group" style="margin-bottom: 16px;">
      <label>Description</label>
      <input type="text" id="new-course-desc" class="input-field" placeholder="e.g., GATE Mechanical Engineering" maxlength="200">
    </div>
    <div class="input-group" style="margin-bottom: 16px;">
      <label>Threshold Points</label>
      <input type="number" id="new-course-threshold" class="input-field" min="0" max="1000" value="100">
      <div style="font:var(--font-label-sm);color:var(--on-surface-variant);margin-top:4px;">Students below this total see a warning on their dashboard.</div>
    </div>
  `;
  showModal('Add Course', content, [
    { id: 'save', label: 'Add Course', class: 'btn-primary', handler: async () => {
      const name = document.getElementById('new-course-name')?.value?.trim();
      const description = document.getElementById('new-course-desc')?.value?.trim();
      const threshold = parseInt(document.getElementById('new-course-threshold')?.value);
      if (!name) { showToast('Please enter a course name', 'error'); return; }
      const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      if (!id) { showToast('Invalid course name', 'error'); return; }
      const res = await saveCourse({ id, name, description: description || name, threshold: Number.isFinite(threshold) ? threshold : 100 });
      if (res?.success) {
        showToast(`${name} added!`, 'success');
        renderAdminDashboard();
      } else {
        showToast('Could not add course', 'error');
      }
    }}
  ]);
}

function showEditCourseModal(course) {
  const content = `
    <div class="input-group" style="margin-bottom: 16px;">
      <label>Course Name</label>
      <input type="text" id="edit-course-name" class="input-field" value="${escapeHtml(course.name)}" maxlength="80">
    </div>
    <div class="input-group" style="margin-bottom: 16px;">
      <label>Description</label>
      <input type="text" id="edit-course-desc" class="input-field" value="${escapeHtml(course.description || '')}" maxlength="200">
    </div>
    <div class="input-group" style="margin-bottom: 16px;">
      <label>Threshold Points</label>
      <input type="number" id="edit-course-threshold" class="input-field" min="0" max="1000" value="${Number(course.threshold) || 0}">
      <div style="font:var(--font-label-sm);color:var(--on-surface-variant);margin-top:4px;">Students below this total see a warning on their dashboard.</div>
    </div>
  `;
  showModal('Edit Course', content, [
    { id: 'save', label: 'Save', class: 'btn-primary', handler: async () => {
      const name = document.getElementById('edit-course-name')?.value?.trim();
      const description = document.getElementById('edit-course-desc')?.value?.trim();
      const threshold = parseInt(document.getElementById('edit-course-threshold')?.value);
      if (!name) { showToast('Please enter a course name', 'error'); return; }
      const res = await saveCourse({ id: course.id, name, description: description || name, threshold: Number.isFinite(threshold) ? threshold : (course.threshold || 100) });
      if (res?.success) {
        showToast('Course updated', 'success');
        renderAdminDashboard();
      } else {
        showToast('Could not update course', 'error');
      }
    }}
  ]);
}

function showAddSubjectModal(courseId) {
  const content = `
    <div class="input-group" style="margin-bottom: 16px;">
      <label>Subject Name</label>
      <input type="text" id="new-sub-name" class="input-field" placeholder="e.g., Digital Electronics" maxlength="80">
    </div>
    <div class="input-group" style="margin-bottom: 16px;">
      <label>Color</label>
      <input type="color" id="new-sub-color" value="#818cf8" style="width: 60px; height: 36px; border: none; cursor: pointer; border-radius: 6px;">
    </div>
    <p style="font: var(--font-body-sm); color: var(--on-surface-variant);">
      The subject starts with the default activity set. You can tweak it immediately after creation.
    </p>
  `;
  showModal('Add Subject', content, [
    { id: 'save', label: 'Add Subject', class: 'btn-primary', handler: async () => {
      const name = document.getElementById('new-sub-name')?.value?.trim();
      const color = document.getElementById('new-sub-color')?.value || '#818cf8';
      if (!name) { showToast('Please enter a subject name', 'error'); return; }
      // Seed from this course's default activity template if the admin set one,
      // otherwise fall back to the global default set.
      const course = courses.find(c => c.id === courseId);
      const template = (course?.defaultActivities?.length ? course.defaultActivities : getDefaultActivities());
      const res = await saveCourseSubjectTemplate({
        name, color, courseId,
        activities: template.map(({ id, label, max }) => ({ id, label, max })),
      });
      if (res?.success) {
        expandedCourseIds.add(courseId);
        if (res.id) expandedSubjectIds.add(res.id);
        showToast(`${name} added!`, 'success');
        renderAdminDashboard();
      } else {
        showToast(res?.error || 'Could not add subject', 'error');
      }
    }}
  ]);
}

function showEditSubjectModal(subject) {
  const content = `
    <div class="input-group" style="margin-bottom: 16px;">
      <label>Subject Name</label>
      <input type="text" id="edit-sub-name" class="input-field" value="${escapeHtml(subject.name)}" maxlength="80">
    </div>
    <div class="input-group" style="margin-bottom: 16px;">
      <label>Color</label>
      <input type="color" id="edit-sub-color" value="${escapeHtml(subject.color || '#818cf8')}" style="width: 60px; height: 36px; border: none; cursor: pointer; border-radius: 6px;">
    </div>
    <p style="font: var(--font-body-sm); color: var(--on-surface-variant);">
      Edit activities inline inside the subject row.
    </p>
  `;
  showModal('Edit Subject', content, [
    { id: 'save', label: 'Save', class: 'btn-primary', handler: async () => {
      const name = document.getElementById('edit-sub-name')?.value?.trim();
      const color = document.getElementById('edit-sub-color')?.value || '#818cf8';
      if (!name) { showToast('Please enter a subject name', 'error'); return; }
      const res = await saveCourseSubjectTemplate({
        id: subject.id,
        name,
        color,
        courseId: subject.courseId,
        activities: (subject.activities || []).map(({ id, label, max }) => ({ id, label, max })),
      });
      if (res?.success) {
        showToast('Subject updated', 'success');
        renderAdminDashboard();
      } else {
        showToast('Could not update subject', 'error');
      }
    }}
  ]);
}

function showAddActivityModal(subjectId) {
  const content = `
    <div class="input-group" style="margin-bottom: 16px;">
      <label>Activity Label</label>
      <input type="text" id="new-act-label" class="input-field" placeholder="e.g., Lecture" maxlength="60">
    </div>
    <div class="input-group" style="margin-bottom: 16px;">
      <label>Max Points</label>
      <input type="number" id="new-act-max" class="input-field" value="10" min="1" max="100">
    </div>
  `;
  showModal('Add Activity', content, [
    { id: 'save', label: 'Add Activity', class: 'btn-primary', handler: async () => {
      const label = document.getElementById('new-act-label')?.value?.trim();
      const max = parseInt(document.getElementById('new-act-max')?.value);
      if (!label) { showToast('Please enter an activity label', 'error'); return; }
      if (!Number.isFinite(max) || max < 1 || max > 100) {
        showToast('Max must be between 1 and 100', 'error');
        return;
      }
      const subj = allSubjects.find(s => s.id === subjectId);
      if (!subj) { showToast('Subject not found', 'error'); return; }
      const newId = label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || ('act-' + Date.now());
      const activities = [
        ...(subj.activities || []).map(({ id, label, max }) => ({ id, label, max })),
        { id: newId, label, max },
      ];
      const res = await saveCourseSubjectTemplate({
        id: subj.id, name: subj.name, color: subj.color, courseId: subj.courseId,
        activities,
      });
      if (res?.success) {
        expandedSubjectIds.add(subjectId);
        showToast(`${label} added!`, 'success');
        renderAdminDashboard();
      } else {
        showToast('Could not add activity', 'error');
      }
    }}
  ]);
}

