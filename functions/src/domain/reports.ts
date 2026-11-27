import { Ctx, HttpError, getEvidenceRubric, getRubric, getSettings, nowIso } from "../context.js";
import {
  BMC_BLOCKS, DEFAULT_FIT_WEIGHTS, EVIDENCE_LEVELS, FIT_TYPES, LESSONS_SEVEN, PSF_FIVE, READINESS_LEVELS, READINESS_NOTICE,
  REPORT_TYPES, ReportType, STAGE1_DECISIONS, STAGE2_DECISIONS, WORKSHEETS, reportFileName,
} from "../shared/constants.js";
import type { BMCVersion, Evidence, Hypothesis, Report, ReportSection, Stage1Run, Stage2DecisionRecord, Team } from "../shared/types.js";
import { diffBlocks } from "./bmc.js";
import { readinessFor } from "./stage1.js";

export async function loadTeamData(ctx: Ctx, teamId: string) {
  const s = ctx.deps.store; const p = `teams/${teamId}`;
  const [team, versions, hypotheses, stage1Runs, experiments, evidence, realInterviews, aiInterviews, decisions, stage2Fits, stakeholders, worksheets, officeHours, lessons, roadmaps, feedback, mvps, discovery, suggestions] = await Promise.all([
    s.get<Team>(p), s.list<BMCVersion>(`${p}/bmcVersions`, { orderBy: "versionNo" }), s.list<Hypothesis>(`${p}/hypotheses`),
    s.list<Stage1Run>(`${p}/stage1Runs`, { orderBy: "createdAt" }), s.list(`${p}/experiments`), s.list<Evidence>(`${p}/evidence`),
    s.list(`${p}/realInterviews`), s.list(`${p}/aiInterviews`), s.list<Stage2DecisionRecord>(`${p}/decisions`, { orderBy: "createdAt" }),
    s.list(`${p}/stage2Fits`), s.list(`${p}/stakeholders`), s.list(`${p}/worksheets`), s.list(`${p}/officeHours`), s.list(`${p}/lessons`),
    s.list(`${p}/roadmaps`), s.list(`${p}/feedback`), s.list(`${p}/mvps`), s.get(`${p}/meta/discovery`), s.list(`${p}/bmcSuggestions`),
  ]);
  if (!team) throw new HttpError(404, "창업팀을 찾을 수 없습니다.");
  return { team: team as Team & { id: string }, versions, hypotheses, stage1Runs, experiments, evidence, realInterviews, aiInterviews, decisions, stage2Fits, stakeholders, worksheets, officeHours, lessons, roadmaps, feedback, mvps, discovery, suggestions };
}
export type TeamData = Awaited<ReturnType<typeof loadTeamData>>;

const sec = (id: string, title: string, kind: string, data?: unknown, text?: string, notPerformed = false): ReportSection => ({ id, title, kind, data, text, notPerformed });
const list = (arr: unknown[] | undefined) => (arr ?? []).map(String);

function teamOverview(t: Team) {
  return { 교육과정: t.programName, 기수: t.cohortName, 창업팀명: t.name, 소속기관: t.organization, 연구실: t.lab, 팀원: t.members?.map((m) => `${m.displayName ?? m.email}${m.role === "lead" ? "(대표)" : ""}`).join(", "), 사업유형: t.businessType, 목표시장: t.targetMarket, 목표산업: t.targetIndustry, 목표국가: t.targetCountry };
}
function techOverview(t: Team) {
  return { "창업 아이템": t.itemName, 핵심기술: t.coreTech, 기술개요: t.techSummary, "기술 차별성": t.techDiff, TRL: t.trl, "MVP 개발 현황": t.mvpStatus, "기존 고객검증 현황": t.priorValidation };
}
const milestone = (vs: BMCVersion[], m: string) => [...vs].reverse().find((v) => v.milestone === m);
function realEvidence(d: TeamData) { return d.evidence.filter((e) => e.isReal); }
function evidenceDistribution(ev: Evidence[]) {
  return [...EVIDENCE_LEVELS.map((l) => ({ level: l.key, count: ev.filter((e) => e.level === l.key).length })), { level: "미분류", count: ev.filter((e) => !e.level || e.level === "unclassified").length }];
}
function roleCoverage(d: TeamData) {
  const roles = new Map<string, { role: string; real: number; mock: number }>();
  for (const i of d.realInterviews) { const r = roles.get(i.role) ?? { role: i.role, real: 0, mock: 0 }; r.real++; roles.set(i.role, r); }
  for (const i of d.aiInterviews) { const role = String(i.persona?.role ?? "가상 고객"); const r = roles.get(role) ?? { role, real: 0, mock: 0 }; r.mock++; roles.set(role, r); }
  return [...roles.values()];
}
function hypothesisMatrix(d: TeamData) {
  return d.hypotheses.map((h) => {
    const ev = d.evidence.filter((e) => e.hypothesisId === h.id);
    return { id: h.id, statement: h.statement, block: h.block, critical: h.isCritical, status: h.status, support: ev.filter((e) => e.direction === "support").length, refute: ev.filter((e) => e.direction === "refute").length, maxLevel: ev.reduce((m, e) => (EVIDENCE_LEVELS.findIndex((l) => l.key === e.level) > EVIDENCE_LEVELS.findIndex((l) => l.key === m) ? e.level : m), "-") };
  });
}

