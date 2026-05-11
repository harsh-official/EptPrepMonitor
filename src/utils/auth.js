// Auth utility — consumes a token issued by the parent app (exampreptool.com).
// This module is opened from inside the parent app via a "Mentorship" button,
// so we never run a login UI here. The parent hands us the token via:
//   1. URL hash/query (?token=...&role=admin|student&name=...)
//   2. localStorage key 'ept_session' (set on a previous visit)
// If neither is present, we render a "Open from main app" message.
import { api } from './api.js';

const SESSION_KEY = 'ept_session';
let currentUserData = null;

export function getCurrentUser()       { return currentUserData ? { uid: currentUserData.id } : null; }
export function getCurrentUserData()   { return currentUserData; }
export function setCurrentUserData(d)  { currentUserData = d; }

function readSessionFromUrl() {
  const url = new URL(window.location.href);
  // Try query first, then hash params (#/path?token=...)
  let token = url.searchParams.get('token');
  let role  = url.searchParams.get('role');
  let name  = url.searchParams.get('name');
  if (!token && url.hash.includes('?')) {
    const hashQuery = new URLSearchParams(url.hash.split('?')[1]);
    token = hashQuery.get('token');
    role  = hashQuery.get('role');
    name  = hashQuery.get('name');
  }
  if (!token) return null;
  return { token, role: role || 'student', name: name || '' };
}

function persistSession(session) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

function clearSession() {
  localStorage.removeItem(SESSION_KEY);
  api.clearToken();
  currentUserData = null;
}

// Called once on boot. Resolves with the User row from our backend, or null.
export async function initAuth() {
  // 1) URL handoff takes priority — parent app just launched us.
  const fromUrl = readSessionFromUrl();
  if (fromUrl) {
    api.setToken(fromUrl.token);
    persistSession(fromUrl);
    // Strip token from the URL so it doesn't sit in history.
    const clean = window.location.pathname + window.location.hash.split('?')[0];
    window.history.replaceState({}, '', clean);
  }

  if (!api.hasToken()) return null;

  // Role hint helps the backend on first-ever request (when we auto-provision).
  const session = JSON.parse(localStorage.getItem(SESSION_KEY) || '{}');
  const extraHeaders = {};
  if (session.role === 'admin') extraHeaders['X-EPT-Role'] = 'admin';
  if (session.name)             extraHeaders['X-EPT-Name'] = session.name;

  try {
    const { user } = await api.get('/me', { headers: extraHeaders });
    currentUserData = user;
    return user;
  } catch {
    clearSession();
    return null;
  }
}

export async function logout() {
  clearSession();
  // Send the user back to the parent app.
  window.location.href = 'https://exampreptool.com/';
}

export function requireAuth() {
  if (!currentUserData) {
    document.getElementById('app').innerHTML = noSessionScreen();
    return false;
  }
  return true;
}

export function isAdmin()   { return currentUserData?.role === 'admin';   }
export function isStudent() { return currentUserData?.role === 'student'; }

export function getRoleHome() {
  if (isAdmin()) return '/admin';
  return '/home';
}

export function requireRole(allowedRoles) {
  if (!requireAuth()) return false;
  if (!allowedRoles.includes(currentUserData?.role)) {
    window.location.hash = getRoleHome();
    return false;
  }
  return true;
}

function noSessionScreen() {
  return `
    <div style="display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px;text-align:center;">
      <div style="max-width:480px;">
        <h2 style="margin:0 0 12px;">Open this module from ExamPrepTool</h2>
        <p style="color:var(--on-surface-variant);margin:0 0 20px;">
          The mentorship module needs to be launched from inside
          <a href="https://exampreptool.com/" style="color:var(--primary);">exampreptool.com</a>
          (Mentorship button on your dashboard). It uses your existing login from there.
        </p>
        <a href="https://exampreptool.com/" style="display:inline-block;padding:10px 18px;background:var(--primary);color:#fff;border-radius:8px;text-decoration:none;">
          Go to ExamPrepTool
        </a>
      </div>
    </div>
  `;
}
