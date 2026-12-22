// 節奏拔河（Rhythm Tug-of-War）1v1 對戰房間引擎
// 核心不變式：所有模擬結果只由 (beatIndex, quality, card) 序列決定，
// 絕不依賴絕對時間戳；時間戳只用於「缺勤輸入過期視作 skip」的伺服器便利判定（同 racing 的 advanceRaceClock 模式）。

export type TugSide = 'A' | 'B'
export type TugQuality = 'perfect' | 'good' | 'miss' | 'skip'
export type TugCardId = 'pull' | 'wall' | 'entangle' | 'charge' | 'tempo' | 'reversal' | 'ultimate'
export type TugStatus = 'lobby' | 'playing' | 'finished'

/** 每拍基礎拉力（旗幟位移單位）；quality 倍率作用於此 */
export const TUG_BASE_PULL = 0.5
/** 過勝線：旗幟位移 |flag| >= 8 即分出該小節勝負 */
export const TUG_WIN_LINE = 8
/** 旗幟位移硬上限（顯示與結算都用得到） */
export const TUG_FLAG_MAX = 10
/** 極限位置：|flag| >= 6 時落後方下一拍強制 Miss（踉蹌） */
export const TUG_STUMBLE_LINE = 6
/** 能量上限（只靠節奏賺取：Perfect +2、Good +1） */
export const TUG_ENERGY_MAX = 10
/** 連Perfect節奏流：每段 +5% 拉力，最多 10 段（+50%） */
export const TUG_FLOW_STEP = 0.05
export const TUG_FLOW_CAP_STREAK = 10
/** 猛拉：本拍拉力 ×1.6 */
export const TUG_PULL_MULT = 1.6
/** 鐵壁：吸收對方拉力 3 拍 */
export const TUG_WALL_BEATS = 3
/** 絆繩：對方拉力 ×0.6，持續 2 拍 */
export const TUG_SLOW_BEATS = 2
export const TUG_SLOW_MULT = 0.6
/** 大招：3 拍持續大力拉（每拍拉力 >= 1.8×基礎），需 3 連 Perfect */
export const TUG_ULTIMATE_BEATS = 3
export const TUG_ULTIMATE_MULT = 1.8
export const TUG_ULTIMATE_STREAK = 3
/** 每小節 BPM（三小節 72→84→96，第 4 小節起維持 96） */
export const TUG_ROUND_BPM = [72, 84, 96]
/** BO3：先取得 2 勝者贏得整場 */
export const TUG_WINS_NEEDED = 2
export const TUG_MAX_PLAYERS = 2

export const TUG_QUALITY_FORCE: Record<TugQuality, number> = {
	perfect: 1,
	good: 0.6,
	miss: 0,
	skip: 0,
}

export interface TugCardMeta {
	id: TugCardId
	name: string
	emoji: string
	cost: number
	desc: string
}

export const TUG_CARDS: Record<TugCardId, TugCardMeta> = {
	pull: { id: 'pull', name: '猛拉', emoji: '💥', cost: 2, desc: '本拍拉力 +60%' },
	wall: { id: 'wall', name: '鐵壁', emoji: '🛡️', cost: 3, desc: '吸收對方拉力 3 拍（含出牌拍）' },
	entangle: {
		id: 'entangle',
		name: '絆繩',
		emoji: '🪢',
		cost: 2,
		desc: '對方拉力 -40%，2 拍（含出牌拍）',
	},
	charge: { id: 'charge', name: '蓄力', emoji: '⚡', cost: 1, desc: '下一個 Perfect 拉力 ×2' },
	tempo: { id: 'tempo', name: '節奏破', emoji: '🌀', cost: 4, desc: '對方本拍自動 Miss' },
	reversal: {
		id: 'reversal',
		name: '反轉',
		emoji: '🔄',
		cost: 5,
		desc: '翻轉本拍淨拉力方向（僅落後時可用）',
	},
	ultimate: {
		id: 'ultimate',
		name: '大招',
		emoji: '🔥',
		cost: 6,
		desc: '3 拍持續大力拉（需 3 連 Perfect）',
	},
}

