// Syllabus Tracker page
import { renderSidebar, initSidebarEvents } from '../components/sidebar.js';
import { getCurrentUserData } from '../utils/auth.js';
import { getUserSubjects, saveSubject, calculateOverallProgress } from '../utils/db.js';
import { showToast, showModal } from '../utils/ui.js';

let subjects = [];

export async function renderSyllabus() {
  const app = document.getElementById('app');
  const user = getCurrentUserData();
  subjects = await getUserSubjects(user?.id || 'demo');
  const overallProgress = calculateOverallProgress(subjects);
  const totalHours = subjects.reduce((s, sub) => s + sub.totalHours, 0);
  const completedHours = subjects.reduce((s, sub) => s + sub.completedHours, 0);

  app.innerHTML = `
    <div class="app-layout">
      ${renderSidebar('syllabus')}
      <main class="main-content">
        <div class="page-header">
          <div>
            <h1 class="page-title">Syllabus Tracker</h1>
            <p class="page-subtitle">Track your subject-wise preparation progress</p>
          </div>
          <button class="btn btn-primary" id="add-subject-btn">+ Add Custom Subject</button>
        </div>

        <div class="card" style="margin-bottom: var(--space-xl);">
          <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: var(--space-md);">
            <div>
              <div class="card-title">Overall Progress</div>
              <div class="card-subtitle" style="margin-top: 4px;">${completedHours}/${totalHours} hours completed</div>
            </div>
            <span style="font: var(--font-headline-md); color: var(--primary);">${overallProgress}%</span>
          </div>
          <div class="progress-bar-wrapper" style="height: 12px;">
            <div class="progress-bar-fill" style="width: ${overallProgress}%;"></div>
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
}

function renderSubjectCard(sub, idx) {
  const progress = sub.totalHours > 0 ? Math.round((sub.completedHours / sub.totalHours) * 100) : 0;
  const progressClass = progress >= 60 ? 'success' : progress >= 30 ? 'warning' : 'danger';

  return `
    <div class="subject-card" data-subject-idx="${idx}" id="subject-${idx}">
      <div class="subject-card-header">
        <div class="subject-color-dot" style="background: ${sub.color}"></div>
        <div class="subject-card-info">
          <div class="subject-card-name">${sub.name} ${sub.isCustom ? '<span class="badge badge-primary" style="margin-left: 8px;">Custom</span>' : ''}</div>
          <div class="subject-card-meta">${sub.topics.length} topics · ${sub.totalHours} hrs total · ${sub.completedHours} hrs done</div>
        </div>
        <div class="subject-card-progress">
          <div class="subject-card-percent">${progress}%</div>
          <div class="progress-bar-wrapper" style="width: 120px;">
            <div class="progress-bar-fill ${progressClass}" style="width: ${progress}%;"></div>
          </div>
        </div>
        <div class="subject-card-toggle">▼</div>
      </div>
      <div class="subject-card-body">
        <div style="padding: 0 var(--space-lg) var(--space-sm);">
          <div class="topic-row" style="border-top: none; opacity: 0.6;">
            <div class="topic-name" style="font: var(--font-label-md); text-transform: uppercase; letter-spacing: 0.05em;">Topic</div>
            <div class="topic-hours" style="font: var(--font-label-md); text-transform: uppercase; letter-spacing: 0.05em;">Hours</div>
            <div class="topic-checkboxes">
              <div class="topic-check"><span class="topic-check-label">Video</span></div>
              <div class="topic-check"><span class="topic-check-label">PYQ</span></div>
              <div class="topic-check"><span class="topic-check-label">Practice</span></div>
              <div class="topic-check"><span class="topic-check-label">Revision</span></div>
              <div class="topic-check"><span class="topic-check-label">Mock</span></div>
            </div>
          </div>
          ${sub.topics.map((topic, tIdx) => `
            <div class="topic-row">
              <div class="topic-name">${topic.name}</div>
              <div class="topic-hours">${topic.hours} hrs</div>
              <div class="topic-checkboxes">
                ${['videoLecture', 'pyqCompleted', 'practiceQuestions', 'revision', 'mockTest'].map(field => `
                  <div class="topic-check">
                    <div class="checkbox">
                      <input type="checkbox" ${topic[field] ? 'checked' : ''} data-subject="${idx}" data-topic="${tIdx}" data-field="${field}">
                      <div class="checkbox-mark">✓</div>
                    </div>
                  </div>
                `).join('')}
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    </div>
  `;
}

function initSyllabusEvents() {
  // Expand/collapse subject cards
  document.querySelectorAll('.subject-card-header').forEach(header => {
    header.addEventListener('click', () => {
      header.closest('.subject-card').classList.toggle('expanded');
    });
  });

  // Topic checkbox changes
  document.querySelectorAll('.topic-checkboxes input[type="checkbox"]').forEach(cb => {
    cb.addEventListener('change', (e) => {
      const sIdx = parseInt(e.target.dataset.subject);
      const tIdx = parseInt(e.target.dataset.topic);
      const field = e.target.dataset.field;
      subjects[sIdx].topics[tIdx][field] = e.target.checked;

      // Recalculate completed hours
      recalculateHours(sIdx);
      showToast('Progress updated!', 'success');
    });
  });

  // Add custom subject
  document.getElementById('add-subject-btn')?.addEventListener('click', showAddSubjectModal);
}

function recalculateHours(sIdx) {
  const sub = subjects[sIdx];
  let completed = 0;
  sub.topics.forEach(t => {
    const checkCount = [t.videoLecture, t.pyqCompleted, t.practiceQuestions, t.revision, t.mockTest].filter(Boolean).length;
    completed += (t.hours * checkCount) / 5;
  });
  sub.completedHours = Math.round(completed * 10) / 10;

  // Update UI
  const card = document.getElementById(`subject-${sIdx}`);
  if (card) {
    const progress = sub.totalHours > 0 ? Math.round((sub.completedHours / sub.totalHours) * 100) : 0;
    const progressClass = progress >= 60 ? 'success' : progress >= 30 ? 'warning' : 'danger';
    card.querySelector('.subject-card-percent').textContent = progress + '%';
    card.querySelector('.subject-card-meta').textContent = `${sub.topics.length} topics · ${sub.totalHours} hrs total · ${sub.completedHours} hrs done`;
    const fill = card.querySelector('.progress-bar-fill');
    fill.style.width = progress + '%';
    fill.className = `progress-bar-fill ${progressClass}`;
  }
}

function showAddSubjectModal() {
  const content = `
    <div class="input-group" style="margin-bottom: 16px;">
      <label>Subject Name</label>
      <input type="text" id="new-subject-name" class="input-field" placeholder="e.g., Digital Electronics">
    </div>
    <div class="input-group" style="margin-bottom: 16px;">
      <label>Total Hours</label>
      <input type="number" id="new-subject-hours" class="input-field" placeholder="e.g., 40" min="1">
    </div>
    <div class="input-group" style="margin-bottom: 16px;">
      <label>Color</label>
      <input type="color" id="new-subject-color" value="#818cf8" style="width: 60px; height: 36px; border: none; cursor: pointer; border-radius: 6px;">
    </div>
    <div id="topics-container">
      <label style="font: var(--font-label-md); color: var(--on-surface-variant); text-transform: uppercase; letter-spacing: 0.05em; margin-bottom: 8px; display: block;">Topics</label>
      <div class="topic-input-row" style="display: flex; gap: 8px; margin-bottom: 8px;">
        <input type="text" class="input-field topic-name-input" placeholder="Topic name" style="flex: 1;">
        <input type="number" class="input-field topic-hours-input" placeholder="Hrs" style="width: 70px;" min="1">
      </div>
    </div>
    <button type="button" class="btn btn-ghost btn-sm" id="add-topic-row" style="margin-top: 8px;">+ Add Topic</button>
  `;

  const modal = showModal('Add Custom Subject', content, [
    { id: 'save', label: 'Add Subject', class: 'btn-primary', handler: () => saveNewSubject() }
  ]);

  modal.querySelector('#add-topic-row')?.addEventListener('click', () => {
    const container = modal.querySelector('#topics-container');
    const row = document.createElement('div');
    row.className = 'topic-input-row';
    row.style.cssText = 'display: flex; gap: 8px; margin-bottom: 8px;';
    row.innerHTML = `
      <input type="text" class="input-field topic-name-input" placeholder="Topic name" style="flex: 1;">
      <input type="number" class="input-field topic-hours-input" placeholder="Hrs" style="width: 70px;" min="1">
    `;
    container.appendChild(row);
  });
}

function saveNewSubject() {
  const name = document.getElementById('new-subject-name')?.value;
  const totalHours = parseInt(document.getElementById('new-subject-hours')?.value) || 0;
  const color = document.getElementById('new-subject-color')?.value || '#818cf8';

  if (!name || totalHours <= 0) {
    showToast('Please fill in subject name and hours', 'error');
    return;
  }

  const topicNames = document.querySelectorAll('.topic-name-input');
  const topicHours = document.querySelectorAll('.topic-hours-input');
  const topics = [];

  topicNames.forEach((input, i) => {
    if (input.value.trim()) {
      topics.push({
        name: input.value.trim(),
        hours: parseInt(topicHours[i]?.value) || 1,
        videoLecture: false,
        pyqCompleted: false,
        practiceQuestions: false,
        revision: false,
        mockTest: false
      });
    }
  });

  if (topics.length === 0) {
    topics.push({ name: 'General', hours: totalHours, videoLecture: false, pyqCompleted: false, practiceQuestions: false, revision: false, mockTest: false });
  }

  const newSubject = {
    id: 'custom-' + Date.now(),
    name, color, isCustom: true,
    totalHours, completedHours: 0,
    topics
  };

  subjects.push(newSubject);
  showToast(`${name} added successfully!`, 'success');

  // Re-render
  renderSyllabus();
}
