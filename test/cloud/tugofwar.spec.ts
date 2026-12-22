import { describe, expect, it } from 'vitest'
import {
	TUG_CARDS,
	TUG_ENTANGLE_PENALTY,
	TUG_FOCUS_MAX,
	TUG_FOCUS_START,
	TUG_TURN_WINDOW_MS,
	TUG_WIN_LINE,
	formatTugShare,
	freshRound,
	joinTugRoom,
	leaveTugRoom,
	newTugRoom,
	resetTugToLobby,
	resolveTugTurn,
	startTugMatch,
	submitTugBeat,
	tugTick,
} from '../../src/cloud/tugofwar.js'

const P_A = { uid: 'a', name: '紅隊阿明' }
const P_B = { uid: 'b', name: '藍隊小華' }

function makeStartedRoom(now = 1000) {
	const room = newTugRoom()
	joinTugRoom(room, P_A, now)
	joinTugRoom(room, P_B, now)
	expect(startTugMatch(room, P_A, now)).toBe(true)
	return room
}

describe('tugofwar (For The King 1v1)', () => {
	it('is deterministic for the same seed and inputs', () => {
		const r1 = freshRound(1)
		const p1 = {
			A: { uid: 'a', name: 'A', focus: 3, maxFocus: 6, entangledTurns: 0, totalHits: 0, totalSlots: 0, perfectTurns: 0 },
			B: { uid: 'b', name: 'B', focus: 3, maxFocus: 6, entangledTurns: 0, totalHits: 0, totalSlots: 0, perfectTurns: 0 },
		}
		const a = resolveTugTurn(r1, p1, { seed: 42, a: { card: 'power', focus: 2 }, b: { card: 'steady', focus: 1 } })
		const b = resolveTugTurn(r1, p1, { seed: 42, a: { card: 'power', focus: 2 }, b: { card: 'steady', focus: 1 } })
		expect(a.record).toEqual(b.record)
		expect(a.round).toEqual(b.round)
	})

	it('guarantees gold focus slots from the right side', () => {
		const res = resolveTugTurn(
			freshRound(1),
			{
				A: { uid: 'a', name: 'A', focus: 3, maxFocus: 6, entangledTurns: 0, totalHits: 0, totalSlots: 0, perfectTurns: 0 },
				B: { uid: 'b', name: 'B', focus: 3, maxFocus: 6, entangledTurns: 0, totalHits: 0, totalSlots: 0, perfectTurns: 0 },
			},
			{ seed: 7, a: { card: 'steady', focus: 3 }, b: { card: 'steady', focus: 0 } },
		)
		expect(res.record.a.slots).toEqual(['focus', 'focus', 'focus'])
		expect(res.record.a.perfect).toBe(true)
		expect(res.record.a.hits).toBe(3)
		// 3 專注全扣 → 回復 1 + 全中(≥3格)獎勵 1 = 2
		expect(res.players.A.focus).toBe(2)
	})

	it('wall reduces opponent pull and entangle debuffs opponent accuracy', () => {
		const res = resolveTugTurn(
			freshRound(1),
			{
				A: { uid: 'a', name: 'A', focus: 3, maxFocus: 6, entangledTurns: 0, totalHits: 0, totalSlots: 0, perfectTurns: 0 },
				B: { uid: 'b', name: 'B', focus: 3, maxFocus: 6, entangledTurns: 0, totalHits: 0, totalSlots: 0, perfectTurns: 0 },
			},
			{ seed: 9, a: { card: 'wall', focus: 2 }, b: { card: 'power', focus: 4 } },
		)
		const rawB = 4 * TUG_CARDS.power.pullPerHit * 1.25
		expect(res.record.b.force).toBeCloseTo(rawB * 0.35, 5)

		const ent = resolveTugTurn(
			freshRound(1),
			{
				A: { uid: 'a', name: 'A', focus: 3, maxFocus: 6, entangledTurns: 0, totalHits: 0, totalSlots: 0, perfectTurns: 0 },
				B: { uid: 'b', name: 'B', focus: 3, maxFocus: 6, entangledTurns: 0, totalHits: 0, totalSlots: 0, perfectTurns: 0 },
			},
			{ seed: 11, a: { card: 'entangle', focus: 2 }, b: { card: 'steady', focus: 0 } },
		)
		expect(ent.players.B.entangledTurns).toBe(2)

		const next = resolveTugTurn(ent.round, ent.players, { seed: 12, a: { card: 'steady' }, b: { card: 'steady' } })
		expect(next.record.b.accuracy).toBeCloseTo(TUG_CARDS.steady.accuracy - TUG_ENTANGLE_PENALTY, 5)
		expect(next.players.B.entangledTurns).toBe(1)
	})

	it('charge restores extra focus and ultimate costs 2 focus', () => {
		const c = resolveTugTurn(
			freshRound(1),
			{
				A: { uid: 'a', name: 'A', focus: 2, maxFocus: TUG_FOCUS_MAX, entangledTurns: 0, totalHits: 0, totalSlots: 0, perfectTurns: 0 },
				B: { uid: 'b', name: 'B', focus: 3, maxFocus: TUG_FOCUS_MAX, entangledTurns: 0, totalHits: 0, totalSlots: 0, perfectTurns: 0 },
			},
			{ seed: 5, a: { card: 'charge', focus: 2 }, b: { card: 'ultimate', focus: 0 } },
		)
		// A: 2 - 2 + 3(charge全中) + 1(回合回復) = 4
		expect(c.players.A.focus).toBe(4)
		expect(c.record.b.card).toBe('ultimate')
		expect(c.record.b.slots.length).toBe(5)
		// B 沒帶夠專注時 fallback 到 steady
		const fb = resolveTugTurn(
			freshRound(1),
			{
				A: { uid: 'a', name: 'A', focus: 1, maxFocus: TUG_FOCUS_MAX, entangledTurns: 0, totalHits: 0, totalSlots: 0, perfectTurns: 0 },
				B: { uid: 'b', name: 'B', focus: 3, maxFocus: TUG_FOCUS_MAX, entangledTurns: 0, totalHits: 0, totalSlots: 0, perfectTurns: 0 },
			},
			{ seed: 5, a: { card: 'ultimate', focus: 0 }, b: { card: 'steady', focus: 0 } },
		)
		expect(fb.record.a.card).toBe('steady')
	})

	it('room lifecycle: lock-in prevents duplicate submit, resolves on both, ticks on timeout', () => {
		const room = makeStartedRoom(1000)
		expect(room.players.a.focus).toBe(TUG_FOCUS_START)
		expect(room.pending).not.toBeNull()

		const r1 = submitTugBeat(room, 'a', { card: 'power', focus: 1 }, 1100)
		expect(r1.accepted).toBe(true)
		expect(r1.resolved).toBe(false)
		// 重複鎖定應被拒
		const dup = submitTugBeat(room, 'a', { card: 'steady', focus: 0 }, 1150)
		expect(dup.accepted).toBe(false)

		const r2 = submitTugBeat(room, 'b', { card: 'steady', focus: 0 }, 1200)
		expect(r2.accepted).toBe(true)
		expect(r2.resolved).toBe(true)
		expect(room.round.turnIndex).toBe(1)
		expect(room.lastRecord?.turn).toBe(1)
		expect(room.pending?.turn).toBe(2)

		// 超時自動結算
		expect(tugTick(room, 1200 + TUG_TURN_WINDOW_MS - 1)).toBe(false)
		expect(tugTick(room, 1200 + TUG_TURN_WINDOW_MS)).toBe(true)
		expect(room.round.turnIndex).toBe(2)
	})

	it('handles BO3 round win, leave forfeit, reset, and share formatting', () => {
		const room = makeStartedRoom(1000)
		room.round.flag = TUG_WIN_LINE - 0.5
		submitTugBeat(room, 'a', { card: 'power', focus: 3 }, 1010)
		submitTugBeat(room, 'b', { card: 'charge', focus: 0 }, 1020)
		expect(room.scores.A).toBe(1)
		expect(room.round.round).toBe(2)
		expect(room.round.flag).toBe(0)

		expect(formatTugShare(room)).toContain('卡牌拔河戰報')
		leaveTugRoom(room, 'b')
		expect(room.status).toBe('finished')
		expect(room.matchWinner).toBe('A')

		resetTugToLobby(room)
		expect(room.status).toBe('lobby')
		expect(room.scores).toEqual({ A: 0, B: 0 })
	})
})
