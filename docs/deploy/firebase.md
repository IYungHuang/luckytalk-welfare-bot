# 部署完整雲端機器人服務（BOT Webhook + H5 + Firestore）到 Firebase Hosting + Cloud Run

本文件說明如何將本專案的 **BOT 本體（Webhook 模式）**、**H5 測試站與互動拼盤（福委會工具＋多人即時遊戲）**（`src/cli/cloud-server.ts`）與 **Cloud Firestore 持久化資料庫** 完整部署到 **Firebase Hosting + Google Cloud Run**，提供 LuckyTalk 桌面端與手機端（iOS / Android）24/7 穩定運作的 **443 HTTPS** 服務（`https://<PROJECT_ID>.web.app`）。

## 架構總覽

- **Firebase Hosting**：對外提供免費自動續約的 443 HTTPS 網域（`https://<PROJECT_ID>.web.app`），將 `/**` 全部轉發至同專案的 Cloud Run 服務 `luckytalk-h5-arcade`（預設 `asia-east1`），並對 `/webhook` 加上 `Cache-Control: no-store`（動態 API 由應用端回 `no-store`；`/api/arcade/assets/**` 由應用端依 `?v=` 回 `immutable` 或短 TTL＋ETag／gzip／brotli）。
  - **WebSocket 注意事項**：Firebase Hosting rewrites **不支援 WebSocket Upgrade**。因此 `/arcade` 在 `.web.app` 網域會改為直連 Cloud Run 的 `wss://<CLOUD_RUN_URL>/ws/arcade`（可透過環境變數 `WS_ORIGIN` 指定；若未設定，新建立的專案在 WS 無法升級時會自動降級回 HTTP/SSE 同步）。
- **Google Cloud Run**（`node dist/cli/cloud-server.js`）：
  - `POST /webhook`：接收 LuckyTalk 主動推送（§18.4），驗簽 HMAC-SHA256、去重、執行 `/vote`、`/arcade`、`/order`、`/poll`、`/wheel`、`/team`、`/race`、`/rank` 等指令，回應 200 前等編輯佇列送出並同步寫入 Firestore。
  - `/arcade`、`/ttt`、`/`、`/api/*`、`/ws/arcade`：提供 H5 測試站、互動拼盤（含福委會團購／投票／抽獎／分組與 GT3 賽車／鋼鐵突擊等遊戲）、雙人井字遊戲、SSE／WebSocket 即時同步與 `assets/metal/` 靜態雪碧圖資源（由 `Dockerfile` 打包）。
  - `GET /api/health`（本機亦相容 `/healthz`）：健康檢查（回傳 `ok`、`store`、`webhook`、`commandsRegistered`）。
  - `--memory=512Mi`、`--cpu=1`、`--cpu-boost`、`--concurrency=100`、`--max-instances=1`、`--timeout=3600`，並以最小權限專用 Service Account（`luckytalk-bot-runner`）執行。
  - 正式環境預設關閉開發測試站端點（`/api/upload`、`/download/*`、`/api/events`），需要時才設 `ENABLE_H5_LAB=true`。
- **Cloud Firestore**：
  - 使用前綴 `lt_`（可用 `FIRESTORE_PREFIX` 調整），不會與同專案其他資料衝突。
  - `lt_polls` / `lt_meta`：保存 BOT 投票、去重紀錄與 `webhookLastUpdateId`。
  - `lt_arcade_hubs` / `lt_ttt_games`：保存互動拼盤與井字遊戲房間狀態，容器縮容或重新部署皆不遺失。
- **Secret Manager**：安全保存 `BOT_TOKEN`（`luckytalk-bot-token`）與 `WEBHOOK_SECRET`（`luckytalk-webhook-secret`），不進程式碼也不進 Git。

---

## 步驟一：開通 Firebase Blaze 與安裝 CLI

