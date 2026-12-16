// 全群跨局總排行榜與戰績紀錄（Firestore 持久化）

import type { KvBackend } from './kvBackend.js'

export interface LeaderboardPlayer {
	uid: string
	name: string
}

export type VersusGame = 'ttt' | 'oth' | 'rps' | 'race'

export interface PlayerStats {
	uid: string
	name: string
	tttWins: number
	tttLosses: number
	tttDraws: number
	othWins: number
	othLosses: number
	othDraws: number
	rpsWins: number
	rpsLosses: number
	tetrisBestScore: number
	tetrisTotalLines: number
	raceWins?: number
	raceRaces?: number
	raceBestMs?: number
	raceBestTrack?: string
	totalWins: number
	updatedAt: number
}

export interface MatchRecord {
	game: VersusGame
	winnerUid: string | null
	winnerName: string | null
	loserUid: string | null
	loserName: string | null
	draw: boolean
	summary: string
	at: number
}

export interface SeasonArchive {
	season: number
	closedAt: number
	closedBy: string
	topOverall: Array<{ name: string; totalWins: number }>
	topTetris: Array<{ name: string; tetrisBestScore: number }>
}

export interface RoomLeaderboardDoc {
	roomKey: string
	season: number
	seasonHistory: SeasonArchive[]
	players: Record<string, PlayerStats>
	recentMatches: MatchRecord[]
	updatedAt: number
}

const LEADERBOARD_COL = 'room_leaderboards'
const MAX_RECENT_MATCHES = 20

function emptyPlayer(p: LeaderboardPlayer): PlayerStats {
	return {
		uid: p.uid,
		name: p.name,
		tttWins: 0,
		tttLosses: 0,
		tttDraws: 0,
		othWins: 0,
		othLosses: 0,
		othDraws: 0,
		rpsWins: 0,
		rpsLosses: 0,
		tetrisBestScore: 0,
		tetrisTotalLines: 0,
		raceWins: 0,
		raceRaces: 0,
		raceBestMs: 0,
		raceBestTrack: '',
		totalWins: 0,
		updatedAt: Date.now(),
	}
}

export class LeaderboardStore {
	private readonly rooms = new Map<string, RoomLeaderboardDoc>()
	private readonly pendingWrites = new Set<Promise<void>>()
	private backend: KvBackend | null = null

	async init(backend: KvBackend): Promise<number> {
		this.backend = backend
		const docs = await backend.list<Record<string, unknown>>(LEADERBOARD_COL)
		for (const { id, data } of docs) {
			const roomKey = typeof data.roomKey === 'string' ? data.roomKey : id
			this.rooms.set(roomKey, {
				roomKey,
				season: Number(data.season ?? 1),
				seasonHistory: Array.isArray(data.seasonHistory)
					? (data.seasonHistory as SeasonArchive[])
					: [],
				players: (data.players as Record<string, PlayerStats>) ?? {},
				recentMatches: Array.isArray(data.recentMatches)
					? (data.recentMatches as MatchRecord[])
					: [],
				updatedAt: Number(data.updatedAt ?? Date.now()),
			})
		}
		return docs.length
	}

	private getOrCreate(roomKey: string): RoomLeaderboardDoc {
		let doc = this.rooms.get(roomKey)
		if (!doc) {
			doc = {
				roomKey,
				season: 1,
				seasonHistory: [],
				players: {},
				recentMatches: [],
				updatedAt: Date.now(),
			}
			this.rooms.set(roomKey, doc)
		}
		return doc
	}

	private ensurePlayer(doc: RoomLeaderboardDoc, p: LeaderboardPlayer): PlayerStats {
		let s = doc.players[p.uid]
		if (!s) {
			s = emptyPlayer(p)
			doc.players[p.uid] = s
		} else if (p.name) {
			s.name = p.name
		}
		s.updatedAt = Date.now()
		return s
	}

