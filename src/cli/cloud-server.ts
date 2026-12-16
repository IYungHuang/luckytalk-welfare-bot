// Cloud Run 完整單體服務入口：BOT Webhook（/webhook）＋ H5 測試站／6 合 1 互動拼盤 ＋ Cloud Firestore 持久化

import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { pathToFileURL } from 'node:url'
import { ApiClient } from '../bot/apiClient.js'
import { EditQueue } from '../bot/editQueue.js'
import { COMMAND_NAME, Handlers } from '../bot/handlers.js'
import { Store } from '../bot/store.js'
import { VERIFY_COMMANDS } from '../bot/verifyHandlers.js'
import { verifyWebhookSignature } from '../bot/webhookServer.js'
import { FirestoreBackedStore } from '../cloud/firestoreStore.js'
import { FirestoreKvBackend, type KvBackend } from '../cloud/kvBackend.js'
import type { Update } from '../contract/types.js'
import {
	attachArcadeWebSocket,
	closeAllArcadeSse,
	flushArcadePersistence,
	initArcadePersistence,
} from './h5-arcade.js'
import { handleRequest as handleH5Request } from './h5-lab.js'
import { closeAllTttSse, flushTttPersistence, initTttPersistence } from './h5-ttt.js'

const SEEN_KEY = 'webhookLastUpdateId'

function readRawBody(req: IncomingMessage, maxBytes = 2 * 1024 * 1024): Promise<string> {
	return new Promise((resolve, reject) => {
		const chunks: Buffer[] = []
		let total = 0
		req.on('data', (c: Buffer) => {
			total += c.length
			if (total > maxBytes) {
				reject(new Error('PAYLOAD_TOO_LARGE'))
				req.destroy()
				return
			}
			chunks.push(c)
		})
		req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
		req.on('error', reject)
	})
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
	res.writeHead(status, {
		'Content-Type': 'application/json; charset=utf-8',
		'Cache-Control': 'no-store',
		'X-Content-Type-Options': 'nosniff',
	})
	res.end(JSON.stringify(body))
}

function isFirestoreEnabled(): boolean {
	const flag = (process.env.FIRESTORE_ENABLED ?? '').toLowerCase()
	if (flag === '0' || flag === 'false' || flag === 'no') return false
	if (flag === '1' || flag === 'true' || flag === 'yes') return true
	// 在 Cloud Run 環境預設啟用 Firestore，本機預設停用
	return Boolean(process.env.K_SERVICE)
}

