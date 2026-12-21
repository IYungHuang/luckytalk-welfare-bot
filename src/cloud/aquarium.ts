// 精品水族箱（Aquarium）核心狀態模型、註冊表與雲端持久化儲存
// 預留未來「個人的家」多缸配置結構（tanks 映射 + placement 欄位）

import { randomUUID } from 'node:crypto'
import type { KvBackend } from './kvBackend.js'

export const AQUARIUM_COL = 'aquarium_profiles'
export const MAX_OFFLINE_TICK_MS = 24 * 60 * 60 * 1000
export const MAX_FISH_PER_TANK = 18
export const MAX_EGGS_PER_TANK = 10
export const MAX_DECOR_PER_TANK = 20
export const MAX_PEARLS_PER_TANK = 8

export type TankThemeId = 'ada_planted' | 'coral_reef' | 'zen_iwagumi'
export type LightMode = 'day' | 'sunset' | 'moon' | 'plant'
export type FishStage = 'fry' | 'juvenile' | 'adult'
export type FishMutation = 'normal' | 'golden' | 'albino' | 'iridescent'
export type DecorCategory = 'plant' | 'hardscape' | 'coral' | 'ornament'
export type EquipKey = 'filterLv' | 'heaterLv' | 'bubblerLv'

export interface FishSpeciesDef {
	id: string
	name: string
	emoji: string
	price: number
	sellValue: number
	preferredTempC: number
	growthMinutes: number
	baseSizeCm: number
	maxSizeCm: number
	rarity: 'common' | 'rare' | 'epic' | 'legendary'
	schooling: boolean
	bodyColor: string
	accentColor: string
	finColor: string
	silhouette:
		| 'tetra'
		| 'betta'
		| 'angel'
		| 'clown'
		| 'koi'
		| 'puffer'
		| 'discus'
		| 'guppy'
		| 'tuna'
		| 'dragon'
	pearlIntervalMin: number
	pearlValue: number
}

export const FISH_SPECIES: FishSpeciesDef[] = [
	{
		id: 'neon_tetra',
		name: '霓虹燈魚',
		emoji: '🔹',
		price: 12,
		sellValue: 8,
		preferredTempC: 24,
		growthMinutes: 18,
		baseSizeCm: 2.2,
		maxSizeCm: 4.5,
		rarity: 'common',
		schooling: true,
		bodyColor: '#0ea5e9',
		accentColor: '#ef4444',
		finColor: '#bae6fd',
		silhouette: 'tetra',
		pearlIntervalMin: 25,
		pearlValue: 4,
	},
	{
		id: 'guppy',
		name: '禮服孔雀魚',
		emoji: '🎀',
		price: 15,
		sellValue: 10,
		preferredTempC: 25,
		growthMinutes: 20,
		baseSizeCm: 2.8,
		maxSizeCm: 5.5,
		rarity: 'common',
		schooling: true,
		bodyColor: '#1e293b',
		accentColor: '#f472b6',
		finColor: '#fb7185',
		silhouette: 'guppy',
		pearlIntervalMin: 24,
		pearlValue: 5,
	},
	{
		id: 'clownfish',
		name: '小丑魚',
		emoji: '🐠',
		price: 20,
		sellValue: 13,
		preferredTempC: 25,
		growthMinutes: 24,
		baseSizeCm: 4.0,
		maxSizeCm: 9.0,
		rarity: 'common',
		schooling: false,
		bodyColor: '#f97316',
		accentColor: '#fffbeb',
		finColor: '#fb923c',
		silhouette: 'clown',
		pearlIntervalMin: 22,
		pearlValue: 6,
	},
	{
		id: 'betta',
		name: '半月鬥魚',
		emoji: '🌺',
		price: 28,
		sellValue: 18,
		preferredTempC: 26,
		growthMinutes: 28,
		baseSizeCm: 4.5,
		maxSizeCm: 7.5,
		rarity: 'rare',
		schooling: false,
		bodyColor: '#e11d48',
		accentColor: '#38bdf8',
		finColor: '#fb7185',
		silhouette: 'betta',
		pearlIntervalMin: 20,
		pearlValue: 8,
	},
	{
		id: 'puffer',
		name: '蜜桃河豚',
		emoji: '🐡',
		price: 30,
		sellValue: 20,
		preferredTempC: 24,
		growthMinutes: 30,
		baseSizeCm: 4.8,
		maxSizeCm: 9.5,
		rarity: 'rare',
		schooling: false,
		bodyColor: '#f9a8d4',
		accentColor: '#fef3c7',
		finColor: '#fde68a',
		silhouette: 'puffer',
		pearlIntervalMin: 18,
		pearlValue: 9,
	},
	{
		id: 'angelfish',
		name: '神仙魚',
		emoji: '💠',
		price: 35,
		sellValue: 23,
		preferredTempC: 26,
		growthMinutes: 32,
		baseSizeCm: 6.0,
		maxSizeCm: 14.0,
		rarity: 'rare',
		schooling: false,
		bodyColor: '#0284c7',
		accentColor: '#facc15',
		finColor: '#7dd3fc',
		silhouette: 'angel',
		pearlIntervalMin: 18,
		pearlValue: 10,
	},
	{
		id: 'koi',
		name: '琉璃錦鯉',
		emoji: '⭐',
		price: 42,
		sellValue: 28,
		preferredTempC: 22,
		growthMinutes: 36,
		baseSizeCm: 8.0,
		maxSizeCm: 22.0,
		rarity: 'epic',
		schooling: false,
		bodyColor: '#faf5eb',
		accentColor: '#dc2626',
		finColor: '#fde68a',
		silhouette: 'koi',
		pearlIntervalMin: 16,
		pearlValue: 12,
	},
	{
		id: 'discus',
		name: '七彩神仙',
		emoji: '🌈',
		price: 55,
		sellValue: 36,
		preferredTempC: 28,
		growthMinutes: 40,
		baseSizeCm: 7.5,
		maxSizeCm: 16.0,
		rarity: 'epic',
		schooling: true,
		bodyColor: '#0d9488',
		accentColor: '#f97316',
		finColor: '#67e8f9',
		silhouette: 'discus',
		pearlIntervalMin: 15,
		pearlValue: 14,
	},
	{
		id: 'golden_tuna',
		name: '黃金洄游魚',
		emoji: '🐟',
		price: 75,
		sellValue: 50,
		preferredTempC: 23,
		growthMinutes: 46,
		baseSizeCm: 9.0,
		maxSizeCm: 24.0,
		rarity: 'legendary',
		schooling: false,
		bodyColor: '#1d4ed8',
		accentColor: '#facc15',
		finColor: '#fde047',
		silhouette: 'tuna',
		pearlIntervalMin: 13,
		pearlValue: 18,
	},
	{
		id: 'treasure_dragon',
		name: '秘寶龍魚',
		emoji: '🐉',
		price: 120,
		sellValue: 82,
		preferredTempC: 27,
		growthMinutes: 55,
		baseSizeCm: 11.0,
		maxSizeCm: 30.0,
		rarity: 'legendary',
		schooling: false,
		bodyColor: '#7e22ce',
		accentColor: '#f59e0b',
		finColor: '#fde68a',
		silhouette: 'dragon',
		pearlIntervalMin: 11,
		pearlValue: 26,
	},
]

