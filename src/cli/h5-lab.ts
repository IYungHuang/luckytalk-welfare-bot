// LuckyTalk 複雜 H5 全功能測試站（桌面＋手機通用）
//
// 兩種啟動方式：
//   1. 配 Cloudflare Tunnel / ngrok（推薦，正式 443 HTTPS，桌面與 iOS/Android 免裝 CA）：
//        BOT_TOKEN=<token> BOT_API_BASE=https://your-api.example.com PORT=8790 pnpm h5:lab
//        cloudflared tunnel --url http://127.0.0.1:8790
//   2. 本機自簽 HTTPS（限本機或已裝測試 CA 的裝置）：
//        BOT_TOKEN=<token> CERT=srv.pem KEY=srv.key PORT=8443 pnpm h5:lab
//
// 之後在 LuckyTalk 桌面版 BOT 詳細頁把主機名加入「允許網域」，在聊天室打：
//   /h5 https://<你的網域>/

import { createHmac, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import {
	createServer as createHttpServer,
	type IncomingMessage,
	type Server as HttpServer,
	type ServerResponse,
} from 'node:http'
import { createServer as createHttpsServer } from 'node:https'
import { pathToFileURL } from 'node:url'
import { verifyInitData } from './h5-demo.js'
import { handleTttRequest } from './h5-ttt.js'
import { attachArcadeWebSocket, getMetalClientJs, handleArcadeRequest, renderArcadeHtml } from './h5-arcade.js'

const isProduction = process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE)
const token = process.env.BOT_TOKEN ?? (isProduction ? '' : 'ltbot-dev')
/** 以本機 BOT_TOKEN 簽一張假身分 initData（僅開發測試用；同 room/message → 同一個拼盤 hub） */
function signDevInitData(uid: string, name: string): string {
	const fields: Record<string, string> = {
		uid,
		roomId: '1',
		messageId: '1',
		authDate: String(Math.floor(Date.now() / 1000)),
		user: JSON.stringify({ nickName: name }),
	}
	const dcs = Object.keys(fields)
		.sort()
		.map((k) => `${k}=${fields[k]}`)
		.join('\n')
	const secret = createHmac('sha256', 'LTWebAppData').update(token, 'utf8').digest()
	const hash = createHmac('sha256', secret).update(dcs, 'utf8').digest('hex')
	return [
		...Object.entries(fields).map(([k, v]) => `${k}=${encodeURIComponent(v)}`),
		`hash=${hash}`,
	].join('&')
}

const enableH5Lab = process.env.ENABLE_H5_LAB === 'true' || !isProduction
const botApiBase = (process.env.BOT_API_BASE ?? '').replace(/\/+$/, '')
const certPath = process.env.CERT
const keyPath = process.env.KEY
const useHttps = Boolean(certPath && keyPath)
const host = process.env.HOST ?? '0.0.0.0'
const port = Number(process.env.PORT ?? (useHttps ? 8443 : 8080))

let activeSseClients = 0

function readBody(req: IncomingMessage, maxBytes = 2 * 1024 * 1024): Promise<Buffer> {
	return new Promise((resolve, reject) => {
		const chunks: Buffer[] = []
		let total = 0
		req.on('data', (c: Buffer) => {
			total += c.length
			if (total > maxBytes) {
				reject(new Error('PAYLOAD_TOO_LARGE'))
				req.destroy()
				return
			}
			chunks.push(c)
		})
		req.on('end', () => resolve(Buffer.concat(chunks)))
		req.on('error', reject)
	})
}

function json(res: ServerResponse, status: number, data: unknown) {
	res.writeHead(status, {
		'Content-Type': 'application/json; charset=utf-8',
		'Cache-Control': 'no-store',
		'X-Content-Type-Options': 'nosniff',
	})
	res.end(JSON.stringify(data))
}

const PNG_1X1 = Buffer.from(
	'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
	'base64',
)

