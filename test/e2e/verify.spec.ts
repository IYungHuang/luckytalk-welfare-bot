import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { startBot, type RunningBot } from '../../src/bot/main'
import { runSmoke } from '../../src/cli/smoke'
import { Code } from '../../src/contract/types'
import { systemClock } from '../../src/fake-backend/clock'
import { BOT_ID, BOT_TOKEN, ROOM, startHarness, type Harness } from '../helpers'

const waitFor = async <T>(fn: () => Promise<T | undefined>, timeoutMs = 4000): Promise<T> => {
	const deadline = Date.now() + timeoutMs
	while (Date.now() < deadline) {
		const v = await fn()
		if (v !== undefined) return v
		await new Promise((r) => setTimeout(r, 20))
	}
	throw new Error('waitFor timeout')
}

describe('端對端：v0.11.0 驗證 BOT 指令、訊息診斷與 CLI 冒煙', () => {
	let h: Harness
	let bot: RunningBot | undefined
	let tmpDir: string | undefined

	afterEach(async () => {
		await bot?.stop()
		await h?.fb.close()
		if (tmpDir) rmSync(tmpDir, { recursive: true, force: true })
	})

	it('涵蓋 /ping、/md、/buttons、/card、/form（含 checklist=[]）、/file、/ephemeral、/ops、/selftest 與 message 診斷', async () => {
		h = await startHarness({ clock: systemClock() })
		await h.test('POST', '/__test/bots', {
			botId: BOT_ID,
			uid: 'bot-vote',
			token: BOT_TOKEN,
			owner: 'u1',
			webAppDomains: ['h5.localtest.me'],
		})
		tmpDir = mkdtempSync(join(tmpdir(), 'lt-verify-'))
		bot = await startBot(
			{
				baseUrl: h.fb.url,
				token: BOT_TOKEN,
				dbPath: join(tmpDir, 'verify.db'),
				h5Url: 'https://h5.localtest.me:8443/',
			},
			{ pollTimeoutSec: 1 },
		)

		const invoke = async (command: string, args?: string) => {
			const r = await h.user('u1', '/api/bot/command/invoke', {
				roomId: String(ROOM),
				botId: String(BOT_ID),
				command,
				...(args ? { args } : {}),
			})
			expect(r.body.code).toBe(Code.OK)
			const id = r.body.data.interactionId as string
			await waitFor(async () => {
				const res = await h.test('GET', '/__test/results?uid=u1')
				return res.body.data.find((x: { interactionId: string }) => x.interactionId === id)
			})
		}

		for (const cmd of [
			'ping',
			'md',
			'buttons',
			'card',
			'form',
			'h5',
			'file',
			'ephemeral',
			'ops',
			'selftest',
		]) {
			await invoke(cmd)
		}
		await bot.idle()

		const msgsRes = await h.test('GET', `/__test/rooms/${ROOM}/messages`)
		const msgs = msgsRes.body.data as Array<{
			messageId: number
			content: string | null
			botCard?: { kind?: string } | null
			components?: Array<{ id: string; kind: string }> | null
		}>
		expect(msgs.some((m) => m.botCard?.kind === 'generic')).toBe(true)

		// 找到 /form 產生的訊息並觸發 formButton 與 checklist (包含 values: [])
		const formMsg = msgs.find((m) => m.components?.some((c) => c.id === 'v_form'))
		expect(formMsg).toBeDefined()
		const fPress = await h.user('u1', '/api/bot/interaction/press', {
			roomId: String(ROOM),
			messageId: String(formMsg!.messageId),
			buttonId: 'v_form',
			formValues: JSON.stringify({ note: 'ok', env: 'dev' }),
		})
		expect(fPress.body.code).toBe(Code.OK)

		const cPress = await h.user('u1', '/api/bot/interaction/press', {
			roomId: String(ROOM),
			messageId: String(formMsg!.messageId),
			buttonId: 'v_check',
			values: JSON.stringify([]),
		})
		expect(cPress.body.code).toBe(Code.OK)

		// 注入一則帶檔案的 mention 訊息，驗證 BOT 下載並回覆診斷
		await h.test('POST', '/__test/rooms/message', {
			roomId: ROOM,
			botId: BOT_ID,
			sendUid: 'u2',
			trigger: 'mention',
			botStreak: 1,
			content: '@bot-vote check file',
			fileName: 'diag.txt',
			mimeType: 'text/plain',
			fileBase64: Buffer.from('diagnostic-payload', 'utf8').toString('base64'),
		})
		await waitFor(async () => {
			const res = await h.test('GET', `/__test/rooms/${ROOM}/messages`)
			const hit = res.body.data.find((m: { content?: string | null }) =>
				m.content?.includes('下載成功 18 bytes'),
			)
			return hit
		})
		await bot.idle()

		// 跑 CLI 冒煙腳本
		const report = await runSmoke({
			baseUrl: h.fb.url,
			token: BOT_TOKEN,
			roomId: ROOM,
			targetUid: 'u1',
			h5Url: 'https://h5.localtest.me:8443/',
			log: () => {},
		})
		expect(report.ok).toBe(true)
		expect(report.items.some((i) => i.status === 'FAIL')).toBe(false)
	}, 15000)
})
