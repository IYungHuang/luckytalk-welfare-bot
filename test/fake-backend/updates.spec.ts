import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Code } from '../../src/contract/types'
import { cid, ROOM, startHarness, type Harness } from '../helpers'
import { systemClock } from '../../src/fake-backend/clock'

// 長輪詢牽涉真實等待，用系統時鐘
let h: Harness
beforeEach(async () => {
	h = await startHarness({ clock: systemClock() })
	await h.bot('POST', '/api/bot/v1/commands/set', {
		commands: [{ name: 'vote', description: 'd' }],
	})
})
afterEach(() => h.fb.close())

const invoke = (args: string) =>
	h.user('u1', '/api/bot/command/invoke', {
		roomId: String(ROOM),
		botId: '7',
		command: 'vote',
		args,
	})

describe('§4.2 長輪詢', () => {
	it('等待中有新 update → 立即回應', async () => {
		const pending = h.bot('GET', '/api/bot/v1/updates?timeout=5')
		await new Promise((r) => setTimeout(r, 50))
		const t0 = Date.now()
		await invoke('x')
		const r = await pending
		expect(Date.now() - t0).toBeLessThan(1000)
		expect(r.body.data).toHaveLength(1)
	})

	it('時間到仍沒有 → 回空陣列（不是 null）', async () => {
		const r = await h.bot('GET', '/api/bot/v1/updates?timeout=1')
		expect(r.body).toEqual({ code: 1, message: null, data: [] })
	})

	it('新請求取代舊請求 → 舊的回 409 B5', async () => {
		const old = h.bot('GET', '/api/bot/v1/updates?timeout=5')
		await new Promise((r) => setTimeout(r, 50))
		const fresh = h.bot('GET', '/api/bot/v1/updates?timeout=0')
		const o = await old
		expect([o.status, o.body.code]).toEqual([409, Code.B5_SUPERSEDED])
		expect((await fresh).status).toBe(200)
	})

	it('offset 只能確認已回傳過的編號；未給 offset 不推進水位', async () => {
		await invoke('a')
		const first = (await h.bot('GET', '/api/bot/v1/updates')).body.data
		expect(first).toHaveLength(1)
		// 沒給 offset：同一筆再回一次（至少一次）
		expect((await h.bot('GET', '/api/bot/v1/updates')).body.data).toHaveLength(1)
		// offset 跳到很後面：W 只推到 R
		await invoke('b')
		const r = await h.bot('GET', '/api/bot/v1/updates?offset=999')
		expect(r.body.data.map((u: any) => u.args)).toEqual(['b'])
		// 確認 b 之後就空了
		const last = r.body.data[0].updateId
		expect((await h.bot('GET', `/api/bot/v1/updates?offset=${last + 1}`)).body.data).toEqual([])
	})

	it.each(['0', '-1', 'abc', '1.5'])('offset=%s → B6', async (offset) => {
		const r = await h.bot('GET', `/api/bot/v1/updates?offset=${offset}`)
		expect(r.body.code).toBe(Code.B6_BAD_PARAM)
	})

	it('limit 超出範圍以邊界值處理', async () => {
		await invoke('a')
		await invoke('b')
		const r = await h.bot('GET', '/api/bot/v1/updates?limit=0')
		expect(r.body.data).toHaveLength(1)
	})

	it('發訊後 BOT 不會收到自己訊息的 message update（假後端不做 §2 投遞）', async () => {
		await h.bot('POST', '/api/bot/v1/messages/send', {
			clientMsgId: cid(),
			roomId: ROOM,
			content: 'hi',
		})
		expect((await h.bot('GET', '/api/bot/v1/updates')).body.data).toEqual([])
	})
})