export const FISH_SPECIES_MAP: Record<string, FishSpeciesDef> = Object.fromEntries(
	FISH_SPECIES.map((s) => [s.id, s]),
)

/** 島嶼釣魚 species → 水族箱 species 對應表 */
export const ISLAND_TO_AQUARIUM_SPECIES: Record<string, string> = {
	clown: 'clownfish',
	puffer: 'puffer',
	koi: 'koi',
	angel: 'angelfish',
	tuna: 'golden_tuna',
	treasure: 'treasure_dragon',
}

export interface DecorCatalogItem {
	id: string
	name: string
	emoji: string
	category: DecorCategory
	price: number
	oxygenBonus: number
	clarityBonus: number
	algaeResist: number
	scale: number
	color: string
	accent: string
}

export const DECOR_CATALOG: DecorCatalogItem[] = [
	{
		id: 'amazon_sword',
		name: '亞馬遜皇冠草',
		emoji: '🌿',
		category: 'plant',
		price: 14,
		oxygenBonus: 0.12,
		clarityBonus: 0.08,
		algaeResist: 0.06,
		scale: 1.0,
		color: '#227c3d',
		accent: '#4ade80',
	},
	{
		id: 'vallisneria',
		name: '水蘭叢',
		emoji: '🌾',
		category: 'plant',
		price: 12,
		oxygenBonus: 0.1,
		clarityBonus: 0.07,
		algaeResist: 0.07,
		scale: 1.05,
		color: '#15803d',
		accent: '#86efac',
	},
	{
		id: 'java_fern',
		name: '細葉鐵皇冠',
		emoji: '🍃',
		category: 'plant',
		price: 16,
		oxygenBonus: 0.11,
		clarityBonus: 0.09,
		algaeResist: 0.08,
		scale: 0.92,
		color: '#166534',
		accent: '#34d399',
	},
	{
		id: 'red_ludwigia',
		name: '紅蝴蝶水草',
		emoji: '🍁',
		category: 'plant',
		price: 20,
		oxygenBonus: 0.13,
		clarityBonus: 0.08,
		algaeResist: 0.05,
		scale: 0.95,
		color: '#9f1239',
		accent: '#fb7185',
	},
	{
		id: 'driftwood',
		name: '紅樹沉木',
		emoji: '🪵',
		category: 'hardscape',
		price: 24,
		oxygenBonus: 0.02,
		clarityBonus: 0.12,
		algaeResist: 0.04,
		scale: 1.05,
		color: '#5c4033',
		accent: '#785a46',
	},
	{
		id: 'seiryu_stone',
		name: '青龍石',
		emoji: '🪨',
		category: 'hardscape',
		price: 18,
		oxygenBonus: 0.0,
		clarityBonus: 0.08,
		algaeResist: 0.05,
		scale: 1.0,
		color: '#475569',
		accent: '#94a3b8',
	},
	{
		id: 'dragon_stone',
		name: '龍王松皮石',
		emoji: '⛰️',
		category: 'hardscape',
		price: 22,
		oxygenBonus: 0.0,
		clarityBonus: 0.09,
		algaeResist: 0.06,
		scale: 1.05,
		color: '#6b5e4c',
		accent: '#a89f91',
	},
	{
		id: 'staghorn_coral',
		name: '粉櫻鹿角珊瑚',
		emoji: '🪸',
		category: 'coral',
		price: 32,
		oxygenBonus: 0.1,
		clarityBonus: 0.1,
		algaeResist: 0.04,
		scale: 0.95,
		color: '#f472b6',
		accent: '#fbcfe8',
	},
	{
		id: 'glow_anemone',
		name: '螢光海葵',
		emoji: '🌸',
		category: 'coral',
		price: 36,
		oxygenBonus: 0.12,
		clarityBonus: 0.08,
		algaeResist: 0.05,
		scale: 0.9,
		color: '#a855f7',
		accent: '#e9d5ff',
	},
	{
		id: 'sunken_amphora',
		name: '沉船陶罐',
		emoji: '🏺',
		category: 'ornament',
		price: 26,
		oxygenBonus: 0.02,
		clarityBonus: 0.06,
		algaeResist: 0.04,
		scale: 0.95,
		color: '#a16244',
		accent: '#d6a481',
	},
]

export const DECOR_CATALOG_MAP: Record<string, DecorCatalogItem> = Object.fromEntries(
	DECOR_CATALOG.map((d) => [d.id, d]),
)

export interface EquipmentDef {
	key: EquipKey
	name: string
	emoji: string
	desc: string
	maxLv: number
	costs: Record<number, number>
}

export const EQUIPMENT_CATALOG: EquipmentDef[] = [
	{
		key: 'filterLv',
		name: '超靜音圓桶過濾',
		emoji: '🌀',
		desc: '維持水質清澈，減緩青苔生成',
		maxLv: 3,
		costs: { 2: 35, 3: 85 },
	},
	{
		key: 'heaterLv',
		name: '精準變頻加溫棒',
		emoji: '🌡️',
		desc: '穩定維持 25°C 舒適水溫',
		maxLv: 3,
		costs: { 2: 30, 3: 75 },
	},
	{
		key: 'bubblerLv',
		name: '奈米陶瓷打氣機',
		emoji: '🫧',
		desc: '提升水中溶氧量與氣泡幕密度',
		maxLv: 3,
		costs: { 2: 28, 3: 70 },
	},
]

