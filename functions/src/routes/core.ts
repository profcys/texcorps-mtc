import { Router } from "express";
import { z } from "zod";
import { HttpError, audit, isAdmin, isInstructor, loadTeam, nowIso, inviteId } from "../context.js";
import { h, parse, teamCrud } from "../http.js";
import { DISCOVERY_STEPS, GATES, STAGE_MODES } from "../shared/constants.js";
import type { Team } from "../shared/types.js";

const teamFields = {
  name: z.string().min(1).max(100), programId: z.string().optional(), programName: z.string().max(200).optional(), cohortId: z.string().optional(), cohortName: z.string().max(100).optional(),
  organization: z.string().max(200).optional(), lab: z.string().max(200).optional(), itemName: z.string().max(200).optional(), coreTech: z.string().max(2000).optional(),
  techSummary: z.string().max(5000).optional(), techDiff: z.string().max(5000).optional(), trl: z.string().max(20).optional(), ip: z.string().max(3000).optional(),
  targetMarket: z.string().max(2000).optional(), targetIndustry: z.string().max(2000).optional(), targetCountry: z.string().max(200).optional(),
  customerSegments: z.string().max(3000).optional(), businessType: z.enum(["B2C", "B2B", "B2G", "MIXED"]).optional(), mvpStatus: z.string().max(3000).optional(),
  priorValidation: z.string().max(3000).optional(), confidentialNotes: z.string().max(5000).optional(),
};
const TeamCreate = z.object(teamFields);
const TeamUpdate = z.object(teamFields).partial();

