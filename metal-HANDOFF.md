# Handoff — 鋼鐵突擊（IRON SLUG）2–4 人線上合作遊戲

最後更新：2026-12-18（護甲、牢籠 POW、組隊大廳與選人畫面；待做：角色配備、金幣補給站、Boss 調整）

---

## 0. 這次接手的中斷點（2026-12-18）

### 0.1 本輪已完成（皆已 push 到 `feat/verify-bot`，**尚未部署**）

| commit    | 內容 |
| --------- | ---- |
| `ab04a57` | 敵人攻擊性回調到「昨天以前」與「過度放寬」之間；移除叢林前景誤畫的頂端 14×18 深色方塊；蛇空中盤蛇／落地爬行＋程序化蛇行（不再兩幀互切）；蛋落地 0.38s 壓扁抖動再孵化 |
| `64df81c` | **護甲**（`ARMOR_MAX = 3`，每層擋一擊＋1.2s 無敵，死亡歸零，HUD 第二列右側盾格＋角色淡藍光圈）；救 POW +1 護甲；**牢籠 POW**（每關 1–2 個、地面、`CAGE_HP = 6`，子彈／小刀／手雷可破，+2 護甲 +2000 分）；Gemini 生成牢籠雪碧圖 |
| `69b03ce` | **組隊大廳**：角色 `charId` 與玩家編號 `slot` 拆開（可重複角色，舊資料 fallback `slot`）；準備確認＋3 秒倒數（伺服器 `tickMetalLaunch` 冪等開局）；名牌（代表色底＋白字＋YOU）、多人腳底光圈、隊友畫面外邊緣箭頭；修 P3/P4 HUD 顯示成藍色 2UP |

### 0.2 選人畫面與工作區

- ~~未提交~~ 已提交 `5da59a8`：**畫布選人畫面**——大廳時畫面中央 4 張角色卡（`charCardRects()`，點畫布選人，金框＋跑動動畫，左上角代表色標籤顯示誰選了它），頂部隊員卡，倒數覆蓋層。已用 h5-lab 實測點選＋加入正常；typecheck／225 測試通過。
- `package.json`：只有行尾（CRLF/LF）差異，內容沒變，一直刻意不提交。`.firebase/` 為使用者既有檔。

### 0.3 已和使用者確認、待實作（依序）

1. **角色開局配備**（目前角色純外觀；選人卡上的定位文字 `CHAR_META[].trait` 尚無效果，會誤導）

   | 角色 | 定位 | 開局配備 |
   | ---- | ---- | -------- |
   | 馬可 | 突擊手 | 重機槍 H 60 發 |
   | 菲奧 | 偵察兵 | 開局 1 層護甲 |
   | 塔馬 | 重火力 | 火箭 R 15 發 |
   | 英里 | 爆破手 | 手榴彈 10 顆（其他人 6） |

   子彈打完回手槍。注意伺服器 `startMetalMission` 會把 `weapon/ammo/grenades` 重設為預設值，client `createWorld` 初始化玩家時也要套用（依 `charOf(player)`）。

2. **金幣＋補給站**（只在單關內有效，不跨關、不做共用金幣池）
   - 取得：擊殺 +1、勳章 +5、救 POW +5、打破牢籠 +10；HUD 顯示。
   - Boss 區前一段放補給站，走近跳 3 選項，各自用自己的錢，每項每人限買一次：護甲 +1（15）、手榴彈 +5（10）、H 補滿（20）。
   - 金幣只在本機計算即可（與護甲相同）；若要給隊友 HUD 看，需改兩條同步路徑（見 0.4）。

3. **Boss 調整**（因補給站讓玩家變強）：血量 +20%、出招間隔再縮 10%、第二階段（半血後）頻率再提高。血量在 `startMetalMission` 的 `bossMaxHp` 計算；出招間隔在 client `bs.attackTimer = bs.phase === 2 ? 1.95 : 2.6`。數值為起點，使用者試玩後再調。

### 0.4 延後／已知缺口

- **隊友看不到彼此護甲**：護甲只在本機。要顯示需改 `SyncMetalInput`、`syncMetalPlayer`、HTTP `metal/sync`（`h5-arcade.ts` 約 3930 行）與 WS `metal/sync`（約 809 行）兩條路徑，加上 client 遠端套用。
- **隊友邊緣箭頭**只過 typecheck：實測時鏡頭牽引讓兩人都在畫面內，沒觸發到。
- 方塊遊戲（`h5-tetris-client.ts`）音樂律動已在 `fe1e9a7` 完成，與本遊戲無關，一併待部署。

### 0.5 本機測試方式

