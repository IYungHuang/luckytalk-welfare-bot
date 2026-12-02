// 單獨啟動假後端：PORT=8787 npm run fake
// 啟動後用 /__test/bots、/__test/rooms 建立 BOT 與房間（見 src/fake-backend/testRoutes.ts）。

import { startFakeBackend } from '../fake-backend/server'

const port = Number(process.env.PORT ?? 8787)
const fb = await startFakeBackend({ port })
console.log(`fake backend listening on ${fb.url}`)
