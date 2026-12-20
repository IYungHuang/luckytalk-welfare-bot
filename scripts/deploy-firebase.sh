#!/usr/bin/env bash
set -euo pipefail

# LuckyTalk 完整雲端機器人服務（BOT Webhook + H5 互動拼盤 + Firestore）
# Firebase Hosting + Google Cloud Run 一鍵部署腳本

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

SERVICE_NAME="${SERVICE_NAME:-luckytalk-h5-arcade}"
REGION="${REGION:-asia-east1}"
SA_NAME="${SA_NAME:-luckytalk-bot-runner}"
BOT_TOKEN_SECRET="${BOT_TOKEN_SECRET:-luckytalk-bot-token}"
WEBHOOK_SECRET_NAME="${WEBHOOK_SECRET_NAME:-luckytalk-webhook-secret}"

echo "==> [1/8] 檢查 CLI 與登入狀態"

for cmd in gcloud firebase node curl; do
	if ! command -v "$cmd" >/dev/null 2>&1; then
		echo "錯誤：找不到必要工具 '${cmd}'，請先安裝後再執行。" >&2
		exit 1
	fi
done

GCLOUD_ACCOUNT="$(gcloud auth list --filter=status:ACTIVE --format='value(account)' 2>/dev/null | head -n 1 || true)"
if [[ -z "$GCLOUD_ACCOUNT" ]]; then
	echo "錯誤：gcloud 尚未登入。請先執行：gcloud auth login" >&2
	exit 1
fi
echo "  gcloud 帳號：$GCLOUD_ACCOUNT"

if ! firebase projects:list >/dev/null 2>&1; then
	echo "錯誤：firebase CLI 尚未登入或憑證過期。請先執行：firebase login" >&2
	exit 1
fi
echo "  firebase CLI：已登入"

echo ""
echo "==> [2/8] 確認部署參數"

DEFAULT_PROJECT_ID="${PROJECT_ID:-}"
if [[ -z "$DEFAULT_PROJECT_ID" && -f ".firebaserc" ]]; then
	DEFAULT_PROJECT_ID="$(node -e "try { const c = JSON.parse(require('fs').readFileSync('.firebaserc','utf8')); console.log(c.projects?.default || ''); } catch {}" 2>/dev/null || true)"
fi
if [[ -z "$DEFAULT_PROJECT_ID" ]]; then
	DEFAULT_PROJECT_ID="$(gcloud config get-value project 2>/dev/null || true)"
	[[ "$DEFAULT_PROJECT_ID" == "(unset)" ]] && DEFAULT_PROJECT_ID=""
fi

if [[ -z "${PROJECT_ID:-}" ]]; then
	read -r -p "Firebase / GCP PROJECT_ID [${DEFAULT_PROJECT_ID}]: " INPUT_PROJECT_ID
	PROJECT_ID="${INPUT_PROJECT_ID:-$DEFAULT_PROJECT_ID}"
fi
if [[ -z "$PROJECT_ID" ]]; then
	echo "錯誤：PROJECT_ID 不可為空。" >&2
	exit 1
fi

read -r -p "Cloud Run & Firestore REGION [${REGION}]: " INPUT_REGION
REGION="${INPUT_REGION:-$REGION}"

# 確保 REGION 與 SERVICE_NAME 與 firebase.json 一致，避免 Hosting rewrite 指向不存在的服務
FB_MISMATCH="$(node -e "
const fs = require('fs');
const cfg = JSON.parse(fs.readFileSync('firebase.json', 'utf8'));
const rw = (cfg.hosting?.rewrites || []).find((r) => r.run);
if (!rw) process.exit(0);
const errs = [];
if (rw.run.region !== process.argv[1]) errs.push('region=' + rw.run.region + ' != ' + process.argv[1]);
if (rw.run.serviceId !== process.argv[2]) errs.push('serviceId=' + rw.run.serviceId + ' != ' + process.argv[2]);
if (errs.length) console.log(errs.join(', '));
" "$REGION" "$SERVICE_NAME")"
if [[ -n "$FB_MISMATCH" ]]; then
	echo "錯誤：部署參數與 firebase.json 不一致（${FB_MISMATCH}）。" >&2
	echo "請先同步修改 firebase.json 的 hosting.rewrites[].run 設定後再執行。" >&2
	exit 1
