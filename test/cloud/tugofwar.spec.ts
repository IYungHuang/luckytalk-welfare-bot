import { describe, expect, it } from 'vitest'
import {
	freshRound,
	formatTugShare,
	joinTugRoom,
	leaveTugRoom,
	newTugRoom,
	resolveTugBeat,
	startTugMatch,
	submitTugBeat,
	tugTick,
	TUG_BASE_PULL,
	TUG_CARDS,
	TUG_ENERGY_MAX,
	TUG_QUALITY_FORCE,
	TUG_ROUND_BPM,
	TUG_SLOW_BEATS,
	TUG_SLOW_MULT,
	TUG_STUMBLE_LINE,
	TUG_ULTIMATE_BEATS,
	TUG_ULTIMATE_MULT,
	TUG_WALL_BEATS,
	TUG_WIN_LINE,
	type TugBeatInput,
	type TugPlayerState,
	type TugRoundState,
	type TugSide,
} from '../../src/cloud/tugofwar.js'

function basePlayers(): Record<TugSide, TugPlayerState> {
	return {
		A: {
			uid: 'ua',
			name: '阿拉',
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
		},
		B: {
			uid: 'ub',
			name: '布拉',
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
		},
	}
}

function baseRound(round = 1): TugRoundState {
	return freshRound(round)
}

