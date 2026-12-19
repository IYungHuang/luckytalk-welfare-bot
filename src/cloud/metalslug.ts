// 2–4 人線上合作橫向捲軸射擊（IRON SQUAD / 鋼鐵突擊）多人房間引擎

export type MetalStageId = 'jungle' | 'beach' | 'desert' | 'citadel'
export type MetalStatus = 'lobby' | 'playing' | 'victory' | 'gameover'
export type MetalWeaponId = 'P' | 'H' | 'S' | 'R' | 'F'

export interface MetalStageMeta {
	id: MetalStageId
	name: string
	emoji: string
	subtitle: string
	length: number
	bossName: string
	bossMaxHp: number
}

export const METAL_STAGES: Record<MetalStageId, MetalStageMeta> = {
	jungle: {
		id: 'jungle',
		name: 'M1 叢林瀑布',
		emoji: '🌴',
		subtitle: '熱帶雨林瀑布橋樑・關底 BOSS：鐵壁巨獸裝甲車',
		length: 7600,
		bossName: 'IRON FORTRESS 鐵壁巨獸',
		bossMaxHp: 160,
	},
	beach: {
		id: 'beach',
		name: 'M2 搶灘殘骸',
		emoji: '🏖️',
		subtitle: '擱淺戰艦海岸防線・關底 BOSS：巨螯裝甲蟹',
		length: 8000,
		bossName: 'GIANT HERMIT 巨螯裝甲蟹',
		bossMaxHp: 190,
	},
	desert: {
		id: 'desert',
		name: 'M3 沙漠峽谷',
		emoji: '🏜️',
		subtitle: '夕陽紅岩運兵峽谷・關底 BOSS：沙暴重砲車',
		length: 8300,
		bossName: 'SAND SCORPION 沙暴重砲車',
		bossMaxHp: 210,
	},
	citadel: {
		id: 'citadel',
		name: 'M4 廢墟要塞',
		emoji: '🏚️',
		subtitle: '戰火都市探照燈夜空・關底 BOSS：赤紅女武神空艇',
		length: 8700,
		bossName: 'SKY DREADNOUGHT 赤紅女武神',
		bossMaxHp: 240,
	},
}

export const METAL_MAX_PLAYERS = 4
export const METAL_START_LIVES = 5
export const METAL_START_GRENADES = 6
/** 本輪 Boss 血量倍率（+20%） */
export const METAL_BOSS_HP_MULT = 1.2
/** 全員準備或房主強制開始後的倒數（毫秒） */
export const METAL_COUNTDOWN_MS = 3000
export type MetalCharId = 0 | 1 | 2 | 3

export interface MetalCharLoadout {
	weapon: MetalWeaponId
	ammo: number
	grenades: number
	armor: number
}

/** 角色開局配備（依選人卡定位；子彈打完回手槍由前端處理） */
export const METAL_CHAR_LOADOUT: Record<MetalCharId, MetalCharLoadout> = {
	// 赤隼：重機槍 H 60 發
	0: { weapon: 'H', ammo: 60, grenades: METAL_START_GRENADES, armor: 0 },
	// 蒼鏡：開局 1 層護甲
	1: { weapon: 'P', ammo: 999, grenades: METAL_START_GRENADES, armor: 1 },
	// 影狼：火箭 R 15 發
	2: { weapon: 'R', ammo: 15, grenades: METAL_START_GRENADES, armor: 0 },
	// 金雀：手榴彈 10 顆（其他人 6 顆）
	3: { weapon: 'P', ammo: 999, grenades: 10, armor: 0 },
}

function toCharId(v: unknown): MetalCharId | undefined {
	const n = Number(v)
	return n === 0 || n === 1 || n === 2 || n === 3 ? n : undefined
}

