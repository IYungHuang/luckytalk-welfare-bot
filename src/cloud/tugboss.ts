// Boss 對決（33 號遠征隊式「反應式回合制」・1~4 人合作／單挑）房間引擎
// 戰鬥節奏：
//   1. player_turn：從容選牌＋專注(AP) → 施放時觸發進攻 QTE（perfect 1.45× +1AP / good 1.0× / miss 0.65×）
//   2. boss_turn：霸王依招式發動 1~3 段前搖連擊 → 即時「格擋 Parry / 閃避 Dodge」
//      全段完美格擋觸發「完美反擊 Counterattack」（額外 24 傷害＋破盾＋全隊 +1AP）

export type BossSlotOutcome = 'hit' | 'miss' | 'focus'
export type BossCardId = 'steady' | 'power' | 'smash' | 'guard' | 'rally'
export type BossStatus = 'lobby' | 'playing' | 'finished'
export type BossIntent = 'strike' | 'slam' | 'shield' | 'rage'
export type BossPhase = 'player_turn' | 'boss_turn'
export type BossQteGrade = 'perfect' | 'good' | 'miss'
export type BossPatternId = 'abyss_slash' | 'wolnir_slam' | 'void_barrage' | 'shield_ritual'

export const BOSS_MAX_PLAYERS = 4
export const BOSS_MIN_PLAYERS = 1
export const BOSS_HP = 120
export const BOSS_PARTY_MAX_HP = 100

export function bossMaxHpForParty(partySize: number): number {
	const n = Math.max(1, Math.min(BOSS_MAX_PLAYERS, Math.floor(partySize)))
	if (n === 1) return 85
	if (n === 2) return 135
	if (n === 3) return 185
	return 235
}

export const BOSS_DMG_SCALE = 5
export const BOSS_FOCUS_START = 3
export const BOSS_FOCUS_MAX = 6
export const BOSS_PERFECT_MULT = 1.25
export const BOSS_SLAM_PERIOD = 3
export const BOSS_SLAM_ACCURACY_PENALTY = 0.2
export const BOSS_SHIELD_RESIST = 0.35
export const BOSS_RAGE_THRESHOLD = 0.3
export const BOSS_SMASH_MULT = 1.5
export const BOSS_RALLY_MULT = 1.35
export const BOSS_RALLY_HEAL = 15
export const BOSS_COUNTER_DMG = 24
export const BOSS_PLAYER_TIMEOUT_MS = 25000
export const BOSS_DEFENSE_TIMEOUT_MS = 10000

export const BOSS_QTE_MULT: Record<BossQteGrade, number> = {
	perfect: 1.45,
	good: 1.0,
	miss: 0.65,
}

export interface BossAttackPattern {
	id: BossPatternId
	name: string
	hitOffsetsMs: number[]
	dmgPerHit: number
	appliesDebuff?: boolean
	grantsShield?: boolean
}

export const BOSS_PATTERNS: Record<BossPatternId, BossAttackPattern> = {
	abyss_slash: {
		id: 'abyss_slash',
		name: '深淵二連斬',
		hitOffsetsMs: [950, 1850],
		dmgPerHit: 16,
	},
	wolnir_slam: {
		id: 'wolnir_slam',
		name: '霸王延遲重砸',
		hitOffsetsMs: [1050, 2350],
		dmgPerHit: 24,
		appliesDebuff: true,
	},
	void_barrage: {
		id: 'void_barrage',
		name: '虛空三連擊',
		hitOffsetsMs: [850, 1550, 2250],
		dmgPerHit: 14,
	},
	shield_ritual: {
		id: 'shield_ritual',
		name: '岩甲護盾衝擊',
		hitOffsetsMs: [1100],
		dmgPerHit: 15,
		grantsShield: true,
	},
}

export interface BossCardMeta {
	id: BossCardId
	name: string
	emoji: string
	slots: number
	accuracy: number
	pullPerHit: number
	cost: number
	color: string
	desc: string
}

