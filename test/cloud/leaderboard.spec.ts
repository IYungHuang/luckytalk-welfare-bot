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
})
