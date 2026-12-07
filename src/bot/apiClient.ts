// BOT 端點的 HTTP 客戶端（契約 §0.2、§4）。只認 BASE_URL 與 token。

import type {
	BotCommand,
	BotMessage,
	DeleteRequest,
	DeleteResult,
	EditRequest,
	EditResult,
	Envelope,
	EphemeralRequest,
	EphemeralResult,
	HistoryQuery,
	ReactionRequest,
	ReactionResult,
	SendRequest,
	SendResult,
	TypingRequest,
	Update,
	UploadChunkResult,
	UploadChunksResult,
	UploadInitRequest,
	UploadInitResult,
} from '../contract/types'

export class ApiError extends Error {
	constructor(
		public status: number,
		public code: number | null,
	) {
		super(`HTTP ${status} code ${code}`)
	}
}

export class Superseded extends Error {}

export type Sleep = (ms: number, signal?: AbortSignal) => Promise<void>

export const realSleep: Sleep = (ms, signal) =>
	new Promise((resolve, reject) => {
		const t = setTimeout(resolve, ms)
		signal?.addEventListener('abort', () => {
			clearTimeout(t)
			reject(signal.reason)
		})
	})

export class ApiClient {
	constructor(
		private baseUrl: string,
		private token: string,
		private sleep: Sleep = realSleep,
		private maxRetries = 5,
	) {}

	private async call<T>(
		method: string,
		path: string,
		body?: unknown,
		signal?: AbortSignal,
	): Promise<Envelope<T>> {
		for (let attempt = 0; ; attempt++) {
			const res = await fetch(this.baseUrl.replace(/\/$/, '') + path, {
				method,
				signal,
				headers: {
					Authorization: `Bot ${this.token}`,
					...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
				},
				body: body === undefined ? undefined : JSON.stringify(body),
			})
			const text = await res.text()
			const env = text ? (JSON.parse(text) as Envelope<T>) : null
			// [§0.2] 429 必帶 Retry-After（秒）。照它等，再重送
			if (res.status === 429 && attempt < this.maxRetries) {
				const sec = Number(res.headers.get('retry-after') ?? '1')
				await this.sleep(Math.max(1, Number.isFinite(sec) ? sec : 1) * 1000, signal)
				continue
			}
			if (res.status === 409) throw new Superseded() // [§4.2] 被同一支 BOT 的新請求取代
			if (res.status !== 200 || !env) throw new ApiError(res.status, env?.code ?? null)
			return env // 業務錯誤（code ≠ 1）交給呼叫端判斷
		}
	}

	getUpdates(offset: number | undefined, timeout: number, signal?: AbortSignal) {
		const q = new URLSearchParams({ timeout: String(timeout) })
		if (offset !== undefined) q.set('offset', String(offset))
		return this.call<Update[]>('GET', `/api/bot/v1/updates?${q}`, undefined, signal)
	}

	send(req: SendRequest) {
		return this.call<SendResult>('POST', '/api/bot/v1/messages/send', req)
	}

	edit(req: EditRequest) {
		return this.call<EditResult>('POST', '/api/bot/v1/messages/edit', req)
	}

	ack(interactionId: string, text?: string) {
		return this.call<null>('POST', '/api/bot/v1/interactions/ack', {
			interactionId,
			...(text ? { text } : {}),
		})
	}

	setCommands(commands: BotCommand[]) {
		return this.call<{ commands: BotCommand[] }>('POST', '/api/bot/v1/commands/set', { commands })
	}

	deleteMessage(req: DeleteRequest) {
		return this.call<DeleteResult>('POST', '/api/bot/v1/messages/delete', req)
	}

	getHistory(q: HistoryQuery) {
		const params = new URLSearchParams({ roomId: String(q.roomId) })
		if (q.threadRootId !== undefined) params.set('threadRootId', q.threadRootId)
		if (q.beforeMessageId !== undefined) params.set('beforeMessageId', String(q.beforeMessageId))
		if (q.limit !== undefined) params.set('limit', String(q.limit))
		return this.call<BotMessage[]>('GET', `/api/bot/v1/messages/history?${params}`)
	}

