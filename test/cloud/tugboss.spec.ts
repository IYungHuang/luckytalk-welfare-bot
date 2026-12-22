import { describe, expect, it } from 'vitest'
import {
	BOSS_BASE_BAS,
	BOSS_BASE_PULL,
	BOSS_DMG_SCALE,
	BOSS_HP,
	BOSS_INTRO_BEATS,
	BOSS_RAGE_BAS,
	BOSS_RAGE_THRESHOLD,
	BOSS_SLAM_KNOCK,
	BOSS_SLAM_PERIOD,
	BOSS_SURGE_FLAG,
	BOSS_WIN_FLAG,
	bossTick,
	formatBossShare,
	joinBossRoom,
	leaveBossRoom,
	newBossRoom,
	resetBossToLobby,
	resolveBossBeat,
	startBossMatch,
	submitBossBeat,
	type BossBeatInput,
	type BossCardId,
	type BossPlayerState,
	type BossQuality,
	type BossRoundState,
	type BossState,
} from '../../src/cloud/tugboss.js'

function mkPlayer(over: Partial<BossPlayerState> = {}): BossPlayerState {
	return {
		uid: over.uid ?? 'p1',
		name: over.name ?? '村人',
		energy: over.energy ?? 0,
		streak: over.streak ?? 0,
		stunBeats: over.stunBeats ?? 0,
		perfects: over.perfects ?? 0,
		goods: over.goods ?? 0,
		misses: over.misses ?? 0,
		stumbles: over.stumbles ?? 0,
	}
}

function mkRound(fightBeat = 1, flag = 0): BossRoundState {
	return { fightBeat, bpm: 72, beatWindowMs: 833, flag }
}

function mkBoss(over: Partial<BossState> = {}): BossState {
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
		...over,
	}
}

function mkInput(
	quality: Record<string, BossQuality> = {},
	card: Record<string, BossCardId> = {},
): BossBeatInput {
	return { quality, card }
}

