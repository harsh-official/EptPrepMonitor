// Settings page
import { renderSidebar, initSidebarEvents } from '../components/sidebar.js';
import { getCurrentUserData, setCurrentUserData, isAdmin } from '../utils/auth.js';
import {
  updateUserProfile, updateUserSettings, getCourses,
  getThreshold, setThreshold, getAllStudents
} from '../utils/db.js';
import { showToast, applyTheme, loadTheme, escapeHtml } from '../utils/ui.js';

export async function renderSettings() {
  const app = document.getElementById('app');
  const user = getCurrentUserData();
  const settings = user?.settings || {};
  const currentTheme = loadTheme();
  const adm = isAdmin();
  const std = !adm;

  const allCourses = await getCourses();

  let body = '';
  if (std) {
    body = await renderStudentSettings(user, settings, currentTheme, allCourses);
  } else {
    body = await renderAdminSettings(user, settings, currentTheme, allCourses);
  }

  app.innerHTML = `
    <div class="app-layout">
      ${renderSidebar('settings')}
      <main class="main-content">
        <div class="page-header">
          <h1 class="page-title">Settings</h1>
        </div>
        ${body}
        <div style="display: flex; justify-content: flex-end; margin-top: var(--space-lg);">
          <button class="btn btn-primary btn-lg" id="save-settings-btn">Save Changes</button>
        </div>
      </main>
    </div>
  `;

  initSidebarEvents();
  if (std) initStudentEvents();
  else initAdminEvents();
  initSharedEvents();
}

// ============================================================
// PROFILE (shared shell — different fields per role)
// ============================================================
function renderProfileSection(user, { showIdentifiers }) {
  const initials = escapeHtml((user?.name || 'U').split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2));
  return `
    <div class="settings-section">
      <h3 class="settings-section-title">Profile</h3>
      <div style="display: flex; align-items: center; gap: var(--space-xl); margin-bottom: var(--space-lg);">
        <div class="sidebar-avatar" style="width: 72px; height: 72px; font-size: 1.5rem;">${initials}</div>
        <div style="flex: 1;">
          <div class="input-group" style="margin-bottom: 12px;">
            <label>Full Name</label>
            <input type="text" id="settings-name" class="input-field" value="${escapeHtml(user?.name || '')}">
          </div>
          ${showIdentifiers ? `
          <div style="display: flex; gap: 12px;">
            <div class="input-group" style="flex: 1;">
              <label>Roll No</label>
              <input type="text" id="settings-rollno" class="input-field" value="${escapeHtml(user?.rollNo || '')}">
            </div>
            <div class="input-group" style="flex: 1;">
              <label>Enrollment No</label>
              <input type="text" id="settings-enrollment" class="input-field" value="${escapeHtml(user?.enrollmentNo || '')}">
            </div>
          </div>
          ` : ''}
        </div>
      </div>
      <div class="input-group">
        <label>Email</label>
        <input type="email" class="input-field" value="${escapeHtml(user?.email || '')}" disabled style="opacity: 0.6;">
      </div>
    </div>
  `;
}

function renderAppearanceSection(currentTheme) {
  return `
    <div class="settings-section">
      <h3 class="settings-section-title">Appearance</h3>
      <div class="settings-row">
        <div class="settings-label">
          <div class="settings-label-text">Theme</div>
          <div class="settings-label-desc">Switch between dark and light mode</div>
        </div>
        <div class="settings-control">
          <span style="font: var(--font-label-md); color: var(--on-surface-variant);">☀️ Light</span>
          <label class="toggle">
            <input type="checkbox" id="theme-toggle" ${currentTheme === 'dark' ? 'checked' : ''}>
            <span class="toggle-slider"></span>
          </label>
          <span style="font: var(--font-label-md); color: var(--on-surface-variant);">🌙 Dark</span>
        </div>
      </div>
    </div>
  `;
}

