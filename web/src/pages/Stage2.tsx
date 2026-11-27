import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BAD_QUESTION_PATTERNS, CLOSING_QUESTIONS, DECISION_STRUCTURE_QUESTION, DEMO_DISCLOSURE_EXAMPLE, DEMO_RULES, EVIDENCE_LEVEL_NOTICE, EVIDENCE_LEVELS, EVIDENCE_TYPES, FIT_TYPES, FOLLOWUP_STATES, FOLLOWUP_TYPES, INTERVIEW_ORDER, METHOD_GLOSSARY, MTC_TARGETS, OBSERVATION_SIX, SNIPPET_TYPES, stakeholderRolesFor } from "@shared/constants";
import { CrudPanel } from "../components/CrudPanel";
import { PageHeader } from "../components/Layout";
import { AIBadge, Badge, Button, Card, Empty, ErrorBox, Field, List, Modal, Notice, RealBadge, Spinner, useAction } from "../components/ui";
import { api } from "../lib/api";
import { useApi } from "../lib/hooks";
import { useI18n } from "../lib/i18n";
import { useTeam, useTeamLookups } from "../lib/team";

export const S2Notice = () => { const { t } = useI18n(); return <Notice tone="info">{t("MTC 2단계 판단은 실제 고객 및 시장 증거로만 확정합니다. AI 결과는 사전검토·초안이며, AI 점수와 AI 모의 인터뷰는 실제 증거로 전환되지 않습니다. 증거가 부족한 Insufficient Evidence는 실패가 아닌 정상적인 검증 결과입니다.", "Stage 2 decisions rest on real evidence only.")}</Notice>; };
const dirLabel = (d: string) => (d === "support" ? "지지" : d === "refute" ? "반증" : "중립");

export function Stage2Dashboard() {
  const { t } = useI18n();
  const { teamId, base, reload } = useTeam();
  const pre = useApi<any>(`/teams/${teamId}/stage2/prereq`, [teamId]);
  const imp = useApi<any>(`/teams/${teamId}/stage2/import`, [teamId]);
  const runs = useApi<any[]>(`/teams/${teamId}/stage1/runs`, [teamId]);
  const ev = useApi<any[]>(`/teams/${teamId}/evidence`, [teamId]);
  const decs = useApi<any[]>(`/teams/${teamId}/decisions`, [teamId]);
  const [items, setItems] = useState<string[]>(["bmc", "segments", "risks", "counter"]);
  const [approve, setApprove] = useState(false);
  const a = useAction();
  const completed = [...(runs.data ?? [])].reverse().find((r) => r.status === "completed");
  const dist = [...EVIDENCE_LEVELS.map((l) => l.key), "unclassified"].map((l) => ({ level: l, count: (ev.data ?? []).filter((e) => e.level === l).length }));
  const IMPORT = [["bmc", "BMC"], ["segments", "고객 세그먼트"], ["market", "목표시장·산업"], ["vp", "가치제안"], ["risks", "핵심 위험가설"], ["counter", "반증 가설 후보"], ["experts", "AI 전문가 의견(사전검토)"], ["interviews", "AI 모의 인터뷰 질문(연습용)"], ["tasks", "2단계 실험 과제"]];
  return (
    <div className="space-y-4">
      <PageHeader tone="s2" title={t("심화검증 대시보드", "Stage 2 dashboard")} sub={t("핵심 가설 → MTC/IUP 실험 → 실제 인터뷰 → 증거 → PSF 판단 순서로 진행합니다.", "")} />
      <S2Notice />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={t("2단계 시작 전 필수 확인", "Prerequisites")} tone="s2">
          {!pre.data ? <Spinner /> : <ul className="space-y-1 text-sm">{pre.data.checks.map((c: any) => <li key={c.key}>{c.ok ? "✅" : "⬜"} {c.ko} {!c.ok && <Link className="text-s2-600 underline" to={`${base}/${c.link === "team" ? "info" : c.link}`}>{t("입력", "Fill")}</Link>}</li>)}</ul>}
          {pre.data && !pre.data.stage1Completed && <p className="mt-2 text-xs text-slate-500">{t("1단계 없이 2단계만 수행할 수 있습니다. 위 항목만 갖추면 됩니다.", "Stage 2 can run without Stage 1.")}</p>}
        </Card>
        <Card title={t("1단계 결과 연계 (교육생 승인 항목만)", "Carry over from Stage 1")} tone="s2">
          {!completed ? <Empty>{t("완료된 1단계 검토가 없습니다.", "No completed Stage 1 run.")}</Empty> : imp.data?.items ? (
            <div className="text-sm">{t("연계 완료", "Imported")}: {imp.data.items.join(", ")} · {String(imp.data.at).slice(0, 10)}<p className="mt-1 text-xs text-slate-500">{t("AI 평가점수와 AI 모의 인터뷰는 실제 증거로 전환되지 않았습니다.", "AI scores/mock interviews were not converted.")}</p></div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-1 text-sm">{IMPORT.map(([k, ko]) => <label key={k}><input type="checkbox" checked={items.includes(k)} onChange={(e) => setItems(e.target.checked ? [...items, k] : items.filter((x) => x !== k))} /> {ko}</label>)}</div>
              <label className="mt-2 block text-sm"><input type="checkbox" checked={approve} onChange={(e) => setApprove(e.target.checked)} /> {t("선택한 항목을 검토했으며 2단계로 가져오는 것을 승인합니다.", "I approve these items.")}</label>
              <Button variant="teal" className="mt-2" disabled={!approve || !items.length} busy={a.busy === "imp"} onClick={async () => { if (await a.run("imp", () => api.post(`/teams/${teamId}/stage2/import`, { runId: completed.id, items, approved: true }), t("연계했습니다.", "Imported."))) { imp.reload(); reload(); } }}>{t("2단계로 가져오기", "Import")}</Button>
            </>
          )}
        </Card>
        <Card title={t("E0~E5 증거 분포", "Evidence distribution")} tone="s2">
          <div className="h-52"><ResponsiveContainer><BarChart data={dist}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="level" /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="count" fill="#14a08a" /></BarChart></ResponsiveContainer></div>
          <div className="text-sm">{t("실제 증거", "Real")} {(ev.data ?? []).length} · {t("지지", "Support")} {(ev.data ?? []).filter((e) => e.direction === "support").length} · {t("반증", "Refute")} {(ev.data ?? []).filter((e) => e.direction === "refute").length}</div>
        </Card>
        <Card title={t("PSF 판단 현황", "PSF decisions")} tone="s2">
          {!decs.data?.length ? <Empty>{t("판단 기록이 없습니다.", "None.")}</Empty> : <ul className="space-y-1 text-sm">{decs.data.map((d) => <li key={d.id}><Badge tone={d.status === "final" ? "green" : d.status === "student_confirmed" ? "s2" : "gray"}>{d.status}</Badge> {d.decision ?? "-"} · {String(d.rationale ?? "").slice(0, 60)}</li>)}</ul>}
          <Link className="mt-2 inline-block text-sm text-s2-600 underline" to={`${base}/s2/psf`}>{t("PSF 판단으로 이동", "Open PSF")}</Link>
        </Card>
      </div>
      <Card title={t("방법론 용어 (강의자료)", "Method glossary")}><table className="tbl"><tbody>{METHOD_GLOSSARY.map((g) => <tr key={g.key}><td className="w-40 font-medium">{g.key}</td><td>{g.ko}</td><td className="text-xs text-slate-500">{g.source}</td></tr>)}</tbody></table></Card>
      <ErrorBox error={a.error} />
    </div>
  );
}

