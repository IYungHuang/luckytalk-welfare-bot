// [§4.3] 發訊、[§10] 編輯

import { randomUUID } from 'node:crypto'
import {
	Code,
	type BotComponent,
	type Button,
	type MessageEntity,
	type SendResult,
} from '../contract/types'
import { parseMarkdown } from './markdown'
import {
	fail,
	ok,
	tooMany,
	type BotRec,
	type HttpResult,
	type State,
	type UploadRec,
} from './state'
import {
	hasBadChars,
	idsDisjoint,
	labelsInContent,
	validateButtons,
	validateComponents,
	validateGenericCard,
} from './validate'

const CLIENT_MSG_ID_RE = /^[A-Za-z0-9_-]{1,64}$/
const MAX_CONTENT = 3000 // [§0.3] content 上限 3000 UTF-16 code units
const MAX_ENTITIES = 200 // [§15.2]
const EDIT_WINDOW_MS = 48 * 3600_000 // [§10.2 第 7 列]

const isStr = (v: unknown): v is string => typeof v === 'string'
const isId = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k)

function consumeUpload(
	state: State,
	bot: BotRec,
	uploadId: unknown,
	requireImage: boolean,
): { buf: Buffer; rec: UploadRec } | number {
	if (!isStr(uploadId)) return Code.B11_BAD_UPLOAD
	const rec = state.uploads.get(uploadId)
	if (!rec || rec.botId !== bot.botId || rec.used) return Code.B11_BAD_UPLOAD
	if (rec.chunks.size !== rec.totalChunks) return Code.B11_BAD_UPLOAD
	const parts: Buffer[] = []
	for (let i = 0; i < rec.totalChunks; i++) {
		const p = rec.chunks.get(i)
		if (!p) return Code.B11_BAD_UPLOAD
		parts.push(p)
	}
	const buf = Buffer.concat(parts)
	if (buf.length !== rec.fileSize) return Code.B11_BAD_UPLOAD
	if (requireImage && !rec.mimeType.startsWith('image/')) return Code.B11_BAD_UPLOAD
	return { buf, rec }
}

/** [§15.2] 解析 parseMode 後的 content／entities；回錯誤碼或結果 */
function render(
	content: string,
	parseMode: unknown,
	emptyCode: number,
): { content: string; entities: MessageEntity[] | null } | number {
	if (parseMode === 'markdown') {
		const r = parseMarkdown(content)
		if (r.entities && r.entities.length > MAX_ENTITIES) return Code.B12_TOO_MANY_ENTITIES // [§15.2] 區段 > 200
		if (r.content.trim() === '') return emptyCode // [§15.2] 解析後為空
		return r
	}
	return { content, entities: null }
}