export interface TugPlayerState {
	uid: string
	name: string
	/** 能量（0~10），只靠節奏賺取、靠出牌消耗 */
	energy: number
	/** 連續 Perfect 數（節奏流） */
	streak: number
	charged: boolean
	pullBeats: number
	/** 被鐵壁：本方拉力被吸收的剩餘拍數 */
	absorbedBeats: number
	/** 被絆繩：拉力 ×0.6 的剩餘拍數 */
	slowedBeats: number
	/** 被節奏破：下一拍強制 Miss */
	tempoBreak: boolean
	ultimateBeats: number
	/** 踉蹌：剩餘強制 Miss 拍數 */
	stunBeats: number
	// 統計
	perfects: number
	goods: number
	misses: number
	stumbles: number
}

export interface TugRoundState {
	/** 1-based 小節序 */
	round: number
	/** 本小節已解析的拍數 */
	beatIndex: number
	/** 旗幟位移：正 = A 方勝面，負 = B 方勝面（0 為中線） */
	flag: number
	bpm: number
	/** 單拍時間窗（ms）：缺勤輸入過期後視作 skip */
	beatWindowMs: number
}

export interface TugBeatRecord {
	beat: number
	a: TugQuality
	b: TugQuality
	cardA: TugCardId | null
	cardB: TugCardId | null
	flagBefore: number
	flagAfter: number
	net: number
	energyA: number
	energyB: number
}

export interface TugRoundResult {
	round: number
	winner: TugSide
	beats: number
	flag: number
}

interface TugBeatSideInput {
	quality: TugQuality
	card: TugCardId | null
}

interface TugPendingBeat {
	beat: number
	startedAt: number
	a: TugBeatSideInput | null
	b: TugBeatSideInput | null
}

export interface TugRoomState {
	status: TugStatus
	hostUid: string | null
	players: Record<string, TugPlayerState>
	sides: Record<TugSide, string | null>
	scores: Record<TugSide, number>
	round: TugRoundState
	pending: TugPendingBeat | null
	lastRecord: TugBeatRecord | null
	roundHistory: TugRoundResult[]
	matchWinner: TugSide | null
}

export interface TugBeatInput {
	a?: TugQuality
	b?: TugQuality
	cardA?: TugCardId
	cardB?: TugCardId
}

export interface TugBeatResult {
	round: TugRoundState
	players: Record<TugSide, TugPlayerState>
	record: TugBeatRecord
	roundWinner: TugSide | null
}

const SIDES: readonly TugSide[] = ['A', 'B']

function otherSide(s: TugSide): TugSide {
	return s === 'A' ? 'B' : 'A'
}

export function freshRound(roundNo: number): TugRoundState {
	const idx = Math.min(Math.max(1, roundNo) - 1, TUG_ROUND_BPM.length - 1)
	const bpm = TUG_ROUND_BPM[idx]
	return {
		round: Math.max(1, roundNo),
		beatIndex: 0,
		flag: 0,
		bpm,
		beatWindowMs: Math.round(60000 / bpm),
	}
}

function freshPlayer(uid: string, name: string): TugPlayerState {
	return {
		uid,
		name,
		energy: 0,
		streak: 0,
		charged: false,
		pullBeats: 0,
		absorbedBeats: 0,
		slowedBeats: 0,
		tempoBreak: false,
		ultimateBeats: 0,
		stunBeats: 0,
		perfects: 0,
		goods: 0,
		misses: 0,
		stumbles: 0,
	}
}

function clampFlag(v: number): number {
	return Math.max(-TUG_FLAG_MAX, Math.min(TUG_FLAG_MAX, v))
}

function isTugCard(v: unknown): v is TugCardId {
	return typeof v === 'string' && v in TUG_CARDS
}

function isTugQuality(v: unknown): v is TugQuality {
	return v === 'perfect' || v === 'good' || v === 'miss' || v === 'skip'
}

