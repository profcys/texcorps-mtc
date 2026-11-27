# 5. ERD 및 Firestore 스키마

```
users/{uid}                     프로필, roles[admin|instructor], disabled, locale
  keys/{provider}               masked, secretRef, lastTest      (원문은 Secret Manager)
  private/aiSettings            defaultProvider/Model, stageModels, roleModels, 한도
teams/{teamId}                  기본정보, members[], memberUids[], instructorUids[], stageMode,
                                stage1Status, stage2Status, integratedStatus, submissionStatus,
                                marketValidationStatus, currentBmcVersionId, approvedBmcVersionId
  bmc/draft                     편집 중 BMC (자동저장)
  bmcVersions/v{n}              versionNo, label V{n}, blocks{9영역: [{id,text,origin,hypothesisIds,evidenceIds}]},
                                reason, stage, milestone(initial|stage1|stage2|final), approved
  analyses/{id}                 AI 초기 분석 (provider, model, promptVersion)
  bmcSuggestions/{id}           AI 개선 제안 (pending|accepted|rejected)
  hypotheses/{id}               statement, block, isCritical, status, impact, uncertainty,
                                successCriteria, falsificationCondition, bmcVersionId
    versions/{id}               이전 문장 이력
  stage1Runs/{id}               bmcVersionId, experts{market,industry,customer,falsification,mentor},
                                blockReviews[], fits{CPF,CGF,PSF,GSF}, weights, weightedScore, partialScore,
                                rubricVersion, decision, riskHypotheses[], multiCompare[], needsRevalidation
  mvps/{id}                     MVP 정보 + review(AI)
  personas/{id}, aiInterviews/{id}   isMock:true — 실제 인터뷰와 별도 컬렉션
  experiments/{id}              EXP-###, kind(MTC|IUP_SNIPPET), 기준, criteriaLocked, criteriaHistory[]
  realInterviews/{id}           date, role, consent, quotes[], pastBehaviors[], observedBehaviors[],
                                observations{6항}, followups[{type,state}], isMock:false
  evidence/{id}                 EV-###, isReal:true, type, direction, level(E0~E5|unclassified),
                                levelProvisional, interviewId|experimentId|source, consent, aiLevelSuggestion
  stakeholders/{id}, stage2Fits/{id}
  decisions/{id}                hypothesisId, experimentId, psf{5항}, decision, rationale, supportIds, refuteIds,
                                aiSuggestion(참고), studentApproval, instructorReview, status(draft|student_confirmed|final)
  worksheets/{A..H|card|plan}   rows[], version, warnings
    versions/{id}
  officeHours/{id}, lessons/{id}, roadmaps/{id}, feedback/{id}, tasks/{id}
  meta/discovery, meta/gates, meta/stage2Import
  reports/{type-v{n}}           type, version, fileName, status, sections[], snapshot{bmc·평가기준·증거체계·
                                모델·프롬프트·교육자료 버전}, warnings, docsUrl, pdfDriveId
  uploads (Storage: teams/{teamId}/uploads/*, teams/{teamId}/reports/*.pdf)
kbDocs/{id}                     title, version, source, authority(1~7), status(registered|needs_check|unregistered)
kbChunks/{docId}_{page}_{i}     page, section, text
prompts/{key}                   versions[{version,text,status,by,at}], activeVersion
system/settings | rubric | aiPolicy | evidenceRubric    (+ history 하위 컬렉션)
organizations, programs, cohorts, trainingSessions, invites
auditLogs/{id}                  at, actorUid, action, target, teamId, reason, before, after (비밀값 마스킹)
usageLogs/{id}                  uid, provider, model, purpose, tokens, costUsd, ok, error
```

관계 요약: Team 1─N BMCVersion, Team 1─N Hypothesis, Hypothesis 1─N Experiment/Evidence/Decision, RealInterview 1─N Evidence, Stage1Run N─1 BMCVersion, Report → 스냅샷(버전 참조).
쿼리는 복합 인덱스가 필요하지 않도록 구현되어 있습니다(필터가 있는 조회는 서버 메모리에서 정렬).
