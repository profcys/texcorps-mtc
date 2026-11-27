/**
 * Shared domain constants for the TeX-Corps AI MTC Validation Platform V3.0.
 * Imported by both the Cloud Functions backend and the React frontend (via the @shared alias).
 *
 * Source tags:
 *  - "lecture:pN"  → 2026 실험실창업탐색교육 "MVP 활용 PSF 검증 고객인터뷰 실습" PDF, page N
 *  - "spec:chN"    → 개발 지시서 V3.0 chapter N
 *  - "app"         → 본 서비스의 교육용 응용 기준 (공식 기준 아님)
 */

export type Locale = "ko" | "en";
export interface Label { ko: string; en: string }

// ---------------------------------------------------------------- BMC (spec:ch6.2)
export const BMC_BLOCKS = [
  { key: "customerSegments", ko: "고객 세그먼트", en: "Customer Segments" },
  { key: "valuePropositions", ko: "가치제안", en: "Value Propositions" },
  { key: "channels", ko: "채널", en: "Channels" },
  { key: "customerRelationships", ko: "고객관계", en: "Customer Relationships" },
  { key: "revenueStreams", ko: "수익원", en: "Revenue Streams" },
  { key: "keyResources", ko: "핵심자원", en: "Key Resources" },
  { key: "keyActivities", ko: "핵심활동", en: "Key Activities" },
  { key: "keyPartnerships", ko: "핵심파트너", en: "Key Partnerships" },
  { key: "costStructure", ko: "비용구조", en: "Cost Structure" },
] as const;
export type BMCBlockKey = (typeof BMC_BLOCKS)[number]["key"];
export const BMC_BLOCK_KEYS = BMC_BLOCKS.map((b) => b.key) as BMCBlockKey[];

export const BUSINESS_TYPES = [
  { key: "B2C", ko: "B2C", en: "B2C" },
  { key: "B2B", ko: "B2B", en: "B2B" },
  { key: "B2G", ko: "B2G", en: "B2G" },
  { key: "MIXED", ko: "복합형", en: "Mixed" },
] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number]["key"];

// ---------------------------------------------------------------- Roles (spec:ch5)
export const GLOBAL_ROLES = ["admin", "instructor"] as const;
export type GlobalRole = (typeof GLOBAL_ROLES)[number];
export type TeamRole = "lead" | "member";

// ---------------------------------------------------------------- Stage status (spec:ch8.2)
export const STAGE_STATUSES = [
  { key: "not_started", ko: "미시작", en: "Not started" },
  { key: "input", ko: "입력 중", en: "Input" },
  { key: "ai_review", ko: "AI 검토 중", en: "AI review" },
  { key: "student_review", ko: "교육생 검토 중", en: "Student review" },
  { key: "field_validation", ko: "실제 검증 진행 중", en: "Field validation" },
  { key: "writing", ko: "결과 작성 중", en: "Writing results" },
  { key: "report_done", ko: "보고서 생성 완료", en: "Report generated" },
  { key: "mentor_review", ko: "멘토 검토 중", en: "Mentor review" },
  { key: "needs_more", ko: "추가 검증 필요", en: "More validation needed" },
  { key: "submitted", ko: "교육과정 제출 완료", en: "Submitted to program" },
] as const;
export type StageStatus = (typeof STAGE_STATUSES)[number]["key"];

/** Market validation is tracked separately from course submission (spec:ch8.2). */
export const MARKET_VALIDATION_STATUSES = [
  { key: "not_validated", ko: "실제 시장검증 미완료", en: "Not market-validated" },
  { key: "in_progress", ko: "실제 시장검증 진행 중", en: "Market validation in progress" },
  { key: "partially_supported", ko: "일부 가설 실제 증거로 지지", en: "Partially supported by real evidence" },
  { key: "supported", ko: "핵심 가설 실제 증거로 지지", en: "Core hypotheses supported by real evidence" },
] as const;

export const STAGE_MODES = [
  { key: "stage1", ko: "MTC 1단계만 수행", en: "Stage 1 only" },
  { key: "stage2", ko: "MTC 2단계만 수행", en: "Stage 2 only" },
  { key: "both", ko: "MTC 1·2단계 연속 수행", en: "Stage 1 → Stage 2" },
] as const;
export type StageMode = (typeof STAGE_MODES)[number]["key"];

// ---------------------------------------------------------------- AI experts (spec:ch9.4)
export const EXPERT_ROLES = [
  {
    key: "market", ko: "AI 시장 전문가", en: "AI Market Expert",
    focus: ["시장 정의", "시장 세분화", "목표시장 적절성", "시장 수요 가설", "시장 성장 가능성", "경쟁환경", "대체재", "시장 진입장벽", "시장규모 가설", "시장 진입전략"],
  },
  {
    key: "industry", ko: "AI 산업 전문가", en: "AI Industry Expert",
    focus: ["산업 구조", "산업 가치사슬", "산업별 문제", "기술 적용 가능성", "산업 표준", "규제 및 인증", "기술 도입 조건", "기존 시스템과의 연동", "산업 내 이해관계자", "경쟁기술", "기술사업화 위험"],
  },
  {
    key: "customer", ko: "AI 고객 전문가", en: "AI Customer Expert",
    focus: ["고객 문제", "문제 발생 빈도", "문제 심각성", "문제 해결 우선순위", "기존 대안", "고객 기대가치", "사용환경", "고객 수용 가능성", "구매 및 도입 장애"],
  },
  {
    key: "falsification", ko: "AI 반증 전문가", en: "AI Falsification Expert",
    focus: ["고객 문제의 실재성에 대한 의문", "기존 대안의 충분성", "고객군 설정 오류", "문제 중요도 부족 가능성", "기술과 고객 요구의 불일치", "구매 가능성의 불확실성", "솔루션의 추가 가치 부족", "사업모델 실패 가능성"],
  },
  {
    key: "mentor", ko: "AI 종합 창업 멘토", en: "AI Integrated Mentor",
    focus: ["핵심 강점", "핵심 취약점", "주요 불확실성", "검증 우선순위", "수정할 BMC 영역", "추가 인터뷰 대상", "필요한 실험", "단계별 후속 행동계획"],
  },
] as const;
export type ExpertRole = (typeof EXPERT_ROLES)[number]["key"];
export const PANEL_EXPERTS: ExpertRole[] = ["market", "industry", "customer", "falsification"];

