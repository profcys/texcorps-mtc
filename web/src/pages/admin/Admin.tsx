import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { FIT_TYPES, WORKSHEETS } from "@shared/constants";
import { PageHeader } from "../../components/Layout";
import { Badge, Button, Card, Empty, ErrorBox, Field, Modal, Notice, Spinner, Tabs, useAction } from "../../components/ui";
import { api } from "../../lib/api";
import { useApi } from "../../lib/hooks";
import { useI18n } from "../../lib/i18n";
import { statusLabel } from "../Common";

const reasonPrompt = (t: (k: string, e?: string) => string) => window.prompt(t("변경·삭제 사유를 입력하세요 (감사로그에 기록)", "Reason (logged)")) ?? "";

export function InstructorQueue() {
  const { t, L } = useI18n();
  const q = useApi<any[]>("/instructor/queue");
  return (
    <div className="space-y-4">
      <PageHeader title={t("인스트럭터 검토 대기", "Instructor review queue")} sub={t("배정된 창업팀의 보고서·PSF 판단·Office Hours 검토 요청입니다.", "")} />
      {!q.data ? <Spinner /> : !q.data.length ? <Empty>{t("배정된 창업팀이 없습니다.", "No assigned teams.")}</Empty> : (
        <div className="grid gap-3 md:grid-cols-2">{q.data.map((x) => (
          <Card key={x.team.id} title={<Link className="underline" to={`/t/${x.team.id}`}>{x.team.name}</Link>}>
            <div className="text-sm text-slate-600">{x.team.itemName} · 1단계 {statusLabel(x.team.stage1Status, L)} · 2단계 {statusLabel(x.team.stage2Status, L)}</div>
            <ul className="mt-2 space-y-1 text-sm">
              {x.reports.map((r: any) => <li key={r.id}><Badge tone="s1">{t("보고서", "Report")}</Badge> <Link className="underline" to={`/report/${x.team.id}/${r.id}`}>{r.title} v{r.version}</Link></li>)}
              {x.decisions.map((d: any) => <li key={d.id}><Badge tone="s2">PSF</Badge> <Link className="underline" to={`/t/${x.team.id}/s2/psf`}>{d.decision}</Link></li>)}
              {x.officeHours.map((o: any) => <li key={o.id}><Badge tone="navy">OH</Badge> <Link className="underline" to={`/t/${x.team.id}/s2/officehours`}>{o.session || "Office Hours"}</Link></li>)}
              {!x.reports.length && !x.decisions.length && !x.officeHours.length && <li className="text-slate-400">{t("대기 항목 없음", "Nothing pending")}</li>}
            </ul>
            <Link className="mt-2 inline-block text-sm text-s1-600 underline" to={`/t/${x.team.id}/feedback`}>{t("피드백·과제 작성", "Feedback & tasks")}</Link>
          </Card>
        ))}</div>
      )}
    </div>
  );
}

export function AdminDashboard() {
  const { t } = useI18n();
  const s = useApi<any>("/admin/stats");
  if (!s.data) return s.error ? <ErrorBox error={s.error} /> : <Spinner />;
  const m = s.data.summary;
  return (
    <div className="space-y-4">
      <PageHeader title={t("관리자 대시보드", "Admin dashboard")} sub={m.note} />
      <div className="grid gap-3 md:grid-cols-4">
        {[["창업팀", m.teams], ["1단계만", m.stage1Only], ["2단계만", m.stage2Only], ["1·2단계 연속", m.both]].map(([k, v]) => <Card key={k as string}><div className="text-sm text-slate-500">{k}</div><div className="text-3xl font-bold text-navy-700">{v}</div></Card>)}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title={t("1단계 AI 점수 분포", "AI score distribution")} tone="s1"><div className="h-52"><ResponsiveContainer><BarChart data={m.aiScoreBuckets}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="range" /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="count" fill="#2f6fdf" /></BarChart></ResponsiveContainer></div></Card>
        <Card title={t("2단계 E0~E5 증거 분포", "Evidence distribution")} tone="s2"><div className="h-52"><ResponsiveContainer><BarChart data={m.evidenceLevels}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="level" /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="count" fill="#14a08a" /></BarChart></ResponsiveContainer></div></Card>
        <Card title={t("PSF 판단 분포", "Decisions")} tone="navy"><div className="h-52"><ResponsiveContainer><BarChart data={m.decisions}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="decision" /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="count" fill="#22345e" /></BarChart></ResponsiveContainer></div></Card>
      </div>
      <StatsTable rows={s.data.rows} />
    </div>
  );
}

function StatsTable({ rows }: { rows: any[] }) {
  const { t, L } = useI18n();
  return (
    <Card title={t("창업팀별 현황", "Teams")}>
      <div className="overflow-x-auto"><table className="tbl text-xs"><thead><tr>{["팀", "기수", "유형", "모드", "1단계", "2단계", "AI 점수", "실제 인터뷰", "모의 인터뷰", "실제 증거", "지지/반증", "실험", "판단", "BMC 버전", "Lessons", "디자인파트너 활동"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r) => <tr key={r.teamId}><td><Link className="underline" to={`/t/${r.teamId}`}>{r.team}</Link></td><td>{r.cohort}</td><td>{r.businessType}</td><td>{r.stageMode}</td><td>{statusLabel(r.stage1Status, L)}</td><td>{statusLabel(r.stage2Status, L)}</td><td>{r.aiScore ?? "-"}</td><td>{r.realInterviews}</td><td>{r.mockInterviews}</td><td>{r.realEvidence}</td><td>{r.supported}/{r.refuted}</td><td>{r.experiments}</td><td>{r.decision} {r.decisionStatus && `(${r.decisionStatus})`}</td><td>{r.bmcVersions}</td><td>{r.lessons}</td><td>{r.designPartnerActivities}</td></tr>)}</tbody></table></div>
    </Card>
  );
}

