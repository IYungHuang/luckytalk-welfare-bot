# Handoff — 鋼鐵突擊（IRON SLUG）2–4 人線上合作遊戲

最後更新：2026-12-19（四輪自迭代中：R1 深度層、R2 手感已驗證；R3 代碼完成未實機驗證；前景 v5 半切式基本驗證完；用戶追加 4 個問題（右側隱形牆、跳躍懸浮感、Boss 攻擊發起位置、前景懸浮碎屑）**已全部修正並實機驗證**，**尚未 commit**；詳見 §0.2／§0.8）

---

## 0. 這次接手的中斷點（2026-12-19）

目標：對標 Metal Slug（越南大戰）視覺＋手感，四輪迭代。

| 輪次 | 內容 | 狀態 |
| ---- | ---- | ---- |
| R1 | 深度層（`cl_<stage>.png` 中景層） | ✅ 完成 |
| R2 | 手感：inertia k=15/11、coyote 0.09s＋jump buffer 0.12s、variable jump、MS float 105、`damageEnemy` 閃白＋hitstop | ✅ 遊戲內驗證過；⚠️ 用戶回報跳躍懸浮感（R2 的 float 105，見 0.8-1） |
| R3 | 戰鬥回饋：敵人 kbVx 擊退、fireCd 打斷、Boss stagger（dmg≥6→1／else 0.5、dt×5 衰減）、`drawBoss` jitter ±(stagger×4) | ⚠️ 代碼＋236 測試綠，**實機視覺驗證未做**（見 0.4） |
| — | 前景 v5 半切式（見 0.1） | ✅ 基本驗證完，未提交 |
| R4 | 關卡節奏 | 未開始 |

### 0.1 前景 v5 半切式（本輪核心）

- **資產模型**（每關 3 張）：
  - `fgs_<stage>.png`（768×432）**一張兩用**：左半貼起點（world 0）、右半貼終點（Boss arena）。已重做成「極薄框」：左緣 10–12%、右緣 5–6% 只有細枝葉尖，中央 75% 全空——起點左側不擋玩家（用戶多輪投訴「左邊太厚看不到人」）。
  - `fgm_<stage>.png`：中段連接帶，640px tile 平鋪 world `[640, bossX-640]`（資產左右各 15% 全空 → 接縫看不出）。
  - `fge_<stage>.png`：保留不用（日後其他用途）；`fg_<stage>.png`（v2 整屏條帶）保留作載入失敗 fallback。
  - 生成：`scripts/gen_fg_v4_thin.sh`（gemini-api image，洋紅底）；重切：`scripts/slice_depth_layers.py`，單張可 `sys.path.insert(0,'scripts'); from slice_depth_layers import process; process('fgs_'+st, True)`。
- **引擎**（`src/cli/h5-metalslug-client.ts`）：
  - 繪製分支 ~line 6647：`if (world.noFg) {QA 空}` `else if (artReady('fgs_') && artReady('fgm_')) {v5}` `else if (artReady('fg_')) {v2}` `else {程序化}`。
  - 起點：`sx0 = -cameraX`，左半 `[0,hw]` 貼 `sx0`（320px 寬）。
  - 終點：`sx1 = bossX + 80 - cameraX`（line 6676）。**本輪剛改**：Boss 戰 camera 固定 `bossX-240` → 畫面右緣 = world `bossX+400`；框帶資產右緣 40px（68% 不透明、全高）→ 螢幕最右 ~68px 內。改動前貼 `bossX` 會離畫面右緣 80px（用戶：「boss 沒有確實貼右邊／我說的是前景」）。
  - `world.noFg`（line 6648）＝ QA 前景總開關，做 A/B 截圖用。
