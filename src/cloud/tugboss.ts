// Boss 對決（For The King 2~4 人合作卡牌拔河討伐）房間引擎
// 核心不變式：所有模擬結果只由 (seed, turn, 各玩家 card/focus, Boss 狀態) 決定，
// 絕不依賴 Math.random 或絕對時間戳；時間戳只用於「回合倒數過期自動出 steady」。

export type BossSlotOutcome = 'hit' | 'miss' | 'focus'
export type BossCardId = 'steady' | 'power' | 'smash' | 'guard' | 'rally'
export type BossStatus = 'lobby' | 'playing' | 'finished'
export type BossIntent = 'pull' | 'slam' | 'shield' | 'rage'

export const BOSS_MAX_PLAYERS = 4
export const BOSS_MIN_PLAYERS = 1
export const BOSS_HP = 120
export function bossMaxHpForParty(partySize: number): number {
	const n = Math.max(1, Math.min(BOSS_MAX_PLAYERS, Math.floor(partySize)))
	if (n === 1) return 75
	if (n === 2) return 120
	if (n === 3) return 165
	return 210
}
export function bossPullScaleForParty(partySize: number): number {
	const n = Math.max(1, Math.min(BOSS_MAX_PLAYERS, Math.floor(partySize)))
	if (n === 1) return 0.65
	if (n === 2) return 1.0
	if (n === 3) return 1.35
	return 1.7
}
export const BOSS_WIN_FLAG = -8
export const BOSS_FLAG_MAX = 10
export const BOSS_DMG_SCALE = 5
export const BOSS_FOCUS_START = 3
export const BOSS_FOCUS_MAX = 6
export const BOSS_TURN_WINDOW_MS = 14000
export const BOSS_PERFECT_MULT = 1.25

export const BOSS_BASE_PULL = 1.2
export const BOSS_RAGE_PULL = 1.9
export const BOSS_SLAM_PERIOD = 4
export const BOSS_SLAM_KNOCK = 3.5
export const BOSS_SLAM_ACCURACY_PENALTY = 0.2
export const BOSS_SHIELD_TURNS = 2
export const BOSS_SHIELD_RESIST = 0.35
export const BOSS_RAGE_THRESHOLD = 0.3
export const BOSS_SMASH_MULT = 1.5
export const BOSS_RALLY_MULT = 1.35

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
		name: '合力拉繩',
		emoji: '🪢',
		slots: 3,
		accuracy: 0.8,
		pullPerHit: 0.7,
		cost: 0,
		color: '#4fc08d',
		desc: '3 格高命中拉繩，穩定傷害',
	},
	power: {
		id: 'power',
		name: '全力重擊',
		emoji: '💥',
		slots: 4,
		accuracy: 0.65,
		pullPerHit: 0.95,
		cost: 0,
		color: '#ff6b57',
		desc: '4 格高爆發輸出，配專注極強',
	},
	smash: {
		id: 'smash',
		name: '破盾重錘',
		emoji: '🔨',
		slots: 3,
		accuracy: 0.75,
		pullPerHit: 0.75,
		cost: 0,
		color: '#ffd166',
		desc: '≥2 中擊碎 Boss 護盾並造成 1.5× 個人輸出',
	},
	guard: {
		id: 'guard',
		name: '守護結界',
		emoji: '🛡️',
		slots: 3,
		accuracy: 0.75,
		pullPerHit: 0.35,
		cost: 0,
		color: '#5aa9e6',
		desc: '≥2 中抵擋本回震地擊退與減命中',
	},
	rally: {
		id: 'rally',
		name: '全村鼓舞',
		emoji: '🔥',
		slots: 4,
		accuracy: 0.65,
		pullPerHit: 0.8,
		cost: 1,
		color: '#ff922b',
		desc: '≥3 中全隊 +1 專注並提升全隊拉力 ×1.35',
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
}

export interface BossState {
	hp: number
	maxHp: number
	nextIntent: BossIntent
	shieldTurns: number
	raged: boolean
	lastSlamTurn: number
}

