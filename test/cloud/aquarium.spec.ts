import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import vm from 'node:vm'
import { describe, expect, it } from 'vitest'
import { renderArcadeHtml } from '../../src/cli/h5-arcade.js'
import { AQUARIUM_CLIENT_JS } from '../../src/cli/h5-aquarium-client.js'
import { AQUARIUM_HALL_JS } from '../../src/cli/h5-aquarium-hall.js'
import { AQUARIUM_SHADERS_JS } from '../../src/cli/h5-aquarium-shaders.js'
import {
	applyAquariumAction,
	AquariumStore,
	createDefaultProfile,
	DECOR_CATALOG,
	FISH_SPECIES,
	getActiveTank,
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
		for (const bundle of [AQUARIUM_SHADERS_JS, AQUARIUM_HALL_JS, AQUARIUM_CLIENT_JS]) {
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

	it('keeps String.raw templates safe and loads zero external 3D models or raster textures', () => {
		const rawFiles = [
			'src/cli/h5-aquarium-shaders.ts',
			'src/cli/h5-aquarium-hall.ts',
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
	})
})