export function AdminStats() {
  const { t } = useI18n();
  const s = useApi<any>("/admin/stats");
  const a = useAction();
  const [sheet, setSheet] = useState<string | null>(null);
  return (
    <div className="space-y-4">
      <PageHeader title={t("통계", "Statistics")} sub={t("CSV·Google Sheets로 내보내 Looker Studio에서 분석할 수 있습니다.", "Export to CSV / Google Sheets for Looker Studio.")}
        actions={<><Button variant="secondary" onClick={() => a.run("csv", () => api.download("/admin/export/teams.csv", "teams.csv"))}>CSV</Button><Button variant="secondary" busy={a.busy === "sh"} onClick={async () => { const r: any = await a.run("sh", () => api.post("/admin/export/sheets", {})); if (r) setSheet(r.url); }}>Google Sheets</Button></>} />
      <ErrorBox error={a.error} />
      {sheet && <Notice tone="ok"><a className="underline" href={sheet} target="_blank" rel="noreferrer">{t("생성된 Google Sheets 열기", "Open sheet")}</a></Notice>}
      {!s.data ? <Spinner /> : <StatsTable rows={s.data.rows} />}
    </div>
  );
}

function GenericAdminList({ col, title, fields }: { col: string; title: string; fields: [string, string][] }) {
  const { t } = useI18n();
  const list = useApi<any[]>(`/admin/${col}`, [col]);
  const [form, setForm] = useState<Record<string, string>>({});
  const a = useAction();
  return (
    <Card title={title}>
      <div className="flex flex-wrap items-end gap-2">{fields.map(([k, ko]) => <Field key={k} label={ko}><input className="input" value={form[k] ?? ""} onChange={(e) => setForm({ ...form, [k]: e.target.value })} /></Field>)}
        <Button busy={a.busy === "add"} onClick={async () => { if (await a.run("add", () => api.post(`/admin/${col}`, form), t("추가했습니다.", "Added."))) { setForm({}); list.reload(); } }}>{t("추가", "Add")}</Button></div>
      <ErrorBox error={a.error} />
      {!list.data ? <Spinner /> : <table className="tbl mt-3"><thead><tr>{fields.map(([, ko]) => <th key={ko}>{ko}</th>)}<th /></tr></thead><tbody>{list.data.map((x) => <tr key={x.id}>{fields.map(([k]) => <td key={k}>{x[k]}</td>)}<td><Button variant="ghost" className="text-rose-600" onClick={async () => { const reason = reasonPrompt(t); if (reason && (await a.run("d", () => api.del(`/admin/${col}/${x.id}`, { reason })))) list.reload(); }}>{t("삭제", "Delete")}</Button></td></tr>)}</tbody></table>}
    </Card>
  );
}

export function AdminPrograms() {
  const { t } = useI18n();
  return (
    <div className="space-y-4">
      <PageHeader title={t("교육기관 및 과정", "Institutions & programs")} />
      <GenericAdminList col="organizations" title={t("교육기관", "Institutions")} fields={[["name", "기관명"], ["type", "유형"], ["contact", "담당 부서"]]} />
      <GenericAdminList col="programs" title={t("교육과정", "Programs")} fields={[["name", "과정명"], ["organization", "기관"], ["year", "연도"], ["mode", "운영 단계(1/2/1+2)"]]} />
      <GenericAdminList col="cohorts" title={t("교육기수", "Cohorts")} fields={[["name", "기수"], ["program", "과정"], ["start", "시작일"], ["end", "종료일"]]} />
      <GenericAdminList col="trainingSessions" title={t("교육 일정", "Schedule")} fields={[["title", "일정"], ["date", "날짜"], ["gate", "게이트(G2/OH/MP/FP)"], ["note", "메모"]]} />
    </div>
  );
}