describe('tugofwar 純函式核心（resolveTugBeat）', () => {
	it('energy 經濟：Perfect +2、Good +1、Miss -1（下限 0）、Skip 不掉能量', () => {
		let round = baseRound()
		let players = basePlayers()
		const run = (a: string, b: string, cardA?: string) => {
			const input: TugBeatInput = { a: a as never, b: b as never }
			if (cardA) input.cardA = cardA as never
			const res = resolveTugBeat(round, players, input)
			round = res.round
			players = res.players
			return res
		}
		run('perfect', 'skip')
		expect(players.A.energy).toBe(2)
		run('good', 'skip')
		expect(players.A.energy).toBe(3)
		run('miss', 'skip')
		expect(players.A.energy).toBe(2)
		run('skip', 'skip')
		expect(players.A.energy).toBe(2)
		players.A.energy = 0
		run('miss', 'skip')
		expect(players.A.energy).toBe(0)
	})

	it('energy 上限 10：連 Perfect 不超標', () => {
		let round = baseRound()
		let players = basePlayers()
		for (let i = 0; i < 10; i++) {
			const res = resolveTugBeat(round, players, { a: 'perfect', b: 'skip' })
			round = res.round
			players = res.players
		}
		expect(players.A.energy).toBe(TUG_ENERGY_MAX)
	})

	it('拉力與節奏流：Good 0.6×、連 Perfect 每段 +5%（本拍前連擊計算）', () => {
		const res1 = resolveTugBeat(baseRound(), basePlayers(), { a: 'perfect', b: 'skip' })
		expect(res1.record.flagAfter).toBeCloseTo(TUG_BASE_PULL)
		expect(res1.record.net).toBeCloseTo(TUG_BASE_PULL)

		const res2 = resolveTugBeat(res1.round, res1.players, { a: 'perfect', b: 'skip' })
		expect(res2.record.net).toBeCloseTo(TUG_BASE_PULL * 1.05)

		const resG = resolveTugBeat(baseRound(), basePlayers(), { a: 'good', b: 'skip' })
		expect(resG.record.net).toBeCloseTo(TUG_BASE_PULL * TUG_QUALITY_FORCE.good)
		expect(resG.players.A.streak).toBe(0)
	})

	it('跳過（skip）中斷連 Perfect 節奏流', () => {
		const r1 = resolveTugBeat(baseRound(), basePlayers(), { a: 'perfect', b: 'skip' })
		const r2 = resolveTugBeat(r1.round, r1.players, { a: 'perfect', b: 'skip' })
		const r3 = resolveTugBeat(r2.round, r2.players, { a: 'skip', b: 'skip' })
		const r4 = resolveTugBeat(r3.round, r3.players, { a: 'perfect', b: 'skip' })
		expect(r4.players.A.streak).toBe(1)
		expect(r4.record.net).toBeCloseTo(TUG_BASE_PULL)
	})

	it('猛拉：本拍拉力 ×1.6；能量不足則不出牌、不耗能', () => {
		const p = basePlayers()
		p.A.energy = TUG_CARDS.pull.cost
		const res = resolveTugBeat(baseRound(), p, { a: 'perfect', b: 'skip', cardA: 'pull' })
		expect(res.players.A.energy).toBe(2) // -2 牌費 +2 Perfect
		expect(res.record.net).toBeCloseTo(TUG_BASE_PULL * 1.6)
		expect(res.record.cardA).toBe('pull')

		const p2 = basePlayers()
		p2.A.energy = 1
		const res2 = resolveTugBeat(baseRound(), p2, { a: 'perfect', b: 'skip', cardA: 'pull' })
		expect(res2.players.A.energy).toBe(3) // 未耗牌費
		expect(res2.record.cardA).toBeNull()
	})

	it('鐵壁：出牌起 3 拍內對方拉力為 0（含出牌拍）', () => {
		const p = basePlayers()
		p.A.energy = TUG_CARDS.wall.cost
		let round = baseRound()
		let players = p
		// 出牌拍：B 本拍拉力被吸收
		const r0 = resolveTugBeat(round, players, { a: 'skip', b: 'perfect', cardA: 'wall' })
		expect(r0.record.cardA).toBe('wall')
		expect(r0.record.net).toBe(0)
		round = r0.round
		players = r0.players
		for (let i = 0; i < TUG_WALL_BEATS - 1; i++) {
			const res = resolveTugBeat(round, players, { a: 'skip', b: 'perfect' })
			expect(res.record.net).toBe(0)
			round = res.round
			players = res.players
		}
		const resAfter = resolveTugBeat(round, players, { a: 'skip', b: 'perfect' })
		expect(resAfter.record.net).toBeLessThan(0)
	})

	it('絆繩：出牌起 2 拍內對方拉力 ×0.6（含出牌拍）', () => {
		const p = basePlayers()
		p.A.energy = TUG_CARDS.entangle.cost
		let round = baseRound()
		let players = p
		const r0 = resolveTugBeat(round, players, { a: 'skip', b: 'perfect', cardA: 'entangle' })
		expect(r0.record.cardA).toBe('entangle')
		expect(r0.record.net).toBeCloseTo(-TUG_BASE_PULL * TUG_SLOW_MULT)
		round = r0.round
		players = r0.players
		for (let i = 0; i < TUG_SLOW_BEATS - 1; i++) {
			const res = resolveTugBeat(round, players, { a: 'skip', b: 'perfect' })
			expect(res.record.net).toBeCloseTo(-TUG_BASE_PULL * (1 + (i + 1) * 0.05) * TUG_SLOW_MULT)
			round = res.round
			players = res.players
		}
		const after = resolveTugBeat(round, players, { a: 'skip', b: 'perfect' })
		expect(after.record.net).toBeLessThan(0)
	})

	it('蓄力：只對「下一個 Perfect」×2；Good 不吃蓄力', () => {
		const p = basePlayers()
		p.A.energy = TUG_CARDS.charge.cost
		const r0 = resolveTugBeat(baseRound(), p, { a: 'skip', b: 'skip', cardA: 'charge' })
		expect(r0.players.A.charged).toBe(true)

		const p2 = basePlayers()
		p2.A.energy = TUG_CARDS.charge.cost
		const r1 = resolveTugBeat(baseRound(), p2, { a: 'skip', b: 'skip', cardA: 'charge' })
		const rGood = resolveTugBeat(r1.round, r1.players, { a: 'good', b: 'skip' })
		expect(rGood.players.A.charged).toBe(true)
		expect(rGood.record.net).toBeCloseTo(TUG_BASE_PULL * TUG_QUALITY_FORCE.good)

		const rP = resolveTugBeat(r0.round, r0.players, { a: 'perfect', b: 'skip' })
		expect(rP.players.A.charged).toBe(false)
		expect(rP.record.net).toBeCloseTo(TUG_BASE_PULL * 2)
	})

	it('節奏破：對方出牌拍自動 Miss（掉能量、斷連擊）', () => {
		const p = basePlayers()
		p.A.energy = TUG_CARDS.tempo.cost
		p.B.energy = 5
		const r0 = resolveTugBeat(baseRound(), p, { a: 'skip', b: 'perfect', cardA: 'tempo' })
		expect(r0.record.cardA).toBe('tempo')
		expect(r0.record.b).toBe('miss')
		expect(r0.players.B.energy).toBe(4)
		expect(r0.players.B.streak).toBe(0)
		// 效果只作用出牌拍
		const r1 = resolveTugBeat(r0.round, r0.players, { a: 'skip', b: 'perfect' })
		expect(r1.record.b).toBe('perfect')
	})

	it('反轉：僅落後方可用；出牌後本拍淨拉力變號', () => {
		const p = basePlayers()
		p.A.energy = TUG_CARDS.reversal.cost
		const behind: TugRoundState = { ...baseRound(), flag: -2 }
		const res = resolveTugBeat(behind, p, { a: 'perfect', b: 'skip', cardA: 'reversal' })
		expect(res.record.cardA).toBe('reversal')
		// A 拉力 0.5、B 0 → 原 net +0.5，反轉後 -0.5
		expect(res.record.net).toBeCloseTo(-TUG_BASE_PULL)
		expect(res.round.flag).toBeCloseTo(-2.5)

		// 領先時反轉被拒（不耗能、不生效）
		const p2 = basePlayers()
		p2.A.energy = TUG_CARDS.reversal.cost
		const lead: TugRoundState = { ...baseRound(), flag: 2 }
		const res2 = resolveTugBeat(lead, p2, { a: 'perfect', b: 'skip', cardA: 'reversal' })
		expect(res2.record.cardA).toBeNull()
		expect(res2.players.A.energy).toBe(TUG_CARDS.reversal.cost + 2) // 未耗牌費 + Perfect 收入
		expect(res2.record.net).toBeCloseTo(TUG_BASE_PULL)
	})

	it('大招：需 3 連 Perfect；出牌起 3 拍每拍保底 1.8× 拉力（Miss 拍也算）', () => {
		let round = baseRound()
		let players = basePlayers()
		for (let i = 0; i < 3; i++) {
			const res = resolveTugBeat(round, players, { a: 'perfect', b: 'skip' })
			round = res.round
			players = res.players
		}
		expect(players.A.streak).toBe(3)
		expect(players.A.energy).toBe(6)

		// 不足連擊時被拒
		const pFresh = basePlayers()
		pFresh.A.energy = 6
		const denied = resolveTugBeat(baseRound(), pFresh, {
			a: 'perfect',
			b: 'skip',
			cardA: 'ultimate',
		})
		expect(denied.record.cardA).toBeNull()
		expect(denied.players.A.energy).toBe(8)

		// 出牌拍即第 1 拍（即使本拍 Skip 也保底 1.8×）
		const r0 = resolveTugBeat(round, players, { a: 'skip', b: 'skip', cardA: 'ultimate' })
		expect(r0.record.cardA).toBe('ultimate')
		expect(r0.players.A.energy).toBe(0)
		expect(r0.players.A.ultimateBeats).toBe(TUG_ULTIMATE_BEATS - 1)
		expect(r0.record.net).toBeCloseTo(TUG_BASE_PULL * TUG_ULTIMATE_MULT)

		let total = r0.record.net
		let r = r0
		let pl = r0.players
		for (let i = 0; i < TUG_ULTIMATE_BEATS - 1; i++) {
			const res = resolveTugBeat(r.round, pl, { a: 'miss', b: 'skip' })
			expect(res.record.net).toBeCloseTo(TUG_BASE_PULL * TUG_ULTIMATE_MULT)
			total += res.record.net
			r = res
			pl = res.players
		}
		expect(total).toBeCloseTo(TUG_BASE_PULL * TUG_ULTIMATE_MULT * 3)
		expect(pl.A.ultimateBeats).toBe(0)
	})

	it('極限位置：|flag| >= 6 時落後方下一拍強制 Miss（踉蹌）', () => {
		const near: TugRoundState = { ...baseRound(), flag: TUG_STUMBLE_LINE }
		const p = basePlayers()
		const res = resolveTugBeat(near, p, { a: 'perfect', b: 'perfect' })
		expect(res.players.B.stunBeats).toBe(1)
		const next = resolveTugBeat(res.round, res.players, { a: 'perfect', b: 'perfect' })
		expect(next.record.b).toBe('miss')
		expect(next.players.B.stumbles).toBe(1)
	})

	it('勝線：|flag| >= 8 分出小節（B 側負位移 = B 勝）', () => {
		let round = baseRound()
		let players = basePlayers()
		let winner: TugSide | null = null
		let guard = 0
		while (!winner && guard < 200) {
			const res = resolveTugBeat(round, players, { a: 'perfect', b: 'skip' })
			round = res.round
			players = res.players
			winner = res.roundWinner
			guard += 1
		}
		expect(winner).toBe('A')
		expect(round.flag).toBeGreaterThanOrEqual(TUG_WIN_LINE)

		round = baseRound()
		players = basePlayers()
		winner = null
		guard = 0
		while (!winner && guard < 200) {
			const res = resolveTugBeat(round, players, { a: 'skip', b: 'perfect' })
			round = res.round
			players = res.players
			winner = res.roundWinner
			guard += 1
		}
		expect(winner).toBe('B')
		expect(round.flag).toBeLessThanOrEqual(-TUG_WIN_LINE)
	})

	it('確定性：同輸入序列 → 同終態；不同序列 → 結果不同', () => {
		const seq = [
			{ a: 'perfect', b: 'skip' },
			{ a: 'skip', b: 'good' },
			{ a: 'perfect', b: 'perfect' },
			{ a: 'miss', b: 'skip' },
			{ a: 'good', b: 'good' },
		] as TugBeatInput[]
		const replay = (inputs: TugBeatInput[]) => {
			let round = baseRound()
			let players = basePlayers()
			for (const input of inputs) {
				const res = resolveTugBeat(round, players, input)
				round = res.round
				players = res.players
			}
			return { round, players }
		}
		expect(replay(seq)).toEqual(replay(seq))
		const swapped = seq.map((s) => ({ ...s, a: s.b, b: s.a }))
		expect(replay(swapped).round.flag).toBeCloseTo(-replay(seq).round.flag)
	})

	it('BPM 遞增：72→84→96，beatWindow 隨之縮短', () => {
		expect(TUG_ROUND_BPM).toEqual([72, 84, 96])
		const r1 = freshRound(1)
		const r2 = freshRound(2)
		const r3 = freshRound(3)
		const r4 = freshRound(4)
		expect(r1.bpm).toBe(72)
		expect(r2.bpm).toBe(84)
		expect(r3.bpm).toBe(96)
		expect(r4.bpm).toBe(96)
		expect(r1.beatWindowMs).toBeGreaterThan(r3.beatWindowMs)
	})
})

