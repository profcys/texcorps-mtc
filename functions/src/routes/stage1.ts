import { Router } from "express";
import { z } from "zod";
import { runAI } from "../ai/run.js";
import { HttpError, audit, getPrompt, loadTeam, nowIso } from "../context.js";
import { getCurrentBlocks, blocksToText, teamProfileText } from "../domain/bmc.js";
import { asData, redactPII } from "../domain/privacy.js";
import { compareReviews, readinessFor, runBlockReview, runExpert, runFits, runMentor } from "../domain/stage1.js";
import { h, parse, teamCrud } from "../http.js";
import { COMMON_SYSTEM } from "../prompts/defaults.js";
import { renderKB, searchKB } from "../rag/index.js";
import { PANEL_EXPERTS, ProviderKey } from "../shared/constants.js";
import type { BMCVersion, Evidence, Hypothesis, Stage1Run } from "../shared/types.js";

const Override = z.object({ provider: z.enum(["gemini", "openai", "claude", "groq", "mock"]), model: z.string() }).optional();

export function stage1Routes(r: Router) {
  const runPath = (t: string, id: string) => `teams/${t}/stage1Runs/${id}`;

  async function loadRun(req: any, need: "read" | "write" = "write") {
    const teamId = String(req.params.teamId);
    const team = await loadTeam(req.ctx, teamId, need);
    const run = await req.ctx.deps.store.get(runPath(teamId, String(req.params.runId))) as (Stage1Run & { id: string }) | null;
    if (!run) throw new HttpError(404, "1단계 검증 실행 기록을 찾을 수 없습니다.");
    const v = await req.ctx.deps.store.get(`teams/${teamId}/bmcVersions/${run.bmcVersionId}`) as BMCVersion | null;
    if (!v) throw new HttpError(404, "검증 당시 BMC 버전을 찾을 수 없습니다.");
    return { teamId, team, run, blocks: v.blocks };
  }

  r.get("/teams/:teamId/stage1/runs", h(async (req) => {
    await loadTeam(req.ctx, String(req.params.teamId), "read");
    return req.ctx.deps.store.list(`teams/${req.params.teamId}/stage1Runs`, { orderBy: "createdAt" });
  }));
  r.get("/teams/:teamId/stage1/runs/:runId", h(async (req) => (await loadRun(req, "read")).run));

  /** Starts a run bound to the current BMC version (results are always tied to the BMC version at validation time — spec:ch6.4). */
  r.post("/teams/:teamId/stage1/runs", h(async (req) => {
    const teamId = String(req.params.teamId);
    const team = await loadTeam(req.ctx, teamId, "write");
    if (!team.currentBmcVersionId) throw new HttpError(400, "저장된 BMC 버전이 없습니다. BMC를 업로드하거나 직접 입력한 뒤 '버전 저장'을 먼저 하세요.", "bmc_required");
    const v = await req.ctx.deps.store.get<BMCVersion>(`teams/${teamId}/bmcVersions/${team.currentBmcVersionId}`);
    const b = parse(z.object({ roleModels: z.record(z.string(), z.object({ provider: z.string(), model: z.string() })).default({}) }), req.body ?? {});
    const run: Omit<Stage1Run, "id"> = { bmcVersionId: v!.id, bmcLabel: v!.label, status: "running", roleModels: b.roleModels as any, experts: {}, createdAt: nowIso(req.ctx.deps), createdBy: req.ctx.uid, errors: [] };
    const id = await req.ctx.deps.store.add(`teams/${teamId}/stage1Runs`, run);
    await req.ctx.deps.store.update(`teams/${teamId}`, { stage1Status: "ai_review", stageMode: team.stageMode ?? "stage1" });
    await audit(req.ctx, "stage1.run.start", runPath(teamId, id), { teamId });
    return { id, ...run };
  }));

  r.post("/teams/:teamId/stage1/runs/:runId/expert/:role", h(async (req) => {
    const { teamId, team, run, blocks } = await loadRun(req);
    const role = parse(z.enum(PANEL_EXPERTS as [string, ...string[]]), req.params.role) as "market" | "industry" | "customer" | "falsification";
    const ov = parse(Override, req.body?.override) ?? (run.roleModels as any)?.[role];
    const review = await runExpert(req.ctx, team, blocks, role, ov);
    await req.ctx.deps.store.update(runPath(teamId, run.id), { [`experts.${role}`]: review });
    return review;
  }));

  r.post("/teams/:teamId/stage1/runs/:runId/blocks", h(async (req) => {
    const { teamId, team, run, blocks } = await loadRun(req);
    const reviews = await runBlockReview(req.ctx, team, blocks, parse(Override, req.body?.override) ?? (run.roleModels as any)?.blocks);
    await req.ctx.deps.store.update(runPath(teamId, run.id), { blockReviews: reviews });
    return reviews;
  }));

  r.post("/teams/:teamId/stage1/runs/:runId/fits", h(async (req) => {
    const { teamId, team, run, blocks } = await loadRun(req);
    const out = await runFits(req.ctx, team, blocks, run.experts ?? {}, parse(Override, req.body?.override) ?? (run.roleModels as any)?.fits);
    await req.ctx.deps.store.update(runPath(teamId, run.id), { fits: out.fits, weights: out.weights, weightedScore: out.weightedScore, partialScore: out.partialScore, rubricVersion: out.rubricVersion, fitsModel: `${out.provider}/${out.model}` });
    return out;
  }));

  r.post("/teams/:teamId/stage1/runs/:runId/mentor", h(async (req) => {
    const { teamId, team, run, blocks } = await loadRun(req);
    const m = await runMentor(req.ctx, team, blocks, run, parse(Override, req.body?.override) ?? (run.roleModels as any)?.mentor);
    const mentorReview = {
      role: "mentor", provider: m.provider, model: m.model, promptVersion: "mentor", reviewResult: m.decision.rationale, strengths: m.strengths, weaknesses: m.weaknesses,
      verifiedFacts: [], aiInferences: m.uncertainties, falsifiability: [], missingInformation: [], improvementSuggestions: m.bmcAreasToRevise, additionalQuestions: m.interviewTargets,
      followupExperiments: m.experiments, decisionSuggestion: m.decision.suggestion, references: m.references, createdAt: nowIso(req.ctx.deps), label: "AI 사전검토",
    };
    const patch = {
      "experts.mentor": mentorReview, decision: m.decision, riskHypotheses: m.riskHypotheses, improvementPlan: m.actionPlan, stage2Recommendations: m.stage2Recommendations,
      mentorSummary: { strengths: m.strengths, weaknesses: m.weaknesses, uncertainties: m.uncertainties, priorities: m.priorities, bmcAreasToRevise: m.bmcAreasToRevise, interviewTargets: m.interviewTargets, experiments: m.experiments },
      status: "completed", completedAt: nowIso(req.ctx.deps),
    };
    await req.ctx.deps.store.update(runPath(teamId, run.id), patch);
    // core risk hypotheses become trackable hypotheses (marked as AI suggestion)
    const existing = await req.ctx.deps.store.list<Hypothesis>(`teams/${teamId}/hypotheses`);
    for (const rh of m.riskHypotheses) {
      if (!existing.some((x) => x.statement === rh.statement)) await req.ctx.deps.store.add(`teams/${teamId}/hypotheses`, { statement: rh.statement, block: rh.block ?? null, isCritical: rh.impact >= 4, impact: rh.impact, uncertainty: rh.uncertainty, status: "untested", origin: "ai_suggestion", stage: 1, bmcVersionId: run.bmcVersionId, createdAt: nowIso(req.ctx.deps), createdBy: req.ctx.uid });
    }
    await req.ctx.deps.store.update(`teams/${teamId}`, { stage1Status: "student_review" });
    return { ...patch, mentorSummary: undefined, mentor: m };
  }));

  /** Multi-AI comparison for one expert role (spec:ch7.3). */
  r.post("/teams/:teamId/stage1/runs/:runId/compare/:role", h(async (req) => {
    const { teamId, team, run, blocks } = await loadRun(req);
    const role = parse(z.enum(PANEL_EXPERTS as [string, ...string[]]), req.params.role) as "market";
    const { models } = parse(z.object({ models: z.array(z.object({ provider: z.enum(["gemini", "openai", "claude", "groq", "mock"]), model: z.string() })).min(2).max(3) }), req.body);
    const reviews = [];
    const errors: string[] = [];
    for (const m of models) {
      try { reviews.push(await runExpert(req.ctx, team, blocks, role, m as { provider: ProviderKey; model: string })); }
      catch (e: any) { errors.push(`${m.provider}/${m.model}: ${e.message}`); }
    }
    if (reviews.length < 2) throw new HttpError(400, `비교검증에는 2개 이상의 AI 응답이 필요합니다. ${errors.join(" / ")}`);
    const cmp = { role, ...compareReviews(reviews), reviews, errors };
    const list = [...((run as any).multiCompare ?? []).filter((x: any) => x.role !== role), cmp];
    await req.ctx.deps.store.update(runPath(teamId, run.id), { multiCompare: list });
    return cmp;
  }));

  /** Re-validation: copies settings into a fresh run on the current BMC version (spec:ch8.3 단계별 재검증). */
  r.post("/teams/:teamId/stage1/runs/:runId/confirm", h(async (req) => {
    const { teamId, run } = await loadRun(req);
    await req.ctx.deps.store.update(runPath(teamId, run.id), { confirmed: true, confirmedBy: req.ctx.uid, confirmedAt: nowIso(req.ctx.deps) });
    await req.ctx.deps.store.update(`teams/${teamId}`, { stage1Status: "writing" });
    return { ok: true };
  }));

  r.get("/teams/:teamId/stage1/readiness", h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, "read");
    const [hyps, ev, runs, interviews] = await Promise.all([
      req.ctx.deps.store.list<Hypothesis>(`teams/${teamId}/hypotheses`), req.ctx.deps.store.list<Evidence>(`teams/${teamId}/evidence`),
      req.ctx.deps.store.list(`teams/${teamId}/stage1Runs`), req.ctx.deps.store.list(`teams/${teamId}/realInterviews`),
    ]);
    const reviewed = runs.some((x) => x.status === "completed");
    return hyps.map((h) => ({ id: h.id, statement: h.statement, block: h.block, critical: h.isCritical, status: h.status, ...readinessFor(h, { aiReviewed: reviewed, evidence: ev, interviewsLinked: interviews.filter((i) => (i.hypothesisIds ?? []).includes(h.id)).length }) }));
  }));

  // ---------------------------------------------------------------- MVP registration & review (spec:ch9.8)
  teamCrud(r, "mvps", {
    create: z.object({ name: z.string().min(1).max(200), type: z.string().max(100).default(""), features: z.string().max(3000).default(""), targetCustomer: z.string().max(500).default(""),
      problem: z.string().max(2000).default(""), expectedValue: z.string().max(2000).default(""), hypothesis: z.string().max(2000).default(""), customerReaction: z.string().max(3000).default(""),
      improvements: z.string().max(3000).default(""), files: z.array(z.object({ name: z.string(), path: z.string() })).default([]) }),
  });
  r.post("/teams/:teamId/mvps/:id/review", h(async (req) => {
    const teamId = String(req.params.teamId);
    const team = await loadTeam(req.ctx, teamId, "write");
    const mvp = await req.ctx.deps.store.get(`teams/${teamId}/mvps/${req.params.id}`);
    if (!mvp) throw new HttpError(404, "MVP를 찾을 수 없습니다.");
    const p = await getPrompt(req.ctx.deps, "mvp_review");
    const kb = await searchKB(req.ctx.deps, "MVP 가설 실험 IUP Snippet 시연 원칙", 3);
    const { blocks } = await getCurrentBlocks(req.ctx, team);
    const res = await runAI(req.ctx, { schema: "mvpReview", purpose: "stage1.mvp", teamId, stage: "stage1", roleKey: "mvp",
      system: `${COMMON_SYSTEM}\n\n${p.text}`,
      messages: [{ role: "user", content: `${asData("team", redactPII(teamProfileText(team)))}\n${asData("bmc", redactPII(blocksToText(blocks)))}\n${asData("mvp", redactPII(JSON.stringify({ ...mvp, files: undefined })))}\n${renderKB(kb)}` }] });
    const review = { ...res.data, provider: res.provider, model: res.model, at: nowIso(req.ctx.deps), label: "AI 사전검토" };
    await req.ctx.deps.store.update(`teams/${teamId}/mvps/${mvp.id}`, { review });
    return review;
  }));
}