describe('tugboss 純函式核心（resolveBossBeat）', () => {
	it('單人 Perfect：拉力 0.5、傷害 2.0、Boss 血量扣減（戰鬥拍）', () => {
		const players = { p1: mkPlayer() }
		const boss = mkBoss({ phase: 'fighting' })
		const res = resolveBossBeat(mkRound(1, 0), players, boss, mkInput({ p1: 'perfect' }))
		expect(res.record.damage).toBeCloseTo(BOSS_BASE_PULL * BOSS_DMG_SCALE, 6)
		expect(res.boss.hp).toBeCloseTo(BOSS_HP - 2, 6)
		// 旗：拉力 0.5 − Boss 反拉 0.5 = 0
		expect(res.record.flagAfter).toBeCloseTo(0, 6)
	})

	it('開場拍（intro）：Boss 無敵，不掉血量，但旗仍向村方移', () => {
		const players = { p1: mkPlayer() }
		const boss = mkBoss({ phase: 'intro' })
		expect(BOSS_INTRO_BEATS).toBe(1)
		const res = resolveBossBeat(mkRound(0, 0), players, boss, mkInput({ p1: 'perfect' }))
		expect(res.boss.hp).toBe(BOSS_HP)
		expect(res.record.damage).toBe(0)
		expect(res.record.flagAfter).toBeCloseTo(BOSS_BASE_PULL, 6)
	})

	it('眩暈：Perfect 被強制 Miss、掉能量、stumbles +1、無拉力', () => {
		const players = { p1: mkPlayer({ energy: 5, stunBeats: 1 }) }
		const res = resolveBossBeat(
			mkRound(1, 0),
			players,
			mkBoss({ phase: 'fighting' }),
			mkInput({ p1: 'perfect' }),
		)
		expect(res.players.p1.stunBeats).toBe(0)
		expect(res.players.p1.stumbles).toBe(1)
		expect(res.players.p1.energy).toBe(4)
		expect(res.players.p1.misses).toBe(1)
		expect(res.record.damage).toBe(0)
		// 旗被 Boss 反拉 0.5
		expect(res.record.flagAfter).toBeCloseTo(-BOSS_BASE_BAS, 6)
	})

	it('能量經濟：Perfect +2／Good +1／Miss −1（下限 0）／Skip 不掉', () => {
		const one = (start: number) => ({ p1: mkPlayer({ energy: start }) })
		const perfect = resolveBossBeat(
			mkRound(1, 0),
			one(0),
			mkBoss({ phase: 'fighting' }),
			mkInput({ p1: 'perfect' }),
		)
		expect(perfect.players.p1.energy).toBe(2)
		const good = resolveBossBeat(
			mkRound(1, 0),
			one(0),
			mkBoss({ phase: 'fighting' }),
			mkInput({ p1: 'good' }),
		)
		expect(good.players.p1.energy).toBe(1)
		const miss = resolveBossBeat(
			mkRound(1, 0),
			one(1),
			mkBoss({ phase: 'fighting' }),
			mkInput({ p1: 'miss' }),
		)
		expect(miss.players.p1.energy).toBe(0)
		const skip = resolveBossBeat(
			mkRound(1, 0),
			one(3),
			mkBoss({ phase: 'fighting' }),
			mkInput({ p1: 'skip' }),
		)
		expect(skip.players.p1.energy).toBe(3)
	})

	it('連Perfect節奏流：streak 上限 10 段、輸出 +50%', () => {
		const low = resolveBossBeat(
			mkRound(1, 0),
			{ p1: mkPlayer({ streak: 1 }) },
			mkBoss({ phase: 'fighting' }),
			mkInput({ p1: 'perfect' }),
		)
		expect(low.record.teamForce).toBeCloseTo(BOSS_BASE_PULL * 1.05, 6)
		const cap = resolveBossBeat(
			mkRound(1, 0),
			{ p1: mkPlayer({ streak: 20 }) },
			mkBoss({ phase: 'fighting' }),
			mkInput({ p1: 'perfect' }),
		)
		expect(cap.record.teamForce).toBeCloseTo(BOSS_BASE_PULL * 1.5, 6)
	})

	it('震地 Slam：擊退 4、全員眩暈、Boss 反拉 0.8、震地後施放護盾', () => {
		const players = { p1: mkPlayer(), p2: mkPlayer({ uid: 'p2', name: '村人乙' }) }
		const boss = mkBoss({ phase: 'fighting', slamAt: BOSS_SLAM_PERIOD })
		const res = resolveBossBeat(
			mkRound(BOSS_SLAM_PERIOD, 0),
			players,
			boss,
			mkInput({ p1: 'perfect', p2: 'perfect' }),
		)
		expect(res.record.ability).toBe('slam')
		expect(res.record.bossPull).toBeCloseTo(0.8, 6)
		expect(res.record.flagAfter).toBeCloseTo(1 - 0.8 - BOSS_SLAM_KNOCK, 6)
		expect(res.players.p1.stunBeats).toBe(1)
		expect(res.players.p2.stunBeats).toBe(1)
		expect(res.boss.shieldBeats).toBe(2)
		expect(res.boss.slamAt).toBe(BOSS_SLAM_PERIOD * 2)
	})

	it('護村 Guard：抵銷震地擊退與眩暈', () => {
		const players = { p1: mkPlayer({ energy: 3 }), p2: mkPlayer({ uid: 'p2', name: '村人乙' }) }
		const boss = mkBoss({ phase: 'fighting', slamAt: BOSS_SLAM_PERIOD })
		const res = resolveBossBeat(
			mkRound(BOSS_SLAM_PERIOD, 0),
			players,
			boss,
			mkInput({ p1: 'perfect', p2: 'perfect' }, { p1: 'guard' }),
		)
		expect(res.players.p1.energy).toBe(2) // 3 − 3(guard) + 2(perfect)
		expect(res.players.p1.stunBeats).toBe(0)
		expect(res.players.p2.stunBeats).toBe(0)
		expect(res.record.flagAfter).toBeCloseTo(1 - 0.8, 6)
	})

	it('護盾 Shield：2 拍內傷害 ×0.3', () => {
		const players = { p1: mkPlayer(), p2: mkPlayer({ uid: 'p2', name: '村人乙' }) }
		const boss = mkBoss({ phase: 'fighting', shieldBeats: 2 })
		const res = resolveBossBeat(
			mkRound(7, 0),
			players,
			boss,
			mkInput({ p1: 'perfect', p2: 'perfect' }),
		)
		expect(res.record.damage).toBeCloseTo(1 * BOSS_DMG_SCALE * 0.3, 6)
		expect(res.boss.shieldBeats).toBe(1)
		expect(res.record.ability).toBe('shield')
	})

	it('狂暴 Rage：血量首次跌破 25% 觸發（受擊 ×0.5、反拉更強）', () => {
		const players = { p1: mkPlayer(), p2: mkPlayer({ uid: 'p2', name: '村人乙' }) }
		const boss = mkBoss({ phase: 'fighting', hp: BOSS_HP * BOSS_RAGE_THRESHOLD + 1 }) // 38.5
		const res = resolveBossBeat(
			mkRound(1, 0),
			players,
			boss,
			mkInput({ p1: 'perfect', p2: 'perfect' }),
		)
		expect(res.boss.raged).toBe(true)
		expect(res.boss.rageBeats).toBe(6)
		expect(res.boss.hp).toBeCloseTo(BOSS_HP * BOSS_RAGE_THRESHOLD + 1 - 4, 6)
		expect(res.record.ability).toBe('rage')
		// 下一拍狂暴中：反拉 0.9、受擊 ×0.5（兩人均已 1 連 Perfect → 節奏流 +5%）
		const next = resolveBossBeat(
			res.round,
			res.players,
			res.boss,
			mkInput({ p1: 'perfect', p2: 'perfect' }),
		)
		expect(next.record.bossPull).toBeCloseTo(BOSS_RAGE_BAS, 6)
		expect(next.record.damage).toBeCloseTo(1.05 * BOSS_DMG_SCALE * 0.5, 6)
	})

	it('卡牌：power 全隊 ×1.5、smash 破盾 + ×2、surge 旗 +3', () => {
		// power
		const p1 = { p1: mkPlayer({ energy: 2 }), p2: mkPlayer({ uid: 'p2', name: '村人乙' }) }
		const pow = resolveBossBeat(
			mkRound(1, 0),
			p1,
			mkBoss({ phase: 'fighting' }),
			mkInput({ p1: 'perfect', p2: 'perfect' }, { p1: 'power' }),
		)
		expect(pow.record.teamForce).toBeCloseTo(1 * 1.5, 6)
		expect(pow.players.p1.energy).toBe(2) // 2 − 2(power) + 2(perfect)
		// smash（破盾 + ×2）
		const smash = resolveBossBeat(
			mkRound(7, 0),
			{ p1: mkPlayer({ energy: 3 }), p2: mkPlayer({ uid: 'p2', name: '村人乙' }) },
			mkBoss({ phase: 'fighting', shieldBeats: 2 }),
			mkInput({ p1: 'perfect', p2: 'perfect' }, { p1: 'smash' }),
		)
		expect(smash.boss.shieldBeats).toBe(0)
		expect(smash.record.damage).toBeCloseTo(1 * 2 * BOSS_DMG_SCALE, 6)
		// surge
		const surge = resolveBossBeat(
			mkRound(1, 0),
			{ p1: mkPlayer({ energy: 4 }), p2: mkPlayer({ uid: 'p2', name: '村人乙' }) },
			mkBoss({ phase: 'fighting' }),
			mkInput({ p1: 'perfect', p2: 'perfect' }, { p1: 'surge' }),
		)
		expect(surge.record.flagAfter).toBeCloseTo(1 - BOSS_BASE_BAS + BOSS_SURGE_FLAG, 6)
	})

	it('卡牌：ult 需隊友 3 連 Perfect，2 拍全隊輸出 ×2', () => {
		// 無人 3 連 Perfect → ult 被拒（能量不扣、仍賺 Perfect）
		const noStreak = resolveBossBeat(
			mkRound(1, 0),
			{
				p1: mkPlayer({ energy: 6, streak: 0 }),
				p2: mkPlayer({ uid: 'p2', name: '村人乙' }),
				p3: mkPlayer({ uid: 'p3', name: '村人丙', streak: 0 }),
			},
			mkBoss({ phase: 'fighting' }),
			mkInput({ p1: 'perfect', p2: 'perfect', p3: 'skip' }, { p1: 'ult' }),
		)
		expect(noStreak.boss.ultBeats).toBe(0)
		expect(noStreak.players.p1.energy).toBe(8) // 6 + 2(perfect)，ult 未扣費
		// 隊友（p3）3 連 Perfect → ult 生效：2 拍全隊輸出 ×2
		const withStreak = resolveBossBeat(
			mkRound(1, 0),
			{
				p1: mkPlayer({ energy: 6, streak: 0 }),
				p2: mkPlayer({ uid: 'p2', name: '村人乙' }),
				p3: mkPlayer({ uid: 'p3', name: '村人丙', streak: 3 }),
			},
			mkBoss({ phase: 'fighting' }),
			mkInput({ p1: 'perfect', p2: 'perfect', p3: 'skip' }, { p1: 'ult' }),
		)
		expect(withStreak.boss.ultBeats).toBe(1) // 2 拍總計，本拍後剩 1 拍
		expect(withStreak.players.p1.energy).toBe(2) // 6 − 6(ult) + 2(perfect)
		expect(withStreak.record.teamForce).toBeCloseTo((0.5 + 0.5) * 2, 6)
		// 用 Good 隔離節奏流：ult 內 ×2（0.6+0.6），ult 結束後回到 0.3+0.3
		const b2 = resolveBossBeat(
			withStreak.round,
			withStreak.players,
			withStreak.boss,
			mkInput({ p1: 'good', p2: 'good', p3: 'skip' }),
		)
		expect(b2.record.teamForce).toBeCloseTo(0.3 * 2 + 0.3 * 2, 6)
		expect(b2.boss.ultBeats).toBe(0)
		const b3 = resolveBossBeat(
			b2.round,
			b2.players,
			b2.boss,
			mkInput({ p1: 'good', p2: 'good', p3: 'skip' }),
		)
		expect(b3.record.teamForce).toBeCloseTo(0.3 + 0.3, 6)
	})

	it('卡牌：能量不足則不出牌', () => {
		const res = resolveBossBeat(
			mkRound(1, 0),
			{ p1: mkPlayer({ energy: 1 }), p2: mkPlayer({ uid: 'p2', name: '村人乙' }) },
			mkBoss({ phase: 'fighting' }),
			mkInput({ p1: 'perfect', p2: 'perfect' }, { p1: 'power' }),
		)
		expect(res.players.p1.energy).toBe(3) // 1 + 2(perfect)，power 未扣費
		expect(res.record.teamForce).toBeCloseTo(1, 6)
	})

	it('勝負：Boss 血量歸零＝勝；旗 <= −8＝負', () => {
		const win = resolveBossBeat(
			mkRound(1, 0),
			{ p1: mkPlayer(), p2: mkPlayer({ uid: 'p2', name: '村人乙' }) },
			mkBoss({ phase: 'fighting', hp: 2 }),
			mkInput({ p1: 'perfect', p2: 'perfect' }),
		)
		expect(win.winner).toBe('village')
		expect(win.boss.hp).toBe(0)
		const lose = resolveBossBeat(
			mkRound(1, BOSS_WIN_FLAG - 0.5),
			{ p1: mkPlayer(), p2: mkPlayer({ uid: 'p2', name: '村人乙' }) },
			mkBoss({ phase: 'fighting' }),
			mkInput({ p1: 'miss', p2: 'miss' }),
		)
		expect(lose.winner).toBe('boss')
		expect(lose.round.flag).toBeLessThanOrEqual(BOSS_WIN_FLAG)
	})

	it('確定性：同輸入必同輸出（可重放）', () => {
		const players = {
			p1: mkPlayer({ energy: 3, streak: 2 }),
			p2: mkPlayer({ uid: 'p2', name: '村人乙', energy: 3 }),
			p3: mkPlayer({ uid: 'p3', name: '村人丙' }),
		}
		const boss = mkBoss({ phase: 'fighting', slamAt: BOSS_SLAM_PERIOD, hp: 90 })
		const input = mkInput(
			{ p1: 'perfect', p2: 'good', p3: 'perfect' },
			{ p1: 'power', p2: 'smash' },
		)
		// resolveBossBeat 內部對入參做淺拷貝，重複呼叫同一參照是安全的
		const a = resolveBossBeat(mkRound(BOSS_SLAM_PERIOD, 1.5), players, boss, input)
		const b = resolveBossBeat(mkRound(BOSS_SLAM_PERIOD, 1.5), players, boss, input)
		expect(a).toEqual(b)
	})
})