export interface AquariumWaterState {
	clarity: number // 0..100
	oxygen: number // 0..100
	tempC: number // 18..32
	algae: number // 0..100 (玻璃青苔覆蓋度)
	lastTickAt: number
}

export interface AquariumEquipmentState {
	filterLv: number // 1..3
	heaterLv: number // 1..3
	bubblerLv: number // 1..3
	lightMode: LightMode
}

export interface AquariumFish {
	id: string
	speciesId: string
	nickname?: string
	stage: FishStage
	mutation: FishMutation
	hunger: number // 0..100 (100 = 飽滿)
	health: number // 0..100
	growth: number // 0..100 (>=45 juvenile, >=100 adult)
	sizeCm: number
	bornAt: number
	lastPearlAt: number
	fromIsland?: boolean
}

export interface AquariumEgg {
	id: string
	speciesId: string
	mutation: FishMutation
	progress: number // 0..100
	laidAt: number
	hatchDurationMs: number
}

export interface AquariumDecorItem {
	id: string
	decorId: string
	x: number // -2.8..2.8
	z: number // -1.1..1.1
	rotY: number
	scale: number
}

export interface AquariumPearl {
	id: string
	value: number
	x: number // -2.4..2.4
	z: number // -0.9..0.9
	droppedAt: number
}

export interface AquariumTankState {
	id: string
	name: string
	theme: TankThemeId
	/** 預留未來「個人的家」擺設位置欄位 */
	placement?: { roomId?: string; slot?: string }
	water: AquariumWaterState
	equipment: AquariumEquipmentState
	fish: AquariumFish[]
	eggs: AquariumEgg[]
	decor: AquariumDecorItem[]
	pearls: AquariumPearl[]
	stats: {
		totalFed: number
		totalScrubbed: number
		totalWaterChanges: number
		totalBred: number
		totalPearls: number
		totalImported: number
	}
}

export interface EncyclopediaEntry {
	speciesId: string
	discovered: boolean
	countOwnedMax: number
	maxSizeCm: number
	mutations: FishMutation[]
	firstSeenAt: number
}

export interface AquariumProfile {
	version: 1
	uid: string
	name: string
	coins: number
	activeTankId: string
	tanks: Record<string, AquariumTankState>
	encyclopedia: Record<string, EncyclopediaEntry>
	updatedAt: number
}

export type AquariumAction =
	| { type: 'feed'; count?: number }
	| { type: 'scrub'; amount?: number }
	| { type: 'water_change'; percent?: number }
	| { type: 'buy_fish'; speciesId: string; nickname?: string }
	| { type: 'sell_fish'; fishId: string }
	| { type: 'buy_decor'; decorId: string; x?: number; z?: number; rotY?: number; scale?: number }
	| { type: 'remove_decor'; itemId: string }
	| { type: 'upgrade_equip'; key: EquipKey }
	| { type: 'set_light'; mode: LightMode }
	| { type: 'set_theme'; theme: TankThemeId }
	| { type: 'breed'; speciesId?: string }
	| { type: 'collect_pearl'; pearlId?: string }
	| {
			type: 'import_island_fish'
			islandSpecies: string
			cm?: number
			nickname?: string
	  }
	| { type: 'tap_glass' }
	| { type: 'sync_coins'; coins: number }
	| { type: 'rename_tank'; name: string }

export interface AquariumActionResult {
	ok: boolean
	error?: string
	message?: string
	profile: AquariumProfile
	tank: AquariumTankState
	events?: Array<{ kind: string; text: string; value?: number }>
}

function clamp(v: number, lo: number, hi: number): number {
	return Math.max(lo, Math.min(hi, v))
}

function round1(v: number): number {
	return Math.round(v * 10) / 10
}

function pickMutation(rng: () => number, boosted = false): FishMutation {
	const r = rng()
	if (boosted) {
		if (r < 0.05) return 'iridescent'
		if (r < 0.14) return 'golden'
		if (r < 0.24) return 'albino'
		return 'normal'
	}
	if (r < 0.015) return 'iridescent'
	if (r < 0.05) return 'golden'
	if (r < 0.09) return 'albino'
	return 'normal'
}

export function createDefaultFish(
	speciesId: string,
	now: number,
	opts: {
		stage?: FishStage
		mutation?: FishMutation
		sizeCm?: number
		nickname?: string
		fromIsland?: boolean
	} = {},
): AquariumFish {
	const spec = FISH_SPECIES_MAP[speciesId] ?? FISH_SPECIES[0]!
	const stage: FishStage = opts.stage ?? 'adult'
	const growth = stage === 'adult' ? 100 : stage === 'juvenile' ? 52 : 8
	const defaultSize =
		stage === 'adult'
			? round1(spec.baseSizeCm + (spec.maxSizeCm - spec.baseSizeCm) * 0.6)
			: stage === 'juvenile'
				? round1(spec.baseSizeCm + (spec.maxSizeCm - spec.baseSizeCm) * 0.25)
				: round1(spec.baseSizeCm * 0.72)
	return {
		id: `f_${randomUUID().slice(0, 8)}`,
		speciesId: spec.id,
		...(opts.nickname ? { nickname: opts.nickname.slice(0, 20) } : {}),
		stage,
		mutation: opts.mutation ?? 'normal',
		hunger: 82,
		health: 95,
		growth,
		sizeCm: clamp(round1(opts.sizeCm ?? defaultSize), 1.5, spec.maxSizeCm * 1.25),
		bornAt: now,
		lastPearlAt: now,
		...(opts.fromIsland ? { fromIsland: true } : {}),
	}
}

export function recordEncyclopedia(
	profile: AquariumProfile,
	fish: AquariumFish,
	now: number,
): void {
	const prev = profile.encyclopedia[fish.speciesId]
	if (!prev) {
		profile.encyclopedia[fish.speciesId] = {
			speciesId: fish.speciesId,
			discovered: true,
			countOwnedMax: 1,
			maxSizeCm: fish.sizeCm,
			mutations: [fish.mutation],
			firstSeenAt: now,
		}
		return
	}
	prev.discovered = true
	if (fish.sizeCm > prev.maxSizeCm) prev.maxSizeCm = fish.sizeCm
	if (!prev.mutations.includes(fish.mutation)) prev.mutations.push(fish.mutation)
}

