// EPT Preparation Monitor — Entry Point
// Pages are lazy-loaded: each page module (and its db/ui imports) is only
// fetched the first time its route is hit. Cuts cold-start dramatically.
import './styles/index.css';
import { router } from './router.js';
import { initAuth, requireAuth, requireRole, getRoleHome } from './utils/auth.js';
import { loadTheme } from './utils/ui.js';
import { maybeStartTutorial } from './utils/tutorial.js';

loadTheme();

// The boot spinner is already in index.html, styled by an inline block, so it
// is on screen while this module downloads rather than only after. Nothing to
// paint here — the first route render replaces it.

initAuth().then((user) => {
  if (!user) {
    // No parent session — render the "open from main app" screen and stop.
    requireAuth();
    return;
  }

  // Start the reads the first page will need now, while its module chunk is
  // still downloading. Loading db.js here also pulls in a chunk every page
  // depends on, so the route below does not have to wait for it.
  import('./utils/db.js')
    .then(({ prefetchForRole }) => prefetchForRole(user))
    .catch(() => { /* the page will fetch normally */ });

  router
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
    .addRoute('/admin', async () => {
      if (!requireRole(['admin'])) return;
      const { renderAdminDashboard } = await import('./pages/admin-dashboard.js');
      renderAdminDashboard();
    })
    .addRoute('/admin/student/:studentId', async (params) => {
      if (!requireRole(['admin'])) return;
      const { renderFacultyStudentView } = await import('./pages/faculty-student-view.js');
      renderFacultyStudentView(params);
    })
    .addRoute('/admin/subject/:subjectId', async (params) => {
      if (!requireRole(['admin'])) return;
      const { renderFacultySubjectDashboard } = await import('./pages/faculty-subject-dashboard.js');
      renderFacultySubjectDashboard(params);
    })
    .addRoute('/global', async () => {
      if (!requireRole(['admin'])) return;
      const { renderGlobalDashboard } = await import('./pages/global-dashboard.js');
      renderGlobalDashboard();
    });

  // If the URL hash is empty or points at an old login route, send the
  // user to their role home instead.
  const hash = window.location.hash.slice(1);
  if (!hash || hash === '/' || hash === '/login' || hash === '/adminlogin') {
    window.location.hash = getRoleHome();
  }
  router.start();

  // First visit for this role on this browser → run the walkthrough once.
  maybeStartTutorial(user.role);
}).catch(err => {
  console.error('Auth init failed:', err);
  requireAuth();
});
