// Boss 對決（合作節奏拔河 + 打 Boss）房間引擎
// 核心不變式：所有模擬結果只由 (fightBeat, 各玩家 quality, 各玩家 card, Boss 血量) 序列決定，
// 絕不依賴絕對時間戳；時間戳只用於「缺勤輸入過期視作 skip」的伺服器便利判定（同 tugofwar 的 tugTick 模式）。
//
// 玩法：全隊（2~4 人）按節拍拉繩。全隊拉力同時做兩件事：
//   ① 把旗幟往村方推（拔河本體）；② 對 Boss 造成傷害。
//   Boss 按拍反拉（把旗往自己那側推）＋ 招式（震地 Slam／護盾 Shield／狂暴 Rage）。
//   Boss 血量歸零＝討伐成功（勝）；旗幟被推到 Boss 勝線＝討伐失敗（負）。

export type BossQuality = 'perfect' | 'good' | 'miss' | 'skip'
export type BossCardId = 'power' | 'smash' | 'guard' | 'surge' | 'ult'
export type BossStatus = 'lobby' | 'playing' | 'finished'
export type BossPhase = 'intro' | 'fighting'
export type BossAbility = 'none' | 'shield' | 'rage' | 'slam'

export const BOSS_MAX_PLAYERS = 4
export const BOSS_MIN_PLAYERS = 2
/** 每拍每位玩家的基礎拉力（Perfect）；同時是「拉力 → 傷害」的基準量綱 */
export const BOSS_BASE_PULL = 0.5
/** 全隊拉力 → 對 Boss 傷害的倍率 */
export const BOSS_DMG_SCALE = 4
/** 旗幟位移硬上限（顯示用） */
export const BOSS_FLAG_MAX = 10
/** Boss 勝線：旗幟 <= -8（被推到 Boss 側）即敗北 */
export const BOSS_WIN_FLAG = -8
/** Boss 血量 */
export const BOSS_HP = 150
/** Boss 每拍反拉（旗向 Boss 側） */
export const BOSS_BASE_BAS = 0.5
export const BOSS_RAGE_BAS = 0.9
export const BOSS_SLAM_BAS = 0.8
/** 震地：每 6 拍一次，瞬間擊退 + 全員眩暈 1 拍 */
export const BOSS_SLAM_PERIOD = 6
export const BOSS_SLAM_KNOCK = 4
export const BOSS_SLAM_STUN = 1
/** 護盾：2 拍內對 Boss 傷害 ×0.3（震地後施放） */
export const BOSS_SHIELD_RESIST = 0.3
export const BOSS_SHIELD_BEATS = 2
/** 狂暴：血量首次跌破 25% 觸發，6 拍內反拉更強、受擊 ×0.5 */
export const BOSS_RAGE_THRESHOLD = 0.25
export const BOSS_RAGE_BEATS = 6
export const BOSS_RAGE_RESIST = 0.5
/** 開場演出（Boss 降臨）：第 0 拍 Boss 無敵、不震地；玩家眩暈 1 拍 */
export const BOSS_INTRO_BEATS = 1
/** 能量上限（只靠節奏賺取：Perfect +2、Good +1、Miss -1） */
export const BOSS_ENERGY_MAX = 10
/** 連Perfect節奏流：每段 +5% 輸出，最多 10 段（+50%） */
export const BOSS_FLOW_STEP = 0.05
export const BOSS_FLOW_CAP_STREAK = 10
/** 大招（ult）：2 拍全隊輸出 ×2，需任一隊友 3 連 Perfect */
export const BOSS_ULT_BEATS = 2
export const BOSS_ULT_MULT = 2
export const BOSS_ULT_STREAK = 3
/** 齊心聚力（power）：本拍全隊輸出 ×1.5 */
export const BOSS_POWER_MULT = 1.5
/** 破盾錘（smash）：立即破盾 + 本拍全隊輸出 ×2 */
export const BOSS_SMASH_MULT = 2
/** 氣合（surge）：旗幟向村方 +3 */
export const BOSS_SURGE_FLAG = 3
/** BPM（單小節節奏，72） */
export const BOSS_BPM = 72
/** 單拍時間窗（ms）：缺勤輸入過期後視作 skip */
export const BOSS_BEAT_WINDOW_MS = Math.round(60000 / BOSS_BPM)

export const BOSS_QUALITY_FORCE: Record<BossQuality, number> = {
	perfect: 1,
	good: 0.6,
	miss: 0,
	skip: 0,
}

