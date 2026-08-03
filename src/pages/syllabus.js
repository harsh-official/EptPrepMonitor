// Syllabus Tracker page
import { renderSidebar, initSidebarEvents } from '../components/sidebar.js';
import { getCurrentUserData } from '../utils/auth.js';
import { getUserSubjects, saveSubject, calculateOverallProgress, getSubjectTotalPoints, getSubjectMaxPoints, getSubjectActivities, getDefaultActivities, getStudentApprovedCourses, resolveSelectedCourse } from '../utils/db.js';
import { showToast, showModal, escapeHtml } from '../utils/ui.js';

let subjects = [];
let selectedCourseId = '';

export async function renderSyllabus() {
  const app = document.getElementById('app');
  const user = getCurrentUserData();

  let approvedCourses;
  try {
    // Load enrolled courses
    approvedCourses = await getStudentApprovedCourses(user?.id || 's1');
    selectedCourseId = resolveSelectedCourse(selectedCourseId, approvedCourses);

    subjects = await getUserSubjects(user?.id || 'demo', selectedCourseId);
  } catch (err) {
    console.error('Syllabus load error:', err);
    showToast('Failed to load syllabus data. Please refresh.', 'error');
    return;
  }
  const canManageSubjects = user?.role === 'admin';
  const overallProgress = calculateOverallProgress(subjects);
  const totalPoints = subjects.reduce((s, sub) => s + getSubjectTotalPoints(sub), 0);
  const maxPoints = subjects.reduce((s, sub) => s + getSubjectMaxPoints(sub), 0);

  app.innerHTML = `
    <div class="app-layout">
      ${renderSidebar('syllabus')}
      <main class="main-content">
        <div class="page-header">
          <div>
            <h1 class="page-title">Progress Updates</h1>
            <p class="page-subtitle">Track your preparation progress, update by update</p>
          </div>
          <div style="display:flex;align-items:center;gap:var(--space-md);flex-wrap:wrap;">
            ${approvedCourses.length > 1 ? `
            <select id="syllabus-course-select" class="input-field" style="width:180px;">
              ${approvedCourses.map(c => `<option value="${escapeHtml(c.id)}" ${c.id === selectedCourseId ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}
            </select>
            ` : ''}
            ${canManageSubjects ? `<button class="btn btn-primary" id="add-subject-btn">+ Add Progress Update</button>` : ''}
          </div>
        </div>

        <div class="card" style="margin-bottom: var(--space-xl);">
          <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: var(--space-md);">
            <div>
              <div class="card-title">Overall Progress</div>
              <div class="card-subtitle" style="margin-top: 4px;">${totalPoints}/${maxPoints} points completed</div>
            </div>
            <span style="font: var(--font-headline-md); color: var(--primary);">${Number(overallProgress) || 0}%</span>
          </div>
          <div class="progress-bar-wrapper" style="height: 12px;">
            <div class="progress-bar-fill" style="width: ${Number(overallProgress) || 0}%;"></div>
          </div>
        </div>

        <div id="subjects-list">
          ${subjects.map((sub, idx) => renderSubjectCard(sub, idx)).join('')}
        </div>
      </main>
    </div>
  `;

  initSidebarEvents();
  initSyllabusEvents();

  // Course switcher
  document.getElementById('syllabus-course-select')?.addEventListener('change', (e) => {
    selectedCourseId = e.target.value;
    renderSyllabus();
  });
}

function renderSubjectCard(sub, idx) {
  const totalPts = getSubjectTotalPoints(sub);
  const maxPts = getSubjectMaxPoints(sub);
  const progress = maxPts > 0 ? Math.round((totalPts / maxPts) * 100) : 0;
  const progressClass = progress >= 60 ? 'success' : progress >= 30 ? 'warning' : 'danger';
  const activities = getSubjectActivities(sub);

  return `
    <div class="subject-card" data-subject-idx="${idx}" id="subject-${idx}">
      <div class="subject-card-header">
        <div class="subject-color-dot" style="background: ${escapeHtml(sub.color)}"></div>
        <div class="subject-card-info">
          <div class="subject-card-name">${escapeHtml(sub.name)} ${sub.isCustom ? '<span class="badge badge-primary" style="margin-left: 8px;">Custom</span>' : ''}</div>
          <div class="subject-card-meta">${totalPts}/${maxPts} points</div>
        </div>
        <div class="subject-card-progress">
          <div class="subject-card-percent">${progress}%</div>
          <div class="progress-bar-wrapper" style="width: 120px;">
            <div class="progress-bar-fill ${progressClass}" style="width: ${progress}%;"></div>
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
  const pct = ((val - min) / (max - min)) * 100;
  slider.style.background = `linear-gradient(to right, var(--primary) ${pct}%, var(--surface-container-highest) ${pct}%)`;
}

function initSyllabusEvents() {
  // Expand/collapse subject cards
  document.querySelectorAll('.subject-card-header').forEach(header => {
    header.addEventListener('click', () => {
      header.closest('.subject-card').classList.toggle('expanded');
    });
  });

  // Paint filled track on all sliders initially
  document.querySelectorAll('.activity-slider').forEach(s => paintSliderTrack(s));

  // Activity slider changes
  document.querySelectorAll('.activity-slider').forEach(slider => {
    slider.addEventListener('input', (e) => {
      const sIdx = parseInt(e.target.dataset.subject);
      const aIdx = parseInt(e.target.dataset.activityIdx);
      const sub = subjects[sIdx];
      if (!sub || !Array.isArray(sub.activities) || !sub.activities[aIdx]) return;
      const activity = sub.activities[aIdx];
      const newVal = Math.max(0, Math.min(parseInt(e.target.value) || 0, Number(activity.max) || 0));
      activity.value = newVal;

      // Update the points display next to slider
      const pointsEl = e.target.closest('.activity-slider-wrap').querySelector('.activity-points');
      if (pointsEl) pointsEl.textContent = `${newVal}/${Number(activity.max) || 0}`;

      paintSliderTrack(e.target);
      recalculatePoints(sIdx);
    });

    // Save on release (mouseup / touchend)
    slider.addEventListener('change', async (e) => {
      const sIdx = parseInt(e.target.dataset.subject);
      await persistProgress(subjects[sIdx]);
    });

    // Prevent card toggle when clicking slider
    slider.addEventListener('click', (e) => e.stopPropagation());
  });

  // Stepper buttons (+/-)
  document.querySelectorAll('.activity-stepper').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const sIdx = parseInt(btn.dataset.subject);
      const aIdx = parseInt(btn.dataset.activityIdx);
      const dir = parseInt(btn.dataset.dir);
      const sub = subjects[sIdx];
      if (!sub || !Array.isArray(sub.activities) || !sub.activities[aIdx]) return;
      const activity = sub.activities[aIdx];
      const max = Number(activity.max) || 0;
      const newVal = Math.max(0, Math.min((Number(activity.value) || 0) + dir, max));
      activity.value = newVal;

      // Update slider + points display
      const wrap = btn.closest('.activity-slider-wrap');
      const slider = wrap?.querySelector('.activity-slider');
      const pointsEl = wrap?.querySelector('.activity-points');
      if (slider) { slider.value = newVal; paintSliderTrack(slider); }
      if (pointsEl) pointsEl.textContent = `${newVal}/${max}`;

      recalculatePoints(sIdx);
      await persistProgress(sub);
    });
  });

  // Add custom subject
  document.getElementById('add-subject-btn')?.addEventListener('click', showAddSubjectModal);
}