	setReaction(req: ReactionRequest) {
		return this.call<ReactionResult>('POST', '/api/bot/v1/messages/reaction', req)
	}

	typing(req: TypingRequest) {
		return this.call<null>('POST', '/api/bot/v1/typing', req)
	}

	sendEphemeral(req: EphemeralRequest) {
		return this.call<EphemeralResult>('POST', '/api/bot/v1/messages/ephemeral', req)
	}

	uploadInit(req: UploadInitRequest) {
		return this.call<UploadInitResult>('POST', '/api/bot/v1/files/upload/init', req)
	}

	async uploadChunk(
		uploadId: string,
		chunkIndex: number,
		data: Uint8Array,
		fileName = 'chunk.bin',
	): Promise<Envelope<UploadChunkResult>> {
		for (let attempt = 0; ; attempt++) {
			const form = new FormData()
			form.append('uploadId', uploadId)
			form.append('chunkIndex', String(chunkIndex))
			form.append('chunk', new Blob([new Uint8Array(data)]), fileName)
			const res = await fetch(this.baseUrl.replace(/\/$/, '') + '/api/bot/v1/files/upload/chunk', {
				method: 'POST',
				headers: { Authorization: `Bot ${this.token}` },
				body: form,
			})
			const text = await res.text()
			const env = text ? (JSON.parse(text) as Envelope<UploadChunkResult>) : null
			if (res.status === 429 && attempt < this.maxRetries) {
				const sec = Number(res.headers.get('retry-after') ?? '1')
				await this.sleep(Math.max(1, Number.isFinite(sec) ? sec : 1) * 1000)
				continue
			}
			if (res.status !== 200 || !env) throw new ApiError(res.status, env?.code ?? null)
			return env
		}
	}

	uploadChunks(uploadId: string) {
		const q = new URLSearchParams({ uploadId })
		return this.call<UploadChunksResult>('GET', `/api/bot/v1/files/upload/chunks?${q}`)
	}

	async uploadFile(
		roomId: number,
		fileName: string,
		mimeType: string,
		data: Uint8Array,
		threadRootId?: string,
	): Promise<string> {
		const init = await this.uploadInit({
			roomId,
			fileName,
			fileSize: data.byteLength,
			originalFileSize: data.byteLength,
			mimeType,
			isCompressed: false,
			...(threadRootId ? { threadRootId } : {}),
		})
		if (init.code !== 1) throw new Error(`uploadInit failed code=${init.code}`)
		const { uploadId, chunkSize, totalChunks } = init.data
		for (let i = 0; i < totalChunks; i++) {
			const slice = data.subarray(i * chunkSize, Math.min(data.byteLength, (i + 1) * chunkSize))
			const cr = await this.uploadChunk(uploadId, i, slice, fileName)
			if (cr.code !== 1) throw new Error(`uploadChunk ${i} failed code=${cr.code}`)
		}
		const chk = await this.uploadChunks(uploadId)
		if (chk.code !== 1 || chk.data.completedChunks.length !== totalChunks) {
			throw new Error(`uploadChunks incomplete code=${chk.code}`)
		}
		return uploadId
	}

	async downloadFile(
		messageId: number,
	): Promise<
		{ ok: true; data: Buffer; contentType: string | null } | { ok: false; status: number }
	> {
		const res = await fetch(this.baseUrl.replace(/\/$/, '') + `/api/bot/v1/files/${messageId}`, {
			method: 'GET',
			headers: { Authorization: `Bot ${this.token}` },
		})
		if (!res.ok) return { ok: false, status: res.status }
		const buf = Buffer.from(await res.arrayBuffer())
		return { ok: true, data: buf, contentType: res.headers.get('content-type') }
	}
}