export interface BossCardMeta {
	id: BossCardId
	name: string
	emoji: string
	cost: number
	desc: string
}

export const BOSS_CARDS: Record<BossCardId, BossCardMeta> = {
	power: { id: 'power', name: '齊心聚力', emoji: '💥', cost: 2, desc: '本拍全隊輸出 +50%' },
	surge: { id: 'surge', name: '氣合', emoji: '🌿', cost: 4, desc: '旗幟向村方 +3' },
	guard: { id: 'guard', name: '護村', emoji: '🛡️', cost: 3, desc: '抵銷下一次震地（擊退＋眩暈）' },
	smash: { id: 'smash', name: '破盾錘', emoji: '🔨', cost: 3, desc: '立即破盾 + 本拍輸出 ×2' },
	ult: {
		id: 'ult',
		name: '全村爆發',
		emoji: '🔥',
		cost: 6,
		desc: '2 拍全隊輸出 ×2（需隊友 3 連 Perfect）',
	},
}

export interface BossPlayerState {
	uid: string
	name: string
	/** 能量（0~10），只靠節奏賺取、靠出牌消耗 */
	energy: number
	/** 連續 Perfect 數（節奏流） */
	streak: number
	/** 被震地：剩餘強制 Miss 拍數 */
	stunBeats: number
	// 統計
	perfects: number
	goods: number
	misses: number
	stumbles: number
}

export interface BossState {
	hp: number
	maxHp: number
	phase: BossPhase
	ability: BossAbility
	/** 護盾剩餘拍數 */
	shieldBeats: number
	/** 狂暴剩餘拍數 */
	rageBeats: number
	/** 是否已狂暴過（整場只一次） */
	raged: boolean
	/** 下一次震地的 fightBeat */
	slamAt: number
	/** 大招（ult）剩餘全隊 ×2 拍數（全隊共享） */
	ultBeats: number
	/** 護村（guard）：抵銷下一次震地 */
	guardArmed: boolean
}

export interface BossRoundState {
	/** 已解析拍數（含開場演出拍） */
	fightBeat: number
	bpm: number
	beatWindowMs: number
	/** 旗幟位移：正 = 村方勝面，負 = Boss 勝面（0 為中線） */
	flag: number
}

export interface BossBeatRecord {
	fightBeat: number
	/** 各玩家本拍判定（uid → quality） */
	qualities: Record<string, BossQuality>
	/** 本拍生效的卡牌（uid → cardId） */
	cards: Record<string, BossCardId>
	/** 本拍對 Boss 的總傷害 */
	damage: number
	/** 本拍全隊拉力（已含全隊倍率） */
	teamForce: number
	/** 本拍 Boss 反拉（不含震地擊退） */
	bossPull: number
	flagBefore: number
	flagAfter: number
	bossHpBefore: number
	bossHpAfter: number
	ability: BossAbility
}

export interface BossRoomState {
	status: BossStatus
	hostUid: string | null
	/** 入場順序（座位 0..n-1），決定卡牌處理順序 */
	seatOrder: string[]
	players: Record<string, BossPlayerState>
	boss: BossState
	round: BossRoundState
	/** 待解析拍：全隊都提交後才解析 */
	pending: {
		fightBeat: number
		startedAt: number
		inputs: Record<string, { quality: BossQuality; card: BossCardId | null }>
	} | null
	lastRecord: BossBeatRecord | null
	winner: 'village' | 'boss' | null
}

export interface BossBeatInput {
	/** uid → quality（缺省 skip） */
	quality: Record<string, BossQuality>
	/** uid → card（缺省不出牌） */
	card: Record<string, BossCardId>
}

export interface BossBeatResult {
	round: BossRoundState
	players: Record<string, BossPlayerState>
	boss: BossState
	record: BossBeatRecord
	winner: 'village' | 'boss' | null
}

function isBossCard(v: unknown): v is BossCardId {
	return typeof v === 'string' && v in BOSS_CARDS
}

function isBossQuality(v: unknown): v is BossQuality {
	return v === 'perfect' || v === 'good' || v === 'miss' || v === 'skip'
}

function clampFlag(v: number): number {
	return Math.max(-BOSS_FLAG_MAX, Math.min(BOSS_FLAG_MAX, v))
}

export function freshBossRound(): BossRoundState {
	return { fightBeat: 0, bpm: BOSS_BPM, beatWindowMs: BOSS_BEAT_WINDOW_MS, flag: 0 }
}

