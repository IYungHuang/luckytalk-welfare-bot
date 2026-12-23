# Boss 對決（1~4 人即時反應回合制討伐）— Handoff

分支：`feat/tug-of-war`（worktree：`/Users/appgongyong/front_end/luckytalk-vote-bot-tug`）。
定位：**1~4 人即時反應回合制 Boss 討伐（`tab=boss`）**，融合 **《黑暗靈魂 3》霸王沃尼爾（High Lord Wolnir）壓迫視角** 與 **《光與影：33 號遠征隊》（Clair Obscur: Expedition 33）進攻 QTE ＋ 即時格擋／閃避／全段格擋反擊**。

## 檔案地圖

| 檔案                                | 角色                                                                                                                                                                                                                              |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/cloud/tugboss.ts`              | 反應回合制核心：`player_turn` 進攻 QTE（`perfect`/`good`/`miss`）→ `boss_turn` 多段預告攻擊（`abyss_slash` / `wolnir_slam` / `void_barrage` / `shield_ritual`）、即時格擋（`±145ms`）／閃避（`±245ms`）／全段格擋反擊、1~4 人支援 |
| `src/cli/h5-boss-client.ts`         | Three.js 沃尼爾視角場景：Z 軸玄武岩石橋、暮色靛藍天空與漂浮霧氣、3 色調輪廓光、6 份 CC0 寫實 GLB、`THREE.AnimationMixer` 骨骼動畫、以英雄為圓心的環狀選單（`h5-boss-ring.ts`）、Dark Souls 極簡 HUD                               |
| `src/cli/h5-boss-cinematics.ts`     | 電影化演出：`BOSS_CINE_CORE_JS`（雙時鐘、演出佇列、時間軸取樣，不碰 THREE）＋ `BOSS_CINE_STAGE_JS`（劍氣／斬波／星芒／光束／火花／殘影特效池、鏡位混合、暗角與黑邊疊層）。以字串串在 `BOSS_CLIENT_JS` 前面                        |
| `src/cli/h5-boss-terrain.ts`        | 三路橋面、石柱碎裂、裂橋坍塌、符文陣與預告光                                                                                                                                                                                      |
| `src/cli/h5-arcade.ts`              | 伺服器接線：`tugboss/*` 端點、`/api/arcade/assets/boss/<name>`、WS 推送、QTE 環 `#boss-qte-wrap` 與防守列 `#boss-defend-bar`                                                                                                      |
| `scripts/rig_boss_characters.py`    | Blender 5.2.3 LTS 自動綁骨與動畫烘焙腳本：實體 `bmesh` 刪除腳底底座圓盤、為 4 英雄＋Boss 綁定 Humanoid 骨架與烘焙 NLA Clips                                                                                                       |
| `assets/boss/`                      | 11 份 CC0 GLB 模型（`boss_lich.glb`、`hero_knight/mage/archer/paladin.glb`、`pillar_basalt.glb`、`card_*.glb`）與 `ATTRIBUTION.md`                                                                                                |
| `test/cloud/tugboss.spec.ts`        | 核心與反應回合制測試                                                                                                                                                                                                              |
| `test/cloud/bossCinematics.spec.ts` | 演出佇列、雙時鐘、斬波與判定對齊、位移連續性、判定一致性測試                                                                                                                                                                      |

## 核心美術與技術規範（已確立）

- **禁止向量／積木拼湊**：禁止使用 SVG / CSS 幾何形狀或積木拼湊角色與場景；角色與武器一律採真實 Sculpted 3D GLB ＋ 3 色調輪廓光（避免黑底黑塊）。
- **底座圓盤實體移除與快取控制**：角色 GLB 若帶底座圓盤，必須經 `scripts/rig_boss_characters.py` 以 Blender `bmesh` 實體移除並重綁骨架，不以埋地板 hack 掩蓋；替換 GLB 後須遞增 `src/cli/h5-boss-client.ts` 的 `?v=<n>`（目前為 `?v=3`）以避開瀏覽器 24h 快取。
- **選招選單在主場景**：弧線與文字都不吃深度，石柱擋在中間也看得到。

## 33 號遠征隊攻防電影化演出（已實作，純客戶端）

`tugboss.ts` 的契約與判定數值未變；演出全在客戶端導演。

**鐵律**

- **判定只看真實時間**：進攻 QTE、格擋 `±145ms`／閃避 `±245ms`、受擊判定都用 `nowMs()`。頓幀與慢動作只影響 `director.clock`（`dir`＝被頓幀暫停的時間軸；`vis`＝再乘慢動作的粒子／骨架／搖擺）。新增動畫不要直接用 `performance.now()`。
- **一次出招一段演出**：`startAttackQte` 開場 → 按下即命中點 → 伺服器的 `lastAction` 併入同一段，不可另開。
- **防守閘門**：`boss_turn` 常與最後一擊同包到達，先 `armGate`，演出結束才開始防守計時；上限 `DEFENSE_CAP` 3 秒，超過就快轉（伺服器防守逾時 10 秒）。
- **反擊由伺服器 `lastDefense.counterTriggered` 觸發**，全隊同看；期間鎖出擊，隊友出招排隊。
- **結算面板等演出**：`resultHold` 期間播完最後一擊與霸王沉入深淵才顯示，4.6 秒保底。Boss 血條在畫面打到時才扣。
- **鏡頭歸屬**：自己的 QTE 優先；隊友出招只在沒人佔用鏡頭時接管，且不會讓別人的時間頓幀。

**時間軸（`BossCine.T`）**：進攻 760ms 衝刺＋1050ms 收招（`PERFECT` 頓幀 80ms）；格擋頓幀 75ms；反擊 2500ms（前 520ms 0.25× 慢動作，1180ms 命中，頓幀 90ms）。
**接觸幀**：`Attack` 0.433s、`Strike` 0.267s。除 `Idle` 外的 clip 都由時間軸直接指定 `action.time`；重新烘焙動畫後要同步這兩個值。
**特效**：物件全部預建並 `renderer.compile`，不增減燈光；直接輸出 sRGB（顏色用 `setCol`）。
**風格**：騎士／聖騎士近戰躍斬、法師光束、弓手光矢；守護與戰吼為原地施法。單人固定騎士，所以光束要 2 人以上才看得到。
**減少動態效果**：關閉切鏡、傾斜、震動、慢動作與速度線。

**待試玩判斷**：節奏長短、頓幀手感、音效。

## 地形博弈（第 1 批，已實作）

設計：`docs/superpowers/specs/2026-12-22-boss-terrain-gambit-design.md`；後續批次順序：大演出 → 角色與裝備 → 道具與增益。

- **規則唯一來源** `src/cloud/tugboss.ts`。三路 `terrain[lane]`；回合開始公布兩個 `candidates`，全員行動後才揭曉 `strikeLane`。對外一律經 `publicBossView`，亂數種子不可送到客戶端。
- **判定兩份、必須同步**：伺服器 `judgeDefense` 與客戶端 `BossCine.judge`。客戶端只送按鍵時間 `inputs`，結果由伺服器重算；`bossCinematics.spec.ts` 以 3000 組亂數比對兩者，改一邊就要改另一邊。
- **個人受擊**：`pendingHits[uid]`＝這名玩家要擋的段數；石柱擋掉第一段（`covered`），不在被砸那一路只擋一段餘波（`aftershock`）。
- **站樁遞減（設計稿之後新增）**：同一路連續停留，物攻威力 100%／70%／45%（`BOSS_STAY_MULT`，客戶端 `STAY_MULT` 要同步），換位歸零；只有普攻能回專注。沒有這兩條時，格擋熟練的人原地連放重擊與看局面打的勝率幾乎相同。
- **快慢刀**：`tempoHits` 產生 quick／even／late，late 可能帶 `feintAtMs`。假動作有抬手但沒有刀光；紅圈只提前 400ms 出現，不洩漏節奏。
- **場景** `src/cli/h5-boss-terrain.ts`：三路 × 六段橋面。石柱碎片與岩甲碎片都由石柱 GLB 的三角形切出，不用幾何積木。預告光、裂痕、符文是地面著色器，不增減燈光。地形狀態要等命中演出結束（`pendingImpact`）才同步，否則石柱會提早消失。
- **平衡**：`pnpm exec tsx test/cloud/bossBalance.ts` 跑模擬；`bossBalance.spec.ts` 守住「看局面出招」勝過任何固定打法。改數值後兩者都要跑。
- **與設計稿的差異**：裂橋墜落固定 10 傷害；岩甲衝擊兩段；第 1 批全員 100 HP（職業差異在第 3 批）。
- 操作：Q／E 換位（只能搭配普攻）、R 推倒石柱（2 專注）、F 救起隊友、Space 格擋、D／Shift 閃避。

## 專屬動作（第 2 批，騎士樣本）

- 舊骨架是攤開的 A 字，與雙手拄劍的模型不符，劍從未真正揮動。騎士已重綁：`Weapon` 骨同時帶著劍與雙拳，手腳由 IK 解算後烘焙，披風三條鏈帶慣性。
- 重製：`git show 6636fb7:assets/boss/hero_knight.glb > 來源.glb`，再跑 `blender -b -P scripts/rig_knight.py -- 來源.glb assets/boss/hero_knight.glb`；第三個參數給資料夾會輸出預覽圖，輸出改填 `stress` 可檢查破面。之後遞增 client 內的 `?v=`。**不可**對騎士重跑 `rig_boss_characters.py`。
- 姿勢與關鍵格在 `scripts/knight_moves.py`；時間點與 `h5-boss-cinematics.ts` 的 `MOVES` 表必須一致，`bossCinematics.spec.ts` 會檢查動作存在、長度與接觸幀。
- 選招與衝刺看到側後方，蓄力與收招看到正面：姿勢兩面都要成立，劍要露出披風外。
- 法師、弓手、聖騎士（2026-12-23 完成，待使用者試玩）：`scripts/rig_party.py`（骨架、分區、IK、布料鏈）＋`scripts/party_moves.py`（動作表）＋`scripts/bow_craft.py`（重塑弓、弦、箭，切開黏在一起的手與衣服）。重製：`git show 1ede29c:assets/boss/hero_<mage|archer|paladin>.glb > 來源.glb`，再跑 `blender -b -P scripts/rig_party.py -- <英雄> 來源.glb 輸出.glb [預覽資料夾]`；輸出填 `stress` 檢查破面。四人共用 `movesOf` 的時間點。
- 弓手：弦與箭各有骨頭；箭在每個動作都要有 `Arrow.scale` 軌，缺了會憑空多一支箭。弓是第二個材質，載入後是兩個 SkinnedMesh。模型原點在腳下正中，`normalizeGlb` 對弓手不做外框置中，否則人會被弓推偏。
- 遠程光束從 `MOVES[i].tip` 指定的骨頭射出，延後一幀開火，等骨架貼到接觸格。

## 英雄專屬普攻（樣本，待使用者試玩）

- 設計見 `docs/superpowers/specs/2026-12-23-boss-hero-identity-design.md`。四人的五招全部專屬；推倒石柱與救人仍共用單擊判定。
- 替一招做專屬設計要動五處：`PATTERNS[角色][招式]`（按法）、`MOVES`（動作時間）、`TAKES[角色][招式]`（分鏡，沒列就走 `SHOTS`）、`h5-boss-client.ts` 的 `HEROES[].acts`（名稱與提示），以及特效（`knightFx`／`mageFx`／`archerFx`／`paladinFx`，伺服器確認後的全隊效果在 `confirmFx`）。
- 法師 `Call`、弓手 `Flare`、聖騎士 `Oath` 是各自 rally 的動作；`Roar` 留給 `rescue`。光錘的形狀取自聖騎士模型手上的錘（`hammerFrom`），隕石、煙、冰霜都是預先建好的物件池，不增減燈光。
- 三人的胸口朝向在 `test/fixtures/boss-party-facing.json`，動作改了要用 `__BOSS_CINE__.facing()` 重量。扭身的方向決定鏡頭看到胸口還是背：Blender 內 `hrot` 的 z 為負值時轉向鏡頭側。
- 遠程招式的特寫會讓同路石柱變淡，右側靠鏡頭的兩根背景柱在特寫時收起。
- 騎士的 `rescue` 共用 `Roar` 動作，改戰吼時間點要一起改。最後一拍加收尾不可超過 `BOT_SHOW_MS`，有測試。
- 座位與英雄分開：伺服器存 `players[uid].hero`，路由 `tugboss/hero`，大廳可選、允許重複。前端一律用 `kindOf`／`kindOfSeat` 取英雄，不可拿座位當英雄。
- 按法在 `BossCine.PATTERNS`，判定是純函式 `judgeTaps`／`judgeHold`／`totalGrade`。`MOVES[i].steady.beats` 是每一下命中的時間差，騎士與聖騎士必須和動作檔的接觸格一致（騎士 .36／.61／.86，聖騎士 .36／.76），測試會檢查。
- 按住型：按住未滿 180 ms 視為誤觸，回到等待；等 4 秒仍沒按住就退回選單。連拍型在第一拍就打出去，演出跟著真實時鐘走到最後一拍（`p.live`），期間不頓幀。
- 自己的演出會等伺服器確認（最多 2.5 秒）才移除，免得晚到的結果又演一次。
- 石柱淡出時要關閉 `depthWrite`，否則後面的光點與火花會消失。普攻動作改了要重量胸口朝向，更新 `bossRing.spec.ts` 的 `FACING`。
- 逐招分鏡在 `TAKES`（關鍵格），由 `frame()` 反推視線讓英雄落在指定的畫面位置。機位靠近場邊會自動抬高，避開矮牆。

## 英雄專屬防守與反擊（2026-12-23，待使用者試玩）

- 防守機位在 `GUARDS`／`guardCam`，整串連擊不切鏡。右路緊貼岩壁，改從場內側拍（左右鏡像）；其他鏡頭仍是英雄在左。`near` 只在最後一刀格擋後從 0 走到 1。右路切到選單或反擊時直接切鏡（`crossT`／`out.cut`），混合過去會穿過石柱。
- 倒地的人不演反擊；自己倒地時由第一位站著的隊友當畫面主角（`cine.lead()`）。快刀打斷還沒歸位的閃避時，用 `carry` 從當下位置接續。
- 反擊的位移與拍點在 `COUNTERS`，分鏡在 `COUNTER_TAKES`。`beats` 要與 `Counter` 動作的關鍵格一致，`land` 要早於第二拍。命中與扣血仍在共用的 `COUNTER_IMPACT`，第二拍由 director 的 `onCounterBeat` 觸發。
- 落點 `slot` 不是座位：畫面主角一律用 0，座位 3 的落點會把鏡頭推進岩壁。
- 改了 `Counter` 動作要重量胸口朝向，更新 `bossRing.spec.ts` 反擊段的 `CHEST`。騎士第二刀刻意改成反手往右拉開，收招才看得到正面。
- 除錯：`__BOSS_CINE__.director.startCounter()` 可直接看反擊；在霸王回合中硬觸發會混入斬波與碎石，不是正常畫面。

## AI 隊友（2026-12-23，待使用者試玩）

- 大廳選 0–3 人（路由 `tugboss/bots`，送的是總數），至少一位真人。席位增減在 `tugboss.ts`，決策與節奏在 `tugbossBot.ts`。一律看 `players[uid].bot`，不看 uid。
- 滿房時真人加入，AI 讓位；真人選到 AI 的角色，兩邊互換；最後一位真人離開，AI 一起清掉。開打後不能增減。
- 由 `tickBossRoom` 驅動，每次最多一個動作。真人還在選招時隊友隔 1.1 秒出手；真人都行動完改為 2.1 秒，讓每段演出播完。只有一位真人時沒有出招逾時。
- AI 用的打法就是平衡模擬的 `mixed`（`readBoard`），另外會優先救人、不拆真人正在用的石柱。
- 強度 `BOT_PARRY 0.4／BOT_DODGE 0.1／BOT_PERFECT 0.2`。模擬勝率（單人／+1／+2／+3 AI）：新手 39／51／64／78%，熟手 93／89／90／95%，完全不防守 1／13／32／55%。霸王血量隨總人數增加，回合也較長（約 14–18 回合）。改數值後重跑 `pnpm exec tsx test/cloud/bossBalance.ts`。

## 選招選單與鏡位

- 程式在 `h5-boss-ring.ts`（`BossRing`）。英雄旁兩排開放短弧：內排類別、外排招式，弧內側菱形是命中格與專注。四種筆觸都在同一支著色器（`uKind`）。
- 項目由 client 的 `ringItems()` 產生；普攻的左移／原地／右移對應 `plannedLane`，推倒石柱與救起隊友是 `ringSpecial`。操作：滾輪或 ↑↓、拖曳、點選，再點一次同一項即出擊；`1`–`5`、`Q`/`E`、`R`、`F` 照舊。
- 選招鏡位 `BossCine.menuCam`：英雄永遠在左、霸王在右，同路隊友在選招時淡出。`card_*.glb` 目前沒有程式使用。
- 沒有專屬分鏡的招式用 `SHOTS`：a 蓄力特寫、b 側後同框衝刺、c 正面收招。a 切 b 固定在出招進度 42%，之後到命中不切鏡，避免干擾判定；命中後先停在 b 鏡 350 ms，等霸王甩出的手收回再切 c。
- **機位角是絕對方位，不可左右鏡像共用**：騎士每招都會扭身，鏡像會拍到披風。新動作先用 `__BOSS_CINE__.facing(座位)` 量胸口朝向，再定 `az`，並更新 `bossRing.spec.ts` 的 `CHEST` 表。`__BOSS_CINE__.block(1.25)` 可量出擋在鏡頭前的東西。
- 還沒有專屬動作的近戰英雄用 `plain`，遠程用 `ranged`；做完專屬動作要改成逐招的鏡位。
- 自己選招時，隊友出招不搶鏡頭；擋在鏡頭與主角之間的隊友以 `alphaHash` 淡出（載入時就開啟，執行中只改 `opacity`）。刀光與衝擊環由 `faceFx` 轉向鏡頭。
- `bossRing.spec.ts` 以投影檢查三路 × 1／2／4 人 × 四種畫面的構圖，以及每招都有正面鏡頭、鏡內連續、不穿進霸王。
- 除錯：`__BOSS_CINE__.ring()` 回傳展開次數與各項座標；`__BOSS_CINE__.cam([x,y,z, lookx,y,z, fov])` 固定鏡頭，傳 `null` 解除。

## 範圍（2026-12-23）

本倉庫的 Boss 對決是 DEMO 第一關，仍可繼續擴充。獨立專案 `sealed-mountain` 做更豐富多元的內容。

## 幸運島入口（2026-12-23）

- 遊樂衛星島的「岩魔討伐殿」（`h5-island-landmarks.ts` 的 `boss`），蓋在原本的遊戲館預留地。全程式捏製，島嶼檔案不可引用外部模型。
- 碰撞只用一個圓：杖、劍另外放小圓會和本體夾出死角，從橋頭走來會卡住。`island.spec.ts` 從四個方向走到門前驗證。
- 館名旁的人數不含 AI 隊友。

## 除錯鉤子

- `window.__BOSS_ON_STATE__`、`window.__BOSS_DEBUG__()` → `{ S, myUid, selectedCard, focusAlloc, locked, resolving, cardCount }`
- 逐格截圖：先設 `localStorage.bossCineDebug = '1'` 再載入，`window.__BOSS_CINE__` 提供 `hold()`（凍結時鐘）、`advance(ms)`（前進並重繪）、`resume()`、`info()`。`h5:lab` 不會熱重載，改完要重啟。

## 背景音樂（2026-12-23）

- 播放器 `src/cli/h5-bgm.ts`（送進瀏覽器的字串），在 `h5-arcade.ts` 的 `switchTab` 以 `bgm.setTab` 切曲，跟全域 🔊 靜音鍵。
- 幸運島 `island_1`／`island_2` 輪播，離開再回來換另一首；水族館 `aquarium`、Boss `boss` 各自循環；其他分頁靜音。瀏覽器擋自動播放，第一次操作後才出聲。
- 音量直接做進檔案（iOS 忽略 `audio.volume`）：島嶼與水族館約 -30 LUFS，Boss 約 -20。換檔要遞增 `?v=`。
- 路由 `/api/arcade/assets/bgm/<name>` 支援 Range（`httpAssets.ts` 的 `ranges`），iOS 播放需要。
- `assets/bgm/home.m4a` 留給「我的家」（島嶼 `my_home` 預留地已在），未接線，部署時排除。

## Boss 音效（2026-12-23）

- 混音 `src/cli/h5-boss-sfx.ts`：`RECIPES` 每個事件 2～3 層，蓋在 `h5-boss-client.ts` 的合成音 `sfx` 上，素材沒載到就退回合成音。
- 抬手 `windup`、刀光 `gleam`、QTE 判定、勝敗沒有配方，刻意維持合成音。
- 出手聲由 `strikeSound` 依英雄分開；法師與弓手不可有刀劍聲。
- 素材 `assets/sfx/*.wav`（25 個，CC0）。新增檔名要符合 `名稱_數字.wav`；換內容要遞增 `VERSION`。
- 各模組是字串相接，**結尾要有分號**。少了會讓整個 Boss 分頁起不來，`new Function` 抓不到，`bossSfx.spec.ts` 有實際執行的檢查。
- 來源與授權：`assets/sfx/ATTRIBUTION.md`、`assets/bgm/ATTRIBUTION.md`。

## 停在這裡（2026-12-23）

- **八元素道具**：設計稿 `docs/superpowers/specs/2026-12-23-boss-items-design.md`，**使用者考慮中，未核准，不可動遊戲程式**。待決定項目列在稿末。核准後先寫實作計畫，第一段是伺服器規則與平衡模擬。
- 待使用者試聽：Boss 音效配比。
- 缺口：弓弦聲沒有素材（目前是升調揮空聲）；音樂授權條款未記錄；幸運島與水族館的環境音效未做；iPhone／LuckyTalk 實機未測音訊。
- 分支已推 GitHub 與 GitLab（`8394871`），未合併 `main`、未部署。GitHub 倉庫是公開的。
