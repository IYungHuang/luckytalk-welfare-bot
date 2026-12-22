# AGENTS.md

LuckyTalk 雙向 BOT（契約 v0.11.0）：`/vote` 投票＋互動拼盤 H5（`/arcade` 含鋼鐵突擊雙人合作、賽車、三連勝等），附完整假後端。接真後端只需 `BASE_URL` 與 `BOT_TOKEN`。

## 環境

- **Node ≥ 22.13**（`node:sqlite` 免旗號；22.5–22.12 需 `--experimental-sqlite`）
- **pnpm** 安裝（`corepack enable`，lockfile 固定 pnpm@10）
- 本機 `python3` 是 3.9：`scripts/slice_metal_sprites.py` 需較新 Python＋Pillow 才能跑；`assets/metal/` 的切片 PNG 已產出，一般改前端不需重跑

## 常用命令

```bash
pnpm install
pnpm test           # vitest run：單元＋e2e（e2e 自進程起假後端，無需手動啟動）
pnpm typecheck      # tsc --noEmit
pnpm format:check   # / pnpm format
pnpm fake           # 單跑假後端（除錯用）
pnpm bot            # 單跑 BOT（需 .env：BOT_TOKEN 等）
pnpm cloud          # cloud-server（H5 拼盤＋cloud 房間，Docker 也是它）
pnpm smoke          # 對真後端冒煙測試：BASE_URL BOT_TOKEN ROOM_ID [TARGET_UID] [H5_URL]
pnpm h5             # H5 示範頁：BOT_TOKEN CERT=*.pem KEY=*.key（網域須 h5.localtest.me，見 README）
pnpm h5:lab         # H5 除錯實驗室（BOT_API_BASE BOT_TOKEN；正式預設關閉，需 ENABLE_H5_LAB=true）
pnpm build:h5       # tsc -p tsconfig.build.json → dist/（只編 contract/bot/cloud/h5-*）
```

## 架構（src/）

- `contract/types.ts` — 雙向 API 契約型別，唯一事實來源
- `bot/` — BOT 主體：poller、webhookServer、tally、editQueue（編輯每秒最多合併 1 次）、render、parseCommand
- `fake-backend/` — 假後端完整 API（messages/interactions/markdown/webapp/typing/clock），e2e 直接 import 起用
- `cloud/` — Firestore 存儲（`firestoreStore.ts`）與 cloud 房間：`metalslug.ts`、`racing.ts`、`leaderboard.ts`、`welfare.ts`、`kvBackend.ts`
- `cli/` — 可執行入口：`cloud-server.ts`（本體）、`fake-backend.ts`、`h5-arcade.ts`、`h5-metalslug-client.ts`、`h5-racing-client.ts`、`h5-ttt.ts`、`smoke.ts`、`h5-lab.ts`
- `test/` — `bot/`（poller/render/tally/webhook）、`cloud/`、`e2e/`（`helpers.ts` 的 `startHarness` 起假後端）、`fake-backend/`、`fixtures/`

## 運行模式與環境變數（見 `.env.example`）

- `FIRESTORE_ENABLED`：`true` 用 Firestore（Cloud Run 預設），`false` 用 `node:sqlite`＋`DB_PATH`（Docker 預設）
- `BOT_TOKEN`：`NODE_ENV=production`（或 `K_SERVICE`＝Cloud Run）未設會拒啟動；`WEBHOOK_SECRET` 留空 → 只跑 H5、webhook 回 503
- BOT 端（`src/bot`）讀 `BASE_URL`；cloud-server 讀 `BOT_API_BASE`（`BASE_URL` 為 fallback）——`.env` 照 `.env.example` 用 `BOT_API_BASE`
- `H5_URL`：正式 443 HTTPS 網域，需加進 LuckyTalk BOT 的「H5 允許網域」
- Docker：`docker-compose.yml` 只綁 `127.0.0.1:8080`，對外靠反代 HTTPS；healthcheck 打 `/api/health`
- 部署規格／驗收標準：`docs/deploy/`（`README.md`、`firebase.md`＋`scripts/deploy-firebase.sh`、`docker.md`）

## 慣例

- TS strict＋ESM（`"type": "module"`）；Prettier：tabs、no semi、singleQuote、printWidth 100、**CRLF 行尾**
- 測試用 vitest（`test/**/*.spec.ts`，timeout 20s）；e2e 斷言最後一次 edit 卡片內容而非 edit 次數
- 假後端全在記憶體：重啟即清空 BOT／房間／已註冊指令，BOT 要跟著重啟（手動除錯時注意）
- **不用向量插畫繪圖**：除非使用者指定，畫面美術（載入畫面、背景、角色、場景）不以 SVG 圖形或 CSS 形狀拼成插畫；改用遊戲本身的 3D 引擎算圖或既有素材
- 刻意不做：匿名投票、截止時間、看誰投了什麼
- 改鋼鐵突擊相關先讀 `metal-HANDOFF.md`；AI 素材載入失敗會自動降級回程序化像素圖
