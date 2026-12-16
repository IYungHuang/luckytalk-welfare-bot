// 雙人即時井字遊戲（Tic-Tac-Toe）H5 模組，掛在 h5-lab.ts 的 /ttt 與 /api/ttt/* 下。
// 同群點同一張卡片（自動以 roomId:messageId 當局號），或加 ?game=<id> 跨群對戰。

import { randomUUID } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { KvBackend } from '../cloud/kvBackend.js'
import { verifyInitData } from './h5-demo.js'

type Mark = 'X' | 'O'
type Cell = '' | Mark
interface Player {
	uid: string
	name: string
}
interface GameState {
	id: string
	board: Cell[]
	players: { X: Player | null; O: Player | null }
	turn: Mark
	winner: null | Mark | 'draw'
	winLine: number[] | null
	rooms: Set<number>
	subscribers: Map<ServerResponse, string>
	lastSeen: Map<string, number>
	round: number
}

const WIN_LINES = [
	[0, 1, 2],
	[3, 4, 5],
	[6, 7, 8],
	[0, 3, 6],
	[1, 4, 7],
	[2, 5, 8],
	[0, 4, 8],
	[2, 4, 6],
]

const games = new Map<string, GameState>()
const TTT_COL = 'ttt_games'
const MAX_TTT_SSE = 60
const SSE_MAX_AGE_MS = 15 * 60 * 1000
let tttBackend: KvBackend | null = null
const pendingTttWrites = new Set<Promise<void>>()
let activeTttSse = 0

export async function flushTttPersistence(): Promise<void> {
	while (pendingTttWrites.size > 0) {
		await Promise.allSettled([...pendingTttWrites])
	}
}

export function closeAllTttSse(): void {
	for (const g of games.values()) {
		for (const s of g.subscribers.keys()) {
			try {
				s.end()
			} catch {
				// ignore
			}
		}
		g.subscribers.clear()
	}
	activeTttSse = 0
}

export async function initTttPersistence(backend: KvBackend): Promise<number> {
	tttBackend = backend
	const docs = await backend.list<Record<string, unknown>>(TTT_COL)
	for (const { data } of docs) {
		if (typeof data.id !== 'string') continue
		games.set(data.id, {
			id: data.id,
			board: Array.isArray(data.board) ? (data.board as Cell[]) : Array<Cell>(9).fill(''),
			players: (data.players as { X: Player | null; O: Player | null }) ?? { X: null, O: null },
			turn: data.turn === 'O' ? 'O' : 'X',
			winner: (data.winner as null | Mark | 'draw') ?? null,
			winLine: Array.isArray(data.winLine) ? (data.winLine as number[]) : null,
			rooms: new Set(Array.isArray(data.rooms) ? data.rooms.map(Number) : []),
			subscribers: new Map(),
			lastSeen: new Map(),
			round: Number(data.round ?? 1),
		})
	}
	return docs.length
}

function persistGame(g: GameState) {
	if (!tttBackend) return
	const payload = {
		id: g.id,
		board: g.board,
		players: g.players,
		turn: g.turn,
		winner: g.winner,
		winLine: g.winLine,
		rooms: [...g.rooms],
		round: g.round,
		updatedAt: Date.now(),
	}
	const p = tttBackend
		.set(TTT_COL, g.id, payload)
		.catch((err) => {
			console.error(`[h5-ttt] persist failed game=${g.id}:`, err)
		})
		.finally(() => {
			pendingTttWrites.delete(p)
		})
	pendingTttWrites.add(p)
}

function getOrCreateGame(id: string): GameState {
	let g = games.get(id)
	if (!g) {
		g = {
			id,
			board: Array<Cell>(9).fill(''),
			players: { X: null, O: null },
			turn: 'X',
			winner: null,
			winLine: null,
			rooms: new Set(),
			subscribers: new Map(),
			lastSeen: new Map(),
			round: 1,
		}
		games.set(id, g)
	}
	return g
}

function publicView(g: GameState) {
	const now = Date.now()
	const uniqueOnline = new Set<string>()
	for (const [s, uid] of g.subscribers.entries()) {
		if (s.writableEnded || s.destroyed) {
			g.subscribers.delete(s)
			activeTttSse = Math.max(0, activeTttSse - 1)
		} else {
			uniqueOnline.add(uid)
		}
	}
	for (const [uid, ts] of g.lastSeen.entries()) {
		if (now - ts > 15_000) g.lastSeen.delete(uid)
		else uniqueOnline.add(uid)
	}
	return {
		id: g.id,
		board: g.board,
		players: g.players,
		turn: g.turn,
		winner: g.winner,
		winLine: g.winLine,
		round: g.round,
		online: uniqueOnline.size,
	}
}

