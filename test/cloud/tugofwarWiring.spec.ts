import { describe, expect, it } from 'vitest'
import {
	joinTugRoom,
	newTugRoom,
	startTugMatch,
	submitTugBeat,
	tugTick,
	TUG_TURN_WINDOW_MS,
} from '../../src/cloud/tugofwar.js'
import { TUG_CLIENT_JS } from '../../src/cli/h5-tugofwar-client.js'
import { BOSS_CLIENT_JS } from '../../src/cli/h5-boss-client.js'

describe('tugofwar & boss wiring', () => {
	it('client bundles are valid non-empty JS without unescaped template literals', () => {
		expect(TUG_CLIENT_JS).toContain('__TUG_DEBUG__')
		expect(TUG_CLIENT_JS).toContain('tug-3d-on')
		expect(TUG_CLIENT_JS).toContain('PMREMGenerator')
		expect(BOSS_CLIENT_JS).toContain('__BOSS_DEBUG__')
		expect(BOSS_CLIENT_JS).toContain('boss-3d-on')
		expect(BOSS_CLIENT_JS).toContain('PMREMGenerator')
		// 確認 String.raw 內沒有誤留語法錯誤
		expect(() => new Function(TUG_CLIENT_JS)).not.toThrow()
		expect(() => new Function(BOSS_CLIENT_JS)).not.toThrow()
	})

	it('wires two players lock-in and timeout through room state', () => {
		const room = newTugRoom()
		joinTugRoom(room, { uid: 'u1', name: '玩家一' }, 100)
		joinTugRoom(room, { uid: 'u2', name: '玩家二' }, 100)
		expect(startTugMatch(room, { uid: 'u1', name: '玩家一' }, 200)).toBe(true)

		expect(submitTugBeat(room, 'u1', { card: 'steady', focus: 1 }, 300).resolved).toBe(false)
		expect(room.pending?.a).toEqual({ card: 'steady', focus: 1 })
		expect(submitTugBeat(room, 'u2', { card: 'power', focus: 2 }, 350).resolved).toBe(true)
		expect(room.lastRecord?.a.card).toBe('steady')
		expect(room.lastRecord?.b.card).toBe('power')

		// 只鎖一人時超時仍會結算
		submitTugBeat(room, 'u1', { card: 'charge', focus: 0 }, 400)
		expect(tugTick(room, 400 + TUG_TURN_WINDOW_MS + 10)).toBe(true)
		expect(room.round.turnIndex).toBe(2)
	})
})
