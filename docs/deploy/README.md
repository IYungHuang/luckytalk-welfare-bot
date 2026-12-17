# 部署總覽與技術規格（Deployment Contract）

本文件同時面向 **後端／維運工程師** 與 **AI 代理（Agent）**，完整定義部署 LuckyTalk 雙向 BOT ＋ H5 互動拼盤統一服務（`src/cli/cloud-server.ts`）所需的系統規格、環境變數契約、反向代理要求與自動驗收標準。

> 若要開發或擴充新的 LuckyTalk H5 互動應用（驗簽、SSE/WebSocket 同步、手機觸控與橫向模式規範），請參考 [H5 應用設計與開發指南](../h5-guide.md)。

---

## 1. 平台選型指南

本服務為標準 **Node.js 22 Docker 容器**，不綁定特定雲端廠商：

| 部署目標                                            | 適用情境                                                   | 儲存方式                                        | 詳細指南                                                      |
| --------------------------------------------------- | ---------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------- |
| **Firebase Hosting + Cloud Run + Firestore**        | 個人／公司快速上線、免管主機、自帶 443 HTTPS、低流量近 \$0 | Cloud Firestore（`FIRESTORE_ENABLED=true`）     | [docs/deploy/firebase.md](./firebase.md)                      |
| **自建 Linux 主機 / VPS / 公司內網（Docker）**      | 已有伺服器、不想開 GCP 帳號、資料需留在公司內網            | 本機 SQLite + Volume（`DB_PATH=/data/vote.db`） | [docs/deploy/docker.md](./docker.md)                          |
| **容器 PaaS（Railway / Fly.io / Render / Zeabur）** | 直接連接 Git repo 自動建置 `Dockerfile` 與 HTTPS           | 掛載持久 Volume + `DB_PATH=/data/vote.db`       | 依本頁規格＋[docs/deploy/docker.md](./docker.md) 設定環境變數 |

---

## 2. 基礎設施硬性規格（Infra Contract）

部署到任何平台都必須滿足以下 5 項條件：

1. **Runtime**：Node.js ≥ 22.13 或使用專案根目錄的 `Dockerfile`（編譯入口為 `node dist/cli/cloud-server.js`）。
2. **監聽位址**：容器監聽 `0.0.0.0:${PORT}`（預設 `8080`）。
3. **正式 443 HTTPS 網域**：LuckyTalk 契約（§17.1、§18.4）規定 H5 與 Webhook 必須使用可公開解析且具正式憑證的 **443 HTTPS**（不可為 `localhost`、內網 IP 或自簽憑證）。
4. **單實例部署（`replicas: 1` / `max-instances: 1`）**：H5 互動拼盤使用 SSE（`/api/arcade/events`、`/api/ttt/events`）與 WebSocket（`/ws/arcade`）即時廣播給同房玩家，目前須保持單實例以共享即時連線狀態。
5. **反向代理 SSE 與 WebSocket 設定**：若前方有 Nginx / Caddy / Load Balancer：
   - 對 SSE 路由（`/api/arcade/events`、`/api/ttt/events`）必須**關閉回應緩衝（`proxy_buffering off`）**並將讀取逾時設為至少 `3600s`。
   - 對 WebSocket 路由（`/ws/arcade`）必須轉發 `Upgrade` 與 `Connection "upgrade"` 標頭（若前端網域經由不支援 WS Upgrade 的 CDN／Hosting，如 Firebase Hosting，請設定 `WS_ORIGIN` 指向直連的 `wss://` 服務網址）。
   - 對 `/api/**` 與 `/webhook` 不可快取（`Cache-Control: no-store`）。

---

## 3. 環境變數契約（對齊根目錄 `.env.example`）

| 變數名稱            |       必填       | 機密 | 預設值                              | 取得方式與用途                                                                             |
| ------------------- | :--------------: | :--: | ----------------------------------- | ------------------------------------------------------------------------------------------ |
| `BOT_TOKEN`         |        ✅        |  是  | 無（生產環境缺失會拒絕啟動）        | LuckyTalk 桌面版 BOT 詳情 →「**API Token**」→ 按「發行」                                   |
| `BOT_API_BASE`      |        ✅        |  否  | 無                                  | LuckyTalk 後端 API 基底網址（如 `https://your-api.example.com`，不含結尾斜線）             |
| `H5_URL`            |        ✅        |  否  | 無                                  | 本服務對外公開的 443 HTTPS 網址（如 `https://bot.example.com`）                            |
| `WEBHOOK_SECRET`    | Webhook 模式必填 |  是  | 空（留空則停用 `/webhook`）         | LuckyTalk BOT 詳情 →「**Webhook 推送網址**」套用後彈出的一次性「**Webhook 簽章密鑰**」     |
| `WEBHOOK_PATH`      |        否        |  否  | `/webhook`                          | Webhook 接收路徑                                                                           |
| `HOST` / `PORT`     |        否        |  否  | `0.0.0.0` / `8080`                  | HTTP 伺服器監聽位址與連接埠                                                                |
| `FIRESTORE_ENABLED` |        否        |  否  | Cloud Run 為 `true`，其餘為 `false` | `true` 使用 Cloud Firestore；`false` 使用本機 SQLite                                       |
| `DB_PATH`           |        否        |  否  | `:memory:`                          | `FIRESTORE_ENABLED=false` 時的 SQLite 路徑，生產環境請設為持久磁碟如 `/data/vote.db`       |
| `FIRESTORE_PREFIX`  |        否        |  否  | `lt_`                               | Firestore 集合前綴，可用於隔離測試站（`lt_`）與正式站（`lt_prod_`）                        |
| `ENABLE_H5_LAB`     |        否        |  否  | `false`（生產環境）                 | 正式環境維持 `false`（關閉 `/api/upload`、`/download/*` 等開發測試端點）                   |
| `WS_ORIGIN`         |        否        |  否  | 空（同源 `ws(s)://`）               | 外部 WebSocket 基底網址（如 `wss://...run.app`），用於 Firebase Hosting 等不代理 WS 的環境 |

