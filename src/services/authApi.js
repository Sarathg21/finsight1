import { getApiBaseUrl } from '../utils/apiBase';
/**
 * Auth API Service
 * ────────────────
 * Handles JWT authentication against the Finsight backend.
 *
 * Login endpoint : POST /api/auth/login   (JSON body)
 * Health probe   : POST /api/auth/login   (empty body → 422 = server alive)
 * Token storage  : localStorage.finsight_token
 *
 * Base URL is set via .env → VITE_API_BASE_URL
 */

// IMPORTANT: Keep ?? (not ||) here.
// When VITE_API_BASE_URL is empty (""), API_BASE stays "" so that all requests
// use relative paths (/api/...) which are intercepted by the Vite dev proxy
// → http://13.204.174.81:8000.  Using || would bypass the proxy and cause
// CORS errors because the browser would hit the backend directly.
export const API_BASE = getApiBaseUrl();

// Static display constant – always shows the real backend host in the UI
// regardless of whether API_BASE is empty (proxy mode) or a full URL.
export const BACKEND_HOST = 'localhost:8000';

const LOGIN_URL = `${API_BASE}/api/auth/login`;

// Health probe: We send an empty POST to /api/auth/login.
// The backend will return 422 (Unprocessable Entity) for missing fields —
// that still proves the server is alive.  A network error / timeout means down.
const HEALTH_PROBE_URL = `${API_BASE}/api/auth/login`;

const TIMEOUT_MS = 15000; // 15 s

/* ── Fetch with timeout ──────────────────────────────────────────── */
function fetchWithTimeout(url, options = {}) {
  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  return fetch(url, { ...options, signal: ctrl.signal }).finally(() =>
    clearTimeout(tid)
  );
}

/* ── Backend health probe ────────────────────────────────────────── */
let _online = null;
let _healthPromise = null;

/**
 * Returns true if the backend is reachable, false otherwise.
 *
 * Strategy: POST an empty body to /api/auth/login.
 *   - 200 / 401 / 403 / 422  →  server is UP   (_online = true)
 *   - Network error / timeout →  server is DOWN  (_online = false)
 *
 * Result is cached for the session; call resetHealthCache() to re-check.
 */