export interface MetalPlayerState {
	uid: string
	name: string
	/** 玩家編號（P1–P4，依加入順序），決定代表色 */
	slot: 0 | 1 | 2 | 3
	/** 角色外觀（0 赤隼／1 蒼鏡／2 影狼／3 金雀），可重複；舊資料無此欄時以 slot 代替 */
	charId?: MetalCharId
	/** 大廳準備狀態 */
	ready?: boolean
	x: number
	y: number
	vx: number
	vy: number
	facing: 1 | -1
	aimY: -1 | 0 | 1
	crouch: boolean
	onGround: boolean
	shooting: boolean
	knife: boolean
	inTank: boolean
	alive: boolean
	invuln: boolean
	lives: number
	weapon: MetalWeaponId
	ammo: number
	grenades: number
	armor: number
	/** 本局拾取／結算用金幣（僅供結算面板顯示，同步可不帶） */
	coins?: number
	score: number
	kills: number
	pows: number
	updatedAt: number
}

export interface MetalTankState {
	x: number
	y: number
	hp: number
	maxHp: number
	driverUid: string | null
	facing: 1 | -1
	destroyed: boolean
}

export interface MetalShotEvent {
	id: string
	uid: string
	kind: 'bullet' | 'grenade' | 'shell'
	weapon: MetalWeaponId
	x: number
	y: number
	vx: number
	vy: number
	at: number
}

export const METAL_ENEMY_TYPES = ['soldier', 'grenadier', 'shield', 'heli', 'truck'] as const
export type MetalEnemyType = (typeof METAL_ENEMY_TYPES)[number]

export interface MetalEnemySnapshot {
	id: string
	/** 敵人類型：非房主端遇到本機沒有的敵人（伏擊波次、卡車放兵）時依此生成 */
	type?: MetalEnemyType
	maxHp?: number
	x: number
	y: number
	vx: number
	facing: 1 | -1
	hp: number
}

/** 房主權威 Boss 出招事件：隊友端依 seq 重播同一招（同招式、同瞄準點、同落石空檔） */
export interface MetalBossAttack {
	seq: number
	idx: number
	tx: number
	ty: number
	gap: number
	hoverT: number
	/** 瞄準／追蹤目標隊員 uid（追蹤飛彈各端都追同一人） */
	tu?: string
	/** 房主預抽的下一招 idx（各端蓄力預警對齊） */
	next?: number
}

export interface MetalRoomState {
	status: MetalStatus
	stageId: MetalStageId
	round: number
	/** 已寫入排行榜的局號（避免同局重複累計） */
	recordedRound?: number
	/** 倒數結束時間（0＝未倒數） */
	launchAt?: number
	/** 倒數是否由房主強制發起（強制倒數不因有人取消準備而中止） */
	launchForced?: boolean
	seed: number
	hostUid: string | null
	startedAt: number
	finishedAt: number
	cameraX: number
	bossHp: number
	bossMaxHp: number
	bossActive: boolean
	killedIds: string[]
	rescuedPowIds: string[]
	brokenCrateIds: string[]
	explodedBarrelIds: string[]
	destroyedTowerIds: string[]
	detonatedMineIds: string[]
	oilWellHp: Record<string, number>
	foundSecretIds: string[]
	clearedAmbushIds: string[]
	/** 房主權威：已觸發的伏擊戰 id → 目前波次（0 起算） */
	ambushWaves: Record<string, number>
	bossAttack: MetalBossAttack | null
	recentShots: MetalShotEvent[]
	liveEnemies: MetalEnemySnapshot[]
	tank: MetalTankState
	players: Record<string, MetalPlayerState>
}

export function newMetalTank(stageId: MetalStageId): MetalTankState {
	const tankXMap: Record<MetalStageId, number> = {
		jungle: 3500,
		beach: 3700,
		desert: 3850,
		citadel: 4050,
	}
	return {
		x: tankXMap[stageId] ?? 3500,
		y: 320,
		hp: 4,
		maxHp: 4,
		driverUid: null,
		facing: 1,
		destroyed: false,
	}
}