1. 前往 [Firebase Console](https://console.firebase.google.com/) 選擇或建立專案，確認方案為 **Blaze（隨用隨付）**。
2. 本機安裝並登入 CLI（兩個 CLI 需登入**同一個 Google 帳號**）：
   ```bash
   npm install -g firebase-tools
   firebase login

   brew install --cask google-cloud-sdk
   gcloud auth login
   ```
3. 建議在 GCP Billing Console 設定 **\$5 美元／月** 的預算警報（Budget Alert）。

---

## 步驟二：執行一鍵部署取得 `https://<PROJECT_ID>.web.app`

```bash
./scripts/deploy-firebase.sh
```

腳本會自動完成：

1. 檢查 `gcloud` 與 `firebase` CLI 登入狀態。
2. 啟用 Cloud Run、Cloud Build、Artifact Registry、Secret Manager 與 Firestore API。
3. 若尚未建立 `(default)` Firestore Native 資料庫，自動建立於 `asia-east1` 並授權 Cloud Run 讀寫權限（`roles/datastore.user`）。
4. 以互動隱藏輸入（不留 shell history）建立或更新 `BOT_TOKEN` 與 `WEBHOOK_SECRET`。
5. 建置容器並部署 `luckytalk-h5-arcade` 至 Cloud Run（自動注入 `FIRESTORE_ENABLED=true` 與 `H5_URL=https://<PROJECT_ID>.web.app`）。
6. 部署 Firebase Hosting 並自動驗證 `/api/health` 與 `/arcade` 回傳 `HTTP 200`。

> 可用環境變數預先帶入非機密參數：
>
> ```bash
> PROJECT_ID=your-firebase-project-id BOT_API_BASE=https://your-api.example.com ./scripts/deploy-firebase.sh
> ```
>
> `.firebaserc` 已列入 `.gitignore`，範本見 `.firebaserc.example`。

### 後續更新程式碼（免重填參數快速重部署）

首次部署完成後，Secret Manager、Firestore、權限與 Firebase Hosting 都已經建好。之後只要修改程式碼想重新上線，直接執行以下單行指令即可（**會自動沿用原本所有環境變數與密鑰，完全不用重新輸入**）：

```bash
gcloud run deploy luckytalk-h5-arcade \
  --source . \
  --project <PROJECT_ID> \
  --region asia-east1
```

_(僅在修改 `firebase.json` 路由設定時才需另跑 `firebase deploy --only hosting --project <PROJECT_ID>`。若為全新專案且想啟用鋼鐵突擊／賽車的直連 WebSocket，可在部署後取得 Cloud Run Service URL，補設 `--update-env-vars=WS_ORIGIN=wss://<CLOUD_RUN_HOST>`。)_

---

## 步驟三：在 LuckyTalk 桌面版設定 BOT 並加入公司群組

1. 打開 LuckyTalk 桌面版，進入你的 BOT 詳細頁。
2. 開啟 **「允許回覆」**。
3. 在 **「允許網域」（`webAppDomains`）** 加入：
   ```
   <PROJECT_ID>.web.app
   ```
4. 將 BOT 投遞模式設為 **Webhook**，Callback URL 填入：
   ```
   https://<PROJECT_ID>.web.app/webhook
   ```
   （並確保 LuckyTalk 的 Callback Secret 與步驟二填入的 `WEBHOOK_SECRET` 一致。）
5. 將該 BOT 邀請進入公司群組。

---

## 步驟四：開始使用（或備用 Polling 模式）

- **Webhook 模式（預設）**：無須在本機開任何終端機，群成員直接在桌面版或 iOS / Android 手機端輸入 `/vote`、`/arcade`、`/order`、`/poll [題目]`、`/wheel`、`/team`、`/race`、`/rank`、`/h5` 即可 24/7 使用。
- **若暫時仍需在本機跑 Polling 模式**：
  ```bash
  BASE_URL=https://your-api.example.com \
  BOT_TOKEN=<your-bot-token> \
  H5_URL=https://<PROJECT_ID>.web.app \
  pnpm bot
  ```

---

## 步驟五：更換 BOT Token 或 Webhook Secret 時如何更新 Secret Manager

```bash
# 以互動方式寫入新版本（不留 shell history）
read -r -s -p "新的 BOT_TOKEN: " NEW_TOKEN && echo ""
printf '%s' "$NEW_TOKEN" | gcloud secrets versions add luckytalk-bot-token \
  --data-file=- \
  --project <PROJECT_ID>
unset NEW_TOKEN

# 觸發 Cloud Run 產生新 revision 套用 latest 版本
gcloud run services update luckytalk-h5-arcade \
  --region asia-east1 \
  --project <PROJECT_ID> \
  --update-secrets=BOT_TOKEN=luckytalk-bot-token:latest
```

> 更換 `WEBHOOK_SECRET` 步驟相同，只需把 Secret 名稱換成 `luckytalk-webhook-secret`，或直接重跑 `./scripts/deploy-firebase.sh`。

### 異常回滾（Rollback）

若新版部署有異常，可一行切回上一個正常的 Cloud Run Revision：

```bash
gcloud run revisions list --service luckytalk-h5-arcade --region asia-east1 --project <PROJECT_ID>
gcloud run services update-traffic luckytalk-h5-arcade \
  --to-revisions <上一個Revision名稱>=100 \
  --region asia-east1 \
  --project <PROJECT_ID>
```