// ---------------------------------------------------------------- 4 Fits
export const FIT_TYPES = [
  {
    key: "CPF", ko: "Customer–Problem Fit", en: "Customer–Problem Fit",
    stage1Items: ["고객군 구체성", "고객 문제와의 관련성", "문제 실재 가능성", "문제 발생 빈도", "문제 심각성", "해결 필요성", "기존 대안의 한계", "문제 해결 우선순위", "고객 비용 및 손실"],
    stage2Reviews: ["실제 문제 경험", "최근 문제 발생 상황", "문제 빈도", "문제 심각성", "기존 해결방법", "현재 사용하는 비용 및 자원", "기존 대안의 한계", "실제 문제 해결 행동", "반대 증거"],
    lectureEvidenceRange: "과거 행동 진술, E0~E2 (lecture:p6)",
  },
  {
    key: "CGF", ko: "Customer–Gain Fit", en: "Customer–Gain Fit",
    stage1Items: ["고객 목표", "고객 기대가치", "기대성과의 중요도", "비용 절감", "시간 절약", "생산성 향상", "품질 개선", "위험 감소", "성공 판단기준"],
    stage2Reviews: ["고객이 달성하려는 목표", "역할별 기대성과", "현재 성과의 한계", "고객이 중요하게 생각하는 성과지표", "실제 개선 요구", "기대가치의 우선순위", "기존 투자 및 지출", "가치 관련 반증"],
    lectureEvidenceRange: "첨부자료에 별도 구간 없음 (확인 필요)",
  },
  {
    key: "PSF", ko: "Problem–Solution Fit", en: "Problem–Solution Fit",
    stage1Items: ["문제와 솔루션 연결성", "문제 해결 가능성", "기술적 실현 가능성", "기존 대안 대비 차별성", "사용 편의성", "도입 가능성", "고객 업무환경 적합성", "전환 비용", "기술 도입 장애"],
    stage2Reviews: ["문제 실재성", "중요성", "해결 수용성", "대안 대비 우위", "반증 검토"],
    lectureEvidenceRange: "시간·데이터·시편, E2~E3(E4) (lecture:p6)",
  },
  {
    key: "GSF", ko: "Gain–Solution Fit", en: "Gain–Solution Fit",
    stage1Items: ["기대가치와 솔루션 연결성", "고객 성과 개선 가능성", "가치 창출 가능성", "경제적 효익", "예상 ROI", "고객 만족 가능성", "차별화된 가치", "지불 및 도입 가능성", "가치 측정 가능성"],
    stage2Reviews: ["고객이 요구하는 성과", "측정 가능한 가치지표", "기존 대안 대비 성과", "실제 사용 결과", "고객 업무 또는 생활 개선", "경제적 효익", "실제 시간 및 비용 절감", "기술 시험 결과", "실증 가능성", "반복 사용 및 도입 행동"],
    lectureEvidenceRange: "첨부자료에 별도 구간 없음 (확인 필요)",
  },
] as const;
export type FitType = (typeof FIT_TYPES)[number]["key"];
export const FIT_KEYS = FIT_TYPES.map((f) => f.key) as FitType[];
export const DEFAULT_FIT_WEIGHTS: Record<FitType, number> = { CPF: 25, CGF: 25, PSF: 25, GSF: 25 };

// ---------------------------------------------------------------- Stage 1 readiness (spec:ch9.7) — app-defined
export const READINESS_LEVELS = [
  { level: 0, ko: "미검증 가설", en: "Untested hypothesis" },
  { level: 1, ko: "AI 사전검토 완료", en: "AI pre-review done" },
  { level: 2, ko: "관련 문헌 및 시장자료 확보", en: "Literature / market data secured" },
  { level: 3, ko: "실제 고객 인터뷰 기록 확보", en: "Real interview records secured" },
  { level: 4, ko: "행동 및 실험 관련 증거 확보", en: "Behavioral / experiment evidence" },
  { level: 5, ko: "해당 가설에 관한 강한 실증 증거 확보", en: "Strong empirical evidence" },
] as const;
export const READINESS_NOTICE = {
  ko: "자체 Level 0~5는 본 서비스의 검증 준비도 분류이며, 2단계 E0~E5 증거 등급과 동일하지 않습니다. 두 체계 사이의 자동 변환은 하지 않습니다.",
  en: "Readiness Level 0–5 is this service's own classification and is NOT the Stage-2 E0–E5 evidence scale. No automatic conversion is performed.",
};

