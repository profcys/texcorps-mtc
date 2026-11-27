/** Korean labels for generic report rendering (web + Google Docs). Unknown keys fall back to the key itself. */
export const FIELD_LABELS: Record<string, string> = {
  decision: "판단", suggestion: "AI 판단 제안", rationale: "근거", limitations: "한계", weightedScore: "AI 사전진단 종합점수", partial: "부분점수(평가 가능 Fit 기준)",
  critical: "핵심 위험가설 수", status: "상태", realEvidence: "실제 증거 수", realInterviews: "실제 인터뷰 수", experiments: "실험 수", stage1: "1단계", stage2: "2단계",
  mode: "포함 범위", segment: "세그먼트", statement: "가설", block: "BMC 영역", impact: "영향도", uncertainty: "불확실성", reason: "이유", role: "역할", title: "제목",
  count: "건수", date: "일시", type: "유형", text: "내용", note: "메모", label: "구분", version: "버전", createdAt: "생성일", session: "회차", answers: "답변",
  market: "시장", week2: "2주", week4: "4주", week8: "8주", targetCustomer: "목표 고객", metrics: "검증 지표", criteria: "판단 기준", owner: "담당자",
  name: "이름", features: "주요 기능", hypothesis: "가설", review: "AI 검토", interviewed: "인터뷰 수", evidenceCount: "증거 수", purchaseInfluence: "구매 영향력",
  added: "추가", removed: "삭제", modified: "수정", before: "변경 전", after: "변경 후", key: "항목", value: "값", interviews: "인터뷰", quotes: "발언", pastBehaviors: "과거 행동",
  observations: "관찰", followups: "후속 행동", state: "진행 상태", source: "출처", level: "증거 수준", direction: "방향", code: "ID", comment: "의견", kind: "구분",
  instructorComment: "인스트럭터 의견", currentDecision: "현재 판단", nextExperiments: "다음 실험", summary: "요약", items: "항목", rows: "행", at: "일시", by: "작성자",
};
const VALUE_LABELS: Record<string, string> = {
  proceed: "Proceed", revise: "Revise", pivot: "Pivot", insufficient: "Insufficient Evidence", persevere: "Persevere (현재 방향 유지 및 후속 검증)", hold: "판단 보류",
  support: "지지", refute: "반증", neutral: "중립", draft: "작성 중", student_confirmed: "교육생 확정", final: "확정", latestApproved: "최신 승인 결과", all: "전체 결과",
  selected: "선택한 결과", history: "전체 수정 이력", true: "예", false: "아니오", null: "-", undefined: "-",
};
export const labelOf = (k: string) => FIELD_LABELS[k] ?? k;
export const valueOf = (v: unknown): string => (v == null ? "-" : typeof v === "boolean" ? (v ? "예" : "아니오") : VALUE_LABELS[String(v)] ?? String(v));
