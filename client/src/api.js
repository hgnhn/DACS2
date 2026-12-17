let csrfToken;
let tokenRequest;
export class ApiError extends Error {
  constructor(error, status) {
    super(error?.message || 'Request failed');
    this.code = error?.code || 'UNKNOWN';
    this.fields = error?.fields;
    this.status = status;
  }
}
export async function refreshCsrf() {
  csrfToken = undefined;
  tokenRequest = fetch('/api/v1/auth/csrf', { credentials: 'same-origin' })
    .then(async (response) => {
      const body = await response.json();
      if (!response.ok) throw new ApiError(body.error, response.status);
      csrfToken = body.data?.token ?? body.data?.csrfToken;
      return csrfToken;
    })
    .finally(() => {
      tokenRequest = undefined;
    });
  return tokenRequest;
}
export async function api(path, options = {}) {
  const { body, ...rest } = options;
  const method = rest.method || 'GET';
  const headers = { ...rest.headers };
  // Bài 3 · Cookie nhận diện phiên. Khi ghi dữ liệu, máy chủ còn đối chiếu token CSRF của phiên đó.
  if (!['GET', 'HEAD'].includes(method))
    headers['X-CSRF-Token'] = csrfToken || (await (tokenRequest || refreshCsrf()));
  // Bài 3 · Để trình duyệt tự đặt ranh giới giữa các phần của FormData khi tải CV lên.
  const multipart = body instanceof FormData;
  if (body !== undefined && !multipart) headers['Content-Type'] = 'application/json';
  let response;
  try {
    response = await fetch(`/api/v1${path}`, {
      ...rest,
      method,
      credentials: 'same-origin',
      headers,
      body: body === undefined ? undefined : multipart ? body : JSON.stringify(body),
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError({ code: 'NETWORK_ERROR' }, 0);
  }
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new ApiError({ code: 'UNKNOWN' }, response.status);
  }
  if (!response.ok) throw new ApiError(payload.error, response.status);
  return payload;
}
export function queryString(values) {
  const params = new URLSearchParams();
  Object.entries(values).forEach(([key, value]) => {
    if (value !== '' && value !== null && value !== undefined) params.set(key, String(value));
  });
  return params.toString();
}
export async function downloadFile(path, fallbackName = 'CV.pdf') {
  const blob = await fetchFile(path);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fallbackName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function fetchFile(path, { signal, preview = false } = {}) {
  let response;
  try {
    response = await fetch(`/api/v1${path}`, {
      headers: preview ? { 'X-CV-Preview': '1' } : {},
      credentials: 'same-origin',
      cache: 'no-store',
      signal,
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError({ code: 'NETWORK_ERROR' }, 0);
  }
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    throw new ApiError(payload.error, response.status);
  }
  return response.blob();
}
export async function checkFileAccess(path, { signal } = {}) {
  const response = await fetch(`/api/v1${path}`, {
    method: 'HEAD',
    credentials: 'same-origin',
    cache: 'no-store',
    signal,
  });
  if (!response.ok) throw new ApiError({ code: 'FILE_UNAVAILABLE' }, response.status);
}
