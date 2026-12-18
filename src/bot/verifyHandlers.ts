// v0.11.0 基礎驗證指令、互動元件與訊息診斷處理器。

import { createHash, randomUUID } from 'node:crypto'
import type {
	BotCommand,
	ChecklistComponent,
	CommandUpdate,
	GenericBotCard,
	InteractionUpdate,
	MessageEditedUpdate,
	MessageUpdate,
	MessageWithdrawnUpdate,
} from '../contract/types'
import type { ApiClient } from './apiClient'
import type { EditQueue } from './editQueue'
import { clampAckText } from './render.js'

export const VERIFY_COMMANDS: BotCommand[] = [
	{
		name: 'ping',
		description: '測 typing、發訊、memberCount 與 threadRootId',
		argsHint: '[自訂文字]',
	},
	{ name: 'md', description: '測 §15 全套 7 種 Markdown 格式' },
	{ name: 'buttons', description: '測 §8 多列按鈕、style、外連與權限' },
	{ name: 'card', description: '測 §16.1 通用結構化卡片（含表格與內嵌圖）' },
	{ name: 'form', description: '測 §16.2 表單 Modal、Checklist 與 Select' },
	{ name: 'h5', description: '測 §17 H5 按鈕（可帶網址）', argsHint: '[https://...]' },
	{
		name: 'arcade',
		description: '開啟福委會小工具＋互動拼盤',
		argsHint: '[order|poll|wheel|team|race|metal|rank]',
	},
	{ name: 'order', description: '發起福委會團購／下午茶點餐', argsHint: '[店名]' },
	{ name: 'poll', description: '發起 H5 群組投票／活動報名', argsHint: '[投票題目]' },
	{ name: 'wheel', description: '開啟尾牙抽獎機／幸運輪盤' },
	{ name: 'team', description: '發起活動隨機分組', argsHint: '[活動名稱]' },
	{ name: 'race', description: '開一局 GT3 城市競速（1~6 人同群連線）' },
	{ name: 'rank', description: '查看全群跨局總排行榜與賽季紀錄' },
	{ name: 'file', description: '測 §4.4 分片上傳並發送檔案', argsHint: '[檔名]' },
	{ name: 'ephemeral', description: '測 §19.2 僅自己可見的暫態訊息' },
	{ name: 'ops', description: '測 §18 刪除/歷史/表情與 §19.4 編輯歷史' },
	{ name: 'selftest', description: '自動執行一輪基礎驗證並回報檢查表' },
]

// 1×1 透明 PNG（67 bytes）
export const SAMPLE_PNG = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
	'base64',
)

const DEFAULT_H5_URL = 'https://h5.localtest.me:8443/'

export interface VerifyOptions {
	h5Url?: string
	reactionEmoji?: string
	log?: (msg: string) => void
}

export class VerifyHandlers {
	private btnClicks = new Map<string, number>()
	private editHistSeq = new Map<string, number>()
	private checklistItems = new Map<string, ChecklistComponent['items']>()

	constructor(
		private api: ApiClient,
		private edits: EditQueue,
		private opts: VerifyOptions = {},
	) {}

	private log(msg: string): void {
		this.opts.log?.(msg)
	}

	private async ack(interactionId: string, text: string): Promise<void> {
		try {
			const r = await this.api.ack(interactionId, clampAckText(text))
			if (r.code !== 1) this.log(`ack ${interactionId} code=${r.code}`)
		} catch (e) {
			this.log(`ack 例外 ${String(e)}`)
		}
	}

	private async safeTyping(roomId: number, threadRootId: string | null): Promise<void> {
		try {
			await this.api.typing({ roomId, ...(threadRootId ? { threadRootId } : {}) })
		} catch (e) {
			this.log(`typing 例外 ${String(e)}`)
		}
	}

