import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BMC_BLOCKS, EXPERT_ROLES, FIT_TYPES, READINESS_LEVELS, READINESS_NOTICE, STAGE1_DECISIONS } from "@shared/constants";
import { CrudPanel } from "../components/CrudPanel";
import { PageHeader } from "../components/Layout";
import { AIBadge, Badge, Button, Card, Empty, ErrorBox, List, Notice, Spinner, useAction } from "../components/ui";
import { api } from "../lib/api";
import { useApi } from "../lib/hooks";
import { useI18n } from "../lib/i18n";
import { useTeam } from "../lib/team";
import { AIQuickSetup } from "./Common";

const STEPS = [["market", "AI 시장 전문가"], ["industry", "AI 산업 전문가"], ["customer", "AI 고객 전문가"], ["falsification", "AI 반증 전문가"], ["blocks", "BMC 영역별 검토"], ["fits", "4대 Fit 평가"], ["mentor", "AI 멘토 종합"]] as const;

export function useLatestRun(teamId: string) {
  const runs = useApi<any[]>(`/teams/${teamId}/stage1/runs`, [teamId]);
  const list = runs.data ?? [];
  return { runs, latest: list.at(-1) ?? null, completed: [...list].reverse().find((r) => r.status === "completed") ?? null };
}

export function AiNotice() {
  const { t } = useI18n();
  return <Notice tone="ai">{t("본 결과는 AI 기반 사전검토 결과이며 실제 고객 및 시장 검증 결과를 의미하지 않습니다. AI 점수는 실제 증거로 전환되지 않습니다.", "AI pre-review only — not real customer or market validation.")}</Notice>;
}