export function createDefaultTank(now: number): AquariumTankState {
	const fish: AquariumFish[] = [
		createDefaultFish('neon_tetra', now, { stage: 'adult' }),
		createDefaultFish('neon_tetra', now, { stage: 'adult' }),
		createDefaultFish('clownfish', now, { stage: 'juvenile' }),
		createDefaultFish('guppy', now, { stage: 'adult', mutation: 'iridescent' }),
		createDefaultFish('angelfish', now, { stage: 'juvenile' }),
	]
	const decor: AquariumDecorItem[] = [
		{ id: 'd_init_1', decorId: 'driftwood', x: -1.15, z: -0.22, rotY: 0.45, scale: 1.05 },
		{ id: 'd_init_2', decorId: 'seiryu_stone', x: 1.35, z: -0.35, rotY: -0.6, scale: 1.0 },
		{ id: 'd_init_3', decorId: 'amazon_sword', x: -1.95, z: -0.58, rotY: 0.2, scale: 1.05 },
		{ id: 'd_init_4', decorId: 'vallisneria', x: 1.95, z: -0.65, rotY: 1.1, scale: 1.08 },
		{ id: 'd_init_5', decorId: 'red_ludwigia', x: -0.35, z: -0.7, rotY: 0.8, scale: 0.92 },
		{ id: 'd_init_6', decorId: 'java_fern', x: 0.72, z: -0.45, rotY: -0.4, scale: 0.95 },
	]
	return {
		id: 'main',
		name: '森光水草缸',
		theme: 'ada_planted',
		placement: { roomId: 'island_aquarium', slot: 'showcase_1' },
		water: {
			clarity: 90,
			oxygen: 88,
			tempC: 25.0,
			algae: 16,
			lastTickAt: now,
		},
		equipment: {
			filterLv: 1,
			heaterLv: 1,
			bubblerLv: 1,
			lightMode: 'day',
		},
		fish,
		eggs: [],
		decor,
		pearls: [
			{
				id: `p_${randomUUID().slice(0, 8)}`,
				value: 6,
				x: 0.42,
				z: 0.28,
				droppedAt: now,
			},
		],
		stats: {
			totalFed: 0,
			totalScrubbed: 0,
			totalWaterChanges: 0,
			totalBred: 0,
			totalPearls: 0,
			totalImported: 0,
		},
	}
}

export function createDefaultProfile(uid: string, name: string, now = Date.now()): AquariumProfile {
	const tank = createDefaultTank(now)
	const profile: AquariumProfile = {
		version: 1,
		uid,
		name: (name || '館長').slice(0, 24),
		coins: 45,
		activeTankId: tank.id,
		tanks: { [tank.id]: tank },
		encyclopedia: {},
		updatedAt: now,
	}
	for (const f of tank.fish) recordEncyclopedia(profile, f, now)
	return profile
}

export function getActiveTank(profile: AquariumProfile): AquariumTankState {
	const existing = profile.tanks[profile.activeTankId]
	if (existing) return existing
	const first = Object.values(profile.tanks)[0]
	if (first) {
		profile.activeTankId = first.id
		return first
	}
	const created = createDefaultTank(Date.now())
	profile.tanks[created.id] = created
	profile.activeTankId = created.id
	return created
}

function getDecorBonuses(tank: AquariumTankState) {
	let oxygenBonus = 0
	let clarityBonus = 0
	let algaeResist = 0
	for (const item of tank.decor) {
		const def = DECOR_CATALOG_MAP[item.decorId]
		if (!def) continue
		oxygenBonus += def.oxygenBonus
		clarityBonus += def.clarityBonus
		algaeResist += def.algaeResist
	}
	return {
		oxygenBonus: Math.min(0.65, oxygenBonus),
		clarityBonus: Math.min(0.6, clarityBonus),
		algaeResist: Math.min(0.6, algaeResist),
	}
}

