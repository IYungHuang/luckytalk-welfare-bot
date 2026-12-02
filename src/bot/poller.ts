// 長輪詢迴圈（契約 §4.2）。可用 AbortSignal 乾淨中止。

import { Superseded, type ApiClient, type Sleep } from './apiClient'
import { realSleep } from './apiClient'
import type { Store } from './store'
import type { Update } from '../contract/types'

const OFFSET_KEY = 'nextOffset'

export async function runPoller(opts: {
	api: ApiClient
	store: Store
	handle: (u: Update) => Promise<void>
	signal: AbortSignal
	timeoutSec?: number
	log?: (msg: string) => void
	sleep?: Sleep
}): Promise<void> {
	const { api, store, handle, signal } = opts
	const log = opts.log ?? (() => {})
	const sleep = opts.sleep ?? realSleep
	const saved = store.getMeta(OFFSET_KEY)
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
			store.setMeta(OFFSET_KEY, String(next))
		}
	}
}
