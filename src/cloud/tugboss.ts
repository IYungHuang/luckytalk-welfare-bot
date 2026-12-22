// Boss 對決（半即時策略動作卡牌討伐・1~4 人合作／單挑）房間引擎
// 核心不變式：所有模擬結果只由 (seed, actionSeq, 玩家 card/focus, Boss 狀態) 決定，
// 絕不依賴 Math.random；時間戳僅用於冷卻、Boss ATB 蓄力、護盾/鼓舞持續與減命中。

export type BossSlotOutcome = 'hit' | 'miss' | 'focus'
export type BossCardId = 'steady' | 'power' | 'smash' | 'guard' | 'rally'
export type BossStatus = 'lobby' | 'playing' | 'finished'
export type BossIntent = 'strike' | 'slam' | 'shield' | 'rage'

export const BOSS_MAX_PLAYERS = 4
export const BOSS_MIN_PLAYERS = 1
export const BOSS_HP = 120
export const BOSS_PARTY_MAX_HP = 100

export function bossMaxHpForParty(partySize: number): number {
	const n = Math.max(1, Math.min(BOSS_MAX_PLAYERS, Math.floor(partySize)))
	if (n === 1) return 75
	if (n === 2) return 120
	if (n === 3) return 165
	return 210
}

export const BOSS_INTENT_DURATIONS: Record<BossIntent, number> = {
	strike: 4800,
	slam: 5200,
	shield: 4200,
	rage: 3600,
}

export const BOSS_GUARD_DURATION_MS = 5500
export const BOSS_BUFF_DURATION_MS = 7000
export const BOSS_STAGGER_MS = 1200
export const BOSS_DEBUFF_DURATION_MS = 6000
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
export const BOSS_RALLY_HEAL = 12

export interface BossCardMeta {
	id: BossCardId
	name: string
	emoji: string
	slots: number
	accuracy: number
	pullPerHit: number
	cooldownMs: number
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
		cooldownMs: 1800,
		cost: 0,
		color: '#4fc08d',
		desc: '3格高命中快攻，冷卻短',
	},
	power: {
		id: 'power',
		name: '全力重擊',
		emoji: '💥',
		slots: 4,
		accuracy: 0.65,
		pullPerHit: 1.05,
		cooldownMs: 2500,
		cost: 0,
		color: '#ff6b57',
		desc: '4格高爆發重擊，配專注極強',
	},
	smash: {
		id: 'smash',
		name: '破盾重錘',
		emoji: '🔨',
		slots: 3,
		accuracy: 0.75,
		pullPerHit: 0.85,
		cooldownMs: 2200,
		cost: 0,
		color: '#ffd166',
		desc: '≥2中擊碎護盾×1.5並打斷蓄力',
	},
	guard: {
		id: 'guard',
		name: '守護結界',
		emoji: '🛡️',
		slots: 3,
		accuracy: 0.75,
		pullPerHit: 0.35,
		cooldownMs: 2000,
		cost: 0,
		color: '#5aa9e6',
		desc: '≥2中展開5.5秒護盾完全格擋下擊',
	},
	rally: {
		id: 'rally',
		name: '戰吼鼓舞',
		emoji: '🔥',
		slots: 4,
		accuracy: 0.65,
		pullPerHit: 0.8,
		cooldownMs: 2600,
		cost: 1,
		color: '#ff922b',
		desc: '≥3中全隊回血+12、+1⚡且增傷7秒',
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
	cooldownUntil: number
	debuffUntil: number
	totalHits: number
	totalSlots: number
	perfectTurns: number
}

export interface BossState {
	hp: number
	maxHp: number
	nextIntent: BossIntent
	shieldActive: boolean
	raged: boolean
	attackCount: number
	lastSlamAttack: number
	attackStartedAt: number
	attackDurationMs: number
}

export interface BossRoundState {
	turnIndex: number
	startedAt: number
}

export interface BossPlayerRoll {
	card: BossCardId
	focusSpent: number
	slots: BossSlotOutcome[]
	hits: number
	perfect: boolean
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
	staggered: boolean
	at: number
}

export interface BossAttackEvent {
	seq: number
	intent: BossIntent
	blocked: boolean
	damage: number
	slamHit: boolean
	partyHpAfter: number
	at: number
}

export interface BossRoomState {
	status: BossStatus
	seed: number
	hostUid: string | null
	seatOrder: string[]
	players: Record<string, BossPlayerState>
	boss: BossState
	round: BossRoundState
	partyHp: number
	partyMaxHp: number
	partyGuardUntil: number
	partyBuffUntil: number
	actionSeq: number
	bossEventSeq: number
	lastAction: BossActionRecord | null
	lastBossEvent: BossAttackEvent | null
	winner: 'village' | 'boss' | null
}

function clamp(v: number, lo: number, hi: number): number {
	return Math.max(lo, Math.min(hi, v))
}

