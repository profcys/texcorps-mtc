import { createContext, useContext, useState, type ReactNode, type ButtonHTMLAttributes } from "react";
import { ApiError } from "../lib/api";
import { useI18n } from "../lib/i18n";

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

type Variant = "primary" | "secondary" | "danger" | "ghost" | "teal" | "navy";
const V: Record<Variant, string> = {
  primary: "bg-s1-600 text-white hover:bg-s1-700", teal: "bg-s2-600 text-white hover:bg-s2-700", navy: "bg-navy-700 text-white hover:bg-navy-800",
  secondary: "bg-white border border-slate-300 text-slate-700 hover:bg-slate-50", danger: "bg-rose-600 text-white hover:bg-rose-700", ghost: "text-slate-600 hover:bg-slate-100",
};
export function Button({ variant = "primary", busy, className, children, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; busy?: boolean }) {
  return (
    <button {...p} disabled={p.disabled || busy} className={cx("inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50", V[variant], className)}>
      {busy && <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />}
      {children}
    </button>
  );
}

export function Card({ title, actions, children, className, tone }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; tone?: "s1" | "s2" | "navy" }) {
  const bar = tone === "s1" ? "border-t-4 border-t-s1-500" : tone === "s2" ? "border-t-4 border-t-s2-500" : tone === "navy" ? "border-t-4 border-t-navy-700" : "";
  return (
    <section className={cx("card print-avoid-break", bar, className)}>
      {(title || actions) && <div className="mb-3 flex flex-wrap items-center justify-between gap-2">{title && <h3>{title}</h3>}<div className="flex flex-wrap gap-2">{actions}</div></div>}
      {children}
    </section>
  );
}

const BADGE: Record<string, string> = {
  ai: "bg-violet-100 text-violet-800", mock: "bg-amber-100 text-amber-800", real: "bg-emerald-100 text-emerald-800", warn: "bg-orange-100 text-orange-800",
  red: "bg-rose-100 text-rose-800", yellow: "bg-yellow-100 text-yellow-800", green: "bg-green-100 text-green-800", gray: "bg-slate-100 text-slate-700",
  s1: "bg-s1-100 text-s1-700", s2: "bg-s2-100 text-s2-700", navy: "bg-navy-100 text-navy-700",
};
export function Badge({ tone = "gray", children, title }: { tone?: keyof typeof BADGE | string; children: ReactNode; title?: string }) {
  return <span title={title} className={cx("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium", BADGE[tone] ?? BADGE.gray)}>{children}</span>;
}
/** Source labels required by spec ch31 (AI vs mock vs real). */
export const AIBadge = () => { const { t } = useI18n(); return <Badge tone="ai">{t("AI 의견", "AI opinion")}</Badge>; };
export const MockBadge = () => { const { t } = useI18n(); return <Badge tone="mock">{t("[모의] 실제 고객 증거 아님", "[Mock] not real evidence")}</Badge>; };
export const RealBadge = () => { const { t } = useI18n(); return <Badge tone="real">{t("실제 증거", "Real evidence")}</Badge>; };

export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "error" | "ai" | "ok"; children: ReactNode }) {
  const c = { info: "border-s1-100 bg-s1-50 text-s1-700", warn: "border-orange-200 bg-orange-50 text-orange-800", error: "border-rose-200 bg-rose-50 text-rose-800", ai: "border-violet-200 bg-violet-50 text-violet-800", ok: "border-emerald-200 bg-emerald-50 text-emerald-800" }[tone];
  return <div role={tone === "error" ? "alert" : undefined} className={cx("rounded-md border px-3 py-2 text-sm", c)}>{children}</div>;
}

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useI18n();
  if (!error) return null;
  const e = error as ApiError;
  return (
    <Notice tone="error">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>{e.message ?? String(error)}</span>
        {onRetry && (e.retryable || !e.status || e.status >= 500 || e.status === 429) && <Button variant="secondary" onClick={onRetry}>{t("다시 시도", "Retry")}</Button>}
      </div>
      {e.code === "no_key" && <div className="mt-1">{t("설정 → AI 모델 및 API 키에서 키를 등록하세요.", "Register a key in Settings → AI models & keys.")}</div>}
      {e.code === "google_token_required" && <div className="mt-1">{t("상단의 'Google 계정 다시 연결'을 누르세요.", "Click 'Reconnect Google' in the header.")}</div>}
      {Array.isArray(e.details?.errors) && <ul className="mt-1 list-disc pl-5">{e.details.errors.map((x: string) => <li key={x}>{x}</li>)}</ul>}
    </Notice>
  );
}

