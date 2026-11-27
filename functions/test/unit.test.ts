import { describe, expect, it } from "vitest";
import { computeFitScores, weightedTotal, readinessFor } from "../src/domain/stage1.js";
import { claimWarnings } from "../src/domain/reports.js";
import { validateUpload } from "../src/files/extract.js";
import { maskKey } from "../src/secrets/types.js";
import { reportFileName, DEFAULT_FIT_WEIGHTS } from "../src/shared/constants.js";

describe("점수 계산", () => {
  const fit = (k: any, s: number | null) => computeFitScores({ fit: k, notAssessable: s == null, items: [{ name: "a", score: s }] });
  it("가중 평균 (각 25%)", () => {
    const t = weightedTotal({ CPF: fit("CPF", 80), PSF: fit("PSF", 60), CGF: fit("CGF", 40), GSF: fit("GSF", 20) } as any, DEFAULT_FIT_WEIGHTS);
    expect(t.total).toBe(50);
  });
  it("평가불가 Fit이 있으면 종합점수 null + 부분점수 표시", () => {
    const t = weightedTotal({ CPF: fit("CPF", 80), PSF: fit("PSF", null), CGF: fit("CGF", 40), GSF: fit("GSF", 60) } as any, DEFAULT_FIT_WEIGHTS);
    expect(t.total).toBeNull();
    expect(t.partial).toBe(60);
  });
});

describe("준비도 Level", () => {
  it("AI 검토만 있으면 Level 1, 실제 인터뷰가 있으면 Level 3", () => {
    const h: any = { id: "h1", statement: "s" };
    expect(readinessFor(h, { aiReviewed: true, evidence: [], interviewsLinked: 0 }).level).toBe(1);
    expect(readinessFor(h, { aiReviewed: true, evidence: [], interviewsLinked: 1 }).level).toBe(3);
  });
});

describe("기타 규칙", () => {
  it("API 키 마스킹", () => { const m = maskKey("sk-abcdefghijklmnop1234"); expect(m).not.toContain("abcdefghijklmnop"); expect(m.endsWith("1234")).toBe(true); });
  it("보고서 파일명", () => { expect(reportFileName("stage1", "알파랩", 2, new Date("2026-11-27T00:00:00Z"))).toBe("TeXCorps_MTC_Stage1_알파랩_v2_20261127.pdf"); });
  it("증거 없는 단정 표현 경고", () => { expect(claimWarnings("시장성이 검증되었다", { realEvidence: 0, finalProceed: false, maxLevel: -1 }).length).toBeGreaterThan(0); });
  it("확장자 위조 파일 거부", () => { expect(() => validateUpload("a.pdf", Buffer.from("not a pdf"))).toThrow(); });
});

import { decodeNested, encodeNested } from "../src/store/types.js";
describe("Firestore nested arrays", () => {
  const hasNested = (v: any): boolean => Array.isArray(v) ? v.some((x) => Array.isArray(x) || hasNested(x)) : v && typeof v === "object" ? Object.values(v).some(hasNested) : false;
  it("encodes arrays inside arrays and restores them", () => {
    const doc = { sections: [{ rows: [["a", 1], ["b", [2, 3]]] }], tags: ["x"] };
    const enc = encodeNested(doc);
    expect(hasNested(enc)).toBe(false);
    expect(decodeNested(enc)).toEqual(doc);
  });
});

describe("gemini model retirement", () => {
  it("parses the replacement model from Google's 404 message", async () => {
    const { retiredReplacement } = await import("../src/ai/gemini.js");
    const msg = '{"error":{"code":404,"message":"This model models/gemini-2.5-flash is no longer available to new users. Please update your code to use models/gemini-3.8-flash for the latest features and improvements."}}';
    expect(retiredReplacement(msg)).toBe("gemini-3.8-flash");
    expect(retiredReplacement("quota exceeded")).toBeNull();
  });
});

describe("groq model fallback", () => {
  it("picks a general chat model and skips speech/guard models", async () => {
    const { pickGroqModel } = await import("../src/ai/openai.js");
    expect(pickGroqModel(["whisper-large-v3", "meta-llama/llama-guard-4-12b", "llama-3.1-8b-instant", "openai/gpt-oss-120b"])).toBe("openai/gpt-oss-120b");
    expect(pickGroqModel(["whisper-large-v3", "llama-3.1-8b-instant"])).toBe("llama-3.1-8b-instant");
    expect(pickGroqModel([])).toBeNull();
  });
});
