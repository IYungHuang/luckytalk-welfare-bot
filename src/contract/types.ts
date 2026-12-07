// 型別依據：LuckyTalk 雙向 BOT 契約 bot-two-way-api-contract.md v0.11.0
// （micro-desktop-gp 分支 feat/bot-fullfunction）。

/** §0.2 回應信封。BOT 服務用 `message`（桌面 global.d.ts 的 ResType 註解） */
export interface Envelope<T> {
	code: number
	message: string | null
	data: T
}

/** §6 錯誤碼 */
export const Code = {
	OK: 1,
	B1_UNAUTHORIZED: -11001,
	B3_DISABLED: -11003,
	B4_REPLY_DISABLED: -11004,
	B5_SUPERSEDED: -11005,
	B6_BAD_PARAM: -11006,
	B7_NO_ROOM: -11007,
	B8_BAD_REF: -11008,
	B9_BAD_MENTION: -11009,
	B10_BAD_CARD: -11010,
	B11_BAD_UPLOAD: -11011,
	B12_TOO_MANY_ENTITIES: -11012,
	B13_NO_HISTORY_SCOPE: -11013,
	B14_WEBHOOK_MODE: -11014,
	RATE_LIMITED: -11020,
	I1_BAD_BUTTONS: -11101,
	I2_NOT_MEMBER: -11102,
	I3_BAD_MESSAGE: -11103,
	I4_BOT_UNAVAILABLE: -11104,
	I5_BAD_OPTION: -11105,
	I6_NOT_ALLOWED: -11106,
	I7_TOO_FREQUENT: -11107,
	I8_NO_INTERACTION: -11108,
	I9_EXPIRED: -11109,
	I10_NOTHING_TO_EDIT: -11110,
	I11_BAD_EDIT_TARGET: -11111,
	I12_NOT_EDITABLE: -11112,
	I13_EDIT_TOO_LATE: -11113,
	I14_LABEL_NOT_IN_CONTENT: -11114,
	I15_WEBAPP_SUSPENDED: -11115,
	I16_WEBAPP_BLOCKED: -11116,
	M1_FORBIDDEN: -10007,
	M3_NO_BOT: -10010,
	M9_BAD_DOMAINS: -11209,
	M10_BAD_CALLBACK: -11210,
	M11_DOMAIN_BLOCKED: -11211,
} as const

/** §15.1 */
export interface MessageEntity {
	type: 'bold' | 'italic' | 'strike' | 'code' | 'pre' | 'blockquote' | 'textLink'
	offset: number
	length: number
	language?: string
	url?: string
}

/** §8.1 */
export interface Button {
	id: string
	label: string
	style?: 'primary' | 'secondary' | 'danger' | null
	url?: string | null
	webApp?: { url: string; title?: string } | null
	allowedUids?: string[] | null
}

/** §16.2 */
export interface SelectOption {
	value: string
	label: string
	description?: string
}

export interface FormField {
	name: string
	label: string
	inputType: 'text' | 'textarea' | 'select'
	required?: boolean
	placeholder?: string
	maxLength?: number
	defaultValue?: string
	options?: SelectOption[]
}

export interface SelectComponent {
	kind: 'select'
	id: string
	placeholder?: string
	options: SelectOption[]
	minValues?: number
	maxValues?: number
	allowedUids?: string[] | null
}

export interface FormButtonComponent {
	kind: 'formButton'
	id: string
	label: string
	style?: 'primary' | 'secondary' | 'danger' | null
	allowedUids?: string[] | null
	modal: { title: string; submitLabel?: string; fields: FormField[] }
}

export interface ChecklistItem {
	value: string
	label: string
	checked?: boolean
}

export interface ChecklistComponent {
	kind: 'checklist'
	id: string
	title?: string
	items: ChecklistItem[]
	allowedUids?: string[] | null
}

export type BotComponent = SelectComponent | FormButtonComponent | ChecklistComponent

/** §16.1 通用結構化卡片 */
export interface GenericBotCard {
	v: 1
	kind: 'generic'
	title: string
	subtitle?: string
	color?: 'info' | 'success' | 'warning' | 'danger' | 'neutral'
	fields?: Array<{
		name: string
		value: string
		inline?: boolean
	}>
	image?: {
		uploadId?: string
		filePath?: string
		alt?: string
	}
	link?: {
		label?: string
		url: string
	}
	footer?: string
	table?: {
		headers: string[]
		align?: Array<'left' | 'center' | 'right'>
		rows: string[][]
	}
}

