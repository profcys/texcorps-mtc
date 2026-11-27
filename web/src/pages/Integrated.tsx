import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { FIT_TYPES, HYPOTHESIS_STATUSES, evidenceRank, type FieldDef } from "@shared/constants";
import { CrudPanel } from "../components/CrudPanel";
import { PageHeader } from "../components/Layout";
import { SchemaForm } from "../components/SchemaForm";
import { Badge, Button, Card, Empty, Notice, Spinner, useAction } from "../components/ui";
import { api } from "../lib/api";
import { useApi, useAutosave } from "../lib/hooks";
import { useI18n } from "../lib/i18n";
import { useTeam } from "../lib/team";

const NOTE = "1단계 AI 점수와 2단계 실제 증거는 서로 다른 평가체계입니다. 1단계 점수가 높아도 2단계 실제 증거가 없으면 '실제 검증 미완료'로 표시합니다.";

export function StageCompare() {
  const { t, L } = useI18n();
  const { teamId, base } = useTeam();
  const runs = useApi<any[]>(`/teams/${teamId}/stage1/runs`, [teamId]);
  const fits2 = useApi<any[]>(`/teams/${teamId}/stage2Fits`, [teamId]);
  const ev = useApi<any[]>(`/teams/${teamId}/evidence`, [teamId]);
  if (!runs.data || !fits2.data || !ev.data) return <Spinner />;
  const run = [...runs.data].reverse().find((r) => r.status === "completed");
  const rows = FIT_TYPES.map((f) => {
    const recs = fits2.data!.filter((x) => x.fit === f.key);
    const support = new Set(recs.flatMap((x) => x.supportIds ?? [])); const refute = new Set(recs.flatMap((x) => x.refuteIds ?? []));
    return { fit: f.key, name: L(f), s1: run?.fits?.[f.key]?.score ?? null, support: support.size, refute: refute.size, status: recs.at(-1)?.status ?? (support.size ? "검증 중" : "실제 검증 미완료"), judgement: recs.at(-1)?.judgement ?? "-" };
  });
  return (
    <div className="space-y-4">
      <PageHeader tone="navy" title={t("단계별 결과 비교", "Stage comparison")} sub={NOTE} />
      {!run && <Notice tone="warn">{t("1단계: 미수행", "Stage 1 not performed")}</Notice>}
      {!fits2.data.length && <Notice tone="warn">{t("2단계 Fit 심화검증: 미작성", "Stage 2 fits not written")} <Link className="underline" to={`${base}/s2/fits`}>{t("작성", "Write")}</Link></Notice>}
      <Card tone="navy" title={t("1단계 AI 점수 vs 2단계 실제 증거 수", "AI score vs real evidence")}>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="h-60"><ResponsiveContainer><BarChart data={rows}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="fit" /><YAxis yAxisId="l" domain={[0, 100]} /><YAxis yAxisId="r" orientation="right" allowDecimals={false} /><Tooltip /><Legend /><Bar yAxisId="l" dataKey="s1" name={t("1단계 AI 점수", "AI score")} fill="#2f6fdf" /><Bar yAxisId="r" dataKey="support" name={t("지지 증거", "Support")} fill="#14a08a" /><Bar yAxisId="r" dataKey="refute" name={t("반증 증거", "Refute")} fill="#e11d48" /></BarChart></ResponsiveContainer></div>
          <table className="tbl"><thead><tr><th>Fit</th><th>{t("1단계", "S1")}</th><th>{t("지지", "Sup")}</th><th>{t("반증", "Ref")}</th><th>{t("2단계 상태", "S2 status")}</th><th>{t("최종 판단", "Final")}</th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.fit}><td>{r.name}</td><td>{r.s1 ?? t("평가불가", "N/A")}</td><td>{r.support}</td><td>{r.refute}</td><td>{r.support === 0 && r.refute === 0 ? <Badge tone="warn">{t("실제 검증 미완료", "Not validated")}</Badge> : r.status}</td><td>{r.judgement}</td></tr>)}</tbody></table>
        </div>
      </Card>
      <Card title={t("1단계 위험가설 → 2단계 실제 검증", "AI risk vs real validation")}>
        {!run?.riskHypotheses?.length ? <Empty>-</Empty> : <table className="tbl"><tbody>{run.riskHypotheses.map((r: any, i: number) => { const e = ev.data!.filter((x) => String(x.studentInterpretation ?? "").includes(r.statement.slice(0, 10))); return <tr key={i}><td>{r.statement}</td><td>{t("영향", "Impact")} {r.impact}</td><td>{e.length ? `${e.length} ${t("건", "items")}` : <Badge tone="warn">{t("실제 검증 미완료", "Not validated")}</Badge>}</td></tr>; })}</tbody></table>}
      </Card>
    </div>
  );
}

