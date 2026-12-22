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
		const floor = m.compact ? h - 134 : h
		for (const o of [-1, 0, 1]) {
			const s = Ring.spot(m, 2, o, 1, cam.dir)
			expect(chest.x + s.x * 0.92).toBeGreaterThan(m.icon * 0.4)
			expect(chest.x + s.x * 0.92).toBeLessThan(w - m.icon * 0.4)
			if (o <= 0) expect(chest.y - s.y).toBeLessThan(floor - 10)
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
			const gap = (layer: number) => {
				const a = Ring.spot(m, layer, 0, 1, 1)
				const b = Ring.spot(m, layer, 1, 1, 1)
				return Math.hypot(a.x - b.x, a.y - b.y)
			}
			expect(gap(1)).toBeGreaterThanOrEqual(m.f1 * 2)
			expect(gap(2)).toBeGreaterThanOrEqual(m.icon * 1.3)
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

	it('every action shows the hero from the front and never cuts close to the hit', () => {
		for (const hero of [0, 1, 2, 3])
			for (const card of CARDS) {
				let front = 0
				let last = 0
				let prev = camAt(hero, card, 0, null)
				for (let t = 10; t < 760; t += 10) {
					const now = camAt(hero, card, t, null)
					if (now.c.pos.z < now.hero.z - 0.6) front += 10
					if (now.c.shot !== prev.c.shot) last = t
					// 同一鏡內連續
					else
						expect(Math.hypot(now.c.pos.x - prev.c.pos.x, now.c.pos.z - prev.c.pos.z)).toBeLessThan(
							0.35,
						)
					prev = now
				}
				expect(front, hero + card).toBeGreaterThan(150)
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