export function Stage1Dashboard() {
  const { t, L } = useI18n();
  const { teamId, team, base, reload: reloadTeam } = useTeam();
  const { runs, latest } = useLatestRun(teamId);
  const [progress, setProgress] = useState<Record<string, "run" | "ok" | "err">>({});
  const [errs, setErrs] = useState<string[]>([]);
  const a = useAction();
  const runAll = async (resume?: any) => {
    setErrs([]);
    let run = resume;
    if (!run) { run = await a.run("start", () => api.post(`/teams/${teamId}/stage1/runs`, {})); if (!run) return; }
    for (const [k] of STEPS) {
      if (resume && ((k === "blocks" && resume.blockReviews) || (k === "fits" && resume.fits) || (k === "mentor" && resume.status === "completed") || resume.experts?.[k])) { setProgress((p) => ({ ...p, [k]: "ok" })); continue; }
      setProgress((p) => ({ ...p, [k]: "run" }));
      try {
        const url = ["market", "industry", "customer", "falsification"].includes(k) ? `expert/${k}` : k;
        await api.post(`/teams/${teamId}/stage1/runs/${run.id}/${url}`, {});
        setProgress((p) => ({ ...p, [k]: "ok" }));
      } catch (e: any) {
        setProgress((p) => ({ ...p, [k]: "err" })); setErrs((x) => [...x, `${k}: ${e.message}`]);
        if (k === "mentor" || k === "fits") break;
      }
    }
    runs.reload(); reloadTeam();
  };
  return (
    <div className="space-y-4">
      <AIQuickSetup fullLink={`${base}/ai`} />
      <PageHeader tone="s1" title={t("기본검증 대시보드", "Stage 1 dashboard")} sub={t("AI 시장·산업·고객·반증 전문가와 AI 멘토가 현재 BMC 버전을 사전검토합니다.", "AI experts pre-review the current BMC version.")}
        actions={<><Button busy={a.busy === "start"} disabled={!team.currentBmcVersionId} onClick={() => runAll()}>{t("새 AI 사전검토 실행", "Run AI pre-review")}</Button>
          {latest && latest.status !== "completed" && <Button variant="secondary" onClick={() => runAll(latest)}>{t("중단된 검토 이어서 실행", "Resume")}</Button>}</>} />
      <AiNotice />
      {!team.currentBmcVersionId && <Notice tone="warn">{t("저장된 BMC 버전이 없습니다.", "No BMC version.")} <Link className="underline" to={`${base}/bmc`}>{t("BMC 등록", "Add BMC")}</Link></Notice>}
      <ErrorBox error={a.error} />
      {Object.keys(progress).length > 0 && (
        <Card title={t("진행 상황", "Progress")}>
          <ol className="grid gap-1 text-sm md:grid-cols-4">{STEPS.map(([k, ko]) => <li key={k}>{progress[k] === "ok" ? "✓" : progress[k] === "run" ? "⏳" : progress[k] === "err" ? "✗" : "○"} {ko}</li>)}</ol>
          {errs.map((e) => <div key={e} className="mt-1 text-sm text-rose-700">{e}</div>)}
          {errs.length > 0 && <p className="mt-1 text-xs text-slate-500">{t("실패한 단계는 '중단된 검토 이어서 실행'으로 다시 시도할 수 있습니다. 성공한 결과는 저장되어 있습니다.", "Resume to retry failed steps.")}</p>}
        </Card>
      )}
      {runs.loading && !runs.data ? <Spinner /> : !latest ? <Empty>{t("아직 수행한 1단계 검토가 없습니다.", "No runs yet.")}</Empty> : (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            <Card title={t("AI 사전진단 종합점수", "AI pre-diagnosis score")} tone="s1">
              <div className="text-4xl font-bold text-s1-700">{latest.weightedScore ?? t("평가불가", "N/A")}</div>
              {latest.weightedScore == null && latest.partialScore != null && <div className="text-sm text-slate-600">{t("평가 가능 Fit 기준 부분점수", "Partial score")}: {latest.partialScore}</div>}
              <div className="mt-1 text-xs text-slate-500">{t("검증 BMC", "BMC")}: {latest.bmcLabel} · {t("평가기준", "Rubric")} {latest.rubricVersion ?? "-"} {latest.needsRevalidation && <Badge tone="warn">{t("재검증 필요", "Revalidate")}</Badge>}</div>
            </Card>
            <Card title={t("AI 판단 제안", "AI decision suggestion")} tone="s1">
              {latest.decision ? <><div className="text-lg font-semibold">{L(STAGE1_DECISIONS.find((d) => d.key === latest.decision.suggestion))}</div><p className="mt-1 text-sm">{latest.decision.rationale}</p><p className="mt-1 text-xs text-slate-500">{latest.decision.limitations}</p></> : <span className="text-slate-400">-</span>}
            </Card>
            <Card title={t("상태", "Status")} tone="s1">
              <div className="text-sm">{latest.status === "completed" ? t("완료", "Completed") : t("진행 중", "Running")} {latest.confirmed && <Badge tone="green">{t("교육생 확인", "Confirmed")}</Badge>}</div>
              {latest.status === "completed" && !latest.confirmed && <Button className="mt-2" variant="secondary" onClick={async () => { if (await a.run("cf", () => api.post(`/teams/${teamId}/stage1/runs/${latest.id}/confirm`, {}), t("검토 결과를 확인했습니다.", "Confirmed."))) runs.reload(); }}>{t("검토 결과 확인", "Confirm review")}</Button>}
              <Link className="mt-2 block text-sm text-s1-600 underline" to={`${base}/reports/stage1`}>{t("1단계 보고서 생성", "Create Stage 1 report")}</Link>
            </Card>
          </div>
          {latest.blockReviews && (
            <Card title={<span>{t("BMC 영역별 검토", "Block reviews")} <AIBadge /></span>}>
              <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{t("영역", "Block")}</th><th>{t("핵심 가설", "Core hypothesis")}</th><th>{t("논리적 타당성", "Validity")}</th><th>{t("위험요인", "Risks")}</th><th>{t("부족 정보", "Missing")}</th><th>{t("AI 개선 제안", "AI suggestion")}</th><th>{t("검증 방법", "Validation")}</th></tr></thead>
                <tbody>{latest.blockReviews.map((b: any) => <tr key={b.block}><td className="font-medium">{L(BMC_BLOCKS.find((x) => x.key === b.block))}</td><td>{b.coreHypothesis}</td><td>{b.logicalValidity}</td><td><List items={b.risks} /></td><td><List items={b.missing} /></td><td>{b.aiSuggestion}</td><td><List items={b.validationMethods} /></td></tr>)}</tbody></table></div>
            </Card>
          )}
          {latest.improvementPlan && <Card title={t("개선 실행계획 · 2단계 권고", "Action plan · Stage 2 recommendations")}><div className="grid gap-3 text-sm md:grid-cols-2"><div><b>{t("실행계획", "Plan")}</b><List items={latest.improvementPlan} /></div><div><b>{t("2단계 권고", "Stage 2")}</b><List items={latest.stage2Recommendations} /></div></div></Card>}
          <Card title={t("검토 이력", "Run history")}>
            <table className="tbl"><thead><tr><th>{t("일시", "When")}</th><th>BMC</th><th>{t("점수", "Score")}</th><th>{t("상태", "Status")}</th></tr></thead>
              <tbody>{[...(runs.data ?? [])].reverse().map((r) => <tr key={r.id}><td>{String(r.createdAt).slice(0, 16).replace("T", " ")}</td><td>{r.bmcLabel}</td><td>{r.weightedScore ?? "-"}</td><td>{r.status === "completed" ? t("완료", "Completed") : r.status === "running" ? t("진행 중", "Running") : r.status}</td></tr>)}</tbody></table>
          </Card>
        </>
      )}
    </div>
  );
}

