import type { ZodTypeAny, z } from "zod";
import { Ctx, HttpError, getSettings, nowIso } from "../context.js";
import { RETIRED_MODELS, type ProviderKey } from "../shared/constants.js";
import type { AISettings, KeyMeta } from "../shared/types.js";
import { secretRefFor } from "../secrets/types.js";
import { S, SchemaName } from "./schemas.js";
import { AIError, Attachment, ChatMessage } from "./types.js";

export interface RunOpts<N extends SchemaName> {
  schema: N; purpose: string; system: string; messages: ChatMessage[]; attachments?: Attachment[];
  teamId?: string; roleKey?: string; stage?: "stage1" | "stage2"; override?: { provider: ProviderKey; model: string };
  maxTokens?: number;
}
export interface RunResult<T> { data: T; provider: ProviderKey; model: string }

export async function getAISettings(ctx: Ctx): Promise<AISettings> {
  return (await ctx.deps.store.get<AISettings>(`users/${ctx.uid}/private/aiSettings`)) ?? {};
}

export async function resolveModel(ctx: Ctx, roleKey?: string, stage?: "stage1" | "stage2", override?: { provider: ProviderKey; model: string }) {
  if (override?.provider && override.model) return override;
  const s = await getAISettings(ctx);
  const pick = (roleKey && s.roleModels?.[roleKey]) || (stage && s.stageModels?.[stage]) || (s.defaultProvider && s.defaultModel ? { provider: s.defaultProvider, model: s.defaultModel } : null);
  const settings = await getSettings(ctx.deps);
  const fallback = (provider: ProviderKey) => (settings.models.find((x) => x.provider === provider && x.default) ?? settings.models.find((x) => x.provider === provider))?.id;
  if (pick && pick.provider && pick.model) return RETIRED_MODELS.includes(pick.model) ? { provider: pick.provider, model: fallback(pick.provider) ?? pick.model } : pick;
  const keys = await ctx.deps.store.list<KeyMeta>(`users/${ctx.uid}/keys`);
  for (const k of keys) {
    const m = settings.models.find((x) => x.provider === k.provider && x.default) ?? settings.models.find((x) => x.provider === k.provider);
    if (m) return { provider: k.provider, model: m.id };
  }
  if (ctx.deps.devMode) return { provider: "mock" as ProviderKey, model: "mock-dev" };
  throw new AIError("no_key", "AI API Key가 등록되어 있지 않습니다. 'AI 및 API 설정'에서 Gemini, OpenAI, Claude 또는 Groq API Key를 입력하고 연결 테스트를 진행하세요.", 400);
}

export async function loadKey(ctx: Ctx, provider: ProviderKey): Promise<string> {
  if (provider === "mock") {
    if (!ctx.deps.devMode) throw new AIError("provider_error", "개발용 모의 AI는 운영 환경에서 사용할 수 없습니다.", 400);
    return "mock";
  }
  const meta = await ctx.deps.store.get<KeyMeta>(`users/${ctx.uid}/keys/${provider}`);
  if (!meta) throw new AIError("no_key", `${provider} API Key가 등록되어 있지 않습니다. 'AI 및 API 설정'에서 입력하세요.`, 400);
  const key = await ctx.deps.secrets.get(meta.secretRef ?? secretRefFor(ctx.uid, provider));
  if (!key) throw new AIError("no_key", `${provider} API Key를 불러올 수 없습니다. 키를 다시 등록하세요.`, 400);
  return key;
}

export async function usageSummary(ctx: Ctx, uid = ctx.uid) {
  const logs = await ctx.deps.store.list<{ at: string; costUsd: number; inputTokens: number; outputTokens: number; provider: string; model: string; ok: boolean }>("usageLogs", { where: [{ field: "uid", op: "==", value: uid }] });
  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const monthStart = new Date(); monthStart.setUTCDate(1); monthStart.setUTCHours(0, 0, 0, 0);
  const month = logs.filter((l) => l.at >= monthStart.toISOString());
  return {
    dailyCalls: logs.filter((l) => l.at >= since).length,
    monthCalls: month.length,
    monthCostUsd: Math.round(month.reduce((a, l) => a + (l.costUsd ?? 0), 0) * 10000) / 10000,
    monthTokens: month.reduce((a, l) => a + (l.inputTokens ?? 0) + (l.outputTokens ?? 0), 0),
    byModel: Object.values(month.reduce<Record<string, { provider: string; model: string; calls: number; costUsd: number; errors: number }>>((acc, l) => {
      const k = `${l.provider}/${l.model}`;
      acc[k] ??= { provider: l.provider, model: l.model, calls: 0, costUsd: 0, errors: 0 };
      acc[k].calls++; acc[k].costUsd += l.costUsd ?? 0; if (!l.ok) acc[k].errors++;
      return acc;
    }, {})),
  };
}

