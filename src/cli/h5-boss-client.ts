// Boss 對決（半即時策略動作卡牌討伐・1~4 人合作／單挑）客戶端
// 路線 A + B 融合架構（零積木硬拼、零黑底吃黑模）：
//   1. 真實雕塑 CC0 GLB 模型（mintdotgg/free-3d-models）：巫妖巨魔上半身、4 職業英雄、玄武岩柱、5 件卡牌 3D 聖物
//   2. 暮藍深淵穹頂（哥德拱門剪影＋冷灰月暈＋火山地平線）＋ 3 層體積流動迷霧（強烈反向視差）
//   3. 三階色相打光＋明亮 6 面 PMREM 柔光箱＋石橋程序化法線貼圖（moving specular relief）
//   4. 真・GLSL 內部視差景深盒卡牌：3 層光線投影符文深淵 Shader＋實體 3D 聖物 GLB 浮出框外＋即時專注晶石
//   5. 攻防電影化演出（運鏡／頓幀／殘影／斬波）在 h5-boss-cinematics.ts；判定留在本檔且只看真實時間
// 伺服器契約見 src/cloud/tugboss.ts；卡牌常量須與 BOSS_CARDS 保持一致

import { BOSS_CINE_JS } from './h5-boss-cinematics.js'
import { BOSS_TERRAIN_JS } from './h5-boss-terrain.js'

