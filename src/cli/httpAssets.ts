import { createHash } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { brotliCompressSync, constants as zlibConstants, gzipSync } from 'node:zlib'

export interface StaticAsset {
	raw: Buffer
	etag: string
	gzip?: Buffer
	br?: Buffer
}

export interface StaticAssetResponseOptions {
	contentType: string
	cacheControl: string
	/** 可壓縮的文字資產才開啟（PNG / 音檔略過） */
	compress?: boolean
	/** 支援 Range（206）；iOS 播放音訊需要。不可與 compress 併用 */
	ranges?: boolean
}

export interface StaticAssetRequestInfo {
	acceptEncoding?: string
	ifNoneMatch?: string | string[]
	range?: string
}

export interface BuiltAssetResponse {
	status: number
	headers: Record<string, string | number>
	body: Buffer | null
}

export function createStaticAsset(content: Buffer | string): StaticAsset {
	const raw = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8')
	const etag = `"${createHash('sha1').update(raw).digest('base64url').slice(0, 18)}"`
	return { raw, etag }
}

function pickEncoding(acceptEncoding: string): 'br' | 'gzip' | null {
	const accepted = acceptEncoding
		.toLowerCase()
		.split(',')
		.map((part) => {
			const [name, ...params] = part.trim().split(';')
			const qParam = params.map((p) => p.trim()).find((p) => p.startsWith('q='))
			const q = qParam ? Number(qParam.slice(2)) : 1
			return { name: (name || '').trim(), q: Number.isFinite(q) ? q : 0 }
		})
	for (const encoding of ['br', 'gzip'] as const) {
		const match = accepted.find((item) => item.name === encoding && item.q > 0)
		if (match) return encoding
	}
	return null
}

function compressAsset(asset: StaticAsset, encoding: 'br' | 'gzip'): Buffer {
	if (encoding === 'gzip') {
		if (!asset.gzip) asset.gzip = gzipSync(asset.raw, { level: 6 })
		return asset.gzip
	}
	if (!asset.br) {
		asset.br = brotliCompressSync(asset.raw, {
			params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 4 },
		})
	}
	return asset.br
}

function matchesEtag(ifNoneMatch: string | string[] | undefined, etag: string): boolean {
	if (!ifNoneMatch) return false
	const raw = Array.isArray(ifNoneMatch) ? ifNoneMatch.join(',') : ifNoneMatch
	return raw.split(',').some((candidate) => {
		const tag = candidate.trim()
		return tag === '*' || tag === etag || tag === `W/${etag}`
	})
}

export function buildStaticAssetResponse(
	asset: StaticAsset,
	opts: StaticAssetResponseOptions,
	reqInfo: StaticAssetRequestInfo = {},
): BuiltAssetResponse {
	const headers: Record<string, string | number> = {
		'Content-Type': opts.contentType,
		'Cache-Control': opts.cacheControl,
		ETag: asset.etag,
		'X-Content-Type-Options': 'nosniff',
	}
	let encoding: 'br' | 'gzip' | null = null
	if (opts.compress) {
		headers.Vary = 'Accept-Encoding'
		encoding = pickEncoding(reqInfo.acceptEncoding || '')
	}
	if (matchesEtag(reqInfo.ifNoneMatch, asset.etag)) {
		return { status: 304, headers, body: null }
	}
	if (opts.ranges) {
		headers['Accept-Ranges'] = 'bytes'
		const size = asset.raw.length
		const m = /^bytes=(\d*)-(\d*)$/.exec(reqInfo.range || '')
		if (m && (m[1] || m[2])) {
			const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]))
			const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1
			if (start > end) {
				headers['Content-Range'] = `bytes */${size}`
				return { status: 416, headers, body: null }
			}
			const part = asset.raw.subarray(start, end + 1)
			headers['Content-Range'] = `bytes ${start}-${end}/${size}`
			headers['Content-Length'] = part.length
			return { status: 206, headers, body: part }
		}
	}
	const body = encoding ? compressAsset(asset, encoding) : asset.raw
	if (encoding) headers['Content-Encoding'] = encoding
	headers['Content-Length'] = body.length
	return { status: 200, headers, body }
}

export function sendStaticAsset(
	req: IncomingMessage,
	res: ServerResponse,
	asset: StaticAsset,
	opts: StaticAssetResponseOptions,
): void {
	const response = buildStaticAssetResponse(asset, opts, {
		acceptEncoding: req.headers['accept-encoding'],
		ifNoneMatch: req.headers['if-none-match'],
		range: req.headers.range,
	})
	res.writeHead(response.status, response.headers)
	if (response.body && req.method !== 'HEAD') res.end(response.body)
	else res.end()
}
