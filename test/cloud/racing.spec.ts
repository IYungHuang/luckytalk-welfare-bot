import { describe, expect, it } from 'vitest'
import { renderArcadeHtml } from '../../src/cli/h5-arcade.js'
import { RACING_CLIENT_JS } from '../../src/cli/h5-racing-client.js'
import { MemoryKvBackend } from '../../src/cloud/kvBackend.js'
import { LeaderboardStore } from '../../src/cloud/leaderboard.js'
import {
	advanceRaceClock,
	computeRaceStandings,
	configureRaceRoom,
	formatRaceShare,
	formatRaceTime,
	getTrackTotalLength,
	joinRaceRoom,
	leaveRaceRoom,
	newRaceRoom,
	RACE_COUNTDOWN_MS,
	RACE_MAX_PLAYERS,
	resetRaceToLobby,
	startRace,
	syncRacerTelemetry,
} from '../../src/cloud/racing.js'

describe('racing room engine', () => {
	it('joins up to 6 players with unique colors and transfers host on leave', () => {
		const room = newRaceRoom()
		for (let i = 1; i <= RACE_MAX_PLAYERS; i++) {
			expect(joinRaceRoom(room, { uid: `u${i}`, name: `車手${i}` }, 1000)).toBe(true)
		}
		expect(joinRaceRoom(room, { uid: 'u7', name: '車手7' }, 1000)).toBe(false)
		const colors = new Set(Object.values(room.players).map((p) => p.colorIdx))
		expect(colors.size).toBe(RACE_MAX_PLAYERS)
		expect(room.hostUid).toBe('u1')

		leaveRaceRoom(room, 'u1')
		expect(room.hostUid).toBe('u2')
	})

	it('runs countdown -> racing -> finished and validates finish times', () => {
		const room = newRaceRoom()
		configureRaceRoom(room, { trackId: 'tokyo', laps: 2 })
		expect(room.trackId).toBe('tokyo')
		expect(room.laps).toBe(2)

		joinRaceRoom(room, { uid: 'u1', name: '小明' }, 10_000)
		joinRaceRoom(room, { uid: 'u2', name: '小華' }, 10_000)
		startRace(room, { uid: 'u1', name: '小明' }, 10_000)
		expect(room.status).toBe('countdown')
		expect(room.countdownEndAt).toBe(10_000 + RACE_COUNTDOWN_MS)

		const raceStart = room.startedAt
		advanceRaceClock(room, raceStart + 100)
		expect(room.status).toBe('racing')

		const goal = getTrackTotalLength('tokyo', 2)
		// 小明先衝線
		const r1 = syncRacerTelemetry(
			room,
			{ uid: 'u1', name: '小明' },
			{
				totalZ: goal,
				x: 0.1,
				speed: 12000,
				steer: 0,
				nitro: true,
				lap: 2,
				finished: true,
				finishMs: 42_350,
			},
			raceStart + 42_500,
		)
		expect(r1.justFinishedRace).toBe(false)
		expect(room.players.u1.finished).toBe(true)
		expect(room.players.u1.finishMs).toBe(42_350)

		// 小華接著衝線 -> 全員完賽觸發結算
		const r2 = syncRacerTelemetry(
			room,
			{ uid: 'u2', name: '小華' },
			{
				totalZ: goal,
				x: -0.2,
				speed: 11500,
				steer: 0,
				nitro: false,
				lap: 2,
				finished: true,
				finishMs: 45_120,
			},
			raceStart + 45_200,
		)
		expect(r2.justFinishedRace).toBe(true)
		expect(room.status).toBe('finished')
		expect(room.finalStandings.map((s) => s.name)).toEqual(['小明', '小華'])
		expect(formatRaceTime(42_350)).toBe('00:42.35')
		expect(formatRaceShare(room)).toContain('🥇 **小明** — 00:42.35')

		resetRaceToLobby(room)
		expect(room.status).toBe('lobby')
		expect(room.players.u1.finished).toBe(false)
	})

	it('auto-finishes remaining racers 15s after first finisher', () => {
		const room = newRaceRoom()
		joinRaceRoom(room, { uid: 'u1', name: '快手' }, 1000)
		joinRaceRoom(room, { uid: 'u2', name: '慢手' }, 1000)
		startRace(room, { uid: 'u1', name: '快手' }, 1000)
		const t0 = room.startedAt
		const goal = getTrackTotalLength(room.trackId, room.laps)

		syncRacerTelemetry(
			room,
			{ uid: 'u1', name: '快手' },
			{
				totalZ: goal,
				x: 0,
				speed: 12000,
				steer: 0,
				nitro: false,
				lap: 2,
				finished: true,
				finishMs: 40_000,
			},
			t0 + 40_000,
		)
		expect(room.status).toBe('racing')
		advanceRaceClock(room, t0 + 55_500)
		expect(room.status).toBe('finished')
		const st = computeRaceStandings(room)
		expect(st[0].uid).toBe('u1')
		expect(st[1].finished).toBe(false)
	})

	it('persists racing fastest time and wins in LeaderboardStore', async () => {
		const kv = new MemoryKvBackend()
		const lb = new LeaderboardStore()
		await lb.init(kv)

		lb.recordRace([211973], {
			trackName: '夕陽海岸公路',
			results: [
				{ player: { uid: 'u2', name: '小華' }, rank: 1, finishMs: 48_200 },
				{ player: { uid: 'u1', name: '小明' }, rank: 2, finishMs: 51_500 },
			],
			summary: '🏎️ 房車賽車（夕陽海岸公路）：🥇 小華 00:48.20',
		})
		await lb.flush()

		const view = lb.getRoomView('211973')
		expect(view.racing).toHaveLength(2)
		expect(view.racing[0].name).toBe('小華')
		expect(view.racing[0].raceBestMs).toBe(48_200)
		expect(view.racing[0].raceWins).toBe(1)
		expect(view.racing[0].totalWins).toBe(1)
		expect(view.recentMatches[0].summary).toContain('小華')
	})

	it('places every human on a distinct staggered grid slot at the start', () => {
		const room = newRaceRoom()
		for (const uid of ['a', 'b', 'c', 'd']) joinRaceRoom(room, { uid, name: uid }, 1000)
		startRace(room, { uid: 'a', name: 'a' }, 2000)
		const grid = Object.values(room.players).map((p) => [p.totalZ, p.x])
		expect(grid).toEqual([
			[0, -0.42],
			[190, 0.42],
			[380, -0.42],
			[570, 0.42],
		])
	})

	it('racing client JS parses cleanly and exposes quality presets, ghost replay, track records and gamepad/reducedMotion', () => {
		expect(() => new Function(RACING_CLIENT_JS)).not.toThrow()
		expect(RACING_CLIENT_JS).not.toContain('serverTimeOffsetMs')
		expect(RACING_CLIENT_JS).toContain("QUALITY_KEY = 'race.quality'")
		expect(RACING_CLIENT_JS).toContain("RACE_RECORDS_KEY = 'race.records.v1'")
		expect(RACING_CLIENT_JS).toContain('race-ghost-btn')
		expect(RACING_CLIENT_JS).toContain('ensureGhostMesh')
		expect(RACING_CLIENT_JS).toContain('readGamepad')
		expect(RACING_CLIENT_JS).toContain('reducedMotion')
		expect(RACING_CLIENT_JS).toContain('three.module.js?v=1')
		expect(RACING_CLIENT_JS).toContain('pointer: coarse')
		expect(RACING_CLIENT_JS).toContain('race-quality-btn')
		expect(RACING_CLIENT_JS).toContain('noteFrameForQuality')
		expect(RACING_CLIENT_JS).toContain('bloomLevels')
		expect(RACING_CLIENT_JS).toContain('shadowSize')
		// 效能：對手車合併、場景切塊、名牌貼圖釋放、自動降級不覆寫玩家選擇
		expect(RACING_CLIENT_JS).toContain('compactOpponentCar(root, bodyTilt')
		expect(RACING_CLIENT_JS).toContain('chunkInstancedMeshes(trackGroup)')
		expect(RACING_CLIENT_JS).toContain('labelTex.dispose()')
		expect(RACING_CLIENT_JS).toContain('scanTrackPoints(x, z, tpX')
		expect(RACING_CLIENT_JS).toContain('if (sceneShadersReady()) hdrPipeline.render')
		expect(RACING_CLIENT_JS).toContain('localStorage.setItem(QUALITY_AUTO_KEY')
		expect(RACING_CLIENT_JS).toContain('function applySurface(mat, kind')
		expect(RACING_CLIENT_JS).toContain('bakeSkyEnvironment(skyMesh.material')
		expect(RACING_CLIENT_JS).toContain('cutWheelArches(paintMat)')
		expect(RACING_CLIENT_JS).toContain('splitSidePanels(bodyGeo')
		expect(RACING_CLIENT_JS).toContain('renderMirror(playerCar)')
		expect(RACING_CLIENT_JS).toContain('function cabinMat(kind, params')
		expect(RACING_CLIENT_JS).toContain('attribute vec3 aBldgCol;')
		expect(RACING_CLIENT_JS).toContain('BLDG_ROOFS[bp.styleId]')
		expect(RACING_CLIENT_JS).toContain("'bot_spruce_atlas_v1'")
		// 體驗層：駕照挑戰資料表、三段計時、重播機位射線檢查、成績單
		expect(RACING_CLIENT_JS).toContain('const RX_CHALLENGES = [')
		expect(RACING_CLIENT_JS).toContain('__RACE_CHALLENGES__')
		expect(RACING_CLIENT_JS).toContain('function rxSectorCross(')
		expect(RACING_CLIENT_JS).toContain('function* rxCamValid(')
		expect(RACING_CLIENT_JS).toContain('function rxShowResults(')
		expect(RACING_CLIENT_JS).toContain('rxReplayStep(frameDt)')
		expect(RACING_CLIENT_JS).toContain('rx-chal-btn')
		expect(RACING_CLIENT_JS).toContain('function rxChalPre(')
		expect(RACING_CLIENT_JS).toContain('function rxReplayAudio(')
		expect(RACING_CLIENT_JS).toContain('function* rxBuildShots(st)')
		expect(RACING_CLIENT_JS).toContain('body.rx-fit')
		// 重播鏡頭自持 FOV；背景建機位時不得觸發自動降畫質；倒數從 3 開始
		expect(RACING_CLIENT_JS).toContain('camera.fov = rp.fov')
		expect(RACING_CLIENT_JS).toContain('if (rp.gen) resetFpsSampling(')
		expect(RACING_CLIENT_JS).toContain('Math.min(3, Math.ceil(c.cd))')
		// 輪胎聲只用噪聲（無方波哨音）；山脊寬度受限；起跑區結構沿賽道彎曲；全線觀眾
		expect(RACING_CLIENT_JS).not.toContain('sqOsc')
		expect(RACING_CLIENT_JS).toContain('ridgeRoom(samplePts, sampleRights, SAMPLES, halfW, 85)')
		expect(RACING_CLIENT_JS).toContain(
			'bendStraightGroup(straightGroup, curve, 0.006, worldLength)',
		)
		expect(RACING_CLIENT_JS).toContain('addSpectators({')
		// 斜張橋索錨沿彎道；實體維修區；攝影記者；假光照材質與人形材質各有獨立 program 鍵
		expect(RACING_CLIENT_JS).toContain('buildCableBridge(curve, worldLength, halfW, 0.365)')
		expect(RACING_CLIENT_JS).toContain('buildPitComplex(straightGroup, halfW, theme)')
		expect(RACING_CLIENT_JS).toContain('makePersonGeo(false, true)')
		expect(RACING_CLIENT_JS).toContain("m.customProgramCacheKey = () => 'person'")
		// 獎牌時間遞增，且銀／銅與金維持同一公式（1.06／1.15／1.30）
		const medals = [...RACING_CLIENT_JS.matchAll(/medals: \[(\d+), (\d+), (\d+)\]/g)].map((m) =>
			m.slice(1).map(Number),
		)
		expect(medals).toHaveLength(6)
		for (const [g, sv, b] of medals) {
			expect(sv! / g!).toBeCloseTo(1.15 / 1.06, 2)
			expect(b! / g!).toBeCloseTo(1.3 / 1.06, 2)
		}
	})

	it('locks startRace during active races and queues mid-race joiners for the next round', () => {
		const room = newRaceRoom()
		joinRaceRoom(room, { uid: 'u1', name: '先鋒' }, 1000)
		expect(startRace(room, { uid: 'u1', name: '先鋒' }, 1000)).toBe(true)
		expect(room.status).toBe('countdown')
		const round1 = room.round

		// 比賽倒數或進行中不得重新開賽覆蓋
		expect(startRace(room, { uid: 'u2', name: '晚來' }, 1500)).toBe(false)
		expect(room.round).toBe(round1)

		// 中途加入自動預約下一局，不插進當下比賽名單
		expect(joinRaceRoom(room, { uid: 'u2', name: '晚來' }, 2000)).toBe(true)
		expect(room.players.u2).toBeUndefined()
		expect(room.queuedPlayers?.u2?.name).toBe('晚來')

		advanceRaceClock(room, room.startedAt + 100)
		expect(room.status).toBe('racing')
		expect(startRace(room, { uid: 'u2', name: '晚來' }, room.startedAt + 200)).toBe(false)

		// 回到大廳後，預約玩家自動升格進入下一局
		resetRaceToLobby(room)
		expect(room.players.u2?.name).toBe('晚來')
		expect(Object.keys(room.queuedPlayers ?? {})).toHaveLength(0)

		// 切離遊戲分頁時自動退出起跑線／預約席位
		const html = renderArcadeHtml()
		expect(html).toContain("prevTab === 'race' && t !== 'race'")
		expect(html).toContain("post('race/leave')")
	})
})
