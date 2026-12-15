// 端對端：同時起假後端（系統時鐘）與投票 BOT，模擬三人投票。
// 斷言的是最後一次 edit 的卡片內容，不是 edit 次數（編輯每秒最多 1 次，次數取決於合併）。

import { afterEach, beforeEach, expect, it } from 'vitest'
import { Code } from '../../src/contract/types'
import { startBot, type RunningBot } from '../../src/bot/main'
import { parseMarkdown } from '../../src/fake-backend/markdown'
import { systemClock } from '../../src/fake-backend/clock'
import { BOT_ID, BOT_TOKEN, ROOM, startHarness, type Harness } from '../helpers'

let h: Harness
let bot: RunningBot
const logs: string[] = []

beforeEach(async () => {
	h = await startHarness({ clock: systemClock(), members: ['u1', 'u2', 'u3'] })
	bot = await startBot(
		{ baseUrl: h.fb.url, token: BOT_TOKEN, dbPath: ':memory:' },
		{ log: (m) => logs.push(m), pollTimeoutSec: 1 },
	)
})
afterEach(async () => {
	await bot.stop()
	await h.fb.close()
})

async function waitFor<T>(fn: () => Promise<T | undefined>, ms = 8000): Promise<T> {
	const end = Date.now() + ms
	for (;;) {
		const v = await fn()
		if (v !== undefined) return v
		if (Date.now() > end) throw new Error('waitFor timeout; logs=' + JSON.stringify(logs))
		await new Promise((r) => setTimeout(r, 30))
	}
}

/** 等某位使用者收到某次互動的 §9.6 結果 */
const resultOf = (uid: string, interactionId: string) =>
	waitFor(async () => {
		const r = await h.test('GET', `/__test/results?uid=${uid}`)
		return r.body.data.find((x: any) => x.interactionId === interactionId)
	})

it('三人投票、改票、非發起人不能結束、發起人結束後卡片定案', async () => {
	// u1 打 /vote
	const inv = await h.user('u1', '/api/bot/command/invoke', {
		roomId: String(ROOM),
		botId: String(BOT_ID),
		command: 'vote',
		args: '午餐*吃什麼 | 便當 | 麵 | 飯',
	})
	expect(inv.body.code).toBe(1)
	expect(await resultOf('u1', inv.body.data.interactionId)).toMatchObject({
		result: 'acked',
		text: '已建立投票「午餐*吃什麼」，3 個選項（第一段是標題）',
		command: 'vote',
	})

	const card = await waitFor(
		async () => (await h.test('GET', `/__test/rooms/${ROOM}/messages`)).body.data[0],
	)
	const messageId: number = card.messageId
	expect(card.components[0]).toMatchObject({ kind: 'select', id: 'pick', maxValues: 1 })
	expect(card.buttons).toEqual([
		[{ id: 'end', label: '結束投票', style: 'danger', allowedUids: ['u1'] }],
	])

	const pick = async (uid: string, values: string[]) => {
		const r = await h.user(uid, '/api/bot/interaction/press', {
			roomId: String(ROOM),
			messageId: String(messageId),
			buttonId: 'pick',
			values: JSON.stringify(values),
		})
		expect(r.body.code).toBe(1)
		return resultOf(uid, r.body.data.interactionId)
	}
	const end = (uid: string) =>
		h.user(uid, '/api/bot/interaction/press', {
			roomId: String(ROOM),
			messageId: String(messageId),
			buttonId: 'end',
		})

	// 三人幾乎同時投票
	const [a, b, c] = await Promise.all([pick('u1', ['o0']), pick('u2', ['o1']), pick('u3', ['o0'])])
	expect([a.text, b.text, c.text]).toEqual(['已記錄：便當', '已記錄：麵', '已記錄：便當'])

	// u3 改票（前一次已 ack，才不會被 §9.3 第 7 列併回前一筆）
	expect((await pick('u3', ['o1'])).text).toBe('已記錄：麵')

	// 非發起人按結束：後端 allowedUids 擋下
	expect((await end('u2')).body.code).toBe(Code.I6_NOT_ALLOWED)

	// 發起人結束
	const e = await end('u1')
	expect(e.body.code).toBe(1)
	expect((await resultOf('u1', e.body.data.interactionId)).text).toBe('投票已結束')

	await bot.idle()
	const m = (await h.test('GET', `/__test/messages/${messageId}`)).body.data
	const last = m.edits[m.edits.length - 1].request

	// 最後一次 edit：移除元件與按鈕（null，不是缺席），帶 parseMode
	expect(last).toHaveProperty('components', null)
	expect(last).toHaveProperty('buttons', null)
	expect(last.parseMode).toBe('markdown')
	expect(last.content).toBe(
		[
			'**📊 午餐\\*吃什麼**（已結束）',
			'```',
			'███░░░░░░░ 1 票  33%  便當',
			'███████░░░ 2 票  67%  麵',
			'░░░░░░░░░░ 0 票   0%  飯',
			'```',
			'投票已結束，共 3／3 人投票。最高票：麵',
		].join('\n'),
	)

	// 落庫後的訊息：元件與按鈕已移除，content 是解析後的文字
	expect(m.message.components).toBeNull()
	expect(m.message.buttons).toBeNull()
	expect(m.message.content).toBe(parseMarkdown(last.content).content)

	// 沒有任何一次 edit 被限流打回（每秒至多 1 次）
	expect(logs.filter((l) => l.includes('edit 失敗'))).toEqual([])
	for (let i = 1; i < m.edits.length; i++) {
		expect(m.edits[i].editTime - m.edits[i - 1].editTime).toBeGreaterThanOrEqual(1000)
	}
})
