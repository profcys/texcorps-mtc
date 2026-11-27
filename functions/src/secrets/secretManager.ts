import { SecretManagerServiceClient } from "@google-cloud/secret-manager";
import { SecretStore } from "./types.js";

/** Google Cloud Secret Manager backed store. Requires roles/secretmanager.admin for the Functions service account. */
export class GcpSecretStore implements SecretStore {
  private client = new SecretManagerServiceClient();
  constructor(private projectId: string) {}
  private name(ref: string) { return `projects/${this.projectId}/secrets/${ref}`; }
  async put(ref: string, value: string) {
    try {
      await this.client.createSecret({
        parent: `projects/${this.projectId}`, secretId: ref,
        secret: { replication: { automatic: {} }, labels: { app: "texcorps-mtc", kind: "user-llm-key" } },
      });
    } catch (e: any) { if (e?.code !== 6) throw e; } // 6 = ALREADY_EXISTS
    await this.client.addSecretVersion({ parent: this.name(ref), payload: { data: Buffer.from(value, "utf8") } });
    // disable older versions so only the latest is usable
    const [versions] = await this.client.listSecretVersions({ parent: this.name(ref) });
    const enabled = versions.filter((v) => v.state === "ENABLED").sort((a, b) => Number(b.createTime?.seconds ?? 0) - Number(a.createTime?.seconds ?? 0));
    for (const v of enabled.slice(1)) if (v.name) await this.client.destroySecretVersion({ name: v.name });
  }
  async get(ref: string) {
    try {
      const [v] = await this.client.accessSecretVersion({ name: `${this.name(ref)}/versions/latest` });
      return v.payload?.data ? Buffer.from(v.payload.data as Uint8Array).toString("utf8") : null;
    } catch (e: any) { if (e?.code === 5) return null; throw e; }
  }
  async delete(ref: string) {
    try { await this.client.deleteSecret({ name: this.name(ref) }); } catch (e: any) { if (e?.code !== 5) throw e; }
  }
}
