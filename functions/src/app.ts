import express, { Router } from "express";
import type { Deps } from "./context.js";
import { authMiddleware, errorHandler } from "./http.js";
import { adminRoutes } from "./routes/admin.js";
import { aiRoutes } from "./routes/ai.js";
import { bmcRoutes } from "./routes/bmc.js";
import { coreRoutes } from "./routes/core.js";
import { reportRoutes } from "./routes/reports.js";
import { stage1Routes } from "./routes/stage1.js";
import { stage2Routes } from "./routes/stage2.js";
import { SERVICE_NAME } from "./shared/constants.js";

/** Builds the API. All data access goes through this server (Admin SDK); Firestore rules deny direct client access. */
export function createApp(deps: Deps, opts: { basePath?: string } = {}) {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", true);
  app.use(express.json({ limit: "5mb" }));
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  const api = Router();
  api.get("/health", (_req, res) => { res.json({ ok: true, service: SERVICE_NAME, devMode: deps.devMode }); });
  api.use(authMiddleware(deps));
  coreRoutes(api); bmcRoutes(api); aiRoutes(api); stage1Routes(api); stage2Routes(api); reportRoutes(api); adminRoutes(api);
  api.use((_req, res) => { res.status(404).json({ error: "존재하지 않는 API입니다.", code: "not_found" }); });
  app.use(opts.basePath ?? "/api", api);
  app.use(errorHandler);
  return app;
}
