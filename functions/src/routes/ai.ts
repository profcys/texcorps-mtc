import { Router } from "express";
import { z } from "zod";
import { getAISettings, runAI, usageSummary } from "../ai/run.js";
import { AIError } from "../ai/types.js";
import { HttpError, audit, fill, getPrompt, getSettings, loadTeam, nowIso } from "../context.js";
import { getCurrentBlocks, blocksToText, teamProfileText } from "../domain/bmc.js";
import { assertPolicy } from "../domain/evidence.js";
import { asData, redactPII } from "../domain/privacy.js";
import { h, parse } from "../http.js";
import { COMMON_SYSTEM } from "../prompts/defaults.js";
import { searchKB } from "../rag/index.js";
import { maskKey, secretRefFor } from "../secrets/types.js";
import type { KeyMeta } from "../shared/types.js";

const Provider = z.enum(["gemini", "openai", "claude", "groq"]);
const ModelPick = z.object({ provider: z.enum(["gemini", "openai", "claude", "groq", "mock"]), model: z.string().min(1).max(100) });

export function aiRoutes(r: Router) {
  r.get("/ai/models", h(async (req) => {
    const s = await getSettings(req.ctx.deps);
    const models = [...s.models];
    if (req.ctx.deps.devMode) models.push({ provider: "mock", id: "mock-dev", label: "개발용 모의 AI (DEV)", inPrice: 0, outPrice: 0, vision: true } as any);
    return models;
  }));

  // ---------------------------------------------------------------- API keys: raw keys never leave the server (spec:ch7.4)
  r.get("/me/keys", h(async (req) => req.ctx.deps.store.list<KeyMeta>(`users/${req.ctx.uid}/keys`)));
  r.put("/me/keys/:provider", h(async (req) => {
    const provider = parse(Provider, req.params.provider);
    const { key } = parse(z.object({ key: z.string().min(10).max(500) }), req.body);
    const ref = secretRefFor(req.ctx.uid, provider);
    await req.ctx.deps.secrets.put(ref, key.trim());
    const meta: KeyMeta = { provider, masked: maskKey(key), secretRef: ref, updatedAt: nowIso(req.ctx.deps) };
    await req.ctx.deps.store.set(`users/${req.ctx.uid}/keys/${provider}`, meta);
    await audit(req.ctx, "apikey.set", `users/${req.ctx.uid}/keys/${provider}`, { after: { provider, masked: meta.masked } });
    return meta;
  }));
  r.delete("/me/keys/:provider", h(async (req) => {
    const provider = parse(Provider, req.params.provider);
    await req.ctx.deps.secrets.delete(secretRefFor(req.ctx.uid, provider));
    await req.ctx.deps.store.delete(`users/${req.ctx.uid}/keys/${provider}`);
    await audit(req.ctx, "apikey.delete", `users/${req.ctx.uid}/keys/${provider}`);
    return { ok: true };
  }));
  r.post("/me/keys/:provider/test", h(async (req) => {
    const provider = parse(z.enum(["gemini", "openai", "claude", "groq", "mock"]), req.params.provider);
    const { model } = parse(z.object({ model: z.string().min(1) }), req.body);
    const at = nowIso(req.ctx.deps);
    try {
      const out = await runAI(req.ctx, { schema: "mockReply", purpose: "connection_test", override: { provider, model }, maxTokens: 200,
        system: "Connection test. Reply only with JSON.", messages: [{ role: "user", content: 'Return exactly {"reply":"ok"}' }] });
      const result = { ok: true, at, message: `연결 성공 (${out.provider}/${out.model})` };
      if (provider !== "mock") await req.ctx.deps.store.update(`users/${req.ctx.uid}/keys/${provider}`, { lastTest: result });
      return result;
    } catch (e: any) {
      const result = { ok: false, at, message: e instanceof AIError ? e.message : String(e?.message ?? e) };
      if (provider !== "mock" && (await req.ctx.deps.store.get(`users/${req.ctx.uid}/keys/${provider}`))) await req.ctx.deps.store.update(`users/${req.ctx.uid}/keys/${provider}`, { lastTest: result });
      return result;
    }
  }));

  r.get("/me/ai-settings", h(async (req) => getAISettings(req.ctx)));
  r.put("/me/ai-settings", h(async (req) => {
    const b = parse(z.object({
      defaultProvider: z.enum(["gemini", "openai", "claude", "groq", "mock"]).optional(), defaultModel: z.string().max(100).optional(),
      stageModels: z.record(z.string(), ModelPick).optional(), roleModels: z.record(z.string(), ModelPick).optional(),
      dailyCallLimit: z.number().int().min(0).max(10000).optional(), monthlyCostLimitUsd: z.number().min(0).max(10000).optional(),
    }), req.body);
    await req.ctx.deps.store.set(`users/${req.ctx.uid}/private/aiSettings`, b);
    return b;
  }));
  r.get("/me/usage", h(async (req) => {
    const s = await getSettings(req.ctx.deps);
    const u = await getAISettings(req.ctx);
    return { ...(await usageSummary(req.ctx)), limits: { dailyCalls: Math.min(u.dailyCallLimit || Infinity, s.maxDailyCallsPerUser), monthlyCostUsd: Math.min(u.monthlyCostLimitUsd || Infinity, s.maxMonthlyCostPerUserUsd) }, prices: s.models };
  }));

  // ---------------------------------------------------------------- knowledge search (all users, spec:ch3.3)
  r.get("/kb/search", h(async (req) => searchKB(req.ctx.deps, String(req.query.q ?? ""), Math.min(10, Number(req.query.k ?? 5)))));
  r.get("/kb/docs", h(async (req) => req.ctx.deps.store.list("kbDocs", { orderBy: "createdAt" })));

  // ---------------------------------------------------------------- personas + AI mock interviews (P3) — practice records only
  r.post("/teams/:teamId/personas/generate", h(async (req) => {
    const teamId = String(req.params.teamId);
    const team = await loadTeam(req.ctx, teamId, "write");
    const b = parse(z.object({ stage: z.union([z.literal(1), z.literal(2)]).default(1), count: z.number().int().min(1).max(8).default(4), segment: z.string().max(300).optional() }), req.body);
    await assertPolicy(req.ctx, "persona", b.stage);
    const p = await getPrompt(req.ctx.deps, "personas");
    const { blocks } = await getCurrentBlocks(req.ctx, team);
    const res = await runAI(req.ctx, { schema: "personas", purpose: "persona", teamId, stage: b.stage === 1 ? "stage1" : "stage2",
      system: `${COMMON_SYSTEM}\n\n${p.text}`,
      messages: [{ role: "user", content: `${asData("team", redactPII(teamProfileText(team)))}\n${asData("bmc", redactPII(blocksToText(blocks)))}\n가상 고객 페르소나 ${b.count}명을 생성하라.${b.segment ? ` 대상 세그먼트: ${b.segment}` : ""}` }] });
    const out = [];
    for (const persona of res.data.personas) {
      const doc = { ...persona, stage: b.stage, provider: res.provider, model: res.model, label: "AI 가상 고객 (실제 고객 아님)", createdAt: nowIso(req.ctx.deps) };
      out.push({ id: await req.ctx.deps.store.add(`teams/${teamId}/personas`, doc), ...doc });
    }
    return out;
  }));
  r.get("/teams/:teamId/personas", h(async (req) => { await loadTeam(req.ctx, String(req.params.teamId), "read"); return req.ctx.deps.store.list(`teams/${req.params.teamId}/personas`, { orderBy: "createdAt" }); }));
  r.delete("/teams/:teamId/personas/:id", h(async (req) => { await loadTeam(req.ctx, String(req.params.teamId), "write"); await req.ctx.deps.store.delete(`teams/${req.params.teamId}/personas/${req.params.id}`); return { ok: true }; }));

  r.get("/teams/:teamId/ai-interviews", h(async (req) => { await loadTeam(req.ctx, String(req.params.teamId), "read"); return req.ctx.deps.store.list(`teams/${req.params.teamId}/aiInterviews`, { orderBy: "createdAt" }); }));
  r.post("/teams/:teamId/ai-interviews", h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, "write");
    const b = parse(z.object({ stage: z.union([z.literal(1), z.literal(2)]), personaId: z.string().optional(), persona: z.record(z.string(), z.any()).optional(),
      scenario: z.enum(["긍정", "부정", "무관심", "기존 대안 만족", "정보 부족", "예산 부족", "도입 장애", "구매 거부"]).default("부정"), phase: z.enum(["problem", "solution"]).default("problem") }), req.body);
    let persona = b.persona ?? {};
    if (b.personaId) persona = (await req.ctx.deps.store.get(`teams/${teamId}/personas/${b.personaId}`)) ?? persona;
    const doc = { isMock: true, stage: b.stage, personaId: b.personaId ?? null, persona, scenario: b.scenario, phase: b.phase, messages: [], label: "[모의] 실제 고객 증거 아님", createdAt: nowIso(req.ctx.deps), createdBy: req.ctx.uid };
    return { id: await req.ctx.deps.store.add(`teams/${teamId}/aiInterviews`, doc), ...doc };
  }));
  r.post("/teams/:teamId/ai-interviews/:id/turn", h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, "write");
    const path = `teams/${teamId}/aiInterviews/${req.params.id}`;
    const iv = await req.ctx.deps.store.get(path);
    if (!iv) throw new HttpError(404, "모의 인터뷰를 찾을 수 없습니다.");
    const { text, phase } = parse(z.object({ text: z.string().min(1).max(2000), phase: z.enum(["problem", "solution"]).optional() }), req.body);
    await assertPolicy(req.ctx, "p3_mock_interview", iv.stage);
    const p = await getPrompt(req.ctx.deps, "p3");
    const curPhase = phase ?? iv.phase;
    const history = (iv.messages ?? []).map((m: any) => ({ role: m.role === "student" ? "user" : "assistant", content: m.text })) as { role: "user" | "assistant"; content: string }[];
    const res = await runAI(req.ctx, { schema: "mockReply", purpose: "p3.mock_interview", teamId, stage: iv.stage === 1 ? "stage1" : "stage2", roleKey: "persona",
      system: `${COMMON_SYSTEM}\n\n${fill(p.text, { scenario: iv.scenario, phase: curPhase === "problem" ? "문제 인터뷰(솔루션 언급 금지)" : "MVP 제시 후 해결책 검증" })}\n\n${asData("persona", JSON.stringify(iv.persona))}`,
      messages: [...history, { role: "user", content: text }], maxTokens: 1200 });
    let reply = res.data.reply.trim();
    if (!reply.startsWith("[모의]")) reply = `[모의] ${reply}`;
    const now = nowIso(req.ctx.deps);
    const messages = [...(iv.messages ?? []), { role: "student", text, at: now }, { role: "persona", text: reply, at: now }];
    await req.ctx.deps.store.update(path, { messages, phase: curPhase, provider: res.provider, model: res.model });
    return { reply, messages };
  }));
  r.post("/teams/:teamId/ai-interviews/:id/feedback", h(async (req) => {
    const teamId = String(req.params.teamId);
    await loadTeam(req.ctx, teamId, "write");
    const path = `teams/${teamId}/aiInterviews/${req.params.id}`;
    const iv = await req.ctx.deps.store.get(path);
    if (!iv) throw new HttpError(404, "모의 인터뷰를 찾을 수 없습니다.");
    await assertPolicy(req.ctx, "mock_feedback", iv.stage);
    const p = await getPrompt(req.ctx.deps, "p3_feedback");
    const kb = await searchKB(req.ctx.deps, "좋은 질문 나쁜 질문 과거 행동 진술 모의 인터뷰", 2);
    const res = await runAI(req.ctx, { schema: "mockFeedback", purpose: "p3.feedback", teamId, stage: iv.stage === 1 ? "stage1" : "stage2",
      system: `${COMMON_SYSTEM}\n\n${p.text}`, messages: [{ role: "user", content: `${asData("mock_transcript", (iv.messages ?? []).map((m: any) => `${m.role === "student" ? "진행자" : "가상고객"}: ${m.text}`).join("\n"))}\n${kb.map((k) => k.citation).join("\n")}` }] });
    const feedback = `[모의 인터뷰 피드백 — 실제 고객 증거 아님]\n${res.data.feedback}\n\n가장 구체적인 과거 행동 진술: ${res.data.pastBehaviorStatements.join(" / ") || "없음"}\n유도·미래형 질문: ${res.data.leadingQuestions.join(" / ") || "없음"}\n개선점: ${res.data.improvements.join(" / ")}`;
    await req.ctx.deps.store.update(path, { feedback });
    return { ...res.data, feedback };
  }));
  // Attempting to promote a mock interview to evidence is explicitly refused (spec:ch35 시나리오7)
  r.post("/teams/:teamId/ai-interviews/:id/to-evidence", h(async () => {
    throw new HttpError(400, "AI 모의 인터뷰는 실제 증거로 등록할 수 없습니다. 실제 고객을 만나 '실제 고객 인터뷰'에 기록하세요.", "mock_not_evidence");
  }));
}
