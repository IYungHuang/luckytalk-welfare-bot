// [§4.4] 上傳檔案、[§4.5] 下載檔案

import { createHash, randomUUID } from 'node:crypto'
import { Code } from '../contract/types'
import { fail, ok, tooMany, type BotRec, type HttpResult, type State } from './state'

const CHUNK_SIZE = 5 * 1024 * 1024
const isStr = (v: unknown): v is string => typeof v === 'string'
const isId = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0

export function uploadInit(state: State, bot: BotRec, body: Record<string, unknown>): HttpResult {
	const w = state.limiter.hit(`other:${bot.botId}`, 120, 60_000)
	if (w !== null) return tooMany(w)

	if (!isId(body.roomId) || !isStr(body.fileName) || !body.fileName.trim()) {
		return fail(Code.B6_BAD_PARAM)
	}
	if (!Number.isSafeInteger(body.fileSize) || (body.fileSize as number) <= 0) {
		return fail(Code.B6_BAD_PARAM)
	}
	if (!isStr(body.mimeType) || !body.mimeType.trim()) {
		return fail(Code.B6_BAD_PARAM)
	}
	const room = state.rooms.get(body.roomId)
	if (!room || (!room.isDm && !room.bots.has(bot.botId))) return fail(Code.B7_NO_ROOM)
	if (
		body.threadRootId != null &&
		(!isStr(body.threadRootId) || !room.threads.has(body.threadRootId))
	) {
		return fail(Code.B8_BAD_REF)
	}

	const fileSize = body.fileSize as number
	const totalChunks = Math.ceil(fileSize / CHUNK_SIZE)
	const uploadId = randomUUID()
	state.uploads.set(uploadId, {
		uploadId,
		botId: bot.botId,
		roomId: room.roomId,
		fileName: body.fileName,
		fileSize,
		mimeType: body.mimeType,
		chunkSize: CHUNK_SIZE,
		totalChunks,
		chunks: new Map(),
		used: false,
	})
	return ok({ uploadId, chunkSize: CHUNK_SIZE, totalChunks })
}

export async function uploadChunk(state: State, bot: BotRec, form: FormData): Promise<HttpResult> {
	const w = state.limiter.hit(`other:${bot.botId}`, 120, 60_000)
	if (w !== null) return tooMany(w)

	const uploadId = form.get('uploadId')
	const chunkIndexRaw = form.get('chunkIndex')
	const chunkFile = form.get('chunk')
	if (
		typeof uploadId !== 'string' ||
		typeof chunkIndexRaw !== 'string' ||
		!(chunkFile instanceof Blob)
	) {
		return fail(Code.B11_BAD_UPLOAD)
	}
	const chunkIndex = Number(chunkIndexRaw)
	const rec = state.uploads.get(uploadId)
	if (!rec || rec.botId !== bot.botId || rec.used) return fail(Code.B11_BAD_UPLOAD)
	if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= rec.totalChunks) {
		return fail(Code.B11_BAD_UPLOAD)
	}
	const buf = Buffer.from(await chunkFile.arrayBuffer())
	const existing = rec.chunks.get(chunkIndex)
	if (existing && !existing.equals(buf)) return fail(Code.B11_BAD_UPLOAD)
	rec.chunks.set(chunkIndex, buf)

	let uploadedBytes = 0
	for (const c of rec.chunks.values()) uploadedBytes += c.length
	const etag = createHash('md5').update(buf).digest('hex')
	return ok({ uploadedBytes, etag })
}

export function uploadChunks(state: State, bot: BotRec, query: URLSearchParams): HttpResult {
	const w = state.limiter.hit(`other:${bot.botId}`, 120, 60_000)
	if (w !== null) return tooMany(w)

	const uploadId = query.get('uploadId') ?? ''
	const rec = state.uploads.get(uploadId)
	if (!rec || rec.botId !== bot.botId) return fail(Code.B11_BAD_UPLOAD)
	return ok({
		uploadId: rec.uploadId,
		completedChunks: [...rec.chunks.keys()].sort((a, b) => a - b),
		totalChunks: rec.totalChunks,
	})
}

export function downloadFile(state: State, bot: BotRec, messageId: number): HttpResult {
	const w = state.limiter.hit(`other:${bot.botId}`, 120, 60_000)
	if (w !== null) return tooMany(w)

	const msg = state.messages.get(messageId)
	if (!msg || msg.withdrawn || !msg.fileData) return { status: 404 }
	const room = state.rooms.get(msg.roomId)
	if (!room || (!room.isDm && !room.bots.has(bot.botId))) return { status: 404 }
	if (!state.deliveries.has(`${bot.botId}:${messageId}`)) return { status: 404 }

	return {
		status: 200,
		rawBody: msg.fileData,
		headers: { 'Content-Type': msg.mimeType ?? 'application/octet-stream' },
	}
}