export const BOSS_CARDS: Record<BossCardId, BossCardMeta> = {
	steady: {
		id: 'steady',
		name: '疾風連斬',
		emoji: '⚔️',
		slots: 3,
		accuracy: 0.8,
		pullPerHit: 0.75,
		cost: 0,
		color: '#4fc08d',
		desc: '3格高命中快攻，配完美QTE超穩',
	},
	power: {
		id: 'power',
		name: '全力重擊',
		emoji: '💥',
		slots: 4,
		accuracy: 0.65,
		pullPerHit: 1.05,
		cost: 0,
		color: '#ff6b57',
		desc: '4格高爆發重擊，配專注與QTE極痛',
	},
	smash: {
		id: 'smash',
		name: '破盾重錘',
		emoji: '🔨',
		slots: 3,
		accuracy: 0.75,
		pullPerHit: 0.85,
		cost: 0,
		color: '#ffd166',
		desc: '≥2中擊碎Boss護盾並造成1.5×傷害',
	},
	guard: {
		id: 'guard',
		name: '守護姿態',
		emoji: '🛡️',
		slots: 3,
		accuracy: 0.75,
		pullPerHit: 0.35,
		cost: 0,
		color: '#5aa9e6',
		desc: '≥2中大幅放寬格擋判定且減傷50%',
	},
	rally: {
		id: 'rally',
		name: '遠征戰吼',
		emoji: '🔥',
		slots: 4,
		accuracy: 0.65,
		pullPerHit: 0.8,
		cost: 1,
		color: '#ff922b',
		desc: '≥3中回血+15、全員+1AP並增傷2回',
	},
}

export const BOSS_CARD_LIST: readonly BossCardId[] = [
	'steady',
	'power',
	'smash',
	'guard',
	'rally',
]

export interface BossPlayerState {
	uid: string
	name: string
	focus: number
	maxFocus: number
	debuffTurns: number
	totalHits: number
	totalSlots: number
	perfectTurns: number
	totalParries: number
}

export interface BossState {
	hp: number
	maxHp: number
	nextIntent: BossIntent
	shieldActive: boolean
	raged: boolean
	attackCount: number
	lastSlamAttack: number
}

export interface BossPlayerRoll {
	card: BossCardId
	focusSpent: number
	slots: BossSlotOutcome[]
	hits: number
	perfect: boolean
	qte: BossQteGrade
	force: number
	accuracy: number
	focusAfter: number
}

export interface BossActionRecord {
	seq: number
	uid: string
	name: string
	roll: BossPlayerRoll
	damage: number
	guarded: boolean
	shieldBroken: boolean
	rallied: boolean
	at: number
}

export interface BossDefenseRecord {
	seq: number
	patternId: BossPatternId
	patternName: string
	totalParries: number
	totalDodges: number
	totalHitsTaken: number
	damageTaken: number
	counterTriggered: boolean
	counterDamage: number
	at: number
}

export interface BossDefenseSubmission {
	parries: number
	dodges: number
	hitsTaken: number
	fullParry: boolean
}

export interface BossSubmitInput {
	kind?: 'attack' | 'defend' | string
	card?: string
	focus?: number
	qte?: string
	parries?: number
	dodges?: number
	hitsTaken?: number
	fullParry?: boolean
}

export interface BossRoomState {
	status: BossStatus
	seed: number
	hostUid: string | null
	seatOrder: string[]
	players: Record<string, BossPlayerState>
	boss: BossState
	phase: BossPhase
	phaseStartedAt: number
	turnNo: number
	actedUids: string[]
	defendedUids: string[]
	pendingDefenses: Record<string, BossDefenseSubmission>
	bossPattern: BossAttackPattern | null
	partyHp: number
	partyMaxHp: number
	partyGuardTurns: number
	partyBuffTurns: number
	actionSeq: number
	defenseSeq: number
	lastAction: BossActionRecord | null
	lastDefense: BossDefenseRecord | null
	winner: 'village' | 'boss' | null
}

function clamp(v: number, lo: number, hi: number): number {
	return Math.max(lo, Math.min(hi, v))
}

function isBossCard(v: unknown): v is BossCardId {
	return typeof v === 'string' && v in BOSS_CARDS
}