export function AdminTeams() {
  const { t, L } = useI18n();
  const teams = useApi<any[]>("/teams");
  const [inst, setInst] = useState<Record<string, string>>({});
  const a = useAction();
  return (
    <div className="space-y-4">
      <PageHeader title={t("교육생 및 창업팀", "Students & teams")} sub={t("관리자의 데이터 수정·삭제는 사유와 함께 감사로그에 기록됩니다.", "Admin edits are logged with a reason.")} />
      <ErrorBox error={a.error} />
      {!teams.data ? <Spinner /> : (
        <Card><div className="overflow-x-auto"><table className="tbl"><thead><tr><th>{t("팀", "Team")}</th><th>{t("팀원", "Members")}</th><th>{t("인스트럭터", "Instructors")}</th><th>{t("단계", "Stages")}</th><th>{t("시장검증", "Market")}</th><th /></tr></thead>
          <tbody>{teams.data.map((x) => (
            <tr key={x.id}><td><Link className="underline" to={`/t/${x.id}`}>{x.name}</Link><div className="text-xs text-slate-500">{x.itemName} · {x.cohortName}</div></td>
              <td className="text-xs">{x.members.map((m: any) => `${m.displayName}${m.role === "lead" ? "(팀장)" : ""}`).join(", ")}</td>
              <td className="text-xs">{(x.instructorUids ?? []).length}{t("명", "")}
                <div className="mt-1 flex gap-1"><input className="input w-44" placeholder="instructor email" value={inst[x.id] ?? ""} onChange={(e) => setInst({ ...inst, [x.id]: e.target.value })} /><Button variant="ghost" onClick={async () => { if (await a.run("i", () => api.post(`/admin/teams/${x.id}/instructors`, { email: inst[x.id] }), t("배정했습니다.", "Assigned."))) teams.reload(); }}>{t("배정", "Assign")}</Button></div></td>
              <td className="text-xs">1: {statusLabel(x.stage1Status, L)}<br />2: {statusLabel(x.stage2Status, L)}</td>
              <td className="text-xs"><select className="input" value={x.marketValidationStatus ?? "not_validated"} onChange={async (e) => { if (await a.run("mv", () => api.post(`/teams/${x.id}/status`, { field: "marketValidationStatus", value: e.target.value }))) teams.reload(); }}>{["not_validated", "in_progress", "partially_supported", "supported"].map((k) => <option key={k}>{k}</option>)}</select></td>
              <td><Button variant="ghost" className="text-rose-600" onClick={async () => { const reason = reasonPrompt(t); if (reason && window.confirm(t("팀과 모든 데이터를 삭제합니다. 계속할까요?", "Delete team and all data?")) && (await a.run("d", () => api.del(`/admin/teams/${x.id}`, { reason }), t("삭제했습니다.", "Deleted.")))) teams.reload(); }}>{t("삭제", "Delete")}</Button></td></tr>
          ))}</tbody></table></div></Card>
      )}
    </div>
  );
}

export function AdminInstructors() {
  const { t } = useI18n();
  const users = useApi<any[]>("/admin/users");
  const a = useAction();
  const toggle = async (u: any, role: string) => { const reason = reasonPrompt(t); if (!reason) return; const roles = u.roles.includes(role) ? u.roles.filter((r: string) => r !== role) : [...u.roles, role]; if (await a.run("r", () => api.patch(`/admin/users/${u.id}`, { roles, reason }), t("변경했습니다.", "Updated."))) users.reload(); };
  return (
    <div className="space-y-4">
      <PageHeader title={t("인스트럭터·사용자 권한", "Instructors & roles")} sub={t("팀장·팀원 권한은 창업팀 정보에서, 인스트럭터의 팀 배정은 '교육생 및 창업팀'에서 관리합니다.", "")} />
      <ErrorBox error={a.error} />
      {!users.data ? <Spinner /> : <Card><table className="tbl"><thead><tr><th>{t("이름", "Name")}</th><th>Email</th><th>{t("권한", "Roles")}</th><th>{t("가입", "Joined")}</th><th /></tr></thead>
        <tbody>{users.data.map((u) => <tr key={u.id}><td>{u.displayName}</td><td>{u.email}</td><td>{u.roles.map((r: string) => <Badge key={r} tone={r === "admin" ? "red" : "s1"}>{r}</Badge>)} {u.disabled && <Badge>disabled</Badge>}</td><td className="text-xs">{String(u.createdAt).slice(0, 10)}</td>
          <td className="whitespace-nowrap"><Button variant="ghost" onClick={() => toggle(u, "instructor")}>{u.roles.includes("instructor") ? t("인스트럭터 해제", "Remove instructor") : t("인스트럭터 지정", "Make instructor")}</Button><Button variant="ghost" onClick={() => toggle(u, "admin")}>{u.roles.includes("admin") ? t("관리자 해제", "Remove admin") : t("관리자 지정", "Make admin")}</Button>
            <Button variant="ghost" onClick={async () => { const reason = reasonPrompt(t); if (reason && (await a.run("dis", () => api.patch(`/admin/users/${u.id}`, { disabled: !u.disabled, reason })))) users.reload(); }}>{u.disabled ? t("활성화", "Enable") : t("비활성화", "Disable")}</Button></td></tr>)}</tbody></table></Card>}
    </div>
  );
}