/**
 * 純函式核心：解析單拍。
 * 輸入 = 兩方 quality（缺省視為 skip）＋ 兩方出牌（缺省不出牌），
 * 輸出 = 新的 round / players / 本拍紀錄 / 小節勝負。同輸入必同輸出。
 */
export function resolveTugBeat(
	round: TugRoundState,
	playersIn: Record<TugSide, TugPlayerState>,
	input: TugBeatInput = {},
): TugBeatResult {
	const players: Record<TugSide, TugPlayerState> = { A: { ...playersIn.A }, B: { ...playersIn.B } }
	const r: TugRoundState = { ...round }
	let reversalBy: TugSide | null = null
	const usedCard: Record<TugSide, TugCardId | null> = { A: null, B: null }
	const effectiveQuality: Record<TugSide, TugQuality> = { A: 'skip', B: 'skip' }

	// ── 1) 出牌階段（固定 A→B 順序，結果可重放）──
	for (const side of SIDES) {
		const raw = side === 'A' ? input.cardA : input.cardB
		if (!isTugCard(raw)) continue
		const p = players[side]
		const opp = players[otherSide(side)]
		const meta = TUG_CARDS[raw]
		let ok = p.energy >= meta.cost
		if (ok && raw === 'reversal') {
			const behind = (side === 'A' && r.flag < 0) || (side === 'B' && r.flag > 0)
			ok = behind
		}
		if (ok && raw === 'ultimate') ok = p.streak >= TUG_ULTIMATE_STREAK
		if (!ok) continue
		p.energy -= meta.cost
		usedCard[side] = raw
		switch (raw) {
			case 'pull':
				p.pullBeats = 1
				break
			case 'wall':
				opp.absorbedBeats = Math.max(opp.absorbedBeats, TUG_WALL_BEATS)
				break
			case 'entangle':
				opp.slowedBeats = Math.max(opp.slowedBeats, TUG_SLOW_BEATS)
				break
			case 'charge':
				p.charged = true
				break
			case 'tempo':
				opp.tempoBreak = true
				break
			case 'reversal':
				reversalBy = side
				break
			case 'ultimate':
				p.ultimateBeats = TUG_ULTIMATE_BEATS
				break
		}
	}

	// ── 2) 節奏判定（quality → 能量／連擊）＋ 3) 拉力計算 ──
	const forceOf: Record<TugSide, number> = { A: 0, B: 0 }
	for (const side of SIDES) {
		const p = players[side]
		let quality: TugQuality = side === 'A' ? (input.a ?? 'skip') : (input.b ?? 'skip')
		if (!isTugQuality(quality)) quality = 'skip'
		if (p.stunBeats > 0) {
			quality = 'miss'
			p.stunBeats -= 1
			p.stumbles += 1
		} else if (p.tempoBreak) {
			quality = 'miss'
			p.tempoBreak = false
		}
		effectiveQuality[side] = quality

		let mult = TUG_QUALITY_FORCE[quality]
		if (quality === 'perfect') {
			// 節奏流：以本拍前的連Perfect數計算加成
			mult *= 1 + Math.min(p.streak, TUG_FLOW_CAP_STREAK) * TUG_FLOW_STEP
			if (p.charged) {
				mult *= 2
				p.charged = false
			}
			p.energy = Math.min(TUG_ENERGY_MAX, p.energy + 2)
			p.streak += 1
			p.perfects += 1
		} else if (quality === 'good') {
			p.energy = Math.min(TUG_ENERGY_MAX, p.energy + 1)
			p.streak = 0
			p.goods += 1
		} else if (quality === 'miss') {
			p.energy = Math.max(0, p.energy - 1)
			p.streak = 0
			p.misses += 1
		}
		// skip：喘息（不掉能量），但連Perfect中斷
		else {
			p.streak = 0
		}

		let force = TUG_BASE_PULL * mult
		if (p.slowedBeats > 0) {
			force *= TUG_SLOW_MULT
			p.slowedBeats -= 1
		}
		if (p.pullBeats > 0) {
			force *= TUG_PULL_MULT
			p.pullBeats = 0
		}
		if (p.ultimateBeats > 0) {
			// 大招為「持續」拉力：即使本拍 Miss 也保底 1.8×
			force = Math.max(force, TUG_BASE_PULL * TUG_ULTIMATE_MULT)
			p.ultimateBeats -= 1
		}
		forceOf[side] = force
	}

	// ── 4) 鐵壁吸收（出牌者以外的對方）──
	for (const side of SIDES) {
		if (players[side].absorbedBeats > 0) {
			forceOf[side] = 0
			players[side].absorbedBeats -= 1
		}
	}

	// ── 5) 淨拉力 → 旗幟（反轉在此生效）──
	const flagBefore = r.flag
	let net = forceOf.A - forceOf.B
	if (reversalBy) net = -net
	const flag = clampFlag(flagBefore + net)
	r.flag = flag
	r.beatIndex += 1

	// ── 6) 極限位置：落後方踉蹌（下一拍強制 Miss）──
	if (Math.abs(flag) >= TUG_STUMBLE_LINE) {
		const lagging: TugSide = flag > 0 ? 'B' : 'A'
		players[lagging].stunBeats = 1
	}

	// ── 7) 小節勝負 ──
	let roundWinner: TugSide | null = null
	if (flag >= TUG_WIN_LINE) roundWinner = 'A'
	else if (flag <= -TUG_WIN_LINE) roundWinner = 'B'

	const record: TugBeatRecord = {
		beat: r.beatIndex,
		a: effectiveQuality.A,
		b: effectiveQuality.B,
		cardA: usedCard.A,
		cardB: usedCard.B,
		flagBefore,
		flagAfter: flag,
		net,
		energyA: players.A.energy,
		energyB: players.B.energy,
	}
	return { round: r, players, record, roundWinner }
}

