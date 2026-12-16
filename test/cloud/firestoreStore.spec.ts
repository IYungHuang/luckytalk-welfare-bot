import { describe, expect, it } from 'vitest'
import { VoteService } from '../../src/bot/tally'
import { FirestoreBackedStore } from '../../src/cloud/firestoreStore'
import { MemoryKvBackend } from '../../src/cloud/kvBackend'

describe('FirestoreBackedStore', () => {
	it('persists polls, votes, deduplication, and meta across cold restarts', async () => {
		const backend = new MemoryKvBackend()

		// 實例 1：建立投票、投票、寫入 webhookLastUpdateId 並 flush
		const s1 = new FirestoreBackedStore(backend, () => {})
		await s1.hydrate()
		const votes1 = new VoteService(s1)

		const poll = s1.createPoll({
			commandInteractionId: 'cmd-1',
			roomId: 100,
			threadRootId: null,
			creatorUid: 'u1',
			title: '午餐吃什麼',
			multi: false,
			options: ['拉麵', '壽司'],
			memberCount: 5,
		})
		s1.setMessageId(poll.id, 9001)
		const r1 = votes1.castVote(poll, 'u2', ['o0'], 'int-1')
		expect(r1.status).toBe('recorded')
		s1.setMeta('webhookLastUpdateId', '42')
		await s1.flush()
		s1.close()

		// 實例 2：模擬 Cloud Run 冷啟動，從同一份 Firestore 後端還原
		const s2 = new FirestoreBackedStore(backend, () => {})
		await s2.hydrate()
		const votes2 = new VoteService(s2)

		expect(s2.getMeta('webhookLastUpdateId')).toBe('42')
		const restored = s2.pollByMessage(100, 9001)
		expect(restored).toBeDefined()
		expect(restored!.title).toBe('午餐吃什麼')
		expect(restored!.memberCount).toBe(5)

		const tally = votes2.tally(restored!.id)
		expect(tally.voters).toBe(1)
		expect(tally.options).toEqual([
			{ value: 'o0', label: '拉麵', count: 1 },
			{ value: 'o1', label: '壽司', count: 0 },
		])

		// 舊的 interactionId 依然會被去重
		const dup = votes2.castVote(restored!, 'u2', ['o1'], 'int-1')
		expect(dup.status).toBe('duplicate')

		// 新建投票會正確遞增 ID，不會撞號
		const poll2 = s2.createPoll({
			commandInteractionId: 'cmd-2',
			roomId: 100,
			threadRootId: null,
			creatorUid: 'u1',
			title: '晚餐吃什麼',
			multi: false,
			options: ['火鍋', '便當'],
			memberCount: 5,
		})
		expect(poll2.id).toBeGreaterThan(restored!.id)

		s2.close()
	})

	it('recovers flushChain and retries dirty keys after a transient write error', async () => {
		const backend = new MemoryKvBackend()
		const origSet = backend.set.bind(backend)
		let failOnce = true
		backend.set = async (col, id, data) => {
			if (failOnce) {
				failOnce = false
				throw new Error('transient network error')
			}
			return origSet(col, id, data)
		}

		const s = new FirestoreBackedStore(backend, () => {})
		await s.hydrate()
		s.setMeta('webhookLastUpdateId', '99')

		await expect(s.flush()).rejects.toThrow('transient network error')
		// 下一次 flush 必須能正常重試並把剛剛失敗的 key 寫進去
		await s.flush()
		const saved = await backend.get<{ value: string }>('meta', 'webhookLastUpdateId')
		expect(saved?.value).toBe('99')
		s.close()
	})
})
