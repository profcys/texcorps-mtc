import { BMC_BLOCKS, EVIDENCE_LEVELS, FIT_TYPES, PSF_FIVE, REPORT_TYPES } from "../shared/constants.js";
import type { Report, ReportSection } from "../shared/types.js";
import { labelOf, valueOf } from "../shared/labels.js";

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const ul = (items: unknown[] = []) => (items.length ? `<ul>${items.map((i) => `<li>${esc(typeof i === "string" ? i : JSON.stringify(i))}</li>`).join("")}</ul>` : "<p>-</p>");
const table = (cols: string[], rows: unknown[][]) => `<table border="1" cellpadding="4" style="border-collapse:collapse;width:100%"><tr>${cols.map((c) => `<th style="background:#e8eef7">${esc(c)}</th>`).join("")}</tr>${rows.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</table>`;
const kv = (o: Record<string, unknown> = {}) => table(["항목", "내용"], Object.entries(o).filter(([, v]) => v != null && v !== "").map(([k, v]) => [k, typeof v === "object" ? JSON.stringify(v) : v]));
const bmc = (b: any) => (b?.blocks ? table(["영역", "내용"], BMC_BLOCKS.map((x) => [x.ko, (b.blocks[x.key] ?? []).map((i: any) => i.text).join(" / ") || "(미작성)"])) : "<p>-</p>");

/** Generic renderer: objects → label/value tables, arrays of objects → tables, never raw JSON. */
export function auto(d: unknown, depth = 0): string {
  if (d == null || d === "") return "<p>-</p>";
  if (typeof d !== "object") return `<p>${esc(valueOf(d))}</p>`;
  if (Array.isArray(d)) {
    if (!d.length) return "<p>-</p>";
    if (d.every((x) => x == null || typeof x !== "object")) return ul(d.map(valueOf));
    const cols = [...new Set(d.flatMap((x) => Object.keys(x ?? {})))].filter((k) => !["id", "_path", "teamId", "createdBy", "updatedBy", "updatedAt"].includes(k)).slice(0, 7);
    return table(cols.map(labelOf), d.map((x: any) => cols.map((c) => cell(x?.[c]))));
  }
  const entries = Object.entries(d as Record<string, unknown>).filter(([k, v]) => v != null && v !== "" && !["id", "_path", "teamId"].includes(k));
  if (depth > 1) return esc(entries.map(([k, v]) => `${labelOf(k)}: ${cell(v)}`).join(" · "));
  return `<table border="1" cellpadding="4" style="border-collapse:collapse;width:100%">${entries.map(([k, v]) => `<tr><th style="background:#e8eef7;text-align:left;width:30%">${esc(labelOf(k))}</th><td>${v && typeof v === "object" ? auto(v, depth + 1) : esc(valueOf(v))}</td></tr>`).join("")}</table>`;
}
const cell = (v: unknown): string => (v == null ? "-" : Array.isArray(v) ? v.map((x) => (typeof x === "object" ? Object.values(x ?? {}).map(valueOf).join(" ") : valueOf(x))).join("; ") : typeof v === "object" ? Object.entries(v).map(([k, x]) => `${labelOf(k)}: ${typeof x === "object" ? JSON.stringify(x) : valueOf(x)}`).join(", ") : valueOf(v));

