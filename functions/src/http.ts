import type { NextFunction, Request, Response, Router } from "express";
import { z, ZodTypeAny } from "zod";
import { AIError } from "./ai/types.js";
import { Ctx, Deps, HttpError, audit, loadTeam, nowIso } from "./context.js";
import type { UserProfile } from "./shared/types.js";

declare global { namespace Express { interface Request { ctx: Ctx } } }

export const h = (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) => {
  fn(req, res).then((out) => { if (!res.headersSent) res.json(out ?? { ok: true }); }).catch(next);
};

export function parse<T extends ZodTypeAny>(schema: T, data: unknown): z.output<T> {
  const r = schema.safeParse(data);
  if (!r.success) throw new HttpError(400, "입력값이 올바르지 않습니다: " + r.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join(", "), "validation");
  return r.data;
}

export function errorHandler(err: any, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, code: err.code, details: err.details });
  if (err instanceof AIError) return res.status(err.status).json({ error: err.message, code: err.code, retryable: ["rate_limited", "bad_response", "provider_error", "invalid_reference"].includes(err.code) });
  if (err?.status && err.status < 500) return res.status(err.status).json({ error: err.message });
  console.error("[api-error]", req.method, req.path, err);
  return res.status(500).json({ error: "서버 오류가 발생했습니다. 잠시 후 다시 시도하세요.", code: "internal" });
}

/** Firebase ID-token auth (production) / x-dev-user header (DEV_MODE only). Creates the profile on first sign-in. */
export function authMiddleware(deps: Deps) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      let ident: { uid: string; email?: string; name?: string; picture?: string } | null = null;
      const auth = req.header("authorization");
      if (auth?.startsWith("Bearer ")) ident = await deps.verifyToken(auth.slice(7));
      else if (deps.devMode && req.header("x-dev-user")) {
        const email = String(req.header("x-dev-user")).toLowerCase();
        ident = { uid: "dev_" + email.replace(/[^a-z0-9]/g, "_"), email, name: email.split("@")[0] };
      }
      if (!ident) return res.status(401).json({ error: "로그인이 필요합니다.", code: "unauthenticated" });
      const path = `users/${ident.uid}`;
      let user = await deps.store.get<UserProfile>(path);
      const email = (ident.email ?? "").toLowerCase();
      if (!user) {
        const isFirstAdmin = deps.adminEmails.includes(email);
        const profile: Omit<UserProfile, "id"> = { uid: ident.uid, email, displayName: ident.name ?? email, photoURL: ident.picture, roles: isFirstAdmin ? ["admin"] : [], locale: "ko", createdAt: nowIso(deps) };
        await deps.store.set(path, profile);
        user = { ...profile, id: ident.uid };
        await acceptPendingInvites(deps, user);
      } else if (deps.adminEmails.includes(email) && !user.roles.includes("admin")) {
        user.roles = [...user.roles, "admin"]; await deps.store.update(path, { roles: user.roles });
      }
      if (user.disabled) return res.status(403).json({ error: "비활성화된 계정입니다. 관리자에게 문의하세요." });
      req.ctx = { uid: ident.uid, email, user, deps, ip: req.ip };
      next();
    } catch (e) { next(e); }
  };
}

async function acceptPendingInvites(deps: Deps, user: UserProfile) {
  const invites = await deps.store.list("invites", { where: [{ field: "email", op: "==", value: user.email }] });
  for (const inv of invites) {
    if (inv.kind === "instructor") {
      const team = await deps.store.get(`teams/${inv.teamId}`);
      if (team) await deps.store.update(`teams/${inv.teamId}`, { instructorUids: [...new Set([...(team.instructorUids ?? []), user.uid])] });
      if (!user.roles.includes("instructor")) { user.roles.push("instructor"); await deps.store.update(`users/${user.uid}`, { roles: user.roles, viaInvite: inv.id }); }
    } else {
      const team = await deps.store.get(`teams/${inv.teamId}`);
      if (team && !team.memberUids.includes(user.uid)) {
        await deps.store.update(`teams/${inv.teamId}`, {
          members: [...team.members, { uid: user.uid, email: user.email, displayName: user.displayName, role: inv.role ?? "member" }],
          memberUids: [...team.memberUids, user.uid],
        });
      }
    }
    await deps.store.delete(`invites/${inv.id}`);
  }
}