	async handleCommand(u: CommandUpdate): Promise<void> {
		switch (u.command) {
			case 'ping':
				return this.cmdPing(u)
			case 'md':
				return this.cmdMd(u)
			case 'buttons':
				return this.cmdButtons(u)
			case 'card':
				return this.cmdCard(u)
			case 'form':
				return this.cmdForm(u)
			case 'h5':
				return this.cmdH5(u)
			case 'arcade':
				return this.cmdArcade(u, 'arcade')
			case 'order':
				return this.cmdArcade(u, 'order')
			case 'poll':
				return this.cmdArcade(u, 'poll')
			case 'wheel':
				return this.cmdArcade(u, 'wheel')
			case 'team':
				return this.cmdArcade(u, 'team')
			case 'race':
				return this.cmdArcade(u, 'race')
			case 'rank':
				return this.cmdArcade(u, 'rank')
			case 'file':
				return this.cmdFile(u)
			case 'ephemeral':
				return this.cmdEphemeral(u)
			case 'ops':
				return this.cmdOps(u)
			case 'selftest':
				return this.cmdSelftest(u)
			default:
				return this.ack(u.interactionId, `不認得指令 /${u.command}`)
		}
	}

	async handleInteraction(u: InteractionUpdate): Promise<void> {
		if (u.buttonId.startsWith('v_btn_')) {
			const key = `${u.roomId}:${u.messageId}:${u.buttonId}`
			const n = (this.btnClicks.get(key) ?? 0) + 1
			this.btnClicks.set(key, n)
			await this.ack(u.interactionId, `收到 ${u.presserUid} 點擊 ${u.buttonId}（第 ${n} 次）`)
			this.edits.schedule(-u.messageId, {
				roomId: u.roomId,
				messageId: u.messageId,
				build: () => ({
					content:
						`按鈕測試：確定 / 次要 / 危險 / 限本人 / 外連文件\n` +
						`最後互動：${u.presserUid} 點了 ${u.buttonId}（第 ${n} 次）`,
					components: undefined,
					buttons: undefined,
				}),
			})
			return
		}

		if (u.buttonId === 'v_select') {
			const vals = u.values ?? []
			return this.ack(u.interactionId, `Select 已選：${vals.join(', ') || '(無)'}`)
		}

		if (u.buttonId === 'v_form') {
			const fv = u.formValues ?? {}
			await this.ack(u.interactionId, '表單已送出')
			await this.api.send({
				clientMsgId: `vform-${u.interactionId}`,
				roomId: u.roomId,
				...(u.threadRootId ? { threadRootId: u.threadRootId } : {}),
				replyMessageId: u.messageId,
				content: `表單結果（${u.presserUid}）：\n\`\`\`json\n${JSON.stringify(fv, null, 2)}\n\`\`\``,
				parseMode: 'markdown',
			})
			return
		}

		if (u.buttonId === 'v_check') {
			const vals = u.values ?? []
			const key = `${u.roomId}:${u.messageId}`
			const baseItems = this.checklistItems.get(key) ?? [
				{ value: 'chk_api', label: '檢查 API 連通' },
				{ value: 'chk_ws', label: '檢查 WS 推送' },
				{ value: 'chk_ui', label: '檢查 UI 渲染' },
			]
			const selected = new Set(vals)
			const nextItems = baseItems.map((it) => ({ ...it, checked: selected.has(it.value) }))
			this.checklistItems.set(key, nextItems)
			await this.ack(u.interactionId, `Checklist 已勾選 ${vals.length} 項`)
			this.edits.schedule(-u.messageId, {
				roomId: u.roomId,
				messageId: u.messageId,
				build: () => ({
					content: `元件驗證：請點 填寫回報表單 或操作 Checklist / Select（已勾選 ${vals.length} 項）`,
					components: [
						{
							kind: 'formButton',
							id: 'v_form',
							label: '填寫回報表單',
							style: 'primary',
							modal: {
								title: 'v0.11.0 表單測試',
								submitLabel: '送出測試',
								fields: [
									{
										name: 'note',
										label: '備註',
										inputType: 'text',
										required: true,
										maxLength: 100,
									},
									{ name: 'detail', label: '詳細說明', inputType: 'textarea', maxLength: 300 },
									{
										name: 'env',
										label: '環境',
										inputType: 'select',
										defaultValue: 'dev',
										options: [
											{ value: 'dev', label: '開發' },
											{ value: 'prod', label: '正式' },
										],
									},
								],
							},
						},
						{
							kind: 'checklist',
							id: 'v_check',
							title: '驗收清單',
							items: nextItems,
						},
						{
							kind: 'select',
							id: 'v_select',
							placeholder: '選擇驗證項目',
							minValues: 1,
							maxValues: 2,
							options: [
								{ value: 'opt_a', label: '項目 A', description: '說明 A' },
								{ value: 'opt_b', label: '項目 B', description: '說明 B' },
							],
						},
					],
					buttons: undefined,
				}),
			})
			return
		}

		if (u.buttonId === 'v_edit_hist') {
			const key = `${u.roomId}:${u.messageId}`
			const seq = (this.editHistSeq.get(key) ?? 0) + 1
			this.editHistSeq.set(key, seq)
			await this.ack(u.interactionId, `已排程第 ${seq} 次編輯（產生 §19.4 歷史）`)
			this.edits.schedule(-u.messageId, {
				roomId: u.roomId,
				messageId: u.messageId,
				build: () => ({
					content: `§18/§19.4 操作測試（編輯版次 #${seq}）：新增編輯版本 / 刪除此訊息`,
					components: undefined,
					buttons: undefined,
				}),
			})
			return
		}

		if (u.buttonId === 'v_del') {
			const r = await this.api.deleteMessage({ roomId: u.roomId, messageId: u.messageId })
			if (r.code !== 1) return this.ack(u.interactionId, `刪除失敗 code=${r.code}`)
			return this.ack(u.interactionId, `已刪除訊息 ${u.messageId}`)
		}

		return this.ack(u.interactionId, '不認得這個互動元件')
	}

