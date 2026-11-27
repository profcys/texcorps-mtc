import OpenAI from "openai";
import { CompletionRequest, LLMProvider, classifyHttpError } from "./types.js";

export const openaiProvider: LLMProvider = {
  key: "openai",
  async complete(apiKey, req: CompletionRequest) {
    const client = new OpenAI({ apiKey, dangerouslyAllowBrowser: typeof window !== "undefined", maxRetries: 2, timeout: 10 * 60 * 1000 });
    const parts: any[] = [];
    for (const a of req.attachments ?? []) {
      if (a.mimeType.startsWith("image/")) parts.push({ type: "image_url", image_url: { url: `data:${a.mimeType};base64,${a.dataBase64}` } });
      else if (a.mimeType === "application/pdf") parts.push({ type: "file", file: { filename: a.name ?? "document.pdf", file_data: `data:application/pdf;base64,${a.dataBase64}` } });
    }
    const messages: any[] = [{ role: "system", content: req.system }];
    req.messages.forEach((m, i) => {
      if (i === 0 && m.role === "user" && parts.length) messages.push({ role: "user", content: [...parts, { type: "text", text: m.content }] });
      else messages.push({ role: m.role, content: m.content });
    });
    try {
      const r = await client.chat.completions.create({
        model: req.model, messages,
        max_completion_tokens: req.maxTokens ?? 16000,
        ...(req.json ? { response_format: { type: "json_object" as const } } : {}),
      });
      return { text: r.choices[0]?.message?.content ?? "", inputTokens: r.usage?.prompt_tokens ?? 0, outputTokens: r.usage?.completion_tokens ?? 0, model: r.model };
    } catch (e: any) {
      if (e instanceof OpenAI.APIError) throw classifyHttpError("OpenAI", e.status as number | undefined, e.message);
      throw classifyHttpError("OpenAI", undefined, String(e?.message ?? e));
    }
  },
};
