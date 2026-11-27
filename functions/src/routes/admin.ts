import { Router } from "express";
import { z } from "zod";
import { Ctx, HttpError, audit, getEvidenceRubric, getPolicy, getRubric, getSettings, isAdmin, isInstructor, nowIso, DEFAULT_SETTINGS, inviteId } from "../context.js";
import { extractFile } from "../files/extract.js";
import { createSheetFromCsv } from "../google/drive.js";
import { h, parse } from "../http.js";
import { PROMPT_DEFAULTS } from "../prompts/defaults.js";
import { ingestDocument, removeDocumentChunks, seedKnowledgeBase } from "../rag/index.js";
import { FIT_KEYS } from "../shared/constants.js";
import type { Team } from "../shared/types.js";
import { upload } from "./bmc.js";

function requireAdmin(ctx: Ctx) { if (!isAdmin(ctx)) throw new HttpError(403, "관리자 권한이 필요합니다.", "forbidden"); }
function requireStaff(ctx: Ctx) { if (!isAdmin(ctx) && !isInstructor(ctx)) throw new HttpError(403, "인스트럭터 또는 관리자 권한이 필요합니다.", "forbidden"); }
const reasonOf = (req: any) => {
  const reason = String(req.body?.reason ?? req.query?.reason ?? "").trim();
  if (reason.length < 2) throw new HttpError(400, "관리자의 데이터 수정·삭제에는 변경 사유를 입력해야 합니다.", "reason_required");
  return reason;
};
const csv = (rows: unknown[][]) => rows.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");

const TEAM_COLLECTIONS = ["bmcVersions", "bmc", "analyses", "bmcSuggestions", "hypotheses", "stage1Runs", "mvps", "personas", "aiInterviews", "realInterviews", "evidence", "experiments", "stakeholders", "stage2Fits", "decisions", "worksheets", "officeHours", "lessons", "roadmaps", "reports", "feedback", "tasks", "meta", "uploads"];

