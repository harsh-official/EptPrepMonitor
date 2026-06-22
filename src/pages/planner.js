// Study Planner & Reminder page
import { renderSidebar, initSidebarEvents } from '../components/sidebar.js';
import { getCurrentUserData } from '../utils/auth.js';
import { getStudyPlans, saveStudyPlan, deleteStudyPlan } from '../utils/db.js';
import { showToast, showModal, formatTime, escapeHtml } from '../utils/ui.js';

let selectedDate = new Date();
let currentMonth = new Date();
let allPlans = [];

export async function renderPlanner() {
  const app = document.getElementById('app');
  const user = getCurrentUserData();
  allPlans = await getStudyPlans(user?.id || 'demo');

  app.innerHTML = `
    <div class="app-layout">
      ${renderSidebar('planner')}
      <main class="main-content">
        <div class="page-header">
          <div>
            <h1 class="page-title">Study Planner</h1>
            <p class="page-subtitle">Plan your study sessions and set reminders</p>
          </div>
          <div style="display: flex; gap: var(--space-sm); align-items: center;">
            <div class="toggle-wrapper" style="padding: 0; gap: 12px;">
              <span style="font: var(--font-label-lg); color: var(--on-surface-variant);">Reminders</span>
              <label class="toggle">
                <input type="checkbox" checked id="reminder-toggle">
                <span class="toggle-slider"></span>
              </label>
            </div>
            <button class="btn btn-primary" id="add-session-btn">+ Add Session</button>
          </div>
        </div>

        <div class="two-columns">
          <div>
            <div class="calendar" id="calendar-container">
              ${renderCalendar()}
            </div>
          </div>

          <div>
            <div class="card">
              <div class="card-header">
                <h3 class="card-title" id="selected-date-title">${formatSelectedDate()}</h3>
              </div>
              <div id="day-schedule">
                ${renderDaySchedule()}
              </div>
            </div>

            <div class="card" style="margin-top: var(--space-md);">
              <div class="card-header">
                <h3 class="card-title">Upcoming Reminders</h3>
              </div>
              ${renderUpcomingReminders()}
            </div>
          </div>
        </div>
      </main>
    </div>
  `;

  initSidebarEvents();
  initPlannerEvents();
}

function renderCalendar() {
  const year = currentMonth.getFullYear();
  const month = currentMonth.getMonth();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const daysInPrevMonth = new Date(year, month, 0).getDate();
  const today = new Date();
  const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const dayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  // Find dates with events
  const eventDates = new Set(allPlans.map(p => p.date));

  let days = '';

  // Day labels
  days += dayLabels.map(d => `<div class="calendar-day-label">${d}</div>`).join('');

  // Previous month days
  for (let i = firstDay - 1; i >= 0; i--) {
    days += `<div class="calendar-day other-month">${daysInPrevMonth - i}</div>`;
  }

  // Current month days
  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const isToday = today.getDate() === d && today.getMonth() === month && today.getFullYear() === year;
    const isSelected = selectedDate.getDate() === d && selectedDate.getMonth() === month && selectedDate.getFullYear() === year;
    const hasEvents = eventDates.has(dateStr);

    days += `<div class="calendar-day ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''} ${hasEvents ? 'has-events' : ''}" data-date="${dateStr}">${d}</div>`;
  }

  // Next month days
  const totalCells = firstDay + daysInMonth;
  const remaining = totalCells % 7 === 0 ? 0 : 7 - (totalCells % 7);
  for (let i = 1; i <= remaining; i++) {
    days += `<div class="calendar-day other-month">${i}</div>`;
  }

  return `
    <div class="calendar-header">
      <h3 class="calendar-title">${monthNames[month]} ${year}</h3>
      <div class="calendar-nav">
        <button id="prev-month">◀</button>
        <button id="next-month">▶</button>
      </div>
    </div>
    <div class="calendar-grid">${days}</div>
  `;
}

