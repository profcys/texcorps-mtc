import { Router } from "express";
import { z } from "zod";
import { runAI } from "../ai/run.js";
import { HttpError, audit, fill, getPrompt, getSettings, loadTeam, nowIso } from "../context.js";
import { getCurrentBlocks, blocksToText, teamProfileText } from "../domain/bmc.js";
import { assertEvidenceIds, assertPolicy, checkDecision, validateEvidence } from "../domain/evidence.js";
import { asData, redactPII, stripForbidden } from "../domain/privacy.js";
import { h, parse, teamCrud } from "../http.js";
import { COMMON_SYSTEM } from "../prompts/defaults.js";
import { renderKB, searchKB } from "../rag/index.js";
import { BAD_QUESTION_PATTERNS, FIT_TYPES, PSF_FIVE, ROADMAP_DEFAULTS, WORKSHEETS } from "../shared/constants.js";
import type { Evidence, Experiment, Hypothesis, Stage1Run, Stage2DecisionRecord, Team } from "../shared/types.js";

const s2sys = (body: string, level: string) => `${COMMON_SYSTEM}\n\n현재 단계: MTC 2단계 (증거 기반 심화검증). 이 활동의 AI 활용정책 등급: ${level === "yellow" ? "황색(제한적 AI 지원 — 결과는 초안/제안이며 교육생이 검토·확정)" : "허용"}.\n최종 검증 판단은 실제 고객 및 시장 증거와 교육생·인스트럭터 검토로 확정된다.\n\n${body}`;

const ExperimentInput = z.object({
  kind: z.enum(["MTC", "IUP_SNIPPET"]), bmcVersionId: z.string().optional(), validationType: z.string().max(100).optional(), hypothesisId: z.string().optional(), hypothesisText: z.string().max(2000).optional(),
  isCritical: z.boolean().optional(), targetCustomer: z.string().max(500).optional(), customerRole: z.string().max(200).optional(), situation: z.string().max(2000).optional(), alternative: z.string().max(2000).optional(),
  purpose: z.string().max(2000).optional(), method: z.string().max(3000).optional(), subjects: z.string().max(1000).optional(), stimulus: z.string().max(2000).optional(), expectedBehavior: z.string().max(2000).optional(),
  successCriteria: z.string().max(2000).optional(), falsificationCriteria: z.string().max(2000).optional(), currentEvidence: z.string().max(2000).optional(), runDate: z.string().max(30).optional(),
  actualResult: z.string().max(5000).optional(), evidenceIds: z.array(z.string()).optional(), learning: z.string().max(5000).optional(), result: z.string().max(200).optional(), nextPlan: z.string().max(3000).optional(),
  snippetType: z.string().max(100).optional(), demoMinutes: z.number().min(0).max(60).optional(), demoPurpose: z.string().max(2000).optional(), disclosure: z.string().max(1000).optional(), observationTargets: z.string().max(2000).optional(),
  mtcTarget: z.string().max(100).optional(), status: z.enum(["design", "running", "done"]).default("design"), criteriaChangeReason: z.string().max(1000).optional(),
});

const InterviewInput = z.object({
  date: z.string().min(4).max(30), role: z.string().min(1).max(200), orgType: z.string().max(200).optional(), segment: z.string().max(200).optional(), interviewer: z.string().max(100).optional(),
  hypothesisIds: z.array(z.string()).default([]), experimentId: z.string().optional(), consent: z.boolean(), consentNote: z.string().max(500).optional(),
  quotes: z.array(z.string().max(3000)).default([]), observedBehaviors: z.array(z.string().max(3000)).default([]), pastBehaviors: z.array(z.string().max(3000)).default([]),
  observations: z.record(z.string(), z.string().max(3000)).default({}), problemMinutes: z.number().min(0).max(300).optional(), demoMinutes: z.number().min(0).max(300).optional(), demoShown: z.boolean().default(false),
  source: z.string().max(500).optional(), attachments: z.array(z.object({ name: z.string(), path: z.string() })).default([]),
  followups: z.array(z.object({ type: z.string(), state: z.enum(["requested", "promised", "scheduled", "done"]), date: z.string().optional(), note: z.string().max(1000).optional() })).default([]), notes: z.string().max(5000).optional(),
});

const EvidenceInput = z.object({
  hypothesisId: z.string().optional(), experimentId: z.string().optional(), interviewId: z.string().optional(), aiInterviewId: z.string().optional(), sourceType: z.string().optional(),
  stage: z.union([z.literal(1), z.literal(2)]).default(2), type: z.string(), customerRole: z.string().max(200).optional(), source: z.string().max(1000).default(""), occurredAt: z.string().max(30).optional(),
  quote: z.string().max(5000).optional(), observedBehavior: z.string().max(5000).optional(), pastBehavior: z.string().max(5000).optional(), attachments: z.array(z.object({ name: z.string(), path: z.string() })).default([]),
  consent: z.boolean().default(false), direction: z.enum(["support", "refute", "neutral"]), level: z.enum(["E0", "E1", "E2", "E3", "E4", "E5", "unclassified"]).default("unclassified"),
  levelProvisional: z.boolean().default(true), strength: z.enum(["normal", "strong"]).default("normal"), studentInterpretation: z.string().max(5000).optional(),
});