- **出生點**：玩家 x 110→**240**（`x: 240 + mySlot * 44`，~line 1506）；首敵人 450+，不撞。
- **快取**：`?v=17→18`（ART_SRC ~line 643）；白名單 `METAL_ASSET_FILES`（`h5-arcade.ts` 2982–3006）已含 `cl_/fg_/fgs_/fgm_/fge_` 全套。
- **已驗證**：4 關出生點（左側薄框、玩家清晰）✅、jungle 中段無縫 ✅、jungle 終點框＋Boss ✅、citadel arena 右緣 A/B 像素 diff＝前景差異只在 game x [572,640] 且貼齊畫面右緣 ✅。

### 0.2 ✅ 已修：右側「隱形牆」

- 用戶實玩感覺 Boss 戰「右邊有個隱形牆」。原因：`h5-metalslug-client.ts` arena clamp `world.boss.active ? world.stage.bossX + 240 : ...` → 玩家最右停在 world `bossX+240`（arena 視角畫面 x≈480），右側框景可見內容在 ~[572,640]，中間一大段空地 → 看起來像牆。
- **已修**：clamp 改為 `bossX + 340`（畫面 x≈580、貼近並可走進右側框景，實測 `player.x - bossX` 上限 340、screenX 580）。line 2492 視窗 clamp `min(maxX, cameraX + W - 28)`（畫面 612）仍保留。實機截圖確認可站在框景前緣、不再有隱形牆。

### 0.3 未決：`window.__MS_DEBUG__` 去留

- 本輪加的 debug hook（client ~line 8100–8147）：`world` getter、`jump(wx)`（同設 cameraX/serverCamX/player.x）、`bossFight()`（boss.active=true＋跳 arena camera）。QA 大量使用。
- 上輪（2026-12-18）的 `__METAL_DEBUG__` 是「暫時性、已移除」慣例；本次去留未決。若移除要同步改 QA 流程（0.5）。

### 0.4 未完成：R3 實機視覺驗證

- 敵人受擊：閃白（`damageEnemy` ~line 1746 的 flash）、kbVx 擊退、火花。
- Boss stagger：`d.world.boss.stagger = 1` 直接截圖看 `drawBoss` jitter（~line 5049）；正常打 Boss 觀察 dmg≥6→stagger 1、否則 0.5、dt×5 衰減。
- 做法：實戰開火打敵人／Boss 抓受擊瞬間截圖；或 debug 直接設定狀態再截。

### 0.5 未提交變更（本 worktree `d63ae7`，全部未 commit）

```
 M src/cli/h5-arcade.ts            # METAL_ASSET_FILES 白名單
 M src/cli/h5-metalslug-client.ts  # R1–R3＋前景 v5＋?v=18＋出生點 240＋noFg＋__MS_DEBUG__
?? assets/metal/{cl,fg,fgs,fgm,fge}_{jungle,beach,desert,citadel}.png   # 20 張
?? assets/metal/raw/{cl,fg,fgs,fgm,fge}_<stage>.png                     # 20 張原始圖
?? scripts/{gen_depth_layers.sh, gen_fg_v2.sh, gen_fg_v3.sh, gen_fg_v4_thin.sh, slice_depth_layers.py}
```

待辦：前景 v5 before/after 對比圖＋R3 報告還沒交付用戶。

### 0.6 環境與 QA 要訣（本輪經驗，含踩坑）