export function Experiments() {
  const { kind = "MTC" } = useParams();
  const { t } = useI18n();
  const { teamId } = useTeam();
  const lk = useTeamLookups(teamId);
  const isSnippet = kind === "IUP_SNIPPET";
  const common = [
    { key: "hypothesisId", ko: t("검증 가설", "Hypothesis"), type: "hypothesis" }, { key: "hypothesisText", ko: t("가설 내용 (직접 입력)", "Hypothesis text"), type: "textarea" },
    { key: "isCritical", ko: t("핵심 가설 여부", "Critical"), type: "checkbox" }, { key: "targetCustomer", ko: t("대상 고객", "Target customer"), type: "text" }, { key: "customerRole", ko: t("고객 역할", "Role"), type: "role" },
    { key: "situation", ko: t("고객 상황", "Situation"), type: "textarea" }, { key: "alternative", ko: t("기존 대안", "Alternative"), type: "textarea" }, { key: "purpose", ko: t("실험 목적", "Purpose"), type: "textarea" },
    { key: "method", ko: t("실험 방법", "Method"), type: "textarea" }, { key: "subjects", ko: t("실험 대상", "Subjects"), type: "text" }, { key: "stimulus", ko: t("제시 자극", "Stimulus"), type: "textarea" },
    { key: "expectedBehavior", ko: t("기대 고객 행동", "Expected behavior"), type: "textarea" },
    { key: "successCriteria", ko: t("성공 판단기준 (실험 전 확정)", "Success criteria (lock before run)"), type: "textarea", required: true },
    { key: "falsificationCriteria", ko: t("반증 조건 (실험 전 확정)", "Falsification (lock before run)"), type: "textarea", required: true },
    { key: "currentEvidence", ko: t("현재 증거", "Current evidence"), type: "textarea" }, { key: "runDate", ko: t("실행 일정", "Run date"), type: "date" },
    { key: "status", ko: t("상태", "Status"), type: "select", options: ["design", "running", "done"] },
    { key: "actualResult", ko: t("실제 결과", "Actual result"), type: "textarea" }, { key: "evidenceIds", ko: t("수집 증거", "Evidence"), type: "evidenceRefs" },
    { key: "learning", ko: t("학습 내용", "Learning"), type: "textarea" }, { key: "result", ko: t("판단 결과", "Result"), type: "select", options: ["Proceed", "Revise", "Pivot", "Insufficient Evidence"] },
    { key: "nextPlan", ko: t("다음 실험", "Next"), type: "textarea" }, { key: "criteriaChangeReason", ko: t("판단기준 변경 사유 (실험 시작 후 변경 시 필수)", "Criteria change reason"), type: "textarea" },
  ];
  const extra = isSnippet
    ? [{ key: "snippetType", ko: t("Snippet 유형", "Snippet type"), type: "select", options: SNIPPET_TYPES }, { key: "demoMinutes", ko: t("시연 시간(분)", "Demo minutes"), type: "number", hint: "기본 3분 이내" }, { key: "demoPurpose", ko: t("시연 목적", "Demo purpose"), type: "textarea" }, { key: "disclosure", ko: t("가상 데이터 고지 문구", "Disclosure"), type: "textarea", hint: DEMO_DISCLOSURE_EXAMPLE }, { key: "observationTargets", ko: t("관찰 대상 행동", "Observation targets"), type: "textarea" }]
    : [{ key: "mtcTarget", ko: t("검증 대상 (MTC)", "MTC target"), type: "select", options: MTC_TARGETS }, { key: "validationType", ko: t("검증 유형", "Validation type"), type: "text" }];
  return (
    <div className="space-y-4">
      <PageHeader tone="s2" title={isSnippet ? "IUP Snippet" : t("MTC 실험", "MTC experiments")} sub={isSnippet ? t("VP 가설 하나만 시험하는 최소 제품 장면. 시연 원칙: ", "") + DEMO_RULES.join(" · ") : t("VP 외 사업모델 캔버스 가설을 시험하는 최소 실험", "")} />
      <Notice tone="warn">{t("성공 판단기준과 반증 조건은 실험 시작 전에 확정해야 하며, 시작 후 변경하면 사유와 이력이 기록됩니다.", "Lock criteria before running; later changes need a reason.")}</Notice>
      <CrudPanel title={isSnippet ? t("Snippet 실험", "Snippet experiments") : t("MTC 실험", "MTC experiments")} path={`/teams/${teamId}/experiments`} tone="s2" fields={[...extra, ...common] as any}
        defaults={{ kind, status: "design" }} toPayload={(v) => ({ ...v, kind })} lookups={{ hypotheses: lk.hypotheses, evidence: lk.evidence }}
        columns={[{ key: "code", label: "ID" }, { key: "hypothesisText", label: t("가설", "Hypothesis"), render: (e) => e.hypothesisText ?? lk.hypotheses.find((h) => h.id === e.hypothesisId)?.statement ?? "-" },
          { key: "successCriteria", label: t("성공 기준", "Success") }, { key: "falsificationCriteria", label: t("반증 조건", "Falsification") },
          { key: "status", label: t("상태", "Status"), render: (e) => <>{e.status} {e.criteriaLocked && <Badge tone="s2">🔒 {t("기준 확정", "Locked")}</Badge>} {e.needsRevalidation && <Badge tone="warn">{t("재검증", "Revalidate")}</Badge>} {(e.criteriaHistory ?? []).length > 0 && <Badge tone="warn">{t("기준 변경", "Changed")} {e.criteriaHistory.length}</Badge>}</> },
          { key: "result", label: t("결과", "Result") }]}
        rowActions={(e, reload) => !e.criteriaLocked && <Button variant="ghost" onClick={async () => { await api.post(`/teams/${teamId}/experiments/${e.id}/lock`, {}).then(reload).catch((x) => alert(x.message)); }}>{t("기준 확정", "Lock")}</Button>}
        onChanged={lk.reload} />
    </div>
  );
}