function renderDaySchedule() {
  const dateStr = formatDateStr(selectedDate);
  const dayPlans = allPlans.filter(p => p.date === dateStr).sort((a, b) => a.startTime.localeCompare(b.startTime));

  if (dayPlans.length === 0) {
    return `
      <div class="empty-state" style="padding: var(--space-xl);">
        <div class="empty-state-icon">📅</div>
        <div class="empty-state-title">No sessions planned</div>
        <div class="empty-state-desc">Add a study session for this day</div>
      </div>
    `;
  }

  return `
    <div class="timeline">
      ${dayPlans.map(p => `
        <div class="timeline-item">
          <div class="timeline-dot" style="background: ${p.completed ? 'var(--success)' : 'var(--primary-container)'}"></div>
          <div class="timeline-content">
            <div class="timeline-time">${formatTime(p.startTime)} - ${formatTime(p.endTime)}</div>
            <div class="timeline-title">${escapeHtml(p.subject)} - ${escapeHtml(p.topic)}</div>
            <span class="badge badge-primary timeline-tag">${escapeHtml(p.type)}</span>
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

function renderUpcomingReminders() {
  const now = new Date();
  const todayStr = formatDateStr(now);
  const upcoming = allPlans
    .filter(p => p.date >= todayStr && !p.completed)
    .sort((a, b) => a.date.localeCompare(b.date) || a.startTime.localeCompare(b.startTime))
    .slice(0, 3);

  if (upcoming.length === 0) {
    return '<p style="font: var(--font-body-md); color: var(--on-surface-variant); padding: var(--space-md) 0;">No upcoming reminders</p>';
  }

  return upcoming.map(p => `
    <div style="display: flex; align-items: center; gap: var(--space-md); padding: var(--space-md) 0;${upcoming.indexOf(p) > 0 ? 'border-top: 1px solid rgba(70,69,85,0.06);' : ''}">
      <div style="font-size: 1.2rem;">🔔</div>
      <div style="flex: 1;">
        <div style="font: var(--font-body-md); color: var(--on-surface);">${escapeHtml(p.subject)} - ${escapeHtml(p.topic)}</div>
        <div style="font: var(--font-label-sm); color: var(--on-surface-variant);">${escapeHtml(p.date)} at ${formatTime(p.startTime)}</div>
      </div>
      <span class="badge badge-warning">${escapeHtml(p.type)}</span>
    </div>
  `).join('');
}

function formatSelectedDate() {
  return selectedDate.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
}

function formatDateStr(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function initPlannerEvents() {
  // Calendar navigation
  document.getElementById('prev-month')?.addEventListener('click', () => {
    currentMonth.setMonth(currentMonth.getMonth() - 1);
    updateCalendar();
  });

  document.getElementById('next-month')?.addEventListener('click', () => {
    currentMonth.setMonth(currentMonth.getMonth() + 1);
    updateCalendar();
  });

  // Day click
  document.querySelectorAll('.calendar-day:not(.other-month)').forEach(day => {
    day.addEventListener('click', () => {
      const dateStr = day.dataset.date;
      if (dateStr) {
        selectedDate = new Date(dateStr + 'T00:00:00');
        updateCalendar();
        updateDayView();
      }
    });
  });

  // Add session
  document.getElementById('add-session-btn')?.addEventListener('click', showAddSessionModal);
}

function updateCalendar() {
  const container = document.getElementById('calendar-container');
  if (container) {
    container.innerHTML = renderCalendar();
    // Re-attach events
    document.getElementById('prev-month')?.addEventListener('click', () => {
      currentMonth.setMonth(currentMonth.getMonth() - 1);
      updateCalendar();
    });
    document.getElementById('next-month')?.addEventListener('click', () => {
      currentMonth.setMonth(currentMonth.getMonth() + 1);
      updateCalendar();
    });
    document.querySelectorAll('.calendar-day:not(.other-month)').forEach(day => {
      day.addEventListener('click', () => {
        const dateStr = day.dataset.date;
        if (dateStr) {
          selectedDate = new Date(dateStr + 'T00:00:00');
          updateCalendar();
          updateDayView();
        }
      });
    });
  }
}

function updateDayView() {
  const schedule = document.getElementById('day-schedule');
  const title = document.getElementById('selected-date-title');
  if (schedule) schedule.innerHTML = renderDaySchedule();
  if (title) title.textContent = formatSelectedDate();
}

function showAddSessionModal() {
  const dateStr = formatDateStr(selectedDate);
  const content = `
    <div class="input-group" style="margin-bottom: 16px;">
      <label>Date</label>
      <input type="date" id="session-date" class="input-field" value="${dateStr}">
    </div>
    <div style="display: flex; gap: 12px; margin-bottom: 16px;">
      <div class="input-group" style="flex: 1;">
        <label>Start Time</label>
        <input type="time" id="session-start" class="input-field" value="09:00">
      </div>
      <div class="input-group" style="flex: 1;">
        <label>End Time</label>
        <input type="time" id="session-end" class="input-field" value="10:30">
      </div>
    </div>
    <div class="input-group" style="margin-bottom: 16px;">
      <label>Subject</label>
      <input type="text" id="session-subject" class="input-field" placeholder="e.g., Data Structures">
    </div>
    <div class="input-group" style="margin-bottom: 16px;">
      <label>Topic</label>
      <input type="text" id="session-topic" class="input-field" placeholder="e.g., Trees & Graphs">
    </div>
    <div class="input-group">
      <label>Activity Type</label>
      <select id="session-type" class="input-field">
        <option>Video Lecture</option>
        <option>PYQ Practice</option>
        <option>Practice Questions</option>
        <option>Revision</option>
        <option>Mock Test</option>
      </select>
    </div>
  `;

  showModal('Add Study Session', content, [
    { id: 'save', label: 'Add Session', class: 'btn-primary', handler: () => saveSession() }
  ]);
}

async function saveSession() {
  const date = document.getElementById('session-date')?.value;
  const startTime = document.getElementById('session-start')?.value;
  const endTime = document.getElementById('session-end')?.value;
  const subject = document.getElementById('session-subject')?.value?.trim();
  const topic = document.getElementById('session-topic')?.value?.trim();
  const type = document.getElementById('session-type')?.value;

  if (!date) {
    showToast('Please select a date', 'error');
    return;
  }
  if (!subject || !topic) {
    showToast('Please fill in all fields', 'error');
    return;
  }
  if (!startTime || !endTime) {
    showToast('Please set start and end times', 'error');
    return;
  }
  if (startTime >= endTime) {
    showToast('End time must be after start time', 'error');
    return;
  }

  const newPlan = {
    id: 'plan-' + Date.now(),
    date, startTime, endTime, subject, topic, type, completed: false
  };

  try {
    const user = getCurrentUserData();
    await saveStudyPlan(user?.id || 'demo', newPlan);
    allPlans.push(newPlan);
    showToast('Study session added!', 'success');
    updateCalendar();
    updateDayView();
  } catch (err) {
    console.error('Save session error:', err);
    showToast('Could not save session. Please try again.', 'error');
  }
}
