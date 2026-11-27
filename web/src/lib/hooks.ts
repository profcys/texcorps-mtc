import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "./api";

export function useApi<T = any>(path: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(Boolean(path));
  const reload = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try { setData(await api.get<T>(path)); setError(null); } catch (e: any) { setError(e); } finally { setLoading(false); }
  }, [path, ...deps]);
  useEffect(() => { reload(); }, [reload]);
  return { data, error, loading, reload, setData };
}

/** Debounced autosave (spec ch6.4). */
export function useAutosave<T>(value: T, save: (v: T) => Promise<unknown>, enabled: boolean, ms = 1500) {
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const first = useRef(true);
  useEffect(() => {
    if (!enabled) return;
    if (first.current) { first.current = false; return; }
    setState("saving");
    const id = setTimeout(() => { save(value).then(() => setState("saved")).catch(() => setState("error")); }, ms);
    return () => clearTimeout(id);
  }, [JSON.stringify(value), enabled]);
  return state;
}