function freshBossPlayer(uid: string, name: string): BossPlayerState {
	return {
		uid,
		name,
		energy: 0,
		streak: 0,
		stunBeats: 0,
		perfects: 0,
		goods: 0,
		misses: 0,
		stumbles: 0,
	}
}

function freshBoss(): BossState {
	return {
		hp: BOSS_HP,
		maxHp: BOSS_HP,
		phase: 'intro',
		ability: 'none',
		shieldBeats: 0,
		rageBeats: 0,
		raged: false,
		slamAt: BOSS_SLAM_PERIOD,
		ultBeats: 0,
		guardArmed: false,
	}
}

export function newBossRoom(): BossRoomState {
	return {
		status: 'lobby',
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
 * 純函式核心：解析單拍。
 * 輸入 = 各玩家 quality（缺省 skip）＋ 各玩家出牌（缺省不出牌），
 * 輸出 = 新的 round / players / boss / 本拍紀錄 / 勝負。同輸入必同輸出。
 *
 * 每拍流程（固定順序，可重放）：
 *  1) 出牌（按 seatOrder 固定順序）：設置全隊倍率／氣合／護村／破盾／大招
 *  2) 各玩家節奏判定（quality → 能量／連擊）＋ 個人拉力
 *  3) 全隊拉力 = Σ個人拉力 × 全隊倍率（power／smash／ult）
 *  4) 對 Boss 傷害 = 全隊拉力 × DMG_SCALE × 抗性（護盾／狂暴）；Boss 血量扣減
 *  5) Boss 反拉（calm/rage/slam）＋ 震地（擊退＋全員眩暈）
 *  6) 旗幟淨移 = 全隊拉力 − Boss 反拉 − 震地擊退 + 氣合
 *  7) Boss 招式狀態更新（護盾／狂暴計數、狂暴觸發、震地排程、本拍能力展示）
 *  8) 勝負判定（Boss 血量歸零＝勝；旗 <= 負線＝負）
 */