export const BOSS_CLIENT_JS =
	BOSS_CINE_JS +
	BOSS_TERRAIN_JS +
	String.raw`(async () => {
  'use strict'
  const api = window.__ARCADE_BRIDGE__
  if (!api) return
  const $ = (id) => document.getElementById(id)
  const stageEl = $('boss-stage')
  const cv = $('boss-cv')
  if (!stageEl || !cv) return

  // ── 卡牌（與 src/cloud/tugboss.ts 的 BOSS_CARDS 鏡像）──
  const CARDS = [
    { id: 'steady', name: '疾風連斬', emoji: '⚔️', slots: 3, accuracy: 0.8, pullPerHit: 0.75, cost: 0, color: '#4fc08d', short: '普攻・可移動', desc: '普攻：免費、回1專注（完美回2），可先移動一格', glb: 'card_steady.glb' },
    { id: 'power', name: '全力重擊', emoji: '💥', slots: 4, accuracy: 0.65, pullPerHit: 1.7, cost: 2, color: '#ff6b57', short: '物攻・最痛', desc: '物攻：傷害最高，不能移動', glb: 'card_power.glb' },
    { id: 'smash', name: '破盾重錘', emoji: '🔨', slots: 3, accuracy: 0.75, pullPerHit: 1.2, cost: 2, color: '#ffd166', short: '物攻・破盾', desc: '物攻：≥2中碎盾且傷害1.5倍，不能移動', glb: 'card_smash.glb' },
    { id: 'guard', name: '守護姿態', emoji: '🛡️', slots: 3, accuracy: 0.75, pullPerHit: 0.35, cost: 1, color: '#5aa9e6', short: '技能・減傷', desc: '技能：≥2中放寬格擋、全隊減傷50%', glb: 'card_guard.glb' },
    { id: 'rally', name: '遠征戰吼', emoji: '🔥', slots: 4, accuracy: 0.65, pullPerHit: 0.8, cost: 1, color: '#ff922b', short: '技能・回血', desc: '技能：≥3中全隊回血15、+1專注、增傷2回合', glb: 'card_rally.glb' },
  ]
  const CARD_MAP = {}
  for (const c of CARDS) CARD_MAP[c.id] = c
  const INTENT_META = {
    strike: { text: '橫掃二連', cls: 'boss-intent-banner' },
    slam: { text: '⚠ 延遲重砸', cls: 'boss-intent-banner slam' },
    shield: { text: '🛡 岩甲衝擊', cls: 'boss-intent-banner shield' },
    rage: { text: '🔥 虛空三連', cls: 'boss-intent-banner rage' },
  }
  const SLAM_PENALTY = 0.2
  const TOPPLE_COST = 2
  const STAY_MULT = [1, 0.7, 0.45] // 與伺服器 BOSS_STAY_MULT 相同：同一路待越久，物攻越被看穿
  const RING_LEAD_MS = 400 // 紅圈出現得比抬手晚：快慢刀要看魔王動作，不能只看圈
  const LANE_NAMES = ['左路', '中路', '右路']
  const TERRAIN_META = {
    pillar: { icon: '🗿', name: '石柱', spent: '碎石' },
    bridge: { icon: '🌋', name: '裂橋', spent: '裂橋' },
    rune: { icon: '🔷', name: '符文陣', spent: '熄滅' },
  }
  const QTE_DURATION_MS = 1050
  const QTE_TARGET_MS = 760

  let S = null
  let myUid = ''
  let selectedCard = 'steady'
  let focusAlloc = 0
  let muted = false
  let resolving = false
  let resolveStart = 0
  let resolveCine = false
  let resolveAct = null
  let resolveFlipIdx = -1
  let resolveClashed = false
  let lastActionSeq = 0
  let lastDefenseSeq = 0
  let guardFlash = 0
  let plannedLane = null // 選好但還沒出手的換位
  let sentLane = null // 已送出、等伺服器確認的站位
  let castInFlight = false
  let qteActive = null
  let defSession = null
  let assetsLoaded = 0
  const assetsTotal = 11
  let stage3d = null
  let ctx2d = null
  let serverOffsetMs = 0
  let shownBossHp = null
  let resultHold = false
  let resultTimer = 0
  let gateTimer = 0
  let defendedTurn = 0 // 已送出防守回報的回合：等伺服器確認期間，隊友的廣播不可重開防守

  // ── 時間來源：平時就是 performance.now()；開發除錯可切成手動時鐘逐格截圖 ──
  let manualNow = null
  function nowMs() { return manualNow === null ? performance.now() : manualNow }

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
    gleam() { tone(2300, 0.09, 0.07, 'triangle', 3100) },
    crumble() { tone(120, 0.4, 0.2, 'sawtooth', 48); tone(210, 0.22, 0.12, 'triangle', 70, 0.05) },
    collapse() { tone(70, 1.1, 0.26, 'sawtooth', 28); tone(110, 0.7, 0.16, 'triangle', 34, 0.12) },
    select() { tone(600, 0.05, 0.08, 'triangle', 740) },
    focus(up) { tone(up ? 840 : 520, 0.06, 0.09, 'sine', up ? 1080 : 420) },
    launch() { tone(300, 0.14, 0.12, 'sawtooth', 760) },
    flipFocus() { tone(1046, 0.12, 0.15, 'sine', 1568); tone(1318, 0.14, 0.09, 'triangle', null, 0.025) },
    flipHit() { tone(784, 0.1, 0.12, 'triangle', 988) },
    flipMiss() { tone(155, 0.13, 0.11, 'sawtooth', 92) },
    parry() { tone(740, 0.1, 0.18, 'triangle', 1480); tone(1180, 0.18, 0.14, 'sine', 1760, 0.03) },
    dodge() { tone(420, 0.14, 0.11, 'sine', 180) },
    windup() { tone(520, 0.12, 0.09, 'triangle', 880) },
    slam() { tone(85, 0.45, 0.25, 'sawtooth', 36); tone(58, 0.55, 0.18, 'sine', 28, 0.05) },
    clash() { tone(140, 0.2, 0.17, 'sawtooth', 62); tone(260, 0.14, 0.1, 'triangle', 100, 0.02) },
    slash() { tone(1900, 0.16, 0.09, 'sawtooth', 260); tone(3200, 0.1, 0.05, 'triangle', 900, 0.01) },
    beam() { tone(1250, 0.3, 0.1, 'sawtooth', 320); tone(2100, 0.24, 0.06, 'sine', 640, 0.02) },
    counter() { tone(70, 0.7, 0.16, 'sine', 210); tone(140, 0.62, 0.08, 'sawtooth', 560, 0.1) },
    win() { [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, 0.22, 0.16, 'triangle', null, i * 0.1)) },
    lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.24, 0.13, 'sine', null, i * 0.12)) },
  }

  // ── 電影化演出佇列（時間軸與規則見 h5-boss-cinematics.ts）──
  const director = BossCine.createDirector({
    reduced: () => reducedMotion(),
    onImpact(p, act) {
      if (p) {
        if (stage3d) stage3d.cine.onImpact(p)
        if (p.style === 'shove' && stage3d) stage3d.terrain.topple()
        if (p.style === 'ranged') sfx.beam(); else if (p.style === 'melee') sfx.slash()
        if (p.grade !== 'miss') sfx.clash()
      }
      if (act) syncBossHp()
    },
    onCounterStart() {
      sfx.counter()
      flashQuality('⚡ 完美反擊！', 'boss-q-perfect')
      setCallout('全段完美格擋！全員反擊', 'gold')
    },
    onCounterHit() {
      if (stage3d) stage3d.cine.onCounterHit()
      sfx.slash(); sfx.slam()
      if (api.haptic) api.haptic(60, 0.7, 0.5)
      if (S && S.lastDefense && S.lastDefense.counterTriggered) flashQuality('反擊 -' + S.lastDefense.counterDamage, 'boss-q-perfect')
      syncBossHp()
    },
    onIdle() { renderHud() },
  })
  /** 血條等畫面真的打到才扣 */
  function syncBossHp() {
    if (!S || director.pendingImpact()) return
    shownBossHp = S.boss.hp; renderBossHp()
  }
  function renderBossHp() {
    if (!S) return
    const hp = shownBossHp === null ? S.boss.hp : shownBossHp, fill = $('boss-hp-fill'), txt = $('boss-hp-txt')
    if (fill) fill.style.width = clamp((hp / S.boss.maxHp) * 100, 0, 100) + '%'
    if (txt) txt.textContent = Math.ceil(hp) + '/' + S.boss.maxHp
  }
  function reducedMotion() { return prefersReducedMotion() || !!(api.reducedMotion && api.reducedMotion()) }
  function seatOf(uid) { return S && S.seatOrder ? Math.max(0, S.seatOrder.indexOf(uid)) : 0 }
  function hideQteUi() {
    const qw = $('boss-qte-wrap'), db = $('boss-defend-bar')
    if (qw) qw.className = 'boss-qte-wrap'
    if (db) db.className = 'boss-defend-bar'
  }
  function cancelCinematics() {
    director.cancelAll(); clearTimeout(gateTimer); clearTimeout(resultTimer)
    resultHold = false; shownBossHp = null; defendedTurn = 0; resolving = false; resolveAct = null
    qteActive = null; defSession = null; castInFlight = false
    plannedLane = null; sentLane = null
    hideQteUi()
    if (stage3d) stage3d.cine.cancel()
  }
  /** 霸王回合到了：等進攻演完（最多 3 秒）才開始防守計時 */
  function myPending() { return S && S.pendingHits ? S.pendingHits[myUid] || null : null }
  function pollDefenseGate() {
    const key = director.gateKey()
    if (key === null) return
    const valid = S && S.status === 'playing' && S.phase === 'boss_turn' && S.bossPattern && key === S.turnNo && defendedTurn !== S.turnNo
      && !defSession && myPending() && !(S.defendedUids && S.defendedUids.includes(myUid))
    if (!valid) { director.clearGate(); clearTimeout(gateTimer); return }
    if (!director.pollGate(nowMs())) return
    clearTimeout(gateTimer)
    syncBossHp(); startBossDefenseSession(S.bossPattern); renderHud()
  }
  /** 勝負已定：等最後一段演出收尾才蓋上結算面板 */
  function releaseResult() {
    if (!resultHold) return
    resultHold = false; clearTimeout(resultTimer)
    director.fastForward(); shownBossHp = null
    if (S && S.status === 'finished') { if (S.winner === 'village') sfx.win(); else sfx.lose() }
    renderHud()
  }

  // ── 站位 ──
  function terrainAt(lane) { return S && S.terrain ? S.terrain[lane] || null : null }
  function laneOpen(lane) { const t = terrainAt(lane); return !!t && t.state !== 'collapsed' }
  function canReach(from, to) {
    const open = [0, 1, 2].filter(laneOpen), a = open.indexOf(from), b = open.indexOf(to)
    return a >= 0 && b >= 0 && Math.abs(a - b) === 1
  }
  function planMove(lane) {
    const me = getMe(); if (!me || !isMyTurnReady()) return
    if (lane === me.lane || lane === plannedLane) { plannedLane = null; sfx.select(); renderHud(); return }
    if (!canReach(me.lane, lane)) { setCallout(laneOpen(lane) ? '一次只能移動一格' : LANE_NAMES[lane] + '已坍塌', 'dim'); return }
    plannedLane = lane; selectedCard = 'steady'; clampFocusAlloc()
    setCallout('移到' + LANE_NAMES[lane] + '後普攻', 'gold'); sfx.select(); renderHud()
  }
  function planStep(dir) {
    const me = getMe(); if (!me) return
    const open = [0, 1, 2].filter(laneOpen), next = open[open.indexOf(plannedLane === null ? me.lane : plannedLane) + dir]
    if (next !== undefined) planMove(next)
  }
  function canTopple() {
    const me = getMe(), t = me && terrainAt(me.lane)
    return !!t && t.id === 'pillar' && t.state === 'intact' && me.focus >= TOPPLE_COST && isMyTurnReady()
  }
  function downedMate() { return S && S.seatOrder ? S.seatOrder.find((u) => u !== myUid && S.players[u] && S.players[u].downed) || null : null }
  function startTopple() { if (canTopple()) { plannedLane = null; startAttackQte('topple') } }
  function startRescue() {
    const mate = downedMate(); if (!mate || !isMyTurnReady()) return
    castInFlight = true; sendBossPayload({ kind: 'rescue', target: mate })
    setTimeout(() => { castInFlight = false; renderActionBar() }, 600); renderActionBar()
  }
  /** 每個座位的陣位；自己已出手但伺服器還沒確認時，以送出的站位為準 */
  function laneGoals() {
    if (!S) return []
    const at = (u) => (u === myUid && sentLane !== null ? sentLane : S.players[u] ? S.players[u].lane : 1)
    return S.seatOrder.map((u) => {
      const mates = S.seatOrder.filter((x) => at(x) === at(u)), p = S.players[u]
      return Object.assign(BossCine.laneSpot(at(u), mates.indexOf(u), mates.length), { downed: !!(p && p.downed) })
    })
  }
  function homeOf(seat) { const h = stage3d && stage3d.homes()[seat]; return h ? { x: h.x, z: h.z } : null }

  function getMe() { return S && S.players ? S.players[myUid] || null : null }
  function isMyTurnReady() {
    if (!S || S.status !== 'playing' || S.phase !== 'player_turn' || !getMe() || getMe().downed) return false
    // 上一段出招還在演（含等待伺服器確認）時不可再開一段
    if (director.counter() || director.own()) return false
    return !(S.actedUids && S.actedUids.includes(myUid)) && !castInFlight && !qteActive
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

  function selectCard(cardId, allowCastIfSame) {
    if (!CARD_MAP[cardId] || qteActive || defSession) return
    const me = getMe(), meta = CARD_MAP[cardId]
    if (S && S.status === 'playing' && me && me.focus < meta.cost) {
      setCallout('⚡ AP 不足，需要 ' + meta.cost + ' 點「' + meta.name + '」', 'dim')
      return
    }
    if (allowCastIfSame && selectedCard === cardId && isMyTurnReady()) {
      startAttackQte()
      return
    }
    if (cardId !== 'steady' && plannedLane !== null) { plannedLane = null; setCallout('只有普攻能移動，已取消換位', 'dim') }
    selectedCard = cardId; clampFocusAlloc(); sfx.select(); renderHud()
  }
  function changeFocus(delta) {
    if (qteActive || defSession) return
    const next = clamp(focusAlloc + delta, 0, maxAllocFor(selectedCard))
    if (next !== focusAlloc) { focusAlloc = next; sfx.focus(delta > 0); renderActionBar() }
  }
  function sendBossPayload(payload) {
    if (api.sendWs && api.isWsOpen && api.isWsOpen()) {
      api.sendWs('tugboss/beat', payload)
    } else if (api.post) {
      api.post('tugboss/beat', payload).then((d) => {
        if (d && d.serverNow) serverOffsetMs = d.serverNow - Date.now()
        if (d && d.tugBoss) applyState(d.tugBoss)
      }).catch(() => { castInFlight = false; renderActionBar() })
    }
  }
  function startAttackQte(special) {
    if (!isMyTurnReady()) return
    const me = getMe(), meta = CARD_MAP[selectedCard] || CARDS[0]
    if (!special && me.focus < meta.cost) { selectedCard = 'steady'; focusAlloc = 0 }
    clampFocusAlloc()
    const act = special || selectedCard, seat = seatOf(myUid), from = homeOf(seat)
    const move = act === 'steady' && plannedLane !== null && canReach(me.lane, plannedLane) ? plannedLane : null
    qteActive = { card: act, focus: special ? 0 : focusAlloc, move, startedAt: nowMs() }
    plannedLane = null
    if (move !== null) sentLane = move
    director.beginOwn(seat, act, move !== null ? from : null)
    if (stage3d) stage3d.cine.setHomes(laneGoals())
    const co = $('boss-callout'); if (co) co.className = 'boss-callout'
    sfx.launch()
    const qw = $('boss-qte-wrap'), ql = $('boss-qte-lbl')
    if (qw) qw.className = 'boss-qte-wrap show'
    if (ql) ql.textContent = '⚡ 空白鍵 / 點擊！'
    renderActionBar()
  }
  function finishAttackQte(grade) {
    if (!qteActive) return
    const payload = qteActive.card === 'topple' ? { kind: 'topple', qte: grade } : { kind: 'attack', card: qteActive.card, focus: qteActive.focus, qte: grade }
    if (qteActive.move !== null) payload.move = qteActive.move
    qteActive = null
    castInFlight = true
    director.impactOwn(grade)
    const qw = $('boss-qte-wrap')
    if (qw) qw.className = 'boss-qte-wrap'
    if (grade === 'perfect') { sfx.flipFocus(); flashQuality('PERFECT! ×1.45', 'boss-q-perfect') }
    else if (grade === 'good') { sfx.flipHit(); flashQuality('GOOD!', 'boss-q-good') }
    else { sfx.flipMiss(); flashQuality('MISS ×0.65', 'boss-q-miss') }
    if (api.haptic) api.haptic(grade === 'perfect' ? 28 : 14, 0.35, 0.2)
    sendBossPayload(payload)
    setTimeout(() => { castInFlight = false; renderActionBar() }, 350)
    renderActionBar()
  }
  function triggerAttackQteInput() {
    if (!qteActive) return false
    const el = nowMs() - qteActive.startedAt
    const diff = Math.abs(el - QTE_TARGET_MS)
    const grade = diff <= 115 ? 'perfect' : (diff <= 230 ? 'good' : 'miss')
    finishAttackQte(grade)
    return true
  }
  function startBossDefenseSession(pat) {
    const mine = myPending()
    if (!pat || !mine || !mine.hits.length) return
    const all = pat.hitOffsetsMs
    defSession = {
      pat, hits: mine.hits, all,
      skip: all.length - mine.hits.length, // 前幾段不是打我的（石柱擋下或砸在別路）
      covered: mine.covered, aftershock: mine.aftershock, lane: S.strikeLane,
      bonus: S.partyGuardTurns > 0 ? 45 : 0,
      startedAt: nowMs(), inputs: [], lastInputAt: -9999,
      results: mine.hits.map(() => null), leads: mine.hits.map(() => 0),
      warned: all.map(() => false), gleamed: all.map(() => false), landed: all.map(() => false), feinted: false, sent: false,
    }
    const bar = $('boss-defend-bar')
    if (bar) bar.className = 'boss-defend-bar show'
    renderHitPips()
    const where = LANE_NAMES[defSession.lane]
    setCallout(mine.aftershock ? '砸向' + where + '！你只要擋一段餘波' : mine.covered ? '砸向' + where + '！石柱替你擋下第一刀' : '⚠ ' + pat.name + '砸向' + where + '！看刀光格擋', mine.aftershock ? 'dim' : 'gold')
  }
  function renderHitPips() {
    const el = $('boss-hit-pips'); if (!el || !defSession) return
    let html = ''
    for (let i = 0; i < defSession.results.length; i++) {
      const r = defSession.results[i]
      if (r === 'parry') html += '<span class="boss-hit-pip parry">★</span>'
      else if (r === 'dodge') html += '<span class="boss-hit-pip dodge">✓</span>'
      else if (r === 'hit') html += '<span class="boss-hit-pip hit">✕</span>'
      else html += '<span class="boss-hit-pip">◯</span>'
    }
    el.innerHTML = html
  }
  /** 依到目前為止的按鍵重算判定（與伺服器同一份規則），新結算的段才播回饋 */
  function evalDefense(el) {
    const ds = defSession, r = BossCine.judge(ds.hits, ds.inputs, ds.bonus, el)
    let changed = false
    for (let i = 0; i < ds.hits.length; i++) {
      if (r.results[i] === null || ds.results[i] !== null) continue
      ds.results[i] = r.results[i]; ds.leads[i] = r.leads[i]; changed = true
      if (r.results[i] === 'parry') {
        sfx.parry(); if (ds.bonus) guardFlash = 0.35
        flashQuality('🛡️ 格擋！', 'boss-q-perfect')
        director.clock.freeze(BossCine.T.PARRY_FREEZE)
        if (stage3d) stage3d.cine.onParry()
      } else if (r.results[i] === 'dodge') {
        sfx.dodge(); if (stage3d) stage3d.cine.onDodge(i % 2 === 0 ? 1 : -1)
        flashQuality('💨 閃避！', 'boss-q-good')
      } else {
        sfx.slam(); if (stage3d) stage3d.cine.onHit()
        flashQuality(r.leads[i] > 0 ? '💥 太早了！' : '💥 命中受擊', 'boss-q-miss')
      }
    }
    if (changed) renderHitPips()
  }
  function triggerDefenseInput(mode) {
    if (!defSession || defSession.sent) return false
    const at = nowMs() - defSession.startedAt
    if (at - defSession.lastInputAt < BossCine.J.COOLDOWN) return true
    defSession.lastInputAt = at
    defSession.inputs.push({ at, mode })
    evalDefense(at)
    return true
  }
  function finishBossDefense() {
    if (!defSession || defSession.sent) return
    defSession.sent = true
    defendedTurn = S ? S.turnNo : 0
    const ds = defSession, full = !ds.covered && !ds.aftershock && ds.results.every((x) => x === 'parry')
    const qw = $('boss-qte-wrap'), bar = $('boss-defend-bar')
    if (qw) qw.className = 'boss-qte-wrap'
    if (bar) bar.className = 'boss-defend-bar'
    // 反擊演出由伺服器的 counterTriggered 觸發，全隊同看；這裡只提示
    if (full) setCallout('全段完美格擋！' + (S && S.seatOrder.length > 1 ? '等待隊友收招…' : ''), 'gold')
    sendBossPayload({ kind: 'defend', inputs: ds.inputs })
    defSession = null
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
    const me = getMe(), playing = S && S.status === 'playing' && S.phase === 'player_turn' && !!me
    document.querySelectorAll('#boss-cards button[data-card]').forEach((b) => {
      const meta = CARD_MAP[b.dataset.card]; if (!meta) return
      b.disabled = playing && !(me && me.focus >= meta.cost && isMyTurnReady())
      b.style.borderColor = selectedCard === meta.id ? '#ffd166' : ''
      b.style.boxShadow = selectedCard === meta.id ? '0 0 12px rgba(255,209,102,.45)' : ''
    })
  }
  function renderActionBar() {
    const meta = CARD_MAP[selectedCard] || CARDS[0], me = getMe()
    const bar = $('boss-action-bar'), hint = $('boss-sel-hint')
    renderLanes()
    const inBossTurn = S && S.status === 'playing' && S.phase === 'boss_turn'
    // 演出中收起出牌列；QTE 期間保留「點擊判定」按鈕
    const staging = !qteActive && (director.own() || director.counter() || (S && S.status === 'finished'))
    if (bar) bar.style.display = inBossTurn || staging ? 'none' : 'flex'
    if (hint) {
      hint.style.display = inBossTurn || staging || qteActive ? 'none' : ''
      const debuff = me && me.debuffTurns > 0
      hint.textContent = meta.name + ' · 命中 ' + Math.round(effectiveAcc(meta) * 100) + '% · ' + meta.desc + (debuff ? '（減命中）' : '')
    }
    const ready = isMyTurnReady()
    const avail = me ? Math.max(0, me.focus - meta.cost) : 0
    const fl = $('boss-focus-lbl'), fm = $('boss-focus-minus'), fp = $('boss-focus-plus')
    if (fl) fl.textContent = '⚡ ' + focusAlloc + '/' + avail
    if (fm) fm.disabled = !ready || focusAlloc <= 0
    if (fp) fp.disabled = !ready || focusAlloc >= maxAllocFor(selectedCard)
    const lb = $('boss-lock')
    if (lb) {
      if (!S || S.status !== 'playing') { lb.disabled = true; lb.textContent = S && S.status === 'finished' ? '結束' : '等待開戰' }
      else if (qteActive) { lb.disabled = false; lb.textContent = '⚡ 點擊判定' }
      else if (!me) { lb.disabled = true; lb.textContent = '觀戰中' }
      else if (me.downed) { lb.disabled = true; lb.textContent = '倒地中' }
      else if (!ready) { lb.disabled = true; lb.textContent = S.seatOrder.length > 1 ? '等待隊友…' : '稍候…' }
      else { lb.disabled = false; lb.textContent = plannedLane !== null ? '👣 移動＋普攻' : '⚔️ 出擊' }
    }
  }
  let lanesKey = ''
  function renderLanes() {
    const box = $('boss-lanes'); if (!box) return
    const me = getMe(), choosing = !!(S && S.status === 'playing' && S.phase === 'player_turn' && me && !me.downed && !qteActive && !director.own() && !director.counter())
    const mate = choosing ? downedMate() : null, top = canTopple()
    const key = choosing ? JSON.stringify([S.terrain, S.candidates, me.lane, me.stay, plannedLane, top, mate, isMyTurnReady()]) : ''
    if (key === lanesKey) return
    lanesKey = key
    box.style.display = choosing ? 'flex' : 'none'; $('boss-lane-acts').style.display = choosing ? 'flex' : 'none'
    if (!choosing) return
    for (let i = 0; i < 3; i++) {
      const b = $('boss-lane-' + i), t = S.terrain[i], m = TERRAIN_META[t.id], gone = t.state === 'collapsed', here = me.lane === i
      const danger = S.candidates.includes(i)
      b.className = 'boss-lane' + (danger ? ' danger' : '') + (here ? ' here' : '') + (plannedLane === i ? ' plan' : '')
      b.disabled = gone || (!here && !canReach(me.lane, i))
      b.innerHTML = '<b>' + (gone ? '🕳️ 坍塌' : t.state === 'intact' ? m.icon + ' ' + m.name : m.spent) + '</b><span>' + (here ? '你在這' + (me.stay > 0 ? '・物攻' + Math.round(STAY_MULT[Math.min(2, me.stay)] * 100) + '%' : '') : plannedLane === i ? '要去這' : LANE_NAMES[i]) + (danger ? '・⚠可能' : '') + '</span>'
    }
    const tb = $('boss-topple'), rb = $('boss-rescue')
    tb.style.display = top ? '' : 'none'; rb.style.display = mate ? '' : 'none'
    if (mate) rb.textContent = '🤝 救起 ' + S.players[mate].name + ' [F]'
  }
  function renderHud() {
    if (!S) return
    const st = $('boss-st')
    if (st) {
      if (S.status === 'lobby') st.textContent = '🐲 Boss 對決（33 號遠征隊式・1~4 人）・' + (S.seatOrder.length <= 1 ? '單人即可挑戰！按「開始討伐」迎戰霸王' : '隊友就緒（' + S.seatOrder.length + ' 人）！按「開始討伐」迎戰')
      else if (S.status === 'playing' && !getMe()) st.textContent = '👀 討伐進行中，你在觀戰；這場結束後會自動加入'
      else if (S.status === 'playing' && S.phase === 'boss_turn') st.textContent = '⚠ 霸王進攻！刀光一閃再按 [Space 格擋] 或 [D / Shift 閃避]，沒有刀光的是假動作'
      else if (S.status === 'playing') st.textContent = (S.stuckTurns > 0 ? '⛓️ 霸王卡在斷橋裡，這回合不會攻擊。全力輸出！' : '⚔️ 霸王會砸發紅光的其中一路。同一路待越久物攻越弱，用普攻換位就恢復')
      else if (S.winner === 'village') st.textContent = '🏆 討伐成功！遠征隊擊潰了深淵霸王'
      else st.textContent = '💀 討伐失敗…隊伍全滅'
    }
    const rl = $('boss-round-lbl')
    if (rl) {
      rl.textContent = S.status === 'playing'
        ? '第 ' + S.turnNo + ' 回合 · ' + (S.phase === 'boss_turn' ? '⚠ 敵方進攻' : '我方行動')
        : (S.status === 'finished' ? '結算' : '大廳')
    }
    renderBossHp()
    const pFill = $('boss-party-hp-fill'), pTxt = $('boss-party-hp-txt')
    const pMe = getMe(), pMax = pMe ? pMe.maxHp : S.partyMaxHp || 100, pHp = pMe ? pMe.hp : S.partyHp
    if (pFill) pFill.style.width = clamp((pHp / pMax) * 100, 0, 100) + '%'
    if (pTxt) pTxt.textContent = Math.ceil(pHp) + '/' + pMax
    const intentEl = $('boss-intent')
    if (intentEl) {
      if (S.phase === 'boss_turn' && S.bossPattern) {
        intentEl.textContent = '⚠ ' + S.bossPattern.name
        intentEl.className = 'boss-intent-banner slam'
      } else if (S.stuckTurns > 0) {
        intentEl.textContent = '⛓️ 卡住了'; intentEl.className = 'boss-intent-banner shield'
      } else {
        const im = INTENT_META[S.boss.nextIntent] || INTENT_META.strike
        intentEl.textContent = im.text; intentEl.className = im.cls
      }
    }
    const ab = $('boss-ability')
    if (ab) {
      if (S.partyGuardTurns > 0) { ab.textContent = '🛡️ 守護姿態'; ab.className = 'boss-ability show shield' }
      else if (S.partyBuffTurns > 0) { ab.textContent = '🔥 戰吼增傷'; ab.className = 'boss-ability show rage' }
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
      sk.textContent = me && me.debuffTurns > 0 ? '😵 震地減命中 -20%' : (me ? '🛡️ 格擋 ' + (me.totalParries || 0) + ' · 🎯 ' + me.totalHits + '/' + me.totalSlots : '')
    }
    const teamEl = $('boss-team')
    if (teamEl) {
      let html = ''
      for (const uid of S.seatOrder) {
        const p = S.players[uid]; if (!p) continue
        html += '<span class="boss-mate' + (uid === myUid ? ' me' : '') + (p.debuffTurns > 0 ? ' stunned' : '') + '">'
          + esc(p.name) + (uid === myUid ? '（你）' : '') + ' <span class="boss-mate-e">' + (p.downed ? '倒地' : '❤️ ' + p.hp) + ' · AP ' + p.focus + '</span></span>'
      }
      teamEl.innerHTML = html
    }
    const res = $('boss-result')
    if (res) {
      if (S.status === 'finished' && !resultHold) {
        const win = S.winner === 'village'
        let html = '<div class="boss-res-card"><div class="boss-res-title">' + (win ? '🏆 討伐成功！' : '💀 討伐失敗') + '</div>'
        html += '<div class="boss-res-score">第 ' + S.turnNo + ' 回合・隊伍 HP ' + Math.ceil(S.partyHp) + '/' + S.partyMaxHp + '</div>'
        for (const uid of S.seatOrder) {
          const p = S.players[uid]
          if (p) html += '<div class="boss-res-row">' + esc(p.name) + '：格擋 ' + (p.totalParries || 0) + ' 次・命中 ' + p.totalHits + '/' + p.totalSlots + '</div>'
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
    if (S.status !== 'playing' && !S.players[myUid] && S.seatOrder.length < 4) {
      joinInFlight = true; api.post('tugboss/join').catch(() => {}).then(() => { joinInFlight = false })
    }
  }
  /** 進行中（含剛分出勝負的那一包）的新出招／防守結果 → 演出與閘門 */
  function applyCombat(prevBossHp) {
    const act = S.lastAction, df = S.lastDefense, ended = S.status === 'finished'
    const newAct = act && act.seq > lastActionSeq, newDef = df && df.seq > lastDefenseSeq
    const mine = newAct && act.uid === myUid
    // 我的 QTE 還開著，但伺服器已代打、換階段或分出勝負
    if (qteActive && (mine || ended || S.phase !== 'player_turn')) {
      qteActive = null; hideQteUi()
      sentLane = null
      if (!mine) director.abortOwn()
    }
    if (defSession && (ended || S.phase === 'player_turn')) { defSession = null; hideQteUi() }
    if (shownBossHp === null) shownBossHp = prevBossHp
    if (newDef) {
      lastDefenseSeq = df.seq
      if (df.counterTriggered) director.startCounter()
      const mineDmg = (df.damageBy && df.damageBy[myUid]) || 0
      if (df.collapsed) setCallout('裂橋坍塌！霸王卡住，下回合無法攻擊', 'gold')
      else if (!df.counterTriggered && mineDmg > 0) setCallout('受到 ' + mineDmg + ' 傷害！' + (ended ? '' : '輪到我方回合'), 'dim')
      if (df.collapsed && stage3d) stage3d.cine.onRubble(true)
    }
    if (newAct) {
      lastActionSeq = act.seq
      if (mine) {
        castInFlight = false; focusAlloc = 0
        const me = getMe()
        if (me && me.focus < (CARD_MAP[selectedCard] || CARDS[0]).cost) selectedCard = 'steady'
      }
      resolving = true; resolveStart = director.clock.vis; resolveAct = act; resolveFlipIdx = -1; resolveClashed = false
      resolveCine = director.enabled
      if (mine) sentLane = null
      director.action(act, seatOf(act.uid), mine, act.fromLane !== act.lane ? homeOf(seatOf(act.uid)) : null)
    }
    if (!director.pendingImpact()) shownBossHp = null
    if (ended) {
      castInFlight = false; director.clearGate(); clearTimeout(gateTimer)
      if (!resultHold) {
        const least = director.enabled ? 700 : 0
        resultHold = { until: nowMs() + least }
        resultTimer = setTimeout(releaseResult, director.enabled ? 4600 : 0)
      }
    } else if (S.phase === 'boss_turn' && S.bossPattern && !defSession && defendedTurn !== S.turnNo && myPending() && !(S.defendedUids && S.defendedUids.includes(myUid))) {
      if (director.gateKey() !== S.turnNo) {
        director.armGate(S.turnNo, nowMs())
        clearTimeout(gateTimer); gateTimer = setTimeout(pollDefenseGate, director.enabled ? BossCine.T.DEFENSE_CAP + 20 : 0)
      }
    } else director.clearGate()
  }
  function applyState(s) {
    if (!s) return
    const prevStatus = S ? S.status : null
    const prevBossHp = S ? S.boss.hp : null
    S = s; ensureJoin()
    if (S.status === 'playing' && prevStatus !== 'playing') {
      cancelCinematics()
      focusAlloc = 0; selectedCard = 'steady'
      lastActionSeq = S.actionSeq || 0
      lastDefenseSeq = S.defenseSeq || 0
      setCallout('霸王自深淵現身！從容選牌後按出擊', 'gold')
      if (S.phase === 'boss_turn') { director.armGate(S.turnNo, nowMs()); gateTimer = setTimeout(pollDefenseGate, 50) }
    } else if (S.status === 'playing' || (S.status === 'finished' && prevStatus === 'playing')) {
      applyCombat(prevBossHp)
    } else if (S.status === 'lobby' || prevStatus !== 'finished') {
      cancelCinematics()
    }
    if (plannedLane !== null && !(getMe() && S.phase === 'player_turn' && canReach(getMe().lane, plannedLane))) plannedLane = null
    clampFocusAlloc(); renderHud()
    if (stage3d) stage3d.onState(S, prevStatus !== 'playing' && S.status !== 'finished')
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
    g.fillText(card.slots + '格 · 命中' + Math.round(card.accuracy * 100) + '%', 256, 588)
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
    const curbMat = new THREE.MeshStandardMaterial({ color: 0x3b354a, roughness: 0.68, metalness: 0.24 })
    const terrain = BossCine.createTerrain(THREE, {
      stageRig, deckMat: magmaMat, curbMat,
      hooks: { sparks: (o) => cine.sparks(o), sound: (n) => sfx[n](), onRubble: (big) => { cine.onRubble(big); sfx.slam() } },
    })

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
    const mixers = []
    let bossAnim = null
    function attachAnimRig(root, animations) {
      if (!animations || !animations.length || !THREE.AnimationMixer) return null
      const mixer = new THREE.AnimationMixer(root)
      const actions = {}, weights = {}
      for (const clip of animations) {
        const act = mixer.clipAction(clip)
        act.play(); act.setEffectiveWeight(clip.name === 'Idle' ? 1 : 0)
        // 除了 Idle，其餘 clip 都由演出時間軸直接指定時間（命中幀才能對準判定）
        if (clip.name !== 'Idle') act.paused = true
        actions[clip.name] = act; weights[clip.name] = clip.name === 'Idle' ? 1 : 0
      }
      mixers.push(mixer)
      let want = 'Idle', wantSnap = false, wantSoft = false
      return {
        /** soft：換起手式時慢慢轉過去 */
        drive(name, time, snap, soft) {
          const alias = name && !actions[name] ? BossCine.CLIP_FALLBACK[name] : name
          want = alias && actions[alias] ? alias : 'Idle'; wantSnap = !!snap; wantSoft = !!soft
          if (want !== 'Idle') actions[want].time = Math.min(time, actions[want].getClip().duration)
        },
        /** 權重用真實時間收斂，頓幀當下也會貼到命中姿勢 */
        blend(realDt) {
          const k = wantSnap ? 1 : 1 - Math.exp(-realDt * (wantSoft ? 9 : 20))
          for (const n in actions) { weights[n] += ((n === want ? 1 : 0) - weights[n]) * k; actions[n].setEffectiveWeight(weights[n]) }
        },
      }
    }
    function loadGlb(file) {
      return new Promise((resolve) => {
        loader.load('/api/arcade/assets/boss/' + file, (gltf) => {
          assetsLoaded++
          resolve({ scene: gltf.scene, animations: gltf.animations || [] })
        }, undefined, () => {
          assetsLoaded++
          resolve(null)
        })
      })
    }

    // 玄武岩柱（真實雕塑 GLB 退至兩側外緣並壓暗色調，完整露出霸王）
    loadGlb('pillar_basalt.glb').then((res) => {
      if (!res || !res.scene) return
      const sc = res.scene
      sc.traverse((obj) => {
        if (!obj.isMesh || !obj.material) return
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
        for (const m of mats) {
          if (m && m.color) m.color.multiplyScalar(0.42)
        }
      })
      const proto = normalizeGlb(sc, 6.2)
      const unit = new THREE.Group(), inner = proto.clone(true); inner.scale.setScalar(1 / 6.2)
      // 可互動的石柱要比背景柱亮，一眼分得出來
      inner.traverse((o) => { if (o.isMesh) { o.material = o.material.clone(); o.material.color.multiplyScalar(1.55) } })
      unit.add(inner); terrain.setPillarModel(unit); buildShieldRing()
      if (S) terrain.sync(S, true)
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

    // 4 位真實雕塑 CC0 GLB 英雄（已於 Blender 物理移除騎士圓盤並綁定骨架動畫）
    const HERO_FILES = ['hero_knight.glb?v=4', 'hero_mage.glb?v=3', 'hero_archer.glb?v=3', 'hero_paladin.glb?v=3']
    const V_SPOTS = [{ x: -1.15, z: 1.6 }, { x: 1.15, z: 1.6 }, { x: -2.25, z: 2.4 }, { x: 2.25, z: 2.4 }]
    const villagers = []
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group()
      const sh = new THREE.Mesh(shadowGeo, shadowMat); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.02; g.add(sh)
      g.position.set(V_SPOTS[i].x, 0.35, V_SPOTS[i].z)
      const yaw = Math.PI + (V_SPOTS[i].x > 0 ? 0.14 : -0.14)
      g.rotation.order = 'YXZ'; g.rotation.y = yaw
      stageRig.add(g)
      const vEntry = { group: g, phase: i * 1.1, anim: null, home: { x: V_SPOTS[i].x, z: V_SPOTS[i].z }, yaw, shadow: sh, skinned: null }
      villagers.push(vEntry)
      loadGlb(HERO_FILES[i]).then((res) => {
        if (!res || !res.scene) return
        const heroWrap = normalizeGlb(res.scene, 2.05)
        g.add(heroWrap)
        vEntry.anim = attachAnimRig(res.scene, res.animations)
        cine.addHero(i)
      })
    }

    // 守護結界半透明光罩
    const guardDomeMat = new THREE.MeshBasicMaterial({ color: 0x5aa9e6, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })
    const guardDome = new THREE.Mesh(new THREE.SphereGeometry(2.8, 22, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), guardDomeMat)
    guardDome.position.set(0, 0.35, 1.8); guardDome.visible = false; stageRig.add(guardDome)

    // ── 真實雕塑 CC0 GLB 巨型霸王（已綁定骨架動畫・僅見上半身自深淵探出）──
    const bossGroup = new THREE.Group()
    bossGroup.position.set(0, -5.2, -5.8)
    bossGroup.rotation.x = 0.12
    const bossModelSlot = new THREE.Group(); bossGroup.add(bossModelSlot)
    loadGlb('boss_lich.glb?v=3').then((res) => {
      if (!res || !res.scene) return
      const m = normalizeGlb(res.scene, 14.5)
      bossModelSlot.add(m)
      bossAnim = attachAnimRig(res.scene, res.animations)
    })

    const shieldRing = new THREE.Group(); shieldRing.position.set(0, 7.6, 0.8)
    // 岩甲＝石柱模型切出的岩片，貼身環繞；模型載入後才有
    function buildShieldRing() {
      const src = terrain.shards(); if (!src.length || shieldRing.children.length) return
      const mat = src[0].material.clone(); mat.emissive = new THREE.Color(0x2c86c4); mat.emissiveMap = null; mat.emissiveIntensity = 0.16
      for (let i = 0; i < 8; i++) {
        const plate = new THREE.Mesh(src[i % src.length].geometry, mat), a = (i / 8) * Math.PI * 2
        plate.position.set(Math.cos(a) * 3.5, Math.sin(a * 2) * 1.1, Math.sin(a) * 2.3); plate.rotation.set(a, a * 2, 0); plate.scale.setScalar(0.72)
        shieldRing.add(plate)
      }
    }
    shieldRing.visible = false; bossGroup.add(shieldRing)
    stageRig.add(bossGroup)

    // 3D 水晶擲骰槽＋赤道光環（掛在鏡頭上：運鏡、傾斜時仍固定在畫面下緣，不擋英雄與霸王）
    const diceRig = new THREE.Group(); camera.add(diceRig)
    const MAX_SLOTS = 4, tokens = []
    const tkGeo = new THREE.OctahedronGeometry(0.34, 0), ringGeo = new THREE.TorusGeometry(0.48, 0.035, 6, 20)
    for (let i = 0; i < MAX_SLOTS; i++) {
      const mat = new THREE.MeshStandardMaterial({ color: 0x6c7f99, flatShading: true, roughness: 0.22, metalness: 0.32 })
      const mesh = new THREE.Mesh(tkGeo, mat)
      const haloMat = new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0 })
      const halo = new THREE.Mesh(ringGeo, haloMat); halo.rotation.x = Math.PI / 2; mesh.add(halo)
      mesh.visible = false; diceRig.add(mesh); tokens.push({ mesh, mat, haloMat })
    }

    const cine = BossCine.createStage(THREE, {
      scene, camera, stageRig, heroes: villagers, bossGroup, renderer,
      getBossAnim: () => bossAnim, mySeat: () => seatOf(myUid), reduced: reducedMotion,
    })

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
      loadGlb(card.glb).then((res) => {
        if (!res || !res.scene) return
        const r = normalizeGlb(res.scene, 0.62)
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
      const narrow = aspect < 1.05 // 直式手機：操作列佔滿底部，手牌要抬到它上方並攤開
      const maxSpan = narrow ? visW * 0.64 : Math.min(visW * 0.38, 2.85)
      handScale = narrow ? 0.4 : clamp(visW / 16.5, 0.36, 0.5)
      cardHand.position.set(0, -visH * (narrow ? 0.27 : 0.405), z); cardHand.scale.setScalar(handScale)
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
      if (e.target.closest('button') || e.target.closest('.ftk-action-bar') || e.target.closest('.boss-defend-bar') || e.target.closest('.boss-lanes') || e.target.closest('.boss-lane-acts')) return
      if (qteActive) { triggerAttackQteInput(); return }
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

    let rafId = 0, lastT = nowMs(), baseCamZ = 8.4
    const baseCam = { pos: new THREE.Vector3(), look: new THREE.Vector3(0, 3.85, -6.2), fov: CAM_FOV }
    const chargeEl = $('boss-charge-fill')
    const qteWrapEl = $('boss-qte-wrap'), qteRingEl = $('boss-qte-ring'), qteLblEl = $('boss-qte-lbl')
    function frame() {
      rafId = requestAnimationFrame(frame)
      if (manualNow === null) { step(performance.now()); draw() }
    }
    function step(now) {
      const realDt = Math.min(100, Math.max(0, now - lastT)); lastT = now
      // 進攻 QTE 期間衝刺跟著真實時間走，光環縮到底的瞬間就是揮擊接觸點
      if (qteActive) director.syncOwn(now - qteActive.startedAt)
      director.step(realDt)
      pollDefenseGate()
      if (resultHold && now >= resultHold.until && !director.busy() && (S.winner !== 'village' || cine.sunk())) releaseResult()
      // rdt：判定回饋與手牌 UI；dt／t：會被頓幀與慢動作影響的畫面時間
      const rdt = Math.min(0.05, realDt / 1000), dt = Math.min(0.05, director.clock.dVis / 1000)
      const t = director.clock.vis / 1000, reduced = reducedMotion()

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

      // ── 33 號遠征隊式：進攻 QTE 收縮光環 ──
      if (qteActive) {
        const el = now - qteActive.startedAt
        const ratio = clamp(1.0 - (el / QTE_DURATION_MS) * 0.78, 0.22, 1.0)
        if (qteRingEl) qteRingEl.style.transform = 'scale(' + ratio.toFixed(3) + ')'
        if (el >= QTE_DURATION_MS) finishAttackQte('miss')
      }

      // ── 33 號遠征隊式：霸王連擊前搖與格擋／閃避紅圈（只看真實時間；揮擊姿勢與斬波由 cine 依同一個 lead 推算）──
      if (defSession && !defSession.sent) {
        const el = now - defSession.startedAt
        const ds = defSession
        evalDefense(el)
        for (let i = 0; i < ds.all.length; i++) {
          const lead = ds.all[i] - el
          if (lead <= 560 && !ds.warned[i]) { ds.warned[i] = true; sfx.windup() }
          if (lead <= BossCine.T.GLEAM_LEAD && !ds.gleamed[i]) { ds.gleamed[i] = true; sfx.gleam(); cine.onGleam(i) }
          if (lead <= 0 && !ds.landed[i]) {
            ds.landed[i] = true
            if (i === 0) terrain.breakPillar(ds.lane)
            if (i === ds.all.length - 1 && ds.aftershock) cine.onAftershock(ds.lane)
            if (i === ds.all.length - 1 && ds.pat.id === 'wolnir_slam' && S.terrain[ds.lane].id === 'bridge' && S.terrain[ds.lane].state === 'intact') terrain.quake(ds.lane)
            if (i < ds.skip) { sfx.slam(); spPitch.vel += 0.25 }
          }
        }
        // 假動作也有抬手聲，但沒有刀光
        if (ds.pat.feintAtMs && !ds.feinted && el >= ds.pat.feintAtMs - 220) { ds.feinted = true; sfx.windup() }
        const activeIdx = ds.results.findIndex((r, i) => r === null && ds.hits[i] - el <= RING_LEAD_MS)
        if (activeIdx >= 0) {
          const ratio = clamp(0.44 + ((ds.hits[activeIdx] - el) / RING_LEAD_MS) * 0.62, 0.34, 1.1)
          if (qteWrapEl) qteWrapEl.className = 'boss-qte-wrap boss show'
          if (qteRingEl) qteRingEl.style.transform = 'scale(' + ratio.toFixed(3) + ')'
          if (qteLblEl) qteLblEl.textContent = ds.aftershock ? '餘波！' : '⚠ 第 ' + (activeIdx + 1) + '/' + ds.hits.length + ' 擊！'
        } else if (qteWrapEl) qteWrapEl.className = 'boss-qte-wrap boss'
        if (el >= ds.all[ds.all.length - 1] + 420) finishBossDefense()
      } else if (!qteActive && qteWrapEl && qteWrapEl.classList.contains('show')) {
        qteWrapEl.className = 'boss-qte-wrap'
      }
      if (chargeEl) {
        chargeEl.style.width = (S && S.phase === 'boss_turn') ? '100%' : (qteActive ? '65%' : '0%')
      }

      if (resolving && resolveAct) {
        const el = (director.clock.vis - resolveStart) / 1000
        if (el < 0.3 && !resolveCine) {
          flyingCard.visible = true; const p = el / 0.3
          flyingCard.position.set(0, 1.0 + Math.sin(p * Math.PI) * 2.2 + p * 1.4, 4.4 - p * 6.8)
          flyingCard.rotation.set(p * Math.PI * 2, p * Math.PI * 1.4, 0)
        } else { flyingCard.visible = false }
        const roll = resolveAct.roll
        if (roll && roll.slots) {
          const n = roll.slots.length, flip0 = resolveCine ? 0.08 : 0.24, flipStep = resolveCine ? 0.09 : 0.14, flipIdx = Math.floor((el - flip0) / flipStep)
          if (flipIdx >= 0 && flipIdx < n && flipIdx > resolveFlipIdx) {
            resolveFlipIdx = flipIdx; const out = roll.slots[flipIdx]
            if (out === 'focus') { sfx.flipFocus() }
            else if (out === 'hit') { sfx.flipHit() }
            else { sfx.flipMiss() }
          }
          for (let i = 0; i < MAX_SLOTS; i++) {
            const tk = tokens[i]
            if (i >= n) { tk.mesh.visible = false; continue }
            tk.mesh.visible = true
            tk.mesh.position.set((i - (n - 1) * 0.5) * 0.95, Math.sin(el * 6 + i) * 0.05, 0)
            const flipAt = flip0 + i * flipStep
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
        if (el >= (resolveCine ? 0.52 : 0.78) && !resolveClashed) {
          resolveClashed = true
          const msg = resolveAct.roll.card === 'rescue' ? '🤝 救起隊友' : resolveAct.shieldBroken ? '破盾 -' + Math.round(resolveAct.damage)
            : (resolveAct.guarded ? '🛡️ 結界展開'
            : (resolveAct.rallied ? '🔥 戰吼鼓舞'
            : (resolveAct.damage > 0 ? '-' + Math.round(resolveAct.damage) : '未造成傷害')))
          flashQuality(msg, resolveAct.guarded || resolveAct.roll.card === 'rescue' ? 'boss-q-good' : 'boss-q-perfect')
        }
        if (el >= 1.15) { resolving = false; resolveAct = null; for (const tk of tokens) tk.mesh.visible = false }
      } else { flyingCard.visible = false; for (const tk of tokens) tk.mesh.visible = false }

      guardFlash *= Math.exp(-dt * 3.5)
      const seatCount = S ? Math.max(1, S.seatOrder.length) : 2
      for (let i = 0; i < villagers.length; i++) villagers[i].group.visible = i < seatCount
      const guardActive = !!(S && S.partyGuardTurns > 0)
      guardDome.visible = guardActive || guardFlash > 0.04
      guardDomeMat.opacity = guardActive ? (0.24 + Math.sin(t * 6) * 0.06 + guardFlash * 0.45) : guardFlash * 0.5

      const ds = defSession && !defSession.sent ? defSession : null
      cine.update({
        dDir: director.clock.dDir, dVis: director.clock.dVis, realDt, director, reduced,
        def: ds ? { id: ds.pat.id, lane: ds.lane, hits: ds.all, feintAt: ds.pat.feintAtMs, results: ds.all.map((_, i) => (i < ds.skip ? 'pass' : ds.results[i - ds.skip])), at: ds.all.map((_, i) => (i < ds.skip ? 0 : ds.leads[i - ds.skip])) } : null,
        stuck: !!(S && S.status === 'playing' && S.stuckTurns > 0), stuckLane: S && S.lastDefense ? S.lastDefense.lane : 1,
        defElapsed: ds ? now - ds.startedAt : 0,
        defending: !!(S && S.status === 'playing' && S.phase === 'boss_turn' && !director.busy()),
        narrow: camera.aspect < 1.05,
        pillarX: terrain.pillarStanding() >= 0 ? BossCine.pillarX(terrain.pillarStanding()) : null,
        stance(i) {
          if (!S || S.status !== 'playing') return null
          const uid = S.seatOrder[i]
          if (S.phase !== 'player_turn' || S.actedUids.includes(uid)) return 'defend'
          return uid === myUid ? selectedCard : 'steady'
        },
        won: !!(S && S.status === 'finished' && S.winner === 'village' && director.settled()),
      })
      if (S && !director.pendingImpact() && !qteActive) terrain.sync(S, false)
      const fighting = !!(S && S.status === 'playing')
      terrain.update({
        dv: director.clock.dVis,
        candidates: fighting && S.phase === 'player_turn' ? S.candidates : [],
        strikeLane: fighting && S.phase === 'boss_turn' && (defSession || !director.busy()) ? S.strikeLane : null,
        planLane: qteActive ? qteActive.move : plannedLane,
      })
      for (const v of villagers) if (v.anim) v.anim.blend(rdt)
      if (bossAnim) bossAnim.blend(rdt)
      for (let mi = 0; mi < mixers.length; mi++) mixers[mi].update(dt)
      bossGlowLight.intensity = (isRaged ? 5.2 : 4.2) + Math.abs(cine.rear || 0) * 2.0 + Math.sin(t * 2.4) * 0.45
      const intent = S ? S.boss.nextIntent : 'strike'
      shieldRing.visible = !!(S && (S.boss.shieldActive || intent === 'shield'))
      if (shieldRing.visible) shieldRing.children.forEach((m, i) => { const a = t * 0.8 + (i / 8) * Math.PI * 2; m.position.set(Math.cos(a) * 3.5, Math.sin(a * 2 + i) * 1.0, Math.sin(a) * 2.3); m.rotation.y = -a })

      // 強化 pseudo-3d-camera-craft 錨點軌道呼吸與雙向反向視差
      stepSpring(spYaw, dt); stepSpring(spPitch, dt); stepSpring(spRoll, dt); stepSpring(spDolly, dt)
      const sway = reduced ? 0 : cine.sway
      const oYaw = sway * (Math.sin(t * 0.78) * 0.04 + Math.sin(t * 0.34) * 0.02 + ptrX * 0.085 + spYaw.pos)
      const oPitch = sway * (Math.cos(t * 0.62) * 0.02 - ptrY * 0.048 + spPitch.pos)
      const oRoll = sway * (Math.sin(t * 0.49 + 0.7) * 0.009 + spRoll.pos)
      stageRig.rotation.set(oPitch, oYaw, oRoll)
      envGroup.position.set(-oYaw * 4.0, oPitch * 2.0, 0)
      baseCamZ += ((8.4 - spDolly.pos * 0.45) - baseCamZ) * Math.min(1, dt * 7)
      baseCam.pos.set(cine.camX * 0.42, 2.05, baseCamZ); baseCam.look.set(cine.camX * 0.12, 3.85, -6.2)
      cine.camera(baseCam)
      // 骰槽固定在畫面下緣：依當下 FOV 與寬高比換算，隨鏡頭縮放大小不變
      const dz = 1.6, halfH = Math.tan(camera.fov * Math.PI / 360) * dz, ds1 = halfH * Math.min(0.2, 0.2 * camera.aspect / 1.2)
      diceRig.position.set(0, -halfH * 0.66, -dz); diceRig.scale.setScalar(ds1)

      // 緊湊疊扇＋單卡浮起放大＋GLSL 內部視差更新
      const mid = (cardMeshes.length - 1) * 0.5, me = getMe()
      const hideCards = !!(S && (S.status === 'finished' || (S.status === 'playing' && (S.phase === 'boss_turn' || qteActive || director.counter() || director.own()))))
      const activeFocusId = hoveredCardId || selectedCard
      for (const cm of cardMeshes) {
        const offset = cm.idx - mid
        const isSel = selectedCard === cm.card.id, isHov = hoveredCardId === cm.card.id
        const isFocusCard = !hideCards && activeFocusId === cm.card.id
        const afford = !S || S.status !== 'playing' || !me || me.focus >= cm.card.cost
        const tx = offset * handLayout.spread
        const ty = hideCards ? (cardCamera.aspect < 1.05 ? -6 : -3.2) : (isFocusCard ? 0.78 : -0.18 - Math.abs(offset) * 0.08)
        const tz = (isFocusCard ? 1.15 : cm.idx * 0.045) - Math.abs(offset) * 0.04
        const k = Math.min(1, rdt * 11)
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
        cm.portalMat.uniforms.uDim.value = afford ? (hideCards ? 0.45 : 1.0) : 0.45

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
    }
    function draw() {
      renderer.clear()
      renderer.render(scene, camera)
      cine.renderOverlay()
      renderer.clearDepth()
      renderer.render(cardScene, cardCamera)
    }

    rafId = requestAnimationFrame(frame)
    return {
      onState(s, instant) { cine.setHomes(laneGoals(), instant); if (instant) terrain.sync(s, true) },
      homes() { return villagers.map((v) => v.home) },
      cine, terrain,
      /** 除錯：把時鐘推進到指定時刻（16ms 一格）並重繪 */
      debugStep(to) { while (nowMs() < to) { manualNow = Math.min(to, nowMs() + 16); step(manualNow) } draw() },
      getMixerCount() { return mixers.length },
      resize,
      dispose() { cancelAnimationFrame(rafId); if (ro) ro.disconnect(); stageEl.classList.remove('boss-3d-on'); director.enabled = false; renderer.dispose() },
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
  const btnParry = $('boss-btn-parry'), btnDodge = $('boss-btn-dodge')
  if (btnFm) btnFm.addEventListener('click', () => { btnFm.blur(); changeFocus(-1) })
  if (btnFp) btnFp.addEventListener('click', () => { btnFp.blur(); changeFocus(1) })
  if (btnLock) btnLock.addEventListener('click', () => { btnLock.blur(); if (qteActive) triggerAttackQteInput(); else startAttackQte() })
  for (let i = 0; i < 3; i++) { const b = $('boss-lane-' + i); if (b) b.addEventListener('click', () => { b.blur(); planMove(i) }) }
  const btnTopple = $('boss-topple'), btnRescue = $('boss-rescue')
  if (btnTopple) btnTopple.addEventListener('click', () => { btnTopple.blur(); startTopple() })
  if (btnRescue) btnRescue.addEventListener('click', () => { btnRescue.blur(); startRescue() })
  if (btnParry) btnParry.addEventListener('click', () => { btnParry.blur(); triggerDefenseInput('parry') })
  if (btnDodge) btnDodge.addEventListener('click', () => { btnDodge.blur(); triggerDefenseInput('dodge') })
  document.addEventListener('keydown', (e) => {
    if (api.getCurrentTab && api.getCurrentTab() !== 'boss') return
    if (e.repeat) return
    if (defSession && !defSession.sent) {
      if (e.code === 'Space' || e.code === 'KeyJ') { e.preventDefault(); triggerDefenseInput('parry'); return }
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyD' || e.code === 'KeyK') { e.preventDefault(); triggerDefenseInput('dodge'); return }
    }
    // 演出中按格擋鍵不該捲動頁面
    if (e.code === 'Space' && S && S.status === 'playing') e.preventDefault()
    if (qteActive && (e.code === 'Space' || e.code === 'Enter')) { e.preventDefault(); triggerAttackQteInput(); return }
    if (e.code === 'KeyQ') { planStep(-1); return }
    if (e.code === 'KeyE') { planStep(1); return }
    if (e.code === 'KeyR') { startTopple(); return }
    if (e.code === 'KeyF') { startRescue(); return }
    if (/^Digit[1-5]$/.test(e.code)) { const idx = Number(e.code.slice(5)) - 1; if (CARDS[idx]) selectCard(CARDS[idx].id, false) }
    else if (e.code === 'ArrowUp' || e.code === 'ArrowRight' || e.key === '+' || e.key === '=') changeFocus(1)
    else if (e.code === 'ArrowDown' || e.code === 'ArrowLeft' || e.key === '-') changeFocus(-1)
    else if (e.code === 'Space' || e.code === 'Enter') { if (isMyTurnReady()) { e.preventDefault(); startAttackQte() } }
  })
  const btnStart = $('boss-start')
  if (btnStart) btnStart.addEventListener('click', () => {
    btnStart.blur()
    api.post('tugboss/start').then((d) => { if (!d.ok) { api.toast(d.error || '開始失敗'); return }
      api.toast('⚔️ 開戰！看霸王蓄力即時出牌')
      // 按鈕在舞台下方，開打後把舞台捲回畫面
      stageEl.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' }) }).catch(() => api.toast('開始失敗'))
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
  window.__BOSS_DEBUG__ = () => ({ S, myUid, selectedCard, focusAlloc, phase: S ? S.phase : null, qteActive: !!qteActive, defending: !!defSession, resolving, cardCount: CARDS.length, assetsLoaded, assetsTotal, riggedMixers: stage3d && stage3d.getMixerCount ? stage3d.getMixerCount() : 0 })
  // 逐格除錯（localStorage.bossCineDebug = '1' 才開）：hold() 凍結 → advance(ms) 前進 → resume()
  let cineDebug = false
  try { cineDebug = localStorage.getItem('bossCineDebug') === '1' } catch {}
  if (cineDebug) window.__BOSS_CINE__ = {
    director,
    hold() { if (manualNow === null) manualNow = performance.now() },
    advance(ms) { if (stage3d && manualNow !== null) stage3d.debugStep(manualNow + ms) },
    resume() {
      if (manualNow === null) return
      const shift = performance.now() - manualNow
      if (qteActive) qteActive.startedAt += shift
      if (defSession) { defSession.startedAt += shift; defSession.lastInputAt += shift }
      manualNow = null
    },
    info() { return { counter: director.counter(), perfs: director.perfs().map((p) => ({ hero: p.hero, own: p.own, cam: p.cam, t: p.t, impactT: p.impactT, grade: p.grade, style: p.style })), gate: director.gateKey(), def: defSession ? { el: nowMs() - defSession.startedAt, hits: defSession.hits, lane: defSession.lane, tempo: defSession.pat.tempo, results: defSession.results } : null, resultHold: !!resultHold, shownBossHp } },
  }
  if (api.onWsMessage) api.onWsMessage((msg) => {
    if (msg && msg.type === 'tugboss' && msg.tugBoss) {
      if (msg.serverNow) serverOffsetMs = msg.serverNow - Date.now()
      applyState(msg.tugBoss)
    }
  })
  const readState = () => (api.getState ? (api.getState() || {}).tugBoss : null) || null
  applyState(readState())
  stage3d = await buildThree()
  if (stage3d) { director.enabled = true; stage3d.cine.warm() }
  if (!stage3d) { ctx2d = build2d(); if (!ctx2d) { api.toast('Boss 舞台初始化失敗'); return } }
  applyState(readState())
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
