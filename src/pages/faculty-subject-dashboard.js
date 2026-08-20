// Faculty Subject-Wise Dashboard page
import { renderSidebar, initSidebarEvents } from '../components/sidebar.js';
import { getStudentSubjectRankings, getSubjectById, getSubjectActivities, getSubjectMaxPoints } from '../utils/db.js';
import { isAdmin, getRoleHome } from '../utils/auth.js';
import { getInitials, escapeHtml, showToast } from '../utils/ui.js';
import { shareToppers, toTopperRows } from '../utils/share.js';
import { router } from '../router.js';

let currentSort = 'total-desc';
let currentPage = 1;
let pageSize = 10;
let searchQuery = '';

export async function renderFacultySubjectDashboard(params) {
  if (!isAdmin()) { router.navigate(getRoleHome()); return; }
  const subjectId = params?.subjectId;
  const [subject, ranked] = await Promise.all([
    getSubjectById(subjectId),
    getStudentSubjectRankings(subjectId),
  ]);

  if (!subject) {
    document.getElementById('app').innerHTML = `<div class="app-layout">${renderSidebar('faculty-dashboard')}<main class="main-content"><h2>Subject not found</h2><a href="#/admin">&larr; Back to Dashboard</a></main></div>`;
    initSidebarEvents();
    return;
  }

  const activities = getSubjectActivities(subject);
  const activityIds = activities.map(a => a.id);
  const subjectMax = getSubjectMaxPoints(subject);
  currentPage = 1;
  currentSort = 'total-desc';
  searchQuery = '';

  const totalStudents = ranked.length;
  const avgPts = totalStudents > 0 ? Math.round(ranked.reduce((s, r) => s + r.subjectTotal, 0) / totalStudents) : 0;
  const maxStudents = ranked.filter(r => r.subjectTotal === subjectMax).length;
  const atRisk = ranked.filter(r => r.subjectTotal < Math.max(1, Math.round(subjectMax * 0.25))).length;

  const app = document.getElementById('app');
  app.innerHTML = `<div class="app-layout">
    ${renderSidebar('faculty-dashboard')}
    <main class="main-content">
      <div style="margin-bottom:var(--space-lg)">
        <a href="#/admin" style="font:var(--font-label-lg);color:var(--on-surface-variant);display:inline-flex;align-items:center;gap:6px">&larr; Back to Dashboard</a>
      </div>

      <div class="page-header">
        <div style="display:flex;align-items:center;gap:var(--space-md);">
          <div class="color-dot" style="background:${escapeHtml(subject.color)};width:16px;height:16px;"></div>
          <div>
            <h1 class="page-title">${escapeHtml(subject.name)}</h1>
            <p class="page-subtitle">Subject-wise student progress</p>
          </div>
        </div>
        <button class="btn btn-secondary btn-sm" id="share-subject-toppers-btn">🏆 Share toppers</button>
      </div>

      <div class="stat-cards" style="margin-bottom:var(--space-xl);">
        <div class="stat-card"><div class="stat-card-icon">\uD83D\uDC65</div><div class="stat-card-value">${totalStudents}</div><div class="stat-card-label">Students</div></div>
        <div class="stat-card"><div class="stat-card-icon">\uD83D\uDCCA</div><div class="stat-card-value">${avgPts}/${subjectMax}</div><div class="stat-card-label">Avg Points</div></div>
        <div class="stat-card"><div class="stat-card-icon">\u2B50</div><div class="stat-card-value">${maxStudents}</div><div class="stat-card-label">At Max Score</div></div>
        <div class="stat-card"><div class="stat-card-icon">\u26A0\uFE0F</div><div class="stat-card-value" style="color:var(--danger)">${atRisk}</div><div class="stat-card-label">At Risk</div></div>
      </div>

      <div class="table-controls">
        <div class="sort-controls">
          <input type="text" id="student-search" class="input-field" placeholder="Search by name or roll no…" style="width:220px;">
          <label>Sort by:</label>
          <select id="sort-select" class="input-field" style="width:200px;">
            <option value="total-desc">Total Points (High-Low)</option>
            <option value="total-asc">Total Points (Low-High)</option>
            <option value="name">Name (A-Z)</option>
            ${activities.map(a => `<option value="${escapeHtml(a.id)}-desc">${escapeHtml(a.label)} (High-Low)</option>`).join('')}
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
              <th>S.No</th>
              <th>Student</th>
              ${activities.map(a => `<th>${escapeHtml(a.label)}</th>`).join('')}
              <th>Total</th>
            </tr>
          </thead>
          <tbody id="subject-stb"></tbody>
        </table>
      </div>
    </main>
  </div>`;

  initSidebarEvents();

  function sortRanked(sortKey) {
    let list = [...ranked];
    // Apply search filter
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      list = list.filter(s =>
        (s.name || '').toLowerCase().includes(q) ||
        (s.rollNo || '').toLowerCase().includes(q)
      );
    }
    if (sortKey === 'total-desc') return list.sort((a, b) => b.subjectTotal - a.subjectTotal);
    if (sortKey === 'total-asc') return list.sort((a, b) => a.subjectTotal - b.subjectTotal);
    if (sortKey === 'name') return list.sort((a, b) => a.name.localeCompare(b.name));
    // Activity-specific sort
    const actKey = sortKey.replace('-desc', '');
    if (activityIds.includes(actKey)) {
      return list.sort((a, b) => (b.activityPoints?.[actKey] || 0) - (a.activityPoints?.[actKey] || 0));
    }
    return list;
  }

  function renderTable() {
    const sorted = sortRanked(currentSort);
    const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
    if (currentPage > totalPages) currentPage = totalPages;
    const start = (currentPage - 1) * pageSize;
    const paged = sorted.slice(start, start + pageSize);

    const tbody = document.getElementById('subject-stb');
    if (tbody) {
      tbody.innerHTML = paged.length === 0
        ? `<tr><td colspan="${activities.length + 3}" style="text-align:center;color:var(--on-surface-variant);padding:var(--space-xl);">No students found</td></tr>`
        : paged.map((s, i) => {
        const sno = start + i + 1;
        return `<tr data-sid="${escapeHtml(s.id)}" class="srow" style="cursor:pointer">
          <td style="font:var(--font-label-md);color:var(--on-surface-variant);">${sno}</td>
          <td>
            <div style="display:flex;align-items:center;gap:10px">
              <div class="sidebar-avatar" style="width:32px;height:32px;font-size:.65rem">${escapeHtml(getInitials(s.name || ''))}</div>
              <div><div style="font-weight:500">${escapeHtml(s.name)}</div><div style="font:var(--font-label-sm);color:var(--on-surface-variant)">${escapeHtml(s.rollNo)}</div></div>
            </div>
          </td>
          ${activities.map(a => `<td>${Number(s.activityPoints?.[a.id]) || 0}/${Number(a.max) || 0}</td>`).join('')}
          <td style="font-weight:600;color:var(--primary)">${Number(s.subjectTotal) || 0}/${subjectMax}</td>
        </tr>`;
      }).join('');
    }

    const pageInfo = document.getElementById('page-info');
    if (pageInfo) pageInfo.textContent = sorted.length > 0 ? `${start + 1}-${Math.min(start + pageSize, sorted.length)} of ${sorted.length}` : '0';

    const prevBtn = document.getElementById('prev-page-btn');
    const nextBtn = document.getElementById('next-page-btn');
    if (prevBtn) prevBtn.disabled = currentPage <= 1;
    if (nextBtn) nextBtn.disabled = currentPage >= totalPages;

    // Bind row clicks
    document.querySelectorAll('.srow').forEach(r => r.addEventListener('click', () => router.navigate(`/admin/student/${r.dataset.sid}`)));
  }

  renderTable();

  // Share the top ten for this subject as an image.
  document.getElementById('share-subject-toppers-btn')?.addEventListener('click', () => {
    const top = [...ranked].sort((a, b) => (Number(b.subjectTotal) || 0) - (Number(a.subjectTotal) || 0)).slice(0, 10);
    if (top.length === 0) { showToast('No student data for this subject yet', 'info'); return; }
    shareToppers({
      title: 'Subject Toppers',
      subtitle: subject.name,
      toppers: toTopperRows(top, { pointsKey: 'subjectTotal' })
        .map(r => ({ ...r, max: subjectMax, progress: subjectMax > 0 ? Math.round((r.points / subjectMax) * 100) : 0 })),
      footnote: `Top ${top.length} of ${ranked.length} students`,
    });
  });

  document.getElementById('sort-select')?.addEventListener('change', (e) => {
    currentSort = e.target.value;
    currentPage = 1;
    renderTable();
  });

  // Search
  let searchTimer = null;
  document.getElementById('student-search')?.addEventListener('input', (e) => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      searchQuery = e.target.value.trim();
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
    const totalPages = Math.ceil(sortRanked(currentSort).length / pageSize);
    if (currentPage < totalPages) { currentPage++; renderTable(); }
  });
}
