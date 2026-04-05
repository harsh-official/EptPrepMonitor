// Settings page
import { renderSidebar, initSidebarEvents } from '../components/sidebar.js';
import { getCurrentUserData, setCurrentUserData } from '../utils/auth.js';
import { updateUserProfile, updateUserSettings } from '../utils/db.js';
import { showToast, applyTheme, loadTheme } from '../utils/ui.js';

export function renderSettings() {
  const app = document.getElementById('app');
  const user = getCurrentUserData();
  const settings = user?.settings || {};
  const currentTheme = loadTheme();

  app.innerHTML = `
    <div class="app-layout">
      ${renderSidebar('settings')}
      <main class="main-content">
        <div class="page-header">
          <h1 class="page-title">Settings</h1>
        </div>

        <!-- Profile -->
        <div class="settings-section">
          <h3 class="settings-section-title">Profile</h3>
          <div style="display: flex; align-items: center; gap: var(--space-xl); margin-bottom: var(--space-lg);">
            <div class="sidebar-avatar" style="width: 72px; height: 72px; font-size: 1.5rem;">
              ${(user?.name || 'U').split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)}
            </div>
            <div style="flex: 1;">
              <div class="input-group" style="margin-bottom: 12px;">
                <label>Full Name</label>
                <input type="text" id="settings-name" class="input-field" value="${user?.name || ''}">
              </div>
              <div style="display: flex; gap: 12px;">
                <div class="input-group" style="flex: 1;">
                  <label>Roll No</label>
                  <input type="text" id="settings-rollno" class="input-field" value="${user?.rollNo || ''}">
                </div>
                <div class="input-group" style="flex: 1;">
                  <label>Enrollment No</label>
                  <input type="text" id="settings-enrollment" class="input-field" value="${user?.enrollmentNo || ''}">
                </div>
              </div>
            </div>
          </div>
          <div class="input-group">
            <label>Email</label>
            <input type="email" class="input-field" value="${user?.email || ''}" disabled style="opacity: 0.6;">
          </div>
        </div>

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

        <!-- Appearance -->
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

        <!-- Account -->
        <div class="settings-section">
          <h3 class="settings-section-title">Account</h3>
          <div style="display: flex; gap: var(--space-sm); flex-wrap: wrap;">
            <button class="btn btn-secondary" id="change-password-btn">🔒 Change Password</button>
            <button class="btn btn-secondary" id="export-data-btn">📥 Export Data</button>
            <button class="btn btn-danger" id="delete-account-btn">🗑️ Delete Account</button>
          </div>
        </div>

        <div style="display: flex; justify-content: flex-end; margin-top: var(--space-lg);">
          <button class="btn btn-primary btn-lg" id="save-settings-btn">Save Changes</button>
        </div>
      </main>
    </div>
  `;

  initSidebarEvents();
  initSettingsEvents();
}

function initSettingsEvents() {
  // Study hours slider
  const slider = document.getElementById('study-hours-slider');
  const hoursValue = document.getElementById('study-hours-value');
  slider?.addEventListener('input', () => {
    hoursValue.textContent = slider.value + ' hrs';
  });

  // Theme toggle
  document.getElementById('theme-toggle')?.addEventListener('change', (e) => {
    const theme = e.target.checked ? 'dark' : 'light';
    applyTheme(theme);
    showToast(`Switched to ${theme} mode`, 'info');
  });

  // Save settings
  document.getElementById('save-settings-btn')?.addEventListener('click', async () => {
    const user = getCurrentUserData();
    if (!user) return;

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

    // Update local state
    setCurrentUserData({
      ...user,
      ...updatedProfile,
      settings: updatedSettings
    });

    showToast('Settings saved successfully!', 'success');
  });

  // Export data
  document.getElementById('export-data-btn')?.addEventListener('click', () => {
    showToast('Data export started...', 'info');
    // In production, this would generate a JSON/CSV download
  });

  // Delete account
  document.getElementById('delete-account-btn')?.addEventListener('click', () => {
    showToast('Please contact support to delete your account', 'warning');
  });

  // Change password
  document.getElementById('change-password-btn')?.addEventListener('click', () => {
    showToast('Password reset email sent!', 'info');
  });
}
