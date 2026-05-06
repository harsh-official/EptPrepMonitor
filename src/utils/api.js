// Lightweight fetch wrapper — replaces Firebase SDK for all server calls.
const BASE = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL) || '/api';

function getToken() { return localStorage.getItem('ept_token'); }

async function request(path, options = {}) {
  const token = getToken();
  const res = await fetch(`${BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  let data;
  try { data = await res.json(); } catch { data = {}; }
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

export const api = {
  get:    (path)        => request(path),
  post:   (path, body)  => request(path, { method: 'POST',   body: JSON.stringify(body) }),
  put:    (path, body)  => request(path, { method: 'PUT',    body: JSON.stringify(body) }),
  delete: (path)        => request(path, { method: 'DELETE' }),
  setToken:   (t) => localStorage.setItem('ept_token', t),
  clearToken: ()  => localStorage.removeItem('ept_token'),
  hasToken:   ()  => !!localStorage.getItem('ept_token'),
};