describe('tugofwar 房間生命週期', () => {
	it('入座：上限 2 人、先到 A 後到 B、第三人拒絕、重進場只更新名字', () => {
		const room = newTugRoom()
		expect(joinTugRoom(room, { uid: 'ua', name: '阿拉' }, 1000)).toBe(true)
		expect(joinTugRoom(room, { uid: 'ub', name: '布拉' }, 1001)).toBe(true)
		expect(joinTugRoom(room, { uid: 'uc', name: '小三' }, 1002)).toBe(false)
		expect(room.sides.A).toBe('ua')
		expect(room.sides.B).toBe('ub')
		expect(room.hostUid).toBe('ua')
		expect(joinTugRoom(room, { uid: 'ua', name: '阿拉二世' }, 1003)).toBe(true)
		expect(room.players.ua.name).toBe('阿拉二世')
	})

	it('開局：需兩人；開局後狀態 playing、能量清零', () => {
		const room = newTugRoom()
		joinTugRoom(room, { uid: 'ua', name: '阿拉' })
		expect(startTugMatch(room, { uid: 'ua', name: '阿拉' })).toBe(false)
		joinTugRoom(room, { uid: 'ub', name: '布拉' })
		expect(startTugMatch(room, { uid: 'ua', name: '阿拉' })).toBe(true)
		expect(room.status).toBe('playing')
		expect(room.round.round).toBe(1)
		expect(room.round.bpm).toBe(72)
		expect(room.players.ua.energy).toBe(0)
		expect(startTugMatch(room, { uid: 'ua', name: '阿拉' })).toBe(false)
	})

	it('雙人提交解析拍；单方缺勤由 tugTick 過期視作 skip', () => {
		const room = newTugRoom()
		joinTugRoom(room, { uid: 'ua', name: '阿拉' })
		joinTugRoom(room, { uid: 'ub', name: '布拉' })
		startTugMatch(room, { uid: 'ua', name: '阿拉' })

		const r1 = submitTugBeat(room, 'ua', { quality: 'perfect' }, 2000)
		expect(r1.resolved).toBe(false)
		expect(room.pending).not.toBeNull()

		const r2 = submitTugBeat(room, 'ub', { quality: 'skip' }, 2100)
		expect(r2.resolved).toBe(true)
		expect(room.lastRecord?.flagAfter).toBeCloseTo(TUG_BASE_PULL)
		expect(room.pending).toBeNull()

		// 下一拍只有 A 提交，B 過期視作 skip
		submitTugBeat(room, 'ua', { quality: 'good' }, 3000)
		expect(room.pending).not.toBeNull()
		expect(tugTick(room, 3000 + room.round.beatWindowMs - 1)).toBe(false)
		expect(tugTick(room, 3000 + room.round.beatWindowMs)).toBe(true)
		expect(room.lastRecord?.a).toBe('good')
		expect(room.lastRecord?.b).toBe('skip')
	})

	it('小節結束 → 下一小節 BPM 遞增、效果與連擊重開、能量保留；BO3 兩勝收官', () => {
		const room = newTugRoom()
		joinTugRoom(room, { uid: 'ua', name: '阿拉' })
		joinTugRoom(room, { uid: 'ub', name: '布拉' })
		startTugMatch(room, { uid: 'ua', name: '阿拉' })

		// 阿拉連 Perfect 贏下第 1 小節
		let guard = 0
		while (room.status === 'playing' && room.scores.A < 1 && guard < 300) {
			submitTugBeat(room, 'ua', { quality: 'perfect' }, 5000 + guard)
			submitTugBeat(room, 'ub', { quality: 'skip' }, 5001 + guard)
			guard += 1
		}
		expect(room.scores.A).toBe(1)
		expect(room.status).toBe('playing')
		expect(room.round.round).toBe(2)
		expect(room.round.bpm).toBe(84)
		expect(room.round.flag).toBe(0)
		expect(room.players.ua.streak).toBe(0)
		const carriedEnergy = room.players.ua.energy
		expect(carriedEnergy).toBeGreaterThan(0)

		// 第二小節布拉全 Perfect 贏下
		guard = 0
		while (room.status === 'playing' && room.scores.B < 1 && guard < 300) {
			submitTugBeat(room, 'ua', { quality: 'skip' }, 6000 + guard)
			submitTugBeat(room, 'ub', { quality: 'perfect' }, 6001 + guard)
			guard += 1
		}
		expect(room.scores.B).toBe(1)
		expect(room.round.round).toBe(3)
		expect(room.round.bpm).toBe(96)

		// 第三小節布拉再贏 → 收官
		guard = 0
		while (room.status === 'playing' && guard < 300) {
			submitTugBeat(room, 'ua', { quality: 'skip' }, 7000 + guard)
			submitTugBeat(room, 'ub', { quality: 'perfect' }, 7001 + guard)
			guard += 1
		}
		expect(room.status).toBe('finished')
		expect(room.matchWinner).toBe('B')
		expect(room.roundHistory.length).toBe(3)

		// 結束後不再受理輸入
		const late = submitTugBeat(room, 'ua', { quality: 'perfect' }, 9000)
		expect(late.resolved).toBe(false)

		const share = formatTugShare(room)
		expect(share).toContain('布拉')
		expect(share).toContain('奪冠')
	})

	it('對手離場 = 棄權：剩餘玩家帶走整場', () => {
		const room = newTugRoom()
		joinTugRoom(room, { uid: 'ua', name: '阿拉' })
		joinTugRoom(room, { uid: 'ub', name: '布拉' })
		startTugMatch(room, { uid: 'ua', name: '阿拉' })
		leaveTugRoom(room, 'ub')
		expect(room.status).toBe('finished')
		expect(room.matchWinner).toBe('A')
	})

	it('兩人全退 → 回 lobby 並重置', () => {
		const room = newTugRoom()
		joinTugRoom(room, { uid: 'ua', name: '阿拉' })
		joinTugRoom(room, { uid: 'ub', name: '布拉' })
		startTugMatch(room, { uid: 'ua', name: '阿拉' })
		leaveTugRoom(room, 'ua')
		leaveTugRoom(room, 'ub')
		expect(room.status).toBe('lobby')
		expect(room.matchWinner).toBeNull()
	})

	it('重賽：resetTugToLobby 後可再 startTugMatch', () => {
		const room = newTugRoom()
		joinTugRoom(room, { uid: 'ua', name: '阿拉' })
		joinTugRoom(room, { uid: 'ub', name: '布拉' })
		startTugMatch(room, { uid: 'ua', name: '阿拉' })
		const share = formatTugShare(room)
		expect(share).toContain('阿拉')
		expect(share).toContain('布拉')
		// 打到結束
		let guard = 0
		while (room.status === 'playing' && guard < 300) {
			submitTugBeat(room, 'ua', { quality: 'perfect' }, 1000 + guard)
			submitTugBeat(room, 'ub', { quality: 'skip' }, 1001 + guard)
			guard += 1
		}
		expect(room.status).toBe('finished')
		expect(room.pending).toBeNull()
		joinTugRoom(room, { uid: 'ua', name: '阿拉' }, 5000)
		expect(startTugMatch(room, { uid: 'ua', name: '阿拉' }, 5001)).toBe(true)
	})
})