export function Fits2() {
  const { t, L } = useI18n();
  const { teamId } = useTeam();
  const lk = useTeamLookups(teamId);
  const a = useAction();
  return (
    <div className="space-y-4">
      <PageHeader tone="s2" title={t("4대 Fit 심화검증", "4 Fit deep validation")} sub={t("각 Fit을 실제 증거로 검증합니다. AI 사전검토는 참고용이며 판단 근거가 아닙니다.", "")} />
      <S2Notice />
      <div className="grid gap-3 md:grid-cols-2">{FIT_TYPES.map((f) => <Card key={f.key} title={L(f)}><div className="text-sm"><b>{t("필수 검토", "Required reviews")}</b><List items={[...f.stage2Reviews]} /><div className="mt-1 text-xs text-slate-500">{t("강의자료 기준 증거 범위", "Lecture evidence range")}: {(f as any).lectureEvidenceRange ?? "-"}</div></div></Card>)}</div>
      <CrudPanel title={t("Fit 검증 기록", "Fit records")} path={`/teams/${teamId}/stage2Fits`} tone="s2" lookups={{ hypotheses: lk.hypotheses, evidence: lk.evidence }}
        fields={[{ key: "fit", ko: "Fit", type: "select", options: ["CPF", "CGF", "PSF", "GSF"], required: true }, { key: "status", ko: t("검증 상태", "Status"), type: "select", options: ["검증 중", "지지됨", "반증됨", "부분 지지", "증거 부족"] },
          { key: "supportIds", ko: t("지지 증거", "Supporting evidence"), type: "evidenceRefs" }, { key: "refuteIds", ko: t("반증 증거", "Refuting evidence"), type: "evidenceRefs" },
          { key: "missing", ko: t("부족한 증거", "Missing"), type: "textarea" }, { key: "nextExperiment", ko: t("다음 검증 활동", "Next"), type: "textarea" }, { key: "judgement", ko: t("최종 판단 (교육생)", "Judgement"), type: "textarea" }] as any}
        columns={[{ key: "fit", label: "Fit" }, { key: "status", label: t("상태", "Status") }, { key: "supportIds", label: t("지지", "Support"), render: (f) => f.supportIds?.length ?? 0 }, { key: "refuteIds", label: t("반증", "Refute"), render: (f) => f.refuteIds?.length ?? 0 }, { key: "judgement", label: t("판단", "Judgement") },
          { key: "aiPreReview", label: t("AI 사전검토", "AI pre-review"), render: (f) => f.aiPreReview ? <details><summary className="cursor-pointer text-violet-700">{t("보기", "View")}</summary><p className="whitespace-pre-wrap text-xs">{f.aiPreReview}</p></details> : "-" }]}
        rowActions={(f, reload) => <Button variant="ghost" busy={a.busy === f.id} onClick={async () => { if (await a.run(f.id, () => api.post(`/teams/${teamId}/stage2Fits/${f.id}/prereview`, {}))) reload(); }}>{t("AI 사전검토", "AI pre-review")}</Button>} />
      <ErrorBox error={a.error} />
    </div>
  );
}