fi

if [[ -z "${BOT_API_BASE:-}" ]]; then
	read -r -p "LuckyTalk 後端 BOT_API_BASE（例如 https://your-api.example.com）: " BOT_API_BASE
fi
BOT_API_BASE="${BOT_API_BASE%/}"

HOSTING_URL="https://${PROJECT_ID}.web.app"

echo "  PROJECT_ID   = $PROJECT_ID"
echo "  REGION       = $REGION"
echo "  SERVICE_NAME = $SERVICE_NAME"
echo "  HOSTING_URL  = $HOSTING_URL"
echo "  BOT_API_BASE = ${BOT_API_BASE:-（未設定）}"

echo ""
echo "==> [3/8] 啟用必要 GCP API"
gcloud services enable \
	run.googleapis.com \
	cloudbuild.googleapis.com \
	artifactregistry.googleapis.com \
	secretmanager.googleapis.com \
	firestore.googleapis.com \
	iam.googleapis.com \
	--project "$PROJECT_ID"

echo ""
echo "==> [4/8] 建立最小權限 Service Account 與 Cloud Firestore 資料庫"
CLOUD_RUN_SA="${SA_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"
if ! gcloud iam service-accounts describe "$CLOUD_RUN_SA" --project "$PROJECT_ID" >/dev/null 2>&1; then
	echo "  建立專用服務帳號：${CLOUD_RUN_SA}"
	gcloud iam service-accounts create "$SA_NAME" \
		--display-name="LuckyTalk Bot & H5 Cloud Run Runner" \
		--project "$PROJECT_ID"
	sleep 3
else
	echo "  專用服務帳號已存在：${CLOUD_RUN_SA}"
fi

if gcloud firestore databases describe --database="(default)" --project "$PROJECT_ID" >/dev/null 2>&1; then
	echo "  Firestore (default) 資料庫已存在。"
else
	echo "  建立 Firestore Native 資料庫於 ${REGION}..."
	for attempt in 1 2 3; do
		if gcloud firestore databases create \
			--database="(default)" \
			--location="$REGION" \
			--type=firestore-native \
			--project "$PROJECT_ID"; then
			break
		fi
		echo "  等待 Firestore API 生效後重試（第 ${attempt}/3 次）..."
		sleep 5
	done
fi

# 僅授予專用 SA 讀寫 Firestore 權限（最小權限原則）
for attempt in 1 2 3; do
	if gcloud projects add-iam-policy-binding "$PROJECT_ID" \
		--member="serviceAccount:${CLOUD_RUN_SA}" \
		--role="roles/datastore.user" \
		--condition=None >/dev/null 2>&1; then
		break
	fi
	sleep 3
done

echo ""
echo "==> [5/8] 設定 Secret Manager（BOT_TOKEN 與 WEBHOOK_SECRET）"

upsert_secret() {
	local secret_name="$1"
	local prompt_label="$2"
	local required="$3"

	if gcloud secrets describe "$secret_name" --project "$PROJECT_ID" >/dev/null 2>&1; then
		echo "  Secret '${secret_name}' 已存在。"
		read -r -s -p "請輸入新的 ${prompt_label}（直接按 Enter 沿用現有版本，不顯示也不留歷史）: " secret_val
		echo ""
	else
		read -r -s -p "請輸入 ${prompt_label}（不顯示也不留歷史${required:+，必填}）: " secret_val
		echo ""
		if [[ -z "$secret_val" ]]; then
			if [[ "$required" == "1" ]]; then
				echo "錯誤：首次建立 ${secret_name} 時不可為空。" >&2
				exit 1
			fi
			return 1
		fi
		gcloud secrets create "$secret_name" \
			--replication-policy="automatic" \
			--project "$PROJECT_ID"
	fi

	if [[ -n "$secret_val" ]]; then
		printf '%s' "$secret_val" | gcloud secrets versions add "$secret_name" \
			--data-file=- \
			--project "$PROJECT_ID" >/dev/null
		unset secret_val
		echo "  已寫入 ${secret_name} 新版本。"
	fi

	gcloud secrets add-iam-policy-binding "$secret_name" \
		--member="serviceAccount:${CLOUD_RUN_SA}" \
		--role="roles/secretmanager.secretAccessor" \
		--project "$PROJECT_ID" >/dev/null
	return 0
}

