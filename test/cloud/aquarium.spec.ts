import { readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import vm from 'node:vm'
import { describe, expect, it } from 'vitest'
import { renderArcadeHtml } from '../../src/cli/h5-arcade.js'
import { AQUARIUM_CLIENT_JS } from '../../src/cli/h5-aquarium-client.js'
import { AQUARIUM_HALL_JS } from '../../src/cli/h5-aquarium-hall.js'
import { AQUARIUM_JELLY_JS } from '../../src/cli/h5-aquarium-jelly.js'
import { AQUARIUM_SHADERS_JS } from '../../src/cli/h5-aquarium-shaders.js'
import { ISLAND_SCULPT_JS } from '../../src/cli/h5-island-sculpt.js'
import {
	applyAquariumAction,
	AquariumStore,
	createDefaultProfile,
	DECOR_CATALOG,
	FISH_SPECIES,
	getActiveTank,
	MAX_EGGS_PER_TANK,
	MAX_FISH_PER_TANK,
	tickAquariumState,
} from '../../src/cloud/aquarium.js'
import { MemoryKvBackend } from '../../src/cloud/kvBackend.js'

describe('aquarium cloud core', () => {
	it('creates a valid default profile with multi-tank schema and starter fish', () => {
		const profile = createDefaultProfile('u1', '小魚館長', 1_000_000)
		const tank = getActiveTank(profile)
		expect(profile.version).toBe(1)
		expect(tank.placement?.roomId).toBe('island_aquarium')
		expect(tank.fish.length).toBeGreaterThanOrEqual(4)
		expect(tank.decor.length).toBeGreaterThanOrEqual(4)
		expect(tank.pearls.length).toBeGreaterThanOrEqual(1)
		expect(FISH_SPECIES.length).toBe(10)
		expect(DECOR_CATALOG.length).toBe(10)
	})

	it('evolves water quality, fish growth, and pearls offline safely (capped at 24h)', () => {
		const t0 = 1_000_000
		const profile = createDefaultProfile('u2', '阿海', t0)
		const tank = getActiveTank(profile)
		const initialClarity = tank.water.clarity
		const initialAlgae = tank.water.algae
		const events = tickAquariumState(profile, t0 + 48 * 60 * 60 * 1000, () => 0.5)
		expect(tank.water.clarity).toBeLessThan(initialClarity)
		expect(tank.water.clarity).toBeGreaterThanOrEqual(15)
		expect(tank.water.algae).toBeGreaterThan(initialAlgae)
		expect(tank.fish.every((f) => f.health >= 35)).toBe(true)
		expect(events.length).toBeGreaterThanOrEqual(1)
	})

	it('supports feeding, scrubbing, water change, buying/selling fish, decor, equip upgrades, and pearls', () => {
		let now = 2_000_000
		const profile = createDefaultProfile('u3', '水草達人', now)
		profile.coins = 500
		const tank = getActiveTank(profile)
		tank.water.algae = 60
		tank.water.clarity = 55
		tank.fish[0]!.hunger = 30

		expect(applyAquariumAction(profile, { type: 'feed' }, now).ok).toBe(true)
		expect(tank.fish[0]!.hunger).toBeGreaterThan(50)

		expect(applyAquariumAction(profile, { type: 'scrub', amount: 30 }, now).ok).toBe(true)
		expect(tank.water.algae).toBeCloseTo(30, 0)

		expect(applyAquariumAction(profile, { type: 'water_change', percent: 40 }, now).ok).toBe(true)
		expect(tank.water.clarity).toBeGreaterThan(80)

		const prevCoins = profile.coins
		expect(applyAquariumAction(profile, { type: 'collect_pearl' }, now).ok).toBe(true)
		expect(profile.coins).toBeGreaterThan(prevCoins)

		const fishCount = tank.fish.length
		expect(applyAquariumAction(profile, { type: 'buy_fish', speciesId: 'koi' }, now).ok).toBe(true)
		expect(tank.fish.length).toBe(fishCount + 1)

		expect(
			applyAquariumAction(profile, { type: 'buy_decor', decorId: 'staghorn_coral' }, now).ok,
		).toBe(true)
		expect(tank.decor.some((d) => d.decorId === 'staghorn_coral')).toBe(true)

		expect(applyAquariumAction(profile, { type: 'upgrade_equip', key: 'filterLv' }, now).ok).toBe(
			true,
		)
		expect(tank.equipment.filterLv).toBe(2)

		expect(applyAquariumAction(profile, { type: 'set_light', mode: 'moon' }, now).ok).toBe(true)
		expect(tank.equipment.lightMode).toBe('moon')
	})

	it('breeds pairs into eggs and hatches fry into the tank', () => {
		const t0 = 3_000_000
		const profile = createDefaultProfile('u4', '繁殖家', t0)
		const tank = getActiveTank(profile)
		// 預設有 2 條 adult neon_tetra
		const before = tank.fish.length
		const bred = applyAquariumAction(profile, { type: 'breed' }, t0, () => 0.02)
		expect(bred.ok).toBe(true)
		expect(tank.eggs.length).toBe(1)

		tickAquariumState(profile, t0 + 3 * 60_000, () => 0.5)
		expect(tank.eggs.length).toBe(0)
		expect(tank.fish.length).toBe(before + 1)
		expect(tank.fish.some((f) => f.stage === 'fry')).toBe(true)
	})

	it('imports island caught fish and enforces coin & capacity guards', () => {
		const now = 4_000_000
		const profile = createDefaultProfile('u5', '釣魚王', now)
		const tank = getActiveTank(profile)

		const imp = applyAquariumAction(
			profile,
			{ type: 'import_island_fish', islandSpecies: 'treasure', cm: 42 },
			now,
		)
		expect(imp.ok).toBe(true)
		expect(tank.fish.some((f) => f.speciesId === 'treasure_dragon' && f.fromIsland)).toBe(true)

		profile.coins = 0
		const broke = applyAquariumAction(
			profile,
			{ type: 'buy_fish', speciesId: 'treasure_dragon' },
			now,
		)
		expect(broke.ok).toBe(false)
		expect(broke.error).toBe('NO_COINS')

		while (tank.fish.length < MAX_FISH_PER_TANK) {
			profile.coins = 999
			applyAquariumAction(profile, { type: 'buy_fish', speciesId: 'neon_tetra' }, now)
		}
		const full = applyAquariumAction(profile, { type: 'buy_fish', speciesId: 'neon_tetra' }, now)
		expect(full.ok).toBe(false)
		expect(full.error).toBe('TANK_FULL')
	})

	it('persists and restores profiles via MemoryKvBackend', async () => {
		const kv = new MemoryKvBackend()
		const store1 = new AquariumStore()
		await store1.init(kv)
		store1.applyAction('p1', '玩家A', { type: 'set_light', mode: 'sunset' })
		store1.applyAction('p1', '玩家A', { type: 'buy_decor', decorId: 'sunken_amphora' })
		await store1.flush()

		const store2 = new AquariumStore()
		const loadedCount = await store2.init(kv)
		expect(loadedCount).toBe(1)
		const { tank } = store2.getProfile('p1', '玩家A')
		expect(tank.equipment.lightMode).toBe('sunset')
		expect(tank.decor.some((d) => d.decorId === 'sunken_amphora')).toBe(true)
	})

	it('builds two-tier hall view with group mega tank and member mini-tanks', async () => {
		const kv = new MemoryKvBackend()
		const store = new AquariumStore()
		await store.init(kv)
		const hall = store.getHallView('me', '館長')
		expect(hall.groupTank.fish.length).toBeGreaterThanOrEqual(6)
		expect(hall.memberTanks.length).toBeGreaterThanOrEqual(3)
		expect(hall.memberTanks[0]!.isMe).toBe(true)
		const afterFeed = store.feedGroupTank('me', '館長')
		expect(afterFeed.groupTank.totalFeeds).toBe(1)
	})
})

describe('aquarium client bundle', () => {
	it('contains valid client JS markers without unescaped template interpolation', () => {
		expect(AQUARIUM_CLIENT_JS).toContain('__AQUARIUM_CTRL__')
		expect(AQUARIUM_CLIENT_JS).toContain('createFishMesh')
		expect(AQUARIUM_CLIENT_JS).toContain('createBaroqueAquariumHall')
		expect(AQUARIUM_CLIENT_JS).toContain('poseidonCenterGroup')
		expect(AQUARIUM_CLIENT_JS).toContain('rebuildMemberPedestals')
		expect(AQUARIUM_CLIENT_JS).toContain('scrubMaskTex')
		expect(AQUARIUM_CLIENT_JS).toContain('/api/arcade/aquarium/action')
		expect(AQUARIUM_CLIENT_JS).not.toContain('${')
		expect(AQUARIUM_CLIENT_JS).not.toContain('`')
	})

	it('keeps String.raw modules free of interpolation, parses cleanly, and exposes HDR/sync symbols without manual light toggle', () => {
		for (const bundle of [
			AQUARIUM_SHADERS_JS,
			AQUARIUM_JELLY_JS,
			AQUARIUM_HALL_JS,
			AQUARIUM_CLIENT_JS,
		]) {
			expect(bundle).not.toContain('${')
			expect(bundle).not.toContain('`')
		}
		expect(() => new Function(AQUARIUM_CLIENT_JS)).not.toThrow()

		expect(AQUARIUM_CLIENT_JS).toContain('createAquariumShaders')
		expect(AQUARIUM_CLIENT_JS).toContain('createAquariumTimeSync')
		expect(AQUARIUM_CLIENT_JS).toContain('addFishSwimPatch')
		expect(AQUARIUM_CLIENT_JS).toContain('addWorldCausticsPatch')
		expect(AQUARIUM_CLIENT_JS).toContain('hdrPipeline')
		expect(AQUARIUM_CLIENT_JS).toContain('HdrAquariumPipeline')
		expect(AQUARIUM_CLIENT_JS).toContain('aq-macro-btn')
		expect(AQUARIUM_CLIENT_JS).not.toContain('aq-light-btn')

		const arcadeHtml = readFileSync(resolve(process.cwd(), 'src/cli/h5-arcade.ts'), 'utf8')
		expect(arcadeHtml).toContain('id="aq-macro-btn"')
		expect(arcadeHtml).not.toContain('aq-light-btn')
	})

	it('avoids top-level identifier collisions with h5-arcade.ts global <script> declarations', () => {
		const html = renderArcadeHtml()
		const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/)
		expect(scriptMatch).toBeTruthy()
		const arcadeScript = scriptMatch![1]

		expect(() => new Function(arcadeScript + '\n' + AQUARIUM_CLIENT_JS)).not.toThrow()
		expect(
			() =>
				new Function(
					'const $ = (id) => null; const api = {}; let state = null;\n' + AQUARIUM_CLIENT_JS,
				),
		).not.toThrow()

		const declLines = arcadeScript
			.split('\n')
			.filter((l) => /^(const|let|var|function|async function)\s+[A-Za-z_$]/.test(l))
			.map((l) => {
				if (l.startsWith('function ') || l.startsWith('async function ')) {
					const name = l.match(/(?:async\s+)?function\s+([A-Za-z0-9_$]+)/)?.[1]
					return `function ${name}() {}`
				}
				const m = l.match(/^(const|let|var)\s+([A-Za-z0-9_$]+)/)
				return m ? `${m[1]} ${m[2]} = undefined;` : ''
			})
			.join('\n')

		const ctx = vm.createContext({
			window: {},
			document: {
				documentElement: { dataset: {} },
				getElementById: () => null,
				querySelectorAll: () => [],
				createElement: () => ({ style: {}, dataset: {}, appendChild: () => {} }),
				body: { appendChild: () => {} },
			},
			location: {
				hash: '',
				search: '',
				hostname: 'localhost',
				protocol: 'http:',
				host: 'localhost:8787',
			},
			localStorage: { getItem: () => null, setItem: () => {} },
			navigator: {},
			matchMedia: () => ({ matches: false }),
			addEventListener: () => {},
			URLSearchParams,
			console,
			setTimeout,
			clearTimeout,
			setInterval,
			clearInterval,
			performance,
			Math,
			Date,
			JSON,
			Set,
			Map,
			Promise,
		})
		ctx.window = ctx
		expect(() => {
			vm.runInContext(declLines, ctx)
			vm.runInContext(AQUARIUM_CLIENT_JS, ctx)
		}).not.toThrow()
	})

	it('normalizes malformed/alias TIME_STAGES in luckytalk_island_v1, produces finite interpolation, and cleans up listeners on dispose', () => {
		const storageMap = new Map<string, string>()
		const listeners = new Map<string, Set<(ev: unknown) => void>>()
		const fakeWindow: {
			__ISLAND_EVENTS__: unknown
			addEventListener: (type: string, fn: (ev: unknown) => void) => void
			removeEventListener: (type: string, fn: (ev: unknown) => void) => void
			dispatchEvent: (ev: { type: string; [k: string]: unknown }) => boolean
		} = {
			__ISLAND_EVENTS__: null,
			addEventListener(type, fn) {
				if (!listeners.has(type)) listeners.set(type, new Set())
				listeners.get(type)!.add(fn)
			},
			removeEventListener(type, fn) {
				listeners.get(type)?.delete(fn)
			},
			dispatchEvent(ev) {
				for (const fn of listeners.get(ev.type) || []) fn(ev)
				return true
			},
		}
		const fakeStorage = {
			getItem: (k: string) => (storageMap.has(k) ? storageMap.get(k)! : null),
			setItem: (k: string, v: string) => storageMap.set(k, String(v)),
		}
		const bcInstances: Array<{ closed: boolean }> = []
		class FakeBroadcastChannel {
			onmessage: ((ev: unknown) => void) | null = null
			closed = false
			constructor() {
				bcInstances.push(this)
			}
			close() {
				this.closed = true
			}
		}

		const createAquariumTimeSync = new Function(
			'window',
			'localStorage',
			'BroadcastChannel',
			AQUARIUM_SHADERS_JS + '\nreturn createAquariumTimeSync;',
		)(fakeWindow, fakeStorage, FakeBroadcastChannel) as () => {
			getTargetStage: () => string
			refreshFromStorage: () => string
			step: (dt: number, reducedMotion: boolean) => Record<string, unknown>
			dispose: () => void
		}

		const assertAllFinite = (val: unknown): void => {
			if (typeof val === 'number') {
				expect(Number.isFinite(val)).toBe(true)
			} else if (Array.isArray(val)) {
				for (const item of val) assertAllFinite(item)
			} else if (val && typeof val === 'object') {
				for (const v of Object.values(val)) assertAllFinite(v)
			}
		}

		const cases: Array<[string, string]> = [
			['{bad json', 'day'],
			['', 'day'],
			[JSON.stringify({ coins: 100 }), 'day'],
			[JSON.stringify({ timeStage: 'sunset' }), 'dusk'],
			[JSON.stringify({ timeStage: 'moon' }), 'night'],
			[JSON.stringify({ timeStage: 'DAY' }), 'day'],
			[JSON.stringify({ timeStage: 'midnight' }), 'day'],
		]

		for (const [raw, expectedStage] of cases) {
			storageMap.set('luckytalk_island_v1', raw)
			const ts = createAquariumTimeSync()
			expect(ts.getTargetStage()).toBe(expectedStage)
			assertAllFinite(ts.step(0, false))
			assertAllFinite(ts.step(10, false))
			assertAllFinite(ts.step(0.016, true))
			ts.dispose()
		}

		const islandHandlers = new Map<string, Set<(payload: unknown) => void>>()
		const islandEvents = {
			on(evt: string, fn: (payload: unknown) => void) {
				if (!islandHandlers.has(evt)) islandHandlers.set(evt, new Set())
				islandHandlers.get(evt)!.add(fn)
				return () => islandHandlers.get(evt)?.delete(fn)
			},
			emit(evt: string, payload: unknown) {
				for (const fn of islandHandlers.get(evt) || []) fn(payload)
			},
		}

		storageMap.set('luckytalk_island_v1', JSON.stringify({ timeStage: 'day' }))
		fakeWindow.__ISLAND_EVENTS__ = islandEvents
		const ts = createAquariumTimeSync()

		islandEvents.emit('time:change', { stage: { id: 'dusk' } })
		expect(ts.getTargetStage()).toBe('dusk')

		fakeWindow.dispatchEvent({ type: 'luckytalk:island-time', detail: { stage: { id: 'night' } } })
		expect(ts.getTargetStage()).toBe('night')

		storageMap.set('luckytalk_island_v1', JSON.stringify({ timeStage: 'sunset' }))
		fakeWindow.dispatchEvent({
			type: 'storage',
			key: 'luckytalk_island_v1',
			newValue: JSON.stringify({ timeStage: 'sunset' }),
		})
		expect(ts.getTargetStage()).toBe('dusk')

		ts.dispose()
		expect(listeners.get('luckytalk:island-time')?.size ?? 0).toBe(0)
		expect(listeners.get('storage')?.size ?? 0).toBe(0)
		expect(islandHandlers.get('time:change')?.size ?? 0).toBe(0)
		expect(bcInstances[bcInstances.length - 1]!.closed).toBe(true)
	})

	it('long-tentacle jellyfish: tentacles never stretch, stay inside the tank and trail the bell', () => {
		const createJellySim = new Function(AQUARIUM_JELLY_JS + '\nreturn createJellySim')()
		const th = Math.PI - Math.PI / 3 + 0.12
		const r = 13.72 + 1.45
		const b = { rMin: 13.86, rMax: 18.1, yMin: 0.4, yMax: 8, thMin: 2.12, thMax: 4.17 }
		const sim = createJellySim({
			x: Math.sin(th) * r,
			y: 5.75,
			z: Math.cos(th) * r,
			R: 0.55,
			seed: 1.3,
			bounds: b,
		})
		expect(sim.chains.length).toBe(28)
		const longest = Math.max(...sim.chains.map((c: any) => c.seg * (c.n - 1)))
		expect(longest).toBeGreaterThan(4)
		let bellMin = 1
		let bellMax = 0
		let yMin = 99
		let yMax = 0
		for (let i = 0; i < 1500; i++) {
			// 中途塞一次卡頓與壞值，模擬切換分頁回來
			sim.step(i === 700 ? 9 : i === 800 ? NaN : 1 / 60)
			bellMin = Math.min(bellMin, sim.bell)
			bellMax = Math.max(bellMax, sim.bell)
			yMin = Math.min(yMin, sim.pos[1])
			yMax = Math.max(yMax, sim.pos[1])
			if (i % 50) continue
			for (const c of sim.chains)
				for (let k = 1; k < c.n; k++) {
					const [x, y, z] = c.p.slice(k * 3, k * 3 + 3)
					const [px, py, pz] = c.p.slice(k * 3 - 3, k * 3)
					expect(Math.abs(Math.hypot(x - px, y - py, z - pz) / c.seg - 1)).toBeLessThan(0.01)
					expect(Math.hypot(x, z)).toBeGreaterThan(13.72)
					expect(Math.hypot(x, z)).toBeLessThan(18.3)
					expect(y).toBeGreaterThan(0.35)
				}
		}
		expect(bellMin).toBeLessThan(0.1)
		expect(bellMax).toBeGreaterThan(0.7)
		expect(yMax - yMin).toBeGreaterThan(0.03)
		expect(yMax - yMin).toBeLessThan(1.4)
	})

	it('jellyfish water only starts behind the glass, also when the hall camera is outside its radius', () => {
		const glsl = new Function(AQUARIUM_JELLY_JS + '\nreturn JELLY_WATER_GLSL')() as string
		const body = glsl.slice(glsl.indexOf('float jwPath'), glsl.indexOf('vec3 jwAbsorb'))
		// 把這一小段 GLSL 轉成 JS 直接算
		const js = body
			.replace(/float jwPath\([^)]*\) \{/, '')
			.replace(/\}\s*$/, '')
			.replace('vec3 d = p - cam;', 'const d = [p[0] - cam[0], p[1] - cam[1], p[2] - cam[2]];')
			.replace(/float /g, 'let ')
			.replace(/(\w+)\.xz/g, '[$1[0], $1[2]]')
		const path = new Function(
			'cam',
			'p',
			'rGlass',
			`const dot = (a, b) => a[0] * b[0] + a[1] * b[1], { max, min, sqrt, exp } = Math
			const length = (v) => Math.hypot(...v), clamp = (x, a, b) => min(b, max(a, x))
			${js}`,
		) as (cam: number[], p: number[], r: number) => number
		const jelly = [0, 4, -15.2]
		const inside = path([0, 4, 13], jelly, 13.72)
		const outside = path([0, 4, 14.13], jelly, 13.72)
		expect(inside).toBeGreaterThan(1)
		expect(inside).toBeLessThan(1.6)
		expect(outside).toBeCloseTo(inside, 5)
		expect(path([0, 4, 0], [0, 4, -13], 13.72)).toBe(0)
	})

	it('hall camera stays in front of the jellyfish tank glass and its end walls at every angle', () => {
		const src = AQUARIUM_HALL_JS.replace(/\r\n/g, '\n')
		const start = src.indexOf('    const JWALL_THETA_START =')
		const fn = src.indexOf('const hallCamMaxR =')
		const end = src.indexOf('\n    }\n', fn) + 6
		expect(start).toBeGreaterThan(0)
		expect(fn).toBeGreaterThan(start)
		const { maxR, front, half } = new Function(
			src.slice(start, end) +
				'\nreturn { maxR: hallCamMaxR, front: JWALL_R_FRONT, half: JWALL_THETA_LEN / 2 }',
		)() as { maxR: (x: number, z: number) => number; front: number; half: number }
		for (let a = -Math.PI; a <= Math.PI; a += 0.01) {
			const r = maxR(Math.sin(a), Math.cos(a))
			const offTank = Math.PI - Math.abs(a) - half
			if (offTank < 0.1) expect(r).toBeLessThan(front - 0.3)
			expect(r).toBeLessThan(14.21)
		}
		// 預設視角（正對水母牆）不受影響
		expect(maxR(0, 1)).toBeGreaterThan(14.13)
	})

	it('lays every egg cluster on the substrate inside the glass and caps local breeding', () => {
		const src = AQUARIUM_CLIENT_JS.replace(/\r\n/g, '\n')
		const pick = (re: RegExp) => {
			const m = src.match(re)
			expect(m).not.toBeNull()
			return m![0]
		}
		const tankLine = pick(/const TANK_W = [^\n]+/)
		const subW = pick(/const SUB_INNER_W = [^\n]+/)
		const subD = pick(/const SUB_INNER_D = [^\n]+/)
		const start = src.indexOf('  const EGG_COLS =')
		const end = src.indexOf('\n  function rebuildPearlsAndEggs')
		expect(start).toBeGreaterThan(0)
		expect(end).toBeGreaterThan(start)
		const { spot, halfW, halfD } = new Function(
			[tankLine, subW, subD, src.slice(start, end)].join('\n') +
				'\nreturn { spot: eggClusterSpot, halfW: SUB_INNER_W / 2, halfD: SUB_INNER_D / 2 }',
		)() as {
			spot: (i: number) => { x: number; z: number; lift: number }
			halfW: number
			halfD: number
		}
		// 一叢 4 顆卵、半徑 0.048，叢心外擴約 0.08
		const reach = 0.08
		for (let i = 0; i < 60; i++) {
			const p = spot(i)
			expect(Math.abs(p.x) + reach).toBeLessThan(halfW)
			expect(p.z + reach).toBeLessThan(halfD)
			expect(p.z - reach).toBeGreaterThan(-halfD)
		}
		// 上限內的 10 叢各有自己的位置，不疊在一起
		const firstTen = new Set(Array.from({ length: 10 }, (_, i) => spot(i).x + ',' + spot(i).z))
		expect(firstTen.size).toBe(10)

		// 本機繁殖與伺服器同一上限；伺服器拒絕時不落回本機模擬
		expect(src).toContain('const MAX_EGGS_PER_TANK = ' + MAX_EGGS_PER_TANK)
		const breed = src.slice(
			src.indexOf("action.type === 'breed'"),
			src.indexOf("action.type === 'collect_pearl'"),
		)
		expect(breed).toContain('>= MAX_EGGS_PER_TANK')
		expect(src).toContain('data.ok === false')
	})

	it('keeps String.raw templates safe and loads zero external 3D models or raster textures', () => {
		const rawFiles = [
			'src/cli/h5-aquarium-shaders.ts',
			'src/cli/h5-aquarium-hall.ts',
			'src/cli/h5-aquarium-jelly.ts',
			'src/cli/h5-aquarium-client.ts',
			'src/cli/h5-island-client.ts',
		]
		for (const rel of rawFiles) {
			const src = readFileSync(resolve(process.cwd(), rel), 'utf8')
			const marker = 'String.raw`'
			let idx = 0
			let count = 0
			while (true) {
				const start = src.indexOf(marker, idx)
				if (start < 0) break
				const end = src.indexOf('`', start + marker.length)
				expect(end).toBeGreaterThan(start)
				const body = src.slice(start + marker.length, end)
				expect(body).not.toContain('${')
				count++
				idx = end + 1
			}
			expect(count).toBeGreaterThan(0)
		}

		const extAssetRe = /\.(?:glb|gltf|png|jpg|jpeg|webp|ktx2|basis|hdr|exr|dds)\b/i
		expect(extAssetRe.test(AQUARIUM_CLIENT_JS)).toBe(false)

		const html = renderArcadeHtml()
		const aqStart = html.indexOf('id="p-aquarium"')
		const aqEnd = html.indexOf('</section>', aqStart)
		expect(aqStart).toBeGreaterThan(-1)
		expect(extAssetRe.test(html.slice(aqStart, aqEnd))).toBe(false)
	})

	it('ships valid Binary glTF Poseidon model asset and wires transparent dome, close-up inspect, and multiplayer sync', () => {
		const binPath = resolve(import.meta.dirname, '../../assets/aquarium/poseidon.bin')
		const buf = readFileSync(binPath)
		expect(buf.byteLength).toBeGreaterThan(100_000)
		expect(buf.subarray(0, 4).toString('utf8')).toBe('glTF')
		expect(AQUARIUM_CLIENT_JS).toContain('/api/arcade/assets/aquarium/poseidon')
		expect(AQUARIUM_CLIENT_JS).toContain('skyDomeMat')
		expect(AQUARIUM_CLIENT_JS).toContain('glassDomeMat')
		expect(AQUARIUM_CLIENT_JS).toContain('ringInspectMode')
		expect(AQUARIUM_CLIENT_JS).toContain('upsertRemotePlayer')
		expect(AQUARIUM_CLIENT_JS).toContain('aquarium/sync')
		expect(AQUARIUM_CLIENT_JS).toContain('PCFSoftShadowMap')
		expect(AQUARIUM_CLIENT_JS).toContain('hallMoteMat')
		expect(AQUARIUM_CLIENT_JS).toContain('addBaroqueFloorPatch')
		expect(AQUARIUM_CLIENT_JS).toContain('addHallArchPatch')
		expect(AQUARIUM_CLIENT_JS).toContain('addSubmergedStatuePatch')
		expect(AQUARIUM_CLIENT_JS).toContain('makeWaterSurfaceMat')
	})

	it('executes createAquariumShaders, shader patches, and createBaroqueAquariumHall without ReferenceError', async () => {
		const THREE = (await import('three' as string)) as Record<string, any>
		const mockCtx2d = () => ({
			fillStyle: '',
			strokeStyle: '',
			lineWidth: 1,
			fillRect() {},
			strokeRect() {},
			beginPath() {},
			closePath() {},
			moveTo() {},
			lineTo() {},
			arc() {},
			fill() {},
			stroke() {},
			getImageData: (_x: number, _y: number, w: number, h: number) => ({
				data: new Uint8ClampedArray(w * h * 4),
			}),
		})
		const makeEl = (tag: string) => ({
			tagName: tag,
			width: 512,
			height: 512,
			style: {},
			className: '',
			classList: { contains: () => false, add: () => {}, remove: () => {} },
			dataset: {},
			getContext: () => mockCtx2d(),
			appendChild: () => {},
			addEventListener: () => {},
			removeEventListener: () => {},
		})
		const mockDoc = { createElement: (tag: string) => makeEl(tag) }
		const mockRenderer = {
			capabilities: { isWebGL2: true, maxSamples: 4, getMaxAnisotropy: () => 8 },
			extensions: { has: () => true },
			getPixelRatio: () => 2,
			setRenderTarget() {},
			render() {},
			setSize() {},
		}
		const THREE_TEST: Record<string, unknown> = { ...THREE }
		THREE_TEST.PMREMGenerator = class {
			fromScene() {
				return { texture: { userData: {} }, dispose() {} }
			}
			dispose() {}
		}
		THREE_TEST.WebGLRenderTarget = class {
			width: number
			height: number
			texture = { userData: {} }
			constructor(w: number, h: number) {
				this.width = w
				this.height = h
			}
			setSize(w: number, h: number) {
				this.width = w
				this.height = h
			}
			dispose() {}
		}

		const factory = new Function(
			'document',
			'window',
			'localStorage',
			'BroadcastChannel',
			AQUARIUM_SHADERS_JS +
				'\n' +
				ISLAND_SCULPT_JS +
				'\n' +
				AQUARIUM_JELLY_JS +
				'\n' +
				AQUARIUM_HALL_JS +
				'\nreturn { createAquariumShaders, createAquariumTimeSync, createBaroqueAquariumHall };',
		)
		const { createAquariumShaders, createAquariumTimeSync, createBaroqueAquariumHall } = factory(
			mockDoc,
			{
				addEventListener: () => {},
				removeEventListener: () => {},
				matchMedia: () => ({ matches: false }),
			},
			{ getItem: () => null, setItem: () => {} },
			undefined,
		) as {
			createAquariumShaders: (
				t: unknown,
				r: unknown,
			) => {
				hdrPipeline: unknown
				patches: {
					addTriplanarDetailPatch: (m: unknown, k: string) => void
					addWorldCausticsPatch: (m: unknown, k: string, u: unknown) => void
					addBaroqueFloorPatch: (m: unknown, k: string, u: unknown) => void
					addHallArchPatch: (m: unknown, k: string, u: unknown, o: unknown) => void
					addSubmergedStatuePatch: (m: unknown, k: string, u: unknown, o: unknown) => void
					makeWaterSurfaceMat: (
						t: unknown,
						u: unknown,
						o: unknown,
					) => { onBeforeCompile: (sh: unknown, r: unknown) => void }
					addPlantSwayPatch: (m: unknown, k: string) => void
					addFishSwimPatch: (m: unknown, k: string, u: unknown) => void
					makeGlassFresnelMat: (
						t: unknown,
						o: unknown,
					) => { onBeforeCompile: (sh: unknown, r: unknown) => void }
				}
				causticUniforms: unknown
				dispose: () => void
			}
			createAquariumTimeSync: () => { dispose: () => void }
			createBaroqueAquariumHall: (
				t: unknown,
				o: unknown,
			) => {
				updateAndRender: (r: unknown, t: number, dt: number, w: number, h: number) => void
				dispose: () => void
			}
		}

		const shaders = createAquariumShaders(THREE_TEST, mockRenderer)
		const ts = createAquariumTimeSync()

		const stdMat = new THREE.MeshStandardMaterial()
		shaders.patches.addTriplanarDetailPatch(stdMat, 'tri_reg')
		shaders.patches.addWorldCausticsPatch(stdMat, 'caust_reg', shaders.causticUniforms)
		const stdSh = {
			uniforms: {},
			vertexShader: THREE.ShaderLib.standard.vertexShader,
			fragmentShader: THREE.ShaderLib.standard.fragmentShader,
		}
		stdMat.onBeforeCompile(stdSh, mockRenderer)

		for (const patchFn of [
			(m: unknown) => shaders.patches.addBaroqueFloorPatch(m, 'floor_reg', {}),
			(m: unknown) =>
				shaders.patches.addHallArchPatch(m, 'arch_reg', {}, { ashlar: 1, creviceMode: 'wall' }),
			(m: unknown) =>
				shaders.patches.addSubmergedStatuePatch(m, 'statue_reg', shaders.causticUniforms, {
					waterLineY: 2.64,
				}),
		]) {
			const m = new THREE.MeshStandardMaterial()
			patchFn(m)
			const sh = {
				uniforms: {},
				vertexShader: THREE.ShaderLib.standard.vertexShader,
				fragmentShader: THREE.ShaderLib.standard.fragmentShader,
			}
			m.onBeforeCompile(sh, mockRenderer)
		}

		const glassMat = shaders.patches.makeGlassFresnelMat(THREE_TEST, { key: 'glass_reg' })
		const physSh = {
			uniforms: {},
			vertexShader: THREE.ShaderLib.physical.vertexShader,
			fragmentShader: THREE.ShaderLib.physical.fragmentShader,
		}
		glassMat.onBeforeCompile(physSh, mockRenderer)

		const waterMat = shaders.patches.makeWaterSurfaceMat(THREE_TEST, shaders.causticUniforms, {
			key: 'water_reg',
		})
		const waterSh = {
			uniforms: {},
			vertexShader: THREE.ShaderLib.standard.vertexShader,
			fragmentShader: THREE.ShaderLib.standard.fragmentShader,
		}
		waterMat.onBeforeCompile(waterSh, mockRenderer)

		const hall = createBaroqueAquariumHall(THREE_TEST, {
			shaders,
			timeSync: ts,
			createFishMesh: () => ({
				group: new THREE.Group(),
				tailPivot: new THREE.Group(),
				finL: new THREE.Mesh(),
				finR: new THREE.Mesh(),
				speciesId: 'neon_tetra',
				swimUniforms: { uSwimPhase: { value: 0 }, uSwimAmp: { value: 1 } },
			}),
			isHallMode: () => true,
			labelsHost: makeEl('div'),
			domCanvas: makeEl('canvas'),
		})
		hall.updateAndRender(mockRenderer, 1.0, 0.016, 800, 500)
		hall.dispose()
		ts.dispose()
		shaders.dispose()
	})

	it('wires upgraded fish scale/fin-ray shaders, species markings, decor, and sunken Aegean reef diorama', () => {
		expect(AQUARIUM_SHADERS_JS).toContain('uFishKind')
		expect(AQUARIUM_SHADERS_JS).toContain('uScaleSheen')
		expect(AQUARIUM_SHADERS_JS).toContain('roughnessmap_fragment')
		expect(AQUARIUM_CLIENT_JS).toContain('buildPectoralFinGeo')
		expect(AQUARIUM_CLIENT_JS).toContain('getSpeciesColorFn')
		expect(AQUARIUM_CLIENT_JS).toContain('fish_fin_v1')
		expect(AQUARIUM_CLIENT_JS).toContain('coralForkMat')
		expect(AQUARIUM_CLIENT_JS).toContain('anemoneBaseMat')
		expect(AQUARIUM_HALL_JS).toContain('makeFlutedDrumGeo')
		expect(AQUARIUM_HALL_JS).toContain('hallAmphoraGeo')
		expect(AQUARIUM_HALL_JS).toContain('makeBrainGeo')
		expect(AQUARIUM_HALL_JS).toContain('hall_kelp_sway_v1')
		expect(AQUARIUM_HALL_JS).toContain('hall_anemone_sway_v1')
		expect(AQUARIUM_SHADERS_JS).toContain('addMarbleColumnPatch')
		expect(AQUARIUM_SHADERS_JS).toContain('hall_marble_column_v1')
		expect(AQUARIUM_SHADERS_JS).toContain('aFluteDepth')
		expect(AQUARIUM_HALL_JS).toContain('columnShaftMat')
		expect(AQUARIUM_HALL_JS).toContain('hallColumns')
		expect(AQUARIUM_HALL_JS).toContain('makeColFadeMat')
		expect(AQUARIUM_SHADERS_JS).toContain('fetchCachedAquariumAsset')
		expect(AQUARIUM_SHADERS_JS).toContain('lt-aquarium-assets-v3')
		expect(AQUARIUM_HALL_JS).toContain('portalHitMesh')
		expect(AQUARIUM_HALL_JS).toContain('onExitToIsland')
		expect(AQUARIUM_HALL_JS).toContain('poseidonRevealT')
		const html = renderArcadeHtml()
		expect(html).toContain('aq-ld-fill')
		expect(html).toContain('aq-hall-exit-btn')
		expect(html).toContain('arcade-veil')
		expect(html).toContain('isl-loading')
		expect(html).toContain('race-loading')
		expect(html).toContain('tet-loading')
		expect(html).toContain('metal-loading')
		expect(html).toContain('__ARCADE_VEIL__')
		for (const plate of ['isl_far', 'isl_me_tall', 'aq_far', 'aq_orange_tall'])
			expect(html).toContain(`/api/arcade/assets/veil/${plate}?v=`)
		expect(html).not.toMatch(/class="vs[^>]*>\s*<svg/)
		expect(html).not.toMatch(/__\w*VEIL_SCENE\w*__/)
		expect(html).toContain('av-race-streaks')
		expect(html).toContain('av-tet-eq')
		expect(html).toContain('av-metal-radar')
		expect(AQUARIUM_CLIENT_JS).toContain('spawnSurfaceRipple')
		expect(AQUARIUM_CLIENT_JS).toContain('spawnBurstDroplets')
		expect(AQUARIUM_HALL_JS).toContain('spawnHallRipple')
		expect(AQUARIUM_HALL_JS).toContain('spawnHallDroplets')
		expect(AQUARIUM_HALL_JS).toContain('POSEIDON_WATERLINE_CIRCLES')
		expect(AQUARIUM_HALL_JS).toContain('aqRipStatueD')
		expect(AQUARIUM_SHADERS_JS).toContain('uStatueContours')
		expect(AQUARIUM_SHADERS_JS).toContain('aqStatueSdf')
		expect(AQUARIUM_SHADERS_JS).toContain('aqDynWL')
		expect(AQUARIUM_HALL_JS).toContain('hallNpcs')
	})

	it('registers every aquarium client assetId in h5-arcade.ts, ships non-empty files, and documents CC0 licenses', () => {
		const clientTexIds = Array.from(AQUARIUM_SHADERS_JS.matchAll(/'(tex-[a-z0-9-]+)'/g)).map(
			(m) => m[1]!,
		)
		const literalEndpointIds = Array.from(
			AQUARIUM_CLIENT_JS.matchAll(/\/api\/arcade\/assets\/aquarium\/([a-z0-9-]+)/g),
		).map((m) => m[1]!)
		const referencedAssetIds = Array.from(new Set([...clientTexIds, ...literalEndpointIds]))
		expect(referencedAssetIds.length).toBeGreaterThanOrEqual(13)

		const arcadeSrc = readFileSync(resolve(process.cwd(), 'src/cli/h5-arcade.ts'), 'utf8')
		const mapBlockMatch = arcadeSrc.match(
			/const AQUARIUM_ASSET_FILES = new Map<string, \{ file: string; contentType: string \}>\(\[([\s\S]*?)\]\)/,
		)
		expect(mapBlockMatch).toBeTruthy()
		const registered = new Map<string, string>()
		for (const m of mapBlockMatch![1]!.matchAll(
			/\[\s*'([a-z0-9-]+)'\s*,\s*\{\s*file:\s*'([^']+)'/g,
		)) {
			registered.set(m[1]!, m[2]!)
		}

		const licensesMd = readFileSync(resolve(process.cwd(), 'assets/aquarium/LICENSES.md'), 'utf8')
		expect(licensesMd).toContain('CC0')

		for (const assetId of referencedAssetIds) {
			const fileName = registered.get(assetId)
			expect(fileName, `missing AQUARIUM_ASSET_FILES entry for ${assetId}`).toBeTruthy()
			const filePath = resolve(process.cwd(), 'assets/aquarium', fileName!)
			expect(statSync(filePath).size, `empty asset file ${fileName}`).toBeGreaterThan(0)
			expect(licensesMd, `missing ${assetId} in LICENSES.md`).toContain(assetId)
			expect(licensesMd, `missing ${fileName} in LICENSES.md`).toContain(fileName!)
			if (assetId !== 'poseidon') {
				const rowMatch = licensesMd.split(/\r?\n/).find((line) => line.includes(`\`${fileName!}\``))
				expect(rowMatch, `missing inventory row for ${fileName}`).toBeTruthy()
				expect(rowMatch!).toMatch(/https:\/\//)
				expect(rowMatch!).toContain('CC0')
			}
		}
	})

	it('exposes upgraded PBR textures, bindPbrMaps, fish/plant shader uniforms, and extended createFishMesh hall lifecycle', async () => {
		const THREE = (await import('three' as string)) as Record<string, any>
		const mockCtx2d = () => ({
			fillStyle: '',
			strokeStyle: '',
			lineWidth: 1,
			fillRect() {},
			strokeRect() {},
			beginPath() {},
			closePath() {},
			moveTo() {},
			lineTo() {},
			arc() {},
			fill() {},
			stroke() {},
			getImageData: (_x: number, _y: number, w: number, h: number) => ({
				data: new Uint8ClampedArray(w * h * 4),
			}),
		})
		const makeEl = (tag: string) => ({
			tagName: tag,
			width: 512,
			height: 512,
			style: {},
			className: '',
			classList: { contains: () => false, add: () => {}, remove: () => {} },
			dataset: {},
			innerHTML: '',
			getContext: () => mockCtx2d(),
			appendChild: () => {},
			addEventListener: () => {},
			removeEventListener: () => {},
		})
		const mockDoc = { createElement: (tag: string) => makeEl(tag) }
		const mockRenderer = {
			capabilities: { isWebGL2: true, maxSamples: 4, getMaxAnisotropy: () => 8 },
			extensions: { has: () => true },
			getPixelRatio: () => 2,
			setRenderTarget() {},
			render() {},
			setSize() {},
		}
		const THREE_TEST: Record<string, unknown> = { ...THREE }
		THREE_TEST.PMREMGenerator = class {
			fromScene() {
				return { texture: { userData: {} }, dispose() {} }
			}
			dispose() {}
		}
		THREE_TEST.WebGLRenderTarget = class {
			width: number
			height: number
			texture = { userData: {} }
			constructor(w: number, h: number) {
				this.width = w
				this.height = h
			}
			setSize(w: number, h: number) {
				this.width = w
				this.height = h
			}
			dispose() {}
		}

		const storageMap = new Map<string, string>([
			['luckytalk_island_v1', JSON.stringify({ timeStage: 'dusk' })],
		])
		const factory = new Function(
			'document',
			'window',
			'localStorage',
			'BroadcastChannel',
			AQUARIUM_SHADERS_JS +
				'\n' +
				ISLAND_SCULPT_JS +
				'\n' +
				AQUARIUM_JELLY_JS +
				'\n' +
				AQUARIUM_HALL_JS +
				'\nreturn { createAquariumShaders, createAquariumTimeSync, createBaroqueAquariumHall };',
		)
		const { createAquariumShaders, createAquariumTimeSync, createBaroqueAquariumHall } = factory(
			mockDoc,
			{
				addEventListener: () => {},
				removeEventListener: () => {},
				matchMedia: () => ({ matches: false }),
			},
			{
				getItem: (k: string) => storageMap.get(k) ?? null,
				setItem: (k: string, v: string) => storageMap.set(k, String(v)),
			},
			undefined,
		) as {
			createAquariumShaders: (t: unknown, r: unknown) => Record<string, any>
			createAquariumTimeSync: () => Record<string, any>
			createBaroqueAquariumHall: (t: unknown, o: unknown) => Record<string, any>
		}

		const shaders = createAquariumShaders(THREE_TEST, mockRenderer)
		for (const key of [
			'terracotta',
			'coral',
			'tableCoral',
			'brainCoral',
			'kelp',
			'clam',
			'anemone',
			'driftwood',
			'seiryu',
			'sand',
		]) {
			const texSet = shaders.textures[key]
			expect(texSet, `missing texture set ${key}`).toBeTruthy()
			expect(texSet.map).toBeTruthy()
			expect(texSet.normalMap).toBeTruthy()
			expect(texSet.roughnessMap).toBeTruthy()
		}

		const boundMat = new THREE.MeshStandardMaterial({ roughness: 0.42 })
		shaders.bindPbrMaps(boundMat, 'terracotta', { normalScale: 0.85 })
		expect(boundMat.map).toBe(shaders.textures.terracotta.map)
		expect(boundMat.normalMap).toBe(shaders.textures.terracotta.normalMap)
		expect(boundMat.roughnessMap).toBe(shaders.textures.terracotta.roughnessMap)
		expect(boundMat.roughness).toBe(1.0)
		expect(boundMat.normalScale.x).toBeCloseTo(0.85, 4)

		const keepRoughMat = new THREE.MeshStandardMaterial({ roughness: 0.37 })
		shaders.bindPbrMaps(keepRoughMat, 'coral', { keepRoughness: true })
		expect(keepRoughMat.roughness).toBeCloseTo(0.37, 4)

		const fishMat = new THREE.MeshStandardMaterial()
		const fishUniforms = {
			uSwimPhase: { value: 1.2 },
			uSwimAmp: { value: 1.0 },
			uFishKind: { value: 2.0 },
			uFishLen: { value: 0.42 },
			uTailFreqScale: { value: 1.24 },
		}
		shaders.patches.addFishSwimPatch(fishMat, 'fish_contract_test', fishUniforms)
		const fishSh = {
			uniforms: {} as Record<string, { value: unknown }>,
			vertexShader: THREE.ShaderLib.standard.vertexShader,
			fragmentShader: THREE.ShaderLib.standard.fragmentShader,
		}
		fishMat.onBeforeCompile(fishSh, mockRenderer)
		expect(fishSh.uniforms.uFishLen.value).toBeCloseTo(0.42, 4)
		expect(fishSh.uniforms.uTailFreqScale.value).toBeCloseTo(1.24, 4)
		expect(fishSh.vertexShader).toContain('uFishLen')
		expect(fishSh.vertexShader).toContain('uTailFreqScale')
		expect(fishSh.vertexShader).toContain('step(uFishKind, 1.49)')

		const plantMat = new THREE.MeshStandardMaterial()
		const flowVec = new THREE.Vector2(0.0, 1.0)
		shaders.patches.addPlantSwayPatch(plantMat, 'plant_contract_test', {
			uFlowDir: { value: flowVec },
			uFlowStrength: { value: 0.4 },
			uTurbulence: { value: 1.3 },
		})
		shaders.patches.addWorldCausticsPatch(
			plantMat,
			'plant_caust_stack_test',
			shaders.causticUniforms,
			{
				waterLineY: 2.66,
			},
		)
		const plantSh = {
			uniforms: {} as Record<string, { value: unknown }>,
			vertexShader: THREE.ShaderLib.standard.vertexShader,
			fragmentShader: THREE.ShaderLib.standard.fragmentShader,
		}
		plantMat.onBeforeCompile(plantSh, mockRenderer)
		expect(plantSh.uniforms.uFlowDir.value).toBe(flowVec)
		expect(plantSh.vertexShader).toContain('uFlowDir')
		// Regression guard: stacking addPlantSwayPatch + addWorldCausticsPatch must not redefine uTime in GLSL
		const activeVertUtime = (plantSh.vertexShader as string)
			.split('\n')
			.filter((l: string) => /^\s*uniform\b.*\buTime\b/.test(l))
		const activeFragUtime = (plantSh.fragmentShader as string)
			.split('\n')
			.filter((l: string) => /^\s*uniform\b.*\buTime\b/.test(l))
		expect(activeVertUtime.length).toBeLessThanOrEqual(2)
		expect(
			plantSh.vertexShader.includes('#ifndef AQ_UTIME_UNIFORM') || activeVertUtime.length === 1,
		).toBe(true)
		expect(
			plantSh.fragmentShader.includes('#ifndef AQ_UTIME_UNIFORM') || activeFragUtime.length === 1,
		).toBe(true)

		const ts = createAquariumTimeSync()
		const hall = createBaroqueAquariumHall(THREE_TEST, {
			shaders,
			timeSync: ts,
			createFishMesh: (f: { speciesId?: string }) => ({
				group: new THREE.Group(),
				tailPivot: new THREE.Group(),
				finL: new THREE.Mesh(),
				finR: new THREE.Mesh(),
				pelvicL: new THREE.Mesh(),
				pelvicR: new THREE.Mesh(),
				speciesId: f?.speciesId || 'angelfish',
				swimUniforms: { uSwimPhase: { value: 0 }, uSwimAmp: { value: 1 } },
				finUniforms: { uSwimPhase: { value: 0 }, uSwimAmp: { value: 1 } },
				fishRadius: 0.16,
				fishLen: 0.38,
				fishHalfLen: 0.19,
				pecAttach: { zBase: 0.03, uRoot: 0.25, baseYaw: 0.55 },
				pelvicAttach: { zBase: 0.02, uRoot: 0.34, baseYaw: 0.35 },
				schooling: f?.speciesId === 'neon_tetra',
				preferredLayer: f?.speciesId === 'koi' ? 'low' : 'mid',
				baseSpeed: 0.95,
			}),
			isHallMode: () => true,
			labelsHost: makeEl('div'),
			domCanvas: makeEl('canvas'),
		})
		hall.syncGroupFish([
			{ id: 'f1', speciesId: 'neon_tetra', stage: 'adult' },
			{ id: 'f2', speciesId: 'angelfish', stage: 'adult' },
			{ id: 'f3', speciesId: 'koi', stage: 'adult' },
		])
		hall.setBubblerLv(3)
		hall.spawnGroupFeed()
		hall.updateAndRender(mockRenderer, 1.0, 0.016, 1440, 900)
		hall.updateAndRender(mockRenderer, 2.5, 0.016, 1440, 900)
		hall.dispose()
		boundMat.dispose()
		keepRoughMat.dispose()
		fishMat.dispose()
		plantMat.dispose()
		ts.dispose()
		shaders.dispose()
	})

	it('prevents ring fish from penetrating the scaled Poseidon GLB underwater sculpture footprint', async () => {
		const THREE = (await import('three' as string)) as Record<string, any>
		const { GLTFLoader } = (await import(
			'three/examples/jsm/loaders/GLTFLoader.js' as string
		)) as Record<string, any>

		const binPath = resolve(import.meta.dirname, '../../assets/aquarium/poseidon.bin')
		const buf = readFileSync(binPath)
		const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
		const prevSelf = (globalThis as Record<string, unknown>).self
		;(globalThis as Record<string, unknown>).self = globalThis
		const gltf = await new Promise<Record<string, any>>((res, rej) => {
			new GLTFLoader().parse(ab, '', res, rej)
		}).finally(() => {
			if (prevSelf === undefined) delete (globalThis as Record<string, unknown>).self
			else (globalThis as Record<string, unknown>).self = prevSelf
		})

		const root = gltf.scene || gltf.scenes[0]
		const pedNode = root.getObjectByName && root.getObjectByName('MarblePedestal')
		if (pedNode && pedNode.parent) pedNode.parent.remove(pedNode)
		const box = new THREE.Box3().setFromObject(root)
		const size = new THREE.Vector3()
		box.getSize(size)
		const s = size.y > 0.01 ? 7.45 / size.y : 1.0
		root.scale.setScalar(s)
		box.setFromObject(root)
		const center = new THREE.Vector3()
		box.getCenter(center)
		root.position.x -= center.x
		root.position.z -= center.z
		root.position.y += 0.68 + 0.02 - box.min.y
		root.updateMatrixWorld(true)

		const glbPts: Array<[number, number, number]> = []
		const v = new THREE.Vector3()
		root.traverse((obj: Record<string, any>) => {
			if (!obj.isMesh || !obj.geometry?.attributes?.position) return
			const pos = obj.geometry.attributes.position
			for (let i = 0; i < pos.count; i += 2) {
				v.fromBufferAttribute(pos, i).applyMatrix4(obj.matrixWorld)
				if (v.y >= 0.68 && v.y <= 2.68) {
					glbPts.push([v.x, v.y, v.z])
				}
			}
		})
		expect(glbPts.length).toBeGreaterThan(1000)

		const makeEl = (tag: string) => ({
			tagName: tag,
			width: 512,
			height: 512,
			style: {},
			className: '',
			classList: { contains: () => false, add: () => {}, remove: () => {} },
			dataset: {},
			innerHTML: '',
			getContext: () => ({
				fillStyle: '',
				strokeStyle: '',
				lineWidth: 1,
				fillRect() {},
				strokeRect() {},
				beginPath() {},
				closePath() {},
				moveTo() {},
				lineTo() {},
				arc() {},
				fill() {},
				stroke() {},
				getImageData: (_x: number, _y: number, w: number, h: number) => ({
					data: new Uint8ClampedArray(w * h * 4),
				}),
			}),
			appendChild: () => {},
			addEventListener: () => {},
			removeEventListener: () => {},
		})
		const mockRenderer = {
			capabilities: { isWebGL2: true, maxSamples: 4, getMaxAnisotropy: () => 8 },
			extensions: { has: () => true },
			getPixelRatio: () => 1,
			setRenderTarget() {},
			render() {},
			setSize() {},
		}
		const THREE_TEST: Record<string, unknown> = { ...THREE }
		THREE_TEST.PMREMGenerator = class {
			fromScene() {
				return { texture: { userData: {} }, dispose() {} }
			}
			dispose() {}
		}
		THREE_TEST.WebGLRenderTarget = class {
			width: number
			height: number
			texture = { userData: {} }
			constructor(w: number, h: number) {
				this.width = w
				this.height = h
			}
			setSize(w: number, h: number) {
				this.width = w
				this.height = h
			}
			dispose() {}
		}

		const factory = new Function(
			'document',
			'window',
			'localStorage',
			'BroadcastChannel',
			AQUARIUM_SHADERS_JS +
				'\n' +
				ISLAND_SCULPT_JS +
				'\n' +
				AQUARIUM_JELLY_JS +
				'\n' +
				AQUARIUM_HALL_JS +
				'\nreturn { createAquariumShaders, createAquariumTimeSync, createBaroqueAquariumHall };',
		)
		const { createAquariumShaders, createAquariumTimeSync, createBaroqueAquariumHall } = factory(
			{ createElement: makeEl },
			{
				addEventListener: () => {},
				removeEventListener: () => {},
				matchMedia: () => ({ matches: false }),
			},
			{ getItem: () => null, setItem: () => {} },
			undefined,
		) as Record<string, any>

		const shaders = createAquariumShaders(THREE_TEST, mockRenderer)
		const ts = createAquariumTimeSync()
		const trackedFish: Array<{
			speciesId: string
			fishRadius: number
			group: { position: { x: number; y: number; z: number } }
		}> = []

		const hall = createBaroqueAquariumHall(THREE_TEST, {
			shaders,
			timeSync: ts,
			createFishMesh: (f: { speciesId?: string }) => {
				const speciesId = f?.speciesId || 'treasure_dragon'
				const fishRadius = speciesId === 'treasure_dragon' ? 0.217 : 0.16
				const group = new THREE.Group()
				const entry = { speciesId, fishRadius, group }
				trackedFish.push(entry)
				return {
					group,
					tailPivot: new THREE.Group(),
					finL: new THREE.Mesh(),
					finR: new THREE.Mesh(),
					speciesId,
					swimUniforms: { uSwimPhase: { value: 0 }, uSwimAmp: { value: 1 } },
					fishRadius,
					fishLen: 0.8,
					fishHalfLen: 0.4,
					schooling: false,
					preferredLayer: 'mid',
					baseSpeed: 1.0,
				}
			},
			isHallMode: () => true,
			labelsHost: makeEl('div'),
			domCanvas: makeEl('canvas'),
		})

		hall.syncGroupFish(
			FISH_SPECIES.map((sp, i) => ({ id: `p_${i}`, speciesId: sp.id, stage: 'adult' })),
		)

		let worstPenetration: {
			frame: number
			speciesId: string
			dist: number
			radius: number
		} | null = null
		for (let f = 0; f < 180; f++) {
			if (f === 20) hall.spawnGroupFeed()
			hall.updateAndRender(mockRenderer, f * 0.016, 0.016, 1440, 900)
			for (const fish of trackedFish) {
				const { x, y, z } = fish.group.position
				if (Math.hypot(x, z) > 2.75) continue
				const effR = fish.fishRadius * 1.08
				for (let k = 0; k < glbPts.length; k++) {
					const gp = glbPts[k]!
					const d = Math.hypot(x - gp[0], y - gp[1], z - gp[2])
					if (d < effR) {
						if (!worstPenetration || d < worstPenetration.dist) {
							worstPenetration = { frame: f, speciesId: fish.speciesId, dist: d, radius: effR }
						}
					}
				}
			}
		}

		hall.dispose()
		ts.dispose()
		shaders.dispose()
		expect(worstPenetration).toBeNull()
	})
})
