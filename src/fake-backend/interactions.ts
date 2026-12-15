// [§9.3] 觸發（使用者呼叫，管理端點：一律 HTTP 200）、[§16.3] select／form、[§9.5] BOT 確認

import { randomUUID } from 'node:crypto'
import { Code, type BotComponent, type Button } from '../contract/types'
import {
	fail,
	ok,
	tooMany,
	type BotRec,
	type HttpResult,
	type InteractionRec,
	type State,
} from './state'

const DEADLINE_MS = 10_000 // [§9.2] 建立當下 + 10 秒

type Target =
	| { kind: 'button'; button: Button }
	| { kind: 'select'; comp: Extract<BotComponent, { kind: 'select' }> }
	| { kind: 'form'; comp: Extract<BotComponent, { kind: 'formButton' }> }
	| { kind: 'checklist'; comp: Extract<BotComponent, { kind: 'checklist' }> }

function findTarget(
	buttons: Button[][] | null,
	components: BotComponent[] | null,
	id: string,
): Target | null {
	const b = buttons?.flat().find((x) => x.id === id)
	if (b) return { kind: 'button', button: b }
	const c = components?.find((x) => x.id === id)
	if (c?.kind === 'select') return { kind: 'select', comp: c }
	if (c?.kind === 'formButton') return { kind: 'form', comp: c }
	if (c?.kind === 'checklist') return { kind: 'checklist', comp: c }
	return null
}

function parseJson(raw: string | null): unknown {
	if (raw === null) return undefined
	try {
		return JSON.parse(raw)
	} catch {
		return Symbol.for('bad')
	}
}

/** POST /api/bot/interaction/press（form-urlencoded；呼叫者以 x-test-uid 模擬登入） */
export function press(state: State, uid: string, form: URLSearchParams): HttpResult {
	const roomId = Number(form.get('roomId'))
	const messageId = Number(form.get('messageId'))
	const buttonId = form.get('buttonId') ?? ''

	// [§9.3 第 1 列] 呼叫者是該房有效成員
	const room = state.rooms.get(roomId)
	if (!room || !room.members.has(uid)) return fail(Code.I2_NOT_MEMBER)
	// [§9.3 第 2 列] 訊息存在於該房、未撤回、sendUid 是 BOT
	const msg = state.messages.get(messageId)
	if (!msg || msg.roomId !== roomId || msg.withdrawn || msg.botId === null)
		return fail(Code.I3_BAD_MESSAGE)
	// [§9.3 第 3 列] BOT 可接收互動
	const bot = state.bots.get(msg.botId)
	if (!bot || !bot.enabled || !bot.replyEnabled || !room.bots.has(bot.botId)) {
		return fail(Code.I4_BOT_UNAVAILABLE)
	}
	// [§9.3 第 4 列] 訊息「目前」的 buttons／components 含 buttonId
	const target = findTarget(msg.buttons, msg.components, buttonId)
	if (!target) return fail(Code.I5_BAD_OPTION)
	// [§9.3 第 5 列] 非連結型、非 H5 型
	if (target.kind === 'button' && (target.button.url || target.button.webApp))
		return fail(Code.I5_BAD_OPTION)

	// [§16.3] select：values 必填，不重複、長度在 min..max、每個值在 options 內
	let values: string[] | undefined
	let formValues: Record<string, string> | undefined
	if (target.kind === 'select') {
		const v = parseJson(form.get('values'))
		const c = target.comp
		const min = c.minValues ?? 1
		const max = c.maxValues ?? 1
		const allowed = new Set(c.options.map((o) => o.value))
		if (
			!Array.isArray(v) ||
			!v.every((x) => typeof x === 'string') ||
			new Set(v).size !== v.length ||
			v.length < min ||
			v.length > max ||
			!v.every((x) => allowed.has(x))
		) {
			return fail(Code.I5_BAD_OPTION)
		}
		values = v as string[]
	} else if (target.kind === 'form') {
		// [§16.3] formValues：只接受定義過的 name、required 非空、≤ maxLength、select 值在 options
		const v = parseJson(form.get('formValues'))
		if (typeof v !== 'object' || v === null || Array.isArray(v)) return fail(Code.I5_BAD_OPTION)
		const fields = new Map(target.comp.modal.fields.map((f) => [f.name, f]))
		for (const [k, val] of Object.entries(v)) {
			const f = fields.get(k)
			if (!f || typeof val !== 'string') return fail(Code.I5_BAD_OPTION)
			if (val.length > (f.maxLength ?? 200)) return fail(Code.I5_BAD_OPTION)
			if (f.inputType === 'select' && val !== '' && !f.options?.some((o) => o.value === val)) {
				return fail(Code.I5_BAD_OPTION)
			}
		}
		for (const f of fields.values()) {
			if (f.required && !((v as Record<string, string>)[f.name] ?? '').trim())
				return fail(Code.I5_BAD_OPTION)
		}
		formValues = v as Record<string, string>
	} else if (target.kind === 'checklist') {
		const v = parseJson(form.get('values'))
		const allowed = new Set(target.comp.items.map((o) => o.value))
		if (
			!Array.isArray(v) ||
			!v.every((x) => typeof x === 'string') ||
			new Set(v).size !== v.length ||
			v.length > target.comp.items.length ||
			!v.every((x) => allowed.has(x))
		) {
			return fail(Code.I5_BAD_OPTION)
		}
		values = v as string[]
	}

	// [§9.3 第 6 列] allowedUids
	const allowedUids = target.kind === 'button' ? target.button.allowedUids : target.comp.allowedUids
	if (allowedUids && !allowedUids.includes(uid)) return fail(Code.I6_NOT_ALLOWED)

	// [§9.3 第 7 列] 同 (呼叫者, messageId, buttonId) 已有未逾期 pending → 回那一筆
	const now = state.clock.now()
	let stale: InteractionRec | undefined
	for (const it of state.interactions.values()) {
		if (
			it.presserUid === uid &&
			it.messageId === messageId &&
			it.buttonId === buttonId &&
			it.state === 'pending'
		) {
			if (now < it.deadlineAt)
				return ok({ interactionId: it.interactionId, deadlineAt: it.deadlineAt })
			stale = it
		}
	}

	// [§9.3 第 8 列] 每位使用者對每支 BOT 10 次／分；每支 BOT 合計 600 次／分
	if (state.limiter.hit(`press-user:${uid}:${bot.botId}`, 10, 60_000) !== null)
		return fail(Code.I7_TOO_FREQUENT)
	if (state.limiter.hit(`press-bot:${bot.botId}`, 600, 60_000) !== null)
		return fail(Code.I7_TOO_FREQUENT)

	// [§9.3 第 9 列] 已過期的 pending 先轉 expired（含推送）
	if (stale) state.expire(stale)

	// [§9.3 第 10 列] 建立 pending 並入列
	const interactionId = randomUUID()
	const deadlineAt = now + DEADLINE_MS
	const componentKind = target.kind
	const u = state.enqueue(bot, (updateId) => {
		const upd = {
			updateId,
			kind: 'interaction' as const,
			interactionId,
			roomId,
			messageId,
			threadRootId: msg.threadRootId,
			buttonId,
			presserUid: uid,
			deadlineAt,
			componentKind,
			...(values ? { values } : {}),
			...(formValues ? { formValues } : {}),
		}
		state.interactions.set(interactionId, {
			interactionId,
			kind: componentKind,
			botId: bot.botId,
			roomId,
			messageId,
			buttonId,
			command: null,
			args: null,
			threadRootId: msg.threadRootId,
			presserUid: uid,
			state: 'pending',
			deadlineAt,
			ackText: null,
			updateId,
		})
		return upd
	})
	void u
	return ok({ interactionId, deadlineAt })
}