/** 離線與即時生態演化（上限 24 小時，確保久未上線也不會魚群暴斃） */
export function tickAquariumState(
	profile: AquariumProfile,
	now = Date.now(),
	rng: () => number = Math.random,
): Array<{ kind: string; text: string; value?: number }> {
	const tank = getActiveTank(profile)
	const rawDt = now - (tank.water.lastTickAt || now)
	if (rawDt <= 500) return []
	const dtMs = Math.min(MAX_OFFLINE_TICK_MS, rawDt)
	const dtMin = dtMs / 60_000
	tank.water.lastTickAt = now
	profile.updatedAt = now

	const events: Array<{ kind: string; text: string; value?: number }> = []
	const bonuses = getDecorBonuses(tank)
	const fishLoad = Math.max(1, tank.fish.length / 4)

	// 設備等級衰減係數
	const filterFactor =
		tank.equipment.filterLv === 3 ? 0.35 : tank.equipment.filterLv === 2 ? 0.62 : 1
	const bubblerFactor =
		tank.equipment.bubblerLv === 3 ? 0.25 : tank.equipment.bubblerLv === 2 ? 0.55 : 1
	const heaterFactor =
		tank.equipment.heaterLv === 3 ? 0.96 : tank.equipment.heaterLv === 2 ? 0.88 : 0.72

	const clarityDrain = dtMin * 0.24 * fishLoad * filterFactor * (1 - bonuses.clarityBonus * 0.65)
	const algaeGain =
		dtMin *
		0.18 *
		(tank.equipment.lightMode === 'plant' ? 1.25 : tank.equipment.lightMode === 'moon' ? 0.45 : 1) *
		(1 - bonuses.algaeResist * 0.65) *
		(1.15 - tank.water.clarity / 220)
	const oxygenDrift = dtMin * (0.28 * fishLoad * bubblerFactor - bonuses.oxygenBonus * 0.35)

	tank.water.clarity = round1(clamp(tank.water.clarity - clarityDrain, 15, 100))
	tank.water.algae = round1(clamp(tank.water.algae + algaeGain, 0, 100))
	tank.water.oxygen = round1(clamp(tank.water.oxygen - oxygenDrift, 25, 100))

	// 水溫趨向 25°C（依加溫棒等級穩定度調整）
	const targetTemp = 25.0 + Math.sin(now / 1_200_000) * 1.6 * (1 - heaterFactor)
	tank.water.tempC = round1(
		clamp(tank.water.tempC + (targetTemp - tank.water.tempC) * 0.18, 20, 30),
	)

	// 魚隻飽食度、健康、成長與掉珍珠
	for (const f of tank.fish) {
		const spec = FISH_SPECIES_MAP[f.speciesId] ?? FISH_SPECIES[0]!
		const prevHunger = f.hunger
		f.hunger = round1(clamp(f.hunger - dtMin * 0.55, 12, 100))
		const effectiveHunger = (prevHunger + f.hunger) * 0.5
		const waterScore = (tank.water.clarity + tank.water.oxygen) * 0.5 - tank.water.algae * 0.22
		const tempDiff = Math.abs(tank.water.tempC - spec.preferredTempC)
		const healthDelta =
			effectiveHunger >= 40 && waterScore >= 52 && tempDiff <= 4
				? dtMin * 0.35
				: -dtMin * (effectiveHunger < 25 ? 0.32 : 0.16)
		const prevHealth = f.health
		f.health = round1(clamp(f.health + healthDelta, 35, 100))

		if (f.stage !== 'adult' && effectiveHunger >= 35 && Math.max(prevHealth, f.health) >= 55) {
			const growGain = (dtMin / Math.max(10, spec.growthMinutes)) * 100
			const prevStage = f.stage
			f.growth = round1(clamp(f.growth + growGain, 0, 100))
			if (f.growth >= 100) f.stage = 'adult'
			else if (f.growth >= 45) f.stage = 'juvenile'
			f.sizeCm = round1(
				spec.baseSizeCm + (spec.maxSizeCm - spec.baseSizeCm) * (0.2 + 0.8 * (f.growth / 100)),
			)
			recordEncyclopedia(profile, f, now)
			if (prevStage !== f.stage) {
				events.push({
					kind: 'grow',
					text: `${spec.emoji} ${f.nickname || spec.name} 長大成${f.stage === 'adult' ? '成魚' : '亞成魚'}了！`,
				})
			}
		}

		// 快樂成魚定期掉落珍珠
		if (
			f.stage === 'adult' &&
			Math.max(prevHealth, f.health) >= 65 &&
			tank.pearls.length < MAX_PEARLS_PER_TANK &&
			now - f.lastPearlAt >= spec.pearlIntervalMin * 60_000
		) {
			f.lastPearlAt = now
			const mutBonus = f.mutation === 'iridescent' ? 1.8 : f.mutation === 'golden' ? 1.5 : 1
			tank.pearls.push({
				id: `p_${randomUUID().slice(0, 8)}`,
				value: Math.round(spec.pearlValue * mutBonus),
				x: round1((rng() - 0.5) * 4.4),
				z: round1((rng() - 0.5) * 1.4),
				droppedAt: now,
			})
			events.push({ kind: 'pearl', text: '✨ 魚缸裡掉了一顆亮晶晶的珍珠！' })
		}
	}

	// 魚卵孵化
	if (tank.eggs.length > 0) {
		const remain: AquariumEgg[] = []
		for (const egg of tank.eggs) {
			egg.progress = round1(clamp(egg.progress + (dtMs / egg.hatchDurationMs) * 100, 0, 100))
			if (egg.progress >= 100 && tank.fish.length < MAX_FISH_PER_TANK) {
				const baby = createDefaultFish(egg.speciesId, now, {
					stage: 'fry',
					mutation: egg.mutation,
				})
				tank.fish.push(baby)
				recordEncyclopedia(profile, baby, now)
				const spec = FISH_SPECIES_MAP[egg.speciesId]
				const mutLabel =
					egg.mutation === 'iridescent'
						? '幻彩'
						: egg.mutation === 'golden'
							? '黃金'
							: egg.mutation === 'albino'
								? '雪白'
								: ''
				events.push({
					kind: 'hatch',
					text: `🐣 ${mutLabel}${spec?.name ?? '小魚'}孵化出來囉！`,
				})
			} else {
				remain.push(egg)
			}
		}
		tank.eggs = remain
	}

	return events
}