function normalizeQte(v: unknown): BossQteGrade {
	if (v === 'perfect' || v === 'miss' || v === 'good') return v
	return 'good'
}

/** 確定性雜湊 PRNG（輸出 [0, 1)） */
export function rollBossSlot(
	seed: number,
	actionNo: number,
	seatIdx: number,
	slotIdx: number,
): number {
	let h = (seed | 0) ^ 0x517cc1b7
	h = Math.imul(h ^ (actionNo * 19349663), 0x85ebca6b)
	h = Math.imul(h ^ ((seatIdx + 1) * 73856093), 0xc2b2ae35)
	h = Math.imul(h ^ (slotIdx * 83492791), 0x27d4eb2d)
	h ^= h >>> 15
	return ((h >>> 0) % 1000000) / 1000000
}

/** 依目前狀態推算「下一回合」Boss 的預告意圖 */
export function computeNextBossIntent(boss: BossState, nextAttackNo: number): BossIntent {
	if (nextAttackNo > 0 && nextAttackNo % BOSS_SLAM_PERIOD === 0) return 'slam'
	if (
		boss.lastSlamAttack > 0 &&
		nextAttackNo === boss.lastSlamAttack + 1 &&
		boss.hp > boss.maxHp * BOSS_RAGE_THRESHOLD
	) {
		return 'shield'
	}
	if (boss.hp <= boss.maxHp * BOSS_RAGE_THRESHOLD || boss.raged) return 'rage'
	return 'strike'
}

export function pickBossPattern(intent: BossIntent, attackCount: number): BossAttackPattern {
	if (intent === 'slam') return BOSS_PATTERNS.wolnir_slam
	if (intent === 'shield') return BOSS_PATTERNS.shield_ritual
	if (intent === 'rage') return BOSS_PATTERNS.void_barrage
	return attackCount % 2 === 0 ? BOSS_PATTERNS.abyss_slash : BOSS_PATTERNS.void_barrage
}

function freshBossPlayer(uid: string, name: string): BossPlayerState {
	return {
		uid,
		name,
		focus: BOSS_FOCUS_START,
		maxFocus: BOSS_FOCUS_MAX,
		debuffTurns: 0,
		totalHits: 0,
		totalSlots: 0,
		perfectTurns: 0,
		totalParries: 0,
	}
}

function freshBoss(): BossState {
	return {
		hp: BOSS_HP,
		maxHp: BOSS_HP,
		nextIntent: 'strike',
		shieldActive: false,
		raged: false,
		attackCount: 0,
		lastSlamAttack: 0,
	}
}

export function newBossRoom(): BossRoomState {
	return {
		status: 'lobby',
		seed: 1,
		hostUid: null,
		seatOrder: [],
		players: {},
		boss: freshBoss(),
		phase: 'player_turn',
		phaseStartedAt: 0,
		turnNo: 1,
		actedUids: [],
		defendedUids: [],
		pendingDefenses: {},
		bossPattern: null,
		partyHp: BOSS_PARTY_MAX_HP,
		partyMaxHp: BOSS_PARTY_MAX_HP,
		partyGuardTurns: 0,
		partyBuffTurns: 0,
		actionSeq: 0,
		defenseSeq: 0,
		lastAction: null,
		lastDefense: null,
		winner: null,
	}
}

// ── 房間生命週期 ───────────────────────────────────────────

export function joinBossRoom(room: BossRoomState, player: { uid: string; name: string }): boolean {
	if (room.players[player.uid]) {
		room.players[player.uid].name = player.name
		return true
	}
	// 開打後不收新人：否則只是打開分頁的人會變成全隊每回合都要等的席位
	if (room.status === 'playing') return false
	if (room.seatOrder.length >= BOSS_MAX_PLAYERS) return false
	room.players[player.uid] = freshBossPlayer(player.uid, player.name)
	room.seatOrder.push(player.uid)
	if (!room.hostUid) room.hostUid = player.uid
	return true
}

