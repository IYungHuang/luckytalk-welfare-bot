import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { offsetKeyFor, runPoller } from '../../src/bot/poller'
import { Store } from '../../src/bot/store'
import type { ApiClient } from '../../src/bot/apiClient'
import type { Update } from '../../src/contract/types'

let dir: string
let store: Store
beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), 'poller-'))
	store = new Store(join(dir, 'p.db'))
})
afterEach(() => {
	store.close()
	rmSync(dir, { recursive: true, force: true })
})

const upd = (updateId: number) =>
	({ updateId, kind: 'message_withdrawn', roomId: 1, messageId: 1 }) as Update

// 回一批 update 之後中止迴圈，記下每次要求的 offset
function fakeApi(batch: Update[], ac: AbortController) {
	const asked: Array<number | undefined> = []
	let n = 0
	const api = {
		async getUpdates(offset: number | undefined) {
			asked.push(offset)
			if (n++ > 0) ac.abort()
			return { code: 1, data: n === 1 ? batch : [] }
		},
	} as unknown as ApiClient
	return { api, asked }
}

describe('runPoller 進度依後端與 BOT 分開存', () => {
	it('另一個後端留下的大進度不會讓新後端的 update 被略過', async () => {
		store.setMeta(offsetKeyFor('http://fake:8787', 'fake-token'), '1796218124072')
		const ac = new AbortController()
		const { api, asked } = fakeApi([upd(3)], ac)
		const seen: number[] = []
		await runPoller({
			api,
			store,
			signal: ac.signal,
			sleep: async () => {},
			offsetKey: offsetKeyFor('https://real.example.com', 'real-token'),
			handle: async (u) => {
				seen.push(u.updateId)
			},
		})
		expect(asked[0]).toBeUndefined()
		expect(seen).toEqual([3])
		expect(store.getMeta(offsetKeyFor('https://real.example.com', 'real-token'))).toBe('4')
		expect(store.getMeta(offsetKeyFor('http://fake:8787', 'fake-token'))).toBe('1796218124072')
	})

	it('同一個後端與 token 重啟時接著上次的進度', async () => {
		const key = offsetKeyFor('https://real.example.com', 'real-token')
		store.setMeta(key, '10')
		const ac = new AbortController()
		const { api, asked } = fakeApi([upd(9), upd(10)], ac)
		const seen: number[] = []
		await runPoller({
			api,
			store,
			signal: ac.signal,
			sleep: async () => {},
			offsetKey: key,
			handle: async (u) => {
				seen.push(u.updateId)
			},
		})
		expect(asked[0]).toBe(10)
		expect(seen).toEqual([10])
	})

	it('key 不含 token 明文', () => {
		expect(offsetKeyFor('https://real.example.com', 'secret-token-123')).not.toContain(
			'secret-token-123',
		)
	})
})
