import { GoogleGenAI } from "@google/genai";
import { CompletionRequest, LLMProvider, classifyHttpError } from "./types.js";

export const geminiProvider: LLMProvider = {
  key: "gemini",
  async complete(apiKey, req: CompletionRequest) {
    const ai = new GoogleGenAI({ apiKey });
    const contents = req.messages.map((m, i) => {
      const parts: any[] = [];
      if (i === 0) for (const a of req.attachments ?? []) parts.push({ inlineData: { mimeType: a.mimeType, data: a.dataBase64 } });
      parts.push({ text: m.content });
      return { role: m.role === "assistant" ? "model" : "user", parts };
    });
    const call = async (model: string) => {
      const r = await ai.models.generateContent({
        model, contents,
        config: { systemInstruction: req.system, maxOutputTokens: req.maxTokens ?? 16000, ...(req.json ? { responseMimeType: "application/json" } : {}) },
      });
      return { text: r.text ?? "", inputTokens: r.usageMetadata?.promptTokenCount ?? 0, outputTokens: r.usageMetadata?.candidatesTokenCount ?? 0, model };
    };
    try {
      try {
        return await call(req.model);
      } catch (e: any) {
        // Google retires models ("no longer available ... use models/X"): retry once with the model it names.
        const next = retiredReplacement(String(e?.message ?? e));
        if (next && next !== req.model) return await call(next);
        throw e;
      }
    } catch (e: any) {
      const status = typeof e?.status === "number" ? e.status : typeof e?.code === "number" ? e.code : undefined;
      throw classifyHttpError("Gemini", status, String(e?.message ?? e));
    }
  },
};

/** Parses Google's "model is no longer available ... use models/<id>" message; returns <id> or null. */
export function retiredReplacement(message: string): string | null {
  if (!/no longer available|not found|is not supported/i.test(message)) return null;
  const m = message.match(/use (?:models\/)?(gemini-[a-z0-9.\-]+)/i);
  return m ? m[1] : null;
}
