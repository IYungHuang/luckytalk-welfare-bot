// 節奏拔河 1v1 客戶端（由 /api/arcade/assets/tug.js 動態載入）
// 特色：
//   1. Three.js 偽 3D 拔河舞台：低多邊角色隊、動態繩索、中央旗幟、勝線、節拍脈衝與揚塵粒子
//   2. 節拍時鐘以「上一拍解析即新節拍」驅動（與伺服器 tugTick 時窗完全一致），無時鐘漂移
//   3. 節奏判定 Perfect/Good/Miss＋7 張卡牌（猛拉/鐵壁/絆繩/蓄力/節奏破/反轉/大招），能量跨小節保留
//   4. WebAudio 節拍與回饋音；Three.js 載入失敗自動降級 2D canvas 舞台（仍可對戰）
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
    { id: 'pull', name: '猛拉', emoji: '💥', cost: 2, desc: '本拍拉力 +60%' },
    { id: 'wall', name: '鐵壁', emoji: '🛡️', cost: 3, desc: '吸收對方拉力 3 拍' },
    { id: 'entangle', name: '絆繩', emoji: '🪢', cost: 2, desc: '對方拉力 -40%，2 拍' },
    { id: 'charge', name: '蓄力', emoji: '⚡', cost: 1, desc: '下一個 Perfect 拉力 ×2' },
    { id: 'tempo', name: '節奏破', emoji: '🌀', cost: 4, desc: '對方本拍自動 Miss' },
    { id: 'reversal', name: '反轉', emoji: '🔄', cost: 5, desc: '翻轉本拍淨拉力（僅落後時）' },
    { id: 'ultimate', name: '大招', emoji: '🔥', cost: 6, desc: '3 拍大力拉（需 3 連 Perfect）' },
  ]
  const ROUND_BPM = [72, 84, 96]
  const FLAG_MAX = 10
  const SIDE_COLOR = { A: 0xff5d47, B: 0x3fa7ff }
  const SIDE_NAME = { A: '紅方', B: '藍方' }

  // ── 狀態 ──
  let S = null              // 伺服器 TugRoomState
  let myUid = ''
  let mySide = null         // 'A' | 'B' | null
  let lastRoundSeen = -1
  let lastResolvedBeat = -1
  let downbeatAt = 0        // 當前拍節拍點（ms，performance.now 基準）
  let windowMs = 833        // 拍時窗（來自 state.round.beatWindowMs）
  let beatMs = 833          // 節拍週期（裝飾性節拍器）
  let submittedBeatNo = 0   // 已提交的拍序（防重複）
  let lastTappedQuality = null
  let muted = false
  let stage3d = null        // { render(dt, now) } 或 null（2D 降級）
  let ctx2d = null

  try { myUid = (api.getMe && api.getMe() && api.getMe().uid) || '' } catch { myUid = '' }

  function esc(x) {
    return String(x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  }
  function bpmForRound(r) { return ROUND_BPM[Math.min(Math.max(1, r) - 1, 2)] }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)) }
  function sfxOk() { return !muted && (api.sfxOn ? api.sfxOn() : true) }

  // ── WebAudio ──
  let audioCtx = null
  let masterGain = null
  function ensureAudio() {
    if (audioCtx) { if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {}); return audioCtx }
    let ctx = null
    if (api.getAudioCtx) {
      try { ctx = api.getAudioCtx() } catch { ctx = null }
    }
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext
      if (!AC) return null
      ctx = new AC()
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
    audioCtx = ctx
    masterGain = audioCtx.createGain()
    masterGain.gain.value = 0.9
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
    tick(accent) { tone(accent ? 1350 : 900, accent ? 0.07 : 0.045, accent ? 0.1 : 0.055, 'triangle') },
    perfect() { tone(880, 0.14, 0.2, 'sine', 1760); tone(1320, 0.18, 0.1, 'sine', 2640, 0.03) },
    good() { tone(660, 0.1, 0.15, 'sine', 880) },
    miss() { tone(150, 0.16, 0.14, 'sawtooth', 90) },
    card() { tone(520, 0.08, 0.12, 'square'); tone(780, 0.1, 0.1, 'square', null, 0.05) },
    roundWin() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, 0.16, 'triangle', null, i * 0.09)) },
    matchWin() { [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, 0.22, 0.18, 'triangle', null, i * 0.11)) },
    matchLose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.24, 0.14, 'sine', null, i * 0.13)) },
  }

  // ── 節拍時鐘：上一拍解析完成即為新節拍點；時窗 = 伺服器 beatWindowMs ──
  function startRound(r) {
    const bpm = bpmForRound(r)
    beatMs = Math.round(60000 / bpm)
    windowMs = beatMs
    downbeatAt = performance.now() + 2000 // 準備節拍（約 2 拍計數）
    lastResolvedBeat = S ? S.round.beatIndex : 0
    submittedBeatNo = lastResolvedBeat
    ringPulse = 1
    setCallout('🪢 第 ' + r + ' 小節・準備…', 'gold')
  }
  function onBeatResolved() {
    downbeatAt = performance.now() // 新節拍點＝現在
    submittedBeatNo = -1
    ringPulse = 1
  }

  // ── 提交（WS 優先、HTTP 備援，同 metal 遙測模式）──
  function submitBeat(payload) {
    if (api.sendWs && api.isWsOpen && api.isWsOpen()) {
      if (api.sendWs('tug/beat', payload)) return true
    }
    api.post('tug/beat', payload).then((d) => {
      if (d && d.tug) applyState(d.tug)
    }).catch(() => {})
    return true
  }

  // ── 節奏輸入 ──
  function doTap() {
    if (!S || S.status !== 'playing' || !mySide) return
    const now = performance.now()
    const target = S.round.beatIndex + 1
    if (submittedBeatNo === target) return // 本拍已提交
    const f = (now - downbeatAt) / Math.max(120, windowMs)
    if (f < -0.25) { setCallout('🎵 等節拍…', 'dim'); return }
    let q
    if (f <= 0.25) q = 'perfect'
    else if (f <= 0.65) q = 'good'
    else q = 'miss'
    submittedBeatNo = target
    lastTappedQuality = q
    submitBeat({ quality: q })
    haptic(q)
    if (q === 'perfect') sfx.perfect()
    else if (q === 'good') sfx.good()
    else sfx.miss()
    flashQuality(q)
  }
  function doCard(cardId) {
    if (!S || S.status !== 'playing' || !mySide) return
    const target = S.round.beatIndex + 1
    if (submittedBeatNo === target && lastTappedQuality) return // 本拍已敲出節奏，牌跟下一拍
    const me = S.players[myUid]
    const meta = CARDS.find((c) => c.id === cardId)
    if (!me || !meta || me.energy < meta.cost) { setCallout('⚡ 能量不足', 'dim'); return }
    if (cardId === 'reversal') {
      const behind = (mySide === 'A' && S.round.flag < 0) || (mySide === 'B' && S.round.flag > 0)
      if (!behind) { setCallout('反轉只能在落後時用', 'dim'); return }
    }
    if (cardId === 'ultimate' && me.streak < 3) { setCallout('大招需要 3 連 Perfect', 'dim'); return }
    submitBeat({ card: cardId })
    sfx.card()
    flashCard(meta)
  }
  function haptic(q) {
    if (api.haptic) {
      if (q === 'perfect') api.haptic(20, 0.3, 0.2)
      else if (q === 'good') api.haptic(14, 0.2, 0.15)
      else if (q === 'miss') api.haptic(34, 0.5, 0.3)
    }
  }

  // ── HUD ──
  function setCallout(text, kind) {
    const el = $('tug-callout')
    if (!el) return
    el.textContent = text
    el.className = 'tug-callout show tug-callout-' + (kind || '')
  }
  let calloutTimer = null
  function flashQuality(q) {
    const el = $('tug-quality')
    if (!el) return
    const map = { perfect: ['PERFECT!', 'tug-q-perfect'], good: ['GOOD', 'tug-q-good'], miss: ['MISS', 'tug-q-miss'] }
    const m = map[q] || map.miss
    el.textContent = m[0]
    el.className = m[1] + ' tug-quality-show'
    if (calloutTimer) clearTimeout(calloutTimer)
    calloutTimer = setTimeout(() => { el.className = el.className.replace('tug-quality-show', '') }, 650)
  }
  function flashCard(meta) {
    setCallout(meta.emoji + ' ' + meta.name + ' 已出在當前拍', 'gold')
  }
  function renderHud() {
    if (!S) return
    const st = $('tug-st')
    const nameOf = (side) => {
      const uid = S.sides[side]
      if (!uid) return '空位'
      const p = S.players[uid]
      return p ? p.name + (uid === myUid ? '（你）' : '') : '空位'
    }
    const nmA = $('tug-name-a'), nmB = $('tug-name-b')
    if (nmA) nmA.textContent = nameOf('A')
    if (nmB) nmB.textContent = nameOf('B')
    const scA = $('tug-score-a'), scB = $('tug-score-b')
    if (scA) scA.textContent = String(S.scores.A)
    if (scB) scB.textContent = String(S.scores.B)
    const rl = $('tug-round-lbl')
    if (rl) rl.textContent = S.status === 'playing' ? '第 ' + S.round.round + ' 小節・' + bpmForRound(S.round.round) + ' BPM・第 ' + S.round.beatIndex + ' 拍' : (S.status === 'finished' ? '對戰結束' : '大廳')

    // 能量條（雙方 HUD＋我的能量列）
    const energyPips = (uid) => {
      const p = uid ? S.players[uid] : null
      const e = p ? p.energy : 0
      let html = ''
      for (let i = 0; i < 10; i++) html += '<span class="tug-pip' + (i < e ? ' on' : '') + '"></span>'
      return html
    }
    const uidA = S.sides.A, uidB = S.sides.B
    const eA = $('tug-energy-a'), eB = $('tug-energy-b')
    if (eA) eA.innerHTML = energyPips(uidA)
    if (eB) eB.innerHTML = energyPips(uidB)
    const eMe = $('tug-energy-me')
    if (eMe) eMe.innerHTML = energyPips(myUid)
    const streakEl = $('tug-streak')
    if (streakEl) {
      const p = S.players[myUid]
      streakEl.textContent = p && p.streak >= 2 ? '🔥 ' + p.streak + ' 連 Perfect' : ''
    }

    // 卡牌可用性
    const me = S.players[myUid]
    const playing = S.status === 'playing' && !!mySide && !!me
    const behind = playing && ((mySide === 'A' && S.round.flag < 0) || (mySide === 'B' && S.round.flag > 0))
    document.querySelectorAll('#tug-cards button[data-card]').forEach((b) => {
      const meta = CARDS.find((c) => c.id === b.dataset.card)
      let ok = playing && me.energy >= meta.cost
      if (ok && meta.id === 'reversal') ok = behind
      if (ok && meta.id === 'ultimate') ok = me.streak >= 3
      b.disabled = !ok
      b.title = meta.name + '（' + meta.cost + '⚡）：' + meta.desc
    })

    if (st) {
      if (S.status === 'lobby') {
        st.textContent = Object.keys(S.players).length < 2
          ? '🪢 節奏拔河（1v1 對戰）・等待 1 位對手入座，兩人到齊即可開始'
          : '🪢 兩人就緒！房主按「開始對戰」即拉繩'
      } else if (S.status === 'playing') {
        st.textContent = '🪢 對戰中・先取 2 小節者贏（BO3）・跟隨節拍點螢幕或按空格拉繩'
      } else {
        const wUid = S.sides[S.matchWinner]
        const wName = wUid && S.players[wUid] ? S.players[wUid].name : '?'
        st.textContent = '🏆 ' + wName + ' 奪冠 ' + S.scores.A + ' : ' + S.scores.B
      }
    }

    // 結果面板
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
          html += '<div class="tug-res-row">第 ' + h.round + ' 小節：' + esc(hn) + '（' + h.beats + ' 拍・旗 ' + (h.flag >= 0 ? '+' : '') + h.flag.toFixed(1) + '）</div>'
        }
        const meP = S.players[myUid]
        if (meP) html += '<div class="tug-res-row muted">你的節奏：Perfect ' + meP.perfects + ' / Good ' + meP.goods + ' / Miss ' + meP.misses + '</div>'
        html += '<div class="tug-res-actions"><button class="btn pri sm" id="tug-again">🔁 再戰一場</button><button class="btn sm" id="tug-back">🚪 回大廳</button></div></div>'
        res.innerHTML = html
        res.classList.remove('hidden')
        if (iWin) sfx.matchWin(); else sfx.matchLose()
      } else {
        res.classList.add('hidden')
        res.innerHTML = ''
      }
    }
  }

  // ── 自動入座（大廳狀態且我還沒進房間時）──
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
    const prevRound = S ? S.round.round : -1
    const prevBeat = S ? S.round.beatIndex : -1
    const prevStatus = S ? S.status : null
    S = s
    mySide = S.sides.A === myUid ? 'A' : S.sides.B === myUid ? 'B' : null
    ensureJoin()
    if (windowMs !== s.round.beatWindowMs) windowMs = s.round.beatWindowMs
    beatMs = Math.round(windowMs)

    if (S.status === 'playing') {
      if (prevStatus !== 'playing' || S.round.round !== prevRound) {
        // 新小節：重新計拍
        startRound(S.round.round)
      } else if (S.round.beatIndex > prevBeat) {
        // 一拍解析完成
        onBeatResolved()
        const rec = S.lastRecord
        if (rec && mySide) {
          const myQ = mySide === 'A' ? rec.a : rec.b
          const oppQ = mySide === 'A' ? rec.b : rec.a
          const oppCard = mySide === 'A' ? rec.cardB : rec.cardA
          const oppMeta = oppCard ? CARDS.find((c) => c.id === oppCard) : null
          if (lastTappedQuality) {
            // 以「實際生效的 quality」回饋（被節奏破/踉蹌時會不一樣）
            if (myQ !== lastTappedQuality) setCallout('⚠️ 本拍被干擾，判定為 ' + myQ.toUpperCase(), 'dim')
          }
          if (oppMeta) setCallout(oppMeta.emoji + ' 對方出了「' + oppMeta.name + '」', 'dim')
        }
      }
      // 節拍器與舞台脈衝由渲染迴圈驅動
    } else {
      lastTappedQuality = null
      submittedBeatNo = -1
      ringPulse = 0
    }
    lastRoundSeen = S.round.round
    renderHud()
    if (stage3d) stage3d.onState(S)
    if (ctx2d) ctx2d.onState(S)
  }

  // ── 舞台共用動畫狀態 ──
  let ringPulse = 0
  let displayFlag = 0
  let teamLunge = { A: 0, B: 0 }
  let nextTickAt = 0

  function beatAndAnim(dt, now) {
    if (!S || S.status !== 'playing' || !mySide) return
    // 裝飾節拍器（以 bpm 週期輕響，強化節奏感）
    if (now < downbeatAt) {
      if (nextTickAt < downbeatAt) {
        const remain = downbeatAt - now
        const k = Math.ceil(remain / beatMs)
        nextTickAt = downbeatAt - k * beatMs
      }
      const cdEl = $('tug-countdown')
      if (cdEl) cdEl.textContent = Math.max(1, Math.ceil((downbeatAt - now) / 1000))
    } else {
      const cdEl = $('tug-countdown')
      if (cdEl) cdEl.textContent = ''
      if (nextTickAt < now - beatMs * 3) nextTickAt = now
      while (now >= nextTickAt) {
        const idx = Math.max(0, Math.round((nextTickAt - downbeatAt) / beatMs))
        sfx.tick(idx % 4 === 0)
        ringPulse = Math.max(ringPulse, idx % 4 === 0 ? 0.9 : 0.5)
        nextTickAt += beatMs
      }
    }
    // 旗幟平滑
    const target = S ? clamp(S.round.flag, -FLAG_MAX, FLAG_MAX) : 0
    const prev = displayFlag
    displayFlag += (target - displayFlag) * Math.min(1, dt * 7)
    // 衝拉動能衰減
    for (const sd of ['A', 'B']) {
      teamLunge[sd] *= Math.exp(-dt * 5)
    }
    ringPulse *= Math.exp(-dt * 3.2)
    // 解析動能：由 applyState 在 onBeatResolved 後設定（透過 lastRecord）
    void prev
  }

  function onStateAnim(s) {
    // 由 onState 呼叫：依 lastRecord 設定衝拉
    if (!s || !s.lastRecord) return
    const rec = s.lastRecord
    if (rec.a === 'perfect' || rec.a === 'good') teamLunge.A = Math.max(teamLunge.A, rec.a === 'perfect' ? 1 : 0.6)
    if (rec.b === 'perfect' || rec.b === 'good') teamLunge.B = Math.max(teamLunge.B, rec.b === 'perfect' ? 1 : 0.6)
  }

  // ── Three.js 舞台 ──
  async function buildThree() {
    let THREE
    try {
      THREE = await import('/api/arcade/assets/three.module.js')
    } catch {
      return null
    }
    let renderer
    try {
      renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' })
    } catch {
      return null
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.12
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap

    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0x14243a)
    scene.fog = new THREE.Fog(0x14243a, 30, 78)
    const camera = new THREE.PerspectiveCamera(48, 16 / 9, 0.1, 120)
    camera.position.set(0, 5.4, 15.2)
    camera.lookAt(0, 1.1, 0)

    // 光
    scene.add(new THREE.HemisphereLight(0xbfd9ff, 0x27402c, 0.85))
    const sun = new THREE.DirectionalLight(0xffe3b3, 1.5)
    sun.position.set(-10, 14, 8)
    sun.castShadow = true
    sun.shadow.mapSize.set(1024, 1024)
    sun.shadow.camera.left = -20; sun.shadow.camera.right = 20
    sun.shadow.camera.top = 14; sun.shadow.camera.bottom = -14
    scene.add(sun)
    // 遠空太陽
    const sunDisc = new THREE.Mesh(
      new THREE.CircleGeometry(2.6, 32),
      new THREE.MeshBasicMaterial({ color: 0xffd9a0, fog: false }),
    )
    sunDisc.position.set(-16, 10, -42)
    scene.add(sunDisc)

    // 地面
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(120, 80),
      new THREE.MeshStandardMaterial({ color: 0x2c4a38, roughness: 1 }),
    )
    ground.rotation.x = -Math.PI / 2
    ground.receiveShadow = true
    scene.add(ground)
    // 拔河跑道
    const track = new THREE.Mesh(
      new THREE.PlaneGeometry(36, 3.4),
      new THREE.MeshStandardMaterial({ color: 0x4a5a42, roughness: 1 }),
    )
    track.rotation.x = -Math.PI / 2
    track.position.y = 0.012
    track.receiveShadow = true
    scene.add(track)
    // 中線與勝線
    const lineMatA = new THREE.MeshBasicMaterial({ color: 0xffd166 })
    const lineMatB = new THREE.MeshBasicMaterial({ color: 0x7fd4ff })
    const mkLine = (x, mat) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 3.4), mat)
      m.rotation.x = -Math.PI / 2
      m.position.set(x, 0.024, 0)
      scene.add(m)
      return m
    }
    mkLine(0, new THREE.MeshBasicMaterial({ color: 0xd8e2e8 }))
    mkLine(-8, lineMatA)
    mkLine(8, lineMatB)
    // 節拍脈衝環
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.9, 1.15, 40),
      new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.5, side: THREE.DoubleSide }),
    )
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.03
    scene.add(ring)

    // 旗幟
    const flagGroup = new THREE.Group()
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.07, 3.4, 10),
      new THREE.MeshStandardMaterial({ color: 0xd8dee9, roughness: 0.5, metalness: 0.4 }),
    )
    pole.position.y = 1.7
    pole.castShadow = true
    flagGroup.add(pole)
    const base = new THREE.Mesh(
      new THREE.ConeGeometry(0.3, 0.35, 12),
      new THREE.MeshStandardMaterial({ color: 0x8a5a33, roughness: 0.9 }),
    )
    base.position.y = 0.17
    flagGroup.add(base)
    const clothGeo = new THREE.PlaneGeometry(1.5, 0.95, 10, 4)
    const clothBase = clothGeo.attributes.position.array.slice()
    const cloth = new THREE.Mesh(
      clothGeo,
      new THREE.MeshStandardMaterial({ color: 0xe6483d, roughness: 0.8, side: THREE.DoubleSide }),
    )
    cloth.position.set(0.78, 2.85, 0)
    cloth.castShadow = true
    flagGroup.add(cloth)
    scene.add(flagGroup)

    // 角色
    function makeCharacter(baseColor) {
      const g = new THREE.Group()
      const mat = new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.75 })
      const bodyMat = new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.75 })
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.62, 4, 12), bodyMat)
      body.position.y = 0.95
      body.castShadow = true
      g.add(body)
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 16, 12), new THREE.MeshStandardMaterial({ color: 0xf2c9a0, roughness: 0.6 }))
      head.position.y = 1.62
      head.castShadow = true
      g.add(head)
      const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.07, 8, 16), mat)
      scarf.position.y = 1.42
      scarf.rotation.x = Math.PI / 2.4
      g.add(scarf)
      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.5, 8), new THREE.MeshStandardMaterial({ color: 0x2e3440, roughness: 0.9 }))
        leg.position.set(0.14 * side, 0.25, 0)
        g.add(leg)
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.62, 8), bodyMat)
        arm.position.set(0.42, 1.18, 0.15 * side) // 兩手都朝繩索（+x；B 隊由 group 翻轉對齊）
        arm.rotation.z = Math.PI / 2 - 0.35
        arm.castShadow = true
        g.add(arm)
      }
      // 特效掛件
      const shield = new THREE.Mesh(
        new THREE.CylinderGeometry(0.62, 0.62, 1.9, 18, 1, true),
        new THREE.MeshBasicMaterial({ color: 0x7fd4ff, transparent: true, opacity: 0.28, side: THREE.DoubleSide }),
      )
      shield.position.y = 0.95
      shield.visible = false
      g.add(shield)
      const slowRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.42, 0.06, 8, 20),
        new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.9 }),
      )
      slowRing.position.y = 0.95
      slowRing.rotation.x = Math.PI / 2
      slowRing.visible = false
      g.add(slowRing)
      const spark = new THREE.Mesh(
        new THREE.SphereGeometry(0.12, 10, 8),
        new THREE.MeshBasicMaterial({ color: 0xffe066 }),
      )
      spark.position.y = 2.05
      spark.visible = false
      g.add(spark)
      return { group: g, bodyMat, shield, slowRing, spark, phase: Math.random() * 6.28 }
    }
    function makeTeam(color, dirX) {
      const team = []
      const spots = [
        { x: 0, z: 0 }, { x: 1.5, z: -0.85 }, { x: 1.5, z: 0.85 }, { x: 3, z: 0 },
      ]
      for (const sp of spots) {
        const c = makeCharacter(color)
        c.group.position.set(dirX * sp.x, 0, sp.z)
        c.group.rotation.y = dirX > 0 ? Math.PI : 0
        scene.add(c.group)
        team.push(c)
      }
      return team
    }
    const teamA = makeTeam(0xff5d47, -1)
    const teamB = makeTeam(0x3fa7ff, 1)

    // 繩索（實例化環節，每帧沿貝塞爾曲線擺放）
    const ROPE_N = 34
    const ropeGeo = new THREE.CylinderGeometry(0.055, 0.055, 1, 8)
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0xc9a06a, roughness: 0.85 })
    const rope = new THREE.InstancedMesh(ropeGeo, ropeMat, ROPE_N)
    rope.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    scene.add(rope)
    const _m = new THREE.Matrix4()
    const _q = new THREE.Quaternion()
    const _s = new THREE.Vector3()
    const _p = new THREE.Vector3()
    const _d = new THREE.Vector3()
    const UP = new THREE.Vector3(0, 1, 0)
    const ropeP0 = new THREE.Vector3(-13.6, 1.05, 0)
    const ropeP2 = new THREE.Vector3(13.6, 1.05, 0)
    const ropeP1 = new THREE.Vector3(0, 0.8, 0)
    function ropePoint(t, out) {
      const u = 1 - t
      out.set(
        u * u * ropeP0.x + 2 * u * t * ropeP1.x + t * t * ropeP2.x,
        u * u * ropeP0.y + 2 * u * t * ropeP1.y + t * t * ropeP2.y,
        0,
      )
      return out
    }
    const _a = new THREE.Vector3()
    const _b = new THREE.Vector3()
    function layoutRope() {
      for (let i = 0; i < ROPE_N; i++) {
        const t0 = i / ROPE_N
        const t1 = (i + 1) / ROPE_N
        ropePoint(t0, _a)
        ropePoint(t1, _b)
        _p.copy(_a).add(_b).multiplyScalar(0.5)
        _d.copy(_b).sub(_a)
        const len = Math.max(0.001, _d.length())
        _q.setFromUnitVectors(UP, _d.normalize())
        _s.set(1, len * 1.06, 1)
        _m.compose(_p, _q, _s)
        rope.setMatrixAt(i, _m)
      }
      rope.instanceMatrix.needsUpdate = true
    }

    // 揚塵粒子
    const P_N = 96
    const pGeo = new THREE.BufferGeometry()
    const pPos = new Float32Array(P_N * 3)
    const pVel = new Float32Array(P_N * 3)
    const pLife = new Float32Array(P_N)
    for (let i = 0; i < P_N; i++) pPos[i * 3 + 1] = -50
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3))
    const pMat = new THREE.PointsMaterial({ color: 0xffd9a0, size: 0.14, transparent: true, opacity: 0.85 })
    const particles = new THREE.Points(pGeo, pMat)
    scene.add(particles)
    function burstDust(x, z, color) {
      let n = 0
      for (let i = 0; i < P_N && n < 26; i++) {
        if (pLife[i] > 0) continue
        pLife[i] = 0.55 + Math.random() * 0.4
        pPos[i * 3] = x + (Math.random() - 0.5) * 3
        pPos[i * 3 + 1] = 0.15 + Math.random() * 0.5
        pPos[i * 3 + 2] = z + (Math.random() - 0.5) * 2.2
        pVel[i * 3] = (Math.random() - 0.5) * 2.4
        pVel[i * 3 + 1] = 1.2 + Math.random() * 1.8
        pVel[i * 3 + 2] = (Math.random() - 0.5) * 1.6
        n++
      }
      pGeo.attributes.position.needsUpdate = true
      if (color) pMat.color.set(color)
    }

    function resize() {
      const w = stageEl.clientWidth || 640
      const h = stageEl.clientHeight || 360
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    resize()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null
    if (ro) ro.observe(stageEl)
    else window.addEventListener('resize', resize)

    let lastState = null
    let lastT = performance.now()
    function frame() {
      rafId = requestAnimationFrame(frame)
      const now = performance.now()
      const dt = Math.min(0.05, (now - lastT) / 1000)
      lastT = now
      const t = now / 1000

      // 旗幟位置（displayFlag 由 beatAndAnim 更新；旗幟到 ±8 勝線）
      const fx = clamp(-displayFlag, -8, 8)
      flagGroup.position.x += (fx - flagGroup.position.x) * Math.min(1, dt * 8)
      // 布面波紋
      const posAttr = clothGeo.attributes.position
      const speed = 6 + Math.abs(displayFlag) * 0.4
      for (let i = 0; i < posAttr.count; i++) {
        const bx = clothBase[i * 3]
        const by = clothBase[i * 3 + 1]
        posAttr.setZ(i, Math.sin(bx * 3 + t * speed) * 0.07 * (1 + by))
      }
      posAttr.needsUpdate = true

      // 隊伍位置：衝拉＋被拖
      const lagA = clamp(displayFlag, -FLAG_MAX, FLAG_MAX)
      const aCx = -13 + lagA * 0.12 + teamLunge.A * -0.55
      const bCx = 13 - lagA * 0.3 - teamLunge.B * 0.55
      for (const c of teamA) {
        const home = c.group.userData.home
        c.group.position.x = aCx + home.x + (Math.random() - 0.5) * 0.02
        c.group.position.z = home.z
        c.group.rotation.z = 0.3 + teamLunge.A * 0.24
        c.group.position.y = Math.sin(t * 3 + c.phase) * 0.04
      }
      for (const c of teamB) {
        const home = c.group.userData.home
        c.group.position.x = bCx + home.x + (Math.random() - 0.5) * 0.02
        c.group.position.z = home.z
        c.group.rotation.z = -(0.3 + teamLunge.B * 0.24)
        c.group.position.y = Math.sin(t * 3 + c.phase) * 0.04
      }

      // 特效掛件
      const st = lastState
      const applyFx = (team, side) => {
        const uid = st && st.sides[side]
        const p = uid && st ? st.players[uid] : null
        for (const c of team) {
          c.shield.visible = !!(p && p.absorbedBeats > 0)
          c.slowRing.visible = !!(p && p.slowedBeats > 0)
          c.spark.visible = !!(p && (p.charged || p.ultimateBeats > 0))
          if (c.spark.visible) c.spark.scale.setScalar(1 + Math.sin(t * 10) * 0.3)
          const stuned = !!(p && p.stunBeats > 0)
          if (stuned) c.group.rotation.z += Math.sin(t * 14 + c.phase) * 0.18
          c.bodyMat.emissive.setHex(p && p.ultimateBeats > 0 ? 0xff7733 : 0x000000)
          c.bodyMat.emissiveIntensity = p && p.ultimateBeats > 0 ? 0.5 + Math.sin(t * 8) * 0.2 : 0
        }
      }
      applyFx(teamA, 'A')
      applyFx(teamB, 'B')

      // 繩索
      ropeP0.set(aCx + 1.2, 1.05 + teamLunge.A * 0.1, 0)
      ropeP2.set(bCx - 1.2, 1.05 - teamLunge.B * 0.1, 0)
      ropeP1.set(fx * 1.05, 0.82, 0)
      layoutRope()

      // 節拍脈衝環
      const rs = 1 + ringPulse * 1.6
      ring.scale.set(rs, rs, rs)
      ring.material.opacity = 0.12 + ringPulse * 0.5
      ring.position.x = flagGroup.position.x

      // 粒子
      for (let i = 0; i < P_N; i++) {
        if (pLife[i] <= 0) continue
        pLife[i] -= dt
        pPos[i * 3] += pVel[i * 3] * dt
        pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt
        pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt
        pVel[i * 3 + 1] -= 3.2 * dt
        if (pLife[i] <= 0 || pPos[i * 3 + 1] < 0.02) {
          pLife[i] = 0
          pPos[i * 3 + 1] = -50
        }
      }
      pGeo.attributes.position.needsUpdate = true

      // 攝影機微視差
      camera.position.x += (displayFlag * 0.35 - camera.position.x) * Math.min(1, dt * 3)
      camera.lookAt(0, 1.1, 0)

      beatAndAnim(dt, now)
      renderer.render(scene, camera)
    }

    // 建立時補上 home 位置
    for (const c of teamA) c.group.userData.home = { x: c.group.position.x, z: c.group.position.z }
    for (const c of teamB) c.group.userData.home = { x: c.group.position.x, z: c.group.position.z }

    let rafId = 0
    let prevBeat = -1
    const api3d = {
      onState(s) {
        lastState = s
        if (s.status === 'playing' && s.round.beatIndex > prevBeat && prevBeat >= 0) {
          const rec = s.lastRecord
          if (rec) {
            onStateAnim(s)
            if (rec.a === 'perfect' || rec.a === 'good') burstDust(aCxCache, 0, 0xffb37a)
            if (rec.b === 'perfect' || rec.b === 'good') burstDust(bCxCache, 0, 0x9fc9ff)
          }
        }
        prevBeat = s.status === 'playing' ? s.round.beatIndex : -1
        if (s.status !== 'playing') { displayFlag = 0; teamLunge.A = 0; teamLunge.B = 0 }
      },
      resize,
      dispose() {
        cancelAnimationFrame(rafId)
        if (ro) ro.disconnect()
        renderer.dispose()
      },
    }
    let aCxCache = -13
    let bCxCache = 13
    // 回寫隊位快取供粒子用
    const _origLayout = layoutRope
    layoutRope = function () { aCxCache = ropeP0.x - 1.2; bCxCache = ropeP2.x + 1.2; return _origLayout() }
    rafId = requestAnimationFrame(frame)
    return api3d
  }

  // ── 2D 降級舞台 ──
  function build2d() {
    const ctx = cv.getContext('2d')
    if (!ctx) return null
    function resize() {
      const w = stageEl.clientWidth || 640
      const h = stageEl.clientHeight || 360
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      cv.width = w * dpr
      cv.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null
    if (ro) ro.observe(stageEl)
    else window.addEventListener('resize', resize)

    let lastState = null
    let prevBeat = -1
    let lastT = performance.now()
    let rafId = 0
    function frame() {
      rafId = requestAnimationFrame(frame)
      const now = performance.now()
      const dt = Math.min(0.05, (now - lastT) / 1000)
      lastT = now
      const t = now / 1000
      const w = stageEl.clientWidth || 640
      const h = stageEl.clientHeight || 360
      const s = lastState
      // 天空
      const sky = ctx.createLinearGradient(0, 0, 0, h)
      sky.addColorStop(0, '#1b2f4a')
      sky.addColorStop(0.7, '#2c4a38')
      sky.addColorStop(1, '#243d2e')
      ctx.fillStyle = sky
      ctx.fillRect(0, 0, w, h)
      // 太陽
      ctx.beginPath()
      ctx.arc(w * 0.18, h * 0.2, Math.min(w, h) * 0.07, 0, 6.28)
      ctx.fillStyle = '#ffd9a0'
      ctx.fill()
      const horizon = h * 0.52
      // 地面
      ctx.fillStyle = '#31503c'
      ctx.fillRect(0, horizon, w, h - horizon)
      const cx = w / 2
      const flag = displayFlag
      const fx = cx - (flag / 10) * w * 0.32
      // 勝線
      ctx.strokeStyle = 'rgba(255,209,102,.6)'
      ctx.beginPath(); ctx.moveTo(cx - w * 0.32, horizon); ctx.lineTo(cx - w * 0.36, h); ctx.stroke()
      ctx.strokeStyle = 'rgba(127,212,255,.6)'
      ctx.beginPath(); ctx.moveTo(cx + w * 0.32, horizon); ctx.lineTo(cx + w * 0.36, h); ctx.stroke()
      // 隊伍
      const drawTeam = (dir, color, lunge) => {
        const bx = cx + dir * w * 0.34 + dir * lunge * -w * 0.03
        for (let i = 0; i < 4; i++) {
          const px = bx + dir * i * w * 0.02
          const py = horizon + (i % 2) * h * 0.05 + h * 0.06
          const r = Math.min(w, h) * 0.035
          ctx.fillStyle = color
          ctx.beginPath(); ctx.arc(px, py, r, 0, 6.28); ctx.fill()
          ctx.fillStyle = '#f2c9a0'
          ctx.beginPath(); ctx.arc(px, py - r * 1.3, r * 0.6, 0, 6.28); ctx.fill()
        }
      }
      drawTeam(-1, '#ff5d47', teamLunge.A)
      drawTeam(1, '#3fa7ff', teamLunge.B)
      // 繩索
      ctx.strokeStyle = '#c9a06a'
      ctx.lineWidth = Math.max(2, Math.min(w, h) * 0.012)
      ctx.beginPath()
      ctx.moveTo(cx - w * 0.36, horizon + h * 0.05)
      ctx.quadraticCurveTo(fx, horizon - h * 0.02, cx + w * 0.36, horizon + h * 0.05)
      ctx.stroke()
      // 旗
      ctx.strokeStyle = '#d8dee9'
      ctx.beginPath(); ctx.moveTo(fx, horizon + h * 0.02); ctx.lineTo(fx, horizon - h * 0.2); ctx.stroke()
      ctx.fillStyle = '#e6483d'
      ctx.beginPath()
      ctx.moveTo(fx, horizon - h * 0.2)
      ctx.lineTo(fx + w * 0.06 + Math.sin(t * 6) * 2, horizon - h * 0.17)
      ctx.lineTo(fx, horizon - h * 0.13)
      ctx.closePath(); ctx.fill()
      // 節拍脈衝
      if (ringPulse > 0.02) {
        ctx.strokeStyle = 'rgba(255,209,102,' + (ringPulse * 0.7).toFixed(2) + ')'
        ctx.lineWidth = 3
        ctx.beginPath()
        ctx.arc(fx, horizon, (1 + ringPulse * 1.6) * Math.min(w, h) * 0.05, 0, 6.28)
        ctx.stroke()
      }
      beatAndAnim(dt, now)
    }
    rafId = requestAnimationFrame(frame)
    return {
      onState(s) {
        lastState = s
        if (s.status === 'playing' && s.round.beatIndex > prevBeat && prevBeat >= 0 && s.lastRecord) onStateAnim(s)
        prevBeat = s.status === 'playing' ? s.round.beatIndex : -1
        if (s.status !== 'playing') { displayFlag = 0; teamLunge.A = 0; teamLunge.B = 0 }
      },
      resize,
      dispose() { cancelAnimationFrame(rafId); if (ro) ro.disconnect() },
    }
  }

  // ── 輸入 ──
  stageEl.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return
    e.preventDefault()
    doTap()
  })
  document.addEventListener('keydown', (e) => {
    if (api.getCurrentTab && api.getCurrentTab() !== 'tug') return
    if (e.repeat) return
    if (e.code === 'Space' || e.code === 'KeyJ') {
      e.preventDefault()
      doTap()
    } else if (/^Digit[1-7]$/.test(e.code)) {
      const idx = Number(e.code.slice(5)) - 1
      if (CARDS[idx]) doCard(CARDS[idx].id)
    }
  })

  // 卡牌按鈕（HTML 側用 data-card 宣告）
  document.querySelectorAll('#tug-cards button[data-card]').forEach((b) => {
    b.addEventListener('click', (e) => {
      e.currentTarget.blur()
      doCard(b.dataset.card)
    })
  })

  const btnStart = $('tug-start')
  if (btnStart) btnStart.addEventListener('click', () => {
    btnStart.blur()
    api.post('tug/start').then((d) => {
      if (!d.ok) api.toast(d.error || '開始失敗')
      else api.toast('🪢 對戰開始，跟住節拍！')
    }).catch(() => api.toast('開始失敗'))
  })
  const btnLeave = $('tug-leave')
  if (btnLeave) btnLeave.addEventListener('click', () => {
    btnLeave.blur()
    if (S && S.status === 'playing' && !confirm('現在離場等同棄權，對手將帶走整場！確定要離開嗎？')) return
    api.post('tug/leave').then((d) => { if (d && !d.ok) api.toast(d.error || '離開失敗') }).catch(() => api.toast('離開失敗'))
  })
  const btnReset = $('tug-reset')
  if (btnReset) btnReset.addEventListener('click', () => {
    btnReset.blur()
    if (S && S.status === 'playing' && !confirm('對戰進行中，重置將回到大廳！確定？')) return
    api.post('tug/reset').then((d) => { if (d && !d.ok) api.toast(d.error || '重置失敗') }).catch(() => api.toast('重置失敗'))
  })
  const btnShare = $('tug-share')
  if (btnShare) btnShare.addEventListener('click', () => {
    btnShare.blur()
    api.post('tug/share').then((d) => api.toast(d && d.ok ? '📣 戰報已公佈到群組！' : (d && d.error) || '公佈失敗')).catch(() => api.toast('公佈失敗'))
  })
  const btnMute = $('tug-mute')
  if (btnMute) btnMute.addEventListener('click', (e) => {
    e.currentTarget.blur()
    muted = !muted
    btnMute.textContent = muted ? '🔇 音效：關' : '🔊 音效：開'
    if (!muted) sfx.tick(true)
  })
  document.addEventListener('click', (e) => {
    const again = e.target.closest && e.target.closest('#tug-again')
    if (again) {
      api.post('tug/start').then((d) => { if (!d.ok) api.toast(d.error || '再戰失敗（需兩人就位）') }).catch(() => api.toast('再戰失敗'))
    }
    const back = e.target.closest && e.target.closest('#tug-back')
    if (back) api.post('tug/reset').catch(() => {})
  })

  if (api.onSfxChange) api.onSfxChange((on) => { if (!on) muted = true })

  // ── 啟動（先掛 hook 再建舞台，避免載入期間的 state 推送被遺漏）──
  window.__TUG_ON_STATE__ = (s) => applyState(s)
  if (api.onWsMessage) api.onWsMessage((msg) => { if (msg && msg.type === 'tug' && msg.tug) applyState(msg.tug) })
  const readState = () => (api.getState ? (api.getState() || {}).tug : null) || null
  applyState(readState())
  stage3d = await buildThree()
  if (!stage3d) {
    ctx2d = build2d()
    if (!ctx2d) { api.toast('拔河舞台初始化失敗，請重新整理'); return }
    setCallout('⚠️ 3D 引擎載入失敗，已切換簡易畫面', 'dim')
  }
  applyState(readState())
  // 主動進房（joinTugRoom 冪等；伺服器用 initData 解析身分，不依賴客戶端 me）
  if (api.post) {
    api.post('tug/join')
      .then((d) => { if (d && d.state && d.state.tug) applyState(d.state.tug) })
      .catch(() => {})
  }
  // bridge 的 boot（me = d.player）可能尚未完成：等到 me 就位後補一次渲染（決定 mySide）
  let waited = 0
  const waitMe = setInterval(() => {
    waited += 150
    const m = api.getMe ? api.getMe() : null
    if ((m && m.uid && m.uid !== myUid) || waited >= 4500) {
      clearInterval(waitMe)
      if (m && m.uid) {
        myUid = m.uid
        applyState(readState())
      }
    }
  }, 150)
})()
`