const PAGE2_HTML = `<!doctype html>
<html lang="zh-Hant"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>H5 Lab — Page 2</title>
<style>
  body{font:15px/1.5 -apple-system,BlinkMacSystemFont,sans-serif;margin:0;padding:calc(16px + env(safe-area-inset-top)) 16px calc(24px + env(safe-area-inset-bottom));background:#11161d;color:#e6edf3}
  a,button{display:inline-block;margin:8px 8px 0 0;padding:10px 14px;border-radius:8px;border:1px solid #30363d;background:#1f2937;color:#fff;text-decoration:none;font-size:14px;cursor:pointer}
</style>
</head><body>
  <h2>Page 2（跨頁導覽測試）</h2>
  <p>如果上一頁開啟了 <code>enableClosingConfirmation()</code>，跳來這頁後按關閉鈕（X）或手機返回鍵，應該<strong>直接關閉、不再彈確認框</strong>。</p>
  <a href="/">← 回測試主頁</a>
  <button onclick="window.LuckyTalkWebApp && window.LuckyTalkWebApp.close()">呼叫 close()</button>
</body></html>`

const LAB_HTML = `<!doctype html>
<html lang="zh-Hant"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>LuckyTalk H5 全功能測試站</title>
<style>
  :root{--bg:#f6f7f9;--card:#fff;--fg:#111827;--muted:#6b7280;--bd:#d1d5db;--pri:#2563eb;--ok:#059669;--err:#dc2626}
  :root[data-theme="dark"]{--bg:#111419;--card:#1b2028;--fg:#eef2f6;--muted:#9aa5b4;--bd:#2e3744;--pri:#3b82f6;--ok:#10b981;--err:#f87171}
  *{box-sizing:border-box}
  body{margin:0;font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:var(--bg);color:var(--fg);padding:calc(12px + env(safe-area-inset-top)) 12px calc(28px + env(safe-area-inset-bottom))}
  h1{font-size:17px;margin:0 0 8px}
  .bar{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}
  .pill{font-size:12px;padding:3px 8px;border-radius:999px;border:1px solid var(--bd);background:var(--card);color:var(--muted)}
  .pill.ok{color:var(--ok);border-color:var(--ok)}
  .pill.err{color:var(--err);border-color:var(--err)}
  .tabs{display:flex;gap:6px;overflow-x:auto;padding-bottom:6px;margin-bottom:10px;-webkit-overflow-scrolling:touch}
  .tab{flex:0 0 auto;padding:7px 12px;border-radius:8px;border:1px solid var(--bd);background:var(--card);color:var(--fg);cursor:pointer;font-size:13px}
  .tab.active{background:var(--pri);color:#fff;border-color:var(--pri)}
  .card{background:var(--card);border:1px solid var(--bd);border-radius:10px;padding:12px;margin-bottom:10px}
  .card h2{font-size:14px;margin:0 0 8px}
  .row{display:flex;flex-wrap:wrap;gap:6px;margin:6px 0}
  button,a.btn{padding:8px 11px;border-radius:8px;border:1px solid var(--bd);background:var(--bg);color:var(--fg);font-size:13px;cursor:pointer;text-decoration:none;display:inline-block}
  button.pri{background:var(--pri);color:#fff;border-color:var(--pri)}
  button.err{border-color:var(--err);color:var(--err)}
  input[type=text],textarea,select{width:100%;padding:8px 10px;border-radius:8px;border:1px solid var(--bd);background:var(--bg);color:var(--fg);font-size:14px;margin:4px 0}
  pre{background:var(--bg);border:1px solid var(--bd);border-radius:8px;padding:8px;font-size:12px;white-space:pre-wrap;word-break:break-all;max-height:220px;overflow:auto;margin:6px 0 0}
  .panel{display:none}.panel.active{display:block}
  .muted{color:var(--muted);font-size:12px}
</style>
</head><body>
  <h1>LuckyTalk H5 全功能測試站</h1>
  <div class="bar">
    <span id="p-bridge" class="pill">Bridge: 偵測中</span>
    <span id="p-verify" class="pill">驗簽: 等待中</span>
    <span id="p-theme" class="pill">主題: -</span>
    <span id="p-sse" class="pill">SSE: 離線</span>
    <span id="p-vp" class="pill">視口: -</span>
  </div>

  <div class="tabs" id="tabs">
    <button class="tab active" data-tab="auth">1. 驗簽＆換票</button>
    <button class="tab" data-tab="chat">2. 雙向回寫</button>
    <button class="tab" data-tab="bridge">3. Bridge 互動</button>
    <button class="tab" data-tab="web">4. SPA／檔／長連</button>
    <button class="tab" data-tab="sec">5. 安全隔離</button>
    <button class="tab" data-tab="mobile">6. 手機鍵盤＆捲動</button>
  </div>

  <!-- 1. 驗簽 & 換票 -->
  <section class="panel active" id="tab-auth">
    <div class="card">
      <h2>initData 驗簽與 getInitData() 換票</h2>
      <div class="row">
        <button class="pri" id="btn-verify">重新驗簽目前 initData</button>
        <button id="btn-refresh">呼叫 getInitData() 換票</button>
        <button id="btn-burst">連點 3 次測 10 秒節流</button>
      </div>
      <pre id="auth-out">等待驗簽…</pre>
    </div>
  </section>

  <!-- 2. 雙向回寫 -->
  <section class="panel" id="tab-chat">
    <div class="card">
      <h2>H5 → 自己後端驗簽 → BOT API 回寫聊天室</h2>
      <div class="muted">需啟動時設定 <code>BOT_API_BASE</code> 與對應的 <code>BOT_TOKEN</code>。</div>
      <input id="chat-msg" type="text" value="來自複雜 H5 測試站的雙向回寫訊息">
      <div class="row">
        <button class="pri" id="btn-send-pub">送公開訊息到本房</button>
        <button id="btn-send-eph">送「僅你可見」給目前使用者</button>
      </div>
      <pre id="chat-out"></pre>
    </div>
  </section>

  <!-- 3. Bridge 互動 -->
  <section class="panel" id="tab-bridge">
    <div class="card">
      <h2>關閉確認、外連手勢守衛、主題、關閉</h2>
      <div class="row">
        <button class="pri" id="btn-confirm-on">開啟關閉確認</button>
        <button id="btn-confirm-off">關閉關閉確認</button>
        <button id="btn-open-tap">真點 openLink（應成功）</button>
        <button class="err" id="btn-open-nogesture">延遲 1.5s 無手勢 openLink（應被擋）</button>
        <button id="btn-close">呼叫 close()</button>
      </div>
      <div class="muted">開啟關閉確認後：點右上角 X（或手機返回鍵／左滑）應跳確認框；切到 Page 2 後應自動重設直接關閉。</div>
      <div class="row">
        <a class="btn" href="/page2">跨頁跳到 /page2（驗重設關閉確認）</a>
      </div>
    </div>
  </section>

  <!-- 4. SPA / 檔案 / 長連線 -->
  <section class="panel" id="tab-web">
    <div class="card">
      <h2>SPA 路由、SSE 長連線、檔案上傳／下載、外開視窗</h2>
      <div class="row">
        <button id="btn-spa">SPA pushState (/step/N)</button>
        <button id="btn-reload">location.reload()</button>
        <button id="btn-sse">開／關 SSE 長連線</button>
        <button id="btn-winopen">window.open 外連</button>
        <a class="btn" target="_blank" rel="noopener" href="https://example.org/TARGET-BLANK">a[target=_blank]</a>
      </div>
      <div class="row">
        <a class="btn" href="/download/sample.txt" download>下載 .txt（白名單）</a>
        <a class="btn" href="/download/sample.png" download>下載 .png（白名單）</a>
        <a class="btn" href="/download/blocked.exe" download>下載 .exe（應被擋）</a>
        <a class="btn" href="/download/blocked.sh" download>下載 .sh（應被擋）</a>
      </div>
      <div class="row">
        <input id="file-in" type="file">
        <button id="btn-upload">上傳檔案到 /api/upload</button>
      </div>
      <pre id="web-out"></pre>
    </div>
  </section>

  <!-- 5. 安全隔離 -->
  <section class="panel" id="tab-sec">
    <div class="card">
      <h2>容器隔離與危險導覽攔截</h2>
      <div class="row">
        <button class="pri" id="btn-sec-check">執行容器隔離自檢</button>
        <button id="btn-storage">寫入／讀回 localStorage & Cookie</button>
        <a class="btn" href="http://example.org/">跳 http://（應被攔）</a>
        <a class="btn" href="https://example.org/">跳不同 origin（標題應改顯示 example.org）</a>
      </div>
      <pre id="sec-out"></pre>
    </div>
  </section>

  <!-- 6. 手機鍵盤 & 捲動 -->
  <section class="panel" id="tab-mobile">
    <div class="card">
      <h2>行動端視口、鍵盤頂起、捲動測試</h2>
      <pre id="mobile-info"></pre>
      <textarea rows="3" placeholder="點這裡叫出手機鍵盤，觀察上方「視口」高度變化與按鈕是否被遮住…"></textarea>
      <div style="height:420px;border:1px dashed var(--bd);border-radius:8px;padding:12px;margin:8px 0;display:flex;flex-direction:column;justify-content:space-between">
        <span>捲動測試區（頂部）</span>
        <span>捲動測試區（中段 — 測試上下捲動是否跟容器手勢衝突）</span>
        <input type="text" placeholder="底部輸入框（聚焦測鍵盤不遮擋）">
      </div>
    </div>
  </section>

  <div class="card">
    <h2>事件紀錄 <button id="btn-clear-log" style="float:right;padding:2px 8px;font-size:12px">清除</button></h2>
    <pre id="log"></pre>
  </div>

<script>
const $ = (id) => document.getElementById(id)
const logEl = $('log')
const log = (msg) => {
  const ts = new Date().toTimeString().slice(0, 8)
  logEl.textContent = '[' + ts + '] ' + msg + '\\n' + logEl.textContent
}
$('btn-clear-log').onclick = () => (logEl.textContent = '')

// Tabs
$('tabs').onclick = (e) => {
  const btn = e.target.closest('.tab')
  if (!btn) return
  document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('active', b === btn))
  document.querySelectorAll('.panel').forEach((p) => p.classList.toggle('active', p.id === 'tab-' + btn.dataset.tab))
}

// Theme & Viewport
const applyTheme = (t) => {
  document.documentElement.dataset.theme = t === 'dark' ? 'dark' : 'light'
  $('p-theme').textContent = '主題: ' + t
}
const updateVp = () => {
  const vv = window.visualViewport
  const txt = innerWidth + 'x' + innerHeight + (vv ? ' (vv:' + Math.round(vv.height) + ')' : '') + ' @' + devicePixelRatio + 'x'
  $('p-vp').textContent = '視口: ' + txt
  $('mobile-info').textContent = JSON.stringify({
    url: location.href,
    inner: [innerWidth, innerHeight],
    visualViewport: vv ? { w: Math.round(vv.width), h: Math.round(vv.height), offsetTop: Math.round(vv.offsetTop) } : null,
    dpr: devicePixelRatio,
    ua: navigator.userAgent,
  }, null, 2)
}
addEventListener('resize', updateVp)
if (window.visualViewport) window.visualViewport.addEventListener('resize', updateVp)
updateVp()

// Bridge init
const api = window.LuckyTalkWebApp
if (!api) {
  $('p-bridge').textContent = 'Bridge: 不存在 (0.0)'
  $('p-bridge').classList.add('err')
  log('window.LuckyTalkWebApp 不存在（可能在一般瀏覽器開啟）')
} else {
  $('p-bridge').textContent = 'Bridge: v' + (api.version || '?')
  $('p-bridge').classList.add('ok')
  if (typeof api.ready === 'function') { api.ready(); log('呼叫 api.ready()') }
  if (typeof api.getTheme === 'function') {
    api.getTheme().then((t) => { applyTheme(t); log('getTheme -> ' + t) }).catch((e) => log('getTheme 失敗: ' + e))
  }
  if (typeof api.onThemeChanged === 'function') {
    api.onThemeChanged((t) => { applyTheme(t); log('onThemeChanged -> ' + t) })
  }
}

// 1. initData verify & refresh
let currentInitData = (() => {
  const m = /(?:^#|&)ltWebAppData=([^&]*)/.exec(location.hash)
  return m ? decodeURIComponent(m[1]) : ''
})()

async function verifyNow(raw) {
  const res = await fetch('/api/verify', { method: 'POST', body: raw })
  const v = await res.json()
  $('auth-out').textContent = JSON.stringify(v, null, 2)
  const ok = Boolean(v.hashOk && v.fresh)
  $('p-verify').textContent = ok ? '驗簽: 通過 (' + v.ageSec + 's)' : '驗簽: 失敗'
  $('p-verify').className = 'pill ' + (ok ? 'ok' : 'err')
  log('驗簽 hashOk=' + v.hashOk + ' fresh=' + v.fresh + ' uid=' + (v.fields && v.fields.uid || '-') + ' room=' + (v.fields && v.fields.roomId || '-'))
  return v
}
verifyNow(currentInitData)
$('btn-verify').onclick = () => verifyNow(currentInitData)

async function refreshOnce(tag) {
  if (!api || !api.getInitData) { log(tag + ': bridge 不支援 getInitData'); return }
  try {
    const fresh = await api.getInitData()
    currentInitData = fresh
    log(tag + ': getInitData 成功 (len=' + fresh.length + ')')
    await verifyNow(fresh)
  } catch (e) {
    log(tag + ': getInitData 失敗 -> ' + (e && e.code ? e.code + ' ' + (e.message || '') : String(e)))
  }
}
$('btn-refresh').onclick = () => refreshOnce('手動換票')
$('btn-burst').onclick = () => { refreshOnce('連點#1'); refreshOnce('連點#2'); refreshOnce('連點#3') }

// 2. Two-way chat writeback
async function sendChat(mode) {
  const text = $('chat-msg').value.trim()
  const res = await fetch('/api/send-chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ initData: currentInitData, mode, content: text }),
  })
  const data = await res.json()
  $('chat-out').textContent = JSON.stringify(data, null, 2)
  log('回寫聊天室 (' + mode + ') -> ' + (data.ok ? '成功' : '失敗: ' + (data.error || data.code)))
}
$('btn-send-pub').onclick = () => sendChat('public')
$('btn-send-eph').onclick = () => sendChat('ephemeral')

// 3. Bridge actions
$('btn-confirm-on').onclick = () => { api && api.enableClosingConfirmation && api.enableClosingConfirmation(); log('enableClosingConfirmation()') }
$('btn-confirm-off').onclick = () => { api && api.disableClosingConfirmation && api.disableClosingConfirmation(); log('disableClosingConfirmation()') }
$('btn-open-tap').onclick = () => {
  if (!api || !api.openLink) return log('無 openLink')
  Promise.resolve(api.openLink('https://example.org/REAL-TAP')).then(() => log('真點 openLink 已送出'), (e) => log('真點 openLink 失敗: ' + e))
}
$('btn-open-nogesture').onclick = () => {
  log('1.5 秒後無手勢呼叫 openLink（預期被擋）…')
  setTimeout(() => {
    if (!api || !api.openLink) return
    Promise.resolve(api.openLink('https://example.org/NO-GESTURE')).then(() => log('無手勢 openLink 已送出（檢查外部瀏覽器是否真的沒開）'), (e) => log('無手勢 openLink 被拒: ' + e))
  }, 1500)
}
$('btn-close').onclick = () => { log('呼叫 close()'); api && api.close && api.close() }

// 4. SPA / SSE / Upload / Window
let spaStep = 0
$('btn-spa').onclick = () => {
  spaStep += 1
  history.pushState({ step: spaStep }, '', '/step/' + spaStep + location.hash)
  $('web-out').textContent = 'SPA URL -> ' + location.pathname + ' (hash 保留=' + Boolean(location.hash) + ')'
  log('SPA pushState -> /step/' + spaStep)
}
$('btn-reload').onclick = () => location.reload()
$('btn-winopen').onclick = () => {
  const w = window.open('https://example.org/WINDOW-OPEN', '_blank')
  log('window.open 回傳: ' + (w ? 'window 物件' : 'null'))
}
let es = null
$('btn-sse').onclick = () => {
  if (es) {
    es.close(); es = null
    $('p-sse').textContent = 'SSE: 已關閉'
    $('p-sse').className = 'pill'
    log('SSE 手動關閉')
    return
  }
  es = new EventSource('/api/events')
  es.onopen = () => { $('p-sse').textContent = 'SSE: 連線中'; $('p-sse').className = 'pill ok'; log('SSE 已連線') }
  es.onmessage = (ev) => {
    const d = JSON.parse(ev.data)
    $('p-sse').textContent = 'SSE: #' + d.tick + ' (online=' + d.activeClients + ')'
    $('web-out').textContent = 'SSE 最新心跳: ' + ev.data
  }
  es.onerror = () => { $('p-sse').textContent = 'SSE: 重連中'; $('p-sse').className = 'pill err'; log('SSE 斷線重連中') }
}
$('btn-upload').onclick = async () => {
  const f = $('file-in').files && $('file-in').files[0]
  if (!f) { $('web-out').textContent = '請先選擇檔案'; return }
  const buf = await f.arrayBuffer()
  const res = await fetch('/api/upload?name=' + encodeURIComponent(f.name), { method: 'POST', body: buf })
  const d = await res.json()
  $('web-out').textContent = '上傳結果: ' + JSON.stringify(d, null, 2)
  log('上傳 ' + f.name + ' (' + f.size + ' bytes) -> ok=' + d.ok)
}

// 5. Security isolation
$('btn-sec-check').onclick = () => {
  const report = {
    hasWindowElectron: typeof window.electron !== 'undefined',
    hasNodeRequire: typeof window.require !== 'undefined',
    hasProcess: typeof window.process !== 'undefined',
    hasLuckyTalkWebApp: typeof window.LuckyTalkWebApp !== 'undefined',
    origin: location.origin,
    localStorageKeys: Object.keys(localStorage),
    hasMainAppToken: Boolean(localStorage.getItem('token')),
    cookie: document.cookie,
  }
  $('sec-out').textContent = JSON.stringify(report, null, 2)
  log('安全隔離自檢: electron=' + report.hasWindowElectron + ' mainToken=' + report.hasMainAppToken)
}
$('btn-storage').onclick = () => {
  const val = 'lab-' + Date.now()
  localStorage.setItem('h5_lab_probe', val)
  document.cookie = 'h5_lab_cookie=' + val + '; path=/; SameSite=Lax'
  $('sec-out').textContent = JSON.stringify({
    wrote: val,
    readLocalStorage: localStorage.getItem('h5_lab_probe'),
    readCookie: document.cookie,
  }, null, 2)
  log('Storage 寫入讀回完成')
}
</script>
</body></html>`

