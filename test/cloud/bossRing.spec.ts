import { describe, expect, it } from 'vitest'
import { BOSS_CINE_CORE_JS } from '../../src/cli/h5-boss-cinematics.js'
import { BOSS_RING_JS } from '../../src/cli/h5-boss-ring.js'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const [Cine, Ring]: any[] = new Function(
	BOSS_CINE_CORE_JS + BOSS_RING_JS + ';return [BossCine, BossRing]',
)()
const SCREENS = [
	['desktop', 1134, 631],
	['tablet', 800, 560],
	['phone 390', 344, 523],
	['phone 360', 316, 484],
] as const
const ITEMS = [
	...['left', 'stay', 'right'].map((id) => ({ id, cat: 'basic' })),
	...['power', 'smash'].map((id) => ({ id, cat: 'phys' })),
	...['guard', 'rally'].map((id) => ({ id, cat: 'skill' })),
	...['topple', 'rescue'].map((id) => ({ id, cat: 'field' })),
]

/** 選單鏡頭下英雄與霸王頭部在畫面上的位置（px） */
function frame(w: number, h: number, home: { x: number; z: number }, blocks: object[]) {
	const cam = Cine.menuCam(home, blocks, w / h)
	const at = (x: number, y: number, z: number) => {
		const p = Cine.project(cam, { x, y, z }, w / h)
		return { x: ((p.x + 1) / 2) * w, y: ((1 - p.y) / 2) * h, w: p.w }
	}
	return {
		cam,
		chest: at(home.x, 1.47, home.z),
		head: at(Cine.HEAD.x, Cine.HEAD.y, Cine.HEAD.z),
	}
}

describe('boss menu framing', () => {
	const cases: [string, number, number, number, number | null, number][] = []
	for (const [name, w, h] of SCREENS)
		for (const lane of [0, 1, 2])
			for (const pillar of [null, 0, 1, 2])
				for (const party of [1, 2, 4]) cases.push([name, w, h, lane, pillar, party])

	it.each(cases)('%s %dx%d lane %d pillar %s party %d', (_n, w, h, lane, pillar, party) => {
		const spots = Array.from({ length: party }, (_, i) => Cine.laneSpot(lane, i, party))
		const blocks: object[] = spots.slice(1).map((s) => ({ ...s, r: 0.45 }))
		if (pillar !== null) blocks.push({ x: Cine.pillarX(pillar), z: 0.35, r: 0.75 })
		const { cam, chest, head } = frame(w, h, spots[0], blocks)
		// 英雄在一側、霸王連頭在另一側，血條（上方 60px）不蓋住臉
		expect(chest.w).toBeGreaterThan(1.5)
		expect(cam.dir * (chest.x / w - 0.5)).toBeLessThan(-0.1)
		expect(cam.dir * (head.x / w - 0.5)).toBeGreaterThan(-0.1)
		expect(cam.dir * (head.x / w - 0.5)).toBeLessThan(0.46)
		expect(head.y).toBeGreaterThan(80)
		expect(Math.abs(cam.pos.x)).toBeLessThan(5)
		// 選中的招式與相鄰兩格都在畫面內，且不被底部橫條蓋住
		const m = Ring.metrics(w, h)
		const floor = m.compact ? h - 132 : h
		for (const o of [-1, 0, 1]) {
			const s = Ring.spot(m, 2, o, 1, cam.dir)
			expect(chest.x + s.x * 0.92).toBeGreaterThan(m.icon * 0.4)
			expect(chest.x + s.x * 0.92).toBeLessThan(w - m.icon * 0.4)
			const bottom = -Ring.layout(m, o === 0 ? 1 : 0).sub + m.sub * 0.6
			expect(chest.y - s.y + bottom).toBeLessThan(floor)
		}
	})
})