---

## 4. LuckyTalk 桌面版必要設定清單

服務啟動並取得 `https://<YOUR_DOMAIN>` 後，在 LuckyTalk 桌面版 BOT 詳細頁完成以下 4 步：

1. **API Token**：按「發行」取得值填入 `BOT_TOKEN`。
2. **可回覆**：開啟「允許回覆」。
3. **H5 允許網域**：新增 `<YOUR_DOMAIN>`（**只填主機名**，不含 `https://` 與路徑）。
4. **Webhook 推送網址**：填入 `https://<YOUR_DOMAIN>/webhook` 並按「套用」，將彈出的「Webhook 簽章密鑰」填入 `WEBHOOK_SECRET` 並重啟／更新服務；最後將 BOT 邀請進目標群組。

---

## 5. 自動化驗收標準（Verification）

部署完成後執行以下 4 條檢查，全部符合預期即代表部署就緒：

```bash
DOMAIN="https://<YOUR_DOMAIN>"

# 1. 健康檢查：必須 HTTP 200，且 ok=true, webhook=true, commandsRegistered=true
curl -sS -w "\nHTTP %{http_code}\n" "${DOMAIN}/api/health"

# 2. H5 互動拼盤首頁：必須 HTTP 200
curl -sS -o /dev/null -w "GET /arcade -> HTTP %{http_code}\n" "${DOMAIN}/arcade"

# 3. 開發測試端點已關閉：必須 HTTP 404
curl -sS -o /dev/null -w "GET /download/blocked.exe -> HTTP %{http_code}\n" "${DOMAIN}/download/blocked.exe"

# 4. Webhook 驗簽守門正常：無簽章 POST 必須 HTTP 401
curl -sS -X POST -d '{}' -o /dev/null -w "POST /webhook (no sig) -> HTTP %{http_code}\n" "${DOMAIN}/webhook"
```

---

## 6. 常見錯誤排錯表（Troubleshooting）

| 現象 / 錯誤碼                             | 原因                                                             | 解法                                                                                                |
| ----------------------------------------- | ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| 啟動報 `缺少必要環境變數 BOT_TOKEN`       | 生產環境未注入 `BOT_TOKEN`                                       | 檢查 Secret Manager 或 `.env` 是否有 `BOT_TOKEN`                                                    |
| 日誌出現 `HTTP 401 code -11001`           | `BOT_TOKEN` 填錯（常誤填成 GitLab Webhook Secret Token）         | 到 LuckyTalk BOT 詳情的「API Token」重新發行並更新 `BOT_TOKEN`                                      |
| `/healthz` 回傳 Google 404 頁面           | GCP 前端負載平衡器保留 `/healthz` 路徑                           | 改打 `/api/health`                                                                                  |
| H5 頁面顯示 `驗簽失敗`                    | 直接從外部瀏覽器開啟（無簽章）或 `BOT_TOKEN` 與 LuckyTalk 不一致 | 從 LuckyTalk 群組點卡片開啟，並確認 `BOT_TOKEN` 正確                                                |
| 群組點 H5 按鈕打不開                      | 網域未加入白名單或未走 443 HTTPS                                 | 檢查 BOT 詳情「H5 允許網域」是否為純主機名 `<YOUR_DOMAIN>`                                          |
| H5 即時對戰畫面不同步／常斷線             | 反向代理開啟了 response buffering 或逾時過短                     | 對 `/api/arcade/events` 與 `/api/ttt/events` 關閉 `proxy_buffering` 並設 `proxy_read_timeout 3600s` |
| 鋼鐵突擊／賽車 WS 連不上（退回輪詢）      | 反向代理未轉發 WS Upgrade，或自建 Firebase 專案未設 `WS_ORIGIN`  | Nginx 對 `/ws/arcade` 加 `Upgrade`/`Connection "upgrade"`；Firebase Hosting 環境設定 `WS_ORIGIN`    |
| Webhook 回傳 `503 WEBHOOK_NOT_CONFIGURED` | 未設定 `WEBHOOK_SECRET` 或 `BOT_API_BASE`                        | 補齊這兩個環境變數並重啟容器                                                                        |
