# 卡牌拔河（1v1）＋ Boss 對決（合作討伐）— Handoff

分支：`feat/tug-of-war`（worktree：`/Users/appgongyong/front_end/luckytalk-vote-bot-tug`）。
已全面重構為 **For The King 風格：同步回合＋專注擲骰（Focus Slot-Roll）＋偽 3D 桌遊舞台＋前景真 3D 倒角扇形卡牌**。

## 檔案地圖

| 檔案 | 角色 |
| --- | --- |
| `src/cloud/tugofwar.ts` | 1v1 核心：確定性 PRNG 擲骰、專注鎖金格、6 張卡牌、同步回合房間引擎 |
| `src/cloud/tugboss.ts` | Boss 核心：2~4 人合作討伐、Boss 意圖預告（`pull`/`slam`/`shield`/`rage`）、5 張卡牌 |
| `src/cli/h5-tugofwar-client.ts` | 1v1 客戶端：偽 3D 桌遊舞台＋PMREM 柔光棚＋3D 扇形手牌＋空中 3D 水晶擲骰 |
| `src/cli/h5-boss-client.ts` | Boss 客戶端：熔岩岩魔＋護盾晶盤＋震地衝擊波＋3D 扇形手牌＋意圖預告橫幅 |
| `src/cli/h5-arcade.ts` | 伺服器接線：端點 `{ card, focus }`、WS 推送（含鎖定即時廣播）、底部 `.ftk-action-bar` HTML/CSS |
| `test/cloud/tugofwar.spec.ts` | 1v1 單元測試（6 項） |
| `test/cloud/tugofwarWiring.spec.ts` | 客戶端語法與接線測試（2 項） |
| `test/cloud/tugboss.spec.ts` | Boss 核心與生命週期測試（4 項） |

## 玩法摘要（3 秒上手）

1. **選前景 3D 卡牌**（滑鼠懸停抬起／點選，或數字鍵 `1–6`／`1–5`）
2. **分配專注（Focus）**：按底部 `＋ / −`（或方向鍵）把隨機格從右往左鎖成**必中金格（★）**
3. **鎖定拉繩／出擊**（按鈕或空白鍵／Enter）：雙方（或全隊）鎖定後立即同步開獎，空中 3D 水晶判定格逐格翻轉，卡牌飛入中場炸出特效並拉扯繩索與旗幟！

### 1v1 卡牌（`TUG_CARDS`）
- `steady` 穩健拉繩（3 格 · 80%）
- `power` 全力猛拉（4 格 · 65% · 高爆發拉力）
- `wall` 鐵壁防禦（3 格 · 75% · ≥2 中減免對方本回 65% 拉力）
- `entangle` 絆繩干擾（3 格 · 70% · ≥2 中對方命中 -15%，2 回合）
- `charge` 聚氣回能（2 格 · 85% · ≥1 中回復 +2 專注，全中 +3）
- `ultimate` 破釜沉舟（5 格 · 55% · 消耗 2 專注）

### Boss 合作卡牌（`BOSS_CARDS`）
- `steady` 合力拉繩（3 格 · 80%）
- `power` 全力重擊（4 格 · 65%）
- `smash` 破盾重錘（3 格 · 75% · ≥2 中擊碎護盾＋1.5× 輸出）
- `guard` 守護結界（3 格 · 75% · ≥2 中抵擋震地擊退與減命中）
- `rally` 全村鼓舞（4 格 · 65% · 消耗 1 專注，≥3 中全隊 +1 專注並提升拉力 ×1.35）

## 視覺規格（`pseudo-3d-camera-craft`）

- 廣角近拍 `FOV 60°`、6 面 `PMREMGenerator` 柔光棚＋三點式色溫打光
- Anchored Lissajous 呼吸微擺＋指標微視差＋二階臨界阻尼彈簧鏡頭
- `cardHand` 掛載於 `camera` 空間（`position.y = -visH * 0.145`），`stageRig.position.y = 0.85` 讓完整 3D 卡面清晰高於底部 `.ftk-action-bar`
- 載入 WebGL 成功後自動加上 `.tug-3d-on` / `.boss-3d-on` 隱藏備援 2D HTML 按鈕列

## 除錯鉤子

- `window.__TUG_ON_STATE__`、`window.__TUG_DEBUG__()` → `{ S, myUid, selectedCard, focusAlloc, locked, resolving, cardCount }`
- `window.__BOSS_ON_STATE__`、`window.__BOSS_DEBUG__()` → 同上

## 驗證狀態（2026-12-22）

- `pnpm typecheck`：通過
- `pnpm build:h5`：通過
- `npx vitest run test/cloud/tugofwar.spec.ts test/cloud/tugofwarWiring.spec.ts test/cloud/tugboss.spec.ts`：**3/3 files, 12/12 tests passed**
- Headless Chrome（native macOS GPU）截圖驗證：1v1 與 Boss 雙分頁開獎流程、3D 扇形卡牌、空中 3D 水晶擲骰與 Boss 血量／旗位同步皆正常，**0 console/page error**。
