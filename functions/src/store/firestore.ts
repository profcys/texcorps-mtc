import type { Firestore, Query } from "firebase-admin/firestore";
import { FieldValue } from "firebase-admin/firestore";
import { Doc, ListOptions, Store, decodeNested, encodeNested, sortAndLimit } from "./types.js";

export class FirestoreStore implements Store {
  constructor(private db: Firestore) {}
  newId() { return this.db.collection("_ids").doc().id; }
  async get<T = Doc>(path: string) {
    const s = await this.db.doc(path).get();
    return s.exists ? ({ ...decodeNested(s.data()), id: s.id } as T & { id: string }) : null;
  }
  async set(path: string, data: Record<string, any>) { await this.db.doc(path).set(clean(data)); }
  async update(path: string, data: Record<string, any>) { await this.db.doc(path).update(clean(data)); }
  async delete(path: string) { await this.db.recursiveDelete(this.db.doc(path)); }
  async add(col: string, data: Record<string, any>) { const r = await this.db.collection(col).add(clean(data)); return r.id; }
  private apply(q: Query, opts: ListOptions) {
    for (const w of opts.where ?? []) q = q.where(w.field, w.op, w.value);
    // filtered queries are sorted in memory (no composite indexes needed); unfiltered use server-side order+limit
    if (opts.where?.length) return q;
    if (opts.orderBy) q = q.orderBy(opts.orderBy, opts.desc ? "desc" : "asc");
    if (opts.limit) q = q.limit(opts.limit);
    return q;
  }
  async list<T = Doc>(col: string, opts: ListOptions = {}) {
    const s = await this.apply(this.db.collection(col), opts).get();
    const rows = s.docs.map((d) => ({ ...decodeNested(d.data()), id: d.id })) as (T & { id: string })[];
    return opts.where?.length ? (sortAndLimit(rows as any[], opts) as typeof rows) : rows;
  }
  async listGroup<T = Doc>(collectionId: string, opts: ListOptions = {}) {
    const s = await this.apply(this.db.collectionGroup(collectionId), opts).get();
    const rows = s.docs.map((d) => ({ ...decodeNested(d.data()), id: d.id, _path: d.ref.path })) as (T & { id: string })[];
    return opts.where?.length ? (sortAndLimit(rows as any[], opts) as typeof rows) : rows;
  }
  async vectorSearch(col: string, field: string, vector: number[], limit: number) {
    try {
      const q = this.db.collection(col).findNearest({ vectorField: field, queryVector: FieldValue.vector(vector), limit, distanceMeasure: "COSINE" });
      const s = await q.get();
      return s.docs.map((d) => ({ ...decodeNested(d.data()), id: d.id }));
    } catch { return null; }
  }
}

function clean(o: Record<string, any>): Record<string, any> {
  return encodeNested(JSON.parse(JSON.stringify(o, (_k, v) => (v === undefined ? null : v))));
}
