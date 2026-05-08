// Faculty Dashboard page
import { renderSidebar, initSidebarEvents } from '../components/sidebar.js';
import { getAllStudents, getCourses, getSubjectsByCourse, getThreshold, getPendingEnrollments, approveEnrollment, rejectEnrollment } from '../utils/db.js';
import { getCurrentUserData, isFaculty, isAdmin, getRoleHome } from '../utils/auth.js';
import { debounce, getInitials, showToast, escapeHtml } from '../utils/ui.js';
import { router } from '../router.js';

let students = [];
let filteredStudents = [];
let courses = [];
let currentSort = 'progress-desc';
let currentPage = 1;
let pageSize = 10;
let currentCourse = '';

export async function renderFacultyDashboard() {
  if (!isFaculty() && !isAdmin()) { router.navigate(getRoleHome()); return; }
  const app = document.getElementById('app');
  // Parallel — these calls don't depend on each other
  [students, courses] = await Promise.all([getAllStudents(), getCourses()]);
  filteredStudents = [...students];
  currentPage = 1;

  app.innerHTML = `<div class="app-layout">
    ${renderSidebar('faculty-dashboard')}
    <main class="main-content">
      <div class="page-header"><h1 class="page-title">Faculty Dashboard</h1></div>

      <div class="search-bar" style="margin-bottom:var(--space-lg)">
        <span class="search-bar-icon">\uD83D\uDD0D</span>
        <input type="text" id="student-search" placeholder="Search by name, roll no, or enrollment...">
      </div>

      <div id="stats-area">${renderStatsCards(filteredStudents)}</div>

      <!-- Pending Enrollments -->
      <div id="pending-enrollments-area"></div>

      <!-- Subject chips -->
      <div id="subject-chips-area"></div>

      <div class="two-columns" style="grid-template-columns:1fr 300px">
        <div>
          <!-- Controls -->
          <div class="table-controls">
            <div class="sort-controls">
              <label>Course:</label>
              <select id="course-filter" class="input-field" style="width:150px;">
                <option value="">All Courses</option>
                ${courses.map(c => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`).join('')}
              </select>
              <label>Sort by:</label>
              <select id="sort-select" class="input-field" style="width:180px;">
                <option value="progress-desc">Progress (High-Low)</option>
                <option value="progress-asc">Progress (Low-High)</option>
                <option value="lastActive">Last Active</option>
                <option value="lastLogin">Last Login</option>
                <option value="lastDataUpdated">Last Data Updated</option>
                <option value="name">Name (A-Z)</option>
              </select>
            </div>
            <div class="pagination-controls">
              <label>Show:</label>
              <select id="page-size-select" class="input-field" style="width:70px;">
                <option value="10" selected>10</option>
                <option value="50">50</option>
                <option value="100">100</option>
              </select>
              <span class="page-info" id="page-info"></span>
              <button class="btn btn-secondary btn-sm" id="prev-page-btn">&larr;</button>
              <button class="btn btn-secondary btn-sm" id="next-page-btn">&rarr;</button>
            </div>
          </div>

          <div class="card" style="overflow-x:auto">
            <div class="card-header"><h3 class="card-title">Students</h3><span class="card-subtitle" id="rc"></span></div>
            <table class="data-table"><thead><tr><th>Student</th><th>Roll No</th><th>Progress</th><th>Streak</th><th>Last Active</th><th>Last Updated</th></tr></thead>
            <tbody id="stb"></tbody></table>
          </div>
        </div>

        <div class="card">
          <h3 class="card-title" style="margin-bottom:var(--space-md)">Top Performers</h3>
          <div id="top-performers"></div>
        </div>
      </div>
    </main></div>`;

  initSidebarEvents();
  applyFiltersAndRender();
  initEvents();
  renderSubjectChips();
  renderPendingEnrollments();
}

function renderStatsCards(list) {
  const total = list.length;
  const avg = total > 0 ? Math.round(list.reduce((s, st) => s + (st.progress || 0), 0) / total) : 0;
  const active = list.filter(s => {
    const la = s.lastActive || '';
    return la.includes('min') || la.includes('hr');
  }).length;
  const threshold = getThreshold();
  const belowThreshold = list.filter(s => (s.totalPoints || 0) < threshold).length;
  const aboveThreshold = list.filter(s => (s.totalPoints || 0) >= threshold).length;
  return `<div class="stat-cards" style="margin-bottom:var(--space-xl)">
    <div class="stat-card"><div class="stat-card-icon">\uD83D\uDC65</div><div class="stat-card-value">${total}</div><div class="stat-card-label">Total Students</div></div>
    <div class="stat-card"><div class="stat-card-icon">\uD83D\uDCC8</div><div class="stat-card-value">${avg}%</div><div class="stat-card-label">Avg Progress</div></div>
    <div class="stat-card"><div class="stat-card-icon">\u26A0\uFE0F</div><div class="stat-card-value" style="color:var(--danger)">${belowThreshold}</div><div class="stat-card-label">Below Threshold (${threshold})</div></div>
    <div class="stat-card"><div class="stat-card-icon">\u2705</div><div class="stat-card-value" style="color:var(--success)">${aboveThreshold}</div><div class="stat-card-label">At/Above Threshold</div></div>
  </div>`;
}

async function renderSubjectChips() {
  const courseId = currentCourse || (courses[0]?.id || 'gate-cs');
  const subjects = await getSubjectsByCourse(courseId);
  const area = document.getElementById('subject-chips-area');
  if (!area) return;
  area.innerHTML = `
    <div class="subject-chips">
      ${subjects.map(s => `
        <a href="#/faculty/subject/${encodeURIComponent(s.id)}" class="subject-chip">
          <div class="chip-dot" style="background:${escapeHtml(s.color)}"></div>
          <span>${escapeHtml(s.name)}</span>
        </a>
      `).join('')}
    </div>
  `;
}

async function renderPendingEnrollments() {
  const area = document.getElementById('pending-enrollments-area');
  if (!area) return;
  const user = getCurrentUserData();
  // Faculty sees pending enrollments for their courses; show all if no courseIds set
  const facultyCourseIds = user?.courseIds || [];
  let pending = [];
  if (facultyCourseIds.length > 0) {
    for (const cid of facultyCourseIds) {
      pending.push(...(await getPendingEnrollments(cid)));
    }
  } else {
    pending = await getPendingEnrollments();
  }
  if (pending.length === 0) { area.innerHTML = ''; return; }

  area.innerHTML = `
    <div class="card" style="margin-bottom:var(--space-lg);">
      <div class="card-header">
        <h3 class="card-title">Pending Enrollment Requests</h3>
        <span class="badge badge-warning">${pending.length} pending</span>
      </div>
      ${pending.map(e => `
        <div class="enrollment-item" style="padding:var(--space-md) var(--space-lg);border-bottom:1px solid var(--outline-variant);">
          <div style="display:flex;align-items:center;gap:10px;flex:1;">
            <div class="sidebar-avatar" style="width:32px;height:32px;font-size:.65rem">${escapeHtml(getInitials(e.studentName || ''))}</div>
            <div>
              <div style="font-weight:500;">${escapeHtml(e.studentName)}</div>
              <div style="font:var(--font-label-sm);color:var(--on-surface-variant);">${escapeHtml(e.studentEmail)} &middot; ${escapeHtml(e.courseName)}</div>
            </div>
          </div>
          <div style="display:flex;gap:var(--space-sm);">
            <button class="btn btn-primary btn-sm faculty-approve-btn" data-id="${escapeHtml(e.id)}">Approve</button>
            <button class="btn btn-ghost btn-sm faculty-reject-btn" data-id="${escapeHtml(e.id)}" style="color:var(--danger);">Reject</button>
          </div>
        </div>
      `).join('')}
    </div>
  `;

  // Bind approval buttons
  area.querySelectorAll('.faculty-approve-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      await approveEnrollment(btn.dataset.id, user?.id || 'f1');
      showToast('Enrollment approved!', 'success');
      renderPendingEnrollments();
    });
  });
  area.querySelectorAll('.faculty-reject-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      await rejectEnrollment(btn.dataset.id, user?.id || 'f1');
      showToast('Enrollment rejected', 'info');
      renderPendingEnrollments();
    });
  });
}

function sortStudents(list, sortKey) {
  const sorted = [...list];
  switch (sortKey) {
    case 'progress-desc': return sorted.sort((a, b) => b.progress - a.progress);
    case 'progress-asc': return sorted.sort((a, b) => a.progress - b.progress);
    case 'lastActive': return sorted.sort((a, b) => parseLastActive(a.lastActive) - parseLastActive(b.lastActive));
    case 'lastLogin': return sorted.sort((a, b) => new Date(b.lastLogin || 0) - new Date(a.lastLogin || 0));
    case 'lastDataUpdated': return sorted.sort((a, b) => new Date(b.lastDataUpdated || 0) - new Date(a.lastDataUpdated || 0));
    case 'name': return sorted.sort((a, b) => a.name.localeCompare(b.name));
    default: return sorted;
  }
}

function parseLastActive(str) {
  if (!str) return 99999;
  const num = parseInt(str) || 0;
  if (str.includes('min')) return num;
  if (str.includes('hr')) return num * 60;
  if (str.includes('day')) return num * 1440;
  return 99999;
}

function applyFiltersAndRender() {
  // Filter by course
  let list = currentCourse ? students.filter(s => s.courseId === currentCourse) : [...students];
  filteredStudents = list;

  // Sort
  const sorted = sortStudents(list, currentSort);

  // Paginate
  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  if (currentPage > totalPages) currentPage = totalPages;
  const start = (currentPage - 1) * pageSize;
  const paged = sorted.slice(start, start + pageSize);

  // Update table
  const stb = document.getElementById('stb');
  if (stb) stb.innerHTML = renderRows(paged);

  // Update counts
  const rc = document.getElementById('rc');
  if (rc) rc.textContent = sorted.length + ' students';

  // Update stats
  const statsArea = document.getElementById('stats-area');
  if (statsArea) statsArea.innerHTML = renderStatsCards(filteredStudents);

  // Update page info
  const pageInfo = document.getElementById('page-info');
  if (pageInfo) pageInfo.textContent = sorted.length > 0 ? `${start + 1}-${Math.min(start + pageSize, sorted.length)} of ${sorted.length}` : '0';

  // Buttons
  const prevBtn = document.getElementById('prev-page-btn');
  const nextBtn = document.getElementById('next-page-btn');
  if (prevBtn) prevBtn.disabled = currentPage <= 1;
  if (nextBtn) nextBtn.disabled = currentPage >= totalPages;

  // Top performers
  const top5 = sortStudents(filteredStudents, 'progress-desc').slice(0, 5);
  const topArea = document.getElementById('top-performers');
  if (topArea) topArea.innerHTML = top5.map((s, i) => `
    <div style="display:flex;align-items:center;gap:var(--space-md);padding:var(--space-md) 0;${i ? 'border-top:1px solid rgba(70,69,85,0.06)' : ''}">
      <div class="rank-badge ${i < 3 ? 'rank-' + (i + 1) : ''}" style="${i >= 3 ? 'background:var(--surface-container-highest);color:var(--on-surface-variant)' : ''}">${i + 1}</div>
      <div class="sidebar-avatar" style="width:32px;height:32px;font-size:.65rem">${escapeHtml(getInitials(s.name || ''))}</div>
      <div style="flex:1"><div style="font:var(--font-label-lg)">${escapeHtml(s.name)}</div></div>
      <span style="font:var(--font-label-lg);color:var(--primary)">${Number(s.progress) || 0}%</span>
    </div>
  `).join('');

  bindRows();
}

function renderRows(list) {
  const threshold = getThreshold();
  return list.map(s => {
    const below = (s.totalPoints || 0) < threshold;
    const progress = Number(s.progress) || 0;
    return `<tr data-sid="${escapeHtml(s.id)}" class="srow" style="cursor:pointer${below ? ';background:rgba(239,68,68,0.06)' : ''}">
    <td><div style="display:flex;align-items:center;gap:10px"><div class="sidebar-avatar" style="width:32px;height:32px;font-size:.65rem">${escapeHtml(getInitials(s.name || ''))}</div><div><div style="font-weight:500">${escapeHtml(s.name)}${below ? ' <span style="color:var(--danger);font:var(--font-label-sm)">&#9888; Below</span>' : ''}</div><div style="font:var(--font-label-sm);color:var(--on-surface-variant)">${escapeHtml(s.email)}</div></div></div></td>
    <td>${escapeHtml(s.rollNo)}</td>
    <td><div style="display:flex;align-items:center;gap:8px"><div class="progress-bar-wrapper" style="width:80px"><div class="progress-bar-fill ${progress >= 60 ? 'success' : progress >= 30 ? 'warning' : 'danger'}" style="width:${progress}%"></div></div><span>${progress}%</span></div></td>
    <td>\uD83D\uDD25 ${Number(s.streak) || 0}</td><td>${escapeHtml(s.lastActive)}</td><td>${s.lastDataUpdated ? new Date(s.lastDataUpdated).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '-'}</td></tr>`;
  }).join('');
}

function initEvents() {
  // Search
  document.getElementById('student-search')?.addEventListener('input', debounce(async e => {
    const q = e.target.value.trim();
    students = await getAllStudents(q);
    currentPage = 1;
    applyFiltersAndRender();
  }, 300));

  // Sort
  document.getElementById('sort-select')?.addEventListener('change', (e) => {
    currentSort = e.target.value;
    applyFiltersAndRender();
  });

  // Course filter
  document.getElementById('course-filter')?.addEventListener('change', (e) => {
    currentCourse = e.target.value;
    currentPage = 1;
    applyFiltersAndRender();
    renderSubjectChips();
  });

  // Page size
  document.getElementById('page-size-select')?.addEventListener('change', (e) => {
    pageSize = parseInt(e.target.value);
    currentPage = 1;
    applyFiltersAndRender();
  });

  // Prev / Next
  document.getElementById('prev-page-btn')?.addEventListener('click', () => {
    if (currentPage > 1) { currentPage--; applyFiltersAndRender(); }
  });
  document.getElementById('next-page-btn')?.addEventListener('click', () => {
    const totalPages = Math.ceil(filteredStudents.length / pageSize);
    if (currentPage < totalPages) { currentPage++; applyFiltersAndRender(); }
  });
}

function bindRows() {
  document.querySelectorAll('.srow').forEach(r => r.addEventListener('click', () => router.navigate(`/faculty/student/${r.dataset.sid}`)));
}