/** §4.2 + §8.5 + §10.3 + §15.7 + §16.2 */
export interface BotMessage {
	roomId: number
	messageId: number
	threadRootId: string | null
	replyMessageId: number | null
	sendUid: string
	senderIsBot: boolean
	sendTime: number
	type: number
	content: string | null
	tagUidList: Array<{ key: string; uid: string }> | null
	atAll: boolean
	botCard: object | null
	blobUrl: string | null
	fileName: string | null
	fileSize: number | null
	mimeType: string | null
	buttons: Button[][] | null
	components: BotComponent[] | null
	entities: MessageEntity[] | null
	editTime: number | null
}

/** §9.4 + §16.3 */
export interface InteractionUpdate {
	updateId: number
	kind: 'interaction'
	interactionId: string
	roomId: number
	messageId: number
	threadRootId: string | null
	buttonId: string
	presserUid: string
	deadlineAt: number
	componentKind?: 'button' | 'select' | 'form' | 'checklist'
	values?: string[]
	formValues?: Record<string, string>
}

/** §19.1（v0.8.1 補上形狀） */
export interface CommandUpdate {
	updateId: number
	kind: 'command'
	interactionId: string
	roomId: number
	threadRootId: string | null
	presserUid: string
	command: string
	args: string | null
	deadlineAt: number
	/** [§19.1 v0.9.1] invoke 受理當下該房的有效人類成員數 */
	memberCount: number
}

export interface MessageUpdate {
	updateId: number
	kind: 'message'
	message: BotMessage
	trigger: 'mention' | 'reply' | 'thread' | 'scope_all' | 'direct'
	botStreak: number
}

export interface MessageWithdrawnUpdate {
	updateId: number
	kind: 'message_withdrawn'
	roomId: number
	messageId: number
}

export interface MessageEditedUpdate {
	updateId: number
	kind: 'message_edited'
	message: BotMessage
}

export type Update =
	MessageUpdate | InteractionUpdate | CommandUpdate | MessageWithdrawnUpdate | MessageEditedUpdate

/** §4.3 request */
export interface SendRequest {
	clientMsgId: string
	roomId: number
	content?: string
	replyMessageId?: number
	threadRootId?: string
	threadRootMessageId?: number
	mentions?: string[]
	botCard?: object
	uploadId?: string
	parseMode?: 'markdown'
	buttons?: Button[][]
	components?: BotComponent[]
}

export interface SendResult {
	roomId: number
	messageId: number
	sendTime: number
	threadRootId: string | null
}

/** §10.1 request：缺席＝不變、null＝移除 */
export interface EditRequest {
	roomId: number
	messageId: number
	content?: string | null
	botCard?: object | null
	buttons?: Button[][] | null
	components?: BotComponent[] | null
	parseMode?: 'markdown'
}

export interface EditResult {
	roomId: number
	messageId: number
	editTime: number
}

/** §19.1 */
export interface BotCommand {
	name: string
	description: string
	argsHint?: string
}

/** §9.6 */
export interface InteractionResult {
	interactionId: string
	roomId: number
	messageId: number | null
	buttonId: string | null
	command?: string
	result: 'acked' | 'expired'
	text: string | null
}

/** §18.1 */
export interface DeleteRequest {
	roomId: number
	messageId: number
}

export interface DeleteResult {
	roomId: number
	messageId: number
	deletedAt: number
}

/** §18.2 */
export interface HistoryQuery {
	roomId: number
	threadRootId?: string
	beforeMessageId?: number
	limit?: number
}

/** §18.3 */
export interface ReactionRequest {
	roomId: number
	messageId: number
	emoji: string
	action: 'add' | 'remove'
}

export interface ReactionResult {
	roomId: number
	messageId: number
	emoji: string
	action: 'add' | 'remove'
}

/** §11.1 */
export interface TypingRequest {
	roomId: number
	threadRootId?: string
}

/** §19.2 */
export interface EphemeralRequest {
	roomId: number
	targetUid: string
	content: string
	parseMode?: 'markdown'
	threadRootId?: string
	buttons?: Button[][]
}

export interface EphemeralResult {
	ephemeralId: string
	sendTime: number
}

/** §4.4 */
export interface UploadInitRequest {
	roomId: number
	fileName: string
	fileSize: number
	originalFileSize: number
	mimeType: string
	isCompressed: boolean
	threadRootId?: string
}

export interface UploadInitResult {
	uploadId: string
	chunkSize: number
	totalChunks: number
}

export interface UploadChunkResult {
	uploadedBytes: number
	etag: string
}

export interface UploadChunksResult {
	uploadId: string
	completedChunks: number[]
	totalChunks: number
}
