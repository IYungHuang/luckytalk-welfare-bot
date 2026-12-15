// 假後端 HTTP 伺服器：只實作投票 BOT 會用到的端點，資料放記憶體。

import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { Code } from '../contract/types'
import { systemClock, type Clock } from './clock'
import { invokeCommand, roomCommands, setCommands } from './commands'
import { ack, press } from './interactions'
import {
	deleteMessage,
	editMessage,
	getHistory,
	sendEphemeral,
	sendMessage,
	setReaction,
} from './messages'
import { downloadFile, uploadChunk, uploadChunks, uploadInit } from './files'
import { fail, State, type BotRec, type HttpResult } from './state'
import { handleTestRoute } from './testRoutes'
import { sendTyping } from './typing'
import { launch, setWebAppDomains } from './webapp'
import { getUpdates } from './updates'

const MAX_BODY = 64 * 1024 // [§4.3 第 1 列][§8.0] 64 KB
const MAX_CHUNK_BODY = 6 * 1024 * 1024 // [§4.4] 5MB 分片 + multipart overhead

export interface FakeBackend {
	state: State
	server: Server
	url: string
	close(): Promise<void>
}

class TooLarge extends Error {}

function readRawBody(req: IncomingMessage, maxBytes = MAX_BODY): Promise<Buffer> {
	return new Promise((resolve, reject) => {
		const chunks: Buffer[] = []
		let size = 0
		req.on('data', (c: Buffer) => {
			size += c.length
			if (size > maxBytes) {
				reject(new TooLarge())
				req.resume()
				return
			}
			chunks.push(c)
		})
		req.on('end', () => resolve(Buffer.concat(chunks)))
		req.on('error', reject)
	})
}

async function readBody(req: IncomingMessage): Promise<string> {
	return (await readRawBody(req, MAX_BODY)).toString('utf8')
}

/**
 * 開發橋接用：桌面 dev server（另一個 origin）直接從瀏覽器打假後端。
 * 只回映請求的 Origin，配合桌面 axios 的 withCredentials。
 */
function corsHeaders(req: IncomingMessage): Record<string, string> {
	const origin = req.headers.origin
	if (!origin) return {}
	return {
		'Access-Control-Allow-Origin': origin,
		'Access-Control-Allow-Credentials': 'true',
		'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
		'Access-Control-Allow-Headers':
			req.headers['access-control-request-headers'] ?? 'Content-Type, x-test-uid',
		'Access-Control-Max-Age': '600',
		Vary: 'Origin',
	}
}

function send(res: ServerResponse, r: HttpResult, cors: Record<string, string> = {}): void {
	if (res.writableEnded || res.destroyed) return
	if (r.rawBody !== undefined) {
		res.writeHead(r.status, { ...cors, ...(r.headers ?? {}) })
		res.end(r.rawBody)
		return
	}
	res.writeHead(r.status, { 'Content-Type': 'application/json', ...cors, ...(r.headers ?? {}) })
	res.end(r.body === undefined ? '' : JSON.stringify(r.body))
}

/** [§0.2] Authorization: Bot <apiToken> */
function authBot(state: State, req: IncomingMessage): BotRec | HttpResult {
	const m = /^Bot (\S+)$/.exec(req.headers.authorization ?? '')
	const bot = m ? state.botByToken(m[1]) : undefined
	if (!bot) return fail(Code.B1_UNAUTHORIZED, 401) // [§0.2] 401
	if (!bot.enabled) return fail(Code.B3_DISABLED, 403) // [§0.2] 兩者同時成立回 B3
	if (!bot.replyEnabled) return fail(Code.B4_REPLY_DISABLED, 403)
	return bot
}

const isResult = (v: unknown): v is HttpResult =>
	typeof v === 'object' && v !== null && 'status' in v

