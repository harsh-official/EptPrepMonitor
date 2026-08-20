// Admin — student detail view.
//
// The Progress tab is the admin-side twin of the student's own Progress
// Updates page: the same subject cards, the same per-activity sliders and
// steppers, saving to the same endpoint. It exists so an admin can correct a
// student's points without asking them to do it themselves.
import { renderSidebar, initSidebarEvents } from '../components/sidebar.js';
import {
  getStudentDetail, saveStudentSubject,
  calculateOverallProgress, countCompletedSubjects, generateWeeklyData,
  getSubjectTotalPoints, getSubjectMaxPoints, getSubjectActivities,
} from '../utils/db.js';
import { isAdmin, getRoleHome } from '../utils/auth.js';
import { getInitials, showToast, escapeHtml } from '../utils/ui.js';
import { router } from '../router.js';

// Kept at module scope so the Progress tab's handlers mutate the same objects
// the re-render reads back.
let student = null;
let subjects = [];
let plans = [];
let studentId = '';

export async function renderFacultyStudentView(params) {
  if (!isAdmin()) { router.navigate(getRoleHome()); return; }
  const app = document.getElementById('app');
  studentId = params?.studentId || '';
  try {
    ({ student, subjects, plans } = await getStudentDetail(studentId));
  } catch (err) {
    console.error('Failed to load student:', err);
    app.innerHTML = `<div class="app-layout">${renderSidebar('faculty-dashboard')}<main class="main-content"><div style="margin-bottom:var(--space-lg)"><a href="#/admin" style="font:var(--font-label-lg);color:var(--on-surface-variant);display:inline-flex;align-items:center;gap:6px">&larr; Back to Dashboard</a></div><div class="card" style="padding:var(--space-xl);text-align:center;"><h2 style="color:var(--danger);margin-bottom:var(--space-md);">Student Not Found</h2><p style="color:var(--on-surface-variant);">Could not load student data. The student may have been removed.</p></div></main></div>`;
    initSidebarEvents();
    return;
  }
  subjects = Array.isArray(subjects) ? subjects : [];
  plans = Array.isArray(plans) ? plans : [];
  // Normalise once so the editors below can mutate `sub.activities[i].value`
  // directly. Legacy rows store points as loose columns rather than an array,
  // and getSubjectActivities() synthesises one — assigning it back means an
  // edit lands somewhere that actually gets saved.
  subjects.forEach(sub => { sub.activities = getSubjectActivities(sub); });

  const progress = calculateOverallProgress(subjects);
  const { completed, total } = countCompletedSubjects(subjects);
  const weekly = generateWeeklyData();
  const maxH = Math.max(...weekly.map(d => d.hours), 1);
  const name = student.name || 'Student';
  const streak = Number(student.streak?.current) || 0;

  const todayPlans = plans.filter(p => p.date === new Date().toISOString().split('T')[0]);
  const meta = [student.rollNo, student.email, student.phone].filter(Boolean);

  app.innerHTML = `<div class="app-layout">
    ${renderSidebar('faculty-dashboard')}
    <main class="main-content">
      <div style="margin-bottom:var(--space-lg)">
        <a href="#/admin" style="font:var(--font-label-lg);color:var(--on-surface-variant);display:inline-flex;align-items:center;gap:6px">&larr; Back to Dashboard</a>
      </div>
      <div class="student-info-header">
        <div class="student-info-avatar">${escapeHtml(getInitials(name))}</div>
        <div class="student-info-details">
          <div class="student-info-name">${escapeHtml(name)}</div>
          <div class="student-info-meta">${meta.length ? meta.map(v => escapeHtml(v)).join(' &middot; ') : 'No contact details on file'}</div>
        </div>
        <div class="student-info-stats">
          <div class="student-info-stat"><div class="student-info-stat-value">🔥 ${streak}</div><div class="student-info-stat-label">Streak</div></div>
          <div class="student-info-stat"><div class="student-info-stat-value">${progress}%</div><div class="student-info-stat-label">Progress</div></div>
          <div class="student-info-stat"><div class="student-info-stat-value">${completed}/${total}</div><div class="student-info-stat-label">Subjects</div></div>
        </div>
      </div>
      <div class="faculty-actions" style="margin-bottom:var(--space-xl)">
        <button class="btn btn-secondary btn-sm" id="send-reminder-btn">🔔 Send Reminder</button>
        <button class="btn btn-secondary btn-sm" id="add-note-btn">📝 Add Note</button>
        <button class="btn btn-secondary btn-sm" id="download-report-btn">📥 Download Report</button>
      </div>
      <div class="tabs">
        <button class="tab active" data-tab="progress">Progress</button>
        <button class="tab" data-tab="overview">Overview</button>
        <button class="tab" data-tab="stats">Stats</button>
        <button class="tab" data-tab="planner">Planner</button>
      </div>
      <div id="tab-content">${renderProgressTab()}</div>
    </main></div>`;

  initSidebarEvents();
  initProgressEvents();

  // Tab switching
  document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(x => x.classList.remove('active'));
    t.classList.add('active');
    const tab = t.dataset.tab;
    const tc = document.getElementById('tab-content');
    if (tab === 'progress') {
      tc.innerHTML = renderProgressTab();
      initProgressEvents();
    } else if (tab === 'overview') {
      tc.innerHTML = renderOverviewTab(weekly, maxH, todayPlans, streak, progress, completed, total);
    } else if (tab === 'stats') {
      tc.innerHTML = renderStatsTab();
    } else if (tab === 'planner') {
      tc.innerHTML = renderPlannerTab(plans);
    }
  }));

  document.getElementById('send-reminder-btn')?.addEventListener('click', () => showToast('Reminder sent to ' + name, 'success'));
  document.getElementById('add-note-btn')?.addEventListener('click', () => showToast('Note feature coming soon', 'info'));
  document.getElementById('download-report-btn')?.addEventListener('click', () => showToast('Report download started', 'info'));
}