- **server**：`PORT=8790 ENABLE_H5_LAB=true pnpm h5:lab`（背景跑；無 HMR，client／資產改動都要 kill 重啟；資產改動同時 bump `?v=`）。目前 PID 79885、port 8790；舊 PID 用 `lsof -nP -iTCP:8790 -sTCP:LISTEN` 找。
- **dev 頁**：`http://127.0.0.1:8790/dev/arcade?uid=u1&name=A`。
- **room 狀態跨刷新存活**（伺服器記憶體）：重開頁會接回舊局 → 先**連點兩次「結束本局」**（第一次變「⚠️ 再點一次結束本局」才真正結束）再選關。`boss.active` 也存活：已 active 時 `d.bossFight()` 不會重設 camera → 直接 `w.cameraX = w.serverCamX = w.stage.bossX - 240; w.player.x = cam + 90`。
- **QA 流程**：開「鋼鐵突擊」→ `[data-mstage=<id>]` → `#metal-start` → 等 ~6.5s → `d.world.player.armor = 999; d.jump(240)`（jump 同設 cam = wx−230）。
- **`d.world.paused = true` 不可靠**（boss 在兩張截圖間仍在動）；UI「暫停」按鈕有效。A/B diff 要選前景只出現的區段（arena 右緣）才不受動態污染。
- **截圖座標映射**（dpr 2、canvas CSS l=25 t=184 w=519 h=292）：canvas 在截圖 x[50,1088] y[368,952]；`game_x = (sx−50)×640/1038`。
- **String.raw 大坑**：`h5-metalslug-client.ts` 是純 JS 模板，混入 TS 語法會**靜默**讓整支腳本 parse 失敗（遊戲直接起不來）。改完 reload 先驗 `typeof window.__MS_DEBUG__ === 'object'`。
- **execute 工具**：不能放永不 resolve 的 promise；頁面 setTimeout 包進 `new Promise(r => setTimeout(r, N))`；browser.evaluate 的 script 字串常少一個 `}`（已踩兩次）。
- 測試基線：`pnpm typecheck` 綠、`pnpm test` **236/236** 綠（截至 v5 改動；隱形牆提案未動代碼）。
- 資產生成規範：`gemini-api image` 洋紅底；程序化只作 fallback（用戶硬性要求）。

### 0.8 用戶追加回報（2026-12-19）——4 項全部已修（程式碼＋資產），實機驗證過

1. **跳躍「懸浮感」✅ 已修**
   - 位置：`h5-metalslug-client.ts`（`p.vy = -428`、`p.vy += 960 * dt`、變段跳與緩降）。
   - 根因：按住跳時 `if (p.vy > 105 && keys.jump && !p.inTank) p.vy = 105` 把下降鎖成等速 105px/s；上升 0.446s、高度 ~95px，落下卻要 ~0.90s（正常 ~0.44s），總滯空 1.35s+ 且等速飄降 → 懸浮感。
   - **已修**：緩降上限 105 → **300**（只影響非戰車、按住跳時；放開鍵 `vy < -150` 截断維持不變）。實測按住跳：滯空 933ms（原 ~1350ms）、最高點 94px、下降終速 300px/s 並落地。
   - 若手感仍偏飄，可再調 300→400 或提高重力（960→1100+ 同步調 v0）。

2. **Boss 戰攻擊發起位置怪異 ✅ 已修**
   - 新增 `bossMuzzle(bs, idx)`（約 line 816，回傳相對 bs.x/bs.y 的實際槍口座標，對齊 `bosses_sheet.png` 四隻 Boss 雪碧圖）：彈幕起點、槍口閃光、蓄力預警全部共用，不再各寫一組 offset。
     - M1 鐵壁巨獸：機砲 (-44,-34)、迫砲 (-10,-74)、重砲 (-56,-26)、光束 (-60,-14)。
     - M2 巨蟹：電漿 (-46,-36)、背甲迫砲 (-30,-110)（原 (-16,-76) 在殼內）、巨螯 (-58,-26)、光束 (-58,-14)。
     - M3 蠍王：扇形 (-44,-38)、尾刺飛彈 (-20,-106)（原 (-16,-82) 在體內）、前十向 (-56,-26)、光束 (-56,-14)。
     - M4 女武神：機腹炸彈 (-18,-12)（原 bs.y+18 在機身下方懸空）、下顎機砲 (-62,-34)（原 bs.y+10）、主砲 (-84,-48)＋副砲 (-62,-34)（原本兩發都從 bs.y+18 懸空處，現在各自從砲口向目標飛）、斜射光束 (-46,-10)。
   - **attackIdx 3 橫掃光束**：地面 Boss 維持貼地光束（`bs.y + mz.y`，行為同以前）；M4 gunship 改為**由機腹斜射落地**（4 發 `vx:-230, vy:150` 斜線成串從機腹往左下掃，文字改「⚠ 光束斜射！」），不再從下方地面冒出。
   - **蓄力預警修正**：新增 `pickNextBossAttack(bs)` 預抽下一招存入 `bs.nextAttack`（出招時使用預抽值、出完立刻再抽下一招、不連續重複）；`drawBoss` 預警改讀實際 `bs.nextAttack` 並共用 `bossMuzzle` 座標：attack 0–2 畫橘色光球在對應槍口，attack 3 畫藍色光束預警線（地面 Boss 水平、gunship 斜線），attack 4/5（落石／過熱）不畫。
   - 多人同步：`MetalBossAttack`（`src/cloud/metalslug.ts`）新增 optional `next` 欄位並在 `syncMetal` 驗證轉發；client `bossEv` 帶 `next`，隊友端套用 `bossEv.next` 使預警一致。
   - 實機驗證：M1 預警光球＋光束線在下方砲口前；M4 gunship 預警斜線確實從機腹指向地面。
   - 搭配 0.2 clamp 鬆到 `bossX+340`：玩家不再與 Boss 本體重疊／站在其右後方被「背後冒出」的子彈打到（玩家最右 screen x 580，Boss 本體約 screen x 328–512）。
   - 註：`__MS_DEBUG__` 的 `bossFight()` 在線上房若遇伏擊鎖鏡頭，要先把 `world.ambushes` 的 active/triggered/cleared 清掉、再直接設 `cameraX = serverCamX = bossX - 240`（`serverCamX` 在 client 是單調 max，設一次即生效）。

