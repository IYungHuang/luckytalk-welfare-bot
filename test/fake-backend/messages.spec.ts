import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Code } from '../../src/contract/types'
import { manualClock, type ManualClock } from '../../src/fake-backend/clock'
import { cid, ROOM, startHarness, type Harness } from '../helpers'

let h: Harness
let clock: ManualClock
beforeEach(async () => {
	clock = manualClock()
	h = await startHarness({ clock })
})
afterEach(() => h.fb.close())

// [§15.1] entities 不要求排序
const sortE = (e: any[]) => [...e].sort((a, b) => a.offset - b.offset || b.length - a.length)
const btn = (id: string, label: string, extra: object = {}) => ({ id, label, ...extra })
const select = (n: number, extra: object = {}) => ({
	kind: 'select',
	id: 'pick',
	options: Array.from({ length: n }, (_, i) => ({ value: `o${i}`, label: `選項${i}` })),
	...extra,
})

async function sendCard(extra: object = {}) {
	return h.bot('POST', '/api/bot/v1/messages/send', {
		clientMsgId: cid(),
		roomId: ROOM,
		content: '投票：按 結束 收工',
		buttons: [[btn('end', '結束')]],
		components: [select(3)],
		...extra,
	})
}

describe('§0.2 認證', () => {
	it('沒有 Authorization → 401 B1', async () => {
		const r = await fetch(h.fb.url + '/api/bot/v1/updates')
		expect(r.status).toBe(401)
		expect(((await r.json()) as { code: number }).code).toBe(Code.B1_UNAUTHORIZED)
	})
	it('replyEnabled=false → 403 B4；enabled=false 同時成立 → B3', async () => {
		h.fb.state.bots.get(7)!.replyEnabled = false
		let r = await h.bot('GET', '/api/bot/v1/updates')
		expect([r.status, r.body.code]).toEqual([403, Code.B4_REPLY_DISABLED])
		h.fb.state.bots.get(7)!.enabled = false
		r = await h.bot('GET', '/api/bot/v1/updates')
		expect([r.status, r.body.code]).toEqual([403, Code.B3_DISABLED])
	})
	it('body > 64KB → 413', async () => {
		const r = await h.bot('POST', '/api/bot/v1/messages/send', {
			clientMsgId: cid(),
			roomId: ROOM,
			content: 'x'.repeat(70_000),
		})
		expect(r.status).toBe(413)
	})
})

describe('§4.3 發訊', () => {
	it('成功：信封 { code, message: null, data }', async () => {
		const r = await sendCard()
		expect(r.status).toBe(200)
		expect(r.body).toMatchObject({
			code: 1,
			message: null,
			data: { roomId: ROOM, threadRootId: null },
		})
		expect(typeof r.body.data.messageId).toBe('number')
	})

	it('同一 clientMsgId 重送 → 回第一次的回應，不產生新訊息，不比對 body', async () => {
		const id = cid()
		const a = await h.bot('POST', '/api/bot/v1/messages/send', {
			clientMsgId: id,
			roomId: ROOM,
			content: 'A',
		})
		const b = await h.bot('POST', '/api/bot/v1/messages/send', {
			clientMsgId: id,
			roomId: ROOM,
			content: 'B',
		})
		expect(b.body.data).toEqual(a.body.data)
		const list = await h.test('GET', `/__test/rooms/${ROOM}/messages`)
		expect(list.body.data.map((m: any) => m.content)).toEqual(['A'])
	})

	it('沒綁定的房 → B7', async () => {
		const r = await h.bot('POST', '/api/bot/v1/messages/send', {
			clientMsgId: cid(),
			roomId: 999,
			content: 'x',
		})
		expect(r.body.code).toBe(Code.B7_NO_ROOM)
	})

	it('parseMode markdown → 落庫解析後的 content＋entities', async () => {
		const r = await h.bot('POST', '/api/bot/v1/messages/send', {
			clientMsgId: cid(),
			roomId: ROOM,
			content: '**標題**\n```\n██ 1\n```',
			parseMode: 'markdown',
		})
		const m = await h.test('GET', `/__test/messages/${r.body.data.messageId}`)
		expect(m.body.data.message.content).toBe('標題\n██ 1')
		expect(sortE(m.body.data.message.entities)).toEqual([
			{ type: 'bold', offset: 0, length: 2 },
			{ type: 'pre', offset: 3, length: 4 },
		])
	})

	it.each([
		[
			'11 顆按鈕',
			{
				buttons: [
					[1, 2, 3, 4].map((i) => btn(`a${i}`, '結束')),
					[5, 6, 7, 8].map((i) => btn(`b${i}`, '結束')),
					[9, 10, 11].map((i) => btn(`c${i}`, '結束')),
				],
			},
		],
		['buttons: []', { buttons: [] }],
		['列為 []', { buttons: [[]] }],
		['allowedUids: []', { buttons: [[btn('end', '結束', { allowedUids: [] })]] }],
		[
			'url 與 allowedUids 同時有值',
			{ buttons: [[btn('end', '結束', { url: 'https://a.com', allowedUids: ['u1'] })]] },
		],
		['select 26 項', { components: [select(26)] }],
		['maxValues > 選項數', { components: [select(3, { maxValues: 4 })] }],
		['components: []', { components: [] }],
		['buttons 與 components id 重複', { components: [select(3, { id: 'end' })] }],
	])('%s → I1', async (_name, extra) => {
		const r = await sendCard(extra)
		expect(r.body.code).toBe(Code.I1_BAD_BUTTONS)
	})

	it('按鈕文字不在 content → I14', async () => {
		const r = await sendCard({ content: '沒有那兩個字' })
		expect(r.body.code).toBe(Code.I14_LABEL_NOT_IN_CONTENT)
	})

	it('botCard 帶 target → B10', async () => {
		const r = await sendCard({ botCard: { v: 1, kind: 'generic', title: 't', target: {} } })
		expect(r.body.code).toBe(Code.B10_BAD_CARD)
	})
})

