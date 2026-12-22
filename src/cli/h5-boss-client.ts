// Boss 對決（2~4 人合作節奏拔河討伐）客戶端（由 /api/arcade/assets/boss.js 動態載入）
// 特色：
//   1. Three.js 偽 3D 討伐舞台：村民隊拉繩 vs 岩魔・古拉（護盾殼／狂暴紅光／震地 Shake）
//   2. 節拍時鐘以「上一拍解析即新節拍」驅動（與伺服器 bossTick 時窗一致），無時鐘漂移
//   3. 節奏判定 Perfect/Good/Miss＋5 張隊卡（齊心聚力/破盾錘/護村/氣合/全村爆發）
//   4. Boss 血條、震地倒數、招式提示；WebAudio 節拍與招式音效；失敗降級 2D canvas
// 伺服器契約見 src/cloud/tugboss.ts；卡牌常量須與 BOSS_CARDS 保持一致

export const BOSS_CLIENT_JS = String.raw`(async () => {
  'use strict'
  const api = window.__ARCADE_BRIDGE__
  if (!api) return
  const $ = (id) => document.getElementById(id)
  const stageEl = $('boss-stage')
  const cv = $('boss-cv')
  if (!stageEl || !cv) return

  // ── 卡牌（與 src/cloud/tugboss.ts 的 BOSS_CARDS 鏡像；順序＝鍵盤 1~5＝HTML 按鈕序）──
  const CARDS = [
    { id: 'power', name: '齊心聚力', emoji: '💥', cost: 2, desc: '本拍全隊輸出 +50%' },
    { id: 'smash', name: '破盾錘', emoji: '🔨', cost: 3, desc: '立即破盾 + 本拍輸出 ×2' },
    { id: 'guard', name: '護村', emoji: '🛡️', cost: 3, desc: '抵銷下一次震地（擊退＋眩暈）' },
    { id: 'surge', name: '氣合', emoji: '🌿', cost: 4, desc: '旗幟向村方 +3' },
    { id: 'ult', name: '全村爆發', emoji: '🔥', cost: 6, desc: '2 拍全隊輸出 ×2（需隊友 3 連 Perfect）' },
  ]
  const FLAG_MAX = 10
  const WIN_FLAG = -8

  // ── 狀態 ──
  let S = null              // 伺服器 BossRoomState
  let myUid = ''
  let prevBeat = -1
  let prevAbility = 'none'
  let downbeatAt = 0        // 當前拍節拍點（ms，performance.now 基準）
  let windowMs = 833        // 拍時窗（來自 state.round.beatWindowMs）
  let beatMs = 833
  let submittedBeatNo = 0   // 已提交的拍序（防重複）
  let lastTappedQuality = null
  let muted = false
  let stage3d = null        // { onState(s) } 或 null（2D 降級）
  let ctx2d = null

  try { myUid = (api.getMe && api.getMe() && api.getMe().uid) || '' } catch { myUid = '' }

  function esc(x) {
    return String(x).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  }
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
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(28, slideTo), t0 + dur)
    g.gain.setValueAtTime(0.0001, t0)
    g.gain.exponentialRampToValueAtTime(gain || 0.12, t0 + 0.012)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
    osc.connect(g); g.connect(masterGain)
    osc.start(t0); osc.stop(t0 + dur + 0.05)
  }
  const sfx = {
    tick(accent) { tone(accent ? 1400 : 950, accent ? 0.07 : 0.045, accent ? 0.1 : 0.055, 'triangle') },
    perfect() { tone(880, 0.14, 0.2, 'sine', 1760); tone(1320, 0.18, 0.1, 'sine', 2640, 0.03) },
    good() { tone(660, 0.1, 0.15, 'sine', 880) },
    miss() { tone(150, 0.16, 0.14, 'sawtooth', 90) },
    card() { tone(520, 0.08, 0.12, 'square'); tone(780, 0.1, 0.1, 'square', null, 0.05) },
    hit() { tone(220, 0.07, 0.1, 'square', 160) },
    slam() { tone(90, 0.5, 0.28, 'sawtooth', 40); tone(60, 0.6, 0.2, 'sine', 32, 0.05) },
    shield() { tone(520, 0.25, 0.1, 'sine', 780); tone(780, 0.3, 0.08, 'sine', 1040, 0.08) },
    rage() { [140, 180, 140, 220].forEach((f, i) => tone(f, 0.14, 0.16, 'sawtooth', null, i * 0.09)) },
    roar() { tone(70, 1.1, 0.3, 'sawtooth', 45); tone(110, 0.9, 0.18, 'square', 60, 0.1) },
    win() { [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, 0.22, 0.18, 'triangle', null, i * 0.11)) },
    lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.24, 0.14, 'sine', null, i * 0.13)) },
  }

  // ── 節拍時鐘：上一拍解析完成即為新節拍點 ──
  function startMatch() {
    downbeatAt = performance.now() + 1800 // 準備節拍（約 2 拍）
    prevBeat = S ? S.round.fightBeat : 0
    submittedBeatNo = prevBeat
    ringPulse = 1
    setCallout('🐲 岩魔・古拉 甦醒了！跟住節拍，全力拉繩！', 'gold')
  }
  function onBeatResolved() {
    downbeatAt = performance.now()
    submittedBeatNo = -1
    ringPulse = 1
  }

  // ── 提交（WS 優先、HTTP 備援，同 tug 遙測模式）──
  function submitBeat(payload) {
    if (api.sendWs && api.isWsOpen && api.isWsOpen()) {
      if (api.sendWs('tugboss/beat', payload)) return true
    }
    api.post('tugboss/beat', payload).then((d) => {
      if (d && d.tugBoss) applyState(d.tugBoss)
    }).catch(() => {})
    return true
  }

  // ── 節奏輸入 ──
  function doTap() {
    if (!S || S.status !== 'playing' || !S.players[myUid]) return
    const now = performance.now()
    const target = S.round.fightBeat + 1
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
    if (!S || S.status !== 'playing' || !S.players[myUid]) return
    const target = S.round.fightBeat + 1
    if (submittedBeatNo === target && lastTappedQuality) { setCallout('🎵 本拍已敲節拍，牌跟下一拍', 'dim'); return }
    const me = S.players[myUid]
    const meta = CARDS.find((c) => c.id === cardId)
    if (!me || !meta || me.energy < meta.cost) { setCallout('⚡ 能量不足', 'dim'); return }
    if (cardId === 'ult' && !S.seatOrder.some((u) => S.players[u] && S.players[u].streak >= 3)) {
      setCallout('全村爆發需要隊友 3 連 Perfect', 'dim'); return
    }
    submitBeat({ card: cardId })
    sfx.card()
    setCallout(meta.emoji + ' ' + meta.name + ' 已出在當前拍', 'gold')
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
    const el = $('boss-callout')
    if (!el) return
    el.textContent = text
    el.className = 'boss-callout show' + (kind && kind !== 'gold' ? ' boss-callout-dim' : '')
  }
  function flashQuality(q) {
    const el = $('boss-quality')
    if (!el) return
    const map = { perfect: ['PERFECT!', 'boss-q-perfect'], good: ['GOOD', 'boss-q-good'], miss: ['MISS', 'boss-q-miss'] }
    const m = map[q] || map.miss
    el.textContent = m[0]
    el.className = m[1] + ' boss-quality-show'
    clearTimeout(flashQuality.t)
    flashQuality.t = setTimeout(() => { el.className = m[1] }, 650)
  }
  function renderHud() {
    if (!S) return
    const st = $('boss-st')
    if (st) {
      if (S.status === 'lobby') {
        const n = S.seatOrder.length
        st.textContent = '🐲 Boss 對決（合作討伐）・' + (n < 2 ? '等待隊友入座（需 2~4 人）' : '隊友就緒！房主按「開始討伐」即開戰')
      } else if (S.status === 'playing') {
        st.textContent = '⚔️ 討伐中・拉繩＝推進旗幟＋輸出傷害・震地前準備好「護村」！'
      } else if (S.winner === 'village') {
        st.textContent = '🏆 討伐成功！岩魔・古拉被全村合力打倒'
      } else {
        st.textContent = '💀 討伐失敗…岩魔把繩拉到了它那邊'
      }
    }
    const rl = $('boss-round-lbl')
    if (rl) {
      if (S.status === 'playing') {
        let txt = '第 ' + S.round.fightBeat + ' 拍・72 BPM'
        const untilSlam = S.boss.slamAt - S.round.fightBeat
        if (S.boss.phase === 'fighting' && untilSlam >= 0 && untilSlam <= 2) txt += '・⚠️ 震地倒數 ' + untilSlam
        if (S.boss.guardArmed) txt += '・🛡️ 護村待機'
        if (S.boss.ultBeats > 0) txt += '・🔥 全村爆發 ×2'
        rl.textContent = txt
      } else if (S.status === 'finished') {
        rl.textContent = '結束・共 ' + S.round.fightBeat + ' 拍'
      } else {
        rl.textContent = '大廳'
      }
    }
    // Boss 血條
    const fill = $('boss-hp-fill'), txt = $('boss-hp-txt')
    const pct = Math.max(0, Math.min(100, (S.boss.hp / S.boss.maxHp) * 100))
    if (fill) fill.style.width = pct + '%'
    if (txt) txt.textContent = Math.ceil(S.boss.hp) + ' / ' + S.boss.maxHp
    // 招式提示
    const ab = $('boss-ability')
    if (ab) {
      if (S.boss.ability === 'shield') { ab.textContent = '🛡️ 護盾・傷害降低'; ab.className = 'boss-ability show shield' }
      else if (S.boss.ability === 'rage') { ab.textContent = '🔥 狂暴・反拉增強'; ab.className = 'boss-ability show rage' }
      else if (S.boss.ability === 'slam') { ab.textContent = '💥 震地！'; ab.className = 'boss-ability show rage' }
      else ab.className = 'boss-ability'
    }
    // 旗位
    const fv = $('boss-flag')
    if (fv) {
      fv.textContent = (S.round.flag >= 0 ? '+' : '') + S.round.flag.toFixed(1)
      fv.className = 'boss-flag-val ' + (S.round.flag > 0.05 ? 'up' : S.round.flag < -0.05 ? 'down' : '')
      if (S.round.flag <= WIN_FLAG) fv.title = '已達 Boss 勝線！'
    }
    // 我的能量＋連擊
    const eMe = $('boss-energy-me')
    if (eMe) {
      const e = S.players[myUid] ? S.players[myUid].energy : 0
      let html = ''
      for (let i = 0; i < 10; i++) html += '<span class="boss-pip' + (i < e ? ' on' : '') + '"></span>'
      eMe.innerHTML = html
    }
    const sk = $('boss-streak')
    if (sk) {
      const me = S.players[myUid]
      sk.textContent = me && me.streak >= 2 ? '🔥 ' + me.streak + ' 連 Perfect' : ''
    }
    // 隊員
    const teamEl = $('boss-team')
    if (teamEl) {
      let html = ''
      for (const uid of S.seatOrder) {
        const p = S.players[uid]
        if (!p) continue
        const cls = 'boss-mate' + (uid === myUid ? ' me' : '') + (p.stunBeats > 0 ? ' stunned' : '')
        html += '<span class="' + cls + '">' + esc(p.name) + (uid === myUid ? '（你）' : '') + (p.stunBeats > 0 ? ' 😵' : '') + '<span class="boss-mate-e">⚡' + p.energy + '</span></span>'
      }
      teamEl.innerHTML = html
    }
    // 卡牌可用性
    const me = S.players[myUid]
    const playing = S.status === 'playing' && !!me
    const ultOk = playing && S.seatOrder.some((u) => S.players[u] && S.players[u].streak >= 3)
    document.querySelectorAll('#boss-cards button[data-card]').forEach((b) => {
      const meta = CARDS.find((c) => c.id === b.dataset.card)
      let ok = playing && me.energy >= meta.cost
      if (ok && meta.id === 'ult') ok = ultOk
      b.disabled = !ok
      b.title = meta.name + '（' + meta.cost + '⚡）：' + meta.desc
    })
    // 結果面板
    const res = $('boss-result')
    if (res) {
      if (S.status === 'finished') {
        const won = S.winner === 'village'
        let html = '<div class="boss-res-card">'
        html += '<div class="boss-res-title">' + (won ? '🏆 討伐成功！' : '💀 討伐失敗…') + '</div>'
        html += '<div class="boss-res-score">' + (won ? '用了 ' : '撐到 ') + S.round.fightBeat + ' 拍・Boss 剩 ' + Math.ceil(S.boss.hp) + ' HP</div>'
        for (const uid of S.seatOrder) {
          const p = S.players[uid]
          if (!p) continue
          html += '<div class="boss-res-row">' + esc(p.name) + (uid === myUid ? '（你）' : '') + '：Perfect ' + p.perfects + ' / Good ' + p.goods + ' / Miss ' + p.misses + (p.stumbles ? ' / 眩暈 ' + p.stumbles : '') + '</div>'
        }
        html += '<div class="boss-res-actions"><button class="btn pri sm" id="boss-again">⚔️ 再戰一場</button><button class="btn sm" id="boss-back">🚪 回大廳</button></div></div>'
        res.innerHTML = html
        res.classList.remove('hidden')
        if (won) sfx.win(); else sfx.lose()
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
    if (S.status === 'lobby' && !S.players[myUid] && S.seatOrder.length < 4) {
      joinInFlight = true
      api.post('tugboss/join').catch(() => {}).then(() => { joinInFlight = false })
    }
  }

  // ── 伺服器狀態應用 ──
  function applyState(s) {
    if (!s) return
    const prevStatus = S ? S.status : null
    S = s
    ensureJoin()
    if (windowMs !== s.round.beatWindowMs) windowMs = s.round.beatWindowMs
    beatMs = Math.round(windowMs)

    if (S.status === 'playing') {
      if (prevStatus !== 'playing' || S.round.fightBeat < prevBeat) {
        startMatch()
      } else if (S.round.fightBeat > prevBeat) {
        onBeatResolved()
        // 本拍回饋（依 lastRecord＋能力轉變）
        const rec = S.lastRecord
        if (rec && S.players[myUid]) {
          const myQ = rec.qualities[myUid]
          if (lastTappedQuality && myQ && myQ !== lastTappedQuality) setCallout('😵 被震地眩暈，本拍判定 ' + myQ.toUpperCase(), 'dim')
          // 隊友出牌（最多列 2 張）
          const mates = Object.keys(rec.cards || {})
            .filter((u) => u !== myUid && rec.cards[u])
            .map((u) => {
              const meta = CARDS.find((c) => c.id === rec.cards[u])
              const nm = S.players[u] ? S.players[u].name : '隊友'
              return meta ? meta.emoji + esc(nm) + '「' + meta.name + '」' : ''
            })
            .filter(Boolean)
          if (mates.length) setCallout(mates.slice(0, 2).join('、') + ' 出牌')
          // 招式（只在能力轉變時叫，避免每拍重複）
          if (rec.ability === 'slam') {
            const guarded = rec.flagAfter - rec.flagBefore > 0
            setCallout(guarded ? '🛡️ 護村抵銷了震地！' : '💥 岩魔震地！全村眩暈一拍')
            sfx.slam()
            triggerShake()
          } else if (rec.ability === 'shield' && prevAbility !== 'shield') {
            setCallout('🛡️ 岩魔展開護盾・2 拍內傷害降低', 'dim')
            sfx.shield()
          } else if (rec.ability === 'rage' && prevAbility !== 'rage') {
            setCallout('🔥 岩魔狂暴了！反拉增強 6 拍', 'dim')
            sfx.rage()
          } else if (rec.damage > 0 && lastTappedQuality) {
            setCallout('⚔️ 本拍傷害 -' + rec.damage.toFixed(1))
          }
        }
      }
    } else {
      lastTappedQuality = null
      submittedBeatNo = -1
      ringPulse = 0
    }
    prevAbility = S.boss.ability
    prevBeat = S.round.fightBeat
    renderHud()
    if (stage3d) stage3d.onState(S)
    if (ctx2d) ctx2d.onState(S)
  }

  // ── 舞台共用動畫狀態 ──
  let ringPulse = 0
  let displayFlag = 0
  let villageLunge = 0
  let shakeT = 0
  let nextTickAt = 0

  function triggerShake() { shakeT = 1 }

  function beatAndAnim(dt, now) {
    if (!S || S.status !== 'playing') return
    // 裝飾節拍器
    if (now < downbeatAt) {
      if (nextTickAt < downbeatAt) {
        const remain = downbeatAt - now
        const k = Math.ceil(remain / beatMs)
        nextTickAt = downbeatAt - k * beatMs
      }
      const cdEl = $('boss-countdown')
      if (cdEl) cdEl.textContent = Math.max(1, Math.ceil((downbeatAt - now) / 1000))
    } else {
      const cdEl = $('boss-countdown')
      if (cdEl) cdEl.textContent = ''
      if (nextTickAt < now - beatMs * 3) nextTickAt = now
      while (now >= nextTickAt) {
        const idx = Math.max(0, Math.round((nextTickAt - downbeatAt) / beatMs))
        sfx.tick(idx % 4 === 0)
        ringPulse = Math.max(ringPulse, idx % 4 === 0 ? 0.9 : 0.5)
        nextTickAt += beatMs
      }
    }
    // 旗幟平滑＋動能衰減
    const target = S ? clamp(S.round.flag, -FLAG_MAX, FLAG_MAX) : 0
    displayFlag += (target - displayFlag) * Math.min(1, dt * 7)
    villageLunge *= Math.exp(-dt * 5)
    ringPulse *= Math.exp(-dt * 3.2)
    shakeT *= Math.exp(-dt * 4)
    // 出拍動能：Perfect/Good 拉繩時衝一下
    if (S.lastRecord && S.round.fightBeat > 0) {
      const rec = S.lastRecord
      if ((rec.qualities && rec.qualities[myUid] === 'perfect') || (rec.damage > 0 && S.round.fightBeat <= prevBeat)) {
        villageLunge = Math.max(villageLunge, rec.damage > 0 ? 0.8 : 0.4)
      }
    }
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
    renderer.toneMappingExposure = 1.1
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap

    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0x170f20)
    scene.fog = new THREE.Fog(0x170f20, 30, 80)
    const camera = new THREE.PerspectiveCamera(48, 16 / 9, 0.1, 140)
    camera.position.set(0, 5.4, 16.5)
    camera.lookAt(0, 1.8, 0)

    scene.add(new THREE.HemisphereLight(0x8a7bb8, 0x241a2e, 0.75))
    const sun = new THREE.DirectionalLight(0xffd9a8, 1.35)
    sun.position.set(-10, 14, 8)
    sun.castShadow = true
    sun.shadow.mapSize.set(1024, 1024)
    sun.shadow.camera.left = -22; sun.shadow.camera.right = 22
    sun.shadow.camera.top = 16; sun.shadow.camera.bottom = -16
    scene.add(sun)
    const moon = new THREE.Mesh(new THREE.CircleGeometry(2.4, 32), new THREE.MeshBasicMaterial({ color: 0xd8c8ff, fog: false }))
    moon.position.set(-14, 11, -46)
    scene.add(moon)

    // 地面（村方草地＋Boss 方岩地）
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(140, 90), new THREE.MeshStandardMaterial({ color: 0x2a2135, roughness: 1 }))
    ground.rotation.x = -Math.PI / 2
    ground.receiveShadow = true
    scene.add(ground)
    const meadow = new THREE.Mesh(new THREE.PlaneGeometry(26, 10), new THREE.MeshStandardMaterial({ color: 0x2c4a38, roughness: 1 }))
    meadow.rotation.x = -Math.PI / 2
    meadow.position.set(-14, 0.012, 0)
    meadow.receiveShadow = true
    scene.add(meadow)
    // 中線＋敗北線
    const mkLine = (x, color) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 3.6), new THREE.MeshBasicMaterial({ color }))
      m.rotation.x = -Math.PI / 2
      m.position.set(x, 0.024, 0)
      scene.add(m)
    }
    mkLine(0, 0xd8e2e8)
    mkLine(-8, 0xff6b5d) // Boss 勝線（旗 <= -8 敗）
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
    const clothGeo = new THREE.PlaneGeometry(1.5, 0.95, 10, 4)
    const clothBase = clothGeo.attributes.position.array.slice()
    const cloth = new THREE.Mesh(
      clothGeo,
      new THREE.MeshStandardMaterial({ color: 0x59c26f, roughness: 0.8, side: THREE.DoubleSide }),
    )
    cloth.position.set(0.78, 2.85, 0)
    cloth.castShadow = true
    flagGroup.add(cloth)
    scene.add(flagGroup)

    // 村民（最多 4 人；顏色依座位）
    const VILLAGE_COLORS = [0x4fc08d, 0x5aa9e6, 0xe6a13f, 0xc06fd4]
    function makeVillager(color) {
      const g = new THREE.Group()
      const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.75 })
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.62, 4, 12), bodyMat)
      body.position.y = 0.95
      body.castShadow = true
      g.add(body)
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.27, 16, 12), new THREE.MeshStandardMaterial({ color: 0xf2c9a0, roughness: 0.6 }))
      head.position.y = 1.62
      head.castShadow = true
      g.add(head)
      const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.07, 8, 16), new THREE.MeshStandardMaterial({ color, roughness: 0.75 }))
      scarf.position.y = 1.42
      scarf.rotation.x = Math.PI / 2.4
      g.add(scarf)
      for (const side of [-1, 1]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.1, 0.5, 8), new THREE.MeshStandardMaterial({ color: 0x2e3440, roughness: 0.9 }))
        leg.position.set(0.14 * side, 0.25, 0)
        g.add(leg)
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.62, 8), bodyMat)
        arm.position.set(0.42, 1.18, 0.15 * side)
        arm.rotation.z = Math.PI / 2 - 0.35
        arm.castShadow = true
        g.add(arm)
      }
      const spark = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe066 }))
      spark.position.y = 2.05
      spark.visible = false
      g.add(spark)
      return { group: g, bodyMat, spark, phase: Math.random() * 6.28 }
    }
    const SPOTS = [
      { x: 0, z: 0 }, { x: 1.5, z: -0.85 }, { x: 1.5, z: 0.85 }, { x: 3, z: 0 },
    ]
    const villagers = []
    for (let i = 0; i < 4; i++) {
      const v = makeVillager(VILLAGE_COLORS[i % 4])
      v.group.position.set(-13 + SPOTS[i].x, 0, SPOTS[i].z)
      v.group.rotation.y = Math.PI
      v.group.userData.home = { x: v.group.position.x, z: v.group.position.z }
      v.group.visible = i < (S ? S.seatOrder.length : 2)
      scene.add(v.group)
      villagers.push(v)
    }

    // 岩魔・古拉（程序化石魔）
    const boss = new THREE.Group()
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x6b5578, roughness: 0.9, flatShading: true })
    const legGeo = new THREE.BoxGeometry(1.5, 1.9, 1.2)
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, rockMat)
      leg.position.set(0.2, 0.95, 1.1 * side)
      leg.castShadow = true
      boss.add(leg)
    }
    const torso = new THREE.Mesh(new THREE.DodecahedronGeometry(2.4, 0), rockMat)
    torso.position.set(0, 3.4, 0)
    torso.scale.set(1, 1.15, 0.95)
    torso.castShadow = true
    boss.add(torso)
    const head = new THREE.Mesh(new THREE.DodecahedronGeometry(1.2, 0), rockMat)
    head.position.set(-0.7, 5.9, 0)
    head.castShadow = true
    boss.add(head)
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffb347 })
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), eyeMat)
      eye.position.set(-1.55, 6.05, 0.5 * side)
      boss.add(eye)
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.8, 6), rockMat)
      horn.position.set(-0.5, 7.2, 0.75 * side)
      horn.rotation.z = 0.5
      boss.add(horn)
    }
    // 巨臂（朝繩索）
    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 3.1, 8), rockMat)
      arm.position.set(-2.4, 3.4, 1.1 * side)
      arm.rotation.z = Math.PI / 2.6
      arm.rotation.y = 0.2 * side
      arm.castShadow = true
      boss.add(arm)
      const fist = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), rockMat)
      fist.position.set(-3.6, 2.2, 0.75 * side)
      fist.castShadow = true
      boss.add(fist)
    }
    // 護盾殼
    const shieldShell = new THREE.Mesh(
      new THREE.SphereGeometry(5.4, 24, 18),
      new THREE.MeshBasicMaterial({ color: 0x7fd4ff, transparent: true, opacity: 0.16, side: THREE.DoubleSide }),
    )
    shieldShell.position.y = 3.8
    shieldShell.visible = false
    boss.add(shieldShell)
    // 狂暴火焰環
    const fireRing = new THREE.Mesh(
      new THREE.TorusGeometry(3.6, 0.35, 10, 32),
      new THREE.MeshBasicMaterial({ color: 0xff5d3d, transparent: true, opacity: 0.7 }),
    )
    fireRing.rotation.x = -Math.PI / 2
    fireRing.position.y = 0.12
    fireRing.visible = false
    boss.add(fireRing)
    // 震地衝擊環
    const shock = new THREE.Mesh(
      new THREE.RingGeometry(0.5, 0.72, 40),
      new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0, side: THREE.DoubleSide }),
    )
    shock.rotation.x = -Math.PI / 2
    shock.position.y = 0.05
    boss.add(shock)
    boss.position.set(13, 0, 0)
    boss.rotation.y = Math.PI // 面向 -x（村方）
    boss.scale.setScalar(0.3) // 開場演出：從地下升起
    scene.add(boss)

    // 繩索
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
    const ropeP0 = new THREE.Vector3(-11.8, 1.05, 0)
    const ropeP2 = new THREE.Vector3(9.4, 2.2, 0)
    const ropeP1 = new THREE.Vector3(0, 0.85, 0)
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
    const pMat = new THREE.PointsMaterial({ color: 0xd8b48a, size: 0.14, transparent: true, opacity: 0.85 })
    const particles = new THREE.Points(pGeo, pMat)
    scene.add(particles)
    function burstDust(x, z, color, n) {
      let used = 0
      for (let i = 0; i < P_N && used < (n || 26); i++) {
        if (pLife[i] > 0) continue
        pLife[i] = 0.55 + Math.random() * 0.4
        pPos[i * 3] = x + (Math.random() - 0.5) * 3
        pPos[i * 3 + 1] = 0.15 + Math.random() * 0.5
        pPos[i * 3 + 2] = z + (Math.random() - 0.5) * 2.2
        pVel[i * 3] = (Math.random() - 0.5) * 2.4
        pVel[i * 3 + 1] = 1.2 + Math.random() * 1.8
        pVel[i * 3 + 2] = (Math.random() - 0.5) * 1.6
        used++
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
    let entranceT = 1 // Boss 升起動畫
    let damageFlash = 0

    function frame() {
      rafId = requestAnimationFrame(frame)
      const now = performance.now()
      const dt = Math.min(0.05, (now - lastT) / 1000)
      lastT = now
      const t = now / 1000
      const st = lastState
      const playing = st && st.status === 'playing'

      // Boss 開場升起
      if (playing) entranceT = Math.min(1, entranceT + dt * 1.2)
      else entranceT = Math.max(0, entranceT - dt * 2)
      const e = entranceT
      const bossHomeX = 13 - (playing ? clamp(displayFlag, -FLAG_MAX, FLAG_MAX) * 0.3 : 0)
      boss.position.x += (bossHomeX - boss.position.x) * Math.min(1, dt * 6)
      boss.scale.setScalar(0.3 + 0.7 * e)
      boss.position.y = (1 - e) * -2.2
      // Boss 呼吸＋狂暴
      const rage = playing && st.boss.ability === 'rage'
      const breathe = 1 + Math.sin(t * (rage ? 5 : 1.8)) * (rage ? 0.04 : 0.015)
      torso.scale.set(breathe, 1.15 * breathe, 0.95 * breathe)
      const flash = damageFlash > 0.02 ? damageFlash : 0
      damageFlash *= Math.exp(-dt * 6)
      rockMat.emissive.setHex(rage ? 0x8a1a12 : 0x000000)
      rockMat.emissiveIntensity = (rage ? 0.55 + Math.sin(t * 9) * 0.15 : 0) + flash * 0.8
      shieldShell.visible = playing && st.boss.shieldBeats > 0
      if (shieldShell.visible) {
        shieldShell.material.opacity = 0.12 + Math.sin(t * 4) * 0.05
        shieldShell.rotation.y += dt * 0.6
      }
      fireRing.visible = rage
      if (fireRing.visible) {
        fireRing.scale.setScalar(1 + Math.sin(t * 6) * 0.06)
        fireRing.material.opacity = 0.5 + Math.sin(t * 8) * 0.2
      }
      // 震地衝擊環
      if (shakeT > 0.05) {
        const k = 1 - shakeT
        shock.scale.setScalar(1 + k * 9)
        shock.material.opacity = shakeT * 0.8
      } else shock.material.opacity = 0
      // Boss 眼睛閃爍
      eyeMat.color.setHex(st && st.boss.raged ? 0xff5d3d : 0xffb347)

      // 村民（顯示實際人數）
      const seatN = st ? st.seatOrder.length : 2
      const vCx = -13 + (playing ? clamp(displayFlag, -FLAG_MAX, FLAG_MAX) * 0.12 : 0) - villageLunge * 0.5
      villagers.forEach((v, i) => {
        v.group.visible = i < Math.max(1, seatN)
        const home = v.group.userData.home
        v.group.position.x = vCx + (home.x - (-13)) + (Math.random() - 0.5) * 0.02
        v.group.position.z = home.z
        v.group.rotation.z = 0.3 + villageLunge * 0.24
        v.group.position.y = Math.sin(t * 3 + v.phase) * 0.04
        const uid = st && st.seatOrder[i]
        const p = uid && st ? st.players[uid] : null
        const stunned = !!(p && p.stunBeats > 0)
        if (stunned) v.group.rotation.z += Math.sin(t * 14 + v.phase) * 0.18
        const ultOn = playing && st.boss.ultBeats > 0
        v.spark.visible = !!(p && (p.streak >= 3 || ultOn))
        if (v.spark.visible) v.spark.scale.setScalar(1 + Math.sin(t * 10) * 0.3)
        v.bodyMat.emissive.setHex(ultOn ? 0xff7733 : 0x000000)
        v.bodyMat.emissiveIntensity = ultOn ? 0.5 + Math.sin(t * 8) * 0.2 : 0
      })

      // 旗幟位置（正＝村方＝左）
      const fx = playing ? clamp(-displayFlag, -8, 8) : 0
      flagGroup.position.x += (fx - flagGroup.position.x) * Math.min(1, dt * 8)
      const posAttr = clothGeo.attributes.position
      const speed = 6 + Math.abs(displayFlag) * 0.4
      for (let i = 0; i < posAttr.count; i++) {
        const bx = clothBase[i * 3]
        const by = clothBase[i * 3 + 1]
        posAttr.setZ(i, Math.sin(bx * 3 + t * speed) * 0.07 * (1 + by))
      }
      posAttr.needsUpdate = true

      // 繩索
      ropeP0.set(vCx + 1.2, 1.05 + villageLunge * 0.1, 0)
      ropeP2.set(boss.position.x - 3.4, 2.2, 0)
      ropeP1.set(fx * 1.05, 0.85, 0)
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

      // 攝影機（微視差＋震動）
      const shx = shakeT > 0.02 ? (Math.random() - 0.5) * shakeT * 0.9 : 0
      const shy = shakeT > 0.02 ? (Math.random() - 0.5) * shakeT * 0.6 : 0
      camera.position.x += (displayFlag * 0.35 + shx - camera.position.x) * Math.min(1, dt * 5)
      camera.position.y += (5.4 + shy - camera.position.y) * Math.min(1, dt * 5)
      camera.lookAt(0, 1.8, 0)

      beatAndAnim(dt, now)
      renderer.render(scene, camera)
    }

    let rafId = 0
    let prevBeat3 = -1
    const api3d = {
      onState(s) {
        lastState = s
        if (s && s.status === 'playing') {
          if (s.round.fightBeat > prevBeat3 && prevBeat3 >= 0 && s.lastRecord) {
            const rec = s.lastRecord
            if (rec.damage > 0) {
              damageFlash = Math.min(1, 0.3 + rec.damage / 12)
              burstDust(boss.position.x - 3, 0, 0xffd9a0, 18)
              sfx.hit()
            }
            if (rec.ability === 'slam') burstDust(boss.position.x, 0, 0xcbb28a, 30)
          }
          // 我方出拍衝拉
          if (s.lastRecord && s.lastRecord.qualities && (s.lastRecord.qualities[myUid] === 'perfect' || s.lastRecord.qualities[myUid] === 'good')) {
            villageLunge = Math.max(villageLunge, 0.7)
          }
        } else {
          villageLunge = 0
          entranceT = Math.max(0, entranceT - 0.1)
        }
        prevBeat3 = s && s.status === 'playing' ? s.round.fightBeat : -1
      },
      resize,
      dispose() {
        cancelAnimationFrame(rafId)
        if (ro) ro.disconnect()
        renderer.dispose()
      },
    }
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
    let rafId = 0
    let lastT = performance.now()
    function frame() {
      rafId = requestAnimationFrame(frame)
      const now = performance.now()
      const dt = Math.min(0.05, (now - lastT) / 1000)
      lastT = now
      const t = now / 1000
      const w = stageEl.clientWidth || 640
      const h = stageEl.clientHeight || 360
      const s = lastState
      const shx = shakeT > 0.02 ? (Math.random() - 0.5) * shakeT * 8 : 0
      ctx.save()
      ctx.translate(shx, shakeT > 0.02 ? (Math.random() - 0.5) * shakeT * 6 : 0)
      const sky = ctx.createLinearGradient(0, 0, 0, h)
      sky.addColorStop(0, '#1d1430')
      sky.addColorStop(0.7, '#2a2135')
      sky.addColorStop(1, '#241c2e')
      ctx.fillStyle = sky
      ctx.fillRect(-10, -10, w + 20, h + 20)
      const horizon = h * 0.5
      ctx.fillStyle = '#31503c'
      ctx.fillRect(-10, horizon, w * 0.5 + 10, h - horizon)
      ctx.fillStyle = '#2a2135'
      ctx.fillRect(w * 0.5, horizon, w * 0.5 + 10, h - horizon)
      const cx = w / 2
      const flag = displayFlag
      const fx = cx - (flag / 10) * w * 0.28
      // 敗北線
      ctx.strokeStyle = 'rgba(255,107,93,.6)'
      ctx.beginPath(); ctx.moveTo(cx - w * 0.28, horizon); ctx.lineTo(cx - w * 0.33, h); ctx.stroke()
      // 村民
      const seatN = s ? s.seatOrder.length : 2
      const vx = cx - w * 0.34 - flag * 0.01 * w - villageLunge * w * 0.02
      for (let i = 0; i < Math.max(1, seatN); i++) {
        const px = vx + i * w * 0.018
        const py = horizon + (i % 2) * h * 0.05 + h * 0.06
        const r = Math.min(w, h) * 0.035
        ctx.fillStyle = ['#4fc08d', '#5aa9e6', '#e6a13f', '#c06fd4'][i % 4]
        ctx.beginPath(); ctx.arc(px, py, r, 0, 6.28); ctx.fill()
        ctx.fillStyle = '#f2c9a0'
        ctx.beginPath(); ctx.arc(px, py - r * 1.3, r * 0.6, 0, 6.28); ctx.fill()
      }
      // 岩魔
      const bx = cx + w * 0.34 + flag * 0.02 * w
      const br = Math.min(w, h) * 0.16
      ctx.fillStyle = '#6b5578'
      ctx.beginPath(); ctx.arc(bx, horizon - br * 0.5, br, 0, 6.28); ctx.fill()
      ctx.beginPath(); ctx.arc(bx - br * 0.3, horizon - br * 1.4, br * 0.55, 0, 6.28); ctx.fill()
      ctx.fillStyle = s && s.boss.raged ? '#ff5d3d' : '#ffb347'
      ctx.beginPath(); ctx.arc(bx - br * 0.5, horizon - br * 1.5, br * 0.12, 0, 6.28); ctx.fill()
      ctx.beginPath(); ctx.arc(bx - br * 0.1, horizon - br * 1.5, br * 0.12, 0, 6.28); ctx.fill()
      // 護盾
      if (s && s.boss.shieldBeats > 0) {
        ctx.strokeStyle = 'rgba(127,212,255,' + (0.35 + Math.sin(t * 4) * 0.15).toFixed(2) + ')'
        ctx.lineWidth = 3
        ctx.beginPath(); ctx.arc(bx, horizon - br * 0.5, br * 1.5, 0, 6.28); ctx.stroke()
      }
      // 繩索＋旗
      ctx.strokeStyle = '#c9a06a'
      ctx.lineWidth = Math.max(2, Math.min(w, h) * 0.012)
      ctx.beginPath()
      ctx.moveTo(vx, horizon + h * 0.05)
      ctx.quadraticCurveTo(fx, horizon - h * 0.02, bx - br, horizon)
      ctx.stroke()
      ctx.strokeStyle = '#d8dee9'
      ctx.beginPath(); ctx.moveTo(fx, horizon + h * 0.02); ctx.lineTo(fx, horizon - h * 0.2); ctx.stroke()
      ctx.fillStyle = '#59c26f'
      ctx.beginPath()
      ctx.moveTo(fx, horizon - h * 0.2)
      ctx.lineTo(fx + w * 0.06 + Math.sin(t * 6) * 2, horizon - h * 0.17)
      ctx.lineTo(fx, horizon - h * 0.13)
      ctx.closePath(); ctx.fill()
      if (ringPulse > 0.02) {
        ctx.strokeStyle = 'rgba(255,209,102,' + (ringPulse * 0.7).toFixed(2) + ')'
        ctx.lineWidth = 3
        ctx.beginPath()
        ctx.arc(fx, horizon, (1 + ringPulse * 1.6) * Math.min(w, h) * 0.05, 0, 6.28)
        ctx.stroke()
      }
      ctx.restore()
      beatAndAnim(dt, now)
    }
    rafId = requestAnimationFrame(frame)
    return {
      onState(s) { lastState = s },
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
    if (api.getCurrentTab && api.getCurrentTab() !== 'boss') return
    if (e.repeat) return
    if (e.code === 'Space' || e.code === 'KeyJ') {
      e.preventDefault()
      doTap()
    } else if (/^Digit[1-5]$/.test(e.code)) {
      const idx = Number(e.code.slice(5)) - 1
      if (CARDS[idx]) doCard(CARDS[idx].id)
    }
  })

  document.querySelectorAll('#boss-cards button[data-card]').forEach((b) => {
    b.addEventListener('click', (e) => {
      e.currentTarget.blur()
      doCard(b.dataset.card)
    })
  })

  const btnStart = $('boss-start')
  if (btnStart) btnStart.addEventListener('click', () => {
    btnStart.blur()
    api.post('tugboss/start').then((d) => {
      if (!d.ok) api.toast(d.error || '開始失敗（需 2~4 人）')
      else api.toast('⚔️ 討伐開始，跟住節拍！')
    }).catch(() => api.toast('開始失敗'))
  })
  const btnLeave = $('boss-leave')
  if (btnLeave) btnLeave.addEventListener('click', () => {
    btnLeave.blur()
    if (S && S.status === 'playing' && !confirm('現在離場等同棄權，Boss 將直接获胜！確定要離開嗎？')) return
    api.post('tugboss/leave').then((d) => { if (d && !d.ok) api.toast(d.error || '離開失敗') }).catch(() => api.toast('離開失敗'))
  })
  const btnReset = $('boss-reset')
  if (btnReset) btnReset.addEventListener('click', () => {
    btnReset.blur()
    if (S && S.status === 'playing' && !confirm('討伐進行中，重置將回到大廳！確定？')) return
    api.post('tugboss/reset').then((d) => { if (d && !d.ok) api.toast(d.error || '重置失敗') }).catch(() => api.toast('重置失敗'))
  })
  const btnShare = $('boss-share')
  if (btnShare) btnShare.addEventListener('click', () => {
    btnShare.blur()
    api.post('tugboss/share').then((d) => api.toast(d && d.ok ? '📣 戰報已公佈到群組！' : (d && d.error) || '公佈失敗')).catch(() => api.toast('公佈失敗'))
  })
  const btnMute = $('boss-mute')
  if (btnMute) btnMute.addEventListener('click', (e) => {
    e.currentTarget.blur()
    muted = !muted
    btnMute.textContent = muted ? '🔇 音效：關' : '🔊 音效：開'
    if (!muted) sfx.tick(true)
  })
  document.addEventListener('click', (e) => {
    const again = e.target.closest && e.target.closest('#boss-again')
    if (again) {
      api.post('tugboss/start').then((d) => { if (!d.ok) api.toast(d.error || '再戰失敗（需 2~4 人就位）') }).catch(() => api.toast('再戰失敗'))
    }
    const back = e.target.closest && e.target.closest('#boss-back')
    if (back) api.post('tugboss/reset').catch(() => {})
  })

  if (api.onSfxChange) api.onSfxChange((on) => { if (!on) muted = true })

  // ── 啟動（先掛 hook 再建舞台）──
  window.__BOSS_ON_STATE__ = (s) => applyState(s)
  window.__BOSS_DEBUG__ = () => ({ S, myUid, downbeatAt, windowMs, submittedBeatNo, lastTappedQuality })
  if (api.onWsMessage) api.onWsMessage((msg) => { if (msg && msg.type === 'tugboss' && msg.tugBoss) applyState(msg.tugBoss) })
  const readState = () => (api.getState ? (api.getState() || {}).tugBoss : null) || null
  applyState(readState())
  stage3d = await buildThree()
  if (!stage3d) {
    ctx2d = build2d()
    if (!ctx2d) { api.toast('討伐舞台初始化失敗，請重新整理'); return }
    setCallout('⚠️ 3D 引擎載入失敗，已切換簡易畫面', 'dim')
  }
  applyState(readState())
  if (api.post) {
    api.post('tugboss/join')
      .then((d) => { if (d && d.state && d.state.tugBoss) applyState(d.state.tugBoss) })
      .catch(() => {})
  }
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
