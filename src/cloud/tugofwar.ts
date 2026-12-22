// 節奏拔河（For The King 同步回合＋專注擲骰＋卡牌）1v1 對戰房間引擎
// 核心不變式：所有模擬結果只由 (seed, round, turn, card, focus) 決定，
// 絕不依賴 Math.random 或絕對時間戳；時間戳只用於「回合倒數過期自動出 steady」的伺服器便利判定。

export type TugSide = 'A' | 'B'
export type TugSlotOutcome = 'hit' | 'miss' | 'focus'
export type TugCardId = 'steady' | 'power' | 'wall' | 'entangle' | 'charge' | 'ultimate'
export type TugStatus = 'lobby' | 'playing' | 'finished'

/** 過勝線：旗幟位移 |flag| >= 8 即分出該小節勝負 */
export const TUG_WIN_LINE = 8
/** 旗幟位移硬上限（顯示與結算都用得到） */
export const TUG_FLAG_MAX = 10
/** BO3：先取得 2 勝者贏得整場 */
export const TUG_WINS_NEEDED = 2
export const TUG_MAX_PLAYERS = 2

/** 專注點（Focus）：開局 3、上限 6 */
export const TUG_FOCUS_START = 3
export const TUG_FOCUS_MAX = 6
/** 同步回合倒數時間窗（ms） */
export const TUG_TURN_WINDOW_MS = 12000
/** 全中完美加成倍率 */
export const TUG_PERFECT_MULT = 1.25
/** 絆繩命中懲罰與持續回合 */
export const TUG_ENTANGLE_PENALTY = 0.15
export const TUG_ENTANGLE_TURNS = 2

export interface TugCardMeta {
	id: TugCardId
	name: string
	emoji: string
	slots: number
	accuracy: number
	pullPerHit: number
	cost: number
	color: string
	desc: string
}

export const TUG_CARDS: Record<TugCardId, TugCardMeta> = {
	steady: {
		id: 'steady',
		name: '穩健拉繩',
		emoji: '🪢',
		slots: 3,
		accuracy: 0.8,
		pullPerHit: 0.7,
		cost: 0,
		color: '#4fc08d',
		desc: '3 格高命中拉繩，穩定推進',
	},
	power: {
		id: 'power',
		name: '全力猛拉',
		emoji: '💥',
		slots: 4,
		accuracy: 0.65,
		pullPerHit: 0.95,
		cost: 0,
		color: '#ff6b57',
		desc: '4 格高爆發拉力，配專注極強',
	},
	wall: {
		id: 'wall',
		name: '鐵壁防禦',
		emoji: '🛡️',
		slots: 3,
		accuracy: 0.75,
		pullPerHit: 0.35,
		cost: 0,
		color: '#5aa9e6',
		desc: '≥2 中減免對方本回 65% 拉力（1 中減 35%）',
	},
	entangle: {
		id: 'entangle',
		name: '絆繩干擾',
		emoji: '⛓️',
		slots: 3,
		accuracy: 0.7,
		pullPerHit: 0.45,
		cost: 0,
		color: '#b47cff',
		desc: '≥2 中使對方命中 -15%，持續 2 回合',
	},
	charge: {
		id: 'charge',
		name: '聚氣回能',
		emoji: '✨',
		slots: 2,
		accuracy: 0.85,
		pullPerHit: 0.3,
		cost: 0,
		color: '#ffd166',
		desc: '≥1 中回復 +2 專注（全中 +3）',
	},
	ultimate: {
		id: 'ultimate',
		name: '破釜沉舟',
		emoji: '🔥',
		slots: 5,
		accuracy: 0.55,
		pullPerHit: 1.0,
		cost: 2,
		color: '#ff922b',
		desc: '消耗 2 專注，5 格超強爆發拉繩',
	},
}

export const TUG_CARD_LIST: readonly TugCardId[] = [
	'steady',
	'power',
	'wall',
	'entangle',
	'charge',
	'ultimate',
]

export interface TugPlayerState {
	uid: string
	name: string
	focus: number
	maxFocus: number
	entangledTurns: number
	totalHits: number
	totalSlots: number
	perfectTurns: number
}

export interface TugRoundState {
	/** 1-based 小節序 */
	round: number
	/** 本小節已解析的回合數 */
	turnIndex: number
	/** 旗幟位移：正 = A 方勝面，負 = B 方勝面（0 為中線） */
	flag: number
	/** 單回合倒數時間窗（ms） */
	turnWindowMs: number
}

