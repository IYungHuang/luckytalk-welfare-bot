import { manualClock, type Clock } from '../src/fake-backend/clock'
import { startFakeBackend, type FakeBackend } from '../src/fake-backend/server'

export const BOT_TOKEN = 'ltbot-test-token'
export const BOT_ID = 7
export const BOT_UID = 'bot-vote'
export const ROOM = 100

export interface Harness {
	fb: FakeBackend
	/** BOT 端點（帶 Authorization） */
	bot(method: string, path: string, body?: unknown): Promise<Res>
	/** 使用者端點（form-urlencoded，x-test-uid） */
	user(uid: string, path: string, form: Record<string, string>): Promise<Res>
	test(method: string, path: string, body?: unknown): Promise<Res>
}

export interface Res {
	status: number
	headers: Headers
	body: any
}

async function call(url: string, init: RequestInit): Promise<Res> {
	const r = await fetch(url, init)
	const text = await r.text()
	return { status: r.status, headers: r.headers, body: text ? JSON.parse(text) : undefined }
}

export async function startHarness(
	opts: { clock?: Clock; members?: string[] } = {},
): Promise<Harness> {
	const fb = await startFakeBackend({ clock: opts.clock ?? manualClock() })
	const h: Harness = {
		fb,
		bot: (method, path, body) =>
			call(fb.url + path, {
				method,
				headers: { Authorization: `Bot ${BOT_TOKEN}`, 'Content-Type': 'application/json' },
				body: body === undefined ? undefined : JSON.stringify(body),
			}),
		user: (uid, path, form) =>
			call(fb.url + path, {
				method: 'POST',
				headers: { 'x-test-uid': uid, 'Content-Type': 'application/x-www-form-urlencoded' },
				body: new URLSearchParams(form).toString(),
			}),
		test: (method, path, body) =>
			call(fb.url + path, {
				method,
				headers: { 'Content-Type': 'application/json' },
				body: body === undefined ? undefined : JSON.stringify(body),
			}),
	}
	await h.test('POST', '/__test/bots', { botId: BOT_ID, uid: BOT_UID, token: BOT_TOKEN })
	await h.test('POST', '/__test/rooms', {
		roomId: ROOM,
		members: opts.members ?? ['u1', 'u2', 'u3'],
		bots: [BOT_ID],
		threads: ['t-1'],
	})
	return h
}

let seq = 0
export const cid = () => `c${++seq}`
