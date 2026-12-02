import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseMarkdown } from '../../src/fake-backend/markdown'

// 契約 §15.2 的驗收向量（複製自 micro-desktop-gp feat/bot-fullfunction docs/backend-contracts/）
const vectors = JSON.parse(
	readFileSync(new URL('../fixtures/bot-markdown-vectors.json', import.meta.url), 'utf8'),
)

// 假後端刻意不支援命名連結（投票 BOT 用不到）。其餘向量都要逐字相符。
const UNSUPPORTED = new Set(['命名連結', '粗體命名連結', '連結標題捨棄', '圖片與一般連結並存'])

interface Vector {
	name: string
	markdown: string
	content: string
	entities: any[] | null
}

const norm = (e: any[] | null) =>
	e === null
		? null
		: e
				.map((x) => ({ ...x, language: x.language ?? undefined }))
				.sort((a, b) => a.offset - b.offset || b.length - a.length || a.type.localeCompare(b.type))

describe('§15.2 Markdown 子集', () => {
	const supported: Vector[] = vectors.cases.filter((c: any) => !UNSUPPORTED.has(c.name))

	it('不支援清單裡的名字都真的存在（防止向量改名後靜默略過）', () => {
		const names = new Set(vectors.cases.map((c: any) => c.name))
		for (const n of UNSUPPORTED) expect(names.has(n)).toBe(true)
		expect(supported.length).toBe(vectors.cases.length - UNSUPPORTED.size)
	})

	it.each(supported)('$name', (c) => {
		const r = parseMarkdown(c.markdown)
		expect(r.content).toBe(c.content)
		expect(norm(r.entities)).toEqual(norm(c.entities))
	})

	it('投票卡的形狀：粗體標題＋程式碼區塊＋說明', () => {
		const r = parseMarkdown('**📊 午餐\\*吃什麼**\n```\n██░░ 1 票  便當\n```\n按 結束投票')
		expect(r.content).toBe('📊 午餐*吃什麼\n██░░ 1 票  便當\n按 結束投票')
		expect(r.entities).toEqual([
			{ type: 'bold', offset: 0, length: 9 },
			{ type: 'pre', offset: 10, length: 12 },
		])
	})
})