export function AdminStage() {
  const { stage = "1" } = useParams();
  const { t } = useI18n();
  const cols = stage === "1" ? ["stage1Runs", "bmcVersions", "hypotheses"] : stage === "2" ? ["decisions", "evidence", "experiments", "realInterviews", "aiInterviews", "worksheets"] : ["bmcVersions", "decisions", "hypotheses"];
  const [col, setCol] = useState(cols[0]);
  useEffect(() => setCol(cols[0]), [stage]);
  const data = useApi<any[]>(`/admin/stage-data/${col}`, [col]);
  const reps = useApi<any[]>(stage === "integrated" ? "/admin/reports" : null, [stage]);
  const keys = data.data?.length ? Object.keys(data.data[0]).filter((k) => !["_path", "blocks", "experts", "sections", "snapshot", "messages", "persona"].includes(k)).slice(0, 9) : [];
  return (
    <div className="space-y-4">
      <PageHeader tone={stage === "1" ? "s1" : stage === "2" ? "s2" : "navy"} title={stage === "1" ? t("1단계 검증관리", "Stage 1 management") : stage === "2" ? t("2단계 검증관리", "Stage 2 management") : t("종합검증 관리", "Integrated management")} />
      <Tabs value={col} onChange={setCol} tabs={cols.map((c) => ({ key: c, label: c }))} />
      {!data.data ? <Spinner /> : !data.data.length ? <Empty>-</Empty> : <Card><div className="overflow-x-auto"><table className="tbl text-xs"><thead><tr><th>team</th>{keys.map((k) => <th key={k}>{k}</th>)}</tr></thead><tbody>{data.data.slice(0, 300).map((x) => <tr key={x._path}><td><Link className="underline" to={`/t/${x.teamId}`}>{x.teamId.slice(0, 6)}</Link></td>{keys.map((k) => <td key={k} className="max-w-[220px] truncate">{typeof x[k] === "object" ? JSON.stringify(x[k])?.slice(0, 80) : String(x[k] ?? "")}</td>)}</tr>)}</tbody></table></div></Card>}
      {stage === "integrated" && reps.data && <Card title={t("종합보고서", "Integrated reports")}><ul className="text-sm">{reps.data.filter((r) => r.type === "integrated").map((r) => <li key={r._path}><Link className="underline" to={`/report/${r.teamId}/${r.id}`}>{r.fileName}</Link> · {r.status}</li>)}</ul></Card>}
    </div>
  );
}

export function AdminKB() {
  const { t } = useI18n();
  const docs = useApi<any[]>("/admin/kb");
  const [meta, setMeta] = useState({ title: "", version: "1", source: "", authority: "lecture", replaceDocId: "" });
  const [url, setUrl] = useState({ title: "", url: "", text: "" });
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<any[] | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const a = useAction();
  const AUTH = [["official_guideline", "1. 공식 지침"], ["institution", "2. 교육기관 자료"], ["lecture", "3. 강의자료"], ["blank_original", "4. Steve Blank 원문"], ["research", "5. 연구자료"], ["case", "6. 교육용 사례"], ["reference_url", "7. 참고 URL"]];
  return (
    <div className="space-y-4">
      <PageHeader title={t("교육자료·지식베이스", "Materials & knowledge base")} sub={t("AI는 등록된 교육자료를 근거로 답변하며 출처(문서·페이지·버전)를 표시합니다. 문서 간 충돌 시 우선순위가 높은 문서를 따릅니다.", "")}
        actions={<Button variant="secondary" busy={a.busy === "seed"} onClick={async () => { if (await a.run("seed", () => api.post("/admin/kb/seed", {}), t("기본 교육자료를 등록했습니다.", "Seeded."))) docs.reload(); }}>{t("기본 강의자료 등록", "Seed lecture")}</Button>} />
      <ErrorBox error={a.error} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title={t("파일 등록 (PDF·Word·PPT·Excel·CSV)", "Upload file")}>
          <div className="grid gap-2 md:grid-cols-2">
            <Field label={t("제목", "Title")}><input className="input" value={meta.title} onChange={(e) => setMeta({ ...meta, title: e.target.value })} /></Field>
            <Field label={t("버전", "Version")}><input className="input" value={meta.version} onChange={(e) => setMeta({ ...meta, version: e.target.value })} /></Field>
            <Field label={t("출처", "Source")}><input className="input" value={meta.source} onChange={(e) => setMeta({ ...meta, source: e.target.value })} /></Field>
            <Field label={t("권위 순위", "Authority")}><select className="input" value={meta.authority} onChange={(e) => setMeta({ ...meta, authority: e.target.value })}>{AUTH.map(([k, ko]) => <option key={k} value={k}>{ko}</option>)}</select></Field>
            <Field label={t("교체할 문서 (새 버전)", "Replace doc")}><select className="input" value={meta.replaceDocId} onChange={(e) => setMeta({ ...meta, replaceDocId: e.target.value })}><option value="">-</option>{(docs.data ?? []).map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}</select></Field>
          </div>
          <input ref={file} type="file" className="mt-2 block text-sm" accept=".pdf,.docx,.pptx,.xlsx,.csv,.txt" />
          <Button className="mt-2" busy={a.busy === "up"} onClick={async () => { const f = file.current?.files?.[0]; if (!f) return; const fd = new FormData(); fd.append("file", f); Object.entries(meta).forEach(([k, v]) => v && fd.append(k, v)); if (await a.run("up", () => api.post("/admin/kb/upload", fd), t("등록했습니다.", "Uploaded."))) docs.reload(); }}>{t("등록", "Upload")}</Button>
        </Card>
        <Card title={t("참고 URL 등록", "Register URL")}>
          <Field label={t("제목", "Title")}><input className="input" value={url.title} onChange={(e) => setUrl({ ...url, title: e.target.value })} /></Field>
          <Field label="URL"><input className="input" value={url.url} onChange={(e) => setUrl({ ...url, url: e.target.value })} /></Field>
          <Field label={t("본문 (선택 — 없으면 '확인 필요'로 등록)", "Text (optional)")}><textarea className="input" value={url.text} onChange={(e) => setUrl({ ...url, text: e.target.value })} /></Field>
          <Button className="mt-2" busy={a.busy === "url"} onClick={async () => { if (await a.run("url", () => api.post("/admin/kb/url", url), t("등록했습니다.", "Registered."))) docs.reload(); }}>{t("등록", "Register")}</Button>
        </Card>
      </div>
      <Card title={t("등록된 교육자료", "Registered materials")}>
        {!docs.data ? <Spinner /> : <table className="tbl"><thead><tr><th>{t("제목", "Title")}</th><th>{t("권위", "Authority")}</th><th>{t("버전", "Ver")}</th><th>{t("상태", "Status")}</th><th>{t("메모", "Note")}</th><th /></tr></thead>
          <tbody>{docs.data.map((d) => <tr key={d.id}><td>{d.title}<div className="text-xs text-slate-500">{d.source}</div></td><td>{d.authority}</td><td>{d.version}</td><td><Badge tone={d.status === "registered" ? "green" : "warn"}>{d.status}</Badge></td><td className="text-xs">{d.note}</td>
            <td><Button variant="ghost" className="text-rose-600" onClick={async () => { const reason = reasonPrompt(t); if (reason && (await a.run("d", () => api.del(`/admin/kb/${d.id}`, { reason })))) docs.reload(); }}>{t("삭제", "Delete")}</Button></td></tr>)}</tbody></table>}
      </Card>
      <Card title={t("지식베이스 검색 테스트", "Search test")}>
        <div className="flex gap-2"><input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="예: PSF 판정 5항" /><Button onClick={async () => setHits(await api.get(`/kb/search?q=${encodeURIComponent(q)}`))}>{t("검색", "Search")}</Button></div>
        {hits && <ul className="mt-2 space-y-2 text-sm">{hits.map((h, i) => <li key={i} className="rounded border p-2"><div className="text-xs text-s1-700">{h.citation} · score {h.score.toFixed(2)}</div>{h.text.slice(0, 300)}</li>)}</ul>}
      </Card>
    </div>
  );
}

