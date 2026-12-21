import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ISLAND_CLIENT_JS } from '../../src/cli/h5-island-client.js'

const ROOT = resolve(import.meta.dirname, '../..')
const ISLAND_TS_FILES = [
	'src/cli/h5-island-client.ts',
	'src/cli/h5-island-shaders.ts',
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
		expect(arcadeRaw).not.toMatch(/\.(glb|gltf|obj|jpe?g|webp)\b/i)
		const islandHtmlStart = arcadeRaw.indexOf('<!-- 0. 3D 可互動幸運島 -->')
		const islandHtmlEnd = arcadeRaw.indexOf('<!-- 1. 井字棋', islandHtmlStart)
		expect(islandHtmlStart).toBeGreaterThan(-1)
		expect(islandHtmlEnd).toBeGreaterThan(islandHtmlStart)
		const islandHtmlSlice = arcadeRaw.slice(islandHtmlStart, islandHtmlEnd)
		expect(islandHtmlSlice).not.toMatch(/\.png\b/i)
	})

	it('preserves all 6 landmarks, 3 NPCs, 6 upgrades, DOM hooks, WS island/sync, and localStorage key', () => {
		const arcadeRaw = readFileSync(resolve(ROOT, ARCADE_TS_FILE), 'utf8')

		for (const id of ['rank', 'race', 'metal', 'tetris', 'casual', 'welfare']) {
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
			`${isWalkableMatch![0]}; return { ISLAND_R, POND_X, POND_Z, POND_R, isWalkable }`,
		)
		const { ISLAND_R, POND_X, POND_Z, POND_R, isWalkable } = getHelpers() as {
			ISLAND_R: number
			POND_X: number
			POND_Z: number
			POND_R: number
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
		expect(isWalkable(6.42, 6.02), 'small figure-8 pond water must be blocked').toBe(false)
	})

	it('blocks walking through the central fountain and landmark footprints while keeping plaza walkable', () => {
		const isWalkableMatch = ISLAND_CLIENT_JS.match(
			/const ISLAND_R = [\d.]+\s+const POND_X = [\d.]+, POND_Z = [\d.]+, POND_R = [\d.]+[\s\S]*?function isWalkable\(x, z\) \{[\s\S]*?\n  \}/,
		)
		expect(isWalkableMatch).toBeTruthy()
		const getHelpers = new Function(`${isWalkableMatch![0]}; return { POND_X, POND_Z, isWalkable }`)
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
			 ${match![0]}; return { ISLAND_R, SATELLITE_ISLANDS, SKY_BRIDGES, isWalkable, heightAt, planArchipelagoRoute }`,
		)
		const { ISLAND_R, SATELLITE_ISLANDS, SKY_BRIDGES, isWalkable, heightAt, planArchipelagoRoute } =
			getHelpers() as {
				ISLAND_R: number
				SATELLITE_ISLANDS: Array<{
					id: string
					cx: number
					cz: number
					spawnX: number
					spawnZ: number
				}>
				SKY_BRIDGES: Array<{
					id: string
					style: string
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
			}
		expect(ISLAND_R).toBeGreaterThanOrEqual(15.5)
		expect(SATELLITE_ISLANDS.length).toBe(3)
		expect(SKY_BRIDGES.length).toBe(3)
		for (const b of SKY_BRIDGES) {
			const mx = (b.ax + b.bx) * 0.5
			const mz = (b.az + b.bz) * 0.5
			expect(isWalkable(mx, mz), `sky bridge ${b.id} midpoint must be walkable`).toBe(true)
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
})
