// Global Dashboard - Cross-course leaderboard (Faculty & Admin only)
import { renderSidebar, initSidebarEvents } from '../components/sidebar.js';
import { getGlobalRankings, getCourses } from '../utils/db.js';
import { isFaculty, isAdmin, getRoleHome } from '../utils/auth.js';
import { getInitials, escapeHtml } from '../utils/ui.js';
import { router } from '../router.js';

let allRankings = [];
let courses = [];
let currentCourseFilter = '';
let currentPage = 1;
let pageSize = 10;

export async function renderGlobalDashboard() {
  if (!isFaculty() && !isAdmin()) { router.navigate(getRoleHome()); return; }
  const app = document.getElementById('app');
  // Parallel fetches
  [allRankings, courses] = await Promise.all([getGlobalRankings(), getCourses()]);
  currentPage = 1;
  currentCourseFilter = '';

  app.innerHTML = `<div class="app-layout">
    ${renderSidebar('global-dashboard')}
    <main class="main-content">
      <div class="page-header">
        <div>
          <h1 class="page-title">Global Rankings</h1>
          <p class="page-subtitle">Top students across all courses</p>
        </div>
      </div>

      <div id="global-stats">${renderStats(allRankings)}</div>

      <div class="table-controls">
        <div class="sort-controls">
          <label>Course:</label>
          <select id="course-filter" class="input-field" style="width:160px;">
            <option value="">All Courses</option>
            ${courses.map(c => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`).join('')}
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

      <div class="card" style="overflow-x:auto;">
        <table class="data-table">
          <thead>
            <tr>
              <th>Rank</th>
              <th>Student</th>
              <th>Course</th>
              <th>Total Points</th>
              <th>Progress</th>
              <th>Streak</th>
            </tr>
          </thead>
          <tbody id="global-tbody"></tbody>
        </table>
      </div>
    </main>
  </div>`;

  initSidebarEvents();
  renderTable();
  initEvents();
}

function renderStats(list) {
  const total = list.length;
  const totalCourses = courses.length;
  const highest = list.length > 0 ? list[0].totalPoints : 0;
  const avg = total > 0 ? Math.round(list.reduce((s, r) => s + r.totalPoints, 0) / total) : 0;

  return `<div class="stat-cards" style="margin-bottom:var(--space-xl);">
    <div class="stat-card"><div class="stat-card-icon">\uD83D\uDC65</div><div class="stat-card-value">${total}</div><div class="stat-card-label">Total Students</div></div>
    <div class="stat-card"><div class="stat-card-icon">\uD83D\uDCDA</div><div class="stat-card-value">${totalCourses}</div><div class="stat-card-label">Courses</div></div>
    <div class="stat-card"><div class="stat-card-icon">\uD83C\uDFC6</div><div class="stat-card-value">${highest}</div><div class="stat-card-label">Highest Score</div></div>
    <div class="stat-card"><div class="stat-card-icon">\uD83D\uDCCA</div><div class="stat-card-value">${avg}</div><div class="stat-card-label">Average Score</div></div>
  </div>`;
}

function getFilteredRankings() {
  if (!currentCourseFilter) return [...allRankings];
  return allRankings.filter(s => s.courseId === currentCourseFilter);
}

function renderTable() {
  const filtered = getFilteredRankings();
  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  if (currentPage > totalPages) currentPage = totalPages;
  const start = (currentPage - 1) * pageSize;
  const paged = filtered.slice(start, start + pageSize);

  const tbody = document.getElementById('global-tbody');
  if (tbody) {
    tbody.innerHTML = paged.map((s, i) => {
      const rank = start + i + 1;
      const progress = Number(s.progress) || 0;
      return `<tr>
        <td>${rank <= 3 ? `<div class="rank-badge rank-${rank}">${rank}</div>` : `<span style="padding-left:8px">${rank}</span>`}</td>
        <td>
          <div style="display:flex;align-items:center;gap:10px">
            <div class="sidebar-avatar" style="width:32px;height:32px;font-size:.65rem">${escapeHtml(getInitials(s.name || ''))}</div>
            <div><div style="font-weight:500">${escapeHtml(s.name)}</div><div style="font:var(--font-label-sm);color:var(--on-surface-variant)">${escapeHtml(s.rollNo)}</div></div>
          </div>
        </td>
        <td><span class="badge">${escapeHtml(s.course)}</span></td>
        <td style="font-weight:600;color:var(--primary)">${Number(s.totalPoints) || 0}</td>
        <td>
          <div style="display:flex;align-items:center;gap:8px">
            <div class="progress-bar-wrapper" style="width:80px">
              <div class="progress-bar-fill ${progress >= 60 ? 'success' : progress >= 30 ? 'warning' : 'danger'}" style="width:${progress}%"></div>
            </div>
            <span>${progress}%</span>
          </div>
        </td>
        <td>\uD83D\uDD25 ${Number(s.streak) || 0}</td>
      </tr>`;
    }).join('');
  }

  // Update stats
  const statsArea = document.getElementById('global-stats');
  if (statsArea) statsArea.innerHTML = renderStats(filtered);

  // Page info
  const pageInfo = document.getElementById('page-info');
  if (pageInfo) pageInfo.textContent = filtered.length > 0 ? `${start + 1}-${Math.min(start + pageSize, filtered.length)} of ${filtered.length}` : '0';

  const prevBtn = document.getElementById('prev-page-btn');
  const nextBtn = document.getElementById('next-page-btn');
  if (prevBtn) prevBtn.disabled = currentPage <= 1;
  if (nextBtn) nextBtn.disabled = currentPage >= totalPages;
}

function initEvents() {
  document.getElementById('course-filter')?.addEventListener('change', (e) => {
    currentCourseFilter = e.target.value;
    currentPage = 1;
    renderTable();
  });

  document.getElementById('page-size-select')?.addEventListener('change', (e) => {
    pageSize = parseInt(e.target.value);
    currentPage = 1;
    renderTable();
  });

  document.getElementById('prev-page-btn')?.addEventListener('click', () => {
    if (currentPage > 1) { currentPage--; renderTable(); }
  });

  document.getElementById('next-page-btn')?.addEventListener('click', () => {
    const filtered = getFilteredRankings();
    const totalPages = Math.ceil(filtered.length / pageSize);
    if (currentPage < totalPages) { currentPage++; renderTable(); }
  });
}