export function AdminPrompts() {
  const { t } = useI18n();
  const list = useApi<any[]>("/admin/prompts");
  const [cur, setCur] = useState<any>(null);
  const [text, setText] = useState("");
  const a = useAction();
  return (
    <div className="space-y-4">
      <PageHeader title={t("AI 및 프롬프트", "AI & prompts")} sub={t("프롬프트는 버전으로 관리되며 관리자가 승인한 버전만 사용됩니다. 승인 버전이 없으면 기본 프롬프트가 사용됩니다.", "")} />
      <ErrorBox error={a.error} />
      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        <Card>{!list.data ? <Spinner /> : list.data.map((p) => <button key={p.key} className={`mb-1 block w-full rounded px-2 py-1 text-left text-sm ${cur?.key === p.key ? "bg-s1-50 font-semibold" : "hover:bg-slate-50"}`} onClick={() => { setCur(p); const v = p.doc?.versions?.find((x: any) => x.version === p.doc.activeVersion); setText(v?.text ?? p.defaultText); }}>{p.title} {p.doc?.activeVersion ? <Badge tone="green">v{p.doc.activeVersion}</Badge> : <Badge>default</Badge>}</button>)}</Card>
        {cur ? <Card title={cur.title} actions={<Button variant="secondary" onClick={async () => { if (await a.run("rs", () => api.post(`/admin/prompts/${cur.key}/reset`, {}), t("기본값으로 되돌렸습니다.", "Reset."))) list.reload(); }}>{t("기본값 사용", "Use default")}</Button>}>
          <textarea className="input min-h-[320px] font-mono text-xs" value={text} onChange={(e) => setText(e.target.value)} />
          <Button className="mt-2" busy={a.busy === "v"} onClick={async () => { const r: any = await a.run("v", () => api.post(`/admin/prompts/${cur.key}/versions`, { text }), t("새 버전(초안)을 저장했습니다. 승인해야 적용됩니다.", "Draft saved.")); if (r) { await list.reload(); } }}>{t("새 버전 저장", "Save new version")}</Button>
          <table className="tbl mt-3"><thead><tr><th>v</th><th>{t("상태", "Status")}</th><th>{t("일시", "When")}</th><th /></tr></thead><tbody>{(list.data?.find((p) => p.key === cur.key)?.doc?.versions ?? []).map((v: any) => <tr key={v.version}><td>v{v.version}</td><td>{v.status}</td><td className="text-xs">{String(v.at).slice(0, 16)}</td><td>{v.status !== "approved" && <Button variant="ghost" onClick={async () => { if (await a.run("ap", () => api.post(`/admin/prompts/${cur.key}/versions/${v.version}/approve`, {}), t("승인했습니다.", "Approved."))) list.reload(); }}>{t("승인·적용", "Approve")}</Button>}<Button variant="ghost" onClick={() => setText(v.text)}>{t("불러오기", "Load")}</Button></td></tr>)}</tbody></table>
        </Card> : <Empty>{t("프롬프트를 선택하세요.", "Select a prompt.")}</Empty>}
      </div>
    </div>
  );
}