// ----------------------------------------------------------------------------- Stage 1 (spec:ch24)
export function buildStage1(d: TeamData, runId?: string): { sections: ReportSection[]; snapshot: Record<string, unknown> } {
  const run = runId ? d.stage1Runs.find((r) => r.id === runId) : [...d.stage1Runs].reverse().find((r) => r.status === "completed");
  if (!run) throw new HttpError(400, "MTC 1단계 검증을 수행하지 않았습니다. 미수행 단계의 결과 보고서는 생성할 수 없습니다. 1단계 기본검증을 먼저 실행하세요.", "stage_not_performed");
  const v0 = d.versions[0];
  const runVersion = d.versions.find((v) => v.id === run.bmcVersionId);
  const s1v = milestone(d.versions, "stage1");
  const E = run.experts ?? {};
  const expertSec = (role: string, n: number, title: string) => {
    const e = (E as any)[role];
    return e ? sec(`s${n}`, title, "expert", e) : sec(`s${n}`, title, "text", undefined, "해당 전문가 검토를 수행하지 않았습니다.", true);
  };
  const fitSec = (k: string, n: number) => { const f = run.fits?.[k as keyof typeof run.fits]; return f ? sec(`s${n}`, FIT_TYPES.find((x) => x.key === k)!.ko, "fit1", f) : sec(`s${n}`, k, "text", undefined, "평가 미수행", true); };
  const aiReviewedIds = new Set(d.hypotheses.map((h) => h.id));
  const readiness = d.hypotheses.map((h) => ({ statement: h.statement, critical: h.isCritical, ...readinessFor(h, { aiReviewed: aiReviewedIds.has(h.id) && Boolean(run), evidence: d.evidence, interviewsLinked: d.realInterviews.filter((i) => (i.hypothesisIds ?? []).includes(h.id)).length }) }));
  const mock = d.aiInterviews.filter((i) => i.stage === 1 || !i.stage);
  const sections: ReportSection[] = [
    sec("s1", "표지", "cover", { notice: "본 보고서는 AI 기반 사전검토보고서이며, 실제 시장검증 완료를 의미하지 않습니다." }),
    sec("s2", "Executive Summary", "summary", { decision: run.decision, weightedScore: run.weightedScore, partial: (run as any).partialScore, critical: run.riskHypotheses?.length ?? 0 }),
    sec("s3", "창업팀 개요", "keyvalue", teamOverview(d.team)),
    sec("s4", "창업 아이템 및 핵심기술", "keyvalue", techOverview(d.team)),
    sec("s5", "초기 BMC", "bmc", v0 ? { label: v0.label, blocks: v0.blocks } : null, v0 ? undefined : "초기 BMC 없음", !v0),
    sec("s6", "BMC 9개 영역 분석", "blockReviews", run.blockReviews ?? []),
    sec("s7", "목표시장 분석", "list", { items: [d.team.targetMarket, ...list((E as any).market?.focusFindings?.map?.((f: any) => `${f.topic}: ${f.finding}`) ?? (E as any).market?.extra?.focusFindings?.map((f: any) => `${f.topic}: ${f.finding}`))].filter(Boolean) }),
    sec("s8", "목표산업 분석", "list", { items: [d.team.targetIndustry, ...list((E as any).industry?.extra?.focusFindings?.map((f: any) => `${f.topic}: ${f.finding}`))].filter(Boolean) }),
    sec("s9", "고객 세그먼트", "list", { items: [d.team.customerSegments, ...(runVersion?.blocks.customerSegments ?? []).map((i) => i.text)].filter(Boolean) }),
    expertSec("market", 10, "AI 시장 전문가 검토"), expertSec("industry", 11, "AI 산업 전문가 검토"),
    expertSec("customer", 12, "AI 고객 전문가 검토"), expertSec("falsification", 13, "AI 반증 전문가 검토"),
    fitSec("CPF", 14), fitSec("CGF", 15), fitSec("PSF", 16), fitSec("GSF", 17),
    sec("s18", "4대 Fit 종합 AI 평가", "fitSummary", { fits: run.fits, weights: run.weights ?? DEFAULT_FIT_WEIGHTS, weightedScore: run.weightedScore, partialScore: (run as any).partialScore, rubricVersion: run.rubricVersion, note: "교육용 AI 사전진단 점수이며 Steve Blank 또는 TeX-Corps의 공식 점수체계가 아닙니다." }),
    sec("s19", "MVP 검토 결과", "mvp", d.mvps.filter((m) => m.review), d.mvps.some((m) => m.review) ? undefined : "MVP 검토 미수행", !d.mvps.some((m) => m.review)),
    sec("s20", "AI 모의 인터뷰 결과", "mockInterviews", { count: mock.length, items: mock.map((m) => ({ persona: m.persona?.name, role: m.persona?.role, turns: m.messages?.length ?? 0, feedback: m.feedback })), notice: "[모의] AI 가상 고객 인터뷰는 실제 고객 증거가 아닙니다." }),
    sec("s21", "실제 고객 인터뷰 현황", "interviews", { count: d.realInterviews.length, roles: roleCoverage(d) }, d.realInterviews.length ? undefined : "등록된 실제 고객 인터뷰가 없습니다."),
    sec("s22", "자체 검증 준비도 Level 0~5", "readiness", { items: readiness, levels: READINESS_LEVELS, notice: READINESS_NOTICE.ko }),
    sec("s23", "핵심 위험가설", "heatmap", { items: run.riskHypotheses ?? [] }),
    sec("s24", "Pivot / Persevere 판단안", "decision1", { ...run.decision, label: STAGE1_DECISIONS.find((x) => x.key === run.decision?.suggestion)?.ko, notice: "AI 사전검토에 따른 권고이며 실제 검증 성공 판정이 아닙니다." }),
    sec("s25", "BMC 개선 제안", "suggestions", d.suggestions.filter((x) => x.stage !== 2)),
    sec("s26", "개선 전후 BMC 비교", "bmcCompare", v0 && s1v ? { before: v0.label, after: s1v.label, diff: diffBlocks(v0.blocks, s1v.blocks) } : null, v0 && s1v ? undefined : "1단계 개선 BMC 버전이 아직 저장되지 않았습니다.", !(v0 && s1v)),
    sec("s27", "일반 후속 검증 실행계획", "list", { items: run.improvementPlan ?? [] }),
    sec("s28", "MTC 2단계 권장 검증과제", "list", { items: run.stage2Recommendations ?? [] }),
    sec("s29", "종합 결론", "text", undefined, `AI 사전검토 결과 판단안은 '${STAGE1_DECISIONS.find((x) => x.key === run.decision?.suggestion)?.ko ?? "판단 보류"}'입니다. ${run.decision?.limitations ?? ""} 실제 고객 인터뷰 ${d.realInterviews.length}건, 실제 증거 ${realEvidence(d).length}건이 등록되어 있습니다. 실제 고객 증거 없이 시장검증이 완료되었다고 판단하지 않습니다.`),
    sec("s30", "참고자료 및 출처", "references", { items: [...new Set(Object.values(E).flatMap((e: any) => e?.references ?? []))] }),
  ];
  return { sections, snapshot: { stage1RunId: run.id, bmcVersionId: run.bmcVersionId, bmcLabel: run.bmcLabel, models: Object.values(E).map((e: any) => `${e.role}:${e.provider}/${e.model}`), promptVersions: Object.values(E).map((e: any) => e.promptVersion), rubricVersion: run.rubricVersion, realEvidenceCount: realEvidence(d).length } };
}

