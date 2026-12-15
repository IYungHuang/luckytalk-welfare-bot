// 每個投票一條編輯佇列。
// 契約 §10.2 第 5a 列：每支 BOT 對每則訊息每秒至多編輯 1 次，超過回 429。
// 所以不是「每票編輯一次」，而是把期間內的票數合併成最新狀態，每秒最多送一次。
// 每次送出前都從 SQLite 重讀，送的永遠是當下最新的卡片。

import type { ApiClient, Sleep } from './apiClient'
import { realSleep } from './apiClient.js'

const MIN_INTERVAL_MS = 1100 // 1 秒再留 100ms 餘裕

export interface EditJob {
	roomId: number
	messageId: number
	/** 產生這次要送的編輯內容；回 null＝不用送 */
	build(): { content: string; components: unknown; buttons: unknown } | null
}

interface Lane {
	dirty: boolean
	running: Promise<void> | null
	lastSentAt: number
	job: EditJob
}

export class EditQueue {
	private lanes = new Map<number, Lane>()

	constructor(
		private api: ApiClient,
		private log: (msg: string) => void = () => {},
		private sleep: Sleep = realSleep,
		private now: () => number = Date.now,
	) {}

	schedule(pollId: number, job: EditJob): void {
		let lane = this.lanes.get(pollId)
		if (!lane) {
			lane = { dirty: false, running: null, lastSentAt: 0, job }
			this.lanes.set(pollId, lane)
		}
		lane.job = job
		lane.dirty = true
		if (!lane.running) lane.running = this.run(lane).finally(() => (lane!.running = null))
	}

	private async run(lane: Lane): Promise<void> {
		while (lane.dirty) {
			lane.dirty = false
			const wait = lane.lastSentAt + MIN_INTERVAL_MS - this.now()
			if (wait > 0) await this.sleep(wait)
			const body = lane.job.build()
			if (!body) continue
			try {
				// [§10.1] 帶 content 時必須帶 parseMode，否則 entities 被清掉、圍欄符號露出來
				const r = await this.api.edit({
					roomId: lane.job.roomId,
					messageId: lane.job.messageId,
					content: body.content,
					parseMode: 'markdown',
					components: body.components as never,
					buttons: body.buttons as never,
				})
				if (r.code !== 1) this.log(`edit 失敗 code=${r.code}`)
			} catch (e) {
				this.log(`edit 例外 ${String(e)}`)
			}
			lane.lastSentAt = this.now()
		}
	}

	/** 等全部佇列清空（測試與關機用） */
	async idle(): Promise<void> {
		for (;;) {
			const running = [...this.lanes.values()].map((l) => l.running).filter(Boolean)
			if (running.length === 0) return
			await Promise.all(running)
		}
	}
}
