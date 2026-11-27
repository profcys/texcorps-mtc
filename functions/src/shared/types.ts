import type {
  BMCBlockKey, BusinessType, EvidenceLevel, ExpertRole, FitType, GlobalRole, HypothesisStatus, ProviderKey,
  PSFKey, ReportType, Stage1Decision, Stage2Decision, StageMode, StageStatus, TeamRole,
} from "./constants.js";

export interface Meta { id: string; createdAt: string; updatedAt?: string; createdBy?: string; updatedBy?: string }

export interface UserProfile extends Meta {
  uid: string; email: string; displayName: string; photoURL?: string;
  roles: GlobalRole[]; locale: "ko" | "en"; organizationId?: string; disabled?: boolean;
}

export interface TeamMember { uid: string; email: string; displayName?: string; role: TeamRole; responsibility?: string }

export interface Team extends Meta {
  name: string; programId?: string; programName?: string; cohortId?: string; cohortName?: string;
  organization?: string; lab?: string; itemName?: string; coreTech?: string; techSummary?: string; techDiff?: string;
  trl?: string; ip?: string; targetMarket?: string; targetIndustry?: string; targetCountry?: string;
  customerSegments?: string; businessType?: BusinessType; mvpStatus?: string; priorValidation?: string;
  confidentialNotes?: string; // never sent to external AI
  members: TeamMember[]; memberUids: string[]; instructorUids: string[];
  stageMode?: StageMode | null;
  stage1Status: StageStatus; stage2Status: StageStatus; integratedStatus: StageStatus;
  submissionStatus: "not_submitted" | "submitted";
  marketValidationStatus: string;
  currentBmcVersionId?: string;
  approvedBmcVersionId?: string;
}

export interface BMCItem {
  id: string; text: string;
  origin: "upload" | "user" | "ai_accepted" | "ai_modified";
  hypothesisIds?: string[]; evidenceIds?: string[]; validationIds?: string[]; note?: string;
}
export type BMCBlocks = Record<BMCBlockKey, BMCItem[]>;

export interface BMCVersion extends Meta {
  versionNo: number; label: string; blocks: BMCBlocks;
  milestone?: "initial" | "stage1" | "stage2" | "final" | null;
  reason?: string; stage?: "upload" | "manual" | "stage1" | "stage2" | "final";
  parentVersionId?: string | null; approved?: boolean;
}

export interface BMCDraft { blocks: BMCBlocks; baseVersionId?: string; updatedAt: string; dirty: boolean }

export interface InitialAnalysis {
  summary: string; blocks: Partial<Record<BMCBlockKey, string[]>>; missingBlocks: BMCBlockKey[];
  customerSegments: string[]; customerProblems: string[]; expectedGains: string[]; valuePropositions: string[];
  productDefinition: string; marketClassification: string; industryClassification: string; alternatives: string[];
  logicalConsistency: string; hypotheses: { block: BMCBlockKey; statement: string; critical: boolean; rationale?: string }[];
  additionalInputsNeeded: string[]; aiSuggestions: { block: BMCBlockKey; text: string; rationale: string }[];
}

export interface Hypothesis extends Meta {
  block?: BMCBlockKey | null; statement: string; isCritical: boolean;
  impact?: number; uncertainty?: number; // 1~5 for risk heatmap
  status: HypothesisStatus; origin: "user" | "ai_suggestion" | "upload_analysis" | "stage1_import";
  bmcVersionId?: string; stage?: 1 | 2 | "common";
  successCriteria?: string; falsificationCondition?: string; counterHypotheses?: string[];
  linkedItemIds?: string[]; fit?: FitType | null; customerRole?: string; revisionOf?: string | null;
}