// ----------------------------------------------------------------------------- Stage 2 (spec:ch25)
export function buildStage2(d: TeamData, opts: { decisionIds?: string[] } = {}): { sections: ReportSection[]; snapshot: Record<string, unknown> } {
  const started = d.experiments.length + d.evidence.length + d.realInterviews.length + d.decisions.length + d.worksheets.length > 0 || d.team.stage2Status !== "not_started";
  if (!started) throw new HttpError(400, "MTC 2단계 검증을 수행하지 않았습니다. 미수행 단계의 결과 보고서는 생성할 수 없습니다.", "stage_not_performed");
  const ev = realEvidence(d);
  const decisions = opts.decisionIds?.length ? d.decisions.filter((x) => opts.decisionIds!.includes(x.id)) : d.decisions;
  const lastDecision = [...decisions].reverse().find((x) => x.status === "final") ?? decisions.at(-1);
  const mtc = d.experiments.filter((e) => e.kind === "MTC"), snip = d.experiments.filter((e) => e.kind === "IUP_SNIPPET");
  const target = [...d.versions].reverse().find((v) => v.milestone === "stage1") ?? d.versions.at(-1);
  const s2v = milestone(d.versions, "stage2");
  const firstV = d.versions[0];
  const fitSec = (k: string, n: number) => {
    const f = d.stage2Fits.find((x) => x.fit === k);
    return sec(`s${n}`, FIT_TYPES.find((x) => x.key === k)!.ko, "fit2", f ? { ...f, support: ev.filter((e) => f.supportIds?.includes(e.id)), refute: ev.filter((e) => f.refuteIds?.includes(e.id)) } : null, f ? undefined : "해당 Fit 심화검증 미작성 — 실제 증거 부족", !f);
  };
  const ws = (k: string) => d.worksheets.find((w) => w.id === k);
  const followups = d.realInterviews.flatMap((i) => (i.followups ?? []).map((f: any) => ({ ...f, role: i.role, date: f.date ?? i.date })));
  const timeline = [
    ...d.versions.map((v) => ({ at: v.createdAt, kind: "BMC", label: `${v.label} ${v.reason ?? ""}` })),
    ...d.realInterviews.map((i) => ({ at: i.date, kind: "인터뷰", label: i.role })),
    ...d.experiments.map((e) => ({ at: e.runDate ?? e.createdAt, kind: e.kind === "MTC" ? "MTC" : "Snippet", label: e.code })),
    ...d.decisions.map((x) => ({ at: x.createdAt, kind: "판단", label: x.decision ?? "-" })),
  ].filter((t) => t.at).sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const notDone = !ev.length;
  const sections: ReportSection[] = [
    sec("s1", "표지", "cover", { notice: notDone ? "실제 고객 증거가 등록되지 않았습니다. 본 보고서는 실제 시장검증 완료를 의미하지 않습니다." : "실제 고객 및 시장 증거 기반 심화검증 보고서" }),
    sec("s2", "Executive Summary", "summary2", { decision: lastDecision?.decision, status: lastDecision?.status, realEvidence: ev.length, realInterviews: d.realInterviews.length, experiments: d.experiments.length }),
    sec("s3", "창업팀 및 기술개요", "keyvalue", { ...teamOverview(d.team), ...techOverview(d.team) }),
    sec("s4", "심화검증 대상 BMC", "bmc", target ? { label: target.label, blocks: target.blocks } : null, target ? undefined : "BMC 없음", !target),
    sec("s5", "핵심 검증 가설", "hypotheses", d.hypotheses.filter((h) => h.stage !== 1)),
    sec("s6", "반증 조건", "table", { columns: ["가설", "반증 조건", "성공 기준"], rows: d.hypotheses.map((h) => [h.statement, h.falsificationCondition ?? "미설정", h.successCriteria ?? "미설정"]) }),
    sec("s7", "목표시장 및 산업 분석", "keyvalue", { 목표시장: d.team.targetMarket, 목표산업: d.team.targetIndustry, 목표국가: d.team.targetCountry, 사업유형: d.team.businessType }),
    sec("s8", "B2C·B2B·B2G 이해관계자 지도", "stakeholders", { items: d.stakeholders, interviews: d.realInterviews.map((i) => i.role), evidence: ev.map((e) => e.customerRole) }),
    sec("s9", "AI 전문가 사전검토", "list", { items: d.stage2Fits.filter((f) => f.aiPreReview).map((f) => `${f.fit}: ${f.aiPreReview}`), notice: "AI 사전검토는 증거가 아닙니다." }),
    sec("s10", "MTC 실험 설계", "experiments", { items: mtc, phase: "design" }), sec("s11", "MTC 실험 결과", "experiments", { items: mtc, phase: "result" }),
    sec("s12", "IUP Snippet 실험 설계", "experiments", { items: snip, phase: "design" }), sec("s13", "IUP Snippet 실험 결과", "experiments", { items: snip, phase: "result" }),
    fitSec("CPF", 14), fitSec("CGF", 15), fitSec("PSF", 16), fitSec("GSF", 17),
    sec("s18", "실제 고객 인터뷰 계획", "worksheet", ws("B") ?? null, ws("B") ? undefined : "Worksheet B 미작성"),
    sec("s19", "AI 모의 인터뷰 결과", "mockInterviews", { count: d.aiInterviews.length, items: d.aiInterviews.map((m) => ({ persona: m.persona?.name, role: m.persona?.role, turns: m.messages?.length ?? 0, feedback: m.feedback })), notice: "[모의] 연습 기록 — 실제 증거 집계에서 제외" }),
    sec("s20", "실제 고객 인터뷰 결과", "realInterviews", d.realInterviews, d.realInterviews.length ? undefined : "실제 고객 인터뷰 기록 없음 — 실제 증거 부족", !d.realInterviews.length),
    sec("s21", "고객 행동 관찰 결과", "observations", d.realInterviews.map((i) => ({ role: i.role, observations: i.observations, behaviors: i.observedBehaviors }))),
    sec("s22", "실제 후속 행동", "followups", followups),
    sec("s23", "E0~E5 증거 분석", "evidenceDist", { distribution: evidenceDistribution(ev) }),
    sec("s24", "긍정 증거", "evidenceList", ev.filter((e) => e.direction === "support")),
    sec("s25", "반증 증거", "evidenceList", ev.filter((e) => e.direction === "refute")),
    sec("s26", "PSF 판정 5항", "psf5", lastDecision ? { psf: lastDecision.psf, items: PSF_FIVE } : null, lastDecision ? undefined : "PSF 판단 미수행", !lastDecision),
    sec("s27", "Proceed / Revise / Pivot / Insufficient Evidence", "decision2", lastDecision ? { ...lastDecision, label: STAGE2_DECISIONS.find((x) => x.key === lastDecision.decision)?.ko } : null, lastDecision ? undefined : "판단 미확정 — Insufficient Evidence 상태로 간주하지 않으며 미판단으로 표시", !lastDecision),
    sec("s28", "수정된 가설", "hypotheses", d.hypotheses.filter((h) => h.status === "revised" || h.revisionOf)),
    sec("s29", "BMC 및 MVP 수정 결과", "bmcCompare", firstV && s2v ? { before: firstV.label, after: s2v.label, diff: diffBlocks(firstV.blocks, s2v.blocks), worksheetF: ws("F") } : { worksheetF: ws("F") }),
    sec("s30", "Office Hours 피드백", "officeHours", d.officeHours),
    sec("s31", "PMF/POF 2·4·8주 로드맵", "roadmap", d.roadmaps[0] ?? ws("G") ?? null),
    sec("s32", "사업계획서·IR 증거 연결표", "worksheet", ws("H") ?? null, ws("H") ? undefined : "Worksheet H 미작성"),
    sec("s33", "Lessons Learned", "lessons", { items: d.lessons, questions: LESSONS_SEVEN }),
    sec("s34", "워크시트 A~H", "worksheets", WORKSHEETS.map((w) => ({ key: w.key, title: w.ko, data: ws(w.key) ?? null }))),
    sec("s35", "PSF 인터뷰 설계 카드", "psfCard", d.team && (d as any).psfCard ? (d as any).psfCard : d.worksheets.find((w) => w.id === "card") ?? null),
    sec("s36", "인스트럭터 의견", "feedback", d.feedback),
    sec("s37", "종합 결론", "text", undefined, notDone ? "실제 고객 증거가 등록되지 않아 실제 검증을 완료하지 않았습니다. 미검증 항목에 대한 현장 인터뷰와 실험이 필요합니다." : `실제 증거 ${ev.length}건(지지 ${ev.filter((e) => e.direction === "support").length}, 반증 ${ev.filter((e) => e.direction === "refute").length})을 바탕으로 현재 판단은 '${STAGE2_DECISIONS.find((x) => x.key === lastDecision?.decision)?.ko ?? "미판단"}'(${lastDecision?.status === "final" ? "확정" : "미확정"})입니다.`),
    sec("s38", "참고자료 및 출처", "references", { items: ["2026 실험실창업탐색교육 – MVP 활용 PSF 검증 고객인터뷰 실습 (첨부 강의자료)", "Blank, S. (2026.9.30.) Lean LaunchPad – The Next Generation", "Blank, S. (2026.9.24.) AI Killed the MVP – Long Live the IUP", "Blank, S. (2015) Why Build, Measure, Learn", "Blank, S. (2020) Customer Discovery In the Time Of the Covid-19 Virus"] }),
    sec("s39", "실제 증거 목록", "evidenceList", ev),
    sec("x1", "가설 검증 매트릭스", "matrix", hypothesisMatrix(d)),
    sec("x2", "고객 역할별 인터뷰 현황", "roleCoverage", roleCoverage(d)),
    sec("x3", "검증 활동 타임라인", "timeline", timeline),
  ];
  return { sections, snapshot: { decisionIds: decisions.map((x) => x.id), realEvidenceIds: ev.map((e) => e.id), bmcVersionId: target?.id, evidenceRubric: "E0~E5" } };
}