// The save used to be fire-and-forget with an unconditional "Progress updated!"
// toast, so a rejected save still told the student their points were stored.
// Report what actually happened, and put the on-screen value back if it wasn't.
async function persistProgress(sub) {
  if (!sub) return;
  const user = getCurrentUserData();
  try {
    const res = await saveSubject(user?.id || 'demo', sub);
    if (res?.success === false) throw new Error(res.error || 'Save rejected');
    showToast('Progress updated!', 'success');
  } catch (err) {
    console.error('Progress save failed:', err);
    showToast('Could not save progress — reloading your last saved values.', 'error');
    renderSyllabus();
  }
}

function recalculatePoints(sIdx) {
  const sub = subjects[sIdx];
  const totalPts = getSubjectTotalPoints(sub);
  const maxPts = getSubjectMaxPoints(sub);
  const progress = maxPts > 0 ? Math.round((totalPts / maxPts) * 100) : 0;
  const progressClass = progress >= 60 ? 'success' : progress >= 30 ? 'warning' : 'danger';

  const card = document.getElementById(`subject-${sIdx}`);
  if (card) {
    card.querySelector('.subject-card-percent').textContent = progress + '%';
    card.querySelector('.subject-card-meta').textContent = `${totalPts}/${maxPts} points`;
    card.querySelector('.activity-total').textContent = `${totalPts}/${maxPts} points`;
    const fill = card.querySelector('.subject-card-progress .progress-bar-fill');
    fill.style.width = progress + '%';
    fill.className = `progress-bar-fill ${progressClass}`;
  }

  // Update overall progress bar at the top
  const overallProgress = calculateOverallProgress(subjects);
  const overallTotal = subjects.reduce((s, sub) => s + getSubjectTotalPoints(sub), 0);
  const overallMax = subjects.reduce((s, sub) => s + getSubjectMaxPoints(sub), 0);
  const overallFill = document.querySelector('.main-content > .card .progress-bar-fill');
  if (overallFill) {
    overallFill.style.width = (Number(overallProgress) || 0) + '%';
  }
  const overallSubtitle = document.querySelector('.main-content > .card .card-subtitle');
  if (overallSubtitle && overallSubtitle.textContent.includes('points completed')) {
    overallSubtitle.textContent = `${overallTotal}/${overallMax} points completed`;
  }
  const overallPercent = document.querySelector('.main-content > .card span[style]');
  if (overallPercent && overallPercent.textContent.includes('%')) {
    overallPercent.textContent = (Number(overallProgress) || 0) + '%';
  }
}