// ---------------------------------------------------------------- Stage 2 evidence E0~E5 (spec:ch17.3, lecture p6,11,15-18)
export const EVIDENCE_LEVELS = [
  { key: "E0", ko: "의견·호감·가상의 구매 의향", en: "Opinion, liking, hypothetical purchase intent", source: "lecture:p6,p11,p15-17 (\"좋다\", \"있으면 쓸 것 같아요\", \"사겠다\")", confirmed: true },
  { key: "E1", ko: "시험 사용 신청", en: "Trial-use sign-up", source: "lecture:p15 (B2C-1 시험 사용 신청)", confirmed: true },
  { key: "E2", ko: "의사결정자 미팅 주선", en: "Decision-maker meeting arranged", source: "lecture:p16 (B2B-1 품질팀장 미팅 주선)", confirmed: true },
  { key: "E3", ko: "실제 데이터 제공·과거 기록 열람 허용", en: "Real data provided / past records opened", source: "lecture:p16-17 (이미지 30장 제공, 상황 일지 열람)", confirmed: true },
  { key: "E4", ko: "보다 강한 실증·실제 사용 관련 행동 (경계 확인 필요)", en: "Stronger empirical / actual-use behavior (boundary TBD)", source: "lecture:p6,p18 (PoC 합의·디자인 파트너 E3~E4, PMF E4~E5)", confirmed: false },
  { key: "E5", ko: "구매·도입·반복 관련 행동 (경계 확인 필요)", en: "Purchase / adoption / repeat behavior (boundary TBD)", source: "lecture:p6 (약정·결제·계약 E4~E5 + 반복)", confirmed: false },
] as const;
export type EvidenceLevel = (typeof EVIDENCE_LEVELS)[number]["key"] | "unclassified";
export const EVIDENCE_LEVEL_NOTICE = {
  ko: "첨부 강의자료에서 확인되는 사례만 기본값으로 등록되었습니다. 공식 E0~E5 상세 정의표가 등록되면 관리자 화면에서 교체하십시오. 경계를 확정할 수 없는 경우 '미분류' 또는 임시 등급으로 관리합니다.",
  en: "Only examples confirmed in the lecture material are registered. Replace with the official E0–E5 table in Admin when available.",
};
export function evidenceRank(level: string | undefined | null): number {
  const i = EVIDENCE_LEVELS.findIndex((e) => e.key === level);
  return i; // -1 for unclassified
}

export const PSF_FIVE = [
  { key: "reality", ko: "① 문제 실재성", en: "Problem reality" },
  { key: "importance", ko: "② 중요성", en: "Importance" },
  { key: "acceptance", ko: "③ 해결 수용성", en: "Solution acceptance" },
  { key: "advantage", ko: "④ 대안 대비 우위", en: "Advantage over alternatives" },
  { key: "falsification", ko: "⑤ 반증 검토", en: "Falsification review" },
] as const;
export type PSFKey = (typeof PSF_FIVE)[number]["key"];

export const STAGE1_DECISIONS = [
  { key: "pivot", ko: "Pivot (주요 가설·사업모델 수정 검토)", en: "Pivot" },
  { key: "persevere", ko: "Persevere (현재 방향 유지 및 후속 검증)", en: "Persevere" },
  { key: "hold", ko: "판단 보류 (정보 부족)", en: "On hold (insufficient info)" },
] as const;
export type Stage1Decision = (typeof STAGE1_DECISIONS)[number]["key"];

export const STAGE2_DECISIONS = [
  { key: "proceed", ko: "Proceed", en: "Proceed", desc: "사전에 설정한 판단기준을 충족하고 다음 검증 활동을 진행할 수 있는 경우" },
  { key: "revise", ko: "Revise", en: "Revise", desc: "고객·문제 가설은 유지하되 가치제안, 제품, 실험 방법 또는 BMC 일부를 수정해야 하는 경우" },
  { key: "pivot", ko: "Pivot", en: "Pivot", desc: "핵심 가설이 실제 증거에 의해 반증되어 사업모델의 중요한 방향 전환이 필요한 경우" },
  { key: "insufficient", ko: "Insufficient Evidence", en: "Insufficient Evidence", desc: "판단에 필요한 실제 증거가 부족한 경우 (실패가 아닌 정상적인 검증 결과)" },
] as const;
export type Stage2Decision = (typeof STAGE2_DECISIONS)[number]["key"];

// ---------------------------------------------------------------- Hypotheses
export const HYPOTHESIS_STATUSES = [
  { key: "untested", ko: "미검증", en: "Untested" },
  { key: "testing", ko: "검증 중", en: "Testing" },
  { key: "supported", ko: "지지됨", en: "Supported" },
  { key: "refuted", ko: "반증됨", en: "Refuted" },
  { key: "revised", ko: "수정됨", en: "Revised" },
  { key: "needs_revalidation", ko: "재검증 필요", en: "Needs revalidation" },
  { key: "unresolved", ko: "미해결", en: "Unresolved" },
] as const;
export type HypothesisStatus = (typeof HYPOTHESIS_STATUSES)[number]["key"];