// ----------------------------------------------------------------------------- Integrated (spec:ch26)
export function buildIntegrated(d: TeamData, opts: { stage1RunId?: string; decisionIds?: string[]; segment?: string; mode?: string } = {}) {
  let s1: ReturnType<typeof buildStage1> | null = null, s2: ReturnType<typeof buildStage2> | null = null;
  try { s1 = buildStage1(d, opts.stage1RunId); } catch { s1 = null; }
  try { s2 = buildStage2(d, { decisionIds: opts.decisionIds }); } catch { s2 = null; }
  if (!s1 && !s2) throw new HttpError(400, "MTC 1단계와 2단계 모두 수행하지 않았습니다. 최소 한 단계를 수행한 후 통합 현황보고서를 생성할 수 있습니다.", "stage_not_performed");
  const run = s1 ? d.stage1Runs.find((r) => r.id === (s1!.snapshot as any).stage1RunId) : null;
  let ev = realEvidence(d);
  if (opts.segment) ev = ev.filter((e) => (e.customerRole ?? "").includes(opts.segment!) || d.realInterviews.find((i) => i.id === e.interviewId)?.segment === opts.segment);
  const lastDecision = [...d.decisions].reverse().find((x) => x.status === "final") ?? d.decisions.at(-1);
  const fitCompare = FIT_TYPES.map((f) => {
    const f1 = run?.fits?.[f.key]; const f2 = d.stage2Fits.find((x) => x.fit === f.key);
    const sup = ev.filter((e) => f2?.supportIds?.includes(e.id)); const ref = ev.filter((e) => f2?.refuteIds?.includes(e.id));
    return { fit: f.key, title: f.ko, stage1Score: f1 ? f1.score : "1단계 미수행", stage1Opinion: f1?.basis ?? "-", stage2Evidence: f2 ? `지지 ${sup.length} / 반증 ${ref.length} (최고 ${sup.map((e) => e.level).sort().at(-1) ?? "-"})` : "2단계 미수행", stage2Status: f2?.status ?? "-", refutation: ref.map((e) => e.quote ?? e.observedBehavior ?? e.code).join("; ") || "-", changedHypotheses: f2?.reviews?.["변경된 가설"] ?? "-", finalJudgement: f2?.judgement ?? "-", nextTasks: f2?.nextExperiment ?? "-" };
  });
  const risk = {
    initial: (run?.riskHypotheses ?? []).map((r) => r.statement),
    supported: d.hypotheses.filter((h) => h.status === "supported").map((h) => h.statement),
    refuted: d.hypotheses.filter((h) => h.status === "refuted").map((h) => h.statement),
    revised: d.hypotheses.filter((h) => h.status === "revised").map((h) => h.statement),
    discovered: d.hypotheses.filter((h) => h.stage === 2 && h.origin === "user").map((h) => h.statement),
    unresolved: d.hypotheses.filter((h) => ["untested", "testing", "unresolved", "needs_revalidation"].includes(h.status)).map((h) => h.statement),
  };
  const v = { initial: d.versions[0], s1: milestone(d.versions, "stage1"), s2: milestone(d.versions, "stage2"), final: milestone(d.versions, "final") };
  const aiVsReal = {
    agreements: [] as string[], disagreements: [] as string[],
    note: "AI 예측(1단계)과 실제 증거(2단계)는 서로 다른 척도이며, 점수와 증거 등급을 평균하거나 환산하지 않습니다.",
    pairs: (run?.riskHypotheses ?? []).map((r) => {
      const h = d.hypotheses.find((x) => x.statement === r.statement || x.statement.includes(r.statement.slice(0, 15)));
      return { aiRisk: r.statement, aiImpact: r.impact, realStatus: h?.status ?? "실제 검증 미연결" };
    }),
  };
  for (const p of aiVsReal.pairs) {
    if (p.realStatus === "refuted") aiVsReal.agreements.push(`AI가 위험으로 본 가설이 실제 증거로 반증됨: ${p.aiRisk}`);
    if (p.realStatus === "supported") aiVsReal.disagreements.push(`AI가 위험으로 본 가설이 실제 증거로 지지됨: ${p.aiRisk}`);
  }
  const notPerformed = (stage: string) => `${stage} 미수행 — 결과를 생성하지 않았습니다.`;
  const sections: ReportSection[] = [
    sec("s1", "표지", "cover", { notice: !s2 ? "MTC 2단계 미수행: 실제 고객 증거 기반 검증이 포함되지 않은 통합 현황보고서입니다." : !s1 ? "MTC 1단계 미수행: AI 사전검토가 포함되지 않은 통합 현황보고서입니다." : "MTC 1·2단계 통합 보고서" }),
    sec("s2", "Executive Summary", "summaryI", { stage1: s1 ? run?.decision?.suggestion : "미수행", stage2: s2 ? lastDecision?.decision ?? "미판단" : "미수행", realEvidence: ev.length, mode: opts.mode ?? "all", segment: opts.segment ?? null }),
    sec("s3", "창업팀 및 기술개요", "keyvalue", { ...teamOverview(d.team), ...techOverview(d.team) }),
    sec("s4", "검증 목적 및 방법론", "text", undefined, "MTC 1단계(AI 기반 사전검토: AI 전문가·4대 Fit AI 진단·자체 Level 0~5)와 MTC 2단계(Steve Blank 2026 Lean LaunchPad 개편 방법론 및 TeX-Corps 강의자료 기반 실제 증거 검증: MTC·IUP Snippet 실험, E0~E5, PSF 판정 5항)를 분리하여 수행하고, 두 결과를 혼합하지 않고 비교합니다."),
    sec("s5", "최초 BMC", "bmc", v.initial ? { label: v.initial.label, blocks: v.initial.blocks } : null, v.initial ? undefined : "BMC 없음", !v.initial),
    sec("s6", "MTC 1단계 검증 요약", s1 ? "stage1Summary" : "text", s1 ? { decision: run?.decision, weightedScore: run?.weightedScore, fits: run?.fits } : undefined, s1 ? undefined : notPerformed("MTC 1단계"), !s1),
    sec("s7", "MTC 2단계 검증 요약", s2 ? "summary2" : "text", s2 ? { decision: lastDecision?.decision, status: lastDecision?.status, realEvidence: ev.length, realInterviews: d.realInterviews.length, experiments: d.experiments.length } : undefined, s2 ? undefined : notPerformed("MTC 2단계"), !s2),
    sec("s8", "시장 및 산업 종합 분석", "keyvalue", { 목표시장: d.team.targetMarket, 목표산업: d.team.targetIndustry, "1단계 시장 전문가": run?.experts?.market?.reviewResult ?? "-", "1단계 산업 전문가": run?.experts?.industry?.reviewResult ?? "-" }),
    sec("s9", "고객 세그먼트 및 이해관계자", "stakeholders", { items: d.stakeholders, interviews: d.realInterviews.map((i) => i.role), evidence: ev.map((e) => e.customerRole) }),
    sec("s10", "4대 Fit 단계별 비교", "fitCompare", { rows: fitCompare, note: "1단계 AI 점수와 2단계 증거 등급은 동일 척도로 환산하지 않습니다." }),
    sec("s11", "AI 전문가 의견과 실제 증거 비교", "aiVsReal", aiVsReal),
    sec("s12", "핵심 위험가설 변화", "riskChange", risk),
    sec("s13", "MTC 실험 종합 결과", "experiments", { items: d.experiments.filter((e) => e.kind === "MTC"), phase: "result" }),
    sec("s14", "IUP Snippet 실험 종합 결과", "experiments", { items: d.experiments.filter((e) => e.kind === "IUP_SNIPPET"), phase: "result" }),
    sec("s15", "고객 인터뷰 종합 결과", "interviewStats", { mock: d.aiInterviews.length, real: d.realInterviews.length, roles: roleCoverage(d), followups: d.realInterviews.flatMap((i) => i.followups ?? []).filter((f: any) => f.state === "done").length, designPartners: d.realInterviews.flatMap((i) => i.followups ?? []).filter((f: any) => f.type === "디자인 파트너십 협의").length }),
    sec("s16", "증거 및 반증 종합 분석", "evidenceDist", { distribution: evidenceDistribution(ev), support: ev.filter((e) => e.direction === "support").length, refute: ev.filter((e) => e.direction === "refute").length }),
    sec("s17", "PSF 종합 판단", "decision2", lastDecision ?? null, lastDecision ? undefined : "PSF 판단 미수행", !lastDecision),
    sec("s18", "BMC 개선 전후 비교", "bmc4", { versions: [v.initial, v.s1, v.s2, v.final].map((x, i) => ({ slot: ["최초 업로드 BMC", "MTC 1단계 개선 BMC", "MTC 2단계 개선 BMC", "최종 승인 BMC"][i], label: x?.label ?? "없음" })), diff: v.initial && (v.final ?? v.s2 ?? v.s1) ? diffBlocks(v.initial.blocks, (v.final ?? v.s2 ?? v.s1)!.blocks) : [] }),
    sec("s19", "최종 BMC", "bmc", v.final ? { label: v.final.label, blocks: v.final.blocks } : null, v.final ? undefined : "최종 승인 BMC가 아직 지정되지 않았습니다.", !v.final),
    sec("s20", "핵심 학습 및 아하 모먼트", "lessons", { items: d.lessons, questions: LESSONS_SEVEN }),
    sec("s21", "사업모델 수정 및 Pivot 전략", "list", { items: [lastDecision?.bmcChanges, lastDecision?.revisedHypotheses, ...d.suggestions.filter((x) => x.status === "accepted").map((x) => `${x.block}: ${x.text}`)].filter(Boolean) }),
    sec("s22", "PMF/POF 검증 로드맵", "roadmap", d.roadmaps[0] ?? null),
    sec("s23", "사업화 추진전략", "list", { items: run?.stage2Recommendations ?? [] }),
    sec("s24", "사업계획서 및 IR 증거 연결", "worksheet", d.worksheets.find((w) => w.id === "H") ?? null),
    sec("s25", "인스트럭터 종합 의견", "feedback", d.feedback),
    sec("s26", "향후 실행계획", "list", { items: [lastDecision?.nextExperiment, ...(run?.improvementPlan ?? [])].filter(Boolean) }),
    sec("s27", "최종 결론", "text", undefined, ev.length ? `실제 증거 ${ev.length}건 기반 현재 판단: ${STAGE2_DECISIONS.find((x) => x.key === lastDecision?.decision)?.ko ?? "미판단"}.` : "실제 고객 증거가 없어 실제 시장검증은 완료되지 않았습니다."),
    sec("s28", "참고자료", "references", { items: ["2026 실험실창업탐색교육 – MVP 활용 PSF 검증 고객인터뷰 실습 (첨부 강의자료)", "Blank, S. (2026.9.30.) Lean LaunchPad – The Next Generation"] }),
    sec("s29", "단계별 검증보고서", "stageReports", { stage1: Boolean(s1), stage2: Boolean(s2) }),
    sec("s30", "워크시트 및 증거 부록", "evidenceList", ev),
  ];
  return { sections, snapshot: { stage1: s1?.snapshot ?? "미수행", stage2: s2?.snapshot ?? "미수행", options: opts } };
}

