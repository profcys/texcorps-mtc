import { randomUUID } from "node:crypto";
import fs from "node:fs";
import { Doc, ListOptions, Store, matches, sortAndLimit } from "./types.js";

/** In-memory store (tests, local dev). Optional JSON persistence for the dev server. */
export class MemoryStore implements Store {
  data = new Map<string, Record<string, any>>();
  constructor(private persistFile?: string) {
    if (persistFile && fs.existsSync(persistFile)) {
      const raw = JSON.parse(fs.readFileSync(persistFile, "utf8"));
      for (const [k, v] of Object.entries(raw)) this.data.set(k, v as any);
    }
  }
  private flush() {
    if (!this.persistFile) return;
    fs.writeFileSync(this.persistFile, JSON.stringify(Object.fromEntries(this.data)));
  }
  private clone<T>(v: T): T { return v === undefined ? v : JSON.parse(JSON.stringify(v)); }
  newId() { return randomUUID().replace(/-/g, "").slice(0, 20); }
  async get<T = Doc>(path: string) {
    const d = this.data.get(path);
    return d ? ({ ...this.clone(d), id: path.split("/").pop()! } as T & { id: string }) : null;
  }
  async set(path: string, data: Record<string, any>) { this.data.set(path, this.clone(stripUndef(data))); this.flush(); }
  async update(path: string, data: Record<string, any>) {
    const cur = this.data.get(path);
    if (!cur) throw Object.assign(new Error(`not found: ${path}`), { status: 404 });
    const next = { ...cur };
    for (const [k, v] of Object.entries(stripUndef(data))) setDeep(next, k, this.clone(v));
    this.data.set(path, next); this.flush();
  }
  async delete(path: string) {
    this.data.delete(path);
    for (const k of [...this.data.keys()]) if (k.startsWith(path + "/")) this.data.delete(k);
    this.flush();
  }
  async add(col: string, data: Record<string, any>) { const id = this.newId(); await this.set(`${col}/${id}`, data); return id; }
  async list<T = Doc>(col: string, opts: ListOptions = {}) {
    const depth = col.split("/").length + 1;
    const rows: any[] = [];
    for (const [k, v] of this.data) {
      if (k.startsWith(col + "/") && k.split("/").length === depth && matches(v, opts.where)) rows.push({ ...this.clone(v), id: k.split("/").pop() });
    }
    return sortAndLimit(rows, opts) as (T & { id: string })[];
  }
  async listGroup<T = Doc>(collectionId: string, opts: ListOptions = {}) {
    const rows: any[] = [];
    for (const [k, v] of this.data) {
      const parts = k.split("/");
      if (parts.length >= 2 && parts[parts.length - 2] === collectionId && matches(v, opts.where)) {
        rows.push({ ...this.clone(v), id: parts[parts.length - 1], _path: k });
      }
    }
    return sortAndLimit(rows, opts) as (T & { id: string })[];
  }
}

function stripUndef(o: Record<string, any>) {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
}
/** supports "a.b.c" dotted paths like Firestore update() */
function setDeep(obj: Record<string, any>, key: string, value: unknown) {
  const parts = key.split(".");
  let cur = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (typeof cur[parts[i]] !== "object" || cur[parts[i]] === null) cur[parts[i]] = {};
    cur = cur[parts[i]];
  }
  cur[parts[parts.length - 1]] = value;
}
