import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AI_PROVIDERS, BUSINESS_TYPES, MARKET_VALIDATION_STATUSES, SERVICE_NAME, STAGE_MODES, STAGE_STATUSES, stakeholderRolesFor } from "@shared/constants";
import { PageHeader } from "../components/Layout";
import { SchemaForm } from "../components/SchemaForm";
import { Badge, Button, Card, Empty, ErrorBox, Field, Notice, Spinner, useAction } from "../components/ui";
import { api } from "../lib/api";
import { DEV_LOGIN, useAuth } from "../lib/auth";
import { useApi } from "../lib/hooks";
import { useI18n } from "../lib/i18n";
import { useTeam } from "../lib/team";

export const statusLabel = (k: string | undefined, L: (o: any) => string) => L(STAGE_STATUSES.find((s) => s.key === k)) || k || "-";

export function Login() {
  const { t, L, locale, setLocale } = useI18n();
  const { login } = useAuth();
  const [email, setEmail] = useState("student@example.com");
  const [err, setErr] = useState<unknown>(null);
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-navy-800 via-navy-700 to-s1-700 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-8 shadow-xl">
        <div className="mb-1 flex justify-between"><span className="rounded bg-navy-800 px-2 py-1 text-xs font-bold text-white">TeX-Corps · {SERVICE_NAME.version}</span><button className="text-sm text-slate-500" onClick={() => setLocale(locale === "ko" ? "en" : "ko")}>{locale === "ko" ? "EN" : "한국어"}</button></div>
        <h1 className="mt-4 text-2xl">{SERVICE_NAME.en}</h1>
        <p className="mt-1 text-slate-600">{L(SERVICE_NAME)}</p>
        <p className="mt-1 text-xs text-slate-500">{SERVICE_NAME.sub}</p>
        <div className="mt-6 grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-md bg-s1-50 p-2 text-s1-700"><b>MTC 1단계</b><br />{t("AI 기반 창업가설 사전검토", "AI-based hypothesis pre-review")}</div>
          <div className="rounded-md bg-s2-50 p-2 text-s2-700"><b>MTC 2단계</b><br />{t("실제 고객·시장 증거 기반 심화검증", "Evidence-based validation")}</div>
        </div>
        {DEV_LOGIN ? (
          <form className="mt-6 space-y-3" onSubmit={async (e) => { e.preventDefault(); try { await login(email); } catch (x) { setErr(x); } }}>
            <Notice tone="warn">{t("개발 모드 로그인입니다. 운영 환경에서는 Google 계정으로 로그인합니다.", "Development login. Production uses Google sign-in.")}</Notice>
            <Field label={t("이메일 (개발용)", "Email (dev)")}><input className="input" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
            <div className="text-xs text-slate-500">{t("admin@example.com 은 관리자 계정입니다.", "admin@example.com is an admin.")}</div>
            <Button className="w-full" type="submit">{t("로그인", "Sign in")}</Button>
          </form>
        ) : (
          <Button className="mt-6 w-full" onClick={async () => { try { await login(); } catch (x) { setErr(x); } }}>{t("Google 계정으로 로그인", "Sign in with Google")}</Button>
        )}
        <div className="mt-3"><ErrorBox error={err} /></div>
        <p className="mt-6 text-xs text-slate-500">{t("로그인에는 기본 프로필만 사용합니다. Google Drive 권한(drive.file)은 파일 불러오기나 보고서 내보내기를 처음 할 때만 요청하며, 직접 선택한 파일과 이 서비스가 만든 보고서에만 사용됩니다.", "Drive access (drive.file) is limited to files you pick and reports this service creates.")}</p>
      </div>
    </div>
  );
}