export function applyAquariumAction(
	profile: AquariumProfile,
	action: AquariumAction,
	now = Date.now(),
	rng: () => number = Math.random,
): AquariumActionResult {
	const events = tickAquariumState(profile, now, rng)
	const tank = getActiveTank(profile)

	switch (action.type) {
		case 'feed': {
			const boost = clamp(action.count ?? 1, 1, 3) * 28
			for (const f of tank.fish) {
				f.hunger = round1(clamp(f.hunger + boost, 0, 100))
				if (f.stage !== 'adult') {
					f.growth = round1(clamp(f.growth + 4, 0, 100))
					if (f.growth >= 100) f.stage = 'adult'
					else if (f.growth >= 45) f.stage = 'juvenile'
				}
			}
			// 少量餵食殘渣影響水質
			tank.water.clarity = round1(clamp(tank.water.clarity - 1.5, 15, 100))
			tank.stats.totalFed += 1
			profile.updatedAt = now
			return {
				ok: true,
				message: '已撒下飼料，魚群正在爭食！',
				profile,
				tank,
				events,
			}
		}
		case 'scrub': {
			const amt = clamp(action.amount ?? 34, 5, 100)
			tank.water.algae = round1(clamp(tank.water.algae - amt, 0, 100))
			tank.water.clarity = round1(clamp(tank.water.clarity + amt * 0.14, 0, 100))
			tank.stats.totalScrubbed += 1
			profile.updatedAt = now
			return {
				ok: true,
				message: tank.water.algae <= 2 ? '玻璃晶亮如新！' : '已刮除一片青苔！',
				profile,
				tank,
				events,
			}
		}
		case 'water_change': {
			const pct = clamp(action.percent ?? 40, 15, 80)
			tank.water.clarity = round1(clamp(tank.water.clarity + pct * 0.85, 0, 100))
			tank.water.oxygen = round1(clamp(tank.water.oxygen + pct * 0.65, 0, 100))
			tank.water.tempC = round1(tank.water.tempC + (25.0 - tank.water.tempC) * 0.55)
			tank.stats.totalWaterChanges += 1
			profile.updatedAt = now
			return {
				ok: true,
				message: `完成 ${pct}% 換水，水質恢復清澈！`,
				profile,
				tank,
				events,
			}
		}
		case 'buy_fish': {
			const spec = FISH_SPECIES_MAP[action.speciesId]
			if (!spec)
				return { ok: false, error: 'UNKNOWN_SPECIES', message: '找不到該魚種', profile, tank }
			if (tank.fish.length >= MAX_FISH_PER_TANK) {
				return {
					ok: false,
					error: 'TANK_FULL',
					message: `魚缸已達上限（${MAX_FISH_PER_TANK} 條），請先出售或等待擴充多缸`,
					profile,
					tank,
				}
			}
			if (profile.coins < spec.price) {
				return {
					ok: false,
					error: 'NO_COINS',
					message: `星幣不足（需要 ⭐${spec.price}）`,
					profile,
					tank,
				}
			}
			profile.coins -= spec.price
			const mut = pickMutation(rng, false)
			const newFish = createDefaultFish(spec.id, now, {
				stage: 'juvenile',
				mutation: mut,
				nickname: action.nickname,
			})
			tank.fish.push(newFish)
			recordEncyclopedia(profile, newFish, now)
			profile.updatedAt = now
			const mutNote =
				mut !== 'normal'
					? `（稀有${mut === 'iridescent' ? '幻彩' : mut === 'golden' ? '黃金' : '雪白'}變異！）`
					: ''
			return {
				ok: true,
				message: `歡迎 ${spec.emoji} ${spec.name}${mutNote} 入缸！`,
				profile,
				tank,
				events: [...events, { kind: 'buy_fish', text: newFish.id }],
			}
		}
		case 'sell_fish': {
			const idx = tank.fish.findIndex((f) => f.id === action.fishId)
			if (idx < 0)
				return { ok: false, error: 'FISH_NOT_FOUND', message: '找不到該魚隻', profile, tank }
			if (tank.fish.length <= 1) {
				return {
					ok: false,
					error: 'LAST_FISH',
					message: '至少保留 1 條魚陪伴魚缸喔！',
					profile,
					tank,
				}
			}
			const [removed] = tank.fish.splice(idx, 1)
			const spec = FISH_SPECIES_MAP[removed!.speciesId] ?? FISH_SPECIES[0]!
			const stageMul = removed!.stage === 'adult' ? 1.2 : removed!.stage === 'juvenile' ? 1.0 : 0.7
			const mutMul =
				removed!.mutation === 'iridescent'
					? 2.0
					: removed!.mutation === 'golden'
						? 1.6
						: removed!.mutation === 'albino'
							? 1.35
							: 1.0
			const payout = Math.max(4, Math.round(spec.sellValue * stageMul * mutMul))
			profile.coins += payout
			profile.updatedAt = now
			return {
				ok: true,
				message: `已售出 ${spec.emoji} ${spec.name}，獲得 ⭐${payout}`,
				profile,
				tank,
				events,
			}
		}
		case 'buy_decor': {
			const def = DECOR_CATALOG_MAP[action.decorId]
			if (!def) return { ok: false, error: 'UNKNOWN_DECOR', message: '找不到該造景', profile, tank }
			if (tank.decor.length >= MAX_DECOR_PER_TANK) {
				return {
					ok: false,
					error: 'DECOR_FULL',
					message: `造景已達上限（${MAX_DECOR_PER_TANK} 件）`,
					profile,
					tank,
				}
			}
			if (profile.coins < def.price) {
				return {
					ok: false,
					error: 'NO_COINS',
					message: `星幣不足（需要 ⭐${def.price}）`,
					profile,
					tank,
				}
			}
			profile.coins -= def.price
			tank.decor.push({
				id: `d_${randomUUID().slice(0, 8)}`,
				decorId: def.id,
				x: round1(clamp(action.x ?? (rng() - 0.5) * 4.2, -2.6, 2.6)),
				z: round1(clamp(action.z ?? (rng() - 0.5) * 1.4 - 0.15, -0.95, 0.75)),
				rotY: round1(action.rotY ?? rng() * Math.PI * 2),
				scale: round1(clamp(action.scale ?? def.scale, 0.65, 1.4)),
			})
			profile.updatedAt = now
			return {
				ok: true,
				message: `已擺放 ${def.emoji} ${def.name}！`,
				profile,
				tank,
				events,
			}
		}
		case 'remove_decor': {
			const idx = tank.decor.findIndex((d) => d.id === action.itemId)
			if (idx < 0)
				return { ok: false, error: 'DECOR_NOT_FOUND', message: '找不到該造景', profile, tank }
			const [removed] = tank.decor.splice(idx, 1)
			const def = DECOR_CATALOG_MAP[removed!.decorId]
			const refund = def ? Math.floor(def.price * 0.5) : 0
			profile.coins += refund
			profile.updatedAt = now
			return {
				ok: true,
				message: `已回收造景，退回 ⭐${refund}`,
				profile,
				tank,
				events,
			}
		}
		case 'upgrade_equip': {
			const def = EQUIPMENT_CATALOG.find((e) => e.key === action.key)
			if (!def) return { ok: false, error: 'UNKNOWN_EQUIP', message: '找不到設備', profile, tank }
			const curLv = tank.equipment[action.key]
			if (curLv >= def.maxLv) {
				return { ok: false, error: 'MAX_LEVEL', message: `${def.name} 已是最高等級`, profile, tank }
			}
			const nextLv = curLv + 1
			const cost = def.costs[nextLv] ?? 999
			if (profile.coins < cost) {
				return {
					ok: false,
					error: 'NO_COINS',
					message: `星幣不足（需要 ⭐${cost}）`,
					profile,
					tank,
				}
			}
			profile.coins -= cost
			tank.equipment[action.key] = nextLv
			if (action.key === 'filterLv')
				tank.water.clarity = round1(clamp(tank.water.clarity + 14, 0, 100))
			if (action.key === 'bubblerLv')
				tank.water.oxygen = round1(clamp(tank.water.oxygen + 16, 0, 100))
			if (action.key === 'heaterLv') tank.water.tempC = 25.0
			profile.updatedAt = now
			return {
				ok: true,
				message: `${def.emoji} ${def.name} 升至 Lv.${nextLv}！`,
				profile,
				tank,
				events,
			}
		}
		case 'set_light': {
			if (!['day', 'sunset', 'moon', 'plant'].includes(action.mode)) {
				return { ok: false, error: 'INVALID_LIGHT', profile, tank }
			}
			tank.equipment.lightMode = action.mode
			profile.updatedAt = now
			return { ok: true, message: '已切換缸燈光譜', profile, tank, events }
		}
		case 'set_theme': {
			if (!['ada_planted', 'coral_reef', 'zen_iwagumi'].includes(action.theme)) {
				return { ok: false, error: 'INVALID_THEME', profile, tank }
			}
			tank.theme = action.theme
			profile.updatedAt = now
			return { ok: true, message: '已切換底床主題', profile, tank, events }
		}
		case 'breed': {
			if (tank.eggs.length >= MAX_EGGS_PER_TANK) {
				return { ok: false, error: 'EGGS_FULL', message: '魚卵已達上限，請等待孵化', profile, tank }
			}
			const counts = new Map<string, number>()
			for (const f of tank.fish) {
				if (f.stage === 'adult' && f.health >= 60) {
					counts.set(f.speciesId, (counts.get(f.speciesId) ?? 0) + 1)
				}
			}
			let chosen =
				action.speciesId && (counts.get(action.speciesId) ?? 0) >= 2 ? action.speciesId : ''
			if (!chosen) {
				for (const [sp, cnt] of counts.entries()) {
					if (cnt >= 2) {
						chosen = sp
						break
					}
				}
			}
			if (!chosen) {
				return {
					ok: false,
					error: 'NO_PAIR',
					message: '需要至少 2 條健康的同種成魚才能繁殖配對',
					profile,
					tank,
				}
			}
			const mut = pickMutation(rng, true)
			tank.eggs.push({
				id: `e_${randomUUID().slice(0, 8)}`,
				speciesId: chosen,
				mutation: mut,
				progress: 0,
				laidAt: now,
				hatchDurationMs: 2 * 60_000, // 2 分鐘孵化，方便玩家立即體驗養成
			})
			tank.stats.totalBred += 1
			profile.updatedAt = now
			const spec = FISH_SPECIES_MAP[chosen]
			return {
				ok: true,
				message: `🥚 ${spec?.emoji ?? '🐠'} ${spec?.name ?? ''} 配對產卵了！`,
				profile,
				tank,
				events,
			}
		}
		case 'collect_pearl': {
			if (tank.pearls.length === 0) {
				return { ok: false, error: 'NO_PEARL', message: '目前沒有可撿拾的珍珠', profile, tank }
			}
			if (action.pearlId) {
				const idx = tank.pearls.findIndex((p) => p.id === action.pearlId)
				if (idx < 0) return { ok: false, error: 'PEARL_NOT_FOUND', profile, tank }
				const [p] = tank.pearls.splice(idx, 1)
				profile.coins += p!.value
				tank.stats.totalPearls += 1
				profile.updatedAt = now
				return {
					ok: true,
					message: `🦪 拾獲珍珠，獲得 ⭐${p!.value}！`,
					profile,
					tank,
					events,
				}
			}
			const sum = tank.pearls.reduce((acc, p) => acc + p.value, 0)
			tank.stats.totalPearls += tank.pearls.length
			tank.pearls = []
			profile.coins += sum
			profile.updatedAt = now
			return {
				ok: true,
				message: `🦪 一次拾獲全部珍珠，獲得 ⭐${sum}！`,
				profile,
				tank,
				events,
			}
		}
		case 'import_island_fish': {
			if (tank.fish.length >= MAX_FISH_PER_TANK) {
				return {
					ok: false,
					error: 'TANK_FULL',
					message: `魚缸已達上限（${MAX_FISH_PER_TANK} 條）`,
					profile,
					tank,
				}
			}
			const mapped = ISLAND_TO_AQUARIUM_SPECIES[action.islandSpecies] ?? action.islandSpecies
			const spec = FISH_SPECIES_MAP[mapped]
			if (!spec) {
				return { ok: false, error: 'UNKNOWN_SPECIES', message: '無法辨識的島嶼魚種', profile, tank }
			}
			const mut = pickMutation(rng, true)
			const imported = createDefaultFish(spec.id, now, {
				stage: 'adult',
				mutation: mut,
				sizeCm: action.cm,
				nickname: action.nickname,
				fromIsland: true,
			})
			tank.fish.push(imported)
			recordEncyclopedia(profile, imported, now)
			tank.stats.totalImported += 1
			profile.updatedAt = now
			return {
				ok: true,
				message: `🏝️ 已將島上釣到的 ${spec.emoji} ${spec.name} 放進水族箱！`,
				profile,
				tank,
				events,
			}
		}
		case 'tap_glass': {
			profile.updatedAt = now
			return { ok: true, message: '咚！魚群受到小驚喜四處游開了', profile, tank, events }
		}
		case 'sync_coins': {
			if (Number.isFinite(action.coins) && action.coins >= 0) {
				profile.coins = Math.floor(action.coins)
				profile.updatedAt = now
			}
			return { ok: true, profile, tank, events }
		}
		case 'rename_tank': {
			const clean = String(action.name || '')
				.trim()
				.slice(0, 20)
			if (clean) tank.name = clean
			profile.updatedAt = now
			return { ok: true, message: `已更名為「${tank.name}」`, profile, tank, events }
		}
	}
}

