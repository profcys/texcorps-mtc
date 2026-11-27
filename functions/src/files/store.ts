import fs from "node:fs";
import path from "node:path";
import type { FileStore } from "../context.js";

/** Memory / local-disk file store for dev & tests. */
export class LocalFileStore implements FileStore {
  private mem = new Map<string, Buffer>();
  constructor(private dir?: string) { if (dir) fs.mkdirSync(dir, { recursive: true }); }
  private p(k: string) { return path.join(this.dir!, k.replace(/\.\./g, "_")); }
  async save(k: string, data: Buffer) {
    if (!this.dir) { this.mem.set(k, Buffer.from(data)); return; }
    fs.mkdirSync(path.dirname(this.p(k)), { recursive: true });
    fs.writeFileSync(this.p(k), data);
  }
  async read(k: string) {
    if (!this.dir) return this.mem.get(k) ?? null;
    return fs.existsSync(this.p(k)) ? fs.readFileSync(this.p(k)) : null;
  }
  async remove(k: string) { if (!this.dir) this.mem.delete(k); else fs.rmSync(this.p(k), { force: true }); }
}

/** Google Cloud Storage file store (production). Files are private; the API streams them after access checks. */
export class GcsFileStore implements FileStore {
  constructor(private bucket: any) {}
  async save(k: string, data: Buffer, contentType: string) { await this.bucket.file(k).save(data, { contentType, resumable: false }); }
  async read(k: string) {
    const f = this.bucket.file(k);
    const [exists] = await f.exists();
    if (!exists) return null;
    const [buf] = await f.download();
    return buf;
  }
  async remove(k: string) { await this.bucket.file(k).delete({ ignoreNotFound: true }); }
}
