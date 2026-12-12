let inMemoryToken: string | null = null;
let unauthorizedHandler: ((suspended?: boolean) => void) | null = null;

const studioListeners = new Set<() => void>();

const API_BASE = ((import.meta as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL || '')
  .trim()
  .replace(/\/+$/, '');

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export function setUnauthorizedHandler(handler: ((suspended?: boolean) => void) | null): void {
  unauthorizedHandler = handler;
}

export function subscribeStudioChanged(listener: () => void): () => void {
  studioListeners.add(listener);
  return () => {
    studioListeners.delete(listener);
  };
}

export function notifyStudioChanged(): void {
  for (const listener of studioListeners) {
    listener();
  }
}

const STATIC_HOST_ERR =
  'تعذر الاتصال بخادم النظام (/api). عند النشر على Cloudflare Workers أو Pages، تأكد من تفعيل worker.ts عبر wrangler.jsonc وربط قاعدة بيانات D1 باسم DB من Settings -> Bindings ثم إعادة النشر.';

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { skipAuth?: boolean } = {}
): Promise<T> {
  const { skipAuth = false, headers: customHeaders, ...rest } = options;
  const headers = new Headers(customHeaders);

  if (rest.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (!skipAuth) {
    if (!inMemoryToken) {
      throw new Error('يرجى تسجيل الدخول أولاً.');
    }
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  const targetUrl = path.startsWith('http') ? path : `${API_BASE}${path}`;
  let response: Response;
  try {
    response = await fetch(targetUrl, {
      ...rest,
      headers,
    });
  } catch {
    throw new Error('تعذر الاتصال بالخادم. يرجى التحقق من الشبكة وتشغيل الخادم.');
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error(STATIC_HOST_ERR);
  }

  const payload = await response.json().catch(() => null);
  if (!payload) {
    throw new Error(STATIC_HOST_ERR);
  }

  if (!response.ok) {
    const data = payload as { error?: string; suspended?: boolean };
    if (!skipAuth && response.status === 401 && unauthorizedHandler) {
      unauthorizedHandler(false);
    } else if (!skipAuth && response.status === 403 && data?.suspended && unauthorizedHandler) {
      unauthorizedHandler(true);
    }
    throw new Error(data?.error || 'تعذر تنفيذ الطلب على الخادم.');
  }

  return payload as T;
}