// ============================================================
// STUDENT SETTINGS
// ============================================================
async function renderStudentSettings(user, settings, currentTheme, allCourses) {
  return `
    ${renderProfileSection(user, { showIdentifiers: true })}

    <!-- Study Preferences -->
    <div class="settings-section">
      <h3 class="settings-section-title">Study Preferences</h3>
      <div class="settings-row">
        <div class="settings-label">
          <div class="settings-label-text">Daily Study Goal</div>
          <div class="settings-label-desc">Set your target study hours per day</div>
        </div>
        <div class="settings-control">
          <span id="study-hours-value" style="font: var(--font-label-lg); color: var(--primary); min-width: 50px; text-align: right;">${settings.dailyStudyHours || 6} hrs</span>
          <input type="range" class="slider" id="study-hours-slider" min="1" max="12" value="${settings.dailyStudyHours || 6}">
        </div>
      </div>
      <div class="settings-row">
        <div class="settings-label">
          <div class="settings-label-text">Preferred Study Time</div>
          <div class="settings-label-desc">When do you study best?</div>
        </div>
        <div class="settings-control">
          <select id="study-time-pref" class="input-field" style="width: 160px;">
            <option value="morning" ${settings.preferredTime === 'morning' ? 'selected' : ''}>Morning</option>
            <option value="afternoon" ${settings.preferredTime === 'afternoon' ? 'selected' : ''}>Afternoon</option>
            <option value="evening" ${settings.preferredTime === 'evening' ? 'selected' : ''}>Evening</option>
            <option value="night" ${settings.preferredTime === 'night' ? 'selected' : ''}>Night</option>
          </select>
        </div>
      </div>
    </div>

    ${renderAppearanceSection(currentTheme)}

    <!-- Notifications & Reminders -->
    <div class="settings-section">
      <h3 class="settings-section-title">Notifications & Reminders</h3>
      <div class="settings-row">
        <div class="settings-label">
          <div class="settings-label-text">Daily Study Reminder</div>
          <div class="settings-label-desc">Get notified to start studying</div>
        </div>
        <div class="settings-control">
          <input type="time" id="reminder-time" class="input-field" value="${settings.reminderTime || '08:00'}" style="width: 120px;">
          <label class="toggle">
            <input type="checkbox" id="daily-reminder-toggle" ${settings.dailyReminder !== false ? 'checked' : ''}>
            <span class="toggle-slider"></span>
          </label>
        </div>
      </div>
      <div class="settings-row">
        <div class="settings-label">
          <div class="settings-label-text">Revision Reminder</div>
          <div class="settings-label-desc">Remind to revise completed topics</div>
        </div>
        <div class="settings-control">
          <label class="toggle">
            <input type="checkbox" id="revision-reminder-toggle" ${settings.revisionReminder !== false ? 'checked' : ''}>
            <span class="toggle-slider"></span>
          </label>
        </div>
      </div>
      <div class="settings-row">
        <div class="settings-label">
          <div class="settings-label-text">Streak Alert</div>
          <div class="settings-label-desc">Alert if you haven't studied by evening</div>
        </div>
        <div class="settings-control">
          <label class="toggle">
            <input type="checkbox" id="streak-alert-toggle" ${settings.streakAlert !== false ? 'checked' : ''}>
            <span class="toggle-slider"></span>
          </label>
        </div>
      </div>
      <div class="settings-row">
        <div class="settings-label">
          <div class="settings-label-text">Weekly Progress Report</div>
          <div class="settings-label-desc">Receive a weekly summary of your progress</div>
        </div>
        <div class="settings-control">
          <label class="toggle">
            <input type="checkbox" id="weekly-report-toggle" ${settings.weeklyReport !== false ? 'checked' : ''}>
            <span class="toggle-slider"></span>
          </label>
        </div>
      </div>
    </div>

  `;
}

// ============================================================
// FACULTY SETTINGS
// ============================================================
// ============================================================
// ADMIN SETTINGS
// ============================================================
async function renderAdminSettings(user, settings, currentTheme, allCourses) {
  const threshold = getThreshold();

  return `
    ${renderProfileSection(user, { showIdentifiers: false })}

    <!-- Platform Overview -->
    <div class="settings-section">
      <h3 class="settings-section-title">Platform Overview</h3>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:var(--space-md);">
        <div class="stat-card" style="padding:var(--space-md);">
          <div class="stat-card-value">${allCourses.length}</div>
          <div class="stat-card-label">Courses</div>
        </div>
        <div class="stat-card" style="padding:var(--space-md);">
          <div class="stat-card-value" id="admin-student-count">—</div>
          <div class="stat-card-label">Students</div>
        </div>
      </div>
    </div>

    <!-- Platform Configuration -->
    <div class="settings-section">
      <h3 class="settings-section-title">Platform Configuration</h3>
      <div class="settings-row">
        <div class="settings-label">
          <div class="settings-label-text">Minimum Points Threshold</div>
          <div class="settings-label-desc">Students below this total are flagged as at-risk</div>
        </div>
        <div class="settings-control">
          <span id="threshold-value" style="font: var(--font-label-lg); color: var(--primary); min-width: 60px; text-align: right;">${threshold} pts</span>
          <input type="range" class="slider" id="threshold-slider" min="0" max="240" step="10" value="${threshold}">
        </div>
      </div>
    </div>

    ${renderAppearanceSection(currentTheme)}

    <!-- Notifications -->
    <div class="settings-section">
      <h3 class="settings-section-title">Notifications</h3>
      <div class="settings-row">
        <div class="settings-label">
          <div class="settings-label-text">Admin Daily Digest</div>
          <div class="settings-label-desc">Daily summary of platform activity</div>
        </div>
        <div class="settings-control">
          <label class="toggle">
            <input type="checkbox" id="admin-digest-toggle" ${settings.adminDigest !== false ? 'checked' : ''}>
            <span class="toggle-slider"></span>
          </label>
        </div>
      </div>
      <div class="settings-row">
        <div class="settings-label">
          <div class="settings-label-text">Error & Audit Reports</div>
          <div class="settings-label-desc">Receive system errors and security events</div>
        </div>
        <div class="settings-control">
          <label class="toggle">
            <input type="checkbox" id="error-reports-toggle" ${settings.errorReports !== false ? 'checked' : ''}>
            <span class="toggle-slider"></span>
          </label>
        </div>
      </div>
    </div>

  `;
}

