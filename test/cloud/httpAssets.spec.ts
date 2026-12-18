import { brotliDecompressSync, gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import {
	buildStaticAssetResponse,
	createStaticAsset,
	sendStaticAsset,
} from '../../src/cli/httpAssets'
import { TETRIS_CLIENT_JS } from '../../src/cli/h5-tetris-client'

describe('httpAssets', () => {
	const asset = createStaticAsset('console.log("iron slug")\n'.repeat(40))
	const opts = {
		contentType: 'application/javascript; charset=utf-8',
		cacheControl: 'public, max-age=31536000, immutable',
		compress: true,
	}

	it('returns stable content-hash ETags and compresses br/gzip when accepted', () => {
		expect(createStaticAsset(asset.raw).etag).toBe(asset.etag)
		const br = buildStaticAssetResponse(asset, opts, { acceptEncoding: 'gzip, deflate, br' })
		expect(br.status).toBe(200)
		expect(br.headers['Content-Encoding']).toBe('br')
		expect(br.headers.Vary).toBe('Accept-Encoding')
		expect(br.headers['Cache-Control']).toBe(opts.cacheControl)
		expect(brotliDecompressSync(br.body!).toString('utf8')).toBe(asset.raw.toString('utf8'))

		const gz = buildStaticAssetResponse(asset, opts, { acceptEncoding: 'gzip;q=0.8' })
		expect(gz.headers['Content-Encoding']).toBe('gzip')
		expect(gunzipSync(gz.body!).toString('utf8')).toBe(asset.raw.toString('utf8'))

		const plain = buildStaticAssetResponse(asset, opts, {})
		expect(plain.headers['Content-Encoding']).toBeUndefined()
		expect(plain.headers['Content-Length']).toBe(asset.raw.length)
	})

	it('returns 304 for matching If-None-Match (strong, weak or *)', () => {
		for (const ifNoneMatch of [asset.etag, 'W/' + asset.etag, '"other", ' + asset.etag, '*']) {
			const res = buildStaticAssetResponse(asset, opts, { ifNoneMatch })
			expect(res.status).toBe(304)
			expect(res.body).toBeNull()
			expect(res.headers.ETag).toBe(asset.etag)
		}
		const miss = buildStaticAssetResponse(asset, opts, { ifNoneMatch: '"stale"' })
		expect(miss.status).toBe(200)
	})

	it('skips compression for PNG/audio and honours HEAD requests without body', () => {
		const png = buildStaticAssetResponse(
			asset,
			{ contentType: 'image/png', cacheControl: 'public, max-age=300', compress: false },
			{ acceptEncoding: 'br, gzip' },
		)
		expect(png.headers['Content-Encoding']).toBeUndefined()
		expect(png.headers.Vary).toBeUndefined()
		expect(png.body).toBe(asset.raw)

		let ended = false
		let bodySent = false
		const fakeRes = {
			writeHead() {},
			end(body?: Buffer) {
				ended = true
				bodySent = Boolean(body)
			},
		} as unknown as Parameters<typeof sendStaticAsset>[1]
		sendStaticAsset(
			{ method: 'HEAD', headers: {} } as unknown as Parameters<typeof sendStaticAsset>[0],
			fakeRes,
			asset,
			opts,
		)
		expect(ended).toBe(true)
		expect(bodySent).toBe(false)
	})

	it('tetris client JS parses cleanly and exposes persisted prefs, garbage offset and gamepad/reducedMotion', () => {
		expect(() => new Function(TETRIS_CLIENT_JS)).not.toThrow()
		expect(TETRIS_CLIENT_JS).toContain("TETRIS_PREFS_KEY = 'tetris.prefs.v1'")
		expect(TETRIS_CLIENT_JS).toContain('pendingGarbage')
		expect(TETRIS_CLIENT_JS).toContain('OFFSET')
		expect(TETRIS_CLIENT_JS).toContain('readGamepad')
		expect(TETRIS_CLIENT_JS).toContain('reducedMotion')
	})
})