export function newMetalRoom(round = 1): MetalRoomState {
	const stageId: MetalStageId = 'jungle'
	const stage = METAL_STAGES[stageId]
	return {
		status: 'lobby',
		stageId,
		round,
		recordedRound: 0,
		launchAt: 0,
		launchForced: false,
		seed: 2025,
		hostUid: null,
		startedAt: 0,
		finishedAt: 0,
		cameraX: 0,
		bossHp: stage.bossMaxHp,
		bossMaxHp: stage.bossMaxHp,
		bossActive: false,
		killedIds: [],
		rescuedPowIds: [],
		brokenCrateIds: [],
		explodedBarrelIds: [],
		destroyedTowerIds: [],
		detonatedMineIds: [],
		oilWellHp: {},
		foundSecretIds: [],
		clearedAmbushIds: [],
		ambushWaves: {},
		bossAttack: null,
		recentShots: [],
		liveEnemies: [],
		tank: newMetalTank(stageId),
		players: {},
	}
}

export function joinMetalRoom(
	room: MetalRoomState,
	player: { uid: string; name: string },
	now = Date.now(),
	charId?: unknown,
): boolean {
	const wantChar = toCharId(charId)
	const existing = room.players[player.uid]
	if (existing) {
		existing.name = player.name
		if (wantChar !== undefined && room.status !== 'playing') existing.charId = wantChar
		existing.updatedAt = now
		if (!room.hostUid) room.hostUid = player.uid
		return true
	}
	const list = Object.values(room.players)
	if (list.length >= METAL_MAX_PLAYERS) return false

	const usedSlots = new Set(list.map((p) => p.slot))
	const slot = ([0, 1, 2, 3].find((s) => !usedSlots.has(s as 0 | 1 | 2 | 3)) ?? 0) as 0 | 1 | 2 | 3

	room.players[player.uid] = {
		uid: player.uid,
		name: player.name,
		slot,
		charId: wantChar ?? slot,
		ready: false,
		x: 110 + slot * 42,
		y: 320,
		vx: 0,
		vy: 0,
		facing: 1,
		aimY: 0,
		crouch: false,
		onGround: true,
		shooting: false,
		knife: false,
		inTank: false,
		alive: true,
		invuln: false,
		lives: METAL_START_LIVES,
		weapon: 'P',
		ammo: 999,
		grenades: METAL_START_GRENADES,
		armor: 0,
		coins: 0,
		score: 0,
		kills: 0,
		pows: 0,
		updatedAt: now,
	}
	if (!room.hostUid) room.hostUid = player.uid
	return true
}

export function leaveMetalRoom(room: MetalRoomState, uid: string): void {
	if (room.tank.driverUid === uid) {
		room.tank.driverUid = null
	}
	delete room.players[uid]
	const remaining = Object.keys(room.players)
	if (remaining.length === 0) {
		room.launchAt = 0
		room.launchForced = false
	}
	if (room.hostUid === uid) {
		room.hostUid = remaining[0] ?? null
	}
	if (remaining.length === 0 && room.status !== 'lobby') {
		resetMetalToLobby(room)
	}
}

export function configureMetalRoom(room: MetalRoomState, opts: { stageId?: string }): void {
	if (room.status === 'playing') return
	if (opts.stageId && opts.stageId in METAL_STAGES) {
		room.stageId = opts.stageId as MetalStageId
		const st = METAL_STAGES[room.stageId]
		room.bossHp = st.bossMaxHp
		room.bossMaxHp = st.bossMaxHp
		room.tank = newMetalTank(room.stageId)
	}
}