function showAddSubjectModal() {
  const content = `
    <div class="input-group" style="margin-bottom: 16px;">
      <label>Progress Update Name</label>
      <input type="text" id="new-subject-name" class="input-field" placeholder="e.g., Digital Electronics" maxlength="80">
    </div>
    <div class="input-group" style="margin-bottom: 16px;">
      <label>Color</label>
      <input type="color" id="new-subject-color" value="#818cf8" style="width: 60px; height: 36px; border: none; cursor: pointer; border-radius: 6px;">
    </div>
    <p style="font: var(--font-body-sm); color: var(--on-surface-variant); margin-top: 8px;">
      Default activities will be added. Ask your admin to tailor them.
    </p>
  `;

  showModal('Add Progress Update', content, [
    { id: 'save', label: 'Add Progress Update', class: 'btn-primary', handler: () => saveNewSubject() }
  ]);
}

async function saveNewSubject() {
  const name = document.getElementById('new-subject-name')?.value?.trim();
  const color = document.getElementById('new-subject-color')?.value || '#818cf8';

  if (!name) {
    showToast('Please enter a subject name', 'error');
    return;
  }
  if (!selectedCourseId) {
    showToast('Select a course first', 'error');
    return;
  }

  const newSubject = {
    id: 'custom-' + Date.now(),
    name, color, isCustom: true,
    courseId: selectedCourseId,
    activities: getDefaultActivities(),
  };

  // Await before re-rendering: the save was fire-and-forget, so renderSyllabus
  // could refetch and repaint from the server before the POST landed, and the
  // new subject would vanish until the next reload.
  const user = getCurrentUserData();
  try {
    const res = await saveSubject(user?.id || 'demo', newSubject);
    if (res?.success === false) throw new Error(res.error || 'Save rejected');
    showToast(`${name} added successfully!`, 'success');
  } catch (err) {
    console.error('Add subject failed:', err);
    showToast('Could not add that progress update', 'error');
  }
  await renderSyllabus();
}