export function sendMessage(state: State, bot: BotRec, body: Record<string, unknown>): HttpResult {
	// [§4.3 並發前置] 先驗 clientMsgId 格式
	if (!isStr(body.clientMsgId) || !CLIENT_MSG_ID_RE.test(body.clientMsgId)) {
		return fail(Code.B6_BAD_PARAM)
	}
	// [§4.3 第 3 列] 去重命中：回第一次的回應，計入「其餘 BOT 端點」限流，不比對 body
	const dedupKey = `${bot.botId}:${body.clientMsgId}`
	const first = state.sendDedup.get(dedupKey)
	if (first) {
		const w = state.limiter.hit(`other:${bot.botId}`, 120, 60_000)
		if (w !== null) return tooMany(w)
		return ok(first)
	}

	// [§4.3 第 4 列][§4.1] 發訊限流：每房 30／分、合計 120／分
	const roomKey = isId(body.roomId) ? body.roomId : 0
	const w1 = state.limiter.hit(`send-room:${bot.botId}:${roomKey}`, 30, 60_000)
	if (w1 !== null) return tooMany(w1)
	const w2 = state.limiter.hit(`send:${bot.botId}`, 120, 60_000)
	if (w2 !== null) return tooMany(w2)

	// [§4.3 第 5 列] 欄位格式
	if (!isId(body.roomId)) return fail(Code.B6_BAD_PARAM)
	if (has(body, 'content') && body.content !== null && !isStr(body.content))
		return fail(Code.B6_BAD_PARAM)
	const content = isStr(body.content) ? body.content : undefined
	if (!body.uploadId && (content === undefined || content.trim() === ''))
		return fail(Code.B6_BAD_PARAM)
	if (content !== undefined && (content.length > MAX_CONTENT || hasBadChars(content))) {
		return fail(Code.B6_BAD_PARAM)
	}
	if (body.threadRootId != null && body.threadRootMessageId != null) return fail(Code.B6_BAD_PARAM)
	if (body.parseMode != null && body.parseMode !== 'markdown') return fail(Code.B6_BAD_PARAM)
	if (body.parseMode != null && body.uploadId != null) return fail(Code.B6_BAD_PARAM) // [§15.4]
	if (body.mentions != null) {
		const m = body.mentions
		if (!Array.isArray(m) || m.length > 20 || !m.every(isStr) || new Set(m).size !== m.length) {
			return fail(Code.B6_BAD_PARAM)
		}
	}
	if (body.replyMessageId != null && !isId(body.replyMessageId)) return fail(Code.B6_BAD_PARAM)
	if (body.threadRootId != null && !isStr(body.threadRootId)) return fail(Code.B6_BAD_PARAM)
	if (body.threadRootMessageId != null && !isId(body.threadRootMessageId))
		return fail(Code.B6_BAD_PARAM)

	// [§4.3 第 6 列] 房存在且綁定生效；兩者共用 B7
	const room = state.rooms.get(body.roomId)
	if (!room || !room.bots.has(bot.botId)) return fail(Code.B7_NO_ROOM)

	// [§4.3 第 7 列] replyMessageId 存在於同房且未撤回
	if (body.replyMessageId != null) {
		const r = state.messages.get(body.replyMessageId as number)
		if (!r || r.roomId !== room.roomId || r.withdrawn) return fail(Code.B8_BAD_REF)
	}
	// [§4.3 第 8 列] 討論串
	let threadRootId: string | null = null
	if (isStr(body.threadRootId)) {
		if (!room.threads.has(body.threadRootId)) return fail(Code.B8_BAD_REF)
		threadRootId = body.threadRootId
	}
	if (body.threadRootMessageId != null) {
		const r = state.messages.get(body.threadRootMessageId as number)
		if (!r || r.roomId !== room.roomId || r.withdrawn) return fail(Code.B8_BAD_REF)
		threadRootId = r.threadRootId ?? `t-${r.messageId}` // [假後端] 討論串識別碼格式自訂
		room.threads.add(threadRootId)
	}
	// [§4.3 第 9 列] mentions 須為該房有效成員
	const mentions = (body.mentions as string[] | undefined) ?? []
	if (!mentions.every((uid) => state.isMember(room, uid))) return fail(Code.B9_BAD_MENTION)
	// [§4.3 第 10 列] botCard
	if (body.botCard != null) {
		const cardErr = validateGenericCard(body.botCard, false)
		if (cardErr !== null) return fail(cardErr)
	}
	// [§4.3 第 10a 列] parseMode
	const rendered = render(content ?? '', body.parseMode, Code.B6_BAD_PARAM)
	if (typeof rendered === 'number') return fail(rendered)

	// [§8.5][§16.2] buttons／components
	const buttons = body.buttons != null ? (body.buttons as Button[][]) : null
	const components = body.components != null ? (body.components as BotComponent[]) : null
	if (buttons || components) {
		if (body.uploadId != null) return fail(Code.I1_BAD_BUTTONS) // [§8.3] 與 uploadId 同時給 → I1
		if (buttons && validateButtons(buttons, bot.webAppDomains) !== null)
			return fail(Code.I1_BAD_BUTTONS)
		if (components && validateComponents(components) !== null) return fail(Code.I1_BAD_BUTTONS)
		if (!idsDisjoint(buttons, components)) return fail(Code.I1_BAD_BUTTONS)
		if (!labelsInContent(rendered.content, buttons, components)) {
			return fail(Code.I14_LABEL_NOT_IN_CONTENT) // [§8.4] 比對解析後的 content
		}
	}
	// [§4.3 第 11 列] uploadId 與 GenericBotCard image.uploadId
	let msgUpload: { buf: Buffer; rec: UploadRec } | null = null
	if (body.uploadId != null) {
		const u = consumeUpload(state, bot, body.uploadId, false)
		if (typeof u === 'number') return fail(u)
		msgUpload = u
	}
	let storedCard = (body.botCard as Record<string, unknown> | undefined) ?? null
	let cardImageRec: UploadRec | null = null
	if (storedCard && storedCard.kind === 'generic' && storedCard.image != null) {
		const img = storedCard.image as Record<string, unknown>
		if (img.uploadId != null) {
			const u = consumeUpload(state, bot, img.uploadId, true)
			if (typeof u === 'number') return fail(u)
			cardImageRec = u.rec
			storedCard = {
				...storedCard,
				image: {
					filePath: `/fake-uploads/${u.rec.uploadId}/${u.rec.fileName}`,
					...(img.alt != null ? { alt: img.alt } : {}),
				},
			}
		}
	}

	// [§4.3 寫入] W1 去重列、W2 upload 標記已使用、W3 訊息本體
	if (msgUpload) msgUpload.rec.used = true
	if (cardImageRec) cardImageRec.used = true
	const messageId = state.nextMessageId++
	const sendTime = state.clock.now()
	const msgType = msgUpload ? (msgUpload.rec.mimeType.startsWith('image/') ? 1 : 2) : 0
	state.messages.set(messageId, {
		roomId: room.roomId,
		messageId,
		threadRootId,
		replyMessageId: (body.replyMessageId as number | undefined) ?? null,
		sendUid: bot.uid,
		botId: bot.botId,
		viaApi: true,
		type: msgType,
		content: msgUpload ? rendered.content || null : rendered.content,
		entities: rendered.entities,
		botCard: storedCard ? structuredClone(storedCard) : null,
		buttons,
		components,
		tagUidList: mentions.map((uid) => ({ key: `@${uid}`, uid })), // [假後端] 無 account，以 uid 代替
		sendTime,
		editTime: null,
		withdrawn: false,
		blobUrl: msgUpload ? `/api/bot/v1/files/${messageId}` : null,
		fileName: msgUpload ? msgUpload.rec.fileName : null,
		fileSize: msgUpload ? msgUpload.rec.fileSize : null,
		mimeType: msgUpload ? msgUpload.rec.mimeType : null,
		fileData: msgUpload ? msgUpload.buf : null,
	})
	if (msgUpload) state.deliveries.add(`${bot.botId}:${messageId}`)
	const result: SendResult = { roomId: room.roomId, messageId, sendTime, threadRootId }
	state.sendDedup.set(dedupKey, result)
	return ok(result)
}

