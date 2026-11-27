import Anthropic from "@anthropic-ai/sdk";
import { AIError, CompletionRequest, LLMProvider, classifyHttpError } from "./types.js";

/** Models that support the server-side refusal fallback (Claude API). */
const FALLBACK_MODELS = new Set(["claude-opus-5-5", "claude-sonnet-5-5", "claude-opus-5", "claude-fable-5-2", "claude-fable-5-1"]);

export const claudeProvider: LLMProvider = {
  key: "claude",
  async complete(apiKey, req: CompletionRequest) {
    const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: typeof window !== "undefined", maxRetries: 2, timeout: 10 * 60 * 1000 });
    const content: Anthropic.ContentBlockParam[] = [];
    for (const a of req.attachments ?? []) {
      if (a.mimeType === "application/pdf") content.push({ type: "document", source: { type: "base64", media_type: "application/pdf", data: a.dataBase64 } });
      else if (a.mimeType.startsWith("image/")) content.push({ type: "image", source: { type: "base64", media_type: a.mimeType as "image/png", data: a.dataBase64 } });
    }
    const messages: Anthropic.MessageParam[] = req.messages.map((m, i) =>
      i === 0 && m.role === "user" && content.length ? { role: "user", content: [...content, { type: "text", text: m.content }] } : { role: m.role, content: m.content },
    );
    try {
      const params: any = {
        model: req.model,
        max_tokens: req.maxTokens ?? 16000,
        system: req.system,
        messages,
        output_config: { effort: "medium" },
      };
      let msg: any;
      if (FALLBACK_MODELS.has(req.model)) {
        // opt into server-side refusal fallbacks (routes by refusal category)
        msg = await client.beta.messages.stream({ ...params, betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" }).finalMessage();
      } else {
        msg = await client.messages.stream(params).finalMessage();
      }
      if (msg.stop_reason === "refusal") throw new AIError("refusal", "Claude가 이 요청에 대한 응답을 거절했습니다. 입력 내용을 확인하거나 다른 모델을 선택하세요.", 422);
      const text = msg.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
      return { text, inputTokens: msg.usage?.input_tokens ?? 0, outputTokens: msg.usage?.output_tokens ?? 0, model: msg.model ?? req.model };
    } catch (e: any) {
      if (e instanceof AIError) throw e;
      if (e instanceof Anthropic.APIError) throw classifyHttpError("Claude", e.status as number | undefined, e.message);
      throw classifyHttpError("Claude", undefined, String(e?.message ?? e));
    }
  },
};
