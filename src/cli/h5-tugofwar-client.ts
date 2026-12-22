// 卡牌拔河 1v1 客戶端（For The King 同步回合＋專注擲骰＋偽 3D 桌遊舞台與 3D 扇形卡牌）
// 特色：
//   1. 套用 pseudo-3d-camera-craft：廣角 FOV 60°、6 面 PMREM 柔光棚、三點式色溫打光、
//      Lissajous 呼吸微擺＋指標微視差＋二階臨界阻尼彈簧鏡頭
//   2. 前景真 3D 倒角扇形手牌（高解析 Canvas 貼圖＋金屬卡背＋光暈邊框＋Raycaster 懸停抬升與點選）
//   3. 同步回合制：選卡 → 分配專注鎖定必中金格 → 鎖定拉繩 → 空中 3D 水晶判定格逐格翻轉開獎
//   4. 2D 降級支援：WebGL 載入失敗時仍顯示 2D 舞台＋底部 HTML 卡牌列
// 伺服器契約見 src/cloud/tugofwar.ts；卡牌常量須與 TUG_CARDS 保持一致

export const TUG_CLIENT_JS = String.raw`(async () => {
  'use strict'
  const api = window.__ARCADE_BRIDGE__
  if (!api) return
  const $ = (id) => document.getElementById(id)
  const stageEl = $('tug-stage')
  const cv = $('tug-cv')
  if (!stageEl || !cv) return

  // ── 卡牌（與 src/cloud/tugofwar.ts 的 TUG_CARDS 鏡像）──
  const CARDS = [
    { id: 'steady', name: '穩健拉繩', emoji: '🪢', slots: 3, accuracy: 0.8, pullPerHit: 0.7, cost: 0, color: '#4fc08d', short: '穩定推進', desc: '3 格高命中拉繩，穩定推進' },
    { id: 'power', name: '全力猛拉', emoji: '💥', slots: 4, accuracy: 0.65, pullPerHit: 0.95, cost: 0, color: '#ff6b57', short: '高爆拉力', desc: '4 格高爆發拉力，配專注極強' },
    { id: 'wall', name: '鐵壁防禦', emoji: '🛡️', slots: 3, accuracy: 0.75, pullPerHit: 0.35, cost: 0, color: '#5aa9e6', short: '減傷65%', desc: '≥2 中減免對方本回 65% 拉力（1 中減 35%）' },
    { id: 'entangle', name: '絆繩干擾', emoji: '⛓️', slots: 3, accuracy: 0.7, pullPerHit: 0.45, cost: 0, color: '#b47cff', short: '命中-15%', desc: '≥2 中使對方命中 -15%，持續 2 回合' },
    { id: 'charge', name: '聚氣回能', emoji: '✨', slots: 2, accuracy: 0.85, pullPerHit: 0.3, cost: 0, color: '#ffd166', short: '回復專注', desc: '≥1 中回復 +2 專注（全中 +3）' },
    { id: 'ultimate', name: '破釜沉舟', emoji: '🔥', slots: 5, accuracy: 0.55, pullPerHit: 1.0, cost: 2, color: '#ff922b', short: '5格極爆', desc: '消耗 2 專注，5 格超強爆發拉繩' },
  ]
  const CARD_MAP = {}
  for (const c of CARDS) CARD_MAP[c.id] = c
  const FLAG_MAX = 10
  const WIN_LINE = 8
  const ENTANGLE_PENALTY = 0.15

  // ── 狀態 ──
  let S = null
  let myUid = ''
  let mySide = null
  let selectedCard = 'steady'
  let focusAlloc = 0
  let lockedLocal = false
  let lastTurnSeen = 0
  let lastRoundSeen = 0
  let muted = false
  let resolving = false
  let resolveStart = 0
  let resolveRec = null
  let resolveFlipIdx = -1
  let resolveClashed = false
  let displayFlag = 0
  let targetFlag = 0
  let teamLunge = { A: 0, B: 0 }
  let stage3d = null
  let ctx2d = null
  let serverOffsetMs = 0

  try { myUid = (api.getMe && api.getMe() && api.getMe().uid) || '' } catch { myUid = '' }

  function esc(x) {
    return String(x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)) }
  function sfxOk() { return !muted && (api.sfxOn ? api.sfxOn() : true) }
  function prefersReducedMotion() {
    try { return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false }
  }

  // ── WebAudio ──
  let audioCtx = null
  let masterGain = null
  function ensureAudio() {
    if (audioCtx) { if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {}); return audioCtx }
    let ctx = null
    if (api.getAudioCtx) { try { ctx = api.getAudioCtx() } catch { ctx = null } }
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext
      if (!AC) return null
      ctx = new AC()
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
    audioCtx = ctx
    masterGain = audioCtx.createGain()
    masterGain.gain.value = 0.85
    masterGain.connect(audioCtx.destination)
    return audioCtx
  }
  function tone(freq, dur, gain, type, slideTo, when) {
    if (!sfxOk()) return
    const ctx = ensureAudio()
    if (!ctx || !masterGain) return
    const t0 = ctx.currentTime + (when || 0)
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = type || 'sine'
    osc.frequency.setValueAtTime(freq, t0)
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur)
    g.gain.setValueAtTime(0.0001, t0)
    g.gain.exponentialRampToValueAtTime(gain || 0.12, t0 + 0.012)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
    osc.connect(g); g.connect(masterGain)
    osc.start(t0); osc.stop(t0 + dur + 0.05)
  }
  const sfx = {
    select() { tone(620, 0.06, 0.08, 'triangle', 760) },
    focus(up) { tone(up ? 820 : 520, 0.07, 0.09, 'sine', up ? 1040 : 420) },
    lock() { tone(440, 0.08, 0.12, 'triangle'); tone(660, 0.12, 0.14, 'triangle', 880, 0.05) },
    launch() { tone(300, 0.18, 0.12, 'sawtooth', 780) },
    flipFocus() { tone(1046, 0.14, 0.16, 'sine', 1568); tone(1318, 0.16, 0.09, 'triangle', null, 0.03) },
    flipHit() { tone(784, 0.11, 0.13, 'triangle', 988) },
    flipMiss() { tone(155, 0.15, 0.12, 'sawtooth', 92) },
    clash() { tone(120, 0.25, 0.2, 'sawtooth', 55); tone(240, 0.18, 0.1, 'triangle', 90, 0.02) },
    win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.22, 0.16, 'triangle', null, i * 0.1)) },
    lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.24, 0.13, 'sine', null, i * 0.12)) },
  }

  // ── 遊戲輔助邏輯 ──
  function getMe() { return S && S.players ? S.players[myUid] || null : null }
  function isMyLocked() {
    if (!S || !S.pending || !mySide) return lockedLocal
    return Boolean(mySide === 'A' ? S.pending.a : S.pending.b) || lockedLocal
  }
  function maxAllocFor(cardId) {
    const me = getMe()
    const meta = CARD_MAP[cardId] || CARDS[0]
    if (!me) return 0
    const avail = Math.max(0, me.focus - meta.cost)
    return Math.min(avail, meta.slots)
  }
  function effectiveAcc(meta) {
    const me = getMe()
    const pen = me && me.entangledTurns > 0 ? ENTANGLE_PENALTY : 0
    return clamp(meta.accuracy - pen, 0.15, 0.98)
  }
  function clampFocusAlloc() {
    focusAlloc = clamp(focusAlloc, 0, maxAllocFor(selectedCard))
  }
  function selectCard(cardId) {
    if (!CARD_MAP[cardId] || isMyLocked() || resolving) return
    const me = getMe()
    const meta = CARD_MAP[cardId]
    if (S && S.status === 'playing' && me && me.focus < meta.cost) {
      setCallout('⚡ 專注不足，需要 ' + meta.cost + ' 點才能使用「' + meta.name + '」', 'dim')
      return
    }
    selectedCard = cardId
    clampFocusAlloc()
    sfx.select()
    renderActionBar()
    renderHtmlCards()
  }
  function changeFocus(delta) {
    if (isMyLocked() || resolving) return
    const next = clamp(focusAlloc + delta, 0, maxAllocFor(selectedCard))
    if (next !== focusAlloc) {
      focusAlloc = next
      sfx.focus(delta > 0)
      renderActionBar()
    }
  }
  function lockTurn() {
    if (!S || S.status !== 'playing' || !mySide || isMyLocked() || resolving) return
    const meta = CARD_MAP[selectedCard] || CARDS[0]
    const me = getMe()
    if (!me || me.focus < meta.cost) {
      selectedCard = 'steady'
      focusAlloc = 0
    }
    clampFocusAlloc()
    lockedLocal = true
    const payload = { card: selectedCard, focus: focusAlloc }
    sfx.lock()
    if (api.haptic) api.haptic(18, 0.3, 0.2)
    setCallout('🔒 已鎖定「' + (CARD_MAP[selectedCard] || CARDS[0]).name + '」' + (focusAlloc > 0 ? '＋' + focusAlloc + ' 專注' : ''), 'gold')
    if (api.sendWs && api.isWsOpen && api.isWsOpen()) {
      api.sendWs('tug/beat', payload)
    } else {
      api.post('tug/beat', payload).then((d) => {
        if (d && d.serverNow) serverOffsetMs = d.serverNow - Date.now()
        if (d && d.tug) applyState(d.tug)
      }).catch(() => { lockedLocal = false; renderActionBar() })
    }
    renderHud()
    renderActionBar()
  }

  // ── HUD ──
  function setCallout(text, kind) {
    const el = $('tug-callout')
    if (!el) return
    el.textContent = text
    el.className = 'tug-callout show' + (kind === 'dim' ? ' tug-callout-dim' : '')
  }
  function flashQuality(text, cls) {
    const el = $('tug-quality')
    if (!el) return
    el.textContent = text
    el.className = 'tug-quality ' + cls + ' tug-quality-show'
    clearTimeout(flashQuality.t)
    flashQuality.t = setTimeout(() => { el.className = 'tug-quality ' + cls }, 950)
  }
  function renderHtmlCards() {
    const me = getMe()
    const playing = S && S.status === 'playing' && !!mySide
    document.querySelectorAll('#tug-cards button[data-card]').forEach((b) => {
      const meta = CARD_MAP[b.dataset.card]
      if (!meta) return
      const ok = !playing || (me && me.focus >= meta.cost && !isMyLocked() && !resolving)
      b.disabled = !ok
      b.style.borderColor = selectedCard === meta.id ? '#ffd166' : ''
      b.style.boxShadow = selectedCard === meta.id ? '0 0 12px rgba(255,209,102,.45)' : ''
    })
  }
  function renderActionBar() {
    const bar = $('tug-action-bar')
    if (!bar) return
    const meta = CARD_MAP[selectedCard] || CARDS[0]
    const me = getMe()
    const playing = !!(S && S.status === 'playing' && mySide)
    const locked = isMyLocked()
    const accPct = Math.round(effectiveAcc(meta) * 100)
    const nm = $('tug-sel-name')
    if (nm) nm.textContent = meta.emoji + ' ' + meta.name + (meta.cost > 0 ? ' (' + meta.cost + '⚡)' : '')
    const acc = $('tug-sel-acc')
    if (acc) acc.textContent = '命中 ' + accPct + '%'
    const desc = $('tug-sel-desc')
    if (desc) desc.textContent = meta.desc + (me && me.entangledTurns > 0 ? '（被絆繩 -15%）' : '')

    const pv = $('tug-slot-preview')
    if (pv) {
      let html = ''
      const rndCnt = meta.slots - focusAlloc
      for (let i = 0; i < meta.slots; i++) {
        const isF = i >= rndCnt
        html += '<span class="ftk-slot' + (isF ? ' focus' : '') + '">' + (isF ? '★' : '?') + '</span>'
      }
      pv.innerHTML = html
    }

    const avail = me ? Math.max(0, me.focus - meta.cost) : 0
    const fl = $('tug-focus-lbl')
    if (fl) fl.textContent = '⚡ 專注 ' + focusAlloc + '/' + avail
    const fm = $('tug-focus-minus')
    const fp = $('tug-focus-plus')
    if (fm) fm.disabled = !playing || locked || resolving || focusAlloc <= 0
    if (fp) fp.disabled = !playing || locked || resolving || focusAlloc >= maxAllocFor(selectedCard)

    const lb = $('tug-lock')
    if (lb) {
      if (!playing) {
        lb.disabled = true
        lb.textContent = S && S.status === 'finished' ? '對戰結束' : '等待開戰'
      } else if (resolving) {
        lb.disabled = true
        lb.textContent = '✨ 開獎中…'
      } else if (locked) {
        lb.disabled = true
        lb.textContent = '⏳ 等待對手鎖定…'
      } else {
        lb.disabled = false
        lb.textContent = '🎲 鎖定拉繩！'
      }
    }
  }
  function renderHud() {
    if (!S) return
    const nameOf = (side) => {
      const uid = S.sides[side]
      if (!uid) return '空位'
      const p = S.players[uid]
      return p ? p.name + (uid === myUid ? '（你）' : '') : '空位'
    }
    const lockHtml = (side) => {
      if (!S.pending || S.status !== 'playing') return ''
      const has = side === 'A' ? S.pending.a : S.pending.b
      return has ? '<span class="tug-lock-badge">已鎖定</span>' : ''
    }
    const nmA = $('tug-name-a'), nmB = $('tug-name-b')
    if (nmA) nmA.innerHTML = esc(nameOf('A')) + lockHtml('A')
    if (nmB) nmB.innerHTML = lockHtml('B') + esc(nameOf('B'))
    const scA = $('tug-score-a'), scB = $('tug-score-b')
    if (scA) scA.textContent = String(S.scores.A)
    if (scB) scB.textContent = String(S.scores.B)
    const rl = $('tug-round-lbl')
    if (rl) {
      rl.textContent = S.status === 'playing'
        ? '第 ' + S.round.round + ' 小節・第 ' + (S.round.turnIndex + 1) + ' 回合・旗 ' + (S.round.flag >= 0 ? '+' : '') + S.round.flag.toFixed(1)
        : (S.status === 'finished' ? '對戰結束' : '大廳')
    }
    const pips = (uid) => {
      const p = uid ? S.players[uid] : null
      const e = p ? p.focus : 0
      const mx = p ? p.maxFocus : 6
      let html = ''
      for (let i = 0; i < mx; i++) html += '<span class="tug-pip' + (i < e ? ' on' : '') + '"></span>'
      return html
    }
    const eA = $('tug-energy-a'), eB = $('tug-energy-b'), eMe = $('tug-energy-me')
    if (eA) eA.innerHTML = pips(S.sides.A)
    if (eB) eB.innerHTML = pips(S.sides.B)
    if (eMe) eMe.innerHTML = pips(myUid)
    const sk = $('tug-streak')
    if (sk) {
      const me = getMe()
      sk.textContent = me && me.entangledTurns > 0 ? '⛓️ 被絆繩（' + me.entangledTurns + ' 回合命中 -15%）' : (me ? '🎯 命中 ' + me.totalHits + '/' + me.totalSlots : '')
    }
    const st = $('tug-st')
    if (st) {
      if (S.status === 'lobby') {
        st.textContent = Object.keys(S.players).length < 2
          ? '🪢 卡牌拔河（1v1）・等待對手入座，兩人到齊按「開始對戰」'
          : '🪢 兩人就緒！按「開始對戰」開啟立體牌局'
      } else if (S.status === 'playing') {
        st.textContent = '🎲 選 3D 卡牌 → 配專注鎖金格 → 同步開獎拉繩！（先贏 2 節奪冠）'
      } else {
        const wUid = S.sides[S.matchWinner]
        const wName = wUid && S.players[wUid] ? S.players[wUid].name : '?'
        st.textContent = '🏆 ' + wName + ' 奪冠 ' + S.scores.A + ' : ' + S.scores.B
      }
    }
    const res = $('tug-result')
    if (res) {
      if (S.status === 'finished') {
        const wUid = S.sides[S.matchWinner]
        const wName = wUid && S.players[wUid] ? S.players[wUid].name : '?'
        const iWin = wUid === myUid
        let html = '<div class="tug-res-card">'
        html += '<div class="tug-res-title">' + (iWin ? '🏆 你贏了！' : '💪 ' + esc(wName) + ' 奪冠') + '</div>'
        html += '<div class="tug-res-score">' + esc(nameOf('A')) + ' ' + S.scores.A + ' : ' + S.scores.B + ' ' + esc(nameOf('B')) + '</div>'
        for (const h of S.roundHistory) {
          const hn = h.winner === 'A' ? nameOf('A') : nameOf('B')
          html += '<div class="tug-res-row">第 ' + h.round + ' 小節：' + esc(hn) + '（' + h.turns + ' 回合・旗 ' + (h.flag >= 0 ? '+' : '') + h.flag.toFixed(1) + '）</div>'
        }
        const me = getMe()
        if (me) html += '<div class="tug-res-row muted">總命中：' + me.totalHits + '/' + me.totalSlots + '・全中 ' + me.perfectTurns + ' 次</div>'
        html += '<div class="tug-res-actions"><button class="btn pri sm" id="tug-again">🔁 再戰一場</button><button class="btn sm" id="tug-back">🚪 回大廳</button></div></div>'
        res.innerHTML = html
        res.classList.remove('hidden')
      } else {
        res.classList.add('hidden')
        res.innerHTML = ''
      }
    }
    renderHtmlCards()
    renderActionBar()
  }

  // ── 自動入座 ──
  let joinInFlight = false
  function ensureJoin() {
    if (!S || !myUid || joinInFlight) return
    if (S.status === 'lobby' && !S.players[myUid]) {
      joinInFlight = true
      api.post('tug/join').catch(() => {}).then(() => { joinInFlight = false })
    }
  }

  // ── 伺服器狀態應用 ──
  function applyState(s) {
    if (!s) return
    const prevStatus = S ? S.status : null
    S = s
    mySide = S.sides.A === myUid ? 'A' : S.sides.B === myUid ? 'B' : null
    ensureJoin()

    if (S.status === 'playing') {
      const roundChanged = S.round.round !== lastRoundSeen
      const turnAdvanced = S.round.turnIndex > lastTurnSeen
      if (prevStatus !== 'playing' || roundChanged) {
        lockedLocal = false
        resolving = false
        resolveRec = null
        targetFlag = S.round.flag
        displayFlag = S.round.flag
        selectedCard = 'steady'
        focusAlloc = 0
        setCallout('🪢 第 ' + S.round.round + ' 小節開始！點選前景 3D 卡牌', 'gold')
      } else if (turnAdvanced && S.lastRecord) {
        lockedLocal = false
        resolving = true
        resolveStart = performance.now()
        resolveRec = S.lastRecord
        resolveFlipIdx = -1
        resolveClashed = false
        targetFlag = S.lastRecord.flagAfter
        focusAlloc = 0
        const me = getMe()
        if (me && me.focus < (CARD_MAP[selectedCard] || CARDS[0]).cost) selectedCard = 'steady'
        sfx.launch()
        const myR = mySide === 'A' ? resolveRec.a : resolveRec.b
        if (myR) {
          setCallout((CARD_MAP[myR.card] || CARDS[0]).emoji + ' 回合結算！' + myR.hits + '/' + myR.slots.length + ' 命中', 'gold')
        }
        if (stage3d) stage3d.onResolve(resolveRec)
      }
      lastRoundSeen = S.round.round
      lastTurnSeen = S.round.turnIndex
    } else {
      lockedLocal = false
      resolving = false
      resolveRec = null
      targetFlag = 0
      if (S.status === 'finished' && prevStatus === 'playing') {
        const wUid = S.sides[S.matchWinner]
        if (wUid === myUid) sfx.win(); else sfx.lose()
      }
      lastRoundSeen = 0
      lastTurnSeen = 0
    }
    clampFocusAlloc()
    renderHud()
    if (stage3d) stage3d.onState(S)
    if (ctx2d) ctx2d.onState(S)
  }

  // ── 倒數計時器更新 ──
  function updateTimer() {
    const el = $('tug-timer')
    if (!el) return
    if (!S || S.status !== 'playing' || !S.pending) {
      el.textContent = '--'
      return
    }
    const leftMs = S.round.turnWindowMs - (Date.now() + serverOffsetMs - S.pending.startedAt)
    const sec = Math.max(0, Math.ceil(leftMs / 1000))
    el.textContent = sec + 's'
  }

  // ── 建立高解析 3D 卡牌貼圖 ──
  function drawCardFront(card) {
    const c = document.createElement('canvas')
    c.width = 256
    c.height = 360
    const g = c.getContext('2d')
    // 背景
    const bg = g.createLinearGradient(0, 0, 256, 360)
    bg.addColorStop(0, '#1e2c44')
    bg.addColorStop(0.5, '#121b2c')
    bg.addColorStop(1, '#0b101a')
    g.fillStyle = bg
    g.fillRect(0, 0, 256, 360)
    // 內框光暈
    g.strokeStyle = card.color
    g.lineWidth = 10
    g.strokeRect(10, 10, 236, 340)
    g.strokeStyle = 'rgba(255,255,255,0.28)'
    g.lineWidth = 2
    g.strokeRect(20, 20, 216, 320)
    // 頂部標籤色帶
    const band = g.createLinearGradient(0, 22, 256, 22)
    band.addColorStop(0, card.color)
    band.addColorStop(1, '#182438')
    g.globalAlpha = 0.35
    g.fillStyle = band
    g.fillRect(21, 21, 214, 52)
    g.globalAlpha = 1
    // 消耗徽章
    if (card.cost > 0) {
      g.fillStyle = '#f59f00'
      g.beginPath(); g.arc(210, 48, 22, 0, Math.PI * 2); g.fill()
      g.strokeStyle = '#fff3bf'; g.lineWidth = 3; g.stroke()
      g.fillStyle = '#2b1900'; g.font = 'bold 20px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
      g.fillText(card.cost + '⚡', 210, 49)
    }
    // 標題
    g.fillStyle = '#ffffff'; g.font = 'bold 27px sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle'
    g.fillText(card.name, 30, 48)
    // 中央紋章圓底
    const rad = g.createRadialGradient(128, 152, 8, 128, 152, 74)
    rad.addColorStop(0, card.color)
    rad.addColorStop(1, 'rgba(0,0,0,0)')
    g.globalAlpha = 0.42
    g.fillStyle = rad
    g.beginPath(); g.arc(128, 152, 74, 0, Math.PI * 2); g.fill()
    g.globalAlpha = 1
    g.font = '86px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
    g.fillText(card.emoji, 128, 156)
    // 擲骰格預覽
    const n = card.slots
    const sw = 28, gap = 8
    const totalW = n * sw + (n - 1) * gap
    const sx = (256 - totalW) * 0.5
    for (let i = 0; i < n; i++) {
      g.fillStyle = 'rgba(255,255,255,0.14)'
      g.fillRect(sx + i * (sw + gap), 238, sw, sw)
      g.strokeStyle = card.color
      g.lineWidth = 2.5
      g.strokeRect(sx + i * (sw + gap), 238, sw, sw)
    }
    // 命中率與效果
    g.fillStyle = '#9ed0ff'; g.font = 'bold 22px sans-serif'; g.textAlign = 'center'
    g.fillText(card.slots + '格 · 命中 ' + Math.round(card.accuracy * 100) + '%', 128, 294)
    g.fillStyle = '#e6eef8'; g.font = 'bold 20px sans-serif'
    g.fillText(card.short, 128, 326)
    return c
  }

  function drawCardBack() {
    const c = document.createElement('canvas')
    c.width = 256; c.height = 360
    const g = c.getContext('2d')
    g.fillStyle = '#182235'; g.fillRect(0, 0, 256, 360)
    g.strokeStyle = '#d4a657'; g.lineWidth = 10; g.strokeRect(10, 10, 236, 340)
    g.strokeStyle = 'rgba(255,214,102,0.35)'; g.lineWidth = 3; g.strokeRect(24, 24, 208, 312)
    g.fillStyle = '#d4a657'; g.font = '72px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
    g.fillText('🪢', 128, 180)
    return c
  }

  // ── Three.js 偽 3D 桌遊舞台＋3D 扇形卡牌＋3D 擲骰水晶 ──
  async function buildThree() {
    let THREE
    try { THREE = await import('/api/arcade/assets/three.module.js') } catch { return null }
    let renderer
    try {
      renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' })
    } catch { return null }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.16
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap

    stageEl.classList.add('tug-3d-on')
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0x132238)
    scene.fog = new THREE.Fog(0x132238, 26, 64)

    // 6 面 PMREM 柔光棚（避免側面變黑貼紙）
    if (THREE.PMREMGenerator) {
      try {
        const pmrem = new THREE.PMREMGenerator(renderer)
        const envScene = new THREE.Scene()
        envScene.background = new THREE.Color(0x3a527a)
        const panelGeo = new THREE.PlaneGeometry(14, 14)
        const panels = [
          { pos: [0, 8, 0], rot: [Math.PI / 2, 0, 0], col: 0xfff6e8 },
          { pos: [0, -8, 0], rot: [-Math.PI / 2, 0, 0], col: 0x3b4d68 },
          { pos: [-9, 1, 0], rot: [0, Math.PI / 2, 0], col: 0xffd7b0 },
          { pos: [9, 1, 0], rot: [0, -Math.PI / 2, 0], col: 0x99d0ff },
          { pos: [0, 2, 9], rot: [0, Math.PI, 0], col: 0xdceaff },
          { pos: [0, 2, -9], rot: [0, 0, 0], col: 0x6280b2 },
        ]
        for (const p of panels) {
          const m = new THREE.Mesh(panelGeo, new THREE.MeshBasicMaterial({ color: p.col, side: THREE.DoubleSide }))
          m.position.set(p.pos[0], p.pos[1], p.pos[2])
          m.rotation.set(p.rot[0], p.rot[1], p.rot[2])
          envScene.add(m)
        }
        scene.environment = pmrem.fromScene(envScene).texture
        pmrem.dispose()
      } catch {}
    }

    // 廣角透視攝影機（pseudo-3d-camera-craft）
    const CAM_FOV = 60
    const camera = new THREE.PerspectiveCamera(CAM_FOV, 16 / 9, 0.1, 120)
    camera.position.set(0, 4.7, 12.2)
    camera.lookAt(0, 0.65, 0)
    scene.add(camera)

    // 三點式色溫燈光
    scene.add(new THREE.HemisphereLight(0xeef6ff, 0x3f4e68, 0.95))
    const keyLight = new THREE.DirectionalLight(0xffe7c2, 1.8)
    keyLight.position.set(-9, 13, 9)
    keyLight.castShadow = true
    keyLight.shadow.mapSize.set(1024, 1024)
    keyLight.shadow.camera.left = -16; keyLight.shadow.camera.right = 16
    keyLight.shadow.camera.top = 12; keyLight.shadow.camera.bottom = -12
    scene.add(keyLight)
    const rimLight = new THREE.DirectionalLight(0x7cc4ff, 1.25)
    rimLight.position.set(11, 6, -8)
    scene.add(rimLight)

    // 遠景反視差群組
    const envGroup = new THREE.Group()
    scene.add(envGroup)
    for (let i = 0; i < 6; i++) {
      const col = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.65, 6 + (i % 2) * 2.5, 6),
        new THREE.MeshStandardMaterial({ color: 0x263a57, flatShading: true, roughness: 0.72, metalness: 0.15 }),
      )
      const angle = (i / 6) * Math.PI * 1.15 - Math.PI * 0.58
      col.position.set(Math.sin(angle) * 16, 1.5, -10 - Math.cos(angle) * 5)
      envGroup.add(col)
    }

    // 舞台根群組（圍繞中心做 Lissajous 呼吸＋滑鼠視差＋彈簧衝擊）
    const stageRig = new THREE.Group()
    stageRig.position.y = 0.85
    scene.add(stageRig)

    // 桌遊厚體底座（四層 Z 軸立體盒）
    const plinthOuter = new THREE.Mesh(
      new THREE.BoxGeometry(21.6, 1.1, 7.6),
      new THREE.MeshStandardMaterial({ color: 0x3b485e, flatShading: true, roughness: 0.55, metalness: 0.22 }),
    )
    plinthOuter.position.y = -0.68
    plinthOuter.receiveShadow = true
    stageRig.add(plinthOuter)
    const boardRim = new THREE.Mesh(
      new THREE.BoxGeometry(20.6, 0.34, 6.6),
      new THREE.MeshStandardMaterial({ color: 0xd9a85c, flatShading: true, roughness: 0.42, metalness: 0.3 }),
    )
    boardRim.position.y = -0.14
    boardRim.receiveShadow = true
    stageRig.add(boardRim)
    const turf = new THREE.Mesh(
      new THREE.BoxGeometry(19.6, 0.18, 5.8),
      new THREE.MeshStandardMaterial({ color: 0x2e6448, flatShading: true, roughness: 0.85, metalness: 0.08 }),
    )
    turf.position.y = 0.02
    turf.receiveShadow = true
    stageRig.add(turf)
    // 中央跑道溝槽
    const lane = new THREE.Mesh(
      new THREE.BoxGeometry(18.6, 0.04, 2.3),
      new THREE.MeshStandardMaterial({ color: 0x566b4e, flatShading: true, roughness: 0.9 }),
    )
    lane.position.y = 0.12
    lane.receiveShadow = true
    stageRig.add(lane)

    // 刻線與勝線（±WIN_LINE）
    const mkLine = (x, color, w) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(w || 0.18, 0.06, 2.35),
        new THREE.MeshBasicMaterial({ color }),
      )
      m.position.set(x, 0.14, 0)
      stageRig.add(m)
      return m
    }
    mkLine(0, 0xf1f5f9, 0.14)
    mkLine(-6.2, 0xffd166, 0.24)
    mkLine(6.2, 0x7fd4ff, 0.24)
    // 四角雕柱
    for (const sx of [-9.4, 9.4]) {
      for (const sz of [-2.6, 2.6]) {
        const pillar = new THREE.Mesh(
          new THREE.CylinderGeometry(0.28, 0.34, 1.4, 6),
          new THREE.MeshStandardMaterial({ color: 0xc9a36b, flatShading: true, roughness: 0.5, metalness: 0.25 }),
        )
        pillar.position.set(sx, 0.72, sz)
        pillar.castShadow = true
        stageRig.add(pillar)
        const orb = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.22, 0),
          new THREE.MeshStandardMaterial({ color: sx < 0 ? 0xff6b57 : 0x45b0ff, emissive: sx < 0 ? 0xff3b2f : 0x228be6, emissiveIntensity: 0.7, roughness: 0.25 }),
        )
        orb.position.set(sx, 1.65, sz)
        stageRig.add(orb)
      }
    }

    // 旗幟
    const flagGroup = new THREE.Group()
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.075, 2.9, 8),
      new THREE.MeshStandardMaterial({ color: 0xe6edf5, roughness: 0.35, metalness: 0.35 }),
    )
    pole.position.y = 1.55
    pole.castShadow = true
    flagGroup.add(pole)
    const clothGeo = new THREE.PlaneGeometry(1.35, 0.85, 8, 3)
    const clothBase = clothGeo.attributes.position.array.slice()
    const cloth = new THREE.Mesh(
      clothGeo,
      new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.65, side: THREE.DoubleSide }),
    )
    cloth.position.set(0.68, 2.55, 0)
    cloth.castShadow = true
    flagGroup.add(cloth)
    stageRig.add(flagGroup)

    // 桌遊微縮棋子角色（faceted low-poly + 底座）
    function makeFigurine(colorHex, dirX) {
      const g = new THREE.Group()
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(0.46, 0.52, 0.16, 10),
        new THREE.MeshStandardMaterial({ color: 0x2b3648, flatShading: true, roughness: 0.45, metalness: 0.3 }),
      )
      base.position.y = 0.2
      base.castShadow = true
      g.add(base)
      const bodyMat = new THREE.MeshStandardMaterial({ color: colorHex, flatShading: true, roughness: 0.52, metalness: 0.14 })
      const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 0.82, 7), bodyMat)
      torso.position.y = 0.68
      torso.castShadow = true
      g.add(torso)
      const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.25, 0), new THREE.MeshStandardMaterial({ color: 0xf4cfb0, flatShading: true, roughness: 0.55 }))
      head.position.y = 1.32
      head.castShadow = true
      g.add(head)
      const helm = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.28, 6), bodyMat)
      helm.position.y = 1.56
      helm.castShadow = true
      g.add(helm)
      for (const sd of [-1, 1]) {
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.13, 0.13), bodyMat)
        arm.position.set(dirX < 0 ? 0.34 : -0.34, 0.96, sd * 0.2)
        arm.rotation.z = dirX < 0 ? -0.18 : 0.18
        arm.castShadow = true
        g.add(arm)
      }
      const shield = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.58, 0),
        new THREE.MeshBasicMaterial({ color: 0x7fd4ff, transparent: true, opacity: 0.28, wireframe: false }),
      )
      shield.position.y = 0.92
      shield.visible = false
      g.add(shield)
      return { group: g, bodyMat, shield, phase: Math.random() * 6.28 }
    }
    const teamA = []
    const teamB = []
    const spots = [{ x: 0, z: 0 }, { x: 1.25, z: -0.78 }, { x: 1.25, z: 0.78 }]
    for (const sp of spots) {
      const a = makeFigurine(0xff6b57, -1)
      a.group.userData.home = { x: -5.2 - sp.x, z: sp.z }
      a.group.position.set(a.group.userData.home.x, 0, sp.z)
      stageRig.add(a.group); teamA.push(a)
      const b = makeFigurine(0x3fa7ff, 1)
      b.group.userData.home = { x: 5.2 + sp.x, z: sp.z }
      b.group.position.set(b.group.userData.home.x, 0, sp.z)
      stageRig.add(b.group); teamB.push(b)
    }

    // 編織繩索（InstancedMesh）
    const ROPE_N = 28
    const rope = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.06, 0.06, 1, 8),
      new THREE.MeshStandardMaterial({ color: 0xd9b37c, roughness: 0.72, metalness: 0.1 }),
      ROPE_N,
    )
    rope.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    stageRig.add(rope)
    const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _d = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3()
    const UP = new THREE.Vector3(0, 1, 0)
    const ropeP0 = new THREE.Vector3(), ropeP1 = new THREE.Vector3(), ropeP2 = new THREE.Vector3()
    function layoutRope() {
      for (let i = 0; i < ROPE_N; i++) {
        const t0 = i / ROPE_N, t1 = (i + 1) / ROPE_N
        const u0 = 1 - t0, u1 = 1 - t1
        _a.set(u0 * u0 * ropeP0.x + 2 * u0 * t0 * ropeP1.x + t0 * t0 * ropeP2.x, u0 * u0 * ropeP0.y + 2 * u0 * t0 * ropeP1.y + t0 * t0 * ropeP2.y, 0)
        _b.set(u1 * u1 * ropeP0.x + 2 * u1 * t1 * ropeP1.x + t1 * t1 * ropeP2.x, u1 * u1 * ropeP0.y + 2 * u1 * t1 * ropeP1.y + t1 * t1 * ropeP2.y, 0)
        _p.copy(_a).add(_b).multiplyScalar(0.5)
        _d.copy(_b).sub(_a)
        const len = Math.max(0.001, _d.length())
        _q.setFromUnitVectors(UP, _d.normalize())
        _s.set(1, len * 1.08, 1)
        _m.compose(_p, _q, _s)
        rope.setMatrixAt(i, _m)
      }
      rope.instanceMatrix.needsUpdate = true
    }

    // 3D 水晶擲骰槽（開獎時在雙方上方逐格翻轉）
    const MAX_SLOTS = 5
    function makeSlotTokens(xCenter) {
      const arr = []
      const geo = new THREE.OctahedronGeometry(0.32, 0)
      for (let i = 0; i < MAX_SLOTS; i++) {
        const mat = new THREE.MeshStandardMaterial({ color: 0x3a4d68, emissive: 0x101828, emissiveIntensity: 0.35, flatShading: true, roughness: 0.25, metalness: 0.3 })
        const mesh = new THREE.Mesh(geo, mat)
        mesh.visible = false
        mesh.position.set(xCenter, 3.05, 0.35)
        stageRig.add(mesh)
        arr.push({ mesh, mat, baseX: xCenter })
      }
      return arr
    }
    const tokensA = makeSlotTokens(-4.2)
    const tokensB = makeSlotTokens(4.2)

    // 揚塵與火花粒子
    const P_N = 90
    const pGeo = new THREE.BufferGeometry()
    const pPos = new Float32Array(P_N * 3)
    const pVel = new Float32Array(P_N * 3)
    const pLife = new Float32Array(P_N)
    for (let i = 0; i < P_N; i++) pPos[i * 3 + 1] = -50
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3))
    const pMat = new THREE.PointsMaterial({ color: 0xffe066, size: 0.19, transparent: true, opacity: 0.9 })
    stageRig.add(new THREE.Points(pGeo, pMat))
    function burst(x, y, z, color, count) {
      let n = 0
      const cap = count || 24
      for (let i = 0; i < P_N && n < cap; i++) {
        if (pLife[i] > 0) continue
        pLife[i] = 0.55 + Math.random() * 0.4
        pPos[i * 3] = x + (Math.random() - 0.5) * 1.4
        pPos[i * 3 + 1] = y + (Math.random() - 0.5) * 0.5
        pPos[i * 3 + 2] = z + (Math.random() - 0.5) * 1.2
        pVel[i * 3] = (Math.random() - 0.5) * 3.4
        pVel[i * 3 + 1] = 1.6 + Math.random() * 2.4
        pVel[i * 3 + 2] = (Math.random() - 0.5) * 2.2
        n++
      }
      if (color) pMat.color.set(color)
      pGeo.attributes.position.needsUpdate = true
    }

    // ── 前景真 3D 倒角扇形手牌（掛載於 camera 空間）──
    const cardHand = new THREE.Group()
    camera.add(cardHand)
    const backTex = new THREE.CanvasTexture(drawCardBack())
    backTex.colorSpace = THREE.SRGBColorSpace
    const cardGeo = new THREE.BoxGeometry(1.12, 1.56, 0.075)
    const cardSideMat = new THREE.MeshStandardMaterial({ color: 0xd4a657, roughness: 0.35, metalness: 0.36 })
    const cardBackMat = new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.45, metalness: 0.25 })
    const cardMeshes = []
    for (let i = 0; i < CARDS.length; i++) {
      const card = CARDS[i]
      const fTex = new THREE.CanvasTexture(drawCardFront(card))
      fTex.colorSpace = THREE.SRGBColorSpace
      const frontMat = new THREE.MeshStandardMaterial({ map: fTex, roughness: 0.32, metalness: 0.14 })
      const mats = [cardSideMat, cardSideMat, cardSideMat, cardSideMat, frontMat, cardBackMat]
      const mesh = new THREE.Mesh(cardGeo, mats)
      mesh.userData.cardId = card.id
      mesh.userData.idx = i
      // 選中發光邊框
      const rim = new THREE.Mesh(
        new THREE.BoxGeometry(1.19, 1.63, 0.045),
        new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.0 }),
      )
      rim.position.z = -0.02
      mesh.add(rim)
      cardHand.add(mesh)
      cardMeshes.push({ mesh, rim, frontMat, card, idx: i })
    }
    let hoveredCardId = null
    let handScale = 1
    function layoutHandTargets() {
      const aspect = camera.aspect || 1.6
      const z = -5.6
      const visH = 2 * Math.abs(z) * Math.tan((CAM_FOV * Math.PI / 180) * 0.5)
      const visW = visH * aspect
      const count = cardMeshes.length
      const maxSpan = Math.min(visW * 0.86, 7.2)
      handScale = clamp(visW / 12.2, 0.48, 0.78)
      cardHand.position.set(0, -visH * 0.145, z)
      cardHand.scale.setScalar(handScale)
      return { spread: maxSpan / Math.max(1, count - 1) / handScale }
    }
    let handLayout = layoutHandTargets()

    // 飛出場中的出牌特效卡
    const flyingCard = new THREE.Mesh(cardGeo, [cardSideMat, cardSideMat, cardSideMat, cardSideMat, cardBackMat, cardBackMat])
    flyingCard.visible = false
    stageRig.add(flyingCard)

    // 滑鼠指標視差＋Raycaster 互動
    const raycaster = new THREE.Raycaster()
    const ndc = new THREE.Vector2(99, 99)
    let ptrX = 0, ptrY = 0
    function updatePointer(e) {
      const rect = stageEl.getBoundingClientRect()
      if (rect.width < 10 || rect.height < 10) return
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
      ptrX = ndc.x
      ptrY = ndc.y
      raycaster.setFromCamera(ndc, camera)
      const hits = raycaster.intersectObjects(cardMeshes.map((c) => c.mesh), false)
      hoveredCardId = hits.length > 0 ? hits[0].object.userData.cardId : null
      stageEl.style.cursor = hoveredCardId ? 'pointer' : 'default'
    }
    stageEl.addEventListener('pointermove', updatePointer)
    stageEl.addEventListener('pointerleave', () => { ptrX = 0; ptrY = 0; hoveredCardId = null; ndc.set(99, 99); stageEl.style.cursor = 'default' })
    stageEl.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button') || e.target.closest('.ftk-action-bar')) return
      updatePointer(e)
      if (hoveredCardId) {
        selectCard(hoveredCardId)
        spDolly.vel += 0.8
      }
    })

    // 二階臨界阻尼彈簧鏡頭（stiff = 68, damp = 10.5）
    const spYaw = { pos: 0, vel: 0 }
    const spPitch = { pos: 0, vel: 0 }
    const spRoll = { pos: 0, vel: 0 }
    const spDolly = { pos: 0, vel: 0 }
    function stepSpring(sp, dt) {
      sp.vel += (-68 * sp.pos - 10.5 * sp.vel) * dt
      sp.pos += sp.vel * dt
    }

    function resize() {
      const w = stageEl.clientWidth || 640
      const h = stageEl.clientHeight || 440
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      handLayout = layoutHandTargets()
    }
    resize()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null
    if (ro) ro.observe(stageEl)
    else window.addEventListener('resize', resize)

    function updateTokens(tokens, roll, elapsed, xSign) {
      if (!resolving || !roll || !roll.slots) {
        for (const tk of tokens) tk.mesh.visible = false
        return
      }
      const n = roll.slots.length
      for (let i = 0; i < MAX_SLOTS; i++) {
        const tk = tokens[i]
        if (i >= n) { tk.mesh.visible = false; continue }
        tk.mesh.visible = true
        const tx = tk.baseX + (i - (n - 1) * 0.5) * 0.86
        tk.mesh.position.set(tx, 3.0 + Math.sin(elapsed * 5 + i) * 0.08, 0.45)
        const flipAt = 0.42 + i * 0.16
        if (elapsed < flipAt) {
          tk.mat.color.setHex(0x6c7f99)
          tk.mat.emissive.setHex(0x162235)
          tk.mat.emissiveIntensity = 0.35
          tk.mesh.rotation.y = elapsed * 10 + i
          tk.mesh.scale.setScalar(0.85)
        } else {
          const out = roll.slots[i]
          if (out === 'focus') {
            tk.mat.color.setHex(0xffe066)
            tk.mat.emissive.setHex(0xf59f00)
            tk.mat.emissiveIntensity = 1.15
          } else if (out === 'hit') {
            tk.mat.color.setHex(xSign < 0 ? 0xff7b66 : 0x59b8ff)
            tk.mat.emissive.setHex(xSign < 0 ? 0xc92a2a : 0x1971c2)
            tk.mat.emissiveIntensity = 0.8
          } else {
            tk.mat.color.setHex(0x3b4252)
            tk.mat.emissive.setHex(0x11151d)
            tk.mat.emissiveIntensity = 0.1
          }
          const pop = Math.max(0, 1 - (elapsed - flipAt) * 4.5)
          tk.mesh.scale.setScalar(1.0 + pop * 0.55)
          tk.mesh.rotation.y = (elapsed - flipAt) * 2.2
        }
      }
    }

    let rafId = 0
    let lastT = performance.now()
    function frame() {
      rafId = requestAnimationFrame(frame)
      const now = performance.now()
      const dt = Math.min(0.05, (now - lastT) / 1000)
      lastT = now
      const t = now / 1000
      const reduced = prefersReducedMotion()

      // 回合開獎節奏：飛卡 → 逐格翻晶 → 拔河衝撞
      if (resolving && resolveRec) {
        const el = (now - resolveStart) / 1000
        if (el < 0.45) {
          flyingCard.visible = true
          const p = el / 0.45
          flyingCard.position.set(0, Math.sin(p * Math.PI) * 2.4 + 0.9, 3.6 * (1 - p))
          flyingCard.rotation.set(p * Math.PI * 2, p * Math.PI * 1.5, 0)
        } else {
          flyingCard.visible = false
        }
        const maxSlots = Math.max(resolveRec.a.slots.length, resolveRec.b.slots.length)
        const flipIdx = Math.floor((el - 0.42) / 0.16)
        if (flipIdx >= 0 && flipIdx < maxSlots && flipIdx > resolveFlipIdx) {
          resolveFlipIdx = flipIdx
          const aOut = resolveRec.a.slots[flipIdx]
          const bOut = resolveRec.b.slots[flipIdx]
          const myOut = mySide === 'B' ? bOut : aOut
          if (myOut === 'focus') { sfx.flipFocus(); spDolly.vel += 1.5; burst(mySide === 'B' ? 4.2 : -4.2, 3.0, 0.4, 0xffe066, 14) }
          else if (myOut === 'hit') { sfx.flipHit(); spDolly.vel += 0.9 }
          else if (myOut === 'miss') { sfx.flipMiss() }
        }
        updateTokens(tokensA, resolveRec.a, el, -1)
        updateTokens(tokensB, resolveRec.b, el, 1)

        if (el >= 1.42 && !resolveClashed) {
          resolveClashed = true
          sfx.clash()
          teamLunge.A = resolveRec.a.hits > 0 ? 1.0 : 0.15
          teamLunge.B = resolveRec.b.hits > 0 ? 1.0 : 0.15
          spPitch.vel += 0.28
          spDolly.vel -= 2.4
          spRoll.vel += (resolveRec.net >= 0 ? -0.18 : 0.18)
          burst(-displayFlag * 0.72, 1.0, 0, resolveRec.net >= 0 ? 0xff8d7a : 0x7fd4ff, 28)
          flashQuality(resolveRec.net >= 0 ? '紅方拉回 +' + Math.abs(resolveRec.net).toFixed(1) : '藍方拉回 +' + Math.abs(resolveRec.net).toFixed(1), resolveRec.net >= 0 ? 'tug-q-perfect' : 'tug-q-good')
        }
        if (el >= 2.35) {
          resolving = false
          resolveRec = null
          for (const tk of tokensA) tk.mesh.visible = false
          for (const tk of tokensB) tk.mesh.visible = false
          renderActionBar()
        }
      } else {
        flyingCard.visible = false
        for (const tk of tokensA) tk.mesh.visible = false
        for (const tk of tokensB) tk.mesh.visible = false
      }

      // 旗幟與隊伍動態（flag > 0 時紅方勝，旗向左 -X 移）
      displayFlag += (targetFlag - displayFlag) * Math.min(1, dt * 6.5)
      teamLunge.A *= Math.exp(-dt * 4.5)
      teamLunge.B *= Math.exp(-dt * 4.5)
      const fx = clamp((displayFlag / WIN_LINE) * -6.2, -6.2, 6.2)
      flagGroup.position.x = fx
      const posAttr = clothGeo.attributes.position
      for (let i = 0; i < posAttr.count; i++) {
        posAttr.setZ(i, Math.sin(clothBase[i * 3] * 3.2 + t * 6.5) * 0.08 * (1 + clothBase[i * 3 + 1]))
      }
      posAttr.needsUpdate = true

      for (const c of teamA) {
        const h = c.group.userData.home
        c.group.position.x = h.x + fx * 0.14 - teamLunge.A * 0.45
        c.group.position.y = Math.sin(t * 2.8 + c.phase) * 0.04
        c.group.rotation.z = 0.16 + teamLunge.A * 0.25
        c.shield.visible = !!(resolveRec && resolveRec.a && resolveRec.a.card === 'wall' && resolveRec.a.hits >= 1)
      }
      for (const c of teamB) {
        const h = c.group.userData.home
        c.group.position.x = h.x + fx * 0.14 + teamLunge.B * 0.45
        c.group.position.y = Math.sin(t * 2.8 + c.phase) * 0.04
        c.group.rotation.z = -(0.16 + teamLunge.B * 0.25)
        c.shield.visible = !!(resolveRec && resolveRec.b && resolveRec.b.card === 'wall' && resolveRec.b.hits >= 1)
      }

      ropeP0.set(teamA[0].group.position.x + 0.45, 0.92, 0)
      ropeP2.set(teamB[0].group.position.x - 0.45, 0.92, 0)
      ropeP1.set(fx, 0.72 + (teamLunge.A + teamLunge.B) * 0.12, 0)
      layoutRope()

      // 粒子
      for (let i = 0; i < P_N; i++) {
        if (pLife[i] <= 0) continue
        pLife[i] -= dt
        pPos[i * 3] += pVel[i * 3] * dt
        pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt
        pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt
        pVel[i * 3 + 1] -= 4.2 * dt
        if (pLife[i] <= 0 || pPos[i * 3 + 1] < 0.05) { pLife[i] = 0; pPos[i * 3 + 1] = -50 }
      }
      pGeo.attributes.position.needsUpdate = true

      // Anchored Lissajous + 滑鼠微視差 + 彈簧鏡頭
      stepSpring(spYaw, dt); stepSpring(spPitch, dt); stepSpring(spRoll, dt); stepSpring(spDolly, dt)
      const oYaw = reduced ? 0 : Math.sin(t * 0.82) * 0.06 + Math.sin(t * 0.35) * 0.025 + ptrX * 0.055 + spYaw.pos
      const oPitch = reduced ? 0 : 0.025 + Math.cos(t * 0.66) * 0.028 - ptrY * 0.035 + spPitch.pos
      const oRoll = reduced ? 0 : Math.sin(t * 0.51 + 0.7) * 0.012 + spRoll.pos
      stageRig.rotation.set(oPitch, oYaw, oRoll)
      envGroup.position.set(-oYaw * 3.2, oPitch * 1.8, 0)
      camera.position.x += ((fx * 0.16) - camera.position.x) * Math.min(1, dt * 3.2)
      camera.position.z += ((13.0 - spDolly.pos * 0.45) - camera.position.z) * Math.min(1, dt * 7)
      camera.lookAt(0, 0.45, 0)

      // 3D 扇形手牌動畫
      const mid = (cardMeshes.length - 1) * 0.5
      const me = getMe()
      const locked = isMyLocked()
      for (const cm of cardMeshes) {
        const offset = cm.idx - mid
        const isSel = selectedCard === cm.card.id
        const isHov = hoveredCardId === cm.card.id
        const afford = !S || S.status !== 'playing' || !me || me.focus >= cm.card.cost
        const hideHand = resolving || locked
        const tx = offset * handLayout.spread
        const ty = (hideHand ? -0.95 : 0) - Math.abs(offset) * 0.08 + (isSel ? 0.36 : 0) + (isHov ? 0.28 : 0)
        const tz = (isSel ? 0.82 : 0) + (isHov ? 0.48 : 0) - Math.abs(offset) * 0.05
        const k = Math.min(1, dt * 11)
        cm.mesh.position.x += (tx - cm.mesh.position.x) * k
        cm.mesh.position.y += (ty - cm.mesh.position.y) * k
        cm.mesh.position.z += (tz - cm.mesh.position.z) * k
        const rz = (isSel || isHov) ? 0 : -offset * 0.075
        const rx = isHov ? -ptrY * 0.18 - 0.08 : -0.14
        const ry = isHov ? ptrX * 0.22 : -offset * 0.05
        cm.mesh.rotation.x += (rx - cm.mesh.rotation.x) * k
        cm.mesh.rotation.y += (ry - cm.mesh.rotation.y) * k
        cm.mesh.rotation.z += (rz - cm.mesh.rotation.z) * k
        cm.rim.material.opacity = isSel ? 0.72 + Math.sin(t * 6) * 0.18 : (isHov ? 0.38 : 0)
        cm.frontMat.color.setHex(afford ? 0xffffff : 0x6b7280)
      }

      updateTimer()
      renderer.render(scene, camera)
    }

    rafId = requestAnimationFrame(frame)
    return {
      onState() {},
      onResolve() {
        spDolly.vel += 1.6
      },
      resize,
      dispose() {
        cancelAnimationFrame(rafId)
        if (ro) ro.disconnect()
        stageEl.classList.remove('tug-3d-on')
        renderer.dispose()
      },
    }
  }

  // ── 2D 降級舞台 ──
  function build2d() {
    const ctx = cv.getContext('2d')
    if (!ctx) return null
    function resize() {
      const w = stageEl.clientWidth || 640
      const h = stageEl.clientHeight || 440
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      cv.width = w * dpr; cv.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    let rafId = 0
    function frame() {
      rafId = requestAnimationFrame(frame)
      const w = stageEl.clientWidth || 640, h = stageEl.clientHeight || 440
      displayFlag += (targetFlag - displayFlag) * 0.12
      ctx.fillStyle = '#132238'; ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = '#2e6448'; ctx.fillRect(0, h * 0.48, w, h * 0.52)
      const fx = w * 0.5 - (displayFlag / WIN_LINE) * w * 0.32
      ctx.strokeStyle = '#d9b37c'; ctx.lineWidth = 5
      ctx.beginPath(); ctx.moveTo(w * 0.15, h * 0.56); ctx.lineTo(w * 0.85, h * 0.56); ctx.stroke()
      ctx.fillStyle = '#ffd166'; ctx.fillRect(fx - 4, h * 0.42, 8, h * 0.16)
      updateTimer()
    }
    rafId = requestAnimationFrame(frame)
    return { onState() {}, resize, dispose() { cancelAnimationFrame(rafId) } }
  }

  // ── DOM 事件綁定 ──
  document.querySelectorAll('#tug-cards button[data-card]').forEach((b) => {
    b.addEventListener('click', (e) => { e.currentTarget.blur(); selectCard(b.dataset.card) })
  })
  const btnFm = $('tug-focus-minus')
  const btnFp = $('tug-focus-plus')
  const btnLock = $('tug-lock')
  if (btnFm) btnFm.addEventListener('click', () => { btnFm.blur(); changeFocus(-1) })
  if (btnFp) btnFp.addEventListener('click', () => { btnFp.blur(); changeFocus(1) })
  if (btnLock) btnLock.addEventListener('click', () => { btnLock.blur(); lockTurn() })

  document.addEventListener('keydown', (e) => {
    if (api.getCurrentTab && api.getCurrentTab() !== 'tug') return
    if (e.repeat) return
    if (/^Digit[1-6]$/.test(e.code)) {
      const idx = Number(e.code.slice(5)) - 1
      if (CARDS[idx]) selectCard(CARDS[idx].id)
    } else if (e.code === 'ArrowUp' || e.code === 'ArrowRight' || e.key === '+' || e.key === '=') {
      changeFocus(1)
    } else if (e.code === 'ArrowDown' || e.code === 'ArrowLeft' || e.key === '-') {
      changeFocus(-1)
    } else if (e.code === 'Space' || e.code === 'Enter') {
      if (S && S.status === 'playing' && !isMyLocked() && !resolving) {
        e.preventDefault()
        lockTurn()
      }
    }
  })

  const btnStart = $('tug-start')
  if (btnStart) btnStart.addEventListener('click', () => {
    btnStart.blur()
    api.post('tug/start').then((d) => {
      if (!d.ok) api.toast(d.error || '開始失敗')
      else api.toast('🪢 對戰開始！點選 3D 卡牌並分配專注')
    }).catch(() => api.toast('開始失敗'))
  })
  const btnLeave = $('tug-leave')
  if (btnLeave) btnLeave.addEventListener('click', () => {
    btnLeave.blur()
    if (S && S.status === 'playing' && !confirm('現在離場等同棄權，確定要離開嗎？')) return
    api.post('tug/leave').then((d) => { if (d && !d.ok) api.toast(d.error || '離開失敗') }).catch(() => {})
  })
  const btnReset = $('tug-reset')
  if (btnReset) btnReset.addEventListener('click', () => {
    btnReset.blur()
    if (S && S.status === 'playing' && !confirm('對戰進行中，重置將回到大廳！確定？')) return
    api.post('tug/reset').catch(() => {})
  })
  const btnShare = $('tug-share')
  if (btnShare) btnShare.addEventListener('click', () => {
    btnShare.blur()
    api.post('tug/share').then((d) => api.toast(d && d.ok ? '📣 戰報已公佈！' : (d && d.error) || '公佈失敗')).catch(() => {})
  })
  const btnMute = $('tug-mute')
  if (btnMute) btnMute.addEventListener('click', (e) => {
    e.currentTarget.blur()
    muted = !muted
    btnMute.textContent = muted ? '🔇 音效：關' : '🔊 音效：開'
  })
  document.addEventListener('click', (e) => {
    if (e.target.closest && e.target.closest('#tug-again')) {
      api.post('tug/start').then((d) => { if (!d.ok) api.toast(d.error || '再戰失敗') }).catch(() => {})
    }
    if (e.target.closest && e.target.closest('#tug-back')) api.post('tug/reset').catch(() => {})
  })
  if (api.onSfxChange) api.onSfxChange((on) => { if (!on) muted = true })

  // ── 除錯鉤子與啟動 ──
  window.__TUG_ON_STATE__ = (s) => applyState(s)
  window.__TUG_DEBUG__ = () => ({ S, myUid, selectedCard, focusAlloc, locked: isMyLocked(), resolving, cardCount: CARDS.length })
  if (api.onWsMessage) api.onWsMessage((msg) => {
    if (msg && msg.type === 'tug' && msg.tug) {
      if (msg.serverNow) serverOffsetMs = msg.serverNow - Date.now()
      applyState(msg.tug)
    }
  })
  const readState = () => (api.getState ? (api.getState() || {}).tug : null) || null
  applyState(readState())
  stage3d = await buildThree()
  if (!stage3d) {
    ctx2d = build2d()
    if (!ctx2d) { api.toast('拔河舞台初始化失敗'); return }
  }
  applyState(readState())
  if (api.post) {
    api.post('tug/join').then((d) => { if (d && d.state && d.state.tug) applyState(d.state.tug) }).catch(() => {})
  }
  let waited = 0
  const waitMe = setInterval(() => {
    waited += 150
    const m = api.getMe ? api.getMe() : null
    if ((m && m.uid && m.uid !== myUid) || waited >= 4500) {
      clearInterval(waitMe)
      if (m && m.uid) { myUid = m.uid; applyState(readState()) }
    }
  }, 150)
})()
`
