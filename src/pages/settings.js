// Settings page
import { renderSidebar, initSidebarEvents } from '../components/sidebar.js';
import { getCurrentUserData, setCurrentUserData, isAdmin } from '../utils/auth.js';
import {
  updateUserProfile, updateUserSettings, getCourses,
  getStudentEnrollments, requestEnrollment, withdrawEnrollment,
  getAllStudents, saveCourse, getDefaultActivities
} from '../utils/db.js';
import { showToast, showModal, applyTheme, loadTheme, escapeHtml } from '../utils/ui.js';

// Admin "default activities per course" editor state (module-scoped so the
// event handlers can mutate the working list between re-renders).
let adminCourses = [];
let daCourseId = '';
let daActivities = [];

export async function renderSettings() {
  const app = document.getElementById('app');
  const user = getCurrentUserData();
  const settings = user?.settings || {};
  const currentTheme = loadTheme();
  const adm = isAdmin();
  const std = !adm;

  const allCourses = await getCourses();
  adminCourses = allCourses;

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
          <div class="input-group">
            <label>Phone Number</label>
            <input type="tel" id="settings-phone" class="input-field" value="${escapeHtml(user?.phone || '')}" placeholder="e.g., 9876543210">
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
  const myEnrollments = await getStudentEnrollments(user?.id || '');
  const enrolledIds = new Set(myEnrollments.filter(e => e.status === 'approved').map(e => e.courseId));
  const enrolled = allCourses.filter(c => enrolledIds.has(c.id));
  const available = allCourses.filter(c => !enrolledIds.has(c.id));

  return `
    ${renderProfileSection(user, { showIdentifiers: true })}

    <!-- My Courses -->
    <div class="settings-section">
      <h3 class="settings-section-title">My Courses</h3>
      <div style="font:var(--font-label-sm);color:var(--on-surface-variant);margin-bottom:var(--space-md);">
        You're enrolled in these courses. You can join additional ones or leave one any time.
      </div>
      <div class="enrollment-list" style="display:flex;flex-direction:column;gap:var(--space-sm);">
        ${enrolled.length > 0 ? enrolled.map(c => `
          <div class="enrollment-item" style="display:flex;align-items:center;justify-content:space-between;gap:var(--space-md);padding:var(--space-sm) var(--space-md);background:var(--surface-container);border-radius:8px;flex-wrap:wrap;">
            <div style="min-width:0;flex:1;">
              <div style="font:var(--font-label-lg);color:var(--on-surface);">${escapeHtml(c.name)}</div>
              <div style="font:var(--font-label-sm);color:var(--on-surface-variant);">${escapeHtml(c.description || '')}</div>
            </div>
            <div style="display:flex;align-items:center;gap:var(--space-sm);flex-shrink:0;">
              <span class="badge badge-success">Enrolled</span>
              <button class="btn btn-ghost btn-sm unenroll-course-btn"
                      data-course-id="${escapeHtml(c.id)}"
                      data-course-name="${escapeHtml(c.name)}"
                      style="color:var(--danger);">Unenroll</button>
            </div>
          </div>
        `).join('') : '<div style="font:var(--font-body-md);color:var(--on-surface-variant);">No courses yet.</div>'}
      </div>

      ${available.length > 0 ? `
        <div style="margin-top:var(--space-lg);padding-top:var(--space-lg);border-top:1px solid var(--outline-variant);">
          <div style="font:var(--font-label-lg);color:var(--on-surface);margin-bottom:var(--space-md);">Enroll in Another Course</div>
          <div style="display:flex;flex-direction:column;gap:var(--space-sm);">
            ${available.map(c => `
              <div class="enrollment-item" style="display:flex;align-items:center;justify-content:space-between;padding:var(--space-sm) var(--space-md);background:var(--surface-container);border-radius:8px;">
                <div>
                  <div style="font:var(--font-label-lg);color:var(--on-surface);">${escapeHtml(c.name)}</div>
                  <div style="font:var(--font-label-sm);color:var(--on-surface-variant);">${escapeHtml(c.description || '')}</div>
                </div>
                <button class="btn btn-primary btn-sm enroll-course-btn" data-course-id="${escapeHtml(c.id)}">Enroll</button>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}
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

    <!-- Default Activities per Course -->
    <div class="settings-section">
      <h3 class="settings-section-title">Default Activities per Course</h3>
      <div style="font:var(--font-label-sm);color:var(--on-surface-variant);margin-bottom:var(--space-md);">
        This activity template applies to <strong>every subject in the course</strong> — existing subjects and student copies are
        updated when you save, and new subjects start from it. Points already scored are kept for activities that stay.
      </div>
      ${allCourses.length === 0 ? `
        <div style="font:var(--font-body-md);color:var(--on-surface-variant);">Create a course first to configure its default activities.</div>
      ` : `
        <div class="input-group" style="margin-bottom:var(--space-md);max-width:320px;">
          <label>Course</label>
          <select id="da-course-select" class="input-field">
            ${allCourses.map(c => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`).join('')}
          </select>
        </div>
        <div id="da-editor"></div>
        <div style="display:flex;gap:var(--space-sm);margin-top:var(--space-sm);flex-wrap:wrap;">
          <button class="btn btn-secondary btn-sm" id="da-add-btn">+ Add Activity</button>
          <button class="btn btn-primary btn-sm" id="da-save-btn">Save Default Activities</button>
        </div>
      `}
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
    try {
      if (isAdmin()) await saveAdminSettings(user);
      else await saveStudentSettings(user);
      showToast('Settings saved successfully!', 'success');
    } catch (err) {
      console.error('Save settings error:', err);
      showToast('Could not save settings. Please try again.', 'error');
    }
  });
}

function initStudentEvents() {
  // Study hours slider
  const slider = document.getElementById('study-hours-slider');
  const hoursValue = document.getElementById('study-hours-value');
  slider?.addEventListener('input', () => {
    hoursValue.textContent = slider.value + ' hrs';
  });

  // Enroll in additional course
  document.querySelectorAll('.enroll-course-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const courseId = btn.dataset.courseId;
      const user = getCurrentUserData();
      btn.disabled = true;
      btn.textContent = 'Enrolling…';
      try {
        const res = await requestEnrollment(user?.id || '', courseId);
        if (res?.success) {
          showToast('Enrolled!', 'success');
          renderSettings();
        } else {
          showToast(res?.error || 'Could not enroll', 'error');
          btn.disabled = false;
          btn.textContent = 'Enroll';
        }
      } catch (err) {
        console.error('Enrollment error:', err);
        showToast('Enrollment failed. Please try again.', 'error');
        btn.disabled = false;
        btn.textContent = 'Enroll';
      }
    });
  });

  // Unenroll from a course
  document.querySelectorAll('.unenroll-course-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const courseId = btn.dataset.courseId;
      const courseName = btn.dataset.courseName || 'this course';
      showModal(
        `Unenroll from ${courseName}?`,
        `<div style="font:var(--font-body-md);color:var(--on-surface-variant);">
           It will disappear from your progress updates, stats and rankings.
           Your recorded points are kept — enroll again later and you'll pick up
           where you left off.
         </div>`,
        [
          { id: 'cancel', label: 'Stay enrolled', class: 'btn-secondary' },
          { id: 'confirm', label: 'Unenroll', class: 'btn-primary', handler: () => doUnenroll(btn, courseId, courseName) },
        ]
      );
    });
  });
}

