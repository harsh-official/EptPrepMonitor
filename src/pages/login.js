// Student Login page
import { loginWithEmail, registerWithEmail, loginWithGoogle, setCurrentUserData, getRoleHome } from '../utils/auth.js';
import { getCourses, requestEnrollment } from '../utils/db.js';
import { showToast, escapeHtml } from '../utils/ui.js';
import { router } from '../router.js';

let isRegisterMode = false;
let availableCourses = [];

export async function renderLogin() {
  const app = document.getElementById('app');
  availableCourses = await getCourses();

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

            <!-- Course selection (register mode only) -->
            <div class="input-group" id="course-select-group" style="display: none;">
              <label>Select Courses <span style="font:var(--font-label-sm);color:var(--on-surface-variant);">(requires approval)</span></label>
              <div class="course-checkbox-list">
                ${availableCourses.map(c => `
                  <label class="course-check-item">
                    <input type="checkbox" value="${escapeHtml(c.id)}" class="course-checkbox">
                    <span>${escapeHtml(c.name)}</span>
                    <span style="font:var(--font-label-sm);color:var(--on-surface-variant);">${escapeHtml(c.description)}</span>
                  </label>
                `).join('')}
              </div>
            </div>

            <div class="login-actions">
              <button type="submit" class="btn btn-primary btn-lg" id="submit-btn">Sign In</button>
              <div class="login-divider">or</div>
              <button type="button" class="btn btn-google" id="google-btn">
                <svg width="18" height="18" viewBox="0 0 18 18"><path d="M17.64 9.2a10 10 0 0 0-.15-1.78H9v3.37h4.84a4.14 4.14 0 0 1-1.8 2.71v2.26h2.9A8.78 8.78 0 0 0 17.64 9.2z" fill="#4285F4"/><path d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.9-2.26a5.4 5.4 0 0 1-8.09-2.84H1.04v2.33A9 9 0 0 0 9 18z" fill="#34A853"/><path d="M3.96 10.71a5.4 5.4 0 0 1 0-3.42V4.96H1.04a9 9 0 0 0 0 8.08l2.92-2.33z" fill="#FBBC05"/><path d="M9 3.58c1.32 0 2.5.46 3.44 1.35l2.58-2.58A9 9 0 0 0 1.04 4.96L3.96 7.3A5.36 5.36 0 0 1 9 3.58z" fill="#EA4335"/></svg>
                Sign in with Google
              </button>
            </div>
          </form>

          <div class="login-divider" style="margin-top: 16px;">try demo</div>
          <div style="display: flex; gap: 8px; margin-top: 12px;">
            <button type="button" class="btn btn-secondary" style="flex:1" id="demo-student-btn">Demo Student</button>
          </div>

          <div class="login-footer" id="auth-footer">
            Don't have an account? <a href="javascript:void(0)" id="toggle-auth">Create Account</a>
          </div>
        </div>
      </div>
    </div>
  `;

  isRegisterMode = false;
  initLoginEvents();
}

function initLoginEvents() {
  document.getElementById('toggle-auth')?.addEventListener('click', toggleAuthMode);
  document.getElementById('auth-form')?.addEventListener('submit', handleSubmit);
  document.getElementById('google-btn')?.addEventListener('click', handleGoogleSignIn);
  document.getElementById('demo-student-btn')?.addEventListener('click', handleDemoStudentLogin);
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
    const selectedCourses = [...document.querySelectorAll('.course-checkbox:checked')].map(cb => cb.value);
    if (selectedCourses.length === 0) {
      showToast('Please select at least one course', 'error');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Create Account';
      return;
    }
    result = await registerWithEmail(email, password, name, selectedCourses);
    if (result.success) {
      const userId = result.user?.uid || 'demo-user';
      let pendingCount = 0;
      selectedCourses.forEach(courseId => {
        const res = requestEnrollment(userId, courseId);
        if (res.success && !res.autoApproved) pendingCount++;
      });
      signupToast = pendingCount > 0
        ? `Account created! 1 course approved, ${pendingCount} pending approval.`
        : 'Account created! Course approved.';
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

async function handleGoogleSignIn() {
  const result = await loginWithGoogle();
  if (result.success) {
    showToast('Signed in with Google!', 'success');
    setTimeout(() => router.navigate(getRoleHome()), 500);
  } else {
    showToast(result.error, 'error');
  }
}

function handleDemoStudentLogin() {
  const demoData = {
    id: 's1',
    name: 'Harsh Kumar',
    email: 'harsh@example.com',
    role: 'student',
    course: 'GATE CS',
    courseId: 'gate-cs',
    courseIds: ['gate-cs'],
    rollNo: 'CS2024001',
    enrollmentNo: 'EPT12345',
    settings: {
      dailyStudyHours: 6, theme: 'dark', revisionReminder: true,
      dailyReminder: true, reminderTime: '08:00', streakAlert: true, weeklyReport: true
    },
    streak: { current: 12, longest: 21, lastActive: new Date().toISOString() }
  };
  setCurrentUserData(demoData);
  showToast(`Welcome, ${demoData.name}!`, 'success');
  router.navigate('/home');
}