	async handleMessage(u: MessageUpdate): Promise<void> {
		const m = u.message
		if (m.senderIsBot) return
		const text = (m.content ?? '').trim()
		if (
			u.trigger === 'scope_all' &&
			!text.startsWith('ping') &&
			!text.startsWith('!diag') &&
			!m.blobUrl
		) {
			return
		}
		await this.safeTyping(m.roomId, m.threadRootId)

		let fileInfo = '無附件'
		if (m.blobUrl) {
			const dl = await this.api.downloadFile(m.messageId)
			if (dl.ok) {
				const sha = createHash('sha256').update(dl.data).digest('hex').slice(0, 12)
				fileInfo = `下載成功 ${dl.data.length} bytes (sha256:${sha})`
			} else {
				fileInfo = `下載失敗 HTTP ${dl.status}`
			}
		}

		await this.api.send({
			clientMsgId: `diag-${u.updateId}`,
			roomId: m.roomId,
			...(m.threadRootId ? { threadRootId: m.threadRootId } : {}),
			replyMessageId: m.messageId,
			mentions: [m.sendUid],
			content:
				`@${m.sendUid} 診斷回報\n` +
				`trigger=${u.trigger} | botStreak=${u.botStreak} | messageId=${m.messageId} | ${fileInfo}`,
		})
	}

	handleWithdrawn(u: MessageWithdrawnUpdate): void {
		this.log(`收到 message_withdrawn room=${u.roomId} msg=${u.messageId}`)
	}

	handleEdited(u: MessageEditedUpdate): void {
		this.log(`收到 message_edited room=${u.message.roomId} msg=${u.message.messageId}`)
	}

	private async cmdPing(u: CommandUpdate): Promise<void> {
		await this.safeTyping(u.roomId, u.threadRootId)
		const r = await this.api.send({
			clientMsgId: `ping-${u.interactionId}`,
			roomId: u.roomId,
			...(u.threadRootId ? { threadRootId: u.threadRootId } : {}),
			mentions: [u.presserUid],
			content:
				`pong! @${u.presserUid}\n` +
				`roomId=${u.roomId} | memberCount=${u.memberCount} | threadRootId=${u.threadRootId ?? 'null'}` +
				(u.args ? ` | args=${u.args}` : ''),
		})
		if (r.code !== 1) return this.ack(u.interactionId, `ping 失敗 code=${r.code}`)
		return this.ack(u.interactionId, `pong! messageId=${r.data.messageId}`)
	}

	private async cmdMd(u: CommandUpdate): Promise<void> {
		const md = [
			'**粗體** *斜體* ~~刪除線~~ `行內碼`',
			'> 引用區塊文字',
			'[契約外連](https://example.org/docs)',
			'```ts',
			'const version = "v0.11.0"',
			'```',
		].join('\n')
		const r = await this.api.send({
			clientMsgId: `md-${u.interactionId}`,
			roomId: u.roomId,
			...(u.threadRootId ? { threadRootId: u.threadRootId } : {}),
			content: md,
			parseMode: 'markdown',
		})
		if (r.code !== 1) return this.ack(u.interactionId, `md 失敗 code=${r.code}`)
		return this.ack(u.interactionId, '已發送 §15 全套 Markdown')
	}