// ── 房間生命週期（racing/metalslug 同模式）─────────────────

export function newTugRoom(): TugRoomState {
	return {
		status: 'lobby',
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
			// 對手離場 = 棄權：剩餘玩家帶走整場
			room.scores[remainingSide] = TUG_WINS_NEEDED
			room.status = 'finished'
			room.matchWinner = remainingSide
		}
		if (!room.sides.A && !room.sides.B) {
			room.status = 'lobby'
			room.matchWinner = null
			room.scores = { A: 0, B: 0 }
			room.roundHistory = []
		}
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
	room.scores = { A: 0, B: 0 }
	room.round = freshRound(1)
	room.pending = null
	room.lastRecord = null
	room.roundHistory = []
	room.matchWinner = null
	for (const uid of Object.keys(room.players)) {
		room.players[uid] = freshPlayer(uid, room.players[uid].name)
	}
	if (!room.hostUid) room.hostUid = starter.uid
	return true
}

function beginNextRound(room: TugRoomState): void {
	room.round = freshRound(room.round.round + 1)
	room.pending = null
	room.lastRecord = null
	for (const side of SIDES) {
		const uid = room.sides[side]
		if (!uid || !room.players[uid]) continue
		const p = room.players[uid]
		// 能量跨小節保留（整場投資），狀態效果與連擊重開
		p.streak = 0
		p.charged = false
		p.pullBeats = 0
		p.absorbedBeats = 0
		p.slowedBeats = 0
		p.tempoBreak = false
		p.ultimateBeats = 0
		p.stunBeats = 0
	}
}

function applyRoundResult(room: TugRoomState, winner: TugSide): void {
	room.scores[winner] += 1
	room.roundHistory.push({
		round: room.round.round,
		winner,
		beats: room.round.beatIndex,
		flag: room.round.flag,
	})
	if (room.scores[winner] >= TUG_WINS_NEEDED) {
		room.status = 'finished'
		room.matchWinner = winner
	} else {
		beginNextRound(room)
	}
}