3. **叢林／要塞前景「懸浮物」擋角色 ✅ 已修（沙漠也一併清）**
   - 根因：`fgm_<stage>.png` 原始生成圖中下段有**與圖邊不相連的孤島碎屑**；`slice_depth_layers.py` 只去背保留，引擎全屏高度繪製且畫在玩家之後 → 浮在 GROUND_Y=320 上方蓋住角色。
   - **已修**：`scripts/slice_depth_layers.py` 新增 `strip_floaters()`（4-connectivity，移除不觸任何圖邊的 component；只套用 `fg*`，不套用 `cl_*` 雲層），並以 `process()` 重切：`fgm_jungle` 移除 10 個、`fgm_citadel` 44 個、`fgm_desert` 13 個孤島；重新掃描三張皆 0 個孤島。`fgs_*`／`fgm_beach` 本來就 0 個未動。
   - 快取版號 `?v=18 → 19`；h5:lab 已重啟（PID 86439、port 8790）。
   - 實機截圖：jungle 中段、citadel 中段玩家周圍皆再無懸空碎屑。

4. **（原 0.2）右側隱形牆 ✅ 已修**：見 §0.2。

### 0.9 大廳封面輪播（2026-12-19，用戶追加）

- 新增 4 張 AI 生成封面照（4 角色同框 × 4 場景，2K→640×360）：`assets/metal/cover_{jungle,beach,desert,citadel}.png`（raw 存 `assets/metal/raw/`）；生成腳本 `scripts/gen_covers.sh`、縮圖 `scripts/resize_covers.py`。
- 大廳（`!world`）改為全幅封面輪播（每 3.8s 換場景、420ms 交叉淡入），上方疊各場景前景外框 `fge_<stage>.png`（缺圖 fallback `fg_<stage>`），形成 4 套關卡專屬畫框。
- 場景說明膠囊＋4 顆輪播圓點（目前場景黃色）；點封面任處切下一個場景（並選定該關卡、停止自動輪播、同步 `metal/config`）；外部關卡按鈕也會選定並停止輪播；回大廳重置輪播。
- 角色卡改底部橫排（142×58，頭像 48px）讓封面照露出來；點卡片選人流程不變；隊員卡／倒數／提示保留。
- 補給站依用戶指示「先不做」。素材白名單 `METAL_ASSET_FILES` 已加 4 張、`?v=19 → 20`；h5:lab 已重啟並實機截圖驗證（輪播、點封面切場景、選角、出擊正常）。