export interface TugSideRoll {
	card: TugCardId
	focusSpent: number
	slots: TugSlotOutcome[]
	hits: number
	perfect: boolean
	force: number
	accuracy: number
	focusAfter: number
}

export interface TugTurnRecord {
	turn: number
	a: TugSideRoll
	b: TugSideRoll
	flagBefore: number
	flagAfter: number
	net: number
}

export interface TugRoundResult {
	round: number
	winner: TugSide
	turns: number
	flag: number
}

export interface TugSideSubmit {
	card: TugCardId
	focus: number
}

export interface TugPendingTurn {
	turn: number
	startedAt: number
	a: TugSideSubmit | null
	b: TugSideSubmit | null
}

export interface TugRoomState {
	status: TugStatus
	seed: number
	hostUid: string | null
	players: Record<string, TugPlayerState>
	sides: Record<TugSide, string | null>
	scores: Record<TugSide, number>
	round: TugRoundState
	pending: TugPendingTurn | null
	lastRecord: TugTurnRecord | null
	roundHistory: TugRoundResult[]
	matchWinner: TugSide | null
}

export interface TugTurnInput {
	seed?: number
	a?: { card?: TugCardId; focus?: number }
	b?: { card?: TugCardId; focus?: number }
}

export interface TugTurnResult {
	round: TugRoundState
	players: Record<TugSide, TugPlayerState>
	record: TugTurnRecord
	roundWinner: TugSide | null
}

const SIDES: readonly TugSide[] = ['A', 'B']

function otherSide(s: TugSide): TugSide {
	return s === 'A' ? 'B' : 'A'
}

function clamp(v: number, lo: number, hi: number): number {
	return Math.max(lo, Math.min(hi, v))
}

function clampFlag(v: number): number {
	return clamp(v, -TUG_FLAG_MAX, TUG_FLAG_MAX)
}

function isTugCard(v: unknown): v is TugCardId {
	return typeof v === 'string' && v in TUG_CARDS
}

/** 確定性雜湊 PRNG（mulberry32 單步輸出 [0, 1)） */
export function rollTugSlot(
	seed: number,
	roundNo: number,
	turnNo: number,
	side: TugSide,
	slotIdx: number,
): number {
	let h = (seed | 0) ^ 0x9e3779b9
	h = Math.imul(h ^ (roundNo * 73856093), 0x85ebca6b)
	h = Math.imul(h ^ (turnNo * 19349663), 0xc2b2ae35)
	h = Math.imul(h ^ (side === 'A' ? 0x13579bdf : 0x2468ace0), 0x27d4eb2d)
	h = Math.imul(h ^ (slotIdx * 83492791), 0x165667b1)
	h ^= h >>> 15
	return ((h >>> 0) % 1000000) / 1000000
}

export function freshRound(roundNo: number): TugRoundState {
	return {
		round: Math.max(1, roundNo),
		turnIndex: 0,
		flag: 0,
		turnWindowMs: TUG_TURN_WINDOW_MS,
	}
}

function freshPlayer(uid: string, name: string): TugPlayerState {
	return {
		uid,
		name,
		focus: TUG_FOCUS_START,
		maxFocus: TUG_FOCUS_MAX,
		entangledTurns: 0,
		totalHits: 0,
		totalSlots: 0,
		perfectTurns: 0,
	}
}

/**
 * 純函式核心：解析單一同步回合。
 * 同 (seed, round, players, input) 必得完全相同結果。
 */