export function resolveBossBeat(
	round: BossRoundState,
	playersIn: Record<string, BossPlayerState>,
	bossIn: BossState,
	input: BossBeatInput = { quality: {}, card: {} },
): BossBeatResult {
	const players: Record<string, BossPlayerState> = {}
	for (const uid of Object.keys(playersIn)) players[uid] = { ...playersIn[uid] }
	const boss: BossState = { ...bossIn }
	const r: BossRoundState = { ...round }

	const seats = Object.keys(players)
	const usedCards: Record<string, BossCardId> = {}
	const qualities: Record<string, BossQuality> = {}

	// ── 1) 出牌階段（固定 seatOrder 順序，結果可重放）──
	let teamMult = 1
	let surgeFlag = 0
	for (const uid of seats) {
		const raw = input.card?.[uid]
		if (!isBossCard(raw)) continue
		const p = players[uid]
		const meta = BOSS_CARDS[raw]
		let ok = p.energy >= meta.cost
		if (ok && raw === 'ult') ok = seats.some((o) => players[o].streak >= BOSS_ULT_STREAK)
		if (!ok) continue
		p.energy -= meta.cost
		usedCards[uid] = raw
		switch (raw) {
			case 'power':
				teamMult *= BOSS_POWER_MULT
				break
			case 'smash':
				teamMult *= BOSS_SMASH_MULT
				boss.shieldBeats = 0
				break
			case 'guard':
				boss.guardArmed = true
				break
			case 'surge':
				surgeFlag += BOSS_SURGE_FLAG
				break
			case 'ult':
				boss.ultBeats = Math.max(boss.ultBeats, BOSS_ULT_BEATS)
				break
		}
	}

	// ── 2) 各玩家節奏判定（quality → 能量／連擊）＋ 個人拉力 ──
	const hasUlt = boss.ultBeats > 0
	const forceOf: Record<string, number> = {}
	for (const uid of seats) {
		const p = players[uid]
		let quality: BossQuality = input.quality?.[uid] ?? 'skip'
		if (!isBossQuality(quality)) quality = 'skip'
		if (p.stunBeats > 0) {
			quality = 'miss'
			p.stunBeats -= 1
			p.stumbles += 1
		}
		qualities[uid] = quality

		let mult = BOSS_QUALITY_FORCE[quality]
		if (quality === 'perfect') {
			mult *= 1 + Math.min(p.streak, BOSS_FLOW_CAP_STREAK) * BOSS_FLOW_STEP
			p.energy = Math.min(BOSS_ENERGY_MAX, p.energy + 2)
			p.streak += 1
			p.perfects += 1
		} else if (quality === 'good') {
			p.energy = Math.min(BOSS_ENERGY_MAX, p.energy + 1)
			p.streak = 0
			p.goods += 1
		} else if (quality === 'miss') {
			p.energy = Math.max(0, p.energy - 1)
			p.streak = 0
			p.misses += 1
		} else {
			p.streak = 0
		}

		forceOf[uid] = BOSS_BASE_PULL * mult * (hasUlt ? BOSS_ULT_MULT : 1)
	}

	// ── 3) 全隊拉力（含 power／smash 全隊倍率）──
	let teamForce = 0
	for (const uid of seats) teamForce += forceOf[uid]
	teamForce *= teamMult

	// ── 4) 對 Boss 傷害（受護盾／狂暴抗性；開場無敵）──
	const bossHpBefore = boss.hp
	let resist = 1
	if (boss.shieldBeats > 0) resist = BOSS_SHIELD_RESIST
	if (boss.rageBeats > 0) resist *= BOSS_RAGE_RESIST
	const inFight = r.fightBeat >= BOSS_INTRO_BEATS
	const damage = inFight ? teamForce * BOSS_DMG_SCALE * resist : 0
	boss.hp = Math.max(0, boss.hp - damage)

	// ── 5) Boss 反拉（calm/rage/slam）＋ 震地（擊退＋全員眩暈）──
	const isSlamBeat = inFight && r.fightBeat === boss.slamAt
	let bossPull = inFight ? (boss.rageBeats > 0 ? BOSS_RAGE_BAS : BOSS_BASE_BAS) : 0
	let slamKnock = 0
	if (isSlamBeat) {
		bossPull = BOSS_SLAM_BAS
		if (boss.guardArmed) {
			boss.guardArmed = false
		} else {
			slamKnock = BOSS_SLAM_KNOCK
			for (const uid of seats)
				players[uid].stunBeats = Math.max(players[uid].stunBeats, BOSS_SLAM_STUN)
		}
	}

	// ── 6) 旗幟淨移（含氣合）──
	const flagBefore = r.flag
	const flag = clampFlag(flagBefore + teamForce - bossPull - slamKnock + surgeFlag)
	r.flag = flag
	r.fightBeat += 1

	// ── 7) Boss 招式狀態更新 ──
	if (inFight) boss.phase = 'fighting'
	if (boss.shieldBeats > 0) boss.shieldBeats -= 1
	if (boss.rageBeats > 0) boss.rageBeats -= 1
	if (boss.ultBeats > 0) boss.ultBeats -= 1
	if (isSlamBeat) {
		if (boss.hp > BOSS_HP * BOSS_RAGE_THRESHOLD)
			boss.shieldBeats = Math.max(boss.shieldBeats, BOSS_SHIELD_BEATS)
		boss.slamAt += BOSS_SLAM_PERIOD
	}
	if (!boss.raged && boss.hp > 0 && boss.hp <= BOSS_HP * BOSS_RAGE_THRESHOLD) {
		boss.raged = true
		boss.rageBeats = BOSS_RAGE_BEATS
	}
	if (isSlamBeat) boss.ability = 'slam'
	else if (boss.shieldBeats > 0) boss.ability = 'shield'
	else if (boss.rageBeats > 0) boss.ability = 'rage'
	else boss.ability = 'none'

	// ── 8) 勝負判定 ──
	let winner: 'village' | 'boss' | null = null
	if (boss.hp <= 0) winner = 'village'
	else if (flag <= BOSS_WIN_FLAG) winner = 'boss'

	const record: BossBeatRecord = {
		fightBeat: r.fightBeat,
		qualities,
		cards: usedCards,
		damage,
		teamForce,
		bossPull,
		flagBefore,
		flagAfter: flag,
		bossHpBefore,
		bossHpAfter: boss.hp,
		ability: boss.ability,
	}
	return { round: r, players, boss, record, winner }
}

// ── 房間生命週期（racing/metalslug/tugofwar 同模式）─────────────────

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
		room.status = 'lobby'
		room.winner = null
		room.boss = freshBoss()
		room.round = freshBossRound()
		room.pending = null
		room.lastRecord = null
	}
}

