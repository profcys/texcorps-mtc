/** Minimal document-store abstraction so the API runs on Firestore in production and in-memory in tests/dev. */
export type Doc = Record<string, any> & { id: string };
export interface Where { field: string; op: "==" | "array-contains" | "in"; value: unknown }
export interface ListOptions { where?: Where[]; orderBy?: string; desc?: boolean; limit?: number }

export interface Store {
  get<T = Doc>(path: string): Promise<(T & { id: string }) | null>;
  set(path: string, data: Record<string, any>): Promise<void>;
  update(path: string, data: Record<string, any>): Promise<void>;
  delete(path: string): Promise<void>;
  add(collectionPath: string, data: Record<string, any>): Promise<string>;
  list<T = Doc>(collectionPath: string, opts?: ListOptions): Promise<(T & { id: string })[]>;
  /** collection-group query across all teams (admin views) */
  listGroup<T = Doc>(collectionId: string, opts?: ListOptions): Promise<(T & { id: string })[]>;
  /** Optional vector search (Firestore findNearest). Returns null when unsupported. */
  vectorSearch?(collectionPath: string, field: string, vector: number[], limit: number): Promise<Doc[] | null>;
  newId(): string;
}

export function matches(doc: Record<string, any>, where: Where[] = []): boolean {
  return where.every((w) => {
    const v = doc[w.field];
    if (w.op === "==") return v === w.value;
    if (w.op === "array-contains") return Array.isArray(v) && v.includes(w.value);
    if (w.op === "in") return Array.isArray(w.value) && (w.value as unknown[]).includes(v);
    return false;
  });
}

export function sortAndLimit<T extends Record<string, any>>(rows: T[], opts: ListOptions = {}): T[] {
  let out = rows;
  if (opts.orderBy) {
    const k = opts.orderBy;
    out = [...out].sort((a, b) => (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0) * (opts.desc ? -1 : 1));
  }
  if (opts.limit) out = out.slice(0, opts.limit);
  return out;
}

/**
 * Firestore rejects arrays nested directly inside arrays (e.g. report table rows).
 * Inner arrays are stored as { __arr: [...] } and restored on read.
 */
export function encodeNested(v: any, inArray = false): any {
  if (Array.isArray(v)) { const out = v.map((x) => encodeNested(x, true)); return inArray ? { __arr: out } : out; }
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encodeNested(x, false)]));
  return v;
}
export function decodeNested(v: any): any {
  if (Array.isArray(v)) return v.map(decodeNested);
  if (v && typeof v === "object") {
    const keys = Object.keys(v);
    if (keys.length === 1 && keys[0] === "__arr" && Array.isArray(v.__arr)) return v.__arr.map(decodeNested);
    return Object.fromEntries(keys.map((k) => [k, decodeNested(v[k])]));
  }
  return v;
}
