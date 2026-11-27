# 2. 요구사항 정의서 (구현 기준)

| ID | 요구사항 (명세서 장) | 구현 위치 | 검증 |
|---|---|---|---|
| R-01 | Google 로그인, 서버 측 인증 (ch4, ch33) | `http.ts authMiddleware`, `web/lib/auth.tsx` | 미인증 401 테스트 |
| R-02 | 역할: 관리자·인스트럭터·팀장·팀원, 팀 데이터 격리 (ch5) | `context.ts loadTeam` | 타팀 접근 403·감사로그 테스트 |
| R-03 | 사용자 API 키 등록·마스킹·연결 테스트·삭제, 원문 비노출 (ch7.4) | `routes/ai.ts`, `secrets/*` | 키 원문이 응답·DB에 없음 테스트 |
| R-04 | Gemini·OpenAI·Claude 선택, 역할별·단계별 모델, 비용·한도 (ch7) | `ai/run.ts`, 설정 화면 | 수동 |
| R-05 | BMC 파일 업로드(PDF·DOCX·XLSX·PPTX·CSV·이미지·Google 문서) → AI 9영역 분류 → V0 (ch6) | `routes/bmc.ts`, `files/extract.ts` | 업로드→V0 테스트, 위조 파일 거부 테스트 |
| R-06 | BMC 편집·자동저장·버전·비교·복원·승인, 변경 시 재검증 표시 (ch6.4) | `domain/bmc.ts` | V1 커밋·비교 테스트 |
| R-07 | 1단계 AI 전문가 4인 + 멘토, 영역별 검토, 다중 AI 비교 (ch9) | `routes/stage1.ts` | 전체 실행 테스트 |
| R-08 | 4대 Fit 0~100, 가중치(기본 25%), 평가불가 처리 (ch9.6) | `domain/stage1.ts` | 가중평균·평가불가 단위 테스트 |
| R-09 | 자체 준비도 Level 0~5 (E0~E5와 분리) (ch9.9) | `readinessFor` | 단위 테스트 |
| R-10 | 2단계 MTC·IUP Snippet 실험, 판단기준 사전 확정·변경 이력 (ch10) | `routes/stage2.ts` | 기준 변경 사유 필수 테스트 |
| R-11 | 실제 인터뷰(말·행동 분리, 관찰 6항, 후속 행동, 동의) (ch16) | 실제 고객 인터뷰 화면 | 수동 |
| R-12 | 증거 E0~E5, 모의·AI·가정 제외, 출처·동의 필수 (ch17) | `domain/evidence.ts` | 모의 인터뷰 증거 전환 거부 테스트 |
| R-13 | PSF 5항, Proceed/Revise/Pivot/Insufficient, 실제 증거 없는 Proceed 차단, 인스트럭터 승인 (ch18) | `checkDecision`, decisions API | Proceed 차단·승인 흐름 테스트 |
| R-14 | AI 정책 적·황·녹, 적색 요청 차단 (ch13) | `assertPolicy` | 적색 차단 테스트 |
| R-15 | P1~P5 프롬프트, 버전·승인 관리 (ch15) | `prompts/defaults.ts`, 관리자 프롬프트 | 수동 |
| R-16 | 워크시트 A~H + PSF 인터뷰 설계 카드, 자동저장·버전 (ch19) | worksheets API·화면 | 수동 |
| R-17 | Office Hours 10항, Lessons Learned 7문, PMF/POF 2·4·8주 (ch20~22) | 해당 API·화면 | 승인 위조 방지 테스트 |
| R-18 | 보고서 3종, 파일명 규칙, Google Docs·PDF·Drive, 인쇄 PDF, 미수행 단계 미생성 (ch24~27) | `domain/reports.ts`, `routes/reports.ts` | 파일명·미수행 거부 테스트 |
| R-19 | 근거 없는 단정 표현 경고 (ch27.4) | `claimWarnings` | 단위 테스트 |
| R-20 | 관리자: 사용자·팀·과정·교육자료·프롬프트·평가기준·정책·통계·감사로그·백업 (ch29) | `routes/admin.ts` | 사유 필수 삭제 테스트 |
| R-21 | 한국어 기본·영어 전환, 반응형, 단계별 색상 (ch32) | `web/` | 브라우저 점검(390px 가로 스크롤 없음) |
| R-22 | 프롬프트 인젝션 방어, 개인정보 비식별화, 기밀 비전송 (ch33) | `domain/privacy.ts`, COMMON_SYSTEM | 코드 검토 |

## 확인 필요 사항 (강의자료·명세서에서 확정할 수 없는 항목)
- **E4·E5 경계**: 강의자료에는 사례 범위(PoC 합의·디자인 파트너 E3~E4, 약정·결제·계약 E4~E5)만 있습니다. 기본값은 “확인 필요”로 표시되며 관리자 화면에서 공식 정의표로 교체합니다.
- **적색·황색 정책 상세표**: 강의자료 p.21~24의 실습별 AI 사용 지침만 반영했습니다. 기본 정책은 “관리자 승인 필요” 상태로 시작합니다.
- **의무 인터뷰 수**: 강의자료 p.9 “본 강의는 의무 기준을 새로 만들지 않음”에 따라 기본 0이며 기관이 설정합니다.
- **발표자 노트**: 제공된 PDF에는 발표자 노트가 포함되어 있지 않습니다.
- **Steve Blank 원문·공식 지침 등 참고자료 10종**: 전문이 제공되지 않아 “미등록/확인 필요”로 목록만 등록되어 있습니다.
