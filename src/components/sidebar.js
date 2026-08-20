// Sidebar component
import { getCurrentUserData, isAdmin } from '../utils/auth.js';
import { getInitials, escapeHtml } from '../utils/ui.js';
import { startTutorial } from '../utils/tutorial.js';

// EPT brand logo (the real asset served by the parent site).
// If the image ever fails to load we fall back to a small "EPT" text badge.
const EPT_LOGO_URL = 'https://exampreptool.com/img/logo.png';

// Where the "Back" link and the brand/logo click should send the user.
// Admin → parent admin dashboard; students → the course-subscription page.
function backUrl() {
  return isAdmin()
    ? 'https://exampreptool.com/admin/dashboard'
    : 'https://exampreptool.com/subscribeCourses';
}

function logoImg(cls) {
  // Inline onerror swaps the <img> for an "EPT" text badge if the URL 404s.
  return `<img src="${EPT_LOGO_URL}" alt="EPT" class="${cls}" onerror="this.onerror=null;this.replaceWith(Object.assign(document.createElement('span'),{textContent:'EPT',className:'brand-logo-fallback'}))">`;
}

export function renderSidebar(activeItem = 'home') {
  const user = getCurrentUserData();
  const name = user?.name || 'User';
  const role = user?.role || 'student';
  const initials = getInitials(name);
  const back = backUrl();

  const studentNav = [
    { id: 'home', icon: '🏠', label: 'Dashboard', path: '/home' },
    { id: 'syllabus', icon: '📚', label: 'Progress Updates', path: '/syllabus' },
    { id: 'stats', icon: '📊', label: 'Stats & Rankings', path: '/stats' },
    { id: 'planner', icon: '📅', label: 'Study Planner', path: '/planner' },
    { id: 'settings', icon: '⚙️', label: 'Settings', path: '/settings' },
  ];

  const adminNav = [
    { id: 'admin-dashboard', icon: '🛡️', label: 'Dashboard', path: '/admin' },
    { id: 'global-dashboard', icon: '🌐', label: 'Global Rankings', path: '/global' },
    { id: 'settings', icon: '⚙️', label: 'Settings', path: '/settings' },
  ];

  const navItems = isAdmin() ? adminNav : studentNav;

  return `
    <header class="mobile-topbar">
      <button class="mobile-menu-btn" id="sidebar-menu-btn" aria-label="Open menu" aria-expanded="false">
        <span></span><span></span><span></span>
      </button>
      <a class="mobile-topbar-brand" href="#${isAdmin() ? '/admin' : '/home'}">
        <span class="mobile-topbar-logo">${logoImg('brand-logo-img')}</span>
        <span class="mobile-topbar-title">Mentorship</span>
      </a>
      <a class="mobile-topbar-back" href="${back}" aria-label="Back to ExamPrepTool">
        <span aria-hidden="true">←</span> Back
      </a>
    </header>

    <div class="sidebar-overlay" id="sidebar-overlay"></div>

    <aside class="sidebar" id="app-sidebar">
      <a class="sidebar-brand" href="${back}">
        <div class="sidebar-brand-icon">${logoImg('brand-logo-img')}</div>
        <div class="sidebar-brand-text">
          Mentorship
          <span>exampreptool.com</span>
        </div>
      </a>

      <div class="sidebar-profile">
        <div class="sidebar-avatar">${escapeHtml(initials)}</div>
        <div class="sidebar-user-info">
          <div class="sidebar-user-name">${escapeHtml(name)}</div>
          <div class="sidebar-user-role">${escapeHtml(role)}</div>
        </div>
      </div>

      <nav class="sidebar-nav">
        ${navItems.map(item => `
          <a href="#${item.path}" class="sidebar-nav-item ${activeItem === item.id ? 'active' : ''}" data-nav="${item.id}">
            <span class="nav-icon">${item.icon}</span>
            <span class="nav-label">${item.label}</span>
          </a>
        `).join('')}
      </nav>

      <div class="sidebar-footer">
        <button type="button" class="sidebar-nav-item sidebar-help-btn" id="tutorial-btn">
          <span class="nav-icon">🎓</span>
          <span class="nav-label">How to use this</span>
        </button>
        <a href="${back}" class="sidebar-nav-item" id="back-btn">
          <span class="nav-icon">←</span>
          <span class="nav-label">Back to ExamPrepTool</span>
        </a>
      </div>
    </aside>
  `;
}

export function initSidebarEvents() {
  const sidebar = document.getElementById('app-sidebar');
  const overlay = document.getElementById('sidebar-overlay');
  const btn = document.getElementById('sidebar-menu-btn');

  // A fresh render always starts with the drawer closed — make sure no stale
  // "open" state (e.g. from navigating via the top-bar logo) leaves the body
  // scroll locked or the overlay eating taps.
  document.body.classList.remove('drawer-open');
  sidebar?.classList.remove('open');
  overlay?.classList.remove('show');

  const close = () => {
    sidebar?.classList.remove('open');
    overlay?.classList.remove('show');
    document.body.classList.remove('drawer-open');
    btn?.setAttribute('aria-expanded', 'false');
  };
  const open = () => {
    sidebar?.classList.add('open');
    overlay?.classList.add('show');
    document.body.classList.add('drawer-open');
    btn?.setAttribute('aria-expanded', 'true');
  };

  btn?.addEventListener('click', () => {
    if (sidebar?.classList.contains('open')) close();
    else open();
  });
  overlay?.addEventListener('click', close);
  // Tapping any nav link closes the drawer on mobile.
  sidebar?.querySelectorAll('.sidebar-nav-item').forEach(a =>
    a.addEventListener('click', close)
  );

  // Replay the walkthrough. The drawer close above fires first, so on mobile
  // the tour starts against the collapsed sidebar and falls back to its
  // centred layout — which is what we want there anyway.
  document.getElementById('tutorial-btn')?.addEventListener('click', () => {
    startTutorial({ role: getCurrentUserData()?.role || 'student' });
  });
}
