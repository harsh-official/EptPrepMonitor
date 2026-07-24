// Global Dashboard — Course rankings + Subject-Wise rankings (Admin only)
import { renderSidebar, initSidebarEvents } from '../components/sidebar.js';
import {
  getGlobalRankings, getCourses,
  getAllCourseSubjectTemplates,
  getStudentSubjectRankings,
  getSubjectActivities, getSubjectMaxPoints,
} from '../utils/db.js';
import { isAdmin, getRoleHome } from '../utils/auth.js';
import { getInitials, escapeHtml } from '../utils/ui.js';
import { router } from '../router.js';

let allRankings = [];
let courses = [];
let allSubjects = [];           // flat list of CourseSubject templates across all courses
let currentCourseFilter = '';
let currentPage = 1;
let pageSize = 10;
let rankingSearch = '';

// Subject section state
let selectedSubjectId = '';
let subjectRanked = [];          // rankings for the selected subject
let subjectPage = 1;
let subjectPageSize = 20;

export async function renderGlobalDashboard() {
  if (!isAdmin()) { router.navigate(getRoleHome()); return; }
  const app = document.getElementById('app');

  try {
    [allRankings, courses, allSubjects] = await Promise.all([
      getGlobalRankings(), getCourses(), getAllCourseSubjectTemplates()
    ]);
  } catch (err) {
    console.error('Global dashboard load error:', err);
    app.innerHTML = `<div class="app-layout">${renderSidebar('global-dashboard')}<main class="main-content"><div class="page-header"><h1 class="page-title">Global Rankings</h1></div><div class="card" style="padding:var(--space-xl);text-align:center;color:var(--danger);">Failed to load rankings data. Please refresh the page.</div></main></div>`;
    initSidebarEvents();
    return;
  }

  if (!selectedSubjectId && allSubjects.length > 0) selectedSubjectId = allSubjects[0].id;

  currentPage = 1;
  currentCourseFilter = '';
  rankingSearch = '';
  subjectPage = 1;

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

      <!-- Course Rankings -->
      <div class="admin-section">
        <div class="admin-section-header">
          <h3 class="admin-section-title">Course Rankings</h3>
        </div>

        <div class="table-controls">
          <div class="sort-controls">
            <label>Course:</label>
            <select id="course-filter" class="input-field" style="width:160px;">
              <option value="">All Courses</option>
              ${courses.map(c => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`).join('')}
            </select>
            <input type="text" id="ranking-search" class="input-field" placeholder="Search by name, phone, or email…" style="width:220px;">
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
                <th>S.No</th>
                <th>Student</th>
                <th>Course</th>
                <th>Phone</th>
                <th>Email</th>
                <th>Total Points</th>
                <th>Progress</th>
              </tr>
            </thead>
            <tbody id="global-tbody"></tbody>
          </table>
        </div>
      </div>

      <!-- Subject-Wise Rankings -->
      <div class="admin-section">
        <div class="admin-section-header">
          <h3 class="admin-section-title">Subject-Wise Rankings</h3>
        </div>

        ${allSubjects.length === 0 ? `
          <div class="card" style="padding:var(--space-xl);text-align:center;color:var(--on-surface-variant);">
            No subjects yet. Create a course and add subjects to see rankings.
          </div>
        ` : `
          <div class="table-controls">
            <div class="sort-controls">
              <label>Subject:</label>
              <select id="subject-filter" class="input-field" style="min-width:240px;">
                ${courses.map(c => {
                  const subs = allSubjects.filter(s => s.courseId === c.id);
                  if (subs.length === 0) return '';
                  return `<optgroup label="${escapeHtml(c.name)}">
                    ${subs.map(s => `<option value="${escapeHtml(s.id)}" ${s.id === selectedSubjectId ? 'selected' : ''}>${escapeHtml(s.name)}</option>`).join('')}
                  </optgroup>`;
                }).join('')}
              </select>
            </div>
            <div class="pagination-controls">
              <label>Show:</label>
              <select id="subject-page-size" class="input-field" style="width:70px;">
                <option value="20" selected>20</option>
                <option value="50">50</option>
                <option value="100">100</option>
              </select>
              <span class="page-info" id="subject-page-info"></span>
              <button class="btn btn-secondary btn-sm" id="subject-prev-btn">&larr;</button>
              <button class="btn btn-secondary btn-sm" id="subject-next-btn">&rarr;</button>
            </div>
          </div>

          <div id="subject-rankings-area" class="card" style="overflow-x:auto;padding:var(--space-md);">
            <div style="text-align:center;color:var(--on-surface-variant);padding:var(--space-md);">Loading…</div>
          </div>
        `}
      </div>
    </main>
  </div>`;

  initSidebarEvents();
  renderTable();
  if (allSubjects.length > 0) await renderSubjectRankings();
  initEvents();
}

function renderStats(list) {
  const total = list.length;
  const totalCourses = courses.length;
  const highest = list.length > 0 ? list[0].totalPoints : 0;
  const avg = total > 0 ? Math.round(list.reduce((s, r) => s + r.totalPoints, 0) / total) : 0;

  return `<div class="stat-cards" style="margin-bottom:var(--space-xl);">
    <div class="stat-card"><div class="stat-card-icon">👥</div><div class="stat-card-value">${total}</div><div class="stat-card-label">Total Students</div></div>
    <div class="stat-card"><div class="stat-card-icon">📚</div><div class="stat-card-value">${totalCourses}</div><div class="stat-card-label">Courses</div></div>
    <div class="stat-card"><div class="stat-card-icon">🏆</div><div class="stat-card-value">${highest}</div><div class="stat-card-label">Highest Score</div></div>
    <div class="stat-card"><div class="stat-card-icon">📊</div><div class="stat-card-value">${avg}</div><div class="stat-card-label">Average Score</div></div>
  </div>`;
}

function getFilteredRankings() {
  let list = allRankings;
  if (currentCourseFilter) list = list.filter(s => s.courseId === currentCourseFilter);
  if (rankingSearch) {
    const q = rankingSearch.toLowerCase();
    list = list.filter(s =>
      (s.name || '').toLowerCase().includes(q) ||
      (s.phone || '').toLowerCase().includes(q) ||
      (s.email || '').toLowerCase().includes(q) ||
      (s.course || '').toLowerCase().includes(q)
    );
  }
  return list;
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
        <td style="font:var(--font-label-md);color:var(--on-surface-variant);">${rank}</td>
        <td>
          <div style="display:flex;align-items:center;gap:10px">
            <div class="sidebar-avatar" style="width:32px;height:32px;font-size:.65rem">${escapeHtml(getInitials(s.name || ''))}</div>
            <div><div style="font-weight:500">${escapeHtml(s.name)}</div></div>
          </div>
        </td>
        <td><span class="badge">${escapeHtml(s.course)}</span></td>
        <td style="white-space:nowrap">${escapeHtml(s.phone || '—')}</td>
        <td style="white-space:nowrap">${escapeHtml(s.email || '—')}</td>
        <td style="font-weight:600;color:var(--primary)">${Number(s.totalPoints) || 0}</td>
        <td>
          <div style="display:flex;align-items:center;gap:8px">
            <div class="progress-bar-wrapper" style="width:80px">
              <div class="progress-bar-fill ${progress >= 60 ? 'success' : progress >= 30 ? 'warning' : 'danger'}" style="width:${progress}%"></div>
            </div>
            <span>${progress}%</span>
          </div>
        </td>
      </tr>`;
    }).join('');
  }

  const statsArea = document.getElementById('global-stats');
  if (statsArea) statsArea.innerHTML = renderStats(filtered);

  const pageInfo = document.getElementById('page-info');
  if (pageInfo) pageInfo.textContent = filtered.length > 0 ? `${start + 1}-${Math.min(start + pageSize, filtered.length)} of ${filtered.length}` : '0';

  const prevBtn = document.getElementById('prev-page-btn');
  const nextBtn = document.getElementById('next-page-btn');
  if (prevBtn) prevBtn.disabled = currentPage <= 1;
  if (nextBtn) nextBtn.disabled = currentPage >= totalPages;
}

async function renderSubjectRankings() {
  const area = document.getElementById('subject-rankings-area');
  if (!area) return;
  if (!selectedSubjectId) {
    area.innerHTML = '<div style="text-align:center;color:var(--on-surface-variant);padding:var(--space-md);">Pick a subject.</div>';
    return;
  }
  area.innerHTML = '<div style="text-align:center;color:var(--on-surface-variant);padding:var(--space-md);">Loading…</div>';

  const subject = allSubjects.find(s => s.id === selectedSubjectId);
  subjectRanked = await getStudentSubjectRankings(selectedSubjectId);
  const activities = getSubjectActivities(subject);
  const subjectMax = getSubjectMaxPoints(subject);
  const sorted = [...subjectRanked].sort((a, b) => (Number(b.subjectTotal) || 0) - (Number(a.subjectTotal) || 0));

  if (sorted.length === 0) {
    area.innerHTML = `<div style="text-align:center;color:var(--on-surface-variant);padding:var(--space-md);">No student data for this subject yet.</div>`;
    return;
  }

  // Store sorted for pagination
  subjectRanked = sorted;
  subjectPage = 1;
  renderSubjectTable(activities, subjectMax);
}

function renderSubjectTable(activities, subjectMax) {
  const area = document.getElementById('subject-rankings-area');
  if (!area) return;
  const sorted = subjectRanked;
  const totalPages = Math.max(1, Math.ceil(sorted.length / subjectPageSize));
  if (subjectPage > totalPages) subjectPage = totalPages;
  const start = (subjectPage - 1) * subjectPageSize;
  const paged = sorted.slice(start, start + subjectPageSize);

  area.innerHTML = `
    <table class="data-table">
      <thead>
        <tr>
          <th>S.No</th>
          <th>Student</th>
          ${activities.map(a => `<th>${escapeHtml(a.label)}</th>`).join('')}
          <th>Total</th>
        </tr>
      </thead>
      <tbody>
        ${paged.map((s, i) => {
          const sno = start + i + 1;
          return `<tr>
            <td style="font:var(--font-label-md);color:var(--on-surface-variant);">${sno}</td>
            <td>
              <div style="display:flex;align-items:center;gap:10px">
                <div class="sidebar-avatar" style="width:32px;height:32px;font-size:.65rem">${escapeHtml(getInitials(s.name || ''))}</div>
                <div><div style="font-weight:500">${escapeHtml(s.name)}</div>${s.phone ? `<div style="font:var(--font-label-sm);color:var(--on-surface-variant)">${escapeHtml(s.phone)}</div>` : ''}</div>
              </div>
            </td>
            ${activities.map(a => `<td>${Number(s.activityPoints?.[a.id]) || 0}/${Number(a.max) || 0}</td>`).join('')}
            <td style="font-weight:600;color:var(--primary)">${Number(s.subjectTotal) || 0}/${subjectMax}</td>
          </tr>`;
        }).join('')}
      </tbody>
    </table>
  `;

  // Update pagination controls
  const pageInfo = document.getElementById('subject-page-info');
  if (pageInfo) pageInfo.textContent = sorted.length > 0 ? `${start + 1}-${Math.min(start + subjectPageSize, sorted.length)} of ${sorted.length}` : '0';
  const prevBtn = document.getElementById('subject-prev-btn');
  const nextBtn = document.getElementById('subject-next-btn');
  if (prevBtn) prevBtn.disabled = subjectPage <= 1;
  if (nextBtn) nextBtn.disabled = subjectPage >= totalPages;
}

function initEvents() {
  document.getElementById('course-filter')?.addEventListener('change', (e) => {
    currentCourseFilter = e.target.value;
    currentPage = 1;
    renderTable();
  });

  // Search
  let searchTimer = null;
  document.getElementById('ranking-search')?.addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      rankingSearch = e.target.value.trim();
      currentPage = 1;
      renderTable();
    }, 250);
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

  document.getElementById('subject-filter')?.addEventListener('change', async (e) => {
    selectedSubjectId = e.target.value;
    await renderSubjectRankings();
  });

  // Subject rankings pagination — dynamically look up current subject
  // to avoid stale closure when user switches subjects via dropdown.
  function getSubjectMeta() {
    const subject = allSubjects.find(s => s.id === selectedSubjectId);
    return {
      activities: subject ? getSubjectActivities(subject) : [],
      subjectMax: subject ? getSubjectMaxPoints(subject) : 0,
    };
  }

  document.getElementById('subject-page-size')?.addEventListener('change', (e) => {
    subjectPageSize = parseInt(e.target.value);
    subjectPage = 1;
    const { activities, subjectMax } = getSubjectMeta();
    renderSubjectTable(activities, subjectMax);
  });

  document.getElementById('subject-prev-btn')?.addEventListener('click', () => {
    if (subjectPage > 1) {
      subjectPage--;
      const { activities, subjectMax } = getSubjectMeta();
      renderSubjectTable(activities, subjectMax);
    }
  });

  document.getElementById('subject-next-btn')?.addEventListener('click', () => {
    const totalPages = Math.ceil(subjectRanked.length / subjectPageSize);
    if (subjectPage < totalPages) {
      subjectPage++;
      const { activities, subjectMax } = getSubjectMeta();
      renderSubjectTable(activities, subjectMax);
    }
  });
}
