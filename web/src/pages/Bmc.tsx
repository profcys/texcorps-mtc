import { useEffect, useRef, useState } from "react";
import { BMC_BLOCKS, HYPOTHESIS_STATUSES } from "@shared/constants";
import { CrudPanel } from "../components/CrudPanel";
import { PageHeader } from "../components/Layout";
import { AIBadge, Badge, Button, Card, Empty, ErrorBox, List, Modal, Notice, Spinner, useAction, cx } from "../components/ui";
import { api } from "../lib/api";
import { useApi, useAutosave } from "../lib/hooks";
import { useI18n } from "../lib/i18n";
import { pickerAvailable, pickGoogleFile } from "../lib/picker";
import { useTeam } from "../lib/team";

/** Standard BMC canvas layout (KP | KA/KR | VP | CR/CH | CS ; Cost | Revenue). */
const GRID: Record<string, string> = {
  keyPartnerships: "md:col-start-1 md:row-start-1 md:row-span-2", keyActivities: "md:col-start-2 md:row-start-1", keyResources: "md:col-start-2 md:row-start-2",
  valuePropositions: "md:col-start-3 md:row-start-1 md:row-span-2", customerRelationships: "md:col-start-4 md:row-start-1", channels: "md:col-start-4 md:row-start-2",
  customerSegments: "md:col-start-5 md:row-start-1 md:row-span-2", costStructure: "md:col-start-1 md:col-span-2 md:row-start-3 lg:col-span-2", revenueStreams: "md:col-start-3 md:col-span-3 md:row-start-3",
};
const ORIGIN: Record<string, { ko: string; tone: string }> = { upload: { ko: "업로드", tone: "gray" }, user: { ko: "직접", tone: "s1" }, ai_accepted: { ko: "AI 제안 수용", tone: "ai" }, ai_modified: { ko: "AI 제안 수정", tone: "ai" } };

export function BmcCanvas({ blocks, onChange, readOnly, highlight }: { blocks: any; onChange?: (b: any) => void; readOnly?: boolean; highlight?: Record<string, "add" | "mod" | "del"> }) {
  const { L, t } = useI18n();
  const upd = (k: string, items: any[]) => onChange?.({ ...blocks, [k]: items });
  return (
    <div className="grid gap-2 md:grid-cols-5 md:grid-rows-[minmax(150px,auto)_minmax(150px,auto)_minmax(110px,auto)]">
      {BMC_BLOCKS.map((b) => (
        <div key={b.key} className={cx("rounded-lg border border-s1-100 bg-white p-2", GRID[b.key])}>
          <div className="mb-1 flex items-center justify-between"><span className="text-xs font-bold text-navy-700">{L(b)}</span>
            {!readOnly && <button className="rounded px-1 text-s1-600 hover:bg-s1-50" aria-label={t("항목 추가", "Add item")} onClick={() => upd(b.key, [...(blocks[b.key] ?? []), { id: `n${Date.now()}`, text: "", origin: "user", hypothesisIds: [], evidenceIds: [] }])}>＋</button>}
          </div>
          <div className="space-y-1">
            {(blocks[b.key] ?? []).map((i: any, idx: number) => (
              <div key={i.id} className={cx("group flex items-start gap-1 rounded border px-1.5 py-1 text-sm", highlight?.[i.id] === "add" ? "border-emerald-400 bg-emerald-50" : highlight?.[i.id] === "mod" ? "border-orange-300 bg-orange-50" : "border-slate-100 bg-slate-50")}>
                {readOnly ? <span className="flex-1 whitespace-pre-wrap">{i.text}</span> : (
                  <textarea rows={Math.max(1, Math.ceil((i.text?.length ?? 0) / 28))} className="flex-1 resize-none bg-transparent outline-none" value={i.text}
                    onChange={(e) => upd(b.key, blocks[b.key].map((x: any, j: number) => (j === idx ? { ...x, text: e.target.value, origin: x.origin === "upload" || x.origin === "ai_accepted" ? "user" : x.origin } : x)))} />
                )}
                {i.origin && i.origin !== "user" && <Badge tone={ORIGIN[i.origin]?.tone}>{ORIGIN[i.origin]?.ko}</Badge>}
                {!readOnly && <button className="invisible text-slate-400 hover:text-rose-600 group-hover:visible" aria-label={t("삭제", "Delete")} onClick={() => upd(b.key, blocks[b.key].filter((_: any, j: number) => j !== idx))}>✕</button>}
              </div>
            ))}
            {!(blocks[b.key] ?? []).length && <div className="text-xs text-slate-400">{t("(미작성)", "(empty)")}</div>}
          </div>
        </div>
      ))}
    </div>
  );
}