// ============================================================
// EVENT WIRING
// ============================================================
function initSharedEvents() {
  // Theme toggle — same on all roles
  document.getElementById('theme-toggle')?.addEventListener('change', (e) => {
    const theme = e.target.checked ? 'dark' : 'light';
    applyTheme(theme);
    showToast(`Switched to ${theme} mode`, 'info');
  });

  // Save button — each role has its own save handler
  document.getElementById('save-settings-btn')?.addEventListener('click', async () => {
    const user = getCurrentUserData();
    if (!user) return;
    if (isAdmin()) await saveAdminSettings(user);
    else await saveStudentSettings(user);
    showToast('Settings saved successfully!', 'success');
  });
}

function initStudentEvents() {
  // Study hours slider
  const slider = document.getElementById('study-hours-slider');
  const hoursValue = document.getElementById('study-hours-value');
  slider?.addEventListener('input', () => {
    hoursValue.textContent = slider.value + ' hrs';
  });

}

function initAdminEvents() {
  // Threshold slider preview
  const slider = document.getElementById('threshold-slider');
  const thresholdValue = document.getElementById('threshold-value');
  slider?.addEventListener('input', () => {
    thresholdValue.textContent = slider.value + ' pts';
  });

  // Resolve async student count
  getAllStudents().then(list => {
    const el = document.getElementById('admin-student-count');
    if (el) el.textContent = String(list.length);
  });
}

// ============================================================
// SAVE HANDLERS
// ============================================================
async function saveStudentSettings(user) {
  const updatedProfile = {
    name: document.getElementById('settings-name')?.value || user.name,
    rollNo: document.getElementById('settings-rollno')?.value || '',
    enrollmentNo: document.getElementById('settings-enrollment')?.value || '',
  };
  const updatedSettings = {
    dailyStudyHours: parseInt(document.getElementById('study-hours-slider')?.value) || 6,
    preferredTime: document.getElementById('study-time-pref')?.value || 'morning',
    theme: document.getElementById('theme-toggle')?.checked ? 'dark' : 'light',
    dailyReminder: document.getElementById('daily-reminder-toggle')?.checked ?? true,
    reminderTime: document.getElementById('reminder-time')?.value || '08:00',
    revisionReminder: document.getElementById('revision-reminder-toggle')?.checked ?? true,
    streakAlert: document.getElementById('streak-alert-toggle')?.checked ?? true,
    weeklyReport: document.getElementById('weekly-report-toggle')?.checked ?? true,
  };
  await updateUserProfile(user.id, updatedProfile);
  await updateUserSettings(user.id, updatedSettings);
  setCurrentUserData({ ...user, ...updatedProfile, settings: updatedSettings });
}

async function saveAdminSettings(user) {
  const updatedProfile = {
    name: document.getElementById('settings-name')?.value || user.name,
  };
  const updatedSettings = {
    ...(user.settings || {}),
    theme: document.getElementById('theme-toggle')?.checked ? 'dark' : 'light',
    adminDigest: document.getElementById('admin-digest-toggle')?.checked ?? true,
    enrollmentAlert: document.getElementById('enrollment-alert-toggle')?.checked ?? true,
    errorReports: document.getElementById('error-reports-toggle')?.checked ?? true,
  };
  const newThreshold = parseInt(document.getElementById('threshold-slider')?.value);
  if (!Number.isNaN(newThreshold)) setThreshold(newThreshold);

  await updateUserProfile(user.id, updatedProfile);
  await updateUserSettings(user.id, updatedSettings);
  setCurrentUserData({ ...user, ...updatedProfile, settings: updatedSettings });
}