const TEAM_FIELDS = (t: (k: string, e?: string) => string) => [
  { key: "name", ko: t("팀명", "Team name"), type: "text", required: true }, { key: "itemName", ko: t("창업 아이템명", "Item"), type: "text" },
  { key: "organization", ko: t("소속 기관", "Organization"), type: "text" }, { key: "lab", ko: t("연구실", "Lab"), type: "text" },
  { key: "programName", ko: t("교육과정", "Program"), type: "text" }, { key: "cohortName", ko: t("교육기수", "Cohort"), type: "text" },
  { key: "businessType", ko: t("사업 유형", "Business type"), type: "select", options: BUSINESS_TYPES.map((b) => b.key) },
  { key: "trl", ko: "TRL", type: "text" }, { key: "coreTech", ko: t("핵심 기술", "Core technology") }, { key: "techSummary", ko: t("기술 개요", "Tech summary") },
  { key: "techDiff", ko: t("기술 차별성", "Differentiation") }, { key: "targetMarket", ko: t("목표 시장", "Target market") }, { key: "targetIndustry", ko: t("목표 산업", "Target industry") },
  { key: "targetCountry", ko: t("목표 국가", "Target country"), type: "text" }, { key: "customerSegments", ko: t("고객 세그먼트", "Customer segments") },
  { key: "mvpStatus", ko: t("MVP 개발 현황", "MVP status") }, { key: "priorValidation", ko: t("기존 검증 경험", "Prior validation") },
  { key: "ip", ko: t("지식재산권 (AI로 전송되지 않음)", "IP (never sent to AI)") }, { key: "confidentialNotes", ko: t("기술 기밀 메모 (AI로 전송되지 않음)", "Confidential notes (never sent to AI)") },
].map((f: any) => ({ type: "textarea", ...f }));

