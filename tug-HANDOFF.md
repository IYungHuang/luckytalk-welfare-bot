# Boss 對決（2~4 人合作討伐）— Handoff

分支：`feat/tug-of-war`（worktree：`/Users/appgongyong/front_end/luckytalk-vote-bot-tug`）。
1v1 拔河模式已移除，目前僅保留 **For The King 風格 2~4 人合作 Boss 討伐（`tab=boss`）**。

## 檔案地圖

| 檔案 | 角色 |
| --- | --- |
| `src/cloud/tugboss.ts` | Boss 核心：2~4 人合作討伐、確定性擲骰、Boss 意圖預告（`pull`/`slam`/`shield`/`rage`）、5 張卡牌 |
| `src/cli/h5-boss-client.ts` | Boss 客戶端：火山暮色天空球、龜裂熔岩桌面、4 職業微縮英雄、多關節熔岩岩魔、512×720 典藏閃卡 3D 手牌 |
| `src/cli/h5-arcade.ts` | 伺服器接線：`tugboss/*` 端點、WS 推送（含鎖定即時廣播）、底部 `.ftk-action-bar` HTML/CSS |
| `test/cloud/tugboss.spec.ts` | Boss 核心＋生命週期＋客戶端 bundle 測試（5 項） |

## 玩法摘要（3 秒上手）

1. 看上方 **Boss 意圖預告**（震地／護盾／狂暴／巨力反拉）
2. 選前景 **3D 閃卡**（滑鼠懸停抬起／點選，或數字鍵 `1–5`）
3. 按底部 `＋ / −` 分配 **專注（Focus）** 鎖定必中金格（★），按 **鎖定出擊**（或空白鍵／Enter）同步開獎！

### 卡牌（`BOSS_CARDS`）
- `steady` 合力拉繩（3 格 · 80%）
- `power` 全力重擊（4 格 · 65%）
- `smash` 破盾重錘（3 格 · 75% · ≥2 中擊碎護盾＋1.5× 輸出）
- `guard` 守護結界（3 格 · 75% · ≥2 中抵擋震地擊退與減命中）
- `rally` 全村鼓舞（4 格 · 65% · 消耗 1 專注，≥3 中全隊 +1 專注並提升拉力 ×1.35）

## 除錯鉤子

- `window.__BOSS_ON_STATE__`、`window.__BOSS_DEBUG__()` → `{ S, myUid, selectedCard, focusAlloc, locked, resolving, cardCount }`
