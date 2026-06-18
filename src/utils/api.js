// Lightweight fetch wrapper — replaces Firebase SDK for all server calls.
const baseUrl = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || '/';
const BASE = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL) || `${baseUrl}api`;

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
  get:    (path, opts = {})        => request(path, opts),
  post:   (path, body, opts = {})  => request(path, { ...opts, method: 'POST',   body: JSON.stringify(body) }),
  put:    (path, body, opts = {})  => request(path, { ...opts, method: 'PUT',    body: JSON.stringify(body) }),
  delete: (path, opts = {})        => request(path, { ...opts, method: 'DELETE' }),
  setToken:   (t) => localStorage.setItem('ept_token', t),
  clearToken: ()  => localStorage.removeItem('ept_token'),
  hasToken:   ()  => !!localStorage.getItem('ept_token'),
};