export function stage2Routes(r: Router) {
  // ---------------------------------------------------------------- prerequisites (stage 2 without stage 1, spec:ch8.1)
  r.get("/teams/:teamId/stage2/prereq", h(async (req) => {
    const teamId = String(req.params.teamId);
    const team = await loadTeam(req.ctx, teamId, "read");
    const s = req.ctx.deps.store;
    const [hyps, runs] = await Promise.all([s.list<Hypothesis>(`teams/${teamId}/hypotheses`), s.list<Stage1Run>(`teams/${teamId}/stage1Runs`)]);
    const { blocks } = await getCurrentBlocks(req.ctx, team);
    const checks = [
      { key: "bmc", ko: "BMC 버전 저장", ok: Boolean(team.currentBmcVersionId), link: "bmc" },
      { key: "cs", ko: "고객 세그먼트 (BMC)", ok: blocks.customerSegments.length > 0, link: "bmc" },
      { key: "vp", ko: "가치제안 (BMC) — CS–VP", ok: blocks.valuePropositions.length > 0, link: "bmc" },
      { key: "hyp", ko: "핵심 검증 가설 1개 이상", ok: hyps.some((x) => x.isCritical), link: "s2/worksheets/A" },
      { key: "fals", ko: "반증 조건이 있는 가설", ok: hyps.some((x) => (x.falsificationCondition ?? "").length > 2), link: "s2/worksheets/A" },
      { key: "biz", ko: "사업 유형 (B2C·B2B·B2G)", ok: Boolean(team.businessType), link: "team" },
    ];
    return { checks, ready: checks.every((c) => c.ok), stage1Completed: runs.some((x) => x.status === "completed") };
  }));

  /** Stage 1 → Stage 2 carry-over, only items the student approved (spec:ch8.1 선택 3). AI scores are never converted to evidence. */
  r.post("/teams/:teamId/stage2/import", h(async (req) => {
    const teamId = String(req.params.teamId);
    const team = await loadTeam(req.ctx, teamId, "write");
    const b = parse(z.object({ runId: z.string(), items: z.array(z.enum(["bmc", "segments", "market", "vp", "risks", "counter", "experts", "interviews", "evidence", "tasks"])).min(1), approved: z.literal(true) }), req.body);
    const run = await req.ctx.deps.store.get<Stage1Run>(`teams/${teamId}/stage1Runs/${b.runId}`);
    if (!run || run.status !== "completed") throw new HttpError(400, "완료된 1단계 검증 결과만 연계할 수 있습니다.");
    const carry: Record<string, unknown> = { runId: run.id, at: nowIso(req.ctx.deps), by: req.ctx.uid, items: b.items };
    if (b.items.includes("bmc")) carry.bmcVersionId = run.bmcVersionId;
    if (b.items.includes("segments")) carry.segments = team.customerSegments;
    if (b.items.includes("market")) carry.market = { targetMarket: team.targetMarket, targetIndustry: team.targetIndustry, market: run.experts?.market?.reviewResult, industry: run.experts?.industry?.reviewResult };
    if (b.items.includes("experts")) carry.expertSummaries = Object.values(run.experts ?? {}).map((e) => ({ role: e!.role, summary: e!.reviewResult, label: "AI 사전검토 (증거 아님)" }));
    if (b.items.includes("counter")) carry.counterCandidates = run.experts?.falsification?.falsifiability ?? [];
    if (b.items.includes("tasks")) carry.tasks = run.stage2Recommendations ?? [];
    let created = 0;
    if (b.items.includes("risks")) {
      const hyps = await req.ctx.deps.store.list<Hypothesis>(`teams/${teamId}/hypotheses`);
      for (const rh of run.riskHypotheses ?? []) {
        const ex = hyps.find((x) => x.statement === rh.statement);
        if (ex) await req.ctx.deps.store.update(`teams/${teamId}/hypotheses/${ex.id}`, { stage: 2, isCritical: true });
        else { await req.ctx.deps.store.add(`teams/${teamId}/hypotheses`, { statement: rh.statement, block: rh.block ?? null, isCritical: true, impact: rh.impact, uncertainty: rh.uncertainty, status: "untested", origin: "stage1_import", stage: 2, bmcVersionId: run.bmcVersionId, createdAt: nowIso(req.ctx.deps), createdBy: req.ctx.uid }); created++; }
      }
    }
    await req.ctx.deps.store.set(`teams/${teamId}/meta/stage2Import`, carry);
    await req.ctx.deps.store.update(`teams/${teamId}`, { stage2Status: "input", stageMode: "both" });
    await audit(req.ctx, "stage2.import", `teams/${teamId}/meta/stage2Import`, { teamId, after: { items: b.items } });
    return { ok: true, carry, createdHypotheses: created, notice: "AI 평가점수와 AI 모의 인터뷰는 실제 증거로 전환되지 않습니다." };
  }));
  r.get("/teams/:teamId/stage2/import", h(async (req) => { await loadTeam(req.ctx, String(req.params.teamId), "read"); return (await req.ctx.deps.store.get(`teams/${req.params.teamId}/meta/stage2Import`)) ?? null; }));

  // ---------------------------------------------------------------- experiments (MTC / IUP Snippet, spec:ch10.5)
  teamCrud(r, "experiments", {
    create: ExperimentInput, update: ExperimentInput.partial(), codePrefix: "EXP",
    beforeCreate: async (ctx, teamId, d) => {
      const t = await ctx.deps.store.get<Team>(`teams/${teamId}`);
      if (d.kind === "IUP_SNIPPET" && d.demoMinutes && d.demoMinutes > 3) d.warnings = ["시연은 기본 3분 이내(원격 1분 구간)가 원칙입니다 [강의자료 p.13]."];
      const { criteriaChangeReason, ...rest } = d;
      return { ...rest, bmcVersionId: d.bmcVersionId ?? t?.currentBmcVersionId ?? null, criteriaLocked: false, criteriaHistory: [] };
    },
    beforeUpdate: async (ctx, _teamId, d, cur: Experiment) => {
      const changing = (d.successCriteria !== undefined && d.successCriteria !== cur.successCriteria) || (d.falsificationCriteria !== undefined && d.falsificationCriteria !== cur.falsificationCriteria);
      if (cur.criteriaLocked && changing) {
        if (!d.criteriaChangeReason || d.criteriaChangeReason.trim().length < 5) throw new HttpError(400, "실험 시작 후 판단기준을 변경하려면 변경 사유를 입력해야 합니다 (변경 이력이 기록됩니다).", "criteria_reason_required");
        d.criteriaHistory = [...(cur.criteriaHistory ?? []), { at: nowIso(ctx.deps), by: ctx.uid, reason: d.criteriaChangeReason, before: { successCriteria: cur.successCriteria, falsificationCriteria: cur.falsificationCriteria } }];
      }
      if (d.status && d.status !== "design" && !cur.criteriaLocked) {
        if (!(d.successCriteria ?? cur.successCriteria) || !(d.falsificationCriteria ?? cur.falsificationCriteria)) throw new HttpError(400, "실험 시작 전에 성공 판단기준과 반증 조건을 확정해야 합니다.", "criteria_required");
        d.criteriaLocked = true; d.criteriaLockedAt = nowIso(ctx.deps);
      }
      delete d.criteriaChangeReason;
      return d;
    },
  });
  r.post("/teams/:teamId/experiments/:id/lock", h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, "write");
    const e = await req.ctx.deps.store.get<Experiment>(`teams/${teamId}/experiments/${req.params.id}`);
    if (!e) throw new HttpError(404, "실험을 찾을 수 없습니다.");
    if (!e.successCriteria || !e.falsificationCriteria) throw new HttpError(400, "성공 판단기준과 반증 조건을 먼저 입력하세요.", "criteria_required");
    await req.ctx.deps.store.update(`teams/${teamId}/experiments/${e.id}`, { criteriaLocked: true, criteriaLockedAt: nowIso(req.ctx.deps) });
    return { ok: true };
  }));

  // ---------------------------------------------------------------- real interviews (Worksheet D) — stored separately from mock (spec:ch30)
  teamCrud(r, "realInterviews", {
    create: InterviewInput, update: InterviewInput.partial(),
    beforeCreate: async (_ctx, _t, d) => {
      const warn: string[] = [];
      if (d.demoShown && d.problemMinutes != null && d.demoMinutes != null && d.problemMinutes < d.demoMinutes) warn.push("시연 전 문제·기존 행동 확인에 전체 인터뷰 시간의 최소 절반을 사용하도록 권장합니다 [강의자료 p.12].");
      if (!d.pastBehaviors.length) warn.push("과거 행동 진술이 기록되지 않았습니다. 고객이 최근에 실제로 한 일을 받아 적으십시오.");
      if (d.demoShown && Object.values(d.observations).filter((v) => String(v).trim()).length < 4) warn.push("시연 시 관찰 6항 중 4항 이상 기록을 권장합니다.");
      return { ...d, isMock: false, warnings: warn };
    },
  });

  // ---------------------------------------------------------------- evidence (spec:ch17)
  teamCrud(r, "evidence", {
    create: EvidenceInput, update: EvidenceInput.partial(), codePrefix: "EV",
    beforeCreate: async (ctx, teamId, d) => {
      await validateEvidence(ctx, teamId, d);
      const { aiInterviewId, sourceType, ...rest } = d;
      return { ...rest, isReal: true };
    },
    beforeUpdate: async (ctx, teamId, d, cur) => {
      const merged = { ...cur, ...d };
      await validateEvidence(ctx, teamId, merged);
      delete d.isReal; delete d.aiInterviewId; delete d.sourceType;
      return d;
    },
  });
  r.post("/teams/:teamId/evidence/:id/instructor-comment", h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, "instruct");
    const { comment, level } = parse(z.object({ comment: z.string().max(3000), level: z.enum(["E0", "E1", "E2", "E3", "E4", "E5", "unclassified"]).optional() }), req.body);
    await req.ctx.deps.store.update(`teams/${teamId}/evidence/${req.params.id}`, { instructorComment: comment, ...(level ? { level, levelProvisional: false, levelConfirmedBy: req.ctx.uid } : {}) });
    return { ok: true };
  }));

  // ---------------------------------------------------------------- stakeholders (spec:ch12.4)
  teamCrud(r, "stakeholders", {
    create: z.object({ segment: z.string().max(200).optional(), market: z.enum(["B2C", "B2B", "B2G"]), role: z.string().min(1).max(100), title: z.string().max(200).optional(), problemExperience: z.string().max(2000).optional(),
      expectedValue: z.string().max(2000).optional(), purchaseInfluence: z.number().min(0).max(5).optional(), budgetAuthority: z.boolean().optional(), approvalAuthority: z.boolean().optional(), vetoAuthority: z.boolean().optional(), priority: z.number().min(0).max(5).optional(), note: z.string().max(2000).optional() }),
  });
  r.get("/teams/:teamId/stakeholder-map", h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, "read");
    const [sh, iv, ev] = await Promise.all(["stakeholders", "realInterviews", "evidence"].map((c) => req.ctx.deps.store.list(`teams/${teamId}/${c}`)));
    return sh.map((s) => {
      const ints = iv.filter((i) => i.role === s.role || i.role === s.title);
      const evs = ev.filter((e) => e.customerRole === s.role || e.customerRole === s.title);
      return { ...s, interviewed: ints.length, evidenceCount: evs.length, maxLevel: evs.map((e) => e.level).filter((l) => l !== "unclassified").sort().at(-1) ?? "-", unvalidated: ints.length === 0 };
    });
  }));

  // ---------------------------------------------------------------- 4 Fit deep validation (spec:ch11)
  teamCrud(r, "stage2Fits", {
    create: z.object({ fit: z.enum(["CPF", "CGF", "PSF", "GSF"]), hypothesisIds: z.array(z.string()).default([]), reviews: z.record(z.string(), z.string().max(5000)).default({}), supportIds: z.array(z.string()).default([]), refuteIds: z.array(z.string()).default([]),
      status: z.string().max(100).default("검증 중"), missing: z.string().max(3000).default(""), nextExperiment: z.string().max(3000).default(""), judgement: z.string().max(3000).default("") }),
    beforeCreate: async (ctx, teamId, d) => { await assertEvidenceIdsExist(ctx, teamId, [...d.supportIds, ...d.refuteIds]); return d; },
    beforeUpdate: async (ctx, teamId, d) => { await assertEvidenceIdsExist(ctx, teamId, [...(d.supportIds ?? []), ...(d.refuteIds ?? [])]); return d; },
  });
  r.post("/teams/:teamId/stage2Fits/:id/prereview", h(async (req) => {
    const teamId = String(req.params.teamId);
    const team = await loadTeam(req.ctx, teamId, "write");
    const f = await req.ctx.deps.store.get(`teams/${teamId}/stage2Fits/${req.params.id}`);
    if (!f) throw new HttpError(404, "Fit 기록을 찾을 수 없습니다.");
    const level = await assertPolicy(req.ctx, "expert_review", 2);
    const p = await getPrompt(req.ctx.deps, "fit2_prereview");
    const { blocks } = await getCurrentBlocks(req.ctx, team);
    const meta = FIT_TYPES.find((x) => x.key === f.fit)!;
    const res = await runAI(req.ctx, { schema: "fit2Prereview", purpose: "stage2.fit.prereview", teamId, stage: "stage2",
      system: s2sys(fill(p.text, { fit: meta.ko }), level), messages: [{ role: "user", content: `${asData("team", redactPII(teamProfileText(team)))}\n${asData("bmc", redactPII(blocksToText(blocks)))}\n필수 검토: ${meta.stage2Reviews.join(", ")}` }] });
    const text = `[AI 사전검토 — 증거 아님] ${res.data.review}\n위험: ${res.data.risks.join("; ")}\n질문: ${res.data.questions.join("; ")}\n실험: ${res.data.experiments.join("; ")}`;
    await req.ctx.deps.store.update(`teams/${teamId}/stage2Fits/${f.id}`, { aiPreReview: text });
    return { aiPreReview: text };
  }));

  // ---------------------------------------------------------------- P1: hypothesis drafts (yellow)
  r.post("/teams/:teamId/stage2/p1", h(async (req) => {
    const teamId = String(req.params.teamId);
    const team = await loadTeam(req.ctx, teamId, "write");
    const level = await assertPolicy(req.ctx, "p1_hypothesis_draft", 2);
    const p = await getPrompt(req.ctx.deps, "p1");
    const { blocks } = await getCurrentBlocks(req.ctx, team);
    const [mvps, exps] = await Promise.all([req.ctx.deps.store.list(`teams/${teamId}/mvps`), req.ctx.deps.store.list(`teams/${teamId}/experiments`)]);
    const kb = await searchKB(req.ctx.deps, "PSF 핵심 가설 설정표 가설 공식 반증 조건 행동 단어", 3);
    const res = await runAI(req.ctx, { schema: "p1", purpose: "stage2.p1", teamId, stage: "stage2", roleKey: "p1",
      system: s2sys(p.text, level),
      messages: [{ role: "user", content: `${asData("team", redactPII(teamProfileText(team)))}\n${asData("bmc", redactPII(blocksToText(blocks)))}\n${asData("mvp_snippets", redactPII(JSON.stringify([...mvps.map((m) => ({ name: m.name, hypothesis: m.hypothesis })), ...exps.filter((e) => e.kind === "IUP_SNIPPET").map((e) => ({ snippet: e.snippetType, stimulus: e.stimulus }))])))}\n${renderKB(kb)}` }] });
    return { hypotheses: res.data.hypotheses.map((x) => ({ ...x, statement: x.statement.startsWith("[AI 가설]") ? x.statement : `[AI 가설] ${x.statement}` })), provider: res.provider, model: res.model, label: "[AI 가설] — 교육생이 검토·수정 후 등록" };
  }));

  // ---------------------------------------------------------------- P2: question check (yellow). AI never writes pre-demo questions (red).
  r.post("/teams/:teamId/stage2/p2", h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, "write");
    const b = parse(z.object({ questions: z.array(z.string().min(2).max(500)).min(1).max(40), kind: z.enum(["pre", "post"]).default("pre") }), req.body);
    const local = b.questions.map((q) => ({ question: q, flags: BAD_QUESTION_PATTERNS.filter((p) => new RegExp(p.pattern, "i").test(q)).map((p) => p.ko) }));
    const level = await assertPolicy(req.ctx, "p2_question_check", 2);
    const p = await getPrompt(req.ctx.deps, "p2");
    const kb = await searchKB(req.ctx.deps, "좋은 질문 나쁜 질문 TeX-Corps 질문 원칙", 2);
    const res = await runAI(req.ctx, { schema: "p2", purpose: "stage2.p2", teamId, stage: "stage2", roleKey: "p2",
      system: s2sys(p.text, level), messages: [{ role: "user", content: `${asData("student_questions", b.questions.map((q, i) => `Q${i + 1}: ${q}`).join("\n"))}\n${renderKB(kb)}\n질문 종류: ${b.kind === "pre" ? "제시 전 문제 질문(대신 작성 금지)" : "제시 후 확인 질문(초안 허용)"}` }] });
    // red control: drop any AI-written replacement questions for pre-demo questions
    const checks = res.data.checks.map((c) => ({ ...c, direction: b.kind === "pre" ? c.direction.replace(/["“][^"”]{8,}\?["”]/g, "[질문 문장은 교육생이 직접 작성]") : c.direction }));
    return { local, checks, summary: res.data.summary, postDemoDrafts: b.kind === "post" ? res.data.postDemoDrafts ?? [] : [], notice: b.kind === "pre" ? "제시 전 문제 질문은 교육생이 직접 작성합니다(적색). AI는 고칠 곳만 짚습니다." : "시연 후 확인 질문 초안은 AI 지원이 허용됩니다(황색)." };
  }));
  /** Explicit red-zone endpoint: asking AI to write pre-demo questions is refused (spec:ch35 시나리오7). */
  r.post("/teams/:teamId/stage2/ai-write-pre-questions", h(async (req) => {
    await loadTeam(req.ctx, String(req.params.teamId), "write");
    await assertPolicy(req.ctx, "draft_pre_demo_questions", 2);
    throw new HttpError(403, "정책상 허용되지 않는 요청입니다.");
  }));

  // ---------------------------------------------------------------- P4: real interview analysis (yellow) — only registered real records
  r.post("/teams/:teamId/stage2/p4", h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, "write");
    const b = parse(z.object({ interviewIds: z.array(z.string()).min(1).max(30), hypothesisId: z.string().optional() }), req.body);
    const level = await assertPolicy(req.ctx, "p4_interview_analysis", 2);
    const interviews = [];
    for (const id of b.interviewIds) {
      const iv = await req.ctx.deps.store.get(`teams/${teamId}/realInterviews/${id}`);
      if (!iv) throw new HttpError(400, `실제 인터뷰 기록(${id})이 없습니다. AI 모의 인터뷰는 P4 분석 대상이 아닙니다.`, "real_only");
      interviews.push(iv);
    }
    const ev = await req.ctx.deps.store.list<Evidence>(`teams/${teamId}/evidence`);
    const related = ev.filter((e) => b.interviewIds.includes(e.interviewId ?? "") || (b.hypothesisId && e.hypothesisId === b.hypothesisId));
    const hyp = b.hypothesisId ? await req.ctx.deps.store.get(`teams/${teamId}/hypotheses/${b.hypothesisId}`) : null;
    const p = await getPrompt(req.ctx.deps, "p4");
    const res = await runAI(req.ctx, { schema: "p4", purpose: "stage2.p4", teamId, stage: "stage2", roleKey: "p4",
      system: s2sys(p.text, level),
      messages: [{ role: "user", content: `${hyp ? asData("hypothesis", hyp.statement) : ""}\n${asData("real_interviews", redactPII(JSON.stringify(interviews.map((i) => ({ interviewId: i.id, role: i.role, orgType: i.orgType, date: i.date, quotes: i.quotes, observedBehaviors: i.observedBehaviors, pastBehaviors: i.pastBehaviors, observations: i.observations, followups: i.followups })))))}\n${asData("registered_evidence", JSON.stringify(related.map((e) => ({ id: e.id, direction: e.direction, level: e.level, quote: e.quote, observed: e.observedBehavior }))))}\nEVIDENCE_IDS: ${related.map((e) => e.id).join(", ")}` }] });
    const ids = [...res.data.supportingEvidenceIds, ...res.data.contradictingEvidenceIds, ...res.data.evidenceLevelSuggestions.map((s) => s.evidenceId)];
    await assertEvidenceIds(req.ctx, teamId, ids);
    // quotes must exist verbatim in the records (no fabricated customer statements)
    const allText = interviews.map((i) => [...(i.quotes ?? []), ...(i.pastBehaviors ?? []), ...(i.observedBehaviors ?? [])].join("\n")).join("\n");
    const quotes = res.data.quotes.map((q) => ({ ...q, verified: allText.includes(q.text.replace(/^["“]|["”]$/g, "").slice(0, 30)) }));
    const analysis = { ...stripForbidden(res.data), quotes, interviewIds: b.interviewIds, hypothesisId: b.hypothesisId ?? null, provider: res.provider, model: res.model, label: "AI 해석 (제안)", createdAt: nowIso(req.ctx.deps) };
    const id = await req.ctx.deps.store.add(`teams/${teamId}/analyses`, { ...analysis, kind: "p4" });
    for (const s of res.data.evidenceLevelSuggestions) await req.ctx.deps.store.update(`teams/${teamId}/evidence/${s.evidenceId}`, { aiLevelSuggestion: s.level, aiInterpretation: s.reason });
    return { id, ...analysis, unverifiedQuotes: quotes.filter((q) => !q.verified).length };
  }));

  // ---------------------------------------------------------------- decisions: P5 + PSF 5 + human confirmation (spec:ch18)
  const DecisionInput = z.object({
    hypothesisId: z.string().optional(), experimentId: z.string().optional(),
    psf: z.record(z.string(), z.object({ status: z.enum(["met", "not_met", "unclear"]), supportIds: z.array(z.string()).default([]), refuteIds: z.array(z.string()).default([]), note: z.string().max(2000).optional() })).optional(),
    decision: z.enum(["proceed", "revise", "pivot", "insufficient"]).nullable().optional(), rationale: z.string().max(5000).default(""),
    supportIds: z.array(z.string()).default([]), refuteIds: z.array(z.string()).default([]),
    successCriteriaMet: z.enum(["yes", "no", "partial", "unknown"]).default("unknown"), falsificationMet: z.enum(["yes", "no", "unknown"]).default("unknown"),
    unresolved: z.array(z.string()).default([]), nextExperiment: z.string().max(3000).default(""), revisedHypotheses: z.string().max(3000).optional(), bmcChanges: z.string().max(3000).optional(),
  });
  teamCrud(r, "decisions", {
    create: DecisionInput, update: DecisionInput.partial(),
    beforeCreate: (_ctx, _t, d) => ({ ...d, psf: d.psf ?? Object.fromEntries(PSF_FIVE.map((p) => [p.key, { status: "unclear", supportIds: [], refuteIds: [] }])), aiSuggestion: null, studentApproval: { approved: false }, instructorReview: { status: "pending" }, status: "draft" }),
    beforeUpdate: (_ctx, _t, d, cur) => {
      if (cur.status === "final") throw new HttpError(400, "확정된 판단은 수정할 수 없습니다. 새 판단을 작성하세요(재검증).");
      return { ...d, status: "draft", studentApproval: { approved: false } };
    },
  });
  r.post("/teams/:teamId/decisions/:id/p5", h(async (req) => {
    const teamId = String(req.params.teamId);
    const team = await loadTeam(req.ctx, teamId, "write");
    const path = `teams/${teamId}/decisions/${req.params.id}`;
    const d = await req.ctx.deps.store.get<Stage2DecisionRecord>(path);
    if (!d) throw new HttpError(404, "판단 기록을 찾을 수 없습니다.");
    const level = await assertPolicy(req.ctx, "p5_psf_decision", 2);
    const ev = (await req.ctx.deps.store.list<Evidence>(`teams/${teamId}/evidence`)).filter((e) => e.isReal && (!d.hypothesisId || e.hypothesisId === d.hypothesisId || !e.hypothesisId));
    const hyp = d.hypothesisId ? await req.ctx.deps.store.get(`teams/${teamId}/hypotheses/${d.hypothesisId}`) : null;
    const exp = d.experimentId ? await req.ctx.deps.store.get(`teams/${teamId}/experiments/${d.experimentId}`) : null;
    const p = await getPrompt(req.ctx.deps, "p5");
    const kb = await searchKB(req.ctx.deps, "PSF 판정 5항 Proceed Revise Pivot Insufficient Evidence 증거 강도", 3);
    const res = await runAI(req.ctx, { schema: "p5", purpose: "stage2.p5", teamId, stage: "stage2", roleKey: "p5",
      system: s2sys(p.text, level),
      messages: [{ role: "user", content: `${asData("team", redactPII(teamProfileText(team)))}\n${hyp ? asData("hypothesis", JSON.stringify({ statement: hyp.statement, success: hyp.successCriteria, falsification: hyp.falsificationCondition })) : ""}\n${exp ? asData("experiment_criteria", JSON.stringify({ success: exp.successCriteria, falsification: exp.falsificationCriteria, locked: exp.criteriaLocked, result: exp.actualResult })) : ""}\n${asData("real_evidence", redactPII(JSON.stringify(ev.map((e) => ({ id: e.id, direction: e.direction, level: e.level, type: e.type, role: e.customerRole, quote: e.quote, behavior: e.observedBehavior, past: e.pastBehavior })))))}\n${renderKB(kb)}\nEVIDENCE_IDS: ${ev.map((e) => e.id).join(", ")}` }] });
    await assertEvidenceIds(req.ctx, teamId, [...res.data.supportingEvidenceIds, ...res.data.contradictingEvidenceIds]);
    const data = stripForbidden(res.data);
    const aiSuggestion = { decision: data.decisionSuggestion, rationale: data.decisionRationale, provider: res.provider, model: res.model, at: nowIso(req.ctx.deps), raw: data };
    // AI result is stored as a suggestion only; it never sets decision/status (spec:ch31)
    await req.ctx.deps.store.update(path, { aiSuggestion });
    return { aiSuggestion, label: "[AI 판단안] 교육생·인스트럭터 검토 후 확정" };
  }));
  r.post("/teams/:teamId/decisions/:id/confirm", h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, "write");
    const path = `teams/${teamId}/decisions/${req.params.id}`;
    const d = await req.ctx.deps.store.get<Stage2DecisionRecord>(path);
    if (!d) throw new HttpError(404, "판단 기록을 찾을 수 없습니다.");
    const { errors, warnings } = await checkDecision(req.ctx, teamId, d);
    if (errors.length) throw new HttpError(400, errors.join(" "), "decision_rejected", { errors, warnings });
    const settings = await getSettings(req.ctx.deps);
    const needsInstructor = settings.proceedRequiresInstructor;
    const status = needsInstructor ? "student_confirmed" : "final";
    await req.ctx.deps.store.update(path, { studentApproval: { approved: true, by: req.ctx.uid, at: nowIso(req.ctx.deps) }, status, warnings });
    await req.ctx.deps.store.update(`teams/${teamId}`, { stage2Status: needsInstructor ? "mentor_review" : "writing" });
    await audit(req.ctx, "decision.confirm", path, { teamId, after: { decision: d.decision, warnings } });
    return { ok: true, status, warnings };
  }));
  r.post("/teams/:teamId/decisions/:id/review", h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, "instruct");
    const path = `teams/${teamId}/decisions/${req.params.id}`;
    const d = await req.ctx.deps.store.get<Stage2DecisionRecord>(path);
    if (!d) throw new HttpError(404, "판단 기록을 찾을 수 없습니다.");
    const b = parse(z.object({ status: z.enum(["approved", "rejected", "revision"]), comment: z.string().max(3000).default("") }), req.body);
    if (b.status === "approved") {
      if (!d.studentApproval?.approved) throw new HttpError(400, "교육생 확정 전에는 승인할 수 없습니다.");
      const { errors } = await checkDecision(req.ctx, teamId, d);
      if (errors.length) throw new HttpError(400, errors.join(" "), "decision_rejected");
    }
    await req.ctx.deps.store.update(path, { instructorReview: { status: b.status, by: req.ctx.uid, at: nowIso(req.ctx.deps), comment: b.comment }, status: b.status === "approved" ? "final" : "draft" });
    if (b.status === "approved" && d.hypothesisId && d.decision) {
      const map: Record<string, string> = { proceed: "supported", pivot: "refuted", revise: "revised", insufficient: "unresolved" };
      await req.ctx.deps.store.update(`teams/${teamId}/hypotheses/${d.hypothesisId}`, { status: map[d.decision] });
    }
    await req.ctx.deps.store.update(`teams/${teamId}`, { stage2Status: b.status === "approved" ? "writing" : "needs_more" });
    await audit(req.ctx, "decision.review", path, { teamId, after: b });
    return { ok: true };
  }));
  r.get("/teams/:teamId/decisions/:id/check", h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, "read");
    const d = await req.ctx.deps.store.get<Stage2DecisionRecord>(`teams/${teamId}/decisions/${req.params.id}`);
    if (!d) throw new HttpError(404, "판단 기록을 찾을 수 없습니다.");
    return checkDecision(req.ctx, teamId, d);
  }));

  // ---------------------------------------------------------------- worksheets A~H (+ version history, spec:ch19)
  r.get("/teams/:teamId/worksheets", h(async (req) => { await loadTeam(req.ctx, String(req.params.teamId), "read"); return req.ctx.deps.store.list(`teams/${req.params.teamId}/worksheets`); }));
  r.get("/teams/:teamId/worksheets/:key", h(async (req) => {
    await loadTeam(req.ctx, String(req.params.teamId), "read");
    const key = String(req.params.key);
    return (await req.ctx.deps.store.get(`teams/${req.params.teamId}/worksheets/${key}`)) ?? { id: key, rows: [{}], version: 0 };
  }));
  r.put("/teams/:teamId/worksheets/:key", h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, "write");
    const key = String(req.params.key);
    if (!WORKSHEETS.some((w) => w.key === key) && !["card", "plan"].includes(key)) throw new HttpError(404, "알 수 없는 워크시트입니다.");
    const b = parse(z.object({ rows: z.array(z.record(z.string(), z.any())).max(50), snapshot: z.boolean().default(false), note: z.string().max(500).optional() }), req.body);
    const path = `teams/${teamId}/worksheets/${key}`;
    const cur = await req.ctx.deps.store.get(path);
    const version = (cur?.version ?? 0) + (b.snapshot ? 1 : 0);
    if (b.snapshot && cur) await req.ctx.deps.store.add(`${path}/versions`, { rows: cur.rows, version: cur.version ?? 0, at: nowIso(req.ctx.deps), by: req.ctx.uid, note: b.note ?? "" });
    const warnings: string[] = [];
    if (key === "C") {
      const pre = (b.rows[0]?.preDemoQuestions ?? []) as string[];
      if (pre.filter((q) => String(q).trim()).length < 5) warnings.push("제시 전 질문은 교육생이 직접 작성한 5개 이상이 기본 실습 기준입니다.");
      const flagged = pre.filter((q) => BAD_QUESTION_PATTERNS.some((p) => new RegExp(p.pattern, "i").test(String(q))));
      if (flagged.length) warnings.push(`유도·미래형 등 점검이 필요한 질문 ${flagged.length}개`);
    }
    if (key === "A" && b.rows.some((r) => r.hypothesis && !String(r.falsification ?? "").trim())) warnings.push("반증 조건이 없으면 가설이 아닙니다 [강의자료 p.20].");
    await req.ctx.deps.store.set(path, { rows: b.rows, version, updatedAt: nowIso(req.ctx.deps), updatedBy: req.ctx.uid, warnings });
    return { ok: true, version, warnings, savedAt: nowIso(req.ctx.deps) };
  }));
  r.get("/teams/:teamId/worksheets/:key/versions", h(async (req) => { await loadTeam(req.ctx, String(req.params.teamId), "read"); return req.ctx.deps.store.list(`teams/${req.params.teamId}/worksheets/${req.params.key}/versions`, { orderBy: "at" }); }));

  // ---------------------------------------------------------------- Office Hours, Lessons Learned, roadmap (spec:ch21-22)
  teamCrud(r, "officeHours", {
    create: z.object({ initialHypothesis: z.string().max(3000).default(""), recentActivities: z.string().max(3000).default(""), interviews: z.string().max(3000).default(""), supportEvidence: z.array(z.string()).default([]), refuteEvidence: z.array(z.string()).default([]),
      currentDecision: z.string().max(1000).default(""), changedBmc: z.string().max(3000).default(""), changedMvp: z.string().max(3000).default(""), missingValidation: z.string().max(3000).default(""), nextExperiments: z.string().max(3000).default(""), session: z.string().max(100).default("") }),
    beforeCreate: async (ctx, teamId, d) => { await assertEvidenceIdsExist(ctx, teamId, [...d.supportEvidence, ...d.refuteEvidence]); return { ...d, status: "submitted" }; },
  });
  r.post("/teams/:teamId/officeHours/:id/review", h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, "instruct");
    const b = parse(z.object({ status: z.enum(["approved", "rejected", "revision_requested", "additional_validation"]), comment: z.string().max(5000).default("") }), req.body);
    await req.ctx.deps.store.update(`teams/${teamId}/officeHours/${req.params.id}`, { status: b.status, instructorComment: b.comment, reviewedBy: req.ctx.uid, reviewedAt: nowIso(req.ctx.deps) });
    if (b.status === "additional_validation") await req.ctx.deps.store.add(`teams/${teamId}/tasks`, { title: "추가 검증 과제 (Office Hours)", detail: b.comment, status: "open", createdAt: nowIso(req.ctx.deps), createdBy: req.ctx.uid });
    return { ok: true };
  }));
  teamCrud(r, "lessons", {
    create: z.object({ answers: z.array(z.string().max(5000)).length(7), hypothesisIds: z.array(z.string()).default([]), evidenceIds: z.array(z.string()).default([]), bmcVersionId: z.string().optional(), context: z.enum(["OH", "MP", "FP", "general"]).default("general") }),
    beforeCreate: async (ctx, teamId, d) => {
      await assertEvidenceIdsExist(ctx, teamId, d.evidenceIds);
      const t = await ctx.deps.store.get(`teams/${teamId}`);
      return { ...d, bmcVersionId: d.bmcVersionId ?? t?.currentBmcVersionId ?? null, confirmedByStudent: true };
    },
  });
  teamCrud(r, "roadmaps", {
    create: z.object({ market: z.enum(["B2C", "B2B", "B2G"]), targetCustomer: z.string().max(1000).default(""), psfEvidence: z.string().max(2000).default(""), week2: z.array(z.string()).default([]), week4: z.array(z.string()).default([]), week8: z.array(z.string()).default([]),
      metrics: z.string().max(2000).default(""), criteria: z.string().max(2000).default(""), owner: z.string().max(200).default(""), psfSufficient: z.boolean().default(false) }),
  });
  r.get("/roadmap-defaults/:market", h(async (req) => {
    const m = parse(z.enum(["B2C", "B2B", "B2G"]), req.params.market);
    return { ...ROADMAP_DEFAULTS[m], note: "교육용 기본 예시이며 창업팀 상황 및 기관별 지침에 맞추어 수정합니다. PSF가 충분하지 않으면 PMF/POF 실험 이전에 추가 PSF 검증을 수행하세요." };
  }));
}

async function assertEvidenceIdsExist(ctx: any, teamId: string, ids: string[]) {
  if (!ids?.length) return;
  const all = new Set((await ctx.deps.store.list(`teams/${teamId}/evidence`)).map((e: any) => e.id));
  const bad = ids.filter((i) => !all.has(i));
  if (bad.length) throw new HttpError(400, `존재하지 않는 증거를 참조했습니다: ${bad.join(", ")}`, "invalid_reference");
}
