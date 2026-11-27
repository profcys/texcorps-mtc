import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { EVIDENCE_LEVELS, LESSONS_SEVEN, PRACTICE_60, PSF_FIVE, STAGE2_DECISIONS, WORKSHEETS, type FieldDef } from "@shared/constants";
import { CrudPanel } from "../components/CrudPanel";
import { PageHeader } from "../components/Layout";
import { EvidencePicker, SchemaForm } from "../components/SchemaForm";
import { AIBadge, Badge, Button, Card, Empty, ErrorBox, Field, List, Notice, Spinner, Tabs, useAction, cx } from "../components/ui";
import { api } from "../lib/api";
import { useApi, useAutosave } from "../lib/hooks";
import { useI18n } from "../lib/i18n";
import { useTeam, useTeamLookups } from "../lib/team";
import { S2Notice } from "./Stage2";

export function PsfDecisions() {
  const { t, L } = useI18n();
  const { teamId, canInstruct } = useTeam();
  const lk = useTeamLookups(teamId);
  const list = useApi<any[]>(`/teams/${teamId}/decisions`, [teamId]);
  const exps = useApi<any[]>(`/teams/${teamId}/experiments`, [teamId]);
  const [cur, setCur] = useState<any>(null);
  const [check, setCheck] = useState<any>(null);
  const [review, setReview] = useState({ status: "approved", comment: "" });
  const a = useAction();
  const open = async (d: any) => { setCur(d); setCheck(await api.get(`/teams/${teamId}/decisions/${d.id}/check`).catch(() => null)); };
  const save = async () => {
    const { id, hypothesisId, experimentId, psf, decision, rationale, supportIds, refuteIds, successCriteriaMet, falsificationMet, unresolved, nextExperiment, revisedHypotheses, bmcChanges } = cur;
    const body = { hypothesisId: hypothesisId || undefined, experimentId: experimentId || undefined, psf, decision: decision || null, rationale, supportIds, refuteIds, successCriteriaMet, falsificationMet, unresolved: (unresolved ?? []).filter(Boolean), nextExperiment, revisedHypotheses, bmcChanges };
    const r: any = await a.run("s", () => (id ? api.patch(`/teams/${teamId}/decisions/${id}`, body) : api.post(`/teams/${teamId}/decisions`, body)), t("저장했습니다.", "Saved."));
    if (r) { list.reload(); const d = id ? { ...cur } : r; await open(id ? (await api.get(`/teams/${teamId}/decisions/${id}`)) : d); }
  };
  const blank = () => ({ psf: Object.fromEntries(PSF_FIVE.map((p) => [p.key, { status: "unclear", supportIds: [], refuteIds: [], note: "" }])), decision: null, rationale: "", supportIds: [], refuteIds: [], successCriteriaMet: "unknown", falsificationMet: "unknown", unresolved: [], nextExperiment: "" });
  const locked = cur?.status === "final";
  return (
    <div className="space-y-4">
      <PageHeader tone="s2" title={t("PSF 판단", "PSF decision")} sub={t("PSF 판정 5항을 실제 증거로 채운 뒤 Proceed / Revise / Pivot / Insufficient Evidence를 교육생이 확정하고 인스트럭터가 검토합니다.", "")}
        actions={<Button variant="teal" onClick={() => { setCur(blank()); setCheck(null); }}>+ {t("새 판단", "New decision")}</Button>} />
      <S2Notice />
      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        <Card title={t("판단 기록", "Decisions")}>
          {!list.data ? <Spinner /> : !list.data.length ? <Empty>-</Empty> : list.data.map((d) => (
            <button key={d.id} onClick={() => open(d)} className={cx("mb-1 block w-full rounded border p-2 text-left text-sm", cur?.id === d.id && "border-s2-500 bg-s2-50")}>
              <Badge tone={d.status === "final" ? "green" : d.status === "student_confirmed" ? "s2" : "gray"}>{d.status === "final" ? t("확정", "Final") : d.status === "student_confirmed" ? t("교육생 확정·검토 대기", "Awaiting review") : t("작성 중", "Draft")}</Badge>
              <div className="mt-1 font-medium">{L(STAGE2_DECISIONS.find((x) => x.key === d.decision)) || t("미선택", "None")}</div>
              {d.needsRevalidation && <Badge tone="warn">{t("재검증 필요", "Revalidate")}</Badge>}
            </button>
          ))}
        </Card>
        {!cur ? <Empty>{t("판단 기록을 선택하거나 새로 만드세요.", "Select or create.")}</Empty> : (
          <div className="space-y-4">
            <Card title={t("대상", "Target")} tone="s2">
              <div className="grid gap-3 md:grid-cols-2">
                <Field label={t("검증 가설", "Hypothesis")}><select className="input" disabled={locked} value={cur.hypothesisId ?? ""} onChange={(e) => setCur({ ...cur, hypothesisId: e.target.value })}><option value="">-</option>{lk.hypotheses.map((h) => <option key={h.id} value={h.id}>{String(h.statement).slice(0, 90)}</option>)}</select></Field>
                <Field label={t("실험", "Experiment")}><select className="input" disabled={locked} value={cur.experimentId ?? ""} onChange={(e) => setCur({ ...cur, experimentId: e.target.value })}><option value="">-</option>{(exps.data ?? []).map((x) => <option key={x.id} value={x.id}>{x.code} {x.criteriaLocked ? "🔒" : ""} {x.successCriteria?.slice(0, 50)}</option>)}</select></Field>
              </div>
            </Card>
            <Card title={t("PSF 판정 5항", "PSF five criteria")} tone="s2">
              {PSF_FIVE.map((p) => { const c = cur.psf?.[p.key] ?? { status: "unclear", supportIds: [], refuteIds: [] }; const setC = (x: any) => setCur({ ...cur, psf: { ...cur.psf, [p.key]: { ...c, ...x } } }); return (
                <div key={p.key} className="mb-3 rounded border p-2">
                  <div className="flex flex-wrap items-center gap-2"><b className="w-40">{L(p)}</b>
                    {(["met", "not_met", "unclear"] as const).map((s) => <label key={s} className="text-sm"><input type="radio" disabled={locked} checked={c.status === s} onChange={() => setC({ status: s })} /> {s === "met" ? t("충족", "Met") : s === "not_met" ? t("미충족", "Not met") : t("불명확", "Unclear")}</label>)}
                  </div>
                  <div className="mt-1 grid gap-2 md:grid-cols-2"><div><span className="text-xs">{t("지지 증거", "Support")}</span><EvidencePicker disabled={locked} evidence={lk.evidence} value={c.supportIds ?? []} onChange={(v) => setC({ supportIds: v })} /></div><div><span className="text-xs">{t("반증 증거", "Refute")}</span><EvidencePicker disabled={locked} evidence={lk.evidence} value={c.refuteIds ?? []} onChange={(v) => setC({ refuteIds: v })} /></div></div>
                  <input className="input mt-1" disabled={locked} placeholder={t("메모", "Note")} value={c.note ?? ""} onChange={(e) => setC({ note: e.target.value })} />
                </div>
              ); })}
            </Card>
            <Card title={t("판단", "Decision")} tone="s2">
              <div className="grid gap-2 md:grid-cols-4">{STAGE2_DECISIONS.map((d) => <label key={d.key} className={cx("cursor-pointer rounded border p-2 text-sm", cur.decision === d.key && "border-s2-500 bg-s2-50")}><input type="radio" disabled={locked} checked={cur.decision === d.key} onChange={() => setCur({ ...cur, decision: d.key })} /> <b>{d.ko}</b><div className="text-xs text-slate-500">{d.desc}</div></label>)}</div>
              <div className="mt-3 grid gap-3 md:grid-cols-2">
                <Field label={t("판단 근거", "Rationale")} required><textarea className="input" disabled={locked} value={cur.rationale ?? ""} onChange={(e) => setCur({ ...cur, rationale: e.target.value })} /></Field>
                <Field label={t("다음 실험", "Next experiment")}><textarea className="input" disabled={locked} value={cur.nextExperiment ?? ""} onChange={(e) => setCur({ ...cur, nextExperiment: e.target.value })} /></Field>
                <div><span className="label">{t("지지 증거 (전체)", "All supporting evidence")}</span><EvidencePicker disabled={locked} evidence={lk.evidence} value={cur.supportIds ?? []} onChange={(v) => setCur({ ...cur, supportIds: v })} /></div>
                <div><span className="label">{t("반증 증거 (전체)", "All refuting evidence")}</span><EvidencePicker disabled={locked} evidence={lk.evidence} value={cur.refuteIds ?? []} onChange={(v) => setCur({ ...cur, refuteIds: v })} /></div>
                <Field label={t("사전 성공기준 충족", "Success criteria met")}><select className="input" disabled={locked} value={cur.successCriteriaMet} onChange={(e) => setCur({ ...cur, successCriteriaMet: e.target.value })}><option value="yes">{t("충족", "Yes")}</option><option value="partial">{t("부분", "Partial")}</option><option value="no">{t("미충족", "No")}</option><option value="unknown">{t("모름", "Unknown")}</option></select></Field>
                <Field label={t("반증 조건 충족", "Falsification met")}><select className="input" disabled={locked} value={cur.falsificationMet} onChange={(e) => setCur({ ...cur, falsificationMet: e.target.value })}><option value="no">{t("아니오", "No")}</option><option value="yes">{t("예 (반증됨)", "Yes")}</option><option value="unknown">{t("모름", "Unknown")}</option></select></Field>
                <Field label={t("미해결 가설 (한 줄에 하나)", "Unresolved")}><textarea className="input" disabled={locked} value={(cur.unresolved ?? []).join("\n")} onChange={(e) => setCur({ ...cur, unresolved: e.target.value.split("\n") })} /></Field>
                <Field label={t("수정된 가설 · BMC 변경", "Revised hypotheses · BMC")}><textarea className="input" disabled={locked} value={cur.revisedHypotheses ?? ""} onChange={(e) => setCur({ ...cur, revisedHypotheses: e.target.value })} /></Field>
              </div>
              {!locked && <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="teal" busy={a.busy === "s"} onClick={save}>{t("저장", "Save")}</Button>
                {cur.id && <Button variant="secondary" busy={a.busy === "p5"} onClick={async () => { const r: any = await a.run("p5", () => api.post(`/teams/${teamId}/decisions/${cur.id}/p5`, {})); if (r) setCur({ ...cur, aiSuggestion: r.aiSuggestion }); }}>P5 · {t("AI 판단안 받기", "AI suggestion")}</Button>}
                {cur.id && cur.status === "draft" && <Button busy={a.busy === "cf"} onClick={async () => { const r: any = await a.run("cf", () => api.post(`/teams/${teamId}/decisions/${cur.id}/confirm`, {}), t("교육생 판단을 확정했습니다.", "Confirmed.")); if (r) { list.reload(); open({ ...cur, status: r.status, warnings: r.warnings }); } }}>{t("교육생 판단 확정", "Confirm (student)")}</Button>}
              </div>}
              {check && (check.errors?.length > 0 || check.warnings?.length > 0) && <div className="mt-3 space-y-1">{check.errors.map((e: string) => <Notice key={e} tone="error">{e}</Notice>)}{check.warnings.map((w: string) => <Notice key={w} tone="warn">{w}</Notice>)}</div>}
              <div className="mt-2"><ErrorBox error={a.error} /></div>
            </Card>
            {cur.aiSuggestion && (
              <Card title={<span>[AI 판단안] <AIBadge /></span>}>
                <p className="text-sm"><b>{L(STAGE2_DECISIONS.find((x) => x.key === cur.aiSuggestion.decision))}</b> — {cur.aiSuggestion.rationale}</p>
                <p className="mt-1 text-xs text-slate-500">{t("AI 판단안은 참고용이며 판단 상태를 바꾸지 않습니다. 확정은 교육생과 인스트럭터가 합니다.", "AI never changes the decision status.")} · {cur.aiSuggestion.provider}/{cur.aiSuggestion.model}</p>
                {cur.aiSuggestion.raw && <div className="mt-2 grid gap-2 text-sm md:grid-cols-3"><div><b>{t("부족한 정보", "Missing")}</b><List items={cur.aiSuggestion.raw.missingInformation} /></div><div><b>{t("수정할 가설", "Revise")}</b><List items={cur.aiSuggestion.raw.hypothesesToRevise} /></div><div><b>{t("다음 실험", "Next")}</b><p>{cur.aiSuggestion.raw.nextExperiment}</p></div></div>}
              </Card>
            )}
            <Card title={t("인스트럭터 검토", "Instructor review")}>
              <div className="text-sm">{t("상태", "Status")}: <b>{cur.instructorReview?.status ?? "pending"}</b> {cur.instructorReview?.comment && `— ${cur.instructorReview.comment}`}</div>
              {canInstruct && cur.status === "student_confirmed" && (
                <div className="mt-2 flex flex-wrap items-end gap-2">
                  <select className="input w-44" value={review.status} onChange={(e) => setReview({ ...review, status: e.target.value })}><option value="approved">{t("승인", "Approve")}</option><option value="revision">{t("수정 요청", "Request revision")}</option><option value="rejected">{t("반려", "Reject")}</option></select>
                  <input className="input flex-1" placeholder={t("의견", "Comment")} value={review.comment} onChange={(e) => setReview({ ...review, comment: e.target.value })} />
                  <Button busy={a.busy === "rv"} onClick={async () => { if (await a.run("rv", () => api.post(`/teams/${teamId}/decisions/${cur.id}/review`, review), t("검토를 저장했습니다.", "Reviewed."))) { list.reload(); open(await api.get(`/teams/${teamId}/decisions/${cur.id}`)); } }}>{t("검토 저장", "Save review")}</Button>
                </div>
              )}
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}

const CARD_FIELDS: FieldDef[] = [
  { key: "hypothesis", ko: "검증 가설 (Worksheet A)", type: "textarea" }, { key: "target", ko: "인터뷰 대상 역할 (Worksheet B)", type: "text" },
  { key: "preQuestions", ko: "제시 전 문제 질문 (교육생 작성)", type: "list" }, { key: "scene", ko: "보여줄 MVP·Snippet 장면 (3분 이내)", type: "textarea" },
  { key: "observe", ko: "관찰할 행동 (6항 중)", type: "textarea" }, { key: "success", ko: "성공 기준", type: "textarea" }, { key: "falsification", ko: "반증 조건", type: "textarea" },
  { key: "followupAsk", ko: "요청할 후속 행동", type: "text" }, { key: "closing", ko: "마무리 질문", type: "list" },
];

export function Worksheets() {
  const { key = "A" } = useParams();
  const nav = useNavigate();
  const { t, locale } = useI18n();
  const { teamId, base, team } = useTeam();
  const lk = useTeamLookups(teamId);
  const ws = key === "card" ? { key: "card", ko: "PSF 인터뷰 설계 카드", en: "PSF interview design card", slot: "58~60분", done: "가설·대상·질문·장면·관찰·기준·후속 행동이 한 장에", fields: CARD_FIELDS, repeat: false } : WORKSHEETS.find((w) => w.key === key)!;
  const doc = useApi<any>(`/teams/${teamId}/worksheets/${key}`, [teamId, key]);
  const versions = useApi<any[]>(`/teams/${teamId}/worksheets/${key}/versions`, [teamId, key]);
  const interviews = useApi<any[]>(key === "D" ? `/teams/${teamId}/realInterviews` : null, [teamId, key]);
  const [rows, setRows] = useState<any[] | null>(null);
  const [warn, setWarn] = useState<string[]>([]);
  const a = useAction();
  useEffect(() => { if (doc.data) { setRows(doc.data.rows?.length ? doc.data.rows : [{}]); setWarn(doc.data.warnings ?? []); } }, [doc.data]);
  const state = useAutosave(rows, async (r) => { const res: any = await api.put(`/teams/${teamId}/worksheets/${key}`, { rows: r }); setWarn(res.warnings ?? []); }, Boolean(rows) && key !== "D");
  return (
    <div className="space-y-4">
      <PageHeader tone="s2" title={`${key === "card" ? "" : `Worksheet ${key} · `}${locale === "en" ? ws.en : ws.ko}`} sub={<>{t("실습 시간", "Slot")}: {ws.slot} · {t("완료 기준", "Done when")}: {ws.done}{(ws as any).ai && <> · AI: {(ws as any).ai}</>}</>}
        actions={<><span className="self-center text-xs text-slate-500">{state === "saving" ? t("저장 중…", "Saving…") : state === "saved" ? t("자동 저장됨", "Autosaved") : ""}</span>
          <Button variant="secondary" busy={a.busy === "snap"} onClick={async () => { if (await a.run("snap", () => api.put(`/teams/${teamId}/worksheets/${key}`, { rows, snapshot: true, note: "manual" }), t("버전을 저장했습니다.", "Version saved."))) { doc.reload(); versions.reload(); } }}>{t("버전 저장", "Save version")}</Button>
          <Button variant="secondary" onClick={() => window.print()}>{t("인쇄·PDF", "Print/PDF")}</Button></>} />
      <Tabs value={key} onChange={(k) => nav(`${base}/s2/worksheets/${k}`)} tabs={[...WORKSHEETS.map((w) => ({ key: w.key, label: `${w.key}. ${locale === "en" ? w.en : w.ko}` })), { key: "card", label: t("PSF 인터뷰 설계 카드", "PSF card") }]} />
      {warn.map((w) => <Notice key={w} tone="warn">{w}</Notice>)}
      {key === "D" ? (
        <Card title={t("실제 인터뷰 기록 집계", "Interview records")}>{!interviews.data ? <Spinner /> : !interviews.data.length ? <Empty><Link className="underline" to={`${base}/s2/interviews`}>{t("실제 고객 인터뷰 기록하기", "Record interviews")}</Link></Empty> : (
          <table className="tbl"><thead><tr><th>{t("일시", "Date")}</th><th>{t("역할", "Role")}</th><th>{t("말 (발언)", "Said")}</th><th>{t("행동 (과거·관찰)", "Did")}</th><th>{t("관찰 6항 기록 수", "Obs. filled")}</th></tr></thead>
            <tbody>{interviews.data.map((i) => <tr key={i.id}><td>{i.date}</td><td>{i.role}</td><td><List items={i.quotes} /></td><td><List items={[...(i.pastBehaviors ?? []), ...(i.observedBehaviors ?? [])]} /></td><td>{Object.values(i.observations ?? {}).filter((v) => String(v).trim()).length}/6</td></tr>)}</tbody></table>
        )}</Card>
      ) : !rows ? <Spinner /> : (
        <>
          {rows.map((r, i) => (
            <Card key={i} title={ws.repeat ? `#${i + 1}` : undefined} actions={ws.repeat && rows.length > 1 && <Button variant="ghost" className="text-rose-600" onClick={() => setRows(rows.filter((_, j) => j !== i))}>{t("삭제", "Remove")}</Button>}>
              <SchemaForm fields={ws.fields} value={r} onChange={(v) => setRows(rows.map((x, j) => (j === i ? v : x)))} lookups={{ hypotheses: lk.hypotheses, evidence: lk.evidence, businessType: team.businessType }} />
            </Card>
          ))}
          {ws.repeat && <Button variant="secondary" onClick={() => setRows([...rows, {}])}>+ {t("행 추가", "Add row")}</Button>}
        </>
      )}
      {(versions.data ?? []).length > 0 && <Card title={t("버전 기록", "Versions")}><ul className="text-sm">{versions.data!.map((v) => <li key={v.id}>v{v.version} · {String(v.at).slice(0, 16).replace("T", " ")} {v.note}</li>)}</ul></Card>}
      <ErrorBox error={a.error} />
    </div>
  );
}

export function OfficeHours() {
  const { t } = useI18n();
  const { teamId, canInstruct } = useTeam();
  const lk = useTeamLookups(teamId);
  const [rv, setRv] = useState<Record<string, { status: string; comment: string }>>({});
  const a = useAction();
  return (
    <div className="space-y-4">
      <PageHeader tone="s2" title="Office Hours" sub={t("제출물 10항을 작성해 인스트럭터 피드백을 받습니다.", "")} />
      <CrudPanel title={t("Office Hours 제출", "Submissions")} path={`/teams/${teamId}/officeHours`} tone="s2" lookups={{ evidence: lk.evidence }}
        fields={[{ key: "session", ko: t("회차", "Session"), type: "text" }, { key: "initialHypothesis", ko: t("① 초기 가설", "Initial hypothesis"), type: "textarea" }, { key: "recentActivities", ko: t("② 최근 검증 활동", "Recent activities"), type: "textarea" },
          { key: "interviews", ko: t("③ 수행 인터뷰", "Interviews"), type: "textarea" }, { key: "supportEvidence", ko: t("④ 지지 증거", "Support"), type: "evidenceRefs" }, { key: "refuteEvidence", ko: t("⑤ 반증 증거", "Refute"), type: "evidenceRefs" },
          { key: "currentDecision", ko: t("⑥ 현재 판단", "Current decision"), type: "text" }, { key: "changedBmc", ko: t("⑦ 변경된 BMC", "Changed BMC"), type: "textarea" }, { key: "changedMvp", ko: t("⑧ 변경된 MVP", "Changed MVP"), type: "textarea" },
          { key: "missingValidation", ko: t("⑨ 미검증 사항", "Missing validation"), type: "textarea" }, { key: "nextExperiments", ko: t("⑩ 다음 실험", "Next experiments"), type: "textarea" }] as any}
        columns={[{ key: "session", label: t("회차", "Session") }, { key: "currentDecision", label: t("현재 판단", "Decision") }, { key: "status", label: t("상태", "Status"), render: (o) => <Badge tone={o.status === "approved" ? "green" : o.status === "submitted" ? "s2" : "warn"}>{o.status}</Badge> }, { key: "instructorComment", label: t("인스트럭터 의견", "Instructor") }]}
        rowActions={(o, reload) => canInstruct && <span className="inline-flex gap-1"><select className="input w-36" value={rv[o.id]?.status ?? "approved"} onChange={(e) => setRv({ ...rv, [o.id]: { comment: rv[o.id]?.comment ?? "", status: e.target.value } })}><option value="approved">{t("승인", "Approve")}</option><option value="revision_requested">{t("수정 요청", "Revise")}</option><option value="additional_validation">{t("추가 검증 지시", "More validation")}</option><option value="rejected">{t("반려", "Reject")}</option></select>
          <input className="input w-40" placeholder={t("의견", "Comment")} value={rv[o.id]?.comment ?? ""} onChange={(e) => setRv({ ...rv, [o.id]: { status: rv[o.id]?.status ?? "approved", comment: e.target.value } })} />
          <Button variant="ghost" onClick={async () => { if (await a.run(o.id, () => api.post(`/teams/${teamId}/officeHours/${o.id}/review`, rv[o.id] ?? { status: "approved", comment: "" }))) reload(); }}>{t("검토", "Review")}</Button></span>} />
      <ErrorBox error={a.error} />
    </div>
  );
}

export function Lessons() {
  const { t } = useI18n();
  const { teamId } = useTeam();
  const lk = useTeamLookups(teamId);
  return (
    <div className="space-y-4">
      <PageHeader tone="s2" title="Lessons Learned" sub={t("7개 질문에 답하고 관련 가설·증거·BMC 버전을 연결합니다.", "")} />
      <CrudPanel title="Lessons Learned" path={`/teams/${teamId}/lessons`} tone="s2" lookups={{ evidence: lk.evidence }}
        fields={[{ key: "context", ko: t("구분", "Context"), type: "select", options: ["general", "OH", "MP", "FP"] }, ...LESSONS_SEVEN.map((q, i) => ({ key: `a${i}`, ko: `${i + 1}. ${q}`, type: "textarea" })), { key: "evidenceIds", ko: t("관련 증거", "Evidence"), type: "evidenceRefs" }] as any}
        toPayload={(v) => ({ context: v.context ?? "general", evidenceIds: v.evidenceIds ?? [], answers: LESSONS_SEVEN.map((_, i) => v[`a${i}`] ?? v.answers?.[i] ?? "") })}
        defaults={{ context: "general" }}
        columns={[{ key: "context", label: t("구분", "Context") }, { key: "answers", label: t("발견", "Found"), render: (l) => l.answers?.[3] }, { key: "a5", label: t("수정", "Changed"), render: (l) => l.answers?.[5] }, { key: "a6", label: t("다음 검증", "Next"), render: (l) => l.answers?.[6] }, { key: "createdAt", label: t("일시", "When"), render: (l) => String(l.createdAt).slice(0, 10) }]} />
    </div>
  );
}

export function Roadmap() {
  const { t } = useI18n();
  const { teamId, team } = useTeam();
  const market = (["B2C", "B2B", "B2G"].includes(team.businessType) ? team.businessType : "B2B") as string;
  const defs = useApi<any>(`/roadmap-defaults/${market}`, [market]);
  return (
    <div className="space-y-4">
      <PageHeader tone="s2" title={t("PMF/POF 2·4·8주 로드맵", "PMF/POF 2·4·8-week roadmap")} sub={defs.data?.note} />
      {defs.data && <div className="grid gap-3 md:grid-cols-3">{(["w2", "w4", "w8"] as const).map((w) => <Card key={w} title={`${market} · ${w.slice(1)}${t("주", " weeks")}`} tone="s2"><List items={defs.data[w]} /></Card>)}</div>}
      <CrudPanel title={t("팀 로드맵", "Team roadmap")} path={`/teams/${teamId}/roadmaps`} tone="s2" defaults={{ market, week2: defs.data?.w2, week4: defs.data?.w4, week8: defs.data?.w8 }}
        fields={[{ key: "market", ko: t("시장", "Market"), type: "select", options: ["B2C", "B2B", "B2G"] }, { key: "targetCustomer", ko: t("목표 고객", "Target"), type: "textarea" }, { key: "psfEvidence", ko: t("PSF 관련 증거", "PSF evidence"), type: "textarea" },
          { key: "psfSufficient", ko: t("PSF 증거가 충분함", "PSF sufficient"), type: "checkbox" }, { key: "week2", ko: t("2주 계획", "Week 2"), type: "list" }, { key: "week4", ko: t("4주 계획", "Week 4"), type: "list" }, { key: "week8", ko: t("8주 계획", "Week 8"), type: "list" },
          { key: "metrics", ko: t("검증 지표", "Metrics"), type: "textarea" }, { key: "criteria", ko: t("판단 기준", "Criteria"), type: "textarea" }, { key: "owner", ko: t("담당자", "Owner"), type: "text" }] as any}
        columns={[{ key: "market", label: t("시장", "Market") }, { key: "targetCustomer", label: t("목표 고객", "Target") }, { key: "psfSufficient", label: "PSF", render: (r) => (r.psfSufficient ? "✅" : <Badge tone="warn">{t("PSF 추가 검증 필요", "More PSF needed")}</Badge>) }, { key: "week2", label: t("2주", "W2") }, { key: "owner", label: t("담당", "Owner") }]} />
    </div>
  );
}

export function Practice60() {
  const { t } = useI18n();
  const { base } = useTeam();
  const [start, setStart] = useState<number | null>(() => { try { const v = localStorage.getItem("practice60"); return v ? Number(v) : null; } catch { return null; } });
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  const min = start ? (now - start) / 60000 : 0;
  const link = (p: string) => (p === "mock-interview" ? `${base}/mock/2` : p === "psf-card" ? `${base}/s2/worksheets/card` : `${base}/s2/${p}`);
  return (
    <div className="space-y-4">
      <PageHeader tone="s2" title={t("60분 실습 모드", "60-minute practice")} sub={t("강의 실습 시간표에 맞춰 워크시트와 모의 인터뷰를 순서대로 진행합니다. 100분 강의는 이론·실습·모의 인터뷰·증거 분석·팀별 피드백·후속 현장 검증계획으로 구성됩니다.", "")}
        actions={<>{!start ? <Button variant="teal" onClick={() => { const s = Date.now(); setStart(s); try { localStorage.setItem("practice60", String(s)); } catch { /* */ } }}>{t("실습 시작", "Start")}</Button> : <Button variant="secondary" onClick={() => { setStart(null); try { localStorage.removeItem("practice60"); } catch { /* */ } }}>{t("초기화", "Reset")}</Button>}</>} />
      {start && <div className="text-3xl font-bold text-s2-700">{String(Math.floor(min)).padStart(2, "0")}:{String(Math.floor((min % 1) * 60)).padStart(2, "0")} <span className="text-base font-normal text-slate-500">/ 60:00</span></div>}
      <div className="space-y-2">{PRACTICE_60.map((p) => { const active = Boolean(start) && min >= p.from && min < p.to; const done = Boolean(start) && min >= p.to; return (
        <Link key={p.from} to={link(p.path)} className={cx("card flex items-center gap-3", active && "ring-2 ring-s2-500", done && "opacity-60")}>
          <span className="w-24 font-mono text-sm">{p.from}~{p.to}{t("분", "m")}</span><span className="flex-1">{p.ko}</span>{active && <Badge tone="s2">{t("진행 중", "Now")}</Badge>}{done && <Badge tone="green">✓</Badge>}
        </Link>
      ); })}</div>
      <Notice tone="info">{t("모의 인터뷰는 연습용이며, 실습 결과물의 증거 수준은 실제 고객 기록이 없으면 '없음'이 정답입니다.", "Mock interviews are practice; with no real records the evidence is 'none'.")} {EVIDENCE_LEVELS[0].key}~{EVIDENCE_LEVELS[5].key}</Notice>
    </div>
  );
}