function broadcast(g: GameState, persist = true) {
	if (persist) persistGame(g)
	const payload = `data: ${JSON.stringify(publicView(g))}\n\n`
	for (const s of g.subscribers.keys()) {
		try {
			if (s.writableEnded || s.destroyed) throw new Error('closed')
			s.write(payload)
		} catch {
			if (g.subscribers.delete(s)) {
				activeTttSse = Math.max(0, activeTttSse - 1)
			}
		}
	}
}

function checkWinner(board: Cell[]): { winner: null | Mark | 'draw'; winLine: number[] | null } {
	for (const line of WIN_LINES) {
		const [a, b, c] = line
		if (board[a] && board[a] === board[b] && board[a] === board[c]) {
			return { winner: board[a] as Mark, winLine: line }
		}
	}
	if (board.every((c) => c !== '')) return { winner: 'draw', winLine: null }
	return { winner: null, winLine: null }
}

function renderBoardEmoji(board: Cell[]) {
	const sym = (c: Cell) => (c === 'X' ? '❌' : c === 'O' ? '⭕' : '⬜')
	return [0, 3, 6].map((i) => sym(board[i]) + sym(board[i + 1]) + sym(board[i + 2])).join('\n')
}

function extractPlayer(fields: Record<string, string>): Player {
	let name = ''
	if (fields.user) {
		try {
			const u = JSON.parse(fields.user) as { nickName?: string; name?: string }
			name = (u.nickName || u.name || '').trim()
		} catch {
			// ignore
		}
	}
	const uid = fields.uid || 'unknown'
	return { uid, name: name || uid.slice(0, 8) }
}

async function notifyRooms(g: GameState, ctx: { token: string; botApiBase: string }) {
	if (!ctx.botApiBase || !g.winner) return
	const xName = g.players.X?.name ?? 'X'
	const oName = g.players.O?.name ?? 'O'
	const headline =
		g.winner === 'draw'
			? `🤝 井字遊戲第 ${g.round} 局平手！（${xName} vs ${oName}）`
			: `🏆 井字遊戲第 ${g.round} 局：${g.winner === 'X' ? `❌ ${xName}` : `⭕ ${oName}`} 獲勝！`
	const content = `${headline}\n${renderBoardEmoji(g.board)}`
	for (const roomId of g.rooms) {
		try {
			await fetch(`${ctx.botApiBase}/api/bot/v1/messages/send`, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					Authorization: `Bot ${ctx.token}`,
				},
				body: JSON.stringify({
					clientMsgId: `ttt-${g.id}-r${g.round}-${randomUUID().slice(0, 8)}`,
					roomId,
					content,
				}),
			})
		} catch (e) {
			console.error('[h5-ttt] notifyRooms failed', roomId, e)
		}
	}
}