export function Stakeholders() {
  const { t, L } = useI18n();
  const { teamId, team } = useTeam();
  const map = useApi<any[]>(`/teams/${teamId}/stakeholder-map`, [teamId]);
  const market = (["B2C", "B2B", "B2G"].includes(team.businessType) ? team.businessType : "B2B") as "B2C" | "B2B" | "B2G";
  const roles = stakeholderRolesFor(market);
  return (
    <div className="space-y-4">
      <PageHeader tone="s2" title={t("이해관계자 지도", "Stakeholder map")} sub={t("문제 경험자와 의사결정자를 구분하고, 검증하지 않은 핵심 이해관계자를 확인합니다.", "")} />
      <Card title={`${market} ${t("역할별 검증 현황", "coverage")}`} tone="s2">
        {!map.data ? <Spinner /> : (
          <div className="grid gap-2 md:grid-cols-3">{roles.map((r) => { const rows = map.data!.filter((s) => s.role === r.ko || s.role === r.key); const iv = rows.reduce((a, s) => a + s.interviewed, 0); return (
            <div key={r.key} className={`rounded-lg border p-3 text-sm ${iv ? "border-s2-500 bg-s2-50" : "border-dashed border-orange-300 bg-orange-50"}`}>
              <div className="font-semibold">{L(r)}</div><div className="text-xs text-slate-500">{r.lens}</div>
              <div className="mt-1">{t("등록", "Registered")} {rows.length} · {t("인터뷰", "Interviewed")} {iv} · {t("증거", "Evidence")} {rows.reduce((a, s) => a + s.evidenceCount, 0)}</div>
              {!iv && <Badge tone="warn">{t("미검증 이해관계자", "Not validated")}</Badge>}
            </div>
          ); })}</div>
        )}
      </Card>
      <CrudPanel title={t("이해관계자 목록", "Stakeholders")} path={`/teams/${teamId}/stakeholders`} tone="s2" defaults={{ market }} onChanged={map.reload} lookups={{ businessType: market }}
        fields={[{ key: "market", ko: t("시장 유형", "Market"), type: "select", options: ["B2C", "B2B", "B2G"] }, { key: "role", ko: t("역할", "Role"), type: "role", required: true }, { key: "title", ko: t("직책·명칭", "Title"), type: "text" },
          { key: "segment", ko: t("세그먼트", "Segment"), type: "text" }, { key: "problemExperience", ko: t("문제 경험", "Problem experience"), type: "textarea" }, { key: "expectedValue", ko: t("기대 가치", "Expected value"), type: "textarea" },
          { key: "purchaseInfluence", ko: t("구매 영향력 (0-5)", "Influence"), type: "number" }, { key: "priority", ko: t("인터뷰 우선순위 (0-5)", "Priority"), type: "number" },
          { key: "budgetAuthority", ko: t("예산 권한", "Budget authority"), type: "checkbox" }, { key: "approvalAuthority", ko: t("승인 권한", "Approval authority"), type: "checkbox" }, { key: "vetoAuthority", ko: t("거부 권한", "Veto"), type: "checkbox" }, { key: "note", ko: t("메모", "Note"), type: "textarea" }] as any}
        columns={[{ key: "role", label: t("역할", "Role") }, { key: "title", label: t("직책", "Title") }, { key: "purchaseInfluence", label: t("영향력", "Influence") }, { key: "auth", label: t("권한", "Authority"), render: (s) => [s.budgetAuthority && "예산", s.approvalAuthority && "승인", s.vetoAuthority && "거부"].filter(Boolean).join("·") || "-" }, { key: "priority", label: t("우선순위", "Priority") }]} />
    </div>
  );
}