// ---------------------------------------------------------------- Stakeholders (spec:ch12, lecture:p10)
export const STAKEHOLDER_ROLES: Record<"B2C" | "B2B" | "B2G", { key: string; ko: string; en: string; lens: string }[]> = {
  B2C: [
    { key: "user", ko: "실제 사용자", en: "User", lens: "문제 경험 큼" },
    { key: "buyer", ko: "구매자", en: "Buyer", lens: "선택" },
    { key: "payer", ko: "비용 부담자", en: "Payer", lens: "지불(보호자 등)" },
    { key: "influencer", ko: "영향자", en: "Influencer", lens: "추천·리뷰" },
    { key: "recommender", ko: "추천자", en: "Recommender", lens: "추천" },
  ],
  B2B: [
    { key: "end_user", ko: "End User (업무 담당자)", en: "End User", lens: "문제 경험 큼" },
    { key: "technical_evaluator", ko: "Technical Evaluator (기술 평가자)", en: "Technical Evaluator", lens: "성능·호환" },
    { key: "buyer", ko: "Buyer (구매 담당)", en: "Buyer", lens: "소싱·절차" },
    { key: "economic_buyer", ko: "Economic Buyer (예산 소유자)", en: "Economic Buyer", lens: "예산" },
    { key: "decision_maker", ko: "Decision Maker (도입 승인자)", en: "Decision Maker", lens: "최종 결정" },
    { key: "influencer", ko: "Influencer", en: "Influencer", lens: "영향" },
    { key: "recommender", ko: "Recommender", en: "Recommender", lens: "추천" },
    { key: "gatekeeper", ko: "Gatekeeper (운영·보안·규제)", en: "Gatekeeper", lens: "거부권 가능" },
    { key: "blocker", ko: "Blocker (도입 방해자)", en: "Blocker", lens: "거부권" },
  ],
  B2G: [
    { key: "beneficiary", ko: "공공서비스 수혜자", en: "Public beneficiary", lens: "공공가치" },
    { key: "field_user", ko: "현장 사용자(공무원)", en: "Field user", lens: "업무 적합" },
    { key: "program_officer", ko: "사업 담당자", en: "Program officer", lens: "사업화 경로" },
    { key: "policy_officer", ko: "정책 담당자", en: "Policy officer", lens: "정책 목적" },
    { key: "budget_officer", ko: "예산 담당자", en: "Budget officer", lens: "편성·집행" },
    { key: "it_officer", ko: "정보화 담당자", en: "IT officer", lens: "거부권 가능" },
    { key: "security_officer", ko: "보안 담당자", en: "Security officer", lens: "거부권 가능" },
    { key: "procurement_officer", ko: "계약 및 조달 담당자", en: "Procurement officer", lens: "계약 방식" },
    { key: "final_approver", ko: "최종 승인권자", en: "Final approver", lens: "최종 결정" },
  ],
};
export function stakeholderRolesFor(type: BusinessType | undefined) {
  if (!type || type === "MIXED") return [...STAKEHOLDER_ROLES.B2C, ...STAKEHOLDER_ROLES.B2B, ...STAKEHOLDER_ROLES.B2G];
  return STAKEHOLDER_ROLES[type];
}

// ---------------------------------------------------------------- Customer discovery (spec:ch16, lecture:p9-13)
export const DISCOVERY_STEPS = [
  "가설 설정", "인터뷰 대상 식별", "계획 및 접촉", "Get Out of the Building", "실제 인터뷰 기록",
  "가설과 증거 비교", "BMC 및 MVP 반영", "Office Hours", "재검증", "Lessons Learned",
];
export const INTERVIEW_ORDER = [
  "고객 역할 및 상황", "최근 문제 경험", "문제 빈도 및 영향", "현재 해결방법", "기존 대안의 불편",
  "사용 시간·비용·자원", "MVP 또는 IUP Snippet", "해결책 이해 및 도입 장애", "후속 행동",
];
export const OBSERVATION_SIX = [
  { key: "important", ko: "중요하게 보는 부분", hint: "어디를 짚고 오래 보는가" },
  { key: "confused", ko: "혼란스러워하는 부분", hint: "되묻는 곳·멈칫하는 곳" },
  { key: "application", ko: "실제 업무·생활 적용 방식", hint: "실제 업무·생활에 어떻게 대입하는가" },
  { key: "moreInfo", ko: "추가 요구 정보", hint: "무엇이 있어야 믿는가" },
  { key: "rejection", ko: "거부·우려·불신", hint: "왜 안 된다고 보는가" },
  { key: "comparison", ko: "기존 대안과의 비교", hint: "무엇과 비교하는가" },
] as const;
export const FOLLOWUP_TYPES = ["후속 미팅", "의사결정자 소개", "데이터 제공", "시편 제공", "시험 사용", "워크플로 접근", "PoC 협의", "디자인 파트너십 협의"];
export const FOLLOWUP_STATES = [
  { key: "requested", ko: "요청" }, { key: "promised", ko: "약속" }, { key: "scheduled", ko: "일정 확정" }, { key: "done", ko: "실제 실행 완료" },
] as const;
export const DEMO_RULES = [
  "검증 가설 관련 장면만 시연", "기본 3분 이내 (원격은 1분 구간)", "목업 및 가상 데이터 사전 고지",
  "기술성능 과장 금지", "제품 판매 및 구매 약속 강요 금지", "설명을 멈추고 고객이 먼저 말하게", "고객 반응 및 행동 중심 관찰",
];
export const DEMO_DISCLOSURE_EXAMPLE = "가상 데이터로 만든 시연용이며 실제 성능을 보장하지 않습니다. 저희 가설이 맞는지 배우려고 왔습니다.";
export const CLOSING_QUESTIONS = ["묻지 않았는데 제가 알아야 할 것이 있습니까?", "이 문제를 겪는 다른 분을 소개해 주실 수 있습니까?"];
export const DECISION_STRUCTURE_QUESTION = "이런 제품을 들일 때 누가 결정하고 어떤 절차를 거칩니까?";

