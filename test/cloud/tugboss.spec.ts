import { describe, expect, it } from 'vitest'
import {
	BOSS_GUARD_DURATION_MS,
	BOSS_HP,
	BOSS_INTENT_DURATIONS,
	BOSS_PARTY_MAX_HP,
	BOSS_SLAM_PERIOD,
	BOSS_STAGGER_MS,
	bossTick,
	computeNextBossIntent,
	formatBossShare,
	joinBossRoom,
	leaveBossRoom,
	newBossRoom,
	resetBossToLobby,
	startBossMatch,
	submitBossBeat,
} from '../../src/cloud/tugboss.js'
import { BOSS_CLIENT_JS } from '../../src/cli/h5-boss-client.js'

const P1 = { uid: 'u1', name: '勇者甲' }
const P2 = { uid: 'u2', name: '法師乙' }

describe('tugboss (Semi-Real-Time Tactical Action)', () => {
	it('rotates boss intents: strike -> slam -> shield -> rage', () => {
		const boss = {
			hp: BOSS_HP,
			maxHp: BOSS_HP,
			nextIntent: 'strike' as const,
			shieldActive: false,
			raged: false,
			attackCount: 0,
			lastSlamAttack: 0,
			attackStartedAt: 0,
			attackDurationMs: BOSS_INTENT_DURATIONS.strike,
		}
		expect(computeNextBossIntent(boss, 1)).toBe('strike')
		expect(computeNextBossIntent(boss, BOSS_SLAM_PERIOD)).toBe('slam')
		boss.lastSlamAttack = BOSS_SLAM_PERIOD
		expect(computeNextBossIntent(boss, BOSS_SLAM_PERIOD + 1)).toBe('shield')
		boss.hp = BOSS_HP * 0.2
		expect(computeNextBossIntent(boss, 5)).toBe('rage')
	})

	it('casts immediately with personal cooldown and allows solo scaling', () => {
		const room = newBossRoom()
		joinBossRoom(room, P1)
		expect(startBossMatch(room, P1, 1000)).toBe(true)
		expect(room.boss.maxHp).toBe(75)
		expect(room.partyHp).toBe(BOSS_PARTY_MAX_HP)

		const first = submitBossBeat(room, P1.uid, { card: 'steady', focus: 1 }, 1050)
		expect(first.accepted).toBe(true)
		expect(first.resolved).toBe(true)
		expect(room.boss.hp).toBeLessThan(75)

		// 冷卻中拒絕重複施放
		const blocked = submitBossBeat(room, P1.uid, { card: 'steady', focus: 0 }, 1500)
		expect(blocked.accepted).toBe(false)

		// 冷卻完畢可再出招
		const second = submitBossBeat(room, P1.uid, { card: 'power', focus: 0 }, 3100)
		expect(second.accepted).toBe(true)
	})

	it('guard blocks incoming boss attack and parry consumes the shield', () => {
		const room = newBossRoom()
		joinBossRoom(room, P1)
		joinBossRoom(room, P2)
		startBossMatch(room, P1, 1000)

		const g = submitBossBeat(room, P1.uid, { card: 'guard', focus: 2 }, 1100)
		expect(g.accepted).toBe(true)
		expect(room.lastAction?.guarded).toBe(true)
		expect(room.partyGuardUntil).toBeGreaterThanOrEqual(1100 + BOSS_GUARD_DURATION_MS)

		// 推進到 Boss 攻擊時刻 → 完美格擋
		expect(bossTick(room, 1000 + BOSS_INTENT_DURATIONS.strike)).toBe(true)
		expect(room.lastBossEvent?.blocked).toBe(true)
		expect(room.lastBossEvent?.damage).toBe(0)
		expect(room.partyHp).toBe(BOSS_PARTY_MAX_HP)
		expect(room.partyGuardUntil).toBe(0)
	})

	it('smash breaks shield & staggers boss charge; rally heals, buffs, and grants focus', () => {
		const room = newBossRoom()
		joinBossRoom(room, P1)
		joinBossRoom(room, P2)
		startBossMatch(room, P1, 1000)
		room.boss.shieldActive = true
		room.boss.attackStartedAt = 1000

		const sm = submitBossBeat(room, P1.uid, { card: 'smash', focus: 2 }, 2500)
		expect(sm.accepted).toBe(true)
		expect(room.lastAction?.shieldBroken).toBe(true)
		expect(room.lastAction?.staggered).toBe(true)
		expect(room.boss.shieldActive).toBe(false)
		expect(room.boss.attackStartedAt).toBe(1000 + BOSS_STAGGER_MS)

		room.partyHp = 50
		room.players[P2.uid].focus = 4
		const ral = submitBossBeat(room, P2.uid, { card: 'rally', focus: 3 }, 2600)
		expect(ral.accepted).toBe(true)
		expect(room.lastAction?.rallied).toBe(true)
		expect(room.partyHp).toBe(62)
		expect(room.partyBuffUntil).toBeGreaterThan(2600)
	})

	it('handles win (boss HP 0), loss (party HP 0), and solo leave continuation', () => {
		const room = newBossRoom()
		joinBossRoom(room, P1)
		joinBossRoom(room, P2)
		startBossMatch(room, P1, 1000)

		room.boss.hp = 1
		const win = submitBossBeat(room, P1.uid, { card: 'steady', focus: 3 }, 1100)
		expect(win.winner).toBe('village')
		expect(room.status).toBe('finished')
		expect(formatBossShare(room)).toContain('討伐成功')

		resetBossToLobby(room)
		startBossMatch(room, P1, 3000)
		leaveBossRoom(room, P2.uid)
		expect(room.status).toBe('playing')
		room.partyHp = 5
		expect(bossTick(room, 3000 + BOSS_INTENT_DURATIONS.strike)).toBe(true)
		expect(room.status).toBe('finished')
		expect(room.winner).toBe('boss')
		expect(formatBossShare(room)).toContain('討伐失敗')
	})

	it('BOSS_CLIENT_JS bundle is valid JS with 3D debug hooks', () => {
		expect(BOSS_CLIENT_JS).toContain('__BOSS_DEBUG__')
		expect(BOSS_CLIENT_JS).toContain('boss-3d-on')
		expect(BOSS_CLIENT_JS).toContain('cardScene')
		expect(() => new Function(BOSS_CLIENT_JS)).not.toThrow()
	})
})
