import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { runAI } from "../ai/run.js";
import { AIError } from "../ai/types.js";
import { HttpError, audit, fill, getPrompt, loadTeam, nowIso } from "../context.js";
import { commitVersion, diffBlocks, emptyBlocks, getCurrentBlocks, latestVersion, normalizeBlocks, blocksToText, teamProfileText } from "../domain/bmc.js";
import { asData, redactPII } from "../domain/privacy.js";
import { extractFile, joinPages } from "../files/extract.js";
import { readGoogleFile } from "../google/drive.js";
import { h, parse, teamCrud } from "../http.js";
import { COMMON_SYSTEM } from "../prompts/defaults.js";
import { renderKB, searchKB } from "../rag/index.js";
import { BMC_BLOCK_KEYS, BMCBlockKey } from "../shared/constants.js";
import type { BMCBlocks, BMCVersion, Hypothesis } from "../shared/types.js";

export const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });

const HypothesisInput = z.object({
  block: z.enum(BMC_BLOCK_KEYS as [BMCBlockKey, ...BMCBlockKey[]]).nullable().optional(), statement: z.string().min(3).max(2000), isCritical: z.boolean().default(false),
  impact: z.number().min(1).max(5).optional(), uncertainty: z.number().min(1).max(5).optional(),
  status: z.enum(["untested", "testing", "supported", "refuted", "revised", "needs_revalidation", "unresolved"]).default("untested"),
  origin: z.enum(["user", "ai_suggestion", "upload_analysis", "stage1_import"]).default("user"), stage: z.union([z.literal(1), z.literal(2), z.literal("common")]).default("common"),
  successCriteria: z.string().max(2000).optional(), falsificationCondition: z.string().max(2000).optional(), counterHypotheses: z.array(z.string().max(500)).optional(),
  linkedItemIds: z.array(z.string()).optional(), fit: z.enum(["CPF", "CGF", "PSF", "GSF"]).nullable().optional(), customerRole: z.string().max(200).optional(), revisionOf: z.string().nullable().optional(),
});

async function analyze(req: any, teamId: string, text: string, attachment: any, sourceName: string) {
  const ctx = req.ctx;
  const team = await loadTeam(ctx, teamId, "write");
  const p = await getPrompt(ctx.deps, "bmc_analysis");
  const kb = await searchKB(ctx.deps, "BMC 고객 세그먼트 가치제안 가설 CS-VP", 2);
  const r = await runAI(ctx, {
    schema: "initialAnalysis", purpose: "bmc.analysis", teamId, roleKey: "analysis",
    system: `${COMMON_SYSTEM}\n\n${p.text}`,
    attachments: attachment ? [attachment] : undefined,
    messages: [{ role: "user", content: `${asData("team_profile", redactPII(teamProfileText(team)))}\n\n${asData("uploaded_bmc", redactPII(text || "(첨부 파일 참조)"))}\n\n${renderKB(kb)}\n\n원본 파일명: ${sourceName}. BMC를 9개 영역으로 분류하고 초기 분석하라.` }],
  });
  const a = r.data;
  const blocks = emptyBlocks();
  for (const k of BMC_BLOCK_KEYS) blocks[k] = (a.blocks[k] ?? []).map((t: string) => ({ id: ctx.deps.store.newId(), text: t, origin: "upload" as const, hypothesisIds: [], evidenceIds: [] }));
  const missing = BMC_BLOCK_KEYS.filter((k) => !blocks[k].length);
  const analysisId = await ctx.deps.store.add(`teams/${teamId}/analyses`, { ...a, missingBlocks: missing, provider: r.provider, model: r.model, promptVersion: p.version, sourceName, createdAt: nowIso(ctx.deps), createdBy: ctx.uid, label: "AI 초기 분석" });
  // V0 = initial uploaded BMC (only when no version exists yet)
  const prev = await latestVersion(ctx, teamId);
  let version: any = null;
  if (!prev) version = await commitVersion(ctx, teamId, blocks, { reason: `초기 업로드 (${sourceName})`, stage: "upload", milestone: "initial" });
  else await ctx.deps.store.set(`teams/${teamId}/bmc/draft`, { blocks, baseVersionId: prev.id, updatedAt: nowIso(ctx.deps), dirty: true });
  for (const hy of a.hypotheses) {
    await ctx.deps.store.add(`teams/${teamId}/hypotheses`, { block: hy.block, statement: hy.statement, isCritical: hy.critical, status: "untested", origin: "upload_analysis", stage: "common", bmcVersionId: version?.id ?? prev?.id ?? null, createdAt: nowIso(ctx.deps), createdBy: ctx.uid, impact: hy.critical ? 5 : 3, uncertainty: 4 });
  }
  for (const s of a.aiSuggestions) if (s.block) await ctx.deps.store.add(`teams/${teamId}/bmcSuggestions`, { block: s.block, action: "add", text: s.text, rationale: s.rationale, status: "pending", stage: 0, source: "AI 초기 분석 제안", createdAt: nowIso(ctx.deps) });
  await audit(ctx, "bmc.analyze", `teams/${teamId}/analyses/${analysisId}`, { teamId });
  return { analysisId, analysis: { ...a, missingBlocks: missing }, version: version ? { id: version.id, label: version.label } : null, draftUpdated: !version, provider: r.provider, model: r.model };
}