export interface BossRoundState {
	turnIndex: number
	turnWindowMs: number
	flag: number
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

export interface BossTurnRecord {
	turn: number
	rolls: Record<string, BossPlayerRoll>
	damage: number
	teamForce: number
	bossPull: number
	bossIntent: BossIntent
	guarded: boolean
	shieldBroken: boolean
	rallied: boolean
	slamHit: boolean
	flagBefore: number
	flagAfter: number
	bossHpBefore: number
	bossHpAfter: number
}

export interface BossPendingSubmit {
	card: BossCardId
	focus: number
}

export interface BossRoomState {
	status: BossStatus
	seed: number
	hostUid: string | null
	seatOrder: string[]
	players: Record<string, BossPlayerState>
	boss: BossState
	round: BossRoundState
	pending: {
		turn: number
		startedAt: number
		inputs: Record<string, BossPendingSubmit>
	} | null
	lastRecord: BossTurnRecord | null
	winner: 'village' | 'boss' | null
}

export interface BossTurnInput {
	seed?: number
	actions: Record<string, { card?: BossCardId; focus?: number }>
}

export interface BossTurnResult {
	round: BossRoundState
	players: Record<string, BossPlayerState>
	boss: BossState
	record: BossTurnRecord
	winner: 'village' | 'boss' | null
}

function clamp(v: number, lo: number, hi: number): number {
	return Math.max(lo, Math.min(hi, v))
}

function clampFlag(v: number): number {
	return clamp(v, -BOSS_FLAG_MAX, BOSS_FLAG_MAX)
}

function isBossCard(v: unknown): v is BossCardId {
	return typeof v === 'string' && v in BOSS_CARDS
}

/** 確定性雜湊 PRNG（輸出 [0, 1)） */
export function rollBossSlot(
	seed: number,
	turnNo: number,
	seatIdx: number,
	slotIdx: number,
): number {
	let h = (seed | 0) ^ 0x517cc1b7
	h = Math.imul(h ^ (turnNo * 19349663), 0x85ebca6b)
	h = Math.imul(h ^ ((seatIdx + 1) * 73856093), 0xc2b2ae35)
	h = Math.imul(h ^ (slotIdx * 83492791), 0x27d4eb2d)
	h ^= h >>> 15
	return ((h >>> 0) % 1000000) / 1000000
}

/** 依目前狀態推算「下一回合」Boss 的預告意圖 */
export function computeNextBossIntent(boss: BossState, nextTurn: number): BossIntent {
	if (nextTurn > 0 && nextTurn % BOSS_SLAM_PERIOD === 0) return 'slam'
	if (boss.lastSlamTurn > 0 && nextTurn === boss.lastSlamTurn + 1 && boss.hp > boss.maxHp * BOSS_RAGE_THRESHOLD) {
		return 'shield'
	}
	if (boss.hp <= boss.maxHp * BOSS_RAGE_THRESHOLD || boss.raged) return 'rage'
	return 'pull'
}

export function freshBossRound(): BossRoundState {
	return { turnIndex: 0, turnWindowMs: BOSS_TURN_WINDOW_MS, flag: 0 }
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
	}
}

function freshBoss(): BossState {
	return {
		hp: BOSS_HP,
		maxHp: BOSS_HP,
		nextIntent: 'pull',
		shieldTurns: 0,
		raged: false,
		lastSlamTurn: 0,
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
		round: freshBossRound(),
		pending: null,
		lastRecord: null,
		winner: null,
	}
}

/**
 * 純函式核心：解析單一同步合作回合。
 */
