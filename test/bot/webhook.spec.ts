import { createHmac } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Store } from '../../src/bot/store'
import {
	startWebhookServer,
	verifyWebhookSignature,
	type WebhookServerHandle,
} from '../../src/bot/webhookServer'
import type { Update } from '../../src/contract/types'

function sign(secret: string, ts: number, rawBody: string): string {
	return 'sha256=' + createHmac('sha256', secret).update(`${ts}.${rawBody}`, 'utf8').digest('hex')
}

describe('§18.4 Webhook 驗簽與接收伺服器', () => {
	let srv: WebhookServerHandle | undefined
	let tmpDir: string | undefined
	let store: Store | undefined

	afterEach(async () => {
		await srv?.close()
		store?.close()
		if (tmpDir) rmSync(tmpDir, { recursive: true, force: true })
	})

	it('verifyWebhookSignature 驗證正例、錯誤 secret、竄改內容與逾期時間戳', () => {
		const secret = 'sec-123'
		const now = 1700000000
		const body = '{"updateId":1}'
		const sig = sign(secret, now, body)

		expect(verifyWebhookSignature(secret, String(now), body, sig, now)).toBe(true)
		expect(verifyWebhookSignature('wrong', String(now), body, sig, now)).toBe(false)
		expect(verifyWebhookSignature(secret, String(now), '{"updateId":2}', sig, now)).toBe(false)
		expect(
			verifyWebhookSignature(secret, String(now - 301), body, sign(secret, now - 301, body), now),
		).toBe(false)
	})

	it('startWebhookServer 接收推送、拒絕 401 並以 updateId 去重', async () => {
		tmpDir = mkdtempSync(join(tmpdir(), 'lt-wh-'))
		store = new Store(join(tmpDir, 'wh.db'))
		const received: Update[] = []
		const secret = 'wh-secret'
		srv = await startWebhookServer({
			port: 0,
			path: '/webhook',
			secret,
			store,
			handle: async (u) => {
				received.push(u)
			},
		})

		const upd: Update = {
			updateId: 42,
			kind: 'command',
			interactionId: 'int-1',
			roomId: 100,
			threadRootId: null,
			presserUid: 'u1',
			command: 'ping',
			args: null,
			deadlineAt: Date.now() + 10000,
			memberCount: 3,
		}
		const raw = JSON.stringify(upd)
		const ts = Math.floor(Date.now() / 1000)

		// 錯誤簽章 → 401
		const bad = await fetch(srv.url, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				'x-lt-bot-timestamp': String(ts),
				'x-lt-bot-delivery-id': '42',
				'x-lt-bot-signature': 'sha256=deadbeef',
			},
			body: raw,
		})
		expect(bad.status).toBe(401)
		expect(received).toHaveLength(0)

		// 合法推送 → 200 且只處理一次
		const headers = {
			'Content-Type': 'application/json',
			'x-lt-bot-timestamp': String(ts),
			'x-lt-bot-delivery-id': '42',
			'x-lt-bot-signature': sign(secret, ts, raw),
		}
		const r1 = await fetch(srv.url, { method: 'POST', headers, body: raw })
		const r2 = await fetch(srv.url, { method: 'POST', headers, body: raw })
		expect(r1.status).toBe(200)
		expect(r2.status).toBe(200)
		expect(received).toHaveLength(1)
	})
})
