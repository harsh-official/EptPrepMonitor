// UI utilities for EPT Preparation Monitor

// HTML-escape a value for safe interpolation into innerHTML.
// Prevents XSS when rendering user-controlled data (names, emails,
// descriptions, search queries, etc.) through template strings.
export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/`/g, '&#96;');
}

// Show toast notification
export function showToast(message, type = 'info') {
  let container = document.querySelector('.toast-container');
  if (!container) {
    container = document.createElement('div');
    container.className = 'toast-container';
    document.body.appendChild(container);
  }

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  const icons = { success: '✓', error: '✕', info: 'ℹ', warning: '⚠' };
  const iconEl = document.createElement('span');
  iconEl.textContent = icons[type] || 'ℹ';
  toast.appendChild(iconEl);
  toast.appendChild(document.createTextNode(' ' + (message ?? '')));
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.animation = 'slideInRight 0.3s ease reverse';
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}

// Show modal
export function showModal(title, content, actions = []) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal">
      <div class="modal-header">
        <h3 class="modal-title">${escapeHtml(title)}</h3>
        <button class="modal-close" id="modal-close">✕</button>
      </div>
      <div class="modal-body">${content}</div>
      ${actions.length ? `<div class="modal-actions">${actions.map(a =>
        `<button class="btn ${escapeHtml(a.class || 'btn-secondary')}" data-action="${escapeHtml(a.id)}">${escapeHtml(a.label)}</button>`
      ).join('')}</div>` : ''}
    </div>
  `;

  document.body.appendChild(overlay);

  overlay.querySelector('#modal-close').onclick = () => overlay.remove();
  overlay.onclick = (e) => { if (e.target === overlay) overlay.remove(); };

  actions.forEach(action => {
    const btn = overlay.querySelector(`[data-action="${action.id}"]`);
    if (btn && action.handler) {
      btn.onclick = async () => {
        try { await action.handler(); } catch (e) { console.error('Modal action error:', e); }
        overlay.remove();
      };
    }
  });

  return overlay;
}

// Format date
export function formatDate(date) {
  const d = new Date(date);
  return d.toLocaleDateString('en-US', {
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric'
  });
}

// Format time
export function formatTime(time) {
  if (!time) return '';
  const [h, m] = time.split(':');
  const hr = parseInt(h);
  const ampm = hr >= 12 ? 'PM' : 'AM';
  return `${hr % 12 || 12}:${m} ${ampm}`;
}

// Get greeting based on time of day
export function getGreeting() {
  const h = new Date().getHours();
  if (h < 12) return 'Good Morning';
  if (h < 17) return 'Good Afternoon';
  return 'Good Evening';
}

// Generate initials from name
export function getInitials(name) {
  if (!name || !name.trim()) return '?';
  return name.trim().split(' ').filter(n => n.length > 0).map(n => n[0]).join('').toUpperCase().slice(0, 2);
}

// Debounce
export function debounce(fn, delay = 300) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}

// Apply theme
export function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('ept-theme', theme);
}

// Load saved theme
export function loadTheme() {
  const saved = localStorage.getItem('ept-theme') || 'dark';
  applyTheme(saved);
  return saved;
}