const TTT_HTML = `<!doctype html>
<html lang="zh-Hant"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>LuckyTalk 井字遊戲</title>
<style>
  :root{--bg:#f4f6f9;--card:#fff;--fg:#111827;--muted:#6b7280;--bd:#d1d5db;--x:#ef4444;--o:#2563eb;--win:#10b981;--cell:#eef2f7}
  :root[data-theme="dark"]{--bg:#111419;--card:#1b2028;--fg:#f1f5f9;--muted:#94a3b8;--bd:#2e3744;--x:#f87171;--o:#60a5fa;--win:#34d399;--cell:#232a35}
  *{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
  body{margin:0;min-height:100dvh;display:flex;flex-direction:column;align-items:center;justify-content:center;font:15px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;background:var(--bg);color:var(--fg);padding:calc(16px + env(safe-area-inset-top)) 16px calc(24px + env(safe-area-inset-bottom))}
  .wrap{width:100%;max-width:360px;background:var(--card);border:1px solid var(--bd);border-radius:16px;padding:16px;box-shadow:0 8px 24px rgba(0,0,0,.15)}
  .top{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}
  h1{font-size:18px;margin:0}
  .badge{font-size:12px;padding:3px 8px;border-radius:999px;border:1px solid var(--bd);color:var(--muted)}
  .players{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px}
  .pbox{padding:8px 10px;border-radius:10px;border:2px solid var(--bd);background:var(--bg);font-size:13px}
  .pbox.active-x{border-color:var(--x)}
  .pbox.active-o{border-color:var(--o)}
  .pbox .mk{font-weight:700;font-size:15px;margin-right:4px}
  .mx{color:var(--x)}.mo{color:var(--o)}
  .status{text-align:center;font-weight:600;margin:8px 0 12px;min-height:22px}
  .board{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:14px}
  .cell{aspect-ratio:1/1;border-radius:12px;border:2px solid var(--bd);background:var(--cell);font-size:44px;font-weight:800;display:flex;align-items:center;justify-content:center;cursor:pointer;user-select:none;transition:transform .08s,border-color .15s}
  .cell:active:not(:disabled){transform:scale(.95)}
  .cell:disabled{cursor:default}
  .cell.X{color:var(--x)}.cell.O{color:var(--o)}
  .cell.win{border-color:var(--win);box-shadow:0 0 0 2px var(--win) inset}
  .actions{display:flex;gap:8px}
  .actions button{flex:1;padding:10px;border-radius:10px;border:1px solid var(--bd);background:var(--bg);color:var(--fg);font-size:14px;font-weight:600;cursor:pointer}
  .actions button.pri{background:#2563eb;color:#fff;border-color:#2563eb}
  .meta{margin-top:10px;font-size:12px;color:var(--muted);text-align:center}
</style>
</head><body>
<div class="wrap">
  <div class="top">
    <h1>Tic-Tac-Toe</h1>
    <span id="online" class="badge">連線中…</span>
  </div>
  <div class="players">
    <div id="px" class="pbox"><span class="mk mx">X</span><span id="px-name">等待加入…</span></div>
    <div id="po" class="pbox"><span class="mk mo">O</span><span id="po-name">等待加入…</span></div>
  </div>
  <div id="status" class="status">驗證身分中…</div>
  <div id="board" class="board"></div>
  <div class="actions">
    <button id="btn-reset" class="pri">再來一局</button>
    <button id="btn-close">關閉</button>
  </div>
  <div id="meta" class="meta"></div>
</div>
<script>
const $ = (id) => document.getElementById(id)
const api = window.LuckyTalkWebApp
const applyTheme = (t) => (document.documentElement.dataset.theme = t === 'dark' ? 'dark' : 'light')
if (api) {
  api.ready && api.ready()
  api.getTheme && api.getTheme().then(applyTheme).catch(() => {})
  api.onThemeChanged && api.onThemeChanged(applyTheme)
}
const m = /(?:^#|&)ltWebAppData=([^&]*)/.exec(location.hash)
const initData = m ? decodeURIComponent(m[1]) : ''
const queryGame = new URLSearchParams(location.search).get('game') || ''

let myMark = null
let myUid = null
let gameId = null
let state = null

const boardEl = $('board')
for (let i = 0; i < 9; i++) {
  const b = document.createElement('button')
  b.className = 'cell'
  b.dataset.idx = String(i)
  b.setAttribute('aria-label', 'cell-' + i)
  b.onclick = () => move(i)
  boardEl.appendChild(b)
}

function render(s) {
  state = s
  $('online').textContent = 'R' + s.round + ' · ' + s.online + ' 在線'
  $('px-name').textContent = s.players.X ? s.players.X.name + (s.players.X.uid === myUid ? ' (你)' : '') : '等待加入…'
  $('po-name').textContent = s.players.O ? s.players.O.name + (s.players.O.uid === myUid ? ' (你)' : '') : '等待加入…'
  $('px').className = 'pbox' + (!s.winner && s.turn === 'X' ? ' active-x' : '')
  $('po').className = 'pbox' + (!s.winner && s.turn === 'O' ? ' active-o' : '')

  const cells = boardEl.children
  const myTurn = !s.winner && myMark && s.turn === myMark
  for (let i = 0; i < 9; i++) {
    const c = s.board[i]
    const btn = cells[i]
    btn.textContent = c
    btn.className = 'cell' + (c ? ' ' + c : '') + (s.winLine && s.winLine.includes(i) ? ' win' : '')
    btn.disabled = !myTurn || Boolean(c)
  }

  if (s.winner === 'draw') {
    $('status').textContent = '平手！點「再來一局」重開'
  } else if (s.winner) {
    const wName = s.players[s.winner] ? s.players[s.winner].name : s.winner
    $('status').textContent = (s.winner === myMark ? '🎉 你贏了！' : '🏆 ' + wName + ' (' + s.winner + ') 獲勝！')
  } else if (!s.players.O) {
    $('status').textContent = myMark === 'X' ? '你是 X（先手），可先落子或等 O 加入' : '等待玩家加入…'
  } else if (myTurn) {
    $('status').textContent = '輪到你了 (' + myMark + ')'
  } else if (myMark) {
    const opp = s.players[s.turn] ? s.players[s.turn].name : s.turn
    $('status').textContent = '等待 ' + opp + ' (' + s.turn + ') 落子…'
  } else {
    $('status').textContent = '觀戰中 · 輪到 ' + s.turn
  }
  $('meta').textContent = 'Game: ' + s.id + ' · My role: ' + (myMark || 'spectator')
}

async function move(index) {
  if (!gameId) return
  const r = await fetch('/api/ttt/move', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ initData, gameId, index }),
  })
  const d = await r.json()
  if (d.state) render(d.state)
}

$('btn-reset').onclick = async () => {
  if (!gameId) return
  const r = await fetch('/api/ttt/reset', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ initData, gameId }),
  })
  const d = await r.json()
  if (d.state) render(d.state)
}
$('btn-close').onclick = () => api && api.close && api.close()

;(async () => {
  const r = await fetch('/api/ttt/join', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ initData, game: queryGame }),
  })
  const d = await r.json()
  if (!d.ok) {
    $('status').textContent = '驗簽失敗：' + (d.error || 'unknown')
    return
  }
  myMark = d.mark
  myUid = d.uid
  gameId = d.state.id
  render(d.state)

  let fallbackTimer = null
  const startFallbackPoll = () => {
    if (fallbackTimer) return
    fallbackTimer = setInterval(async () => {
      if (document.hidden) return
      try {
        const sr = await fetch('/api/ttt/state?game=' + encodeURIComponent(gameId) + '&uid=' + encodeURIComponent(myUid || ''))
        const sd = await sr.json()
        if (sd.ok && sd.state) render(sd.state)
      } catch {}
    }, 5000)
  }
  const stopFallbackPoll = () => {
    if (!fallbackTimer) return
    clearInterval(fallbackTimer)
    fallbackTimer = null
  }
  const es = new EventSource('/api/ttt/events?game=' + encodeURIComponent(gameId) + '&uid=' + encodeURIComponent(myUid || ''))
  es.onopen = () => stopFallbackPoll()
  es.onmessage = (ev) => render(JSON.parse(ev.data))
  es.onerror = () => startFallbackPoll()
  addEventListener('beforeunload', () => { stopFallbackPoll(); es.close() })
})()
</script>
</body></html>`

