# LuckyTalk H5 應用設計與開發指南

本指南面向在 `luckytalk-vote-bot` 基礎上開發或擴充 LuckyTalk H5 互動應用的工程師，整理了身分驗簽、即時連線、手機觸控與靜態資源打包的實戰規範。部署與維運規格請另見 [`docs/deploy/README.md`](./deploy/README.md)。

---

## 1. H5 啟動、驗簽與 Bridge 1.2（§17）

1. **允許網域白名單（`webAppDomains`）**：
   - 任何透過 BOT `webApp` 按鈕開啟的網址，其純主機名（不含 `https://` 與路徑）必須先加入 BOT 的 `webAppDomains` 清單，且必須為正式 **443 HTTPS**（不可為 `localhost`、IP 或自簽憑證對外站）。
   - 本機開發測試時可使用 `h5.localtest.me`（參考根目錄 `README.md` 的 `pnpm h5` 範例）。
2. **啟動參數與 HMAC-SHA256 驗簽**：
   - LuckyTalk 桌面端／手機端開啟 H5 時會在 URL fragment 帶入 `#ltWebAppData=<initData>`（內含 `user`、`roomId`、`memberCount`、`role`、`auth_date`、`hash` 等欄位）。
   - 後端必須以 `BOT_TOKEN` 衍生的密鑰驗證 `hash`（實作見 `src/cli/h5-demo.ts` 與 `src/cli/h5-arcade.ts`），不可直接信任前端傳來的 `uid`。
3. **Bridge 1.2 能力**：
   - 可透過 `window.LuckyTalkWebApp`（或 `getInitData()`）取得／重簽最新 `initData`，並取得主題（`light`/`dark`）與房間資訊。
   - 除錯 H5 Bridge 可在本機啟動 `pnpm h5:lab`（正式環境 `ENABLE_H5_LAB=false` 會自動關閉 `/api/upload`、`/download/*`、`/api/events`）。

---

## 2. 統一服務架構與持久化

- **單體入口**：正式服務由 `src/cli/cloud-server.ts` 統一提供 BOT Webhook（`/webhook`）與 H5 路由（`/arcade`、`/ttt`、`/api/*`、`/ws/arcade`）。
- **雙後端存儲抽象（`src/cloud/kvBackend.ts`）**：
  - `FIRESTORE_ENABLED=true`（Cloud Run 預設）：使用 `src/cloud/firestoreStore.ts` 寫入 Cloud Firestore（以 `FIRESTORE_PREFIX` 隔離環境）。
  - `FIRESTORE_ENABLED=false`（Docker / 本機預設）：使用 Node 22 內建 `node:sqlite` 寫入 `DB_PATH`。
- **容器安全退出**：`cloud-server.ts` 監聽 `SIGTERM` 進行狀態 flush 與關閉 WS 連線，新增需要持久化或長連線的模組時請一併掛進 shutdown 流程。

---

## 3. 多人即時同步架構（SSE + WebSocket 雙通道）

H5 互動拼盤採用 **「SSE 房間廣播 + WebSocket 高頻遊戲同步 + HTTP 自動降級」** 架構：

1. **房間事件流（SSE）**：`/api/arcade/events`、`/api/ttt/events` 負責大廳狀態、福委會投票／團購／抽獎與低頻回合更新。
   - 反向代理必須設定 `proxy_buffering off` 與至少 `3600s` 讀取逾時。
2. **高頻即時同步（WebSocket `/ws/arcade`）**：用於鋼鐵突擊（`metal/sync`）與 GT3 賽車（`race/sync`）的低延遲雙向傳輸。
   - 升級握手透過查詢參數 `?hub=<hubId>&initData=<initData>` 驗簽後才建立連線（`maxPayload: 128KB`），並以 25s `ping`/`pong` 保活。
   - **Firebase Hosting 限制**：Firebase Hosting rewrites **不支援 WebSocket Upgrade**。因此部署在 `.web.app` 時，請透過環境變數 **`WS_ORIGIN=wss://<CLOUD_RUN_HOST>`** 讓前端直連 Cloud Run；若未設定或 WS 斷線，前端應保留指數退避重連並自動降級回 HTTP POST/輪詢。
