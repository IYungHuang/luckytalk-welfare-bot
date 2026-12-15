import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Code } from '../../src/contract/types'
import { manualClock, type ManualClock } from '../../src/fake-backend/clock'
import { cid, ROOM, startHarness, type Harness } from '../helpers'

let h: Harness
let clock: ManualClock
let messageId: number
beforeEach(async () => {
	clock = manualClock()
	h = await startHarness({ clock, members: ['u1', 'u2', 'u3'] })
	const r = await h.bot('POST', '/api/bot/v1/messages/send', {
		clientMsgId: cid(),
		roomId: ROOM,
		content: '投票，發起人可按 結束',
		buttons: [[{ id: 'end', label: '結束', allowedUids: ['u1'] }]],
		components: [
			{
				kind: 'select',
				id: 'pick',
				options: [
					{ value: 'a', label: 'A' },
					{ value: 'b', label: 'B' },
					{ value: 'c', label: 'C' },
				],
				minValues: 1,
				maxValues: 2,
			},
		],
	})
	messageId = r.body.data.messageId
})
afterEach(() => h.fb.close())

const pressSelect = (uid: string, values: unknown) =>
	h.user(uid, '/api/bot/interaction/press', {
		roomId: String(ROOM),
		messageId: String(messageId),
		buttonId: 'pick',
		values: JSON.stringify(values),
	})
const pressEnd = (uid: string) =>
	h.user(uid, '/api/bot/interaction/press', {
		roomId: String(ROOM),
		messageId: String(messageId),
		buttonId: 'end',
	})
const poll = () => h.bot('GET', '/api/bot/v1/updates?timeout=0')
const ack = (interactionId: string, text?: string) =>
	h.bot('POST', '/api/bot/v1/interactions/ack', {
		interactionId,
		...(text === undefined ? {} : { text }),
	})

describe('§9.3 + §16.3 觸發', () => {
	it('select 合法 → interaction update 帶 componentKind 與 values（G5）', async () => {
		const p = await pressSelect('u2', ['a', 'b'])
		expect(p.body.code).toBe(1)
		const u = (await poll()).body.data
		expect(u).toHaveLength(1)
		expect(u[0]).toMatchObject({
			kind: 'interaction',
			interactionId: p.body.data.interactionId,
			roomId: ROOM,
			messageId,
			buttonId: 'pick',
			presserUid: 'u2',
			componentKind: 'select',
			values: ['a', 'b'],
			deadlineAt: p.body.data.deadlineAt,
		})
	})

	it.each([
		['重複值', ['a', 'a']],
		['超過 maxValues', ['a', 'b', 'c']],
		['少於 minValues', []],
		['不在 options', ['z']],
		['不是陣列', 'a'],
	])('select %s → I5', async (_n, values) => {
		expect((await pressSelect('u2', values)).body.code).toBe(Code.I5_BAD_OPTION)
	})

	it('不在 allowedUids → I6；非成員 → I2；不存在的 buttonId → I5', async () => {
		expect((await pressEnd('u2')).body.code).toBe(Code.I6_NOT_ALLOWED)
		expect((await pressEnd('stranger')).body.code).toBe(Code.I2_NOT_MEMBER)
		const r = await h.user('u1', '/api/bot/interaction/press', {
			roomId: String(ROOM),
			messageId: String(messageId),
			buttonId: 'nope',
		})
		expect(r.body.code).toBe(Code.I5_BAD_OPTION)
	})

	it('同一人同選項已有未逾期 pending → 回同一筆，不放新 update（第 7 列）', async () => {
		const a = await pressSelect('u2', ['a'])
		const b = await pressSelect('u2', ['b'])
		expect(b.body.data.interactionId).toBe(a.body.data.interactionId)
		expect((await poll()).body.data).toHaveLength(1)
	})

	it('已 acked 的不擋同一人再觸發', async () => {
		const a = await pressSelect('u2', ['a'])
		await ack(a.body.data.interactionId)
		const b = await pressSelect('u2', ['b'])
		expect(b.body.data.interactionId).not.toBe(a.body.data.interactionId)
	})
})

describe('§9.5 確認與逾期', () => {
	it('ack → 觸發者收到 acked＋text；重複 ack 冪等不重推', async () => {
		const p = await pressSelect('u2', ['a'])
		const id = p.body.data.interactionId
		expect((await ack(id, '  已記錄：A  ')).body).toEqual({ code: 1, message: null, data: null })
		expect((await ack(id, 'again')).body.code).toBe(1)
		const res = (await h.test('GET', '/__test/results?uid=u2')).body.data
		expect(res).toEqual([
			{
				uid: 'u2',
				interactionId: id,
				roomId: ROOM,
				messageId,
				buttonId: 'pick',
				result: 'acked',
				text: '已記錄：A',
			},
		])
	})

	it('text trim 後 > 100 → B6', async () => {
		const p = await pressSelect('u2', ['a'])
		expect((await ack(p.body.data.interactionId, 'x'.repeat(101))).body.code).toBe(
			Code.B6_BAD_PARAM,
		)
	})

	it('10 秒後 → 逾期：update 消失、推 expired（text null）、ack 回 I9', async () => {
		const p = await pressSelect('u2', ['a'])
		const id = p.body.data.interactionId
		clock.advance(10_000)
		expect((await poll()).body.data).toEqual([])
		expect((await ack(id)).body.code).toBe(Code.I9_EXPIRED)
		const res = (await h.test('GET', '/__test/results?uid=u2')).body.data
		expect(res).toHaveLength(1)
		expect(res[0]).toMatchObject({ result: 'expired', text: null })
	})

	it('9.999 秒內仍可 ack（邊界：now < deadline）', async () => {
		const p = await pressSelect('u2', ['a'])
		clock.advance(9_999)
		expect((await ack(p.body.data.interactionId)).body.code).toBe(1)
	})

	it('不存在的 interactionId → I8', async () => {
		expect((await ack('nope')).body.code).toBe(Code.I8_NO_INTERACTION)
	})
})

