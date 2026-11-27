/**
 * In-browser backend for the free (Spark) plan: runs the same API route modules as Cloud Functions,
 * on top of Firestore with security rules (firestore.serverless.rules.tpl) as the enforcement layer.
 */
import "./polyfill";
import { getAuth } from "firebase/auth";
import { getFirestore, connectFirestoreEmulator, initializeFirestore, type Firestore } from "firebase/firestore";
import type { FirebaseApp } from "firebase/app";
import { claudeProvider } from "@fn/ai/claude";
import { geminiProvider } from "@fn/ai/gemini";
import { groqProvider, openaiProvider } from "@fn/ai/openai";
import { mockProvider } from "@fn/ai/mock";
import type { Deps } from "@fn/context";
import { authMiddleware, errorHandler } from "@fn/http";
import { adminRoutes } from "@fn/routes/admin";
import { aiRoutes } from "@fn/routes/ai";
import { bmcRoutes } from "@fn/routes/bmc";
import { coreRoutes } from "@fn/routes/core";
import { reportRoutes } from "@fn/routes/reports";
import { stage1Routes } from "@fn/routes/stage1";
import { stage2Routes } from "@fn/routes/stage2";
import { MiniRouter, makeRes, run } from "./router";
import { SessionFileStore, WebFirestoreStore, WebSecretStore } from "./store";

export interface Reply { status: number; headers: Record<string, string>; body: unknown }

let router: MiniRouter | null = null;
let deps: Deps | null = null;

function init(app: FirebaseApp) {
  const emulator = import.meta.env.VITE_USE_EMULATOR === "1";
  let db: Firestore;
  if (emulator) { db = initializeFirestore(app, { experimentalForceLongPolling: true }); connectFirestoreEmulator(db, "127.0.0.1", 8080); }
  else db = getFirestore(app);
  const auth = getAuth(app);
  deps = {
    store: new WebFirestoreStore(db),
    secrets: new WebSecretStore(db),
    providers: { claude: claudeProvider, openai: openaiProvider, gemini: geminiProvider, groq: groqProvider, ...(emulator ? { mock: mockProvider } : {}) },
    devMode: emulator, // mock AI only against the local emulator
    adminEmails: String(import.meta.env.VITE_ADMIN_EMAILS ?? "").split(",").map((s: string) => s.trim().toLowerCase()).filter(Boolean),
    verifyToken: async () => {
      const u = auth.currentUser;
      return u ? { uid: u.uid, email: u.email ?? undefined, name: u.displayName ?? undefined, picture: u.photoURL ?? undefined } : null;
    },
    fileStore: new SessionFileStore() as any,
  };
  const r = new MiniRouter();
  r.use(authMiddleware(deps) as any);
  coreRoutes(r as any); bmcRoutes(r as any); aiRoutes(r as any); stage1Routes(r as any); stage2Routes(r as any); reportRoutes(r as any); adminRoutes(r as any);
  router = r;
}

function friendlyFirestoreError(e: any) {
  if (e?.code === "permission-denied") return Object.assign(new Error("이 작업을 할 권한이 없습니다."), { status: 403 });
  if (e?.code === "unavailable") return Object.assign(new Error("네트워크 연결을 확인한 뒤 다시 시도하세요."), { status: 503 });
  return e;
}

export async function dispatch(app: FirebaseApp, method: string, url: string, body: unknown, headers: Record<string, string>): Promise<Reply> {
  if (!router) init(app);
  const u = new URL(url, "http://local");
  const req: any = {
    method, path: u.pathname, url, originalUrl: url, query: Object.fromEntries(u.searchParams), params: {},
    headers: Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])),
    header(name: string) { return this.headers[name.toLowerCase()]; },
    body: {},
  };
  req.headers.authorization = "Bearer browser-session";
  if (body instanceof FormData) {
    for (const [k, v] of body.entries()) {
      if (v instanceof File) {
        const buf = Buffer.from(new Uint8Array(await v.arrayBuffer()));
        // multer hands over latin1-decoded names; the routes re-decode them as UTF-8
        req.file = { fieldname: k, originalname: Buffer.from(v.name, "utf8").toString("latin1"), mimetype: v.type || "application/octet-stream", size: v.size, buffer: buf };
      } else req.body[k] = v;
    }
  } else if (body !== undefined) req.body = JSON.parse(JSON.stringify(body));
  return new Promise<Reply>((resolve) => {
    const res = makeRes(() => resolve({ status: res.statusCode, headers: res.headers, body: res.body }));
    const onError = (e: unknown) => {
      console.error("[api]", method, u.pathname, e);
      errorHandler(friendlyFirestoreError(e), req, res as any, () => {});
    };
    run(router!, req, res, onError, () => { res.status(404).json({ error: "존재하지 않는 API입니다.", code: "not_found" }); });
  });
}
