// 假後端的記憶體狀態與共用工具。

import type {
	BotCommand,
	BotComponent,
	BotMessage,
	Button,
	InteractionResult,
	MessageEntity,
	SendResult,
	Update,
} from '../contract/types'
import { Code } from '../contract/types'
import { Limiter, type Clock } from './clock'

export interface HttpResult {
	status: number
	body?: unknown
	rawBody?: Buffer
	headers?: Record<string, string>
}

export const ok = (data: unknown): HttpResult => ({
	status: 200,
	body: { code: Code.OK, message: null, data },
})
export const fail = (code: number, status = 200): HttpResult => ({
	status,
	body: { code, message: null, data: null },
})
/** [§0.2] 超過限流：HTTP 429 本身，必帶 Retry-After（秒，整數）；code 統一 -11020（§6.1 註） */
export const tooMany = (retryAfterSec: number): HttpResult => ({
	status: 429,
	headers: { 'Retry-After': String(retryAfterSec) },
	body: { code: Code.RATE_LIMITED, message: null, data: null },
})

export interface Waiter {
	finish(result: HttpResult): void
	tryDeliver(): void
}

export interface BotRec {
	botId: number
	uid: string
	name: string
	token: string
	enabled: boolean
	replyEnabled: boolean
	/** [§17.1] 擁有者 uid（假後端以 x-test-uid 比對） */
	owner: string | null
	/** [§17.1] 小寫純主機名，0–5 筆 */
	webAppDomains: string[]
	commands: BotCommand[]
	/** [§1.3 Q1] 每支 BOT 自己的序列，永不重用 */
	nextUpdateId: number
	/** [§1.3 Q3] 確認水位 */
	W: number
	/** [§4.2] 已回傳過的最大 updateId */
	R: number
	queue: Update[]
	waiter: Waiter | null
}

export interface RoomRec {
	roomId: number
	members: Set<string>
	bots: Set<number>
	threads: Set<string>
	/** [§17.3] 群組暱稱（uid → groupNickName） */
	nicks: Map<string, string>
	/** [§17.3 role] 群主（rule = 99）的 uid；假後端不建模其他 rule */
	owner?: string
	/** [§18.2] BOT 讀取範圍（botId → 'mentions' | 'all'） */
	readScopes: Map<number, 'mentions' | 'all'>
	/** [§19.3] 是否為 1-on-1 BOT 私聊房 */
	isDm?: boolean
}

/** [§17.3] 使用者資料：個人暱稱與 avatar 欄位原值 */
export interface UserRec {
	nickName: string
	avatar: string
}

export interface MsgRec {
	roomId: number
	messageId: number
	threadRootId: string | null
	replyMessageId: number | null
	sendUid: string
	botId: number | null
	/** [§10.2 第 6 列] 是否經 §4.3 發出 */
	viaApi: boolean
	type: number
	content: string | null
	entities: MessageEntity[] | null
	botCard: object | null
	buttons: Button[][] | null
	components: BotComponent[] | null
	tagUidList: Array<{ key: string; uid: string }>
	sendTime: number
	editTime: number | null
	withdrawn: boolean
	deletedAt?: number | null
	blobUrl: string | null
	fileName: string | null
	fileSize: number | null
	mimeType: string | null
	fileData?: Buffer | null
}

export interface InteractionRec {
	interactionId: string
	kind: 'button' | 'select' | 'form' | 'checklist' | 'command'
	botId: number
	roomId: number
	messageId: number | null
	buttonId: string | null
	command: string | null
	args: string | null
	threadRootId: string | null
	presserUid: string
	state: 'pending' | 'acked' | 'expired'
	deadlineAt: number
	ackText: string | null
	updateId: number
}

export interface EditLogEntry {
	messageId: number
	request: Record<string, unknown>
	editTime: number
}

export interface UploadRec {
	uploadId: string
	botId: number
	roomId: number
	fileName: string
	fileSize: number
	mimeType: string
	chunkSize: number
	totalChunks: number
	chunks: Map<number, Buffer>
	used: boolean
}

export interface EphemeralRec {
	ephemeralId: string
	roomId: number
	targetUid: string
	threadRootId: string | null
	botUid: string
	content: string
	entities: MessageEntity[] | null
	buttons: Button[][] | null
	sendTime: number
}

export interface ReactionRec {
	roomId: number
	messageId: number
	uid: string
	emoji: string
}

export interface TypingRec {
	roomId: number
	threadRootId: string | null
	botUid: string
	ts: number
}