/** Heuristic patterns of bad interview questions (lecture:p11). Used locally before P2. */
export const BAD_QUESTION_PATTERNS: { pattern: string; type: string; ko: string }[] = [
  { pattern: "좋겠죠|좋지 않나요|좋지 않습니까|않나요\\?|않습니까\\?", type: "leading", ko: "유도·동의 강요 질문" },
  { pattern: "생각하십니까|어떻게 생각|평가해", type: "opinion", ko: "의견·평가 요청 질문" },
  { pattern: "하시겠습니까|하실 건가요|쓰시겠|사용하시겠|would", type: "future", ko: "미래 가정형(Would) 질문" },
  { pattern: "구매.*의향|살 의향|구입.*의향|사시겠|돈을 내", type: "purchase_intent", ko: "구매 의향 중심 질문" },
  { pattern: "혁신적|우리 (제품|기술|서비스)|기능을 추가", type: "selling", ko: "제품 판매·기술 평가 중심 질문" },
  { pattern: "^(혹시 )?.*(있나요|있습니까|맞나요|맞습니까)\\?$", type: "closed", ko: "폐쇄형(예/아니오) 질문 가능성" },
];

// ---------------------------------------------------------------- MTC & IUP Snippet (spec:ch10)
export const MTC_TARGETS = ["고객 세그먼트", "고객 접근 채널", "고객관계", "가격 및 수익원", "구매 의사결정 구조", "핵심자원", "핵심활동", "핵심파트너", "비용구조", "사업화 조건"];
export const SNIPPET_TYPES = ["클릭형 데모", "정적 목업", "콘셉트 영상", "가상 데이터 카드", "샘플 결과 보고서", "기술 시편", "프로토타입", "가상 대시보드", "제한적 기능 시연"];
export const METHOD_GLOSSARY = [
  { key: "IUP", ko: "아직 고객검증이 이루어지지 않은 초기 제품 (AI로 만든 미검증 첫 제품, MVP의 새 이름). 제품을 제작했다는 사실은 고객검증 증거가 아니다.", source: "lecture:p7; Blank 2026.9.24" },
  { key: "IUP Snippet", ko: "VP 가설 하나만 시험하기 위해 IUP에서 분리한 최소 제품 장면", source: "lecture:p7" },
  { key: "MTC", ko: "VP 외의 사업모델 캔버스 가설을 시험하는 최소 실험 (MVP 대체)", source: "lecture:p7" },
  { key: "PTP", ko: "4주 말 실제 고객 피드백으로 부분 검증된 제품", source: "lecture:p7" },
  { key: "Design Partner", ko: "피드백·데이터·워크플로 접근을 주는 공동개발 고객", source: "lecture:p7" },
  { key: "DPVP", ko: "9주 말 디자인 파트너가 검증한 제품", source: "lecture:p7" },
  { key: "POF", ko: "PMF를 대체하는 분야별 성과 적합성", source: "lecture:p7" },
  { key: "CPF→PSF→PMF", ko: "문제가 있는가(CPF) → 해결책이 그 문제를 풀 가능성이 있는가(PSF) → 시장이 지속적으로 선택·사용·구매하는가(PMF). PSF가 PMF를 보장하지 않음", source: "lecture:p6" },
];

// ---------------------------------------------------------------- AI usage policy (spec:ch13, lecture:p21-24)
export type PolicyLevel = "red" | "yellow" | "green";
export const AI_ACTIVITIES: { key: string; ko: string; stage2: PolicyLevel; stage1: PolicyLevel }[] = [
  { key: "draft_pre_demo_questions", ko: "제시 전 문제 탐색 질문 최초 작성", stage2: "red", stage1: "green" },
  { key: "conduct_real_interview", ko: "실제 고객 인터뷰 대행", stage2: "red", stage1: "red" },
  { key: "write_real_quotes", ko: "실제 고객 발언 기록 생성", stage2: "red", stage1: "red" },
  { key: "write_real_behavior", ko: "실제 고객 행동 기록 생성", stage2: "red", stage1: "red" },
  { key: "create_evidence", ko: "증거 생성", stage2: "red", stage1: "red" },
  { key: "final_decision", ko: "최종 검증 판단 확정", stage2: "red", stage1: "red" },
  { key: "confirm_learning", ko: "교육생 학습 내용 확정", stage2: "red", stage1: "red" },
  { key: "p1_hypothesis_draft", ko: "검증 가설 초안 (P1)", stage2: "yellow", stage1: "green" },
  { key: "falsification_suggest", ko: "반증 조건 제안", stage2: "yellow", stage1: "green" },
  { key: "p2_question_check", ko: "질문 유도성 점검 (P2)", stage2: "yellow", stage1: "green" },
  { key: "post_demo_question_draft", ko: "시연 후 질문 초안", stage2: "yellow", stage1: "green" },
  { key: "p4_interview_analysis", ko: "실제 인터뷰 기록 분석 (P4)", stage2: "yellow", stage1: "green" },
  { key: "evidence_level_suggest", ko: "증거 수준 분류 제안", stage2: "yellow", stage1: "green" },
  { key: "p5_psf_decision", ko: "PSF 판단안 (P5)", stage2: "yellow", stage1: "green" },
  { key: "bmc_mvp_improve", ko: "BMC 및 MVP 개선안", stage2: "yellow", stage1: "green" },
  { key: "doc_classify", ko: "문서 분류", stage2: "green", stage1: "green" },
  { key: "kb_search", ko: "자료 검색·교육자료 참조", stage2: "green", stage1: "green" },
  { key: "p3_mock_interview", ko: "AI 가상 고객 인터뷰 (P3)", stage2: "green", stage1: "green" },
  { key: "mock_feedback", ko: "모의 인터뷰 피드백", stage2: "green", stage1: "green" },
  { key: "report_edit", ko: "검증 결과 정리·보고서 편집·PDF 생성", stage2: "green", stage1: "green" },
  { key: "expert_review", ko: "AI 전문가 검토", stage2: "yellow", stage1: "green" },
  { key: "bmc_analysis", ko: "BMC 초기 분석", stage2: "green", stage1: "green" },
  { key: "persona", ko: "고객 페르소나 생성", stage2: "green", stage1: "green" },
  { key: "fit_scoring", ko: "4대 Fit AI 평가점수", stage2: "red", stage1: "green" },
];

