// Staff Portal — unified entry point for admin and faculty
import { loginWithEmail, logout, setCurrentUserData, getCurrentUserData, getRoleHome } from '../utils/auth.js';
import { showToast } from '../utils/ui.js';
import { router } from '../router.js';

export function renderAdminLogin() {
  const app = document.getElementById('app');

  app.innerHTML = `
    <div class="login-page">
      <div class="login-hero" style="background: linear-gradient(135deg, var(--surface-container) 0%, var(--primary-container) 50%, var(--surface-dim) 100%);">
        <div class="login-hero-content">
          <div class="login-hero-icon" style="font-size: 3rem;">&#128737;</div>
          <h1>Staff Portal</h1>
          <p>Admin and faculty access to EPT Preparation Monitor. Manage courses, subjects, students, and progress.</p>
        </div>
      </div>
      <div class="login-form-side">
        <div class="login-form-container">
          <div class="login-brand">
            <div class="login-brand-logo">&#128737;</div>
            <div class="login-brand-name">EPT Staff</div>
          </div>

          <h2 class="login-title">Staff Sign In</h2>
          <p class="login-subtitle">Admin or faculty credentials</p>

          <form class="login-form" id="admin-auth-form">
            <div class="input-group">
              <label for="admin-email-input">Email</label>
              <input type="email" id="admin-email-input" class="input-field" placeholder="you@ept.com" required>
            </div>
            <div class="input-group">
              <label for="admin-password-input">Password</label>
              <input type="password" id="admin-password-input" class="input-field" placeholder="Enter password" required>
            </div>

            <div class="login-actions">
              <button type="submit" class="btn btn-primary btn-lg" id="admin-submit-btn" style="width:100%;">Sign In</button>
            </div>
          </form>

          <div class="login-divider" style="margin-top: 20px;">try demo</div>
          <div style="display:flex;gap:8px;margin-top: 12px;">
            <button type="button" class="btn btn-secondary" style="flex:1" id="demo-admin-btn">Demo Admin</button>
            <button type="button" class="btn btn-secondary" style="flex:1" id="demo-faculty-btn">Demo Faculty</button>
          </div>

          <div class="login-footer" style="margin-top: 24px;">
            <a href="#/login" style="color: var(--primary);">&larr; Back to Student Login</a>
          </div>
        </div>
      </div>
    </div>
  `;

  initAdminLoginEvents();
}

function initAdminLoginEvents() {
  document.getElementById('admin-auth-form')?.addEventListener('submit', handleAdminSubmit);
  document.getElementById('demo-admin-btn')?.addEventListener('click', handleDemoAdminLogin);
  document.getElementById('demo-faculty-btn')?.addEventListener('click', handleDemoFacultyLogin);
}

async function handleAdminSubmit(e) {
  e.preventDefault();
  const email = document.getElementById('admin-email-input').value;
  const password = document.getElementById('admin-password-input').value;
  const submitBtn = document.getElementById('admin-submit-btn');

  submitBtn.disabled = true;
  submitBtn.innerHTML = '<div class="spinner spinner-sm"></div>';

  const result = await loginWithEmail(email, password);

  if (result.success) {
    // Defense in depth: a student who somehow authenticates here gets rejected
    // with a generic error so the portal can't double as a student entry point.
    const user = getCurrentUserData();
    if (user?.role === 'student') {
      await logout();
      showToast('Invalid credentials', 'error');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Sign In';
      return;
    }
    showToast('Welcome!', 'success');
    setTimeout(() => router.navigate(getRoleHome()), 500);
  } else {
    showToast(result.error, 'error');
    submitBtn.disabled = false;
    submitBtn.textContent = 'Sign In';
  }
}

function handleDemoAdminLogin() {
  const demoData = {
    id: 'a1',
    name: 'Admin User',
    email: 'admin@ept.com',
    role: 'admin',
    courseIds: [],
    rollNo: '',
    enrollmentNo: '',
    settings: {
      dailyStudyHours: 6, theme: 'dark', revisionReminder: true,
      dailyReminder: true, reminderTime: '08:00', streakAlert: true, weeklyReport: true
    },
    streak: { current: 0, longest: 0, lastActive: new Date().toISOString() }
  };
  setCurrentUserData(demoData);
  showToast('Welcome, Admin User!', 'success');
  router.navigate(getRoleHome());
}

function handleDemoFacultyLogin() {
  const demoData = {
    id: 'f1',
    name: 'Prof. Sharma',
    email: 'sharma@ept.com',
    role: 'faculty',
    course: 'GATE CS',
    courseId: 'gate-cs',
    courseIds: ['gate-cs'],
    rollNo: '',
    enrollmentNo: '',
    settings: {
      dailyStudyHours: 6, theme: 'dark', revisionReminder: true,
      dailyReminder: true, reminderTime: '08:00', streakAlert: true, weeklyReport: true
    },
    streak: { current: 0, longest: 0, lastActive: new Date().toISOString() }
  };
  setCurrentUserData(demoData);
  showToast('Welcome, Prof. Sharma!', 'success');
  router.navigate(getRoleHome());
}
