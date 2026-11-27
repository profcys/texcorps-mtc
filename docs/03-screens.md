# 3. 화면 설계

색상: 1단계 블루(s1), 2단계 틸(s2), 종합 네이비(navy). 상태는 색상과 함께 텍스트·아이콘으로 표시합니다.
모든 AI 결과에는 “AI 의견” 배지, 모의 인터뷰에는 “[모의] 실제 고객 증거 아님”, 실제 증거에는 “실제 증거” 배지를 붙입니다.

## 교육생 메뉴 (명세서 32.2)
| 그룹 | 화면 | 경로 | 주요 기능 |
|---|---|---|---|
| 공통 | 홈 | `/t/:id` | 수행 단계 선택(1단계·2단계·연속), 단계별 상태, 제출·시장검증 상태 분리 표시, 과제 |
| | 창업팀 정보 | `/t/:id/info` | 팀 기본정보(기밀 항목 AI 비전송 표시), 팀원 초대·제외 |
| | BMC 등록 및 편집 | `/t/:id/bmc` | 파일 업로드·Google Picker, AI 초기 분석, 9영역 캔버스(자동저장), 버전·비교·복원·승인 |
| | 고객 세그먼트 | `/t/:id/segments` | CS 블록, 사업유형별 이해관계자 역할 |
| | 가설 관리 | `/t/:id/hypotheses` | 가설 CRUD, 반증 조건, 버전 이력 |
| | AI 및 API 설정 | `/settings/ai` | 키 등록·마스킹·연결 테스트, 기본·단계·역할별 모델, 한도, 사용량 |
| 1단계 | 기본검증 대시보드 | `/t/:id/s1` | 한 번에 실행·이어서 실행, 진행 표시, 종합점수·판단 제안, 영역별 검토 |
| | AI 시장·산업·고객·반증 전문가 | `/t/:id/s1/expert/:role` | 검토 결과(사실·추론 구분), 다중 AI 비교 |
| | 4대 Fit 평가 | `/t/:id/s1/fits` | 레이더·막대 차트, 항목별 점수·근거 |
| | MVP 검토 | `/t/:id/s1/mvp` | MVP 등록·AI 검토 |
| | AI 고객 인터뷰 | `/t/:id/mock/1` | 페르소나·시나리오 8종·모의 인터뷰·피드백 |
| | 핵심 위험가설 | `/t/:id/s1/risks` | 영향×불확실성 히트맵, 준비도 Level 0~5 |
| | BMC 개선 | `/t/:id/s1/improve` | AI 제안 수용·수정·거절 |
| | 1단계 보고서 | `/t/:id/reports/stage1` | 생성·편집·검토·제출·Docs/PDF |
| 2단계 | 심화검증 대시보드 | `/t/:id/s2` | 필수 확인, 1단계 연계(승인 항목만), E 분포, 판단 현황 |
| | MTC 실험 / IUP Snippet | `/t/:id/s2/experiments/:kind` | 실험 설계, 기준 잠금, 변경 이력 |
| | 4대 Fit 심화검증 | `/t/:id/s2/fits` | Fit별 지지·반증 증거, AI 사전검토(참고) |
| | 이해관계자 지도 | `/t/:id/s2/stakeholders` | 역할별 검증 현황, 미검증 표시 |
| | 인터뷰 설계 | `/t/:id/s2/design` | P1 가설 초안, P2 질문 점검(적색: 대신 작성 차단), 시연 원칙 |
| | AI 모의 인터뷰 | `/t/:id/mock/2` | 연습 전용 |
| | 실제 고객 인터뷰 | `/t/:id/s2/interviews` | 말·행동 분리, 관찰 6항, 후속 행동, 동의, P4 분석 |
| | 증거관리 | `/t/:id/s2/evidence` | 증거 등록 규칙, E0~E5, 인스트럭터 등급 확정 |
| | PSF 판단 | `/t/:id/s2/psf` | PSF 5항, 판단·근거, P5 AI 판단안(참고), 교육생 확정→인스트럭터 검토 |
| | 워크시트 A~H | `/t/:id/s2/worksheets/:key` | 자동저장·버전·인쇄, PSF 인터뷰 설계 카드 |
| | Office Hours / Lessons Learned / PMF·POF 로드맵 | `…/officehours`, `…/lessons`, `…/roadmap` | 제출·검토 |
| | 60분 실습 모드 | `/t/:id/s2/practice` | 강의 시간표 타이머 |
| 종합 | 단계별 결과 비교 / 최종 BMC / 종합 분석 / 사업화 실행계획 / 종합보고서 | `/t/:id/int/*`, `/reports/integrated` | |

## 인스트럭터
`/instructor` 검토 대기열(보고서·PSF 판단·Office Hours), 팀 화면에서 승인·반려·수정 요청, 증거 등급 확정, 피드백·추가 검증 과제 작성.

## 관리자 메뉴 (명세서 32.3)
`/admin` 대시보드, `/admin/programs` 기관·과정·기수·일정, `/admin/teams` 팀·인스트럭터 배정·시장검증 상태, `/admin/instructors` 권한, `/admin/stage/1|2|integrated` 단계별 데이터, `/admin/kb` 교육자료·지식베이스, `/admin/prompts` 프롬프트 버전·승인, `/admin/rubric` 평가기준·AI 정책·E0~E5, `/admin/worksheets`, `/admin/reports`, `/admin/stats`(CSV·Sheets), `/admin/audit`, `/admin/settings`(모델 단가·한도·게이트·백업/복원).

## 오류 처리
모든 오류는 한국어 메시지로 표시되고, 재시도 가능한 오류(AI 시간초과·한도·서버 오류)에는 “다시 시도” 버튼이 나타납니다. 키 미등록, Google 재연결 필요 등은 해결 방법을 함께 안내합니다. 화면 하나가 실패해도 다른 화면은 유지됩니다(ErrorBoundary).