// ---------------------------------------------------------------- Worksheets A~H (spec:ch19, lecture:p20-26)
export type FieldType = "text" | "textarea" | "select" | "number" | "date" | "datetime" | "checkbox" | "list" | "evidenceLevel" | "hypothesis" | "evidenceRefs" | "bmcBlock" | "role";
export interface FieldDef { key: string; ko: string; en?: string; type: FieldType; options?: string[]; required?: boolean; hint?: string }
const T = (key: string, ko: string, type: FieldType = "textarea", extra: Partial<FieldDef> = {}): FieldDef => ({ key, ko, type, ...extra });

export const WORKSHEETS: { key: string; ko: string; en: string; slot: string; done: string; ai?: string; repeat?: boolean; fields: FieldDef[] }[] = [
  {
    key: "A", ko: "PSF 핵심 가설 설정표", en: "PSF core hypothesis", slot: "0~10분", done: "가설 1개 + 현재 증거(출처) + 반증 조건 1개 이상", ai: "P1 → [AI 가설]", repeat: true,
    fields: [T("customer", "고객"), T("problem", "문제"), T("alternative", "기존 대안"), T("valueProposition", "가치제안"), T("mvp", "MVP 또는 IUP Snippet"),
      T("hypothesis", "검증 가설", "textarea", { hint: "[고객]은 [상황]에서 [문제]를 [현재 대안]으로 해결하며, [검증 장면]을 보면 [구체적인 행동]을 할 것이다", required: true }),
      T("reason", "검증 이유"), T("currentEvidence", "현재 증거", "textarea", { hint: "기록이 없으면 \"없음\"이 정답" }), T("source", "출처", "text"), T("evidenceLevel", "증거 수준", "evidenceLevel"),
      T("falsification", "반증 조건", "textarea", { required: true, hint: "반증 조건이 없으면 가설이 아닙니다" })],
  },
  {
    key: "B", ko: "인터뷰 대상 선정표", en: "Interviewee selection", slot: "10~20분", done: "역할별 대상 선정", repeat: true,
    fields: [T("customerType", "고객 유형", "text"), T("role", "고객 역할", "role"), T("problemExperience", "문제 경험"), T("influence", "구매 및 도입 영향력"), T("reason", "선정 이유"), T("approach", "접근 방법"),
      T("contactStatus", "접촉 상태", "select", { options: ["미접촉", "연락 중", "약속 확정", "인터뷰 완료", "거절"] })],
  },
  {
    key: "C", ko: "인터뷰 질문지", en: "Interview questionnaire", slot: "10~20분", done: "제시 전 질문 5개 이상 팀 작성, 유도 질문 0개", ai: "P2 점검·보완(새로 대신 쓰지 않음)",
    fields: [T("hypothesis", "연결 가설", "hypothesis"), T("preDemoQuestions", "제시 전 문제 질문 (교육생 직접 작성, 5개 이상)", "list", { required: true }), T("alternativeQuestions", "기존 대안 질문", "list"),
      T("mvpContent", "MVP 제시 내용"), T("postDemoQuestions", "제시 후 확인 질문", "list"), T("followupQuestions", "후속 질문", "list"), T("decisionQuestions", "의사결정 구조 질문 (B2B·B2G 1개 이상)", "list")],
  },
  {
    key: "D", ko: "인터뷰 기록지", en: "Interview record", slot: "20~40분", done: "과거 행동 진술 1개 이상, 말·행동 칸 구분, 관찰 6항 중 4항 이상",
    fields: [T("info", "실제 고객 인터뷰는 '실제 고객 인터뷰' 메뉴에서, 모의 인터뷰는 'AI 모의 인터뷰'에서 기록합니다. 본 워크시트는 기록 목록을 자동으로 집계합니다.", "text")],
  },
  {
    key: "E", ko: "증거 분석표", en: "Evidence analysis", slot: "40~50분", done: "반대 증거 1개 이상, 모의 표시, 다음 실험 1개", ai: "P4(실제 기록만) · P5 판단안 → [AI 가설]", repeat: true,
    fields: [T("hypothesis", "검증 가설", "hypothesis"), T("positiveEvidence", "긍정 증거", "evidenceRefs"), T("negativeEvidence", "부정 증거", "evidenceRefs"), T("source", "출처", "text"), T("evidenceLevel", "증거 수준", "evidenceLevel"),
      T("facts", "사실"), T("patterns", "패턴"), T("interpretation", "해석"), T("missing", "부족한 정보"),
      T("decision", "판단 결과", "select", { options: ["Proceed", "Revise", "Pivot", "Insufficient Evidence"] }), T("rationale", "판단 근거"), T("nextExperiment", "다음 실험")],
  },
  {
    key: "F", ko: "MVP·BMC 수정표", en: "MVP & BMC revision", slot: "40~50분", done: "수정 가설·재검증 계획 작성", repeat: true,
    fields: [T("existingMvp", "기존 MVP"), T("problemFound", "발견된 문제"), T("customerRequested", "고객이 요구한 결과"), T("oldHypothesis", "기존 가설"), T("newHypothesis", "수정 가설"),
      T("mvpRevision", "MVP 수정안"), T("bmcBlock", "BMC 수정 블록", "bmcBlock"), T("beforeAfter", "변경 전후 내용"), T("basis", "변경 근거"), T("revalidationPlan", "재검증 계획")],
  },
  {
    key: "G", ko: "PMF/POF 로드맵", en: "PMF/POF roadmap", slot: "50~54분", done: "첫 2주에 만날 사람(역할)과 교육기관 지침상 인터뷰 수 기재",
    fields: [T("targetCustomer", "목표 고객"), T("psfEvidence", "PSF 관련 증거"), T("usageExperiment", "사용 실험"), T("metrics", "검증 지표"), T("behaviorEvidence", "행동 증거"), T("criteria", "판단 기준"),
      T("week2", "2주 계획"), T("week4", "4주 계획"), T("week8", "8주 계획"), T("owner", "담당자", "text")],
  },
  {
    key: "H", ko: "사업계획서·IR 증거 연결표", en: "Business plan / IR evidence map", slot: "54~58분", done: "주장 → 증거 → 반영 위치 연결. 검증 전 내용은 \"가설\" 또는 \"향후 검증계획\"으로 표시", repeat: true,
    fields: [T("problem", "고객 문제"), T("interviewEvidence", "인터뷰 증거", "evidenceRefs"), T("mvpResult", "MVP 검증 결과"), T("valueProposition", "가치제안"), T("marketHypothesis", "시장 및 사업화 가설"),
      T("bmcToImprove", "보완할 BMC"), T("planLocation", "사업계획서 반영 위치", "text"), T("irSlide", "IR 슬라이드 반영 위치", "text"), T("additionalTasks", "추가 검증 과제"),
      T("claimStatus", "주장 상태", "select", { options: ["검증된 사실(실제 증거)", "가설", "향후 검증계획"] })],
  },
];