export function resolveTugTurn(
	round: TugRoundState,
	playersIn: Record<TugSide, TugPlayerState>,
	input: TugTurnInput = {},
): TugTurnResult {
	const seed = (input.seed ?? 1) | 0
	const players: Record<TugSide, TugPlayerState> = { A: { ...playersIn.A }, B: { ...playersIn.B } }
	const r: TugRoundState = { ...round }
	const nextTurn = r.turnIndex + 1

	const rawForce: Record<TugSide, number> = { A: 0, B: 0 }
	const rolls: Record<TugSide, TugSideRoll> = {} as Record<TugSide, TugSideRoll>
	const cardsUsed: Record<TugSide, TugCardId> = { A: 'steady', B: 'steady' }
	const hitsOf: Record<TugSide, number> = { A: 0, B: 0 }
	const perfectOf: Record<TugSide, boolean> = { A: false, B: false }

	// 1) 各方選卡、扣專注、擲格
	for (const side of SIDES) {
		const p = players[side]
		const sub = side === 'A' ? input.a : input.b
		let cardId: TugCardId = isTugCard(sub?.card) ? sub.card : 'steady'
		let meta = TUG_CARDS[cardId]
		if (p.focus < meta.cost) {
			cardId = 'steady'
			meta = TUG_CARDS.steady
		}
		p.focus -= meta.cost
		cardsUsed[side] = cardId

		const reqFocus = Math.max(0, Math.floor(Number(sub?.focus) || 0))
		const focusSpent = clamp(reqFocus, 0, Math.min(p.focus, meta.slots))
		p.focus -= focusSpent

		const accPenalty = p.entangledTurns > 0 ? TUG_ENTANGLE_PENALTY : 0
		if (p.entangledTurns > 0) p.entangledTurns -= 1
		const accuracy = clamp(meta.accuracy - accPenalty, 0.15, 0.98)

		const slots: TugSlotOutcome[] = []
		const randomCount = meta.slots - focusSpent
		let hits = 0
		for (let i = 0; i < meta.slots; i++) {
			if (i >= randomCount) {
				slots.push('focus')
				hits += 1
			} else {
				const rv = rollTugSlot(seed, r.round, nextTurn, side, i)
				if (rv < accuracy) {
					slots.push('hit')
					hits += 1
				} else {
					slots.push('miss')
				}
			}
		}
		const perfect = hits === meta.slots
		hitsOf[side] = hits
		perfectOf[side] = perfect

		p.totalHits += hits
		p.totalSlots += meta.slots
		if (perfect) p.perfectTurns += 1

		rawForce[side] = hits * meta.pullPerHit * (perfect ? TUG_PERFECT_MULT : 1)
		rolls[side] = {
			card: cardId,
			focusSpent,
			slots,
			hits,
			perfect,
			force: rawForce[side],
			accuracy,
			focusAfter: p.focus,
		}
	}

	// 2) 卡牌特殊效果：鐵壁減傷 / 絆繩干擾 / 聚氣回能
	const forceOf: Record<TugSide, number> = { A: rawForce.A, B: rawForce.B }
	for (const side of SIDES) {
		const opp = otherSide(side)
		const cardId = cardsUsed[side]
		const hits = hitsOf[side]
		const perfect = perfectOf[side]
		if (cardId === 'wall') {
			const mult = hits >= 2 ? 0.35 : hits === 1 ? 0.65 : 1
			forceOf[opp] *= mult
		} else if (cardId === 'entangle' && hits >= 2) {
			players[opp].entangledTurns = Math.max(players[opp].entangledTurns, TUG_ENTANGLE_TURNS)
		} else if (cardId === 'charge' && hits >= 1) {
			players[side].focus = Math.min(players[side].maxFocus, players[side].focus + (perfect ? 3 : 2))
		}
	}

	// 3) 回合末回復專注（+1；3 格以上全中額外 +1）
	for (const side of SIDES) {
		const p = players[side]
		const cardMeta = TUG_CARDS[cardsUsed[side]]
		const regen = 1 + (perfectOf[side] && cardMeta.slots >= 3 ? 1 : 0)
		p.focus = Math.min(p.maxFocus, p.focus + regen)
		rolls[side].focusAfter = p.focus
		rolls[side].force = forceOf[side]
	}

	// 4) 淨拉力 → 旗幟
	const flagBefore = r.flag
	const net = forceOf.A - forceOf.B
	const flag = clampFlag(flagBefore + net)
	r.flag = flag
	r.turnIndex = nextTurn

	// 5) 小節勝負
	let roundWinner: TugSide | null = null
	if (flag >= TUG_WIN_LINE) roundWinner = 'A'
	else if (flag <= -TUG_WIN_LINE) roundWinner = 'B'

	const record: TugTurnRecord = {
		turn: nextTurn,
		a: rolls.A,
		b: rolls.B,
		flagBefore,
		flagAfter: flag,
		net,
	}
	return { round: r, players, record, roundWinner }
}

// ── 房間生命週期（racing/metalslug 同模式）─────────────────

export function newTugRoom(): TugRoomState {
	return {
		status: 'lobby',
		seed: 1,
		hostUid: null,
		players: {},
		sides: { A: null, B: null },
		scores: { A: 0, B: 0 },
		round: freshRound(1),
		pending: null,
		lastRecord: null,
		roundHistory: [],
		matchWinner: null,
	}
}

