import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import vm from 'node:vm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { handleArcadeRequest, renderArcadeHtml } from '../../src/cli/h5-arcade.js'
import { BGM_JS } from '../../src/cli/h5-bgm.js'

function harness() {
	let soundOn = true
	let blocked = false
	const events = new Map<string, () => void>()
	const made: FakeAudio[] = []
	class FakeAudio {
		src = ''
		loop = false
		paused = true
		currentTime = 0
		onended: (() => void) | null = null
		play() {
			if (blocked) return Promise.reject(new Error('NotAllowedError'))
			this.paused = false
			return Promise.resolve()
		}
		pause() {
			this.paused = true
		}
	}
	const doc = {
		hidden: false,
		addEventListener: (type: string, fn: () => void) => events.set(type, fn),
	}
	const create = vm.runInNewContext(`${BGM_JS}; createBgm`)
	const bgm = create(
		() => {
			const a = new FakeAudio()
			made.push(a)
			return a
		},
		() => soundOn,
		doc,
	)
	return {
		bgm,
		made,
		doc,
		fire: (type: string) => events.get(type)?.(),
		setSound: (on: boolean) => {
			soundOn = on
			bgm.sync()
		},
		setBlocked: (b: boolean) => (blocked = b),
		track: () => made[0]?.src.match(/bgm\/(\w+)/)?.[1],
		playing: () => made[0]?.paused === false,
	}
}

describe('arcade bgm player', () => {
	it('alternates the two island tracks', () => {
		const h = harness()
		h.bgm.setTab('island')
		expect(h.track()).toBe('island_1')
		h.made[0]!.onended!()
		expect(h.track()).toBe('island_2')
		h.made[0]!.onended!()
		expect(h.track()).toBe('island_1')
		expect(h.made).toHaveLength(1)
	})

	it('plays the other island track each time you come back', () => {
		const h = harness()
		h.bgm.setTab('island')
		expect(h.track()).toBe('island_1')
		h.bgm.setTab('aquarium')
		h.bgm.setTab('island')
		expect(h.track()).toBe('island_2')
		h.bgm.setTab('island')
		expect(h.track()).toBe('island_2')
		h.bgm.setTab('boss')
		h.bgm.setTab('tetris')
		h.bgm.setTab('island')
		expect(h.track()).toBe('island_1')
	})

	it('loops the aquarium track and stops on other tabs', () => {
		const h = harness()
		h.bgm.setTab('aquarium')
		expect(h.track()).toBe('aquarium')
		expect(h.made[0]!.loop).toBe(true)
		h.bgm.setTab('tetris')
		expect(h.playing()).toBe(false)
		h.bgm.setTab('island')
		expect(h.track()).toBe('island_1')
		expect(h.made[0]!.loop).toBe(false)
	})

	it('loops the battle track in the boss fight', () => {
		const h = harness()
		h.bgm.setTab('island')
		h.bgm.setTab('boss')
		expect(h.track()).toBe('boss')
		expect(h.made[0]!.loop).toBe(true)
		expect(h.playing()).toBe(true)
	})

	it('follows the global mute and downloads nothing while muted', () => {
		const h = harness()
		h.setSound(false)
		h.bgm.setTab('island')
		expect(h.made).toHaveLength(0)
		h.setSound(true)
		expect(h.playing()).toBe(true)
		h.setSound(false)
		expect(h.playing()).toBe(false)
	})

	it('retries after autoplay is blocked, on the first gesture', async () => {
		const h = harness()
		h.setBlocked(true)
		h.bgm.setTab('island')
		await Promise.resolve()
		expect(h.playing()).toBe(false)
		h.setBlocked(false)
		h.fire('pointerdown')
		expect(h.playing()).toBe(true)
	})

	it('pauses while the page is hidden and resumes after', () => {
		const h = harness()
		h.bgm.setTab('island')
		h.doc.hidden = true
		h.fire('visibilitychange')
		expect(h.playing()).toBe(false)
		h.doc.hidden = false
		h.fire('visibilitychange')
		expect(h.playing()).toBe(true)
	})

	it('is wired into the arcade page', () => {
		const html = renderArcadeHtml()
		expect(html).toContain('function createBgm')
		expect(html).toContain('bgm.setTab(t)')
	})
})

describe('bgm assets', () => {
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
		base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/arcade/assets/bgm/`
	})
	afterAll(() => {
		server.close()
	})

	it('serves the four tracks and nothing else', async () => {
		for (const name of ['island_1', 'island_2', 'aquarium', 'boss']) {
			const res = await fetch(base + name)
			expect(res.status).toBe(200)
			expect(res.headers.get('content-type')).toBe('audio/mp4')
			expect(res.headers.get('accept-ranges')).toBe('bytes')
		}
		expect((await fetch(base + 'home')).status).toBe(404)
	})

	it('answers byte ranges, which iOS media playback needs', async () => {
		const full = Buffer.from(await (await fetch(base + 'aquarium')).arrayBuffer())
		const size = full.length
		const cases: Array<[string, number, number]> = [
			['bytes=0-1', 0, 1],
			['bytes=100-', 100, size - 1],
			['bytes=-50', size - 50, size - 1],
			[`bytes=10-${size + 99}`, 10, size - 1],
		]
		for (const [range, start, end] of cases) {
			const res = await fetch(base + 'aquarium', { headers: { Range: range } })
			expect(res.status).toBe(206)
			expect(res.headers.get('content-range')).toBe(`bytes ${start}-${end}/${size}`)
			const body = Buffer.from(await res.arrayBuffer())
			expect(body.equals(full.subarray(start, end + 1))).toBe(true)
		}
		const bad = await fetch(base + 'aquarium', { headers: { Range: `bytes=${size}-` } })
		expect(bad.status).toBe(416)
		expect(bad.headers.get('content-range')).toBe(`bytes */${size}`)
	})
})
