import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import vm from 'node:vm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { handleArcadeRequest } from '../../src/cli/h5-arcade.js'
import { BOSS_CLIENT_JS } from '../../src/cli/h5-boss-client.js'
import { BOSS_SFX_JS } from '../../src/cli/h5-boss-sfx.js'

type Layer = { pick: string; n: number; gain: number; at?: number }
const BossSfx = vm.runInNewContext(`${BOSS_SFX_JS}; BossSfx`)
const recipes = BossSfx.RECIPES as Record<string, Layer[]>
const files = () =>
	Object.values(recipes)
		.flat()
		.flatMap((l) => Array.from({ length: l.n }, (_, i) => `${l.pick}_${i + 1}.wav`))

function harness(opts: { fail?: boolean } = {}) {
	let on = true
	let time = 0
	const started: string[] = []
	const fetched: string[] = []
	const node = () => ({ connect: () => {}, gain: { value: 1 } })
	const ctx = {
		get currentTime() {
			return time
		},
		destination: {},
		createGain: node,
		createDynamicsCompressor: node,
		createBufferSource: () => {
			const s = {
				buffer: '',
				playbackRate: { value: 1 },
				connect: () => {},
				start: () => started.push(s.buffer),
			}
			return s
		},
		decodeAudioData: (data: string, ok: (b: string) => void) => ok(data),
	}
	const bank = BossSfx.create({
		getCtx: () => ctx,
		enabled: () => on,
		fetch: (url: string) => {
			const name = url.split('/').pop()!.split('?')[0]!
			fetched.push(name)
			return Promise.resolve({ ok: !opts.fail, arrayBuffer: () => Promise.resolve(name) })
		},
		random: () => 0,
	})
	return {
		bank,
		started,
		fetched,
		mute: () => (on = false),
		tick: (s: number) => (time += s),
	}
}
const settle = () => new Promise((r) => setTimeout(r, 0))

describe('boss sample mixer', () => {
	it('falls back until loaded, then layers several samples', async () => {
		const h = harness()
		expect(h.bank.play('parry')).toBe(false)
		await settle()
		h.tick(1)
		expect(h.bank.play('parry')).toBe(true)
		expect(h.started).toHaveLength(recipes.parry!.length)
		expect(h.started.length).toBeGreaterThan(1)
	})

	it('never repeats the same variant twice in a row', async () => {
		const h = harness()
		await h.bank.load()
		h.bank.play('parry')
		const first = h.started.splice(0)
		h.tick(1)
		h.bank.play('parry')
		expect(h.started[0]).not.toBe(first[0])
	})

	it('drops a duplicate fired within 40ms but still reports it handled', async () => {
		const h = harness()
		await h.bank.load()
		h.bank.play('slam')
		const n = h.started.length
		h.tick(0.01)
		expect(h.bank.play('slam')).toBe(true)
		expect(h.started).toHaveLength(n)
	})

	it('downloads nothing while muted', () => {
		const h = harness()
		h.mute()
		expect(h.bank.play('parry')).toBe(true)
		expect(h.fetched).toHaveLength(0)
	})

	it('keeps the synth fallback when a sample cannot be fetched', async () => {
		const h = harness({ fail: true })
		await h.bank.load()
		expect(h.bank.play('parry')).toBe(false)
	})

	it('has every referenced file on disk', () => {
		for (const f of files())
			expect(existsSync(new URL(`../../assets/sfx/${f}`, import.meta.url)), f).toBe(true)
	})

	it('leaves the concatenated boss bundle runnable', async () => {
		// 語法檢查抓不到「少分號讓下一段變成呼叫」，要實際執行
		await expect(
			Promise.resolve(vm.runInNewContext(BOSS_CLIENT_JS, { window: {} })),
		).resolves.toBeUndefined()
	})

	it('is wired into the boss client, leaving the defence cues synthesised', () => {
		expect(BOSS_CLIENT_JS).toContain('BossSfx.create')
		expect(recipes.windup).toBeUndefined()
		expect(recipes.gleam).toBeUndefined()
		expect(() => new Function(BOSS_CLIENT_JS)).not.toThrow()
	})
})

describe('sfx assets', () => {
	const server = createServer((req, res) => {
		const url = new URL(req.url || '/', 'http://local')
		const ctx = {
			token: 'test-token',
			botApiBase: '',
			readBody: async () => Buffer.alloc(0),
			json: () => {},
		}
		void handleArcadeRequest(req, res, url, ctx).then((handled) => {
			if (!handled) res.writeHead(404).end()
		})
	})
	let base = ''
	beforeAll(async () => {
		await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
		base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/arcade/assets/sfx/`
	})
	afterAll(() => {
		server.close()
	})

	it('serves every sample as wav and rejects other names', async () => {
		for (const f of new Set(files())) {
			const res = await fetch(base + f)
			expect(res.status, f).toBe(200)
			expect(res.headers.get('content-type')).toBe('audio/wav')
			await res.arrayBuffer()
		}
		expect((await fetch(base + 'nothing_1.wav')).status).toBe(404)
		expect((await fetch(base + 'ATTRIBUTION.md')).status).toBe(404)
	})
})