export function IntegratedAnalysis() {
  const { t, L } = useI18n();
  const { teamId } = useTeam();
  const hyps = useApi<any[]>(`/teams/${teamId}/hypotheses`, [teamId]);
  const ev = useApi<any[]>(`/teams/${teamId}/evidence`, [teamId]);
  const versions = useApi<any>(`/teams/${teamId}/bmc`, [teamId]);
  if (!hyps.data || !ev.data) return <Spinner />;
  const rows = hyps.data.map((h) => { const e = ev.data!.filter((x) => x.hypothesisId === h.id); return { ...h, sup: e.filter((x) => x.direction === "support").length, ref: e.filter((x) => x.direction === "refute").length, max: e.reduce((m, x) => (evidenceRank(x.level) > evidenceRank(m) ? x.level : m), "-") }; });
  const by = (k: string) => rows.filter((r) => r.status === k).map((r) => r.statement);
  return (
    <div className="space-y-4">
      <PageHeader tone="navy" title={t("종합 분석", "Integrated analysis")} sub={NOTE} />
      <Card tone="navy" title={t("가설 검증 매트릭스", "Hypothesis matrix")}>
        {!rows.length ? <Empty>-</Empty> : <table className="tbl"><thead><tr><th>{t("가설", "Hypothesis")}</th><th>{t("상태", "Status")}</th><th>{t("지지", "Sup")}</th><th>{t("반증", "Ref")}</th><th>{t("최고 수준", "Max level")}</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.id}><td>{r.statement}</td><td>{L(HYPOTHESIS_STATUSES.find((s) => s.key === r.status))}</td><td>{r.sup}</td><td>{r.ref}</td><td>{r.max}</td></tr>)}</tbody></table>}
      </Card>
      <div className="grid gap-3 md:grid-cols-3">
        {[["supported", "지지된 가설"], ["refuted", "반증된 가설"], ["revised", "수정된 가설"], ["unresolved", "미해결 가설"], ["needs_revalidation", "재검증 필요"], ["untested", "미검증"]].map(([k, ko]) => <Card key={k} title={ko}>{by(k).length ? <ul className="list-disc pl-5 text-sm">{by(k).map((s) => <li key={s}>{s}</li>)}</ul> : <span className="text-sm text-slate-400">-</span>}</Card>)}
      </div>
      <Card title={t("BMC 변경 이력", "BMC history")}>{versions.data?.versions?.length ? <ol className="text-sm">{versions.data.versions.map((v: any) => <li key={v.id}><b>{v.label}</b> {v.milestone && <Badge>{v.milestone}</Badge>} {v.reason}</li>)}</ol> : <Empty>-</Empty>}</Card>
    </div>
  );
}

