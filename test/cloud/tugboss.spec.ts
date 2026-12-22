import { describe, expect, it } from 'vitest'
import {
	BOSS_DMG_SCALE,
	BOSS_HP,
	BOSS_SLAM_PERIOD,
	BOSS_TURN_WINDOW_MS,
	BOSS_WIN_FLAG,
	bossTick,
	computeNextBossIntent,
	formatBossShare,
	freshBossRound,
	joinBossRoom,
	leaveBossRoom,
	newBossRoom,
	resetBossToLobby,
	resolveBossTurn,
	startBossMatch,
	submitBossBeat,
} from '../../src/cloud/tugboss.js'
import { BOSS_CLIENT_JS } from '../../src/cli/h5-boss-client.js'

const P1 = { uid: 'u1', name: '勇者甲' }
const P2 = { uid: 'u2', name: '法師乙' }
const P3 = { uid: 'u3', name: '盾衛丙' }

function makePlayers(list: { uid: string; name: string }[], focus = 3) {
	const out: Record<string, { uid: string; name: string; focus: number; maxFocus: number; debuffTurns: number; totalHits: number; totalSlots: number; perfectTurns: number }> = {}
	for (const p of list) {
		out[p.uid] = { uid: p.uid, name: p.name, focus, maxFocus: 6, debuffTurns: 0, totalHits: 0, totalSlots: 0, perfectTurns: 0 }
	}
	return out
}

describe('tugboss (For The King Co-op)', () => {
	it('telegraphs slam on every 4th turn and shield after slam', () => {
		const boss = { hp: BOSS_HP, maxHp: BOSS_HP, nextIntent: 'pull' as const, shieldTurns: 0, raged: false, lastSlamTurn: 0 }
		expect(computeNextBossIntent(boss, 1)).toBe('pull')
		expect(computeNextBossIntent(boss, BOSS_SLAM_PERIOD)).toBe('slam')
		boss.lastSlamTurn = BOSS_SLAM_PERIOD
		expect(computeNextBossIntent(boss, BOSS_SLAM_PERIOD + 1)).toBe('shield')
		boss.hp = BOSS_HP * 0.2
		expect(computeNextBossIntent(boss, 6)).toBe('rage')
	})

	it('guard blocks slam knockback and debuff', () => {
		const boss = { hp: BOSS_HP, maxHp: BOSS_HP, nextIntent: 'slam' as const, shieldTurns: 0, raged: false, lastSlamTurn: 0 }
		const guarded = resolveBossTurn(
			{ ...freshBossRound(), turnIndex: 3 },
			makePlayers([P1, P2], 3),
			boss,
			['u1', 'u2'],
			{ seed: 1, actions: { u1: { card: 'guard', focus: 2 }, u2: { card: 'steady', focus: 0 } } },
		)
		expect(guarded.record.guarded).toBe(true)
		expect(guarded.record.slamHit).toBe(false)
		expect(guarded.players.u1.debuffTurns).toBe(0)

		const unguarded = resolveBossTurn(
			{ ...freshBossRound(), turnIndex: 3 },
			makePlayers([P1, P2], 3),
			boss,
			['u1', 'u2'],
			{ seed: 1, actions: { u1: { card: 'steady', focus: 0 }, u2: { card: 'steady', focus: 0 } } },
		)
		expect(unguarded.record.slamHit).toBe(true)
		expect(unguarded.players.u1.debuffTurns).toBe(1)
	})

	it('smash breaks boss shield and rally grants party focus and multiplier', () => {
		const shieldedBoss = { hp: BOSS_HP, maxHp: BOSS_HP, nextIntent: 'shield' as const, shieldTurns: 2, raged: false, lastSlamTurn: 4 }
		const res = resolveBossTurn(
			{ ...freshBossRound(), turnIndex: 4 },
			makePlayers([P1, P2, P3], 4),
			shieldedBoss,
			['u1', 'u2', 'u3'],
			{
				seed: 7,
				actions: {
					u1: { card: 'smash', focus: 2 },
					u2: { card: 'rally', focus: 3 },
					u3: { card: 'steady', focus: 0 },
				},
			},
		)
		expect(res.record.shieldBroken).toBe(true)
		expect(res.boss.shieldTurns).toBe(0)
		expect(res.record.rallied).toBe(true)
		expect(res.record.damage).toBeCloseTo(res.record.teamForce * BOSS_DMG_SCALE, 5)
		// u3: 4 專注 + 1(回合) + 1(rally) = 6 (cap)
		expect(res.players.u3.focus).toBe(6)
	})

	it('room lifecycle: supports 1-4 players (solo scaled HP), lock-in, timeout, win/loss', () => {
		const room = newBossRoom()
		joinBossRoom(room, P1)
		expect(startBossMatch(room, P1, 1000)).toBe(true)
		expect(room.boss.maxHp).toBe(75)
		expect(submitBossBeat(room, P1.uid, { card: 'smash', focus: 2 }, 1050).resolved).toBe(true)
		expect(room.round.turnIndex).toBe(1)

		resetBossToLobby(room)
		joinBossRoom(room, P2)
		expect(startBossMatch(room, P1, 1000)).toBe(true)
		expect(room.boss.maxHp).toBe(120)
		expect(room.pending?.turn).toBe(1)

		expect(submitBossBeat(room, P1.uid, { card: 'steady', focus: 1 }, 1100).resolved).toBe(false)
		expect(submitBossBeat(room, P2.uid, { card: 'power', focus: 2 }, 1200).resolved).toBe(true)
		expect(room.round.turnIndex).toBe(1)

		// 超時自動結算
		expect(bossTick(room, 1200 + BOSS_TURN_WINDOW_MS)).toBe(true)
		expect(room.round.turnIndex).toBe(2)

		// 擊敗 Boss
		room.boss.hp = 1
		submitBossBeat(room, P1.uid, { card: 'steady', focus: 3 }, 2000)
		const win = submitBossBeat(room, P2.uid, { card: 'steady', focus: 3 }, 2050)
		expect(win.winner).toBe('village')
		expect(room.status).toBe('finished')
		expect(formatBossShare(room)).toContain('討伐成功')

		// 重置並驗證敗北條件（隊友離場後單人仍可繼續；旗達負線即敗）
		resetBossToLobby(room)
		expect(startBossMatch(room, P1, 3000)).toBe(true)
		room.round.flag = BOSS_WIN_FLAG - 1.5
		leaveBossRoom(room, P2.uid)
		expect(room.status).toBe('playing')
		submitBossBeat(room, P1.uid, { card: 'guard', focus: 0 }, 3050)
		expect(room.status).toBe('finished')
		expect(room.winner).toBe('boss')
	})

	it('BOSS_CLIENT_JS bundle is valid JS with 3D debug hooks', () => {
		expect(BOSS_CLIENT_JS).toContain('__BOSS_DEBUG__')
		expect(BOSS_CLIENT_JS).toContain('boss-3d-on')
		expect(BOSS_CLIENT_JS).toContain('PMREMGenerator')
		expect(() => new Function(BOSS_CLIENT_JS)).not.toThrow()
	})
})