/** Converts a report into HTML suitable for Google Docs import (tables instead of charts). */
export function sectionHtml(s: ReportSection): string {
  const d: any = s.data;
  if (s.userText) return `<p>${esc(s.userText).replace(/\n/g, "<br>")}</p>`;
  if (s.notPerformed && !d) return `<p><b>[미수행·미작성]</b> ${esc(s.text)}</p>`;
  switch (s.kind) {
    case "keyvalue": return kv(d);
    case "bmc": return bmc(d);
    case "list": case "references": return (d?.notice ? `<p><i>${esc(d.notice)}</i></p>` : "") + ul(d?.items);
    case "expert": return `<p><i>AI 사전검토 · ${esc(d.provider)}/${esc(d.model)}</i></p><p>${esc(d.reviewResult)}</p>${kv({ 핵심강점: d.strengths?.join("; "), 핵심취약점: d.weaknesses?.join("; "), 검증된사실: d.verifiedFacts?.join("; "), AI추론: d.aiInferences?.join("; "), 반증가능성: d.falsifiability?.join("; "), 부족한정보: d.missingInformation?.join("; "), 개선제안: d.improvementSuggestions?.join("; "), 추가검증질문: d.additionalQuestions?.join("; "), 후속실험: d.followupExperiments?.join("; "), 출처: d.references?.join("; ") })}`;
    case "fit1": return `<p><b>AI 사전진단 점수: ${d.score ?? "평가불가"}</b></p>${table(["평가항목", "점수", "근거"], (d.items ?? []).map((i: any) => [i.name, i.score ?? "평가불가", i.rationale ?? ""]))}${kv({ "점수 산출 근거": d.basis, 평가기준: d.criteria, "지지 정보": d.supportingInfo?.join("; "), "반대 정보": d.opposingInfo?.join("; "), "AI 추론": d.aiInference?.join("; "), "정보 부족사항": d.missingInfo?.join("; "), "개선 제안": d.suggestions?.join("; ") })}`;
    case "fitSummary": return `<p><i>${esc(d.note)}</i></p>${table(["Fit", "AI 점수", "가중치(%)"], FIT_TYPES.map((f) => [f.ko, d.fits?.[f.key]?.score ?? "평가불가", d.weights?.[f.key] ?? ""]))}<p><b>종합점수: ${d.weightedScore ?? `평가불가${d.partialScore != null ? ` (평가 가능 Fit 기준 부분점수 ${d.partialScore})` : ""}`}</b> · 평가기준 버전 ${esc(d.rubricVersion)}</p>`;
    case "blockReviews": return table(["영역", "핵심 가설", "논리적 타당성", "위험요인", "AI 개선 제안"], (d ?? []).map((b: any) => [BMC_BLOCKS.find((x) => x.key === b.block)?.ko ?? b.block, b.coreHypothesis, b.logicalValidity, (b.risks ?? []).join("; "), b.aiSuggestion]));
    case "heatmap": return table(["위험가설", "영향(1-5)", "불확실성(1-5)", "이유"], (d?.items ?? []).map((r: any) => [r.statement, r.impact, r.uncertainty, r.reason]));
    case "readiness": return `<p><i>${esc(d.notice)}</i></p>${table(["가설", "Level", "근거"], (d.items ?? []).map((r: any) => [r.statement, `Level ${r.level}`, r.reason]))}`;
    case "decision1": return `<p><b>${esc(d.label ?? "판단 보류")}</b></p><p>${esc(d.rationale)}</p><p><i>${esc(d.notice)}</i> ${esc(d.limitations)}</p>`;
    case "decision2": return d ? `<p><b>${esc(d.label ?? d.decision ?? "미판단")}</b> (상태: ${esc(d.status)})</p><p>${esc(d.rationale)}</p>${kv({ "지지 증거": d.supportIds?.join(", "), "반증 증거": d.refuteIds?.join(", "), "사전 성공기준 충족": d.successCriteriaMet, "반증 조건 충족": d.falsificationMet, "미해결 가설": d.unresolved?.join("; "), "다음 실험": d.nextExperiment, "교육생 승인": d.studentApproval?.approved ? "승인" : "미승인", "인스트럭터 검토": d.instructorReview?.status })}` : `<p>${esc(s.text)}</p>`;
    case "psf5": return table(["PSF 판정 항목", "상태", "지지", "반증", "메모"], PSF_FIVE.map((p) => { const c = d?.psf?.[p.key] ?? {}; return [p.ko, c.status ?? "unclear", (c.supportIds ?? []).join(", "), (c.refuteIds ?? []).join(", "), c.note ?? ""]; }));
    case "evidenceDist": return table(["증거 수준", "건수"], (d?.distribution ?? []).map((x: any) => [x.level, x.count]));
    case "evidenceList": return (d ?? []).length ? table(["ID", "유형", "역할", "방향", "수준", "발언/행동", "출처"], d.map((e: any) => [e.code ?? e.id, e.type, e.customerRole, e.direction === "support" ? "지지" : e.direction === "refute" ? "반증" : "중립", e.level, e.quote ?? e.observedBehavior ?? e.pastBehavior ?? "", e.source])) : "<p>등록된 실제 증거 없음</p>";
    case "experiments": return (d?.items ?? []).length ? table(["ID", "유형", "가설", d.phase === "design" ? "성공 기준" : "실제 결과", d.phase === "design" ? "반증 조건" : "판단 결과"], d.items.map((e: any) => [e.code, e.kind === "MTC" ? `MTC ${e.mtcTarget ?? ""}` : `Snippet ${e.snippetType ?? ""}`, e.hypothesisText ?? e.hypothesisId ?? "", d.phase === "design" ? e.successCriteria : e.actualResult ?? "미수행", d.phase === "design" ? e.falsificationCriteria : e.result ?? "-"])) : "<p>등록된 실험 없음</p>";
    case "realInterviews": return (d ?? []).length ? table(["일시", "역할", "조직", "발언", "과거 행동", "동의"], d.map((i: any) => [i.date, i.role, i.orgType, (i.quotes ?? []).join(" / "), (i.pastBehaviors ?? []).join(" / "), i.consent ? "O" : "X"])) : `<p>${esc(s.text)}</p>`;
    case "mockInterviews": return `<p><i>${esc(d.notice)}</i> (총 ${d.count}건)</p>`;
    case "matrix": return table(["가설", "상태", "지지", "반증", "최고 수준"], (d ?? []).map((h: any) => [h.statement, h.status, h.support, h.refute, h.maxLevel]));
    case "fitCompare": return `<p><i>${esc(d.note)}</i></p>${table(["Fit", "1단계 AI 점수", "2단계 실제 증거", "2단계 상태", "반증", "최종 판단"], d.rows.map((r: any) => [r.title, r.stage1Score ?? "평가불가", r.stage2Evidence, r.stage2Status, r.refutation, r.finalJudgement]))}`;
    case "riskChange": return kv({ "초기 위험가설": d.initial?.join("; "), 지지됨: d.supported?.join("; "), 반증됨: d.refuted?.join("; "), 수정됨: d.revised?.join("; "), "새로 발견": d.discovered?.join("; "), 미해결: d.unresolved?.join("; ") });
    case "aiVsReal": return `<p><i>${esc(d.note)}</i></p>${table(["AI 위험 판단", "AI 영향도", "실제 검증 상태"], (d.pairs ?? []).map((p: any) => [p.aiRisk, p.aiImpact, p.realStatus]))}`;
    case "cover": return `<p><b>${esc(d?.notice)}</b></p>`;
    default: return d ? auto(d) : `<p>${esc(s.text)}</p>`;
  }
}

