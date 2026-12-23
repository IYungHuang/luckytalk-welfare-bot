import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ISLAND_CLIENT_JS } from '../../src/cli/h5-island-client.js'

const ROOT = resolve(import.meta.dirname, '../..')
const ISLAND_TS_FILES = [
	'src/cli/h5-island-client.ts',
	'src/cli/h5-island-shaders.ts',
	'src/cli/h5-island-sculpt.ts',
	'src/cli/h5-island-cast.ts',
	'src/cli/h5-island-scenery.ts',
	'src/cli/h5-island-critters.ts',
	'src/cli/h5-island-landmarks.ts',
] as const
const ARCADE_TS_FILE = 'src/cli/h5-arcade.ts'

function extractStringRawLiterals(source: string): string[] {
	const blocks: string[] = []
	const needle = 'String.raw`'
	let idx = 0
	while (idx < source.length) {
		const start = source.indexOf(needle, idx)
		if (start === -1) break
		const contentStart = start + needle.length
		const end = source.indexOf('`', contentStart)
		if (end === -1) {
			blocks.push(source.slice(contentStart))
			break
		}
		blocks.push(source.slice(contentStart, end))
		idx = end + 1
	}
	return blocks
}

describe('lucky island 3D client & contracts', () => {
	it('ISLAND_CLIENT_JS parses cleanly via new Function with zero stray interpolations', () => {
		expect(ISLAND_CLIENT_JS.length).toBeGreaterThan(5000)
		expect(() => new Function(ISLAND_CLIENT_JS)).not.toThrow()
		expect(ISLAND_CLIENT_JS).not.toMatch(/\$\{/)
	})

	it('all island source modules exist, contain zero external model/bitmap assets, and keep String.raw free of ${...}', () => {
		for (const rel of ISLAND_TS_FILES) {
			const abs = resolve(ROOT, rel)
			expect(existsSync(abs), `${rel} should exist`).toBe(true)
			const raw = readFileSync(abs, 'utf8')
			expect(raw, `${rel} must not reference external 3D models or photo textures`).not.toMatch(
				/\.(glb|gltf|obj|png|jpe?g|webp)\b/i,
			)
			const rawLiterals = extractStringRawLiterals(raw)
			expect(rawLiterals.length, `${rel} should contain String.raw template(s)`).toBeGreaterThan(0)
			for (const block of rawLiterals) {
				expect(block, `${rel} String.raw block must not contain \${...}`).not.toMatch(/\$\{/)
			}
		}

		const arcadeRaw = readFileSync(resolve(ROOT, ARCADE_TS_FILE), 'utf8')
		// Boss 對決刻意使用 GLB：只豁免它素材路由的 content-type 判斷，其餘整檔仍禁止外部模型／照片
		const bossGlbContentType = "name.endsWith('.glb') ? 'model/gltf-binary'"
		expect(arcadeRaw.split(bossGlbContentType)).toHaveLength(2)
		expect(arcadeRaw.replace(bossGlbContentType, '')).not.toMatch(/\.(glb|gltf|obj|jpe?g|webp)\b/i)
		const islandHtmlStart = arcadeRaw.indexOf('<!-- 0. 3D 可互動幸運島 -->')
		const islandHtmlEnd = arcadeRaw.indexOf('<!-- 1. 井字棋', islandHtmlStart)
		expect(islandHtmlStart).toBeGreaterThan(-1)
		expect(islandHtmlEnd).toBeGreaterThan(islandHtmlStart)
		const islandHtmlSlice = arcadeRaw.slice(islandHtmlStart, islandHtmlEnd)
		expect(islandHtmlSlice).not.toMatch(/\.png\b/i)
	})

	it('preserves all 7 landmarks, 3 NPCs, 6 upgrades, DOM hooks, WS island/sync, and localStorage key', () => {
		const arcadeRaw = readFileSync(resolve(ROOT, ARCADE_TS_FILE), 'utf8')

		for (const id of ['rank', 'race', 'metal', 'tetris', 'boss', 'casual', 'welfare']) {
			expect(ISLAND_CLIENT_JS).toMatch(new RegExp(`id:\\s*'${id}'`))
		}
		for (const name of [
			'榮譽拱頂鐘樓',
			'城市競速工坊',
			'鋼鐵突擊哨站',
			'方塊魔法小屋',
			'休閒木格柵茶屋',
			'福委珍奶烘焙坊',
		]) {
			expect(ISLAND_CLIENT_JS).toContain(name)
		}

		for (const npc of ['小橘', '阿藍', '米粒']) {
			expect(ISLAND_CLIENT_JS).toContain(`'${npc}'`)
		}

		for (const upg of ['beach', 'lights', 'ferris', 'beam', 'yacht', 'fountain']) {
			expect(ISLAND_CLIENT_JS).toMatch(new RegExp(`id:\\s*'${upg}'`))
		}

		for (const domId of [
			'island-stage',
			'island-cv',
			'island-labels',
			'isl-loading',
			'isl-action',
			'island-shop',
			'isl-shop-list',
			'isl-coins',
			'isl-fish',
			'isl-bottles',
			'isl-time-btn',
			'isl-shop-btn',
			'isl-shop-close',
			'isl-emote-btn',
			'isl-reset-btn',
		]) {
			expect(arcadeRaw).toContain(`id="${domId}"`)
			expect(ISLAND_CLIENT_JS).toContain(domId)
		}

		for (const cls of ['isl-label', 'isl-badge', 'isl-tag', 'isl-bubble', 'isl-b-name']) {
			expect(arcadeRaw).toContain(`.${cls}`)
			expect(ISLAND_CLIENT_JS).toContain(cls)
		}

		expect(arcadeRaw).toContain("msg.type === 'island/sync'")
		expect(arcadeRaw).toContain('/api/arcade/assets/island.js')
		expect(ISLAND_CLIENT_JS).toContain("api.sendWs('island/sync'")
		expect(ISLAND_CLIENT_JS).toContain("msg.type !== 'island'")
		expect(ISLAND_CLIENT_JS).toContain("SAVE_KEY = 'luckytalk_island_v1'")
		expect(ISLAND_CLIENT_JS).toContain('window.__ARCADE_BRIDGE__')
	})

	it('enforces clay/papercraft shaders, HDR clamp guards, rainbow night hiding, and WebGLRenderer try/catch guard', () => {
		expect(ISLAND_CLIENT_JS).toContain('function patchClayMat')
		expect(ISLAND_CLIENT_JS).toContain('function patchPapercraftMat')
		expect(ISLAND_CLIENT_JS).toContain('customProgramCacheKey')
		expect(ISLAND_CLIENT_JS).toContain('outgoingLight = min(outgoingLight, vec3(48.0))')
		expect(ISLAND_CLIENT_JS).toContain('rainbowGroup.visible')
		expect(ISLAND_CLIENT_JS).toMatch(/try\s*\{[\s\S]{0,240}new THREE\.WebGLRenderer/)
		expect(ISLAND_CLIENT_JS).toContain('THREE.SRGBColorSpace')
		expect(ISLAND_CLIENT_JS).toContain('THREE.NoToneMapping')
		expect(ISLAND_CLIENT_JS).toContain('reducedMotion')
	})

	it('wires extensible registries and hook architecture cleanly in assembled ISLAND_CLIENT_JS', () => {
		expect(ISLAND_CLIENT_JS).toContain('LANDMARKS')
		expect(ISLAND_CLIENT_JS).toContain('registerLandmark')
		expect(ISLAND_CLIENT_JS).toMatch(/\b(UPGRADE_REGISTRY|UPGRADE_DEFS)\b/)
		expect(ISLAND_CLIENT_JS).toMatch(/\b(registerUpgrade|UPGRADE_REGISTRY)\b/)
		expect(ISLAND_CLIENT_JS).toContain('TIME_STAGES')
		expect(ISLAND_CLIENT_JS).toContain('TIME_KEYFRAMES')
		expect(ISLAND_CLIENT_JS).toContain('registerInteractiveProp')
		expect(ISLAND_CLIENT_JS).toMatch(/\b(islandEvents|onTimeStageChange)\b/)
	})

	it('keeps the full arched bridge across the big pond walkable and blocks both ponds open water', () => {
		const isWalkableMatch = ISLAND_CLIENT_JS.match(
			/const ISLAND_R = [\d.]+\s+const POND_X = [\d.]+, POND_Z = [\d.]+, POND_R = [\d.]+[\s\S]*?function isWalkable\(x, z\) \{[\s\S]*?\n  \}/,
		)
		expect(
			isWalkableMatch,
			'ISLAND_CLIENT_JS must define ISLAND_R, POND_*, and isWalkable',
		).toBeTruthy()
		const getHelpers = new Function(
			`function smoothstep(e0, e1, x) { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t) }
			 function fbm() { return 0.5 }
			 ${isWalkableMatch![0]}; return { ISLAND_R, POND_X, POND_Z, POND_R, POND_B_X, POND_B_Z, isWalkable }`,
		)
		const { ISLAND_R, POND_X, POND_Z, POND_R, POND_B_X, POND_B_Z, isWalkable } = getHelpers() as {
			ISLAND_R: number
			POND_X: number
			POND_Z: number
			POND_R: number
			POND_B_X: number
			POND_B_Z: number
			isWalkable: (x: number, z: number) => boolean
		}
		expect(ISLAND_R).toBeGreaterThanOrEqual(13.4)
		expect(POND_R).toBeGreaterThanOrEqual(2.68)
		expect(ISLAND_R - (Math.hypot(POND_X, POND_Z) + POND_R)).toBeGreaterThanOrEqual(2.2)
		for (let z = POND_Z - 3.0; z <= POND_Z + 3.0; z += 0.15) {
			expect(
				isWalkable(POND_X, z),
				`through-bridge at (${POND_X}, ${z.toFixed(2)}) must be walkable`,
			).toBe(true)
		}
		expect(isWalkable(POND_X - 1.5, POND_Z), 'big pond west water must be blocked').toBe(false)
		expect(isWalkable(POND_B_X, POND_B_Z), 'small figure-8 pond water must be blocked').toBe(false)
	})

	it('blocks walking through the central fountain and landmark footprints while keeping plaza walkable', () => {
		const isWalkableMatch = ISLAND_CLIENT_JS.match(
			/const ISLAND_R = [\d.]+\s+const POND_X = [\d.]+, POND_Z = [\d.]+, POND_R = [\d.]+[\s\S]*?function isWalkable\(x, z\) \{[\s\S]*?\n  \}/,
		)
		expect(isWalkableMatch).toBeTruthy()
		const getHelpers = new Function(
			`function smoothstep(e0, e1, x) { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t) }
			 function fbm() { return 0.5 }
			 ${isWalkableMatch![0]}; return { POND_X, POND_Z, isWalkable }`,
		)
		const { isWalkable } = getHelpers() as {
			isWalkable: (x: number, z: number) => boolean
		}
		expect(isWalkable(0, 0), 'central fountain center must be blocked').toBe(false)
		expect(isWalkable(0, -7.95), 'honor tower drum must be blocked').toBe(false)
		expect(isWalkable(-4.3, 6.3), 'welfare bakery must be blocked').toBe(false)
		expect(isWalkable(7.5, 1.3), 'casual tea house must be blocked').toBe(false)
		expect(isWalkable(0, 3.6), 'plaza spawn walk ring must remain walkable').toBe(true)
	})

	it('registers the interactive chicken family (3 chicks), walking eggs, frog/turtle, footprints, and shallow-water sim', () => {
		for (const id of ['rooster', 'hen', 'chick_1', 'chick_2', 'chick_3', 'egg_1', 'egg_2']) {
			expect(ISLAND_CLIENT_JS).toContain(`id: '${id}'`)
		}
		expect(ISLAND_CLIENT_JS).toContain('catchCritter')
		expect(ISLAND_CLIENT_JS).toContain('tossHeldCritter')
		expect(ISLAND_CLIENT_JS).toContain('releaseHeldCritter')
		expect(ISLAND_CLIENT_JS).toContain('spawnFootprint')
		expect(ISLAND_CLIENT_JS).toContain('createShallowWaterSim')
		expect(ISLAND_CLIENT_JS).toContain('createWaterMaterial')
		expect(ISLAND_CLIENT_JS).toContain('frogGroup')
		expect(ISLAND_CLIENT_JS).toContain('turtleGroup')
		expect(ISLAND_CLIENT_JS).toContain('stepTurtle')
		expect(ISLAND_CLIENT_JS).toContain('turtleHeadPivot')
		expect(ISLAND_CLIENT_JS).toContain("'crawl_off_pad'")
		expect(ISLAND_CLIENT_JS).toContain("'swim_to_pad'")
		expect(ISLAND_CLIENT_JS).toContain("'climb_onto_pad'")
		const triggerTurtleMatch = ISLAND_CLIENT_JS.match(
			/function triggerTurtleAct\(\) \{[\s\S]*?\n    \}/,
		)
		expect(triggerTurtleMatch).toBeTruthy()
		expect(triggerTurtleMatch![0]).not.toContain('startJumpToWater')
		expect(triggerTurtleMatch![0]).not.toContain('startJumpToPad')
		expect(ISLAND_CLIENT_JS).toContain('footprintSurfaceInfo')
		expect(ISLAND_CLIENT_JS).toContain('steppingStones')
		expect(ISLAND_CLIENT_JS).toContain('chickSlot: 0')
		expect(ISLAND_CLIENT_JS).toContain('chickSlot: 1')
		expect(ISLAND_CLIENT_JS).toContain('chickSlot: 2')
		expect(ISLAND_CLIENT_JS).toContain('hoveredCritterId')
		expect(ISLAND_CLIENT_JS).toContain('stepCritterAngle')
	})

	it('wires first-person bridge fishing, dual pond sides, underwater fish, and tension-bar reeling', () => {
		const arcadeRaw = readFileSync(resolve(ROOT, ARCADE_TS_FILE), 'utf8')
		for (const domId of [
			'isl-fish-hud',
			'isl-fh-side-btn',
			'isl-fh-view-btn',
			'isl-fh-exit-btn',
			'isl-fh-duel',
			'isl-fh-tension',
			'isl-fh-progress',
			'isl-fh-btn',
			'isl-fh-catch',
		]) {
			expect(arcadeRaw).toContain(`id="${domId}"`)
			expect(ISLAND_CLIENT_JS).toContain(domId)
		}
		expect(ISLAND_CLIENT_JS).toContain('fishingSpotGroup')
		expect(ISLAND_CLIENT_JS).toContain('restingRodGroup')
		expect(ISLAND_CLIENT_JS).toContain('pondFishList')
		expect(ISLAND_CLIENT_JS).toContain('enterFishingMode')
		expect(ISLAND_CLIENT_JS).toContain('switchFishingSide')
		expect(ISLAND_CLIENT_JS).toContain('fpRodRoot')
		expect(ISLAND_CLIENT_JS).toContain('fishLineMesh')
		expect(ISLAND_CLIENT_JS).toContain('trophyPreviewGroup')
		expect(ISLAND_CLIENT_JS).toContain("'nibble'")
		expect(ISLAND_CLIENT_JS).toContain("'reel'")
		expect(ISLAND_CLIENT_JS).toContain("'showcase'")
	})

	it('wires enlarged pond, upgraded frog/turtle sculpts, feed stand in front of bakery, and chicken/fish feeding', () => {
		const arcadeRaw = readFileSync(resolve(ROOT, ARCADE_TS_FILE), 'utf8')
		expect(arcadeRaw).toContain('id="isl-feed"')
		expect(arcadeRaw).toContain('id="isl-fh-feed-btn"')
		expect(ISLAND_CLIENT_JS).toContain('POND_R = 2.69')
		expect(ISLAND_CLIENT_JS).toContain('POND_B_R = 1.71')
		expect(ISLAND_CLIENT_JS).toContain('FEED_STAND_X')
		expect(ISLAND_CLIENT_JS).toContain('buildFeedStand')
		expect(ISLAND_CLIENT_JS).toContain('buyFeedPack')
		expect(ISLAND_CLIENT_JS).toContain('scatterChickenFeed')
		expect(ISLAND_CLIENT_JS).toContain('scatterFishFeed')
		expect(ISLAND_CLIENT_JS).toContain('attractFishToFeed')
		expect(ISLAND_CLIENT_JS).toContain('frogThroat')
		expect(ISLAND_CLIENT_JS).toContain('frogArmL')
		expect(ISLAND_CLIENT_JS).toContain('turtleHeadPivot')
		expect(ISLAND_CLIENT_JS).toContain('cuteEyeMat')
		expect(ISLAND_CLIENT_JS).toContain('buildFishSpeciesModel')
		for (const sp of ['clown', 'puffer', 'koi', 'angel', 'tuna', 'treasure']) {
			expect(ISLAND_CLIENT_JS).toContain(`'${sp}'`)
		}
		expect(ISLAND_CLIENT_JS).toContain('蜜桃河豚')
		expect(ISLAND_CLIENT_JS).toContain('藍紋神仙魚')
	})

	it('returns fresh coordinates from resolveWalkStep so pairwise separation never aliases or slingshots', () => {
		expect(ISLAND_CLIENT_JS).not.toContain('_walkOut')
		const fnMatch = ISLAND_CLIENT_JS.match(
			/function resolveWalkStep\(curX, curZ, nextX, nextZ, pad, steerAround, customMaxR\) \{[\s\S]*?\n  \}/,
		)
		expect(fnMatch).toBeTruthy()
		const makeResolve = new Function(`
			const ISLAND_R = 13.45
			const POND_X = 2.6, POND_Z = 7.6, POND_R = 2.45
			const PIER_HALF_W = 0.72
			const PIER_Z_MIN = 4.5, PIER_Z_MAX = 10.7
			const STATIC_OBSTACLES = []
			const dynamicObstacles = []
			function pondSignedDist(x, z) { return Math.hypot(x - POND_X, z - POND_Z) - POND_R }
			${fnMatch![0]}
			return resolveWalkStep
		`)
		const resolveWalkStep = makeResolve() as (
			curX: number,
			curZ: number,
			nextX: number,
			nextZ: number,
			pad?: number,
			steerAround?: boolean,
			customMaxR?: number,
		) => { x: number; z: number }
		const r1 = resolveWalkStep(-2, 3, -2.5, 3, 0.2, false, 11.3)
		const r2 = resolveWalkStep(-1, 3, -0.5, 3, 0.2, false, 11.3)
		expect(r1).not.toBe(r2)
		expect(r1.x).toBeCloseTo(-2.5, 3)
		expect(r2.x).toBeCloseTo(-0.5, 3)
		expect(Math.hypot(r2.x - r1.x, r2.z - r1.z)).toBeGreaterThan(1.5)
	})

	it('registers interactive storybook and one-act papercraft sun/moon stage props', () => {
		expect(ISLAND_CLIENT_JS).toContain("id: 'storybook'")
		expect(ISLAND_CLIENT_JS).toContain("id: 'stage_sun'")
		expect(ISLAND_CLIENT_JS).toContain("id: 'stage_moon'")
		expect(ISLAND_CLIENT_JS).toContain('STORYBOOK_CHAPTERS')
		expect(ISLAND_CLIENT_JS).toContain('nightGalaxyGroup')
	})

	it('wires floating archipelago satellite islands, themed sky bridges, and construction plots', () => {
		expect(ISLAND_CLIENT_JS).toContain('SATELLITE_ISLANDS')
		expect(ISLAND_CLIENT_JS).toContain('SKY_BRIDGES')
		expect(ISLAND_CLIENT_JS).toContain('CONSTRUCTION_PLOTS')
		for (const style of ["style: 'arcade'", "style: 'aqua'", "style: 'cottage'"]) {
			expect(ISLAND_CLIENT_JS).toContain(style)
		}
		for (const id of ['gaming', 'aquarium_isle', 'homestead']) {
			expect(ISLAND_CLIENT_JS).toContain(`id: '${id}'`)
		}
		const match = ISLAND_CLIENT_JS.match(
			/const ISLAND_R = [\d.]+\s+const POND_X = [\d.]+, POND_Z = [\d.]+, POND_R = [\d.]+[\s\S]*?function isWalkable\(x, z\) \{[\s\S]*?\n  \}/,
		)
		expect(match).toBeTruthy()
		const getHelpers = new Function(
			`function smoothstep(e0, e1, x) { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t) }
			 function fbm() { return 0.5 }
			 ${match![0]}; return { ISLAND_R, POND_X, POND_Z, POND_R, PIER_Z_MIN, PIER_Z_MAX, SATELLITE_ISLANDS, SKY_BRIDGES, isWalkable, heightAt, planArchipelagoRoute, planIslandWalkRoute }`,
		)
		const {
			ISLAND_R,
			POND_X,
			POND_Z,
			POND_R,
			PIER_Z_MIN,
			PIER_Z_MAX,
			SATELLITE_ISLANDS,
			SKY_BRIDGES,
			isWalkable,
			heightAt,
			planArchipelagoRoute,
			planIslandWalkRoute,
		} = getHelpers() as {
			ISLAND_R: number
			POND_X: number
			POND_Z: number
			POND_R: number
			PIER_Z_MIN: number
			PIER_Z_MAX: number
			SATELLITE_ISLANDS: Array<{
				id: string
				cx: number
				cz: number
				r: number
				spawnX: number
				spawnZ: number
			}>
			SKY_BRIDGES: Array<{
				id: string
				style: string
				islandId: string
				ax: number
				az: number
				bx: number
				bz: number
			}>
			isWalkable: (x: number, z: number) => boolean
			heightAt: (x: number, z: number) => number
			planArchipelagoRoute: (
				fx: number,
				fz: number,
				tx: number,
				tz: number,
			) => Array<{ x: number; z: number }>
			planIslandWalkRoute: (
				fx: number,
				fz: number,
				tx: number,
				tz: number,
			) => Array<{ x: number; z: number }>
		}
		expect(ISLAND_R).toBeGreaterThanOrEqual(15.5)
		expect(SATELLITE_ISLANDS.length).toBe(3)
		expect(SKY_BRIDGES.length).toBe(3)
		for (const b of SKY_BRIDGES) {
			const mx = (b.ax + b.bx) * 0.5
			const mz = (b.az + b.bz) * 0.5
			expect(isWalkable(mx, mz), `sky bridge ${b.id} midpoint must be walkable`).toBe(true)
			expect(isWalkable(b.ax, b.az), `sky bridge ${b.id} main mouth must be walkable`).toBe(true)
			expect(isWalkable(b.bx, b.bz), `sky bridge ${b.id} sat mouth must be walkable`).toBe(true)
			expect(Math.hypot(b.ax, b.az)).toBeGreaterThanOrEqual(ISLAND_R - 0.9)
			const sat = SATELLITE_ISLANDS.find((s) => s.id === b.islandId)!
			expect(Math.hypot(b.bx - sat.cx, b.bz - sat.cz)).toBeGreaterThanOrEqual(sat.r - 0.9)
			expect(heightAt(mx, mz)).toBeGreaterThan(0.9)
		}
		for (const s of SATELLITE_ISLANDS) {
			expect(
				isWalkable(s.spawnX, s.spawnZ),
				`satellite island ${s.id} spawn must be walkable`,
			).toBe(true)
		}
		const mainToGaming = planArchipelagoRoute(0, 3.6, -23.4, -3.0)
		expect(mainToGaming.length).toBe(2)
		const gamingToAqua = planArchipelagoRoute(-23.4, -3.0, 19.2, 11.4)
		expect(gamingToAqua.length).toBe(4)
		const exitBridgeToBakery = planIslandWalkRoute(POND_X, POND_Z, -4.3, 6.3)
		expect(exitBridgeToBakery.length).toBeGreaterThanOrEqual(1)
		expect(exitBridgeToBakery[0]!.x).toBeCloseTo(POND_X, 3)
		expect(exitBridgeToBakery[0]!.z).toBeLessThan(PIER_Z_MIN)
		const exitBridgeToSat = planIslandWalkRoute(POND_X, POND_Z, -23.4, -3.0)
		expect(exitBridgeToSat[0]!.x).toBeCloseTo(POND_X, 3)
		expect(exitBridgeToSat.length).toBeGreaterThanOrEqual(3)
		const crossPond = planIslandWalkRoute(POND_X, PIER_Z_MIN - 1.2, POND_X, PIER_Z_MAX + 1.0)
		expect(crossPond.length).toBe(2)
		expect(crossPond[0]!.x).toBeCloseTo(POND_X, 3)
		expect(crossPond[1]!.x).toBeCloseTo(POND_X, 3)
		expect(crossPond[0]!.z).toBeLessThan(PIER_Z_MIN)
		expect(crossPond[1]!.z).toBeGreaterThan(PIER_Z_MAX)
		expect(POND_R).toBeGreaterThan(2.5)
	})

	it('advances timeState by a single stage per click across multiple full Day/Dusk/Night cycles', () => {
		const tsMatch = ISLAND_CLIENT_JS.match(/const timeState = \{[^}]+\}/)
		const advMatch = ISLAND_CLIENT_JS.match(/function advanceTimeStage\(\) \{[\s\S]*?\n  \}/)
		const tickMatch = ISLAND_CLIENT_JS.match(
			/if \(timeState\.t < 1\) \{[\s\S]*?if \(timeState\.t >= 1\) timeState\.pos = [^\n]+/,
		)
		expect(tsMatch && advMatch && tickMatch).toBeTruthy()

		const simFactory = new Function(`
			const TIME_STAGES = [
				{ id: 'day', label: '日間', btnText: '☀️ 日間', pos: 0.0 },
				{ id: 'dusk', label: '黃昏', btnText: '🌅 黃昏', pos: 1.0 },
				{ id: 'night', label: '夜景', btnText: '🌙 夜景', pos: 2.0 },
			]
			const api = { reducedMotion: () => false }
			const $ = () => null
			const playChord = () => {}
			const islandEvents = { emit: () => {} }
			const timeHooks = []
			const seenPositions = []
			function applyAtmosphereAtPos(rawPos) {
				seenPositions.push(rawPos)
			}
			${tsMatch![0]}
			${advMatch![0]}
			function stepToEnd() {
				for (let i = 0; i < 100; i++) {
					const dt = 0.02
					${tickMatch![0]}
					}
				}
			}
			return { timeState, advanceTimeStage, stepToEnd, seenPositions }
		`)

		const sim = simFactory() as {
			timeState: { fromPos: number; toPos: number; pos: number }
			advanceTimeStage: () => void
			stepToEnd: () => void
			seenPositions: number[]
		}

		for (let click = 1; click <= 7; click++) {
			sim.seenPositions.length = 0
			sim.advanceTimeStage()
			const span = Math.abs(sim.timeState.toPos - sim.timeState.fromPos)
			expect(
				span,
				`click #${click} transition span (toPos=${sim.timeState.toPos} - fromPos=${sim.timeState.fromPos}) must stay 1 stage`,
			).toBeCloseTo(1, 5)
			sim.stepToEnd()
		}
	})

	it('walks smoothly from any Main Island region across the aqua bridge to the Aquarium without pond-bridge or outer-ring stalls', () => {
		const terrainMatch = ISLAND_CLIENT_JS.match(
			/const ISLAND_R = [\d.]+\s+const POND_X = [\d.]+, POND_Z = [\d.]+, POND_R = [\d.]+[\s\S]*?function isWalkable\(x, z\) \{[\s\S]*?\n  \}/,
		)
		const resolveMatch = ISLAND_CLIENT_JS.match(
			/function resolveWalkStep\(curX, curZ, nextX, nextZ, pad, steerAround, customMaxR\) \{[\s\S]*?\n  \}/,
		)
		expect(terrainMatch && resolveMatch).toBeTruthy()
		const factory = new Function(`
			function smoothstep(e0, e1, x) { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t) }
			function fbm() { return 0.5 }
			const dynamicObstacles = []
			${terrainMatch![0]}
			${resolveMatch![0]}
			return { POND_X, POND_Z, SKY_BRIDGES, isWalkable, isOnPondPier, planIslandWalkRoute, resolveWalkStep }
		`)
		const h = factory() as {
			POND_X: number
			POND_Z: number
			SKY_BRIDGES: Array<{ id: string; ax: number; az: number; bx: number; bz: number }>
			isWalkable: (x: number, z: number) => boolean
			isOnPondPier: (x: number, z: number) => boolean
			planIslandWalkRoute: (
				fx: number,
				fz: number,
				tx: number,
				tz: number,
			) => Array<{ x: number; z: number }>
			resolveWalkStep: (
				cx: number,
				cz: number,
				nx: number,
				nz: number,
				pad?: number,
				steerAround?: boolean,
			) => { x: number; z: number }
		}
		const aquaBridge = h.SKY_BRIDGES.find((b) => b.id === 'main_to_aquarium')!
		const aquaMid = {
			x: (aquaBridge.ax + aquaBridge.bx) * 0.5,
			z: (aquaBridge.az + aquaBridge.bz) * 0.5,
		}

		const simulateWalk = (
			sx: number,
			sz: number,
			tx: number,
			tz: number,
			dt: number,
			maxSteps: number,
		) => {
			const waypoints = h.planIslandWalkRoute(sx, sz, tx, tz)
			let via = waypoints.length ? waypoints.shift()! : null
			let x = sx,
				z = sz,
				stuckT = 0,
				touchedPondPier = false
			for (let i = 0; i < maxSteps; i++) {
				if (h.isOnPondPier(x, z)) touchedPondPier = true
				const dest = via || { x: tx, z: tz }
				const dx = dest.x - x,
					dz = dest.z - z,
					d = Math.hypot(dx, dz)
				const reachR = via ? 0.22 : 0.34
				if (d < reachR) {
					if (via) {
						via = waypoints.length ? waypoints.shift()! : null
						continue
					}
					return {
						arrived: true,
						dist: Math.hypot(tx - x, tz - z),
						x,
						z,
						touchedPondPier,
						steps: i,
					}
				}
				const step = Math.min(d, 5.4 * dt)
				const nx = x + (dx / d) * step,
					nz = z + (dz / d) * step
				const safe = h.resolveWalkStep(x, z, nx, nz, 0.24, true)
				const moved = Math.hypot(safe.x - x, safe.z - z)
				x = safe.x
				z = safe.z
				const minProgress = Math.min(0.0015, step * 0.08)
				if (moved <= minProgress) {
					stuckT += dt
					if (stuckT > 0.04) {
						const txv = -dz / d,
							tzv = dx / d
						const alt = h.resolveWalkStep(
							x,
							z,
							x + (dx / d) * step * 0.6 + txv * step * 0.8,
							z + (dz / d) * step * 0.6 + tzv * step * 0.8,
							0.24,
							true,
						)
						if (Math.hypot(alt.x - x, alt.z - z) > minProgress) {
							x = alt.x
							z = alt.z
						}
					}
					if (stuckT >= 0.35) {
						return {
							arrived: false,
							dist: Math.hypot(tx - x, tz - z),
							x,
							z,
							touchedPondPier,
							steps: i,
						}
					}
				} else {
					stuckT = 0
				}
			}
			return {
				arrived: false,
				dist: Math.hypot(tx - x, tz - z),
				x,
				z,
				touchedPondPier,
				steps: maxSteps,
			}
		}

		const aquaTarget = { x: 20.48, z: 13.22 }
		// 1. Fountain plaza -> Aquarium
		expect(simulateWalk(0, 3.6, aquaTarget.x, aquaTarget.z, 0.016, 900).arrived).toBe(true)
		// 2. Feed Stand & West of Pond -> Aquarium (must NOT hit pond pier)
		const fromFeedStand = simulateWalk(-3.85, 8.85, aquaTarget.x, aquaTarget.z, 0.016, 900)
		expect(fromFeedStand.arrived).toBe(true)
		expect(fromFeedStand.touchedPondPier).toBe(false)
		const fromWestPond = simulateWalk(0.35, 9.2, aquaTarget.x, aquaTarget.z, 0.016, 900)
		expect(fromWestPond.arrived).toBe(true)
		expect(fromWestPond.touchedPondPier).toBe(false)
		// 3. South of Pond -> Aquarium
		expect(simulateWalk(3.65, 13.4, aquaTarget.x, aquaTarget.z, 0.016, 900).arrived).toBe(true)
		// 4. Pond bridge center -> Aquarium
		expect(simulateWalk(h.POND_X, h.POND_Z, aquaTarget.x, aquaTarget.z, 0.016, 900).arrived).toBe(
			true,
		)
		// 5. Direct click on aqua bridge midpoint from plaza & feed stand
		expect(simulateWalk(0, 3.6, aquaMid.x, aquaMid.z, 0.016, 900).arrived).toBe(true)
		const toBridgeFromFeed = simulateWalk(-3.85, 8.85, aquaMid.x, aquaMid.z, 0.016, 900)
		expect(toBridgeFromFeed.arrived).toBe(true)
		expect(toBridgeFromFeed.touchedPondPier).toBe(false)
		// 6. Walking off aqua bridge diagonally onto satellite island outer grass
		expect(simulateWalk(aquaMid.x, aquaMid.z, 18.6, 15.8, 0.016, 900).arrived).toBe(true)
		// 7. High-Hz micro-frame stability (dt = 0.001)
		expect(
			simulateWalk(
				aquaBridge.ax - 0.5,
				aquaBridge.az - 0.3,
				aquaTarget.x,
				aquaTarget.z,
				0.001,
				3000,
			).arrived,
		).toBe(true)
		// 8. Front portico approach point for rotated Aquarium landmark (rotY = -0.68)
		const porticoAng = Math.PI * 0.5 - -0.68
		const porticoX = 22.5 + Math.cos(porticoAng) * 2.1
		const porticoZ = 13.8 + Math.sin(porticoAng) * 2.1
		expect(simulateWalk(0, 3.6, porticoX, porticoZ, 0.016, 900).arrived).toBe(true)
		const fromFeedToPortico = simulateWalk(-3.85, 8.85, porticoX, porticoZ, 0.016, 900)
		expect(fromFeedToPortico.arrived).toBe(true)
		expect(fromFeedToPortico.touchedPondPier).toBe(false)
		// 9. 岩魔討伐殿蓋在原本的遊戲館預留地：本體不可穿過，門前走得到，預留地標示已撤掉
		expect(ISLAND_CLIENT_JS).not.toContain('game_plot')
		expect(ISLAND_CLIENT_JS).toContain("tab: 'boss'")
		expect(h.isWalkable(-25.0, 0.1), 'boss hall must be blocked').toBe(false)
		const hallDoor = { x: -25.0, z: 0.4 + 2.7 * 0.78 }
		expect(h.isWalkable(hallDoor.x, hallDoor.z), 'boss hall door must be walkable').toBe(true)
		for (const [fx, fz] of [
			[0, 3.6],
			[-23.4, -3.0],
			[-27.6, -6.4],
			[-30.3, 2.6],
		])
			expect(
				simulateWalk(fx, fz, hallDoor.x, hallDoor.z, 0.016, 1500).arrived,
				`walk to boss hall from ${fx},${fz}`,
			).toBe(true)
		expect(ISLAND_CLIENT_JS).toContain('rotY: -0.68')
		expect(ISLAND_CLIENT_JS).toContain('entryYaw: -0.68')
		expect(ISLAND_CLIENT_JS).toContain('whaleGrp')
		expect(ISLAND_CLIENT_JS).toContain('innerFishGroup')
	})
})