export function joinTugRoom(
	room: TugRoomState,
	player: { uid: string; name: string },
	_now = Date.now(),
): boolean {
	const existing = room.players[player.uid]
	if (existing) {
		existing.name = player.name
		if (!room.hostUid) room.hostUid = player.uid
		return true
	}
	if (Object.keys(room.players).length >= TUG_MAX_PLAYERS) return false
	room.players[player.uid] = freshPlayer(player.uid, player.name)
	if (!room.sides.A) room.sides.A = player.uid
	else if (!room.sides.B) room.sides.B = player.uid
	if (!room.hostUid) room.hostUid = player.uid
	return true
}

export function leaveTugRoom(room: TugRoomState, uid: string): void {
	const side = room.sides.A === uid ? 'A' : room.sides.B === uid ? 'B' : null
	delete room.players[uid]
	if (room.hostUid === uid) room.hostUid = room.sides.A ?? room.sides.B
	if (!side) return
	room.sides[side] = null
	if (room.status !== 'lobby') {
		const remainingSide: TugSide | null = room.sides.A ? 'A' : room.sides.B ? 'B' : null
		if (remainingSide && room.status === 'playing') {
			room.scores[remainingSide] = TUG_WINS_NEEDED
			room.status = 'finished'
			room.matchWinner = remainingSide
			room.pending = null
		}
		if (!room.sides.A && !room.sides.B) {
			room.status = 'lobby'
			room.matchWinner = null
			room.scores = { A: 0, B: 0 }
			room.roundHistory = []
			room.pending = null
		}
	}
}

function openPendingTurn(room: TugRoomState, now: number): void {
	room.pending = {
		turn: room.round.turnIndex + 1,
		startedAt: now,
		a: null,
		b: null,
	}
}

export function startTugMatch(
	room: TugRoomState,
	starter: { uid: string; name: string },
	now = Date.now(),
): boolean {
	if (room.status === 'playing') return false
	if (!room.players[starter.uid]) joinTugRoom(room, starter, now)
	if (!room.sides.A || !room.sides.B) return false
	room.status = 'playing'
	room.seed = (now & 0x7fffffff) || 1
	room.scores = { A: 0, B: 0 }
	room.round = freshRound(1)
	room.lastRecord = null
	room.roundHistory = []
	room.matchWinner = null
	for (const uid of Object.keys(room.players)) {
		room.players[uid] = freshPlayer(uid, room.players[uid].name)
	}
	if (!room.hostUid) room.hostUid = starter.uid
	openPendingTurn(room, now)
	return true
}

function beginNextRound(room: TugRoomState, now: number): void {
	room.round = freshRound(room.round.round + 1)
	room.lastRecord = null
	for (const side of SIDES) {
		const uid = room.sides[side]
		if (!uid || !room.players[uid]) continue
		const p = room.players[uid]
		p.entangledTurns = 0
		p.focus = Math.max(TUG_FOCUS_START, Math.min(p.maxFocus, p.focus))
	}
	openPendingTurn(room, now)
}

function applyRoundResult(room: TugRoomState, winner: TugSide, now: number): void {
	room.scores[winner] += 1
	room.roundHistory.push({
		round: room.round.round,
		winner,
		turns: room.round.turnIndex,
		flag: room.round.flag,
	})
	if (room.scores[winner] >= TUG_WINS_NEEDED) {
		room.status = 'finished'
		room.matchWinner = winner
		room.pending = null
	} else {
		beginNextRound(room, now)
	}
}

function flushPending(room: TugRoomState, now: number, force = false): TugSide | null {
	const pending = room.pending
	if (!pending || !room.sides.A || !room.sides.B) return null
	if (!force && (!pending.a || !pending.b)) return null
	const input: TugTurnInput = {
		seed: room.seed,
		a: pending.a ?? { card: 'steady', focus: 0 },
		b: pending.b ?? { card: 'steady', focus: 0 },
	}
	const res = resolveTugTurn(
		room.round,
		{ A: room.players[room.sides.A], B: room.players[room.sides.B] },
		input,
	)
	room.players[room.sides.A] = res.players.A
	room.players[room.sides.B] = res.players.B
	room.round = res.round
	room.lastRecord = res.record
	room.pending = null
	if (res.roundWinner) {
		applyRoundResult(room, res.roundWinner, now)
	} else {
		openPendingTurn(room, now)
	}
	return res.roundWinner
}