async function checkLimits(ctx: Ctx) {
  const settings = await getSettings(ctx.deps);
  const user = await getAISettings(ctx);
  const u = await usageSummary(ctx);
  const dailyLimit = Math.min(user.dailyCallLimit || Infinity, settings.maxDailyCallsPerUser);
  const costLimit = Math.min(user.monthlyCostLimitUsd || Infinity, settings.maxMonthlyCostPerUserUsd);
  if (u.dailyCalls >= dailyLimit) throw new AIError("limit_exceeded", `일일 AI 호출 한도(${dailyLimit}회)를 초과했습니다. 내일 다시 시도하거나 한도를 조정하세요.`, 429);
  if (u.monthCostUsd >= costLimit) throw new AIError("limit_exceeded", `월 예상 비용 한도($${costLimit})에 도달했습니다. AI 및 API 설정에서 한도를 확인하세요.`, 429);
}

export function extractJson(text: string): unknown {
  let t = text.trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) t = fence[1].trim();
  const start = t.indexOf("{"), end = t.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("JSON 객체를 찾을 수 없습니다");
  return JSON.parse(t.slice(start, end + 1));
}

export async function runAI<N extends SchemaName>(ctx: Ctx, opts: RunOpts<N>): Promise<RunResult<z.output<(typeof S)[N]>>> {
  const { provider, model } = await resolveModel(ctx, opts.roleKey, opts.stage, opts.override);
  const impl = ctx.deps.providers[provider];
  if (!impl) throw new AIError("provider_error", `지원하지 않는 AI 제공업체입니다: ${provider}`, 400);
  const apiKey = await loadKey(ctx, provider);
  await checkLimits(ctx);
  const settings = await getSettings(ctx.deps);
  const price = settings.models.find((m) => m.id === model) ?? { inPrice: 0, outPrice: 0 };
  const schema = S[opts.schema] as ZodTypeAny;
  let messages = [...opts.messages];
  let lastErr = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    let res;
    try {
      res = await impl.complete(apiKey, { model, system: opts.system, messages, attachments: opts.attachments, json: true, maxTokens: opts.maxTokens, schemaName: opts.schema });
    } catch (e: any) {
      await logUsage(ctx, { provider, model, purpose: opts.purpose, teamId: opts.teamId, inputTokens: 0, outputTokens: 0, costUsd: 0, ok: false, error: e?.code ?? "error" });
      throw e;
    }
    const cost = (res.inputTokens * price.inPrice + res.outputTokens * price.outPrice) / 1e6;
    await logUsage(ctx, { provider, model: res.model || model, purpose: opts.purpose, teamId: opts.teamId, inputTokens: res.inputTokens, outputTokens: res.outputTokens, costUsd: cost, ok: true });
    try {
      const parsed = schema.parse(extractJson(res.text));
      return { data: parsed as any, provider, model };
    } catch (e: any) {
      lastErr = String(e?.message ?? e).slice(0, 500);
      messages = [...opts.messages, { role: "assistant", content: res.text.slice(0, 4000) }, { role: "user", content: `이전 응답이 요구된 JSON 형식이 아닙니다(${lastErr}). 지정된 JSON 객체 하나만 다시 출력하라.` }];
    }
  }
  throw new AIError("bad_response", `AI 응답 형식 오류로 결과를 저장하지 않았습니다. 다시 시도하거나 다른 모델을 선택하세요. (${lastErr.slice(0, 120)})`, 502);
}

async function logUsage(ctx: Ctx, l: { provider: ProviderKey; model: string; purpose: string; teamId?: string; inputTokens: number; outputTokens: number; costUsd: number; ok: boolean; error?: string }) {
  await ctx.deps.store.add("usageLogs", { ...l, teamId: l.teamId ?? null, uid: ctx.uid, at: nowIso(ctx.deps) });
}

export function aiErrorToHttp(e: unknown): HttpError | null {
  if (e instanceof AIError) return new HttpError(e.status, e.message, e.code);
  return null;
}