export function leaveBossRoom(room: BossRoomState, uid: string, now = Date.now()): void {
	delete room.players[uid]
	room.seatOrder = room.seatOrder.filter((u) => u !== uid)
	room.actedUids = room.actedUids.filter((u) => u !== uid)
	room.defendedUids = room.defendedUids.filter((u) => u !== uid)
	delete room.pendingDefenses[uid]
	if (room.hostUid === uid) room.hostUid = room.seatOrder[0] ?? null
	if (room.status === 'playing' && room.seatOrder.length < BOSS_MIN_PLAYERS) {
		room.status = 'finished'
		room.winner = 'boss'
	}
	if (room.seatOrder.length === 0) {
		resetBossToLobby(room)
	}
	// 全隊只差離場者時，由這裡推進回合（否則單人剩餘時沒有逾時保護，會永遠卡住）
	if (room.status !== 'playing') return
	if (room.phase === 'player_turn') {
		if (room.seatOrder.every((u) => room.actedUids.includes(u))) enterBossTurn(room, now)
	} else if (room.seatOrder.every((u) => room.defendedUids.includes(u))) {
		resolveBossDefensePhase(room, now)
	}
}

export function startBossMatch(
	room: BossRoomState,
	starter: { uid: string; name: string },
	now = Date.now(),
): boolean {
	if (room.status === 'playing') return false
	if (!room.players[starter.uid]) joinBossRoom(room, starter)
	if (room.seatOrder.length < BOSS_MIN_PLAYERS || room.seatOrder.length > BOSS_MAX_PLAYERS)
		return false
	room.status = 'playing'
	room.seed = (now & 0x7fffffff) || 1
	room.winner = null
	room.boss = freshBoss()
	const scaledHp = bossMaxHpForParty(room.seatOrder.length)
	room.boss.hp = scaledHp
	room.boss.maxHp = scaledHp
	room.phase = 'player_turn'
	room.phaseStartedAt = now
	room.turnNo = 1
	room.actedUids = []
	room.defendedUids = []
	room.pendingDefenses = {}
	room.bossPattern = null
	room.partyHp = BOSS_PARTY_MAX_HP
	room.partyMaxHp = BOSS_PARTY_MAX_HP
	room.partyGuardTurns = 0
	room.partyBuffTurns = 0
	room.actionSeq = 0
	room.defenseSeq = 0
	room.lastAction = null
	room.lastDefense = null
	for (const uid of room.seatOrder) {
		room.players[uid] = freshBossPlayer(uid, room.players[uid].name)
	}
	if (!room.hostUid) room.hostUid = starter.uid
	return true
}

function enterBossTurn(room: BossRoomState, now: number): void {
	room.phase = 'boss_turn'
	room.phaseStartedAt = now
	room.defendedUids = []
	room.pendingDefenses = {}
	room.bossPattern = pickBossPattern(room.boss.nextIntent, room.boss.attackCount)
}

