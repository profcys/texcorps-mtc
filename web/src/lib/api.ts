import { DEV_LOGIN, SERVERLESS, firebaseApp, getDevUser, getGoogleToken, getIdToken } from "./auth";

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string, public details?: any, public retryable?: boolean) { super(message); }
}

async function headers(extra: Record<string, string> = {}) {
  const h: Record<string, string> = { ...extra };
  if (DEV_LOGIN) { const u = getDevUser(); if (u) h["x-dev-user"] = u; }
  else { const t = await getIdToken(); if (t) h.Authorization = `Bearer ${t}`; }
  const g = getGoogleToken();
  if (g) h["x-google-access-token"] = g;
  return h;
}

/** Same request/response shape as fetch('/api…'), served by the in-browser backend on the free plan. */
async function local(method: string, path: string, body?: unknown) {
  const { dispatch } = await import("../serverless/backend");
  const r = await dispatch(firebaseApp()!, method, path, body, await headers());
  const ct = r.headers["content-type"] ?? "application/json";
  const blob = () => new Blob([r.body instanceof Uint8Array ? (r.body as any) : typeof r.body === "string" ? r.body : JSON.stringify(r.body)], { type: ct });
  return {
    ok: r.status < 400, status: r.status,
    headers: { get: (k: string) => r.headers[k.toLowerCase()] ?? (k.toLowerCase() === "content-type" ? ct : null) },
    json: async () => (typeof r.body === "string" ? JSON.parse(r.body) : r.body),
    text: async () => (typeof r.body === "string" ? r.body : JSON.stringify(r.body)),
    blob: async () => blob(),
  };
}
async function send(method: string, path: string, init: { headers?: Record<string, string>; body?: unknown } = {}): Promise<any> {
  if (SERVERLESS) return local(method, path, init.body);
  return fetch(`/api${path}`, { method, headers: init.headers ?? (await headers()), body: init.body === undefined ? undefined : init.body instanceof FormData ? init.body : JSON.stringify(init.body) });
}

async function call<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  const isForm = body instanceof FormData;
  const res = await send(method, path, { headers: await headers(isForm || body === undefined ? {} : { "Content-Type": "application/json" }), body });
  const ct = res.headers.get("content-type") ?? "";
  const data = ct.includes("json") ? await res.json() : await res.text();
  if (!res.ok) throw new ApiError(res.status, (data as any)?.error ?? `요청 실패 (${res.status})`, (data as any)?.code, (data as any)?.details, (data as any)?.retryable);
  return data as T;
}

export const api = {
  get: <T = any>(p: string) => call<T>("GET", p),
  post: <T = any>(p: string, b: unknown = {}) => call<T>("POST", p, b),
  put: <T = any>(p: string, b: unknown) => call<T>("PUT", p, b),
  patch: <T = any>(p: string, b: unknown) => call<T>("PATCH", p, b),
  del: <T = any>(p: string, b?: unknown) => call<T>("DELETE", p, b),
  /** Authenticated file download (PDF / CSV / backup). */
  async download(path: string, fallbackName: string) {
    const res = await send("GET", path);
    if (!res.ok) { const j = await res.json().catch(() => ({})); throw new ApiError(res.status, j.error ?? "다운로드 실패"); }
    const cd = res.headers.get("content-disposition") ?? "";
    const m = cd.match(/filename\*=UTF-8''([^;]+)/) ?? cd.match(/filename=([^;]+)/);
    const name = m ? decodeURIComponent(m[1].replace(/"/g, "")) : fallbackName;
    const blob = await res.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  },
  async html(path: string) { const res = await send("GET", path); return res.text(); },
};