export function editMessage(state: State, bot: BotRec, body: Record<string, unknown>): HttpResult {
	// [§10.2 第 3 列] 「其餘 BOT 端點」限流
	const w = state.limiter.hit(`other:${bot.botId}`, 120, 60_000)
	if (w !== null) return tooMany(w)

	if (!isId(body.roomId) || !isId(body.messageId)) return fail(Code.B6_BAD_PARAM)
	// [§10.2 第 4 列]
	const room = state.rooms.get(body.roomId)
	if (!room || !room.bots.has(bot.botId)) return fail(Code.B7_NO_ROOM)
	// [§10.2 第 5 列] 存在、在該房、未撤回、sendUid 是呼叫的 BOT 本身
	const msg = state.messages.get(body.messageId)
	if (!msg || msg.roomId !== room.roomId || msg.withdrawn || msg.sendUid !== bot.uid) {
		return fail(Code.I11_BAD_EDIT_TARGET)
	}
	// [§10.2 第 5a 列] 每支 BOT 對每則訊息每秒至多 1 次
	const w5a = state.limiter.hit(`edit:${bot.botId}:${msg.messageId}`, 1, 1000)
	if (w5a !== null) return tooMany(w5a)
	// [§10.2 第 6 列] type 0 且經 §4.3 發出
	if (msg.type !== 0 || !msg.viaApi) return fail(Code.I12_NOT_EDITABLE)
	// [§10.2 第 7 列] 48 小時
	if (state.clock.now() - msg.sendTime > EDIT_WINDOW_MS) return fail(Code.I13_EDIT_TOO_LATE)

	// [§10.1] 缺席＝不變、null＝移除——以「鍵在不在」判斷，不可用 undefined/null 合併
	const hasContent = body.content !== undefined && body.content !== null // content：缺席或 null＝不變
	const hasCard = has(body, 'botCard')
	const hasButtons = has(body, 'buttons')
	const hasComponents = has(body, 'components')

	// [§10.2 第 8 列] 沒有任何可變更欄位，或 content trim 後為空 → I10
	if (!hasContent && !hasCard && !hasButtons && !hasComponents)
		return fail(Code.I10_NOTHING_TO_EDIT)
	if (hasContent && (!isStr(body.content) || body.content.trim() === '')) {
		return fail(isStr(body.content) ? Code.I10_NOTHING_TO_EDIT : Code.B6_BAD_PARAM)
	}

	// [§10.2 第 9 列] 欄位格式
	if (body.parseMode != null) {
		if (body.parseMode !== 'markdown' || !hasContent) return fail(Code.B6_BAD_PARAM) // [§15.5] 只能與 content 一起給
	}
	if (
		hasContent &&
		((body.content as string).length > MAX_CONTENT || hasBadChars(body.content as string))
	) {
		return fail(Code.B6_BAD_PARAM)
	}
	if (hasCard && body.botCard !== null) {
		const cardErr = validateGenericCard(body.botCard, true)
		if (cardErr !== null) return fail(cardErr)
		const c = body.botCard as Record<string, unknown>
		if (c.kind === 'generic' && c.image != null) {
			const img = c.image as Record<string, unknown>
			if (img.filePath != null) {
				const curImg = (msg.botCard as Record<string, unknown> | null)?.image as
					Record<string, unknown> | undefined
				if (!curImg || curImg.filePath !== img.filePath) return fail(Code.B10_BAD_CARD)
			}
		}
	}
	if (
		hasButtons &&
		body.buttons !== null &&
		validateButtons(body.buttons, bot.webAppDomains) !== null
	) {
		return fail(Code.I1_BAD_BUTTONS)
	}
	if (hasComponents && body.components !== null && validateComponents(body.components) !== null) {
		return fail(Code.I1_BAD_BUTTONS)
	}

	// [§10.2 第 9a 列]
	let next: { content: string; entities: MessageEntity[] | null } = {
		content: msg.content ?? '',
		entities: msg.entities,
	}
	if (hasContent) {
		const r = render(body.content as string, body.parseMode, Code.I10_NOTHING_TO_EDIT)
		if (typeof r === 'number') return fail(r)
		next = r // [§15.5] 有 content 沒 parseMode ＝ 純文字、entities 清為 null
	}
	const nextButtons = hasButtons ? (body.buttons as Button[][] | null) : msg.buttons
	const nextComponents = hasComponents ? (body.components as BotComponent[] | null) : msg.components
	const nextCard = hasCard ? (body.botCard as object | null) : msg.botCard

	// [§10.2 第 10 列] 套用後的結果仍須滿足 §8.4（即使本次只改 content）
	if (!idsDisjoint(nextButtons, nextComponents)) return fail(Code.I1_BAD_BUTTONS)
	if (!labelsInContent(next.content, nextButtons, nextComponents)) {
		return fail(Code.I14_LABEL_NOT_IN_CONTENT)
	}

	// [§10.3] edit_time 嚴格遞增 + [§19.4] 編輯歷史
	const editTime = Math.max(state.clock.now(), (msg.editTime ?? 0) + 1)
	if (hasContent && next.content !== msg.content) {
		const hist = state.editHistory.get(msg.messageId) ?? []
		const version = hist.length === 0 ? 1 : hist[hist.length - 1].version + 1
		hist.push({
			version,
			content: msg.content ?? '',
			entities: msg.entities,
			editTime: version === 1 ? msg.sendTime : (msg.editTime ?? msg.sendTime),
		})
		if (hist.length > 20) hist.shift()
		state.editHistory.set(msg.messageId, hist)
	}
	msg.content = next.content
	msg.entities = next.entities
	msg.buttons = nextButtons
	msg.components = nextComponents
	msg.botCard = nextCard
	msg.editTime = editTime
	state.editLog.push({ messageId: msg.messageId, request: structuredClone(body), editTime })
	return ok({ roomId: msg.roomId, messageId: msg.messageId, editTime })
}

