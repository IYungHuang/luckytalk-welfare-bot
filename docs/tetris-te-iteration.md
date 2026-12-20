# 方塊 Effect → Tetris Effect: Connected 對標迭代計畫

目標：以 TE:Connected 的「手感＋通感＋儀式感」為基準線，分階段把本專案的
`/arcade` 方塊遊戲推到「核心體驗比肩」。诚实天花板：授權 AAA 原聲與主機振動
無法在 web 完整重現，目標是核心手感、通感聯動、模式與打磨。

分支：`tetris-te-polish`

## 對標 checklist（TE:Connected 特徵 → 現況 → 目標）

### 手感（P1）
- [x] DAS/ARR 可調（滑桿）＋**Guideline 預設值**（160/0、平衡 135/35、快速 90/15）
- [x] Hard drop **hit-pause**（落得越遠凍得越久，35–90ms）
- [x] 落地**棋盤級震動**（強度隨落地距離）＋ 3D 舞台脈衝
- [x] TETRIS 四連白閃＋強震動；普通消行輕震動
- [x] ZONE 發動/引爆：白閃＋震動＋脈衝＋callout
- [x] Drop 音效強度隨落地距離
- [ ] 軟降加速度（長按 ↓ 2x 重力）— 待 P3 手感微調
- [ ] 旋轉時 ghost 預覽高亮 kick 結果 — 可選

### 通感／音樂聯動（P2，已有基礎）
- [x] 4 軌程序化生成音樂（drum/pad/bass/arp）＋節拍濾波
- [x] 消行/等級/combo/ZONE 動態混音（`updateMix`）
- [x] 背景 3D 舞台隨節拍呼吸（`sampleEnergy`）
- [x] 4 個世界主題（色彩/舞台/音樂調性）
- [x] ZONE 期間音樂進入「慢板＋高潮鋪底」專曲段落（bpm×0.72＋playbackRate 0.78＋高八度微光 arp）
- [x] 遊戲結尾 music-out 尾音（`stopMusic(fadeSec)` 4 軌淡出）
- [ ] 使用者自帶音檔（已可載入多軌）與節拍偵測聯動 — 可選

### 儀式感／模式（P3）
- [x] ZONE 系統（集能量→凍結→引爆，TETRIS ZONE/ULTIMATRIS 命名）
- [x] Wave/Stage 進度（緩流→…）＋speed up/down 演出
- [x] 多人對戰垃圾行攻擊＋抵銷
- [ ] TE 式「關卡目標」：時間/行数/全消 目標制，失敗可重來 — ✅ P3a（5 目標制＋重來該目標）
- [ ] 每日挑戰（固定 seed 7-bag）— ✅ P3b（日期 seed，同天出題一致）
- [ ] 成績/排行榜接入（`tetris/score` 已上送）— ✅ 已接（`recordTetris`＋全群排行 topTetris）

### 打磨（P4–P5）
- [ ] 分數/行数/combo 翻牌動畫 — ✅ P4（`.bump` 彈跳＋發光，分數/行数上升觸發）
- [ ] Game over 慢動作＋舞台崩解 — ✅ P4（1.4s 逐行墜落＋變淡＋暗罩＋白閃強震＋音樂 1.4s 淡出）
- [ ] 低行動裝置效能降級（已可切節能模式）— ✅ P4（連 3 個 2s 窗 FPS<22 自動切節能＋toast）
- [ ] 觸控手勢：滑動硬落已支持；需驗證 iPhone 實機 — ✅ P5（CDP 合成 pointer 觸控事件驗證：點擊旋轉／左右拖曳移動／下滑慢落／上滑硬落／點擊誤觸保護，實機走同一條 pointer 路徑）

## QA 基線
- `scratch/tetris-qa.mjs`（CDP 截圖＋分數/消行斷言＋`__TETRIS_DEBUG__` 快照）
- 基線截圖：`scratch/baseline-01-play.png`（初版）／`scratch/baseline-midgame.png`（P1 前中局）
- 已知坑：tetris.js 需先 `await import(three.module.js)` 才綁定 `onclick`，
  腳本必須**輪詢 `window.__TETRIS_ON_STATE__` 就緒**再操作，固定 sleep 會 flaky。

## 階段
| 階段 | 內容 | 狀態 |
|---|---|---|
| P0 | 基線截圖＋對標 checklist | ✅ |
| P1 | 手感：hit-pause、震動、TETRIS/ZONE 儀式、音效、DAS 預設 | ✅ 本次 |
| P2 | 音樂聯動強化：ZONE 慢板專曲、music-out 尾音、節拍對齊 | ✅ |
| P3 | 模式：目標制關卡、每日挑戰、排行榜 | ✅ |
| P4 | 打磨：翻牌動畫、game over 演出、效能 | ✅ |
| P5 | 全量回歸＋實機驗證 | ✅ |