export async function startCloudServer() {
	const log = (msg: string) => console.log(`[cloud-server] ${msg}`)
	const isProduction = process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE)
	const host = process.env.HOST ?? '0.0.0.0'
	const port = Number(process.env.PORT ?? 8080)
	const webhookPath = process.env.WEBHOOK_PATH ?? '/webhook'
	const botToken = process.env.BOT_TOKEN ?? ''
	if (isProduction && !botToken) {
		throw new Error('生產環境缺少必要環境變數 BOT_TOKEN，拒絕啟動')
	}
	const botApiBase = (process.env.BOT_API_BASE ?? process.env.BASE_URL ?? '').replace(/\/+$/, '')
	const webhookSecret = process.env.WEBHOOK_SECRET ?? ''
	const h5Url = (process.env.H5_URL ?? '').replace(/\/+$/, '') || undefined
	const reactionEmoji = process.env.REACTION_EMOJI || undefined

	let backend: KvBackend | null = null
	let store: Store
	const useFirestore = isFirestoreEnabled()

	if (useFirestore) {
		backend = new FirestoreKvBackend({
			projectId: process.env.FIRESTORE_PROJECT_ID || process.env.GOOGLE_CLOUD_PROJECT || undefined,
			databaseId: process.env.FIRESTORE_DATABASE_ID || undefined,
			prefix: process.env.FIRESTORE_PREFIX || 'lt_',
		})
		const fsStore = new FirestoreBackedStore(backend, log)
		await fsStore.hydrate()
		const [hubCount, tttCount] = await Promise.all([
			initArcadePersistence(backend),
			initTttPersistence(backend),
		])
		log(`Firestore 已載入 arcade_hubs=${hubCount} ttt_games=${tttCount}`)
		store = fsStore
	} else {
		const dbPath = process.env.DB_PATH ?? ':memory:'
		store = new Store(dbPath)
		log(`本機模式：使用 SQLite (${dbPath})，未啟用 Firestore`)
	}

	let edits: EditQueue | null = null
	let handlers: Handlers | null = null
	let commandsRegistered = false

	if (botApiBase && botToken) {
		const api = new ApiClient(botApiBase, botToken)
		edits = new EditQueue(api, log)
		handlers = new Handlers(api, store, edits, log, { h5Url, reactionEmoji })

		// 啟動時非阻塞註冊斜線指令，避免後端短暫不可達卡住 Cloud Run 啟動檢查
		api
			.setCommands([
				{ name: COMMAND_NAME, description: '發起投票', argsHint: '標題 | 選項1 | 選項2 [--multi]' },
				...VERIFY_COMMANDS,
			])
			.then((r) => {
				if (r.code === 1) {
					commandsRegistered = true
					log('已註冊 BOT 斜線指令')
				} else {
					log(`警告：commands/set 回傳 code=${r.code}`)
				}
			})
			.catch((err) => {
				log(`警告：啟動註冊斜線指令失敗（稍後重啟或手動註冊即可）：${String(err)}`)
			})
	} else {
		log('提醒：未設定 BOT_API_BASE 或 BOT_TOKEN，BOT Webhook 處於待命狀態（H5 正常運作）')
	}

	const webhookEnabled = Boolean(handlers && webhookSecret)
	const recentUpdateIds = new Set<number>()
	const MAX_RECENT_UPDATES = 2000

	const server = createServer((req, res) => {
		;(async () => {
			const u = new URL(req.url ?? '/', 'http://127.0.0.1')

			if (req.method === 'GET' && (u.pathname === '/healthz' || u.pathname === '/api/health')) {
				return sendJson(res, 200, {
					ok: true,
					store: useFirestore ? 'firestore' : 'sqlite',
					webhook: webhookEnabled,
					commandsRegistered,
				})
			}

			if (req.method === 'POST' && u.pathname === webhookPath) {
				if (!webhookEnabled || !handlers || !edits) {
					return sendJson(res, 503, { ok: false, error: 'WEBHOOK_NOT_CONFIGURED' })
				}
				const rawBody = await readRawBody(req)
				const ts = String(req.headers['x-lt-bot-timestamp'] ?? '')
				const sig = String(req.headers['x-lt-bot-signature'] ?? '')
				if (!verifyWebhookSignature(webhookSecret, ts, rawBody, sig)) {
					res.writeHead(401)
					res.end('invalid signature')
					return
				}
				let update: Update
				try {
					update = JSON.parse(rawBody) as Update
				} catch {
					res.writeHead(400)
					res.end('bad json')
					return
				}
				const seenRaw = store.getMeta(SEEN_KEY)
				const seen = seenRaw ? Number(seenRaw) : -1
				if (recentUpdateIds.has(update.updateId) || (seen >= 0 && update.updateId <= seen - 50)) {
					res.writeHead(200)
					res.end('duplicate')
					return
				}
				try {
					await handlers.handle(update)
				} catch (err) {
					log(`webhook handle error updateId=${update.updateId}: ${String(err)}`)
					sendJson(res, 500, { ok: false, error: 'HANDLER_ERROR' })
					return
				}
				recentUpdateIds.add(update.updateId)
				if (recentUpdateIds.size > MAX_RECENT_UPDATES) {
					const oldest = recentUpdateIds.values().next().value
					if (oldest !== undefined) recentUpdateIds.delete(oldest)
				}
				if (update.updateId > seen) {
					store.setMeta(SEEN_KEY, String(update.updateId))
				}
				// 回應 200 前等編輯佇列送完並 flush 至 Firestore，避免 Cloud Run 降頻或縮容導致資料遺失
				await edits.idle()
				if (store instanceof FirestoreBackedStore) {
					await store.flush()
				}
				res.writeHead(200)
				res.end('ok')
				return
			}

			await handleH5Request(req, res)
		})().catch((err) => {
			log(`request error: ${String(err)}`)
			if (!res.headersSent) sendJson(res, 500, { ok: false, error: 'INTERNAL_ERROR' })
		})
	})

	attachArcadeWebSocket(server, botToken)

	await new Promise<void>((resolve) => {
		server.listen(port, host, () => {
			log(
				`listening on http://${host}:${port} (store=${useFirestore ? 'firestore' : 'sqlite'}, webhook=${webhookEnabled ? webhookPath : 'disabled'})`,
			)
			resolve()
		})
	})

	const stop = async () => {
		// 先主動關閉所有 SSE 長連線與 keep-alive，避免 server.close() 阻塞至 Cloud Run SIGKILL
		closeAllArcadeSse()
		closeAllTttSse()
		const closed = new Promise<void>((resolve) => server.close(() => resolve()))
		server.closeAllConnections?.()
		await closed
		if (edits) await edits.idle()
		await Promise.allSettled([
			store instanceof FirestoreBackedStore ? store.flush() : Promise.resolve(),
			flushArcadePersistence(),
			flushTttPersistence(),
		])
		store.close()
		if (backend) await backend.close()
	}

	return { server, store, stop }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const running = await startCloudServer()
	const shutdown = () => {
		running
			.stop()
			.catch((e) => console.error('[cloud-server] shutdown error:', e))
			.finally(() => process.exit(0))
	}
	process.on('SIGINT', shutdown)
	process.on('SIGTERM', shutdown)
}
