// Sidebar component
import { getCurrentUserData, logout, isFaculty } from '../utils/auth.js';
import { getInitials } from '../utils/ui.js';
import { router } from '../router.js';

export function renderSidebar(activeItem = 'home') {
  const user = getCurrentUserData();
  const name = user?.name || 'User';
  const role = user?.role || 'student';
  const initials = getInitials(name);

  const studentNav = [
    { id: 'home', icon: '🏠', label: 'Home', path: '/home' },
    { id: 'syllabus', icon: '📚', label: 'Syllabus', path: '/syllabus' },
    { id: 'stats', icon: '📊', label: 'Stats & Rankings', path: '/stats' },
    { id: 'planner', icon: '📅', label: 'Study Planner', path: '/planner' },
    { id: 'settings', icon: '⚙️', label: 'Settings', path: '/settings' },
  ];

  const facultyNav = [
    { id: 'faculty-dashboard', icon: '🏠', label: 'Dashboard', path: '/faculty' },
    { id: 'settings', icon: '⚙️', label: 'Settings', path: '/settings' },
  ];

  const navItems = isFaculty() ? facultyNav : studentNav;

  return `
    <aside class="sidebar">
      <div class="sidebar-brand">
        <div class="sidebar-brand-icon">📖</div>
        <div class="sidebar-brand-text">
          EPT Monitor
          <span>exampreptool.com</span>
        </div>
      </div>

      <div class="sidebar-profile">
        <div class="sidebar-avatar">${initials}</div>
        <div class="sidebar-user-info">
          <div class="sidebar-user-name">${name}</div>
          <div class="sidebar-user-role">${role}</div>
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
          <span class="nav-icon">🚪</span>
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
