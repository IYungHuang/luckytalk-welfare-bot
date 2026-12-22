# Boss 對決（1~4 人即時反應回合制討伐）— Handoff

分支：`feat/tug-of-war`（worktree：`/Users/appgongyong/front_end/luckytalk-vote-bot-tug`）。
定位：**1~4 人即時反應回合制 Boss 討伐（`tab=boss`）**，融合 **《黑暗靈魂 3》霸王沃尼爾（High Lord Wolnir）壓迫視角** 與 **《光與影：33 號遠征隊》（Clair Obscur: Expedition 33）進攻 QTE ＋ 即時格擋／閃避／全段格擋反擊**。

## 檔案地圖

| 檔案 | 角色 |
| --- | --- |
| `src/cloud/tugboss.ts` | 反應回合制核心：`player_turn` 進攻 QTE（`perfect`/`good`/`miss`）→ `boss_turn` 多段預告攻擊（`abyss_slash` / `wolnir_slam` / `void_barrage` / `shield_ritual`）、即時格擋（`±145ms`）／閃避（`±245ms`）／全段格擋反擊、1~4 人支援 |
| `src/cli/h5-boss-client.ts` | Three.js 沃尼爾視角場景：Z 軸玄武岩石橋、暮色靛藍天空與漂浮霧氣、3 色調輪廓光、11 份 CC0 寫實 GLB、`THREE.AnimationMixer` 骨骼動畫、獨立 `cardScene` 覆蓋層 GLSL 內部視差 3D 典藏手牌、Dark Souls 極簡 HUD |
| `src/cli/h5-arcade.ts` | 伺服器接線：`tugboss/*` 端點、`/api/arcade/assets/boss/<name>`、WS 推送、QTE 環 `#boss-qte-wrap` 與防守列 `#boss-defend-bar` |
| `scripts/rig_boss_characters.py` | Blender 5.2.3 LTS 自動綁骨與動畫烘焙腳本：實體 `bmesh` 刪除腳底底座圓盤、為 4 英雄＋Boss 綁定 Humanoid 骨架與烘焙 NLA Clips |
| `assets/boss/` | 11 份 CC0 GLB 模型（`boss_lich.glb`、`hero_knight/mage/archer/paladin.glb`、`pillar_basalt.glb`、`card_*.glb`）與 `ATTRIBUTION.md` |
| `test/cloud/tugboss.spec.ts` | 核心與反應回合制測試（6 項） |

## 核心美術與技術規範（已確立）

- **禁止向量／積木拼湊**：禁止使用 SVG / CSS 幾何形狀或積木拼湊角色與場景；角色與武器一律採真實 Sculpted 3D GLB ＋ 3 色調輪廓光（避免黑底黑塊）。
- **底座圓盤實體移除與快取控制**：角色 GLB 若帶底座圓盤，必須經 `scripts/rig_boss_characters.py` 以 Blender `bmesh` 實體移除並重綁骨架，不以埋地板 hack 掩蓋；替換 GLB 後須遞增 `src/cli/h5-boss-client.ts` 的 `?v=<n>`（目前為 `?v=3`）以避開瀏覽器 24h 快取。
- **獨立 3D 手牌覆蓋層**：3D 手牌渲染於獨立 `cardScene` + `cardCamera`（在 `renderer.clearDepth()` 之後），避免與石橋穿模，同時保留卡牌內部的 GLSL 視差景深。

## 重點施作原則（待後續實作）：33 號遠征隊攻防電影化演出（Cinematic Combat Choreography）

> **現況註記**：目前僅完成骨架動作基礎，下列電影化攻防演出**尚未實作**；後續優化打擊感與演出時須依此原則施作。

1. **我方進攻演出（Player Attack Choreography）**
   - 出招時動態切換／拉近鏡頭至出招英雄的側面越肩視角（Over-the-shoulder / Dynamic Tracking）。
   - 英雄實際向前衝刺至 Boss 面前（或遠程架勢蓄力），揮出 3D 弧形劍氣斬光或法術光束，而非僅在原地擺動。
   - 進攻 QTE 命中 `PERFECT` 時，觸發 **Hit-stop 頓幀（60–90ms）＋ 鏡頭微傾（Dutch Angle）＋ 金色火花爆散**，打完後流暢退回陣位並切回沃尼爾主視角。
2. **霸王進攻與防守演出（Boss Telegraph, Parry & Dodge Choreography）**
   - 進入 `boss_turn` 時壓暗電影暗角（Vignette），鏡頭切低並拉近以強化巨型霸王的壓迫感。
   - Boss 揮擊須伴隨清楚可視的暗紅斬波／衝擊波軌跡，與格擋／閃避判定時間點精準對齊。
   - **閃避（Dodge）**：英雄側身滑步並留下半透明速度殘影（Afterimage）。
   - **格擋（Parry）**：成功瞬間觸發 **~75ms Hit-stop 頓幀 ＋ 金色十字星芒火花（Starburst Clash）＋ 鏡頭猛推震動**。
3. **全段格擋「完美反擊」高潮演出（Full-Parry Counterattack Climax）**
   - 觸發時上下滑出電影黑邊（Letterbox），並進入短暫慢動作（Slow-Mo ~0.25×）。
   - 鏡頭貼地高速俯衝衝向霸王胸口，全員帶殘影同步衝刺斬出巨大金色交錯十字劍氣與擴散衝擊環。
   - 霸王劇烈後仰受創（破盾／大傷害），隨後收回黑邊平滑切回全景。

## 除錯鉤子

- `window.__BOSS_ON_STATE__`、`window.__BOSS_DEBUG__()` → `{ S, myUid, selectedCard, focusAlloc, locked, resolving, cardCount }`