function resolveBossDefensePhase(room: BossRoomState, now: number): void {
	const pat = room.bossPattern || BOSS_PATTERNS.abyss_slash
	const nPlayers = Math.max(1, room.seatOrder.length)
	let totalParries = 0
	let totalDodges = 0
	let totalHitsTaken = 0
	let anyFullParry = false

	for (const uid of room.seatOrder) {
		const sub = room.pendingDefenses[uid] || {
			parries: 0,
			dodges: 0,
			hitsTaken: pat.hitOffsetsMs.length,
			fullParry: false,
		}
		totalParries += sub.parries
		totalDodges += sub.dodges
		totalHitsTaken += sub.hitsTaken
		if (sub.fullParry) anyFullParry = true
	}

	const avgHitsTaken = Math.round(totalHitsTaken / nPlayers)
	const guardScale = room.partyGuardTurns > 0 ? 0.5 : 1.0
	const soloScale = nPlayers <= 1 ? 0.85 : 1.0
	const damageTaken = Math.round(avgHitsTaken * pat.dmgPerHit * guardScale * soloScale)
	room.partyHp = Math.max(0, room.partyHp - damageTaken)

	if (pat.grantsShield) {
		room.boss.shieldActive = true
	}
	if (pat.appliesDebuff && damageTaken > 0) {
		for (const uid of room.seatOrder) {
			const sub = room.pendingDefenses[uid]
			if (!sub || sub.hitsTaken > 0) {
				if (room.players[uid]) room.players[uid].debuffTurns = 1
			}
		}
	}

	let counterDamage = 0
	if (anyFullParry) {
		counterDamage = BOSS_COUNTER_DMG
		room.boss.shieldActive = false
		room.boss.hp = Math.max(0, room.boss.hp - counterDamage)
		for (const uid of room.seatOrder) {
			if (room.players[uid]) {
				room.players[uid].focus = Math.min(room.players[uid].maxFocus, room.players[uid].focus + 1)
			}
		}
		if (!room.boss.raged && room.boss.hp > 0 && room.boss.hp <= room.boss.maxHp * BOSS_RAGE_THRESHOLD) {
			room.boss.raged = true
		}
	}

	room.boss.attackCount += 1
	if (room.boss.nextIntent === 'slam') room.boss.lastSlamAttack = room.boss.attackCount

	room.defenseSeq += 1
	room.lastDefense = {
		seq: room.defenseSeq,
		patternId: pat.id,
		patternName: pat.name,
		totalParries,
		totalDodges,
		totalHitsTaken,
		damageTaken,
		counterTriggered: anyFullParry,
		counterDamage,
		at: now,
	}

	if (room.boss.hp <= 0) {
		room.status = 'finished'
		room.winner = 'village'
		room.bossPattern = null
		return
	}
	if (room.partyHp <= 0) {
		room.status = 'finished'
		room.winner = 'boss'
		room.bossPattern = null
		return
	}

	// 進入下一回合我方策略期
	room.turnNo += 1
	if (room.partyGuardTurns > 0) room.partyGuardTurns -= 1
	if (room.partyBuffTurns > 0) room.partyBuffTurns -= 1
	room.boss.nextIntent = computeNextBossIntent(room.boss, room.boss.attackCount + 1)
	room.phase = 'player_turn'
	room.phaseStartedAt = now
	room.actedUids = []
	room.defendedUids = []
	room.pendingDefenses = {}
	room.bossPattern = null
}

export interface BossSubmitResult {
	resolved: boolean
	accepted: boolean
	winner: 'village' | 'boss' | null
}