	private async cmdButtons(u: CommandUpdate): Promise<void> {
		const r = await this.api.send({
			clientMsgId: `btn-${u.interactionId}`,
			roomId: u.roomId,
			...(u.threadRootId ? { threadRootId: u.threadRootId } : {}),
			content: '按鈕測試：確定 / 次要 / 危險 / 限本人 / 外連文件',
			buttons: [
				[
					{ id: 'v_btn_ok', label: '確定', style: 'primary' },
					{ id: 'v_btn_sec', label: '次要', style: 'secondary' },
					{ id: 'v_btn_del', label: '危險', style: 'danger' },
				],
				[
					{ id: 'v_btn_me', label: '限本人', allowedUids: [u.presserUid] },
					{ id: 'v_btn_link', label: '外連文件', url: 'https://example.org/bot' },
				],
			],
		})
		if (r.code !== 1) return this.ack(u.interactionId, `buttons 失敗 code=${r.code}`)
		return this.ack(u.interactionId, '已發送按鈕測試卡')
	}

	private async cmdCard(u: CommandUpdate): Promise<void> {
		let imageUploadId: string | undefined
		try {
			imageUploadId = await this.api.uploadFile(
				u.roomId,
				'verify-dot.png',
				'image/png',
				SAMPLE_PNG,
				u.threadRootId ?? undefined,
			)
		} catch (e) {
			this.log(`card image upload failed: ${String(e)}`)
		}
		const card: GenericBotCard = {
			v: 1,
			kind: 'generic',
			title: 'v0.11.0 通用卡片驗證',
			subtitle: `觸發者 ${u.presserUid}`,
			color: 'info',
			fields: [
				{ name: '房號', value: String(u.roomId), inline: true },
				{ name: '人數', value: String(u.memberCount), inline: true },
			],
			...(imageUploadId ? { image: { uploadId: imageUploadId, alt: '1x1 測試圖' } } : {}),
			link: { label: '規格連結', url: 'https://example.org/spec' },
			footer: 'LuckyTalk BOT v0.11.0',
			table: {
				headers: ['項目', '狀態', '備註'],
				align: ['left', 'center', 'right'],
				rows: [
					['GenericCard', 'OK', '§16.1'],
					['Table', 'OK', ''],
				],
			},
		}
		const r = await this.api.send({
			clientMsgId: `card-${u.interactionId}`,
			roomId: u.roomId,
			...(u.threadRootId ? { threadRootId: u.threadRootId } : {}),
			content: `通用結構化卡片測試：${card.title}`,
			botCard: card,
		})
		if (r.code !== 1) return this.ack(u.interactionId, `card 失敗 code=${r.code}`)
		return this.ack(u.interactionId, '已發送 GenericBotCard')
	}

	private async cmdForm(u: CommandUpdate): Promise<void> {
		const items: ChecklistComponent['items'] = [
			{ value: 'chk_api', label: '檢查 API 連通', checked: false },
			{ value: 'chk_ws', label: '檢查 WS 推送', checked: false },
			{ value: 'chk_ui', label: '檢查 UI 渲染', checked: false },
		]
		const r = await this.api.send({
			clientMsgId: `form-${u.interactionId}`,
			roomId: u.roomId,
			...(u.threadRootId ? { threadRootId: u.threadRootId } : {}),
			content: '元件驗證：請點 填寫回報表單 或操作 Checklist / Select',
			components: [
				{
					kind: 'formButton',
					id: 'v_form',
					label: '填寫回報表單',
					style: 'primary',
					modal: {
						title: 'v0.11.0 表單測試',
						submitLabel: '送出測試',
						fields: [
							{ name: 'note', label: '備註', inputType: 'text', required: true, maxLength: 100 },
							{ name: 'detail', label: '詳細說明', inputType: 'textarea', maxLength: 300 },
							{
								name: 'env',
								label: '環境',
								inputType: 'select',
								defaultValue: 'dev',
								options: [
									{ value: 'dev', label: '開發' },
									{ value: 'prod', label: '正式' },
								],
							},
						],
					},
				},
				{
					kind: 'checklist',
					id: 'v_check',
					title: '驗收清單',
					items,
				},
				{
					kind: 'select',
					id: 'v_select',
					placeholder: '選擇驗證項目',
					minValues: 1,
					maxValues: 2,
					options: [
						{ value: 'opt_a', label: '項目 A', description: '說明 A' },
						{ value: 'opt_b', label: '項目 B', description: '說明 B' },
					],
				},
			],
		})
		if (r.code !== 1) return this.ack(u.interactionId, `form 失敗 code=${r.code}`)
		this.checklistItems.set(`${u.roomId}:${r.data.messageId}`, items)
		return this.ack(u.interactionId, '已發送表單／Checklist／Select')
	}