export function startBossMatch(
	room: BossRoomState,
	starter: { uid: string; name: string },
): boolean {
	if (room.status === 'playing') return false
	if (!room.players[starter.uid]) joinBossRoom(room, starter)
	if (room.seatOrder.length < BOSS_MIN_PLAYERS || room.seatOrder.length > BOSS_MAX_PLAYERS)
		return false
	room.status = 'playing'
	room.winner = null
	room.boss = freshBoss()
	room.round = freshBossRound()
	room.pending = null
	room.lastRecord = null
	// 開場演出：Boss 降臨，全員眩暈 1 拍
	for (const uid of room.seatOrder) room.players[uid].stunBeats = 1
	if (!room.hostUid) room.hostUid = starter.uid
	return true
}

function flushPending(
	room: BossRoomState,
	missingQuality: BossQuality = 'skip',
): 'village' | 'boss' | null {
	const pending = room.pending
	if (!pending || room.seatOrder.length === 0) return null
	const input: BossBeatInput = { quality: {}, card: {} }
	for (const uid of room.seatOrder) {
		const sub = pending.inputs[uid]
		input.quality[uid] = sub?.quality ?? missingQuality
		if (sub?.card) input.card[uid] = sub.card
	}
	const res = resolveBossBeat(room.round, room.players, room.boss, input)
	room.players = res.players
	room.boss = res.boss
	room.round = res.round
	room.lastRecord = res.record
	room.pending = null
	if (res.winner) {
		room.status = 'finished'
		room.winner = res.winner
	}
	return res.winner
}

export interface BossSubmitResult {
	resolved: boolean
	winner: 'village' | 'boss' | null
}

/**
 * 玩家提交本拍量化輸入（quality＋選牌）。
 * quality 由客戶端依自身節拍時鐘判定後上送（同 tugofwar 的遙測信任模型）；
 * 全隊都提交後解析該拍，任一缺失在 bossTick 過期時視作 skip。
 */
export function submitBossBeat(
	room: BossRoomState,
	uid: string,
	input: { quality?: string; card?: string },
	now = Date.now(),
): BossSubmitResult {
	if (room.status !== 'playing' || !room.players[uid]) {
		return { resolved: false, winner: room.winner }
	}
	const nextBeat = room.round.fightBeat
	if (!room.pending || room.pending.fightBeat !== nextBeat) {
		room.pending = { fightBeat: nextBeat, startedAt: now, inputs: {} }
	}
	const quality: BossQuality = isBossQuality(input.quality) ? input.quality : 'skip'
	const card = isBossCard(input.card) ? input.card : null
	const prev = room.pending.inputs[uid] ?? null
	room.pending.inputs[uid] = { quality, card: card ?? prev?.card ?? null }

	const allIn = room.seatOrder.every((u) => room.pending?.inputs[u])
	const winner = allIn ? flushPending(room) : null
	return { resolved: allIn, winner }
}

/** 拍時窗過期：缺勤輸入視作 skip 強制解析（回傳本 tick 是否解析了拍） */
export function bossTick(room: BossRoomState, now = Date.now()): boolean {
	if (room.status !== 'playing' || !room.pending) return false
	if (now - room.pending.startedAt < room.round.beatWindowMs) return false
	flushPending(room, 'skip')
	return true
}

export function resetBossToLobby(room: BossRoomState): void {
	room.status = 'lobby'
	room.winner = null
	room.boss = freshBoss()
	room.round = freshBossRound()
	room.pending = null
	room.lastRecord = null
	for (const uid of room.seatOrder) room.players[uid] = freshBossPlayer(uid, room.players[uid].name)
}

export function formatBossShare(room: BossRoomState): string {
	const names = room.seatOrder.map((u) => room.players[u]?.name ?? u)
	const lines = [`⚔️ **Boss 對決戰報**（${BOSS_HP} HP・${BOSS_BPM} BPM）`]
	if (room.status === 'lobby' || room.seatOrder.length === 0) {
		lines.push(`尚無討伐隊（需 ${BOSS_MIN_PLAYERS}~${BOSS_MAX_PLAYERS} 人），一起來拉繩打 Boss！`)
		return lines.join('\n')
	}
	lines.push(`👥 討伐隊：${names.join('、')}`)
	if (room.winner === 'village') {
		lines.push(`🏆 **討伐成功！** Boss 血量歸零・用了 ${room.round.fightBeat} 拍`)
	} else if (room.winner === 'boss') {
		lines.push(`💀 **討伐失敗…** Boss 把繩拉到了它那邊`)
	} else {
		lines.push(
			`⚔️ 討伐中・Boss ${room.boss.hp}/${room.boss.maxHp}・旗 ${room.round.flag >= 0 ? '+' : ''}${room.round.flag.toFixed(1)}`,
		)
	}
	return lines.join('\n')
}
