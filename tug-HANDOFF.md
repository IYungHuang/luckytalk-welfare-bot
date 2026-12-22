# 節奏拔河（1v1）＋ Boss 對決（合作討伐）— Handoff

分支：`feat/tug-of-war`（**未 push、未合併**）。1v1 與 Boss 並存在「互動拼盤」遊戲列。

## 分支狀態（4 commits，工作樹乾淨）

| commit    | 內容                                                    |
| --------- | ------------------------------------------------------- |
| `5b2634b` | 1v1 確定性核心＋房間引擎（`tugofwar.ts`）＋測試         |
| `545f858` | 1v1 接線 `h5-arcade`（端點＋WS 推送＋節拍過期）         |
| `258fc1b` | 1v1 客戶端（Three.js 舞台＋節拍判定＋卡牌）             |
| `d9bbb19` | Boss 核心＋房間＋20 項測試＋3D 客戶端＋`h5-arcade` 接線 |

## 檔案地圖

| 檔案                                       | 角色                                                              |
| ------------------------------------------ | ----------------------------------------------------------------- |
| `src/cloud/tugofwar.ts` (629L)             | 1v1 核心：純函式拍解析、房間引擎、tick                            |
| `src/cloud/tugboss.ts` (568L)              | Boss 核心：同架構鏡像（2~4 人合作）                               |
| `src/cli/h5-tugofwar-client.ts` (997L)     | 1v1 客戶端（3D 舞台＋2D 降級＋SFX）                               |
| `src/cli/h5-boss-client.ts` (1066L)        | Boss 客戶端（岩魔/盾殼/狂暴/震地/繩索/村民）                      |
| `src/cli/h5-arcade.ts`                     | 伺服器接線：端點（L6049~6185）、WS 推送（L1051/L1068）、tick 呼叫 |
| `test/cloud/tugofwar.spec.ts` (503L)       | 1v1 核心單元                                                      |
| `test/cloud/tugofwarWiring.spec.ts` (166L) | 1v1 接線                                                          |
| `test/cloud/tugboss.spec.ts` (439L)        | Boss 核心＋接線（20 項）                                          |

## 快速開始（本機試玩）

```bash
pnpm h5:lab   # 開發環境 BOT_TOKEN 可省；預設 PORT=8080
```

- 1v1：兩個分頁 `http://127.0.0.1:8080/dev/arcade?uid=u1&name=玩家一&tab=tug`、`uid=u2...`
- Boss：`...&tab=boss`，開 **2~4 個分頁**（`uid=player-1..4`）
- 任一玩家按「開始」（Boss 為「開始討伐」）→ 倒數 → 每拍點舞台＝拉繩

真機：`BOT_TOKEN=<token> PORT=8790 pnpm h5:lab` ＋ cloudflared tunnel，網域加進 BOT「允許網域」後聊天室 `/h5 https://<網域>/`。

## 規則摘要

### 1v1（`tug`）

- 三小節 72→84→96 BPM、先贏 2 節者勝；旗位被推過勝線（±8）該節告負
- 判定 perfect/good/miss/skip；連續 Perfect 節奏流（+5%/段、上限 10 段）
- 卡：拉力×1.6、護牆 3 拍、減速對手 2 拍×0.6、大招 3 拍×1.8（需 3 連 Perfect）
- 能量：perfect+2／good+1／miss−1，上限 10

### Boss（`tugBoss`）

- 2~4 人合作；**勝**＝Boss 150 HP 歸零、**負**＝旗 ≤ −8
- 全隊拉力同時做兩件事：推旗＋傷害（×4）
- 72 BPM、拍窗 833ms；Boss 固定拍序驅動：
  - 開場第 0 拍無敵＋全員眩暈 1 拍
  - **震地**：每 6 拍（反拉 0.8＋擊退 4＋全員眩 1 拍）；震後 HP>25% 上 2 拍護盾（傷害×0.3）
  - **狂暴**：HP 首次 ≤25% 觸發 6 拍（反拉 0.9、受擊×0.5）
- 卡：齊心聚力×1.5、破盾錘×2＋破盾、護村（抵下次震地）、氣合（旗+3）、全村爆發 2 拍×2（需任一隊友 3 連 Perfect）