export const PRACTICE_60 = [
  { from: 0, to: 10, ko: "Worksheet A — PSF 가설 설정", path: "worksheets/A" },
  { from: 10, to: 20, ko: "Worksheet B·C — 대상 선정·질문지", path: "worksheets/B" },
  { from: 20, to: 30, ko: "문제 중심 모의 인터뷰 (진행 6분 + 피드백 4분)", path: "mock-interview" },
  { from: 30, to: 40, ko: "MVP 시연·해결책 검증 모의 인터뷰 (진행 7분 + 피드백 3분)", path: "mock-interview" },
  { from: 40, to: 50, ko: "Worksheet E·F — 분석·판단 연습", path: "worksheets/E" },
  { from: 50, to: 54, ko: "Worksheet G — PMF 로드맵", path: "worksheets/G" },
  { from: 54, to: 58, ko: "Worksheet H — IR 증거 연결", path: "worksheets/H" },
  { from: 58, to: 60, ko: "결과물 제출 (워크시트 A~H + PSF 인터뷰 설계 카드)", path: "psf-card" },
];
export const CLASS_100 = ["이론 학습", "실습", "모의 고객 인터뷰", "실제 증거 분석", "팀별 피드백", "후속 현장 검증계획"];

export const LESSONS_SEVEN = [
  "처음 가정한 것은 무엇인가?", "누구를 만났는가?", "무엇을 질문했는가?", "무엇을 발견했는가?",
  "지지되거나 반증된 가설은 무엇인가?", "그 결과 무엇을 수정했는가?", "다음에 무엇을 검증할 것인가?",
];

/** Educational default roadmap (spec:ch22, lecture:p25). Editable per team. */
export const ROADMAP_DEFAULTS: Record<"B2C" | "B2B" | "B2G", { w2: string[]; w4: string[]; w8: string[] }> = {
  B2C: { w2: ["시험 사용", "실제 사용 시작", "사용자 반응 확인"], w4: ["반복 사용", "사용 지속", "유지율 및 행동 분석"], w8: ["실제 결제", "유료전환", "고객 유지"] },
  B2B: { w2: ["디자인 파트너 후보 확보", "실제 데이터 제공 확인", "업무환경 접근 조건 확인"], w4: ["PoC", "파일럿", "성과지표 검증"], w8: ["유료 PoC", "조직 도입", "확장 가능성"] },
  B2G: { w2: ["담당 부서 인터뷰", "실제 업무환경 확인", "과거 기록 확보"], w4: ["실증 협의", "공식 검토", "관련 부서 협의"], w8: ["예산 및 조달 경로 확인", "실제 도입 조건 검토", "공공성과 검증"] },
};

export const GATES = [
  { key: "G2", ko: "G2 해결 게이트 (PSF)" },
  { key: "OH", ko: "Office Hours" },
  { key: "MP", ko: "Midpoint Presentation" },
  { key: "FP", ko: "Final Presentation" },
] as const;