export function Home({ me, reloadMe }: { me: any; reloadMe: () => void }) {
  const { t } = useI18n();
  const nav = useNavigate();
  const [form, setForm] = useState<Record<string, any> | null>(null);
  const a = useAction();
  const teams = me?.teams ?? [];
  const create = async () => {
    const r: any = await a.run("c", () => api.post("/teams", Object.fromEntries(Object.entries(form!).filter(([, v]) => v !== "" && v != null))), t("창업팀이 생성되었습니다.", "Team created."));
    if (r) { reloadMe(); nav(`/t/${r.id}`); }
  };
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={t("내 창업팀", "My teams")} sub={t("창업팀을 선택하거나 새로 만드세요. 팀원 초대는 창업팀 정보 화면에서 할 수 있습니다.", "Pick or create a team.")}
        actions={<Button onClick={() => setForm({ name: "", businessType: "B2B" })}>+ {t("창업팀 만들기", "New team")}</Button>} />
      {form && (
        <Card title={t("새 창업팀", "New team")} className="mb-4">
          <SchemaForm fields={TEAM_FIELDS(t).slice(0, 8) as any} value={form} onChange={setForm} />
          <ErrorBox error={a.error} />
          <div className="mt-3 flex justify-end gap-2"><Button variant="secondary" onClick={() => setForm(null)}>{t("취소", "Cancel")}</Button><Button busy={a.busy === "c"} onClick={create}>{t("생성", "Create")}</Button></div>
        </Card>
      )}
      <AIQuickSetup fullLink="/settings/ai" />
      {!teams.length ? <Empty>{t("소속된 창업팀이 없습니다. 팀장이 초대하면 로그인 시 자동으로 합류됩니다.", "No team yet. Invited teams appear automatically.")}</Empty> : (
        <div className="grid gap-3 md:grid-cols-2">
          {teams.map((x: any) => (
            <Link key={x.id} to={`/t/${x.id}`} className="card block hover:border-s1-500">
              <div className="flex items-center justify-between"><h3>{x.name}</h3><Badge>{x.role === "lead" ? t("팀장", "Lead") : t("팀원", "Member")}</Badge></div>
              <p className="mt-1 text-sm text-slate-600">{x.itemName}</p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export function TeamHome() {
  const { t, L } = useI18n();
  const { team, teamId, base, reload } = useTeam();
  const a = useAction();
  const s1 = useApi<any[]>(`/teams/${teamId}/stage1/runs`, [teamId]);
  const ev = useApi<any[]>(`/teams/${teamId}/evidence`, [teamId]);
  const dec = useApi<any[]>(`/teams/${teamId}/decisions`, [teamId]);
  const tasks = useApi<any[]>(`/teams/${teamId}/tasks`, [teamId]);
  const setMode = async (mode: string) => { if (await a.run("m", () => api.post(`/teams/${teamId}/stage-mode`, { mode }))) reload(); };
  const lastRun = (s1.data ?? []).filter((r) => r.status === "completed").at(-1);
  const real = (ev.data ?? []).filter((e) => e.isReal);
  return (
    <div className="mx-auto max-w-6xl">
      <AIQuickSetup fullLink={`${base}/ai`} />
      <PageHeader title={`${team.name} · ${team.itemName ?? ""}`} sub={t("수행 단계를 선택하세요. 1단계는 AI 기반 사전검토, 2단계는 실제 고객·시장 증거 기반 심화검증입니다.", "Choose your stage.")} />
      <div className="mb-4 grid gap-3 md:grid-cols-3">
        {STAGE_MODES.map((m) => (
          <button key={m.key} onClick={() => setMode(m.key)} className={`card text-left ${team.stageMode === m.key ? "ring-2 ring-s1-500" : ""}`}>
            <div className="font-semibold">{L(m)}</div>
            <div className="mt-1 text-xs text-slate-500">{m.key === "stage1" ? t("BMC → AI 전문가 검토 → 4대 Fit → 위험가설 → 1단계 보고서", "") : m.key === "stage2" ? t("BMC → 핵심 가설 → MTC/IUP 실험 → 실제 인터뷰 → 증거 → PSF 판단", "") : t("1단계 결과 중 교육생이 승인한 항목만 2단계로 연계", "")}</div>
            {team.stageMode === m.key && <Badge tone="s1">{t("선택됨", "Selected")}</Badge>}
          </button>
        ))}
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Card title={t("MTC 1단계", "Stage 1")} tone="s1">
          <div className="text-sm">{t("상태", "Status")}: <b>{statusLabel(team.stage1Status, L)}</b></div>
          <div className="mt-2 text-sm">{t("최근 AI 사전진단 점수", "Latest AI score")}: <b>{lastRun?.weightedScore ?? (lastRun ? t("평가불가", "N/A") : "-")}</b></div>
          <div className="text-xs text-slate-500">{t("실제 시장검증 결과가 아닌 AI 기반 사전진단입니다.", "AI pre-diagnosis, not market validation.")}</div>
          <Link to={`${base}/s1`} className="mt-3 inline-block text-sm text-s1-600 underline">{t("1단계로 이동", "Open Stage 1")}</Link>
        </Card>
        <Card title={t("MTC 2단계", "Stage 2")} tone="s2">
          <div className="text-sm">{t("상태", "Status")}: <b>{statusLabel(team.stage2Status, L)}</b></div>
          <div className="mt-2 text-sm">{t("실제 증거", "Real evidence")}: <b>{real.length}</b>{t("건", "")} · {t("판단 기록", "Decisions")}: <b>{dec.data?.length ?? 0}</b></div>
          <Link to={`${base}/s2`} className="mt-3 inline-block text-sm text-s2-600 underline">{t("2단계로 이동", "Open Stage 2")}</Link>
        </Card>
        <Card title={t("제출·시장검증 상태", "Submission & market validation")} tone="navy">
          <div className="text-sm">{t("교육과정 제출", "Submission")}: <b>{statusLabel(team.submissionStatus, L)}</b></div>
          <div className="mt-1 text-sm">{t("실제 시장검증", "Market validation")}: <b>{L(MARKET_VALIDATION_STATUSES.find((m) => m.key === team.marketValidationStatus)) || "-"}</b></div>
          <div className="mt-1 text-xs text-slate-500">{t("교육과정 제출 완료와 실제 시장검증 완료는 별도로 관리됩니다.", "Submission ≠ market validation.")}</div>
        </Card>
      </div>
      <Card title={t("인스트럭터 과제", "Instructor tasks")} className="mt-4">
        {!tasks.data?.length ? <Empty>{t("배정된 과제가 없습니다.", "No tasks.")}</Empty> : <ul className="space-y-1 text-sm">{tasks.data.map((x) => <li key={x.id}><Badge tone={x.status === "done" ? "green" : "warn"}>{x.status === "done" ? t("완료", "Done") : t("진행", "Open")}</Badge> {x.title} <span className="text-slate-500">{x.detail}</span></li>)}</ul>}
      </Card>
      <ErrorBox error={a.error} />
    </div>
  );
}

export function TeamInfo() {
  const { t } = useI18n();
  const { team, teamId, reload, isLead } = useTeam();
  const [form, setForm] = useState<Record<string, any>>(team);
  const [inv, setInv] = useState({ email: "", role: "member" });
  const a = useAction();
  const invites = useApi<any[]>(`/teams/${teamId}/invites`, [teamId]);
  useEffect(() => setForm(team), [team]);
  const save = async () => {
    const keys = TEAM_FIELDS(t).map((f) => f.key);
    if (await a.run("s", () => api.patch(`/teams/${teamId}`, Object.fromEntries(keys.filter((k) => form[k] != null && form[k] !== "").map((k) => [k, form[k]]))), t("저장되었습니다.", "Saved."))) reload();
  };
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <PageHeader title={t("창업팀 정보", "Team info")} sub={t("지식재산권·기술 기밀 메모는 외부 AI로 전송되지 않습니다.", "IP and confidential notes are never sent to AI.")} actions={<Button busy={a.busy === "s"} onClick={save}>{t("저장", "Save")}</Button>} />
      <Card><SchemaForm fields={TEAM_FIELDS(t) as any} value={form} onChange={setForm} /></Card>
      <Card title={t("팀원", "Members")}>
        <table className="tbl"><thead><tr><th>{t("이름", "Name")}</th><th>Email</th><th>{t("역할", "Role")}</th><th>{t("담당", "Responsibility")}</th><th /></tr></thead>
          <tbody>{team.members.map((m: any) => (
            <tr key={m.uid}><td>{m.displayName}</td><td>{m.email}</td><td>{m.role === "lead" ? t("팀장", "Lead") : t("팀원", "Member")}</td><td>{m.responsibility}</td>
              <td>{isLead && m.role !== "lead" && <Button variant="ghost" className="text-rose-600" onClick={async () => { if (await a.run("d", () => api.del(`/teams/${teamId}/members/${m.uid}`))) reload(); }}>{t("제외", "Remove")}</Button>}</td></tr>
          ))}</tbody></table>
        {isLead && (
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <Field label={t("초대할 이메일", "Invite email")}><input className="input" value={inv.email} onChange={(e) => setInv({ ...inv, email: e.target.value })} /></Field>
            <select className="input w-32" value={inv.role} onChange={(e) => setInv({ ...inv, role: e.target.value })}><option value="member">{t("팀원", "Member")}</option><option value="lead">{t("팀장", "Lead")}</option></select>
            <Button busy={a.busy === "i"} onClick={async () => { if (await a.run("i", () => api.post(`/teams/${teamId}/members`, inv), t("초대했습니다. 해당 계정으로 로그인하면 자동 합류됩니다.", "Invited."))) { setInv({ email: "", role: "member" }); reload(); invites.reload(); } }}>{t("초대", "Invite")}</Button>
          </div>
        )}
        {invites.data?.length ? <div className="mt-2 text-sm text-slate-500">{t("대기 중인 초대", "Pending")}: {invites.data.map((i) => i.email).join(", ")}</div> : null}
      </Card>
      <ErrorBox error={a.error} />
    </div>
  );
}

export function Segments() {
  const { t, L } = useI18n();
  const { team, teamId, base } = useTeam();
  const bmc = useApi<any>(`/teams/${teamId}/bmc`, [teamId]);
  const roles = stakeholderRolesFor(team.businessType);
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <PageHeader title={t("고객 세그먼트", "Customer segments")} sub={t("BMC의 고객 세그먼트와 사업 유형별 이해관계자 역할입니다. 세그먼트 수정은 BMC 편집 화면에서 합니다.", "")} />
      <Card title={t("BMC 고객 세그먼트", "BMC customer segments")} actions={<Link className="text-sm text-s1-600 underline" to={`${base}/bmc`}>{t("BMC 편집", "Edit BMC")}</Link>}>
        {!bmc.data ? <Spinner /> : !bmc.data.draft.blocks.customerSegments?.length ? <Empty>{t("고객 세그먼트가 비어 있습니다.", "Empty.")}</Empty> : <ul className="list-disc pl-5 text-sm">{bmc.data.draft.blocks.customerSegments.map((i: any) => <li key={i.id}>{i.text}</li>)}</ul>}
        {team.customerSegments && <p className="mt-2 text-sm text-slate-600">{t("팀 정보 입력값", "Team input")}: {team.customerSegments}</p>}
      </Card>
      <Card title={`${t("이해관계자 역할", "Stakeholder roles")} (${team.businessType ?? t("사업 유형 미설정", "type not set")})`}>
        <div className="grid gap-2 md:grid-cols-2">{roles.map((r) => <div key={r.key} className="rounded-md border p-2 text-sm"><b>{L(r)}</b><div className="text-slate-500">{r.lens}</div></div>)}</div>
        <Link className="mt-3 inline-block text-sm text-s2-600 underline" to={`${base}/s2/stakeholders`}>{t("이해관계자 지도 작성", "Open stakeholder map")}</Link>
      </Card>
    </div>
  );
}

/** Compact "pick a generative AI + paste the API key" card shown on dashboards. */
export function AIQuickSetup({ fullLink }: { fullLink: string }) {
  const { t } = useI18n();
  const keys = useApi<any[]>("/me/keys");
  const models = useApi<any[]>("/ai/models");
  const settings = useApi<any>("/me/ai-settings");
  const a = useAction();
  const [prov, setProv] = useState<string>("");
  const [model, setModel] = useState<string>("");
  const [key, setKey] = useState("");
  const [msg, setMsg] = useState<any>(null);
  const modelsOf = (p: string) => (models.data ?? []).filter((m) => m.provider === p);
  useEffect(() => {
    if (!settings.data || prov) return;
    const p = settings.data.defaultProvider && settings.data.defaultProvider !== "mock" ? settings.data.defaultProvider : (keys.data?.[0]?.provider ?? "gemini");
    setProv(p); setModel(settings.data.defaultProvider === p ? settings.data.defaultModel ?? "" : "");
  }, [settings.data, keys.data]);
  const k = keys.data?.find((x) => x.provider === prov);
  const active = settings.data?.defaultProvider;
  const ready = !!active && active !== "mock" && keys.data?.some((x) => x.provider === active);
  const save = async () => {
    const m = model || modelsOf(prov)[0]?.id;
    const r = await a.run("q", async () => {
      if (key) await api.put(`/me/keys/${prov}`, { key });
      await api.put("/me/ai-settings", { ...(settings.data ?? {}), defaultProvider: prov, defaultModel: m });
      return api.post(`/me/keys/${prov}/test`, { model: m });
    });
    if (r) { setMsg(r); setKey(""); keys.reload(); settings.reload(); }
  };
  return (
    <Card title={t("생성형 AI 선택 · API 키", "Generative AI & API key")} tone="s1" className="mb-4"
      actions={<Link to={fullLink} className="text-sm text-s1-600 underline">{t("상세 설정", "Advanced")}</Link>}>
      <div className="mb-2 text-sm">{ready
        ? <Badge tone="green">{t("사용 중", "Active")}: {active} · {settings.data?.defaultModel}</Badge>
        : <Badge tone="warn">{t("AI가 아직 설정되지 않았습니다. 1단계 AI 사전검토와 AI 모의 인터뷰를 쓰려면 키를 등록하세요.", "AI not configured yet.")}</Badge>}</div>
      <div className="grid items-end gap-2 md:grid-cols-[1fr_1fr_2fr_auto]">
        <Field label={t("생성형 AI", "Provider")}>
          <select className="input" value={prov} onChange={(e) => { setProv(e.target.value); setModel(""); setMsg(null); }}>
            {AI_PROVIDERS.map((p) => <option key={p.key} value={p.key}>{p.ko}</option>)}
          </select>
        </Field>
        <Field label={t("모델", "Model")}>
          <select className="input" value={model || modelsOf(prov)[0]?.id || ""} onChange={(e) => setModel(e.target.value)}>
            {modelsOf(prov).map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
        </Field>
        <Field label={k ? `${t("API 키 (등록됨", "API key (set")}: ${k.masked})` : t("API 키", "API key")}>
          <input type="password" autoComplete="off" className="input" placeholder={k ? t("바꿀 때만 입력", "Only to replace") : t("API 키 붙여넣기", "Paste API key")} value={key} onChange={(e) => setKey(e.target.value)} />
        </Field>
        <Button busy={a.busy === "q"} disabled={!prov || (!key && !k)} onClick={save}>{t("저장 후 연결 테스트", "Save & test")}</Button>
      </div>
      {msg && <div className={`mt-2 text-sm ${msg.ok ? "text-emerald-700" : "text-rose-700"}`}>{msg.ok ? t("연결 성공. 이제 AI 기능을 사용할 수 있습니다.", "Connected.") : msg.message}</div>}
      <p className="mt-2 text-xs text-slate-500">{t("키는 본인 계정에만 저장되며 본인만 읽을 수 있습니다. 화면에는 앞뒤 일부만 표시됩니다.", "Keys are stored under your account and readable only by you.")}</p>
      <ErrorBox error={a.error} />
    </Card>
  );
}

export function AISettings() {
  const { t } = useI18n();
  const keys = useApi<any[]>("/me/keys");
  const models = useApi<any[]>("/ai/models");
  const settings = useApi<any>("/me/ai-settings");
  const usage = useApi<any>("/me/usage");
  const [input, setInput] = useState<Record<string, string>>({});
  const [test, setTest] = useState<Record<string, any>>({});
  const [s, setS] = useState<any>(null);
  const a = useAction();
  useEffect(() => { if (settings.data) setS(settings.data); }, [settings.data]);
  const provs = [...AI_PROVIDERS, ...(models.data?.some((m) => m.provider === "mock") ? [{ key: "mock", ko: "개발용 모의 AI", en: "Mock (dev)" }] : [])] as any[];
  const modelsOf = (p: string) => (models.data ?? []).filter((m) => m.provider === p);
  const pick = (v: any, on: (x: any) => void) => (
    <select className="input" value={v ? `${v.provider}|${v.model}` : ""} onChange={(e) => { const [provider, model] = e.target.value.split("|"); on(e.target.value ? { provider, model } : undefined); }}>
      <option value="">{t("기본값 사용", "Use default")}</option>{(models.data ?? []).map((m) => <option key={m.provider + m.id} value={`${m.provider}|${m.id}`}>{m.provider} · {m.label}</option>)}
    </select>
  );
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <PageHeader title={t("AI 모델 및 API 키 설정", "AI models & API keys")} sub={t("API 키는 본인 계정에만 저장되며 본인만 읽을 수 있습니다. 화면에는 앞뒤 일부만 표시되고 로그에 남지 않습니다.", "Keys are stored under your account, readable only by you, never logged.")} />
      <Card title={t("API 키", "API keys")}>
        <div className="space-y-3">
          {AI_PROVIDERS.map((p) => {
            const k = keys.data?.find((x) => x.provider === p.key);
            return (
              <div key={p.key} className="flex flex-wrap items-end gap-2 border-b pb-3">
                <div className="w-28 font-medium">{p.ko}</div>
                <div className="min-w-[200px] flex-1 text-sm">{k ? <>{t("등록됨", "Registered")}: <code>{k.masked}</code> {k.lastTest && <Badge tone={k.lastTest.ok ? "green" : "red"}>{k.lastTest.ok ? t("연결 성공", "OK") : t("연결 실패", "Failed")} · {String(k.lastTest.at).slice(0, 16)}</Badge>}</> : <span className="text-slate-400">{t("미등록", "Not set")}</span>}</div>
                <input type="password" autoComplete="off" className="input w-72" placeholder={t("새 API 키 입력", "New API key")} value={input[p.key] ?? ""} onChange={(e) => setInput({ ...input, [p.key]: e.target.value })} />
                <Button busy={a.busy === `s${p.key}`} disabled={!input[p.key]} onClick={async () => { if (await a.run(`s${p.key}`, () => api.put(`/me/keys/${p.key}`, { key: input[p.key] }), t("저장되었습니다.", "Saved."))) { setInput({ ...input, [p.key]: "" }); keys.reload(); } }}>{k ? t("변경", "Replace") : t("저장", "Save")}</Button>
                {k && <Button variant="secondary" busy={a.busy === `t${p.key}`} onClick={async () => { const r = await a.run(`t${p.key}`, () => api.post(`/me/keys/${p.key}/test`, { model: modelsOf(p.key)[0]?.id })); if (r) { setTest({ ...test, [p.key]: r }); keys.reload(); } }}>{t("연결 테스트", "Test")}</Button>}
                {k && <Button variant="ghost" className="text-rose-600" onClick={async () => { if (window.confirm(t("키를 삭제하시겠습니까?", "Delete key?")) && (await a.run("d", () => api.del(`/me/keys/${p.key}`)))) keys.reload(); }}>{t("삭제", "Delete")}</Button>}
                {test[p.key] && <div className={`w-full text-sm ${test[p.key].ok ? "text-emerald-700" : "text-rose-700"}`}>{test[p.key].message}</div>}
              </div>
            );
          })}
        </div>
      </Card>
      {s && (
        <Card title={t("모델 선택", "Model selection")} actions={<Button busy={a.busy === "ss"} onClick={() => a.run("ss", () => api.put("/me/ai-settings", s), t("저장되었습니다.", "Saved."))}>{t("저장", "Save")}</Button>}>
          <div className="grid gap-3 md:grid-cols-2">
            <Field label={t("기본 AI 제공자", "Default provider")}><select className="input" value={s.defaultProvider ?? ""} onChange={(e) => setS({ ...s, defaultProvider: e.target.value || undefined, defaultModel: modelsOf(e.target.value)[0]?.id })}><option value="">-</option>{provs.map((p) => <option key={p.key} value={p.key}>{p.ko}</option>)}</select></Field>
            <Field label={t("기본 모델", "Default model")}><select className="input" value={s.defaultModel ?? ""} onChange={(e) => setS({ ...s, defaultModel: e.target.value })}>{modelsOf(s.defaultProvider).map((m) => <option key={m.id} value={m.id}>{m.label} (${m.inPrice}/${m.outPrice} per 1M)</option>)}</select></Field>
            <Field label={t("MTC 1단계 모델", "Stage 1 model")}>{pick(s.stageModels?.stage1, (x) => setS({ ...s, stageModels: { ...s.stageModels, stage1: x } }))}</Field>
            <Field label={t("MTC 2단계 모델", "Stage 2 model")}>{pick(s.stageModels?.stage2, (x) => setS({ ...s, stageModels: { ...s.stageModels, stage2: x } }))}</Field>
            {[["market", "AI 시장 전문가"], ["industry", "AI 산업 전문가"], ["customer", "AI 고객 전문가"], ["falsification", "AI 반증 전문가"], ["fits", "4대 Fit 평가"], ["mentor", "AI 멘토"], ["persona", "AI 가상 고객"], ["p5", "PSF 판단(P5)"]].map(([k, ko]) => (
              <Field key={k} label={`${t("역할별", "Role")}: ${ko}`}>{pick(s.roleModels?.[k], (x) => setS({ ...s, roleModels: { ...s.roleModels, [k]: x } }))}</Field>
            ))}
            <Field label={t("일일 호출 한도 (0=기관 기본)", "Daily call limit")}><input type="number" className="input" value={s.dailyCallLimit ?? 0} onChange={(e) => setS({ ...s, dailyCallLimit: Number(e.target.value) })} /></Field>
            <Field label={t("월 비용 한도 USD (0=기관 기본)", "Monthly cost limit USD")}><input type="number" className="input" value={s.monthlyCostLimitUsd ?? 0} onChange={(e) => setS({ ...s, monthlyCostLimitUsd: Number(e.target.value) })} /></Field>
          </div>
        </Card>
      )}
      <Card title={t("사용량", "Usage")}>
        {!usage.data ? <Spinner /> : (
          <div className="grid gap-2 text-sm md:grid-cols-4">
            <div>{t("오늘 호출", "Calls today")}: <b>{usage.data.dailyCalls}</b> / {usage.data.limits.dailyCalls}</div>
            <div>{t("이번 달 예상 비용", "Est. cost this month")}: <b>${Number(usage.data.monthCostUsd ?? 0).toFixed(3)}</b> / ${usage.data.limits.monthlyCostUsd}</div>
            <div>{t("이번 달 호출", "Calls this month")}: <b>{usage.data.monthCalls}</b></div>
            <div>{t("토큰", "Tokens")}: <b>{usage.data.monthTokens}</b></div>
            {(usage.data.byModel ?? []).map((m: any) => <div key={m.provider + m.model} className="md:col-span-4 text-slate-600">{m.provider}/{m.model}: {m.calls}{t("회", " calls")} · ${m.costUsd.toFixed(4)} · {t("오류", "errors")} {m.errors}</div>)}
          </div>
        )}
        <p className="mt-2 text-xs text-slate-500">{t("예상 비용은 관리자가 설정한 모델 단가 기준 추정치입니다.", "Estimates use admin-configured prices.")}</p>
      </Card>
      <ErrorBox error={a.error} />
    </div>
  );
}