export function ExpertView({ review }: { review: any }) {
  const { t } = useI18n();
  if (!review) return <Empty>{t("아직 이 전문가의 검토 결과가 없습니다. 기본검증 대시보드에서 실행하세요.", "No review yet.")}</Empty>;
  const S = ([k, ko]: [string, string]) => <div key={k}><b>{ko}</b><List items={review[k]} /></div>;
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap gap-2"><AIBadge /><Badge>{review.provider}/{review.model}</Badge><Badge>{review.promptVersion}</Badge><span className="text-xs text-slate-500">{String(review.createdAt).slice(0, 16)}</span></div>
      {review.hypothesis && <p><b>{t("검토 대상 가설", "Hypothesis")}:</b> {review.hypothesis}</p>}
      <p className="whitespace-pre-wrap">{review.reviewResult}</p>
      <div className="grid gap-3 md:grid-cols-2">
        {([["strengths", "핵심 강점"], ["weaknesses", "핵심 취약점"], ["verifiedFacts", "검증된 사실 (출처 있음)"], ["aiInferences", "AI 추론 (검증 필요)"], ["falsifiability", "반증 가능성"], ["missingInformation", "부족한 정보"], ["improvementSuggestions", "개선 제안"], ["additionalQuestions", "추가 검증 질문"], ["followupExperiments", "후속 실험"], ["references", "참고 출처"]] as [string, string][]).map(S)}
      </div>
      {review.extra?.focusFindings?.length > 0 && <div><b>{t("역할별 중점 검토", "Focus findings")}</b><table className="tbl mt-1"><tbody>{review.extra.focusFindings.map((f: any, i: number) => <tr key={i}><td className="w-48 font-medium">{f.topic}</td><td>{f.finding}</td></tr>)}</tbody></table></div>}
    </div>
  );
}