	private async cmdH5(u: CommandUpdate): Promise<void> {
		const url = u.args?.trim() || this.opts.h5Url || DEFAULT_H5_URL
		const r = await this.api.send({
			clientMsgId: `h5-${u.interactionId}`,
			roomId: u.roomId,
			...(u.threadRootId ? { threadRootId: u.threadRootId } : {}),
			content: `H5 Bridge 1.2 測試：點擊 開啟 H5 驗證頁（${url}）`,
			buttons: [[{ id: 'v_h5_open', label: '開啟 H5 驗證頁', webApp: { url, title: 'H5 驗證' } }]],
		})
		if (r.code !== 1) return this.ack(u.interactionId, `h5 失敗 code=${r.code}（網域白名單？）`)
		return this.ack(u.interactionId, '已發送 H5 按鈕')
	}

	private async cmdArcade(
		u: CommandUpdate,
		kind: 'arcade' | 'order' | 'poll' | 'wheel' | 'team' | 'race' | 'rank',
	): Promise<void> {
		const base = (this.opts.h5Url || DEFAULT_H5_URL).replace(/\/+$/, '')
		const arg = (u.args ?? '').trim()
		const validTabs = new Set([
			'ttt',
			'oth',
			'rps',
			'tetris',
			'order',
			'poll',
			'wheel',
			'team',
			'race',
			'metal',
			'rank',
		])
		const params = new URLSearchParams()
		let label = '開啟互動拼盤'
		let title = '互動拼盤'
		let content =
			'🕹️ 福委會小工具＋互動拼盤：福委工具每張卡片獨立，小遊戲全群同房連線！點擊 開啟互動拼盤 一起玩！'
		if (kind === 'order') {
			params.set('tab', 'order')
			if (arg) params.set('title', arg.slice(0, 40))
			label = '我要點餐／看訂單'
			title = '福委團購點餐'
			content = arg
				? `🧋 團購點餐《${arg.slice(0, 40)}》（本卡片為獨立點餐單）：點擊 我要點餐／看訂單 一起點！`
				: '🧋 下午茶團購點餐（本卡片為獨立點餐單）：點擊 我要點餐／看訂單 一起點！'
		} else if (kind === 'poll') {
			params.set('tab', 'poll')
			if (arg) params.set('title', arg.slice(0, 50))
			label = '參與群組投票'
			title = '群組投票'
			content = arg
				? `📊 群組投票《${arg.slice(0, 50)}》（本卡片為獨立投票）：點擊 參與群組投票 投票！`
				: '📊 群組即時投票（本卡片為獨立投票）：點擊 參與群組投票 投票！'
		} else if (kind === 'wheel') {
			params.set('tab', 'wheel')
			label = '開啟抽獎／輪盤'
			title = '尾牙抽獎機'
			content = '🎡 尾牙抽獎機／幸運輪盤（本卡片為獨立抽獎場次）：點擊 開啟抽獎／輪盤 報名或開獎！'
		} else if (kind === 'team') {
			params.set('tab', 'team')
			if (arg) params.set('title', arg.slice(0, 40))
			label = '加入隨機分組'
			title = '活動隨機分組'
			content = arg
				? `🎲 隨機分組《${arg.slice(0, 40)}》（本卡片為獨立分組）：點擊 加入隨機分組 報名分隊！`
				: '🎲 活動隨機分組（本卡片為獨立分組）：點擊 加入隨機分組 報名分隊！'
		} else if (kind === 'race') {
			params.set('tab', 'race')
			label = '進入 GT3 城市競速'
			title = 'GT3 城市競速'
			content = '🏎️ GT3 城市競速（1~6 人群組同房連線）：同群任一入口皆進同一個大廳，點擊立即開飆！'
		} else if (kind === 'rank') {
			params.set('tab', 'rank')
			label = '查看全群排行榜'
			title = '全群總排行榜'
			content = '🏆 全群跨局總排行榜：點擊 查看全群排行榜 看誰是本季冠軍！'
		} else if (validTabs.has(arg)) {
			params.set('tab', arg)
			if (arg === 'metal') {
				label = '進入鋼鐵突擊'
				title = '鋼鐵突擊 IRON SQUAD'
				content =
					'🪖 鋼鐵突擊 IRON SQUAD（2–4 人群組同房合作）：同群任一入口皆進同一個大廳，點擊立即組隊！'
			}
		}
		const qs = params.toString()
		const url = `${base}/arcade${qs ? `?${qs}` : ''}`
		const r = await this.api.send({
			clientMsgId: `${kind}-${u.interactionId}`,
			roomId: u.roomId,
			...(u.threadRootId ? { threadRootId: u.threadRootId } : {}),
			content,
			buttons: [[{ id: `v_${kind}_open`, label, webApp: { url, title } }]],
		})
		if (r.code !== 1)
			return this.ack(u.interactionId, `${kind} 失敗 code=${r.code}（網域白名單？）`)
		return this.ack(u.interactionId, `已發送${title}按鈕`)
	}

