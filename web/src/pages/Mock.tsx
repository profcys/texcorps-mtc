import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { PageHeader } from "../components/Layout";
import { Badge, Button, Card, Empty, ErrorBox, List, MockBadge, Notice, Spinner, useAction, cx } from "../components/ui";
import { api } from "../lib/api";
import { useApi } from "../lib/hooks";
import { useI18n } from "../lib/i18n";
import { useTeam } from "../lib/team";

const SCENARIOS = ["긍정", "부정", "무관심", "기존 대안 만족", "정보 부족", "예산 부족", "도입 장애", "구매 거부"];

/** AI virtual customer interviews (P3). Practice records only — stored apart from real interviews (spec ch30). */
export function MockInterviews() {
  const { stage = "1" } = useParams();
  const st = Number(stage) as 1 | 2;
  const { t } = useI18n();
  const { teamId } = useTeam();
  const personas = useApi<any[]>(`/teams/${teamId}/personas`, [teamId]);
  const list = useApi<any[]>(`/teams/${teamId}/ai-interviews`, [teamId]);
  const [cur, setCur] = useState<any>(null);
  const [setup, setSetup] = useState({ personaId: "", scenario: "부정", phase: "problem" });
  const [text, setText] = useState("");
  const [fb, setFb] = useState<any>(null);
  const a = useAction();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth" }); }, [cur?.messages?.length]);
  const mine = (list.data ?? []).filter((x) => x.stage === st);
  const send = async () => {
    if (!text.trim()) return;
    const r: any = await a.run("send", () => api.post(`/teams/${teamId}/ai-interviews/${cur.id}/turn`, { text, phase: cur.phase }));
    if (r) { setCur({ ...cur, messages: r.messages }); setText(""); }
  };
  return (
    <div className="space-y-4">
      <PageHeader tone={st === 1 ? "s1" : "s2"} title={st === 1 ? t("AI 고객 인터뷰", "AI customer interview") : t("AI 모의 인터뷰", "AI mock interview")}
        sub={t("가상 고객과 인터뷰를 연습합니다. 모의 인터뷰 결과는 실제 고객 증거로 등록할 수 없습니다.", "Practice with a virtual customer; never counts as evidence.")} />
      <Notice tone="warn"><MockBadge /> {t("AI 가상 고객의 응답은 실제 고객의 발언·행동이 아닙니다. 실제 검증은 '실제 고객 인터뷰'에서 기록하세요.", "AI replies are not real customer statements.")}</Notice>
      <ErrorBox error={a.error} />
      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <div className="space-y-4">
          <Card title={t("가상 고객 페르소나", "Personas")} actions={<Button variant="secondary" busy={a.busy === "p"} onClick={async () => { if (await a.run("p", () => api.post(`/teams/${teamId}/personas/generate`, { stage: st, count: 4 }), t("페르소나를 생성했습니다.", "Generated."))) personas.reload(); }}>{t("AI 생성", "Generate")}</Button>}>
            {!personas.data ? <Spinner /> : !personas.data.length ? <Empty>{t("페르소나가 없습니다.", "None.")}</Empty> : (
              <div className="space-y-2">{personas.data.map((p) => (
                <label key={p.id} className={cx("block cursor-pointer rounded border p-2 text-sm", setup.personaId === p.id && "border-s1-500 bg-s1-50")}>
                  <input type="radio" className="mr-1" checked={setup.personaId === p.id} onChange={() => setSetup({ ...setup, personaId: p.id })} /><b>{p.name}</b> · {p.role}
                  <div className="text-xs text-slate-500">{p.segment} — {p.context}</div>
                </label>
              ))}</div>
            )}
          </Card>
          <Card title={t("새 모의 인터뷰", "New mock interview")}>
            <label className="label">{t("시나리오", "Scenario")}</label>
            <select className="input" value={setup.scenario} onChange={(e) => setSetup({ ...setup, scenario: e.target.value })}>{SCENARIOS.map((s) => <option key={s}>{s}</option>)}</select>
            <label className="label mt-2">{t("인터뷰 단계", "Phase")}</label>
            <select className="input" value={setup.phase} onChange={(e) => setSetup({ ...setup, phase: e.target.value })}><option value="problem">{t("문제 중심 인터뷰 (솔루션 언급 금지)", "Problem interview")}</option><option value="solution">{t("MVP 시연 후 해결책 검증", "Solution validation")}</option></select>
            <Button className="mt-3 w-full" busy={a.busy === "new"} onClick={async () => { const r: any = await a.run("new", () => api.post(`/teams/${teamId}/ai-interviews`, { stage: st, personaId: setup.personaId || undefined, scenario: setup.scenario, phase: setup.phase })); if (r) { setCur(r); setFb(null); list.reload(); } }}>{t("시작", "Start")}</Button>
          </Card>
          <Card title={t("모의 인터뷰 기록", "History")}>
            {!mine.length ? <Empty>-</Empty> : <ul className="space-y-1 text-sm">{mine.map((m) => <li key={m.id}><button className="text-left text-s1-600 underline" onClick={() => { setCur(m); setFb(m.feedback ? { feedback: m.feedback } : null); }}>{String(m.createdAt).slice(0, 16).replace("T", " ")} · {m.scenario} · {(m.messages ?? []).length / 2}{t("턴", " turns")}</button></li>)}</ul>}
          </Card>
        </div>
        <Card title={cur ? <span>{cur.persona?.name ?? t("가상 고객", "Virtual customer")} · {cur.scenario} <MockBadge /></span> : t("인터뷰", "Interview")}
          actions={cur && <><select className="input w-56" value={cur.phase} onChange={(e) => setCur({ ...cur, phase: e.target.value })}><option value="problem">{t("문제 인터뷰", "Problem")}</option><option value="solution">{t("MVP 제시 후 검증", "Solution")}</option></select>
            <Button variant="secondary" busy={a.busy === "fb"} disabled={!cur.messages?.length} onClick={async () => { const r = await a.run("fb", () => api.post(`/teams/${teamId}/ai-interviews/${cur.id}/feedback`, {})); if (r) setFb(r); }}>{t("피드백 받기", "Get feedback")}</Button></>}>
          {!cur ? <Empty>{t("왼쪽에서 페르소나와 시나리오를 고른 뒤 시작하세요.", "Pick a persona and start.")}</Empty> : (
            <>
              <div className="h-[420px] space-y-2 overflow-y-auto rounded bg-slate-50 p-3">
                {(cur.messages ?? []).map((m: any, i: number) => (
                  <div key={i} className={cx("max-w-[80%] rounded-lg px-3 py-2 text-sm", m.role === "student" ? "ml-auto bg-s1-600 text-white" : "bg-white shadow-sm")}>{m.text}</div>
                ))}
                {a.busy === "send" && <div className="text-sm text-slate-400">{t("가상 고객이 답변 중…", "Replying…")}</div>}
                <div ref={end} />
              </div>
              <div className="mt-2 flex gap-2">
                <textarea className="input" rows={2} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }} placeholder={t("질문을 입력하세요 (과거 행동을 묻는 질문을 권장)", "Ask about past behavior…")} />
                <Button busy={a.busy === "send"} onClick={send}>{t("전송", "Send")}</Button>
              </div>
              <Button variant="ghost" className="mt-1 text-xs" onClick={async () => { const r = await api.post(`/teams/${teamId}/ai-interviews/${cur.id}/to-evidence`, {}).catch((e) => e); a.setError(r); }}>{t("실제 증거로 등록 시도", "Try to register as evidence")}</Button>
            </>
          )}
          {fb && (
            <div className="mt-3 rounded border border-amber-200 bg-amber-50 p-3 text-sm">
              <Badge tone="mock">{t("모의 인터뷰 피드백", "Mock feedback")}</Badge>
              <p className="mt-1 whitespace-pre-wrap">{fb.feedback}</p>
              {fb.leadingQuestions && <div className="mt-2 grid gap-2 md:grid-cols-3"><div><b>{t("과거 행동 진술", "Past behavior")}</b><List items={fb.pastBehaviorStatements} /></div><div><b>{t("유도·미래형 질문", "Leading questions")}</b><List items={fb.leadingQuestions} /></div><div><b>{t("개선점", "Improve")}</b><List items={fb.improvements} /></div></div>}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
