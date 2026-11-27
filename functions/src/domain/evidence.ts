import { AIError } from "../ai/types.js";
import { Ctx, HttpError, getPolicy, getSettings } from "../context.js";
import { EVIDENCE_LEVELS, EVIDENCE_TYPES, EXCLUDED_EVIDENCE_SOURCES, evidenceRank } from "../shared/constants.js";
import type { Evidence, Stage2DecisionRecord } from "../shared/types.js";

/**
 * Evidence registration rules (spec:ch17.4, ch35 시나리오7):
 *  - AI mock interviews, AI expert opinions, educational cases, AI inferences and team assumptions are never real evidence.
 *  - Evidence must reference a real interview, an experiment result, or an attachment/document source.
 */
export async function validateEvidence(ctx: Ctx, teamId: string, input: Partial<Evidence> & Record<string, any>) {
  const errors: string[] = [];
  if (input.sourceType && EXCLUDED_EVIDENCE_SOURCES.includes(String(input.sourceType))) errors.push("AI 모의 인터뷰·AI 의견·교육용 가상 사례·AI 추론·미검증 가정은 실제 증거로 등록할 수 없습니다.");
  if (input.aiInterviewId || input.mockInterviewId) errors.push("AI 모의 인터뷰 기록은 실제 증거로 등록할 수 없습니다. 모의 인터뷰는 연습 기록으로만 관리됩니다.");
  if (input.interviewId) {
    const real = await ctx.deps.store.get(`teams/${teamId}/realInterviews/${input.interviewId}`);
    if (!real) {
      const mock = await ctx.deps.store.get(`teams/${teamId}/aiInterviews/${input.interviewId}`);
      errors.push(mock ? "AI 모의 인터뷰 기록은 실제 증거로 등록할 수 없습니다." : "존재하지 않는 인터뷰 기록을 참조했습니다.");
    }
  }
  if (input.experimentId && !(await ctx.deps.store.get(`teams/${teamId}/experiments/${input.experimentId}`))) errors.push("존재하지 않는 실험을 참조했습니다.");
  if (input.hypothesisId && !(await ctx.deps.store.get(`teams/${teamId}/hypotheses/${input.hypothesisId}`))) errors.push("존재하지 않는 가설을 참조했습니다.");
  const hasAnchor = Boolean(input.interviewId || input.experimentId || (input.attachments?.length ?? 0) > 0 || (input.source && String(input.source).trim().length >= 2));
  if (!hasAnchor) errors.push("증거 출처(실제 인터뷰, 실험, 증빙자료 또는 출처 설명)를 입력하세요.");
  if (!EVIDENCE_TYPES.some((t) => t.key === input.type)) errors.push("증거 유형을 선택하세요.");
  if ((input.quote || input.observedBehavior) && input.consent !== true && input.type !== "literature" && input.type !== "document") errors.push("실제 고객 발언·행동 기록에는 동의 여부 확인이 필요합니다(비식별화 후 동의 체크).");
  if (input.level && input.level !== "unclassified" && evidenceRank(input.level) < 0) errors.push("증거 수준 값이 올바르지 않습니다.");
  if (errors.length) throw new HttpError(400, errors.join(" "), "evidence_rejected", errors);
}

/** AI responses that reference evidence IDs not in the database are rejected (spec:ch31). */
export async function assertEvidenceIds(ctx: Ctx, teamId: string, ids: string[]) {
  if (!ids.length) return;
  const all = new Set((await ctx.deps.store.list(`teams/${teamId}/evidence`)).map((e) => e.id));
  const bad = ids.filter((id) => !all.has(id));
  if (bad.length) throw new AIError("invalid_reference", `AI 응답이 존재하지 않는 증거 ID(${bad.slice(0, 5).join(", ")})를 참조하여 등록이 거부되었습니다. 다시 시도하세요.`, 422);
}

