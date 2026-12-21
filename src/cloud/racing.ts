// 偽 3D 房車公路衝刺（Touring Car GP）多人房間引擎與賽道定義

export type RaceTrackId =
	'macau' | 'sunset' | 'tokyo' | 'alpine' | 'macau_pro' | 'sunset_pro' | 'tokyo_pro' | 'alpine_pro'
export type RaceStatus = 'lobby' | 'countdown' | 'racing' | 'finished'

export interface RaceTrackMeta {
	id: RaceTrackId
	name: string
	emoji: string
	subtitle: string
	segments: number
	segmentLength: number
}

export const RACE_TRACKS: Record<RaceTrackId, RaceTrackMeta> = {
	macau: {
		id: 'macau',
		name: '澳門東望洋',
		emoji: '🏁',
		subtitle: '經典街道 GT3・黃黑護欄與山路髮夾彎',
		segments: 460,
		segmentLength: 200,
	},
	sunset: {
		id: 'sunset',
		name: '夕陽海岸公路',
		emoji: '🌅',
		subtitle: '高速海風彎道・適合新手衝刺',
		segments: 420,
		segmentLength: 200,
	},
	tokyo: {
		id: 'tokyo',
		name: '東京灣高速',
		emoji: '🌃',
		subtitle: '夜間霓虹連彎・極速超車戰',
		segments: 460,
		segmentLength: 200,
	},
	alpine: {
		id: 'alpine',
		name: '阿爾卑斯山道',
		emoji: '🏔️',
		subtitle: '高低起伏髮夾彎・技術考驗',
		segments: 480,
		segmentLength: 200,
	},
	// 困難版：同場地佈景，路線多出髮夾與 S 彎（客戶端 TRACK_DEFS 同名）
	macau_pro: {
		id: 'macau_pro',
		name: '澳門東望洋・困難',
		emoji: '🏁',
		subtitle: '加長漁人碼頭 S 彎與回馬彎',
		segments: 488,
		segmentLength: 200,
	},
	sunset_pro: {
		id: 'sunset_pro',
		name: '夕陽海岸公路・困難',
		emoji: '🌅',
		subtitle: '斷崖 S 彎・燈塔髮夾・海灣迴旋',
		segments: 485,
		segmentLength: 200,
	},
	tokyo_pro: {
		id: 'tokyo_pro',
		name: '東京灣高速・困難',
		emoji: '🌃',
		subtitle: '彩虹 S 彎・港區急彎・濕地連彎',
		segments: 492,
		segmentLength: 200,
	},
	alpine_pro: {
		id: 'alpine_pro',
		name: '阿爾卑斯山道・困難',
		emoji: '🏔️',
		subtitle: '松林雙髮夾・高低落差',
		segments: 510,
		segmentLength: 200,
	},
}

export const RACE_MAX_PLAYERS = 6
export const RACE_COUNTDOWN_MS = 3200
/** 發車格前後間距／左右位置（與客戶端 gridSlotPose 對齊；真人先排、AI 接續） */
export const RACE_GRID_GAP_Z = 190
export const RACE_GRID_X = 0.42
export const RACE_MIN_VALID_FINISH_MS = 8000

export interface RaceRacer {
	uid: string
	name: string
	colorIdx: number
	/** 累計總行駛距離（跨圈，z >= 0） */
	totalZ: number
	/** 賽道橫向位置（-1.5 ~ 1.5，-1..1 為路面） */
	x: number
	/** 當前速度（遊戲內部單位，0 ~ 18000） */
	speed: number
	/** 轉向輸入（-1 左 / 0 直 / 1 右） */
	steer: number
	/** 是否正在噴射氮氣 */
	nitro: boolean
	/** 目前圈數（1-based） */
	lap: number
	finished: boolean
	finishMs: number | null
	updatedAt: number
}

export interface RaceStanding {
	uid: string
	name: string
	colorIdx: number
	rank: number
	finished: boolean
	finishMs: number | null
	progress: number
	isAi: boolean
}