### 0.7 下一步

1. （可選）交付四項修正的 before/after 對比＋R3 報告。
2. R3 實機視覺驗證（0.4）：敵人受擊閃白／擊退／火花、Boss stagger jitter。
3. Round 4 關卡節奏。
4. `__MS_DEBUG__` 去決留（0.3）。
5. 所有變更（目前全部未 commit）待用戶確認後再 commit。

---

## 0.2 上一輪中斷點（2026-12-18，歷史）

### 0.1 本輪已完成（皆已 push 到 `feat/verify-bot`，並已部署到正式站）

| commit/版本 | 內容 |
| ----------- | ---- |
| `ab04a57` | 敵人攻擊性回調到「昨天以前」與「過度放寬」之間；移除叢林前景誤畫的頂端 14×18 深色方塊；蛇空中盤蛇／落地爬行＋程序化蛇行；蛋落地 0.38s 壓扁抖動再孵化 |
| `64df81c` | **護甲**（`ARMOR_MAX = 3`，每層擋一擊＋1.2s 無敵，死亡歸零）；救 POW +1 護甲；**牢籠 POW**（每關 1–2 個、`CAGE_HP = 6`，+2 護甲 +2000 分） |
| `69b03ce` | **組隊大廳**：角色 `charId` 與玩家編號 `slot` 拆開；準備確認＋3 秒倒數；名牌、腳底光圈、隊友邊緣箭頭 |
| `5da59a8` | **畫布選人畫面**：大廳 4 張角色卡、點畫布選人、金框＋跑動動畫 |
| `89d9206` | **角色開局配備**（馬可 H×60／菲奧護甲 1／塔馬 R×15／英里手榴彈 10）、**金幣＋補給站**（擊殺／蛇／勳章／POW／破籠取得，Boss 前 3 選項：護甲+1 15、手榴彈+5 10、H 補滿 20，每人每項限購一次）、**Boss 調整**（血量 ×1.2、一階出招 2.34s／二階 1.49s、過熱破綻 1.26s）、護甲同步（`armor` 欄位、WS/HTTP 兩條路徑、夾 0–3）、補給站雪碧圖 `supply_sheet.png`（`?v=14`） |
| 本輪（待部署） | **P0–P2 跨遊戲優化**：`httpAssets.ts` ETag／304／br／gzip 與 `?v=` 不可變快取（`firebase.json` 移除 `/api/**` `no-store`）；**鋼鐵突擊**接 `LeaderboardStore`（含單／多人、分關卡最高分）、正式結算面板 `#metal-result`、單人暫停（`Esc`/`P`）／合成 BGM／音量持久化、隊友武器／護甲／倒地 HUD、多人切回 1.5s 保護；**方塊 Effect** DAS/ARR/軟降/Ghost/音量持久化、對戰垃圾行 2.6s 預告條與消行抵銷、背景自動暫停；**GT3 賽車**高／中／節能畫質＋低 FPS 降級、分賽道紀錄與半透明幽靈車重播；**三遊戲共用** `#btn-motion` 降低動態、`#conn-pill` 連線狀態、`readGamepad` 手把與 `haptic` 震動回饋 |
| Cloud Run | `luckytalk-h5-arcade-00027-vj9`（asia-east1，流量 100%）｜正式站 `https://hi-friend-9c21a.web.app/arcade`，health 回 `ok:true, store:"firestore", webhook:true, commandsRegistered:true` |

### 0.2 選人畫面與工作區

- ~~未提交~~ 已提交 `5da59a8`：**畫布選人畫面**——大廳時畫面中央 4 張角色卡（`charCardRects()`，點畫布選人，金框＋跑動動畫，左上角代表色標籤顯示誰選了它），頂部隊員卡，倒數覆蓋層。已用 h5-lab 實測點選＋加入正常；typecheck／225 測試通過。
- `package.json`：只有行尾（CRLF/LF）差異，內容沒變，一直刻意不提交。`.firebase/` 為使用者既有檔。