export interface FitItemScore { name: string; score: number | null; rationale?: string }
export interface Stage1Fit {
  fit: FitType; score: number | null; notAssessable: boolean; items: FitItemScore[];
  basis: string; criteria: string; supportingInfo: string[]; opposingInfo: string[]; aiInference: string[];
  missingInfo: string[]; suggestions: string[];
}
export interface ExpertReview {
  role: ExpertRole; provider: ProviderKey; model: string; promptVersion: string;
  hypothesis?: string; reviewResult: string; strengths: string[]; weaknesses: string[]; verifiedFacts: string[];
  aiInferences: string[]; falsifiability: string[]; missingInformation: string[]; improvementSuggestions: string[];
  additionalQuestions: string[]; followupExperiments: string[]; decisionSuggestion?: string; references: string[];
  extra?: Record<string, unknown>; createdAt: string; label: "AI 사전검토";
}
export interface BlockReview {
  block: BMCBlockKey; current: string; coreHypothesis: string; logicalValidity: string; marketFit: string; risks: string[];
  falsifiability: string; currentEvidence: string; missing: string[]; improvements: string[]; aiSuggestion: string; validationMethods: string[];
}

export interface Stage1Run extends Meta {
  bmcVersionId: string; bmcLabel: string; status: "running" | "completed" | "failed";
  roleModels: Partial<Record<ExpertRole | "fits" | "blocks", { provider: ProviderKey; model: string }>>;
  experts: Partial<Record<ExpertRole, ExpertReview>>;
  blockReviews?: BlockReview[];
  fits?: Partial<Record<FitType, Stage1Fit>>;
  weights?: Record<FitType, number>; weightedScore?: number | null; rubricVersion?: string;
  decision?: { suggestion: Stage1Decision; rationale: string; limitations: string };
  riskHypotheses?: { statement: string; block?: BMCBlockKey; impact: number; uncertainty: number; reason: string }[];
  improvementPlan?: string[]; stage2Recommendations?: string[];
  multiCompare?: { role: ExpertRole; runs: { provider: ProviderKey; model: string; summary: string }[]; common: string[]; differences: string[] }[];
  needsRevalidation?: boolean; confirmed?: boolean; errors?: string[];
}

export interface Experiment extends Meta {
  code: string; kind: "MTC" | "IUP_SNIPPET"; bmcVersionId?: string; validationType?: string;
  hypothesisId?: string; hypothesisText?: string; isCritical?: boolean; targetCustomer?: string; customerRole?: string;
  situation?: string; alternative?: string; purpose?: string; method?: string; subjects?: string; stimulus?: string;
  expectedBehavior?: string; successCriteria?: string; falsificationCriteria?: string; currentEvidence?: string;
  runDate?: string; actualResult?: string; evidenceIds?: string[]; learning?: string; result?: string; nextPlan?: string;
  // snippet-specific
  snippetType?: string; demoMinutes?: number; demoPurpose?: string; disclosure?: string; observationTargets?: string;
  mtcTarget?: string;
  criteriaLocked: boolean; criteriaHistory: { at: string; by: string; reason: string; before: { successCriteria?: string; falsificationCriteria?: string } }[];
  status: "design" | "running" | "done";
}

export interface FollowUp { type: string; state: "requested" | "promised" | "scheduled" | "done"; date?: string; note?: string }
export interface RealInterview extends Meta {
  isMock: false; date: string; role: string; orgType?: string; segment?: string; interviewer?: string;
  hypothesisIds?: string[]; experimentId?: string; consent: boolean; consentNote?: string;
  quotes: string[]; observedBehaviors: string[]; pastBehaviors: string[];
  observations: Partial<Record<string, string>>; problemMinutes?: number; demoMinutes?: number; demoShown: boolean;
  source?: string; attachments?: { name: string; path: string }[]; followups: FollowUp[]; notes?: string;
}
export interface AIInterview extends Meta {
  isMock: true; stage: 1 | 2; personaId?: string; persona: Record<string, unknown>; scenario?: string; phase: "problem" | "solution";
  provider: ProviderKey; model: string; messages: { role: "student" | "persona"; text: string; at: string }[]; feedback?: string;
  label: "[모의] 실제 고객 증거 아님";
}

