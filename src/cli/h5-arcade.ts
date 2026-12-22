// LuckyTalk H5 互動拼盤 v2（DEMO 與公司內部專用，桌面＋iOS／Android 雙端通用）
// 功能：
//   1. 井字棋（入座／離座／換邊／清場／認輸／累計戰績／自動回群）
//   2. 黑白棋 8x8（合法步提示／翻子／無步自動 Pass 橫幅／認輸／換邊／自動回群）
//   3. 猜拳（可選 1／3／5 戰制／暗牌出拳／同步開牌／每回合歷史紀錄／自動回群）
//   4. 俄羅斯方塊（Next 預覽／Ghost 虛線／Hold 暫存／暫停／等級加速／隊友迷你棋盤／合作清行＋對戰送垃圾行）
//   5. 群組投票（自訂題目／單選多選切換／增刪選項／結束鎖定／開新投票／一鍵公佈）
//   6. 幸運輪盤（Canvas 同步轉盤／常用範本／不重複抽取／抽獎歷史紀錄／一鍵公佈）
//   7. 通用：5 分鐘 initData 過期自動呼叫 LuckyTalkWebApp.getInitData() 續票重試、Web Audio 音效開關

import { randomUUID } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import type { IncomingMessage, Server as HttpServer, ServerResponse } from 'node:http'
import { extname, join, resolve } from 'node:path'
import { type WebSocket, WebSocketServer } from 'ws'
import type { KvBackend } from '../cloud/kvBackend.js'
import { LeaderboardStore } from '../cloud/leaderboard.js'
import {
	configureMetalRoom,
	formatMetalDuration,
	formatMetalShare,
	METAL_STAGES,
	joinMetalRoom,
	leaveMetalRoom,
	newMetalRoom,
	requestMetalStart,
	resetMetalToLobby,
	setMetalChar,
	setMetalReady,
	syncMetalPlayer,
	tickMetalLaunch,
	type MetalRoomState,
	type SyncMetalInput,
} from '../cloud/metalslug.js'
import {
	advanceRaceClock,
	configureRaceRoom,
	formatRaceShare,
	formatRaceTime,
	joinRaceRoom,
	leaveRaceRoom,
	newRaceRoom,
	RACE_TRACKS,
	resetRaceToLobby,
	startRace,
	syncRacerTelemetry,
	type RaceRoomState,
} from '../cloud/racing.js'
import {
	formatTugShare,
	joinTugRoom,
	leaveTugRoom,
	newTugRoom,
	resetTugToLobby,
	startTugMatch,
	submitTugBeat,
	tugTick,
	type TugRoomState,
} from '../cloud/tugofwar.js'
import {
	bossTick,
	formatBossShare,
	joinBossRoom,
	leaveBossRoom,
	newBossRoom,
	resetBossToLobby,
	startBossMatch,
	submitBossBeat,
	type BossRoomState,
} from '../cloud/tugboss.js'
import {
	drawMultipleItems,
	formatOrderShare,
	formatTeamsShare,
	newOrderState,
	newTeamState,
	ORDER_TEMPLATES,
	parseMenuLines,
	POLL_TEMPLATES,
	shuffleIntoGroups,
	summarizeByPerson,
	summarizeForShop,
	type OrderState,
	type PrizeWinnerRecord,
	type TeamState,
} from '../cloud/welfare.js'
import { verifyInitData } from './h5-demo.js'
import { createStaticAsset, sendStaticAsset, type StaticAsset } from './httpAssets.js'
import { aquariumStore, type AquariumAction } from '../cloud/aquarium.js'
import { AQUARIUM_CLIENT_JS } from './h5-aquarium-client.js'
import { ISLAND_CLIENT_JS } from './h5-island-client.js'
import { METALSLUG_CLIENT_JS } from './h5-metalslug-client.js'
import { RACING_CLIENT_JS } from './h5-racing-client.js'
import { TETRIS_CLIENT_JS } from './h5-tetris-client.js'
import { TUG_CLIENT_JS } from './h5-tugofwar-client.js'
import { BOSS_CLIENT_JS } from './h5-boss-client.js'

interface Player {
	uid: string
	name: string
}

// ── 1. 井字棋 ──────────────────────────────────────────────
type TttMark = 'X' | 'O'
interface TttState {
	board: ('' | TttMark)[]
	players: { X: Player | null; O: Player | null }
	turn: TttMark
	winner: null | TttMark | 'draw'
	winLine: number[] | null
	wins: { X: number; O: number; draw: number }
	round: number
	note: string
}
const TTT_LINES = [
	[0, 1, 2],
	[3, 4, 5],
	[6, 7, 8],
	[0, 3, 6],
	[1, 4, 7],
	[2, 5, 8],
	[0, 4, 8],
	[2, 4, 6],
]
function newTtt(round = 1): TttState {
	return {
		board: Array(9).fill(''),
		players: { X: null, O: null },
		turn: 'X',
		winner: null,
		winLine: null,
		wins: { X: 0, O: 0, draw: 0 },
		round,
		note: '',
	}
}
function checkTtt(b: ('' | TttMark)[]): {
	winner: null | TttMark | 'draw'
	winLine: number[] | null
} {
	for (const l of TTT_LINES) {
		if (b[l[0]] && b[l[0]] === b[l[1]] && b[l[0]] === b[l[2]])
			return { winner: b[l[0]] as TttMark, winLine: l }
	}
	return b.every(Boolean) ? { winner: 'draw', winLine: null } : { winner: null, winLine: null }
}

// ── 2. 黑白棋 8x8 ──────────────────────────────────────────
type OthColor = 'B' | 'W'
interface OthState {
	board: ('' | OthColor)[]
	players: { B: Player | null; W: Player | null }
	turn: OthColor
	winner: null | OthColor | 'draw'
	scores: { B: number; W: number }
	validMoves: number[]
	lastMove: number | null
	round: number
	passBanner: string
}
const DIRS = [
	[-1, -1],
	[-1, 0],
	[-1, 1],
	[0, -1],
	[0, 1],
	[1, -1],
	[1, 0],
	[1, 1],
]
function othFlips(board: ('' | OthColor)[], idx: number, color: OthColor): number[] {
	if (board[idx]) return []
	const opp: OthColor = color === 'B' ? 'W' : 'B'
	const r0 = Math.floor(idx / 8)
	const c0 = idx % 8
	const all: number[] = []
	for (const [dr, dc] of DIRS) {
		let r = r0 + dr
		let c = c0 + dc
		const line: number[] = []
		while (r >= 0 && r < 8 && c >= 0 && c < 8) {
			const v = board[r * 8 + c]
			if (v === opp) line.push(r * 8 + c)
			else if (v === color) {
				if (line.length) all.push(...line)
				break
			} else break
			r += dr
			c += dc
		}
	}
	return all
}
function othValidMoves(board: ('' | OthColor)[], color: OthColor): number[] {
	const out: number[] = []
	for (let i = 0; i < 64; i++) if (othFlips(board, i, color).length) out.push(i)
	return out
}
function othScores(board: ('' | OthColor)[]) {
	let B = 0
	let W = 0
	for (const c of board) {
		if (c === 'B') B++
		else if (c === 'W') W++
	}
	return { B, W }
}
function newOth(round = 1): OthState {
	const board = Array<'' | OthColor>(64).fill('')
	board[27] = 'W'
	board[28] = 'B'
	board[35] = 'B'
	board[36] = 'W'
	return {
		board,
		players: { B: null, W: null },
		turn: 'B',
		winner: null,
		scores: { B: 2, W: 2 },
		validMoves: othValidMoves(board, 'B'),
		lastMove: null,
		round,
		passBanner: '',
	}
}

// ── 3. 猜拳（1 / 3 / 5 戰制 + 歷史紀錄）────────────────────
type RpsPick = 'rock' | 'paper' | 'scissors'
interface RpsHistoryItem {
	round: number
	A: RpsPick
	B: RpsPick
	winner: 'A' | 'B' | 'draw'
}
interface RpsState {
	players: { A: Player | null; B: Player | null }
	picks: { A: RpsPick | null; B: RpsPick | null }
	revealed: { A: RpsPick; B: RpsPick; roundWinner: 'A' | 'B' | 'draw' } | null
	scores: { A: number; B: number }
	bestOf: 1 | 3 | 5
	round: number
	matchWinner: 'A' | 'B' | null
	history: RpsHistoryItem[]
}
function newRps(bestOf: 1 | 3 | 5 = 3): RpsState {
	return {
		players: { A: null, B: null },
		picks: { A: null, B: null },
		revealed: null,
		scores: { A: 0, B: 0 },
		bestOf,
		round: 1,
		matchWinner: null,
		history: [],
	}
}
function judgeRps(a: RpsPick, b: RpsPick): 'A' | 'B' | 'draw' {
	if (a === b) return 'draw'
	if (
		(a === 'rock' && b === 'scissors') ||
		(a === 'scissors' && b === 'paper') ||
		(a === 'paper' && b === 'rock')
	)
		return 'A'
	return 'B'
}

// ── 4. 俄羅斯方塊（合作 / 對戰 + 隊友迷你棋盤 + 垃圾行攻擊）──
interface TetrisEntry {
	uid: string
	name: string
	score: number
	lines: number
	mini: string // 200 字元 '0'|'1'..'7' 壓縮棋盤快照
	alive: boolean
	updatedAt: number
}
interface GarbageEvent {
	seq: number
	fromUid: string
	fromName: string
	lines: number
	at: number
}
interface TetrisState {
	mode: 'coop' | 'versus'
	coopGoal: number
	totalLines: number
	cleared: boolean
	board: Record<string, TetrisEntry>
	garbageSeq: number
	lastGarbage: GarbageEvent | null
}
function newTetris(): TetrisState {
	return {
		mode: 'coop',
		coopGoal: 10,
		totalLines: 0,
		cleared: false,
		board: {},
		garbageSeq: 0,
		lastGarbage: null,
	}
}

// ── 5. 群組投票（含匿名／報名上限／已投進度）────────────────
interface PollState {
	title: string
	options: Array<{ id: string; label: string; voters: Player[] }>
	multi: boolean
	closed: boolean
	anonymous: boolean
	capacity: number | null
	memberCount: number | null
}
function newPoll(): PollState {
	return {
		title: '今天下午茶要點什麼？',
		multi: false,
		closed: false,
		anonymous: false,
		capacity: null,
		memberCount: null,
		options: [
			{ id: 'o1', label: '🧋 珍珠奶茶', voters: [] },
			{ id: 'o2', label: '☕ 美式咖啡', voters: [] },
			{ id: 'o3', label: '🍰 提拉米蘇', voters: [] },
			{ id: 'o4', label: '🍗 鹹酥雞', voters: [] },
		],
	}
}

// ── 6. 幸運輪盤／尾牙抽獎機（自助獎池／獎項／連抽 N 名）──────
interface WheelHistory {
	spinId: number
	result: string
	by: string
	at: number
}
interface WheelState {
	items: string[]
	backupItems: string[]
	noRepeat: boolean
	spinId: number
	targetIndex: number
	result: string | null
	spunBy: string | null
	spunAt: number
	history: WheelHistory[]
	prizeName: string
	drawCount: number
	pool: Player[]
	winners: PrizeWinnerRecord[]
}
function newWheel(): WheelState {
	const items = ['拉麵 🍜', '壽司 🍣', '火鍋 🍲', '披薩 🍕', '漢堡 🍔', '便當 🍱']
	return {
		items: [...items],
		backupItems: [...items],
		noRepeat: true,
		spinId: 0,
		targetIndex: 0,
		result: null,
		spunBy: null,
		spunAt: 0,
		history: [],
		prizeName: '幸運獎',
		drawCount: 1,
		pool: [],
		winners: [],
	}
}

// ── Hub 總狀態 ─────────────────────────────────────────────
interface ArcadeHub {
	id: string
	rooms: Set<number>
	linkedHubs: Set<ArcadeHub>
	subscribers: Map<ServerResponse, string>
	lastSeen: Map<string, number>
	ttt: TttState
	oth: OthState
	rps: RpsState
	tetris: TetrisState
	poll: PollState
	wheel: WheelState
	order: OrderState
	team: TeamState
	race: RaceRoomState
	metal: MetalRoomState
	tug: TugRoomState
	tugBoss: BossRoomState
	wsClients: Set<{ ws: WebSocket; uid: string }>
	disconnectTimers: Map<string, ReturnType<typeof setTimeout>>
	lastMetalWsPushAt: number
	lastRaceWsPushAt: number
	lastTugWsPushAt: number
	lastTugBossWsPushAt: number
}

const hubs = new Map<string, ArcadeHub>()
const leaderboard = new LeaderboardStore()
const ARCADE_COL = 'arcade_hubs'
const MAX_ARCADE_SSE = 60
const SSE_MAX_AGE_MS = 15 * 60 * 1000
const STALE_PLAYER_MS = 60_000
const processStartedAt = Date.now()
let disconnectGraceMs = 15_000
let arcadeBackend: KvBackend | null = null
const pendingArcadeWrites = new Set<Promise<void>>()
let activeArcadeSse = 0

export function setArcadeDisconnectGraceMsForTest(ms: number): void {
	disconnectGraceMs = Math.max(0, ms)
}

export async function flushArcadePersistence(): Promise<void> {
	while (pendingArcadeWrites.size > 0) {
		await Promise.allSettled([...pendingArcadeWrites])
	}
	await Promise.all([leaderboard.flush(), aquariumStore.flush()])
}

export function closeAllArcadeWs(): void {
	for (const h of hubs.values()) {
		for (const client of h.wsClients) {
			try {
				client.ws.close(1001, 'server_shutdown')
			} catch {
				// ignore
			}
		}
		h.wsClients.clear()
	}
}

export function closeAllArcadeSse(): void {
	closeAllArcadeWs()
	for (const h of hubs.values()) {
		for (const t of h.disconnectTimers.values()) clearTimeout(t)
		h.disconnectTimers.clear()
		for (const s of h.subscribers.keys()) {
			try {
				s.end()
			} catch {
				// ignore
			}
		}
		h.subscribers.clear()
	}
	activeArcadeSse = 0
}

export async function initArcadePersistence(backend: KvBackend): Promise<number> {
	arcadeBackend = backend
	const [docs] = await Promise.all([
		backend.list<Record<string, unknown>>(ARCADE_COL),
		leaderboard.init(backend),
		aquariumStore.init(backend),
	])
	for (const { data } of docs) {
		if (typeof data.id !== 'string') continue
		hubs.set(data.id, {
			id: data.id,
			rooms: new Set(Array.isArray(data.rooms) ? data.rooms.map(Number) : []),
			linkedHubs: new Set(),
			subscribers: new Map(),
			lastSeen: new Map(),
			ttt: (data.ttt as TttState) ?? newTtt(),
			oth: (data.oth as OthState) ?? newOth(),
			rps: (data.rps as RpsState) ?? newRps(),
			tetris: (data.tetris as TetrisState) ?? newTetris(),
			poll: { ...newPoll(), ...((data.poll as Partial<PollState>) ?? {}) },
			wheel: { ...newWheel(), ...((data.wheel as Partial<WheelState>) ?? {}) },
			order: (data.order as OrderState) ?? newOrderState(),
			team: (data.team as TeamState) ?? newTeamState(),
			race: newRaceRoom(),
			metal: newMetalRoom(),
			tug: newTugRoom(),
			tugBoss: newBossRoom(),
			wsClients: new Set(),
			disconnectTimers: new Map(),
			lastMetalWsPushAt: 0,
			lastRaceWsPushAt: 0,
			lastTugWsPushAt: 0,
			lastTugBossWsPushAt: 0,
		})
	}
	return docs.length
}

function persistHub(h: ArcadeHub) {
	if (!arcadeBackend) return
	const payload = {
		id: h.id,
		rooms: [...h.rooms],
		ttt: h.ttt,
		oth: h.oth,
		rps: h.rps,
		tetris: h.tetris,
		poll: h.poll,
		wheel: h.wheel,
		order: h.order,
		team: h.team,
		updatedAt: Date.now(),
	}
	const p = arcadeBackend
		.set(ARCADE_COL, h.id, payload)
		.catch((err) => {
			console.error(`[h5-arcade] persist failed hub=${h.id}:`, err)
		})
		.finally(() => {
			pendingArcadeWrites.delete(p)
		})
	pendingArcadeWrites.add(p)
}

function getHub(id: string): ArcadeHub {
	let h = hubs.get(id)
	if (!h) {
		h = {
			id,
			rooms: new Set(),
			linkedHubs: new Set(),
			subscribers: new Map(),
			lastSeen: new Map(),
			ttt: newTtt(),
			oth: newOth(),
			rps: newRps(),
			tetris: newTetris(),
			poll: newPoll(),
			wheel: newWheel(),
			order: newOrderState(),
			team: newTeamState(),
			race: newRaceRoom(),
			metal: newMetalRoom(),
			tug: newTugRoom(),
			tugBoss: newBossRoom(),
			wsClients: new Set(),
			disconnectTimers: new Map(),
			lastMetalWsPushAt: 0,
			lastRaceWsPushAt: 0,
			lastTugWsPushAt: 0,
			lastTugBossWsPushAt: 0,
		}
		hubs.set(id, h)
	}
	return h
}

function getGameHub(h: ArcadeHub): ArcadeHub {
	const m = /^(\d+):/.exec(h.id)
	if (!m) return h
	const gh = getHub(`room:${m[1]}`)
	gh.linkedHubs.add(h)
	for (const r of h.rooms) gh.rooms.add(r)
	return gh
}

/** 鋼鐵突擊通關時寫入跨局排行榜（同一局只記一次，WS／HTTP 共用） */
function recordMetalIfFinished(gh: ArcadeHub): boolean {
	if (gh.metal.recordedRound === gh.metal.round) return false
	gh.metal.recordedRound = gh.metal.round
	if (gh.metal.status !== 'victory') return false
	const st = METAL_STAGES[gh.metal.stageId] ?? METAL_STAGES.jungle
	const players = Object.values(gh.metal.players)
		.map((p) => ({
			player: { uid: p.uid, name: p.name },
			score: p.score,
			kills: p.kills,
			pows: p.pows,
		}))
		.sort((a, b) => b.score - a.score)
	const top = players[0]
	const elapsed = formatMetalDuration((gh.metal.finishedAt || Date.now()) - gh.metal.startedAt)
	leaderboard.recordMetal(gh.rooms, {
		stageId: gh.metal.stageId,
		stageName: st.name,
		durationMs: Math.max(0, (gh.metal.finishedAt || Date.now()) - gh.metal.startedAt),
		multiPlayer: players.length > 1,
		players,
		summary: `🪖 鋼鐵突擊（${st.name}）：🏆 小隊通關・耗時 ${elapsed}${
			top ? `・最高分 ${top.score}（${top.player.name}）` : ''
		}`,
	})
	return true
}

function collectOnlineUids(hub: ArcadeHub, now: number, out: Set<string>): void {
	for (const [s, uid] of hub.subscribers.entries()) {
		if (s.writableEnded || s.destroyed) {
			hub.subscribers.delete(s)
			activeArcadeSse = Math.max(0, activeArcadeSse - 1)
		} else {
			out.add(uid)
		}
	}
	for (const [uid, ts] of hub.lastSeen.entries()) {
		if (now - ts > 15_000) hub.lastSeen.delete(uid)
		else out.add(uid)
	}
}

function countOnline(hub: ArcadeHub, now: number): number {
	const uids = new Set<string>()
	collectOnlineUids(hub, now, uids)
	return uids.size
}

function hasActiveCardSse(hub: ArcadeHub, uid: string): boolean {
	for (const [s, subUid] of hub.subscribers.entries()) {
		if (subUid === uid && !s.writableEnded && !s.destroyed) return true
	}
	return false
}

function hasActiveGameConn(gh: ArcadeHub, uid: string): boolean {
	if (hasActiveCardSse(gh, uid)) return true
	for (const c of gh.wsClients) {
		if (c.uid === uid && c.ws.readyState === 1) return true
	}
	for (const linked of gh.linkedHubs) {
		if (hasActiveCardSse(linked, uid)) return true
	}
	return false
}

function cancelDisconnectTimer(gh: ArcadeHub, uid: string): void {
	const existing = gh.disconnectTimers.get(uid)
	if (existing) {
		clearTimeout(existing)
		gh.disconnectTimers.delete(uid)
	}
}

function removePlayerFromGames(gh: ArcadeHub, uid: string): boolean {
	let changed = false
	let needPersist = false
	if (gh.metal.players[uid]) {
		leaveMetalRoom(gh.metal, uid)
		changed = true
	}
	if (gh.race.players[uid]) {
		leaveRaceRoom(gh.race, uid)
		changed = true
	}
	if (gh.tug.players[uid]) {
		leaveTugRoom(gh.tug, uid)
		changed = true
	}
	if (gh.tugBoss.players[uid]) {
		leaveBossRoom(gh.tugBoss, uid)
		changed = true
	}
	if (gh.ttt.players.X?.uid === uid) {
		gh.ttt.players.X = null
		changed = true
		needPersist = true
	}
	if (gh.ttt.players.O?.uid === uid) {
		gh.ttt.players.O = null
		changed = true
		needPersist = true
	}
	if (gh.oth.players.B?.uid === uid) {
		gh.oth.players.B = null
		changed = true
		needPersist = true
	}
	if (gh.oth.players.W?.uid === uid) {
		gh.oth.players.W = null
		changed = true
		needPersist = true
	}
	if (gh.rps.players.A?.uid === uid) {
		gh.rps.players.A = null
		gh.rps.picks.A = null
		changed = true
		needPersist = true
	}
	if (gh.rps.players.B?.uid === uid) {
		gh.rps.players.B = null
		gh.rps.picks.B = null
		changed = true
		needPersist = true
	}
	const tetEntry = gh.tetris.board[uid]
	if (tetEntry?.alive) {
		tetEntry.alive = false
		changed = true
		needPersist = true
	}
	if (changed) broadcastGameHub(gh, needPersist)
	return changed
}

function scheduleDisconnectCleanup(h: ArcadeHub, gh: ArcadeHub, uid: string): void {
	if (!hasActiveCardSse(h, uid)) {
		h.lastSeen.delete(uid)
	}
	if (hasActiveGameConn(gh, uid)) return
	gh.lastSeen.delete(uid)
	cancelDisconnectTimer(gh, uid)
	const timer = setTimeout(() => {
		gh.disconnectTimers.delete(uid)
		if (hasActiveGameConn(gh, uid)) return
		const last = gh.lastSeen.get(uid)
		if (last && Date.now() - last < disconnectGraceMs) return
		removePlayerFromGames(gh, uid)
	}, disconnectGraceMs)
	gh.disconnectTimers.set(uid, timer)
}

function pruneStaleGamePlayers(gh: ArcadeHub, now: number): void {
	const candidates = new Map<string, number>()
	const record = (uid: string | undefined, updatedAt = 0) => {
		if (!uid) return
		const seen = gh.lastSeen.get(uid) ?? 0
		const ts = Math.max(seen, updatedAt) || processStartedAt
		const prev = candidates.get(uid) ?? 0
		if (ts > prev) candidates.set(uid, ts)
	}
	for (const p of Object.values(gh.metal.players)) record(p.uid, p.updatedAt)
	for (const r of Object.values(gh.race.players)) record(r.uid, r.updatedAt)
	for (const b of Object.values(gh.tugBoss.players)) record(b.uid)
	record(gh.ttt.players.X?.uid)
	record(gh.ttt.players.O?.uid)
	record(gh.oth.players.B?.uid)
	record(gh.oth.players.W?.uid)
	record(gh.rps.players.A?.uid)
	record(gh.rps.players.B?.uid)
	for (const t of Object.values(gh.tetris.board)) {
		if (t.alive) record(t.uid, t.updatedAt)
	}
	for (const [uid, lastAt] of candidates) {
		if (!hasActiveGameConn(gh, uid) && now - lastAt > STALE_PLAYER_MS) {
			removePlayerFromGames(gh, uid)
		}
	}
}

function publicHub(h: ArcadeHub) {
	const gh = getGameHub(h)
	const uniqueVoters = new Set<string>()
	for (const o of h.poll.options) for (const v of o.voters) uniqueVoters.add(v.uid)
	const now = Date.now()
	pruneStaleGamePlayers(gh, now)
	const online = countOnline(h, now)
	let gameOnline = online
	if (gh !== h) {
		const gameUids = new Set<string>()
		collectOnlineUids(gh, now, gameUids)
		for (const c of gh.wsClients) gameUids.add(c.uid)
		for (const linked of gh.linkedHubs) collectOnlineUids(linked, now, gameUids)
		gameOnline = gameUids.size
	}
	advanceRaceClock(gh.race, now)
	if (tugTick(gh.tug, now)) {
		// 拍時窗過期：缺勤視作 skip 強制解析，立即推一次（pushWs 不回流 publicHub）
		pushWs(gh, { type: 'tug', serverNow: now, tug: gh.tug })
	}
	if (bossTick(gh.tugBoss, now)) {
		pushWs(gh, { type: 'tugboss', serverNow: now, tugBoss: gh.tugBoss })
	}
	return {
		id: h.id,
		serverNow: now,
		online,
		gameOnline,
		gameShared: gh !== h,
		ttt: gh.ttt,
		oth: gh.oth,
		rps: {
			players: gh.rps.players,
			ready: { A: Boolean(gh.rps.picks.A), B: Boolean(gh.rps.picks.B) },
			revealed: gh.rps.revealed,
			scores: gh.rps.scores,
			bestOf: gh.rps.bestOf,
			round: gh.rps.round,
			matchWinner: gh.rps.matchWinner,
			history: gh.rps.history.slice(-8),
		},
		tetris: {
			mode: gh.tetris.mode,
			coopGoal: gh.tetris.coopGoal,
			totalLines: gh.tetris.totalLines,
			cleared: gh.tetris.cleared,
			garbageSeq: gh.tetris.garbageSeq,
			lastGarbage: gh.tetris.lastGarbage,
			ranking: Object.values(gh.tetris.board).sort((a, b) => b.score - a.score),
		},
		poll: {
			...h.poll,
			voterCount: uniqueVoters.size,
			options: h.poll.options.map((o) => ({
				id: o.id,
				label: o.label,
				count: o.voters.length,
				voters: h.poll.anonymous ? o.voters.map((v) => ({ uid: v.uid, name: '匿名' })) : o.voters,
			})),
		},
		wheel: {
			...h.wheel,
			history: h.wheel.history.slice(-10),
			winners: h.wheel.winners.slice(-15),
		},
		order: {
			...h.order,
			shopSummary: summarizeForShop(h.order.entries),
			personSummary: summarizeByPerson(h.order.entries),
		},
		team: h.team,
		race: gh.race,
		metal: gh.metal,
		tug: gh.tug,
		tugBoss: gh.tugBoss,
	}
}

function pushWs(h: ArcadeHub, payload: unknown): void {
	if (h.wsClients.size === 0) return
	const msg = JSON.stringify(payload)
	for (const c of h.wsClients) {
		try {
			if (c.ws.readyState === 1) {
				c.ws.send(msg)
			} else if (c.ws.readyState > 1) {
				h.wsClients.delete(c)
			}
		} catch {
			h.wsClients.delete(c)
		}
	}
}

export function attachArcadeWebSocket(server: HttpServer, token: string): void {
	const wss = new WebSocketServer({ noServer: true, maxPayload: 128 * 1024 })
	server.on('upgrade', (req, socket, head) => {
		const host = req.headers.host || 'localhost'
		let u: URL
		try {
			u = new URL(req.url ?? '/', `http://${host}`)
		} catch {
			socket.destroy()
			return
		}
		if (u.pathname !== '/ws/arcade') return

		const initData = u.searchParams.get('initData') ?? ''
		const hubParam = (u.searchParams.get('hub') ?? '').trim()
		const v = verifyInitData(initData, token)
		if (!v.hashOk || !v.fresh) {
			socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n')
			socket.destroy()
			return
		}
		const player = extractPlayer(v.fields)
		const hubId = hubParam || `${v.fields.roomId || 'r'}:${v.fields.messageId || 'm'}`
		const h = getHub(hubId)
		const gh = getGameHub(h)

		wss.handleUpgrade(req, socket, head, (ws) => {
			const client = { ws, uid: player.uid }
			gh.wsClients.add(client)
			cancelDisconnectTimer(gh, player.uid)
			h.lastSeen.set(player.uid, Date.now())
			gh.lastSeen.set(player.uid, Date.now())
			try {
				ws.send(
					JSON.stringify({
						type: 'hello',
						serverNow: Date.now(),
						metal: gh.metal,
						race: gh.race,
						tug: gh.tug,
						tugBoss: gh.tugBoss,
					}),
				)
			} catch {
				gh.wsClients.delete(client)
				return
			}

			ws.on('message', (raw) => {
				let msg: { type?: string; data?: Record<string, any> }
				try {
					msg = JSON.parse(raw.toString('utf8')) as { type?: string; data?: Record<string, any> }
				} catch {
					return
				}
				const now = Date.now()
				cancelDisconnectTimer(gh, player.uid)
				h.lastSeen.set(player.uid, now)
				gh.lastSeen.set(player.uid, now)
				if (msg.type === 'ping') {
					try {
						ws.send(JSON.stringify({ type: 'pong', serverNow: now }))
					} catch {
						// ignore
					}
					return
				}
				const body = msg.data && typeof msg.data === 'object' ? msg.data : {}
				if (msg.type === 'metal/sync') {
					const tankBody =
						body.tank && typeof body.tank === 'object'
							? (body.tank as Record<string, unknown>)
							: undefined
					const { justFinished } = syncMetalPlayer(
						gh.metal,
						player,
						{
							x: Number(body.x) || 0,
							y: Number(body.y) || 0,
							vx: Number(body.vx) || 0,
							vy: Number(body.vy) || 0,
							facing: Number(body.facing) || 1,
							aimY: Number(body.aimY) || 0,
							crouch: Boolean(body.crouch),
							onGround: body.onGround !== undefined ? Boolean(body.onGround) : undefined,
							shooting: Boolean(body.shooting),
							knife: Boolean(body.knife),
							inTank: Boolean(body.inTank),
							alive: body.alive !== false,
							invuln: Boolean(body.invuln),
							lives: Number(body.lives) || 0,
							weapon: typeof body.weapon === 'string' ? body.weapon : 'P',
							ammo: Number(body.ammo) || 0,
							grenades: Number(body.grenades) || 0,
							armor: body.armor !== undefined ? Number(body.armor) : undefined,
							coins: body.coins !== undefined ? Number(body.coins) : undefined,
							score: Number(body.score) || 0,
							kills: Number(body.kills) || 0,
							pows: Number(body.pows) || 0,
							cameraX: body.cameraX !== undefined ? Number(body.cameraX) : undefined,
							bossDamage: body.bossDamage !== undefined ? Number(body.bossDamage) : undefined,
							bossActive: Boolean(body.bossActive),
							killedIds: Array.isArray(body.killedIds) ? (body.killedIds as string[]) : undefined,
							rescuedPowIds: Array.isArray(body.rescuedPowIds)
								? (body.rescuedPowIds as string[])
								: undefined,
							brokenCrateIds: Array.isArray(body.brokenCrateIds)
								? (body.brokenCrateIds as string[])
								: undefined,
							explodedBarrelIds: Array.isArray(body.explodedBarrelIds)
								? (body.explodedBarrelIds as string[])
								: undefined,
							destroyedTowerIds: Array.isArray(body.destroyedTowerIds)
								? (body.destroyedTowerIds as string[])
								: undefined,
							detonatedMineIds: Array.isArray(body.detonatedMineIds)
								? (body.detonatedMineIds as string[])
								: undefined,
							oilWellDamage:
								body.oilWellDamage && typeof body.oilWellDamage === 'object'
									? (body.oilWellDamage as Record<string, number>)
									: undefined,
							foundSecretIds: Array.isArray(body.foundSecretIds)
								? (body.foundSecretIds as string[])
								: undefined,
							bossAttack:
								body.bossAttack && typeof body.bossAttack === 'object'
									? (body.bossAttack as SyncMetalInput['bossAttack'])
									: undefined,
							ambushWaves:
								body.ambushWaves && typeof body.ambushWaves === 'object'
									? (body.ambushWaves as Record<string, number>)
									: undefined,
							clearedAmbushIds: Array.isArray(body.clearedAmbushIds)
								? (body.clearedAmbushIds as string[])
								: undefined,
							shots: Array.isArray(body.shots)
								? (body.shots as SyncMetalInput['shots'])
								: undefined,
							liveEnemies: Array.isArray(body.liveEnemies)
								? (body.liveEnemies as SyncMetalInput['liveEnemies'])
								: undefined,
							tank: tankBody
								? {
										x: Number(tankBody.x) || 0,
										y: Number(tankBody.y) || 0,
										hp: Number(tankBody.hp) || 0,
										facing: Number(tankBody.facing) || 1,
										destroyed: Boolean(tankBody.destroyed),
										action:
											tankBody.action === 'board' || tankBody.action === 'exit'
												? tankBody.action
												: 'none',
									}
								: undefined,
						},
						now,
					)
					if (justFinished) {
						recordMetalIfFinished(gh)
						broadcastGameHub(gh, false)
					}
					const hasUrgent =
						justFinished ||
						(Array.isArray(body.shots) && body.shots.length > 0) ||
						(Array.isArray(body.killedIds) && body.killedIds.length > 0) ||
						(Array.isArray(body.explodedBarrelIds) && body.explodedBarrelIds.length > 0) ||
						(Array.isArray(body.destroyedTowerIds) && body.destroyedTowerIds.length > 0) ||
						(Array.isArray(body.detonatedMineIds) && body.detonatedMineIds.length > 0)
					if (hasUrgent || now - gh.lastMetalWsPushAt >= 33) {
						gh.lastMetalWsPushAt = now
						pushWs(gh, { type: 'metal', serverNow: now, metal: gh.metal })
					}
					return
				}
				if (msg.type === 'race/sync') {
					const { justFinishedRace } = syncRacerTelemetry(
						gh.race,
						player,
						{
							totalZ: Number(body.totalZ) || 0,
							x: Number(body.x) || 0,
							speed: Number(body.speed) || 0,
							steer: Number(body.steer) || 0,
							nitro: Boolean(body.nitro),
							lap: Number(body.lap) || 1,
							finished: Boolean(body.finished),
							finishMs: body.finishMs ? Number(body.finishMs) : null,
						},
						now,
					)
					if (justFinishedRace && gh.race.recordedRound !== gh.race.round) {
						gh.race.recordedRound = gh.race.round
						const track = RACE_TRACKS[gh.race.trackId] ?? RACE_TRACKS.sunset
						const top = gh.race.finalStandings[0]
						leaderboard.recordRace(gh.rooms, {
							trackId: gh.race.trackId,
							trackName: track.name,
							results: gh.race.finalStandings.map((s) => ({
								player: { uid: s.uid, name: s.name },
								rank: s.rank,
								finishMs: s.finishMs,
							})),
							summary: top
								? `🏎️ 房車賽車（${track.name}）：🥇 ${top.name} ${formatRaceTime(top.finishMs)}`
								: `🏎️ 房車賽車（${track.name}）完賽`,
						})
						broadcastGameHub(gh, false)
					}
					if (justFinishedRace || now - gh.lastRaceWsPushAt >= 40) {
						gh.lastRaceWsPushAt = now
						pushWs(gh, { type: 'race', serverNow: now, race: gh.race })
					}
					return
				}
				if (msg.type === 'tug/beat') {
					const r = submitTugBeat(
						gh.tug,
						player.uid,
						{
							card: typeof body.card === 'string' ? body.card : undefined,
							focus: typeof body.focus === 'number' ? body.focus : Number(body.focus) || 0,
						},
						now,
					)
					const ticked = tugTick(gh.tug, now)
					if (r.accepted || r.resolved || ticked || now - gh.lastTugWsPushAt >= 33) {
						gh.lastTugWsPushAt = now
						pushWs(gh, { type: 'tug', serverNow: now, tug: gh.tug })
					}
					return
				}
				if (msg.type === 'tugboss/beat') {
					const r = submitBossBeat(
						gh.tugBoss,
						player.uid,
						{
							card: typeof body.card === 'string' ? body.card : undefined,
							focus: typeof body.focus === 'number' ? body.focus : Number(body.focus) || 0,
						},
						now,
					)
					const ticked = bossTick(gh.tugBoss, now)
					if (r.accepted || r.resolved || ticked || now - gh.lastTugBossWsPushAt >= 33) {
						gh.lastTugBossWsPushAt = now
						pushWs(gh, { type: 'tugboss', serverNow: now, tugBoss: gh.tugBoss })
					}
					return
				}
				if (msg.type === 'island/sync') {
					const payload = JSON.stringify({
						type: 'island',
						uid: player.uid,
						name: player.name,
						x: Math.max(-18, Math.min(18, Number(body.x) || 0)),
						z: Math.max(-18, Math.min(20, Number(body.z) || 0)),
						rot: Number(body.rot) || 0,
						bubble: typeof body.bubble === 'string' ? body.bubble.slice(0, 48) : '',
						ts: now,
					})
					for (const c of gh.wsClients) {
						if (c === client || c.ws.readyState !== 1) continue
						try {
							c.ws.send(payload)
						} catch {
							// ignore
						}
					}
				}
				if (msg.type === 'aquarium/sync') {
					const payload = JSON.stringify({
						type: 'aquarium',
						uid: player.uid,
						name: player.name,
						x: Math.max(-13, Math.min(13, Number(body.x) || 0)),
						z: Math.max(-13, Math.min(13, Number(body.z) || 0)),
						rot: Number(body.rot) || 0,
						bubble: typeof body.bubble === 'string' ? body.bubble.slice(0, 48) : '',
						ts: now,
					})
					for (const c of gh.wsClients) {
						if (c === client || c.ws.readyState !== 1) continue
						try {
							c.ws.send(payload)
						} catch {
							// ignore
						}
					}
				}
			})

			const cleanup = () => {
				if (gh.wsClients.delete(client)) {
					scheduleDisconnectCleanup(h, gh, player.uid)
				}
			}
			ws.on('close', cleanup)
			ws.on('error', cleanup)
		})
	})
}

function pushSse(target: ArcadeHub) {
	if (target.subscribers.size === 0) return
	const data = `data: ${JSON.stringify(publicHub(target))}\n\n`
	for (const s of target.subscribers.keys()) {
		try {
			if (s.writableEnded || s.destroyed) throw new Error('closed')
			s.write(data)
		} catch {
			if (target.subscribers.delete(s)) {
				activeArcadeSse = Math.max(0, activeArcadeSse - 1)
			}
		}
	}
}

function broadcastHub(h: ArcadeHub, persist = true) {
	if (persist) persistHub(h)
	if (getGameHub(h) === h) {
		pushWs(h, {
			type: 'state',
			serverNow: Date.now(),
			metal: h.metal,
			race: h.race,
			tug: h.tug,
			tugBoss: h.tugBoss,
		})
	}
	pushSse(h)
}

/** 倒數到期時由伺服器開局（tickMetalLaunch 冪等，重複排程也只開一次） */
function scheduleMetalLaunch(gh: ArcadeHub) {
	const at = gh.metal.launchAt || 0
	if (!at) return
	setTimeout(
		() => {
			if (tickMetalLaunch(gh.metal)) broadcastGameHub(gh)
		},
		Math.max(0, at - Date.now()) + 30,
	)
}

function broadcastGameHub(gh: ArcadeHub, persist = true) {
	if (persist) persistHub(gh)
	pushWs(gh, {
		type: 'state',
		serverNow: Date.now(),
		metal: gh.metal,
		race: gh.race,
		tug: gh.tug,
		tugBoss: gh.tugBoss,
	})
	pushSse(gh)
	for (const linked of gh.linkedHubs) {
		if (linked.subscribers.size > 0) pushSse(linked)
	}
}

function extractPlayer(fields: Record<string, string>): Player {
	let name = ''
	if (fields.user) {
		try {
			const u = JSON.parse(fields.user) as { nickName?: string; name?: string }
			name = (u.nickName || u.name || '').trim()
		} catch {
			// ignore
		}
	}
	const uid = fields.uid || 'guest'
	return { uid, name: name || uid.slice(0, 8) }
}

async function sendToRooms(
	h: ArcadeHub,
	content: string,
	ctx: { token: string; botApiBase: string },
) {
	if (!ctx.botApiBase) return { ok: false, error: 'NO_BOT_API_BASE' }
	const results: number[] = []
	for (const roomId of h.rooms) {
		try {
			const r = await fetch(`${ctx.botApiBase}/api/bot/v1/messages/send`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json', Authorization: `Bot ${ctx.token}` },
				body: JSON.stringify({
					clientMsgId: `arc-${randomUUID().slice(0, 12)}`,
					roomId,
					content,
				}),
			})
			results.push(r.status)
		} catch (e) {
			console.error('[h5-arcade] sendToRooms failed', roomId, e)
		}
	}
	return { ok: results.some((s) => s >= 200 && s < 300), rooms: [...h.rooms] }
}

function resolveWsOrigin(): string {
	const raw = (process.env.WS_ORIGIN ?? '').trim().replace(/\/+$/, '')
	if (!raw) return ''
	if (raw.startsWith('https://')) return 'wss://' + raw.slice('https://'.length)
	if (raw.startsWith('http://')) return 'ws://' + raw.slice('http://'.length)
	return raw
}

const ARCADE_HTML = `<!doctype html>
<html lang="zh-Hant"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">
<title>LuckyTalk 互動拼盤</title>
<style>
  :root{--bg:#f2f5f9;--card:#fff;--fg:#0f172a;--muted:#64748b;--bd:#d1d9e6;--pri:#2563eb;--x:#ef4444;--o:#2563eb;--win:#10b981;--warn:#f59e0b;--cell:#e8eef6;--felt:#15803d;--felt2:#166534}
  :root[data-theme="dark"]{--bg:#0e1217;--card:#171d26;--fg:#f1f5f9;--muted:#94a3b8;--bd:#283242;--pri:#3b82f6;--x:#f87171;--o:#60a5fa;--win:#34d399;--warn:#fbbf24;--cell:#212936;--felt:#14532d;--felt2:#166534}
  *{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
  body{margin:0;font:14px/1.45 "PingFang TC","PingFang SC","Noto Sans TC","Hiragino Sans",-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:var(--bg);color:var(--fg);padding:calc(10px + env(safe-area-inset-top)) 10px calc(32px + env(safe-area-inset-bottom))}
  .shell{max-width:520px;margin:0 auto}
  @media (min-width:760px){.shell{max-width:680px}}
  .hdr{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:6px;margin-bottom:8px}
  .hdr h1{font-size:16px;margin:0;white-space:nowrap}
  .hdr-r{display:flex;align-items:center;gap:6px}
  .pill{font-size:11px;padding:3px 8px;border-radius:999px;border:1px solid var(--bd);background:var(--card);color:var(--muted);white-space:nowrap}
  .icon-btn{padding:4px 8px;border-radius:8px;border:1px solid var(--bd);background:var(--card);color:var(--fg);font-size:12px;cursor:pointer}
  .nav{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:10px}
  .nav button{padding:8px 4px;border-radius:10px;border:1px solid var(--bd);background:var(--card);color:var(--fg);font-size:12px;font-weight:600;cursor:pointer}
  .nav button.active{background:var(--pri);color:#fff;border-color:var(--pri)}
  .card{background:var(--card);border:1px solid var(--bd);border-radius:14px;padding:12px;margin-bottom:10px}
  .panel{display:none}.panel.active{display:block}
  .status{text-align:center;font-weight:700;font-size:14px;margin:6px 0 8px;min-height:20px}
  .banner{text-align:center;font-size:12px;padding:5px 8px;border-radius:8px;background:rgba(245,158,11,.15);color:var(--warn);margin-bottom:8px;display:none}
  .banner.show{display:block}
  .row{display:flex;gap:6px;align-items:center;justify-content:center;flex-wrap:wrap;margin:6px 0}
  .btn{padding:7px 11px;border-radius:9px;border:1px solid var(--bd);background:var(--bg);color:var(--fg);font-size:12px;font-weight:600;cursor:pointer}
  #nav button.active,.btn.active{background:rgba(59,130,246,.2);color:var(--fg);border-color:var(--pri);box-shadow:0 0 0 1px var(--pri) inset}
  .btn.pri{background:var(--pri);color:#fff;border-color:var(--pri)}
  .btn.warn{border-color:var(--warn);color:var(--warn)}
  .btn.danger{border-color:var(--x);color:var(--x)}
  .btn.sm{padding:4px 8px;font-size:11px}
  .btn,.icon-btn{transition:border-color .15s,background-color .15s,filter .15s,transform .12s}
  .btn:disabled,.icon-btn:disabled{opacity:.55;cursor:not-allowed}
  :is(.btn,.icon-btn,.rh-ico-btn,button,input,select,textarea):focus-visible{outline:2px solid var(--pri);outline-offset:2px}
  kbd{display:inline-block;padding:1px 5px;margin:0 1px;font:600 10.5px/1.35 ui-monospace,SFMono-Regular,Menlo,monospace;border-radius:4px;border:1px solid var(--bd);border-bottom-width:2px;background:var(--cell);color:var(--fg);vertical-align:1px}
  #p-race kbd,#p-metal kbd{background:#1e293b;border-color:#334155;color:#e2e8f0}
  .hint-desk{margin-top:6px;text-align:center;line-height:1.65}
  .hint-touch{display:none;margin-top:6px;text-align:center;line-height:1.55}
  @media (hover:hover){
    .btn:not(:disabled):hover,.icon-btn:not(:disabled):hover{border-color:var(--pri);filter:brightness(1.06);transform:translateY(-0.5px)}
    .btn.pri:not(:disabled):hover{filter:brightness(1.08)}
    .btn.danger:not(:disabled):hover{border-color:var(--x);background:rgba(239,68,68,.12)}
    #p-race .btn:not(:disabled):hover,#p-metal .btn:not(:disabled):hover{border-color:#60a5fa;background:#1e293b}
  }
  @media (hover:hover) and (pointer:fine){
    #p-race .status,#p-metal .status{margin:2px 0 6px}
    #p-race .row,#p-metal .row{margin:4px 0;gap:5px}
    #p-race .hist,#p-metal .hist{margin-top:5px;max-height:76px}
  }
  .pgrid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px}
  .pbox{padding:7px 9px;border-radius:10px;border:2px solid var(--bd);background:var(--bg);font-size:12px}
  .pbox.act{border-color:var(--pri)}
  .muted{font-size:12px;color:var(--muted)}
  /* TTT */
  .ttt{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;max-width:280px;margin:0 auto 10px}
  .ttt button{aspect-ratio:1/1;border-radius:12px;border:2px solid var(--bd);background:var(--cell);font-size:40px;font-weight:800;cursor:pointer}
  .ttt button.X{color:var(--x)}.ttt button.O{color:var(--o)}.ttt button.win{border-color:var(--win);box-shadow:0 0 0 2px var(--win) inset}
  /* Othello */
  .oth{display:grid;grid-template-columns:repeat(8,1fr);gap:2px;background:var(--felt2);padding:4px;border-radius:10px;max-width:340px;margin:0 auto 10px}
  .oth button{aspect-ratio:1/1;border:0;border-radius:4px;background:var(--felt);display:flex;align-items:center;justify-content:center;padding:0;cursor:pointer}
  .disc{width:78%;height:78%;border-radius:50%;box-shadow:0 2px 4px rgba(0,0,0,.4)}
  .disc.B{background:radial-gradient(circle at 30% 30%,#444,#0b0d10)}
  .disc.W{background:radial-gradient(circle at 30% 30%,#fff,#cbd5e1)}
  .dot{width:26%;height:26%;border-radius:50%;background:rgba(255,255,255,.5)}
  .oth button.last{outline:2px solid #facc15;outline-offset:-2px}
  /* RPS */
  .rps-picks{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;max-width:420px;margin:8px auto}
  .rps-picks button{padding:12px 6px;border-radius:12px;border:2px solid var(--bd);background:var(--bg);color:var(--fg);font-size:26px;cursor:pointer}
  .rps-picks button span{display:block;font-size:12px;margin-top:3px}
  .rps-stage{display:flex;justify-content:space-around;align-items:center;padding:12px;background:var(--bg);border-radius:12px;margin:8px 0;font-size:34px}
  .hist{max-height:110px;overflow:auto;font-size:12px;background:var(--bg);border:1px solid var(--bd);border-radius:8px;padding:6px 8px;margin-top:8px}
  /* Tetris Effect Synesthesia — Widescreen 3D Holographic Cockpit */
  #p-tetris.card{--tet-accent:#22d3ee;--tet-accent-rgb:34,211,238;--tet-yaw:0deg;--tet-pitch:0deg;--tet-recoil:0px;--tet-bass:0;background:linear-gradient(180deg,#060b16,#040710);color:#e2e8f0;border-color:rgba(var(--tet-accent-rgb),.28);padding:12px}
  #p-tetris .btn{background:rgba(15,23,42,.86);color:#e2e8f0;border-color:rgba(148,163,184,.28);box-shadow:inset 0 1px 0 rgba(255,255,255,.08);translate:0 0;scale:1;transition:border-color .16s ease,box-shadow .16s ease,scale .12s ease,background .16s ease}
  #p-tetris .btn:hover{border-color:rgba(var(--tet-accent-rgb),.55)}
  #p-tetris .btn:active{scale:.96}
  #p-tetris .btn.pri{background:linear-gradient(135deg,#2563eb,#0284c7);color:#fff;border-color:#38bdf8;box-shadow:inset 0 1px 0 rgba(255,255,255,.22),0 0 14px rgba(56,189,248,.34)}
  #p-tetris .muted{color:#94a3b8}
  #p-tetris kbd{background:linear-gradient(180deg,#1e2b44,#0f172a);border:1px solid #3c4f70;border-bottom-width:2px;box-shadow:0 2px 0 rgba(2,6,23,.85),inset 0 1px 0 rgba(255,255,255,.12);color:#e2e8f0;transition:background .1s ease,border-color .1s ease,box-shadow .1s ease,translate .08s ease;translate:0 0}
  #p-tetris kbd.kbd-hit{background:linear-gradient(180deg,rgba(var(--tet-accent-rgb),.55),rgba(var(--tet-accent-rgb),.25));border-color:var(--tet-accent);box-shadow:0 0 12px rgba(var(--tet-accent-rgb),.75),inset 0 1px 0 rgba(255,255,255,.45);color:#fff;translate:0 1px}
  #p-tetris.tet-fs{position:fixed;inset:0;z-index:9999;margin:0;border-radius:0;max-width:none;width:100vw;height:100vh;height:100dvh;overflow:auto;display:flex;flex-direction:column;padding:max(8px,env(safe-area-inset-top)) max(8px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(8px,env(safe-area-inset-left));box-sizing:border-box}
  #p-tetris.tet-fs .tet-stage{flex:1;min-height:0;display:flex;align-items:center;justify-content:center}
  #p-tetris.tet-fs #tet-cv{height:min(calc(100dvh - 140px),880px)!important;width:auto!important;aspect-ratio:1/2}
  body.tet-fs-lock{overflow:hidden}
  .tet-top{display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:6px}
  .tet-world-dot{display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--tet-accent);box-shadow:0 0 8px var(--tet-accent);vertical-align:middle;margin-right:2px}
  .tet-coop-row{display:flex;align-items:center;gap:10px;margin:2px 0 6px;padding:5px 12px;border-radius:999px;background:rgba(15,23,42,.66);border:1px solid rgba(var(--tet-accent-rgb),.26);box-shadow:inset 0 1px 0 rgba(255,255,255,.06);transition:border-color .25s,box-shadow .25s}
  .tet-coop-row[data-mode="versus"]{border-color:rgba(249,115,22,.5);box-shadow:inset 0 1px 0 rgba(251,146,60,.16),0 0 14px rgba(239,68,68,.16)}
  .tet-coop-row .status{margin:0;min-height:0;font-size:12px;text-align:left;white-space:nowrap;color:#bae6fd}
  .tet-coop-row[data-mode="versus"] .status{color:#fed7aa}
  .tet-coop-row .bar-bg{flex:1;height:6px;margin:0;background:rgba(30,41,59,.9);min-width:60px}
  .tet-stage{position:relative;overflow:hidden;border-radius:14px;background:radial-gradient(ellipse at 50% 30%,#0c172a 0%,#030712 75%);border:1px solid rgba(var(--tet-accent-rgb),.32);box-shadow:inset 0 0 0 1px rgba(255,255,255,.05),0 14px 40px rgba(0,0,0,.55);padding:16px 18px;margin-top:4px;min-height:580px;display:flex;align-items:center;justify-content:center}
  #tet-bg-cv{position:absolute;inset:0;width:100%;height:100%;display:block;pointer-events:none;z-index:0}
  .tet-wrap{position:relative;z-index:1;width:100%;display:grid;grid-template-columns:minmax(188px,222px) auto minmax(194px,230px);align-items:stretch;justify-content:center;gap:18px}
  .tet-center-col{display:flex;flex-direction:column;align-items:center;justify-content:center}
  #tet-cv{background:transparent;border:1.5px solid rgba(255,255,255,.22);border-radius:10px;display:block;touch-action:none;user-select:none;-webkit-user-select:none;transition:box-shadow .15s ease}
  #tet-stage.tet-3d-on #tet-cv{border-color:transparent;box-shadow:none!important;background:transparent}
  /* 翼艙本體絕對不可放 backdrop-filter，以免把底層 WebGL 3D HOLD/NEXT 方塊模糊掉 */
  .tet-wing{position:relative;display:flex;flex-direction:column;gap:9px;background:linear-gradient(165deg,rgba(14,24,46,.30),rgba(4,9,20,.42));border:1px solid rgba(var(--tet-accent-rgb),.32);border-radius:13px;padding:11px;box-shadow:inset 0 1px 0 rgba(255,255,255,.16),inset 0 0 22px rgba(var(--tet-accent-rgb),.06),0 14px 34px rgba(0,0,0,.46),0 0 18px rgba(var(--tet-accent-rgb),.2);will-change:transform}
  .tet-wing::before,.tet-wing::after{content:'';position:absolute;width:14px;height:14px;pointer-events:none;border-color:rgba(var(--tet-accent-rgb),.78);border-style:solid;border-width:0}
  .tet-wing::before{top:-1px;left:-1px;border-top-width:2px;border-left-width:2px;border-top-left-radius:13px}
  .tet-wing::after{bottom:-1px;right:-1px;border-bottom-width:2px;border-right-width:2px;border-bottom-right-radius:13px}
  @media (min-width:781px){
    .tet-wrap{perspective:1120px;transform-style:preserve-3d}
    .tet-wing-l{transform-origin:right center;transform:rotateY(calc(7.5deg + var(--tet-yaw,0deg))) rotateX(var(--tet-pitch,0deg)) translateY(var(--tet-recoil,0px))}
    .tet-wing-r{transform-origin:left center;transform:rotateY(calc(-7.5deg + var(--tet-yaw,0deg))) rotateX(var(--tet-pitch,0deg)) translateY(var(--tet-recoil,0px))}
  }
  .tet-wing-hdr{display:flex;justify-content:space-between;align-items:center;gap:4px;font-size:10px;font-weight:800;letter-spacing:.11em;color:#cbd5e1;text-transform:uppercase;margin-bottom:5px}
  .tet-wing-hdr kbd{font-size:9px;padding:0 4px}
  .tet-mini-tag{font-size:8.5px;font-weight:800;letter-spacing:.08em;padding:1px 5px;border-radius:999px;border:1px solid rgba(var(--tet-accent-rgb),.34);background:rgba(var(--tet-accent-rgb),.12);color:var(--tet-accent);white-space:nowrap}
  .tet-mini-tag.locked{border-color:rgba(148,163,184,.3);background:rgba(148,163,184,.12);color:#94a3b8}
  .tet-box{background:rgba(4,9,20,.76);border:1px solid rgba(148,163,184,.22);border-radius:10px;padding:8px;text-align:center;box-shadow:inset 0 1px 0 rgba(255,255,255,.06)}
  /* 清透 3D 展示艙：不加 backdrop-filter，讓底層 WebGL 3D 晶透方塊銳利折射 */
  .tet-vitrine{position:relative;background:radial-gradient(ellipse at 50% 58%,rgba(var(--tet-accent-rgb),.08),rgba(3,7,18,.04) 76%);border:1px solid rgba(var(--tet-accent-rgb),.38);box-shadow:inset 0 1px 0 rgba(255,255,255,.22),inset 0 -10px 18px rgba(var(--tet-accent-rgb),.08);translate:0 0;scale:1;transition:border-color .18s ease,box-shadow .18s ease,scale .12s ease}
  .tet-vitrine::after{content:'';position:absolute;left:18%;right:18%;bottom:5px;height:1px;background:linear-gradient(90deg,transparent,rgba(var(--tet-accent-rgb),.65),transparent);pointer-events:none}
  #tet-hold-box{cursor:pointer}
  #tet-hold-box:hover{border-color:rgba(var(--tet-accent-rgb),.72);box-shadow:inset 0 1px 0 rgba(255,255,255,.22),0 0 16px rgba(var(--tet-accent-rgb),.22)}
  #tet-hold-box:active{scale:.97}
  #tet-hold-box canvas,#tet-next-box canvas{position:relative;z-index:1;background:transparent!important}
  .tet-next-col{display:flex;flex-direction:column;align-items:center;gap:4px}
  .tet-next-slot{position:relative;width:100%;display:flex;align-items:center;justify-content:center;border-radius:7px;background:rgba(8,15,30,.12);border:1px solid rgba(148,163,184,.12)}
  .tet-next-slot.lead{background:radial-gradient(ellipse at 50% 55%,rgba(var(--tet-accent-rgb),.16),rgba(15,23,42,.18) 75%);border:1px solid rgba(var(--tet-accent-rgb),.38);box-shadow:inset 0 0 12px rgba(var(--tet-accent-rgb),.1)}
  .tet-next-slot.lead::before{content:'NEXT';position:absolute;top:2px;left:5px;font-size:7.5px;font-weight:900;letter-spacing:.1em;color:var(--tet-accent);opacity:.85;pointer-events:none}
  .tet-zone-card,.tet-wave-card,.tet-stem-card,.tet-kpi,.tet-tech-grid,.tet-rank-box{contain:layout style paint}
  .tet-zone-card{background:rgba(4,9,20,.78);border:1px solid rgba(var(--tet-accent-rgb),.28);border-radius:10px;padding:8px;box-shadow:inset 0 1px 0 rgba(255,255,255,.07)}
  .tet-zone-row{display:flex;align-items:center;gap:8px}
  .tet-zone-rhs{flex:1;min-width:0}
  .tet-zone-ring-wrap{position:relative;width:44px;height:44px;flex:0 0 44px;display:grid;place-items:center}
  progress.tet-zone-ring{--zone-val:0;--zone-col:var(--tet-accent);appearance:none;-webkit-appearance:none;width:44px;height:44px;border:0;border-radius:50%;background:conic-gradient(var(--zone-col) calc(var(--zone-val) * 1%),rgba(148,163,184,.18) 0);-webkit-mask-image:radial-gradient(transparent 54%,#000 56%);mask-image:radial-gradient(transparent 54%,#000 56%);transition:background .15s linear}
  progress.tet-zone-ring::-webkit-progress-bar,progress.tet-zone-ring::-webkit-progress-value,progress.tet-zone-ring::-moz-progress-bar{display:none;background:none}
  @media (forced-colors:active){progress.tet-zone-ring{forced-color-adjust:none;--zone-col:CanvasText}}
  .tet-zone-ring-core{position:absolute;inset:7px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:15px;background:radial-gradient(circle,rgba(var(--tet-accent-rgb),.28),rgba(4,9,20,.9));border:1px solid rgba(var(--tet-accent-rgb),.42);color:#e0f2fe}
  .tet-zone-ring-core.ready{border-color:#fde047;background:radial-gradient(circle,rgba(250,204,21,.45),rgba(113,63,18,.88));box-shadow:0 0 14px rgba(250,204,21,.75);animation:pulseZone .9s infinite alternate}
  .tet-zone-ring-core.active{border-color:#fff;background:radial-gradient(circle,rgba(255,255,255,.5),rgba(56,189,248,.65));box-shadow:0 0 16px rgba(255,255,255,.85)}
  .tet-zone-bar{height:6px;background:rgba(255,255,255,.12);border-radius:999px;overflow:hidden;margin:4px 0 0}
  .tet-zone-fill{width:100%;height:100%;background:linear-gradient(90deg,#22d3ee,#facc15);transform-origin:left center;transform:scaleX(0);transition:transform .12s linear;will-change:transform}
  .tet-zone-btn{width:100%;font-weight:800;font-size:11px;letter-spacing:.02em;padding:5px 6px;margin-bottom:2px}
  .tet-zone-btn.ready{background:linear-gradient(90deg,#0891b2,#ca8a04)!important;color:#fff!important;border-color:#fde047!important;box-shadow:0 0 16px rgba(250,204,21,.6);animation:pulseZone 1.1s infinite alternate}
  .tet-zone-btn.active{background:#f8fafc!important;color:#0f172a!important;border-color:#fff!important;box-shadow:0 0 20px rgba(255,255,255,.85)}
  @keyframes pulseZone{from{scale:1}to{scale:1.03}}
  .tet-wave-card{padding:8px 9px;text-align:left}
  .tet-wave-segs{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;margin-top:6px}
  .tet-wave-segs span{height:5px;border-radius:999px;background:rgba(148,163,184,.18);overflow:hidden;display:block}
  .tet-wave-segs i{display:block;height:100%;width:100%;background:linear-gradient(90deg,var(--tet-accent),#facc15);transform-origin:left center;transform:scaleX(0);transition:transform .22s ease}
  .tet-stem-card{padding:8px;text-align:left}
  .tet-stem-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:5px}
  .tet-stem-ch{display:flex;flex-direction:column;gap:4px;padding:6px 7px;border-radius:8px;border:1px solid rgba(var(--tet-accent-rgb),.26);background:rgba(15,23,42,.72);color:#e2e8f0;cursor:pointer;text-align:left;translate:0 0;scale:1;transition:border-color .15s,background .15s,opacity .15s,scale .1s}
  .tet-stem-ch:hover{border-color:rgba(var(--tet-accent-rgb),.65);background:rgba(30,41,59,.84)}
  .tet-stem-ch:active{scale:.96}
  .tet-stem-ch .st-name{font-size:9px;font-weight:900;letter-spacing:.08em;color:#e2e8f0}
  .tet-stem-ch .st-bars{height:5px;border-radius:999px;background:rgba(148,163,184,.16);overflow:hidden;display:block}
  .tet-stem-ch .st-bars i{display:block;height:100%;width:100%;border-radius:999px;background:linear-gradient(90deg,var(--tet-accent),#7dd3fc);box-shadow:0 0 8px rgba(var(--tet-accent-rgb),.7);transform-origin:left center;transform:scaleX(.12);will-change:transform}
  .tet-stem-ch .st-st{font-size:8px;font-weight:800;letter-spacing:.08em;color:var(--tet-accent)}
  .tet-stem-ch.muted{opacity:.48;border-color:rgba(148,163,184,.18)}
  .tet-stem-ch.muted .st-bars i{transform:scaleX(0)!important;box-shadow:none}
  .tet-stem-ch.muted .st-st{color:#94a3b8}
  .tet-telemetry{display:flex;flex-direction:column;gap:5px;margin-top:auto}
  .tet-pill-row{display:flex;gap:5px;flex-wrap:wrap}
  .tet-stat-pill{flex:1;min-width:68px;padding:5px 7px;border-radius:8px;background:rgba(15,23,42,.78);border:1px solid rgba(148,163,184,.22);box-shadow:inset 0 1px 0 rgba(255,255,255,.06);font-size:10px;font-weight:800;color:#94a3b8;text-align:center;letter-spacing:.04em;transition:all .18s ease}
  .tet-stat-pill.hot{color:#fde047;border-color:rgba(250,204,21,.6);background:rgba(113,63,18,.35);box-shadow:0 0 10px rgba(250,204,21,.28)}
  .tet-stat-pill.spin{color:#e879f9;border-color:rgba(232,121,249,.65);background:rgba(88,28,135,.4);box-shadow:0 0 12px rgba(232,121,249,.3)}
  .tet-stat-pill.warn{color:#fca5a5;border-color:rgba(239,68,68,.75);background:rgba(127,29,29,.45);box-shadow:0 0 12px rgba(239,68,68,.35)}
  .tet-kpi-grid{display:grid;grid-template-columns:1fr;gap:6px}
  .tet-kpi{position:relative;background:rgba(4,9,20,.80);border:1px solid rgba(var(--tet-accent-rgb),.24);border-radius:10px;padding:7px 10px;display:flex;flex-direction:column;gap:2px;box-shadow:inset 0 1px 0 rgba(255,255,255,.06)}
  .tet-kpi-hdr{display:flex;justify-content:space-between;align-items:center}
  .tet-kpi small{font-size:9px;font-weight:800;letter-spacing:.12em;color:#94a3b8}
  .tet-sc-row{display:flex;align-items:baseline;justify-content:space-between;gap:4px;overflow:hidden}
  .tet-kpi b#tet-sc{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-variant-numeric:tabular-nums;font-size:23px;font-weight:900;color:#fff;text-shadow:0 0 14px rgba(var(--tet-accent-rgb),.5);line-height:1.1}
  .tet-kpi b#tet-ln{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-variant-numeric:tabular-nums;font-size:18px;font-weight:900;color:#7dd3fc;line-height:1.15}
  .tet-sc-delta{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;font-weight:900;color:#fde047;opacity:0;text-shadow:0 0 8px rgba(250,204,21,.75);white-space:nowrap}
  .tet-sc-delta.show{animation:tetDeltaFloat .85s ease-out forwards}
  @keyframes tetDeltaFloat{0%{opacity:1;translate:0 4px}100%{opacity:0;translate:0 -12px}}
  .tet-tech-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;background:rgba(4,9,20,.76);border:1px solid rgba(148,163,184,.2);border-radius:10px;padding:6px}
  .tet-tech-cell{display:flex;flex-direction:column;align-items:center;padding:4px 2px;border-radius:7px;background:rgba(15,23,42,.55);border:1px solid rgba(148,163,184,.14);transition:border-color .2s,box-shadow .2s}
  .tet-tech-cell.lit{border-color:rgba(var(--tet-accent-rgb),.6);box-shadow:0 0 10px rgba(var(--tet-accent-rgb),.22)}
  .tet-tech-cell small{font-size:7.5px;font-weight:800;letter-spacing:.06em;color:#94a3b8}
  .tet-tech-cell b{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:13px;font-weight:900;color:#f8fafc;line-height:1.2}
  .tet-rank-box{flex:1;min-height:82px;overflow:auto;background:rgba(4,9,20,.76);border:1px solid rgba(148,163,184,.22);border-radius:10px;padding:7px 9px}
  .tet-grade-pill{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:9px;font-weight:900;padding:1px 6px;border-radius:999px;background:linear-gradient(135deg,rgba(var(--tet-accent-rgb),.28),rgba(250,204,21,.22));border:1px solid rgba(var(--tet-accent-rgb),.5);color:#fef08a}
  .tet-rank-row{display:flex;justify-content:space-between;align-items:center;gap:4px;padding:3px 5px;border-radius:6px;font-size:10.5px;margin-bottom:2px;background:rgba(15,23,42,.48)}
  .tet-rank-row.me{border:1px solid rgba(var(--tet-accent-rgb),.5);background:rgba(var(--tet-accent-rgb),.14);color:#fff}
  .tet-pb-card{display:flex;flex-direction:column;gap:5px;text-align:left;font-size:10.5px;color:#cbd5e1}
  .tet-pb-row{display:flex;justify-content:space-between;align-items:center}
  .tet-pb-row b{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:#fde047}
  .tet-pb-bar{height:5px;border-radius:999px;background:rgba(148,163,184,.2);overflow:hidden}
  .tet-pb-bar i{display:block;height:100%;background:linear-gradient(90deg,var(--tet-accent),#fde047);transition:width .25s}
  .tet-pb-new{display:inline-block;padding:1px 5px;border-radius:999px;background:rgba(250,204,21,.22);border:1px solid #fde047;color:#fef08a;font-size:8.5px;font-weight:900}
  .bump{display:inline-block;animation:tetBump .28s ease-out}
  @keyframes tetBump{0%{transform:scale(1)}35%{transform:scale(1.26);text-shadow:0 0 16px rgba(125,211,252,.95)}100%{transform:scale(1)}}
  .tet-audio-bar{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-top:8px;font-size:11px;color:#94a3b8}
  #tet-eq-cv{display:block;border-radius:4px;background:rgba(4,9,20,.65);border:1px solid rgba(var(--tet-accent-rgb),.22)}
  .tet-pad{display:none;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:8px;width:100%;max-width:300px;touch-action:none;user-select:none;-webkit-user-select:none}
  .tet-pad button{padding:11px 0;min-height:44px;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:rgba(15,23,42,.86);color:#f8fafc;font-size:13px;font-weight:800;cursor:pointer;touch-action:none;user-select:none;-webkit-user-select:none}
  .tet-pad button.held,.tet-pad button:active{filter:brightness(1.25);transform:scale(.96)}
  .bar-bg{height:10px;background:var(--cell);border-radius:999px;overflow:hidden;margin:4px 0 8px}
  .bar-fg{height:100%;background:linear-gradient(90deg,#10b981,#38bdf8);transition:width .25s}
  .mates{display:flex;gap:10px;flex-wrap:wrap;margin-top:6px}
  .mate{background:linear-gradient(165deg,rgba(15,23,42,.88),rgba(4,9,20,.94));border:1px solid rgba(var(--tet-accent-rgb),.28);border-radius:10px;padding:6px 7px;text-align:center;font-size:11px;box-shadow:inset 0 1px 0 rgba(255,255,255,.08),0 6px 18px rgba(0,0,0,.38);translate:0 0;scale:1;transition:border-color .2s,box-shadow .2s,scale .15s}
  .mate:hover{scale:1.03}
  .mate.danger{border-color:rgba(239,68,68,.75);box-shadow:0 0 16px rgba(239,68,68,.38)}
  .mate.attacking{border-color:#ef4444;box-shadow:0 0 18px rgba(239,68,68,.7);animation:pulseZone .4s infinite alternate}
  .mate-hdr{font-size:10px;font-weight:800;color:#e2e8f0;margin-bottom:3px;max-width:74px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .mate canvas{display:block;border-radius:5px;border:1px solid rgba(var(--tet-accent-rgb),.22)}
  .mate-sub{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:9px;color:#94a3b8;margin-top:3px}
  .mate-empty{display:inline-flex;align-items:center;gap:8px;padding:7px 12px;border-radius:999px;background:rgba(15,23,42,.72);border:1px solid rgba(var(--tet-accent-rgb),.22);color:#cbd5e1;font-size:11.5px}
  .mate-radar{width:8px;height:8px;border-radius:50%;background:#34d399;box-shadow:0 0 10px #34d399;animation:pulseZone 1.2s infinite alternate}
  /* Tetris Result Modal */
  .tet-result{position:absolute;inset:0;z-index:5;display:flex;align-items:center;justify-content:center;padding:14px;background:radial-gradient(circle at 50% 40%,rgba(12,18,34,.68),rgba(2,6,23,.88));backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}
  .tet-result.hidden{display:none}
  @keyframes tetModalIn{from{opacity:0;transform:translateY(14px) scale(.94)}to{opacity:1;transform:translateY(0) scale(1)}}
  .tet-result-card{width:min(420px,95%);background:rgba(10,16,30,.92);border:1.5px solid rgba(56,189,248,.55);border-radius:16px;padding:18px 20px;text-align:center;box-shadow:0 18px 48px rgba(0,0,0,.65),inset 0 1px 0 rgba(255,255,255,.12);animation:tetModalIn .28s cubic-bezier(.16,1,.3,1)}
  .tet-res-title{font-size:22px;font-weight:900;letter-spacing:.04em;color:#fff;text-shadow:0 0 18px rgba(56,189,248,.65)}
  .tet-res-sub{font-size:11px;color:#94a3b8;margin:4px 0 14px}
  .tet-res-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin-bottom:14px}
  .tet-res-stat{background:rgba(15,23,42,.82);border:1px solid rgba(148,163,184,.22);border-radius:10px;padding:9px 10px}
  .tet-res-stat small{display:block;font-size:9px;font-weight:800;letter-spacing:.08em;color:#94a3b8;margin-bottom:2px}
  .tet-res-stat b{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:16px;color:#fde047}
  .tet-res-actions{display:flex;gap:8px;justify-content:center;flex-wrap:wrap}
  @media (max-width:780px){
    .tet-stage{min-height:0;padding:10px 8px}
    .tet-wrap{grid-template-columns:1fr 1fr;gap:8px}
    .tet-center-col{grid-column:1 / -1;order:-1}
    .tet-wing{padding:8px;gap:6px}
    .tet-coop-row{flex-direction:column;align-items:stretch;border-radius:10px;gap:4px}
  }
  /* Poll */
  .poll-opt{border:1px solid var(--bd);border-radius:10px;padding:9px 10px;margin:6px 0;cursor:pointer;background:var(--bg);position:relative;overflow:hidden}
  .poll-opt .fill{position:absolute;left:0;top:0;bottom:0;background:rgba(59,130,246,.2);pointer-events:none;transition:width .25s}
  .poll-opt .line{position:relative;display:flex;justify-content:space-between;align-items:center;gap:6px;font-weight:600}
  .poll-opt .voters{position:relative;font-size:11px;color:var(--muted);margin-top:3px}
  input[type=text],textarea,select{width:100%;padding:7px 9px;border-radius:8px;border:1px solid var(--bd);background:var(--bg);color:var(--fg);font-size:13px;margin:3px 0}
  /* Wheel */
  .wheel-box{position:relative;width:264px;height:264px;margin:6px auto 10px}
  .pointer{position:absolute;top:-6px;left:50%;transform:translateX(-50%);width:0;height:0;border-left:10px solid transparent;border-right:10px solid transparent;border-top:20px solid #ef4444;z-index:2;filter:drop-shadow(0 2px 3px rgba(0,0,0,.4))}
  #wheel-cv{width:264px;height:264px;border-radius:50%;display:block}
  /* Toast */
  .toast{position:fixed;left:50%;bottom:calc(16px + env(safe-area-inset-bottom));transform:translateX(-50%);background:rgba(15,23,42,.92);color:#fff;padding:8px 14px;border-radius:999px;font-size:12px;opacity:0;pointer-events:none;transition:opacity .2s;z-index:99;max-width:90vw;text-align:center}
  .toast.show{opacity:1}
  /* Racing 3D */
  body.race-wide .shell{max-width:1160px;transition:max-width .2s ease}
  #p-race.card{background:#0b0f17;color:#e2e8f0;border-color:#1e293b}
  #p-race .btn{background:#151c28;color:#e2e8f0;border-color:#263142}
  #p-race .btn.pri{background:#2563eb;color:#fff;border-color:#3b82f6}
  #p-race .hist{background:#111722;border-color:#1e293b;color:#cbd5e1}
  #p-race .muted{color:#94a3b8}
  .race-stage{position:relative;width:100%;aspect-ratio:16/9;background:#090d16;border:1px solid #263142;border-radius:10px;overflow:hidden;user-select:none;-webkit-user-select:none}
  #race-cv{width:100%;height:100%;display:block;touch-action:none}
  .race-hud{position:absolute;inset:0;pointer-events:none;font-family:ui-sans-serif,system-ui,-apple-system,sans-serif;color:#f8fafc}
  .rh-tl{position:absolute;top:12px;left:12px;background:rgba(12,16,24,.78);backdrop-filter:blur(6px);border:1px solid rgba(255,255,255,.10);border-radius:6px;padding:7px 11px;min-width:154px}
  .rh-tl-top{display:flex;justify-content:space-between;align-items:center;gap:12px;font-size:10px;font-weight:700;letter-spacing:.08em;color:#cbd5e1}
  .rh-time{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:19px;font-weight:900;letter-spacing:.02em;color:#fff;margin:2px 0 3px}
  .rh-sub{display:flex;justify-content:space-between;font-size:10px;color:#cbd5e1;gap:8px}
  .rh-sec-bars{display:grid;grid-template-columns:repeat(5,1fr);gap:3px;margin:4px 0 3px}
  .rh-sec-bars span{height:3px;border-radius:1px;background:rgba(255,255,255,.18)}
  .rh-sec-bars span.done{background:#22c55e}
  .rh-sec-bars span.cur{background:#ef4444}
  .rh-tc{position:absolute;top:12px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:8px;background:rgba(16,21,30,.84);backdrop-filter:blur(6px);border:1px solid rgba(255,255,255,.12);border-radius:6px;padding:6px 14px;transition:border-color .15s,background .15s}
  .rh-tc.warn{border-color:rgba(245,158,11,.75);background:rgba(69,26,3,.82)}
  .rh-tc.brake{border-color:rgba(239,68,68,.88);background:rgba(69,10,10,.86)}
  .rh-turn-ico{font-size:19px;font-weight:900;color:#eab308;line-height:1}
  .rh-turn-name{font-size:12px;font-weight:800;color:#fff;line-height:1.15}
  .rh-turn-dist{font-size:10px;font-family:ui-monospace,monospace;color:#cbd5e1}
  .rh-tr{position:absolute;top:12px;right:12px;display:flex;gap:6px;pointer-events:auto}
  .rh-ico-btn{width:30px;height:30px;border-radius:5px;border:1px solid rgba(255,255,255,.14);background:rgba(15,20,28,.82);color:#e2e8f0;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0;backdrop-filter:blur(6px)}
  .rh-ico-btn svg{width:16px;height:16px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
  .rh-ico-btn:hover{background:rgba(30,41,59,.92);border-color:rgba(255,255,255,.35)}
  .rh-ico-btn.on{border-color:#38bdf8;color:#38bdf8}
  @keyframes rhRecPulse{0%,100%{box-shadow:0 0 0 0 rgba(239,68,68,.7)}50%{box-shadow:0 0 0 6px rgba(239,68,68,0)}}
  .rh-ico-btn.rec{background:rgba(220,38,38,.92)!important;border-color:#fecaca!important;color:#fff!important;animation:rhRecPulse 1s infinite}
  .rh-bl{position:absolute;bottom:12px;left:12px;width:128px;height:98px;background:transparent;padding:2px}
  #race-minimap{width:100%;height:100%;display:block;overflow:visible;filter:drop-shadow(0 2px 5px rgba(0,0,0,.75))}
  .rh-br{position:absolute;bottom:12px;right:12px;background:rgba(14,18,26,.84);backdrop-filter:blur(6px);border:1px solid rgba(255,255,255,.12);clip-path:polygon(14px 0,100% 0,100% 100%,0 100%,0 14px);padding:8px 12px 7px 14px;min-width:176px}
  .rh-rpm{display:grid;grid-template-columns:repeat(14,1fr);gap:2px;margin-bottom:5px}
  .rh-rpm span{height:5px;border-radius:1px;background:rgba(255,255,255,.14)}
  .rh-rpm span.g{background:#22c55e;box-shadow:0 0 4px #22c55e}
  .rh-rpm span.y{background:#eab308;box-shadow:0 0 4px #eab308}
  .rh-rpm span.r{background:#ef4444;box-shadow:0 0 6px #ef4444}
  .rh-spd-row{display:flex;align-items:baseline;justify-content:space-between;gap:10px}
  .rh-gear{font-size:24px;font-weight:900;font-style:italic;color:#ef4444;line-height:1;min-width:20px}
  .rh-spd{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:30px;font-weight:900;font-style:italic;line-height:1;color:#fff}
  .rh-unit{font-size:10px;font-weight:700;color:#94a3b8;margin-left:2px}
  .rh-bars{display:flex;flex-direction:column;gap:3px;margin-top:5px}
  .rh-bar-row{display:flex;align-items:center;gap:6px;font-size:9px;color:#94a3b8;font-weight:700}
  .rh-bar-row>span{min-width:20px}
  .rh-bar{flex:1;height:3px;border-radius:1px;background:rgba(255,255,255,.14);overflow:hidden}
  .rh-bar>i{display:block;height:100%;width:0%;transition:width .06s linear}
  .rh-bar.thr>i{background:#22c55e}
  .rh-bar.brk>i{background:#ef4444}
  .rh-bar.nit>i{background:#38bdf8}
  .rh-badges{display:flex;justify-content:space-between;align-items:center;margin-top:5px;font-size:9px;font-weight:700;color:#94a3b8;letter-spacing:.05em}
  .rh-center{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:radial-gradient(circle,rgba(8,12,21,.44) 0%,rgba(8,12,21,.08) 70%);text-align:center;padding:16px;pointer-events:none;transition:opacity .2s}
  .rh-center.hidden{opacity:0;pointer-events:none}
  .rh-center-title{font-size:28px;font-weight:900;letter-spacing:.04em;color:#fff;text-shadow:0 2px 14px rgba(0,0,0,.85)}
  .rh-center-sub{font-size:13px;font-weight:600;color:#fde047;margin-top:5px;text-shadow:0 1px 8px rgba(0,0,0,.85)}
  .rh-cd-num{font-size:78px;font-weight:900;font-style:italic;line-height:1;text-shadow:0 4px 20px rgba(0,0,0,.8)}
  .rh-hit-flash{position:absolute;inset:0;pointer-events:none;box-shadow:inset 0 0 70px 24px rgba(239,68,68,.85);opacity:0;transition:opacity .08s ease-out}
  @media (max-width:520px){
    .rh-tl{padding:4px 7px;min-width:104px}
    .rh-time{font-size:13px}
    .rh-tc{padding:3px 7px;top:6px}
    .rh-tr{gap:4px;top:6px;right:6px}
    .rh-ico-btn{width:34px;height:34px}
    .rh-bl{width:76px;height:60px;bottom:6px;left:6px}
    .rh-br{padding:5px 8px;min-width:124px;bottom:6px;right:6px}
    .rh-spd{font-size:20px}
    .rh-gear{font-size:16px}
    .rh-center-title{font-size:20px}
  }
  /* 桌面駕駛艙視角：地圖、時速、轉速、檔位看車內螢幕；只留被方向盤擋住的氮氣量，警示觸發時才顯示 */
  @media (hover:hover) and (pointer:fine) and (min-width:769px){
    .race-hud.in-cockpit .rh-bl,.race-hud.in-cockpit .rh-rpm,.race-hud.in-cockpit .rh-spd-row,.race-hud.in-cockpit .rh-bar-row:not(.keep),.race-hud.in-cockpit #rh-rpm-num,.race-hud.in-cockpit #rh-assist.idle{display:none}
    .race-hud.in-cockpit .rh-br{min-width:0;width:132px;padding:5px 9px;clip-path:none;border-radius:4px;background:rgba(14,18,26,.6)}
    .race-hud.in-cockpit .rh-bars{margin-top:0}
    .race-hud.in-cockpit .rh-badges{margin-top:0;color:#e2e8f0}
  }
  /* ── 遊戲觸控手把（賽車／鋼鐵突擊共用全螢幕容器） ── */
  .race-console,.metal-console{width:100%;user-select:none;-webkit-user-select:none}
  .race-console:fullscreen,.metal-console:fullscreen{display:flex;flex-direction:column;width:100vw;height:100vh;height:100dvh;background:#05080e}
  .race-console:fullscreen .race-stage,.metal-console:fullscreen .metal-stage{flex:1 1 auto;min-height:0;aspect-ratio:auto;border:none;border-radius:0}
  .race-console:fullscreen #race-cv,.metal-console:fullscreen #metal-cv{object-fit:contain;background:#000}
  .race-console:fullscreen .race-touch,.metal-console:fullscreen .metal-touch{flex:0 0 auto;margin-top:0;border-radius:0;border-left:none;border-right:none;border-bottom:none}
  .race-console:-webkit-full-screen,.metal-console:-webkit-full-screen{display:flex;flex-direction:column;width:100vw;height:100vh;height:100dvh;background:#05080e}
  .race-console:-webkit-full-screen .race-stage,.metal-console:-webkit-full-screen .metal-stage{flex:1 1 auto;min-height:0;aspect-ratio:auto;border:none;border-radius:0}
  .race-console:-webkit-full-screen #race-cv,.metal-console:-webkit-full-screen #metal-cv{object-fit:contain;background:#000}
  .race-console:-webkit-full-screen .race-touch,.metal-console:-webkit-full-screen .metal-touch{flex:0 0 auto;margin-top:0;border-radius:0;border-left:none;border-right:none;border-bottom:none}
  .race-touch{display:none;align-items:center;justify-content:space-between;gap:8px;margin-top:8px;padding:10px 10px calc(10px + env(safe-area-inset-bottom));background:linear-gradient(180deg,#111827,#0b0f17);border:1px solid #1e293b;border-radius:12px;touch-action:none;user-select:none;-webkit-user-select:none;overscroll-behavior:contain}
  .rt-steer{position:relative;flex:1 1 auto;min-width:0;max-width:220px;height:64px;border-radius:999px;background:radial-gradient(ellipse at center,rgba(51,65,85,.55),rgba(15,23,42,.85));border:2px solid rgba(148,163,184,.4);touch-action:none;overflow:hidden;box-shadow:inset 0 4px 14px rgba(0,0,0,.55)}
  .rt-steer::before{content:'◀';position:absolute;left:10px;top:50%;transform:translateY(-50%);color:rgba(148,163,184,.75);font-size:13px;pointer-events:none}
  .rt-steer::after{content:'▶';position:absolute;right:10px;top:50%;transform:translateY(-50%);color:rgba(148,163,184,.75);font-size:13px;pointer-events:none}
  .rt-steer-knob{position:absolute;left:50%;top:50%;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#e2e8f0,#94a3b8 60%,#475569);border:2px solid rgba(255,255,255,.35);box-shadow:0 4px 10px rgba(0,0,0,.5);pointer-events:none;will-change:transform}
  .rt-steer.active .rt-steer-knob{background:radial-gradient(circle at 35% 30%,#bae6fd,#38bdf8 60%,#0369a1)}
  .rt-pedals{display:grid;grid-template-columns:clamp(54px,16vw,66px) clamp(60px,18vw,76px);grid-template-rows:54px 60px;gap:6px;flex:0 0 auto}
  .rt-pedal{border-radius:14px;border:2px solid #334155;background:#1e293b;color:#f8fafc;font-weight:800;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;padding:0;touch-action:none;user-select:none;-webkit-user-select:none;cursor:pointer;box-shadow:0 3px 0 rgba(0,0,0,.45);line-height:1}
  .rt-pedal .ico{font-size:17px;line-height:1}
  .rt-pedal small{font-size:10px;font-weight:700;opacity:.92}
  .rt-pedal.gas{grid-column:2;grid-row:1/span 2;border-color:#22c55e;background:linear-gradient(180deg,rgba(34,197,94,.35),rgba(21,128,61,.55));color:#dcfce7}
  .rt-pedal.brake{grid-column:1;grid-row:2;border-color:#dc2626;background:rgba(220,38,38,.22);color:#fecaca}
  .rt-pedal.nitro{grid-column:1;grid-row:1;border-color:#0284c7;background:rgba(14,165,233,.2);color:#bae6fd}
  .rt-pedal.held,.rt-pedal:active{filter:brightness(1.3);transform:scale(.95);box-shadow:0 1px 0 rgba(0,0,0,.45)}
  /* ── 精品 3D 水族箱（Aquarium）樣式 ── */
  #p-aquarium.active { padding: 0; overflow: hidden; background: #071017; }
  #aq-wrap { position: relative; width: 100%; height: min(72vh, calc(100vh - 180px)); min-height: 440px; overflow: hidden; border-radius: 14px; background: #071017; user-select: none; }
  body.race-wide #p-aquarium.active #aq-wrap { height: min(76vh, calc(100vh - 155px)); border-radius: 12px; }
  #aq-stage { position: absolute; inset: 0; width: 100%; height: 100%; }
  #aq-loading { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; background: radial-gradient(ellipse at 50% -6%, #56ccf2 0%, #1c7ba8 22%, #0b3352 54%, #030e19 100%); color: #f6ead4; z-index: 20; font-size: 14px; overflow: hidden; opacity: 1; transform: scale(1); transition: opacity 0.55s ease, transform 0.55s ease; }
  #aq-loading.aq-ld-done { opacity: 0; transform: scale(1.03); pointer-events: none; }
  /* 水面滲光波光（Snell's Window 亮頂 + 雙層水面焦散微波） */
  .aq-ld-surface { position: absolute; top: -18px; left: -12%; right: -12%; height: 22%; pointer-events: none; background: radial-gradient(ellipse 68% 80% at 50% 0%, rgba(235,252,255,0.72) 0%, rgba(125,232,255,0.34) 36%, rgba(56,189,248,0.08) 68%, transparent 100%), repeating-linear-gradient(96deg, transparent 0 42px, rgba(224,249,255,0.16) 42px 68px, transparent 68px 124px); filter: blur(6px); animation: aqSurfaceWave 5.4s ease-in-out infinite alternate; }
  @keyframes aqSurfaceWave { 0% { transform: translateX(-3%) scaleY(0.92); opacity: 0.85; } 50% { transform: translateX(2%) scaleY(1.08); opacity: 1; } 100% { transform: translateX(-1%) scaleY(0.96); opacity: 0.9; } }
  .aq-ld-caustics { position: absolute; inset: -10% -15% 25%; pointer-events: none; mix-blend-mode: screen; opacity: 0.42; background: repeating-radial-gradient(ellipse at 32% 8%, transparent 0 26px, rgba(165,243,252,0.18) 28px 34px, transparent 36px 70px), repeating-radial-gradient(ellipse at 70% 12%, transparent 0 32px, rgba(186,230,253,0.16) 34px 40px, transparent 42px 84px); mask-image: linear-gradient(180deg, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.45) 55%, transparent 100%); -webkit-mask-image: linear-gradient(180deg, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.45) 55%, transparent 100%); animation: aqCausticsShift 8.5s ease-in-out infinite alternate; }
  @keyframes aqCausticsShift { 0% { transform: translate(-2%, 0) scale(1); } 100% { transform: translate(3%, 2%) scale(1.06); } }
  .aq-ld-rays { position: absolute; inset: -20%; background: conic-gradient(from 180deg at 50% 0%, transparent 0deg, rgba(186,238,255,0.20) 9deg, transparent 22deg, rgba(255,247,214,0.15) 34deg, transparent 48deg, rgba(103,232,249,0.18) 62deg, transparent 78deg, rgba(224,242,254,0.14) 90deg, transparent 106deg); animation: aqRayDrift 8s ease-in-out infinite alternate; pointer-events: none; filter: blur(10px); mix-blend-mode: screen; }
  @keyframes aqRayDrift { 0% { transform: rotate(-6deg) scale(1); opacity: 0.72; } 100% { transform: rotate(6deg) scale(1.08); opacity: 1; } }
  /* 多層景深玻璃感折射氣泡（左上高光月牙 + 青藍 Fresnel 邊 + 底部反光點 + 輕微變形） */
  .aq-ld-bubbles { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
  .aq-ld-bubbles span { position: absolute; bottom: -36px; border-radius: 50%; background: radial-gradient(circle at 30% 26%, rgba(255,255,255,0.95) 0%, rgba(224,249,255,0.48) 16%, rgba(125,211,252,0.08) 48%, rgba(8,47,73,0.18) 82%, rgba(186,242,255,0.52) 100%); box-shadow: inset -2px -3px 6px rgba(186,242,255,0.38), inset 2px 3px 5px rgba(255,255,255,0.42), 0 0 8px rgba(125,211,252,0.16); border: 1px solid rgba(224,249,255,0.45); animation: aqBubbleFloat 6.5s ease-in-out infinite; }
  .aq-ld-bubbles span::before { content: ''; position: absolute; bottom: 16%; right: 20%; width: 22%; height: 14%; border-radius: 50%; background: rgba(207,250,254,0.65); filter: blur(0.6px); transform: rotate(-28deg); }
  .aq-ld-bubbles span:nth-child(1) { left: 9%; width: 18px; height: 18px; animation-duration: 6.8s; animation-delay: -1.4s; }
  .aq-ld-bubbles span:nth-child(2) { left: 19%; width: 9px; height: 9px; animation-duration: 5.1s; animation-delay: -3.2s; filter: blur(0.8px); opacity: 0.72; }
  .aq-ld-bubbles span:nth-child(3) { left: 29%; width: 25px; height: 25px; animation-duration: 8.6s; animation-delay: -0.9s; filter: blur(0.4px); }
  .aq-ld-bubbles span:nth-child(4) { left: 41%; width: 11px; height: 11px; animation-duration: 5.7s; animation-delay: -4.1s; }
  .aq-ld-bubbles span:nth-child(5) { left: 53%; width: 8px; height: 8px; animation-duration: 4.8s; animation-delay: -2.0s; filter: blur(1.2px); opacity: 0.6; }
  .aq-ld-bubbles span:nth-child(6) { left: 64%; width: 22px; height: 22px; animation-duration: 7.9s; animation-delay: -2.7s; }
  .aq-ld-bubbles span:nth-child(7) { left: 74%; width: 12px; height: 12px; animation-duration: 6.1s; animation-delay: -0.4s; }
  .aq-ld-bubbles span:nth-child(8) { left: 82%; width: 28px; height: 28px; animation-duration: 9.2s; animation-delay: -5.1s; filter: blur(0.7px); }
  .aq-ld-bubbles span:nth-child(9) { left: 89%; width: 10px; height: 10px; animation-duration: 5.4s; animation-delay: -1.9s; }
  .aq-ld-bubbles span:nth-child(10) { left: 95%; width: 15px; height: 15px; animation-duration: 7.0s; animation-delay: -3.6s; filter: blur(1.1px); opacity: 0.68; }
  @keyframes aqBubbleFloat { 0% { transform: translateY(0) translateX(0) scale(1.04, 0.96); opacity: 0; } 10% { opacity: 0.9; } 35% { transform: translateY(-28vh) translateX(12px) scale(0.96, 1.04); } 65% { transform: translateY(-54vh) translateX(-10px) scale(1.03, 0.97); opacity: 0.82; } 100% { transform: translateY(-86vh) translateX(16px) scale(0.95, 1.05); opacity: 0; } }
  .aq-ld-card { position: relative; z-index: 2; display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 24px 32px; border-radius: 18px; background: rgba(6,16,28,0.62); border: 1px solid rgba(212,169,74,0.48); box-shadow: 0 20px 60px rgba(0,0,0,0.48), inset 0 1px 0 rgba(255,245,214,0.18); backdrop-filter: blur(8px); width: min(360px, 86%); text-align: center; }
  .aq-ld-crest { width: 58px; height: 58px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 28px; background: radial-gradient(circle at 35% 30%, rgba(253,230,138,0.28), rgba(14,116,144,0.22)); border: 2px solid rgba(212,169,74,0.72); box-shadow: 0 0 26px rgba(56,189,248,0.32), 0 0 14px rgba(250,204,21,0.22); animation: aqCrestPulse 2.4s ease-in-out infinite; }
  @keyframes aqCrestPulse { 0%, 100% { transform: scale(1); box-shadow: 0 0 20px rgba(56,189,248,0.28), 0 0 10px rgba(250,204,21,0.18); } 50% { transform: scale(1.06); box-shadow: 0 0 34px rgba(125,211,252,0.52), 0 0 18px rgba(250,204,21,0.38); } }
  .aq-ld-title { font-size: 16px; font-weight: 800; letter-spacing: 0.06em; color: #fde68a; text-shadow: 0 2px 10px rgba(0,0,0,0.45); }
  #aq-ld-status { font-size: 12px; color: #dbeafe; opacity: 0.92; min-height: 18px; }
  .aq-ld-bar { width: 100%; height: 8px; border-radius: 999px; background: rgba(15,23,42,0.85); border: 1px solid rgba(212,169,74,0.42); overflow: hidden; box-shadow: inset 0 1px 4px rgba(0,0,0,0.6); }
  #aq-ld-fill { width: 6%; height: 100%; border-radius: 999px; background: linear-gradient(90deg, #0ea5e9 0%, #67e8f9 55%, #fde68a 100%); box-shadow: 0 0 12px rgba(103,232,249,0.55); transition: width 0.28s ease; }
  #aq-ld-meta { font-size: 11px; color: #cbd5e1; letter-spacing: 0.02em; min-height: 16px; }
  .aq-portal-label { border-color: rgba(253,224,71,0.85); background: rgba(20,38,52,0.92); transition: transform 0.15s ease, box-shadow 0.2s ease, background 0.2s ease; }
  .aq-portal-label:hover, .aq-portal-label.near { background: rgba(14,88,112,0.96); box-shadow: 0 0 18px rgba(103,232,249,0.65), 0 0 6px rgba(253,224,71,0.55); }
  /* ── 統一載入卡片架構 ＋ 4 大世界專屬動態背景（絕不套用同一套泡泡）── */
  .arcade-veil { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; background: var(--av-bg, #071017); color: #f6ead4; z-index: 25; font-size: 14px; overflow: hidden; opacity: 1; transform: scale(1); transition: opacity 0.55s ease, transform 0.55s ease; }
  .arcade-veil.av-done { opacity: 0; transform: scale(1.03); pointer-events: none; }
  .av-card { position: relative; z-index: 2; display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 24px 32px; border-radius: 18px; background: rgba(6,16,28,0.62); border: 1px solid var(--av-border, rgba(212,169,74,0.48)); box-shadow: 0 20px 60px rgba(0,0,0,0.48), inset 0 1px 0 rgba(255,245,214,0.16); backdrop-filter: blur(8px); width: min(360px, 86%); text-align: center; }
  .av-crest { width: 58px; height: 58px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 28px; background: radial-gradient(circle at 35% 30%, var(--av-ray2, rgba(253,230,138,0.28)), var(--av-ray1, rgba(14,116,144,0.22))); border: 2px solid var(--av-border, rgba(212,169,74,0.72)); box-shadow: 0 0 26px var(--av-glow, rgba(56,189,248,0.32)); animation: aqCrestPulse 2.4s ease-in-out infinite; }
  .av-title { font-size: 16px; font-weight: 800; letter-spacing: 0.06em; color: var(--av-title, #fde68a); text-shadow: 0 2px 10px rgba(0,0,0,0.45); }
  .av-status { font-size: 12px; color: #dbeafe; opacity: 0.92; min-height: 18px; }
  .av-bar { width: 100%; height: 8px; border-radius: 999px; background: rgba(15,23,42,0.85); border: 1px solid var(--av-border, rgba(212,169,74,0.42)); overflow: hidden; box-shadow: inset 0 1px 4px rgba(0,0,0,0.6); }
  .av-fill { width: 8%; height: 100%; border-radius: 999px; background: var(--av-bar, linear-gradient(90deg, #0ea5e9 0%, #67e8f9 55%, #fde68a 100%)); box-shadow: 0 0 12px var(--av-glow, rgba(103,232,249,0.55)); transition: width 0.28s ease; }
  .av-meta { font-size: 11px; color: #cbd5e1; letter-spacing: 0.02em; min-height: 16px; }
  /* 1. 幸運群島：晴空海風、金色太陽暈、飄浮雲層與暖金微光花粉 */
  .av-island { --av-bg: linear-gradient(180deg, #1b6b8f 0%, #2b8ca0 42%, #155c57 74%, #0d3a39 100%); --av-ray1: rgba(52,211,153,0.18); --av-ray2: rgba(253,224,71,0.22); --av-border: rgba(234,179,8,0.58); --av-title: #fef08a; --av-bar: linear-gradient(90deg, #10b981 0%, #34d399 50%, #fde047 100%); --av-glow: rgba(253,224,71,0.38); }
  .av-isl-sun { position: absolute; top: -10%; right: 12%; width: 320px; height: 320px; border-radius: 50%; background: radial-gradient(circle, rgba(255,250,214,0.65) 0%, rgba(253,224,71,0.24) 38%, transparent 72%); filter: blur(10px); pointer-events: none; animation: islSunPulse 5.5s ease-in-out infinite alternate; }
  @keyframes islSunPulse { 0% { transform: scale(0.95); opacity: 0.78; } 100% { transform: scale(1.08); opacity: 1; } }
  .av-isl-clouds { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
  .av-isl-clouds span { position: absolute; border-radius: 999px; background: radial-gradient(ellipse at 50% 60%, rgba(255,253,245,0.42), rgba(255,253,245,0.08) 72%, transparent 100%); filter: blur(14px); animation: islCloudDrift 26s linear infinite; }
  .av-isl-clouds span:nth-child(1) { top: 14%; left: -24%; width: 340px; height: 96px; animation-duration: 28s; }
  .av-isl-clouds span:nth-child(2) { top: 34%; left: -18%; width: 260px; height: 74px; animation-duration: 34s; animation-delay: -12s; }
  .av-isl-clouds span:nth-child(3) { top: 62%; left: -22%; width: 420px; height: 84px; animation-duration: 30s; animation-delay: -6s; opacity: 0.6; }
  @keyframes islCloudDrift { 0% { transform: translateX(0); } 100% { transform: translateX(150vw); } }
  .av-isl-motes { position: absolute; inset: 0; pointer-events: none; }
  .av-isl-motes span { position: absolute; width: 5px; height: 5px; border-radius: 50%; background: #fef08a; box-shadow: 0 0 10px rgba(254,240,138,0.9); animation: islMoteDrift 7s ease-in-out infinite; }
  .av-isl-motes span:nth-child(1) { left: 16%; top: 72%; animation-delay: -0.5s; }
  .av-isl-motes span:nth-child(2) { left: 32%; top: 48%; animation-delay: -2.1s; }
  .av-isl-motes span:nth-child(3) { left: 68%; top: 64%; animation-delay: -3.4s; }
  .av-isl-motes span:nth-child(4) { left: 82%; top: 38%; animation-delay: -1.6s; }
  .av-isl-motes span:nth-child(5) { left: 52%; top: 78%; animation-delay: -4.2s; }
  @keyframes islMoteDrift { 0%, 100% { transform: translate(0, 0) scale(0.7); opacity: 0.2; } 50% { transform: translate(22px, -36px) scale(1.25); opacity: 0.95; } }
  /* 2. 城市競速 GT3：暗夜賽道透視網格 + 高速尾燈／頭燈流光線 */
  .av-race { --av-bg: radial-gradient(ellipse at 50% 60%, #2a1219 0%, #10131c 56%, #05070c 100%); --av-ray1: rgba(248,113,113,0.18); --av-ray2: rgba(251,191,36,0.15); --av-border: rgba(248,113,113,0.56); --av-title: #fde68a; --av-bar: linear-gradient(90deg, #dc2626 0%, #f97316 55%, #facc15 100%); --av-glow: rgba(248,113,113,0.45); }
  .av-race-grid { position: absolute; left: -20%; right: -20%; bottom: -8%; height: 52%; pointer-events: none; background: linear-gradient(90deg, rgba(248,113,113,0.14) 1px, transparent 1px), linear-gradient(0deg, rgba(251,191,36,0.16) 1px, transparent 1px); background-size: 64px 36px; transform: perspective(360px) rotateX(68deg); transform-origin: center bottom; mask-image: linear-gradient(180deg, transparent 0%, rgba(0,0,0,0.85) 65%); -webkit-mask-image: linear-gradient(180deg, transparent 0%, rgba(0,0,0,0.85) 65%); animation: raceGridMove 1.1s linear infinite; }
  @keyframes raceGridMove { 0% { background-position: 0 0; } 100% { background-position: 0 36px; } }
  .av-race-streaks { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
  .av-race-streaks span { position: absolute; left: -40%; height: 3px; border-radius: 999px; filter: blur(1px); animation: raceStreak 1.9s linear infinite; }
  .av-race-streaks span:nth-child(1) { top: 18%; width: 220px; background: linear-gradient(90deg, transparent, #ef4444, #fde68a); animation-duration: 1.7s; animation-delay: -0.3s; }
  .av-race-streaks span:nth-child(2) { top: 32%; width: 300px; background: linear-gradient(90deg, transparent, #f97316, #fff); animation-duration: 2.2s; animation-delay: -1.1s; }
  .av-race-streaks span:nth-child(3) { top: 52%; width: 260px; background: linear-gradient(90deg, transparent, #ef4444, #fca5a5); animation-duration: 1.5s; animation-delay: -0.8s; }
  .av-race-streaks span:nth-child(4) { top: 68%; width: 340px; background: linear-gradient(90deg, transparent, #38bdf8, #e0f2fe); animation-duration: 2.4s; animation-delay: -1.6s; }
  .av-race-streaks span:nth-child(5) { top: 82%; width: 200px; background: linear-gradient(90deg, transparent, #facc15, #fff); animation-duration: 1.6s; animation-delay: -0.5s; }
  .av-race-streaks span:nth-child(6) { top: 44%; width: 180px; background: linear-gradient(90deg, transparent, #dc2626, #fbbf24); animation-duration: 2.0s; animation-delay: -1.4s; }
  @keyframes raceStreak { 0% { transform: translateX(0); opacity: 0; } 18% { opacity: 0.92; } 82% { opacity: 0.85; } 100% { transform: translateX(180vw); opacity: 0; } }
  /* 3. 方塊 Effect · Synesthesia：星際極光、緩慢旋轉稜鏡方塊與音畫頻譜條 */
  .av-tetris { --av-bg: radial-gradient(ellipse at 30% 20%, #312e81 0%, #0e1630 48%, #040711 100%); --av-ray1: rgba(34,211,238,0.18); --av-ray2: rgba(192,132,252,0.18); --av-border: rgba(56,189,248,0.56); --av-title: #bae6fd; --av-bar: linear-gradient(90deg, #2563eb 0%, #22d3ee 52%, #c084fc 100%); --av-glow: rgba(34,211,238,0.48); }
  .av-tet-shards { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
  .av-tet-shards span { position: absolute; border-radius: 6px; border: 1.5px solid rgba(103,232,249,0.5); background: linear-gradient(135deg, rgba(34,211,238,0.14), rgba(192,132,252,0.10)); box-shadow: 0 0 18px rgba(34,211,238,0.22); animation: tetShardSpin 12s linear infinite; }
  .av-tet-shards span:nth-child(1) { left: 10%; top: 18%; width: 38px; height: 38px; animation-duration: 14s; }
  .av-tet-shards span:nth-child(2) { left: 82%; top: 22%; width: 48px; height: 48px; border-color: rgba(192,132,252,0.52); animation-duration: 18s; animation-direction: reverse; }
  .av-tet-shards span:nth-child(3) { left: 22%; top: 68%; width: 28px; height: 28px; animation-duration: 11s; animation-delay: -3s; }
  .av-tet-shards span:nth-child(4) { left: 74%; top: 64%; width: 34px; height: 34px; border-color: rgba(129,140,248,0.55); animation-duration: 15s; animation-delay: -6s; }
  .av-tet-shards span:nth-child(5) { left: 48%; top: 10%; width: 26px; height: 26px; animation-duration: 13s; animation-delay: -2s; }
  .av-tet-shards span:nth-child(6) { left: 58%; top: 76%; width: 42px; height: 42px; border-color: rgba(56,189,248,0.45); animation-duration: 17s; animation-delay: -8s; }
  @keyframes tetShardSpin { 0% { transform: rotate(0deg) translateY(0); } 50% { transform: rotate(180deg) translateY(-16px); } 100% { transform: rotate(360deg) translateY(0); } }
  .av-tet-eq { position: absolute; bottom: 0; left: 50%; transform: translateX(-50%); display: flex; align-items: flex-end; gap: 10px; height: 78px; padding: 0 24px; pointer-events: none; opacity: 0.48; }
  .av-tet-eq span { width: 10px; border-radius: 4px 4px 0 0; background: linear-gradient(180deg, #67e8f9, #6366f1 65%, transparent); animation: tetEqPulse 1.1s ease-in-out infinite alternate; }
  .av-tet-eq span:nth-child(2n) { background: linear-gradient(180deg, #d8b4fe, #22d3ee 65%, transparent); animation-duration: 0.85s; }
  .av-tet-eq span:nth-child(1) { height: 24px; animation-delay: -0.1s; }
  .av-tet-eq span:nth-child(2) { height: 48px; animation-delay: -0.4s; }
  .av-tet-eq span:nth-child(3) { height: 34px; animation-delay: -0.7s; }
  .av-tet-eq span:nth-child(4) { height: 62px; animation-delay: -0.2s; }
  .av-tet-eq span:nth-child(5) { height: 44px; animation-delay: -0.9s; }
  .av-tet-eq span:nth-child(6) { height: 70px; animation-delay: -0.5s; }
  .av-tet-eq span:nth-child(7) { height: 52px; animation-delay: -0.3s; }
  .av-tet-eq span:nth-child(8) { height: 36px; animation-delay: -0.8s; }
  .av-tet-eq span:nth-child(9) { height: 58px; animation-delay: -0.6s; }
  .av-tet-eq span:nth-child(10) { height: 30px; animation-delay: -0.25s; }
  .av-tet-eq span:nth-child(11) { height: 46px; animation-delay: -0.55s; }
  .av-tet-eq span:nth-child(12) { height: 28px; animation-delay: -0.95s; }
  @keyframes tetEqPulse { 0% { transform: scaleY(0.32); } 100% { transform: scaleY(1); } }
  /* 4. 鋼鐵突擊 IRON SQUAD：戰術掃描線、雷達掃描圈與斜飛戰場火星 */
  .av-metal { --av-bg: radial-gradient(ellipse at 50% 45%, #322a1b 0%, #171a20 55%, #080a0d 100%); --av-ray1: rgba(251,191,36,0.16); --av-ray2: rgba(249,115,22,0.15); --av-border: rgba(245,158,11,0.58); --av-title: #fde047; --av-bar: linear-gradient(90deg, #b45309 0%, #f59e0b 55%, #fef08a 100%); --av-glow: rgba(245,158,11,0.45); }
  .av-metal-grid { position: absolute; inset: 0; pointer-events: none; background: repeating-linear-gradient(0deg, rgba(245,158,11,0.05) 0 1px, transparent 1px 28px), repeating-linear-gradient(90deg, rgba(245,158,11,0.04) 0 1px, transparent 1px 28px); }
  .av-metal-radar { position: absolute; width: 420px; height: 420px; border-radius: 50%; border: 1px solid rgba(251,191,36,0.22); box-shadow: inset 0 0 0 58px transparent, inset 0 0 0 59px rgba(251,191,36,0.14), inset 0 0 0 116px transparent, inset 0 0 0 117px rgba(251,191,36,0.10); background: conic-gradient(from 0deg, rgba(245,158,11,0.22) 0deg, transparent 58deg, transparent 360deg); pointer-events: none; animation: metalRadarSpin 4.2s linear infinite; }
  @keyframes metalRadarSpin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
  .av-metal-sparks { position: absolute; inset: 0; pointer-events: none; overflow: hidden; }
  .av-metal-sparks span { position: absolute; bottom: -10px; width: 4px; height: 4px; border-radius: 50%; background: #fde047; box-shadow: 0 0 8px #f97316, 0 0 14px #ef4444; animation: metalSparkRise 3.2s linear infinite; }
  .av-metal-sparks span:nth-child(1) { left: 14%; animation-duration: 2.8s; animation-delay: -0.4s; }
  .av-metal-sparks span:nth-child(2) { left: 26%; animation-duration: 3.4s; animation-delay: -1.8s; }
  .av-metal-sparks span:nth-child(3) { left: 39%; animation-duration: 2.6s; animation-delay: -0.9s; }
  .av-metal-sparks span:nth-child(4) { left: 54%; animation-duration: 3.1s; animation-delay: -2.2s; }
  .av-metal-sparks span:nth-child(5) { left: 66%; animation-duration: 2.9s; animation-delay: -1.2s; }
  .av-metal-sparks span:nth-child(6) { left: 77%; animation-duration: 3.6s; animation-delay: -0.6s; }
  .av-metal-sparks span:nth-child(7) { left: 86%; animation-duration: 2.5s; animation-delay: -1.5s; }
  .av-metal-sparks span:nth-child(8) { left: 46%; animation-duration: 3.3s; animation-delay: -2.7s; }
  @keyframes metalSparkRise { 0% { transform: translate(0, 0) scale(1); opacity: 0; } 15% { opacity: 1; } 100% { transform: translate(65px, -78vh) scale(0.35); opacity: 0; } }
  .aq-hud-top { position: absolute; top: 10px; left: 10px; right: 10px; display: flex; align-items: center; justify-content: space-between; gap: 8px; z-index: 10; pointer-events: none; flex-wrap: wrap; }
  .aq-pill { pointer-events: auto; display: inline-flex; align-items: center; gap: 8px; background: rgba(7,16,23,0.72); border: 1px solid rgba(125,211,252,0.28); color: #e0f2fe; padding: 6px 12px; border-radius: 999px; font-size: 12px; font-weight: 600; }
  .aq-hud-bot { position: absolute; bottom: calc(10px + env(safe-area-inset-bottom, 0px)); left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 5px; padding: 5px 8px; background: rgba(7,16,23,0.82); border: 1px solid rgba(125,211,252,0.28); border-radius: 999px; z-index: 10; max-width: calc(100% - 16px); flex-wrap: nowrap; overflow-x: auto; justify-content: center; }
  .aq-hud-bot .btn.sm { white-space: nowrap; padding: 5px 9px; font-size: 12px; }
  .aq-pulse { box-shadow: 0 0 0 2px rgba(253,224,71,0.55); }
  #aq-drawer { position: absolute; top: 52px; right: 10px; bottom: calc(62px + env(safe-area-inset-bottom, 0px)); width: min(330px, calc(100% - 20px)); background: rgba(8,18,28,0.94); border: 1px solid rgba(125,211,252,0.3); border-radius: 14px; z-index: 15; display: flex; flex-direction: column; overflow: hidden; color: #e2e8f0; }
  #aq-drawer.hidden { display: none; }
  .aq-drawer-hd { display: flex; align-items: center; gap: 4px; padding: 8px; border-bottom: 1px solid rgba(148,163,184,0.2); flex-wrap: wrap; }
  #aq-drawer-body { flex: 1; overflow-y: auto; padding: 10px; display: flex; flex-direction: column; gap: 6px; }
  .aq-sec-title { font-size: 11px; font-weight: 700; color: #7dd3fc; margin-bottom: 4px; }
  .aq-list { display: flex; flex-direction: column; gap: 6px; }
  .aq-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 7px 9px; border-radius: 10px; background: rgba(255,255,255,0.05); border: 1px solid rgba(148,163,184,0.16); font-size: 12px; }
  .aq-row-btns { display: flex; gap: 6px; flex-wrap: wrap; }
  .aq-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
  .aq-card { display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 8px 6px; border-radius: 10px; background: rgba(255,255,255,0.06); border: 1px solid rgba(125,211,252,0.2); color: #f8fafc; cursor: pointer; font-size: 12px; }
  .aq-card:hover { background: rgba(56,189,248,0.16); }
  .aq-card.locked { opacity: 0.45; cursor: default; }
  #aq-wrap.aq-zen .aq-hud-top, #aq-wrap.aq-zen .aq-hud-bot .aq-nonzen { display: none; }
  #aq-wrap.aq-zen .aq-hud-bot { background: rgba(7,16,23,0.42); border-color: rgba(255,255,255,0.16); }
  #aq-hall-labels { position: absolute; inset: 0; pointer-events: none; overflow: hidden; z-index: 9; }
  .aq-hall-label { position: absolute; top: 0; left: 0; display: none; flex-direction: column; align-items: center; gap: 1px; padding: 4px 10px; border-radius: 999px; background: rgba(42,31,20,0.86); border: 1px solid rgba(212,169,74,0.65); color: #fdf6e7; font-size: 11px; line-height: 1.25; cursor: pointer; pointer-events: auto; white-space: nowrap; box-shadow: 0 3px 10px rgba(0,0,0,0.35); }
  .aq-hall-label b { font-size: 11px; color: #fde68a; }
  .aq-hall-label span { font-size: 10px; color: #e7dac2; }
  .aq-hall-label.me { background: rgba(82,56,18,0.94); border-color: #fde047; box-shadow: 0 0 12px rgba(250,204,21,0.45); }
  .aq-hall-label.empty { pointer-events: none; opacity: 0.62; border-style: dashed; }
  .aq-player-tag { position: absolute; top: 0; left: 0; display: none; padding: 2px 8px; border-radius: 999px; background: rgba(15,23,42,0.8); border: 1px solid rgba(255,255,255,0.28); color: #f8fafc; font-size: 11px; font-weight: 600; white-space: nowrap; pointer-events: none; }
  .aq-chat-bubble { position: absolute; top: 0; left: 0; display: none; max-width: 180px; padding: 4px 10px; border-radius: 12px; background: rgba(255,252,244,0.96); border: 1px solid rgba(180,148,88,0.65); color: #1e293b; font-size: 12px; font-weight: 600; white-space: nowrap; pointer-events: none; box-shadow: 0 4px 12px rgba(0,0,0,0.25); }
  #aq-hall-bar { position: absolute; left: 50%; transform: translateX(-50%); bottom: calc(10px + env(safe-area-inset-bottom, 0px)); z-index: 12; display: flex; align-items: center; gap: 6px; padding: 6px 10px; border-radius: 999px; background: rgba(36,26,18,0.84); border: 1px solid rgba(212,169,74,0.52); color: #f6ead4; font-size: 12px; max-width: calc(100% - 20px); flex-wrap: nowrap; white-space: nowrap; overflow-x: auto; }
  #aq-hall-bar.hidden, .aq-hud-bot.hidden, #aq-back-hall-btn.hidden { display: none; }
  #aq-wrap.aq-readonly .aq-owner-only { display: none; }
  @media (pointer: coarse) {
    .aq-hud-bot .btn.sm, #aq-hall-bar .btn.sm, #aq-back-hall-btn { min-height: 44px; min-width: 44px; display: inline-flex; align-items: center; justify-content: center; }
    #aq-drawer { bottom: calc(74px + env(safe-area-inset-bottom, 0px)); }
  }
  /* ── 🪢 節奏拔河（1v1 節奏＋卡牌） ── */
  .tug-stage{position:relative;overflow:hidden;border-radius:14px;background:radial-gradient(ellipse at 50% 20%,#1b2f4a 0%,#101c2c 70%);border:1px solid rgba(255,255,255,.16);box-shadow:inset 0 0 0 1px rgba(255,255,255,.06),0 18px 46px rgba(0,0,0,.6);padding:0;margin-top:4px;min-height:440px;height:min(68vh,620px);touch-action:none;user-select:none;-webkit-user-select:none}
  .tug-3d-on #tug-cards,.boss-3d-on #boss-cards{display:none}
  .ftk-action-bar{position:absolute;left:10px;right:10px;bottom:10px;display:flex;align-items:center;justify-content:space-between;gap:10px;padding:7px 12px;border-radius:12px;background:rgba(8,14,24,.78);border:1px solid rgba(255,255,255,.16);backdrop-filter:blur(8px);z-index:10;pointer-events:auto;flex-wrap:wrap}
  .ftk-sel-info{display:flex;flex-direction:column;gap:3px;min-width:160px;flex:1}
  .ftk-sel-title{display:flex;align-items:center;gap:6px;font-size:12.5px;font-weight:800;color:#fff;flex-wrap:wrap}
  .ftk-sel-acc{font-size:11px;font-weight:700;color:#9ed0ff}
  .ftk-sel-desc{font-size:10.5px;color:#b8c7d9;line-height:1.2}
  .ftk-slot-row{display:flex;gap:4px;align-items:center}
  .ftk-slot{width:18px;height:18px;border-radius:5px;border:1px solid rgba(255,255,255,.28);background:rgba(255,255,255,.1);display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:900;color:#d6e4f2}
  .ftk-slot.focus{background:linear-gradient(180deg,#ffe066,#f59f00);border-color:#fff3bf;color:#3d2400;box-shadow:0 0 8px rgba(255,209,102,.75)}
  .ftk-focus-ctrl{display:flex;align-items:center;gap:6px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.14);border-radius:10px;padding:4px 8px}
  .ftk-focus-btn{width:26px;height:26px;border-radius:7px;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.1);color:#fff;font-size:15px;font-weight:900;cursor:pointer;line-height:1;display:flex;align-items:center;justify-content:center}
  .ftk-focus-btn:not(:disabled):hover{background:rgba(255,209,102,.28);border-color:#ffd166}
  .ftk-focus-btn:disabled{opacity:.35;cursor:not-allowed}
  .ftk-focus-lbl{font-size:12px;font-weight:800;color:#ffe066;min-width:68px;text-align:center;white-space:nowrap}
  .ftk-lock-wrap{display:flex;align-items:center;gap:8px}
  .ftk-timer{font-size:12px;font-weight:800;color:#ffd166;background:rgba(255,209,102,.12);border:1px solid rgba(255,209,102,.32);border-radius:8px;padding:4px 8px;min-width:44px;text-align:center}
  .ftk-lock-btn{padding:7px 14px;border-radius:10px;border:1px solid rgba(255,214,102,.7);background:linear-gradient(180deg,#ffca3a,#f59f00);color:#2b1900;font-size:12.5px;font-weight:900;cursor:pointer;white-space:nowrap;box-shadow:0 4px 14px rgba(245,159,0,.35);transition:transform .08s,opacity .15s}
  .ftk-lock-btn:not(:disabled):hover{filter:brightness(1.06)}
  .ftk-lock-btn:not(:disabled):active{transform:scale(.96)}
  .ftk-lock-btn:disabled{opacity:.5;cursor:not-allowed;box-shadow:none}
  .boss-intent-banner{margin-top:5px;font-size:11.5px;font-weight:800;padding:4px 9px;border-radius:8px;background:rgba(15,8,22,.78);border:1px solid rgba(255,209,102,.42);color:#ffe066;display:inline-flex;align-items:center;gap:4px;max-width:260px}
  .boss-intent-banner.slam{border-color:rgba(255,107,107,.75);color:#ff8787;background:rgba(50,12,16,.85)}
  .boss-intent-banner.shield{border-color:rgba(127,212,255,.75);color:#91d5ff;background:rgba(12,26,44,.85)}
  .boss-intent-banner.rage{border-color:rgba(255,146,43,.8);color:#ffc078;background:rgba(48,20,8,.85)}
  .tug-lock-badge{display:inline-block;margin-left:4px;font-size:10px;padding:1px 5px;border-radius:5px;background:rgba(79,192,141,.28);border:1px solid rgba(79,192,141,.65);color:#9ef0c8;font-weight:800}
  #tug-cv{width:100%;height:100%;display:block}
  .tug-hud{position:absolute;top:8px;left:8px;right:8px;display:flex;justify-content:space-between;align-items:flex-start;pointer-events:none;z-index:5}
  .tug-hud-side{background:rgba(6,12,20,.55);border:1px solid rgba(255,255,255,.12);border-radius:10px;padding:6px 10px;min-width:118px;backdrop-filter:blur(4px)}
  .tug-hud-a .tug-team-name{color:#ff8d7a;font-weight:800;font-size:12px}
  .tug-hud-b .tug-team-name{color:#7fc4ff;font-weight:800;font-size:12px;text-align:right}
  .tug-team-score{font-size:24px;font-weight:900;color:#fff;line-height:1.05}
  .tug-hud-b .tug-team-score{text-align:right}
  .tug-energy{display:flex;gap:2px;margin-top:4px}
  .tug-hud-b .tug-energy{justify-content:flex-end}
  .tug-pip{width:8px;height:8px;border-radius:2px;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.1)}
  .tug-pip.on{background:linear-gradient(180deg,#ffe066,#ffb340);border-color:#ffd166;box-shadow:0 0 6px rgba(255,190,80,.6)}
  .tug-hud-center{display:flex;flex-direction:column;align-items:center;gap:2px;flex:1}
  .tug-callout{font-size:12px;font-weight:700;color:#ffd166;opacity:0;transform:translateY(4px);transition:opacity .25s,transform .25s;max-width:60%;text-align:center;text-shadow:0 1px 4px rgba(0,0,0,.7)}
  .tug-callout.show{opacity:1;transform:translateY(0)}
  .tug-callout-dim{color:#c9d4e0}
  .tug-quality{font-size:30px;font-weight:900;letter-spacing:2px;opacity:0;transform:scale(.7);transition:opacity .18s,transform .18s;text-shadow:0 2px 10px rgba(0,0,0,.65)}
  .tug-quality-show{opacity:1;transform:scale(1)}
  .tug-q-perfect{color:#ffe066}
  .tug-q-good{color:#7fd4ff}
  .tug-q-miss{color:#ff5d5d}
  .tug-countdown{position:absolute;top:38%;left:0;right:0;text-align:center;font-size:64px;font-weight:900;color:#fff;opacity:.92;text-shadow:0 3px 18px rgba(0,0,0,.7);pointer-events:none;z-index:6}
  .tug-mybar{display:flex;align-items:center;gap:8px;margin-top:8px}
  .tug-mybar .tug-energy{flex:0 1 auto}
  .tug-streak{font-size:12px;font-weight:800;color:#ffb340}
  .tug-cards{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
  .tug-card{display:flex;flex-direction:column;align-items:center;gap:1px;padding:6px 8px;border-radius:10px;border:1px solid rgba(255,255,255,.16);background:linear-gradient(180deg,rgba(255,255,255,.09),rgba(255,255,255,.03));color:#e8eef5;cursor:pointer;min-width:58px;transition:transform .08s,border-color .15s,box-shadow .15s}
  .tug-card:not(:disabled):hover{border-color:rgba(255,209,102,.65);box-shadow:0 0 10px rgba(255,190,80,.25)}
  .tug-card:not(:disabled):active{transform:scale(.95)}
  .tug-card:disabled{opacity:.38;cursor:not-allowed}
  .tug-card-emoji{font-size:18px;line-height:1.1}
  .tug-card-name{font-size:11px;font-weight:800}
  .tug-card-cost{font-size:10px;color:#ffd166;font-weight:700}
  .tug-result{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(5,10,18,.72);z-index:20;backdrop-filter:blur(3px)}
  .tug-result.hidden{display:none}
  .tug-res-card{background:linear-gradient(180deg,#101c2e,#0a121f);border:1px solid rgba(255,255,255,.16);border-radius:14px;padding:18px 22px;max-width:340px;width:86%;text-align:center;box-shadow:0 18px 50px rgba(0,0,0,.6)}
  .tug-res-title{font-size:20px;font-weight:900;margin-bottom:6px}
  .tug-res-score{font-size:15px;font-weight:800;color:#ffd166;margin-bottom:8px}
  .tug-res-row{font-size:12.5px;color:#c9d4e0;padding:2px 0}
  .tug-res-actions{display:flex;gap:8px;justify-content:center;margin-top:12px}
  @media (max-width:640px){
    .tug-stage{min-height:300px;height:46vh}
    .tug-quality{font-size:24px}
    .tug-countdown{font-size:48px}
    .tug-hud-side{min-width:96px;padding:5px 8px}
  }

  /* ── Boss 對決（合作節奏拔河） ── */
  .boss-stage{position:relative;overflow:hidden;border-radius:14px;background:radial-gradient(ellipse at 50% 18%,#2b1a2e 0%,#120c1a 72%);border:1px solid rgba(255,255,255,.16);box-shadow:inset 0 0 0 1px rgba(255,255,255,.06),0 18px 46px rgba(0,0,0,.6);padding:0;margin-top:4px;min-height:440px;height:min(68vh,620px);touch-action:none;user-select:none;-webkit-user-select:none}
  #boss-cv{width:100%;height:100%;display:block}
  .boss-hud{position:absolute;top:8px;left:8px;right:8px;display:flex;justify-content:space-between;align-items:flex-start;pointer-events:none;z-index:5}
  .boss-hp-wrap{background:rgba(10,6,14,.6);border:1px solid rgba(255,255,255,.14);border-radius:10px;padding:6px 10px;min-width:170px;backdrop-filter:blur(4px)}
  .boss-hp-name{font-size:11px;font-weight:800;color:#ff8d7a;margin-bottom:3px}
  .boss-hp-bar{position:relative;height:14px;border-radius:7px;background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.18);overflow:hidden}
  .boss-hp-fill{position:absolute;left:0;top:0;bottom:0;width:100%;border-radius:6px;background:linear-gradient(90deg,#ff5d5d,#ff9d4d);transition:width .3s}
  .boss-hp-txt{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:800;color:#fff;text-shadow:0 1px 2px rgba(0,0,0,.8)}
  .boss-ability{margin-top:5px;font-size:12px;font-weight:800;padding:3px 9px;border-radius:8px;background:rgba(10,6,14,.6);border:1px solid rgba(255,255,255,.16);color:#ffd166;display:inline-block;opacity:0;transition:opacity .2s}
  .boss-ability.show{opacity:1}
  .boss-ability.rage{color:#ff6b6b;border-color:rgba(255,107,107,.5)}
  .boss-ability.shield{color:#7fd4ff;border-color:rgba(127,212,255,.5)}
  .boss-hud-center{display:flex;flex-direction:column;align-items:center;gap:2px;flex:1}
  .boss-callout{font-size:12px;font-weight:700;color:#ffd166;opacity:0;transform:translateY(4px);transition:opacity .25s,transform .25s;max-width:52%;text-align:center;text-shadow:0 1px 4px rgba(0,0,0,.7)}
  .boss-callout.show{opacity:1;transform:translateY(0)}
  .boss-callout-dim{color:#c9d4e0}
  .boss-quality{font-size:30px;font-weight:900;letter-spacing:2px;opacity:0;transform:scale(.7);transition:opacity .18s,transform .18s;text-shadow:0 2px 10px rgba(0,0,0,.65)}
  .boss-quality-show{opacity:1;transform:scale(1)}
  .boss-q-perfect{color:#ffe066}
  .boss-q-good{color:#7fd4ff}
  .boss-q-miss{color:#ff5d5d}
  .boss-countdown{position:absolute;top:36%;left:0;right:0;text-align:center;font-size:64px;font-weight:900;color:#fff;opacity:.92;text-shadow:0 3px 18px rgba(0,0,0,.7);pointer-events:none;z-index:6}
  .boss-hud-right{display:flex;flex-direction:column;align-items:flex-end;background:rgba(10,6,14,.55);border:1px solid rgba(255,255,255,.12);border-radius:10px;padding:6px 10px;min-width:84px;backdrop-filter:blur(4px)}
  .boss-flag-lbl{font-size:10px;font-weight:700;color:#9aa7b8}
  .boss-flag-val{font-size:22px;font-weight:900;color:#fff;line-height:1.1}
  .boss-flag-val.up{color:#7fe0a0}
  .boss-flag-val.down{color:#ff7a7a}
  .boss-mybar{display:flex;align-items:center;gap:8px;margin-top:8px}
  .boss-energy{display:flex;gap:2px}
  .boss-pip{width:8px;height:8px;border-radius:2px;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.1)}
  .boss-pip.on{background:linear-gradient(180deg,#ffe066,#ffb340);border-color:#ffd166;box-shadow:0 0 6px rgba(255,190,80,.6)}
  .boss-streak{font-size:12px;font-weight:800;color:#ffb340}
  .boss-team{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
  .boss-mate{display:flex;align-items:center;gap:5px;padding:4px 9px;border-radius:9px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);font-size:11.5px;font-weight:700;color:#dfe7f0}
  .boss-mate.me{border-color:rgba(255,209,102,.6);color:#ffe066}
  .boss-mate .boss-mate-e{font-size:10px;color:#9aa7b8;font-weight:800}
  .boss-mate.stunned{border-color:rgba(255,120,120,.6);color:#ff9d9d}
  .boss-cards{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
  .boss-card{display:flex;flex-direction:column;align-items:center;gap:1px;padding:6px 9px;border-radius:10px;border:1px solid rgba(255,255,255,.16);background:linear-gradient(180deg,rgba(255,255,255,.09),rgba(255,255,255,.03));color:#e8eef5;cursor:pointer;min-width:60px;transition:transform .08s,border-color .15s,box-shadow .15s}
  .boss-card:not(:disabled):hover{border-color:rgba(255,140,90,.65);box-shadow:0 0 10px rgba(255,150,90,.25)}
  .boss-card:not(:disabled):active{transform:scale(.95)}
  .boss-card:disabled{opacity:.38;cursor:not-allowed}
  .boss-card-emoji{font-size:18px;line-height:1.1}
  .boss-card-name{font-size:11px;font-weight:800}
  .boss-card-cost{font-size:10px;color:#ffd166;font-weight:700}
  .boss-result{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(8,5,12,.74);z-index:20;backdrop-filter:blur(3px)}
  .boss-result.hidden{display:none}
  .boss-res-card{background:linear-gradient(180deg,#171022,#0c0814);border:1px solid rgba(255,255,255,.16);border-radius:14px;padding:18px 22px;max-width:360px;width:86%;text-align:center;box-shadow:0 18px 50px rgba(0,0,0,.6)}
  .boss-res-title{font-size:20px;font-weight:900;margin-bottom:6px}
  .boss-res-score{font-size:14px;font-weight:800;color:#ffd166;margin-bottom:8px}
  .boss-res-row{font-size:12.5px;color:#c9d4e0;padding:2px 0}
  .boss-res-actions{display:flex;gap:8px;justify-content:center;margin-top:12px}
  @media (max-width:640px){
    .boss-stage{min-height:300px;height:46vh}
    .boss-quality{font-size:24px}
    .boss-countdown{font-size:48px}
    .boss-hp-wrap{min-width:130px}
  }

  /* ── 鋼鐵突擊 IRON SQUAD 樣式（桌機寬版＋手機多點觸控） ── */
  #p-metal.card{background:#0b0f17;color:#e2e8f0;border-color:#1e293b}
  #p-metal .btn{background:#151c28;color:#e2e8f0;border-color:#263142}
  #p-metal .btn.pri{background:#d97706;color:#fff;border-color:#f59e0b}
  #p-metal .hist{background:#111722;border-color:#1e293b;color:#cbd5e1}
  #p-metal .muted{color:#94a3b8}
  .metal-stage{position:relative;width:100%;aspect-ratio:16/9;background:#090d16;border:2px solid #334155;border-radius:10px;overflow:hidden;user-select:none;-webkit-user-select:none}
  .metal-result{position:absolute;inset:0;z-index:3;display:flex;align-items:center;justify-content:center;padding:10px;background:radial-gradient(circle at 50% 35%,rgba(15,23,42,.72),rgba(2,6,23,.9));backdrop-filter:blur(3px);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;color:#e2e8f0;overflow:auto}
  .metal-result.hidden{display:none}
  .metal-blur-hint{position:absolute;top:10px;left:50%;transform:translateX(-50%);z-index:4;background:rgba(15,23,42,.92);border:1px solid #f59e0b;color:#fde68a;font-size:12px;font-weight:700;padding:5px 12px;border-radius:999px;pointer-events:none;white-space:nowrap;box-shadow:0 4px 16px rgba(0,0,0,.45)}
  .metal-blur-hint.hidden{display:none}
  .tet-cfg-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:4px 0 6px;padding:6px 10px;background:rgba(15,23,42,.06);border:1px solid rgba(148,163,184,.35);border-radius:8px;font-size:12px}
  .tet-cfg-bar.hidden{display:none}
  .tet-cfg-bar label{display:inline-flex;align-items:center;gap:4px}
  .tet-cfg-bar input[type=range]{width:66px;vertical-align:middle}
  .metal-result-card{width:min(560px,96%);max-height:100%;overflow:auto;background:rgba(15,23,42,.94);border:2px solid #facc15;border-radius:12px;padding:12px 14px;box-shadow:0 12px 40px rgba(0,0,0,.6)}
  .metal-result-title{font-size:20px;font-weight:900;color:#facc15;letter-spacing:.03em;margin-bottom:2px}
  .metal-result-title.fail{color:#f87171}
  .metal-result-sub{font-size:11px;color:#94a3b8;margin-bottom:8px}
  .metal-result-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-bottom:8px}
  .metal-result-stat{background:rgba(30,41,59,.75);border:1px solid #334155;border-radius:8px;padding:6px 8px}
  .metal-result-stat small{display:block;font-size:9px;color:#94a3b8;letter-spacing:.04em}
  .metal-result-stat b{font-size:16px;color:#fde047}
  .metal-result-rows{font-size:11px;line-height:1.55;background:rgba(2,6,23,.55);border:1px solid #1e293b;border-radius:8px;padding:6px 8px;margin-bottom:8px;max-height:120px;overflow:auto}
  .metal-result-actions{display:flex;flex-wrap:wrap;gap:6px;justify-content:center}
  .metal-result-actions .btn{font-family:ui-sans-serif,system-ui,-apple-system,sans-serif}
  @media (max-width:640px){.metal-result-title{font-size:16px}.metal-result-stats{grid-template-columns:repeat(2,1fr)}.metal-result-stat b{font-size:14px}.metal-result-card{padding:9px 10px}.metal-result-actions .btn{padding:6px 9px;font-size:12px}}
  #metal-cv{width:100%;height:100%;display:block;image-rendering:pixelated;touch-action:none}
  .metal-touch{display:none;justify-content:space-between;align-items:flex-end;gap:10px;margin-top:8px;padding:10px 12px calc(10px + env(safe-area-inset-bottom));background:linear-gradient(180deg,#111827,#0b0f17);border:1px solid #1e293b;border-radius:12px;touch-action:none;user-select:none;-webkit-user-select:none;overscroll-behavior:contain}
  .mm-stick{position:relative;width:clamp(88px,24vw,112px);height:clamp(88px,24vw,112px);border-radius:50%;background:radial-gradient(circle at 50% 42%,rgba(51,65,85,.65),rgba(15,23,42,.82));border:2px solid rgba(148,163,184,.45);box-shadow:inset 0 5px 16px rgba(0,0,0,.55);touch-action:none;flex:0 0 auto}
  .mm-stick::before,.mm-stick::after{content:'';position:absolute;left:50%;top:50%;background:rgba(148,163,184,.22);border-radius:999px;pointer-events:none}
  .mm-stick::before{width:70%;height:2px;transform:translate(-50%,-50%)}
  .mm-stick::after{width:2px;height:70%;transform:translate(-50%,-50%)}
  .mm-stick-knob{position:absolute;left:50%;top:50%;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fde68a,#f59e0b 55%,#b45309);border:2px solid rgba(255,255,255,.35);box-shadow:0 4px 10px rgba(0,0,0,.55);pointer-events:none;will-change:transform}
  .mm-stick.active .mm-stick-knob{filter:brightness(1.12)}
  .mm-acts{position:relative;width:184px;height:146px;flex:0 0 auto}
  .mm-acts-inner{position:absolute;left:0;top:0;width:184px;height:146px}
  .mp-act{position:absolute;border-radius:50%;border:2px solid #334155;background:rgba(30,41,59,.94);color:#f8fafc;font-weight:800;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;padding:0;touch-action:none;user-select:none;-webkit-user-select:none;cursor:pointer;box-shadow:0 3px 0 rgba(0,0,0,.45);line-height:1}
  .mp-act .ico{font-size:17px;line-height:1}
  .mp-act small{font-size:9px;font-weight:700;opacity:.92;letter-spacing:.02em}
  .mp-act.fire{right:0;bottom:0;width:84px;height:84px;border-color:#ef4444;background:radial-gradient(circle at 35% 28%,rgba(248,113,113,.55),rgba(127,29,29,.82));color:#fff}
  .mp-act.fire .ico{font-size:22px}
  .mp-act.fire small{font-size:11px}
  .mp-act.jump{right:88px;bottom:2px;width:64px;height:64px;border-color:#38bdf8;background:rgba(56,189,248,.22);color:#bae6fd}
  .mp-act.knife{right:8px;bottom:90px;width:56px;height:56px;border-color:#94a3b8;background:rgba(148,163,184,.2);color:#e2e8f0}
  .mp-act.bomb{right:70px;bottom:82px;width:56px;height:56px;border-color:#22c55e;background:rgba(34,197,94,.2);color:#bbf7d0}
  .mp-act.tank{right:126px;bottom:72px;width:52px;height:52px;border-color:#facc15;background:rgba(250,204,21,.18);color:#fde68a}
  .mp-act.held,.mp-act:active{filter:brightness(1.3);transform:scale(.94);box-shadow:0 1px 0 rgba(0,0,0,.45)}
  @media (max-width:370px){
    .metal-touch{gap:6px;padding-left:8px;padding-right:8px}
    .mm-acts{width:158px;height:125px}
    .mm-acts-inner{transform:scale(.855);transform-origin:top left}
  }
  @media (hover:none) and (pointer:coarse){
    .race-touch,.metal-touch{display:flex}
    .tet-pad{display:grid}
    .hint-desk{display:none}
    .hint-touch{display:block}
  }
  /* ── 手機橫向（橫版）沉浸式操控：僅在遊玩中或手動全螢幕時填滿畫面 + 半透明手把疊在左右下角 ── */
  .console-exit{display:none}
  @media (orientation:landscape) and (hover:none) and (pointer:coarse){
    body.race-wide.in-play:not(.landscape-off),
    body.race-wide.landscape-force:not(.landscape-off){overflow:hidden}
    body.in-play:not(.landscape-off) #p-race.active .race-console,
    body.in-play:not(.landscape-off) #p-metal.active .metal-console,
    body.landscape-force:not(.landscape-off) #p-race.active .race-console,
    body.landscape-force:not(.landscape-off) #p-metal.active .metal-console{position:fixed;inset:0;z-index:2000;display:block;width:100vw;height:100vh;height:100dvh;background:#000;overflow:hidden;touch-action:none;overscroll-behavior:contain}
    body.in-play:not(.landscape-off) #p-race.active .race-stage,
    body.in-play:not(.landscape-off) #p-metal.active .metal-stage,
    body.landscape-force:not(.landscape-off) #p-race.active .race-stage,
    body.landscape-force:not(.landscape-off) #p-metal.active .metal-stage{position:absolute;inset:0;width:100%;height:100%;aspect-ratio:auto;border:none;border-radius:0;background:#000}
    body.in-play:not(.landscape-off) #p-race.active #race-cv,
    body.in-play:not(.landscape-off) #p-metal.active #metal-cv,
    body.landscape-force:not(.landscape-off) #p-race.active #race-cv,
    body.landscape-force:not(.landscape-off) #p-metal.active #metal-cv{width:100%;height:100%;object-fit:contain;background:#000}
    body.in-play:not(.landscape-off) #p-race.active .race-touch,
    body.in-play:not(.landscape-off) #p-metal.active .metal-touch,
    body.landscape-force:not(.landscape-off) #p-race.active .race-touch,
    body.landscape-force:not(.landscape-off) #p-metal.active .metal-touch{position:absolute;inset:0;display:block;margin:0;padding:0;background:none;border:none;border-radius:0;pointer-events:none;z-index:5}
    body.in-play:not(.landscape-off) #p-metal.active .mm-stick,
    body.landscape-force:not(.landscape-off) #p-metal.active .mm-stick{position:absolute;left:calc(18px + env(safe-area-inset-left));bottom:calc(18px + env(safe-area-inset-bottom));width:clamp(92px,28vh,122px);height:clamp(92px,28vh,122px);pointer-events:auto;opacity:.94}
    body.in-play:not(.landscape-off) #p-metal.active .mm-acts,
    body.landscape-force:not(.landscape-off) #p-metal.active .mm-acts{position:absolute;right:calc(16px + env(safe-area-inset-right));bottom:calc(14px + env(safe-area-inset-bottom));pointer-events:auto;opacity:.95}
    body.in-play:not(.landscape-off) #p-race.active .rt-steer,
    body.landscape-force:not(.landscape-off) #p-race.active .rt-steer{position:absolute;left:calc(18px + env(safe-area-inset-left));bottom:calc(18px + env(safe-area-inset-bottom));width:clamp(190px,36vw,300px);max-width:none;height:clamp(60px,19vh,76px);pointer-events:auto;opacity:.94}
    body.in-play:not(.landscape-off) #p-race.active .rt-pedals,
    body.landscape-force:not(.landscape-off) #p-race.active .rt-pedals{position:absolute;right:calc(16px + env(safe-area-inset-right));bottom:calc(14px + env(safe-area-inset-bottom));grid-template-columns:clamp(56px,10vw,72px) clamp(64px,12vw,84px);grid-template-rows:clamp(46px,13vh,58px) clamp(54px,15vh,68px);pointer-events:auto;opacity:.95}
    body.in-play:not(.landscape-off) #p-race.active .rh-tl,
    body.landscape-force:not(.landscape-off) #p-race.active .rh-tl{top:calc(8px + env(safe-area-inset-top));left:calc(10px + env(safe-area-inset-left))}
    body.in-play:not(.landscape-off) #p-race.active .rh-tc,
    body.landscape-force:not(.landscape-off) #p-race.active .rh-tc{top:calc(8px + env(safe-area-inset-top))}
    body.in-play:not(.landscape-off) #p-race.active .rh-tr,
    body.landscape-force:not(.landscape-off) #p-race.active .rh-tr{top:calc(8px + env(safe-area-inset-top));right:calc(10px + env(safe-area-inset-right))}
    body.in-play:not(.landscape-off) #p-race.active .rh-bl,
    body.landscape-force:not(.landscape-off) #p-race.active .rh-bl{left:calc(12px + env(safe-area-inset-left));bottom:calc(108px + env(safe-area-inset-bottom));width:88px;height:68px}
    body.in-play:not(.landscape-off) #p-race.active .rh-br,
    body.landscape-force:not(.landscape-off) #p-race.active .rh-br{right:calc(12px + env(safe-area-inset-right));bottom:calc(142px + env(safe-area-inset-bottom));min-width:146px;padding:6px 10px 6px 12px}
    body.in-play:not(.landscape-off) #p-race.active .rh-spd,
    body.landscape-force:not(.landscape-off) #p-race.active .rh-spd{font-size:24px}
    body.in-play:not(.landscape-off) #p-race.active .rh-gear,
    body.landscape-force:not(.landscape-off) #p-race.active .rh-gear{font-size:18px}
    body.in-play:not(.landscape-off) #p-race.active .console-exit,
    body.in-play:not(.landscape-off) #p-metal.active .console-exit,
    body.landscape-force:not(.landscape-off) #p-race.active .console-exit,
    body.landscape-force:not(.landscape-off) #p-metal.active .console-exit{display:flex;align-items:center;position:absolute;left:50%;bottom:calc(8px + env(safe-area-inset-bottom));transform:translateX(-50%);z-index:6;padding:6px 12px;border-radius:999px;border:1px solid rgba(148,163,184,.4);background:rgba(15,23,42,.66);color:#cbd5e1;font-size:11px;font-weight:700;cursor:pointer;touch-action:manipulation;pointer-events:auto;backdrop-filter:blur(4px)}
  }
  @media (orientation:landscape) and (hover:none) and (pointer:coarse) and (max-height:360px){
    body.in-play:not(.landscape-off) #p-metal.active .mm-acts,
    body.landscape-force:not(.landscape-off) #p-metal.active .mm-acts{transform:scale(.84);transform-origin:bottom right}
    body.in-play:not(.landscape-off) #p-race.active .rh-br,
    body.landscape-force:not(.landscape-off) #p-race.active .rh-br{bottom:calc(126px + env(safe-area-inset-bottom))}
    body.in-play:not(.landscape-off) #p-race.active .rh-bl,
    body.landscape-force:not(.landscape-off) #p-race.active .rh-bl{bottom:calc(96px + env(safe-area-inset-bottom))}
  }
  /* ── 3D 可互動幸運島樣式（Clay × Layered Papercraft 暖調微縮模型質感）── */
  #nav.collapsed{display:none!important}
  #p-island{padding:8px}
  #island-stage{position:relative;width:100%;height:min(74vh,640px);min-height:420px;border-radius:14px;overflow:hidden;background:#26374b;box-shadow:inset 0 0 0 1px rgba(255,248,232,.20);user-select:none;touch-action:none}
  #island-cv{display:block;width:100%;height:100%;cursor:grab}
  #island-cv:active{cursor:grabbing}
  #island-labels{position:absolute;inset:0;pointer-events:none;overflow:hidden}
  .isl-label{position:absolute;left:0;top:0;display:inline-flex;align-items:center;gap:5px;padding:4px 11px;border-radius:999px;border:1.5px solid rgba(244,230,204,.58);background:rgba(36,28,22,.82);color:#fdf6e9;font-size:12px;font-weight:700;white-space:nowrap;opacity:0;pointer-events:none;cursor:pointer;backdrop-filter:blur(8px);box-shadow:0 4px 14px rgba(20,14,10,.34);transition:opacity .18s ease,background .15s,border-color .15s}
  .isl-label.show{opacity:1;pointer-events:auto}
  .isl-label:hover{background:rgba(194,65,48,.92);border-color:#fde68a}
  .isl-badge{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 5px;border-radius:999px;background:#dc2626;color:#fff;font-size:10px;font-weight:800}
  .isl-tag{position:absolute;left:0;top:0;padding:2px 7px;border-radius:999px;border:1px solid rgba(255,244,224,.28);background:rgba(36,28,22,.72);color:#fff8ee;font-size:10px;font-weight:700;white-space:nowrap;pointer-events:none;opacity:.92;transition:opacity .15s ease}
  .isl-bubble{position:absolute;left:0;top:0;max-width:240px;overflow:hidden;text-overflow:ellipsis;padding:5px 10px;border-radius:12px;border:1.5px solid #d6c5aa;background:#fbf6ec;color:#2a2019;font-size:11px;font-weight:700;white-space:nowrap;pointer-events:none;box-shadow:0 4px 12px rgba(24,16,10,.26),0 2px 0 #d8cab2}
  .isl-b-name{color:#b45309;font-weight:900;margin-right:3px}
  .isl-hud-tl{position:absolute;left:10px;top:10px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;z-index:4;pointer-events:none}
  .isl-stat{display:inline-flex;align-items:center;gap:4px;padding:4px 10px;border-radius:999px;background:rgba(32,25,20,.78);border:1px solid rgba(244,230,204,.28);color:#fdf6e9;font-size:12px;font-weight:700;backdrop-filter:blur(6px);box-shadow:0 2px 8px rgba(18,12,8,.24)}
  .isl-hud-tr{position:absolute;right:10px;top:10px;display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:flex-end;z-index:4}
  .isl-hud-tr .btn,.isl-hud-tl .btn{pointer-events:auto;background:rgba(32,25,20,.82);color:#fdf6e9;border-color:rgba(244,230,204,.32);backdrop-filter:blur(6px)}
  .isl-hud-tr .btn:hover,.isl-hud-tl .btn:hover{background:rgba(52,40,32,.92);border-color:#f3c668}
  .isl-action{position:absolute;left:50%;bottom:14px;transform:translateX(-50%);display:none;align-items:center;gap:8px;flex-wrap:wrap;justify-content:center;padding:8px 13px;border-radius:14px;background:rgba(32,25,20,.86);border:1.5px solid rgba(243,198,104,.55);backdrop-filter:blur(8px);box-shadow:0 8px 24px rgba(18,12,8,.42);z-index:5;max-width:94%}
  .isl-action-t{color:#fde68a;font-size:12px;font-weight:800;white-space:nowrap}
  .isl-tip{position:absolute;left:12px;bottom:10px;font-size:11px;color:rgba(253,246,233,.84);text-shadow:0 1px 4px rgba(0,0,0,.6);pointer-events:none;z-index:3}
  #island-shop{position:absolute;right:10px;top:52px;width:min(286px,88vw);max-height:calc(100% - 70px);overflow:auto;padding:11px;border-radius:14px;background:rgba(32,25,20,.94);border:1.5px solid rgba(244,230,204,.32);backdrop-filter:blur(10px);box-shadow:0 10px 28px rgba(15,10,6,.45);z-index:6;display:none;color:#fdf6e9}
  #island-shop.open{display:block}
  .isl-shop-hdr{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;font-size:13px;color:#fde68a}
  .isl-shop-item{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:7px 9px;border-radius:10px;background:rgba(52,41,33,.82);border:1px solid rgba(244,230,204,.16);margin-bottom:6px;font-size:12px}
  .isl-shop-desc{font-size:10px;color:#d6c6b2;margin-top:2px}
  /* #isl-loading 使用統一 .arcade-veil.av-island 樣式 */
  /* ── 第一人稱垂釣 HUD（張力條＋進度條＋換邊／視角／戰利品卡） ── */
  #isl-fish-hud{position:absolute;inset:0;display:none;flex-direction:column;justify-content:space-between;padding:52px 12px 12px;pointer-events:none;z-index:5}
  #isl-fish-hud.open{display:flex}
  .isl-fh-top{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;pointer-events:auto}
  .isl-fh-grp{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
  .isl-fh-side{display:inline-flex;align-items:center;gap:4px;padding:4px 10px;border-radius:999px;background:rgba(32,25,20,.80);border:1px solid rgba(244,230,204,.28);color:#fde68a;font-size:12px;font-weight:800;backdrop-filter:blur(6px)}
  .isl-fh-mid{display:flex;flex-direction:column;align-items:center;gap:8px;margin-top:auto;margin-bottom:8px;pointer-events:none}
  #isl-fh-duel{display:none;width:min(310px,88vw);padding:10px 12px;border-radius:14px;background:rgba(28,22,18,.86);border:1.5px solid rgba(244,230,204,.34);backdrop-filter:blur(8px);box-shadow:0 8px 24px rgba(10,8,6,.45);color:#fdf6e9}
  #isl-fh-duel.show{display:block}
  #isl-fh-state{font-size:13px;font-weight:800;text-align:center;margin-bottom:6px;color:#fde68a}
  #isl-fh-state.burst{color:#fca5a5}
  .isl-fh-lbl{display:flex;justify-content:space-between;font-size:10px;color:#e6dac6;margin:4px 0 2px;font-weight:700}
  .isl-fh-meter{position:relative;height:12px;border-radius:999px;background:linear-gradient(90deg,#38bdf8 0%,#4ade80 35%,#facc15 72%,#ef4444 100%);padding:1px;overflow:hidden;box-shadow:inset 0 1px 3px rgba(0,0,0,.5)}
  .isl-fh-meter::after{content:'';position:absolute;right:18%;top:0;bottom:0;width:2px;background:rgba(255,255,255,.85)}
  #isl-fh-tension{position:relative;height:100%;width:30%;border-radius:999px;background:rgba(255,255,255,.92);box-shadow:0 0 8px rgba(255,255,255,.8);transition:none}
  #isl-fh-tension.danger{background:#fee2e2;box-shadow:0 0 12px #ef4444}
  .isl-fh-prog{height:9px;border-radius:999px;background:rgba(255,255,255,.16);overflow:hidden;margin-top:2px}
  #isl-fh-progress{height:100%;width:24%;border-radius:999px;background:linear-gradient(90deg,#fde047,#f59e0b);box-shadow:0 0 8px rgba(250,204,21,.6)}
  #isl-fh-catch{display:none;pointer-events:auto;flex-direction:column;align-items:center;gap:6px;padding:12px 18px;border-radius:16px;background:rgba(32,25,20,.90);border:1.5px solid #facc15;backdrop-filter:blur(10px);box-shadow:0 12px 32px rgba(10,8,6,.55);color:#fdf6e9;text-align:center}
  #isl-fh-catch.show{display:flex}
  #isl-fh-catch-t{font-size:17px;font-weight:900;color:#fde047}
  #isl-fh-catch-s{font-size:12px;color:#e8dcc8}
  .isl-fh-bot{display:flex;flex-direction:column;align-items:center;gap:6px;pointer-events:none}
  #isl-fh-hint{font-size:11px;font-weight:700;color:#fdf6e9;text-shadow:0 1px 4px rgba(0,0,0,.78);padding:2px 10px;border-radius:999px;background:rgba(24,18,14,.52)}
  #isl-fh-btn{pointer-events:auto;min-width:196px;padding:9px 20px;font-size:14px;font-weight:800;border-radius:999px;touch-action:none;user-select:none;-webkit-user-select:none;box-shadow:0 6px 20px rgba(0,0,0,.4)}
  #isl-fh-btn.bite{background:#f59e0b;border-color:#fde047;color:#1f1608;box-shadow:0 0 18px rgba(250,204,21,.8)}
  #isl-fh-btn.reel{background:#16a34a;border-color:#86efac;color:#f0fdf4}
  @media (max-width:640px){#island-stage{height:min(68vh,540px);min-height:360px}.isl-tip{display:none}#isl-fish-hud{padding:48px 8px 10px}}
</style>
</head><body>
<div class="shell">
  <div class="hdr">
    <h1>互動拼盤</h1>
    <div class="hdr-r">
      <button class="btn sm" data-t="island">🏝️ 幸運島</button>
      <button id="btn-nav-toggle" class="btn sm" title="展開或收合快捷選單">📋 選單</button>
      <button class="btn sm" data-t="rank">🏆 排行</button>
      <button id="btn-motion" class="icon-btn" title="降低動態效果（減少震動、閃光與粒子）">✨</button>
      <button id="btn-sfx" class="icon-btn" title="音效">🔊</button>
      <span id="conn-pill" class="pill" style="display:none" title="同步連線狀態"></span>
      <span id="me-pill" class="pill">連線中…</span>
    </div>
  </div>

  <div id="nav" style="display:flex;flex-direction:column;gap:6px;margin-bottom:10px">
    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
      <span class="muted" style="font-size:11px;font-weight:700;min-width:56px">📋 福委</span>
      <button class="btn sm active" data-t="order">🧋 團購</button>
      <button class="btn sm" data-t="poll">📊 投票</button>
      <button class="btn sm" data-t="wheel">🎡 抽獎</button>
      <button class="btn sm" data-t="team">🎲 分組</button>
    </div>
    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
      <span class="muted" style="font-size:11px;font-weight:700;min-width:56px">🧩 休閒</span>
      <button class="btn sm" data-t="ttt">❌ 井字棋</button>
      <button class="btn sm" data-t="oth">⚫ 黑白棋</button>
      <button class="btn sm" data-t="rps">✊ 猜拳</button>
    </div>
    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
      <span class="muted" style="font-size:11px;font-weight:700;min-width:56px">🎮 遊戲</span>
      <button class="btn sm" data-t="tetris">🧱 方塊Effect</button>
      <button class="btn sm" data-t="race">🏎️ 城市競速</button>
      <button class="btn sm" data-t="metal">🪖 鋼鐵突擊</button>
      <button class="btn sm" data-t="tug">🪢 節奏拔河</button>
      <button class="btn sm" data-t="boss">🐲 Boss 對決</button>
      <button class="btn sm" data-t="aquarium">🐠 水族箱</button>
    </div>
  </div>

  <!-- 0. 3D 可互動幸運島 -->
  <section class="panel card" id="p-island">
    <div id="island-stage">
      <canvas id="island-cv"></canvas>
      <div id="island-labels"></div>
      <div class="isl-hud-tl">
        <span class="isl-stat">⭐ <b id="isl-coins">25</b></span>
        <span class="isl-stat">🐟 <b id="isl-fish">0</b></span>
        <span class="isl-stat">🍾 <b id="isl-bottles">0</b></span>
        <span class="isl-stat" id="isl-feed-pill" style="cursor:pointer" title="飼料（可餵雞與餵魚）">🌾 <b id="isl-feed">0</b></span>
        <button class="btn sm" id="isl-time-btn">☀️ 日間</button>
      </div>
      <div class="isl-hud-tr" style="flex-wrap:wrap;justify-content:flex-end;gap:4px">
        <button class="btn sm" data-warp="main" title="前往中央主島">🏝️ 主島</button>
        <button class="btn sm" data-warp="gaming" title="前往遊樂衛星島">🎮 遊樂島</button>
        <button class="btn sm" data-warp="aquarium_isle" title="前往水岸生態島">🐠 水族島</button>
        <button class="btn sm" data-warp="homestead" title="前往家園建設島">🏡 家園島</button>
        <button class="btn sm" id="isl-shop-btn">🛠️ 建設</button>
        <button class="btn sm" id="isl-emote-btn">💬 打招呼</button>
        <button class="btn sm" id="isl-reset-btn" title="重置視角">🎯</button>
      </div>
      <div id="isl-action" class="isl-action"></div>
      <div id="isl-fish-hud">
        <div class="isl-fh-top">
          <div class="isl-fh-grp">
            <span class="isl-fh-side" id="isl-fh-side-lbl">🌊 大池西側</span>
            <button type="button" class="btn sm" id="isl-fh-side-btn">🔄 換邊 (Q)</button>
            <button type="button" class="btn sm" id="isl-fh-view-btn">👁️ 第一人稱 (V)</button>
            <button type="button" class="btn sm" id="isl-fh-feed-btn">🌾 撒餌 (0)</button>
          </div>
          <button type="button" class="btn sm" id="isl-fh-exit-btn">↩ 返回島嶼 (Esc)</button>
        </div>
        <div class="isl-fh-mid">
          <div id="isl-fh-duel">
            <div id="isl-fh-state">🐟 順游中 — 按住收線！</div>
            <div class="isl-fh-lbl"><span>魚線張力</span><span id="isl-fh-tnum">30%</span></div>
            <div class="isl-fh-meter"><div id="isl-fh-tension"></div></div>
            <div class="isl-fh-lbl"><span>收線進度</span><span id="isl-fh-pnum">24%</span></div>
            <div class="isl-fh-prog"><div id="isl-fh-progress"></div></div>
          </div>
          <div id="isl-fh-catch">
            <div id="isl-fh-catch-t">🐟 黃金鮪魚</div>
            <div id="isl-fh-catch-s">體長 48 cm・+30 ⭐</div>
            <button type="button" class="btn pri sm" id="isl-fh-again-btn">🎣 繼續垂釣</button>
          </div>
        </div>
        <div class="isl-fh-bot">
          <div id="isl-fh-hint">移動準星瞄準水下魚影，點擊水面或按鈕拋竿</div>
          <button type="button" class="btn pri" id="isl-fh-btn">🎣 拋竿</button>
        </div>
      </div>
      <div class="isl-tip">拖曳旋轉視角・滾輪縮放・點擊地面或 WASD 探索・空白鍵跳躍</div>
      <div id="island-shop">
        <div class="isl-shop-hdr"><b>🛠️ 島嶼建設商店</b><button class="btn sm" id="isl-shop-close">✕</button></div>
        <div id="isl-shop-list"></div>
      </div>
      <div id="isl-loading" class="arcade-veil av-island">
        <div class="av-isl-sun"></div>
        <div class="av-isl-clouds"><span></span><span></span><span></span></div>
        <div class="av-isl-motes"><span></span><span></span><span></span><span></span><span></span></div>
        <div class="av-card">
          <div class="av-crest">🏝️</div>
          <div class="av-title">幸運群島 3D 世界</div>
          <div class="av-status">晨風正輕輕拂過幸運群島…</div>
          <div class="av-bar"><div class="av-fill"></div></div>
          <div class="av-meta">10% · 揚帆靠岸中</div>
        </div>
      </div>
    </div>
  </section>

  <!-- 1. 井字棋 -->
  <section class="panel active card" id="p-ttt">
    <div class="pgrid">
      <div id="ttt-px" class="pbox"><b>❌ X</b> <span id="ttt-xn">空位</span> (<b id="ttt-xw">0</b>勝)</div>
      <div id="ttt-po" class="pbox"><b>⭕ O</b> <span id="ttt-on">空位</span> (<b id="ttt-ow">0</b>勝)</div>
    </div>
    <div id="ttt-st" class="status"></div>
    <div id="ttt-bd" class="ttt"></div>
    <div class="row">
      <button class="btn pri" id="ttt-join">入座</button>
      <button class="btn" id="ttt-swap">換邊</button>
      <button class="btn" id="ttt-leave">離座</button>
      <button class="btn danger" id="ttt-resign">認輸</button>
      <button class="btn" id="ttt-reset">再來一局</button>
      <button class="btn sm" id="ttt-clear">清場</button>
    </div>
  </section>

  <!-- 2. 黑白棋 -->
  <section class="panel card" id="p-oth">
    <div class="pgrid">
      <div id="oth-pb" class="pbox">⚫ <span id="oth-bn">空位</span> (<b id="oth-bs">2</b>)</div>
      <div id="oth-pw" class="pbox">⚪ <span id="oth-wn">空位</span> (<b id="oth-ws">2</b>)</div>
    </div>
    <div id="oth-pass" class="banner"></div>
    <div id="oth-st" class="status"></div>
    <div id="oth-bd" class="oth"></div>
    <div class="row">
      <button class="btn pri" id="oth-join">入座</button>
      <button class="btn" id="oth-swap">換邊</button>
      <button class="btn" id="oth-leave">離座</button>
      <button class="btn danger" id="oth-resign">認輸</button>
      <button class="btn" id="oth-reset">重新開局</button>
      <button class="btn sm" id="oth-clear">清場</button>
    </div>
  </section>

  <!-- 3. 猜拳 -->
  <section class="panel card" id="p-rps">
    <div class="pgrid">
      <div id="rps-pa" class="pbox">A: <span id="rps-an">空位</span> (<b id="rps-as">0</b>)</div>
      <div id="rps-pb" class="pbox">B: <span id="rps-bn">空位</span> (<b id="rps-bs">0</b>)</div>
    </div>
    <div class="row">
      <span class="muted">賽制：</span>
      <button class="btn sm" data-bo="1">1 戰</button>
      <button class="btn sm" data-bo="3">3 戰 2 勝</button>
      <button class="btn sm" data-bo="5">5 戰 3 勝</button>
    </div>
    <div id="rps-st" class="status">暗牌出拳</div>
    <div class="rps-stage">
      <div id="rps-sa">❔</div>
      <div style="font-size:15px;font-weight:700">VS</div>
      <div id="rps-sb">❔</div>
    </div>
    <div class="rps-picks">
      <button data-rps="rock">✊<span>石頭</span></button>
      <button data-rps="paper">✋<span>布</span></button>
      <button data-rps="scissors">✌️<span>剪刀</span></button>
    </div>
    <div class="row">
      <button class="btn pri" id="rps-join">入座</button>
      <button class="btn" id="rps-leave">離座</button>
      <button class="btn" id="rps-reset">重開新局</button>
      <button class="btn sm" id="rps-clear">清場</button>
    </div>
    <div id="rps-hist" class="hist muted">尚無出拳紀錄</div>
  </section>

  <!-- 4. 俄羅斯方塊（3D 實體透視舞台 / 4軌混音 / ZONE / T-Spin / 合作與對戰） -->
  <section class="panel card" id="p-tetris">
    <div class="tet-top">
      <div class="row" style="margin:0;justify-content:flex-start">
        <button class="btn pri sm" id="tet-start">開始／重來</button>
        <button class="btn sm" id="tet-pause">暫停</button>
        <button class="btn sm" id="tet-m-coop">合作</button>
        <button class="btn sm" id="tet-m-vs">對戰</button>
        <button class="btn sm" id="tet-goal">+10目標</button>
        <button class="btn sm" id="tet-goalmode">🎯 目標：關</button>
        <button class="btn sm" id="tet-daily" title="固定出題：同一天所有人的 7-bag 順序相同">📅 每日挑戰</button>
      </div>
      <div class="row" style="margin:0;justify-content:flex-end">
        <button class="btn sm" id="tet-world-btn" title="切換 3D 聯覺舞台與方塊材質"><span class="tet-world-dot"></span>🌌 <span id="tet-world-lbl">深海星塵</span></button>
        <button class="btn sm" id="tet-fx-btn" title="切換 Bloom 特效畫質">✨ 高畫質</button>
        <button class="btn sm" id="tet-mute-btn">🔊 音樂</button>
        <button class="btn sm" id="tet-cfg-btn" title="調整 DAS／ARR／軟降與音量">⚙️ 手感</button>
        <button class="btn sm" id="tet-load-btn" title="載入本機 4 軌分軌音檔 (Drums/Bass/Harmony/Lead)">🎵 載入4軌</button>
        <input type="file" id="tet-file-in" multiple accept="audio/*" style="display:none">
        <button class="btn sm" id="tet-fs-btn" title="全螢幕（F）" aria-label="全螢幕">⛶ 全螢幕</button>
      </div>
    </div>
    <div id="tet-cfg-bar" class="tet-cfg-bar hidden">
      <label>DAS <input type="range" id="tet-das" min="70" max="220" step="5" value="135"><span id="tet-das-v">135ms</span></label>
      <label>ARR <input type="range" id="tet-arr" min="0" max="80" step="5" value="35"><span id="tet-arr-v">35ms</span></label>
      <label>軟降 <input type="range" id="tet-sdf" min="15" max="80" step="5" value="45"><span id="tet-sdf-v">45ms</span></label>
      <label>DAS/ARR 預設
        <select id="tet-preset" style="vertical-align:middle">
          <option value="">—</option>
          <option value="160,0">Guideline (160/0)</option>
          <option value="135,35">平衡 (135/35)</option>
          <option value="90,15">快速 (90/15)</option>
        </select>
      </label>
      <button class="btn sm pri" id="tet-ghost-btn">👻 Ghost：開</button>
      <label>音量 <input type="range" id="tet-vol" min="0" max="100" step="5" value="80"><span id="tet-vol-v">80%</span></label>
    </div>
    <div class="tet-coop-row" id="tet-coop-row" data-mode="coop">
      <div class="status" id="tet-coop-st">合作目標：0 / 10 行</div>
      <div class="bar-bg"><div id="tet-bar" class="bar-fg" style="width:0%"></div></div>
    </div>
    <div class="tet-stage" id="tet-stage">
      <canvas id="tet-bg-cv"></canvas>
      <div class="tet-wrap">
        <!-- 左翼曲面全息艙 -->
        <aside class="tet-wing tet-wing-l">
          <div class="tet-box tet-vitrine" id="tet-hold-box" title="點擊暫存或交換方塊 (C)">
            <div class="tet-wing-hdr"><span>HOLD</span><span id="tet-hold-st" class="tet-mini-tag">EMPTY</span><kbd data-k="hold">C</kbd></div>
            <canvas id="tet-hold" width="96" height="58" style="display:block;margin:0 auto"></canvas>
          </div>
          <div class="tet-zone-card">
            <div class="tet-zone-row">
              <div class="tet-zone-ring-wrap">
                <progress id="tet-zone-prog" class="tet-zone-ring" value="0" max="100" aria-label="ZONE 能量"></progress>
                <div class="tet-zone-ring-core" id="tet-zone-core" aria-hidden="true">⚡</div>
              </div>
              <div class="tet-zone-rhs">
                <button class="btn sm tet-zone-btn" id="tet-zone-btn">⚡ ZONE 0%</button>
                <div class="tet-zone-bar"><div id="tet-zone-fill" class="tet-zone-fill" style="width:0%"></div></div>
              </div>
            </div>
          </div>
          <div class="tet-box tet-wave-card">
            <div class="tet-wing-hdr" style="margin-bottom:2px"><span>WAVE · SPEED</span><span id="tet-stage-tag" class="tet-mini-tag">STAGE 1</span></div>
            <div id="tet-lv" style="font-weight:900;font-size:13px;color:#38bdf8">SPD 1 · 緩流</div>
            <div class="tet-wave-segs"><span><i id="tet-wseg-0"></i></span><span><i id="tet-wseg-1"></i></span><span><i id="tet-wseg-2"></i></span></div>
          </div>
          <div class="tet-box tet-stem-card">
            <div class="tet-wing-hdr"><span>SYNESTHESIA MIX</span><span class="tet-mini-tag">4-STEM</span></div>
            <div class="tet-stem-grid">
              <button type="button" class="tet-stem-ch" data-stem="0" title="點擊靜音／開啟鼓組軌"><span class="st-name">DRUMS</span><span class="st-bars"><i id="tet-st-0"></i></span><span class="st-st" id="tet-st-lbl-0">ON</span></button>
              <button type="button" class="tet-stem-ch" data-stem="1" title="點擊靜音／開啟貝斯軌"><span class="st-name">BASS</span><span class="st-bars"><i id="tet-st-1"></i></span><span class="st-st" id="tet-st-lbl-1">ON</span></button>
              <button type="button" class="tet-stem-ch" data-stem="2" title="點擊靜音／開啟和聲軌"><span class="st-name">HARM</span><span class="st-bars"><i id="tet-st-2"></i></span><span class="st-st" id="tet-st-lbl-2">ON</span></button>
              <button type="button" class="tet-stem-ch" data-stem="3" title="點擊靜音／開啟主旋律軌"><span class="st-name">LEAD</span><span class="st-bars"><i id="tet-st-3"></i></span><span class="st-st" id="tet-st-lbl-3">ON</span></button>
            </div>
          </div>
          <div class="tet-telemetry">
            <div class="tet-pill-row">
              <div class="tet-stat-pill" id="tet-chain-pill">COMBO —</div>
              <div class="tet-stat-pill" id="tet-b2b-pill">B2B —</div>
            </div>
            <div class="tet-stat-pill" id="tet-spin-pill">✨ 3D 實體方塊就緒</div>
          </div>
        </aside>
        <!-- 中央 3D 棋盤視窗 -->
        <div class="tet-center-col">
          <canvas id="tet-cv" width="270" height="540"></canvas>
          <div class="tet-pad">
            <button id="t-hold" title="暫存方塊" aria-label="暫存方塊">HOLD</button>
            <button id="t-ccw" title="逆時針旋轉" aria-label="逆時針旋轉">⟲ 逆轉</button>
            <button id="t-rot" title="順時針旋轉" aria-label="旋轉">⟳ 旋轉</button>
            <button id="t-rot180" title="180度翻轉" aria-label="180度翻轉">↻ 180°</button>
            <button id="t-l" title="左移" aria-label="左移">◀</button>
            <button id="t-soft" title="加速下降" aria-label="加速下降">⬇ 慢落</button>
            <button id="t-r" title="右移" aria-label="右移">▶</button>
            <button id="t-hard" title="直接落下" aria-label="直接落下">⤓ 落下</button>
          </div>
        </div>
        <!-- 右翼曲面全息艙 -->
        <aside class="tet-wing tet-wing-r">
          <div class="tet-box tet-vitrine" id="tet-next-box">
            <div class="tet-wing-hdr"><span>NEXT QUEUE</span><span class="tet-mini-tag">3D ×3</span></div>
            <div class="tet-next-col">
              <div class="tet-next-slot lead"><canvas id="tet-next" width="100" height="54"></canvas></div>
              <div class="tet-next-slot"><canvas id="tet-next-2" width="86" height="44"></canvas></div>
              <div class="tet-next-slot"><canvas id="tet-next-3" width="82" height="40"></canvas></div>
            </div>
          </div>
          <div class="tet-kpi-grid">
            <div class="tet-kpi">
              <div class="tet-kpi-hdr"><small>SCORE</small><span id="tet-mul-tag" class="tet-mini-tag">×1 LV</span></div>
              <div class="tet-sc-row"><b id="tet-sc">0</b><span id="tet-sc-delta" class="tet-sc-delta"></span></div>
            </div>
            <div class="tet-kpi">
              <div class="tet-kpi-hdr"><small>LINES</small><span id="tet-lpm-tag" class="tet-mini-tag">0 L/M</span></div>
              <b id="tet-ln">0</b>
            </div>
          </div>
          <div class="tet-tech-grid">
            <div class="tet-tech-cell" id="tet-tech-ts-box"><small>T-SPIN</small><b id="tet-tech-ts">0</b></div>
            <div class="tet-tech-cell" id="tet-tech-tet-box"><small>TETRIS</small><b id="tet-tech-tet">0</b></div>
            <div class="tet-tech-cell" id="tet-tech-cmb-box"><small>MAX CMB</small><b id="tet-tech-cmb">0</b></div>
          </div>
          <div class="tet-rank-box">
            <div class="tet-wing-hdr" style="margin-bottom:4px"><span>LIVE RANK</span><span id="tet-grade-pill" class="tet-grade-pill">GRADE C</span></div>
            <div id="tet-rank" data-empty="1" class="muted" style="font-size:11px;line-height:1.5">尚無紀錄</div>
          </div>
        </aside>
      </div>
      <div id="tet-loading" class="arcade-veil av-tetris">
        <div class="av-tet-shards"><span></span><span></span><span></span><span></span><span></span><span></span></div>
        <div class="av-tet-eq"><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span></div>
        <div class="av-card">
          <div class="av-crest">✨</div>
          <div class="av-title">方塊 Effect · Synesthesia</div>
          <div class="av-status">霓虹燈帶正隨著節拍一盞盞亮起…</div>
          <div class="av-bar"><div class="av-fill"></div></div>
          <div class="av-meta">8% · 調音中</div>
        </div>
      </div>
      <!-- 賽後毛玻璃結算彈窗 -->
      <div id="tet-result" class="tet-result hidden">
        <div class="tet-result-card">
          <div id="tet-res-title" class="tet-res-title">⚡ SYNESTHESIA OVER</div>
          <div id="tet-res-sub" class="tet-res-sub">深海星塵 · 合作模式</div>
          <div class="tet-res-grid">
            <div class="tet-res-stat"><small>SCORE 總分</small><b id="tet-res-sc">0</b></div>
            <div class="tet-res-stat"><small>LINES / MAX SPD</small><b id="tet-res-ln">0 · SPD 1</b></div>
            <div class="tet-res-stat"><small>MAX COMBO / B2B</small><b id="tet-res-cmb">0 · ×0</b></div>
            <div class="tet-res-stat"><small>T-SPIN / TETRIS / PC</small><b id="tet-res-tech">0 / 0 / 0</b></div>
          </div>
          <div class="tet-res-actions">
            <button class="btn pri" id="tet-res-retry">↻ 再戰一局</button>
            <button class="btn" id="tet-res-close">✕ 檢視棋盤</button>
          </div>
        </div>
      </div>
    </div>
    <div class="tet-audio-bar">
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
        <canvas id="tet-eq-cv" width="68" height="18" aria-hidden="true"></canvas>
        <span id="tet-audio-st">🎹 內建 4 軌聯覺合成器</span>
        <select id="tet-track-sel" style="width:auto;min-width:130px;padding:3px 6px;font-size:11px;margin:0;background:#0f172a;color:#e2e8f0;border-color:#334155">
          <option value="">🎹 內建聯覺合成器</option>
        </select>
      </div>
      <span class="hint-desk"><kbd data-k="move">←</kbd><kbd data-k="move">→</kbd> 移・<kbd data-k="rot">↑</kbd>/<kbd data-k="rot">Z</kbd>/<kbd data-k="rot">A</kbd> 轉/180°・<kbd data-k="soft">↓</kbd> 慢落・<kbd data-k="hard">Space</kbd> 落下・<kbd data-k="hold">C</kbd> Hold・<kbd data-k="zone">E</kbd> ZONE</span>
    </div>
    <div class="muted" style="margin-top:8px;font-weight:700">隊友／對手即時棋盤</div>
    <div id="tet-mates" class="mates"><div class="mate-empty"><span class="mate-radar"></span><span>單機待機中 · 登入群組即可同步隊友／對手即時棋盤</span></div></div>
  </section>

  <!-- 10. 🏎️ 3D GT3 房車競速（Macau Guia / 4 賽道多人連線） -->
  <section class="panel card" id="p-race">
    <div id="race-st" class="status">🏎️ GT3 城市競速・1~6 人群組同房連線</div>
    <div id="race-console" class="race-console">
    <div id="race-stage" class="race-stage">
      <canvas id="race-cv"></canvas>
      <div id="race-hud" class="race-hud">
        <div id="rh-hit-flash" class="rh-hit-flash"></div>
        <div class="rh-tl">
          <div class="rh-tl-top"><span id="rh-lap">LAP 01/02</span><span id="rh-sec">S1 / 5</span></div>
          <div id="rh-time" class="rh-time">00:00.000</div>
          <div class="rh-sub"><span id="rh-best">最佳 --:--</span><span id="rh-pos">P1 / 6</span></div>
          <div id="rh-sec-bars" class="rh-sec-bars"><span class="cur"></span><span></span><span></span><span></span><span></span></div>
          <div class="rh-sub" style="color:#eab308"><span id="rh-cond">晴天 · 路面濕度 0%</span></div>
        </div>
        <div id="rh-turn-box" class="rh-tc">
          <div id="rh-turn-ico" class="rh-turn-ico">↑</div>
          <div>
            <div id="rh-turn-name" class="rh-turn-name">起跑直線</div>
            <div id="rh-turn-dist" class="rh-turn-dist">--- m</div>
          </div>
        </div>
        <div class="rh-tr">
          <button id="rh-cam-btn" class="rh-ico-btn" title="切換視角 (C)：追焦 / 廣角 / GT3 駕駛艙 / 引擎蓋"><svg viewBox="0 0 24 24"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg></button>
          <button id="rh-line-btn" class="rh-ico-btn on" title="動態賽車線"><svg viewBox="0 0 24 24"><path d="M4 20L9 4M20 20L15 4M12 6v3M12 13v3M12 20v1"/></svg></button>
          <button id="rh-fs-btn" class="rh-ico-btn" title="全螢幕"><svg viewBox="0 0 24 24"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg></button>
          <button id="rh-rec-btn" class="rh-ico-btn" title="實況錄影 (R)"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="6" fill="currentColor"/></svg></button>
          <a id="rh-dl-rec" class="rh-ico-btn" download="luckytalk-gt3-playtest.webm" title="下載實況錄影" style="display:none;text-decoration:none;color:#4ade80;border-color:rgba(74,222,128,.65)"><svg viewBox="0 0 24 24"><path d="M12 3v12m0 0l-4-4m4 4l4-4M4 19h16"/></svg></a>
        </div>
        <div class="rh-bl">
          <svg id="race-minimap" viewBox="-110 -110 220 220"></svg>
        </div>
        <div class="rh-br">
          <div id="rh-rpm" class="rh-rpm"><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span></div>
          <div class="rh-spd-row">
            <span id="rh-gear" class="rh-gear">N</span>
            <div><span id="rh-spd" class="rh-spd">0</span><span class="rh-unit">km/h</span></div>
          </div>
          <div class="rh-bars">
            <div class="rh-bar-row"><span>油門</span><div class="rh-bar thr"><i id="rh-thr"></i></div></div>
            <div class="rh-bar-row"><span>煞車</span><div class="rh-bar brk"><i id="rh-brk"></i></div></div>
            <div class="rh-bar-row keep"><span>氮氣</span><div class="rh-bar nit"><i id="rh-nit"></i></div></div>
          </div>
          <div class="rh-badges"><span id="rh-assist">ABS · TC · AT</span><span id="rh-rpm-num">1200 RPM</span></div>
        </div>
        <div id="rh-center" class="rh-center">
          <div id="rh-center-title" class="rh-center-title">🏎️ MACAU GUIA GT3</div>
          <div id="rh-center-sub" class="rh-center-sub">點擊下方「🏁 3-2-1 開跑！」立即發車</div>
        </div>
      </div>
      <div id="race-loading" class="arcade-veil av-race">
        <div class="av-race-grid"></div>
        <div class="av-race-streaks"><span></span><span></span><span></span><span></span><span></span><span></span></div>
        <div class="av-card">
          <div class="av-crest">🏎️</div>
          <div class="av-title">城市競速 GT3</div>
          <div class="av-status">賽道維修區已點亮綠燈…</div>
          <div class="av-bar"><div class="av-fill"></div></div>
          <div class="av-meta">8% · 車隊整備中</div>
        </div>
      </div>
    </div>
    <div id="race-touch" class="race-touch">
      <div id="rt-steer" class="rt-steer" aria-label="左右拖曳轉向">
        <div id="rt-steer-knob" class="rt-steer-knob"></div>
      </div>
      <div class="rt-pedals">
        <button class="rt-pedal nitro" id="rc-nitro" aria-label="氮氣"><span class="ico">🔥</span><small>氮氣</small></button>
        <button class="rt-pedal brake" id="rc-brake" aria-label="煞車"><span class="ico">🛑</span><small>煞車</small></button>
        <button class="rt-pedal gas" id="rc-gas" aria-label="油門"><span class="ico">▲</span><small>油門</small></button>
      </div>
    </div>
    <button class="console-exit" id="race-exit" aria-label="退出橫向模式">✕ 退出橫向</button>
    </div>
    <div class="row" style="margin-top:8px">
      <button class="btn pri" id="race-start">🏁 3-2-1 開跑！</button>
      <button class="btn" id="rx-chal-btn" title="駕照挑戰：短測驗、即時重試、幽靈車">駕照挑戰</button>
      <button class="btn" id="race-join">🙋 加入車隊</button>
      <button class="btn sm pri" id="rc-autogas">自動油門：開</button>
      <button class="btn sm" id="race-quality-btn" title="切換賽車畫質：高／中／節能（低 FPS 會自動降級）">🎨 畫質：高</button>
      <button class="btn sm pri" id="race-ghost-btn" title="顯示個人最佳單圈幽靈車">👻 幽靈車：開</button>
      <button class="btn sm" id="race-reset">回大廳</button>
      <button class="btn sm" id="race-share">📣 公佈戰報</button>
    </div>
    <div class="row" style="margin-top:4px">
      <span class="muted">賽道：</span>
      <button class="btn sm pri" data-rtrack="macau">🏁 澳門東望洋</button>
      <button class="btn sm" data-rtrack="sunset">🌅 夕陽海岸</button>
      <button class="btn sm" data-rtrack="tokyo">🌃 東京灣</button>
      <button class="btn sm" data-rtrack="alpine">🏔️ 阿爾卑斯</button>
      <span class="muted" style="margin-left:4px">難度：</span>
      <button class="btn sm pri" data-rdiff="easy">簡單</button>
      <button class="btn sm" data-rdiff="hard">困難</button>
      <span class="muted" style="margin-left:4px">圈數：</span>
      <button class="btn sm" data-rlaps="1">1圈</button>
      <button class="btn sm pri" data-rlaps="2">2圈</button>
      <button class="btn sm" data-rlaps="3">3圈</button>
    </div>
    <div id="race-roster" class="hist muted">目前尚無車手，直接點「🏁 3-2-1 開跑！」即可開戰！</div>
    <div class="muted hint-desk"><kbd>←</kbd><kbd>→</kbd>/<kbd>A</kbd><kbd>D</kbd> 轉向・<kbd>↑</kbd>/<kbd>W</kbd> 油門・<kbd>↓</kbd>/<kbd>S</kbd> 煞車・<kbd>Space</kbd>/<kbd>Shift</kbd> 氮氣・<kbd>C</kbd> 換視角</div>
    <div class="muted hint-touch">手機：左側拖曳轉向・右側油門／煞車／氮氣（橫放或全螢幕更順手）</div>
  </section>

  <!-- 11. 🪖 鋼鐵突擊 IRON SQUAD（2–4 人線上合作） -->
  <section class="panel card" id="p-metal">
    <div id="metal-st" class="status">🪖 鋼鐵突擊 IRON SQUAD・2–4 人群組同房合作</div>
    <div id="metal-console" class="metal-console">
    <div id="metal-stage" class="metal-stage">
      <canvas id="metal-cv"></canvas>
      <div id="metal-blur-hint" class="metal-blur-hint hidden"></div>
      <div id="metal-pause" class="metal-result hidden" role="dialog" aria-label="遊戲暫停">
        <div class="metal-result-card" style="max-width:380px;text-align:center">
          <div class="metal-result-title">⏸️ 遊戲暫停</div>
          <div class="metal-result-sub">按 Esc 或 P 可隨時恢復戰鬥</div>
          <div class="metal-result-actions">
            <button class="btn pri sm" data-mpause="resume">▶ 繼續戰鬥</button>
            <button class="btn sm" data-mpause="restart">↻ 重新開始</button>
            <button class="btn sm" data-mpause="lobby">🚪 返回大廳</button>
          </div>
        </div>
      </div>
      <div id="metal-result" class="metal-result hidden" role="dialog" aria-label="任務結算"></div>
      <div id="metal-loading" class="arcade-veil av-metal">
        <div class="av-metal-grid"></div>
        <div class="av-metal-radar"></div>
        <div class="av-metal-sparks"><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span></div>
        <div class="av-card">
          <div class="av-crest">🪖</div>
          <div class="av-title">鋼鐵突擊 IRON SQUAD</div>
          <div class="av-status">空投運輸機正飛越島嶼上空…</div>
          <div class="av-bar"><div class="av-fill"></div></div>
          <div class="av-meta">8% · 前線集結中</div>
        </div>
      </div>
    </div>
    <div id="metal-touch" class="metal-touch">
      <div id="mp-stick" class="mm-stick" aria-label="移動與瞄準搖桿">
        <div id="mp-knob" class="mm-stick-knob"></div>
      </div>
      <div class="mm-acts">
        <div class="mm-acts-inner">
          <button class="mp-act tank" id="mp-tank" aria-label="上車或下車"><span class="ico">🚜</span><small>戰車</small></button>
          <button class="mp-act bomb" id="mp-bomb" aria-label="手榴彈"><span class="ico">💣</span><small>手雷</small></button>
          <button class="mp-act knife" id="mp-knife" aria-label="小刀"><span class="ico">🗡</span><small>小刀</small></button>
          <button class="mp-act jump" id="mp-jump" aria-label="跳躍"><span class="ico">⬆</span><small>跳躍</small></button>
          <button class="mp-act fire" id="mp-fire" aria-label="射擊"><span class="ico">🔥</span><small>射擊</small></button>
        </div>
      </div>
    </div>
    <button class="console-exit" id="metal-exit" aria-label="退出橫向模式">✕ 退出橫向</button>
    </div>
    <div class="row" style="margin-top:8px">
      <button class="btn pri" id="metal-start">🚀 開始任務！</button>
      <button class="btn" id="metal-join">🙋 加入小隊</button>
      <button class="btn sm" id="metal-pause-btn">⏸ 暫停</button>
      <button class="btn sm pri" id="metal-bgm-btn">🎵 BGM：開</button>
      <button class="btn sm pri" id="metal-sfx-btn">🔊 音效：開</button>
      <label class="muted" style="font-size:12px;display:inline-flex;align-items:center;gap:4px">音量<input type="range" id="metal-vol" min="0" max="100" step="5" value="70" style="width:74px;vertical-align:middle" aria-label="鋼鐵突擊音量"></label>
      <button class="btn sm" id="metal-fs">⛶ 全螢幕</button>
      <button class="btn sm" id="metal-reset">回大廳</button>
      <button class="btn sm" id="metal-share">📣 公佈戰報</button>
    </div>
    <div class="row" style="margin-top:4px">
      <span class="muted">關卡：</span>
      <button class="btn sm pri" data-mstage="jungle">🌴 M1 叢林瀑布</button>
      <button class="btn sm" data-mstage="beach">🏖️ M2 搶灘殘骸</button>
      <button class="btn sm" data-mstage="desert">🏜️ M3 沙漠峽谷</button>
      <button class="btn sm" data-mstage="citadel">🏚️ M4 廢墟要塞</button>
    </div>
    <div class="row" style="margin-top:4px">
      <span class="muted">角色：</span>
      <button class="btn sm pri" data-mchar="0">🪖 赤隼（紅頭巾）</button>
      <button class="btn sm" data-mchar="1">🕶️ 蒼鏡（護目鏡）</button>
      <button class="btn sm" data-mchar="2">😎 影狼（墨鏡）</button>
      <button class="btn sm" data-mchar="3">💣 金雀（金髮頭帶）</button>
    </div>
    <div id="metal-roster" class="hist muted">目前尚無隊員，點「🙋 加入小隊」或直接「🚀 開始任務！」即可出擊（最多 4 人線上合作）！</div>
    <div class="muted hint-desk"><kbd>WASD</kbd>/<kbd>方向鍵</kbd> 移動瞄準・<kbd>J</kbd><kbd>Z</kbd><kbd>Space</kbd> 射擊・<kbd>K</kbd><kbd>X</kbd> 跳躍・<kbd>F</kbd><kbd>V</kbd> 小刀・<kbd>L</kbd><kbd>C</kbd> 手雷・<kbd>E</kbd><kbd>Shift</kbd> 戰車（<kbd>↓</kbd>+<kbd>E</kbd> 自爆）・<kbd>P</kbd>/<kbd>Esc</kbd> 暫停</div>
    <div class="muted hint-touch">手機：左側搖桿移動／斜上瞄準・右側按住射擊、跳躍、小刀（解救戰俘）、手雷、戰車（橫放或全螢幕更順手）</div>
  </section>

  <!-- 12. 🪢 節奏拔河（1v1 節奏＋卡牌對戰） -->
  <section class="panel card" id="p-tug">
    <div class="row" style="justify-content:space-between;align-items:center;margin-bottom:6px">
      <div id="tug-st" class="status">🪢 節奏拔河（1v1 對戰）・等待對手入座</div>
      <div id="tug-round-lbl" class="muted" style="font-size:12px"></div>
    </div>
    <div id="tug-stage" class="tug-stage">
      <canvas id="tug-cv"></canvas>
      <div class="tug-hud">
        <div class="tug-hud-side tug-hud-a">
          <div class="tug-team-name" id="tug-name-a">紅方</div>
          <div class="tug-team-score" id="tug-score-a">0</div>
          <div class="tug-energy" id="tug-energy-a"></div>
        </div>
        <div class="tug-hud-center">
          <div id="tug-callout" class="tug-callout"></div>
          <div id="tug-quality" class="tug-quality"></div>
          <div id="tug-countdown" class="tug-countdown"></div>
        </div>
        <div class="tug-hud-side tug-hud-b">
          <div class="tug-team-name" id="tug-name-b">藍方</div>
          <div class="tug-team-score" id="tug-score-b">0</div>
          <div class="tug-energy" id="tug-energy-b"></div>
        </div>
      </div>
      <div class="ftk-action-bar" id="tug-action-bar">
        <div class="ftk-sel-info">
          <div class="ftk-sel-title"><span id="tug-sel-name">🪢 穩健拉繩</span><span class="ftk-sel-acc" id="tug-sel-acc">80%</span><div class="ftk-slot-row" id="tug-slot-preview"></div></div>
          <div class="ftk-sel-desc" id="tug-sel-desc">3 格高命中拉繩，穩定推進</div>
        </div>
        <div class="ftk-focus-ctrl">
          <button class="ftk-focus-btn" id="tug-focus-minus" type="button" aria-label="減少專注">−</button>
          <span class="ftk-focus-lbl" id="tug-focus-lbl">⚡ 專注 0/3</span>
          <button class="ftk-focus-btn" id="tug-focus-plus" type="button" aria-label="增加專注">＋</button>
        </div>
        <div class="ftk-lock-wrap">
          <span class="ftk-timer" id="tug-timer">12s</span>
          <button class="ftk-lock-btn" id="tug-lock" type="button">🎲 鎖定拉繩！</button>
        </div>
      </div>
      <div id="tug-result" class="tug-result hidden" role="dialog" aria-label="拔河結算"></div>
      <div id="tug-loading" class="arcade-veil">
        <div class="av-card">
          <div class="av-crest">🪢</div>
          <div class="av-title">卡牌拔河 1v1</div>
          <div class="av-status">兩隊球員正走向立體拔河台…</div>
          <div class="av-bar"><div class="av-fill"></div></div>
          <div class="av-meta">8% · 桌遊舞台就位中</div>
        </div>
      </div>
    </div>
    <div class="tug-mybar">
      <span class="muted" style="font-size:12px;white-space:nowrap">⚡ 我的專注</span>
      <div class="tug-energy" id="tug-energy-me"></div>
      <span id="tug-streak" class="tug-streak"></span>
    </div>
    <div id="tug-cards" class="tug-cards">
      <button class="tug-card" data-card="steady" title="穩健拉繩"><span class="tug-card-emoji">🪢</span><span class="tug-card-name">穩健拉繩</span><span class="tug-card-cost">3格·80%</span></button>
      <button class="tug-card" data-card="power" title="全力猛拉"><span class="tug-card-emoji">💥</span><span class="tug-card-name">全力猛拉</span><span class="tug-card-cost">4格·65%</span></button>
      <button class="tug-card" data-card="wall" title="鐵壁防禦"><span class="tug-card-emoji">🛡️</span><span class="tug-card-name">鐵壁防禦</span><span class="tug-card-cost">3格·75%</span></button>
      <button class="tug-card" data-card="entangle" title="絆繩干擾"><span class="tug-card-emoji">⛓️</span><span class="tug-card-name">絆繩干擾</span><span class="tug-card-cost">3格·70%</span></button>
      <button class="tug-card" data-card="charge" title="聚氣回能"><span class="tug-card-emoji">✨</span><span class="tug-card-name">聚氣回能</span><span class="tug-card-cost">2格·85%</span></button>
      <button class="tug-card" data-card="ultimate" title="破釜沉舟（2⚡）"><span class="tug-card-emoji">🔥</span><span class="tug-card-name">破釜沉舟</span><span class="tug-card-cost">5格·2⚡</span></button>
    </div>
    <div class="row" style="margin-top:8px">
      <button class="btn pri" id="tug-start">🪢 開始對戰</button>
      <button class="btn sm" id="tug-mute">🔊 音效：開</button>
      <button class="btn sm" id="tug-reset">回大廳</button>
      <button class="btn sm" id="tug-leave">離開</button>
      <button class="btn sm" id="tug-share">📣 公佈戰報</button>
      <span class="muted" style="font-size:12px">點選前景 3D 卡牌 → 按 ＋/− 分配專注鎖定必中金格 → 按「鎖定拉繩」或空白鍵同步開獎！（數字鍵 1–6 選卡）</span>
    </div>
  </section>

  <!-- 13. 🐲 Boss 對決（2–4 人合作節奏拔河＋討伐 Boss） -->
  <section class="panel card" id="p-boss">
    <div class="row" style="justify-content:space-between;align-items:center;margin-bottom:6px">
      <div id="boss-st" class="status">🐲 Boss 對決（合作討伐）・等待隊友入座</div>
      <div id="boss-round-lbl" class="muted" style="font-size:12px"></div>
    </div>
    <div id="boss-stage" class="boss-stage">
      <canvas id="boss-cv"></canvas>
      <div class="boss-hud">
        <div class="boss-hp-wrap">
          <div class="boss-hp-name">🐲 岩魔・古拉</div>
          <div class="boss-hp-bar">
            <div class="boss-hp-fill" id="boss-hp-fill"></div>
            <span class="boss-hp-txt" id="boss-hp-txt"></span>
          </div>
          <span id="boss-ability" class="boss-ability"></span>
          <div id="boss-intent" class="boss-intent-banner">🪢 巨力反拉</div>
        </div>
        <div class="boss-hud-center">
          <div id="boss-callout" class="boss-callout"></div>
          <div id="boss-quality" class="boss-quality"></div>
          <div id="boss-countdown" class="boss-countdown"></div>
        </div>
        <div class="boss-hud-right">
          <div class="boss-flag-lbl">旗位（村方＋）</div>
          <div class="boss-flag-val" id="boss-flag">0</div>
        </div>
      </div>
      <div class="ftk-action-bar" id="boss-action-bar">
        <div class="ftk-sel-info">
          <div class="ftk-sel-title"><span id="boss-sel-name">🪢 合力拉繩</span><span class="ftk-sel-acc" id="boss-sel-acc">80%</span><div class="ftk-slot-row" id="boss-slot-preview"></div></div>
          <div class="ftk-sel-desc" id="boss-sel-desc">3 格高命中拉繩，穩定傷害</div>
        </div>
        <div class="ftk-focus-ctrl">
          <button class="ftk-focus-btn" id="boss-focus-minus" type="button" aria-label="減少專注">−</button>
          <span class="ftk-focus-lbl" id="boss-focus-lbl">⚡ 專注 0/3</span>
          <button class="ftk-focus-btn" id="boss-focus-plus" type="button" aria-label="增加專注">＋</button>
        </div>
        <div class="ftk-lock-wrap">
          <span class="ftk-timer" id="boss-timer">14s</span>
          <button class="ftk-lock-btn" id="boss-lock" type="button">🎲 鎖定出擊！</button>
        </div>
      </div>
      <div id="boss-result" class="boss-result hidden" role="dialog" aria-label="討伐結算"></div>
      <div id="boss-loading" class="arcade-veil">
        <div class="av-card">
          <div class="av-crest">🐲</div>
          <div class="av-title">Boss 對決</div>
          <div class="av-status">岩魔正從深處甦醒…</div>
          <div class="av-bar"><div class="av-fill"></div></div>
          <div class="av-meta">8% · 討伐隊集合中</div>
        </div>
      </div>
    </div>
    <div class="boss-mybar">
      <span class="muted" style="font-size:12px;white-space:nowrap">⚡ 我的專注</span>
      <div class="boss-energy" id="boss-energy-me"></div>
      <span id="boss-streak" class="boss-streak"></span>
    </div>
    <div id="boss-team" class="boss-team"></div>
    <div id="boss-cards" class="boss-cards">
      <button class="boss-card" data-card="steady" title="合力拉繩"><span class="boss-card-emoji">🪢</span><span class="boss-card-name">合力拉繩</span><span class="boss-card-cost">3格·80%</span></button>
      <button class="boss-card" data-card="power" title="全力重擊"><span class="boss-card-emoji">💥</span><span class="boss-card-name">全力重擊</span><span class="boss-card-cost">4格·65%</span></button>
      <button class="boss-card" data-card="smash" title="破盾重錘"><span class="boss-card-emoji">🔨</span><span class="boss-card-name">破盾重錘</span><span class="boss-card-cost">3格·破盾</span></button>
      <button class="boss-card" data-card="guard" title="守護結界"><span class="boss-card-emoji">🛡️</span><span class="boss-card-name">守護結界</span><span class="boss-card-cost">3格·擋震</span></button>
      <button class="boss-card" data-card="rally" title="全村鼓舞（1⚡）"><span class="boss-card-emoji">🔥</span><span class="boss-card-name">全村鼓舞</span><span class="boss-card-cost">4格·1⚡</span></button>
    </div>
    <div class="row" style="margin-top:8px">
      <button class="btn pri" id="boss-start">⚔️ 開始討伐</button>
      <button class="btn sm" id="boss-mute">🔊 音效：開</button>
      <button class="btn sm" id="boss-reset">回大廳</button>
      <button class="btn sm" id="boss-leave">離開</button>
      <button class="btn sm" id="boss-share">📣 公佈戰報</button>
      <span class="muted" style="font-size:12px">看上方 Boss 預告 → 選前景 3D 卡牌 → 按 ＋/− 鎖定專注金格 → 同步開獎！（數字鍵 1–5 選卡）</span>
    </div>
  </section>

  <!-- 14. 🐠 精品 3D 水族箱（個人雲端存檔＋島嶼星幣／釣魚連動） -->
  <section class="panel card" id="p-aquarium">
    <div id="aq-wrap">
      <div id="aq-stage"></div>
      <div id="aq-hall-labels"></div>
      <div id="aq-loading">
        <div class="aq-ld-surface"></div>
        <div class="aq-ld-caustics"></div>
        <div class="aq-ld-rays"></div>
        <div class="aq-ld-bubbles"><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span><span></span></div>
        <div class="aq-ld-card">
          <div class="aq-ld-crest">🔱</div>
          <div class="aq-ld-title">波塞頓巴洛克海洋博物館</div>
          <div id="aq-ld-status">正在推開海洋博物館的銅製大門…</div>
          <div class="aq-ld-bar"><div id="aq-ld-fill"></div></div>
          <div id="aq-ld-meta">陽光正穿透玻璃穹頂灑落水面…</div>
        </div>
      </div>
      <div class="aq-hud-top">
        <div class="aq-pill">
          <button class="btn sm hidden" id="aq-back-hall-btn" style="padding:3px 8px;font-size:11px">← 大廳</button>
          <span id="aq-name" style="color:#fff">🏛️ 波塞頓海神大廳</span>
          <span>⭐ <b id="aq-coins">45</b></span>
        </div>
        <div class="aq-pill" id="aq-stats">
          <span>💧 清澈 96%</span><span>🐋 環狀群組巨缸</span>
        </div>
      </div>
      <div id="aq-hall-bar">
        <span style="font-size:11px;color:#e7dac2">WASD／點擊地板走動・點大缸／水母牆觀賞</span>
        <button class="btn sm pri" id="aq-hall-ring-btn">🔍 觀賞波塞頓大缸</button>
        <button class="btn sm" id="aq-hall-jelly-btn">🪼 觀賞水母牆</button>
        <button class="btn sm" id="aq-hall-feed-btn">🌾 餵食大缸</button>
        <button class="btn sm" id="aq-hall-emote-btn">💬 打招呼</button>
        <button class="btn sm" id="aq-hall-mine-btn">✨ 我的魚缸</button>
        <button class="btn sm" id="aq-hall-exit-btn" title="離開水族館返回幸運島">🏝️ 返回島嶼</button>
        <button class="btn sm" id="aq-hall-reset-btn" title="重置視角">🎯</button>
      </div>
      <div id="aq-drawer" class="hidden">
        <div class="aq-drawer-hd">
          <button class="btn sm pri aq-dtab" data-dt="fish">🐠 魚群</button>
          <button class="btn sm aq-dtab" data-dt="decor">🌿 造景</button>
          <button class="btn sm aq-dtab" data-dt="book">📖 圖鑑</button>
          <button class="btn sm aq-dtab" data-dt="island">🏝️ 島嶼魚獲</button>
          <button class="btn sm" id="aq-drawer-close" style="margin-left:auto">✕</button>
        </div>
        <div id="aq-drawer-body"></div>
      </div>
      <div class="aq-hud-bot hidden" id="aq-tank-bar">
        <button class="btn sm pri aq-nonzen" id="aq-feed-btn">🌾 餵食</button>
        <button class="btn sm aq-nonzen aq-owner-only" id="aq-scrub-btn">🧽 刮青苔</button>
        <button class="btn sm aq-nonzen aq-owner-only" id="aq-wc-btn">💧 換水</button>
        <button class="btn sm aq-nonzen aq-owner-only" id="aq-breed-btn">🥚 繁殖</button>
        <button class="btn sm aq-nonzen aq-owner-only" id="aq-pearl-btn">🦪 珍珠</button>
        <button class="btn sm aq-nonzen aq-owner-only" id="aq-shop-btn">🛍️ 商店/圖鑑</button>
        <button class="btn sm aq-nonzen" id="aq-macro-btn">🔍 微距</button>
        <button class="btn sm" id="aq-timelapse-btn">⏱ 縮時</button>
        <button class="btn sm" id="aq-zen-btn">🧘 觀賞</button>
      </div>
    </div>
  </section>

  <!-- 5. 群組投票與活動報名（福委會完整版） -->
  <section class="panel card" id="p-poll">
    <div id="poll-title" class="status"></div>
    <div id="poll-meta" class="muted" style="text-align:center;margin-bottom:6px"></div>
    <div id="poll-list"></div>
    <div class="row">
      <input id="poll-new-opt" type="text" placeholder="新增選項…" style="flex:1;margin:0">
      <button class="btn sm" id="poll-add">＋新增選項</button>
    </div>
    <div class="row">
      <button class="btn sm" id="poll-copy">📋 複製名單</button>
      <button class="btn sm pri" id="poll-share">📣 公佈結果到群</button>
    </div>
    <details style="margin-top:8px">
      <summary class="muted" style="cursor:pointer">⚙️ 主揪設定（單多選／匿名／截單／開新投票）</summary>
      <div class="row" style="margin-top:6px">
        <button class="btn sm" id="poll-mode">單選中（點切多選）</button>
        <button class="btn sm" id="poll-anon">實名中（點切匿名）</button>
        <button class="btn sm warn" id="poll-close-toggle">結束投票</button>
      </div>
      <div class="row">
        <span class="muted">福委範本：</span>
        <button class="btn sm" data-ptpl="dinner">聚餐時間</button>
        <button class="btn sm" data-ptpl="trip">員工旅遊</button>
        <button class="btn sm" data-ptpl="signup">限額報名</button>
        <button class="btn sm" data-ptpl="survey">匿名調查</button>
      </div>
      <input id="poll-edit-title" type="text" placeholder="新投票題目">
      <input id="poll-edit-cap" type="text" placeholder="每項名額上限（留空不限，例如 8）">
      <textarea id="poll-edit-opts" rows="3" placeholder="選項（每行一項，留空則只改題目）"></textarea>
      <div class="row">
        <button class="btn pri sm" id="poll-create">套用新投票</button>
      </div>
    </details>
  </section>

  <!-- 6. 尾牙抽獎機／幸運輪盤 -->
  <section class="panel card" id="p-wheel">
    <div id="wheel-st" class="status">點擊「🎡 單抽轉盤」或「🎁 連抽 N 名」，全場同步開獎！</div>
    <div class="wheel-box">
      <div class="pointer"></div>
      <canvas id="wheel-cv" width="264" height="264"></canvas>
    </div>
    <div class="row">
      <button class="btn pri" id="wheel-spin">🎡 單抽轉盤</button>
      <button class="btn" id="wheel-norep">不重複抽：開</button>
      <button class="btn" id="wheel-restore">還原名單</button>
      <button class="btn" id="wheel-share">📣 公佈得獎</button>
    </div>
    <div class="row" style="background:var(--bg);padding:8px;border-radius:10px;border:1px solid var(--bd)">
      <input id="wheel-prize" type="text" placeholder="獎項名稱（如：頭獎 AirPods）" style="flex:2;margin:0">
      <input id="wheel-count" type="text" value="1" placeholder="人數" style="width:52px;flex:none;text-align:center;margin:0">
      <button class="btn pri sm" id="wheel-draw-n">🎁 連抽 N 名</button>
    </div>
    <div class="row" style="background:var(--bg);padding:8px;border-radius:10px;border:1px solid var(--bd)">
      <button class="btn sm pri" id="wheel-pool-toggle">🙋 我要參加抽獎</button>
      <button class="btn sm" id="wheel-pool-use">載入獎池到轉盤</button>
    </div>
    <div id="wheel-pool-view" class="muted" style="margin:4px 0">自助獎池（0 人）：尚無人報名</div>
    <div class="row" style="justify-content:space-between;margin-top:8px">
      <span class="muted" style="font-weight:700">🏆 得獎總表</span>
      <button class="btn sm" id="wheel-copy-winners">📋 複製得獎總表</button>
    </div>
    <div id="wheel-winners" class="hist muted">尚無得獎紀錄</div>
    <div class="muted" style="margin-top:6px;font-weight:700">📜 轉盤歷史</div>
    <div id="wheel-hist" class="hist muted">尚無抽獎紀錄</div>
    <details style="margin-top:8px">
      <summary class="muted" style="cursor:pointer">⚙️ 主揪名單與彩排管理（清空獎池／清除彩排紀錄）</summary>
      <div class="row" style="margin-top:6px">
        <span class="muted">範本：</span>
        <button class="btn sm" data-tpl="lunch">午餐</button>
        <button class="btn sm" data-tpl="pay">誰買單</button>
        <button class="btn sm" data-tpl="tea">下午茶</button>
        <button class="btn sm" data-tpl="truth">大冒險</button>
      </div>
      <textarea id="wheel-items" rows="3" placeholder="每行一個選項或抽獎名單"></textarea>
      <div class="row">
        <button class="btn sm pri" id="wheel-save">套用自訂名單</button>
        <button class="btn sm warn" id="wheel-clear-winners">🧹 清除彩排紀錄</button>
        <button class="btn sm danger" id="wheel-pool-clear">清空自助獎池</button>
      </div>
    </details>
  </section>

  <!-- 8. 🧋 福委團購／下午茶點餐 -->
  <section class="panel card" id="p-order">
    <div id="order-title" class="status">🧋 下午茶團購</div>
    <div id="order-meta" class="muted" style="text-align:center;margin-bottom:6px"></div>
    <div style="background:var(--bg);padding:8px;border-radius:10px;border:1px solid var(--bd);margin:6px 0">
      <div class="muted" style="font-weight:700;margin-bottom:4px">我要點餐</div>
      <select id="order-item-sel"></select>
      <div class="row" style="margin:4px 0 0">
        <input id="order-note" type="text" placeholder="備註（如：微糖去冰、加珍珠）" style="flex:2;margin:0">
        <input id="order-extra" type="text" placeholder="+加價" title="加料加價（元）" style="width:58px;flex:none;text-align:center;margin:0">
        <input id="order-qty" type="text" value="1" title="數量" style="width:42px;flex:none;text-align:center;margin:0">
        <button class="btn pri sm" id="order-add">＋點餐</button>
      </div>
      <div class="row" style="margin:6px 0 0;justify-content:flex-start">
        <span class="muted" style="font-size:11px">快選：</span>
        <button class="btn sm" data-ntag="無糖">無糖</button>
        <button class="btn sm" data-ntag="微糖">微糖</button>
        <button class="btn sm" data-ntag="去冰">去冰</button>
        <button class="btn sm" data-ntag="少冰">少冰</button>
        <button class="btn sm" data-ntag="加珍珠" data-nextra="10">加珍珠+$10</button>
      </div>
    </div>
    <div class="row" style="margin-top:6px">
      <button class="btn sm" id="order-copy-shop">📋 複製給店家</button>
      <button class="btn sm" id="order-share-shop">📣 公佈店家單</button>
      <button class="btn sm" id="order-share-bill">💰 公佈收款單</button>
    </div>
    <div class="muted" style="margin-top:8px;font-weight:700">🧾 店家品項彙總</div>
    <div id="order-shop-view" class="hist muted">尚無人點餐</div>
    <div class="muted" style="margin-top:8px;font-weight:700">💰 個人收款清單（點擊切換已收款）</div>
    <div id="order-bill-view" class="hist muted">尚無人點餐</div>
    <details style="margin-top:8px">
      <summary class="muted" style="cursor:pointer">⚙️ 主揪設定（截單／常用店家範本／開新團購）</summary>
      <div class="row" style="margin-top:6px">
        <button class="btn sm warn" id="order-close-toggle">截單</button>
        <button class="btn sm danger" id="order-clear">清空點餐紀錄</button>
      </div>
      <div class="row">
        <span class="muted">常用菜單：</span>
        <button class="btn sm" data-otpl="drinks">五十嵐</button>
        <button class="btn sm" data-otpl="coffee">咖啡輕食</button>
        <button class="btn sm" data-otpl="bento">午餐便當</button>
      </div>
      <input id="order-edit-shop" type="text" placeholder="店名（如：五十嵐、梁社漢）">
      <div class="row" style="margin:2px 0">
        <input id="order-edit-deadline" type="text" placeholder="預計截單時間（如：15:00）" style="flex:1;margin:0">
        <input id="order-edit-pay" type="text" placeholder="收款方式（如：Line Pay / 找小明）" style="flex:1;margin:0">
      </div>
      <textarea id="order-edit-menu" rows="4" placeholder="每行一個品項＋價格，例如：&#10;珍珠奶茶 60&#10;四季春青茶 35&#10;排骨便當 110"></textarea>
      <div class="row">
        <button class="btn pri sm" id="order-create">建立／更新團購單</button>
      </div>
    </details>
  </section>

  <!-- 9. 🎲 活動隨機分組 -->
  <section class="panel card" id="p-team">
    <div id="team-title" class="status">🎲 活動隨機分組</div>
    <div class="row" style="margin-top:0">
      <button class="btn pri sm" id="team-join-toggle">🙋 加入分組</button>
      <select id="team-mode" style="width:auto;margin:0;padding:4px 6px;font-size:12px">
        <option value="byGroups">分幾組</option>
        <option value="bySize">每組幾人</option>
      </select>
      <input id="team-count" type="text" value="2" style="width:46px;flex:none;text-align:center;margin:0">
      <button class="btn pri sm" id="team-shuffle">🎲 開始分組</button>
    </div>
    <div id="team-members-view" class="muted" style="margin:6px 0">目前名單（0 人）：尚無人加入</div>
    <div class="row" style="justify-content:space-between;margin-top:6px">
      <span class="muted" style="font-weight:700">分組結果</span>
      <div style="display:flex;gap:6px">
        <button class="btn sm" id="team-copy">📋 複製結果</button>
        <button class="btn sm" id="team-share">📣 公佈到群</button>
      </div>
    </div>
    <div id="team-result" class="hist muted">尚未分組</div>
    <details style="margin-top:8px">
      <summary class="muted" style="cursor:pointer">⚙️ 主揪設定（補名單／改標題／清空）</summary>
      <input id="team-edit-title" type="text" placeholder="活動名稱（如：尾牙桌次、密室逃脫分組）">
      <textarea id="team-extra-names" rows="3" placeholder="額外名單（每行一人，會與上方已報名成員合併分組）"></textarea>
      <div class="row">
        <button class="btn sm pri" id="team-save-extra">套用名單與標題</button>
        <button class="btn sm danger" id="team-clear">清空分組</button>
      </div>
    </details>
  </section>

  <!-- 7. 全群總排行榜 -->
  <section class="panel card" id="p-rank">
    <div class="row" style="justify-content:space-between">
      <b id="rank-heading">🏆 全群跨局總排行榜（第 1 季）</b>
      <div style="display:flex;gap:6px">
        <button class="btn sm" id="rank-refresh">🔄 重新整理</button>
        <button class="btn sm" id="rank-copy">📋 複製榜單</button>
        <button class="btn pri sm" id="rank-share">📣 公佈到群</button>
      </div>
    </div>
    <div class="muted" style="margin:6px 0 4px;font-weight:700">🏅 對戰總勝場榜（井字棋＋黑白棋＋猜拳）</div>
    <div id="rank-overall" class="hist muted">尚無對戰勝場紀錄</div>
    <div class="muted" style="margin:10px 0 4px;font-weight:700">🧱 本季俄羅斯方塊最高分</div>
    <div id="rank-tetris" class="hist muted">尚無方塊紀錄</div>
    <div class="muted" style="margin:10px 0 4px;font-weight:700">🏎️ 本季城市競速最速榜</div>
    <div id="rank-racing" class="hist muted">尚無完賽紀錄</div>
    <div class="muted" style="margin:10px 0 4px;font-weight:700">🪖 本季鋼鐵突擊最高分</div>
    <div id="rank-metal" class="hist muted">尚無通關紀錄</div>
    <div class="muted" style="margin:10px 0 4px;font-weight:700">📜 近期對戰紀錄</div>
    <div id="rank-recent" class="hist muted">尚無對戰紀錄</div>
    <div class="muted" style="margin:10px 0 4px;font-weight:700">🏛️ 歷屆賽季冠軍</div>
    <div id="rank-seasons" class="hist muted">尚無歷史賽季</div>
    <div class="row" style="justify-content:flex-end;margin-top:8px">
      <button class="btn sm danger" id="rank-reset-season">🏁 結算本季並開新賽季（群主）</button>
    </div>
  </section>
</div>
<div id="toast" class="toast"></div>

<script>
const $ = (id) => document.getElementById(id)
const api = window.LuckyTalkWebApp
const applyTheme = (t) => (document.documentElement.dataset.theme = t === 'dark' ? 'dark' : 'light')
if (api) {
  api.ready && api.ready()
  api.getTheme && api.getTheme().then(applyTheme).catch(() => {})
  api.onThemeChanged && api.onThemeChanged(applyTheme)
}

// ── Toast & SFX ──
let toastTimer = null
function showToast(msg) {
  const el = $('toast')
  el.textContent = msg
  el.classList.add('show')
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200)
}
const SFX_STORE_KEY = 'arcade.sfxOn'
let sfxOn = true
try {
  const savedSfx = localStorage.getItem(SFX_STORE_KEY)
  if (savedSfx === '0' || savedSfx === '1') sfxOn = savedSfx === '1'
} catch {}
let audioCtx = null
const sfxListeners = new Set()
function syncSfxBtn() {
  const b = $('btn-sfx')
  if (!b) return
  b.textContent = sfxOn ? '🔊' : '🔇'
  b.title = sfxOn ? '全域音效：開（點擊靜音全部遊戲）' : '全域音效：關（點擊恢復音效）'
}
syncSfxBtn()
$('btn-sfx').onclick = () => {
  sfxOn = !sfxOn
  try { localStorage.setItem(SFX_STORE_KEY, sfxOn ? '1' : '0') } catch {}
  syncSfxBtn()
  for (const fn of sfxListeners) {
    try { fn(sfxOn) } catch {}
  }
  showToast(sfxOn ? '🔊 已開啟全域音效' : '🔇 已靜音全部遊戲')
}
const REDUCED_MOTION_KEY = 'arcade.reducedMotion'
let reducedMotion = false
try {
  const rm = localStorage.getItem(REDUCED_MOTION_KEY)
  if (rm === '1' || rm === '0') reducedMotion = rm === '1'
  else if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) reducedMotion = true
} catch {}
function syncMotionBtn() {
  const bm = $('btn-motion')
  if (!bm) return
  bm.textContent = reducedMotion ? '🫧' : '✨'
  bm.title = reducedMotion ? '降低動態效果：開（點擊恢復標準動態）' : '降低動態效果：關（點擊減少震動與閃光）'
}
syncMotionBtn()
if ($('btn-motion')) {
  $('btn-motion').onclick = () => {
    reducedMotion = !reducedMotion
    try { localStorage.setItem(REDUCED_MOTION_KEY, reducedMotion ? '1' : '0') } catch {}
    syncMotionBtn()
    showToast(reducedMotion ? '🫧 已開啟降低動態效果' : '✨ 已恢復標準動態效果')
  }
}
function beep(freq = 520, dur = 0.06, type = 'sine') {
  if (!sfxOn) return
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)()
    const o = audioCtx.createOscillator(), g = audioCtx.createGain()
    o.type = type; o.frequency.value = freq
    g.gain.setValueAtTime(0.08, audioCtx.currentTime)
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur)
    o.connect(g); g.connect(audioCtx.destination)
    o.start(); o.stop(audioCtx.currentTime + dur)
  } catch {}
}

// ── InitData + 5 分鐘自動續票 ──
const hashM = /(?:^#|&)ltWebAppData=([^&]*)/.exec(location.hash)
let initData = hashM ? decodeURIComponent(hashM[1]) : ''
addEventListener('hashchange', () => { if (location.hash.includes('ltWebAppData=')) location.reload() })
const qs = new URLSearchParams(location.search)
const queryHub = qs.get('hub') || qs.get('game') || ''
const queryTitle = qs.get('title') || ''
const initTab = qs.get('tab') || 'island'

let hubId = ''
let me = { uid: '', name: '' }
let state = null
let currentTab = initTab
let lastTetMode = null
let lastSpinId = 0
let lastGarbageSeq = 0
let wheelAngle = 0
let renewing = null

async function renewInitData() {
  if (!api || !api.getInitData) return false
  if (renewing) return renewing
  renewing = (async () => {
    try {
      const fresh = await api.getInitData()
      if (fresh) {
        initData = fresh
        showToast('已自動續簽身分票據')
        return true
      }
    } catch (e) {
      showToast('票據續簽失敗，請重開視窗')
    } finally {
      renewing = null
    }
    return false
  })()
  return renewing
}

async function post(path, body = {}, retried = false) {
  const r = await fetch('/api/arcade/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ initData, hubId, ...body }),
  })
  if (r.status === 401 && !retried) {
    const ok = await renewInitData()
    if (ok) return post(path, body, true)
  }
  const d = await r.json()
  if (d.state) renderAll(d.state)
  else if (d.tug && state) state.tug = d.tug // 拔河高頻回應只帶 tug：同步快取，渲染由客戶端 applyState 負責
  else if (d.tugBoss && state) state.tugBoss = d.tugBoss // Boss 高頻回應只帶 tugBoss
  return d
}

// ── WebSocket 即時通道（Cloud Run 直連 wss://，本機同源 ws://，斷線自動降級 HTTP）──
let arcadeWs = null
let arcadeWsOpen = false
let wsRetryMs = 1000
let wsRetryTimer = null
let wsPingTimer = null
const wsListeners = new Set()

const WS_ORIGIN_CFG = __WS_ORIGIN__
function getWsEndpoint() {
  const q = '?hub=' + encodeURIComponent(hubId) + '&initData=' + encodeURIComponent(initData)
  if (WS_ORIGIN_CFG) return WS_ORIGIN_CFG + '/ws/arcade' + q
  // Legacy default fallback (prefer setting WS_ORIGIN env var for new deployments)
  if (location.hostname === 'hi-friend-9c21a.web.app' || location.hostname === 'hi-friend-9c21a.firebaseapp.com') {
    return 'wss://luckytalk-h5-arcade-680842329921.asia-east1.run.app/ws/arcade' + q
  }
  const proto = location.protocol === 'https:' ? 'wss://' : 'ws://'
  return proto + location.host + '/ws/arcade' + q
}

let connMode = 'local'
function updateConnPill(mode) {
  connMode = mode
  const cp = $('conn-pill')
  if (!cp) return
  if (mode === 'local' || !hubId || !initData) {
    cp.style.display = 'none'
    return
  }
  cp.style.display = ''
  if (mode === 'ws') cp.textContent = '🟢 即時'
  else if (mode === 'http') cp.textContent = '🟡 重連中'
  else cp.textContent = '🔴 離線'
}
window.addEventListener('online', () => { if (hubId && initData) updateConnPill(arcadeWsOpen ? 'ws' : 'http') })
window.addEventListener('offline', () => { if (hubId && initData) updateConnPill('offline') })
window.addEventListener('gamepadconnected', () => showToast('🎮 已偵測到手把連線！'))

function connectArcadeWs() {
  if (!hubId || !initData) return
  if (arcadeWs && (arcadeWs.readyState === 0 || arcadeWs.readyState === 1)) return
  try {
    const ws = new WebSocket(getWsEndpoint())
    arcadeWs = ws
    ws.onopen = () => {
      arcadeWsOpen = true
      wsRetryMs = 1000
      updateConnPill('ws')
      if (wsPingTimer) clearInterval(wsPingTimer)
      wsPingTimer = setInterval(() => {
        if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'ping' }))
      }, 25000)
    }
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data)
        if (msg.type === 'tug' && msg.tug && state) state.tug = msg.tug
        if (msg.type === 'tugboss' && msg.tugBoss && state) state.tugBoss = msg.tugBoss
        for (const fn of wsListeners) fn(msg)
      } catch {}
    }
    const onDown = () => {
      arcadeWsOpen = false
      updateConnPill(navigator.onLine === false ? 'offline' : 'http')
      if (wsPingTimer) { clearInterval(wsPingTimer); wsPingTimer = null }
      if (wsRetryTimer) clearTimeout(wsRetryTimer)
      wsRetryTimer = setTimeout(() => {
        wsRetryMs = Math.min(5000, wsRetryMs * 2)
        connectArcadeWs()
      }, wsRetryMs)
    }
    ws.onclose = onDown
    ws.onerror = () => { try { ws.close() } catch {} }
  } catch {}
}

// ── Nav ──
function ensureArcadeBridge() {
  if (window.__ARCADE_BRIDGE__) return
  window.__ARCADE_BRIDGE__ = {
    post,
    switchTab,
    getCurrentTab: () => currentTab,
    getMe: () => me,
    getState: () => state,
    sfxOn: () => sfxOn,
    onSfxChange: (fn) => {
      if (typeof fn === 'function') sfxListeners.add(fn)
    },
    reducedMotion: () => reducedMotion,
    getConnState: () => connMode,
    haptic: (ms = 25, strong = 0.35, weak = 0.2) => {
      if (reducedMotion) return
      try { if (navigator.vibrate) navigator.vibrate(ms) } catch {}
      try {
        const pads = navigator.getGamepads ? navigator.getGamepads() : []
        for (const gp of pads) {
          if (gp && gp.vibrationActuator && gp.vibrationActuator.playEffect) {
            gp.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch(() => {})
            break
          }
        }
      } catch {}
    },
    readGamepad: () => {
      try {
        const pads = navigator.getGamepads ? navigator.getGamepads() : []
        for (const gp of pads) {
          if (!gp || !gp.connected) continue
          const ax = (i) => {
            const v = gp.axes && gp.axes[i] ? gp.axes[i] : 0
            return Math.abs(v) < 0.25 ? 0 : v
          }
          const btn = (i) => Boolean(gp.buttons && gp.buttons[i] && gp.buttons[i].pressed)
          const val = (i) => (gp.buttons && gp.buttons[i] ? gp.buttons[i].value || (gp.buttons[i].pressed ? 1 : 0) : 0)
          return {
            connected: true,
            lx: ax(0), ly: ax(1),
            dpadL: btn(14), dpadR: btn(15), dpadU: btn(12), dpadD: btn(13),
            a: btn(0), b: btn(1), x: btn(2), y: btn(3),
            lb: btn(4), rb: btn(5), lt: val(6), rt: val(7),
            select: btn(8), start: btn(9),
          }
        }
      } catch {}
      return null
    },
    getAudioCtx: () => {
      try { audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)(); return audioCtx } catch { return null }
    },
    toast: showToast,
    isWsOpen: () => arcadeWsOpen && Boolean(arcadeWs && arcadeWs.readyState === 1),
    sendWs: (type, data) => {
      if (!arcadeWs || arcadeWs.readyState !== 1) return false
      try {
        arcadeWs.send(JSON.stringify({ type, data }))
        return true
      } catch {
        return false
      }
    },
    onWsMessage: (fn) => {
      if (typeof fn === 'function') wsListeners.add(fn)
    },
  }
}
const veilTimers = {}
const veilDoneMap = {}
const veilPctMap = {}
function veilSet(id, pct, status, meta) {
  if (veilDoneMap[id]) return
  const el = $(id)
  if (!el) return
  const clamped = Math.max(4, Math.min(100, Math.round(pct)))
  veilPctMap[id] = clamped
  const fill = el.querySelector('.av-fill')
  const st = el.querySelector('.av-status')
  const mt = el.querySelector('.av-meta')
  if (fill) fill.style.width = clamped + '%'
  if (status && st) st.textContent = status
  if (meta && mt) mt.textContent = meta
}
function veilDone(id, status) {
  if (veilDoneMap[id]) return
  veilDoneMap[id] = true
  if (veilTimers[id]) { clearInterval(veilTimers[id]); delete veilTimers[id] }
  const el = $(id)
  if (!el) return
  const fill = el.querySelector('.av-fill')
  const st = el.querySelector('.av-status')
  const mt = el.querySelector('.av-meta')
  if (fill) fill.style.width = '100%'
  if (status && st) st.textContent = status
  if (mt) mt.textContent = '100% · 已就緒'
  el.classList.add('av-done')
  setTimeout(() => { el.style.display = 'none' }, 580)
}
function veilError(id, msg, meta) {
  if (veilTimers[id]) { clearInterval(veilTimers[id]); delete veilTimers[id] }
  veilDoneMap[id] = false
  const el = $(id)
  if (!el) return
  el.classList.remove('av-done')
  el.style.display = 'flex'
  const st = el.querySelector('.av-status')
  const mt = el.querySelector('.av-meta')
  if (st) st.textContent = msg
  if (mt) mt.textContent = meta || '請重新整理頁面或切換分頁重試'
}
function veilStart(id, status, meta) {
  veilDoneMap[id] = false
  const el = $(id)
  if (el) {
    el.classList.remove('av-done')
    el.style.display = 'flex'
  }
  veilSet(id, 12, status, meta || '12% · 正在前往島嶼')
  if (veilTimers[id]) clearInterval(veilTimers[id])
  veilTimers[id] = setInterval(() => {
    const cur = veilPctMap[id] || 12
    if (cur >= 86) return
    const next = cur + Math.max(1.2, (86 - cur) * 0.14)
    veilSet(id, next, null, Math.round(next) + '% · 正在靠近目的地…')
  }, 140)
  setTimeout(() => { if (!veilDoneMap[id]) veilDone(id) }, 10000)
}
window.__ARCADE_VEIL__ = { start: veilStart, set: veilSet, done: veilDone, error: veilError }

let islandScriptLoaded = false
function ensureIslandScript() {
  if (islandScriptLoaded) return
  islandScriptLoaded = true
  ensureArcadeBridge()
  veilStart('isl-loading', '遠方海面浮現幸運群島的輪廓…', '12% · 順著海風靠岸中')
  const sc = document.createElement('script')
  sc.src = '/api/arcade/assets/island.js?v=__ISLAND_VER__'
  sc.onerror = () => {
    islandScriptLoaded = false
    veilError('isl-loading', '海霧有點太濃了，暫時靠不了岸', '請重新整理或改用上方「📋 選單」')
  }
  document.body.appendChild(sc)
}
let raceScriptLoaded = false
function ensureRaceScript() {
  if (raceScriptLoaded) return
  raceScriptLoaded = true
  ensureArcadeBridge()
  veilStart('race-loading', '技師正在檢查胎壓與暖胎…', '12% · 駛向起跑格')
  const sc = document.createElement('script')
  sc.src = '/api/arcade/assets/racing.js?v=__RACING_VER__'
  sc.onload = () => {
    veilSet('race-loading', 92, '引擎低鳴，準備迎接起跑燈號…', '92% · 準備發車')
    requestAnimationFrame(() => requestAnimationFrame(() => veilDone('race-loading', '起跑線已就緒！')))
  }
  sc.onerror = () => {
    raceScriptLoaded = false
    veilError('race-loading', '賽道目前封閉維護中', '請重新整理或切換分頁重試')
  }
  document.body.appendChild(sc)
}
let metalScriptLoaded = false
function ensureMetalScript() {
  if (metalScriptLoaded) return
  metalScriptLoaded = true
  ensureArcadeBridge()
  veilStart('metal-loading', '降落傘緩緩落下，補給箱已就位…', '12% · 偵察前線營地')
  const sc = document.createElement('script')
  sc.src = '/api/arcade/assets/metalslug.js?v=__METALSLUG_VER__'
  sc.onload = () => {
    veilSet('metal-loading', 92, '小隊整裝完畢，戰車啟動中…', '92% · 準備出擊')
    requestAnimationFrame(() => requestAnimationFrame(() => veilDone('metal-loading', '行動開始！')))
  }
  sc.onerror = () => {
    metalScriptLoaded = false
    veilError('metal-loading', '前線通訊暫時中斷', '請重新整理或切換分頁重試')
  }
  document.body.appendChild(sc)
}
let tetrisScriptLoaded = false
function ensureTetrisScript() {
  if (tetrisScriptLoaded) return
  tetrisScriptLoaded = true
  ensureArcadeBridge()
  veilStart('tet-loading', '舞台音響緩緩升起，旋律正在醞釀…', '12% · 準備開場節拍')
  const sc = document.createElement('script')
  sc.src = '/api/arcade/assets/tetris.js?v=__TETRIS_VER__'
  sc.onload = () => {
    veilSet('tet-loading', 92, '聚光燈已鎖定中央舞台…', '92% · 準備開始')
    requestAnimationFrame(() => requestAnimationFrame(() => veilDone('tet-loading', '舞台已就緒！')))
  }
  sc.onerror = () => {
    tetrisScriptLoaded = false
    veilError('tet-loading', '舞台燈光暫時故障', '請重新整理或切換分頁重試')
  }
  document.body.appendChild(sc)
}
let tugScriptLoaded = false
function ensureTugScript() {
  if (tugScriptLoaded) return
  tugScriptLoaded = true
  ensureArcadeBridge()
  veilStart('tug-loading', '兩隊球員正走向拔河場…', '12% · 繩索就位中')
  const sc = document.createElement('script')
  sc.src = '/api/arcade/assets/tug.js?v=__TUG_VER__'
  sc.onload = () => {
    veilSet('tug-loading', 92, '旗幟豎起，節拍器啟動…', '92% · 準備拉繩')
    requestAnimationFrame(() => requestAnimationFrame(() => veilDone('tug-loading', '拔河場已就緒！')))
  }
  sc.onerror = () => {
    tugScriptLoaded = false
    veilError('tug-loading', '拔河場的繩索斷了', '請重新整理或切換分頁重試')
  }
  document.body.appendChild(sc)
}
let bossScriptLoaded = false
function ensureBossScript() {
  if (bossScriptLoaded) return
  bossScriptLoaded = true
  ensureArcadeBridge()
  veilStart('boss-loading', '岩魔正從深處甦醒…', '12% · 討伐隊集合中')
  const sc = document.createElement('script')
  sc.src = '/api/arcade/assets/boss.js?v=__BOSS_VER__'
  sc.onload = () => {
    veilSet('boss-loading', 92, '繩索架好，節拍器啟動…', '92% · 準備討伐')
    requestAnimationFrame(() => requestAnimationFrame(() => veilDone('boss-loading', '討伐場已就緒！')))
  }
  sc.onerror = () => {
    bossScriptLoaded = false
    veilError('boss-loading', '討伐場的繩索斷了', '請重新整理或切換分頁重試')
  }
  document.body.appendChild(sc)
}
let aquariumScriptLoaded = false
function ensureAquariumScript() {
  if (aquariumScriptLoaded) return
  aquariumScriptLoaded = true
  ensureArcadeBridge()
  const sc = document.createElement('script')
  sc.src = '/api/arcade/assets/aquarium.js?v=__AQUARIUM_VER__'
  sc.onerror = () => {
    aquariumScriptLoaded = false
    const ld = $('aq-loading')
    if (ld) {
      ld.style.display = 'flex'
      ld.textContent = '館門暫時打不開，請切換分頁重試或重新整理頁面'
    }
  }
  document.body.appendChild(sc)
}
function updateHeaderPill() {
  if (!state) return
  const name = me.name || '訪客'
  const isGameTab = ['ttt', 'oth', 'rps', 'tetris', 'race', 'metal', 'aquarium'].includes(currentTab)
  if (state.gameShared) {
    if (isGameTab) {
      $('me-pill').textContent = name + ' · 群組同房 ' + (state.gameOnline ?? state.online) + ' 人'
    } else {
      $('me-pill').textContent = name + ' · 本次活動 ' + state.online + ' 人'
    }
  } else {
    $('me-pill').textContent = name + ' · ' + state.online + ' 在線'
  }
}
function updateNavBadges(s) {
  const counts = {
    ttt: [s.ttt?.players?.X, s.ttt?.players?.O].filter(Boolean).length,
    oth: [s.oth?.players?.B, s.oth?.players?.W].filter(Boolean).length,
    rps: [s.rps?.players?.A, s.rps?.players?.B].filter(Boolean).length,
    tetris: (s.tetris?.ranking || []).filter((x) => x.alive && (!x.updatedAt || Date.now() - x.updatedAt < 120000)).length,
    race: Object.keys(s.race?.players || {}).length,
    metal: Object.keys(s.metal?.players || {}).length,
    tug: Object.keys(s.tug?.players || {}).length,
    boss: Object.keys(s.tugBoss?.players || {}).length,
  }
  const caps = { ttt: 2, oth: 2, rps: 2, race: 6, metal: 4, tug: 2, boss: 4 }
  document.querySelectorAll('#nav button[data-t]').forEach((b) => {
    const t = b.dataset.t
    if (!(t in counts)) return
    if (!b.dataset.label) b.dataset.label = b.textContent
    const n = counts[t]
    b.textContent = n > 0 ? b.dataset.label + ' (' + n + (caps[t] ? '/' + caps[t] : '') + ')' : b.dataset.label
  })
}
function switchTab(t) {
  const prevTab = currentTab
  currentTab = t
  if (hubId && initData && state && me && me.uid) {
    if (prevTab === 'race' && t !== 'race' && ((state.race && state.race.players && state.race.players[me.uid]) || (state.race && state.race.queuedPlayers && state.race.queuedPlayers[me.uid]))) {
      post('race/leave').catch(() => {})
    }
    if (prevTab === 'metal' && t !== 'metal' && state.metal && state.metal.players && state.metal.players[me.uid]) {
      post('metal/leave').catch(() => {})
    }
  }
  document.querySelectorAll('button[data-t]').forEach((b) => b.classList.toggle('active', b.dataset.t === t))
  document.querySelectorAll('.panel').forEach((p) => p.classList.toggle('active', p.id === 'p-' + t))
  document.body.classList.toggle('race-wide', t === 'island' || t === 'race' || t === 'metal' || t === 'tetris' || t === 'aquarium' || t === 'tug' || t === 'boss')
  document.body.classList.remove('landscape-off', 'landscape-force')
  if (t !== 'race' && t !== 'metal') document.body.classList.remove('in-play')
  const navEl = $('nav')
  if (navEl && t === 'island') navEl.classList.add('collapsed')
  updateHeaderPill()
  if (t === 'island') ensureIslandScript()
  if (t === 'rank') loadLeaderboard()
  if (t === 'race') ensureRaceScript()
  if (t === 'metal') ensureMetalScript()
  if (t === 'tetris') ensureTetrisScript()
  if (t === 'tug') ensureTugScript()
  if (t === 'boss') ensureBossScript()
  if (t === 'aquarium') ensureAquariumScript()
  if (window.__AQUARIUM_CTRL__) window.__AQUARIUM_CTRL__.setActive(t === 'aquarium')
  if (state && initialRenderDone) renderAll(state)
}
let lastLeaderboard = null
async function loadLeaderboard() {
  try {
    const q = hubId ? ('?hub=' + encodeURIComponent(hubId)) : ''
    const r = await fetch('/api/arcade/leaderboard' + q)
    const d = await r.json()
    if (!d.ok || !d.leaderboard) return
    const lb = d.leaderboard
    lastLeaderboard = lb
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
    const medals = ['🥇', '🥈', '🥉']
    $('rank-heading').textContent = '🏆 全群跨局總排行榜（第 ' + (lb.season || 1) + ' 季）'
    $('rank-overall').innerHTML = lb.overall.length
      ? lb.overall.map((p, i) => (medals[i] || (i + 1) + '.') + ' <b>' + esc(p.name) + '</b>：<b>' + p.totalWins + '</b> 勝（❌' + p.tttWins + ' / ⚫' + p.othWins + ' / ✊' + p.rpsWins + '）').join('<br>')
      : '尚無對戰勝場紀錄（打完一局井字棋、黑白棋或猜拳就會自動累計！）'
    $('rank-tetris').innerHTML = lb.tetris.length
      ? lb.tetris.map((p, i) => (medals[i] || (i + 1) + '.') + ' <b>' + esc(p.name) + '</b>：最高 <b>' + p.tetrisBestScore + '</b> 分（累計 ' + p.tetrisTotalLines + ' 行）').join('<br>')
      : '尚無方塊紀錄（玩一場俄羅斯方塊即自動寫入歷史最高分！）'
    const fmtRaceMs = (ms) => {
      const s = ms / 1000, m = Math.floor(s / 60), sec = Math.floor(s % 60), cs = Math.floor((ms % 1000) / 10)
      return String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0') + '.' + String(cs).padStart(2, '0')
    }
    const fmtRaceTracks = (tb) => {
      if (!tb) return ''
      const names = [['macau','澳門'],['macau_pro','澳門困難'],['sunset','夕陽'],['sunset_pro','夕陽困難'],['tokyo','東京'],['tokyo_pro','東京困難'],['alpine','阿爾卑斯'],['alpine_pro','阿爾卑斯困難']]
      const parts = names.filter(([id]) => tb[id] && tb[id].bestMs > 0).map(([id, lbl]) => lbl + ':' + (tb[id].bestMs / 1000).toFixed(2) + 's')
      return parts.length ? ' 〔' + parts.join(' · ') + '〕' : ''
    }
    $('rank-racing').innerHTML = (lb.racing && lb.racing.length)
      ? lb.racing.map((p, i) => (medals[i] || (i + 1) + '.') + ' <b>' + esc(p.name) + '</b>：最速 <b>' + fmtRaceMs(p.raceBestMs) + '</b>' + (p.raceBestTrack ? '（' + esc(p.raceBestTrack) + '）' : '') + ' · 冠軍 ' + (p.raceWins || 0) + ' 次' + fmtRaceTracks(p.raceTrackBest)).join('<br>')
      : '尚無完賽紀錄（跑完一場城市競速即自動寫入最速榜！）'
    const fmtDur = (ms) => {
      const sec = Math.floor((ms || 0) / 1000)
      return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0')
    }
    const fmtMetalStages = (sb) => {
      if (!sb) return ''
      const names = [['jungle','M1'],['beach','M2'],['desert','M3'],['citadel','M4']]
      const parts = names.filter(([id]) => (sb[id] || 0) > 0).map(([id, lbl]) => lbl + ':' + Number(sb[id]).toLocaleString())
      return parts.length ? ' 〔' + parts.join(' · ') + '〕' : ''
    }
    $('rank-metal').innerHTML = (lb.metal && lb.metal.length)
      ? lb.metal.map((p, i) => (medals[i] || (i + 1) + '.') + ' <b>' + esc(p.name) + '</b>：最高 <b>' + (p.metalBestScore || 0).toLocaleString() + '</b> 分（通關 ' + (p.metalClears || 0) + ' 次・單人 ' + (p.metalSoloClears || 0) + '／多人 ' + (p.metalMultiClears || 0) + (p.metalBestMs ? '・最快 ' + fmtDur(p.metalBestMs) + (p.metalBestStage ? '（' + esc(p.metalBestStage) + '）' : '') : '') + '）' + fmtMetalStages(p.metalStageBest)).join('<br>')
      : '尚無通關紀錄（與隊友通關鋼鐵突擊即自動寫入！）'
    $('rank-recent').innerHTML = lb.recentMatches.length
      ? lb.recentMatches.map((m) => esc(m.summary)).join('<br>')
      : '尚無對戰紀錄'
    $('rank-seasons').innerHTML = (lb.seasonHistory && lb.seasonHistory.length)
      ? lb.seasonHistory.map((sh) => '第 ' + sh.season + ' 季：對戰冠軍 ' + esc(sh.topOverall[0]?.name || '無') + ' / 方塊冠軍 ' + esc(sh.topTetris[0]?.name || '無') + (sh.topMetal && sh.topMetal.length ? ' / 鋼鐵冠軍 ' + esc(sh.topMetal[0].name) + '（' + (sh.topMetal[0].metalBestScore || 0).toLocaleString() + '分）' : '')).join('<br>')
      : '尚無歷史賽季'
  } catch {}
}
$('rank-refresh').onclick = () => loadLeaderboard()
$('rank-copy').onclick = async () => {
  if (!lastLeaderboard) { showToast('尚無排行資料'); return }
  const lb = lastLeaderboard
  const lines = ['🏆 第 ' + (lb.season || 1) + ' 季排行榜']
  if (lb.overall.length) {
    lines.push('【對戰總勝場】')
    lb.overall.forEach((p, i) => lines.push((i + 1) + '. ' + p.name + '：' + p.totalWins + '勝'))
  }
  if (lb.tetris.length) {
    lines.push('【俄羅斯方塊最高分】')
    lb.tetris.forEach((p, i) => lines.push((i + 1) + '. ' + p.name + '：' + p.tetrisBestScore + '分'))
  }
  if (lb.racing && lb.racing.length) {
    lines.push('【城市競速最速】')
    lb.racing.forEach((p, i) => lines.push((i + 1) + '. ' + p.name + '：' + (p.raceBestMs / 1000).toFixed(2) + '秒'))
  }
  if (lb.metal && lb.metal.length) {
    lines.push('【鋼鐵突擊最高分】')
    lb.metal.forEach((p, i) => lines.push((i + 1) + '. ' + p.name + '：' + p.metalBestScore + '分（通關' + (p.metalClears || 0) + '次）'))
  }
  try { await navigator.clipboard.writeText(lines.join('\\n')); showToast('已複製排行榜名單！') } catch { showToast('複製失敗') }
}
$('rank-share').onclick = () => post('leaderboard/share').then((d) => showToast(d.ok ? '已公佈排行榜到群組！' : (d.error || '公佈失敗')))
$('rank-reset-season').onclick = async () => {
  if (!confirm('確定要結算本季並開啟新賽季嗎？（本季冠軍會封存至歷屆紀錄，積分將歸零）')) return
  const d = await post('leaderboard/reset-season')
  showToast(d.ok ? '已結算本季並開啟第 ' + d.season + ' 季！' : (d.error || '只有群主可結算賽季'))
  if (d.ok) loadLeaderboard()
}
document.querySelectorAll('button[data-t]').forEach((b) => { b.onclick = () => { beep(440, 0.04); switchTab(b.dataset.t) } })
;['metal-exit', 'race-exit'].forEach((id) => {
  const el = $(id)
  if (el) el.addEventListener('click', (e) => {
    e.preventDefault()
    document.body.classList.add('landscape-off')
    document.body.classList.remove('landscape-force')
  })
})
const orientationMq = matchMedia('(orientation: landscape)')
const onOrientationChange = () => {
  if (!orientationMq.matches) document.body.classList.remove('landscape-off', 'landscape-force')
}
if (orientationMq.addEventListener) orientationMq.addEventListener('change', onOrientationChange)
else if (orientationMq.addListener) orientationMq.addListener(onOrientationChange)
const navToggleBtn = $('btn-nav-toggle')
if (navToggleBtn) navToggleBtn.onclick = () => { const n = $('nav'); if (n) n.classList.toggle('collapsed') }
switchTab(initTab)

// ── Build Grids ──
const tttBd = $('ttt-bd')
for (let i = 0; i < 9; i++) {
  const b = document.createElement('button')
  b.dataset.idx = String(i)
  b.onclick = () => { beep(600, 0.05); post('ttt/move', { index: i }) }
  tttBd.appendChild(b)
}
const othBd = $('oth-bd')
for (let i = 0; i < 64; i++) {
  const b = document.createElement('button')
  b.dataset.idx = String(i)
  b.onclick = () => { beep(500, 0.05); post('oth/move', { index: i }) }
  othBd.appendChild(b)
}

// Bind buttons
$('ttt-join').onclick = () => post('ttt/join')
$('ttt-swap').onclick = () => post('ttt/swap')
$('ttt-leave').onclick = () => post('ttt/leave')
$('ttt-resign').onclick = () => post('ttt/resign')
$('ttt-reset').onclick = () => post('ttt/reset')
$('ttt-clear').onclick = () => post('ttt/clear')

$('oth-join').onclick = () => post('oth/join')
$('oth-swap').onclick = () => post('oth/swap')
$('oth-leave').onclick = () => post('oth/leave')
$('oth-resign').onclick = () => post('oth/resign')
$('oth-reset').onclick = () => post('oth/reset')
$('oth-clear').onclick = () => post('oth/clear')

$('rps-join').onclick = () => post('rps/join')
$('rps-leave').onclick = () => post('rps/leave')
$('rps-reset').onclick = () => post('rps/reset')
$('rps-clear').onclick = () => post('rps/clear')
document.querySelectorAll('[data-bo]').forEach((b) => {
  b.onclick = () => post('rps/bestof', { bestOf: Number(b.dataset.bo) })
})
document.querySelectorAll('[data-rps]').forEach((b) => {
  b.onclick = () => { beep(660, 0.05); post('rps/pick', { pick: b.dataset.rps }) }
})

$('poll-mode').onclick = () => post('poll/toggle-multi')
$('poll-anon').onclick = () => post('poll/toggle-anon').then((d) => { if (!d.ok && d.error) showToast(d.error) })
$('poll-close-toggle').onclick = () => post('poll/toggle-close')
$('poll-add').onclick = () => {
  const label = $('poll-new-opt').value.trim()
  if (!label) return
  $('poll-new-opt').value = ''
  post('poll/add', { label })
}
document.querySelectorAll('[data-ptpl]').forEach((b) => {
  b.onclick = () => post('poll/template', { template: b.dataset.ptpl }).then(() => showToast('已套用福委範本'))
})
$('poll-create').onclick = () => {
  const title = $('poll-edit-title').value.trim()
  const capRaw = $('poll-edit-cap').value.trim()
  const capacity = capRaw ? Number(capRaw) : null
  const opts = $('poll-edit-opts').value.split(/\\r?\\n/).map((s) => s.trim()).filter(Boolean)
  if (!title && opts.length < 2 && !capRaw) { showToast('請輸入題目、名額或至少 2 個選項'); return }
  post('poll/create', { title, options: opts, capacity })
  $('poll-edit-title').value = ''; $('poll-edit-cap').value = ''; $('poll-edit-opts').value = ''
  showToast('已更新投票')
}
$('poll-copy').onclick = async () => {
  if (!state?.poll) return
  const po = state.poll
  const lines = ['選項,票數,名單']
  po.options.forEach((o) => lines.push('"' + o.label.replace(/"/g, '""') + '",' + o.voters.length + ',"' + (po.anonymous ? '匿名' : o.voters.map((v) => v.name).join('、')) + '"'))
  try { await navigator.clipboard.writeText(lines.join('\\n')); showToast('已複製投票名單 CSV！') } catch { showToast('複製失敗') }
}
$('poll-share').onclick = async () => { const r = await post('poll/share'); showToast(r.ok ? '已公佈到聊天室' : '公佈失敗') }

const WHEEL_TPLS = {
  lunch: ['拉麵 🍜','壽司 🍣','火鍋 🍲','披薩 🍕','漢堡 🍔','便當 🍱','牛肉麵 🥩','義大利麵 🍝'],
  pay: ['下一位說話的','上次請客的','抽到再轉一次','石頭剪刀布輸的','群主請客 👑','AA 制'],
  tea: ['珍珠奶茶 🧋','美式咖啡 ☕','水果茶 🍹','鹹酥雞 🍗','雞蛋糕 🧇','豆花 🍮'],
  truth: ['分享最近尷尬事','唱兩句歌 🎤','模仿一個表情符號','誇獎左邊的人','深蹲 5 下','喝一杯水 💧'],
}
document.querySelectorAll('[data-tpl]').forEach((b) => {
  b.onclick = () => post('wheel/items', { items: WHEEL_TPLS[b.dataset.tpl] })
})
$('wheel-spin').onclick = () => { beep(720, 0.07); post('wheel/spin', { prize: $('wheel-prize').value.trim() }) }
$('wheel-draw-n').onclick = () => {
  const count = Math.max(1, Math.min(20, Number($('wheel-count').value) || 1))
  const prize = $('wheel-prize').value.trim() || '幸運獎'
  beep(800, 0.08)
  post('wheel/draw', { count, prize }).then((d) => {
    if (d.picked && d.picked.length) showToast('🎉 ' + prize + '：' + d.picked.join('、'))
  })
}
$('wheel-pool-toggle').onclick = () => post('wheel/pool-toggle')
$('wheel-pool-use').onclick = () => post('wheel/pool-use').then((d) => showToast(d.ok ? '已載入獎池名單到轉盤' : (d.error || '獎池至少需 2 人')))
$('wheel-pool-clear').onclick = () => { if (confirm('確定清空自助獎池名單？')) post('wheel/pool-clear') }
$('wheel-clear-winners').onclick = () => { if (confirm('確定清除所有彩排／得獎紀錄？')) post('wheel/clear-winners').then(() => showToast('已清除彩排紀錄')) }
$('wheel-norep').onclick = () => post('wheel/toggle-norepeat')
$('wheel-restore').onclick = () => post('wheel/restore')
$('wheel-share').onclick = async () => { const r = await post('wheel/share'); showToast(r.ok ? '已公佈得獎名單到聊天室' : '公佈失敗') }
$('wheel-copy-winners').onclick = async () => {
  if (!state?.wheel?.winners?.length) { showToast('尚無得獎紀錄'); return }
  const txt = state.wheel.winners.map((w) => '【' + w.prize + '】' + w.names.join('、')).join('\\n')
  try { await navigator.clipboard.writeText(txt); showToast('已複製得獎總表！') } catch { showToast('複製失敗') }
}
$('wheel-save').onclick = () => {
  const items = $('wheel-items').value.split(/\\r?\\n/).map((s) => s.trim()).filter(Boolean)
  if (items.length < 2) { showToast('至少需要 2 個項目'); return }
  post('wheel/items', { items })
}

// ── Order (團購點餐) ──
$('order-close-toggle').onclick = () => post('order/toggle-close')
document.querySelectorAll('[data-ntag]').forEach((b) => {
  b.onclick = () => {
    const cur = $('order-note').value.trim()
    const tag = b.dataset.ntag
    if (!cur.includes(tag)) $('order-note').value = cur ? (cur + ' ' + tag) : tag
    if (b.dataset.nextra) {
      const prev = Number($('order-extra').value) || 0
      $('order-extra').value = String(prev + Number(b.dataset.nextra))
    }
  }
})
document.querySelectorAll('[data-otpl]').forEach((b) => {
  b.onclick = () => post('order/template', { template: b.dataset.otpl }).then(() => showToast('已套用常用店家菜單'))
})
$('order-add').onclick = () => {
  const itemId = $('order-item-sel').value
  const note = $('order-note').value.trim()
  const extraPrice = Math.max(0, Math.min(9999, Number($('order-extra').value) || 0))
  const qty = Math.max(1, Math.min(20, Number($('order-qty').value) || 1))
  if (!itemId) return
  beep(620, 0.05)
  post('order/add', { itemId, note, extraPrice, qty }).then((d) => {
    if (d.ok) { $('order-note').value = ''; $('order-extra').value = ''; $('order-qty').value = '1'; showToast('點餐成功！') }
  })
}
$('order-create').onclick = () => {
  const shopName = $('order-edit-shop').value.trim()
  const deadline = $('order-edit-deadline').value.trim()
  const payInfo = $('order-edit-pay').value.trim()
  const menuText = $('order-edit-menu').value.trim()
  if (!shopName && !menuText && !deadline && !payInfo) { showToast('請輸入店名、菜單或截單資訊'); return }
  post('order/create', { shopName, deadline, payInfo, menuText }).then((d) => {
    if (d.ok) { $('order-edit-shop').value = ''; $('order-edit-deadline').value = ''; $('order-edit-pay').value = ''; $('order-edit-menu').value = ''; showToast('已更新團購單！') }
  })
}
$('order-clear').onclick = () => { if (confirm('確定清空目前所有點餐紀錄？')) post('order/clear') }
$('order-share-shop').onclick = async () => { const r = await post('order/share', { mode: 'shop' }); showToast(r.ok ? '已公佈店家彙總到群組' : '公佈失敗') }
$('order-share-bill').onclick = async () => { const r = await post('order/share', { mode: 'billing' }); showToast(r.ok ? '已公佈收款清單到群組' : '公佈失敗') }
$('order-copy-shop').onclick = async () => {
  const sum = state?.order?.shopSummary
  if (!sum || !sum.rows.length) { showToast('尚無人點餐'); return }
  const lines = [state.order.shopName + ' 訂單：']
  sum.rows.forEach((r) => lines.push(r.itemName + (r.note ? '(' + r.note + ')' : '') + ' x' + r.qty + (r.price ? ' ($' + r.subtotal + ')' : '')))
  lines.push('共 ' + sum.totalQty + ' 份，合計 $' + sum.totalAmount)
  try { await navigator.clipboard.writeText(lines.join('\\n')); showToast('已複製店家訂單！') } catch { showToast('複製失敗') }
}

// ── Team (隨機分組) ──
$('team-join-toggle').onclick = () => post('team/toggle-join')
$('team-shuffle').onclick = () => {
  const mode = $('team-mode').value
  const groupCount = Math.max(2, Math.min(20, Number($('team-count').value) || 2))
  beep(700, 0.06)
  post('team/shuffle', { groupCount, mode }).then((d) => showToast(d.ok ? '分組完成！' : (d.error || '人數不足')))
}
$('team-copy').onclick = async () => {
  const groups = state?.team?.groups
  if (!groups || !groups.length) { showToast('尚未分組'); return }
  const lines = ['🎲 ' + state.team.title]
  groups.forEach((g, i) => lines.push('第 ' + (i + 1) + ' 組（' + g.length + '人）：' + g.join('、')))
  try { await navigator.clipboard.writeText(lines.join('\\n')); showToast('已複製分組結果！') } catch { showToast('複製失敗') }
}
$('team-share').onclick = async () => { const r = await post('team/share'); showToast(r.ok ? '已公佈分組結果到群組' : '公佈失敗') }
$('team-save-extra').onclick = () => {
  const title = $('team-edit-title').value.trim()
  const extraNames = $('team-extra-names').value.split(/\\r?\\n/).map((s) => s.trim()).filter(Boolean)
  post('team/config', { title, extraNames }).then(() => showToast('已更新分組名單'))
}
$('team-clear').onclick = () => post('team/clear')

const RPS_EMOJI = { rock: '✊', paper: '✋', scissors: '✌️' }

let initialRenderDone = false
function renderAll(s) {
  state = s
  const full = !initialRenderDone
  initialRenderDone = true
  updateHeaderPill()
  updateNavBadges(s)
  const esc = (x) => String(x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

  // 1. TTT
  if (full || currentTab === 'ttt') {
  const t = s.ttt
  const myTtt = t.players.X?.uid === me.uid ? 'X' : t.players.O?.uid === me.uid ? 'O' : null
  $('ttt-xn').textContent = t.players.X ? t.players.X.name + (t.players.X.uid === me.uid ? '(你)' : '') : '空位'
  $('ttt-on').textContent = t.players.O ? t.players.O.name + (t.players.O.uid === me.uid ? '(你)' : '') : '空位'
  $('ttt-xw').textContent = String(t.wins.X)
  $('ttt-ow').textContent = String(t.wins.O)
  $('ttt-px').className = 'pbox' + (!t.winner && t.turn === 'X' ? ' act' : '')
  $('ttt-po').className = 'pbox' + (!t.winner && t.turn === 'O' ? ' act' : '')
  $('ttt-st').textContent = t.note || (t.winner === 'draw' ? '🤝 平手！' : t.winner ? '🏆 ' + (t.players[t.winner]?.name || t.winner) + ' 獲勝！' : myTtt === t.turn ? '輪到你了 (' + myTtt + ')' : '輪到 ' + t.turn)
  for (let i = 0; i < 9; i++) {
    const b = tttBd.children[i], v = t.board[i]
    b.textContent = v
    b.className = (v || '') + (t.winLine && t.winLine.includes(i) ? ' win' : '')
    b.disabled = Boolean(v) || Boolean(t.winner) || myTtt !== t.turn
  }
  }

  // 2. Othello
  if (full || currentTab === 'oth') {
  const o = s.oth
  const myOth = o.players.B?.uid === me.uid ? 'B' : o.players.W?.uid === me.uid ? 'W' : null
  $('oth-bn').textContent = o.players.B ? o.players.B.name + (o.players.B.uid === me.uid ? '(你)' : '') : '空位'
  $('oth-wn').textContent = o.players.W ? o.players.W.name + (o.players.W.uid === me.uid ? '(你)' : '') : '空位'
  $('oth-bs').textContent = String(o.scores.B)
  $('oth-ws').textContent = String(o.scores.W)
  $('oth-pb').className = 'pbox' + (!o.winner && o.turn === 'B' ? ' act' : '')
  $('oth-pw').className = 'pbox' + (!o.winner && o.turn === 'W' ? ' act' : '')
  $('oth-pass').textContent = o.passBanner || ''
  $('oth-pass').classList.toggle('show', Boolean(o.passBanner))
  $('oth-st').textContent = o.winner === 'draw' ? '🤝 黑白平手！' : o.winner ? '🏆 ' + (o.winner === 'B' ? '黑棋' : '白棋') + ' (' + (o.players[o.winner]?.name || o.winner) + ') 獲勝！' : myOth === o.turn ? '輪到你了（' + (myOth === 'B' ? '黑' : '白') + '）' : '輪到 ' + (o.turn === 'B' ? '黑棋' : '白棋')
  const validSet = new Set(myOth === o.turn ? o.validMoves : [])
  for (let i = 0; i < 64; i++) {
    const b = othBd.children[i], v = o.board[i]
    b.className = o.lastMove === i ? 'last' : ''
    b.innerHTML = v ? '<div class="disc ' + v + '"></div>' : validSet.has(i) ? '<div class="dot"></div>' : ''
    b.disabled = !validSet.has(i) || Boolean(o.winner)
  }
  }

  // 3. RPS
  if (full || currentTab === 'rps') {
  const r = s.rps
  const myRps = r.players.A?.uid === me.uid ? 'A' : r.players.B?.uid === me.uid ? 'B' : null
  $('rps-an').textContent = r.players.A ? r.players.A.name + (r.players.A.uid === me.uid ? '(你)' : '') : '空位'
  $('rps-bn').textContent = r.players.B ? r.players.B.name + (r.players.B.uid === me.uid ? '(你)' : '') : '空位'
  $('rps-as').textContent = String(r.scores.A)
  $('rps-bs').textContent = String(r.scores.B)
  document.querySelectorAll('[data-bo]').forEach((b) => b.classList.toggle('pri', Number(b.dataset.bo) === r.bestOf))
  $('rps-sa').textContent = r.revealed ? RPS_EMOJI[r.revealed.A] : r.ready.A ? '✅' : '❔'
  $('rps-sb').textContent = r.revealed ? RPS_EMOJI[r.revealed.B] : r.ready.B ? '✅' : '❔'
  if (r.matchWinner) {
    $('rps-st').textContent = '🏆 ' + (r.players[r.matchWinner]?.name || r.matchWinner) + ' 贏得 ' + r.bestOf + ' 戰制勝利！'
  } else if (r.revealed) {
    const rw = r.revealed.roundWinner
    $('rps-st').textContent = rw === 'draw' ? '平手！請繼續下一回合出拳' : '本回合 ' + (r.players[rw]?.name || rw) + ' 勝！請繼續出拳'
  } else {
    $('rps-st').textContent = myRps ? (r.ready[myRps] ? '已暗牌出拳，等待對手…' : '第 ' + r.round + ' 回合：請出拳！') : '請點「入座」開始對決'
  }
  $('rps-hist').innerHTML = r.history.length
    ? r.history.slice().reverse().map((x) => 'R' + x.round + '：' + RPS_EMOJI[x.A] + ' vs ' + RPS_EMOJI[x.B] + ' → ' + (x.winner === 'draw' ? '平' : (r.players[x.winner]?.name || x.winner) + ' 勝')).join('<br>')
    : '尚無出拳紀錄'
  }

  // 4. Tetris
  if (full || currentTab === 'tetris') {
  const te = s.tetris
  if (lastTetMode && lastTetMode !== te.mode) {
    showToast('方塊模式已切換為 ' + (te.mode === 'coop' ? '🤝 合作' : '⚔️ 對戰'))
  }
  lastTetMode = te.mode
  $('tet-m-coop').classList.toggle('pri', te.mode === 'coop')
  $('tet-m-vs').classList.toggle('pri', te.mode === 'versus')
  $('tet-coop-st').textContent = te.mode === 'coop'
    ? (te.cleared ? '🎉 合作通關！' : '🤝 合作目標：') + '全房累計消 ' + te.totalLines + ' / ' + te.coopGoal + ' 行'
    : '⚔️ 對戰模式：一次消 2+ 行會送垃圾行給同房所有對手！'
  const barWrap = $('tet-bar').parentElement
  if (barWrap) barWrap.style.display = te.mode === 'coop' ? '' : 'none'
  $('tet-goal').style.display = te.mode === 'coop' ? '' : 'none'
  const coopRow = $('tet-coop-row')
  if (coopRow) coopRow.dataset.mode = te.mode
  $('tet-bar').style.width = Math.min(100, Math.round((te.totalLines / Math.max(1, te.coopGoal)) * 100)) + '%'
  const tetRankEl = $('tet-rank')
  if (tetRankEl) {
    if (te.ranking.length) {
      tetRankEl.removeAttribute('data-empty')
      const rMedals = ['🥇', '🥈', '🥉']
      const rankHtml = te.ranking.slice(0, 5).map((x, idx) =>
        '<div class="tet-rank-row' + (x.uid === me.uid ? ' me' : '') + '"><span>' +
        (rMedals[idx] || ('#' + (idx + 1))) + ' ' + esc(String(x.name || '').slice(0, 8)) +
        '</span><span><b>' + Number(x.score || 0).toLocaleString() + '</b> · ' + (x.lines || 0) + 'L</span></div>'
      ).join('')
      if (tetRankEl._lastHtml !== rankHtml) {
        tetRankEl._lastHtml = rankHtml
        tetRankEl.innerHTML = rankHtml
      }
    } else {
      tetRankEl._lastHtml = ''
      tetRankEl.setAttribute('data-empty', '1')
    }
  }
  renderMates(te.ranking)
  if (te.garbageSeq > lastGarbageSeq) {
    lastGarbageSeq = te.garbageSeq
    if (window.__TETRIS_ON_STATE__) window.__TETRIS_ON_STATE__(te, me.uid)
  }
  }

  // 5. Poll
  if (full || currentTab === 'poll') {
  const po = s.poll
  $('poll-title').textContent = (po.closed ? '🔒 [已結束] ' : '📊 ') + po.title
  const prog = po.memberCount ? ('已投 ' + (po.voterCount || 0) + ' / ' + po.memberCount + ' 人') : ('已投 ' + (po.voterCount || 0) + ' 人')
  $('poll-meta').textContent = prog + (po.capacity ? (' · 每項限額 ' + po.capacity + ' 人（超出自動候補）') : '') + (po.anonymous ? ' · 🔒 匿名' : ' · 實名')
  $('poll-mode').textContent = po.multi ? '多選中（點切單選）' : '單選中（點切多選）'
  $('poll-anon').textContent = po.anonymous ? '匿名中（點切實名）' : '實名中（點切匿名）'
  $('poll-anon').classList.toggle('pri', po.anonymous)
  $('poll-close-toggle').textContent = po.closed ? '重新開放' : '結束投票'
  const totalVotes = po.options.reduce((acc, x) => acc + x.voters.length, 0)
  $('poll-list').innerHTML = po.options.map((opt) => {
    const pct = totalVotes ? Math.round((opt.voters.length / totalVotes) * 100) : 0
    const voted = opt.voters.some((v) => v.uid === me.uid)
    const capTag = po.capacity ? (' / ' + po.capacity + (opt.voters.length >= po.capacity ? '（額滿）' : '')) : ''
    let voterText = '尚無人投票'
    if (opt.voters.length) {
      if (po.anonymous) voterText = '🔒 已匿名（共 ' + opt.voters.length + ' 人）'
      else voterText = opt.voters.map((v, i) => (po.capacity && i >= po.capacity) ? (esc(v.name) + '[候補#' + (i - po.capacity + 1) + ']') : esc(v.name)).join('、')
    }
    return '<div class="poll-opt" data-oid="' + opt.id + '" style="' + (voted ? 'border-color:var(--pri)' : '') + '">' +
      '<div class="fill" style="width:' + pct + '%"></div>' +
      '<div class="line"><span>' + (voted ? '✓ ' : '') + esc(opt.label) + '</span><span>' + opt.voters.length + capTag + ' 票 (' + pct + '%) <button class="btn sm" data-del="' + opt.id + '" style="margin-left:4px;padding:1px 5px">✕</button></span></div>' +
      '<div class="voters">' + voterText + '</div></div>'
  }).join('')
  document.querySelectorAll('.poll-opt').forEach((el) => {
    el.onclick = (e) => {
      const del = e.target.closest('[data-del]')
      if (del) { e.stopPropagation(); post('poll/del', { optionId: del.dataset.del }); return }
      if (!po.closed) { beep(560, 0.04); post('poll/vote', { optionId: el.dataset.oid }) }
    }
  })
  }

  // 6. Wheel
  if (full || currentTab === 'wheel') {
  const w = s.wheel
  $('wheel-norep').textContent = '不重複抽：' + (w.noRepeat ? '開' : '關')
  $('wheel-norep').classList.toggle('pri', w.noRepeat)
  if (document.activeElement !== $('wheel-items')) $('wheel-items').value = w.items.join('\\n')
  const inPool = (w.pool || []).some((p) => p.uid === me.uid)
  $('wheel-pool-toggle').textContent = inPool ? '✅ 已報名（點取消）' : '🙋 我要參加抽獎'
  $('wheel-pool-view').textContent = '自助獎池（' + (w.pool || []).length + ' 人）：' + ((w.pool || []).map((p) => p.name).join('、') || '尚無人報名')
  $('wheel-winners').innerHTML = (w.winners && w.winners.length)
    ? w.winners.slice().reverse().map((x) => '🎁 <b>' + esc(x.prize) + '</b>：' + esc(x.names.join('、'))).join('<br>')
    : '尚無得獎紀錄'
  $('wheel-hist').innerHTML = w.history.length
    ? w.history.slice().reverse().map((x) => '#' + x.spinId + ' ' + esc(x.by) + ' → 【' + esc(x.result) + '】').join('<br>')
    : '尚無抽獎紀錄'
  if (w.spinId > lastSpinId) {
    lastSpinId = w.spinId
    animateWheel(w)
  } else {
    drawWheel(w.items, wheelAngle)
    if (w.result) $('wheel-st').textContent = '🎉 ' + (w.spunBy || '') + ' 抽中：【' + w.result + '】'
  }
  }

  // 8. Order (團購點餐)
  if ((full || currentTab === 'order') && s.order) {
    const od = s.order
    $('order-title').textContent = (od.closed ? '🔒 [已截單] ' : '🧋 ') + od.shopName + '（共 ' + od.shopSummary.totalQty + ' 份 · $' + od.shopSummary.totalAmount + '）'
    const metaParts = []
    if (od.deadline) metaParts.push('⏰ 截單：' + od.deadline)
    if (od.payInfo) metaParts.push('💳 收款：' + od.payInfo)
    $('order-meta').textContent = metaParts.join(' ｜ ')
    $('order-close-toggle').textContent = od.closed ? '重新開單' : '截單'
    $('order-add').disabled = od.closed
    const sel = $('order-item-sel')
    const prevVal = sel.value
    sel.innerHTML = od.menu.map((m) => '<option value="' + esc(m.id) + '">' + esc(m.name) + (m.price ? ' ($' + m.price + ')' : '') + '</option>').join('')
    if (prevVal && od.menu.some((m) => m.id === prevVal)) sel.value = prevVal
    $('order-shop-view').innerHTML = od.shopSummary.rows.length
      ? od.shopSummary.rows.map((r) => '• <b>' + esc(r.itemName) + '</b>' + (r.note ? '（' + esc(r.note) + '）' : '') + ' × <b>' + r.qty + '</b>' + (r.price ? ' — $' + r.subtotal : '') + ' <span class="muted">[' + esc(r.buyers.join('、')) + ']</span>').join('<br>')
      : '尚無人點餐'
    $('order-bill-view').innerHTML = od.personSummary.rows.length
      ? od.personSummary.rows.map((p) => {
          const itemsHtml = p.items.map((it) => {
            const delBtn = it.uid === me.uid && !od.closed ? ' <button class="btn sm" data-odel="' + it.id + '" style="padding:0 4px">✕</button>' : ''
            return esc(it.itemName) + (it.note ? '(' + esc(it.note) + ')' : '') + (it.qty > 1 ? '×' + it.qty : '') + delBtn
          }).join('、')
          return '<div style="margin:3px 0"><button class="btn sm" data-opaid="' + esc(p.uid) + '" style="padding:1px 6px;margin-right:4px">' + (p.allPaid ? '✅ 已收' : '⏳ 未收') + '</button><b>' + esc(p.name) + '</b>：$' + p.totalAmount + '（' + itemsHtml + '）</div>'
        }).join('')
      : '尚無人點餐'
    document.querySelectorAll('[data-opaid]').forEach((b) => { b.onclick = () => post('order/toggle-paid', { targetUid: b.dataset.opaid }) })
    document.querySelectorAll('[data-odel]').forEach((b) => { b.onclick = () => post('order/remove', { entryId: b.dataset.odel }) })
  }

  // 9. Team (隨機分組)
  if ((full || currentTab === 'team') && s.team) {
    const tm = s.team
    $('team-title').textContent = '🎲 ' + tm.title
    const joined = tm.members.some((m) => m.uid === me.uid)
    $('team-join-toggle').textContent = joined ? '✅ 已加入（點退出）' : '🙋 加入分組'
    const allNames = [...tm.members.map((m) => m.name), ...tm.extraNames]
    $('team-members-view').textContent = '目前名單（' + allNames.length + ' 人）：' + (allNames.join('、') || '尚無人加入')
    if (document.activeElement !== $('team-extra-names')) $('team-extra-names').value = tm.extraNames.join('\\n')
    $('team-result').innerHTML = tm.groups.length
      ? tm.groups.map((g, i) => '<b>第 ' + (i + 1) + ' 組（' + g.length + ' 人）</b>：' + esc(g.join('、'))).join('<br>')
      : '尚未分組'
  }

  // 10. Racing
  if (s.race && window.__RACE_ON_STATE__) {
    window.__RACE_ON_STATE__(s)
  }

  // 11. Iron Slug (鋼鐵突擊)
  if (s.metal && window.__METAL_ON_STATE__) {
    window.__METAL_ON_STATE__(s.metal)
  }

  // 12. 節奏拔河（Tug of War）
  if (s.tug && window.__TUG_ON_STATE__) {
    window.__TUG_ON_STATE__(s.tug)
  }

  // 13. Boss 對決（合作討伐）
  if (s.tugBoss && window.__BOSS_ON_STATE__) {
    window.__BOSS_ON_STATE__(s.tugBoss)
  }
}

// ── Wheel Canvas ──
const WCOLORS = ['#ef4444','#f59e0b','#10b981','#3b82f6','#8b5cf6','#ec4899','#14b8a6','#f97316']
function drawWheel(items, angle) {
  const cv = $('wheel-cv'), ctx = cv.getContext('2d')
  const cx = 132, cy = 132, r = 128
  ctx.clearRect(0, 0, 264, 264)
  const n = Math.max(1, items.length), arc = (Math.PI * 2) / n
  for (let i = 0; i < n; i++) {
    const a0 = angle + i * arc
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.arc(cx, cy, r, a0, a0 + arc); ctx.closePath()
    ctx.fillStyle = WCOLORS[i % WCOLORS.length]; ctx.fill()
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(a0 + arc / 2)
    ctx.fillStyle = '#fff'; ctx.font = 'bold 12px sans-serif'; ctx.textAlign = 'right'
    ctx.fillText(items[i].slice(0, 10), r - 12, 4)
    ctx.restore()
  }
  ctx.beginPath(); ctx.arc(cx, cy, 17, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill()
}
function animateWheel(w) {
  const n = Math.max(1, w.items.length), arc = (Math.PI * 2) / n
  const targetCenter = -Math.PI / 2 - (w.targetIndex + 0.5) * arc
  const start = wheelAngle
  const delta = ((targetCenter - start) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) + 5 * Math.PI * 2
  const t0 = performance.now(), dur = 2400
  $('wheel-st').textContent = '🎡 ' + (w.spunBy || '') + ' 正在轉動…'
  const step = (now) => {
    const p = Math.min(1, (now - t0) / dur)
    wheelAngle = start + delta * (1 - Math.pow(1 - p, 3))
    drawWheel(w.items, wheelAngle)
    if (p < 1) requestAnimationFrame(step)
    else {
      beep(880, 0.12)
      $('wheel-st').textContent = '🎉 ' + (w.spunBy || '') + ' 轉到了：【' + w.result + '】'
    }
  }
  requestAnimationFrame(step)
}

// ── Tetris 隊友迷你棋盤與模式按鈕（主引擎動態載入自 /api/arcade/assets/tetris.js）──
const MINI_TCOL = ['#22d3ee','#facc15','#c084fc','#4ade80','#fb7185','#60a5fa','#fb923c','#64748b','#e2e8f0']
const mateDomCache = new Map()
function renderMates(ranking) {
  const others = ranking.filter((x) => x.uid !== me.uid && x.mini && x.alive)
  const box = $('tet-mates')
  if (!box) return
  if (!others.length) {
    mateDomCache.clear()
    const onlineCnt = state ? (state.gameOnline ?? state.online ?? 1) : 1
    const modeHint = state && state.tetris && state.tetris.mode === 'versus' ? '對戰模式：消 2+ 行送垃圾行' : '合作模式：全房累計清行通關'
    const emptyKey = onlineCnt + ':' + modeHint
    if (box._emptyKey !== emptyKey) {
      box._emptyKey = emptyKey
      box.innerHTML = '<div class="mate-empty"><span class="mate-radar"></span><span>同房 <b>' + onlineCnt + '</b> 人在線 · ' + modeHint + '（開局自動同步迷你棋盤）</span></div>'
    }
    return
  }
  if (box._emptyKey || box.querySelector('.mate-empty')) {
    box._emptyKey = ''
    box.innerHTML = ''
  }
  const medals = ['🥇', '🥈', '🥉']
  const lg = state && state.tetris && state.tetris.lastGarbage
  const now = Date.now()
  const topOthers = others.slice(0, 4)
  const activeUids = new Set(topOthers.map((m) => m.uid))
  for (const [uid, entry] of mateDomCache) {
    if (!activeUids.has(uid)) {
      entry.wrap.remove()
      mateDomCache.delete(uid)
    }
  }
  for (let idx = 0; idx < topOthers.length; idx++) {
    const m = topOthers[idx]
    const rIdx = ranking.indexOf(m)
    const isAtk = lg && lg.fromUid === m.uid && now - (lg.at || 0) < 2500
    let inDanger = false
    for (let i = 0; i < 50; i++) {
      if (Number(m.mini[i] || 0) > 0) { inDanger = true; break }
    }
    let entry = mateDomCache.get(m.uid)
    if (!entry) {
      const wrap = document.createElement('div')
      const hdr = document.createElement('div')
      hdr.className = 'mate-hdr'
      const cv = document.createElement('canvas')
      cv.width = 70; cv.height = 140
      const ctx = cv.getContext('2d')
      const sub = document.createElement('div')
      sub.className = 'mate-sub'
      wrap.appendChild(hdr); wrap.appendChild(cv); wrap.appendChild(sub)
      entry = { wrap, hdr, cv, ctx, sub, lastMini: '', lastHdr: '', lastSub: '' }
      mateDomCache.set(m.uid, entry)
    }
    const cls = 'mate' + (isAtk ? ' attacking' : inDanger ? ' danger' : '')
    if (entry.wrap.className !== cls) entry.wrap.className = cls
    const hdrTxt = (medals[rIdx] || ('#' + (rIdx + 1))) + ' ' + m.name.slice(0, 7)
    if (entry.lastHdr !== hdrTxt) { entry.lastHdr = hdrTxt; entry.hdr.textContent = hdrTxt }
    if (entry.lastMini !== m.mini) {
      entry.lastMini = m.mini
      const ctx = entry.ctx
      ctx.fillStyle = '#081022'; ctx.fillRect(0, 0, 70, 140)
      ctx.strokeStyle = 'rgba(125,211,252,0.14)'; ctx.lineWidth = 0.5
      for (let x = 1; x < 10; x++) { ctx.beginPath(); ctx.moveTo(x * 7, 0); ctx.lineTo(x * 7, 140); ctx.stroke() }
      for (let y = 1; y < 20; y++) { ctx.beginPath(); ctx.moveTo(0, y * 7); ctx.lineTo(70, y * 7); ctx.stroke() }
      for (let i = 0; i < 200; i++) {
        const v = Number(m.mini[i] || 0)
        if (v) {
          const px = (i % 10) * 7, py = Math.floor(i / 10) * 7
          ctx.fillStyle = MINI_TCOL[v - 1] || '#64748b'
          ctx.fillRect(px + 0.5, py + 0.5, 6, 6)
          ctx.fillStyle = 'rgba(255,255,255,0.44)'
          ctx.fillRect(px + 0.5, py + 0.5, 6, 1.5)
          ctx.fillStyle = 'rgba(255,255,255,0.22)'
          ctx.fillRect(px + 2, py + 2, 3, 3)
        }
      }
    }
    const subTxt = Number(m.score || 0).toLocaleString() + ' · ' + (m.lines || 0) + 'L'
    if (entry.lastSub !== subTxt) { entry.lastSub = subTxt; entry.sub.textContent = subTxt }
    if (box.children[idx] !== entry.wrap) box.insertBefore(entry.wrap, box.children[idx] || null)
  }
}
$('tet-m-coop').onclick = (e) => { e.currentTarget?.blur?.(); post('tetris/mode', { mode: 'coop' }) }
$('tet-m-vs').onclick = (e) => { e.currentTarget?.blur?.(); post('tetris/mode', { mode: 'versus' }) }
$('tet-goal').onclick = (e) => { e.currentTarget?.blur?.(); post('tetris/goal') }

// ── Boot ──
;(async () => {
  const d = await post('join', { hub: queryHub, title: queryTitle })
  if (!d.ok) { $('me-pill').textContent = '單機試玩（未驗簽）'; return }
  me = d.player
  hubId = d.state.id
  lastGarbageSeq = d.state.tetris.garbageSeq || 0
  renderAll(d.state)
  let fallbackTimer = null
  const startFallbackPoll = () => {
    if (fallbackTimer) return
    fallbackTimer = setInterval(async () => {
      if (document.hidden) return
      try {
        const sr = await fetch('/api/arcade/state?hub=' + encodeURIComponent(hubId) + '&uid=' + encodeURIComponent(me.uid || ''))
        const sd = await sr.json()
        if (sd.ok && sd.state) renderAll(sd.state)
      } catch {}
    }, 5000)
  }
  const stopFallbackPoll = () => {
    if (!fallbackTimer) return
    clearInterval(fallbackTimer)
    fallbackTimer = null
  }
  const es = new EventSource('/api/arcade/events?hub=' + encodeURIComponent(hubId) + '&uid=' + encodeURIComponent(me.uid || ''))
  es.onopen = () => stopFallbackPoll()
  es.onmessage = (ev) => renderAll(JSON.parse(ev.data))
  es.onerror = () => startFallbackPoll()
  connectArcadeWs()
  addEventListener('beforeunload', () => { stopFallbackPoll(); es.close(); if (arcadeWs) arcadeWs.close() })
})()
</script>
</body></html>`

const CLIENT_ASSETS = {
	island: createStaticAsset(ISLAND_CLIENT_JS),
	racing: createStaticAsset(RACING_CLIENT_JS),
	metalslug: createStaticAsset(METALSLUG_CLIENT_JS),
	tetris: createStaticAsset(TETRIS_CLIENT_JS),
	tug: createStaticAsset(TUG_CLIENT_JS),
	boss: createStaticAsset(BOSS_CLIENT_JS),
	aquarium: createStaticAsset(AQUARIUM_CLIENT_JS),
}

// ── 開發環境熱重載：鋼鐵突擊 client 源碼一改，dev server 下次請求自動讀取最新 JS ──
// 免重啟 server，瀏覽器按一次 F5 即可；正式環境（NODE_ENV=production／K_SERVICE）仍用啟動時烘焙的常數。
// 不走 module re-import：tsx 的 transpile 快取以檔案路徑為 key（忽略 query），會回傳舊內容；
// 改為直接解析源碼中的 String.raw 模板（本檔固定只有一個模板字串，開頭標記 String.raw`、結尾最後一個反引號）。
const isProdEnv = process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE)
let hotMetalJs: { key: string; js: string } | null = null
function extractMetalClientJs(): string {
	const src = readFileSync(new URL('./h5-metalslug-client.ts', import.meta.url), 'utf8')
	const marker = 'String.raw`'
	const i = src.indexOf(marker)
	if (i < 0) throw new Error('h5-metalslug-client: String.raw template not found')
	const end = src.lastIndexOf('`')
	if (end <= i + marker.length) throw new Error('h5-metalslug-client: template not terminated')
	// tsx/esbuild 對模板字串做 CRLF→LF 正規化，保持一致
	return src.slice(i + marker.length, end).replace(/\r\n/g, '\n')
}
export async function getMetalClientJs(): Promise<string> {
	if (isProdEnv) return METALSLUG_CLIENT_JS
	let key = 'static'
	try {
		const st = statSync(new URL('./h5-metalslug-client.ts', import.meta.url))
		key = `${st.mtimeMs}:${st.size}`
	} catch {}
	if (hotMetalJs && hotMetalJs.key === key) return hotMetalJs.js
	hotMetalJs = { key, js: extractMetalClientJs() }
	return hotMetalJs.js
}
const threeAssetCache = new Map<string, StaticAsset>()
function getThreeAsset(file: 'three.module.js' | 'three.core.js'): StaticAsset {
	const cached = threeAssetCache.get(file)
	if (cached) return cached
	const content = readFileSync(
		new URL(`../../node_modules/three/build/${file}`, import.meta.url),
		'utf8',
	)
	const asset = createStaticAsset(content)
	threeAssetCache.set(file, asset)
	return asset
}
const threeJsmCache = new Map<string, StaticAsset>()
function getThreeJsmAsset(relPath: string): StaticAsset | null {
	const allowed = new Set([
		'loaders/GLTFLoader.js',
		'loaders/KTX2Loader.js',
		'utils/BufferGeometryUtils.js',
		'utils/SkeletonUtils.js',
		'utils/WorkerPool.js',
		'math/ColorSpaces.js',
		'libs/ktx-parse.module.js',
		'libs/zstddec.module.js',
		'libs/meshopt_decoder.module.js',
		'libs/basis/basis_transcoder.js',
		'libs/basis/basis_transcoder.wasm',
	])
	if (!allowed.has(relPath)) return null
	const cached = threeJsmCache.get(relPath)
	if (cached) return cached
	const fileUrl = new URL(`../../node_modules/three/examples/jsm/${relPath}`, import.meta.url)
	if (relPath.endsWith('.wasm')) {
		const buf = readFileSync(fileUrl)
		const asset = createStaticAsset(buf)
		threeJsmCache.set(relPath, asset)
		return asset
	}
	let content = readFileSync(fileUrl, 'utf8')
	content = content
		.replace(/from\s+['"]three['"]/g, "from '/api/arcade/assets/three.module.js'")
		.replace(
			/from\s+['"]\.\.\/utils\/BufferGeometryUtils\.js['"]/g,
			"from '/api/arcade/assets/jsm/utils/BufferGeometryUtils.js'",
		)
		.replace(
			/from\s+['"]\.\.\/utils\/SkeletonUtils\.js['"]/g,
			"from '/api/arcade/assets/jsm/utils/SkeletonUtils.js'",
		)
		.replace(
			/from\s+['"]\.\.\/utils\/WorkerPool\.js['"]/g,
			"from '/api/arcade/assets/jsm/utils/WorkerPool.js'",
		)
		.replace(
			/from\s+['"]\.\.\/libs\/ktx-parse\.module\.js['"]/g,
			"from '/api/arcade/assets/jsm/libs/ktx-parse.module.js'",
		)
		.replace(
			/from\s+['"]\.\.\/libs\/zstddec\.module\.js['"]/g,
			"from '/api/arcade/assets/jsm/libs/zstddec.module.js'",
		)
		.replace(
			/from\s+['"]\.\.\/math\/ColorSpaces\.js['"]/g,
			"from '/api/arcade/assets/jsm/math/ColorSpaces.js'",
		)
	const asset = createStaticAsset(content)
	threeJsmCache.set(relPath, asset)
	return asset
}
const AQUARIUM_ASSET_FILES = new Map<string, { file: string; contentType: string }>([
	['poseidon', { file: 'poseidon.bin', contentType: 'model/gltf-binary' }],
	['tex-terracotta-map', { file: 'tex_terracotta_map.bin', contentType: 'image/jpeg' }],
	['tex-terracotta-nrm', { file: 'tex_terracotta_nrm.bin', contentType: 'image/png' }],
	['tex-terracotta-rgh', { file: 'tex_terracotta_rgh.bin', contentType: 'image/jpeg' }],
	['tex-driftwood-map', { file: 'tex_driftwood_map.bin', contentType: 'image/jpeg' }],
	['tex-driftwood-nrm', { file: 'tex_driftwood_nrm.bin', contentType: 'image/png' }],
	['tex-driftwood-rgh', { file: 'tex_driftwood_rgh.bin', contentType: 'image/jpeg' }],
	['tex-seiryu-map', { file: 'tex_seiryu_map.bin', contentType: 'image/jpeg' }],
	['tex-seiryu-nrm', { file: 'tex_seiryu_nrm.bin', contentType: 'image/png' }],
	['tex-seiryu-rgh', { file: 'tex_seiryu_rgh.bin', contentType: 'image/jpeg' }],
	['tex-sand-map', { file: 'tex_sand_map.bin', contentType: 'image/jpeg' }],
	['tex-sand-nrm', { file: 'tex_sand_nrm.bin', contentType: 'image/png' }],
	['tex-sand-rgh', { file: 'tex_sand_rgh.bin', contentType: 'image/jpeg' }],
	['fish-neon-tetra', { file: 'fish_neon_tetra.bin', contentType: 'model/gltf-binary' }],
	['fish-guppy', { file: 'fish_guppy.bin', contentType: 'model/gltf-binary' }],
	['fish-clownfish', { file: 'fish_clownfish.bin', contentType: 'model/gltf-binary' }],
	['fish-betta', { file: 'fish_betta.bin', contentType: 'model/gltf-binary' }],
	['fish-puffer', { file: 'fish_puffer.bin', contentType: 'model/gltf-binary' }],
	['fish-angelfish', { file: 'fish_angelfish.bin', contentType: 'model/gltf-binary' }],
	['fish-koi', { file: 'fish_koi.bin', contentType: 'model/gltf-binary' }],
	['fish-discus', { file: 'fish_discus.bin', contentType: 'model/gltf-binary' }],
	['fish-golden-tuna', { file: 'fish_golden_tuna.bin', contentType: 'model/gltf-binary' }],
	['fish-treasure-dragon', { file: 'fish_treasure_dragon.bin', contentType: 'model/gltf-binary' }],
	['inv-moon-jellyfish', { file: 'inverts/moon_jellyfish.bin', contentType: 'model/gltf-binary' }],
	['inv-pink-jellyfish', { file: 'inverts/pink_jellyfish.bin', contentType: 'model/gltf-binary' }],
	['inv-box-jellyfish', { file: 'inverts/box_jellyfish.bin', contentType: 'model/gltf-binary' }],
	['inv-sea-anemone', { file: 'inverts/sea_anemone.bin', contentType: 'model/gltf-binary' }],
	[
		'inv-blue-linckia-starfish',
		{ file: 'inverts/blue_linckia_starfish.bin', contentType: 'model/gltf-binary' },
	],
])
const aquariumStaticAssetCache = new Map<string, { asset: StaticAsset; contentType: string }>()
function getAquariumStaticAsset(
	assetId: string,
): { asset: StaticAsset; contentType: string } | null {
	const cached = aquariumStaticAssetCache.get(assetId)
	if (cached) return cached
	if (assetId === 'world-fish-catalog') {
		try {
			const buf = readFileSync(
				new URL('../../assets/aquarium/world-fish/catalog.json', import.meta.url),
			)
			const entry = {
				asset: createStaticAsset(buf),
				contentType: 'application/json; charset=utf-8',
			}
			aquariumStaticAssetCache.set(assetId, entry)
			return entry
		} catch {
			return null
		}
	}
	if (assetId.startsWith('wf-')) {
		const slug = assetId.slice(3)
		if (!/^[a-z0-9_]+$/.test(slug)) return null
		try {
			const buf = readFileSync(
				new URL(`../../assets/aquarium/world-fish/${slug}.bin`, import.meta.url),
			)
			const entry = { asset: createStaticAsset(buf), contentType: 'model/gltf-binary' }
			aquariumStaticAssetCache.set(assetId, entry)
			return entry
		} catch {
			return null
		}
	}
	const spec = AQUARIUM_ASSET_FILES.get(assetId)
	if (!spec) return null
	try {
		const buf = readFileSync(new URL(`../../assets/aquarium/${spec.file}`, import.meta.url))
		const entry = { asset: createStaticAsset(buf), contentType: spec.contentType }
		aquariumStaticAssetCache.set(assetId, entry)
		return entry
	} catch {
		return null
	}
}
const metalStaticAssetCache = new Map<string, StaticAsset>()
function getMetalStaticAsset(file: string): StaticAsset | null {
	const cached = metalStaticAssetCache.get(file)
	if (cached) return cached
	const buf = getMetalAsset(file)
	if (!buf) return null
	const asset = createStaticAsset(buf)
	metalStaticAssetCache.set(file, asset)
	return asset
}
const audioStaticAssetCache = new Map<string, StaticAsset>()
function getAudioStaticAsset(fullPath: string): StaticAsset {
	const cached = audioStaticAssetCache.get(fullPath)
	if (cached) return cached
	const asset = createStaticAsset(readFileSync(fullPath))
	audioStaticAssetCache.set(fullPath, asset)
	return asset
}
let arcadeHtmlAsset: StaticAsset | null = null
function getArcadeHtmlAsset(): StaticAsset {
	if (!arcadeHtmlAsset) arcadeHtmlAsset = createStaticAsset(renderArcadeHtml())
	return arcadeHtmlAsset
}
/** 帶版本查詢字串（?v=）的靜態資產可長期 immutable；未帶版本者短 TTL + ETag 重驗 */
function staticAssetCacheControl(u: URL): string {
	return u.searchParams.has('v')
		? 'public, max-age=31536000, immutable'
		: 'public, max-age=300, must-revalidate'
}

// Metal Slug sprite sheet / backdrop assets live in the repo's assets/metal folder.
// Only whitelisted file names are ever read from disk.
const METAL_ASSET_FILES = new Set([
	'cage_sheet.png',
	'supply_sheet.png',
	'p1_sheet.png',
	'p2_sheet.png',
	'p3_sheet.png',
	'p4_sheet.png',
	'throw_sheet.png',
	'throw_p34_sheet.png',
	'enemies_sheet.png',
	'enemy_soldier_sheet.png',
	'enemy_special_sheet.png',
	'vehicles_sheet.png',
	'tank_anim_sheet.png',
	'tank_vulcan_sheet.png',
	'bosses_sheet.png',
	'items_sheet.png',
	'terrain_ground_sheet.png',
	'props_terrain_sheet.png',
	'tower_sheet.png',
	'gimmick_oilwell_sheet.png',
	'gimmick_props_sheet.png',
	'parachute_canopy_sheet.png',
	'bg_jungle.png',
	'bg_beach.png',
	'bg_desert.png',
	'bg_citadel.png',
	'cl_jungle.png',
	'cl_beach.png',
	'cl_desert.png',
	'cl_citadel.png',
	'fg_jungle.png',
	'fg_beach.png',
	'fg_desert.png',
	'fg_citadel.png',
	'fgs_jungle.png',
	'fgm_jungle.png',
	'fge_jungle.png',
	'fgs_beach.png',
	'fgm_beach.png',
	'fge_beach.png',
	'fgs_desert.png',
	'fgm_desert.png',
	'fge_desert.png',
	'fgs_citadel.png',
	'fgm_citadel.png',
	'fge_citadel.png',
	'cover_jungle.png',
	'cover_beach.png',
	'cover_desert.png',
	'cover_citadel.png',
	'shield_sheet.png',
	'bossfx_sheet.png',
	'muzzle_sheet.png',
])
const metalAssetCache = new Map<string, Buffer>()
function getMetalAsset(file: string): Buffer | null {
	if (!METAL_ASSET_FILES.has(file)) return null
	const cached = metalAssetCache.get(file)
	if (cached) return cached
	try {
		const buf = readFileSync(new URL(`../../assets/metal/${file}`, import.meta.url))
		metalAssetCache.set(file, buf)
		return buf
	} catch {
		return null
	}
}

/** 互動拼盤頁面 HTML（供本機開發測試入口注入假身分 SDK）；metalJs 傳入開發熱重載的 client JS */
export function renderArcadeHtml(metalJs?: string): string {
	const ver = (asset: StaticAsset) => asset.etag.replace(/[^a-zA-Z0-9]/g, '').slice(0, 10)
	const metalAsset = metalJs === undefined ? CLIENT_ASSETS.metalslug : createStaticAsset(metalJs)
	return ARCADE_HTML.replace('__WS_ORIGIN__', JSON.stringify(resolveWsOrigin()))
		.replace(/__ISLAND_VER__/g, ver(CLIENT_ASSETS.island))
		.replace(/__RACING_VER__/g, ver(CLIENT_ASSETS.racing))
		.replace(/__METALSLUG_VER__/g, ver(metalAsset))
		.replace(/__TETRIS_VER__/g, ver(CLIENT_ASSETS.tetris))
		.replace(/__TUG_VER__/g, ver(CLIENT_ASSETS.tug))
		.replace(/__BOSS_VER__/g, ver(CLIENT_ASSETS.boss))
		.replace(/__AQUARIUM_VER__/g, ver(CLIENT_ASSETS.aquarium))
}

export async function handleArcadeRequest(
	req: IncomingMessage,
	res: ServerResponse,
	u: URL,
	ctx: {
		token: string
		botApiBase: string
		readBody: (req: IncomingMessage) => Promise<Buffer>
		json: (res: ServerResponse, status: number, data: unknown) => void
	},
): Promise<boolean> {
	const isGetOrHead = req.method === 'GET' || req.method === 'HEAD'
	if (isGetOrHead && u.pathname === '/arcade') {
		if (isProdEnv) {
			sendStaticAsset(req, res, getArcadeHtmlAsset(), {
				contentType: 'text/html; charset=utf-8',
				cacheControl: 'no-cache',
				compress: true,
			})
		} else {
			// 開發：每次請求依最新 client JS 重新渲染（?v= 跟著 etag 變，瀏覽器自動換新 JS）
			const js = await getMetalClientJs()
			sendStaticAsset(req, res, createStaticAsset(renderArcadeHtml(js)), {
				contentType: 'text/html; charset=utf-8',
				cacheControl: 'no-cache',
				compress: true,
			})
		}
		return true
	}
	if (!u.pathname.startsWith('/api/arcade/')) return false

	if (isGetOrHead && u.pathname === '/api/arcade/assets/island.js') {
		sendStaticAsset(req, res, CLIENT_ASSETS.island, {
			contentType: 'application/javascript; charset=utf-8',
			cacheControl: staticAssetCacheControl(u),
			compress: true,
		})
		return true
	}

	if (isGetOrHead && u.pathname === '/api/arcade/assets/racing.js') {
		sendStaticAsset(req, res, CLIENT_ASSETS.racing, {
			contentType: 'application/javascript; charset=utf-8',
			cacheControl: staticAssetCacheControl(u),
			compress: true,
		})
		return true
	}

	if (isGetOrHead && u.pathname === '/api/arcade/assets/metalslug.js') {
		if (isProdEnv) {
			sendStaticAsset(req, res, CLIENT_ASSETS.metalslug, {
				contentType: 'application/javascript; charset=utf-8',
				cacheControl: staticAssetCacheControl(u),
				compress: true,
			})
		} else {
			// 開發：熱重載最新 client JS（no-cache，F5 即生效）
			const js = await getMetalClientJs()
			sendStaticAsset(req, res, createStaticAsset(js), {
				contentType: 'application/javascript; charset=utf-8',
				cacheControl: 'no-cache',
				compress: true,
			})
		}
		return true
	}

	if (isGetOrHead && u.pathname === '/api/arcade/assets/tetris.js') {
		sendStaticAsset(req, res, CLIENT_ASSETS.tetris, {
			contentType: 'application/javascript; charset=utf-8',
			cacheControl: staticAssetCacheControl(u),
			compress: true,
		})
		return true
	}

	if (isGetOrHead && u.pathname === '/api/arcade/assets/tug.js') {
		sendStaticAsset(req, res, CLIENT_ASSETS.tug, {
			contentType: 'application/javascript; charset=utf-8',
			cacheControl: staticAssetCacheControl(u),
			compress: true,
		})
		return true
	}

	if (isGetOrHead && u.pathname === '/api/arcade/assets/boss.js') {
		sendStaticAsset(req, res, CLIENT_ASSETS.boss, {
			contentType: 'application/javascript; charset=utf-8',
			cacheControl: staticAssetCacheControl(u),
			compress: true,
		})
		return true
	}

	if (isGetOrHead && u.pathname === '/api/arcade/assets/aquarium.js') {
		sendStaticAsset(req, res, CLIENT_ASSETS.aquarium, {
			contentType: 'application/javascript; charset=utf-8',
			cacheControl: staticAssetCacheControl(u),
			compress: true,
		})
		return true
	}

	if (req.method === 'GET' && u.pathname === '/api/arcade/aquarium/hall') {
		const initData = String(req.headers['x-lt-init-data'] ?? '')
		let uid = ''
		let name = '館長'
		if (initData) {
			const v = verifyInitData(initData, ctx.token)
			if (v.hashOk && v.fresh && v.fields.user) {
				try {
					const userObj = JSON.parse(v.fields.user) as { id?: string | number; name?: string }
					if (userObj.id !== undefined) uid = String(userObj.id)
					if (userObj.name) name = String(userObj.name)
				} catch {
					// ignore
				}
			}
		}
		if (!uid && !isProdEnv) {
			uid = (u.searchParams.get('uid') || 'dev').trim().slice(0, 64)
			name = (u.searchParams.get('name') || '館長').trim().slice(0, 24)
		}
		if (!uid) {
			ctx.json(res, 401, { ok: false, error: 'UNAUTHORIZED' })
			return true
		}
		const hall = aquariumStore.getHallView(uid, name)
		const meState = aquariumStore.getProfile(uid, name)
		ctx.json(res, 200, { ok: true, hall, coins: meState.profile.coins })
		return true
	}

	if (req.method === 'POST' && u.pathname === '/api/arcade/aquarium/hall/feed') {
		const raw = (await ctx.readBody(req)).toString('utf8')
		let body: { uid?: string; name?: string } = {}
		try {
			body = JSON.parse(raw) as typeof body
		} catch {
			// ignore
		}
		const initData = String(req.headers['x-lt-init-data'] ?? '')
		let uid = ''
		let name = '館長'
		if (initData) {
			const v = verifyInitData(initData, ctx.token)
			if (v.hashOk && v.fresh && v.fields.user) {
				try {
					const userObj = JSON.parse(v.fields.user) as { id?: string | number; name?: string }
					if (userObj.id !== undefined) uid = String(userObj.id)
					if (userObj.name) name = String(userObj.name)
				} catch {
					// ignore
				}
			}
		}
		if (!uid && !isProdEnv) {
			uid = String(body.uid || 'dev')
				.trim()
				.slice(0, 64)
			name = String(body.name || '館長')
				.trim()
				.slice(0, 24)
		}
		if (!uid) {
			ctx.json(res, 401, { ok: false, error: 'UNAUTHORIZED' })
			return true
		}
		const hall = aquariumStore.feedGroupTank(uid, name)
		ctx.json(res, 200, { ok: true, hall, message: '已撒下飼料，群組大魚缸的魚群正在同樂爭食！' })
		return true
	}

	if (req.method === 'GET' && u.pathname === '/api/arcade/aquarium') {
		const initData = String(req.headers['x-lt-init-data'] ?? '')
		let uid = ''
		let name = '館長'
		if (initData) {
			const v = verifyInitData(initData, ctx.token)
			if (v.hashOk && v.fresh && v.fields.user) {
				try {
					const userObj = JSON.parse(v.fields.user) as { id?: string | number; name?: string }
					if (userObj.id !== undefined) uid = String(userObj.id)
					if (userObj.name) name = String(userObj.name)
				} catch {
					// ignore malformed user JSON
				}
			}
		}
		if (!uid && !isProdEnv) {
			uid = (u.searchParams.get('uid') || 'dev').trim().slice(0, 64)
			name = (u.searchParams.get('name') || '館長').trim().slice(0, 24)
		}
		if (!uid) {
			ctx.json(res, 401, { ok: false, error: 'UNAUTHORIZED' })
			return true
		}
		const targetUid = (u.searchParams.get('targetUid') || '').trim().slice(0, 64)
		const viewUid = targetUid || uid
		const readOnly = Boolean(targetUid && targetUid !== uid)
		const state = aquariumStore.getProfile(viewUid, readOnly ? '成員' : name)
		ctx.json(res, 200, { ok: true, readOnly, ...state })
		return true
	}

	if (req.method === 'POST' && u.pathname === '/api/arcade/aquarium/action') {
		const raw = (await ctx.readBody(req)).toString('utf8')
		let body: { uid?: string; name?: string; action?: AquariumAction } = {}
		try {
			body = JSON.parse(raw) as typeof body
		} catch {
			ctx.json(res, 400, { ok: false, error: 'INVALID_JSON' })
			return true
		}
		const initData = String(req.headers['x-lt-init-data'] ?? '')
		let uid = ''
		let name = '館長'
		if (initData) {
			const v = verifyInitData(initData, ctx.token)
			if (v.hashOk && v.fresh && v.fields.user) {
				try {
					const userObj = JSON.parse(v.fields.user) as { id?: string | number; name?: string }
					if (userObj.id !== undefined) uid = String(userObj.id)
					if (userObj.name) name = String(userObj.name)
				} catch {
					// ignore malformed user JSON
				}
			}
		}
		if (!uid && !isProdEnv) {
			uid = String(body.uid || 'dev')
				.trim()
				.slice(0, 64)
			name = String(body.name || '館長')
				.trim()
				.slice(0, 24)
		}
		if (!uid || !body.action || typeof body.action !== 'object') {
			ctx.json(res, !uid ? 401 : 400, { ok: false, error: !uid ? 'UNAUTHORIZED' : 'BAD_ACTION' })
			return true
		}
		const result = aquariumStore.applyAction(uid, name, body.action)
		ctx.json(res, result.ok ? 200 : 400, result)
		return true
	}

	if (req.method === 'GET' && u.pathname === '/api/arcade/assets/tetris/tracks') {
		const assetsDir = resolve(new URL('../../assets', import.meta.url).pathname)
		const tracks: Array<{ name: string; files: string[] }> = []
		const audioRe = /\.(mp3|wav|ogg|m4a|flac|aac|webm)$/i
		for (const root of ['stems', 'tetris']) {
			const dir = root === 'stems' ? resolve(assetsDir, '../public/stems') : join(assetsDir, root)
			if (!existsSync(dir)) continue
			const entries = readdirSync(dir).sort()
			const rootFiles = entries.filter((f) => audioRe.test(f)).map((f) => `${root}/${f}`)
			if (rootFiles.length) tracks.push({ name: root, files: rootFiles })
			for (const entry of entries) {
				const sub = join(dir, entry)
				try {
					if (statSync(sub).isDirectory()) {
						const files = readdirSync(sub)
							.filter((f) => audioRe.test(f))
							.sort()
							.map((f) => `${root}/${entry}/${f}`)
						if (files.length) tracks.push({ name: entry, files })
					}
				} catch {}
			}
		}
		ctx.json(res, 200, { ok: true, tracks })
		return true
	}

	if (isGetOrHead && u.pathname === '/api/arcade/assets/tetris/file') {
		const rel = (u.searchParams.get('path') || '').trim()
		const assetsDir = resolve(new URL('../../assets', import.meta.url).pathname)
		const full = rel.startsWith('stems/')
			? resolve(assetsDir, '../public', rel)
			: resolve(assetsDir, rel)
		const stemsRoot = resolve(assetsDir, '../public/stems') + '/'
		const tetrisRoot = join(assetsDir, 'tetris') + '/'
		const mimeMap: Record<string, string> = {
			'.mp3': 'audio/mpeg',
			'.wav': 'audio/wav',
			'.ogg': 'audio/ogg',
			'.m4a': 'audio/mp4',
			'.flac': 'audio/flac',
			'.aac': 'audio/aac',
			'.webm': 'audio/webm',
		}
		const ext = extname(full).toLowerCase()
		const inAllowedDir = full.startsWith(stemsRoot) || full.startsWith(tetrisRoot)
		if (!rel || !inAllowedDir || !mimeMap[ext] || !existsSync(full)) {
			res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
			res.end('audio asset not found')
			return true
		}
		const asset = getAudioStaticAsset(full)
		sendStaticAsset(req, res, asset, {
			contentType: mimeMap[ext],
			cacheControl: staticAssetCacheControl(u),
			compress: false,
		})
		return true
	}

	const metalMatch = u.pathname.match(/^\/api\/arcade\/assets\/metal\/([a-z0-9_]+\.png)$/)
	if (isGetOrHead && metalMatch) {
		const asset = getMetalStaticAsset(metalMatch[1])
		if (!asset) {
			res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
			res.end('asset not found')
			return true
		}
		sendStaticAsset(req, res, asset, {
			contentType: 'image/png',
			cacheControl: staticAssetCacheControl(u),
			compress: false,
		})
		return true
	}

	if (
		isGetOrHead &&
		(u.pathname === '/api/arcade/assets/three.module.js' ||
			u.pathname === '/api/arcade/assets/three.core.js')
	) {
		const file =
			u.pathname === '/api/arcade/assets/three.module.js' ? 'three.module.js' : 'three.core.js'
		const asset = getThreeAsset(file)
		sendStaticAsset(req, res, asset, {
			contentType: 'application/javascript; charset=utf-8',
			cacheControl: staticAssetCacheControl(u),
			compress: true,
		})
		return true
	}

	if (isGetOrHead && u.pathname.startsWith('/api/arcade/assets/jsm/')) {
		const rel = u.pathname.slice('/api/arcade/assets/jsm/'.length)
		const asset = getThreeJsmAsset(rel)
		if (!asset) {
			res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
			res.end('jsm asset not found')
			return true
		}
		sendStaticAsset(req, res, asset, {
			contentType: rel.endsWith('.wasm')
				? 'application/wasm'
				: 'application/javascript; charset=utf-8',
			cacheControl: staticAssetCacheControl(u),
			compress: true,
		})
		return true
	}

	const aquariumMatch = u.pathname.match(/^\/api\/arcade\/assets\/aquarium\/([a-z0-9_-]+)$/)
	if (isGetOrHead && aquariumMatch) {
		const entry = getAquariumStaticAsset(aquariumMatch[1])
		if (!entry) {
			res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
			res.end('aquarium asset not found')
			return true
		}
		sendStaticAsset(req, res, entry.asset, {
			contentType: entry.contentType,
			cacheControl: staticAssetCacheControl(u),
			compress: false,
		})
		return true
	}

	if (req.method === 'GET' && u.pathname === '/api/arcade/state') {
		const id = u.searchParams.get('hub') || ''
		if (!id) return (ctx.json(res, 400, { ok: false }), true)
		const h = hubs.get(id)
		if (!h) return (ctx.json(res, 404, { ok: false, error: 'HUB_NOT_FOUND' }), true)
		const gh = getGameHub(h)
		const pollUid = (u.searchParams.get('uid') || '').trim().slice(0, 64)
		if (pollUid) {
			const now = Date.now()
			cancelDisconnectTimer(gh, pollUid)
			h.lastSeen.set(pollUid, now)
			gh.lastSeen.set(pollUid, now)
		}
		ctx.json(res, 200, { ok: true, state: publicHub(h) })
		return true
	}

	if (req.method === 'GET' && u.pathname === '/api/arcade/leaderboard') {
		const roomParam = (u.searchParams.get('roomId') || '').trim()
		const hubParam = (u.searchParams.get('hub') || '').trim()
		let roomKey = roomParam
		if (!roomKey && hubParam) {
			const h = hubs.get(hubParam)
			const firstRoom = h ? [...h.rooms][0] : undefined
			if (firstRoom) roomKey = String(firstRoom)
			else {
				const prefix = hubParam.split(':')[0]
				if (/^\d+$/.test(prefix)) roomKey = prefix
			}
		}
		ctx.json(res, 200, { ok: true, leaderboard: leaderboard.getRoomView(roomKey || 'global') })
		return true
	}

	if (req.method === 'GET' && u.pathname === '/api/arcade/events') {
		const id = u.searchParams.get('hub') || ''
		if (!id) return (ctx.json(res, 400, { ok: false }), true)
		const h = hubs.get(id)
		if (!h) return (ctx.json(res, 404, { ok: false, error: 'HUB_NOT_FOUND' }), true)
		if (activeArcadeSse >= MAX_ARCADE_SSE) {
			return (ctx.json(res, 503, { ok: false, error: 'TOO_MANY_SSE_CLIENTS' }), true)
		}
		res.writeHead(200, {
			'Content-Type': 'text/event-stream; charset=utf-8',
			'Cache-Control': 'no-cache, no-transform',
			Connection: 'keep-alive',
			'X-Accel-Buffering': 'no',
		})
		res.write(': ok\n\n')
		const sseUid =
			(u.searchParams.get('uid') || '').trim().slice(0, 64) || `anon-${randomUUID().slice(0, 8)}`
		const gh = getGameHub(h)
		cancelDisconnectTimer(gh, sseUid)
		gh.lastSeen.set(sseUid, Date.now())
		activeArcadeSse += 1
		h.subscribers.set(res, sseUid)
		broadcastHub(h, false)
		if (gh !== h) broadcastGameHub(gh, false)
		let cleaned = false
		const cleanup = () => {
			if (cleaned) return
			cleaned = true
			clearInterval(heartbeat)
			clearTimeout(idleTimer)
			if (h.subscribers.delete(res)) {
				activeArcadeSse = Math.max(0, activeArcadeSse - 1)
				scheduleDisconnectCleanup(h, gh, sseUid)
				broadcastHub(h, false)
				if (gh !== h) broadcastGameHub(gh, false)
			}
		}
		const heartbeat = setInterval(() => {
			try {
				if (res.writableEnded || res.destroyed) cleanup()
				else res.write(': ping\n\n')
			} catch {
				cleanup()
			}
		}, 25_000)
		const idleTimer = setTimeout(() => {
			try {
				res.end()
			} catch {
				// ignore
			}
			cleanup()
		}, SSE_MAX_AGE_MS)
		req.on('close', cleanup)
		res.on('close', cleanup)
		return true
	}

	if (req.method !== 'POST') return false
	let body: Record<string, any>
	try {
		body = JSON.parse((await ctx.readBody(req)).toString('utf8') || '{}') as Record<string, any>
	} catch {
		ctx.json(res, 400, { ok: false, error: 'BAD_JSON' })
		return true
	}
	const v = verifyInitData(String(body.initData ?? ''), ctx.token)
	if (!v.hashOk || !v.fresh) {
		ctx.json(res, 401, { ok: false, error: 'INIT_DATA_INVALID' })
		return true
	}
	const player = extractPlayer(v.fields)
	const roomId = Number(v.fields.roomId)
	const hubId =
		String(body.hubId || body.hub || '').trim() ||
		`${v.fields.roomId || 'r'}:${v.fields.messageId || 'm'}`
	const h = getHub(hubId)
	const gh = getGameHub(h)
	const nowSeen = Date.now()
	cancelDisconnectTimer(gh, player.uid)
	h.lastSeen.set(player.uid, nowSeen)
	gh.lastSeen.set(player.uid, nowSeen)
	if (Number.isInteger(roomId) && roomId > 0) {
		h.rooms.add(roomId)
		gh.rooms.add(roomId)
	}

	const action = u.pathname.slice('/api/arcade/'.length)

	if (action === 'join') {
		const initTitle = String(body.title || '')
			.trim()
			.slice(0, 50)
		const hasVotes = h.poll.options.some((o) => o.voters.length > 0)
		if (initTitle && !hasVotes) h.poll.title = initTitle
		const mc = Number(v.fields.memberCount)
		if (Number.isInteger(mc) && mc > 0) h.poll.memberCount = mc
		broadcastHub(h, false)
		if (gh !== h) broadcastGameHub(gh, false)
		ctx.json(res, 200, { ok: true, player, state: publicHub(h) })
		return true
	}

	// ── 1. TTT ──
	if (action === 'ttt/join') {
		if (gh.ttt.players.X?.uid !== player.uid && gh.ttt.players.O?.uid !== player.uid) {
			if (!gh.ttt.players.X) gh.ttt.players.X = player
			else if (!gh.ttt.players.O) gh.ttt.players.O = player
		}
		broadcastGameHub(gh)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'ttt/leave') {
		if (gh.ttt.players.X?.uid === player.uid) gh.ttt.players.X = null
		if (gh.ttt.players.O?.uid === player.uid) gh.ttt.players.O = null
		broadcastGameHub(gh)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'ttt/swap') {
		const tmp = gh.ttt.players.X
		gh.ttt.players.X = gh.ttt.players.O
		gh.ttt.players.O = tmp
		broadcastGameHub(gh)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'ttt/clear') {
		gh.ttt = newTtt(1)
		broadcastGameHub(gh)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'ttt/resign') {
		const mk: TttMark | null =
			gh.ttt.players.X?.uid === player.uid ? 'X' : gh.ttt.players.O?.uid === player.uid ? 'O' : null
		if (mk && !gh.ttt.winner) {
			const w: TttMark = mk === 'X' ? 'O' : 'X'
			gh.ttt.winner = w
			gh.ttt.wins[w] += 1
			gh.ttt.note = `🏳️ ${player.name} 認輸，${gh.ttt.players[w]?.name ?? w} 獲勝！`
			leaderboard.recordMatch(gh.rooms, {
				game: 'ttt',
				winner: gh.ttt.players[w],
				loser: player,
				draw: false,
				summary: `❌⭕ 井字棋：${gh.ttt.players[w]?.name ?? w} 勝 ${player.name}（認輸）`,
			})
			void sendToRooms(gh, `❌⭕ 井字棋：${gh.ttt.note}`, ctx)
			broadcastGameHub(gh)
		}
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'ttt/move') {
		const idx = Number(body.index)
		const mk: TttMark | null =
			gh.ttt.players.X?.uid === player.uid ? 'X' : gh.ttt.players.O?.uid === player.uid ? 'O' : null
		if (mk && !gh.ttt.winner && gh.ttt.turn === mk && idx >= 0 && idx < 9 && !gh.ttt.board[idx]) {
			gh.ttt.board[idx] = mk
			const r = checkTtt(gh.ttt.board)
			gh.ttt.winner = r.winner
			gh.ttt.winLine = r.winLine
			if (!r.winner) gh.ttt.turn = mk === 'X' ? 'O' : 'X'
			else {
				gh.ttt.wins[r.winner] += 1
				const sym = (c: '' | TttMark) => (c === 'X' ? '❌' : c === 'O' ? '⭕' : '⬜')
				const grid = [0, 3, 6]
					.map((i) => sym(gh.ttt.board[i]) + sym(gh.ttt.board[i + 1]) + sym(gh.ttt.board[i + 2]))
					.join('\n')
				const msg =
					r.winner === 'draw'
						? `🤝 井字棋平手！\n${grid}`
						: `🏆 井字棋：${gh.ttt.players[r.winner]?.name ?? r.winner} (${r.winner}) 獲勝！\n${grid}`
				if (r.winner === 'draw') {
					leaderboard.recordMatch(gh.rooms, {
						game: 'ttt',
						winner: gh.ttt.players.X,
						loser: gh.ttt.players.O,
						draw: true,
						summary: `❌⭕ 井字棋：${gh.ttt.players.X?.name ?? 'X'} 與 ${gh.ttt.players.O?.name ?? 'O'} 平手`,
					})
				} else {
					const loserMark: TttMark = r.winner === 'X' ? 'O' : 'X'
					leaderboard.recordMatch(gh.rooms, {
						game: 'ttt',
						winner: gh.ttt.players[r.winner],
						loser: gh.ttt.players[loserMark],
						draw: false,
						summary: `❌⭕ 井字棋：${gh.ttt.players[r.winner]?.name ?? r.winner} 擊敗 ${gh.ttt.players[loserMark]?.name ?? loserMark}`,
					})
				}
				void sendToRooms(gh, msg, ctx)
			}
			broadcastGameHub(gh)
		}
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'ttt/reset') {
		const { players, wins, round } = gh.ttt
		gh.ttt = newTtt(round + 1)
		gh.ttt.players = players
		gh.ttt.wins = wins
		broadcastGameHub(gh)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}

	// ── 2. Othello ──
	if (action === 'oth/join') {
		if (gh.oth.players.B?.uid !== player.uid && gh.oth.players.W?.uid !== player.uid) {
			if (!gh.oth.players.B) gh.oth.players.B = player
			else if (!gh.oth.players.W) gh.oth.players.W = player
		}
		broadcastGameHub(gh)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'oth/leave') {
		if (gh.oth.players.B?.uid === player.uid) gh.oth.players.B = null
		if (gh.oth.players.W?.uid === player.uid) gh.oth.players.W = null
		broadcastGameHub(gh)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'oth/swap') {
		const tmp = gh.oth.players.B
		gh.oth.players.B = gh.oth.players.W
		gh.oth.players.W = tmp
		broadcastGameHub(gh)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'oth/clear') {
		gh.oth = newOth(1)
		broadcastGameHub(gh)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'oth/resign') {
		const col: OthColor | null =
			gh.oth.players.B?.uid === player.uid ? 'B' : gh.oth.players.W?.uid === player.uid ? 'W' : null
		if (col && !gh.oth.winner) {
			const w: OthColor = col === 'B' ? 'W' : 'B'
			gh.oth.winner = w
			gh.oth.passBanner = `🏳️ ${player.name} 認輸`
			leaderboard.recordMatch(gh.rooms, {
				game: 'oth',
				winner: gh.oth.players[w],
				loser: player,
				draw: false,
				summary: `⚫⚪ 黑白棋：${gh.oth.players[w]?.name ?? w} 勝 ${player.name}（認輸）`,
			})
			void sendToRooms(
				gh,
				`⚫⚪ 黑白棋：${player.name} 認輸，${gh.oth.players[w]?.name ?? w} 獲勝！`,
				ctx,
			)
			broadcastGameHub(gh)
		}
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'oth/move') {
		const idx = Number(body.index)
		const col: OthColor | null =
			gh.oth.players.B?.uid === player.uid ? 'B' : gh.oth.players.W?.uid === player.uid ? 'W' : null
		if (col && !gh.oth.winner && gh.oth.turn === col && idx >= 0 && idx < 64) {
			const flips = othFlips(gh.oth.board, idx, col)
			if (flips.length) {
				gh.oth.board[idx] = col
				for (const f of flips) gh.oth.board[f] = col
				gh.oth.lastMove = idx
				gh.oth.scores = othScores(gh.oth.board)
				gh.oth.passBanner = ''
				const opp: OthColor = col === 'B' ? 'W' : 'B'
				const oppMoves = othValidMoves(gh.oth.board, opp)
				const myMoves = othValidMoves(gh.oth.board, col)
				if (oppMoves.length) {
					gh.oth.turn = opp
					gh.oth.validMoves = oppMoves
				} else if (myMoves.length) {
					gh.oth.turn = col
					gh.oth.validMoves = myMoves
					gh.oth.passBanner = `${opp === 'B' ? '黑棋' : '白棋'}無合法步，自動 Pass！換回${col === 'B' ? '黑棋' : '白棋'}`
				} else {
					gh.oth.validMoves = []
					gh.oth.winner =
						gh.oth.scores.B === gh.oth.scores.W
							? 'draw'
							: gh.oth.scores.B > gh.oth.scores.W
								? 'B'
								: 'W'
					const msg =
						gh.oth.winner === 'draw'
							? `🤝 黑白棋平手（⚫ ${gh.oth.scores.B} : ⚪ ${gh.oth.scores.W}）`
							: `🏆 黑白棋：${gh.oth.players[gh.oth.winner]?.name ?? gh.oth.winner} 獲勝（⚫ ${gh.oth.scores.B} : ⚪ ${gh.oth.scores.W}）！`
					if (gh.oth.winner === 'draw') {
						leaderboard.recordMatch(gh.rooms, {
							game: 'oth',
							winner: gh.oth.players.B,
							loser: gh.oth.players.W,
							draw: true,
							summary: `⚫⚪ 黑白棋平手（${gh.oth.scores.B}:${gh.oth.scores.W}）`,
						})
					} else {
						const loserCol: OthColor = gh.oth.winner === 'B' ? 'W' : 'B'
						leaderboard.recordMatch(gh.rooms, {
							game: 'oth',
							winner: gh.oth.players[gh.oth.winner],
							loser: gh.oth.players[loserCol],
							draw: false,
							summary: `⚫⚪ 黑白棋：${gh.oth.players[gh.oth.winner]?.name ?? gh.oth.winner} 勝 ${gh.oth.players[loserCol]?.name ?? loserCol}（${gh.oth.scores.B}:${gh.oth.scores.W}）`,
						})
					}
					void sendToRooms(gh, msg, ctx)
				}
				broadcastGameHub(gh)
			}
		}
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'oth/reset') {
		const prev = gh.oth.players
		gh.oth = newOth(gh.oth.round + 1)
		gh.oth.players = prev
		broadcastGameHub(gh)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}

	// ── 3. RPS ──
	if (action === 'rps/join') {
		if (gh.rps.players.A?.uid !== player.uid && gh.rps.players.B?.uid !== player.uid) {
			if (!gh.rps.players.A) gh.rps.players.A = player
			else if (!gh.rps.players.B) gh.rps.players.B = player
		}
		broadcastGameHub(gh)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'rps/leave') {
		if (gh.rps.players.A?.uid === player.uid) {
			gh.rps.players.A = null
			gh.rps.picks.A = null
		}
		if (gh.rps.players.B?.uid === player.uid) {
			gh.rps.players.B = null
			gh.rps.picks.B = null
		}
		broadcastGameHub(gh)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'rps/clear') {
		gh.rps = newRps(gh.rps.bestOf)
		broadcastGameHub(gh)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'rps/bestof') {
		const bo = Number(body.bestOf)
		if (bo === 1 || bo === 3 || bo === 5) {
			const prev = gh.rps.players
			gh.rps = newRps(bo)
			gh.rps.players = prev
			broadcastGameHub(gh)
		}
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'rps/pick') {
		const pick = body.pick as RpsPick
		if (!['rock', 'paper', 'scissors'].includes(pick))
			return (ctx.json(res, 400, { ok: false }), true)
		if (gh.rps.players.A?.uid !== player.uid && gh.rps.players.B?.uid !== player.uid) {
			if (!gh.rps.players.A) gh.rps.players.A = player
			else if (!gh.rps.players.B) gh.rps.players.B = player
		}
		const side =
			gh.rps.players.A?.uid === player.uid ? 'A' : gh.rps.players.B?.uid === player.uid ? 'B' : null
		if (side && !gh.rps.matchWinner) {
			gh.rps.revealed = null
			gh.rps.picks[side] = pick
			if (gh.rps.picks.A && gh.rps.picks.B) {
				const rw = judgeRps(gh.rps.picks.A, gh.rps.picks.B)
				if (rw === 'A') gh.rps.scores.A += 1
				else if (rw === 'B') gh.rps.scores.B += 1
				gh.rps.revealed = { A: gh.rps.picks.A, B: gh.rps.picks.B, roundWinner: rw }
				gh.rps.history.push({
					round: gh.rps.round,
					A: gh.rps.picks.A,
					B: gh.rps.picks.B,
					winner: rw,
				})
				gh.rps.picks = { A: null, B: null }
				gh.rps.round += 1
				const need = Math.ceil(gh.rps.bestOf / 2)
				if (gh.rps.scores.A >= need || gh.rps.scores.B >= need) {
					gh.rps.matchWinner = gh.rps.scores.A >= need ? 'A' : 'B'
					const loserSide = gh.rps.matchWinner === 'A' ? 'B' : 'A'
					const wName = gh.rps.players[gh.rps.matchWinner]?.name ?? gh.rps.matchWinner
					const lName = gh.rps.players[loserSide]?.name ?? loserSide
					leaderboard.recordMatch(gh.rooms, {
						game: 'rps',
						winner: gh.rps.players[gh.rps.matchWinner],
						loser: gh.rps.players[loserSide],
						draw: false,
						summary: `✊✋✌️ 猜拳：${wName} 勝 ${lName}（${gh.rps.scores.A}:${gh.rps.scores.B}）`,
					})
					void sendToRooms(
						gh,
						`✊✋✌️ 猜拳（${gh.rps.bestOf} 戰制）：🏆 ${wName} 獲勝（${gh.rps.scores.A} : ${gh.rps.scores.B}）！`,
						ctx,
					)
				}
			}
			broadcastGameHub(gh)
		}
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'rps/reset') {
		const prev = gh.rps.players
		gh.rps = newRps(gh.rps.bestOf)
		gh.rps.players = prev
		broadcastGameHub(gh)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}

	// ── 4. Tetris ──
	if (action === 'tetris/mode') {
		if (body.mode === 'coop' || body.mode === 'versus') {
			gh.tetris.mode = body.mode
			broadcastGameHub(gh)
		}
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'tetris/goal') {
		gh.tetris.coopGoal = gh.tetris.coopGoal >= 30 ? 10 : gh.tetris.coopGoal + 10
		gh.tetris.cleared = gh.tetris.totalLines >= gh.tetris.coopGoal
		broadcastGameHub(gh)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'tetris/score') {
		const score = Math.max(0, Math.floor(Number(body.score) || 0))
		const linesDelta = Math.max(0, Math.min(20, Math.floor(Number(body.linesDelta) || 0)))
		const mini = typeof body.mini === 'string' && body.mini.length === 200 ? body.mini : ''
		const cur = gh.tetris.board[player.uid] ?? {
			uid: player.uid,
			name: player.name,
			score: 0,
			lines: 0,
			mini: '',
			alive: true,
			updatedAt: 0,
		}
		cur.name = player.name
		cur.score = Math.max(cur.score, score)
		cur.lines += linesDelta
		if (mini) cur.mini = mini
		cur.alive = body.alive !== false
		cur.updatedAt = Date.now()
		gh.tetris.board[player.uid] = cur
		leaderboard.recordTetris(gh.rooms, player, score, linesDelta)
		if (linesDelta > 0) {
			const wasCleared = gh.tetris.cleared
			gh.tetris.totalLines += linesDelta
			if (gh.tetris.mode === 'coop' && !wasCleared && gh.tetris.totalLines >= gh.tetris.coopGoal) {
				gh.tetris.cleared = true
				const names = Object.values(gh.tetris.board)
					.map((x) => `${x.name}(${x.lines}行)`)
					.join('、')
				void sendToRooms(
					gh,
					`🧱 俄羅斯方塊合作通關！全場累計消滿 ${gh.tetris.coopGoal} 行：${names}`,
					ctx,
				)
			}
			let garbageToSend = 0
			if (body.garbageSent !== undefined) {
				garbageToSend = Math.max(0, Math.min(10, Math.floor(Number(body.garbageSent) || 0)))
			} else {
				const attackLines =
					body.attackLines !== undefined
						? Math.max(0, Math.min(4, Math.floor(Number(body.attackLines) || 0)))
						: linesDelta
				if (attackLines >= 2) garbageToSend = attackLines - 1
			}
			if (gh.tetris.mode === 'versus' && garbageToSend >= 1) {
				gh.tetris.garbageSeq += 1
				gh.tetris.lastGarbage = {
					seq: gh.tetris.garbageSeq,
					fromUid: player.uid,
					fromName: player.name,
					lines: garbageToSend,
					at: Date.now(),
				}
			}
		}
		broadcastGameHub(gh)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}

	// ── 7. Leaderboard Share ──
	if (action === 'leaderboard/share') {
		const roomKey = Number.isInteger(roomId) && roomId > 0 ? String(roomId) : 'global'
		const lb = leaderboard.getRoomView(roomKey)
		const medals = ['🥇', '🥈', '🥉']
		const lines = ['🏆 **全群跨局總排行榜**']
		if (lb.overall.length) {
			lines.push('**🏅 對戰總勝場**')
			lb.overall.slice(0, 5).forEach((p, i) => {
				lines.push(
					`${medals[i] ?? `${i + 1}.`} ${p.name}：${p.totalWins} 勝（❌${p.tttWins} / ⚫${p.othWins} / ✊${p.rpsWins}）`,
				)
			})
		}
		if (lb.tetris.length) {
			lines.push('**🧱 俄羅斯方塊最高分**')
			lb.tetris.slice(0, 5).forEach((p, i) => {
				lines.push(
					`${medals[i] ?? `${i + 1}.`} ${p.name}：${p.tetrisBestScore} 分（累計 ${p.tetrisTotalLines} 行）`,
				)
			})
		}
		if (lb.racing.length) {
			lines.push('**🏎️ 城市競速最速**')
			lb.racing.slice(0, 5).forEach((p, i) => {
				lines.push(
					`${medals[i] ?? `${i + 1}.`} ${p.name}：${formatRaceTime(p.raceBestMs || 0)}${p.raceBestTrack ? `（${p.raceBestTrack}）` : ''}・冠軍 ${p.raceWins ?? 0} 次`,
				)
			})
		}
		if (lb.metal.length) {
			lines.push('**🪖 鋼鐵突擊最高分**')
			lb.metal.slice(0, 5).forEach((p, i) => {
				lines.push(
					`${medals[i] ?? `${i + 1}.`} ${p.name}：${p.metalBestScore ?? 0} 分（通關 ${p.metalClears ?? 0} 次・單人 ${p.metalSoloClears ?? 0}／多人 ${p.metalMultiClears ?? 0}${p.metalBestMs ? `・最快 ${formatMetalDuration(p.metalBestMs)}` : ''}）`,
				)
			})
		}
		if (!lb.overall.length && !lb.tetris.length && !lb.racing.length && !lb.metal.length) {
			lines.push('目前尚無戰績紀錄，快來開局搶佔榜首！')
		}
		const r = await sendToRooms(h, lines.join('\n'), ctx)
		return (ctx.json(res, 200, { ...r, state: publicHub(h) }), true)
	}
	if (action === 'leaderboard/reset-season') {
		const role = v.fields.role || ''
		if (role && role !== 'owner') {
			return (ctx.json(res, 403, { ok: false, error: '只有群主可以結算本季並開啟新賽季' }), true)
		}
		const roomKey = Number.isInteger(roomId) && roomId > 0 ? String(roomId) : 'global'
		const archived = leaderboard.resetSeason(roomKey, player.name)
		const lbNow = leaderboard.getRoomView(roomKey)
		const lines = [
			`🏁 **第 ${archived.season} 季排行榜結算**（由 ${player.name} 結算，已開啟第 ${lbNow.season} 季）`,
		]
		if (archived.topOverall.length) {
			lines.push(
				'🏅 對戰前三名：' +
					archived.topOverall.map((p, i) => `${i + 1}.${p.name}(${p.totalWins}勝)`).join('、'),
			)
		}
		if (archived.topTetris.length) {
			lines.push(
				'🧱 方塊前三名：' +
					archived.topTetris.map((p, i) => `${i + 1}.${p.name}(${p.tetrisBestScore}分)`).join('、'),
			)
		}
		if (archived.topMetal && archived.topMetal.length) {
			lines.push(
				'🪖 鋼鐵突擊前三名：' +
					archived.topMetal.map((p, i) => `${i + 1}.${p.name}(${p.metalBestScore}分)`).join('、'),
			)
		}
		void sendToRooms(h, lines.join('\n'), ctx)
		return (ctx.json(res, 200, { ok: true, season: lbNow.season, state: publicHub(h) }), true)
	}

	// ── 5. Poll ──
	if (action === 'poll/toggle-multi') {
		h.poll.multi = !h.poll.multi
		broadcastHub(h)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'poll/toggle-anon') {
		const hasVotes = h.poll.options.some((o) => o.voters.length > 0)
		if (hasVotes && h.poll.anonymous) {
			return (
				ctx.json(res, 400, { ok: false, error: '已有人參與匿名投票，為保護隱私不可切回實名' }),
				true
			)
		}
		h.poll.anonymous = !h.poll.anonymous
		broadcastHub(h)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'poll/template') {
		const tpl = POLL_TEMPLATES[String(body.template || '')]
		if (tpl) {
			h.poll.title = tpl.title
			h.poll.multi = tpl.multi
			h.poll.anonymous = tpl.anonymous
			h.poll.capacity = tpl.capacity
			h.poll.closed = false
			h.poll.options = tpl.options.map((label, i) => ({
				id: 'o' + i + '-' + Date.now().toString(36),
				label,
				voters: [],
			}))
			broadcastHub(h)
		}
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'poll/toggle-close') {
		h.poll.closed = !h.poll.closed
		broadcastHub(h)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'poll/vote') {
		if (!h.poll.closed) {
			const oid = String(body.optionId || '')
			const target = h.poll.options.find((o) => o.id === oid)
			if (target) {
				const had = target.voters.some((x) => x.uid === player.uid)
				if (!h.poll.multi) {
					for (const o of h.poll.options) o.voters = o.voters.filter((x) => x.uid !== player.uid)
				}
				if (!had) target.voters.push(player)
				else if (h.poll.multi) target.voters = target.voters.filter((x) => x.uid !== player.uid)
				broadcastHub(h)
			}
		}
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'poll/add') {
		const label = String(body.label || '')
			.trim()
			.slice(0, 30)
		if (label && h.poll.options.length < 12) {
			h.poll.options.push({ id: 'o' + Date.now().toString(36), label, voters: [] })
			broadcastHub(h)
		}
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'poll/del') {
		const oid = String(body.optionId || '')
		if (h.poll.options.length > 2) {
			h.poll.options = h.poll.options.filter((o) => o.id !== oid)
			broadcastHub(h)
		}
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'poll/create') {
		const title = String(body.title || '')
			.trim()
			.slice(0, 50)
		const opts = Array.isArray(body.options)
			? body.options
					.map((x) => String(x).trim().slice(0, 30))
					.filter(Boolean)
					.slice(0, 12)
			: []
		if (title) h.poll.title = title
		if (body.capacity !== undefined) {
			const c = Number(body.capacity)
			h.poll.capacity = Number.isInteger(c) && c > 0 && c <= 500 ? c : null
		}
		if (opts.length >= 2) {
			h.poll.options = opts.map((label, i) => ({
				id: 'o' + i + '-' + Date.now().toString(36),
				label,
				voters: [],
			}))
			h.poll.closed = false
		}
		broadcastHub(h)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'poll/share') {
		const cap = h.poll.capacity
		const lines = h.poll.options.map((o) => {
			if (h.poll.anonymous) return `• ${o.label}：${o.voters.length} 票（匿名）`
			const names = o.voters
				.map((x, i) => (cap && i >= cap ? `${x.name}[候補#${i - cap + 1}]` : x.name))
				.join('、')
			return `• ${o.label}：${o.voters.length} 票${names ? '（' + names + '）' : ''}`
		})
		const r = await sendToRooms(
			h,
			`📊 投票結果《${h.poll.title}》${h.poll.closed ? '（已結束）' : ''}\n${lines.join('\n')}`,
			ctx,
		)
		return (ctx.json(res, 200, { ...r, state: publicHub(h) }), true)
	}

	// ── 6. Wheel / 尾牙抽獎機 ──
	if (action === 'wheel/toggle-norepeat') {
		h.wheel.noRepeat = !h.wheel.noRepeat
		broadcastHub(h)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'wheel/pool-toggle') {
		const idx = h.wheel.pool.findIndex((p) => p.uid === player.uid)
		if (idx >= 0) h.wheel.pool.splice(idx, 1)
		else h.wheel.pool.push(player)
		broadcastHub(h)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'wheel/pool-use') {
		const names = h.wheel.pool.map((p) => p.name).filter(Boolean)
		if (names.length < 2) {
			return (ctx.json(res, 400, { ok: false, error: '自助獎池至少需要 2 人才能載入轉盤' }), true)
		}
		h.wheel.items = [...names]
		h.wheel.backupItems = [...names]
		broadcastHub(h)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'wheel/pool-clear') {
		h.wheel.pool = []
		broadcastHub(h)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'wheel/clear-winners') {
		h.wheel.winners = []
		h.wheel.history = []
		h.wheel.result = null
		h.wheel.items = [...h.wheel.backupItems]
		broadcastHub(h)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'wheel/draw') {
		const prize =
			String(body.prize || '')
				.trim()
				.slice(0, 30) || '幸運獎'
		const count = Math.max(1, Math.min(20, Number(body.count) || 1))
		const { picked, remaining } = drawMultipleItems(h.wheel.items, count, h.wheel.noRepeat)
		if (picked.length > 0) {
			if (h.wheel.noRepeat && remaining.length >= 2) {
				h.wheel.items = remaining
			}
			h.wheel.prizeName = prize
			h.wheel.drawCount = count
			h.wheel.result = picked.join('、')
			h.wheel.spunBy = player.name
			h.wheel.spunAt = Date.now()
			h.wheel.winners.push({ prize, names: picked, at: h.wheel.spunAt, by: player.name })
			h.wheel.spinId += 1
			h.wheel.history.push({
				spinId: h.wheel.spinId,
				result: `${prize}: ${picked.join('、')}`,
				by: player.name,
				at: h.wheel.spunAt,
			})
			broadcastHub(h)
		}
		return (ctx.json(res, 200, { ok: true, picked, state: publicHub(h) }), true)
	}
	if (action === 'wheel/restore') {
		h.wheel.items = [...h.wheel.backupItems]
		broadcastHub(h)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'wheel/items') {
		const items = Array.isArray(body.items)
			? body.items
					.map((x) => String(x).trim().slice(0, 20))
					.filter(Boolean)
					.slice(0, 60)
			: []
		if (items.length >= 2) {
			h.wheel.items = [...items]
			h.wheel.backupItems = [...items]
			broadcastHub(h)
		}
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'wheel/spin') {
		if (h.wheel.noRepeat && h.wheel.result && h.wheel.items.length > 2) {
			const prevIdx = h.wheel.items.indexOf(h.wheel.result)
			if (prevIdx >= 0) h.wheel.items.splice(prevIdx, 1)
		}
		const n = h.wheel.items.length
		const idx = Math.floor(Math.random() * n)
		const prize = String(body.prize || '')
			.trim()
			.slice(0, 30)
		h.wheel.spinId += 1
		h.wheel.targetIndex = idx
		h.wheel.result = h.wheel.items[idx]
		h.wheel.spunBy = player.name
		h.wheel.spunAt = Date.now()
		h.wheel.history.push({
			spinId: h.wheel.spinId,
			result: h.wheel.result,
			by: player.name,
			at: h.wheel.spunAt,
		})
		if (prize) {
			h.wheel.prizeName = prize
			h.wheel.winners.push({ prize, names: [h.wheel.result], at: h.wheel.spunAt, by: player.name })
		}
		broadcastHub(h)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'wheel/share') {
		let msg: string
		if (h.wheel.winners.length > 0) {
			const rows = h.wheel.winners.map((w) => `🎁 **${w.prize}**：${w.names.join('、')}`)
			msg = `🎡 **尾牙／活動得獎名單**\n${rows.join('\n')}`
		} else if (h.wheel.result) {
			msg = `🎡 幸運輪盤結果：${h.wheel.spunBy ?? player.name} 轉到了【${h.wheel.result}】！`
		} else {
			msg = `🎡 幸運輪盤尚未開獎`
		}
		const r = await sendToRooms(h, msg, ctx)
		return (ctx.json(res, 200, { ...r, state: publicHub(h) }), true)
	}

	// ── 8. Order (團購點餐) ──
	if (action === 'order/toggle-close') {
		h.order.closed = !h.order.closed
		broadcastHub(h)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'order/template') {
		const tpl = ORDER_TEMPLATES[String(body.template || '')]
		if (tpl) {
			h.order.shopName = tpl.shopName
			h.order.menu = [...tpl.menu]
			h.order.entries = []
			h.order.closed = false
			broadcastHub(h)
		}
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'order/create') {
		const shopName = String(body.shopName || '')
			.trim()
			.slice(0, 40)
		const deadline = String(body.deadline || '')
			.trim()
			.slice(0, 30)
		const payInfo = String(body.payInfo || '')
			.trim()
			.slice(0, 60)
		const menuText = String(body.menuText || '')
		if (shopName) h.order.shopName = shopName
		if (deadline) h.order.deadline = deadline
		if (payInfo) h.order.payInfo = payInfo
		if (menuText.trim()) {
			const parsed = parseMenuLines(menuText)
			if (parsed.length > 0) {
				h.order.menu = parsed
				h.order.entries = []
				h.order.closed = false
			}
		}
		broadcastHub(h)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'order/add') {
		if (!h.order.closed) {
			const item = h.order.menu.find((m) => m.id === String(body.itemId || ''))
			const qty = Math.max(1, Math.min(20, Math.floor(Number(body.qty) || 1)))
			const extraPrice = Math.max(0, Math.min(9999, Math.floor(Number(body.extraPrice) || 0)))
			const note = String(body.note || '')
				.trim()
				.slice(0, 40)
			if (item && h.order.entries.length < 300) {
				h.order.entries.push({
					id: randomUUID().slice(0, 10),
					uid: player.uid,
					name: player.name,
					itemId: item.id,
					itemName: item.name,
					price: item.price,
					extraPrice,
					note,
					qty,
					paid: false,
					at: Date.now(),
				})
				broadcastHub(h)
			}
		}
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'order/remove') {
		if (!h.order.closed) {
			const eid = String(body.entryId || '')
			h.order.entries = h.order.entries.filter((e) => !(e.id === eid && e.uid === player.uid))
			broadcastHub(h)
		}
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'order/toggle-paid') {
		const targetUid = String(body.targetUid || '')
		const mine = h.order.entries.filter((e) => e.uid === targetUid)
		if (mine.length > 0) {
			const nextPaid = !mine.every((e) => e.paid)
			for (const e of mine) e.paid = nextPaid
			broadcastHub(h)
		}
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'order/clear') {
		h.order.entries = []
		h.order.closed = false
		broadcastHub(h)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'order/share') {
		const mode = body.mode === 'billing' ? 'billing' : 'shop'
		const r = await sendToRooms(h, formatOrderShare(h.order, mode), ctx)
		return (ctx.json(res, 200, { ...r, state: publicHub(h) }), true)
	}

	// ── 9. Team (隨機分組) ──
	if (action === 'team/toggle-join') {
		const idx = h.team.members.findIndex((m) => m.uid === player.uid)
		if (idx >= 0) h.team.members.splice(idx, 1)
		else h.team.members.push(player)
		broadcastHub(h)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'team/config') {
		const title = String(body.title || '')
			.trim()
			.slice(0, 40)
		if (title) h.team.title = title
		if (Array.isArray(body.extraNames)) {
			h.team.extraNames = body.extraNames
				.map((x) => String(x).trim().slice(0, 20))
				.filter(Boolean)
				.slice(0, 100)
		}
		broadcastHub(h)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'team/shuffle') {
		const mode = body.mode === 'bySize' ? 'bySize' : 'byGroups'
		const groupCount = Math.max(2, Math.min(20, Math.floor(Number(body.groupCount) || 2)))
		const allNames = [...h.team.members.map((m) => m.name), ...h.team.extraNames]
		if (allNames.length < 2) {
			return (ctx.json(res, 400, { ok: false, error: '至少需要 2 人才能分組' }), true)
		}
		h.team.groupCount = groupCount
		h.team.groups = shuffleIntoGroups(allNames, groupCount, mode)
		h.team.lastShuffledBy = player.name
		h.team.lastShuffledAt = Date.now()
		broadcastHub(h)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'team/clear') {
		h.team.members = []
		h.team.extraNames = []
		h.team.groups = []
		broadcastHub(h)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'team/share') {
		const r = await sendToRooms(h, formatTeamsShare(h.team), ctx)
		return (ctx.json(res, 200, { ...r, state: publicHub(h) }), true)
	}

	// ── 10. Racing (偽 3D 房車公路衝刺) ──
	if (action === 'race/join') {
		const ok = joinRaceRoom(gh.race, player)
		broadcastGameHub(gh, false)
		return (
			ctx.json(res, ok ? 200 : 400, {
				ok,
				error: ok ? undefined : '車隊已滿（上限 6 人）',
				state: publicHub(h),
			}),
			true
		)
	}
	if (action === 'race/leave') {
		leaveRaceRoom(gh.race, player.uid)
		broadcastGameHub(gh, false)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'race/config') {
		configureRaceRoom(gh.race, {
			trackId: typeof body.trackId === 'string' ? body.trackId : undefined,
			laps: body.laps !== undefined ? Number(body.laps) : undefined,
		})
		broadcastGameHub(gh, false)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'race/start') {
		const started = startRace(gh.race, player)
		if (!started) {
			return (
				ctx.json(res, 409, {
					ok: false,
					error: '比賽進行中，無法重新開賽',
					state: publicHub(h),
				}),
				true
			)
		}
		broadcastGameHub(gh, false)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'race/reset') {
		resetRaceToLobby(gh.race)
		broadcastGameHub(gh, false)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'race/sync') {
		const now = Date.now()
		const { justFinishedRace } = syncRacerTelemetry(
			gh.race,
			player,
			{
				totalZ: Number(body.totalZ) || 0,
				x: Number(body.x) || 0,
				speed: Number(body.speed) || 0,
				steer: Number(body.steer) || 0,
				nitro: Boolean(body.nitro),
				lap: Number(body.lap) || 1,
				finished: Boolean(body.finished),
				finishMs: body.finishMs ? Number(body.finishMs) : null,
			},
			now,
		)
		if (justFinishedRace && gh.race.recordedRound !== gh.race.round) {
			gh.race.recordedRound = gh.race.round
			const track = RACE_TRACKS[gh.race.trackId] ?? RACE_TRACKS.sunset
			const top = gh.race.finalStandings[0]
			leaderboard.recordRace(gh.rooms, {
				trackId: gh.race.trackId,
				trackName: track.name,
				results: gh.race.finalStandings.map((s) => ({
					player: { uid: s.uid, name: s.name },
					rank: s.rank,
					finishMs: s.finishMs,
				})),
				summary: top
					? `🏎️ 房車賽車（${track.name}）：🥇 ${top.name} ${formatRaceTime(top.finishMs)}`
					: `🏎️ 房車賽車（${track.name}）完賽`,
			})
			broadcastGameHub(gh, false)
		}
		return (ctx.json(res, 200, { ok: true, serverNow: now, race: gh.race }), true)
	}
	if (action === 'race/share') {
		const r = await sendToRooms(gh, formatRaceShare(gh.race), ctx)
		return (ctx.json(res, 200, { ...r, state: publicHub(h) }), true)
	}

	// ── 11. Iron Slug (鋼鐵突擊 2–4 人線上合作) ──
	if (action.startsWith('metal/') && tickMetalLaunch(gh.metal)) broadcastGameHub(gh, false)
	if (action === 'metal/join') {
		const ok = joinMetalRoom(gh.metal, player, Date.now(), body.charId)
		broadcastGameHub(gh, false)
		return (
			ctx.json(res, ok ? 200 : 400, {
				ok,
				error: ok ? undefined : '小隊已滿（上限 4 人）',
				state: publicHub(h),
			}),
			true
		)
	}
	if (action === 'metal/leave') {
		leaveMetalRoom(gh.metal, player.uid)
		broadcastGameHub(gh, false)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'metal/config') {
		configureMetalRoom(gh.metal, {
			stageId: typeof body.stageId === 'string' ? body.stageId : undefined,
		})
		broadcastGameHub(gh, false)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'metal/start') {
		const phase = requestMetalStart(gh.metal, player, Date.now(), body.charId)
		if (phase === 'countdown') scheduleMetalLaunch(gh)
		broadcastGameHub(gh, false)
		return (ctx.json(res, 200, { ok: true, phase, state: publicHub(h) }), true)
	}
	if (action === 'metal/char') {
		const ok = setMetalChar(gh.metal, player.uid, body.charId)
		broadcastGameHub(gh, false)
		return (ctx.json(res, ok ? 200 : 400, { ok, state: publicHub(h) }), true)
	}
	if (action === 'metal/ready') {
		const ok = setMetalReady(gh.metal, player.uid, body.ready !== false)
		if (gh.metal.launchAt) scheduleMetalLaunch(gh)
		broadcastGameHub(gh, false)
		return (ctx.json(res, ok ? 200 : 400, { ok, state: publicHub(h) }), true)
	}
	if (action === 'metal/reset') {
		resetMetalToLobby(gh.metal)
		broadcastGameHub(gh, false)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'metal/sync') {
		const now = Date.now()
		const tankBody =
			body.tank && typeof body.tank === 'object'
				? (body.tank as Record<string, unknown>)
				: undefined
		const { justFinished } = syncMetalPlayer(
			gh.metal,
			player,
			{
				x: Number(body.x) || 0,
				y: Number(body.y) || 0,
				vx: Number(body.vx) || 0,
				vy: Number(body.vy) || 0,
				facing: Number(body.facing) || 1,
				aimY: Number(body.aimY) || 0,
				crouch: Boolean(body.crouch),
				onGround: body.onGround !== undefined ? Boolean(body.onGround) : undefined,
				shooting: Boolean(body.shooting),
				knife: Boolean(body.knife),
				inTank: Boolean(body.inTank),
				alive: body.alive !== false,
				invuln: Boolean(body.invuln),
				lives: Number(body.lives) || 0,
				weapon: typeof body.weapon === 'string' ? body.weapon : 'P',
				ammo: Number(body.ammo) || 0,
				grenades: Number(body.grenades) || 0,
				armor: body.armor !== undefined ? Number(body.armor) : undefined,
				coins: body.coins !== undefined ? Number(body.coins) : undefined,
				score: Number(body.score) || 0,
				kills: Number(body.kills) || 0,
				pows: Number(body.pows) || 0,
				cameraX: body.cameraX !== undefined ? Number(body.cameraX) : undefined,
				bossDamage: body.bossDamage !== undefined ? Number(body.bossDamage) : undefined,
				bossActive: Boolean(body.bossActive),
				killedIds: Array.isArray(body.killedIds) ? (body.killedIds as string[]) : undefined,
				rescuedPowIds: Array.isArray(body.rescuedPowIds)
					? (body.rescuedPowIds as string[])
					: undefined,
				brokenCrateIds: Array.isArray(body.brokenCrateIds)
					? (body.brokenCrateIds as string[])
					: undefined,
				explodedBarrelIds: Array.isArray(body.explodedBarrelIds)
					? (body.explodedBarrelIds as string[])
					: undefined,
				destroyedTowerIds: Array.isArray(body.destroyedTowerIds)
					? (body.destroyedTowerIds as string[])
					: undefined,
				detonatedMineIds: Array.isArray(body.detonatedMineIds)
					? (body.detonatedMineIds as string[])
					: undefined,
				oilWellDamage:
					body.oilWellDamage && typeof body.oilWellDamage === 'object'
						? (body.oilWellDamage as Record<string, number>)
						: undefined,
				foundSecretIds: Array.isArray(body.foundSecretIds)
					? (body.foundSecretIds as string[])
					: undefined,
				bossAttack:
					body.bossAttack && typeof body.bossAttack === 'object'
						? (body.bossAttack as SyncMetalInput['bossAttack'])
						: undefined,
				ambushWaves:
					body.ambushWaves && typeof body.ambushWaves === 'object'
						? (body.ambushWaves as Record<string, number>)
						: undefined,
				clearedAmbushIds: Array.isArray(body.clearedAmbushIds)
					? (body.clearedAmbushIds as string[])
					: undefined,
				shots: Array.isArray(body.shots) ? (body.shots as SyncMetalInput['shots']) : undefined,
				liveEnemies: Array.isArray(body.liveEnemies)
					? (body.liveEnemies as SyncMetalInput['liveEnemies'])
					: undefined,
				tank: tankBody
					? {
							x: Number(tankBody.x) || 0,
							y: Number(tankBody.y) || 0,
							hp: Number(tankBody.hp) || 0,
							facing: Number(tankBody.facing) || 1,
							destroyed: Boolean(tankBody.destroyed),
							action:
								tankBody.action === 'board' || tankBody.action === 'exit'
									? tankBody.action
									: 'none',
						}
					: undefined,
			},
			now,
		)
		if (justFinished) {
			recordMetalIfFinished(gh)
			broadcastGameHub(gh, false)
		}
		return (ctx.json(res, 200, { ok: true, serverNow: now, metal: gh.metal }), true)
	}
	if (action === 'metal/share') {
		const r = await sendToRooms(gh, formatMetalShare(gh.metal), ctx)
		return (ctx.json(res, 200, { ...r, state: publicHub(h) }), true)
	}

	// ── 12. Tug of War (節奏卡牌 1v1 拔河) ──
	if (action === 'tug/join') {
		const ok = joinTugRoom(gh.tug, player)
		broadcastGameHub(gh, false)
		return (
			ctx.json(res, ok ? 200 : 400, {
				ok,
				error: ok ? undefined : '拔河場已滿（上限 2 人）',
				state: publicHub(h),
			}),
			true
		)
	}
	if (action === 'tug/leave') {
		leaveTugRoom(gh.tug, player.uid)
		broadcastGameHub(gh, false)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'tug/start') {
		const started = startTugMatch(gh.tug, player)
		if (!started) {
			return (
				ctx.json(res, 409, {
					ok: false,
					error: '對戰進行中，或人數不足（需 2 人）',
					state: publicHub(h),
				}),
				true
			)
		}
		broadcastGameHub(gh, false)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'tug/beat') {
		const now = Date.now()
		const r = submitTugBeat(
			gh.tug,
			player.uid,
			{
				card: typeof body.card === 'string' ? body.card : undefined,
				focus: typeof body.focus === 'number' ? body.focus : Number(body.focus) || 0,
			},
			now,
		)
		const ticked = tugTick(gh.tug, now)
		if (r.accepted || r.resolved || ticked) broadcastGameHub(gh, false)
		return (
			ctx.json(res, 200, {
				ok: true,
				serverNow: now,
				accepted: r.accepted,
				resolved: r.resolved,
				roundWinner: r.roundWinner,
				matchWinner: r.matchWinner,
				tug: gh.tug,
			}),
			true
		)
	}
	if (action === 'tug/reset') {
		resetTugToLobby(gh.tug)
		broadcastGameHub(gh, false)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'tug/share') {
		const r = await sendToRooms(gh, formatTugShare(gh.tug), ctx)
		return (ctx.json(res, 200, { ...r, state: publicHub(h) }), true)
	}

	// ── 13. Boss 對決（2~4 人合作節奏拔河討伐） ──
	if (action === 'tugboss/join') {
		const ok = joinBossRoom(gh.tugBoss, player)
		broadcastGameHub(gh, false)
		return (
			ctx.json(res, ok ? 200 : 400, {
				ok,
				error: ok ? undefined : '討伐場已滿（上限 4 人）',
				state: publicHub(h),
			}),
			true
		)
	}
	if (action === 'tugboss/leave') {
		leaveBossRoom(gh.tugBoss, player.uid)
		broadcastGameHub(gh, false)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'tugboss/start') {
		const started = startBossMatch(gh.tugBoss, player)
		if (!started) {
			return (
				ctx.json(res, 409, {
					ok: false,
					error: '討伐進行中，或人數不足（需 2~4 人）',
					state: publicHub(h),
				}),
				true
			)
		}
		broadcastGameHub(gh, false)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'tugboss/beat') {
		const now = Date.now()
		const r = submitBossBeat(
			gh.tugBoss,
			player.uid,
			{
				card: typeof body.card === 'string' ? body.card : undefined,
				focus: typeof body.focus === 'number' ? body.focus : Number(body.focus) || 0,
			},
			now,
		)
		const ticked = bossTick(gh.tugBoss, now)
		if (r.accepted || r.resolved || ticked) broadcastGameHub(gh, false)
		return (
			ctx.json(res, 200, {
				ok: true,
				serverNow: now,
				accepted: r.accepted,
				resolved: r.resolved,
				winner: r.winner,
				tugBoss: gh.tugBoss,
			}),
			true
		)
	}
	if (action === 'tugboss/reset') {
		resetBossToLobby(gh.tugBoss)
		broadcastGameHub(gh, false)
		return (ctx.json(res, 200, { ok: true, state: publicHub(h) }), true)
	}
	if (action === 'tugboss/share') {
		const r = await sendToRooms(gh, formatBossShare(gh.tugBoss), ctx)
		return (ctx.json(res, 200, { ...r, state: publicHub(h) }), true)
	}

	ctx.json(res, 404, { ok: false, error: 'UNKNOWN_ACTION' })
	return true
}
