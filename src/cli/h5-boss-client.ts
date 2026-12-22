// Boss 對決（For The King 2~4 人合作卡牌拔河討伐）客戶端
// 美術升級：
//   1. 火山暮色天空球＋冷月光暈＋飄升餘燼＋村落松樹/旗幟 vs 黑曜石尖峰
//   2. 分區程序化桌面貼圖：左側草地土徑／右側龜裂黑曜石＋脈動熔岩裂縫（emissiveMap）
//   3. 4 種職業微縮英雄棋子（騎士羽盔、法師尖帽、遊俠兜帽、聖騎角冠）＋披風與接觸陰影
//   4. 多關節巨型熔岩岩魔：熔岩肋裂、脈動核心、重甲肩岩、抓繩臂＋砸地巨拳、角冠與發光裂顎
//   5. 512×720 典藏閃卡質感 3D 手牌（MeshPhysicalMaterial clearcoat）＋赤道光環水晶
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
  const SLAM_PENALTY = 0.2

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

  let audioCtx = null, masterGain = null
  function ensureAudio() {
    if (audioCtx) { if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {}); return audioCtx }
    let ctx = null
    if (api.getAudioCtx) { try { ctx = api.getAudioCtx() } catch { ctx = null } }
    if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; ctx = new AC() }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
    audioCtx = ctx; masterGain = audioCtx.createGain(); masterGain.gain.value = 0.85; masterGain.connect(audioCtx.destination)
    return audioCtx
  }
  function tone(freq, dur, gain, type, slideTo, when) {
    if (!sfxOk()) return
    const ctx = ensureAudio(); if (!ctx || !masterGain) return
    const t0 = ctx.currentTime + (when || 0)
    const osc = ctx.createOscillator(), g = ctx.createGain()
    osc.type = type || 'sine'; osc.frequency.setValueAtTime(freq, t0)
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur)
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(gain || 0.12, t0 + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
    osc.connect(g); g.connect(masterGain); osc.start(t0); osc.stop(t0 + dur + 0.05)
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

  function getMe() { return S && S.players ? S.players[myUid] || null : null }
  function isMyLocked() {
    if (!S || !S.pending || !myUid) return lockedLocal
    return Boolean(S.pending.inputs && S.pending.inputs[myUid]) || lockedLocal
  }
  function maxAllocFor(cardId) {
    const me = getMe(), meta = CARD_MAP[cardId] || CARDS[0]
    if (!me) return 0
    return Math.min(Math.max(0, me.focus - meta.cost), meta.slots)
  }
  function effectiveAcc(meta) {
    const me = getMe()
    return clamp(meta.accuracy - (me && me.debuffTurns > 0 ? SLAM_PENALTY : 0), 0.15, 0.98)
  }
  function clampFocusAlloc() { focusAlloc = clamp(focusAlloc, 0, maxAllocFor(selectedCard)) }
  function selectCard(cardId) {
    if (!CARD_MAP[cardId] || isMyLocked() || resolving) return
    const me = getMe(), meta = CARD_MAP[cardId]
    if (S && S.status === 'playing' && me && me.focus < meta.cost) {
      setCallout('⚡ 專注不足，需要 ' + meta.cost + ' 點才能使用「' + meta.name + '」', 'dim')
      return
    }
    selectedCard = cardId; clampFocusAlloc(); sfx.select(); renderActionBar(); renderHtmlCards()
  }
  function changeFocus(delta) {
    if (isMyLocked() || resolving) return
    const next = clamp(focusAlloc + delta, 0, maxAllocFor(selectedCard))
    if (next !== focusAlloc) { focusAlloc = next; sfx.focus(delta > 0); renderActionBar() }
  }
  function lockTurn() {
    if (!S || S.status !== 'playing' || !getMe() || isMyLocked() || resolving) return
    const meta = CARD_MAP[selectedCard] || CARDS[0], me = getMe()
    if (!me || me.focus < meta.cost) { selectedCard = 'steady'; focusAlloc = 0 }
    clampFocusAlloc(); lockedLocal = true
    const payload = { card: selectedCard, focus: focusAlloc }
    sfx.lock(); if (api.haptic) api.haptic(18, 0.3, 0.2)
    setCallout('🔒 已鎖定「' + (CARD_MAP[selectedCard] || CARDS[0]).name + '」' + (focusAlloc > 0 ? '＋' + focusAlloc + ' 專注' : ''), 'gold')
    if (api.sendWs && api.isWsOpen && api.isWsOpen()) { api.sendWs('tugboss/beat', payload) }
    else {
      api.post('tugboss/beat', payload).then((d) => {
        if (d && d.serverNow) serverOffsetMs = d.serverNow - Date.now()
        if (d && d.tugBoss) applyState(d.tugBoss)
      }).catch(() => { lockedLocal = false; renderActionBar() })
    }
    renderHud(); renderActionBar()
  }

  function setCallout(text, kind) {
    const el = $('boss-callout'); if (!el) return
    el.textContent = text; el.className = 'boss-callout show' + (kind === 'dim' ? ' boss-callout-dim' : '')
  }
  function flashQuality(text, cls) {
    const el = $('boss-quality'); if (!el) return
    el.textContent = text; el.className = 'boss-quality ' + cls + ' boss-quality-show'
    clearTimeout(flashQuality.t); flashQuality.t = setTimeout(() => { el.className = 'boss-quality ' + cls }, 1050)
  }
  function renderHtmlCards() {
    const me = getMe(), playing = S && S.status === 'playing' && !!me
    document.querySelectorAll('#boss-cards button[data-card]').forEach((b) => {
      const meta = CARD_MAP[b.dataset.card]; if (!meta) return
      b.disabled = playing && !(me && me.focus >= meta.cost && !isMyLocked() && !resolving)
      b.style.borderColor = selectedCard === meta.id ? '#ffd166' : ''
      b.style.boxShadow = selectedCard === meta.id ? '0 0 12px rgba(255,209,102,.45)' : ''
    })
  }
  function renderActionBar() {
    const bar = $('boss-action-bar'); if (!bar) return
    const meta = CARD_MAP[selectedCard] || CARDS[0], me = getMe()
    const playing = !!(S && S.status === 'playing' && me), locked = isMyLocked()
    const nm = $('boss-sel-name'), acc = $('boss-sel-acc'), desc = $('boss-sel-desc')
    if (nm) nm.textContent = meta.emoji + ' ' + meta.name + (meta.cost > 0 ? ' (' + meta.cost + '⚡)' : '')
    if (acc) acc.textContent = '命中 ' + Math.round(effectiveAcc(meta) * 100) + '%'
    if (desc) desc.textContent = meta.desc + (me && me.debuffTurns > 0 ? '（震地減命中 -20%）' : '')
    const pv = $('boss-slot-preview')
    if (pv) {
      let html = ''; const rndCnt = meta.slots - focusAlloc
      for (let i = 0; i < meta.slots; i++) {
        const isF = i >= rndCnt
        html += '<span class="ftk-slot' + (isF ? ' focus' : '') + '">' + (isF ? '★' : '?') + '</span>'
      }
      pv.innerHTML = html
    }
    const avail = me ? Math.max(0, me.focus - meta.cost) : 0
    const fl = $('boss-focus-lbl'), fm = $('boss-focus-minus'), fp = $('boss-focus-plus')
    if (fl) fl.textContent = '⚡ 專注 ' + focusAlloc + '/' + avail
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
      if (S.status === 'lobby') st.textContent = '🐲 Boss 對決（1~4 人討伐）・' + (S.seatOrder.length <= 1 ? '1 人即可單挑，或邀 2~4 位隊友同行！按「開始討伐」迎戰岩魔' : '隊友就緒（' + S.seatOrder.length + ' 人）！按「開始討伐」迎戰岩魔')
      else if (S.status === 'playing') st.textContent = '⚔️ 看上方 Boss 預告選 3D 卡牌 → 配專注鎖金格 → 同步開獎討伐！'
      else if (S.winner === 'village') st.textContent = '🏆 討伐成功！岩魔・古拉被全村合力打倒'
      else st.textContent = '💀 討伐失敗…岩魔把繩拉到了它那邊'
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
    if (intentEl) { const im = INTENT_META[S.boss.nextIntent] || INTENT_META.pull; intentEl.textContent = im.text; intentEl.className = im.cls }
    const ab = $('boss-ability')
    if (ab) {
      if (S.boss.shieldTurns > 0) { ab.textContent = '🛡️ 岩甲護盾中'; ab.className = 'boss-ability show shield' }
      else if (S.boss.raged) { ab.textContent = '🔥 狂暴態'; ab.className = 'boss-ability show rage' }
      else ab.className = 'boss-ability'
    }
    const fv = $('boss-flag')
    if (fv) { fv.textContent = (S.round.flag >= 0 ? '+' : '') + S.round.flag.toFixed(1); fv.className = 'boss-flag-val ' + (S.round.flag > 0.05 ? 'up' : S.round.flag < -0.05 ? 'down' : '') }
    const eMe = $('boss-energy-me')
    if (eMe) {
      const me = getMe(), e = me ? me.focus : 0, mx = me ? me.maxFocus : 6
      let html = ''; for (let i = 0; i < mx; i++) html += '<span class="boss-pip' + (i < e ? ' on' : '') + '"></span>'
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
        const p = S.players[uid]; if (!p) continue
        const isL = S.pending && S.pending.inputs && S.pending.inputs[uid]
        html += '<span class="boss-mate' + (uid === myUid ? ' me' : '') + (p.debuffTurns > 0 ? ' stunned' : '') + '">'
          + esc(p.name) + (uid === myUid ? '（你）' : '') + ' <span class="boss-mate-e">⚡' + p.focus + '</span>'
          + (isL ? '<span class="tug-lock-badge">已鎖定</span>' : '') + '</span>'
      }
      teamEl.innerHTML = html
    }
    const res = $('boss-result')
    if (res) {
      if (S.status === 'finished') {
        const win = S.winner === 'village'
        let html = '<div class="boss-res-card"><div class="boss-res-title">' + (win ? '🏆 討伐成功！' : '💀 討伐失敗') + '</div>'
        html += '<div class="boss-res-score">共 ' + S.round.turnIndex + ' 回合・Boss 剩餘 HP ' + Math.ceil(S.boss.hp) + '</div>'
        for (const uid of S.seatOrder) {
          const p = S.players[uid]
          if (p) html += '<div class="boss-res-row">' + esc(p.name) + '：命中 ' + p.totalHits + '/' + p.totalSlots + '・全中 ' + p.perfectTurns + ' 次</div>'
        }
        html += '<div class="boss-res-actions"><button class="btn pri sm" id="boss-again">🔁 再戰岩魔</button><button class="btn sm" id="boss-back">🚪 回大廳</button></div></div>'
        res.innerHTML = html; res.classList.remove('hidden')
      } else { res.classList.add('hidden'); res.innerHTML = '' }
    }
    renderHtmlCards(); renderActionBar()
  }

  let joinInFlight = false
  function ensureJoin() {
    if (!S || !myUid || joinInFlight) return
    if (S.status === 'lobby' && !S.players[myUid] && S.seatOrder.length < 4) {
      joinInFlight = true; api.post('tugboss/join').catch(() => {}).then(() => { joinInFlight = false })
    }
  }
  function applyState(s) {
    if (!s) return
    const prevStatus = S ? S.status : null
    S = s; ensureJoin()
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
      if (S.status === 'finished' && prevStatus === 'playing') { if (S.winner === 'village') sfx.win(); else sfx.lose() }
      lastTurnSeen = 0
    }
    clampFocusAlloc(); renderHud()
    if (stage3d) stage3d.onState(S)
    if (ctx2d) ctx2d.onState(S)
  }
  function updateTimer() {
    const el = $('boss-timer'); if (!el) return
    if (!S || S.status !== 'playing' || !S.pending) { el.textContent = '--'; return }
    const leftMs = S.round.turnWindowMs - (Date.now() + serverOffsetMs - S.pending.startedAt)
    el.textContent = Math.max(0, Math.ceil(leftMs / 1000)) + 's'
  }

  // ── 程序化貼圖工廠 ──
  function makeBossSkyCanvas() {
    const c = document.createElement('canvas'); c.width = 512; c.height = 256
    const g = c.getContext('2d')
    const grad = g.createLinearGradient(0, 0, 0, 256)
    grad.addColorStop(0.0, '#0f0917')
    grad.addColorStop(0.4, '#241436')
    grad.addColorStop(0.68, '#4a233d')
    grad.addColorStop(0.84, '#6e3026')
    grad.addColorStop(1.0, '#1e101c')
    g.fillStyle = grad; g.fillRect(0, 0, 512, 256)
    // 冷月光暈
    const moon = g.createRadialGradient(145, 86, 6, 145, 86, 82)
    moon.addColorStop(0, 'rgba(232,224,255,0.85)')
    moon.addColorStop(0.28, 'rgba(195,176,255,0.3)')
    moon.addColorStop(1, 'rgba(195,176,255,0)')
    g.fillStyle = moon; g.fillRect(0, 0, 512, 256)
    // 右下火山紅暉
    const volc = g.createRadialGradient(390, 210, 10, 390, 210, 140)
    volc.addColorStop(0, 'rgba(255,107,43,0.42)')
    volc.addColorStop(1, 'rgba(255,107,43,0)')
    g.fillStyle = volc; g.fillRect(0, 0, 512, 256)
    for (let i = 0; i < 60; i++) {
      g.fillStyle = 'rgba(240,228,255,' + (0.25 + (i % 4) * 0.16).toFixed(2) + ')'
      g.beginPath(); g.arc((i * 193) % 512, (i * 71) % 112, i % 3 === 0 ? 1.4 : 0.8, 0, Math.PI * 2); g.fill()
    }
    return c
  }

  function makeMeadowCanvas() {
    const c = document.createElement('canvas'); c.width = 256; c.height = 256
    const g = c.getContext('2d')
    g.fillStyle = '#2d6247'; g.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 8; i++) {
      g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(10,30,18,0.06)'
      g.fillRect(i * 32, 0, 32, 256)
    }
    for (let i = 0; i < 420; i++) {
      g.fillStyle = i % 2 === 0 ? 'rgba(155,235,175,0.09)' : 'rgba(12,35,20,0.14)'
      g.fillRect((i * 89) % 256, (i * 53) % 256, 2, 4)
    }
    const path = g.createLinearGradient(0, 88, 0, 168)
    path.addColorStop(0, 'rgba(116,96,68,0)'); path.addColorStop(0.25, 'rgba(122,102,72,0.72)'); path.addColorStop(0.75, 'rgba(122,102,72,0.72)'); path.addColorStop(1, 'rgba(116,96,68,0)')
    g.fillStyle = path; g.fillRect(0, 88, 256, 80)
    return c
  }

  function makeMagmaCanvases() {
    const base = document.createElement('canvas'); base.width = 256; base.height = 256
    const emis = document.createElement('canvas'); emis.width = 256; emis.height = 256
    const bg = base.getContext('2d'), eg = emis.getContext('2d')
    bg.fillStyle = '#2f202c'; bg.fillRect(0, 0, 256, 256)
    eg.fillStyle = '#000000'; eg.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 500; i++) {
      bg.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.22)'
      bg.fillRect((i * 97) % 256, (i * 61) % 256, 5, 5)
    }
    // 龜裂熔岩脈
    const veins = [
      [[0, 40], [58, 72], [112, 54], [186, 98], [256, 84]],
      [[18, 210], [82, 162], [148, 188], [210, 144], [256, 168]],
      [[112, 54], [128, 118], [82, 162]],
      [[186, 98], [174, 152], [210, 232]],
      [[48, 0], [58, 72], [32, 134]],
    ]
    for (const v of veins) {
      bg.strokeStyle = '#ff6b2b'; bg.lineWidth = 4; bg.beginPath()
      eg.strokeStyle = '#ff5a1f'; eg.lineWidth = 5; eg.beginPath()
      v.forEach((pt, idx) => { if (idx === 0) { bg.moveTo(pt[0], pt[1]); eg.moveTo(pt[0], pt[1]) } else { bg.lineTo(pt[0], pt[1]); eg.lineTo(pt[0], pt[1]) } })
      bg.stroke(); eg.stroke()
      eg.strokeStyle = '#ffd166'; eg.lineWidth = 2; eg.stroke()
    }
    return { base, emis }
  }

  function makeShadowCanvas() {
    const c = document.createElement('canvas'); c.width = 64; c.height = 64
    const g = c.getContext('2d')
    const r = g.createRadialGradient(32, 32, 2, 32, 32, 30)
    r.addColorStop(0, 'rgba(0,0,0,0.56)'); r.addColorStop(0.55, 'rgba(0,0,0,0.24)'); r.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = r; g.fillRect(0, 0, 64, 64)
    return c
  }

  // ── 512×720 典藏閃卡貼圖 ──
  function drawCardFront(card) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 720
    const g = c.getContext('2d')
    const bg = g.createLinearGradient(0, 0, 512, 720)
    bg.addColorStop(0, '#322146'); bg.addColorStop(0.5, '#1a1126'); bg.addColorStop(1, '#0d0814')
    g.fillStyle = bg; g.fillRect(0, 0, 512, 720)
    const foil = g.createLinearGradient(0, 0, 512, 460)
    foil.addColorStop(0.0, 'rgba(255,255,255,0)'); foil.addColorStop(0.46, 'rgba(255,220,170,0.09)'); foil.addColorStop(0.54, 'rgba(255,200,130,0.16)'); foil.addColorStop(0.66, 'rgba(255,255,255,0)')
    g.fillStyle = foil; g.fillRect(0, 0, 512, 720)
    g.strokeStyle = card.color; g.lineWidth = 18; g.strokeRect(18, 18, 476, 684)
    g.strokeStyle = 'rgba(255,226,166,0.58)'; g.lineWidth = 4; g.strokeRect(36, 36, 440, 648)
    for (const cx of [44, 468]) for (const cy of [44, 676]) { g.fillStyle = '#ffd166'; g.beginPath(); g.arc(cx, cy, 8, 0, Math.PI * 2); g.fill() }
    g.globalAlpha = 0.42; g.fillStyle = card.color; g.fillRect(38, 40, 436, 98); g.globalAlpha = 1
    g.fillStyle = '#fff'; g.font = 'bold 52px sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle'
    g.fillText(card.name, 56, 92)
    if (card.cost > 0) {
      g.fillStyle = '#f59f00'; g.beginPath(); g.arc(424, 90, 40, 0, Math.PI * 2); g.fill()
      g.strokeStyle = '#fff3bf'; g.lineWidth = 6; g.stroke()
      g.fillStyle = '#2b1900'; g.font = 'bold 34px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
      g.fillText(card.cost + '⚡', 424, 92)
    }
    const rad = g.createRadialGradient(256, 304, 14, 256, 304, 152)
    rad.addColorStop(0, card.color); rad.addColorStop(0.55, 'rgba(255,255,255,0.08)'); rad.addColorStop(1, 'rgba(0,0,0,0)')
    g.globalAlpha = 0.54; g.fillStyle = rad; g.beginPath(); g.arc(256, 304, 152, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1
    g.strokeStyle = card.color; g.globalAlpha = 0.45; g.lineWidth = 3
    g.beginPath(); g.arc(256, 304, 118, 0, Math.PI * 2); g.stroke()
    g.beginPath(); g.arc(256, 304, 98, 0, Math.PI * 2); g.stroke()
    g.save(); g.translate(256, 304); g.rotate(Math.PI / 4); g.strokeRect(-72, -72, 144, 144); g.restore()
    g.globalAlpha = 1
    // 凹槽內陰影（讓中央 3D 微縮武器／聖物立體浮出）
    const well = g.createRadialGradient(256, 304, 48, 256, 304, 178)
    well.addColorStop(0, 'rgba(0,0,0,0)'); well.addColorStop(0.75, 'rgba(0,0,0,0.34)'); well.addColorStop(1, 'rgba(0,0,0,0.68)')
    g.fillStyle = well; g.fillRect(42, 142, 428, 312)
    // 下方凹槽底（實體 3D 擲骰晶石直接鑲嵌於此）
    const n = card.slots, sw = 54, gap = 14, totalW = n * sw + (n - 1) * gap, sx = (512 - totalW) * 0.5
    for (let i = 0; i < n; i++) {
      g.fillStyle = 'rgba(0,0,0,0.42)'; g.fillRect(sx + i * (sw + gap), 472, sw, sw)
      g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 3; g.strokeRect(sx + i * (sw + gap), 472, sw, sw)
    }
    g.fillStyle = '#ffd8a8'; g.font = 'bold 42px sans-serif'; g.textAlign = 'center'
    g.fillText(card.slots + '格 · 命中 ' + Math.round(card.accuracy * 100) + '%', 256, 580)
    g.fillStyle = '#f1f5f9'; g.font = 'bold 38px sans-serif'; g.fillText(card.short, 256, 636)
    g.fillStyle = card.color; g.beginPath(); g.moveTo(256, 666); g.lineTo(272, 682); g.lineTo(256, 698); g.lineTo(240, 682); g.closePath(); g.fill()
    g.strokeStyle = '#fff'; g.lineWidth = 2; g.stroke()
    return c
  }
  function drawCardBack() {
    const c = document.createElement('canvas'); c.width = 512; c.height = 720
    const g = c.getContext('2d')
    g.fillStyle = '#1b1126'; g.fillRect(0, 0, 512, 720)
    g.strokeStyle = '#ff922b'; g.lineWidth = 18; g.strokeRect(18, 18, 476, 684)
    g.strokeStyle = 'rgba(255,146,43,0.42)'; g.lineWidth = 5; g.strokeRect(42, 42, 428, 636)
    g.fillStyle = '#ff922b'; g.font = '144px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('🐲', 256, 360)
    return c
  }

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
    renderer.toneMappingExposure = 1.18
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    const maxAniso = renderer.capabilities && renderer.capabilities.getMaxAnisotropy ? Math.min(4, renderer.capabilities.getMaxAnisotropy()) : 1

    stageEl.classList.add('boss-3d-on')
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0x1a1124)
    scene.fog = new THREE.Fog(0x231630, 28, 70)

    const skyTex = new THREE.CanvasTexture(makeBossSkyCanvas()); skyTex.colorSpace = THREE.SRGBColorSpace
    scene.add(new THREE.Mesh(
      new THREE.SphereGeometry(56, 24, 16),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false }),
    ))

    if (THREE.PMREMGenerator) {
      try {
        const pmrem = new THREE.PMREMGenerator(renderer)
        const envScene = new THREE.Scene(); envScene.background = new THREE.Color(0x4a3560)
        const pGeo = new THREE.PlaneGeometry(14, 14)
        for (const p of [
          { pos: [0, 8, 0], rot: [Math.PI / 2, 0, 0], col: 0xffeedd },
          { pos: [0, -8, 0], rot: [-Math.PI / 2, 0, 0], col: 0x3b2c4c },
          { pos: [-9, 1, 0], rot: [0, Math.PI / 2, 0], col: 0xaad8ff },
          { pos: [9, 1, 0], rot: [0, -Math.PI / 2, 0], col: 0xffb38a },
          { pos: [0, 2, 9], rot: [0, Math.PI, 0], col: 0xeadcff },
          { pos: [0, 2, -9], rot: [0, 0, 0], col: 0x73528c },
        ]) {
          const m = new THREE.Mesh(pGeo, new THREE.MeshBasicMaterial({ color: p.col, side: THREE.DoubleSide }))
          m.position.set(p.pos[0], p.pos[1], p.pos[2]); m.rotation.set(p.rot[0], p.rot[1], p.rot[2]); envScene.add(m)
        }
        scene.environment = pmrem.fromScene(envScene).texture; pmrem.dispose()
      } catch {}
    }

    const CAM_FOV = 60
    const camera = new THREE.PerspectiveCamera(CAM_FOV, 16 / 9, 0.1, 130)
    camera.position.set(0, 4.9, 13.4); camera.lookAt(0, 0.65, 0); scene.add(camera)

    scene.add(new THREE.HemisphereLight(0xd8c8ff, 0x3a263e, 0.96))
    const keyLight = new THREE.DirectionalLight(0xffdfba, 1.9)
    keyLight.position.set(-10, 14, 9); keyLight.castShadow = true
    keyLight.shadow.mapSize.set(1024, 1024)
    keyLight.shadow.camera.left = -16; keyLight.shadow.camera.right = 16; keyLight.shadow.camera.top = 12; keyLight.shadow.camera.bottom = -12
    scene.add(keyLight)
    const rimLight = new THREE.DirectionalLight(0xff7b4d, 1.45)
    rimLight.position.set(11, 6, -7); scene.add(rimLight)

    // 遠景：左側村落松樹 vs 右側黑曜石尖峰＋飄升餘燼
    const envGroup = new THREE.Group(); scene.add(envGroup)
    const pineMat = new THREE.MeshStandardMaterial({ color: 0x24523f, flatShading: true, roughness: 0.85 })
    for (const tp of [[-12.2, -8.5, 1.15], [-8.8, -10.2, 0.95], [-5.4, -11.0, 0.85]]) {
      const tr = new THREE.Group()
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 1.4, 5), new THREE.MeshStandardMaterial({ color: 0x5c402c, flatShading: true }))
      trunk.position.y = 0.7; tr.add(trunk)
      const c1 = new THREE.Mesh(new THREE.ConeGeometry(1.3, 2.2, 6), pineMat); c1.position.y = 2.1; tr.add(c1)
      const c2 = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.8, 6), pineMat); c2.position.y = 3.3; tr.add(c2)
      tr.position.set(tp[0], 0, tp[1]); tr.scale.setScalar(tp[2]); envGroup.add(tr)
    }
    const spireMat = new THREE.MeshStandardMaterial({ color: 0x2c2038, flatShading: true, roughness: 0.72, metalness: 0.18 })
    const veinMat = new THREE.MeshBasicMaterial({ color: 0xff6b2b })
    for (const sp of [[5.5, -10.8, 6.2], [9.2, -9.6, 7.6], [12.4, -8.2, 6.8]]) {
      const sg = new THREE.Group()
      const rock = new THREE.Mesh(new THREE.ConeGeometry(1.5, sp[2], 5), spireMat); rock.position.y = sp[2] * 0.5; sg.add(rock)
      const vein = new THREE.Mesh(new THREE.BoxGeometry(0.14, sp[2] * 0.7, 0.12), veinMat); vein.position.set(-0.2, sp[2] * 0.38, 0.95); vein.rotation.z = 0.12; sg.add(vein)
      sg.position.set(sp[0], 0, sp[1]); envGroup.add(sg)
    }
    const EMBER_N = 80
    const eGeo = new THREE.BufferGeometry()
    const ePos = new Float32Array(EMBER_N * 3)
    for (let i = 0; i < EMBER_N; i++) {
      ePos[i * 3] = ((i * 43) % 100 / 100 - 0.35) * 24
      ePos[i * 3 + 1] = ((i * 67) % 100 / 100) * 10
      ePos[i * 3 + 2] = -3 - ((i * 29) % 100 / 100) * 10
    }
    eGeo.setAttribute('position', new THREE.BufferAttribute(ePos, 3))
    envGroup.add(new THREE.Points(eGeo, new THREE.PointsMaterial({ color: 0xff922b, size: 0.17, transparent: true, opacity: 0.78 })))

    const stageRig = new THREE.Group(); stageRig.position.y = 0.85; scene.add(stageRig)

    // 桌遊底座＋黃銅包角
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(22.0, 1.15, 7.8), new THREE.MeshStandardMaterial({ color: 0x362840, flatShading: true, roughness: 0.52, metalness: 0.24 }))
    plinth.position.y = -0.68; plinth.receiveShadow = true; stageRig.add(plinth)
    const rim = new THREE.Mesh(new THREE.BoxGeometry(21.1, 0.36, 6.9), new THREE.MeshStandardMaterial({ color: 0xc28050, flatShading: true, roughness: 0.4, metalness: 0.35 }))
    rim.position.y = -0.14; rim.receiveShadow = true; stageRig.add(rim)
    for (const cx of [-10.55, 10.55]) for (const cz of [-3.45, 3.45]) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.52, 0.68), new THREE.MeshStandardMaterial({ color: 0xe8b566, flatShading: true, roughness: 0.28, metalness: 0.52 }))
      cap.position.set(cx, -0.06, cz); stageRig.add(cap)
    }

    const meadowTex = new THREE.CanvasTexture(makeMeadowCanvas()); meadowTex.colorSpace = THREE.SRGBColorSpace; meadowTex.anisotropy = maxAniso
    const meadow = new THREE.Mesh(new THREE.BoxGeometry(10.0, 0.2, 5.8), new THREE.MeshStandardMaterial({ map: meadowTex, roughness: 0.85 }))
    meadow.position.set(-4.95, 0.02, 0); meadow.receiveShadow = true; stageRig.add(meadow)

    const magmaCv = makeMagmaCanvases()
    const magmaTex = new THREE.CanvasTexture(magmaCv.base); magmaTex.colorSpace = THREE.SRGBColorSpace; magmaTex.anisotropy = maxAniso
    const magmaEmisTex = new THREE.CanvasTexture(magmaCv.emis); magmaEmisTex.colorSpace = THREE.SRGBColorSpace
    const magmaMat = new THREE.MeshStandardMaterial({ map: magmaTex, emissive: 0xff6b2b, emissiveMap: magmaEmisTex, emissiveIntensity: 0.85, roughness: 0.72 })
    const magmaGround = new THREE.Mesh(new THREE.BoxGeometry(10.0, 0.2, 5.8), magmaMat)
    magmaGround.position.set(4.95, 0.02, 0); magmaGround.receiveShadow = true; stageRig.add(magmaGround)

    const mkLine = (x, color, w) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w || 0.16, 0.05, 2.5), new THREE.MeshBasicMaterial({ color })); m.position.set(x, 0.135, 0); stageRig.add(m) }
    mkLine(0, 0xf1f5f9, 0.14); mkLine(-6.2, 0xff6b5d, 0.24)

    const shadowTex = new THREE.CanvasTexture(makeShadowCanvas())
    const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
    const shadowGeo = new THREE.PlaneGeometry(1.45, 1.45)

    // 旗幟
    const flagGroup = new THREE.Group()
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.08, 2.95, 8), new THREE.MeshStandardMaterial({ color: 0xe6edf5, roughness: 0.32, metalness: 0.42 }))
    pole.position.y = 1.55; pole.castShadow = true; flagGroup.add(pole)
    const finial = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), new THREE.MeshStandardMaterial({ color: 0xffd166, metalness: 0.6, roughness: 0.25 }))
    finial.position.y = 3.08; flagGroup.add(finial)
    const clothGeo = new THREE.PlaneGeometry(1.38, 0.86, 8, 3)
    const clothBase = clothGeo.attributes.position.array.slice()
    const cloth = new THREE.Mesh(clothGeo, new THREE.MeshStandardMaterial({ color: 0x59c26f, roughness: 0.6, side: THREE.DoubleSide }))
    cloth.position.set(0.69, 2.55, 0); cloth.castShadow = true; flagGroup.add(cloth)
    stageRig.add(flagGroup)

    // 4 種職業微縮英雄棋子
    const V_COLORS = [0x4fc08d, 0x5aa9e6, 0xe6a13f, 0xc06fd4]
    const V_SPOTS = [{ x: -4.8, z: 0 }, { x: -6.1, z: -0.98 }, { x: -6.1, z: 0.98 }, { x: -7.25, z: 0 }]
    const villagers = []
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group()
      const sh = new THREE.Mesh(shadowGeo, shadowMat); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.132; g.add(sh)
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.54, 0.16, 12), new THREE.MeshStandardMaterial({ color: 0x263142, flatShading: true, roughness: 0.42, metalness: 0.32 }))
      base.position.y = 0.2; g.add(base)
      const trim = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.04, 6, 16), new THREE.MeshStandardMaterial({ color: 0xe5b968, metalness: 0.55, roughness: 0.3 }))
      trim.rotation.x = Math.PI / 2; trim.position.y = 0.27; g.add(trim)
      const mat = new THREE.MeshStandardMaterial({ color: V_COLORS[i], flatShading: true, roughness: 0.48, metalness: 0.16 })
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.36, 0.84, 7), mat); body.position.y = 0.68; body.castShadow = true; g.add(body)
      const cape = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.72, 0.48), new THREE.MeshStandardMaterial({ color: V_COLORS[i], flatShading: true, roughness: 0.7 }))
      cape.position.set(-0.3, 0.72, 0); cape.rotation.z = 0.26; g.add(cape)
      for (const sd of [-1, 1]) {
        const paul = new THREE.Mesh(new THREE.DodecahedronGeometry(0.15, 0), new THREE.MeshStandardMaterial({ color: 0xdde6f2, flatShading: true, metalness: 0.4, roughness: 0.32 }))
        paul.position.set(0, 1.04, sd * 0.27); g.add(paul)
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.12, 0.12), mat); arm.position.set(0.35, 0.94, sd * 0.18); arm.rotation.z = -0.18; g.add(arm)
      }
      const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.25, 0), new THREE.MeshStandardMaterial({ color: 0xf4cfb0, flatShading: true, roughness: 0.52 }))
      head.position.y = 1.34; head.castShadow = true; g.add(head)
      for (const ez of [-0.09, 0.09]) {
        const eye = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.05), new THREE.MeshBasicMaterial({ color: 0x1e293b }))
        eye.position.set(0.22, 1.35, ez); g.add(eye)
      }
      // 職業頭飾
      if (i === 0) {
        const helm = new THREE.Mesh(new THREE.ConeGeometry(0.31, 0.32, 6), mat); helm.position.y = 1.6; g.add(helm)
        const crest = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.07), new THREE.MeshStandardMaterial({ color: 0xffe066, flatShading: true })); crest.position.set(-0.08, 1.8, 0); g.add(crest)
      } else if (i === 1) {
        const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 0.06, 8), mat); brim.position.y = 1.5; g.add(brim)
        const hat = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.68, 6), mat); hat.position.set(-0.06, 1.84, 0); hat.rotation.z = 0.18; g.add(hat)
      } else if (i === 2) {
        const hood = new THREE.Mesh(new THREE.DodecahedronGeometry(0.29, 0), mat); hood.position.set(-0.04, 1.5, 0); g.add(hood)
        const feather = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.08), new THREE.MeshStandardMaterial({ color: 0xffe066, flatShading: true })); feather.position.set(-0.18, 1.76, 0.18); feather.rotation.z = 0.4; g.add(feather)
      } else {
        const crown = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.06, 6, 8), new THREE.MeshStandardMaterial({ color: 0xffd166, metalness: 0.6, roughness: 0.25 })); crown.rotation.x = Math.PI / 2; crown.position.y = 1.56; g.add(crown)
      }
      g.userData.home = V_SPOTS[i]; g.position.set(V_SPOTS[i].x, 0, V_SPOTS[i].z); stageRig.add(g)
      villagers.push({ group: g, cape, phase: i * 1.1 })
    }

    // ── 多關節巨型熔岩岩魔（Boss）──
    const bossGroup = new THREE.Group(); bossGroup.position.set(6.0, 0, 0)
    const bShadow = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 3.6), shadowMat)
    bShadow.rotation.x = -Math.PI / 2; bShadow.position.y = 0.132; bossGroup.add(bShadow)
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x3b3246, flatShading: true, roughness: 0.65, metalness: 0.24 })
    const lavaMat = new THREE.MeshStandardMaterial({ color: 0xff702b, emissive: 0xff4500, emissiveIntensity: 1.15, flatShading: true, roughness: 0.25 })
    const bTorso = new THREE.Mesh(new THREE.DodecahedronGeometry(1.62, 0), rockMat)
    bTorso.position.y = 2.05; bTorso.scale.set(1.18, 1.24, 0.96); bTorso.castShadow = true; bossGroup.add(bTorso)
    // 胸前熔岩裂紋＋脈動核心
    for (const fy of [1.55, 2.05, 2.55]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 1.65), lavaMat)
      rib.position.set(-1.12, fy, 0); bossGroup.add(rib)
    }
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.68, 0), lavaMat)
    core.position.set(-1.18, 2.05, 0); bossGroup.add(core)
    // 重甲巨肩岩
    for (const sz of [-1.42, 1.42]) {
      const shoulder = new THREE.Mesh(new THREE.DodecahedronGeometry(0.76, 0), rockMat)
      shoulder.position.set(0.05, 2.85, sz); shoulder.castShadow = true; bossGroup.add(shoulder)
    }
    // 抓繩左臂
    const leftArm = new THREE.Group(); leftArm.position.set(-0.55, 2.2, -1.25)
    const laMesh = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.62, 0.62), rockMat); laMesh.position.set(-0.75, -0.45, 0.45); laMesh.rotation.set(0, -0.35, 0.35); laMesh.castShadow = true; leftArm.add(laMesh)
    bossGroup.add(leftArm)
    // 砸地右巨拳（震地時舉起砸下）
    const smashArm = new THREE.Group(); smashArm.position.set(-0.3, 2.5, 1.55)
    const saMesh = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.66, 0.66), rockMat); saMesh.position.set(-0.65, -0.3, 0); saMesh.rotation.z = 0.25; saMesh.castShadow = true; smashArm.add(saMesh)
    const fist = new THREE.Mesh(new THREE.DodecahedronGeometry(0.65, 0), rockMat); fist.position.set(-1.45, -0.45, 0); fist.castShadow = true; smashArm.add(fist)
    const fistGlow = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), lavaMat); fistGlow.position.set(-1.7, -0.45, 0); smashArm.add(fistGlow)
    bossGroup.add(smashArm)
    // 角冠石首＋發光裂顎
    const bHead = new THREE.Mesh(new THREE.BoxGeometry(1.32, 1.0, 1.12), rockMat)
    bHead.position.set(-0.38, 3.75, 0); bHead.castShadow = true; bossGroup.add(bHead)
    const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.72), lavaMat); jaw.position.set(-0.98, 3.42, 0); bossGroup.add(jaw)
    for (const ez of [-0.3, 0.3]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.22), new THREE.MeshBasicMaterial({ color: 0xffe066 }))
      eye.position.set(-1.02, 3.84, ez); bossGroup.add(eye)
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.85, 5), rockMat)
      horn.position.set(-0.18, 4.42, ez * 1.6); horn.rotation.z = 0.28; horn.rotation.x = ez > 0 ? 0.22 : -0.22; bossGroup.add(horn)
    }
    const shieldRing = new THREE.Group(); shieldRing.position.y = 2.1
    for (let i = 0; i < 6; i++) {
      const plate = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 0), new THREE.MeshBasicMaterial({ color: 0x7fd4ff, transparent: true, opacity: 0.62 }))
      const a = (i / 6) * Math.PI * 2; plate.position.set(Math.cos(a) * 2.45, Math.sin(a) * 0.35, Math.sin(a) * 2.45)
      shieldRing.add(plate)
    }
    shieldRing.visible = false; bossGroup.add(shieldRing)
    stageRig.add(bossGroup)

    const shockRing = new THREE.Mesh(new THREE.RingGeometry(0.7, 1.2, 28), new THREE.MeshBasicMaterial({ color: 0xff6b57, transparent: true, opacity: 0, side: THREE.DoubleSide }))
    shockRing.rotation.x = -Math.PI / 2; shockRing.position.set(4.5, 0.18, 0); stageRig.add(shockRing)

    // 編織繩索
    const ROPE_N = 28
    const rope = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.068, 0.068, 1, 8), new THREE.MeshStandardMaterial({ color: 0xd4aa70, roughness: 0.72, metalness: 0.12 }), ROPE_N)
    rope.instanceMatrix.setUsage(THREE.DynamicDrawUsage); stageRig.add(rope)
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

    // 3D 水晶擲骰槽＋赤道光環
    const MAX_SLOTS = 4, tokens = []
    const tkGeo = new THREE.OctahedronGeometry(0.34, 0), ringGeo = new THREE.TorusGeometry(0.48, 0.035, 6, 20)
    for (let i = 0; i < MAX_SLOTS; i++) {
      const mat = new THREE.MeshStandardMaterial({ color: 0x6c7f99, flatShading: true, roughness: 0.22, metalness: 0.32 })
      const mesh = new THREE.Mesh(tkGeo, mat)
      const haloMat = new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0 })
      const halo = new THREE.Mesh(ringGeo, haloMat); halo.rotation.x = Math.PI / 2; mesh.add(halo)
      mesh.visible = false; mesh.position.set(-2.5, 3.2, 0.45); stageRig.add(mesh); tokens.push({ mesh, mat, haloMat })
    }

    // 粒子
    const P_N = 96, pGeo = new THREE.BufferGeometry()
    const pPos = new Float32Array(P_N * 3), pVel = new Float32Array(P_N * 3), pLife = new Float32Array(P_N)
    for (let i = 0; i < P_N; i++) pPos[i * 3 + 1] = -50
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3))
    const pMat = new THREE.PointsMaterial({ color: 0xffd166, size: 0.21, transparent: true, opacity: 0.9 })
    stageRig.add(new THREE.Points(pGeo, pMat))
    function burst(x, y, z, color, count) {
      let n = 0
      for (let i = 0; i < P_N && n < (count || 24); i++) {
        if (pLife[i] > 0) continue
        pLife[i] = 0.55 + Math.random() * 0.45
        pPos[i * 3] = x + (Math.random() - 0.5) * 1.6; pPos[i * 3 + 1] = y + (Math.random() - 0.5) * 0.6; pPos[i * 3 + 2] = z + (Math.random() - 0.5) * 1.4
        pVel[i * 3] = (Math.random() - 0.5) * 3.8; pVel[i * 3 + 1] = 1.8 + Math.random() * 2.6; pVel[i * 3 + 2] = (Math.random() - 0.5) * 2.4
        n++
      }
      if (color) pMat.color.set(color); pGeo.attributes.position.needsUpdate = true
    }

    // ── 前景 4 層偽 3D 景深盒閃卡手牌（凹槽背景＋厚金屬框＋實體 3D 微縮徽章＋動態 3D 專注晶石）──
    const cardHand = new THREE.Group(); camera.add(cardHand)
    const backTex = new THREE.CanvasTexture(drawCardBack()); backTex.colorSpace = THREE.SRGBColorSpace; backTex.anisotropy = maxAniso
    const cardGeo = new THREE.BoxGeometry(1.16, 1.6, 0.08)
    const cardSideMat = new THREE.MeshStandardMaterial({ color: 0xe6a65c, roughness: 0.28, metalness: 0.55 })
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xf0c975, roughness: 0.24, metalness: 0.68 })
    const CardMat = THREE.MeshPhysicalMaterial || THREE.MeshStandardMaterial
    const cardBackMat = new CardMat({ map: backTex, roughness: 0.34, metalness: 0.3, clearcoat: 0.65, clearcoatRoughness: 0.22 })

    // 建立每張卡牌浮出畫框的實體 3D 微縮聖物
    function buildCardEmblem3D(cardId) {
      const eg = new THREE.Group()
      if (cardId === 'steady') {
        const ropeLoop = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.06, 8, 22), new THREE.MeshStandardMaterial({ color: 0xe5b869, roughness: 0.45, metalness: 0.25 }))
        ropeLoop.rotation.x = 0.28; eg.add(ropeLoop)
        for (const sx of [-0.22, 0.22]) {
          const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), new THREE.MeshStandardMaterial({ color: 0x4fc08d, emissive: 0x2b8a3e, emissiveIntensity: 0.65, flatShading: true, roughness: 0.2, metalness: 0.3 }))
          gem.position.set(sx, 0, 0.06); eg.add(gem)
        }
      } else if (cardId === 'power') {
        const burstMat = new THREE.MeshStandardMaterial({ color: 0xff6b57, emissive: 0xd9480f, emissiveIntensity: 0.85, flatShading: true, roughness: 0.22, metalness: 0.3 })
        for (let k = 0; k < 4; k++) {
          const spike = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), burstMat)
          spike.scale.set(0.32, 1.35, 0.32); spike.rotation.z = (k / 4) * Math.PI; eg.add(spike)
        }
        const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), new THREE.MeshStandardMaterial({ color: 0xffe066, emissive: 0xffa94d, emissiveIntensity: 1.15, flatShading: true }))
        core.position.z = 0.07; eg.add(core)
      } else if (cardId === 'smash') {
        const hammer = new THREE.Group()
        const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.042, 0.56, 7), new THREE.MeshStandardMaterial({ color: 0x6e472b, flatShading: true, roughness: 0.65 }))
        shaft.position.y = -0.06; hammer.add(shaft)
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.2, 0.22), new THREE.MeshStandardMaterial({ color: 0xc8d4e3, flatShading: true, roughness: 0.25, metalness: 0.72 }))
        head.position.y = 0.19; hammer.add(head)
        const band = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.07, 0.25), new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0xf59f00, emissiveIntensity: 0.7, roughness: 0.25, metalness: 0.55 }))
        band.position.y = 0.19; hammer.add(band)
        hammer.rotation.z = -0.52; hammer.rotation.x = 0.25; eg.add(hammer)
      } else if (cardId === 'guard') {
        const shieldMat = new THREE.MeshStandardMaterial({ color: 0x5aa9e6, emissive: 0x1971c2, emissiveIntensity: 0.55, flatShading: true, roughness: 0.24, metalness: 0.45 })
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.04, 0.48, 6), shieldMat)
        body.scale.set(1.05, 1.0, 0.42); body.position.y = -0.02; eg.add(body)
        const crest = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), brassMat)
        crest.position.set(0, 0.04, 0.09); eg.add(crest)
        const halo = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.022, 6, 20), new THREE.MeshBasicMaterial({ color: 0x7fd4ff, transparent: true, opacity: 0.72 }))
        halo.position.z = 0.02; eg.add(halo)
      } else {
        const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.08, 0.18, 6), brassMat)
        cup.position.y = -0.16; eg.add(cup)
        const f1 = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.38, 6), new THREE.MeshStandardMaterial({ color: 0xff6b2b, emissive: 0xd9480f, emissiveIntensity: 0.9, flatShading: true }))
        f1.position.y = 0.08; eg.add(f1)
        const f2 = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), new THREE.MeshStandardMaterial({ color: 0xffe066, emissive: 0xff922b, emissiveIntensity: 1.25, flatShading: true }))
        f2.position.set(0, 0.04, 0.06); eg.add(f2)
      }
      return eg
    }

    const cardMeshes = []
    const cardHitMeshes = []
    const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    const sheenGeo = new THREE.PlaneGeometry(0.36, 1.5)
    for (let i = 0; i < CARDS.length; i++) {
      const card = CARDS[i]
      const group = new THREE.Group()
      // 隱形 Hitbox 供 Raycaster 穩定偵測
      const hitMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 1.62), hitMat)
      hitMesh.position.z = 0.12; hitMesh.userData.cardId = card.id; group.add(hitMesh)
      cardHitMeshes.push(hitMesh)

      // Layer 0：凹槽卡面底板（z = -0.055）＋實心卡背
      const fTex = new THREE.CanvasTexture(drawCardFront(card)); fTex.colorSpace = THREE.SRGBColorSpace; fTex.anisotropy = maxAniso
      const frontMat = new CardMat({ map: fTex, roughness: 0.28, metalness: 0.22, clearcoat: 0.78, clearcoatRoughness: 0.18 })
      const plate = new THREE.Mesh(new THREE.BoxGeometry(1.12, 1.56, 0.06), [cardSideMat, cardSideMat, cardSideMat, cardSideMat, frontMat, cardBackMat])
      plate.position.z = -0.055; group.add(plate)

      // Layer 1：實體 3D 倒角金屬外框（營造景深盒厚度）
      const railMat = new THREE.MeshStandardMaterial({ color: card.color, roughness: 0.26, metalness: 0.52 })
      const railTop = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.075, 0.11), railMat); railTop.position.set(0, 0.78, 0.0); group.add(railTop)
      const railBot = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.075, 0.11), railMat); railBot.position.set(0, -0.78, 0.0); group.add(railBot)
      const railL = new THREE.Mesh(new THREE.BoxGeometry(0.075, 1.63, 0.11), railMat); railL.position.set(-0.565, 0, 0.0); group.add(railL)
      const railR = new THREE.Mesh(new THREE.BoxGeometry(0.075, 1.63, 0.11), railMat); railR.position.set(0.565, 0, 0.0); group.add(railR)
      for (const sx of [-0.56, 0.56]) for (const sy of [-0.77, 0.77]) {
        const stud = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), brassMat)
        stud.position.set(sx, sy, 0.065); group.add(stud)
      }

      // 選中發光外框
      const rimMesh = new THREE.Mesh(new THREE.BoxGeometry(1.28, 1.72, 0.045), new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0 }))
      rimMesh.position.z = -0.09; group.add(rimMesh)

      // 動態閃卡反光條
      const sheenMat = new THREE.MeshBasicMaterial({ color: 0xfff3bf, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false })
      const sheen = new THREE.Mesh(sheenGeo, sheenMat)
      sheen.position.set(0, 0, -0.01); sheen.rotation.z = -0.25; group.add(sheen)

      // Layer 2：浮出畫框的實體 3D 微縮徽章
      const emblem = buildCardEmblem3D(card.id)
      emblem.position.set(0, 0.14, 0.095)
      group.add(emblem)

      // Layer 3：實體 3D 擲骰晶石（依專注分配即時亮金！）
      const slotGems = []
      const gemGeo = new THREE.OctahedronGeometry(0.068, 0)
      const gapX = 0.19, startX = -((card.slots - 1) * gapX) * 0.5
      for (let gIdx = 0; gIdx < card.slots; gIdx++) {
        const gm = new THREE.MeshStandardMaterial({ color: card.color, emissive: card.color, emissiveIntensity: 0.25, flatShading: true, roughness: 0.2, metalness: 0.35 })
        const gem = new THREE.Mesh(gemGeo, gm)
        gem.position.set(startX + gIdx * gapX, -0.34, 0.055)
        group.add(gem)
        slotGems.push({ mesh: gem, mat: gm })
      }

      cardHand.add(group)
      cardMeshes.push({ mesh: group, rim: rimMesh, frontMat, emblem, slotGems, sheen, sheenMat, railMat, card, idx: i })
    }
    let hoveredCardId = null, handScale = 1
    function layoutHandTargets() {
      const aspect = camera.aspect || 1.6, z = -5.6
      const visH = 2 * Math.abs(z) * Math.tan((CAM_FOV * Math.PI / 180) * 0.5), visW = visH * aspect
      const maxSpan = Math.min(visW * 0.82, 6.4)
      handScale = clamp(visW / 12.0, 0.5, 0.8)
      cardHand.position.set(0, -visH * 0.145, z); cardHand.scale.setScalar(handScale)
      return { spread: maxSpan / Math.max(1, cardMeshes.length - 1) / handScale }
    }
    let handLayout = layoutHandTargets()

    const flyingCard = new THREE.Mesh(cardGeo, [cardSideMat, cardSideMat, cardSideMat, cardSideMat, cardBackMat, cardBackMat])
    flyingCard.visible = false; stageRig.add(flyingCard)

    const raycaster = new THREE.Raycaster(), ndc = new THREE.Vector2(99, 99)
    let ptrX = 0, ptrY = 0
    function updatePointer(e) {
      const rect = stageEl.getBoundingClientRect(); if (rect.width < 10 || rect.height < 10) return
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1; ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
      ptrX = ndc.x; ptrY = ndc.y; raycaster.setFromCamera(ndc, camera)
      const hits = raycaster.intersectObjects(cardHitMeshes, false)
      hoveredCardId = hits.length > 0 ? hits[0].object.userData.cardId : null
      stageEl.style.cursor = hoveredCardId ? 'pointer' : 'default'
    }
    stageEl.addEventListener('pointermove', updatePointer)
    stageEl.addEventListener('pointerleave', () => { ptrX = 0; ptrY = 0; hoveredCardId = null; ndc.set(99, 99); stageEl.style.cursor = 'default' })
    stageEl.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button') || e.target.closest('.ftk-action-bar')) return
      updatePointer(e); if (hoveredCardId) { selectCard(hoveredCardId); spDolly.vel += 0.8 }
    })

    const spYaw = { pos: 0, vel: 0 }, spPitch = { pos: 0, vel: 0 }, spRoll = { pos: 0, vel: 0 }, spDolly = { pos: 0, vel: 0 }
    function stepSpring(sp, dt) { sp.vel += (-68 * sp.pos - 10.5 * sp.vel) * dt; sp.pos += sp.vel * dt }

    function resize() {
      const w = stageEl.clientWidth || 640, h = stageEl.clientHeight || 440
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); handLayout = layoutHandTargets()
    }
    resize()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null
    if (ro) ro.observe(stageEl); else window.addEventListener('resize', resize)

    let rafId = 0, lastT = performance.now()
    function frame() {
      rafId = requestAnimationFrame(frame)
      const now = performance.now(), dt = Math.min(0.05, (now - lastT) / 1000); lastT = now
      const t = now / 1000, reduced = prefersReducedMotion()

      // 飄升餘燼與脈動熔岩裂縫
      for (let i = 0; i < EMBER_N; i++) {
        ePos[i * 3 + 1] += dt * (0.45 + (i % 5) * 0.1)
        if (ePos[i * 3 + 1] > 10.5) ePos[i * 3 + 1] = 0.2
      }
      eGeo.attributes.position.needsUpdate = true
      magmaMat.emissiveIntensity = (S && S.boss.raged ? 1.25 : 0.72) + Math.sin(t * 2.4) * 0.22

      if (resolving && resolveRec) {
        const el = (now - resolveStart) / 1000
        if (el < 0.45) {
          flyingCard.visible = true; const p = el / 0.45
          flyingCard.position.set(-1 + p * 2.5, Math.sin(p * Math.PI) * 2.5 + 1.0, 3.6 * (1 - p))
          flyingCard.rotation.set(p * Math.PI * 2, p * Math.PI * 1.4, 0)
        } else { flyingCard.visible = false }
        const myRoll = (resolveRec.rolls && resolveRec.rolls[myUid]) || null
        if (myRoll && myRoll.slots) {
          const n = myRoll.slots.length, flipIdx = Math.floor((el - 0.42) / 0.17)
          if (flipIdx >= 0 && flipIdx < n && flipIdx > resolveFlipIdx) {
            resolveFlipIdx = flipIdx; const out = myRoll.slots[flipIdx]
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
              tk.haloMat.opacity = 0; tk.mesh.rotation.y = el * 10 + i; tk.mesh.scale.setScalar(0.85)
            } else {
              const out = myRoll.slots[i]
              if (out === 'focus') { tk.mat.color.setHex(0xffe066); tk.mat.emissive.setHex(0xf59f00); tk.mat.emissiveIntensity = 1.25; tk.haloMat.color.setHex(0xffe066); tk.haloMat.opacity = 0.85 }
              else if (out === 'hit') { tk.mat.color.setHex(0x59d999); tk.mat.emissive.setHex(0x2b8a3e); tk.mat.emissiveIntensity = 0.95; tk.haloMat.color.setHex(0x96f2d7); tk.haloMat.opacity = 0.55 }
              else { tk.mat.color.setHex(0x3b4252); tk.mat.emissive.setHex(0x11151d); tk.mat.emissiveIntensity = 0.1; tk.haloMat.opacity = 0 }
              tk.mesh.scale.setScalar(1.0 + Math.max(0, 1 - (el - flipAt) * 4.5) * 0.55)
              tk.mesh.rotation.y = (el - flipAt) * 2.2
            }
          }
        }
        if (el >= 1.38 && !resolveClashed) {
          resolveClashed = true
          if (resolveRec.slamHit) {
            sfx.slam(); slamWave = 1.0; bossLunge = 1.1; spPitch.vel += 0.42; spDolly.vel -= 3.0
            burst(3.5, 0.6, 0, 0xff6b57, 36); flashQuality('震地重擊！', 'boss-q-miss')
          } else {
            sfx.clash(); villageLunge = 1.0; spDolly.vel += 1.9
            burst(5.2, 2.2, 0, resolveRec.shieldBroken ? 0x7fd4ff : 0xffd166, 30)
            flashQuality(resolveRec.shieldBroken ? '破盾 -' + Math.round(resolveRec.damage) : '-' + Math.round(resolveRec.damage) + ' 傷害', 'boss-q-perfect')
          }
        }
        if (el >= 2.35) { resolving = false; resolveRec = null; for (const tk of tokens) tk.mesh.visible = false; renderActionBar() }
      } else { flyingCard.visible = false; for (const tk of tokens) tk.mesh.visible = false }

      displayFlag += (targetFlag - displayFlag) * Math.min(1, dt * 6.5)
      villageLunge *= Math.exp(-dt * 4.5); bossLunge *= Math.exp(-dt * 4.5); slamWave *= Math.exp(-dt * 2.4)
      const fx = clamp((displayFlag / Math.abs(WIN_FLAG)) * 4.8, -5.2, 4.8)
      flagGroup.position.x = -fx * 0.65
      const posAttr = clothGeo.attributes.position
      for (let i = 0; i < posAttr.count; i++) posAttr.setZ(i, Math.sin(clothBase[i * 3] * 3.2 + t * 6.5) * 0.08 * (1 + clothBase[i * 3 + 1]))
      posAttr.needsUpdate = true

      const seatCount = S ? Math.max(1, S.seatOrder.length) : 2
      for (let i = 0; i < villagers.length; i++) {
        const v = villagers[i]; v.group.visible = i < seatCount; const h = v.group.userData.home
        v.group.position.set(h.x - villageLunge * 0.45, Math.sin(t * 2.8 + v.phase) * 0.04, h.z)
        v.group.rotation.z = 0.14 + villageLunge * 0.24
        v.cape.rotation.z = 0.28 + Math.sin(t * 5 + v.phase) * 0.08 + villageLunge * 0.2
      }
      bossGroup.position.x = 6.0 - bossLunge * 0.75
      bossGroup.position.y = Math.sin(t * 2.1) * 0.12
      core.rotation.y = t * 1.6
      smashArm.rotation.z = (S && S.boss.nextIntent === 'slam' ? 0.55 + Math.sin(t * 4) * 0.15 : 0.05) - bossLunge * 0.85
      lavaMat.emissiveIntensity = S && S.boss.raged ? 1.7 + Math.sin(t * 8) * 0.5 : 1.05 + Math.sin(t * 3) * 0.22
      shieldRing.visible = !!(S && (S.boss.shieldTurns > 0 || S.boss.nextIntent === 'shield'))
      shieldRing.rotation.y = t * 0.9
      shockRing.scale.setScalar(1 + (1 - slamWave) * 5.2); shockRing.material.opacity = slamWave * 0.75

      ropeP0.set(villagers[0].group.position.x + 0.5, 0.92, 0)
      ropeP2.set(bossGroup.position.x - 1.85, 1.48, 0)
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
        const isSel = selectedCard === cm.card.id, isHov = hoveredCardId === cm.card.id
        const afford = !S || S.status !== 'playing' || !me || me.focus >= cm.card.cost
        const hideHand = resolving || locked
        const tx = offset * handLayout.spread
        const ty = (hideHand ? -0.95 : 0) - Math.abs(offset) * 0.08 + (isSel ? 0.36 : 0) + (isHov ? 0.28 : 0)
        const tz = (isSel ? 0.82 : 0) + (isHov ? 0.48 : 0) - Math.abs(offset) * 0.05
        const k = Math.min(1, dt * 11)
        cm.mesh.position.x += (tx - cm.mesh.position.x) * k
        cm.mesh.position.y += (ty - cm.mesh.position.y) * k
        cm.mesh.position.z += (tz - cm.mesh.position.z) * k
        cm.mesh.rotation.x += ((isHov ? -ptrY * 0.28 - 0.1 : -0.14) - cm.mesh.rotation.x) * k
        cm.mesh.rotation.y += ((isHov ? ptrX * 0.34 : -offset * 0.05) - cm.mesh.rotation.y) * k
        cm.mesh.rotation.z += (((isSel || isHov) ? 0 : -offset * 0.075) - cm.mesh.rotation.z) * k
        // 3D 微縮聖物浮動＋逆視差位移（營造真正偽 3D 景深盒）
        cm.emblem.position.x = isHov ? ptrX * 0.055 : 0
        cm.emblem.position.y = 0.14 + Math.sin(t * 2.6 + cm.idx) * 0.032 + (isHov ? ptrY * 0.04 : 0)
        cm.emblem.rotation.y = Math.sin(t * 1.4 + cm.idx * 1.2) * 0.35 + (isHov ? ptrX * 0.45 : 0)
        // 閃卡反光條滑動
        cm.sheen.position.x = (isHov ? ptrX : Math.sin(t * 0.9 + cm.idx) * 0.4) * 0.36
        cm.sheenMat.opacity = isSel ? 0.16 : (isHov ? 0.22 : 0.04)
        // 實體 3D 專注晶石即時點亮（最右側 focusAlloc 顆變金色旋轉！）
        const rndCnt = cm.card.slots - (isSel ? focusAlloc : 0)
        for (let gIdx = 0; gIdx < cm.slotGems.length; gIdx++) {
          const sg = cm.slotGems[gIdx]
          const isFocus = isSel && gIdx >= rndCnt
          if (isFocus) {
            sg.mat.color.setHex(0xffe066); sg.mat.emissive.setHex(0xf59f00); sg.mat.emissiveIntensity = 1.35
            sg.mesh.scale.setScalar(1.25); sg.mesh.rotation.y = t * 4.5 + gIdx
          } else {
            sg.mat.color.set(cm.card.color); sg.mat.emissive.set(cm.card.color); sg.mat.emissiveIntensity = isSel ? 0.45 : 0.18
            sg.mesh.scale.setScalar(1.0); sg.mesh.rotation.y = t * 1.2 + gIdx
          }
        }
        cm.rim.material.opacity = isSel ? 0.72 + Math.sin(t * 6) * 0.18 : (isHov ? 0.38 : 0)
        cm.frontMat.color.setHex(afford ? 0xffffff : 0x6b7280)
      }

      updateTimer()
      renderer.render(scene, camera)
    }

    rafId = requestAnimationFrame(frame)
    return { onState() {}, onResolve() { spDolly.vel += 1.6 }, resize, dispose() { cancelAnimationFrame(rafId); if (ro) ro.disconnect(); stageEl.classList.remove('boss-3d-on'); renderer.dispose() } }
  }

  function build2d() {
    const ctx = cv.getContext('2d'); if (!ctx) return null
    function resize() {
      const w = stageEl.clientWidth || 640, h = stageEl.clientHeight || 440, dpr = Math.min(window.devicePixelRatio || 1, 2)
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
    if (/^Digit[1-5]$/.test(e.code)) { const idx = Number(e.code.slice(5)) - 1; if (CARDS[idx]) selectCard(CARDS[idx].id) }
    else if (e.code === 'ArrowUp' || e.code === 'ArrowRight' || e.key === '+' || e.key === '=') changeFocus(1)
    else if (e.code === 'ArrowDown' || e.code === 'ArrowLeft' || e.key === '-') changeFocus(-1)
    else if (e.code === 'Space' || e.code === 'Enter') { if (S && S.status === 'playing' && !isMyLocked() && !resolving) { e.preventDefault(); lockTurn() } }
  })
  const btnStart = $('boss-start')
  if (btnStart) btnStart.addEventListener('click', () => {
    btnStart.blur()
    api.post('tugboss/start').then((d) => { if (!d.ok) api.toast(d.error || '開始失敗'); else api.toast('⚔️ 討伐開始！看 Boss 預告選 3D 卡牌') }).catch(() => api.toast('開始失敗'))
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
    e.currentTarget.blur(); muted = !muted; btnMute.textContent = muted ? '🔇 音效：關' : '🔊 音效：開'
  })
  document.addEventListener('click', (e) => {
    if (e.target.closest && e.target.closest('#boss-again')) api.post('tugboss/start').catch(() => {})
    if (e.target.closest && e.target.closest('#boss-back')) api.post('tugboss/reset').catch(() => {})
  })
  if (api.onSfxChange) api.onSfxChange((on) => { if (!on) muted = true })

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
  if (!stage3d) { ctx2d = build2d(); if (!ctx2d) { api.toast('Boss 舞台初始化失敗'); return } }
  applyState(readState())
  if (api.post) api.post('tugboss/join').then((d) => { if (d && d.state && d.state.tugBoss) applyState(d.state.tugBoss) }).catch(() => {})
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
