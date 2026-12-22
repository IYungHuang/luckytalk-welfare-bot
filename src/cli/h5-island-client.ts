// 100% 純 Three.js 黏土核心 × 層次紙藝（Clay × Layered Papercraft）浮空幸運島主客戶端
// 由 h5-island-shaders.ts、h5-island-landmarks.ts 與主場景片段組合匯出為 ISLAND_CLIENT_JS
// 規則：禁止外部模型或點陣貼圖；String.raw 內禁止出現反引號或 dollar-brace 插值

import { ISLAND_LANDMARKS_JS } from './h5-island-landmarks.js'
import { ISLAND_SCULPT_JS } from './h5-island-sculpt.js'
import { ISLAND_SHADERS_JS } from './h5-island-shaders.js'

const ISLAND_CLIENT_HEAD = String.raw`(async () => {
  'use strict'
  const api = window.__ARCADE_BRIDGE__
  if (!api) return

  const $ = (id) => document.getElementById(id)
  const cv = $('island-cv')
  const stage = $('island-stage')
  const labelsEl = $('island-labels')
  const loadingEl = $('isl-loading')
  const actionEl = $('isl-action')
  const shopEl = $('island-shop')
  const shopListEl = $('isl-shop-list')
  if (!cv || !stage) return

  function showLoadingError(title, detail) {
    if (!loadingEl) return
    loadingEl.style.display = 'flex'
    loadingEl.textContent = ''
    const box = document.createElement('div')
    const head = document.createElement('b')
    head.textContent = title
    box.appendChild(head)
    if (detail) {
      const sub = document.createElement('div')
      sub.style.marginTop = '6px'
      sub.style.fontSize = '12px'
      sub.style.opacity = '0.85'
      sub.textContent = detail
      box.appendChild(sub)
    }
    loadingEl.appendChild(box)
  }

  let THREE
  try {
    THREE = await import('/api/arcade/assets/three.module.js?v=1')
    if (window.__ARCADE_VEIL__ && typeof window.__ARCADE_VEIL__.set === 'function') {
      window.__ARCADE_VEIL__.set('isl-loading', 42, '熱氣球緩緩升起，橋樑與燈塔亮起微光…', '42% · 島嶼正甦醒中')
    }
  } catch (err) {
    showLoadingError('⚠️ 3D 島嶼載入失敗', String(err && err.message ? err.message : err))
    return
  }

  // ── 存檔狀態（星幣、釣魚、漂流瓶、飼料、已解鎖建設）──
  const SAVE_KEY = 'luckytalk_island_v1'
  const normalizeStageId = (raw) => (raw === 'dusk' || raw === 'night' || raw === 'day' ? raw : 'day')
  let save = { coins: 25, fish: 0, bottles: 0, feed: 0, upgrades: {}, timeStage: 'day' }
  try {
    const raw = localStorage.getItem(SAVE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object') {
        save = {
          coins: typeof parsed.coins === 'number' && isFinite(parsed.coins) ? Math.max(0, Math.floor(parsed.coins)) : 25,
          fish: typeof parsed.fish === 'number' ? Math.max(0, Math.floor(parsed.fish)) : 0,
          bottles: typeof parsed.bottles === 'number' ? Math.max(0, Math.floor(parsed.bottles)) : 0,
          feed: typeof parsed.feed === 'number' ? Math.max(0, Math.floor(parsed.feed)) : 0,
          upgrades: parsed.upgrades && typeof parsed.upgrades === 'object' ? parsed.upgrades : {},
          timeStage: normalizeStageId(parsed.timeStage),
        }
        if (Array.isArray(parsed.caughtFish)) save.caughtFish = parsed.caughtFish
      }
    }
  } catch {}
  function persistSave() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)) } catch {}
    updateStatsHud()
  }
  function updateStatsHud() {
    const cEl = $('isl-coins'), fEl = $('isl-fish'), bEl = $('isl-bottles'), fdEl = $('isl-feed'), fhFd = $('isl-fh-feed-btn')
    if (cEl) cEl.textContent = String(save.coins)
    if (fEl) fEl.textContent = String(save.fish)
    if (bEl) bEl.textContent = String(save.bottles)
    if (fdEl) fdEl.textContent = String(save.feed)
    if (fhFd) fhFd.textContent = '🌾 撒餌 (' + save.feed + ')'
  }
  updateStatsHud()

  // ── WebAudio 溫潤音效 ──
  function playChime(freq, dur, type, vol) {
    if (!api.sfxOn || !api.sfxOn()) return
    const ctx = api.getAudioCtx && api.getAudioCtx()
    if (!ctx) return
    try {
      const now = ctx.currentTime
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = type || 'sine'
      osc.frequency.setValueAtTime(freq, now)
      gain.gain.setValueAtTime(vol || 0.08, now)
      gain.gain.exponentialRampToValueAtTime(0.0008, now + (dur || 0.16))
      osc.connect(gain); gain.connect(ctx.destination)
      osc.start(now); osc.stop(now + (dur || 0.16) + 0.02)
    } catch {}
  }
  function playChord(freqs, dur, type, vol) {
    if (!freqs || !freqs.length) return
    for (let i = 0; i < freqs.length; i++) {
      const f = freqs[i]
      setTimeout(() => playChime(f, dur || 0.24, type || 'sine', vol || 0.05), i * 48)
    }
  }
  function playCoinSfx() {
    playChime(784, 0.10, 'triangle', 0.07)
    setTimeout(() => playChime(1046.5, 0.18, 'sine', 0.08), 55)
  }
  function playSplashSfx() {
    playChime(320, 0.14, 'sine', 0.06)
    setTimeout(() => playChime(210, 0.18, 'triangle', 0.05), 40)
  }
  function playFanfareSfx() {
    ;[523.25, 659.25, 783.99, 1046.5].forEach((f, i) => setTimeout(() => playChime(f, 0.22, 'triangle', 0.08), i * 70))
  }

  // ── 浮空群島地形高度與可行走範圍（主島半徑 15.6 m + 3 座衛星島 + 3 座主題天橋）──
  const ISLAND_R = 15.6
  const POND_X = 3.65, POND_Z = 9.20, POND_R = 2.69
  const POND_B_X = 7.47, POND_B_Z = 7.67, POND_B_R = 1.71
  const POND_N_X = 5.85, POND_N_Z = 8.31, POND_N_R = 1.23
  const FEED_STAND_X = -3.85, FEED_STAND_Z = 8.85, FEED_STAND_R = 2.35
  const PIER_HALF_W = 0.72
  const PIER_Z_MIN = POND_Z - POND_R - 0.65
  const PIER_Z_MAX = POND_Z + POND_R + 0.65
  const POND_BLOCK_R = POND_R + 0.34
  const SATELLITE_ISLANDS = [
    { id: 'gaming', name: '🎮 遊樂衛星島', cx: -28.2, cz: -4.0, r: 9.2, baseY: 1.05, spawnX: -23.4, spawnZ: -3.0 },
    { id: 'aquarium_isle', name: '🐠 水岸生態島', cx: 21.8, cz: 13.6, r: 6.6, baseY: 0.78, spawnX: 19.2, spawnZ: 11.4 },
    { id: 'homestead', name: '🏡 家園建設島', cx: 22.0, cz: -17.2, r: 8.6, baseY: 1.18, spawnX: 18.6, spawnZ: -14.5 },
  ]
  const SKY_BRIDGES = [
    { id: 'main_to_gaming', style: 'arcade', islandId: 'gaming', ax: -14.77, az: -2.09, bx: -19.71, bz: -2.80, halfW: 1.35, archH: 0.52, startY: 0.82, endY: 1.05 },
    { id: 'main_to_aquarium', style: 'aqua', islandId: 'aquarium_isle', ax: 12.66, az: 7.90, bx: 16.73, bz: 10.43, halfW: 1.25, archH: 0.44, startY: 0.82, endY: 0.78 },
    { id: 'main_to_homestead', style: 'cottage', islandId: 'homestead', ax: 11.75, az: -9.19, bx: 15.71, bz: -12.28, halfW: 1.30, archH: 0.50, startY: 0.83, endY: 1.18 },
  ]
  const CONSTRUCTION_PLOTS = [
    { id: 'my_home', islandId: 'homestead', x: 24.0, z: -19.7, w: 4.0, d: 3.4, label: '🏡 我的家（即將開放）', msg: '🏡 預留給未來的「我的家」！屆時可自由擺設多個水族箱與家具' },
    { id: 'plot_a', islandId: 'homestead', x: 18.4, z: -20.1, w: 3.2, d: 2.8, label: '🔨 建設空地 A', msg: '🔨 預留建設空地 A，未來可解鎖專屬設施或花園' },
    { id: 'plot_b', islandId: 'homestead', x: 25.4, z: -14.1, w: 3.2, d: 2.8, label: '🌱 建設空地 B', msg: '🌱 預留建設空地 B，未來可解鎖農場／溫室互動' },
    { id: 'game_plot', islandId: 'gaming', x: -25.0, z: 0.4, w: 3.6, d: 3.0, label: '🎮 未來遊戲預留地', msg: '🎮 未來新遊戲館預留地！' },
  ]
  function getRegionId(x, z) {
    if (Math.hypot(x, z) <= ISLAND_R - 0.72) return 'main'
    for (let i = 0; i < SATELLITE_ISLANDS.length; i++) {
      const s = SATELLITE_ISLANDS[i]
      if (Math.hypot(x - s.cx, z - s.cz) <= s.r - 0.65) return s.id
    }
    return 'bridge'
  }
  function bridgeThresholdPts(b) {
    const vx = b.bx - b.ax, vz = b.bz - b.az
    const len = Math.hypot(vx, vz) || 1
    const ux = vx / len, uz = vz / len
    return {
      main: { x: b.ax - ux * 0.55, z: b.az - uz * 0.55 },
      sat: { x: b.bx + ux * 0.55, z: b.bz + uz * 0.55 },
    }
  }
  function isNearSkyBridgeMouth(x, z, pad) {
    const extra = pad !== undefined ? pad : 0.62
    for (let i = 0; i < SKY_BRIDGES.length; i++) {
      const b = SKY_BRIDGES[i]
      const vx = b.bx - b.ax, vz = b.bz - b.az
      const lenSq = vx * vx + vz * vz || 1
      const t = ((x - b.ax) * vx + (z - b.az) * vz) / lenSq
      if (t < -0.26 || t > 1.26) continue
      const px = b.ax + vx * t, pz = b.az + vz * t
      if (Math.hypot(x - px, z - pz) <= b.halfW + extra) return true
    }
    return false
  }
  function isOnPondPier(x, z) {
    return Math.abs(x - POND_X) <= PIER_HALF_W + 0.18 && z >= PIER_Z_MIN - 0.12 && z <= PIER_Z_MAX + 0.12
  }
  function planArchipelagoRoute(fromX, fromZ, toX, toZ) {
    const rFrom = getRegionId(fromX, fromZ)
    const rTo = getRegionId(toX, toZ)
    if (rTo === 'bridge') {
      const toSb = skyBridgeSample(toX, toZ, 0.9)
      if (!toSb) return []
      const toTh = bridgeThresholdPts(toSb.bridge)
      if (rFrom === 'bridge') {
        const curSb = skyBridgeSample(fromX, fromZ, 0.9)
        if (!curSb || curSb.bridge.id === toSb.bridge.id) return []
        return [bridgeThresholdPts(curSb.bridge).main, toTh.main]
      }
      if (rFrom === 'main') return [toTh.main]
      if (rFrom === toSb.bridge.islandId) return [toTh.sat]
      const bOut = SKY_BRIDGES.find((b) => b.islandId === rFrom)
      if (bOut) {
        const outTh = bridgeThresholdPts(bOut)
        return [outTh.sat, outTh.main, toTh.main]
      }
      return [toTh.main]
    }
    if (rFrom === rTo) return []
    const pts = []
    if (rFrom === 'bridge') {
      const curSb = skyBridgeSample(fromX, fromZ, 0.9)
      const curB = curSb ? curSb.bridge : SKY_BRIDGES[0]
      const curTh = bridgeThresholdPts(curB)
      if (rTo === curB.islandId) {
        pts.push(curTh.sat)
        return pts
      }
      pts.push(curTh.main)
      if (rTo !== 'main') {
        const bIn = SKY_BRIDGES.find((b) => b.islandId === rTo)
        if (bIn) {
          const inTh = bridgeThresholdPts(bIn)
          pts.push(inTh.main, inTh.sat)
        }
      }
      return pts
    }
    if (rFrom !== 'main') {
      const bOut = SKY_BRIDGES.find((b) => b.islandId === rFrom)
      if (bOut) {
        const outTh = bridgeThresholdPts(bOut)
        pts.push(outTh.sat, outTh.main)
      }
    }
    if (rTo !== 'main') {
      const bIn = SKY_BRIDGES.find((b) => b.islandId === rTo)
      if (bIn) {
        const inTh = bridgeThresholdPts(bIn)
        pts.push(inTh.main, inTh.sat)
      }
    }
    return pts
  }
  function routeMainSegmentAroundPond(ax, az, bx, bz) {
    const northMouth = { x: POND_X, z: PIER_Z_MIN - 0.36 }
    const southMouth = { x: POND_X, z: PIER_Z_MAX + 0.36 }
    const nwCorner = { x: POND_X - POND_R - 0.68, z: PIER_Z_MIN - 0.48 }
    const neCorner = { x: POND_B_X + 0.85, z: POND_B_Z - POND_B_R - 0.68 }
    const swCorner = { x: POND_X - POND_R - 0.68, z: POND_Z + POND_R + 0.55 }
    const southEastMid = { x: POND_N_X + 0.45, z: POND_Z + POND_R + 0.45 }
    const seCorner = { x: POND_B_X + POND_B_R + 0.72, z: POND_B_Z + POND_B_R + 0.42 }
    const eastClear = { x: POND_B_X + POND_B_R + 0.78, z: POND_B_Z - 0.25 }
    const segClear = (x0, z0, x1, z1) => {
      if (Math.abs(x0 - POND_X) < 0.28 && Math.abs(x1 - POND_X) < 0.28) return true
      for (let k = 1; k < 16; k++) {
        const uu = k / 16
        const sx = x0 + (x1 - x0) * uu
        const sz = z0 + (z1 - z0) * uu
        if (pondSignedDist(sx, sz) < 0.32) return false
        if (Math.abs(sx - POND_X) < PIER_HALF_W + 0.24 && sz > PIER_Z_MIN - 0.12 && sz < PIER_Z_MAX + 0.12) return false
      }
      return true
    }
    let cutsPond = false
    for (let s = 1; s < 16; s++) {
      const u = s / 16
      const sx = ax + (bx - ax) * u
      const sz = az + (bz - az) * u
      if (pondSignedDist(sx, sz) < 0.32) { cutsPond = true; break }
      if (Math.abs(sx - POND_X) < PIER_HALF_W + 0.24 && sz > PIER_Z_MIN - 0.12 && sz < PIER_Z_MAX + 0.12) { cutsPond = true; break }
    }
    if (!cutsPond) return []
    const cands = [
      [northMouth, southMouth],
      [southMouth, northMouth],
      [nwCorner],
      [neCorner],
      [eastClear],
      [seCorner],
      [nwCorner, neCorner],
      [neCorner, nwCorner],
      [nwCorner, swCorner],
      [swCorner, nwCorner],
      [neCorner, eastClear],
      [eastClear, neCorner],
      [southEastMid, seCorner],
      [seCorner, southEastMid],
      [swCorner, southEastMid, seCorner],
      [seCorner, southEastMid, swCorner],
    ]
    let best = null, bestLen = Infinity
    for (let ci = 0; ci < cands.length; ci++) {
      const wp = cands[ci]
      let ok = true, len = 0, px = ax, pz = az
      for (let wi = 0; wi < wp.length; wi++) {
        const p = wp[wi]
        if (Math.hypot(p.x, p.z) > ISLAND_R - 0.85) { ok = false; break }
        if (!segClear(px, pz, p.x, p.z)) { ok = false; break }
        len += Math.hypot(p.x - px, p.z - pz)
        px = p.x; pz = p.z
      }
      if (ok && segClear(px, pz, bx, bz)) {
        len += Math.hypot(bx - px, bz - pz)
        if (len < bestLen) { bestLen = len; best = wp }
      }
    }
    return best ? best.map((p) => ({ x: p.x, z: p.z })) : []
  }
  function planIslandWalkRoute(fromX, fromZ, toX, toZ) {
    const northMouth = { x: POND_X, z: PIER_Z_MIN - 0.34 }
    const southMouth = { x: POND_X, z: PIER_Z_MAX + 0.34 }
    const northDeckIn = { x: POND_X, z: PIER_Z_MIN + 0.14 }
    const southDeckIn = { x: POND_X, z: PIER_Z_MAX - 0.14 }
    const polyLen = (ax, az, wps, bx, bz) => {
      let len = 0, px = ax, pz = az
      for (let i = 0; i < wps.length; i++) {
        len += Math.hypot(wps[i].x - px, wps[i].z - pz)
        px = wps[i].x; pz = wps[i].z
      }
      return len + Math.hypot(bx - px, bz - pz)
    }
    const pickBestPierMouth = (ax, az, tx, tz) => {
      const nDet = routeMainSegmentAroundPond(ax, az, northMouth.x, northMouth.z)
      const sDet = routeMainSegmentAroundPond(ax, az, southMouth.x, southMouth.z)
      const nLen = polyLen(ax, az, nDet, northMouth.x, northMouth.z) + Math.hypot(tx - northMouth.x, tz - northMouth.z)
      const sLen = polyLen(ax, az, sDet, southMouth.x, southMouth.z) + Math.hypot(tx - southMouth.x, tz - southMouth.z)
      if (sLen < nLen) return { detour: sDet, mouth: southMouth, deckIn: southDeckIn }
      return { detour: nDet, mouth: northMouth, deckIn: northDeckIn }
    }
    const pts = []
    let curX = fromX, curZ = fromZ
    const rTo = getRegionId(toX, toZ)
    const startOnPier = isOnPondPier(curX, curZ)
    const endOnPier = isOnPondPier(toX, toZ)
    // 1. 若出發點正在池塘拱橋上且終點不在橋上：依後續目標距離選最近橋頭離開，避免橫撞欄杆
    if (startOnPier && !endOnPier) {
      const crossProbe = planArchipelagoRoute(curX, curZ, toX, toZ)
      const aim = crossProbe.length > 0 ? crossProbe[0] : { x: toX, z: toZ }
      const nD = Math.hypot(aim.x - northMouth.x, aim.z - northMouth.z)
      const sD = Math.hypot(aim.x - southMouth.x, aim.z - southMouth.z)
      const goSouth = rTo === 'main' ? (sD < nD) : (sD + 0.35 < nD)
      const exitPt = goSouth ? southMouth : northMouth
      pts.push({ x: exitPt.x, z: exitPt.z })
      curX = exitPt.x
      curZ = exitPt.z
    }
    // 2. 跨島或點在天橋上：主島段都必須繞開 8 字池塘與橋護欄（含出發段與抵達主島後的終點段）
    const cross = planArchipelagoRoute(curX, curZ, toX, toZ)
    if (cross.length > 0) {
      if (getRegionId(curX, curZ) === 'main') {
        const detour = routeMainSegmentAroundPond(curX, curZ, cross[0].x, cross[0].z)
        for (let i = 0; i < detour.length; i++) pts.push(detour[i])
      }
      for (let i = 0; i < cross.length; i++) pts.push(cross[i])
      curX = cross[cross.length - 1].x
      curZ = cross[cross.length - 1].z
      if (rTo !== 'main') return pts
    }
    // 3. 主島終點段：若終點在池塘拱橋上，先繞過池塘抵達最近橋頭再沿橋面中線走上橋
    if (rTo === 'main' && endOnPier) {
      if (!startOnPier || cross.length > 0) {
        const entry = pickBestPierMouth(curX, curZ, toX, toZ)
        for (let i = 0; i < entry.detour.length; i++) pts.push(entry.detour[i])
        pts.push({ x: entry.mouth.x, z: entry.mouth.z })
        pts.push({ x: entry.deckIn.x, z: entry.deckIn.z })
      }
      return pts
    }
    // 4. 主島一般地面移動：檢查直線是否切入池塘或拱橋護欄，選最短安全繞行路徑
    if (getRegionId(curX, curZ) === 'main' && rTo === 'main') {
      const detour = routeMainSegmentAroundPond(curX, curZ, toX, toZ)
      for (let i = 0; i < detour.length; i++) pts.push(detour[i])
    }
    return pts
  }
  function skyBridgeSample(x, z, pad) {
    const extra = pad || 0
    for (let i = 0; i < SKY_BRIDGES.length; i++) {
      const b = SKY_BRIDGES[i]
      const vx = b.bx - b.ax, vz = b.bz - b.az
      const lenSq = vx * vx + vz * vz
      const t = ((x - b.ax) * vx + (z - b.az) * vz) / lenSq
      if (t < -0.28 || t > 1.28) continue
      const px = b.ax + vx * t, pz = b.az + vz * t
      const perp = Math.hypot(x - px, z - pz)
      const flare = (t < 0.14 ? smoothstep(0.14, -0.20, t) : t > 0.86 ? smoothstep(0.86, 1.20, t) : 0) * 1.15
      if (perp <= b.halfW + flare + extra) {
        const u = Math.max(0, Math.min(1, t))
        const deckY = b.startY * (1 - u) + b.endY * u + Math.sin(u * Math.PI) * b.archH
        const rampIn = t < 0 ? Math.max(0, 1 + t / 0.24) : t > 1 ? Math.max(0, 1 - (t - 1) / 0.24) : 1
        const flareFade = perp > b.halfW ? Math.max(0, 1 - (perp - b.halfW) / Math.max(0.01, flare + Math.max(0, extra))) : 1
        const w = rampIn * flareFade
        const y = w >= 0.999 ? deckY : terrainHeightAt(x, z) * (1 - w) + deckY * w
        return { bridge: b, t, u, perp, flare, y, px, pz }
      }
    }
    return null
  }
  function findSatelliteIsland(x, z) {
    for (let i = 0; i < SATELLITE_ISLANDS.length; i++) {
      const s = SATELLITE_ISLANDS[i]
      if (Math.hypot(x - s.cx, z - s.cz) <= s.r + 0.4) return s
    }
    return null
  }
  function _smin(a, b, k) {
    const h = Math.max(k - Math.abs(a - b), 0.0) / k
    return Math.min(a, b) - h * h * k * 0.25
  }
  function pondSignedDist(x, z) {
    const d1 = Math.hypot(x - POND_X, z - POND_Z) - POND_R
    const d2 = Math.hypot(x - POND_B_X, z - POND_B_Z) - POND_B_R
    const d3 = Math.hypot(x - POND_N_X, z - POND_N_Z) - POND_N_R
    return _smin(_smin(d1, d2, 0.49), d3, 0.44)
  }
  function bridgeDeckY(z) {
    const u = Math.max(0, Math.min(1, (z - PIER_Z_MIN) / Math.max(0.01, PIER_Z_MAX - PIER_Z_MIN)))
    const base = 0.88 * (1 - u) + 0.84 * u
    return base + Math.sin(u * Math.PI) * 0.38
  }
  function terrainHeightAt(x, z) {
    const sat = findSatelliteIsland(x, z)
    if (sat) {
      const dr = Math.hypot(x - sat.cx, z - sat.cz)
      const rim = smoothstep(sat.r - 1.6, sat.r - 0.1, dr)
      const mound = (fbm(x * 0.24 + 1.7, z * 0.24 - 3.3, 3) - 0.5) * 0.22
      return sat.baseY + mound * (1.0 - rim * 0.8)
    }
    const r = Math.hypot(x, z)
    const plazaFlat = 1.0 - smoothstep(2.1, 4.4, r)
    const hillD = Math.hypot(x * 0.88, z + 7.8)
    const northHill = (1.0 - smoothstep(2.0, 5.8, hillD)) * 1.45
    const pondDip = (1.0 - smoothstep(-0.4, 0.65, pondSignedDist(x, z))) * 0.46
    const n = (fbm(x * 0.22 + 4.2, z * 0.22 - 2.1, 3) - 0.5) * 0.26 * (1.0 - plazaFlat)
    const rimBlend = smoothstep(ISLAND_R - 1.9, ISLAND_R - 0.1, r)
    let h = 0.88 + northHill - pondDip + n
    h = h * (1.0 - plazaFlat * 0.85) + 0.96 * (plazaFlat * 0.85)
    h = h * (1.0 - rimBlend) + 0.80 * rimBlend
    return h
  }
  for (let _bi = 0; _bi < SKY_BRIDGES.length; _bi++) {
    const _b = SKY_BRIDGES[_bi]
    _b.startY = terrainHeightAt(_b.ax, _b.az) + 0.03
    _b.endY = terrainHeightAt(_b.bx, _b.bz) + 0.03
  }
  function heightAt(x, z) {
    if (Math.abs(x - POND_X) <= 0.96 && z >= PIER_Z_MIN && z <= PIER_Z_MAX) return bridgeDeckY(z)
    const sb = skyBridgeSample(x, z, 0.05)
    if (sb) return sb.y
    return terrainHeightAt(x, z)
  }
  // 靜態圓形碰撞體 [x, z, radius]：防止玩家、NPC、小動物與星幣穿模噴泉／地標／樹幹／路燈
  const STATIC_OBSTACLES = [
    // 主島：噴泉、鐘樓排行、茶屋、烘焙坊、飼料攤、樹與路燈
    [0.0, 0.0, 2.12],
    [0.0, -7.95, 1.75],
    [7.5, 1.3, 1.46],
    [-4.3, 6.3, 1.34],
    [-2.38, 6.66, 0.60],
    [-3.85, 8.85, 0.64],
    [-3.9, -4.3, 0.38],
    [4.0, -4.2, 0.38],
    [-10.8, 4.4, 0.38],
    [11.0, 4.2, 0.38],
    [-10.2, -3.1, 0.38],
    [10.1, -5.3, 0.38],
    [-4.1, -9.2, 0.38],
    [4.1, -9.2, 0.38],
    [-2.7, -2.9, 0.28],
    [2.8, -2.6, 0.28],
    [-2.4, 3.6, 0.28],
    // 遊樂衛星島：賽車工坊、鋼鐵哨站、方塊魔法小屋
    [-29.78, 0.0, 1.68],
    [-32.04, 0.0, 0.86],
    [-31.7, -7.34, 1.24],
    [-32.62, -5.84, 0.62],
    [-30.88, -5.90, 0.68],
    [-25.7, -8.4, 1.35],
    // 水岸生態島：島嶼水族館
    [22.5, 13.8, 1.55],
  ]
  function isWalkable(x, z) {
    for (let i = 0; i < STATIC_OBSTACLES.length; i++) {
      const ob = STATIC_OBSTACLES[i]
      if (Math.hypot(x - ob[0], z - ob[1]) < ob[2]) return false
    }
    if (typeof dynamicObstacles !== 'undefined') {
      for (let i = 0; i < dynamicObstacles.length; i++) {
        const dob = dynamicObstacles[i]
        if (dob.active() && Math.hypot(x - dob.x, z - dob.z) < dob.r) return false
      }
    }
    if (Math.abs(x - POND_X) <= PIER_HALF_W && z >= PIER_Z_MIN && z <= PIER_Z_MAX) return true
    if (typeof skyBridgeSample !== 'undefined' && skyBridgeSample(x, z, -0.05)) return true
    if (typeof SATELLITE_ISLANDS !== 'undefined') {
      for (let i = 0; i < SATELLITE_ISLANDS.length; i++) {
        const s = SATELLITE_ISLANDS[i]
        if (Math.hypot(x - s.cx, z - s.cz) <= s.r - 0.65) return true
      }
    }
    if (pondSignedDist(x, z) < 0.34) return false
    return Math.hypot(x, z) <= ISLAND_R - 0.72
  }
`