export function resolveBossTurn(
	round: BossRoundState,
	playersIn: Record<string, BossPlayerState>,
	bossIn: BossState,
	seatOrder: string[],
	input: BossTurnInput = { actions: {} },
): BossTurnResult {
	const seed = (input.seed ?? 1) | 0
	const players: Record<string, BossPlayerState> = {}
	for (const uid of seatOrder) {
		if (playersIn[uid]) players[uid] = { ...playersIn[uid] }
	}
	const boss: BossState = { ...bossIn }
	const r: BossRoundState = { ...round }
	const turnNo = r.turnIndex + 1
	const intent = boss.nextIntent

	const rolls: Record<string, BossPlayerRoll> = {}
	let guarded = false
	let shieldBroken = false
	let rallied = false

	// 1) 每位隊員擲格
	for (let seatIdx = 0; seatIdx < seatOrder.length; seatIdx++) {
		const uid = seatOrder[seatIdx]
		const p = players[uid]
		if (!p) continue
		const sub = input.actions?.[uid]
		let cardId: BossCardId = isBossCard(sub?.card) ? sub.card : 'steady'
		let meta = BOSS_CARDS[cardId]
		if (p.focus < meta.cost) {
			cardId = 'steady'
			meta = BOSS_CARDS.steady
		}
		p.focus -= meta.cost

		const reqFocus = Math.max(0, Math.floor(Number(sub?.focus) || 0))
		const focusSpent = clamp(reqFocus, 0, Math.min(p.focus, meta.slots))
		p.focus -= focusSpent

		const accPenalty = p.debuffTurns > 0 ? BOSS_SLAM_ACCURACY_PENALTY : 0
		if (p.debuffTurns > 0) p.debuffTurns -= 1
		const accuracy = clamp(meta.accuracy - accPenalty, 0.15, 0.98)

		const slots: BossSlotOutcome[] = []
		const randomCount = meta.slots - focusSpent
		let hits = 0
		for (let i = 0; i < meta.slots; i++) {
			if (i >= randomCount) {
				slots.push('focus')
				hits += 1
			} else {
				const rv = rollBossSlot(seed, turnNo, seatIdx, i)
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
		if (cardId === 'guard' && hits >= 2) guarded = true
		if (cardId === 'smash' && hits >= 2) {
			force *= BOSS_SMASH_MULT
			if (boss.shieldTurns > 0 || intent === 'shield') shieldBroken = true
		}
		if (cardId === 'rally' && hits >= 3) rallied = true

		rolls[uid] = {
			card: cardId,
			focusSpent,
			slots,
			hits,
			perfect,
			force,
			accuracy,
			focusAfter: p.focus,
		}
	}

	// 2) Boss 當回合意圖：護盾開啟 / 破盾 / 狂暴 / 震地
	if (intent === 'shield' && !shieldBroken) {
		boss.shieldTurns = Math.max(boss.shieldTurns, BOSS_SHIELD_TURNS)
	}
	if (shieldBroken) {
		boss.shieldTurns = 0
	}

	// 3) 全隊拉力與傷害
	let teamForce = 0
	for (const uid of seatOrder) {
		if (rolls[uid]) teamForce += rolls[uid].force
	}
	if (rallied) teamForce *= BOSS_RALLY_MULT

	const bossHpBefore = boss.hp
	const resist = boss.shieldTurns > 0 ? BOSS_SHIELD_RESIST : 1
	const damage = teamForce * BOSS_DMG_SCALE * resist
	boss.hp = Math.max(0, boss.hp - damage)

	if (!boss.raged && boss.hp > 0 && boss.hp <= boss.maxHp * BOSS_RAGE_THRESHOLD) {
		boss.raged = true
	}

	// 4) Boss 反拉與震地（依隊伍人數動態縮放，支援單人挑戰）
	const partyScale = bossPullScaleForParty(seatOrder.length)
	let bossPull = (intent === 'rage' || boss.raged ? BOSS_RAGE_PULL : BOSS_BASE_PULL) * partyScale
	let slamKnock = 0
	let slamHit = false
	if (intent === 'slam') {
		boss.lastSlamTurn = turnNo
		if (!guarded) {
			slamKnock = BOSS_SLAM_KNOCK * (seatOrder.length <= 1 ? 0.72 : 1.0)
			slamHit = true
			for (const uid of seatOrder) {
				if (players[uid]) players[uid].debuffTurns = 1
			}
		} else {
			bossPull *= 0.5
		}
	}

	// 5) 旗幟位移
	const flagBefore = r.flag
	const flag = clampFlag(flagBefore + teamForce - bossPull - slamKnock)
	r.flag = flag
	r.turnIndex = turnNo

	// 6) 護盾回合遞減與專注回復
	if (boss.shieldTurns > 0 && intent !== 'shield') {
		boss.shieldTurns -= 1
	}
	for (const uid of seatOrder) {
		const p = players[uid]
		const roll = rolls[uid]
		if (!p || !roll) continue
		const cardMeta = BOSS_CARDS[roll.card]
		const regen = 1 + (roll.perfect && cardMeta.slots >= 3 ? 1 : 0) + (rallied ? 1 : 0)
		p.focus = Math.min(p.maxFocus, p.focus + regen)
		roll.focusAfter = p.focus
	}

	// 7) 計算下回合 Boss 預告意圖與勝負
	boss.nextIntent = computeNextBossIntent(boss, turnNo + 1)

	let winner: 'village' | 'boss' | null = null
	if (boss.hp <= 0) winner = 'village'
	else if (flag <= BOSS_WIN_FLAG) winner = 'boss'

	const record: BossTurnRecord = {
		turn: turnNo,
		rolls,
		damage,
		teamForce,
		bossPull,
		bossIntent: intent,
		guarded,
		shieldBroken,
		rallied,
		slamHit,
		flagBefore,
		flagAfter: flag,
		bossHpBefore,
		bossHpAfter: boss.hp,
	}
	return { round: r, players, boss, record, winner }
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
		room.pending = null
	}
	if (room.seatOrder.length === 0) {
		room.status = 'lobby'
		room.winner = null
		room.boss = freshBoss()
		room.round = freshBossRound()
		room.pending = null
		room.lastRecord = null
	}
}

function openPendingTurn(room: BossRoomState, now: number): void {
	room.pending = {
		turn: room.round.turnIndex + 1,
		startedAt: now,
		inputs: {},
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
	room.round = freshBossRound()
	room.lastRecord = null
	for (const uid of room.seatOrder) {
		room.players[uid] = freshBossPlayer(uid, room.players[uid].name)
	}
	if (!room.hostUid) room.hostUid = starter.uid
	openPendingTurn(room, now)
	return true
}

function flushPending(room: BossRoomState, now: number): 'village' | 'boss' | null {
	const pending = room.pending
	if (!pending || room.seatOrder.length === 0) return null
	const actions: Record<string, { card?: BossCardId; focus?: number }> = {}
	for (const uid of room.seatOrder) {
		const sub = pending.inputs[uid]
		actions[uid] = sub ? { card: sub.card, focus: sub.focus } : { card: 'steady', focus: 0 }
	}
	const res = resolveBossTurn(room.round, room.players, room.boss, room.seatOrder, {
		seed: room.seed,
		actions,
	})
	room.players = res.players
	room.boss = res.boss
	room.round = res.round
	room.lastRecord = res.record
	room.pending = null
	if (res.winner) {
		room.status = 'finished'
		room.winner = res.winner
	} else {
		openPendingTurn(room, now)
	}
	return res.winner
}

export interface BossSubmitResult {
	resolved: boolean
	accepted: boolean
	winner: 'village' | 'boss' | null
}

/** 玩家鎖定本回合卡牌＋專注點；全隊鎖定立即開獎 */
export function submitBossTurn(
	room: BossRoomState,
	uid: string,
	input: { card?: string; focus?: number },
	now = Date.now(),
): BossSubmitResult {
	if (room.status !== 'playing' || !room.players[uid]) {
		return { resolved: false, accepted: false, winner: room.winner }
	}
	if (!room.pending || room.pending.turn !== room.round.turnIndex + 1) {
		openPendingTurn(room, now)
	}
	const pending = room.pending!
	if (pending.inputs[uid]) {
		return { resolved: false, accepted: false, winner: room.winner }
	}
	const card: BossCardId = isBossCard(input.card) ? input.card : 'steady'
	const focus = Math.max(0, Math.floor(Number(input.focus) || 0))
	pending.inputs[uid] = { card, focus }

	const allIn = room.seatOrder.every((u) => Boolean(pending.inputs[u]))
	const winner = allIn ? flushPending(room, now) : null
	return { resolved: allIn, accepted: true, winner }
}

/** 向下相容端點別名 */
export const submitBossBeat = submitBossTurn

/** 回合倒數過期：缺席隊員自動出 steady (0 專注) 強制結算 */
export function bossTick(room: BossRoomState, now = Date.now()): boolean {
	if (room.status !== 'playing' || !room.pending) return false
	if (now - room.pending.startedAt < room.round.turnWindowMs) return false
	flushPending(room, now)
	return true
}

export function resetBossToLobby(room: BossRoomState): void {
	room.status = 'lobby'
	room.winner = null
	room.boss = freshBoss()
	room.round = freshBossRound()
	room.pending = null
	room.lastRecord = null
	for (const uid of room.seatOrder) {
		room.players[uid] = freshBossPlayer(uid, room.players[uid].name)
	}
}

export function formatBossShare(room: BossRoomState): string {
	const names = room.seatOrder.map((u) => room.players[u]?.name ?? u)
	const lines = [`⚔️ **Boss 對決戰報**（${BOSS_HP} HP・專注擲骰）`]
	if (room.status === 'lobby' || room.seatOrder.length === 0) {
		lines.push(`尚無討伐隊（支援 ${BOSS_MIN_PLAYERS}~${BOSS_MAX_PLAYERS} 人），一起來討伐岩魔吧！`)
		return lines.join('\n')
	}
	lines.push(`👥 討伐隊：${names.join('、')}`)
	if (room.winner === 'village') {
		lines.push(`🏆 **討伐成功！** Boss 血量歸零・用了 ${room.round.turnIndex} 回合`)
	} else if (room.winner === 'boss') {
		lines.push('💀 **討伐失敗…** Boss 把繩拉到了它那邊')
	} else {
		lines.push(
			`⚔️ 討伐中・Boss ${Math.ceil(room.boss.hp)}/${room.boss.maxHp}・旗 ${room.round.flag >= 0 ? '+' : ''}${room.round.flag.toFixed(1)}`,
		)
	}
	return lines.join('\n')
}