export function AdminRubric() {
  const { t } = useI18n();
  const rub = useApi<any>("/admin/rubric");
  const pol = useApi<any>("/admin/policy");
  const evr = useApi<any>("/admin/evidence-rubric");
  const [r, setR] = useState<any>(null);
  const [p, setP] = useState<any>(null);
  const [e, setE] = useState<any>(null);
  const a = useAction();
  useEffect(() => { if (rub.data) setR(rub.data); }, [rub.data]);
  useEffect(() => { if (pol.data) setP(pol.data); }, [pol.data]);
  useEffect(() => { if (evr.data) setE(evr.data); }, [evr.data]);
  const sum = r ? FIT_TYPES.reduce((s, f) => s + Number(r.weights[f.key] ?? 0), 0) : 0;
  return (
    <div className="space-y-4">
      <PageHeader title={t("평가기준·AI 활용정책", "Rubric & AI policy")} sub={t("공식 지침이 등록되면 교체하세요. 변경 시 새 버전으로 기록되며 이후 생성되는 결과와 보고서에 버전이 남습니다.", "")} />
      <ErrorBox error={a.error} />
      {r && <Card title={`${t("1단계 4대 Fit 평가기준", "Stage 1 rubric")} · ${r.version}`} tone="s1" actions={<Button disabled={sum !== 100} busy={a.busy === "r"} onClick={async () => { if (await a.run("r", () => api.put("/admin/rubric", { weights: r.weights, items: r.items, note: r.note }), t("새 평가기준 버전을 저장했습니다.", "Saved."))) rub.reload(); }}>{t("저장 (새 버전)", "Save version")}</Button>}>
        <p className="mb-2 text-xs text-slate-500">{r.note}</p>
        {FIT_TYPES.map((f) => <div key={f.key} className="mb-3 grid gap-2 md:grid-cols-[160px_100px_1fr]"><b>{f.ko}</b><input type="number" className="input" value={r.weights[f.key]} onChange={(ev) => setR({ ...r, weights: { ...r.weights, [f.key]: Number(ev.target.value) } })} /><textarea className="input text-sm" value={(r.items[f.key] ?? []).join("\n")} onChange={(ev) => setR({ ...r, items: { ...r.items, [f.key]: ev.target.value.split("\n").filter(Boolean) } })} /></div>)}
        <div className={sum === 100 ? "text-sm text-emerald-700" : "text-sm text-rose-700"}>{t("가중치 합계", "Sum")}: {sum}%</div>
      </Card>}
      {p && <Card title={`${t("AI 활용정책 (적색·황색·녹색)", "AI usage policy")} · ${p.version}`} tone="s2" actions={<><label className="text-sm"><input type="checkbox" checked={p.approved} onChange={(ev) => setP({ ...p, approved: ev.target.checked })} /> {t("관리자 승인", "Approved")}</label><Button busy={a.busy === "p"} onClick={async () => { if (await a.run("p", () => api.put("/admin/policy", { activities: p.activities, approved: p.approved, note: p.note }), t("저장했습니다.", "Saved."))) pol.reload(); }}>{t("저장 (새 버전)", "Save")}</Button></>}>
        {!p.approved && <Notice tone="warn">{p.note ?? t("강의자료 기반 기본값 — 승인 필요", "Default, needs approval")}</Notice>}
        <table className="tbl mt-2"><thead><tr><th>{t("활동", "Activity")}</th><th>{t("1단계", "Stage 1")}</th><th>{t("2단계", "Stage 2")}</th></tr></thead><tbody>{p.activities.map((x: any, i: number) => <tr key={x.key}><td>{x.ko}</td>{(["stage1", "stage2"] as const).map((s) => <td key={s}><select className="input" value={x[s]} onChange={(ev) => setP({ ...p, activities: p.activities.map((y: any, j: number) => (j === i ? { ...y, [s]: ev.target.value } : y)) })}><option value="green">🟢 {t("허용", "Allowed")}</option><option value="yellow">🟡 {t("제한적", "Limited")}</option><option value="red">🔴 {t("금지", "Prohibited")}</option></select></td>)}</tr>)}</tbody></table>
      </Card>}
      {e && <Card title={`E0~E5 ${t("증거 등급 체계", "evidence scale")} · ${e.version}`} tone="s2" actions={<><label className="text-sm"><input type="checkbox" checked={e.official} onChange={(ev) => setE({ ...e, official: ev.target.checked })} /> {t("공식 기준", "Official")}</label><Button busy={a.busy === "e"} onClick={async () => { if (await a.run("e", () => api.put("/admin/evidence-rubric", { levels: e.levels, official: e.official }), t("저장했습니다.", "Saved."))) evr.reload(); }}>{t("저장", "Save")}</Button></>}>
        <table className="tbl"><tbody>{e.levels.map((l: any, i: number) => <tr key={l.key}><td className="w-12 font-bold">{l.key}</td><td><input className="input" value={l.ko} onChange={(ev) => setE({ ...e, levels: e.levels.map((y: any, j: number) => (j === i ? { ...y, ko: ev.target.value } : y)) })} /></td><td><input className="input text-xs" value={l.source} onChange={(ev) => setE({ ...e, levels: e.levels.map((y: any, j: number) => (j === i ? { ...y, source: ev.target.value } : y)) })} /></td><td><label className="text-xs"><input type="checkbox" checked={l.confirmed} onChange={(ev) => setE({ ...e, levels: e.levels.map((y: any, j: number) => (j === i ? { ...y, confirmed: ev.target.checked } : y)) })} /> {t("확인됨", "Confirmed")}</label></td></tr>)}</tbody></table>
      </Card>}
    </div>
  );
}

