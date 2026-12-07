// CLI 自動冒煙測試：對真後端或假後端逐項驗證 v0.11.0 BOT 端點。
// 用法：BASE_URL=... BOT_TOKEN=... ROOM_ID=100 [TARGET_UID=u1] [H5_URL=https://...] pnpm smoke

import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { ApiClient } from '../bot/apiClient'
import { COMMAND_NAME } from '../bot/handlers'
import { SAMPLE_PNG, VERIFY_COMMANDS } from '../bot/verifyHandlers'
import { Code } from '../contract/types'

export interface SmokeOptions {
	baseUrl: string
	token: string
	roomId: number
	targetUid?: string
	h5Url?: string
	reactionEmoji?: string
	log?: (msg: string) => void
}

export interface SmokeItem {
	name: string
	status: 'PASS' | 'FAIL' | 'SKIP'
	detail: string
}

export interface SmokeReport {
	ok: boolean
	items: SmokeItem[]
}

export async function runSmoke(opts: SmokeOptions): Promise<SmokeReport> {
	const log = opts.log ?? ((m: string) => console.log(m))
	const api = new ApiClient(opts.baseUrl, opts.token)
	const emoji = opts.reactionEmoji ?? '👍'
	const items: SmokeItem[] = []

	const step = async (name: string, fn: () => Promise<string | { skip: string }>) => {
		try {
			const res = await fn()
			if (typeof res === 'string') {
				items.push({ name, status: 'PASS', detail: res })
				log(`[PASS] ${name}: ${res}`)
			} else {
				items.push({ name, status: 'SKIP', detail: res.skip })
				log(`[SKIP] ${name}: ${res.skip}`)
			}
		} catch (e) {
			const detail = e instanceof Error ? e.message : String(e)
			items.push({ name, status: 'FAIL', detail })
			log(`[FAIL] ${name}: ${detail}`)
		}
	}

	await step('commands/set', async () => {
		const r = await api.setCommands([
			{ name: COMMAND_NAME, description: '發起投票', argsHint: '標題 | 選項1 | 選項2 [--multi]' },
			...VERIFY_COMMANDS,
		])
		if (r.code !== 1) throw new Error(`code=${r.code}`)
		return `${r.data.commands.length} commands`
	})

	await step('typing', async () => {
		const r = await api.typing({ roomId: opts.roomId })
		if (r.code !== 1) throw new Error(`code=${r.code}`)
		return 'ok'
	})

	let plainMsgId = 0
	await step('send+dedup', async () => {
		const cid = `smoke-${randomUUID()}`
		const r1 = await api.send({ clientMsgId: cid, roomId: opts.roomId, content: 'smoke ping' })
		const r2 = await api.send({ clientMsgId: cid, roomId: opts.roomId, content: 'smoke ping' })
		if (r1.code !== 1 || r2.code !== 1) throw new Error(`r1=${r1.code} r2=${r2.code}`)
		if (r1.data.messageId !== r2.data.messageId) throw new Error('dedup mismatch')
		plainMsgId = r1.data.messageId
		return `msg=${plainMsgId}`
	})

	await step('send+markdown', async () => {
		const r = await api.send({
			clientMsgId: `smoke-md-${randomUUID()}`,
			roomId: opts.roomId,
			content:
				'**bold** *italic* ~~strike~~ `code` [link](https://example.org)\n> quote\n```\npre\n```',
			parseMode: 'markdown',
		})
		if (r.code !== 1) throw new Error(`code=${r.code}`)
		return `msg=${r.data.messageId}`
	})

	await step('send+genericCard', async () => {
		const imgId = await api.uploadFile(opts.roomId, 'smoke-dot.png', 'image/png', SAMPLE_PNG)
		const r = await api.send({
			clientMsgId: `smoke-card-${randomUUID()}`,
			roomId: opts.roomId,
			content: 'smoke generic card',
			botCard: {
				v: 1,
				kind: 'generic',
				title: 'Smoke Test Card',
				color: 'success',
				image: { uploadId: imgId, alt: 'dot' },
				table: { headers: ['Check', 'Result'], rows: [['Card', 'OK']] },
			},
		})
		if (r.code !== 1) throw new Error(`code=${r.code}`)
		return `msg=${r.data.messageId}`
	})

	await step('send+components', async () => {
		const r = await api.send({
			clientMsgId: `smoke-comp-${randomUUID()}`,
			roomId: opts.roomId,
			content: 'smoke components: 確認 / 開啟表單',
			buttons: [[{ id: 'sm_btn', label: '確認', style: 'primary' }]],
			components: [
				{
					kind: 'select',
					id: 'sm_sel',
					options: [{ value: 'a', label: 'A' }],
				},
				{
					kind: 'formButton',
					id: 'sm_form',
					label: '開啟表單',
					modal: { title: '表單', fields: [{ name: 'f1', label: '欄位', inputType: 'text' }] },
				},
				{
					kind: 'checklist',
					id: 'sm_chk',
					items: [{ value: 'c1', label: '項目 1' }],
				},
			],
		})
		if (r.code !== 1) throw new Error(`code=${r.code}`)
		return `msg=${r.data.messageId}`
	})

	await step('edit(x2)', async () => {
		if (!plainMsgId) throw new Error('missing plainMsgId')
		const r1 = await api.edit({
			roomId: opts.roomId,
			messageId: plainMsgId,
			content: 'smoke edit v2',
		})
		if (r1.code !== 1) throw new Error(`edit1 code=${r1.code}`)
		const r2 = await api.edit({
			roomId: opts.roomId,
			messageId: plainMsgId,
			content: 'smoke edit v3',
		})
		if (r2.code !== 1) throw new Error(`edit2 code=${r2.code}`)
		return `editTime=${r2.data.editTime}`
	})

	await step('reaction', async () => {
		if (!plainMsgId) throw new Error('missing plainMsgId')
		const r1 = await api.setReaction({
			roomId: opts.roomId,
			messageId: plainMsgId,
			emoji,
			action: 'add',
		})
		const r2 = await api.setReaction({
			roomId: opts.roomId,
			messageId: plainMsgId,
			emoji,
			action: 'remove',
		})
		if (r1.code !== 1 || r2.code !== 1) throw new Error(`add=${r1.code} rm=${r2.code}`)
		return 'add+remove ok'
	})

	await step('history', async () => {
		const r = await api.getHistory({ roomId: opts.roomId, limit: 5 })
		if (r.code === Code.B13_NO_HISTORY_SCOPE) return { skip: 'readScope != all (#B13)' }
		if (r.code !== 1) throw new Error(`code=${r.code}`)
		return `${r.data.length} msgs`
	})

	await step('uploadFile+send', async () => {
		const uploadId = await api.uploadFile(
			opts.roomId,
			'smoke.txt',
			'text/plain',
			Buffer.from('smoke test payload\n', 'utf8'),
		)
		const r = await api.send({
			clientMsgId: `smoke-file-${randomUUID()}`,
			roomId: opts.roomId,
			uploadId,
		})
		if (r.code !== 1) throw new Error(`code=${r.code}`)
		return `msg=${r.data.messageId}`
	})

	await step('ephemeral', async () => {
		if (!opts.targetUid) return { skip: 'TARGET_UID not set' }
		const r = await api.sendEphemeral({
			roomId: opts.roomId,
			targetUid: opts.targetUid,
			content: 'smoke ephemeral message',
		})
		if (r.code !== 1) throw new Error(`code=${r.code}`)
		return `ephemeralId=${r.data.ephemeralId}`
	})

	await step('webApp(H5)', async () => {
		if (!opts.h5Url) return { skip: 'H5_URL not set' }
		const r = await api.send({
			clientMsgId: `smoke-h5-${randomUUID()}`,
			roomId: opts.roomId,
			content: 'smoke H5: 開啟 H5',
			buttons: [[{ id: 'sm_h5', label: '開啟 H5', webApp: { url: opts.h5Url } }]],
		})
		if (r.code !== 1) throw new Error(`code=${r.code}`)
		return `msg=${r.data.messageId}`
	})

	await step('delete(idempotent)', async () => {
		if (!plainMsgId) throw new Error('missing plainMsgId')
		const r1 = await api.deleteMessage({ roomId: opts.roomId, messageId: plainMsgId })
		const r2 = await api.deleteMessage({ roomId: opts.roomId, messageId: plainMsgId })
		if (r1.code !== 1 || r2.code !== 1) throw new Error(`d1=${r1.code} d2=${r2.code}`)
		return `deletedAt=${r1.data.deletedAt}`
	})

	return { ok: items.every((i) => i.status !== 'FAIL'), items }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const baseUrl = process.env.BASE_URL
	const token = process.env.BOT_TOKEN
	const roomId = Number(process.env.ROOM_ID)
	if (!baseUrl || !token || !Number.isSafeInteger(roomId) || roomId <= 0) {
		console.error(
			'用法: BASE_URL=... BOT_TOKEN=... ROOM_ID=<正整數> [TARGET_UID=...] [H5_URL=...] pnpm smoke',
		)
		process.exit(1)
	}
	const report = await runSmoke({
		baseUrl,
		token,
		roomId,
		targetUid: process.env.TARGET_UID,
		h5Url: process.env.H5_URL,
		reactionEmoji: process.env.REACTION_EMOJI,
	})
	process.exit(report.ok ? 0 : 1)
}
