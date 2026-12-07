import { afterEach, describe, expect, it } from 'vitest'
import { ApiClient } from '../../src/bot/apiClient'
import { SAMPLE_PNG } from '../../src/bot/verifyHandlers'
import { Code } from '../../src/contract/types'
import { manualClock } from '../../src/fake-backend/clock'
import { BOT_ID, BOT_TOKEN, cid, ROOM, startHarness, type Harness } from '../helpers'

describe('v0.11.0 契約端點與元件驗證', () => {
	let h: Harness
	afterEach(() => h?.fb.close())

	it('§4.4–4.5 分片上傳、發檔、下載與撤回後 404', async () => {
		h = await startHarness()
		const api = new ApiClient(h.fb.url, BOT_TOKEN)
		const payload = Buffer.from('hello v0.11.0 file', 'utf8')
		const uploadId = await api.uploadFile(ROOM, 'hello.txt', 'text/plain', payload)
		const sent = await api.send({ clientMsgId: cid(), roomId: ROOM, uploadId })
		expect(sent.code).toBe(Code.OK)

		const dl = await api.downloadFile(sent.data.messageId)
		expect(dl.ok).toBe(true)
		if (dl.ok) {
			expect(dl.data.equals(payload)).toBe(true)
			expect(dl.contentType).toBe('text/plain')
		}

		// 重複使用同一個 uploadId → B11
		const dup = await api.send({ clientMsgId: cid(), roomId: ROOM, uploadId })
		expect(dup.code).toBe(Code.B11_BAD_UPLOAD)

		// 刪除後下載回 404
		await api.deleteMessage({ roomId: ROOM, messageId: sent.data.messageId })
		const dlAfter = await api.downloadFile(sent.data.messageId)
		expect(dlAfter.ok).toBe(false)
		if (!dlAfter.ok) expect(dlAfter.status).toBe(404)
	})

	it('§16.1 GenericBotCard（表格 + 內嵌圖上傳）與非法欄位', async () => {
		h = await startHarness()
		const api = new ApiClient(h.fb.url, BOT_TOKEN)
		const imgId = await api.uploadFile(ROOM, 'dot.png', 'image/png', SAMPLE_PNG)

		const r = await api.send({
			clientMsgId: cid(),
			roomId: ROOM,
			content: 'generic card',
			botCard: {
				v: 1,
				kind: 'generic',
				title: '狀態卡片',
				color: 'warning',
				image: { uploadId: imgId, alt: 'dot' },
				table: {
					headers: ['項目', '值'],
					align: ['left', 'right'],
					rows: [
						['A', '1'],
						['B', ''],
					],
				},
			},
		})
		expect(r.code).toBe(Code.OK)

		const msgs = await h.test('GET', `/__test/rooms/${ROOM}/messages`)
		const card = msgs.body.data[0].botCard
		expect(card.image.filePath).toMatch(/^\/fake-uploads\//)
		expect(card.image.uploadId).toBeUndefined()

		// 帶入 filePath 企圖偽造 → B10
		const bad = await api.send({
			clientMsgId: cid(),
			roomId: ROOM,
			content: 'bad card',
			botCard: {
				v: 1,
				kind: 'generic',
				title: 'bad',
				image: { filePath: 'https://evil.com/a.png' },
			},
		})
		expect(bad.code).toBe(Code.B10_BAD_CARD)
	})

	it('§16.2 checklist 互動（含空陣列 [] 與 #I5 檢核）', async () => {
		h = await startHarness()
		const sent = await h.bot('POST', '/api/bot/v1/messages/send', {
			clientMsgId: cid(),
			roomId: ROOM,
			content: '任務清單',
			components: [
				{
					kind: 'checklist',
					id: 'chk1',
					title: 'Todo',
					items: [
						{ value: 't1', label: '第一項' },
						{ value: 't2', label: '第二項' },
					],
				},
			],
		})
		expect(sent.body.code).toBe(Code.OK)
		const messageId = sent.body.data.messageId

		const p1 = await h.user('u1', '/api/bot/interaction/press', {
			roomId: String(ROOM),
			messageId: String(messageId),
			buttonId: 'chk1',
			values: JSON.stringify(['t1']),
		})
		expect(p1.body.code).toBe(Code.OK)
		const u1 = await h.bot('GET', '/api/bot/v1/updates')
		expect(u1.body.data[0].componentKind).toBe('checklist')
		expect(u1.body.data[0].values).toEqual(['t1'])
		await h.bot('POST', '/api/bot/v1/interactions/ack', {
			interactionId: p1.body.data.interactionId,
			text: 'ok',
		})

		// 全部取消：values: [] 合法且 update 必帶 values: []
		const p2 = await h.user('u1', '/api/bot/interaction/press', {
			roomId: String(ROOM),
			messageId: String(messageId),
			buttonId: 'chk1',
			values: JSON.stringify([]),
		})
		expect(p2.body.code).toBe(Code.OK)
		const u2 = await h.bot('GET', '/api/bot/v1/updates')
		expect(u2.body.data[0].values).toEqual([])

		// 重複值 → I5
		const dup = await h.user('u1', '/api/bot/interaction/press', {
			roomId: String(ROOM),
			messageId: String(messageId),
			buttonId: 'chk1',
			values: JSON.stringify(['t1', 't1']),
		})
		expect(dup.body.code).toBe(Code.I5_BAD_OPTION)
	})

	it('§18.1 刪除（冪等 + 48h 逾期）、§18.2 歷史（readScope）、§18.3 表情、§11 typing、§19.2 Ephemeral', async () => {
		const clock = manualClock()
		h = await startHarness({ clock })
		const api = new ApiClient(h.fb.url, BOT_TOKEN)

		expect((await api.typing({ roomId: ROOM })).code).toBe(Code.OK)
		const typings = await h.test('GET', '/__test/typings')
		expect(typings.body.data).toHaveLength(1)

		const s1 = await api.send({ clientMsgId: cid(), roomId: ROOM, content: 'msg 1' })
		const s2 = await api.send({ clientMsgId: cid(), roomId: ROOM, content: 'msg 2' })

		// reaction add + remove
		expect(
			(
				await api.setReaction({
					roomId: ROOM,
					messageId: s1.data.messageId,
					emoji: '👍',
					action: 'add',
				})
			).code,
		).toBe(Code.OK)
		expect((await h.test('GET', '/__test/reactions')).body.data).toHaveLength(1)
		expect(
			(
				await api.setReaction({
					roomId: ROOM,
					messageId: s1.data.messageId,
					emoji: '👍',
					action: 'remove',
				})
			).code,
		).toBe(Code.OK)
		expect((await h.test('GET', '/__test/reactions')).body.data).toHaveLength(0)

		// history: readScope=all 可讀，mentions 回 B13
		const histOk = await api.getHistory({ roomId: ROOM, limit: 1 })
		expect(histOk.code).toBe(Code.OK)
		expect(histOk.data).toHaveLength(1)
		expect(histOk.data[0].messageId).toBe(s2.data.messageId)

		await h.test('POST', '/__test/rooms/read-scope', {
			roomId: ROOM,
			botId: BOT_ID,
			readScope: 'mentions',
		})
		const histDenied = await api.getHistory({ roomId: ROOM })
		expect(histDenied.code).toBe(Code.B13_NO_HISTORY_SCOPE)

		// ephemeral：允許 url 按鈕，禁止互動按鈕
		const ephOk = await api.sendEphemeral({
			roomId: ROOM,
			targetUid: 'u1',
			content: 'secret link',
			buttons: [[{ id: 'u_btn', label: 'link', url: 'https://example.org' }]],
		})
		expect(ephOk.code).toBe(Code.OK)
		const ephBad = await api.sendEphemeral({
			roomId: ROOM,
			targetUid: 'u1',
			content: 'bad btn',
			buttons: [[{ id: 'i_btn', label: 'bad' }]],
		})
		expect(ephBad.code).toBe(Code.I1_BAD_BUTTONS)

		// delete 冪等，超過 48h 不可刪（I13）
		const d1 = await api.deleteMessage({ roomId: ROOM, messageId: s1.data.messageId })
		const d2 = await api.deleteMessage({ roomId: ROOM, messageId: s1.data.messageId })
		expect(d1.code).toBe(Code.OK)
		expect(d2.code).toBe(Code.OK)

		clock.advance(49 * 3600_000)
		const dLate = await api.deleteMessage({ roomId: ROOM, messageId: s2.data.messageId })
		expect(dLate.code).toBe(Code.I13_EDIT_TOO_LATE)
	})
})
