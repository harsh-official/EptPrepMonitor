// EPT Preparation Monitor — Entry Point
// Pages are lazy-loaded: each page module (and its db/ui imports) is only
// fetched the first time its route is hit. Cuts cold-start dramatically.
import './styles/index.css';
import { router } from './router.js';
import { initAuth, requireAuth, requireRole, getCurrentUser, getCurrentUserData, getRoleHome } from './utils/auth.js';
import { loadTheme } from './utils/ui.js';

loadTheme();

document.getElementById('app').innerHTML = `
  <div class="loading-screen">
    <div class="spinner"></div>
    <p style="font: var(--font-body-md); color: var(--on-surface-variant);">Loading EPT Monitor...</p>
  </div>
`;

// Helper: lazy-import a page module on demand and call its render function.
const lazy = (importer, fnName) => async (...args) => {
  const mod = await importer();
  return mod[fnName](...args);
};

initAuth().then(() => {
  router
    .addRoute('/login', async () => {
      if (getCurrentUser() || getCurrentUserData()) { router.navigate(getRoleHome()); return; }
      const { renderLogin } = await import('./pages/login.js');
      renderLogin();
    })
    .addRoute('/adminlogin', async () => {
      if (getCurrentUser() || getCurrentUserData()) { router.navigate(getRoleHome()); return; }
      const { renderAdminLogin } = await import('./pages/admin-login.js');
      renderAdminLogin();
    })
    .addRoute('/home', async () => {
      if (!requireRole(['student'])) return;
      const { renderHome } = await import('./pages/student-home.js');
      renderHome();
    })
    .addRoute('/syllabus', async () => {
      if (!requireRole(['student'])) return;
      const { renderSyllabus } = await import('./pages/syllabus.js');
      renderSyllabus();
    })
    .addRoute('/stats', async () => {
      if (!requireRole(['student'])) return;
      const { renderStats } = await import('./pages/stats.js');
      renderStats();
    })
    .addRoute('/planner', async () => {
      if (!requireRole(['student'])) return;
      const { renderPlanner } = await import('./pages/planner.js');
      renderPlanner();
    })
    .addRoute('/settings', async () => {
      if (!requireAuth()) return;
      const { renderSettings } = await import('./pages/settings.js');
      renderSettings();
    })
    .addRoute('/faculty', async () => {
      if (!requireRole(['faculty', 'admin'])) return;
      const { renderFacultyDashboard } = await import('./pages/faculty-dashboard.js');
      renderFacultyDashboard();
    })
    .addRoute('/faculty/student/:studentId', async (params) => {
      if (!requireRole(['faculty', 'admin'])) return;
      const { renderFacultyStudentView } = await import('./pages/faculty-student-view.js');
      renderFacultyStudentView(params);
    })
    .addRoute('/faculty/subject/:subjectId', async (params) => {
      if (!requireRole(['faculty', 'admin'])) return;
      const { renderFacultySubjectDashboard } = await import('./pages/faculty-subject-dashboard.js');
      renderFacultySubjectDashboard(params);
    })
    .addRoute('/admin', async () => {
      if (!requireRole(['admin'])) return;
      const { renderAdminDashboard } = await import('./pages/admin-dashboard.js');
      renderAdminDashboard();
    })
    .addRoute('/global', async () => {
      if (!requireRole(['faculty', 'admin'])) return;
      const { renderGlobalDashboard } = await import('./pages/global-dashboard.js');
      renderGlobalDashboard();
    });

  router.start();
}).catch(err => {
  console.error('Auth init failed:', err);
  router.addRoute('/login', async () => {
    const { renderLogin } = await import('./pages/login.js');
    renderLogin();
  });
  router.start();
});
