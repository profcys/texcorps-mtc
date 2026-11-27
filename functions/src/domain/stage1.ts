import { runAI } from "../ai/run.js";
import { COMMON_SYSTEM } from "../prompts/defaults.js";
import { Ctx, fill, getPrompt, getRubric, nowIso } from "../context.js";
import { renderKB, searchKB } from "../rag/index.js";
import { EXPERT_ROLES, ExpertRole, FIT_KEYS, FIT_TYPES, FitType, ProviderKey } from "../shared/constants.js";
import type { BMCBlocks, Evidence, ExpertReview, Hypothesis, Stage1Fit, Stage1Run, Team } from "../shared/types.js";
import { blocksToText, teamProfileText } from "./bmc.js";
import { asData, redactPII } from "./privacy.js";

type Model = { provider: ProviderKey; model: string };

export function stage1Context(team: Team, blocks: BMCBlocks, extra = ""): string {
  return [
    asData("team_profile", redactPII(teamProfileText(team))),
    asData("bmc", redactPII(blocksToText(blocks))),
    extra ? asData("additional", redactPII(extra)) : "",
  ].filter(Boolean).join("\n\n");
}

async function system(ctx: Ctx, keys: string[], vars: Record<string, string> = {}) {
  const parts: string[] = [COMMON_SYSTEM, "현재 단계: MTC 1단계 (AI 기반 기본검증 — 비교적 자유로운 AI 활용 허용, 모든 결과는 AI 사전검토로 표시됨)."];
  const versions: string[] = [];
  for (const k of keys) { const p = await getPrompt(ctx.deps, k); parts.push(fill(p.text, vars)); versions.push(p.version); }
  return { text: parts.join("\n\n"), version: versions.join("+") };
}

export async function runExpert(ctx: Ctx, team: Team & { id: string }, blocks: BMCBlocks, role: Exclude<ExpertRole, "mentor">, override?: Model): Promise<ExpertReview> {
  const meta = EXPERT_ROLES.find((r) => r.key === role)!;
  const sys = await system(ctx, [`expert_${role}`, "expert_output"], { focus: meta.focus.join(", ") });
  const kb = await searchKB(ctx.deps, `${meta.ko} ${meta.focus.slice(0, 4).join(" ")} ${team.targetMarket ?? ""} 고객 문제 가설 반증`, 4);
  const r = await runAI(ctx, {
    schema: "expertReview", purpose: `stage1.expert.${role}`, teamId: team.id, roleKey: role, stage: "stage1", override,
    system: sys.text,
    messages: [{ role: "user", content: `${stage1Context(team, blocks)}\n\n${renderKB(kb)}\n\n위 창업팀의 BMC 전체를 ${meta.ko} 관점에서 검토하라.` }],
  });
  return {
    role, provider: r.provider, model: r.model, promptVersion: sys.version, ...r.data,
    references: [...new Set([...r.data.references, ...kb.map((h) => h.citation)])],
    extra: { focusFindings: r.data.focusFindings }, createdAt: nowIso(ctx.deps), label: "AI 사전검토",
  };
}

export async function runBlockReview(ctx: Ctx, team: Team & { id: string }, blocks: BMCBlocks, override?: Model) {
  const sys = await system(ctx, ["block_review"]);
  const r = await runAI(ctx, { schema: "blockReviews", purpose: "stage1.blocks", teamId: team.id, roleKey: "blocks", stage: "stage1", override, system: sys.text,
    messages: [{ role: "user", content: `${stage1Context(team, blocks)}\n\nBMC 9개 영역 각각을 검토하라.` }] });
  return r.data.blocks.filter((b) => b.block);
}

/** Item scores come from the AI; Fit scores and the weighted total are computed deterministically here (spec:ch9.6). */
export function computeFitScores(raw: { fit: FitType; notAssessable: boolean; items: { name: string; score: number | null; rationale?: string }[] } & Record<string, any>): Stage1Fit {
  const scored = raw.items.filter((i) => typeof i.score === "number");
  const notAssessable = raw.notAssessable || scored.length === 0;
  const score = notAssessable ? null : Math.round(scored.reduce((a, i) => a + (i.score as number), 0) / scored.length);
  return {
    fit: raw.fit, score, notAssessable, items: raw.items, basis: raw.basis ?? "", criteria: raw.criteria ?? "",
    supportingInfo: raw.supportingInfo ?? [], opposingInfo: raw.opposingInfo ?? [], aiInference: raw.aiInference ?? [],
    missingInfo: raw.missingInfo ?? [], suggestions: raw.suggestions ?? [],
  };
}

export function weightedTotal(fits: Partial<Record<FitType, Stage1Fit>>, weights: Record<string, number>) {
  const sumW = FIT_KEYS.reduce((a, k) => a + (weights[k] ?? 0), 0) || 1;
  const missing = FIT_KEYS.filter((k) => fits[k]?.score == null);
  if (missing.length) {
    // never fabricate: total is "평가불가" when any Fit is not assessable; provide a clearly-labelled partial score
    const avail = FIT_KEYS.filter((k) => fits[k]?.score != null);
    const w = avail.reduce((a, k) => a + (weights[k] ?? 0), 0);
    return { total: null, partial: w ? Math.round(avail.reduce((a, k) => a + (fits[k]!.score as number) * (weights[k] ?? 0), 0) / w) : null, missing };
  }
  return { total: Math.round(FIT_KEYS.reduce((a, k) => a + (fits[k]!.score as number) * (weights[k] ?? 0), 0) / sumW), partial: null, missing: [] as FitType[] };
}

