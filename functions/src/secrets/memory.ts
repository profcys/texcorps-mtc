import crypto from "node:crypto";
import { SecretStore } from "./types.js";

/** Dev/test secret store: AES-256-GCM encrypted at rest in memory. Never use in production. */
export class MemorySecretStore implements SecretStore {
  private key: Buffer;
  private data = new Map<string, string>();
  constructor(passphrase = "dev-only-passphrase") { this.key = crypto.createHash("sha256").update(passphrase).digest(); }
  async put(ref: string, value: string) {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv("aes-256-gcm", this.key, iv);
    const enc = Buffer.concat([c.update(value, "utf8"), c.final()]);
    this.data.set(ref, Buffer.concat([iv, c.getAuthTag(), enc]).toString("base64"));
  }
  async get(ref: string) {
    const raw = this.data.get(ref);
    if (!raw) return null;
    const buf = Buffer.from(raw, "base64");
    const d = crypto.createDecipheriv("aes-256-gcm", this.key, buf.subarray(0, 12));
    d.setAuthTag(buf.subarray(12, 28));
    return Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString("utf8");
  }
  async delete(ref: string) { this.data.delete(ref); }
  /** test helper: proves values are not stored in plaintext */
  rawFor(ref: string) { return this.data.get(ref); }
}