export function bmcRoutes(r: Router) {
  r.post("/teams/:teamId/bmc/upload", upload.single("file"), h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, "write");
    if (!req.file) throw new HttpError(400, "파일을 선택하세요.");
    const name = Buffer.from(req.file.originalname, "latin1").toString("utf8");
    let ex;
    try { ex = await extractFile(name, req.file.buffer); }
    catch (e: any) { throw new HttpError(e.status ?? 400, `파일 분석 실패: ${e.message}. BMC 편집 화면에서 직접 입력할 수 있습니다.`, "file_analysis_failed"); }
    const path = `teams/${teamId}/uploads/${Date.now()}-${name.replace(/[^\w.\-가-힣]/g, "_")}`;
    await req.ctx.deps.fileStore.save(path, req.file.buffer, req.file.mimetype);
    const text = joinPages(ex);
    const warnings = [...ex.warnings];
    if (text.length >= 60000) warnings.push("문서가 길어 앞부분 60,000자만 분석에 사용했습니다. BMC 관련 페이지만 업로드하면 정확도가 높아집니다.");
    try {
      const out = await analyze(req, teamId, text, ex.attachment, name);
      return { ...out, warnings, filePath: path };
    } catch (e: any) {
      if (e instanceof AIError) throw new HttpError(e.status, `파일은 업로드되었지만 AI 분석에 실패했습니다: ${e.message} BMC 편집 화면에서 직접 입력하거나 다시 시도하세요.`, e.code, { extractedChars: text.length, filePath: path });
      throw e;
    }
  }));

  r.post("/teams/:teamId/bmc/import-google", h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, "write");
    const b = parse(z.object({ fileId: z.string().min(10).max(200) }), req.body);
    const token = req.header("x-google-access-token");
    if (!token) throw new HttpError(400, "Google 계정 연결이 필요합니다. 'Google 계정 다시 연결' 후 다시 시도하세요.", "google_token_required");
    const f = await readGoogleFile(token, b.fileId).catch((e) => { throw new HttpError(e.status ?? 400, e.message); });
    return analyze(req, teamId, f.text.slice(0, 60000), null, f.name);
  }));

  r.get("/teams/:teamId/bmc", h(async (req) => {
    const teamId = String(req.params.teamId);
    const team = await loadTeam(req.ctx, teamId, "read");
    const s = req.ctx.deps.store;
    const [draft, versions, analyses] = await Promise.all([
      s.get(`teams/${teamId}/bmc/draft`), s.list<BMCVersion>(`teams/${teamId}/bmcVersions`, { orderBy: "versionNo" }), s.list(`teams/${teamId}/analyses`, { orderBy: "createdAt" }),
    ]);
    return {
      draft: draft ?? { blocks: emptyBlocks(), dirty: false }, currentVersionId: team.currentBmcVersionId ?? null, approvedVersionId: team.approvedBmcVersionId ?? null,
      versions: versions.map((v) => ({ id: v.id, label: v.label, versionNo: v.versionNo, milestone: v.milestone, reason: v.reason, stage: v.stage, createdAt: v.createdAt, createdBy: v.createdBy, approved: v.approved ?? false })),
      latestAnalysis: analyses.at(-1) ?? null,
    };
  }));

  // autosave (spec:ch6.4)
  r.put("/teams/:teamId/bmc/draft", h(async (req) => {
    const teamId = String(req.params.teamId);
    const team = await loadTeam(req.ctx, teamId, "write");
    const blocks = normalizeBlocks(req.body?.blocks, () => req.ctx.deps.store.newId());
    await req.ctx.deps.store.set(`teams/${teamId}/bmc/draft`, { blocks, baseVersionId: team.currentBmcVersionId ?? null, updatedAt: nowIso(req.ctx.deps), dirty: true, updatedBy: req.ctx.uid });
    return { ok: true, savedAt: nowIso(req.ctx.deps) };
  }));

  r.post("/teams/:teamId/bmc/commit", h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, "write");
    const b = parse(z.object({ reason: z.string().max(1000).default(""), milestone: z.enum(["initial", "stage1", "stage2", "final"]).nullable().optional(), stage: z.enum(["upload", "manual", "stage1", "stage2", "final"]).default("manual") }), req.body);
    const draft = await req.ctx.deps.store.get<{ blocks: BMCBlocks }>(`teams/${teamId}/bmc/draft`);
    if (!draft) throw new HttpError(400, "저장할 BMC 내용이 없습니다.");
    if (b.milestone === "final") await loadTeam(req.ctx, teamId, "lead");
    return commitVersion(req.ctx, teamId, draft.blocks, b);
  }));

  r.get("/teams/:teamId/bmc/versions/:vid", h(async (req) => {
    await loadTeam(req.ctx, String(req.params.teamId), "read");
    const v = await req.ctx.deps.store.get(`teams/${req.params.teamId}/bmcVersions/${req.params.vid}`);
    if (!v) throw new HttpError(404, "BMC 버전을 찾을 수 없습니다.");
    return v;
  }));

  r.post("/teams/:teamId/bmc/versions/:vid/restore", h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, "write");
    const v = await req.ctx.deps.store.get<BMCVersion>(`teams/${teamId}/bmcVersions/${req.params.vid}`);
    if (!v) throw new HttpError(404, "BMC 버전을 찾을 수 없습니다.");
    // restoring creates a NEW version based on the old content (history is immutable)
    await req.ctx.deps.store.set(`teams/${teamId}/bmc/draft`, { blocks: v.blocks, updatedAt: nowIso(req.ctx.deps), dirty: true });
    return commitVersion(req.ctx, teamId, v.blocks, { reason: `${v.label} 복원`, stage: "manual" });
  }));

  r.get("/teams/:teamId/bmc/compare", h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, "read");
    const [a, b] = await Promise.all([String(req.query.a), String(req.query.b)].map((id) => req.ctx.deps.store.get<BMCVersion>(`teams/${teamId}/bmcVersions/${id}`)));
    if (!a || !b) throw new HttpError(404, "비교할 BMC 버전을 찾을 수 없습니다.");
    return { a: { id: a.id, label: a.label }, b: { id: b.id, label: b.label }, diff: diffBlocks(a.blocks, b.blocks) };
  }));

  r.post("/teams/:teamId/bmc/versions/:vid/approve", h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, "lead");
    const v = await req.ctx.deps.store.get<BMCVersion>(`teams/${teamId}/bmcVersions/${req.params.vid}`);
    if (!v) throw new HttpError(404, "BMC 버전을 찾을 수 없습니다.");
    await req.ctx.deps.store.update(`teams/${teamId}/bmcVersions/${v.id}`, { approved: true, approvedBy: req.ctx.uid, approvedAt: nowIso(req.ctx.deps), milestone: req.body?.final ? "final" : v.milestone });
    await req.ctx.deps.store.update(`teams/${teamId}`, { approvedBmcVersionId: v.id });
    await audit(req.ctx, "bmc.approve", `teams/${teamId}/bmcVersions/${v.id}`, { teamId });
    return { ok: true };
  }));

  // ---------------------------------------------------------------- AI suggestions: never overwrite, accept → draft (spec:ch23)
  r.get("/teams/:teamId/bmc/suggestions", h(async (req) => {
    await loadTeam(req.ctx, String(req.params.teamId), "read");
    return req.ctx.deps.store.list(`teams/${req.params.teamId}/bmcSuggestions`, { orderBy: "createdAt" });
  }));
  r.post("/teams/:teamId/bmc/suggestions/generate", h(async (req) => {
    const teamId = String(req.params.teamId);
    const team = await loadTeam(req.ctx, teamId, "write");
    const b = parse(z.object({ stage: z.union([z.literal(1), z.literal(2)]).default(1), context: z.string().max(20000).default("") }), req.body);
    const { blocks, label } = await getCurrentBlocks(req.ctx, team);
    if (b.stage === 2) { const { assertPolicy } = await import("../domain/evidence.js"); await assertPolicy(req.ctx, "bmc_mvp_improve", 2); }
    const p = await getPrompt(req.ctx.deps, "bmc_suggest");
    let extra = b.context;
    if (b.stage === 1) {
      const runs = await req.ctx.deps.store.list(`teams/${teamId}/stage1Runs`, { orderBy: "createdAt" });
      const run = runs.at(-1);
      if (run) extra += `\n[1단계 AI 종합] ${JSON.stringify({ weaknesses: run.mentorSummary?.weaknesses, bmcAreasToRevise: run.mentorSummary?.bmcAreasToRevise, risks: run.riskHypotheses }).slice(0, 6000)}`;
    } else {
      const ev = await req.ctx.deps.store.list(`teams/${teamId}/evidence`);
      extra += `\n[실제 증거] ${ev.map((e) => `${e.id}(${e.direction},${e.level}): ${e.quote ?? e.observedBehavior ?? e.pastBehavior ?? ""}`).join("\n").slice(0, 8000)}`;
    }
    const res = await runAI(req.ctx, { schema: "bmcSuggestions", purpose: "bmc.suggest", teamId, stage: b.stage === 1 ? "stage1" : "stage2",
      system: `${COMMON_SYSTEM}\n\n${p.text}`, messages: [{ role: "user", content: `${asData("bmc", redactPII(blocksToText(blocks)))}\n\n${asData("validation_results", redactPII(extra))}` }] });
    const out = [];
    for (const s of res.data.suggestions) {
      if (!s.block) continue;
      const doc = { ...s, status: "pending", stage: b.stage, bmcLabel: label ?? null, provider: res.provider, model: res.model, createdAt: nowIso(req.ctx.deps), source: "AI 제안" };
      const id = await req.ctx.deps.store.add(`teams/${teamId}/bmcSuggestions`, doc);
      out.push({ id, ...doc });
    }
    return out;
  }));
  r.post("/teams/:teamId/bmc/suggestions/:sid/:action", h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, "write");
    const action = String(req.params.action);
    if (!["accept", "reject"].includes(action)) throw new HttpError(400, "accept 또는 reject만 가능합니다.");
    const path = `teams/${teamId}/bmcSuggestions/${req.params.sid}`;
    const s = await req.ctx.deps.store.get(path);
    if (!s) throw new HttpError(404, "제안을 찾을 수 없습니다.");
    if (action === "accept") {
      const text = String(req.body?.text ?? s.text); // student can edit before accepting
      const draft = (await req.ctx.deps.store.get<{ blocks: BMCBlocks }>(`teams/${teamId}/bmc/draft`)) ?? { blocks: emptyBlocks() };
      const blocks = draft.blocks;
      const k = s.block as BMCBlockKey;
      if (s.action === "delete" && s.itemId) blocks[k] = blocks[k].filter((i) => i.id !== s.itemId);
      else if (s.action === "modify" && s.itemId && blocks[k].some((i) => i.id === s.itemId)) blocks[k] = blocks[k].map((i) => (i.id === s.itemId ? { ...i, text, origin: "ai_modified" } : i));
      else blocks[k] = [...blocks[k], { id: req.ctx.deps.store.newId(), text, origin: text === s.text ? "ai_accepted" : "ai_modified", hypothesisIds: [], evidenceIds: [] }];
      await req.ctx.deps.store.set(`teams/${teamId}/bmc/draft`, { ...draft, blocks, updatedAt: nowIso(req.ctx.deps), dirty: true });
    }
    await req.ctx.deps.store.update(path, { status: action === "accept" ? "accepted" : "rejected", decidedBy: req.ctx.uid, decidedAt: nowIso(req.ctx.deps) });
    return { ok: true, note: action === "accept" ? "편집 중인 BMC에 반영되었습니다. '버전 저장'을 눌러 새 버전으로 저장하세요." : undefined };
  }));

  // ---------------------------------------------------------------- hypotheses (+ version history)
  teamCrud(r, "hypotheses", {
    create: HypothesisInput, update: HypothesisInput.partial(),
    beforeCreate: async (ctx, teamId, d) => {
      const t = await ctx.deps.store.get(`teams/${teamId}`);
      return { ...d, bmcVersionId: t?.currentBmcVersionId ?? null };
    },
    beforeUpdate: async (ctx, teamId, d, cur: Hypothesis) => {
      if (d.statement && d.statement !== cur.statement) {
        await ctx.deps.store.add(`teams/${teamId}/hypotheses/${cur.id}/versions`, { statement: cur.statement, falsificationCondition: cur.falsificationCondition ?? null, successCriteria: cur.successCriteria ?? null, at: nowIso(ctx.deps), by: ctx.uid });
        // changed hypotheses invalidate linked validation results (spec:ch6.4)
        const exps = await ctx.deps.store.list(`teams/${teamId}/experiments`, { where: [{ field: "hypothesisId", op: "==", value: cur.id }] });
        for (const e of exps) await ctx.deps.store.update(`teams/${teamId}/experiments/${e.id}`, { needsRevalidation: true });
        const decs = await ctx.deps.store.list(`teams/${teamId}/decisions`, { where: [{ field: "hypothesisId", op: "==", value: cur.id }] });
        for (const dd of decs) await ctx.deps.store.update(`teams/${teamId}/decisions/${dd.id}`, { needsRevalidation: true });
        if (!d.status) d.status = cur.status === "untested" ? "untested" : "needs_revalidation";
      }
      return d;
    },
  });
  r.get("/teams/:teamId/hypotheses/:id/versions", h(async (req) => {
    await loadTeam(req.ctx, String(req.params.teamId), "read");
    return req.ctx.deps.store.list(`teams/${req.params.teamId}/hypotheses/${req.params.id}/versions`, { orderBy: "at" });
  }));
}