/** POST /api/bot/v1/interactions/ack */
export function ack(state: State, bot: BotRec, body: Record<string, unknown>): HttpResult {
	// [§9.5] 獨立一桶：每支 BOT 600 次／分
	const w = state.limiter.hit(`ack:${bot.botId}`, 600, 60_000)
	if (w !== null) return tooMany(w)

	if (typeof body.interactionId !== 'string') return fail(Code.B6_BAD_PARAM)
	let text: string | null = null
	if (body.text != null) {
		if (typeof body.text !== 'string') return fail(Code.B6_BAD_PARAM)
		text = body.text.trim()
		if (text.length > 100) return fail(Code.B6_BAD_PARAM) // [§9.5] trim 後 ≤ 100 UTF-16 code unit
	}

	// [§9.5] 確認：單一 compare-and-set（假後端單執行緒，同步區塊即原子）
	const it = state.interactions.get(body.interactionId)
	const now = state.clock.now()
	if (it && it.botId === bot.botId && it.state === 'pending' && now < it.deadlineAt) {
		it.state = 'acked'
		it.ackText = text
		bot.queue = bot.queue.filter((u) => u.updateId !== it.updateId)
		state.pushResult(it, 'acked', text) // [§9.6] commit 之後推
		return ok(null)
	}
	// [§9.5] 影響 0 列 → 重讀
	if (!it || it.botId !== bot.botId) return fail(Code.I8_NO_INTERACTION)
	if (it.state === 'acked') return ok(null) // 冪等，不重推
	state.expire(it) // pending 但已過期：順手完成逾期轉換
	return fail(Code.I9_EXPIRED)
}
