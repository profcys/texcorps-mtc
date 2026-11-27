#!/usr/bin/env bash
# One-shot install on the free Firebase (Spark) plan: Firestore + Auth + Hosting, no Cloud Functions.
# Needs: FIREBASE_PROJECT_ID, ADMIN_EMAILS. Runs as the signed-in gcloud user (e.g. Google Cloud Shell),
# or as a service account when GCP_SA_KEY_JSON (JSON key, Owner on the project) is set.
set -euo pipefail
: "${FIREBASE_PROJECT_ID:?set FIREBASE_PROJECT_ID}" "${ADMIN_EMAILS:?set ADMIN_EMAILS}"
P="$FIREBASE_PROJECT_ID"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export GCLOUD_PROJECT="$P"
echo "== 1/7 credentials"
if [ -n "${GCP_SA_KEY_JSON:-}" ]; then
  KEY="$(mktemp)"; trap 'rm -f "$KEY"' EXIT
  printf '%s' "$GCP_SA_KEY_JSON" > "$KEY"
  export GOOGLE_APPLICATION_CREDENTIALS="$KEY"
  gcloud auth activate-service-account --key-file "$KEY" --quiet
else
  # Cloud Shell: firebase-tools and the seed script use Application Default Credentials
  gcloud auth application-default print-access-token >/dev/null 2>&1 || { echo "Run: gcloud auth application-default login"; exit 1; }
fi
gcloud config set project "$P" --quiet

echo "== 2/7 enable APIs"
gcloud services enable firebase.googleapis.com firestore.googleapis.com identitytoolkit.googleapis.com \
  firebasehosting.googleapis.com firebaserules.googleapis.com drive.googleapis.com picker.googleapis.com \
  sheets.googleapis.com apikeys.googleapis.com --quiet

echo "== 3/7 Firestore database (Seoul)"
gcloud firestore databases describe --database='(default)' >/dev/null 2>&1 \
  || gcloud firestore databases create --location=asia-northeast3 --quiet

echo "== 4/7 Firebase web app config"
APP_ID="$(firebase apps:list WEB --project "$P" --json | node -e 'const j=JSON.parse(require("fs").readFileSync(0));const a=(j.result||[])[0];process.stdout.write(a?a.appId:"")')"
if [ -z "$APP_ID" ]; then
  firebase apps:create WEB "TeX-Corps MTC" --project "$P" >/dev/null
  APP_ID="$(firebase apps:list WEB --project "$P" --json | node -e 'const j=JSON.parse(require("fs").readFileSync(0));process.stdout.write(j.result[0].appId)')"
fi
CFG="$(firebase apps:sdkconfig WEB "$APP_ID" --project "$P" --json)"
NUM="$(gcloud projects describe "$P" --format='value(projectNumber)')"
PICKER_KEY="$(gcloud services api-keys list --filter='displayName=texcorps-picker' --format='value(name)' | head -1)"
if [ -z "$PICKER_KEY" ]; then
  gcloud services api-keys create --display-name=texcorps-picker --api-target=service=picker.googleapis.com \
    --allowed-referrers="https://$P.web.app/*,https://$P.firebaseapp.com/*" --quiet >/dev/null
  PICKER_KEY="$(gcloud services api-keys list --filter='displayName=texcorps-picker' --format='value(name)' | head -1)"
fi
PICKER_STR="$(gcloud services api-keys get-key-string "$PICKER_KEY" --format='value(keyString)')"
node -e '
const c = JSON.parse(process.argv[1]).result.sdkConfig;
require("fs").writeFileSync(process.argv[2], [
  "VITE_SERVERLESS=1",
  "VITE_FIREBASE_API_KEY=" + c.apiKey, "VITE_FIREBASE_AUTH_DOMAIN=" + c.authDomain,
  "VITE_FIREBASE_PROJECT_ID=" + c.projectId, "VITE_FIREBASE_APP_ID=" + c.appId,
  "VITE_GOOGLE_PICKER_API_KEY=" + process.argv[3], "VITE_GOOGLE_APP_ID=" + process.argv[4],
  "VITE_ADMIN_EMAILS=" + process.argv[5], ""].join("\n"));
' "$CFG" "$ROOT/web/.env.production.local" "$PICKER_STR" "$NUM" "$ADMIN_EMAILS"

echo "== 5/7 build"
ADMIN_EMAILS="$ADMIN_EMAILS" node "$ROOT/scripts/build-rules.mjs"
npm --prefix "$ROOT/functions" ci --silent
npm --prefix "$ROOT/web" ci --silent
npm --prefix "$ROOT/web" run build --silent

echo "== 6/7 deploy rules + hosting"
firebase deploy --only firestore:rules,hosting --config "$ROOT/firebase.spark.json" --project "$P" --non-interactive

echo "== 7/7 seed the knowledge base (lecture PDF 27 pages)"
(cd "$ROOT/functions" && npx tsx src/scripts/seed.ts)

echo "Done: https://$P.web.app"
echo "If Google sign-in is not enabled yet: Firebase console > Authentication > Sign-in method > Google > Enable."
