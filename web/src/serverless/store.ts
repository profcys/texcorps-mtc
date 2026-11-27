import {
  addDoc, collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, limit as qLimit, orderBy as qOrderBy,
  query, setDoc, updateDoc, where as qWhere, type Firestore, type QueryConstraint,
} from "firebase/firestore";
import type { Doc, ListOptions, Store } from "@fn/store/types";
import { decodeNested, encodeNested, sortAndLimit } from "@fn/store/types";

/** JSON round-trip like the server store: undefined → null, Buffers/Dates → plain values. */
function clean(o: Record<string, any>): Record<string, any> {
  return encodeNested(JSON.parse(JSON.stringify(o, (_k, v) => (v === undefined ? null : v))));
}
const isTeamDoc = (path: string) => /^teams\/[^/]+$/.test(path);
/** Firestore rules check team leads with leadUids; keep it in sync with members on every team write. */
function withLeads(path: string, data: Record<string, any>) {
  if (isTeamDoc(path) && Array.isArray(data.members)) return { ...data, leadUids: data.members.filter((m: any) => m.role === "lead").map((m: any) => m.uid) };
  return data;
}

export class WebFirestoreStore implements Store {
  constructor(private db: Firestore) {}
  newId() { return doc(collection(this.db, "_ids")).id; }
  async get<T = Doc>(path: string) {
    const s = await getDoc(doc(this.db, path));
    return s.exists() ? ({ ...decodeNested(s.data()), id: s.id } as T & { id: string }) : null;
  }
  async set(path: string, data: Record<string, any>) { await setDoc(doc(this.db, path), clean(withLeads(path, data))); }
  async update(path: string, data: Record<string, any>) { await updateDoc(doc(this.db, path), clean(withLeads(path, data))); }
  async delete(path: string) { await deleteDoc(doc(this.db, path)); }
  async add(col: string, data: Record<string, any>) {
    if (col === "teams") { const ref = doc(collection(this.db, col)); await setDoc(ref, clean(withLeads(`teams/${ref.id}`, data))); return ref.id; }
    return (await addDoc(collection(this.db, col), clean(data))).id;
  }
  private constraints(opts: ListOptions): QueryConstraint[] {
    const c: QueryConstraint[] = (opts.where ?? []).map((w) => qWhere(w.field, w.op, w.value));
    if (!opts.where?.length) {
      if (opts.orderBy) c.push(qOrderBy(opts.orderBy, opts.desc ? "desc" : "asc"));
      if (opts.limit) c.push(qLimit(opts.limit));
    }
    return c;
  }
  async list<T = Doc>(col: string, opts: ListOptions = {}) {
    const s = await getDocs(query(collection(this.db, col), ...this.constraints(opts)));
    const rows = s.docs.map((d) => ({ ...decodeNested(d.data()), id: d.id })) as (T & { id: string })[];
    return opts.where?.length ? (sortAndLimit(rows as any[], opts) as typeof rows) : rows;
  }
  async listGroup<T = Doc>(id: string, opts: ListOptions = {}) {
    const s = await getDocs(query(collectionGroup(this.db, id), ...this.constraints(opts)));
    const rows = s.docs.map((d) => ({ ...decodeNested(d.data()), id: d.id, _path: d.ref.path })) as (T & { id: string })[];
    return opts.where?.length ? (sortAndLimit(rows as any[], opts) as typeof rows) : rows;
  }
}

/** AI API keys: secrets/{ref} readable only by the owner (Firestore rules). */
export class WebSecretStore {
  constructor(private db: Firestore) {}
  async put(ref: string, value: string) { await setDoc(doc(this.db, "secrets", ref), { value }); }
  async get(ref: string) { const s = await getDoc(doc(this.db, "secrets", ref)); return s.exists() ? String(s.data().value) : null; }
  async delete(ref: string) { await deleteDoc(doc(this.db, "secrets", ref)); }
}

/** Uploaded originals and generated PDFs live only for this browser session (reports are saved to Google Drive). */
export class SessionFileStore {
  private mem = new Map<string, Uint8Array>();
  async save(k: string, data: Uint8Array) { this.mem.set(k, data); }
  async read(k: string) { return (this.mem.get(k) as any) ?? null; }
  async remove(k: string) { this.mem.delete(k); }
}