const PLAN_FIELDS: FieldDef[] = [
  { key: "summary", ko: "사업화 방향 요약", type: "textarea" }, { key: "target", ko: "우선 목표 고객 (실제 증거 기반)", type: "textarea" },
  { key: "evidenceBasis", ko: "근거 실제 증거", type: "evidenceRefs" }, { key: "unvalidated", ko: "아직 검증되지 않은 가설 (가설로 표시)", type: "list" },
  { key: "mvpPlan", ko: "MVP 개발 계획", type: "textarea" }, { key: "fieldPlan", ko: "후속 현장 검증 계획", type: "textarea" },
  { key: "partners", ko: "디자인 파트너·PoC 후보", type: "textarea" }, { key: "funding", ko: "자금·지원사업 계획", type: "textarea" },
  { key: "milestones", ko: "마일스톤 (2·4·8주)", type: "list" }, { key: "risks", ko: "주요 위험과 대응", type: "textarea" },
];
export function CommercializationPlan() {
  const { t } = useI18n();
  const { teamId } = useTeam();
  const doc = useApi<any>(`/teams/${teamId}/worksheets/plan`, [teamId]);
  const ev = useApi<any[]>(`/teams/${teamId}/evidence`, [teamId]);
  const [v, setV] = useState<any>(null);
  const a = useAction();
  useEffect(() => { if (doc.data) setV(doc.data.rows?.[0] ?? {}); }, [doc.data]);
  const st = useAutosave(v, (x) => api.put(`/teams/${teamId}/worksheets/plan`, { rows: [x] }), Boolean(v));
  return (
    <div className="space-y-4">
      <PageHeader tone="navy" title={t("사업화 실행계획", "Commercialization plan")} sub={t("검증되지 않은 내용은 '가설' 또는 '향후 검증계획'으로 표시하세요.", "Mark unvalidated items as hypotheses.")}
        actions={<><span className="self-center text-xs text-slate-500">{st === "saved" ? t("자동 저장됨", "Autosaved") : ""}</span><Button variant="secondary" busy={a.busy === "s"} onClick={() => a.run("s", () => api.put(`/teams/${teamId}/worksheets/plan`, { rows: [v], snapshot: true }), t("버전을 저장했습니다.", "Saved."))}>{t("버전 저장", "Save version")}</Button></>} />
      <Card tone="navy">{!v ? <Spinner /> : <SchemaForm fields={PLAN_FIELDS} value={v} onChange={setV} lookups={{ evidence: ev.data ?? [] }} />}</Card>
    </div>
  );
}

export function Feedback() {
  const { t } = useI18n();
  const { teamId, canInstruct } = useTeam();
  return (
    <div className="space-y-4">
      <PageHeader title={t("인스트럭터 피드백·과제", "Instructor feedback & tasks")} />
      <CrudPanel title={t("피드백", "Feedback")} path={`/teams/${teamId}/feedback`} readOnly={!canInstruct}
        fields={[{ key: "kind", ko: t("구분", "Kind"), type: "select", options: ["comment", "office_hours", "report", "risk", "psf", "worksheet"] }, { key: "target", ko: t("대상", "Target"), type: "text" }, { key: "text", ko: t("내용", "Text"), type: "textarea", required: true }] as any}
        defaults={{ kind: "comment", target: "" }} columns={[{ key: "kind", label: t("구분", "Kind") }, { key: "target", label: t("대상", "Target") }, { key: "text", label: t("내용", "Text") }, { key: "createdAt", label: t("일시", "When"), render: (f) => String(f.createdAt).slice(0, 10) }]} />
      <CrudPanel title={t("추가 검증 과제", "Tasks")} path={`/teams/${teamId}/tasks`} readOnly={!canInstruct}
        fields={[{ key: "title", ko: t("과제", "Task"), type: "text", required: true }, { key: "detail", ko: t("상세", "Detail"), type: "textarea" }, { key: "due", ko: t("기한", "Due"), type: "date" }, { key: "status", ko: t("상태", "Status"), type: "select", options: ["open", "done"] }] as any}
        defaults={{ status: "open" }} columns={[{ key: "title", label: t("과제", "Task") }, { key: "detail", label: t("상세", "Detail") }, { key: "due", label: t("기한", "Due") }, { key: "status", label: t("상태", "Status") }]}
        rowActions={(x, reload) => x.status !== "done" && <Button variant="ghost" onClick={async () => { await api.post(`/teams/${teamId}/tasks/${x.id}/done`, {}); reload(); }}>{t("완료", "Done")}</Button>} />
    </div>
  );
}