export interface MemberTankSummary {
	uid: string
	ownerName: string
	tankName: string
	theme: TankThemeId
	fishCount: number
	clarity: number
	lightMode: LightMode
	pearlsCount: number
	fishPreview: Array<{ speciesId: string; emoji: string; mutation: FishMutation }>
	isMe: boolean
	isDemo?: boolean
}

export interface AquariumHallView {
	groupTank: {
		name: string
		theme: TankThemeId
		lightMode: LightMode
		clarity: number
		totalFeeds: number
		fish: AquariumFish[]
	}
	memberTanks: MemberTankSummary[]
}

export class AquariumStore {
	private readonly profiles = new Map<string, AquariumProfile>()
	private readonly pending = new Set<Promise<void>>()
	private backend: KvBackend | null = null
	private groupFeedCount = 0
	private groupLightMode: LightMode = 'day'

	async init(backend: KvBackend): Promise<number> {
		this.backend = backend
		const docs = await backend.list<Record<string, unknown>>(AQUARIUM_COL)
		for (const { id, data } of docs) {
			if (typeof data.uid === 'string' && data.tanks && typeof data.tanks === 'object') {
				this.profiles.set(data.uid, data as unknown as AquariumProfile)
			} else if (id && data.tanks) {
				this.profiles.set(id, data as unknown as AquariumProfile)
			}
		}
		return this.profiles.size
	}