// ============================================================
// PROGRESS TAB — view + edit the student's activity points
// ============================================================

function renderProgressTab() {
  const totalPoints = subjects.reduce((s, sub) => s + getSubjectTotalPoints(sub), 0);
  const maxPoints   = subjects.reduce((s, sub) => s + getSubjectMaxPoints(sub), 0);
  const overall     = calculateOverallProgress(subjects);

  if (subjects.length === 0) {
    return `<div class="card" style="padding:var(--space-xl);text-align:center;color:var(--on-surface-variant);">
      This student has no subjects yet. They are created from the course
      templates once the student is enrolled in a course that has subjects.
    </div>`;
  }

  return `
    <div class="card" style="margin-bottom: var(--space-xl);">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:var(--space-md);gap:var(--space-md);flex-wrap:wrap;">
        <div>
          <div class="card-title">Overall Progress</div>
          <div class="card-subtitle" id="admin-progress-subtitle" style="margin-top:4px;">${totalPoints}/${maxPoints} points completed</div>
        </div>
        <span style="font:var(--font-headline-md);color:var(--primary);" id="admin-progress-percent">${Number(overall) || 0}%</span>
      </div>
      <div class="progress-bar-wrapper" style="height:12px;">
        <div class="progress-bar-fill" id="admin-progress-fill" style="width:${Number(overall) || 0}%;"></div>
      </div>
      <p style="font:var(--font-label-sm);color:var(--on-surface-variant);margin-top:var(--space-md);">
        Editing here saves straight to the student's record — the same points
        they see on their own Progress Updates page.
      </p>
    </div>

    <div id="admin-subjects-list">
      ${subjects.map((sub, idx) => renderEditableSubjectCard(sub, idx)).join('')}
    </div>
  `;
}

function renderEditableSubjectCard(sub, idx) {
  const totalPts = getSubjectTotalPoints(sub);
  const maxPts = getSubjectMaxPoints(sub);
  const progress = maxPts > 0 ? Math.round((totalPts / maxPts) * 100) : 0;
  const progressClass = progress >= 60 ? 'success' : progress >= 30 ? 'warning' : 'danger';
  const activities = getSubjectActivities(sub);

  return `
    <div class="subject-card" data-subject-idx="${idx}" id="admin-subject-${idx}">
      <div class="subject-card-header">
        <div class="subject-color-dot" style="background: ${escapeHtml(sub.color || '#818cf8')}"></div>
        <div class="subject-card-info">
          <div class="subject-card-name">${escapeHtml(sub.name)} ${sub.isCustom ? '<span class="badge badge-primary" style="margin-left:8px;">Custom</span>' : ''}</div>
          <div class="subject-card-meta">${totalPts}/${maxPts} points</div>
        </div>
        <div class="subject-card-progress">
          <div class="subject-card-percent">${progress}%</div>
          <div class="progress-bar-wrapper" style="width:120px;">
            <div class="progress-bar-fill ${progressClass}" style="width:${progress}%;"></div>
          </div>
        </div>
        <div class="subject-card-toggle">&#9660;</div>
      </div>
      <div class="subject-card-body">
        <div style="padding: var(--space-sm) var(--space-lg) var(--space-md);">
          ${activities.map((a, aIdx) => `
            <div class="activity-row">
              <div class="activity-label">${escapeHtml(a.label)}</div>
              <div class="activity-slider-wrap">
                <button class="activity-stepper" data-dir="-1" data-subject="${idx}" data-activity-idx="${aIdx}" title="Decrease">&minus;</button>
                <input type="range" class="activity-slider" min="0" max="${Number(a.max) || 0}" value="${Number(a.value) || 0}" data-subject="${idx}" data-activity-idx="${aIdx}">
                <button class="activity-stepper" data-dir="1" data-subject="${idx}" data-activity-idx="${aIdx}" title="Increase">+</button>
                <span class="activity-points">${Number(a.value) || 0}/${Number(a.max) || 0}</span>
              </div>
            </div>
          `).join('')}
          <div class="activity-total">${totalPts}/${maxPts} points</div>
        </div>
      </div>
    </div>
  `;
}