function flushPending(
	room: TugRoomState,
	missingQuality: TugQuality = 'skip',
	force = false,
): TugSide | null {
	const pending = room.pending
	if (!pending || !room.sides.A || !room.sides.B) return null
	// 雙人都提交才解析；force=true（tugTick 過期）時缺勤方視作 skip
	if (!force && (!pending.a || !pending.b)) return null
	const input: TugBeatInput = {
		a: pending.a?.quality ?? missingQuality,
		b: pending.b?.quality ?? missingQuality,
		cardA: pending.a?.card ?? undefined,
		cardB: pending.b?.card ?? undefined,
	}
	const res = resolveTugBeat(
		room.round,
		{ A: room.players[room.sides.A], B: room.players[room.sides.B] },
		input,
	)
	room.players[room.sides.A] = res.players.A
	room.players[room.sides.B] = res.players.B
	room.round = res.round
	room.lastRecord = res.record
	room.pending = null
	if (res.roundWinner) applyRoundResult(room, res.roundWinner)
	return res.roundWinner
}

export interface TugSubmitResult {
	resolved: boolean
	roundWinner: TugSide | null
	matchWinner: TugSide | null
}

/**
 * 玩家提交本拍量化輸入（quality＋選牌）。
 * quality 由客戶端依自身節拍時鐘判定後上送（同 racing 的遙測信任模型）；
 * 雙方都提交後解析該拍，任一缺失在 tugTick 過期時視作 skip。
 */
export function submitTugBeat(
	room: TugRoomState,
	uid: string,
	input: { quality?: string; card?: string },
	now = Date.now(),
): TugSubmitResult {
	if (room.status !== 'playing' || !room.players[uid]) {
		return { resolved: false, roundWinner: null, matchWinner: room.matchWinner }
	}
	const side: TugSide | null = room.sides.A === uid ? 'A' : room.sides.B === uid ? 'B' : null
	if (!side) return { resolved: false, roundWinner: null, matchWinner: room.matchWinner }

	const nextBeat = room.round.beatIndex + 1
	if (!room.pending || room.pending.beat !== nextBeat) {
		room.pending = { beat: nextBeat, startedAt: now, a: null, b: null }
	}
	const pending = room.pending
	const key = side === 'A' ? 'a' : 'b'
	const quality: TugQuality = isTugQuality(input.quality) ? input.quality : 'skip'
	const card = isTugCard(input.card) ? input.card : null
	const prev = pending[key] ?? null
	pending[key] = { quality, card: card ?? prev?.card ?? null }

	const hadBoth = Boolean(pending.a && pending.b)
	const roundWinner = hadBoth ? flushPending(room) : null
	return {
		resolved: hadBoth,
		roundWinner,
		matchWinner: room.matchWinner,
	}
}

/** 拍時窗過期：缺勤輸入視作 skip 強制解析（回傳本 tick 是否解析了拍） */
export function tugTick(room: TugRoomState, now = Date.now()): boolean {
	if (room.status !== 'playing' || !room.pending) return false
	if (now - room.pending.startedAt < room.round.beatWindowMs) return false
	flushPending(room, 'skip', true)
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
	const lines = [`🪢 **節奏拔河戰報**（BO3・${TUG_ROUND_BPM[0]}→${TUG_ROUND_BPM[2]} BPM）`]
	if (room.status === 'lobby' || (!aUid && !bUid)) {
		lines.push('尚無對戰，邀請一位好友來拉繩吧！')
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
			`第 ${h.round} 小節：**${winnerName}**（${h.beats} 拍・旗 ${h.flag >= 0 ? '+' : ''}${h.flag.toFixed(1)}）`,
		)
	}
	if (room.lastRecord && room.status === 'playing') {
		lines.push(
			`第 ${room.round.round} 小節第 ${room.round.beatIndex} 拍・旗 ${room.round.flag >= 0 ? '+' : ''}${room.round.flag.toFixed(1)}`,
		)
	}
	return lines.join('\n')
}