	private persist(profile: AquariumProfile): void {
		if (!this.backend) return
		const p = this.backend
			.set(
				AQUARIUM_COL,
				profile.uid,
				structuredClone(profile) as unknown as Record<string, unknown>,
			)
			.catch((err) => {
				console.error('[aquarium] 持久化失敗：', err)
			})
		this.pending.add(p)
		p.finally(() => this.pending.delete(p))
	}

	async flush(): Promise<void> {
		while (this.pending.size > 0) {
			await Promise.allSettled([...this.pending])
		}
	}

	getProfile(
		uid: string,
		name = '館長',
		now = Date.now(),
	): {
		profile: AquariumProfile
		tank: AquariumTankState
		events: Array<{ kind: string; text: string; value?: number }>
	} {
		const key = uid || 'guest'
		let profile = this.profiles.get(key)
		if (!profile) {
			profile = createDefaultProfile(key, name, now)
			this.profiles.set(key, profile)
			this.persist(profile)
			return { profile, tank: getActiveTank(profile), events: [] }
		}
		if (name && name !== '館長' && profile.name !== name) {
			profile.name = name.slice(0, 24)
		}
		const events = tickAquariumState(profile, now)
		if (events.length > 0) this.persist(profile)
		return { profile, tank: getActiveTank(profile), events }
	}

	/** 取得第 1 層「水族館大廳」檢視：群組超大魚缸＋所有成員的個人小魚缸列表 */
	getHallView(myUid: string, myName = '館長', now = Date.now()): AquariumHallView {
		// 確保自己至少有一座個人魚缸
		this.getProfile(myUid, myName, now)
		const memberTanks: MemberTankSummary[] = []
		const groupFish: AquariumFish[] = []

		for (const p of this.profiles.values()) {
			const t = getActiveTank(p)
			const preview = t.fish.slice(0, 4).map((f) => ({
				speciesId: f.speciesId,
				emoji: FISH_SPECIES_MAP[f.speciesId]?.emoji ?? '🐠',
				mutation: f.mutation,
			}))
			memberTanks.push({
				uid: p.uid,
				ownerName: p.name,
				tankName: t.name,
				theme: t.theme,
				fishCount: t.fish.length,
				clarity: Math.round(t.water.clarity),
				lightMode: t.equipment.lightMode,
				pearlsCount: t.pearls.length,
				fishPreview: preview,
				isMe: p.uid === myUid,
			})
			for (const f of t.fish.slice(0, 4)) {
				if (groupFish.length < 24) groupFish.push(f)
			}
		}

		// 若群組裡只有 1~2 座個人缸，補上可愛的 NPC 示範展缸讓大廳一開館就有生氣
		if (memberTanks.length < 3) {
			const demos: Array<{
				uid: string
				ownerName: string
				tankName: string
				theme: TankThemeId
				lightMode: LightMode
				species: string[]
			}> = [
				{
					uid: 'demo_orange',
					ownerName: '小橘',
					tankName: '珊瑚陽光小缸',
					theme: 'coral_reef',
					lightMode: 'sunset',
					species: ['clownfish', 'puffer', 'guppy'],
				},
				{
					uid: 'demo_blue',
					ownerName: '阿藍',
					tankName: '深海霓虹生態缸',
					theme: 'zen_iwagumi',
					lightMode: 'moon',
					species: ['neon_tetra', 'angelfish', 'discus', 'koi'],
				},
			]
			for (const dm of demos) {
				if (memberTanks.some((m) => m.uid === dm.uid)) continue
				memberTanks.push({
					uid: dm.uid,
					ownerName: dm.ownerName,
					tankName: dm.tankName,
					theme: dm.theme,
					fishCount: dm.species.length,
					clarity: 94,
					lightMode: dm.lightMode,
					pearlsCount: 0,
					fishPreview: dm.species.map((sp) => ({
						speciesId: sp,
						emoji: FISH_SPECIES_MAP[sp]?.emoji ?? '🐠',
						mutation: 'normal',
					})),
					isMe: false,
					isDemo: true,
				})
				for (const sp of dm.species) {
					if (groupFish.length < 24) {
						groupFish.push(createDefaultFish(sp, now, { stage: 'adult' }))
					}
				}
			}
		}

		// 讓自己的魚缸排在最前面
		memberTanks.sort((a, b) => Number(b.isMe) - Number(a.isMe))

		return {
			groupTank: {
				name: '群組超大生態展示缸',
				theme: 'coral_reef',
				lightMode: this.groupLightMode,
				clarity: 96,
				totalFeeds: this.groupFeedCount,
				fish: groupFish,
			},
			memberTanks,
		}
	}

	feedGroupTank(_uid: string, _name = '館長', now = Date.now()): AquariumHallView {
		this.groupFeedCount += 1
		return this.getHallView(_uid, _name, now)
	}

	setGroupLight(mode: LightMode): void {
		if (['day', 'sunset', 'moon', 'plant'].includes(mode)) this.groupLightMode = mode
	}

	applyAction(
		uid: string,
		name: string,
		action: AquariumAction,
		now = Date.now(),
	): AquariumActionResult {
		const { profile } = this.getProfile(uid, name, now)
		const res = applyAquariumAction(profile, action, now)
		if (res.ok) this.persist(profile)
		return res
	}
}

export const aquariumStore = new AquariumStore()
