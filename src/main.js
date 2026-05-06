// EPT Preparation Monitor - Main Entry Point
import './styles/index.css';
import { router } from './router.js';
import { initAuth, requireAuth, requireRole, getCurrentUser, getCurrentUserData, getRoleHome } from './utils/auth.js';
import { loadTheme } from './utils/ui.js';
import { renderLogin } from './pages/login.js';
import { renderHome } from './pages/student-home.js';
import { renderSyllabus } from './pages/syllabus.js';
import { renderStats } from './pages/stats.js';
import { renderPlanner } from './pages/planner.js';
import { renderSettings } from './pages/settings.js';
import { renderFacultyDashboard } from './pages/faculty-dashboard.js';
import { renderFacultyStudentView } from './pages/faculty-student-view.js';
import { renderAdminDashboard } from './pages/admin-dashboard.js';
import { renderFacultySubjectDashboard } from './pages/faculty-subject-dashboard.js';
import { renderGlobalDashboard } from './pages/global-dashboard.js';
import { renderAdminLogin } from './pages/admin-login.js';

// Load saved theme
loadTheme();

// Show loading screen
document.getElementById('app').innerHTML = `
  <div class="loading-screen">
    <div class="spinner"></div>
    <p style="font: var(--font-body-md); color: var(--on-surface-variant);">Loading EPT Monitor...</p>
  </div>
`;

// Initialize auth then set up routes
initAuth().then(() => {
  // Define routes
  router
    .addRoute('/login', () => {
      // Any authenticated user (Firebase OR demo) is redirected to their own home.
      if (getCurrentUser() || getCurrentUserData()) {
        router.navigate(getRoleHome());
        return;
      }
      renderLogin();
    })
    .addRoute('/adminlogin', () => {
      // Silently redirect ANY logged-in user to their own home.
      // Non-admins must not even see the admin login page — this
      // prevents leaking the existence of the admin portal.
      if (getCurrentUser() || getCurrentUserData()) {
        router.navigate(getRoleHome());
        return;
      }
      renderAdminLogin();
    })
    .addRoute('/home', () => {
      if (!requireRole(['student'])) return;
      renderHome();
    })
    .addRoute('/syllabus', () => {
      if (!requireRole(['student'])) return;
      renderSyllabus();
    })
    .addRoute('/stats', () => {
      if (!requireRole(['student'])) return;
      renderStats();
    })
    .addRoute('/planner', () => {
      if (!requireRole(['student'])) return;
      renderPlanner();
    })
    .addRoute('/settings', () => {
      if (!requireAuth()) return;
      renderSettings();
    })
    .addRoute('/faculty', () => {
      if (!requireRole(['faculty', 'admin'])) return;
      renderFacultyDashboard();
    })
    .addRoute('/faculty/student/:studentId', (params) => {
      if (!requireRole(['faculty', 'admin'])) return;
      renderFacultyStudentView(params);
    })
    .addRoute('/faculty/subject/:subjectId', (params) => {
      if (!requireRole(['faculty', 'admin'])) return;
      renderFacultySubjectDashboard(params);
    })
    .addRoute('/admin', () => {
      if (!requireRole(['admin'])) return;
      renderAdminDashboard();
    })
    .addRoute('/global', () => {
      if (!requireRole(['faculty', 'admin'])) return;
      renderGlobalDashboard();
    });

  // Start router
  router.start();
}).catch(err => {
  console.error('Auth init failed:', err);
  // Start with login page on error
  router.addRoute('/login', () => renderLogin());
  router.start();
});