export function startMetalMission(
	room: MetalRoomState,
	starter: { uid: string; name: string },
	now = Date.now(),
): void {
	if (!room.players[starter.uid]) {
		joinMetalRoom(room, starter, now)
	}
	const st = METAL_STAGES[room.stageId] ?? METAL_STAGES.jungle
	const players = Object.values(room.players).sort((a, b) => a.slot - b.slot)
	// 多人合作時 Boss 血量隨人數比例提升（1P=1.0, 2P=1.45, 3P=1.90, 4P=2.35），並套用本輪 +20%
	const scale = 1 + Math.max(0, players.length - 1) * 0.45
	const bossMaxHp = Math.round(st.bossMaxHp * scale * METAL_BOSS_HP_MULT)

	players.forEach((p, idx) => {
		p.x = 110 + idx * 42
		p.y = 320
		p.vx = 0
		p.vy = 0
		p.facing = 1
		p.aimY = 0
		p.crouch = false
		p.onGround = true
		p.shooting = false
		p.knife = false
		p.inTank = false
		p.alive = true
		p.invuln = true
		p.lives = METAL_START_LIVES
		// 依角色套用開局配備（舊資料無 charId 時以 slot 當角色）
		const cid: MetalCharId = toCharId(p.charId) ?? toCharId(p.slot) ?? 0
		const loadout = METAL_CHAR_LOADOUT[cid]
		p.weapon = loadout.weapon
		p.ammo = loadout.ammo
		p.grenades = loadout.grenades
		p.armor = loadout.armor
		p.coins = 0
		p.score = 0
		p.kills = 0
		p.pows = 0
		p.updatedAt = now
	})

	for (const p of players) p.ready = false
	room.launchAt = 0
	room.launchForced = false
	room.round += 1
	room.seed = (now % 999983) + 31
	room.status = 'playing'
	room.startedAt = now
	room.finishedAt = 0
	room.cameraX = 0
	room.bossHp = bossMaxHp
	room.bossMaxHp = bossMaxHp
	room.bossActive = false
	room.killedIds = []
	room.rescuedPowIds = []
	room.brokenCrateIds = []
	room.explodedBarrelIds = []
	room.destroyedTowerIds = []
	room.detonatedMineIds = []
	room.oilWellHp = {}
	room.foundSecretIds = []
	room.clearedAmbushIds = []
	room.ambushWaves = {}
	room.bossAttack = null
	room.recentShots = []
	room.liveEnemies = []
	room.tank = newMetalTank(room.stageId)
}

export function resetMetalToLobby(room: MetalRoomState): void {
	const st = METAL_STAGES[room.stageId] ?? METAL_STAGES.jungle
	room.status = 'lobby'
	room.launchAt = 0
	room.launchForced = false
	room.startedAt = 0
	room.finishedAt = 0
	room.cameraX = 0
	room.bossHp = st.bossMaxHp
	room.bossMaxHp = st.bossMaxHp
	room.bossActive = false
	room.killedIds = []
	room.rescuedPowIds = []
	room.brokenCrateIds = []
	room.explodedBarrelIds = []
	room.destroyedTowerIds = []
	room.detonatedMineIds = []
	room.oilWellHp = {}
	room.foundSecretIds = []
	room.clearedAmbushIds = []
	room.ambushWaves = {}
	room.bossAttack = null
	room.recentShots = []
	room.liveEnemies = []
	room.tank = newMetalTank(room.stageId)
	for (const p of Object.values(room.players)) {
		p.inTank = false
		p.ready = false
		p.alive = true
		p.lives = METAL_START_LIVES
		p.weapon = 'P'
		p.ammo = 999
		p.grenades = METAL_START_GRENADES
		p.armor = 0
		p.coins = 0
		p.score = 0
		p.kills = 0
		p.pows = 0
	}
}

/** 換角色（僅大廳／結算時可換，可與隊友重複） */
export function setMetalChar(room: MetalRoomState, uid: string, charId: unknown): boolean {
	const p = room.players[uid]
	const c = toCharId(charId)
	if (!p || c === undefined || room.status === 'playing') return false
	p.charId = c
	return true
}

/** 切換準備；全員準備即開始倒數，非強制倒數中有人取消則中止 */
export function setMetalReady(
	room: MetalRoomState,
	uid: string,
	ready: boolean,
	now = Date.now(),
): boolean {
	const p = room.players[uid]
	if (!p || room.status === 'playing') return false
	p.ready = ready
	const list = Object.values(room.players)
	if (ready && !room.launchAt && list.length > 0 && list.every((x) => x.ready)) {
		room.launchAt = now + METAL_COUNTDOWN_MS
		room.launchForced = false
	} else if (!ready && room.launchAt && !room.launchForced) {
		room.launchAt = 0
	}
	return true
}

