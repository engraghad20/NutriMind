import { auth } from './firebase';

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// Stored strictly in memory (never localStorage) and bootstrapped from HttpOnly cookie via /api/auth/session
let localSessionToken: string | null = null;

export function setLocalAuthToken(token: string | null) {
  localSessionToken = token && token.trim() ? token.trim() : null;
}

export function getLocalAuthToken(): string | null {
  return localSessionToken;
}

export async function getAuthToken(): Promise<string | null> {
  if (localSessionToken) {
    return localSessionToken;
  }
  const user = auth.currentUser;
  if (!user) return null;
  return user.getIdToken();
}

export interface ApiFetchOptions extends RequestInit {
  skipAuth?: boolean;
}

export async function apiFetch<T>(
  url: string,
  options: ApiFetchOptions = {}
): Promise<T> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new ApiError('OFFLINE', 0);
  }

  const { skipAuth = false, ...fetchOptions } = options;
  const headers = new Headers(fetchOptions.headers || {});
  headers.set('X-Requested-With', 'XMLHttpRequest');

  if (!skipAuth && !headers.has('Authorization')) {
    const token = await getAuthToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }
  if (fetchOptions.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const controller = new AbortController();
  let timedOut = false;
  const timeoutId =
    !fetchOptions.signal
      ? setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, 20_000)
      : null;

  let res: Response;
  const doFetch = async (overrideToken?: string) => {
    const reqHeaders = new Headers(headers);
    if (overrideToken) {
      reqHeaders.set('Authorization', `Bearer ${overrideToken}`);
    }
    return fetch(url, {
      ...fetchOptions,
      signal: fetchOptions.signal ?? controller.signal,
      credentials: 'same-origin',
      headers: reqHeaders,
    });
  };
  try {
    res = await doFetch();
    // Automatically refresh Firebase ID token once if expired/rejected with 401
    if (
      res.status === 401 &&
      !skipAuth &&
      !localSessionToken &&
      auth.currentUser &&
      !fetchOptions.signal?.aborted
    ) {
      const freshToken = await auth.currentUser.getIdToken(true).catch(() => null);
      if (freshToken) {
        res = await doFetch(freshToken);
      }
    }
  } catch (err: unknown) {
    if (timedOut) {
      throw new ApiError('TIMEOUT', 0, 'TIMEOUT');
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError('CANCELLED', 0, 'CANCELLED');
    }
    throw new ApiError('NETWORK_ERROR', 0, 'NETWORK_ERROR');
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    let code: string | undefined;
    try {
      const contentType = res.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const json = (await res.json()) as { error?: string; code?: string };
        if (json?.error) message = json.error;
        if (json?.code) code = json.code;
      }
    } catch {
      // ignore non-json error body
    }
    throw new ApiError(message, res.status, code);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new ApiError('INVALID_RESPONSE', res.status, 'INVALID_RESPONSE');
  }

  try {
    return (await res.json()) as T;
  } catch {
    throw new ApiError('INVALID_RESPONSE', res.status, 'INVALID_RESPONSE');
  }
}

export interface StreamVerifiedMealSuggestion {
  titleEn: string;
  titleAr: string;
  mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'drink';
  quantityGrams: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
  verification?: 'verified_recipe' | 'verified_food' | 'estimated';
  sourceLabelEn?: string;
  sourceLabelAr?: string;
  recipeId?: string;
  foodId?: number;
}

export interface AssistantStreamMeta {
  lang?: 'ar' | 'en';
  intent?: string;
  guardrailReason?: string;
  clinicalBoundary?: boolean;
}