export function InterviewDesign() {
  const { t } = useI18n();
  const { teamId, base, team } = useTeam();
  const a = useAction();
  const [p1, setP1] = useState<any>(null);
  const [qs, setQs] = useState("");
  const [kind, setKind] = useState<"pre" | "post">("pre");
  const [p2, setP2] = useState<any>(null);
  const localFlags = qs.split("\n").filter((q) => q.trim()).map((q) => ({ q, flags: BAD_QUESTION_PATTERNS.filter((p) => new RegExp(p.pattern, "i").test(q)).map((p) => p.ko) }));
  return (
    <div className="space-y-4">
      <PageHeader tone="s2" title={t("인터뷰 설계", "Interview design")} sub={t("가설 공식 → 대상 선정 → 질문지 → 시연 원칙 → 마무리 질문", "")}
        actions={<><Link to={`${base}/s2/worksheets/A`}><Button variant="secondary">Worksheet A</Button></Link><Link to={`${base}/s2/worksheets/C`}><Button variant="secondary">Worksheet C</Button></Link><Link to={`${base}/s2/worksheets/card`}><Button variant="secondary">{t("PSF 인터뷰 설계 카드", "PSF card")}</Button></Link></>} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={<span>P1 · {t("PSF 핵심 가설 초안", "Hypothesis drafts")} <Badge tone="yellow">{t("황색: 제한적 AI 지원", "Yellow")}</Badge></span>} tone="s2"
          actions={<Button variant="teal" busy={a.busy === "p1"} onClick={async () => { const r = await a.run("p1", () => api.post(`/teams/${teamId}/stage2/p1`, {})); if (r) setP1(r); }}>{t("AI 가설 초안 생성", "Draft hypotheses")}</Button>}>
          <p className="text-xs text-slate-500">[고객]은 [상황]에서 [문제]를 [현재 대안]으로 해결하며, [검증 장면]을 보면 [구체적인 행동]을 할 것이다</p>
          {p1?.hypotheses?.map((h: any, i: number) => (
            <div key={i} className="mt-2 rounded border border-violet-200 bg-violet-50 p-2 text-sm">
              <p>{h.statement}</p><p className="text-xs">{t("반증 조건", "Falsification")}: {h.falsification} · {t("현재 증거", "Evidence")}: {h.currentEvidence || "없음"}</p>
              <Button variant="secondary" className="mt-1" onClick={async () => { await a.run("reg" + i, () => api.post(`/teams/${teamId}/hypotheses`, { statement: h.statement.replace(/^\[AI 가설\]\s*/, ""), falsificationCondition: h.falsification, isCritical: true, origin: "ai_suggestion", stage: 2, fit: "PSF" }), t("가설로 등록했습니다. 가설 관리에서 수정하세요.", "Registered.")); }}>{t("검토 후 가설로 등록", "Register as hypothesis")}</Button>
            </div>
          ))}
        </Card>
        <Card title={<span>P2 · {t("질문 점검", "Question check")}</span>} tone="s2">
          <div className="mb-2 flex gap-2 text-sm"><label><input type="radio" checked={kind === "pre"} onChange={() => setKind("pre")} /> {t("제시 전 문제 질문 (적색: AI 대신 작성 금지)", "Pre-demo (red)")}</label><label><input type="radio" checked={kind === "post"} onChange={() => setKind("post")} /> {t("제시 후 확인 질문 (황색)", "Post-demo (yellow)")}</label></div>
          <textarea className="input min-h-[140px]" value={qs} onChange={(e) => setQs(e.target.value)} placeholder={t("교육생이 직접 작성한 질문을 한 줄에 하나씩", "Your questions, one per line")} />
          {localFlags.some((f) => f.flags.length) && <div className="mt-1 text-xs text-orange-700">{localFlags.filter((f) => f.flags.length).map((f) => <div key={f.q}>⚠ {f.q} — {f.flags.join(", ")}</div>)}</div>}
          <div className="mt-2 flex gap-2">
            <Button variant="teal" disabled={!qs.trim()} busy={a.busy === "p2"} onClick={async () => { const r = await a.run("p2", () => api.post(`/teams/${teamId}/stage2/p2`, { questions: qs.split("\n").map((x) => x.trim()).filter((x) => x.length > 1), kind })); if (r) setP2(r); }}>{t("AI 점검", "AI check")}</Button>
            <Button variant="ghost" onClick={async () => { await a.run("red", () => api.post(`/teams/${teamId}/stage2/ai-write-pre-questions`, {})); }}>{t("AI가 질문을 대신 작성", "Let AI write questions")}</Button>
          </div>
          {p2 && <div className="mt-2 space-y-1 text-sm"><Notice tone="ai">{p2.notice}</Notice><p>{p2.summary}</p>{p2.checks.map((c: any, i: number) => <div key={i} className="rounded border p-2"><b>{c.question}</b><div className="text-xs">{(c.issues ?? []).join(", ")} — {c.problem}</div><div className="text-xs text-s2-700">→ {c.direction}</div></div>)}{p2.postDemoDrafts?.length > 0 && <div><b>{t("시연 후 질문 초안", "Post-demo drafts")}</b> <AIBadge /><List items={p2.postDemoDrafts} /></div>}</div>}
        </Card>
      </div>
      <ErrorBox error={a.error} />
      <div className="grid gap-4 md:grid-cols-3">
        <Card title={t("인터뷰 진행 순서", "Interview order")}><ol className="list-decimal pl-5 text-sm">{INTERVIEW_ORDER.map((x) => <li key={x}>{x}</li>)}</ol></Card>
        <Card title={t("MVP·Snippet 시연 원칙", "Demo rules")}><List items={DEMO_RULES} /><p className="mt-2 text-xs text-slate-500">{t("고지 예시", "Disclosure")}: {DEMO_DISCLOSURE_EXAMPLE}</p></Card>
        <Card title={t("마무리·의사결정 질문", "Closing questions")}><List items={[...CLOSING_QUESTIONS, ...(team.businessType === "B2C" ? [] : [DECISION_STRUCTURE_QUESTION + " (B2B·B2G)"])]} /></Card>
      </div>
    </div>
  );
}

