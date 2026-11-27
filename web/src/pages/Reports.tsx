import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BMC_BLOCKS, EVIDENCE_LEVELS, FIT_TYPES, PSF_FIVE, REPORT_STATUSES, REPORT_TYPES } from "@shared/constants";
import { AutoView } from "../components/AutoView";
import { PageHeader } from "../components/Layout";
import { AIBadge, Badge, Button, Card, Empty, ErrorBox, List, Modal, Notice, Spinner, useAction } from "../components/ui";
import { api } from "../lib/api";
import { getGoogleToken, connectGoogle, DEV_LOGIN } from "../lib/auth";
import { useApi } from "../lib/hooks";
import { useI18n } from "../lib/i18n";
import { useTeam } from "../lib/team";
import { BmcCanvas } from "./Bmc";

const toneOf = (type: string) => (type === "stage1" ? "s1" : type === "stage2" ? "s2" : "navy") as "s1" | "s2" | "navy";

export function ReportsPage() {
  const { type = "stage1" } = useParams();
  const { t, L } = useI18n();
  const { teamId, base, canInstruct, isLead } = useTeam();
  const list = useApi<any[]>(`/teams/${teamId}/reports`, [teamId]);
  const runs = useApi<any[]>(type !== "stage2" ? `/teams/${teamId}/stage1/runs` : null, [teamId, type]);
  const decs = useApi<any[]>(type !== "stage1" ? `/teams/${teamId}/decisions` : null, [teamId, type]);
  const [opts, setOpts] = useState<any>({ mode: "latestApproved" });
  const [rev, setRev] = useState({ status: "approved", comment: "" });
  const [links, setLinks] = useState<any>(null);
  const a = useAction();
  const meta = REPORT_TYPES.find((r) => r.key === type)!;
  const mine = (list.data ?? []).filter((r) => r.type === type).reverse();
  const create = async () => { const r: any = await a.run("c", () => api.post(`/teams/${teamId}/reports`, { type, options: opts }), t("보고서를 생성했습니다.", "Report created.")); if (r) list.reload(); };
  const google = async (r: any) => {
    if (!DEV_LOGIN && !getGoogleToken()) await connectGoogle().catch(() => null);
    const res = await a.run("g" + r.id, () => api.post(`/teams/${teamId}/reports/${r.id}/google`, {}), t("Google Docs와 PDF를 Google Drive에 저장했습니다.", "Saved to Google Drive."));
    if (res) { setLinks(res); list.reload(); }
  };
  return (
    <div className="space-y-4">
      <PageHeader tone={toneOf(type)} title={L(meta)} sub={meta.en} actions={<Button variant={toneOf(type) === "s1" ? "primary" : toneOf(type) === "s2" ? "teal" : "navy"} busy={a.busy === "c"} onClick={create}>{t("새 보고서 생성", "Generate report")}</Button>} />
      {type === "stage1" && <Notice tone="ai">{t("1단계 보고서는 AI 기반 사전검토보고서입니다. 실제 고객 검증 완료 보고서가 아닙니다.", "Stage 1 = AI pre-review report.")}</Notice>}
      {type === "integrated" && (
        <Card title={t("포함 범위", "Scope")}>
          <div className="flex flex-wrap gap-3 text-sm">
            {[["latestApproved", "최신 승인 결과"], ["all", "전체 결과"], ["selected", "선택한 결과"], ["history", "전체 수정 이력"]].map(([k, ko]) => <label key={k}><input type="radio" checked={opts.mode === k} onChange={() => setOpts({ ...opts, mode: k })} /> {ko}</label>)}
          </div>
          {opts.mode === "selected" && (
            <div className="mt-2 grid gap-2 md:grid-cols-2">
              <select className="input" value={opts.stage1RunId ?? ""} onChange={(e) => setOpts({ ...opts, stage1RunId: e.target.value || undefined })}><option value="">{t("1단계 결과 선택", "Stage 1 run")}</option>{(runs.data ?? []).filter((r) => r.status === "completed").map((r) => <option key={r.id} value={r.id}>{String(r.createdAt).slice(0, 16)} · {r.bmcLabel} · {r.weightedScore ?? "-"}</option>)}</select>
              <div className="text-sm">{(decs.data ?? []).map((d) => <label key={d.id} className="block"><input type="checkbox" checked={(opts.decisionIds ?? []).includes(d.id)} onChange={(e) => setOpts({ ...opts, decisionIds: e.target.checked ? [...(opts.decisionIds ?? []), d.id] : (opts.decisionIds ?? []).filter((x: string) => x !== d.id) })} /> {d.decision} · {d.status}</label>)}</div>
            </div>
          )}
          <p className="mt-2 text-xs text-slate-500">{t("수행하지 않은 단계는 '미수행' 또는 '미작성'으로 표시되며, 해당 결과를 생성하지 않습니다.", "Unperformed stages are marked, never generated.")}</p>
        </Card>
      )}
      <ErrorBox error={a.error} />
      {links && <Notice tone="ok">{t("Google Docs", "Google Docs")}: <a className="underline" href={links.docsUrl} target="_blank" rel="noreferrer">{t("열기", "Open")}</a> · PDF: <a className="underline" href={links.pdfDriveUrl} target="_blank" rel="noreferrer">{links.fileName}</a></Notice>}
      {!list.data ? <Spinner /> : !mine.length ? <Empty>{t("생성된 보고서가 없습니다.", "No reports yet.")}</Empty> : (
        <Card title={t("보고서 버전", "Report versions")}>
          <div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{t("버전", "Ver")}</th><th>{t("파일명", "File name")}</th><th>{t("상태", "Status")}</th><th>{t("생성일", "Created")}</th><th /></tr></thead>
            <tbody>{mine.map((r) => (
              <tr key={r.id}>
                <td>v{r.version}</td><td className="font-mono text-xs">{r.fileName}</td>
                <td><Badge tone={r.status === "approved" ? "green" : r.status === "submitted" ? "navy" : r.status === "review_requested" ? "s2" : "gray"}>{L(REPORT_STATUSES.find((s) => s.key === r.status)) || r.status}</Badge>{(r.warnings ?? []).length > 0 && <Badge tone="warn">⚠ {r.warnings.length}</Badge>}</td>
                <td className="text-xs">{String(r.createdAt).slice(0, 16).replace("T", " ")}</td>
                <td className="whitespace-nowrap">
                  <Link to={`/report/${teamId}/${r.id}`}><Button variant="ghost">{t("보기·편집", "View/edit")}</Button></Link>
                  <Link to={`/report/${teamId}/${r.id}?print=1`} target="_blank"><Button variant="ghost">{t("PDF 다운로드(인쇄)", "PDF (print)")}</Button></Link>
                  <Button variant="ghost" busy={a.busy === "g" + r.id} onClick={() => google(r)}>{t("Google Docs·PDF 생성", "Google Docs + PDF")}</Button>
                  {r.pdfDriveId && <Button variant="ghost" onClick={() => a.run("dl", () => api.download(`/teams/${teamId}/reports/${r.id}/pdf`, r.fileName))}>{t("PDF 받기", "Download PDF")}</Button>}
                  {r.docsUrl && <a className="text-sm text-s1-600 underline" href={r.docsUrl} target="_blank" rel="noreferrer">Docs</a>}
                  {r.status === "draft" && <Button variant="ghost" onClick={async () => { if (await a.run("rq", () => api.post(`/teams/${teamId}/reports/${r.id}/request-review`, {}), t("검토를 요청했습니다.", "Review requested."))) list.reload(); }}>{t("검토 요청", "Request review")}</Button>}
                  {isLead && r.status === "approved" && <Button variant="ghost" onClick={async () => { if (await a.run("sb", () => api.post(`/teams/${teamId}/reports/${r.id}/submit`, {}), t("교육과정에 제출했습니다.", "Submitted."))) list.reload(); }}>{t("제출", "Submit")}</Button>}
                  {canInstruct && r.status === "review_requested" && <span className="inline-flex gap-1"><select className="input w-24" value={rev.status} onChange={(e) => setRev({ ...rev, status: e.target.value })}><option value="approved">{t("승인", "Approve")}</option><option value="rejected">{t("반려", "Reject")}</option></select><input className="input w-32" placeholder={t("의견", "Comment")} value={rev.comment} onChange={(e) => setRev({ ...rev, comment: e.target.value })} /><Button variant="ghost" onClick={async () => { if (await a.run("rv", () => api.post(`/teams/${teamId}/reports/${r.id}/review`, rev))) list.reload(); }}>{t("검토", "Review")}</Button></span>}
                  {!["approved", "submitted"].includes(r.status) && <Button variant="ghost" className="text-rose-600" onClick={async () => { if (window.confirm(t("삭제할까요?", "Delete?")) && (await a.run("d", () => api.del(`/teams/${teamId}/reports/${r.id}`)))) list.reload(); }}>{t("삭제", "Delete")}</Button>}
                </td>
              </tr>
            ))}</tbody></table></div>
          <p className="mt-2 text-xs text-slate-500">{t("Google Docs·PDF는 본인 Google Drive의 'TeX-Corps MTC Reports' 폴더에 저장됩니다. 실패 시 'PDF 다운로드(인쇄)'로 저장할 수 있습니다.", "Saved to your Drive folder 'TeX-Corps MTC Reports'.")}</p>
        </Card>
      )}
      <Link className="text-sm text-slate-500 underline" to={base}>{t("팀 홈으로", "Team home")}</Link>
    </div>
  );
}

