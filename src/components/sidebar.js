// Sidebar component
import { getCurrentUserData, logout, isFaculty, isAdmin } from '../utils/auth.js';
import { getInitials, escapeHtml } from '../utils/ui.js';
import { router } from '../router.js';

export function renderSidebar(activeItem = 'home') {
  const user = getCurrentUserData();
  const name = user?.name || 'User';
  const role = user?.role || 'student';
  const initials = getInitials(name);

  const studentNav = [
    { id: 'home', icon: '\uD83C\uDFE0', label: 'Home', path: '/home' },
    { id: 'syllabus', icon: '\uD83D\uDCDA', label: 'Syllabus', path: '/syllabus' },
    { id: 'stats', icon: '\uD83D\uDCCA', label: 'Stats & Rankings', path: '/stats' },
    { id: 'planner', icon: '\uD83D\uDCC5', label: 'Study Planner', path: '/planner' },
    { id: 'settings', icon: '\u2699\uFE0F', label: 'Settings', path: '/settings' },
  ];

  const facultyNav = [
    { id: 'faculty-dashboard', icon: '\uD83C\uDFE0', label: 'Dashboard', path: '/faculty' },
    { id: 'global-dashboard', icon: '\uD83C\uDF10', label: 'Global Rankings', path: '/global' },
    { id: 'settings', icon: '\u2699\uFE0F', label: 'Settings', path: '/settings' },
  ];

  const adminNav = [
    { id: 'admin-dashboard', icon: '\uD83D\uDEE1\uFE0F', label: 'Admin Panel', path: '/admin' },
    { id: 'faculty-dashboard', icon: '\uD83C\uDFE0', label: 'Faculty View', path: '/faculty' },
    { id: 'global-dashboard', icon: '\uD83C\uDF10', label: 'Global Rankings', path: '/global' },
    { id: 'settings', icon: '\u2699\uFE0F', label: 'Settings', path: '/settings' },
  ];

  const navItems = isAdmin() ? adminNav : isFaculty() ? facultyNav : studentNav;

  return `
    <aside class="sidebar">
      <div class="sidebar-brand">
        <div class="sidebar-brand-icon">\uD83D\uDCD6</div>
        <div class="sidebar-brand-text">
          EPT Monitor
          <span>exampreptool.com</span>
        </div>
      </div>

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
        <a href="javascript:void(0)" class="sidebar-nav-item" id="logout-btn">
          <span class="nav-icon">\uD83D\uDEAA</span>
          <span class="nav-label">Logout</span>
        </a>
      </div>
    </aside>
  `;
}

export function initSidebarEvents() {
  const logoutBtn = document.getElementById('logout-btn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', (e) => {
      e.preventDefault();
      logout();
    });
  }
}
