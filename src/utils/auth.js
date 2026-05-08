// Auth utility — JWT-based, no Firebase dependency.
import { api } from './api.js';
import { router } from '../router.js';

let currentUserData = null;

export function getCurrentUser() {
  // Callers that checked `getCurrentUser()` only care about truthiness.
  return currentUserData ? { uid: currentUserData.id } : null;
}

export function getCurrentUserData() { return currentUserData; }
export function setCurrentUserData(data) { currentUserData = data; }

// Called once on app boot. Restores session from stored JWT.
// Optimization: if we have a cached user from localStorage, return instantly
// and validate the token in the background. Cuts ~200-400ms off every reload.
export async function initAuth() {
  if (!api.hasToken()) return null;

  const cachedRaw = localStorage.getItem('ept_user');
  let cached = null;
  if (cachedRaw) {
    try { cached = JSON.parse(cachedRaw); } catch { /* ignore corrupt cache */ }
  }

  if (cached) {
    // Fast path: return cached user immediately so the UI renders.
    // Validate token in the background — if it's invalid, clear and reload login.
    currentUserData = cached;
    api.get('/auth/me')
      .then(({ user }) => {
        currentUserData = user;
        localStorage.setItem('ept_user', JSON.stringify(user));
      })
      .catch(() => {
        api.clearToken();
        localStorage.removeItem('ept_user');
        currentUserData = null;
        router.navigate('/login');
      });
    return cached;
  }

  // Slow path: no cache yet — must wait for server validation
  try {
    const { user } = await api.get('/auth/me');
    currentUserData = user;
    localStorage.setItem('ept_user', JSON.stringify(user));
    return user;
  } catch {
    api.clearToken();
    return null;
  }
}

function _persist(user) {
  currentUserData = user;
  localStorage.setItem('ept_user', JSON.stringify(user));
}

// Email / password login
export async function loginWithEmail(email, password) {
  try {
    const { token, user } = await api.post('/auth/login', { email, password });
    api.setToken(token);
    _persist(user);
    return { success: true, user };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

// Student self-registration
export async function registerWithEmail(email, password, name, courseIds = []) {
  try {
    const { token, user } = await api.post('/auth/register', { email, password, name, courseIds });
    api.setToken(token);
    _persist(user);
    return { success: true, user };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function logout() {
  api.clearToken();
  localStorage.removeItem('ept_user');
  currentUserData = null;
  router.navigate('/login');
}

export function requireAuth() {
  if (!currentUserData) { router.navigate('/login'); return false; }
  return true;
}

export function isFaculty() { return currentUserData?.role === 'faculty'; }
export function isAdmin()   { return currentUserData?.role === 'admin';   }
export function isStudent() { return currentUserData?.role === 'student'; }

export function getRoleHome() {
  if (isAdmin())   return '/admin';
  if (isFaculty()) return '/faculty';
  return '/home';
}

export function requireRole(allowedRoles) {
  if (!requireAuth()) return false;
  if (!allowedRoles.includes(currentUserData?.role)) {
    router.navigate(getRoleHome());
    return false;
  }
  return true;
}