export function startFakeBackend(
	opts: { port?: number; clock?: Clock; idBase?: number } = {},
): Promise<FakeBackend> {
	const clock = opts.clock ?? systemClock()
	const state = new State(clock)
	if (opts.idBase !== undefined) {
		state.idBase = opts.idBase
		state.nextMessageId = opts.idBase
	}
	clock.onAdvance(() => state.sweepExpired())
	// [§9.5] 逾期排程：deadline 之後 5 秒內完成轉換
	const sweeper = setInterval(() => state.sweepExpired(), 250)
	sweeper.unref()

	const handle = async (
		req: IncomingMessage,
		res: ServerResponse,
	): Promise<HttpResult | undefined> => {
		const url = new URL(req.url ?? '/', 'http://x')
		const path = url.pathname
		const method = req.method ?? 'GET'

		if (method === 'OPTIONS') return { status: 204 }

		if (path.startsWith('/__test/')) {
			const raw = method === 'GET' ? '' : await readBody(req)
			return handleTestRoute(state, method, path, url.searchParams, raw)
		}

		if (path.startsWith('/api/bot/v1/')) {
			if (method === 'POST' && path === '/api/bot/v1/files/upload/chunk') {
				const rawBuf = await readRawBody(req, MAX_CHUNK_BODY)
				const bot = authBot(state, req)
				if (isResult(bot)) return bot
				const form = await new Response(new Uint8Array(rawBuf), {
					headers: { 'content-type': req.headers['content-type'] ?? '' },
				}).formData()
				return uploadChunk(state, bot, form)
			}
			const raw = method === 'GET' ? '' : await readBody(req)
			const bot = authBot(state, req)
			if (isResult(bot)) return bot
			if (method === 'GET' && path === '/api/bot/v1/updates') {
				return getUpdates(state, bot, url.searchParams, (fn) => res.on('close', fn))
			}
			if (method === 'GET' && path === '/api/bot/v1/files/upload/chunks') {
				return uploadChunks(state, bot, url.searchParams)
			}
			const fileMatch = /^\/api\/bot\/v1\/files\/(\d+)$/.exec(path)
			if (method === 'GET' && fileMatch) {
				return downloadFile(state, bot, Number(fileMatch[1]))
			}
			if (method === 'GET' && path === '/api/bot/v1/messages/history') {
				return getHistory(state, bot, url.searchParams)
			}
			let body: Record<string, unknown>
			try {
				const parsed = JSON.parse(raw)
				if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed))
					throw new Error()
				body = parsed
			} catch {
				return fail(Code.B6_BAD_PARAM)
			}
			if (method === 'POST' && path === '/api/bot/v1/messages/send')
				return sendMessage(state, bot, body)
			if (method === 'POST' && path === '/api/bot/v1/messages/edit')
				return editMessage(state, bot, body)
			if (method === 'POST' && path === '/api/bot/v1/messages/delete')
				return deleteMessage(state, bot, body)
			if (method === 'POST' && path === '/api/bot/v1/messages/reaction')
				return setReaction(state, bot, body)
			if (method === 'POST' && path === '/api/bot/v1/messages/ephemeral')
				return sendEphemeral(state, bot, body)
			if (method === 'POST' && path === '/api/bot/v1/typing') return sendTyping(state, bot, body)
			if (method === 'POST' && path === '/api/bot/v1/files/upload/init')
				return uploadInit(state, bot, body)
			if (method === 'POST' && path === '/api/bot/v1/interactions/ack') return ack(state, bot, body)
			if (method === 'POST' && path === '/api/bot/v1/commands/set')
				return setCommands(state, bot, body)
			return { status: 404 }
		}

		// 管理端點（使用者呼叫）：一律 HTTP 200。假後端以 x-test-uid header 代替登入
		if (
			method === 'POST' &&
			(path === '/api/bot/interaction/press' || path === '/api/bot/command/invoke')
		) {
			const form = new URLSearchParams(await readBody(req))
			const uid = String(req.headers['x-test-uid'] ?? '')
			return path.endsWith('/press') ? press(state, uid, form) : invokeCommand(state, uid, form)
		}
		if (
			method === 'POST' &&
			(path === '/api/bot/webapp/launch' || path === '/api/bot/set-web-app-domains')
		) {
			const form = new URLSearchParams(await readBody(req))
			const uid = String(req.headers['x-test-uid'] ?? '')
			return path.endsWith('/launch')
				? launch(state, uid, form)
				: setWebAppDomains(state, uid, form)
		}
		if (method === 'GET' && path === '/api/bot/room-commands') {
			return roomCommands(state, String(req.headers['x-test-uid'] ?? ''), url.searchParams)
		}
		return { status: 404 }
	}

	const server = createServer((req, res) => {
		const cors = corsHeaders(req)
		handle(req, res)
			.then((r) => r && send(res, r, cors))
			.catch((e) => {
				if (e instanceof TooLarge) return send(res, { status: 413 }, cors) // [§0.2] 413 可無 body
				send(res, { status: 500, body: { code: -1, message: String(e), data: null } }, cors)
			})
	})

	return new Promise((resolve) => {
		server.listen(opts.port ?? 0, '127.0.0.1', () => {
			const { port } = server.address() as AddressInfo
			resolve({
				state,
				server,
				url: `http://127.0.0.1:${port}`,
				close: () =>
					new Promise<void>((done) => {
						clearInterval(sweeper)
						for (const b of state.bots.values()) b.waiter?.finish({ status: 503 })
						server.closeAllConnections()
						server.close(() => done())
					}),
			})
		})
	})
}
