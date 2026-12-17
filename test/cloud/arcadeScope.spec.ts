import { createHmac } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { handleArcadeRequest } from '../../src/cli/h5-arcade.js'

const TOKEN = 'test-arcade-scope-token'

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

describe('arcade hybrid scope (welfare per-card vs games per-room)', () => {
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
		await closeServer()
	})

	async function postArcade(path: string, initData: string, body: Record<string, unknown> = {}) {
		const r = await fetch(`${baseUrl}/api/arcade/${path}`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ initData, ...body }),
		})
		return r.json() as Promise<{ ok: boolean; state: Record<string, any> }>
	}

	it('shares all games across different cards in the same room while keeping welfare isolated', async () => {
		const aliceCardA = signInitData({
			uid: 'u1',
			roomId: '1001',
			messageId: '10',
			user: JSON.stringify({ name: 'Alice' }),
		})
		const bobCardB = signInitData({
			uid: 'u2',
			roomId: '1001',
			messageId: '20',
			user: JSON.stringify({ name: 'Bob' }),
		})
		const carolCardA = signInitData({
			uid: 'u3',
			roomId: '1001',
			messageId: '10',
			user: JSON.stringify({ name: 'Carol' }),
		})

		// Alice joins via Card A, updates poll title (welfare) and joins Metal Slug + Racing + Tetris
		const r1 = await postArcade('join', aliceCardA, { title: '週五飲料團' })
		expect(r1.ok).toBe(true)
		expect(r1.state.gameShared).toBe(true)
		expect(r1.state.poll.title).toBe('週五飲料團')

		await postArcade('metal/join', aliceCardA)
		await postArcade('race/join', aliceCardA)
		await postArcade('tetris/score', aliceCardA, { score: 300, linesDelta: 2, alive: true })

		// Bob opens Card B (different messageId in same room 1001)
		const r2 = await postArcade('join', bobCardB, { title: '下週聚餐' })
		expect(r2.ok).toBe(true)
		expect(r2.state.gameShared).toBe(true)
		// Welfare poll stays isolated per card
		expect(r2.state.poll.title).toBe('下週聚餐')
		// Games are shared across the room
		expect(Object.keys(r2.state.metal.players)).toEqual(['u1'])
		expect(Object.keys(r2.state.race.players)).toEqual(['u1'])
		expect(r2.state.tetris.totalLines).toBe(2)
		expect(r2.state.ttt.players.X?.uid).toBe('u1')
		expect(r2.state.ttt.players.O?.uid).toBe('u2')

		// Bob joins Metal Slug from Card B, then Carol joins from Card A -> same squad P1/P2/P3
		await postArcade('metal/join', bobCardB)
		const r3 = await postArcade('metal/join', carolCardA)
		expect(r3.ok).toBe(true)
		expect(r3.state.metal.players.u1.slot).toBe(0)
		expect(r3.state.metal.players.u2.slot).toBe(1)
		expect(r3.state.metal.players.u3.slot).toBe(2)
		expect(r3.state.gameOnline).toBe(3)
	})

	it('isolates games across different roomIds', async () => {
		const otherRoom = signInitData({
			uid: 'u9',
			roomId: '2002',
			messageId: '99',
			user: JSON.stringify({ name: 'Dave' }),
		})
		const r = await postArcade('join', otherRoom)
		expect(r.ok).toBe(true)
		expect(r.state.gameShared).toBe(true)
		expect(Object.keys(r.state.metal.players)).toEqual([])
		expect(Object.keys(r.state.race.players)).toEqual([])
		expect(r.state.tetris.totalLines).toBe(0)
	})

	it('keeps custom hub parameter completely isolated', async () => {
		const aliceCustom = signInitData({
			uid: 'u1',
			roomId: '1001',
			messageId: '10',
			user: JSON.stringify({ name: 'Alice' }),
		})
		const r = await postArcade('join', aliceCustom, { hubId: 'custom-isolated-room' })
		expect(r.ok).toBe(true)
		expect(r.state.gameShared).toBe(false)
		expect(Object.keys(r.state.metal.players)).toEqual([])
	})
})
