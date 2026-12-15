// /__test/*：假後端專用的設定與觀察端點，不是契約的一部分。
//   POST /__test/bots            { botId, uid, token, name?, enabled?, replyEnabled?, owner?, webAppDomains? }
//   POST /__test/rooms           { roomId, members: string[], bots: number[], threads?: string[] }
//   POST /__test/users           { uid, nickName?, avatar? }（§17.3 initData.user 的來源）
//   POST /__test/rooms/nick      { roomId, uid, groupNickName }（§17.3 群組暱稱）
//   POST /__test/rooms/owner     { roomId, uid }（§17.3 role：設為群主）
//   POST /__test/rooms/leave     { roomId, uid }（成員退出）
//   GET  /__test/rooms/:id/messages
//   GET  /__test/messages/:id    → { message, edits }
//   GET  /__test/results?uid=    → 推給該 uid 的 BotInteractionResult（§9.6）
//   POST /__test/clock/advance   { ms }（只有手動時鐘有效）
// 模擬使用者打指令、送出選擇，走契約的真實路徑：
//   POST /api/bot/command/invoke、POST /api/bot/interaction/press，header x-test-uid 指定使用者。

import type { HttpResult, State } from './state'
import { ok } from './state'

const bad = (msg: string): HttpResult => ({
	status: 400,
	body: { code: -1, message: msg, data: null },
})

export function handleTestRoute(
	state: State,
	method: string,
	path: string,
	query: URLSearchParams,
	raw: string,
): HttpResult {
	let body: Record<string, any> = {}
	if (raw) {
		try {
			body = JSON.parse(raw)
		} catch {
			return bad('bad json')
		}
	}

	if (method === 'POST' && path === '/__test/bots') {
		state.bots.set(body.botId, {
			botId: body.botId,
			uid: body.uid,
			name: body.name ?? `bot${body.botId}`,
			token: body.token,
			enabled: body.enabled ?? true,
			replyEnabled: body.replyEnabled ?? true,
			owner: body.owner ?? null,
			webAppDomains: (body.webAppDomains ?? []).map((d: string) => d.toLowerCase()),
			commands: [],
			nextUpdateId: state.idBase,
			W: 0,
			R: 0,
			queue: [],
			waiter: null,
		})
		return ok(null)
	}

	if (method === 'POST' && path === '/__test/rooms') {
		const readScopes = new Map<number, 'mentions' | 'all'>()
		const bots: number[] = body.bots ?? []
		for (const botId of bots) {
			readScopes.set(botId, body.readScopes?.[String(botId)] ?? 'all')
		}
		state.rooms.set(body.roomId, {
			roomId: body.roomId,
			members: new Set(body.members ?? []),
			bots: new Set(bots),
			threads: new Set(body.threads ?? []),
			nicks: new Map(),
			readScopes,
			isDm: Boolean(body.isDm),
		})
		return ok(null)
	}

	if (method === 'POST' && path === '/__test/rooms/read-scope') {
		const room = state.rooms.get(body.roomId)
		if (!room) return { status: 404 }
		room.readScopes.set(body.botId, body.readScope)
		return ok(null)
	}

	if (method === 'POST' && path === '/__test/rooms/message') {
		const room = state.rooms.get(body.roomId)
		if (!room) return { status: 404 }
		const messageId = state.nextMessageId++
		const sendTime = state.clock.now()
		const fileData = body.fileBase64 ? Buffer.from(body.fileBase64, 'base64') : null
		const msg = {
			roomId: room.roomId,
			messageId,
			threadRootId: body.threadRootId ?? null,
			replyMessageId: body.replyMessageId ?? null,
			sendUid: body.sendUid ?? 'u1',
			botId: null,
			viaApi: false,
			type: fileData ? (String(body.mimeType ?? '').startsWith('image/') ? 1 : 2) : 0,
			content: body.content ?? null,
			entities: null,
			botCard: null,
			buttons: null,
			components: null,
			tagUidList: body.tagUidList ?? [],
			sendTime,
			editTime: null,
			withdrawn: false,
			blobUrl: fileData ? `/api/bot/v1/files/${messageId}` : null,
			fileName: fileData ? (body.fileName ?? 'file.bin') : null,
			fileSize: fileData ? fileData.length : null,
			mimeType: fileData ? (body.mimeType ?? 'application/octet-stream') : null,
			fileData,
		}
		state.messages.set(messageId, msg)
		if (body.botId !== undefined) {
			const bot = state.bots.get(body.botId)
			if (bot) {
				state.deliveries.add(`${bot.botId}:${messageId}`)
				state.enqueue(bot, (updateId) => ({
					updateId,
					kind: 'message',
					message: state.toBotMessage(msg),
					trigger: body.trigger ?? 'mention',
					botStreak: body.botStreak ?? 0,
				}))
			}
		}
		return ok({ messageId, sendTime })
	}

	if (method === 'POST' && path === '/__test/users') {
		state.users.set(body.uid, { nickName: body.nickName ?? '', avatar: body.avatar ?? '' })
		return ok(null)
	}

	if (method === 'POST' && (path === '/__test/rooms/owner' || path === '/__test/rooms/leave')) {
		const room = state.rooms.get(body.roomId)
		if (!room) return { status: 404 }
		if (path.endsWith('/owner')) room.owner = body.uid
		else room.members.delete(body.uid)
		return ok(null)
	}

	if (method === 'POST' && path === '/__test/rooms/nick') {
		const room = state.rooms.get(body.roomId)
		if (!room) return { status: 404 }
		room.nicks.set(body.uid, body.groupNickName ?? '')
		return ok(null)
	}

	let m = /^\/__test\/rooms\/(\d+)\/messages$/.exec(path)
	if (method === 'GET' && m) {
		const roomId = Number(m[1])
		const list = [...state.messages.values()].filter((x) => x.roomId === roomId)
		return ok(list.map((x) => state.toBotMessage(x)))
	}

	m = /^\/__test\/messages\/(\d+)$/.exec(path)
	if (method === 'GET' && m) {
		const msg = state.messages.get(Number(m[1]))
		if (!msg) return { status: 404 }
		const edits = state.editLog.filter((e) => e.messageId === msg.messageId)
		return ok({ message: state.toBotMessage(msg), edits })
	}

	if (method === 'GET' && path === '/__test/results') {
		const uid = query.get('uid')
		return ok(state.results.filter((r) => uid === null || r.uid === uid))
	}

	if (method === 'GET' && path === '/__test/ephemerals') {
		const uid = query.get('uid')
		return ok(state.ephemerals.filter((e) => uid === null || e.targetUid === uid))
	}

	if (method === 'GET' && path === '/__test/typings') {
		return ok(state.typings)
	}

	if (method === 'GET' && path === '/__test/reactions') {
		return ok(state.reactions)
	}

	if (method === 'POST' && path === '/__test/clock/advance') {
		const clock = state.clock as { advance?: (ms: number) => void }
		if (!clock.advance) return bad('not a manual clock')
		clock.advance(Number(body.ms))
		return ok(null)
	}

	return { status: 404 }
}
