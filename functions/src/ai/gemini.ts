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
    try {
      const r = await ai.models.generateContent({
        model: req.model, contents,
        config: { systemInstruction: req.system, maxOutputTokens: req.maxTokens ?? 16000, ...(req.json ? { responseMimeType: "application/json" } : {}) },
      });
      return { text: r.text ?? "", inputTokens: r.usageMetadata?.promptTokenCount ?? 0, outputTokens: r.usageMetadata?.candidatesTokenCount ?? 0, model: req.model };
    } catch (e: any) {
      const status = typeof e?.status === "number" ? e.status : typeof e?.code === "number" ? e.code : undefined;
      throw classifyHttpError("Gemini", status, String(e?.message ?? e));
    }
  },
};
