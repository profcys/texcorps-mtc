import type { ProviderKey } from "../shared/constants.js";

export interface Attachment { mimeType: string; dataBase64: string; name?: string }
export interface ChatMessage { role: "user" | "assistant"; content: string }
export interface CompletionRequest {
  model: string; system: string; messages: ChatMessage[];
  attachments?: Attachment[]; json?: boolean; maxTokens?: number;
  /** schema name, used only by the mock provider */
  schemaName?: string;
}
export interface CompletionResult { text: string; inputTokens: number; outputTokens: number; model: string }

export interface LLMProvider {
  key: ProviderKey;
  complete(apiKey: string, req: CompletionRequest): Promise<CompletionResult>;
}

export class AIError extends Error {
  constructor(public code: "invalid_key" | "rate_limited" | "quota" | "bad_response" | "refusal" | "provider_error" | "no_key" | "limit_exceeded" | "policy_blocked" | "invalid_reference", message: string, public status = 502) {
    super(message);
  }
}

export function classifyHttpError(provider: string, status: number | undefined, message: string): AIError {
  if (status === 401 || status === 403) return new AIError("invalid_key", `${provider} API Key가 올바르지 않거나 권한이 없습니다. AI 및 API 설정에서 키를 확인하세요.`, 400);
  if (status === 429) return new AIError("rate_limited", `${provider} API 호출 한도를 초과했습니다. 잠시 후 다시 시도하거나 요금제/한도를 확인하세요.`, 429);
  if (status === 400 || status === 404) return new AIError("provider_error", `${provider} 요청 오류: ${message.slice(0, 300)} (모델명을 확인하세요)`, 400);
  return new AIError("provider_error", `${provider} 응답 오류(${status ?? "network"}): ${message.slice(0, 300)}`, 502);
}