export async function handleTttRequest(
	req: IncomingMessage,
	res: ServerResponse,
	u: URL,
	ctx: {
		token: string
		botApiBase: string
		readBody: (req: IncomingMessage) => Promise<Buffer>
		json: (res: ServerResponse, status: number, data: unknown) => void
	},
): Promise<boolean> {
	if (req.method === 'GET' && u.pathname === '/ttt') {
		res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
		res.end(TTT_HTML)
		return true
	}

	if (req.method === 'GET' && u.pathname === '/api/ttt/state') {
		const id = u.searchParams.get('game') || ''
		if (!id) {
			ctx.json(res, 400, { ok: false, error: 'MISSING_GAME' })
			return true
		}
		const g = games.get(id)
		if (!g) {
			ctx.json(res, 404, { ok: false, error: 'GAME_NOT_FOUND' })
			return true
		}
		const pollUid = (u.searchParams.get('uid') || '').trim().slice(0, 64)
		if (pollUid) g.lastSeen.set(pollUid, Date.now())
		ctx.json(res, 200, { ok: true, state: publicView(g) })
		return true
	}

	if (req.method === 'GET' && u.pathname === '/api/ttt/events') {
		const id = u.searchParams.get('game') || ''
		if (!id) {
			ctx.json(res, 400, { ok: false, error: 'MISSING_GAME' })
			return true
		}
		const g = games.get(id)
		if (!g) {
			ctx.json(res, 404, { ok: false, error: 'GAME_NOT_FOUND' })
			return true
		}
		if (activeTttSse >= MAX_TTT_SSE) {
			ctx.json(res, 503, { ok: false, error: 'TOO_MANY_SSE_CLIENTS' })
			return true
		}
		res.writeHead(200, {
			'Content-Type': 'text/event-stream; charset=utf-8',
			'Cache-Control': 'no-cache, no-transform',
			Connection: 'keep-alive',
			'X-Accel-Buffering': 'no',
		})
		res.write(': ok\n\n')
		const sseUid =
			(u.searchParams.get('uid') || '').trim().slice(0, 64) || `anon-${randomUUID().slice(0, 8)}`
		activeTttSse += 1
		g.subscribers.set(res, sseUid)
		broadcast(g, false)
		let cleaned = false
		const cleanup = () => {
			if (cleaned) return
			cleaned = true
			clearInterval(heartbeat)
			clearTimeout(idleTimer)
			if (g.subscribers.delete(res)) {
				activeTttSse = Math.max(0, activeTttSse - 1)
				broadcast(g, false)
			}
		}
		const heartbeat = setInterval(() => {
			try {
				if (res.writableEnded || res.destroyed) cleanup()
				else res.write(': ping\n\n')
			} catch {
				cleanup()
			}
		}, 25_000)
		const idleTimer = setTimeout(() => {
			try {
				res.end()
			} catch {
				// ignore
			}
			cleanup()
		}, SSE_MAX_AGE_MS)
		req.on('close', cleanup)
		res.on('close', cleanup)
		return true
	}

	if (req.method === 'POST' && u.pathname === '/api/ttt/join') {
		const body = JSON.parse((await ctx.readBody(req)).toString('utf8') || '{}') as {
			initData?: string
			game?: string
		}
		const v = verifyInitData(body.initData ?? '', ctx.token)
		if (!v.hashOk || !v.fresh) {
			ctx.json(res, 401, { ok: false, error: 'INIT_DATA_INVALID' })
			return true
		}
		const player = extractPlayer(v.fields)
		const roomId = Number(v.fields.roomId)
		const gameId =
			(body.game || '').trim() || `${v.fields.roomId || 'r'}:${v.fields.messageId || 'm'}`
		const g = getOrCreateGame(gameId)
		g.lastSeen.set(player.uid, Date.now())
		if (Number.isInteger(roomId) && roomId > 0) g.rooms.add(roomId)

		let mark: Mark | null = null
		if (g.players.X?.uid === player.uid) mark = 'X'
		else if (g.players.O?.uid === player.uid) mark = 'O'
		else if (!g.players.X) {
			g.players.X = player
			mark = 'X'
		} else if (!g.players.O) {
			g.players.O = player
			mark = 'O'
		}
		console.log(
			`[h5-ttt][join] game=${gameId} uid=${player.uid} name=${player.name} mark=${mark ?? 'spectator'}`,
		)
		broadcast(g)
		ctx.json(res, 200, { ok: true, uid: player.uid, mark, state: publicView(g) })
		return true
	}

	if (req.method === 'POST' && u.pathname === '/api/ttt/move') {
		const body = JSON.parse((await ctx.readBody(req)).toString('utf8') || '{}') as {
			initData?: string
			gameId?: string
			index?: number
		}
		const v = verifyInitData(body.initData ?? '', ctx.token)
		if (!v.hashOk || !v.fresh) {
			ctx.json(res, 401, { ok: false, error: 'INIT_DATA_INVALID' })
			return true
		}
		const g = games.get(body.gameId ?? '')
		if (!g) {
			ctx.json(res, 404, { ok: false, error: 'GAME_NOT_FOUND' })
			return true
		}
		const uid = v.fields.uid
		const mark: Mark | null = g.players.X?.uid === uid ? 'X' : g.players.O?.uid === uid ? 'O' : null
		const idx = Number(body.index)
		if (
			!mark ||
			g.winner ||
			g.turn !== mark ||
			!Number.isInteger(idx) ||
			idx < 0 ||
			idx > 8 ||
			g.board[idx] !== ''
		) {
			ctx.json(res, 400, { ok: false, error: 'INVALID_MOVE', state: publicView(g) })
			return true
		}
		g.board[idx] = mark
		const resWin = checkWinner(g.board)
		g.winner = resWin.winner
		g.winLine = resWin.winLine
		if (!g.winner) g.turn = mark === 'X' ? 'O' : 'X'
		console.log(`[h5-ttt][move] game=${g.id} ${mark}@${idx} winner=${g.winner ?? '-'}`)
		broadcast(g)
		if (g.winner) void notifyRooms(g, ctx)
		ctx.json(res, 200, { ok: true, state: publicView(g) })
		return true
	}

	if (req.method === 'POST' && u.pathname === '/api/ttt/reset') {
		const body = JSON.parse((await ctx.readBody(req)).toString('utf8') || '{}') as {
			initData?: string
			gameId?: string
		}
		const v = verifyInitData(body.initData ?? '', ctx.token)
		if (!v.hashOk || !v.fresh) {
			ctx.json(res, 401, { ok: false, error: 'INIT_DATA_INVALID' })
			return true
		}
		const g = games.get(body.gameId ?? '')
		if (!g) {
			ctx.json(res, 404, { ok: false, error: 'GAME_NOT_FOUND' })
			return true
		}
		g.board = Array<Cell>(9).fill('')
		g.turn = 'X'
		g.winner = null
		g.winLine = null
		g.round += 1
		console.log(`[h5-ttt][reset] game=${g.id} round=${g.round}`)
		broadcast(g)
		ctx.json(res, 200, { ok: true, state: publicView(g) })
		return true
	}

	return false
}