- 單人：`PORT=8090 FIRESTORE_ENABLED=false DB_PATH=<tmp>/dev.db pnpm cloud` → `http://localhost:8090/arcade`（8080 被別的程式占用）。未登入時 `metal/join`、`metal/start` 回 401 並自動降級單機，**無法測多人功能**。
- 多人：`PORT=8091 pnpm h5:lab` → 兩個隔離瀏覽器（或一般＋無痕）開 `http://localhost:8091/dev/arcade?uid=u1&name=A` 與 `?uid=u2&name=B`。背景分頁的遊戲迴圈會暫停、角色原地挨打，截圖時注意。
- 改 client JS 後要**重啟伺服器**（JS 字串在啟動時 import）；改素材要 bump `ART_SRC` 的 `?v=N`（目前 `v=13`）並把檔名加入 `METAL_ASSET_FILES` 白名單。
- 部署：`scripts/deploy-firebase.sh` 是互動式（含隱藏輸入 secret），必須由使用者在一般終端機執行；用 Claude Code 的 `!` 會在第 2 步讀不到 stdin 而退出。

### 0.6 素材生成

- 用本機 `gemini-api image -m gemini-nano-banana-2.1 ... --out assets/metal/raw/<name>.png`，洋紅 `#FF00FF` 底；可用 `-i` 帶現有雪碧圖當風格參考（漂流木籠、鋼牢受損版即如此生成）。規範見 `.agents/skills/metal-character-sprites/SKILL.md`。
- 牢籠用專屬切片 `scripts/slice_cage_sheet.py`（所有洋紅透明，否則籠內 POW 會被塗黑擋住）：輸出 `cage_sheet.png` 4×2（欄 0 竹／1 鐵柵／2 鋼／3 漂流木；列 0 完好／1 受損），每格寬度填滿。
- 使用者要求：新物件美術一律用生成圖，不要用程序化繪製（太醜）。程序化只當載入失敗的 fallback。

### 0.7 IP 提醒

角色名（馬可／菲奧／塔馬／英里）與遊戲名接近既有商業作品。新增內容一律用原創設計；若要正式上線，建議改原創角色名與造型。

---

## 0.x 前一輪中斷點（歷史）


上一輪最後的任務是：**「請用大量的雪碧圖繪製，參考 pureanvil 的小人與史萊姆動畫」**。

上次中斷時的狀態：

1. 9 張 AI 原始圖已生成在 `assets/metal/raw/`（5 張雪碧圖＋4 張背景）。
2. 切片腳本 `scripts/slice_metal_sprites.py` 已寫好。
3. 執行腳本時因本機 `python3` 是 3.9，`str | None` 型別註解不支援而直接 Traceback，**尚未產出任何切片 PNG**。
4. 前端仍只使用程序化像素圖，尚未接上 AI 素材。

本次已把上述流程補完並實際進瀏覽器驗證。

---

## 1. 目前狀態

在互動拼盤（`/arcade`）中的 **「🪖 鋼鐵突擊 IRON SLUG」** 已可遊玩，並完成 AI 雪碧圖美術替換。

- **後端 2–4 人合作房間（`src/cloud/metalslug.ts`）**
  - `METAL_MAX_PLAYERS = 4`，自動分配 P1–P4 角色與房主移轉。
  - 4 張關卡：`jungle` 🌴 叢林瀑布、`beach` 🏖️ 搶灘殘骸、`desert` 🏜️ 沙漠峽谷、`citadel` 🏚️ 廢墟要塞。
  - 依玩家人數自動縮放 Boss 血量。
  - **WebSocket（`/ws/arcade`）＋ HTTP 降級同步**：位置／動作／`onGround`、遠端開火特效、戰車駕駛權、鏡頭牽引推進、房主權威敵人同步（`liveEnemies`）、舞台機關狀態（油井、哨塔、油桶、地雷、木箱、隱藏射擊點）、共享擊殺／戰俘／Boss 血量、勝利與全滅判定。
- **前端 Canvas 引擎（`src/cli/h5-metalslug-client.ts`）**
  - 640×360 像素寬螢幕、5 種武器、八方向瞄準、手榴彈、近身小刀、戰車（含動畫履帶與火神砲）、兩階段 Boss。
  - 全螢幕、Web Audio 合成音效、離線／未登入自動單機演練。
  - **手機觸控與橫向沉浸模式**：左側 8 向虛擬搖桿（支援斜上瞄準）、右側多指圓形動作按鈕組（含小刀）、`setPointerCapture` + `blur`/`visibilitychange` 防卡鍵、橫放自動全螢幕疊加透明手把與「退出橫向」按鈕。