/**
 * 「開始任務」：單人直接開局；房主強制倒數；其他隊員視同按下準備。
 * 回傳 'started'（已開局）、'countdown'（倒數中）或 'ready'（已準備，等待他人）。
 */
export function requestMetalStart(
	room: MetalRoomState,
	starter: { uid: string; name: string },
	now = Date.now(),
	charId?: unknown,
): 'started' | 'countdown' | 'ready' {
	if (room.status === 'playing') return 'started'
	if (!room.players[starter.uid]) joinMetalRoom(room, starter, now, charId)
	// 小隊已滿而加不進來的旁觀者不能發動開局
	if (!room.players[starter.uid]) return room.launchAt ? 'countdown' : 'ready'
	if (Object.keys(room.players).length <= 1) {
		startMetalMission(room, starter, now)
		return 'started'
	}
	if (room.hostUid === starter.uid) {
		if (!room.launchAt) room.launchAt = now + METAL_COUNTDOWN_MS
		room.launchForced = true
		return 'countdown'
	}
	setMetalReady(room, starter.uid, true, now)
	return room.launchAt ? 'countdown' : 'ready'
}

/** 倒數到期才開局；可重複呼叫（冪等），只有第一次會真的開局 */
export function tickMetalLaunch(room: MetalRoomState, now = Date.now()): boolean {
	if (room.status === 'playing' || !room.launchAt || now < room.launchAt) return false
	const hostUid =
		room.hostUid && room.players[room.hostUid] ? room.hostUid : Object.keys(room.players)[0]
	if (!hostUid) {
		room.launchAt = 0
		room.launchForced = false
		return false
	}
	const host = room.players[hostUid]!
	startMetalMission(room, { uid: host.uid, name: host.name }, now)
	return true
}

export interface SyncMetalInput {
	x: number
	y: number
	vx: number
	vy: number
	facing: number
	aimY: number
	crouch: boolean
	onGround?: boolean
	shooting: boolean
	knife: boolean
	inTank: boolean
	alive: boolean
	invuln: boolean
	lives: number
	weapon: string
	ammo: number
	grenades: number
	armor?: number
	coins?: number
	score: number
	kills: number
	pows: number
	cameraX?: number
	bossDamage?: number
	bossActive?: boolean
	killedIds?: string[]
	rescuedPowIds?: string[]
	brokenCrateIds?: string[]
	explodedBarrelIds?: string[]
	destroyedTowerIds?: string[]
	detonatedMineIds?: string[]
	oilWellDamage?: Record<string, number>
	foundSecretIds?: string[]
	clearedAmbushIds?: string[]
	ambushWaves?: Record<string, number>
	bossAttack?: Partial<MetalBossAttack> | null
	shots?: Array<{
		id: string
		kind: 'bullet' | 'grenade' | 'shell'
		weapon: string
		x: number
		y: number
		vx: number
		vy: number
	}>
	liveEnemies?: MetalEnemySnapshot[]
	tank?: {
		x: number
		y: number
		hp: number
		facing: number
		destroyed: boolean
		action?: 'board' | 'exit' | 'none'
	}
}

const VALID_WEAPONS = new Set<MetalWeaponId>(['P', 'H', 'S', 'R', 'F'])

function appendUniqueIds(target: string[], incoming: string[] | undefined, cap = 240): void {
	if (!incoming || incoming.length === 0) return
	const existing = new Set(target)
	for (const raw of incoming) {
		if (typeof raw !== 'string' || raw.length === 0 || raw.length > 40) continue
		if (!existing.has(raw) && target.length < cap) {
			existing.add(raw)
			target.push(raw)
		}
	}
}