export function reportHtml(r: Report, teamName: string): string {
  const meta = REPORT_TYPES.find((x) => x.key === r.type)!;
  const snap: any = r.snapshot;
  const toc = r.sections.filter((s) => s.kind !== "cover").map((s, i) => `<li>${i + 1}. ${esc(s.title)}</li>`).join("");
  return `<html><head><meta charset="utf-8"><style>body{font-family:'Noto Sans KR',sans-serif;font-size:10.5pt} h1{color:#0b2a5b} h2{color:#123f86;border-bottom:1px solid #9fb3d1}</style></head><body>
<h1>${esc(r.title)}</h1><h3>${esc(meta.en)}</h3>
<p>${esc(snap.institution ?? "")}<br>팀명: ${esc(teamName)} · 교육기수: ${esc(snap.team?.cohort ?? "-")}<br>보고서 버전: v${r.version} · 생성일: ${esc(String(snap.generatedAt ?? r.createdAt).slice(0, 10))} · 승인 상태: ${esc(r.status)}</p>
${r.type === "stage1" ? "<p><b>본 보고서는 AI 기반 사전검토보고서입니다.</b></p>" : ""}
<h2>목차</h2><ol>${toc}</ol>
${r.sections.filter((s) => s.kind !== "cover").map((s, i) => `<h2>${i + 1}. ${esc(s.title)}</h2>${sectionHtml(s)}`).join("\n")}
<h2>데이터 스냅샷</h2>${kv({ "BMC 버전": snap.bmcLabel ?? snap.currentBmcVersionId, "평가기준 버전": snap.rubricVersion, "증거체계 버전": snap.evidenceRubricVersion, "AI 모델": (snap.models ?? []).join(", "), "프롬프트 버전": (snap.promptVersions ?? []).join(", "), "교육자료 버전": (snap.knowledgeVersions ?? []).join("; "), "실제 증거 수": snap.realEvidenceCount })}
<p style="font-size:8pt;color:#666">E0~E5 기준: ${EVIDENCE_LEVELS.map((l) => `${l.key} ${l.ko}`).join(" · ")}</p>
</body></html>`;
}
