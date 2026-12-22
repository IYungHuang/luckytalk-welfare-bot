import { describe, expect, it } from 'vitest'
import { BOSS_CINE_CORE_JS } from '../../src/cli/h5-boss-cinematics.js'
import { BOSS_HAND_JS } from '../../src/cli/h5-boss-hand.js'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const Hand: any = new Function(BOSS_CINE_CORE_JS + BOSS_HAND_JS + ';return BossHand')()
const SCREENS = [
	['desktop', 1134, 631],
	['tablet', 800, 560],
	['phone 390', 344, 473],
	['phone 360', 316, 400],
] as const
const box = (c: { x: number; y: number; s: number }) => ({
	left: c.x - 0.6 * c.s,
	right: c.x + 0.6 * c.s,
	top: c.y - Hand.CARD_TOP * c.s,
})

describe('boss card hand', () => {
	it('is embeddable: no backticks or template holes', () => {
		expect(BOSS_HAND_JS).not.toMatch(/`|\$\{/)
	})

	it.each(SCREENS)('%s: text stays readable and every card stays on stage', (_n, w, h) => {
		for (let sel = 0; sel < 5; sel++) {
			const L = Hand.layout(w, h, 5, sel)
			L.slots.forEach((c: { x: number; y: number; s: number }, i: number) => {
				expect(c.s * Hand.NAME_EM).toBeGreaterThanOrEqual(w < 330 ? 10.5 : 11.5)
				if (i === sel && L.compact) expect(c.s * Hand.INFO_EM).toBeGreaterThanOrEqual(12)
				// 選中牌的字浮在牌面前，透視會往外推，仍不可出界
				if (i === sel) {
					const near = 5.6 / (5.6 - 0.36)
					const edge = Math.abs(c.x - w / 2) * near + 0.43 * c.s * near
					expect(edge).toBeLessThanOrEqual(w / 2)
				}
				expect(box(c).left).toBeGreaterThanOrEqual(0)
				expect(box(c).right).toBeLessThanOrEqual(w)
			})
			// 騎士膝蓋以上（約舞台高七成）不被選中的牌遮住
			if (w > 1000) expect(box(L.slots[sel]).top / h).toBeGreaterThan(0.72)
		}
	})

	it.each(SCREENS)('%s: every card can be picked, and the raised one wins overlaps', (_n, w, h) => {
		for (let sel = 0; sel < 5; sel++) {
			const L = Hand.layout(w, h, 5, sel)
			for (let i = 0; i < 5; i++) expect(Hand.pick(L, L.slots[i].x, L.slots[i].y)).toBe(i)
			expect(Hand.pick(L, box(L.slots[sel]).left + 2, L.slots[sel].y)).toBe(sel)
			expect(Hand.pick(L, w / 2, h * 0.3)).toBe(-1)
		}
	})

	it('deals only when the hand comes back, never on first sight or repeated state', () => {
		const f = Hand.createFlow()
		expect(f.step(true, 0, -1)).toBe(null)
		expect(f.pose(4, 0).deal).toBe(1)
		for (let t = 16; t < 200; t += 16) expect(f.step(true, t, -1)).toBe(null)
		expect(f.step(false, 200, 2)).toBe('cast')
		expect(f.pose(2, 330).cast).toBeCloseTo(0.5)
		expect(f.pose(0, 330)).toMatchObject({ cast: 0 })
		expect(f.pose(2, 200 + Hand.CAST_MS).cast).toBe(1)
		expect(f.step(true, 900, -1)).toBe('deal')
		expect(f.pose(0, 900).deal).toBe(0)
		expect(f.pose(4, 900 + 4 * Hand.DEAL_GAP + Hand.DEAL_MS).deal).toBe(1)
		expect(Hand.CAST_MS).toBeLessThanOrEqual(300)
		f.skip()
		expect(f.step(true, 5000, -1)).toBe(null)
		expect(f.pose(0, 5000).deal).toBe(1)
	})
})
