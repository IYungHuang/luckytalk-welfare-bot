// 桌面開發橋接用的兩樣：CORS，以及 GET /api/bot/room-commands。
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Code } from '../../src/contract/types'
import { BOT_ID, ROOM, startHarness, type Harness } from '../helpers'

let h: Harness
beforeEach(async () => {
	h = await startHarness()
	await h.bot('POST', '/api/bot/v1/commands/set', {
		commands: [{ name: 'vote', description: '建立投票', argsHint: '題目 | 選項…' }],
	})
})
afterEach(() => h.fb.close())

const roomCommands = (uid: string, roomId = ROOM) =>
	fetch(`${h.fb.url}/api/bot/room-commands?roomId=${roomId}`, {
		headers: { 'x-test-uid': uid },
	}).then((r) => r.json() as Promise<any>)

describe('GET /api/bot/room-commands', () => {
	it('成員拿到房內 BOT 的指令，形狀對齊桌面 BotCommandItem', async () => {
		const r = await roomCommands('u1')
		expect(r).toEqual({
			code: 1,
			message: null,
			data: [
				{
					botId: BOT_ID,
					botName: `bot${BOT_ID}`,
					name: 'vote',
					description: '建立投票',
					argsHint: '題目 | 選項…',
				},
			],
		})
	})

	it('非成員、房不存在 → I2', async () => {
		expect((await roomCommands('outsider')).code).toBe(Code.I2_NOT_MEMBER)
		expect((await roomCommands('u1', 999)).code).toBe(Code.I2_NOT_MEMBER)
	})

	it('每人每分 60 次，第 61 次 → I7', async () => {
		for (let i = 0; i < 60; i++) expect((await roomCommands('u1')).code).toBe(1)
		expect((await roomCommands('u1')).code).toBe(Code.I7_TOO_FREQUENT)
		expect((await roomCommands('u2')).code).toBe(1)
	})

	it('BOT 關閉回覆後不列出', async () => {
		await h.test('POST', '/__test/bots', {
			botId: BOT_ID,
			uid: 'bot-vote',
			token: 'x',
			replyEnabled: false,
		})
		expect((await roomCommands('u1')).data).toEqual([])
	})
})

describe('CORS', () => {
	const origin = 'http://localhost:3000'

	it('預檢回 204，回映 Origin 與要求的標頭', async () => {
		const r = await fetch(`${h.fb.url}/api/bot/command/invoke`, {
			method: 'OPTIONS',
			headers: {
				Origin: origin,
				'Access-Control-Request-Method': 'POST',
				'Access-Control-Request-Headers': 'content-type,x-test-uid,mc-web-user-t',
			},
		})
		expect(r.status).toBe(204)
		expect(r.headers.get('access-control-allow-origin')).toBe(origin)
		expect(r.headers.get('access-control-allow-credentials')).toBe('true')
		expect(r.headers.get('access-control-allow-headers')).toBe(
			'content-type,x-test-uid,mc-web-user-t',
		)
	})

	it('一般回應也帶 CORS 標頭；沒有 Origin 就不帶', async () => {
		const withOrigin = await fetch(`${h.fb.url}/__test/results`, { headers: { Origin: origin } })
		expect(withOrigin.headers.get('access-control-allow-origin')).toBe(origin)
		const without = await fetch(`${h.fb.url}/__test/results`)
		expect(without.headers.get('access-control-allow-origin')).toBeNull()
	})
})
