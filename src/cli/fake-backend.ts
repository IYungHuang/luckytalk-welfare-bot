// 單獨啟動假後端：PORT=8787 npm run fake
// 資料全在記憶體：重啟會清空 BOT、房間與 BOT 註冊的指令，BOT 也要一起重啟。
// 啟動後用 /__test/bots、/__test/rooms 建立 BOT 與房間（見 src/fake-backend/testRoutes.ts）。

import { startFakeBackend } from '../fake-backend/server'

const port = Number(process.env.PORT ?? 8787)
// 以啟動時刻當編號起點：重啟後 updateId／messageId 不會和上一輪重複
const fb = await startFakeBackend({ port, idBase: Date.now() })
console.log(`fake backend listening on ${fb.url}`)