upsert_secret "$BOT_TOKEN_SECRET" "BOT_TOKEN" "1"

SECRETS_ARG="BOT_TOKEN=${BOT_TOKEN_SECRET}:latest"
if upsert_secret "$WEBHOOK_SECRET_NAME" "WEBHOOK_SECRET（若尚未開通 Webhook 可直接按 Enter 跳過）" ""; then
	SECRETS_ARG="${SECRETS_ARG},WEBHOOK_SECRET=${WEBHOOK_SECRET_NAME}:latest"
fi

echo ""
echo "==> [6/8] 建置並部署 Cloud Run 服務（${SERVICE_NAME}）"
ENV_VARS="FIRESTORE_ENABLED=true,H5_URL=${HOSTING_URL}"
if [[ -n "$BOT_API_BASE" ]]; then
	ENV_VARS="${ENV_VARS},BOT_API_BASE=${BOT_API_BASE}"
fi

gcloud run deploy "$SERVICE_NAME" \
	--source . \
	--project "$PROJECT_ID" \
	--region "$REGION" \
	--service-account="$CLOUD_RUN_SA" \
	--allow-unauthenticated \
	--port=8080 \
	--memory=512Mi \
	--cpu=1 \
	--cpu-boost \
	--concurrency=100 \
	--max-instances=1 \
	--timeout=3600 \
	--set-env-vars="$ENV_VARS" \
	--set-secrets="$SECRETS_ARG"

echo ""
echo "==> [7/8] 部署 Firebase Hosting（rewrites -> Cloud Run）"
if [[ ! -f ".firebaserc" ]]; then
	cat > .firebaserc <<EOF
{
  "projects": {
    "default": "${PROJECT_ID}"
  }
}
EOF
	echo "  已建立本機 .firebaserc（已列入 .gitignore，不會進版控）。"
fi

node scripts/gen-stems-manifest.mjs
firebase deploy --only hosting --project "$PROJECT_ID"

echo ""
echo "==> [8/8] 驗證線上端點"
HEALTH_STATUS="$(curl -sS -o /tmp/h5_healthz.out -w '%{http_code}' "${HOSTING_URL}/api/health")"
ARCADE_STATUS="$(curl -sS -o /dev/null -w '%{http_code}' "${HOSTING_URL}/arcade")"

echo "  GET ${HOSTING_URL}/api/health -> HTTP ${HEALTH_STATUS} ($(cat /tmp/h5_healthz.out))"
echo "  GET ${HOSTING_URL}/arcade     -> HTTP ${ARCADE_STATUS}"
rm -f /tmp/h5_healthz.out

if [[ "$HEALTH_STATUS" != "200" || "$ARCADE_STATUS" != "200" ]]; then
	echo "警告：驗證回傳非 200，請檢查 Cloud Run 日誌：" >&2
	echo "  gcloud run services logs read ${SERVICE_NAME} --region ${REGION} --project ${PROJECT_ID}" >&2
	exit 1
fi

echo ""
echo "部署完成！"
echo "  正式 HTTPS 網址：${HOSTING_URL}"
echo "  BOT Webhook：    ${HOSTING_URL}/webhook"
echo "  互動拼盤首頁：   ${HOSTING_URL}/arcade"
echo "  雙人井字遊戲：   ${HOSTING_URL}/ttt"
echo ""
echo "下一步（LuckyTalk 桌面版 BOT 設定）："
echo "  1. 開啟「允許回覆」"
echo "  2. 「H5 允許網域」加入：${PROJECT_ID}.web.app"
echo "  3. 「Webhook 推送網址」設為：${HOSTING_URL}/webhook"
echo "  4. 將 BOT 邀請進公司群組，即可直接使用 /vote、/arcade、/poll、/wheel"
