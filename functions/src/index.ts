/**
 * Firebase Cloud Functions entry (2nd gen, Cloud Run). Hosting rewrites /api/** → this function.
 * Required env: ADMIN_EMAILS (comma-separated, first admins), STORAGE_BUCKET (optional).
 */
import { initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { onRequest } from "firebase-functions/v2/https";
import { claudeProvider } from "./ai/claude.js";
import { geminiProvider } from "./ai/gemini.js";
import { groqProvider, openaiProvider } from "./ai/openai.js";
import { createApp } from "./app.js";
import type { Deps } from "./context.js";
import { GcsFileStore } from "./files/store.js";
import { seedKnowledgeBase } from "./rag/index.js";
import { GcpSecretStore } from "./secrets/secretManager.js";
import { FirestoreStore } from "./store/firestore.js";

initializeApp();
const projectId = process.env.GCLOUD_PROJECT ?? process.env.GOOGLE_CLOUD_PROJECT ?? "";
const db = getFirestore();
db.settings({ ignoreUndefinedProperties: true });

const deps: Deps = {
  store: new FirestoreStore(db),
  secrets: new GcpSecretStore(projectId),
  providers: { claude: claudeProvider, openai: openaiProvider, gemini: geminiProvider, groq: groqProvider },
  devMode: false,
  adminEmails: (process.env.ADMIN_EMAILS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean),
  verifyToken: async (token) => {
    try { const d = await getAuth().verifyIdToken(token, true); return { uid: d.uid, email: d.email, name: d.name, picture: d.picture }; }
    catch { return null; }
  },
  fileStore: new GcsFileStore(getStorage().bucket(process.env.STORAGE_BUCKET || undefined)),
};

let seeded: Promise<void> | null = null;
const app = createApp(deps);
const handler = async (req: any, res: any) => {
  seeded ??= seedKnowledgeBase(deps).catch((e) => { console.error("[kb-seed]", e); seeded = null; });
  await seeded;
  return app(req, res);
};

export const api = onRequest({ region: "asia-northeast3", memory: "1GiB", timeoutSeconds: 300, concurrency: 40, maxInstances: 20 }, handler);