## 鐵律與關鍵設計（改動前必讀）

1. **確定性**：核心結果只由（beatIndex、各玩家 quality、各玩家 card、狀態）決定；`random`/`Date.now` 不進核心模擬。時間戳只用於「缺勤輸入過期視作 skip」的 tick 便利判定（`bossTick`/`tugTick`）。
2. **遙測信任模型**：quality 由客戶端本地節拍時鐘判定後上送，伺服器照單全收（同 racing）。客戶端節拍時鐘在每次拍解析時重新錨定（`downbeatAt = now`），tap 驅動、非時鐘驅動。
3. **提交即記名（最容易踩的坑）**：任一提交（節奏**或**牌）就算該玩家本拍已記名，全隊記名**立即解析**。因此：
   - **出牌者必須「先出牌＋敲節拍」（合併成一筆提交），最後一人只敲節拍**來觸發解析；
   - 若最後一人先出牌 → 該拍以「skip＋牌」結算，他本拍變 miss；
   - 已敲過節拍的拍再出牌 → 客戶端把牌延到下一拍（`doCard` 守衛）。
   - 1v1 與 Boss 語義完全相同（`hadBoth` / `allIn` 都是「任一輸入即算」）。
4. 客戶端 `doTap` 永不攔截遲到拍（遲到＝miss 照提交，只擋 f<−0.25 的「太早」）。
5. 風格：tabs、no semi、singleQuote、printWidth 100、**CRLF 行尾**；測試 vitest。

## API 表面（`h5-arcade`，action 制）

- `tug/join|leave|start|beat|reset|share`、`tugboss/join|leave|start|beat|reset|share`
- WS 同名訊息（`{type:'tug/beat'|'tugboss/beat', quality, card?}`）；bridge `post` 自動帶 `{initData, hubId}`
- 狀態推送：SSE（`/api/arcade/events`，心跳 ~25s）＋端點回應直接帶 `tug`/`tugBoss`

## 除錯鉤子

- 1v1 客戶端：`window.__TUG_ON_STATE__`
- Boss 客戶端：`window.__BOSS_ON_STATE__`、`window.__BOSS_DEBUG__()` → `{S, myUid, downbeatAt, windowMs, submittedBeatNo, lastTappedQuality}`
- 假後端全在記憶體：重啟即清空，BOT 要跟著重啟

## QA / 測試

- 單測：`pnpm test`（326/326 綠，26 files）；`pnpm typecheck`、prettier（本次檔案）皆過
- Headless QA 腳本：`/private/var/folders/cx/.../T/opencode/boss-qa.mjs`（CDP 9337、BASE 8791、截圖同目錄 `boss-qa/`），tug 版同資料夾。
  **QA 鐵律**（血淚教訓）：
  - 鏡像 tug-qa 的 tap-along：`tap(A); sleep(~100); tap(B); poll fb 前進`，**不可**加 f>0.75 攔截、**不可**只輪詢客戶端 cache 等拍（那不會觸發伺服器 tick，拍會卡死）
  - 出牌順序照「鐵律 3」：出牌者先出牌＋敲，最後一人只敲
  - 改 `h5-arcade`/core 後 lab server **必須重啟**（`PORT=8791 pnpm h5:lab`）
- QA 已驗證：Boss 勝（35 拍、全招式觸發）＋負（9 拍）、雙視角結果視窗、0 console/page error；截圖在 `T/opencode/boss-qa/*.png`

## 已知事項 / 待辦候選

- **push＋merge** 到主線（目前只在本地 `feat/tug-of-war`）
- 3~4 人 Boss 實測（QA 只跑 2 人）；ult（全村爆發）尚未在活體遊戲觸發（需 3 連 Perfect 後出牌）
- 平衡性：2 人 Perfect 約 35 拍勝；震地眩暈拍是主要失分點（可調 `SLAM_STUN`/`SLAM_KNOCK`）
- repo 有 9 個非本任務檔案 prettier 不乾淨（`package.json`、`metal-HANDOFF.md`、aquarium/tetris 相關等）——**既有的，別順手改進本分支**
- 刻意不做：匿名、截止時間、看誰投了什麼（同 1v1 投票慣例）