export interface RaceRoomState {
	status: RaceStatus
	trackId: RaceTrackId
	laps: number
	round: number
	seed: number
	hostUid: string | null
	countdownEndAt: number
	startedAt: number
	finishedAt: number
	recordedRound: number
	players: Record<string, RaceRacer>
	queuedPlayers?: Record<string, { uid: string; name: string }>
	finalStandings: RaceStanding[]
}

export function newRaceRoom(round = 1): RaceRoomState {
	return {
		status: 'lobby',
		trackId: 'macau',
		laps: 2,
		round,
		seed: 1001,
		hostUid: null,
		countdownEndAt: 0,
		startedAt: 0,
		finishedAt: 0,
		recordedRound: 0,
		players: {},
		queuedPlayers: {},
		finalStandings: [],
	}
}

function promoteQueuedPlayers(room: RaceRoomState, now = Date.now()): void {
	const queue = room.queuedPlayers
	if (!queue) return
	const entries = Object.values(queue)
	room.queuedPlayers = {}
	for (const p of entries) {
		if (!room.players[p.uid] && Object.keys(room.players).length < RACE_MAX_PLAYERS) {
			const usedColors = new Set(Object.values(room.players).map((r) => r.colorIdx))
			let colorIdx = 0
			for (let i = 0; i < RACE_MAX_PLAYERS; i++) {
				if (!usedColors.has(i)) {
					colorIdx = i
					break
				}
			}
			room.players[p.uid] = {
				uid: p.uid,
				name: p.name,
				colorIdx,
				totalZ: 0,
				x: 0,
				speed: 0,
				steer: 0,
				nitro: false,
				lap: 1,
				finished: false,
				finishMs: null,
				updatedAt: now,
			}
			if (!room.hostUid) room.hostUid = p.uid
		}
	}
}

export function getTrackTotalLength(trackId: RaceTrackId, laps: number): number {
	const t = RACE_TRACKS[trackId] ?? RACE_TRACKS.sunset
	return t.segments * t.segmentLength * Math.max(1, Math.min(5, laps))
}

export function joinRaceRoom(
	room: RaceRoomState,
	player: { uid: string; name: string },
	now = Date.now(),
): boolean {
	room.queuedPlayers ??= {}
	const existing = room.players[player.uid]
	if (existing) {
		existing.name = player.name
		existing.updatedAt = now
		if (!room.hostUid) room.hostUid = player.uid
		delete room.queuedPlayers[player.uid]
		return true
	}
	if (room.status === 'countdown' || room.status === 'racing') {
		const queuedNewCount = Object.keys(room.queuedPlayers).filter((u) => !room.players[u]).length
		if (
			!room.queuedPlayers[player.uid] &&
			Object.keys(room.players).length + queuedNewCount >= RACE_MAX_PLAYERS
		) {
			return false
		}
		room.queuedPlayers[player.uid] = { uid: player.uid, name: player.name }
		return true
	}
	if (Object.keys(room.players).length >= RACE_MAX_PLAYERS) return false
	delete room.queuedPlayers[player.uid]
	const usedColors = new Set(Object.values(room.players).map((p) => p.colorIdx))
	let colorIdx = 0
	for (let i = 0; i < RACE_MAX_PLAYERS; i++) {
		if (!usedColors.has(i)) {
			colorIdx = i
			break
		}
	}
	room.players[player.uid] = {
		uid: player.uid,
		name: player.name,
		colorIdx,
		totalZ: 0,
		x: 0,
		speed: 0,
		steer: 0,
		nitro: false,
		lap: 1,
		finished: false,
		finishMs: null,
		updatedAt: now,
	}
	if (!room.hostUid) room.hostUid = player.uid
	return true
}

