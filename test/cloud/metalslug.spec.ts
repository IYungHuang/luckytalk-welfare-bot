import { describe, expect, it } from 'vitest'
import { METALSLUG_CLIENT_JS } from '../../src/cli/h5-metalslug-client.js'
import {
	configureMetalRoom,
	formatMetalShare,
	joinMetalRoom,
	leaveMetalRoom,
	METAL_CHAR_LOADOUT,
	METAL_MAX_PLAYERS,
	METAL_STAGES,
	METAL_COUNTDOWN_MS,
	newMetalRoom,
	requestMetalStart,
	resetMetalToLobby,
	setMetalChar,
	setMetalReady,
	startMetalMission,
	syncMetalPlayer,
	tickMetalLaunch,
} from '../../src/cloud/metalslug.js'

describe('metalslug 2-4 player co-op room engine', () => {
	it('enforces 4-player max cap and assigns P1-P4 slots cleanly', () => {
		const room = newMetalRoom()
		expect(METAL_MAX_PLAYERS).toBe(4)

		expect(joinMetalRoom(room, { uid: 'u1', name: '赤隼' }, 1000)).toBe(true)
		expect(joinMetalRoom(room, { uid: 'u2', name: '影狼' }, 1001)).toBe(true)
		expect(joinMetalRoom(room, { uid: 'u3', name: '蒼鏡' }, 1002)).toBe(true)
		expect(joinMetalRoom(room, { uid: 'u4', name: '金雀' }, 1003)).toBe(true)
		expect(joinMetalRoom(room, { uid: 'u5', name: '第五人' }, 1004)).toBe(false)

		expect(room.players.u1.slot).toBe(0)
		expect(room.players.u2.slot).toBe(1)
		expect(room.players.u3.slot).toBe(2)
		expect(room.players.u4.slot).toBe(3)
		expect(room.hostUid).toBe('u1')

		leaveMetalRoom(room, 'u1')
		expect(room.hostUid).toBe('u2')
		expect(joinMetalRoom(room, { uid: 'u5', name: '候補' }, 1005)).toBe(true)
		expect(room.players.u5.slot).toBe(0)
	})

	it('configures stages, scales boss HP for 2 players, and syncs co-op kills/POW/tank/boss victory', () => {
		const room = newMetalRoom()
		configureMetalRoom(room, { stageId: 'citadel' })
		expect(room.stageId).toBe('citadel')

		joinMetalRoom(room, { uid: 'u1', name: 'P1' }, 1000)
		joinMetalRoom(room, { uid: 'u2', name: 'P2' }, 1001)
		startMetalMission(room, { uid: 'u1', name: 'P1' }, 2000)

		expect(room.status).toBe('playing')
		// 本輪 Boss 血量 +20%（多人再依人數縮放）
		expect(room.bossMaxHp).toBe(Math.round(METAL_STAGES.citadel.bossMaxHp * 1.2 * 1.45))

		// P1 擊殺敵人、解救戰俘並上戰車
		const r1 = syncMetalPlayer(
			room,
			{ uid: 'u1', name: 'P1' },
			{
				x: 1600,
				y: 304,
				vx: 150,
				vy: 0,
				facing: 1,
				aimY: 0,
				crouch: false,
				onGround: false,
				shooting: true,
				knife: false,
				inTank: true,
				alive: true,
				invuln: false,
				lives: 3,
				weapon: 'H',
				ammo: 140,
				grenades: 9,
				score: 2500,
				kills: 5,
				pows: 1,
				cameraX: 1400,
				killedIds: ['en_0', 'en_1'],
				rescuedPowIds: ['pow_0'],
				brokenCrateIds: ['crate_0'],
				tank: { x: 1600, y: 304, hp: 3, facing: 1, destroyed: false, action: 'board' },
			},
			2500,
		)
		expect(r1.justFinished).toBe(false)
		expect(room.tank.driverUid).toBe('u1')
		expect(room.players.u1.inTank).toBe(true)
		expect(room.killedIds).toEqual(['en_0', 'en_1'])
		expect(room.rescuedPowIds).toEqual(['pow_0'])

		// P2 嘗試同時搶戰車不會覆寫 driverUid，並同步 Boss 傷害
		syncMetalPlayer(
			room,
			{ uid: 'u2', name: 'P2' },
			{
				x: 1620,
				y: 304,
				vx: 0,
				vy: 0,
				facing: 1,
				aimY: 0,
				crouch: false,
				onGround: false,
				shooting: true,
				knife: false,
				inTank: false,
				alive: true,
				invuln: false,
				lives: 3,
				weapon: 'R',
				ammo: 20,
				grenades: 10,
				score: 1800,
				kills: 3,
				pows: 0,
				cameraX: 1200, // 不會倒退
				bossActive: true,
				bossDamage: 30,
				killedIds: ['en_1', 'en_2'],
				tank: { x: 999, y: 304, hp: 3, facing: 1, destroyed: false, action: 'board' },
			},
			2600,
		)
		expect(room.cameraX).toBe(1400)
		expect(room.tank.driverUid).toBe('u1')
		expect(room.killedIds).toEqual(['en_0', 'en_1', 'en_2'])
		expect(room.bossActive).toBe(true)
		expect(room.bossHp).toBe(room.bossMaxHp - 30)

		// 持續輸出直到擊敗 Boss
		let finished = false
		for (let i = 0; i < 15 && room.status === 'playing'; i++) {
			const res = syncMetalPlayer(
				room,
				{ uid: 'u1', name: 'P1' },
				{
					x: 3400,
					y: 304,
					vx: 0,
					vy: 0,
					facing: 1,
					aimY: 0,
					crouch: false,
					shooting: true,
					knife: false,
					inTank: true,
					alive: true,
					invuln: false,
					lives: 3,
					weapon: 'H',
					ammo: 90,
					grenades: 8,
					score: 9000,
					kills: 12,
					pows: 2,
					bossDamage: 40,
				},
				3000 + i * 100,
			)
			if (res.justFinished) finished = true
		}
		expect(finished).toBe(true)
		expect(room.status).toBe('victory')
		const report = formatMetalShare(room)
		expect(report).toContain('MISSION COMPLETE')
		expect(report).toContain('P1')
		expect(report).toContain('P2')
	})

	it('transitions to gameover when all players are out of lives and resets cleanly', () => {
		const room = newMetalRoom()
		joinMetalRoom(room, { uid: 'u1', name: 'Solo' }, 1000)
		startMetalMission(room, { uid: 'u1', name: 'Solo' }, 2000)

		const res = syncMetalPlayer(
			room,
			{ uid: 'u1', name: 'Solo' },
			{
				x: 500,
				y: 304,
				vx: 0,
				vy: 0,
				facing: 1,
				aimY: 0,
				crouch: false,
				shooting: false,
				knife: false,
				inTank: false,
				alive: false,
				invuln: false,
				lives: 0,
				weapon: 'P',
				ammo: 999,
				grenades: 0,
				score: 400,
				kills: 2,
				pows: 0,
			},
			4000,
		)
		expect(res.justFinished).toBe(true)
		expect(room.status).toBe('gameover')

		resetMetalToLobby(room)
		expect(room.status).toBe('lobby')
		expect(room.killedIds).toEqual([])
	})

	it('syncs oilWellDamage, foundSecretIds, clearedAmbushIds, shots, full-stage coords, and 3-4P boss HP scaling', () => {
		const room = newMetalRoom()
		configureMetalRoom(room, { stageId: 'desert' })
		joinMetalRoom(room, { uid: 'u1', name: 'P1' }, 1000)
		joinMetalRoom(room, { uid: 'u2', name: 'P2' }, 1001)
		joinMetalRoom(room, { uid: 'u3', name: 'P3' }, 1002)
		startMetalMission(room, { uid: 'u1', name: 'P1' }, 2000)
		expect(room.bossMaxHp).toBe(Math.round(METAL_STAGES.desert.bossMaxHp * 1.2 * 1.9))

		joinMetalRoom(room, { uid: 'u4', name: 'P4' }, 2001)
		startMetalMission(room, { uid: 'u1', name: 'P1' }, 2100)
		expect(room.bossMaxHp).toBe(Math.round(METAL_STAGES.desert.bossMaxHp * 1.2 * 2.35))

		syncMetalPlayer(
			room,
			{ uid: 'u1', name: 'P1' },
			{
				x: 5400,
				y: 320,
				vx: 150,
				vy: 0,
				facing: 1,
				aimY: 0,
				crouch: false,
				onGround: false,
				shooting: true,
				knife: false,
				inTank: false,
				alive: true,
				invuln: false,
				lives: 5,
				weapon: 'R',
				ammo: 20,
				grenades: 10,
				score: 3000,
				kills: 6,
				pows: 1,
				cameraX: 5200,
				explodedBarrelIds: ['barrel_0'],
				destroyedTowerIds: ['tw_900'],
				detonatedMineIds: ['mine_0'],
				oilWellDamage: { oil_0: 15 },
				foundSecretIds: ['sec_0'],
				clearedAmbushIds: ['amb_0'],
				shots: [
					{ id: 's1', kind: 'bullet', weapon: 'R', x: 5410, y: 294, vx: 430, vy: 0 },
					{ id: 's1', kind: 'bullet', weapon: 'R', x: 5410, y: 294, vx: 430, vy: 0 },
				],
				liveEnemies: [{ id: 'en_1', x: 5480, y: 320, vx: -40, facing: -1, hp: 3 }],
			},
			3000,
		)
		expect(room.players.u1.x).toBe(5400)
		expect(room.players.u1.y).toBe(320)
		expect(room.players.u1.onGround).toBe(false)
		expect(room.cameraX).toBe(5200)
		expect(room.explodedBarrelIds).toEqual(['barrel_0'])
		expect(room.destroyedTowerIds).toEqual(['tw_900'])
		expect(room.detonatedMineIds).toEqual(['mine_0'])
		expect(room.oilWellHp.oil_0).toBe(9)
		expect(room.foundSecretIds).toEqual(['sec_0'])
		expect(room.clearedAmbushIds).toEqual(['amb_0'])
		expect(room.recentShots).toHaveLength(1)
		expect(room.liveEnemies).toEqual([{ id: 'en_1', x: 5480, y: 320, vx: -40, facing: -1, hp: 3 }])

		// Clamps oil well HP at 0, prunes shots older than 1500ms, and ignores liveEnemies from non-host
		syncMetalPlayer(
			room,
			{ uid: 'u2', name: 'P2' },
			{
				x: 5420,
				y: 320,
				vx: 0,
				vy: 0,
				facing: 1,
				aimY: 0,
				crouch: false,
				shooting: false,
				knife: false,
				inTank: false,
				alive: true,
				invuln: false,
				lives: 5,
				weapon: 'P',
				ammo: 999,
				grenades: 12,
				score: 1200,
				kills: 2,
				pows: 0,
				oilWellDamage: { oil_0: 30 },
				shots: [{ id: 's2', kind: 'grenade', weapon: 'P', x: 5430, y: 290, vx: 230, vy: -260 }],
				liveEnemies: [{ id: 'en_99', x: 100, y: 320, vx: 0, facing: 1, hp: 1 }],
			},
			5000,
		)
		expect(room.oilWellHp.oil_0).toBe(0)
		expect(room.recentShots.map((s) => s.id)).toEqual(['s2'])
		expect(room.liveEnemies).toEqual([{ id: 'en_1', x: 5480, y: 320, vx: -40, facing: -1, hp: 3 }])
	})

	it('only the host drives ambush waves/clears, and typed enemy snapshots pass through', () => {
		const room = newMetalRoom()
		joinMetalRoom(room, { uid: 'u1', name: 'P1' }, 1000)
		joinMetalRoom(room, { uid: 'u2', name: 'P2' }, 1001)
		startMetalMission(room, { uid: 'u1', name: 'P1' }, 2000)
		const base = {
			x: 1600,
			y: 320,
			vx: 0,
			vy: 0,
			facing: 1 as const,
			aimY: 0 as const,
			crouch: false,
			shooting: false,
			knife: false,
			inTank: false,
			alive: true,
			invuln: false,
			lives: 5,
			weapon: 'P',
			ammo: 999,
			grenades: 6,
			score: 0,
			kills: 0,
			pows: 0,
		}
		// 隊友（非房主）回報的伏擊狀態一律忽略
		syncMetalPlayer(
			room,
			{ uid: 'u2', name: 'P2' },
			{ ...base, ambushWaves: { amb_1: 1 }, clearedAmbushIds: ['amb_2'] },
			3000,
		)
		expect(room.ambushWaves).toEqual({})
		expect(room.clearedAmbushIds).toEqual([])
		// 房主回報：波次只增不減、非法 id 丟棄
		syncMetalPlayer(
			room,
			{ uid: 'u1', name: 'P1' },
			{
				...base,
				ambushWaves: { amb_1: 1, hack: 3 },
				liveEnemies: [
					{
						id: 'amb_amb_1_4',
						type: 'truck',
						maxHp: 30,
						x: 1700,
						y: 320,
						vx: 0,
						facing: -1,
						hp: 22,
					},
				],
			},
			3100,
		)
		syncMetalPlayer(
			room,
			{ uid: 'u1', name: 'P1' },
			{ ...base, ambushWaves: { amb_1: 0 }, clearedAmbushIds: ['amb_1'] },
			3200,
		)
		expect(room.ambushWaves).toEqual({ amb_1: 1 })
		expect(room.clearedAmbushIds).toEqual(['amb_1'])
		expect(room.liveEnemies[0]).toMatchObject({ id: 'amb_amb_1_4', type: 'truck', maxHp: 30 })
		startMetalMission(room, { uid: 'u1', name: 'P1' }, 4000)
		expect(room.ambushWaves).toEqual({})
	})

	it('keeps typed host enemy snapshots for teammates to spawn missing enemies', () => {
		const room = newMetalRoom()
		joinMetalRoom(room, { uid: 'u1', name: 'P1' }, 1000)
		startMetalMission(room, { uid: 'u1', name: 'P1' }, 2000)
		syncMetalPlayer(
			room,
			{ uid: 'u1', name: 'P1' },
			{
				x: 1600,
				y: 320,
				vx: 0,
				vy: 0,
				facing: 1,
				aimY: 0,
				crouch: false,
				shooting: false,
				knife: false,
				inTank: false,
				alive: true,
				invuln: false,
				lives: 5,
				weapon: 'P',
				ammo: 999,
				grenades: 6,
				score: 0,
				kills: 0,
				pows: 0,
				liveEnemies: [
					{
						id: 'en_3_add_1',
						type: 'soldier',
						maxHp: 2,
						x: 1700,
						y: 320,
						vx: 0,
						facing: -1,
						hp: 2,
					},
				],
			},
			3000,
		)
		expect(room.liveEnemies).toEqual([
			{ id: 'en_3_add_1', type: 'soldier', maxHp: 2, x: 1700, y: 320, vx: 0, facing: -1, hp: 2 },
		])
	})

	it('only the host broadcasts boss attacks, with monotonic seq', () => {
		const room = newMetalRoom()
		joinMetalRoom(room, { uid: 'u1', name: 'P1' }, 1000)
		joinMetalRoom(room, { uid: 'u2', name: 'P2' }, 1001)
		startMetalMission(room, { uid: 'u1', name: 'P1' }, 2000)
		const base = {
			x: 7400,
			y: 320,
			vx: 0,
			vy: 0,
			facing: 1 as const,
			aimY: 0 as const,
			crouch: false,
			shooting: false,
			knife: false,
			inTank: false,
			alive: true,
			invuln: false,
			lives: 5,
			weapon: 'P',
			ammo: 999,
			grenades: 6,
			score: 0,
			kills: 0,
			pows: 0,
		}
		syncMetalPlayer(
			room,
			{ uid: 'u2', name: 'P2' },
			{ ...base, bossAttack: { seq: 5, idx: 3, tx: 1, ty: 1, gap: 1, hoverT: 1 } },
			3000,
		)
		expect(room.bossAttack).toBeNull()
		syncMetalPlayer(
			room,
			{ uid: 'u1', name: 'P1' },
			{ ...base, bossAttack: { seq: 2, idx: 4, tx: 7300, ty: 320, gap: 3, hoverT: 4.5 } },
			3100,
		)
		syncMetalPlayer(
			room,
			{ uid: 'u1', name: 'P1' },
			{ ...base, bossAttack: { seq: 1, idx: 0, tx: 0, ty: 0, gap: 0, hoverT: 0 } },
			3200,
		)
		expect(room.bossAttack).toEqual({ seq: 2, idx: 4, tx: 7300, ty: 320, gap: 3, hoverT: 4.5 })
		startMetalMission(room, { uid: 'u1', name: 'P1' }, 4000)
		expect(room.bossAttack).toBeNull()
	})

	it('lets players pick characters independently of slot, duplicates allowed, lobby only', () => {
		const room = newMetalRoom()
		joinMetalRoom(room, { uid: 'u1', name: 'A' }, 1000, 2)
		joinMetalRoom(room, { uid: 'u2', name: 'B' }, 1001, 2)
		joinMetalRoom(room, { uid: 'u3', name: 'C' }, 1002)
		expect(room.players.u1.slot).toBe(0)
		expect(room.players.u1.charId).toBe(2)
		expect(room.players.u2.slot).toBe(1)
		expect(room.players.u2.charId).toBe(2)
		expect(room.players.u3.charId).toBe(2) // 未指定時預設 = slot
		expect(setMetalChar(room, 'u1', 3)).toBe(true)
		expect(room.players.u1.charId).toBe(3)
		expect(setMetalChar(room, 'u1', 9)).toBe(false)
		expect(setMetalChar(room, 'nobody', 1)).toBe(false)
		startMetalMission(room, { uid: 'u1', name: 'A' }, 2000)
		expect(setMetalChar(room, 'u1', 0)).toBe(false)
		expect(room.players.u1.charId).toBe(3)
	})

	it('starts solo immediately, counts down when all ready, and launches exactly once', () => {
		const solo = newMetalRoom()
		expect(requestMetalStart(solo, { uid: 's1', name: 'S' }, 1000, 1)).toBe('started')
		expect(solo.status).toBe('playing')
		expect(solo.players.s1.charId).toBe(1)

		const room = newMetalRoom()
		joinMetalRoom(room, { uid: 'u1', name: 'A' }, 1000)
		joinMetalRoom(room, { uid: 'u2', name: 'B' }, 1001)
		setMetalReady(room, 'u1', true, 2000)
		expect(room.launchAt).toBe(0)
		// 非房主按開始 = 準備；此時全員準備 → 倒數
		expect(requestMetalStart(room, { uid: 'u2', name: 'B' }, 2100)).toBe('countdown')
		expect(room.launchAt).toBe(2100 + METAL_COUNTDOWN_MS)
		// 非強制倒數中有人取消準備 → 中止
		setMetalReady(room, 'u1', false, 2500)
		expect(room.launchAt).toBe(0)
		setMetalReady(room, 'u1', true, 3000)
		expect(tickMetalLaunch(room, 3000 + METAL_COUNTDOWN_MS - 1)).toBe(false)
		expect(room.status).toBe('lobby')
		const roundBefore = room.round
		expect(tickMetalLaunch(room, 3000 + METAL_COUNTDOWN_MS)).toBe(true)
		expect(room.status).toBe('playing')
		expect(room.round).toBe(roundBefore + 1)
		const seed = room.seed
		// 再次 tick 不會重複開局
		expect(tickMetalLaunch(room, 9_999_999)).toBe(false)
		expect(room.round).toBe(roundBefore + 1)
		expect(room.seed).toBe(seed)
		expect(room.players.u1.ready).toBe(false)
		expect(room.launchAt).toBe(0)
	})

	it('host can force a countdown that survives a teammate un-readying; full-room spectators cannot start', () => {
		const room = newMetalRoom()
		for (const u of ['u1', 'u2', 'u3', 'u4']) joinMetalRoom(room, { uid: u, name: u }, 1000)
		expect(requestMetalStart(room, { uid: 'u5', name: 'spy' }, 1500)).toBe('ready')
		expect(room.launchAt).toBe(0)
		expect(requestMetalStart(room, { uid: 'u1', name: 'u1' }, 2000)).toBe('countdown')
		expect(room.launchForced).toBe(true)
		setMetalReady(room, 'u2', true, 2100)
		setMetalReady(room, 'u2', false, 2200)
		expect(room.launchAt).toBe(2000 + METAL_COUNTDOWN_MS)
		resetMetalToLobby(room)
		expect(room.launchAt).toBe(0)
		expect(room.launchForced).toBe(false)
	})

	it('applies each character starting loadout in startMetalMission and resets it on restart', () => {
		expect(METAL_CHAR_LOADOUT[0]).toEqual({ weapon: 'H', ammo: 60, grenades: 6, armor: 0 })
		expect(METAL_CHAR_LOADOUT[1]).toEqual({ weapon: 'P', ammo: 999, grenades: 6, armor: 1 })
		expect(METAL_CHAR_LOADOUT[2]).toEqual({ weapon: 'R', ammo: 15, grenades: 6, armor: 0 })
		expect(METAL_CHAR_LOADOUT[3]).toEqual({ weapon: 'P', ammo: 999, grenades: 10, armor: 0 })

		const room = newMetalRoom()
		joinMetalRoom(room, { uid: 'u1', name: '赤隼' }, 1000, 0)
		joinMetalRoom(room, { uid: 'u2', name: '蒼鏡' }, 1001, 1)
		joinMetalRoom(room, { uid: 'u3', name: '影狼' }, 1002, 2)
		joinMetalRoom(room, { uid: 'u4', name: '金雀' }, 1003, 3)
		startMetalMission(room, { uid: 'u1', name: '赤隼' }, 2000)

		expect(room.players.u1).toMatchObject({ weapon: 'H', ammo: 60, grenades: 6, armor: 0 })
		expect(room.players.u2).toMatchObject({ weapon: 'P', ammo: 999, grenades: 6, armor: 1 })
		expect(room.players.u3).toMatchObject({ weapon: 'R', ammo: 15, grenades: 6, armor: 0 })
		expect(room.players.u4).toMatchObject({ weapon: 'P', ammo: 999, grenades: 10, armor: 0 })

		// 重開局重置護甲與裝備
		room.players.u1.weapon = 'P'
		room.players.u1.ammo = 999
		room.players.u2.armor = 0
		room.players.u3.weapon = 'P'
		room.players.u4.grenades = 2
		startMetalMission(room, { uid: 'u1', name: '赤隼' }, 3000)
		expect(room.players.u1).toMatchObject({ weapon: 'H', ammo: 60, grenades: 6, armor: 0 })
		expect(room.players.u2).toMatchObject({ weapon: 'P', ammo: 999, grenades: 6, armor: 1 })
		expect(room.players.u3).toMatchObject({ weapon: 'R', ammo: 15, grenades: 6, armor: 0 })
		expect(room.players.u4).toMatchObject({ weapon: 'P', ammo: 999, grenades: 10, armor: 0 })

		// 舊房間資料沒有 charId 時以 slot 當角色套用
		const legacy = newMetalRoom()
		joinMetalRoom(legacy, { uid: 'a', name: 'A' }, 1000)
		joinMetalRoom(legacy, { uid: 'b', name: 'B' }, 1001)
		delete legacy.players.a.charId
		delete legacy.players.b.charId
		startMetalMission(legacy, { uid: 'a', name: 'A' }, 2000)
		expect(legacy.players.a).toMatchObject({ weapon: 'H', ammo: 60, armor: 0 })
		expect(legacy.players.b).toMatchObject({ armor: 1, grenades: 6 })
	})

	it('syncs armor from players but clamps it', () => {
		const room = newMetalRoom()
		joinMetalRoom(room, { uid: 'u1', name: 'P1' }, 1000, 1)
		startMetalMission(room, { uid: 'u1', name: 'P1' }, 2000)
		expect(room.players.u1.armor).toBe(1)
		const base = {
			x: 500,
			y: 320,
			vx: 0,
			vy: 0,
			facing: 1 as const,
			aimY: 0 as const,
			crouch: false,
			shooting: false,
			knife: false,
			inTank: false,
			alive: true,
			invuln: false,
			lives: 5,
			weapon: 'P',
			ammo: 999,
			grenades: 6,
			score: 0,
			kills: 0,
			pows: 0,
		}
		syncMetalPlayer(room, { uid: 'u1', name: 'P1' }, { ...base, armor: 3 }, 3000)
		expect(room.players.u1.armor).toBe(3)
		syncMetalPlayer(room, { uid: 'u1', name: 'P1' }, { ...base, armor: 9 }, 3100)
		expect(room.players.u1.armor).toBe(3)
	})

	it('syncs player coins monotonically and clamps them', () => {
		const room = newMetalRoom()
		joinMetalRoom(room, { uid: 'u1', name: 'P1' }, 1000)
		startMetalMission(room, { uid: 'u1', name: 'P1' }, 2000)
		const base = {
			x: 120,
			y: 320,
			vx: 0,
			vy: 0,
			facing: 1 as const,
			aimY: 0 as const,
			crouch: false,
			shooting: false,
			knife: false,
			inTank: false,
			alive: true,
			invuln: false,
			lives: 5,
			weapon: 'P',
			ammo: 999,
			grenades: 6,
			score: 0,
			kills: 0,
			pows: 0,
		}
		syncMetalPlayer(room, { uid: 'u1', name: 'P1' }, { ...base, coins: 15 }, 3000)
		expect(room.players.u1.coins).toBe(15)
		syncMetalPlayer(room, { uid: 'u1', name: 'P1' }, { ...base, coins: 9 }, 3100)
		expect(room.players.u1.coins).toBe(15)
		syncMetalPlayer(room, { uid: 'u1', name: 'P1' }, { ...base, coins: 9999 }, 3200)
		expect(room.players.u1.coins).toBe(999)
	})

	it('client JS payload parses cleanly without syntax errors and includes P1/P2 pause/audio/ally/gamepad', () => {
		expect(() => new Function(METALSLUG_CLIENT_JS)).not.toThrow()
		for (const oldName of ['馬可', '菲奧', '塔馬', '英里', 'IRON SLUG']) {
			expect(METALSLUG_CLIENT_JS).not.toContain(oldName)
		}
		expect(METALSLUG_CLIENT_JS).toContain('IRON SQUAD')
		expect(METALSLUG_CLIENT_JS).toContain("METAL_AUDIO_KEY = 'metal.audio'")
		expect(METALSLUG_CLIENT_JS).toContain('metal-pause')
		expect(METALSLUG_CLIENT_JS).toContain('metal-bgm-btn')
		expect(METALSLUG_CLIENT_JS).toContain('metal-vol')
		expect(METALSLUG_CLIENT_JS).toContain('DOWN')
		expect(METALSLUG_CLIENT_JS).toContain('readGamepad')
		expect(METALSLUG_CLIENT_JS).toContain('reducedMotion')
	})
})
