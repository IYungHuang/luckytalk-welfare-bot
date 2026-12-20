import { describe, expect, it } from 'vitest'
import { MemoryKvBackend } from '../../src/cloud/kvBackend'
import { LeaderboardStore } from '../../src/cloud/leaderboard'

describe('LeaderboardStore', () => {
	it('accumulates versus wins, Tetris high scores, and survives cold restarts', async () => {
		const backend = new MemoryKvBackend()

		const lb1 = new LeaderboardStore()
		await lb1.init(backend)

		const alice = { uid: 'u-alice', name: 'Alice' }
		const bob = { uid: 'u-bob', name: 'Bob' }

		lb1.recordMatch([211973], {
			game: 'ttt',
			winner: alice,
			loser: bob,
			draw: false,
			summary: '❌⭕ 井字棋：Alice 擊敗 Bob',
		})
		lb1.recordMatch([211973], {
			game: 'rps',
			winner: alice,
			loser: bob,
			draw: false,
			summary: '✊✋✌️ 猜拳：Alice 勝 Bob',
		})
		lb1.recordTetris([211973], bob, 1200, 4)
		lb1.recordTetris([211973], bob, 900, 2) // 最高分維持 1200，累計行數變 6
		lb1.recordTetris([211973], alice, 600, 3)

		// 等待非同步背景 persist 完成
		await new Promise((r) => setTimeout(r, 20))

		// 模擬 Cloud Run 冷啟動從同一個後端還原
		const lb2 = new LeaderboardStore()
		const count = await lb2.init(backend)
		expect(count).toBe(1)

		const view = lb2.getRoomView('211973')
		expect(view.overall[0]).toMatchObject({
			uid: 'u-alice',
			totalWins: 2,
			tttWins: 1,
			rpsWins: 1,
		})
		expect(view.tetris[0]).toMatchObject({
			uid: 'u-bob',
			tetrisBestScore: 1200,
			tetrisTotalLines: 6,
		})
		expect(view.recentMatches).toHaveLength(2)
		expect(view.recentMatches[0].summary).toContain('猜拳')
	})

	it('records Iron Slug clears per stage, separates solo/multi, and archives topMetal on season reset', async () => {
		const backend = new MemoryKvBackend()
		const lb = new LeaderboardStore()
		await lb.init(backend)
		const alice = { uid: 'u-alice', name: 'Alice' }
		const bob = { uid: 'u-bob', name: 'Bob' }

		lb.recordMetal([211973], {
			stageId: 'jungle',
			stageName: 'M1 叢林瀑布',
			durationMs: 95_000,
			multiPlayer: false,
			players: [{ player: alice, score: 12_000, kills: 40, pows: 3 }],
			summary: '🪖 鋼鐵突擊（M1 叢林瀑布）：🏆 小隊通關',
		})
		lb.recordMetal([211973], {
			stageId: 'beach',
			stageName: 'M2 搶灘殘骸',
			durationMs: 120_000,
			multiPlayer: true,
			players: [
				{ player: alice, score: 8_000, kills: 20, pows: 1 },
				{ player: bob, score: 15_000, kills: 55, pows: 4 },
			],
			summary: '🪖 鋼鐵突擊（M2 搶灘殘骸）：🏆 小隊通關',
		})
		await new Promise((r) => setTimeout(r, 20))

		const lb2 = new LeaderboardStore()
		await lb2.init(backend)
		const view = lb2.getRoomView('211973')
		expect(view.metal.map((p) => p.uid)).toEqual(['u-bob', 'u-alice'])
		expect(view.metal[0]).toMatchObject({
			metalBestScore: 15_000,
			metalClears: 1,
			metalMultiClears: 1,
			metalSoloClears: 0,
			metalBestMs: 120_000,
			metalBestStage: 'M2 搶灘殘骸',
		})
		expect(view.metal[1]).toMatchObject({
			metalBestScore: 12_000,
			metalClears: 2,
			metalSoloClears: 1,
			metalMultiClears: 1,
			metalBestMs: 95_000,
			metalBestStage: 'M1 叢林瀑布',
		})
		expect(view.metal[1].metalStageBest).toEqual({ jungle: 12_000, beach: 8_000 })
		expect(view.recentMatches.filter((m) => m.game === 'metal')).toHaveLength(2)

		const archive = lb2.resetSeason('211973', 'Alice')
		expect(archive.topMetal?.[0]).toEqual({ name: 'Bob', metalBestScore: 15_000 })
		expect(lb2.getRoomView('211973').metal).toHaveLength(0)
	})

	it('records per-track racing best finish and lap times', async () => {
		const backend = new MemoryKvBackend()
		const lb = new LeaderboardStore()
		await lb.init(backend)
		const alice = { uid: 'u-alice', name: 'Alice' }

		lb.recordRace([211973], {
			trackId: 'macau',
			trackName: '🏁 澳門東望洋',
			results: [{ player: alice, rank: 1, finishMs: 62_400, bestLapMs: 30_100 }],
			summary: 'macau',
		})
		lb.recordRace([211973], {
			trackId: 'tokyo',
			trackName: '🌃 東京灣',
			results: [{ player: alice, rank: 1, finishMs: 58_900, bestLapMs: 28_500 }],
			summary: 'tokyo',
		})
		await lb.flush()

		const lb2 = new LeaderboardStore()
		await lb2.init(backend)
		const view = lb2.getRoomView('211973')
		expect(view.racing[0].raceBestMs).toBe(58_900)
		expect(view.racing[0].raceTrackBest).toEqual({
			macau: { bestMs: 62_400, bestLapMs: 30_100 },
			tokyo: { bestMs: 58_900, bestLapMs: 28_500 },
		})
	})
})