export async function runFits(ctx: Ctx, team: Team & { id: string }, blocks: BMCBlocks, experts: Partial<Record<ExpertRole, ExpertReview>>, override?: Model) {
  const rubric = await getRubric(ctx.deps);
  const items = FIT_TYPES.map((f) => `${f.key} (${f.ko}, 가중치 ${rubric.weights[f.key]}%): ${(rubric.items[f.key] ?? f.stage1Items).join(", ")}`).join("\n");
  const sys = await system(ctx, ["fit_assessment"], { rubricItems: items, rubricVersion: rubric.version });
  const summary = Object.values(experts).map((e) => `${e!.role}: ${e!.reviewResult}\n약점: ${e!.weaknesses.join("; ")}`).join("\n");
  const kb = await searchKB(ctx.deps, "Problem Customer Fit PSF PMF 판정 5항 증거", 3);
  const r = await runAI(ctx, { schema: "fits", purpose: "stage1.fits", teamId: team.id, roleKey: "fits", stage: "stage1", override, system: sys.text,
    messages: [{ role: "user", content: `${stage1Context(team, blocks)}\n\n${asData("expert_reviews", summary)}\n\n${renderKB(kb)}\n\n4대 Fit을 진단하라.` }] });
  const fits: Partial<Record<FitType, Stage1Fit>> = {};
  for (const f of r.data.fits) fits[f.fit] = computeFitScores(f as any);
  for (const k of FIT_KEYS) if (!fits[k]) fits[k] = computeFitScores({ fit: k, notAssessable: true, items: [], missingInfo: ["AI 응답에 해당 Fit 결과 없음"] } as any);
  const tot = weightedTotal(fits, rubric.weights);
  return { fits, weights: rubric.weights as Record<FitType, number>, weightedScore: tot.total, partialScore: tot.partial, rubricVersion: rubric.version, provider: r.provider, model: r.model };
}

export async function runMentor(ctx: Ctx, team: Team & { id: string }, blocks: BMCBlocks, run: Partial<Stage1Run>, override?: Model) {
  const sys = await system(ctx, ["mentor"]);
  const experts = Object.values(run.experts ?? {}).map((e) => `[${e!.role}] ${e!.reviewResult}\n강점: ${e!.strengths.join("; ")}\n약점: ${e!.weaknesses.join("; ")}\n반증: ${e!.falsifiability.join("; ")}`).join("\n\n");
  const fits = Object.values(run.fits ?? {}).map((f) => `${f!.fit}: ${f!.score ?? "평가불가"} — ${f!.basis}`).join("\n");
  const r = await runAI(ctx, { schema: "mentor", purpose: "stage1.mentor", teamId: team.id, roleKey: "mentor", stage: "stage1", override, system: sys.text,
    messages: [{ role: "user", content: `${stage1Context(team, blocks)}\n\n${asData("expert_reviews", experts)}\n\n${asData("fit_assessment", fits)}\n\n종합하라.` }] });
  return { ...r.data, provider: r.provider, model: r.model };
}

/**
 * Deterministic Level 0~5 readiness per hypothesis (spec:ch9.7). Never derived from E0~E5 (no automatic conversion).
 */
export function readinessFor(h: Hypothesis, opts: { aiReviewed: boolean; evidence: Evidence[]; interviewsLinked: number }): { level: number; reason: string } {
  const ev = opts.evidence.filter((e) => e.hypothesisId === h.id && e.isReal);
  if (ev.some((e) => e.strength === "strong")) return { level: 5, reason: "강한 실증 증거로 표시된 실제 증거 존재" };
  if (ev.some((e) => ["observed_behavior", "followup_action", "experiment_result", "data_provided", "payment_contract"].includes(e.type))) return { level: 4, reason: "행동·실험 관련 실제 증거 존재" };
  if (opts.interviewsLinked > 0 || ev.some((e) => ["interview_quote", "past_behavior"].includes(e.type))) return { level: 3, reason: "실제 고객 인터뷰 기록 존재" };
  if (ev.some((e) => e.type === "literature" || e.type === "document")) return { level: 2, reason: "관련 문헌·시장자료 등록" };
  if (opts.aiReviewed) return { level: 1, reason: "AI 사전검토 완료" };
  return { level: 0, reason: "미검증 가설" };
}

/** Multi-AI comparison: common points vs differences across model outputs (spec:ch7.3). */
export function compareReviews(reviews: ExpertReview[]) {
  const norm = (s: string) => new Set(s.replace(/[^\p{L}\p{N}]/gu, "").match(/.{2}/gu) ?? []);
  const sim = (a: string, b: string) => { const A = norm(a), B = norm(b); const inter = [...A].filter((x) => B.has(x)).length; return inter / Math.max(1, Math.min(A.size, B.size)); };
  const pools = reviews.map((r) => [...r.weaknesses, ...r.falsifiability, ...r.strengths]);
  const common: string[] = []; const differences: string[] = [];
  pools.forEach((pool, i) => pool.forEach((p) => {
    const sharedByAll = pools.every((other, j) => j === i || other.some((o) => sim(p, o) >= 0.5));
    if (sharedByAll) { if (i === 0) common.push(p); } else differences.push(`[${reviews[i].provider}/${reviews[i].model}] ${p}`);
  }));
  return { runs: reviews.map((r) => ({ provider: r.provider, model: r.model, summary: r.reviewResult })), common, differences };
}