export function leaveRaceRoom(room: RaceRoomState, uid: string): void {
	delete room.players[uid]
	if (room.queuedPlayers) delete room.queuedPlayers[uid]
	const remaining = Object.keys(room.players)
	if (room.hostUid === uid) {
		room.hostUid = remaining[0] ?? null
	}
	if (remaining.length === 0 && room.status !== 'lobby') {
		room.status = 'lobby'
		room.countdownEndAt = 0
		room.startedAt = 0
		room.finishedAt = 0
	}
}

export function configureRaceRoom(
	room: RaceRoomState,
	opts: { trackId?: string; laps?: number },
): void {
	if (room.status !== 'lobby' && room.status !== 'finished') return
	if (opts.trackId && opts.trackId in RACE_TRACKS) {
		room.trackId = opts.trackId as RaceTrackId
	}
	if (typeof opts.laps === 'number' && Number.isFinite(opts.laps)) {
		room.laps = Math.max(1, Math.min(3, Math.floor(opts.laps)))
	}
}

export function startRace(
	room: RaceRoomState,
	starter: { uid: string; name: string },
	now = Date.now(),
): boolean {
	if (room.status === 'countdown' || room.status === 'racing') return false
	promoteQueuedPlayers(room, now)
	if (!room.players[starter.uid]) {
		joinRaceRoom(room, starter, now)
	}
	const racers = Object.values(room.players)
	// 起跑格錯位排列（前後交錯，第一人稱視野可直接看見隊友）
	racers.forEach((r, idx) => {
		r.totalZ = idx * RACE_GRID_GAP_Z
		r.x = idx % 2 === 0 ? -RACE_GRID_X : RACE_GRID_X
		r.speed = 0
		r.steer = 0
		r.nitro = false
		r.lap = 1
		r.finished = false
		r.finishMs = null
		r.updatedAt = now
	})
	room.round += 1
	room.seed = (now % 999983) + 17
	room.status = 'countdown'
	room.countdownEndAt = now + RACE_COUNTDOWN_MS
	room.startedAt = room.countdownEndAt
	room.finishedAt = 0
	room.finalStandings = []
	return true
}

export function advanceRaceClock(room: RaceRoomState, now = Date.now()): void {
	if (room.status === 'countdown' && now >= room.countdownEndAt) {
		room.status = 'racing'
	}
	if (room.status === 'racing') {
		const racers = Object.values(room.players)
		if (racers.length === 0) {
			room.status = 'lobby'
			return
		}
		const finishedRacers = racers.filter((r) => r.finished)
		const allFinished = finishedRacers.length === racers.length
		// 若已有人衝線且超過 15 秒，自動結束剩餘未完賽玩家
		const firstFinishAt = finishedRacers.reduce((min, r) => Math.min(min, r.updatedAt), Infinity)
		const graceExpired = finishedRacers.length > 0 && now - firstFinishAt >= 15_000
		// 單場最長 4 分鐘自動結束避免卡死
		const hardTimeout = now - room.startedAt >= 240_000
		if (allFinished || graceExpired || hardTimeout) {
			room.status = 'finished'
			room.finishedAt = now
			room.finalStandings = computeRaceStandings(room)
		}
	}
}

export interface SyncRacerInput {
	totalZ: number
	x: number
	speed: number
	steer: number
	nitro: boolean
	lap: number
	finished?: boolean
	finishMs?: number | null
}

/**
 * 處理玩家高頻位置同步，回傳是否剛觸發完賽結算（供上層寫入排行榜）
 */
