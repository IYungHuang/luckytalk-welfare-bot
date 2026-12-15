// 可注入時鐘。契約 §8.0：deadline_at 與可編輯期限以「資料庫時間」為準，假後端以此代替。
// 手動時鐘讓 10 秒逾期、每秒 1 次編輯限流的測試不必真的等待。

export interface Clock {
	now(): number
	/** 時間前進後要做的事（假後端用來跑逾期掃描） */
	onAdvance(fn: () => void): void
}

export function systemClock(): Clock {
	return {
		now: () => Date.now(),
		onAdvance: () => {},
	}
}

export interface ManualClock extends Clock {
	advance(ms: number): void
	set(ms: number): void
}

export function manualClock(start = 1_700_000_000_000): ManualClock {
	let t = start
	const listeners: Array<() => void> = []
	return {
		now: () => t,
		onAdvance: (fn) => {
			listeners.push(fn)
		},
		advance(ms) {
			t += ms
			for (const fn of listeners) fn()
		},
		set(ms) {
			t = ms
			for (const fn of listeners) fn()
		},
	}
}

/** 滑動視窗限流。回傳 null＝通過；否則回建議的 Retry-After 秒數（整數，≥ 1） */
export class Limiter {
	private hits = new Map<string, number[]>()

	constructor(private clock: Clock) {}

	hit(key: string, limit: number, windowMs: number): number | null {
		const now = this.clock.now()
		const list = (this.hits.get(key) ?? []).filter((t) => t > now - windowMs)
		if (list.length >= limit) {
			this.hits.set(key, list)
			const waitMs = list[0] + windowMs - now
			return Math.max(1, Math.ceil(waitMs / 1000))
		}
		list.push(now)
		this.hits.set(key, list)
		return null
	}
}
