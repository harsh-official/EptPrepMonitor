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
export async function initAuth() {
  if (!api.hasToken()) return null;
  try {
    const { user } = await api.get('/auth/me');
    currentUserData = user;
    return user;
  } catch {
    api.clearToken();
    return null;
  }
}

// Email / password login
export async function loginWithEmail(email, password) {
  try {
    const { token, user } = await api.post('/auth/login', { email, password });
    api.setToken(token);
    currentUserData = user;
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
    currentUserData = user;
    return { success: true, user };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

// Quick demo login — replaces Google Sign-In (Firebase removed).
// The Google button in login.js still calls this; it will sign in as a demo student.
export async function loginWithGoogle() {
  try {
    const { token, user } = await api.post('/auth/demo', {});
    api.setToken(token);
    currentUserData = user;
    return { success: true, user };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function logout() {
  api.clearToken();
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