	private persist(doc: RoomLeaderboardDoc) {
		doc.updatedAt = Date.now()
		if (!this.backend) return
		const p = this.backend
			.set(LEADERBOARD_COL, doc.roomKey, doc as unknown as Record<string, unknown>)
			.catch((err) => {
				console.error(`[leaderboard] persist failed room=${doc.roomKey}:`, err)
			})
			.finally(() => {
				this.pendingWrites.delete(p)
			})
		this.pendingWrites.add(p)
	}

	async flush(): Promise<void> {
		while (this.pendingWrites.size > 0) {
			await Promise.allSettled([...this.pendingWrites])
		}
	}

	private targetKeys(roomIds: Iterable<number>): string[] {
		const keys: string[] = []
		for (const rid of roomIds) {
			if (Number.isInteger(rid) && rid > 0) keys.push(String(rid))
		}
		return keys.length > 0 ? keys : ['global']
	}

	recordMatch(
		roomIds: Iterable<number>,
		opts: {
			game: VersusGame
			winner: LeaderboardPlayer | null
			loser: LeaderboardPlayer | null
			draw: boolean
			summary: string
		},
	): void {
		const now = Date.now()
		for (const key of this.targetKeys(roomIds)) {
			const doc = this.getOrCreate(key)
			if (opts.draw) {
				if (opts.winner) {
					const a = this.ensurePlayer(doc, opts.winner)
					if (opts.game === 'ttt') a.tttDraws += 1
					if (opts.game === 'oth') a.othDraws += 1
				}
				if (opts.loser && opts.loser.uid !== opts.winner?.uid) {
					const b = this.ensurePlayer(doc, opts.loser)
					if (opts.game === 'ttt') b.tttDraws += 1
					if (opts.game === 'oth') b.othDraws += 1
				}
			} else {
				if (opts.winner) {
					const w = this.ensurePlayer(doc, opts.winner)
					if (opts.game === 'ttt') w.tttWins += 1
					else if (opts.game === 'oth') w.othWins += 1
					else if (opts.game === 'rps') w.rpsWins += 1
					w.totalWins = w.tttWins + w.othWins + w.rpsWins
				}
				if (opts.loser && opts.loser.uid !== opts.winner?.uid) {
					const l = this.ensurePlayer(doc, opts.loser)
					if (opts.game === 'ttt') l.tttLosses += 1
					else if (opts.game === 'oth') l.othLosses += 1
					else if (opts.game === 'rps') l.rpsLosses += 1
				}
			}
			doc.recentMatches.push({
				game: opts.game,
				winnerUid: opts.draw ? null : (opts.winner?.uid ?? null),
				winnerName: opts.draw ? null : (opts.winner?.name ?? null),
				loserUid: opts.draw ? null : (opts.loser?.uid ?? null),
				loserName: opts.draw ? null : (opts.loser?.name ?? null),
				draw: opts.draw,
				summary: opts.summary,
				at: now,
			})
			if (doc.recentMatches.length > MAX_RECENT_MATCHES) {
				doc.recentMatches = doc.recentMatches.slice(-MAX_RECENT_MATCHES)
			}
			this.persist(doc)
		}
	}

	recordTetris(
		roomIds: Iterable<number>,
		player: LeaderboardPlayer,
		score: number,
		linesDelta: number,
	): void {
		if (score <= 0 && linesDelta <= 0) return
		for (const key of this.targetKeys(roomIds)) {
			const doc = this.getOrCreate(key)
			const s = this.ensurePlayer(doc, player)
			const changed = score > s.tetrisBestScore || linesDelta > 0
			if (score > s.tetrisBestScore) s.tetrisBestScore = score
			if (linesDelta > 0) s.tetrisTotalLines += linesDelta
			if (changed) this.persist(doc)
		}
	}