	private async cmdFile(u: CommandUpdate): Promise<void> {
		const fileName = u.args?.trim() || 'verify-note.txt'
		const isPng = fileName.toLowerCase().endsWith('.png')
		const data = isPng
			? SAMPLE_PNG
			: Buffer.from(`LuckyTalk BOT v0.11.0 file test\nroom=${u.roomId}\nts=${Date.now()}\n`, 'utf8')
		const mime = isPng ? 'image/png' : 'text/plain'
		const uploadId = await this.api.uploadFile(
			u.roomId,
			fileName,
			mime,
			data,
			u.threadRootId ?? undefined,
		)
		const r = await this.api.send({
			clientMsgId: `file-${u.interactionId}`,
			roomId: u.roomId,
			...(u.threadRootId ? { threadRootId: u.threadRootId } : {}),
			uploadId,
			content: `檔案上傳測試：${fileName}`,
		})
		if (r.code !== 1) return this.ack(u.interactionId, `file 發送失敗 code=${r.code}`)
		return this.ack(u.interactionId, `已上傳並發送 ${fileName}`)
	}

	private async cmdEphemeral(u: CommandUpdate): Promise<void> {
		const r = await this.api.sendEphemeral({
			roomId: u.roomId,
			targetUid: u.presserUid,
			...(u.threadRootId ? { threadRootId: u.threadRootId } : {}),
			content: `只有 **${u.presserUid}** 看得到的暫態訊息（重載會消失）\n查看契約文件`,
			parseMode: 'markdown',
			buttons: [[{ id: 'v_eph_url', label: '查看契約文件', url: 'https://example.org/ephemeral' }]],
		})
		if (r.code !== 1) return this.ack(u.interactionId, `ephemeral 失敗 code=${r.code}`)
		return this.ack(u.interactionId, `已發送 Ephemeral (${r.data.ephemeralId.slice(0, 8)})`)
	}

	private async cmdOps(u: CommandUpdate): Promise<void> {
		const emoji = this.opts.reactionEmoji ?? '👍'
		const s = await this.api.send({
			clientMsgId: `ops-${u.interactionId}`,
			roomId: u.roomId,
			...(u.threadRootId ? { threadRootId: u.threadRootId } : {}),
			content: '§18/§19.4 操作測試（初始版）：新增編輯版本 / 刪除此訊息',
			buttons: [
				[
					{ id: 'v_edit_hist', label: '新增編輯版本', style: 'primary' },
					{ id: 'v_del', label: '刪除此訊息', style: 'danger' },
				],
			],
		})
		if (s.code !== 1) return this.ack(u.interactionId, `ops 發送失敗 code=${s.code}`)
		const msgId = s.data.messageId
		const react = await this.api.setReaction({
			roomId: u.roomId,
			messageId: msgId,
			emoji,
			action: 'add',
		})
		const hist = await this.api.getHistory({
			roomId: u.roomId,
			...(u.threadRootId ? { threadRootId: u.threadRootId } : {}),
			limit: 5,
		})
		return this.ack(
			u.interactionId,
			`ops 就緒 msg=${msgId} reaction=${react.code} history=${hist.code === 1 ? hist.data.length + '筆' : 'code=' + hist.code}`,
		)
	}