export function Spinner({ label }: { label?: string }) {
  return <div className="flex items-center gap-2 py-6 text-sm text-slate-500"><span className="h-4 w-4 animate-spin rounded-full border-2 border-s1-500 border-t-transparent" />{label ?? "불러오는 중…"}</div>;
}
export function Empty({ children }: { children: ReactNode }) { return <div className="rounded-md border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">{children}</div>; }

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 no-print" role="dialog" aria-modal onClick={onClose}>
      <div className={cx("mt-10 w-full rounded-xl bg-white shadow-xl", wide ? "max-w-4xl" : "max-w-xl")} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b px-4 py-3"><h2>{title}</h2><button aria-label="close" className="rounded p-1 text-slate-500 hover:bg-slate-100" onClick={onClose}>✕</button></div>
        <div className="max-h-[75vh] overflow-y-auto p-4">{children}</div>
      </div>
    </div>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: { tabs: { key: T; label: ReactNode }[]; value: T; onChange: (k: T) => void }) {
  return (
    <div className="no-print mb-4 flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist">
      {tabs.map((t) => (
        <button key={t.key} role="tab" aria-selected={value === t.key} onClick={() => onChange(t.key)}
          className={cx("whitespace-nowrap border-b-2 px-3 py-2 text-sm", value === t.key ? "border-s1-600 font-semibold text-s1-700" : "border-transparent text-slate-500 hover:text-slate-800")}>{t.label}</button>
      ))}
    </div>
  );
}

export function Field({ label, hint, children, required }: { label: ReactNode; hint?: ReactNode; children: ReactNode; required?: boolean }) {
  return <label className="block"><span className="label">{label}{required && <span className="text-rose-600"> *</span>}</span>{children}{hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}</label>;
}

export function List({ items }: { items?: string[] }) {
  if (!items?.length) return <span className="text-slate-400">-</span>;
  return <ul className="list-disc space-y-0.5 pl-5">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>;
}

// ---------------------------------------------------------------- toasts
type Toast = { id: number; text: string; tone: "ok" | "error" | "info" };
const ToastCtx = createContext<(text: string, tone?: Toast["tone"]) => void>(() => {});
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, set] = useState<Toast[]>([]);
  const push = (text: string, tone: Toast["tone"] = "ok") => { const id = Date.now() + Math.random(); set((s) => [...s, { id, text, tone }]); setTimeout(() => set((s) => s.filter((x) => x.id !== id)), 4500); };
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="no-print fixed bottom-4 right-4 z-[60] flex max-w-sm flex-col gap-2" aria-live="polite">
        {items.map((t) => <div key={t.id} className={cx("rounded-md px-4 py-2 text-sm text-white shadow-lg", t.tone === "error" ? "bg-rose-600" : t.tone === "info" ? "bg-navy-700" : "bg-emerald-600")}>{t.text}</div>)}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

/** Wraps an async action with busy state and error toast. */
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const run = async <T,>(key: string, fn: () => Promise<T>, ok?: string): Promise<T | undefined> => {
    setBusy(key); setError(null);
    try { const r = await fn(); if (ok) toast(ok); return r; }
    catch (e: any) { setError(e); toast(e?.message ?? "오류", "error"); return undefined; }
    finally { setBusy(null); }
  };
  return { busy, error, run, setError };
}