describe('tugboss 房間生命週期', () => {
	it('join：最多 4 人、第 5 人被拒', () => {
		const room = newBossRoom()
		for (let i = 1; i <= 4; i++)
			expect(joinBossRoom(room, { uid: `u${i}`, name: `P${i}` })).toBe(true)
		expect(joinBossRoom(room, { uid: 'u5', name: 'P5' })).toBe(false)
		expect(room.seatOrder).toEqual(['u1', 'u2', 'u3', 'u4'])
	})

	it('start：需 2~4 人；1 人開不了；開局後全員眩暈 1 拍', () => {
		const room = newBossRoom()
		joinBossRoom(room, { uid: 'u1', name: 'P1' })
		expect(startBossMatch(room, { uid: 'u1', name: 'P1' })).toBe(false)
		joinBossRoom(room, { uid: 'u2', name: 'P2' })
		expect(startBossMatch(room, { uid: 'u1', name: 'P1' })).toBe(true)
		expect(room.status).toBe('playing')
		expect(room.players.u1.stunBeats).toBe(1)
		expect(room.players.u2.stunBeats).toBe(1)
	})

	it('submit：全隊提交後才解析該拍；缺勤在 bossTick 過期時視作 skip', () => {
		const room = newBossRoom()
		joinBossRoom(room, { uid: 'u1', name: 'P1' })
		joinBossRoom(room, { uid: 'u2', name: 'P2' })
		startBossMatch(room, { uid: 'u1', name: 'P1' })
		const t0 = Date.now()
		// 開場拍（fightBeat 0）：u1 提交，u2 未提交 → 未解析
		const r1 = submitBossBeat(room, 'u1', { quality: 'perfect' }, t0)
		expect(r1.resolved).toBe(false)
		// 未過時窗 → tick 不解析
		expect(bossTick(room, t0 + 100)).toBe(false)
		// u2 提交 → 解析
		const r2 = submitBossBeat(room, 'u2', { quality: 'perfect' }, t0)
		expect(r2.resolved).toBe(true)
		expect(room.round.fightBeat).toBe(1)
		// 下一拍只有 u1 提交，u2 缺勤 → bossTick 過期強制 skip 解析
		submitBossBeat(room, 'u1', { quality: 'good' }, t0 + 200)
		expect(room.round.fightBeat).toBe(1)
		expect(bossTick(room, t0 + 200 + room.round.beatWindowMs + 1)).toBe(true)
		expect(room.round.fightBeat).toBe(2)
		expect(room.lastRecord?.qualities.u2).toBe('skip')
	})

	it('leave：對戰中有人離場致 <2 人 → 由 Boss 拿下；清空回大廳', () => {
		const room = newBossRoom()
		joinBossRoom(room, { uid: 'u1', name: 'P1' })
		joinBossRoom(room, { uid: 'u2', name: 'P2' })
		startBossMatch(room, { uid: 'u1', name: 'P1' })
		leaveBossRoom(room, 'u2')
		expect(room.status).toBe('finished')
		expect(room.winner).toBe('boss')
		leaveBossRoom(room, 'u1')
		expect(room.status).toBe('lobby')
		expect(room.winner).toBe(null)
	})

	it('reset：整場回大廳、Boss 重置', () => {
		const room = newBossRoom()
		joinBossRoom(room, { uid: 'u1', name: 'P1' })
		joinBossRoom(room, { uid: 'u2', name: 'P2' })
		startBossMatch(room, { uid: 'u1', name: 'P1' })
		submitBossBeat(room, 'u1', { quality: 'perfect' })
		submitBossBeat(room, 'u2', { quality: 'perfect' })
		resetBossToLobby(room)
		expect(room.status).toBe('lobby')
		expect(room.boss.hp).toBe(BOSS_HP)
		expect(room.round.fightBeat).toBe(0)
	})
})

describe('tugboss 戰報', () => {
	it('lobby / 進行中 / 勝 / 負 文案', () => {
		const room = newBossRoom()
		expect(formatBossShare(room)).toContain('尚無討伐隊')
		joinBossRoom(room, { uid: 'u1', name: '小村' })
		joinBossRoom(room, { uid: 'u2', name: '大村' })
		startBossMatch(room, { uid: 'u1', name: '小村' })
		const mid = formatBossShare(room)
		expect(mid).toContain('討伐中')
		expect(mid).toContain('小村、大村')
		room.winner = 'village'
		expect(formatBossShare(room)).toContain('討伐成功')
		room.winner = 'boss'
		expect(formatBossShare(room)).toContain('討伐失敗')
	})
})