/** Policy gate: red activities cannot be performed by AI in the current stage (spec:ch13). */
export async function assertPolicy(ctx: Ctx, activity: string, stage: 1 | 2) {
  const p = await getPolicy(ctx.deps);
  const a = p.activities.find((x) => x.key === activity);
  const level = a ? (stage === 2 ? a.stage2 : a.stage1) : "green";
  if (level === "red") throw new AIError("policy_blocked", `MTC ${stage}단계 AI 활용정책(적색: AI 대체 금지)에 따라 '${a?.ko ?? activity}'은(는) AI가 수행할 수 없습니다. 교육생이 직접 작성하세요.`, 403);
  return level as "green" | "yellow";
}

/**
 * Checks before a Stage-2 decision can be confirmed (spec:ch18.3, ch35 "실제 증거 없는 Proceed 확정 시도").
 * Returns hard errors and soft warnings.
 */
export async function checkDecision(ctx: Ctx, teamId: string, d: Partial<Stage2DecisionRecord>) {
  const errors: string[] = []; const warnings: string[] = [];
  const settings = await getSettings(ctx.deps);
  const evidence = await ctx.deps.store.list<Evidence>(`teams/${teamId}/evidence`);
  const byId = new Map(evidence.map((e) => [e.id, e]));
  const refs = [...(d.supportIds ?? []), ...(d.refuteIds ?? [])];
  const unknown = refs.filter((id) => !byId.has(id));
  if (unknown.length) errors.push(`존재하지 않는 증거 ID가 포함되어 있습니다: ${unknown.join(", ")}`);
  if (!d.decision) errors.push("판단 결과를 선택하세요.");
  if (!d.rationale || d.rationale.trim().length < 5) errors.push("판단 근거를 입력하세요.");
  const support = (d.supportIds ?? []).map((id) => byId.get(id)).filter(Boolean) as Evidence[];
  if (d.decision === "proceed") {
    if (!support.length) errors.push("실제 고객 증거 없이 Proceed를 확정할 수 없습니다. 지지 증거를 연결하거나 Insufficient Evidence를 선택하세요.");
    const minRank = evidenceRank(settings.minProceedEvidenceLevel);
    if (support.length && !support.some((e) => evidenceRank(e.level) >= minRank)) warnings.push(`지지 증거 중 ${settings.minProceedEvidenceLevel} 이상이 없습니다. "모의 1~2건으로 Proceed라면 근거를 다시 보십시오" [강의자료 p.24]`);
    if (d.successCriteriaMet !== "yes") warnings.push("사전에 설정한 성공기준 충족 여부가 '충족'이 아닙니다.");
    if (d.falsificationMet === "yes") errors.push("반증 조건이 충족된 상태에서는 Proceed를 확정할 수 없습니다.");
  }
  if (d.decision === "pivot" && !(d.refuteIds ?? []).length) warnings.push("Pivot은 핵심 가설이 실제 증거로 반증된 경우입니다. 반증 증거를 연결하세요.");
  if (!(d.refuteIds ?? []).length && d.decision !== "insufficient") warnings.push("반대 증거를 1개 이상 검토하세요 [강의자료 p.24 완료 기준].");
  if (d.experimentId) {
    const exp = await ctx.deps.store.get(`teams/${teamId}/experiments/${d.experimentId}`);
    if (exp && !exp.criteriaLocked) warnings.push("연결된 실험의 성공기준·반증 조건이 실험 전에 확정(잠금)되지 않았습니다.");
  }
  return { errors, warnings, maxLevel: support.reduce((m, e) => Math.max(m, evidenceRank(e.level)), -1) };
}

export function levelLabel(level: string) {
  return EVIDENCE_LEVELS.find((l) => l.key === level)?.ko ?? "미분류";
}

export async function nextCode(ctx: Ctx, teamId: string, col: string, prefix: string) {
  const n = (await ctx.deps.store.list(`teams/${teamId}/${col}`)).length + 1;
  return `${prefix}-${String(n).padStart(3, "0")}`;
}
