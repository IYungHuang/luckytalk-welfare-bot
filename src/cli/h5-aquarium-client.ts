// 寫實質感 3D 精品水草缸（Aquarium）前端引擎（第 2 層個人缸＋總成整合）
// 100% 純 Three.js 程序化 HDR 渲染管線＋耦合 PBR 貼圖＋自訂 GLSL Shader，零外部貼圖或模型。
// 重要：全檔位於 String.raw 內，嚴禁出現未轉義反引號或錢號加大括號插值。

import { AQUARIUM_SHADERS_JS } from './h5-aquarium-shaders.js'
import { AQUARIUM_HALL_JS } from './h5-aquarium-hall.js'
import { AQUARIUM_JELLY_JS } from './h5-aquarium-jelly.js'
import { ISLAND_SCULPT_JS } from './h5-island-sculpt.js'

const AQUARIUM_BODY_JS = String.raw`
;(async function () {
  const host = document.getElementById('aq-stage')
  if (!host || host.dataset.booted === '1') return
  host.dataset.booted = '1'

  const api = window.__ARCADE_BRIDGE__
  const LOCAL_SAVE_KEY = 'lt_aquarium_profile_v1'
  const MAX_EGGS_PER_TANK = 10 // 與 src/cloud/aquarium.ts 同值
  const ISLAND_SAVE_KEY = 'luckytalk_island_v1'
  const $ = (id) => document.getElementById(id)

  const loadingEl = $('aq-loading')
  const ldStatusEl = $('aq-ld-status')
  const ldFillEl = $('aq-ld-fill')
  const ldMetaEl = $('aq-ld-meta')
  let loadingFinished = false
  function setLoadingProgress(pct, statusText, metaText) {
    if (loadingFinished) return
    const clamped = Math.max(4, Math.min(100, Math.round(pct)))
    if (ldFillEl) ldFillEl.style.width = clamped + '%'
    if (statusText && ldStatusEl) ldStatusEl.textContent = statusText
    if (metaText && ldMetaEl) ldMetaEl.textContent = metaText
  }
  function finishLoadingVeil() {
    if (loadingFinished) return
    loadingFinished = true
    if (ldFillEl) ldFillEl.style.width = '100%'
    if (ldStatusEl) ldStatusEl.textContent = '歡迎蒞臨波塞頓海洋博物館'
    if (!loadingEl) return
    loadingEl.classList.add('aq-ld-done')
    setTimeout(() => {
      loadingEl.style.display = 'none'
    }, 580)
  }
  function exitToIsland() {
    if (window.__ARCADE_API__ && typeof window.__ARCADE_API__.switchTab === 'function') {
      window.__ARCADE_API__.switchTab('island')
      return
    }
    const islBtn = document.querySelector('button[data-t="island"]')
    if (islBtn && typeof islBtn.click === 'function') islBtn.click()
  }
  let THREE = null
  try {
    THREE = await import('/api/arcade/assets/three.module.js?v=1')
  } catch (err) {
    if (loadingEl) loadingEl.innerHTML = '<div>⚠️ 3D 引擎載入失敗，請重新整理頁面</div>'
    return
  }

  // ── 魚種、造景與設備前端目錄（與 src/cloud/aquarium.ts 同步）──
  const SPECIES_LIST = [
    { id: 'neon_tetra', name: '霓虹燈魚', emoji: '🔹', price: 12, sellValue: 8, bodyColor: '#0ea5e9', accentColor: '#ef4444', finColor: '#bae6fd', silhouette: 'tetra', rarity: 'common' },
    { id: 'guppy', name: '禮服孔雀魚', emoji: '🎀', price: 15, sellValue: 10, bodyColor: '#1e293b', accentColor: '#f472b6', finColor: '#fb7185', silhouette: 'guppy', rarity: 'common' },
    { id: 'clownfish', name: '小丑魚', emoji: '🐠', price: 20, sellValue: 13, bodyColor: '#f97316', accentColor: '#fffbeb', finColor: '#fb923c', silhouette: 'clown', rarity: 'common' },
    { id: 'betta', name: '半月鬥魚', emoji: '🌺', price: 28, sellValue: 18, bodyColor: '#e11d48', accentColor: '#38bdf8', finColor: '#fb7185', silhouette: 'betta', rarity: 'rare' },
    { id: 'puffer', name: '蜜桃河豚', emoji: '🐡', price: 30, sellValue: 20, bodyColor: '#f9a8d4', accentColor: '#fef3c7', finColor: '#fde68a', silhouette: 'puffer', rarity: 'rare' },
    { id: 'angelfish', name: '神仙魚', emoji: '💠', price: 35, sellValue: 23, bodyColor: '#0284c7', accentColor: '#facc15', finColor: '#7dd3fc', silhouette: 'angel', rarity: 'rare' },
    { id: 'koi', name: '琉璃錦鯉', emoji: '⭐', price: 42, sellValue: 28, bodyColor: '#faf5eb', accentColor: '#dc2626', finColor: '#fde68a', silhouette: 'koi', rarity: 'epic' },
    { id: 'discus', name: '七彩神仙', emoji: '🌈', price: 55, sellValue: 36, bodyColor: '#0d9488', accentColor: '#f97316', finColor: '#67e8f9', silhouette: 'discus', rarity: 'epic' },
    { id: 'golden_tuna', name: '黃金洄游魚', emoji: '🐟', price: 75, sellValue: 50, bodyColor: '#1d4ed8', accentColor: '#facc15', finColor: '#fde047', silhouette: 'tuna', rarity: 'legendary' },
    { id: 'treasure_dragon', name: '秘寶龍魚', emoji: '🐉', price: 120, sellValue: 82, bodyColor: '#7e22ce', accentColor: '#f59e0b', finColor: '#fde68a', silhouette: 'dragon', rarity: 'legendary' },
  ]
  const SPECIES_MAP = {}
  for (let i = 0; i < SPECIES_LIST.length; i++) SPECIES_MAP[SPECIES_LIST[i].id] = SPECIES_LIST[i]

  const DECOR_LIST = [
    { id: 'amazon_sword', name: '亞馬遜皇冠草', emoji: '🌿', category: 'plant', price: 14, color: '#227c3d', accent: '#4ade80' },
    { id: 'vallisneria', name: '水蘭叢', emoji: '🌾', category: 'plant', price: 12, color: '#15803d', accent: '#86efac' },
    { id: 'java_fern', name: '細葉鐵皇冠', emoji: '🍃', category: 'plant', price: 16, color: '#166534', accent: '#34d399' },
    { id: 'red_ludwigia', name: '紅蝴蝶水草', emoji: '🍁', category: 'plant', price: 20, color: '#9f1239', accent: '#fb7185' },
    { id: 'driftwood', name: '紅樹沉木', emoji: '🪵', category: 'hardscape', price: 24, color: '#5c4033', accent: '#785a46' },
    { id: 'seiryu_stone', name: '青龍石', emoji: '🪨', category: 'hardscape', price: 18, color: '#475569', accent: '#94a3b8' },
    { id: 'dragon_stone', name: '龍王松皮石', emoji: '⛰️', category: 'hardscape', price: 22, color: '#6b5e4c', accent: '#a89f91' },
    { id: 'staghorn_coral', name: '粉櫻鹿角珊瑚', emoji: '🪸', category: 'coral', price: 32, color: '#f472b6', accent: '#fbcfe8' },
    { id: 'glow_anemone', name: '螢光海葵', emoji: '🌸', category: 'coral', price: 36, color: '#a855f7', accent: '#e9d5ff' },
    { id: 'sunken_amphora', name: '沉船陶罐', emoji: '🏺', category: 'ornament', price: 26, color: '#a16244', accent: '#d6a481' },
  ]
  const DECOR_MAP = {}
  for (let i = 0; i < DECOR_LIST.length; i++) DECOR_MAP[DECOR_LIST[i].id] = DECOR_LIST[i]

  const EQUIP_LIST = [
    { key: 'filterLv', name: '超靜音圓桶過濾', emoji: '🌀', desc: '維持清澈、減緩青苔', costs: { 2: 35, 3: 85 } },
    { key: 'heaterLv', name: '精準變頻加溫棒', emoji: '🌡️', desc: '穩定維持 25°C', costs: { 2: 30, 3: 75 } },
    { key: 'bubblerLv', name: '奈米陶瓷打氣機', emoji: '🫧', desc: '提升溶氧與氣泡幕', costs: { 2: 28, 3: 70 } },
  ]

  const ISLAND_SPECIES_MAP = {
    clown: 'clownfish',
    puffer: 'puffer',
    koi: 'koi',
    angel: 'angelfish',
    tuna: 'golden_tuna',
    treasure: 'treasure_dragon',
  }

  const THEME_COLORS = {
    ada_planted: { deep: 0x2a2118, mid: 0x4b3d2c, sand: 0xd4be94 },
    coral_reef: { deep: 0x6c7a84, mid: 0xaab6bc, sand: 0xede5cf },
    zen_iwagumi: { deep: 0x2b3238, mid: 0x4d5760, sand: 0x9aa6b2 },
  }

  function isReducedMotion() {
    if (api && typeof api.reducedMotion === 'function' && api.reducedMotion()) return true
    try {
      return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    } catch { return false }
  }

  // ── 柔和 WebAudio 水下音效（服從全域 sfxOn）──
  function playWaterSfx(kind) {
    try {
      const sfxEnabled = api
        ? (typeof api.sfxOn === 'function' ? api.sfxOn() : typeof api.isSfxOn === 'function' ? api.isSfxOn() : true)
        : true
      if (!sfxEnabled) return
      const ctx = api && typeof api.getAudioCtx === 'function' ? api.getAudioCtx() : null
      if (!ctx) return
      if (ctx.state === 'suspended') ctx.resume()
      const now = ctx.currentTime
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.connect(gain)
      gain.connect(ctx.destination)
      if (kind === 'bubble' || kind === 'feed') {
        osc.type = 'sine'
        osc.frequency.setValueAtTime(kind === 'feed' ? 360 : 280, now)
        osc.frequency.exponentialRampToValueAtTime(kind === 'feed' ? 680 : 620, now + 0.11)
        gain.gain.setValueAtTime(0.05, now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13)
        osc.start(now); osc.stop(now + 0.14)
      } else if (kind === 'pearl') {
        osc.type = 'triangle'
        osc.frequency.setValueAtTime(784, now)
        osc.frequency.setValueAtTime(1046.5, now + 0.07)
        gain.gain.setValueAtTime(0.07, now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34)
        osc.start(now); osc.stop(now + 0.35)
      } else if (kind === 'tap') {
        osc.type = 'sine'
        osc.frequency.setValueAtTime(195, now)
        osc.frequency.exponentialRampToValueAtTime(92, now + 0.09)
        gain.gain.setValueAtTime(0.08, now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11)
        osc.start(now); osc.stop(now + 0.12)
      } else if (kind === 'water') {
        osc.type = 'sine'
        osc.frequency.setValueAtTime(220, now)
        osc.frequency.exponentialRampToValueAtTime(510, now + 0.28)
        gain.gain.setValueAtTime(0.045, now)
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32)
        osc.start(now); osc.stop(now + 0.34)
      }
    } catch {}
  }

  function toast(msg) {
    if (api && typeof api.toast === 'function') api.toast(msg)
  }

  // ── 存檔與 API 串接（雲端優先，無登入時自動降級 localStorage）──
  let profile = null
  let tank = null
  let hallView = null
  let viewMode = 'hall' // 'hall' | 'tank'
  let viewingReadOnly = false
  let useLocalFallback = false
  let drawerTab = 'fish'
  let toolMode = 'view' // 'view' | 'scrub'
  let zenMode = false
  let timelapse = false
  let isActive = !api || typeof api.getCurrentTab !== 'function' || api.getCurrentTab() === 'aquarium'

  function readIslandSave() {
    try {
      const raw = localStorage.getItem(ISLAND_SAVE_KEY)
      return raw ? JSON.parse(raw) : null
    } catch { return null }
  }
  function writeIslandCoins(coins) {
    try {
      const cur = readIslandSave()
      if (cur && typeof cur === 'object') {
        // 完整保留既有 timeStage、caughtFish 等所有欄位
        const next = Object.assign({}, cur, { coins: Math.max(0, Math.floor(coins)) })
        localStorage.setItem(ISLAND_SAVE_KEY, JSON.stringify(next))
      }
    } catch {}
  }
  function makeLocalProfile() {
    const isl = readIslandSave()
    const now = Date.now()
    const startCoins = isl && typeof isl.coins === 'number' ? Math.max(0, Math.floor(isl.coins)) : 50
    return {
      version: 1,
      uid: 'local',
      name: '館長',
      coins: startCoins,
      activeTankId: 'main',
      encyclopedia: {
        neon_tetra: { speciesId: 'neon_tetra', discovered: true, countOwnedMax: 2, maxSizeCm: 3.6, mutations: ['normal'], firstSeenAt: now },
        clownfish: { speciesId: 'clownfish', discovered: true, countOwnedMax: 1, maxSizeCm: 5.4, mutations: ['normal'], firstSeenAt: now },
        guppy: { speciesId: 'guppy', discovered: true, countOwnedMax: 1, maxSizeCm: 4.5, mutations: ['iridescent'], firstSeenAt: now },
        angelfish: { speciesId: 'angelfish', discovered: true, countOwnedMax: 1, maxSizeCm: 8.2, mutations: ['normal'], firstSeenAt: now },
      },
      tanks: {
        main: {
          id: 'main',
          name: '森光水草缸',
          theme: 'ada_planted',
          water: { clarity: 90, oxygen: 88, tempC: 25.0, algae: 18, lastTickAt: now },
          equipment: { filterLv: 1, heaterLv: 1, bubblerLv: 1, lightMode: 'day' },
          fish: [
            { id: 'f_l1', speciesId: 'neon_tetra', stage: 'adult', mutation: 'normal', hunger: 85, health: 96, growth: 100, sizeCm: 3.6, bornAt: now, lastPearlAt: now },
            { id: 'f_l2', speciesId: 'neon_tetra', stage: 'adult', mutation: 'normal', hunger: 84, health: 95, growth: 100, sizeCm: 3.4, bornAt: now, lastPearlAt: now },
            { id: 'f_l3', speciesId: 'clownfish', stage: 'juvenile', mutation: 'normal', hunger: 78, health: 94, growth: 55, sizeCm: 5.4, bornAt: now, lastPearlAt: now },
            { id: 'f_l4', speciesId: 'guppy', stage: 'adult', mutation: 'iridescent', hunger: 88, health: 98, growth: 100, sizeCm: 4.5, bornAt: now, lastPearlAt: now },
            { id: 'f_l5', speciesId: 'angelfish', stage: 'juvenile', mutation: 'normal', hunger: 80, health: 95, growth: 52, sizeCm: 8.2, bornAt: now, lastPearlAt: now },
          ],
          eggs: [],
          decor: [
            { id: 'd_1', decorId: 'driftwood', x: -1.15, z: -0.22, rotY: 0.45, scale: 1.05 },
            { id: 'd_2', decorId: 'seiryu_stone', x: 1.35, z: -0.35, rotY: -0.6, scale: 1.0 },
            { id: 'd_3', decorId: 'amazon_sword', x: -1.95, z: -0.58, rotY: 0.2, scale: 1.05 },
            { id: 'd_4', decorId: 'vallisneria', x: 1.95, z: -0.65, rotY: 1.1, scale: 1.08 },
            { id: 'd_5', decorId: 'red_ludwigia', x: -0.35, z: -0.7, rotY: 0.8, scale: 0.92 },
            { id: 'd_6', decorId: 'java_fern', x: 0.72, z: -0.45, rotY: -0.4, scale: 0.95 },
          ],
          pearls: [{ id: 'p_init', value: 6, x: 0.42, z: 0.28, droppedAt: now }],
          stats: { totalFed: 0, totalScrubbed: 0, totalWaterChanges: 0, totalBred: 0, totalPearls: 0, totalImported: 0 },
        },
      },
      updatedAt: now,
    }
  }

  function saveLocal() {
    try { if (profile) localStorage.setItem(LOCAL_SAVE_KEY, JSON.stringify(profile)) } catch {}
  }

  function getAuthParams() {
    const qs = new URLSearchParams(location.search)
    const uid = qs.get('uid') || (api && typeof api.getMe === 'function' && api.getMe() ? api.getMe().uid : '')
    const name = qs.get('name') || (api && typeof api.getMe === 'function' && api.getMe() ? api.getMe().name : '')
    const initData = api && typeof api.getInitData === 'function' ? api.getInitData() : ''
    return { uid, name, initData }
  }

  async function loadProfile() {
    const { uid, name, initData } = getAuthParams()
    try {
      const q = new URLSearchParams()
      if (uid) q.set('uid', uid)
      if (name) q.set('name', name)
      const res = await fetch('/api/arcade/aquarium?' + q.toString(), {
        headers: initData ? { 'x-lt-init-data': initData } : {},
      })
      if (res.ok) {
        const data = await res.json()
        if (data && data.ok && data.profile && data.tank) {
          profile = data.profile
          tank = data.tank
          useLocalFallback = false
          const isl = readIslandSave()
          if (isl && typeof isl.coins === 'number' && isl.coins > profile.coins && tank.stats.totalFed === 0 && tank.stats.totalPearls === 0) {
            profile.coins = Math.floor(isl.coins)
          }
          if (data.events && data.events.length) {
            toast(data.events[0].text)
          }
          return
        }
      }
    } catch {}
    useLocalFallback = true
    try {
      const cached = localStorage.getItem(LOCAL_SAVE_KEY)
      if (cached) {
        const parsed = JSON.parse(cached)
        if (parsed && parsed.tanks && parsed.activeTankId && parsed.tanks[parsed.activeTankId]) {
          profile = parsed
          tank = parsed.tanks[parsed.activeTankId]
          return
        }
      }
    } catch {}
    profile = makeLocalProfile()
    tank = profile.tanks[profile.activeTankId]
    saveLocal()
  }

  async function dispatchAction(action) {
    if (!profile || !tank) return null
    if (!useLocalFallback) {
      const { uid, name, initData } = getAuthParams()
      try {
        const res = await fetch('/api/arcade/aquarium/action', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(initData ? { 'x-lt-init-data': initData } : {}),
          },
          body: JSON.stringify({ uid, name, action }),
        })
        const data = await res.json().catch(() => null)
        if (res.ok && data && data.profile && data.tank) {
          profile = data.profile
          tank = data.tank
          writeIslandCoins(profile.coins)
          saveLocal()
          if (data.message) toast(data.message)
          onStateSynced(action)
          return data
        }
        // 伺服器明確拒絕（例如魚卵已達上限）：不可再落回本機模擬，否則畫面會多出伺服器沒有的魚卵
        if (data && data.ok === false) {
          if (data.profile && data.tank) {
            profile = data.profile
            tank = data.tank
            saveLocal()
            onStateSynced(null)
          }
          toast(data.message || '操作未成功，請稍後再試')
          return null
        }
      } catch {}
    }
    const now = Date.now()
    let msg = ''
    if (action.type === 'feed') {
      for (const f of tank.fish) { f.hunger = Math.min(100, f.hunger + 28); if (f.stage !== 'adult') f.growth = Math.min(100, f.growth + 4) }
      tank.water.clarity = Math.max(15, tank.water.clarity - 1.5)
      tank.stats.totalFed += 1
      msg = '已撒下飼料，魚群正在爭食！'
    } else if (action.type === 'scrub') {
      const amt = action.amount || 34
      tank.water.algae = Math.max(0, tank.water.algae - amt)
      tank.water.clarity = Math.min(100, tank.water.clarity + amt * 0.14)
      tank.stats.totalScrubbed += 1
      msg = tank.water.algae <= 2 ? '玻璃晶亮如新！' : '已刮除一片青苔！'
    } else if (action.type === 'water_change') {
      const pct = action.percent || 40
      tank.water.clarity = Math.min(100, tank.water.clarity + pct * 0.85)
      tank.water.oxygen = Math.min(100, tank.water.oxygen + pct * 0.65)
      tank.water.tempC = Math.round((tank.water.tempC + (25 - tank.water.tempC) * 0.55) * 10) / 10
      tank.stats.totalWaterChanges += 1
      msg = '完成 ' + pct + '% 換水，水質恢復清澈！'
    } else if (action.type === 'set_theme') {
      tank.theme = action.theme
      msg = '已切換底床主題'
    } else if (action.type === 'buy_fish') {
      const sp = SPECIES_MAP[action.speciesId]
      if (!sp || profile.coins < sp.price || tank.fish.length >= 18) { toast('星幣不足或魚缸已滿'); return null }
      profile.coins -= sp.price
      const nf = { id: 'f_' + Math.random().toString(36).slice(2, 9), speciesId: sp.id, stage: 'juvenile', mutation: Math.random() < 0.08 ? 'golden' : 'normal', hunger: 85, health: 96, growth: 52, sizeCm: 5, bornAt: now, lastPearlAt: now }
      tank.fish.push(nf)
      profile.encyclopedia[sp.id] = { speciesId: sp.id, discovered: true, countOwnedMax: 1, maxSizeCm: nf.sizeCm, mutations: [nf.mutation], firstSeenAt: now }
      msg = '歡迎 ' + sp.emoji + ' ' + sp.name + ' 入缸！'
    } else if (action.type === 'sell_fish') {
      if (tank.fish.length <= 1) { toast('至少保留 1 條魚喔！'); return null }
      const idx = tank.fish.findIndex((f) => f.id === action.fishId)
      if (idx >= 0) {
        const rm = tank.fish.splice(idx, 1)[0]
        const sp = SPECIES_MAP[rm.speciesId]
        const pay = sp ? sp.sellValue : 8
        profile.coins += pay
        msg = '已售出 ' + (sp ? sp.name : '魚隻') + '，獲得 ⭐' + pay
      }
    } else if (action.type === 'buy_decor') {
      const dc = DECOR_MAP[action.decorId]
      if (!dc || profile.coins < dc.price || tank.decor.length >= 20) { toast('星幣不足或造景已滿'); return null }
      profile.coins -= dc.price
      tank.decor.push({ id: 'd_' + Math.random().toString(36).slice(2, 9), decorId: dc.id, x: (Math.random() - 0.5) * 4.2, z: (Math.random() - 0.5) * 1.3 - 0.15, rotY: Math.random() * Math.PI * 2, scale: 1.0 })
      msg = '已擺放 ' + dc.emoji + ' ' + dc.name
    } else if (action.type === 'upgrade_equip') {
      const eq = EQUIP_LIST.find((e) => e.key === action.key)
      if (!eq) return null
      const curLv = tank.equipment[action.key]
      const cost = eq.costs[curLv + 1]
      if (!cost || profile.coins < cost) { toast('星幣不足或已滿級'); return null }
      profile.coins -= cost
      tank.equipment[action.key] = curLv + 1
      msg = eq.emoji + ' ' + eq.name + ' 升至 Lv.' + (curLv + 1)
    } else if (action.type === 'breed') {
      if ((tank.eggs || []).length >= MAX_EGGS_PER_TANK) { toast('魚卵已達上限，請等待孵化'); return null }
      const counts = {}
      for (const f of tank.fish) if (f.stage === 'adult') counts[f.speciesId] = (counts[f.speciesId] || 0) + 1
      const spId = Object.keys(counts).find((k) => counts[k] >= 2)
      if (!spId) { toast('需要至少 2 條同種成魚才能繁殖'); return null }
      tank.eggs.push({ id: 'e_' + Math.random().toString(36).slice(2, 8), speciesId: spId, mutation: Math.random() < 0.18 ? 'iridescent' : 'normal', progress: 0, laidAt: now, hatchDurationMs: 120000 })
      tank.stats.totalBred += 1
      msg = '🥚 ' + (SPECIES_MAP[spId] ? SPECIES_MAP[spId].name : '') + ' 配對產卵了！'
    } else if (action.type === 'collect_pearl') {
      const sum = tank.pearls.reduce((a, p) => a + p.value, 0)
      if (sum <= 0) { toast('目前沒有可撿拾的珍珠'); return null }
      tank.pearls = []
      profile.coins += sum
      tank.stats.totalPearls += 1
      msg = '🦪 拾獲珍珠，獲得 ⭐' + sum
    } else if (action.type === 'import_island_fish') {
      const mapped = ISLAND_SPECIES_MAP[action.islandSpecies] || action.islandSpecies
      const sp = SPECIES_MAP[mapped]
      if (!sp || tank.fish.length >= 18) { toast('無法匯入或魚缸已滿'); return null }
      tank.fish.push({ id: 'f_' + Math.random().toString(36).slice(2, 9), speciesId: sp.id, stage: 'adult', mutation: 'normal', hunger: 90, health: 98, growth: 100, sizeCm: action.cm || 10, bornAt: now, lastPearlAt: now, fromIsland: true })
      tank.stats.totalImported += 1
      msg = '🏝️ 已將 ' + sp.emoji + ' ' + sp.name + ' 放入水族箱！'
    } else if (action.type === 'tap_glass') {
      msg = '咚！魚群四處驚喜游開了'
    }
    writeIslandCoins(profile.coins)
    saveLocal()
    if (msg) toast(msg)
    onStateSynced(action)
    return { ok: true, profile, tank }
  }

  // ── 3D 渲染器、HDR 後處理管線與外部光線同步器初始化 ──
  const TANK_W = 6.0, TANK_H = 3.0, TANK_D = 2.6
  const HALF_W = TANK_W * 0.5, HALF_H = TANK_H * 0.5, HALF_D = TANK_D * 0.5
  const WATER_TOP_Y = HALF_H - 0.14
  const SUBSTRATE_BASE_Y = -HALF_H + 0.34
  const GLASS_T = 0.042

  let renderer = null
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', alpha: false })
  } catch (err) {
    if (loadingEl) loadingEl.innerHTML = '<div>⚠️ 瀏覽器不支援 WebGL</div>'
    return
  }
  const maxDpr = Math.min(window.devicePixelRatio || 1, 1.35)
  renderer.setPixelRatio(maxDpr)
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.NoToneMapping
  if (renderer.shadowMap) {
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
  }
  host.innerHTML = ''
  host.appendChild(renderer.domElement)
  renderer.domElement.style.cssText = 'width:100%;height:100%;display:block;touch-action:none;cursor:grab'

  const shaders = createAquariumShaders(THREE, renderer)
  const timeSync = createAquariumTimeSync()

  const tankCausticUniforms = {
    uTime: { value: 0 },
    uCausticCol: { value: new THREE.Color('#96f4ff') },
    uCausticStr: { value: 0.72 },
    uClarity: { value: 0.96 },
    uSunDir: { value: new THREE.Vector3(0.45, 0.85, 0.35).normalize() },
  }
  const plantTimeUniform = { value: 0 }
  const tankFlowUniforms = {
    uFlowDir: { value: new THREE.Vector2(1.0, 0.12) },
    uFlowStrength: { value: 0.26 },
    uTurbulence: { value: 1.0 },
  }

  // ── 本地精品硬體程序化 PBR 貼圖（胡桃木櫃與拉絲鋁燈架，皆標記 shared）──
  function hashLocal(x, y, s) {
    const n = Math.sin(x * 127.1 + y * 311.7 + (s || 0) * 74.7) * 43758.5453123
    return n - Math.floor(n)
  }
  function makeLocalPbrMaps(size, fn, repX, repY) {
    const col = new Uint8Array(size * size * 4)
    const rgh = new Uint8Array(size * size * 4)
    const nrm = new Uint8Array(size * size * 4)
    const hBuf = new Float32Array(size * size)
    for (let y = 0; y < size; y++) {
      const v = y / size
      for (let x = 0; x < size; x++) {
        const i = y * size + x
        const o = i * 4
        const p = fn(x / size, v)
        hBuf[i] = p.h
        col[o] = Math.round(255 * Math.pow(Math.max(0, Math.min(1, p.rgb[0])), 1 / 2.2))
        col[o + 1] = Math.round(255 * Math.pow(Math.max(0, Math.min(1, p.rgb[1])), 1 / 2.2))
        col[o + 2] = Math.round(255 * Math.pow(Math.max(0, Math.min(1, p.rgb[2])), 1 / 2.2))
        col[o + 3] = 255
        const rv = Math.round(255 * Math.max(0.05, Math.min(1, p.r)))
        rgh[o] = rgh[o + 1] = rgh[o + 2] = rv
        rgh[o + 3] = 255
      }
    }
    const k = 2.4
    for (let y = 0; y < size; y++) {
      const ym = ((y - 1 + size) % size) * size
      const yp = ((y + 1) % size) * size
      const y0 = y * size
      for (let x = 0; x < size; x++) {
        const xm = (x - 1 + size) % size
        const xp = (x + 1) % size
        const sx = (hBuf[y0 + xm] - hBuf[y0 + xp]) * k
        const sy = (hBuf[ym + x] - hBuf[yp + x]) * k
        const l = Math.hypot(sx, sy, 1)
        const o = (y0 + x) * 4
        nrm[o] = Math.round(127.5 + (127.5 * sx) / l)
        nrm[o + 1] = Math.round(127.5 + (127.5 * sy) / l)
        nrm[o + 2] = Math.round(127.5 + 127.5 / l)
        nrm[o + 3] = 255
      }
    }
    const mkTex = (data, srgb) => {
      const t = new THREE.DataTexture(data, size, size)
      t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.repeat.set(repX || 1, repY || 1)
      t.magFilter = THREE.LinearFilter
      t.minFilter = THREE.LinearMipmapLinearFilter
      t.generateMipmaps = true
      t.anisotropy = Math.min(8, renderer.capabilities && typeof renderer.capabilities.getMaxAnisotropy === 'function' ? renderer.capabilities.getMaxAnisotropy() : 4)
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
      t.userData.shared = true
      t.needsUpdate = true
      return t
    }
    return { map: mkTex(col, true), roughnessMap: mkTex(rgh, false), normalMap: mkTex(nrm, false) }
  }

  function smoothTileNoise(u, v, nx, ny, s) {
    const x = u * nx, y = v * ny
    const ix = Math.floor(x), iy = Math.floor(y)
    const fx = x - ix, fy = y - iy
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy)
    const h = (i, j) => hashLocal(((ix + i) % nx + nx) % nx, ((iy + j) % ny + ny) % ny, s)
    return (h(0, 0) * (1 - ux) + h(1, 0) * ux) * (1 - uy) + (h(0, 1) * (1 - ux) + h(1, 1) * ux) * uy
  }

  const walnutMaps = makeLocalPbrMaps(256, (u, v) => {
    const warp = smoothTileNoise(u, v, 3, 6, 5) * 0.42 + smoothTileNoise(u, v, 7, 14, 9) * 0.18
    const ringPhase = (v * 10.0 + Math.sin(u * 6.28318 * 2.0 + warp * 3.2) * 0.38 + warp * 1.4) * 6.28318
    const grain = Math.sin(ringPhase) * 0.5 + 0.5
    const fineStreak = smoothTileNoise(u, v, 6, 48, 13) * 0.65 + smoothTileNoise(u, v, 14, 96, 19) * 0.35
    const tone = grain * 0.62 + fineStreak * 0.38
    return {
      h: 0.68 - grain * 0.12 - fineStreak * 0.08,
      rgb: [
        0.072 + tone * 0.082,
        0.024 + tone * 0.036,
        0.009 + tone * 0.014,
      ],
      r: 0.42 + (1.0 - grain) * 0.10 + (1.0 - fineStreak) * 0.06,
    }
  }, 2, 1)

  const brushedAluMaps = makeLocalPbrMaps(128, (u, v) => {
    const streak = hashLocal(Math.floor(u * 6), Math.floor(v * 128), 11) * 0.65 + hashLocal(Math.floor(u * 14), Math.floor(v * 64), 17) * 0.35
    return {
      h: 0.5 + streak * 0.25,
      rgb: [0.80 + streak * 0.12, 0.83 + streak * 0.11, 0.87 + streak * 0.10],
      r: 0.24 + streak * 0.16,
    }
  }, 3, 1)

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x0c1b24)
  scene.fog = new THREE.FogExp2(0x0d2b36, 0.036)
  let currentEnvStage = timeSync.getTargetStage()
  scene.environment = shaders.envs.tank[currentEnvStage] || shaders.envs.tank.day
  scene.environmentIntensity = 1.0

  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 60)
  camera.position.set(0, 0.45, 7.6)

  // 固定真實光源組（絕不增減燈光或切換 castShadow）
  const hemiLight = new THREE.HemisphereLight(0x8ad7f5, 0x1b2620, 1.05)
  scene.add(hemiLight)

  const keyLight = new THREE.DirectionalLight(0xfff8eb, 2.45)
  keyLight.position.set(2.4, 6.2, 3.4)
  scene.add(keyLight)

  const rimLight = new THREE.DirectionalLight(0x6ad4f0, 1.0)
  rimLight.position.set(-4.2, 2.4, -3.5)
  scene.add(rimLight)

  const tankGroup = new THREE.Group()
  scene.add(tankGroup)

  // ── 建築展間背牆漸層 ──
  const backdropGeo = new THREE.PlaneGeometry(80, 44)
  const backdropMat = new THREE.ShaderMaterial({
    uniforms: {
      uTop: { value: new THREE.Color(0x122733) },
      uBot: { value: new THREE.Color(0x08121a) },
      uGlow: { value: new THREE.Color(0x2f718c) },
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: [
      'uniform vec3 uTop, uBot, uGlow;',
      'varying vec2 vUv;',
      'void main(){',
      '  float d = length((vUv - vec2(0.5, 0.54)) * vec2(2.6, 1.7));',
      '  vec3 col = mix(uBot, uTop, smoothstep(0.0, 1.0, vUv.y));',
      '  col += uGlow * exp(-d * d * 4.0) * 0.48;',
      '  gl_FragColor = vec4(col, 1.0);',
      '}',
    ].join('\n'),
    depthWrite: false,
  })
  const backdropMesh = new THREE.Mesh(backdropGeo, backdropMat)
  backdropMesh.position.set(0, 0.4, -4.8)
  scene.add(backdropMesh)

  // ── ADA 胡桃木底櫃＋門縫線＋消光防震墊 ──
  const woodMat = new THREE.MeshStandardMaterial({
    map: walnutMaps.map,
    roughnessMap: walnutMaps.roughnessMap,
    normalMap: walnutMaps.normalMap,
    normalScale: new THREE.Vector2(0.28, 0.28),
    roughness: 1.0,
    metalness: 0.04,
    envMapIntensity: 1.15,
  })
  const cabinet = new THREE.Mesh(new THREE.BoxGeometry(TANK_W + 0.14, 2.2, TANK_D + 0.14), woodMat)
  cabinet.position.set(0, -HALF_H - 1.13, 0)
  tankGroup.add(cabinet)
  const cabTopTrim = new THREE.Mesh(
    new THREE.BoxGeometry(TANK_W + 0.18, 0.06, TANK_D + 0.18),
    new THREE.MeshStandardMaterial({ color: 0x261911, roughness: 0.42, metalness: 0.08 }),
  )
  cabTopTrim.position.set(0, -HALF_H - 0.06, 0)
  tankGroup.add(cabTopTrim)
  // 雙開門縫與門把細部
  const seamMat = new THREE.MeshStandardMaterial({ color: 0x160f0a, roughness: 0.85 })
  const centerSeam = new THREE.Mesh(new THREE.BoxGeometry(0.018, 1.95, 0.02), seamMat)
  centerSeam.position.set(0, -HALF_H - 1.16, HALF_D + 0.072)
  tankGroup.add(centerSeam)
  const matPad = new THREE.Mesh(
    new THREE.BoxGeometry(TANK_W + 0.04, 0.04, TANK_D + 0.04),
    new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.92, metalness: 0.05 }),
  )
  matPad.position.set(0, -HALF_H - 0.02, 0)
  tankGroup.add(matPad)

  // ── 懸掛式散熱鰭片鋁合金 RGB LED 燈架＋鋼索＋HDR 發光燈條 ──
  const aluMat = new THREE.MeshStandardMaterial({
    map: brushedAluMaps.map,
    roughnessMap: brushedAluMaps.roughnessMap,
    normalMap: brushedAluMaps.normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: 1.0,
    metalness: 1.0,
    envMapIntensity: 1.45,
  })
  const ledBody = new THREE.Mesh(new THREE.BoxGeometry(TANK_W - 0.46, 0.085, 0.46), aluMat)
  ledBody.position.set(0, HALF_H + 0.78, 0)
  tankGroup.add(ledBody)
  // 5 道頂部散熱鰭片與兩側端蓋
  for (let i = -2; i <= 2; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(TANK_W - 0.56, 0.045, 0.032), aluMat)
    fin.position.set(0, HALF_H + 0.84, i * 0.082)
    tankGroup.add(fin)
  }
  const endCapMat = new THREE.MeshStandardMaterial({ color: 0x202731, roughness: 0.35, metalness: 0.65 })
  for (const ex of [-(TANK_W - 0.46) * 0.5 - 0.025, (TANK_W - 0.46) * 0.5 + 0.025]) {
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.11, 0.48), endCapMat)
    cap.position.set(ex, HALF_H + 0.79, 0)
    tankGroup.add(cap)
  }
  const ledStripMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xeefaff).multiplyScalar(1.5) })
  const ledStrip = new THREE.Mesh(new THREE.PlaneGeometry(TANK_W - 0.72, 0.28), ledStripMat)
  ledStrip.rotation.x = Math.PI * 0.5
  ledStrip.position.set(0, HALF_H + 0.735, 0)
  tankGroup.add(ledStrip)
  const cableMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.3, metalness: 0.9 })
  for (const cx of [-2.25, 2.25]) {
    const mount = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.032, 0.06, 10), aluMat)
    mount.position.set(cx, HALF_H + 0.87, 0)
    tankGroup.add(mount)
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 3.8, 6), cableMat)
    cable.position.set(cx, HALF_H + 2.77, 0)
    tankGroup.add(cable)
  }

  // ── 64×36 高解析起伏底砂地形＋緊密貼合之 3D 玻璃內壁地質剖面 ──
  function substrateHeight(x, z) {
    const backSlope = (HALF_D - z) * 0.14
    const dune = Math.sin(x * 0.92 + 0.6) * 0.07 + Math.cos(z * 1.6) * 0.04 + Math.sin(x * 2.1 - z * 1.4) * 0.018
    const side = Math.min(1, Math.abs(x) / HALF_W) * 0.12
    return SUBSTRATE_BASE_Y + backSlope * 0.42 + dune + side
  }

  const SUB_INNER_W = TANK_W - 0.05
  const SUB_INNER_D = TANK_D - 0.05
  const subGeo = new THREE.PlaneGeometry(SUB_INNER_W, SUB_INNER_D, 64, 36)
  subGeo.rotateX(-Math.PI * 0.5)
  const sPos = subGeo.attributes.position
  for (let i = 0; i < sPos.count; i++) {
    sPos.setY(i, substrateHeight(sPos.getX(i), sPos.getZ(i)))
  }
  subGeo.computeVertexNormals()

  const substrateMat = shaders.bindPbrMaps(
    new THREE.MeshStandardMaterial({
      roughness: 1.0,
      metalness: 0.0,
    }),
    'sand',
    { normalScale: 0.85 },
  )
  const subThemeUniforms = {
    uDeep: { value: new THREE.Color(0x2a2118) },
    uMid: { value: new THREE.Color(0x4b3d2c) },
    uSand: { value: new THREE.Color(0xd4be94) },
  }
  shaders.patches.patchMaterial(substrateMat, 'tank_sub_theme_v1', {
    uniforms: subThemeUniforms,
    vertex: [
      ['#include <common>', 'varying highp vec3 vSubLocal;'],
      ['#include <project_vertex>', 'vSubLocal = position;'],
    ],
    fragment: [
      ['#include <common>', 'uniform vec3 uDeep, uMid, uSand;\nvarying highp vec3 vSubLocal;'],
      [
        '#include <color_fragment>',
        [
          '{',
          '  float backGrad = clamp((1.3 - vSubLocal.z) / 2.6, 0.0, 1.0);',
          '  float riverCurve = sin(vSubLocal.z * 1.45) * 0.48;',
          '  float pathMask = smoothstep(0.72, 0.16, abs(vSubLocal.x - riverCurve) - 0.12) * smoothstep(-0.85, 0.95, vSubLocal.z);',
          '  vec3 tintCol = mix(uMid, uDeep, smoothstep(0.15, 0.9, backGrad));',
          '  tintCol = mix(tintCol, uSand, pathMask * 0.88);',
          '  diffuseColor.rgb *= tintCol * 1.55;',
          '}',
        ].join('\n'),
      ],
    ],
  })
  shaders.patches.addWorldCausticsPatch(substrateMat, 'tank_sub_caust_v1', tankCausticUniforms, {
    strength: 1.45,
    scale: 1.6,
    maxDepth: 3.8,
  })
  const substrateMesh = new THREE.Mesh(subGeo, substrateMat)
  tankGroup.add(substrateMesh)

  // 前 / 左 / 右 3 面緊密貼合玻璃內壁之 3D 地質土層剖面（無縫隙不浮空）
  function buildSoilWallGeo() {
    const positions = []
    const uvs = []
    const indices = []
    const xMin = -SUB_INNER_W * 0.5, xMax = SUB_INNER_W * 0.5
    const zMin = -SUB_INNER_D * 0.5, zMax = SUB_INNER_D * 0.5
    const yBot = -HALF_H + 0.015

    function addStrip(pts, nx, nz) {
      const base = positions.length / 3
      const len = pts.length
      for (let i = 0; i < len; i++) {
        const u = i / (len - 1)
        const px = pts[i][0], pz = pts[i][1]
        const pyTop = substrateHeight(px, pz)
        positions.push(px, pyTop, pz)
        uvs.push(u * 4.0, 1.0)
        positions.push(px, yBot, pz)
        uvs.push(u * 4.0, 0.0)
      }
      for (let i = 0; i < len - 1; i++) {
        const a = base + i * 2
        const b = a + 1
        const c = a + 2
        const d = a + 3
        indices.push(a, b, c, c, b, d)
      }
    }

    const fPts = []
    for (let i = 0; i <= 64; i++) fPts.push([xMin + (xMax - xMin) * (i / 64), zMax])
    addStrip(fPts, 0, 1)

    const lPts = []
    for (let i = 0; i <= 36; i++) lPts.push([xMin, zMin + (zMax - zMin) * (i / 36)])
    addStrip(lPts, -1, 0)

    const rPts = []
    for (let i = 0; i <= 36; i++) rPts.push([xMax, zMax - (zMax - zMin) * (i / 36)])
    addStrip(rPts, 1, 0)

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    geo.setIndex(indices)
    geo.computeVertexNormals()
    return geo
  }

  const soilWallMat = shaders.bindPbrMaps(
    new THREE.MeshStandardMaterial({
      roughness: 1.0,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
    'sand',
    { normalScale: 0.8 },
  )
  shaders.patches.patchMaterial(soilWallMat, 'tank_soil_strata_v1', {
    uniforms: subThemeUniforms,
    vertex: [
      ['#include <common>', 'varying vec2 vSoilUv; varying highp vec3 vSoilPos;'],
      ['#include <project_vertex>', 'vSoilUv = uv; vSoilPos = position;'],
    ],
    fragment: [
      ['#include <common>', 'uniform vec3 uDeep, uMid, uSand;\nvarying vec2 vSoilUv;\nvarying highp vec3 vSoilPos;'],
      [
        '#include <color_fragment>',
        [
          '{',
          '  float yFrac = clamp(vSoilUv.y, 0.0, 1.0);',
          '  float riverCurve = sin(vSoilPos.z * 1.45) * 0.48;',
          '  float pathMask = smoothstep(0.72, 0.16, abs(vSoilPos.x - riverCurve) - 0.12) * smoothstep(-0.85, 0.95, vSoilPos.z);',
          '  float gFine = fract(sin(dot(floor(vSoilPos.xy * 110.0 + vSoilPos.zy * 75.0), vec2(127.1, 311.7))) * 43758.5453);',
          '  float gMed = fract(sin(dot(floor(vSoilPos.xy * 42.0 + vSoilPos.zy * 33.0), vec2(41.7, 289.3))) * 43758.5453);',
          '  float granule = 0.78 + gFine * 0.28 + (gMed - 0.5) * 0.24;',
          '  float strataWave = sin(vSoilPos.x * 3.8 + vSoilPos.z * 2.6) * 0.05;',
          '  float yLayer = clamp(yFrac + strataWave, 0.0, 1.0);',
          '  vec3 baseGravel = mix(uDeep * 0.42, uDeep * 0.72, smoothstep(0.0, 0.34, yLayer));',
          '  vec3 aquasoil = mix(uDeep * 0.68, uDeep * 1.05, smoothstep(0.28, 0.72, yLayer));',
          '  vec3 topCap = mix(uMid * 0.95, uSand * 1.05, pathMask * 0.88);',
          '  vec3 strata = mix(baseGravel, aquasoil, smoothstep(0.22, 0.44, yLayer));',
          '  strata = mix(strata, topCap, smoothstep(0.68, 0.95, yLayer));',
          '  float powerSandSpeck = step(0.84, gMed) * (1.0 - smoothstep(0.18, 0.42, yLayer));',
          '  strata = mix(strata, vec3(0.45, 0.38, 0.30), powerSandSpeck * 0.45);',
          '  diffuseColor.rgb *= strata * granule * 1.35;',
          '}',
        ].join('\n'),
      ],
    ],
  })
  const soilWallMesh = new THREE.Mesh(buildSoilWallGeo(), soilWallMat)
  tankGroup.add(soilWallMesh)

  // ── 水體背玻璃微漸層（renderOrder = 1）──
  const backGlassMat = new THREE.ShaderMaterial({
    uniforms: {
      uTop: { value: new THREE.Color(0x16546b) },
      uBot: { value: new THREE.Color(0x09222e) },
      uClarity: { value: 0.9 },
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: [
      'uniform vec3 uTop, uBot; uniform float uClarity; varying vec2 vUv;',
      'void main(){',
      '  vec3 clean = mix(uBot, uTop, smoothstep(0.0, 1.0, vUv.y));',
      '  vec3 murky = mix(vec3(0.09, 0.16, 0.11), vec3(0.16, 0.28, 0.19), vUv.y);',
      '  vec3 col = mix(murky, clean, clamp(uClarity, 0.2, 1.0));',
      '  gl_FragColor = vec4(col, 0.92);',
      '}',
    ].join('\n'),
    transparent: true,
    depthWrite: false,
  })
  const backGlass = new THREE.Mesh(new THREE.PlaneGeometry(TANK_W - 0.02, TANK_H - 0.02), backGlassMat)
  backGlass.position.set(0, 0, -HALF_D + 0.015)
  backGlass.renderOrder = 1
  tankGroup.add(backGlass)

  // ── 7 道傾斜軟邊動態體積光束（God Rays，renderOrder = 2，角度與色溫聯動 TIME_STAGES）──
  const rayMeshes = []
  const rayMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0x99edff) },
      uAlpha: { value: 0.15 },
      uTime: { value: 0 },
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: [
      'uniform vec3 uColor; uniform float uAlpha, uTime; varying vec2 vUv;',
      'void main(){',
      '  float horiz = pow(max(0.0, sin(vUv.x * 3.14159265)), 1.35);',
      '  float vert = pow(max(0.0, 1.0 - vUv.y), 0.55) * smoothstep(0.0, 0.08, vUv.y);',
      '  float waveA = 0.78 + 0.22 * sin(vUv.x * 9.0 + uTime * 1.35 + vUv.y * 2.5);',
      '  float waveB = 0.85 + 0.15 * cos(vUv.x * 15.0 - uTime * 0.95);',
      '  float a = clamp(horiz * vert * uAlpha * waveA * waveB * 1.45, 0.0, 1.0);',
      '  if (!(a >= 0.0)) a = 0.0;',
      '  gl_FragColor = vec4(clamp(uColor * 1.45, vec3(0.0), vec3(8.0)), a);',
      '}',
    ].join('\n'),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  })
  for (let i = 0; i < 7; i++) {
    const r = new THREE.Mesh(new THREE.PlaneGeometry(0.76 + (i % 3) * 0.18, 2.75), rayMat)
    r.position.set(-2.25 + i * 0.75, 0.06, -0.55 + (i % 3) * 0.34)
    r.userData.baseTilt = (i - 3) * 0.026
    r.rotation.z = -0.14 + r.userData.baseTilt
    r.renderOrder = 2
    tankGroup.add(r)
    rayMeshes.push(r)
  }

  // ── 雙玻璃百合管（LatheGeometry 喇叭口）、加溫棒與細化器 ──
  const glassEquipMat = shaders.patches.makeGlassFresnelMat(THREE, {
    color: 0xe6fbff,
    baseOpacity: 0.16,
    edgeOpacity: 0.62,
    edgeColor: 0x8ef5e8,
    key: 'tank_equip_glass_v1',
  })
  // 左後出／入水百合管
  const inflowCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-HALF_W + 0.24, -0.85, -HALF_D + 0.22),
    new THREE.Vector3(-HALF_W + 0.24, HALF_H + 0.18, -HALF_D + 0.22),
    new THREE.Vector3(-HALF_W + 0.24, HALF_H + 0.28, -HALF_D + 0.04),
    new THREE.Vector3(-HALF_W + 0.24, HALF_H + 0.12, -HALF_D - 0.16),
  ])
  const inflowPipe = new THREE.Mesh(new THREE.TubeGeometry(inflowCurve, 18, 0.045, 10, false), glassEquipMat)
  inflowPipe.renderOrder = 2
  tankGroup.add(inflowPipe)
  const outflowCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-HALF_W + 0.44, HALF_H + 0.12, -HALF_D - 0.16),
    new THREE.Vector3(-HALF_W + 0.44, HALF_H + 0.28, -HALF_D + 0.04),
    new THREE.Vector3(-HALF_W + 0.44, WATER_TOP_Y - 0.14, -HALF_D + 0.22),
    new THREE.Vector3(-HALF_W + 0.56, WATER_TOP_Y - 0.18, -HALF_D + 0.24),
  ])
  const outflowPipe = new THREE.Mesh(new THREE.TubeGeometry(outflowCurve, 18, 0.042, 10, false), glassEquipMat)
  outflowPipe.renderOrder = 2
  tankGroup.add(outflowPipe)
  const lilyPts = [
    new THREE.Vector2(0.042, 0.0),
    new THREE.Vector2(0.048, 0.08),
    new THREE.Vector2(0.085, 0.17),
    new THREE.Vector2(0.155, 0.26),
    new THREE.Vector2(0.175, 0.29),
  ]
  const lilyBell = new THREE.Mesh(new THREE.LatheGeometry(lilyPts, 20), glassEquipMat)
  lilyBell.rotation.z = -Math.PI * 0.44
  lilyBell.position.set(-HALF_W + 0.56, WATER_TOP_Y - 0.18, -HALF_D + 0.24)
  lilyBell.renderOrder = 2
  tankGroup.add(lilyBell)

  // 右後變頻加溫棒＋LED 狀態環＋吸盤支架
  const heaterTube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.052, 0.052, 1.48, 14),
    new THREE.MeshStandardMaterial({ color: 0x1b232e, roughness: 0.25, metalness: 0.45, envMapIntensity: 1.2 }),
  )
  heaterTube.position.set(HALF_W - 0.26, -0.25, -HALF_D + 0.20)
  tankGroup.add(heaterTube)
  const heaterRingMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x10b981).multiplyScalar(1.4) })
  const heaterRing = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.014, 8, 18), heaterRingMat)
  heaterRing.rotation.x = Math.PI * 0.5
  heaterRing.position.set(HALF_W - 0.26, 0.22, -HALF_D + 0.20)
  tankGroup.add(heaterRing)

  // 右後底：白色陶瓷打氣細化器圓盤杯座（x = 2.15, z = -0.78）＋細導氣管
  const DIFF_X = 2.15
  const DIFF_Z = -0.78
  const DIFF_BASE_Y = substrateHeight(DIFF_X, DIFF_Z)
  const diffuserGroup = new THREE.Group()
  diffuserGroup.position.set(DIFF_X, DIFF_BASE_Y, DIFF_Z)
  const diffuserCup = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.095, 0.13, 20), glassEquipMat)
  diffuserCup.position.y = 0.05
  diffuserCup.renderOrder = 2
  diffuserGroup.add(diffuserCup)
  const diffuserRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.112, 0.012, 8, 22),
    new THREE.MeshStandardMaterial({ color: 0xe2eef5, roughness: 0.22, metalness: 0.05 }),
  )
  diffuserRim.rotation.x = Math.PI * 0.5
  diffuserRim.position.y = 0.115
  diffuserGroup.add(diffuserRim)
  const diffuserDisc = new THREE.Mesh(
    new THREE.CylinderGeometry(0.096, 0.096, 0.026, 20),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.58, metalness: 0.02, emissive: 0xdbeafe, emissiveIntensity: 0.12 }),
  )
  diffuserDisc.position.y = 0.104
  diffuserGroup.add(diffuserDisc)
  tankGroup.add(diffuserGroup)
  const airlineCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(DIFF_X, DIFF_BASE_Y + 0.02, DIFF_Z - 0.08),
    new THREE.Vector3(DIFF_X + 0.18, 0.0, -HALF_D + 0.16),
    new THREE.Vector3(DIFF_X + 0.24, HALF_H + 0.22, -HALF_D + 0.04),
    new THREE.Vector3(DIFF_X + 0.24, HALF_H + 0.12, -HALF_D - 0.12),
  ])
  const airlinePipe = new THREE.Mesh(new THREE.TubeGeometry(airlineCurve, 16, 0.014, 6, false), glassEquipMat)
  airlinePipe.renderOrder = 2
  tankGroup.add(airlinePipe)

  // ── 細化器上升螺旋氣泡幕（InstancedMesh, 120 顆, Fresnel 亮邊泡泡, renderOrder = 3）──
  const BUBBLE_COUNT = 120
  const bubbleGeo = new THREE.SphereGeometry(0.028, 10, 8)
  const bubbleMat = new THREE.ShaderMaterial({
    uniforms: {
      uCol: { value: new THREE.Color(0xdcf8ff) },
    },
    vertexShader: [
      'varying vec3 vN;',
      'varying vec3 vV;',
      'void main(){',
      '  vec4 lp = vec4(position, 1.0);',
      '  vec3 ln = normal;',
      '  #ifdef USE_INSTANCING',
      '    lp = instanceMatrix * lp;',
      '    ln = mat3(instanceMatrix) * ln;',
      '  #endif',
      '  vec4 mv = modelViewMatrix * lp;',
      '  vN = normalize(normalMatrix * ln);',
      '  vV = normalize(-mv.xyz);',
      '  gl_Position = projectionMatrix * mv;',
      '}',
    ].join('\n'),
    fragmentShader: [
      'uniform vec3 uCol;',
      'varying vec3 vN, vV;',
      'void main(){',
      '  float nv = clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0);',
      '  float fres = pow(max(0.0001, 1.0 - nv), 2.2);',
      '  vec3 col = mix(uCol * 0.85, vec3(1.15, 1.25, 1.3), fres);',
      '  gl_FragColor = vec4(col, mix(0.22, 0.86, fres));',
      '}',
    ].join('\n'),
    transparent: true,
    depthWrite: false,
  })
  const bubbleIM = new THREE.InstancedMesh(bubbleGeo, bubbleMat, BUBBLE_COUNT)
  bubbleIM.renderOrder = 3
  const bubbles = []
  const tmpObj = new THREE.Object3D()
  for (let i = 0; i < BUBBLE_COUNT; i++) {
    bubbles.push({
      x: DIFF_X + (Math.random() - 0.5) * 0.12,
      y: DIFF_BASE_Y + 0.12 + Math.random() * (WATER_TOP_Y - DIFF_BASE_Y - 0.18),
      z: DIFF_Z + (Math.random() - 0.5) * 0.12,
      vy: 0.42 + Math.random() * 0.35,
      speed: 0.62 + Math.random() * 0.78,
      size: 0.34 + Math.random() * 0.82,
      phase: Math.random() * Math.PI * 2,
      wobPhase: Math.random() * Math.PI * 2,
      spreadAng: Math.random() * Math.PI * 2,
      spiralR: 0.025 + Math.random() * 0.055,
      surfTimer: 0,
      surfDur: 0,
      surfX: DIFF_X,
      surfZ: DIFF_Z,
      surfVx: 0,
      surfVz: 0,
    })
  }
  tankGroup.add(bubbleIM)

  // ── 破泡水面物理：柔和雙波峰折射毛細漣漪（Capillary Ripple，玻璃壁內裁切與接觸回波）＋拋物線微水珠噴濺 ──
  const RIPPLE_COUNT = 36
  const rippleGeo = new THREE.PlaneGeometry(0.14, 0.14)
  rippleGeo.rotateX(-Math.PI * 0.5)
  const rippleLives = new Float32Array(RIPPLE_COUNT)
  rippleLives.fill(1)
  if (typeof THREE.InstancedBufferAttribute === 'function') {
    rippleGeo.setAttribute('aLife', new THREE.InstancedBufferAttribute(rippleLives, 1))
  }
  const rippleMat = new THREE.ShaderMaterial({
    uniforms: {
      uHalfXZ: { value: new THREE.Vector2(HALF_W - 0.035, HALF_D - 0.035) },
    },
    vertexShader: [
      'attribute float aLife;',
      'varying float vLife;',
      'varying vec2 vLocalXZ;',
      'varying vec2 vWorldXZ;',
      'void main(){',
      '  vLife = aLife;',
      '  vLocalXZ = position.xz;',
      '  vec4 lp = vec4(position, 1.0);',
      '  #ifdef USE_INSTANCING',
      '    lp = instanceMatrix * lp;',
      '  #endif',
      '  vWorldXZ = lp.xz;',
      '  gl_Position = projectionMatrix * modelViewMatrix * lp;',
      '}',
    ].join('\n'),
    fragmentShader: [
      'uniform vec2 uHalfXZ;',
      'varying float vLife;',
      'varying vec2 vLocalXZ;',
      'varying vec2 vWorldXZ;',
      'void main(){',
      '  if (vLife >= 0.999) discard;',
      '  float u = length(vLocalXZ) / 0.07;',
      '  if (u > 1.0) discard;',
      '  vec2 wallGap = uHalfXZ - abs(vWorldXZ);',
      '  float wallDist = min(wallGap.x, wallGap.y);',
      '  float wallClip = smoothstep(-0.005, 0.035, wallDist);',
      '  if (wallClip <= 0.002) discard;',
      '  float crest1 = exp(-pow((u - 0.84) / 0.058, 2.0));',
      '  float crest2 = exp(-pow((u - 0.55) / 0.052, 2.0)) * 0.48 * (1.0 - vLife * 0.35);',
      '  float trough = exp(-pow((u - 0.70) / 0.056, 2.0)) * 0.34;',
      '  float wallRim = (crest1 + crest2) * exp(-max(0.0, wallDist) * 28.0) * 0.45;',
      '  float fade = smoothstep(0.0, 0.10, vLife) * pow(max(0.0, 1.0 - vLife), 1.65);',
      '  float crest = clamp(crest1 + crest2 + wallRim, 0.0, 1.2);',
      '  vec3 troughCol = vec3(0.05, 0.22, 0.32);',
      '  vec3 crestCol = vec3(0.58, 0.86, 0.95);',
      '  vec3 col = mix(troughCol, crestCol, clamp(crest / max(0.001, crest + trough), 0.0, 1.0));',
      '  float alpha = clamp((crest * 0.21 + trough * 0.08) * fade * wallClip, 0.0, 0.26);',
      '  if (alpha <= 0.003) discard;',
      '  gl_FragColor = vec4(col, alpha);',
      '}',
    ].join('\n'),
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  })
  const rippleIM = new THREE.InstancedMesh(rippleGeo, rippleMat, RIPPLE_COUNT)
  rippleIM.renderOrder = 5
  const ripples = []
  for (let i = 0; i < RIPPLE_COUNT; i++) {
    ripples.push({ active: false, x: 0, z: 0, life: 1, dur: 0.65, scale: 1 })
    tmpObj.scale.setScalar(0)
    tmpObj.updateMatrix()
    rippleIM.setMatrixAt(i, tmpObj.matrix)
  }
  rippleIM.instanceMatrix.needsUpdate = true
  tankGroup.add(rippleIM)
  let rippleCursor = 0
  function spawnSurfaceRipple(rx, rz, scale) {
    const r = ripples[rippleCursor]
    rippleCursor = (rippleCursor + 1) % RIPPLE_COUNT
    r.active = true
    r.x = rx
    r.z = rz
    r.life = 0
    r.dur = 0.56 + Math.random() * 0.34
    r.scale = scale || 1
  }

  const DROPLET_COUNT = 28
  const dropletGeo = new THREE.SphereGeometry(0.009, 6, 5)
  const dropletMat = new THREE.MeshBasicMaterial({ color: 0xbfefff, transparent: true, opacity: 0.52, depthWrite: false })
  const dropletIM = new THREE.InstancedMesh(dropletGeo, dropletMat, DROPLET_COUNT)
  dropletIM.renderOrder = 5
  const droplets = []
  for (let i = 0; i < DROPLET_COUNT; i++) {
    droplets.push({ active: false, x: 0, y: WATER_TOP_Y, z: 0, vx: 0, vy: 0, vz: 0, sz: 1 })
    tmpObj.scale.setScalar(0)
    tmpObj.updateMatrix()
    dropletIM.setMatrixAt(i, tmpObj.matrix)
  }
  dropletIM.instanceMatrix.needsUpdate = true
  tankGroup.add(dropletIM)
  let dropletCursor = 0
  function spawnBurstDroplets(dx, dz, count) {
    for (let k = 0; k < count; k++) {
      const d = droplets[dropletCursor]
      dropletCursor = (dropletCursor + 1) % DROPLET_COUNT
      const ang = Math.random() * Math.PI * 2
      const hSpd = 0.08 + Math.random() * 0.24
      d.active = true
      d.x = dx
      d.y = WATER_TOP_Y + 0.008
      d.z = dz
      d.vx = Math.cos(ang) * hSpd
      d.vy = 0.65 + Math.random() * 0.62
      d.vz = Math.sin(ang) * hSpd
      d.sz = 0.65 + Math.random() * 0.65
    }
  }

  // ── 微景深散景泡泡與懸浮微粒（160 顆 Points + 環流渦旋流場 + CoC 散景光圈 Shader, renderOrder = 3）──
  const BOKEH_COUNT = 160
  const bokehPos = new Float32Array(BOKEH_COUNT * 3)
  const bokehPhase = new Float32Array(BOKEH_COUNT)
  const bokehSize = new Float32Array(BOKEH_COUNT)
  const bokehKind = new Float32Array(BOKEH_COUNT)
  for (let i = 0; i < BOKEH_COUNT; i++) {
    bokehPos[i * 3] = (Math.random() - 0.5) * (TANK_W - 0.3)
    bokehPos[i * 3 + 1] = SUBSTRATE_BASE_Y + 0.14 + Math.random() * (WATER_TOP_Y - SUBSTRATE_BASE_Y - 0.22)
    bokehPos[i * 3 + 2] = (Math.random() - 0.5) * (TANK_D - 0.25)
    bokehPhase[i] = Math.random() * Math.PI * 2
    bokehSize[i] = i < 65 ? (0.65 + Math.random() * 0.95) : (0.35 + Math.random() * 0.65)
    bokehKind[i] = i < 65 ? 0.0 : 1.0
  }
  const bokehGeo = new THREE.BufferGeometry()
  bokehGeo.setAttribute('position', new THREE.BufferAttribute(bokehPos, 3))
  bokehGeo.setAttribute('aPhase', new THREE.BufferAttribute(bokehPhase, 1))
  bokehGeo.setAttribute('aSize', new THREE.BufferAttribute(bokehSize, 1))
  bokehGeo.setAttribute('aKind', new THREE.BufferAttribute(bokehKind, 1))

  const bokehMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uFocusDist: { value: 7.4 },
      uDpr: { value: maxDpr },
      uLightCol: { value: new THREE.Color(0xb8f3ff) },
      uClarity: { value: 0.92 },
      uFlowStrength: tankFlowUniforms.uFlowStrength,
    },
    vertexShader: [
      'attribute float aPhase, aSize, aKind;',
      'uniform highp float uTime;',
      'uniform float uFocusDist, uDpr, uFlowStrength;',
      'varying float vCoc, vKind, vAlpha;',
      'void main(){',
      '  vKind = aKind;',
      '  vec3 p = position;',
      '  float minY = -1.06;',
      '  float maxY = 1.30;',
      '  float spanY = maxY - minY;',
      '  float flowSpd = 0.24 + uFlowStrength * 0.65;',
      '  if (aKind < 0.5) {',
      '    float rise = mod((p.y - minY) + uTime * (0.14 + aSize * 0.05), spanY);',
      '    float hFrac = clamp(rise / spanY, 0.0, 1.0);',
      '    p.y = minY + rise;',
      '    p.x += sin(uTime * 1.4 + aPhase) * 0.05 + smoothstep(0.45, 0.95, hFrac) * 0.14 * uFlowStrength;',
      '    p.z += cos(uTime * 1.1 + aPhase * 1.3) * 0.04;',
      '  } else {',
      '    // 模擬左後百合管出水 -> 頂層向右 -> 右壁下沉 -> 底砂回流之柔和環流渦旋',
      '    float orbit = aPhase + uTime * flowSpd * (0.28 + aSize * 0.12);',
      '    float radX = 0.55 + abs(p.x) * 0.72;',
      '    float radY = 0.42 + (0.35 + aSize * 0.25) * 0.52;',
      '    float cx = clamp(p.x * 0.35 + cos(orbit) * radX, -2.72, 2.72);',
      '    float cy = clamp(0.12 - sin(orbit) * radY + sin(uTime * 0.36 + aPhase) * 0.06, minY + 0.04, maxY - 0.04);',
      '    p.x = cx + sin(uTime * 0.85 + aPhase * 1.7) * 0.07;',
      '    p.y = cy;',
      '    p.z = clamp(p.z + cos(uTime * 0.44 + aPhase * 0.9) * 0.12 + sin(orbit) * 0.10, -1.12, 1.12);',
      '  }',
      '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
      '  float camDist = max(0.25, -mv.z);',
      '  float coc = clamp(abs(camDist - uFocusDist) * 0.45, 0.0, 1.0);',
      '  vCoc = coc;',
      '  vAlpha = smoothstep(0.0, 0.15, p.y - minY) * smoothstep(0.0, 0.12, maxY - p.y);',
      '  gl_PointSize = clamp((aSize * (1.0 + coc * 2.5) * uDpr * 22.0) / camDist, 2.0, 44.0);',
      '  gl_Position = projectionMatrix * mv;',
      '}',
    ].join('\n'),
    fragmentShader: [
      'uniform vec3 uLightCol; uniform float uClarity;',
      'varying float vCoc, vKind, vAlpha;',
      'void main(){',
      '  vec2 uv = gl_PointCoord * 2.0 - 1.0;',
      '  float r = length(uv);',
      '  if (r > 1.0) discard;',
      '  float sharpBubble = smoothstep(1.0, 0.66, r) * (0.28 + 0.72 * smoothstep(0.45, 0.86, r));',
      '  float sharpDust = smoothstep(1.0, 0.15, r);',
      '  float bokehRing = smoothstep(1.0, 0.62, r) * (0.45 + 0.55 * smoothstep(0.38, 0.88, r));',
      '  float sharpMask = mix(sharpBubble, sharpDust, vKind);',
      '  float shape = mix(sharpMask, bokehRing, vCoc);',
      '  float speck = (1.0 - vCoc) * (1.0 - vKind) * smoothstep(0.35, 0.05, length(uv - vec2(-0.28, 0.28)));',
      '  vec3 col = mix(uLightCol, vec3(1.18, 1.24, 1.30), speck * 0.8 + (1.0 - vKind) * 0.35);',
      '  float dustScale = mix(0.42, 0.22, uClarity);',
      '  float kindAlpha = mix(0.68, dustScale, vKind);',
      '  float a = shape * kindAlpha * mix(1.0, 0.32, vCoc) * vAlpha;',
      '  gl_FragColor = vec4(col, a);',
      '}',
    ].join('\n'),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  const bokehPoints = new THREE.Points(bokehGeo, bokehMat)
  bokehPoints.renderOrder = 3
  tankGroup.add(bokehPoints)

  // ── 高精度波動水面半月板（64×28, 4 組毛細波＋擴散漣漪＋Fresnel＋LED 高光＋表面張力半月板線, renderOrder = 4）──
  const waterSurfaceMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0x7be3f5) },
      uLedCol: { value: new THREE.Color(0xeefaff) },
      uSunDir: { value: new THREE.Vector3(0.45, 0.85, 0.35).normalize() },
      uRippleT: { value: 10.0 },
      uRipplePos: { value: new THREE.Vector2(0, 0) },
    },
    vertexShader: [
      'uniform highp float uTime;',
      'uniform float uRippleT;',
      'uniform vec2 uRipplePos;',
      'varying vec2 vUv;',
      'varying vec3 vWorldPos;',
      'varying vec3 vWaveN;',
      'varying float vWaveH;',
      'void main(){',
      '  vUv = uv;',
      '  vec3 p = position;',
      '  float wx = p.x, wy = p.y;',
      '  float ph1 = wx * 2.5 + wy * 0.8 + uTime * 1.95;',
      '  float ph2 = wx * -1.4 + wy * 3.2 - uTime * 1.55;',
      '  float ph3 = wx * 4.2 + wy * 2.7 + uTime * 2.65;',
      '  float ph4 = wx * -3.1 + wy * -3.9 + uTime * 2.15;',
      '  float w = sin(ph1) * 0.015 + cos(ph2) * 0.012 + sin(ph3) * 0.006 + cos(ph4) * 0.005;',
      '  float dpdx = cos(ph1) * 2.5 * 0.015 - sin(ph2) * (-1.4) * 0.012 + cos(ph3) * 4.2 * 0.006 - sin(ph4) * (-3.1) * 0.005;',
      '  float dpdy = cos(ph1) * 0.8 * 0.015 - sin(ph2) * 3.2 * 0.012 + cos(ph3) * 2.7 * 0.006 - sin(ph4) * (-3.9) * 0.005;',
      '  vec2 rVec = p.xy - uRipplePos;',
      '  float d = length(rVec);',
      '  if (uRippleT < 4.5) {',
      '    float env = exp(-d * 1.05 - uRippleT * 1.35) * 0.052;',
      '    float rPh = d * 14.0 - uRippleT * 10.5;',
      '    w += sin(rPh) * env;',
      '    float dr = cos(rPh) * 14.0 * env / max(0.05, d);',
      '    dpdx += dr * rVec.x;',
      '    dpdy += dr * rVec.y;',
      '  }',
      '  p.z += w;',
      '  vWaveH = w;',
      '  vec3 localN = normalize(vec3(-dpdx, -dpdy, 1.0));',
      '  vec4 wp = modelMatrix * vec4(p, 1.0);',
      '  vWorldPos = wp.xyz;',
      '  vWaveN = normalize(mat3(modelMatrix) * localN);',
      '  gl_Position = projectionMatrix * viewMatrix * wp;',
      '}',
    ].join('\n'),
    fragmentShader: [
      'uniform vec3 uColor, uLedCol, uSunDir;',
      'varying vec2 vUv;',
      'varying vec3 vWorldPos, vWaveN;',
      'varying float vWaveH;',
      'void main(){',
      '  vec3 N = normalize(vWaveN);',
      '  if (!gl_FrontFacing) N = -N;',
      '  vec3 V = normalize(cameraPosition - vWorldPos);',
      '  float nv = clamp(dot(N, V), 0.0, 1.0);',
      '  float fres = 0.04 + 0.96 * pow(max(0.0001, 1.0 - nv), 4.4);',
      '  vec3 R = reflect(-V, N);',
      '  float ledBand = smoothstep(0.45, 0.08, abs(R.z)) * smoothstep(0.0, 0.35, abs(R.y)) * smoothstep(0.95, 0.3, abs(R.x));',
      '  vec3 H = normalize(V + normalize(uSunDir));',
      '  float sunSpec = pow(max(0.0001, dot(N, H)), 140.0) * 1.45;',
      '  float edgeX = min(vUv.x, 1.0 - vUv.x) * 6.0;',
      '  float edgeY = min(vUv.y, 1.0 - vUv.y) * 2.6;',
      '  float wallDist = min(edgeX, edgeY);',
      '  float meniscus = smoothstep(0.11, 0.0, wallDist);',
      '  vec3 baseCol = mix(uColor * 0.62, uLedCol * 0.92, fres * 0.72);',
      '  vec3 col = baseCol + uLedCol * (ledBand * 0.95 + sunSpec) + vec3(0.75, 1.0, 0.98) * meniscus * 0.78;',
      '  col = min(col, vec3(10.0));',
      '  float alpha = clamp(mix(0.28, 0.66, fres) + meniscus * 0.42 + ledBand * 0.25, 0.18, 0.90);',
      '  gl_FragColor = vec4(col, alpha);',
      '}',
    ].join('\n'),
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  const waterSurface = new THREE.Mesh(new THREE.PlaneGeometry(TANK_W - 0.04, TANK_D - 0.04, 64, 28), waterSurfaceMat)
  waterSurface.rotation.x = -Math.PI * 0.5
  waterSurface.position.set(0, WATER_TOP_Y, 0)
  waterSurface.renderOrder = 4
  tankGroup.add(waterSurface)

  // ── 下沉飼料顆粒 Pool ──
  const pellets = []
  const pelletGeo = new THREE.SphereGeometry(0.036, 7, 6)
  pelletGeo.userData.shared = true
  const pelletMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.7 })
  pelletMat.userData.shared = true
  function spawnFoodPellets(count) {
    for (let i = 0; i < count; i++) {
      if (pellets.length >= 28) break
      const m = new THREE.Mesh(pelletGeo, pelletMat)
      const px = (Math.random() - 0.5) * 3.8
      const pz = (Math.random() - 0.5) * 1.3
      m.position.set(px, WATER_TOP_Y - 0.04, pz)
      tankGroup.add(m)
      pellets.push({ mesh: m, vy: 0.24 + Math.random() * 0.14, phase: Math.random() * 6.28, life: 12 })
    }
    waterSurfaceMat.uniforms.uRippleT.value = 0
    waterSurfaceMat.uniforms.uRipplePos.value.set((Math.random() - 0.5) * 2.2, 0)
  }

  // ── 造景（4 種幾何水草 + 沉木/青龍石/龍王石/珊瑚/陶罐）與動態釋放 ──
  const decorGroup = new THREE.Group()
  tankGroup.add(decorGroup)
  const pearlGroup = new THREE.Group()
  tankGroup.add(pearlGroup)
  const eggGroup = new THREE.Group()
  tankGroup.add(eggGroup)
  const pearlHitMeshes = []
  const decorHitTargets = []
  const hardscapeObstacles = []

  function clearGroupAndDispose(g) {
    while (g.children.length > 0) {
      const ch = g.children[0]
      g.remove(ch)
      shaders.disposeGroup(ch)
    }
  }

  // 合併靜態多葉幾何工具（保留局部 y >= 0 根部鎖定底砂）
  function mergeIndexedGeos(geos) {
    let totalV = 0, totalI = 0
    let hasColor = true
    for (let gIdx = 0; gIdx < geos.length; gIdx++) {
      const g = geos[gIdx]
      totalV += g.attributes.position.count
      totalI += g.index ? g.index.count : g.attributes.position.count
      if (!g.attributes.color) hasColor = false
    }
    const pos = new Float32Array(totalV * 3)
    const nrm = new Float32Array(totalV * 3)
    const uvs = new Float32Array(totalV * 2)
    const col = hasColor ? new Float32Array(totalV * 3) : null
    const idx = new Uint32Array(totalI)
    let vOff = 0, iOff = 0
    for (let gIdx = 0; gIdx < geos.length; gIdx++) {
      const g = geos[gIdx]
      const p = g.attributes.position
      const n = g.attributes.normal
      const u = g.attributes.uv
      const c = g.attributes.color
      for (let i = 0; i < p.count; i++) {
        const vi = (vOff + i) * 3
        pos[vi] = p.getX(i); pos[vi + 1] = p.getY(i); pos[vi + 2] = p.getZ(i)
        nrm[vi] = n.getX(i); nrm[vi + 1] = n.getY(i); nrm[vi + 2] = n.getZ(i)
        if (col && c) { col[vi] = c.getX(i); col[vi + 1] = c.getY(i); col[vi + 2] = c.getZ(i) }
        const ui = (vOff + i) * 2
        uvs[ui] = u ? u.getX(i) : 0; uvs[ui + 1] = u ? u.getY(i) : 0
      }
      if (g.index) {
        const gi = g.index
        for (let i = 0; i < gi.count; i++) idx[iOff + i] = gi.getX(i) + vOff
        iOff += gi.count
      } else {
        for (let i = 0; i < p.count; i++) idx[iOff + i] = vOff + i
        iOff += p.count
      }
      vOff += p.count
      g.dispose()
    }
    const out = new THREE.BufferGeometry()
    out.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3))
    out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2))
    if (col) out.setAttribute('color', new THREE.BufferAttribute(col, 3))
    out.setIndex(new THREE.BufferAttribute(idx, 1))
    out.userData.shared = true
    return out
  }

  function makeLeafBladeGeo(w, h, segW, segH, archZ, twistAmp, waveAmp, rotY, tiltX, offX, offZ, botCol, topCol) {
    const geo = new THREE.PlaneGeometry(w, h, segW, segH)
    geo.translate(0, h * 0.5, 0)
    const p = geo.attributes.position
    const cols = botCol && topCol ? new Float32Array(p.count * 3) : null
    const cTmp = new THREE.Color()
    const mRot = new THREE.Matrix4()
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(tiltX, rotY, 0, 'YXZ'))
    mRot.compose(new THREE.Vector3(offX || 0, 0, offZ || 0), q, new THREE.Vector3(1, 1, 1))
    for (let i = 0; i < p.count; i++) {
      const lx = p.getX(i), ly = p.getY(i)
      const f = Math.max(0, Math.min(1, ly / h))
      // 葉片輪廓收窄（葉柄與葉尖）
      const widthScale = w > 0.12
        ? Math.sin(Math.pow(f, 0.72) * Math.PI) * 0.92 + 0.12 * (1 - f)
        : (1 - f * 0.55)
      let nx = lx * widthScale
      let ny = ly
      let nz = Math.sin(f * Math.PI * 0.85) * archZ * f + Math.sin(f * Math.PI * 6.0) * waveAmp * (1 - Math.abs(lx / Math.max(0.01, w * 0.5)) * 0.3)
      if (twistAmp) {
        const tw = f * twistAmp
        const rx = nx * Math.cos(tw) - nz * Math.sin(tw)
        const rz = nx * Math.sin(tw) + nz * Math.cos(tw)
        nx = rx; nz = rz
      }
      const v = new THREE.Vector3(nx, ny, nz).applyMatrix4(mRot)
      // 保持根部接觸點在 y = 0
      if (f < 0.02) v.y = 0
      p.setXYZ(i, v.x, Math.max(0, v.y), v.z)
      if (cols) {
        cTmp.copy(botCol).lerp(topCol, Math.pow(f, 0.85))
        cols[i * 3] = cTmp.r; cols[i * 3 + 1] = cTmp.g; cols[i * 3 + 2] = cTmp.b
      }
    }
    if (cols) geo.setAttribute('color', new THREE.BufferAttribute(cols, 3))
    geo.computeVertexNormals()
    return geo
  }

  function buildPlantProto(decorId) {
    const blades = []
    if (decorId === 'amazon_sword') {
      const cBot = new THREE.Color('#165a2d'), cTop = new THREE.Color('#5be07d')
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * Math.PI * 2 + (i % 2) * 0.18
        const h = 0.72 + (i % 3) * 0.19
        const tilt = 0.22 + (i % 3) * 0.13
        blades.push(makeLeafBladeGeo(0.22, h, 3, 10, 0.18, 0.2, 0.0, a, tilt, Math.cos(a) * 0.03, Math.sin(a) * 0.03, cBot, cTop))
      }
      return { geo: mergeIndexedGeos(blades), h: 1.08, swayAmp: 0.11, sssCol: '#86efac' }
    }
    if (decorId === 'vallisneria') {
      const cBot = new THREE.Color('#14532d'), cTop = new THREE.Color('#86efac')
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2
        const r = 0.03 + (i % 3) * 0.04
        const h = 1.15 + (i % 4) * 0.20
        blades.push(makeLeafBladeGeo(0.085, h, 2, 14, 0.16, 2.2 + (i % 2) * 0.6, 0.0, a, 0.08 + (i % 3) * 0.05, Math.cos(a) * r, Math.sin(a) * r, cBot, cTop))
      }
      return { geo: mergeIndexedGeos(blades), h: 1.75, swayAmp: 0.19, sssCol: '#a7f3d0' }
    }
    if (decorId === 'java_fern') {
      const cBot = new THREE.Color('#114b27'), cTop = new THREE.Color('#34d399')
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2
        const h = 0.58 + (i % 3) * 0.14
        blades.push(makeLeafBladeGeo(0.14, h, 2, 10, 0.14, 0.35, 0.014, a, 0.24 + (i % 2) * 0.16, Math.cos(a) * 0.04, Math.sin(a) * 0.04, cBot, cTop))
      }
      return { geo: mergeIndexedGeos(blades), h: 0.88, swayAmp: 0.09, sssCol: '#6ee7b7' }
    }
    // red_ludwigia（多節挺立紅莖＋對生卵圓葉片，頂葉酒紅亮橘、下葉橄欖綠）
    const cStem = new THREE.Color('#7f1d1d')
    const cLow = new THREE.Color('#4d7c0f'), cHigh = new THREE.Color('#fb7185')
    for (let st = 0; st < 4; st++) {
      const sx = (st - 1.5) * 0.09
      const sz = ((st % 2) - 0.5) * 0.11
      const sh = 0.85 + (st % 2) * 0.22
      const stemGeo = new THREE.CylinderGeometry(0.012, 0.016, sh, 6, 8)
      stemGeo.translate(sx, sh * 0.5, sz)
      const sCol = new Float32Array(stemGeo.attributes.position.count * 3)
      for (let k = 0; k < stemGeo.attributes.position.count; k++) {
        sCol[k * 3] = cStem.r; sCol[k * 3 + 1] = cStem.g; sCol[k * 3 + 2] = cStem.b
      }
      stemGeo.setAttribute('color', new THREE.BufferAttribute(sCol, 3))
      blades.push(stemGeo)
      const nodes = 5
      for (let n = 1; n <= nodes; n++) {
        const nf = n / nodes
        const ny = nf * sh * 0.92
        const lCol = cLow.clone().lerp(cHigh, nf)
        for (const side of [-1, 1]) {
          const lf = new THREE.PlaneGeometry(0.085, 0.14, 2, 4)
          lf.translate(0, 0.07, 0)
          const lp = lf.attributes.position
          const lc = new Float32Array(lp.count * 3)
          const ang = (n * 1.15) + (side > 0 ? 0 : Math.PI)
          const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.95, ang, 0, 'YXZ'))
          const m = new THREE.Matrix4().compose(new THREE.Vector3(sx, ny, sz), q, new THREE.Vector3(1, 1, 1))
          for (let k = 0; k < lp.count; k++) {
            const lx = lp.getX(k), ly = lp.getY(k)
            const ff = ly / 0.14
            const wScale = Math.sin(ff * Math.PI) * 1.05 + 0.15
            const v = new THREE.Vector3(lx * wScale, ly, Math.sin(ff * Math.PI) * 0.025).applyMatrix4(m)
            lp.setXYZ(k, v.x, v.y, v.z)
            lc[k * 3] = lCol.r; lc[k * 3 + 1] = lCol.g; lc[k * 3 + 2] = lCol.b
          }
          lf.setAttribute('color', new THREE.BufferAttribute(lc, 3))
          lf.computeVertexNormals()
          blades.push(lf)
        }
      }
    }
    return { geo: mergeIndexedGeos(blades), h: 1.1, swayAmp: 0.12, sssCol: '#fda4af' }
  }

  const PLANT_PROTOS = {}
  const PLANT_MATS = {}
  for (const pid of ['amazon_sword', 'vallisneria', 'java_fern', 'red_ludwigia']) {
    const proto = buildPlantProto(pid)
    PLANT_PROTOS[pid] = proto
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.44,
      metalness: 0.02,
      side: THREE.DoubleSide,
    })
    shaders.patches.addPlantSwayPatch(mat, 'tank_plant_' + pid, {
      uTime: plantTimeUniform,
      uSwayAmp: { value: proto.swayAmp },
      uPlantH: { value: proto.h },
      uBaseY: { value: 0.0 },
      uSssCol: { value: new THREE.Color(proto.sssCol) },
      uSssStr: { value: 0.32 },
      uFlowDir: tankFlowUniforms.uFlowDir,
      uFlowStrength: tankFlowUniforms.uFlowStrength,
      uTurbulence: tankFlowUniforms.uTurbulence,
    })
    mat.userData.shared = true
    PLANT_MATS[pid] = mat
  }

  // 變半徑分叉樹根掃掠幾何（支援端面封口 capEnds 與選用頂點色 AO）
  function buildTaperedBranchGeo(pts, rStart, rEnd, radSegs, tubSegs, capEnds, colorFn) {
    const curve = new THREE.CatmullRomCurve3(pts)
    const frames = curve.computeFrenetFrames(tubSegs, false)
    const positions = []
    const uvs = []
    const colors = colorFn ? [] : null
    const indices = []
    const stride = radSegs + 1
    const tmpCol = colorFn ? new THREE.Color() : null

    const pushRing = (p, N, B, rBase, t, isPole) => {
      for (let j = 0; j <= radSegs; j++) {
        const th = (j / radSegs) * Math.PI * 2
        const knot = isPole ? 1.0 : 1 + Math.sin(th * 3 + t * 9) * 0.12 + Math.cos(th * 2 - t * 6) * 0.08
        const rr = isPole ? 0.0 : Math.max(0.004, rBase * knot)
        const cos = Math.cos(th), sin = Math.sin(th)
        const vx = p.x + rr * (cos * N.x + sin * B.x)
        const vy = p.y + rr * (cos * N.y + sin * B.y)
        const vz = p.z + rr * (cos * N.z + sin * B.z)
        positions.push(vx, vy, vz)
        uvs.push(j / radSegs, t * 2.5)
        if (colors && tmpCol) {
          tmpCol.set(colorFn(t, th, vx, vy, vz))
          colors.push(tmpCol.r, tmpCol.g, tmpCol.b)
        }
      }
    }

    const t0 = curve.getTangentAt(0).normalize()
    const t1 = curve.getTangentAt(1).normalize()
    let ringCount = tubSegs + 1
    if (capEnds) {
      const pStart = curve.getPointAt(0).clone().addScaledVector(t0, -rStart * 0.42)
      pushRing(pStart, frames.normals[0], frames.binormals[0], 0, 0, true)
      ringCount += 1
    }
    for (let i = 0; i <= tubSegs; i++) {
      const t = i / tubSegs
      const p = curve.getPointAt(t)
      const rBase = rStart * (1 - t) + rEnd * t
      pushRing(p, frames.normals[i], frames.binormals[i], rBase, t, false)
    }
    if (capEnds) {
      const pEnd = curve.getPointAt(1).clone().addScaledVector(t1, rEnd * 0.48)
      pushRing(pEnd, frames.normals[tubSegs], frames.binormals[tubSegs], 0, 1, true)
      ringCount += 1
    }

    for (let i = 0; i < ringCount - 1; i++) {
      for (let j = 0; j < radSegs; j++) {
        const a = i * stride + j
        const b = a + stride
        const c = a + 1
        const d = b + 1
        indices.push(a, c, b, c, d, b)
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    if (colors) geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    geo.setIndex(indices)
    geo.computeVertexNormals()
    const nrm = geo.attributes.normal
    if (capEnds) {
      for (let j = 0; j <= radSegs; j++) {
        nrm.setXYZ(j, -t0.x, -t0.y, -t0.z)
        const endIdx = (ringCount - 1) * stride + j
        nrm.setXYZ(endIdx, t1.x, t1.y, t1.z)
      }
    }
    // 焊接圓周接縫法線
    for (let r = 0; r < ringCount; r++) {
      const i0 = r * stride
      const i1 = r * stride + radSegs
      const ax = nrm.getX(i0) + nrm.getX(i1)
      const ay = nrm.getY(i0) + nrm.getY(i1)
      const az = nrm.getZ(i0) + nrm.getZ(i1)
      const l = Math.hypot(ax, ay, az) || 1
      nrm.setXYZ(i0, ax / l, ay / l, az / l)
      nrm.setXYZ(i1, ax / l, ay / l, az / l)
    }
    geo.userData.shared = true
    return geo
  }

  // 共用沉木、青龍石、龍王石、珊瑚、海葵與赤陶罐 PBR 材質（透過 shaders.bindPbrMaps 支援 CC0 貼圖水合）
  const driftwoodMat = shaders.bindPbrMaps(
    new THREE.MeshStandardMaterial({
      color: 0xa47a5c,
      vertexColors: true,
      roughness: 1.0,
      metalness: 0.02,
      envMapIntensity: 0.42,
    }),
    'driftwood',
    { normalScale: 0.85 },
  )
  shaders.patches.addWorldCausticsPatch(driftwoodMat, 'tank_dw_caust_v1', tankCausticUniforms, {
    waterLineY: WATER_TOP_Y,
    wetBand: 0.14,
    wetDarken: 0.72,
    wetRough: 0.62,
    strength: 1.25,
  })
  driftwoodMat.userData.shared = true

  const seiryuMat = shaders.bindPbrMaps(
    new THREE.MeshStandardMaterial({
      color: 0xd4dde6,
      vertexColors: true,
      roughness: 1.0,
      metalness: 0.03,
      envMapIntensity: 0.52,
    }),
    'seiryu',
    { normalScale: 0.78 },
  )
  shaders.patches.addWorldCausticsPatch(seiryuMat, 'tank_seiryu_caust_v1', tankCausticUniforms, {
    waterLineY: WATER_TOP_Y,
    wetBand: 0.14,
    wetDarken: 0.76,
    wetRough: 0.50,
    strength: 1.25,
  })
  seiryuMat.userData.shared = true

  const dragonMat = shaders.bindPbrMaps(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 1.0,
      metalness: 0.03,
      envMapIntensity: 0.52,
    }),
    'dragon',
    { normalScale: 0.82 },
  )
  shaders.patches.addWorldCausticsPatch(dragonMat, 'tank_dragon_caust_v1', tankCausticUniforms, {
    waterLineY: WATER_TOP_Y,
    wetBand: 0.14,
    wetDarken: 0.76,
    wetRough: 0.54,
    strength: 1.25,
  })
  dragonMat.userData.shared = true

  const coralMat = shaders.bindPbrMaps(
    new THREE.MeshStandardMaterial({
      color: 0xf472b6,
      roughness: 0.62,
      metalness: 0.04,
      emissive: 0xf472b6,
      emissiveIntensity: 0.12,
    }),
    'coral',
    { keepRoughness: true, normalScale: 0.85 },
  )
  shaders.patches.addWorldCausticsPatch(coralMat, 'tank_coral_caust_v1', tankCausticUniforms, { strength: 0.85 })
  coralMat.userData.shared = true

  const amphoraMat = shaders.bindPbrMaps(
    new THREE.MeshStandardMaterial({
      color: 0xe6baa4,
      roughness: 1.0,
      metalness: 0.02,
    }),
    'terracotta',
    { normalScale: 0.95 },
  )
  shaders.patches.addWorldCausticsPatch(amphoraMat, 'tank_pot_caust_v1', tankCausticUniforms, { strength: 0.95 })
  amphoraMat.userData.shared = true

  const amphoraInnerMat = new THREE.MeshStandardMaterial({
    color: 0x160d09,
    roughness: 0.96,
    metalness: 0.0,
    side: THREE.DoubleSide,
  })
  amphoraInnerMat.userData.shared = true

  const amphoraSkirtMat = shaders.bindPbrMaps(
    new THREE.MeshStandardMaterial({
      color: 0xc2ab82,
      roughness: 1.0,
      metalness: 0.0,
    }),
    'sand',
    { normalScale: 0.8 },
  )
  shaders.patches.addWorldCausticsPatch(amphoraSkirtMat, 'tank_pot_skirt_caust_v1', tankCausticUniforms, {
    strength: 1.25,
    scale: 1.6,
  })
  amphoraSkirtMat.userData.shared = true

  const anubMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.34,
    side: THREE.DoubleSide,
  })
  shaders.patches.addPlantSwayPatch(anubMat, 'tank_anub_sway_v1', {
    uTime: plantTimeUniform,
    uSwayAmp: { value: 0.032 },
    uPlantH: { value: 0.22 },
    uBaseY: { value: 0.0 },
    uSssCol: { value: new THREE.Color('#6ee7b7') },
    uSssStr: { value: 0.24 },
    uFlowDir: tankFlowUniforms.uFlowDir,
    uFlowStrength: tankFlowUniforms.uFlowStrength,
    uTurbulence: tankFlowUniforms.uTurbulence,
  })
  shaders.patches.addWorldCausticsPatch(anubMat, 'tank_anub_caust_v2', tankCausticUniforms, { strength: 0.65 })
  anubMat.userData.shared = true

  const mossCushionMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.84,
    metalness: 0.0,
  })
  shaders.patches.addWorldCausticsPatch(mossCushionMat, 'tank_moss_caust_v1', tankCausticUniforms, { strength: 0.55 })
  mossCushionMat.userData.shared = true

  const ANUBIAS_LEAF_GEO = makeLeafBladeGeo(0.11, 0.19, 2, 5, 0.06, 0.15, 0.0, 0, 0.55, 0, 0, new THREE.Color('#0f4421'), new THREE.Color('#34a853'))
  ANUBIAS_LEAF_GEO.userData.shared = true

  const MOSS_CLUSTER_GEO = (() => {
    const tufts = []
    const cDark = new THREE.Color('#133d1e')
    const cTip = new THREE.Color('#3f9142')
    const specs = [
      [0, 0.008, 0, 0.072, 0.62],
      [-0.045, 0.004, 0.025, 0.052, 0.55],
      [0.048, 0.004, -0.022, 0.050, 0.58],
      [0.014, 0.012, 0.042, 0.046, 0.66],
      [-0.022, 0.010, -0.038, 0.044, 0.64],
    ]
    for (let i = 0; i < specs.length; i++) {
      const [ox, oy, oz, rad, sqY] = specs[i]
      const sg = new THREE.SphereGeometry(rad, 8, 6)
      sg.scale(1.25, sqY, 1.08)
      sg.translate(ox, oy, oz)
      const sp = sg.attributes.position
      const cols = new Float32Array(sp.count * 3)
      const tmp = new THREE.Color()
      for (let k = 0; k < sp.count; k++) {
        const yf = Math.max(0, Math.min(1, (sp.getY(k) + rad * 0.4) / (rad * 1.4)))
        tmp.copy(cDark).lerp(cTip, Math.pow(yf, 0.85))
        cols[k * 3] = tmp.r; cols[k * 3 + 1] = tmp.g; cols[k * 3 + 2] = tmp.b
      }
      sg.setAttribute('color', new THREE.BufferAttribute(cols, 3))
      tufts.push(sg)
    }
    return mergeIndexedGeos(tufts)
  })()

  const coralForkMat = shaders.bindPbrMaps(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.60,
      metalness: 0.03,
      emissive: 0xf472b6,
      emissiveIntensity: 0.14,
    }),
    'coral',
    { keepRoughness: true, normalScale: 0.95 },
  )
  shaders.patches.addWorldCausticsPatch(coralForkMat, 'tank_coral_fork_caust_v1', tankCausticUniforms, { strength: 0.90 })
  coralForkMat.userData.shared = true

  const anemoneBaseMat = shaders.bindPbrMaps(
    new THREE.MeshStandardMaterial({
      color: 0x7c3aed,
      roughness: 0.42,
      metalness: 0.02,
      emissive: 0x4c1d95,
      emissiveIntensity: 0.18,
    }),
    'anemone',
    { keepRoughness: true, normalScale: 0.95 },
  )
  shaders.patches.addWorldCausticsPatch(anemoneBaseMat, 'tank_anemone_base_v1', tankCausticUniforms, { strength: 0.65 })
  anemoneBaseMat.userData.shared = true

  const anemoneMat = shaders.bindPbrMaps(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.36,
      metalness: 0.02,
      emissive: 0xc026d3,
      emissiveIntensity: 0.34,
    }),
    'anemone',
    { keepRoughness: true, normalScale: 0.72 },
  )
  shaders.patches.addPlantSwayPatch(anemoneMat, 'tank_anemone_v1', {
    uTime: plantTimeUniform,
    uSwayAmp: { value: 0.095 },
    uPlantH: { value: 0.50 },
    uBaseY: { value: 0.12 },
    uSssCol: { value: new THREE.Color('#f5d0fe') },
    uSssStr: { value: 0.54 },
    uFlowDir: tankFlowUniforms.uFlowDir,
    uFlowStrength: tankFlowUniforms.uFlowStrength,
    uTurbulence: tankFlowUniforms.uTurbulence,
  })
  anemoneMat.userData.shared = true

  // 共享硬景幾何原型（端面封口＋潮濕縫隙 AO 頂點色）：真實扭轉彎曲飽水沉木樹根
  const DRIFTWOOD_CURVES = [
    {
      pts: [
        new THREE.Vector3(-0.78, -0.05, 0.22),
        new THREE.Vector3(-0.46, 0.14, -0.04),
        new THREE.Vector3(-0.12, 0.38, -0.14),
        new THREE.Vector3(0.24, 0.62, 0.10),
        new THREE.Vector3(0.58, 0.86, 0.20),
        new THREE.Vector3(0.88, 1.04, -0.08),
      ],
      r0: 0.13,
      r1: 0.028,
    },
    {
      pts: [
        new THREE.Vector3(-0.22, 0.31, -0.08),
        new THREE.Vector3(-0.04, 0.58, 0.16),
        new THREE.Vector3(0.18, 0.84, 0.34),
        new THREE.Vector3(0.46, 1.06, 0.24),
      ],
      r0: 0.082,
      r1: 0.024,
    },
    {
      pts: [
        new THREE.Vector3(-0.40, 0.20, -0.02),
        new THREE.Vector3(-0.56, 0.44, -0.22),
        new THREE.Vector3(-0.72, 0.72, -0.16),
        new THREE.Vector3(-0.82, 0.96, -0.32),
      ],
      r0: 0.074,
      r1: 0.022,
    },
    {
      pts: [
        new THREE.Vector3(-0.34, 0.16, 0.02),
        new THREE.Vector3(-0.18, 0.06, 0.26),
        new THREE.Vector3(0.02, -0.02, 0.44),
        new THREE.Vector3(0.16, -0.08, 0.56),
      ],
      r0: 0.072,
      r1: 0.026,
    },
    {
      pts: [
        new THREE.Vector3(0.12, 0.52, 0.04),
        new THREE.Vector3(0.36, 0.42, -0.20),
        new THREE.Vector3(0.56, 0.18, -0.30),
        new THREE.Vector3(0.68, -0.04, -0.24),
      ],
      r0: 0.056,
      r1: 0.024,
    },
  ]
  const DRIFTWOOD_GEOS = DRIFTWOOD_CURVES.map((cfg, idx) => {
    const segs = idx === 0 ? 32 : idx < 3 ? 24 : 18
    const radS = idx === 0 ? 12 : idx < 4 ? 10 : 8
    return buildTaperedBranchGeo(cfg.pts, cfg.r0, cfg.r1, radS, segs, true, (t, th, _vx, vy) => {
      const wetRoot = Math.max(0, Math.min(1, (vy + 0.08) / 0.36))
      const crevice = (0.5 + 0.5 * Math.sin(th * 3 + t * 8)) * 0.16
      const junctionAo = idx > 0 ? Math.min(1, 0.62 + t * 0.55) : 1.0
      const shade = Math.max(0.45, Math.min(1.0, (0.64 + wetRoot * 0.36 - crevice) * junctionAo))
      return new THREE.Color(shade, shade * 0.94, shade * 0.88)
    })
  })

  function makeSculptedRockGeo(kind, radius) {
    const segW = 36, segH = 28
    const geo = new THREE.SphereGeometry(1, segW, segH)
    const p = geo.attributes.position
    const cols = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i)
      const len = Math.hypot(vx, vy, vz) || 1
      const nx = vx / len, ny = vy / len, nz = vz / len
      let disp = 1.0
      let crevice = 0.0
      if (kind === 'seiryu') {
        // 三尺度層理、中觀裂隙與基底砂接 AO
        const strata = Math.sin(nx * 5.2 + ny * 4.4) * 0.13 + Math.cos(nz * 4.8 - ny * 3.2) * 0.09
        const broad = Math.sin(nx * 2.1 + nz * 2.4) * 0.14 + Math.cos(ny * 2.6) * 0.08
        const crack = Math.pow(Math.max(0, 1 - Math.abs(Math.sin(nx * 7.8 - ny * 6.2 + nz * 4.5)) * 5.5), 2.0) * 0.09
        disp = 0.96 + strata + broad - crack
        crevice = crack * 3.2
        p.setXYZ(i, nx * 1.15 * disp * radius, ny * (ny > 0 ? 1.56 : 0.72) * disp * radius, nz * 0.82 * disp * radius)
      } else {
        // 龍王松皮石蜂窩侵蝕平滑位移 + 蝕孔暗部
        const cell = Math.sin(nx * 9.2) * Math.cos(ny * 8.4) * Math.sin(nz * 9.4)
        const pit = cell * cell * 0.22
        const macro = Math.sin(nx * 3.4 + nz * 4.2) * 0.13 + Math.cos(ny * 2.8) * 0.08
        disp = 0.98 + macro - pit
        crevice = pit * 1.5
        p.setXYZ(i, nx * 1.12 * disp * radius, ny * (ny > 0 ? 1.42 : 0.74) * disp * radius, nz * 0.86 * disp * radius)
      }
      const basalAo = ny < -0.1 ? Math.max(0.54, 1.0 + (ny + 0.1) * 0.52) : 1.0
      const shade = Math.max(0.50, Math.min(1.0, basalAo * (1.0 - crevice * 0.65)))
      cols[i * 3] = shade
      cols[i * 3 + 1] = shade * 0.99
      cols[i * 3 + 2] = shade * 0.97
    }
    geo.setAttribute('color', new THREE.BufferAttribute(cols, 3))
    geo.computeVertexNormals()
    // 焊接經度接縫 (u=0 與 u=1) 頂點法線，消除球體接縫線
    const nrm = geo.attributes.normal
    const stride = segW + 1
    for (let r = 0; r <= segH; r++) {
      const i0 = r * stride
      const i1 = r * stride + segW
      const ax = nrm.getX(i0) + nrm.getX(i1)
      const ay = nrm.getY(i0) + nrm.getY(i1)
      const az = nrm.getZ(i0) + nrm.getZ(i1)
      const l = Math.hypot(ax, ay, az) || 1
      nrm.setXYZ(i0, ax / l, ay / l, az / l)
      nrm.setXYZ(i1, ax / l, ay / l, az / l)
    }
    geo.userData.shared = true
    return geo
  }
  const SEIRYU_MAIN_GEO = makeSculptedRockGeo('seiryu', 0.40)
  const SEIRYU_SIDE_GEO = makeSculptedRockGeo('seiryu', 0.23)
  const DRAGON_MAIN_GEO = makeSculptedRockGeo('dragon', 0.39)
  const DRAGON_SIDE_GEO = makeSculptedRockGeo('dragon', 0.22)

  // 沉船陶罐（含輪製拉坯橫紋、深暗內腔內壁與沙裙包覆）
  const AMPHORA_GEO = (() => {
    const pts = []
    const steps = 26
    const profile = [
      [0.0, 0.01],
      [0.04, 0.10],
      [0.14, 0.20],
      [0.24, 0.25],
      [0.36, 0.23],
      [0.47, 0.105],
      [0.57, 0.088],
      [0.625, 0.132],
      [0.64, 0.114],
      [0.58, 0.072],
      [0.45, 0.075],
    ]
    const sampleR = (y) => {
      for (let i = 0; i < profile.length - 1; i++) {
        const y0 = profile[i][0], r0 = profile[i][1]
        const y1 = profile[i + 1][0], r1 = profile[i + 1][1]
        if ((y >= y0 && y <= y1) || (y <= y0 && y >= y1)) {
          const f = (y - y0) / (y1 - y0 || 1)
          return r0 + (r1 - r0) * f
        }
      }
      return 0.08
    }
    for (let i = 0; i <= steps; i++) {
      const y = (i / steps) * 0.635
      let r = sampleR(y)
      if (y > 0.06 && y < 0.56) r += Math.sin(y * 120) * 0.0032
      pts.push(new THREE.Vector2(r, y))
    }
    pts.push(new THREE.Vector2(0.132, 0.625))
    pts.push(new THREE.Vector2(0.112, 0.64))
    pts.push(new THREE.Vector2(0.072, 0.58))
    pts.push(new THREE.Vector2(0.070, 0.44))
    const g = new THREE.LatheGeometry(pts, 24)
    g.userData.shared = true
    return g
  })()
  const AMPHORA_INNER_GEO = new THREE.CylinderGeometry(0.068, 0.04, 0.16, 16, 1, false)
  AMPHORA_INNER_GEO.userData.shared = true
  const AMPHORA_COLLAR_GEO = new THREE.TorusGeometry(0.11, 0.018, 6, 16)
  AMPHORA_COLLAR_GEO.userData.shared = true
  const AMPHORA_HANDLE_GEOS = [-1, 1].map((sx) => {
    const hCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sx * 0.09, 0.56, 0),
      new THREE.Vector3(sx * 0.25, 0.52, 0),
      new THREE.Vector3(sx * 0.26, 0.36, 0),
      new THREE.Vector3(sx * 0.20, 0.28, 0),
    ])
    const hg = new THREE.TubeGeometry(hCurve, 12, 0.022, 7, false)
    hg.userData.shared = true
    return hg
  })
  const AMPHORA_SKIRT_GEO = (() => {
    const g = new THREE.SphereGeometry(0.32, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55)
    g.scale(1.35, 0.24, 0.92)
    g.userData.shared = true
    return g
  })()

  // 螢光海葵：輻射摺皺肉質口盤 + 一體成形觸手與發光球頭（消除球頭脫離 Bug）
  const ANEMONE_PEDAL_GEO = (() => {
    const radSegs = 28, ringSegs = 10
    const prof = [
      [0.0, 0.01],
      [0.02, 0.165],
      [0.08, 0.205],
      [0.14, 0.185],
      [0.175, 0.135],
      [0.155, 0.055],
      [0.135, 0.008],
    ]
    const pos = [], uvs = [], idx = []
    for (let j = 0; j < prof.length; j++) {
      const py = prof[j][0], pr = prof[j][1]
      const foldAmp = j >= 2 && j <= 5 ? 0.014 : 0.004
      for (let i = 0; i <= radSegs; i++) {
        const u = i / radSegs
        const th = u * Math.PI * 2
        const pleat = Math.sin(th * 14) * foldAmp
        const r = Math.max(0.004, pr + pleat)
        pos.push(Math.cos(th) * r, py + (j >= 3 && j <= 5 ? Math.cos(th * 14) * 0.006 : 0), Math.sin(th) * r)
        uvs.push(u * 2.0, j / (prof.length - 1))
      }
    }
    const stride = radSegs + 1
    for (let j = 0; j < prof.length - 1; j++) {
      for (let i = 0; i < radSegs; i++) {
        const a = j * stride + i, b = a + stride, c = a + 1, d = b + 1
        idx.push(a, b, c, c, b, d)
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    g.setIndex(idx)
    g.computeVertexNormals()
    const nrm = g.attributes.normal
    for (let j = 0; j < prof.length; j++) {
      const i0 = j * stride, i1 = j * stride + radSegs
      const ax = nrm.getX(i0) + nrm.getX(i1), ay = nrm.getY(i0) + nrm.getY(i1), az = nrm.getZ(i0) + nrm.getZ(i1)
      const l = Math.hypot(ax, ay, az) || 1
      nrm.setXYZ(i0, ax / l, ay / l, az / l)
      nrm.setXYZ(i1, ax / l, ay / l, az / l)
    }
    g.userData.shared = true
    return g
  })()

  function buildAnemoneTentacleGeo(pts, rBase, rTip, bulbBoost, radSegs, tubSegs) {
    const curve = new THREE.CatmullRomCurve3(pts)
    const frames = curve.computeFrenetFrames(tubSegs, false)
    const pos = [], uvs = [], cols = [], idx = []
    const cRoot = new THREE.Color('#6b21a8')
    const cMid = new THREE.Color('#c084fc')
    const cBulb = new THREE.Color('#fdf4ff')
    const tmp = new THREE.Color()
    const stride = radSegs + 1
    for (let i = 0; i <= tubSegs; i++) {
      const t = i / tubSegs
      const p = curve.getPointAt(t)
      const N = frames.normals[i]
      const B = frames.binormals[i]
      let r = rBase * (1 - t * 0.62) + rTip * t * 0.62
      if (t > 0.72) {
        const bf = (t - 0.72) / 0.28
        const bulbProfile = Math.sin(bf * Math.PI * 0.96)
        r = r * (1 - bf * 0.45) + bulbBoost * bulbProfile
      }
      if (i === tubSegs) r = 0.0
      const tipMix = Math.max(0, Math.min(1, (t - 0.70) / 0.24))
      if (t < 0.70) tmp.copy(cRoot).lerp(cMid, t / 0.70)
      else tmp.copy(cMid).lerp(cBulb, Math.pow(tipMix, 0.75))
      for (let j = 0; j <= radSegs; j++) {
        const th = (j / radSegs) * Math.PI * 2
        const cos = Math.cos(th), sin = Math.sin(th)
        pos.push(
          p.x + r * (cos * N.x + sin * B.x),
          p.y + r * (cos * N.y + sin * B.y),
          p.z + r * (cos * N.z + sin * B.z),
        )
        uvs.push(j / radSegs, t * 2.0)
        cols.push(tmp.r, tmp.g, tmp.b)
      }
    }
    for (let i = 0; i < tubSegs; i++) {
      for (let j = 0; j < radSegs; j++) {
        const a = i * stride + j, b = a + stride, c = a + 1, d = b + 1
        idx.push(a, c, b, c, d, b)
      }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3))
    g.setIndex(idx)
    g.computeVertexNormals()
    const tipTan = curve.getTangentAt(1).normalize()
    const nrm = g.attributes.normal
    for (let j = 0; j <= radSegs; j++) {
      nrm.setXYZ(tubSegs * stride + j, tipTan.x, tipTan.y, tipTan.z)
    }
    return g
  }

  const ANEMONE_TENTACLES_GEO = (() => {
    const parts = []
    for (let i = 0; i < 20; i++) {
      const ring = i < 12 ? 0 : 1
      const ang = (ring === 0 ? i / 12 : (i - 12) / 8) * Math.PI * 2 + ring * 0.35
      const h = ring === 0 ? 0.38 + (i % 3) * 0.09 : 0.44 + (i % 2) * 0.08
      const rBase = ring === 0 ? 0.11 : 0.055
      const rSpread = ring === 0 ? 0.25 : 0.15
      const armCurve = [
        new THREE.Vector3(Math.cos(ang) * rBase, 0.12, Math.sin(ang) * rBase),
        new THREE.Vector3(Math.cos(ang) * (rBase + rSpread * 0.45), 0.12 + h * 0.56, Math.sin(ang) * (rBase + rSpread * 0.45)),
        new THREE.Vector3(Math.cos(ang + 0.18) * (rBase + rSpread), 0.12 + h, Math.sin(ang + 0.18) * (rBase + rSpread)),
      ]
      parts.push(buildAnemoneTentacleGeo(armCurve, 0.028, 0.015, 0.030, 8, 14))
    }
    return mergeIndexedGeos(parts)
  })()

  // 粉櫻鹿角珊瑚共享幾何（含基石＋多級圓潤端面分叉＋水螅體高光色）
  const STAGHORN_CORAL_GEO = (() => {
    const parts = []
    const cBase = new THREE.Color('#db3e82')
    const cTip = new THREE.Color('#ffe4f0')
    const addBranch = (pts, r0, r1) => {
      const bg = buildTaperedBranchGeo(pts, r0, r1, 7, 10, true, (_t, _th, _vx, vy) => {
        const frac = Math.max(0, Math.min(1, vy / 0.72))
        return cBase.clone().lerp(cTip, Math.pow(frac, 1.15))
      })
      parts.push(bg)
    }
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + 0.12
      const h = 0.44 + (i % 3) * 0.11
      const pMid = new THREE.Vector3(Math.cos(ang) * 0.14, 0.08 + h * 0.52, Math.sin(ang) * 0.14)
      const pEnd = new THREE.Vector3(Math.cos(ang + 0.22) * 0.27, 0.08 + h, Math.sin(ang + 0.22) * 0.27)
      addBranch([new THREE.Vector3(Math.cos(ang) * 0.04, 0.06, Math.sin(ang) * 0.04), pMid, pEnd], 0.044, 0.016)
      const forkAng = ang + (i % 2 ? 0.55 : -0.55)
      const fEnd = new THREE.Vector3(
        pMid.x + Math.cos(forkAng) * 0.16,
        pMid.y + 0.20 + (i % 2) * 0.06,
        pMid.z + Math.sin(forkAng) * 0.16,
      )
      addBranch([pMid, fEnd], 0.028, 0.012)
      if (i % 2 === 0) {
        const subAng = forkAng + 0.45
        const sEnd = new THREE.Vector3(
          pMid.x + Math.cos(subAng) * 0.12,
          pMid.y + 0.15,
          pMid.z + Math.sin(subAng) * 0.12,
        )
        addBranch([pMid.clone().lerp(pEnd, 0.45), sEnd], 0.022, 0.010)
      }
    }
    return mergeIndexedGeos(parts)
  })()

  // 缸內硬體設備 3D 碰撞包絡（百合出入水管、加溫棒、細化器）
  const equipObstacles = [
    { kind: 'capsule', ax: -HALF_W + 0.24, ay: -0.85, az: -HALF_D + 0.22, bx: -HALF_W + 0.24, by: HALF_H, bz: -HALF_D + 0.22, r: 0.10, soft: false },
    { kind: 'capsule', ax: -HALF_W + 0.44, ay: WATER_TOP_Y - 0.18, az: -HALF_D + 0.22, bx: -HALF_W + 0.44, by: HALF_H, bz: -HALF_D + 0.22, r: 0.09, soft: false },
    { kind: 'capsule', ax: -HALF_W + 0.44, ay: WATER_TOP_Y - 0.18, az: -HALF_D + 0.22, bx: -HALF_W + 0.72, by: WATER_TOP_Y - 0.18, bz: -HALF_D + 0.24, r: 0.18, soft: false },
    { kind: 'capsule', ax: HALF_W - 0.26, ay: -0.99, az: -HALF_D + 0.20, bx: HALF_W - 0.26, by: 0.52, bz: -HALF_D + 0.20, r: 0.10, soft: false },
    { kind: 'capsule', ax: DIFF_X, ay: DIFF_BASE_Y, az: DIFF_Z, bx: DIFF_X, by: DIFF_BASE_Y + 0.18, bz: DIFF_Z, r: 0.15, soft: false },
  ]

  function transformDecorPt(lx, ly, lz, ix, iy, iz, rotY, sc) {
    const c = Math.cos(rotY), s = Math.sin(rotY)
    return {
      x: ix + (lx * c + lz * s) * sc,
      y: iy + ly * sc,
      z: iz + (-lx * s + lz * c) * sc,
    }
  }

  function pushCapsuleObs(ax, ay, az, bx, by, bz, r, soft) {
    hardscapeObstacles.push({ kind: 'capsule', ax, ay, az, bx, by, bz, r, soft: Boolean(soft) })
  }
  function pushSphereObs(x, y, z, r, soft) {
    hardscapeObstacles.push({ kind: 'sphere', x, y, z, r, soft: Boolean(soft) })
  }

  function buildDecorItem(item) {
    const def = DECOR_MAP[item.decorId] || DECOR_LIST[0]
    const g = new THREE.Group()
    const baseY = substrateHeight(item.x, item.z)
    const itemY = baseY - 0.03
    const rotY = item.rotY || 0
    g.position.set(item.x, itemY, item.z)
    g.rotation.y = rotY
    const sc = item.scale || 1.0
    g.scale.setScalar(sc)
    g.userData.decorItem = item
    g.userData.decorName = def.name

    if (def.category === 'plant') {
      const proto = PLANT_PROTOS[item.decorId] || PLANT_PROTOS.amazon_sword
      const mat = PLANT_MATS[item.decorId] || PLANT_MATS.amazon_sword
      const mesh = new THREE.Mesh(proto.geo, mat)
      mesh.userData.focusRoot = g
      g.add(mesh)
      decorHitTargets.push(mesh)
      const pTop = Math.min(WATER_TOP_Y - 0.1, itemY + proto.h * 0.72 * sc)
      pushCapsuleObs(item.x, itemY + 0.06, item.z, item.x, pTop, item.z, 0.22 * sc, true)
    } else if (item.decorId === 'driftwood') {
      for (let i = 0; i < DRIFTWOOD_GEOS.length; i++) {
        const m = new THREE.Mesh(DRIFTWOOD_GEOS[i], driftwoodMat)
        m.userData.focusRoot = g
        g.add(m)
        decorHitTargets.push(m)
      }
      // 沿沉木各分枝生成精確 3D 膠囊碰撞體（覆蓋至最高枝端 y ≈ baseY + 1.06 * sc）
      for (let ci = 0; ci < DRIFTWOOD_CURVES.length; ci++) {
        const cfg = DRIFTWOOD_CURVES[ci]
        for (let pi = 0; pi < cfg.pts.length - 1; pi++) {
          const p0 = cfg.pts[pi], p1 = cfg.pts[pi + 1]
          const w0 = transformDecorPt(p0.x, p0.y, p0.z, item.x, itemY, item.z, rotY, sc)
          const w1 = transformDecorPt(p1.x, p1.y, p1.z, item.x, itemY, item.z, rotY, sc)
          const fMid = (pi + 0.5) / (cfg.pts.length - 1)
          const segR = (cfg.r0 * (1 - fMid) + cfg.r1 * fMid) * sc + 0.08
          pushCapsuleObs(w0.x, w0.y, w0.z, w1.x, w1.y, w1.z, segR, false)
        }
      }
      // 兩簇心形彎曲小水榕葉叢＋4 簇多層莫絲苔蘚微球群
      const tufts = [
        [-0.22, 0.34, -0.02],
        [0.14, 0.56, 0.08],
      ]
      for (let ti = 0; ti < tufts.length; ti++) {
        const [tx, ty, tz] = tufts[ti]
        for (let k = 0; k < 5; k++) {
          const ka = (k / 5) * Math.PI * 2 + ti * 0.6
          const lf = new THREE.Mesh(ANUBIAS_LEAF_GEO, anubMat)
          lf.position.set(tx + Math.cos(ka) * 0.03, ty, tz + Math.sin(ka) * 0.03)
          lf.rotation.set(0.28 + (k % 2) * 0.20, ka, (k % 2 ? 0.14 : -0.14))
          lf.scale.setScalar(0.86 + (k % 3) * 0.16)
          g.add(lf)
        }
      }
      const mossPts = [[-0.42, 0.18, 0.06], [0.02, 0.46, -0.08], [0.34, 0.68, 0.14], [-0.54, 0.44, -0.18]]
      for (let mi = 0; mi < mossPts.length; mi++) {
        const [mx, my, mz] = mossPts[mi]
        const ms = new THREE.Mesh(MOSS_CLUSTER_GEO, mossCushionMat)
        ms.position.set(mx, my, mz)
        ms.rotation.y = mi * 1.1
        ms.scale.setScalar(0.95 + (mi % 2) * 0.25)
        g.add(ms)
      }
    } else if (item.decorId === 'seiryu_stone' || item.decorId === 'dragon_stone') {
      const isSeiryu = item.decorId === 'seiryu_stone'
      const mat = isSeiryu ? seiryuMat : dragonMat
      const main = new THREE.Mesh(isSeiryu ? SEIRYU_MAIN_GEO : DRAGON_MAIN_GEO, mat)
      main.position.set(0, 0.32, 0)
      main.userData.focusRoot = g
      g.add(main)
      decorHitTargets.push(main)
      const side = new THREE.Mesh(isSeiryu ? SEIRYU_SIDE_GEO : DRAGON_SIDE_GEO, mat)
      side.position.set(0.36, 0.15, 0.14)
      side.rotation.z = -0.32
      side.userData.focusRoot = g
      g.add(side)
      decorHitTargets.push(side)
      const mainRad = isSeiryu ? 0.40 : 0.39
      const sideRad = isSeiryu ? 0.23 : 0.22
      const mainObsR = 1.15 * mainRad * 1.15 * sc
      const sideObsR = 1.15 * sideRad * 1.15 * sc
      const mBot = transformDecorPt(0, 0.20, 0, item.x, itemY, item.z, rotY, sc)
      const mTop = transformDecorPt(0, 0.80, 0, item.x, itemY, item.z, rotY, sc)
      pushCapsuleObs(mBot.x, mBot.y, mBot.z, mTop.x, mTop.y, mTop.z, mainObsR, false)
      const sBot = transformDecorPt(0.36, 0.14, 0.14, item.x, itemY, item.z, rotY, sc)
      const sTop = transformDecorPt(0.36, 0.34, 0.14, item.x, itemY, item.z, rotY, sc)
      pushCapsuleObs(sBot.x, sBot.y, sBot.z, sTop.x, sTop.y, sTop.z, sideObsR, false)
    } else if (def.category === 'coral') {
      if (item.decorId === 'glow_anemone') {
        const pedal = new THREE.Mesh(ANEMONE_PEDAL_GEO, anemoneBaseMat)
        pedal.userData.focusRoot = g
        g.add(pedal)
        decorHitTargets.push(pedal)
        const crown = new THREE.Mesh(ANEMONE_TENTACLES_GEO, anemoneMat)
        crown.userData.focusRoot = g
        g.add(crown)
        decorHitTargets.push(crown)
        const a0 = transformDecorPt(0, 0.08, 0, item.x, itemY, item.z, rotY, sc)
        const a1 = transformDecorPt(0, 0.56, 0, item.x, itemY, item.z, rotY, sc)
        pushCapsuleObs(a0.x, a0.y, a0.z, a1.x, a1.y, a1.z, 0.34 * sc, false)
      } else {
        const reefBase = new THREE.Mesh(SEIRYU_SIDE_GEO, seiryuMat)
        reefBase.scale.set(1.15, 0.52, 1.05)
        reefBase.position.set(0, 0.06, 0)
        g.add(reefBase)
        const coralMesh = new THREE.Mesh(STAGHORN_CORAL_GEO, coralForkMat)
        coralMesh.userData.focusRoot = g
        g.add(coralMesh)
        decorHitTargets.push(coralMesh)
        const c0 = transformDecorPt(0, 0.10, 0, item.x, itemY, item.z, rotY, sc)
        const c1 = transformDecorPt(0, 0.68, 0, item.x, itemY, item.z, rotY, sc)
        pushCapsuleObs(c0.x, c0.y, c0.z, c1.x, c1.y, c1.z, 0.34 * sc, false)
      }
    } else {
      const potGrp = new THREE.Group()
      potGrp.rotation.z = 1.25
      potGrp.position.set(-0.22, 0.20, 0)
      const pot = new THREE.Mesh(AMPHORA_GEO, amphoraMat)
      pot.userData.focusRoot = g
      potGrp.add(pot)
      const potInner = new THREE.Mesh(AMPHORA_INNER_GEO, amphoraInnerMat)
      potInner.position.set(0, 0.50, 0)
      potGrp.add(potInner)
      const collar = new THREE.Mesh(AMPHORA_COLLAR_GEO, amphoraMat)
      collar.rotation.x = Math.PI * 0.5
      collar.position.set(0, 0.50, 0)
      potGrp.add(collar)
      for (let hi = 0; hi < AMPHORA_HANDLE_GEOS.length; hi++) {
        potGrp.add(new THREE.Mesh(AMPHORA_HANDLE_GEOS[hi], amphoraMat))
      }
      const potMoss = new THREE.Mesh(MOSS_CLUSTER_GEO, mossCushionMat)
      potMoss.scale.set(1.3, 0.85, 1.4)
      potMoss.position.set(-0.18, 0.27, 0.10)
      potGrp.add(potMoss)
      g.add(potGrp)
      const sandSkirt = new THREE.Mesh(AMPHORA_SKIRT_GEO, amphoraSkirtMat)
      sandSkirt.position.set(0.02, 0.01, 0)
      g.add(sandSkirt)
      decorHitTargets.push(pot)
      const dirX = -Math.sin(1.25), dirY = Math.cos(1.25)
      const pA = transformDecorPt(-0.22 + dirX * 0.08, 0.20 + dirY * 0.08, 0, item.x, itemY, item.z, rotY, sc)
      const pB = transformDecorPt(-0.22 + dirX * 0.60, 0.20 + dirY * 0.60, 0, item.x, itemY, item.z, rotY, sc)
      pushCapsuleObs(pA.x, pA.y, pA.z, pB.x, pB.y, pB.z, 0.29 * sc, false)
    }
    return g
  }

  function rebuildDecor() {
    clearGroupAndDispose(decorGroup)
    decorHitTargets.length = 0
    hardscapeObstacles.length = 0
    if (!tank || !tank.decor) return
    for (let i = 0; i < tank.decor.length; i++) {
      decorGroup.add(buildDecorItem(tank.decor[i]))
    }
  }

  // 魚卵叢排在前景底砂：每排 4 叢，排數依底砂內側深度推算，超出的疊在既有位置上方，永遠不越過前玻璃
  const EGG_COLS = 4, EGG_DX = 0.36, EGG_DZ = 0.28, EGG_X0 = -0.5, EGG_Z0 = 0.25, EGG_EDGE = 0.12
  const EGG_ROWS = Math.max(1, Math.floor((SUB_INNER_D * 0.5 - EGG_EDGE - EGG_Z0) / EGG_DZ) + 1)
  function eggClusterSpot(i) {
    const perLayer = EGG_COLS * EGG_ROWS
    const slot = i % perLayer
    return {
      x: EGG_X0 + (slot % EGG_COLS) * EGG_DX,
      z: EGG_Z0 + Math.floor(slot / EGG_COLS) * EGG_DZ,
      lift: Math.floor(i / perLayer) * 0.11,
    }
  }

  function rebuildPearlsAndEggs() {
    clearGroupAndDispose(pearlGroup)
    clearGroupAndDispose(eggGroup)
    pearlHitMeshes.length = 0
    if (!tank) return
    const pMat = new THREE.MeshPhysicalMaterial({
      color: 0xfff8f1,
      roughness: 0.08,
      metalness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.9,
      emissive: 0xffe6a8,
      emissiveIntensity: 0.55,
    })
    const haloMat = new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.42, side: THREE.DoubleSide })
    for (const p of tank.pearls || []) {
      const py = substrateHeight(p.x, p.z) + 0.085
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.095, 16, 12), pMat)
      mesh.position.set(p.x, py, p.z)
      mesh.userData = { pearlId: p.id }
      pearlGroup.add(mesh)
      pearlHitMeshes.push(mesh)
      const halo = new THREE.Mesh(new THREE.RingGeometry(0.11, 0.18, 18), haloMat)
      halo.rotation.x = -Math.PI * 0.5
      halo.position.set(p.x, py - 0.065, p.z)
      pearlGroup.add(halo)
    }
    const eggMat = new THREE.MeshPhysicalMaterial({ color: 0xfff7d6, emissive: 0xf59e0b, emissiveIntensity: 0.34, transparent: true, opacity: 0.80, roughness: 0.08, envMapIntensity: 1.5 })
    for (let i = 0; i < (tank.eggs || []).length; i++) {
      const spot = eggClusterSpot(i)
      const ex = spot.x
      const ez = spot.z
      const ey = substrateHeight(ex, ez) + 0.07 + spot.lift
      const cluster = new THREE.Group()
      cluster.position.set(ex, ey, ez)
      for (let j = 0; j < 4; j++) {
        const s = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 8), eggMat)
        s.position.set((j % 2 - 0.5) * 0.07, Math.floor(j / 2) * 0.055, (j % 2 === 0 ? -0.02 : 0.03))
        cluster.add(s)
      }
      eggGroup.add(cluster)
    }
  }

  // ── 10 種差異化 3D 魚隻程序化骨骼擺尾建模（含連續 aFishU + addFishSwimPatch）──
  const fishRuntime = new Map()
  const fishGroup = new THREE.Group()
  tankGroup.add(fishGroup)

  function getSilhouetteDims(sil) {
    if (sil === 'tetra') return { sx: 0.16, sy: 0.066, sz: 0.044, tailLen: 0.74, schooling: true, preferredLayer: 'top', baseSpeed: 1.12, tailFreqScale: 1.24 }
    if (sil === 'guppy') return { sx: 0.17, sy: 0.074, sz: 0.046, tailLen: 1.18, schooling: true, preferredLayer: 'top', baseSpeed: 1.00, tailFreqScale: 1.16 }
    if (sil === 'clown') return { sx: 0.11, sy: 0.068, sz: 0.041, tailLen: 0.72, schooling: false, preferredLayer: 'mid', baseSpeed: 0.88, tailFreqScale: 1.05 }
    if (sil === 'betta') return { sx: 0.20, sy: 0.115, sz: 0.062, tailLen: 1.22, schooling: false, preferredLayer: 'top', baseSpeed: 0.78, tailFreqScale: 0.86 }
    if (sil === 'puffer') return { sx: 0.19, sy: 0.185, sz: 0.175, tailLen: 0.54, schooling: false, preferredLayer: 'low', baseSpeed: 0.72, tailFreqScale: 1.32 }
    if (sil === 'angel') return { sx: 0.20, sy: 0.25, sz: 0.054, tailLen: 0.88, schooling: false, preferredLayer: 'mid', baseSpeed: 0.82, tailFreqScale: 0.90 }
    if (sil === 'koi') return { sx: 0.31, sy: 0.132, sz: 0.105, tailLen: 0.78, schooling: false, preferredLayer: 'low', baseSpeed: 0.96, tailFreqScale: 0.88 }
    if (sil === 'discus') return { sx: 0.22, sy: 0.235, sz: 0.058, tailLen: 0.68, schooling: true, preferredLayer: 'mid', baseSpeed: 0.84, tailFreqScale: 0.94 }
    if (sil === 'tuna') return { sx: 0.35, sy: 0.138, sz: 0.098, tailLen: 0.94, schooling: false, preferredLayer: 'top', baseSpeed: 1.28, tailFreqScale: 1.14 }
    if (sil === 'dragon') return { sx: 0.43, sy: 0.125, sz: 0.088, tailLen: 0.96, schooling: false, preferredLayer: 'mid', baseSpeed: 1.06, tailFreqScale: 0.86 }
    return { sx: 0.24, sy: 0.14, sz: 0.08, tailLen: 0.78, schooling: false, preferredLayer: 'mid', baseSpeed: 1.0, tailFreqScale: 1.0 }
  }

  function evalFishProfile(sil, t, sx, sy, sz) {
    // t = 0（吻端極點）.. 1（尾柄極點）
    const s = Math.max(0, Math.min(1, t))
    const x = sx * (1 - s * 1.92)
    if (s <= 0.0001) {
      const snoutYc = sil === 'dragon' ? sy * 0.12 : sil === 'puffer' ? sy * 0.04 : 0
      return { x, ry: 0, rz: 0, yc: snoutYc, operculum: 0, keel: 0 }
    }
    if (s >= 0.9999) {
      return { x, ry: 0, rz: 0, yc: 0, operculum: 0, keel: 0 }
    }
    let h = Math.sin(Math.pow(s, 0.6) * Math.PI)
    let w = Math.sin(Math.pow(s, 0.58) * Math.PI)
    let yc = 0
    let minPed = 0.03
    if (sil === 'puffer') {
      // 蜜桃河豚：鈍圓吻＋下垂圓鼓腹＋急縮尾柄
      h = Math.pow(Math.sin(Math.pow(s, 0.48) * Math.PI), 0.66) * (s < 0.66 ? 1.05 : 1.0 - (s - 0.66) * 1.45)
      w = h * 0.98
      yc = -sy * 0.12 * Math.sin(s * Math.PI) + (s < 0.14 ? sy * 0.06 * (1 - s / 0.14) : 0)
      minPed = s > 0.84 ? 0.14 : 0.03
    } else if (sil === 'angel') {
      // 神仙魚：高側扁菱形體態，背腹中前段高聳、細窄側厚
      h = Math.pow(Math.sin(Math.pow(s, 0.64) * Math.PI), 0.82) * (1.10 - s * 0.34)
      w = Math.sin(Math.pow(s, 0.54) * Math.PI) * (0.94 - s * 0.38)
      minPed = s > 0.85 ? 0.15 : 0.03
    } else if (sil === 'discus') {
      // 七彩神仙：高側扁圓盤體態
      h = Math.pow(Math.sin(Math.pow(s, 0.58) * Math.PI), 0.68) * (1.06 - s * 0.24)
      w = Math.sin(Math.pow(s, 0.54) * Math.PI) * (0.96 - s * 0.36)
      minPed = s > 0.86 ? 0.16 : 0.03
    } else if (sil === 'tuna') {
      // 黃金洄游魚：流體魚雷紡錘＋極細尾柄＋尾柄雙側稜脊
      h = Math.sin(Math.pow(s, 0.58) * Math.PI) * (s > 0.72 ? 1.0 - (s - 0.72) * 1.75 : 1.04)
      w = Math.sin(Math.pow(s, 0.56) * Math.PI) * (s > 0.72 ? 1.0 - (s - 0.72) * 1.65 : 1.04)
      minPed = s > 0.85 ? 0.11 : 0.03
    } else if (sil === 'dragon') {
      // 秘寶龍魚：平直背輪廓＋微微上翹下頜＋修長側扁流線身軀
      h = Math.sin(Math.pow(s, 0.46) * Math.PI * 0.92) * (0.98 - s * 0.36)
      w = Math.sin(Math.pow(s, 0.48) * Math.PI * 0.92) * (0.90 - s * 0.38)
      const jawLift = s < 0.15 ? (1 - s / 0.15) * sy * 0.13 : 0
      yc = Math.sin(s * Math.PI) * sy * 0.06 + jawLift
      minPed = s > 0.85 ? 0.18 : 0.03
    } else if (sil === 'koi') {
      // 琉璃錦鯉：飽滿肩背（t ≈ 0.30 隆起）＋圓厚尾柄
      const shoulder = Math.exp(-Math.pow((s - 0.30) / 0.16, 2)) * 0.16
      h = Math.sin(Math.pow(s, 0.56) * Math.PI) * (1.0 - s * 0.22 + shoulder)
      w = Math.sin(Math.pow(s, 0.52) * Math.PI) * (1.02 - s * 0.26 + shoulder * 0.7)
      yc = shoulder * sy * 0.24
      minPed = s > 0.82 ? 0.24 : 0.03
    } else if (sil === 'betta' || sil === 'guppy') {
      // 鬥魚 / 孔雀魚：修長前驅過渡至寬大扇尾基座
      h = Math.sin(Math.pow(s, 0.58) * Math.PI) * (0.94 - s * 0.16)
      w = Math.sin(Math.pow(s, 0.54) * Math.PI) * (0.96 - s * 0.34)
      minPed = s > 0.82 ? 0.26 : 0.03
    } else {
      h = Math.sin(Math.pow(s, 0.6) * Math.PI) * (1.0 - s * 0.30)
      w = Math.sin(Math.pow(s, 0.58) * Math.PI) * (1.0 - s * 0.34)
      minPed = s > 0.85 ? 0.18 : 0.03
    }

    const closeMask = s > 0.96 ? Math.cos(((s - 0.96) / 0.04) * Math.PI * 0.5) : 1.0
    const operculum = (Math.exp(-Math.pow((s - 0.218) / 0.018, 2)) * 0.085 - Math.exp(-Math.pow((s - 0.244) / 0.012, 2)) * 0.040) * closeMask
    const keel = sil === 'tuna' ? Math.exp(-Math.pow((s - 0.86) / 0.075, 2)) * 0.34 * closeMask : 0
    const ry = Math.max(minPed * sy, sy * Math.max(0.01, h)) * closeMask
    const rz = Math.max(minPed * sz, sz * Math.max(0.01, w)) * closeMask
    return { x, ry, rz, yc, operculum, keel }
  }

  function assignFishU(geo, sx, tailTipX) {
    const p = geo.attributes.position
    const len = Math.max(0.05, sx - tailTipX)
    const arr = new Float32Array(p.count)
    for (let i = 0; i < p.count; i++) {
      arr[i] = Math.max(0, Math.min(1, (sx - p.getX(i)) / len))
    }
    geo.setAttribute('aFishU', new THREE.BufferAttribute(arr, 1))
    return geo
  }

  function buildLoftedFishSection(sil, sx, sy, sz, tailTipX, tStart, tEnd, tSegs, rSegs, inflate, colorFn) {
    const positions = []
    const uvs = []
    const colors = colorFn ? [] : null
    const indices = []
    const inf = inflate || 1.0
    const tmpCol = colorFn ? new THREE.Color() : null
    for (let i = 0; i <= tSegs; i++) {
      const frac = i / tSegs
      const t = tStart + (tEnd - tStart) * frac
      const prof = evalFishProfile(sil, t, sx, sy, sz)
      const isPole = (t <= 0.0001 || t >= 0.9999)
      for (let j = 0; j <= rSegs; j++) {
        const th = (j / rSegs) * Math.PI * 2
        const cos = Math.cos(th), sin = Math.sin(th)
        let dorsalSharp = sin > 0 ? 1.0 - 0.14 * sin * sin : 1.0 + 0.06 * Math.abs(sin)
        let yMod = sin
        if (sil === 'angel' || sil === 'discus') {
          dorsalSharp = sin > 0 ? 1.0 - 0.28 * sin * sin : 1.0 - 0.22 * sin * sin
        } else if (sil === 'dragon') {
          if (sin > 0) yMod = Math.pow(sin, 0.78) * 0.92
          dorsalSharp = sin > 0 ? 1.0 + 0.08 * sin : 1.0 - 0.12 * sin * sin
        } else if (sil === 'puffer') {
          dorsalSharp = sin < 0 ? 1.0 + 0.16 * Math.abs(sin) : 1.0 - 0.06 * sin * sin
        }
        const gillFlare = 1.0 + (prof.operculum || 0) * Math.abs(cos) * (1.0 - 0.35 * sin * sin)
        const caudalKeel = 1.0 + (prof.keel || 0) * Math.pow(Math.abs(cos), 3)
        const vy = isPole ? prof.yc : prof.yc + yMod * prof.ry * inf
        const vz = isPole ? 0 : cos * prof.rz * dorsalSharp * gillFlare * caudalKeel * inf
        positions.push(prof.x, vy, vz)
        uvs.push(t, j / rSegs)
        if (colorFn && tmpCol) {
          tmpCol.set(colorFn(t, th, sin, cos))
          colors.push(tmpCol.r, tmpCol.g, tmpCol.b)
        }
      }
    }
    const stride = rSegs + 1
    for (let i = 0; i < tSegs; i++) {
      for (let j = 0; j < rSegs; j++) {
        const a = i * stride + j
        const b = a + stride
        const c = a + 1
        const d = b + 1
        indices.push(a, c, b, c, d, b)
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    if (colors) geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
    geo.setIndex(indices)
    geo.computeVertexNormals()

    // 焊接經度接縫法線並顯式指定吻端 (1,0,0) 與尾極 (-1,0,0) 法線防止零面積退化 NaN
    const nrm = geo.attributes.normal
    for (let i = 0; i <= tSegs; i++) {
      const i0 = i * stride
      const i1 = i * stride + rSegs
      const ax = nrm.getX(i0) + nrm.getX(i1)
      const ay = nrm.getY(i0) + nrm.getY(i1)
      const az = nrm.getZ(i0) + nrm.getZ(i1)
      const l = Math.hypot(ax, ay, az) || 1
      nrm.setXYZ(i0, ax / l, ay / l, az / l)
      nrm.setXYZ(i1, ax / l, ay / l, az / l)
    }
    if (tStart <= 0.0001) {
      for (let j = 0; j <= rSegs; j++) nrm.setXYZ(j, 1, 0, 0)
    }
    if (tEnd >= 0.9999) {
      const base = tSegs * stride
      for (let j = 0; j <= rSegs; j++) nrm.setXYZ(base + j, -1, 0, 0)
    }

    assignFishU(geo, sx, tailTipX)
    geo.userData.shared = true
    return geo
  }

  function buildPectoralFinGeo(sx, sy, sil) {
    const segX = 5, segY = 4
    const len = sx * (sil === 'puffer' ? 0.34 : sil === 'betta' || sil === 'angel' ? 0.50 : 0.44)
    const hMax = sy * (sil === 'puffer' ? 0.36 : sil === 'angel' || sil === 'discus' ? 0.32 : 0.48)
    const pos = [], uvs = [], idx = []
    for (let i = 0; i <= segX; i++) {
      const fx = i / segX
      const x = -fx * len
      const halfH = Math.max(sy * 0.035, hMax * Math.sin(Math.pow(fx, 0.56) * Math.PI * 0.92) * (0.26 + 0.74 * fx))
      for (let j = 0; j <= segY; j++) {
        const fy = j / segY - 0.5
        const y = fy * halfH * 2.0 - fx * sy * 0.07
        const z = Math.sin(fx * Math.PI) * sx * 0.036
        pos.push(x, y, z)
        uvs.push(fx, j / segY)
      }
    }
    const stride = segY + 1
    for (let i = 0; i < segX; i++) {
      for (let j = 0; j < segY; j++) {
        const a = i * stride + j, b = a + stride, c = a + 1, d = b + 1
        idx.push(a, c, b, c, d, b)
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    const fnrm = geo.attributes.normal
    for (let k = 0; k < fnrm.count; k++) {
      const nx = fnrm.getX(k), ny = fnrm.getY(k), nz = fnrm.getZ(k)
      const l2 = nx * nx + ny * ny + nz * nz
      if (!(l2 > 0.25)) fnrm.setXYZ(k, 0, 0, 1)
    }
    geo.userData.shared = true
    return geo
  }

  function buildPelvicFinGeo(sx, sy, sil) {
    const segX = 4, segY = 3
    const len = sx * (sil === 'betta' ? 0.46 : sil === 'angel' ? 0.40 : sil === 'puffer' ? 0.16 : 0.28)
    const drop = sy * (sil === 'betta' ? 0.52 : sil === 'angel' ? 0.45 : sil === 'puffer' ? 0.18 : 0.30)
    const pos = [], uvs = [], idx = []
    for (let i = 0; i <= segX; i++) {
      const fx = i / segX
      const x = -fx * len
      const span = Math.max(sy * 0.025, drop * Math.sin(Math.pow(fx, 0.55) * Math.PI * 0.90) * (0.25 + 0.75 * fx))
      for (let j = 0; j <= segY; j++) {
        const fy = j / segY
        const y = -fy * span - fx * sy * 0.12
        const z = Math.sin(fx * Math.PI) * sx * 0.025 + fy * sx * 0.022
        pos.push(x, y, z)
        uvs.push(fx, fy)
      }
    }
    const stride = segY + 1
    for (let i = 0; i < segX; i++) {
      for (let j = 0; j < segY; j++) {
        const a = i * stride + j, b = a + stride, c = a + 1, d = b + 1
        idx.push(a, c, b, c, d, b)
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    const pnrm = geo.attributes.normal
    for (let k = 0; k < pnrm.count; k++) {
      const nx = pnrm.getX(k), ny = pnrm.getY(k), nz = pnrm.getZ(k)
      const l2 = nx * nx + ny * ny + nz * nz
      if (!(l2 > 0.25)) pnrm.setXYZ(k, 0, 0, 1)
    }
    geo.userData.shared = true
    return geo
  }

  function smooth01(e0, e1, x) {
    const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0 || 1)))
    return t * t * (3 - 2 * t)
  }

  function getSpeciesColorFn(sil) {
    const applyCountershade = (col, sin) => {
      const dorsalDark = smooth01(0.45, 0.95, sin) * 0.22
      const bellyLight = smooth01(-0.25, -0.88, sin) * 0.14
      col.multiplyScalar(1.0 - dorsalDark + bellyLight)
      return col.getHex()
    }

    if (sil === 'tetra') {
      return (t, _th, sin) => {
        const base = new THREE.Color('#183258')
        const belly = new THREE.Color('#e2ebf5')
        const cyan = new THREE.Color('#00e1ff')
        const red = new THREE.Color('#ef4444')
        const bellyW = smooth01(-0.08, -0.52, sin)
        base.lerp(belly, bellyW)
        const stripeW = smooth01(0.05, 0.14, t) * (1 - smooth01(0.76, 0.88, t)) * smooth01(-0.12, 0.04, sin) * (1 - smooth01(0.32, 0.52, sin))
        base.lerp(cyan, stripeW)
        const redW = smooth01(0.42, 0.54, t) * (1 - smooth01(0.08, -0.08, -sin)) * smooth01(0.28, -0.20, sin)
        base.lerp(red, redW * 0.92)
        return applyCountershade(base, sin)
      }
    }
    if (sil === 'clown') {
      return (t, _th, sin) => {
        const orange = new THREE.Color('#f97316')
        const white = new THREE.Color('#fffbeb')
        const dark = new THREE.Color('#1c1917')
        const band = (c, hw) => 1 - smooth01(hw * 0.65, hw, Math.abs(t - c))
        const rim = (c, hw, rw) => (1 - smooth01(hw, hw + rw, Math.abs(t - c))) * (1 - band(c, hw))
        const wMask = Math.max(band(0.22, 0.052), band(0.51, 0.062), band(0.81, 0.042))
        const bMask = Math.max(rim(0.22, 0.052, 0.022), rim(0.51, 0.062, 0.024), rim(0.81, 0.042, 0.020), smooth01(0.74, 0.94, sin) * 0.72)
        orange.lerp(dark, bMask)
        orange.lerp(white, wMask)
        return applyCountershade(orange, sin)
      }
    }
    if (sil === 'koi') {
      return (t, _th, sin, cos) => {
        const col = new THREE.Color('#faf5eb')
        const red = new THREE.Color('#dc2626')
        const ink = new THREE.Color('#18181b')
        const field = Math.sin(t * 13.5 + cos * 1.45) + sin * 0.52
        const redMask = smooth01(0.32, 0.55, field) * smooth01(-0.08, 0.14, sin) * smooth01(0.06, 0.14, t) * (1 - smooth01(0.78, 0.88, t))
        const sumiField = Math.cos(t * 20.0 - cos * 2.1) + Math.sin(t * 7.0) * 0.25
        const sumiMask = smooth01(0.74, 0.92, sumiField) * smooth01(0.22, 0.48, sin)
        col.lerp(red, redMask)
        col.lerp(ink, sumiMask)
        return applyCountershade(col, sin)
      }
    }
    if (sil === 'angel') {
      return (t, _th, sin) => {
        const col = new THREE.Color('#d6e0eb')
        const gold = new THREE.Color('#eab308')
        const barCol = new THREE.Color('#1e293b')
        const crownW = smooth01(0.45, 0.82, sin) * (1 - smooth01(0.55, 0.85, t))
        col.lerp(gold, crownW * 0.88)
        const bar = (c, hw) => 1 - smooth01(hw * 0.55, hw, Math.abs(t - c))
        const barMask = Math.max(bar(0.18, 0.034), bar(0.45, 0.044), bar(0.72, 0.040))
        col.lerp(barCol, barMask * 0.92)
        return applyCountershade(col, sin)
      }
    }
    if (sil === 'discus') {
      return (t, _th, sin) => {
        const coral = new THREE.Color('#ea580c')
        const turq = new THREE.Color('#06b6d4')
        const rimBlue = new THREE.Color('#0369a1')
        const wave = Math.sin(sin * 15.0 + Math.sin(t * 11.5) * 1.35)
        coral.lerp(turq, smooth01(-0.18, 0.25, wave))
        const edgeW = Math.max(smooth01(0.68, 0.90, Math.abs(sin)), 1 - smooth01(0.08, 0.18, t), smooth01(0.76, 0.88, t))
        coral.lerp(rimBlue, edgeW * 0.88)
        return applyCountershade(coral, sin)
      }
    }
    if (sil === 'betta') {
      return (t, _th, sin) => {
        const col = new THREE.Color('#e11d48')
        const blue = new THREE.Color('#0284c7')
        const deep = new THREE.Color('#881337')
        col.lerp(blue, smooth01(0.28, 0.68, sin) * smooth01(0.12, 0.45, t))
        col.lerp(deep, smooth01(-0.35, -0.78, sin) * 0.72)
        return applyCountershade(col, sin)
      }
    }
    if (sil === 'guppy') {
      return (t, _th, sin) => {
        const silver = new THREE.Color('#cbd5e1')
        const irid = new THREE.Color('#38bdf8')
        const tuxedo = new THREE.Color('#172033')
        const rose = new THREE.Color('#f472b6')
        const throat = new THREE.Color('#fce7f3')
        silver.lerp(irid, smooth01(-0.1, 0.4, sin) * (1 - smooth01(0.36, 0.52, t)) * 0.55)
        silver.lerp(throat, smooth01(-0.12, -0.50, sin) * (1 - smooth01(0.35, 0.55, t)))
        const tuxW = smooth01(0.36, 0.52, t)
        silver.lerp(tuxedo, tuxW)
        silver.lerp(rose, smooth01(0.72, 0.92, t) * (1 - Math.abs(sin)) * 0.58)
        return applyCountershade(silver, sin)
      }
    }
    if (sil === 'puffer') {
      return (t, _th, sin, cos) => {
        const peach = new THREE.Color('#eb76a2')
        const spot = new THREE.Color('#9d174d')
        const belly = new THREE.Color('#fde6c4')
        const dot = Math.sin(t * 26.0) * Math.sin(cos * 11.0 + t * 5.0)
        const spotW = smooth01(0.42, 0.72, dot) * smooth01(-0.08, 0.25, sin)
        peach.lerp(spot, spotW * 0.88)
        peach.lerp(belly, smooth01(-0.06, -0.36, sin))
        return applyCountershade(peach, sin)
      }
    }
    if (sil === 'tuna') {
      return (_t, _th, sin) => {
        const col = new THREE.Color('#e2e8f0')
        const gold = new THREE.Color('#facc15')
        const navy = new THREE.Color('#1e3a8a')
        col.lerp(gold, smooth01(-0.12, 0.08, sin) * (1 - smooth01(0.18, 0.36, sin)))
        col.lerp(navy, smooth01(0.14, 0.42, sin))
        return applyCountershade(col, sin)
      }
    }
    // treasure_dragon（秘寶龍魚：背暗紫金鱗、腹香檳金反蔭蔽）
    return (t, _th, sin) => {
      const col = new THREE.Color('#d97706')
      const dorsal = new THREE.Color('#581c87')
      const belly = new THREE.Color('#fef3c7')
      const scaleGold = new THREE.Color('#fbbf24')
      const rib = 0.5 + 0.5 * Math.sin(t * 42.0)
      col.lerp(scaleGold, rib * 0.35 * (1 - Math.abs(sin)))
      col.lerp(dorsal, smooth01(0.24, 0.58, sin))
      col.lerp(belly, smooth01(-0.08, -0.45, sin))
      return applyCountershade(col, sin)
    }
  }

  function buildSubdividedFinGeo(x0, x1, yTopFn, yBotFn, segX, segY, sx, tailTipX) {
    const positions = []
    const uvs = []
    const indices = []
    for (let i = 0; i <= segX; i++) {
      const fx = i / segX
      const x = x0 + (x1 - x0) * fx
      const yt = yTopFn(fx, x)
      const yb = yBotFn(fx, x)
      for (let j = 0; j <= segY; j++) {
        const fy = j / segY
        const y = yb + (yt - yb) * fy
        positions.push(x, y, 0)
        uvs.push(fx, fy)
      }
    }
    const stride = segY + 1
    for (let i = 0; i < segX; i++) {
      for (let j = 0; j < segY; j++) {
        const a = i * stride + j
        const b = a + stride
        const c = a + 1
        const d = b + 1
        indices.push(a, c, b, c, d, b)
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
    geo.setIndex(indices)
    geo.computeVertexNormals()
    assignFishU(geo, sx, tailTipX)
    geo.userData.shared = true
    return geo
  }

  const FISH_PROTO_CACHE = {}
  function getFishProto(sil) {
    if (FISH_PROTO_CACHE[sil]) return FISH_PROTO_CACHE[sil]
    const d = getSilhouetteDims(sil)
    const sx = d.sx, sy = d.sy, sz = d.sz
    const pedX = -sx * 0.92
    const tailTipX = pedX - sx * d.tailLen
    const fishLen = Math.max(0.05, sx - tailTipX)
    const tFromX = (x) => Math.max(0.02, Math.min(0.98, (sx - x) / (sx * 1.92)))

    const bodyGeo = buildLoftedFishSection(sil, sx, sy, sz, tailTipX, 0.0, 1.0, 32, 20, 1.0, getSpeciesColorFn(sil))
    const stripeGeos = []

    // 背鰭根部無縫嵌入 evalFishProfile 輪廓（prof.yc + prof.ry * 0.90）
    const dX0 = sil === 'dragon' ? -sx * 0.12 : sil === 'puffer' ? -sx * 0.28 : sil === 'angel' ? sx * 0.18 : sx * 0.26
    const dX1 = sil === 'dragon' ? -sx * 0.80 : sil === 'puffer' ? -sx * 0.62 : sil === 'tuna' ? -sx * 0.36 : -sx * 0.56
    const dorsalGeo = buildSubdividedFinGeo(
      dX0,
      dX1,
      (fx, x) => {
        const p = evalFishProfile(sil, tFromX(x), sx, sy, sz)
        const base = p.yc + p.ry * 0.90
        const arc = Math.sin(fx * Math.PI)
        if (sil === 'angel') return Math.max(base + sy * 0.05, p.yc + p.ry + sy * (0.28 + Math.pow(fx, 0.55) * 0.95 * (1 - fx * 0.28)))
        if (sil === 'betta') return Math.max(base + sy * 0.05, p.yc + p.ry + sy * (0.22 + arc * 0.82))
        if (sil === 'guppy') return Math.max(base + sy * 0.04, p.yc + p.ry + sy * (0.18 + Math.pow(fx, 0.65) * 0.72))
        if (sil === 'dragon') return Math.max(base + sy * 0.04, p.yc + p.ry + sy * (0.16 + Math.sin(fx * Math.PI * 0.9) * 0.42 + Math.sin(fx * Math.PI * 5) * 0.06))
        if (sil === 'puffer') return Math.max(base + sy * 0.03, p.yc + p.ry + sy * (0.08 + arc * 0.26))
        if (sil === 'tuna') return Math.max(base + sy * 0.04, p.yc + p.ry + sy * (0.10 + Math.sin(Math.pow(fx, 0.42) * Math.PI) * 0.62))
        return Math.max(base + sy * 0.04, p.yc + p.ry + sy * (0.14 + arc * 0.52))
      },
      (_fx, x) => {
        const p = evalFishProfile(sil, tFromX(x), sx, sy, sz)
        return p.yc + p.ry * 0.90
      },
      9,
      3,
      sx,
      tailTipX,
    )

    // 腹鰭 / 臀鰭根部無縫嵌入 evalFishProfile 下緣（prof.yc - prof.ry * 0.90）
    const vX0 = sil === 'dragon' ? -sx * 0.06 : sil === 'puffer' ? -sx * 0.30 : -sx * 0.02
    const vX1 = sil === 'dragon' ? -sx * 0.78 : sil === 'puffer' ? -sx * 0.62 : -sx * 0.62
    const ventralGeo = buildSubdividedFinGeo(
      vX0,
      vX1,
      (_fx, x) => {
        const p = evalFishProfile(sil, tFromX(x), sx, sy, sz)
        return p.yc - p.ry * 0.90
      },
      (fx, x) => {
        const p = evalFishProfile(sil, tFromX(x), sx, sy, sz)
        const base = p.yc - p.ry * 0.90
        const arc = Math.sin(fx * Math.PI)
        if (sil === 'angel') return Math.min(base - sy * 0.05, p.yc - p.ry - sy * (0.24 + Math.pow(fx, 0.58) * 0.85 * (1 - fx * 0.24)))
        if (sil === 'betta') return Math.min(base - sy * 0.04, p.yc - p.ry - sy * (0.22 + arc * 0.74))
        if (sil === 'dragon') return Math.min(base - sy * 0.04, p.yc - p.ry - sy * (0.14 + arc * 0.38))
        if (sil === 'puffer') return Math.min(base - sy * 0.03, p.yc - p.ry - sy * (0.06 + arc * 0.22))
        return Math.min(base - sy * 0.04, p.yc - p.ry - sy * (0.10 + arc * 0.36))
      },
      8,
      2,
      sx,
      tailTipX,
    )

    // 尾鰭根部深入 pedX + sx * 0.08，高度匹配尾柄輪廓
    const tailRootX = pedX + sx * 0.08
    const profPed = evalFishProfile(sil, 0.955, sx, sy, sz)
    const pedHalfH = Math.max(profPed.ry * 1.15, sy * 0.16)
    const tailSpread = (fx) => {
      if (sil === 'betta') return Math.max(pedHalfH, sy * (0.22 + Math.pow(fx, 0.66) * 1.38))
      if (sil === 'guppy') return Math.max(pedHalfH, sy * (0.20 + Math.pow(fx, 0.70) * 1.28))
      if (sil === 'puffer') return Math.max(pedHalfH * 0.95, sy * (0.16 + Math.sin(fx * Math.PI * 0.78) * 0.56))
      if (sil === 'tuna' || sil === 'tetra') return Math.max(pedHalfH, sy * (0.15 + fx * 0.98))
      if (sil === 'angel') return Math.max(pedHalfH, sy * (0.20 + Math.pow(fx, 0.78) * 0.96))
      if (sil === 'dragon') return Math.max(pedHalfH, sy * (0.20 + Math.sin(Math.pow(fx, 0.75) * Math.PI * 0.85) * 0.72))
      return Math.max(pedHalfH, sy * (0.18 + Math.pow(fx, 0.82) * 0.86))
    }
    const tailGeo = buildSubdividedFinGeo(
      tailRootX,
      tailTipX,
      (fx) => profPed.yc + tailSpread(fx),
      (fx) => profPed.yc - tailSpread(fx),
      9,
      6,
      sx,
      tailTipX,
    )
    // 為叉尾魚種（tetra / tuna / koi）與新月尾（angel）雕刻中央尾槽或圓弧尾緣
    if (sil === 'tetra' || sil === 'tuna' || sil === 'koi' || sil === 'angel' || sil === 'puffer') {
      const tp = tailGeo.attributes.position
      const tu = tailGeo.attributes.aFishU
      const spanX = Math.max(0.01, tailRootX - tailTipX)
      for (let i = 0; i < tp.count; i++) {
        const x = tp.getX(i), y = tp.getY(i)
        const fx = (tailRootX - x) / spanX
        const yNorm = Math.abs(y - profPed.yc) / Math.max(0.02, tailSpread(fx))
        if (sil === 'puffer') {
          if (fx > 0.65) {
            const roundIn = (fx - 0.65) * yNorm * yNorm * sx * 0.24
            const nx = x + roundIn
            tp.setX(i, nx)
            tu.setX(i, Math.max(0, Math.min(1, (sx - nx) / fishLen)))
          }
        } else {
          const centerFactor = Math.max(0, 1 - yNorm)
          const notchDepth = sil === 'tuna' ? 0.56 : sil === 'angel' ? 0.30 : 0.44
          if (fx > 0.30 && centerFactor > 0.15) {
            const notch = (fx - 0.30) * Math.pow(centerFactor, 0.9) * sx * notchDepth
            const nx = x + notch
            tp.setX(i, nx)
            tu.setX(i, Math.max(0, Math.min(1, (sx - nx) / fishLen)))
          }
        }
      }
      tailGeo.computeVertexNormals()
    }

    // 胸鰭與腹鰭（透過 evalFishProfile 精準錨定肩窩與腹側位置）
    const finGeo = buildPectoralFinGeo(sx, sy, sil)
    const pelvicGeo = buildPelvicFinGeo(sx, sy, sil)

    const tPec = sil === 'puffer' ? 0.30 : sil === 'dragon' ? 0.24 : 0.27
    const profPec = evalFishProfile(sil, tPec, sx, sy, sz)
    const pecX = profPec.x
    const pecY = profPec.yc - profPec.ry * 0.28
    const pecZBase = profPec.rz * 0.86
    const pecAttach = {
      x: pecX,
      y: pecY,
      zBase: pecZBase,
      uRoot: Math.max(0, Math.min(1, (sx - pecX) / fishLen)),
      baseYaw: sil === 'puffer' ? 0.68 : 0.52,
    }

    const tPelvic = sil === 'angel' || sil === 'discus' ? 0.34 : sil === 'dragon' ? 0.44 : 0.38
    const profPel = evalFishProfile(sil, tPelvic, sx, sy, sz)
    const pelX = profPel.x
    const pelY = profPel.yc - profPel.ry * 0.78
    const pelZBase = profPel.rz * 0.38
    const pelvicAttach = {
      x: pelX,
      y: pelY,
      zBase: pelZBase,
      uRoot: Math.max(0, Math.min(1, (sx - pelX) / fishLen)),
      baseYaw: 0.24,
    }

    // 物種專屬特徵：錦鯉／龍魚雙觸鬚、神仙魚垂墜腹絲
    const extrasGeos = []
    if (sil === 'koi' || sil === 'dragon') {
      const pMouth = evalFishProfile(sil, 0.04, sx, sy, sz)
      for (const side of [-1, 1]) {
        const bCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(pMouth.x, pMouth.yc - sy * 0.08, side * Math.max(pMouth.rz * 0.55, sz * 0.22)),
          new THREE.Vector3(sx * 1.07, pMouth.yc - sy * 0.20, side * sz * 0.52),
          new THREE.Vector3(sx * 1.18, pMouth.yc - sy * 0.28, side * sz * 0.72),
        ])
        extrasGeos.push(assignFishU(new THREE.TubeGeometry(bCurve, 8, Math.max(0.004, sy * 0.030), 5, false), sx, tailTipX))
      }
    } else if (sil === 'angel') {
      for (const side of [-1, 1]) {
        const fCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(pelX, pelY, side * pelZBase),
          new THREE.Vector3(sx * 0.02, -sy * 1.25, side * sz * 0.10),
          new THREE.Vector3(-sx * 0.36, -sy * 1.68, side * sz * 0.06),
        ])
        extrasGeos.push(assignFishU(new THREE.TubeGeometry(fCurve, 8, Math.max(0.004, sy * 0.024), 5, false), sx, tailTipX))
      }
    }

    // 雙眼立體層次（依 evalFishProfile 定位：微凹深色眼眶 + 虹膜環 + 瞳孔 + 濕潤透明角膜高光）
    const socketParts = []
    const irisParts = []
    const eyeParts = []
    const glintParts = []
    const tEye = sil === 'puffer' ? 0.16 : sil === 'dragon' ? 0.10 : sil === 'angel' || sil === 'discus' ? 0.15 : 0.13
    const profEye = evalFishProfile(sil, tEye, sx, sy, sz)
    const eyeY = profEye.yc + profEye.ry * (sil === 'dragon' ? 0.28 : sil === 'puffer' ? 0.22 : 0.24)
    const yRatio = Math.min(0.82, Math.abs(eyeY - profEye.yc) / Math.max(0.005, profEye.ry))
    const contourZ = profEye.rz * Math.sqrt(Math.max(0.18, 1.0 - yRatio * yRatio))
    const eyeR = Math.max(0.010, Math.min(sy * 0.135, sx * 0.088))
    const irisR = eyeR * 1.32
    const socketR = eyeR * 1.48
    const glintR = Math.max(0.004, eyeR * 0.32)
    for (const side of [-1, 1]) {
      const eyeZ = side * Math.max(sz * 0.30, contourZ * 0.86)
      const sg = new THREE.SphereGeometry(socketR, 10, 8)
      sg.scale(1.0, 1.0, 0.36)
      sg.translate(profEye.x, eyeY, eyeZ - side * eyeR * 0.06)
      socketParts.push(sg)
      const ig = new THREE.SphereGeometry(irisR, 10, 8)
      ig.scale(1.0, 1.0, 0.48)
      ig.translate(profEye.x, eyeY, eyeZ)
      irisParts.push(ig)
      const eg = new THREE.SphereGeometry(eyeR, 10, 8)
      eg.scale(1.0, 1.0, 0.54)
      eg.translate(profEye.x, eyeY, eyeZ + side * eyeR * 0.16)
      eyeParts.push(eg)
      const gg = new THREE.SphereGeometry(glintR, 6, 4)
      gg.scale(1.0, 1.0, 0.55)
      gg.translate(profEye.x + eyeR * 0.18, eyeY + eyeR * 0.24, eyeZ + side * eyeR * 0.50)
      glintParts.push(gg)
    }
    const socketGeo = assignFishU(mergeIndexedGeos(socketParts), sx, tailTipX)
    const irisGeo = assignFishU(mergeIndexedGeos(irisParts), sx, tailTipX)
    const eyeGeo = assignFishU(mergeIndexedGeos(eyeParts), sx, tailTipX)
    const glintGeo = assignFishU(mergeIndexedGeos(glintParts), sx, tailTipX)

    const proto = {
      sx,
      sy,
      sz,
      fishLen,
      fishHalfLen: fishLen * 0.5,
      pecAttach,
      pelvicAttach,
      schooling: d.schooling,
      preferredLayer: d.preferredLayer,
      baseSpeed: d.baseSpeed,
      tailFreqScale: d.tailFreqScale,
      bodyGeo,
      stripeGeos,
      dorsalGeo,
      ventralGeo,
      tailGeo,
      finGeo,
      pelvicGeo,
      extrasGeos,
      socketGeo,
      irisGeo,
      eyeGeo,
      glintGeo,
    }
    FISH_PROTO_CACHE[sil] = proto
    return proto
  }

  const FISH_GLB_ASSETS = {
    neon_tetra: { assetId: 'fish-neon-tetra', headAxis: 'z' },
    tetra: { assetId: 'fish-neon-tetra', headAxis: 'z' },
    guppy: { assetId: 'fish-guppy', headAxis: 'z' },
    clownfish: { assetId: 'fish-clownfish', headAxis: 'z' },
    clown: { assetId: 'fish-clownfish', headAxis: 'z' },
    betta: { assetId: 'fish-betta', headAxis: 'z' },
    puffer: { assetId: 'fish-puffer', headAxis: 'z' },
    angelfish: { assetId: 'fish-angelfish', headAxis: 'z' },
    angel: { assetId: 'fish-angelfish', headAxis: 'z' },
    koi: { assetId: 'fish-koi', headAxis: 'z' },
    discus: { assetId: 'fish-discus', headAxis: 'z' },
    golden_tuna: { assetId: 'fish-golden-tuna', headAxis: 'z' },
    tuna: { assetId: 'fish-golden-tuna', headAxis: 'z' },
    treasure_dragon: { assetId: 'fish-treasure-dragon', headAxis: 'x' },
    dragon: { assetId: 'fish-treasure-dragon', headAxis: 'x' },
    treasure: { assetId: 'fish-treasure-dragon', headAxis: 'x' },
  }
  const fishGlbPending = new Map()
  let sharedGltfLoaderPromise = null
  function getSharedFishGltfLoader() {
    if (sharedGltfLoaderPromise) return sharedGltfLoaderPromise
    sharedGltfLoaderPromise = import('/api/arcade/assets/jsm/loaders/GLTFLoader.js')
      .then((mod) => {
        const GLTFLoader = mod.GLTFLoader || mod.default
        return GLTFLoader ? new GLTFLoader() : null
      })
      .catch(() => null)
    return sharedGltfLoaderPromise
  }
  function getGlobalFishCache() {
    if (typeof window === 'undefined') return null
    if (!window.__LT_FISH_GLB_CACHE__) window.__LT_FISH_GLB_CACHE__ = {}
    return window.__LT_FISH_GLB_CACHE__
  }
  function ensureFishUOnRoot(norm) {
    if (!norm) return
    norm.updateMatrixWorld(true)
    const invMat = new THREE.Matrix4()
    const wp = new THREE.Vector3()
    norm.traverse((obj) => {
      if (!obj.isMesh || !obj.geometry || !obj.geometry.attributes || !obj.geometry.attributes.position) return
      if (obj.geometry.attributes.aFishU) return
      const pos = obj.geometry.attributes.position
      const uArr = new Float32Array(pos.count)
      invMat.copy(obj.matrixWorld)
      for (let i = 0; i < pos.count; i++) {
        wp.fromBufferAttribute(pos, i).applyMatrix4(invMat)
        uArr[i] = Math.max(0, Math.min(1, 0.5 - wp.x))
      }
      obj.geometry.setAttribute('aFishU', new THREE.BufferAttribute(uArr, 1))
      obj.geometry.userData.shared = true
    })
  }
  function loadNormalizedFishGlb(speciesKey) {
    const meta = FISH_GLB_ASSETS[speciesKey]
    if (!meta || typeof fetch !== 'function') return Promise.resolve(null)
    const gCache = getGlobalFishCache()
    if (gCache && gCache[meta.assetId]) {
      const hit = gCache[meta.assetId]
      if (!hit.hasFishU) {
        ensureFishUOnRoot(hit.root)
        hit.hasFishU = true
      }
      return Promise.resolve(hit)
    }
    if (fishGlbPending.has(meta.assetId)) return fishGlbPending.get(meta.assetId)
    const p = (async () => {
      try {
        const loader = await getSharedFishGltfLoader()
        if (!loader || typeof loader.parse !== 'function') return null
        let buf = null
        if (shaders && typeof shaders.fetchCachedAquariumAsset === 'function') {
          const res = await shaders.fetchCachedAquariumAsset(meta.assetId)
          buf = res && res.buffer ? res.buffer : null
        } else {
          const res = await fetch('/api/arcade/assets/aquarium/' + meta.assetId)
          if (res.ok) buf = await res.arrayBuffer()
        }
        if (!buf) return null
        const gltf = await new Promise((resolve, reject) => {
          loader.parse(buf, '/api/arcade/assets/aquarium/', resolve, reject)
        })
        const root = gltf && (gltf.scene || (gltf.scenes && gltf.scenes[0]))
        if (!root) return null
        // 統一轉向魚頭朝 +X、魚身居中且最長邊正規化為 1.0
        const holder = new THREE.Group()
        holder.add(root)
        if (meta.headAxis === 'z') root.rotation.y = Math.PI * 0.5
        holder.updateMatrixWorld(true)
        const box = new THREE.Box3().setFromObject(holder)
        const size = new THREE.Vector3()
        const center = new THREE.Vector3()
        box.getSize(size)
        box.getCenter(center)
        const maxLen = Math.max(0.001, size.x)
        const normScale = 1.0 / maxLen
        root.position.sub(center)
        const norm = new THREE.Group()
        norm.add(holder)
        norm.scale.setScalar(normScale)
        norm.updateMatrixWorld(true)
        const invMat = new THREE.Matrix4()
        const wp = new THREE.Vector3()
        norm.traverse((obj) => {
          if (!obj.isMesh || !obj.geometry || !obj.geometry.attributes || !obj.geometry.attributes.position) return
          const pos = obj.geometry.attributes.position
          const uArr = new Float32Array(pos.count)
          invMat.copy(obj.matrixWorld)
          for (let i = 0; i < pos.count; i++) {
            wp.fromBufferAttribute(pos, i).applyMatrix4(invMat)
            // norm 正規化後魚頭在 +0.5，尾端在 -0.5 -> aFishU 0..1
            uArr[i] = Math.max(0, Math.min(1, 0.5 - wp.x))
          }
          obj.geometry.setAttribute('aFishU', new THREE.BufferAttribute(uArr, 1))
          obj.geometry.userData.shared = true
        })
        const entry = { root: norm, assetId: meta.assetId, headAxis: meta.headAxis, rawLen: maxLen }
        if (gCache) gCache[meta.assetId] = entry
        return entry
      } catch {
        return null
      }
    })()
    fishGlbPending.set(meta.assetId, p)
    return p
  }

  function createFishMesh(f) {
    const spec = SPECIES_MAP[f.speciesId] || SPECIES_LIST[0]
    const sil = spec.silhouette
    const proto = getFishProto(sil)
    const g = new THREE.Group()

    let bodyHex = spec.bodyColor
    let accHex = spec.accentColor
    let finHex = spec.finColor
    let emHex = 0x000000
    let emInt = 0
    let metalness = sil === 'tuna' ? 0.52 : sil === 'puffer' ? 0.06 : 0.16
    let roughness = sil === 'puffer' ? 0.34 : 0.24
    let bodyEnvInt = sil === 'puffer' ? 0.65 : 1.32
    let scaleSheen = sil === 'puffer' ? 0.07 : 0.16
    let iridVal = 0.0
    let iridCol = '#67e8f9'

    if (f.mutation === 'golden') {
      bodyHex = '#efb83c'
      accHex = '#fef08a'
      finHex = '#fde047'
      emHex = 0xb45309
      emInt = 0.18
      metalness = 0.92
      roughness = 0.18
      bodyEnvInt = 1.85
      scaleSheen = 0.24
    } else if (f.mutation === 'albino') {
      bodyHex = '#fff5f7'
      accHex = '#fecdd3'
      finHex = '#ffe4e6'
      emHex = 0xfce7f3
      emInt = 0.18
      metalness = 0.06
      roughness = 0.20
      bodyEnvInt = 1.15
    } else if (f.mutation === 'iridescent') {
      bodyHex = '#14b8a6'
      accHex = '#f472b6'
      finHex = '#c084fc'
      emHex = 0x22d3ee
      emInt = 0.16
      metalness = 0.35
      roughness = 0.18
      bodyEnvInt = 1.35
      iridVal = 0.92
      iridCol = '#80f5ff'
    }

    const swimUniforms = {
      uSwimPhase: { value: Math.random() * 6.28 },
      uSwimAmp: { value: 0.85 },
      uIridescence: { value: iridVal },
      uIridescentCol: { value: new THREE.Color(iridCol) },
      uFishKind: { value: 0.0 },
      uScaleSheen: { value: scaleSheen },
      uFishLen: { value: proto.fishLen },
      uTailFreqScale: { value: proto.tailFreqScale },
    }
    const finUniforms = {
      uSwimPhase: swimUniforms.uSwimPhase,
      uSwimAmp: swimUniforms.uSwimAmp,
      uIridescence: swimUniforms.uIridescence,
      uIridescentCol: swimUniforms.uIridescentCol,
      uFishKind: { value: 1.0 },
      uScaleSheen: swimUniforms.uScaleSheen,
      uFishLen: swimUniforms.uFishLen,
      uTailFreqScale: swimUniforms.uTailFreqScale,
    }
    const pecFinUniforms = {
      uSwimPhase: swimUniforms.uSwimPhase,
      uSwimAmp: swimUniforms.uSwimAmp,
      uIridescence: swimUniforms.uIridescence,
      uIridescentCol: swimUniforms.uIridescentCol,
      uFishKind: { value: 2.0 },
      uScaleSheen: swimUniforms.uScaleSheen,
      uFishLen: swimUniforms.uFishLen,
      uTailFreqScale: swimUniforms.uTailFreqScale,
    }
    const SWIM_KEY = 'fish_swim_v2'
    const FIN_KEY = 'fish_fin_v1'

    const bodyMat = shaders.patches.addFishSwimPatch(
      new THREE.MeshStandardMaterial({
        color: f.mutation === 'normal' ? 0xffffff : new THREE.Color(bodyHex),
        vertexColors: f.mutation === 'normal',
        roughness,
        metalness,
        envMapIntensity: bodyEnvInt,
        emissive: emHex,
        emissiveIntensity: emInt,
      }),
      SWIM_KEY,
      swimUniforms,
    )
    const accMat = shaders.patches.addFishSwimPatch(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(accHex),
        roughness: 0.26,
        metalness: f.mutation === 'golden' ? 0.72 : 0.12,
        envMapIntensity: 1.2,
      }),
      SWIM_KEY,
      swimUniforms,
    )
    const finMat = shaders.patches.addFishSwimPatch(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(finHex),
        roughness: 0.28,
        metalness: 0.06,
        transparent: true,
        opacity: 0.86,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      FIN_KEY,
      finUniforms,
    )
    const pectoralMat = shaders.patches.addFishSwimPatch(
      new THREE.MeshStandardMaterial({
        color: new THREE.Color(finHex),
        roughness: 0.28,
        metalness: 0.06,
        transparent: true,
        opacity: 0.84,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      FIN_KEY,
      pecFinUniforms,
    )
    const irisHex =
      f.mutation === 'albino'
        ? 0xfca5a5
        : sil === 'tetra' || sil === 'discus'
          ? 0x38bdf8
          : sil === 'clown' || sil === 'betta'
            ? 0xf59e0b
            : 0xd4b36a
    const socketMat = shaders.patches.addFishSwimPatch(
      new THREE.MeshStandardMaterial({ color: 0x161922, roughness: 0.65, metalness: 0.02 }),
      SWIM_KEY,
      swimUniforms,
    )
    const irisMat = shaders.patches.addFishSwimPatch(
      new THREE.MeshStandardMaterial({ color: irisHex, roughness: 0.22, metalness: 0.35, envMapIntensity: 1.4 }),
      SWIM_KEY,
      swimUniforms,
    )
    const eyeMat = shaders.patches.addFishSwimPatch(
      new THREE.MeshStandardMaterial({ color: f.mutation === 'albino' ? 0x991b1b : 0x0b1120, roughness: 0.06, metalness: 0.10, envMapIntensity: 1.8 }),
      SWIM_KEY,
      swimUniforms,
    )
    const glintMat = shaders.patches.addFishSwimPatch(
      new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.90, roughness: 0.08, transparent: true, opacity: 0.92 }),
      SWIM_KEY,
      swimUniforms,
    )

    const body = new THREE.Mesh(proto.bodyGeo, bodyMat)
    body.castShadow = true
    body.userData.focusRoot = g
    g.add(body)

    if (proto.extrasGeos && proto.extrasGeos.length) {
      for (let i = 0; i < proto.extrasGeos.length; i++) {
        const ex = new THREE.Mesh(proto.extrasGeos[i], accMat)
        ex.userData.focusRoot = g
        g.add(ex)
      }
    }

    const dorsal = new THREE.Mesh(proto.dorsalGeo, finMat)
    dorsal.renderOrder = 3
    dorsal.userData.focusRoot = g
    g.add(dorsal)

    const ventral = new THREE.Mesh(proto.ventralGeo, finMat)
    ventral.renderOrder = 3
    ventral.userData.focusRoot = g
    g.add(ventral)

    // 尾鰭併入魚身局部座標系（與連續 aFishU 同步，避免 JS 旋轉 tailPivot 疊加造成接縫斷裂）
    const tail = new THREE.Mesh(proto.tailGeo, finMat)
    tail.renderOrder = 3
    tail.userData.focusRoot = g
    g.add(tail)

    const tailPivot = new THREE.Group()
    tailPivot.position.set(-proto.sx * 0.92, 0, 0)
    g.add(tailPivot)

    const pa = proto.pecAttach
    const finL = new THREE.Mesh(proto.finGeo, pectoralMat)
    finL.renderOrder = 3
    finL.position.set(pa.x, pa.y, pa.zBase)
    finL.rotation.y = pa.baseYaw
    g.add(finL)
    const finR = new THREE.Mesh(proto.finGeo, pectoralMat)
    finR.renderOrder = 3
    finR.position.set(pa.x, pa.y, -pa.zBase)
    finR.rotation.y = -pa.baseYaw
    g.add(finR)

    const pva = proto.pelvicAttach
    const pelvicL = new THREE.Mesh(proto.pelvicGeo, pectoralMat)
    pelvicL.renderOrder = 3
    pelvicL.position.set(pva.x, pva.y, pva.zBase)
    pelvicL.rotation.y = pva.baseYaw
    g.add(pelvicL)
    const pelvicR = new THREE.Mesh(proto.pelvicGeo, pectoralMat)
    pelvicR.renderOrder = 3
    pelvicR.position.set(pva.x, pva.y, -pva.zBase)
    pelvicR.rotation.y = -pva.baseYaw
    g.add(pelvicR)

    const sockets = new THREE.Mesh(proto.socketGeo, socketMat)
    g.add(sockets)
    const irises = new THREE.Mesh(proto.irisGeo, irisMat)
    g.add(irises)
    const eyes = new THREE.Mesh(proto.eyeGeo, eyeMat)
    g.add(eyes)
    const glints = new THREE.Mesh(proto.glintGeo, glintMat)
    g.add(glints)

    const stageScale = f.stage === 'adult' ? 1.05 : f.stage === 'juvenile' ? 0.8 : 0.52
    g.scale.setScalar(stageScale)
    g.userData.swimUniforms = swimUniforms
    g.userData.speciesId = f.speciesId
    const fallbackChildren = g.children.slice()
    const fishRadius = Math.max(0.09, Math.min(0.32, Math.max(proto.sy, proto.sz, proto.sx * 0.48) * stageScale))
    const glbKey = FISH_GLB_ASSETS[f.speciesId] ? f.speciesId : sil
    loadNormalizedFishGlb(glbKey).then((entry) => {
      if (!entry || !entry.root || !g.parent) return
      try {
        const clone = entry.root.clone(true)
        clone.scale.multiplyScalar(proto.fishLen)
        const glbSwimUniforms = {
          uSwimPhase: swimUniforms.uSwimPhase,
          uSwimAmp: swimUniforms.uSwimAmp,
          uIridescence: swimUniforms.uIridescence,
          uIridescentCol: swimUniforms.uIridescentCol,
          uFishKind: { value: 3.0 },
          uScaleSheen: { value: f.mutation === 'golden' ? 0.24 : 0.14 },
          uFishLen: { value: entry.rawLen || (FISH_GLB_ASSETS[glbKey] && FISH_GLB_ASSETS[glbKey].headAxis === 'x' ? 0.902 : 1.9) },
          uTailFreqScale: swimUniforms.uTailFreqScale,
          uLocalFwdZ: { value: (entry.headAxis || (FISH_GLB_ASSETS[glbKey] && FISH_GLB_ASSETS[glbKey].headAxis) || 'z') === 'z' ? 1.0 : 0.0 },
          uGlbSwimProfile: {
            value:
              sil === 'koi'
                ? new THREE.Vector3(0.54, 0.026, 0.039)
                : sil === 'clown'
                  ? new THREE.Vector3(0.40, 0.022, 0.034)
                  : sil === 'angel' || sil === 'discus'
                    ? new THREE.Vector3(0.46, 0.034, 0.036)
                    : sil === 'puffer'
                      ? new THREE.Vector3(0.28, 0.012, 0.030)
                      : sil === 'tuna'
                        ? new THREE.Vector3(0.50, 0.016, 0.026)
                        : new THREE.Vector3(0.42, 0.022, 0.029),
          },
          uGlbFinMask: {
            value:
              sil === 'clown'
                ? new THREE.Vector4(0.195, 0.275, 0.245, 0.345)
                : sil === 'puffer'
                  ? new THREE.Vector4(0.365, 0.42, 0.395, 0.46)
                  : sil === 'koi'
                    ? new THREE.Vector4(0.125, 0.26, 0.18, 0.285)
                    : sil === 'angel'
                      ? new THREE.Vector4(0.078, 0.128, 0.295, 0.46)
                      : sil === 'discus'
                        ? new THREE.Vector4(0.24, 0.305, 0.275, 0.365)
                        : sil === 'betta'
                          ? new THREE.Vector4(0.108, 0.158, 0.165, 0.36)
                          : sil === 'tuna'
                            ? new THREE.Vector4(0.092, 0.148, 0.145, 0.225)
                            : new THREE.Vector4(0.115, 0.195, 0.155, 0.265),
          },
        }
        clone.traverse((obj) => {
          if (!obj.isMesh) return
          obj.castShadow = true
          obj.userData.focusRoot = g
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
          const nextMats = mats.map((srcMat) => {
            if (!srcMat || !srcMat.isMeshStandardMaterial) return srcMat
            const mt = srcMat.clone()
            mt.envMapIntensity = f.mutation === 'golden' ? 1.85 : 1.35
            mt.roughness = Math.max(0.18, Math.min(0.62, mt.roughness || 0.34))
            mt.metalness = Math.min(0.45, mt.metalness || 0.08)
            if (f.mutation === 'golden') {
              mt.color = new THREE.Color('#ffd45c')
              mt.metalness = 0.86
              mt.roughness = 0.20
              mt.emissive = new THREE.Color(0x854d0e)
              mt.emissiveIntensity = 0.16
            } else if (f.mutation === 'albino') {
              mt.color = new THREE.Color('#fff1f2')
              mt.emissive = new THREE.Color(0xfce7f3)
              mt.emissiveIntensity = 0.16
            } else if (f.mutation === 'iridescent') {
              mt.emissive = new THREE.Color(0x22d3ee)
              mt.emissiveIntensity = 0.12
            }
            if (shaders && shaders.patches && typeof shaders.patches.addFishSwimPatch === 'function') {
              shaders.patches.addFishSwimPatch(mt, 'fish_glb_swim_v1', glbSwimUniforms)
            }
            mt.needsUpdate = true
            return mt
          })
          obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0]
        })
        for (let ci = 0; ci < fallbackChildren.length; ci++) {
          fallbackChildren[ci].visible = false
        }
        g.add(clone)
      } catch {}
    })
    return {
      group: g,
      tailPivot,
      finL,
      finR,
      pelvicL,
      pelvicR,
      speciesId: f.speciesId,
      swimUniforms,
      finUniforms,
      hitMesh: body,
      fishRadius,
      fishLen: proto.fishLen,
      fishHalfLen: proto.fishHalfLen,
      pecAttach: proto.pecAttach,
      pelvicAttach: proto.pelvicAttach,
      schooling: proto.schooling,
      preferredLayer: proto.preferredLayer,
      baseSpeed: proto.baseSpeed,
    }
  }

  function getActiveFishList() {
    if (viewMode === 'hall' && hallView && hallView.groupTank && Array.isArray(hallView.groupTank.fish)) {
      return hallView.groupTank.fish
    }
    return tank && Array.isArray(tank.fish) ? tank.fish : []
  }

  const fishHitMeshes = []
  function rebuildFishHitMeshes() {
    fishHitMeshes.length = 0
    for (const rt of fishRuntime.values()) {
      if (rt.hitMesh) fishHitMeshes.push(rt.hitMesh)
    }
  }

  function syncFishMeshes() {
    const list = getActiveFishList()
    const aliveIds = new Set()
    for (const f of list) {
      aliveIds.add(f.id)
      let rt = fishRuntime.get(f.id)
      if (!rt) {
        const built = createFishMesh(f)
        built.group.userData.fishId = f.id
        built.group.rotation.order = 'YZX'
        fishGroup.add(built.group)
        const dir = Math.random() < 0.5 ? 1 : -1
        const layerY =
          built.preferredLayer === 'top'
            ? 0.48 + Math.random() * 0.45
            : built.preferredLayer === 'low'
              ? -0.62 + Math.random() * 0.42
              : -0.18 + Math.random() * 0.52
        const initVel = new THREE.Vector3(
          dir * (0.45 + Math.random() * 0.30) * built.baseSpeed,
          (Math.random() - 0.5) * 0.10,
          (Math.random() - 0.5) * 0.22,
        )
        const heading = initVel.clone().normalize()
        rt = {
          id: f.id,
          group: built.group,
          tailPivot: built.tailPivot,
          finL: built.finL,
          finR: built.finR,
          pelvicL: built.pelvicL,
          pelvicR: built.pelvicR,
          hitMesh: built.hitMesh,
          swimUniforms: built.swimUniforms,
          finUniforms: built.finUniforms,
          speciesId: f.speciesId,
          fishRadius: built.fishRadius,
          fishLen: built.fishLen,
          fishHalfLen: built.fishHalfLen,
          pecAttach: built.pecAttach,
          pelvicAttach: built.pelvicAttach,
          schooling: built.schooling,
          preferredLayer: built.preferredLayer,
          baseSpeed: built.baseSpeed,
          pos: new THREE.Vector3((Math.random() - 0.5) * 3.8, Math.max(SUBSTRATE_BASE_Y + 0.35, Math.min(WATER_TOP_Y - 0.28, layerY)), (Math.random() - 0.5) * 1.2),
          vel: initVel,
          heading,
          yaw: Math.atan2(-heading.z, heading.x),
          pitch: 0,
          roll: 0,
          speed: initVel.length(),
          phase: Math.random() * Math.PI * 2,
          wanderPhase: Math.random() * Math.PI * 2,
          scare: 0,
        }
        rt.group.position.copy(rt.pos)
        rt.group.rotation.y = rt.yaw
        fishRuntime.set(f.id, rt)
      } else {
        const stageScale = f.stage === 'adult' ? 1.05 : f.stage === 'juvenile' ? 0.8 : 0.52
        rt.group.scale.setScalar(stageScale)
        const spec = SPECIES_MAP[f.speciesId] || SPECIES_LIST[0]
        const proto = getFishProto(spec.silhouette)
        rt.fishRadius = Math.max(0.09, Math.min(0.32, Math.max(proto.sy, proto.sz, proto.sx * 0.48) * stageScale))
      }
    }
    for (const [id, rt] of fishRuntime.entries()) {
      if (!aliveIds.has(id)) {
        fishGroup.remove(rt.group)
        shaders.disposeGroup(rt.group)
        fishRuntime.delete(id)
      }
    }
    rebuildFishHitMeshes()
  }

  // ── 內壁互動青苔 Shader 層 + 刮刀遮罩（renderOrder = 5）──
  const MASK_W = 64, MASK_H = 32
  const scrubMaskData = new Uint8Array(MASK_W * MASK_H)
  scrubMaskData.fill(255)
  const scrubMaskTex = new THREE.DataTexture(scrubMaskData, MASK_W, MASK_H, THREE.RedFormat)
  scrubMaskTex.needsUpdate = true

  function resetScrubMask() {
    scrubMaskData.fill(255)
    scrubMaskTex.needsUpdate = true
  }

  const algaeMat = new THREE.ShaderMaterial({
    uniforms: {
      uAmount: { value: 0.16 },
      uMask: { value: scrubMaskTex },
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: [
      'uniform float uAmount; uniform sampler2D uMask; varying vec2 vUv;',
      'float h(vec2 p){ return fract(sin(dot(p, vec2(41.7, 289.3))) * 43758.5453); }',
      'float n(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }',
      'void main(){',
      '  float edge = 1.0 - smoothstep(0.0, 0.28, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)));',
      '  float fuzz = n(vUv * 54.0) * 0.28;',
      '  float moss = n(vUv * 12.0) * 0.48 + n(vUv * 26.0) * 0.34 + fuzz;',
      '  float mask = texture2D(uMask, vUv).r;',
      '  float a = smoothstep(0.34, 0.88, moss + edge * 0.55) * uAmount * 0.62 * mask;',
      '  vec3 col = mix(vec3(0.20, 0.42, 0.18), vec3(0.34, 0.62, 0.28), fuzz * 2.5);',
      '  gl_FragColor = vec4(col, a);',
      '}',
    ].join('\n'),
    transparent: true,
    depthWrite: false,
  })
  const frontAlgae = new THREE.Mesh(new THREE.PlaneGeometry(TANK_W - 0.04, TANK_H - 0.04), algaeMat)
  frontAlgae.position.set(0, 0, HALF_D - 0.014)
  frontAlgae.renderOrder = 5
  tankGroup.add(frontAlgae)

  // ── Five-Wall 超白玻璃箱 + 12 條低鐵青綠切角邊條（renderOrder = 6 / 7，禁開 transmission）──
  const glassWallMat = shaders.patches.makeGlassFresnelMat(THREE, {
    color: 0xe4fcff,
    baseOpacity: 0.055,
    edgeOpacity: 0.38,
    edgeColor: 0x8ef5e8,
    roughness: 0.04,
    clearcoat: 1.0,
    envMapIntensity: 1.95,
    key: 'tank_optiwhite_wall_v1',
  })
  const frontGlass = new THREE.Mesh(new THREE.PlaneGeometry(TANK_W, TANK_H), glassWallMat)
  frontGlass.position.set(0, 0, HALF_D)
  frontGlass.renderOrder = 6
  tankGroup.add(frontGlass)

  const leftGlass = new THREE.Mesh(new THREE.PlaneGeometry(TANK_D, TANK_H), glassWallMat)
  leftGlass.rotation.y = Math.PI * 0.5
  leftGlass.position.set(-HALF_W, 0, 0)
  leftGlass.renderOrder = 6
  tankGroup.add(leftGlass)

  const rightGlass = new THREE.Mesh(new THREE.PlaneGeometry(TANK_D, TANK_H), glassWallMat)
  rightGlass.rotation.y = -Math.PI * 0.5
  rightGlass.position.set(HALF_W, 0, 0)
  rightGlass.renderOrder = 6
  tankGroup.add(rightGlass)

  const bottomGlass = new THREE.Mesh(new THREE.PlaneGeometry(TANK_W, TANK_D), glassWallMat)
  bottomGlass.rotation.x = -Math.PI * 0.5
  bottomGlass.position.set(0, -HALF_H + 0.008, 0)
  bottomGlass.renderOrder = 6
  tankGroup.add(bottomGlass)

  // 12 條超白低鐵淡青綠切角邊條（強化頂部 4 條無邊框開放邊 + 4 條垂直角隅 + 矽利康細縫）
  const bevelMat = new THREE.MeshPhysicalMaterial({
    color: 0x7af2e0,
    emissive: 0x2dd4bf,
    emissiveIntensity: 0.32,
    roughness: 0.08,
    metalness: 0.06,
    clearcoat: 1.0,
    envMapIntensity: 2.0,
    transparent: true,
    opacity: 0.54,
    depthWrite: false,
  })
  const siliconeMat = new THREE.MeshBasicMaterial({
    color: 0xb8f3ec,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  })
  const bevelGroup = new THREE.Group()
  tankGroup.add(bevelGroup)

  function addBevelStrip(w, h, d, x, y, z) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), bevelMat)
    m.position.set(x, y, z)
    m.renderOrder = 7
    bevelGroup.add(m)
  }
  // 4 條頂部開放無邊框切角玻璃厚邊
  addBevelStrip(TANK_W, 0.022, GLASS_T, 0, HALF_H, HALF_D - GLASS_T * 0.5)
  addBevelStrip(TANK_W, 0.022, GLASS_T, 0, HALF_H, -HALF_D + GLASS_T * 0.5)
  addBevelStrip(GLASS_T, 0.022, TANK_D - GLASS_T * 2, -HALF_W + GLASS_T * 0.5, HALF_H, 0)
  addBevelStrip(GLASS_T, 0.022, TANK_D - GLASS_T * 2, HALF_W - GLASS_T * 0.5, HALF_H, 0)
  // 4 條垂直角隅切角＋透明矽利康膠條
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      addBevelStrip(0.028, TANK_H, 0.028, sx * (HALF_W - 0.012), 0, sz * (HALF_D - 0.012))
      const sil = new THREE.Mesh(new THREE.BoxGeometry(0.012, TANK_H - 0.02, 0.012), siliconeMat)
      sil.position.set(sx * (HALF_W - 0.024), 0, sz * (HALF_D - 0.024))
      sil.renderOrder = 7
      bevelGroup.add(sil)
    }
  }
  // 4 條底部切角邊條
  addBevelStrip(TANK_W, 0.020, 0.026, 0, -HALF_H + 0.01, HALF_D - 0.013)
  addBevelStrip(TANK_W, 0.020, 0.026, 0, -HALF_H + 0.01, -HALF_D + 0.013)
  addBevelStrip(0.026, 0.020, TANK_D, -HALF_W + 0.013, -HALF_H + 0.01, 0)
  addBevelStrip(0.026, 0.020, TANK_D, HALF_W - 0.013, -HALF_H + 0.01, 0)

  // ── 外部 TIME_STAGES 單向驅動光影＋水質環境更新 ──
  const tmpSunDir = new THREE.Vector3()
  let lastGradeOpts = { exposure: 1.08, warmth: 0.04, bloomBoost: 1.0 }

  function applyTankTimeLighting(syncState) {
    const tl = syncState.tankLighting
    const clarity = tank ? Math.max(0.2, Math.min(1, tank.water.clarity / 100)) : 0.92

    // 太陽主方向與色溫
    const cosEl = Math.cos(tl.sunEl)
    tmpSunDir.set(Math.sin(tl.sunAz) * cosEl, Math.sin(tl.sunEl), Math.cos(tl.sunAz) * cosEl).normalize()
    keyLight.position.copy(tmpSunDir).multiplyScalar(7.5)
    keyLight.color.setRGB(tl.keyCol[0], tl.keyCol[1], tl.keyCol[2])
    keyLight.intensity = tl.keyInt

    hemiLight.color.setRGB(tl.hemiCol[0], tl.hemiCol[1], tl.hemiCol[2])
    hemiLight.intensity = tl.hemiInt

    rimLight.color.setRGB(tl.rimCol[0], tl.rimCol[1], tl.rimCol[2])
    rimLight.intensity = tl.rimInt

    // 展間背牆與霧效
    backdropMat.uniforms.uTop.value.setRGB(tl.bgTop[0], tl.bgTop[1], tl.bgTop[2])
    backdropMat.uniforms.uBot.value.setRGB(tl.bgBot[0], tl.bgBot[1], tl.bgBot[2])
    backdropMat.uniforms.uGlow.value.setRGB(tl.bgGlow[0], tl.bgGlow[1], tl.bgGlow[2])
    scene.background.setRGB(tl.bgBot[0], tl.bgBot[1], tl.bgBot[2])
    scene.fog.color.setRGB(tl.bgBot[0] * 0.6 + tl.bgTop[0] * 0.4, tl.bgBot[1] * 0.6 + tl.bgTop[1] * 0.4, tl.bgBot[2] * 0.6 + tl.bgTop[2] * 0.4)
    scene.fog.density = 0.014 + (1 - clarity) * 0.068

    // LED 燈條 HDR 發光與水面反射色
    ledStripMat.color.setRGB(tl.ledCol[0] * tl.ledMul, tl.ledCol[1] * tl.ledMul, tl.ledCol[2] * tl.ledMul)
    waterSurfaceMat.uniforms.uLedCol.value.setRGB(tl.ledCol[0], tl.ledCol[1], tl.ledCol[2])
    waterSurfaceMat.uniforms.uSunDir.value.copy(tmpSunDir)

    // 7 道體積光束傾角與閃爍色溫
    rayMat.uniforms.uColor.value.setRGB(tl.rayCol[0], tl.rayCol[1], tl.rayCol[2])
    rayMat.uniforms.uAlpha.value = tl.rayAlpha * (0.45 + 0.55 * clarity)
    const beamTilt = -tmpSunDir.x * 0.28
    for (let i = 0; i < rayMeshes.length; i++) {
      rayMeshes[i].rotation.z = beamTilt + rayMeshes[i].userData.baseTilt
    }

    // 全局水下焦散 Uniforms
    tankCausticUniforms.uCausticCol.value.setRGB(tl.causticCol[0], tl.causticCol[1], tl.causticCol[2])
    tankCausticUniforms.uCausticStr.value = tl.causticStr
    tankCausticUniforms.uClarity.value = clarity
    tankCausticUniforms.uSunDir.value.copy(tmpSunDir)

    // 散景微粒色溫與透明度
    bokehMat.uniforms.uLightCol.value.setRGB(tl.rayCol[0], tl.rayCol[1], tl.rayCol[2])
    bokehMat.uniforms.uClarity.value = clarity

    // 切換預烘焙 PMREM 環境（跨越 0.5 權重門檻）
    if (syncState.dominantStage !== currentEnvStage && shaders.envs.tank[syncState.dominantStage]) {
      currentEnvStage = syncState.dominantStage
      scene.environment = shaders.envs.tank[currentEnvStage]
    }
    scene.environmentIntensity = 0.72 * syncState.wNight + 0.92 * syncState.wDusk + 1.08 * syncState.wDay

    lastGradeOpts = {
      exposure: tl.exposure,
      warmth: tl.warmth,
      bloomBoost: tl.bloomBoost,
    }
  }

  function applyEnvironmentVisuals() {
    if (!tank) return
    const clarity = Math.max(0.2, Math.min(1, tank.water.clarity / 100))
    backGlassMat.uniforms.uClarity.value = clarity
    algaeMat.uniforms.uAmount.value = Math.max(0, Math.min(1, tank.water.algae / 100))

    const tc = THEME_COLORS[tank.theme] || THEME_COLORS.ada_planted
    subThemeUniforms.uDeep.value.setHex(tc.deep)
    subThemeUniforms.uMid.value.setHex(tc.mid)
    subThemeUniforms.uSand.value.setHex(tc.sand)
    amphoraSkirtMat.color.setHex(tc.sand)

    const tempDiff = Math.abs((tank.water.tempC || 25) - 25)
    heaterRingMat.color.setHex(tempDiff > 1.8 ? 0xf59e0b : 0x10b981).multiplyScalar(1.4)
  }

  // ── HUD 與抽屜渲染 ──
  function makeLocalHallView() {
    const myFish = tank && Array.isArray(tank.fish) ? tank.fish : []
    const groupFish = myFish.slice(0, 6).concat([
      { id: 'gh_1', speciesId: 'clownfish', stage: 'adult', mutation: 'normal', hunger: 90, health: 98, growth: 100, sizeCm: 7 },
      { id: 'gh_2', speciesId: 'puffer', stage: 'adult', mutation: 'normal', hunger: 90, health: 98, growth: 100, sizeCm: 8 },
      { id: 'gh_3', speciesId: 'koi', stage: 'adult', mutation: 'golden', hunger: 90, health: 98, growth: 100, sizeCm: 16 },
      { id: 'gh_4', speciesId: 'discus', stage: 'adult', mutation: 'iridescent', hunger: 90, health: 98, growth: 100, sizeCm: 13 },
    ])
    return {
      groupTank: { name: '群組超大生態展示缸', theme: 'coral_reef', lightMode: 'day', clarity: 96, totalFeeds: 0, fish: groupFish },
      memberTanks: [
        { uid: profile ? profile.uid : 'local', ownerName: profile ? profile.name : '我', tankName: tank ? tank.name : '我的水族箱', theme: tank ? tank.theme : 'ada_planted', fishCount: myFish.length, clarity: tank ? Math.round(tank.water.clarity) : 90, lightMode: 'day', pearlsCount: tank && tank.pearls ? tank.pearls.length : 0, fishPreview: myFish.slice(0, 4).map((f) => ({ speciesId: f.speciesId, emoji: (SPECIES_MAP[f.speciesId] || SPECIES_LIST[0]).emoji })), isMe: true },
        { uid: 'demo_orange', ownerName: '小橘', tankName: '珊瑚陽光小缸', theme: 'coral_reef', fishCount: 3, clarity: 94, lightMode: 'sunset', pearlsCount: 0, fishPreview: [{ speciesId: 'clownfish', emoji: '🐠' }, { speciesId: 'puffer', emoji: '🐡' }, { speciesId: 'guppy', emoji: '🎀' }], isMe: false, isDemo: true },
        { uid: 'demo_blue', ownerName: '阿藍', tankName: '深海霓虹生態缸', theme: 'zen_iwagumi', fishCount: 4, clarity: 94, lightMode: 'moon', pearlsCount: 0, fishPreview: [{ speciesId: 'neon_tetra', emoji: '🔹' }, { speciesId: 'angelfish', emoji: '💠' }, { speciesId: 'discus', emoji: '🌈' }, { speciesId: 'koi', emoji: '⭐' }], isMe: false, isDemo: true },
      ],
    }
  }

  async function loadHall() {
    if (!useLocalFallback) {
      const { uid, name, initData } = getAuthParams()
      try {
        const q = new URLSearchParams()
        if (uid) q.set('uid', uid)
        if (name) q.set('name', name)
        const res = await fetch('/api/arcade/aquarium/hall?' + q.toString(), {
          headers: initData ? { 'x-lt-init-data': initData } : {},
        })
        if (res.ok) {
          const data = await res.json()
          if (data && data.ok && data.hall) {
            hallView = data.hall
            if (profile && typeof data.coins === 'number') profile.coins = data.coins
            return
          }
        }
      } catch {}
    }
    hallView = makeLocalHallView()
  }

  let hallCtrl = null
  function ensureHallCtrl() {
    if (hallCtrl) return hallCtrl
    hallCtrl = createBaroqueAquariumHall(THREE, {
      createFishMesh,
      shaders,
      timeSync,
      labelsHost: $('aq-hall-labels'),
      domCanvas: renderer.domElement,
      renderer,
      isHallMode: () => viewMode === 'hall' && isActive,
      onOpenPersonalTank: (mt) => openPersonalTank(mt.uid, Boolean(mt.isMe), Boolean(mt.isDemo), mt.ownerName || '成員'),
      onFeedGroupTank: () => triggerHallGroupFeed(),
      onExitToIsland: exitToIsland,
      onAssetProgress: (p) => {
        if (!p) return
        const pct = Math.round((p.ratio || 0) * 100)
        if (p.done) {
          setLoadingProgress(100, '歡迎蒞臨波塞頓海洋博物館', '海神大廳已敞開，祝您觀賞愉快！')
          finishLoadingVeil()
        } else if (p.stage === 'poseidon') {
          const meta = p.fromCache
            ? '熟悉的海神大廳正為您敞開…'
            : (p.total ? pct + '% · 潮水漸漸退去，輪廓越來越清晰…' : pct + '% · 正在擦亮大理石巨像…')
          setLoadingProgress(pct, '海神波塞頓的巨像正緩緩浮現…', meta)
        } else if (p.stage === 'parse') {
          setLoadingProgress(96, '波光映在雕像與魚群之間，準備開館…', p.fromCache ? '魚群正游向玻璃牆邊…' : '96% · 水波輕輕蕩漾…')
        }
      },
      onSyncState: (st) => {
        if (api && typeof api.sendWs === 'function' && api.isWsOpen && api.isWsOpen()) {
          api.sendWs('aquarium/sync', { x: Number(st.x.toFixed(2)), z: Number(st.z.toFixed(2)), rot: Number(st.rot.toFixed(2)), bubble: st.bubble || '' })
        }
      },
      toast,
    })
    if (api && typeof api.onWsMessage === 'function') {
      api.onWsMessage((msg) => {
        if (msg && msg.type === 'aquarium' && hallCtrl) hallCtrl.upsertRemotePlayer(msg)
      })
    }
    return hallCtrl
  }

  async function triggerHallGroupFeed() {
    playWaterSfx('feed')
    if (!useLocalFallback) {
      const { uid, name, initData } = getAuthParams()
      try {
        const res = await fetch('/api/arcade/aquarium/hall/feed', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(initData ? { 'x-lt-init-data': initData } : {}) },
          body: JSON.stringify({ uid, name }),
        })
        if (res.ok) {
          const d = await res.json()
          if (d.message) toast(d.message)
          return
        }
      } catch {}
    }
    toast('已撒下飼料，波塞頓環狀大魚缸的魚群正在同樂爭食！')
  }

  function renderHallCards() {
    const hc = ensureHallCtrl()
    if (!hallView) return
    hc.syncGroupFish(hallView.groupTank ? hallView.groupTank.fish : [])
    hc.rebuildMemberPedestals(hallView.memberTanks || [])
  }

  function syncModeChrome() {
    const wrap = $('aq-wrap')
    const hallBar = $('aq-hall-bar')
    const tankBar = $('aq-tank-bar')
    const backBtn = $('aq-back-hall-btn')
    const drawer = $('aq-drawer')
    if (hallBar) hallBar.classList.toggle('hidden', viewMode !== 'hall')
    if (tankBar) tankBar.classList.toggle('hidden', viewMode !== 'tank')
    if (backBtn) backBtn.classList.toggle('hidden', viewMode !== 'tank')
    const exitBtn = $('aq-hall-exit-btn')
    if (exitBtn) exitBtn.classList.toggle('hidden', viewMode !== 'hall')
    if (wrap) wrap.classList.toggle('aq-readonly', viewMode === 'tank' && viewingReadOnly)
    if (viewMode === 'hall' && drawer) drawer.classList.add('hidden')
    if (hallCtrl) hallCtrl.setLabelsVisible(viewMode === 'hall')
  }

  async function enterHallMode() {
    viewMode = 'hall'
    viewingReadOnly = false
    toolMode = 'view'
    clearTankInputs()
    exitMacroMode(true)
    renderer.domElement.style.cursor = 'grab'
    if (renderer.shadowMap) {
      renderer.shadowMap.autoUpdate = false
      renderer.shadowMap.needsUpdate = true
    }
    await loadHall()
    syncModeChrome()
    renderHallCards()
    updateHud()
  }

  async function openPersonalTank(targetUid, isMe, isDemo, ownerName) {
    viewMode = 'tank'
    viewingReadOnly = !isMe
    if (renderer.shadowMap) {
      renderer.shadowMap.autoUpdate = true
      renderer.shadowMap.needsUpdate = true
    }
    if (hallCtrl && typeof hallCtrl.clearInputs === 'function') hallCtrl.clearInputs()
    clearTankInputs()
    if (!isMe) {
      if (isDemo || useLocalFallback) {
        toast('👀 正在參觀 ' + ownerName + ' 的示範小魚缸（可餵食、微距與輕敲玻璃互動）')
      } else {
        const { uid, name, initData } = getAuthParams()
        try {
          const q = new URLSearchParams()
          if (uid) q.set('uid', uid)
          if (name) q.set('name', name)
          q.set('targetUid', targetUid)
          const res = await fetch('/api/arcade/aquarium?' + q.toString(), {
            headers: initData ? { 'x-lt-init-data': initData } : {},
          })
          if (res.ok) {
            const data = await res.json()
            if (data && data.ok && data.tank) {
              tank = data.tank
              toast('👀 正在參觀 ' + ownerName + ' 的個人小魚缸')
            }
          }
        } catch {}
      }
    } else {
      await loadProfile()
    }
    syncModeChrome()
    onStateSynced(null)
    exitMacroMode(true)
    targetDist = 7.2
    playWaterSfx('bubble')
  }

  function updateHud() {
    if (!profile || !tank) return
    const coinsEl = $('aq-coins'), nameEl = $('aq-name'), stEl = $('aq-stats')
    if (coinsEl) coinsEl.textContent = String(profile.coins)
    if (viewMode === 'hall') {
      const gt = hallView && hallView.groupTank ? hallView.groupTank : { name: '群組超大生態展示缸', clarity: 96, fish: [] }
      if (nameEl) nameEl.textContent = '🏛️ ' + gt.name
      if (stEl) {
        stEl.innerHTML =
          '<span>🐋 展缸 ' + (gt.fish ? gt.fish.length : 0) + ' 條同游</span>' +
          '<span>💧 清澈 ' + Math.round(gt.clarity || 96) + '%</span>' +
          '<span>🏡 個人缸 ' + (hallView && hallView.memberTanks ? hallView.memberTanks.length : 1) + ' 座</span>'
      }
      return
    }
    if (nameEl) nameEl.textContent = (viewingReadOnly ? '👀 參觀中・' : '') + (tank.name || '森光水草缸')
    if (stEl) {
      stEl.innerHTML =
        '<span>💧 清澈 ' + Math.round(tank.water.clarity) + '%</span>' +
        '<span>🫧 溶氧 ' + Math.round(tank.water.oxygen) + '%</span>' +
        '<span>🌡️ ' + tank.water.tempC.toFixed(1) + '°C</span>' +
        '<span>🌿 青苔 ' + Math.round(tank.water.algae) + '%</span>'
    }
    const pearlBtn = $('aq-pearl-btn')
    if (pearlBtn) {
      const cnt = (tank.pearls || []).length
      pearlBtn.textContent = cnt > 0 ? '🦪 撿珍珠 (' + cnt + ')' : '🦪 珍珠'
      pearlBtn.classList.toggle('aq-pulse', cnt > 0)
    }
    const scrubBtn = $('aq-scrub-btn')
    if (scrubBtn) {
      scrubBtn.classList.toggle('pri', toolMode === 'scrub')
      scrubBtn.textContent = toolMode === 'scrub' ? '🧽 刮苔中 (拖曳玻璃)' : '🧽 刮青苔'
    }
    const macroBtn = $('aq-macro-btn')
    if (macroBtn) {
      macroBtn.classList.toggle('pri', macroActive)
      macroBtn.textContent = macroActive ? '🔭 全景' : '🔍 微距'
    }
  }

  function renderDrawer() {
    const body = $('aq-drawer-body')
    if (!body || !profile || !tank) return
    if (drawerTab === 'fish') {
      let html = '<div class="aq-sec-title">目前魚群（' + tank.fish.length + '/18）</div><div class="aq-list">'
      for (const f of tank.fish) {
        const sp = SPECIES_MAP[f.speciesId] || SPECIES_LIST[0]
        const stageTxt = f.stage === 'adult' ? '成魚' : f.stage === 'juvenile' ? '亞成' : '魚苗'
        const mutTxt = f.mutation === 'iridescent' ? '・✨幻彩' : f.mutation === 'golden' ? '・🌟黃金' : f.mutation === 'albino' ? '・🤍雪白' : ''
        html += '<div class="aq-row"><div><b>' + sp.emoji + ' ' + (f.nickname || sp.name) + '</b> <span class="muted">(' + stageTxt + mutTxt + ' · ' + f.sizeCm + 'cm)</span><div class="muted" style="font-size:11px">飽食 ' + Math.round(f.hunger) + '% · 健康 ' + Math.round(f.health) + '% · 成長 ' + Math.round(f.growth) + '%</div></div>'
        html += '<button class="btn sm" data-sell="' + f.id + '">售出 ⭐' + sp.sellValue + '</button></div>'
      }
      html += '</div><div class="aq-sec-title" style="margin-top:10px">魚種商店（購買入缸）</div><div class="aq-grid">'
      for (const sp of SPECIES_LIST) {
        html += '<button class="aq-card" data-buy-fish="' + sp.id + '"><span style="font-size:18px">' + sp.emoji + '</span><b>' + sp.name + '</b><span class="muted">⭐' + sp.price + '</span></button>'
      }
      html += '</div>'
      body.innerHTML = html
      body.querySelectorAll('[data-sell]').forEach((b) => { b.onclick = () => dispatchAction({ type: 'sell_fish', fishId: b.dataset.sell }) })
      body.querySelectorAll('[data-buy-fish]').forEach((b) => { b.onclick = () => { dispatchAction({ type: 'buy_fish', speciesId: b.dataset.buyFish }); playWaterSfx('bubble') } })
    } else if (drawerTab === 'decor') {
      let html = '<div class="aq-sec-title">底床主題</div><div class="aq-row-btns">'
      for (const th of [['ada_planted', '🌿 黑土水草'], ['coral_reef', '🪸 白砂珊瑚'], ['zen_iwagumi', '🪨 禪風石景']]) {
        html += '<button class="btn sm' + (tank.theme === th[0] ? ' pri' : '') + '" data-theme="' + th[0] + '">' + th[1] + '</button>'
      }
      html += '</div><div class="aq-sec-title" style="margin-top:10px">造景商店（' + tank.decor.length + '/20）</div><div class="aq-grid">'
      for (const dc of DECOR_LIST) {
        html += '<button class="aq-card" data-buy-decor="' + dc.id + '"><span style="font-size:18px">' + dc.emoji + '</span><b>' + dc.name + '</b><span class="muted">⭐' + dc.price + '</span></button>'
      }
      html += '</div><div class="aq-sec-title" style="margin-top:10px">硬體設備升級</div><div class="aq-list">'
      for (const eq of EQUIP_LIST) {
        const lv = tank.equipment[eq.key] || 1
        const nextCost = eq.costs[lv + 1]
        html += '<div class="aq-row"><div><b>' + eq.emoji + ' ' + eq.name + ' Lv.' + lv + '</b><div class="muted" style="font-size:11px">' + eq.desc + '</div></div>'
        html += nextCost ? '<button class="btn sm pri" data-up-eq="' + eq.key + '">升級 ⭐' + nextCost + '</button>' : '<span class="muted">已滿級</span>'
        html += '</div>'
      }
      html += '</div>'
      body.innerHTML = html
      body.querySelectorAll('[data-theme]').forEach((b) => { b.onclick = () => dispatchAction({ type: 'set_theme', theme: b.dataset.theme }) })
      body.querySelectorAll('[data-buy-decor]').forEach((b) => { b.onclick = () => { dispatchAction({ type: 'buy_decor', decorId: b.dataset.buyDecor }); playWaterSfx('bubble') } })
      body.querySelectorAll('[data-up-eq]').forEach((b) => { b.onclick = () => { dispatchAction({ type: 'upgrade_equip', key: b.dataset.upEq }); playWaterSfx('water') } })
    } else if (drawerTab === 'book') {
      let html = '<div class="aq-sec-title">魚種圖鑑（已收集 ' + Object.keys(profile.encyclopedia || {}).length + '/' + SPECIES_LIST.length + '）</div><div class="aq-grid">'
      for (const sp of SPECIES_LIST) {
        const ent = (profile.encyclopedia || {})[sp.id]
        html += '<div class="aq-card' + (ent ? '' : ' locked') + '"><span style="font-size:18px">' + (ent ? sp.emoji : '❔') + '</span><b>' + (ent ? sp.name : '未發現') + '</b><span class="muted">' + (ent ? ('最大 ' + ent.maxSizeCm + 'cm') : sp.rarity) + '</span></div>'
      }
      html += '</div><div class="aq-sec-title" style="margin-top:10px">孵化中魚卵（' + (tank.eggs || []).length + '）</div><div class="aq-list">'
      if (!tank.eggs || !tank.eggs.length) html += '<div class="muted" style="font-size:12px">尚無魚卵，有 2 條同種成魚即可點「🥚 繁殖」配對產卵</div>'
      for (const eg of tank.eggs || []) {
        const sp = SPECIES_MAP[eg.speciesId]
        html += '<div class="aq-row"><span>🥚 ' + (sp ? sp.name : '魚卵') + '</span><span class="muted">孵化 ' + Math.round(eg.progress) + '%</span></div>'
      }
      html += '</div>'
      body.innerHTML = html
    } else if (drawerTab === 'island') {
      const isl = readIslandSave()
      const caught = isl && Array.isArray(isl.caughtFish) ? isl.caughtFish : []
      let html = '<div class="aq-sec-title">🏝️ 島嶼釣獲轉入（' + caught.length + '）</div>'
      if (!caught.length) {
        html += '<div class="muted" style="font-size:12px;padding:8px 0">目前還沒在互動島嶼釣到新魚喔！前往島上木拱橋釣魚，就能直接把戰利品放進這座水族箱。</div>'
      } else {
        html += '<div class="aq-list">'
        for (let i = 0; i < caught.length; i++) {
          const c = caught[i]
          html += '<div class="aq-row"><div><b>' + (c.name || c.species) + '</b> <span class="muted">(' + (c.cm || 10) + 'cm)</span></div><button class="btn sm pri" data-import-idx="' + i + '">放入魚缸</button></div>'
        }
        html += '</div>'
      }
      body.innerHTML = html
      body.querySelectorAll('[data-import-idx]').forEach((b) => {
        b.onclick = async () => {
          const idx = Number(b.dataset.importIdx)
          const curIsl = readIslandSave()
          if (!curIsl || !Array.isArray(curIsl.caughtFish) || !curIsl.caughtFish[idx]) return
          const picked = curIsl.caughtFish[idx]
          const r = await dispatchAction({ type: 'import_island_fish', islandSpecies: picked.species, cm: picked.cm })
          if (r && r.ok) {
            curIsl.caughtFish.splice(idx, 1)
            try { localStorage.setItem(ISLAND_SAVE_KEY, JSON.stringify(curIsl)) } catch {}
            playWaterSfx('bubble')
            renderDrawer()
          }
        }
      })
    }
  }

  function onStateSynced(action) {
    applyEnvironmentVisuals()
    syncFishMeshes()
    rebuildDecor()
    rebuildPearlsAndEggs()
    updateHud()
    renderDrawer()
    if (action && action.type === 'scrub' && tank.water.algae <= 2) resetScrubMask()
  }

  // ── 軌道檢視、Anchored Lissajous 呼吸視差、雙指縮放、微距對焦與點擊優先序 ──
  const MIN_DIST = 2.35
  const MAX_DIST = 9.6
  const DEFAULT_FOCUS = new THREE.Vector3(0, -0.05, 0)
  let yaw = 0.0, pitch = 0.08, dist = 7.4
  let targetYaw = 0.0, targetPitch = 0.08, targetDist = 7.4
  let ptrX = 0, ptrY = 0, targetPtrX = 0, targetPtrY = 0
  let dragging = false, movedDist = 0, lastPx = 0, lastPy = 0
  let pendingScrubAccum = 0
  let macroActive = false
  let focusTarget = null // null | { kind: 'fish', id } | { kind: 'point', pos: THREE.Vector3 }
  const focusPos = DEFAULT_FOCUS.clone()
  const desiredFocusPos = DEFAULT_FOCUS.clone()
  const activePointers = new Map()
  let lastPinchDist = 0
  const raycaster = new THREE.Raycaster()
  const ndc = new THREE.Vector2()

  function clearTankInputs() {
    dragging = false
    activePointers.clear()
    lastPinchDist = 0
    targetPtrX = 0
    targetPtrY = 0
    renderer.domElement.style.cursor = toolMode === 'scrub' ? 'crosshair' : 'grab'
  }

  function enterMacroOnFish(fishId) {
    macroActive = true
    focusTarget = { kind: 'fish', id: fishId }
    targetDist = 2.65
    targetPitch = 0.05
    updateHud()
  }

  function enterMacroOnPoint(worldPos, label) {
    macroActive = true
    focusTarget = { kind: 'point', pos: worldPos.clone() }
    desiredFocusPos.copy(worldPos)
    targetDist = 2.95
    targetPitch = 0.08
    updateHud()
    if (label) toast('🔍 微距聚焦：' + label)
  }

  function exitMacroMode(silent) {
    macroActive = false
    focusTarget = null
    desiredFocusPos.copy(DEFAULT_FOCUS)
    targetDist = 7.4
    targetYaw = 0.0
    targetPitch = 0.08
    if (!silent) updateHud()
  }

  // ── 工具列與抽屜按鈕綁定 ──
  function bindUi() {
    const backHallBtn = $('aq-back-hall-btn')
    if (backHallBtn) backHallBtn.onclick = () => enterHallMode()

    const hallRingBtn = $('aq-hall-ring-btn')
    if (hallRingBtn) hallRingBtn.onclick = () => { if (hallCtrl) hallCtrl.toggleRingInspect() }
    const hallJellyBtn = $('aq-hall-jelly-btn')
    if (hallJellyBtn) hallJellyBtn.onclick = () => { if (hallCtrl && typeof hallCtrl.toggleJellyInspect === 'function') hallCtrl.toggleJellyInspect() }
    const hallEmoteBtn = $('aq-hall-emote-btn')
    if (hallEmoteBtn) hallEmoteBtn.onclick = () => { if (hallCtrl) hallCtrl.triggerGreeting() }
    const hallFeedBtn = $('aq-hall-feed-btn')
    if (hallFeedBtn) hallFeedBtn.onclick = () => {
      if (hallCtrl) hallCtrl.spawnGroupFeed()
      triggerHallGroupFeed()
    }
    const hallMineBtn = $('aq-hall-mine-btn')
    if (hallMineBtn) hallMineBtn.onclick = () => {
      openPersonalTank(profile ? profile.uid : 'local', true, false, profile ? profile.name : '我')
    }
    const hallExitBtn = $('aq-hall-exit-btn')
    if (hallExitBtn) hallExitBtn.onclick = () => exitToIsland()
    const hallResetBtn = $('aq-hall-reset-btn')
    if (hallResetBtn) hallResetBtn.onclick = () => { if (hallCtrl) hallCtrl.resetCamera() }

    const feedBtn = $('aq-feed-btn')
    if (feedBtn) feedBtn.onclick = () => { spawnFoodPellets(8); playWaterSfx('feed'); dispatchAction({ type: 'feed' }) }

    const scrubBtn = $('aq-scrub-btn')
    if (scrubBtn) scrubBtn.onclick = () => {
      toolMode = toolMode === 'scrub' ? 'view' : 'scrub'
      renderer.domElement.style.cursor = toolMode === 'scrub' ? 'crosshair' : 'grab'
      updateHud()
      if (toolMode === 'scrub') toast('拖曳魚缸前玻璃即可刮除青苔！')
    }

    const wcBtn = $('aq-wc-btn')
    if (wcBtn) wcBtn.onclick = () => {
      playWaterSfx('water')
      waterSurfaceMat.uniforms.uRippleT.value = 0
      waterSurfaceMat.uniforms.uRipplePos.value.set(-1.4, 0)
      dispatchAction({ type: 'water_change', percent: 40 })
    }

    const breedBtn = $('aq-breed-btn')
    if (breedBtn) breedBtn.onclick = () => { playWaterSfx('bubble'); dispatchAction({ type: 'breed' }) }

    const pearlBtn = $('aq-pearl-btn')
    if (pearlBtn) pearlBtn.onclick = () => { playWaterSfx('pearl'); dispatchAction({ type: 'collect_pearl' }) }

    const macroBtn = $('aq-macro-btn')
    if (macroBtn) macroBtn.onclick = () => {
      if (macroActive) {
        exitMacroMode(false)
      } else {
        const firstFish = fishRuntime.values().next().value
        if (firstFish) {
          enterMacroOnFish(firstFish.id)
          const sp = SPECIES_MAP[firstFish.speciesId]
          toast('🔍 微距追焦：' + (sp ? sp.name : '魚兒') + '（點擊空白處返回全景）')
        } else {
          enterMacroOnPoint(new THREE.Vector3(0, -0.35, 0), '水草造景')
        }
      }
    }

    const zenBtn = $('aq-zen-btn')
    if (zenBtn) zenBtn.onclick = () => {
      zenMode = !zenMode
      const wrap = $('aq-wrap')
      if (wrap) wrap.classList.toggle('aq-zen', zenMode)
      zenBtn.textContent = zenMode ? '🔙 返回操作' : '🧘 觀賞'
      if (zenMode) {
        const dr = $('aq-drawer')
        if (dr) dr.classList.add('hidden')
      }
    }

    const tlBtn = $('aq-timelapse-btn')
    if (tlBtn) tlBtn.onclick = () => {
      timelapse = !timelapse
      tlBtn.classList.toggle('pri', timelapse)
      tlBtn.textContent = timelapse ? '⏩ 4× 縮時中' : '⏱ 縮時'
    }

    const shopBtn = $('aq-shop-btn')
    const drawer = $('aq-drawer')
    const drawerClose = $('aq-drawer-close')
    if (shopBtn && drawer) shopBtn.onclick = () => { drawer.classList.toggle('hidden'); if (!drawer.classList.contains('hidden')) renderDrawer() }
    if (drawerClose && drawer) drawerClose.onclick = () => drawer.classList.add('hidden')

    document.querySelectorAll('.aq-dtab').forEach((btn) => {
      btn.onclick = () => {
        drawerTab = btn.dataset.dt || 'fish'
        document.querySelectorAll('.aq-dtab').forEach((b) => b.classList.toggle('pri', b === btn))
        renderDrawer()
      }
    })
  }

  function paintScrubAtPointer(clientX, clientY) {
    const rect = renderer.domElement.getBoundingClientRect()
    ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1
    ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1
    raycaster.setFromCamera(ndc, camera)
    const hits = raycaster.intersectObject(frontAlgae)
    if (!hits.length || !hits[0].uv) return
    const uv = hits[0].uv
    const cx = Math.floor(uv.x * MASK_W), cy = Math.floor(uv.y * MASK_H)
    let wiped = 0
    for (let dy = -3; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        if (dx * dx + dy * dy > 11) continue
        const x = cx + dx, y = cy + dy
        if (x < 0 || x >= MASK_W || y < 0 || y >= MASK_H) continue
        const idx = y * MASK_W + x
        if (scrubMaskData[idx] > 40) { scrubMaskData[idx] = 0; wiped++ }
      }
    }
    if (wiped > 0) {
      scrubMaskTex.needsUpdate = true
      pendingScrubAccum += wiped * 0.45
      if (tank && tank.water.algae > 0) {
        tank.water.algae = Math.max(0, tank.water.algae - wiped * 0.14)
        algaeMat.uniforms.uAmount.value = tank.water.algae / 100
        updateHud()
      }
    }
  }

  function getPinchDistance() {
    const pts = Array.from(activePointers.values())
    if (pts.length < 2) return 0
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
  }

  renderer.domElement.addEventListener('pointerdown', (e) => {
    if (!isActive || viewMode !== 'tank') return
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (activePointers.size >= 2) {
      dragging = false
      lastPinchDist = getPinchDistance()
      return
    }
    dragging = true
    movedDist = 0
    lastPx = e.clientX
    lastPy = e.clientY
    if (toolMode === 'scrub') paintScrubAtPointer(e.clientX, e.clientY)
    else renderer.domElement.style.cursor = 'grabbing'
  })

  renderer.domElement.addEventListener('pointerleave', () => {
    targetPtrX = 0
    targetPtrY = 0
  })

  window.addEventListener('pointermove', (e) => {
    if (!isActive || viewMode !== 'tank') return
    if (activePointers.has(e.pointerId)) {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    }
    if (activePointers.size >= 2) {
      const pd = getPinchDistance()
      if (lastPinchDist > 0 && pd > 0) {
        const delta = pd - lastPinchDist
        targetDist = Math.max(MIN_DIST, Math.min(MAX_DIST, targetDist - delta * 0.015))
        if (targetDist < 4.0 && !macroActive) {
          macroActive = true
          updateHud()
        }
      }
      lastPinchDist = pd
      movedDist += 20
      return
    }
    if (!dragging) {
      if (!zenMode && !isReducedMotion()) {
        const rect = renderer.domElement.getBoundingClientRect()
        if (rect.width > 0 && rect.height > 0) {
          const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2
          const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2
          if (Math.abs(nx) <= 1.1 && Math.abs(ny) <= 1.1) {
            targetPtrX = Math.max(-1, Math.min(1, nx))
            targetPtrY = Math.max(-1, Math.min(1, ny))
          }
        }
      }
      return
    }
    const dx = e.clientX - lastPx, dy = e.clientY - lastPy
    movedDist += Math.hypot(dx, dy)
    lastPx = e.clientX; lastPy = e.clientY
    if (toolMode === 'scrub') {
      paintScrubAtPointer(e.clientX, e.clientY)
    } else {
      targetYaw = Math.max(-0.98, Math.min(0.98, targetYaw - dx * 0.0055))
      targetPitch = Math.max(-0.22, Math.min(0.46, targetPitch + dy * 0.0045))
    }
  })

  function handlePointerEnd(e) {
    activePointers.delete(e.pointerId)
    if (activePointers.size < 2) lastPinchDist = 0
    if (!isActive || viewMode !== 'tank') return
    if (!dragging) return
    dragging = false
    renderer.domElement.style.cursor = toolMode === 'scrub' ? 'crosshair' : 'grab'
    if (toolMode === 'scrub' && pendingScrubAccum >= 3) {
      const amt = Math.min(45, Math.round(pendingScrubAccum))
      pendingScrubAccum = 0
      playWaterSfx('bubble')
      dispatchAction({ type: 'scrub', amount: amt })
      return
    }
    if (movedDist < 6) {
      const rect = renderer.domElement.getBoundingClientRect()
      if (rect.width < 1 || rect.height < 1) return
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(ndc, camera)

      // 優先序 (1): 珍珠拾取
      const pHits = raycaster.intersectObjects(pearlHitMeshes, false)
      if (pHits.length && pHits[0].object.userData.pearlId) {
        playWaterSfx('pearl')
        dispatchAction({ type: 'collect_pearl', pearlId: pHits[0].object.userData.pearlId })
        return
      }

      // 檢查魚隻與造景命中
      const fHits = raycaster.intersectObjects(fishHitMeshes, false)
      const dHits = raycaster.intersectObjects(decorHitTargets, false)

      // 優先序 (2): 若已處於微距對焦且點擊空白水體（未命中珍珠、魚隻與造景）-> 平滑拉回全景（不觸發驚魚）
      if (macroActive && !fHits.length && !dHits.length) {
        exitMacroMode(false)
        return
      }

      // 優先序 (3): 點擊魚隻或造景物件平滑微距對焦
      if (fHits.length && (!dHits.length || fHits[0].distance <= dHits[0].distance)) {
        const fRoot = fHits[0].object.userData.focusRoot
        const fid = fRoot && fRoot.userData.fishId
        if (fid) {
          enterMacroOnFish(fid)
          const sp = SPECIES_MAP[fRoot.userData.speciesId]
          toast('🔍 微距追焦：' + (sp ? sp.name : '魚兒'))
          return
        }
      }
      if (dHits.length) {
        const dRoot = dHits[0].object.userData.focusRoot
        const focusPt = dHits[0].point.clone()
        enterMacroOnPoint(focusPt, dRoot && dRoot.userData ? dRoot.userData.decorName : '造景')
        return
      }

      // 優先序 (4): 點擊前玻璃觸發水波與輕敲驚魚
      const gHits = raycaster.intersectObject(frontGlass, false)
      if (gHits.length) {
        playWaterSfx('tap')
        waterSurfaceMat.uniforms.uRippleT.value = 0
        waterSurfaceMat.uniforms.uRipplePos.value.set(gHits[0].point.x, gHits[0].point.z)
        for (const rt of fishRuntime.values()) {
          rt.scare = 1.6
          const away = rt.pos.clone().sub(gHits[0].point).normalize()
          rt.vel.addScaledVector(away, 1.8)
          if (rt.vel.lengthSq() > 1e-4) {
            rt.heading.copy(rt.vel).normalize()
            rt.speed = Math.min(2.4, rt.vel.length())
          }
        }
      }
    }
  }

  window.addEventListener('pointerup', handlePointerEnd)
  window.addEventListener('pointercancel', (e) => {
    activePointers.delete(e.pointerId)
    if (activePointers.size < 2) lastPinchDist = 0
    if (isActive && viewMode === 'tank') dragging = false
  })
  window.addEventListener('blur', () => {
    clearTankInputs()
    if (hallCtrl && typeof hallCtrl.clearInputs === 'function') hallCtrl.clearInputs()
  })

  renderer.domElement.addEventListener('wheel', (e) => {
    if (!isActive || viewMode !== 'tank') return
    e.preventDefault()
    targetDist = Math.max(MIN_DIST, Math.min(MAX_DIST, targetDist + e.deltaY * 0.004))
    if (targetDist < 4.0 && !macroActive) {
      macroActive = true
      updateHud()
    } else if (targetDist >= 5.6 && macroActive && !focusTarget) {
      macroActive = false
      updateHud()
    }
  }, { passive: false })

  // ── 尺寸自適應與 ResizeObserver 守衛（跳過隱藏 0×0 分頁）──
  function handleResize() {
    const w = host.clientWidth
    const h = host.clientHeight
    if (!w || !h || w <= 10 || h <= 10) return
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    renderer.setSize(w, h, false)
    shaders.hdrPipeline.resize(w, h)
  }
  handleResize()
  window.addEventListener('resize', handleResize)
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => {
      if (host.clientWidth > 10 && host.clientHeight > 10) handleResize()
    })
    ro.observe(host)
  }

  // ── 主動畫迴圈 ──
  let lastT = performance.now()
  let simTime = 0
  let rawClock = 0
  let rafId = 0

  function animate(now) {
    rafId = requestAnimationFrame(animate)
    if (!isActive || document.hidden) return
    const rawDt = Math.min(0.05, Math.max(0.001, (now - lastT) * 0.001))
    lastT = now
    rawClock += rawDt
    const dt = timelapse ? rawDt * 4.0 : rawDt
    simTime += dt

    if (viewMode === 'hall' && hallCtrl) {
      const cw = host.clientWidth || 960
      const ch = host.clientHeight || 540
      hallCtrl.updateAndRender(renderer, simTime, rawDt, cw, ch)
      return
    }

    const reduced = isReducedMotion()
    const syncState = timeSync.step(rawDt, reduced)

    // 第 2 層單向同步日／黃昏／夜物理光照
    applyTankTimeLighting(syncState)

    // Shader 時間推進（cpu 側取餘防止手機 mediump 精度停頓）與流體流場同步
    const wrappedTime = simTime % 1000
    const fLv = tank && tank.equipment ? (tank.equipment.filterLv || 1) : 1
    const bLv = tank && tank.equipment ? (tank.equipment.bubblerLv || 1) : 1
    tankFlowUniforms.uFlowStrength.value = 0.18 + (fLv - 1) * 0.08 + (bLv - 1) * 0.04
    tankFlowUniforms.uTurbulence.value = 0.85 + (bLv - 1) * 0.28
    tankCausticUniforms.uTime.value = wrappedTime
    plantTimeUniform.value = wrappedTime
    waterSurfaceMat.uniforms.uTime.value = wrappedTime
    waterSurfaceMat.uniforms.uRippleT.value += dt
    rayMat.uniforms.uTime.value = wrappedTime
    bokehMat.uniforms.uTime.value = wrappedTime

    // 細化器氣泡物理（浮力加速、減壓膨脹、觸面壓扁貼浮、破泡漣漪與微水珠噴濺）
    const activeBubbles = tank ? Math.min(BUBBLE_COUNT, 36 + (bLv - 1) * 38) : 45
    const bubbleSpanY = Math.max(0.2, WATER_TOP_Y - DIFF_BASE_Y)
    for (let i = 0; i < BUBBLE_COUNT; i++) {
      const b = bubbles[i]
      if (i >= activeBubbles) {
        b.surfTimer = 0
        tmpObj.scale.setScalar(0)
      } else if (b.surfTimer > 0) {
        b.surfTimer += dt
        b.surfX = Math.max(-HALF_W + 0.14, Math.min(HALF_W - 0.14, b.surfX + b.surfVx * dt))
        b.surfZ = Math.max(-HALF_D + 0.14, Math.min(HALF_D - 0.14, b.surfZ + b.surfVz * dt))
        const sp = Math.min(1, b.surfTimer / Math.max(0.06, b.surfDur))
        const bs = b.size * 1.15
        tmpObj.position.set(b.surfX, WATER_TOP_Y - 0.014, b.surfZ)
        tmpObj.scale.set(bs * (1.16 + sp * 0.24), bs * Math.max(0.16, 0.38 - sp * 0.20), bs * (1.16 + sp * 0.24))
        if (b.surfTimer >= b.surfDur) {
          spawnSurfaceRipple(b.surfX, b.surfZ, 0.56 + b.size * 0.55)
          if (b.size > 0.72) spawnBurstDroplets(b.surfX, b.surfZ, b.size > 0.96 ? 2 : 1)
          b.surfTimer = 0
          b.y = DIFF_BASE_Y + 0.12
          b.vy = 0.34 + Math.random() * 0.22
          b.x = DIFF_X + (Math.random() - 0.5) * 0.11
          b.z = DIFF_Z + (Math.random() - 0.5) * 0.11
        }
      } else {
        const maxVy = (0.68 + b.speed * 0.56) * (1 + (bLv - 1) * 0.14)
        b.vy = Math.min(maxVy, b.vy + 1.15 * dt)
        b.y += b.vy * dt
        const hFrac = Math.max(0, Math.min(1, (b.y - DIFF_BASE_Y) / bubbleSpanY))
        const plumeR = b.spiralR * 0.5 + hFrac * (0.14 + (bLv - 1) * 0.04)
        const turbX =
          Math.sin(simTime * 2.6 + b.phase + b.y * 3.1) * (0.022 + hFrac * 0.055) +
          Math.cos(simTime * 4.8 - b.wobPhase) * 0.011
        const turbZ =
          Math.cos(simTime * 2.3 + b.phase * 1.3 + b.y * 2.7) * (0.022 + hFrac * 0.055) +
          Math.sin(simTime * 4.5 + b.wobPhase) * 0.011
        const flowDriftX = -hFrac * 0.10 * tankFlowUniforms.uFlowStrength.value
        const bx = b.x + Math.cos(b.spreadAng) * plumeR + turbX + flowDriftX
        const bz = b.z + Math.sin(b.spreadAng) * plumeR + turbZ
        if (b.y > WATER_TOP_Y - 0.045) {
          b.surfTimer = 0.001
          b.surfDur = (i % 4 === 0 ? 0.24 : 0.09) + Math.random() * 0.16
          b.surfX = bx
          b.surfZ = bz
          b.surfVx = (Math.random() - 0.5) * 0.14 - 0.06 * tankFlowUniforms.uFlowStrength.value
          b.surfVz = (Math.random() - 0.5) * 0.14
        }
        tmpObj.position.set(bx, Math.min(WATER_TOP_Y - 0.018, b.y), bz)
        const decomp = 1.0 + hFrac * 0.38
        const wob = Math.sin(simTime * 7.2 + b.wobPhase + b.y * 5.0) * 0.14
        const bs = b.size * decomp
        tmpObj.scale.set(bs * (1.0 + wob), bs * (0.86 - wob * 0.65), bs * (1.0 - wob))
      }
      tmpObj.updateMatrix()
      bubbleIM.setMatrixAt(i, tmpObj.matrix)
    }
    bubbleIM.instanceMatrix.needsUpdate = true

    // 更新水面毛細漣漪環與微水珠拋物線噴濺
    for (let i = 0; i < RIPPLE_COUNT; i++) {
      const r = ripples[i]
      if (!r.active) {
        rippleLives[i] = 1
        tmpObj.scale.setScalar(0)
      } else {
        r.life += dt / r.dur
        if (r.life >= 1) {
          r.active = false
          rippleLives[i] = 1
          tmpObj.scale.setScalar(0)
        } else {
          rippleLives[i] = r.life
          const expand = (0.48 + (1 - Math.pow(1 - r.life, 2.05)) * 1.75) * r.scale
          tmpObj.position.set(r.x, WATER_TOP_Y + 0.004, r.z)
          tmpObj.scale.set(expand, 1, expand)
        }
      }
      tmpObj.updateMatrix()
      rippleIM.setMatrixAt(i, tmpObj.matrix)
    }
    rippleIM.instanceMatrix.needsUpdate = true
    if (rippleGeo.attributes && rippleGeo.attributes.aLife) rippleGeo.attributes.aLife.needsUpdate = true

    for (let i = 0; i < DROPLET_COUNT; i++) {
      const d = droplets[i]
      if (!d.active) {
        tmpObj.scale.setScalar(0)
      } else {
        d.vy -= 9.2 * dt
        d.x += d.vx * dt
        d.y += d.vy * dt
        d.z += d.vz * dt
        if (d.y <= WATER_TOP_Y - 0.012) {
          d.active = false
          tmpObj.scale.setScalar(0)
        } else {
          tmpObj.position.set(d.x, d.y, d.z)
          tmpObj.scale.setScalar(d.sz)
        }
      }
      tmpObj.updateMatrix()
      dropletIM.setMatrixAt(i, tmpObj.matrix)
    }
    dropletIM.instanceMatrix.needsUpdate = true

    // 飼料下沉
    for (let i = pellets.length - 1; i >= 0; i--) {
      const p = pellets[i]
      p.life -= dt
      p.mesh.position.y -= p.vy * dt
      p.mesh.position.x += Math.sin(simTime * 2.0 + p.phase) * 0.08 * dt
      const floorY = substrateHeight(p.mesh.position.x, p.mesh.position.z) + 0.04
      if (p.mesh.position.y < floorY) p.mesh.position.y = floorY
      if (p.life <= 0) { tankGroup.remove(p.mesh); pellets.splice(i, 1) }
    }

    // 魚群流暢 AI（角速度轉向＋側傾 banking＋Boids 群游＋物種生態分層＋3D 前瞻與無穿透避障＋JS 胸腹鰭根部對接）
    const obsHit = { cx: 0, cy: 0, cz: 0, dx: 0, dy: 0, dz: 0, dist: 0 }
    const closestOnObs = (px, py, pz, ob) => {
      if (ob.kind === 'sphere') {
        obsHit.cx = ob.x; obsHit.cy = ob.y; obsHit.cz = ob.z
      } else {
        const abx = ob.bx - ob.ax, aby = ob.by - ob.ay, abz = ob.bz - ob.az
        const abL2 = abx * abx + aby * aby + abz * abz
        const t = abL2 > 1e-6 ? Math.max(0, Math.min(1, ((px - ob.ax) * abx + (py - ob.ay) * aby + (pz - ob.az) * abz) / abL2)) : 0
        obsHit.cx = ob.ax + abx * t; obsHit.cy = ob.ay + aby * t; obsHit.cz = ob.az + abz * t
      }
      obsHit.dx = px - obsHit.cx
      obsHit.dy = py - obsHit.cy
      obsHit.dz = pz - obsHit.cz
      obsHit.dist = Math.hypot(obsHit.dx, obsHit.dy, obsHit.dz)
    }

    const syncAttachedFins = (rt) => {
      const swPh = rt.swimUniforms.uSwimPhase.value
      const swAmp = rt.swimUniforms.uSwimAmp.value
      const fLen = Math.max(0.05, rt.fishLen || 0.5)
      const fScale = rt.swimUniforms.uTailFreqScale ? rt.swimUniforms.uTailFreqScale.value : 1.0
      if (rt.pecAttach && rt.finL && rt.finR) {
        const pa = rt.pecAttach
        const env = Math.pow(Math.max(0, Math.min(1, (pa.uRoot - 0.10) / 0.90)), 1.55)
        const wp = swPh * fScale - pa.uRoot * 5.2
        const ampL = fLen * 0.16 * swAmp * env
        const swayZ = Math.sin(wp) * ampL
        const slopeX = Math.cos(wp) * (5.2 / fLen) * ampL
        const yawWave = Math.atan(slopeX)
        const flutter = Math.sin(swPh * 1.15) * 0.24
        rt.finL.position.z = pa.zBase + swayZ
        rt.finR.position.z = -pa.zBase + swayZ
        rt.finL.rotation.y = pa.baseYaw + yawWave + flutter
        rt.finR.rotation.y = -pa.baseYaw + yawWave - flutter
      }
      if (rt.pelvicAttach && rt.pelvicL && rt.pelvicR) {
        const pva = rt.pelvicAttach
        const env = Math.pow(Math.max(0, Math.min(1, (pva.uRoot - 0.10) / 0.90)), 1.55)
        const wp = swPh * fScale - pva.uRoot * 5.2
        const ampL = fLen * 0.16 * swAmp * env
        const swayZ = Math.sin(wp) * ampL
        const slopeX = Math.cos(wp) * (5.2 / fLen) * ampL
        const yawWave = Math.atan(slopeX)
        const flutter = Math.sin(swPh * 1.15 - 0.7) * 0.14
        rt.pelvicL.position.z = pva.zBase + swayZ
        rt.pelvicR.position.z = -pva.zBase + swayZ
        rt.pelvicL.rotation.y = pva.baseYaw + yawWave + flutter
        rt.pelvicR.rotation.y = -pva.baseYaw + yawWave - flutter
      }
    }

    const allFishArr = Array.from(fishRuntime.values())
    for (let fi = 0; fi < allFishArr.length; fi++) {
      const rt = allFishArr[fi]
      const fRad = rt.fishRadius || 0.14
      const fHalfLen = rt.fishHalfLen || 0.25
      const baseSpd = rt.baseSpeed || 1.0
      if (rt.scare > 0) rt.scare = Math.max(0, rt.scare - dt)

      const minX = -HALF_W + fRad + 0.10
      const maxX = HALF_W - fRad - 0.10
      const minZ = -HALF_D + fRad + 0.10
      const maxZ = HALF_D - fRad - 0.10
      const maxY = WATER_TOP_Y - fRad - 0.08
      const layerY =
        rt.preferredLayer === 'top'
          ? WATER_TOP_Y - 0.44
          : rt.preferredLayer === 'low'
            ? SUBSTRATE_BASE_Y + 0.44
            : 0.04
      const targetY = layerY + Math.sin(simTime * 0.48 + rt.wanderPhase) * 0.16

      let steerX = Math.sin(simTime * 0.52 + rt.wanderPhase) * 0.36
      let steerY = (targetY - rt.pos.y) * 1.15 + Math.cos(simTime * 0.68 + rt.wanderPhase * 1.3) * 0.14
      let steerZ = Math.cos(simTime * 0.44 + rt.wanderPhase * 0.8) * 0.34
      let chasingFood = false

      // 尋食搶食
      if (pellets.length > 0 && rt.scare <= 0.1) {
        let best = pellets[0], bestD = 999
        for (let pi = 0; pi < pellets.length; pi++) {
          const p = pellets[pi]
          const d = rt.pos.distanceTo(p.mesh.position)
          if (d < bestD) { bestD = d; best = p }
        }
        if (bestD < Math.max(0.22, fRad + 0.12)) {
          tankGroup.remove(best.mesh)
          pellets.splice(pellets.indexOf(best), 1)
          playWaterSfx('bubble')
        } else {
          const dx = best.mesh.position.x - rt.pos.x
          const dy = best.mesh.position.y - rt.pos.y
          const dz = best.mesh.position.z - rt.pos.z
          const inv = 1 / Math.max(0.01, bestD)
          steerX = dx * inv * 2.4
          steerY = dy * inv * 2.2
          steerZ = dz * inv * 2.4
          chasingFood = true
        }
      }

      // 柔和 Boids 群游（同種 schooling 物種）與全體間距避讓
      let alignX = 0, alignY = 0, alignZ = 0, cohX = 0, cohY = 0, cohZ = 0, mateN = 0
      for (let oi = 0; oi < allFishArr.length; oi++) {
        if (oi === fi) continue
        const other = allFishArr[oi]
        const dx = rt.pos.x - other.pos.x
        const dy = rt.pos.y - other.pos.y
        const dz = rt.pos.z - other.pos.z
        const d = Math.hypot(dx, dy, dz)
        const minSep = fRad + (other.fishRadius || 0.14) + 0.12
        if (d < minSep && d > 1e-4) {
          const push = ((minSep - d) / minSep) * 1.85
          steerX += (dx / d) * push
          steerY += (dy / d) * push * 0.7
          steerZ += (dz / d) * push
        }
        if (rt.schooling && !chasingFood && other.speciesId === rt.speciesId && d < 1.35 && d > 1e-4) {
          alignX += other.heading.x
          alignY += other.heading.y
          alignZ += other.heading.z
          cohX += other.pos.x
          cohY += other.pos.y
          cohZ += other.pos.z
          mateN += 1
        }
      }
      if (mateN > 0) {
        const invN = 1 / mateN
        steerX += alignX * invN * 0.65 + (cohX * invN - rt.pos.x) * 0.48
        steerY += alignY * invN * 0.45 + (cohY * invN - rt.pos.y) * 0.36
        steerZ += alignZ * invN * 0.65 + (cohZ * invN - rt.pos.z) * 0.48
      }

      // 第 1 層避障：3D 前瞻射線球體預判轉向（含高枝沉木、岩石、珊瑚、海葵、陶罐、百合管、加溫棒、細化器與水草叢）
      const lookDist = fHalfLen + 0.30
      const probeX = rt.pos.x + rt.heading.x * lookDist
      const probeY = rt.pos.y + rt.heading.y * lookDist
      const probeZ = rt.pos.z + rt.heading.z * lookDist
      const applyAvoidSteer = (list) => {
        for (let oi = 0; oi < list.length; oi++) {
          const ob = list[oi]
          const margin = ob.r + fRad + (ob.soft ? 0.16 : 0.28)
          closestOnObs(rt.pos.x, rt.pos.y, rt.pos.z, ob)
          let minD = obsHit.dist
          let ux = obsHit.dx, uy = obsHit.dy, uz = obsHit.dz
          closestOnObs(probeX, probeY, probeZ, ob)
          if (obsHit.dist < minD) {
            minD = obsHit.dist
            ux = obsHit.dx; uy = obsHit.dy; uz = obsHit.dz
          }
          if (minD < margin) {
            const inv = 1 / Math.max(0.02, minD)
            const nx = minD > 0.02 ? ux * inv : 0
            const ny = minD > 0.02 ? uy * inv : 1
            const nz = minD > 0.02 ? uz * inv : 0
            const strength = ((margin - minD) / margin) * (ob.soft ? 1.55 : 4.2)
            // 結合徑向推力與切向繞行，避免正面卡死
            const tangDot = -nz * rt.heading.x + nx * rt.heading.z
            const tangSign = tangDot >= 0 ? 1 : -1
            steerX += (nx * 0.72 - nz * tangSign * 0.75) * strength
            steerY += ny * strength * 0.65
            steerZ += (nz * 0.72 + nx * tangSign * 0.75) * strength
          }
        }
      }
      applyAvoidSteer(hardscapeObstacles)
      applyAvoidSteer(equipObstacles)

      // 柔順邊界引導（玻璃壁、水面與局部底砂）
      const wallPad = 0.28
      if (rt.pos.x > maxX - wallPad) steerX -= ((rt.pos.x - (maxX - wallPad)) / wallPad) * 2.6
      if (rt.pos.x < minX + wallPad) steerX += (((minX + wallPad) - rt.pos.x) / wallPad) * 2.6
      if (rt.pos.z > maxZ - wallPad) steerZ -= ((rt.pos.z - (maxZ - wallPad)) / wallPad) * 2.6
      if (rt.pos.z < minZ + wallPad) steerZ += (((minZ + wallPad) - rt.pos.z) / wallPad) * 2.6
      if (rt.pos.y > maxY - 0.18) steerY -= ((rt.pos.y - (maxY - 0.18)) / 0.18) * 2.4
      const localFloorY = substrateHeight(rt.pos.x, rt.pos.z) + fRad + 0.08
      if (rt.pos.y < localFloorY + 0.18) steerY += (((localFloorY + 0.18) - rt.pos.y) / 0.18) * 2.8

      // 速度與角速度平滑轉向（加入自然停游／衝滑 Burst-and-Glide 呼吸節奏）
      const pBurstWave = Math.sin(simTime * 0.92 + rt.wanderPhase * 1.7)
      const pBurst = pBurstWave > 0.12 ? 0.30 + 0.70 * Math.pow((pBurstWave - 0.12) / 0.88, 1.35) : 0.14
      const targetSpd = rt.scare > 0 ? 2.10 * baseSpd : chasingFood ? 1.38 * baseSpd : (0.36 + 0.56 * pBurst) * baseSpd
      if (!chasingFood && rt.scare <= 0) steerY += Math.sin(simTime * 1.9 + rt.wanderPhase) * 0.14
      rt.speed += (targetSpd - rt.speed) * Math.min(1, dt * (rt.scare > 0 ? 8.0 : 3.6))

      let desX = rt.heading.x * rt.speed + steerX * dt * 2.1
      let desY = rt.heading.y * rt.speed + steerY * dt * 1.9
      let desZ = rt.heading.z * rt.speed + steerZ * dt * 2.1
      const desLen = Math.hypot(desX, desY, desZ) || 1
      desX /= desLen; desY /= desLen; desZ /= desLen

      const dotH = Math.max(-1, Math.min(1, rt.heading.x * desX + rt.heading.y * desY + rt.heading.z * desZ))
      const angDiff = Math.acos(dotH)
      const maxTurn = (rt.scare > 0 ? 6.4 : chasingFood ? 4.4 : 2.65) * dt
      if (angDiff > 1e-4) {
        const blend = Math.min(1, maxTurn / angDiff)
        rt.heading.set(
          rt.heading.x + (desX - rt.heading.x) * blend,
          rt.heading.y + (desY - rt.heading.y) * blend,
          rt.heading.z + (desZ - rt.heading.z) * blend,
        ).normalize()
      }
      rt.vel.copy(rt.heading).multiplyScalar(rt.speed)
      rt.pos.addScaledVector(rt.vel, dt)

      // 魚與魚最小間距分離（避免多條魚同時爭食飼料時彼此重疊穿模）
      for (let oi = 0; oi < allFishArr.length; oi++) {
        if (oi === fi) continue
        const other = allFishArr[oi]
        const dx = rt.pos.x - other.pos.x
        const dy = rt.pos.y - other.pos.y
        const dz = rt.pos.z - other.pos.z
        const dist = Math.hypot(dx, dy, dz)
        const minFishSep = fRad + (other.fishRadius || 0.14) + 0.04
        if (dist < minFishSep) {
          const inv = 1 / Math.max(0.005, dist)
          const nx = dist > 0.005 ? dx * inv : fi < oi ? 1 : -1
          const ny = dist > 0.005 ? dy * inv : 0
          const nz = dist > 0.005 ? dz * inv : 0
          const corr = (minFishSep - dist) * 0.55
          rt.pos.x += nx * corr
          rt.pos.y += ny * corr * 0.75
          rt.pos.z += nz * corr
          const vn = rt.vel.x * nx + rt.vel.y * ny + rt.vel.z * nz
          if (vn < 0) {
            rt.vel.x -= vn * nx * 0.65
            rt.vel.y -= vn * ny * 0.65
            rt.vel.z -= vn * nz * 0.65
          }
        }
      }

      // 第 2 層避障：硬性 3D 無穿透投影解算（含切向速度保留）
      for (let iter = 0; iter < 2; iter++) {
        for (let listIdx = 0; listIdx < 2; listIdx++) {
          const list = listIdx === 0 ? hardscapeObstacles : equipObstacles
          for (let oi = 0; oi < list.length; oi++) {
            const ob = list[oi]
            if (ob.soft) continue
            const minClear = ob.r + fRad + 0.08
            closestOnObs(rt.pos.x, rt.pos.y, rt.pos.z, ob)
            if (obsHit.dist < minClear) {
              const inv = 1 / Math.max(0.005, obsHit.dist)
              const nx = obsHit.dist > 0.005 ? obsHit.dx * inv : 0
              const ny = obsHit.dist > 0.005 ? obsHit.dy * inv : 1
              const nz = obsHit.dist > 0.005 ? obsHit.dz * inv : 0
              rt.pos.set(obsHit.cx + nx * minClear, obsHit.cy + ny * minClear, obsHit.cz + nz * minClear)
              const vn = rt.vel.x * nx + rt.vel.y * ny + rt.vel.z * nz
              if (vn < 0) {
                rt.vel.x -= vn * nx
                rt.vel.y -= vn * ny
                rt.vel.z -= vn * nz
              }
            }
          }
        }
      }

      // 硬性玻璃壁、水面與局部底砂邊界投影＋切向滑行
      if (rt.pos.x < minX) { rt.pos.x = minX; if (rt.vel.x < 0) rt.vel.x *= -0.35 }
      if (rt.pos.x > maxX) { rt.pos.x = maxX; if (rt.vel.x > 0) rt.vel.x *= -0.35 }
      if (rt.pos.z < minZ) { rt.pos.z = minZ; if (rt.vel.z < 0) rt.vel.z *= -0.35 }
      if (rt.pos.z > maxZ) { rt.pos.z = maxZ; if (rt.vel.z > 0) rt.vel.z *= -0.35 }
      const clampFloorY = substrateHeight(rt.pos.x, rt.pos.z) + fRad + 0.08
      if (rt.pos.y < clampFloorY) { rt.pos.y = clampFloorY; if (rt.vel.y < 0) rt.vel.y = Math.max(0.02, -rt.vel.y * 0.25) }
      if (rt.pos.y > maxY) { rt.pos.y = maxY; if (rt.vel.y > 0) rt.vel.y = Math.min(-0.02, -rt.vel.y * 0.25) }
      if (rt.vel.lengthSq() > 1e-5) rt.heading.copy(rt.vel).normalize()

      const newYaw = Math.atan2(-rt.heading.z, rt.heading.x)
      let dYaw = newYaw - rt.yaw
      while (dYaw > Math.PI) dYaw -= Math.PI * 2
      while (dYaw < -Math.PI) dYaw += Math.PI * 2
      const yawRate = dYaw / Math.max(0.001, dt)
      rt.yaw = newYaw

      const targetPitch = Math.max(-0.42, Math.min(0.42, Math.asin(Math.max(-0.92, Math.min(0.92, rt.heading.y)))))
      rt.pitch += (targetPitch - rt.pitch) * Math.min(1, dt * 8.0)
      const targetRoll = Math.max(-0.28, Math.min(0.28, -yawRate * 0.14))
      rt.roll += (targetRoll - rt.roll) * Math.min(1, dt * 7.5)

      rt.group.position.copy(rt.pos)
      rt.group.rotation.set(rt.roll, rt.yaw, rt.pitch, 'YZX')

      const spdRatio = rt.speed / Math.max(0.2, baseSpd)
      const turnEffort = Math.min(0.45, Math.abs(yawRate) * 0.12)
      rt.phase += dt * (rt.scare > 0 ? 19.5 : (5.8 + spdRatio * 5.2 + turnEffort * 4.0))
      // 驅動 GLSL S 型全身連續擺尾 + 同步胸腹鰭根部與身體波浪
      rt.swimUniforms.uSwimPhase.value = rt.phase % 628.3185
      rt.swimUniforms.uSwimAmp.value = rt.scare > 0 ? 1.85 : Math.min(1.55, 0.58 + spdRatio * 0.54 + turnEffort)
      syncAttachedFins(rt)
    }

    // 微距焦點追蹤更新
    if (focusTarget && focusTarget.kind === 'fish') {
      const frt = fishRuntime.get(focusTarget.id)
      if (frt) desiredFocusPos.copy(frt.pos)
      else exitMacroMode(false)
    } else if (focusTarget && focusTarget.kind === 'point') {
      desiredFocusPos.copy(focusTarget.pos)
    } else {
      desiredFocusPos.copy(DEFAULT_FOCUS)
    }

    // 觀賞模式慢速運鏡 + Anchored Lissajous 雙頻呼吸視差 + 阻尼指標微視差
    if (zenMode && !dragging) {
      targetYaw = Math.sin(simTime * 0.14) * 0.38
      targetPitch = 0.06 + Math.cos(simTime * 0.1) * 0.05
    }
    const camDamp = Math.min(1, rawDt * 6.2)
    yaw += (targetYaw - yaw) * camDamp
    pitch += (targetPitch - pitch) * camDamp
    dist += (targetDist - dist) * camDamp
    focusPos.lerp(desiredFocusPos, Math.min(1, rawDt * 5.2))

    if (reduced) {
      ptrX = 0; ptrY = 0
      camera.up.set(0, 1, 0)
    } else {
      ptrX += (targetPtrX - ptrX) * camDamp
      ptrY += (targetPtrY - ptrY) * camDamp
    }

    const idleParallax = !dragging && !reduced && activePointers.size < 2
    const lissYaw = idleParallax ? (Math.sin(rawClock * 0.72) * 0.032 + Math.sin(rawClock * 0.31) * 0.014) : 0
    const lissPitch = idleParallax ? (Math.cos(rawClock * 0.58) * 0.016 + Math.sin(rawClock * 1.18) * 0.006) : 0
    const lissRoll = idleParallax ? (Math.sin(rawClock * 0.47 + 0.7) * 0.008) : 0

    const effYaw = yaw + lissYaw + (reduced ? 0 : ptrX * 0.055)
    const effPitch = Math.max(-0.24, Math.min(0.48, pitch + lissPitch + (reduced ? 0 : -ptrY * 0.038)))

    const wantNear = dist < 3.8 ? 0.05 : 0.1
    if (Math.abs(camera.near - wantNear) > 0.001) {
      camera.near = wantNear
      camera.updateProjectionMatrix()
    }

    camera.position.set(
      focusPos.x + Math.sin(effYaw) * Math.cos(effPitch) * dist,
      focusPos.y + Math.sin(effPitch) * dist + (macroActive ? 0.06 : 0.22),
      focusPos.z + Math.cos(effYaw) * Math.cos(effPitch) * dist,
    )
    camera.up.set(Math.sin(lissRoll), Math.cos(lissRoll), 0)
    camera.lookAt(focusPos)

    // 同步散景對焦距離至焦平面
    bokehMat.uniforms.uFocusDist.value = camera.position.distanceTo(focusPos)

    // 統一透過 HDR + 5 階 Bloom + ACES 管線輸出
    shaders.hdrPipeline.render(scene, camera, simTime, lastGradeOpts)
  }

  // ── 暴露控制鉤子給 Arcade 主殼 ──
  window.__AQUARIUM_CTRL__ = {
    setActive(on) {
      isActive = Boolean(on)
      if (isActive) {
        timeSync.refreshFromStorage()
        handleResize()
        lastT = performance.now()
        renderDrawer()
      } else {
        clearTankInputs()
        if (hallCtrl && typeof hallCtrl.clearInputs === 'function') hallCtrl.clearInputs()
      }
    },
    refresh() {
      loadProfile().then(() => onStateSynced(null))
    },
  }

  bindUi()
  setLoadingProgress(10, '正循著潮聲走進海神大廳…', '10% · 踏上大理石迴廊')
  await loadProfile()
  setLoadingProgress(16, '穹頂日光灑向環狀魚缸，魚群準備迎接您…', '16% · 微風拂過水面')
  await enterHallMode()
  rebuildDecor()
  rebuildPearlsAndEggs()
  rafId = requestAnimationFrame(animate)
  // 安全兜底：避免網路異常時載入遮罩卡住
  setTimeout(() => { finishLoadingVeil() }, 10000)
})()
`

export const AQUARIUM_CLIENT_JS =
	AQUARIUM_SHADERS_JS +
	'\n' +
	ISLAND_SCULPT_JS +
	'\n' +
	AQUARIUM_JELLY_JS +
	'\n' +
	AQUARIUM_HALL_JS +
	'\n' +
	AQUARIUM_BODY_JS