export function RealInterviews() {
  const { t } = useI18n();
  const { teamId, team } = useTeam();
  const lk = useTeamLookups(teamId);
  const a = useAction();
  const [p4, setP4] = useState<any>(null);
  const [sel, setSel] = useState<string[]>([]);
  const toPayload = (v: any) => ({ ...v, observations: Object.fromEntries(OBSERVATION_SIX.map((o) => [o.key, v[`obs_${o.key}`] ?? v.observations?.[o.key] ?? ""])), followups: (v.followupsText ?? "").split("\n").filter((l: string) => l.trim()).map((l: string) => { const [type, state, date, note] = l.split("|").map((x) => x.trim()); return { type, state: (FOLLOWUP_STATES.map((s) => s.key) as string[]).includes(state) ? state : "requested", date, note }; }) });
  return (
    <div className="space-y-4">
      <PageHeader tone="s2" title={t("실제 고객 인터뷰", "Real customer interviews")} sub={t("실제 고객과 수행한 인터뷰만 기록합니다. 말(발언)과 행동(관찰·과거 행동)을 분리하고, 동의 여부를 반드시 확인하세요.", "")} />
      <Notice tone="warn">{t("개인정보는 비식별화하여 입력하세요(이름 대신 역할·조직 유형). 동의를 받지 않은 발언은 증거로 등록할 수 없습니다.", "De-identify; consent is required.")}</Notice>
      <CrudPanel title={<span>{t("인터뷰 기록 (Worksheet D)", "Interview records")} <RealBadge /></span>} path={`/teams/${teamId}/realInterviews`} tone="s2" lookups={{ hypotheses: lk.hypotheses, businessType: team.businessType }} toPayload={toPayload}
        fields={[{ key: "date", ko: t("인터뷰 일시", "Date"), type: "date", required: true }, { key: "role", ko: t("고객 역할", "Role"), type: "role", required: true }, { key: "orgType", ko: t("조직 유형", "Org type"), type: "text" }, { key: "segment", ko: t("세그먼트", "Segment"), type: "text" },
          { key: "interviewer", ko: t("진행자", "Interviewer"), type: "text" }, { key: "consent", ko: t("기록·활용 동의 확인", "Consent obtained"), type: "checkbox", required: true }, { key: "consentNote", ko: t("동의 방식", "Consent note"), type: "text" },
          { key: "quotes", ko: t("고객 발언 (말) — 원문 그대로", "Quotes (verbatim)"), type: "list" }, { key: "pastBehaviors", ko: t("과거 행동 진술", "Past behaviors"), type: "list", hint: "최근에 실제로 한 일" },
          { key: "observedBehaviors", ko: t("관찰된 행동", "Observed behaviors"), type: "list" },
          { key: "demoShown", ko: t("MVP·Snippet 시연함", "Demo shown"), type: "checkbox" }, { key: "problemMinutes", ko: t("문제 확인 시간(분)", "Problem minutes"), type: "number" }, { key: "demoMinutes", ko: t("시연 시간(분)", "Demo minutes"), type: "number" },
          ...OBSERVATION_SIX.map((o) => ({ key: `obs_${o.key}`, ko: `${t("관찰", "Obs")}: ${o.ko}`, type: "textarea", hint: o.hint })),
          { key: "followupsText", ko: t("후속 행동 (한 줄에: 유형 | requested/promised/scheduled/done | 날짜 | 메모)", "Follow-ups"), type: "textarea", hint: FOLLOWUP_TYPES.join(", ") },
          { key: "source", ko: t("기록 출처 (녹취·메모 위치)", "Source"), type: "text" }, { key: "notes", ko: t("메모", "Notes"), type: "textarea" }] as any}
        defaults={{ consent: false, demoShown: false, date: new Date().toISOString().slice(0, 10) }}
        columns={[{ key: "sel", label: "P4", render: (i) => <input type="checkbox" checked={sel.includes(i.id)} onChange={(e) => setSel(e.target.checked ? [...sel, i.id] : sel.filter((x) => x !== i.id))} /> },
          { key: "date", label: t("일시", "Date") }, { key: "role", label: t("역할", "Role") }, { key: "quotes", label: t("발언", "Quotes"), render: (i) => <List items={i.quotes} /> }, { key: "pastBehaviors", label: t("과거 행동", "Past"), render: (i) => <List items={i.pastBehaviors} /> },
          { key: "followups", label: t("후속 행동", "Follow-ups"), render: (i) => (i.followups ?? []).map((f: any, k: number) => <div key={k}><Badge tone={f.state === "done" ? "green" : "gray"}>{FOLLOWUP_STATES.find((s) => s.key === f.state)?.ko}</Badge> {f.type}</div>) },
          { key: "consent", label: t("동의", "Consent"), render: (i) => (i.consent ? "✅" : "❌") }, { key: "warnings", label: "", render: (i) => (i.warnings ?? []).map((w: string) => <div key={w} className="text-xs text-orange-700">⚠ {w}</div>) }]} />
      <Card title={<span>P4 · {t("실제 인터뷰 기록 분석", "Analyze real records")} <Badge tone="yellow">{t("황색", "Yellow")}</Badge></span>} tone="s2"
        actions={<Button variant="teal" disabled={!sel.length} busy={a.busy === "p4"} onClick={async () => { const r = await a.run("p4", () => api.post(`/teams/${teamId}/stage2/p4`, { interviewIds: sel })); if (r) { setP4(r); lk.reload(); } }}>{t("선택한 기록 분석", "Analyze selected")} ({sel.length})</Button>}>
        <p className="text-sm text-slate-600">{t("등록된 실제 기록만 분석합니다. AI는 증거를 만들거나 등급을 확정하지 않으며, 인용문은 원문과 대조 검증됩니다.", "Only registered real records; quotes are verified against originals.")}</p>
        <ErrorBox error={a.error} />
        {p4 && <div className="mt-2 grid gap-3 text-sm md:grid-cols-2"><AIBadge />{p4.unverifiedQuotes > 0 && <Notice tone="warn">{t("원문에서 확인되지 않은 인용", "Unverified quotes")} {p4.unverifiedQuotes}{t("건은 제외되었습니다.", " removed.")}</Notice>}
          {([["facts", "사실"], ["patterns", "패턴"], ["interpretation", "해석 (AI)"], ["observedBehaviors", "관찰 행동"], ["reportedPastBehaviors", "과거 행동 진술"], ["missingInformation", "부족한 정보"]] as [string, string][]).map(([k, ko]) => <div key={k}><b>{ko}</b><List items={p4[k]} /></div>)}
        </div>}
      </Card>
    </div>
  );
}