export function syncRacerTelemetry(
	room: RaceRoomState,
	player: { uid: string; name: string },
	input: SyncRacerInput,
	now = Date.now(),
): { justFinishedRace: boolean } {
	advanceRaceClock(room, now)
	const racer = room.players[player.uid]
	if (!racer) return { justFinishedRace: false }

	const totalLen = getTrackTotalLength(room.trackId, room.laps)
	racer.name = player.name
	racer.updatedAt = now

	if (room.status === 'racing' || room.status === 'countdown') {
		racer.totalZ = Math.max(0, Math.min(totalLen * 1.05, Number(input.totalZ) || 0))
		racer.x = Math.max(-2.2, Math.min(2.2, Number(input.x) || 0))
		racer.speed = Math.max(0, Math.min(22000, Number(input.speed) || 0))
		racer.steer = Math.max(-1, Math.min(1, Number(input.steer) || 0))
		racer.nitro = Boolean(input.nitro)
		racer.lap = Math.max(1, Math.min(room.laps, Math.floor(Number(input.lap) || 1)))

		if (
			room.status === 'racing' &&
			!racer.finished &&
			input.finished &&
			racer.totalZ >= totalLen * 0.96
		) {
			const serverElapsed = Math.max(RACE_MIN_VALID_FINISH_MS, now - room.startedAt)
			const reported = Number(input.finishMs)
			const validMs =
				Number.isFinite(reported) &&
				reported >= RACE_MIN_VALID_FINISH_MS &&
				Math.abs(reported - serverElapsed) < 12_000
					? Math.round(reported)
					: Math.round(serverElapsed)
			racer.finished = true
			racer.finishMs = validMs
			racer.totalZ = totalLen
		}
	}

	const prevStatus = room.status
	advanceRaceClock(room, now)
	const justFinishedRace = prevStatus !== 'finished' && room.status === 'finished'
	return { justFinishedRace }
}

export function computeRaceStandings(room: RaceRoomState): RaceStanding[] {
	const totalLen = getTrackTotalLength(room.trackId, room.laps)
	const list = Object.values(room.players).map((r) => ({
		uid: r.uid,
		name: r.name,
		colorIdx: r.colorIdx,
		rank: 0,
		finished: r.finished,
		finishMs: r.finishMs,
		progress: Math.min(1, r.totalZ / Math.max(1, totalLen)),
		isAi: false,
	}))
	list.sort((a, b) => {
		if (a.finished && b.finished) {
			return (a.finishMs ?? Infinity) - (b.finishMs ?? Infinity)
		}
		if (a.finished) return -1
		if (b.finished) return 1
		return b.progress - a.progress
	})
	list.forEach((item, i) => {
		item.rank = i + 1
	})
	return list
}

export function resetRaceToLobby(room: RaceRoomState): void {
	room.status = 'lobby'
	room.countdownEndAt = 0
	room.startedAt = 0
	room.finishedAt = 0
	room.finalStandings = []
	for (const r of Object.values(room.players)) {
		r.totalZ = 0
		r.x = 0
		r.speed = 0
		r.steer = 0
		r.nitro = false
		r.lap = 1
		r.finished = false
		r.finishMs = null
	}
	promoteQueuedPlayers(room)
}

export function formatRaceTime(ms: number | null | undefined): string {
	if (!ms || !Number.isFinite(ms) || ms <= 0) return '--:--.--'
	const totalSec = ms / 1000
	const mins = Math.floor(totalSec / 60)
	const secs = Math.floor(totalSec % 60)
	const cs = Math.floor((ms % 1000) / 10)
	return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`
}

export function formatRaceShare(room: RaceRoomState): string {
	const track = RACE_TRACKS[room.trackId] ?? RACE_TRACKS.sunset
	const standings =
		room.finalStandings.length > 0 ? room.finalStandings : computeRaceStandings(room)
	if (standings.length === 0) {
		return `🏎️ **房車公路衝刺（${track.emoji} ${track.name}）**\n尚無完賽紀錄`
	}
	const medals = ['🥇', '🥈', '🥉']
	const lines = [`🏎️ **房車公路衝刺戰報**（${track.emoji} ${track.name}・${room.laps} 圈）`]
	for (const s of standings) {
		const m = medals[s.rank - 1] ?? `${s.rank}.`
		const timeStr = s.finished
			? formatRaceTime(s.finishMs)
			: `進行中 ${Math.round(s.progress * 100)}%`
		lines.push(`${m} **${s.name}** — ${timeStr}`)
	}
	return lines.join('\n')
}