// ----------------------------------------------------------------------------- consistency warnings (spec:ch27.4)
const STRONG_CLAIMS = [/시장\s*검증(이|을)?\s*(완료|성공)/, /PMF\s*(달성|확보|검증\s*완료)/i, /POF\s*(달성|확보)/i, /고객\s*검증\s*(완료|성공)/, /검증\s*완료/, /수요가\s*(확인|입증)/, /(시장성|사업성|수요)(이|가)?\s*(검증|입증)(되었|됐|됨)/, /구매\s*(확정|입증)/];
export function claimWarnings(text: string, d: { realEvidence: number; finalProceed: boolean; maxLevel: number }): string[] {
  const out: string[] = [];
  for (const re of STRONG_CLAIMS) {
    if (re.test(text)) {
      if (d.realEvidence === 0) out.push(`"${text.match(re)![0]}" — 등록된 실제 고객 증거가 없어 기존 검증 증거와 일치하지 않습니다.`);
      else if (!d.finalProceed) out.push(`"${text.match(re)![0]}" — 확정된 Proceed 판단이 없습니다.`);
      else if (d.maxLevel < 4 && /PMF|POF|구매/.test(re.source)) out.push(`"${text.match(re)![0]}" — PMF/구매 주장은 E4~E5 수준 행동 증거가 필요합니다 [강의자료 p.6].`);
    }
  }
  return out;
}

