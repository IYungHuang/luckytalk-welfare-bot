// 長輪詢迴圈（契約 §4.2）。可用 AbortSignal 乾淨中止。

import { Superseded, type ApiClient, type Sleep } from './apiClient.js'
import { realSleep } from './apiClient.js'
import type { Store } from './store'
import type { Update } from '../contract/types'
import { createHash } from 'node:crypto'

// 進度依「後端＋BOT」分開存：同一個 vote.db 先接假後端再接真後端時，假後端留下的大
// updateId 會讓真後端的每一筆都被當成已處理而略過（2026-12-12 實測：offset 1796218124072
// 略過真後端的 updateId 3）。key 用 token 的雜湊，不存明文；輪替 token 等於從頭開始，
// 伺服器的確認水位不重設（契約 §4.2），最多重處理一筆（至少一次，本來就要冪等）。
export function offsetKeyFor(baseUrl: string, token: string): string {
	const bot = createHash('sha256').update(token).digest('hex').slice(0, 16)
	return `nextOffset:${baseUrl.replace(/\/+$/, '')}:${bot}`
}

export async function runPoller(opts: {
	api: ApiClient
	store: Store
	handle: (u: Update) => Promise<void>
	signal: AbortSignal
	offsetKey: string
	timeoutSec?: number
	log?: (msg: string) => void
	sleep?: Sleep
}): Promise<void> {
	const { api, store, handle, signal } = opts
	const log = opts.log ?? (() => {})
	const sleep = opts.sleep ?? realSleep
	const saved = store.getMeta(opts.offsetKey)
	let next: number | undefined = saved ? Number(saved) : undefined

	while (!signal.aborted) {
		let updates: Update[]
		try {
			const r = await api.getUpdates(next, opts.timeoutSec ?? 25, signal)
			if (r.code !== 1) {
				log(`getUpdates code=${r.code}`)
				await sleep(1000, signal)
				continue
			}
			updates = r.data
		} catch (e) {
			if (signal.aborted) return
			if (e instanceof Superseded) log('長輪詢被新請求取代（同一支 BOT 有另一個程式在跑？）')
			else log(`getUpdates 例外 ${String(e)}`)
			try {
				await sleep(1000, signal)
			} catch {
				return
			}
			continue
		}

		for (const u of updates) {
			// [§1.3 Q7] 至少一次：同一 updateId 可能重來，以 offset 跳過已處理的
			if (next !== undefined && u.updateId < next) {
				log(`略過 updateId ${u.updateId}（小於已處理的 offset ${next}）`)
				continue
			}
			try {
				await handle(u)
			} catch (e) {
				log(`處理 update ${u.updateId} 失敗：${String(e)}`)
			}
			next = u.updateId + 1
			store.setMeta(opts.offsetKey, String(next))
		}
	}
}