- **AI 雪碧圖美術**
  - 手繪風角色／敵人／特種兵／POW／載具／降落傘／油井與舞台機關／Boss／爆炸／4 張關卡背景（擴充於 `assets/metal/*.png`）。
  - 圖片載入失敗或尚未載入時，**自動降級回原有的程序化像素圖**，不會白畫面。

---

## 2. 素材與切片管線

### 原始素材（`assets/metal/raw/`，AI 生成）

| 檔案                                                                  | 內容                       |
| --------------------------------------------------------------------- | -------------------------- |
| `p1_commando_sheet.jpg`                                               | P1 主角 4×2                |
| `enemies_sheet.jpg`                                                   | 敵人＋POW 4×2              |
| `vehicles_props_sheet.jpg`                                            | 載具＋木箱／油桶／爆炸 3×2 |
| `bosses_sheet.jpg`                                                    | 4 隻 Boss 2×2              |
| `bg_jungle.jpg` / `bg_beach.jpg` / `bg_desert.jpg` / `bg_citadel.jpg` | 4 張關卡背景               |

### 切片腳本

```bash
python3 scripts/slice_metal_sprites.py
```

`scripts/slice_metal_sprites.py` 做的事：

1. 以四角取樣背景色，從邊界洪水填充去除洋紅 chroma key。
2. 針對 JPEG 壓縮殘留的洋紅雜點做連通區清除：
   - 小區塊或接觸透明區 → 直接透明。
   - 大面積封閉區（例如盾牌視窗）→ 塗成深色，避免挖洞。
3. 對貼著透明邊緣的洋紅 fringe 做 despill。
4. 每格自動裁切 bbox、等比例縮放、置底對齊，輸出透明 PNG。
5. P2 由 P1 做調色盤置換（紅頭巾→金黃、白背心→水藍）。
6. 背景輸出原生 16:9 `640x360`（下方 56px 會被遊戲地面蓋住）。

> 注意：腳本已加 `from __future__ import annotations`，可在 Python 3.9 執行。需要 Pillow。

### 切片輸出（`assets/metal/*.png`）

| 檔案                                 | 尺寸／格數              | 幀對應                                                               |
| ------------------------------------ | ----------------------- | -------------------------------------------------------------------- |
| `p1_sheet.png`                       | 256×128，4×2（64×64）   | 上排：待機、跑步 1/2/3；下排：持槍待機、蹲射、向上射擊、小刀         |
| `p2_sheet.png`                       | 同上                    | P1 調色盤置換版                                                      |
| `enemies_sheet.png`                  | 256×128，4×2（64×64）   | 上排：步槍兵走路、開火、擲彈兵、盾兵；下排：POW 綁縛、敬禮、狂奔 1/2 |
| `vehicles_sheet.png`                 | 336×168，3×2（112×84）  | 上排：戰車、直升機、裝甲車；下排：木箱、油桶、爆炸                   |
| `bosses_sheet.png`                   | 368×272，2×2（184×136） | 上排：鐵壁巨獸、巨螯裝甲蟹；下排：沙暴重砲車、赤紅女武神             |
| `bg_jungle/beach/desert/citadel.png` | 640×360                 | 4 張關卡背景                                                         |

---

## 3. 程式整合位置

### 靜態資源路由

`src/cli/h5-arcade.ts`

- `METAL_ASSET_FILES` 白名單＋`metalAssetCache`。
- `GET /api/arcade/assets/metal/<file>.png`，只允許清單內檔名，回傳 `image/png` 並快取 1 小時。
- 讀檔路徑：`new URL('../../assets/metal/${file}', import.meta.url)`，dev 與 `dist/` 皆可用。

### Docker

`Dockerfile` runtime stage 增加：

```dockerfile
COPY assets ./assets
```

少了這行，Cloud Run 上所有雪碧圖會 404（但會降級成程序化圖，不一定看得出來）。

### 前端（`src/cli/h5-metalslug-client.ts`）

