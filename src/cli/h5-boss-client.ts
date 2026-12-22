// Boss 對決（半即時策略動作卡牌討伐・1~4 人合作／單挑）客戶端
// 路線 A + B 融合架構（零積木硬拼、零黑底吃黑模）：
//   1. 真實雕塑 CC0 GLB 模型（mintdotgg/free-3d-models）：巫妖巨魔上半身、4 職業英雄、玄武岩柱、5 件卡牌 3D 聖物
//   2. 暮藍深淵穹頂（哥德拱門剪影＋冷灰月暈＋火山地平線）＋ 3 層體積流動迷霧（強烈反向視差）
//   3. 三階色相打光＋明亮 6 面 PMREM 柔光箱＋石橋程序化法線貼圖（moving specular relief）
//   4. 真・GLSL 內部視差景深盒卡牌：3 層光線投影符文深淵 Shader＋實體 3D 聖物 GLB 浮出框外＋即時專注晶石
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
    { id: 'steady', name: '疾風連斬', emoji: '⚔️', slots: 3, accuracy: 0.8, pullPerHit: 0.75, cooldownMs: 1800, cost: 0, color: '#4fc08d', short: '短冷卻快攻', desc: '3格高命中快攻，冷卻短', glb: 'card_steady.glb' },
    { id: 'power', name: '全力重擊', emoji: '💥', slots: 4, accuracy: 0.65, pullPerHit: 1.05, cooldownMs: 2500, cost: 0, color: '#ff6b57', short: '高爆重擊', desc: '4格高爆發重擊，配專注極強', glb: 'card_power.glb' },
    { id: 'smash', name: '破盾重錘', emoji: '🔨', slots: 3, accuracy: 0.75, pullPerHit: 0.85, cooldownMs: 2200, cost: 0, color: '#ffd166', short: '破盾＋打斷', desc: '≥2中擊碎護盾×1.5並打斷蓄力', glb: 'card_smash.glb' },
    { id: 'guard', name: '守護結界', emoji: '🛡️', slots: 3, accuracy: 0.75, pullPerHit: 0.35, cooldownMs: 2000, cost: 0, color: '#5aa9e6', short: '5.5s 格擋', desc: '≥2中展開護盾完全格擋下擊', glb: 'card_guard.glb' },
    { id: 'rally', name: '戰吼鼓舞', emoji: '🔥', slots: 4, accuracy: 0.65, pullPerHit: 0.8, cooldownMs: 2600, cost: 1, color: '#ff922b', short: '回血＋增傷', desc: '≥3中全隊回血+12、+1⚡且增傷7秒', glb: 'card_rally.glb' },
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
  let assetsLoaded = 0
  const assetsTotal = 11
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

  // ── 程序化貼圖工廠（暮藍大氣層、石橋法線、體積迷霧、卡牌銘牌）──
  function makeBossSkyCanvas() {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 512
    const g = c.getContext('2d')
    const grad = g.createLinearGradient(0, 0, 0, 512)
    grad.addColorStop(0.0, '#121024')
    grad.addColorStop(0.32, '#222042')
    grad.addColorStop(0.62, '#3a2b4d')
    grad.addColorStop(0.82, '#5c3136')
    grad.addColorStop(1.0, '#1e1628')
    g.fillStyle = grad; g.fillRect(0, 0, 1024, 512)
    // 冷灰暗月光暈
    const moon = g.createRadialGradient(512, 128, 12, 512, 128, 220)
    moon.addColorStop(0, 'rgba(220,230,255,0.48)')
    moon.addColorStop(0.28, 'rgba(150,170,220,0.18)')
    moon.addColorStop(1, 'rgba(130,145,200,0)')
    g.fillStyle = moon; g.fillRect(0, 0, 1024, 512)
    // 火山暖暉
    const volc = g.createRadialGradient(512, 430, 30, 512, 430, 420)
    volc.addColorStop(0, 'rgba(255,118,52,0.45)')
    volc.addColorStop(0.55, 'rgba(168,58,36,0.18)')
    volc.addColorStop(1, 'rgba(255,96,36,0)')
    g.fillStyle = volc; g.fillRect(0, 0, 1024, 512)
    // 遠方哥德拱門剪影（強化空間景深）
    g.fillStyle = 'rgba(18,16,32,0.52)'
    for (let i = 0; i < 7; i++) {
      const ax = i * 164 - 40
      g.fillRect(ax, 180, 34, 332)
      g.beginPath(); g.arc(ax + 82, 220, 62, Math.PI, 0); g.lineWidth = 22; g.strokeStyle = 'rgba(18,16,32,0.42)'; g.stroke()
    }
    for (let i = 0; i < 80; i++) {
      g.fillStyle = 'rgba(225,232,255,' + (0.14 + (i % 4) * 0.1).toFixed(2) + ')'
      g.beginPath(); g.arc((i * 257) % 1024, (i * 97) % 210, i % 3 === 0 ? 1.5 : 0.9, 0, Math.PI * 2); g.fill()
    }
    return c
  }

  function makeCausewayCanvases() {
    const base = document.createElement('canvas'); base.width = 512; base.height = 1024
    const emis = document.createElement('canvas'); emis.width = 512; emis.height = 1024
    const norm = document.createElement('canvas'); norm.width = 512; norm.height = 1024
    const bg = base.getContext('2d'), eg = emis.getContext('2d'), ng = norm.getContext('2d')
    bg.fillStyle = '#332d3d'; bg.fillRect(0, 0, 512, 1024)
    eg.fillStyle = '#000000'; eg.fillRect(0, 0, 512, 1024)
    ng.fillStyle = '#8080ff'; ng.fillRect(0, 0, 512, 1024)
    for (let row = 0; row < 16; row++) {
      const y = row * 64, offset = (row % 2) * 48
      for (let col = -1; col < 5; col++) {
        const x = col * 128 + offset, shade = ((row * 17 + col * 31) & 7) * 5
        bg.fillStyle = 'rgb(' + (52 + shade) + ',' + (46 + shade) + ',' + (62 + shade) + ')'
        bg.fillRect(x + 4, y + 4, 120, 56)
        bg.strokeStyle = 'rgba(18,14,24,0.85)'; bg.lineWidth = 4; bg.strokeRect(x + 2, y + 2, 124, 60)
        // 平滑倒角法線（讓石磚隨視角閃爍高光）
        ng.fillStyle = 'rgb(128,175,245)'; ng.fillRect(x + 4, y + 4, 120, 7)
        ng.fillStyle = 'rgb(128,85,245)'; ng.fillRect(x + 4, y + 53, 120, 7)
        ng.fillStyle = 'rgb(85,128,245)'; ng.fillRect(x + 4, y + 4, 7, 56)
        ng.fillStyle = 'rgb(175,128,245)'; ng.fillRect(x + 117, y + 4, 7, 56)
      }
    }
    for (let i = 0; i < 900; i++) {
      bg.fillStyle = i % 2 === 0 ? 'rgba(255,240,220,0.045)' : 'rgba(0,0,0,0.16)'
      bg.fillRect((i * 137) % 512, (i * 89) % 1024, 5, 5)
    }
    const veins = [
      [[84, 0], [128, 104], [76, 216], [144, 336], [108, 436]],
      [[416, 0], [372, 96], [432, 236], [356, 348], [404, 464]],
      [[224, 0], [252, 88], [208, 192], [268, 304]],
      [[128, 104], [224, 136], [252, 88]],
      [[372, 96], [296, 144], [252, 88]],
    ]
    for (const v of veins) {
      bg.strokeStyle = '#ff7b32'; bg.lineWidth = 7; bg.beginPath()
      eg.strokeStyle = '#ff6b22'; eg.lineWidth = 9; eg.beginPath()
      v.forEach((pt, idx) => { if (idx === 0) { bg.moveTo(pt[0], pt[1]); eg.moveTo(pt[0], pt[1]) } else { bg.lineTo(pt[0], pt[1]); eg.lineTo(pt[0], pt[1]) } })
      bg.stroke(); eg.stroke()
      eg.strokeStyle = '#ffe066'; eg.lineWidth = 3.5; eg.stroke()
    }
    const fade = eg.createLinearGradient(0, 240, 0, 560)
    fade.addColorStop(0, 'rgba(0,0,0,0)'); fade.addColorStop(1, 'rgba(0,0,0,1)')
    eg.fillStyle = fade; eg.fillRect(0, 240, 512, 784)
    return { base, emis, norm }
  }

  function makeMistCanvas(rgb) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128
    const g = c.getContext('2d')
    const r = g.createRadialGradient(128, 72, 12, 128, 72, 120)
    r.addColorStop(0, 'rgba(' + rgb + ',0.55)')
    r.addColorStop(0.5, 'rgba(' + rgb + ',0.22)')
    r.addColorStop(1, 'rgba(' + rgb + ',0)')
    g.fillStyle = r; g.fillRect(0, 0, 256, 128)
    return c
  }

  function makeShadowCanvas() {
    const c = document.createElement('canvas'); c.width = 64; c.height = 64
    const g = c.getContext('2d')
    const r = g.createRadialGradient(32, 32, 2, 32, 32, 30)
    r.addColorStop(0, 'rgba(0,0,0,0.48)'); r.addColorStop(0.55, 'rgba(0,0,0,0.18)'); r.addColorStop(1, 'rgba(0,0,0,0)')
    g.fillStyle = r; g.fillRect(0, 0, 64, 64)
    return c
  }

  // 透明卡牌銘牌覆蓋層（搭配 GLSL 視差深淵窗與實體 3D GLB 聖物）
  function drawCardOverlay(card) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 720
    const g = c.getContext('2d')
    g.clearRect(0, 0, 512, 720)
    // 上方標題帶
    const topBar = g.createLinearGradient(0, 24, 0, 126)
    topBar.addColorStop(0, 'rgba(18,14,28,0.88)'); topBar.addColorStop(1, 'rgba(18,14,28,0.4)')
    g.fillStyle = topBar; g.fillRect(28, 28, 456, 96)
    g.strokeStyle = card.color; g.lineWidth = 4; g.strokeRect(28, 28, 456, 96)
    g.fillStyle = '#fff'; g.font = 'bold 52px sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle'
    g.fillText(card.name, 48, 78)
    if (card.cost > 0) {
      g.fillStyle = '#f59f00'; g.beginPath(); g.arc(432, 76, 36, 0, Math.PI * 2); g.fill()
      g.strokeStyle = '#fff3bf'; g.lineWidth = 5; g.stroke()
      g.fillStyle = '#2b1900'; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
      g.fillText(card.cost + '⚡', 432, 78)
    }
    // 下方資訊帶
    const botBar = g.createLinearGradient(0, 520, 0, 692)
    botBar.addColorStop(0, 'rgba(18,14,28,0.35)'); botBar.addColorStop(1, 'rgba(14,10,24,0.92)')
    g.fillStyle = botBar; g.fillRect(28, 522, 456, 170)
    g.strokeStyle = card.color; g.lineWidth = 3; g.strokeRect(28, 522, 456, 170)
    g.fillStyle = '#ffd8a8'; g.font = 'bold 38px sans-serif'; g.textAlign = 'center'
    g.fillText(card.slots + '格 · ' + (card.cooldownMs / 1000).toFixed(1) + 's CD', 256, 588)
    g.fillStyle = '#f8fafc'; g.font = 'bold 36px sans-serif'; g.fillText(card.short, 256, 646)
    return c
  }

  function makePortalShader(THREE, accentHex) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTilt: { value: new THREE.Vector2(0, 0) },
        uTime: { value: 0 },
        uAccent: { value: new THREE.Color(accentHex) },
        uFocus: { value: 0 },
        uDim: { value: 1 },
      },
      vertexShader: [
        'varying vec2 vUv;',
        'void main() {',
        '  vUv = uv;',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}',
      ].join('\n'),
      fragmentShader: [
        'uniform vec2 uTilt;',
        'uniform float uTime;',
        'uniform vec3 uAccent;',
        'uniform float uFocus;',
        'uniform float uDim;',
        'varying vec2 vUv;',
        'float runeRing(vec2 p, float r, float w) {',
        '  return smoothstep(w, 0.0, abs(length(p) - r));',
        '}',
        'void main() {',
        '  vec2 p = vUv - 0.5;',
        '  p.y *= 1.38;',
        '  vec3 col = mix(vec3(0.08, 0.07, 0.14), uAccent * 0.28 + vec3(0.10, 0.08, 0.18), 1.0 - clamp(length(p) * 1.4, 0.0, 1.0));',
        '  // Layer 1 (deep recessed rune ring)',
        '  vec2 p1 = p + uTilt * 0.18;',
        '  float r1 = runeRing(p1, 0.42, 0.016) + runeRing(p1, 0.34, 0.010);',
        '  col += uAccent * r1 * (0.45 + 0.2 * sin(uTime * 2.0));',
        '  // Layer 2 (mid parallax diamond & crosshairs)',
        '  vec2 p2 = p + uTilt * 0.10;',
        '  float ang = uTime * 0.35;',
        '  mat2 rot = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));',
        '  vec2 q2 = abs(rot * p2);',
        '  float dia = smoothstep(0.014, 0.0, abs((q2.x + q2.y) - 0.30));',
        '  col += mix(uAccent, vec3(1.0, 0.92, 0.72), 0.45) * dia * 0.65;',
        '  // Layer 3 (deep volumetric glow core)',
        '  vec2 p3 = p + uTilt * 0.24;',
        '  float core = exp(-dot(p3, p3) * 14.0);',
        '  col += uAccent * core * (0.85 + uFocus * 0.45);',
        '  // Animated diagonal holographic foil sweep',
        '  float sweep = sin((vUv.x + vUv.y * 0.65) * 9.0 - uTime * 1.8 + uTilt.x * 5.0);',
        '  col += vec3(1.0, 0.95, 0.85) * smoothstep(0.86, 1.0, sweep) * (0.14 + uFocus * 0.18);',
        '  // Inner shadow-box wall vignette',
        '  float edgeX = smoothstep(0.0, 0.16, min(vUv.x, 1.0 - vUv.x));',
        '  float edgeY = smoothstep(0.0, 0.14, min(vUv.y, 1.0 - vUv.y));',
        '  float boxAo = 0.38 + 0.62 * edgeX * edgeY;',
        '  col *= boxAo * uDim;',
        '  // Crisp inner bevel rim highlight',
        '  float rim = smoothstep(0.03, 0.0, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)));',
        '  col += uAccent * rim * (0.35 + uFocus * 0.45);',
        '  gl_FragColor = vec4(col, 1.0);',
        '}',
      ].join('\n'),
    })
  }

  async function buildThree() {
    let THREE, GLTFLoader
    try {
      THREE = await import('/api/arcade/assets/three.module.js')
      const mod = await import('/api/arcade/assets/jsm/loaders/GLTFLoader.js')
      GLTFLoader = mod.GLTFLoader || mod.default
    } catch { return null }
    let renderer
    try {
      renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' })
    } catch { return null }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.24
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    renderer.autoClear = false
    const maxAniso = renderer.capabilities && renderer.capabilities.getMaxAnisotropy ? Math.min(4, renderer.capabilities.getMaxAnisotropy()) : 1

    stageEl.classList.add('boss-3d-on')
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0x141224)
    scene.fog = new THREE.FogExp2(0x181528, 0.022)

    const CAM_FOV = 62
    const cardScene = new THREE.Scene()
    const cardCamera = new THREE.PerspectiveCamera(CAM_FOV, 16 / 9, 0.1, 30)
    cardScene.add(new THREE.HemisphereLight(0xf6f8ff, 0x46345c, 1.35))
    const cardKey = new THREE.DirectionalLight(0xffe8c6, 1.9)
    cardKey.position.set(-2.5, 4.5, 6); cardScene.add(cardKey)
    const cardRim = new THREE.DirectionalLight(0x8bb8ff, 1.1)
    cardRim.position.set(3, -1, 4); cardScene.add(cardRim)

    if (THREE.PMREMGenerator) {
      try {
        const pmrem = new THREE.PMREMGenerator(renderer)
        const envScene = new THREE.Scene(); envScene.background = new THREE.Color(0x465278)
        const pGeo = new THREE.PlaneGeometry(14, 14)
        for (const p of [
          { pos: [0, 8, 0], rot: [Math.PI / 2, 0, 0], col: 0xdae6ff },
          { pos: [0, -8, 0], rot: [-Math.PI / 2, 0, 0], col: 0x3b2c44 },
          { pos: [-9, 1, 0], rot: [0, Math.PI / 2, 0], col: 0xaac4ff },
          { pos: [9, 1, 0], rot: [0, -Math.PI / 2, 0], col: 0xffb88c },
          { pos: [0, 2, 9], rot: [0, Math.PI, 0], col: 0xe6e0ff },
          { pos: [0, 2, -9], rot: [0, 0, 0], col: 0xff8a4c },
        ]) {
          const m = new THREE.Mesh(pGeo, new THREE.MeshBasicMaterial({ color: p.col, side: THREE.DoubleSide }))
          m.position.set(p.pos[0], p.pos[1], p.pos[2]); m.rotation.set(p.rot[0], p.rot[1], p.rot[2]); envScene.add(m)
        }
        scene.environment = pmrem.fromScene(envScene).texture; cardScene.environment = scene.environment; pmrem.dispose()
      } catch {}
    }

    const camera = new THREE.PerspectiveCamera(CAM_FOV, 16 / 9, 0.1, 130)
    camera.position.set(0, 2.05, 8.4); camera.lookAt(0, 3.85, -6.2); scene.add(camera)

    // 三階色相立體打光（拒絕黑底吃黑模）
    scene.add(new THREE.HemisphereLight(0xc8d8ff, 0x422a44, 1.15))
    const keyLight = new THREE.DirectionalLight(0xffe0b8, 2.25)
    keyLight.position.set(-5, 13, 10); keyLight.castShadow = true
    keyLight.shadow.mapSize.set(1024, 1024)
    keyLight.shadow.camera.left = -12; keyLight.shadow.camera.right = 12; keyLight.shadow.camera.top = 14; keyLight.shadow.camera.bottom = -12
    scene.add(keyLight)
    const rimLight = new THREE.DirectionalLight(0xff843d, 2.8)
    rimLight.position.set(0, 11, -14); scene.add(rimLight)
    const bossGlowLight = new THREE.PointLight(0xff7b2e, 4.4, 24, 1.3)
    bossGlowLight.position.set(0, 3.8, -3.5); scene.add(bossGlowLight)

    // 反向視差深淵背景層（sky dome + volumetric mist + embers）
    const envGroup = new THREE.Group(); scene.add(envGroup)
    const skyTex = new THREE.CanvasTexture(makeBossSkyCanvas()); skyTex.colorSpace = THREE.SRGBColorSpace
    envGroup.add(new THREE.Mesh(
      new THREE.SphereGeometry(56, 28, 18),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false }),
    ))
    const mistPlanes = []
    const mistDefs = [
      { z: -3.6, y: 1.5, w: 22, h: 6.5, rgb: '74,38,50', op: 0.48 },
      { z: -5.2, y: 2.3, w: 26, h: 8.5, rgb: '42,36,68', op: 0.56 },
      { z: -7.0, y: 3.1, w: 30, h: 10.5, rgb: '54,32,58', op: 0.42 },
    ]
    for (let i = 0; i < mistDefs.length; i++) {
      const md = mistDefs[i]
      const tex = new THREE.CanvasTexture(makeMistCanvas(md.rgb))
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: md.op, depthWrite: false })
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(md.w, md.h), mat)
      pl.position.set(0, md.y, md.z); envGroup.add(pl)
      mistPlanes.push({ mesh: pl, baseX: 0, phase: i * 2.1 })
    }
    const EMBER_N = 96
    const eGeo = new THREE.BufferGeometry()
    const ePos = new Float32Array(EMBER_N * 3)
    for (let i = 0; i < EMBER_N; i++) {
      ePos[i * 3] = (((i * 43) % 100) / 100 - 0.5) * 18
      ePos[i * 3 + 1] = ((i * 67) % 100 / 100) * 11
      ePos[i * 3 + 2] = -2 - ((i * 29) % 100 / 100) * 9
    }
    eGeo.setAttribute('position', new THREE.BufferAttribute(ePos, 3))
    envGroup.add(new THREE.Points(eGeo, new THREE.PointsMaterial({ color: 0xffaa44, size: 0.17, transparent: true, opacity: 0.88 })))

    const stageRig = new THREE.Group(); stageRig.position.y = 0.45; scene.add(stageRig)

    // ── Z 軸古老玄武岩石橋（含平滑法線貼圖與熔岩裂縫）──
    const cwCv = makeCausewayCanvases()
    const cwTex = new THREE.CanvasTexture(cwCv.base); cwTex.colorSpace = THREE.SRGBColorSpace; cwTex.anisotropy = maxAniso
    const cwEmisTex = new THREE.CanvasTexture(cwCv.emis); cwEmisTex.colorSpace = THREE.SRGBColorSpace
    const cwNormTex = new THREE.CanvasTexture(cwCv.norm); cwNormTex.minFilter = THREE.LinearMipmapLinearFilter; cwNormTex.magFilter = THREE.LinearFilter
    const magmaMat = new THREE.MeshStandardMaterial({
      map: cwTex, normalMap: cwNormTex, normalScale: new THREE.Vector2(0.85, 0.85),
      emissive: 0xff702b, emissiveMap: cwEmisTex, emissiveIntensity: 0.95,
      roughness: 0.62, metalness: 0.18,
    })
    const causeway = new THREE.Mesh(new THREE.BoxGeometry(7.2, 1.1, 14.2), magmaMat)
    causeway.position.set(0, -0.2, 1.8); causeway.receiveShadow = true; stageRig.add(causeway)

    const curbMat = new THREE.MeshStandardMaterial({ color: 0x3b354a, roughness: 0.68, metalness: 0.24 })
    for (const sx of [-3.75, 3.75]) {
      const curb = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.38, 14.3), curbMat)
      curb.position.set(sx, 0.42, 1.8); curb.receiveShadow = true; stageRig.add(curb)
    }

    // GLB 載入與正規化工具（防暗金屬吃光）
    const loader = new GLTFLoader()
    function normalizeGlb(root, targetHeight) {
      root.updateMatrixWorld(true)
      const box = new THREE.Box3().setFromObject(root)
      const size = new THREE.Vector3(), center = new THREE.Vector3()
      box.getSize(size); box.getCenter(center)
      const scale = targetHeight / Math.max(0.001, size.y)
      const wrap = new THREE.Group()
      root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale)
      root.scale.setScalar(scale)
      root.traverse((obj) => {
        if (!obj.isMesh) return
        obj.castShadow = true; obj.receiveShadow = true
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
        for (const m of mats) {
          if (!m) continue
          if (typeof m.metalness === 'number') m.metalness = Math.min(m.metalness, 0.42)
          if (typeof m.roughness === 'number') m.roughness = Math.max(m.roughness, 0.35)
          m.needsUpdate = true
        }
      })
      wrap.add(root)
      return wrap
    }
    function loadGlb(file) {
      return new Promise((resolve) => {
        loader.load('/api/arcade/assets/boss/' + file, (gltf) => {
          assetsLoaded++
          resolve(gltf.scene)
        }, undefined, () => {
          assetsLoaded++
          resolve(null)
        })
      })
    }

    // 玄武岩柱（真實雕塑 GLB 退至兩側外緣並壓暗色調，完整露出霸王與雙手金環）
    loadGlb('pillar_basalt.glb').then((sc) => {
      if (!sc) return
      sc.traverse((obj) => {
        if (!obj.isMesh || !obj.material) return
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
        for (const m of mats) {
          if (m && m.color) m.color.multiplyScalar(0.42)
        }
      })
      const proto = normalizeGlb(sc, 6.2)
      for (const pz of [2.4, -2.0, -5.8]) {
        for (const sx of [-6.4, 6.4]) {
          const col = proto.clone(true)
          col.position.set(sx, -0.35, pz)
          col.rotation.y = (pz * 1.3 + sx * 0.7)
          stageRig.add(col)
          const flame = new THREE.Mesh(
            new THREE.OctahedronGeometry(0.26, 0),
            new THREE.MeshBasicMaterial({ color: 0xffaa44 }),
          )
          flame.position.set(sx > 0 ? sx - 1.6 : sx + 1.6, 5.9, pz); stageRig.add(flame)
        }
      }
    })

    const shadowTex = new THREE.CanvasTexture(makeShadowCanvas())
    const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })
    const shadowGeo = new THREE.PlaneGeometry(1.55, 1.55)

    // 4 位真實雕塑 CC0 GLB 英雄
    const HERO_FILES = ['hero_knight.glb', 'hero_mage.glb', 'hero_archer.glb', 'hero_paladin.glb']
    const V_SPOTS = [{ x: -1.15, z: 1.6 }, { x: 1.15, z: 1.6 }, { x: -2.25, z: 2.4 }, { x: 2.25, z: 2.4 }]
    const villagers = []
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group()
      const sh = new THREE.Mesh(shadowGeo, shadowMat); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.02; g.add(sh)
      g.userData.home = V_SPOTS[i]
      g.position.set(V_SPOTS[i].x, 0.35, V_SPOTS[i].z)
      g.rotation.y = Math.PI + (V_SPOTS[i].x > 0 ? 0.14 : -0.14)
      stageRig.add(g)
      villagers.push({ group: g, phase: i * 1.1 })
      loadGlb(HERO_FILES[i]).then((sc) => {
        if (!sc) return
        g.add(normalizeGlb(sc, 2.05))
      })
    }

    // 守護結界半透明光罩
    const guardDomeMat = new THREE.MeshBasicMaterial({ color: 0x5aa9e6, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    const guardDome = new THREE.Mesh(new THREE.SphereGeometry(2.8, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), guardDomeMat)
    guardDome.position.set(0, 0.35, 1.8); guardDome.visible = false; stageRig.add(guardDome)

    // ── 真實雕塑 CC0 GLB 巨型霸王（僅見上半身自深淵探出）──
    const bossGroup = new THREE.Group()
    bossGroup.position.set(0, -5.2, -5.8)
    bossGroup.rotation.x = 0.12
    const bossModelSlot = new THREE.Group(); bossGroup.add(bossModelSlot)
    loadGlb('boss_lich.glb').then((sc) => {
      if (!sc) return
      const m = normalizeGlb(sc, 14.5)
      bossModelSlot.add(m)
    })

    const shieldRing = new THREE.Group(); shieldRing.position.set(0, 7.6, 0.8)
    for (let i = 0; i < 6; i++) {
      const plate = new THREE.Mesh(new THREE.OctahedronGeometry(0.85, 0), new THREE.MeshBasicMaterial({ color: 0x7fd4ff, transparent: true, opacity: 0.62 }))
      const a = (i / 6) * Math.PI * 2; plate.position.set(Math.cos(a) * 5.2, Math.sin(a) * 0.65, Math.sin(a) * 5.2)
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

    // ── 獨立 cardScene：真・GLSL 內部視差景深盒卡牌＋實體 3D CC0 GLB 聖物 ──
    const cardHand = new THREE.Group(); cardScene.add(cardHand)
    const cardGeo = new THREE.BoxGeometry(1.16, 1.6, 0.08)
    const cardSideMat = new THREE.MeshStandardMaterial({ color: 0xdca058, roughness: 0.32, metalness: 0.38 })
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xf0c975, roughness: 0.28, metalness: 0.42 })
    const cardMeshes = [], cardHitMeshes = []
    const hitMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })

    for (let i = 0; i < CARDS.length; i++) {
      const card = CARDS[i], group = new THREE.Group()
      const hitMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.18, 1.62), hitMat)
      hitMesh.position.z = 0.16; hitMesh.userData.cardId = card.id; group.add(hitMesh); cardHitMeshes.push(hitMesh)

      // 內層：GLSL 光線投影視差深淵窗
      const portalMat = makePortalShader(THREE, card.color)
      const portal = new THREE.Mesh(new THREE.PlaneGeometry(1.06, 1.48), portalMat)
      portal.position.z = -0.055; group.add(portal)

      // 實體 3D 倒角金屬外框（加厚景深盒 depth = 0.14）
      const railMat = new THREE.MeshStandardMaterial({ color: card.color, roughness: 0.28, metalness: 0.38 })
      const railTop = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 0.14), railMat); railTop.position.set(0, 0.78, 0.0); group.add(railTop)
      const railBot = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 0.14), railMat); railBot.position.set(0, -0.78, 0.0); group.add(railBot)
      const railL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.64, 0.14), railMat); railL.position.set(-0.56, 0, 0.0); group.add(railL)
      const railR = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.64, 0.14), railMat); railR.position.set(0.56, 0, 0.0); group.add(railR)
      for (const sx of [-0.56, 0.56]) for (const sy of [-0.77, 0.77]) {
        const stud = new THREE.Mesh(new THREE.OctahedronGeometry(0.06, 0), brassMat)
        stud.position.set(sx, sy, 0.075); group.add(stud)
      }

      // 透明文字銘牌覆蓋層
      const ovTex = new THREE.CanvasTexture(drawCardOverlay(card)); ovTex.colorSpace = THREE.SRGBColorSpace; ovTex.anisotropy = maxAniso
      const ovMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(1.06, 1.48),
        new THREE.MeshBasicMaterial({ map: ovTex, transparent: true, depthWrite: false }),
      )
      ovMesh.position.z = 0.05; group.add(ovMesh)

      // 選中發光外框
      const rimMesh = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.74, 0.045), new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0 }))
      rimMesh.position.z = -0.10; group.add(rimMesh)

      // 實體 3D 武器／聖物 GLB（浮出景深盒框外）
      const relicSlot = new THREE.Group(); relicSlot.position.set(0, -0.18, 0.11); group.add(relicSlot)
      loadGlb(card.glb).then((sc) => {
        if (!sc) return
        const r = normalizeGlb(sc, 0.62)
        relicSlot.add(r)
      })

      // 即時 3D 專注晶石
      const slotGems = [], gemGeo = new THREE.OctahedronGeometry(0.066, 0)
      const gapX = 0.18, startX = -((card.slots - 1) * gapX) * 0.5
      for (let gIdx = 0; gIdx < card.slots; gIdx++) {
        const gm = new THREE.MeshStandardMaterial({ color: card.color, emissive: card.color, emissiveIntensity: 0.3, flatShading: true, roughness: 0.22, metalness: 0.32 })
        const gem = new THREE.Mesh(gemGeo, gm); gem.position.set(startX + gIdx * gapX, -0.34, 0.09); group.add(gem)
        slotGems.push({ mesh: gem, mat: gm })
      }
      cardHand.add(group)
      cardMeshes.push({ mesh: group, rim: rimMesh, portalMat, relicSlot, slotGems, card, idx: i })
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

    const flyingCard = new THREE.Mesh(cardGeo, [cardSideMat, cardSideMat, cardSideMat, cardSideMat, brassMat, brassMat])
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
      for (const mp of mistPlanes) {
        mp.mesh.position.x = Math.sin(t * 0.25 + mp.phase) * 1.4
      }
      const isRaged = !!(S && S.boss.raged)
      magmaMat.emissiveIntensity = (isRaged ? 1.45 : 0.88) + Math.sin(t * 2.4) * 0.22

      let charge = 0
      if (S && S.status === 'playing' && S.boss.attackDurationMs > 0) {
        charge = clamp((sNow - S.boss.attackStartedAt) / S.boss.attackDurationMs, 0, 1)
      }
      if (chargeEl) chargeEl.style.width = (charge * 100).toFixed(1) + '%'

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
      }
      const guardActive = !!(S && S.partyGuardUntil && S.partyGuardUntil > sNow)
      guardDome.visible = guardActive || guardFlash > 0.04
      guardDomeMat.opacity = guardActive ? (0.24 + Math.sin(t * 6) * 0.06 + guardFlash * 0.45) : guardFlash * 0.5

      bossGroup.position.set(0, -5.2 + Math.sin(t * 1.55) * 0.22, -5.8 + bossLunge * 1.15)
      bossGroup.rotation.x = 0.12 + charge * 0.08 + bossLunge * 0.14
      bossGlowLight.intensity = (isRaged ? 5.2 : 4.2) + charge * 1.8 + Math.sin(t * 2.4) * 0.45
      const intent = S ? S.boss.nextIntent : 'strike'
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

      // 強化 pseudo-3d-camera-craft 錨點軌道呼吸與雙向反向視差
      stepSpring(spYaw, dt); stepSpring(spPitch, dt); stepSpring(spRoll, dt); stepSpring(spDolly, dt)
      const oYaw = reduced ? 0 : Math.sin(t * 0.78) * 0.04 + Math.sin(t * 0.34) * 0.02 + ptrX * 0.085 + spYaw.pos
      const oPitch = reduced ? 0 : Math.cos(t * 0.62) * 0.02 - ptrY * 0.048 + spPitch.pos
      const oRoll = reduced ? 0 : Math.sin(t * 0.49 + 0.7) * 0.009 + spRoll.pos
      stageRig.rotation.set(oPitch, oYaw, oRoll)
      envGroup.position.set(-oYaw * 4.0, oPitch * 2.0, 0)
      camera.position.z += ((8.4 - spDolly.pos * 0.45) - camera.position.z) * Math.min(1, dt * 7)
      camera.lookAt(0, 3.85, -6.2)

      // 緊湊疊扇＋單卡浮起放大＋GLSL 內部視差更新
      const mid = (cardMeshes.length - 1) * 0.5, me = getMe(), onCd = myCdLeftMs() > 0
      const activeFocusId = hoveredCardId || selectedCard
      for (const cm of cardMeshes) {
        const offset = cm.idx - mid
        const isSel = selectedCard === cm.card.id, isHov = hoveredCardId === cm.card.id
        const isFocusCard = !onCd && activeFocusId === cm.card.id
        const afford = !S || S.status !== 'playing' || !me || me.focus >= cm.card.cost
        const tx = offset * handLayout.spread
        const ty = onCd ? -0.68 : (isFocusCard ? 0.78 : -0.18 - Math.abs(offset) * 0.08)
        const tz = (isFocusCard ? 1.15 : cm.idx * 0.045) - Math.abs(offset) * 0.04
        const k = Math.min(1, dt * 11)
        cm.mesh.position.x += (tx - cm.mesh.position.x) * k
        cm.mesh.position.y += (ty - cm.mesh.position.y) * k
        cm.mesh.position.z += (tz - cm.mesh.position.z) * k
        const ts = isFocusCard ? 1.2 : 0.92
        cm.mesh.scale.setScalar(cm.mesh.scale.x + (ts - cm.mesh.scale.x) * k)
        cm.mesh.rotation.x += ((isHov ? -ptrY * 0.28 - 0.1 : -0.12) - cm.mesh.rotation.x) * k
        cm.mesh.rotation.y += ((isHov ? ptrX * 0.36 : -offset * 0.06) - cm.mesh.rotation.y) * k
        cm.mesh.rotation.z += ((isFocusCard ? 0 : -offset * 0.095) - cm.mesh.rotation.z) * k

        // GLSL 內部視差深淵窗
        cm.portalMat.uniforms.uTilt.value.set(
          (isHov ? ptrX : Math.sin(t * 0.8 + cm.idx) * 0.35),
          (isHov ? ptrY : Math.cos(t * 0.65 + cm.idx) * 0.25),
        )
        cm.portalMat.uniforms.uTime.value = t
        cm.portalMat.uniforms.uFocus.value = isFocusCard ? 1.0 : 0.0
        cm.portalMat.uniforms.uDim.value = afford ? (onCd ? 0.65 : 1.0) : 0.45

        // 浮出框外的真實雕塑 3D 聖物逆視差旋轉
        cm.relicSlot.position.x = isHov ? ptrX * 0.08 : 0
        cm.relicSlot.position.y = -0.18 + Math.sin(t * 2.4 + cm.idx) * 0.03 + (isHov ? ptrY * 0.06 : 0)
        cm.relicSlot.rotation.y = Math.sin(t * 1.2 + cm.idx) * 0.55 + (isHov ? ptrX * 0.75 : 0)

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
        cm.rim.material.opacity = isFocusCard ? 0.8 + Math.sin(t * 6) * 0.16 : 0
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
      ctx.fillStyle = '#141224'; ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = '#332d3d'; ctx.beginPath()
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
  window.__BOSS_DEBUG__ = () => ({ S, myUid, selectedCard, focusAlloc, cdLeftMs: myCdLeftMs(), resolving, cardCount: CARDS.length, assetsLoaded, assetsTotal })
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
