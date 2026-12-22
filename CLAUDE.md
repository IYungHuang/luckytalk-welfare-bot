# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

以下只補 AGENTS.md 沒寫的部分。

## 測試與格式

```bash
pnpm vitest run test/bot/tally.spec.ts               # 單一檔案
pnpm vitest run test/bot/tally.spec.ts -t "測試名稱"   # 單一測試
pnpm prettier --check <改過的檔案>
```

`pnpm format:check` 在未改動的檔案上本來就會失敗，只看自己改過的檔案；不要跑全倉 `pnpm format`，會帶出大量無關 diff。

## 本機看 H5

```bash
PORT=8790 pnpm h5:lab
# http://127.0.0.1:8790/dev/arcade?uid=u1&name=A
```

`/dev/arcade` 以假身分簽 initData，換 `uid` 多開分頁即可測多人；`NODE_ENV=production` 或 Cloud Run 上不存在。只有鋼鐵突擊的 client JS 會熱重載（F5 生效），其他遊戲與所有伺服器端程式改完都要重啟。

## 請求流向

- `src/cli/cloud-server.ts`（健康檢查、`/webhook`）→ `h5-lab.ts` 的 `handleRequest` → `h5-ttt.ts` → `h5-arcade.ts`。`h5-lab.ts` 名為實驗室，實際上也是正式環境的 H5 路由，不能當除錯檔隨意改。
- BOT 有兩個入口：`src/bot/main.ts`（長輪詢或獨立 webhook）與 `cloud-server.ts`。兩者共用 `Handlers`，但各自註冊斜線指令、各自建立 store；改啟動流程要兩邊都改。
- `h5-arcade.ts` 同時放頁面 HTML、`/api/arcade/*`、SSE 與 `/ws/arcade`。井字棋、黑白棋、猜拳、俄羅斯方塊、投票、輪盤的房間狀態在這個檔；賽車、鋼鐵突擊、福委會、水族館、排行榜在 `src/cloud/`。
- 身分一律取自驗簽後的 initData（`h5-demo.ts` 的 `verifyInitData`），不信任前端傳來的 uid。

## 遊戲前端（`src/cli/h5-*-client.ts`）

- 每個遊戲是包在 `String.raw` 模板裡的瀏覽器 JS，由 `/api/arcade/assets/<game>.js` 提供，透過 `window.__ARCADE_BRIDGE__` 與拼盤頁溝通。
- 模板內不可有反引號、`${` 或 TypeScript 語法。`tsc` 看不到裡面的錯誤，語法錯會讓整個遊戲起不來；`test/cloud/` 各遊戲 spec 的 `new Function(...)` 才是語法檢查，每次改完都要跑對應的 spec。
- 島嶼（client＋shaders＋landmarks）與水族館（shaders＋hall＋client）由多檔串成一包，識別字共用同一作用域。兩者都包含 `h5-island-sculpt.ts`：玩家角色的造型與黏土材質只有這一份，改它會同時影響島嶼與水族館大廳。
- 3D 場景執行中不要增減燈光或切換 `castShadow`，會觸發著色器重新編譯；自訂 `onBeforeCompile` 要給獨立的 `customProgramCacheKey`。

## 美術規則

- 除非使用者指定，不用向量插畫（SVG 圖形、CSS 形狀拼畫）繪圖。2026-12-22 載入畫面曾用 SVG 分層佈景，使用者判定質感不如舊版而退回。
- 載入畫面這類靜態美術，用遊戲本身的 3D 場景離線算圖，材質與光線才會和進場後一致。
- 島嶼與水族館的載入圖層在 `assets/veil/`。`h5-island-cast.ts` 的角色造型改了要重拍：`scripts/render-veil-plates.js` → `scripts/encode-veil-plates.sh`，再把回傳的位置更新到 `h5-veil-scenes.ts`。進度條（托板、泥條、小雞、小魚）由 `scripts/render-veil-bar.js` 拍攝，轉檔方式相同。
- 角色造型只有 `h5-island-cast.ts` 一份名冊，步態只有 `applyClayGait` 一份，兩個場景共用。黏土偶不彈跳、不拉伸。

## 持久化與部署限制

- `FIRESTORE_ENABLED=false` 時，SQLite 只存 BOT 的投票資料；拼盤房間、排行榜、水族館、井字棋都只在記憶體，重啟即失。`docs/h5-guide.md` §2 的說法較籠統，以程式為準。
- 賽車與鋼鐵突擊的房間即使有 Firestore，重啟後也會重建。
- 新增需要持久化或長連線的模組，要掛進 `cloud-server.ts` 的 `stop()`。
- 連線與房間都在單一進程，正式環境必須維持單一實例。Firebase Hosting 不支援 WebSocket Upgrade，要用 `WS_ORIGIN` 直連 Cloud Run。

## 新增檔案或素材時

- `src/cli/` 下不是 `h5-*` 命名、但正式環境要用的檔案，必須同時加進 `tsconfig.build.json` 與 `Dockerfile` 的 `COPY`，否則本機正常、映像檔缺檔。
- 素材與 three.js 附加模組都走白名單：鋼鐵突擊為 `METAL_ASSET_FILES`，three 的 `examples/jsm` 為 `getThreeJsmAsset`，都在 `h5-arcade.ts`。
- `.gcloudignore` 排除了 `assets/aquarium/inverts/` 中尚未使用的模型；啟用其中一個時要一併移除該行。

## 動手前先讀

Claude Code 不會自動載入 `.agents/skills/`，相關工作請自行開啟：

| 工作                          | 文件                                              |
| ----------------------------- | ------------------------------------------------- |
| 水族館、水體、魚與水母        | `.agents/skills/aquarium-water-craft/SKILL.md`    |
| 鋼鐵突擊：動作、敵人、載具    | `.agents/skills/metal-action-binding/SKILL.md`    |
| 鋼鐵突擊：雪碧圖素材          | `.agents/skills/metal-character-sprites/SKILL.md` |
| 鋼鐵突擊：關卡場景            | `.agents/skills/metal-scene-level-craft/SKILL.md` |
| 鋼鐵突擊：畫面驗證            | `.agents/skills/metal-visual-qa/SKILL.md`         |
| 賽車                          | `racing-HANDOFF.md`                               |
| 俄羅斯方塊                    | `docs/tetris-te-iteration.md`                     |
| H5 驗簽、即時同步、觸控、橫向 | `docs/h5-guide.md`                                |

交接文件裡的進度、行號與測試數量是當時快照，以程式與 git 為準。

## Git

`origin` 是 GitLab，`github` 是 GitHub。`racing-HANDOFF.md` 的界線：未經使用者同意不 commit 到正式分支、不 push、不部署；push 只到 GitHub；不要動 `.firebase/`。
