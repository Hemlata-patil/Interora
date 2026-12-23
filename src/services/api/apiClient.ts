// ─────────────────────────────────────────────────────────────────────────────
// Interora Frontend API Client
//
// Typed native fetch wrapper configured for the Express + Prisma backend.
// Uses HTTP-only cookie session authentication via the Vite dev proxy (/api).
// Tokens are NEVER stored in localStorage or accessible to client-side scripts.
// ─────────────────────────────────────────────────────────────────────────────

import { getFriendlyErrorMessage } from '@/utils/friendlyError';

export interface ApiResponse<T = unknown> {
  success: boolean;
  message?: string;
  data?: T;
  errors?: Record<string, string[]>;
}

export class ApiClientError extends Error {
  statusCode: number;
  errors?: Record<string, string[]>;

  constructor(statusCode: number, message: string, errors?: Record<string, string[]>) {
    super(message);
    this.name = 'ApiClientError';
    this.statusCode = statusCode;
    this.errors = errors;
  }
}

export interface RequestOptions extends RequestInit {
  params?: Record<string, string | number | boolean | undefined | null>;
  timeoutMs?: number;
}

const BASE_URL = '/api';

/**
 * Builds a query string from a params dictionary, omitting undefined and null values.
 */
function buildQueryString(params?: Record<string, string | number | boolean | undefined | null>): string {
  if (!params) return '';
  const searchParams = new URLSearchParams();
  for (const [key, val] of Object.entries(params)) {
    if (val !== undefined && val !== null) {
      searchParams.append(key, String(val));
    }
  }
  const qs = searchParams.toString();
  return qs ? `?${qs}` : '';
}

/**
 * Normalizes an API path to always resolve against BASE_URL.
 */
function resolveUrl(path: string, params?: Record<string, string | number | boolean | undefined | null>): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const fullPath = cleanPath.startsWith(BASE_URL) ? cleanPath : `${BASE_URL}${cleanPath}`;
  return `${fullPath}${buildQueryString(params)}`;
}

/**
 * Core HTTP request handler.
 */
async function request<T>(path: string, options: RequestOptions = {}): Promise<ApiResponse<T>> {
  const { params, headers, timeoutMs = 15000, signal, ...restOptions } = options;
  const url = resolveUrl(path, params);

  const mergedHeaders: HeadersInit = {
    Accept: 'application/json',
    ...headers,
  };

  if (restOptions.body && typeof restOptions.body === 'string' && !('Content-Type' in (mergedHeaders as Record<string, string>))) {
    (mergedHeaders as Record<string, string>)['Content-Type'] = 'application/json';
  }

  // Setup abort controller with timeout
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new Error(`Request timed out after ${timeoutMs}ms`));
  }, timeoutMs);

  if (signal) {
    signal.addEventListener('abort', () => controller.abort(signal.reason));
  }

  const fetchOptions: RequestInit = {
    ...restOptions,
    headers: mergedHeaders,
    credentials: 'include', // Guarantees HTTP-only session cookie is attached
    signal: controller.signal,
  };

  let response: Response;
  try {
    response = await fetch(url, fetchOptions);
  } catch (networkErr: any) {
    console.error('[API Client] Network/timeout error:', networkErr);
    if (controller.signal.aborted) {
      throw new ApiClientError(408, getFriendlyErrorMessage(networkErr, { statusCode: 408 }));
    }
    throw new ApiClientError(0, getFriendlyErrorMessage(networkErr, { statusCode: 0 }));
  } finally {
    clearTimeout(timer);
  }

  // Parse response body safely
  const text = await response.text();
  let parsed: any = null;
  if (text && text.trim().length > 0) {
    try {
      parsed = JSON.parse(text);
    } catch {
      // Non-JSON response (e.g. gateway error or HTML)
      parsed = { success: response.ok, message: text };
    }
  } else {
    parsed = { success: response.ok };
  }

  if (!response.ok) {
    const rawErrorMsg =
      parsed?.message ||
      (parsed?.errors ? Object.values(parsed.errors).flat().join(', ') : response.statusText) ||
      'Request failed';
    const friendlyMsg = getFriendlyErrorMessage(rawErrorMsg, { statusCode: response.status });
    throw new ApiClientError(response.status, friendlyMsg, parsed?.errors);
  }

  return parsed as ApiResponse<T>;
}

export const apiClient = {
  get: <T>(path: string, options?: RequestOptions) =>
    request<T>(path, { ...options, method: 'GET' }),

  post: <T>(path: string, body?: unknown, options?: RequestOptions) => {
    const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
    return request<T>(path, {
      ...options,
      method: 'POST',
      body: isFormData ? (body as BodyInit) : (body !== undefined ? JSON.stringify(body) : undefined),
    });
  },

  patch: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, {
      ...options,
      method: 'PATCH',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),

  put: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>(path, {
      ...options,
      method: 'PUT',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),

  delete: <T>(path: string, options?: RequestOptions) =>
    request<T>(path, { ...options, method: 'DELETE' }),
};

export default apiClient;