// ---------------------------------------------------------------- Evidence types (spec:ch17)
export const EVIDENCE_TYPES = [
  { key: "interview_quote", ko: "고객 발언", real: true },
  { key: "observed_behavior", ko: "관찰 행동", real: true },
  { key: "past_behavior", ko: "과거 행동 진술", real: true },
  { key: "followup_action", ko: "실제 후속 행동", real: true },
  { key: "data_provided", ko: "데이터·기록 제공", real: true },
  { key: "experiment_result", ko: "실험 결과", real: true },
  { key: "document", ko: "증빙 문서", real: true },
  { key: "literature", ko: "문헌·시장자료", real: true },
  { key: "payment_contract", ko: "결제·계약·도입", real: true },
] as const;
/** Sources that must never be counted as real market evidence (spec:ch17.4). */
export const EXCLUDED_EVIDENCE_SOURCES = ["ai_mock_interview", "ai_expert_opinion", "educational_case", "ai_inference", "team_assumption"];

// ---------------------------------------------------------------- AI providers (spec:ch7)
export const AI_PROVIDERS = [
  { key: "gemini", ko: "Google Gemini", en: "Google Gemini" },
  { key: "openai", ko: "OpenAI (ChatGPT 계열)", en: "OpenAI" },
  { key: "claude", ko: "Anthropic Claude", en: "Anthropic Claude" },
  { key: "groq", ko: "Groq Cloud", en: "Groq Cloud" },
] as const;
export type ProviderKey = (typeof AI_PROVIDERS)[number]["key"] | "mock";
/** Default model catalogue — admin can edit (system settings). Prices are USD per 1M tokens (input/output), estimates only. */
export const DEFAULT_MODELS: { provider: ProviderKey; id: string; label: string; inPrice: number; outPrice: number; vision: boolean; default?: boolean }[] = [
  { provider: "claude", id: "claude-opus-5-5", label: "Claude Opus 5.5", inPrice: 4, outPrice: 20, vision: true, default: true },
  { provider: "claude", id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", inPrice: 2, outPrice: 10, vision: true },
  { provider: "claude", id: "claude-haiku-5-5", label: "Claude Haiku 5.5", inPrice: 0.1, outPrice: 0.5, vision: true },
  { provider: "gemini", id: "gemini-3.8-flash", label: "Gemini 3.8 Flash", inPrice: 0.3, outPrice: 2.5, vision: true, default: true },
  { provider: "openai", id: "gpt-5", label: "GPT-5", inPrice: 1.25, outPrice: 10, vision: true, default: true },
  { provider: "openai", id: "gpt-5-mini", label: "GPT-5 mini", inPrice: 0.25, outPrice: 2, vision: true },
  { provider: "groq", id: "openai/gpt-oss-120b", label: "GPT-OSS 120B (Groq)", inPrice: 0.15, outPrice: 0.75, vision: false, default: true },
  { provider: "groq", id: "llama-3.3-70b-versatile", label: "Llama 3.3 70B (Groq)", inPrice: 0.59, outPrice: 0.79, vision: false },
  { provider: "groq", id: "openai/gpt-oss-20b", label: "GPT-OSS 20B (Groq)", inPrice: 0.075, outPrice: 0.3, vision: false },
];

/** Model ids the providers have retired; saved settings that still point at them fall back to the provider default. */
export const RETIRED_MODELS = ["gemini-2.5-pro", "gemini-2.5-flash", "gemini-2.0-flash", "gemini-1.5-pro", "gemini-1.5-flash"];

// ---------------------------------------------------------------- Reports (spec:ch24-26)
export const REPORT_TYPES = [
  { key: "stage1", ko: "MTC 1단계 AI 기반 창업가설 기본검증보고서", en: "MTC Stage 1 – AI-based Preliminary Validation Report", file: "Stage1", color: "blue" },
  { key: "stage2", ko: "MTC 2단계 증거 기반 창업가설 심화검증보고서", en: "MTC Stage 2 – Evidence-based Advanced Validation Report", file: "Stage2", color: "teal" },
  { key: "integrated", ko: "MTC 1·2단계 통합 창업가설 검증 및 사업모델 개선보고서", en: "Integrated MTC Validation and Business Model Improvement Report", file: "Integrated", color: "navy" },
] as const;
export type ReportType = (typeof REPORT_TYPES)[number]["key"];
export const REPORT_STATUSES = [
  { key: "draft", ko: "초안" }, { key: "review_requested", ko: "인스트럭터 검토 요청" }, { key: "approved", ko: "승인" },
  { key: "rejected", ko: "반려" }, { key: "submitted", ko: "관리자 제출" },
] as const;

export function reportFileName(type: ReportType, teamName: string, version: number, date = new Date()): string {
  const t = REPORT_TYPES.find((r) => r.key === type)!;
  const safe = teamName.replace(/[\\/:*?"<>|\s]+/g, "_");
  const ymd = date.toISOString().slice(0, 10).replace(/-/g, "");
  return `TeXCorps_MTC_${t.file}_${safe}_v${version}_${ymd}.pdf`;
}

export const SERVICE_NAME = {
  en: "TeX-Corps AI MTC Validation Platform",
  ko: "AI 기반 2단계 창업가설 검증 및 사업모델 개선 플랫폼",
  sub: "From AI-based Hypothesis Review to Evidence-based Customer Validation",
  version: "V3.0",
};
