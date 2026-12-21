import { describe, expect, it } from 'vitest'
import { AQUARIUM_CLIENT_JS } from '../../src/cli/h5-aquarium-client.js'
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
})