3. **單實例限制**：SSE 與 WebSocket 連線目前保存在單一 Node 進程記憶體中，正式環境必須維持 **`replicas: 1` / `max-instances: 1`**。

---

## 4. 手機友善與橫向沉浸式設計規範

LuckyTalk 手機端（iOS / Android WebView）的操作體驗須遵守以下實作準則（範例見 `src/cli/h5-arcade.ts`、`src/cli/h5-metalslug-client.ts`、`src/cli/h5-racing-client.ts`）：

1. **安全區域與動態視窗**：
   - `<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">`
   - 邊界與固定底欄加上 `env(safe-area-inset-top/bottom/left/right)`，避免被瀏海或 Home Indicator 遮擋。
   - 全螢幕或橫向滿版容器使用 `height: 100dvh`（以 `100vh` 作為 fallback），避免手機瀏覽器網址列伸縮造成畫面被裁切。
2. **防止手勢衝突與誤觸**：
   - 遊戲畫布、虛擬搖桿與觸控按鈕區一律加上 `touch-action: none; user-select: none; -webkit-user-select: none; overscroll-behavior: contain;`。
   - 攔截 `contextmenu`（`e.preventDefault()`），避免長按觸發系統右鍵／選字選單。
3. **多指觸控與防卡鍵（必要）**：
   - 使用 Pointer Events（`pointerdown`/`pointermove`/`pointerup`/`pointercancel`/`lostpointercapture`）搭配 `el.setPointerCapture(e.pointerId)`，讓手指滑出按鈕外放開仍能正確釋放。
   - 每顆動作按鈕以 `Set` 追蹤 `pointerId`（支援多指同時按住移動＋射擊＋跳躍）。
   - **必須**監聽 `window.blur` 與 `document.visibilitychange`（`document.hidden`），統一清空按鍵旗標、`pointers` Set、搖桿狀態、`setInterval` 連發計時器與 `.held` 樣式，避免切換 App 或跳通知後出現按鈕卡死。
   - 單發脈衝動作（跳躍／揮刀／手雷）在 `pointerup` 可保留約 `45ms` 再歸零，避免同幀點擊漏觸發。
4. **橫向沉浸模式（Landscape Mode）**：
   - 以 `@media (orientation:landscape) and (hover:none) and (pointer:coarse)` 將控制台切換為 `position: fixed; inset: 0`，畫布 `object-fit: contain`，虛擬搖桿與動作鈕半透明疊在左右下角。
   - 全螢幕切換時嘗試呼叫 `screen.orientation.lock('landscape')`（包在 `try/catch` 與 `.catch()` 中，不支援的 WebView 靜默忽略），並提供「✕ 退出橫向」按鈕切換 `body.landscape-off`。

---

## 5. 靜態資源與 Docker 打包規範

- **路徑解析**：靜態資源（如 `assets/metal/*.png`）請使用 `new URL('../../assets/...', import.meta.url)` 讀取，確保無論在 `tsx src/...` 開發模式或編譯後的 `dist/` 都能正確定位。
- **白名單快取路由**：靜態端點（如 `/api/arcade/assets/metal/<file>.png`）須使用白名單 `Set` 驗證檔名，防止路徑穿越，並搭配記憶體快取與 `Cache-Control` 標頭。
- **Docker 映像檔**：`Dockerfile` 的 `runtime` stage 必須包含對應的 `COPY assets ./assets`（以及 `tsconfig.build.json` 須涵蓋新加入的 `src/cli/h5-*.ts` 檔案）。
- **優雅降級**：遊戲內的外部雪碧圖／圖片載入失敗時應自動降級回程序化 Canvas 繪製，確保無素材或網路異常時仍可正常遊玩。