export function BmcPage({ milestone }: { milestone?: "final" }) {
  const { t, L } = useI18n();
  const { teamId, reload: reloadTeam, canInstruct, isLead } = useTeam();
  const { data, error, loading, reload } = useApi<any>(`/teams/${teamId}/bmc`, [teamId]);
  const [blocks, setBlocks] = useState<any>(null);
  const [reason, setReason] = useState("");
  const [analysis, setAnalysis] = useState<any>(null);
  const [view, setView] = useState<any>(null);
  const [cmp, setCmp] = useState<{ a: string; b: string; res?: any }>({ a: "", b: "" });
  const fileRef = useRef<HTMLInputElement>(null);
  const a = useAction();
  useEffect(() => { if (data) { setBlocks(data.draft.blocks); setAnalysis(data.latestAnalysis); } }, [data]);
  const saveState = useAutosave(blocks, (b) => api.put(`/teams/${teamId}/bmc/draft`, { blocks: b }), Boolean(blocks));
  const upload = async (f: File) => {
    const fd = new FormData(); fd.append("file", f);
    const r: any = await a.run("up", () => api.post(`/teams/${teamId}/bmc/upload`, fd), t("업로드 및 AI 분석이 완료되었습니다.", "Uploaded and analyzed."));
    if (r) { setAnalysis(r.analysis); reload(); reloadTeam(); }
  };
  const importGoogle = async () => {
    const f = await a.run("g", () => pickGoogleFile()); if (!f) return;
    const r: any = await a.run("g", () => api.post(`/teams/${teamId}/bmc/import-google`, { fileId: f.id }), t("Google 파일 분석이 완료되었습니다.", "Imported."));
    if (r) { setAnalysis(r.analysis); reload(); reloadTeam(); }
  };
  const commit = async () => {
    await api.put(`/teams/${teamId}/bmc/draft`, { blocks });
    const r = await a.run("c", () => api.post(`/teams/${teamId}/bmc/commit`, { reason, milestone: milestone ?? null, stage: milestone ? "final" : "manual" }), t("새 BMC 버전이 저장되었습니다.", "Version saved."));
    if (r) { setReason(""); reload(); reloadTeam(); }
  };
  if (loading && !data) return <Spinner />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  return (
    <div className="space-y-4">
      <PageHeader tone={milestone ? "navy" : undefined} title={milestone ? t("최종 BMC", "Final BMC") : t("BMC 등록 및 편집", "BMC")}
        sub={milestone ? t("1·2단계 검증 결과를 반영한 최종 BMC를 확정합니다(팀장).", "Confirm the final BMC (team lead).") : t("PDF·Word·Excel·PowerPoint·CSV·이미지·Google 문서를 업로드하면 AI가 9개 영역으로 분류합니다. 분석 결과는 바로 수정할 수 있으며 자동 저장됩니다.", "Upload a file; AI classifies it into 9 blocks.")}
        actions={<>
          {!milestone && <><input ref={fileRef} type="file" hidden accept=".pdf,.docx,.xlsx,.pptx,.csv,.png,.jpg,.jpeg,.txt" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
          <Button busy={a.busy === "up"} onClick={() => fileRef.current?.click()}>{t("파일 업로드", "Upload file")}</Button>
          <Button variant="secondary" busy={a.busy === "g"} disabled={!pickerAvailable} title={pickerAvailable ? "" : "Google Picker 미설정"} onClick={importGoogle}>{t("Google 문서 불러오기", "From Google Drive")}</Button></>}
        </>} />
      {a.busy === "up" && <Notice>{t("파일을 분석하고 있습니다. 문서 길이에 따라 30초~2분 정도 걸릴 수 있습니다.", "Analyzing…")}</Notice>}
      <ErrorBox error={a.error} />
      <Card title={<span>{t("BMC 캔버스", "BMC canvas")} <span className="ml-2 text-xs font-normal text-slate-500">{saveState === "saving" ? t("저장 중…", "Saving…") : saveState === "saved" ? t("자동 저장됨", "Autosaved") : saveState === "error" ? t("자동 저장 실패", "Autosave failed") : ""}</span></span>}
        actions={<><input className="input w-64" placeholder={t("변경 사유 (버전 기록)", "Reason for change")} value={reason} onChange={(e) => setReason(e.target.value)} />
          <Button busy={a.busy === "c"} disabled={milestone && !isLead} onClick={commit}>{milestone ? t("최종 BMC로 저장", "Save as final") : t("버전 저장", "Save version")}</Button></>}>
        {blocks && <BmcCanvas blocks={blocks} onChange={setBlocks} />}
        <p className="mt-2 text-xs text-slate-500">{t("BMC가 변경되면 연결된 가설·1단계 결과·실험은 '재검증 필요'로 표시됩니다. 각 검증 결과는 당시 BMC 버전과 연결되어 보존됩니다.", "Changes mark linked results as needing revalidation.")}</p>
      </Card>
      {analysis && (
        <Card title={<span>{t("AI 초기 분석", "AI initial analysis")} <AIBadge /></span>}>
          <p className="text-sm">{analysis.summary}</p>
          {analysis.missingBlocks?.length > 0 && <Notice tone="warn">{t("누락된 영역", "Missing blocks")}: {analysis.missingBlocks.map((k: string) => L(BMC_BLOCKS.find((b) => b.key === k))).join(", ")}</Notice>}
          <div className="mt-3 grid gap-3 text-sm md:grid-cols-3">
            <div><b>{t("고객 문제", "Customer problems")}</b><List items={analysis.customerProblems} /></div>
            <div><b>{t("기대 이익", "Expected gains")}</b><List items={analysis.expectedGains} /></div>
            <div><b>{t("기존 대안", "Alternatives")}</b><List items={analysis.alternatives} /></div>
            <div><b>{t("제품·서비스 정의", "Product definition")}</b><p>{analysis.productDefinition}</p></div>
            <div><b>{t("시장 분류", "Market")}</b><p>{analysis.marketClassification}</p><b>{t("산업 분류", "Industry")}</b><p>{analysis.industryClassification}</p></div>
            <div><b>{t("논리적 일관성", "Logical consistency")}</b><p>{analysis.logicalConsistency}</p></div>
            <div className="md:col-span-3"><b>{t("추가 입력 필요", "Additional inputs needed")}</b><List items={analysis.additionalInputsNeeded} /></div>
          </div>
        </Card>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={t("버전 기록", "Versions")}>
          {!data.versions.length ? <Empty>{t("저장된 버전이 없습니다.", "No versions.")}</Empty> : (
            <table className="tbl"><thead><tr><th>{t("버전", "Ver")}</th><th>{t("사유", "Reason")}</th><th>{t("일시", "When")}</th><th /></tr></thead>
              <tbody>{[...data.versions].reverse().map((v: any) => (
                <tr key={v.id}>
                  <td><b>{v.label}</b> {v.id === data.currentVersionId && <Badge tone="s1">{t("현재", "Current")}</Badge>} {v.approved && <Badge tone="green">{t("승인", "Approved")}</Badge>} {v.milestone && <Badge>{v.milestone}</Badge>}</td>
                  <td>{v.reason}</td><td className="whitespace-nowrap text-xs">{String(v.createdAt).slice(0, 16).replace("T", " ")}</td>
                  <td className="whitespace-nowrap">
                    <Button variant="ghost" onClick={async () => setView(await api.get(`/teams/${teamId}/bmc/versions/${v.id}`))}>{t("보기", "View")}</Button>
                    <Button variant="ghost" onClick={async () => { if (window.confirm(t(`${v.label}을 복원하여 새 버전으로 저장할까요?`, "Restore as new version?")) && (await a.run("r", () => api.post(`/teams/${teamId}/bmc/versions/${v.id}/restore`, {}), t("복원되었습니다.", "Restored.")))) { reload(); reloadTeam(); } }}>{t("복원", "Restore")}</Button>
                    {canInstruct && !v.approved && <Button variant="ghost" onClick={async () => { if (await a.run("ap", () => api.post(`/teams/${teamId}/bmc/versions/${v.id}/approve`, {}), t("승인되었습니다.", "Approved."))) reload(); }}>{t("승인", "Approve")}</Button>}
                  </td>
                </tr>
              ))}</tbody></table>
          )}
        </Card>
        <Card title={t("버전 비교", "Compare versions")}>
          <div className="flex gap-2">
            {(["a", "b"] as const).map((k) => <select key={k} className="input" value={cmp[k]} onChange={(e) => setCmp({ ...cmp, [k]: e.target.value })}><option value="">-</option>{data.versions.map((v: any) => <option key={v.id} value={v.id}>{v.label}</option>)}</select>)}
            <Button disabled={!cmp.a || !cmp.b} onClick={async () => { const res = await a.run("cmp", () => api.get(`/teams/${teamId}/bmc/compare?a=${cmp.a}&b=${cmp.b}`)); if (res) setCmp({ ...cmp, res }); }}>{t("비교", "Compare")}</Button>
          </div>
          {cmp.res && (
            <div className="mt-3 space-y-2 text-sm">
              {cmp.res.diff.filter((d: any) => d.added.length || d.removed.length || d.modified.length).map((d: any) => (
                <div key={d.block} className="rounded border p-2"><b>{L(BMC_BLOCKS.find((b) => b.key === d.block))}</b>
                  {d.added.map((i: any) => <div key={i.id} className="text-emerald-700">+ {i.text}</div>)}
                  {d.removed.map((i: any) => <div key={i.id} className="text-rose-700 line-through">− {i.text}</div>)}
                  {d.modified.map((m: any) => <div key={m.after.id} className="text-orange-700">~ {m.before.text} → {m.after.text}</div>)}
                </div>
              ))}
              {!cmp.res.diff.some((d: any) => d.added.length || d.removed.length || d.modified.length) && <Empty>{t("변경 사항 없음", "No changes")}</Empty>}
            </div>
          )}
        </Card>
      </div>
      <Modal open={Boolean(view)} onClose={() => setView(null)} title={view?.label} wide>{view && <><p className="mb-2 text-sm text-slate-500">{view.reason}</p><BmcCanvas blocks={view.blocks} readOnly /></>}</Modal>
    </div>
  );
}

/** AI-based BMC improvement suggestions; student accepts/edits/rejects (spec ch9.11). */
export function BmcImprove() {
  const { t, L } = useI18n();
  const { teamId } = useTeam();
  const sug = useApi<any[]>(`/teams/${teamId}/bmc/suggestions`, [teamId]);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const a = useAction();
  const act = async (s: any, action: "accept" | "reject") => { if (await a.run(s.id, () => api.post(`/teams/${teamId}/bmc/suggestions/${s.id}/${action}`, { text: edits[s.id] ?? s.text }), action === "accept" ? t("편집 중인 BMC에 반영했습니다. BMC 화면에서 버전 저장하세요.", "Applied to draft.") : t("거절했습니다.", "Rejected."))) sug.reload(); };
  const pending = (sug.data ?? []).filter((s) => s.status === "pending");
  return (
    <div className="space-y-4">
      <PageHeader tone="s1" title={t("BMC 개선 (AI 제안)", "BMC improvement")} sub={t("AI 제안은 수용·수정·거절할 수 있으며, 수용한 내용만 편집 중인 BMC에 반영됩니다.", "Accept, edit or reject AI suggestions.")}
        actions={<Button busy={a.busy === "gen"} onClick={async () => { if (await a.run("gen", () => api.post(`/teams/${teamId}/bmc/suggestions/generate`, {}), t("AI 개선 제안을 생성했습니다.", "Generated."))) sug.reload(); }}>{t("AI 개선 제안 생성", "Generate suggestions")}</Button>} />
      <ErrorBox error={a.error} />
      {!sug.data ? <Spinner /> : !pending.length ? <Empty>{t("검토할 제안이 없습니다.", "No pending suggestions.")}</Empty> : pending.map((s) => (
        <Card key={s.id} title={<span>{L(BMC_BLOCKS.find((b) => b.key === s.block))} · {s.action === "add" ? t("추가", "Add") : s.action === "modify" ? t("수정", "Modify") : t("삭제", "Delete")} <AIBadge /></span>}
          actions={<><Button variant="teal" busy={a.busy === s.id} onClick={() => act(s, "accept")}>{t("수용", "Accept")}</Button><Button variant="secondary" onClick={() => act(s, "reject")}>{t("거절", "Reject")}</Button></>}>
          <textarea className="input" value={edits[s.id] ?? s.text} onChange={(e) => setEdits({ ...edits, [s.id]: e.target.value })} />
          <p className="mt-1 text-sm text-slate-600">{t("근거", "Rationale")}: {s.rationale}</p>
          {s.source && <p className="text-xs text-slate-400">{s.source}</p>}
        </Card>
      ))}
      {(sug.data ?? []).filter((s) => s.status !== "pending").length > 0 && (
        <Card title={t("처리된 제안", "Processed")}><ul className="text-sm">{sug.data!.filter((s) => s.status !== "pending").map((s) => <li key={s.id}><Badge tone={s.status === "accepted" ? "green" : "gray"}>{s.status === "accepted" ? t("수용", "Accepted") : t("거절", "Rejected")}</Badge> {s.text}</li>)}</ul></Card>
      )}
    </div>
  );
}

export function Hypotheses() {
  const { t, L } = useI18n();
  const { teamId } = useTeam();
  return (
    <div className="space-y-4">
      <PageHeader title={t("가설 관리", "Hypotheses")} sub={t("가설을 수정하면 이전 내용이 버전으로 보존되고, 연결된 실험·판단은 '재검증 필요'로 표시됩니다.", "Edits keep history; linked results need revalidation.")} />
      <CrudPanel title={t("가설 목록", "Hypotheses")} path={`/teams/${teamId}/hypotheses`}
        fields={[
          { key: "statement", ko: t("가설", "Statement"), type: "textarea", required: true }, { key: "block", ko: t("BMC 영역", "BMC block"), type: "bmcBlock" },
          { key: "isCritical", ko: t("핵심 가설", "Critical"), type: "checkbox" }, { key: "status", ko: t("상태", "Status"), type: "select", options: HYPOTHESIS_STATUSES.map((s) => s.key) },
          { key: "impact", ko: t("사업 영향도 (1-5)", "Impact"), type: "number" }, { key: "uncertainty", ko: t("불확실성 (1-5)", "Uncertainty"), type: "number" },
          { key: "successCriteria", ko: t("성공 판단기준", "Success criteria"), type: "textarea" }, { key: "falsificationCondition", ko: t("반증 조건", "Falsification condition"), type: "textarea" },
          { key: "customerRole", ko: t("대상 고객 역할", "Customer role"), type: "text" }, { key: "fit", ko: "Fit", type: "select", options: ["CPF", "CGF", "PSF", "GSF"] },
        ]}
        defaults={{ status: "untested", isCritical: false }}
        columns={[
          { key: "statement", label: t("가설", "Statement"), render: (h) => <span>{h.statement}{h.isCritical && <> <Badge tone="red">{t("핵심", "Critical")}</Badge></>}</span> },
          { key: "block", label: t("영역", "Block"), render: (h) => L(BMC_BLOCKS.find((b) => b.key === h.block)) },
          { key: "status", label: t("상태", "Status"), render: (h) => <Badge tone={h.status === "supported" ? "green" : h.status === "refuted" ? "red" : h.status === "needs_revalidation" ? "warn" : "gray"}>{L(HYPOTHESIS_STATUSES.find((s) => s.key === h.status))}</Badge> },
          { key: "origin", label: t("출처", "Origin"), render: (h) => h.origin === "user" ? t("교육생", "Student") : <Badge tone="ai">{h.origin}</Badge> },
          { key: "falsificationCondition", label: t("반증 조건", "Falsification") },
        ]} />
    </div>
  );
}