export async function createReport(ctx: Ctx, teamId: string, type: ReportType, options: Record<string, any> = {}) {
  const d = await loadTeamData(ctx, teamId);
  const built = type === "stage1" ? buildStage1(d, options.stage1RunId) : type === "stage2" ? buildStage2(d, options) : buildIntegrated(d, options);
  const prev = await ctx.deps.store.list<Report>(`teams/${teamId}/reports`, { where: [{ field: "type", op: "==", value: type }] });
  const version = prev.reduce((m, r) => Math.max(m, r.version), 0) + 1;
  const meta = REPORT_TYPES.find((r) => r.key === type)!;
  const [rubric, evRubric, settings] = await Promise.all([getRubric(ctx.deps), getEvidenceRubric(ctx.deps), getSettings(ctx.deps)]);
  const kbDocs = await ctx.deps.store.list("kbDocs");
  const now = nowIso(ctx.deps);
  const ev = d.evidence.filter((e) => e.isReal);
  const report: Omit<Report, "id"> = {
    type, version, title: meta.ko, titleEn: meta.en, status: "draft", options,
    snapshot: {
      ...built.snapshot, team: { name: d.team.name, cohort: d.team.cohortName, program: d.team.programName, organization: d.team.organization },
      currentBmcVersionId: d.team.currentBmcVersionId, rubricVersion: rubric.version, evidenceRubricVersion: evRubric.version,
      knowledgeVersions: kbDocs.filter((k) => k.status === "registered").map((k) => `${k.title} v${k.version}`),
      generatedAt: now, approvalStatus: "draft", realEvidenceCount: ev.length, institution: settings.institutionName, logoUrl: settings.logoUrl ?? null,
    },
    sections: built.sections, warnings: [],
    fileName: reportFileName(type, d.team.name, version, new Date(now)), createdAt: now, createdBy: ctx.uid,
  };
  const id = `${type}-v${version}`;
  await ctx.deps.store.set(`teams/${teamId}/reports/${id}`, report);
  const statusField = type === "stage1" ? "stage1Status" : type === "stage2" ? "stage2Status" : "integratedStatus";
  await ctx.deps.store.update(`teams/${teamId}`, { [statusField]: "report_done" });
  return { id, ...report };
}