### 0.3 已確認並完成（原待實作清單）

1. **角色開局配備**
   - 伺服器 `startMetalMission` 依 `charId`（舊資料 fallback `slot`）套用 `METAL_CHAR_LOADOUT`；client `createWorld` 同步套用。
   - 馬可 `H ×60`、菲奧 `護甲 1`、塔馬 `R ×15`、英里 `手榴彈 10`（其他人 6）；子彈打完回手槍。
   - 重開局與回大廳皆會重置配備與護甲。

2. **金幣＋補給站**
   - 金幣本機計算於單關內：擊殺 +1（含蛇）、勳章 +5、救 POW +5、破籠 +10；HUD 顯示 `COIN nn`。
   - Boss 區前一段放置補給站（`st.bossX - 560` 起、避開障礙、夾在 `tankX + 300` 之後），靠近 56px 內顯示 3 選項；`1/2/3`、數字鍵盤或點畫布購買：
     - 護甲 +1（15 金幣，上限 3）
     - 手榴彈 +5（10 金幣，上限 10）
     - `H` 補滿至 140 發（20 金幣）
   - 每項每人限購一次；不足／已滿／已買會顯示原因；死亡重生金幣與購買紀錄保留。

3. **Boss 調整**
   - 伺服器 `bossMaxHp = Math.round(st.bossMaxHp × 人數倍率 × METAL_BOSS_HP_MULT)`，`METAL_BOSS_HP_MULT = 1.2`（M1 單人 192、2 人 278）。
   - Client：`BOSS_ATTACK_BASE = {1: 2.6, 2: 1.95}`、`BOSS_ATTACK_SHRINK = 0.9`、`BOSS_PHASE2_BOOST = 0.85` → 一階 2.34s、二階 1.49s；過熱破綻 `1.4 × 0.9 = 1.26s`。

4. **素材**
   - `assets/metal/supply_sheet.png`（256×112，2×1，128×112 格：待機／靠近亮燈），原始圖 `assets/metal/raw/supply_sheet.png`，切片腳本 `scripts/slice_supply_sheet.py`；已列入 `METAL_ASSET_FILES`、`ART_SRC`（`supply`），快取版號 `?v=14`，載入失敗時有程序化 fallback。
   - 暫時性 `window.__METAL_DEBUG__` 測試 hook 已移除。

### 0.4 延後／已知缺口

- **隊友狀態顯示**：護甲已同步到伺服器（`MetalPlayerState.armor`、`SyncMetalInput`、WS/HTTP `metal/sync`、`syncMetalPlayer` 夾 0–3），但 client 端遠端玩家尚未有明顯的護甲／武器／金幣狀態顯示（可做頭頂或小卡）。
- **金幣與購買紀錄**：單關本機狀態，不跨關、不進排行榜、不防弊；死亡重生會保留，但重開局／換關重置。
- **隊友邊緣箭頭**：仍只過 typecheck／自動測試，尚未在實戰畫面邊緣觸發驗證。
- **方塊 Effect**：音樂律動部署已包含在 `00027`（先前 `fe1e9a7`）。
- **跨遊戲優化清單**：快取壓縮、排行榜、賽車效能等已整理於 [`docs/h5-games-optimization.md`](docs/h5-games-optimization.md)。

### 0.5 本機測試方式

