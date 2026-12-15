import { describe, expect, it } from 'vitest'
import { parseVoteArgs, USAGE } from '../../src/bot/parseCommand'
import { clampAckText, END_LABEL, escapeMarkdown, renderPoll } from '../../src/bot/render'
import type { PollRow } from '../../src/bot/store'
import { parseMarkdown } from '../../src/fake-backend/markdown'

const poll = (over: Partial<PollRow> = {}): PollRow => ({
	id: 1,
	commandInteractionId: 'c',
	roomId: 1,
	threadRootId: null,
	messageId: 9,
	creatorUid: 'u1',
	title: '午餐*吃什麼',
	multi: false,
	closed: false,
	memberCount: null,
	...over,
})
const opts = [
	{ value: 'o0', label: '便當', count: 1 },
	{ value: 'o1', label: '麵', count: 2 },
]

describe('renderPoll', () => {
	it('投票中：程式碼區塊裡的票數條、select、只給發起人的結束鈕', () => {
		const c = renderPoll(poll(), opts, 3)
		const parsed = parseMarkdown(c.content)
		expect(parsed.content).toContain('📊 午餐*吃什麼（單選）')
		expect(parsed.entities?.some((e) => e.type === 'pre')).toBe(true)
		const pre = parsed.entities!.find((e) => e.type === 'pre')!
		expect(parsed.content.slice(pre.offset, pre.offset + pre.length)).toBe(
			['███░░░░░░░ 1 票  33%  便當', '███████░░░ 2 票  67%  麵'].join('\n'),
		)
		// [§8.4] 按鈕文字必須出現在解析後的 content
		expect(parsed.content).toContain(END_LABEL)
		expect(c.components).toEqual([
			{
				kind: 'select',
				id: 'pick',
				placeholder: '選擇一個選項',
				options: [
					{ value: 'o0', label: '便當' },
					{ value: 'o1', label: '麵' },
				],
				minValues: 1,
				maxValues: 1,
			},
		])
		expect(c.buttons).toEqual([
			[{ id: 'end', label: END_LABEL, style: 'danger', allowedUids: ['u1'] }],
		])
	})

	it('複選：maxValues＝選項數', () => {
		const c = renderPoll(poll({ multi: true }), opts, 3)
		expect(c.components![0]).toMatchObject({ kind: 'select', maxValues: 2 })
	})

	it('已結束：components 與 buttons 為 null，列出最高票', () => {
		const c = renderPoll(poll({ closed: true }), opts, 3)
		expect(c.components).toBeNull()
		expect(c.buttons).toBeNull()
		expect(parseMarkdown(c.content).content).toContain('投票已結束，共 3 人投票。最高票：麵')
	})

	it('有 memberCount：顯示 N／M 人（投票中與已結束）', () => {
		const open = renderPoll(poll({ memberCount: 12 }), opts, 3)
		expect(parseMarkdown(open.content).content).toContain('3／12 人已投票。')
		const closed = renderPoll(poll({ memberCount: 12, closed: true }), opts, 3)
		expect(parseMarkdown(closed.content).content).toContain('投票已結束，共 3／12 人投票。')
	})

	it('沒人投票：條全空、0%', () => {
		const c = renderPoll(
			poll(),
			opts.map((o) => ({ ...o, count: 0 })),
			0,
		)
		expect(c.content).toContain('░░░░░░░░░░ 0 票   0%  便當')
	})
})

describe('跳脫與截斷', () => {
	it('escapeMarkdown 後解析回原字', () => {
		const raw = '**a** _b_ `c` ~~d~~ [e](f) \\'
		expect(parseMarkdown(escapeMarkdown(raw))).toEqual({ content: raw, entities: null })
	})
	it('ack text ≤ 100 code unit，不切開 emoji', () => {
		const s = clampAckText('😀'.repeat(60))
		expect(s.length).toBeLessThanOrEqual(100)
		expect(s.endsWith('…')).toBe(true)
		expect(/[\ud800-\udbff]…$/.test(s)).toBe(false)
	})
})

describe('parseVoteArgs', () => {
	it('標題與選項', () => {
		expect(parseVoteArgs(' 午餐 | 便當 | 麵 ')).toEqual({
			title: '午餐',
			options: ['便當', '麵'],
			multi: false,
		})
	})
	it('--multi 放哪都可以', () => {
		expect(parseVoteArgs('--multi 午餐 | 便當 | 麵')).toMatchObject({ multi: true, title: '午餐' })
		expect(parseVoteArgs('午餐 | 便當 | 麵 --multi')).toMatchObject({
			multi: true,
			options: ['便當', '麵'],
		})
	})
	it.each([
		[null, USAGE],
		['   ', USAGE],
		['只有標題', '至少要兩個選項。' + USAGE],
		['t | a | a', '選項不能重複'],
		['t | a | ', '選項不能是空的'],
		['t | a | ```b', '標題與選項不能含 ```'],
		['t | a\n| b', '標題與選項不能換行'],
		[`t | ${'x'.repeat(41)} | b`, '每個選項最多 40 字'],
		[`t | ${Array.from({ length: 26 }, (_, i) => `o${i}`).join(' | ')}`, '選項最多 25 個'],
	])('%j → 錯誤訊息', (args, msg) => {
		expect(parseVoteArgs(args)).toBe(msg)
	})
})
