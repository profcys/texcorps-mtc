/** Local development server: in-memory store persisted to .dev-data, mock AI provider, x-dev-user auth. Never deploy. */
import path from "node:path";
import fs from "node:fs";
import { claudeProvider } from "./ai/claude.js";
import { geminiProvider } from "./ai/gemini.js";
import { mockProvider } from "./ai/mock.js";
import { groqProvider, openaiProvider } from "./ai/openai.js";
import { createApp } from "./app.js";
import type { Deps } from "./context.js";
import { LocalFileStore } from "./files/store.js";
import { seedKnowledgeBase } from "./rag/index.js";
import { MemorySecretStore } from "./secrets/memory.js";
import { MemoryStore } from "./store/memory.js";

if (!process.env.DEV_MODE) { console.error("dev-server requires DEV_MODE=1"); process.exit(1); }
const dir = path.resolve(process.env.DEV_DATA_DIR ?? ".dev-data");
fs.mkdirSync(dir, { recursive: true });
const deps: Deps = {
  store: new MemoryStore(path.join(dir, "store.json")),
  secrets: new MemorySecretStore(process.env.DEV_SECRET_PASSPHRASE ?? "dev-only-passphrase"),
  providers: { claude: claudeProvider, openai: openaiProvider, gemini: geminiProvider, groq: groqProvider, mock: mockProvider } as Deps["providers"],
  devMode: true,
  adminEmails: (process.env.ADMIN_EMAILS ?? "admin@example.com").split(",").map((s) => s.trim().toLowerCase()),
  verifyToken: async () => null,
  fileStore: new LocalFileStore(path.join(dir, "files")),
};
await seedKnowledgeBase(deps);
const port = Number(process.env.PORT ?? 8787);
createApp(deps).listen(port, () => console.log(`[dev] TeX-Corps MTC API on http://localhost:${port}/api (DEV_MODE, mock AI available)`));
