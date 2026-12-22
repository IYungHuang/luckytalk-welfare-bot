import { createHmac } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { closeAllArcadeSse, handleArcadeRequest } from '../../src/cli/h5-arcade.js'

const TOKEN = 'test-tug-wiring-token'
const ROOM_ID = '9911'

function signInitData(fields: Record<string, string>): string {
	const rest: Record<string, string> = {
		...fields,
		authDate: String(Math.floor(Date.now() / 1000)),
	}
	const dcs = Object.keys(rest)
		.sort()
		.map((k) => `${k}=${rest[k]}`)
		.join('\n')
	const secret = createHmac('sha256', 'LTWebAppData').update(TOKEN, 'utf8').digest()
	const hash = createHmac('sha256', secret).update(dcs, 'utf8').digest('hex')
	return (
		Object.entries(rest)
			.map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
			.join('&') + `&hash=${hash}`
	)
}

function readBody(req: IncomingMessage): Promise<Buffer> {
	return new Promise((resolve, reject) => {
		const chunks: Buffer[] = []
		req.on('data', (c: Buffer) => chunks.push(c))
		req.on('end', () => resolve(Buffer.concat(chunks)))
		req.on('error', reject)
	})
}

function sendJson(res: ServerResponse, status: number, data: unknown): void {
	res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
	res.end(JSON.stringify(data))
}

function card(uid: string, name: string): string {
	return signInitData({
		uid,
		roomId: ROOM_ID,
		messageId: '7',
		user: JSON.stringify({ name }),
	})
}

describe('tug-of-war 接線（h5-arcade 端點）', () => {
	let baseUrl = ''
	let closeServer: () => Promise<void>

	beforeAll(async () => {
		const server = createServer((req, res) => {
			const u = new URL(req.url ?? '/', 'http://127.0.0.1')
			void handleArcadeRequest(req, res, u, {
				token: TOKEN,
				botApiBase: '',
				readBody,
				json: sendJson,
			}).then((handled) => {
				if (!handled) {
					res.writeHead(404)
					res.end('not found')
				}
			})
		})
		await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
		const addr = server.address() as { port: number }
		baseUrl = `http://127.0.0.1:${addr.port}`
		closeServer = () => new Promise<void>((resolve) => server.close(() => resolve()))
	})

	afterAll(async () => {
		closeAllArcadeSse()
		await closeServer()
	})

	async function postArcade(
		path: string,
		initData: string,
		body: Record<string, unknown> = {},
	): Promise<Record<string, any> & { status: number }> {
		const r = await fetch(`${baseUrl}/api/arcade/${path}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ initData, ...body }),
		})
		const json = (await r.json().catch(() => ({}))) as Record<string, any>
		return { status: r.status, ...json }
	}

	it('join／start／beat 全流程：旗幟與能量照核心演算', async () => {
		const j1 = await postArcade('tug/join', card('tu1', 'Alice'))
		expect(j1.ok).toBe(true)
		expect(j1.state.tug.sides.A).toBe('tu1')
		expect(j1.state.tug.sides.B).toBeNull()
		expect(j1.state.tug.status).toBe('lobby')

		const s1 = await postArcade('tug/start', card('tu1', 'Alice'))
		expect(s1.status).toBe(409)

		const j2 = await postArcade('tug/join', card('tu2', 'Bob'))
		expect(j2.ok).toBe(true)
		expect(j2.state.tug.sides.B).toBe('tu2')

		const s2 = await postArcade('tug/start', card('tu1', 'Alice'))
		expect(s2.ok).toBe(true)
		expect(s2.state.tug.status).toBe('playing')

		// 第 1 拍：A Perfect vs B Miss → 旗 +0.5，A 能量 2
		const b1a = await postArcade('tug/beat', card('tu1', 'Alice'), { quality: 'perfect' })
		expect(b1a.ok).toBe(true)
		expect(b1a.resolved).toBe(false)
		const b1b = await postArcade('tug/beat', card('tu2', 'Bob'), { quality: 'miss' })
		expect(b1b.resolved).toBe(true)
		expect(b1b.tug.round.flag).toBeCloseTo(0.5, 10)
		expect(b1b.tug.round.beatIndex).toBe(1)
		expect(b1b.tug.players.tu1.energy).toBe(2)

		// 第 2 拍：A Perfect＋猛拉（耗能 2，拉力 ×1.6）vs B Good
		// A：0.5×1.05×1.6=0.84｜B：0.3 → 旗 0.5+0.54=1.04
		await postArcade('tug/beat', card('tu1', 'Alice'), { quality: 'perfect', card: 'pull' })
		const b2b = await postArcade('tug/beat', card('tu2', 'Bob'), { quality: 'good' })
		expect(b2b.resolved).toBe(true)
		expect(b2b.tug.round.flag).toBeCloseTo(1.04, 6)
		expect(b2b.tug.players.tu1.energy).toBe(2)
		expect(b2b.tug.players.tu2.energy).toBe(1)

		const s3 = await postArcade('tug/start', card('tu1', 'Alice'))
		expect(s3.status).toBe(409)
	})

	it('對戰中離場 = 棄權，剩餘玩家帶走整場', async () => {
		const lv = await postArcade('tug/leave', card('tu2', 'Bob'))
		expect(lv.ok).toBe(true)
		expect(lv.state.tug.status).toBe('finished')
		expect(lv.state.tug.matchWinner).toBe('A')
		expect(lv.state.tug.scores.A).toBe(2)
	})

	it('reset 回大廳並清空能量', async () => {
		const rs = await postArcade('tug/reset', card('tu1', 'Alice'))
		expect(rs.ok).toBe(true)
		expect(rs.state.tug.status).toBe('lobby')
		expect(rs.state.tug.matchWinner).toBeNull()
		expect(rs.state.tug.players.tu1.energy).toBe(0)
	})

	it('第 3 人進場被拒', async () => {
		const j1 = await postArcade('tug/join', card('tu1', 'Alice'))
		expect(j1.ok).toBe(true)
		const j2 = await postArcade('tug/join', card('tu2', 'Bob'))
		expect(j2.ok).toBe(true)
		const j3 = await postArcade('tug/join', card('tu3', 'Carol'))
		expect(j3.status).toBe(400)
		expect(j3.ok).toBe(false)
	})

	it('非玩家拍入場不報錯', async () => {
		const r = await postArcade('tug/beat', card('tu3', 'Carol'), { quality: 'perfect' })
		expect(r.ok).toBe(true)
		expect(r.resolved).toBe(false)
	})
})
