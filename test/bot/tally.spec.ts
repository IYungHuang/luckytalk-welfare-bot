import { beforeEach, describe, expect, it } from 'vitest'
import { Store, type PollRow } from '../../src/bot/store'
import { VoteService } from '../../src/bot/tally'

let store: Store
let votes: VoteService

function poll(multi = false): PollRow {
	return store.createPoll({
		commandInteractionId: `cmd-${Math.random()}`,
		roomId: 1,
		threadRootId: null,
		creatorUid: 'u1',
		title: '午餐',
		multi,
		options: ['便當', '麵', '飯'],
	})
}
const counts = (p: PollRow) =>
	Object.fromEntries(votes.tally(p.id).options.map((o) => [o.label, o.count]))

beforeEach(() => {
	store = new Store(':memory:')
	votes = new VoteService(store)
})

describe('計票', () => {
	it('單選：每人一票', () => {
		const p = poll()
		expect(votes.castVote(p, 'u1', ['o0'], 'i1').status).toBe('recorded')
		expect(votes.castVote(p, 'u2', ['o1'], 'i2').status).toBe('recorded')
		expect(counts(p)).toEqual({ 便當: 1, 麵: 1, 飯: 0 })
		expect(votes.tally(p.id).voters).toBe(2)
	})

	it('同一人重送＝改票：舊選項扣回', () => {
		const p = poll()
		votes.castVote(p, 'u1', ['o0'], 'i1')
		votes.castVote(p, 'u1', ['o2'], 'i2')
		expect(counts(p)).toEqual({ 便當: 0, 麵: 0, 飯: 1 })
		expect(votes.tally(p.id).voters).toBe(1)
	})

	it('同一 interactionId 重送只算一次（§1.3 Q7 至少一次）', () => {
		const p = poll()
		expect(votes.castVote(p, 'u1', ['o0'], 'i1').status).toBe('recorded')
		votes.castVote(p, 'u1', ['o1'], 'i2')
		// i1 晚到重送：不能把已改成「麵」的票改回「便當」
		expect(votes.castVote(p, 'u1', ['o0'], 'i1').status).toBe('duplicate')
		expect(counts(p)).toEqual({ 便當: 0, 麵: 1, 飯: 0 })
	})

	it('複選：一人可投多項，改票整組取代', () => {
		const p = poll(true)
		votes.castVote(p, 'u1', ['o0', 'o1'], 'i1')
		votes.castVote(p, 'u2', ['o1'], 'i2')
		expect(counts(p)).toEqual({ 便當: 1, 麵: 2, 飯: 0 })
		expect(votes.tally(p.id).voters).toBe(2)
		votes.castVote(p, 'u1', ['o2'], 'i3')
		expect(counts(p)).toEqual({ 便當: 0, 麵: 1, 飯: 1 })
	})

	it.each([
		['單選卻送兩項', false, ['o0', 'o1']],
		['空陣列', false, []],
		['不存在的選項', true, ['o9']],
		['重複值', true, ['o0', 'o0']],
	])('%s → invalid，不記票也不佔用 interactionId', (_n, multi, values) => {
		const p = poll(multi)
		expect(votes.castVote(p, 'u1', values, 'i1').status).toBe('invalid')
		expect(votes.tally(p.id).voters).toBe(0)
		expect(votes.castVote(p, 'u1', ['o0'], 'i1').status).toBe('recorded')
	})

	it('非發起人不能結束', () => {
		const p = poll()
		expect(votes.endPoll(p, 'u2', 'e1').status).toBe('notCreator')
		expect(store.getPoll(p.id)!.closed).toBe(false)
	})

	it('發起人結束後不再收票；重複結束回 alreadyClosed', () => {
		const p = poll()
		votes.castVote(p, 'u2', ['o0'], 'i1')
		expect(votes.endPoll(p, 'u1', 'e1').status).toBe('ended')
		expect(votes.castVote(p, 'u3', ['o1'], 'i2').status).toBe('closed')
		expect(votes.endPoll(p, 'u1', 'e2').status).toBe('alreadyClosed')
		expect(counts(p)).toEqual({ 便當: 1, 麵: 0, 飯: 0 })
	})

	it('同一個指令重送不會建第二個投票', () => {
		const spec = {
			commandInteractionId: 'same',
			roomId: 1,
			threadRootId: null,
			creatorUid: 'u1',
			title: 't',
			multi: false,
			options: ['a', 'b'],
		}
		expect(store.createPoll(spec).id).toBe(store.createPoll(spec).id)
	})
})