describe('§19.1 斜線指令', () => {
	const set = (commands: unknown) => h.bot('POST', '/api/bot/v1/commands/set', { commands })
	const invoke = (form: Record<string, string>) =>
		h.user('u1', '/api/bot/command/invoke', {
			roomId: String(ROOM),
			botId: '7',
			command: 'vote',
			...form,
		})

	it.each([
		['大寫', [{ name: 'Vote', description: 'd' }]],
		[
			'重複',
			[
				{ name: 'vote', description: 'd' },
				{ name: 'vote', description: 'e' },
			],
		],
		['description 空白', [{ name: 'vote', description: '  ' }]],
		['21 個', Array.from({ length: 21 }, (_, i) => ({ name: `c${i}`, description: 'd' }))],
	])('commands/set %s → B6', async (_n, commands) => {
		expect((await set(commands)).body.code).toBe(Code.B6_BAD_PARAM)
	})

	it('invoke → command update（v0.8.1 形狀），不產生聊天訊息', async () => {
		await set([{ name: 'vote', description: '發起投票' }])
		const before = (await h.test('GET', `/__test/rooms/${ROOM}/messages`)).body.data.length
		const r = await invoke({ args: ' 午餐 | 麵 | 飯 ' })
		expect(r.body.code).toBe(1)
		const u = (await poll()).body.data
		expect(u).toEqual([
			{
				updateId: expect.any(Number),
				kind: 'command',
				interactionId: r.body.data.interactionId,
				roomId: ROOM,
				threadRootId: null,
				presserUid: 'u1',
				command: 'vote',
				args: ' 午餐 | 麵 | 飯 ', // 原樣，不 trim
				deadlineAt: r.body.data.deadlineAt,
				memberCount: 3, // u1、u2、u3；BOT 不計
			},
		])
		expect((await h.test('GET', `/__test/rooms/${ROOM}/messages`)).body.data.length).toBe(before)
	})

	it('S1a：帶 threadRootId、args 缺席或空字串 → args: null', async () => {
		await set([{ name: 'vote', description: '發起投票' }])
		await invoke({ threadRootId: 't-1' })
		await invoke({ threadRootId: 't-1', args: '' })
		const u = (await poll()).body.data
		expect(u.map((x: any) => [x.threadRootId, x.args])).toEqual([
			['t-1', null],
			['t-1', null],
		])
	})

	it('連打兩次 → 兩個獨立 interactionId（不做 pending 去重）', async () => {
		await set([{ name: 'vote', description: '發起投票' }])
		const a = await invoke({ args: 'x' })
		const b = await invoke({ args: 'x' })
		expect(a.body.data.interactionId).not.toBe(b.body.data.interactionId)
	})

	it('未註冊的指令 → I5；不存在的討論串 → I3', async () => {
		expect((await invoke({})).body.code).toBe(Code.I5_BAD_OPTION)
		await set([{ name: 'vote', description: '發起投票' }])
		expect((await invoke({ threadRootId: 'nope' })).body.code).toBe(Code.I3_BAD_MESSAGE)
	})

	it('command 的 ack 結果帶 messageId: null、buttonId: null、command', async () => {
		await set([{ name: 'vote', description: '發起投票' }])
		const r = await invoke({ args: 'x' })
		await ack(r.body.data.interactionId, '好')
		const res = (await h.test('GET', '/__test/results?uid=u1')).body.data
		expect(res[0]).toMatchObject({
			messageId: null,
			buttonId: null,
			command: 'vote',
			result: 'acked',
			text: '好',
		})
	})
})

describe('§9.5 邊界（不經逾期掃描，直接測 CAS）', () => {
	it('now === deadlineAt → 確認不成立，回 I9（確認需 now < deadline_at）', async () => {
		const { State } = await import('../../src/fake-backend/state')
		const { ack: ackFn } = await import('../../src/fake-backend/interactions')
		const c = manualClock()
		const s = new State(c) // 沒有掛逾期掃描
		const bot = {
			botId: 1,
			uid: 'b',
			name: 'b',
			token: 't',
			enabled: true,
			replyEnabled: true,
			owner: null,
			webAppDomains: [],
			commands: [],
			nextUpdateId: 2,
			W: 0,
			R: 0,
			queue: [],
			waiter: null,
		}
		s.bots.set(1, bot)
		s.interactions.set('x', {
			interactionId: 'x',
			kind: 'button',
			botId: 1,
			roomId: 1,
			messageId: 1,
			buttonId: 'b',
			command: null,
			args: null,
			threadRootId: null,
			presserUid: 'u',
			state: 'pending',
			deadlineAt: c.now() + 10_000,
			ackText: null,
			updateId: 1,
		})
		c.advance(10_000)
		expect((ackFn(s, bot, { interactionId: 'x' }).body as { code: number }).code).toBe(
			Code.I9_EXPIRED,
		)
		expect(s.results.map((r) => r.result)).toEqual(['expired'])
	})
})