export async function streamAssistantChat(params: {
  message: string;
  history: Array<{ role: 'user' | 'model'; text: string }>;
  lang: 'ar' | 'en';
  sharePersonalContext: boolean;
  signal?: AbortSignal;
  onChunk: (chunk: string) => void;
  onVerifiedSuggestions?: (
    suggestions: StreamVerifiedMealSuggestion[],
    meta?: AssistantStreamMeta
  ) => void;
}) {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new ApiError('OFFLINE', 0);
  }

  const token = await getAuthToken();
  const controller = new AbortController();
  let abortedByTimeout = false;
  let abortedByCaller = false;
  const onExternalAbort = () => {
    abortedByCaller = true;
    controller.abort();
  };
  if (params.signal) {
    if (params.signal.aborted) {
      throw new ApiError('CANCELLED', 0, 'CANCELLED');
    }
    params.signal.addEventListener('abort', onExternalAbort, { once: true });
  }
  const cleanupSignal = () => {
    if (params.signal) {
      params.signal.removeEventListener('abort', onExternalAbort);
    }
  };
  let inactivityTimer: ReturnType<typeof setTimeout> | null = null;
  const resetTimeout = () => {
    if (inactivityTimer) clearTimeout(inactivityTimer);
    inactivityTimer = setTimeout(() => {
      abortedByTimeout = true;
      controller.abort();
    }, 35_000);
  };
  resetTimeout();

  let res: Response;
  try {
    res = await fetch('/api/ai/assistant', {
      method: 'POST',
      credentials: 'same-origin',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        message: params.message,
        history: params.history,
        lang: params.lang,
        sharePersonalContext: params.sharePersonalContext,
      }),
    });
  } catch (err: unknown) {
    if (inactivityTimer) clearTimeout(inactivityTimer);
    cleanupSignal();
    if (abortedByCaller) {
      throw new ApiError('CANCELLED', 0, 'CANCELLED');
    }
    if (abortedByTimeout || (err instanceof DOMException && err.name === 'AbortError')) {
      throw new ApiError(
        params.lang === 'ar'
          ? 'استغرق الرد وقتًا أطول من المعتاد. يرجى المحاولة مرة أخرى.'
          : 'The assistant took too long to respond. Please try again.',
        504,
        'TIMEOUT'
      );
    }
    throw err;
  }

  if (!res.ok || !res.body) {
    if (inactivityTimer) clearTimeout(inactivityTimer);
    cleanupSignal();
    let msg = 'Assistant service is temporarily unavailable.';
    let code: string | undefined;
    try {
      const json = (await res.json()) as { error?: string; code?: string };
      if (json?.error) msg = json.error;
      if (json?.code) code = json.code;
    } catch {
      // ignore
    }
    throw new ApiError(msg, res.status, code);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let receivedAnyChunk = false;

  try {
    while (true) {
      const { done, value } = await reader.read();
      resetTimeout();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (line.startsWith(':')) continue;
        if (!line.startsWith('data: ')) continue;
        const raw = line.slice(6).trim();
        if (!raw) continue;
        try {
          const parsed = JSON.parse(raw) as {
            chunk?: string;
            verifiedSuggestions?: StreamVerifiedMealSuggestion[];
            meta?: AssistantStreamMeta;
            error?: string;
            code?: string;
            done?: boolean;
          };
          if (parsed.error) {
            throw new ApiError(
              parsed.error,
              parsed.code === 'RATE_LIMIT' ? 429 : 502,
              parsed.code
            );
          }
          if (parsed.chunk) {
            receivedAnyChunk = true;
            params.onChunk(parsed.chunk);
          }
          if (parsed.verifiedSuggestions) {
            params.onVerifiedSuggestions?.(parsed.verifiedSuggestions, parsed.meta);
          }
        } catch (e) {
          if (e instanceof ApiError) throw e;
        }
      }
    }
  } catch (err: unknown) {
    if (abortedByCaller) {
      throw new ApiError('CANCELLED', 0, 'CANCELLED');
    }
    if (abortedByTimeout || (err instanceof DOMException && err.name === 'AbortError')) {
      throw new ApiError(
        params.lang === 'ar'
          ? 'انتهت مهلة الاتصال بالمساعد الذكي. اضغط إعادة المحاولة.'
          : 'Connection timed out while waiting for a reply. Please retry.',
        504,
        'TIMEOUT'
      );
    }
    throw err;
  } finally {
    if (inactivityTimer) clearTimeout(inactivityTimer);
    cleanupSignal();
  }

  if (!receivedAnyChunk) {
    throw new ApiError(
      params.lang === 'ar'
        ? 'لم يصل رد كامل من المساعد الذكي. اضغط إعادة المحاولة.'
        : 'No response was received from the assistant. Please retry.',
      502,
      'EMPTY_RESPONSE'
    );
  }
}
