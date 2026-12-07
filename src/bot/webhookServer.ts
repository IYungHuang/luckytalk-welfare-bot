// [§18.4] Webhook 主動推送接收端：驗簽（HMAC-SHA256）＋去重＋分派

import { createHmac, timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { Update } from '../contract/types'
import type { Store } from './store'

export function verifyWebhookSignature(
	secret: string,
	timestamp: string,
	rawBody: string,
	signatureHeader: string,
	nowSec = Math.floor(Date.now() / 1000),
	maxSkewSec = 300,
): boolean {
	if (!timestamp || !signatureHeader) return false
	const ts = Number(timestamp)
	if (!Number.isFinite(ts) || Math.abs(nowSec - ts) > maxSkewSec) return false
	const want =
		'sha256=' + createHmac('sha256', secret).update(`${timestamp}.${rawBody}`, 'utf8').digest('hex')
	const a = Buffer.from(want, 'utf8')
	const b = Buffer.from(signatureHeader, 'utf8')
	if (a.length !== b.length) return false
	return timingSafeEqual(a, b)
}

function readRaw(req: IncomingMessage): Promise<string> {
	return new Promise((resolve, reject) => {
		const chunks: Buffer[] = []
		req.on('data', (c: Buffer) => chunks.push(c))
		req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
		req.on('error', reject)
	})
}

export interface WebhookServerHandle {
	url: string
	server: Server
	close(): Promise<void>
}

export function startWebhookServer(opts: {
	port: number
	path: string
	secret: string
	store: Store
	handle: (u: Update) => Promise<void>
	log?: (msg: string) => void
}): Promise<WebhookServerHandle> {
	const log = opts.log ?? (() => {})
	const SEEN_KEY = 'webhookLastUpdateId'

	const server = createServer(async (req, res) => {
		const url = new URL(req.url ?? '/', 'http://x')
		if (req.method !== 'POST' || url.pathname !== opts.path) {
			res.writeHead(404)
			res.end()
			return
		}
		const rawBody = await readRaw(req)
		const ts = String(req.headers['x-lt-bot-timestamp'] ?? '')
		const sig = String(req.headers['x-lt-bot-signature'] ?? '')
		if (!verifyWebhookSignature(opts.secret, ts, rawBody, sig)) {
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
		const seenRaw = opts.store.getMeta(SEEN_KEY)
		const seen = seenRaw ? Number(seenRaw) : -1
		if (update.updateId <= seen) {
			res.writeHead(200)
			res.end('duplicate')
			return
		}
		try {
			await opts.handle(update)
		} catch (e) {
			log(`webhook handle error updateId=${update.updateId}: ${String(e)}`)
		}
		opts.store.setMeta(SEEN_KEY, String(update.updateId))
		res.writeHead(200)
		res.end('ok')
	})

	return new Promise((resolve) => {
		server.listen(opts.port, '127.0.0.1', () => {
			const { port } = server.address() as AddressInfo
			resolve({
				url: `http://127.0.0.1:${port}${opts.path}`,
				server,
				close: () =>
					new Promise<void>((done) => {
						server.closeAllConnections()
						server.close(() => done())
					}),
			})
		})
	})
}