export function ExpertPage() {
  const { role = "market" } = useParams();
  const { t, L } = useI18n();
  const { teamId } = useTeam();
  const { runs, latest } = useLatestRun(teamId);
  const models = useApi<any[]>("/ai/models");
  const [sel, setSel] = useState<string[]>([]);
  const a = useAction();
  const meta = EXPERT_ROLES.find((r) => r.key === role);
  const cmp = latest?.multiCompare?.find((c: any) => c.role === role);
  return (
    <div className="space-y-4">
      <PageHeader tone="s1" title={L(meta)} sub={(meta as any)?.focus?.join(" · ")}
        actions={latest && <Button busy={a.busy === "re"} onClick={async () => { if (await a.run("re", () => api.post(`/teams/${teamId}/stage1/runs/${latest.id}/expert/${role}`, {}), t("다시 검토했습니다.", "Re-run done."))) runs.reload(); }}>{t("이 전문가 다시 검토", "Re-run")}</Button>} />
      <AiNotice />
      <ErrorBox error={a.error} />
      <Card tone="s1">{runs.loading && !runs.data ? <Spinner /> : <ExpertView review={latest?.experts?.[role]} />}</Card>
      {latest && (
        <Card title={t("다중 AI 비교검증", "Multi-AI comparison")}>
          <p className="mb-2 text-sm text-slate-600">{t("2~3개 모델을 선택해 같은 관점으로 검토하고 공통점·차이점을 비교합니다.", "Pick 2–3 models to compare.")}</p>
          <div className="flex flex-wrap gap-2">{(models.data ?? []).map((m) => { const k = `${m.provider}|${m.id}`; return <label key={k} className="flex items-center gap-1 rounded border px-2 py-1 text-sm"><input type="checkbox" checked={sel.includes(k)} onChange={(e) => setSel(e.target.checked ? [...sel, k].slice(-3) : sel.filter((x) => x !== k))} />{m.provider} · {m.label}</label>; })}</div>
          <Button className="mt-2" disabled={sel.length < 2} busy={a.busy === "cmp"} onClick={async () => { if (await a.run("cmp", () => api.post(`/teams/${teamId}/stage1/runs/${latest.id}/compare/${role}`, { models: sel.map((s) => { const [provider, model] = s.split("|"); return { provider, model }; }) }))) runs.reload(); }}>{t("비교 실행", "Compare")}</Button>
          {cmp && (
            <div className="mt-3 space-y-2 text-sm">
              <div className="grid gap-3 md:grid-cols-2"><div><b>{t("공통 의견", "Common")}</b><List items={cmp.common} /></div><div><b>{t("서로 다른 의견", "Differences")}</b><List items={cmp.differences} /></div></div>
              <div className="grid gap-3 md:grid-cols-3">{cmp.reviews.map((r: any, i: number) => <div key={i} className="rounded border p-2"><Badge>{r.provider}/{r.model}</Badge><p className="mt-1">{r.reviewResult}</p></div>)}</div>
              {cmp.errors?.length > 0 && <Notice tone="warn">{cmp.errors.join(" / ")}</Notice>}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

export function FitsPage() {
  const { t, L } = useI18n();
  const { teamId } = useTeam();
  const { runs, latest } = useLatestRun(teamId);
  const a = useAction();
  const fits = latest?.fits;
  const chart = FIT_TYPES.map((f) => ({ fit: f.key, name: f.ko, score: fits?.[f.key]?.score ?? 0, na: fits?.[f.key]?.score == null }));
  return (
    <div className="space-y-4">
      <PageHeader tone="s1" title={t("4대 Fit 평가 (AI 사전진단)", "4 Fit assessment")} sub={t("Fit 점수는 평가항목 점수의 평균이며, 종합점수는 관리자 설정 가중치(기본 각 25%)로 계산합니다. 평가 근거가 부족한 Fit은 '평가불가'로 표시됩니다.", "")}
        actions={latest && <Button busy={a.busy === "f"} onClick={async () => { if (await a.run("f", () => api.post(`/teams/${teamId}/stage1/runs/${latest.id}/fits`, {}), t("재평가했습니다.", "Re-assessed."))) runs.reload(); }}>{t("Fit 재평가", "Re-assess")}</Button>} />
      <AiNotice />
      <ErrorBox error={a.error} />
      {!fits ? <Empty>{t("Fit 평가 결과가 없습니다.", "No fit results.")}</Empty> : (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card title={t("Fit 레이더", "Fit radar")}><div className="h-64"><ResponsiveContainer><RadarChart data={chart}><PolarGrid /><PolarAngleAxis dataKey="fit" /><PolarRadiusAxis domain={[0, 100]} /><Radar dataKey="score" stroke="#1f5bc4" fill="#2f6fdf" fillOpacity={0.35} /><Tooltip /></RadarChart></ResponsiveContainer></div></Card>
            <Card title={t("Fit별 점수", "Scores")}><div className="h-64"><ResponsiveContainer><BarChart data={chart}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="fit" /><YAxis domain={[0, 100]} /><Tooltip /><Bar dataKey="score" fill="#2f6fdf" /></BarChart></ResponsiveContainer></div>
              <div className="mt-2 text-sm">{t("종합점수", "Total")}: <b>{latest.weightedScore ?? t("평가불가", "N/A")}</b>{latest.weightedScore == null && latest.partialScore != null && <> ({t("부분점수", "partial")} {latest.partialScore})</>} · {t("가중치", "Weights")}: {FIT_TYPES.map((f) => `${f.key} ${latest.weights?.[f.key] ?? 25}%`).join(", ")}</div>
              {chart.some((c) => c.na) && <div className="text-xs text-orange-700">{t("막대 0은 '평가불가'를 포함합니다.", "0 bars include N/A.")} {chart.filter((c) => c.na).map((c) => c.fit).join(", ")}</div>}
            </Card>
          </div>
          {FIT_TYPES.map((f) => { const x = fits[f.key]; return (
            <Card key={f.key} title={<span>{L(f)} · <b>{x?.score ?? t("평가불가", "N/A")}</b> <AIBadge /></span>} tone="s1">
              {!x ? <Empty>-</Empty> : <>
                <table className="tbl"><thead><tr><th>{t("평가항목", "Item")}</th><th className="w-20">{t("점수", "Score")}</th><th>{t("근거", "Rationale")}</th></tr></thead><tbody>{x.items.map((i: any) => <tr key={i.name}><td>{i.name}</td><td>{i.score ?? t("평가불가", "N/A")}</td><td>{i.rationale}</td></tr>)}</tbody></table>
                <div className="mt-3 grid gap-3 text-sm md:grid-cols-3">
                  <div><b>{t("점수 산출 근거", "Basis")}</b><p>{x.basis}</p></div><div><b>{t("지지 정보", "Supporting")}</b><List items={x.supportingInfo} /></div><div><b>{t("반대 정보", "Opposing")}</b><List items={x.opposingInfo} /></div>
                  <div><b>{t("AI 추론", "AI inference")}</b><List items={x.aiInference} /></div><div><b>{t("정보 부족사항", "Missing")}</b><List items={x.missingInfo} /></div><div><b>{t("개선 제안", "Suggestions")}</b><List items={x.suggestions} /></div>
                </div>
              </>}
            </Card>
          ); })}
        </>
      )}
    </div>
  );
}

export function RisksPage() {
  const { t, L } = useI18n();
  const { teamId } = useTeam();
  const { latest } = useLatestRun(teamId);
  const ready = useApi<any[]>(`/teams/${teamId}/stage1/readiness`, [teamId]);
  const risks = latest?.riskHypotheses ?? [];
  const cell = (imp: number, unc: number) => risks.filter((r: any) => Math.round(r.impact) === imp && Math.round(r.uncertainty) === unc);
  return (
    <div className="space-y-4">
      <PageHeader tone="s1" title={t("핵심 위험가설", "Key risk hypotheses")} sub={t("사업 영향도와 불확실성이 높은 가설일수록 우선 검증합니다.", "Validate high-impact, high-uncertainty first.")} />
      <AiNotice />
      <Card title={t("위험가설 히트맵 (영향도 × 불확실성)", "Risk heatmap")}>
        {!risks.length ? <Empty>{t("AI 멘토 종합 후 표시됩니다.", "Shown after the mentor step.")}</Empty> : (
          <div className="overflow-x-auto"><table className="text-xs"><tbody>
            {[5, 4, 3, 2, 1].map((imp) => (
              <tr key={imp}><th className="pr-2 text-right font-normal text-slate-500">{t("영향", "Impact")} {imp}</th>
                {[1, 2, 3, 4, 5].map((unc) => { const items = cell(imp, unc); const heat = imp * unc; return (
                  <td key={unc} className="h-20 w-40 border p-1 align-top" style={{ background: `rgba(225, 29, 72, ${Math.min(0.08 + heat / 40, 0.7)})` }}>{items.map((r: any, i: number) => <div key={i} className="mb-1 rounded bg-white/85 p-1" title={r.reason}>{r.statement}</div>)}</td>
                ); })}</tr>
            ))}
            <tr><td />{[1, 2, 3, 4, 5].map((u) => <td key={u} className="text-center text-slate-500">{t("불확실성", "Uncertainty")} {u}</td>)}</tr>
          </tbody></table></div>
        )}
      </Card>
      <Card title={t("가설별 검증 준비도 (Level 0~5)", "Readiness Level 0–5")}>
        <Notice tone="info">{L(READINESS_NOTICE)}</Notice>
        {!ready.data ? <Spinner /> : !ready.data.length ? <Empty>{t("등록된 가설이 없습니다.", "No hypotheses.")}</Empty> : (
          <table className="tbl mt-2"><thead><tr><th>{t("가설", "Hypothesis")}</th><th>Level</th><th>{t("근거", "Reason")}</th></tr></thead>
            <tbody>{ready.data.map((h) => <tr key={h.id}><td>{h.statement}</td><td><Badge tone={h.level >= 3 ? "green" : h.level >= 1 ? "s1" : "gray"}>Level {h.level} · {L(READINESS_LEVELS[h.level])}</Badge></td><td>{h.reason}</td></tr>)}</tbody></table>
        )}
      </Card>
    </div>
  );
}

export function MvpPage() {
  const { t } = useI18n();
  const { teamId } = useTeam();
  const a = useAction();
  const [review, setReview] = useState<any>(null);
  return (
    <div className="space-y-4">
      <PageHeader tone="s1" title={t("MVP 검토", "MVP review")} sub={t("MVP의 목적·학습 가능성·가설 연결성을 AI가 사전검토합니다.", "")} />
      <CrudPanel title={t("MVP 목록", "MVPs")} path={`/teams/${teamId}/mvps`} tone="s1"
        fields={[{ key: "name", ko: t("MVP명", "Name"), type: "text", required: true }, { key: "type", ko: t("유형", "Type"), type: "select", options: ["클릭형 데모", "정적 목업", "콘셉트 영상", "가상 데이터 카드", "샘플 결과 보고서", "기능 프로토타입", "기타"] },
          { key: "features", ko: t("주요 기능", "Features"), type: "textarea" }, { key: "targetCustomer", ko: t("대상 고객", "Target customer"), type: "textarea" }, { key: "problem", ko: t("해결 문제", "Problem"), type: "textarea" },
          { key: "expectedValue", ko: t("기대 가치", "Expected value"), type: "textarea" }, { key: "hypothesis", ko: t("검증 가설", "Hypothesis"), type: "textarea" },
          { key: "customerReaction", ko: t("고객 반응", "Customer reaction"), type: "textarea" }, { key: "improvements", ko: t("개선사항", "Improvements"), type: "textarea" }]}
        columns={[{ key: "name", label: t("MVP", "MVP") }, { key: "type", label: t("유형", "Type") }, { key: "hypothesis", label: t("가설", "Hypothesis") }, { key: "review", label: t("AI 검토", "AI review"), render: (m) => (m.review ? <Badge tone="ai">{t("검토됨", "Reviewed")}</Badge> : "-") }]}
        rowActions={(m, reload) => <><Button variant="ghost" busy={a.busy === m.id} onClick={async () => { const r = await a.run(m.id, () => api.post(`/teams/${teamId}/mvps/${m.id}/review`, {})); if (r) { setReview(r); reload(); } }}>{t("AI 검토", "AI review")}</Button>{m.review && <Button variant="ghost" onClick={() => setReview(m.review)}>{t("결과", "Result")}</Button>}</>} />
      <ErrorBox error={a.error} />
      {review && (
        <Card title={<span>{t("MVP AI 사전검토", "MVP AI review")} <AIBadge /></span>} tone="s1">
          <div className="grid gap-3 text-sm md:grid-cols-2">
            <div><b>{t("목적 적합성", "Purpose fit")}</b><p>{review.purposeFit}</p></div><div><b>{t("학습 가능성", "Learning potential")}</b><p>{review.learningPotential}</p></div>
            <div><b>{t("가설 연결성", "Hypothesis link")}</b><p>{review.hypothesisLink}</p></div><div><b>{t("종합 의견", "Verdict")}</b><p>{review.verdict}</p></div>
            <div><b>{t("위험", "Risks")}</b><List items={review.risks} /></div><div><b>{t("개선", "Improvements")}</b><List items={review.improvements} /></div>
            <div><b>{t("제안 IUP Snippet", "Suggested snippet")}</b><p>{review.suggestedSnippet}</p></div><div><b>{t("제안 MTC 실험", "Suggested MTC")}</b><p>{review.suggestedMTC}</p></div>
          </div>
        </Card>
      )}
    </div>
  );
}