/** Section renderer with charts (web/print). Tables mirror the Google Docs export. */
export function SectionView({ s }: { s: any }) {
  const { t, L } = useI18n();
  const d = s.data;
  if (s.userText) return <p className="whitespace-pre-wrap text-sm">{s.userText}</p>;
  if (s.notPerformed && !d) return <Notice tone="warn"><b>[{t("미수행·미작성", "Not performed")}]</b> {s.text}</Notice>;
  const kv = (o: Record<string, any>) => <table className="tbl"><tbody>{Object.entries(o).filter(([, v]) => v != null && v !== "" && !(Array.isArray(v) && !v.length)).map(([k, v]) => <tr key={k}><td className="w-48 font-medium">{k}</td><td>{Array.isArray(v) ? <List items={v.map(String)} /> : typeof v === "object" ? JSON.stringify(v) : String(v)}</td></tr>)}</tbody></table>;
  switch (s.kind) {
    case "keyvalue": return kv(d ?? {});
    case "bmc": return d?.blocks ? <><div className="mb-1 text-xs text-slate-500">{d.label}</div><BmcCanvas blocks={d.blocks} readOnly /></> : <Empty>-</Empty>;
    case "list": case "references": return <>{d?.notice && <p className="mb-1 text-xs italic text-slate-500">{d.notice}</p>}<List items={(d?.items ?? []).map((x: any) => (typeof x === "string" ? x : JSON.stringify(x)))} /></>;
    case "expert": return <div className="text-sm"><AIBadge /> <span className="text-xs text-slate-500">{d.provider}/{d.model}</span><p className="mt-1">{d.reviewResult}</p>{kv({ 핵심강점: d.strengths, 핵심취약점: d.weaknesses, 검증된사실: d.verifiedFacts, AI추론: d.aiInferences, 반증가능성: d.falsifiability, 부족한정보: d.missingInformation, 개선제안: d.improvementSuggestions, 추가검증질문: d.additionalQuestions, 후속실험: d.followupExperiments, 출처: d.references })}</div>;
    case "fit1": return <div className="text-sm"><b>{t("AI 사전진단 점수", "AI score")}: {d.score ?? t("평가불가", "N/A")}</b><table className="tbl mt-1"><tbody>{(d.items ?? []).map((i: any) => <tr key={i.name}><td>{i.name}</td><td className="w-20">{i.score ?? "평가불가"}</td><td>{i.rationale}</td></tr>)}</tbody></table>{kv({ "점수 산출 근거": d.basis, "지지 정보": d.supportingInfo, "반대 정보": d.opposingInfo, "AI 추론": d.aiInference, "정보 부족사항": d.missingInfo, "개선 제안": d.suggestions })}</div>;
    case "fitSummary": { const data = FIT_TYPES.map((f) => ({ fit: f.key, score: d.fits?.[f.key]?.score ?? 0 })); return (
      <div className="grid gap-3 md:grid-cols-2"><div className="h-56"><ResponsiveContainer><RadarChart data={data}><PolarGrid /><PolarAngleAxis dataKey="fit" /><PolarRadiusAxis domain={[0, 100]} /><Radar dataKey="score" stroke="#1f5bc4" fill="#2f6fdf" fillOpacity={0.35} isAnimationActive={false} /></RadarChart></ResponsiveContainer></div>
        <div className="text-sm"><p className="text-xs italic">{d.note}</p><table className="tbl"><tbody>{FIT_TYPES.map((f) => <tr key={f.key}><td>{L(f)}</td><td>{d.fits?.[f.key]?.score ?? "평가불가"}</td><td>{d.weights?.[f.key]}%</td></tr>)}</tbody></table><p className="mt-1 font-bold">{t("종합점수", "Total")}: {d.weightedScore ?? `평가불가${d.partialScore != null ? ` (부분점수 ${d.partialScore})` : ""}`}</p></div></div>
    ); }
    case "blockReviews": return <table className="tbl text-xs"><thead><tr><th>영역</th><th>핵심 가설</th><th>논리적 타당성</th><th>위험요인</th><th>AI 개선 제안</th></tr></thead><tbody>{(d ?? []).map((b: any) => <tr key={b.block}><td>{L(BMC_BLOCKS.find((x) => x.key === b.block))}</td><td>{b.coreHypothesis}</td><td>{b.logicalValidity}</td><td>{(b.risks ?? []).join("; ")}</td><td>{b.aiSuggestion}</td></tr>)}</tbody></table>;
    case "heatmap": return <table className="tbl"><thead><tr><th>위험가설</th><th>영향</th><th>불확실성</th><th>이유</th></tr></thead><tbody>{(d?.items ?? []).map((r: any, i: number) => <tr key={i}><td>{r.statement}</td><td>{r.impact}</td><td>{r.uncertainty}</td><td>{r.reason}</td></tr>)}</tbody></table>;
    case "readiness": return <><p className="text-xs italic">{d.notice}</p><table className="tbl"><tbody>{(d.items ?? []).map((r: any, i: number) => <tr key={i}><td>{r.statement}</td><td>Level {r.level}</td><td>{r.reason}</td></tr>)}</tbody></table></>;
    case "decision1": return <div className="text-sm"><b>{d.label ?? "판단 보류"}</b><p>{d.rationale}</p><p className="text-xs italic">{d.notice} {d.limitations}</p></div>;
    case "decision2": return d ? <div className="text-sm"><b>{d.label ?? d.decision ?? "미판단"}</b> ({d.status})<p>{d.rationale}</p>{kv({ "지지 증거": d.supportIds, "반증 증거": d.refuteIds, "사전 성공기준 충족": d.successCriteriaMet, "반증 조건 충족": d.falsificationMet, 미해결: d.unresolved, "다음 실험": d.nextExperiment, "인스트럭터 검토": d.instructorReview?.status })}</div> : <p className="text-sm">{s.text}</p>;
    case "psf5": return <table className="tbl"><thead><tr><th>PSF 판정 항목</th><th>상태</th><th>지지</th><th>반증</th></tr></thead><tbody>{PSF_FIVE.map((p) => { const c = d?.psf?.[p.key] ?? {}; return <tr key={p.key}><td>{p.ko}</td><td>{c.status === "met" ? "✅ 충족" : c.status === "not_met" ? "❌ 미충족" : "❔ 불명확"}</td><td>{(c.supportIds ?? []).length}</td><td>{(c.refuteIds ?? []).length}</td></tr>; })}</tbody></table>;
    case "evidenceDist": return <div className="h-48"><ResponsiveContainer><BarChart data={d?.distribution ?? []}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="level" /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="count" fill="#14a08a" isAnimationActive={false} /></BarChart></ResponsiveContainer></div>;
    case "evidenceList": return (d ?? []).length ? <table className="tbl text-xs"><thead><tr><th>ID</th><th>유형</th><th>방향</th><th>수준</th><th>내용</th><th>출처</th></tr></thead><tbody>{d.map((e: any) => <tr key={e.id}><td>{e.code ?? e.id}</td><td>{e.type}</td><td>{e.direction}</td><td>{e.level}</td><td>{e.quote ?? e.observedBehavior ?? e.pastBehavior}</td><td>{e.source}</td></tr>)}</tbody></table> : <Empty>{t("등록된 실제 증거 없음", "No real evidence")}</Empty>;
    case "experiments": return (d?.items ?? []).length ? <table className="tbl text-xs"><thead><tr><th>ID</th><th>가설</th><th>{d.phase === "design" ? "성공 기준" : "실제 결과"}</th><th>{d.phase === "design" ? "반증 조건" : "판단"}</th></tr></thead><tbody>{d.items.map((e: any) => <tr key={e.code}><td>{e.code}</td><td>{e.hypothesisText ?? "-"}</td><td>{d.phase === "design" ? e.successCriteria : e.actualResult ?? "미수행"}</td><td>{d.phase === "design" ? e.falsificationCriteria : e.result ?? "-"}</td></tr>)}</tbody></table> : <Empty>{t("등록된 실험 없음", "None")}</Empty>;
    case "realInterviews": return (d ?? []).length ? <table className="tbl text-xs"><tbody>{d.map((i: any, k: number) => <tr key={k}><td>{i.date}</td><td>{i.role}</td><td>{(i.quotes ?? []).join(" / ")}</td><td>{(i.pastBehaviors ?? []).join(" / ")}</td></tr>)}</tbody></table> : <p className="text-sm">{s.text}</p>;
    case "mockInterviews": return <Notice tone="warn">{d.notice} ({d.count})</Notice>;
    case "matrix": return <table className="tbl text-xs"><thead><tr><th>가설</th><th>상태</th><th>지지</th><th>반증</th><th>최고 수준</th></tr></thead><tbody>{(d ?? []).map((h: any, i: number) => <tr key={i}><td>{h.statement}</td><td>{h.status}</td><td>{h.support}</td><td>{h.refute}</td><td>{h.maxLevel}</td></tr>)}</tbody></table>;
    case "fitCompare": return <><p className="text-xs italic">{d.note}</p><table className="tbl text-xs"><thead><tr><th>Fit</th><th>1단계 AI 점수</th><th>2단계 실제 증거</th><th>2단계 상태</th><th>반증</th><th>최종 판단</th></tr></thead><tbody>{d.rows.map((r: any) => <tr key={r.title}><td>{r.title}</td><td>{r.stage1Score ?? "평가불가"}</td><td>{r.stage2Evidence}</td><td>{r.stage2Status}</td><td>{r.refutation}</td><td>{r.finalJudgement}</td></tr>)}</tbody></table></>;
    case "riskChange": return kv({ "초기 위험가설": d.initial, 지지됨: d.supported, 반증됨: d.refuted, 수정됨: d.revised, "새로 발견": d.discovered, 미해결: d.unresolved });
    case "aiVsReal": return <><p className="text-xs italic">{d.note}</p><table className="tbl text-xs"><tbody>{(d.pairs ?? []).map((p: any, i: number) => <tr key={i}><td>{p.aiRisk}</td><td>{p.aiImpact}</td><td>{p.realStatus}</td></tr>)}</tbody></table></>;
    case "cover": return <p className="font-bold">{d?.notice}</p>;
    default: return d ? <>{s.text && <p className="mb-1 text-sm">{s.text}</p>}<AutoView data={d} /></> : <p className="text-sm">{s.text}</p>;
  }
}

