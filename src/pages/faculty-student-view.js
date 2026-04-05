// Faculty Student Detail View
import { renderSidebar, initSidebarEvents } from '../components/sidebar.js';
import { getStudentDetail, calculateOverallProgress, countCompletedTopics, generateWeeklyData } from '../utils/db.js';
import { getInitials, showToast } from '../utils/ui.js';
import { router } from '../router.js';

export async function renderFacultyStudentView(params) {
  const app = document.getElementById('app');
  const studentId = params?.studentId || 's1';
  const { student, subjects, plans } = await getStudentDetail(studentId);
  const progress = calculateOverallProgress(subjects);
  const { completed, total } = countCompletedTopics(subjects);
  const weekly = generateWeeklyData();
  const maxH = Math.max(...weekly.map(d => d.hours), 1);
  const name = student.name || 'Student';
  const streak = student.streak || 12;

  const subProgress = subjects.map(s => ({
    name: s.name.length > 15 ? s.name.substring(0, 15) + '…' : s.name,
    progress: s.totalHours > 0 ? Math.round((s.completedHours / s.totalHours) * 100) : 0,
    color: s.color
  }));

  const todayPlans = plans.filter(p => p.date === new Date().toISOString().split('T')[0]);

  app.innerHTML = `<div class="app-layout">
    ${renderSidebar('faculty-dashboard')}
    <main class="main-content">
      <div style="margin-bottom:var(--space-lg)">
        <a href="#/faculty" style="font:var(--font-label-lg);color:var(--on-surface-variant);display:inline-flex;align-items:center;gap:6px">← Back to Dashboard</a>
      </div>
      <div class="student-info-header">
        <div class="student-info-avatar">${getInitials(name)}</div>
        <div class="student-info-details">
          <div class="student-info-name">${name}</div>
          <div class="student-info-meta">${student.rollNo || ''} · ${student.email || ''}</div>
        </div>
        <div class="student-info-stats">
          <div class="student-info-stat"><div class="student-info-stat-value">🔥 ${streak}</div><div class="student-info-stat-label">Streak</div></div>
          <div class="student-info-stat"><div class="student-info-stat-value">${progress}%</div><div class="student-info-stat-label">Progress</div></div>
          <div class="student-info-stat"><div class="student-info-stat-value">${completed}/${total}</div><div class="student-info-stat-label">Topics</div></div>
        </div>
      </div>
      <div class="faculty-actions" style="margin-bottom:var(--space-xl)">
        <button class="btn btn-secondary btn-sm" id="send-reminder-btn">🔔 Send Reminder</button>
        <button class="btn btn-secondary btn-sm" id="add-note-btn">📝 Add Note</button>
        <button class="btn btn-secondary btn-sm" id="download-report-btn">📥 Download Report</button>
      </div>
      <div class="tabs">
        <button class="tab active" data-tab="overview">Overview</button>
        <button class="tab" data-tab="stats">Stats</button>
        <button class="tab" data-tab="planner">Planner</button>
      </div>
      <div id="tab-content">${renderOverviewTab(weekly, maxH, todayPlans, streak, progress, completed, total)}</div>
    </main></div>`;

  initSidebarEvents();

  // Tab switching
  document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(x => x.classList.remove('active'));
    t.classList.add('active');
    const tab = t.dataset.tab;
    const tc = document.getElementById('tab-content');
    if (tab === 'overview') tc.innerHTML = renderOverviewTab(weekly, maxH, todayPlans, streak, progress, completed, total);
    else if (tab === 'stats') tc.innerHTML = renderStatsTab(subProgress);
    else if (tab === 'planner') tc.innerHTML = renderPlannerTab(plans);
  }));

  document.getElementById('send-reminder-btn')?.addEventListener('click', () => showToast('Reminder sent to ' + name, 'success'));
  document.getElementById('add-note-btn')?.addEventListener('click', () => showToast('Note feature coming soon', 'info'));
  document.getElementById('download-report-btn')?.addEventListener('click', () => showToast('Report download started', 'info'));
}

function renderOverviewTab(weekly, maxH, todayPlans, streak, progress, completed, total) {
  return `
    <div class="stat-cards">
      <div class="stat-card"><div class="stat-card-icon">🔥</div><div class="stat-card-value">${streak} days</div><div class="stat-card-label">Streak</div></div>
      <div class="stat-card"><div class="stat-card-icon">📊</div><div class="stat-card-value">${progress}%</div><div class="stat-card-label">Progress</div></div>
      <div class="stat-card"><div class="stat-card-icon">✅</div><div class="stat-card-value">${completed}/${total}</div><div class="stat-card-label">Topics</div></div>
    </div>
    <div class="two-columns">
      <div class="card"><div class="card-header"><h3 class="card-title">Today's Plan</h3></div>
        ${todayPlans.length === 0 ? '<p style="font:var(--font-body-md);color:var(--on-surface-variant)">No plans for today</p>' :
          todayPlans.map(p => `<div class="checklist-item ${p.completed?'completed':''}"><span class="checklist-text">${p.subject} - ${p.topic}</span><span class="checklist-meta">${p.type}</span></div>`).join('')}
      </div>
      <div class="card"><div class="card-header"><h3 class="card-title">Weekly Activity</h3></div>
        <div class="bar-chart">${weekly.map(d => `<div class="bar-chart-item"><div class="bar-chart-value">${d.hours>0?d.hours+'h':''}</div><div class="bar-chart-bar ${d.isToday?'today':''}" style="height:${d.hours>0?(d.hours/maxH)*140:4}px"></div><div class="bar-chart-label">${d.day}</div></div>`).join('')}</div>
      </div>
    </div>`;
}

function renderStatsTab(subProgress) {
  return `<div class="card"><div class="card-header"><h3 class="card-title">Subject Progress</h3></div>
    ${subProgress.map(s => `<div class="h-progress-item"><div class="h-progress-label">${s.name}</div><div class="h-progress-bar"><div class="h-progress-fill" style="width:${s.progress}%;background:${s.color}"></div></div><div class="h-progress-value">${s.progress}%</div></div>`).join('')}
  </div>`;
}

function renderPlannerTab(plans) {
  const sorted = [...plans].sort((a,b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
  return `<div class="card"><div class="card-header"><h3 class="card-title">Study Schedule</h3></div>
    ${sorted.length === 0 ? '<p style="font:var(--font-body-md);color:var(--on-surface-variant)">No plans scheduled</p>' :
      sorted.map(p => `<div style="display:flex;align-items:center;gap:var(--space-md);padding:var(--space-md) 0;border-bottom:1px solid rgba(70,69,85,0.06)"><div style="min-width:90px;font:var(--font-label-md);color:var(--on-surface-variant)">${p.date}</div><div style="flex:1"><div style="font:var(--font-body-md);font-weight:500">${p.subject} - ${p.topic}</div><div style="font:var(--font-label-sm);color:var(--on-surface-variant)">${p.startTime} - ${p.endTime}</div></div><span class="badge badge-primary">${p.type}</span></div>`).join('')}
  </div>`;
}
