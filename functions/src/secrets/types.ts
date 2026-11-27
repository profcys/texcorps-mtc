/** Per-user AI API keys are stored only server-side (spec:ch7.4). The store never returns raw keys to the client. */
export interface SecretStore {
  put(ref: string, value: string): Promise<void>;
  get(ref: string): Promise<string | null>;
  delete(ref: string): Promise<void>;
}
export function maskKey(key: string): string {
  const k = key.trim();
  if (k.length <= 8) return "****";
  return `${k.slice(0, 4)}…${k.slice(-4)}`;
}
export function secretRefFor(uid: string, provider: string): string {
  // Secret Manager ids: [A-Za-z0-9_-]{1,255}
  return `llm-key-${uid.replace(/[^A-Za-z0-9_-]/g, "_")}-${provider}`;
}