export interface EditHistoryEntry {
	version: number
	content: string
	entities: MessageEntity[] | null
	editTime: number
}

export class State {
	bots = new Map<number, BotRec>()
	rooms = new Map<number, RoomRec>()
	users = new Map<string, UserRec>()
	/** [§17.3] 使用者端對外網址的 origin（avatarUrl 用） */
	siteOrigin = 'https://lt.example.com'
	messages = new Map<number, MsgRec>()
	interactions = new Map<string, InteractionRec>()
	/** [§1.4] (botId, clientMsgId) → 第一次的回應 */
	sendDedup = new Map<string, SendResult>()
	editLog: EditLogEntry[] = []
	/** [§9.6] 推給觸發者的結果（假後端沒有 WS，收在這裡供測試讀） */
	results: Array<InteractionResult & { uid: string }> = []
	uploads = new Map<string, UploadRec>()
	deliveries = new Set<string>()
	reactions: ReactionRec[] = []
	ephemerals: EphemeralRec[] = []
	typings: TypingRec[] = []
	editHistory = new Map<number, EditHistoryEntry[]>()
	/** 編號起點。CLI 以啟動時刻起算，重啟後不重用舊編號（契約 §1.3 Q1 永不重用） */
	idBase = 1
	nextMessageId = 1000
	limiter: Limiter

	constructor(public clock: Clock) {
		this.limiter = new Limiter(clock)
	}

	botByToken(token: string): BotRec | undefined {
		for (const b of this.bots.values()) if (b.token === token) return b
		return undefined
	}

	botByUid(uid: string): BotRec | undefined {
		for (const b of this.bots.values()) if (b.uid === uid) return b
		return undefined
	}

	/** [§1.3 Q1 Q2] 配號並入列，叫醒等待中的長輪詢 */
	enqueue(bot: BotRec, make: (updateId: number) => Update): Update {
		const u = make(bot.nextUpdateId++)
		bot.queue.push(u)
		bot.waiter?.tryDeliver()
		return u
	}

	/** [§9.5] 逾期轉換：pending 且 now >= deadline → expired、刪 update、推 expired */
	sweepExpired(): void {
		const now = this.clock.now()
		for (const it of this.interactions.values()) {
			if (it.state === 'pending' && now >= it.deadlineAt) this.expire(it)
		}
	}

	expire(it: InteractionRec): void {
		if (it.state !== 'pending' || this.clock.now() < it.deadlineAt) return
		it.state = 'expired'
		const bot = this.bots.get(it.botId)
		if (bot) bot.queue = bot.queue.filter((u) => u.updateId !== it.updateId) // [§9.4] 刪除佇列中對應的 update
		this.pushResult(it, 'expired', null)
	}

	pushResult(it: InteractionRec, result: 'acked' | 'expired', text: string | null): void {
		const r: InteractionResult & { uid: string } = {
			uid: it.presserUid,
			interactionId: it.interactionId,
			roomId: it.roomId,
			messageId: it.messageId,
			buttonId: it.buttonId,
			result,
			text: result === 'acked' ? text : null, // [§9.6] expired 時恆為 null
		}
		if (it.kind === 'command' && it.command) r.command = it.command // [§9.6] command 互動帶 command
		this.results.push(r)
	}

	isMember(room: RoomRec, uid: string): boolean {
		if (room.members.has(uid)) return true
		const bot = this.botByUid(uid)
		return !!bot && room.bots.has(bot.botId)
	}

	toBotMessage(m: MsgRec): BotMessage {
		const gone = m.withdrawn // [§4.2] 已撤回：內容類欄位一律 null
		return {
			roomId: m.roomId,
			messageId: m.messageId,
			threadRootId: m.threadRootId,
			replyMessageId: m.replyMessageId,
			sendUid: m.sendUid,
			senderIsBot: m.botId !== null,
			sendTime: m.sendTime,
			type: m.type,
			content: gone ? null : m.content,
			tagUidList: m.tagUidList,
			atAll: false,
			botCard: gone ? null : m.botCard,
			blobUrl: gone ? null : m.blobUrl,
			fileName: gone ? null : m.fileName,
			fileSize: gone ? null : m.fileSize,
			mimeType: gone ? null : m.mimeType,
			buttons: gone ? null : m.buttons,
			components: gone ? null : m.components,
			entities: gone ? null : m.entities,
			editTime: m.editTime,
		}
	}
}