export function syncMetalPlayer(
	room: MetalRoomState,
	player: { uid: string; name: string },
	input: SyncMetalInput,
	now = Date.now(),
): { justFinished: boolean } {
	const prevStatus = room.status
	if (room.status !== 'playing') {
		return { justFinished: false }
	}
	if (!room.players[player.uid]) {
		const joined = joinMetalRoom(room, player, now)
		if (!joined) return { justFinished: false }
	}
	const p = room.players[player.uid]
	const st = METAL_STAGES[room.stageId] ?? METAL_STAGES.jungle

	p.name = player.name
	p.x = Math.max(0, Math.min(st.length + 400, Number(input.x) || 0))
	p.y = Math.max(-100, Math.min(420, Number(input.y) || 320))
	p.vx = Math.max(-600, Math.min(600, Number(input.vx) || 0))
	p.vy = Math.max(-900, Math.min(900, Number(input.vy) || 0))
	p.facing = input.facing < 0 ? -1 : 1
	p.aimY = input.aimY < 0 ? -1 : input.aimY > 0 ? 1 : 0
	p.crouch = Boolean(input.crouch)
	p.onGround = input.onGround !== undefined ? Boolean(input.onGround) : true
	p.shooting = Boolean(input.shooting)
	p.knife = Boolean(input.knife)
	p.alive = Boolean(input.alive)
	p.invuln = Boolean(input.invuln)
	p.lives = Math.max(0, Math.min(9, Math.floor(Number(input.lives) || 0)))
	p.weapon = VALID_WEAPONS.has(input.weapon as MetalWeaponId)
		? (input.weapon as MetalWeaponId)
		: 'P'
	p.ammo = Math.max(0, Math.min(999, Math.floor(Number(input.ammo) || 0)))
	p.grenades = Math.max(0, Math.min(10, Math.floor(Number(input.grenades) || 0)))
	if (input.armor !== undefined) {
		p.armor = Math.max(0, Math.min(3, Math.floor(Number(input.armor) || 0)))
	}
	if (input.coins !== undefined)
		p.coins = Math.max(p.coins ?? 0, Math.min(999, Math.floor(Number(input.coins) || 0)))
	p.score = Math.max(p.score, Math.min(9_999_999, Math.floor(Number(input.score) || 0)))
	p.kills = Math.max(p.kills, Math.min(9999, Math.floor(Number(input.kills) || 0)))
	p.pows = Math.max(p.pows, Math.min(99, Math.floor(Number(input.pows) || 0)))
	p.updatedAt = now

	// 鏡頭只前進不後退（橫向捲軸合作推進）
	if (typeof input.cameraX === 'number' && Number.isFinite(input.cameraX)) {
		room.cameraX = Math.max(room.cameraX, Math.min(st.length, input.cameraX))
	}

	// 相容舊版房間結構
	if (!room.explodedBarrelIds) room.explodedBarrelIds = []
	if (!room.destroyedTowerIds) room.destroyedTowerIds = []
	if (!room.detonatedMineIds) room.detonatedMineIds = []
	if (!room.oilWellHp) room.oilWellHp = {}
	if (!room.foundSecretIds) room.foundSecretIds = []
	if (!room.clearedAmbushIds) room.clearedAmbushIds = []
	if (!room.ambushWaves) room.ambushWaves = {}
	if (!room.recentShots) room.recentShots = []
	if (!room.liveEnemies) room.liveEnemies = []

	// 合併已擊殺敵人 / 已救戰俘 / 已破壞箱子 / 油桶 / 瞭望塔 / 地雷 / 隱藏點 / 伏擊戰
	appendUniqueIds(room.killedIds, input.killedIds)
	appendUniqueIds(room.rescuedPowIds, input.rescuedPowIds)
	appendUniqueIds(room.brokenCrateIds, input.brokenCrateIds)
	appendUniqueIds(room.explodedBarrelIds, input.explodedBarrelIds)
	appendUniqueIds(room.destroyedTowerIds, input.destroyedTowerIds)
	appendUniqueIds(room.detonatedMineIds, input.detonatedMineIds)
	appendUniqueIds(room.foundSecretIds, input.foundSecretIds)
	// 伏擊戰觸發與清除只認房主（避免各端各自觸發、各自判定清場造成不同步）
	if (player.uid === room.hostUid) {
		appendUniqueIds(room.clearedAmbushIds, input.clearedAmbushIds)
		const ba = input.bossAttack
		if (ba && typeof ba === 'object') {
			const seq = Math.floor(Number(ba.seq) || 0)
			if (seq > (room.bossAttack?.seq ?? 0) && seq < 1_000_000) {
				room.bossAttack = {
					seq,
					idx: Math.max(0, Math.min(9, Math.floor(Number(ba.idx) || 0))),
					tx: Math.max(-200, Math.min(st.length + 500, Math.round(Number(ba.tx) || 0))),
					ty: Math.max(-100, Math.min(420, Math.round(Number(ba.ty) || 320))),
					gap: Math.max(0, Math.min(9, Math.floor(Number(ba.gap) || 0))),
					hoverT: Math.max(0, Math.min(100_000, Number(ba.hoverT) || 0)),
					...(typeof ba.tu === 'string' && ba.tu.length > 0 && ba.tu.length <= 64
						? { tu: ba.tu }
						: {}),
					...(typeof ba.next === 'number' && Number.isFinite(ba.next)
						? { next: Math.max(0, Math.min(9, Math.floor(ba.next))) }
						: {}),
				}
			}
		}
		if (input.ambushWaves && typeof input.ambushWaves === 'object') {
			let count = 0
			for (const [id, raw] of Object.entries(input.ambushWaves)) {
				if (++count > 8) break
				if (!/^amb_\d{1,2}$/.test(id)) continue
				const wave = Math.max(0, Math.min(9, Math.floor(Number(raw) || 0)))
				room.ambushWaves[id] = Math.max(room.ambushWaves[id] ?? 0, wave)
			}
		}
	}

	// 同步 M3 噴油井血量（各隊員傷害累計扣血）
	if (input.oilWellDamage && typeof input.oilWellDamage === 'object') {
		let count = 0
		for (const [id, rawDmg] of Object.entries(input.oilWellDamage)) {
			if (count >= 8) break
			count++
			if (!id || id.length > 20) continue
			const dmg = Math.min(40, Math.floor(Number(rawDmg) || 0))
			if (dmg > 0) {
				const cur = room.oilWellHp[id] ?? 24
				room.oilWellHp[id] = Math.max(0, cur - dmg)
			}
		}
	}

	// 同步隊友射擊與投擲事件（保留最近 1.5 秒內最多 32 筆）
	room.recentShots = room.recentShots.filter((s) => now - s.at <= 1500)
	if (Array.isArray(input.shots) && input.shots.length > 0) {
		const seen = new Set(room.recentShots.map((s) => s.id))
		let added = 0
		for (const raw of input.shots) {
			if (added >= 8) break
			if (!raw || typeof raw.id !== 'string' || raw.id.length === 0 || raw.id.length > 48) {
				continue
			}
			if (seen.has(raw.id)) continue
			seen.add(raw.id)
			const kind = raw.kind === 'grenade' || raw.kind === 'shell' ? raw.kind : 'bullet'
			const weapon = VALID_WEAPONS.has(raw.weapon as MetalWeaponId)
				? (raw.weapon as MetalWeaponId)
				: 'P'
			room.recentShots.push({
				id: raw.id,
				uid: player.uid,
				kind,
				weapon,
				x: Math.max(0, Math.min(st.length + 400, Number(raw.x) || 0)),
				y: Math.max(-100, Math.min(420, Number(raw.y) || 320)),
				vx: Math.max(-1200, Math.min(1200, Number(raw.vx) || 0)),
				vy: Math.max(-1200, Math.min(1200, Number(raw.vy) || 0)),
				at: now,
			})
			added++
		}
		if (room.recentShots.length > 32) {
			room.recentShots = room.recentShots.slice(-32)
		}
	}

	// 房主權威：同步畫面內存活敵兵座標給其他隊友
	if (player.uid === room.hostUid && Array.isArray(input.liveEnemies)) {
		const snaps: MetalEnemySnapshot[] = []
		for (const raw of input.liveEnemies) {
			if (snaps.length >= 24) break
			if (!raw || typeof raw.id !== 'string' || raw.id.length === 0 || raw.id.length > 40) {
				continue
			}
			const type = METAL_ENEMY_TYPES.find((t) => t === raw.type)
			snaps.push({
				id: raw.id,
				...(type ? { type } : {}),
				...(raw.maxHp
					? { maxHp: Math.max(1, Math.min(999, Math.floor(Number(raw.maxHp) || 1))) }
					: {}),
				x: Math.max(-200, Math.min(st.length + 500, Math.round(Number(raw.x) || 0))),
				y: Math.max(-100, Math.min(420, Math.round(Number(raw.y) || 320))),
				vx: Math.max(-600, Math.min(600, Math.round(Number(raw.vx) || 0))),
				facing: raw.facing < 0 ? -1 : 1,
				hp: Math.max(0, Math.min(999, Math.floor(Number(raw.hp) || 0))),
			})
		}
		room.liveEnemies = snaps
	}

	// 戰車同步（單一駕駛權）
	if (input.tank) {
		if (input.tank.action === 'board' && !room.tank.destroyed && !room.tank.driverUid) {
			room.tank.driverUid = player.uid
		} else if (input.tank.action === 'exit' && room.tank.driverUid === player.uid) {
			room.tank.driverUid = null
		}
		if (room.tank.driverUid === player.uid || input.tank.destroyed) {
			room.tank.x = Math.max(0, Math.min(st.length + 300, Number(input.tank.x) || room.tank.x))
			room.tank.y = Math.max(-100, Math.min(420, Number(input.tank.y) || 320))
			room.tank.hp = Math.max(0, Math.min(room.tank.maxHp, Math.floor(Number(input.tank.hp) || 0)))
			room.tank.facing = input.tank.facing < 0 ? -1 : 1
			if (input.tank.destroyed || room.tank.hp <= 0) {
				room.tank.destroyed = true
				room.tank.hp = 0
				room.tank.driverUid = null
			}
		}
	}
	p.inTank = room.tank.driverUid === player.uid && !room.tank.destroyed

	// Boss 戰同步
	if (input.bossActive) {
		room.bossActive = true
	}
	if (typeof input.bossDamage === 'number' && input.bossDamage > 0) {
		const dmg = Math.min(40, Math.floor(input.bossDamage))
		room.bossHp = Math.max(0, room.bossHp - dmg)
	}

	if (room.bossHp <= 0) {
		room.status = 'victory'
		room.finishedAt = now
	} else {
		const allPlayers = Object.values(room.players)
		const allOut = allPlayers.length > 0 && allPlayers.every((pl) => !pl.alive && pl.lives <= 0)
		if (allOut) {
			room.status = 'gameover'
			room.finishedAt = now
		}
	}

	return { justFinished: prevStatus === 'playing' && room.status !== 'playing' }
}

