import { BMC_BLOCKS, BMC_BLOCK_KEYS, FIT_TYPES } from "../shared/constants.js";
import { CompletionRequest, LLMProvider } from "./types.js";

/**
 * Deterministic offline provider used ONLY in DEV_MODE and automated tests (never offered in production).
 * Every output is clearly labelled so it cannot be confused with a real model.
 */
const TAG = "[개발용 모의 AI 응답]";

function idsFrom(text: string, marker: string): string[] {
  const m = text.match(new RegExp(`${marker}:\\s*([^\\n]*)`));
  return m ? m[1].split(",").map((s) => s.trim()).filter(Boolean) : [];
}

const responders: Record<string, (req: CompletionRequest) => unknown> = {
  initialAnalysis: (req) => {
    const text = req.messages[0]?.content ?? "";
    const blocks: Record<string, string[]> = {};
    for (const k of BMC_BLOCK_KEYS) {
      const ko = BMC_BLOCKS.find((b) => b.key === k)!.ko.replace(/\s/g, "");
      const label = `(?:${k}|${ko.split("").join("\\s*")})`;
      const m = text.match(new RegExp(`${label}\\s*[:：]\\s*([^\\n<]+)`, "i"));
      blocks[k] = m ? m[1].split(/[;,]/).map((s) => s.trim()).filter(Boolean) : [];
    }
    const missing = BMC_BLOCK_KEYS.filter((k) => !blocks[k].length);
    return {
      summary: `${TAG} 업로드된 BMC의 핵심 내용 요약입니다.`, blocks, missingBlocks: missing,
      customerSegments: blocks.customerSegments, customerProblems: ["확인 필요"], expectedGains: ["확인 필요"], valuePropositions: blocks.valuePropositions,
      productDefinition: "확인 필요", marketClassification: "확인 필요", industryClassification: "확인 필요", alternatives: [],
      logicalConsistency: `${TAG} 고객 세그먼트와 가치제안의 연결 근거가 부족합니다.`,
      hypotheses: [{ block: "customerSegments", statement: `${blocks.customerSegments[0] ?? "목표 고객"}은(는) 해당 문제를 최근에 실제로 경험한다`, critical: true, rationale: "핵심 고객 가설" }],
      additionalInputsNeeded: missing.map((m) => `${m} 입력 필요`),
      aiSuggestions: missing.slice(0, 2).map((b) => ({ block: b, text: `${TAG} ${b} 항목 초안`, rationale: "원본에 없음 — AI 제안" })),
    };
  },
  expertReview: () => ({
    reviewResult: `${TAG} 전문가 관점의 사전검토 결과입니다.`, strengths: ["기술 차별성 언급"], weaknesses: ["고객 문제 근거 부족"],
    verifiedFacts: [], aiInferences: ["시장 수요는 추정이며 확인 필요"], falsifiability: ["고객이 기존 대안에 만족할 가능성"],
    missingInformation: ["실제 고객 인터뷰 기록"], improvementSuggestions: ["역할별 문제 인터뷰 수행"], additionalQuestions: ["최근 문제를 경험한 상황은?"],
    followupExperiments: ["문제 인터뷰 5건"], decisionSuggestion: "후속 검증 필요", references: ["lecture:p6"], focusFindings: [],
  }),
  blockReviews: () => ({
    blocks: BMC_BLOCK_KEYS.map((b) => ({ block: b, current: "-", coreHypothesis: `${b} 가설`, logicalValidity: "확인 필요", marketFit: "확인 필요", risks: ["근거 부족"], falsifiability: "반증 가능", currentEvidence: "없음", missing: ["실제 증거"], improvements: ["구체화"], aiSuggestion: `${TAG}`, validationMethods: ["인터뷰"] })),
  }),
  fits: () => ({
    fits: FIT_TYPES.map((f, i) => ({
      fit: f.key, notAssessable: f.key === "GSF",
      items: f.stage1Items.map((name, j) => ({ name, score: f.key === "GSF" ? null : 50 + ((i * 7 + j * 3) % 30), rationale: TAG })),
      basis: `${TAG} 입력된 BMC 정보 기반`, criteria: "교육용 진단기준", supportingInfo: ["BMC 서술"], opposingInfo: ["실제 증거 없음"],
      aiInference: ["추정"], missingInfo: f.key === "GSF" ? ["기대성과 지표 정보 없음"] : [], suggestions: ["고객 인터뷰"],
    })),
  }),
  mentor: () => ({
    strengths: ["기술 역량"], weaknesses: ["고객 증거 부족"], uncertainties: ["지불 의사"], priorities: ["CPF 검증"], bmcAreasToRevise: ["customerSegments"],
    interviewTargets: ["실제 사용자", "예산 소유자"], experiments: ["문제 인터뷰"], actionPlan: ["2주 내 인터뷰 5건"],
    decision: { suggestion: "persevere", rationale: `${TAG} 핵심 가설 반증 근거 없음`, limitations: "실제 고객 증거가 없어 AI 사전검토에 한정됨" },
    riskHypotheses: [{ statement: "고객이 문제를 중요하게 여긴다", block: "customerSegments", impact: 5, uncertainty: 4, reason: "증거 없음" }],
    stage2Recommendations: ["CPF 문제 인터뷰", "IUP Snippet 시연"], references: ["lecture:p6"],
  }),
  mvpReview: () => ({ purposeFit: TAG, learningPotential: "중간", hypothesisLink: "가설 1개와 연결 필요", risks: ["전체 기능 시연"], improvements: ["가설 장면만 3분"], suggestedSnippet: "클릭형 데모", suggestedMTC: "가격 인터뷰", verdict: "개선 후 사용" }),
  bmcSuggestions: () => ({ suggestions: [{ block: "customerSegments", action: "add", text: `${TAG} 1차 고객을 역할 단위로 구체화`, rationale: "고객군 구체성 부족" }] }),
  personas: () => ({ personas: [{ name: "가상 고객 A", segment: "1차 고객", role: "실제 사용자", context: TAG, problems: ["시간 소요"], currentAlternatives: ["수작업"], goals: ["시간 절감"], objections: ["보안"], scenarioType: "부정" }] }),
  mockReply: (req) => ({ reply: `[모의] ${TAG} 지난달에 비슷한 일이 있었는데, 그때는 엑셀로 정리했어요. (질문: ${req.messages.at(-1)?.content.slice(0, 40)})` }),
  mockFeedback: () => ({ feedback: `[모의] ${TAG}`, pastBehaviorStatements: ["엑셀로 정리했다"], leadingQuestions: [], improvements: ["최근 사례를 더 구체적으로"] }),
  p1: () => ({ hypotheses: [{ customer: "QC 담당자", situation: "월간 클레임 회의 준비", problem: "원인 추적에 이틀 소요", alternative: "수작업 엑셀", scene: "결과 보고서 샘플", behavior: "비식별 이미지 추가 제공", statement: "[AI 가설] QC 담당자는 월간 클레임 회의 준비에서 원인 추적 문제를 수작업 엑셀로 해결하며, 결과 보고서 샘플을 보면 비식별 이미지를 추가 제공할 것이다", falsification: "5명 중 3명 이상이 최근 6개월 내 해당 문제를 경험하지 않음", currentEvidence: "증거 없음" }] }),
  p2: (req) => {
    const qs = (req.messages[0]?.content.match(/^Q\d+: (.+)$/gm) ?? []).map((l) => l.replace(/^Q\d+: /, ""));
    return { checks: qs.map((q) => ({ question: q, issues: /겠|죠|의향/.test(q) ? ["leading"] : [], problem: /겠|죠|의향/.test(q) ? "유도·미래 가정형" : "", direction: /겠|죠|의향/.test(q) ? "최근 실제 경험을 묻도록 수정" : "", ok: !/겠|죠|의향/.test(q) })), summary: TAG, postDemoDrafts: ["방금 보신 시연에서 실제 업무와 맞지 않는 부분이 있습니까?"] };
  },
  p4: (req) => {
    const ids = idsFrom(req.messages[0]?.content ?? "", "EVIDENCE_IDS");
    return { facts: ["기록된 발언"], patterns: ["반복 패턴 확인 필요"], interpretation: [`${TAG} 해석`], quotes: [], observedBehaviors: [], reportedPastBehaviors: [], attachmentsNoted: [], supportingEvidenceIds: ids.slice(0, 1), contradictingEvidenceIds: [], missingInformation: ["의사결정자 인터뷰"], evidenceLevelSuggestions: ids.map((id) => ({ evidenceId: id, level: "E1", reason: "임시 제안" })) };
  },
  p5: (req) => {
    const ids = idsFrom(req.messages[0]?.content ?? "", "EVIDENCE_IDS");
    return { decisionSuggestion: ids.length ? "revise" : "insufficient", decisionRationale: TAG, supportingEvidenceIds: ids.slice(0, 1), contradictingEvidenceIds: [], missingInformation: ["E2 이상 증거"], hypothesesToRevise: [], bmcChanges: [], nextExperiment: "결정자 미팅 요청", psf: {}, successCriteriaMet: "unknown", falsificationCriteriaMet: "unknown" };
  },
  fit2Prereview: () => ({ review: `${TAG} AI 사전검토`, risks: ["증거 부족"], questions: ["최근 경험?"], experiments: ["인터뷰"] }),
  narrative: () => ({ executiveSummary: `${TAG} 요약`, conclusion: `${TAG} 결론`, keyLearnings: [] }),
};

export const mockProvider: LLMProvider = {
  key: "mock",
  async complete(_apiKey, req) {
    const fn = responders[req.schemaName ?? ""];
    const out = fn ? fn(req) : { reply: TAG };
    const text = JSON.stringify(out);
    return { text, inputTokens: Math.ceil(JSON.stringify(req.messages).length / 4), outputTokens: Math.ceil(text.length / 4), model: req.model };
  },
};