function paintSliderTrack(slider) {
  const min = Number(slider.min) || 0;
  const max = Number(slider.max) || 1;
  const val = Number(slider.value) || 0;
  const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
  slider.style.background = `linear-gradient(to right, var(--primary) ${pct}%, var(--surface-container-highest) ${pct}%)`;
}

function initProgressEvents() {
  const list = document.getElementById('admin-subjects-list');
  if (!list) return;

  list.querySelectorAll('.subject-card-header').forEach(header => {
    header.addEventListener('click', () => {
      header.closest('.subject-card').classList.toggle('expanded');
    });
  });

  list.querySelectorAll('.activity-slider').forEach(slider => {
    paintSliderTrack(slider);
    slider.addEventListener('click', (e) => e.stopPropagation());

    // Repaint while dragging, persist once on release.
    slider.addEventListener('input', (e) => {
      const sIdx = parseInt(e.target.dataset.subject);
      const aIdx = parseInt(e.target.dataset.activityIdx);
      const activity = subjects[sIdx]?.activities?.[aIdx];
      if (!activity) return;
      activity.value = Math.max(0, Math.min(parseInt(e.target.value) || 0, Number(activity.max) || 0));
      const pointsEl = e.target.closest('.activity-slider-wrap')?.querySelector('.activity-points');
      if (pointsEl) pointsEl.textContent = `${activity.value}/${Number(activity.max) || 0}`;
      paintSliderTrack(e.target);
      recalculatePoints(sIdx);
    });

    slider.addEventListener('change', (e) => {
      persistSubject(parseInt(e.target.dataset.subject));
    });
  });

  list.querySelectorAll('.activity-stepper').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const sIdx = parseInt(btn.dataset.subject);
      const aIdx = parseInt(btn.dataset.activityIdx);
      const dir = parseInt(btn.dataset.dir);
      const activity = subjects[sIdx]?.activities?.[aIdx];
      if (!activity) return;
      const max = Number(activity.max) || 0;
      activity.value = Math.max(0, Math.min((Number(activity.value) || 0) + dir, max));

      const wrap = btn.closest('.activity-slider-wrap');
      const slider = wrap?.querySelector('.activity-slider');
      const pointsEl = wrap?.querySelector('.activity-points');
      if (slider) { slider.value = activity.value; paintSliderTrack(slider); }
      if (pointsEl) pointsEl.textContent = `${activity.value}/${max}`;

      recalculatePoints(sIdx);
      persistSubject(sIdx);
    });
  });
}

// One in-flight save per subject. Dragging a slider fires `change` once, but a
// run of stepper clicks would otherwise race and the last response to land —
// not the last click — would decide what the student ends up with.
const saving = new Map();

async function persistSubject(sIdx) {
  const sub = subjects[sIdx];
  if (!sub) return;

  if (saving.get(sIdx)) { saving.set(sIdx, 'again'); return; }
  saving.set(sIdx, 'busy');
  try {
    const res = await saveStudentSubject(studentId, sub);
    if (res?.success === false) throw new Error(res.error || 'Save rejected');
    showToast(`Saved — ${sub.name}`, 'success');
  } catch (err) {
    console.error('Admin progress save failed:', err);
    showToast('Could not save that change — reloading the saved values.', 'error');
    saving.delete(sIdx);
    renderFacultyStudentView({ studentId });
    return;
  }
  const pending = saving.get(sIdx) === 'again';
  saving.delete(sIdx);
  if (pending) persistSubject(sIdx);
}

