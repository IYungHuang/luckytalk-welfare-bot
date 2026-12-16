// H5 示範頁＋它自己的後端：驗 §17.3 的 initData，並提供 §17.7 bridge 的手動測試按鈕。
// 用途：端到端驗「假後端簽發 launchUrl → 客戶端開 H5 → H5 後端以 BOT token 驗簽」。
//
//   BOT_TOKEN=ltbot-dev CERT=srv.pem KEY=srv.key PORT=8443 pnpm h5
//
// 網域須通過 §17.1（不可 localhost／IP）：用 h5.localtest.me（公開 DNS 解析到 127.0.0.1），
// 憑證要簽給這個主機名，而且客戶端要信任簽發它的 CA。

import { createHmac, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:https'
import { pathToFileURL } from 'node:url'

const token = process.env.BOT_TOKEN ?? 'ltbot-dev'
const port = Number(process.env.PORT ?? 8443)

/** H5 後端驗簽：取收到的全部鍵（排除 hash）依字母序重組，並驗 authDate 未逾 5 分鐘 */
export function verifyInitData(initData: string, apiToken: string, nowMs = Date.now()) {
	const fields: Record<string, string> = {}
	if (!initData || !apiToken) {
		return { hashOk: false, fresh: false, ageSec: NaN, fields }
	}
	for (const kv of initData.split('&')) {
		const i = kv.indexOf('=')
		if (i > 0) {
			try {
				fields[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1))
			} catch {
				return { hashOk: false, fresh: false, ageSec: NaN, fields: {} }
			}
		}
	}
	const { hash, ...rest } = fields
	const dcs = Object.keys(rest)
		.sort()
		.map((k) => `${k}=${rest[k]}`)
		.join('\n')
	const secret = createHmac('sha256', 'LTWebAppData').update(apiToken, 'utf8').digest()
	const want = createHmac('sha256', secret).update(dcs, 'utf8').digest('hex')
	const hashOk =
		typeof hash === 'string' &&
		hash.length === want.length &&
		timingSafeEqual(Buffer.from(want, 'utf8'), Buffer.from(hash, 'utf8'))
	const ageSec = Math.floor(nowMs / 1000) - Number(rest.authDate)
	return {
		hashOk,
		fresh: Number.isFinite(ageSec) && ageSec >= 0 && ageSec <= 300,
		ageSec,
		fields: rest,
	}
}

const page = `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>H5 示範</title>
<style>body{font:14px system-ui;margin:16px}button{margin:4px 4px 4px 0;padding:6px 10px}
pre{background:#8882;padding:8px;white-space:pre-wrap;word-break:break-all}</style></head><body>
<h3>LuckyTalk H5 示範</h3>
<div id="verify">驗簽中…</div>
<div id="bridge"></div>
<div>
<button id="b-open">openLink</button>
<button id="b-confirm">enableClosingConfirmation</button>
<button id="b-refresh">getInitData() (v1.2)</button>
<button id="b-close">close()</button>
</div>
<pre id="log"></pre>
<script>
const log = (s) => (document.getElementById('log').textContent += s + '\\n')
const api = window.LuckyTalkWebApp
const bridgeEl = document.getElementById('bridge')
if (!api) bridgeEl.textContent = 'bridge 不存在（H5 視為 0.0）'
else api.getTheme().then((t) => (bridgeEl.textContent = 'bridge ' + api.version + '，主題 ' + t))
function renderVerify(v) {
  const el = document.getElementById('verify')
  const f = v.fields || {}
  el.textContent = (v.hashOk && v.fresh ? '✅ 驗簽通過' : '❌ 驗簽失敗') +
    '（hash ' + v.hashOk + '，' + v.ageSec + ' 秒前簽發，role=' + (f.role || '-') + '，memberCount=' + (f.memberCount || '-') + '）'
  log(JSON.stringify(f, null, 2))
}
const m = /(?:^#|&)ltWebAppData=([^&]*)/.exec(location.hash)
const initData = m ? decodeURIComponent(m[1]) : ''
fetch('/verify', { method: 'POST', body: initData })
  .then((r) => r.json())
  .then(renderVerify)
document.getElementById('b-open').onclick = () => api && api.openLink('https://example.org/FROM-H5')
document.getElementById('b-confirm').onclick = () => { api && api.enableClosingConfirmation(); log('confirm on') }
document.getElementById('b-refresh').onclick = async () => {
  if (!api || !api.getInitData) { log('bridge 不支援 getInitData (需 >= 1.2)'); return }
  try {
    const fresh = await api.getInitData()
    const v = await fetch('/verify', { method: 'POST', body: fresh }).then((r) => r.json())
    log('--- getInitData() 重簽 ---')
    renderVerify(v)
  } catch (e) {
    log('getInitData 失敗: ' + (e && e.code ? e.code : String(e)))
  }
}
document.getElementById('b-close').onclick = () => api && api.close()
</script></body></html>`

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const cert = readFileSync(process.env.CERT ?? 'srv.pem')
	const key = readFileSync(process.env.KEY ?? 'srv.key')
	createServer({ cert, key }, (req, res) => {
		if (req.method === 'POST' && req.url === '/verify') {
			let body = ''
			req.on('data', (c) => (body += c))
			req.on('end', () => {
				const v = verifyInitData(body, token)
				console.log(
					`[verify] hashOk=${v.hashOk} fresh=${v.fresh} uid=${v.fields.uid ?? '-'} role=${v.fields.role ?? '-'} memberCount=${v.fields.memberCount ?? '-'}`,
				)
				res.writeHead(200, { 'Content-Type': 'application/json' })
				res.end(JSON.stringify(v))
			})
			return
		}
		res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
		res.end(page)
	}).listen(port, '127.0.0.1', () => console.log(`h5 demo on https://h5.localtest.me:${port}/`))
}