function executePlayerAttack(
	room: BossRoomState,
	uid: string,
	input: BossSubmitInput,
	now: number,
): BossSubmitResult {
	const p = room.players[uid]
	if (!p || room.phase !== 'player_turn' || room.actedUids.includes(uid)) {
		return { resolved: false, accepted: false, winner: room.winner }
	}

	const seatIdx = Math.max(0, room.seatOrder.indexOf(uid))
	let cardId: BossCardId = isBossCard(input.card) ? input.card : 'steady'
	let meta = BOSS_CARDS[cardId]
	if (p.focus < meta.cost) {
		cardId = 'steady'
		meta = BOSS_CARDS.steady
	}
	p.focus -= meta.cost

	const reqFocus = Math.max(0, Math.floor(Number(input.focus) || 0))
	const focusSpent = clamp(reqFocus, 0, Math.min(p.focus, meta.slots))
	p.focus -= focusSpent

	const accPenalty = p.debuffTurns > 0 ? BOSS_SLAM_ACCURACY_PENALTY : 0
	if (p.debuffTurns > 0) p.debuffTurns -= 1
	const accuracy = clamp(meta.accuracy - accPenalty, 0.15, 0.98)

	const nextSeq = room.actionSeq + 1
	const slots: BossSlotOutcome[] = []
	const randomCount = meta.slots - focusSpent
	let hits = 0
	for (let i = 0; i < meta.slots; i++) {
		if (i >= randomCount) {
			slots.push('focus')
			hits += 1
		} else {
			const rv = rollBossSlot(room.seed, nextSeq, seatIdx, i)
			if (rv < accuracy) {
				slots.push('hit')
				hits += 1
			} else {
				slots.push('miss')
			}
		}
	}

	const qte = normalizeQte(input.qte)
	const perfect = hits === meta.slots
	p.totalHits += hits
	p.totalSlots += meta.slots
	if (perfect) p.perfectTurns += 1

	let force = hits * meta.pullPerHit * (perfect ? BOSS_PERFECT_MULT : 1) * BOSS_QTE_MULT[qte]
	let guarded = false
	let shieldBroken = false
	let rallied = false

	if (cardId === 'guard' && hits >= 2) {
		guarded = true
		room.partyGuardTurns = 1
	}
	if (cardId === 'smash' && hits >= 2) {
		force *= BOSS_SMASH_MULT
		if (room.boss.shieldActive) {
			room.boss.shieldActive = false
			shieldBroken = true
		}
	}
	if (cardId === 'rally' && hits >= 3) {
		rallied = true
		room.partyHp = Math.min(room.partyMaxHp, room.partyHp + BOSS_RALLY_HEAL)
		room.partyBuffTurns = 2
		for (const u of room.seatOrder) {
			if (room.players[u]) {
				room.players[u].focus = Math.min(room.players[u].maxFocus, room.players[u].focus + 1)
			}
		}
	}

	const buffMult = room.partyBuffTurns > 0 ? BOSS_RALLY_MULT : 1
	const resist = room.boss.shieldActive ? BOSS_SHIELD_RESIST : 1
	const damage = Math.round(force * buffMult * BOSS_DMG_SCALE * resist)
	room.boss.hp = Math.max(0, room.boss.hp - damage)
	if (!room.boss.raged && room.boss.hp > 0 && room.boss.hp <= room.boss.maxHp * BOSS_RAGE_THRESHOLD) {
		room.boss.raged = true
	}

	// QTE Perfect 額外 +1 AP
	const regen = 1 + (perfect && meta.slots >= 3 ? 1 : 0) + (qte === 'perfect' ? 1 : 0)
	p.focus = Math.min(p.maxFocus, p.focus + regen)

	room.actionSeq = nextSeq
	room.actedUids.push(uid)
	room.lastAction = {
		seq: nextSeq,
		uid,
		name: p.name,
		roll: {
			card: cardId,
			focusSpent,
			slots,
			hits,
			perfect,
			qte,
			force,
			accuracy,
			focusAfter: p.focus,
		},
		damage,
		guarded,
		shieldBroken,
		rallied,
		at: now,
	}

	if (room.boss.hp <= 0) {
		room.status = 'finished'
		room.winner = 'village'
		return { resolved: true, accepted: true, winner: room.winner }
	}

	const allActed = room.seatOrder.every((u) => room.actedUids.includes(u))
	if (allActed) {
		enterBossTurn(room, now)
	}
	return { resolved: true, accepted: true, winner: room.winner }
}

function executePlayerDefense(
	room: BossRoomState,
	uid: string,
	input: BossSubmitInput,
	now: number,
): BossSubmitResult {
	const p = room.players[uid]
	if (!p || room.phase !== 'boss_turn' || !room.bossPattern || room.defendedUids.includes(uid)) {
		return { resolved: false, accepted: false, winner: room.winner }
	}
	const hitCount = room.bossPattern.hitOffsetsMs.length
	const parries = clamp(Math.floor(Number(input.parries) || 0), 0, hitCount)
	const dodges = clamp(Math.floor(Number(input.dodges) || 0), 0, hitCount - parries)
	const hitsTaken = clamp(Math.floor(Number(input.hitsTaken) || 0), 0, hitCount - parries - dodges)
	const fullParry = Boolean(input.fullParry) && parries === hitCount

	p.totalParries += parries
	if (parries > 0) {
		p.focus = Math.min(p.maxFocus, p.focus + parries)
	}

	room.pendingDefenses[uid] = { parries, dodges, hitsTaken, fullParry }
	room.defendedUids.push(uid)

	const allDefended = room.seatOrder.every((u) => room.defendedUids.includes(u))
	if (allDefended) {
		resolveBossDefensePhase(room, now)
	}
	return { resolved: allDefended, accepted: true, winner: room.winner }
}

