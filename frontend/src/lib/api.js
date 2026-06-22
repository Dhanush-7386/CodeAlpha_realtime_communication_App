const API_BASE = import.meta.env.VITE_API_URL || '';
let csrfToken = null;
let refreshPromise = null;

export class ApiError extends Error {
  constructor(message, { status, code, details } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function parseResponse(response) {
  if (response.status === 204) return null;
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(body?.error?.message || 'Request failed', {
      status: response.status,
      code: body?.error?.code,
      details: body?.error?.details,
    });
  }
  return body;
}

export async function getCsrfToken({ force = false } = {}) {
  if (csrfToken && !force) return csrfToken;
  const response = await fetch(`${API_BASE}/api/auth/csrf`, {
    credentials: 'include',
  });
  const body = await parseResponse(response);
  csrfToken = body.csrfToken;
  return csrfToken;
}

async function refreshAccessToken() {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const token = await getCsrfToken({ force: true });
      const response = await fetch(`${API_BASE}/api/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': token,
        },
        body: '{}',
      });
      return parseResponse(response);
    })().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

export async function apiRequest(path, options = {}) {
  const {
    method = 'GET',
    body,
    retryAuth = true,
    signal,
  } = options;
  const mutating = !['GET', 'HEAD'].includes(method);
  const headers = { Accept: 'application/json' };

  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (mutating) headers['X-CSRF-Token'] = await getCsrfToken();

  const response = await fetch(`${API_BASE}${path}`, {
    method,
    credentials: 'include',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
  });

  if (response.status === 401 && retryAuth && path !== '/api/auth/refresh') {
    await refreshAccessToken();
    return apiRequest(path, { ...options, retryAuth: false });
  }
  return parseResponse(response);
}

export const authApi = {
  me: (options = {}) => apiRequest('/api/users/me', options),
  login: (credentials) =>
    apiRequest('/api/auth/login', {
      method: 'POST',
      body: credentials,
      retryAuth: false,
    }),
  signup: (details) =>
    apiRequest('/api/auth/signup', {
      method: 'POST',
      body: details,
      retryAuth: false,
    }),
  logout: () =>
    apiRequest('/api/auth/logout', {
      method: 'POST',
      body: {},
      retryAuth: false,
    }),
};