describe('§10 編輯', () => {
	async function card() {
		const r = await sendCard()
		return r.body.data.messageId as number
	}
	const edit = (messageId: number, extra: object) =>
		h.bot('POST', '/api/bot/v1/messages/edit', { roomId: ROOM, messageId, ...extra })
	const read = async (id: number) =>
		(await h.test('GET', `/__test/messages/${id}`)).body.data.message

	it('只改 content（buttons、components 缺席）→ 兩者保留（IV13／G8）', async () => {
		const id = await card()
		const r = await edit(id, { content: '新內容，按 結束 收工' })
		expect(r.body.code).toBe(1)
		const m = await read(id)
		expect(m.buttons).toHaveLength(1)
		expect(m.components).toHaveLength(1)
		expect(m.editTime).toBe(r.body.data.editTime)
	})

	it('buttons: null、components: null → 移除（G8）', async () => {
		const id = await card()
		await edit(id, { content: '結果', buttons: null, components: null })
		const m = await read(id)
		expect(m.buttons).toBeNull()
		expect(m.components).toBeNull()
	})

	it('只給 botCard: null → botCard 移除、buttons 還在、content 不變（IV14）', async () => {
		const r = await sendCard({ botCard: { v: 1, kind: 'generic', title: '卡' } })
		const id = r.body.data.messageId as number
		await edit(id, { botCard: null })
		const m = await read(id)
		expect(m.botCard).toBeNull()
		expect(m.buttons).toHaveLength(1)
		expect(m.content).toBe('投票：按 結束 收工')
	})

	it('每支 BOT 對每則訊息每秒至多 1 次 → 429 + Retry-After', async () => {
		const id = await card()
		expect((await edit(id, { content: '一 結束' })).status).toBe(200)
		const r = await edit(id, { content: '二 結束' })
		expect(r.status).toBe(429)
		expect(r.headers.get('retry-after')).toBe('1')
		expect(r.body.code).toBe(Code.RATE_LIMITED)
		clock.advance(1000)
		expect((await edit(id, { content: '三 結束' })).status).toBe(200)
	})

	it('editTime 嚴格遞增', async () => {
		const id = await card()
		const a = await edit(id, { content: 'a 結束' })
		clock.advance(1000)
		const b = await edit(id, { content: 'b 結束' })
		expect(b.body.data.editTime).toBeGreaterThan(a.body.data.editTime)
	})

	it('沒有任何可變更欄位 → I10；content 只有空白 → I10', async () => {
		const id = await card()
		expect((await edit(id, {})).body.code).toBe(Code.I10_NOTHING_TO_EDIT)
		clock.advance(1000)
		expect((await edit(id, { content: '   ' })).body.code).toBe(Code.I10_NOTHING_TO_EDIT)
	})

	it('改掉 content 而 buttons 仍在、文字不在新 content → I14', async () => {
		const id = await card()
		expect((await edit(id, { content: '沒有按鈕字' })).body.code).toBe(
			Code.I14_LABEL_NOT_IN_CONTENT,
		)
	})

	it('有 content 沒 parseMode → 純文字、entities 清為 null', async () => {
		const id = await card()
		await edit(id, { content: '**粗** 結束', parseMode: 'markdown' })
		expect((await read(id)).entities).not.toBeNull()
		clock.advance(1000)
		await edit(id, { content: '**粗** 結束' })
		const m = await read(id)
		expect(m.content).toBe('**粗** 結束')
		expect(m.entities).toBeNull()
	})

	it('parseMode 沒有 content → B6', async () => {
		const id = await card()
		expect((await edit(id, { buttons: null, parseMode: 'markdown' })).body.code).toBe(
			Code.B6_BAD_PARAM,
		)
	})

	it('不是自己發的訊息 → I11', async () => {
		expect((await edit(424242, { content: 'x' })).body.code).toBe(Code.I11_BAD_EDIT_TARGET)
	})

	it('超過 48 小時 → I13', async () => {
		const id = await card()
		clock.advance(48 * 3600_000 + 1)
		expect((await edit(id, { content: 'x 結束' })).body.code).toBe(Code.I13_EDIT_TOO_LATE)
	})
})