export function AdminWorksheets() {
  const { t } = useI18n();
  return (
    <div className="space-y-4">
      <PageHeader title={t("워크시트", "Worksheets")} sub={t("강의자료 기준 워크시트 A~H 구성입니다. 팀별 작성 현황은 '2단계 검증관리 → worksheets'에서 확인합니다.", "")} />
      {WORKSHEETS.map((w) => <Card key={w.key} title={`${w.key}. ${w.ko}`}><div className="text-sm">{t("시간", "Slot")}: {w.slot} · {t("완료 기준", "Done")}: {w.done}{w.ai && ` · AI: ${w.ai}`}</div><div className="mt-1 flex flex-wrap gap-1">{w.fields.map((f) => <Badge key={f.key}>{f.ko}</Badge>)}</div></Card>)}
    </div>
  );
}

export function AdminReports() {
  const { t } = useI18n();
  const reps = useApi<any[]>("/admin/reports");
  return (
    <div className="space-y-4">
      <PageHeader title={t("보고서", "Reports")} />
      {!reps.data ? <Spinner /> : !reps.data.length ? <Empty>-</Empty> : <Card><table className="tbl"><thead><tr><th>{t("파일명", "File")}</th><th>{t("유형", "Type")}</th><th>{t("상태", "Status")}</th><th>{t("생성일", "Created")}</th><th>Drive</th></tr></thead>
        <tbody>{reps.data.map((r) => <tr key={r._path}><td><Link className="font-mono text-xs underline" to={`/report/${r.teamId}/${r.id}`}>{r.fileName}</Link></td><td>{r.type}</td><td><Badge tone={r.status === "approved" ? "green" : r.status === "submitted" ? "navy" : "gray"}>{r.status}</Badge></td><td className="text-xs">{String(r.createdAt).slice(0, 10)}</td><td>{r.docsUrl && <a className="underline" href={r.docsUrl} target="_blank" rel="noreferrer">Docs</a>}</td></tr>)}</tbody></table></Card>}
    </div>
  );
}

export function AdminAudit() {
  const { t } = useI18n();
  const [action, setAction] = useState("");
  const logs = useApi<any[]>(`/admin/audit${action ? `?action=${encodeURIComponent(action)}` : ""}`, [action]);
  const [view, setView] = useState<any>(null);
  return (
    <div className="space-y-4">
      <PageHeader title={t("감사로그", "Audit log")} actions={<input className="input w-60" placeholder="action (예: access_denied)" value={action} onChange={(e) => setAction(e.target.value)} />} />
      {!logs.data ? <Spinner /> : <Card><div className="overflow-x-auto"><table className="tbl text-xs"><thead><tr><th>{t("일시", "When")}</th><th>{t("사용자", "Actor")}</th><th>action</th><th>target</th><th>{t("사유", "Reason")}</th><th /></tr></thead>
        <tbody>{logs.data.map((l) => <tr key={l.id}><td className="whitespace-nowrap">{String(l.at).slice(0, 19).replace("T", " ")}</td><td>{l.actorEmail}</td><td><Badge tone={l.action === "access_denied" ? "red" : "gray"}>{l.action}</Badge></td><td className="max-w-[260px] truncate">{l.target}</td><td>{l.reason}</td><td>{(l.before || l.after) && <Button variant="ghost" onClick={() => setView(l)}>{t("상세", "Detail")}</Button>}</td></tr>)}</tbody></table></div></Card>}
      <Modal open={Boolean(view)} onClose={() => setView(null)} title={view?.action} wide><pre className="whitespace-pre-wrap text-xs">{JSON.stringify({ before: view?.before, after: view?.after }, null, 2)}</pre></Modal>
    </div>
  );
}