- `ART_SRC` / `ART`：素材路徑、格數、單格尺寸與載入狀態。
- `artReady(key)`：檢查圖片是否載入完成。
- `drawArt(key, col, row, dx, dy, dw, dh, flash)`：依格號繪製；`flash=true` 時使用 `ART_FLASH` 快取的白橘受擊剪影。
- `drawArtBackdrop(st, camX)`：背景以鏡像方式無縫拼接，視差係數 `0.12`。
- `drawGroundStrip(st, camX)`：原本寫在 `drawBackground` 尾端的地面繪製抽成獨立函式，AI 背景與程序化背景共用。
- 各繪製函式都有 `artReady(...) ? 雪碧圖 : 原程序化` 分支：
  - `drawCommando`：依小刀／蹲下／往上瞄準／移動切幀；P1/P2 分別用 `p1_sheet`／`p2_sheet`。
  - `drawEnemy`：步兵／開火／擲彈兵／盾兵／直升機／裝甲車。
  - `drawTank`：整台戰車一體成形，使用雪碧圖時不再畫程序化履帶與砲管。
  - `drawBoss`：依 `bs.type` 對應 2×2 的格號。
  - POW、木箱、油桶在 `render()` 內切換。
  - `world.blasts`：爆炸時額外疊一張手繪火球，放大＋旋轉＋淡出。

---

## 4. 檔案異動清單

### 本次新增

- `src/cloud/metalslug.ts` — 2 人合作房間狀態機與同步引擎
- `src/cli/h5-metalslug-client.ts` — 前端 Canvas 遊戲引擎（`/api/arcade/assets/metalslug.js`）
- `test/cloud/metalslug.spec.ts` — 房間邏輯與前端 JS 語法測試
- `scripts/slice_metal_sprites.py` — 雪碧圖去背切片工具
- `assets/metal/raw/` — AI 原始圖（9 張）
- `assets/metal/*.png` — 切片後透明雪碧圖與背景（9 張）
- `metal-HANDOFF.md` — 本交接文件

### 本次修改

- `src/cli/h5-arcade.ts` — `metal` 狀態／UI／手機手把／`metal/*` 動作路由＋素材路由
- `src/cli/h5-metalslug-client.ts` — 雪碧圖載入與繪製整合
- `Dockerfile` — 複製 `assets/`

### 既有未提交變更（本次未動到）

- `src/cli/h5-racing-client.ts`

---

## 5. 驗證結果

| 項目               | 結果                                              |
| ------------------ | ------------------------------------------------- |
| `pnpm typecheck`   | 通過                                              |
| `pnpm test`        | 18/18 檔、214/214 測試通過                        |
| `pnpm build:cloud` | 通過                                              |
| 瀏覽器實測         | 大廳、M1 叢林、M2 海灘、M4 廢墟開場與戰鬥正常     |
| 素材路由           | `p1_sheet.png`、`bg_citadel.png` 皆回 200         |
| 降級測試           | 程式碼保留程序化 fallback；未載入完成前不影響遊戲 |

> `pnpm format:check` 目前仍是 repo 既有問題（28 個檔案未符合 Prettier），不是本次造成的；沒有整批重排以免擴大 diff。

---

## 6. 本機試玩

目前測試站已在 `port 8790` 啟動：

```bash
PORT=8790 pnpm h5:lab
```

開啟：`http://127.0.0.1:8790/arcade` → 切到 **「🪖 鋼鐵突擊」**。

重要：

- `h5:lab` 是 `tsx` 直接執行，**沒有 HMR**；改完前端字串或素材後要重啟伺服器。
- 若 8790 被舊的 server 佔用，先 `lsof -nP -iTCP:8790 -sTCP:LISTEN` 找 PID 再 kill。

---

## 7. 已知限制／風險

1. 背景是「單張鏡像拼接」而非真正的多層視差；接縫已用鏡像隱藏，但遠近層次不如手繪多層。
2. 敵人與 Boss 多為單幀或 2 幀，攻擊動作主要靠程式特效（槍口閃光、衝擊波、爆炸）補足。
3. 角色雪碧圖本身已含槍械，因此不再疊程序化武器；武器種類以 HUD 顯示為主。
4. `assets/metal/raw/` 約 6MB；若不想把原始 AI 圖進版控，可只保留 `assets/metal/*.png`，但這樣就無法重新切片。
5. P2 是 P1 的自動調色盤置換，不是獨立繪製的角色。
6. 素材若部署時漏帶，遊戲仍可玩，但會退回舊的程序化像素圖。

---

## 8. 下次接手建議

1. **雙人實機試玩**：確認 P2 顏色、遠端插值、戰車駕駛權與 Boss 血量縮放。
2. **手感微調**：角色顯示尺寸、跳躍重力、敵人彈速、Boss 難度。
3. **補動畫幀**：跳躍／受擊／死亡／上彈；Boss 攻擊動作。
4. **背景分層**：把 4 張背景拆成遠／中／近三層，做真正的多層視差。
5. **排行榜**：通關分數接 `src/cloud/leaderboard.ts`。
6. **Git 提交**：確認試玩滿意後再 commit；`src/cli/h5-racing-client.ts` 建議與鋼鐵突擊分開提交。
