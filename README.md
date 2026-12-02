# LuckyTalk 投票 BOT＋假後端

依 LuckyTalk 雙向 BOT 契約 `bot-two-way-api-contract.md` **v0.9.1**（§19.1 `memberCount`；v0.9.0 新增的格式與元件未用到）（micro-desktop-gp 分支 `feat/bot-fullfunction`）實作。
後端還沒做 BOT 雙向 phase 2，先用本 repo 的假後端開發；接真後端時只改 `BASE_URL` 與 `BOT_TOKEN`。

需要 Node ≥ 22.13：資料庫用 Node 內建的 `node:sqlite`，22.5–22.12 要加 `--experimental-sqlite` 才能用，22.13 起不必（[官方文件](https://nodejs.org/api/sqlite.html) History 表）。執行時會印一行 ExperimentalWarning，無害。

```bash
pnpm install
pnpm test          # 單元＋端對端
pnpm typecheck
```

## 用法

```
/vote 午餐吃什麼 | 便當 | 麵 | 飯
/vote 這週哪幾天有空 | 一 | 二 | 三 --multi
```

- 卡片：Markdown 內文，票數條在程式碼區塊裡；一個 `select`（單選 `maxValues: 1`，複選＝選項數）；一顆「結束投票」，`allowedUids` 只放發起人。
- 重選＝改票。同一個 `interactionId` 只算一次。
- 結束後改成最終結果，`components` 與 `buttons` 都送 `null` 移除。
- 刻意不做：匿名、截止時間、看誰投了什麼。

## 手動跑

```bash
PORT=8787 pnpm fake
# 另一個終端：建 BOT 與房間
curl -s localhost:8787/__test/bots  -d '{"botId":7,"uid":"bot-vote","token":"ltbot-dev"}'
curl -s localhost:8787/__test/rooms -d '{"roomId":100,"members":["u1","u2","u3"],"bots":[7]}'
BASE_URL=http://127.0.0.1:8787 BOT_TOKEN=ltbot-dev DB_PATH=./vote.db pnpm bot
# 假後端資料全在記憶體：重啟假後端（BOT、房間、已註冊的指令都會清空）就要一起重啟 BOT
# 模擬 u1 打指令（走契約的真實路徑，x-test-uid 代替登入）
curl -s localhost:8787/api/bot/command/invoke -H 'x-test-uid: u1' \
  --data-urlencode roomId=100 --data-urlencode botId=7 --data-urlencode command=vote \
  --data-urlencode 'args=午餐 | 便當 | 麵'
curl -s localhost:8787/__test/rooms/100/messages
```

## 接桌面看畫面（開發橋接）

桌面 `feat/bot-fullfunction` 有開發專用的 `src/utils/devFakeBotBridge.ts`（只在 dev 掛上 `window`）。

1. 照上面「手動跑」起假後端、建 BOT（`/__test/bots`）、起 BOT。房間不用建，橋接會建。
2. 桌面 `npm run dev`，登入真站，點進要測的房。
3. DevTools console：`startFakeBotBridge()`（預設 `{ base: 'http://127.0.0.1:8787', botId: 7 }`，可另給 `roomId`）。
4. 在輸入框打 `/vote 午餐 | 便當 | 麵`。停止：`stopFakeBotBridge()`。

橋接做的事：

- 把假後端的房間設成目前這個真實房，成員照抄真實群組的人類成員（`memberCount` 才對），但只有登入的人能真的打指令。
- `command/invoke`、`interaction/press`、`room-commands` 改打假後端，帶 `x-test-uid`，不帶真站 token。
- 每 0.3 秒輪詢 `/__test/rooms/:id/messages` 與 `/__test/results`，餵給 `onWsMessage`、`applyBotMessageEdit`、`applyResult`。

假後端為此提供 CORS（回映 `Origin`）與 §19.1 的 `GET /api/bot/room-commands`。
訊息會寫進桌面的本機表；只接主房，不接討論串。

## 結構

| 路徑                    | 職責                                                                                                                                                                                                             |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/contract/types.ts` | 契約型別與錯誤碼                                                                                                                                                                                                 |
| `src/fake-backend/`     | 假後端：`updates`（§4.2 長輪詢）、`messages`（§4.3 發訊、§10 編輯）、`interactions`（§9.3 觸發、§16.3 select、§9.5 ack）、`commands`（§19.1）、`validate`、`markdown`（§15.2 子集）、`testRoutes`（`/__test/*`） |
| `src/bot/`              | 投票 BOT：`apiClient`、`poller`、`handlers`、`tally`（計票規則）、`store`（SQLite）、`render`、`editQueue`、`parseCommand`                                                                                       |
| `test/`                 | 假後端每條規則、計票單元測試、端對端（三人投票）                                                                                                                                                                 |

## 與契約的對照與限制

- **編輯限流**（§10.2 第 5a 列）：每支 BOT 對每則訊息每秒至多編輯 1 次。BOT 用 `editQueue` 合併成最新狀態，每秒最多送一次；遇到 429 依 `Retry-After` 重試。
- **同一人連續改票**：§9.3 第 7 列規定同一人對同一元件已有未逾期的 pending 互動時，回傳那一筆、不建新的。BOT 通常在幾十毫秒內 ack，實務上不會撞到；但在 BOT 還沒 ack 之前重選，第二次會被併回第一次。
- **假後端沒做的**：§2 訊息投遞（BOT 收不到 `message` update）、§4.4／§4.5 檔案、§16.1 卡片形狀（只擋 `target`）、§17 H5、§18、§19.2／§19.3、命名連結的 Markdown 解析。
- **契約 v0.8.1 才定義 `command` update 的形狀**（v0.8.0 只寫「另加 'command'」）。
- 未量：手機會不會畫 `select` 元件。