/** 統一入口：依 kind 執行我方出招（attack）或霸王回合防禦回報（defend） */
export function submitBossTurn(
	room: BossRoomState,
	uid: string,
	input: BossSubmitInput,
	now = Date.now(),
): BossSubmitResult {
	if (room.status !== 'playing') {
		return { resolved: false, accepted: false, winner: room.winner }
	}
	if (input.kind === 'defend') {
		return executePlayerDefense(room, uid, input, now)
	}
	return executePlayerAttack(room, uid, input, now)
}

/** 向下相容端點別名 */
export const submitBossBeat = submitBossTurn

/** 逾時保護：多人時防止隊友斷線卡住回合（單人 player_turn 不強制逾時，讓玩家從容思考） */
export function bossTick(room: BossRoomState, now = Date.now()): boolean {
	if (room.status !== 'playing') return false
	if (room.phase === 'player_turn') {
		if (room.seatOrder.length <= 1) return false
		if (now - room.phaseStartedAt < BOSS_PLAYER_TIMEOUT_MS) return false
		for (const uid of room.seatOrder) {
			if (!room.actedUids.includes(uid)) {
				executePlayerAttack(room, uid, { card: 'steady', focus: 0, qte: 'good' }, now)
				if (room.status !== 'playing' || room.phase !== 'player_turn') break
			}
		}
		return true
	}
	if (room.phase === 'boss_turn' && room.bossPattern) {
		if (now - room.phaseStartedAt < BOSS_DEFENSE_TIMEOUT_MS) return false
		const hitCount = room.bossPattern.hitOffsetsMs.length
		for (const uid of room.seatOrder) {
			if (!room.defendedUids.includes(uid)) {
				executePlayerDefense(
					room,
					uid,
					{ parries: 0, dodges: 0, hitsTaken: hitCount, fullParry: false },
					now,
				)
				if (room.status !== 'playing' || room.phase !== 'boss_turn') break
			}
		}
		return true
	}
	return false
}

export function resetBossToLobby(room: BossRoomState): void {
	room.status = 'lobby'
	room.winner = null
	room.boss = freshBoss()
	room.phase = 'player_turn'
	room.phaseStartedAt = 0
	room.turnNo = 1
	room.actedUids = []
	room.defendedUids = []
	room.pendingDefenses = {}
	room.bossPattern = null
	room.partyHp = BOSS_PARTY_MAX_HP
	room.partyMaxHp = BOSS_PARTY_MAX_HP
	room.partyGuardTurns = 0
	room.partyBuffTurns = 0
	room.actionSeq = 0
	room.defenseSeq = 0
	room.lastAction = null
	room.lastDefense = null
	for (const uid of room.seatOrder) {
		room.players[uid] = freshBossPlayer(uid, room.players[uid].name)
	}
}

export function formatBossShare(room: BossRoomState): string {
	const names = room.seatOrder.map((u) => room.players[u]?.name ?? u)
	const lines = [`⚔️ **Boss 對決戰報**（反應式回合制・${room.boss.maxHp} HP）`]
	if (room.status === 'lobby' || room.seatOrder.length === 0) {
		lines.push(`尚無討伐隊（支援 ${BOSS_MIN_PLAYERS}~${BOSS_MAX_PLAYERS} 人），一起來討伐霸王吧！`)
		return lines.join('\n')
	}
	lines.push(`👥 討伐隊：${names.join('、')}`)
	if (room.winner === 'village') {
		lines.push(
			`🏆 **討伐成功！** 第 ${room.turnNo} 回合擊潰霸王・剩餘 HP ${Math.ceil(room.partyHp)}/${room.partyMaxHp}`,
		)
	} else if (room.winner === 'boss') {
		lines.push(
			`💀 **討伐失敗…** 隊伍全滅（Boss 剩餘 HP ${Math.ceil(room.boss.hp)}/${room.boss.maxHp}）`,
		)
	} else {
		lines.push(
			`⚔️ 第 ${room.turnNo} 回合・Boss ${Math.ceil(room.boss.hp)}/${room.boss.maxHp}・隊伍 HP ${Math.ceil(room.partyHp)}/${room.partyMaxHp}`,
		)
	}
	return lines.join('\n')
}
