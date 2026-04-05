// EPT Preparation Monitor - Main Entry Point
import './styles/index.css';
import { router } from './router.js';
import { initAuth, requireAuth, isFaculty, getCurrentUser } from './utils/auth.js';
import { loadTheme } from './utils/ui.js';
import { renderLogin } from './pages/login.js';
import { renderHome } from './pages/student-home.js';
import { renderSyllabus } from './pages/syllabus.js';
import { renderStats } from './pages/stats.js';
import { renderPlanner } from './pages/planner.js';
import { renderSettings } from './pages/settings.js';
import { renderFacultyDashboard } from './pages/faculty-dashboard.js';
import { renderFacultyStudentView } from './pages/faculty-student-view.js';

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
      if (getCurrentUser()) {
        router.navigate(isFaculty() ? '/faculty' : '/home');
        return;
      }
      renderLogin();
    })
    .addRoute('/home', () => {
      if (!requireAuth()) return;
      renderHome();
    })
    .addRoute('/syllabus', () => {
      if (!requireAuth()) return;
      renderSyllabus();
    })
    .addRoute('/stats', () => {
      if (!requireAuth()) return;
      renderStats();
    })
    .addRoute('/planner', () => {
      if (!requireAuth()) return;
      renderPlanner();
    })
    .addRoute('/settings', () => {
      if (!requireAuth()) return;
      renderSettings();
    })
    .addRoute('/faculty', () => {
      if (!requireAuth()) return;
      renderFacultyDashboard();
    })
    .addRoute('/faculty/student/:studentId', (params) => {
      if (!requireAuth()) return;
      renderFacultyStudentView(params);
    });

  // Start router
  router.start();
}).catch(err => {
  console.error('Auth init failed:', err);
  // Start with login page on error
  router.addRoute('/login', () => renderLogin());
  router.start();
});