- 單人：`PORT=8090 FIRESTORE_ENABLED=false DB_PATH=<tmp>/dev.db pnpm cloud` → `http://localhost:8090/arcade`（8080 可能被其他程式占用）。未登入時 `metal/join`、`metal/start` 回 401 並自動降級單機，**無法測多人功能**。
- 多人：`PORT=8091 pnpm h5:lab` → 兩個隔離瀏覽器（或一般＋無痕）開 `http://localhost:8091/dev/arcade?uid=u1&name=A` 與 `?uid=u2&name=B`。背景分頁的遊戲迴圈會暫停、角色原地挨打，截圖時注意。
- 改 client JS 後要**重啟伺服器**（JS 字串在啟動時 import）；改素材要 bump `ART_SRC` 的 `?v=N`（目前 `v=14`）並把檔名加入 `METAL_ASSET_FILES` 白名單。
- 自動測試：`pnpm typecheck`、`pnpm test`（目前 20 檔、235 測試通過；涵蓋 `httpAssets`、鋼鐵突擊配備／金幣／P1–P2、賽車畫質／幽靈車／分賽道、方塊設定／抵銷）。
- 部署：`scripts/deploy-firebase.sh` 是互動式（含隱藏輸入 secret），必須由使用者在一般終端機執行；快速更新程式碼可用 `gcloud run deploy luckytalk-h5-arcade --source . --project hi-friend-9c21a --region asia-east1`。
- 正式站驗證要點：`/api/health` 四項皆正常、`/api/arcade/assets/metal/supply_sheet.png` 回 200、`/api/arcade/assets/metalslug.js` 含 `補給站`／`COIN` 等新字串，瀏覽器開單機演練確認 HUD 與選人卡新文案。

### 0.6 素材生成

- 用本機 `gemini-api image -m gemini-nano-banana-2.1 ... --out assets/metal/raw/<name>.png`，洋紅 `#FF00FF` 底；可用 `-i` 帶現有雪碧圖當風格參考（漂流木籠、鋼牢受損版即如此生成）。規範見 `.agents/skills/metal-character-sprites/SKILL.md`。
- 牢籠用專屬切片 `scripts/slice_cage_sheet.py`（所有洋紅透明，否則籠內 POW 會被塗黑擋住）：輸出 `cage_sheet.png` 4×2（欄 0 竹／1 鐵柵／2 鋼／3 漂流木；列 0 完好／1 受損），每格寬度填滿。
- 使用者要求：新物件美術一律用生成圖，不要用程序化繪製（太醜）。程序化只當載入失敗的 fallback。

### 0.7 IP 提醒

角色名（馬可／菲奧／塔馬／英里）與遊戲名接近既有商業作品。新增內容一律用原創設計；若要正式上線，建議改原創角色名與造型。

---

## 0.3 更早一輪中斷點（歷史）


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

## 5. 驗證結果（2026-12-18）

| 項目 | 結果 |
| ---- | ---- |
| `pnpm typecheck` | 通過 |
| `pnpm test` | 19/19 檔、227/227 測試通過 |
| 正式站 `/api/health` | `ok:true`、`store:"firestore"`、`webhook:true`、`commandsRegistered:true` |
| 正式站靜態資源 | `supply_sheet.png` 回 200（43686 bytes，256×112 RGBA）；`metalslug.js` 含補給站／金幣新程式（`?v=14`） |
| 單機手動實測 | 四角色開局配備與 HUD、補給站待機／亮燈、按鍵與畫布購買、限購一次、手榴彈已滿不可買、H 補滿至 140、金幣扣除 |
| Boss 手動實測 | 單人 M1 HP 192；一階出招間隔約 2.34s、二階約 1.49s |
| 多人手動實測（8091 `h5:lab`） | 兩人加入、準備、倒數開局；各角色配備正確、Boss HP 278、遠端同步正常 |
| 正式站瀏覽器實測 | `/arcade → 鋼鐵突擊` 選人卡新文案、單機演練 HUD（H／ARMS 060／BOMB 06／COIN 00）與護甲格正常；僅未驗簽 401 fallback |

> 尚未在實戰完整流程逐項驗證：金幣各取得事件（擊殺／勳章／POW／破籠）、死亡後保留、遠端護甲顯示、手機觸控購買、完整打通 Boss。多數已由單元測試或除錯直接設定狀態驗證。
>
> 正式站靜態資源目前仍受 `firebase.json` 的 `/api/**` `no-store` 影響，見 [`docs/h5-games-optimization.md`](docs/h5-games-optimization.md) §1。`pnpm format:check` 仍是 repo 既有問題，本次未整批重排。

---

## 6. 本機試玩

