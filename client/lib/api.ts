const BASE = "/api/v1";
const ACCESS = "orbit.accessToken";
const REFRESH = "orbit.refreshToken";
const EXPIRES = "orbit.expiresAt";

export type Tokens = { accessToken: string; refreshToken: string; expiresIn: number };

export type Paged<T> = { items: T[]; total: number; page: number; limit: number };

export class ApiError extends Error {
  status: number;
  errors?: { path: string; message: string }[];
  constructor(status: number, message: string, errors?: { path: string; message: string }[]) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}

function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function hasSession() {
  return !!read(REFRESH);
}

export function saveTokens(tokens: Tokens) {
  localStorage.setItem(ACCESS, tokens.accessToken);
  localStorage.setItem(REFRESH, tokens.refreshToken);
  localStorage.setItem(EXPIRES, String(Date.now() + tokens.expiresIn * 1000));
}

export function clearTokens() {
  localStorage.removeItem(ACCESS);
  localStorage.removeItem(REFRESH);
  localStorage.removeItem(EXPIRES);
}

let refreshing: Promise<boolean> | null = null;

function refreshTokens() {
  if (!refreshing) {
    refreshing = (async () => {
      const refreshToken = read(REFRESH);
      if (!refreshToken) return false;
      const res = await fetch(`${BASE}/auth/refresh`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) {
        clearTokens();
        return false;
      }
      saveTokens(await res.json());
      return true;
    })().finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
}

async function accessToken() {
  const expiresAt = Number(read(EXPIRES) ?? 0);
  if (read(REFRESH) && Date.now() > expiresAt - 60_000) await refreshTokens();
  return read(ACCESS);
}

type Options = {
  method?: string;
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined | null>;
};

export function buildUrl(path: string, query?: Options["query"]) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  }
  const qs = params.toString();
  return `${BASE}${path}${qs ? `?${qs}` : ""}`;
}

async function send(path: string, options: Options, retry: boolean): Promise<Response> {
  const token = await accessToken();
  const isForm = options.body instanceof FormData;
  const res = await fetch(buildUrl(path, options.query), {
    method: options.method ?? (options.body !== undefined ? "POST" : "GET"),
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.body !== undefined && !isForm ? { "Content-Type": "application/json" } : {}),
    },
    body: options.body === undefined ? undefined : isForm ? (options.body as FormData) : JSON.stringify(options.body),
  });
  if (res.status === 401 && retry && read(REFRESH) && !path.startsWith("/auth/login")) {
    if (await refreshTokens()) return send(path, options, false);
    if (typeof window !== "undefined" && !window.location.pathname.startsWith("/login")) window.location.href = "/login";
  }
  if (!res.ok) {
    let data: { message?: string; errors?: { path: string; message: string }[] } = {};
    try {
      data = await res.json();
    } catch {}
    const detail = data.errors?.length ? `: ${data.errors.map((e) => `${e.path ? `${e.path} ` : ""}${e.message}`).join(", ")}` : "";
    throw new ApiError(res.status, `${data.message ?? res.statusText}${detail}`, data.errors);
  }
  return res;
}

export async function api<T = unknown>(path: string, options: Options = {}): Promise<T> {
  const res = await send(path, options, true);
  if (res.status === 204) return undefined as T;
  const type = res.headers.get("content-type") ?? "";
  return (type.includes("application/json") ? res.json() : res.text()) as Promise<T>;
}

export async function download(path: string, fileName: string, query?: Options["query"]) {
  const res = await send(path, { query }, true);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

export function money(value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "object" && value && "$numberDecimal" in value) return Number((value as { $numberDecimal: string }).$numberDecimal);
  return Number(value);
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Something went wrong";
}