describe('boss ring menu', () => {
	it('is embeddable: no backticks or template holes', () => {
		expect(BOSS_RING_JS).not.toMatch(/`|\$\{/)
	})

	it.each(SCREENS)(
		'%s: labels readable, targets big enough, neighbours do not overlap',
		(_n, w, h) => {
			const m = Ring.metrics(w, h)
			expect(m.f1).toBeGreaterThanOrEqual(12)
			expect(m.f2).toBeGreaterThanOrEqual(m.compact ? 11 : 13)
			expect(m.sub).toBeGreaterThanOrEqual(12)
			const gap = (layer: number) => {
				const a = Ring.spot(m, layer, 0, 1, 1)
				const b = Ring.spot(m, layer, 1, 1, 1)
				return Math.hypot(a.x - b.x, a.y - b.y)
			}
			expect(gap(1)).toBeGreaterThanOrEqual(m.f1 * 2)
			// 選中項目最下面一行文字，不壓到下一項的上緣
			const on = Ring.layout(m, 1)
			const next = Ring.layout(m, 0)
			const lowest = on.subA ? on.sub - m.sub * 0.5 : on.name - m.f2 * 0.5
			const top = -gap(2) + (next.icon ? m.f2 * 0.55 + m.icon * 0.4 : next.name + m.f2 * 0.5)
			expect(lowest).toBeGreaterThan(top)
			// 四字招式名放得進外環
			expect(m.f2 * 4).toBeLessThanOrEqual((m.r[3] - m.r[2]) * 1.05)
			// 兩層互為鏡像
			expect(Ring.spot(m, 2, 1, 1, -1).x).toBeCloseTo(-Ring.spot(m, 2, 1, 1, 1).x)
		},
	)

	it('rolls through every item in order, across categories, and stops at the ends', () => {
		let id = 'left'
		const seen = [id]
		for (let i = 0; i < 12; i++) {
			id = Ring.roll(ITEMS, id, 1)
			if (seen[seen.length - 1] !== id) seen.push(id)
		}
		expect(seen).toEqual(ITEMS.map((x) => x.id))
		expect(Ring.roll(ITEMS, 'left', -1)).toBe('left')
		expect(Ring.target(ITEMS, 'rally')).toMatchObject({ cat: 2, idx: 1 })
		// 沒有地形行動時，類別環不留空格
		expect(Ring.target(ITEMS.slice(0, 7), 'power').cats).toHaveLength(3)
	})

	it('unfolds only when the menu comes back, never on first sight', () => {
		const f = Ring.createFlow()
		expect(f.step(true, 0, false)).toBe(null)
		expect(f.pose(0).open).toBe(1)
		expect(f.step(true, 100, false)).toBe(null)
		expect(f.step(false, 200, true)).toBe('cast')
		expect(f.pose(200 + Ring.CAST_MS)).toMatchObject({ visible: false })
		expect(f.step(true, 900, false)).toBe('deal')
		expect(f.pose(900).open).toBe(0)
		expect(f.pose(900 + Ring.OPEN_MS).open).toBe(1)
		expect(Ring.CAST_MS).toBeLessThanOrEqual(300)
	})
})

describe('attack storyboard', () => {
	const HOME = { x: 0, z: 1.6 }
	const CARDS = ['steady', 'power', 'smash', 'guard', 'rally', 'topple']
	const camAt = (hero: number, card: string, t: number, impactT: number | null, x = 0) => {
		const p = {
			id: 1,
			hero,
			own: true,
			card,
			style: Cine.styleFor(hero, card),
			t,
			impactT,
			grade: impactT === null ? null : 'good',
		}
		const home = { ...HOME, x }
		return {
			c: Cine.attackCam(p, home, Cine.heroPose(p, home).pos, false, null),
			hero: Cine.heroPose(p, home).pos,
		}
	}

	// 騎士胸口朝向（度，0＝朝霸王，正值＝朝 +x），由 __BOSS_CINE__.facing() 在實機逐格量得；動作改了要重量
	const CHEST: Record<string, Record<number, number>> = {
		steady: {
			50: 51,
			100: 55,
			150: 64,
			200: 73,
			250: 80,
			300: 84,
			1110: 65,
			1150: 70,
			1200: 69,
			1250: 67,
			1300: 64,
			1350: 60,
			1400: 57,
			1500: 51,
		},
		power: {
			50: 42,
			100: 39,
			150: 35,
			200: 30,
			250: 26,
			300: 23,
			1110: -24,
			1150: -14,
			1200: 13,
			1250: 38,
			1300: 50,
			1350: 49,
			1400: 48,
			1500: 44,
		},
		smash: {
			50: -56,
			100: -62,
			150: -68,
			200: -53,
			1110: 67,
			1150: 66,
			1200: 63,
			1250: 60,
			1300: 56,
			1350: 54,
			1400: 52,
			1500: 50,
		},
		guard: {
			50: -16,
			100: -14,
			150: -12,
			200: -10,
			250: -8,
			300: -7,
			760: 4,
			800: 6,
			900: 8,
			1000: 8,
			1100: 8,
			1200: 8,
		},
		rally: {
			50: 24,
			100: 26,
			150: 30,
			200: 34,
			250: 38,
			300: 40,
			760: 15,
			800: 8,
			900: 8,
			1000: 8,
			1100: 8,
			1200: 8,
		},
		topple: {
			50: 50,
			100: 53,
			150: 57,
			200: 61,
			250: 64,
			300: 66,
			1110: 82,
			1150: 80,
			1200: 76,
			1250: 71,
			1300: 66,
			1350: 60,
			1400: 56,
		},
	}
	const COUNTER_CHEST = {
		a: {
			50: 40,
			100: 35,
			150: 13,
			200: -16,
			250: -41,
			300: -58,
			350: -66,
			400: -69,
			450: -69,
			500: -69,
			550: -67,
		},
		c: { 1550: -73, 1600: -72, 1700: -72, 1800: -73, 1900: -73, 2000: -73 },
	}
	const seen = (yaw: number, chest: number) => Math.abs(((yaw - chest + 540) % 360) - 180)
	/** 連續看得到胸口（夾角小於 70 度）最久幾毫秒 */
	const frontal = (
		table: Record<number, number>,
		shot: string,
		cam: (t: number) => { shot: string; yaw: number },
	) => {
		let from = -1
		let best = 0
		for (const [k, chest] of Object.entries(table)) {
			const c = cam(+k)
			if (c.shot === shot && seen(c.yaw, chest) < 70) {
				if (from < 0) from = +k
				best = Math.max(best, +k - from)
			} else from = -1
		}
		return best
	}

	it('the knight is seen from the chest side in the wind-up and the follow-through', () => {
		for (const x of [-2.4, 0, 2.4])
			for (const pillar of [null, Cine.pillarX(0), Cine.pillarX(1), Cine.pillarX(2)]) {
				const home = { ...HOME, x }
				for (const card of CARDS) {
					// 推石柱只會發生在石柱所在的那一路
					if (card === 'topple' && (pillar === null || Math.abs(pillar - x) > 1)) continue
					const cam = (t: number) => {
						const p = {
							id: 1,
							hero: 0,
							own: true,
							card,
							style: Cine.styleFor(0, card),
							t,
							impactT: t > 750 ? 750 : null,
							grade: null,
						}
						return Cine.attackCam(p, home, Cine.heroPose(p, home).pos, false, pillar)
					}
					for (const shot of ['a', 'c'])
						expect(
							frontal(CHEST[card], shot, cam),
							[card, shot, x, pillar].join(' '),
						).toBeGreaterThanOrEqual(150)
				}
				for (const shot of ['a', 'c'] as const)
					expect(
						frontal(COUNTER_CHEST[shot], shot, (t) => Cine.counterCam(t, home, false, 0, pillar)),
						'counter ' + shot,
					).toBeGreaterThanOrEqual(200)
			}
	})

	it('stays continuous inside a shot and never cuts close to the hit', () => {
		for (const hero of [0, 1, 2, 3])
			for (const card of CARDS) {
				let last = 0
				let prev = camAt(hero, card, 0, null)
				for (let t = 10; t < 760; t += 10) {
					const now = camAt(hero, card, t, null)
					if (now.c.shot !== prev.c.shot) last = t
					else
						expect(Math.hypot(now.c.pos.x - prev.c.pos.x, now.c.pos.z - prev.c.pos.z)).toBeLessThan(
							0.35,
						)
					prev = now
				}
				expect(last).toBeLessThan(480)
			}
	})

	it('cameras stay out of the boss robe and inside the arena in every lane', () => {
		for (const x of [-2.4, 0, 2.4])
			for (const card of CARDS) {
				for (let t = 0; t < 760; t += 20) check(camAt(0, card, t, null, x).c)
				for (let t = 760; t < 1500; t += 20) check(camAt(0, card, t, 760, x).c)
			}
		for (let t = 0; t < 2380; t += 20) check(Cine.counterCam(t, HOME, false, 0, null))
		function check(c: { pos: { x: number; y: number; z: number } }) {
			expect(c.pos.z).toBeGreaterThan(-4.4)
			expect(Math.abs(c.pos.x)).toBeLessThan(5)
			expect(c.pos.y).toBeGreaterThan(0.3)
		}
	})
})
