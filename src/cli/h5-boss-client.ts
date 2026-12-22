// Boss 對決（半即時策略動作卡牌討伐・1~4 人合作／單挑）客戶端
// 視角：黑暗靈魂 3「霸王沃尼爾」極致壓迫低角度仰視（僅見巨型上半身與金手環雙掌）
// 美術升級：
//   1. 漆黑深淵穹頂＋冷灰暗月＋火山紅暉＋飄升餘燼＋遠方斷橋岩柱
//   2. Z 軸古老玄武岩石橋＋越靠近深淵越熾烈的熔岩裂縫（emissiveMap）
//   3. 4 種職業微縮英雄棋子背對鏡頭迎戰＋展開「守護結界」時的半透明光罩（guardDome）
//   4. 霸王沃尼爾比例巨型熔岩骸骨上半身：雙臂發光金手環、熔岩肋骨核心、尖刺金冠、微前傾壓迫姿態
//   5. 獨立 cardScene 4 層偽 3D 景深盒手牌（零地面穿模、即時點擊出招）＋赤道光環水晶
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
    { id: 'steady', name: '疾風連斬', emoji: '⚔️', slots: 3, accuracy: 0.8, pullPerHit: 0.75, cooldownMs: 1800, cost: 0, color: '#4fc08d', short: '短冷卻快攻', desc: '3格高命中快攻，冷卻短' },
    { id: 'power', name: '全力重擊', emoji: '💥', slots: 4, accuracy: 0.65, pullPerHit: 1.05, cooldownMs: 2500, cost: 0, color: '#ff6b57', short: '高爆重擊', desc: '4格高爆發重擊，配專注極強' },
    { id: 'smash', name: '破盾重錘', emoji: '🔨', slots: 3, accuracy: 0.75, pullPerHit: 0.85, cooldownMs: 2200, cost: 0, color: '#ffd166', short: '破盾＋打斷', desc: '≥2中擊碎護盾×1.5並打斷蓄力' },
    { id: 'guard', name: '守護結界', emoji: '🛡️', slots: 3, accuracy: 0.75, pullPerHit: 0.35, cooldownMs: 2000, cost: 0, color: '#5aa9e6', short: '5.5s 格擋', desc: '≥2中展開護盾完全格擋下擊' },
    { id: 'rally', name: '戰吼鼓舞', emoji: '🔥', slots: 4, accuracy: 0.65, pullPerHit: 0.8, cooldownMs: 2600, cost: 1, color: '#ff922b', short: '回血＋增傷', desc: '≥3中全隊回血+12、+1⚡且增傷7秒' },
  ]
  const CARD_MAP = {}
  for (const c of CARDS) CARD_MAP[c.id] = c
  const INTENT_META = {
    strike: { text: '橫掃蓄力', cls: 'boss-intent-banner' },
    slam: { text: '⚠ 震地重擊', cls: 'boss-intent-banner slam' },
    shield: { text: '🛡 岩甲護盾', cls: 'boss-intent-banner shield' },
    rage: { text: '🔥 狂暴連擊', cls: 'boss-intent-banner rage' },
  }
  const SLAM_PENALTY = 0.2

  let S = null
  let myUid = ''
  let selectedCard = 'steady'
  let focusAlloc = 0
  let muted = false
  let resolving = false
  let resolveStart = 0
  let resolveAct = null
  let resolveFlipIdx = -1
  let resolveClashed = false
  let lastActionSeq = 0
  let lastBossEventSeq = 0
  let villageLunge = 0
  let bossLunge = 0
  let slamWave = 0
  let guardFlash = 0
  let castInFlight = false
  let stage3d = null
  let ctx2d = null
  let serverOffsetMs = 0

  try { myUid = (api.getMe && api.getMe() && api.getMe().uid) || '' } catch { myUid = '' }

  function serverNow() { return Date.now() + serverOffsetMs }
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
    select() { tone(600, 0.05, 0.08, 'triangle', 740) },
    focus(up) { tone(up ? 840 : 520, 0.06, 0.09, 'sine', up ? 1080 : 420) },
    launch() { tone(300, 0.14, 0.12, 'sawtooth', 760) },
    flipFocus() { tone(1046, 0.12, 0.15, 'sine', 1568); tone(1318, 0.14, 0.09, 'triangle', null, 0.025) },
    flipHit() { tone(784, 0.1, 0.12, 'triangle', 988) },
    flipMiss() { tone(155, 0.13, 0.11, 'sawtooth', 92) },
    parry() { tone(660, 0.12, 0.16, 'triangle', 1320); tone(990, 0.2, 0.14, 'sine', 1480, 0.04) },
    slam() { tone(85, 0.45, 0.25, 'sawtooth', 36); tone(58, 0.55, 0.18, 'sine', 28, 0.05) },
    clash() { tone(140, 0.2, 0.17, 'sawtooth', 62); tone(260, 0.14, 0.1, 'triangle', 100, 0.02) },
    win() { [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, 0.22, 0.16, 'triangle', null, i * 0.1)) },
    lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.24, 0.13, 'sine', null, i * 0.12)) },
  }

  function getMe() { return S && S.players ? S.players[myUid] || null : null }
  function myCdLeftMs() {
    const me = getMe()
    if (!me || !me.cooldownUntil) return 0
    return Math.max(0, me.cooldownUntil - serverNow())
  }
  function maxAllocFor(cardId) {
    const me = getMe(), meta = CARD_MAP[cardId] || CARDS[0]
    if (!me) return 0
    return Math.min(Math.max(0, me.focus - meta.cost), meta.slots)
  }
  function effectiveAcc(meta) {
    const me = getMe()
    const debuff = me && me.debuffUntil && me.debuffUntil > serverNow()
    return clamp(meta.accuracy - (debuff ? SLAM_PENALTY : 0), 0.15, 0.98)
  }
  function clampFocusAlloc() { focusAlloc = clamp(focusAlloc, 0, maxAllocFor(selectedCard)) }

  function selectCard(cardId, allowCastIfSame) {
    if (!CARD_MAP[cardId]) return
    const me = getMe(), meta = CARD_MAP[cardId]
    if (S && S.status === 'playing' && me && me.focus < meta.cost) {
      setCallout('⚡ 專注不足，需要 ' + meta.cost + ' 點「' + meta.name + '」', 'dim')
      return
    }
    if (allowCastIfSame && selectedCard === cardId && S && S.status === 'playing') {
      castCard()
      return
    }
    selectedCard = cardId; clampFocusAlloc(); sfx.select(); renderActionBar(); renderHtmlCards()
  }
  function changeFocus(delta) {
    const next = clamp(focusAlloc + delta, 0, maxAllocFor(selectedCard))
    if (next !== focusAlloc) { focusAlloc = next; sfx.focus(delta > 0); renderActionBar() }
  }
  function castCard() {
    if (!S || S.status !== 'playing' || !getMe() || castInFlight || myCdLeftMs() > 0) return
    const meta = CARD_MAP[selectedCard] || CARDS[0], me = getMe()
    if (!me || me.focus < meta.cost) { selectedCard = 'steady'; focusAlloc = 0 }
    clampFocusAlloc()
    const payload = { card: selectedCard, focus: focusAlloc }
    castInFlight = true
    sfx.launch(); if (api.haptic) api.haptic(16, 0.3, 0.2)
    if (api.sendWs && api.isWsOpen && api.isWsOpen()) {
      api.sendWs('tugboss/beat', payload)
      setTimeout(() => { castInFlight = false }, 220)
    } else {
      api.post('tugboss/beat', payload).then((d) => {
        if (d && d.serverNow) serverOffsetMs = d.serverNow - Date.now()
        if (d && d.tugBoss) applyState(d.tugBoss)
      }).catch(() => {}).then(() => { castInFlight = false; renderActionBar() })
    }
    renderActionBar()
  }

  function setCallout(text, kind) {
    const el = $('boss-callout'); if (!el) return
    el.textContent = text; el.className = 'boss-callout show' + (kind === 'dim' ? ' boss-callout-dim' : '')
  }
  function flashQuality(text, cls) {
    const el = $('boss-quality'); if (!el) return
    el.textContent = text; el.className = 'boss-quality ' + cls + ' boss-quality-show'
    clearTimeout(flashQuality.t); flashQuality.t = setTimeout(() => { el.className = 'boss-quality ' + cls }, 950)
  }
  function renderHtmlCards() {
    const me = getMe(), playing = S && S.status === 'playing' && !!me
    document.querySelectorAll('#boss-cards button[data-card]').forEach((b) => {
      const meta = CARD_MAP[b.dataset.card]; if (!meta) return
      b.disabled = playing && !(me && me.focus >= meta.cost && myCdLeftMs() <= 0)
      b.style.borderColor = selectedCard === meta.id ? '#ffd166' : ''
      b.style.boxShadow = selectedCard === meta.id ? '0 0 12px rgba(255,209,102,.45)' : ''
    })
  }
  function renderActionBar() {
    const meta = CARD_MAP[selectedCard] || CARDS[0], me = getMe()
    const playing = !!(S && S.status === 'playing' && me)
    const cdMs = myCdLeftMs()
    const hint = $('boss-sel-hint')
    if (hint) {
      const debuff = me && me.debuffUntil && me.debuffUntil > serverNow()
      hint.textContent = meta.name + ' · 命中 ' + Math.round(effectiveAcc(meta) * 100) + '% · ' + meta.desc + (debuff ? '（減命中）' : '')
    }
    const avail = me ? Math.max(0, me.focus - meta.cost) : 0
    const fl = $('boss-focus-lbl'), fm = $('boss-focus-minus'), fp = $('boss-focus-plus')
    if (fl) fl.textContent = '⚡ ' + focusAlloc + '/' + avail
    if (fm) fm.disabled = !playing || focusAlloc <= 0
    if (fp) fp.disabled = !playing || focusAlloc >= maxAllocFor(selectedCard)
    const lb = $('boss-lock')
    if (lb) {
      if (!playing) { lb.disabled = true; lb.textContent = S && S.status === 'finished' ? '結束' : '等待開戰' }
      else if (cdMs > 0) { lb.disabled = true; lb.textContent = '⏳ ' + (cdMs / 1000).toFixed(1) + 's' }
      else { lb.disabled = false; lb.textContent = '⚔️ 出擊' }
    }
  }
  function renderHud() {
    if (!S) return
    const now = serverNow()
    const st = $('boss-st')
    if (st) {
      if (S.status === 'lobby') st.textContent = '🐲 Boss 對決（半即時動作・1~4 人）・' + (S.seatOrder.length <= 1 ? '單人即可挑戰！按「開始討伐」迎戰霸王' : '隊友就緒（' + S.seatOrder.length + ' 人）！按「開始討伐」迎戰')
      else if (S.status === 'playing') st.textContent = '⚔️ 看霸王蓄力條即時出招！點擊已選 3D 卡牌或按空白鍵施放'
      else if (S.winner === 'village') st.textContent = '🏆 討伐成功！霸王被全隊擊潰'
      else st.textContent = '💀 討伐失敗…隊伍全滅'
    }
    const rl = $('boss-round-lbl')
    if (rl) {
      rl.textContent = S.status === 'playing'
        ? (S.boss.shieldActive ? '🛡️ 岩甲護盾中' : (S.boss.raged ? '🔥 狂暴態' : '即時激戰中'))
        : (S.status === 'finished' ? '結算' : '大廳')
    }
    const fill = $('boss-hp-fill'), txt = $('boss-hp-txt')
    if (fill) fill.style.width = clamp((S.boss.hp / S.boss.maxHp) * 100, 0, 100) + '%'
    if (txt) txt.textContent = Math.ceil(S.boss.hp) + '/' + S.boss.maxHp
    const pFill = $('boss-party-hp-fill'), pTxt = $('boss-party-hp-txt')
    const pMax = S.partyMaxHp || 100, pHp = S.partyHp != null ? S.partyHp : pMax
    if (pFill) pFill.style.width = clamp((pHp / pMax) * 100, 0, 100) + '%'
    if (pTxt) pTxt.textContent = Math.ceil(pHp) + '/' + pMax
    const intentEl = $('boss-intent')
    if (intentEl) { const im = INTENT_META[S.boss.nextIntent] || INTENT_META.strike; intentEl.textContent = im.text; intentEl.className = im.cls }
    const ab = $('boss-ability')
    if (ab) {
      const guarded = S.partyGuardUntil && S.partyGuardUntil > now
      const buffed = S.partyBuffUntil && S.partyBuffUntil > now
      if (guarded) { ab.textContent = '🛡️ 結界中'; ab.className = 'boss-ability show shield' }
      else if (buffed) { ab.textContent = '🔥 鼓舞中'; ab.className = 'boss-ability show rage' }
      else if (S.boss.shieldActive) { ab.textContent = '岩甲護盾'; ab.className = 'boss-ability show shield' }
      else ab.className = 'boss-ability'
    }
    const eMe = $('boss-energy-me')
    if (eMe) {
      const me = getMe(), e = me ? me.focus : 0, mx = me ? me.maxFocus : 6
      let html = ''; for (let i = 0; i < mx; i++) html += '<span class="boss-pip' + (i < e ? ' on' : '') + '"></span>'
      eMe.innerHTML = html
    }
    const sk = $('boss-streak')
    if (sk) {
      const me = getMe()
      const debuff = me && me.debuffUntil && me.debuffUntil > now
      sk.textContent = debuff ? '😵 震地減命中 -20%' : (me ? '🎯 命中 ' + me.totalHits + '/' + me.totalSlots : '')
    }
    const teamEl = $('boss-team')
    if (teamEl) {
      let html = ''
      for (const uid of S.seatOrder) {
        const p = S.players[uid]; if (!p) continue
        const debuff = p.debuffUntil && p.debuffUntil > now
        html += '<span class="boss-mate' + (uid === myUid ? ' me' : '') + (debuff ? ' stunned' : '') + '">'
          + esc(p.name) + (uid === myUid ? '（你）' : '') + ' <span class="boss-mate-e">⚡' + p.focus + '</span></span>'
      }
      teamEl.innerHTML = html
    }
    const res = $('boss-result')
    if (res) {
      if (S.status === 'finished') {
        const win = S.winner === 'village'
        let html = '<div class="boss-res-card"><div class="boss-res-title">' + (win ? '🏆 討伐成功！' : '💀 討伐失敗') + '</div>'
        html += '<div class="boss-res-score">Boss 剩餘 HP ' + Math.ceil(S.boss.hp) + '・隊伍 HP ' + Math.ceil(pHp) + '/' + pMax + '</div>'
        for (const uid of S.seatOrder) {
          const p = S.players[uid]
          if (p) html += '<div class="boss-res-row">' + esc(p.name) + '：命中 ' + p.totalHits + '/' + p.totalSlots + '・全中 ' + p.perfectTurns + ' 次</div>'
        }
        html += '<div class="boss-res-actions"><button class="btn pri sm" id="boss-again">🔁 再戰霸王</button><button class="btn sm" id="boss-back">🚪 回大廳</button></div></div>'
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
        resolving = false; resolveAct = null; focusAlloc = 0; selectedCard = 'steady'
        lastActionSeq = S.actionSeq || 0
        lastBossEventSeq = S.bossEventSeq || 0
        setCallout('霸王自深淵現身！', 'gold')
      } else {
        if (S.lastAction && S.lastAction.seq > lastActionSeq) {
          lastActionSeq = S.lastAction.seq
          castInFlight = false
          if (S.lastAction.uid === myUid) {
            focusAlloc = 0
            const me = getMe()
            if (me && me.focus < (CARD_MAP[selectedCard] || CARDS[0]).cost) selectedCard = 'steady'
          }
          resolving = true; resolveStart = performance.now(); resolveAct = S.lastAction; resolveFlipIdx = -1; resolveClashed = false
          if (stage3d) stage3d.onAction(S.lastAction)
        }
        if (S.lastBossEvent && S.lastBossEvent.seq > lastBossEventSeq) {
          lastBossEventSeq = S.lastBossEvent.seq
          if (stage3d) stage3d.onBossEvent(S.lastBossEvent)
        }
      }
    } else {
      resolving = false; resolveAct = null; castInFlight = false
      if (S.status === 'finished' && prevStatus === 'playing') { if (S.winner === 'village') sfx.win(); else sfx.lose() }
    }
    clampFocusAlloc(); renderHud()
    if (stage3d) stage3d.onState(S)
    if (ctx2d) ctx2d.onState(S)
  }

  // ── 程序化貼圖工廠 ──
  function makeBossSkyCanvas() {
    const c = document.createElement('canvas'); c.width = 512; c.height = 256
    const g = c.getContext('2d')
    const grad = g.createLinearGradient(0, 0, 0, 256)
    grad.addColorStop(0.0, '#040308')
    grad.addColorStop(0.45, '#0e0916')
    grad.addColorStop(0.76, '#1e0f18')
    grad.addColorStop(0.92, '#2d1414')
    grad.addColorStop(1.0, '#09050a')
    g.fillStyle = grad; g.fillRect(0, 0, 512, 256)
    const moon = g.createRadialGradient(256, 62, 6, 256, 62, 92)
    moon.addColorStop(0, 'rgba(205,212,235,0.36)')
    moon.addColorStop(0.32, 'rgba(130,136,172,0.12)')
    moon.addColorStop(1, 'rgba(130,136,172,0)')
    g.fillStyle = moon; g.fillRect(0, 0, 512, 256)
    const volc = g.createRadialGradient(256, 224, 14, 256, 224, 195)
    volc.addColorStop(0, 'rgba(255,96,36,0.3)')
    volc.addColorStop(0.55, 'rgba(140,42,20,0.12)')
    volc.addColorStop(1, 'rgba(255,96,36,0)')
    g.fillStyle = volc; g.fillRect(0, 0, 512, 256)
    for (let i = 0; i < 42; i++) {
      g.fillStyle = 'rgba(210,214,235,' + (0.12 + (i % 4) * 0.08).toFixed(2) + ')'
      g.beginPath(); g.arc((i * 193) % 512, (i * 67) % 108, i % 3 === 0 ? 1.1 : 0.7, 0, Math.PI * 2); g.fill()
    }
    return c
  }

  function makeCausewayCanvases() {
    const base = document.createElement('canvas'); base.width = 256; base.height = 512
    const emis = document.createElement('canvas'); emis.width = 256; emis.height = 512
    const bg = base.getContext('2d'), eg = emis.getContext('2d')
    bg.fillStyle = '#221e28'; bg.fillRect(0, 0, 256, 512)
    eg.fillStyle = '#000000'; eg.fillRect(0, 0, 256, 512)
    for (let row = 0; row < 16; row++) {
      const y = row * 32, offset = (row % 2) * 24
      for (let col = -1; col < 5; col++) {
        const x = col * 64 + offset, shade = ((row * 17 + col * 31) & 7) * 3
        bg.fillStyle = 'rgb(' + (32 + shade) + ',' + (28 + shade) + ',' + (38 + shade) + ')'
        bg.fillRect(x + 2, y + 2, 60, 28)
        bg.strokeStyle = 'rgba(8,6,12,0.75)'; bg.lineWidth = 2; bg.strokeRect(x + 1, y + 1, 62, 30)
      }
    }
    for (let i = 0; i < 650; i++) {
      bg.fillStyle = i % 2 === 0 ? 'rgba(255,240,220,0.03)' : 'rgba(0,0,0,0.18)'
      bg.fillRect((i * 89) % 256, (i * 53) % 512, 4, 4)
    }
    const veins = [
      [[42, 0], [64, 52], [38, 108], [72, 168], [54, 218]],
      [[208, 0], [186, 48], [216, 118], [178, 174], [202, 232]],
      [[112, 0], [126, 44], [104, 96], [134, 152]],
      [[64, 52], [112, 68], [126, 44]],
      [[186, 48], [148, 72], [126, 44]],
    ]
    for (const v of veins) {
      bg.strokeStyle = '#ff6b2b'; bg.lineWidth = 3.5; bg.beginPath()
      eg.strokeStyle = '#ff5a1f'; eg.lineWidth = 5; eg.beginPath()
      v.forEach((pt, idx) => { if (idx === 0) { bg.moveTo(pt[0], pt[1]); eg.moveTo(pt[0], pt[1]) } else { bg.lineTo(pt[0], pt[1]); eg.lineTo(pt[0], pt[1]) } })
      bg.stroke(); eg.stroke()
      eg.strokeStyle = '#ffd166'; eg.lineWidth = 1.8; eg.stroke()
    }
    const fade = eg.createLinearGradient(0, 120, 0, 290)
    fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(1, 'rgba(0,0,0,1)')
    eg.fillStyle = fade; eg.fillRect(0, 120, 256, 392)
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
    const well = g.createRadialGradient(256, 304, 48, 256, 304, 178)
    well.addColorStop(0, 'rgba(0,0,0,0)'); well.addColorStop(0.75, 'rgba(0,0,0,0.34)'); well.addColorStop(1, 'rgba(0,0,0,0.68)')
    g.fillStyle = well; g.fillRect(42, 142, 428, 312)
    const n = card.slots, sw = 54, gap = 14, totalW = n * sw + (n - 1) * gap, sx = (512 - totalW) * 0.5
    for (let i = 0; i < n; i++) {
      g.fillStyle = 'rgba(0,0,0,0.42)'; g.fillRect(sx + i * (sw + gap), 472, sw, sw)
      g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 3; g.strokeRect(sx + i * (sw + gap), 472, sw, sw)
    }
    g.fillStyle = '#ffd8a8'; g.font = 'bold 40px sans-serif'; g.textAlign = 'center'
    g.fillText(card.slots + '格 · ' + (card.cooldownMs / 1000).toFixed(1) + 's CD', 256, 580)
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
    renderer.toneMappingExposure = 1.2
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.autoClear = false
    const maxAniso = renderer.capabilities && renderer.capabilities.getMaxAnisotropy ? Math.min(4, renderer.capabilities.getMaxAnisotropy()) : 1

    stageEl.classList.add('boss-3d-on')
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0x07050b)
    scene.fog = new THREE.FogExp2(0x09060e, 0.032)

    const CAM_FOV = 64
    const cardScene = new THREE.Scene()
    const cardCamera = new THREE.PerspectiveCamera(CAM_FOV, 16 / 9, 0.1, 30)
    cardScene.add(new THREE.HemisphereLight(0xfff4e0, 0x3b2c4c, 1.15))
    const cardKey = new THREE.DirectionalLight(0xffe6c2, 1.45)
    cardKey.position.set(-2, 4, 5); cardScene.add(cardKey)

    const skyTex = new THREE.CanvasTexture(makeBossSkyCanvas()); skyTex.colorSpace = THREE.SRGBColorSpace
    scene.add(new THREE.Mesh(
      new THREE.SphereGeometry(58, 24, 16),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false }),
    ))

    if (THREE.PMREMGenerator) {
      try {
        const pmrem = new THREE.PMREMGenerator(renderer)
        const envScene = new THREE.Scene(); envScene.background = new THREE.Color(0x1f182a)
        const pGeo = new THREE.PlaneGeometry(14, 14)
        for (const p of [
          { pos: [0, 8, 0], rot: [Math.PI / 2, 0, 0], col: 0x9aa4c2 },
          { pos: [0, -8, 0], rot: [-Math.PI / 2, 0, 0], col: 0x1e1318 },
          { pos: [-9, 1, 0], rot: [0, Math.PI / 2, 0], col: 0x5c688a },
          { pos: [9, 1, 0], rot: [0, -Math.PI / 2, 0], col: 0x8f5232 },
          { pos: [0, 2, 9], rot: [0, Math.PI, 0], col: 0x8a7d9e },
          { pos: [0, 2, -9], rot: [0, 0, 0], col: 0xd96b27 },
        ]) {
          const m = new THREE.Mesh(pGeo, new THREE.MeshBasicMaterial({ color: p.col, side: THREE.DoubleSide }))
          m.position.set(p.pos[0], p.pos[1], p.pos[2]); m.rotation.set(p.rot[0], p.rot[1], p.rot[2]); envScene.add(m)
        }
        scene.environment = pmrem.fromScene(envScene).texture; cardScene.environment = scene.environment; pmrem.dispose()
      } catch {}
    }

    const camera = new THREE.PerspectiveCamera(CAM_FOV, 16 / 9, 0.1, 130)
    camera.position.set(0, 1.95, 8.2); camera.lookAt(0, 4.15, -6.4); scene.add(camera)

    scene.add(new THREE.HemisphereLight(0x7c7499, 0x160d18, 0.72))
    const keyLight = new THREE.DirectionalLight(0xffcf96, 1.9)
    keyLight.position.set(-4, 14, 10); keyLight.castShadow = true
    keyLight.shadow.mapSize.set(1024, 1024)
    keyLight.shadow.camera.left = -12; keyLight.shadow.camera.right = 12; keyLight.shadow.camera.top = 14; keyLight.shadow.camera.bottom = -12
    scene.add(keyLight)
    const rimLight = new THREE.DirectionalLight(0xff6b2b, 2.3)
    rimLight.position.set(0, 11, -15); scene.add(rimLight)
    const bossGlowLight = new THREE.PointLight(0xff8c32, 3.8, 24, 1.35)
    bossGlowLight.position.set(0, 4.4, -3.8); scene.add(bossGlowLight)

    // 深淵遠景與飄升餘燼
    const envGroup = new THREE.Group(); scene.add(envGroup)
    const chasmGlow = new THREE.Mesh(
      new THREE.PlaneGeometry(36, 14),
      new THREE.MeshBasicMaterial({ color: 0x45140c, transparent: true, opacity: 0.45, depthWrite: false }),
    )
    chasmGlow.rotation.x = -Math.PI / 2; chasmGlow.position.set(0, -3.6, -10.5); envGroup.add(chasmGlow)
    const EMBER_N = 96
    const eGeo = new THREE.BufferGeometry()
    const ePos = new Float32Array(EMBER_N * 3)
    for (let i = 0; i < EMBER_N; i++) {
      ePos[i * 3] = (((i * 43) % 100) / 100 - 0.5) * 18
      ePos[i * 3 + 1] = ((i * 67) % 100 / 100) * 11
      ePos[i * 3 + 2] = -2 - ((i * 29) % 100 / 100) * 9
    }
    eGeo.setAttribute('position', new THREE.BufferAttribute(ePos, 3))
    envGroup.add(new THREE.Points(eGeo, new THREE.PointsMaterial({ color: 0xff922b, size: 0.16, transparent: true, opacity: 0.85 })))

    const stageRig = new THREE.Group(); stageRig.position.y = 0.45; scene.add(stageRig)

    // ── Z 軸古老玄武岩石橋 ──
    const cwCv = makeCausewayCanvases()
    const cwTex = new THREE.CanvasTexture(cwCv.base); cwTex.colorSpace = THREE.SRGBColorSpace; cwTex.anisotropy = maxAniso
    const cwEmisTex = new THREE.CanvasTexture(cwCv.emis); cwEmisTex.colorSpace = THREE.SRGBColorSpace
    const magmaMat = new THREE.MeshStandardMaterial({ map: cwTex, emissive: 0xff6b2b, emissiveMap: cwEmisTex, emissiveIntensity: 0.9, roughness: 0.76, metalness: 0.14 })
    const causeway = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.1, 14.2), magmaMat)
    causeway.position.set(0, -0.2, 1.8); causeway.receiveShadow = true; stageRig.add(causeway)

    const curbMat = new THREE.MeshStandardMaterial({ color: 0x322b3b, flatShading: true, roughness: 0.72, metalness: 0.22 })
    for (const sx of [-3.75, 3.75]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.38, 14.3), curbMat)
      curb.position.set(sx, 0.42, 1.8); curb.receiveShadow = true; stageRig.add(curb)
    }

    const brazierEmberMat = new THREE.MeshBasicMaterial({ color: 0xff8c32 })
    for (const pz of [2.9, -1.3, -4.6]) {
      for (const sx of [-4.05, 4.05]) {
        const pg = new THREE.Group()
        const ph = pz < -3 ? 4.4 : (pz < 0 ? 3.5 : 2.8)
        const plinthB = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.45, 0.95), curbMat)
        plinthB.position.y = 0.22; pg.add(plinthB)
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, ph, 7), curbMat)
        col.position.y = 0.45 + ph * 0.5; col.castShadow = true; pg.add(col)
        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.28, 0.32, 7), new THREE.MeshStandardMaterial({ color: 0x453528, roughness: 0.55, metalness: 0.45 }))
        bowl.position.y = 0.45 + ph + 0.12; pg.add(bowl)
        const flame = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), brazierEmberMat)
        flame.position.y = 0.45 + ph + 0.38; pg.add(flame)
        pg.position.set(sx, 0.35, pz); stageRig.add(pg)
      }
    }

    const shadowTex = new THREE.CanvasTexture(makeShadowCanvas())
    const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
    const shadowGeo = new THREE.PlaneGeometry(1.45, 1.45)

    // 4 種職業微縮英雄棋子（背對鏡頭面向 -Z 迎戰霸王）
    const V_COLORS = [0x4fc08d, 0x5aa9e6, 0xe6a13f, 0xc06fd4]
    const V_SPOTS = [{ x: -1.15, z: 1.6 }, { x: 1.15, z: 1.6 }, { x: -2.25, z: 2.4 }, { x: 2.25, z: 2.4 }]
    const villagers = []
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group()
      const sh = new THREE.Mesh(shadowGeo, shadowMat); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.02; g.add(sh)
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.54, 0.16, 12), new THREE.MeshStandardMaterial({ color: 0x263142, flatShading: true, roughness: 0.42, metalness: 0.32 }))
      base.position.y = 0.08; g.add(base)
      const trim = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.04, 6, 16), new THREE.MeshStandardMaterial({ color: 0xe5b968, metalness: 0.55, roughness: 0.3 }))
      trim.rotation.x = Math.PI / 2; trim.position.y = 0.15; g.add(trim)
      const mat = new THREE.MeshStandardMaterial({ color: V_COLORS[i], flatShading: true, roughness: 0.48, metalness: 0.16 })
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.36, 0.84, 7), mat); body.position.y = 0.56; body.castShadow = true; g.add(body)
      const cape = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.72, 0.48), new THREE.MeshStandardMaterial({ color: V_COLORS[i], flatShading: true, roughness: 0.7 }))
      cape.position.set(-0.3, 0.6, 0); cape.rotation.z = 0.26; g.add(cape)
      for (const sd of [-1, 1]) {
        const paul = new THREE.Mesh(new THREE.DodecahedronGeometry(0.15, 0), new THREE.MeshStandardMaterial({ color: 0xdde6f2, flatShading: true, metalness: 0.4, roughness: 0.32 }))
        paul.position.set(0, 0.92, sd * 0.27); g.add(paul)
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.12, 0.12), mat); arm.position.set(0.35, 0.82, sd * 0.18); arm.rotation.z = -0.18; g.add(arm)
      }
      const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.25, 0), new THREE.MeshStandardMaterial({ color: 0xf4cfb0, flatShading: true, roughness: 0.52 }))
      head.position.y = 1.22; head.castShadow = true; g.add(head)
      if (i === 0) {
        const helm = new THREE.Mesh(new THREE.ConeGeometry(0.31, 0.32, 6), mat); helm.position.y = 1.48; g.add(helm)
        const crest = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.07), new THREE.MeshStandardMaterial({ color: 0xffe066, flatShading: true })); crest.position.set(-0.08, 1.68, 0); g.add(crest)
      } else if (i === 1) {
        const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.44, 0.06, 8), mat); brim.position.y = 1.38; g.add(brim)
        const hat = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.68, 6), mat); hat.position.set(-0.06, 1.72, 0); hat.rotation.z = 0.18; g.add(hat)
      } else if (i === 2) {
        const hood = new THREE.Mesh(new THREE.DodecahedronGeometry(0.29, 0), mat); hood.position.set(-0.04, 1.38, 0); g.add(hood)
        const feather = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.08), new THREE.MeshStandardMaterial({ color: 0xffe066, flatShading: true })); feather.position.set(-0.18, 1.64, 0.18); feather.rotation.z = 0.4; g.add(feather)
      } else {
        const crown = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.06, 6, 8), new THREE.MeshStandardMaterial({ color: 0xffd166, metalness: 0.6, roughness: 0.25 })); crown.rotation.x = Math.PI / 2; crown.position.y = 1.44; g.add(crown)
      }
      g.userData.home = V_SPOTS[i]
      g.position.set(V_SPOTS[i].x, 0.35, V_SPOTS[i].z)
      g.rotation.y = Math.PI * 0.5 + (V_SPOTS[i].x > 0 ? 0.14 : -0.14)
      stageRig.add(g)
      villagers.push({ group: g, cape, phase: i * 1.1 })
    }

    // 守護結界半透明光罩（展開結界時保護全隊）
    const guardDomeMat = new THREE.MeshBasicMaterial({ color: 0x5aa9e6, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    const guardDome = new THREE.Mesh(new THREE.SphereGeometry(2.8, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.52), guardDomeMat)
    guardDome.position.set(0, 0.35, 1.8); guardDome.visible = false; stageRig.add(guardDome)

    // ── 霸王沃尼爾比例巨型熔岩骸骨上半身（極致壓迫前傾）──
    const bossGroup = new THREE.Group()
    bossGroup.position.set(0, -1.9, -6.4)
    bossGroup.rotation.x = 0.14
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x2b2433, flatShading: true, roughness: 0.68, metalness: 0.26 })
    const boneMat = new THREE.MeshStandardMaterial({ color: 0x473c4f, flatShading: true, roughness: 0.58, metalness: 0.22 })
    const lavaMat = new THREE.MeshStandardMaterial({ color: 0xff702b, emissive: 0xff4500, emissiveIntensity: 1.3, flatShading: true, roughness: 0.25 })
    const bangleMat = new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0xf59f00, emissiveIntensity: 1.15, roughness: 0.22, metalness: 0.85 })
    const crownGoldMat = new THREE.MeshStandardMaterial({ color: 0xf0c975, emissive: 0xb06d00, emissiveIntensity: 0.5, roughness: 0.24, metalness: 0.82 })

    const bTorso = new THREE.Mesh(new THREE.DodecahedronGeometry(4.4, 0), rockMat)
    bTorso.position.set(0, 3.9, 0); bTorso.scale.set(1.58, 1.38, 0.95); bTorso.castShadow = true; bossGroup.add(bTorso)

    for (const fy of [3.0, 3.75, 4.5, 5.25]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(5.2 - Math.abs(fy - 4.1) * 0.5, 0.34, 0.48), lavaMat)
      rib.position.set(0, fy, 3.2); bossGroup.add(rib)
    }
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(1.42, 0), lavaMat)
    core.position.set(0, 4.25, 3.38); bossGroup.add(core)

    for (const sx of [-4.5, 4.5]) {
      const shoulder = new THREE.Mesh(new THREE.DodecahedronGeometry(2.1, 0), boneMat)
      shoulder.position.set(sx, 6.2, 0.6); shoulder.castShadow = true; bossGroup.add(shoulder)
    }

    // 左前臂（雙金手環＋壓在斷橋邊緣）
    const leftArm = new THREE.Group(); leftArm.position.set(-4.4, 5.2, 1.1)
    const laMesh = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.75, 5.0), rockMat)
    laMesh.position.set(0.95, -1.25, 2.2); laMesh.rotation.set(0.32, 0.25, 0); laMesh.castShadow = true; leftArm.add(laMesh)
    const lFist = new THREE.Mesh(new THREE.DodecahedronGeometry(1.45, 0), boneMat)
    lFist.position.set(1.75, -2.15, 4.15); leftArm.add(lFist)
    for (const bz of [2.65, 3.28]) {
      const bangle = new THREE.Mesh(new THREE.TorusGeometry(1.22, 0.19, 8, 18), bangleMat)
      bangle.position.set(1.18, -1.48, bz); bangle.rotation.y = 0.25; leftArm.add(bangle)
    }
    bossGroup.add(leftArm)

    // 右砸地巨臂（雙金手環＋高舉蓄力砸橋）
    const smashArm = new THREE.Group(); smashArm.position.set(4.4, 5.3, 1.1)
    const saMesh = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.8, 5.1), rockMat)
    saMesh.position.set(-0.75, -1.15, 2.25); saMesh.rotation.set(0.28, -0.22, 0); saMesh.castShadow = true; smashArm.add(saMesh)
    const fist = new THREE.Mesh(new THREE.DodecahedronGeometry(1.58, 0), boneMat)
    fist.position.set(-1.45, -2.05, 4.35); fist.castShadow = true; smashArm.add(fist)
    const fistGlow = new THREE.Mesh(new THREE.OctahedronGeometry(0.72, 0), lavaMat)
    fistGlow.position.set(-1.45, -2.05, 4.95); smashArm.add(fistGlow)
    for (const bz of [2.65, 3.35]) {
      const bangle = new THREE.Mesh(new THREE.TorusGeometry(1.26, 0.2, 8, 18), bangleMat)
      bangle.position.set(-0.98, -1.35, bz); bangle.rotation.y = -0.22; smashArm.add(bangle)
    }
    bossGroup.add(smashArm)

    // 巨型骸骨石首＋發光裂顎＋霸王尖刺金冠
    const bHead = new THREE.Mesh(new THREE.BoxGeometry(2.9, 2.35, 2.45), boneMat)
    bHead.position.set(0, 7.9, 1.6); bHead.castShadow = true; bossGroup.add(bHead)
    const jaw = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.34, 0.48), lavaMat)
    jaw.position.set(0, 6.9, 2.75); bossGroup.add(jaw)
    for (const ex of [-0.72, 0.72]) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.3, 0.28), new THREE.MeshBasicMaterial({ color: 0xffe066 }))
      eye.position.set(ex, 8.15, 2.82); bossGroup.add(eye)
    }
    const crownBand = new THREE.Mesh(new THREE.TorusGeometry(1.52, 0.18, 6, 16), crownGoldMat)
    crownBand.rotation.x = Math.PI / 2; crownBand.position.set(0, 9.15, 1.6); bossGroup.add(crownBand)
    for (let si = 0; si < 5; si++) {
      const a = (si - 2) * 0.52
      const spH = si === 2 ? 1.55 : (si === 1 || si === 3 ? 1.2 : 0.9)
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.28, spH, 4), si === 2 ? crownGoldMat : rockMat)
      spike.position.set(Math.sin(a) * 1.42, 9.15 + spH * 0.5, 1.6 + Math.cos(a) * 1.32)
      spike.rotation.z = -a * 0.22; spike.rotation.x = 0.12
      bossGroup.add(spike)
    }

    const shieldRing = new THREE.Group(); shieldRing.position.set(0, 4.7, 1.4)
    for (let i = 0; i < 6; i++) {
      const plate = new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 0), new THREE.MeshBasicMaterial({ color: 0x7fd4ff, transparent: true, opacity: 0.62 }))
      const a = (i / 6) * Math.PI * 2; plate.position.set(Math.cos(a) * 5.8, Math.sin(a) * 0.7, Math.sin(a) * 5.8)
      shieldRing.add(plate)
    }
    shieldRing.visible = false; bossGroup.add(shieldRing)
    stageRig.add(bossGroup)

    const shockRing = new THREE.Mesh(new THREE.RingGeometry(0.85, 1.5, 32), new THREE.MeshBasicMaterial({ color: 0xff6b57, transparent: true, opacity: 0, side: THREE.DoubleSide }))
    shockRing.rotation.x = -Math.PI / 2; shockRing.position.set(0, 0.42, -2.0); stageRig.add(shockRing)

    // 3D 水晶擲骰槽＋赤道光環
    const MAX_SLOTS = 4, tokens = []
    const tkGeo = new THREE.OctahedronGeometry(0.34, 0), ringGeo = new THREE.TorusGeometry(0.48, 0.035, 6, 20)
    for (let i = 0; i < MAX_SLOTS; i++) {
      const mat = new THREE.MeshStandardMaterial({ color: 0x6c7f99, flatShading: true, roughness: 0.22, metalness: 0.32 })
      const mesh = new THREE.Mesh(tkGeo, mat)
      const haloMat = new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0 })
      const halo = new THREE.Mesh(ringGeo, haloMat); halo.rotation.x = Math.PI / 2; mesh.add(halo)
      mesh.visible = false; mesh.position.set(0, 3.0, -0.4); stageRig.add(mesh); tokens.push({ mesh, mat, haloMat })
    }

    // 粒子
    const P_N = 96, pGeo = new THREE.BufferGeometry()
    const pPos = new Float32Array(P_N * 3), pVel = new Float32Array(P_N * 3), pLife = new Float32Array(P_N)
    for (let i = 0; i < P_N; i++) pPos[i * 3 + 1] = -50
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3))
    const pMat = new THREE.PointsMaterial({ color: 0xffd166, size: 0.22, transparent: true, opacity: 0.92 })
    stageRig.add(new THREE.Points(pGeo, pMat))
    function burst(x, y, z, color, count) {
      let n = 0
      for (let i = 0; i < P_N && n < (count || 24); i++) {
        if (pLife[i] > 0) continue
        pLife[i] = 0.5 + Math.random() * 0.45
        pPos[i * 3] = x + (Math.random() - 0.5) * 2.2; pPos[i * 3 + 1] = y + (Math.random() - 0.5) * 0.8; pPos[i * 3 + 2] = z + (Math.random() - 0.5) * 1.6
        pVel[i * 3] = (Math.random() - 0.5) * 4.4; pVel[i * 3 + 1] = 2.0 + Math.random() * 3.0; pVel[i * 3 + 2] = (Math.random() - 0.5) * 2.6
        n++
      }
      if (color) pMat.color.set(color); pGeo.attributes.position.needsUpdate = true
    }

    // ── 獨立 cardScene 4 層偽 3D 景深盒閃卡手牌（零地面穿模）──
    const cardHand = new THREE.Group(); cardScene.add(cardHand)
    const backTex = new THREE.CanvasTexture(drawCardBack()); backTex.colorSpace = THREE.SRGBColorSpace; backTex.anisotropy = maxAniso
    const cardGeo = new THREE.BoxGeometry(1.16, 1.6, 0.08)
    const cardSideMat = new THREE.MeshStandardMaterial({ color: 0xe6a65c, roughness: 0.28, metalness: 0.55 })
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xf0c975, roughness: 0.24, metalness: 0.68 })
    const CardMat = THREE.MeshPhysicalMaterial || THREE.MeshStandardMaterial
    const cardBackMat = new CardMat({ map: backTex, roughness: 0.34, metalness: 0.3, clearcoat: 0.65, clearcoatRoughness: 0.22 })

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
        const core2 = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), new THREE.MeshStandardMaterial({ color: 0xffe066, emissive: 0xffa94d, emissiveIntensity: 1.15, flatShading: true }))
        core2.position.z = 0.07; eg.add(core2)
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

    const cardMeshes = [], cardHitMeshes = []
    const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    const sheenGeo = new THREE.PlaneGeometry(0.36, 1.5)
    for (let i = 0; i < CARDS.length; i++) {
      const card = CARDS[i], group = new THREE.Group()
      const hitMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 1.62), hitMat)
      hitMesh.position.z = 0.12; hitMesh.userData.cardId = card.id; group.add(hitMesh); cardHitMeshes.push(hitMesh)
      const fTex = new THREE.CanvasTexture(drawCardFront(card)); fTex.colorSpace = THREE.SRGBColorSpace; fTex.anisotropy = maxAniso
      const frontMat = new CardMat({ map: fTex, roughness: 0.28, metalness: 0.22, clearcoat: 0.78, clearcoatRoughness: 0.18 })
      const plate = new THREE.Mesh(new THREE.BoxGeometry(1.12, 1.56, 0.06), [cardSideMat, cardSideMat, cardSideMat, cardSideMat, frontMat, cardBackMat])
      plate.position.z = -0.055; group.add(plate)
      const railMat = new THREE.MeshStandardMaterial({ color: card.color, roughness: 0.26, metalness: 0.52 })
      const railTop = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.075, 0.11), railMat); railTop.position.set(0, 0.78, 0.0); group.add(railTop)
      const railBot = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.075, 0.11), railMat); railBot.position.set(0, -0.78, 0.0); group.add(railBot)
      const railL = new THREE.Mesh(new THREE.BoxGeometry(0.075, 1.63, 0.11), railMat); railL.position.set(-0.565, 0, 0.0); group.add(railL)
      const railR = new THREE.Mesh(new THREE.BoxGeometry(0.075, 1.63, 0.11), railMat); railR.position.set(0.565, 0, 0.0); group.add(railR)
      for (const sx of [-0.56, 0.56]) for (const sy of [-0.77, 0.77]) {
        const stud = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), brassMat)
        stud.position.set(sx, sy, 0.065); group.add(stud)
      }
      const rimMesh = new THREE.Mesh(new THREE.BoxGeometry(1.28, 1.72, 0.045), new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0 }))
      rimMesh.position.z = -0.09; group.add(rimMesh)
      const sheenMat = new THREE.MeshBasicMaterial({ color: 0xfff3bf, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false })
      const sheen = new THREE.Mesh(sheenGeo, sheenMat); sheen.position.set(0, 0, -0.01); sheen.rotation.z = -0.25; group.add(sheen)
      const emblem = buildCardEmblem3D(card.id); emblem.position.set(0, 0.14, 0.095); group.add(emblem)
      const slotGems = [], gemGeo = new THREE.OctahedronGeometry(0.068, 0)
      const gapX = 0.19, startX = -((card.slots - 1) * gapX) * 0.5
      for (let gIdx = 0; gIdx < card.slots; gIdx++) {
        const gm = new THREE.MeshStandardMaterial({ color: card.color, emissive: card.color, emissiveIntensity: 0.25, flatShading: true, roughness: 0.2, metalness: 0.35 })
        const gem = new THREE.Mesh(gemGeo, gm); gem.position.set(startX + gIdx * gapX, -0.34, 0.055); group.add(gem)
        slotGems.push({ mesh: gem, mat: gm })
      }
      cardHand.add(group)
      cardMeshes.push({ mesh: group, rim: rimMesh, frontMat, emblem, slotGems, sheen, sheenMat, railMat, card, idx: i })
    }

    let hoveredCardId = null, handScale = 1
    function layoutHandTargets() {
      const aspect = cardCamera.aspect || 1.6, z = -5.6
      const visH = 2 * Math.abs(z) * Math.tan((CAM_FOV * Math.PI / 180) * 0.5), visW = visH * aspect
      const maxSpan = Math.min(visW * 0.38, 2.85)
      handScale = clamp(visW / 16.5, 0.36, 0.5)
      cardHand.position.set(0, -visH * 0.405, z); cardHand.scale.setScalar(handScale)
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
      ptrX = ndc.x; ptrY = ndc.y; raycaster.setFromCamera(ndc, cardCamera)
      const hits = raycaster.intersectObjects(cardHitMeshes, false)
      hoveredCardId = hits.length > 0 ? hits[0].object.userData.cardId : null
      stageEl.style.cursor = hoveredCardId ? 'pointer' : 'default'
    }
    stageEl.addEventListener('pointermove', updatePointer)
    stageEl.addEventListener('pointerleave', () => { ptrX = 0; ptrY = 0; hoveredCardId = null; ndc.set(99, 99); stageEl.style.cursor = 'default' })
    stageEl.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button') || e.target.closest('.ftk-action-bar')) return
      updatePointer(e); if (hoveredCardId) { selectCard(hoveredCardId, true); spDolly.vel += 0.8 }
    })

    const spYaw = { pos: 0, vel: 0 }, spPitch = { pos: 0, vel: 0 }, spRoll = { pos: 0, vel: 0 }, spDolly = { pos: 0, vel: 0 }
    function stepSpring(sp, dt) { sp.vel += (-68 * sp.pos - 10.5 * sp.vel) * dt; sp.pos += sp.vel * dt }

    function resize() {
      const w = stageEl.clientWidth || 640, h = stageEl.clientHeight || 460
      renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix()
      cardCamera.aspect = w / h; cardCamera.updateProjectionMatrix(); handLayout = layoutHandTargets()
    }
    resize()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null
    if (ro) ro.observe(stageEl); else window.addEventListener('resize', resize)

    let rafId = 0, lastT = performance.now()
    const chargeEl = $('boss-charge-fill')
    function frame() {
      rafId = requestAnimationFrame(frame)
      const now = performance.now(), dt = Math.min(0.05, (now - lastT) / 1000); lastT = now
      const t = now / 1000, reduced = prefersReducedMotion(), sNow = serverNow()

      for (let i = 0; i < EMBER_N; i++) {
        ePos[i * 3 + 1] += dt * (0.48 + (i % 5) * 0.1)
        if (ePos[i * 3 + 1] > 11.2) ePos[i * 3 + 1] = 0.2
      }
      eGeo.attributes.position.needsUpdate = true
      const isRaged = !!(S && S.boss.raged)
      magmaMat.emissiveIntensity = (isRaged ? 1.35 : 0.78) + Math.sin(t * 2.4) * 0.22

      // Boss ATB 蓄力進度條（60fps 平滑推進）
      let charge = 0
      if (S && S.status === 'playing' && S.boss.attackDurationMs > 0) {
        charge = clamp((sNow - S.boss.attackStartedAt) / S.boss.attackDurationMs, 0, 1)
      }
      if (chargeEl) chargeEl.style.width = (charge * 100).toFixed(1) + '%'

      // 玩家出招動畫（1.15s 快速節奏）
      if (resolving && resolveAct) {
        const el = (now - resolveStart) / 1000
        if (el < 0.3) {
          flyingCard.visible = true; const p = el / 0.3
          flyingCard.position.set(0, 1.0 + Math.sin(p * Math.PI) * 2.2 + p * 1.4, 4.4 - p * 6.8)
          flyingCard.rotation.set(p * Math.PI * 2, p * Math.PI * 1.4, 0)
        } else { flyingCard.visible = false }
        const roll = resolveAct.roll
        if (roll && roll.slots) {
          const n = roll.slots.length, flipIdx = Math.floor((el - 0.24) / 0.14)
          if (flipIdx >= 0 && flipIdx < n && flipIdx > resolveFlipIdx) {
            resolveFlipIdx = flipIdx; const out = roll.slots[flipIdx]
            if (out === 'focus') { sfx.flipFocus(); spDolly.vel += 1.3; burst(0, 3.0, -0.4, 0xffe066, 12) }
            else if (out === 'hit') { sfx.flipHit(); spDolly.vel += 0.75 }
            else { sfx.flipMiss() }
          }
          for (let i = 0; i < MAX_SLOTS; i++) {
            const tk = tokens[i]
            if (i >= n) { tk.mesh.visible = false; continue }
            tk.mesh.visible = true
            tk.mesh.position.set((i - (n - 1) * 0.5) * 0.95, 3.0 + Math.sin(el * 6 + i) * 0.08, -0.4)
            const flipAt = 0.24 + i * 0.14
            if (el < flipAt) {
              tk.mat.color.setHex(0x6c7f99); tk.mat.emissive.setHex(0x162235); tk.mat.emissiveIntensity = 0.35
              tk.haloMat.opacity = 0; tk.mesh.rotation.y = el * 12 + i; tk.mesh.scale.setScalar(0.85)
            } else {
              const out = roll.slots[i]
              if (out === 'focus') { tk.mat.color.setHex(0xffe066); tk.mat.emissive.setHex(0xf59f00); tk.mat.emissiveIntensity = 1.25; tk.haloMat.color.setHex(0xffe066); tk.haloMat.opacity = 0.85 }
              else if (out === 'hit') { tk.mat.color.setHex(0x59d999); tk.mat.emissive.setHex(0x2b8a3e); tk.mat.emissiveIntensity = 0.95; tk.haloMat.color.setHex(0x96f2d7); tk.haloMat.opacity = 0.55 }
              else { tk.mat.color.setHex(0x3b4252); tk.mat.emissive.setHex(0x11151d); tk.mat.emissiveIntensity = 0.1; tk.haloMat.opacity = 0 }
              tk.mesh.scale.setScalar(1.0 + Math.max(0, 1 - (el - flipAt) * 5.0) * 0.5)
              tk.mesh.rotation.y = (el - flipAt) * 2.4
            }
          }
        }
        if (el >= 0.78 && !resolveClashed) {
          resolveClashed = true
          sfx.clash(); villageLunge = 1.0; spDolly.vel += 1.85
          burst(0, 3.8, -3.6, resolveAct.shieldBroken ? 0x7fd4ff : 0xffd166, 30)
          const msg = resolveAct.shieldBroken ? '破盾 -' + Math.round(resolveAct.damage)
            : (resolveAct.guarded ? '🛡️ 結界展開'
            : (resolveAct.rallied ? '🔥 戰吼鼓舞'
            : (resolveAct.staggered ? '打斷 -' + Math.round(resolveAct.damage)
            : '-' + Math.round(resolveAct.damage))))
          flashQuality(msg, resolveAct.guarded ? 'boss-q-good' : 'boss-q-perfect')
        }
        if (el >= 1.15) { resolving = false; resolveAct = null; for (const tk of tokens) tk.mesh.visible = false }
      } else { flyingCard.visible = false; for (const tk of tokens) tk.mesh.visible = false }

      villageLunge *= Math.exp(-dt * 4.8); bossLunge *= Math.exp(-dt * 4.2); slamWave *= Math.exp(-dt * 2.6); guardFlash *= Math.exp(-dt * 3.5)

      const seatCount = S ? Math.max(1, S.seatOrder.length) : 2
      for (let i = 0; i < villagers.length; i++) {
        const v = villagers[i]; v.group.visible = i < seatCount; const h = v.group.userData.home
        v.group.position.set(h.x, 0.35 + Math.sin(t * 2.8 + v.phase) * 0.04, h.z - villageLunge * 0.55)
        v.group.rotation.z = 0.08 - villageLunge * 0.18
        v.cape.rotation.z = 0.28 + Math.sin(t * 5 + v.phase) * 0.08 + villageLunge * 0.22
      }
      const guardActive = !!(S && S.partyGuardUntil && S.partyGuardUntil > sNow)
      guardDome.visible = guardActive || guardFlash > 0.04
      guardDomeMat.opacity = guardActive ? (0.24 + Math.sin(t * 6) * 0.06 + guardFlash * 0.45) : guardFlash * 0.5

      bossGroup.position.set(0, -1.9 + Math.sin(t * 1.7) * 0.18, -6.4 + bossLunge * 1.15)
      core.rotation.y = t * 1.6
      const intent = S ? S.boss.nextIntent : 'strike'
      smashArm.rotation.x = (intent === 'slam' ? -0.15 - charge * 0.85 : -0.05) + bossLunge * 1.05
      leftArm.rotation.x = (intent === 'strike' || intent === 'rage' ? -0.08 - charge * 0.65 : -0.04) + bossLunge * 0.8
      lavaMat.emissiveIntensity = isRaged ? 1.85 + Math.sin(t * 8) * 0.5 : 1.15 + charge * 0.45 + Math.sin(t * 3) * 0.2
      bossGlowLight.intensity = (isRaged ? 4.8 : 3.6) + charge * 1.6 + Math.sin(t * 2.4) * 0.4
      shieldRing.visible = !!(S && (S.boss.shieldActive || intent === 'shield'))
      shieldRing.rotation.y = t * 0.9
      shockRing.scale.setScalar(1 + (1 - slamWave) * 5.2); shockRing.material.opacity = slamWave * 0.78

      for (let i = 0; i < P_N; i++) {
        if (pLife[i] <= 0) continue
        pLife[i] -= dt
        pPos[i * 3] += pVel[i * 3] * dt; pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt; pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt
        pVel[i * 3 + 1] -= 4.2 * dt
        if (pLife[i] <= 0 || pPos[i * 3 + 1] < 0.05) { pLife[i] = 0; pPos[i * 3 + 1] = -50 }
      }
      pGeo.attributes.position.needsUpdate = true

      stepSpring(spYaw, dt); stepSpring(spPitch, dt); stepSpring(spRoll, dt); stepSpring(spDolly, dt)
      const oYaw = reduced ? 0 : Math.sin(t * 0.78) * 0.028 + ptrX * 0.04 + spYaw.pos
      const oPitch = reduced ? 0 : Math.cos(t * 0.62) * 0.014 - ptrY * 0.018 + spPitch.pos
      const oRoll = reduced ? 0 : Math.sin(t * 0.49 + 0.7) * 0.007 + spRoll.pos
      stageRig.rotation.set(oPitch, oYaw, oRoll)
      envGroup.position.set(-oYaw * 2.0, oPitch * 1.1, 0)
      camera.position.z += ((8.2 - spDolly.pos * 0.45) - camera.position.z) * Math.min(1, dt * 7)
      camera.lookAt(0, 4.15, -6.4)

      const mid = (cardMeshes.length - 1) * 0.5, me = getMe(), onCd = myCdLeftMs() > 0
      const activeFocusId = hoveredCardId || selectedCard
      for (const cm of cardMeshes) {
        const offset = cm.idx - mid
        const isSel = selectedCard === cm.card.id, isHov = hoveredCardId === cm.card.id
        const isFocusCard = !onCd && activeFocusId === cm.card.id
        const afford = !S || S.status !== 'playing' || !me || me.focus >= cm.card.cost
        const tx = offset * handLayout.spread
        const ty = onCd ? -0.65 : (isFocusCard ? 0.78 : -0.18 - Math.abs(offset) * 0.08)
        const tz = (isFocusCard ? 1.15 : cm.idx * 0.045) - Math.abs(offset) * 0.04
        const k = Math.min(1, dt * 11)
        cm.mesh.position.x += (tx - cm.mesh.position.x) * k
        cm.mesh.position.y += (ty - cm.mesh.position.y) * k
        cm.mesh.position.z += (tz - cm.mesh.position.z) * k
        const ts = isFocusCard ? 1.18 : 0.92
        cm.mesh.scale.setScalar(cm.mesh.scale.x + (ts - cm.mesh.scale.x) * k)
        cm.mesh.rotation.x += ((isHov ? -ptrY * 0.26 - 0.1 : -0.14) - cm.mesh.rotation.x) * k
        cm.mesh.rotation.y += ((isHov ? ptrX * 0.32 : -offset * 0.05) - cm.mesh.rotation.y) * k
        cm.mesh.rotation.z += ((isFocusCard ? 0 : -offset * 0.095) - cm.mesh.rotation.z) * k
        cm.emblem.position.x = isHov ? ptrX * 0.055 : 0
        cm.emblem.position.y = 0.14 + Math.sin(t * 2.6 + cm.idx) * 0.032 + (isHov ? ptrY * 0.04 : 0)
        cm.emblem.rotation.y = Math.sin(t * 1.4 + cm.idx * 1.2) * 0.35 + (isHov ? ptrX * 0.45 : 0)
        cm.sheen.position.x = (isHov ? ptrX : Math.sin(t * 0.9 + cm.idx) * 0.4) * 0.36
        cm.sheenMat.opacity = isFocusCard ? 0.2 : 0.04
        const rndCnt = cm.card.slots - (isSel ? focusAlloc : 0)
        for (let gIdx = 0; gIdx < cm.slotGems.length; gIdx++) {
          const sg = cm.slotGems[gIdx], isFocus = isSel && gIdx >= rndCnt
          if (isFocus) {
            sg.mat.color.setHex(0xffe066); sg.mat.emissive.setHex(0xf59f00); sg.mat.emissiveIntensity = 1.35
            sg.mesh.scale.setScalar(1.25); sg.mesh.rotation.y = t * 4.5 + gIdx
          } else {
            sg.mat.color.set(cm.card.color); sg.mat.emissive.set(cm.card.color); sg.mat.emissiveIntensity = isSel ? 0.45 : 0.18
            sg.mesh.scale.setScalar(1.0); sg.mesh.rotation.y = t * 1.2 + gIdx
          }
        }
        cm.rim.material.opacity = isFocusCard ? 0.78 + Math.sin(t * 6) * 0.18 : 0
        cm.frontMat.color.setHex(afford ? (onCd ? 0x9ca3af : 0xffffff) : 0x6b7280)
      }

      if (S && S.status === 'playing') renderActionBar()
      renderer.clear()
      renderer.render(scene, camera)
      renderer.clearDepth()
      renderer.render(cardScene, cardCamera)
    }

    rafId = requestAnimationFrame(frame)
    return {
      onState() {},
      onAction() { spDolly.vel += 1.4 },
      onBossEvent(ev) {
        if (!ev) return
        if (ev.blocked) {
          sfx.parry(); guardFlash = 1.0; spDolly.vel += 1.2
          burst(0, 1.4, 1.4, 0x7fd4ff, 26); flashQuality('🛡️ 完美格擋！', 'boss-q-perfect')
          setCallout('結界完美擋下霸王攻擊！', 'gold')
        } else if (ev.damage > 0) {
          sfx.slam(); slamWave = 1.0; bossLunge = 1.15; spPitch.vel += 0.48; spDolly.vel -= 3.2
          burst(0, 0.9, -2.0, 0xff6b57, 42); flashQuality('💥 -' + ev.damage + ' HP', 'boss-q-miss')
          setCallout(ev.slamHit ? '霸王震地重擊！命中下降 -20%' : '霸王橫掃命中！', 'dim')
        } else if (ev.intent === 'shield') {
          setCallout('霸王展開岩甲護盾！快用破盾重錘', 'gold')
        }
      },
      resize,
      dispose() { cancelAnimationFrame(rafId); if (ro) ro.disconnect(); stageEl.classList.remove('boss-3d-on'); renderer.dispose() },
    }
  }

  function build2d() {
    const ctx = cv.getContext('2d'); if (!ctx) return null
    function resize() {
      const w = stageEl.clientWidth || 640, h = stageEl.clientHeight || 460, dpr = Math.min(window.devicePixelRatio || 1, 2)
      cv.width = w * dpr; cv.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    let rafId = 0
    function frame() {
      rafId = requestAnimationFrame(frame)
      const w = stageEl.clientWidth || 640, h = stageEl.clientHeight || 460
      ctx.fillStyle = '#07050b'; ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = '#221e28'; ctx.beginPath()
      ctx.moveTo(w * 0.36, h * 0.5); ctx.lineTo(w * 0.64, h * 0.5); ctx.lineTo(w * 0.88, h); ctx.lineTo(w * 0.12, h)
      ctx.closePath(); ctx.fill()
      if (S && S.status === 'playing') renderActionBar()
    }
    rafId = requestAnimationFrame(frame)
    return { onState() {}, resize, dispose() { cancelAnimationFrame(rafId) } }
  }

  document.querySelectorAll('#boss-cards button[data-card]').forEach((b) => {
    b.addEventListener('click', (e) => { e.currentTarget.blur(); selectCard(b.dataset.card, true) })
  })
  const btnFm = $('boss-focus-minus'), btnFp = $('boss-focus-plus'), btnLock = $('boss-lock')
  if (btnFm) btnFm.addEventListener('click', () => { btnFm.blur(); changeFocus(-1) })
  if (btnFp) btnFp.addEventListener('click', () => { btnFp.blur(); changeFocus(1) })
  if (btnLock) btnLock.addEventListener('click', () => { btnLock.blur(); castCard() })
  document.addEventListener('keydown', (e) => {
    if (api.getCurrentTab && api.getCurrentTab() !== 'boss') return
    if (e.repeat) return
    if (/^Digit[1-5]$/.test(e.code)) { const idx = Number(e.code.slice(5)) - 1; if (CARDS[idx]) selectCard(CARDS[idx].id, false) }
    else if (e.code === 'ArrowUp' || e.code === 'ArrowRight' || e.key === '+' || e.key === '=') changeFocus(1)
    else if (e.code === 'ArrowDown' || e.code === 'ArrowLeft' || e.key === '-') changeFocus(-1)
    else if (e.code === 'Space' || e.code === 'Enter') { if (S && S.status === 'playing' && myCdLeftMs() <= 0) { e.preventDefault(); castCard() } }
  })
  const btnStart = $('boss-start')
  if (btnStart) btnStart.addEventListener('click', () => {
    btnStart.blur()
    api.post('tugboss/start').then((d) => { if (!d.ok) api.toast(d.error || '開始失敗'); else api.toast('⚔️ 開戰！看霸王蓄力即時出牌') }).catch(() => api.toast('開始失敗'))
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
  window.__BOSS_DEBUG__ = () => ({ S, myUid, selectedCard, focusAlloc, cdLeftMs: myCdLeftMs(), resolving, cardCount: CARDS.length })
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
