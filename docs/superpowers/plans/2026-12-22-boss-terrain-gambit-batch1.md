# Boss 地形博弈（第 1 批）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 三站位、半預告、三種地形、普攻／物攻／移動、快慢刀、每人血量，全部可實際遊玩。

**Architecture:** 規則全在 `src/cloud/tugboss.ts`，對外只送公開視圖。防守判定是一個純函式，伺服器（TS）與客戶端（`BossCine.judge`）各一份，用測試逐筆比對。畫面把英雄陣位 `home` 改成由站位決定並補間，既有演出沿用。

**Tech Stack:** TypeScript、vitest、Three.js（`String.raw` 客戶端）

**Spec:** `docs/superpowers/specs/2026-12-22-boss-terrain-gambit-design.md`

## Global Constraints

- 客戶端字串內不可有反引號或 `${`。
- 不在執行中增減燈光或切換 `castShadow`；物件預先建立。
- 不用 SVG、CSS 形狀或積木拼湊美術；碎塊用既有石柱 GLB，符文、裂痕、預告用地面著色器。
- 格擋 ±145ms、閃避 ±245ms、守護 +45ms；段距至少 380ms；整套不超過 3600ms。
- 防守演出最多延後 3 秒，伺服器防守逾時 10 秒。

## Review Focus

- 躲在石柱後只剩一段要擋：不得誤判為全段格擋反擊。
- 霸王砸裂橋但沒有人在上面：仍要坍塌並跳過下一次行動。
- 中路坍塌後左右可互跳，且不會移到坍塌站位。
- 防守回報太早、段數過多或非數字：不可得到格擋。
- 倒地者不可卡住回合；全隊倒地立即結束。

## 對規格的細化

- 坍塌傷害定為固定 10，連擊照常可格擋；規格的「受全額傷害」會讓誘敵永遠不划算。
- 岩甲衝擊改為兩段，石柱掩護後仍有一段可操作。
- 實際目標在我方全部行動後才抽，所以不存在可外洩的答案；公開視圖仍移除 `seed`。
- 第 1 批全員血量 100，角色差異留到第 3 批。

### Task 1: 規則引擎

**Files:** Modify `src/cloud/tugboss.ts`；Test `test/cloud/tugboss.spec.ts`、`test/cloud/bossTerrain.spec.ts`

**Interfaces — Produces:**

- `type BossLane = 0 | 1 | 2`
- `type BossTerrainId = 'pillar' | 'bridge' | 'rune'`
- `room.terrain: { id: BossTerrainId; state: 'intact' | 'spent' | 'collapsed'; hits: number }[]`
- `room.candidates: BossLane[]`、`room.strikeLane: BossLane | null`、`room.stuckTurns: number`
- `player.lane`、`player.stay`、`player.hp`、`player.maxHp`、`player.downed`
- `room.pendingHits: Record<uid, { hits: number[]; dmg: number; covered: boolean; aftershock: boolean }>`
- `judgeDefense(hits: number[], inputs: { at: number; mode: 'parry' | 'dodge' }[], bonus: number, until?: number): { results; leads }`
- `publicBossView(room): Omit<BossRoomState, 'seed'>`
- 出招輸入新增 `move?: number`；`kind` 新增 `'topple'`、`'rescue'`；防守改送 `inputs`

- [ ] 先寫測試並確認失敗：移動限制、候選與權重、掩護、推倒石柱、坍塌與跳過、符文、餘波、倒地救起、公開視圖、判定
- [ ] 實作並通過
- [ ] 模擬四種打法，調整數值，混合打法勝率最高
- [ ] Commit

### Task 2: 伺服器接線與客戶端判定

**Files:** Modify `src/cli/h5-arcade.ts`、`src/cli/h5-boss-cinematics.ts`、`src/cli/h5-boss-client.ts`；Test `test/cloud/bossCinematics.spec.ts`

- [ ] 測試：`BossCine.judge` 與 `judgeDefense` 對 2000 組隨機輸入結果相同；所有輸出點不含 `seed`
- [ ] 實作並通過
- [ ] Commit

### Task 3: 戰場畫面與操作介面

**Files:** Modify `src/cli/h5-boss-cinematics.ts`、`src/cli/h5-boss-client.ts`、`src/cli/h5-arcade.ts`

- [ ] 三路石橋、站位補間、石柱、裂痕、符文、預告、坍塌與碎柱演出
- [ ] 站位按鈕（Q／E）、推倒、救起、每人血量、出刀前 250ms 閃光
- [ ] 單人、兩人、手機尺寸實跑，0 console 錯誤，截圖檢視
- [ ] 更新 `tug-HANDOFF.md`，全套測試，Commit
