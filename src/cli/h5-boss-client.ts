// Boss 對決（For The King 2~4 人合作卡牌拔河討伐）客戶端
// 特色：
//   1. 廣角偽 3D 桌遊舞台＋6 面 PMREM 柔光棚＋Lissajous 呼吸微擺＋指標視差＋彈簧鏡頭
//   2. 前景真 3D 倒角扇形手牌（Raycaster 懸停抬升、光暈邊框、金屬卡背）
//   3. 左側 2~4 位村民微縮棋子 vs 右側巨型熔岩岩魔（護盾晶盤／狂暴光環／震地衝擊波）
//   4. 頂部明確預告 Boss 本回合意圖（震地／護盾／狂暴／巨力反拉），全隊選卡＋配專注同步開獎
// 伺服器契約見 src/cloud/tugboss.ts；卡牌常量須與 BOSS_CARDS 保持一致

export const BOSS_CLIENT_JS = String.raw`(async () => {
  'use strict'
  const api = window.__ARCADE_BRIDGE__
  if (!api) return
  const $ = (id) => document.getElementById(id)
  const stageEl = $('boss-stage')
  const cv = $('boss-cv')
  if (!stageEl || !cv) return

  // ── 卡牌（與 src/cloud/tugboss.ts 的 BOSS_CARDS 鏡像）──
  const CARDS = [
    { id: 'steady', name: '合力拉繩', emoji: '🪢', slots: 3, accuracy: 0.8, pullPerHit: 0.7, cost: 0, color: '#4fc08d', short: '穩定輸出', desc: '3 格高命中拉繩，穩定傷害' },
    { id: 'power', name: '全力重擊', emoji: '💥', slots: 4, accuracy: 0.65, pullPerHit: 0.95, cost: 0, color: '#ff6b57', short: '高爆輸出', desc: '4 格高爆發輸出，配專注極強' },
    { id: 'smash', name: '破盾重錘', emoji: '🔨', slots: 3, accuracy: 0.75, pullPerHit: 0.75, cost: 0, color: '#ffd166', short: '破盾×1.5', desc: '≥2 中擊碎 Boss 護盾並造成 1.5× 個人輸出' },
    { id: 'guard', name: '守護結界', emoji: '🛡️', slots: 3, accuracy: 0.75, pullPerHit: 0.35, cost: 0, color: '#5aa9e6', short: '抵擋震地', desc: '≥2 中抵擋本回震地擊退與減命中' },
    { id: 'rally', name: '全村鼓舞', emoji: '🔥', slots: 4, accuracy: 0.65, pullPerHit: 0.8, cost: 1, color: '#ff922b', short: '全隊增益', desc: '≥3 中全隊 +1 專注並提升全隊拉力 ×1.35' },
  ]
  const CARD_MAP = {}
  for (const c of CARDS) CARD_MAP[c.id] = c
  const INTENT_META = {
    pull: { text: '🪢 巨力反拉：全力輸出推旗！', cls: 'boss-intent-banner' },
    slam: { text: '⚠️ 震地預告：建議出「守護結界」', cls: 'boss-intent-banner slam' },
    shield: { text: '🛡️ 岩甲護盾：建議出「破盾重錘」', cls: 'boss-intent-banner shield' },
    rage: { text: '🔥 狂暴反拉：全力爆發倒數！', cls: 'boss-intent-banner rage' },
  }
  const WIN_FLAG = -8
  const FLAG_MAX = 10
  const SLAM_PENALTY = 0.2

  // ── 狀態 ──
  let S = null
  let myUid = ''
  let selectedCard = 'steady'
  let focusAlloc = 0
  let lockedLocal = false
  let lastTurnSeen = 0
  let muted = false
  let resolving = false
  let resolveStart = 0
  let resolveRec = null
  let resolveFlipIdx = -1
  let resolveClashed = false
  let displayFlag = 0
  let targetFlag = 0
  let villageLunge = 0
  let bossLunge = 0
  let slamWave = 0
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
    select() { tone(600, 0.06, 0.08, 'triangle', 740) },
    focus(up) { tone(up ? 840 : 520, 0.07, 0.09, 'sine', up ? 1080 : 420) },
    lock() { tone(440, 0.08, 0.12, 'triangle'); tone(660, 0.12, 0.14, 'triangle', 880, 0.05) },
    launch() { tone(280, 0.18, 0.12, 'sawtooth', 720) },
    flipFocus() { tone(1046, 0.14, 0.16, 'sine', 1568); tone(1318, 0.16, 0.09, 'triangle', null, 0.03) },
    flipHit() { tone(784, 0.11, 0.13, 'triangle', 988) },
    flipMiss() { tone(155, 0.15, 0.12, 'sawtooth', 92) },
    slam() { tone(85, 0.45, 0.25, 'sawtooth', 38); tone(58, 0.55, 0.18, 'sine', 30, 0.05) },
    clash() { tone(140, 0.22, 0.18, 'sawtooth', 62); tone(260, 0.16, 0.1, 'triangle', 100, 0.02) },
    win() { [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, 0.22, 0.16, 'triangle', null, i * 0.1)) },
    lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.24, 0.13, 'sine', null, i * 0.12)) },
  }

  // ── 輔助邏輯 ──
  function getMe() { return S && S.players ? S.players[myUid] || null : null }
  function isMyLocked() {
    if (!S || !S.pending || !myUid) return lockedLocal
    return Boolean(S.pending.inputs && S.pending.inputs[myUid]) || lockedLocal
  }
  function maxAllocFor(cardId) {
    const me = getMe()
    const meta = CARD_MAP[cardId] || CARDS[0]
    if (!me) return 0
    return Math.min(Math.max(0, me.focus - meta.cost), meta.slots)
  }
  function effectiveAcc(meta) {
    const me = getMe()
    const pen = me && me.debuffTurns > 0 ? SLAM_PENALTY : 0
    return clamp(meta.accuracy - pen, 0.15, 0.98)
  }
  function clampFocusAlloc() { focusAlloc = clamp(focusAlloc, 0, maxAllocFor(selectedCard)) }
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
    if (!S || S.status !== 'playing' || !getMe() || isMyLocked() || resolving) return
    const meta = CARD_MAP[selectedCard] || CARDS[0]
    const me = getMe()
    if (!me || me.focus < meta.cost) { selectedCard = 'steady'; focusAlloc = 0 }
    clampFocusAlloc()
    lockedLocal = true
    const payload = { card: selectedCard, focus: focusAlloc }
    sfx.lock()
    if (api.haptic) api.haptic(18, 0.3, 0.2)
    setCallout('🔒 已鎖定「' + (CARD_MAP[selectedCard] || CARDS[0]).name + '」' + (focusAlloc > 0 ? '＋' + focusAlloc + ' 專注' : ''), 'gold')
    if (api.sendWs && api.isWsOpen && api.isWsOpen()) {
      api.sendWs('tugboss/beat', payload)
    } else {
      api.post('tugboss/beat', payload).then((d) => {
        if (d && d.serverNow) serverOffsetMs = d.serverNow - Date.now()
        if (d && d.tugBoss) applyState(d.tugBoss)
      }).catch(() => { lockedLocal = false; renderActionBar() })
    }
    renderHud()
    renderActionBar()
  }

  // ── HUD ──
  function setCallout(text, kind) {
    const el = $('boss-callout')
    if (!el) return
    el.textContent = text
    el.className = 'boss-callout show' + (kind === 'dim' ? ' boss-callout-dim' : '')
  }
  function flashQuality(text, cls) {
    const el = $('boss-quality')
    if (!el) return
    el.textContent = text
    el.className = 'boss-quality ' + cls + ' boss-quality-show'
    clearTimeout(flashQuality.t)
    flashQuality.t = setTimeout(() => { el.className = 'boss-quality ' + cls }, 1050)
  }
  function renderHtmlCards() {
    const me = getMe()
    const playing = S && S.status === 'playing' && !!me
    document.querySelectorAll('#boss-cards button[data-card]').forEach((b) => {
      const meta = CARD_MAP[b.dataset.card]
      if (!meta) return
      const ok = !playing || (me && me.focus >= meta.cost && !isMyLocked() && !resolving)
      b.disabled = !ok
      b.style.borderColor = selectedCard === meta.id ? '#ffd166' : ''
      b.style.boxShadow = selectedCard === meta.id ? '0 0 12px rgba(255,209,102,.45)' : ''
    })
  }
  function renderActionBar() {
    const bar = $('boss-action-bar')
    if (!bar) return
    const meta = CARD_MAP[selectedCard] || CARDS[0]
    const me = getMe()
    const playing = !!(S && S.status === 'playing' && me)
    const locked = isMyLocked()
    const accPct = Math.round(effectiveAcc(meta) * 100)
    const nm = $('boss-sel-name')
    if (nm) nm.textContent = meta.emoji + ' ' + meta.name + (meta.cost > 0 ? ' (' + meta.cost + '⚡)' : '')
    const acc = $('boss-sel-acc')
    if (acc) acc.textContent = '命中 ' + accPct + '%'
    const desc = $('boss-sel-desc')
    if (desc) desc.textContent = meta.desc + (me && me.debuffTurns > 0 ? '（震地減命中 -20%）' : '')

    const pv = $('boss-slot-preview')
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
    const fl = $('boss-focus-lbl')
    if (fl) fl.textContent = '⚡ 專注 ' + focusAlloc + '/' + avail
    const fm = $('boss-focus-minus'), fp = $('boss-focus-plus')
    if (fm) fm.disabled = !playing || locked || resolving || focusAlloc <= 0
    if (fp) fp.disabled = !playing || locked || resolving || focusAlloc >= maxAllocFor(selectedCard)
    const lb = $('boss-lock')
    if (lb) {
      if (!playing) { lb.disabled = true; lb.textContent = S && S.status === 'finished' ? '討伐結束' : '等待開戰' }
      else if (resolving) { lb.disabled = true; lb.textContent = '✨ 開獎中…' }
      else if (locked) { lb.disabled = true; lb.textContent = '⏳ 等待隊友鎖定…' }
      else { lb.disabled = false; lb.textContent = '🎲 鎖定出擊！' }
    }
  }
  function renderHud() {
    if (!S) return
    const st = $('boss-st')
    if (st) {
      if (S.status === 'lobby') {
        const n = S.seatOrder.length
        st.textContent = '🐲 Boss 對決（合作討伐）・' + (n < 2 ? '等待隊友入座（需 2~4 人）' : '隊友就緒！按「開始討伐」迎戰岩魔')
      } else if (S.status === 'playing') {
        st.textContent = '⚔️ 看上方 Boss 預告選 3D 卡牌 → 配專注鎖金格 → 同步開獎討伐！'
      } else if (S.winner === 'village') {
        st.textContent = '🏆 討伐成功！岩魔・古拉被全村合力打倒'
      } else {
        st.textContent = '💀 討伐失敗…岩魔把繩拉到了它那邊'
      }
    }
    const rl = $('boss-round-lbl')
    if (rl) {
      rl.textContent = S.status === 'playing'
        ? '第 ' + (S.round.turnIndex + 1) + ' 回合' + (S.boss.shieldTurns > 0 ? '・🛡️ 護盾 ' + S.boss.shieldTurns + ' 回' : '')
        : (S.status === 'finished' ? '共 ' + S.round.turnIndex + ' 回合' : '大廳')
    }
    const fill = $('boss-hp-fill'), txt = $('boss-hp-txt')
    if (fill) fill.style.width = clamp((S.boss.hp / S.boss.maxHp) * 100, 0, 100) + '%'
    if (txt) txt.textContent = Math.ceil(S.boss.hp) + ' / ' + S.boss.maxHp
    const intentEl = $('boss-intent')
    if (intentEl) {
      const im = INTENT_META[S.boss.nextIntent] || INTENT_META.pull
      intentEl.textContent = im.text
      intentEl.className = im.cls
    }
    const ab = $('boss-ability')
    if (ab) {
      if (S.boss.shieldTurns > 0) { ab.textContent = '🛡️ 岩甲護盾中'; ab.className = 'boss-ability show shield' }
      else if (S.boss.raged) { ab.textContent = '🔥 狂暴態'; ab.className = 'boss-ability show rage' }
      else ab.className = 'boss-ability'
    }
    const fv = $('boss-flag')
    if (fv) {
      fv.textContent = (S.round.flag >= 0 ? '+' : '') + S.round.flag.toFixed(1)
      fv.className = 'boss-flag-val ' + (S.round.flag > 0.05 ? 'up' : S.round.flag < -0.05 ? 'down' : '')
    }
    const eMe = $('boss-energy-me')
    if (eMe) {
      const me = getMe()
      const e = me ? me.focus : 0, mx = me ? me.maxFocus : 6
      let html = ''
      for (let i = 0; i < mx; i++) html += '<span class="boss-pip' + (i < e ? ' on' : '') + '"></span>'
      eMe.innerHTML = html
    }
    const sk = $('boss-streak')
    if (sk) {
      const me = getMe()
      sk.textContent = me && me.debuffTurns > 0 ? '😵 震地減命中 -20%' : (me ? '🎯 命中 ' + me.totalHits + '/' + me.totalSlots : '')
    }
    const teamEl = $('boss-team')
    if (teamEl) {
      let html = ''
      for (const uid of S.seatOrder) {
        const p = S.players[uid]
        if (!p) continue
        const isL = S.pending && S.pending.inputs && S.pending.inputs[uid]
        html += '<span class="boss-mate' + (uid === myUid ? ' me' : '') + (p.debuffTurns > 0 ? ' stunned' : '') + '">'
          + esc(p.name) + (uid === myUid ? '（你）' : '')
          + ' <span class="boss-mate-e">⚡' + p.focus + '</span>'
          + (isL ? '<span class="tug-lock-badge">已鎖定</span>' : '')
          + '</span>'
      }
      teamEl.innerHTML = html
    }
    const res = $('boss-result')
    if (res) {
      if (S.status === 'finished') {
        const win = S.winner === 'village'
        let html = '<div class="boss-res-card">'
        html += '<div class="boss-res-title">' + (win ? '🏆 討伐成功！' : '💀 討伐失敗') + '</div>'
        html += '<div class="boss-res-score">共 ' + S.round.turnIndex + ' 回合・Boss 剩餘 HP ' + Math.ceil(S.boss.hp) + '</div>'
        for (const uid of S.seatOrder) {
          const p = S.players[uid]
          if (p) html += '<div class="boss-res-row">' + esc(p.name) + '：命中 ' + p.totalHits + '/' + p.totalSlots + '・全中 ' + p.perfectTurns + ' 次</div>'
        }
        html += '<div class="boss-res-actions"><button class="btn pri sm" id="boss-again">🔁 再戰岩魔</button><button class="btn sm" id="boss-back">🚪 回大廳</button></div></div>'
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
    if (S.status === 'lobby' && !S.players[myUid] && S.seatOrder.length < 4) {
      joinInFlight = true
      api.post('tugboss/join').catch(() => {}).then(() => { joinInFlight = false })
    }
  }

  // ── 狀態應用 ──
  function applyState(s) {
    if (!s) return
    const prevStatus = S ? S.status : null
    S = s
    ensureJoin()
    if (S.status === 'playing') {
      if (prevStatus !== 'playing') {
        lockedLocal = false; resolving = false; resolveRec = null
        targetFlag = S.round.flag; displayFlag = S.round.flag
        selectedCard = 'steady'; focusAlloc = 0
        setCallout('🐲 岩魔・古拉 甦醒了！看上方預告選 3D 卡牌', 'gold')
      } else if (S.round.turnIndex > lastTurnSeen && S.lastRecord) {
        lockedLocal = false; resolving = true; resolveStart = performance.now()
        resolveRec = S.lastRecord; resolveFlipIdx = -1; resolveClashed = false
        targetFlag = S.lastRecord.flagAfter; focusAlloc = 0
        const me = getMe()
        if (me && me.focus < (CARD_MAP[selectedCard] || CARDS[0]).cost) selectedCard = 'steady'
        sfx.launch()
        const tag = resolveRec.shieldBroken ? '🔨 破盾成功！' : (resolveRec.guarded ? '🛡️ 結界擋下震地！' : (resolveRec.slamHit ? '💥 遭到震地重擊！' : '⚔️ 造成 ' + Math.round(resolveRec.damage) + ' 傷害！'))
        setCallout(tag, 'gold')
        if (stage3d) stage3d.onResolve(resolveRec)
      }
      lastTurnSeen = S.round.turnIndex
    } else {
      lockedLocal = false; resolving = false; resolveRec = null; targetFlag = 0
      if (S.status === 'finished' && prevStatus === 'playing') {
        if (S.winner === 'village') sfx.win(); else sfx.lose()
      }
      lastTurnSeen = 0
    }
    clampFocusAlloc()
    renderHud()
    if (stage3d) stage3d.onState(S)
    if (ctx2d) ctx2d.onState(S)
  }

  function updateTimer() {
    const el = $('boss-timer')
    if (!el) return
    if (!S || S.status !== 'playing' || !S.pending) { el.textContent = '--'; return }
    const leftMs = S.round.turnWindowMs - (Date.now() + serverOffsetMs - S.pending.startedAt)
    el.textContent = Math.max(0, Math.ceil(leftMs / 1000)) + 's'
  }

  // ── 高解析 3D 卡牌貼圖 ──
  function drawCardFront(card) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 360
    const g = c.getContext('2d')
    const bg = g.createLinearGradient(0, 0, 256, 360)
    bg.addColorStop(0, '#2a1d38'); bg.addColorStop(0.55, '#171024'); bg.addColorStop(1, '#0d0914')
    g.fillStyle = bg; g.fillRect(0, 0, 256, 360)
    g.strokeStyle = card.color; g.lineWidth = 10; g.strokeRect(10, 10, 236, 340)
    g.strokeStyle = 'rgba(255,255,255,0.28)'; g.lineWidth = 2; g.strokeRect(20, 20, 216, 320)
    g.globalAlpha = 0.35; g.fillStyle = card.color; g.fillRect(21, 21, 214, 52); g.globalAlpha = 1
    if (card.cost > 0) {
      g.fillStyle = '#f59f00'; g.beginPath(); g.arc(210, 48, 22, 0, Math.PI * 2); g.fill()
      g.strokeStyle = '#fff3bf'; g.lineWidth = 3; g.stroke()
      g.fillStyle = '#2b1900'; g.font = 'bold 20px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
      g.fillText(card.cost + '⚡', 210, 49)
    }
    g.fillStyle = '#fff'; g.font = 'bold 27px sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle'
    g.fillText(card.name, 30, 48)
    const rad = g.createRadialGradient(128, 152, 8, 128, 152, 74)
    rad.addColorStop(0, card.color); rad.addColorStop(1, 'rgba(0,0,0,0)')
    g.globalAlpha = 0.42; g.fillStyle = rad; g.beginPath(); g.arc(128, 152, 74, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1
    g.font = '86px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(card.emoji, 128, 156)
    const n = card.slots, sw = 28, gap = 8, totalW = n * sw + (n - 1) * gap, sx = (256 - totalW) * 0.5
    for (let i = 0; i < n; i++) {
      g.fillStyle = 'rgba(255,255,255,0.14)'; g.fillRect(sx + i * (sw + gap), 238, sw, sw)
      g.strokeStyle = card.color; g.lineWidth = 2.5; g.strokeRect(sx + i * (sw + gap), 238, sw, sw)
    }
    g.fillStyle = '#ffd8a8'; g.font = 'bold 22px sans-serif'; g.textAlign = 'center'
    g.fillText(card.slots + '格 · 命中 ' + Math.round(card.accuracy * 100) + '%', 128, 294)
    g.fillStyle = '#f1f5f9'; g.font = 'bold 20px sans-serif'; g.fillText(card.short, 128, 326)
    return c
  }
  function drawCardBack() {
    const c = document.createElement('canvas'); c.width = 256; c.height = 360
    const g = c.getContext('2d')
    g.fillStyle = '#1b1126'; g.fillRect(0, 0, 256, 360)
    g.strokeStyle = '#ff922b'; g.lineWidth = 10; g.strokeRect(10, 10, 236, 340)
    g.fillStyle = '#ff922b'; g.font = '72px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
    g.fillText('🐲', 128, 180)
    return c
  }

  // ── Three.js 偽 3D 桌遊 Boss 舞台＋3D 扇形卡牌 ──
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
    renderer.toneMappingExposure = 1.15
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap

    stageEl.classList.add('boss-3d-on')
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0x1a1124)
    scene.fog = new THREE.Fog(0x1a1124, 26, 66)

    if (THREE.PMREMGenerator) {
      try {
        const pmrem = new THREE.PMREMGenerator(renderer)
        const envScene = new THREE.Scene()
        envScene.background = new THREE.Color(0x4a3560)
        const pGeo = new THREE.PlaneGeometry(14, 14)
        const panels = [
          { pos: [0, 8, 0], rot: [Math.PI / 2, 0, 0], col: 0xffeedd },
          { pos: [0, -8, 0], rot: [-Math.PI / 2, 0, 0], col: 0x3b2c4c },
          { pos: [-9, 1, 0], rot: [0, Math.PI / 2, 0], col: 0xaad8ff },
          { pos: [9, 1, 0], rot: [0, -Math.PI / 2, 0], col: 0xffb38a },
          { pos: [0, 2, 9], rot: [0, Math.PI, 0], col: 0xeadcff },
          { pos: [0, 2, -9], rot: [0, 0, 0], col: 0x73528c },
        ]
        for (const p of panels) {
          const m = new THREE.Mesh(pGeo, new THREE.MeshBasicMaterial({ color: p.col, side: THREE.DoubleSide }))
          m.position.set(p.pos[0], p.pos[1], p.pos[2]); m.rotation.set(p.rot[0], p.rot[1], p.rot[2])
          envScene.add(m)
        }
        scene.environment = pmrem.fromScene(envScene).texture
        pmrem.dispose()
      } catch {}
    }

    const CAM_FOV = 60
    const camera = new THREE.PerspectiveCamera(CAM_FOV, 16 / 9, 0.1, 120)
    camera.position.set(0, 4.9, 12.6)
    camera.lookAt(0, 0.9, 0)
    scene.add(camera)

    scene.add(new THREE.HemisphereLight(0xd8c8ff, 0x3a263e, 0.92))
    const keyLight = new THREE.DirectionalLight(0xffdfba, 1.85)
    keyLight.position.set(-10, 14, 9); keyLight.castShadow = true
    keyLight.shadow.mapSize.set(1024, 1024)
    keyLight.shadow.camera.left = -16; keyLight.shadow.camera.right = 16
    keyLight.shadow.camera.top = 12; keyLight.shadow.camera.bottom = -12
    scene.add(keyLight)
    const rimLight = new THREE.DirectionalLight(0xff7b4d, 1.35)
    rimLight.position.set(11, 6, -7)
    scene.add(rimLight)

    const envGroup = new THREE.Group()
    scene.add(envGroup)
    for (let i = 0; i < 6; i++) {
      const rock = new THREE.Mesh(
        new THREE.ConeGeometry(1.1 + (i % 2) * 0.4, 5.5 + (i % 3) * 1.6, 5),
        new THREE.MeshStandardMaterial({ color: 0x312140, flatShading: true, roughness: 0.78 }),
      )
      const angle = (i / 6) * Math.PI * 1.15 - Math.PI * 0.58
      rock.position.set(Math.sin(angle) * 16, 1.8, -10 - Math.cos(angle) * 5)
      envGroup.add(rock)
    }

    const stageRig = new THREE.Group()
    stageRig.position.y = 0.85
    scene.add(stageRig)

    // 桌遊底座
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(22.0, 1.1, 7.8),
      new THREE.MeshStandardMaterial({ color: 0x3a2d45, flatShading: true, roughness: 0.55, metalness: 0.22 }),
    )
    plinth.position.y = -0.68; plinth.receiveShadow = true; stageRig.add(plinth)
    const rim = new THREE.Mesh(
      new THREE.BoxGeometry(21.0, 0.34, 6.8),
      new THREE.MeshStandardMaterial({ color: 0xb8764f, flatShading: true, roughness: 0.48, metalness: 0.28 }),
    )
    rim.position.y = -0.14; rim.receiveShadow = true; stageRig.add(rim)
    const meadow = new THREE.Mesh(
      new THREE.BoxGeometry(10.0, 0.18, 5.8),
      new THREE.MeshStandardMaterial({ color: 0x2d6046, flatShading: true, roughness: 0.85 }),
    )
    meadow.position.set(-4.9, 0.02, 0); meadow.receiveShadow = true; stageRig.add(meadow)
    const magmaGround = new THREE.Mesh(
      new THREE.BoxGeometry(10.0, 0.18, 5.8),
      new THREE.MeshStandardMaterial({ color: 0x3d2332, flatShading: true, roughness: 0.82 }),
    )
    magmaGround.position.set(4.9, 0.02, 0); magmaGround.receiveShadow = true; stageRig.add(magmaGround)

    const mkLine = (x, color, w) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w || 0.16, 0.06, 2.5), new THREE.MeshBasicMaterial({ color }))
      m.position.set(x, 0.14, 0); stageRig.add(m)
    }
    mkLine(0, 0xf1f5f9, 0.14)
    mkLine(-6.2, 0xff6b5d, 0.24)

    // 旗幟
    const flagGroup = new THREE.Group()
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 2.9, 8), new THREE.MeshStandardMaterial({ color: 0xe6edf5, roughness: 0.35, metalness: 0.35 }))
    pole.position.y = 1.55; pole.castShadow = true; flagGroup.add(pole)
    const clothGeo = new THREE.PlaneGeometry(1.35, 0.85, 8, 3)
    const clothBase = clothGeo.attributes.position.array.slice()
    const cloth = new THREE.Mesh(clothGeo, new THREE.MeshStandardMaterial({ color: 0x59c26f, roughness: 0.65, side: THREE.DoubleSide }))
    cloth.position.set(0.68, 2.55, 0); cloth.castShadow = true; flagGroup.add(cloth)
    stageRig.add(flagGroup)

    // 村民棋子（最多 4 人）
    const V_COLORS = [0x4fc08d, 0x5aa9e6, 0xe6a13f, 0xc06fd4]
    const V_SPOTS = [{ x: -4.8, z: 0 }, { x: -6.0, z: -0.95 }, { x: -6.0, z: 0.95 }, { x: -7.1, z: 0 }]
    const villagers = []
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group()
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, 0.16, 10), new THREE.MeshStandardMaterial({ color: 0x2b3648, flatShading: true, roughness: 0.45, metalness: 0.3 }))
      base.position.y = 0.2; g.add(base)
      const mat = new THREE.MeshStandardMaterial({ color: V_COLORS[i], flatShading: true, roughness: 0.5, metalness: 0.15 })
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.33, 0.82, 7), mat)
      body.position.y = 0.68; body.castShadow = true; g.add(body)
      const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.25, 0), new THREE.MeshStandardMaterial({ color: 0xf4cfb0, flatShading: true, roughness: 0.55 }))
      head.position.y = 1.32; head.castShadow = true; g.add(head)
      const helm = new THREE.Mesh(new THREE.ConeGeometry(0.29, 0.26, 6), mat)
      helm.position.y = 1.56; g.add(helm)
      g.userData.home = V_SPOTS[i]
      g.position.set(V_SPOTS[i].x, 0, V_SPOTS[i].z)
      stageRig.add(g)
      villagers.push({ group: g, phase: i * 1.1 })
    }

    // 巨型熔岩岩魔（Boss）
    const bossGroup = new THREE.Group()
    bossGroup.position.set(6.0, 0, 0)
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x3b3545, flatShading: true, roughness: 0.68, metalness: 0.2 })
    const lavaMat = new THREE.MeshStandardMaterial({ color: 0xff6b2b, emissive: 0xff4500, emissiveIntensity: 1.05, flatShading: true, roughness: 0.28 })
    const bTorso = new THREE.Mesh(new THREE.DodecahedronGeometry(1.55, 0), rockMat)
    bTorso.position.y = 1.95; bTorso.scale.set(1.15, 1.2, 0.95); bTorso.castShadow = true; bossGroup.add(bTorso)
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.68, 0), lavaMat)
    core.position.set(-0.7, 2.0, 0.55); bossGroup.add(core)
    const bHead = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.95, 1.05), rockMat)
    bHead.position.set(-0.35, 3.65, 0); bHead.castShadow = true; bossGroup.add(bHead)
    for (const ez of [-0.28, 0.28]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.16, 0.2), new THREE.MeshBasicMaterial({ color: 0xffe066 }))
      eye.position.set(-0.96, 3.72, ez); bossGroup.add(eye)
    }
    const shieldRing = new THREE.Group()
    shieldRing.position.y = 2.0
    for (let i = 0; i < 6; i++) {
      const plate = new THREE.Mesh(
        new THREE.OctahedronGeometry(0.42, 0),
        new THREE.MeshBasicMaterial({ color: 0x7fd4ff, transparent: true, opacity: 0.58 }),
      )
      const a = (i / 6) * Math.PI * 2
      plate.position.set(Math.cos(a) * 2.2, Math.sin(a) * 0.35, Math.sin(a) * 2.2)
      shieldRing.add(plate)
    }
    shieldRing.visible = false
    bossGroup.add(shieldRing)
    stageRig.add(bossGroup)

    // 震地衝擊環
    const shockRing = new THREE.Mesh(
      new THREE.RingGeometry(0.7, 1.15, 28),
      new THREE.MeshBasicMaterial({ color: 0xff6b57, transparent: true, opacity: 0, side: THREE.DoubleSide }),
    )
    shockRing.rotation.x = -Math.PI / 2; shockRing.position.set(4.5, 0.18, 0)
    stageRig.add(shockRing)

    // 編織繩索
    const ROPE_N = 28
    const rope = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.065, 0.065, 1, 8),
      new THREE.MeshStandardMaterial({ color: 0xd4aa70, roughness: 0.72, metalness: 0.12 }),
      ROPE_N,
    )
    rope.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    stageRig.add(rope)
    const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _d = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3()
    const UP = new THREE.Vector3(0, 1, 0)
    const ropeP0 = new THREE.Vector3(), ropeP1 = new THREE.Vector3(), ropeP2 = new THREE.Vector3()
    function layoutRope() {
      for (let i = 0; i < ROPE_N; i++) {
        const t0 = i / ROPE_N, t1 = (i + 1) / ROPE_N, u0 = 1 - t0, u1 = 1 - t1
        _a.set(u0 * u0 * ropeP0.x + 2 * u0 * t0 * ropeP1.x + t0 * t0 * ropeP2.x, u0 * u0 * ropeP0.y + 2 * u0 * t0 * ropeP1.y + t0 * t0 * ropeP2.y, 0)
        _b.set(u1 * u1 * ropeP0.x + 2 * u1 * t1 * ropeP1.x + t1 * t1 * ropeP2.x, u1 * u1 * ropeP0.y + 2 * u1 * t1 * ropeP1.y + t1 * t1 * ropeP2.y, 0)
        _p.copy(_a).add(_b).multiplyScalar(0.5); _d.copy(_b).sub(_a)
        _q.setFromUnitVectors(UP, _d.normalize()); _s.set(1, Math.max(0.001, _d.length()) * 1.08, 1)
        _m.compose(_p, _q, _s); rope.setMatrixAt(i, _m)
      }
      rope.instanceMatrix.needsUpdate = true
    }

    // 3D 水晶擲骰槽（顯示「我」的開獎結果）
    const MAX_SLOTS = 4
    const tokens = []
    const tkGeo = new THREE.OctahedronGeometry(0.34, 0)
    for (let i = 0; i < MAX_SLOTS; i++) {
      const mat = new THREE.MeshStandardMaterial({ color: 0x6c7f99, flatShading: true, roughness: 0.25, metalness: 0.3 })
      const mesh = new THREE.Mesh(tkGeo, mat)
      mesh.visible = false; mesh.position.set(-2.5, 3.2, 0.45)
      stageRig.add(mesh); tokens.push({ mesh, mat })
    }

    // 粒子
    const P_N = 96
    const pGeo = new THREE.BufferGeometry()
    const pPos = new Float32Array(P_N * 3), pVel = new Float32Array(P_N * 3), pLife = new Float32Array(P_N)
    for (let i = 0; i < P_N; i++) pPos[i * 3 + 1] = -50
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3))
    const pMat = new THREE.PointsMaterial({ color: 0xffd166, size: 0.2, transparent: true, opacity: 0.9 })
    stageRig.add(new THREE.Points(pGeo, pMat))
    function burst(x, y, z, color, count) {
      let n = 0
      for (let i = 0; i < P_N && n < (count || 24); i++) {
        if (pLife[i] > 0) continue
        pLife[i] = 0.55 + Math.random() * 0.45
        pPos[i * 3] = x + (Math.random() - 0.5) * 1.6
        pPos[i * 3 + 1] = y + (Math.random() - 0.5) * 0.6
        pPos[i * 3 + 2] = z + (Math.random() - 0.5) * 1.4
        pVel[i * 3] = (Math.random() - 0.5) * 3.8
        pVel[i * 3 + 1] = 1.8 + Math.random() * 2.6
        pVel[i * 3 + 2] = (Math.random() - 0.5) * 2.4
        n++
      }
      if (color) pMat.color.set(color)
      pGeo.attributes.position.needsUpdate = true
    }

    // ── 前景真 3D 倒角扇形手牌 ──
    const cardHand = new THREE.Group()
    camera.add(cardHand)
    const backTex = new THREE.CanvasTexture(drawCardBack()); backTex.colorSpace = THREE.SRGBColorSpace
    const cardGeo = new THREE.BoxGeometry(1.16, 1.6, 0.075)
    const cardSideMat = new THREE.MeshStandardMaterial({ color: 0xe6a15c, roughness: 0.35, metalness: 0.36 })
    const cardBackMat = new THREE.MeshStandardMaterial({ map: backTex, roughness: 0.45, metalness: 0.25 })
    const cardMeshes = []
    for (let i = 0; i < CARDS.length; i++) {
      const card = CARDS[i]
      const fTex = new THREE.CanvasTexture(drawCardFront(card)); fTex.colorSpace = THREE.SRGBColorSpace
      const frontMat = new THREE.MeshStandardMaterial({ map: fTex, roughness: 0.32, metalness: 0.14 })
      const mesh = new THREE.Mesh(cardGeo, [cardSideMat, cardSideMat, cardSideMat, cardSideMat, frontMat, cardBackMat])
      mesh.userData.cardId = card.id; mesh.userData.idx = i
      const rimMesh = new THREE.Mesh(new THREE.BoxGeometry(1.23, 1.67, 0.045), new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0 }))
      rimMesh.position.z = -0.02; mesh.add(rimMesh)
      cardHand.add(mesh)
      cardMeshes.push({ mesh, rim: rimMesh, frontMat, card, idx: i })
    }
    let hoveredCardId = null
    let handScale = 1
    function layoutHandTargets() {
      const aspect = camera.aspect || 1.6, z = -5.6
      const visH = 2 * Math.abs(z) * Math.tan((CAM_FOV * Math.PI / 180) * 0.5)
      const visW = visH * aspect
      const maxSpan = Math.min(visW * 0.82, 6.4)
      handScale = clamp(visW / 12.0, 0.5, 0.8)
      cardHand.position.set(0, -visH * 0.145, z)
      cardHand.scale.setScalar(handScale)
      return { spread: maxSpan / Math.max(1, cardMeshes.length - 1) / handScale }
    }
    let handLayout = layoutHandTargets()

    const flyingCard = new THREE.Mesh(cardGeo, [cardSideMat, cardSideMat, cardSideMat, cardSideMat, cardBackMat, cardBackMat])
    flyingCard.visible = false; stageRig.add(flyingCard)

    const raycaster = new THREE.Raycaster()
    const ndc = new THREE.Vector2(99, 99)
    let ptrX = 0, ptrY = 0
    function updatePointer(e) {
      const rect = stageEl.getBoundingClientRect()
      if (rect.width < 10 || rect.height < 10) return
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
      ptrX = ndc.x; ptrY = ndc.y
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
      if (hoveredCardId) { selectCard(hoveredCardId); spDolly.vel += 0.8 }
    })

    const spYaw = { pos: 0, vel: 0 }, spPitch = { pos: 0, vel: 0 }, spRoll = { pos: 0, vel: 0 }, spDolly = { pos: 0, vel: 0 }
    function stepSpring(sp, dt) { sp.vel += (-68 * sp.pos - 10.5 * sp.vel) * dt; sp.pos += sp.vel * dt }

    function resize() {
      const w = stageEl.clientWidth || 640, h = stageEl.clientHeight || 440
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix()
      handLayout = layoutHandTargets()
    }
    resize()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null
    if (ro) ro.observe(stageEl)
    else window.addEventListener('resize', resize)

    let rafId = 0, lastT = performance.now()
    function frame() {
      rafId = requestAnimationFrame(frame)
      const now = performance.now(), dt = Math.min(0.05, (now - lastT) / 1000); lastT = now
      const t = now / 1000, reduced = prefersReducedMotion()

      if (resolving && resolveRec) {
        const el = (now - resolveStart) / 1000
        if (el < 0.45) {
          flyingCard.visible = true
          const p = el / 0.45
          flyingCard.position.set(-1 + p * 2.5, Math.sin(p * Math.PI) * 2.5 + 1.0, 3.6 * (1 - p))
          flyingCard.rotation.set(p * Math.PI * 2, p * Math.PI * 1.4, 0)
        } else { flyingCard.visible = false }
        const myRoll = (resolveRec.rolls && resolveRec.rolls[myUid]) || null
        if (myRoll && myRoll.slots) {
          const n = myRoll.slots.length
          const flipIdx = Math.floor((el - 0.42) / 0.17)
          if (flipIdx >= 0 && flipIdx < n && flipIdx > resolveFlipIdx) {
            resolveFlipIdx = flipIdx
            const out = myRoll.slots[flipIdx]
            if (out === 'focus') { sfx.flipFocus(); spDolly.vel += 1.4; burst(-2.2, 3.2, 0.4, 0xffe066, 14) }
            else if (out === 'hit') { sfx.flipHit(); spDolly.vel += 0.85 }
            else { sfx.flipMiss() }
          }
          for (let i = 0; i < MAX_SLOTS; i++) {
            const tk = tokens[i]
            if (i >= n) { tk.mesh.visible = false; continue }
            tk.mesh.visible = true
            tk.mesh.position.set(-2.2 + (i - (n - 1) * 0.5) * 0.9, 3.2 + Math.sin(el * 5 + i) * 0.08, 0.45)
            const flipAt = 0.42 + i * 0.17
            if (el < flipAt) {
              tk.mat.color.setHex(0x6c7f99); tk.mat.emissive.setHex(0x162235); tk.mat.emissiveIntensity = 0.35
              tk.mesh.rotation.y = el * 10 + i; tk.mesh.scale.setScalar(0.85)
            } else {
              const out = myRoll.slots[i]
              if (out === 'focus') { tk.mat.color.setHex(0xffe066); tk.mat.emissive.setHex(0xf59f00); tk.mat.emissiveIntensity = 1.15 }
              else if (out === 'hit') { tk.mat.color.setHex(0x59d999); tk.mat.emissive.setHex(0x2b8a3e); tk.mat.emissiveIntensity = 0.85 }
              else { tk.mat.color.setHex(0x3b4252); tk.mat.emissive.setHex(0x11151d); tk.mat.emissiveIntensity = 0.1 }
              tk.mesh.scale.setScalar(1.0 + Math.max(0, 1 - (el - flipAt) * 4.5) * 0.55)
              tk.mesh.rotation.y = (el - flipAt) * 2.2
            }
          }
        }
        if (el >= 1.38 && !resolveClashed) {
          resolveClashed = true
          if (resolveRec.slamHit) {
            sfx.slam(); slamWave = 1.0; bossLunge = 1.1; spPitch.vel += 0.42; spDolly.vel -= 3.0
            burst(3.5, 0.6, 0, 0xff6b57, 36)
            flashQuality('震地重擊！', 'boss-q-miss')
          } else {
            sfx.clash(); villageLunge = 1.0; spDolly.vel += 1.9
            burst(5.2, 2.2, 0, resolveRec.shieldBroken ? 0x7fd4ff : 0xffd166, 30)
            flashQuality(resolveRec.shieldBroken ? '破盾 -' + Math.round(resolveRec.damage) : '-' + Math.round(resolveRec.damage) + ' 傷害', 'boss-q-perfect')
          }
        }
        if (el >= 2.35) { resolving = false; resolveRec = null; for (const tk of tokens) tk.mesh.visible = false; renderActionBar() }
      } else {
        flyingCard.visible = false; for (const tk of tokens) tk.mesh.visible = false
      }

      displayFlag += (targetFlag - displayFlag) * Math.min(1, dt * 6.5)
      villageLunge *= Math.exp(-dt * 4.5); bossLunge *= Math.exp(-dt * 4.5); slamWave *= Math.exp(-dt * 2.4)
      const fx = clamp((displayFlag / Math.abs(WIN_FLAG)) * 4.8, -5.2, 4.8)
      flagGroup.position.x = -fx * 0.65
      const posAttr = clothGeo.attributes.position
      for (let i = 0; i < posAttr.count; i++) posAttr.setZ(i, Math.sin(clothBase[i * 3] * 3.2 + t * 6.5) * 0.08 * (1 + clothBase[i * 3 + 1]))
      posAttr.needsUpdate = true

      const seatCount = S ? Math.max(1, S.seatOrder.length) : 2
      for (let i = 0; i < villagers.length; i++) {
        const v = villagers[i]
        v.group.visible = i < seatCount
        const h = v.group.userData.home
        v.group.position.set(h.x - villageLunge * 0.45, Math.sin(t * 2.8 + v.phase) * 0.04, h.z)
        v.group.rotation.z = 0.14 + villageLunge * 0.24
      }
      bossGroup.position.x = 6.0 - bossLunge * 0.75
      bossGroup.position.y = Math.sin(t * 2.1) * 0.12
      core.rotation.y = t * 1.4
      lavaMat.emissiveIntensity = S && S.boss.raged ? 1.6 + Math.sin(t * 8) * 0.5 : 0.95 + Math.sin(t * 3) * 0.2
      shieldRing.visible = !!(S && (S.boss.shieldTurns > 0 || S.boss.nextIntent === 'shield'))
      shieldRing.rotation.y = t * 0.9
      shockRing.scale.setScalar(1 + (1 - slamWave) * 5.2)
      shockRing.material.opacity = slamWave * 0.75

      ropeP0.set(villagers[0].group.position.x + 0.45, 0.92, 0)
      ropeP2.set(bossGroup.position.x - 1.5, 1.35, 0)
      ropeP1.set(flagGroup.position.x, 0.75 + villageLunge * 0.16, 0)
      layoutRope()

      for (let i = 0; i < P_N; i++) {
        if (pLife[i] <= 0) continue
        pLife[i] -= dt
        pPos[i * 3] += pVel[i * 3] * dt; pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt; pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt
        pVel[i * 3 + 1] -= 4.2 * dt
        if (pLife[i] <= 0 || pPos[i * 3 + 1] < 0.05) { pLife[i] = 0; pPos[i * 3 + 1] = -50 }
      }
      pGeo.attributes.position.needsUpdate = true

      stepSpring(spYaw, dt); stepSpring(spPitch, dt); stepSpring(spRoll, dt); stepSpring(spDolly, dt)
      const oYaw = reduced ? 0 : Math.sin(t * 0.82) * 0.055 + Math.sin(t * 0.35) * 0.025 + ptrX * 0.055 + spYaw.pos
      const oPitch = reduced ? 0 : 0.025 + Math.cos(t * 0.66) * 0.025 - ptrY * 0.032 + spPitch.pos
      const oRoll = reduced ? 0 : Math.sin(t * 0.51 + 0.7) * 0.011 + spRoll.pos
      stageRig.rotation.set(oPitch, oYaw, oRoll)
      envGroup.position.set(-oYaw * 3.0, oPitch * 1.6, 0)
      camera.position.z += ((13.4 - spDolly.pos * 0.45) - camera.position.z) * Math.min(1, dt * 7)
      camera.lookAt(0, 0.65, 0)

      const mid = (cardMeshes.length - 1) * 0.5, me = getMe(), locked = isMyLocked()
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
      onResolve() { spDolly.vel += 1.6 },
      resize,
      dispose() { cancelAnimationFrame(rafId); if (ro) ro.disconnect(); stageEl.classList.remove('boss-3d-on'); renderer.dispose() },
    }
  }

  function build2d() {
    const ctx = cv.getContext('2d'); if (!ctx) return null
    function resize() {
      const w = stageEl.clientWidth || 640, h = stageEl.clientHeight || 440
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      cv.width = w * dpr; cv.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    let rafId = 0
    function frame() {
      rafId = requestAnimationFrame(frame)
      const w = stageEl.clientWidth || 640, h = stageEl.clientHeight || 440
      ctx.fillStyle = '#1a1124'; ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = '#2d6046'; ctx.fillRect(0, h * 0.5, w * 0.5, h * 0.5)
      ctx.fillStyle = '#3d2332'; ctx.fillRect(w * 0.5, h * 0.5, w * 0.5, h * 0.5)
      updateTimer()
    }
    rafId = requestAnimationFrame(frame)
    return { onState() {}, resize, dispose() { cancelAnimationFrame(rafId) } }
  }

  // ── 事件綁定 ──
  document.querySelectorAll('#boss-cards button[data-card]').forEach((b) => {
    b.addEventListener('click', (e) => { e.currentTarget.blur(); selectCard(b.dataset.card) })
  })
  const btnFm = $('boss-focus-minus'), btnFp = $('boss-focus-plus'), btnLock = $('boss-lock')
  if (btnFm) btnFm.addEventListener('click', () => { btnFm.blur(); changeFocus(-1) })
  if (btnFp) btnFp.addEventListener('click', () => { btnFp.blur(); changeFocus(1) })
  if (btnLock) btnLock.addEventListener('click', () => { btnLock.blur(); lockTurn() })

  document.addEventListener('keydown', (e) => {
    if (api.getCurrentTab && api.getCurrentTab() !== 'boss') return
    if (e.repeat) return
    if (/^Digit[1-5]$/.test(e.code)) {
      const idx = Number(e.code.slice(5)) - 1
      if (CARDS[idx]) selectCard(CARDS[idx].id)
    } else if (e.code === 'ArrowUp' || e.code === 'ArrowRight' || e.key === '+' || e.key === '=') {
      changeFocus(1)
    } else if (e.code === 'ArrowDown' || e.code === 'ArrowLeft' || e.key === '-') {
      changeFocus(-1)
    } else if (e.code === 'Space' || e.code === 'Enter') {
      if (S && S.status === 'playing' && !isMyLocked() && !resolving) { e.preventDefault(); lockTurn() }
    }
  })

  const btnStart = $('boss-start')
  if (btnStart) btnStart.addEventListener('click', () => {
    btnStart.blur()
    api.post('tugboss/start').then((d) => {
      if (!d.ok) api.toast(d.error || '開始失敗')
      else api.toast('⚔️ 討伐開始！看 Boss 預告選 3D 卡牌')
    }).catch(() => api.toast('開始失敗'))
  })
  const btnLeave = $('boss-leave')
  if (btnLeave) btnLeave.addEventListener('click', () => {
    btnLeave.blur()
    if (S && S.status === 'playing' && !confirm('現在離場將導致討伐失敗，確定離開？')) return
    api.post('tugboss/leave').catch(() => {})
  })
  const btnReset = $('boss-reset')
  if (btnReset) btnReset.addEventListener('click', () => {
    btnReset.blur()
    if (S && S.status === 'playing' && !confirm('討伐進行中，重置將回大廳！確定？')) return
    api.post('tugboss/reset').catch(() => {})
  })
  const btnShare = $('boss-share')
  if (btnShare) btnShare.addEventListener('click', () => {
    btnShare.blur()
    api.post('tugboss/share').then((d) => api.toast(d && d.ok ? '📣 戰報已公佈！' : (d && d.error) || '公佈失敗')).catch(() => {})
  })
  const btnMute = $('boss-mute')
  if (btnMute) btnMute.addEventListener('click', (e) => {
    e.currentTarget.blur(); muted = !muted
    btnMute.textContent = muted ? '🔇 音效：關' : '🔊 音效：開'
  })
  document.addEventListener('click', (e) => {
    if (e.target.closest && e.target.closest('#boss-again')) api.post('tugboss/start').catch(() => {})
    if (e.target.closest && e.target.closest('#boss-back')) api.post('tugboss/reset').catch(() => {})
  })
  if (api.onSfxChange) api.onSfxChange((on) => { if (!on) muted = true })

  // ── 除錯鉤子與啟動 ──
  window.__BOSS_ON_STATE__ = (s) => applyState(s)
  window.__BOSS_DEBUG__ = () => ({ S, myUid, selectedCard, focusAlloc, locked: isMyLocked(), resolving, cardCount: CARDS.length })
  if (api.onWsMessage) api.onWsMessage((msg) => {
    if (msg && msg.type === 'tugboss' && msg.tugBoss) {
      if (msg.serverNow) serverOffsetMs = msg.serverNow - Date.now()
      applyState(msg.tugBoss)
    }
  })
  const readState = () => (api.getState ? (api.getState() || {}).tugBoss : null) || null
  applyState(readState())
  stage3d = await buildThree()
  if (!stage3d) {
    ctx2d = build2d()
    if (!ctx2d) { api.toast('Boss 舞台初始化失敗'); return }
  }
  applyState(readState())
  if (api.post) {
    api.post('tugboss/join').then((d) => { if (d && d.state && d.state.tugBoss) applyState(d.state.tugBoss) }).catch(() => {})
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
