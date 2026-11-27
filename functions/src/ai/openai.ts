import OpenAI from "openai";
import { CompletionRequest, LLMProvider, classifyHttpError } from "./types.js";

/** OpenAI-compatible chat completions; Groq Cloud uses the same API at its own base URL. */
function compatProvider(key: "openai" | "groq", label: string, baseURL?: string): LLMProvider {
  return {
  key,
  async complete(apiKey, req: CompletionRequest) {
    const client = new OpenAI({ apiKey, baseURL, dangerouslyAllowBrowser: typeof window !== "undefined", maxRetries: 2, timeout: 10 * 60 * 1000 });
    const parts: any[] = [];
    for (const a of key === "groq" ? [] : req.attachments ?? []) { // Groq text models: rely on the extracted text already in the prompt
      if (a.mimeType.startsWith("image/")) parts.push({ type: "image_url", image_url: { url: `data:${a.mimeType};base64,${a.dataBase64}` } });
      else if (a.mimeType === "application/pdf") parts.push({ type: "file", file: { filename: a.name ?? "document.pdf", file_data: `data:application/pdf;base64,${a.dataBase64}` } });
    }
    const messages: any[] = [{ role: "system", content: req.system }];
    req.messages.forEach((m, i) => {
      if (i === 0 && m.role === "user" && parts.length) messages.push({ role: "user", content: [...parts, { type: "text", text: m.content }] });
      else messages.push({ role: m.role, content: m.content });
    });
    const call = async (model: string) => {
      const r = await client.chat.completions.create({
        model, messages,
        max_completion_tokens: req.maxTokens ?? (key === "groq" ? 8000 : 16000),
        ...(req.json ? { response_format: { type: "json_object" as const } } : {}),
      });
      return { text: r.choices[0]?.message?.content ?? "", inputTokens: r.usage?.prompt_tokens ?? 0, outputTokens: r.usage?.completion_tokens ?? 0, model: r.model };
    };
    try {
      try {
        return await call(req.model);
      } catch (e: any) {
        // Groq rotates its model list often: if the model is gone, retry once with a live model from GET /models.
        if (key !== "groq" || !(e instanceof OpenAI.APIError) || (e.status !== 404 && !/model/i.test(e.message))) throw e;
        const live = (await client.models.list()).data.map((m: any) => m.id as string);
        const next = pickGroqModel(live);
        if (!next || next === req.model) throw e;
        return await call(next);
      }
    } catch (e: any) {
      if (e instanceof OpenAI.APIError) throw classifyHttpError(label, e.status as number | undefined, e.message);
      throw classifyHttpError(label, undefined, String(e?.message ?? e));
    }
  },
  };
}

/** Prefers large general chat models; skips speech, guard and embedding models. */
export function pickGroqModel(ids: string[]): string | null {
  const chat = ids.filter((id) => !/whisper|tts|guard|embed|distil|playai|orpheus|prompt-guard/i.test(id));
  const prefs = [/gpt-oss-120b/, /70b-versatile/, /kimi|qwen.*(32|235)b/i, /llama-4/, /gpt-oss/, /versatile/];
  for (const p of prefs) { const hit = chat.find((id) => p.test(id)); if (hit) return hit; }
  return chat[0] ?? null;
}

export const openaiProvider = compatProvider("openai", "OpenAI");
export const groqProvider = compatProvider("groq", "Groq", "https://api.groq.com/openai/v1");