function isBossCard(v: unknown): v is BossCardId {
	return typeof v === 'string' && v in BOSS_CARDS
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

/** 依目前狀態推算「下一次」Boss 攻擊的預告意圖 */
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

export function freshBossRound(now = 0): BossRoundState {
	return { turnIndex: 0, startedAt: now }
}

function freshBossPlayer(uid: string, name: string): BossPlayerState {
	return {
		uid,
		name,
		focus: BOSS_FOCUS_START,
		maxFocus: BOSS_FOCUS_MAX,
		cooldownUntil: 0,
		debuffUntil: 0,
		totalHits: 0,
		totalSlots: 0,
		perfectTurns: 0,
	}
}

function freshBoss(now = 0): BossState {
	return {
		hp: BOSS_HP,
		maxHp: BOSS_HP,
		nextIntent: 'strike',
		shieldActive: false,
		raged: false,
		attackCount: 0,
		lastSlamAttack: 0,
		attackStartedAt: now,
		attackDurationMs: BOSS_INTENT_DURATIONS.strike,
	}
}

export function newBossRoom(): BossRoomState {
	return {
		status: 'lobby',
		seed: 1,
		hostUid: null,
		seatOrder: [],
		players: {},
		boss: freshBoss(0),
		round: freshBossRound(0),
		partyHp: BOSS_PARTY_MAX_HP,
		partyMaxHp: BOSS_PARTY_MAX_HP,
		partyGuardUntil: 0,
		partyBuffUntil: 0,
		actionSeq: 0,
		bossEventSeq: 0,
		lastAction: null,
		lastBossEvent: null,
		winner: null,
	}
}

// ── 房間生命週期 ───────────────────────────────────────────

export function joinBossRoom(room: BossRoomState, player: { uid: string; name: string }): boolean {
	if (room.players[player.uid]) {
		room.players[player.uid].name = player.name
		return true
	}
	if (room.seatOrder.length >= BOSS_MAX_PLAYERS) return false
	room.players[player.uid] = freshBossPlayer(player.uid, player.name)
	room.seatOrder.push(player.uid)
	if (!room.hostUid) room.hostUid = player.uid
	return true
}

export function leaveBossRoom(room: BossRoomState, uid: string): void {
	delete room.players[uid]
	room.seatOrder = room.seatOrder.filter((u) => u !== uid)
	if (room.hostUid === uid) room.hostUid = room.seatOrder[0] ?? null
	if (room.status === 'playing' && room.seatOrder.length < BOSS_MIN_PLAYERS) {
		room.status = 'finished'
		room.winner = 'boss'
	}
	if (room.seatOrder.length === 0) {
		resetBossToLobby(room)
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
	room.boss = freshBoss(now)
	const scaledHp = bossMaxHpForParty(room.seatOrder.length)
	room.boss.hp = scaledHp
	room.boss.maxHp = scaledHp
	room.round = freshBossRound(now)
	room.partyHp = BOSS_PARTY_MAX_HP
	room.partyMaxHp = BOSS_PARTY_MAX_HP
	room.partyGuardUntil = 0
	room.partyBuffUntil = 0
	room.actionSeq = 0
	room.bossEventSeq = 0
	room.lastAction = null
	room.lastBossEvent = null
	for (const uid of room.seatOrder) {
		room.players[uid] = freshBossPlayer(uid, room.players[uid].name)
	}
	if (!room.hostUid) room.hostUid = starter.uid
	return true
}

export interface BossSubmitResult {
	resolved: boolean
	accepted: boolean
	winner: 'village' | 'boss' | null
}

/** 半即時出招：無需等待隊友，冷卻完成立即擲骰結算並觸發動作效果 */
export function submitBossTurn(
	room: BossRoomState,
	uid: string,
	input: { card?: string; focus?: number },
	now = Date.now(),
): BossSubmitResult {
	const p = room.players[uid]
	if (room.status !== 'playing' || !p) {
		return { resolved: false, accepted: false, winner: room.winner }
	}
	if (now < p.cooldownUntil) {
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

	const accPenalty = now < p.debuffUntil ? BOSS_SLAM_ACCURACY_PENALTY : 0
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

	const perfect = hits === meta.slots
	p.totalHits += hits
	p.totalSlots += meta.slots
	if (perfect) p.perfectTurns += 1

	let force = hits * meta.pullPerHit * (perfect ? BOSS_PERFECT_MULT : 1)
	let guarded = false
	let shieldBroken = false
	let rallied = false
	let staggered = false

	if (cardId === 'guard' && hits >= 2) {
		guarded = true
		room.partyGuardUntil = Math.max(room.partyGuardUntil, now + BOSS_GUARD_DURATION_MS)
	}
	if (cardId === 'smash' && hits >= 2) {
		force *= BOSS_SMASH_MULT
		if (room.boss.shieldActive) {
			room.boss.shieldActive = false
			shieldBroken = true
		}
		room.boss.attackStartedAt = Math.min(now, room.boss.attackStartedAt + BOSS_STAGGER_MS)
		staggered = true
	}
	if (cardId === 'rally' && hits >= 3) {
		rallied = true
		room.partyHp = Math.min(room.partyMaxHp, room.partyHp + BOSS_RALLY_HEAL)
		room.partyBuffUntil = now + BOSS_BUFF_DURATION_MS
		for (const u of room.seatOrder) {
			if (room.players[u]) {
				room.players[u].focus = Math.min(room.players[u].maxFocus, room.players[u].focus + 1)
			}
		}
	}

	const buffMult = now < room.partyBuffUntil ? BOSS_RALLY_MULT : 1
	const resist = room.boss.shieldActive ? BOSS_SHIELD_RESIST : 1
	const damage = force * buffMult * BOSS_DMG_SCALE * resist
	room.boss.hp = Math.max(0, room.boss.hp - damage)
	if (!room.boss.raged && room.boss.hp > 0 && room.boss.hp <= room.boss.maxHp * BOSS_RAGE_THRESHOLD) {
		room.boss.raged = true
	}

	const regen = 1 + (perfect && meta.slots >= 3 ? 1 : 0)
	p.focus = Math.min(p.maxFocus, p.focus + regen)
	p.cooldownUntil = now + meta.cooldownMs

	room.actionSeq = nextSeq
	room.round.turnIndex += 1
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
			force,
			accuracy,
			focusAfter: p.focus,
		},
		damage,
		guarded,
		shieldBroken,
		rallied,
		staggered,
		at: now,
	}

	if (room.boss.hp <= 0) {
		room.status = 'finished'
		room.winner = 'village'
	}
	return { resolved: true, accepted: true, winner: room.winner }
}

/** 向下相容端點別名 */
export const submitBossBeat = submitBossTurn

/** 即時 Boss ATB 蓄力結算：滿條時發動攻擊或開啟護盾 */
export function bossTick(room: BossRoomState, now = Date.now()): boolean {
	if (room.status !== 'playing') return false
	const b = room.boss
	if (now < b.attackStartedAt + b.attackDurationMs) return false

	const intent = b.nextIntent
	let damage = 0
	let blocked = false
	let slamHit = false

	if (intent === 'shield') {
		b.shieldActive = true
	} else {
		blocked = now < room.partyGuardUntil
		if (blocked) {
			room.partyGuardUntil = 0
		} else {
			const baseDmg = intent === 'slam' ? 28 : intent === 'rage' ? 22 : 16
			damage = Math.round(baseDmg * (room.seatOrder.length <= 1 ? 0.78 : 1.0))
			room.partyHp = Math.max(0, room.partyHp - damage)
			if (intent === 'slam') {
				slamHit = true
				for (const uid of room.seatOrder) {
					if (room.players[uid]) room.players[uid].debuffUntil = now + BOSS_DEBUFF_DURATION_MS
				}
			}
		}
	}

	b.attackCount += 1
	if (intent === 'slam') b.lastSlamAttack = b.attackCount
	b.nextIntent = computeNextBossIntent(b, b.attackCount + 1)
	b.attackStartedAt = now
	b.attackDurationMs = BOSS_INTENT_DURATIONS[b.nextIntent]

	room.bossEventSeq += 1
	room.round.turnIndex += 1
	room.lastBossEvent = {
		seq: room.bossEventSeq,
		intent,
		blocked,
		damage,
		slamHit,
		partyHpAfter: room.partyHp,
		at: now,
	}

	if (room.partyHp <= 0) {
		room.status = 'finished'
		room.winner = 'boss'
	}
	return true
}

export function resetBossToLobby(room: BossRoomState): void {
	room.status = 'lobby'
	room.winner = null
	room.boss = freshBoss(0)
	room.round = freshBossRound(0)
	room.partyHp = BOSS_PARTY_MAX_HP
	room.partyMaxHp = BOSS_PARTY_MAX_HP
	room.partyGuardUntil = 0
	room.partyBuffUntil = 0
	room.actionSeq = 0
	room.bossEventSeq = 0
	room.lastAction = null
	room.lastBossEvent = null
	for (const uid of room.seatOrder) {
		room.players[uid] = freshBossPlayer(uid, room.players[uid].name)
	}
}

export function formatBossShare(room: BossRoomState): string {
	const names = room.seatOrder.map((u) => room.players[u]?.name ?? u)
	const lines = [`⚔️ **Boss 對決戰報**（半即時策略動作・${room.boss.maxHp} HP）`]
	if (room.status === 'lobby' || room.seatOrder.length === 0) {
		lines.push(`尚無討伐隊（支援 ${BOSS_MIN_PLAYERS}~${BOSS_MAX_PLAYERS} 人），一起來討伐霸王吧！`)
		return lines.join('\n')
	}
	lines.push(`👥 討伐隊：${names.join('、')}`)
	if (room.winner === 'village') {
		lines.push(`🏆 **討伐成功！** Boss 血量歸零・隊伍剩餘 HP ${Math.ceil(room.partyHp)}/${room.partyMaxHp}`)
	} else if (room.winner === 'boss') {
		lines.push(`💀 **討伐失敗…** 隊伍全滅（Boss 剩餘 HP ${Math.ceil(room.boss.hp)}/${room.boss.maxHp}）`)
	} else {
		lines.push(
			`⚔️ 激戰中・Boss ${Math.ceil(room.boss.hp)}/${room.boss.maxHp}・隊伍 HP ${Math.ceil(room.partyHp)}/${room.partyMaxHp}`,
		)
	}
	return lines.join('\n')
}