function recalculatePoints(sIdx) {
  const sub = subjects[sIdx];
  const totalPts = getSubjectTotalPoints(sub);
  const maxPts = getSubjectMaxPoints(sub);
  const progress = maxPts > 0 ? Math.round((totalPts / maxPts) * 100) : 0;
  const progressClass = progress >= 60 ? 'success' : progress >= 30 ? 'warning' : 'danger';

  const card = document.getElementById(`admin-subject-${sIdx}`);
  if (card) {
    card.querySelector('.subject-card-percent').textContent = progress + '%';
    card.querySelector('.subject-card-meta').textContent = `${totalPts}/${maxPts} points`;
    card.querySelector('.activity-total').textContent = `${totalPts}/${maxPts} points`;
    const fill = card.querySelector('.subject-card-progress .progress-bar-fill');
    if (fill) {
      fill.style.width = progress + '%';
      fill.className = `progress-bar-fill ${progressClass}`;
    }
  }

  const overall = calculateOverallProgress(subjects);
  const overallTotal = subjects.reduce((s, x) => s + getSubjectTotalPoints(x), 0);
  const overallMax = subjects.reduce((s, x) => s + getSubjectMaxPoints(x), 0);
  const fill = document.getElementById('admin-progress-fill');
  if (fill) fill.style.width = `${Number(overall) || 0}%`;
  const pct = document.getElementById('admin-progress-percent');
  if (pct) pct.textContent = `${Number(overall) || 0}%`;
  const subtitle = document.getElementById('admin-progress-subtitle');
  if (subtitle) subtitle.textContent = `${overallTotal}/${overallMax} points completed`;
}

// ============================================================
// READ-ONLY TABS
// ============================================================

function renderOverviewTab(weekly, maxH, todayPlans, streak, progress, completed, total) {
  return `
    <div class="stat-cards">
      <div class="stat-card"><div class="stat-card-icon">🔥</div><div class="stat-card-value">${streak} days</div><div class="stat-card-label">Streak</div></div>
      <div class="stat-card"><div class="stat-card-icon">📊</div><div class="stat-card-value">${progress}%</div><div class="stat-card-label">Progress</div></div>
      <div class="stat-card"><div class="stat-card-icon">✅</div><div class="stat-card-value">${completed}/${total}</div><div class="stat-card-label">Subjects</div></div>
    </div>
    <div class="two-columns">
      <div class="card"><div class="card-header"><h3 class="card-title">Today's Plan</h3></div>
        ${todayPlans.length === 0 ? '<p style="font:var(--font-body-md);color:var(--on-surface-variant)">No plans for today</p>' :
          todayPlans.map(p => `<div class="checklist-item ${p.completed?'completed':''}"><span class="checklist-text">${escapeHtml(p.subject)} - ${escapeHtml(p.topic)}</span><span class="checklist-meta">${escapeHtml(p.type)}</span></div>`).join('')}
      </div>
      <div class="card"><div class="card-header"><h3 class="card-title">Weekly Activity</h3></div>
        <div class="bar-chart">${weekly.map(d => `<div class="bar-chart-item"><div class="bar-chart-value">${d.hours>0?d.hours+'h':''}</div><div class="bar-chart-bar ${d.isToday?'today':''}" style="height:${d.hours>0?(d.hours/maxH)*140:4}px"></div><div class="bar-chart-label">${d.day}</div></div>`).join('')}</div>
      </div>
    </div>`;
}

function renderStatsTab() {
  const subProgress = subjects.map(s => ({
    name: s.name.length > 15 ? s.name.substring(0, 15) + '…' : s.name,
    progress: (() => { const max = getSubjectMaxPoints(s); return max > 0 ? Math.round((getSubjectTotalPoints(s) / max) * 100) : 0; })(),
    color: s.color,
  }));
  return `<div class="card"><div class="card-header"><h3 class="card-title">Subject Progress</h3></div>
    ${subProgress.map(s => `<div class="h-progress-item"><div class="h-progress-label">${escapeHtml(s.name)}</div><div class="h-progress-bar"><div class="h-progress-fill" style="width:${Number(s.progress) || 0}%;background:${escapeHtml(s.color)}"></div></div><div class="h-progress-value">${Number(s.progress) || 0}%</div></div>`).join('')}
  </div>`;
}

function renderPlannerTab(list) {
  const sorted = [...list].sort((a,b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime));
  return `<div class="card"><div class="card-header"><h3 class="card-title">Study Schedule</h3></div>
    ${sorted.length === 0 ? '<p style="font:var(--font-body-md);color:var(--on-surface-variant)">No plans scheduled</p>' :
      sorted.map(p => `<div style="display:flex;align-items:center;gap:var(--space-md);padding:var(--space-md) 0;border-bottom:1px solid rgba(70,69,85,0.06)"><div style="min-width:90px;font:var(--font-label-md);color:var(--on-surface-variant)">${escapeHtml(p.date)}</div><div style="flex:1"><div style="font:var(--font-body-md);font-weight:500">${escapeHtml(p.subject)} - ${escapeHtml(p.topic)}</div><div style="font:var(--font-label-sm);color:var(--on-surface-variant)">${escapeHtml(p.startTime)} - ${escapeHtml(p.endTime)}</div></div><span class="badge badge-primary">${escapeHtml(p.type)}</span></div>`).join('')}
  </div>`;
}