export async function handleRequest(req: IncomingMessage, res: ServerResponse) {
	const u = new URL(req.url ?? '/', 'http://127.0.0.1')

	if (req.method === 'GET' && (u.pathname === '/healthz' || u.pathname === '/api/health')) {
		return json(res, 200, { ok: true })
	}

	if (!token) {
		return json(res, 503, { ok: false, error: 'BOT_TOKEN_NOT_CONFIGURED' })
	}

	if (await handleTttRequest(req, res, u, { token, botApiBase, readBody, json })) return
	if (await handleArcadeRequest(req, res, u, { token, botApiBase, readBody, json })) return

	// 本機多人測試入口（正式環境關閉）：/dev/arcade?uid=u1&name=玩家1 → 以假身分開互動拼盤，票據自動續簽
	if (
		!isProduction &&
		req.method === 'GET' &&
		(u.pathname === '/dev/arcade' || u.pathname === '/dev/initdata')
	) {
		const uid = (u.searchParams.get('uid') || 'dev1').slice(0, 32)
		const name = (u.searchParams.get('name') || uid).slice(0, 32)
		const signed = signDevInitData(uid, name)
		if (u.pathname === '/dev/initdata') {
			res.writeHead(200, {
				'Content-Type': 'text/plain; charset=utf-8',
				'Cache-Control': 'no-store',
			})
			res.end(signed)
			return
		}
		const q = '?uid=' + encodeURIComponent(uid) + '&name=' + encodeURIComponent(name)
		const shim = `<script>
if (!location.hash.includes('ltWebAppData=')) history.replaceState(null, '', location.pathname + location.search + '#ltWebAppData=' + encodeURIComponent(${JSON.stringify(signed)}));
window.LuckyTalkWebApp = {
  getInitData: () => fetch('/dev/initdata${q}').then((r) => r.text()),
  getTheme: () => Promise.resolve('light'), onThemeChanged: () => {}, ready: () => Promise.resolve(),
};
setInterval(async () => { try { const d = await window.LuckyTalkWebApp.getInitData(); history.replaceState(null, '', location.pathname + location.search + '#ltWebAppData=' + encodeURIComponent(d)); } catch {} }, 120000);
</script>`
		const html = renderArcadeHtml(await getMetalClientJs())
		const at = html.indexOf('<script>')
		res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
		res.end(html.slice(0, at) + shim + html.slice(at))
		return
	}

	if (req.method === 'POST' && u.pathname === '/api/verify') {
		const raw = (await readBody(req)).toString('utf8')
		const v = verifyInitData(raw, token)
		console.log(
			`[h5-lab][verify] hashOk=${v.hashOk} fresh=${v.fresh} uid=${v.fields.uid ?? '-'} room=${v.fields.roomId ?? '-'}`,
		)
		return json(res, 200, v)
	}

	if (req.method === 'POST' && u.pathname === '/api/send-chat') {
		const body = JSON.parse((await readBody(req)).toString('utf8') || '{}') as {
			initData?: string
			mode?: 'public' | 'ephemeral'
			content?: string
		}
		const v = verifyInitData(body.initData ?? '', token)
		if (!v.hashOk || !v.fresh) {
			return json(res, 401, { ok: false, error: 'INIT_DATA_INVALID', verify: v })
		}
		if (!botApiBase) {
			return json(res, 400, {
				ok: false,
				error: '未設定 BOT_API_BASE（啟動時加上 BOT_API_BASE=https://... 即可雙向回寫）',
			})
		}
		const roomId = Number(v.fields.roomId)
		const targetUid = v.fields.uid
		const content = (body.content ?? '').trim() || '來自 H5 Lab 的回寫'
		const isEph = body.mode === 'ephemeral'
		const endpoint = isEph ? '/api/bot/v1/messages/ephemeral' : '/api/bot/v1/messages/send'
		const payload = isEph
			? { roomId, targetUid, content }
			: { clientMsgId: `h5lab-${randomUUID().slice(0, 12)}`, roomId, content }
		const r = await fetch(`${botApiBase}${endpoint}`, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Authorization: `Bot ${token}`,
			},
			body: JSON.stringify(payload),
		})
		const data = (await r.json().catch(() => ({ status: r.status }))) as {
			code?: number
			[k: string]: unknown
		}
		console.log(`[h5-lab][send-chat] mode=${body.mode} room=${roomId} status=${r.status}`)
		return json(res, 200, { ok: r.ok && data?.code === 1, status: r.status, response: data })
	}

	if (!enableH5Lab) {
		if (req.method === 'GET' && u.pathname === '/') {
			res.writeHead(302, { Location: '/arcade' })
			res.end()
			return
		}
		return json(res, 404, { ok: false, error: 'NOT_FOUND' })
	}

	if (req.method === 'GET' && u.pathname === '/api/events') {
		res.writeHead(200, {
			'Content-Type': 'text/event-stream; charset=utf-8',
			'Cache-Control': 'no-cache, no-transform',
			Connection: 'keep-alive',
		})
		activeSseClients += 1
		let tick = 0
		const push = () => {
			tick += 1
			res.write(
				`data: ${JSON.stringify({ tick, activeClients: activeSseClients, ts: Date.now() })}\n\n`,
			)
		}
		push()
		const timer = setInterval(push, 1000)
		req.on('close', () => {
			clearInterval(timer)
			activeSseClients = Math.max(0, activeSseClients - 1)
		})
		return
	}

	if (req.method === 'POST' && u.pathname === '/api/upload') {
		const buf = await readBody(req)
		const name = u.searchParams.get('name') ?? 'unknown'
		console.log(`[h5-lab][upload] name=${name} bytes=${buf.length}`)
		return json(res, 200, { ok: true, name, bytes: buf.length })
	}

	if (req.method === 'GET' && u.pathname === '/download/sample.txt') {
		res.writeHead(200, {
			'Content-Type': 'text/plain; charset=utf-8',
			'Content-Disposition': 'attachment; filename="h5-lab-sample.txt"',
		})
		res.end('LuckyTalk H5 Lab sample download\n')
		return
	}
	if (req.method === 'GET' && u.pathname === '/download/sample.png') {
		res.writeHead(200, {
			'Content-Type': 'image/png',
			'Content-Disposition': 'attachment; filename="h5-lab-sample.png"',
		})
		res.end(PNG_1X1)
		return
	}
	if (
		req.method === 'GET' &&
		(u.pathname === '/download/blocked.exe' || u.pathname === '/download/blocked.sh')
	) {
		const fname = u.pathname.split('/').pop()!
		res.writeHead(200, {
			'Content-Type': 'application/octet-stream',
			'Content-Disposition': `attachment; filename="${fname}"`,
		})
		res.end('#!/bin/sh\necho blocked\n')
		return
	}

	if (req.method === 'GET' && u.pathname === '/page2') {
		res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
		res.end(PAGE2_HTML)
		return
	}

	res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
	res.end(LAB_HTML)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const handler = (req: IncomingMessage, res: ServerResponse) => {
		handleRequest(req, res).catch((err) => {
			console.error('[h5-lab] error:', err)
			if (!res.headersSent) json(res, 500, { ok: false, error: String(err) })
		})
	}
	if (!process.env.BOT_TOKEN) {
		console.warn('[h5-lab] warning: BOT_TOKEN 未設定，目前使用本機開發預設值')
	}
	if (useHttps) {
		const cert = readFileSync(certPath!)
		const key = readFileSync(keyPath!)
		const srv = createHttpsServer({ cert, key }, handler)
		attachArcadeWebSocket(srv as unknown as HttpServer, token)
		srv.listen(port, host, () => {
			console.log(
				`h5-lab (HTTPS) listening on https://${host === '0.0.0.0' ? 'h5.localtest.me' : host}:${port}/`,
			)
		})
	} else {
		const srv = createHttpServer(handler)
		attachArcadeWebSocket(srv, token)
		srv.listen(port, host, () => {
			console.log(`h5-lab (HTTP) listening on http://${host}:${port}/`)
		})
	}
}
