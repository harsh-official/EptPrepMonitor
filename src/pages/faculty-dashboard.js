// Faculty Dashboard page
import { renderSidebar, initSidebarEvents } from '../components/sidebar.js';
import { getAllStudents } from '../utils/db.js';
import { debounce, getInitials } from '../utils/ui.js';
import { router } from '../router.js';

let students = [];

export async function renderFacultyDashboard() {
  const app = document.getElementById('app');
  students = await getAllStudents();
  const total = students.length;
  const avg = Math.round(students.reduce((s, st) => s + st.progress, 0) / total);
  const active = students.filter(s => s.lastActive.includes('min') || s.lastActive.includes('hr')).length;
  const atRisk = students.filter(s => s.progress < 25).length;
  const top5 = [...students].sort((a, b) => b.progress - a.progress).slice(0, 5);

  app.innerHTML = `<div class="app-layout">
    ${renderSidebar('faculty-dashboard')}
    <main class="main-content">
      <div class="page-header"><h1 class="page-title">Faculty Dashboard</h1></div>
      <div class="search-bar" style="margin-bottom:var(--space-xl)">
        <span class="search-bar-icon">🔍</span>
        <input type="text" id="student-search" placeholder="Search by name, roll no, or enrollment...">
      </div>
      <div class="stat-cards">
        <div class="stat-card"><div class="stat-card-icon">👥</div><div class="stat-card-value">${total}</div><div class="stat-card-label">Total Students</div></div>
        <div class="stat-card"><div class="stat-card-icon">📈</div><div class="stat-card-value">${avg}%</div><div class="stat-card-label">Avg Progress</div></div>
        <div class="stat-card"><div class="stat-card-icon">🟢</div><div class="stat-card-value">${active}</div><div class="stat-card-label">Active Today</div></div>
        <div class="stat-card"><div class="stat-card-icon">⚠️</div><div class="stat-card-value" style="color:var(--danger)">${atRisk}</div><div class="stat-card-label">At Risk</div></div>
      </div>
      <div class="two-columns" style="grid-template-columns:1fr 300px">
        <div class="card" style="overflow-x:auto">
          <div class="card-header"><h3 class="card-title">Students</h3><span class="card-subtitle" id="rc">${total} students</span></div>
          <table class="data-table"><thead><tr><th>Student</th><th>Roll No</th><th>Progress</th><th>Streak</th><th>Last Active</th></tr></thead>
          <tbody id="stb">${renderRows(students)}</tbody></table>
        </div>
        <div class="card">
          <h3 class="card-title" style="margin-bottom:var(--space-md)">Top Performers</h3>
          ${top5.map((s,i) => `<div style="display:flex;align-items:center;gap:var(--space-md);padding:var(--space-md) 0;${i?'border-top:1px solid rgba(70,69,85,0.06)':''}">
            <div class="rank-badge ${i<3?'rank-'+(i+1):''}" style="${i>=3?'background:var(--surface-container-highest);color:var(--on-surface-variant)':''}">${i+1}</div>
            <div class="sidebar-avatar" style="width:32px;height:32px;font-size:.65rem">${getInitials(s.name)}</div>
            <div style="flex:1"><div style="font:var(--font-label-lg)">${s.name}</div></div>
            <span style="font:var(--font-label-lg);color:var(--primary)">${s.progress}%</span>
          </div>`).join('')}
        </div>
      </div>
    </main></div>`;
  initSidebarEvents();
  initEvents();
}

function renderRows(list) {
  return list.map(s => `<tr data-sid="${s.id}" class="srow" style="cursor:pointer">
    <td><div style="display:flex;align-items:center;gap:10px"><div class="sidebar-avatar" style="width:32px;height:32px;font-size:.65rem">${getInitials(s.name)}</div><div><div style="font-weight:500">${s.name}</div><div style="font:var(--font-label-sm);color:var(--on-surface-variant)">${s.email}</div></div></div></td>
    <td>${s.rollNo}</td>
    <td><div style="display:flex;align-items:center;gap:8px"><div class="progress-bar-wrapper" style="width:80px"><div class="progress-bar-fill ${s.progress>=60?'success':s.progress>=30?'warning':'danger'}" style="width:${s.progress}%"></div></div><span>${s.progress}%</span></div></td>
    <td>🔥 ${s.streak}</td><td>${s.lastActive}</td></tr>`).join('');
}

function initEvents() {
  document.getElementById('student-search')?.addEventListener('input', debounce(async e => {
    const f = await getAllStudents(e.target.value.trim());
    document.getElementById('stb').innerHTML = renderRows(f);
    document.getElementById('rc').textContent = f.length + ' students';
    bindRows();
  }, 300));
  bindRows();
}

function bindRows() {
  document.querySelectorAll('.srow').forEach(r => r.addEventListener('click', () => router.navigate(`/faculty/student/${r.dataset.sid}`)));
}
