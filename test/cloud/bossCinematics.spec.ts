import { describe, expect, it, vi } from 'vitest'
import { BOSS_CINE_CORE_JS } from '../../src/cli/h5-boss-cinematics.js'
import { BOSS_PATTERNS } from '../../src/cloud/tugboss.js'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const Cine: any = new Function(BOSS_CINE_CORE_JS + ';return BossCine')()
const { T } = Cine
const HOME = { x: -1.15, z: 1.6 }
const act = (uid: string, qte = 'good', card = 'steady') => ({ seq: 1, uid, roll: { card, qte } })

function director() {
	const hooks = {
		onImpact: vi.fn(),
		onCounterHit: vi.fn(),
		onCounterStart: vi.fn(),
		onIdle: vi.fn(),
	}
	const d = Cine.createDirector(hooks)
	d.enabled = true
	const run = (ms: number) => {
		for (let i = 0; i < ms; i += 10) d.step(10)
	}
	return { d, hooks, run }
}

describe('boss cinematics core', () => {
	it('clock: hit-stop pauses both clocks, slow-mo only scales visuals', () => {
		const c = Cine.createClock()
		c.freeze(75)
		c.step(100)
		expect([c.dir, c.vis]).toEqual([25, 25])
		c.slow(0.25, 100)
		c.step(200)
		expect([c.dir, c.vis]).toEqual([225, 150])
	})

	it('merges the server result into the running own attack instead of replaying it', () => {
		const { d, hooks, run } = director()
		d.beginOwn(0, 'steady')
		d.syncOwn(760)
		d.impactOwn('perfect')
		d.action(act('me', 'perfect'), 0, true)
		expect(d.perfs()).toHaveLength(1)
		expect(hooks.onImpact).toHaveBeenCalledTimes(1)
		run(T.PERFECT_FREEZE + T.POST)
		expect(d.busy()).toBe(false)
	})

	it('server auto-play during own QTE resolves the same performance', () => {
		const { d, hooks } = director()
		d.beginOwn(0, 'steady')
		d.syncOwn(300)
		d.action(act('me'), 0, true)
		expect(d.perfs()).toHaveLength(1)
		expect(hooks.onImpact).toHaveBeenCalledTimes(1)
	})

	it('teammate attack never takes the camera or freezes time during own QTE', () => {
		const { d, run } = director()
		d.beginOwn(0, 'steady')
		d.action(act('mate', 'perfect'), 1, false)
		expect(d.perfs().map((p: { cam: boolean }) => p.cam)).toEqual([true, false])
		run(T.REMOTE_WINDUP)
		expect(d.clock.frozen()).toBe(false)
	})

	it('own attack takes the camera back from a teammate performance', () => {
		const { d } = director()
		d.action(act('mate'), 1, false)
		expect(d.perfs()[0].cam).toBe(true)
		d.beginOwn(0, 'steady')
		expect(d.perfs().map((p: { cam: boolean }) => p.cam)).toEqual([false, true])
	})

	it('defence gate waits for the attack, and is capped', () => {
		const { d, hooks, run } = director()
		d.action(act('mate'), 1, false)
		d.armGate('t1', 0)
		expect(d.pollGate(100)).toBe(false)
		d.armGate('t1', 2000)
		expect(d.pollGate(T.DEFENSE_CAP - 1)).toBe(false)
		expect(d.pollGate(T.DEFENSE_CAP)).toBe(true)
		expect(d.busy()).toBe(false)
		expect(hooks.onImpact).toHaveBeenCalledTimes(1)
		d.action(act('mate'), 1, false)
		d.armGate('t2', 0)
		run(T.REMOTE_WINDUP + T.POST + 20)
		expect(d.pollGate(1600)).toBe(true)
		expect(d.pollGate(1700)).toBe(false)
	})

	it('delayed defence always fits inside the server timeout', () => {
		for (const p of Object.values(BOSS_PATTERNS)) {
			expect(T.DEFENSE_CAP + p.hitOffsetsMs.at(-1)! + 420).toBeLessThan(10000 - 1500)
		}
	})

	it('counter plays once, then releases queued teammate attacks', () => {
		const { d, hooks, run } = director()
		d.startCounter()
		d.action(act('mate'), 1, false)
		expect(d.pendingImpact()).toBe(true)
		run(T.COUNTER_END + T.COUNTER_FREEZE)
		expect(hooks.onCounterHit).toHaveBeenCalledTimes(1)
		expect(d.counter()).toBeNull()
		expect(d.perfs()).toHaveLength(1)
	})

	it('boss only collapses after the killing blow has landed', () => {
		const { d, run } = director()
		d.action(act('mate'), 1, false)
		expect(d.settled()).toBe(false)
		run(T.REMOTE_WINDUP + 430)
		expect(d.settled()).toBe(true)
		d.startCounter()
		run(T.COUNTER_IMPACT)
		expect(d.settled()).toBe(false)
		run(T.COUNTER_FREEZE + 460)
		expect(d.settled()).toBe(true)
	})

	it('disabled director (2D fallback) applies results immediately', () => {
		const { d, hooks } = director()
		d.enabled = false
		d.action(act('mate'), 1, false)
		d.startCounter()
		expect(hooks.onImpact).toHaveBeenCalledTimes(1)
		expect(hooks.onCounterHit).toHaveBeenCalledTimes(1)
		d.armGate('t', 0)
		expect(d.pollGate(0)).toBe(true)
	})

	it('boss strike reaches its contact frame exactly at every judgement time', () => {
		for (const p of Object.values(BOSS_PATTERNS)) {
			const none = p.hitOffsetsMs.map(() => null)
			p.hitOffsetsMs.forEach((at, i) => {
				const pose = Cine.bossPose(at, p.hitOffsetsMs, none, none)
				expect(pose.hit).toBe(i)
				expect(pose.clip).toBe('Strike')
				expect(pose.clipT).toBeCloseTo(0.267, 3)
				expect(Cine.waveAt(0, null).k).toBeCloseTo(1, 5)
			})
		}
	})

	it('early parry snaps the strike to contact; dodge lets the wave pass through', () => {
		const pose = Cine.bossPose(850, [950], ['parry'], [100])
		expect(pose.clipT).toBeCloseTo(0.267, 3)
		expect(Cine.waveAt(50, 'parry')).toBeNull()
		expect(Cine.waveAt(-100, 'dodge').k).toBeGreaterThan(1)
	})

	it('hero path is continuous and ends back in formation', () => {
		for (const [hero, card] of [
			[0, 'steady'],
			[1, 'steady'],
			[0, 'rally'],
		] as const) {
			const p = {
				own: true,
				style: Cine.styleFor(hero, card),
				t: 0,
				impactT: null as number | null,
			}
			let prev = Cine.heroPose(p, HOME).pos
			expect(prev.z).toBeCloseTo(HOME.z, 5)
			for (let t = 0; t <= T.QTE_TARGET + T.POST; t += 5) {
				p.t = t
				if (t === T.QTE_TARGET) p.impactT = t
				const { pos } = Cine.heroPose(p, HOME)
				expect(Math.hypot(pos.x - prev.x, pos.y - prev.y, pos.z - prev.z)).toBeLessThan(0.2)
				expect(pos.z).toBeGreaterThan(-5)
				prev = pos
			}
			expect(prev.x).toBeCloseTo(HOME.x, 3)
			expect(prev.z).toBeCloseTo(HOME.z, 3)
		}
	})

	it('contains no template-breaking characters', () => {
		expect(BOSS_CINE_CORE_JS).not.toMatch(/`|\$\{/)
	})
})