	recordRace(
		roomIds: Iterable<number>,
		opts: {
			trackName: string
			results: Array<{
				player: LeaderboardPlayer
				rank: number
				finishMs: number | null
			}>
			summary: string
		},
	): void {
		const finished = opts.results.filter((r) => r.finishMs && r.finishMs > 0)
		if (finished.length === 0) return
		const now = Date.now()
		const multiPlayer = opts.results.length >= 2
		for (const key of this.targetKeys(roomIds)) {
			const doc = this.getOrCreate(key)
			for (const r of finished) {
				const s = this.ensurePlayer(doc, r.player)
				s.raceRaces = (s.raceRaces ?? 0) + 1
				if (r.rank === 1) {
					s.raceWins = (s.raceWins ?? 0) + 1
					if (multiPlayer) {
						s.totalWins += 1
					}
				}
				if (r.finishMs && (!s.raceBestMs || r.finishMs < s.raceBestMs)) {
					s.raceBestMs = r.finishMs
					s.raceBestTrack = opts.trackName
				}
			}
			const winner = finished[0]
			doc.recentMatches.push({
				game: 'race',
				winnerUid: winner?.player.uid ?? null,
				winnerName: winner?.player.name ?? null,
				loserUid: null,
				loserName: null,
				draw: false,
				summary: opts.summary,
				at: now,
			})
			if (doc.recentMatches.length > MAX_RECENT_MATCHES) {
				doc.recentMatches = doc.recentMatches.slice(-MAX_RECENT_MATCHES)
			}
			this.persist(doc)
		}
	}

	resetSeason(roomKey: string, closedBy: string): SeasonArchive {
		const doc = this.getOrCreate(roomKey)
		const view = this.getRoomView(roomKey)
		const archive: SeasonArchive = {
			season: doc.season,
			closedAt: Date.now(),
			closedBy,
			topOverall: view.overall.slice(0, 3).map((p) => ({ name: p.name, totalWins: p.totalWins })),
			topTetris: view.tetris
				.slice(0, 3)
				.map((p) => ({ name: p.name, tetrisBestScore: p.tetrisBestScore })),
		}
		doc.seasonHistory.push(archive)
		if (doc.seasonHistory.length > 12) {
			doc.seasonHistory = doc.seasonHistory.slice(-12)
		}
		doc.season += 1
		doc.players = {}
		doc.recentMatches = []
		this.persist(doc)
		return archive
	}

	getRoomView(roomKey: string) {
		const doc = this.rooms.get(roomKey)
		if (!doc) {
			return {
				roomKey,
				season: 1,
				seasonHistory: [] as SeasonArchive[],
				overall: [] as PlayerStats[],
				tetris: [] as PlayerStats[],
				racing: [] as PlayerStats[],
				recentMatches: [] as MatchRecord[],
			}
		}
		const all = Object.values(doc.players)
		const overall = all
			.filter((p) => p.totalWins > 0 || p.tttDraws > 0 || p.othDraws > 0)
			.sort((a, b) => b.totalWins - a.totalWins || b.tetrisBestScore - a.tetrisBestScore)
			.slice(0, 20)
		const tetris = all
			.filter((p) => p.tetrisBestScore > 0 || p.tetrisTotalLines > 0)
			.sort(
				(a, b) => b.tetrisBestScore - a.tetrisBestScore || b.tetrisTotalLines - a.tetrisTotalLines,
			)
			.slice(0, 20)
		const racing = all
			.filter((p) => (p.raceBestMs ?? 0) > 0)
			.sort(
				(a, b) =>
					(a.raceBestMs || Infinity) - (b.raceBestMs || Infinity) ||
					(b.raceWins ?? 0) - (a.raceWins ?? 0),
			)
			.slice(0, 20)
		return {
			roomKey,
			season: doc.season,
			seasonHistory: [...doc.seasonHistory].reverse().slice(0, 6),
			overall,
			tetris,
			racing,
			recentMatches: [...doc.recentMatches].reverse().slice(0, 15),
		}
	}
}