export interface Evidence extends Meta {
  code: string; hypothesisId?: string; experimentId?: string; interviewId?: string; stage: 1 | 2;
  type: string; customerRole?: string; source: string; occurredAt?: string;
  quote?: string; observedBehavior?: string; pastBehavior?: string; attachments?: { name: string; path: string }[];
  consent: boolean; direction: "support" | "refute" | "neutral";
  level: EvidenceLevel; levelProvisional?: boolean; aiLevelSuggestion?: EvidenceLevel | null;
  strength?: "normal" | "strong"; // stage-1 readiness only
  aiInterpretation?: string; studentInterpretation?: string; instructorComment?: string;
  isReal: true;
}

export interface PSFCriterion { status: "met" | "not_met" | "unclear"; supportIds: string[]; refuteIds: string[]; note?: string }
export interface Stage2DecisionRecord extends Meta {
  hypothesisId?: string; experimentId?: string; psf: Record<PSFKey, PSFCriterion>;
  decision: Stage2Decision | null; rationale: string; supportIds: string[]; refuteIds: string[];
  successCriteriaMet: "yes" | "no" | "partial" | "unknown"; falsificationMet: "yes" | "no" | "unknown";
  unresolved: string[]; nextExperiment: string; revisedHypotheses?: string; bmcChanges?: string;
  aiSuggestion?: { decision: Stage2Decision; rationale: string; provider: string; model: string; at: string; raw?: unknown } | null;
  studentApproval: { approved: boolean; by?: string; at?: string };
  instructorReview: { status: "pending" | "approved" | "rejected" | "revision"; by?: string; at?: string; comment?: string };
  status: "draft" | "student_confirmed" | "final";
  warnings?: string[];
}

export interface Stage2Fit extends Meta {
  fit: FitType; hypothesisIds: string[]; aiPreReview?: string; reviews: Record<string, string>;
  supportIds: string[]; refuteIds: string[]; status: string; missing: string; nextExperiment: string; judgement: string;
}

export interface Stakeholder extends Meta {
  segment?: string; market: "B2C" | "B2B" | "B2G"; role: string; title?: string; problemExperience?: string; expectedValue?: string;
  purchaseInfluence?: number; budgetAuthority?: boolean; approvalAuthority?: boolean; vetoAuthority?: boolean; priority?: number; note?: string;
}

export interface ReportSection { id: string; title: string; kind: string; data?: unknown; text?: string; userText?: string; notPerformed?: boolean }
export interface Report extends Meta {
  type: ReportType; version: number; title: string; titleEn: string; status: string;
  options?: Record<string, unknown>;
  snapshot: Record<string, unknown>; sections: ReportSection[]; warnings: string[];
  fileName: string; docsUrl?: string; pdfDriveId?: string; pdfDriveUrl?: string;
  reviewComment?: string; reviewedBy?: string; aiNarrative?: Record<string, string>;
}

export interface AuditLog { id: string; at: string; actorUid: string; actorEmail?: string; action: string; target: string; teamId?: string; reason?: string; before?: unknown; after?: unknown; ip?: string }
export interface UsageLog { id: string; at: string; uid: string; teamId?: string; provider: ProviderKey; model: string; purpose: string; inputTokens: number; outputTokens: number; costUsd: number; ok: boolean; error?: string }

export interface AISettings {
  defaultProvider?: ProviderKey; defaultModel?: string;
  stageModels?: Partial<Record<"stage1" | "stage2", { provider: ProviderKey; model: string }>>;
  roleModels?: Partial<Record<string, { provider: ProviderKey; model: string }>>;
  dailyCallLimit?: number; monthlyCostLimitUsd?: number;
}
export interface KeyMeta { provider: ProviderKey; masked: string; secretRef: string; updatedAt: string; lastTest?: { ok: boolean; at: string; message?: string } }
