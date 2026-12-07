// [§11] 正在輸入

import { Code } from '../contract/types'
import { fail, ok, tooMany, type BotRec, type HttpResult, type State } from './state'

const isId = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0
const isStr = (v: unknown): v is string => typeof v === 'string'

export function sendTyping(state: State, bot: BotRec, body: Record<string, unknown>): HttpResult {
	const w = state.limiter.hit(`typing:${bot.botId}`, 600, 60_000)
	if (w !== null) return tooMany(w)

	if (!isId(body.roomId)) return fail(Code.B6_BAD_PARAM)
	const room = state.rooms.get(body.roomId)
	if (!room || (!room.isDm && !room.bots.has(bot.botId))) return fail(Code.B7_NO_ROOM)
	if (body.threadRootId != null) {
		if (!isStr(body.threadRootId) || !room.threads.has(body.threadRootId)) {
			return fail(Code.B8_BAD_REF)
		}
	}

	state.typings.push({
		roomId: room.roomId,
		threadRootId: (body.threadRootId as string | undefined) ?? null,
		botUid: bot.uid,
		ts: state.clock.now(),
	})
	return ok(null)
}