- 單人（SQLite）：`PORT=8090 FIRESTORE_ENABLED=false DB_PATH=<tmp>/dev.db pnpm cloud` → `http://localhost:8090/arcade`
- 多人（開發實驗室）：`PORT=8091 pnpm h5:lab` → `http://localhost:8091/dev/arcade?uid=u1&name=A` 與 `?uid=u2&name=B`
- 正式站：`https://hi-friend-9c21a.web.app/arcade`

重要：

- `h5:lab` 是 `tsx` 直接執行，**沒有 HMR**；改完前端字串或素材後要重啟伺服器。
- 若埠號被舊 server 佔用，先 `lsof -nP -iTCP:<port> -sTCP:LISTEN` 找 PID 再 kill。

---

## 7. 已知限制／風險

1. 背景是「單張鏡像拼接」而非真正的多層視差；接縫已用鏡像隱藏，但遠近層次不如手繪多層。
2. 敵人與 Boss 多為單幀或 2 幀，攻擊動作主要靠程式特效（槍口閃光、衝擊波、爆炸）補足。
3. 角色雪碧圖本身已含槍械，因此不再疊程序化武器；武器種類以 HUD 顯示為主。
4. `assets/metal/raw/` 約 6MB；若不想把原始 AI 圖進版控，可只保留 `assets/metal/*.png`，但這樣就無法重新切片。
5. 角色／背景等素材若部署時漏帶，遊戲仍可玩，但會降級回程序化繪圖（新物件規範仍以生成圖為主）。
6. **金幣、補給站購買、武器彈藥與分數多為本機狀態**：未同步到排行榜，也未做伺服器防弊；護甲有同步但遠端 HUD 未顯示。
7. **無暫停、無背景音樂、無獨立音量／靜音控制**（只有音效）。
8. **沒有接排行榜**：只有手動 `metal/share` 公佈戰報；`leaderboard.ts` 尚未收錄鋼鐵突擊成績。
9. **正式站靜態資源無快取**：`/api/**` 被 `firebase.json` 設為 `no-store`，JS 與素材每次重載；詳見 [`docs/h5-games-optimization.md`](docs/h5-games-optimization.md) §1。
10. **IP 風險**：角色名與遊戲名貼近既有商業作品，正式對外前建議改原創（§0.7）。

---

## 8. 下次接手建議

跨遊戲（鋼鐵突擊／GT3 賽車／方塊 Effect）的完整優化待辦、現況證據與驗收清單已整理於：

👉 [`docs/h5-games-optimization.md`](docs/h5-games-optimization.md)

建議優先順序：

1. **靜態資源快取＋壓縮**（`firebase.json` 與 `h5-arcade.ts`；所有遊戲受益）。
2. **鋼鐵突擊接排行榜＋正式結算面板**（伺服器在 `victory` 自動記錄單人／多人、分關卡最高分與最快通關）。
3. **賽車畫質／效能自適應**（高／中／節能、行動裝置 DPR 上限、低 FPS 自動降級、首次載入提示）。
4. **鋼鐵突擊基本體驗**：單人暫停（`Esc`／`P`）、背景分頁自動暫停、BGM、音量／靜音存 localStorage。
5. **合作可讀性**：遠端玩家護甲／武器狀態顯示、Boss 出招前搖警告與動畫幀、背景多層視差。
6. **賽車單人目標**：分賽道最佳圈／最佳完賽、幽靈車重播、每日或每週賽道挑戰。
7. **方塊手感與對戰**：DAS／ARR 可調且持久化、音量／畫質存 localStorage、垃圾行預告與抵銷。
8. **三遊戲共通**：Gamepad API、降低動態效果、連線品質提示、排行榜資料的伺服器驗證。
9. 實作後記得跑 `pnpm typecheck`、`pnpm test`，並以 `scripts/deploy-firebase.sh` 或 Cloud Run 指令重新部署；`src/cli/h5-racing-client.ts` 與其他遊戲分開提交較好追蹤。