export function coreRoutes(r: Router) {
  r.get("/me", h(async (req) => {
    const { user, deps } = req.ctx;
    const teams = await deps.store.list<Team>("teams", { where: [{ field: "memberUids", op: "array-contains", value: user.uid }] });
    return { user, teams: teams.map((t) => ({ id: t.id, name: t.name, itemName: t.itemName, role: t.members.find((m) => m.uid === user.uid)?.role })), devMode: deps.devMode };
  }));
  r.patch("/me", h(async (req) => {
    const b = parse(z.object({ locale: z.enum(["ko", "en"]).optional(), displayName: z.string().min(1).max(80).optional() }), req.body);
    await req.ctx.deps.store.update(`users/${req.ctx.uid}`, b);
    return { ...req.ctx.user, ...b };
  }));

  // ---------------------------------------------------------------- teams
  r.get("/teams", h(async (req) => {
    const { deps, uid } = req.ctx;
    if (isAdmin(req.ctx)) return deps.store.list<Team>("teams", { orderBy: "createdAt" });
    const mine = await deps.store.list<Team>("teams", { where: [{ field: "memberUids", op: "array-contains", value: uid }] });
    const instructing = isInstructor(req.ctx) ? await deps.store.list<Team>("teams", { where: [{ field: "instructorUids", op: "array-contains", value: uid }] }) : [];
    const map = new Map([...mine, ...instructing].map((t) => [t.id, t]));
    return [...map.values()].map((t) => ({ ...t, confidentialNotes: t.memberUids.includes(uid) ? t.confidentialNotes : undefined }));
  }));
  r.post("/teams", h(async (req) => {
    const b = parse(TeamCreate, req.body);
    const { deps, user } = req.ctx;
    const now = nowIso(deps);
    const team: Omit<Team, "id"> = {
      ...b, members: [{ uid: user.uid, email: user.email, displayName: user.displayName, role: "lead" }], memberUids: [user.uid], instructorUids: [],
      stageMode: null, stage1Status: "not_started", stage2Status: "not_started", integratedStatus: "not_started",
      submissionStatus: "not_submitted", marketValidationStatus: "not_validated", createdAt: now, createdBy: user.uid,
    };
    const id = await deps.store.add("teams", team);
    await deps.store.set(`teams/${id}/meta/discovery`, { steps: DISCOVERY_STEPS.map((s, i) => ({ no: i + 1, name: s, status: "todo", owner: "", due: "", output: "" })) });
    await audit(req.ctx, "team.create", `teams/${id}`, { teamId: id });
    return { id, ...team };
  }));
  r.get("/teams/:teamId", h(async (req) => {
    const t = await loadTeam(req.ctx, String(req.params.teamId), "read");
    if (!t.memberUids.includes(req.ctx.uid)) delete (t as any).confidentialNotes;
    return t;
  }));
  r.patch("/teams/:teamId", h(async (req) => {
    const teamId = String(req.params.teamId);
    const before = await loadTeam(req.ctx, teamId, "write");
    const b = parse(TeamUpdate, req.body);
    await req.ctx.deps.store.update(`teams/${teamId}`, { ...b, updatedAt: nowIso(req.ctx.deps), updatedBy: req.ctx.uid });
    if (isAdmin(req.ctx) && !before.memberUids.includes(req.ctx.uid)) await audit(req.ctx, "admin.team.update", `teams/${teamId}`, { teamId, reason: String(req.body.reason ?? ""), before, after: b });
    return { ...before, ...b };
  }));
  r.post("/teams/:teamId/stage-mode", h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, "write");
    const { mode } = parse(z.object({ mode: z.enum(STAGE_MODES.map((m) => m.key) as [string, ...string[]]) }), req.body);
    const patch: Record<string, unknown> = { stageMode: mode };
    const t = (await req.ctx.deps.store.get<Team>(`teams/${teamId}`))!;
    if ((mode === "stage1" || mode === "both") && t.stage1Status === "not_started") patch.stage1Status = "input";
    if (mode === "stage2" && t.stage2Status === "not_started") patch.stage2Status = "input";
    await req.ctx.deps.store.update(`teams/${teamId}`, patch);
    return { ok: true, ...patch };
  }));
  r.post("/teams/:teamId/status", h(async (req) => {
    const teamId = String(req.params.teamId);
    const b = parse(z.object({ field: z.enum(["stage1Status", "stage2Status", "integratedStatus", "submissionStatus", "marketValidationStatus"]), value: z.string() }), req.body);
    if (b.field === "submissionStatus") await loadTeam(req.ctx, teamId, "lead");
    else if (b.field === "marketValidationStatus") await loadTeam(req.ctx, teamId, "instruct");
    else await loadTeam(req.ctx, teamId, "write");
    await req.ctx.deps.store.update(`teams/${teamId}`, { [b.field]: b.value });
    await audit(req.ctx, "team.status", `teams/${teamId}`, { teamId, after: b });
    return { ok: true };
  }));

  // ---------------------------------------------------------------- members (team lead, spec:ch5.2)
  r.post("/teams/:teamId/members", h(async (req) => {
    const teamId = String(req.params.teamId);
    const team = await loadTeam(req.ctx, teamId, "lead");
    const b = parse(z.object({ email: z.string().email(), role: z.enum(["lead", "member"]).default("member"), responsibility: z.string().max(200).optional() }), req.body);
    const email = b.email.toLowerCase();
    const users = await req.ctx.deps.store.list("users", { where: [{ field: "email", op: "==", value: email }] });
    if (users[0]) {
      if (team.memberUids.includes(users[0].uid)) throw new HttpError(409, "이미 팀원입니다.");
      await req.ctx.deps.store.update(`teams/${teamId}`, { members: [...team.members, { uid: users[0].uid, email, displayName: users[0].displayName, role: b.role, responsibility: b.responsibility ?? "" }], memberUids: [...team.memberUids, users[0].uid] });
    } else {
      await req.ctx.deps.store.set(inviteId("member", teamId, email), { email, teamId, role: b.role, kind: "member", createdAt: nowIso(req.ctx.deps), by: req.ctx.uid });
    }
    await audit(req.ctx, "team.member.invite", `teams/${teamId}`, { teamId, after: { email, role: b.role } });
    return { ok: true, pending: !users[0] };
  }));
  r.patch("/teams/:teamId/members/:uid", h(async (req) => {
    const teamId = String(req.params.teamId);
    const team = await loadTeam(req.ctx, teamId, "lead");
    const b = parse(z.object({ role: z.enum(["lead", "member"]).optional(), responsibility: z.string().max(200).optional() }), req.body);
    const members = team.members.map((m) => (m.uid === req.params.uid ? { ...m, ...b } : m));
    if (!members.some((m) => m.role === "lead")) throw new HttpError(400, "팀 대표는 최소 1명이어야 합니다.");
    await req.ctx.deps.store.update(`teams/${teamId}`, { members });
    return { ok: true };
  }));
  r.delete("/teams/:teamId/members/:uid", h(async (req) => {
    const teamId = String(req.params.teamId);
    const team = await loadTeam(req.ctx, teamId, "lead");
    const members = team.members.filter((m) => m.uid !== req.params.uid);
    if (!members.some((m) => m.role === "lead")) throw new HttpError(400, "팀 대표는 최소 1명이어야 합니다.");
    await req.ctx.deps.store.update(`teams/${teamId}`, { members, memberUids: members.map((m) => m.uid) });
    await audit(req.ctx, "team.member.remove", `teams/${teamId}`, { teamId, after: { uid: req.params.uid } });
    return { ok: true };
  }));
  r.get("/teams/:teamId/invites", h(async (req) => {
    await loadTeam(req.ctx, String(req.params.teamId), "read");
    return req.ctx.deps.store.list("invites", { where: [{ field: "teamId", op: "==", value: String(req.params.teamId) }] });
  }));

  // ---------------------------------------------------------------- mentor feedback, tasks, gates, discovery (spec:ch5.3, ch16.1, ch20.4)
  teamCrud(r, "feedback", { need: "instruct", create: z.object({ target: z.string().max(200), text: z.string().min(1).max(5000), kind: z.enum(["comment", "office_hours", "report", "risk", "psf", "worksheet"]).default("comment") }) });
  teamCrud(r, "tasks", { need: "instruct", create: z.object({ title: z.string().min(1).max(300), detail: z.string().max(3000).optional(), due: z.string().optional(), status: z.enum(["open", "done"]).default("open") }) });
  r.post("/teams/:teamId/tasks/:id/done", h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, "write");
    await req.ctx.deps.store.update(`teams/${teamId}/tasks/${req.params.id}`, { status: "done", doneAt: nowIso(req.ctx.deps), doneBy: req.ctx.uid });
    return { ok: true };
  }));
  r.get("/teams/:teamId/discovery", h(async (req) => {
    await loadTeam(req.ctx, String(req.params.teamId), "read");
    return (await req.ctx.deps.store.get(`teams/${req.params.teamId}/meta/discovery`)) ?? { steps: DISCOVERY_STEPS.map((s, i) => ({ no: i + 1, name: s, status: "todo", owner: "", due: "", output: "" })) };
  }));
  r.put("/teams/:teamId/discovery", h(async (req) => {
    await loadTeam(req.ctx, String(req.params.teamId), "write");
    const b = parse(z.object({ steps: z.array(z.object({ no: z.number(), name: z.string(), status: z.enum(["todo", "doing", "done"]), owner: z.string().max(100).default(""), due: z.string().max(30).default(""), output: z.string().max(2000).default("") })).length(10) }), req.body);
    await req.ctx.deps.store.set(`teams/${req.params.teamId}/meta/discovery`, b);
    return b;
  }));
  r.get("/teams/:teamId/gates", h(async (req) => {
    await loadTeam(req.ctx, String(req.params.teamId), "read");
    const g = await req.ctx.deps.store.get(`teams/${req.params.teamId}/meta/gates`);
    return g ?? { gates: GATES.map((x) => ({ key: x.key, name: x.ko, status: "pending", comment: "" })) };
  }));
  r.put("/teams/:teamId/gates", h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, "instruct");
    const b = parse(z.object({ gates: z.array(z.object({ key: z.string(), name: z.string(), status: z.enum(["pending", "passed", "revision", "failed"]), comment: z.string().max(2000).default("") })) }), req.body);
    await req.ctx.deps.store.set(`teams/${teamId}/meta/gates`, b);
    await audit(req.ctx, "gates.update", `teams/${teamId}/meta/gates`, { teamId, after: b });
    return b;
  }));

  // ---------------------------------------------------------------- program list (for team registration)
  r.get("/programs", h(async (req) => {
    const [programs, cohorts, orgs] = await Promise.all([req.ctx.deps.store.list("programs"), req.ctx.deps.store.list("cohorts"), req.ctx.deps.store.list("organizations")]);
    return { programs, cohorts, organizations: orgs };
  }));
}
