// [§19.1] 斜線指令：BOT 註冊（commands/set）與使用者觸發（command/invoke）

import { randomUUID } from 'node:crypto'
import { Code } from '../contract/types'
import { fail, ok, tooMany, type BotRec, type HttpResult, type State } from './state'
import { validateCommands } from './validate'

const DEADLINE_MS = 10_000 // [§19.1] 10 秒 deadlineAt 沿用 §9

/** POST /api/bot/v1/commands/set */
export function setCommands(state: State, bot: BotRec, body: Record<string, unknown>): HttpResult {
	const w = state.limiter.hit(`other:${bot.botId}`, 120, 60_000) // [§4.1] 其餘 BOT 端點
	if (w !== null) return tooMany(w)
	const commands = validateCommands(body.commands)
	if (!commands) return fail(Code.B6_BAD_PARAM) // [§19.1] 不合回 B6
	bot.commands = commands
	return ok({ commands })
}

/** POST /api/bot/command/invoke（form-urlencoded；呼叫者以 x-test-uid 模擬登入） */
export function invokeCommand(state: State, uid: string, form: URLSearchParams): HttpResult {
	const roomId = Number(form.get('roomId'))
	const botId = Number(form.get('botId'))
	const command = form.get('command') ?? ''
	const argsRaw = form.get('args')
	const threadRootIdRaw = form.get('threadRootId')

	// [§19.1] 呼叫者為房有效成員 → I2
	const room = state.rooms.get(roomId)
	if (!room || !room.members.has(uid)) return fail(Code.I2_NOT_MEMBER)
	// [§19.1] threadRootId（若給）須屬於該房 → I3
	const threadRootId = threadRootIdRaw ? threadRootIdRaw : null
	if (threadRootId !== null && !room.threads.has(threadRootId)) return fail(Code.I3_BAD_MESSAGE)
	// [§19.1] BOT 在該房有效且 replyEnabled → I4（假後端未實作 §19.3 私聊房）
	const bot = state.bots.get(botId)
	if (!bot || !bot.enabled || !bot.replyEnabled || !room.bots.has(botId))
		return fail(Code.I4_BOT_UNAVAILABLE)
	// [§19.1] command 存在於該 BOT 指令清單 → I5
	if (!bot.commands.some((c) => c.name === command)) return fail(Code.I5_BAD_OPTION)
	// [§19.1] args ≤ 500 UTF-16 code unit。契約未指定錯誤碼，假後端回 I5 [契約未定義，推定]
	if (argsRaw !== null && argsRaw.length > 500) return fail(Code.I5_BAD_OPTION)
	// [§19.1] 限流每人每分 20 次 → I7
	if (state.limiter.hit(`invoke:${uid}`, 20, 60_000) !== null) return fail(Code.I7_TOO_FREQUENT)

	// [§19.1] 不做 (uid, command) pending 去重：每次合法呼叫建立獨立 interactionId
	const interactionId = randomUUID()
	const deadlineAt = state.clock.now() + DEADLINE_MS
	// [§19.1 v0.8.1] args：有給且非空字串時原樣（不 trim）；缺席或空字串為 null
	const args = argsRaw ? argsRaw : null
	state.enqueue(bot, (updateId) => {
		state.interactions.set(interactionId, {
			interactionId,
			kind: 'command',
			botId,
			roomId,
			messageId: null,
			buttonId: null,
			command,
			args,
			threadRootId,
			presserUid: uid,
			state: 'pending',
			deadlineAt,
			ackText: null,
			updateId,
		})
		return {
			updateId,
			kind: 'command',
			interactionId,
			roomId,
			threadRootId,
			presserUid: uid,
			command,
			args,
			deadlineAt,
		}
	})
	return ok({ interactionId, deadlineAt })
}