export function ReportView() {
  const { teamId = "", id = "" } = useParams();
  const print = new URLSearchParams(location.search).get("print") === "1";
  const { t } = useI18n();
  const rep = useApi<any>(`/teams/${teamId}/reports/${id}`, [teamId, id]);
  const team = useApi<any>(`/teams/${teamId}`, [teamId]);
  const [edit, setEdit] = useState<{ id: string; text: string } | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const a = useAction();
  const ready = Boolean(rep.data && team.data);
  useEffect(() => { if (print && ready) { const h = setTimeout(() => window.print(), 1200); return () => clearTimeout(h); } }, [print, ready]);
  if (!rep.data || !team.data) return rep.error ? <ErrorBox error={rep.error} /> : <Spinner />;
  const r = rep.data; const snap = r.snapshot ?? {};
  const tone = toneOf(r.type);
  const locked = ["approved", "submitted"].includes(r.status);
  const sections = r.sections.filter((s: any) => s.kind !== "cover");
  return (
    <div className="mx-auto max-w-[900px] bg-white p-6 print:p-0">
      <div className="no-print mb-4 flex flex-wrap gap-2">
        <Link to={`/t/${teamId}/reports/${r.type}`}><Button variant="secondary">← {t("목록", "Back")}</Button></Link>
        <Button variant="secondary" onClick={() => window.print()}>{t("인쇄 / PDF 저장", "Print / save PDF")}</Button>
        {!locked && <Button variant="secondary" busy={a.busy === "n"} onClick={async () => { const x: any = await a.run("n", () => api.post(`/teams/${teamId}/reports/${id}/narrative`, {})); if (x) { setWarnings(x.warnings ?? []); rep.reload(); } }}>{t("AI 요약·결론 초안", "AI summary draft")}</Button>}
        <span className="self-center text-xs text-slate-500">{t("PDF 파일명", "File name")}: <code>{r.fileName}</code></span>
      </div>
      {[...(r.warnings ?? []), ...warnings].length > 0 && <div className="no-print mb-4 space-y-1">{[...(r.warnings ?? []), ...warnings].map((w: string, i: number) => <Notice key={i} tone="warn">⚠ {w}</Notice>)}</div>}
      <ErrorBox error={a.error} />
      <div className={`border-l-8 pl-4 ${tone === "s1" ? "border-s1-500" : tone === "s2" ? "border-s2-500" : "border-navy-700"}`}>
        <div className="text-sm text-slate-500">{snap.institution}</div>
        <h1 className="mt-2 text-2xl">{r.title}</h1>
        <div className="text-slate-600">{REPORT_TYPES.find((x) => x.key === r.type)?.en}</div>
        <div className="mt-4 text-sm">{t("팀명", "Team")}: <b>{team.data.name}</b> · {t("교육기수", "Cohort")}: {snap.team?.cohort ?? "-"} · {t("버전", "Version")} v{r.version} · {t("생성일", "Date")} {String(snap.generatedAt ?? r.createdAt).slice(0, 10)} · {t("승인 상태", "Approval")}: {r.status}</div>
        {r.type === "stage1" && <p className="mt-2 font-bold text-s1-700">본 보고서는 AI 기반 사전검토보고서입니다.</p>}
      </div>
      {r.aiNarrative && <Card className="mt-4" title={<span>Executive Summary (AI 작성 지원) <AIBadge /></span>}><p className="whitespace-pre-wrap text-sm">{r.aiNarrative.executiveSummary}</p><p className="mt-2 whitespace-pre-wrap text-sm">{r.aiNarrative.conclusion}</p></Card>}
      <div className="print-page-break mt-6"><h2>{t("목차", "Contents")}</h2><ol className="mt-2 columns-2 text-sm">{sections.map((s: any, i: number) => <li key={s.id}>{i + 1}. {s.title}{s.notPerformed && " (미수행)"}</li>)}</ol></div>
      {sections.map((s: any, i: number) => (
        <section key={s.id} className="print-avoid-break mt-6">
          <div className="flex items-center justify-between border-b border-slate-200 pb-1"><h2>{i + 1}. {s.title}</h2>{!locked && <button className="no-print text-xs text-s1-600 underline" onClick={() => setEdit({ id: s.id, text: s.userText ?? s.text ?? "" })}>{t("직접 작성·수정", "Edit text")}</button>}</div>
          <div className="mt-2"><SectionView s={s} /></div>
        </section>
      ))}
      <section className="print-page-break mt-8 text-xs text-slate-600">
        <h2>{t("데이터 스냅샷", "Data snapshot")}</h2>
        <table className="tbl"><tbody>{[["BMC 버전", snap.bmcLabel ?? snap.currentBmcVersionId], ["평가기준 버전", snap.rubricVersion], ["증거체계 버전", snap.evidenceRubricVersion], ["AI 모델", (snap.models ?? []).join(", ")], ["프롬프트 버전", (snap.promptVersions ?? []).join(", ")], ["교육자료 버전", (snap.knowledgeVersions ?? []).join("; ")], ["실제 증거 수", snap.realEvidenceCount]].map(([k, v]) => <tr key={k as string}><td className="w-40">{k}</td><td>{String(v ?? "-")}</td></tr>)}</tbody></table>
        <p className="mt-2">E0~E5: {EVIDENCE_LEVELS.map((l) => `${l.key} ${l.ko}`).join(" · ")}</p>
      </section>
      <Modal open={Boolean(edit)} onClose={() => setEdit(null)} title={t("섹션 내용 작성", "Edit section")} wide>
        {edit && <><textarea className="input min-h-[260px]" value={edit.text} onChange={(e) => setEdit({ ...edit, text: e.target.value })} />
          <p className="mt-1 text-xs text-slate-500">{t("등록된 실제 증거와 다른 '검증 완료·PMF 달성' 같은 주장은 경고가 표시됩니다. 비워 두면 자동 생성 내용으로 돌아갑니다.", "Unsupported claims trigger warnings.")}</p>
          <Button className="mt-3" busy={a.busy === "e"} onClick={async () => { const x: any = await a.run("e", () => api.patch(`/teams/${teamId}/reports/${id}`, { sections: { [edit.id]: edit.text } }), t("저장했습니다.", "Saved.")); if (x) { setWarnings(x.warnings ?? []); setEdit(null); rep.reload(); } }}>{t("저장", "Save")}</Button></>}
      </Modal>
    </div>
  );
}