export function AdminSettings() {
  const { t } = useI18n();
  const s = useApi<any>("/admin/settings");
  const usage = useApi<any>("/admin/usage");
  const [v, setV] = useState<any>(null);
  const file = useRef<HTMLInputElement>(null);
  const a = useAction();
  useEffect(() => { if (s.data) setV(s.data); }, [s.data]);
  if (!v) return <Spinner />;
  return (
    <div className="space-y-4">
      <PageHeader title={t("시스템 설정", "System settings")} actions={<Button busy={a.busy === "s"} onClick={async () => { const { allowMockProvider, id, ...body } = v; if (await a.run("s", () => api.put("/admin/settings", body), t("저장했습니다.", "Saved."))) s.reload(); }}>{t("저장", "Save")}</Button>} />
      <ErrorBox error={a.error} />
      <Card title={t("기관·판단 정책", "Institution & policy")}>
        <div className="grid gap-3 md:grid-cols-3">
          <Field label={t("기관명", "Institution")}><input className="input" value={v.institutionName} onChange={(e) => setV({ ...v, institutionName: e.target.value })} /></Field>
          <Field label={t("로고 URL", "Logo URL")}><input className="input" value={v.logoUrl ?? ""} onChange={(e) => setV({ ...v, logoUrl: e.target.value })} /></Field>
          <Field label={t("Proceed 최소 증거 수준 (경고)", "Min evidence for Proceed")}><select className="input" value={v.minProceedEvidenceLevel} onChange={(e) => setV({ ...v, minProceedEvidenceLevel: e.target.value })}>{["E0", "E1", "E2", "E3", "E4", "E5"].map((l) => <option key={l}>{l}</option>)}</select></Field>
          <Field label={t("Proceed 확정 시 인스트럭터 승인 필요", "Instructor approval required")}><input type="checkbox" checked={v.proceedRequiresInstructor} onChange={(e) => setV({ ...v, proceedRequiresInstructor: e.target.checked })} /></Field>
          <Field label={t("의무 인터뷰 수 (기관 지침, 0=없음)", "Required interviews")}><input type="number" className="input" value={v.requiredInterviews} onChange={(e) => setV({ ...v, requiredInterviews: Number(e.target.value) })} /></Field>
          <Field label={t("데이터 보관 기간(일)", "Retention days")}><input type="number" className="input" value={v.retentionDays} onChange={(e) => setV({ ...v, retentionDays: Number(e.target.value) })} /></Field>
          <Field label={t("사용자당 일일 AI 호출 한도", "Daily calls / user")}><input type="number" className="input" value={v.maxDailyCallsPerUser} onChange={(e) => setV({ ...v, maxDailyCallsPerUser: Number(e.target.value) })} /></Field>
          <Field label={t("사용자당 월 비용 한도 USD", "Monthly cost / user")}><input type="number" className="input" value={v.maxMonthlyCostPerUserUsd} onChange={(e) => setV({ ...v, maxMonthlyCostPerUserUsd: Number(e.target.value) })} /></Field>
        </div>
        <div className="mt-3 grid gap-2 md:grid-cols-2">{Object.entries(v.gates ?? {}).map(([k, g]) => <Field key={k} label={`${t("게이트", "Gate")} ${k}`}><input className="input" value={g as string} onChange={(e) => setV({ ...v, gates: { ...v.gates, [k]: e.target.value } })} /></Field>)}</div>
      </Card>
      <Card title={t("AI 모델 목록·단가 (USD / 1M tokens)", "Models & prices")}>
        <table className="tbl"><thead><tr><th>provider</th><th>model id</th><th>label</th><th>in</th><th>out</th><th>vision</th><th /></tr></thead>
          <tbody>{v.models.map((m: any, i: number) => { const set = (k: string, x: any) => setV({ ...v, models: v.models.map((y: any, j: number) => (j === i ? { ...y, [k]: x } : y)) }); return <tr key={i}><td><select className="input" value={m.provider} onChange={(e) => set("provider", e.target.value)}>{["claude", "openai", "gemini", "groq"].map((p) => <option key={p}>{p}</option>)}</select></td><td><input className="input" value={m.id} onChange={(e) => set("id", e.target.value)} /></td><td><input className="input" value={m.label} onChange={(e) => set("label", e.target.value)} /></td><td><input type="number" className="input w-20" value={m.inPrice} onChange={(e) => set("inPrice", Number(e.target.value))} /></td><td><input type="number" className="input w-20" value={m.outPrice} onChange={(e) => set("outPrice", Number(e.target.value))} /></td><td><input type="checkbox" checked={m.vision} onChange={(e) => set("vision", e.target.checked)} /></td><td><Button variant="ghost" className="text-rose-600" onClick={() => setV({ ...v, models: v.models.filter((_: any, j: number) => j !== i) })}>✕</Button></td></tr>; })}</tbody></table>
        <Button variant="secondary" className="mt-2" onClick={() => setV({ ...v, models: [...v.models, { provider: "claude", id: "", label: "", inPrice: 0, outPrice: 0, vision: false }] })}>+ {t("모델 추가", "Add model")}</Button>
      </Card>
      <Card title={t("AI 사용량·오류", "AI usage & errors")}>{!usage.data ? <Spinner /> : <table className="tbl text-sm"><thead><tr><th>uid</th><th>{t("호출", "Calls")}</th><th>USD</th><th>{t("오류", "Errors")}</th></tr></thead><tbody>{usage.data.byUser.map((u: any) => <tr key={u.uid}><td className="font-mono text-xs">{u.uid}</td><td>{u.calls}</td><td>{u.costUsd.toFixed(4)}</td><td>{u.errors}</td></tr>)}</tbody></table>}</Card>
      <Card title={t("백업·복원", "Backup & restore")}>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => a.run("bk", () => api.download("/admin/backup", "backup.json"))}>{t("전체 백업 다운로드 (JSON)", "Download backup")}</Button>
          <input ref={file} type="file" accept=".json" className="text-sm" />
          <Button variant="danger" busy={a.busy === "rs"} onClick={async () => { const f = file.current?.files?.[0]; const reason = f ? reasonPrompt(t) : ""; if (!f || !reason) return; const fd = new FormData(); fd.append("file", f); fd.append("reason", reason); await a.run("rs", () => api.post("/admin/restore", fd), t("복원했습니다.", "Restored.")); }}>{t("복원", "Restore")}</Button>
        </div>
        <p className="mt-2 text-xs text-slate-500">{t("API 키 원문은 백업에 포함되지 않습니다(Secret Manager에만 보관).", "Raw API keys are never in backups.")}</p>
      </Card>
    </div>
  );
}