async function doUnenroll(btn, courseId, courseName) {
  const user = getCurrentUserData();
  btn.disabled = true;
  btn.textContent = 'Leaving…';
  try {
    const res = await withdrawEnrollment(user?.id || '', courseId);
    if (res?.success) {
      showToast(`Unenrolled from ${courseName}`, 'success');
      await renderSettings();
      return;
    }
    showToast(res?.error || 'Could not unenroll', 'error');
  } catch (err) {
    console.error('Unenroll error:', err);
    showToast('Could not unenroll. Please try again.', 'error');
  }
  btn.disabled = false;
  btn.textContent = 'Unenroll';
}

function initAdminEvents() {
  // Resolve async student count
  getAllStudents().then(list => {
    const el = document.getElementById('admin-student-count');
    if (el) el.textContent = String(list.length);
  });

  // Default-activities-per-course editor
  const daSelect = document.getElementById('da-course-select');
  if (daSelect) {
    daCourseId = daSelect.value || (adminCourses[0]?.id || '');
    daActivities = daTemplateFor(daCourseId);
    renderDaEditor();

    daSelect.addEventListener('change', () => {
      daCourseId = daSelect.value;
      daActivities = daTemplateFor(daCourseId);
      renderDaEditor();
    });
    document.getElementById('da-add-btn')?.addEventListener('click', () => {
      daActivities.push({ id: '', label: '', max: 10 });
      renderDaEditor();
    });
    document.getElementById('da-save-btn')?.addEventListener('click', saveDefaultActivities);
  }
}

// Build a working copy of a course's default activities (or the global
// default set when the course has none configured yet).
function daTemplateFor(courseId) {
  const c = adminCourses.find(x => x.id === courseId);
  const list = (c?.defaultActivities?.length ? c.defaultActivities : getDefaultActivities());
  // Carry the existing id through the editor: propagation matches activities by
  // id, so keeping it means renaming a label preserves students' points.
  return list.map(a => ({ id: a.id || '', label: a.label || '', max: Number(a.max) || 1 }));
}