export async function checkBackendHealth() {
  if (_online !== null) return _online;
  if (_healthPromise) return _healthPromise;

  _healthPromise = (async () => {
    try {
      await fetchWithTimeout(HEALTH_PROBE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      // Any HTTP response (even 4xx) means the server is reachable
      _online = true;
    } catch {
      // Network error or AbortError (timeout) → server unreachable
      _online = false;
    }
    _healthPromise = null;
    return _online;
  })();

  return _healthPromise;
}

/** Force re-check on next call (e.g. user clicked Retry). */
export function resetHealthCache() {
  _online = null;
  _healthPromise = null;
}

/* ── Login ───────────────────────────────────────────────────────── */

/**
 * loginWithBackend(email, password)
 * ──────────────────────────────────
 * 1. Health-gate: if server unreachable → throws isNetworkError immediately.
 * 2. POST /api/auth/login with { email, password }.
 * 3. On 200 → stores JWT in localStorage.finsight_token, returns { token, raw }.
 * 4. On 401/403 → throws isAuthError so caller shows credential error.
 * 5. On timeout/network → throws isNetworkError so caller falls back to demo.
 */
export async function loginWithBackend(email, password) {
  // ── Step 1: Authenticate ──────────────────────────────────────
  let res;
  let isFormData = false;
  try {
    res = await fetchWithTimeout(LOGIN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, username: email, password }),
    });

    // Fallback for OAuth2 backends that strictly require Form-Encoded data (415 Unsupported Media Type or 422 validation error)
    if (res.status === 415 || res.status === 422) {
      const formData = new URLSearchParams();
      formData.append('username', email);
      formData.append('password', password);
      
      const retryRes = await fetchWithTimeout(LOGIN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: formData,
      });
      if (retryRes.ok || retryRes.status === 200) {
        res = retryRes;
        isFormData = true;
      }
    }
  } catch (err) {
    // Timeout or network failure
    _online = false; // mark backend as down for this session
    console.warn('[authApi] Network error during login:', err);
    throw {
      status: 503,
      message: 'Connection to server timed out. Please try again.',
      isNetworkError: true,
      isAuthError: false,
    };
  }

  // ── Step 3: Parse response ────────────────────────────────────
  const body = await res.json().catch(() => ({}));

  if (!res.ok) {
    if (res.status >= 500) {
      _online = false;
      let message = body?.error?.message || body?.message;
      if (!message && body?.detail) {
        message = typeof body.detail === 'string' ? body.detail : Array.isArray(body.detail) ? body.detail.map(d => typeof d === 'object' ? (d.msg || JSON.stringify(d)) : String(d)).join(', ') : JSON.stringify(body.detail);
      }
      if (!message && body?.error && typeof body.error === 'string') message = body.error;
      if (!message) message = `Backend server unavailable (${res.status}).`;

      console.warn(`[authApi] Server error (${res.status}) during login:`, message);
      throw { status: res.status, message: String(message), isNetworkError: true, isAuthError: false };
    }

    let message = body?.error?.message || body?.message;
    if (!message && body?.detail) {
      message = typeof body.detail === 'string' ? body.detail : Array.isArray(body.detail) ? body.detail.map(d => typeof d === 'object' ? (d.msg || JSON.stringify(d)) : String(d)).join(', ') : JSON.stringify(body.detail);
    }
    if (!message && body?.error && typeof body.error === 'string') message = body.error;
    if (!message) message = (res.status === 401 || res.status === 403 ? 'Invalid email or password' : `Authentication failed (${res.status})`);

    throw {
      status: res.status,
      message: String(message),
      isAuthError: res.status === 401 || res.status === 403 || res.status === 400 || res.status === 422,
      isNetworkError: false,
    };
  }

  const token = body?.access_token || body?.token;
  if (!token) {
    console.error('[authApi] Login succeeded (HTTP 200) but no token found in response!');
    throw {
      status: 500,
      message: 'Server returned an invalid auth response (no token).',
      isNetworkError: true,
      isAuthError: false,
    };
  }

  // ── Step 4: Store token ───────────────────────────────────────
  localStorage.setItem('finsight_token', token);
  localStorage.setItem('token', token);
  _online = true;
  console.info('[authApi] ✓ Authenticated via', LOGIN_URL);
  return { token, raw: body };
}

/* ── Logout ──────────────────────────────────────────────────────── */
export function logoutFromBackend() {
  localStorage.removeItem('finsight_token');
  localStorage.removeItem('token');
  _online = null;
}

/* ── Token accessor ──────────────────────────────────────────────── */
export function getStoredToken() {
  const token = localStorage.getItem('token') || localStorage.getItem('finsight_token');
  if (!token) return null;
  return token.replace(/^Bearer\s+/i, '').replace(/^"+|"+$/g, '').trim();
}

/* ── Authoritative Current User Profile ──────────────────────────── */
const ACCESS_ME_URL = `${API_BASE}/api/access/me`;

/**
 * Fetch current authenticated user's profile, module permissions, and access scopes
 * from GET /api/access/me.
 *
 * @param {string} [tokenOverride] - Optional token to use instead of reading from storage.
 * @returns {Promise<object>} Authoritative user profile response from backend.
 */
export async function getCurrentUser(tokenOverride) {
  let token = tokenOverride || getStoredToken();
  if (token) {
    token = token.replace(/^Bearer\s+/i, '').replace(/^"+|"+$/g, '').trim();
  }

  if (!token) {
    throw new Error('No authentication token found.');
  }

  let response;
  try {
    response = await fetchWithTimeout(ACCESS_ME_URL, {
      method: 'GET',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    });
  } catch (error) {
    console.error('[authApi] Network error fetching /api/access/me:', error);
    throw {
      status: 503,
      message: 'Unable to connect to authentication server.',
      isNetworkError: true,
    };
  }

  const body = await response.json().catch(() => ({}));

  if (!response.ok) {
    console.warn(`[authApi] /api/access/me returned ${response.status}:`, body);
    throw {
      status: response.status,
      message: body?.detail || body?.message || 'Failed to fetch user access profile.',
      isAuthError: response.status === 401 || response.status === 403,
    };
  }

  return {
    ...body,
    role_code: body?.role_code || body?.role || null,
    role: body?.role_code || body?.role || null,
    name: body?.employee_name || body?.full_name || body?.name || null,
    email: body?.official_email || body?.email || null,
  };
}

