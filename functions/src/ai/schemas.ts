import { z } from "zod";
import { BMC_BLOCK_KEYS } from "../shared/constants.js";

/** Lenient helpers: LLMs sometimes return objects where strings are expected. */
const str = z.any().transform((v) => (v == null ? "" : typeof v === "string" ? v : JSON.stringify(v)));
const strList = z.any().transform((v): string[] => {
  if (v == null) return [];
  const arr = Array.isArray(v) ? v : [v];
  return arr.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).filter((s) => s.length > 0);
});
const block = z.any().transform((v) => (BMC_BLOCK_KEYS.includes(v) ? v : null));
const score = z.any().transform((v): number | null => {
  if (v === null || v === undefined || v === "" || v === "N/A" || v === "평가불가") return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : null;
});
const lvl15 = z.any().transform((v) => { const n = Number(v); return Number.isFinite(n) ? Math.max(1, Math.min(5, Math.round(n))) : 3; });

export const S = {
  initialAnalysis: z.object({
    summary: str,
    blocks: z.record(z.string(), strList).default({}),
    missingBlocks: strList,
    customerSegments: strList, customerProblems: strList, expectedGains: strList, valuePropositions: strList,
    productDefinition: str, marketClassification: str, industryClassification: str, alternatives: strList,
    logicalConsistency: str,
    hypotheses: z.array(z.object({ block, statement: str, critical: z.any().transform(Boolean), rationale: str.optional() })).default([]),
    additionalInputsNeeded: strList,
    aiSuggestions: z.array(z.object({ block, text: str, rationale: str })).default([]),
  }),

  expertReview: z.object({
    hypothesis: str.optional(),
    reviewResult: str,
    strengths: strList, weaknesses: strList, verifiedFacts: strList, aiInferences: strList,
    falsifiability: strList, missingInformation: strList, relatedEvidence: strList.optional(),
    improvementSuggestions: strList, additionalQuestions: strList, followupExperiments: strList,
    decisionSuggestion: str.optional(), references: strList,
    focusFindings: z.array(z.object({ topic: str, finding: str })).default([]),
  }),

  blockReviews: z.object({
    blocks: z.array(z.object({
      block, current: str, coreHypothesis: str, logicalValidity: str, marketFit: str, risks: strList, falsifiability: str,
      currentEvidence: str, missing: strList, improvements: strList, aiSuggestion: str, validationMethods: strList,
    })).default([]),
  }),

  fits: z.object({
    fits: z.array(z.object({
      fit: z.enum(["CPF", "CGF", "PSF", "GSF"]),
      notAssessable: z.any().transform(Boolean).default(false),
      items: z.array(z.object({ name: str, score, rationale: str.optional() })).default([]),
      basis: str, criteria: str, supportingInfo: strList, opposingInfo: strList, aiInference: strList, missingInfo: strList, suggestions: strList,
    })).default([]),
  }),

  mentor: z.object({
    strengths: strList, weaknesses: strList, uncertainties: strList, priorities: strList, bmcAreasToRevise: strList,
    interviewTargets: strList, experiments: strList, actionPlan: strList,
    decision: z.object({ suggestion: z.enum(["pivot", "persevere", "hold"]).catch("hold"), rationale: str, limitations: str }),
    riskHypotheses: z.array(z.object({ statement: str, block: block.optional(), impact: lvl15, uncertainty: lvl15, reason: str })).default([]),
    stage2Recommendations: strList,
    references: strList,
  }),

  mvpReview: z.object({
    purposeFit: str, learningPotential: str, hypothesisLink: str, risks: strList, improvements: strList,
    suggestedSnippet: str, suggestedMTC: str, verdict: str,
  }),

  bmcSuggestions: z.object({
    suggestions: z.array(z.object({
      block, action: z.enum(["add", "modify", "delete"]).catch("add"), itemId: str.optional(), text: str, rationale: str, linkedHypothesis: str.optional(),
    })).default([]),
  }),

  personas: z.object({
    personas: z.array(z.object({
      name: str, segment: str, role: str, context: str, problems: strList, currentAlternatives: strList, goals: strList,
      objections: strList, scenarioType: str.optional(),
    })).default([]),
  }),

  mockReply: z.object({ reply: str }),
  mockFeedback: z.object({ feedback: str, pastBehaviorStatements: strList, leadingQuestions: strList, improvements: strList }),

  p1: z.object({
    hypotheses: z.array(z.object({
      customer: str, situation: str, problem: str, alternative: str, scene: str, behavior: str,
      statement: str, falsification: str, currentEvidence: str, reason: str.optional(),
    })).default([]),
  }),

  p2: z.object({
    checks: z.array(z.object({ question: str, issues: strList, problem: str, direction: str, ok: z.any().transform(Boolean).optional() })).default([]),
    summary: str,
    postDemoDrafts: strList.optional(),
  }),

  p4: z.object({
    facts: strList, patterns: strList, interpretation: strList,
    quotes: z.array(z.object({ interviewId: str, text: str })).default([]),
    observedBehaviors: strList, reportedPastBehaviors: strList, attachmentsNoted: strList,
    supportingEvidenceIds: strList, contradictingEvidenceIds: strList, missingInformation: strList,
    evidenceLevelSuggestions: z.array(z.object({ evidenceId: str, level: str, reason: str })).default([]),
  }),

  p5: z.object({
    decisionSuggestion: z.enum(["proceed", "revise", "pivot", "insufficient"]).catch("insufficient"),
    decisionRationale: str, supportingEvidenceIds: strList, contradictingEvidenceIds: strList, missingInformation: strList,
    hypothesesToRevise: strList, bmcChanges: strList, nextExperiment: str,
    psf: z.record(z.string(), z.object({ status: z.enum(["met", "not_met", "unclear"]).catch("unclear"), note: str })).default({}),
    successCriteriaMet: z.enum(["yes", "no", "partial", "unknown"]).catch("unknown"),
    falsificationCriteriaMet: z.enum(["yes", "no", "unknown"]).catch("unknown"),
  }),

  fit2Prereview: z.object({ review: str, risks: strList, questions: strList, experiments: strList }),

  narrative: z.object({ executiveSummary: str, conclusion: str, keyLearnings: strList.optional() }),
};
export type SchemaName = keyof typeof S;