	private async cmdSelftest(u: CommandUpdate): Promise<void> {
		const lines: string[] = []
		const check = async (name: string, fn: () => Promise<string>) => {
			try {
				lines.push(`- ✅ ${name}: ${await fn()}`)
			} catch (e) {
				lines.push(`- ❌ ${name}: ${String(e)}`)
			}
		}

		await check('typing', async () => {
			const r = await this.api.typing({
				roomId: u.roomId,
				...(u.threadRootId ? { threadRootId: u.threadRootId } : {}),
			})
			if (r.code !== 1) throw new Error(`code=${r.code}`)
			return 'ok'
		})

		let sentId = 0
		await check('send+dedup', async () => {
			const cid = `st-${randomUUID()}`
			const payload = {
				clientMsgId: cid,
				roomId: u.roomId,
				...(u.threadRootId ? { threadRootId: u.threadRootId } : {}),
				content: 'selftest probe',
			}
			const r1 = await this.api.send(payload)
			const r2 = await this.api.send(payload)
			if (r1.code !== 1 || r2.code !== 1 || r1.data.messageId !== r2.data.messageId) {
				throw new Error(`r1=${r1.code} r2=${r2.code}`)
			}
			sentId = r1.data.messageId
			return `msg=${sentId}`
		})

		await check('edit', async () => {
			const r = await this.api.edit({
				roomId: u.roomId,
				messageId: sentId,
				content: 'selftest probe (edited)',
			})
			if (r.code !== 1) throw new Error(`code=${r.code}`)
			return `editTime=${r.data.editTime}`
		})

		await check('reaction', async () => {
			const emoji = this.opts.reactionEmoji ?? '👍'
			const r1 = await this.api.setReaction({
				roomId: u.roomId,
				messageId: sentId,
				emoji,
				action: 'add',
			})
			const r2 = await this.api.setReaction({
				roomId: u.roomId,
				messageId: sentId,
				emoji,
				action: 'remove',
			})
			if (r1.code !== 1 || r2.code !== 1) throw new Error(`add=${r1.code} rm=${r2.code}`)
			return 'add+remove ok'
		})

		await check('history', async () => {
			const r = await this.api.getHistory({ roomId: u.roomId, limit: 3 })
			if (r.code === -11013) return 'SKIP (readScope!=all)'
			if (r.code !== 1) throw new Error(`code=${r.code}`)
			return `${r.data.length} msgs`
		})

		await check('ephemeral', async () => {
			const r = await this.api.sendEphemeral({
				roomId: u.roomId,
				targetUid: u.presserUid,
				...(u.threadRootId ? { threadRootId: u.threadRootId } : {}),
				content: 'selftest ephemeral',
			})
			if (r.code !== 1) throw new Error(`code=${r.code}`)
			return r.data.ephemeralId.slice(0, 8)
		})

		await check('delete', async () => {
			const r1 = await this.api.deleteMessage({ roomId: u.roomId, messageId: sentId })
			const r2 = await this.api.deleteMessage({ roomId: u.roomId, messageId: sentId })
			if (r1.code !== 1 || r2.code !== 1) throw new Error(`d1=${r1.code} d2=${r2.code}`)
			return 'idempotent ok'
		})

		await this.api.send({
			clientMsgId: `st-report-${u.interactionId}`,
			roomId: u.roomId,
			...(u.threadRootId ? { threadRootId: u.threadRootId } : {}),
			content: `**selftest 驗證報告**（memberCount=${u.memberCount}）\n${lines.join('\n')}`,
			parseMode: 'markdown',
		})
		return this.ack(u.interactionId, 'selftest 完成，已回報結果')
	}
}