export function formatMetalDuration(ms: number): string {
	if (!ms || ms < 0) return '00:00'
	const totalSec = Math.floor(ms / 1000)
	const m = Math.floor(totalSec / 60)
	const s = totalSec % 60
	return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function formatMetalShare(room: MetalRoomState): string {
	const st = METAL_STAGES[room.stageId] ?? METAL_STAGES.jungle
	const players = Object.values(room.players).sort((a, b) => b.score - a.score)
	const statusText =
		room.status === 'victory'
			? '🏆 MISSION COMPLETE！'
			: room.status === 'gameover'
				? '💀 MISSION FAILED'
				: '⚔️ 任務進行中'
	const elapsed =
		room.startedAt > 0
			? formatMetalDuration((room.finishedAt || Date.now()) - room.startedAt)
			: '00:00'
	const lines = [
		`🪖 **鋼鐵突擊 IRON SQUAD** — ${st.emoji} ${st.name}`,
		`${statusText}（耗時 ${elapsed}）`,
	]
	if (players.length === 0) {
		lines.push('尚無隊員參戰')
	} else {
		players.forEach((p, idx) => {
			const tag = `P${p.slot + 1}`
			lines.push(
				`${idx + 1}. [${tag}] ${p.name} — ${p.score.toLocaleString()} 分｜擊殺 ${p.kills}｜戰俘 ${p.pows}`,
			)
		})
	}
	return lines.join('\n')
}