function renderDaEditor() {
  const box = document.getElementById('da-editor');
  if (!box) return;
  box.innerHTML = daActivities.length === 0
    ? `<div style="font:var(--font-label-sm);color:var(--on-surface-variant);padding:var(--space-sm) 0;">No activities yet — add at least one before saving.</div>`
    : daActivities.map((a, i) => `
      <div class="da-row" style="display:flex;gap:var(--space-sm);align-items:center;margin-bottom:var(--space-sm);">
        <input type="text" class="input-field da-label" data-idx="${i}" value="${escapeHtml(a.label)}" placeholder="Activity label" maxlength="60" style="flex:1;min-width:0;">
        <input type="number" class="input-field da-max" data-idx="${i}" value="${Number(a.max) || 1}" min="1" max="100" style="width:90px;">
        <button class="btn btn-ghost btn-sm da-remove-btn" data-idx="${i}" style="color:var(--danger);" title="Remove">✕</button>
      </div>
    `).join('');

  box.querySelectorAll('.da-label').forEach(inp => inp.addEventListener('input', () => {
    const i = Number(inp.dataset.idx);
    if (daActivities[i]) daActivities[i].label = inp.value;
  }));
  box.querySelectorAll('.da-max').forEach(inp => inp.addEventListener('input', () => {
    const i = Number(inp.dataset.idx);
    if (daActivities[i]) daActivities[i].max = parseInt(inp.value) || 1;
  }));
  box.querySelectorAll('.da-remove-btn').forEach(btn => btn.addEventListener('click', () => {
    const i = Number(btn.dataset.idx);
    daActivities.splice(i, 1);
    renderDaEditor();
  }));
}

async function saveDefaultActivities() {
  const course = adminCourses.find(c => c.id === daCourseId);
  if (!course) { showToast('Select a course first', 'error'); return; }

  const cleaned = [];
  for (const a of daActivities) {
    const label = String(a.label || '').trim();
    const max = Number(a.max);
    if (!label) { showToast('Every activity needs a label', 'error'); return; }
    if (!Number.isFinite(max) || max < 1 || max > 100) { showToast('Max points must be between 1 and 100', 'error'); return; }
    cleaned.push({ ...(a.id ? { id: a.id } : {}), label, max: Math.round(max) });
  }
  if (cleaned.length === 0) { showToast('Add at least one activity', 'error'); return; }

  const previous = (course.defaultActivities?.length ? course.defaultActivities : getDefaultActivities());
  const removed = previous.filter(p => p.id && !cleaned.some(c => c.id === p.id));
  const lowered = cleaned.filter(c => {
    const before = previous.find(p => p.id === c.id);
    return before && c.max < Number(before.max);
  });

  const warnings = [
    ...removed.map(a => `“${escapeHtml(a.label)}” will be removed from every subject, along with the points students scored in it.`),
    ...lowered.map(a => `“${escapeHtml(a.label)}” drops to ${a.max} points — students above that are capped.`),
  ];

  showModal(
    `Apply to all subjects in ${course.name}?`,
    `<div style="font:var(--font-body-md);color:var(--on-surface-variant);">
       This replaces the activity list on <strong>every subject in this course</strong> — the course
       templates and each student's copy. Points already scored are kept for activities that stay.
     </div>
     ${warnings.length ? `<ul style="margin:var(--space-md) 0 0;padding-left:var(--space-lg);font:var(--font-label-sm);color:var(--danger);">
       ${warnings.map(w => `<li style="margin-bottom:var(--space-xs);">${w}</li>`).join('')}
     </ul>` : ''}`,
    [
      { id: 'cancel', label: 'Cancel', class: 'btn-secondary' },
      { id: 'apply', label: 'Apply to all', class: 'btn-primary', handler: () => applyDefaultActivities(course, cleaned) },
    ]
  );
}

async function applyDefaultActivities(course, cleaned) {
  const btn = document.getElementById('da-save-btn');
  if (btn) { btn.disabled = true; btn.textContent = 'Applying…'; }

  const res = await saveCourse({
    id: course.id,
    name: course.name,
    description: course.description || course.name,
    threshold: Number(course.threshold) || 100,
    defaultActivities: cleaned,
    // Explicit reinitialise: rewrite every existing subject in the course now.
    // Without this the template would only seed subjects created later.
    applyToExisting: true,
  });

  if (btn) { btn.disabled = false; btn.textContent = 'Save Default Activities'; }

  if (res?.success) {
    // Re-read the course so the editor picks up the ids the server assigned to
    // new activities — the next save then matches them instead of re-slugging.
    course.defaultActivities = cleaned;
    const fresh = (await getCourses()).find(c => c.id === course.id);
    if (fresh) Object.assign(course, fresh);
    if (daCourseId === course.id) {
      daActivities = daTemplateFor(course.id);
      renderDaEditor();
    }
    const n = Number(res?.propagated?.subjects) || 0;
    showToast(n > 0 ? `Applied to ${n} subject${n === 1 ? '' : 's'} in ${course.name}` : 'Default activities saved', 'success');
  } else {
    showToast(res?.error || 'Could not save default activities', 'error');
  }
}

// ============================================================
// SAVE HANDLERS
// ============================================================
async function saveStudentSettings(user) {
  const updatedProfile = {
    name: document.getElementById('settings-name')?.value || user.name,
    phone: document.getElementById('settings-phone')?.value?.trim() || '',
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
    errorReports: document.getElementById('error-reports-toggle')?.checked ?? true,
  };
  await updateUserProfile(user.id, updatedProfile);
  await updateUserSettings(user.id, updatedSettings);
  setCurrentUserData({ ...user, ...updatedProfile, settings: updatedSettings });
}