/** [§18.1] BOT 刪除自己的訊息 */
export function deleteMessage(
	state: State,
	bot: BotRec,
	body: Record<string, unknown>,
): HttpResult {
	const w = state.limiter.hit(`other:${bot.botId}`, 120, 60_000)
	if (w !== null) return tooMany(w)

	if (!isId(body.roomId) || !isId(body.messageId)) return fail(Code.B6_BAD_PARAM)
	const room = state.rooms.get(body.roomId)
	if (!room || (!room.isDm && !room.bots.has(bot.botId))) return fail(Code.B7_NO_ROOM)

	const msg = state.messages.get(body.messageId)
	if (!msg || msg.roomId !== room.roomId || msg.sendUid !== bot.uid) {
		return fail(Code.I11_BAD_EDIT_TARGET)
	}
	if (msg.withdrawn) {
		return ok({
			roomId: msg.roomId,
			messageId: msg.messageId,
			deletedAt: msg.deletedAt ?? state.clock.now(),
		})
	}
	if (!msg.viaApi) return fail(Code.I12_NOT_EDITABLE)
	if (state.clock.now() - msg.sendTime > EDIT_WINDOW_MS) return fail(Code.I13_EDIT_TOO_LATE)

	const deletedAt = state.clock.now()
	msg.withdrawn = true
	msg.deletedAt = deletedAt
	msg.content = null
	msg.entities = null
	msg.botCard = null
	msg.buttons = null
	msg.components = null
	msg.fileData = null
	state.editHistory.delete(msg.messageId)
	return ok({ roomId: msg.roomId, messageId: msg.messageId, deletedAt })
}