export const fetchAccessMe = getCurrentUser;

/* ── Forgot Password ─────────────────────────────────────────────── */

/**
 * Trigger forgot password email.
 * POST /api/auth/forgot-password with { email }
 *
 * @param {string} email - Registered user email address.
 * @returns {Promise<{ message: string }>}
 */
export async function forgotPassword(email) {
  const url = `${API_BASE}/api/auth/forgot-password`;
  let res;
  try {
    res = await fetchWithTimeout(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: String(email || '').trim() }),
    });
  } catch {
    throw {
      status: 503,
      message: 'Connection timed out. Please check your network and try again.',
      isNetworkError: true,
    };
  }

  const body = await res.json().catch(() => ({}));

  if (!res.ok) {
    let msg = 'Failed to process request. Please try again.';
    if (typeof body?.detail === 'string' && body.detail.trim()) {
      msg = body.detail;
    } else if (Array.isArray(body?.detail) && body.detail.length > 0) {
      msg = body.detail.map((d) => (typeof d === 'object' && d?.msg ? d.msg : String(d))).join(', ');
    } else if (typeof body?.message === 'string' && body.message.trim()) {
      msg = body.message;
    }
    throw {
      status: res.status,
      message: msg,
    };
  }

  return body;
}

/* ── Validate Reset Token ────────────────────────────────────────── */

/**
 * Validate password reset token.
 * POST /api/auth/validate-reset-token with { token }
 *
 * @param {string} token - Password reset token from reset link.
 * @returns {Promise<{ valid: boolean, detail?: string }>}
 */
export async function validateResetToken(token) {
  if (!token || typeof token !== 'string' || !token.trim()) {
    return { valid: false, detail: 'Reset token is missing or empty.' };
  }

  const url = `${API_BASE}/api/auth/validate-reset-token`;
  let res;
  try {
    res = await fetchWithTimeout(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: token.trim() }),
    });
  } catch {
    return {
      valid: false,
      detail: 'Unable to verify reset link. Please check your connection and try again.',
    };
  }

  const body = await res.json().catch(() => ({}));

  if (!res.ok) {
    return {
      valid: false,
      detail: typeof body?.detail === 'string' ? body.detail : 'This reset link is invalid or has expired.',
    };
  }

  return {
    valid: Boolean(body?.valid),
    detail: body?.detail,
    ...body,
  };
}

/* ── Reset Password ──────────────────────────────────────────────── */

/**
 * Reset password using validated token and new credentials.
 * POST /api/auth/reset-password with { token, new_password, confirm_password }
 *
 * @param {string} token - Valid reset token.
 * @param {string} newPassword - New password (minimum 12 characters).
 * @param {string} confirmPassword - Confirm password (must match new password).
 * @returns {Promise<object>}
 */
export async function resetPassword(token, newPassword, confirmPassword) {
  const url = `${API_BASE}/api/auth/reset-password`;
  let res;
  try {
    res = await fetchWithTimeout(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: String(token || '').trim(),
        new_password: newPassword,
        confirm_password: confirmPassword,
      }),
    });
  } catch {
    throw {
      status: 503,
      message: 'Connection timed out while resetting password. Please try again.',
      isNetworkError: true,
    };
  }

  const body = await res.json().catch(() => ({}));

  if (!res.ok) {
    let msg = 'Failed to reset password. Please try again.';
    if (typeof body?.detail === 'string' && body.detail.trim()) {
      msg = body.detail;
    } else if (Array.isArray(body?.detail) && body.detail.length > 0) {
      msg = body.detail.map((d) => (typeof d === 'object' && d?.msg ? d.msg : String(d))).join(', ');
    } else if (typeof body?.message === 'string' && body.message.trim()) {
      msg = body.message;
    }
    throw {
      status: res.status,
      message: msg,
    };
  }

  return body;
}