export interface TugSubmitResult {
	resolved: boolean
	accepted: boolean
	roundWinner: TugSide | null
	matchWinner: TugSide | null
}

/** 玩家鎖定本回合的卡牌＋專注點；雙方鎖定立即開獎 */
export function submitTugTurn(
	room: TugRoomState,
	uid: string,
	input: { card?: string; focus?: number },
	now = Date.now(),
): TugSubmitResult {
	if (room.status !== 'playing' || !room.players[uid]) {
		return { resolved: false, accepted: false, roundWinner: null, matchWinner: room.matchWinner }
	}
	const side: TugSide | null = room.sides.A === uid ? 'A' : room.sides.B === uid ? 'B' : null
	if (!side) {
		return { resolved: false, accepted: false, roundWinner: null, matchWinner: room.matchWinner }
	}

	if (!room.pending || room.pending.turn !== room.round.turnIndex + 1) {
		openPendingTurn(room, now)
	}
	const pending = room.pending!
	const key = side === 'A' ? 'a' : 'b'
	if (pending[key]) {
		// 本回合已鎖定，防止重複修改
		return { resolved: false, accepted: false, roundWinner: null, matchWinner: room.matchWinner }
	}
	const card: TugCardId = isTugCard(input.card) ? input.card : 'steady'
	const focus = Math.max(0, Math.floor(Number(input.focus) || 0))
	pending[key] = { card, focus }

	const hadBoth = Boolean(pending.a && pending.b)
	const roundWinner = hadBoth ? flushPending(room, now, false) : null
	return {
		resolved: hadBoth,
		accepted: true,
		roundWinner,
		matchWinner: room.matchWinner,
	}
}

/** 向下相容端點別名 */
export const submitTugBeat = submitTugTurn

/** 回合倒數過期：缺席方自動出 steady (0 專注) 並結算 */
export function tugTick(room: TugRoomState, now = Date.now()): boolean {
	if (room.status !== 'playing' || !room.pending) return false
	if (now - room.pending.startedAt < room.round.turnWindowMs) return false
	flushPending(room, now, true)
	return true
}

export function resetTugToLobby(room: TugRoomState): void {
	room.status = 'lobby'
	room.scores = { A: 0, B: 0 }
	room.round = freshRound(1)
	room.pending = null
	room.lastRecord = null
	room.roundHistory = []
	room.matchWinner = null
	for (const uid of Object.keys(room.players)) {
		room.players[uid] = freshPlayer(uid, room.players[uid].name)
	}
}

export function tugMatchWinnerName(room: TugRoomState): string | null {
	if (!room.matchWinner || !room.sides[room.matchWinner]) return null
	return room.players[room.sides[room.matchWinner] ?? '']?.name ?? null
}

export function formatTugShare(room: TugRoomState): string {
	const aUid = room.sides.A
	const bUid = room.sides.B
	const aName = aUid ? (room.players[aUid]?.name ?? aUid) : '—'
	const bName = bUid ? (room.players[bUid]?.name ?? bUid) : '—'
	const lines = ['🪢 **卡牌拔河戰報**（BO3・專注擲骰）']
	if (room.status === 'lobby' || (!aUid && !bUid)) {
		lines.push('尚無對戰，邀請一位好友來對決吧！')
		return lines.join('\n')
	}
	if (room.matchWinner) {
		const name = tugMatchWinnerName(room)
		lines.push(`🏆 **${aName} vs ${bName}** → **${name}** 奪冠 ${room.scores.A} : ${room.scores.B}`)
	} else {
		lines.push(`**${aName}** vs **${bName}**・進行中 ${room.scores.A} : ${room.scores.B}`)
	}
	for (const h of room.roundHistory) {
		const winnerName = h.winner === 'A' ? aName : bName
		lines.push(
			`第 ${h.round} 小節：**${winnerName}**（${h.turns} 回合・旗 ${h.flag >= 0 ? '+' : ''}${h.flag.toFixed(1)}）`,
		)
	}
	if (room.lastRecord && room.status === 'playing') {
		lines.push(
			`第 ${room.round.round} 小節第 ${room.round.turnIndex} 回合・旗 ${room.round.flag >= 0 ? '+' : ''}${room.round.flag.toFixed(1)}`,
		)
	}
	return lines.join('\n')
}