export function adminRoutes(r: Router) {
  // ---------------------------------------------------------------- instructor: assigned teams + review queue (spec:ch5.3)
  r.get("/instructor/queue", h(async (req) => {
    requireStaff(req.ctx);
    const teams = isAdmin(req.ctx) ? await req.ctx.deps.store.list<Team>("teams") : await req.ctx.deps.store.list<Team>("teams", { where: [{ field: "instructorUids", op: "array-contains", value: req.ctx.uid }] });
    const out = [];
    for (const t of teams) {
      const [reports, decisions, oh] = await Promise.all([
        req.ctx.deps.store.list(`teams/${t.id}/reports`, { where: [{ field: "status", op: "==", value: "review_requested" }] }),
        req.ctx.deps.store.list(`teams/${t.id}/decisions`, { where: [{ field: "status", op: "==", value: "student_confirmed" }] }),
        req.ctx.deps.store.list(`teams/${t.id}/officeHours`, { where: [{ field: "status", op: "==", value: "submitted" }] }),
      ]);
      out.push({ team: { id: t.id, name: t.name, itemName: t.itemName, stage1Status: t.stage1Status, stage2Status: t.stage2Status }, reports: reports.map((x) => ({ id: x.id, title: x.title, version: x.version })), decisions: decisions.map((x) => ({ id: x.id, decision: x.decision })), officeHours: oh.map((x) => ({ id: x.id, session: x.session })) });
    }
    return out;
  }));

  // ---------------------------------------------------------------- users & roles (spec:ch5.4)
  r.get("/admin/users", h(async (req) => { requireAdmin(req.ctx); return req.ctx.deps.store.list("users", { orderBy: "createdAt" }); }));
  r.patch("/admin/users/:uid", h(async (req) => {
    requireAdmin(req.ctx);
    const b = parse(z.object({ roles: z.array(z.enum(["admin", "instructor"])).optional(), disabled: z.boolean().optional(), organizationId: z.string().optional() }), req.body);
    const reason = reasonOf(req);
    const before = await req.ctx.deps.store.get(`users/${req.params.uid}`);
    if (!before) throw new HttpError(404, "사용자를 찾을 수 없습니다.");
    if (req.params.uid === req.ctx.uid && b.roles && !b.roles.includes("admin")) throw new HttpError(400, "자기 자신의 관리자 권한은 해제할 수 없습니다.");
    await req.ctx.deps.store.update(`users/${req.params.uid}`, b);
    await audit(req.ctx, "admin.user.update", `users/${req.params.uid}`, { reason, before: { roles: before.roles, disabled: before.disabled }, after: b });
    return { ok: true };
  }));
  r.post("/admin/teams/:teamId/instructors", h(async (req) => {
    requireAdmin(req.ctx);
    const teamId = String(req.params.teamId);
    const { email } = parse(z.object({ email: z.string().email() }), req.body);
    const team = await req.ctx.deps.store.get<Team>(`teams/${teamId}`);
    if (!team) throw new HttpError(404, "팀을 찾을 수 없습니다.");
    const users = await req.ctx.deps.store.list("users", { where: [{ field: "email", op: "==", value: email.toLowerCase() }] });
    if (!users[0]) { await req.ctx.deps.store.set(inviteId("instructor", teamId, email), { email: email.toLowerCase(), teamId, kind: "instructor", createdAt: nowIso(req.ctx.deps) }); return { ok: true, pending: true }; }
    const u = users[0];
    await req.ctx.deps.store.update(`teams/${teamId}`, { instructorUids: [...new Set([...(team.instructorUids ?? []), u.id])] });
    if (!u.roles?.includes("instructor")) await req.ctx.deps.store.update(`users/${u.id}`, { roles: [...(u.roles ?? []), "instructor"] });
    await audit(req.ctx, "admin.instructor.assign", `teams/${teamId}`, { teamId, after: { email } });
    return { ok: true };
  }));
  r.delete("/admin/teams/:teamId/instructors/:uid", h(async (req) => {
    requireAdmin(req.ctx);
    const team = await req.ctx.deps.store.get<Team>(`teams/${req.params.teamId}`);
    if (!team) throw new HttpError(404, "팀을 찾을 수 없습니다.");
    await req.ctx.deps.store.update(`teams/${req.params.teamId}`, { instructorUids: (team.instructorUids ?? []).filter((u) => u !== req.params.uid) });
    return { ok: true };
  }));

  // ---------------------------------------------------------------- organizations / programs / cohorts / schedule
  for (const col of ["organizations", "programs", "cohorts", "trainingSessions"]) {
    r.post(`/admin/${col}`, h(async (req) => { requireAdmin(req.ctx); const data = parse(z.record(z.string(), z.any()), req.body); const id = await req.ctx.deps.store.add(col, { ...data, createdAt: nowIso(req.ctx.deps) }); await audit(req.ctx, `admin.${col}.create`, `${col}/${id}`); return { id, ...data }; }));
    r.get(`/admin/${col}`, h(async (req) => { requireStaff(req.ctx); return req.ctx.deps.store.list(col, { orderBy: "createdAt" }); }));
    r.patch(`/admin/${col}/:id`, h(async (req) => { requireAdmin(req.ctx); const reason = reasonOf(req); const { reason: _r, ...data } = req.body; await req.ctx.deps.store.update(`${col}/${req.params.id}`, data); await audit(req.ctx, `admin.${col}.update`, `${col}/${req.params.id}`, { reason, after: data }); return { ok: true }; }));
    r.delete(`/admin/${col}/:id`, h(async (req) => { requireAdmin(req.ctx); const reason = reasonOf(req); await req.ctx.deps.store.delete(`${col}/${req.params.id}`); await audit(req.ctx, `admin.${col}.delete`, `${col}/${req.params.id}`, { reason }); return { ok: true }; }));
  }

  // ---------------------------------------------------------------- generic team data edit/delete with reason (spec:ch5.4)
  r.patch("/admin/teams/:teamId/:col/:id", h(async (req) => {
    requireAdmin(req.ctx);
    const col = String(req.params.col);
    if (!TEAM_COLLECTIONS.includes(col)) throw new HttpError(400, "알 수 없는 데이터 종류입니다.");
    const reason = reasonOf(req);
    const path = `teams/${req.params.teamId}/${col}/${req.params.id}`;
    const before = await req.ctx.deps.store.get(path);
    if (!before) throw new HttpError(404, "데이터를 찾을 수 없습니다.");
    const { reason: _r, ...data } = req.body;
    await req.ctx.deps.store.update(path, { ...data, updatedAt: nowIso(req.ctx.deps), updatedBy: req.ctx.uid });
    await audit(req.ctx, "admin.data.update", path, { teamId: String(req.params.teamId), reason, before, after: data });
    return { ok: true };
  }));
  r.delete("/admin/teams/:teamId/:col/:id", h(async (req) => {
    requireAdmin(req.ctx);
    const col = String(req.params.col);
    if (!TEAM_COLLECTIONS.includes(col)) throw new HttpError(400, "알 수 없는 데이터 종류입니다.");
    const reason = reasonOf(req);
    const path = `teams/${req.params.teamId}/${col}/${req.params.id}`;
    const before = await req.ctx.deps.store.get(path);
    await req.ctx.deps.store.delete(path);
    await audit(req.ctx, "admin.data.delete", path, { teamId: String(req.params.teamId), reason, before });
    return { ok: true };
  }));
  r.delete("/admin/teams/:teamId", h(async (req) => {
    requireAdmin(req.ctx);
    const reason = reasonOf(req);
    const before = await req.ctx.deps.store.get(`teams/${req.params.teamId}`);
    await req.ctx.deps.store.delete(`teams/${req.params.teamId}`);
    await audit(req.ctx, "admin.team.delete", `teams/${req.params.teamId}`, { teamId: String(req.params.teamId), reason, before });
    return { ok: true };
  }));

  // ---------------------------------------------------------------- stage management & outcome statistics (spec:ch29.2-29.3)
  r.get("/admin/stats", h(async (req) => {
    requireStaff(req.ctx);
    const teams = await req.ctx.deps.store.list<Team>("teams");
    const s = req.ctx.deps.store;
    const rows: any[] = [];
    for (const t of teams) {
      const [runs, ev, real, mock, decs, versions, lessons, reports, exps] = await Promise.all(["stage1Runs", "evidence", "realInterviews", "aiInterviews", "decisions", "bmcVersions", "lessons", "reports", "experiments"].map((c) => s.list(`teams/${t.id}/${c}`)));
      const lastRun = runs.filter((x) => x.status === "completed").sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))).at(-1);
      const lastDec = decs.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt))).at(-1);
      rows.push({
        teamId: t.id, team: t.name, program: t.programName ?? "", cohort: t.cohortName ?? "", businessType: t.businessType ?? "", stageMode: t.stageMode ?? "",
        stage1Status: t.stage1Status, stage2Status: t.stage2Status, submission: t.submissionStatus, marketValidation: t.marketValidationStatus,
        stage1Runs: runs.length, aiScore: lastRun?.weightedScore ?? null, stage1Decision: lastRun?.decision?.suggestion ?? "",
        realInterviews: real.length, mockInterviews: mock.length, realEvidence: ev.filter((e) => e.isReal).length,
        evidenceLevels: Object.fromEntries(["E0", "E1", "E2", "E3", "E4", "E5", "unclassified"].map((l) => [l, ev.filter((e) => e.level === l).length])),
        supported: ev.filter((e) => e.direction === "support").length, refuted: ev.filter((e) => e.direction === "refute").length,
        experiments: exps.length, decision: lastDec?.decision ?? "", decisionStatus: lastDec?.status ?? "", bmcVersions: versions.length, lessons: lessons.length,
        designPartnerActivities: real.flatMap((i) => i.followups ?? []).filter((f: any) => /디자인 파트너|PoC|데이터 제공/.test(f.type)).length,
        reports: reports.length,
      });
    }
    const count = (f: (x: any) => boolean) => rows.filter(f).length;
    return {
      rows,
      summary: {
        teams: rows.length, stage1Only: count((x) => x.stageMode === "stage1"), stage2Only: count((x) => x.stageMode === "stage2"), both: count((x) => x.stageMode === "both"),
        aiScoreBuckets: [0, 20, 40, 60, 80].map((lo) => ({ range: `${lo}-${lo + 19}`, count: count((x) => x.aiScore != null && x.aiScore >= lo && x.aiScore < lo + 20 + (lo === 80 ? 1 : 0)) })),
        evidenceLevels: ["E0", "E1", "E2", "E3", "E4", "E5", "unclassified"].map((l) => ({ level: l, count: rows.reduce((a, x) => a + x.evidenceLevels[l], 0) })),
        decisions: ["proceed", "revise", "pivot", "insufficient"].map((d) => ({ decision: d, count: count((x) => x.decision === d) })),
        note: "1단계(AI 사전검토)와 2단계(실제 증거) 평가체계를 분리하여 집계합니다. 종합 교육성과는 AI 점수나 인터뷰 횟수만으로 결정하지 않습니다.",
      },
    };
  }));
  r.get("/admin/reports", h(async (req) => {
    requireStaff(req.ctx);
    const reps = await req.ctx.deps.store.listGroup("reports");
    return reps.map(({ sections, snapshot, ...rest }: any) => ({ ...rest, teamId: String(rest._path).split("/")[1] }));
  }));
  r.get("/admin/stage-data/:col", h(async (req) => {
    requireAdmin(req.ctx);
    const col = String(req.params.col);
    if (!["stage1Runs", "decisions", "evidence", "realInterviews", "aiInterviews", "experiments", "bmcVersions", "worksheets", "hypotheses"].includes(col)) throw new HttpError(400, "알 수 없는 데이터 종류입니다.");
    const rows = await req.ctx.deps.store.listGroup(col);
    return rows.map((x: any) => ({ ...x, teamId: String(x._path).split("/")[1], blocks: undefined, experts: x.experts ? Object.keys(x.experts) : undefined }));
  }));

  // ---------------------------------------------------------------- knowledge base (spec:ch3.3, ch29.4)
  r.get("/admin/kb", h(async (req) => { requireAdmin(req.ctx); return req.ctx.deps.store.list("kbDocs", { orderBy: "createdAt" }); }));
  r.post("/admin/kb/seed", h(async (req) => { requireAdmin(req.ctx); await seedKnowledgeBase(req.ctx.deps, req.ctx.uid); await audit(req.ctx, "admin.kb.seed", "kbDocs"); return { ok: true }; }));
  r.post("/admin/kb/upload", upload.single("file"), h(async (req) => {
    requireAdmin(req.ctx);
    if (!req.file) throw new HttpError(400, "파일을 선택하세요.");
    const meta = parse(z.object({ title: z.string().min(1).max(300), version: z.string().max(50).default("1"), source: z.string().max(300).default(""), authority: z.enum(["official_guideline", "institution", "lecture", "blank_original", "research", "case", "reference_url"]), replaceDocId: z.string().optional() }), req.body);
    const name = Buffer.from(req.file.originalname, "latin1").toString("utf8");
    const ex = await extractFile(name, req.file.buffer).catch((e) => { throw new HttpError(400, `교육자료 분석 실패: ${e.message}`); });
    if (!ex.pages.length) throw new HttpError(400, "텍스트를 추출할 수 없는 파일입니다(스캔 이미지). 텍스트가 포함된 파일을 등록하거나 '확인 필요'로 표시하세요.");
    const filePath = `kb/${Date.now()}-${name.replace(/[^\w.\-가-힣]/g, "_")}`;
    await req.ctx.deps.fileStore.save(filePath, req.file.buffer, req.file.mimetype);
    if (meta.replaceDocId) { await removeDocumentChunks(req.ctx.deps, meta.replaceDocId); }
    const id = await ingestDocument(req.ctx.deps, { id: meta.replaceDocId, title: meta.title, fileName: name, version: meta.version, source: meta.source || name, authority: meta.authority, status: "registered", createdAt: nowIso(req.ctx.deps), createdBy: req.ctx.uid, filePath }, ex.pages);
    await audit(req.ctx, "admin.kb.upload", `kbDocs/${id}`, { after: { title: meta.title, version: meta.version, pages: ex.pages.length } });
    return { id, pages: ex.pages.length, warnings: ex.warnings };
  }));
  r.post("/admin/kb/url", h(async (req) => {
    requireAdmin(req.ctx);
    const b = parse(z.object({ title: z.string().min(1).max(300), url: z.string().url(), version: z.string().max(50).default("-"), authority: z.enum(["official_guideline", "institution", "lecture", "blank_original", "research", "case", "reference_url"]).default("reference_url"), text: z.string().max(200000).optional() }), req.body);
    if (b.text && b.text.trim().length > 50) {
      const id = await ingestDocument(req.ctx.deps, { title: b.title, url: b.url, version: b.version, source: b.url, authority: b.authority, status: "registered", createdAt: nowIso(req.ctx.deps), createdBy: req.ctx.uid }, [{ page: null, text: b.text }]);
      return { id, status: "registered" };
    }
    const id = await req.ctx.deps.store.add("kbDocs", { title: b.title, url: b.url, version: b.version, source: b.url, authority: b.authority, status: "needs_check", createdAt: nowIso(req.ctx.deps), createdBy: req.ctx.uid, note: "URL만 등록됨 — 전문 미제공(확인 필요)" });
    return { id, status: "needs_check" };
  }));
  r.patch("/admin/kb/:id", h(async (req) => {
    requireAdmin(req.ctx);
    const b = parse(z.object({ status: z.enum(["registered", "needs_check", "unregistered"]).optional(), version: z.string().optional(), title: z.string().optional(), note: z.string().optional() }), req.body);
    await req.ctx.deps.store.update(`kbDocs/${req.params.id}`, b);
    return { ok: true };
  }));
  r.delete("/admin/kb/:id", h(async (req) => {
    requireAdmin(req.ctx);
    const reason = reasonOf(req);
    await removeDocumentChunks(req.ctx.deps, String(req.params.id));
    await req.ctx.deps.store.delete(`kbDocs/${req.params.id}`);
    await audit(req.ctx, "admin.kb.delete", `kbDocs/${req.params.id}`, { reason });
    return { ok: true };
  }));

  // ---------------------------------------------------------------- prompts: edit → version → approve (spec:ch15 P1~P5 관리)
  r.get("/admin/prompts", h(async (req) => {
    requireAdmin(req.ctx);
    const stored = await req.ctx.deps.store.list("prompts");
    return Object.entries(PROMPT_DEFAULTS).map(([key, d]) => ({ key, title: d.title, defaultText: d.text, doc: stored.find((s) => s.id === key) ?? null }));
  }));
  r.post("/admin/prompts/:key/versions", h(async (req) => {
    requireAdmin(req.ctx);
    const key = String(req.params.key);
    if (!PROMPT_DEFAULTS[key]) throw new HttpError(404, "알 수 없는 프롬프트입니다.");
    const b = parse(z.object({ text: z.string().min(20).max(20000), note: z.string().max(500).optional() }), req.body);
    const cur: any = (await req.ctx.deps.store.get(`prompts/${key}`)) ?? { key, title: PROMPT_DEFAULTS[key].title, activeVersion: 0, versions: [] };
    const version = (cur.versions.at(-1)?.version ?? 0) + 1;
    cur.versions.push({ version, text: b.text, status: "draft", by: req.ctx.uid, at: nowIso(req.ctx.deps), note: b.note ?? "" });
    const { id: _id, ...rest } = cur;
    await req.ctx.deps.store.set(`prompts/${key}`, rest);
    await audit(req.ctx, "admin.prompt.version", `prompts/${key}`, { after: { version } });
    return { version };
  }));
  r.post("/admin/prompts/:key/versions/:v/approve", h(async (req) => {
    requireAdmin(req.ctx);
    const key = String(req.params.key);
    const cur = await req.ctx.deps.store.get(`prompts/${key}`);
    if (!cur) throw new HttpError(404, "프롬프트 버전이 없습니다.");
    const v = Number(req.params.v);
    const versions = cur.versions.map((x: any) => (x.version === v ? { ...x, status: "approved", approvedBy: req.ctx.uid, approvedAt: nowIso(req.ctx.deps) } : x));
    if (!versions.some((x: any) => x.version === v)) throw new HttpError(404, "버전을 찾을 수 없습니다.");
    await req.ctx.deps.store.update(`prompts/${key}`, { versions, activeVersion: v });
    await audit(req.ctx, "admin.prompt.approve", `prompts/${key}`, { after: { version: v } });
    return { ok: true };
  }));
  r.post("/admin/prompts/:key/reset", h(async (req) => { requireAdmin(req.ctx); await req.ctx.deps.store.update(`prompts/${req.params.key}`, { activeVersion: 0 }); return { ok: true }; }));

  // ---------------------------------------------------------------- rubric / policy / evidence rubric / settings (versioned)
  r.get("/admin/rubric", h(async (req) => getRubric(req.ctx.deps)));
  r.put("/admin/rubric", h(async (req) => {
    requireAdmin(req.ctx);
    const b = parse(z.object({ weights: z.record(z.string(), z.number().min(0).max(100)), items: z.record(z.string(), z.array(z.string().min(1)).min(1)), note: z.string().max(1000).optional() }), req.body);
    const sum = FIT_KEYS.reduce((a, k) => a + (b.weights[k] ?? 0), 0);
    if (sum !== 100) throw new HttpError(400, `가중치 합계는 100이어야 합니다 (현재 ${sum}).`);
    const cur = await getRubric(req.ctx.deps);
    const n = Number(String(cur.version).match(/(\d+)$/)?.[1] ?? 0) + 1;
    await req.ctx.deps.store.add("system/rubric/history", { ...cur, archivedAt: nowIso(req.ctx.deps) });
    const next = { version: `rubric-${n}`, weights: b.weights, items: b.items, approved: true, note: b.note ?? "교육용 진단기준 (공식 점수체계 아님)", updatedAt: nowIso(req.ctx.deps), updatedBy: req.ctx.uid };
    await req.ctx.deps.store.set("system/rubric", next);
    await audit(req.ctx, "admin.rubric.update", "system/rubric", { before: cur, after: next });
    return next;
  }));
  r.get("/admin/policy", h(async (req) => getPolicy(req.ctx.deps)));
  r.put("/admin/policy", h(async (req) => {
    requireAdmin(req.ctx);
    const b = parse(z.object({ activities: z.array(z.object({ key: z.string(), ko: z.string(), stage1: z.enum(["red", "yellow", "green"]), stage2: z.enum(["red", "yellow", "green"]) })), approved: z.boolean(), note: z.string().max(1000).optional() }), req.body);
    const cur = await getPolicy(req.ctx.deps);
    const n = Number(String(cur.version).match(/(\d+)$/)?.[1] ?? 0) + 1;
    await req.ctx.deps.store.add("system/aiPolicy/history", { ...cur, archivedAt: nowIso(req.ctx.deps) });
    const next = { version: `policy-${n}`, ...b, updatedAt: nowIso(req.ctx.deps), updatedBy: req.ctx.uid };
    await req.ctx.deps.store.set("system/aiPolicy", next);
    await audit(req.ctx, "admin.policy.update", "system/aiPolicy", { after: { version: next.version, approved: b.approved } });
    return next;
  }));
  r.get("/admin/evidence-rubric", h(async (req) => getEvidenceRubric(req.ctx.deps)));
  r.put("/admin/evidence-rubric", h(async (req) => {
    requireAdmin(req.ctx);
    const b = parse(z.object({ levels: z.array(z.object({ key: z.string(), ko: z.string(), source: z.string(), confirmed: z.boolean() })).length(6), official: z.boolean() }), req.body);
    const cur = await getEvidenceRubric(req.ctx.deps);
    const n = Number(String(cur.version).match(/(\d+)$/)?.[1] ?? 0) + 1;
    const next = { version: `${b.official ? "official" : "edu"}-${n}`, ...b, updatedAt: nowIso(req.ctx.deps) };
    await req.ctx.deps.store.set("system/evidenceRubric", next);
    await audit(req.ctx, "admin.evidenceRubric.update", "system/evidenceRubric", { after: next });
    return next;
  }));
  r.get("/admin/settings", h(async (req) => { requireAdmin(req.ctx); return getSettings(req.ctx.deps); }));
  r.put("/admin/settings", h(async (req) => {
    requireAdmin(req.ctx);
    const b = parse(z.object({
      models: z.array(z.object({ provider: z.enum(["gemini", "openai", "claude", "groq"]), id: z.string().min(1), label: z.string(), inPrice: z.number().min(0), outPrice: z.number().min(0), vision: z.boolean(), default: z.boolean().optional() })).optional(),
      maxDailyCallsPerUser: z.number().int().min(1).optional(), maxMonthlyCostPerUserUsd: z.number().min(0).optional(), minProceedEvidenceLevel: z.enum(["E0", "E1", "E2", "E3", "E4", "E5"]).optional(),
      proceedRequiresInstructor: z.boolean().optional(), requiredInterviews: z.number().int().min(0).optional(), gates: z.record(z.string(), z.string()).optional(),
      institutionName: z.string().max(200).optional(), logoUrl: z.string().max(1000).optional(), retentionDays: z.number().int().min(30).optional(),
    }), req.body);
    const cur = await getSettings(req.ctx.deps);
    const { allowMockProvider, ...rest } = { ...cur, ...b };
    await req.ctx.deps.store.set("system/settings", rest);
    await audit(req.ctx, "admin.settings.update", "system/settings", { after: b });
    return { ...rest, allowMockProvider };
  }));
  r.get("/settings/public", h(async (req) => { const s = await getSettings(req.ctx.deps); return { institutionName: s.institutionName, logoUrl: s.logoUrl, minProceedEvidenceLevel: s.minProceedEvidenceLevel, gates: s.gates, requiredInterviews: s.requiredInterviews, proceedRequiresInstructor: s.proceedRequiresInstructor }; }));
  r.get("/policy", h(async (req) => getPolicy(req.ctx.deps)));
  r.get("/evidence-rubric", h(async (req) => getEvidenceRubric(req.ctx.deps)));
  r.get("/rubric", h(async (req) => getRubric(req.ctx.deps)));

  // ---------------------------------------------------------------- audit & usage
  r.get("/admin/audit", h(async (req) => {
    requireAdmin(req.ctx);
    const where = [] as any[];
    if (req.query.teamId) where.push({ field: "teamId", op: "==", value: String(req.query.teamId) });
    if (req.query.action) where.push({ field: "action", op: "==", value: String(req.query.action) });
    return req.ctx.deps.store.list("auditLogs", { where, orderBy: "at", desc: true, limit: Math.min(1000, Number(req.query.limit ?? 300)) });
  }));
  r.get("/admin/usage", h(async (req) => {
    requireAdmin(req.ctx);
    const logs = await req.ctx.deps.store.list("usageLogs", { orderBy: "at", desc: true, limit: 5000 });
    const byUser: Record<string, any> = {};
    for (const l of logs) { const u = (byUser[l.uid] ??= { uid: l.uid, calls: 0, costUsd: 0, errors: 0 }); u.calls++; u.costUsd += l.costUsd ?? 0; if (!l.ok) u.errors++; }
    return { recent: logs.slice(0, 200), byUser: Object.values(byUser), errors: logs.filter((l) => !l.ok).slice(0, 100) };
  }));

  // ---------------------------------------------------------------- export / backup / restore (spec:ch29.6)
  r.get("/admin/export/teams.csv", async (req, res, next) => {
    try {
      requireStaff(req.ctx);
      const teams = await req.ctx.deps.store.list<Team>("teams");
      const head = ["teamId", "name", "program", "cohort", "organization", "itemName", "businessType", "stageMode", "stage1Status", "stage2Status", "submission", "marketValidation", "members"];
      const body = csv([head, ...teams.map((t) => [t.id, t.name, t.programName, t.cohortName, t.organization, t.itemName, t.businessType, t.stageMode, t.stage1Status, t.stage2Status, t.submissionStatus, t.marketValidationStatus, t.members.map((m) => m.email).join(";")])]);
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", "attachment; filename=teams.csv");
      res.send("﻿" + body);
    } catch (e) { next(e); }
  });
  r.post("/admin/export/sheets", h(async (req) => {
    requireStaff(req.ctx);
    const token = req.header("x-google-access-token");
    if (!token) throw new HttpError(400, "Google 계정 연결이 필요합니다.", "google_token_required");
    const { rows } = (await (async () => { const teams = await req.ctx.deps.store.list<Team>("teams"); return { rows: teams }; })());
    const statsRows = [["teamId", "team", "cohort", "stage1Status", "stage2Status", "businessType"], ...rows.map((t) => [t.id, t.name, t.cohortName, t.stage1Status, t.stage2Status, t.businessType])];
    const sheet = await createSheetFromCsv(token, `TeX-Corps MTC 통계 ${nowIso(req.ctx.deps).slice(0, 10)}`, csv(statsRows));
    return { url: sheet.webViewLink, note: "Looker Studio에서 이 Google Sheets를 데이터 소스로 연결할 수 있습니다." };
  }));
  r.get("/admin/backup", async (req, res, next) => {
    try {
      requireAdmin(req.ctx);
      const store = req.ctx.deps.store;
      const dump: Record<string, unknown> = { exportedAt: nowIso(req.ctx.deps), version: "3.0" };
      for (const col of ["users", "organizations", "programs", "cohorts", "trainingSessions", "kbDocs", "prompts", "teams"]) dump[col] = await store.list(col);
      dump.system = { settings: await store.get("system/settings"), rubric: await store.get("system/rubric"), aiPolicy: await store.get("system/aiPolicy"), evidenceRubric: await store.get("system/evidenceRubric") };
      const teamData: Record<string, any> = {};
      for (const t of dump.teams as any[]) { teamData[t.id] = {}; for (const c of TEAM_COLLECTIONS) teamData[t.id][c] = await store.list(`teams/${t.id}/${c}`); }
      dump.teamData = teamData;
      // users' API key metadata is excluded; raw keys live only in Secret Manager
      await audit(req.ctx, "admin.backup", "all");
      res.setHeader("Content-Type", "application/json");
      res.setHeader("Content-Disposition", `attachment; filename=texcorps-mtc-backup-${nowIso(req.ctx.deps).slice(0, 10)}.json`);
      res.send(JSON.stringify(dump));
    } catch (e) { next(e); }
  });
  r.post("/admin/restore", upload.single("file"), h(async (req) => {
    requireAdmin(req.ctx);
    const reason = reasonOf(req);
    if (!req.file) throw new HttpError(400, "백업 파일을 선택하세요.");
    let dump: any;
    try { dump = JSON.parse(req.file.buffer.toString("utf8")); } catch { throw new HttpError(400, "백업 파일 형식이 올바르지 않습니다."); }
    if (dump.version !== "3.0" || !Array.isArray(dump.teams)) throw new HttpError(400, "지원하지 않는 백업 버전입니다.");
    const store = req.ctx.deps.store;
    let n = 0;
    for (const col of ["organizations", "programs", "cohorts", "trainingSessions", "kbDocs", "prompts", "teams"]) for (const d of dump[col] ?? []) { const { id, ...rest } = d; await store.set(`${col}/${id}`, rest); n++; }
    for (const [teamId, cols] of Object.entries<any>(dump.teamData ?? {})) for (const [c, docs] of Object.entries<any>(cols)) for (const d of docs) { const { id, ...rest } = d; await store.set(`teams/${teamId}/${c}/${id}`, rest); n++; }
    for (const [k, v] of Object.entries<any>(dump.system ?? {})) if (v) { const { id, ...rest } = v; await store.set(`system/${k}`, rest); }
    await audit(req.ctx, "admin.restore", "all", { reason, after: { documents: n } });
    return { ok: true, documents: n };
  }));
  r.post("/admin/settings/reset", h(async (req) => { requireAdmin(req.ctx); reasonOf(req); await req.ctx.deps.store.set("system/settings", DEFAULT_SETTINGS); return { ok: true }; }));
}
