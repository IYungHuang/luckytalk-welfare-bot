// 寫實質感 3D 精品水草缸（Aquarium）前端引擎
// 100% 純 Three.js 程序化幾何＋自訂 GLSL Shader，零外部貼圖或模型。
// 重要：全檔位於 String.raw 內，請勿出現未轉義反引號或錢號加大括號插值。

export const AQUARIUM_CLIENT_JS = String.raw`
;(async function () {
  const host = document.getElementById('aq-stage')
  if (!host || host.dataset.booted === '1') return
  host.dataset.booted = '1'

  const api = window.__ARCADE_BRIDGE__
  const LOCAL_SAVE_KEY = 'lt_aquarium_profile_v1'
  const ISLAND_SAVE_KEY = 'luckytalk_island_v1'
  const $ = (id) => document.getElementById(id)

  const loadingEl = $('aq-loading')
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

  const LIGHT_CONFIG = {
    day: { label: '日光', bgTop: 0x10212b, bgBot: 0x071017, fog: 0x0d2b36, led: 0xeefaff, key: 0xfff8eb, keyInt: 2.35, amb: 0x6ea8c4, ambInt: 1.05, rayCol: 0x8fe8ff, rayAlpha: 0.14, causticCol: 0x93f2ff, causticStr: 0.55 },
    sunset: { label: '暮光', bgTop: 0x2a1820, bgBot: 0x0c0b14, fog: 0x1e1d2d, led: 0xffd0a0, key: 0xffaa70, keyInt: 2.0, amb: 0x8d6e8f, ambInt: 0.9, rayCol: 0xffb884, rayAlpha: 0.15, causticCol: 0xffc88f, causticStr: 0.45 },
    moon: { label: '月光', bgTop: 0x070d1d, bgBot: 0x03060c, fog: 0x07142b, led: 0x60a5fa, key: 0x7dd3fc, keyInt: 1.25, amb: 0x2b4570, ambInt: 0.85, rayCol: 0x60a5fa, rayAlpha: 0.12, causticCol: 0x58a6ff, causticStr: 0.38 },
    plant: { label: '育草', bgTop: 0x102028, bgBot: 0x070f15, fog: 0x0d2e2b, led: 0xd9f99d, key: 0xfefce8, keyInt: 2.65, amb: 0x67b89c, ambInt: 1.15, rayCol: 0xbef264, rayAlpha: 0.16, causticCol: 0xa7f3d0, causticStr: 0.62 },
  }

  const THEME_COLORS = {
    ada_planted: { deep: 0x2b241c, mid: 0x4b3f2f, sand: 0xbfa982 },
    coral_reef: { deep: 0x6a7882, mid: 0xa6b2b8, sand: 0xe6dec8 },
    zen_iwagumi: { deep: 0x2c3238, mid: 0x4d565e, sand: 0x8d99a4 },
  }

  // ── 柔和 WebAudio 水下音效（服從全域 sfxOn）──
  function playWaterSfx(kind) {
    try {
      if (api && typeof api.isSfxOn === 'function' && !api.isSfxOn()) return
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
  let viewMode = 'hall' // 'hall' (第1層：群組大魚缸＋個人魚缸列表) | 'tank' (第2層：個人魚缸養殖/維護)
  let viewingReadOnly = false
  let useLocalFallback = false
  let drawerTab = 'fish'
  let toolMode = 'view' // 'view' | 'scrub'
  let zenMode = false
  let timelapse = false
  let isActive = true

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
        cur.coins = Math.max(0, Math.floor(coins))
        localStorage.setItem(ISLAND_SAVE_KEY, JSON.stringify(cur))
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
        if (res.ok) {
          const data = await res.json()
          if (data && data.profile && data.tank) {
            profile = data.profile
            tank = data.tank
            writeIslandCoins(profile.coins)
            saveLocal()
            if (data.message) toast(data.message)
            onStateSynced(action)
            return data
          }
        }
      } catch {}
    }
    // 本地降級動作處理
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
    } else if (action.type === 'set_light') {
      tank.equipment.lightMode = action.mode
      msg = '已切換缸燈光譜：' + (LIGHT_CONFIG[action.mode] ? LIGHT_CONFIG[action.mode].label : action.mode)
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

  // ── 3D 場景初始化 ──
  const TANK_W = 6.0, TANK_H = 3.0, TANK_D = 2.6
  const HALF_W = TANK_W * 0.5, HALF_H = TANK_H * 0.5, HALF_D = TANK_D * 0.5
  const WATER_TOP_Y = HALF_H - 0.14
  const SUBSTRATE_BASE_Y = -HALF_H + 0.34

  let renderer = null
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', alpha: false })
  } catch (err) {
    if (loadingEl) loadingEl.innerHTML = '<div>⚠️ 瀏覽器不支援 WebGL</div>'
    return
  }
  const maxDpr = Math.min(window.devicePixelRatio || 1, 1.5)
  renderer.setPixelRatio(maxDpr)
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.12
  renderer.outputColorSpace = THREE.SRGBColorSpace
  host.innerHTML = ''
  host.appendChild(renderer.domElement)
  renderer.domElement.style.cssText = 'width:100%;height:100%;display:block;touch-action:none;cursor:grab'

  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x0c1b24)
  scene.fog = new THREE.FogExp2(0x0d2b36, 0.045)

  const camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 60)
  camera.position.set(0, 0.45, 7.6)

  // 光源系統（固定光源集，不於執行期增減）
  const hemiLight = new THREE.HemisphereLight(0x88d4f0, 0x1e2923, 0.95)
  scene.add(hemiLight)

  const keyLight = new THREE.DirectionalLight(0xfff8eb, 2.35)
  keyLight.position.set(1.8, 6.2, 3.2)
  scene.add(keyLight)

  const rimLight = new THREE.DirectionalLight(0x52c8e8, 0.95)
  rimLight.position.set(-4.2, 2.4, -3.5)
  scene.add(rimLight)

  const tankGroup = new THREE.Group()
  scene.add(tankGroup)

  // ── 建築展間背牆與胡桃木底櫃 ──
  const backdropGeo = new THREE.PlaneGeometry(34, 18)
  const backdropMat = new THREE.ShaderMaterial({
    uniforms: {
      uTop: { value: new THREE.Color(0x10212b) },
      uBot: { value: new THREE.Color(0x071017) },
      uGlow: { value: new THREE.Color(0x28627a) },
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: [
      'uniform vec3 uTop, uBot, uGlow;',
      'varying vec2 vUv;',
      'void main(){',
      '  float d = length((vUv - vec2(0.5, 0.56)) * vec2(1.4, 1.0));',
      '  vec3 col = mix(uBot, uTop, smoothstep(0.0, 1.0, vUv.y));',
      '  col += uGlow * exp(-d * d * 4.2) * 0.42;',
      '  gl_FragColor = vec4(col, 1.0);',
      '}',
    ].join('\n'),
    depthWrite: false,
  })
  const backdropMesh = new THREE.Mesh(backdropGeo, backdropMat)
  backdropMesh.position.set(0, 0.4, -4.5)
  scene.add(backdropMesh)

  // 胡桃木底櫃 + 超薄消光墊
  const woodMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1e, roughness: 0.72, metalness: 0.05 })
  const cabinet = new THREE.Mesh(new THREE.BoxGeometry(TANK_W + 0.14, 2.2, TANK_D + 0.14), woodMat)
  cabinet.position.set(0, -HALF_H - 1.13, 0)
  tankGroup.add(cabinet)
  const matPad = new THREE.Mesh(
    new THREE.BoxGeometry(TANK_W + 0.04, 0.05, TANK_D + 0.04),
    new THREE.MeshStandardMaterial({ color: 0x16191e, roughness: 0.9, metalness: 0.1 }),
  )
  matPad.position.set(0, -HALF_H - 0.025, 0)
  tankGroup.add(matPad)

  // 懸掛式鋁合金 LED 燈具＋兩條細鋼索
  const aluMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.28, metalness: 0.85 })
  const ledBody = new THREE.Mesh(new THREE.BoxGeometry(TANK_W - 0.5, 0.11, 0.42), aluMat)
  ledBody.position.set(0, HALF_H + 0.78, 0)
  tankGroup.add(ledBody)
  const ledStripMat = new THREE.MeshBasicMaterial({ color: 0xeefaff })
  const ledStrip = new THREE.Mesh(new THREE.PlaneGeometry(TANK_W - 0.75, 0.26), ledStripMat)
  ledStrip.rotation.x = Math.PI * 0.5
  ledStrip.position.set(0, HALF_H + 0.72, 0)
  tankGroup.add(ledStrip)
  const cableMat = new THREE.MeshBasicMaterial({ color: 0x64748b })
  for (const cx of [-2.2, 2.2]) {
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 3.6, 6), cableMat)
    cable.position.set(cx, HALF_H + 2.6, 0)
    tankGroup.add(cable)
  }

  // ── 動態焦散底床（起伏黑土／溪砂）──
  function substrateHeight(x, z) {
    const backSlope = (HALF_D - z) * 0.14
    const dune = Math.sin(x * 0.92 + 0.6) * 0.07 + Math.cos(z * 1.6) * 0.04
    const side = Math.min(1, Math.abs(x) / HALF_W) * 0.12
    return SUBSTRATE_BASE_Y + backSlope * 0.42 + dune + side
  }
  const subGeo = new THREE.PlaneGeometry(TANK_W - 0.04, TANK_D - 0.04, 48, 28)
  subGeo.rotateX(-Math.PI * 0.5)
  const sPos = subGeo.attributes.position
  for (let i = 0; i < sPos.count; i++) {
    sPos.setY(i, substrateHeight(sPos.getX(i), sPos.getZ(i)))
  }
  subGeo.computeVertexNormals()

  const substrateMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color(0x2b241c) },
      uMid: { value: new THREE.Color(0x4b3f2f) },
      uSand: { value: new THREE.Color(0xbfa982) },
      uCausticCol: { value: new THREE.Color(0x93f2ff) },
      uCausticStr: { value: 0.55 },
      uClarity: { value: 0.9 },
    },
    vertexShader: 'varying vec3 vW; varying vec2 vUv; void main(){ vUv = uv; vec4 wp = modelMatrix * vec4(position,1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }',
    fragmentShader: [
      'uniform float uTime, uCausticStr, uClarity;',
      'uniform vec3 uDeep, uMid, uSand, uCausticCol;',
      'varying vec3 vW; varying vec2 vUv;',
      'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
      'float caustic(vec2 p, float t){',
      '  float a = sin(p.x * 3.1 + t * 1.1) * cos(p.y * 2.9 - t * 0.9);',
      '  float b = sin((p.x * 2.2 - p.y * 2.6) + t * 0.85) * cos((p.x * 1.9 + p.y * 3.2) - t * 1.15);',
      '  float c = 1.0 - abs(a + b) * 0.55;',
      '  return pow(clamp(c, 0.0, 1.0), 5.0);',
      '}',
      'void main(){',
      '  float grain = hash(floor(vW.xz * 42.0)) * 0.12;',
      '  float pathMask = smoothstep(0.65, 0.15, abs(vW.x - sin(vW.z * 1.4) * 0.45) - 0.15) * smoothstep(-0.8, 0.9, vW.z);',
      '  vec3 base = mix(uDeep, uMid, smoothstep(0.0, 0.85, vUv.y) + grain);',
      '  base = mix(base, uSand * (0.9 + grain), pathMask * 0.82);',
      '  float c = caustic(vW.xz * 1.45, uTime) * 0.72 + caustic(vW.xz * 2.3 + 4.1, -uTime * 0.8) * 0.45;',
      '  float vig = smoothstep(3.2, 0.4, length(vW.xz * vec2(0.85, 1.15)));',
      '  vec3 col = base + uCausticCol * c * uCausticStr * uClarity * (0.45 + 0.55 * vig);',
      '  gl_FragColor = vec4(col, 1.0);',
      '}',
    ].join('\n'),
  })
  const substrateMesh = new THREE.Mesh(subGeo, substrateMat)
  tankGroup.add(substrateMesh)

  // 前側與左右側的底土切面厚度牆（看起來像真實 ADA 缸層次）
  const frontSoil = new THREE.Mesh(
    new THREE.BoxGeometry(TANK_W - 0.06, 0.42, 0.08),
    new THREE.MeshStandardMaterial({ color: 0x261f18, roughness: 0.95 }),
  )
  frontSoil.position.set(0, -HALF_H + 0.21, HALF_D - 0.06)
  tankGroup.add(frontSoil)

  // ── 水體背玻璃微漸層（營造深邃水色景深）──
  const backGlassMat = new THREE.ShaderMaterial({
    uniforms: {
      uTop: { value: new THREE.Color(0x165166) },
      uBot: { value: new THREE.Color(0x0a2530) },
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
  tankGroup.add(backGlass)

  // ── 波動水面半月板 Shader ──
  const waterSurfaceMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0x7be3f5) },
      uRippleT: { value: 10.0 },
      uRipplePos: { value: new THREE.Vector2(0, 0) },
    },
    vertexShader: [
      'uniform float uTime, uRippleT; uniform vec2 uRipplePos; varying vec2 vUv; varying float vH;',
      'void main(){',
      '  vUv = uv; vec3 p = position;',
      '  float w = sin(p.x * 2.4 + uTime * 1.8) * 0.018 + cos(p.y * 3.1 - uTime * 1.45) * 0.014;',
      '  float d = length(p.xy - uRipplePos);',
      '  if (uRippleT < 4.0) w += sin(d * 14.0 - uRippleT * 10.0) * exp(-d * 1.1 - uRippleT * 1.4) * 0.055;',
      '  p.z += w; vH = w;',
      '  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);',
      '}',
    ].join('\n'),
    fragmentShader: [
      'uniform vec3 uColor; varying vec2 vUv; varying float vH;',
      'void main(){',
      '  float spec = smoothstep(0.0, 0.045, vH + 0.016);',
      '  float edge = smoothstep(0.0, 0.08, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)));',
      '  vec3 col = mix(uColor * 0.65, vec3(0.95, 1.0, 1.0), spec * 0.62);',
      '  gl_FragColor = vec4(col, mix(0.68, 0.34, edge));',
      '}',
    ].join('\n'),
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  const waterSurface = new THREE.Mesh(new THREE.PlaneGeometry(TANK_W - 0.04, TANK_D - 0.04, 48, 22), waterSurfaceMat)
  waterSurface.rotation.x = -Math.PI * 0.5
  waterSurface.position.set(0, WATER_TOP_Y, 0)
  tankGroup.add(waterSurface)

  // ── 5 道柔和體積光束（God Rays）──
  const rayMeshes = []
  const rayMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0x8fe8ff) },
      uAlpha: { value: 0.14 },
      uTime: { value: 0 },
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: [
      'uniform vec3 uColor; uniform float uAlpha, uTime; varying vec2 vUv;',
      'void main(){',
      '  float horiz = sin(vUv.x * 3.14159);',
      '  float vert = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.12, 1.0 - vUv.y);',
      '  float shimmer = 0.8 + 0.2 * sin(vUv.x * 8.0 + uTime * 1.1);',
      '  gl_FragColor = vec4(uColor, horiz * horiz * vUv.y * uAlpha * shimmer);',
      '}',
    ].join('\n'),
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  })
  for (let i = 0; i < 5; i++) {
    const r = new THREE.Mesh(new THREE.PlaneGeometry(0.95 + (i % 2) * 0.25, 2.75), rayMat)
    r.position.set(-2.0 + i * 1.0, 0.08, -0.35 + (i % 2) * 0.25)
    r.rotation.z = -0.14 + (i - 2) * 0.035
    tankGroup.add(r)
    rayMeshes.push(r)
  }

  // ── 實體過濾器百合管、溫控加溫棒與陶瓷細化器 ──
  const glassEquipMat = new THREE.MeshPhysicalMaterial({ color: 0xe0f7ff, transparent: true, opacity: 0.42, roughness: 0.08, metalness: 0.1 })
  // 左後：進出水玻璃百合管
  const inflowPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 10), glassEquipMat)
  inflowPipe.position.set(-HALF_W + 0.24, 0.2, -HALF_D + 0.22)
  tankGroup.add(inflowPipe)
  const lilyBell = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.26, 12, 1, true), glassEquipMat)
  lilyBell.rotation.z = -Math.PI * 0.42
  lilyBell.position.set(-HALF_W + 0.44, WATER_TOP_Y - 0.18, -HALF_D + 0.22)
  tankGroup.add(lilyBell)

  // 右後：精準變頻加溫棒（附發光溫控環）
  const heaterTube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.055, 0.055, 1.45, 12),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.4 }),
  )
  heaterTube.position.set(HALF_W - 0.26, -0.25, -HALF_D + 0.22)
  tankGroup.add(heaterTube)
  const heaterRingMat = new THREE.MeshBasicMaterial({ color: 0x10b981 })
  const heaterRing = new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.015, 8, 16), heaterRingMat)
  heaterRing.rotation.x = Math.PI * 0.5
  heaterRing.position.set(HALF_W - 0.26, 0.22, -HALF_D + 0.22)
  tankGroup.add(heaterRing)

  // 右後底：陶瓷打氣細化器
  const diffuserMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13, 0.1, 0.09, 14),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45 }),
  )
  diffuserMesh.position.set(HALF_W - 0.55, SUBSTRATE_BASE_Y + 0.14, -HALF_D + 0.35)
  tankGroup.add(diffuserMesh)

  // ── 氣泡幕 InstancedMesh ──
  const BUBBLE_COUNT = 85
  const bubbleGeo = new THREE.SphereGeometry(0.03, 8, 6)
  const bubbleMat = new THREE.MeshBasicMaterial({ color: 0xe0faff, transparent: true, opacity: 0.62 })
  const bubbleIM = new THREE.InstancedMesh(bubbleGeo, bubbleMat, BUBBLE_COUNT)
  const bubbles = []
  const tmpObj = new THREE.Object3D()
  for (let i = 0; i < BUBBLE_COUNT; i++) {
    bubbles.push({
      x: HALF_W - 0.55 + (Math.random() - 0.5) * 0.24,
      y: SUBSTRATE_BASE_Y + 0.2 + Math.random() * 2.4,
      z: -HALF_D + 0.35 + (Math.random() - 0.5) * 0.24,
      speed: 0.55 + Math.random() * 0.85,
      size: 0.4 + Math.random() * 0.9,
      phase: Math.random() * Math.PI * 2,
    })
  }
  tankGroup.add(bubbleIM)

  // ── 下沉飼料顆粒 Pool ──
  const pellets = []
  const pelletGeo = new THREE.SphereGeometry(0.036, 7, 6)
  const pelletMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.7 })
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

  // ── 造景、魚卵與可點擊珍珠群組 ──
  const decorGroup = new THREE.Group()
  tankGroup.add(decorGroup)
  const pearlGroup = new THREE.Group()
  tankGroup.add(pearlGroup)
  const eggGroup = new THREE.Group()
  tankGroup.add(eggGroup)
  const swayNodes = []
  const pearlHitMeshes = []

  function clearGroup(g) {
    while (g.children.length > 0) {
      const ch = g.children[0]
      g.remove(ch)
    }
  }

  function buildDecorItem(item) {
    const def = DECOR_MAP[item.decorId] || DECOR_LIST[0]
    const g = new THREE.Group()
    const baseY = substrateHeight(item.x, item.z)
    g.position.set(item.x, baseY - 0.03, item.z)
    g.rotation.y = item.rotY || 0
    const sc = item.scale || 1.0
    g.scale.setScalar(sc)

    if (def.category === 'plant') {
      const bladeCount = item.decorId === 'vallisneria' ? 9 : 7
      const leafMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(def.color), roughness: 0.58, side: THREE.DoubleSide })
      const leafTipMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(def.accent), roughness: 0.52, side: THREE.DoubleSide })
      const pivot = new THREE.Group()
      for (let i = 0; i < bladeCount; i++) {
        const ang = (i / bladeCount) * Math.PI * 2
        const h = item.decorId === 'vallisneria' ? 1.15 + (i % 3) * 0.25 : 0.72 + (i % 3) * 0.18
        const w = item.decorId === 'amazon_sword' ? 0.18 : 0.085
        const geo = new THREE.PlaneGeometry(w, h, 1, 5)
        geo.translate(0, h * 0.5, 0)
        const gp = geo.attributes.position
        for (let k = 0; k < gp.count; k++) {
          const yy = gp.getY(k) / h
          gp.setZ(k, Math.sin(yy * 2.2) * 0.14 * yy)
        }
        geo.computeVertexNormals()
        const leaf = new THREE.Mesh(geo, i % 3 === 0 ? leafTipMat : leafMat)
        leaf.rotation.y = ang
        leaf.rotation.x = 0.16 + (i % 2) * 0.12
        pivot.add(leaf)
      }
      g.add(pivot)
      swayNodes.push({ obj: pivot, phase: item.x * 1.3 + item.z * 2.1, amp: item.decorId === 'vallisneria' ? 0.14 : 0.08 })
    } else if (item.decorId === 'driftwood') {
      const mat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.88, metalness: 0.02 })
      const curves = [
        [new THREE.Vector3(-0.78, 0.02, 0.08), new THREE.Vector3(-0.22, 0.42, -0.04), new THREE.Vector3(0.32, 0.68, 0.05), new THREE.Vector3(0.75, 0.96, -0.1)],
        [new THREE.Vector3(-0.18, 0.36, -0.02), new THREE.Vector3(0.08, 0.72, 0.14), new THREE.Vector3(0.38, 1.02, 0.24)],
        [new THREE.Vector3(-0.34, 0.28, 0.02), new THREE.Vector3(-0.56, 0.56, -0.18), new THREE.Vector3(-0.72, 0.88, -0.22)],
      ]
      const radii = [0.085, 0.048, 0.042]
      for (let i = 0; i < curves.length; i++) {
        const curve = new THREE.CatmullRomCurve3(curves[i])
        const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 18, radii[i], 8, false), mat)
        g.add(tube)
      }
      // 沉木底部小圓葉水榕點綴
      const anubMat = new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.45, side: THREE.DoubleSide })
      for (let i = 0; i < 4; i++) {
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), anubMat)
        leaf.scale.set(1.3, 0.18, 0.8)
        leaf.position.set(-0.25 + i * 0.11, 0.42 + (i % 2) * 0.08, 0.06 - i * 0.04)
        leaf.rotation.set(0.3, i * 0.9, 0.25)
        g.add(leaf)
      }
    } else if (def.category === 'hardscape') {
      const stoneMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(def.color), roughness: 0.82, flatShading: true })
      const mainGeo = new THREE.DodecahedronGeometry(0.38, 2)
      const mp = mainGeo.attributes.position
      for (let i = 0; i < mp.count; i++) {
        const vx = mp.getX(i), vy = mp.getY(i), vz = mp.getZ(i)
        const ridge = 1.0 + Math.sin(vx * 7.5 + vy * 5.2) * 0.16 + Math.cos(vz * 8.1) * 0.1
        mp.setXYZ(i, vx * 1.18 * ridge, vy * (vy > 0 ? 1.55 : 0.72) * ridge, vz * 0.78 * ridge)
      }
      mainGeo.computeVertexNormals()
      const main = new THREE.Mesh(mainGeo, stoneMat)
      main.position.set(0, 0.32, 0)
      g.add(main)
      const side = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24, 1), stoneMat)
      side.scale.set(1.15, 0.9, 0.8)
      side.position.set(0.36, 0.14, 0.14)
      side.rotation.z = -0.32
      g.add(side)
    } else if (def.category === 'coral') {
      const cMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(def.color), roughness: 0.48, emissive: new THREE.Color(def.color), emissiveIntensity: 0.16 })
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.065, 0.55 + (i % 2) * 0.2, 8), cMat)
        arm.position.set(Math.cos(ang) * 0.12, 0.28, Math.sin(ang) * 0.12)
        arm.rotation.z = Math.cos(ang) * 0.42
        arm.rotation.x = Math.sin(ang) * 0.42
        g.add(arm)
      }
      if (item.decorId === 'glow_anemone') swayNodes.push({ obj: g, phase: item.x * 2.0, amp: 0.07 })
    } else {
      // sunken_amphora 沉船陶罐
      const potMat = new THREE.MeshStandardMaterial({ color: 0xa16244, roughness: 0.82 })
      const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.52, 12), potMat)
      pot.rotation.z = 1.25
      pot.position.set(0, 0.18, 0)
      g.add(pot)
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.1, 0.16, 12), potMat)
      neck.rotation.z = 1.25
      neck.position.set(0.28, 0.26, 0)
      g.add(neck)
    }
    return g
  }

  function rebuildDecor() {
    clearGroup(decorGroup)
    swayNodes.length = 0
    if (!tank || !tank.decor) return
    for (let i = 0; i < tank.decor.length; i++) {
      decorGroup.add(buildDecorItem(tank.decor[i]))
    }
  }

  function rebuildPearlsAndEggs() {
    clearGroup(pearlGroup)
    clearGroup(eggGroup)
    pearlHitMeshes.length = 0
    if (!tank) return
    const pMat = new THREE.MeshStandardMaterial({ color: 0xfff8f1, roughness: 0.12, metalness: 0.45, emissive: 0xffe6a8, emissiveIntensity: 0.42 })
    const haloMat = new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.35 })
    for (const p of tank.pearls || []) {
      const py = substrateHeight(p.x, p.z) + 0.08
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.095, 16, 12), pMat)
      mesh.position.set(p.x, py, p.z)
      mesh.userData = { pearlId: p.id }
      pearlGroup.add(mesh)
      pearlHitMeshes.push(mesh)
      const halo = new THREE.Mesh(new THREE.RingGeometry(0.11, 0.18, 18), haloMat)
      halo.rotation.x = -Math.PI * 0.5
      halo.position.set(p.x, py - 0.06, p.z)
      pearlGroup.add(halo)
    }
    const eggMat = new THREE.MeshPhysicalMaterial({ color: 0xfff7d6, emissive: 0xf59e0b, emissiveIntensity: 0.28, transparent: true, opacity: 0.78, roughness: 0.1 })
    for (let i = 0; i < (tank.eggs || []).length; i++) {
      const eg = tank.eggs[i]
      const ex = -0.5 + (i % 4) * 0.36
      const ez = 0.25 + Math.floor(i / 4) * 0.28
      const ey = substrateHeight(ex, ez) + 0.07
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

  // ── 10 種差異化 3D 魚隻程序化建模 ──
  const fishRuntime = new Map() // fishId -> { group, tailPivot, finL, finR, pos, vel, phase, scare, state }
  const fishGroup = new THREE.Group()
  tankGroup.add(fishGroup)

  function createFishMesh(f) {
    const spec = SPECIES_MAP[f.speciesId] || SPECIES_LIST[0]
    const sil = spec.silhouette
    const g = new THREE.Group()

    let bodyHex = spec.bodyColor
    let accHex = spec.accentColor
    let finHex = spec.finColor
    let emHex = 0x000000
    let emInt = 0
    if (f.mutation === 'golden') { bodyHex = '#f59e0b'; accHex = '#fef08a'; finHex = '#fde047'; emHex = 0xd97706; emInt = 0.22 }
    else if (f.mutation === 'albino') { bodyHex = '#f8fafc'; accHex = '#fecdd3'; finHex = '#fff1f2'; emHex = 0xffffff; emInt = 0.14 }
    else if (f.mutation === 'iridescent') { bodyHex = '#22d3ee'; accHex = '#f472b6'; finHex = '#c084fc'; emHex = 0x38bdf8; emInt = 0.26 }

    const bodyMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(bodyHex), roughness: 0.26, metalness: sil === 'tuna' || f.mutation === 'golden' ? 0.55 : 0.22,
      emissive: emHex, emissiveIntensity: emInt,
    })
    const accMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(accHex), roughness: 0.3 })
    const finMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(finHex), roughness: 0.35, transparent: true, opacity: 0.78, side: THREE.DoubleSide })

    // 魚身尺寸比例（依剪影區分）
    let sx = 0.24, sy = 0.14, sz = 0.08
    if (sil === 'tetra') { sx = 0.16; sy = 0.068; sz = 0.045 }
    else if (sil === 'guppy') { sx = 0.18; sy = 0.08; sz = 0.05 }
    else if (sil === 'clown') { sx = 0.22; sy = 0.135; sz = 0.08 }
    else if (sil === 'betta') { sx = 0.21; sy = 0.12; sz = 0.065 }
    else if (sil === 'puffer') { sx = 0.19; sy = 0.185; sz = 0.175 }
    else if (sil === 'angel') { sx = 0.20; sy = 0.24; sz = 0.055 }
    else if (sil === 'koi') { sx = 0.31; sy = 0.135; sz = 0.11 }
    else if (sil === 'discus') { sx = 0.22; sy = 0.23; sz = 0.06 }
    else if (sil === 'tuna') { sx = 0.34; sy = 0.14; sz = 0.10 }
    else if (sil === 'dragon') { sx = 0.42; sy = 0.13; sz = 0.09 }

    const body = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), bodyMat)
    body.scale.set(sx, sy, sz)
    g.add(body)

    // 貼合魚身曲面的有機條紋（圓環／橢球切片，不再凸出方塊邊角）
    if (sil === 'clown' || sil === 'angel' || sil === 'discus') {
      const bandOffsets = sil === 'angel' ? [-0.055, 0.04] : [-0.075, 0.0, 0.075]
      for (const bx of bandOffsets) {
        const nx = Math.min(0.85, Math.abs(bx / sx))
        const rScale = Math.sqrt(Math.max(0.15, 1.0 - nx * nx))
        const band = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), accMat)
        band.scale.set(sx * 0.13, sy * rScale * 1.015, sz * rScale * 1.03)
        band.position.set(bx, 0, 0)
        g.add(band)
      }
    } else if (sil === 'koi' || sil === 'tetra') {
      const stripe = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), accMat)
      stripe.scale.set(sx * 0.62, sy * 0.42, sz * 1.02)
      stripe.position.set(sil === 'tetra' ? -0.025 : 0.03, sil === 'tetra' ? -0.015 : 0.035, 0)
      g.add(stripe)
    }

    // 背鰭
    const dShape = new THREE.Shape()
    if (sil === 'betta' || sil === 'angel') {
      dShape.moveTo(-sx * 0.55, 0); dShape.quadraticCurveTo(0, sy * 1.65, sx * 0.45, 0)
    } else if (sil === 'dragon') {
      dShape.moveTo(-sx * 0.72, 0); dShape.lineTo(-sx * 0.2, sy * 0.72); dShape.lineTo(sx * 0.35, 0)
    } else {
      dShape.moveTo(-sx * 0.42, 0); dShape.quadraticCurveTo(-0.02, sy * 0.9, sx * 0.3, 0)
    }
    const dorsal = new THREE.Mesh(new THREE.ShapeGeometry(dShape), finMat)
    dorsal.position.set(0, sy * 0.72, 0)
    g.add(dorsal)

    // 尾鰭樞紐（正弦擺尾）
    const tailPivot = new THREE.Group()
    tailPivot.position.set(-sx * 0.92, 0, 0)
    const tShape = new THREE.Shape()
    if (sil === 'betta' || sil === 'guppy') {
      tShape.moveTo(0, 0); tShape.quadraticCurveTo(-sx * 0.7, sy * 1.45, -sx * 1.15, sy * 0.9)
      tShape.quadraticCurveTo(-sx * 1.25, 0, -sx * 1.15, -sy * 0.9); tShape.quadraticCurveTo(-sx * 0.7, -sy * 1.45, 0, 0)
    } else {
      tShape.moveTo(0, 0); tShape.lineTo(-sx * 0.75, sy * 0.85); tShape.lineTo(-sx * 0.48, 0); tShape.lineTo(-sx * 0.75, -sy * 0.85); tShape.closePath()
    }
    const tail = new THREE.Mesh(new THREE.ShapeGeometry(tShape), finMat)
    tailPivot.add(tail)
    g.add(tailPivot)

    // 雙側胸鰭
    const finGeo = new THREE.PlaneGeometry(sx * 0.38, sy * 0.42)
    const finL = new THREE.Mesh(finGeo, finMat)
    finL.position.set(sx * 0.16, -sy * 0.25, sz * 0.95)
    finL.rotation.y = 0.55
    g.add(finL)
    const finR = new THREE.Mesh(finGeo, finMat)
    finR.position.set(sx * 0.16, -sy * 0.25, -sz * 0.95)
    finR.rotation.y = -0.55
    g.add(finR)

    // 雙眼
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a })
    const glintMat = new THREE.MeshBasicMaterial({ color: 0xffffff })
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(Math.max(0.016, sy * 0.18), 7, 6), eyeMat)
      eye.position.set(sx * 0.58, sy * 0.18, side * sz * 0.74)
      g.add(eye)
      const glint = new THREE.Mesh(new THREE.SphereGeometry(Math.max(0.006, sy * 0.06), 5, 4), glintMat)
      glint.position.set(sx * 0.61, sy * 0.22, side * sz * 0.86)
      g.add(glint)
    }

    const stageScale = f.stage === 'adult' ? 1.05 : f.stage === 'juvenile' ? 0.8 : 0.52
    g.scale.setScalar(stageScale)
    return { group: g, tailPivot, finL, finR, speciesId: f.speciesId }
  }

  function getActiveFishList() {
    if (viewMode === 'hall' && hallView && hallView.groupTank && Array.isArray(hallView.groupTank.fish)) {
      return hallView.groupTank.fish
    }
    return tank && Array.isArray(tank.fish) ? tank.fish : []
  }

  function syncFishMeshes() {
    const list = getActiveFishList()
    const aliveIds = new Set()
    for (const f of list) {
      aliveIds.add(f.id)
      let rt = fishRuntime.get(f.id)
      if (!rt) {
        const built = createFishMesh(f)
        fishGroup.add(built.group)
        const dir = Math.random() < 0.5 ? 1 : -1
        rt = {
          group: built.group,
          tailPivot: built.tailPivot,
          finL: built.finL,
          finR: built.finR,
          speciesId: f.speciesId,
          pos: new THREE.Vector3((Math.random() - 0.5) * 3.8, (Math.random() - 0.5) * 1.4, (Math.random() - 0.5) * 1.2),
          vel: new THREE.Vector3(dir * (0.45 + Math.random() * 0.35), (Math.random() - 0.5) * 0.12, (Math.random() - 0.5) * 0.18),
          phase: Math.random() * Math.PI * 2,
          scare: 0,
        }
        rt.group.position.copy(rt.pos)
        fishRuntime.set(f.id, rt)
      } else {
        const stageScale = f.stage === 'adult' ? 1.05 : f.stage === 'juvenile' ? 0.8 : 0.52
        rt.group.scale.setScalar(stageScale)
      }
    }
    for (const [id, rt] of fishRuntime.entries()) {
      if (!aliveIds.has(id)) {
        fishGroup.remove(rt.group)
        fishRuntime.delete(id)
      }
    }
  }

  // ── 內壁互動青苔 Shader 層 + 刮刀遮罩 DataTexture ──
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
      '  float moss = n(vUv * 12.0) * 0.6 + n(vUv * 26.0) * 0.4;',
      '  float mask = texture2D(uMask, vUv).r;',
      '  float a = smoothstep(0.32, 0.85, moss + edge * 0.55) * uAmount * 0.62 * mask;',
      '  gl_FragColor = vec4(vec3(0.24, 0.48, 0.22), a);',
      '}',
    ].join('\n'),
    transparent: true,
    depthWrite: false,
  })
  const frontAlgae = new THREE.Mesh(new THREE.PlaneGeometry(TANK_W - 0.04, TANK_H - 0.04), algaeMat)
  frontAlgae.position.set(0, 0, HALF_D - 0.015)
  tankGroup.add(frontAlgae)

  // ── 超白玻璃外框高光與矽利康接縫 ──
  const boxEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(TANK_W, TANK_H, TANK_D))
  const edgeLines = new THREE.LineSegments(boxEdges, new THREE.LineBasicMaterial({ color: 0x7be3d6, transparent: true, opacity: 0.42 }))
  tankGroup.add(edgeLines)
  const frontGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(TANK_W, TANK_H),
    new THREE.MeshPhysicalMaterial({ color: 0xdffaff, transparent: true, opacity: 0.07, roughness: 0.05, metalness: 0.1, reflectivity: 0.85 }),
  )
  frontGlass.position.set(0, 0, HALF_D)
  tankGroup.add(frontGlass)

  // ── 光譜與主題套用 ──
  function applyEnvironmentVisuals() {
    if (!tank) return
    const lcfg = LIGHT_CONFIG[tank.equipment.lightMode] || LIGHT_CONFIG.day
    backdropMat.uniforms.uTop.value.setHex(lcfg.bgTop)
    backdropMat.uniforms.uBot.value.setHex(lcfg.bgBot)
    backdropMat.uniforms.uGlow.value.setHex(lcfg.rayCol)
    scene.background.setHex(lcfg.bgBot)
    scene.fog.color.setHex(lcfg.fog)
    const clarity = Math.max(0.2, Math.min(1, tank.water.clarity / 100))
    scene.fog.density = 0.018 + (1 - clarity) * 0.075
    ledStripMat.color.setHex(lcfg.led)
    keyLight.color.setHex(lcfg.key)
    keyLight.intensity = lcfg.keyInt
    hemiLight.color.setHex(lcfg.amb)
    hemiLight.intensity = lcfg.ambInt
    rayMat.uniforms.uColor.value.setHex(lcfg.rayCol)
    rayMat.uniforms.uAlpha.value = lcfg.rayAlpha * (0.45 + 0.55 * clarity)
    substrateMat.uniforms.uCausticCol.value.setHex(lcfg.causticCol)
    substrateMat.uniforms.uCausticStr.value = lcfg.causticStr
    substrateMat.uniforms.uClarity.value = clarity
    backGlassMat.uniforms.uClarity.value = clarity
    algaeMat.uniforms.uAmount.value = Math.max(0, Math.min(1, tank.water.algae / 100))

    const tc = THEME_COLORS[tank.theme] || THEME_COLORS.ada_planted
    substrateMat.uniforms.uDeep.value.setHex(tc.deep)
    substrateMat.uniforms.uMid.value.setHex(tc.mid)
    substrateMat.uniforms.uSand.value.setHex(tc.sand)

    const tempDiff = Math.abs((tank.water.tempC || 25) - 25)
    heaterRingMat.color.setHex(tempDiff > 1.8 ? 0xf59e0b : 0x10b981)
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
        { uid: profile ? profile.uid : 'local', ownerName: profile ? profile.name : '我', tankName: tank ? tank.name : '我的水族箱', theme: tank ? tank.theme : 'ada_planted', fishCount: myFish.length, clarity: tank ? Math.round(tank.water.clarity) : 90, lightMode: tank ? tank.equipment.lightMode : 'day', pearlsCount: tank && tank.pearls ? tank.pearls.length : 0, fishPreview: myFish.slice(0, 4).map((f) => ({ speciesId: f.speciesId, emoji: (SPECIES_MAP[f.speciesId] || SPECIES_LIST[0]).emoji })), isMe: true },
        { uid: 'demo_orange', ownerName: '小橘', tankName: '珊瑚陽光小缸', theme: 'coral_reef', fishCount: 3, clarity: 94, lightMode: 'sunset', pearlsCount: 0, fishPreview: [{ emoji: '🐠' }, { emoji: '🐡' }, { emoji: '🎀' }], isMe: false, isDemo: true },
        { uid: 'demo_blue', ownerName: '阿藍', tankName: '深海霓虹生態缸', theme: 'zen_iwagumi', fishCount: 4, clarity: 94, lightMode: 'moon', pearlsCount: 0, fishPreview: [{ emoji: '🔹' }, { emoji: '💠' }, { emoji: '🌈' }, { emoji: '⭐' }], isMe: false, isDemo: true },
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

  function renderHallCards() {
    const box = $('aq-hall-cards')
    if (!box || !hallView) return
    let html = ''
    for (const m of hallView.memberTanks || []) {
      const icons = (m.fishPreview || []).map((p) => p.emoji || '🐠').join(' ')
      const badge = m.isMe ? '✨ 我的專屬' : (m.isDemo ? '展示缸' : '成員')
      const pearlTxt = m.isMe && m.pearlsCount > 0 ? ' · 🦪' + m.pearlsCount : ''
      html += '<button type="button" class="aq-tank-card' + (m.isMe ? ' me' : '') + '" data-open-uid="' + m.uid + '" data-is-me="' + (m.isMe ? '1' : '0') + '" data-owner="' + m.ownerName + '" data-demo="' + (m.isDemo ? '1' : '0') + '">'
      html += '<b>' + badge + '・' + m.ownerName + '</b>'
      html += '<div>' + m.tankName + '</div>'
      html += '<div class="aq-tc-sub">' + icons + ' · ' + m.fishCount + ' 條 · 清澈 ' + m.clarity + '%' + pearlTxt + '</div>'
      html += '</button>'
    }
    box.innerHTML = html
    box.querySelectorAll('[data-open-uid]').forEach((btn) => {
      btn.onclick = () => {
        const isMe = btn.dataset.isMe === '1'
        const isDemo = btn.dataset.demo === '1'
        openPersonalTank(btn.dataset.openUid, isMe, isDemo, btn.dataset.owner || '成員')
      }
    })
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
    if (wrap) wrap.classList.toggle('aq-readonly', viewMode === 'tank' && viewingReadOnly)
    if (viewMode === 'hall' && drawer) drawer.classList.add('hidden')
  }

  async function enterHallMode() {
    viewMode = 'hall'
    viewingReadOnly = false
    toolMode = 'view'
    renderer.domElement.style.cursor = 'grab'
    await loadHall()
    syncModeChrome()
    applyEnvironmentVisuals()
    syncFishMeshes()
    renderHallCards()
    updateHud()
    targetDist = 8.4
  }

  async function openPersonalTank(targetUid, isMe, isDemo, ownerName) {
    viewMode = 'tank'
    viewingReadOnly = !isMe
    if (!isMe) {
      if (isDemo || useLocalFallback) {
        toast('👀 正在參觀 ' + ownerName + ' 的示範小魚缸（可餵食與輕敲玻璃互動）')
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
    const lBtn = $('aq-light-btn')
    if (lBtn) {
      const lc = LIGHT_CONFIG[tank.equipment.lightMode] || LIGHT_CONFIG.day
      lBtn.textContent = '💡 ' + lc.label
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

  // ── 工具列與抽屜按鈕綁定 ──
  function bindUi() {
    const backHallBtn = $('aq-back-hall-btn')
    if (backHallBtn) backHallBtn.onclick = () => enterHallMode()

    const hallFeedBtn = $('aq-hall-feed-btn')
    if (hallFeedBtn) hallFeedBtn.onclick = async () => {
      spawnFoodPellets(10)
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
      toast('已撒下飼料，群組大魚缸的魚群正在同樂爭食！')
    }

    const hallLightBtn = $('aq-hall-light-btn')
    if (hallLightBtn) hallLightBtn.onclick = () => {
      const order = ['day', 'sunset', 'moon', 'plant']
      const cur = (hallView && hallView.groupTank ? hallView.groupTank.lightMode : 'day')
      const next = order[(order.indexOf(cur) + 1) % order.length]
      if (hallView && hallView.groupTank) hallView.groupTank.lightMode = next
      if (tank) tank.equipment.lightMode = next
      applyEnvironmentVisuals()
      toast('大魚缸燈光：' + (LIGHT_CONFIG[next] ? LIGHT_CONFIG[next].label : next))
    }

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

    const lightBtn = $('aq-light-btn')
    if (lightBtn) lightBtn.onclick = () => {
      const order = ['day', 'sunset', 'moon', 'plant']
      const idx = order.indexOf(tank ? tank.equipment.lightMode : 'day')
      const next = order[(idx + 1) % order.length]
      dispatchAction({ type: 'set_light', mode: next })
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

  // ── 軌道檢視、微距縮放、刮青苔、點珍珠與輕敲玻璃 ──
  let yaw = 0.0, pitch = 0.08, dist = 7.6
  let targetYaw = 0.0, targetPitch = 0.08, targetDist = 7.6
  let dragging = false, movedDist = 0, lastPx = 0, lastPy = 0
  let pendingScrubAccum = 0
  const raycaster = new THREE.Raycaster()
  const ndc = new THREE.Vector2()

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

  renderer.domElement.addEventListener('pointerdown', (e) => {
    dragging = true; movedDist = 0; lastPx = e.clientX; lastPy = e.clientY
    if (toolMode === 'scrub') paintScrubAtPointer(e.clientX, e.clientY)
    else renderer.domElement.style.cursor = 'grabbing'
  })
  window.addEventListener('pointermove', (e) => {
    if (!dragging) {
      if (!zenMode) {
        const rect = renderer.domElement.getBoundingClientRect()
        if (rect.width > 0 && rect.height > 0) {
          const nx = ((e.clientX - rect.left) / rect.width - 0.5)
          const ny = ((e.clientY - rect.top) / rect.height - 0.5)
          if (Math.abs(nx) <= 0.6 && Math.abs(ny) <= 0.6) {
            targetYaw = Math.max(-0.55, Math.min(0.55, targetYaw * 0.96 + nx * 0.015))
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
      targetYaw = Math.max(-0.92, Math.min(0.92, targetYaw - dx * 0.0055))
      targetPitch = Math.max(-0.2, Math.min(0.42, targetPitch + dy * 0.0045))
    }
  })
  window.addEventListener('pointerup', (e) => {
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
      // 檢查點擊珍珠或輕敲玻璃
      const rect = renderer.domElement.getBoundingClientRect()
      ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
      ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(ndc, camera)
      const pHits = raycaster.intersectObjects(pearlHitMeshes)
      if (pHits.length && pHits[0].object.userData.pearlId) {
        playWaterSfx('pearl')
        dispatchAction({ type: 'collect_pearl', pearlId: pHits[0].object.userData.pearlId })
        return
      }
      const gHits = raycaster.intersectObject(frontGlass)
      if (gHits.length) {
        playWaterSfx('tap')
        waterSurfaceMat.uniforms.uRippleT.value = 0
        waterSurfaceMat.uniforms.uRipplePos.value.set(gHits[0].point.x, gHits[0].point.z)
        for (const rt of fishRuntime.values()) {
          rt.scare = 1.6
          const away = rt.pos.clone().sub(gHits[0].point).normalize()
          rt.vel.addScaledVector(away, 1.8)
        }
      }
    }
  })
  renderer.domElement.addEventListener('wheel', (e) => {
    e.preventDefault()
    targetDist = Math.max(4.1, Math.min(10.5, targetDist + e.deltaY * 0.004))
  }, { passive: false })

  // ── 尺寸自適應 ──
  function handleResize() {
    const w = host.clientWidth || 960
    const h = host.clientHeight || 540
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    renderer.setSize(w, h, false)
  }
  handleResize()
  window.addEventListener('resize', handleResize)

  // ── 主動畫迴圈 ──
  let lastT = performance.now()
  let simTime = 0
  let rafId = 0

  function animate(now) {
    rafId = requestAnimationFrame(animate)
    if (!isActive || document.hidden) return
    const rawDt = Math.min(0.05, (now - lastT) * 0.001)
    lastT = now
    const dt = timelapse ? rawDt * 4.0 : rawDt
    simTime += dt

    // Shader 時間推進
    substrateMat.uniforms.uTime.value = simTime
    waterSurfaceMat.uniforms.uTime.value = simTime
    waterSurfaceMat.uniforms.uRippleT.value += dt
    rayMat.uniforms.uTime.value = simTime

    // 水草擺動
    for (let i = 0; i < swayNodes.length; i++) {
      const sn = swayNodes[i]
      sn.obj.rotation.z = Math.sin(simTime * 1.45 + sn.phase) * sn.amp
    }

    // 氣泡上升（密度隨 bubblerLv 變化）
    const activeBubbles = tank ? Math.min(BUBBLE_COUNT, 28 + (tank.equipment.bubblerLv - 1) * 26) : 35
    for (let i = 0; i < BUBBLE_COUNT; i++) {
      const b = bubbles[i]
      if (i >= activeBubbles) {
        tmpObj.scale.setScalar(0)
      } else {
        b.y += b.speed * dt
        if (b.y > WATER_TOP_Y - 0.04) {
          b.y = SUBSTRATE_BASE_Y + 0.18
          b.x = HALF_W - 0.55 + (Math.random() - 0.5) * 0.24
          b.z = -HALF_D + 0.35 + (Math.random() - 0.5) * 0.24
        }
        tmpObj.position.set(b.x + Math.sin(simTime * 3.2 + b.phase) * 0.05, b.y, b.z)
        tmpObj.scale.setScalar(b.size)
      }
      tmpObj.updateMatrix()
      bubbleIM.setMatrixAt(i, tmpObj.matrix)
    }
    bubbleIM.instanceMatrix.needsUpdate = true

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

    // 魚群流暢 AI（尋食、避障、擺尾）
    const bx = HALF_W - 0.38, byTop = WATER_TOP_Y - 0.24, byBot = SUBSTRATE_BASE_Y + 0.28, bz = HALF_D - 0.38
    for (const [id, rt] of fishRuntime.entries()) {
      rt.phase += dt * (rt.scare > 0 ? 18 : 8.5)
      if (rt.scare > 0) rt.scare = Math.max(0, rt.scare - dt)

      // 尋食
      if (pellets.length > 0 && rt.scare <= 0.1) {
        let best = pellets[0], bestD = 999
        for (const p of pellets) {
          const d = rt.pos.distanceTo(p.mesh.position)
          if (d < bestD) { bestD = d; best = p }
        }
        if (bestD < 0.22) {
          tankGroup.remove(best.mesh)
          pellets.splice(pellets.indexOf(best), 1)
          playWaterSfx('bubble')
        } else {
          const steer = best.mesh.position.clone().sub(rt.pos).normalize()
          rt.vel.addScaledVector(steer, dt * 1.45)
        }
      } else {
        // 自然巡航轉向
        rt.vel.x += Math.sin(simTime * 0.55 + rt.phase * 0.05) * dt * 0.14
        rt.vel.y += Math.cos(simTime * 0.72 + rt.phase * 0.08) * dt * 0.08
      }

      // 溫柔邊界回推（絕不穿出玻璃缸）
      if (rt.pos.x > bx) rt.vel.x -= dt * 2.4
      if (rt.pos.x < -bx) rt.vel.x += dt * 2.4
      if (rt.pos.y > byTop) rt.vel.y -= dt * 2.2
      if (rt.pos.y < byBot) rt.vel.y += dt * 2.2
      if (rt.pos.z > bz) rt.vel.z -= dt * 2.2
      if (rt.pos.z < -bz) rt.vel.z += dt * 2.2

      const maxSpd = rt.scare > 0 ? 2.2 : 0.92
      const spd = rt.vel.length()
      if (spd > maxSpd) rt.vel.multiplyScalar(maxSpd / spd)
      else if (spd < 0.26) rt.vel.multiplyScalar(0.26 / Math.max(0.01, spd))

      rt.pos.addScaledVector(rt.vel, dt)
      rt.pos.x = Math.max(-bx - 0.05, Math.min(bx + 0.05, rt.pos.x))
      rt.pos.y = Math.max(byBot - 0.05, Math.min(byTop + 0.05, rt.pos.y))
      rt.pos.z = Math.max(-bz - 0.05, Math.min(bz + 0.05, rt.pos.z))

      rt.group.position.copy(rt.pos)
      const faceYaw = Math.atan2(-rt.vel.z, rt.vel.x)
      rt.group.rotation.y = faceYaw
      rt.group.rotation.z = Math.max(-0.22, Math.min(0.22, rt.vel.y * 0.35))
      rt.tailPivot.rotation.y = Math.sin(rt.phase) * 0.42
      rt.finL.rotation.y = 0.55 + Math.sin(rt.phase * 1.1) * 0.25
      rt.finR.rotation.y = -0.55 - Math.sin(rt.phase * 1.1) * 0.25
    }

    // 觀賞模式慢速運鏡
    if (zenMode && !dragging) {
      targetYaw = Math.sin(simTime * 0.14) * 0.38
      targetPitch = 0.06 + Math.cos(simTime * 0.1) * 0.05
    }
    yaw += (targetYaw - yaw) * Math.min(1, rawDt * 6)
    pitch += (targetPitch - pitch) * Math.min(1, rawDt * 6)
    dist += (targetDist - dist) * Math.min(1, rawDt * 6)

    camera.position.set(
      Math.sin(yaw) * Math.cos(pitch) * dist,
      Math.sin(pitch) * dist + 0.18,
      Math.cos(yaw) * Math.cos(pitch) * dist,
    )
    camera.lookAt(0, -0.05, 0)

    renderer.render(scene, camera)
  }

  // ── 暴露控制鉤子給 Arcade 主殼 ──
  window.__AQUARIUM_CTRL__ = {
    setActive(on) {
      isActive = Boolean(on)
      if (isActive) {
        handleResize()
        lastT = performance.now()
        // 切回水族箱時檢查島嶼星幣與魚獲更新
        renderDrawer()
      }
    },
    refresh() {
      loadProfile().then(() => onStateSynced(null))
    },
  }

  bindUi()
  await loadProfile()
  await enterHallMode()
  rebuildDecor()
  rebuildPearlsAndEggs()
  if (loadingEl) loadingEl.style.display = 'none'
  rafId = requestAnimationFrame(animate)
})()
`
