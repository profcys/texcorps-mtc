# 6. 배포 매뉴얼 (Google Cloud / Firebase)

## 사전 준비
1. Firebase 프로젝트 생성 → **Blaze(종량제) 요금제** (Cloud Functions 2세대·Secret Manager 사용).
2. Google Cloud 콘솔에서 API 사용 설정: Cloud Functions, Cloud Run, Cloud Build, Artifact Registry, Firestore, **Secret Manager**, Cloud Storage, **Google Drive API**, **Google Picker API**, (선택) Google Sheets API.
3. Firestore 데이터베이스 생성(네이티브 모드, 위치 `asia-northeast3` 권장). Storage 기본 버킷 생성.
4. Authentication → 로그인 방법 → **Google** 사용 설정. 승인된 도메인에 배포 도메인 추가.
5. OAuth 동의 화면: 범위에 `.../auth/drive.file` 추가(민감하지 않은 범위). 외부 사용자 대상이면 게시 상태로 전환.
6. Functions 서비스 계정(기본: `PROJECT_NUMBER-compute@developer.gserviceaccount.com`)에 IAM 역할 부여:
   - `Secret Manager Admin` (사용자별 키 비밀 생성·버전 추가·삭제)
   - (기본 포함) Firestore·Storage 접근
7. Picker용 **브라우저 API 키** 생성(HTTP 리퍼러 제한: 배포 도메인) 및 프로젝트 번호 확인.

## 설정
```bash
cp .firebaserc.example .firebaserc               # 프로젝트 ID 입력
cp functions/.env.example functions/.env.<프로젝트ID>   # ADMIN_EMAILS 입력 (최초 관리자)
cp web/.env.example web/.env.production          # Firebase 웹 설정, Picker 키·앱ID, VITE_DEV_LOGIN 줄 삭제
```

## 배포
```bash
npm i -g firebase-tools && firebase login
npm --prefix functions ci && npm --prefix web ci
npm --prefix functions test                      # 23개 테스트
firebase deploy --only firestore:rules,storage,functions,hosting
```
첫 API 요청 시 강의자료 27쪽과 참고자료 목록이 지식베이스에 자동 등록됩니다(관리자 → 교육자료에서 재등록 가능).

## 로컬 개발
```bash
npm --prefix functions run dev                   # API: http://localhost:8787 (DEV_MODE, 모의 AI, 메모리 DB → .dev-data)
VITE_DEV_LOGIN=1 npm --prefix web run dev        # 웹: http://localhost:5173 (admin@example.com = 관리자)
```
DEV_MODE의 모의 AI와 `x-dev-user` 로그인은 운영 배포(`index.ts`)에서 비활성화되어 있습니다.

## 운영 점검
- 관리자 → 시스템 설정에서 모델 목록·단가(USD/1M 토큰)·사용자별 한도를 기관 정책에 맞게 조정하세요. 기본 등록 모델: Claude Opus 5.5 / Sonnet 5.5 / Haiku 5.5, Gemini 2.5 Pro/Flash, GPT-5 / GPT-5 mini.
- 관리자 → 평가기준·AI 정책에서 기본 정책을 검토 후 **승인**하세요.
- 백업: 관리자 → 시스템 설정 → 전체 백업(JSON). 정기 백업은 `gcloud firestore export gs://<버킷>` 예약을 권장합니다.