const ISLAND_CLIENT_BODY = String.raw`
  // ── 輕量事件匯流排（未來季節事件／新互動擴充核心）──
  const islandEventListeners = new Map()
  const islandEvents = {
    on(evt, fn) {
      if (!evt || typeof fn !== 'function') return () => {}
      let set = islandEventListeners.get(evt)
      if (!set) { set = new Set(); islandEventListeners.set(evt, set) }
      set.add(fn)
      return () => set.delete(fn)
    },
    emit(evt, payload) {
      const set = islandEventListeners.get(evt)
      if (!set) return
      for (const fn of set) {
        try { fn(payload) } catch {}
      }
    },
  }

  // ── 渲染器（try/catch 保護＋SRGBColorSpace＋NoToneMapping 交由 HDR 管線調色）──
  let renderer
  try {
    renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' })
  } catch (err) {
    showLoadingError('⚠️ WebGL 初始化失敗', String(err && err.message ? err.message : '瀏覽器未啟用 WebGL 加速'))
    return
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.NoToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap

  const scene = new THREE.Scene()
  scene.fog = null

  try {
    const pmremGen = new THREE.PMREMGenerator(renderer)
    const envScene = new THREE.Scene()
    envScene.background = new THREE.Color('#d6cbbd')
    const topBox = new THREE.Mesh(new THREE.PlaneGeometry(18, 18), new THREE.MeshBasicMaterial({ color: '#f4ebda', side: THREE.DoubleSide }))
    topBox.position.set(0, 10, 0); topBox.rotation.x = Math.PI * 0.5
    const warmRim = new THREE.Mesh(new THREE.PlaneGeometry(16, 12), new THREE.MeshBasicMaterial({ color: '#ffcf8e', side: THREE.DoubleSide }))
    warmRim.position.set(-12, 5, -9); warmRim.lookAt(0, 0, 0)
    const coolFill = new THREE.Mesh(new THREE.PlaneGeometry(14, 10), new THREE.MeshBasicMaterial({ color: '#bfd7f2', side: THREE.DoubleSide }))
    coolFill.position.set(12, 6, 10); coolFill.lookAt(0, 0, 0)
    const gBounce = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), new THREE.MeshBasicMaterial({ color: '#6b5540', side: THREE.DoubleSide }))
    gBounce.position.set(0, -8, 0); gBounce.rotation.x = -Math.PI * 0.5
    envScene.add(topBox, warmRim, coolFill, gBounce)
    scene.environment = pmremGen.fromScene(envScene, 0.04).texture
    pmremGen.dispose()
  } catch {}

  const camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.2, 260)

  const shaders = createIslandShaders(THREE, renderer, scene, camera)
  const {
    hdrPipeline,
    patchPapercraftMat,
    clayMat,
    paperMat,
    brassMat,
    darkIronMat,
    creamClayMat,
    walnutMat,
    navyClayMat,
    burgundyClayMat,
    vertexClayMat,
    vertexPaperMat,
    skyUniforms,
    createShallowWaterSim,
    createWaterMaterial,
  } = shaders

  function syncSize() {
    const w = Math.max(320, stage.clientWidth || 800)
    const h = Math.max(260, stage.clientHeight || 500)
    renderer.setSize(w, h, false)
    hdrPipeline.resize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  syncSize()
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => syncSize())
    ro.observe(stage)
  }
  window.addEventListener('resize', syncSize)

  // ── 固定燈光集合（啟動後絕不增刪燈光或切換 visible/castShadow）──
  const hemiLight = new THREE.HemisphereLight('#fff4de', '#5d4735', 0.56)
  scene.add(hemiLight)
  const sunLight = new THREE.DirectionalLight('#fff2d6', 2.15)
  sunLight.position.set(16, 26, 18)
  sunLight.castShadow = true
  sunLight.shadow.mapSize.set(2048, 2048)
  sunLight.shadow.camera.near = 2
  sunLight.shadow.camera.far = 80
  sunLight.shadow.camera.left = -21
  sunLight.shadow.camera.right = 21
  sunLight.shadow.camera.top = 21
  sunLight.shadow.camera.bottom = -21
  sunLight.shadow.bias = -0.0004
  scene.add(sunLight)
  const rimLight = new THREE.DirectionalLight('#ffd38e', 0.62)
  rimLight.position.set(-20, 11, -16)
  scene.add(rimLight)
  const plazaFillLight = new THREE.PointLight('#ffaa44', 0.0, 18, 1.6)
  plazaFillLight.position.set(0, 4.2, 0)
  scene.add(plazaFillLight)

  const nightGlowMats = []
  function regNightGlow(mat, nightIntensity, dayIntensity, duskIntensity) {
    const nI = nightIntensity !== undefined ? nightIntensity : 2.4
    const dI = dayIntensity !== undefined ? dayIntensity : 0.0
    const uI = duskIntensity !== undefined ? duskIntensity : (dI * 0.35 + nI * 0.65)
    nightGlowMats.push({ mat, day: dI, dusk: uI, night: nI })
    return mat
  }

  // ── 核心地形：230+ 岩塊底座＋紙藝扇貝崖緣飾帶＋64 瓣苔綠草唇＋連續藤蔓與層次剪紙葉 ──
  const baseYard = createClayYard(THREE)
  const paperYard = createPaperYard(THREE)
  const rockCols = ['#6b5a4e', '#56473d', '#7c695b', '#463931', '#877262']
  const rings = [
    { y: 0.42, r: 12.78, n: 52, sz: [1.18, 0.62, 0.98] },
    { y: -0.22, r: 12.18, n: 48, sz: [1.24, 0.68, 1.04] },
    { y: -0.92, r: 11.10, n: 42, sz: [1.30, 0.72, 1.08] },
    { y: -1.65, r: 9.54, n: 36, sz: [1.34, 0.75, 1.14] },
    { y: -2.42, r: 7.38, n: 28, sz: [1.36, 0.76, 1.16] },
    { y: -3.15, r: 4.74, n: 20, sz: [1.34, 0.78, 1.16] },
    { y: -3.72, r: 2.22, n: 12, sz: [1.26, 0.78, 1.16] },
  ]
  rings.forEach((rg, ri) => {
    for (let i = 0; i < rg.n; i++) {
      const a = (i / rg.n) * Math.PI * 2 + ri * 0.27 + (hash2(i, ri) - 0.5) * 0.08
      const rr = rg.r + (hash2(ri * 11, i) - 0.5) * 0.42
      const sx = rg.sz[0] * (0.85 + hash2(i, ri + 3) * 0.35)
      const sy = rg.sz[1] * (0.82 + hash2(i + 7, ri) * 0.35)
      const sz = rg.sz[2] * (0.85 + hash2(ri, i + 5) * 0.35)
      baseYard.rock(
        [Math.cos(a) * rr, rg.y + (hash2(i * 3, ri) - 0.5) * 0.18, Math.sin(a) * rr],
        0.92,
        rockCols[(i + ri * 2) % rockCols.length],
        [sx, sy, sz],
        [hash2(i, ri) * 0.3, -a + hash2(ri, i) * 0.5, hash2(i, 9) * 0.25],
        0.46
      )
    }
  })
  // 核心內部暗岩塊（徹底封住岩縫，絕不透光）
  baseYard.cyl([0, -1.6, 0], 12.1, 2.6, 4.4, 28, '#2f241e', null, 0.55)

  // 紙藝崖緣扇貝飾帶＋黃銅鉚釘（清晰探出於 76 瓣苔綠草唇下方）
  paperYard.addRibbon(ISLAND_R - 0.35, ISLAND_R + 0.52, 38, 0.24, 0.13, '#4e6a32', [0, 0.38, 0], null, 144, { layerIdx: 1, ao: 0.18 })
  paperYard.addRibbon(ISLAND_R - 0.45, ISLAND_R + 0.38, 38, 0.16, 0.10, '#3d5428', [0, 0.27, 0], null, 144, { layerIdx: 2, ao: 0.22 })
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2 + Math.PI / 40
    baseYard.sphere([Math.cos(a) * (ISLAND_R + 0.50), 0.27, Math.sin(a) * (ISLAND_R + 0.50)], 0.072, '#c9943d', [1, 0.75, 1], null, 0.14)
  }

  // 76 瓣垂墜圓潤苔綠草皮唇緣（避開 3 座跨島天橋橋口，絕不穿模橋面）
  const turfCols = ['#587c2f', '#668c39', '#496a25']
  for (let i = 0; i < 76; i++) {
    const a = (i / 76) * Math.PI * 2
    const rr = ISLAND_R - 0.22 + (hash2(i, 41) - 0.5) * 0.22
    const wx = Math.cos(a) * rr
    const wz = Math.sin(a) * rr
    if (isNearSkyBridgeMouth(wx, wz, 0.65)) continue
    const sc = 0.85 + hash2(i, 19) * 0.35
    baseYard.sphere(
      [wx, 0.68 + (hash2(i, 23) - 0.5) * 0.10, wz],
      0.68,
      turfCols[i % 3],
      [1.18 * sc, 0.68 * sc, 1.05 * sc],
      null,
      0.38
    )
  }

  // D1 修復：16 條清晰垂掛岩碗外側的連續木質藤蔓（TubeGeometry）＋沿線三層摺疊剪紙葉扇與紙藝小花
  const leafShape = new THREE.Shape()
  leafShape.moveTo(0, 0)
  leafShape.quadraticCurveTo(0.18, 0.14, 0.02, 0.38)
  leafShape.quadraticCurveTo(-0.16, 0.16, 0, 0)
  leafShape.closePath()
  const blossomShape = new THREE.Shape()
  for (let p = 0; p < 5; p++) {
    const pa = (p / 5) * Math.PI * 2
    const ox = Math.cos(pa) * 0.12, oy = Math.sin(pa) * 0.12
    const ix = Math.cos(pa + Math.PI / 5) * 0.05, iy = Math.sin(pa + Math.PI / 5) * 0.05
    if (p === 0) blossomShape.moveTo(ox, oy)
    else blossomShape.lineTo(ox, oy)
    blossomShape.lineTo(ix, iy)
  }
  blossomShape.closePath()

  const vineLeafCols = ['#577e2e', '#6f963d', '#c86b35', '#dba046']
  const blossomCols = ['#ece2cf', '#e28574']
  function bowlRadiusAtY(y) {
    if (y >= 0.35) return ISLAND_R - 0.05
    const u = Math.max(0, Math.min(1, (0.35 - y) / 4.1))
    return (ISLAND_R - 0.05) * (1 - u * u * 0.60) + 0.18
  }
  for (let v = 0; v < 20; v++) {
    const baseA = (v / 20) * Math.PI * 2 + 0.12
    const tipY = -2.5 - (v % 3) * 0.50
    const ctrlPts = []
    for (let s = 0; s <= 5; s++) {
      const frac = s / 5
      const yy = 0.28 * (1 - frac) + tipY * frac
      const ang = baseA + Math.sin(frac * 4.2 + v * 1.1) * 0.06
      const rr = bowlRadiusAtY(yy) + 0.32 + (v % 2) * 0.06
      ctrlPts.push([Math.cos(ang) * rr, yy, Math.sin(ang) * rr])
    }
    baseYard.tube(ctrlPts, 0.044, '#5a3d28', 18, 6, 0.28)

    const curve = new THREE.CatmullRomCurve3(ctrlPts.map((pt) => new THREE.Vector3(pt[0], pt[1], pt[2])))
    const nodeCnt = 7 + (v % 3)
    for (let k = 1; k <= nodeCnt; k++) {
      const u = k / (nodeCnt + 0.35)
      const pt = curve.getPoint(u)
      const sideSign = k % 2 === 0 ? 1 : -1
      const angOut = Math.atan2(pt.x, pt.z)
      for (let fan = -1; fan <= 1; fan++) {
        paperYard.addExtrudedShape(leafShape, {
          pos: [pt.x + Math.sin(angOut) * (0.02 + Math.abs(fan) * 0.02), pt.y - Math.abs(fan) * 0.03, pt.z + Math.cos(angOut) * (0.02 + Math.abs(fan) * 0.02)],
          rot: [0.36 + fan * 0.18, angOut + sideSign * 0.50 + fan * 0.38, sideSign * 0.58 + fan * 0.24],
          scale: [0.86 + (k % 2) * 0.18 - Math.abs(fan) * 0.12, 0.86 + (k % 2) * 0.18 - Math.abs(fan) * 0.12, 1],
          depth: 0.026,
          bevelThickness: 0.005,
          bevelSize: 0.004,
          color: vineLeafCols[(v + k + fan + 4) % vineLeafCols.length],
          layerIdx: Math.abs(fan),
        })
      }
      if (k % 3 === 1) {
        paperYard.addExtrudedShape(blossomShape, {
          pos: [pt.x + Math.sin(angOut) * 0.09, pt.y + 0.03, pt.z + Math.cos(angOut) * 0.09],
          rot: [-0.25, angOut, 0],
          scale: [0.92, 0.92, 1],
          depth: 0.025,
          bevelThickness: 0.004,
          bevelSize: 0.003,
          color: blossomCols[(v + k) % blossomCols.length],
          center: true,
          layerIdx: 0,
        })
      }
    }
  }

  // 48 顆圓潤砂岩踏腳石板＋鵝卵石圍邊＋紅傘小蘑菇＋層次剪紙蕨叢野花
  const stoneCols = ['#d1c2aa', '#bfab90', '#dbd0bc']
  const steppingStones = []
  function addSteppingPath(tx, tz, count) {
    for (let i = 1; i <= count; i++) {
      const u = i / (count + 1)
      const px = tx * u + Math.sin(u * 5.0) * 0.25, pz = tz * u
      if (pondSignedDist(px, pz) < 0.45) continue
      const sRad = 0.46 + (i % 2) * 0.1
      const sTopY = heightAt(px, pz) + 0.10
      baseYard.cyl([px, heightAt(px, pz) + 0.03, pz], 0.42 + (i % 2) * 0.1, sRad, 0.14, 9, stoneCols[i % 3], [0, i * 1.2, 0], 0.32)
      steppingStones.push([px, pz, sRad, sTopY])
    }
  }
  ;[[-14.1, -2.0, 8], [12.0, 7.5, 8], [11.1, -8.7, 8], [7.5, 1.3, 7], [-4.3, 6.3, 6], [0, -7.8, 7], [POND_X, PIER_Z_MIN - 0.35, 5]].forEach(([x, z, c]) => addSteppingPath(x, z, c))

  // 8 字型雙池塘鵝卵石岸邊（自動略過交界連通腰部與南北兩側木橋口）
  for (let i = 0; i < 32; i++) {
    const a = (i / 32) * Math.PI * 2
    const px = POND_X + Math.cos(a) * (POND_R + 0.12)
    const pz = POND_Z + Math.sin(a) * (POND_R + 0.12)
    if (pondSignedDist(px, pz) < -0.02) continue
    if (Math.abs(px - POND_X) < 1.12 && (pz < POND_Z - 1.2 || pz > POND_Z + 1.2)) continue
    baseYard.rock([px, heightAt(px, pz) + 0.08, pz], 0.36, stoneCols[i % 3], [1.15, 0.65, 0.95], [0.2, -a, 0.1], 0.38)
  }
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2
    const px = POND_B_X + Math.cos(a) * (POND_B_R + 0.12)
    const pz = POND_B_Z + Math.sin(a) * (POND_B_R + 0.12)
    if (pondSignedDist(px, pz) < -0.02) continue
    baseYard.rock([px, heightAt(px, pz) + 0.08, pz], 0.32, stoneCols[i % 3], [1.12, 0.62, 0.92], [0.2, -a, 0.1], 0.38)
  }
  for (const [mx, mz] of [[-2.9, 5.0], [2.2, 4.1], [-4.9, -2.5], [5.3, -2.1], [-2.2, -5.4], [2.3, -5.6]]) {
    if (pondSignedDist(mx, mz) < 0.48) continue
    const my = heightAt(mx, mz)
    baseYard.cyl([mx, my + 0.12, mz], 0.06, 0.08, 0.24, 7, '#e8dcc6', null, 0.3)
    baseYard.sphere([mx, my + 0.26, mz], 0.18, '#c94c38', [1.1, 0.72, 1.1], null, 0.25)
    baseYard.sphere([mx + 0.07, my + 0.34, mz + 0.06], 0.04, '#ece2cf', null, null, 0)
  }

  // 層次剪紙蕨葉簇與野花（樹旁、池畔、草坪點綴）
  const flowerSpots = [
    [-3.4, -3.7], [3.6, -3.5], [-10.0, 3.8], [10.2, 3.5],
    [-9.2, -2.6], [9.4, -2.4], [1.0, 6.2], [6.8, 5.6],
    [-1.7, 6.0], [3.4, 3.3], [-4.5, -8.1], [4.5, -8.1],
  ]
  const wfColors = ['#e5989b', '#e8c468', '#ece2cf', '#8db8d9']
  flowerSpots.forEach(([fx, fz], idx) => {
    if (pondSignedDist(fx, fz) < 0.48) return
    const fy = heightAt(fx, fz) + 0.02
    for (let f = 0; f < 4; f++) {
      const fa = (f / 4) * Math.PI * 2 + idx * 0.5
      paperYard.addExtrudedShape(leafShape, {
        pos: [fx + Math.cos(fa) * 0.08, fy, fz + Math.sin(fa) * 0.08],
        rot: [-1.05, fa, 0],
        scale: [0.95, 0.95, 1],
        depth: 0.024,
        color: f % 2 ? '#466b27' : '#5c8534',
        layerIdx: f % 2,
      })
    }
    paperYard.addExtrudedShape(blossomShape, {
      pos: [fx, fy + 0.16, fz],
      rot: [-Math.PI * 0.38, idx * 0.9, 0],
      scale: [1.15, 1.15, 1],
      depth: 0.026,
      color: wfColors[idx % wfColors.length],
      center: true,
      layerIdx: 0,
    })
  })

  const baseMesh = new THREE.Mesh(baseYard.finish(), vertexClayMat)
  baseMesh.castShadow = true
  baseMesh.receiveShadow = true
  scene.add(baseMesh)

  const paperDecoMesh = new THREE.Mesh(paperYard.finish(), vertexPaperMat)
  paperDecoMesh.castShadow = true
  paperDecoMesh.receiveShadow = true
  scene.add(paperDecoMesh)

  // D2 修復：深邃富有層次的日間草坪＋暖砂岩廣場
  const topGrid = new THREE.PlaneGeometry(ISLAND_R * 2.04, ISLAND_R * 2.04, 64, 64)
  topGrid.rotateX(-Math.PI * 0.5)
  const tPos = topGrid.attributes.position, tCol = new Float32Array(tPos.count * 3)
  const cTmp = new THREE.Color()
  const mCol1 = new THREE.Color('#577e2e')
  const mCol2 = new THREE.Color('#3d5c20')
  const plazaCol = new THREE.Color('#d8cab2')
  const soilCol = new THREE.Color('#7a6046')
  for (let i = 0; i < tPos.count; i++) {
    let x = tPos.getX(i), z = tPos.getZ(i)
    const r = Math.hypot(x, z)
    if (r > ISLAND_R - 0.15) { x = (x / r) * (ISLAND_R - 0.15); z = (z / r) * (ISLAND_R - 0.15); tPos.setX(i, x); tPos.setZ(i, z) }
    tPos.setY(i, terrainHeightAt(x, z))
    const n = fbm(x * 0.35, z * 0.35, 3)
    cTmp.copy(mCol1).lerp(mCol2, n * 0.85)
    if (r < 3.15) cTmp.lerp(plazaCol, (1.0 - smoothstep(2.2, 3.15, r)) * 0.90)
    const dp = pondSignedDist(x, z)
    if (dp < 0.38) cTmp.lerp(soilCol, (1.0 - smoothstep(-0.2, 0.38, dp)) * 0.85)
    tCol[i * 3] = cTmp.r; tCol[i * 3 + 1] = cTmp.g; tCol[i * 3 + 2] = cTmp.b
  }
  topGrid.setAttribute('color', new THREE.BufferAttribute(tCol, 3))
  topGrid.computeVertexNormals()
  const islandMesh = new THREE.Mesh(topGrid, vertexClayMat)
  islandMesh.receiveShadow = true
  islandMesh.castShadow = true
  scene.add(islandMesh)

  // ── 浮空群島：3 座衛星島 ＋ 3 座依主題客製材質的天橋 ＋ 4 塊預留建設空地 ──
  const archipelagoGroup = new THREE.Group()
  scene.add(archipelagoGroup)
  const plotHitMeshes = []
  const plotLabelEntries = []

  // 建置衛星浮空島（沿用黏土岩碗＋紙雕扇貝飾帶＋黃銅鉚釘＋垂墜草唇）
  const satRockCols = ['#6c513e', '#594232', '#7e604b', '#4d3a2c']
  const satTurfCols = ['#587c2f', '#668c39', '#496a25']
  for (let si = 0; si < SATELLITE_ISLANDS.length; si++) {
    const sat = SATELLITE_ISLANDS[si]
    const sy = createClayYard(THREE)
    const spy = createPaperYard(THREE)
    const sr = sat.r
    const by = sat.baseY
    // 核心岩碗
    sy.cyl([sat.cx, by - 1.9, sat.cz], sr * 0.88, sr * 0.22, 3.6, 20, '#30241d', null, 0.52)
    const ringCnt = Math.max(14, Math.round(sr * 1.9))
    for (let i = 0; i < ringCnt; i++) {
      const a = (i / ringCnt) * Math.PI * 2 + si * 0.4
      const rr = sr * (0.94 + (hash2(i, si + 3) - 0.5) * 0.08)
      sy.rock(
        [sat.cx + Math.cos(a) * rr, by - 0.88 + (hash2(si, i) - 0.5) * 0.12, sat.cz + Math.sin(a) * rr],
        0.78,
        satRockCols[(i + si) % satRockCols.length],
        [1.32, 0.88, 1.16],
        [0.12, -a, 0.08],
        0.44
      )
    }
    const lowerCnt = Math.max(10, Math.round(sr * 1.3))
    for (let i = 0; i < lowerCnt; i++) {
      const a = (i / lowerCnt) * Math.PI * 2 + 0.22
      const rr = sr * 0.66
      sy.rock(
        [sat.cx + Math.cos(a) * rr, by - 1.85, sat.cz + Math.sin(a) * rr],
        0.72,
        satRockCols[(i + 2) % satRockCols.length],
        [1.25, 1.35, 1.1],
        [0.2, -a, 0.1],
        0.48
      )
    }
    // 紙藝飾帶＋黃銅鉚釘
    const ribbonCol = sat.id === 'aquarium_isle' ? '#3f768c' : sat.id === 'gaming' ? '#6b4c7a' : '#4e6a32'
    spy.addRibbon(sr - 0.25, sr + 0.42, 26, 0.20, 0.11, ribbonCol, [sat.cx, by - 0.45, sat.cz], null, 96, { layerIdx: 1, ao: 0.18 })
    const rivetCnt = Math.max(16, Math.round(sr * 2.5))
    for (let i = 0; i < rivetCnt; i++) {
      const a = (i / rivetCnt) * Math.PI * 2
      sy.sphere([sat.cx + Math.cos(a) * (sr + 0.36), by - 0.54, sat.cz + Math.sin(a) * (sr + 0.36)], 0.065, '#c9943d', [1, 0.75, 1], null, 0.14)
    }
    // 苔綠垂墜草唇（避開跨島天橋橋口，絕不穿模橋面）
    const lipCnt = Math.max(30, Math.round(sr * 4.5))
    for (let i = 0; i < lipCnt; i++) {
      const a = (i / lipCnt) * Math.PI * 2
      const rr = sr - 0.18 + (hash2(i, 41 + si) - 0.5) * 0.16
      const wx = sat.cx + Math.cos(a) * rr
      const wz = sat.cz + Math.sin(a) * rr
      if (isNearSkyBridgeMouth(wx, wz, 0.65)) continue
      const sc = 0.8 + hash2(i, 19 + si) * 0.28
      sy.sphere([wx, by - 0.24, wz], 0.58, satTurfCols[i % 3], [1.14 * sc, 0.64 * sc, 1.02 * sc], null, 0.36)
    }
    const baseSatMesh = new THREE.Mesh(sy.finish(), vertexClayMat)
    baseSatMesh.castShadow = true; baseSatMesh.receiveShadow = true
    archipelagoGroup.add(baseSatMesh)
    const paperSatMesh = new THREE.Mesh(spy.finish(), vertexPaperMat)
    paperSatMesh.castShadow = true; paperSatMesh.receiveShadow = true
    archipelagoGroup.add(paperSatMesh)

    // 衛星島頂面草坪網格（依主題調色：水族島偏清新薄荷草、遊樂島暖翠草、家園島溫馨草皮）
    const sg = new THREE.PlaneGeometry(sr * 2.02, sr * 2.02, 32, 32)
    sg.rotateX(-Math.PI * 0.5)
    const sp = sg.attributes.position, scArr = new Float32Array(sp.count * 3)
    const satC1 = new THREE.Color(sat.id === 'aquarium_isle' ? '#58946e' : sat.id === 'gaming' ? '#628a38' : '#6b943a')
    const satC2 = new THREE.Color(sat.id === 'aquarium_isle' ? '#3d6e58' : sat.id === 'gaming' ? '#466927' : '#4a6e28')
    const tmpC = new THREE.Color()
    for (let i = 0; i < sp.count; i++) {
      let lx = sp.getX(i), lz = sp.getZ(i)
      const lr = Math.hypot(lx, lz)
      if (lr > sr - 0.12) { lx = (lx / lr) * (sr - 0.12); lz = (lz / lr) * (sr - 0.12); sp.setX(i, lx); sp.setZ(i, lz) }
      const wx = sat.cx + lx, wz = sat.cz + lz
      sp.setY(i, terrainHeightAt(wx, wz))
      tmpC.copy(satC1).lerp(satC2, fbm(wx * 0.35, wz * 0.35, 3) * 0.85)
      scArr[i * 3] = tmpC.r; scArr[i * 3 + 1] = tmpC.g; scArr[i * 3 + 2] = tmpC.b
    }
    sg.setAttribute('color', new THREE.BufferAttribute(scArr, 3))
    sg.computeVertexNormals()
    const topSatMesh = new THREE.Mesh(sg, vertexClayMat)
    topSatMesh.position.set(sat.cx, 0, sat.cz)
    topSatMesh.receiveShadow = true; topSatMesh.castShadow = true
    archipelagoGroup.add(topSatMesh)
  }

  // 建置 3 座依島嶼主題區分材質的天橋（arcade 彩虹嘉年華／aqua 晶藍玻璃石拱／cottage 原木鵝卵石花園）
  const arcadePlankCols = ['#e05a47', '#eab308', '#38bdf8', '#4ade80']
  const pennantCols = ['#f43f5e', '#facc15', '#38bdf8', '#a855f7']
  for (let bi = 0; bi < SKY_BRIDGES.length; bi++) {
    const b = SKY_BRIDGES[bi]
    const bg = new THREE.Group()
    const dx = b.bx - b.ax, dz = b.bz - b.az
    const len = Math.hypot(dx, dz)
    const dirX = dx / len, dirZ = dz / len
    const nx = -dirZ, nz = dirX
    const yaw = Math.atan2(dx, dz)
    const steps = 11

    if (b.style === 'arcade') {
      // 🌈 彩虹嘉年華木棧吊橋：主題橋台踏階＋跳色木板＋奶油白木樁＋垂墜繩索＋紙藝三角彩旗＋暖黃燈球
      const ropeMat = new THREE.MeshStandardMaterial({ color: '#c9a66b', roughness: 0.85 })
      const postMat = new THREE.MeshStandardMaterial({ color: '#f4efe6', roughness: 0.65 })
      const globeMat = new THREE.MeshStandardMaterial({ color: '#fff7d6', emissive: '#fbbf24', emissiveIntensity: 0.9, roughness: 0.25 })
      const abutMat = new THREE.MeshStandardMaterial({ color: '#e6dcc8', roughness: 0.78 })
      if (typeof regNightGlow === 'function') regNightGlow(globeMat, 2.2, 0.35, 1.3)
      for (const endU of [0, 1]) {
        const ex = b.ax + dx * endU, ez = b.az + dz * endU
        const ey = endU === 0 ? b.startY : b.endY
        const sill = new THREE.Mesh(new THREE.BoxGeometry(b.halfW * 2.18, 0.16, 0.62), abutMat)
        sill.position.set(ex, ey - 0.08, ez); sill.rotation.y = yaw; sill.castShadow = true; sill.receiveShadow = true
        const corbel = new THREE.Mesh(new THREE.BoxGeometry(b.halfW * 1.92, 0.38, 0.54), postMat)
        const cu = endU === 0 ? 0.06 : 0.94
        corbel.position.set(b.ax + dx * cu, ey - 0.34, b.az + dz * cu); corbel.rotation.y = yaw
        bg.add(sill, corbel)
      }
      for (let i = 0; i <= steps; i++) {
        const u = i / steps
        const px = b.ax + dx * u, pz = b.az + dz * u
        const py = b.startY * (1 - u) + b.endY * u + Math.sin(u * Math.PI) * b.archH
        if (i >= 1 && i <= steps - 1) {
          const plank = new THREE.Mesh(
            new THREE.BoxGeometry(b.halfW * 2.02, 0.14, (len / steps) * 0.86),
            new THREE.MeshStandardMaterial({ color: arcadePlankCols[i % arcadePlankCols.length], roughness: 0.62 })
          )
          plank.position.set(px, py - 0.06, pz)
          plank.rotation.y = yaw
          plank.castShadow = true; plank.receiveShadow = true
          bg.add(plank)
        }
        if (i === 0 || i === 3 || i === 8 || i === steps) {
          for (const side of [-1, 1]) {
            const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.09, 0.88, 8), postMat)
            post.position.set(px + nx * side * (b.halfW + 0.04), py + 0.38, pz + nz * side * (b.halfW + 0.04))
            bg.add(post)
            if (i === 0 || i === steps) {
              const globe = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), globeMat)
              globe.position.set(px + nx * side * (b.halfW + 0.04), py + 0.9, pz + nz * side * (b.halfW + 0.04))
              bg.add(globe)
            }
          }
        }
      }
      for (const side of [-1, 1]) {
        const pts = []
        for (let s = 0; s <= 10; s++) {
          const u = s / 10
          const px = b.ax + dx * u + nx * side * (b.halfW + 0.04)
          const pz = b.az + dz * u + nz * side * (b.halfW + 0.04)
          const py = b.startY * (1 - u) + b.endY * u + Math.sin(u * Math.PI) * b.archH + 0.72 - Math.sin(u * Math.PI) * 0.14
          pts.push(new THREE.Vector3(px, py, pz))
        }
        const curve = new THREE.CatmullRomCurve3(pts)
        bg.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 18, 0.038, 6, false), ropeMat))
        for (let k = 1; k <= 7; k++) {
          const p = curve.getPoint(k / 8)
          const flag = new THREE.Mesh(
            new THREE.ConeGeometry(0.13, 0.24, 3),
            new THREE.MeshStandardMaterial({ color: pennantCols[(k + (side > 0 ? 1 : 0)) % pennantCols.length], roughness: 0.7 })
          )
          flag.position.set(p.x, p.y - 0.13, p.z)
          flag.rotation.x = Math.PI
          flag.rotation.y = yaw
          bg.add(flag)
        }
      }
    } else if (b.style === 'aqua') {
      // 💎 晶藍玻璃×白珊瑚石拱橋：主題橋台踏階＋珊瑚白石肋＋半透明水藍玻璃橋面＋珍珠發光球燈
      const stoneMat = new THREE.MeshStandardMaterial({ color: '#efeae0', roughness: 0.72 })
      const glassDeckMat = new THREE.MeshPhysicalMaterial({ color: '#7dd3fc', roughness: 0.12, metalness: 0.08, transparent: true, opacity: 0.68 })
      const railMat = new THREE.MeshStandardMaterial({ color: '#0284c7', roughness: 0.42 })
      const pearlMat = new THREE.MeshStandardMaterial({ color: '#e0f2fe', emissive: '#38bdf8', emissiveIntensity: 0.95, roughness: 0.18 })
      if (typeof regNightGlow === 'function') regNightGlow(pearlMat, 2.3, 0.4, 1.35)
      for (const endU of [0, 1]) {
        const ex = b.ax + dx * endU, ez = b.az + dz * endU
        const ey = endU === 0 ? b.startY : b.endY
        const sill = new THREE.Mesh(new THREE.BoxGeometry(b.halfW * 2.18, 0.16, 0.62), stoneMat)
        sill.position.set(ex, ey - 0.08, ez); sill.rotation.y = yaw; sill.castShadow = true; sill.receiveShadow = true
        const corbel = new THREE.Mesh(new THREE.BoxGeometry(b.halfW * 1.92, 0.38, 0.54), stoneMat)
        const cu = endU === 0 ? 0.06 : 0.94
        corbel.position.set(b.ax + dx * cu, ey - 0.34, b.az + dz * cu); corbel.rotation.y = yaw
        bg.add(sill, corbel)
      }
      for (let i = 0; i <= steps; i++) {
        const u = i / steps
        const px = b.ax + dx * u, pz = b.az + dz * u
        const py = b.startY * (1 - u) + b.endY * u + Math.sin(u * Math.PI) * b.archH
        if (i >= 1 && i <= steps - 1) {
          const panel = new THREE.Mesh(new THREE.BoxGeometry(b.halfW * 1.9, 0.10, (len / steps) * 0.96), glassDeckMat)
          panel.position.set(px, py - 0.05, pz)
          panel.rotation.y = yaw
          panel.receiveShadow = true
          bg.add(panel)
        }
        for (const side of [-1, 1]) {
          if (i >= 1 && i <= steps - 1) {
            const curb = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.22, (len / steps) * 1.02), stoneMat)
            curb.position.set(px + nx * side * b.halfW, py - 0.01, pz + nz * side * b.halfW)
            curb.rotation.y = yaw
            bg.add(curb)
          }
          if (i % 3 === 0 || i === steps) {
            const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.105, 0.76, 10), stoneMat)
            pillar.position.set(px + nx * side * (b.halfW + 0.04), py + 0.36, pz + nz * side * (b.halfW + 0.04))
            bg.add(pillar)
            if (i === 0 || i === steps) {
              const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), pearlMat)
              pearl.position.set(px + nx * side * (b.halfW + 0.04), py + 0.84, pz + nz * side * (b.halfW + 0.04))
              bg.add(pearl)
            }
          }
        }
      }
      for (const side of [-1, 1]) {
        const topPts = []
        const archPts = []
        for (let s = 0; s <= 12; s++) {
          const u = s / 12
          const px = b.ax + dx * u + nx * side * (b.halfW + 0.04)
          const pz = b.az + dz * u + nz * side * (b.halfW + 0.04)
          const py = b.startY * (1 - u) + b.endY * u + Math.sin(u * Math.PI) * b.archH
          topPts.push(new THREE.Vector3(px, py + 0.68, pz))
          archPts.push(new THREE.Vector3(px, py - 0.26 - Math.sin(u * Math.PI) * 0.42, pz))
        }
        bg.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(topPts), 18, 0.048, 8, false), railMat))
        bg.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(archPts), 18, 0.095, 8, false), stoneMat))
      }
    } else {
      // 🏡 溫潤原木×鵝卵石花園拱橋：主題橋台踏階＋砂岩鵝卵石鋪面＋胡桃原木弧欄＋迷你花槽小花＋琥珀庭園燈
      const cobbleCols = ['#d7c9b0', '#c4b195', '#e2d7c2']
      const woodMat = new THREE.MeshStandardMaterial({ color: '#6b4730', roughness: 0.78 })
      const planterMat = new THREE.MeshStandardMaterial({ color: '#b4744f', roughness: 0.75 })
      const lanternMat = new THREE.MeshStandardMaterial({ color: '#fef3c7', emissive: '#f59e0b', emissiveIntensity: 0.92, roughness: 0.25 })
      const sillMat = new THREE.MeshStandardMaterial({ color: '#c4b195', roughness: 0.86 })
      if (typeof regNightGlow === 'function') regNightGlow(lanternMat, 2.3, 0.35, 1.35)
      for (const endU of [0, 1]) {
        const ex = b.ax + dx * endU, ez = b.az + dz * endU
        const ey = endU === 0 ? b.startY : b.endY
        const sill = new THREE.Mesh(new THREE.BoxGeometry(b.halfW * 2.18, 0.16, 0.62), sillMat)
        sill.position.set(ex, ey - 0.08, ez); sill.rotation.y = yaw; sill.castShadow = true; sill.receiveShadow = true
        const corbel = new THREE.Mesh(new THREE.BoxGeometry(b.halfW * 1.92, 0.38, 0.54), woodMat)
        const cu = endU === 0 ? 0.06 : 0.94
        corbel.position.set(b.ax + dx * cu, ey - 0.34, b.az + dz * cu); corbel.rotation.y = yaw
        bg.add(sill, corbel)
      }
      for (let i = 0; i <= steps; i++) {
        const u = i / steps
        const px = b.ax + dx * u, pz = b.az + dz * u
        const py = b.startY * (1 - u) + b.endY * u + Math.sin(u * Math.PI) * b.archH
        if (i >= 1 && i <= steps - 1) {
          const slab = new THREE.Mesh(
            new THREE.BoxGeometry(b.halfW * 2.02, 0.18, (len / steps) * 0.96),
            new THREE.MeshStandardMaterial({ color: cobbleCols[i % 3], roughness: 0.88 })
          )
          slab.position.set(px, py - 0.08, pz)
          slab.rotation.y = yaw
          slab.castShadow = true; slab.receiveShadow = true
          bg.add(slab)
        }
        for (const side of [-1, 1]) {
          if (i % 3 === 0 || i === steps) {
            const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.82, 0.14), woodMat)
            post.position.set(px + nx * side * (b.halfW + 0.04), py + 0.38, pz + nz * side * (b.halfW + 0.04))
            post.rotation.y = yaw
            bg.add(post)
            if (i === 0 || i === steps) {
              const lnt = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.22), lanternMat)
              lnt.position.set(px + nx * side * (b.halfW + 0.04), py + 0.88, pz + nz * side * (b.halfW + 0.04))
              bg.add(lnt)
            }
          }
          if (i === 2 || i === 5 || i === 8) {
            const box = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.16, 0.42), planterMat)
            box.position.set(px + nx * side * (b.halfW + 0.14), py + 0.22, pz + nz * side * (b.halfW + 0.14))
            box.rotation.y = yaw
            bg.add(box)
            const bloom = new THREE.Mesh(
              new THREE.SphereGeometry(0.11, 8, 6),
              new THREE.MeshStandardMaterial({ color: i === 5 ? '#f472b6' : '#facc15', roughness: 0.6 })
            )
            bloom.position.set(px + nx * side * (b.halfW + 0.14), py + 0.36, pz + nz * side * (b.halfW + 0.14))
            bg.add(bloom)
          }
        }
      }
      for (const side of [-1, 1]) {
        const railPts = []
        for (let s = 0; s <= 12; s++) {
          const u = s / 12
          const px = b.ax + dx * u + nx * side * (b.halfW + 0.04)
          const pz = b.az + dz * u + nz * side * (b.halfW + 0.04)
          const py = b.startY * (1 - u) + b.endY * u + Math.sin(u * Math.PI) * b.archH + 0.66
          railPts.push(new THREE.Vector3(px, py, pz))
        }
        bg.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts), 18, 0.055, 8, false), woodMat))
      }
    }
    archipelagoGroup.add(bg)
  }

  // 建置 4 塊預留建設空地（木圍欄＋平整地基＋告示牌＋標籤＋點擊說明）
  const plotFenceMat = new THREE.MeshStandardMaterial({ color: '#c4a47c', roughness: 0.78 })
  const plotBaseMat = new THREE.MeshStandardMaterial({ color: '#e6dcc8', roughness: 0.88 })
  const plotSignMat = new THREE.MeshStandardMaterial({ color: '#fef3c7', roughness: 0.65 })
  for (let pi = 0; pi < CONSTRUCTION_PLOTS.length; pi++) {
    const pl = CONSTRUCTION_PLOTS[pi]
    const pg = new THREE.Group()
    const py = heightAt(pl.x, pl.z)
    pg.position.set(pl.x, py, pl.z)
    const pad = new THREE.Mesh(new THREE.BoxGeometry(pl.w, 0.10, pl.d), plotBaseMat)
    pad.position.y = 0.03
    pad.receiveShadow = true
    pad.userData.plotId = pl.id
    pg.add(pad)
    plotHitMeshes.push(pad)
    // 四角木樁與圍欄
    const hw = pl.w * 0.5 - 0.08, hd = pl.d * 0.5 - 0.08
    for (const sx of [-hw, hw]) {
      for (const sz of [-hd, hd]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.52, 0.14), plotFenceMat)
        post.position.set(sx, 0.26, sz)
        pg.add(post)
      }
    }
    for (const sz of [-hd, hd]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(pl.w - 0.16, 0.08, 0.08), plotFenceMat)
      rail.position.set(0, 0.36, sz)
      pg.add(rail)
    }
    // 小告示牌
    const signPost = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.86, 6), plotFenceMat)
    signPost.position.set(0, 0.43, hd - 0.25)
    pg.add(signPost)
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.52, 0.06), plotSignMat)
    board.position.set(0, 0.82, hd - 0.25)
    board.userData.plotId = pl.id
    pg.add(board)
    plotHitMeshes.push(board)
    if (pl.id === 'my_home') {
      // 我的家預留地加上白色小信箱
      const mbPost = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.72, 6), plotFenceMat)
      mbPost.position.set(-hw + 0.35, 0.36, hd + 0.22)
      pg.add(mbPost)
      const mbBox = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.2, 0.36), new THREE.MeshStandardMaterial({ color: '#f8fafc', roughness: 0.4 }))
      mbBox.position.set(-hw + 0.35, 0.76, hd + 0.22)
      pg.add(mbBox)
    }
    archipelagoGroup.add(pg)
    if (labelsEl) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'isl-label'
      btn.textContent = pl.label
      btn.onclick = (e) => {
        e.stopPropagation()
        api.toast(pl.msg)
        playChime(587.3, 0.1, 'sine', 0.05)
      }
      labelsEl.appendChild(btn)
      plotLabelEntries.push({ el: btn, x: pl.x, y: py + 1.55, z: pl.z })
    }
  }

  // ── 360° 雕塑感黏土樹群＋復古鍛鐵街燈 ──
  const animatedFoliage = []
  function spawnClayTree(x, z, sc, pal) {
    const g = new THREE.Group()
    g.position.set(x, heightAt(x, z) - 0.10, z)
    const ty = createClayYard(THREE)
    ty.lathe([0, 0, 0], [[0.24 * sc, 0], [0.16 * sc, 0.55 * sc], [0.11 * sc, 1.45 * sc], [0.06 * sc, 1.7 * sc]], 10, '#5c3e2a', null, 0.35)
    ty.rod([0, 1.0 * sc, 0], [0.42 * sc, 1.48 * sc, 0.18 * sc], 0.065 * sc, '#5c3e2a')
    ty.rod([0, 1.08 * sc, 0], [-0.38 * sc, 1.52 * sc, -0.15 * sc], 0.06 * sc, '#5c3e2a')
    const trunkMesh = new THREE.Mesh(ty.finish(), vertexClayMat)
    trunkMesh.castShadow = true; g.add(trunkMesh)
    const crown = new THREE.Group(); crown.position.y = 1.65 * sc
    const cy = createClayYard(THREE)
    ;[
      [0, 0.46, 0, 0.78, pal[0]], [-0.48, 0.10, 0.30, 0.56, pal[1]], [0.50, 0.12, 0.24, 0.58, pal[1]],
      [0.06, 0.08, -0.50, 0.58, pal[2]], [-0.34, 0.58, -0.28, 0.48, pal[0]], [0.36, 0.54, -0.18, 0.46, pal[0]],
      [0.0, 0.14, 0.52, 0.44, pal[1]],
    ].forEach(([px, py, pz, pr, col]) => cy.rock([px * sc, py * sc, pz * sc], pr * sc, col, [1.06, 0.90, 1.06], [px, py, pz], 0.36))
    const cMesh = new THREE.Mesh(cy.finish(), vertexClayMat)
    cMesh.castShadow = true; cMesh.receiveShadow = true
    crown.add(cMesh); g.add(crown); scene.add(g)
    animatedFoliage.push({ crown, phase: hash2(x, z) * 6.28, amp: 0.028 })
  }
  ;[
    [-3.9, -4.3, 0.96, ['#688c38', '#4f6e29', '#38511c']],
    [4.0, -4.2, 0.98, ['#72983f', '#54752c', '#3c561e']],
    [-10.8, 4.4, 0.98, ['#cf7432', '#b35327', '#7f381b']],
    [11.0, 4.2, 0.95, ['#688c38', '#4f6e29', '#38511c']],
    [-10.2, -3.1, 0.90, ['#648735', '#4a6826', '#354c1b']],
    [10.1, -5.3, 0.92, ['#d88a3a', '#b86228', '#843f1c']],
    [-4.1, -9.2, 0.90, ['#d88a3a', '#b86228', '#843f1c']],
    [4.1, -9.2, 0.90, ['#688c38', '#4f6e29', '#38511c']],
  ].forEach(([x, z, s, pal]) => spawnClayTree(x, z, s, pal))

  // 3 座復古鍛鐵琥珀路燈（背光紙藝燈罩）
  ;[[-2.7, -2.9], [2.8, -2.6], [-2.4, 3.6]].forEach(([lx, lz]) => {
    const ly = heightAt(lx, lz)
    const lamp = new THREE.Group(); lamp.position.set(lx, ly, lz)
    const post = new THREE.Mesh(makeLatheGeo(THREE, [[0.18, 0], [0.12, 0.25], [0.06, 0.4], [0.045, 2.05], [0.14, 2.15], [0.01, 2.15]], 10), darkIronMat)
    post.castShadow = true
    const glass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.12, 0.34, 6),
      regNightGlow(paperMat('#f6d786', { backlit: true, emissive: '#ffaa33', emissiveIntensity: 0.55, key: 'streetlamp_paper' }), 3.6, 0.55, 2.2)
    )
    glass.position.y = 2.34
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.22, 6), darkIronMat)
    cap.position.y = 2.60
    lamp.add(post, glass, cap); scene.add(lamp)
  })

  // ── 建置噴泉、池塘與碼頭、6 大地標、6 大建設（來自 h5-island-landmarks.ts）──
  let focusTargetFn = null
  const sharedBuildCtx = {
    THREE,
    scene,
    heightAt,
    POND_X,
    POND_Z,
    POND_R,
    POND_B_X,
    POND_B_Z,
    POND_B_R,
    POND_N_X,
    POND_N_Z,
    POND_N_R,
    FEED_STAND_X,
    FEED_STAND_Z,
    PIER_Z_MIN,
    PIER_Z_MAX,
    pondSignedDist,
    bridgeDeckY,
    createShallowWaterSim,
    createWaterMaterial,
    save,
    labelsEl,
    regNightGlow,
    clayMat,
    paperMat,
    brassMat,
    darkIronMat,
    creamClayMat,
    walnutMat,
    navyClayMat,
    burgundyClayMat,
    vertexClayMat,
    vertexPaperMat,
    makeRoundedBoxGeo,
    makeLatheGeo,
    createClayYard,
    createPaperYard,
    focusOrEnterLandmark: (lm) => { if (focusTargetFn) focusTargetFn(lm) },
  }

  const fountainCtrl = buildIslandFountain(sharedBuildCtx)
  const { fountainGroup, goldenStarGroup } = fountainCtrl

  const pondCtrl = buildIslandPondAndDock(sharedBuildCtx)
  const { pierGroup, bobberGroup } = pondCtrl

  const feedStandCtrl = buildFeedStand(sharedBuildCtx)
  let feedStandLabelEl = null
  let hoveredFeedStand = false
  if (labelsEl) {
    feedStandLabelEl = document.createElement('button')
    feedStandLabelEl.type = 'button'
    feedStandLabelEl.className = 'isl-label'
    feedStandLabelEl.textContent = '🌾 幸運飼料攤 · ⭐5'
    feedStandLabelEl.onclick = (e) => {
      e.stopPropagation()
      if (Math.hypot(pState.x - FEED_STAND_X, pState.z - FEED_STAND_Z) <= FEED_STAND_R + 0.4) buyFeedPack()
      else walkToFeedStand(true)
    }
    labelsEl.appendChild(feedStandLabelEl)
  }

  const landmarksCtrl = buildIslandLandmarks(sharedBuildCtx)
  const { landmarkAnimRefs, clickableLandmarks, labelNodes, animateLandmarks } = landmarksCtrl

  const upgradesCtrl = buildIslandUpgrades(sharedBuildCtx, { landmarkAnimRefs, goldenStarGroup })
  const { upgradeGroups, animateUpgrades } = upgradesCtrl

  // ── 動態建設障礙物與平滑繞障滑行解算（嚴密防護噴泉／地標／8字池塘／貫通拱橋護欄）──
  const dynamicObstacles = [
    { x: 9.9, z: -1.8, r: 1.15, active: () => Boolean(save.upgrades && save.upgrades.ferris) },
    { x: POND_X - 3.45, z: POND_Z, r: 0.52, active: () => Boolean(save.upgrades && save.upgrades.beach) },
    { x: POND_B_X + 2.26, z: POND_B_Z - 0.27, r: 0.52, active: () => Boolean(save.upgrades && save.upgrades.beach) },
    { x: POND_X - 3.15, z: POND_Z + 2.40, r: 0.52, active: () => Boolean(save.upgrades && save.upgrades.beach) },
  ]
  function resolveWalkStep(curX, curZ, nextX, nextZ, pad, steerAround, customMaxR) {
    const p = pad !== undefined ? pad : 0.24
    let x = nextX, z = nextZ
    const maxR = customMaxR !== undefined ? customMaxR : (ISLAND_R - 1.15)
    const wasOnBridge = Math.abs(curX - POND_X) <= PIER_HALF_W + 0.08 && curZ >= PIER_Z_MIN - 0.16 && curZ <= PIER_Z_MAX + 0.16
    const enteringNorth = curZ <= PIER_Z_MIN + 0.12 && Math.abs(curX - POND_X) <= PIER_HALF_W + 0.16 && Math.abs(x - POND_X) <= PIER_HALF_W + 0.16 && z >= PIER_Z_MIN - 0.18
    const enteringSouth = curZ >= PIER_Z_MAX - 0.12 && Math.abs(curX - POND_X) <= PIER_HALF_W + 0.16 && Math.abs(x - POND_X) <= PIER_HALF_W + 0.16 && z <= PIER_Z_MAX + 0.18
    const onBridgeZone = wasOnBridge || enteringNorth || enteringSouth
    for (let iter = 0; iter < 3; iter++) {
      for (let i = 0; i < STATIC_OBSTACLES.length; i++) {
        const ob = STATIC_OBSTACLES[i]
        const dx = x - ob[0], dz = z - ob[1]
        const d = Math.hypot(dx, dz)
        const minR = ob[2] + p
        if (d < minR) {
          if (d < 0.001) {
            const cx = curX - ob[0], cz = curZ - ob[1]
            const cd = Math.hypot(cx, cz) || 1
            x = ob[0] + (cx / cd) * minR
            z = ob[1] + (cz / cd) * minR
          } else {
            x = ob[0] + (dx / d) * minR
            z = ob[1] + (dz / d) * minR
            if (steerAround && iter === 0) {
              const tx = -dz / d, tz = dx / d
              const vx = nextX - curX, vz = nextZ - curZ
              const sgn = vx * tx + vz * tz >= 0 ? 1 : -1
              x += tx * sgn * 0.14
              z += tz * sgn * 0.14
            }
          }
        }
      }
      for (let i = 0; i < dynamicObstacles.length; i++) {
        const dob = dynamicObstacles[i]
        if (!dob.active()) continue
        const dx = x - dob.x, dz = z - dob.z
        const d = Math.hypot(dx, dz)
        const minR = dob.r + p
        if (d < minR) {
          const cd = d || 1
          x = dob.x + ((d < 0.001 ? 1 : dx) / cd) * minR
          z = dob.z + ((d < 0.001 ? 0 : dz) / cd) * minR
        }
      }
      if (onBridgeZone && Math.abs(x - POND_X) <= PIER_HALF_W + 0.08 && z >= PIER_Z_MIN - 0.22 && z <= PIER_Z_MAX + 0.22) {
        if (z > PIER_Z_MIN + 0.18 && z < PIER_Z_MAX - 0.18) {
          if (x < POND_X - (PIER_HALF_W - 0.04)) x = POND_X - (PIER_HALF_W - 0.04)
          if (x > POND_X + (PIER_HALF_W - 0.04)) x = POND_X + (PIER_HALF_W - 0.04)
        }
      } else {
        if (z > PIER_Z_MIN + 0.16 && z < PIER_Z_MAX - 0.16 && Math.abs(x - POND_X) < PIER_HALF_W + p * 0.6) {
          const pushX = PIER_HALF_W + p * 0.6
          x = curX < POND_X ? POND_X - pushX : POND_X + pushX
        }
        const minD = 0.34 + p * 0.25
        const pd = pondSignedDist(x, z)
        if (pd < minD) {
          const eps = 0.05
          const gx = pondSignedDist(x + eps, z) - pondSignedDist(x - eps, z)
          const gz = pondSignedDist(x, z + eps) - pondSignedDist(x, z - eps)
          const gl = Math.hypot(gx, gz) || 1
          const push = minD - pd
          x += (gx / gl) * push
          z += (gz / gl) * push
          if (steerAround && iter === 0) {
            const tx = -gz / gl, tz = gx / gl
            const vx = nextX - curX, vz = nextZ - curZ
            const sgn = vx * tx + vz * tz >= 0 ? 1 : -1
            x += tx * sgn * 0.15
            z += tz * sgn * 0.15
          }
        }
      }
      const rr = Math.hypot(x, z)
      if (customMaxR !== undefined) {
        if (rr > maxR) {
          x = (x / rr) * maxR
          z = (z / rr) * maxR
        }
      } else if (typeof SATELLITE_ISLANDS !== 'undefined' && typeof SKY_BRIDGES !== 'undefined') {
        const mainLim = ISLAND_R - 0.72
        const satPad = 0.65
        const onMain = rr <= mainLim
        let onSat = false
        for (let si = 0; si < SATELLITE_ISLANDS.length; si++) {
          const sat = SATELLITE_ISLANDS[si]
          if (Math.hypot(x - sat.cx, z - sat.cz) <= sat.r - satPad) { onSat = true; break }
        }
        const onSky = typeof skyBridgeSample !== 'undefined' && Boolean(skyBridgeSample(x, z, -0.02))
        if (!onMain && !onSat && !onSky) {
          const curOnMain = Math.hypot(curX, curZ) <= mainLim + 0.05
          let curSat = null
          for (let si = 0; si < SATELLITE_ISLANDS.length; si++) {
            const sat = SATELLITE_ISLANDS[si]
            if (Math.hypot(curX - sat.cx, curZ - sat.cz) <= sat.r - satPad + 0.05) { curSat = sat; break }
          }
          const prevSky = (!curOnMain && !curSat && typeof skyBridgeSample !== 'undefined') ? skyBridgeSample(curX, curZ, 0.30) : null
          if (prevSky) {
            const b = prevSky.bridge
            const vx = b.bx - b.ax, vz = b.bz - b.az
            const lenSq = vx * vx + vz * vz
            const t = Math.max(-0.26, Math.min(1.26, ((x - b.ax) * vx + (z - b.az) * vz) / lenSq))
            const px = b.ax + vx * t, pz = b.az + vz * t
            const dx = x - px, dz = z - pz
            const d = Math.hypot(dx, dz) || 1
            const clampW = Math.max(0.1, b.halfW + (prevSky.flare || 0) - 0.10)
            x = d > clampW ? px + (dx / d) * clampW : x
            z = d > clampW ? pz + (dz / d) * clampW : z
          } else {
            let targetSat = curSat
            if (!targetSat) {
              for (let si = 0; si < SATELLITE_ISLANDS.length; si++) {
                const sat = SATELLITE_ISLANDS[si]
                if (Math.hypot(curX - sat.cx, curZ - sat.cz) <= sat.r + 0.25) { targetSat = sat; break }
              }
            }
            if (targetSat) {
              const satLim = targetSat.r - satPad
              let dx = x - targetSat.cx, dz = z - targetSat.cz
              let d = Math.hypot(dx, dz) || 1
              x = targetSat.cx + (dx / d) * satLim
              z = targetSat.cz + (dz / d) * satLim
              if (steerAround && iter === 0) {
                const tx = -dz / d, tz = dx / d
                const vx = nextX - curX, vz = nextZ - curZ
                const sgn = vx * tx + vz * tz >= 0 ? 1 : -1
                x += tx * sgn * 0.12
                z += tz * sgn * 0.12
                dx = x - targetSat.cx; dz = z - targetSat.cz
                d = Math.hypot(dx, dz) || 1
                x = targetSat.cx + (dx / d) * satLim
                z = targetSat.cz + (dz / d) * satLim
              }
            } else if (rr > mainLim) {
              x = (x / rr) * mainLim
              z = (z / rr) * mainLim
              if (steerAround && iter === 0) {
                const tx = -z / mainLim, tz = x / mainLim
                const vx = nextX - curX, vz = nextZ - curZ
                const sgn = vx * tx + vz * tz >= 0 ? 1 : -1
                x += tx * sgn * 0.12
                z += tz * sgn * 0.12
                const nr = Math.hypot(x, z) || 1
                x = (x / nr) * mainLim
                z = (z / nr) * mainLim
              }
            }
          }
        }
      } else if (rr > maxR) {
        x = (x / rr) * maxR
        z = (z / rr) * maxR
      }
    }
    return { x, z }
  }

  // ── 層次紙藝浮雲（嚴格限定 y <= -1.0 於島緣下方，亮暖象牙紙板質感，絕不遮擋視線）──
  const cloudCardMat = patchPapercraftMat(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      vertexColors: true,
      roughness: 0.90,
      metalness: 0.0,
      emissive: '#6a5f50',
      emissiveIntensity: 0.13,
    }),
    'cloud_paper'
  )
  const papercraftClouds = []
  function makeCloudShape(w, h) {
    const sh = new THREE.Shape()
    const hw = w * 0.5
    sh.moveTo(-hw * 0.88, -h * 0.30)
    sh.lineTo(hw * 0.88, -h * 0.30)
    sh.quadraticCurveTo(hw * 1.12, -h * 0.26, hw * 0.96, h * 0.16)
    sh.quadraticCurveTo(hw * 0.72, h * 0.56, hw * 0.42, h * 0.44)
    sh.quadraticCurveTo(hw * 0.20, h * 0.82, -hw * 0.06, h * 0.52)
    sh.quadraticCurveTo(-hw * 0.32, h * 0.76, -hw * 0.52, h * 0.42)
    sh.quadraticCurveTo(-hw * 0.86, h * 0.48, -hw * 0.98, h * 0.12)
    sh.quadraticCurveTo(-hw * 1.10, -h * 0.26, -hw * 0.88, -h * 0.30)
    sh.closePath()
    return sh
  }
  const cloudSpecs = [
    [0.20, -1.35, 17.8, 1.16], [0.75, -2.05, 19.5, 1.32], [1.28, -1.10, 17.2, 1.04],
    [1.82, -2.45, 21.0, 1.36], [2.36, -1.60, 18.6, 1.18], [2.90, -2.75, 22.2, 1.40],
    [3.42, -1.20, 17.4, 1.08], [3.96, -2.25, 20.2, 1.28], [4.50, -1.55, 18.4, 1.20],
    [5.04, -2.65, 22.0, 1.38], [5.56, -1.25, 17.6, 1.10], [5.98, -1.95, 19.8, 1.24],
  ]
  const cloudLayerColors = ['#ece5d8', '#e6dccb', '#ddd1be']
  cloudSpecs.forEach(([ang, baseY, rad, sc], idx) => {
    const cy = createPaperYard(THREE)
    for (let l = 0; l < 3; l++) {
      const sh = makeCloudShape((2.9 - l * 0.38) * sc, (1.35 - l * 0.18) * sc)
      cy.addExtrudedShape(sh, {
        pos: [(l - 1) * 0.18 * sc, -l * 0.08 * sc, (1 - l) * 0.13 * sc],
        rot: [-0.18, 0, 0],
        depth: 0.055,
        bevelThickness: 0.009,
        bevelSize: 0.008,
        color: cloudLayerColors[l],
        center: true,
        layerIdx: l,
      })
    }
    const cm = new THREE.Mesh(cy.finish(), cloudCardMat)
    const clampedY = Math.min(-1.05, baseY)
    cm.position.set(Math.cos(ang) * rad, clampedY, Math.sin(ang) * rad)
    cm.rotation.y = -ang + Math.PI * 0.5
    cm.receiveShadow = true
    scene.add(cm)
    papercraftClouds.push({ mesh: cm, ang, rad, baseY: clampedY, sc, speed: 0.012 + (idx % 3) * 0.005, phase: idx * 0.85 })
  })

  // ── D5 修復：白晝限定層次紙藝彩虹＋雙側三層紙藝雲座（黃昏淡出、夜景隱藏）──
  const rainbowGroup = new THREE.Group()
  rainbowGroup.position.set(11.5, 5.5, -9.0)
  rainbowGroup.rotation.y = -0.35
  const rainbowMats = []
  ;['#d96c62', '#dfaa5e', '#7fb86f', '#649cc2'].forEach((rc, i) => {
    const rMat = paperMat(rc, { transparent: true, opacity: 1.0, roughness: 0.88, key: 'rainbow_rib_' + i })
    const rIn = 1.62 + (3 - i) * 0.22
    const rOut = rIn + 0.20
    const arcSh = new THREE.Shape()
    arcSh.absarc(0, 0, rOut, 0, Math.PI, false)
    arcSh.absarc(0, 0, rIn, Math.PI, 0, true)
    arcSh.closePath()
    const arcGeo = new THREE.ExtrudeGeometry(arcSh, { depth: 0.046, bevelEnabled: true, bevelThickness: 0.007, bevelSize: 0.006, bevelSegments: 1, curveSegments: 24 })
    arcGeo.translate(0, 0, -0.023 + (i - 1.5) * 0.022)
    rainbowGroup.add(new THREE.Mesh(arcGeo, rMat))
    rainbowMats.push(rMat)
  })
  const cuffLayerCols = ['#ece5d8', '#e6dccb', '#ddd1be']
  const cuffMats = cuffLayerCols.map((cc, li) => {
    const cm = paperMat(cc, {
      transparent: true,
      opacity: 1.0,
      roughness: 0.90,
      emissive: '#6a5f50',
      emissiveIntensity: 0.13,
      key: 'rainbow_cuff_l' + li,
    })
    rainbowMats.push(cm)
    return cm
  })
  for (const cx of [-2.02, 2.02]) {
    for (let l = 0; l < 3; l++) {
      const cuffGeo = new THREE.ExtrudeGeometry(makeCloudShape(1.88 - l * 0.28, 0.96 - l * 0.15), {
        depth: 0.052,
        bevelEnabled: true,
        bevelThickness: 0.008,
        bevelSize: 0.007,
        bevelSegments: 1,
        curveSegments: 10,
      })
      cuffGeo.center()
      const cuff = new THREE.Mesh(cuffGeo, cuffMats[l])
      cuff.position.set(cx + (cx < 0 ? -l * 0.06 : l * 0.06), 0.10 - l * 0.05, (1 - l) * 0.14)
      cuff.rotation.x = -0.12
      rainbowGroup.add(cuff)
    }
  }
  scene.add(rainbowGroup)

  // ── 漂浮童話故事書（📖 幸運島奇遇繪本：雙翼兩段柔韌曲線書頁＋絕不交錯扇翼幾何）──
  const bookGroup = new THREE.Group()
  bookGroup.position.set(-11.5, 6.1, -5.2)
  const bSpine = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.36, 12), brassMat)
  bSpine.rotation.x = Math.PI * 0.5
  const coverGeo = makeRoundedBoxGeo(THREE, 0.98, 0.08, 1.34, 0.03)
  const coverL = new THREE.Group()
  coverL.position.set(-0.06, 0.02, 0)
  const coverLBoard = new THREE.Mesh(coverGeo, burgundyClayMat)
  coverLBoard.position.set(-0.49, 0, 0)
  const trimL = new THREE.Mesh(makeRoundedBoxGeo(THREE, 0.14, 0.095, 0.14, 0.02), brassMat)
  trimL.position.set(-0.92, 0, 0.60)
  const trimL2 = trimL.clone()
  trimL2.position.set(-0.92, 0, -0.60)
  coverL.add(coverLBoard, trimL, trimL2)

  const coverR = new THREE.Group()
  coverR.position.set(0.06, 0.02, 0)
  const coverRBoard = new THREE.Mesh(coverGeo, burgundyClayMat)
  coverRBoard.position.set(0.49, 0, 0)
  const trimR = new THREE.Mesh(makeRoundedBoxGeo(THREE, 0.14, 0.095, 0.14, 0.02), brassMat)
  trimR.position.set(0.92, 0, 0.60)
  const trimR2 = trimR.clone()
  trimR2.position.set(0.92, 0, -0.60)
  coverR.add(coverRBoard, trimR, trimR2)

  function makeArchedWingGeo(pw, pd, thick, dirSign) {
    const g = new THREE.BoxGeometry(pw, thick, pd, 6, 1, 2)
    const gp = g.attributes.position
    for (let i = 0; i < gp.count; i++) {
      const lx = gp.getX(i)
      const u = (lx + pw * 0.5) / Math.max(0.001, pw)
      const arch = Math.sin(u * Math.PI) * 0.045
      gp.setY(i, gp.getY(i) + arch)
    }
    g.translate(dirSign * pw * 0.5, 0, 0)
    g.computeVertexNormals()
    return g
  }

  const wingPageCols = ['#efe6d5', '#e4d8c2', '#d7cab2']
  const innerL = []
  const outerL = []
  const innerR = []
  const outerR = []
  for (let l = 0; l < 3; l++) {
    const pw1 = 0.48 - l * 0.02
    const pw2 = 0.44 - l * 0.025
    const pd = 1.22 - l * 0.05
    const pMat = paperMat(wingPageCols[l], { roughness: 0.90, key: 'book_wing_l' + l })

    const pIL = new THREE.Group()
    pIL.position.set(-0.06, 0.045 + l * 0.022, 0)
    pIL.add(new THREE.Mesh(makeArchedWingGeo(pw1, pd, 0.020, -1), pMat))
    const pOL = new THREE.Group()
    pOL.position.set(-pw1, 0, 0)
    pOL.add(new THREE.Mesh(makeArchedWingGeo(pw2, pd * 0.94, 0.016, -1), pMat))
    pIL.add(pOL)
    bookGroup.add(pIL)
    innerL.push(pIL)
    outerL.push(pOL)

    const pIR = new THREE.Group()
    pIR.position.set(0.06, 0.045 + l * 0.022, 0)
    pIR.add(new THREE.Mesh(makeArchedWingGeo(pw1, pd, 0.020, 1), pMat))
    const pOR = new THREE.Group()
    pOR.position.set(pw1, 0, 0)
    pOR.add(new THREE.Mesh(makeArchedWingGeo(pw2, pd * 0.94, 0.016, 1), pMat))
    pIR.add(pOR)
    bookGroup.add(pIR)
    innerR.push(pIR)
    outerR.push(pOR)
  }

  const ribbonSeg1 = new THREE.Group()
  ribbonSeg1.position.set(0.06, 0.02, 0.64)
  const rMesh1 = new THREE.Mesh(makeRoundedBoxGeo(THREE, 0.11, 0.024, 0.44, 0.005), paperMat('#b8323e'))
  rMesh1.position.set(0, 0, 0.22)
  const ribbonSeg2 = new THREE.Group()
  ribbonSeg2.position.set(0, 0, 0.44)
  const rMesh2 = new THREE.Mesh(makeRoundedBoxGeo(THREE, 0.10, 0.020, 0.36, 0.005), paperMat('#d9a441'))
  rMesh2.position.set(0, 0, 0.18)
  ribbonSeg2.add(rMesh2)
  ribbonSeg1.add(rMesh1, ribbonSeg2)

  bookGroup.add(bSpine, coverL, coverR, ribbonSeg1)
  bookGroup.traverse((ch) => { if (ch.isMesh) ch.userData.isStorybook = true })
  scene.add(bookGroup)

  const STORYBOOK_CHAPTERS = [
    '📖 第一章：點一下天空懸掛的紙雕太陽或月亮，拉動劇場轉場繩！',
    '📖 第二章：點熱氣球會啟動燃燒器，空投驚喜補給箱到廣場喔～',
    '📖 第三章：夜晚的荷花池木棧道藏著黃金鮪魚與沉船寶箱！',
    '📖 第四章：對中央許願噴泉許願，會綻放彩紙煙火與金色波紋！',
    '📖 第五章：榮譽拱頂鐘樓裡藏著暖光書庫與黃金獎盃！',
    '📖 第六章：福委珍奶烘焙坊旁有獨立幸運轉盤，揪團喝珍奶吧！',
  ]
  let bookChapterIdx = 0
  let bookFlutterBoost = 0
  let bookFlapPhase = 0
  let bookCoinCooldown = 0

  // ── 典藏級 12 瓣雕塑熱氣球（Montgolfier：紙藝扇貝領圈＋黃銅索＋暖焰＋編織吊籃＋4 沙包）──
  const balloonGroup = new THREE.Group()
  balloonGroup.position.set(-11.6, 6.4, 2.2)
  const balGoreCols = ['#8b2e3b', '#ebe0cc', '#2c4468', '#d9a142']
  const balCore = new THREE.Mesh(new THREE.SphereGeometry(1.38, 16, 14), clayMat('#2a1d19', { roughness: 0.92 }))
  balCore.scale.set(1.0, 1.20, 1.0)
  balloonGroup.add(balCore)
  const goreCount = 12
  const goreAng = (Math.PI * 2) / goreCount
  for (let s = 0; s < goreCount; s++) {
    const goreGeo = new THREE.SphereGeometry(1.44, 6, 16, s * goreAng, goreAng * 0.96)
    const gore = new THREE.Mesh(goreGeo, clayMat(balGoreCols[s % balGoreCols.length], { roughness: 0.80, key: 'bal_g' + (s % 4) }))
    gore.scale.set(1.0, 1.20, 1.0)
    gore.castShadow = true
    balloonGroup.add(gore)
  }
  const crownRosette = new THREE.Mesh(
    new THREE.ExtrudeGeometry(makeScallopedRibbonShape(THREE, 0.14, 0.44, 12, 0.08), { depth: 0.05, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.008, bevelSegments: 1 }),
    paperMat('#e8dcc6')
  )
  crownRosette.rotation.x = Math.PI * 0.5
  crownRosette.position.y = 1.72
  const topFinial = new THREE.Mesh(makeLatheGeo(THREE, [[0.01, 0], [0.16, 0.04], [0.07, 0.14], [0.10, 0.24], [0.01, 0.34]], 12), brassMat)
  topFinial.position.y = 1.72

  const eqRing = new THREE.Mesh(new THREE.TorusGeometry(1.44, 0.075, 10, 32), brassMat)
  eqRing.rotation.x = Math.PI * 0.5
  eqRing.position.y = 0.05
  const eqCollarA = new THREE.Mesh(makeScallopedRibbonGeo(THREE, 1.38, 1.54, 18, 0.06, 0.055, 72), paperMat('#e8dcc6'))
  eqCollarA.position.y = 0.09
  const eqCollarB = new THREE.Mesh(makeScallopedRibbonGeo(THREE, 1.38, 1.50, 18, 0.05, 0.05, 72), paperMat('#8b2e3b'))
  eqCollarB.position.y = -0.02
  balloonGroup.add(crownRosette, topFinial, eqRing, eqCollarA, eqCollarB)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    const stud = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), brassMat)
    stud.position.set(Math.cos(a) * 1.49, 0.05, Math.sin(a) * 1.49)
    balloonGroup.add(stud)
  }

  // 縮口領圈＋8 面迷你三角彩旗
  const throatRing = new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.07, 10, 20), brassMat)
  throatRing.rotation.x = Math.PI * 0.5
  throatRing.position.y = -1.36
  balloonGroup.add(throatRing)
  const penColsBal = ['#d94638', '#facc15', '#38bdf8', '#e8dcc6']
  const triSh = new THREE.Shape()
  triSh.moveTo(-0.14, 0); triSh.lineTo(0.14, 0); triSh.lineTo(0, -0.26); triSh.closePath()
  const triGeoBal = new THREE.ExtrudeGeometry(triSh, { depth: 0.024, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.003, bevelSegments: 1 })
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    const pFlag = new THREE.Mesh(triGeoBal, paperMat(penColsBal[i % 4]))
    pFlag.position.set(Math.cos(a) * 0.58, -1.34, Math.sin(a) * 0.58)
    pFlag.rotation.y = -a + Math.PI * 0.5
    balloonGroup.add(pFlag)
  }

  // 4 條斜向黃銅懸索＋燃燒噴嘴與暖橘火焰
  for (let c = 0; c < 4; c++) {
    const ca = (c / 4) * Math.PI * 2 + Math.PI * 0.25
    const pTop = new THREE.Vector3(Math.cos(ca) * 0.52, -1.38, Math.sin(ca) * 0.52)
    const pBot = new THREE.Vector3(Math.cos(ca) * 0.30, -2.06, Math.sin(ca) * 0.30)
    const diff = new THREE.Vector3().subVectors(pBot, pTop)
    const len = diff.length()
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, len, 6), brassMat)
    cable.position.copy(pTop).addScaledVector(diff, 0.5)
    cable.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), diff.normalize())
    balloonGroup.add(cable)
  }
  const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.14, 0.18, 10), brassMat)
  nozzle.position.y = -1.78
  const burnerMat = regNightGlow(
    clayMat('#ffb84d', { emissive: '#ff9624', emissiveIntensity: 0.65, transparent: true, opacity: 0.85, roughness: 0.4 }),
    2.6, 0.45, 1.5
  )
  const burnerOrb = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.36, 10), burnerMat)
  burnerOrb.position.y = -1.54
  balloonGroup.add(nozzle, burnerOrb)

  // 編織黏土藤籃＋胡桃木框＋酒紅護角＋4 顆掛籃沙包
  const bkYard = createClayYard(THREE)
  bkYard.bevelBox([0, 0, 0], [0.58, 0.46, 0.58], '#8d623c', 0.07, null, 0.36)
  for (let r = -1; r <= 1; r++) {
    bkYard.bevelBox([0, r * 0.13, 0], [0.62, 0.06, 0.62], r % 2 === 0 ? '#a9794c' : '#7a5230', 0.02, null, 0.28)
  }
  bkYard.bevelBox([0, 0.24, 0], [0.64, 0.07, 0.64], '#5c3e2a', 0.03, null, 0.28)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      bkYard.bevelBox([sx * 0.29, 0, sz * 0.29], [0.09, 0.48, 0.09], '#7d323c', 0.02, null, 0.25)
    }
    bkYard.sphere([sx * 0.36, 0.05, 0], 0.10, '#cbb68e', [0.85, 1.25, 0.85], null, 0.28)
    bkYard.sphere([0, 0.05, sx * 0.36], 0.10, '#cbb68e', [0.85, 1.25, 0.85], null, 0.28)
  }
  const bBasket = new THREE.Mesh(bkYard.finish(), vertexClayMat)
  bBasket.position.y = -2.26
  bBasket.castShadow = true
  balloonGroup.add(bBasket)
  balloonGroup.traverse((ch) => { if (ch.isMesh) ch.userData.isBalloon = true })
  scene.add(balloonGroup)

  function makeScallopedRibbonShape(THREE_REF, rInner, rOuter, waves, amp) {
    const sh = new THREE_REF.Shape()
    const segs = 48
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2
      const rr = rOuter + Math.sin(a * waves) * amp
      if (i === 0) sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr)
      else sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr)
    }
    sh.closePath()
    if (rInner > 0.01) {
      const hole = new THREE_REF.Path()
      for (let i = segs; i >= 0; i--) {
        const a = (i / segs) * Math.PI * 2
        if (i === segs) hole.moveTo(Math.cos(a) * rInner, Math.sin(a) * rInner)
        else hole.lineTo(Math.cos(a) * rInner, Math.sin(a) * rInner)
      }
      hole.closePath()
      sh.holes.push(hole)
    }
    return sh
  }

  // ── 單幕劇紙雕日月懸絲舞台裝置 ＋ 3D 層疊剪紙銀河拱門與黃銅星座線 ──
  const celestialStageGroup = new THREE.Group()
  scene.add(celestialStageGroup)

  function makePaperStarGeo(rOut, rIn, points, depth) {
    const sh = new THREE.Shape()
    const total = points * 2
    for (let i = 0; i < total; i++) {
      const a = (i / total) * Math.PI * 2 + Math.PI * 0.5
      const rr = i % 2 === 0 ? rOut : rIn
      if (i === 0) sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr)
      else sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr)
    }
    sh.closePath()
    const g = new THREE.ExtrudeGeometry(sh, { depth: depth || 0.06, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.008, bevelSegments: 1 })
    g.center()
    return g
  }

  // 1) 紙雕太陽（雙條黃銅懸絲直通畫面上緣「吊桿區」＋3 層日冕圓盤＋12 道交錯紙藝光芒）
  const sunPropGroup = new THREE.Group()
  sunPropGroup.position.set(-5.6, 4.2, -18.5)
  const wireGeoLong = new THREE.CylinderGeometry(0.022, 0.022, 16.0, 6)
  for (const wx of [-0.55, 0.55]) {
    const wire = new THREE.Mesh(wireGeoLong, brassMat)
    wire.position.set(wx, 9.6, 0)
    sunPropGroup.add(wire)
  }
  const sunSpreader = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.24, 8), brassMat)
  sunSpreader.rotation.z = Math.PI * 0.5
  sunSpreader.position.y = 1.98
  const sunDiscBack = new THREE.Mesh(new THREE.CylinderGeometry(1.48, 1.48, 0.08, 28), paperMat('#e08a2e', { backlit: true, emissive: '#ff9d2e', emissiveIntensity: 0.42 }))
  sunDiscBack.rotation.x = Math.PI * 0.5
  sunDiscBack.position.z = -0.06
  const sunDiscMid = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.18, 0.09, 28), paperMat('#edb442', { backlit: true, emissive: '#ffbf47', emissiveIntensity: 0.55 }))
  sunDiscMid.rotation.x = Math.PI * 0.5
  sunDiscMid.position.z = 0.02
  const sunDiscFront = new THREE.Mesh(new THREE.CylinderGeometry(0.84, 0.84, 0.10, 28), paperMat('#f5dc98', { backlit: true, emissive: '#ffd97a', emissiveIntensity: 0.62 }))
  sunDiscFront.rotation.x = Math.PI * 0.5
  sunDiscFront.position.z = 0.10
  const sunRivet = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8), brassMat)
  sunRivet.position.z = 0.16
  const sunRaysPivot = new THREE.Group()
  const rayTriSh = new THREE.Shape()
  rayTriSh.moveTo(-0.24, 0); rayTriSh.lineTo(0.24, 0); rayTriSh.lineTo(0, 0.86); rayTriSh.closePath()
  const rayTriGeo = new THREE.ExtrudeGeometry(rayTriSh, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.008, bevelSegments: 1 })
  rayTriGeo.translate(0, 0, -0.025)
  const rayWaveSh = new THREE.Shape()
  rayWaveSh.moveTo(-0.20, 0)
  rayWaveSh.quadraticCurveTo(-0.34, 0.42, 0.0, 0.96)
  rayWaveSh.quadraticCurveTo(0.34, 0.42, 0.20, 0)
  rayWaveSh.closePath()
  const rayWaveGeo = new THREE.ExtrudeGeometry(rayWaveSh, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.008, bevelSegments: 1 })
  rayWaveGeo.translate(0, 0, -0.025)
  const rayMatA = paperMat('#e89935', { backlit: true, emissive: '#ffaa33', emissiveIntensity: 0.48 })
  const rayMatB = paperMat('#f2c85b', { backlit: true, emissive: '#ffd25c', emissiveIntensity: 0.52 })
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2
    const rMesh = new THREE.Mesh(i % 2 === 0 ? rayWaveGeo : rayTriGeo, i % 2 === 0 ? rayMatA : rayMatB)
    rMesh.position.set(Math.cos(a) * 1.24, Math.sin(a) * 1.24, i % 2 === 0 ? -0.03 : 0.05)
    rMesh.rotation.z = a - Math.PI * 0.5
    sunRaysPivot.add(rMesh)
  }
  sunPropGroup.add(sunSpreader, sunRaysPivot, sunDiscBack, sunDiscMid, sunDiscFront, sunRivet)
  sunPropGroup.traverse((ch) => { if (ch.isMesh) ch.userData.isStageSun = true })
  celestialStageGroup.add(sunPropGroup)

  // 2) 紙雕彎月與垂星吊飾（雙條黃銅懸絲＋三層彎月紙卡＋內嵌搖擺金星＋4 件側翼小星雲吊飾）
  const moonPropGroup = new THREE.Group()
  moonPropGroup.position.set(6.8, 22.0, -18.5)
  moonPropGroup.visible = false
  for (const wx of [-0.52, 0.52]) {
    const wire = new THREE.Mesh(wireGeoLong, brassMat)
    wire.position.set(wx, 9.8, 0)
    moonPropGroup.add(wire)
  }
  const moonCross = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.56, 8), brassMat)
  moonCross.rotation.z = Math.PI * 0.5
  moonCross.position.y = 2.08
  function makeCrescentGeo(outerR, innerR, offsetX, depth) {
    const sh = new THREE.Shape()
    const segs = 32
    for (let i = 0; i <= segs; i++) {
      const a = 0.55 + (i / segs) * (Math.PI * 2 - 1.10)
      if (i === 0) sh.moveTo(Math.cos(a) * outerR, Math.sin(a) * outerR)
      else sh.lineTo(Math.cos(a) * outerR, Math.sin(a) * outerR)
    }
    for (let i = segs; i >= 0; i--) {
      const a = 0.55 + (i / segs) * (Math.PI * 2 - 1.10)
      const ix = offsetX + Math.cos(a) * innerR
      const iy = Math.sin(a) * innerR
      sh.lineTo(ix, iy)
    }
    sh.closePath()
    const g = new THREE.ExtrudeGeometry(sh, { depth: depth || 0.08, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 1 })
    g.center()
    return g
  }
  const moonBack = new THREE.Mesh(makeCrescentGeo(1.62, 1.24, 0.58, 0.07), paperMat('#29406b'))
  moonBack.position.set(-0.06, -0.04, -0.10)
  const moonMid = new THREE.Mesh(makeCrescentGeo(1.58, 1.22, 0.56, 0.08), regNightGlow(paperMat('#d9b86c', { backlit: true, emissive: '#e5ba5c', emissiveIntensity: 0.45 }), 1.25, 0.35, 0.8))
  moonMid.position.set(0.02, 0.0, -0.02)
  const moonFront = new THREE.Mesh(makeCrescentGeo(1.52, 1.18, 0.54, 0.09), regNightGlow(paperMat('#ece2cf', { backlit: true, emissive: '#e8d9b5', emissiveIntensity: 0.65 }), 1.45, 0.4, 0.9))
  moonFront.position.set(0.06, 0.02, 0.06)

  const danglingStarPivot = new THREE.Group()
  danglingStarPivot.position.set(0.45, 0.98, 0.06)
  const dWire = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.15, 6), brassMat)
  dWire.position.y = -0.58
  const dStar = new THREE.Mesh(makePaperStarGeo(0.32, 0.14, 5, 0.06), regNightGlow(paperMat('#f4cd72', { backlit: true, emissive: '#f5be4f', emissiveIntensity: 0.72 }), 1.8, 0.45, 1.2))
  dStar.position.y = -1.24
  danglingStarPivot.add(dWire, dStar)

  const mobileExtras = []
  ;[[-1.55, 0.4, -0.95, 0.22], [-0.95, 0.2, -1.65, 0.18], [1.45, 0.3, -1.10, 0.20], [1.85, 0.1, -0.55, 0.16]].forEach(([mx, my, dy, sr], idx) => {
    const pv = new THREE.Group()
    pv.position.set(mx, 2.04, 0.02)
    const thread = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, Math.abs(dy) + (2.04 - my), 5), brassMat)
    thread.position.y = -(Math.abs(dy) + (2.04 - my)) * 0.5
    const ornament = new THREE.Mesh(makePaperStarGeo(sr, sr * 0.44, idx % 2 === 0 ? 4 : 5, 0.05), paperMat(idx % 2 === 0 ? '#ede3cf' : '#f4cd72', { backlit: true, emissive: '#f5d07a', emissiveIntensity: 0.55 }))
    ornament.position.y = -(Math.abs(dy) + (2.04 - my))
    pv.add(thread, ornament)
    moonPropGroup.add(pv)
    mobileExtras.push({ pv, phase: idx * 1.4 })
  })
  moonPropGroup.add(moonCross, moonBack, moonMid, moonFront, danglingStarPivot)
  moonPropGroup.traverse((ch) => { if (ch.isMesh) ch.userData.isStageMoon = true })
  celestialStageGroup.add(moonPropGroup)

  // 3) 3D 層疊剪紙銀河拱帶＋18 顆立體星辰＋2 組黃銅絲星座連線
  const nightGalaxyGroup = new THREE.Group()
  nightGalaxyGroup.position.set(0, 2.8, -23.5)
  nightGalaxyGroup.visible = false
  const galaxyMats = []
  function makeMilkyRibbonGeo(halfW, baseH, thickness, archLift) {
    const sh = new THREE.Shape()
    const segs = 28
    for (let i = 0; i <= segs; i++) {
      const u = i / segs
      const x = (u * 2 - 1) * halfW
      const y = Math.sin(u * Math.PI) * archLift + Math.sin(u * Math.PI * 2) * 0.65 + thickness * 0.5
      if (i === 0) sh.moveTo(x, y)
      else sh.lineTo(x, y)
    }
    for (let i = segs; i >= 0; i--) {
      const u = i / segs
      const x = (u * 2 - 1) * halfW
      const y = Math.sin(u * Math.PI) * archLift + Math.sin(u * Math.PI * 2) * 0.65 - thickness * 0.5
      sh.lineTo(x, y)
    }
    sh.closePath()
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.08, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 1 })
    g.translate(0, baseH, -0.04)
    return g
  }
  ;[['#1f3969', 16.5, 2.8, 2.2, -0.35], ['#31558f', 15.2, 2.0, 2.4, 0.0], ['#4e76b0', 13.8, 1.3, 2.6, 0.32]].forEach(([col, hw, th, lift, zOff], i) => {
    const gm = paperMat(col, { backlit: true, emissive: col, emissiveIntensity: 0.35, transparent: true, opacity: 0.0, key: 'mw_rib_' + i })
    const m = new THREE.Mesh(makeMilkyRibbonGeo(hw, -1.2, th, lift), gm)
    m.position.z = zOff
    nightGalaxyGroup.add(m)
    galaxyMats.push(gm)
  })
  const gStarCols = ['#f4cd72', '#ede3cf', '#9ec5ff']
  for (let i = 0; i < 18; i++) {
    const u = i / 17
    const sx = (u * 2 - 1) * 14.2 + (hash2(i, 7) - 0.5) * 1.4
    const sy = Math.sin(u * Math.PI) * 2.5 - 0.9 + (hash2(i, 19) - 0.5) * 2.2
    const sz = 0.55 + (i % 3) * 0.25
    const sMat = paperMat(gStarCols[i % 3], { backlit: true, emissive: gStarCols[i % 3], emissiveIntensity: 0.68, transparent: true, opacity: 0.0, key: 'mw_st_' + (i % 3) })
    const st = new THREE.Mesh(makePaperStarGeo(0.24 + (i % 3) * 0.08, 0.10 + (i % 3) * 0.03, i % 2 === 0 ? 4 : 5, 0.05), sMat)
    st.position.set(sx, sy, sz)
    st.rotation.z = hash2(i, 3) * 1.2
    nightGalaxyGroup.add(st)
    galaxyMats.push(sMat)
  }
  const constellations = [
    [[-10.5, 2.2], [-8.8, 3.0], [-7.2, 2.4], [-6.0, 3.5]],
    [[6.8, 3.2], [8.2, 4.1], [9.8, 3.4], [11.2, 4.3], [9.8, 2.1]],
  ]
  const brassConstMat = new THREE.MeshStandardMaterial({ color: '#e6ba5e', metalness: 0.85, roughness: 0.25, emissive: '#a87b28', emissiveIntensity: 0.35, transparent: true, opacity: 0.0 })
  galaxyMats.push(brassConstMat)
  constellations.forEach((pts) => {
    for (let i = 0; i < pts.length; i++) {
      const node = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 6), brassConstMat)
      node.position.set(pts[i][0], pts[i][1], 0.85)
      nightGalaxyGroup.add(node)
      if (i > 0) {
        const a = new THREE.Vector3(pts[i - 1][0], pts[i - 1][1], 0.85)
        const b = new THREE.Vector3(pts[i][0], pts[i][1], 0.85)
        const d = new THREE.Vector3().subVectors(b, a)
        const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, d.length(), 5), brassConstMat)
        rod.position.copy(a).addScaledVector(d, 0.5)
        rod.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())
        nightGalaxyGroup.add(rod)
      }
    }
  })
  celestialStageGroup.add(nightGalaxyGroup)
  let stageSwing = 0

  const airdropCrates = []
  function spawnAirdropCrate(startX, startY, startZ, targetX, targetZ) {
    const g = new THREE.Group()
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), paperMat('#e8dec8'))
    canopy.position.y = 0.72
    const crate = new THREE.Mesh(makeRoundedBoxGeo(THREE, 0.36, 0.34, 0.36, 0.05), walnutMat)
    const band = new THREE.Mesh(makeRoundedBoxGeo(THREE, 0.38, 0.09, 0.38, 0.02), brassMat)
    g.add(canopy, crate, band)
    g.position.set(startX, startY, startZ)
    scene.add(g)
    airdropCrates.push({
      group: g,
      sx: startX, sy: startY, sz: startZ,
      tx: targetX, ty: heightAt(targetX, targetZ) + 0.22, tz: targetZ,
      t: 0, dur: 0.85,
    })
  }

  // ── 夜間黃金螢火蟲粒子（約 24 顆軟圓光暈於草坪與池塘間飄浮）──
  const FIREFLY_COUNT = 24
  const ffPos = new Float32Array(FIREFLY_COUNT * 3)
  const ffSeed = new Float32Array(FIREFLY_COUNT * 3)
  for (let i = 0; i < FIREFLY_COUNT; i++) {
    const a = (i / FIREFLY_COUNT) * Math.PI * 2 + hash2(i, 3) * 0.4
    const rr = i < 8 ? (1.2 + hash2(i, 9) * 1.4) : (2.6 + hash2(i, 7) * 6.8)
    const bx = i < 8 ? POND_X + Math.cos(a) * rr : Math.cos(a) * rr
    const bz = i < 8 ? POND_Z + Math.sin(a) * rr : Math.sin(a) * rr
    const by = heightAt(bx, bz) + 0.75 + hash2(i, 15) * 1.35
    ffPos[i * 3] = bx; ffPos[i * 3 + 1] = by; ffPos[i * 3 + 2] = bz
    ffSeed[i * 3] = bx; ffSeed[i * 3 + 1] = by; ffSeed[i * 3 + 2] = bz
  }
  const fireflyGeo = new THREE.BufferGeometry()
  fireflyGeo.setAttribute('position', new THREE.BufferAttribute(ffPos, 3))
  const fireflyMat = new THREE.ShaderMaterial({
    uniforms: {
      uOpacity: { value: 0.0 },
      uTime: { value: 0.0 },
      uSize: { value: 36.0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: 'uniform float uSize; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = uSize / max(1.0, -mv.z); gl_Position = projectionMatrix * mv; }',
    fragmentShader: [
      'uniform float uOpacity;',
      'void main() {',
      '  float d = length(gl_PointCoord - vec2(0.5));',
      '  float glow = smoothstep(0.5, 0.06, d);',
      '  if (glow <= 0.01) discard;',
      '  gl_FragColor = vec4(1.0, 0.86, 0.42, glow * glow * uOpacity);',
      '}',
    ].join('\n'),
  })
  const fireflyPoints = new THREE.Points(fireflyGeo, fireflyMat)
  fireflyPoints.visible = false
  scene.add(fireflyPoints)

  // ── 戲劇化日／黃昏／夜／黎明轉場狀態機（TIME_STAGES + TIME_KEYFRAMES + onTimeStageChange）──
  const TIME_STAGES = [
    { id: 'day', label: '日間', btnText: '☀️ 日間', pos: 0.0 },
    { id: 'dusk', label: '黃昏', btnText: '🌅 黃昏', pos: 1.0 },
    { id: 'night', label: '夜景', btnText: '🌙 夜景', pos: 2.0 },
  ]
  const TIME_KEYFRAMES = [
    {
      pos: 0.0,
      id: 'day',
      sky: { top: '#dbe8f5', mid: '#efeae0', horizon: '#faf6ef', duskBand: 0.0, night: 0.0, moonAlpha: 0.0 },
      sun: { az: 0.72, el: 0.84, col: '#fff2d6', int: 2.15 },
      hemi: { sky: '#fff4de', gnd: '#5d4735', int: 0.56 },
      rim: { col: '#ffd38e', int: 0.62 },
      plazaFill: { col: '#ffaa44', int: 0.0 },
      exposure: 1.04,
      warmth: 0.05,
      rainbowAlpha: 1.0,
      fireflyAlpha: 0.0,
      cloudTint: '#ffffff',
    },
    {
      pos: 1.0,
      id: 'dusk',
      sky: { top: '#3c2e78', mid: '#cf7d8d', horizon: '#ffc086', duskBand: 1.0, night: 0.25, moonAlpha: 0.0 },
      sun: { az: -2.18, el: 0.30, col: '#ffab66', int: 1.85 },
      hemi: { sky: '#ffb996', gnd: '#45303a', int: 0.54 },
      rim: { col: '#ff8f5e', int: 0.88 },
      plazaFill: { col: '#ffaa44', int: 1.4 },
      exposure: 1.03,
      warmth: 0.16,
      rainbowAlpha: 0.16,
      fireflyAlpha: 0.50,
      cloudTint: '#f5cbb8',
    },
    {
      pos: 2.0,
      id: 'night',
      sky: { top: '#091029', mid: '#17294f', horizon: '#264470', duskBand: 0.15, night: 1.0, moonAlpha: 1.0 },
      sun: { az: 2.48, el: 0.80, col: '#9ec4ff', int: 0.85 },
      hemi: { sky: '#3e6db8', gnd: '#1b2438', int: 0.42 },
      rim: { col: '#6da6ff', int: 0.68 },
      plazaFill: { col: '#ffaa44', int: 2.6 },
      exposure: 1.06,
      warmth: -0.03,
      rainbowAlpha: 0.0,
      fireflyAlpha: 1.0,
      cloudTint: '#8ba4cc',
    },
    {
      pos: 2.5,
      id: 'dawn',
      sky: { top: '#4f5d96', mid: '#d48b94', horizon: '#f6b299', duskBand: 0.75, night: 0.22, moonAlpha: 0.18 },
      sun: { az: 1.35, el: 0.28, col: '#ffc196', int: 1.55 },
      hemi: { sky: '#ffd2ba', gnd: '#4d3a3a', int: 0.52 },
      rim: { col: '#ffb38a', int: 0.75 },
      plazaFill: { col: '#ffaa44', int: 0.80 },
      exposure: 1.04,
      warmth: 0.11,
      rainbowAlpha: 0.45,
      fireflyAlpha: 0.25,
      cloudTint: '#f7d9c6',
    },
    {
      pos: 3.0,
      id: 'day_wrap',
      sky: { top: '#dbe8f5', mid: '#efeae0', horizon: '#faf6ef', duskBand: 0.0, night: 0.0, moonAlpha: 0.0 },
      sun: { az: 0.72, el: 0.84, col: '#fff2d6', int: 2.15 },
      hemi: { sky: '#fff4de', gnd: '#5d4735', int: 0.56 },
      rim: { col: '#ffd38e', int: 0.62 },
      plazaFill: { col: '#ffaa44', int: 0.0 },
      exposure: 1.04,
      warmth: 0.05,
      rainbowAlpha: 1.0,
      fireflyAlpha: 0.0,
      cloudTint: '#ffffff',
    },
  ]

  const timeHooks = []
  function onTimeStageChange(fn) {
    if (typeof fn === 'function') timeHooks.push(fn)
    return () => {
      const idx = timeHooks.indexOf(fn)
      if (idx >= 0) timeHooks.splice(idx, 1)
    }
  }

  const timeState = { modeIdx: 0, targetStep: 0, pos: 0, fromPos: 0, toPos: 0, t: 1, dur: 1.6 }
  let currentDaylightMask = 1.0
  const _cA = new THREE.Color(), _cB = new THREE.Color(), _sunVec = new THREE.Vector3()
  const _skyTop = new THREE.Color(), _skyMid = new THREE.Color(), _skyHor = new THREE.Color(), _sunCol = new THREE.Color()
  const _skyArg = { top: _skyTop, mid: _skyMid, horizon: _skyHor, sunDir: _sunVec, sunCol: _sunCol, moonAlpha: 0, duskBand: 0, night: 0 }

  function lerpNum(a, b, u) { return a + (b - a) * u }
  function lerpAngle(a, b, u) {
    const d = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI
    return a + d * u
  }
  function lerpHex(hexA, hexB, u, out) {
    _cA.set(hexA); _cB.set(hexB)
    return out.copy(_cA).lerp(_cB, u)
  }

  function applyAtmosphereAtPos(rawPos) {
    const p = ((rawPos % 3) + 3) % 3
    let kfA = TIME_KEYFRAMES[0], kfB = TIME_KEYFRAMES[1]
    for (let i = 0; i < TIME_KEYFRAMES.length - 1; i++) {
      if (p >= TIME_KEYFRAMES[i].pos && p <= TIME_KEYFRAMES[i + 1].pos) {
        kfA = TIME_KEYFRAMES[i]
        kfB = TIME_KEYFRAMES[i + 1]
        break
      }
    }
    const span = Math.max(0.001, kfB.pos - kfA.pos)
    const u = Math.max(0, Math.min(1, (p - kfA.pos) / span))

    const az = lerpAngle(kfA.sun.az, kfB.sun.az, u)
    const el = lerpNum(kfA.sun.el, kfB.sun.el, u)
    const cosEl = Math.cos(el)
    _sunVec.set(Math.sin(az) * cosEl * 35, Math.sin(el) * 35, Math.cos(az) * cosEl * 35)
    sunLight.position.copy(_sunVec)
    lerpHex(kfA.sun.col, kfB.sun.col, u, sunLight.color)
    sunLight.intensity = lerpNum(kfA.sun.int, kfB.sun.int, u)

    lerpHex(kfA.hemi.sky, kfB.hemi.sky, u, hemiLight.color)
    lerpHex(kfA.hemi.gnd, kfB.hemi.gnd, u, hemiLight.groundColor)
    hemiLight.intensity = lerpNum(kfA.hemi.int, kfB.hemi.int, u)

    lerpHex(kfA.rim.col, kfB.rim.col, u, rimLight.color)
    rimLight.intensity = lerpNum(kfA.rim.int, kfB.rim.int, u)

    lerpHex(kfA.plazaFill.col, kfB.plazaFill.col, u, plazaFillLight.color)
    plazaFillLight.intensity = lerpNum(kfA.plazaFill.int, kfB.plazaFill.int, u)

    lerpHex(kfA.sky.top, kfB.sky.top, u, _skyTop)
    lerpHex(kfA.sky.mid, kfB.sky.mid, u, _skyMid)
    lerpHex(kfA.sky.horizon, kfB.sky.horizon, u, _skyHor)
    _sunCol.copy(sunLight.color)
    _skyArg.moonAlpha = lerpNum(kfA.sky.moonAlpha, kfB.sky.moonAlpha, u)
    _skyArg.duskBand = lerpNum(kfA.sky.duskBand, kfB.sky.duskBand, u)
    _skyArg.night = lerpNum(kfA.sky.night, kfB.sky.night, u)
    applySkyKeyframes(skyUniforms, _skyArg)

    hdrPipeline.setToneParams(lerpNum(kfA.exposure, kfB.exposure, u), lerpNum(kfA.warmth, kfB.warmth, u))

    // D5 修復：彩虹隨白晝遮罩平滑淡出，夜景完全隱藏
    const rAlpha = lerpNum(kfA.rainbowAlpha, kfB.rainbowAlpha, u)
    currentDaylightMask = rAlpha
    for (let i = 0; i < rainbowMats.length; i++) rainbowMats[i].opacity = rAlpha
    rainbowGroup.visible = rAlpha > 0.02

    // 單幕劇紙雕太陽／彎月懸絲舞台編排 ＋ 3D 層疊剪紙銀河淡入
    let sunX = -5.6, sunY = 4.2, sunZ = -18.5, sunVis = true
    let moonX = 6.2, moonY = 18.0, moonZ = -18.5, moonVis = false
    let mwAlpha = 0.0
    if (p <= 1.0) {
      sunX = lerpNum(-5.6, -11.0, p)
      sunY = lerpNum(4.2, 0.2, p)
      sunZ = lerpNum(-18.5, -17.5, p)
      sunVis = true
      moonX = lerpNum(6.6, 6.2, p)
      moonY = lerpNum(16.0, 6.8, p)
      moonVis = p > 0.12
      mwAlpha = Math.max(0, (p - 0.45) / 0.55) * 0.28
    } else if (p <= 2.0) {
      const k = p - 1.0
      sunX = lerpNum(-11.0, -12.6, k)
      sunY = lerpNum(0.2, 18.0, k)
      sunVis = k < 0.72
      moonX = lerpNum(6.2, 5.8, k)
      moonY = lerpNum(6.8, 3.6, k)
      moonVis = true
      mwAlpha = lerpNum(0.28, 1.0, k)
    } else {
      const k = p - 2.0
      sunX = lerpNum(-5.6, -5.6, k)
      sunY = lerpNum(18.0, 4.2, k)
      sunVis = k > 0.18
      moonX = lerpNum(5.8, 6.2, k)
      moonY = lerpNum(3.6, 18.0, k)
      moonVis = k < 0.85
      mwAlpha = Math.max(0, 1.0 - k * 1.35)
    }
    sunPropGroup.position.set(sunX, sunY, sunZ)
    sunPropGroup.visible = sunVis
    moonPropGroup.position.set(moonX, moonY, moonZ)
    moonPropGroup.visible = moonVis
    nightGalaxyGroup.visible = mwAlpha > 0.02
    for (let i = 0; i < galaxyMats.length; i++) galaxyMats[i].opacity = mwAlpha

    // 雲朵於黃昏／夜景微染天光色調與柔和自發光（無需額外燈源）
    lerpHex(kfA.cloudTint, kfB.cloudTint, u, cloudCardMat.color)
    const cloudEmissiveHex = p < 1.0 ? ['#6a5f50', '#7a4c3e'] : p < 2.0 ? ['#7a4c3e', '#24304d'] : ['#24304d', '#6a5f50']
    const cloudEmissiveU = p < 1.0 ? p : p < 2.0 ? p - 1.0 : p - 2.0
    lerpHex(cloudEmissiveHex[0], cloudEmissiveHex[1], cloudEmissiveU, cloudCardMat.emissive)
    cloudCardMat.emissiveIntensity = p < 1.0 ? lerpNum(0.13, 0.17, p) : p < 2.0 ? lerpNum(0.17, 0.09, p - 1.0) : lerpNum(0.09, 0.13, p - 2.0)

    // 螢火蟲透明度
    const ffAlpha = lerpNum(kfA.fireflyAlpha, kfB.fireflyAlpha, u)
    fireflyMat.uniforms.uOpacity.value = ffAlpha
    fireflyPoints.visible = ffAlpha > 0.02

    // 夜間發光材質曲線插值
    for (let i = 0; i < nightGlowMats.length; i++) {
      const g = nightGlowMats[i]
      let eInt
      if (p <= 1.0) eInt = lerpNum(g.day, g.dusk, p)
      else if (p <= 2.0) eInt = lerpNum(g.dusk, g.night, p - 1.0)
      else eInt = lerpNum(g.night, g.day, p - 2.0)
      g.mat.emissiveIntensity = eInt
    }
  }

  function advanceTimeStage() {
    if (timeState.t >= 1) {
      const norm = ((timeState.targetStep % 3) + 3) % 3
      timeState.targetStep = norm
      timeState.pos = norm
    }
    timeState.targetStep += 1
    timeState.modeIdx = timeState.targetStep % TIME_STAGES.length
    timeState.fromPos = timeState.pos
    timeState.toPos = timeState.targetStep
    timeState.t = 0
    timeState.dur = (api.reducedMotion && api.reducedMotion()) ? 0.35 : 1.6
    stageSwing = 1.0

    const stageCfg = TIME_STAGES[timeState.modeIdx]
    const tb = $('isl-time-btn')
    if (tb) tb.textContent = stageCfg.btnText

    const chords = [
      [523.25, 659.25, 783.99],
      [440.0, 554.37, 659.25],
      [392.0, 493.88, 587.33],
    ]
    playChord(chords[timeState.modeIdx], 0.24, 'sine', 0.045)
    islandEvents.emit('time:change', { stage: stageCfg })
    for (let i = 0; i < timeHooks.length; i++) {
      try { timeHooks[i](stageCfg, timeState) } catch {}
    }
  }
  const initStageIdx = TIME_STAGES.findIndex((s) => s.id === save.timeStage)
  if (initStageIdx >= 0) {
    timeState.modeIdx = initStageIdx
    timeState.targetStep = initStageIdx
    timeState.pos = TIME_STAGES[initStageIdx].pos
    timeState.fromPos = timeState.pos
    timeState.toPos = timeState.pos
  }
  applyAtmosphereAtPos(TIME_STAGES[timeState.modeIdx].pos)

  let islandSyncChannel = null
  try {
    if (typeof BroadcastChannel !== 'undefined') islandSyncChannel = new BroadcastChannel('luckytalk_island_sync')
  } catch {}
  window.__ISLAND_EVENTS__ = islandEvents
  islandEvents.on('time:change', (payload) => {
    const stg = payload && payload.stage
    if (!stg || !stg.id) return
    save.timeStage = normalizeStageId(stg.id)
    persistSave()
    try {
      window.dispatchEvent(new CustomEvent('luckytalk:island-time', { detail: { stage: stg } }))
    } catch {}
    if (islandSyncChannel) {
      try { islandSyncChannel.postMessage({ type: 'time:change', stage: stg }) } catch {}
    }
  })

  // ── Q 版黏土人偶（15 束波浪髮絲＋層次大衣＋針織圍巾）──
  function createClayAvatar(coatHex, hairHex, scarfHex, name, isMe) {
    const g = new THREE.Group()
    // 試樣階段：只有玩家用新塑形，NPC 保留舊版供對照
    let bodyRig, armL, armR, legL, legR
    if (isMe) {
      const rig = createPlayerAvatarRig(THREE, coatHex, hairHex, scarfHex)
      ;({ bodyRig, armL, armR, legL, legR } = rig)
    } else {
      bodyRig = new THREE.Group()
      const ay = createClayYard(THREE)
      ay.lathe([0, 0.18, 0], [[0.01, 0], [0.34, 0], [0.31, 0.34], [0.22, 0.54], [0.01, 0.54]], 14, coatHex, null, 0.30)
      ay.bevelBox([0, 0.42, 0.20], [0.16, 0.34, 0.12], '#e8dac3', 0.04, null, 0.15)
      ay.bevelBox([0, 0.46, -0.25], [0.30, 0.32, 0.16], '#5c3e2a', 0.06, null, 0.30)
      ay.cyl([0, 0.72, 0], 0.27, 0.29, 0.14, 14, scarfHex, null, 0.20)
      ay.bevelBox([0.14, 0.52, 0.26], [0.11, 0.34, 0.08], scarfHex, 0.04, [0, 0, -0.14], 0.18)
      ay.sphere([0, 1.08, 0], 0.38, '#f0d8bd', [1.02, 0.98, 0.98], null, 0.18)
      for (const sx of [-1, 1]) ay.sphere([sx * 0.37, 1.04, -0.02], 0.085, '#f0d8bd', null, null, 0.20)
      ay.sphere([0, 1.18, -0.09], 0.40, hairHex, [1.05, 0.92, 1.04], null, 0.28)
      for (let i = -3; i <= 3; i++) {
        ay.sphere([i * 0.105, 1.32 - Math.abs(i) * 0.035, 0.20 - Math.abs(i) * 0.04], 0.15, hairHex, [1.05, 0.80, 1.22], [0.2, i * 0.18, 0], 0.22)
      }
      for (let i = 0; i < 6; i++) {
        const ha = -2.2 + (i / 5) * 4.4
        ay.sphere([Math.sin(ha) * 0.34, 1.26, Math.cos(ha) * 0.28 - 0.12], 0.17, hairHex, [1.0, 0.85, 1.0], null, 0.28)
      }
      const mesh = new THREE.Mesh(ay.finish(), vertexClayMat); mesh.castShadow = true; bodyRig.add(mesh)

      const eyeMat = new THREE.MeshStandardMaterial({ color: '#1b1d24', roughness: 0.08, metalness: 0.1 })
      const shineMat = new THREE.MeshBasicMaterial({ color: '#ffffff' })
      const cheekMat = new THREE.MeshBasicMaterial({ color: '#eb94a8', transparent: true, opacity: 0.46 })
      for (const sx of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), eyeMat); eye.position.set(sx * 0.135, 1.02, 0.355)
        const shine = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 6), shineMat); shine.position.set(sx * 0.125, 1.04, 0.396)
        const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.068, 12), cheekMat); cheek.position.set(sx * 0.215, 0.95, 0.325); cheek.rotation.y = sx * 0.45
        bodyRig.add(eye, shine, cheek)
      }
      armL = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), clayMat(coatHex)); armL.scale.set(0.92, 1.38, 0.92); armL.position.set(-0.33, 0.48, 0)
      armR = armL.clone(); armR.position.x = 0.33
      legL = new THREE.Mesh(makeRoundedBoxGeo(THREE, 0.16, 0.18, 0.26, 0.05), walnutMat); legL.position.set(-0.13, 0.10, 0.04)
      legR = legL.clone(); legR.position.x = 0.13
      bodyRig.add(armL, armR, legL, legR)
    }
    bodyRig.scale.set(1.22, 1.22, 1.22)

    const shadow = new THREE.Mesh(new THREE.CircleGeometry(0.52, 16), new THREE.MeshBasicMaterial({ color: '#241b14', transparent: true, opacity: 0.28, depthWrite: false }))
    shadow.rotation.x = -Math.PI * 0.5; shadow.position.y = 0.04
    g.add(shadow, bodyRig)

    let tagEl = null, bubbleEl = null
    if (labelsEl && !isMe) {
      tagEl = document.createElement('div')
      tagEl.className = 'isl-tag'
      tagEl.textContent = name
      labelsEl.appendChild(tagEl)
    }
    if (labelsEl) {
      bubbleEl = document.createElement('div')
      bubbleEl.className = 'isl-bubble'
      bubbleEl.style.display = 'none'
      labelsEl.appendChild(bubbleEl)
    }
    return { name, isMe: Boolean(isMe), group: g, bodyRig, armL, armR, legL, legR, tagEl, bubbleEl, bubbleUntil: 0, waveTimer: 0 }
  }

  const player = createClayAvatar('#566b46', '#4a3324', '#c97a36', '你', true)
  const pState = { x: 0, z: 3.6, y: 0, vy: 0, rot: Math.PI, target: null, via: null, chaseCritter: null, walkPhase: 0, squash: 1, dustTimer: 0, stepDistAcc: 0, stepSide: 1 }

  // ── 通用腳印池（220 個循環緩衝：雙部件靴印／3 趾鳥爪印／橢圓蛋印，貼合石板、橋面與草坡）──
  const FP_POOL_SIZE = 220
  function makeFpExtrude(shapes) {
    const g = new THREE.ExtrudeGeometry(shapes, { depth: 0.014, bevelEnabled: true, bevelThickness: 0.003, bevelSize: 0.003, bevelSegments: 1, curveSegments: 8 })
    g.rotateX(-Math.PI * 0.5)
    return g
  }
  const bootSoleSh = new THREE.Shape()
  bootSoleSh.absellipse(0, 0.06, 0.088, 0.105, 0, Math.PI * 2, false, 0)
  const bootHeelSh = new THREE.Shape()
  bootHeelSh.absellipse(0, -0.095, 0.068, 0.060, 0, Math.PI * 2, false, 0)
  const fpGeoBoot = makeFpExtrude([bootSoleSh, bootHeelSh])

  function makeToeShape(cx, cy, rx, ry, ang) {
    const sh = new THREE.Shape()
    sh.absellipse(cx, cy, rx, ry, 0, Math.PI * 2, false, ang)
    return sh
  }
  const fpGeoClaw = makeFpExtrude([
    makeToeShape(0, 0.065, 0.026, 0.082, 0),
    makeToeShape(-0.068, 0.042, 0.023, 0.072, 0.58),
    makeToeShape(0.068, 0.042, 0.023, 0.072, -0.58),
    makeToeShape(0, -0.055, 0.024, 0.044, 0),
  ])
  const eggPadSh = new THREE.Shape()
  eggPadSh.absellipse(0, 0, 0.075, 0.096, 0, Math.PI * 2, false, 0)
  const fpGeoEgg = makeFpExtrude([eggPadSh])

  function footprintSurfaceInfo(fx, fz) {
    if (Math.abs(fx - POND_X) <= 0.92 && fz >= PIER_Z_MIN && fz <= PIER_Z_MAX) {
      const y = bridgeDeckY(fz) + 0.024
      const slZ = (bridgeDeckY(fz + 0.08) - bridgeDeckY(fz - 0.08)) / 0.16
      return { y, pitch: -Math.atan(slZ), roll: 0, surf: 'wood' }
    }
    for (let i = 0; i < steppingStones.length; i++) {
      const st = steppingStones[i]
      if (Math.hypot(fx - st[0], fz - st[1]) <= st[2] - 0.02) {
        return { y: st[3] + 0.014, pitch: 0, roll: 0, surf: 'stone' }
      }
    }
    if (Math.hypot(fx, fz) < 3.15) {
      return { y: heightAt(fx, fz) + 0.028, pitch: 0, roll: 0, surf: 'stone' }
    }
    const eps = 0.22
    const h0 = heightAt(fx, fz)
    const hx1 = heightAt(fx + eps, fz), hx0 = heightAt(fx - eps, fz)
    const hz1 = heightAt(fx, fz + eps), hz0 = heightAt(fx, fz - eps)
    const hAvg = (hx1 + hx0 + hz1 + hz0) * 0.25
    const y = Math.max(h0, hAvg) + 0.030
    const slX = (hx1 - hx0) / (eps * 2)
    const slZ = (hz1 - hz0) / (eps * 2)
    return { y, pitch: -Math.atan(slZ), roll: Math.atan(slX), surf: 'grass' }
  }

  const fpPool = []
  let fpCursor = 0
  for (let i = 0; i < FP_POOL_SIZE; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: '#23180f',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    })
    const mesh = new THREE.Mesh(fpGeoBoot, mat)
    mesh.visible = false
    scene.add(mesh)
    fpPool.push({ mesh, mat, age: 99, maxAge: 4.5, baseScale: 1, baseOpacity: 0.72 })
  }
  const _fpUp = new THREE.Vector3(0, 1, 0)
  const _fpNorm = new THREE.Vector3()
  const _fpQSlope = new THREE.Quaternion()
  const _fpQYaw = new THREE.Quaternion()
  function spawnFootprint(x, z, rotY, sideSign, kind, scale) {
    const slot = fpPool[fpCursor]
    fpCursor = (fpCursor + 1) % FP_POOL_SIZE
    const lat = kind === 'boot' ? 0.13 : kind === 'egg' ? 0.055 : 0.068
    const fx = x + Math.cos(rotY) * (sideSign || 1) * lat
    const fz = z - Math.sin(rotY) * (sideSign || 1) * lat
    const info = footprintSurfaceInfo(fx, fz)
    if (info.surf === 'grass') {
      slot.mat.color.set('#23180f')
      slot.baseOpacity = 0.72
    } else if (info.surf === 'stone') {
      slot.mat.color.set('#6b4c32')
      slot.baseOpacity = 0.66
    } else {
      slot.mat.color.set('#382010')
      slot.baseOpacity = 0.68
    }
    slot.mesh.geometry = kind === 'claw' ? fpGeoClaw : kind === 'egg' ? fpGeoEgg : fpGeoBoot
    slot.mesh.position.set(fx, info.y, fz)
    _fpNorm.set(-Math.sin(info.roll), 1, Math.sin(info.pitch)).normalize()
    _fpQSlope.setFromUnitVectors(_fpUp, _fpNorm)
    _fpQYaw.setFromAxisAngle(_fpUp, rotY)
    slot.mesh.quaternion.copy(_fpQSlope).multiply(_fpQYaw)
    slot.baseScale = scale || 1
    slot.mesh.scale.set(slot.baseScale * 0.78, 1, slot.baseScale * 0.78)
    slot.age = 0
    slot.maxAge = 4.5
    slot.mat.opacity = slot.baseOpacity * 0.25
    slot.mesh.visible = true
  }
  pState.y = heightAt(pState.x, pState.z)
  player.group.position.set(pState.x, pState.y, pState.z)
  player.group.traverse((ch) => { if (ch.isMesh) ch.userData.isPlayer = true })
  scene.add(player.group)

  // D4 修復：安全建構說話氣泡 DOM（絕對不用 innerHTML，避免 XSS 與名牌重疊）
  function showBubble(av, text, ms) {
    if (!av || !av.bubbleEl) return
    const bEl = av.bubbleEl
    bEl.textContent = ''
    if (av.name && !av.isMe) {
      const nameSpan = document.createElement('span')
      nameSpan.className = 'isl-b-name'
      nameSpan.textContent = av.name
      bEl.appendChild(nameSpan)
      bEl.appendChild(document.createTextNode(' ' + String(text)))
    } else {
      bEl.appendChild(document.createTextNode(String(text)))
    }
    bEl.style.display = 'block'
    bEl.style.opacity = ''
    av.bubbleUntil = performance.now() + (ms || 3200)
  }

  const ripple = new THREE.Mesh(
    new THREE.RingGeometry(0.24, 0.40, 20),
    new THREE.MeshBasicMaterial({ color: '#dba444', transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false })
  )
  ripple.rotation.x = -Math.PI * 0.5
  ripple.visible = false
  scene.add(ripple)
  let rippleAge = 99

  // ── 角色／NPC／連線群友（分散站位＋防卡死與彼此彈開）──
  const GREETINGS = ['歡迎來到典藏幸運島！', '去琉璃小池塘釣金鮪魚吧～', '快來追追看小雞和走路蛋！', '點許願噴泉放煙火 ✨', '今天一起團購珍奶嗎？', '拱頂圖書館裡有寶藏喔！']
  const npcs = [
    { av: createClayAvatar('#7d323c', '#36261d', '#dba444', '小橘', false), x: -1.8, z: 5.2, tx: -3.2, tz: 8.6, wait: 0, hopPhase: 0, stuckTimer: 0, legTimer: 0, aMin: 1.55, aMax: 3.10 },
    { av: createClayAvatar('#2a3d5c', '#5e402b', '#c86842', '阿藍', false), x: -3.8, z: -2.4, tx: -5.4, tz: -0.8, wait: 1.0, hopPhase: 0, stuckTimer: 0, legTimer: 0, aMin: 3.25, aMax: 5.05 },
    { av: createClayAvatar('#a86e38', '#2b2019', '#4f6d8e', '米粒', false), x: 5.2, z: -1.4, tx: 6.2, tz: 2.8, wait: 0.6, hopPhase: 0, stuckTimer: 0, legTimer: 0, aMin: -0.95, aMax: 0.95 },
  ]
  function pickNpcWaypoint(npcIdx) {
    const n = npcs[npcIdx]
    for (let attempt = 0; attempt < 28; attempt++) {
      const a = n.aMin + Math.random() * (n.aMax - n.aMin)
      const rr = 3.8 + Math.random() * 6.2
      const tx = Math.cos(a) * rr
      const tz = Math.sin(a) * rr
      if (!isWalkable(tx, tz)) continue
      let clear = true
      for (let i = 0; i < STATIC_OBSTACLES.length; i++) {
        const ob = STATIC_OBSTACLES[i]
        if (Math.hypot(tx - ob[0], tz - ob[1]) < ob[2] + 0.65) { clear = false; break }
      }
      if (!clear) continue
      if (Math.hypot(tx - POND_X, tz - POND_Z) < POND_BLOCK_R + 0.55) continue
      for (let j = 0; j < npcs.length; j++) {
        if (j === npcIdx) continue
        if (Math.hypot(tx - npcs[j].x, tz - npcs[j].z) < 3.0 || Math.hypot(tx - npcs[j].tx, tz - npcs[j].tz) < 3.0) {
          clear = false; break
        }
      }
      if (clear) { n.tx = tx; n.tz = tz; return }
    }
    const midA = (n.aMin + n.aMax) * 0.5
    n.tx = Math.cos(midA) * 5.2
    n.tz = Math.sin(midA) * 5.2
  }
  npcs.forEach((n, i) => {
    n.av.group.position.set(n.x, heightAt(n.x, n.z), n.z)
    n.av.group.traverse((ch) => { if (ch.isMesh) ch.userData.npcIdx = i })
    scene.add(n.av.group)
  })

  // ── 黏土 × 紙雕互動農場小動物：公雞×1 / 母雞×1 / 小雞×2 / 會走路的雞蛋×2 ──
  const CRITTERS = []
  let heldCritter = null
  let critterTossT = 0
  let critterTossBonusCd = 0
  let henEggBonusCd = 0
  let lastCritterSfxAt = 0

  function playCritterSfx(kind, force) {
    const nowMs = performance.now()
    if (!force && nowMs - lastCritterSfxAt < 1800) return
    lastCritterSfxAt = nowMs
    if (kind === 'chick') {
      playChime(1318.5, 0.08, 'sine', 0.055)
      setTimeout(() => playChime(1568.0, 0.10, 'sine', 0.05), 85)
    } else if (kind === 'hen') {
      playChime(493.9, 0.09, 'triangle', 0.06)
      setTimeout(() => playChime(587.3, 0.11, 'triangle', 0.06), 110)
    } else if (kind === 'rooster') {
      playChime(587.3, 0.12, 'triangle', 0.065)
      setTimeout(() => playChime(784.0, 0.14, 'triangle', 0.065), 110)
      setTimeout(() => playChime(987.8, 0.22, 'triangle', 0.06), 230)
    } else {
      playChime(392.0, 0.07, 'sine', 0.06)
      setTimeout(() => playChime(523.3, 0.10, 'triangle', 0.05), 75)
    }
  }

  function makeCritterShapeMesh(pts, colHex, depth) {
    const sh = new THREE.Shape()
    for (let i = 0; i < pts.length; i++) {
      if (i === 0) sh.moveTo(pts[i][0], pts[i][1])
      else sh.lineTo(pts[i][0], pts[i][1])
    }
    sh.closePath()
    const g = new THREE.ExtrudeGeometry(sh, { depth: depth || 0.04, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.006, bevelSegments: 1 })
    g.center()
    return new THREE.Mesh(g, paperMat(colHex))
  }

  function buildCritterModel(spec) {
    const root = new THREE.Group()
    const bodyRig = new THREE.Group()
    const eyeMat = new THREE.MeshStandardMaterial({ color: '#1b1d24', roughness: 0.08, metalness: 0.1 })
    const shineMat = new THREE.MeshBasicMaterial({ color: '#ffffff' })
    const cheekMat = new THREE.MeshBasicMaterial({ color: '#eb94a8', transparent: true, opacity: 0.50 })
    const footMat = clayMat('#e08a2e', { roughness: 0.72 })

    const legL = new THREE.Mesh(makeRoundedBoxGeo(THREE, 0.07, 0.12, 0.14, 0.025), footMat)
    const legR = legL.clone()
    let wingL = null, wingR = null, shellCap = null

    if (spec.kind === 'rooster' || spec.kind === 'hen') {
      const isR = spec.kind === 'rooster'
      const sc = isR ? 1.05 : 0.94
      bodyRig.scale.set(sc, sc, sc)
      const cy = createClayYard(THREE)
      cy.sphere([0, 0.34, 0], 0.28, isR ? '#efe6d5' : '#c97b42', [0.95, 0.88, 1.15], null, 0.26)
      cy.sphere([0, 0.56, 0.18], 0.18, isR ? '#b85a32' : '#e8d5b7', [0.92, 1.05, 0.96], null, 0.22)
      cy.sphere([0, 0.56, 0.35], 0.06, '#e89532', [0.9, 0.75, 1.4], [0.2, 0, 0], 0.15)
      const bodyMesh = new THREE.Mesh(cy.finish(), vertexClayMat)
      bodyMesh.castShadow = true
      bodyRig.add(bodyMesh)

      for (const sx of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.032, 8, 6), eyeMat)
        eye.position.set(sx * 0.10, 0.60, 0.30)
        const sh = new THREE.Mesh(new THREE.SphereGeometry(0.011, 5, 5), shineMat)
        sh.position.set(sx * 0.095, 0.615, 0.326)
        const ch = new THREE.Mesh(new THREE.CircleGeometry(0.042, 8), cheekMat)
        ch.position.set(sx * 0.14, 0.53, 0.27); ch.rotation.y = sx * 0.5
        bodyRig.add(eye, sh, ch)
      }

      const combPts = isR
        ? [[-0.09, -0.06], [-0.07, 0.12], [-0.02, 0.04], [0.02, 0.16], [0.07, 0.05], [0.10, 0.11], [0.11, -0.06]]
        : [[-0.07, -0.05], [-0.04, 0.09], [0.0, 0.04], [0.04, 0.10], [0.07, -0.05]]
      const comb = makeCritterShapeMesh(combPts, '#c9343b', 0.035)
      comb.rotation.y = Math.PI * 0.5
      comb.position.set(0, 0.74, 0.19)
      bodyRig.add(comb)
      if (isR) {
        const wattle = new THREE.Mesh(new THREE.SphereGeometry(0.045, 7, 6), paperMat('#c9343b'))
        wattle.scale.set(0.8, 1.35, 0.8)
        wattle.position.set(0, 0.48, 0.32)
        bodyRig.add(wattle)
      }

      // 紙雕扇形尾羽
      const tailCols = isR ? ['#2a6f54', '#284166', '#c85a32', '#d9a441', '#2a6f54'] : ['#e8d5b7', '#b86832', '#8d4c26']
      const tailGroup = new THREE.Group()
      tailGroup.position.set(0, 0.48, -0.26)
      for (let i = 0; i < tailCols.length; i++) {
        const frac = (i / Math.max(1, tailCols.length - 1)) - 0.5
        const fMesh = makeCritterShapeMesh([[0, -0.04], [-0.07, 0.14], [0, 0.34 + (isR ? 0.08 : 0)], [0.07, 0.14]], tailCols[i], 0.026)
        fMesh.position.set(frac * 0.12, 0.10, -Math.abs(frac) * 0.06)
        fMesh.rotation.set(-0.42 - Math.abs(frac) * 0.25, 0, -frac * 0.65)
        tailGroup.add(fMesh)
      }
      bodyRig.add(tailGroup)

      const wCol = isR ? '#c85a32' : '#d6985e'
      wingL = new THREE.Group(); wingL.position.set(-0.24, 0.38, 0)
      const wlM = makeCritterShapeMesh([[0, 0.06], [-0.18, 0.02], [-0.14, -0.16], [0, -0.12]], wCol, 0.04)
      wlM.position.set(-0.08, -0.04, 0); wlM.rotation.y = Math.PI * 0.5
      wingL.add(wlM)
      wingR = new THREE.Group(); wingR.position.set(0.24, 0.38, 0)
      const wrM = makeCritterShapeMesh([[0, 0.06], [0.18, 0.02], [0.14, -0.16], [0, -0.12]], wCol, 0.04)
      wrM.position.set(0.08, -0.04, 0); wrM.rotation.y = Math.PI * 0.5
      wingR.add(wrM)
      bodyRig.add(wingL, wingR)

      legL.position.set(-0.10, 0.08, 0.03)
      legR.position.set(0.10, 0.08, 0.03)
      bodyRig.add(legL, legR)
    } else if (spec.kind === 'chick') {
      bodyRig.scale.set(0.64, 0.64, 0.64)
      const cy = createClayYard(THREE)
      cy.sphere([0, 0.25, -0.02], 0.25, spec.color, [1.06, 0.94, 1.08], null, 0.20)
      cy.sphere([0, 0.49, 0.07], 0.20, spec.color, [1.02, 0.98, 1.02], null, 0.18)
      cy.sphere([-0.035, 0.70, 0.06], 0.055, spec.accent || '#e0483e', [0.65, 1.35, 0.65], [0.25, 0, 0.28], 0.12)
      cy.sphere([0.035, 0.69, 0.05], 0.048, spec.color, [0.65, 1.25, 0.65], [0.2, 0, -0.28], 0.12)
      cy.sphere([0, 0.47, 0.27], 0.058, '#ea5d1c', [1.05, 0.72, 1.35], null, 0.10)
      const bMesh = new THREE.Mesh(cy.finish(), vertexClayMat)
      bMesh.castShadow = true
      bodyRig.add(bMesh)

      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.165, 0.026, 7, 16), paperMat(spec.accent || '#e0483e'))
      collar.rotation.x = Math.PI * 0.5
      collar.position.set(0, 0.36, 0.04)
      bodyRig.add(collar)

      for (const sx of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 6), eyeMat)
        eye.position.set(sx * 0.115, 0.52, 0.23)
        const sh = new THREE.Mesh(new THREE.SphereGeometry(0.014, 5, 5), shineMat)
        sh.position.set(sx * 0.11, 0.536, 0.264)
        const ch = new THREE.Mesh(new THREE.CircleGeometry(0.048, 8), cheekMat)
        ch.position.set(sx * 0.165, 0.45, 0.20); ch.rotation.y = sx * 0.55
        bodyRig.add(eye, sh, ch)
      }
      const chickTail = makeCritterShapeMesh([[0, -0.02], [-0.05, 0.09], [0, 0.16], [0.05, 0.09]], '#e67e1e', 0.026)
      chickTail.position.set(0, 0.33, -0.24)
      chickTail.rotation.x = -0.55
      bodyRig.add(chickTail)
      wingL = new THREE.Group(); wingL.position.set(-0.24, 0.28, 0.0)
      const wlC = makeCritterShapeMesh([[0, 0.04], [-0.14, 0], [-0.10, -0.10], [0, -0.06]], '#e67e1e', 0.032)
      wlC.position.set(-0.06, -0.02, 0); wingL.add(wlC)
      wingR = new THREE.Group(); wingR.position.set(0.24, 0.28, 0.0)
      const wrC = makeCritterShapeMesh([[0, 0.04], [0.14, 0], [0.10, -0.10], [0, -0.06]], '#e67e1e', 0.032)
      wrC.position.set(0.06, -0.02, 0); wingR.add(wrC)
      bodyRig.add(wingL, wingR)
      legL.position.set(-0.10, 0.07, 0.02)
      legR.position.set(0.10, 0.07, 0.02)
      bodyRig.add(legL, legR)
    } else {
      // 會走路的雞蛋：溫潤蛋形陶土殼＋鋸齒紙雕裂縫領圈＋偷窺大眼＋兩隻小橘腳
      bodyRig.scale.set(0.67, 0.67, 0.67)
      const eggMat = clayMat('#f2eadc', { roughness: 0.78, key: 'egg_' + spec.id })
      const lowerShell = new THREE.Mesh(makeLatheGeo(THREE, [[0.01, 0], [0.22, 0.04], [0.29, 0.18], [0.28, 0.34], [0.01, 0.34]], 18), eggMat)
      lowerShell.position.y = 0.12
      lowerShell.castShadow = true
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.285, 0.285, 0.09, 18), paperMat(spec.color))
      band.position.y = 0.30
      const slit = new THREE.Mesh(new THREE.CylinderGeometry(0.265, 0.265, 0.09, 16), clayMat('#1f1a1c', { roughness: 0.94 }))
      slit.position.y = 0.44
      shellCap = new THREE.Group()
      shellCap.position.y = 0.46
      const upperShell = new THREE.Mesh(makeLatheGeo(THREE, [[0.01, 0], [0.27, 0], [0.23, 0.14], [0.13, 0.26], [0.01, 0.30]], 18), eggMat)
      upperShell.castShadow = true
      const zigRing = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.028, 6, 12), paperMat('#dfd5c3'))
      zigRing.rotation.x = Math.PI * 0.5
      shellCap.add(upperShell, zigRing)

      for (const sx of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.040, 8, 6), eyeMat)
        eye.position.set(sx * 0.095, 0.44, 0.245)
        const sh = new THREE.Mesh(new THREE.SphereGeometry(0.014, 5, 5), shineMat)
        sh.position.set(sx * 0.090, 0.456, 0.28)
        bodyRig.add(eye, sh)
      }
      legL.position.set(-0.11, 0.08, 0.03)
      legR.position.set(0.11, 0.08, 0.03)
      bodyRig.add(lowerShell, band, slit, shellCap, legL, legR)
    }

    const shRad = spec.kind === 'chick' || spec.kind === 'egg' ? 0.21 : 0.32
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(shRad, 12), new THREE.MeshBasicMaterial({ color: '#241b14', transparent: true, opacity: 0.24, depthWrite: false }))
    shadow.rotation.x = -Math.PI * 0.5; shadow.position.y = 0.03
    root.add(shadow, bodyRig)

    let bubbleEl = null, tagEl = null
    if (labelsEl) {
      tagEl = document.createElement('div')
      tagEl.className = 'isl-tag'
      tagEl.style.fontSize = '11px'
      tagEl.style.padding = '1px 7px'
      tagEl.style.display = 'none'
      tagEl.textContent = spec.icon + ' ' + spec.name
      labelsEl.appendChild(tagEl)
      bubbleEl = document.createElement('div')
      bubbleEl.className = 'isl-bubble'
      bubbleEl.style.display = 'none'
      labelsEl.appendChild(bubbleEl)
    }

    return {
      id: spec.id,
      kind: spec.kind,
      name: spec.name,
      icon: spec.icon,
      group: root,
      bodyRig,
      wingL,
      wingR,
      legL,
      legR,
      shellCap,
      tagEl,
      bubbleEl,
      bubbleUntil: 0,
      chickSlot: spec.chickSlot !== undefined ? spec.chickSlot : -1,
      lookYaw: 0,
      startleCd: 0,
      peepTimer: 4.0 + (spec.chickSlot >= 0 ? spec.chickSlot * 4.5 : 99),
      forageAngle: Math.random() * 6.28,
      forageTimer: 1.5,
      x: spec.x,
      z: spec.z,
      y: heightAt(spec.x, spec.z),
      vy: 0,
      rot: Math.random() * 6.28,
      tx: spec.x + 0.8,
      tz: spec.z + 0.6,
      wait: Math.random() * 1.6,
      fleeTimer: 0,
      walkPhase: Math.random() * 6.28,
      stuckTimer: 0,
      releaseTimer: 0,
      releaseFrom: null,
      releaseTo: null,
    }
  }

  function showCritterBubble(c, text, ms) {
    if (!c || !c.bubbleEl) return
    c.bubbleEl.textContent = String(text)
    c.bubbleEl.style.display = 'block'
    c.bubbleEl.style.opacity = ''
    c.bubbleUntil = performance.now() + (ms || 1800)
  }

  const CRITTER_SPECS = [
    { id: 'rooster', kind: 'rooster', name: '阿啼', icon: '🐓', color: '#c9343b', x: -3.2, z: 0.6 },
    { id: 'hen', kind: 'hen', name: '咕咕媽', icon: '🐔', color: '#c97b42', x: -1.8, z: 2.5 },
    { id: 'chick_1', kind: 'chick', name: '啾啾', icon: '🐥', color: '#f5b727', accent: '#e0483e', chickSlot: 0, x: -0.9, z: 3.3 },
    { id: 'chick_2', kind: 'chick', name: '毛球', icon: '🐥', color: '#ffc933', accent: '#3fa0dc', chickSlot: 1, x: -2.6, z: 3.5 },
    { id: 'chick_3', kind: 'chick', name: '布丁', icon: '🐥', color: '#eea320', accent: '#e06594', chickSlot: 2, x: 0.95, z: 3.1 },
    { id: 'egg_1', kind: 'egg', name: '蛋蛋', icon: '🥚', color: '#e5989b', x: -3.4, z: 5.2 },
    { id: 'egg_2', kind: 'egg', name: '搖搖蛋', icon: '🥚', color: '#7fb8d9', x: 2.0, z: 3.9 },
  ]
  CRITTER_SPECS.forEach((spec) => {
    const c = buildCritterModel(spec)
    c.group.position.set(c.x, c.y, c.z)
    c.group.traverse((ch) => { if (ch.isMesh) ch.userData.critterId = c.id })
    scene.add(c.group)
    CRITTERS.push(c)
  })

  function stepCritterAngle(cur, target, maxStep) {
    let diff = target - cur
    while (diff > Math.PI) diff -= Math.PI * 2
    while (diff < -Math.PI) diff += Math.PI * 2
    if (Math.abs(diff) <= maxStep) return { rot: target, diff: 0 }
    return { rot: cur + Math.sign(diff) * maxStep, diff }
  }

  function pickCritterWaypoint(c) {
    const henRef = CRITTERS[1]
    for (let t = 0; t < 24; t++) {
      let tx, tz
      if (c.kind === 'chick' && (c.chickSlot === 0 || c.chickSlot === 1) && henRef && heldCritter !== henRef) {
        const baseA = c.chickSlot === 0 ? Math.PI * 0.72 : -Math.PI * 0.72
        const a = baseA + (Math.random() - 0.5) * 1.4
        const r = 0.95 + Math.random() * 0.90
        tx = henRef.x + Math.cos(a) * r
        tz = henRef.z + Math.sin(a) * r
      } else if (c.kind === 'hen' || c.chickSlot === 2) {
        const a = Math.random() * Math.PI * 2
        const r = 1.1 + Math.random() * 1.3
        tx = c.x + Math.cos(a) * r
        tz = c.z + Math.sin(a) * r
        if (tx < -4.8 || tx > 3.6 || tz < -1.2 || tz > 6.2) {
          tx = -4.0 + Math.random() * 6.8
          tz = -0.2 + Math.random() * 5.6
        }
      } else {
        const a = Math.random() * Math.PI * 2
        const r = 1.4 + Math.random() * 1.6
        tx = c.x + Math.cos(a) * r
        tz = c.z + Math.sin(a) * r
        const rad = Math.hypot(tx, tz)
        if (rad < 2.5 || rad > 6.8 || tz < -2.6 || tz > 6.6) {
          const ca = Math.random() * Math.PI * 2
          const cr = 2.8 + Math.random() * 3.8
          tx = Math.cos(ca) * cr
          tz = Math.min(6.4, Math.max(-2.4, Math.sin(ca) * cr))
        }
      }
      if (isWalkable(tx, tz) && pondSignedDist(tx, tz) > 0.85 && Math.hypot(tx, tz) <= ISLAND_R - 2.2) {
        c.tx = tx; c.tz = tz; return
      }
    }
    c.tx = -1.2; c.tz = 3.2
  }

  function catchCritter(c) {
    if (!c) return
    if (heldCritter && heldCritter !== c) releaseHeldCritter(true)
    heldCritter = c
    pState.chaseCritter = null
    pState.target = null
    pState.via = null
    c.fleeTimer = 0
    c.releaseTimer = 0
    critterTossT = 0
    pState.squash = 1.22
    spawnBurst(c.x, c.y + 0.5, c.z, '#facc15', 10, 3.0)
    playCritterSfx(c.kind, true)
    const msg = c.kind === 'rooster' ? '咕咕咕～！快跳起來滑翔！' : c.kind === 'hen' ? '咯咯～送你一顆幸運星！' : c.kind === 'chick' ? '啾啾啾！' : '咔啦咔啦～！'
    showCritterBubble(c, msg, 2400)
    api.toast('🤲 抓到了 ' + c.icon + ' ' + c.name + '！')
    if (c.kind === 'hen' && henEggBonusCd <= 0) {
      henEggBonusCd = 12.0
      save.coins += 5; persistSave()
      spawnBurst(pState.x, pState.y + 1.9, pState.z, '#fde047', 12, 3.6)
      showBubble(player, '母雞生蛋 +5 ⭐', 1800)
    }
    islandEvents.emit('critter:catch', { id: c.id, kind: c.kind })
    renderActionBar()
  }

  function tossHeldCritter() {
    if (!heldCritter || critterTossT > 0) return
    critterTossT = 0.72
    pState.squash = 1.18
    playCritterSfx(heldCritter.kind, true)
    spawnBurst(pState.x, pState.y + 2.3, pState.z, '#fde047', 10, 3.2)
    showCritterBubble(heldCritter, heldCritter.kind === 'egg' ? '哇啊咔啦！' : '飛高高～！', 1400)
    if (critterTossBonusCd <= 0) {
      critterTossBonusCd = 8.0
      save.coins += 3; persistSave()
      showBubble(player, '+3 ⭐', 1200)
    }
  }

  function releaseHeldCritter(quiet) {
    if (!heldCritter) return
    const c = heldCritter
    heldCritter = null
    critterTossT = 0
    const rawX = pState.x + Math.sin(pState.rot) * 1.15
    const rawZ = pState.z + Math.cos(pState.rot) * 1.15
    const safe = resolveWalkStep(pState.x, pState.z, rawX, rawZ, 0.22, false)
    c.releaseTimer = 0.35
    c.releaseFrom = { x: pState.x, y: pState.y + 1.8, z: pState.z }
    c.releaseTo = { x: safe.x, y: heightAt(safe.x, safe.z), z: safe.z }
    c.x = safe.x; c.z = safe.z; c.y = c.releaseTo.y
    c.fleeTimer = 0.85
    c.wait = 0.3
    if (!quiet) {
      playChime(440, 0.08, 'sine', 0.04)
      api.toast('🌿 放下了 ' + c.icon + ' ' + c.name)
    }
    renderActionBar()
  }

  const remoteAvatars = new Map()
  if (api.onWsMessage) {
    api.onWsMessage((msg) => {
      if (!msg || msg.type !== 'island' || !msg.uid) return
      const my = api.getMe && api.getMe()
      if (my && my.uid && msg.uid === my.uid) return
      let r = remoteAvatars.get(msg.uid)
      if (!r) {
        const av = createClayAvatar('#5c4a82', '#3d2c20', '#dba444', String(msg.name || '群友'), false)
        scene.add(av.group)
        r = { av, tx: Number(msg.x) || 0, tz: Number(msg.z) || 0, rot: Number(msg.rot) || 0, walkPhase: 0, lastSeen: Date.now() }
        remoteAvatars.set(msg.uid, r)
      }
      r.tx = Number(msg.x) || 0
      r.tz = Number(msg.z) || 0
      r.rot = Number(msg.rot) || 0
      r.lastSeen = Date.now()
      if (msg.bubble) showBubble(r.av, String(msg.bubble), 3600)
    })
  }

  // ── 收集星幣（磁吸飛入）、漂流瓶（青光波紋）與池化粒子系統 ──
  const starGeo = new THREE.OctahedronGeometry(0.28, 0)
  const coins = []
  function spawnCoin(cx, cz) {
    let x = cx, z = cz
    if (x === undefined || z === undefined) {
      for (let t = 0; t < 20; t++) {
        const a = Math.random() * Math.PI * 2, rr = 2.6 + Math.random() * 6.5
        const tx = Math.cos(a) * rr, tz = Math.sin(a) * rr
        if (isWalkable(tx, tz)) { x = tx; z = tz; break }
      }
      if (x === undefined) { x = 2.2; z = 4.2 }
    }
    const m = new THREE.Mesh(starGeo, brassMat)
    m.position.set(x, heightAt(x, z) + 0.85, z)
    scene.add(m)
    coins.push({ mesh: m, x, z, phase: Math.random() * 6.28, magnet: 0, sx: x, sy: m.position.y, sz: z })
  }
  for (let i = 0; i < 7; i++) spawnCoin()

  const bottleGroup = new THREE.Group()
  bottleGroup.add(new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.48, 10), new THREE.MeshStandardMaterial({ color: '#7dd3fc', emissive: '#38bdf8', emissiveIntensity: 0.65, transparent: true, opacity: 0.88 })))
  const bNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.10, 0.20, 8), creamClayMat)
  bNeck.position.set(0, 0.30, 0)
  const bottleRing = new THREE.Mesh(new THREE.RingGeometry(0.24, 0.34, 18), new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }))
  bottleRing.rotation.x = -Math.PI * 0.5
  bottleRing.position.y = -0.14
  bottleGroup.add(bNeck, bottleRing)
  bottleGroup.rotation.z = 0.45
  bottleGroup.visible = false
  bottleGroup.traverse((ch) => { if (ch.isMesh) ch.userData.isBottle = true })
  scene.add(bottleGroup)
  const BOTTLE_POCKETS = [
    [POND_X - 1.62, POND_Z + 0.83], [POND_X + 1.62, POND_Z + 0.65], [POND_N_X + 0.62, POND_N_Z - 0.28], [POND_B_X - 0.57, POND_B_Z - 0.60],
  ]
  let bottleTimer = 6.0, bottlePos = { x: BOTTLE_POCKETS[0][0], z: BOTTLE_POCKETS[0][1] }
  const FORTUNES = ['🍀 今日運勢：大吉！競速過彎特別順', '🧋 漂流瓶紙條：該揪一波下午茶團購了！', '⭐ 幸運祝福：下一局抽獎歐氣爆棚', '🎣 漁夫秘辛：金色鮪魚最愛傍晚現身', '🏆 勇者格言：與群友同場競技才是樂趣']

  const bursts = []
  const pGeo = new THREE.SphereGeometry(0.11, 6, 6)
  const burstMatPool = new Map()
  function getBurstMat(colorHex) {
    const k = String(colorHex || '#fde047').toLowerCase()
    let m = burstMatPool.get(k)
    if (!m) {
      m = new THREE.MeshBasicMaterial({ color: k })
      burstMatPool.set(k, m)
    }
    return m
  }
  function spawnBurst(x, y, z, colorHex, count, speed, grav) {
    const mat = getBurstMat(colorHex)
    const rm = api.reducedMotion && api.reducedMotion()
    const n = rm ? Math.max(3, Math.ceil((count || 10) * 0.45)) : (count || 10)
    const gForce = grav !== undefined ? grav : 8.5
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(pGeo, mat)
      m.position.set(x, y, z)
      const a = Math.random() * Math.PI * 2
      const up = 0.5 + Math.random() * 1.1
      const spd = (speed || 3.5) * (0.5 + Math.random() * 0.7)
      scene.add(m)
      bursts.push({ m, vx: Math.cos(a) * spd, vy: up * spd, vz: Math.sin(a) * spd, grav: gForce, life: 0.75 + Math.random() * 0.4 })
    }
  }
  function spawnDustPuff(x, y, z, count) {
    spawnBurst(x, y + 0.08, z, '#e2d7c2', count || 4, 1.4, 2.5)
  }
  function launchFireworks(x, y, z) {
    const rm = api.reducedMotion && api.reducedMotion()
    const cols = rm ? ['#fde047', '#38bdf8'] : ['#fde047', '#f4636b', '#38bdf8', '#a855f7', '#4ade80']
    cols.forEach((c, i) => setTimeout(() => spawnBurst(x + (Math.random() - 0.5) * 1.8, y + 2.4 + Math.random() * 1.8, z + (Math.random() - 0.5) * 1.8, c, 14, 4.2), i * 130))
    playFanfareSfx()
  }

  // ── 橋上第一人稱雙側垂釣系統（大池西側 ↔ 東側小池、3D 彈性釣竿＋懸鏈釣線、選項 A 張力條搏魚）──
  const fishHudEl = $('isl-fish-hud')
  const fhSideLbl = $('isl-fh-side-lbl')
  const fhSideBtn = $('isl-fh-side-btn')
  const fhViewBtn = $('isl-fh-view-btn')
  const fhFeedBtn = $('isl-fh-feed-btn')
  const fhExitBtn = $('isl-fh-exit-btn')
  const fhDuelEl = $('isl-fh-duel')
  const fhStateEl = $('isl-fh-state')
  const fhTensionEl = $('isl-fh-tension')
  const fhTnumEl = $('isl-fh-tnum')
  const fhProgressEl = $('isl-fh-progress')
  const fhPnumEl = $('isl-fh-pnum')
  const fhCatchEl = $('isl-fh-catch')
  const fhCatchT = $('isl-fh-catch-t')
  const fhCatchS = $('isl-fh-catch-s')
  const fhAgainBtn = $('isl-fh-again-btn')
  const fhHintEl = $('isl-fh-hint')
  const fhBtn = $('isl-fh-btn')

  const FISH_SIDES = {
    west: {
      label: '🌊 大池西側',
      standX: POND_X - 0.36,
      standZ: POND_Z + 0.25,
      eyeX: POND_X - 0.92,
      eyeY: 2.08,
      eyeZ: POND_Z + 0.30,
      baseYaw: Math.PI * 0.45,
      basePitch: -0.78,
      defAimX: POND_X - 1.95,
      defAimZ: POND_Z + 0.13,
    },
    east: {
      label: '🪷 東側小池',
      standX: POND_X + 0.36,
      standZ: POND_Z - 0.10,
      eyeX: POND_X + 0.88,
      eyeY: 2.66,
      eyeZ: POND_Z - 0.20,
      baseYaw: -Math.PI * 0.40,
      basePitch: -0.44,
      defAimX: POND_N_X + 0.40,
      defAimZ: POND_N_Z - 0.16,
    },
  }
  const fishCam = {
    active: false,
    blend: 0,
    side: 'west',
    curYaw: Math.PI * 0.45,
    curPitch: -0.78,
    aimYaw: 0,
    aimPitch: 0,
    viewMode: 'fp',
  }
  const fishState = {
    mode: 'idle',
    timer: 0,
    biteWindow: 0,
    castT: 0,
    rippleTimer: 0,
    aimX: POND_X - 1.88,
    aimZ: POND_Z + 0.20,
    aimHasFish: false,
    castFromX: POND_X - 0.70,
    castFromY: 1.8,
    castFromZ: POND_Z,
    targetFish: null,
    nibbleLeft: 0,
    nibblePhase: 0,
    progress: 0.24,
    tension: 0.32,
    overTensionT: 0,
    burst: false,
    burstTimer: 0,
    pullSide: 0,
    castBend: 0,
    biteTwitch: 0,
    reelingHold: false,
    reelSfxT: 0,
    showcaseT: 0,
    lastCatch: null,
  }
  const FISH_LOOT = [
    { tier: 0, species: 'clown', name: '🐠 小丑魚', coins: 12, col: '#f26a21', stripe: '#faf3e6', scale: 0.90, pull: 0.72 },
    { tier: 0, species: 'puffer', name: '🐡 蜜桃河豚', coins: 15, col: '#f472b6', stripe: '#fef3c7', scale: 0.92, pull: 0.85 },
    { tier: 1, species: 'koi', name: '⭐ 琉璃錦鯉', coins: 18, col: '#faf5eb', stripe: '#e63e2a', scale: 1.02, pull: 0.98 },
    { tier: 1, species: 'angel', name: '💠 藍紋神仙魚', coins: 22, col: '#0284c7', stripe: '#facc15', scale: 0.98, pull: 1.08 },
    { tier: 2, species: 'tuna', name: '🐟 黃金鮪魚', coins: 30, col: '#1d4ed8', stripe: '#facc15', scale: 1.20, pull: 1.28 },
    { tier: 3, species: 'treasure', name: '🧰 沉船秘寶魚', coins: 50, col: '#7e22ce', stripe: '#dfa946', scale: 1.26, pull: 1.52 },
  ]
  const leapingLoots = []
  function spawnLeapingFish(sx, sz, tx, tz, colHex) {
    const g = new THREE.Group()
    const body = new THREE.Mesh(makeRoundedBoxGeo(THREE, 0.34, 0.22, 0.16, 0.08), clayMat(colHex))
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.20, 4), clayMat('#fde68a'))
    tail.rotation.z = -Math.PI * 0.5
    tail.position.x = -0.22
    g.add(body, tail)
    g.position.set(sx, 0.85, sz)
    scene.add(g)
    leapingLoots.push({ group: g, sx, sz, tx, tz, t: 0, dur: 0.65 })
  }

  // 水面瞄準準星環（雙層青金圓環，靠近水下魚影時變為亮金色脈動）
  const aimRingGroup = new THREE.Group()
  const aimRingMat = new THREE.MeshBasicMaterial({ color: '#7dd3fc', transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false })
  const aimOuter = new THREE.Mesh(new THREE.RingGeometry(0.26, 0.33, 24), aimRingMat)
  const aimInner = new THREE.Mesh(new THREE.RingGeometry(0.06, 0.10, 16), aimRingMat)
  aimOuter.rotation.x = -Math.PI * 0.5
  aimInner.rotation.x = -Math.PI * 0.5
  aimRingGroup.add(aimOuter, aimInner)
  aimRingGroup.position.set(1.05, 0.785, 7.45)
  aimRingGroup.visible = false
  aimRingGroup.renderOrder = 4
  scene.add(aimRingGroup)

  // 第一人稱精雕 3D 釣竿（軟木胡桃木握把＋黃銅捲線器旋轉搖臂＋8 節彈性竿身＋導環）
  const fpRodRoot = new THREE.Group()
  const fpRodAnchor = new THREE.Group()
  fpRodAnchor.position.set(0.24, -0.22, -0.44)
  fpRodAnchor.rotation.set(-0.98, 0.14, 0.24)
  fpRodRoot.add(fpRodAnchor)

  const corkMat = clayMat('#be9260', { roughness: 0.90, key: 'rod_cork' })
  const rodShaftMat = clayMat('#6e4829', { roughness: 0.58, key: 'rod_shaft' })
  const gripMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.020, 0.22, 10), corkMat)
  gripMesh.position.set(0, 0.02, 0)
  const buttCap = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.017, 0.030, 10), brassMat)
  buttCap.position.set(0, -0.095, 0)
  const reelSeat = new THREE.Mesh(new THREE.CylinderGeometry(0.019, 0.019, 0.065, 10), walnutMat)
  reelSeat.position.set(0, 0.125, 0)
  const reelArm = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.018, 0.056), brassMat)
  reelArm.position.set(0, 0.13, -0.034)
  const reelDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.030, 0.030, 14), brassMat)
  reelDrum.rotation.z = Math.PI * 0.5
  reelDrum.position.set(0, 0.13, -0.064)
  const reelCrankPivot = new THREE.Group()
  reelCrankPivot.position.set(0.022, 0.13, -0.064)
  const crankBar = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.044, 0.008), darkIronMat)
  crankBar.position.set(0, 0.018, 0)
  const crankKnob = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.020, 8), walnutMat)
  crankKnob.rotation.z = Math.PI * 0.5
  crankKnob.position.set(0.012, 0.038, 0)
  reelCrankPivot.add(crankBar, crankKnob)
  fpRodAnchor.add(gripMesh, buttCap, reelSeat, reelArm, reelDrum, reelCrankPivot)

  const rodSegs = []
  let prevRodNode = fpRodAnchor
  const ROD_SEG_COUNT = 8
  const ROD_SEG_LEN = 0.115
  for (let i = 0; i < ROD_SEG_COUNT; i++) {
    const segPivot = new THREE.Group()
    segPivot.position.set(0, i === 0 ? 0.16 : ROD_SEG_LEN, 0)
    const rBot = lerpNum(0.0135, 0.0040, i / ROD_SEG_COUNT)
    const rTop = lerpNum(0.0135, 0.0040, (i + 1) / ROD_SEG_COUNT)
    const segMesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, ROD_SEG_LEN + 0.005, 7), i % 2 === 1 ? clayMat('#845a36', { roughness: 0.56, key: 'rod_node' }) : rodShaftMat)
    segMesh.position.y = ROD_SEG_LEN * 0.5
    segPivot.add(segMesh)
    if (i === 1 || i === 3 || i === 5 || i === 7) {
      const guide = new THREE.Mesh(new THREE.TorusGeometry(0.010 - i * 0.0007, 0.0020, 5, 10), brassMat)
      guide.position.set(0, ROD_SEG_LEN * 0.85, -0.012)
      guide.rotation.x = Math.PI * 0.5
      segPivot.add(guide)
    }
    prevRodNode.add(segPivot)
    rodSegs.push(segPivot)
    prevRodNode = segPivot
  }
  const rodTipNode = new THREE.Group()
  rodTipNode.position.set(0, ROD_SEG_LEN, 0)
  prevRodNode.add(rodTipNode)
  fpRodRoot.visible = false
  scene.add(fpRodRoot)

  // 20 點懸鏈線釣線
  const LINE_PTS = 20
  const linePosArr = new Float32Array(LINE_PTS * 3)
  const fishLineGeo = new THREE.BufferGeometry()
  fishLineGeo.setAttribute('position', new THREE.BufferAttribute(linePosArr, 3))
  const fishLineMat = new THREE.LineBasicMaterial({ color: '#f3efe6', transparent: true, opacity: 0.88 })
  const fishLineMesh = new THREE.Line(fishLineGeo, fishLineMat)
  fishLineMesh.frustumCulled = false
  fishLineMesh.visible = false
  scene.add(fishLineMesh)

  // 鏡頭前 3D 戰利品特寫模型（showcase 階段顯示）
  const trophyPreviewGroup = new THREE.Group()
  trophyPreviewGroup.visible = false
  scene.add(trophyPreviewGroup)
  function rebuildTrophyPreview(loot) {
    while (trophyPreviewGroup.children.length > 0) trophyPreviewGroup.remove(trophyPreviewGroup.children[0])
    const spec = (loot && typeof loot === 'object') ? loot : FISH_LOOT[0]
    if (pondCtrl.buildFishSpeciesModel) {
      const model = pondCtrl.buildFishSpeciesModel(spec)
      trophyPreviewGroup.add(model.group)
      fishState.trophyRefs = model
    } else {
      fishState.trophyRefs = null
    }
    trophyPreviewGroup.scale.setScalar((spec.scale || 1.0) * 0.76)
  }

  function releaseTargetFish() {
    if (fishState.targetFish) {
      fishState.targetFish.controlled = false
      fishState.targetFish = null
    }
  }
  function respawnFishRandomly(f) {
    if (!f) return
    const spots = [[1.15, 8.20], [1.05, 6.45], [4.15, 7.95], [4.75, 6.70], [5.75, 5.75], [5.85, 6.75]]
    const sp = spots[Math.floor(Math.random() * spots.length)]
    f.x = sp[0]; f.z = sp[1]
    f.tx = sp[0] + (Math.random() - 0.5) * 0.5; f.tz = sp[1] + (Math.random() - 0.5) * 0.5
    f.group.position.set(f.x, 0.56, f.z)
    f.controlled = false
  }
  function syncFishHud() {
    if (!fishHudEl) return
    fishHudEl.classList.toggle('open', fishCam.active)
    if (!fishCam.active) return
    const sd = FISH_SIDES[fishCam.side]
    if (fhSideLbl) fhSideLbl.textContent = sd.label
    if (fhViewBtn) fhViewBtn.textContent = fishCam.viewMode === 'fp' ? '👁️ 第一人稱 (V)' : '🎥 越肩特寫 (V)'
    if (fhDuelEl) fhDuelEl.classList.toggle('show', fishState.mode === 'reel')
    if (fhCatchEl) fhCatchEl.classList.toggle('show', fishState.mode === 'showcase')
    if (fhBtn) {
      fhBtn.classList.toggle('bite', fishState.mode === 'bite')
      fhBtn.classList.toggle('reel', fishState.mode === 'reel')
      fhBtn.style.display = fishState.mode === 'showcase' ? 'none' : ''
      if (fishState.mode === 'aim') fhBtn.textContent = fishState.aimHasFish ? '🎯 鎖定魚影・拋竿！' : '🎣 拋竿'
      else if (fishState.mode === 'cast') fhBtn.textContent = '〰️ 拋竿中…'
      else if (fishState.mode === 'lure' || fishState.mode === 'nibble') fhBtn.textContent = '⏳ 等待猛咬…（點擊收回）'
      else if (fishState.mode === 'bite') fhBtn.textContent = '⚡ 快提竿！'
      else if (fishState.mode === 'reel') fhBtn.textContent = '🎣 按住收線（放開洩力）'
    }
    if (fhHintEl) {
      if (fishState.mode === 'aim') fhHintEl.textContent = fishState.aimHasFish ? '✨ 瞄準框內有魚影！點擊水面或按空白鍵拋竿' : '移動滑鼠／手指瞄準水下魚影，點擊水面拋竿'
      else if (fishState.mode === 'cast') fhHintEl.textContent = '浮標劃過水面中…'
      else if (fishState.mode === 'lure') fhHintEl.textContent = '👀 觀察水下魚影遊向浮標…'
      else if (fishState.mode === 'nibble') fhHintEl.textContent = '輕啄試探中…別太早拉竿，等浮標整個沉下去！'
      else if (fishState.mode === 'bite') fhHintEl.textContent = '⚡ 咬鉤了！立刻點擊畫面、按鈕或按空白鍵刺魚！'
      else if (fishState.mode === 'reel') fhHintEl.textContent = '按住收線推進進度，魚兒暴衝紅區時放開洩力'
      else fhHintEl.textContent = ''
    }
  }
  function resetFishingToAim() {
    releaseTargetFish()
    fishState.mode = 'aim'
    fishState.reelingHold = false
    fishState.overTensionT = 0
    fishState.burst = false
    fishState.tension = 0.28
    fishState.progress = 0.24
    fishState.castBend = 0
    fishState.biteTwitch = 0
    trophyPreviewGroup.visible = false
    syncFishHud()
  }
  function enterFishingMode(preferredSide) {
    if (heldCritter) releaseHeldCritter(true)
    if (shopEl) shopEl.classList.remove('open')
    fishCam.side = preferredSide === 'east' ? 'east' : 'west'
    const sd = FISH_SIDES[fishCam.side]
    pState.target = null; pState.via = null; pState.chaseCritter = null
    pState.x = sd.standX; pState.z = sd.standZ; pState.y = bridgeDeckY(sd.standZ); pState.vy = 0
    pState.rot = sd.baseYaw
    fishCam.active = true
    fishCam.aimYaw = 0; fishCam.aimPitch = 0
    fishState.aimX = sd.defAimX; fishState.aimZ = sd.defAimZ
    if (pondCtrl.restingRodGroup) pondCtrl.restingRodGroup.visible = false
    resetFishingToAim()
    playChime(523.3, 0.10, 'sine', 0.05)
    renderActionBar()
  }
  function exitFishingMode() {
    if (!fishCam.active) return
    fishCam.active = false
    fishState.mode = 'idle'
    fishState.reelingHold = false
    releaseTargetFish()
    bobberGroup.visible = false
    aimRingGroup.visible = false
    fishLineMesh.visible = false
    trophyPreviewGroup.visible = false
    player.group.visible = true
    if (pondCtrl.restingRodGroup) pondCtrl.restingRodGroup.visible = true
    syncFishHud()
    renderActionBar()
  }
  function switchFishingSide() {
    if (!fishCam.active) return
    fishCam.side = fishCam.side === 'west' ? 'east' : 'west'
    const sd = FISH_SIDES[fishCam.side]
    pState.x = sd.standX; pState.z = sd.standZ; pState.y = bridgeDeckY(sd.standZ); pState.rot = sd.baseYaw
    fishCam.aimYaw = 0; fishCam.aimPitch = 0
    fishState.aimX = sd.defAimX; fishState.aimZ = sd.defAimZ
    resetFishingToAim()
    playChime(440, 0.08, 'triangle', 0.05)
  }
  function toggleFishingView() {
    if (!fishCam.active) return
    fishCam.viewMode = fishCam.viewMode === 'fp' ? 'ots' : 'fp'
    syncFishHud()
  }
  function startFishing() {
    if (!fishCam.active) { enterFishingMode('west'); return }
    if (fishState.mode !== 'aim') return
    fishState.mode = 'cast'
    fishState.castT = 0
    fishState.castBend = 0.75
    fishState.reelingHold = false
    const tipWp = new THREE.Vector3()
    rodTipNode.getWorldPosition(tipWp)
    fishState.castFromX = tipWp.x; fishState.castFromY = tipWp.y; fishState.castFromZ = tipWp.z
    bobberGroup.position.copy(tipWp)
    bobberGroup.scale.setScalar(1.0)
    bobberGroup.visible = true
    aimRingGroup.visible = false
    playChime(587.3, 0.10, 'triangle', 0.05)
    syncFishHud()
  }
  function triggerFishingPrimaryPress() {
    if (!fishCam.active) return
    if (fishState.mode === 'aim') {
      startFishing()
    } else if (fishState.mode === 'bite') {
      fishState.mode = 'reel'
      fishState.progress = 0.24
      fishState.tension = 0.36
      fishState.overTensionT = 0
      fishState.burst = false
      fishState.burstTimer = 1.0 + Math.random() * 0.5
      fishState.reelingHold = true
      fishState.biteTwitch = 0.85
      playChime(784, 0.12, 'triangle', 0.07)
      pondCtrl.emitRipple(bobberGroup.position.x, bobberGroup.position.z, '#fde047')
      syncFishHud()
    } else if (fishState.mode === 'reel') {
      fishState.reelingHold = true
    } else if (fishState.mode === 'lure' || fishState.mode === 'nibble') {
      api.toast('😅 太早拉竿了，魚兒被嚇跑囉～')
      playChime(280, 0.10, 'sine', 0.05)
      resetFishingToAim()
    } else if (fishState.mode === 'showcase') {
      resetFishingToAim()
    }
  }
  function releaseFishingPrimaryHold() {
    fishState.reelingHold = false
  }
  // ── 幸運飼料攤購買、餵雞＆餵魚互動系統 ──
  const FEED_COST = 5
  const FEED_QTY = 3
  const chickenFeedPatches = []
  const fishFeedPatches = []
  const pelletGeo = new THREE.SphereGeometry(0.055, 7, 6)
  const grainMatA = clayMat('#f5c542', { roughness: 0.72 })
  const grainMatB = clayMat('#eab308', { roughness: 0.76 })
  const fishPelletMatA = clayMat('#d97736', { roughness: 0.65 })
  const fishPelletMatB = clayMat('#f59e0b', { roughness: 0.68 })
  let fishChumTimer = 0
  let chickenFeedBonusCd = 0
  let fishFeedBonusCd = 0

  function walkToFeedStand(buyOnArrive) {
    const safe = resolveWalkStep(pState.x, pState.z, -3.75, 9.65, 0.24, false)
    pState.target = { x: safe.x, z: safe.z, buyFeedOnArrive: Boolean(buyOnArrive) }
    pState.via = null
    pState.chaseCritter = null
    ripple.position.set(safe.x, heightAt(safe.x, safe.z) + 0.08, safe.z)
    ripple.visible = true
    rippleAge = 0
    playChime(440, 0.07, 'sine', 0.04)
  }

  function buyFeedPack() {
    if (save.coins < FEED_COST) {
      api.toast('星幣不足（需要 ' + FEED_COST + ' ⭐），快去撿星幣或釣魚吧！')
      playChime(240, 0.12, 'sawtooth', 0.04)
      return
    }
    save.coins -= FEED_COST
    save.feed += FEED_QTY
    persistSave()
    if (feedStandCtrl && feedStandCtrl.bounce) feedStandCtrl.bounce()
    spawnBurst(FEED_STAND_X, heightAt(FEED_STAND_X, FEED_STAND_Z) + 1.05, FEED_STAND_Z, '#facc15', 14, 3.2)
    playCoinSfx()
    setTimeout(() => playChord([523.25, 659.25, 783.99], 0.14, 'sine', 0.04), 80)
    showBubble(player, '買到香噴噴飼料 +' + FEED_QTY + ' 🌾！', 2200)
    api.toast('🌾 購買成功！獲得 ' + FEED_QTY + ' 份飼料（可餵雞與餵魚）')
    islandEvents.emit('feed:buy', { feed: save.feed })
    renderActionBar()
  }

  function scatterChickenFeed() {
    if (save.feed <= 0) {
      api.toast('沒有飼料囉！去「福委珍奶烘焙坊」前方的幸運飼料攤買一些吧')
      return
    }
    save.feed -= 1
    persistSave()
    const rawX = pState.x + Math.sin(pState.rot) * 1.05
    const rawZ = pState.z + Math.cos(pState.rot) * 1.05
    const safe = resolveWalkStep(pState.x, pState.z, rawX, rawZ, 0.22, false, ISLAND_R - 2.0)
    const gy = heightAt(safe.x, safe.z)
    const pellets = []
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + Math.random() * 0.45
      const r = 0.08 + Math.random() * 0.34
      const px = safe.x + Math.cos(a) * r
      const pz = safe.z + Math.sin(a) * r
      const pm = new THREE.Mesh(pelletGeo, i % 2 ? grainMatB : grainMatA)
      pm.position.set(px, heightAt(px, pz) + 0.055, pz)
      pm.castShadow = true
      scene.add(pm)
      pellets.push(pm)
    }
    chickenFeedPatches.push({ x: safe.x, z: safe.z, life: 5.2, pellets })
    spawnBurst(safe.x, gy + 0.45, safe.z, '#facc15', 10, 2.2)
    playChime(587.3, 0.08, 'triangle', 0.05)
    setTimeout(() => playChime(784, 0.10, 'sine', 0.05), 60)
    for (let i = 0; i < CRITTERS.length; i++) {
      const c = CRITTERS[i]
      if (heldCritter === c) continue
      const ra = (i / Math.max(1, CRITTERS.length)) * Math.PI * 2
      const rad = c.kind === 'chick' || c.kind === 'egg' ? 0.52 : 0.72
      c.feedSpot = { x: safe.x + Math.cos(ra) * rad, z: safe.z + Math.sin(ra) * rad }
      c.feedEatTimer = 4.4
      c.fleeTimer = 0
      c.wait = 0
    }
    if (chickenFeedBonusCd <= 0) {
      chickenFeedBonusCd = 6.0
      save.coins += 8
      persistSave()
      spawnBurst(pState.x, pState.y + 1.85, pState.z, '#fde047', 12, 3.4)
      showBubble(player, '雞群開心回饋 +8 ⭐！', 2200)
      api.toast('🐔 小雞與母雞跑來啄飼料囉！獲得 +8 ⭐')
    } else {
      api.toast('🌾 撒下金黃穀物飼料！')
    }
    islandEvents.emit('feed:chicken', { x: safe.x, z: safe.z })
    renderActionBar()
  }

  function scatterFishFeed(customX, customZ) {
    if (save.feed <= 0) {
      api.toast('沒有飼料囉！去「福委珍奶烘焙坊」前方的幸運飼料攤買一些吧')
      return
    }
    let wx, wz
    if (customX !== undefined && customZ !== undefined) {
      wx = customX; wz = customZ
    } else {
      const dBig = Math.hypot(pState.x - POND_X, pState.z - POND_Z)
      const dSmall = Math.hypot(pState.x - POND_B_X, pState.z - POND_B_Z)
      const cx = dSmall < dBig ? POND_B_X : POND_X
      const cz = dSmall < dBig ? POND_B_Z : POND_Z
      const ang = Math.atan2(cz - pState.z, cx - pState.x)
      wx = pState.x + Math.cos(ang) * 1.45
      wz = pState.z + Math.sin(ang) * 1.45
      if (fishCam.active) { wx = fishState.aimX; wz = fishState.aimZ }
    }
    if (pondCtrl.clampPondSwimPos) {
      const cl = pondCtrl.clampPondSwimPos(wx, wz, -1)
      wx = cl.x; wz = cl.z
    }
    save.feed -= 1
    persistSave()
    const pellets = []
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + Math.random() * 0.5
      const r = 0.08 + Math.random() * 0.36
      const px = wx + Math.cos(a) * r
      const pz = wz + Math.sin(a) * r
      const pm = new THREE.Mesh(pelletGeo, i % 2 ? fishPelletMatB : fishPelletMatA)
      pm.position.set(px, 0.77, pz)
      scene.add(pm)
      pellets.push({ mesh: pm, x: px, z: pz, phase: Math.random() * 6.28 })
    }
    fishFeedPatches.push({ x: wx, z: wz, life: 5.6, pellets })
    if (pondCtrl.attractFishToFeed) pondCtrl.attractFishToFeed(wx, wz, 5.6)
    if (pondCtrl.emitRipple) pondCtrl.emitRipple(wx, wz, '#fde047')
    spawnBurst(wx, 0.92, wz, '#bae6fd', 10, 2.4)
    playSplashSfx()
    fishChumTimer = 20.0
    if (fishFeedBonusCd <= 0) {
      fishFeedBonusCd = 6.0
      save.coins += 8
      persistSave()
      spawnBurst(wx, 1.35, wz, '#fde047', 12, 3.2)
      if (!fishCam.active) showBubble(player, '魚群搶食祝福 +8 ⭐！', 2200)
      api.toast('🐟 魚群游過來搶食囉！20秒內上鉤速度加倍（+8 ⭐）')
    } else {
      api.toast('🌾 撒下魚飼料！20秒內上鉤速度加倍')
    }
    islandEvents.emit('feed:fish', { x: wx, z: wz })
    renderActionBar()
  }

  function triggerSmartFeedKey() {
    if (save.feed <= 0) {
      if (Math.hypot(pState.x - FEED_STAND_X, pState.z - FEED_STAND_Z) <= FEED_STAND_R + 0.3) buyFeedPack()
      else api.toast('目前沒有飼料喔！去福委珍奶烘焙坊前方的「幸運飼料攤」購買吧')
      return
    }
    if (fishCam.active) { scatterFishFeed(fishState.aimX, fishState.aimZ); return }
    const onPier = Math.abs(pState.x - POND_X) <= PIER_HALF_W + 0.25 && pState.z >= PIER_Z_MIN + 0.4 && pState.z <= PIER_Z_MAX + 0.25
    if (onPier || pondSignedDist(pState.x, pState.z) <= 1.75) {
      scatterFishFeed()
      return
    }
    scatterChickenFeed()
  }

  const feedPillEl = $('isl-feed-pill')
  if (feedPillEl) {
    feedPillEl.onclick = () => {
      if (save.feed <= 0) {
        if (Math.hypot(pState.x - FEED_STAND_X, pState.z - FEED_STAND_Z) <= FEED_STAND_R + 0.3) buyFeedPack()
        else walkToFeedStand(true)
      } else {
        api.toast('目前有 ' + save.feed + ' 份飼料！靠近小雞或池塘／木橋即可按 G 或點擊按鈕餵食')
      }
    }
  }
  if (fhFeedBtn) fhFeedBtn.onclick = () => scatterFishFeed(fishState.aimX, fishState.aimZ)

  if (fhSideBtn) fhSideBtn.onclick = () => switchFishingSide()
  if (fhViewBtn) fhViewBtn.onclick = () => toggleFishingView()
  if (fhExitBtn) fhExitBtn.onclick = () => exitFishingMode()
  if (fhAgainBtn) fhAgainBtn.onclick = () => resetFishingToAim()
  if (fhBtn) {
    fhBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); triggerFishingPrimaryPress() })
    const stopReel = () => releaseFishingPrimaryHold()
    fhBtn.addEventListener('pointerup', stopReel)
    fhBtn.addEventListener('pointercancel', stopReel)
    fhBtn.addEventListener('pointerleave', stopReel)
  }

  // ── 漂浮捲軸彈出動畫（收集漂流瓶）──
  const bottlePopScrolls = []
  function collectBottle() {
    bottleGroup.visible = false
    bottleTimer = 14 + Math.random() * 10
    save.coins += 15; save.bottles += 1; persistSave()
    spawnBurst(bottlePos.x, 1.3, bottlePos.z, '#38bdf8', 16, 3.8)
    pondCtrl.emitRipple(bottlePos.x, bottlePos.z, '#38bdf8')
    const scroll = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.36, 10), paperMat('#ece2cf'))
    scroll.rotation.z = Math.PI * 0.5
    scroll.position.set(bottlePos.x, 1.1, bottlePos.z)
    scene.add(scroll)
    bottlePopScrolls.push({ mesh: scroll, age: 0 })
    playFanfareSfx()
    const msg = FORTUNES[Math.floor(Math.random() * FORTUNES.length)]
    showBubble(player, msg, 4200)
    api.toast(msg + ' (+15 ⭐)')
    islandEvents.emit('bottle:collect', { message: msg, coins: 15 })
  }

  // ── 統一可互動物件註冊表（registerInteractiveProp）──
  const interactiveProps = []
  function registerInteractiveProp(def) {
    if (!def || !def.id || !def.target) return def
    interactiveProps.push(def)
    return def
  }

  function pickRandomBalloonDrop() {
    for (let attempt = 0; attempt < 36; attempt++) {
      const a = Math.random() * Math.PI * 2
      const rr = 2.4 + Math.sqrt(Math.random()) * (ISLAND_R - 4.2)
      const tx = Math.cos(a) * rr
      const tz = Math.sin(a) * rr
      if (Math.hypot(tx, tz) > ISLAND_R - 1.6) continue
      if (pondSignedDist(tx, tz) < 0.95) continue
      if (!isWalkable(tx, tz)) continue
      let clear = true
      for (let i = 0; i < STATIC_OBSTACLES.length; i++) {
        const ob = STATIC_OBSTACLES[i]
        if (Math.hypot(tx - ob[0], tz - ob[1]) < ob[2] + 0.65) { clear = false; break }
      }
      if (!clear) continue
      if (typeof dynamicObstacles !== 'undefined') {
        for (let i = 0; i < dynamicObstacles.length; i++) {
          const dob = dynamicObstacles[i]
          if (dob.active() && Math.hypot(tx - dob.x, tz - dob.z) < dob.r + 0.65) { clear = false; break }
        }
      }
      if (clear) return { x: tx, z: tz }
    }
    return { x: -4.2 + (Math.random() - 0.5) * 2.4, z: 3.4 + (Math.random() - 0.5) * 2.4 }
  }

  let balloonWobble = 0, burnerFlash = 0
  registerInteractiveProp({
    id: 'balloon',
    target: balloonGroup,
    cursor: 'pointer',
    onClick() {
      balloonWobble = 1.6
      burnerFlash = 1.0
      const drop = pickRandomBalloonDrop()
      spawnAirdropCrate(balloonGroup.position.x, balloonGroup.position.y - 2.1, balloonGroup.position.z, drop.x, drop.z)
      spawnBurst(balloonGroup.position.x, balloonGroup.position.y - 1.2, balloonGroup.position.z, '#facc15', 14, 3.8)
      playFanfareSfx()
      api.toast('🎈 熱氣球空投補給箱正隨機降落島上！')
    },
    animate(t, dt) {
      balloonWobble = Math.max(0, balloonWobble - dt * 1.8)
      burnerFlash = Math.max(0, burnerFlash - dt * 2.4)
      balloonGroup.position.y = 6.2 + Math.sin(t * 0.9) * 0.38
      balloonGroup.rotation.z = Math.sin(t * 7.0) * balloonWobble * 0.12
      burnerMat.opacity = 0.48 + burnerFlash * 0.52
      burnerOrb.scale.set(1.0 + burnerFlash * 0.45, 1.0 + burnerFlash * 0.95, 1.0 + burnerFlash * 0.45)
    },
  })

  registerInteractiveProp({
    id: 'storybook',
    target: bookGroup,
    cursor: 'pointer',
    onHover() {
      bookFlutterBoost = Math.max(bookFlutterBoost, 0.45)
    },
    onClick() {
      bookFlutterBoost = 1.6
      const ch = STORYBOOK_CHAPTERS[bookChapterIdx % STORYBOOK_CHAPTERS.length]
      bookChapterIdx++
      showBubble(player, ch, 4000)
      api.toast(ch)
      spawnBurst(bookGroup.position.x, bookGroup.position.y + 0.4, bookGroup.position.z, '#f5d07a', 14, 3.4)
      playChord([523.25, 659.25, 783.99, 1046.5], 0.22, 'sine', 0.04)
      if (bookCoinCooldown <= 0) {
        bookCoinCooldown = 10.0
        spawnCoin((Math.random() - 0.5) * 3.4, 3.2 + Math.random() * 1.6)
        spawnCoin((Math.random() - 0.5) * 3.4, -3.2 - Math.random() * 1.4)
        api.toast(ch + '（繪本灑落 2 顆幸運星幣！）')
      }
      islandEvents.emit('storybook:read', { chapter: bookChapterIdx, text: ch })
    },
  })

  registerInteractiveProp({
    id: 'stage_sun',
    target: sunPropGroup,
    cursor: 'pointer',
    isActive: () => sunPropGroup.visible,
    onClick() {
      advanceTimeStage()
    },
  })

  registerInteractiveProp({
    id: 'stage_moon',
    target: moonPropGroup,
    cursor: 'pointer',
    isActive: () => moonPropGroup.visible,
    onClick() {
      advanceTimeStage()
    },
  })

  registerInteractiveProp({
    id: 'bottle',
    target: bottleGroup,
    cursor: 'pointer',
    isActive: () => bottleGroup.visible,
    onClick() { collectBottle() },
  })

  registerInteractiveProp({
    id: 'fountain',
    target: fountainGroup,
    cursor: 'pointer',
    onClick() {
      if (fountainCtrl.onPulse) fountainCtrl.onPulse()
      launchFireworks(0, heightAt(0, 0) + 1.6, 0)
      showBubble(player, '願大家今天好運連連 ✨', 3200)
      islandEvents.emit('wish:cast', { at: Date.now() })
    },
  })

  npcs.forEach((n, idx) => {
    registerInteractiveProp({
      id: 'npc_' + idx,
      target: n.av.group,
      cursor: 'pointer',
      onClick() {
        n.av.group.rotation.y = Math.atan2(pState.x - n.x, pState.z - n.z)
        n.hopPhase = 1.0
        n.wait = Math.max(n.wait, 1.8)
        const greet = GREETINGS[Math.floor(Math.random() * GREETINGS.length)]
        showBubble(n.av, greet, 3400)
        playChime(587.3, 0.14, 'sine', 0.06)
      },
    })
  })

  let hoveredCritterId = null
  CRITTERS.forEach((c) => {
    registerInteractiveProp({
      id: 'critter_' + c.id,
      target: c.group,
      cursor: 'pointer',
      onHover() { hoveredCritterId = c.id },
      onClick() {
        if (heldCritter === c) { tossHeldCritter(); return }
        if (Math.hypot(pState.x - c.x, pState.z - c.z) <= 1.85) {
          catchCritter(c)
        } else {
          pState.chaseCritter = c
          pState.target = null
          pState.via = null
          c.fleeTimer = 1.8
          playCritterSfx(c.kind, false)
          showCritterBubble(c, c.kind === 'egg' ? '咔啦快跑！' : '哇～別抓我！', 1400)
          api.toast('🏃 追上去抓 ' + c.icon + ' ' + c.name + '！')
        }
      },
    })
  })

  if (pondCtrl.frogGroup) {
    registerInteractiveProp({
      id: 'pond_frog',
      target: pondCtrl.frogGroup,
      cursor: 'pointer',
      onClick() {
        pondCtrl.triggerFrogAct()
        playChime(440, 0.08, 'triangle', 0.06)
        setTimeout(() => playChime(587.3, 0.11, 'sine', 0.06), 70)
        api.toast('🐸 呱呱～！小青蛙跳進 8 字池塘玩水囉')
      },
    })
  }
  if (pondCtrl.fishingSpotGroup) {
    registerInteractiveProp({
      id: 'pond_fishing_spot',
      target: pondCtrl.fishingSpotGroup,
      cursor: 'pointer',
      onClick() {
        enterFishingMode('west')
      },
    })
  }
  if (feedStandCtrl && feedStandCtrl.group) {
    registerInteractiveProp({
      id: 'feed_stand',
      target: feedStandCtrl.group,
      cursor: 'pointer',
      onHover() { hoveredFeedStand = true },
      onClick() {
        if (Math.hypot(pState.x - FEED_STAND_X, pState.z - FEED_STAND_Z) <= FEED_STAND_R + 0.35) buyFeedPack()
        else walkToFeedStand(true)
      },
    })
  }
  if (pondCtrl.turtleGroup) {
    registerInteractiveProp({
      id: 'pond_turtle',
      target: pondCtrl.turtleGroup,
      cursor: 'pointer',
      onClick() {
        pondCtrl.triggerTurtleAct()
        playChime(329.6, 0.12, 'sine', 0.05)
        api.toast('🐢 慢慢～小烏龜游向另一片荷葉囉')
      },
    })
  }

  // ── 攝影機軌道控制、Hover 與統一點擊派發 ──
  const orbit = { theta: 0.22, phi: 0.44, dist: 38.5, targetTheta: 0.22, targetPhi: 0.44, targetDist: 38.5, focusX: 0, focusZ: 0.25, targetFocusX: 0, targetFocusZ: 0.25 }
  let dragStart = null, movedDist = 0, hoveredLandmarkId = null, lastHoverCheck = 0
  const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2()

  cv.addEventListener('pointerdown', (e) => {
    if (fishCam.active) {
      e.preventDefault()
      updateFishAimFromEvent(e)
      triggerFishingPrimaryPress()
      return
    }
    dragStart = { x: e.clientX, y: e.clientY, th: orbit.targetTheta, ph: orbit.targetPhi }
    movedDist = 0
  })
  function updateFishAimFromEvent(e) {
    if (!fishCam.active) return
    const rect = cv.getBoundingClientRect()
    if (rect.width < 10 || rect.height < 10) return
    const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width) * 2 - 1))
    const ny = Math.max(-1, Math.min(1, -((e.clientY - rect.top) / rect.height) * 2 + 1))
    fishCam.aimYaw = -nx * 0.42
    fishCam.aimPitch = ny * 0.16
    if (fishState.mode === 'aim') {
      pointer.set(nx, ny)
      raycaster.setFromCamera(pointer, camera)
      const dir = raycaster.ray.direction
      const orig = raycaster.ray.origin
      if (dir.y < -0.05) {
        const hitT = (0.77 - orig.y) / dir.y
        if (hitT > 0.4 && hitT < 20.0) {
          let ax = orig.x + dir.x * hitT
          let az = orig.z + dir.z * hitT
          if (fishCam.side === 'west') ax = Math.min(POND_X - 0.58, ax)
          else ax = Math.max(POND_X + 0.58, ax)
          if (pondSignedDist(ax, az) > -0.36 && pondCtrl.clampPondSwimPos) {
            const cl = pondCtrl.clampPondSwimPos(ax, az, -1)
            ax = fishCam.side === 'west' ? Math.min(POND_X - 0.58, cl.x) : Math.max(POND_X + 0.58, cl.x)
            az = cl.z
          }
          fishState.aimX = ax
          fishState.aimZ = az
        }
      }
    }
  }
  window.addEventListener('pointermove', (e) => {
    if (fishCam.active) {
      updateFishAimFromEvent(e)
      cv.style.cursor = fishState.mode === 'aim' ? 'crosshair' : 'pointer'
      return
    }
    if (dragStart) {
      const dx = e.clientX - dragStart.x, dy = e.clientY - dragStart.y
      movedDist = Math.max(movedDist, Math.hypot(dx, dy))
      if (movedDist >= 6) {
        orbit.targetTheta = dragStart.th - dx * 0.0065
        orbit.targetPhi = Math.max(0.20, Math.min(1.12, dragStart.ph + dy * 0.0052))
      }
      return
    }
    if (api.getCurrentTab() !== 'island') return
    const now = performance.now()
    if (now - lastHoverCheck < 55) return
    lastHoverCheck = now
    const rect = cv.getBoundingClientRect()
    if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) {
      hoveredLandmarkId = null
      return
    }
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
    raycaster.setFromCamera(pointer, camera)

    const lmHits = raycaster.intersectObjects(clickableLandmarks, true)
    if (lmHits.length > 0) {
      hoveredLandmarkId = lmHits[0].object.userData.landmarkId || null
      cv.style.cursor = 'pointer'
      return
    }
    hoveredLandmarkId = null
    hoveredCritterId = null
    hoveredFeedStand = false
    for (let i = 0; i < interactiveProps.length; i++) {
      const p = interactiveProps[i]
      if (p.isActive && !p.isActive()) continue
      if (raycaster.intersectObject(p.target, true).length > 0) {
        if (p.onHover) p.onHover()
        cv.style.cursor = p.cursor || 'pointer'
        return
      }
    }
    cv.style.cursor = 'grab'
  })
  window.addEventListener('pointerup', (e) => {
    if (fishCam.active) releaseFishingPrimaryHold()
    if (!dragStart) return
    const w = movedDist < 6
    dragStart = null
    if (w && api.getCurrentTab() === 'island') handleCanvasClick(e)
  })
  cv.addEventListener('wheel', (e) => {
    e.preventDefault()
    orbit.targetDist = Math.max(7.0, Math.min(86.0, orbit.targetDist + e.deltaY * 0.022))
  }, { passive: false })

  function triggerPlayerEmote() {
    const msg = GREETINGS[Math.floor(Math.random() * GREETINGS.length)]
    player.waveTimer = 0.85
    pState.squash = 1.18
    showBubble(player, msg, 3200)
    playChime(659.25, 0.12, 'triangle', 0.06)
    islandEvents.emit('emote', { message: msg })
    if (api.isWsOpen && api.isWsOpen()) {
      api.sendWs('island/sync', { x: Number(pState.x.toFixed(2)), z: Number(pState.z.toFixed(2)), rot: Number(pState.rot.toFixed(2)), bubble: msg })
    }
  }

  function focusOrEnterLandmark(lm) {
    if (Math.hypot(pState.x - lm.x, pState.z - lm.z) <= lm.radius + 0.6 && lm.actions.length === 1) {
      islandEvents.emit('landmark:enter', { landmark: lm, tab: lm.actions[0].tab })
      api.switchTab(lm.actions[0].tab)
      return
    }
    const satForLm = findSatelliteIsland(lm.x, lm.z)
    const refX = satForLm ? satForLm.cx : 0
    const refZ = satForLm ? satForLm.cz : 0
    const ang = typeof lm.entryYaw === 'number'
      ? (Math.PI * 0.5 - lm.entryYaw)
      : Math.atan2(refZ - lm.z, refX - lm.x)
    const appR = Math.max(2.1, lm.radius * 0.78)
    const rawX = lm.x + Math.cos(ang) * appR
    const rawZ = lm.z + Math.sin(ang) * appR
    const safe = resolveWalkStep(rawX, rawZ, rawX, rawZ, 0.28, false)
    pState.waypoints = planIslandWalkRoute(pState.x, pState.z, safe.x, safe.z)
    pState.via = pState.waypoints.length ? pState.waypoints.shift() : null
    pState.target = { x: safe.x, z: safe.z, enterLm: lm }
    pState.stuckT = 0
    ripple.position.set(pState.target.x, heightAt(pState.target.x, pState.target.z) + 0.08, pState.target.z)
    ripple.visible = true
    rippleAge = 0
  }
  focusTargetFn = focusOrEnterLandmark

  function handleCanvasClick(e) {
    const rect = cv.getBoundingClientRect()
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
    raycaster.setFromCamera(pointer, camera)

    for (let i = 0; i < interactiveProps.length; i++) {
      const p = interactiveProps[i]
      if (p.isActive && !p.isActive()) continue
      if (raycaster.intersectObject(p.target, true).length > 0) {
        if (p.onClick) p.onClick()
        return
      }
    }
    if (raycaster.intersectObject(player.group, true).length > 0) {
      triggerPlayerEmote()
      return
    }
    const lmHits = raycaster.intersectObjects(clickableLandmarks, true)
    if (lmHits.length > 0) {
      const lm = LANDMARKS.find((item) => item.id === lmHits[0].object.userData.landmarkId)
      if (lm) { focusOrEnterLandmark(lm); return }
    }
    const plHits = raycaster.intersectObjects(plotHitMeshes, false)
    if (plHits.length > 0) {
      const pl = CONSTRUCTION_PLOTS.find((item) => item.id === plHits[0].object.userData.plotId)
      if (pl) { api.toast(pl.msg); playChime(587.3, 0.1, 'sine', 0.05); return }
    }
    const waterHits = raycaster.intersectObjects([pondCtrl.pondWater], true)
    if (waterHits.length > 0 && pondCtrl.pondSim) {
      const wp = waterHits[0].point
      pondCtrl.pondSim.disturb(wp.x, wp.z, 0.45, 0.85)
      playSplashSfx()
      spawnBurst(wp.x, 0.85, wp.z, '#bae6fd', 6, 2.2)
    }
    const gHits = raycaster.intersectObjects([islandMesh, pierGroup, archipelagoGroup], true)
    if (gHits.length > 0) {
      const firstHit = gHits[0]
      const isDescendantOf = (obj, anc) => {
        let cur = obj
        while (cur) { if (cur === anc) return true; cur = cur.parent }
        return false
      }
      const pierHit = gHits.find((h) => isDescendantOf(h.object, pierGroup))
      const groundHit = gHits.find((h) => !isDescendantOf(h.object, pierGroup))
      const hitOnDeck = pierHit && firstHit === pierHit && Math.abs(pierHit.point.x - POND_X) <= PIER_HALF_W + 0.16 && pierHit.point.y <= bridgeDeckY(pierHit.point.z) + 0.26
      const hit = hitOnDeck ? pierHit : (groundHit || firstHit)
      const pt = hit.point
      pState.chaseCritter = null
      const clickedPier = Boolean(hitOnDeck) || (Math.abs(pt.x - POND_X) <= PIER_HALF_W + 0.12 && pt.z >= PIER_Z_MIN - 0.10 && pt.z <= PIER_Z_MAX + 0.10 && pt.y >= bridgeDeckY(pt.z) - 0.25)
      if (clickedPier) {
        const dx = Math.max(POND_X - 0.55, Math.min(POND_X + 0.55, pt.x))
        const dz = Math.max(PIER_Z_MIN + 0.25, Math.min(PIER_Z_MAX - 0.25, pt.z))
        pState.waypoints = planIslandWalkRoute(pState.x, pState.z, dx, dz)
        pState.via = pState.waypoints.length ? pState.waypoints.shift() : null
        pState.target = { x: dx, z: dz }
        pState.stuckT = 0
        ripple.position.set(dx, bridgeDeckY(dz) + 0.08, dz)
      } else {
        const safe = resolveWalkStep(pt.x, pt.z, pt.x, pt.z, 0.28, false)
        pState.waypoints = planIslandWalkRoute(pState.x, pState.z, safe.x, safe.z)
        pState.via = pState.waypoints.length ? pState.waypoints.shift() : null
        pState.target = { x: safe.x, z: safe.z }
        pState.stuckT = 0
        ripple.position.set(safe.x, heightAt(safe.x, safe.z) + 0.08, safe.z)
      }
      ripple.visible = true
      rippleAge = 0
      playChime(440, 0.07, 'sine', 0.04)
    }
  }

  // ── 鍵盤控制（WASD／方向鍵／空白鍵跳躍／E 或 F 抓取拋高）──
  const keys = { w: 0, s: 0, a: 0, d: 0 }
  window.addEventListener('keydown', (e) => {
    if (api.getCurrentTab() !== 'island' || (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA'))) return
    const k = e.key.toLowerCase()
    if (fishCam.active) {
      if (e.key === 'Escape') { e.preventDefault(); exitFishingMode(); return }
      if (k === 'q' || e.key === 'Tab') { e.preventDefault(); switchFishingSide(); return }
      if (k === 'v') { e.preventDefault(); toggleFishingView(); return }
      if (k === 'g') { e.preventDefault(); scatterFishFeed(fishState.aimX, fishState.aimZ); return }
      if (e.key === ' ') {
        e.preventDefault()
        if (!e.repeat) triggerFishingPrimaryPress()
      }
      return
    }
    if (k === 'g') { e.preventDefault(); triggerSmartFeedKey(); return }
    if (k === 'w' || e.key === 'ArrowUp') keys.w = 1
    if (k === 's' || e.key === 'ArrowDown') keys.s = 1
    if (k === 'a' || e.key === 'ArrowLeft') keys.a = 1
    if (k === 'd' || e.key === 'ArrowRight') keys.d = 1
    if ((k === 'e' || k === 'f') && fishState.mode === 'idle') {
      if (heldCritter) { tossHeldCritter(); return }
      let best = null, bd = 2.4
      for (let i = 0; i < CRITTERS.length; i++) {
        const c = CRITTERS[i]
        const d = Math.hypot(pState.x - c.x, pState.z - c.z)
        if (d < bd) { bd = d; best = c }
      }
      if (best) catchCritter(best)
    }
    if (e.key === ' ' && pState.y <= heightAt(pState.x, pState.z) + 0.05) {
      e.preventDefault()
      pState.vy = heldCritter && heldCritter.kind === 'rooster' ? 6.4 : 5.4
      pState.squash = 1.24
      spawnDustPuff(pState.x, pState.y, pState.z, 5)
      playChime(heldCritter && heldCritter.kind === 'rooster' ? 523.3 : 392, 0.09, 'triangle', 0.05)
    }
  })
  window.addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase()
    if (e.key === ' ' && fishCam.active) releaseFishingPrimaryHold()
    if (k === 'w' || e.key === 'ArrowUp') keys.w = 0
    if (k === 's' || e.key === 'ArrowDown') keys.s = 0
    if (k === 'a' || e.key === 'ArrowLeft') keys.a = 0
    if (k === 'd' || e.key === 'ArrowRight') keys.d = 0
  })

  // ── 建設商店（直接由 UPGRADE_REGISTRY 單一事實來源驅動）──
  const pendingPopUps = []
  function easeOutBack(t) {
    const c1 = 1.70158, c3 = c1 + 1
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2)
  }
  function renderShop() {
    if (!shopListEl) return
    shopListEl.textContent = ''
    for (let i = 0; i < UPGRADE_REGISTRY.length; i++) {
      const it = UPGRADE_REGISTRY[i]
      const owned = Boolean(save.upgrades[it.id])
      const row = document.createElement('div')
      row.className = 'isl-shop-item'
      const info = document.createElement('div')
      const title = document.createElement('b')
      title.textContent = it.icon + ' ' + it.name
      const desc = document.createElement('div')
      desc.className = 'isl-shop-desc'
      desc.textContent = it.desc
      info.appendChild(title)
      info.appendChild(desc)

      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'btn sm ' + (owned ? '' : (save.coins >= it.cost ? 'pri' : ''))
      btn.dataset.buy = it.id
      btn.disabled = owned
      btn.textContent = owned ? '已建造' : ('⭐ ' + it.cost)
      btn.onclick = () => {
        if (save.upgrades[it.id]) return
        if (save.coins < it.cost) { api.toast('星幣不夠喔，快去撿星幣或釣魚吧！'); return }
        save.coins -= it.cost
        save.upgrades[it.id] = true
        persistSave()
        if (upgradeGroups[it.id]) {
          const ug = upgradeGroups[it.id]
          ug.visible = true
          ug.scale.set(0.01, 0.01, 0.01)
          pendingPopUps.push({ group: ug, t: 0, dur: 0.48 })
          spawnBurst(ug.position.x, ug.position.y + 1.2, ug.position.z, '#fde047', 16, 4.0)
        }
        if (it.id === 'beam' && landmarkAnimRefs.beamPivot) landmarkAnimRefs.beamPivot.visible = true
        if (it.id === 'fountain') goldenStarGroup.visible = true
        launchFireworks(0, 2.2, 0)
        api.toast('🎉 建造完成：' + it.icon + ' ' + it.name + '！')
        islandEvents.emit('upgrade:buy', { upgrade: it })
        renderShop()
      }
      row.appendChild(info)
      row.appendChild(btn)
      shopListEl.appendChild(row)
    }
  }

  // ── HUD 按鈕綁定 ──
  const timeBtn = $('isl-time-btn')
  if (timeBtn) {
    timeBtn.textContent = TIME_STAGES[timeState.modeIdx].btnText
    timeBtn.onclick = () => advanceTimeStage()
  }
  const shopBtn = $('isl-shop-btn')
  if (shopBtn) shopBtn.onclick = () => { if (shopEl && shopEl.classList.toggle('open')) renderShop() }
  const shopClose = $('isl-shop-close')
  if (shopClose) shopClose.onclick = () => shopEl && shopEl.classList.remove('open')
  const emoteBtn = $('isl-emote-btn')
  if (emoteBtn) emoteBtn.onclick = () => triggerPlayerEmote()
  const resetBtn = $('isl-reset-btn')
  if (resetBtn) {
    resetBtn.onclick = () => {
      orbit.targetTheta = 0.22; orbit.targetPhi = 0.44; orbit.targetDist = 38.5
      orbit.targetFocusX = 0; orbit.targetFocusZ = 0.25
      playChime(440, 0.08, 'sine', 0.04)
    }
  }
  function warpToIsland(id) {
    if (id === 'main') {
      pState.x = 0; pState.z = 3.8; pState.target = null; pState.via = null
      orbit.targetFocusX = 0; orbit.targetFocusZ = 0.25; orbit.targetDist = 36.5
      api.toast('🏝️ 歡迎回到中央主島！')
      playChime(523.25, 0.12, 'triangle', 0.06)
      return
    }
    const sat = SATELLITE_ISLANDS.find((s) => s.id === id)
    if (!sat) return
    pState.x = sat.spawnX; pState.z = sat.spawnZ; pState.target = null; pState.via = null
    orbit.targetFocusX = sat.cx; orbit.targetFocusZ = sat.cz; orbit.targetDist = Math.max(24, sat.r * 3.1)
    api.toast('已抵達 ' + sat.name + '！')
    playChime(659.25, 0.12, 'triangle', 0.06)
  }
  document.querySelectorAll('[data-warp]').forEach((btn) => {
    btn.onclick = () => warpToIsland(btn.dataset.warp || 'main')
  })

  let lastActionKey = ''
  function renderActionBar() {
    if (!actionEl) return
    if (heldCritter) {
      const key = 'hold:' + heldCritter.id
      if (key === lastActionKey) return
      lastActionKey = key
      actionEl.textContent = ''
      const tSpan = document.createElement('span')
      tSpan.className = 'isl-action-t'
      tSpan.textContent = heldCritter.icon + ' ' + heldCritter.name
      const tossBtn = document.createElement('button')
      tossBtn.type = 'button'
      tossBtn.className = 'btn pri sm'
      tossBtn.id = 'isl-critter-toss'
      tossBtn.textContent = '🤹 拋高高'
      tossBtn.onclick = () => tossHeldCritter()
      const dropBtn = document.createElement('button')
      dropBtn.type = 'button'
      dropBtn.className = 'btn sm'
      dropBtn.id = 'isl-critter-drop'
      dropBtn.textContent = '🌿 放下'
      dropBtn.onclick = () => releaseHeldCritter(false)
      actionEl.appendChild(tSpan)
      actionEl.appendChild(tossBtn)
      actionEl.appendChild(dropBtn)
      actionEl.style.display = 'flex'
      return
    }
    if (fishCam.active) {
      lastActionKey = 'fish_fp_hidden'
      actionEl.style.display = 'none'
      return
    }
    const onPier = Math.abs(pState.x - POND_X) <= PIER_HALF_W + 0.25 && pState.z >= PIER_Z_MIN + 0.4 && pState.z <= PIER_Z_MAX + 0.25
    if (onPier) {
      const key = 'fish:entry|' + (save.feed > 0 ? 'f' : '0')
      if (key === lastActionKey) return
      lastActionKey = key
      actionEl.textContent = ''
      const fb = document.createElement('button')
      fb.type = 'button'
      fb.className = 'btn pri sm'
      fb.id = 'isl-fish-go'
      fb.textContent = '🎣 第一人稱垂釣'
      fb.onclick = () => enterFishingMode(pState.x > POND_X ? 'east' : 'west')
      actionEl.appendChild(fb)
      if (save.feed > 0) {
        const ffBtn = document.createElement('button')
        ffBtn.type = 'button'
        ffBtn.className = 'btn sm'
        ffBtn.id = 'isl-feed-fish'
        ffBtn.textContent = '🌾 撒飼料餵魚 (' + save.feed + ')'
        ffBtn.onclick = () => scatterFishFeed()
        actionEl.appendChild(ffBtn)
      }
      actionEl.style.display = 'flex'
      return
    }
    const nearFeedStand = Math.hypot(pState.x - FEED_STAND_X, pState.z - FEED_STAND_Z) <= FEED_STAND_R
    const nearPondShore = !onPier && pondSignedDist(pState.x, pState.z) <= 1.75
    let nearest = null, bestD = 99
    for (let i = 0; i < LANDMARKS.length; i++) {
      const lm = LANDMARKS[i]
      const d = Math.hypot(pState.x - lm.x, pState.z - lm.z)
      if (d <= lm.radius && d < bestD) { bestD = d; nearest = lm }
    }
    let nearCritter = null, nearCD = 2.25
    let nearAnyPoultry = false
    for (let i = 0; i < CRITTERS.length; i++) {
      const c = CRITTERS[i]
      const d = Math.hypot(pState.x - c.x, pState.z - c.z)
      if (d < 3.6) nearAnyPoultry = true
      if (d < nearCD) { nearCD = d; nearCritter = c }
    }
    const showFeedChicken = nearAnyPoultry && save.feed > 0
    const showFeedFish = nearPondShore && save.feed > 0
    if (!nearFeedStand && !nearest && !nearCritter && !showFeedChicken && !showFeedFish) {
      if (lastActionKey !== '') { actionEl.style.display = 'none'; actionEl.textContent = ''; lastActionKey = '' }
      return
    }
    const key = (nearFeedStand ? 'fs:' + (save.coins >= FEED_COST ? '1' : '0') : '') + '|' + (nearest ? nearest.id : '') + '|' + (nearCritter ? nearCritter.id : '') + '|' + save.feed + '|' + (showFeedChicken ? 'c' : '') + '|' + (showFeedFish ? 'p' : '')
    if (lastActionKey === key) return
    lastActionKey = key
    actionEl.textContent = ''
    if (nearFeedStand) {
      const fSpan = document.createElement('span')
      fSpan.className = 'isl-action-t'
      fSpan.textContent = '🌾 幸運飼料攤'
      actionEl.appendChild(fSpan)
      const buyBtn = document.createElement('button')
      buyBtn.type = 'button'
      buyBtn.className = 'btn sm ' + (save.coins >= FEED_COST ? 'pri' : '')
      buyBtn.id = 'isl-buy-feed'
      buyBtn.textContent = '🌾 購買飼料 (+' + FEED_QTY + '份 · ⭐' + FEED_COST + ')'
      buyBtn.onclick = () => buyFeedPack()
      actionEl.appendChild(buyBtn)
    } else if (nearest) {
      const titleSpan = document.createElement('span')
      titleSpan.className = 'isl-action-t'
      titleSpan.textContent = nearest.name
      actionEl.appendChild(titleSpan)
      for (let i = 0; i < nearest.actions.length; i++) {
        const a = nearest.actions[i]
        const b = document.createElement('button')
        b.type = 'button'
        b.className = 'btn sm ' + (a.pri ? 'pri' : '')
        b.dataset.enter = a.tab
        b.textContent = a.label
        b.onclick = () => {
          islandEvents.emit('landmark:enter', { landmark: nearest, tab: a.tab })
          api.switchTab(a.tab)
        }
        actionEl.appendChild(b)
      }
    }
    if (showFeedFish) {
      const ffBtn = document.createElement('button')
      ffBtn.type = 'button'
      ffBtn.className = 'btn sm ' + (!nearFeedStand && !nearest ? 'pri' : '')
      ffBtn.id = 'isl-feed-fish'
      ffBtn.textContent = '🌾 撒飼料餵魚 (' + save.feed + ')'
      ffBtn.onclick = () => scatterFishFeed()
      actionEl.appendChild(ffBtn)
    }
    if (showFeedChicken) {
      const fcBtn = document.createElement('button')
      fcBtn.type = 'button'
      fcBtn.className = 'btn sm ' + (!nearFeedStand && !nearest && !showFeedFish ? 'pri' : '')
      fcBtn.id = 'isl-feed-chicken'
      fcBtn.textContent = '🌾 撒飼料餵雞 (' + save.feed + ')'
      fcBtn.onclick = () => scatterChickenFeed()
      actionEl.appendChild(fcBtn)
    }
    if (nearCritter) {
      const cb = document.createElement('button')
      cb.type = 'button'
      cb.className = 'btn sm ' + (!nearFeedStand && !nearest && !showFeedChicken && !showFeedFish ? 'pri' : '')
      cb.id = 'isl-critter-catch'
      cb.textContent = '🤲 抓起 ' + nearCritter.icon + ' ' + nearCritter.name
      cb.onclick = () => catchCritter(nearCritter)
      actionEl.appendChild(cb)
    }
    actionEl.style.display = 'flex'
  }

  // ── D4 修復：統一螢幕空間標籤與對話氣泡防重疊佈局（零逐幀堆積配置）──
  const vProj = new THREE.Vector3()
  const labelLayoutPool = []
  let activeLabelCount = 0
  function pushLabelCandidate(el, wx, wy, wz, oy, estW, estH, priority) {
    if (!el) return
    vProj.set(wx, wy, wz).project(camera)
    if (vProj.z > 1 || vProj.z < -1) {
      el.style.opacity = '0'
      return
    }
    el.style.opacity = ''
    const cw = stage.clientWidth || 800, ch = stage.clientHeight || 500
    const hw = Math.min(cw * 0.42, (estW || 110) * 0.5 + 8)
    const sx = Math.max(hw, Math.min(cw - hw, (vProj.x * 0.5 + 0.5) * cw))
    const sy = Math.max(54 + (estH || 24), Math.min(ch - 52, (-vProj.y * 0.5 + 0.5) * ch + (oy || 0)))
    let slot = labelLayoutPool[activeLabelCount]
    if (!slot) {
      slot = { el: null, x: 0, y: 0, w: 0, h: 0, pri: 0 }
      labelLayoutPool.push(slot)
    }
    slot.el = el
    slot.x = sx
    slot.y = sy
    slot.w = estW || 110
    slot.h = estH || 24
    slot.pri = priority || 0
    activeLabelCount++
  }

  function layoutLabels(now, counts) {
    activeLabelCount = 0
    for (let i = 0; i < LANDMARKS.length; i++) {
      const lm = LANDMARKS[i]
      const node = labelNodes[lm.id]
      if (!node) continue
      const n = counts[lm.id] || 0
      const distP = Math.hypot(pState.x - lm.x, pState.z - lm.z)
      const visible = hoveredLandmarkId === lm.id || distP <= lm.radius + 1.1 || n > 0
      node.el.classList.toggle('show', visible)
      if (visible) {
        if (n > 0) { node.badge.textContent = String(n); node.badge.style.display = 'inline-flex' }
        else node.badge.style.display = 'none'
        pushLabelCandidate(node.el, lm.x, heightAt(lm.x, lm.z) + lm.labelHeight, lm.z, 0, 148, 28, hoveredLandmarkId === lm.id ? 3 : 1)
      }
    }
    if (feedStandLabelEl) {
      const fsNear = Math.hypot(pState.x - FEED_STAND_X, pState.z - FEED_STAND_Z) <= FEED_STAND_R + 0.65
      const fsVis = hoveredFeedStand || fsNear
      feedStandLabelEl.classList.toggle('show', fsVis)
      if (fsVis) {
        pushLabelCandidate(feedStandLabelEl, FEED_STAND_X, heightAt(FEED_STAND_X, FEED_STAND_Z) + 1.95, FEED_STAND_Z, 0, 152, 26, hoveredFeedStand ? 3 : 2)
      }
    }
    if (typeof plotLabelEntries !== 'undefined') {
      for (let pi = 0; pi < plotLabelEntries.length; pi++) {
        const ple = plotLabelEntries[pi]
        const nearPlot = Math.hypot(pState.x - ple.x, pState.z - ple.z) < 9.5 || Math.hypot(orbit.focusX - ple.x, orbit.focusZ - ple.z) < 10.5
        ple.el.classList.toggle('show', nearPlot && !fishCam.active)
        if (nearPlot && !fishCam.active) {
          pushLabelCandidate(ple.el, ple.x, ple.y, ple.z, 0, 140, 26, 2)
        }
      }
    }

    if (player.bubbleEl && player.bubbleEl.style.display !== 'none') {
      if (now > player.bubbleUntil) player.bubbleEl.style.display = 'none'
      else pushLabelCandidate(player.bubbleEl, pState.x, pState.y + 2.28, pState.z, -6, 170, 28, 4)
    }

    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i]
      const ny = heightAt(n.x, n.z)
      const hasBubble = n.av.bubbleEl && n.av.bubbleEl.style.display !== 'none' && now <= n.av.bubbleUntil
      if (n.av.bubbleEl && n.av.bubbleEl.style.display !== 'none' && !hasBubble) n.av.bubbleEl.style.display = 'none'
      if (hasBubble) {
        if (n.av.tagEl) n.av.tagEl.style.opacity = '0'
        pushLabelCandidate(n.av.bubbleEl, n.x, ny + 2.15, n.z, -4, 175, 28, 3)
      } else if (n.av.tagEl) {
        pushLabelCandidate(n.av.tagEl, n.x, ny + 1.98, n.z, 0, 62, 20, 0)
      }
    }

    for (const r of remoteAvatars.values()) {
      const p = r.av.group.position
      const hasBubble = r.av.bubbleEl && r.av.bubbleEl.style.display !== 'none' && now <= r.av.bubbleUntil
      if (r.av.bubbleEl && r.av.bubbleEl.style.display !== 'none' && !hasBubble) r.av.bubbleEl.style.display = 'none'
      if (hasBubble) {
        if (r.av.tagEl) r.av.tagEl.style.opacity = '0'
        pushLabelCandidate(r.av.bubbleEl, p.x, p.y + 2.15, p.z, -4, 175, 28, 3)
      } else if (r.av.tagEl) {
        pushLabelCandidate(r.av.tagEl, p.x, p.y + 1.98, p.z, 0, 74, 20, 0)
      }
    }

    for (let i = 0; i < CRITTERS.length; i++) {
      const c = CRITTERS[i]
      const hasBubble = c.bubbleEl && c.bubbleEl.style.display !== 'none' && now <= c.bubbleUntil
      if (c.bubbleEl && c.bubbleEl.style.display !== 'none' && !hasBubble) c.bubbleEl.style.display = 'none'
      if (hasBubble) {
        if (c.tagEl) c.tagEl.style.display = 'none'
        const isSmall = c.kind === 'chick' || c.kind === 'egg'
        const by = heldCritter === c ? c.group.position.y + (isSmall ? 0.68 : 0.95) : c.group.position.y + (isSmall ? 0.72 : 1.05)
        pushLabelCandidate(c.bubbleEl, c.group.position.x, by, c.group.position.z, -2, 120, 24, 2)
      } else if (c.tagEl) {
        const distP = Math.hypot(c.x - pState.x, c.z - pState.z)
        const showTag = heldCritter !== c && (hoveredCritterId === c.id || (c.kind === 'chick' ? distP <= 5.0 : distP <= 3.6))
        if (showTag) {
          c.tagEl.style.display = 'block'
          c.tagEl.style.opacity = ''
          const ty = c.group.position.y + (c.kind === 'chick' ? 0.58 : c.kind === 'egg' ? 0.62 : 1.02)
          pushLabelCandidate(c.tagEl, c.group.position.x, ty, c.group.position.z, 0, 74, 20, c.kind === 'chick' ? 1 : 0)
        } else {
          c.tagEl.style.display = 'none'
        }
      }
    }

    // 垂直防撞微調（零配置插入排序，由下往上依序避讓，確保相鄰角色對話氣泡與名牌不重疊）
    for (let i = 1; i < activeLabelCount; i++) {
      const item = labelLayoutPool[i]
      let j = i - 1
      while (j >= 0 && (labelLayoutPool[j].y < item.y || (labelLayoutPool[j].y === item.y && labelLayoutPool[j].pri < item.pri))) {
        labelLayoutPool[j + 1] = labelLayoutPool[j]
        j--
      }
      labelLayoutPool[j + 1] = item
    }
    for (let i = 0; i < activeLabelCount; i++) {
      const cur = labelLayoutPool[i]
      for (let j = 0; j < i; j++) {
        const prev = labelLayoutPool[j]
        const dx = Math.abs(cur.x - prev.x)
        const minX = (cur.w + prev.w) * 0.42
        const minY = (cur.h + prev.h) * 0.56
        if (dx < minX && Math.abs(cur.y - prev.y) < minY) {
          cur.y = Math.max(46 + cur.h, prev.y - minY - 2)
        }
      }
      cur.el.style.transform = 'translate(-50%, -100%) translate(' + cur.x.toFixed(1) + 'px,' + cur.y.toFixed(1) + 'px)'
    }
  }

  let lastT = performance.now(), wsSyncTimer = 0
  const forwardVec = new THREE.Vector3(), rightVec = new THREE.Vector3(), upVec = new THREE.Vector3(0, 1, 0)
  const countsCache = { race: 0, metal: 0, tetris: 0, casual: 0, welfare: 0, rank: 0 }
  const playerPosRef = { x: pState.x, z: pState.z }
  const upgradeEnvRef = { daylightMask: 1.0 }

  function tick(now) {
    requestAnimationFrame(tick)
    const dt = Math.min(0.05, Math.max(0.001, (now - lastT) * 0.001))
    lastT = now
    if (api.getCurrentTab() !== 'island') return
    const t = now * 0.001
    skyUniforms.uTime.value = t

    // 日／黃昏／夜連續插值更新
    if (timeState.t < 1) {
      timeState.t = Math.min(1, timeState.t + dt / Math.max(0.1, timeState.dur))
      const u = timeState.t
      const eased = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2
      timeState.pos = timeState.fromPos + (timeState.toPos - timeState.fromPos) * eased
      applyAtmosphereAtPos(timeState.pos)
      const normStep = ((timeState.targetStep % 3) + 3) % 3
      if (timeState.t >= 1) timeState.targetStep = timeState.fromPos = timeState.toPos = normStep
      if (timeState.t >= 1) timeState.pos = normStep
    }

    // 攝影機阻尼軌道與橋上第一人稱垂釣平滑運鏡
    const damp = 1 - Math.exp(-dt * 8.5)
    orbit.theta += (orbit.targetTheta - orbit.theta) * damp
    orbit.phi += (orbit.targetPhi - orbit.phi) * damp
    orbit.dist += (orbit.targetDist - orbit.dist) * damp
    orbit.focusX += (orbit.targetFocusX - orbit.focusX) * damp
    orbit.focusZ += (orbit.targetFocusZ - orbit.focusZ) * damp
    // 拉近時焦點移向玩家，否則站在島緣時近景只看得到廣場
    const nearK = Math.max(0, Math.min(1, (18 - orbit.dist) / 8))
    const viewX = lerpNum(orbit.focusX, pState.x, nearK), viewZ = lerpNum(orbit.focusZ, pState.z, nearK)
    const orbPosX = viewX + Math.sin(orbit.theta) * Math.cos(orbit.phi) * orbit.dist
    const orbPosY = Math.sin(orbit.phi) * orbit.dist + 1.8
    const orbPosZ = viewZ + Math.cos(orbit.theta) * Math.cos(orbit.phi) * orbit.dist
    camera.position.set(orbPosX, orbPosY, orbPosZ)
    camera.lookAt(viewX, 1.35, viewZ)

    const targetBlend = fishCam.active ? 1.0 : 0.0
    fishCam.blend += (targetBlend - fishCam.blend) * (1 - Math.exp(-dt * 5.2))
    if (fishCam.blend > 0.002) {
      const sd = FISH_SIDES[fishCam.side]
      const wantYaw = sd.baseYaw + fishCam.aimYaw
      const wantPitch = sd.basePitch + fishCam.aimPitch
      const fTurn = stepCritterAngle(fishCam.curYaw, wantYaw, 6.5 * dt)
      fishCam.curYaw = fTurn.rot
      const effPitch = fishCam.viewMode === 'ots' ? (wantPitch - 0.10) : wantPitch
      fishCam.curPitch += (effPitch - fishCam.curPitch) * (1 - Math.exp(-dt * 8.0))
      const fpX = sd.eyeX + (fishCam.viewMode === 'ots' ? Math.sin(fishCam.curYaw) * 1.9 : 0)
      const fpY = sd.eyeY + (fishCam.viewMode === 'ots' ? 0.58 : 0)
      const fpZ = sd.eyeZ + (fishCam.viewMode === 'ots' ? Math.cos(fishCam.curYaw) * 1.9 : 0)
      const orbQuat = camera.quaternion.clone()
      const fpCamEuler = new THREE.Euler(fishCam.curPitch, fishCam.curYaw, 0, 'YXZ')
      const fpQuat = new THREE.Quaternion().setFromEuler(fpCamEuler)
      const easeB = fishCam.blend * fishCam.blend * (3 - 2 * fishCam.blend)
      camera.position.set(lerpNum(orbPosX, fpX, easeB), lerpNum(orbPosY, fpY, easeB), lerpNum(orbPosZ, fpZ, easeB))
      camera.quaternion.copy(orbQuat).slerp(fpQuat, easeB)
      const wantFov = lerpNum(34, 46, easeB)
      const wantNear = lerpNum(0.20, 0.06, easeB)
      if (Math.abs(camera.fov - wantFov) > 0.05 || Math.abs(camera.near - wantNear) > 0.002) {
        camera.fov = wantFov; camera.near = wantNear; camera.updateProjectionMatrix()
      }
      player.group.visible = !(fishCam.viewMode === 'fp' && fishCam.blend > 0.68)
    } else if (!fishCam.active) {
      player.group.visible = true
      if (Math.abs(camera.fov - 34) > 0.05 || Math.abs(camera.near - 0.20) > 0.002) {
        camera.fov = 34; camera.near = 0.20; camera.updateProjectionMatrix()
      }
    }

    // 玩家移動、跳躍擠壓與腳步塵煙
    const prevPlayerX = pState.x, prevPlayerZ = pState.z
    let moving = false
    const ix = fishCam.active ? 0 : (keys.d - keys.a), iz = fishCam.active ? 0 : (keys.s - keys.w)
    if (ix !== 0 || iz !== 0) {
      pState.target = null
      pState.via = null
      pState.waypoints = []
      pState.chaseCritter = null
      camera.getWorldDirection(forwardVec); forwardVec.y = 0; forwardVec.normalize()
      rightVec.crossVectors(forwardVec, upVec).normalize()
      const mx = forwardVec.x * (-iz) + rightVec.x * ix, mz = forwardVec.z * (-iz) + rightVec.z * ix
      const ml = Math.hypot(mx, mz) || 1
      const nx = pState.x + (mx / ml) * 5.0 * dt, nz = pState.z + (mz / ml) * 5.0 * dt
      const safe = resolveWalkStep(pState.x, pState.z, nx, nz, 0.24, false)
      pState.x = safe.x; pState.z = safe.z
      pState.rot = Math.atan2(mx, mz); moving = true
    } else if (pState.chaseCritter && heldCritter !== pState.chaseCritter) {
      const cc = pState.chaseCritter
      const dx = cc.x - pState.x, dz = cc.z - pState.z, d = Math.hypot(dx, dz)
      if (d <= 1.45) {
        catchCritter(cc)
      } else {
        const step = Math.min(d, 5.2 * dt)
        const safe = resolveWalkStep(pState.x, pState.z, pState.x + (dx / d) * step, pState.z + (dz / d) * step, 0.24, true)
        pState.x = safe.x; pState.z = safe.z
        pState.rot = Math.atan2(dx, dz)
        moving = true
      }
    } else if (pState.via || pState.target) {
      const dest = pState.via || pState.target
      const dx = dest.x - pState.x, dz = dest.z - pState.z, d = Math.hypot(dx, dz)
      const reachR = pState.via ? 0.22 : 0.34
      if (d < reachR) {
        if (pState.via) {
          pState.via = (pState.waypoints && pState.waypoints.length) ? pState.waypoints.shift() : null
        } else {
          const enter = pState.target.enterLm
          const buyFeed = pState.target.buyFeedOnArrive
          pState.target = null
          pState.waypoints = []
          if (buyFeed && Math.hypot(pState.x - FEED_STAND_X, pState.z - FEED_STAND_Z) <= FEED_STAND_R + 0.8) {
            buyFeedPack()
          } else if (enter && Math.hypot(pState.x - enter.x, pState.z - enter.z) <= enter.radius + 0.8) {
            showBubble(player, enter.name + '！', 1800)
            playChime(659.25, 0.12, 'sine', 0.05)
          }
        }
      } else {
        const step = Math.min(d, 5.4 * dt)
        const nx = pState.x + (dx / d) * step, nz = pState.z + (dz / d) * step
        const safe = resolveWalkStep(pState.x, pState.z, nx, nz, 0.24, true)
        const moved = Math.hypot(safe.x - pState.x, safe.z - pState.z)
        pState.x = safe.x; pState.z = safe.z
        pState.rot = Math.atan2(dx, dz)
        const minProgress = Math.min(0.0015, step * 0.08)
        if (moved <= minProgress) {
          pState.stuckT = (pState.stuckT || 0) + dt
          if (pState.stuckT > 0.04) {
            const tx = -dz / d, tz = dx / d
            const alt = resolveWalkStep(pState.x, pState.z, pState.x + (dx / d) * step * 0.6 + tx * step * 0.8, pState.z + (dz / d) * step * 0.6 + tz * step * 0.8, 0.24, true)
            if (Math.hypot(alt.x - pState.x, alt.z - pState.z) > minProgress) {
              pState.x = alt.x; pState.z = alt.z
            }
          }
          moving = pState.stuckT < 0.35
          if (!moving) { pState.via = null; pState.waypoints = []; pState.target = null; pState.stuckT = 0 }
        } else {
          pState.stuckT = 0
          moving = true
        }
      }
    }
    // 玩家自行跨島行走時，鏡頭焦點柔和跟隨所在島嶼
    if (moving && typeof getRegionId === 'function' && !fishCam.active) {
      const reg = getRegionId(pState.x, pState.z)
      if (reg === 'main') {
        orbit.targetFocusX = 0; orbit.targetFocusZ = 0.25
      } else if (reg === 'bridge') {
        orbit.targetFocusX = pState.x; orbit.targetFocusZ = pState.z
      } else {
        const satNow = SATELLITE_ISLANDS.find((s) => s.id === reg)
        if (satNow) { orbit.targetFocusX = satNow.cx; orbit.targetFocusZ = satNow.cz }
      }
    }

    if (fishChumTimer > 0) fishChumTimer = Math.max(0, fishChumTimer - dt)
    if (chickenFeedBonusCd > 0) chickenFeedBonusCd = Math.max(0, chickenFeedBonusCd - dt)
    if (fishFeedBonusCd > 0) fishFeedBonusCd = Math.max(0, fishFeedBonusCd - dt)
    if (feedStandCtrl && feedStandCtrl.animate) feedStandCtrl.animate(t, dt)
    for (let i = chickenFeedPatches.length - 1; i >= 0; i--) {
      const fp = chickenFeedPatches[i]
      fp.life -= dt
      if (fp.life < 1.2) {
        const sc = Math.max(0.01, fp.life / 1.2)
        for (let j = 0; j < fp.pellets.length; j++) fp.pellets[j].scale.setScalar(sc)
      }
      if (fp.life <= 0) {
        for (let j = 0; j < fp.pellets.length; j++) scene.remove(fp.pellets[j])
        chickenFeedPatches.splice(i, 1)
      }
    }
    for (let i = fishFeedPatches.length - 1; i >= 0; i--) {
      const fp = fishFeedPatches[i]
      fp.life -= dt
      const sc = fp.life < 1.2 ? Math.max(0.01, fp.life / 1.2) : 1.0
      for (let j = 0; j < fp.pellets.length; j++) {
        const pl = fp.pellets[j]
        const pw = pondCtrl.sampleWave ? pondCtrl.sampleWave(pl.x, pl.z) : { h: 0 }
        pl.mesh.position.y = 0.76 + pw.h * 0.08 + Math.sin(t * 4.0 + pl.phase) * 0.015
        pl.mesh.scale.setScalar(sc)
      }
      if (fp.life <= 0) {
        for (let j = 0; j < fp.pellets.length; j++) scene.remove(fp.pellets[j].mesh)
        fishFeedPatches.splice(i, 1)
      }
    }

    const playerMovedDist = Math.hypot(pState.x - prevPlayerX, pState.z - prevPlayerZ)
    const groundY = heightAt(pState.x, pState.z), wasAir = pState.y > groundY + 0.05
    const grav = heldCritter && heldCritter.kind === 'rooster' && pState.vy < 0 ? 5.8 : 16.5
    pState.vy -= grav * dt; pState.y += pState.vy * dt
    if (pState.y <= groundY) {
      pState.y = groundY; pState.vy = 0
      if (wasAir) {
        pState.squash = 0.78
        spawnDustPuff(pState.x, groundY, pState.z, 6)
        ripple.position.set(pState.x, groundY + 0.08, pState.z); ripple.visible = true; rippleAge = 0.15
      }
    }
    pState.squash += (1.0 - pState.squash) * (1 - Math.exp(-dt * 12))
    pState.walkPhase = moving ? pState.walkPhase + dt * 13 : 0
    if (moving && pState.y <= groundY + 0.08) {
      pState.dustTimer -= dt
      if (pState.dustTimer <= 0) {
        pState.dustTimer = 0.24
        spawnDustPuff(pState.x, groundY, pState.z, 2)
      }
      pState.stepDistAcc = (pState.stepDistAcc || 0) + playerMovedDist
      if (pState.stepDistAcc >= 0.48) {
        pState.stepDistAcc = 0
        spawnFootprint(pState.x, pState.z, pState.rot, pState.stepSide || 1, 'boot', 1.0)
        pState.stepSide = -(pState.stepSide || 1)
      }
    }
    if (player.waveTimer > 0) player.waveTimer = Math.max(0, player.waveTimer - dt)
    player.group.position.set(pState.x, pState.y, pState.z)
    player.group.rotation.y = pState.rot
    player.bodyRig.position.y = moving ? Math.abs(Math.sin(pState.walkPhase)) * 0.14 : (player.waveTimer > 0 ? Math.abs(Math.sin(player.waveTimer * 14)) * 0.18 : 0)
    const sy = pState.squash + (moving ? Math.sin(pState.walkPhase * 2) * 0.04 : 0)
    const sxz = 1.0 / Math.sqrt(Math.max(0.5, sy))
    player.bodyRig.scale.set(1.22 * sxz, 1.22 * sy, 1.22 * sxz)
    player.legL.position.z = moving ? Math.sin(pState.walkPhase) * 0.14 : 0.04
    player.legR.position.z = moving ? -Math.sin(pState.walkPhase) * 0.14 : 0.04
    player.armL.rotation.x = heldCritter ? -2.65 : (moving ? Math.sin(pState.walkPhase) * 0.65 : 0)
    player.armR.rotation.x = heldCritter ? -2.65 : (player.waveTimer > 0 ? (-2.2 + Math.sin(t * 22) * 0.45) : (moving ? -Math.sin(pState.walkPhase) * 0.65 : 0))

    wsSyncTimer -= dt
    if (moving && wsSyncTimer <= 0 && api.isWsOpen && api.isWsOpen()) {
      wsSyncTimer = 0.25
      api.sendWs('island/sync', { x: Number(pState.x.toFixed(2)), z: Number(pState.z.toFixed(2)), rot: Number(pState.rot.toFixed(2)) })
    }
    if (ripple.visible) {
      rippleAge += dt
      const s = 0.6 + rippleAge * 2.2
      ripple.scale.set(s, s, s)
      ripple.material.opacity = Math.max(0, 0.9 - rippleAge * 1.4)
      if (rippleAge > 0.65) ripple.visible = false
    }

    // 星幣磁吸收集（< 1.6m 自動飛向玩家）
    for (let i = coins.length - 1; i >= 0; i--) {
      const c = coins[i]
      c.mesh.rotation.y = t * 2.6 + c.phase
      const dist = Math.hypot(pState.x - c.x, pState.z - c.z)
      if (c.magnet === 0 && dist < 1.6) {
        c.magnet = 0.001
        c.sx = c.mesh.position.x; c.sy = c.mesh.position.y; c.sz = c.mesh.position.z
      }
      if (c.magnet > 0) {
        c.magnet += dt / 0.18
        const u = Math.min(1, c.magnet)
        const e = u * u
        c.mesh.position.set(lerpNum(c.sx, pState.x, e), lerpNum(c.sy, pState.y + 1.0, e), lerpNum(c.sz, pState.z, e))
        c.mesh.scale.setScalar(1.0 - u * 0.45)
        if (u >= 1) {
          scene.remove(c.mesh); coins.splice(i, 1); save.coins += 5; persistSave()
          spawnBurst(pState.x, pState.y + 1.0, pState.z, '#fde047', 10, 3.2)
          playCoinSfx(); showBubble(player, '+5 ⭐', 1100)
          setTimeout(() => { if (coins.length < 7) spawnCoin() }, 4000)
        }
      } else {
        c.mesh.position.y = heightAt(c.x, c.z) + 0.85 + Math.sin(t * 3.0 + c.phase) * 0.16
      }
    }

    // 漂流瓶（嚴格從開放水域口袋點隨機出現，隨真實淺水波起伏傾斜，絕不穿模木橋或荷葉）
    if (!bottleGroup.visible) {
      bottleTimer -= dt
      if (bottleTimer <= 0) {
        const bp = BOTTLE_POCKETS[Math.floor(Math.random() * BOTTLE_POCKETS.length)]
        bottlePos.x = bp[0]
        bottlePos.z = bp[1]
        bottleGroup.position.set(bottlePos.x, 0.78, bottlePos.z)
        bottleGroup.visible = true
      }
    } else {
      const bw = pondCtrl.sampleWave ? pondCtrl.sampleWave(bottlePos.x, bottlePos.z) : { h: 0, dx: 0, dz: 0 }
      bottleGroup.rotation.y = t * 1.4
      bottleGroup.rotation.z = 0.42 - bw.dx * 0.45
      bottleGroup.rotation.x = bw.dz * 0.45
      bottleGroup.position.y = 0.76 + bw.h * 0.09 + Math.sin(t * 2.8) * 0.03
      bottleRing.scale.setScalar(1.0 + Math.sin(t * 3.5) * 0.15)
      if (Math.hypot(pState.x - bottlePos.x, pState.z - bottlePos.z) < 2.35) collectBottle()
    }
    for (let i = bottlePopScrolls.length - 1; i >= 0; i--) {
      const bs = bottlePopScrolls[i]
      bs.age += dt
      bs.mesh.position.y += dt * 1.8
      bs.mesh.rotation.y += dt * 6.0
      bs.mesh.scale.setScalar(Math.max(0.01, 1.0 - bs.age * 1.2))
      if (bs.age >= 0.8) { scene.remove(bs.mesh); bottlePopScrolls.splice(i, 1) }
    }

    // ── 第一人稱釣魚 6 階段狀態機（aim -> cast -> lure -> nibble -> bite -> reel -> showcase）──
    const fList = pondCtrl.pondFishList || []
    const showRod = fishCam.active && fishCam.blend > 0.25
    fpRodRoot.visible = showRod
    if (showRod) {
      if (fishCam.viewMode === 'fp') {
        fpRodRoot.position.copy(camera.position)
        fpRodRoot.quaternion.copy(camera.quaternion)
      } else {
        fpRodRoot.position.set(pState.x, pState.y + 1.15, pState.z)
        fpRodRoot.quaternion.setFromEuler(new THREE.Euler(0, fishCam.curYaw, 0, 'YXZ'))
      }
      fishState.castBend = Math.max(0, fishState.castBend - dt * 1.9)
      fishState.biteTwitch = Math.max(0, fishState.biteTwitch - dt * 2.8)
      const bendTotal = (fishState.mode === 'reel' ? (0.14 + fishState.tension * 0.62) : 0.03) +
        fishState.castBend * 0.42 +
        Math.sin(t * 24) * fishState.biteTwitch * 0.14 +
        (fishState.mode === 'reel' && fishState.burst ? Math.sin(t * 32) * 0.06 : 0)
      for (let i = 0; i < rodSegs.length; i++) {
        const w = (i + 1) / rodSegs.length
        rodSegs[i].rotation.x = -bendTotal * (0.08 + w * 0.26)
        rodSegs[i].rotation.z = fishState.mode === 'reel' ? fishState.pullSide * w * 0.09 : 0
      }
      if (fishState.mode === 'reel' && fishState.reelingHold) {
        reelCrankPivot.rotation.x += dt * 14.0
        fishState.reelSfxT -= dt
        if (fishState.reelSfxT <= 0) {
          fishState.reelSfxT = 0.11
          playChime(740 + fishState.tension * 260, 0.035, 'triangle', 0.025)
        }
      }
    }

    const tipWorld = new THREE.Vector3()
    rodTipNode.getWorldPosition(tipWorld)

    if (fishState.mode === 'aim' && fishCam.active) {
      let nearFish = false
      for (let i = 0; i < fList.length; i++) {
        if (Math.hypot(fList[i].x - fishState.aimX, fList[i].z - fishState.aimZ) <= 0.95) { nearFish = true; break }
      }
      if (nearFish !== fishState.aimHasFish) { fishState.aimHasFish = nearFish; syncFishHud() }
      aimRingGroup.visible = fishCam.blend > 0.35
      aimRingGroup.position.set(fishState.aimX, 0.785, fishState.aimZ)
      const pulse = 1.0 + Math.sin(t * (nearFish ? 7.5 : 3.2)) * (nearFish ? 0.14 : 0.06)
      aimRingGroup.scale.setScalar(pulse)
      aimRingMat.color.set(nearFish ? '#facc15' : '#7dd3fc')
      bobberGroup.visible = showRod
      bobberGroup.scale.setScalar(0.36)
      bobberGroup.position.set(tipWorld.x + Math.sin(t * 2.2) * 0.015, tipWorld.y - 0.22, tipWorld.z)
    } else if (fishState.mode === 'cast') {
      bobberGroup.scale.setScalar(1.0)
      fishState.castT = Math.min(1, fishState.castT + dt / 0.45)
      const u = fishState.castT
      bobberGroup.position.set(
        lerpNum(fishState.castFromX, fishState.aimX, u),
        lerpNum(fishState.castFromY, 0.79, u) + Math.sin(u * Math.PI) * 1.45,
        lerpNum(fishState.castFromZ, fishState.aimZ, u)
      )
      if (u >= 1) {
        fishState.mode = 'lure'
        fishState.timer = 1.6
        fishState.rippleTimer = 0.25
        pondCtrl.emitRipple(fishState.aimX, fishState.aimZ, '#e0f2fe')
        playSplashSfx()
        let bestF = null, bestD = 99
        for (let i = 0; i < fList.length; i++) {
          const d = Math.hypot(fList[i].x - fishState.aimX, fList[i].z - fishState.aimZ)
          if (d < bestD) { bestD = d; bestF = fList[i] }
        }
        if (bestF) { bestF.controlled = true; fishState.targetFish = bestF }
        syncFishHud()
      }
    } else if (fishState.mode === 'lure') {
      const bw = pondCtrl.sampleWave ? pondCtrl.sampleWave(fishState.aimX, fishState.aimZ) : { h: 0 }
      bobberGroup.position.set(fishState.aimX, 0.79 + bw.h * 0.09 + Math.sin(t * 3.0) * 0.025, fishState.aimZ)
      fishState.rippleTimer -= dt
      if (fishState.rippleTimer <= 0) { fishState.rippleTimer = 0.9; pondCtrl.emitRipple(fishState.aimX, fishState.aimZ, '#bae6fd') }
      const tf = fishState.targetFish
      if (tf) {
        const dx = fishState.aimX - tf.x, dz = fishState.aimZ - tf.z, d = Math.hypot(dx, dz)
        if (d > 0.36) {
          const lureSpd = fishChumTimer > 0 ? 2.15 : 1.15
          tf.rot = stepCritterAngle(tf.rot, Math.atan2(dx, dz), 4.8 * dt).rot
          tf.x += (dx / d) * lureSpd * dt; tf.z += (dz / d) * lureSpd * dt
          tf.group.position.set(tf.x, 0.59, tf.z); tf.group.rotation.y = tf.rot
          tf.tailPivot.rotation.y = Math.sin(t * (fishChumTimer > 0 ? 20 : 14)) * 0.50
        } else {
          fishState.mode = 'nibble'
          fishState.nibbleLeft = fishChumTimer > 0 ? 1 : (1 + Math.floor(Math.random() * 2))
          fishState.timer = fishChumTimer > 0 ? 0.45 : 0.80
          syncFishHud()
        }
      } else {
        fishState.timer -= dt * (fishChumTimer > 0 ? 2.0 : 1.0)
        if (fishState.timer <= 0) { fishState.mode = 'bite'; fishState.biteWindow = 1.45; syncFishHud() }
      }
    } else if (fishState.mode === 'nibble') {
      fishState.timer -= dt
      const dip = fishState.timer > 0.52 ? -0.055 : 0
      bobberGroup.position.set(fishState.aimX, 0.79 + dip + Math.sin(t * 12) * 0.015, fishState.aimZ)
      if (fishState.targetFish) {
        const tf = fishState.targetFish
        tf.group.position.set(fishState.aimX + Math.cos(t * 4) * 0.30, 0.61, fishState.aimZ + Math.sin(t * 4) * 0.30)
        tf.group.rotation.y = -t * 4
        tf.tailPivot.rotation.y = Math.sin(t * 16) * 0.48
      }
      if (fishState.timer <= 0) {
        if (fishState.nibbleLeft > 0) {
          fishState.nibbleLeft--
          fishState.timer = 0.85
          pondCtrl.emitRipple(fishState.aimX, fishState.aimZ, '#bae6fd')
          playChime(360, 0.07, 'sine', 0.05)
        } else {
          fishState.mode = 'bite'
          fishState.biteWindow = 1.45
          fishState.rippleTimer = 0
          fishState.biteTwitch = 0.75
          playChime(880, 0.14, 'square', 0.06)
          setTimeout(() => playChime(1174, 0.16, 'triangle', 0.06), 70)
          spawnBurst(fishState.aimX, 0.92, fishState.aimZ, '#e0f2fe', 10, 2.8)
          pondCtrl.emitRipple(fishState.aimX, fishState.aimZ, '#fde047')
          syncFishHud()
        }
      }
    } else if (fishState.mode === 'bite') {
      fishState.biteWindow -= dt
      fishState.rippleTimer -= dt
      bobberGroup.position.set(fishState.aimX, 0.62 + Math.sin(t * 28) * 0.05, fishState.aimZ)
      if (fishState.rippleTimer <= 0) { fishState.rippleTimer = 0.24; pondCtrl.emitRipple(fishState.aimX, fishState.aimZ, '#fde047') }
      if (fishState.biteWindow <= 0) {
        api.toast('💨 魚兒脫鉤溜走了，再拋一竿吧！')
        resetFishingToAim()
      }
    } else if (fishState.mode === 'reel') {
      const tf = fishState.targetFish
      const pull = tf ? tf.pull : 0.9
      fishState.burstTimer -= dt
      if (fishState.burstTimer <= 0) {
        fishState.burst = !fishState.burst
        fishState.burstTimer = fishState.burst ? (0.72 + Math.random() * 0.42) : (0.95 + Math.random() * 0.55)
        if (fishState.burst) playChime(240, 0.12, 'sawtooth', 0.03)
      }
      if (fishState.reelingHold) {
        fishState.tension += (0.38 + pull * (fishState.burst ? 0.62 : 0.16)) * dt
        const sweet = fishState.tension > 0.20 && fishState.tension < 0.85 ? 1.15 : 0.75
        fishState.progress += (0.30 / Math.sqrt(Math.max(0.4, pull))) * sweet * dt
      } else {
        fishState.tension = Math.max(0.05, fishState.tension - 0.66 * dt)
        fishState.progress = Math.max(0, fishState.progress - (fishState.burst ? 0.08 : 0.04) * dt)
      }
      fishState.tension = Math.min(1.0, fishState.tension)
      if (fishState.tension >= 0.99) fishState.overTensionT += dt
      else fishState.overTensionT = Math.max(0, fishState.overTensionT - dt * 1.5)

      const sd = FISH_SIDES[fishCam.side]
      const thrash = Math.sin(t * (fishState.burst ? 16 : 6)) * (fishState.burst ? 0.48 : 0.18)
      fishState.pullSide = thrash
      const pullU = Math.max(0, Math.min(1, fishState.progress))
      const fx = lerpNum(fishState.aimX, sd.eyeX + (fishCam.side === 'west' ? -0.65 : 0.65), pullU * 0.82)
      const fz = lerpNum(fishState.aimZ, sd.eyeZ, pullU * 0.70) + thrash
      bobberGroup.position.set(fx, 0.74 + Math.sin(t * 18) * 0.04, fz)
      if (tf) {
        tf.x = fx; tf.z = fz
        tf.group.position.set(fx, 0.62 + Math.sin(t * 14) * 0.03, fz)
        tf.group.rotation.y = Math.atan2(sd.eyeX - fx, sd.eyeZ - fz) + thrash * 0.6
        tf.tailPivot.rotation.y = Math.sin(t * (fishState.burst ? 28 : 16)) * 0.65
      }
      fishState.rippleTimer -= dt
      if (fishState.rippleTimer <= 0) {
        fishState.rippleTimer = fishState.burst ? 0.14 : 0.30
        pondCtrl.emitRipple(fx, fz, fishState.burst ? '#fde047' : '#e0f2fe')
      }
      const tPct = Math.round(fishState.tension * 100)
      const pPct = Math.round(Math.min(1, fishState.progress) * 100)
      if (fhStateEl) {
        fhStateEl.textContent = fishState.burst ? '💢 魚兒暴衝 — 快放開洩力！' : '🐟 順游中 — 按住收線！'
        fhStateEl.classList.toggle('burst', fishState.burst)
      }
      if (fhTensionEl) { fhTensionEl.style.width = tPct + '%'; fhTensionEl.classList.toggle('danger', fishState.tension > 0.80) }
      if (fhTnumEl) fhTnumEl.textContent = tPct + '%'
      if (fhProgressEl) fhProgressEl.style.width = pPct + '%'
      if (fhPnumEl) fhPnumEl.textContent = pPct + '%'

      if (fishState.overTensionT >= 0.32) {
        api.toast('💥 斷線了！魚暴衝時記得放開洩力喔')
        playChime(180, 0.20, 'sawtooth', 0.06)
        resetFishingToAim()
      } else if (fishState.progress <= 0.01) {
        api.toast('💨 脫鉤了，再試一次吧！')
        resetFishingToAim()
      } else if (fishState.progress >= 1.0) {
        const loot = tf ? { tier: tf.tier, species: tf.species, name: tf.name, coins: tf.coins, col: tf.col, stripe: tf.stripe, scale: tf.scale } : FISH_LOOT[0]
        const cm = Math.round(26 + loot.scale * 22 + Math.random() * 14)
        if (!Array.isArray(save.caughtFish)) save.caughtFish = []
        save.caughtFish.push({ species: loot.species, name: loot.name, cm, at: Date.now() })
        if (save.caughtFish.length > 30) save.caughtFish.shift()
        save.coins += loot.coins; save.fish += 1; persistSave()
        spawnBurst(fx, 1.15, fz, '#fde047', 16, 4.0)
        pondCtrl.emitRipple(fx, fz, '#fde047')
        playFanfareSfx()
        if (tf) respawnFishRandomly(tf)
        fishState.targetFish = null
        fishState.reelingHold = false
        fishState.mode = 'showcase'
        fishState.showcaseT = 0
        bobberGroup.visible = false
        rebuildTrophyPreview(loot)
        trophyPreviewGroup.visible = true
        if (fhCatchT) fhCatchT.textContent = loot.name
        if (fhCatchS) fhCatchS.textContent = '體長 ' + cm + ' cm・+' + loot.coins + ' ⭐'
        islandEvents.emit('fish:catch', { loot, cm })
        syncFishHud()
      }
    } else if (fishState.mode === 'showcase') {
      fishState.showcaseT += dt
      const fwd = new THREE.Vector3(-0.14, 0.14, -1.42).applyQuaternion(camera.quaternion)
      trophyPreviewGroup.position.copy(camera.position).add(fwd)
      trophyPreviewGroup.quaternion.copy(camera.quaternion)
      trophyPreviewGroup.rotateY(Math.PI * 0.5 + Math.sin(t * 2.2) * 0.32)
      trophyPreviewGroup.rotateZ(Math.sin(t * 1.8) * 0.08)
      const pop = fishState.showcaseT < 0.35 ? easeOutBack(fishState.showcaseT / 0.35) : 1.0
      trophyPreviewGroup.scale.setScalar(Math.max(0.05, pop * 0.76))
      if (fishState.trophyRefs) {
        fishState.trophyRefs.tailPivot.rotation.y = Math.sin(t * 7.5) * 0.32
        if (fishState.trophyRefs.finLPivot && fishState.trophyRefs.finRPivot) {
          const ff = Math.sin(t * 5.8) * 0.25
          fishState.trophyRefs.finLPivot.rotation.y = ff
          fishState.trophyRefs.finRPivot.rotation.y = -ff
        }
      }
    }

    // 更新 20 點懸鏈線釣線
    const showLine = showRod && bobberGroup.visible && (fishState.mode === 'aim' || fishState.mode === 'cast' || fishState.mode === 'lure' || fishState.mode === 'nibble' || fishState.mode === 'bite' || fishState.mode === 'reel')
    fishLineMesh.visible = showLine
    if (showLine) {
      const bPos = bobberGroup.position
      const sag = fishState.mode === 'reel' ? Math.max(0.01, (1.0 - fishState.tension) * 0.18) : (fishState.mode === 'bite' ? 0.04 : fishState.mode === 'aim' ? 0.02 : 0.28)
      for (let i = 0; i < LINE_PTS; i++) {
        const u = i / (LINE_PTS - 1)
        const lx = lerpNum(tipWorld.x, bPos.x, u)
        const lz = lerpNum(tipWorld.z, bPos.z, u)
        const ly = lerpNum(tipWorld.y, bPos.y + 0.08, u) - Math.sin(u * Math.PI) * sag
        linePosArr[i * 3] = lx; linePosArr[i * 3 + 1] = ly; linePosArr[i * 3 + 2] = lz
      }
      fishLineGeo.attributes.position.needsUpdate = true
    }

    for (let i = leapingLoots.length - 1; i >= 0; i--) {
      const lf = leapingLoots[i]
      lf.t += dt / lf.dur
      const u = Math.min(1, lf.t)
      lf.group.position.set(
        lerpNum(lf.sx, lf.tx, u),
        0.85 + Math.sin(u * Math.PI) * 2.2,
        lerpNum(lf.sz, lf.tz, u)
      )
      lf.group.rotation.z = (0.5 - u) * 1.4
      lf.group.rotation.y = Math.atan2(lf.tx - lf.sx, lf.tz - lf.sz) + Math.PI * 0.5
      if (u >= 1) { scene.remove(lf.group); leapingLoots.splice(i, 1) }
    }

    // 空投降落傘補給箱
    for (let i = airdropCrates.length - 1; i >= 0; i--) {
      const ac = airdropCrates[i]
      ac.t += dt / ac.dur
      const u = Math.min(1, ac.t)
      const ease = 1 - Math.pow(1 - u, 2)
      ac.group.position.set(
        lerpNum(ac.sx, ac.tx, ease),
        lerpNum(ac.sy, ac.ty, u * u * 0.4 + u * 0.6),
        lerpNum(ac.sz, ac.tz, ease)
      )
      ac.group.rotation.z = Math.sin(t * 7.0 + i) * 0.14 * (1 - u)
      if (u >= 1) {
        scene.remove(ac.group)
        airdropCrates.splice(i, 1)
        spawnDustPuff(ac.tx, ac.ty, ac.tz, 8)
        spawnBurst(ac.tx, ac.ty + 0.3, ac.tz, '#fde047', 12, 3.6)
        const baseAng = Math.random() * Math.PI * 2
        for (let k = 0; k < 3; k++) {
          const ang = baseAng + (k / 3) * Math.PI * 2 + (Math.random() - 0.5) * 0.45
          const rad = 0.72 + Math.random() * 0.45
          const cx = ac.tx + Math.cos(ang) * rad
          const cz = ac.tz + Math.sin(ang) * rad
          if (isWalkable(cx, cz) && pondSignedDist(cx, cz) > 0.45) spawnCoin(cx, cz)
          else spawnCoin(ac.tx, ac.tz)
        }
        playCoinSfx()
        islandEvents.emit('airdrop:land', { x: ac.tx, z: ac.tz, coins: 3 })
      }
    }

    // NPC 與連線玩家步態動畫（含卡死脫困、彼此防推擠與避開玩家）
    for (let idx = 0; idx < npcs.length; idx++) {
      const n = npcs[idx]
      if (n.hopPhase > 0) n.hopPhase = Math.max(0, n.hopPhase - dt * 2.2)
      const hopY = n.hopPhase > 0 ? Math.sin(n.hopPhase * Math.PI) * 0.42 : 0
      if (n.wait > 0) {
        n.wait -= dt
        n.av.bodyRig.position.y = hopY
        n.av.legL.position.z = 0.04; n.av.legR.position.z = 0.04
        n.av.armL.rotation.x = 0; n.av.armR.rotation.x = 0
      } else {
        n.legTimer = (n.legTimer || 0) + dt
        const dx = n.tx - n.x, dz = n.tz - n.z, d = Math.hypot(dx, dz)
        if (d < 0.35 || n.stuckTimer > 0.55 || n.legTimer > 6.5) {
          n.stuckTimer = 0
          n.legTimer = 0
          n.wait = 1.2 + Math.random() * 2.2
          pickNpcWaypoint(idx)
        } else {
          const step = 1.35 * dt
          const px = n.x, pz = n.z
          const safe = resolveWalkStep(n.x, n.z, n.x + (dx / d) * step, n.z + (dz / d) * step, 0.24, true)
          const moved = Math.hypot(safe.x - px, safe.z - pz)
          n.x = safe.x; n.z = safe.z
          n.stepDistAcc = (n.stepDistAcc || 0) + moved
          if (n.stepDistAcc >= 0.50) {
            n.stepDistAcc = 0
            spawnFootprint(n.x, n.z, n.av.group.rotation.y, n.stepSide || 1, 'boot', 0.94)
            n.stepSide = -(n.stepSide || 1)
          }
          if (moved < 0.35 * dt) n.stuckTimer = (n.stuckTimer || 0) + dt
          else n.stuckTimer = 0
          n.av.group.rotation.y = Math.atan2(dx, dz)
          const wp = t * 9 + idx
          n.av.bodyRig.position.y = Math.abs(Math.sin(wp)) * 0.10 + hopY
          n.av.legL.position.z = Math.sin(wp) * 0.10; n.av.legR.position.z = -Math.sin(wp) * 0.10
          n.av.armL.rotation.x = Math.sin(wp) * 0.5; n.av.armR.rotation.x = -Math.sin(wp) * 0.5
        }
      }
    }
    // NPC 彼此防擠推離（雙輪鬆弛、最小間距 1.85m）與避開玩家
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < npcs.length; i++) {
        for (let j = i + 1; j < npcs.length; j++) {
          const a = npcs[i], b = npcs[j]
          const dx = b.x - a.x, dz = b.z - a.z
          const d = Math.hypot(dx, dz)
          if (d < 1.85) {
            const ux = d > 0.001 ? dx / d : 1, uz = d > 0.001 ? dz / d : 0
            const push = (1.85 - d) * 0.54
            const sa = resolveWalkStep(a.x, a.z, a.x - ux * push, a.z - uz * push, 0.24, false, ISLAND_R - 2.15)
            const sb = resolveWalkStep(b.x, b.z, b.x + ux * push, b.z + uz * push, 0.24, false, ISLAND_R - 2.15)
            a.x = sa.x; a.z = sa.z
            b.x = sb.x; b.z = sb.z
            if (pass === 0 && Math.hypot(a.tx - b.tx, a.tz - b.tz) < 2.5) pickNpcWaypoint(j)
          }
        }
      }
    }
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i]
      const pdx = n.x - pState.x, pdz = n.z - pState.z
      const pd = Math.hypot(pdx, pdz)
      if (pd < 0.90 && n.wait <= 0) {
        const ux = pd > 0.001 ? pdx / pd : 1, uz = pd > 0.001 ? pdz / pd : 0
        const sn = resolveWalkStep(n.x, n.z, n.x + ux * (0.90 - pd), n.z + uz * (0.90 - pd), 0.24, false)
        n.x = sn.x; n.z = sn.z
      }
      n.av.group.position.set(n.x, heightAt(n.x, n.z), n.z)
    }
    for (const [uid, r] of remoteAvatars) {
      if (now - r.lastSeen > 15000 && Date.now() - r.lastSeen > 15000) {
        scene.remove(r.av.group)
        if (r.av.tagEl) r.av.tagEl.remove()
        if (r.av.bubbleEl) r.av.bubbleEl.remove()
        remoteAvatars.delete(uid)
        continue
      }
      const prevX = r.av.group.position.x, prevZ = r.av.group.position.z
      const k = 1 - Math.exp(-dt * 8)
      r.av.group.position.x += (r.tx - prevX) * k
      r.av.group.position.z += (r.tz - prevZ) * k
      const stepDist = Math.hypot(r.av.group.position.x - prevX, r.av.group.position.z - prevZ)
      const isMoving = stepDist > dt * 0.25
      r.av.group.position.y = heightAt(r.av.group.position.x, r.av.group.position.z)
      r.av.group.rotation.y = r.rot
      if (isMoving) {
        r.stepDistAcc = (r.stepDistAcc || 0) + stepDist
        if (r.stepDistAcc >= 0.50) {
          r.stepDistAcc = 0
          spawnFootprint(r.av.group.position.x, r.av.group.position.z, r.rot, r.stepSide || 1, 'boot', 0.94)
          r.stepSide = -(r.stepSide || 1)
        }
        r.walkPhase += dt * 12
        r.av.bodyRig.position.y = Math.abs(Math.sin(r.walkPhase)) * 0.10
        r.av.legL.position.z = Math.sin(r.walkPhase) * 0.11
        r.av.legR.position.z = -Math.sin(r.walkPhase) * 0.11
        r.av.armL.rotation.x = Math.sin(r.walkPhase) * 0.55
        r.av.armR.rotation.x = -Math.sin(r.walkPhase) * 0.55
      } else {
        r.av.bodyRig.position.y = 0
        r.av.legL.position.z = 0.04; r.av.legR.position.z = 0.04
        r.av.armL.rotation.x = 0; r.av.armR.rotation.x = 0
      }
    }

    // ── 農場小動物 AI：母雞帶小雞排排走、追趕驚嚇逃跑、高舉互動與滑翔 ──
    if (critterTossBonusCd > 0) critterTossBonusCd = Math.max(0, critterTossBonusCd - dt)
    if (henEggBonusCd > 0) henEggBonusCd = Math.max(0, henEggBonusCd - dt)
    const henObj = CRITTERS[1]
    for (let i = 0; i < CRITTERS.length; i++) {
      const c = CRITTERS[i]
      if (heldCritter === c) {
        let tossY = 0, spinY = 0
        if (critterTossT > 0) {
          critterTossT = Math.max(0, critterTossT - dt)
          const u = 1.0 - critterTossT / 0.72
          tossY = Math.sin(u * Math.PI) * 2.4
          spinY = u * Math.PI * 2
          if (critterTossT === 0) pState.squash = 0.84
        }
        c.x = pState.x; c.z = pState.z; c.y = pState.y + 1.92 + tossY
        c.group.position.set(c.x, c.y + Math.sin(t * 6.0) * 0.04, c.z)
        c.group.rotation.y = pState.rot + spinY
        if (c.wingL && c.wingR) {
          const fl = Math.sin(t * (c.kind === 'rooster' && pState.vy < -0.1 ? 26 : 16)) * 0.55 + 0.35
          c.wingL.rotation.z = -fl; c.wingR.rotation.z = fl
        }
        c.legL.position.z = Math.sin(t * 14) * 0.08
        c.legR.position.z = -Math.sin(t * 14) * 0.08
        if (c.shellCap) c.shellCap.position.y = 0.58 + Math.sin(t * 10) * 0.03
        continue
      }
      if (c.releaseTimer > 0) {
        c.releaseTimer = Math.max(0, c.releaseTimer - dt)
        const u = 1.0 - c.releaseTimer / 0.35
        c.group.position.set(
          lerpNum(c.releaseFrom.x, c.releaseTo.x, u),
          lerpNum(c.releaseFrom.y, c.releaseTo.y, u) + Math.sin(u * Math.PI) * 1.1,
          lerpNum(c.releaseFrom.z, c.releaseTo.z, u)
        )
        if (c.releaseTimer === 0) spawnDustPuff(c.x, c.y, c.z, 4)
        continue
      }
      if (c.startleCd > 0) c.startleCd = Math.max(0, c.startleCd - dt)
      const distP = Math.hypot(c.x - pState.x, c.z - pState.z)
      if (distP < 1.85 && moving && c.startleCd <= 0) {
        c.startleCd = 3.2
        c.fleeTimer = 1.0
        c.vy = 2.0
        playCritterSfx(c.kind, false)
        showCritterBubble(c, c.kind === 'egg' ? '咔啦！' : c.kind === 'chick' ? '啾啾！' : c.kind === 'hen' ? '咯咯！' : '咕咕！', 1100)
        if (c.kind === 'chick' && henObj && heldCritter !== henObj && henObj.startleCd <= 0) {
          henObj.startleCd = 3.2
          henObj.fleeTimer = 0.85
          showCritterBubble(henObj, '咯咯！別追我家小雞～', 1500)
        }
      }
      let spd = 0, moveX = 0, moveZ = 0, isPeckingFeed = false
      if (c.feedSpot && c.feedEatTimer > 0) {
        c.feedEatTimer -= dt
        const fdx = c.feedSpot.x - c.x, fdz = c.feedSpot.z - c.z, fd = Math.hypot(fdx, fdz)
        if (fd > 0.16) {
          moveX = fdx / fd; moveZ = fdz / fd
          spd = 1.95
        } else {
          isPeckingFeed = true
          c.rot = stepCritterAngle(c.rot, Math.atan2(fdx || 0.01, fdz || 0.01), 6.0 * dt).rot
          if (Math.random() < dt * 0.9) {
            const lines = c.kind === 'chick' ? ['啾啾♪ 好香！', '好好吃喔！'] : c.kind === 'hen' ? ['咯咯！開飯囉～！'] : c.kind === 'rooster' ? ['咕咕！太美味了！'] : ['咔啦！點心！']
            showCritterBubble(c, lines[Math.floor(Math.random() * lines.length)], 1400)
          }
        }
        if (c.feedEatTimer <= 0) c.feedSpot = null
      } else if (c.fleeTimer > 0) {
        c.fleeTimer = Math.max(0, c.fleeTimer - dt)
        let fx = c.x - pState.x, fz = c.z - pState.z, fl = Math.hypot(fx, fz) || 1
        fx /= fl; fz /= fl
        const rad = Math.hypot(c.x, c.z)
        if (rad > 7.0) {
          const inX = -c.x / rad, inZ = -c.z / rad
          const mix = Math.min(0.85, (rad - 7.0) * 0.25)
          fx = fx * (1 - mix) + inX * mix
          fz = fz * (1 - mix) + inZ * mix
          const rl = Math.hypot(fx, fz) || 1
          fx /= rl; fz /= rl
        }
        moveX = fx; moveZ = fz
        spd = c.kind === 'chick' ? 2.30 : c.kind === 'egg' ? 2.20 : 2.50
      } else if (heldCritter && heldCritter.kind === 'chick' && (c.kind === 'chick' || c.kind === 'hen')) {
        const fx = pState.x - c.x, fz = pState.z - c.z, fl = Math.hypot(fx, fz)
        if (fl > 1.7) { moveX = fx / fl; moveZ = fz / fl; spd = 1.95 }
      } else if (c.kind === 'chick' && (c.chickSlot === 0 || c.chickSlot === 1) && henObj && heldCritter !== henObj && Math.hypot(c.x - henObj.x, c.z - henObj.z) > 2.5) {
        const fx = henObj.x - c.x, fz = henObj.z - c.z, fl = Math.hypot(fx, fz) || 1
        moveX = fx / fl; moveZ = fz / fl
        spd = 1.65
      } else if (c.wait > 0) {
        c.wait -= dt
      } else {
        const dx = c.tx - c.x, dz = c.tz - c.z, d = Math.hypot(dx, dz)
        if (d < 0.32 || c.stuckTimer > 0.55) {
          c.stuckTimer = 0
          c.wait = c.kind === 'chick' ? (1.5 + Math.random() * 2.0) : c.kind === 'egg' ? (1.6 + Math.random() * 2.0) : (2.2 + Math.random() * 2.4)
          pickCritterWaypoint(c)
        } else {
          moveX = dx / d; moveZ = dz / d
          spd = c.kind === 'rooster' ? 0.92 : c.kind === 'hen' ? 0.84 : c.kind === 'chick' ? 1.08 : 0.95
        }
      }
      if (c.kind === 'chick') {
        c.peepTimer = (c.peepTimer !== undefined ? c.peepTimer : 6.0) - dt
        if (c.peepTimer <= 0 && spd === 0 && c.fleeTimer <= 0 && c.y <= heightAt(c.x, c.z) + 0.08) {
          c.peepTimer = 12.0 + Math.random() * 6.0
          c.vy = 1.35
          showCritterBubble(c, c.chickSlot === 1 ? '嗶嗶♪' : '啾啾♪', 1100)
        }
      }
      const isPoultry = c.kind === 'chick' || c.kind === 'hen' || c.kind === 'rooster'
      if (spd > 0) {
        const wantRot = Math.atan2(moveX, moveZ)
        const maxTurn = (c.fleeTimer > 0 ? 8.5 : c.kind === 'chick' ? 5.6 : 4.2) * dt
        const turn = stepCritterAngle(c.rot, wantRot, maxTurn)
        c.rot = turn.rot
        c.lookYaw = 0
        const turnFactor = Math.max(0.35, Math.cos(turn.diff))
        const px = c.x, pz = c.z
        const stepSpd = spd * turnFactor
        const safe = resolveWalkStep(c.x, c.z, c.x + Math.sin(c.rot) * stepSpd * dt, c.z + Math.cos(c.rot) * stepSpd * dt, 0.20, true, ISLAND_R - 2.15)
        const moved = Math.hypot(safe.x - px, safe.z - pz)
        c.x = safe.x; c.z = safe.z
        if (c.y <= heightAt(c.x, c.z) + 0.08 && moved > 0.001) {
          c.stepDistAcc = (c.stepDistAcc || 0) + moved
          const stride = c.kind === 'chick' || c.kind === 'egg' ? 0.21 : 0.35
          if (c.stepDistAcc >= stride) {
            c.stepDistAcc = 0
            spawnFootprint(c.x, c.z, c.rot, c.stepSide || 1, c.kind === 'egg' ? 'egg' : 'claw', c.kind === 'chick' ? 0.52 : c.kind === 'egg' ? 0.59 : c.kind === 'rooster' ? 1.10 : 0.98)
            c.stepSide = -(c.stepSide || 1)
          }
        }
        if (moved < 0.22 * dt && c.fleeTimer <= 0) c.stuckTimer += dt
        else c.stuckTimer = 0
        c.walkPhase += dt * (c.fleeTimer > 0 ? 18 : 9.5)
      }
      const cyG = heightAt(c.x, c.z)
      c.vy -= 14.0 * dt
      c.y += c.vy * dt
      if (c.y <= cyG) { c.y = cyG; c.vy = 0 }
      c.group.position.set(c.x, c.y, c.z)
      if (spd > 0) {
        const sL = Math.sin(c.walkPhase)
        c.bodyRig.position.y = Math.abs(sL) * 0.055
        c.bodyRig.rotation.x = c.kind !== 'egg' ? Math.sin(c.walkPhase * 2) * 0.045 : 0
        c.bodyRig.rotation.z = sL * (c.kind === 'egg' ? 0.16 : 0.045)
        c.legL.position.z = sL * 0.085
        c.legL.position.y = 0.07 + Math.max(0, sL) * 0.045
        c.legR.position.z = -sL * 0.085
        c.legR.position.y = 0.07 + Math.max(0, -sL) * 0.045
      } else {
        c.bodyRig.position.y = 0
        c.bodyRig.rotation.z = 0
        c.legL.position.z = 0.02; c.legL.position.y = 0.07
        c.legR.position.z = 0.02; c.legR.position.y = 0.07
        if (isPeckingFeed) {
          c.bodyRig.rotation.x = Math.pow(Math.max(0, Math.sin(t * 22 + i)), 1.4) * 0.42
          c.lookYaw = 0
        } else if (isPoultry) {
          const pCyc = (t + i * 0.87) % 2.7
          if (pCyc < 0.56) {
            const u = pCyc / 0.56
            c.bodyRig.rotation.x = Math.pow(Math.max(0, Math.sin(u * Math.PI * 2)), 1.6) * 0.36
            c.lookYaw = 0
          } else {
            c.bodyRig.rotation.x = 0
            c.lookYaw = Math.sin((pCyc - 0.56) * 2.9) * 0.22
          }
        } else {
          c.bodyRig.rotation.x = 0
          c.lookYaw = 0
        }
      }
      c.group.rotation.y = c.rot + (c.lookYaw || 0)
      if (c.wingL && c.wingR) {
        const wf = c.fleeTimer > 0 ? Math.sin(t * 22) * 0.55 + 0.28 : (spd > 0 ? Math.sin(c.walkPhase) * 0.18 : 0.06)
        c.wingL.rotation.z = -wf; c.wingR.rotation.z = wf
      }
      if (c.shellCap) {
        const targetCap = c.fleeTimer > 0 ? 0.56 + Math.sin(t * 16) * 0.04 : 0.46
        c.shellCap.position.y += (targetCap - c.shellCap.position.y) * Math.min(1, dt * 10)
      }
    }
    // 小動物雙輪兩兩防重疊推離（最小間距 0.95m）
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < CRITTERS.length; i++) {
        const a = CRITTERS[i]
        if (heldCritter === a || a.releaseTimer > 0) continue
        for (let j = i + 1; j < CRITTERS.length; j++) {
          const b = CRITTERS[j]
          if (heldCritter === b || b.releaseTimer > 0) continue
          const dx = b.x - a.x, dz = b.z - a.z
          const d = Math.hypot(dx, dz)
          const aSmall = a.kind === 'chick' || a.kind === 'egg'
          const bSmall = b.kind === 'chick' || b.kind === 'egg'
          const minSep = aSmall && bSmall ? 0.66 : aSmall || bSmall ? 0.80 : 0.95
          if (d < minSep) {
            const ux = d > 0.001 ? dx / d : Math.cos(i + j * 1.7)
            const uz = d > 0.001 ? dz / d : Math.sin(i + j * 1.7)
            const push = (minSep - d) * 0.52
            const sa = resolveWalkStep(a.x, a.z, a.x - ux * push, a.z - uz * push, 0.20, false, ISLAND_R - 2.15)
            const sb = resolveWalkStep(b.x, b.z, b.x + ux * push, b.z + uz * push, 0.20, false, ISLAND_R - 2.15)
            a.x = sa.x; a.z = sa.z
            b.x = sb.x; b.z = sb.z
            const ha = heightAt(a.x, a.z), hb = heightAt(b.x, b.z)
            if (a.y <= ha + 0.06) a.y = ha
            if (b.y <= hb + 0.06) b.y = hb
            a.group.position.set(a.x, a.y, a.z)
            b.group.position.set(b.x, b.y, b.z)
          }
        }
      }
    }

    // 樹冠微擺、層次浮雲（柔和朝向鏡頭展開層次剪影）、螢火蟲、故事書與模組化地標／建設／噴泉／池塘動畫
    for (let i = 0; i < animatedFoliage.length; i++) {
      const f = animatedFoliage[i]
      f.crown.rotation.z = Math.sin(t * 1.2 + f.phase) * f.amp
    }
    for (let i = 0; i < papercraftClouds.length; i++) {
      const cl = papercraftClouds[i]
      const ang = cl.ang + t * cl.speed
      cl.mesh.position.set(Math.cos(ang) * cl.rad, cl.baseY + Math.sin(t * 0.65 + cl.phase) * 0.22, Math.sin(ang) * cl.rad)
      cl.mesh.rotation.y = Math.atan2(camera.position.x - cl.mesh.position.x, camera.position.z - cl.mesh.position.z)
    }
    if (fireflyPoints.visible) {
      fireflyMat.uniforms.uTime.value = t
      const arr = fireflyGeo.attributes.position.array
      for (let i = 0; i < FIREFLY_COUNT; i++) {
        arr[i * 3] = ffSeed[i * 3] + Math.sin(t * 0.8 + i * 1.7) * 0.45
        arr[i * 3 + 1] = ffSeed[i * 3 + 1] + Math.sin(t * 1.4 + i * 2.3) * 0.28
        arr[i * 3 + 2] = ffSeed[i * 3 + 2] + Math.cos(t * 0.7 + i * 1.3) * 0.45
      }
      fireflyGeo.attributes.position.needsUpdate = true
    }

    if (bookCoinCooldown > 0) bookCoinCooldown = Math.max(0, bookCoinCooldown - dt)
    bookFlutterBoost = Math.max(0, bookFlutterBoost - dt * 1.1)
    bookFlapPhase += dt * (4.4 + bookFlutterBoost * 7.5)
    const flap = Math.sin(bookFlapPhase)
    const wrist = Math.cos(bookFlapPhase)
    const bx = -11.5 + Math.sin(t * 0.55) * 1.15
    const bz = -5.2 + Math.sin(t * 1.10) * 0.72
    const bvx = 1.15 * 0.55 * Math.cos(t * 0.55)
    const bvz = 0.72 * 1.10 * Math.cos(t * 1.10)
    bookGroup.position.set(bx, 6.1 - flap * 0.16, bz)
    bookGroup.rotation.set(0.10, Math.atan2(bvx, bvz), -bvx * 0.18)
    // 嚴格正值書頁扇差角：Left(-X) 向上為負 rotation.z，Right(+X) 向上為正，絕不向下穿破封皮
    const coverUp = 0.06 + flap * 0.32
    const fanStep = 0.105 + (1.0 - flap) * 0.042
    coverL.rotation.z = -coverUp
    coverR.rotation.z = coverUp
    for (let l = 0; l < 3; l++) {
      const innerUp = coverUp + (l + 1) * fanStep
      const tipFlex = wrist * (0.14 + l * 0.03) - 0.06
      innerL[l].rotation.z = -innerUp
      innerR[l].rotation.z = innerUp
      outerL[l].rotation.z = -tipFlex
      outerR[l].rotation.z = tipFlex
    }
    ribbonSeg1.rotation.x = Math.sin(t * 3.8) * 0.22 + 0.28
    ribbonSeg2.rotation.x = Math.sin(t * 3.8 - 0.8) * 0.30

    if (stageSwing > 0) stageSwing = Math.max(0, stageSwing - dt * 0.72)
    if (sunPropGroup.visible) {
      sunRaysPivot.rotation.z = t * 0.22
      sunPropGroup.rotation.z = Math.sin(t * 2.1) * 0.025 + Math.sin(t * 6.5) * stageSwing * 0.09
    }
    if (moonPropGroup.visible) {
      moonPropGroup.rotation.z = Math.sin(t * 1.4) * 0.028 + Math.sin(t * 5.8) * stageSwing * 0.11
      danglingStarPivot.rotation.z = Math.sin(t * 2.6) * 0.14 + Math.sin(t * 8.2) * stageSwing * 0.22
      for (let i = 0; i < mobileExtras.length; i++) {
        const me = mobileExtras[i]
        me.pv.rotation.z = Math.sin(t * 2.1 + me.phase) * 0.08 + Math.sin(t * 7.0 + me.phase) * stageSwing * 0.14
      }
    }
    if (nightGalaxyGroup.visible) {
      nightGalaxyGroup.position.y = 2.8 + Math.sin(t * 0.4) * 0.18
    }

    for (let i = 0; i < interactiveProps.length; i++) {
      if (interactiveProps[i].animate) interactiveProps[i].animate(t, dt)
    }

    playerPosRef.x = pState.x; playerPosRef.z = pState.z
    upgradeEnvRef.daylightMask = currentDaylightMask
    fountainCtrl.animate(t, dt)
    pondCtrl.animate(t, dt)
    animateLandmarks(t, dt, hoveredLandmarkId, playerPosRef)
    animateUpgrades(t, dt, upgradeEnvRef)

    // 腳印出現與淡出更新（4.5 秒：踩下彈現 → 清晰停留 → 平滑縮小消退）
    for (let i = 0; i < FP_POOL_SIZE; i++) {
      const fp = fpPool[i]
      if (!fp.mesh.visible) continue
      fp.age += dt
      const u = fp.age / fp.maxAge
      if (u >= 1) {
        fp.mesh.visible = false
        continue
      }
      let alpha, scMul
      if (u < 0.06) {
        const p = u / 0.06
        alpha = p
        scMul = 0.78 + 0.22 * p
      } else if (u < 0.45) {
        alpha = 1.0 - (u - 0.06) * 0.22
        scMul = 1.0
      } else {
        const rem = 1.0 - (u - 0.45) / 0.55
        alpha = 0.91 * rem * rem
        scMul = 0.72 + 0.28 * rem
      }
      fp.mat.opacity = fp.baseOpacity * alpha
      const sc = fp.baseScale * scMul
      fp.mesh.scale.set(sc, 1, sc)
    }

    for (let i = pendingPopUps.length - 1; i >= 0; i--) {
      const pu = pendingPopUps[i]
      pu.t = Math.min(1, pu.t + dt / pu.dur)
      const s = Math.max(0.01, easeOutBack(pu.t))
      pu.group.scale.set(s, s, s)
      if (pu.t >= 1) { pu.group.scale.set(1, 1, 1); pendingPopUps.splice(i, 1) }
    }
    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i]
      b.life -= dt
      b.vy -= b.grav * dt
      b.m.position.x += b.vx * dt
      b.m.position.y += b.vy * dt
      b.m.position.z += b.vz * dt
      const sc = Math.max(0.01, b.life)
      b.m.scale.set(sc, sc, sc)
      if (b.life <= 0) { scene.remove(b.m); bursts.splice(i, 1) }
    }

    hdrPipeline.render(t)

    const st = api.getState && api.getState()
    if (st) {
      let raceCnt = 0
      const rPlayers = st.race && st.race.players
      if (rPlayers) {
        for (const k in rPlayers) {
          if (Object.prototype.hasOwnProperty.call(rPlayers, k)) raceCnt++
        }
      }
      countsCache.race = raceCnt

      let metalCnt = 0
      const mPlayers = st.metal && st.metal.players
      if (mPlayers) {
        for (const k in mPlayers) {
          if (Object.prototype.hasOwnProperty.call(mPlayers, k)) metalCnt++
        }
      }
      countsCache.metal = metalCnt

      let tetCnt = 0
      const tRank = st.tetris && st.tetris.ranking
      if (tRank && tRank.length) {
        const nowMs = Date.now()
        for (let i = 0; i < tRank.length; i++) {
          const x = tRank[i]
          if (x && x.alive && (!x.updatedAt || nowMs - x.updatedAt < 120000)) tetCnt++
        }
      }
      countsCache.tetris = tetCnt

      let casCnt = 0
      if (st.ttt && st.ttt.players) {
        if (st.ttt.players.X) casCnt++
        if (st.ttt.players.O) casCnt++
      }
      if (st.oth && st.oth.players) {
        if (st.oth.players.B) casCnt++
        if (st.oth.players.W) casCnt++
      }
      if (st.rps && st.rps.players) {
        if (st.rps.players.A) casCnt++
        if (st.rps.players.B) casCnt++
      }
      countsCache.casual = casCnt
    } else {
      countsCache.race = 0; countsCache.metal = 0; countsCache.tetris = 0; countsCache.casual = 0
    }
    layoutLabels(now, countsCache)
    renderActionBar()
  }

  if (window.__ARCADE_VEIL__ && typeof window.__ARCADE_VEIL__.done === 'function') {
    window.__ARCADE_VEIL__.done('isl-loading', '歡迎來到幸運群島！')
  } else if (loadingEl) {
    loadingEl.style.display = 'none'
  }
  requestAnimationFrame(tick)
})()`

export const ISLAND_CLIENT_JS = [
	ISLAND_CLIENT_HEAD,
	ISLAND_SHADERS_JS,
	ISLAND_SCULPT_JS,
	ISLAND_LANDMARKS_JS,
	ISLAND_CLIENT_BODY,
].join('\n')