export function EvidencePage() {
  const { t, L } = useI18n();
  const { teamId, canInstruct } = useTeam();
  const lk = useTeamLookups(teamId);
  const iv = useApi<any[]>(`/teams/${teamId}/realInterviews`, [teamId]);
  const exps = useApi<any[]>(`/teams/${teamId}/experiments`, [teamId]);
  const [comment, setComment] = useState<any>(null);
  const a = useAction();
  return (
    <div className="space-y-4">
      <PageHeader tone="s2" title={t("증거관리", "Evidence")} sub={t("실제 인터뷰·실험·증빙자료와 연결된 증거만 등록할 수 있습니다. AI 모의 인터뷰, AI 의견, 교육용 가상 사례, 미검증 가정은 증거가 아닙니다.", "")} />
      <Notice tone="info">{L(EVIDENCE_LEVEL_NOTICE)}</Notice>
      <Card title={t("E0~E5 기준 (강의자료 확인 범위)", "E0–E5 scale")}><table className="tbl"><tbody>{EVIDENCE_LEVELS.map((l) => <tr key={l.key}><td className="w-12 font-bold">{l.key}</td><td>{L(l)} {!l.confirmed && <Badge tone="warn">{t("확인 필요", "TBD")}</Badge>}</td><td className="text-xs text-slate-500">{l.source}</td></tr>)}</tbody></table></Card>
      <CrudPanel title={<span>{t("실제 증거 목록", "Real evidence")} <RealBadge /></span>} path={`/teams/${teamId}/evidence`} tone="s2" onChanged={lk.reload}
        fields={[{ key: "type", ko: t("증거 유형", "Type"), type: "select", options: EVIDENCE_TYPES.map((e) => e.key), required: true, hint: EVIDENCE_TYPES.map((e) => `${e.key}=${e.ko}`).join(", ") },
          { key: "direction", ko: t("방향", "Direction"), type: "select", options: ["support", "refute", "neutral"], required: true }, { key: "hypothesisId", ko: t("관련 가설", "Hypothesis"), type: "hypothesis" },
          { key: "interviewId", ko: t("실제 인터뷰 기록", "Interview"), type: "select", options: (iv.data ?? []).map((i) => i.id), hint: (iv.data ?? []).map((i) => `${i.id.slice(0, 6)}=${i.date} ${i.role}`).join(" / ") },
          { key: "experimentId", ko: t("실험", "Experiment"), type: "select", options: (exps.data ?? []).map((e) => e.id), hint: (exps.data ?? []).map((e) => `${e.id.slice(0, 6)}=${e.code}`).join(" / ") },
          { key: "customerRole", ko: t("고객 역할", "Role"), type: "role" }, { key: "occurredAt", ko: t("발생 일시", "When"), type: "date" }, { key: "source", ko: t("출처 설명", "Source"), type: "text" },
          { key: "quote", ko: t("고객 발언 (원문)", "Quote"), type: "textarea" }, { key: "observedBehavior", ko: t("관찰 행동", "Observed behavior"), type: "textarea" }, { key: "pastBehavior", ko: t("과거 행동", "Past behavior"), type: "textarea" },
          { key: "consent", ko: t("고객 동의 확인 (비식별화)", "Consent"), type: "checkbox" }, { key: "level", ko: t("증거 수준 (임시 분류)", "Level (provisional)"), type: "evidenceLevel" },
          { key: "strength", ko: t("증거 강도", "Strength"), type: "select", options: ["normal", "strong"] }, { key: "studentInterpretation", ko: t("교육생 해석", "Interpretation"), type: "textarea" }] as any}
        defaults={{ direction: "support", consent: false, level: "unclassified", strength: "normal" }} lookups={{ hypotheses: lk.hypotheses }}
        columns={[{ key: "code", label: "ID" }, { key: "type", label: t("유형", "Type"), render: (e) => EVIDENCE_TYPES.find((x) => x.key === e.type)?.ko ?? e.type },
          { key: "direction", label: t("방향", "Direction"), render: (e) => <Badge tone={e.direction === "support" ? "green" : e.direction === "refute" ? "red" : "gray"}>{dirLabel(e.direction)}</Badge> },
          { key: "level", label: t("수준", "Level"), render: (e) => <>{e.level}{e.levelProvisional !== false && e.level !== "unclassified" && <span className="text-xs text-slate-400"> ({t("임시", "prov.")})</span>}{e.aiLevelSuggestion && <div className="text-xs text-violet-700">AI {t("제안", "suggests")}: {e.aiLevelSuggestion}</div>}</> },
          { key: "quote", label: t("내용", "Content"), render: (e) => e.quote ?? e.observedBehavior ?? e.pastBehavior ?? e.source },
          { key: "instructorComment", label: t("인스트럭터", "Instructor"), render: (e) => e.instructorComment ?? "-" }]}
        rowActions={(e) => canInstruct && <Button variant="ghost" onClick={() => setComment({ id: e.id, comment: e.instructorComment ?? "", level: e.level })}>{t("의견·등급 확정", "Comment/level")}</Button>} />
      <Modal open={Boolean(comment)} onClose={() => setComment(null)} title={t("인스트럭터 의견", "Instructor comment")}>
        {comment && <><Field label={t("의견", "Comment")}><textarea className="input" value={comment.comment} onChange={(e) => setComment({ ...comment, comment: e.target.value })} /></Field>
          <Field label={t("증거 수준 확정", "Confirm level")}><select className="input" value={comment.level} onChange={(e) => setComment({ ...comment, level: e.target.value })}>{[...EVIDENCE_LEVELS.map((l) => l.key), "unclassified"].map((l) => <option key={l}>{l}</option>)}</select></Field>
          <Button className="mt-3" busy={a.busy === "c"} onClick={async () => { if (await a.run("c", () => api.post(`/teams/${teamId}/evidence/${comment.id}/instructor-comment`, { comment: comment.comment, level: comment.level }), t("저장했습니다.", "Saved."))) { setComment(null); lk.reload(); location.reload(); } }}>{t("저장", "Save")}</Button></>}
      </Modal>
      <ErrorBox error={a.error} />
    </div>
  );
}
