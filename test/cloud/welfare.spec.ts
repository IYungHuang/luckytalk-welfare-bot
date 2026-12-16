import { describe, expect, it } from 'vitest'
import { MemoryKvBackend } from '../../src/cloud/kvBackend'
import { LeaderboardStore } from '../../src/cloud/leaderboard'
import {
	drawMultipleItems,
	formatOrderShare,
	formatTeamsShare,
	newOrderState,
	newTeamState,
	parseMenuLines,
	shuffleIntoGroups,
	summarizeByPerson,
	summarizeForShop,
} from '../../src/cloud/welfare'

describe('Welfare toolkit (團購 / 抽獎 / 分組 / 賽季結算)', () => {
	it('parses menu lines and summarizes shop & personal billing accurately', () => {
		const menu = parseMenuLines('珍珠奶茶 60\n四季春 $35\n排骨便當 - 110元\n免費開水')
		expect(menu).toEqual([
			{ id: 'm1', name: '珍珠奶茶', price: 60 },
			{ id: 'm2', name: '四季春', price: 35 },
			{ id: 'm3', name: '排骨便當', price: 110 },
			{ id: 'm4', name: '免費開水', price: 0 },
		])

		const order = newOrderState('五十嵐')
		order.menu = menu
		order.entries = [
			{
				id: 'e1',
				uid: 'u1',
				name: 'Alice',
				itemId: 'm1',
				itemName: '珍珠奶茶',
				price: 60,
				note: '微糖去冰',
				qty: 1,
				paid: true,
				at: 1,
			},
			{
				id: 'e2',
				uid: 'u2',
				name: 'Bob',
				itemId: 'm1',
				itemName: '珍珠奶茶',
				price: 60,
				note: '微糖去冰',
				qty: 2,
				paid: false,
				at: 2,
			},
			{
				id: 'e3',
				uid: 'u1',
				name: 'Alice',
				itemId: 'm2',
				itemName: '四季春',
				price: 35,
				note: '無糖',
				qty: 1,
				paid: true,
				at: 3,
			},
		]

		const shop = summarizeForShop(order.entries)
		expect(shop.totalQty).toBe(4)
		expect(shop.totalAmount).toBe(215)
		expect(shop.rows).toHaveLength(2)

		const bill = summarizeByPerson(order.entries)
		expect(bill.paidCount).toBe(1)
		expect(bill.unpaidAmount).toBe(120)
		expect(bill.totalAmount).toBe(215)

		expect(formatOrderShare(order, 'shop')).toContain('珍珠奶茶（微糖去冰） × 3')
		expect(formatOrderShare(order, 'billing')).toContain('待收 $120')
	})

	it('draws multiple unique winners without replacement when noRepeat is enabled', () => {
		const { picked, remaining } = drawMultipleItems(['A', 'B', 'C', 'D', 'E'], 3, true)
		expect(picked).toHaveLength(3)
		expect(new Set(picked).size).toBe(3)
		expect(remaining).toHaveLength(2)
		for (const p of picked) expect(remaining).not.toContain(p)
	})

	it('shuffles members into balanced groups', () => {
		const groups = shuffleIntoGroups(['A', 'B', 'C', 'D', 'E', 'F', 'G'], 3)
		expect(groups).toHaveLength(3)
		expect(groups.map((g) => g.length).sort()).toEqual([2, 2, 3])
		expect(groups.flat().sort()).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G'])

		const team = newTeamState()
		team.groups = groups
		expect(formatTeamsShare(team)).toContain('共 3 組')

		const bySize = shuffleIntoGroups(['A', 'B', 'C', 'D', 'E', 'F', 'G'], 3, 'bySize')
		expect(bySize).toHaveLength(3)
		expect(bySize.flat().sort()).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G'])
	})

	it('includes extraPrice (toppings) in shop and personal billing totals', () => {
		const order = newOrderState('五十嵐')
		order.payInfo = 'Line Pay'
		order.entries = [
			{
				id: 'e1',
				uid: 'u1',
				name: 'Alice',
				itemId: 'm1',
				itemName: '珍珠奶茶',
				price: 60,
				extraPrice: 10,
				note: '微糖去冰 加珍珠',
				qty: 2,
				paid: false,
				at: 1,
			},
		]
		const shop = summarizeForShop(order.entries)
		expect(shop.totalAmount).toBe(140)
		const bill = summarizeByPerson(order.entries)
		expect(bill.unpaidAmount).toBe(140)
		expect(formatOrderShare(order, 'billing')).toContain('Line Pay')
		expect(formatOrderShare(order, 'billing')).toContain('+$10')
	})

	it('archives season champions and resets leaderboard on resetSeason', async () => {
		const backend = new MemoryKvBackend()
		const lb = new LeaderboardStore()
		await lb.init(backend)

		lb.recordMatch([100], {
			game: 'ttt',
			winner: { uid: 'u1', name: 'Alice' },
			loser: { uid: 'u2', name: 'Bob' },
			draw: false,
			summary: 'Alice 勝 Bob',
		})
		lb.recordTetris([100], { uid: 'u2', name: 'Bob' }, 2500, 12)

		const archived = lb.resetSeason('100', 'Owner')
		await lb.flush()

		expect(archived.season).toBe(1)
		expect(archived.topOverall[0]).toEqual({ name: 'Alice', totalWins: 1 })
		expect(archived.topTetris[0]).toEqual({ name: 'Bob', tetrisBestScore: 2500 })

		const view = lb.getRoomView('100')
		expect(view.season).toBe(2)
		expect(view.overall).toHaveLength(0)
		expect(view.seasonHistory).toHaveLength(1)
	})
})