/** [§18.2] BOT 讀取歷史訊息 */
export function getHistory(state: State, bot: BotRec, query: URLSearchParams): HttpResult {
	const w = state.limiter.hit(`history:${bot.botId}`, 60, 60_000)
	if (w !== null) return tooMany(w)

	const roomId = Number(query.get('roomId'))
	if (!isId(roomId)) return fail(Code.B6_BAD_PARAM)
	const room = state.rooms.get(roomId)
	if (!room || (!room.isDm && !room.bots.has(bot.botId))) return fail(Code.B7_NO_ROOM)
	const scope = room.readScopes.get(bot.botId) ?? 'all'
	if (!room.isDm && scope !== 'all') return fail(Code.B13_NO_HISTORY_SCOPE)

	const threadRootId = query.get('threadRootId')
	const beforeRaw = query.get('beforeMessageId')
	const before = beforeRaw !== null ? Number(beforeRaw) : undefined
	const limitRaw = query.get('limit')
	const parsedLimit = limitRaw !== null ? Number(limitRaw) : 20
	const limit = Math.min(
		50,
		Math.max(1, Number.isFinite(parsedLimit) ? Math.trunc(parsedLimit) : 20),
	)

	const list = [...state.messages.values()]
		.filter((m) => m.roomId === roomId)
		.filter((m) => (threadRootId ? m.threadRootId === threadRootId : m.threadRootId === null))
		.filter((m) => (before !== undefined && Number.isFinite(before) ? m.messageId < before : true))
		.sort((a, b) => b.messageId - a.messageId)
		.slice(0, limit)
		.map((m) => state.toBotMessage(m))
	return ok(list)
}

