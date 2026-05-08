// Student Login page
import { loginWithEmail, registerWithEmail, getRoleHome } from '../utils/auth.js';
import { getCourses, requestEnrollment } from '../utils/db.js';
import { showToast, escapeHtml } from '../utils/ui.js';
import { router } from '../router.js';

let isRegisterMode = false;
let availableCourses = [];

export async function renderLogin() {
  const app = document.getElementById('app');
  // Render UI immediately. Courses are only used in register mode for the
  // checkbox list — fetch them in the background and inject when ready.
  availableCourses = [];

  app.innerHTML = `
    <div class="login-page">
      <div class="login-hero">
        <div class="login-hero-content">
          <div class="login-hero-icon">📖</div>
          <h1>Track Your Exam Preparation Journey</h1>
          <p>Monitor your study progress, maintain streaks, track syllabus completion, and achieve your goals with EPT Preparation Monitor.</p>
        </div>
      </div>
      <div class="login-form-side">
        <div class="login-form-container">
          <div class="login-brand">
            <div class="login-brand-logo">📖</div>
            <div class="login-brand-name">EPT Monitor</div>
          </div>

          <h2 class="login-title" id="form-title">Student Login</h2>
          <p class="login-subtitle" id="form-subtitle">Sign in to continue your preparation</p>

          <form class="login-form" id="auth-form">
            <div class="input-group" id="name-group" style="display: none;">
              <label for="name-input">Full Name</label>
              <input type="text" id="name-input" class="input-field" placeholder="Enter your full name">
            </div>
            <div class="input-group">
              <label for="email-input">Email</label>
              <input type="email" id="email-input" class="input-field" placeholder="Enter your email" required>
            </div>
            <div class="input-group">
              <label for="password-input">Password</label>
              <input type="password" id="password-input" class="input-field" placeholder="Enter your password" required>
            </div>

            <!-- Course selection (register mode only) — single course at signup;
                 additional enrollments can be requested later from Settings. -->
            <div class="input-group" id="course-select-group" style="display: none;">
              <label for="course-select">Select Course <span style="font:var(--font-label-sm);color:var(--on-surface-variant);">(you can request more later)</span></label>
              <select id="course-select" class="input-field">
                <option value="">Loading courses…</option>
              </select>
            </div>

            <div class="login-actions">
              <button type="submit" class="btn btn-primary btn-lg" id="submit-btn">Sign In</button>
            </div>
          </form>

          <div class="login-footer" id="auth-footer">
            Don't have an account? <a href="javascript:void(0)" id="toggle-auth">Create Account</a>
          </div>
        </div>
      </div>
    </div>
  `;

  isRegisterMode = false;
  initLoginEvents();

  // Background fetch courses; populate dropdown when they arrive.
  getCourses().then(courses => {
    availableCourses = courses || [];
    const select = document.getElementById('course-select');
    if (!select) return;
    select.innerHTML = `
      <option value="">Choose a course…</option>
      ${availableCourses.map(c => `
        <option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}${c.description ? ' — ' + escapeHtml(c.description) : ''}</option>
      `).join('')}
    `;
  }).catch(() => {
    const select = document.getElementById('course-select');
    if (select) select.innerHTML = '<option value="">Could not load courses</option>';
  });
}

function initLoginEvents() {
  document.getElementById('toggle-auth')?.addEventListener('click', toggleAuthMode);
  document.getElementById('auth-form')?.addEventListener('submit', handleSubmit);
}

function toggleAuthMode() {
  isRegisterMode = !isRegisterMode;
  applyAuthMode();
}

function applyAuthMode() {
  const title = document.getElementById('form-title');
  const subtitle = document.getElementById('form-subtitle');
  const nameGroup = document.getElementById('name-group');
  const courseGroup = document.getElementById('course-select-group');
  const submitBtn = document.getElementById('submit-btn');
  const footer = document.getElementById('auth-footer');

  if (isRegisterMode) {
    title.textContent = 'Create Account';
    subtitle.textContent = 'Start your preparation journey';
    nameGroup.style.display = 'flex';
    courseGroup.style.display = 'flex';
    submitBtn.textContent = 'Create Account';
    footer.innerHTML = 'Already have an account? <a href="javascript:void(0)" id="toggle-auth">Sign In</a>';
  } else {
    title.textContent = 'Student Login';
    subtitle.textContent = 'Sign in to continue your preparation';
    nameGroup.style.display = 'none';
    courseGroup.style.display = 'none';
    submitBtn.textContent = 'Sign In';
    footer.innerHTML = 'Don\'t have an account? <a href="javascript:void(0)" id="toggle-auth">Create Account</a>';
  }

  document.getElementById('toggle-auth')?.addEventListener('click', toggleAuthMode);
}

async function handleSubmit(e) {
  e.preventDefault();
  const email = document.getElementById('email-input').value;
  const password = document.getElementById('password-input').value;
  const submitBtn = document.getElementById('submit-btn');

  submitBtn.disabled = true;
  submitBtn.innerHTML = '<div class="spinner spinner-sm"></div>';

  let result;
  let signupToast;
  if (isRegisterMode) {
    const name = document.getElementById('name-input').value;
    if (!name) {
      showToast('Please enter your name', 'error');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Create Account';
      return;
    }
    const courseId = document.getElementById('course-select').value;
    if (!courseId) {
      showToast('Please select a course', 'error');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Create Account';
      return;
    }
    result = await registerWithEmail(email, password, name, [courseId]);
    if (result.success) {
      const userId = result.user?.id || result.user?.uid;
      // First course at signup is auto-approved by the backend.
      if (userId) await requestEnrollment(userId, courseId);
      signupToast = 'Account created! You can request additional courses from Settings.';
    }
  } else {
    result = await loginWithEmail(email, password);
  }

  if (result.success) {
    showToast(isRegisterMode ? signupToast : 'Welcome back!', 'success');
    setTimeout(() => {
      router.navigate(getRoleHome());
    }, 500);
  } else {
    showToast(result.error, 'error');
    submitBtn.disabled = false;
    submitBtn.textContent = isRegisterMode ? 'Create Account' : 'Sign In';
  }
}