/**
 * Generic team sub-collection CRUD with access control, autosave-friendly PATCH, and audit logging.
 */
export function teamCrud(router: Router, col: string, opts: {
  create?: ZodTypeAny; update?: ZodTypeAny; codePrefix?: string; need?: "write" | "lead" | "instruct";
  beforeCreate?: (ctx: Ctx, teamId: string, data: any) => Promise<any> | any;
  beforeUpdate?: (ctx: Ctx, teamId: string, data: any, current: any) => Promise<any> | any;
  beforeDelete?: (ctx: Ctx, teamId: string, current: any) => Promise<void> | void;
  orderBy?: string;
} = {}) {
  const base = `/teams/:teamId/${col}`;
  router.get(base, h(async (req) => {
    await loadTeam(req.ctx, String(req.params.teamId), "read");
    return req.ctx.deps.store.list(`teams/${req.params.teamId}/${col}`, { orderBy: opts.orderBy ?? "createdAt" });
  }));
  router.get(`${base}/:id`, h(async (req) => {
    await loadTeam(req.ctx, String(req.params.teamId), "read");
    const d = await req.ctx.deps.store.get(`teams/${req.params.teamId}/${col}/${req.params.id}`);
    if (!d) throw new HttpError(404, "항목을 찾을 수 없습니다.");
    return d;
  }));
  router.post(base, h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, opts.need ?? "write");
    let data = opts.create ? parse(opts.create, req.body) : { ...req.body };
    delete (data as any).id;
    if (opts.beforeCreate) data = (await opts.beforeCreate(req.ctx, teamId, data)) ?? data;
    const now = nowIso(req.ctx.deps);
    if (opts.codePrefix && !data.code) data.code = `${opts.codePrefix}-${String((await req.ctx.deps.store.list(`teams/${teamId}/${col}`)).length + 1).padStart(3, "0")}`;
    const id = await req.ctx.deps.store.add(`teams/${teamId}/${col}`, { ...data, createdAt: now, createdBy: req.ctx.uid, teamId });
    await audit(req.ctx, `${col}.create`, `teams/${teamId}/${col}/${id}`, { teamId });
    return { id, ...data, createdAt: now };
  }));
  router.patch(`${base}/:id`, h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, opts.need ?? "write");
    const path = `teams/${teamId}/${col}/${req.params.id}`;
    const cur = await req.ctx.deps.store.get(path);
    if (!cur) throw new HttpError(404, "항목을 찾을 수 없습니다.");
    // default PATCH schema = create schema (partial); unknown keys such as status/approval fields are stripped
    const upd = opts.update ?? (opts.create && typeof (opts.create as any).partial === "function" ? (opts.create as any).partial() : undefined);
    let data = upd ? pickSent(parse(upd, req.body) as Record<string, any>, req.body) : { ...req.body };
    for (const k of ["id", "createdAt", "createdBy", "teamId"]) delete (data as any)[k];
    if (opts.beforeUpdate) data = (await opts.beforeUpdate(req.ctx, teamId, data, cur)) ?? data;
    await req.ctx.deps.store.update(path, { ...data, updatedAt: nowIso(req.ctx.deps), updatedBy: req.ctx.uid });
    return { ...cur, ...data };
  }));
  router.delete(`${base}/:id`, h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, opts.need ?? "write");
    const path = `teams/${teamId}/${col}/${req.params.id}`;
    const cur = await req.ctx.deps.store.get(path);
    if (!cur) throw new HttpError(404, "항목을 찾을 수 없습니다.");
    if (opts.beforeDelete) await opts.beforeDelete(req.ctx, teamId, cur);
    await req.ctx.deps.store.delete(path);
    await audit(req.ctx, `${col}.delete`, path, { teamId, before: cur, reason: String(req.query.reason ?? "") });
    return { ok: true };
  }));
}

/** zod .partial() still applies .default() values; keep only keys the client actually sent so PATCH never wipes fields. */
function pickSent(parsed: Record<string, any>, body: unknown): Record<string, any> {
  const sent = body && typeof body === "object" ? Object.keys(body as object) : [];
  return Object.fromEntries(Object.entries(parsed).filter(([k]) => sent.includes(k)));
}
