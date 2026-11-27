# TeX-Corps AI MTC Validation Platform V3.0

MVP 기반 PSF 검증 교육용 웹 플랫폼입니다. 1단계 AI 사전 검토(4 Fit, Level 0~5)와 2단계 실제 증거 기반 검증(MTC/IUP, E0~E5, PSF 5기준, Proceed/Revise/Pivot/Insufficient)을 지원하고, 1단계·2단계·통합 보고서를 Google Docs와 PDF로 만듭니다.

- **백엔드** `functions/`: Firebase Cloud Functions 2세대 (Node 22, Express, TypeScript), Firestore, Secret Manager, Cloud Storage, Gemini·OpenAI·Claude 어댑터
- **웹** `web/`: React + Vite + Tailwind, 한국어/영어
- **문서** `docs/`: 설계서, 요구사항, 화면, 권한, 데이터 모델, 배포, 매뉴얼, 강의 대응표

## 핵심 원칙 (서버에서 강제)
AI 결과는 증거가 될 수 없고, 모의 인터뷰는 증거로 등록할 수 없습니다. 실제 증거 없이는 Proceed가 불가능하며, AI는 승인 상태를 바꾸지 못합니다. AI 응답이 존재하지 않는 증거 ID를 참조하면 거부되고, 수행하지 않은 단계의 보고서는 생성되지 않습니다. 모든 데이터 접근은 API를 거치며 Firestore·Storage 보안 규칙은 클라이언트 직접 접근을 모두 막습니다.

## 로컬 실행 (클라우드 설정 없이)
```bash
npm --prefix functions install && npm --prefix web install
npm --prefix functions run dev                  # API :8787 (DEV_MODE, 모의 AI, .dev-data 저장)
VITE_DEV_LOGIN=1 npm --prefix web run dev       # 웹 http://localhost:5173
```
개발 로그인에서 `admin@example.com`은 관리자입니다.

## 테스트
```bash
npm --prefix functions test        # 23개 (권한 격리, 증거 규칙, 판단 흐름, 보고서 등)
npm --prefix functions run typecheck && npm --prefix web run build
```

## 배포
- **무료 Spark**: `scripts/deploy-spark.sh` (서버 없이 브라우저 + Firestore 보안 규칙). 보안 규칙 시험: `node scripts/test-rules.mjs`
- **Blaze**: `firebase deploy` (Cloud Functions)

자세한 내용은 [docs/06-deploy.md](docs/06-deploy.md)를 참고하세요.
