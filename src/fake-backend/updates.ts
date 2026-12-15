// [§4.2] GET /api/bot/v1/updates：長輪詢

import { Code, type Update } from '../contract/types'
import { fail, ok, tooMany, type BotRec, type HttpResult, type State } from './state'

const MAX_ID = Number.MAX_SAFE_INTEGER // 2^53 − 1

function parseInt64(raw: string | null): number | 'bad' | undefined {
	if (raw === null) return undefined
	if (!/^-?\d+$/.test(raw)) return 'bad' // [§0.3] 須為有限整數，格式錯回 B6
	const n = Number(raw)
	return Number.isSafeInteger(n) ? n : 'bad'
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

/** 可回傳的 update：updateId > W，且互動類未過期 */
function deliverable(state: State, bot: BotRec, limit: number): Update[] {
	const now = state.clock.now()
	bot.queue = bot.queue.filter((u) => u.updateId > bot.W) // [§1.3 Q4] ≤ W 的可刪
	return bot.queue
		.filter((u) => {
			// [§9.4] 即使逾期排程尚未執行，取件也不得返回已過 deadline 的互動
			if (u.kind === 'interaction' || u.kind === 'command') {
				const it = state.interactions.get(u.interactionId)
				return !!it && it.state === 'pending' && now < it.deadlineAt
			}
			return true
		})
		.sort((a, b) => a.updateId - b.updateId)
		.slice(0, limit)
}

export function getUpdates(
	state: State,
	bot: BotRec,
	query: URLSearchParams,
	onClientGone: (fn: () => void) => void,
): HttpResult | Promise<HttpResult> {
	// [§4.1] 取 update 120 次／分
	const wait = state.limiter.hit(`poll:${bot.botId}`, 120, 60_000)
	if (wait !== null) return tooMany(wait)

	const offset = parseInt64(query.get('offset'))
	const timeoutRaw = parseInt64(query.get('timeout'))
	const limitRaw = parseInt64(query.get('limit'))
	if (offset === 'bad' || timeoutRaw === 'bad' || limitRaw === 'bad') return fail(Code.B6_BAD_PARAM)
	// [§0.3] offset 有給時必須為 1 至 2^53−1；無效值回 B6，不推進 W
	if (offset !== undefined && (offset < 1 || offset > MAX_ID)) return fail(Code.B6_BAD_PARAM)
	const timeout = clamp(timeoutRaw ?? 0, 0, 30) // [§4.2] 0–30 秒，超出以邊界值處理
	const limit = clamp(limitRaw ?? 100, 1, 100) // [§4.2] 1–100

	// [§4.2 並發] 新請求到達時，舊請求立即結束並回 409
	bot.waiter?.finish(fail(Code.B5_SUPERSEDED, 409))

	// [§4.2] W = max(W, min(offset − 1, R))：只能確認已回傳過的編號；被取代也不回退
	if (offset !== undefined) bot.W = Math.max(bot.W, Math.min(offset - 1, bot.R))

	state.sweepExpired()
	const respond = (batch: Update[]): HttpResult => {
		if (batch.length) bot.R = Math.max(bot.R, batch[batch.length - 1].updateId)
		return ok(batch) // 無資料回空陣列
	}

	const now = deliverable(state, bot, limit)
	if (now.length > 0 || timeout === 0) return respond(now)

	return new Promise<HttpResult>((resolve) => {
		let done = false
		const finish = (r: HttpResult) => {
			if (done) return
			done = true
			clearTimeout(timer)
			if (bot.waiter === waiter) bot.waiter = null
			resolve(r)
		}
		const waiter = {
			finish,
			tryDeliver() {
				const batch = deliverable(state, bot, limit)
				if (batch.length > 0) finish(respond(batch))
			},
		}
		const timer = setTimeout(() => finish(respond(deliverable(state, bot, limit))), timeout * 1000)
		bot.waiter = waiter
		// 連線中斷：被放棄的批次不計入 R（§4.2「被替代的等待請求不得把尚未回傳的批次計入 R」同理）
		onClientGone(() => {
			if (done) return
			done = true
			clearTimeout(timer)
			if (bot.waiter === waiter) bot.waiter = null
		})
	})
}