/** [§18.3] BOT 加／移除表情回應 */
export function setReaction(state: State, bot: BotRec, body: Record<string, unknown>): HttpResult {
	const w = state.limiter.hit(`reaction:${bot.botId}`, 60, 60_000)
	if (w !== null) return tooMany(w)

	if (!isId(body.roomId) || !isId(body.messageId)) return fail(Code.B6_BAD_PARAM)
	if (body.action !== 'add' && body.action !== 'remove') return fail(Code.B6_BAD_PARAM)
	if (!isStr(body.emoji) || body.emoji.trim() === '') return fail(Code.B6_BAD_PARAM)

	const room = state.rooms.get(body.roomId)
	if (!room || (!room.isDm && !room.bots.has(bot.botId))) return fail(Code.B7_NO_ROOM)
	const msg = state.messages.get(body.messageId)
	if (!msg || msg.roomId !== room.roomId || msg.withdrawn) return fail(Code.B8_BAD_REF)

	const emoji = body.emoji
	const idx = state.reactions.findIndex(
		(r) =>
			r.roomId === room.roomId &&
			r.messageId === msg.messageId &&
			r.uid === bot.uid &&
			r.emoji === emoji,
	)
	if (body.action === 'add' && idx === -1) {
		state.reactions.push({ roomId: room.roomId, messageId: msg.messageId, uid: bot.uid, emoji })
	} else if (body.action === 'remove' && idx !== -1) {
		state.reactions.splice(idx, 1)
	}
	return ok({ roomId: room.roomId, messageId: msg.messageId, emoji, action: body.action })
}

/** [§19.2] 只給單一使用者看的 Ephemeral 訊息 */
export function sendEphemeral(
	state: State,
	bot: BotRec,
	body: Record<string, unknown>,
): HttpResult {
	if (!isId(body.roomId)) return fail(Code.B6_BAD_PARAM)
	const roomKey = body.roomId
	const w1 = state.limiter.hit(`send-room:${bot.botId}:${roomKey}`, 30, 60_000)
	if (w1 !== null) return tooMany(w1)
	const w2 = state.limiter.hit(`send:${bot.botId}`, 120, 60_000)
	if (w2 !== null) return tooMany(w2)

	if (!isStr(body.targetUid) || !body.targetUid.trim()) return fail(Code.B6_BAD_PARAM)
	if (
		!isStr(body.content) ||
		body.content.trim() === '' ||
		body.content.length > MAX_CONTENT ||
		hasBadChars(body.content)
	) {
		return fail(Code.B6_BAD_PARAM)
	}
	if (body.parseMode != null && body.parseMode !== 'markdown') return fail(Code.B6_BAD_PARAM)
	if (body.threadRootId != null && !isStr(body.threadRootId)) return fail(Code.B6_BAD_PARAM)
	if (has(body, 'components') && body.components != null) return fail(Code.I1_BAD_BUTTONS)

	const room = state.rooms.get(body.roomId)
	if (!room || (!room.isDm && !room.bots.has(bot.botId))) return fail(Code.B7_NO_ROOM)
	if (!state.isMember(room, body.targetUid)) return fail(Code.B9_BAD_MENTION)
	if (isStr(body.threadRootId) && !room.threads.has(body.threadRootId)) return fail(Code.B8_BAD_REF)

	const rendered = render(body.content, body.parseMode, Code.B6_BAD_PARAM)
	if (typeof rendered === 'number') return fail(rendered)

	const buttons = body.buttons != null ? (body.buttons as Button[][]) : null
	if (buttons) {
		if (validateButtons(buttons, bot.webAppDomains) !== null) return fail(Code.I1_BAD_BUTTONS)
		// [§19.2] 僅限 url 型外連按鈕（禁止互動按鈕、webApp）
		for (const b of buttons.flat()) {
			if (!b.url || b.webApp) return fail(Code.I1_BAD_BUTTONS)
		}
		if (!labelsInContent(rendered.content, buttons, null))
			return fail(Code.I14_LABEL_NOT_IN_CONTENT)
	}

	const ephemeralId = randomUUID()
	const sendTime = state.clock.now()
	state.ephemerals.push({
		ephemeralId,
		roomId: room.roomId,
		targetUid: body.targetUid,
		threadRootId: (body.threadRootId as string | undefined) ?? null,
		botUid: bot.uid,
		content: rendered.content,
		entities: rendered.entities,
		buttons,
		sendTime,
	})
	return ok({ ephemeralId, sendTime })
}
