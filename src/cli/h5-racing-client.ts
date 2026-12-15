// 100% 純 Three.js + 統一程序化 PBR 著色與幾何引擎（由 /api/arcade/assets/racing.js 動態載入）
// 特色：13 球體積融合立體榕樹冠、3D 混凝土路緣＋波浪 Armco 護欄、壁柱花崗岩擋土牆、
//       等比例樓層澳門高樓（全數接地）、多部件放樣 GT3 跑車＋emissiveMap 霓虹尾燈、
//       單機免驗簽試玩＋250ms 多人同步雙模式

export const RACING_CLIENT_JS = String.raw`(async () => {
  'use strict'
  const api = window.__ARCADE_BRIDGE__
  if (!api) return

  const $ = (id) => document.getElementById(id)
  const cv = $('race-cv')
  const stage = $('race-stage')
  if (!cv || !stage) return

  const centerOverlay = $('rh-center')
  const centerTitle = $('rh-center-title')
  const centerSub = $('rh-center-sub')
  const hitFlashEl = $('rh-hit-flash')

  let THREE
  try {
    THREE = await import('/api/arcade/assets/three.module.js')
  } catch (err) {
    if (centerOverlay && centerTitle && centerSub) {
      centerOverlay.classList.remove('hidden')
      centerTitle.textContent = '⚠️ 3D 引擎載入失敗'
      centerSub.textContent = String(err && err.message ? err.message : err)
    }
    return
  }

  // ── 賽道常數（與後端 src/cloud/racing.ts 對齊）──
  const SEGMENT_LENGTH = 200
  const TRACK_SEGMENTS = {
    macau: 460,
    sunset: 420,
    tokyo: 460,
    alpine: 480,
  }

  const CAR_COLORS = [
    { name: 'APEX 紅隼', hex: '#e63e26', dark: '#2b090e', stripe: '#14171c', glow: '#fb7185' },
    { name: '蒼藍 GT3', hex: '#2563eb', dark: '#0f172a', stripe: '#f8fafc', glow: '#60a5fa' },
    { name: '疾風黃蜂', hex: '#eab308', dark: '#1e293b', stripe: '#090d16', glow: '#fde047' },
    { name: '翡翠 EVO', hex: '#10b981', dark: '#064e3b', stripe: '#ecfdf5', glow: '#34d399' },
    { name: '幻紫 RS', hex: '#9333ea', dark: '#2e1065', stripe: '#f3e8ff', glow: '#c084fc' },
    { name: '烈焰橘', hex: '#f97316', dark: '#431407', stripe: '#fff7ed', glow: '#fb923c' },
  ]
  const AI_NAMES = ['AI-莫他拿', 'AI-晏高', 'AI-侯夫', 'AI-雲達華', 'AI-歐陽若曦']

  const TRACK_THEMES = {
    macau: {
      name: '🏁 澳門東望洋',
      cond: '晴天 · 路面濕度 0%',
      roadWidth: 11.4,
      worldScale: 1.75,
      skyTop: '#7a90aa',
      skyBot: '#d9e2ec',
      fogColor: '#c9d4df',
      fogNear: 180,
      fogFar: 640,
      sunColor: '#fff6e8',
      sunInt: 1.95,
      hemiSky: '#d4e6f8',
      hemiGnd: '#2b3038',
      hemiInt: 0.88,
      night: false,
      barrierType: 'macau',
      wallType: 'stone',
      propType: 'macau',
      bannerText: 'MACAU   GUIA',
      sponsors: [
        { text: 'MACAU', bg: '#dc2626', fg: '#ffffff' },
        { text: 'VECTOR', bg: '#f1f5f9', fg: '#0f172a' },
        { text: 'GUIA 73', bg: '#11141a', fg: '#eab308' },
        { text: 'APEX', bg: '#11141a', fg: '#ffffff' },
      ],
    },
    sunset: {
      name: '🌅 夕陽海岸公路',
      cond: '黃昏 · 海風微涼',
      roadWidth: 13.8,
      worldScale: 1.65,
      skyTop: '#1e1b4b',
      skyBot: '#fb923c',
      fogColor: '#c2595b',
      fogNear: 180,
      fogFar: 640,
      sunColor: '#ffbe7b',
      sunInt: 2.0,
      hemiSky: '#f472b6',
      hemiGnd: '#1e293b',
      hemiInt: 0.82,
      night: false,
      barrierType: 'redwhite',
      wallType: 'concrete',
      propType: 'palm',
      bannerText: 'SUNSET COAST GP',
      sponsors: [
        { text: 'SUNSET', bg: '#ea580c', fg: '#ffffff' },
        { text: 'COAST', bg: '#fef3c7', fg: '#7c2d12' },
        { text: 'GT3 CUP', bg: '#0f172a', fg: '#fde047' },
        { text: 'APEX', bg: '#991b1b', fg: '#ffffff' },
      ],
    },
    tokyo: {
      name: '🌃 東京灣高速',
      cond: '夜間 · 霓虹高架',
      roadWidth: 13.6,
      worldScale: 1.70,
      skyTop: '#030712',
      skyBot: '#172038',
      fogColor: '#090e1c',
      fogNear: 150,
      fogFar: 560,
      sunColor: '#93c5fd',
      sunInt: 1.35,
      hemiSky: '#38bdf8',
      hemiGnd: '#0f172a',
      hemiInt: 0.85,
      night: true,
      barrierType: 'neon',
      wallType: 'viaduct',
      propType: 'tokyo',
      bannerText: 'TOKYO BAY WANGAN',
      sponsors: [
        { text: 'WANGAN', bg: '#0f172a', fg: '#38bdf8' },
        { text: 'TOKYO', bg: '#1e1b4b', fg: '#ec4899' },
        { text: 'NIGHT GP', bg: '#020617', fg: '#facc15' },
        { text: 'APEX', bg: '#0f172a', fg: '#ffffff' },
      ],
    },
    alpine: {
      name: '🏔️ 阿爾卑斯山道',
      cond: '晴朗 · 高山髮夾彎',
      roadWidth: 12.4,
      worldScale: 1.65,
      skyTop: '#0369a1',
      skyBot: '#bae6fd',
      fogColor: '#cde8f6',
      fogNear: 170,
      fogFar: 620,
      sunColor: '#fffbeb',
      sunInt: 2.0,
      hemiSky: '#bae6fd',
      hemiGnd: '#334155',
      hemiInt: 0.88,
      night: false,
      barrierType: 'orangewhite',
      wallType: 'stone',
      propType: 'pine',
      bannerText: 'ALPINE PASS GT3',
      sponsors: [
        { text: 'ALPINE', bg: '#0284c7', fg: '#ffffff' },
        { text: 'PASS GT', bg: '#f8fafc', fg: '#0f172a' },
        { text: 'SUMMIT', bg: '#ea580c', fg: '#ffffff' },
        { text: 'APEX', bg: '#0f172a', fg: '#ffffff' },
      ],
    },
  }

  // ── WebGL Renderer 與場景初始化 ──
  let renderer
  try {
    renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' })
  } catch (err) {
    if (centerOverlay && centerTitle && centerSub) {
      centerOverlay.classList.remove('hidden')
      centerTitle.textContent = '⚠️ 3D 引擎無法啟用'
      centerSub.textContent = '請確認瀏覽器支援硬體加速'
    }
    return
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.04
  renderer.outputColorSpace = THREE.SRGBColorSpace

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.25, 1600)

  function buildStudioEnvMap() {
    const pmrem = new THREE.PMREMGenerator(renderer)
    const envScene = new THREE.Scene()
    const envGeo = new THREE.SphereGeometry(20, 24, 16)
    const c = document.createElement('canvas')
    c.width = 256
    c.height = 128
    const g = c.getContext('2d')
    const grad = g.createLinearGradient(0, 0, 0, 128)
    grad.addColorStop(0.0, '#cfe4fa')
    grad.addColorStop(0.30, '#ffffff')
    grad.addColorStop(0.49, '#93c5fd')
    grad.addColorStop(0.51, '#2c323b')
    grad.addColorStop(1.0, '#0b0f17')
    g.fillStyle = grad
    g.fillRect(0, 0, 256, 128)
    g.fillStyle = 'rgba(255,255,255,0.95)'
    g.fillRect(32, 18, 68, 15)
    g.fillRect(148, 16, 70, 16)
    const tex = new THREE.CanvasTexture(c)
    tex.colorSpace = THREE.SRGBColorSpace
    const envMat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide })
    envScene.add(new THREE.Mesh(envGeo, envMat))
    const rt = pmrem.fromScene(envScene, 0.025)
    envGeo.dispose()
    envMat.dispose()
    tex.dispose()
    pmrem.dispose()
    return rt.texture
  }
  scene.environment = buildStudioEnvMap()

  const hemiLight = new THREE.HemisphereLight('#d4e6f8', '#2b3038', 0.88)
  scene.add(hemiLight)

  const sunLight = new THREE.DirectionalLight('#fff6e8', 1.95)
  sunLight.castShadow = true
  sunLight.shadow.mapSize.set(2048, 2048)
  sunLight.shadow.camera.near = 5
  sunLight.shadow.camera.far = 240
  sunLight.shadow.camera.left = -45
  sunLight.shadow.camera.right = 45
  sunLight.shadow.camera.top = 45
  sunLight.shadow.camera.bottom = -45
  sunLight.shadow.bias = -0.0004
  scene.add(sunLight)
  scene.add(sunLight.target)

  function syncRendererSize() {
    const rect = stage.getBoundingClientRect()
    const w = Math.max(320, Math.floor(rect.width))
    const h = Math.max(180, Math.floor(rect.height))
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  syncRendererSize()
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(syncRendererSize).observe(stage)
  }
  window.addEventListener('resize', syncRendererSize)

  // ── 確定性平滑 2D Value Noise / FBM 噪點工具（徹底消除顆粒鹽點）──
  function hash2(ix, iy) {
    const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123
    return n - Math.floor(n)
  }
  function vnoise2(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y)
    const fx = x - ix, fy = y - iy
    const ux = fx * fx * (3 - 2 * fx)
    const uy = fy * fy * (3 - 2 * fy)
    const a = hash2(ix, iy)
    const b = hash2(ix + 1, iy)
    const c = hash2(ix, iy + 1)
    const d = hash2(ix + 1, iy + 1)
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
  }
  function fbm2(x, y) {
    return (
      vnoise2(x, y) * 0.50 +
      vnoise2(x * 2.03, y * 2.03) * 0.25 +
      vnoise2(x * 4.07, y * 4.07) * 0.15 +
      vnoise2(x * 8.11, y * 8.11) * 0.10
    )
  }

  // ── 統一程序化 CanvasTexture 工廠 ──
  const texCache = {}
  function makeCanvasTex(key, w, h, drawFn, repeatX = 1, repeatY = 1, srgb = true) {
    if (texCache[key]) return texCache[key]
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    const g = c.getContext('2d')
    drawFn(g, w, h)
    const t = new THREE.CanvasTexture(c)
    t.wrapS = THREE.RepeatWrapping
    t.wrapT = THREE.RepeatWrapping
    t.repeat.set(repeatX, repeatY)
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
    if (srgb) t.colorSpace = THREE.SRGBColorSpace
    texCache[key] = t
    return t
  }

  function getAsphaltTex(night) {
    const key = night ? 'pure_asphalt_night_v1' : 'pure_asphalt_day_v1'
    return makeCanvasTex(key, 512, 512, (g, w, h) => {
      const img = g.createImageData(w, h)
      const data = img.data
      const baseR = night ? 26 : 92
      const baseG = night ? 32 : 98
      const baseB = night ? 44 : 107
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const n = fbm2(x * 0.024, y * 0.014) - 0.5
          const micro = (vnoise2(x * 0.16, y * 0.16) - 0.5) * 10
          const delta = n * 24 + micro
          const idx = (y * w + x) * 4
          data[idx] = Math.max(0, Math.min(255, baseR + delta))
          data[idx + 1] = Math.max(0, Math.min(255, baseG + delta))
          data[idx + 2] = Math.max(0, Math.min(255, baseB + delta))
          data[idx + 3] = 255
        }
      }
      g.putImageData(img, 0, 0)
      // 雙軌輪胎磨耗痕
      for (const cx of [0.30, 0.70]) {
        const grad = g.createLinearGradient(w * (cx - 0.12), 0, w * (cx + 0.12), 0)
        grad.addColorStop(0, 'rgba(18,22,28,0)')
        grad.addColorStop(0.5, 'rgba(18,22,28,0.28)')
        grad.addColorStop(1, 'rgba(18,22,28,0)')
        g.fillStyle = grad
        g.fillRect(w * (cx - 0.12), 0, w * 0.24, h)
      }
      // 兩側路緣接縫 AO 暗邊
      const aoL = g.createLinearGradient(0, 0, 34, 0)
      aoL.addColorStop(0, 'rgba(12,15,20,0.48)')
      aoL.addColorStop(1, 'rgba(12,15,20,0)')
      g.fillStyle = aoL
      g.fillRect(0, 0, 34, h)
      const aoR = g.createLinearGradient(w - 34, 0, w, 0)
      aoR.addColorStop(0, 'rgba(12,15,20,0)')
      aoR.addColorStop(1, 'rgba(12,15,20,0.48)')
      g.fillStyle = aoR
      g.fillRect(w - 34, 0, 34, h)
      // 清晰內縮白邊線
      g.fillStyle = night ? '#94a3b8' : '#eef2f6'
      g.fillRect(20, 0, 8, h)
      g.fillRect(w - 28, 0, 8, h)
    }, 1, 1, true)
  }

  function getArmcoTex(type) {
    return makeCanvasTex('pure_armco_v1_' + type, 1024, 256, (g, w, h) => {
      const c1 = type === 'macau' ? [229, 184, 50] : type === 'neon' ? [15, 23, 42] : type === 'orangewhite' ? [249, 115, 22] : [220, 38, 38]
      const c2 = type === 'macau' ? [20, 23, 29] : type === 'neon' ? [30, 27, 75] : [241, 245, 249]
      const segs = 4
      const sw = w / segs
      const img = g.createImageData(w, h)
      const d = img.data
      for (let y = 0; y < h; y++) {
        // 3 波 W-beam 正弦立體起伏明暗
        const ny = y / h
        const wave = Math.sin(ny * Math.PI * 4.5) * 0.22 + (0.5 - ny) * 0.14
        for (let x = 0; x < w; x++) {
          const panel = Math.floor(x / sw)
          const base = panel % 2 === 0 ? c1 : c2
          const dirt = (fbm2(x * 0.04, y * 0.06) - 0.5) * 18
          const shade = 1 + wave
          const idx = (y * w + x) * 4
          d[idx] = Math.max(0, Math.min(255, base[0] * shade + dirt))
          d[idx + 1] = Math.max(0, Math.min(255, base[1] * shade + dirt))
          d[idx + 2] = Math.max(0, Math.min(255, base[2] * shade + dirt))
          d[idx + 3] = 255
        }
      }
      g.putImageData(img, 0, 0)
      // 面板接縫與 6 顆細小螺栓點
      for (let i = 0; i < segs; i++) {
        g.fillStyle = 'rgba(0,0,0,0.45)'
        g.fillRect(i * sw, 0, 3, h)
        g.fillStyle = 'rgba(15,18,24,0.65)'
        for (const by of [0.22, 0.50, 0.78]) {
          g.beginPath()
          g.arc(i * sw + 16, h * by, 4, 0, Math.PI * 2)
          g.arc(i * sw + sw - 16, h * by, 4, 0, Math.PI * 2)
          g.fill()
        }
      }
      // 柔和水平胎痕擦傷＋底部髒污
      for (let i = 0; i < 8; i++) {
        g.fillStyle = 'rgba(12,14,18,0.22)'
        g.fillRect((i * 137) % w, h * 0.44 + (i % 3) * 10, 48 + (i % 4) * 24, 5)
      }
      const grime = g.createLinearGradient(0, h * 0.72, 0, h)
      grime.addColorStop(0, 'rgba(12,14,18,0)')
      grime.addColorStop(1, 'rgba(12,14,18,0.45)')
      g.fillStyle = grime
      g.fillRect(0, h * 0.72, w, h * 0.28)
      if (type === 'neon') {
        g.fillStyle = '#38bdf8'
        g.fillRect(0, h * 0.45, w * 0.5, 14)
        g.fillStyle = '#ec4899'
        g.fillRect(w * 0.5, h * 0.45, w * 0.5, 14)
      }
    }, 1, 1, true)
  }

  function getStoneWallTex() {
    return makeCanvasTex('pure_stone_wall_v1', 512, 256, (g, w, h) => {
      const rows = 8
      const rh = h / rows
      const img = g.createImageData(w, h)
      const d = img.data
      for (let y = 0; y < h; y++) {
        const r = Math.floor(y / rh)
        const ry = (y - r * rh) / rh
        const rowOff = (r % 2) * 34
        for (let x = 0; x < w; x++) {
          const bx = (x + rowOff) % w
          const c = Math.floor(bx / 64)
          const cx = (bx % 64) / 64
          const tone = 72 + ((r * 23 + c * 41) % 36)
          const warm = ((r + c) % 3) === 0 ? 4 : -2
          const grain = (fbm2(x * 0.08, y * 0.08) - 0.5) * 20
          const isMortar = ry < 0.05 || cx < 0.025
          const m = isMortar ? 0.58 : 1.0
          const bevel = (ry >= 0.05 && ry < 0.11) ? 8 : 0
          const topMoss = Math.max(0, 1 - y / 44) * 14
          const idx = (y * w + x) * 4
          d[idx] = Math.max(0, Math.min(255, (tone + warm + grain + bevel) * m - topMoss))
          d[idx + 1] = Math.max(0, Math.min(255, (tone + 2 + grain + bevel) * m - topMoss * 0.3))
          d[idx + 2] = Math.max(0, Math.min(255, (tone - warm + grain + bevel) * m - topMoss))
          d[idx + 3] = 255
        }
      }
      g.putImageData(img, 0, 0)
    }, 1, 1, true)
  }

  function makeAptTex(floors, night) {
    const key = 'pure_apt_' + floors + '_' + (night ? 'n' : 'd')
    const w = 512
    const h = Math.min(1024, Math.max(512, floors * 42))
    return makeCanvasTex(key, w, h, (g, cw, ch) => {
      g.fillStyle = night ? '#0e1422' : '#aba599'
      g.fillRect(0, 0, cw, ch)
      const cols = 7
      const rw = cw / cols
      const rh = ch / floors
      for (let r = 0; r < floors; r++) {
        const y = r * rh
        g.fillStyle = night ? '#1b2436' : '#969084'
        g.fillRect(0, y, cw, Math.max(3, rh * 0.14))
        g.fillStyle = night ? '#273248' : '#c0bab0'
        g.fillRect(0, y + rh * 0.14, cw, Math.max(2, rh * 0.06))
        for (let c = 0; c < cols; c++) {
          const x = c * rw
          const lit = night && ((r * 7 + c * 13) % 5 === 0 || (r * 3 + c * 11) % 7 === 0)
          // 凹陷陽台與窗框
          g.fillStyle = night ? '#070b14' : '#424750'
          g.fillRect(x + 6, y + rh * 0.22, rw - 12, rh * 0.72)
          g.fillStyle = night
            ? (lit ? '#fde047' : '#161e2e')
            : (((r + c) % 4 === 0) ? '#2b3440' : '#1e242d')
          g.fillRect(x + 9, y + rh * 0.26, rw - 18, rh * 0.56)
          // 陽台欄杆橫線
          if (!night) {
            g.fillStyle = 'rgba(205,200,192,0.55)'
            g.fillRect(x + 7, y + rh * 0.74, rw - 14, 2)
            if ((r + c) % 3 === 0) {
              g.fillStyle = '#d6d2c8'
              g.fillRect(x + rw - 18, y + rh * 0.62, 10, 7)
            }
          }
        }
      }
      if (!night) {
        const grime = g.createLinearGradient(0, ch * 0.65, 0, ch)
        grime.addColorStop(0, 'rgba(30,28,24,0)')
        grime.addColorStop(1, 'rgba(28,26,22,0.22)')
        g.fillStyle = grime
        g.fillRect(0, ch * 0.65, cw, ch * 0.35)
      }
    }, 1, 1, true)
  }

  function getDiamondSlopeTex() {
    return makeCanvasTex('pure_diamond_slope_v1', 256, 256, (g, w, h) => {
      g.fillStyle = '#9aa0a6'
      g.fillRect(0, 0, w, h)
      g.strokeStyle = 'rgba(55,65,75,0.40)'
      g.lineWidth = 3.5
      const step = 32
      for (let x = -h; x < w + h; x += step) {
        g.beginPath(); g.moveTo(x, 0); g.lineTo(x + h, h); g.stroke()
        g.beginPath(); g.moveTo(x + h, 0); g.lineTo(x, h); g.stroke()
      }
    }, 1, 1, true)
  }

  function getLeafMottleTex(pine) {
    return makeCanvasTex(pine ? 'pure_leaf_pine_v1' : 'pure_leaf_broad_v1', 512, 512, (g, w, h) => {
      g.fillStyle = pine ? '#173e1c' : '#264d1f'
      g.fillRect(0, 0, w, h)
      const palette = pine
        ? ['#0f2d13', '#163f1b', '#1e5424', '#286c2e', '#33803a']
        : ['#163412', '#234f1c', '#2f6324', '#3d782d', '#4d8c37']
      for (let i = 0; i < 1400; i++) {
        const x = hash2(i, 1.7) * w
        const y = hash2(i, 3.9) * h
        const rw = 8 + hash2(i, 5.1) * 14
        const rh = 5 + hash2(i, 7.3) * 8
        g.fillStyle = palette[i % palette.length]
        g.beginPath()
        g.ellipse(x, y, rw, rh, hash2(i, 9.1) * Math.PI, 0, Math.PI * 2)
        g.fill()
      }
    }, 2, 2, true)
  }

  function getBarkTex() {
    return makeCanvasTex('pure_bark_v1', 128, 256, (g, w, h) => {
      g.fillStyle = '#5a4a3c'
      g.fillRect(0, 0, w, h)
      for (let i = 0; i < 160; i++) {
        g.fillStyle = i % 2 === 0 ? 'rgba(34,26,20,0.42)' : 'rgba(116,100,84,0.28)'
        g.fillRect(hash2(i, 1) * w, hash2(i, 2) * h, 4, 18 + hash2(i, 3) * 28)
      }
    }, 1, 2, true)
  }

  function getFineFenceTex() {
    return makeCanvasTex('pure_fence_fine_v1', 512, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h)
      g.strokeStyle = 'rgba(205,214,224,0.19)'
      g.lineWidth = 1.0
      const step = 14
      for (let x = -h; x < w + h; x += step) {
        g.beginPath(); g.moveTo(x, 0); g.lineTo(x + h, h); g.stroke()
        g.beginPath(); g.moveTo(x + h, 0); g.lineTo(x, h); g.stroke()
      }
      g.fillStyle = 'rgba(130,142,158,0.45)'
      g.fillRect(0, 0, w, 2)
      g.fillRect(0, Math.floor(h * 0.5), w, 1.5)
      g.fillRect(0, h - 2, w, 2)
    }, 1, 1, true)
  }

  function getRacingDashTex() {
    return makeCanvasTex('pure_dash_v1', 64, 128, (g, w, h) => {
      const grad = g.createLinearGradient(0, 0, 0, h)
      grad.addColorStop(0.0, 'rgba(255,255,255,0)')
      grad.addColorStop(0.18, 'rgba(255,255,255,0.95)')
      grad.addColorStop(0.82, 'rgba(255,255,255,0.95)')
      grad.addColorStop(1.0, 'rgba(255,255,255,0)')
      g.fillStyle = grad
      g.fillRect(6, 0, w - 12, h)
    }, 1, 1, false)
  }

  function getSponsorStripTex(trackId, items) {
    return makeCanvasTex('pure_sponsor_v1_' + trackId, 1024, 128, (g, w, h) => {
      const bw = w / items.length
      items.forEach((it, i) => {
        g.fillStyle = it.bg
        g.fillRect(i * bw, 0, bw, h)
        g.fillStyle = '#eab308'
        g.fillRect(i * bw, h - 10, bw, 10)
        g.fillStyle = it.fg
        g.font = 'italic 900 44px system-ui,sans-serif'
        g.textAlign = 'center'
        g.textBaseline = 'middle'
        g.fillText(it.text, i * bw + bw * 0.5, h * 0.48)
      })
    }, 4, 1, true)
  }

  function getGantryBannerTex(text) {
    return makeCanvasTex('pure_gantry_v1_' + text, 1024, 192, (g, w, h) => {
      g.fillStyle = '#0c1018'
      g.fillRect(0, 0, w, h)
      const stripes = ['#dc2626', '#facc15', '#dc2626', '#1e293b']
      stripes.forEach((c, i) => {
        g.fillStyle = c
        g.beginPath()
        g.moveTo(20 + i * 36, 0); g.lineTo(48 + i * 36, 0)
        g.lineTo(24 + i * 36, h); g.lineTo(-4 + i * 36, h)
        g.closePath(); g.fill()
      })
      stripes.forEach((c, i) => {
        g.fillStyle = c
        g.beginPath()
        g.moveTo(w - 160 + i * 36, 0); g.lineTo(w - 132 + i * 36, 0)
        g.lineTo(w - 156 + i * 36, h); g.lineTo(w - 184 + i * 36, h)
        g.closePath(); g.fill()
      })
      g.fillStyle = '#ffffff'
      g.font = 'italic 900 84px system-ui,sans-serif'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(text, w * 0.5, h * 0.52)
    }, 1, 1, true)
  }

  function getGrandstandCrowdTex() {
    return makeCanvasTex('pure_crowd_v1', 512, 256, (g, w, h) => {
      g.fillStyle = '#252b34'
      g.fillRect(0, 0, w, h)
      const cols = ['#d93829', '#e5e7eb', '#3b82f6', '#eab308', '#64748b', '#94a3b8', '#fb923c', '#1e293b']
      const rows = 14
      const rh = h / rows
      for (let r = 0; r < rows; r++) {
        g.fillStyle = '#141820'
        g.fillRect(0, r * rh, w, 3)
        for (let x = 0; x < w; x += 8) {
          g.fillStyle = cols[(r * 13 + x * 7) % cols.length]
          g.fillRect(x + 1, r * rh + 4, 6, rh - 6)
        }
      }
    }, 4, 1, true)
  }

  function getPitGaragesTex() {
    return makeCanvasTex('pure_pit_v1', 1024, 256, (g, w, h) => {
      g.fillStyle = '#d8dde4'
      g.fillRect(0, 0, w, h)
      g.fillStyle = '#dc2626'
      g.fillRect(0, 0, w, 28)
      g.fillStyle = '#11151d'
      g.fillRect(0, 28, w, 34)
      const bays = 4
      const bw = w / bays
      for (let i = 0; i < bays; i++) {
        g.fillStyle = '#1b2029'
        g.fillRect(i * bw + 14, 72, bw - 28, h - 72)
        g.fillStyle = '#090c12'
        g.fillRect(i * bw + 24, 92, bw - 48, h - 92)
        g.fillStyle = '#f8fafc'
        g.font = 'italic 900 22px system-ui,sans-serif'
        g.fillText('0' + (4 - i) + ' // PIT', i * bw + 22, 52)
      }
    }, 2, 1, true)
  }

  function getShadowTex() {
    return makeCanvasTex('pure_shadow_v1', 128, 128, (g, w, h) => {
      const grad = g.createRadialGradient(w / 2, h / 2, 14, w / 2, h / 2, w * 0.49)
      grad.addColorStop(0, 'rgba(0,0,0,0.88)')
      grad.addColorStop(0.50, 'rgba(0,0,0,0.44)')
      grad.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = grad
      g.fillRect(0, 0, w, h)
    }, 1, 1, false)
  }

  function getCornerSignTex(name) {
    return makeCanvasTex('sign_' + name, 256, 128, (g, w, h) => {
      g.fillStyle = '#0f3d5e'
      g.fillRect(0, 0, w, h)
      g.strokeStyle = '#f8fafc'
      g.lineWidth = 6
      g.strokeRect(6, 6, w - 12, h - 12)
      g.fillStyle = '#ffffff'
      g.font = 'bold 42px system-ui,sans-serif'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(name, w / 2, h / 2)
    }, 1, 1, true)
  }

  // ── 13 球體積融合立體榕樹冠幾何產生器 ──
  function buildVolumetricCrownGeo() {
    const puffs = [
      // 底層陰暗 3 球
      [-1.15, -0.55, 0.55, 1.35, 0.36],
      [ 1.15, -0.55, 0.50, 1.35, 0.36],
      [ 0.00, -0.60, -1.05, 1.40, 0.34],
      // 中層主冠 6 球
      [-1.35,  0.15, -0.35, 1.45, 0.62],
      [ 1.35,  0.15, -0.35, 1.45, 0.62],
      [ 0.00,  0.20,  1.25, 1.40, 0.66],
      [ 0.00,  0.25, -1.25, 1.40, 0.64],
      [-0.75,  0.35,  0.90, 1.32, 0.72],
      [ 0.75,  0.35,  0.90, 1.32, 0.72],
      // 頂層受光 4 球
      [-0.65,  0.95, -0.25, 1.28, 0.88],
      [ 0.65,  0.95, -0.25, 1.28, 0.88],
      [ 0.00,  1.15,  0.35, 1.32, 0.96],
      [ 0.00,  1.05, -0.55, 1.22, 0.92],
    ]
    const baseSphere = new THREE.IcosahedronGeometry(1, 1)
    const bPos = baseSphere.attributes.position
    const bUv = baseSphere.attributes.uv
    const bIdx = baseSphere.index
    const vCount = bPos.count

    const posArr = []
    const uvArr = []
    const colArr = []
    const idxArr = []

    puffs.forEach((pf, pIdx) => {
      const [px, py, pz, rad, ao] = pf
      const vOff = pIdx * vCount
      for (let i = 0; i < vCount; i++) {
        const vx = bPos.getX(i), vy = bPos.getY(i), vz = bPos.getZ(i)
        const noise = 1 + 0.13 * Math.sin(vx * 4.1 + py * 2.3) * Math.cos(vz * 3.7 + px)
        const wx = px + vx * rad * noise
        const wy = py + vy * rad * 0.86 * noise
        const wz = pz + vz * rad * noise
        posArr.push(wx, wy, wz)
        uvArr.push(bUv.getX(i), bUv.getY(i))
        const topFactor = Math.max(0.35, Math.min(1.0, ao + vy * 0.22))
        colArr.push(topFactor * 0.86, topFactor, topFactor * 0.84)
      }
      if (bIdx) {
        for (let i = 0; i < bIdx.count; i++) idxArr.push(vOff + bIdx.getX(i))
      }
    })
    baseSphere.dispose()

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colArr, 3))
    if (idxArr.length > 0) geo.setIndex(idxArr)
    geo.computeVertexNormals()
    return geo
  }

  // ── 賽道幾何定義 ──
  const TRACK_DEFS = {
    macau: {
      pts: [
        [0, 0, 80],
        [0, 0, -140],
        [28, 0, -290],
        [150, 1, -355],
        [265, 2, -295],
        [270, 6, -165],
        [205, 16, -75],
        [280, 26, 15],
        [245, 29, 125],
        [145, 23, 145],
        [195, 14, 225],
        [145, 10, 275],
        [75, 5, 240],
        [-10, 1, 195],
      ],
      corners: [
        { u: 0.13, dir: '↱', name: '水塘彎', sev: 1 },
        { u: 0.29, dir: '↱', name: '葡京彎', sev: 3 },
        { u: 0.43, dir: '↰', name: '嚤囉園', sev: 2 },
        { u: 0.56, dir: '↰', name: '割狗環', sev: 2 },
        { u: 0.71, dir: '↺', name: '髮夾彎', sev: 3 },
        { u: 0.83, dir: '↱', name: '警察彎', sev: 2 },
        { u: 0.92, dir: '↰', name: '漁翁彎', sev: 1 },
      ],
    },
    sunset: {
      pts: [
        [0, 0, 60],
        [0, 0, -160],
        [85, 2, -300],
        [220, 5, -280],
        [290, 0, -150],
        [265, 2, 0],
        [170, 6, 110],
        [195, 3, 240],
        [85, 0, 275],
        [-20, 0, 160],
      ],
      corners: [
        { u: 0.18, dir: '↱', name: '黃金海岸彎', sev: 1 },
        { u: 0.38, dir: '↱', name: '燈塔大彎', sev: 2 },
        { u: 0.60, dir: '↰', name: '棕櫚 S 彎', sev: 2 },
        { u: 0.82, dir: '↱', name: '海灣終點彎', sev: 1 },
      ],
    },
    tokyo: {
      pts: [
        [0, 0, 60],
        [0, 0, -190],
        [70, 4, -340],
        [205, 8, -345],
        [280, 6, -210],
        [195, 2, -105],
        [260, 0, 20],
        [210, 5, 160],
        [95, 4, 235],
        [-15, 0, 150],
      ],
      corners: [
        { u: 0.17, dir: '↱', name: '台場交流道', sev: 2 },
        { u: 0.37, dir: '↱', name: '彩虹大橋彎', sev: 2 },
        { u: 0.56, dir: '↰', name: '芝浦迴旋', sev: 3 },
        { u: 0.78, dir: '↱', name: '銀座高架彎', sev: 2 },
      ],
    },
    alpine: {
      pts: [
        [0, 0, 60],
        [0, 2, -160],
        [95, 15, -280],
        [220, 28, -230],
        [165, 35, -100],
        [265, 30, 20],
        [230, 19, 160],
        [120, 10, 240],
        [25, 4, 170],
      ],
      corners: [
        { u: 0.18, dir: '↱', name: '冰川爬坡彎', sev: 2 },
        { u: 0.39, dir: '↺', name: '雪峰髮夾彎', sev: 3 },
        { u: 0.62, dir: '↱', name: '松林下坡彎', sev: 2 },
        { u: 0.84, dir: '↰', name: '山谷加速彎', sev: 1 },
      ],
    },
  }

  let trackGroup = null
  let startLights = []
  let racingLineMesh = null
  let showRacingLine = true
  let currentTrackId = 'macau'
  let activeTrack = null

  function disposeGroup(g) {
    if (!g) return
    g.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose()
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
        for (const m of mats) m.dispose()
      }
    })
  }

  function build3DTrack(trackId) {
    if (trackGroup) {
      scene.remove(trackGroup)
      disposeGroup(trackGroup)
    }
    trackGroup = new THREE.Group()
    startLights = []

    const theme = TRACK_THEMES[trackId] || TRACK_THEMES.macau
    const def = TRACK_DEFS[trackId] || TRACK_DEFS.macau
    const segCount = TRACK_SEGMENTS[trackId] || 460
    const trackLength = segCount * SEGMENT_LENGTH
    const roadW = theme.roadWidth
    const halfW = roadW * 0.5

    scene.fog = new THREE.Fog(theme.fogColor, theme.fogNear, theme.fogFar)
    hemiLight.color.set(theme.hemiSky)
    hemiLight.groundColor.set(theme.hemiGnd)
    hemiLight.intensity = theme.hemiInt
    sunLight.color.set(theme.sunColor)
    sunLight.intensity = theme.sunInt

    // 1. 天空球
    const skyCanvas = document.createElement('canvas')
    skyCanvas.width = 4
    skyCanvas.height = 128
    const sg = skyCanvas.getContext('2d')
    const sgrad = sg.createLinearGradient(0, 0, 0, 128)
    sgrad.addColorStop(0, theme.skyTop)
    sgrad.addColorStop(0.55, theme.skyBot)
    sgrad.addColorStop(1, theme.fogColor)
    sg.fillStyle = sgrad
    sg.fillRect(0, 0, 4, 128)
    const skyTex = new THREE.CanvasTexture(skyCanvas)
    skyTex.colorSpace = THREE.SRGBColorSpace
    trackGroup.add(new THREE.Mesh(
      new THREE.SphereGeometry(1150, 24, 16),
      new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false })
    ))

    // 地面基底
    const groundColor = theme.night ? '#060a14' : (trackId === 'sunset' ? '#1e3a5f' : '#323f2c')
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(3200, 3200),
      new THREE.MeshStandardMaterial({ color: groundColor, roughness: 0.96, metalness: 0.0 })
    )
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -35
    ground.receiveShadow = true
    trackGroup.add(ground)

    const pts = def.pts.map((p) => new THREE.Vector3(p[0] * theme.worldScale, p[1] * theme.worldScale, p[2] * theme.worldScale))
    const curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.5)
    const SAMPLES = 520
    const UP = new THREE.Vector3(0, 1, 0)

    const samplePts = []
    const sampleTans = []
    const sampleRights = []
    const curvatures = []
    const signedCurvatures = []
    for (let i = 0; i <= SAMPLES; i++) {
      const u = (i % SAMPLES) / SAMPLES
      const p = curve.getPointAt(u)
      const t = curve.getTangentAt(u).normalize()
      const r = new THREE.Vector3().crossVectors(t, UP).normalize()
      samplePts.push(p)
      sampleTans.push(t)
      sampleRights.push(r)
    }
    for (let i = 0; i <= SAMPLES; i++) {
      const tPrev = sampleTans[(i - 4 + SAMPLES) % SAMPLES]
      const tNext = sampleTans[(i + 4) % SAMPLES]
      const ang = tPrev.angleTo(tNext)
      const crossY = tPrev.x * tNext.z - tPrev.z * tNext.x
      curvatures.push(ang)
      signedCurvatures.push(crossY >= 0 ? ang : -ang)
    }

    // 2. 路面 Mesh（+Y 朝上，平滑 FBM 柏油＋AO 暗邊＋清晰白線）
    const roadPos = [], roadUv = [], roadIdx = []
    for (let i = 0; i <= SAMPLES; i++) {
      const p = samplePts[i]
      const r = sampleRights[i]
      roadPos.push(p.x - r.x * halfW, p.y, p.z - r.z * halfW)
      roadPos.push(p.x + r.x * halfW, p.y, p.z + r.z * halfW)
      roadUv.push(0, i * 0.95, 1, i * 0.95)
      if (i < SAMPLES) {
        const a = i * 2, b = a + 1, c = a + 2, d = a + 3
        roadIdx.push(a, b, c, b, d, c)
      }
    }
    const roadGeo = new THREE.BufferGeometry()
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPos, 3))
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUv, 2))
    roadGeo.setIndex(roadIdx)
    roadGeo.computeVertexNormals()
    const roadMesh = new THREE.Mesh(
      roadGeo,
      new THREE.MeshStandardMaterial({
        map: getAsphaltTex(theme.night),
        roughness: theme.night ? 0.36 : 0.72,
        metalness: theme.night ? 0.18 : 0.04,
      })
    )
    roadMesh.receiveShadow = true
    trackGroup.add(roadMesh)

    // 3. 動態賽車線（1040 段柔邊短虛線）
    const linePos = [], lineCol = [], lineUv = [], lineIdx = []
    let vtx = 0
    const LSTEPS = SAMPLES * 2
    for (let i = 0; i < LSTEPS; i++) {
      if (i % 2 === 1) continue
      const u0 = i / LSTEPS
      const u1 = (i + 1) / LSTEPS
      const p0 = curve.getPointAt(u0)
      const p1 = curve.getPointAt(u1)
      const t0 = curve.getTangentAt(u0).normalize()
      const t1 = curve.getTangentAt(u1).normalize()
      const r0 = new THREE.Vector3().crossVectors(t0, UP).normalize()
      const r1 = new THREE.Vector3().crossVectors(t1, UP).normalize()
      const curv = curvatures[Math.floor(u0 * SAMPLES) % SAMPLES]
      const col = new THREE.Color(curv > 0.22 ? '#ef4444' : curv > 0.11 ? '#eab308' : '#2ee59d')
      const lw = 0.22
      linePos.push(
        p0.x - r0.x * lw, p0.y + 0.035, p0.z - r0.z * lw,
        p0.x + r0.x * lw, p0.y + 0.035, p0.z + r0.z * lw,
        p1.x - r1.x * lw, p1.y + 0.035, p1.z - r1.z * lw,
        p1.x + r1.x * lw, p1.y + 0.035, p1.z + r1.z * lw
      )
      lineUv.push(0, 0, 1, 0, 0, 1, 1, 1)
      for (let k = 0; k < 4; k++) lineCol.push(col.r, col.g, col.b)
      lineIdx.push(vtx, vtx + 1, vtx + 2, vtx + 1, vtx + 3, vtx + 2)
      vtx += 4
    }
    const lineGeo = new THREE.BufferGeometry()
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePos, 3))
    lineGeo.setAttribute('color', new THREE.Float32BufferAttribute(lineCol, 3))
    lineGeo.setAttribute('uv', new THREE.Float32BufferAttribute(lineUv, 2))
    lineGeo.setIndex(lineIdx)
    racingLineMesh = new THREE.Mesh(
      lineGeo,
      new THREE.MeshBasicMaterial({
        map: getRacingDashTex(),
        vertexColors: true,
        transparent: true,
        opacity: 0.90,
        depthWrite: false,
      })
    )
    racingLineMesh.visible = showRacingLine
    trackGroup.add(racingLineMesh)

    // 4. 封閉地形裙邊（避開起跑看台區，東京灣改用深灰都市高架底座而非綠草坡！）
    const rhPos = [], rhIdx = []
    for (let i = 0; i <= SAMPLES; i++) {
      const u = (i % SAMPLES) / SAMPLES
      const p = samplePts[i]
      const r = sampleRights[i]
      const onStraight = (u < 0.085 || u > 0.955)
      const hRise = onStraight || theme.night ? -1.5 : 18
      rhPos.push(p.x + r.x * (halfW + 0.8), p.y - 0.15, p.z + r.z * (halfW + 0.8))
      rhPos.push(p.x + r.x * (halfW + 32), p.y + hRise, p.z + r.z * (halfW + 32))
      rhPos.push(p.x + r.x * (halfW + 85), -35, p.z + r.z * (halfW + 85))
      if (i < SAMPLES) {
        const a = i * 3, b = a + 3
        rhIdx.push(a, a + 1, b, a + 1, b + 1, b)
        rhIdx.push(a + 1, a + 2, b + 1, a + 2, b + 2, b + 1)
      }
    }
    const rhGeo = new THREE.BufferGeometry()
    rhGeo.setAttribute('position', new THREE.Float32BufferAttribute(rhPos, 3))
    rhGeo.setIndex(rhIdx)
    rhGeo.computeVertexNormals()
    trackGroup.add(new THREE.Mesh(
      rhGeo,
      new THREE.MeshStandardMaterial({
        color: theme.night ? '#161b24' : '#35492c',
        roughness: 0.95,
        side: THREE.DoubleSide,
      })
    ))

    // 左側草皮緩衝帶（5.5m）＋ 鑽石格紋水泥斜坡（還原 hi_start 左側草地＋水泥護坡）
    const lvPos = [], lvIdx = []
    const lhPos = [], lhUv = [], lhIdx = []
    for (let i = 0; i <= SAMPLES; i++) {
      const p = samplePts[i]
      const r = sampleRights[i]
      lvPos.push(p.x - r.x * (halfW + 0.65), p.y - 0.1, p.z - r.z * (halfW + 0.65))
      lvPos.push(p.x - r.x * (halfW + 6.2), p.y - 0.25, p.z - r.z * (halfW + 6.2))
      lhPos.push(p.x - r.x * (halfW + 6.2), p.y - 0.25, p.z - r.z * (halfW + 6.2))
      lhPos.push(p.x - r.x * (halfW + 34), p.y - 36, p.z - r.z * (halfW + 34))
      lhUv.push(0, i * 0.6, 3.0, i * 0.6)
      if (i < SAMPLES) {
        const a = i * 2, b = a + 1, c = a + 2, d = a + 3
        lvIdx.push(a, c, b, b, c, d)
        lhIdx.push(a, c, b, b, c, d)
      }
    }
    const lvGeo = new THREE.BufferGeometry()
    lvGeo.setAttribute('position', new THREE.Float32BufferAttribute(lvPos, 3))
    lvGeo.setIndex(lvIdx)
    lvGeo.computeVertexNormals()
    trackGroup.add(new THREE.Mesh(
      lvGeo,
      new THREE.MeshStandardMaterial({ color: theme.night ? '#171c26' : '#405633', roughness: 0.95, side: THREE.DoubleSide })
    ))

    const lhGeo = new THREE.BufferGeometry()
    lhGeo.setAttribute('position', new THREE.Float32BufferAttribute(lhPos, 3))
    lhGeo.setAttribute('uv', new THREE.Float32BufferAttribute(lhUv, 2))
    lhGeo.setIndex(lhIdx)
    lhGeo.computeVertexNormals()
    trackGroup.add(new THREE.Mesh(
      lhGeo,
      new THREE.MeshStandardMaterial({
        map: theme.night ? null : getDiamondSlopeTex(),
        color: theme.night ? '#1a202c' : '#ffffff',
        roughness: 0.9,
        side: THREE.DoubleSide,
      })
    ))

    // 5. 淺灰混凝土護欄底座（Curb Plinth）＋ 3D 波浪黃黑 Armco 護欄
    function buildCurbAndBarrier(side) {
      const pPos = [], pIdx = []
      const bPos = [], bUv = [], bIdx = []
      const cIn = (halfW + 0.05) * side
      const cOut = (halfW + 0.65) * side
      const bIn = (halfW + 0.22) * side
      const bOut = (halfW + 0.56) * side
      const ph = 0.24
      const bh = 1.12
      for (let i = 0; i <= SAMPLES; i++) {
        const p = samplePts[i]
        const r = sampleRights[i]
        // 底座
        pPos.push(p.x + r.x * cIn, p.y - 0.05, p.z + r.z * cIn)
        pPos.push(p.x + r.x * cIn, p.y + ph, p.z + r.z * cIn)
        pPos.push(p.x + r.x * cOut, p.y + ph, p.z + r.z * cOut)
        // 護欄
        bPos.push(p.x + r.x * bIn, p.y + ph - 0.04, p.z + r.z * bIn)
        bPos.push(p.x + r.x * bIn, p.y + bh, p.z + r.z * bIn)
        bPos.push(p.x + r.x * bOut, p.y + bh, p.z + r.z * bOut)
        bPos.push(p.x + r.x * bOut, p.y + ph - 0.04, p.z + r.z * bOut)
        const u = i * 0.30
        bUv.push(u, 0, u, 1, u, 0.95, u, 0)
        if (i < SAMPLES) {
          const pb = i * 3, pn = (i + 1) * 3
          if (side < 0) pIdx.push(pb, pb + 1, pn, pb + 1, pn + 1, pn, pb + 1, pb + 2, pn + 1, pb + 2, pn + 2, pn + 1)
          else pIdx.push(pb, pn, pb + 1, pb + 1, pn, pn + 1, pb + 1, pn + 1, pb + 2, pb + 2, pn + 1, pn + 2)

          const base = i * 4, next = (i + 1) * 4
          if (side < 0) bIdx.push(base, base + 1, next, base + 1, next + 1, next, base + 1, base + 2, next + 1, base + 2, next + 2, next + 1)
          else bIdx.push(base, next, base + 1, base + 1, next, next + 1, base + 1, next + 1, base + 2, base + 2, next + 1, next + 2)
        }
      }
      const pGeo = new THREE.BufferGeometry()
      pGeo.setAttribute('position', new THREE.Float32BufferAttribute(pPos, 3))
      pGeo.setIndex(pIdx)
      pGeo.computeVertexNormals()
      const plinth = new THREE.Mesh(pGeo, new THREE.MeshStandardMaterial({ color: '#cac5b8', roughness: 0.85, side: THREE.DoubleSide }))
      plinth.receiveShadow = true
      trackGroup.add(plinth)

      const bGeo = new THREE.BufferGeometry()
      bGeo.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3))
      bGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bUv, 2))
      bGeo.setIndex(bIdx)
      bGeo.computeVertexNormals()
      const barrier = new THREE.Mesh(
        bGeo,
        new THREE.MeshStandardMaterial({
          map: getArmcoTex(theme.barrierType),
          roughness: 0.42,
          metalness: 0.30,
          side: THREE.DoubleSide,
        })
      )
      barrier.castShadow = true
      barrier.receiveShadow = true
      trackGroup.add(barrier)
    }
    buildCurbAndBarrier(-1)
    buildCurbAndBarrier(1)

    // 6. 起跑區段贊助牆（雙側正向不鏡像）
    const spStart = 0
    const spEnd = Math.floor(SAMPLES * 0.075)
    function buildSponsorRibbon(side) {
      const sPos = [], sUv = [], sIdx = []
      const off = (halfW + 0.19) * side
      for (let i = spStart; i <= spEnd; i++) {
        const idx = i - spStart
        const p = samplePts[i]
        const r = sampleRights[i]
        sPos.push(p.x + r.x * off, p.y + 0.18, p.z + r.z * off)
        sPos.push(p.x + r.x * off, p.y + 1.15, p.z + r.z * off)
        const su = side > 0 ? -idx * 0.08 : idx * 0.08
        sUv.push(su, 0, su, 1)
        if (i < spEnd) {
          const a = idx * 2, b = a + 1, c = a + 2, d = a + 3
          if (side < 0) sIdx.push(a, b, c, b, d, c)
          else sIdx.push(a, c, b, b, c, d)
        }
      }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3))
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(sUv, 2))
      geo.setIndex(sIdx)
      geo.computeVertexNormals()
      trackGroup.add(new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({ map: getSponsorStripTex(trackId, theme.sponsors), roughness: 0.5, side: THREE.DoubleSide })
      ))
    }
    buildSponsorRibbon(-1)
    buildSponsorRibbon(1)

    // 7. 山側多色石砌擋土牆＋水泥壓頂條＋垂直壁柱（Pilasters）
    if (theme.wallType === 'stone') {
      const wStart = Math.floor(SAMPLES * 0.12)
      const wEnd = Math.floor(SAMPLES * 0.92)
      const wPos = [], wUv = [], wIdx = []
      const cPos = [], cIdx = []
      const wallOff = halfW + 0.85
      const wallH = 6.4
      for (let i = wStart; i <= wEnd; i++) {
        const idx = i - wStart
        const p = samplePts[i]
        const r = sampleRights[i]
        wPos.push(p.x + r.x * wallOff, p.y - 0.2, p.z + r.z * wallOff)
        wPos.push(p.x + r.x * wallOff, p.y + wallH, p.z + r.z * wallOff)
        wUv.push(idx * 0.14, 0, idx * 0.14, 1)
        cPos.push(p.x + r.x * (wallOff - 0.16), p.y + wallH, p.z + r.z * (wallOff - 0.16))
        cPos.push(p.x + r.x * (wallOff - 0.16), p.y + wallH + 0.45, p.z + r.z * (wallOff - 0.16))
        if (i < wEnd) {
          const a = idx * 2, b = a + 1, c = a + 2, d = a + 3
          wIdx.push(a, c, b, b, c, d)
          cIdx.push(a, c, b, b, c, d)
        }
      }
      const wGeo = new THREE.BufferGeometry()
      wGeo.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3))
      wGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wUv, 2))
      wGeo.setIndex(wIdx)
      wGeo.computeVertexNormals()
      const wallMesh = new THREE.Mesh(
        wGeo,
        new THREE.MeshStandardMaterial({ map: getStoneWallTex(), roughness: 0.90, metalness: 0.04, side: THREE.DoubleSide })
      )
      wallMesh.receiveShadow = true
      trackGroup.add(wallMesh)

      const cGeo = new THREE.BufferGeometry()
      cGeo.setAttribute('position', new THREE.Float32BufferAttribute(cPos, 3))
      cGeo.setIndex(cIdx)
      cGeo.computeVertexNormals()
      trackGroup.add(new THREE.Mesh(cGeo, new THREE.MeshStandardMaterial({ color: '#b8b5ab', roughness: 0.82, side: THREE.DoubleSide })))

      // 垂直混凝土壁柱（還原 hi_mountain.png 牆面支撐柱）
      const pilCount = Math.floor((wEnd - wStart) / 14)
      const pilInst = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.55, wallH + 0.6, 0.55),
        new THREE.MeshStandardMaterial({ color: '#9c9b93', roughness: 0.85 }),
        pilCount
      )
      const pDummy = new THREE.Object3D()
      for (let k = 0; k < pilCount; k++) {
        const i = wStart + k * 14
        const p = samplePts[i]
        const r = sampleRights[i]
        pDummy.position.set(p.x + r.x * (wallOff - 0.15), p.y + wallH * 0.5, p.z + r.z * (wallOff - 0.15))
        pDummy.rotation.set(0, Math.atan2(sampleTans[i].x, sampleTans[i].z), 0)
        pDummy.updateMatrix()
        pilInst.setMatrixAt(k, pDummy.matrix)
      }
      trackGroup.add(pilInst)
    }

    // 8. 超細半透明鐵絲網（depthWrite: false 無鋸齒白格）＋細鋼柱
    const fStart = 0
    const fEnd = Math.floor(SAMPLES * 0.92)
    const fPos = [], fUv = [], fIdx = []
    const fOff = -(halfW + 0.52)
    for (let i = fStart; i <= fEnd; i++) {
      const p = samplePts[i]
      const r = sampleRights[i]
      fPos.push(p.x + r.x * fOff, p.y + 1.12, p.z + r.z * fOff)
      fPos.push(p.x + r.x * fOff, p.y + 3.55, p.z + r.z * fOff)
      fUv.push(i * 0.55, 0, i * 0.55, 1)
      if (i < fEnd) {
        const a = i * 2, b = a + 1, c = a + 2, d = a + 3
        fIdx.push(a, b, c, b, d, c)
      }
    }
    const fGeo = new THREE.BufferGeometry()
    fGeo.setAttribute('position', new THREE.Float32BufferAttribute(fPos, 3))
    fGeo.setAttribute('uv', new THREE.Float32BufferAttribute(fUv, 2))
    fGeo.setIndex(fIdx)
    trackGroup.add(new THREE.Mesh(
      fGeo,
      new THREE.MeshBasicMaterial({ map: getFineFenceTex(), transparent: true, depthWrite: false, side: THREE.DoubleSide })
    ))

    const fPostCount = Math.floor((fEnd - fStart) / 3)
    const fPostInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.04, 0.045, 2.6, 6),
      new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.55, roughness: 0.45 }),
      fPostCount
    )
    const fDummy = new THREE.Object3D()
    for (let k = 0; k < fPostCount; k++) {
      const i = fStart + k * 3
      const p = samplePts[i]
      const r = sampleRights[i]
      fDummy.position.set(p.x + r.x * fOff, p.y + 2.35, p.z + r.z * fOff)
      fDummy.updateMatrix()
      fPostInst.setMatrixAt(k, fDummy.matrix)
    }
    trackGroup.add(fPostInst)

    // 9. 起跑龍門架 + 對齊直道的 Pit 車庫 + 多層階梯觀眾看台＋鋼構支柱
    const pG = curve.getPointAt(0.016)
    const tG = curve.getTangentAt(0.016).normalize()
    const gantry = new THREE.Group()
    gantry.position.copy(pG)
    gantry.lookAt(pG.clone().add(tG))

    const pillarMat = new THREE.MeshStandardMaterial({ color: '#334155', metalness: 0.65, roughness: 0.35 })
    const pL = new THREE.Mesh(new THREE.BoxGeometry(0.7, 7.2, 0.7), pillarMat)
    pL.position.set(-halfW - 0.85, 3.6, 0)
    const pR = pL.clone()
    pR.position.set(halfW + 0.85, 3.6, 0)
    gantry.add(pL, pR)

    const banner = new THREE.Mesh(
      new THREE.BoxGeometry(roadW + 2.4, 1.9, 0.7),
      new THREE.MeshStandardMaterial({ map: getGantryBannerTex(theme.bannerText), roughness: 0.38 })
    )
    banner.position.set(0, 6.0, 0)
    gantry.add(banner)

    const lightBox = new THREE.Mesh(
      new THREE.BoxGeometry(4.2, 0.85, 0.36),
      new THREE.MeshStandardMaterial({ color: '#090d16', roughness: 0.5 })
    )
    lightBox.position.set(0, 4.55, 0)
    gantry.add(lightBox)
    for (let i = 0; i < 5; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: '#1e293b' })
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 12), mat)
      bulb.position.set(-1.36 + i * 0.68, 4.55, -0.20)
      gantry.add(bulb)
      startLights.push(mat)
    }
    trackGroup.add(gantry)

    // 沿起跑直線方向對齊 Pit 與階梯看台
    const straightGroup = new THREE.Group()
    const pS = curve.getPointAt(0.006)
    const tS = curve.getTangentAt(0.006).normalize()
    straightGroup.position.copy(pS)
    straightGroup.lookAt(pS.clone().add(tS))

    const pitMesh = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 6.6, 78),
      new THREE.MeshStandardMaterial({ map: getPitGaragesTex(), roughness: 0.65 })
    )
    pitMesh.position.set(-halfW - 4.8, 3.3, 18)
    straightGroup.add(pitMesh)

    const crowdMat = new THREE.MeshStandardMaterial({ map: getGrandstandCrowdTex(), roughness: 0.82 })
    for (let tier = 0; tier < 4; tier++) {
      const stepMesh = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.7 + tier * 1.4, 86), crowdMat)
      stepMesh.position.set(halfW + 2.5 + tier * 2.1, (1.7 + tier * 1.4) * 0.5, 18)
      straightGroup.add(stepMesh)
    }
    const canopyMesh = new THREE.Mesh(
      new THREE.BoxGeometry(11.5, 0.35, 88),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.45, roughness: 0.4 })
    )
    canopyMesh.position.set(halfW + 5.8, 9.2, 18)
    canopyMesh.rotation.z = -0.14
    straightGroup.add(canopyMesh)
    for (let pz = -20; pz <= 56; pz += 19) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 9.2, 8), pillarMat)
      col.position.set(halfW + 9.8, 4.6, pz)
      straightGroup.add(col)
    }
    trackGroup.add(straightGroup)

    // 10. 等比例樓層澳門住宅高樓群（全數接地至 y = -35，絕不懸空與拉長窗戶！）
    const aptSpecs = [
      { floors: 12, mat: new THREE.MeshStandardMaterial({ map: makeAptTex(12, theme.night), roughness: 0.82 }) },
      { floors: 17, mat: new THREE.MeshStandardMaterial({ map: makeAptTex(17, theme.night), roughness: 0.80 }) },
      { floors: 22, mat: new THREE.MeshStandardMaterial({ map: makeAptTex(22, theme.night), roughness: 0.82 }) },
    ]
    const bldgGeo = new THREE.BoxGeometry(1, 1, 1)
    const dummy = new THREE.Object3D()
    const totalBldgs = trackId === 'alpine' ? 12 : 72
    const perGroup = Math.floor(totalBldgs / 3)
    const bldgInsts = aptSpecs.map((sp) => new THREE.InstancedMesh(bldgGeo, sp.mat, perGroup))

    for (let i = 0; i < perGroup * 3; i++) {
      const gIdx = i % 3
      const sp = aptSpecs[gIdx]
      const u = (i / (perGroup * 3) + 0.05) % 1
      // 避開起跑直道 Pit 正上方（u < 0.06 或 u > 0.96 往更外側退縮）
      const p = curve.getPointAt(u)
      const r = new THREE.Vector3().crossVectors(curve.getTangentAt(u).normalize(), UP).normalize()
      const side = (i % 3 === 0 ? 1 : -1)
      const onStart = (u < 0.07 || u > 0.95)
      const dist = side < 0
        ? (halfW + (onStart ? 26 : 19) + (i % 5) * 11)
        : (halfW + 40 + (i % 4) * 12)
      const topY = p.y + sp.floors * 3.1 - 8
      const fullH = Math.max(24, topY - (-35))
      const width = 14 + (i % 4) * 3.5
      dummy.position.set(p.x + r.x * dist * side, -35 + fullH * 0.5, p.z + r.z * dist * side)
      dummy.scale.set(width, fullH, width)
      dummy.rotation.y = (i * 0.65) % Math.PI
      dummy.updateMatrix()
      bldgInsts[gIdx].setMatrixAt(Math.floor(i / 3), dummy.matrix)
    }
    bldgInsts.forEach((im) => trackGroup.add(im))

    // 11. 13 球體積融合立體樹冠＋路燈＋澳門彎道藍底路牌
    const avePositions = []
    for (let i = 0; i < 115; i++) {
      const u = (i / 115 + 0.09) % 1
      if (u < 0.09 || u > 0.94) continue
      avePositions.push({ u, i })
    }

    if (theme.propType === 'tokyo') {
      const poleGeo = new THREE.CylinderGeometry(0.18, 0.24, 4.6, 6)
      const poleMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.6 })
      const neonGeo = new THREE.BoxGeometry(2.6, 0.30, 0.30)
      const neonMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' })
      const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, avePositions.length)
      const neonInst = new THREE.InstancedMesh(neonGeo, neonMat, avePositions.length)
      avePositions.forEach((tp, idx) => {
        const p = curve.getPointAt(tp.u)
        const t = curve.getTangentAt(tp.u).normalize()
        const r = new THREE.Vector3().crossVectors(t, UP).normalize()
        const side = tp.i % 2 === 0 ? -1 : 1
        dummy.position.set(p.x + r.x * (halfW + 0.5) * side, p.y + 2.2, p.z + r.z * (halfW + 0.5) * side)
        dummy.scale.set(1, 1, 1)
        dummy.rotation.set(0, Math.atan2(t.x, t.z), 0)
        dummy.updateMatrix()
        poleInst.setMatrixAt(idx, dummy.matrix)
        dummy.position.y = p.y + 4.5
        dummy.updateMatrix()
        neonInst.setMatrixAt(idx, dummy.matrix)
      })
      trackGroup.add(poleInst, neonInst)
    } else {
      const crownGeo = buildVolumetricCrownGeo()
      const crownMat = new THREE.MeshStandardMaterial({
        map: getLeafMottleTex(theme.propType === 'pine'),
        vertexColors: true,
        roughness: 0.88,
        metalness: 0.0,
      })
      const barkMat = new THREE.MeshStandardMaterial({ map: getBarkTex(), roughness: 0.94 })
      const trunkGeo = new THREE.CylinderGeometry(0.22, 0.38, 6.4, 7)

      const trunkInst = new THREE.InstancedMesh(trunkGeo, barkMat, avePositions.length)
      const aveCrownInst = new THREE.InstancedMesh(crownGeo, crownMat, avePositions.length)
      aveCrownInst.castShadow = true
      aveCrownInst.receiveShadow = true

      avePositions.forEach((tp, idx) => {
        const p = curve.getPointAt(tp.u)
        const r = new THREE.Vector3().crossVectors(curve.getTangentAt(tp.u).normalize(), UP).normalize()
        const off = -(halfW + 2.4 + (tp.i % 3) * 0.65)
        const tx = p.x + r.x * off
        const tz = p.z + r.z * off

        dummy.position.set(tx, p.y + 2.7, tz)
        dummy.scale.set(1, 1, 1)
        dummy.rotation.set(0, tp.i * 0.7, 0)
        dummy.updateMatrix()
        trunkInst.setMatrixAt(idx, dummy.matrix)

        dummy.position.set(tx + r.x * 0.9, p.y + 6.4, tz + r.z * 0.9)
        const sc = 1.45 + (tp.i % 3) * 0.25
        dummy.scale.set(sc, sc * 0.92, sc)
        dummy.rotation.set(0, tp.i * 1.1, 0)
        dummy.updateMatrix()
        aveCrownInst.setMatrixAt(idx, dummy.matrix)
      })
      trackGroup.add(trunkInst, aveCrownInst)

      // 右側山坡頂部兩排濃密立體 3D 森林樹冠
      const ridgeCount = 150
      const ridgeInst = new THREE.InstancedMesh(crownGeo, crownMat, ridgeCount * 2)
      ridgeInst.castShadow = true
      ridgeInst.receiveShadow = true
      let rIdx = 0
      for (let i = 0; i < ridgeCount; i++) {
        const u = 0.11 + (i / ridgeCount) * 0.82
        const p = curve.getPointAt(u)
        const r = new THREE.Vector3().crossVectors(curve.getTangentAt(u).normalize(), UP).normalize()
        for (let tier = 0; tier < 2; tier++) {
          const dist = halfW + 2.6 + tier * 5.8 + (i % 3) * 0.9
          const hOff = 7.4 + tier * 3.8 + (i % 2) * 0.9
          dummy.position.set(p.x + r.x * dist, p.y + hOff, p.z + r.z * dist)
          const sc = 1.65 + ((i + tier) % 3) * 0.28
          dummy.scale.set(sc, sc * 0.95, sc)
          dummy.rotation.set(0, (i * 0.9) + tier * 1.4, 0)
          dummy.updateMatrix()
          ridgeInst.setMatrixAt(rIdx++, dummy.matrix)
        }
      }
      trackGroup.add(ridgeInst)
    }

    // 路燈＋懸臂＋澳門彎道藍底路牌
    const lampCount = 28
    const lampPoleInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.08, 0.11, 7.0, 6),
      new THREE.MeshStandardMaterial({ color: '#4b5563', metalness: 0.6, roughness: 0.4 }),
      lampCount
    )
    for (let i = 0; i < lampCount; i++) {
      const u = (i / lampCount + 0.04) % 1
      const p = curve.getPointAt(u)
      const r = new THREE.Vector3().crossVectors(curve.getTangentAt(u).normalize(), UP).normalize()
      dummy.position.set(p.x - r.x * (halfW + 0.8), p.y + 3.5, p.z - r.z * (halfW + 0.8))
      dummy.scale.set(1, 1, 1)
      dummy.rotation.set(0, 0, -0.05)
      dummy.updateMatrix()
      lampPoleInst.setMatrixAt(i, dummy.matrix)
    }
    trackGroup.add(lampPoleInst)

    for (const c of def.corners) {
      const su = (c.u - 0.03 + 1) % 1
      const p = curve.getPointAt(su)
      const t = curve.getTangentAt(su).normalize()
      const r = new THREE.Vector3().crossVectors(t, UP).normalize()
      const signGroup = new THREE.Group()
      signGroup.position.set(p.x - r.x * (halfW + 1.1), p.y + 3.4, p.z - r.z * (halfW + 1.1))
      signGroup.lookAt(signGroup.position.clone().add(t))
      const board = new THREE.Mesh(
        new THREE.BoxGeometry(2.2, 1.1, 0.08),
        new THREE.MeshStandardMaterial({ map: getCornerSignTex(c.name), roughness: 0.45 })
      )
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.4, 6), pillarMat)
      post.position.set(0, -1.7, 0)
      signGroup.add(board, post)
      trackGroup.add(signGroup)
    }

    // 12. 計算 SVG 小地圖路徑
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity
    for (const p of samplePts) {
      if (p.x < minX) minX = p.x
      if (p.x > maxX) maxX = p.x
      if (p.z < minZ) minZ = p.z
      if (p.z > maxZ) maxZ = p.z
    }
    const span = Math.max(maxX - minX, maxZ - minZ, 1)
    const cx = (minX + maxX) * 0.5
    const cz = (minZ + maxZ) * 0.5
    const mapScale = 176 / span

    scene.add(trackGroup)
    activeTrack = {
      id: trackId,
      theme,
      curve,
      trackLength,
      roadW,
      halfW,
      corners: def.corners,
      samplePts,
      curvatures,
      signedCurvatures,
      SAMPLES,
      mapCenter: { x: cx, z: cz, scale: mapScale },
    }
    buildMinimapSvg()
  }

  // ── SVG 小地圖（含黃色分段點與車頭方向紅色三角形指標）──
  const minimapEl = $('race-minimap')
  function buildMinimapSvg() {
    if (!minimapEl || !activeTrack) return
    const { samplePts, curve, mapCenter } = activeTrack
    const d = samplePts.map((p, i) => {
      const mx = ((p.x - mapCenter.x) * mapCenter.scale).toFixed(1)
      const my = ((p.z - mapCenter.z) * mapCenter.scale).toFixed(1)
      return (i === 0 ? 'M' : 'L') + mx + ',' + my
    }).join(' ') + ' Z'
    let secDots = ''
    for (let s = 0; s < 5; s++) {
      const p = curve.getPointAt(s / 5)
      const mx = ((p.x - mapCenter.x) * mapCenter.scale).toFixed(1)
      const my = ((p.z - mapCenter.z) * mapCenter.scale).toFixed(1)
      secDots += '<circle cx="' + mx + '" cy="' + my + '" r="3.2" fill="#facc15" stroke="#0f172a" stroke-width="1" />'
    }
    minimapEl.innerHTML =
      '<path d="' + d + '" fill="none" stroke="rgba(10,14,22,0.90)" stroke-width="10" stroke-linejoin="round" />' +
      '<path d="' + d + '" fill="none" stroke="#e2e8f0" stroke-width="5" stroke-linejoin="round" />' +
      secDots +
      '<g id="mm-cars"></g>'
  }

  function updateMinimap(racers) {
    const g = $('mm-cars')
    if (!g || !activeTrack) return
    const { curve, trackLength, mapCenter } = activeTrack
    let html = ''
    for (const r of racers) {
      const u = (((r.totalZ % trackLength) + trackLength) % trackLength) / trackLength
      const p = curve.getPointAt(u)
      const mx = ((p.x - mapCenter.x) * mapCenter.scale).toFixed(1)
      const my = ((p.z - mapCenter.z) * mapCenter.scale).toFixed(1)
      const c = CAR_COLORS[r.colorIdx % CAR_COLORS.length]
      if (r.isMe) {
        const t = curve.getTangentAt(u)
        const deg = (Math.atan2(t.z, t.x) * 180 / Math.PI + 90).toFixed(1)
        html += '<g transform="translate(' + mx + ',' + my + ') rotate(' + deg + ')">' +
          '<polygon points="0,-10 7,8 0,4 -7,8" fill="#ef4444" stroke="#ffffff" stroke-width="2" />' +
          '</g>'
      } else {
        html += '<circle cx="' + mx + '" cy="' + my + '" r="4.5" fill="' + c.hex + '" stroke="#0f172a" stroke-width="1.2" />'
      }
    }
    g.innerHTML = html
  }

  // ── 多部件雕塑純 Three.js GT3 賽車建模器（無貼紙遮擋霓虹尾燈）──
  function getCarLiveryTex(hex, stripeHex) {
    return makeCanvasTex('livery_v1_' + hex, 1024, 1024, (g, w, h) => {
      g.fillStyle = hex
      g.fillRect(0, 0, w, h)
      // 中央白邊黑賽車條紋
      g.fillStyle = '#f8fafc'
      g.fillRect(w * 0.5 - 64, 0, 128, h)
      g.fillStyle = stripeHex
      g.fillRect(w * 0.5 - 52, 0, 104, h)
      // 兩側後輪拱氣流導流黑/白條紋（還原 hi_start 外側肩線飾條）
      for (const sx of [-1, 1]) {
        const cx = w * 0.5 + sx * (w * 0.43)
        g.fillStyle = '#14171c'
        g.fillRect(cx - 24, h * 0.58, 48, h * 0.34)
        g.fillStyle = '#f8fafc'
        g.fillRect(cx - 6, h * 0.60, 12, h * 0.28)
      }
    }, 1, 1, true)
  }

  function getRearGlowTex() {
    return makeCanvasTex('pure_gt3_rear_glow_v1', 1024, 384, (g, w, h) => {
      g.fillStyle = '#090b10'
      g.fillRect(0, 0, w, h)
      // 左右下方 4 道消光黑橫柵
      for (const sx of [42, w - 312]) {
        for (let i = 0; i < 4; i++) {
          g.fillStyle = '#1a1e26'
          g.fillRect(sx, 224 + i * 26, 270, 13)
        }
      }
      // 雙層流線發光紅霓虹尾燈＋亮芯＋外側垂直刻線
      for (const side of [0, 1]) {
        const x0 = side === 0 ? 34 : w - 394
        // 外暈紅光
        g.fillStyle = '#ff2a1a'
        g.fillRect(x0, 78, 360, 22)
        g.fillRect(x0 + (side === 0 ? 0 : 28), 118, 332, 18)
        // 亮橙白內芯
        g.fillStyle = '#ffc299'
        g.fillRect(x0 + 8, 84, 344, 8)
        g.fillRect(x0 + (side === 0 ? 8 : 36), 123, 316, 6)
        // 外側垂直刻線
        g.fillStyle = '#090b10'
        const tickStart = side === 0 ? x0 + 18 : x0 + 245
        for (let k = 0; k < 6; k++) g.fillRect(tickStart + k * 18, 76, 5, 62)
      }
      // 中央 APEX 銘牌
      g.fillStyle = '#ffffff'
      g.font = 'italic 900 36px system-ui,sans-serif'
      g.textAlign = 'center'
      g.fillText('A P E X', w * 0.5, 118)
      // 下方 GT3 73 車牌
      g.fillStyle = '#f8fafc'
      g.font = 'italic 900 40px system-ui,sans-serif'
      g.fillText('GT3', w * 0.445, 258)
      g.fillRect(w * 0.505, 220, 92, 52)
      g.fillStyle = '#090b10'
      g.font = 'italic 900 38px system-ui,sans-serif'
      g.fillText('73', w * 0.551, 258)
    }, 1, 1, true)
  }

  function buildLoftedMeshWithPlanarUV(stations, ringBuilder, zMin, zMax, xMax) {
    const pos = []
    const uv = []
    const idx = []
    const rings = stations.map(ringBuilder)
    const rLen = rings[0].length
    const zSpan = Math.max(0.01, zMax - zMin)
    for (let s = 0; s < rings.length; s++) {
      for (let j = 0; j < rLen; j++) {
        const pt = rings[s][j]
        pos.push(pt[0], pt[1], pt[2])
        uv.push((pt[0] / (xMax * 2)) + 0.5, (pt[2] - zMin) / zSpan)
      }
    }
    for (let s = 0; s < rings.length - 1; s++) {
      for (let j = 0; j < rLen - 1; j++) {
        const a = s * rLen + j
        const b = s * rLen + j + 1
        const c = (s + 1) * rLen + j
        const d = (s + 1) * rLen + j + 1
        idx.push(a, b, c, b, d, c)
      }
    }
    const fCenter = pos.length / 3
    pos.push(0, 0.28, stations[0][0])
    uv.push(0.5, 0)
    for (let j = 0; j < rLen - 1; j++) idx.push(fCenter, j + 1, j)

    const rCenter = pos.length / 3
    const lastOff = (rings.length - 1) * rLen
    pos.push(0, 0.48, stations[stations.length - 1][0])
    uv.push(0.5, 1)
    for (let j = 0; j < rLen - 1; j++) idx.push(rCenter, lastOff + j, lastOff + j + 1)

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    return geo
  }

  function createCarMesh(colorIdx, labelName) {
    const col = CAR_COLORS[colorIdx % CAR_COLORS.length]
    const root = new THREE.Group()
    const bodyTilt = new THREE.Group()
    root.add(bodyTilt)

    const liveryTex = getCarLiveryTex(col.hex, col.stripe)
    const paintMat = new THREE.MeshPhysicalMaterial({
      map: liveryTex,
      metalness: 0.16,
      roughness: 0.16,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.45,
    })
    const solidRedMat = new THREE.MeshPhysicalMaterial({
      color: col.hex,
      metalness: 0.16,
      roughness: 0.16,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      envMapIntensity: 1.45,
    })
    const carbonMat = new THREE.MeshStandardMaterial({ color: '#13161c', roughness: 0.44, metalness: 0.35 })
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#141e2b',
      metalness: 0.12,
      roughness: 0.05,
      clearcoat: 1.0,
      envMapIntensity: 2.0,
    })
    const rearGlowTex = getRearGlowTex()
    const rearMat = new THREE.MeshStandardMaterial({
      map: rearGlowTex,
      emissiveMap: rearGlowTex,
      emissive: new THREE.Color('#ff3d1f'),
      emissiveIntensity: 1.15,
      roughness: 0.35,
    })
    const rainMat = new THREE.MeshBasicMaterial({ color: '#ff2a1a' })
    const headMat = new THREE.MeshBasicMaterial({ color: '#f8fafc' })
    const flameMat = new THREE.MeshBasicMaterial({ color: '#38bdf8', transparent: true, opacity: 0.0 })

    // 超柔和寬底接觸陰影
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 6.0),
      new THREE.MeshBasicMaterial({ map: getShadowTex(), transparent: true, depthWrite: false })
    )
    shadowPlane.rotation.x = -Math.PI / 2
    shadowPlane.position.y = 0.025
    root.add(shadowPlane)

    // 1. 寬體低趴下盤＋肌肉輪拱放樣（32 點平滑細分 + Livery UV）
    const bodyStations = [
      [-2.32, 0.17, 0.76, 0.24, 0.82, 0.33, 0.74, 0.38, 0.36],
      [-2.05, 0.16, 0.94, 0.32, 0.98, 0.48, 0.90, 0.56, 0.46],
      [-1.42, 0.16, 1.01, 0.38, 1.05, 0.63, 0.99, 0.70, 0.56],
      [-0.88, 0.15, 0.96, 0.38, 0.98, 0.66, 0.92, 0.74, 0.60],
      [-0.25, 0.15, 0.94, 0.38, 0.95, 0.68, 0.90, 0.75, 0.62],
      [ 0.45, 0.15, 0.97, 0.41, 0.99, 0.72, 0.94, 0.78, 0.62],
      [ 1.05, 0.16, 1.03, 0.46, 1.07, 0.79, 1.02, 0.82, 0.60],
      [ 1.54, 0.17, 1.05, 0.49, 1.09, 0.81, 1.04, 0.82, 0.58],
      [ 2.02, 0.20, 1.00, 0.48, 1.04, 0.77, 0.98, 0.80, 0.56],
      [ 2.24, 0.24, 0.94, 0.46, 0.97, 0.73, 0.92, 0.75, 0.54],
    ]
    const bodyGeo = buildLoftedMeshWithPlanarUV(bodyStations, (st) => {
      const [z, yb, wr, ym, wa, ysh, wsh, yr, wrf] = st
      const raw = [
        [0, yb, z], [wr, yb, z], [wa, ym, z], [wsh, ysh, z], [wrf, yr, z], [0, yr + 0.015, z],
        [-wrf, yr, z], [-wsh, ysh, z], [-wa, ym, z], [-wr, yb, z], [0, yb, z],
      ]
      const smooth = [raw[0], raw[1]]
      for (let i = 1; i < raw.length - 2; i++) {
        const p0 = raw[i], p1 = raw[i + 1]
        smooth.push([p0[0] * 0.75 + p1[0] * 0.25, p0[1] * 0.75 + p1[1] * 0.25, z])
        smooth.push([p0[0] * 0.50 + p1[0] * 0.50, p0[1] * 0.50 + p1[1] * 0.50, z])
        smooth.push([p0[0] * 0.25 + p1[0] * 0.75, p0[1] * 0.25 + p1[1] * 0.75, z])
      }
      smooth.push(raw[raw.length - 2], raw[raw.length - 1])
      return smooth
    }, -2.32, 2.24, 1.12)
    const mainBody = new THREE.Mesh(bodyGeo, paintMat)
    mainBody.castShadow = true
    bodyTilt.add(mainBody)

    // 2. 獨立內縮流線深海軍藍座艙玻璃＋紅色 A/C 柱框架
    const cabinStations = [
      [-0.92, 0.72, 0.65, 0.76, 0.54],
      [-0.36, 0.74, 0.64, 1.14, 0.50],
      [ 0.28, 0.75, 0.63, 1.15, 0.49],
      [ 0.96, 0.78, 0.60, 1.00, 0.46],
      [ 1.56, 0.79, 0.54, 0.83, 0.42],
    ]
    const glassGeo = buildLoftedMeshWithPlanarUV(cabinStations, (st) => {
      const [z, ysi, wsi, yr, wrf] = st
      return [
        [0, ysi, z], [wsi, ysi, z], [wrf, yr, z], [0, yr + 0.012, z],
        [-wrf, yr, z], [-wsi, ysi, z], [0, ysi, z],
      ]
    }, -0.92, 1.56, 0.7)
    bodyTilt.add(new THREE.Mesh(glassGeo, glassMat))

    // 車頂紅色頂蓋與黑賽車條紋
    const roofCap = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.04, 0.74), paintMat)
    roofCap.position.set(0, 1.155, -0.02)
    bodyTilt.add(roofCap)

    // 3. 輪拱內襯＋前下擾流＋7 片擴散器＋發光車尾面板（無紅方塊遮擋！）
    const wellMat = new THREE.MeshBasicMaterial({ color: '#07090d' })
    const wellGeo = new THREE.BoxGeometry(0.46, 0.56, 0.92)
    for (const [wx, wy, wz] of [[-0.84, 0.39, -1.38], [0.84, 0.39, -1.38], [-0.86, 0.39, 1.38], [0.86, 0.39, 1.38]]) {
      const w = new THREE.Mesh(wellGeo, wellMat)
      w.position.set(wx, wy, wz)
      bodyTilt.add(w)
    }
    const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.07, 4.62), carbonMat)
    splitter.position.set(0, 0.15, -0.02)
    bodyTilt.add(splitter)

    const rearFascia = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.44, 0.06), rearMat)
    rearFascia.position.set(0, 0.50, 2.24)
    bodyTilt.add(rearFascia)

    // 8 片碳纖維細擴散器翼片
    for (let i = -3.5; i <= 3.5; i += 1) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.21, 0.34), carbonMat)
      fin.position.set(i * 0.21, 0.20, 2.20)
      bodyTilt.add(fin)
    }

    // 中央 3 條式 F1 雨燈
    for (let i = 0; i < 3; i++) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.016, 0.04), rainMat)
      bar.position.set(0, 0.23 + i * 0.028, 2.28)
      bodyTilt.add(bar)
    }

    // 雙出厚壁金屬排氣管＋氮氣火焰
    const exGeo = new THREE.CylinderGeometry(0.115, 0.115, 0.22, 14)
    exGeo.rotateX(Math.PI / 2)
    const exMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.92, roughness: 0.18 })
    const exInGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.23, 12)
    exInGeo.rotateX(Math.PI / 2)
    const exInMat = new THREE.MeshBasicMaterial({ color: '#090b10' })
    for (const sx of [-0.22, 0.22]) {
      const ex = new THREE.Mesh(exGeo, exMat)
      ex.position.set(sx, 0.27, 2.26)
      const exIn = new THREE.Mesh(exInGeo, exInMat)
      exIn.position.set(sx, 0.27, 2.27)
      bodyTilt.add(ex, exIn)
    }
    const flameGeo = new THREE.ConeGeometry(0.13, 0.92, 8)
    flameGeo.rotateX(Math.PI / 2)
    const flameL = new THREE.Mesh(flameGeo, flameMat)
    flameL.position.set(-0.22, 0.27, 2.78)
    const flameR = flameL.clone()
    flameR.position.x = 0.22
    bodyTilt.add(flameL, flameR)

    // 4. 碳纖維翼型尾翼＋造型斜切端板＋Swan-neck 支架
    const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.048, 0.38), carbonMat)
    wingBlade.position.set(0, 1.18, 2.02)
    wingBlade.rotation.x = 0.08
    wingBlade.castShadow = true
    bodyTilt.add(wingBlade)

    const endShape = new THREE.Shape()
    endShape.moveTo(-0.26, -0.18)
    endShape.lineTo(0.24, -0.10)
    endShape.lineTo(0.26, 0.16)
    endShape.lineTo(-0.22, 0.12)
    endShape.closePath()
    const endGeo = new THREE.ExtrudeGeometry(endShape, { depth: 0.04, bevelEnabled: false })
    endGeo.rotateY(Math.PI / 2)
    for (const sx of [-1.07, 1.03]) {
      const ep = new THREE.Mesh(endGeo, carbonMat)
      ep.position.set(sx, 1.14, 2.02)
      bodyTilt.add(ep)
    }
    const strutL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.44, 0.15), carbonMat)
    strutL.position.set(-0.44, 0.94, 1.94)
    const strutR = strutL.clone()
    strutR.position.x = 0.44
    bodyTilt.add(strutL, strutR)

    // 前燈、後視鏡、車頂天線
    const headL = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.08, 0.06), headMat)
    headL.position.set(-0.66, 0.42, -2.28)
    const headR = headL.clone()
    headR.position.x = 0.66
    bodyTilt.add(headL, headR)

    const mirL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.075, 0.13), solidRedMat)
    mirL.position.set(-0.92, 0.84, -0.45)
    const mirR = mirL.clone()
    mirR.position.x = 0.92
    bodyTilt.add(mirL, mirR)

    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.28, 6), carbonMat)
    ant.position.set(0, 1.29, 0.30)
    bodyTilt.add(ant)

    // 4 顆 3D 輪胎 + 鋁圈
    const tireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.34, 16)
    tireGeo.rotateZ(Math.PI / 2)
    const tireMat = new THREE.MeshStandardMaterial({ color: '#111827', roughness: 0.85 })
    const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.35, 10)
    rimGeo.rotateZ(Math.PI / 2)
    const rimMat = new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.88, roughness: 0.22 })

    const wheels = []
    const frontPivots = []
    const wheelOffsets = [
      [-0.95, 0.36, -1.38, true],
      [0.95, 0.36, -1.38, true],
      [-0.97, 0.36, 1.38, false],
      [0.97, 0.36, 1.38, false],
    ]
    for (const [wx, wy, wz, isFront] of wheelOffsets) {
      const pivot = new THREE.Group()
      pivot.position.set(wx, wy, wz)
      const tire = new THREE.Mesh(tireGeo, tireMat)
      const rim = new THREE.Mesh(rimGeo, rimMat)
      pivot.add(tire, rim)
      root.add(pivot)
      wheels.push(tire)
      if (isFront) frontPivots.push(pivot)
    }

    if (labelName) {
      const nc = document.createElement('canvas')
      nc.width = 256
      nc.height = 64
      const ng = nc.getContext('2d')
      ng.fillStyle = 'rgba(10,14,23,0.78)'
      ng.fillRect(16, 12, 224, 40)
      ng.fillStyle = col.hex
      ng.fillRect(16, 12, 8, 40)
      ng.fillStyle = '#ffffff'
      ng.font = 'bold 24px system-ui,sans-serif'
      ng.textAlign = 'center'
      ng.textBaseline = 'middle'
      ng.fillText(labelName.slice(0, 12), 132, 33)
      const ntex = new THREE.CanvasTexture(nc)
      ntex.colorSpace = THREE.SRGBColorSpace
      const nameSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: ntex, transparent: true }))
      nameSprite.position.set(0, 2.15, 0)
      nameSprite.scale.set(3.2, 0.8, 1)
      root.add(nameSprite)
    }

    return {
      root,
      bodyTilt,
      rearMat,
      flameMat,
      wheels,
      frontPivots,
      colorIdx,
      dispose() {
        disposeGroup(root)
      },
    }
  }

  // ── 3D 碰撞火花與輪胎白煙粒子池 ──
  const sparkPool = []
  const smokePool = []
  const sparkGeo = new THREE.BoxGeometry(0.08, 0.08, 0.38)
  const smokeGeo = new THREE.SphereGeometry(0.28, 6, 6)
  for (let i = 0; i < 64; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? '#fde047' : '#fb923c', transparent: true, opacity: 0 })
    const m = new THREE.Mesh(sparkGeo, mat)
    m.visible = false
    scene.add(m)
    sparkPool.push({ mesh: m, mat, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.35 })
  }
  for (let i = 0; i < 36; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: '#e2e8f0', transparent: true, opacity: 0 })
    const m = new THREE.Mesh(smokeGeo, mat)
    m.visible = false
    scene.add(m)
    smokePool.push({ mesh: m, mat, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.55 })
  }
  let sparkCursor = 0
  let smokeCursor = 0

  function emitSparks(pos, dirSign, count = 14) {
    for (let i = 0; i < count; i++) {
      const p = sparkPool[sparkCursor]
      sparkCursor = (sparkCursor + 1) % sparkPool.length
      p.mesh.position.set(pos.x, pos.y + 0.45 + Math.random() * 0.35, pos.z)
      p.vx = dirSign * (3 + Math.random() * 6) + (Math.random() - 0.5) * 3
      p.vy = 2.5 + Math.random() * 5.5
      p.vz = (Math.random() - 0.5) * 8
      p.life = 0.28 + Math.random() * 0.22
      p.maxLife = p.life
      p.mesh.visible = true
      p.mat.opacity = 1
    }
  }

  function emitSmoke(pos) {
    const p = smokePool[smokeCursor]
    smokeCursor = (smokeCursor + 1) % smokePool.length
    p.mesh.position.set(pos.x + (Math.random() - 0.5) * 1.4, pos.y + 0.25, pos.z + (Math.random() - 0.5) * 0.8)
    p.vx = (Math.random() - 0.5) * 1.2
    p.vy = 0.9 + Math.random() * 1.2
    p.vz = (Math.random() - 0.5) * 1.2
    p.life = 0.45 + Math.random() * 0.2
    p.maxLife = p.life
    p.mesh.scale.set(0.8, 0.8, 0.8)
    p.mesh.visible = true
    p.mat.opacity = 0.42
  }

  function updateParticles(dt) {
    for (const p of sparkPool) {
      if (p.life <= 0) continue
      p.life -= dt
      if (p.life <= 0) {
        p.mesh.visible = false
        continue
      }
      p.vy -= 18 * dt
      p.mesh.position.x += p.vx * dt
      p.mesh.position.y += p.vy * dt
      p.mesh.position.z += p.vz * dt
      p.mesh.rotation.y += 8 * dt
      p.mat.opacity = Math.max(0, p.life / p.maxLife)
    }
    for (const p of smokePool) {
      if (p.life <= 0) continue
      p.life -= dt
      if (p.life <= 0) {
        p.mesh.visible = false
        continue
      }
      p.mesh.position.x += p.vx * dt
      p.mesh.position.y += p.vy * dt
      p.mesh.position.z += p.vz * dt
      const s = 1 + (1 - p.life / p.maxLife) * 2.2
      p.mesh.scale.set(s, s, s)
      p.mat.opacity = Math.max(0, (p.life / p.maxLife) * 0.36)
    }
  }

  // ── 遊戲物理常數（40~45 秒單圈真實澳門街道節奏）──
  const MAX_SPEED = 2400
  const NITRO_MAX_SPEED = 3100
  const ACCEL = 1400
  const NITRO_ACCEL = 2500
  const BRAKE = -3800
  const DECEL = -850

  let roomState = null
  let standaloneSolo = false
  let serverOffsetMs = 0

  function getDriver() {
    const m = api.getMe && api.getMe()
    return (m && m.uid) ? m : { uid: 'solo_local', name: '你' }
  }

  function createSoloRoomState(trackId, laps) {
    const d = getDriver()
    return {
      status: 'lobby',
      trackId: trackId || 'macau',
      laps: laps || 2,
      round: 1,
      seed: 1001,
      hostUid: d.uid,
      countdownEndAt: 0,
      startedAt: 0,
      finishedAt: 0,
      players: {
        [d.uid]: { uid: d.uid, name: d.name, colorIdx: 0, totalZ: 0, x: 0, speed: 0, steer: 0, nitro: false, lap: 1, finished: false, finishMs: null },
      },
      finalStandings: [],
    }
  }

  function startSoloRace() {
    standaloneSolo = true
    const trackId = (roomState && roomState.trackId) || currentTrackId || 'macau'
    const laps = (roomState && roomState.laps) || 2
    const nextRound = ((roomState && roomState.round) || 0) + 1
    const d = getDriver()
    const now = Date.now()
    const next = createSoloRoomState(trackId, laps)
    next.round = nextRound
    next.seed = (now % 999983) + 17
    next.status = 'countdown'
    next.countdownEndAt = now + 3200
    next.startedAt = next.countdownEndAt
    next.players[d.uid].x = -0.32
    serverOffsetMs = 0
    applyRoomState(next, now)
  }

  function resetSoloLobby() {
    standaloneSolo = true
    const trackId = (roomState && roomState.trackId) || currentTrackId || 'macau'
    const laps = (roomState && roomState.laps) || 2
    const next = createSoloRoomState(trackId, laps)
    next.round = ((roomState && roomState.round) || 1)
    applyRoomState(next, Date.now())
  }

  function configSoloRoom(opts) {
    if (!roomState) roomState = createSoloRoomState('macau', 2)
    if (roomState.status !== 'lobby' && roomState.status !== 'finished') return
    if (opts.trackId) roomState.trackId = opts.trackId
    if (typeof opts.laps === 'number') roomState.laps = Math.max(1, Math.min(3, Math.floor(opts.laps)))
    applyRoomState(roomState, Date.now())
  }

  let aiCars = []
  const remoteCars = new Map()
  const keys = { left: false, right: false, up: false, down: false, nitro: false }
  let autoGas = true
  let camMode = 0

  const local = {
    totalZ: 0,
    x: 0,
    vx: 0,
    speed: 0,
    steer: 0,
    nitro: 65,
    nitroActive: false,
    lap: 1,
    lapStartMs: 0,
    bestLapMs: null,
    finished: false,
    finishMs: null,
    drafting: false,
    lastRound: -1,
    lastCountdownSec: -1,
    colorIdx: 0,
    gear: 1,
    rpm: 1500,
    roll: 0,
    pitch: 0,
    camShake: 0,
    hitCd: 0,
  }

  let playerCar = createCarMesh(0, null)
  scene.add(playerCar.root)
  const opponentMeshes = new Map()

  function syncPlayerCarColor(colorIdx) {
    if (playerCar.colorIdx === colorIdx) return
    scene.remove(playerCar.root)
    playerCar.dispose()
    playerCar = createCarMesh(colorIdx, null)
    scene.add(playerCar.root)
  }

  function clearOpponentMeshes() {
    for (const m of opponentMeshes.values()) {
      scene.remove(m.root)
      m.dispose()
    }
    opponentMeshes.clear()
  }

  // ── Web Audio GT3 引擎聲浪與碰撞音效 ──
  let engineOsc1 = null
  let engineOsc2 = null
  let engineGain = null
  function ensureEngineAudio() {
    if (!api.sfxOn()) return null
    const ctxAudio = api.getAudioCtx()
    if (!ctxAudio) return null
    if (ctxAudio.state === 'suspended') ctxAudio.resume().catch(() => {})
    if (!engineOsc1) {
      engineOsc1 = ctxAudio.createOscillator()
      engineOsc2 = ctxAudio.createOscillator()
      engineGain = ctxAudio.createGain()
      const filter = ctxAudio.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = 640
      engineOsc1.type = 'sawtooth'
      engineOsc2.type = 'triangle'
      engineOsc1.frequency.value = 72
      engineOsc2.frequency.value = 108
      engineGain.gain.value = 0.0001
      engineOsc1.connect(filter)
      engineOsc2.connect(filter)
      filter.connect(engineGain)
      engineGain.connect(ctxAudio.destination)
      engineOsc1.start()
      engineOsc2.start()
    }
    return ctxAudio
  }

  function updateEngineAudio(rpmRatio, nitro, active) {
    if (!api.sfxOn() || !active) {
      if (engineGain && api.getAudioCtx()) {
        engineGain.gain.setTargetAtTime(0.0001, api.getAudioCtx().currentTime, 0.08)
      }
      return
    }
    const ctxAudio = ensureEngineAudio()
    if (!ctxAudio || !engineOsc1 || !engineGain) return
    const now = ctxAudio.currentTime
    const f1 = 64 + rpmRatio * 195 + (nitro ? 38 : 0)
    engineOsc1.frequency.setTargetAtTime(f1, now, 0.04)
    engineOsc2.frequency.setTargetAtTime(f1 * 1.498, now, 0.04)
    engineGain.gain.setTargetAtTime(nitro ? 0.068 : 0.042, now, 0.05)
  }

  function playTone(freq, dur, type = 'sine', vol = 0.1) {
    if (!api.sfxOn()) return
    const ctxAudio = api.getAudioCtx()
    if (!ctxAudio) return
    try {
      const o = ctxAudio.createOscillator()
      const g = ctxAudio.createGain()
      o.type = type
      o.frequency.value = freq
      g.gain.setValueAtTime(vol, ctxAudio.currentTime)
      g.gain.exponentialRampToValueAtTime(0.001, ctxAudio.currentTime + dur)
      o.connect(g)
      g.connect(ctxAudio.destination)
      o.start()
      o.stop(ctxAudio.currentTime + dur)
    } catch {}
  }

  function triggerCollisionFx(intensity, dirSign) {
    local.camShake = Math.min(0.45, local.camShake + 0.14 + intensity * 0.25)
    if (hitFlashEl) {
      hitFlashEl.style.opacity = String(Math.min(0.85, 0.35 + intensity * 0.5))
      setTimeout(() => { if (hitFlashEl) hitFlashEl.style.opacity = '0' }, 95)
    }
    emitSparks(playerCar.root.position, dirSign, 14)
    playTone(110, 0.14, 'sawtooth', Math.min(0.18, 0.07 + intensity * 0.1))
    playTone(68, 0.18, 'square', 0.08)
  }

  // ── AI 陪跑車隊 ──
  function spawnAiPack(seed, humanCount, laps) {
    const aiCount = Math.max(1, 6 - humanCount)
    const list = []
    for (let i = 0; i < aiCount; i++) {
      const h = ((seed * (i + 3)) % 97) / 97
      const cIdx = (local.colorIdx + i + 1) % CAR_COLORS.length
      list.push({
        uid: 'ai_' + i,
        name: AI_NAMES[i % AI_NAMES.length],
        colorIdx: cIdx,
        totalZ: (i + 1) * 110,
        x: i % 2 === 0 ? -0.34 : 0.34,
        targetX: i % 2 === 0 ? -0.34 : 0.34,
        speed: 0,
        baseMax: MAX_SPEED * (0.76 + h * 0.17),
        steer: 0,
        nitro: false,
        finished: false,
        finishMs: null,
        totalGoalZ: (activeTrack ? activeTrack.trackLength : 92000) * laps,
        isAi: true,
      })
    }
    aiCars = list
  }

  function resetLocalForRound(race) {
    const me = getDriver()
    const myRec = race.players && race.players[me.uid]
    local.totalZ = 0
    local.x = myRec ? myRec.x : 0
    local.vx = 0
    local.speed = 0
    local.steer = 0
    local.nitro = 65
    local.nitroActive = false
    local.lap = 1
    local.lapStartMs = race.startedAt || Date.now()
    local.bestLapMs = null
    local.finished = false
    local.finishMs = null
    local.drafting = false
    local.lastRound = race.round
    local.lastCountdownSec = -1
    local.camShake = 0
    local.colorIdx = myRec ? myRec.colorIdx : 0
    syncPlayerCarColor(local.colorIdx)
    remoteCars.clear()
    clearOpponentMeshes()
    const humanCount = Object.keys(race.players || {}).length
    spawnAiPack(race.seed || 1001, humanCount, race.laps || 2)
  }

  function applyRoomState(race, serverNow) {
    if (!race) return
    if (serverNow) serverOffsetMs = serverNow - Date.now()
    const nextTrackId = race.trackId || 'macau'
    if (nextTrackId !== currentTrackId || !activeTrack) {
      currentTrackId = nextTrackId
      build3DTrack(currentTrackId)
    }
    const me = getDriver()
    if (race.round !== local.lastRound && (race.status === 'countdown' || race.status === 'racing')) {
      resetLocalForRound(race)
    }
    if (race.players && race.players[me.uid]) {
      local.colorIdx = race.players[me.uid].colorIdx
      syncPlayerCarColor(local.colorIdx)
    }
    const seen = new Set()
    for (const p of Object.values(race.players || {})) {
      if (p.uid === me.uid) continue
      seen.add(p.uid)
      const prev = remoteCars.get(p.uid)
      if (!prev) {
        remoteCars.set(p.uid, {
          uid: p.uid,
          name: p.name,
          colorIdx: p.colorIdx,
          totalZ: p.totalZ,
          x: p.x,
          targetZ: p.totalZ,
          targetX: p.x,
          speed: p.speed,
          steer: p.steer,
          nitro: p.nitro,
          finished: p.finished,
          finishMs: p.finishMs,
          isAi: false,
        })
      } else {
        prev.name = p.name
        prev.colorIdx = p.colorIdx
        prev.targetZ = p.totalZ
        prev.targetX = p.x
        prev.speed = p.speed
        prev.steer = p.steer
        prev.nitro = p.nitro
        prev.finished = p.finished
        prev.finishMs = p.finishMs
      }
    }
    for (const k of remoteCars.keys()) {
      if (!seen.has(k)) remoteCars.delete(k)
    }
    roomState = race
    renderRaceUI()
  }

  // ── UI 與大廳渲染 ──
  function formatMs(ms) {
    if (!ms || ms <= 0) return '00:00.000'
    const s = ms / 1000
    const m = Math.floor(s / 60)
    const sec = Math.floor(s % 60)
    const rem = Math.floor(ms % 1000)
    return String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0') + '.' + String(rem).padStart(3, '0')
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  }

  function renderRaceUI() {
    if (!roomState) return
    const me = getDriver()
    const players = Object.values(roomState.players || {})
    const joined = Boolean(roomState.players && roomState.players[me.uid])
    const theme = TRACK_THEMES[roomState.trackId] || TRACK_THEMES.macau

    const stEl = $('race-st')
    if (roomState.status === 'lobby') {
      stEl.textContent = theme.name + '・' + roomState.laps + ' 圈｜車隊 ' + players.length + '/6 人（1人即可開跑，自動補 AI GT3 車隊）'
    } else if (roomState.status === 'countdown') {
      stEl.textContent = '🚦 準備發車！紅燈全滅後全油門衝刺！'
    } else if (roomState.status === 'racing') {
      stEl.textContent = joined ? ('🏁 競速中！' + theme.name + '・方向鍵/觸控轉向，空白鍵/🔥 氮氣') : '👀 觀戰模式（等待本局結束即可加入）'
    } else {
      const allStandings = getAllRacersForStandings()
      const myRank = Math.max(1, allStandings.findIndex((r) => r.uid === me.uid) + 1)
      const winner = allStandings[0]
      if (joined && myRank > 1) {
        stEl.textContent = '🏁 本局完賽：第 ' + myRank + ' 名（冠軍：' + (winner ? winner.name : 'AI') + '）'
      } else {
        stEl.textContent = winner
          ? ('🏆 本局冠軍：' + winner.name + '（' + formatMs(winner.finishMs) + '）')
          : '🏁 賽事結束！'
      }
    }

    const joinBtn = $('race-join')
    joinBtn.textContent = joined ? '✅ 已加入車隊（點擊退出）' : '🙋 加入車隊'
    joinBtn.classList.toggle('pri', !joined)

    const startBtn = $('race-start')
    startBtn.textContent = roomState.status === 'lobby' ? '🏁 3-2-1 開跑！' : '🔄 再開一局'

    document.querySelectorAll('[data-rtrack]').forEach((b) => {
      b.classList.toggle('pri', b.dataset.rtrack === roomState.trackId)
    })
    document.querySelectorAll('[data-rlaps]').forEach((b) => {
      b.classList.toggle('pri', Number(b.dataset.rlaps) === Number(roomState.laps))
    })

    const rosterEl = $('race-roster')
    if (roomState.status === 'finished' && roomState.finalStandings && roomState.finalStandings.length) {
      const medals = ['🥇', '🥈', '🥉']
      rosterEl.innerHTML = roomState.finalStandings.map((s, i) => {
        const c = CAR_COLORS[s.colorIdx % CAR_COLORS.length]
        return '<span style="display:inline-flex;align-items:center;gap:4px;margin-right:8px">' +
          (medals[i] || (i + 1) + '.') +
          '<span style="width:10px;height:10px;border-radius:50%;background:' + c.hex + ';display:inline-block"></span>' +
          '<b>' + esc(s.name) + '</b> ' + (s.finished ? formatMs(s.finishMs) : Math.round(s.progress * 100) + '%') +
          '</span>'
      }).join('')
    } else if (players.length) {
      rosterEl.innerHTML = '參賽車手：' + players.map((p) => {
        const c = CAR_COLORS[p.colorIdx % CAR_COLORS.length]
        return '<span style="display:inline-flex;align-items:center;gap:3px;margin-right:8px">' +
          '<span style="width:10px;height:10px;border-radius:50%;background:' + c.hex + ';display:inline-block"></span>' +
          '<b>' + esc(p.name) + '</b></span>'
      }).join('')
    } else {
      rosterEl.textContent = '目前尚無車手，直接點「🏁 3-2-1 開跑！」即可單人開戰或揪團競速！'
    }
  }

  // ── 250ms 高頻多人同步 ──
  let syncBusy = false
  let lastSyncAt = 0
  async function syncTelemetry(force = false) {
    if (!roomState || !isTabActive() || standaloneSolo) return
    const active = roomState.status === 'countdown' || roomState.status === 'racing'
    if (!active && !force) return
    const now = Date.now()
    if (!force && (syncBusy || now - lastSyncAt < 250)) return
    const m = api.getMe && api.getMe()
    if (!m || !m.uid) return
    const joined = Boolean(roomState.players && roomState.players[m.uid])
    if (!joined && !force) return

    syncBusy = true
    lastSyncAt = now
    try {
      const res = await api.post('race/sync', {
        totalZ: Math.round(local.totalZ),
        x: Number(local.x.toFixed(3)),
        speed: Math.round(local.speed),
        steer: Number(local.steer.toFixed(2)),
        nitro: local.nitroActive,
        lap: local.lap,
        finished: local.finished,
        finishMs: local.finishMs,
      })
      if (res && res.race) applyRoomState(res.race, res.serverNow)
    } catch {} finally {
      syncBusy = false
    }
  }

  function isTabActive() {
    const p = $('p-race')
    return Boolean(p && p.classList.contains('active'))
  }

  function getAllRacersForStandings() {
    const me = getDriver()
    const list = []
    if (roomState && roomState.players && roomState.players[me.uid]) {
      list.push({
        uid: me.uid,
        name: me.name || '你',
        colorIdx: local.colorIdx,
        totalZ: local.totalZ,
        x: local.x,
        speed: local.speed,
        steer: local.steer,
        nitro: local.nitroActive,
        finished: local.finished,
        finishMs: local.finishMs,
        isMe: true,
      })
    }
    for (const r of remoteCars.values()) list.push({ ...r, isMe: false })
    for (const a of aiCars) list.push({ ...a, isMe: false })
    list.sort((a, b) => {
      if (a.finished && b.finished) return (a.finishMs || 1e9) - (b.finishMs || 1e9)
      if (a.finished) return -1
      if (b.finished) return 1
      return b.totalZ - a.totalZ
    })
    return list
  }

  // ── 物理更新（60fps）──
  function updatePhysics(dt) {
    if (!roomState || !activeTrack) return
    updateParticles(dt)
    if (local.hitCd > 0) local.hitCd -= dt
    if (local.camShake > 0) local.camShake = Math.max(0, local.camShake - dt * 1.4)

    const nowServer = Date.now() + serverOffsetMs
    const laps = roomState.laps || 2
    const totalGoalZ = activeTrack.trackLength * laps
    const me = getDriver()
    const isPlayer = Boolean(roomState.players && roomState.players[me.uid])

    if (roomState.status === 'countdown') {
      const rem = Math.ceil((roomState.countdownEndAt - nowServer) / 1000)
      const lit = Math.min(5, Math.max(0, 6 - rem * 2))
      startLights.forEach((m, i) => m.color.set(i < lit ? '#ef4444' : '#1e293b'))
      if (rem !== local.lastCountdownSec && rem >= 1 && rem <= 3) {
        local.lastCountdownSec = rem
        playTone(440, 0.12, 'square', 0.09)
      }
      if (nowServer >= roomState.countdownEndAt) {
        roomState.status = 'racing'
        local.lapStartMs = nowServer
        startLights.forEach((m) => m.color.set('#22c55e'))
        playTone(880, 0.28, 'sawtooth', 0.11)
        renderRaceUI()
      }
      updateEngineAudio(0.35 + Math.sin(nowServer * 0.025) * 0.1, false, isPlayer)
      return
    }

    if (roomState.status !== 'racing') {
      startLights.forEach((m) => m.color.set('#22c55e'))
      updateEngineAudio(0, false, false)
      local.lap = 1
      local.totalZ = (local.totalZ + 420 * dt) % activeTrack.trackLength
      local.speed = 650
      return
    }

    startLights.forEach((m) => m.color.set('#22c55e'))

    for (const r of remoteCars.values()) {
      r.targetZ += r.speed * dt * 0.85
      r.totalZ += (r.targetZ - r.totalZ) * Math.min(1, dt * 8)
      r.x += (r.targetX - r.x) * Math.min(1, dt * 8)
    }

    for (const ai of aiCars) {
      if (ai.finished) continue
      const accel = (ai.baseMax - ai.speed) * 1.15
      ai.speed = Math.max(550, Math.min(ai.baseMax, ai.speed + accel * dt))
      ai.totalZ += ai.speed * dt
      ai.x += (ai.targetX - ai.x) * dt * 1.6
      if (Math.random() < 0.012) ai.targetX = (Math.random() - 0.5) * 1.25
      if (ai.totalZ >= totalGoalZ) {
        ai.totalZ = totalGoalZ
        ai.finished = true
        ai.finishMs = Math.max(8000, nowServer - roomState.startedAt)
      }
    }

    if (isPlayer && !local.finished) {
      const steerInput = (keys.right ? 1 : 0) - (keys.left ? 1 : 0)
      local.steer += (steerInput - local.steer) * Math.min(1, dt * 11)

      const brake = keys.down
      const gas = !brake && (keys.up || autoGas)
      const wantNitro = keys.nitro && local.nitro > 4

      local.nitroActive = wantNitro && gas
      if (local.nitroActive) {
        local.nitro = Math.max(0, local.nitro - 26 * dt)
      } else {
        local.nitro = Math.min(100, local.nitro + (local.drafting ? 18 : 6.5) * dt)
      }

      const maxSpd = local.nitroActive ? NITRO_MAX_SPEED : MAX_SPEED
      if (brake) {
        local.speed += BRAKE * dt
      } else if (gas) {
        local.speed += (local.nitroActive ? NITRO_ACCEL : ACCEL) * dt
      } else {
        local.speed += DECEL * dt
      }

      local.drafting = false
      for (const other of [...aiCars, ...remoteCars.values()]) {
        const dz = other.totalZ - local.totalZ
        if (dz > 45 && dz < 460 && Math.abs(other.x - local.x) < 0.42) {
          local.drafting = true
          break
        }
      }
      if (local.drafting) local.speed += 380 * dt

      const spdRatio = local.speed / MAX_SPEED
      const u = (((local.totalZ % activeTrack.trackLength) + activeTrack.trackLength) % activeTrack.trackLength) / activeTrack.trackLength
      const cIdx = Math.floor(u * activeTrack.SAMPLES) % activeTrack.SAMPLES
      const sCurv = activeTrack.signedCurvatures[cIdx] || 0

      const centrifugal = sCurv * spdRatio * spdRatio * 1.95
      local.x += (local.steer * (0.42 + spdRatio * 1.1) * 1.85 + local.vx - centrifugal) * dt
      local.vx *= Math.pow(0.03, dt)

      if ((brake && local.speed > 750) || (Math.abs(local.steer) > 0.7 && spdRatio > 0.65)) {
        if (Math.random() < 0.45) emitSmoke(playerCar.root.position)
      }

      if (local.x < -0.84) {
        const impact = Math.min(1, (Math.abs(local.steer) + 0.3) * spdRatio)
        local.x = -0.84
        local.vx = 0.85 + impact * 0.9
        local.speed *= (0.86 - impact * 0.14)
        if (local.hitCd <= 0 && local.speed > 420) {
          local.hitCd = 0.22
          triggerCollisionFx(impact, 1)
        }
      } else if (local.x > 0.84) {
        const impact = Math.min(1, (Math.abs(local.steer) + 0.3) * spdRatio)
        local.x = 0.84
        local.vx = -(0.85 + impact * 0.9)
        local.speed *= (0.86 - impact * 0.14)
        if (local.hitCd <= 0 && local.speed > 420) {
          local.hitCd = 0.22
          triggerCollisionFx(impact, -1)
        }
      }

      for (const other of [...aiCars, ...remoteCars.values()]) {
        const dz = other.totalZ - local.totalZ
        const dx = local.x - other.x
        if (Math.abs(dz) < 110 && Math.abs(dx) < 0.34) {
          const pushDir = dx >= 0 ? 1 : -1
          local.x += pushDir * 0.12
          local.vx = pushDir * 1.15
          local.speed *= 0.92
          if (other.isAi) {
            other.x -= pushDir * 0.10
            other.speed *= 0.95
          }
          if (local.hitCd <= 0) {
            local.hitCd = 0.25
            triggerCollisionFx(0.6, pushDir)
          }
        }
      }

      local.speed = Math.max(0, Math.min(maxSpd, local.speed))
      local.totalZ += local.speed * dt

      const nextLap = Math.min(laps, Math.floor(local.totalZ / activeTrack.trackLength) + 1)
      if (nextLap > local.lap) {
        const lapDur = nowServer - local.lapStartMs
        if (lapDur > 3000 && (!local.bestLapMs || lapDur < local.bestLapMs)) {
          local.bestLapMs = lapDur
        }
        local.lapStartMs = nowServer
        local.lap = nextLap
      }

      const kmh = Math.round((local.speed / MAX_SPEED) * 248)
      const gearBounds = [0, 58, 98, 140, 182, 222, 262]
      let g = 1
      for (let i = 1; i <= 6; i++) {
        if (kmh >= gearBounds[i - 1]) g = i
      }
      local.gear = g
      const low = gearBounds[g - 1]
      const high = gearBounds[g]
      const ratio = Math.min(1, Math.max(0.24, (kmh - low) / Math.max(1, high - low)))
      local.rpm = Math.round(3200 + ratio * 5250)

      const targetRoll = -local.steer * spdRatio * 0.095
      const targetPitch = brake ? 0.042 : (local.nitroActive ? -0.032 : 0)
      local.roll += (targetRoll - local.roll) * Math.min(1, dt * 10)
      local.pitch += (targetPitch - local.pitch) * Math.min(1, dt * 10)

      updateEngineAudio(ratio, local.nitroActive, true)

      if (local.totalZ >= totalGoalZ) {
        local.totalZ = totalGoalZ
        local.finished = true
        local.finishMs = Math.max(8000, nowServer - roomState.startedAt)
        const lastLapDur = nowServer - local.lapStartMs
        if (lastLapDur > 3000 && (!local.bestLapMs || lastLapDur < local.bestLapMs)) {
          local.bestLapMs = lastLapDur
        }
        playTone(1046, 0.35, 'triangle', 0.14)
        if (standaloneSolo) {
          roomState.status = 'finished'
          roomState.finishedAt = nowServer
          roomState.finalStandings = getAllRacersForStandings().map((r, idx) => ({
            uid: r.uid,
            name: r.name,
            colorIdx: r.colorIdx,
            rank: idx + 1,
            finished: r.finished,
            finishMs: r.finishMs,
            progress: Math.min(1, r.totalZ / Math.max(1, totalGoalZ)),
          }))
          renderRaceUI()
        } else {
          void syncTelemetry(true)
        }
      }
    } else if (local.finished) {
      local.speed *= Math.pow(0.25, dt)
      local.totalZ += local.speed * dt
      updateEngineAudio(0.15, false, false)
    }
  }

  // ── 3D 物件位置更新與低機位追焦鏡頭 ──
  const UP = new THREE.Vector3(0, 1, 0)
  const camPosSmooth = new THREE.Vector3(0, 3, 8)
  const camLookSmooth = new THREE.Vector3(0, 1, 0)

  function placeCarOnTrack(carMesh, totalZ, xNorm, steer, speed, nitro, braking, roll, pitch, dt) {
    if (!activeTrack) return null
    const { curve, trackLength, halfW } = activeTrack
    const u = (((totalZ % trackLength) + trackLength) % trackLength) / trackLength
    const uAhead = (u + 0.008) % 1
    const p = curve.getPointAt(u)
    const pAhead = curve.getPointAt(uAhead)
    const tan = new THREE.Vector3().subVectors(pAhead, p).normalize()
    const right = new THREE.Vector3().crossVectors(tan, UP).normalize()

    const lat = xNorm * (halfW - 1.25)
    carMesh.root.position.set(p.x + right.x * lat, p.y, p.z + right.z * lat)

    const yawTarget = carMesh.root.position.clone().add(tan)
    carMesh.root.lookAt(yawTarget)
    carMesh.root.rotateY(Math.PI - steer * 0.15)

    carMesh.bodyTilt.rotation.z = roll
    carMesh.bodyTilt.rotation.x = pitch

    const wheelSpin = (speed / 500) * dt * 4.5
    for (const w of carMesh.wheels) w.rotation.x -= wheelSpin
    for (const fp of carMesh.frontPivots) fp.rotation.y = -steer * 0.40

    carMesh.rearMat.emissiveIntensity = braking ? 2.6 : 1.15
    carMesh.flameMat.opacity = nitro ? (0.68 + Math.random() * 0.32) : 0.0
    return { pos: carMesh.root.position, tan, right }
  }

  function renderFrame(dt) {
    if (!activeTrack) return

    const isBraking = keys.down && roomState && roomState.status === 'racing'
    const pTrans = placeCarOnTrack(
      playerCar,
      local.totalZ,
      local.x,
      local.steer,
      local.speed,
      local.nitroActive,
      isBraking,
      local.roll,
      local.pitch,
      dt
    )

    if (pTrans) {
      sunLight.position.set(pTrans.pos.x + 36, pTrans.pos.y + 68, pTrans.pos.z + 28)
      sunLight.target.position.copy(pTrans.pos)
    }

    const activeOpponents = new Set()
    for (const r of [...remoteCars.values(), ...aiCars]) {
      activeOpponents.add(r.uid)
      let mesh = opponentMeshes.get(r.uid)
      if (!mesh) {
        mesh = createCarMesh(r.colorIdx, r.name)
        opponentMeshes.set(r.uid, mesh)
        scene.add(mesh.root)
      }
      placeCarOnTrack(mesh, r.totalZ, r.x, r.steer || 0, r.speed || 0, Boolean(r.nitro), false, 0, 0, dt)
    }
    for (const [uid, mesh] of opponentMeshes.entries()) {
      if (!activeOpponents.has(uid)) {
        scene.remove(mesh.root)
        mesh.dispose()
        opponentMeshes.delete(uid)
      }
    }

    if (pTrans) {
      const spdRatio = Math.min(1, local.speed / MAX_SPEED)
      const targetFov = camMode === 2 ? 66 : (50 + spdRatio * 6 + (local.nitroActive ? 4 : 0))
      camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 7)
      camera.updateProjectionMatrix()

      const distBack = camMode === 0 ? 4.55 : camMode === 1 ? 7.6 : -0.35
      const heightUp = camMode === 0 ? 1.62 : camMode === 1 ? 2.75 : 1.28
      const lookAhead = camMode === 2 ? 22 : 10.5
      const lookHeight = camMode === 2 ? 1.15 : 0.86

      const desiredPos = pTrans.pos.clone()
        .addScaledVector(pTrans.tan, -distBack)
        .addScaledVector(pTrans.right, camMode === 2 ? 0 : -local.steer * 0.42)
        .add(new THREE.Vector3(0, heightUp, 0))

      if (local.camShake > 0 || (local.nitroActive && camMode !== 2)) {
        const amp = local.camShake > 0 ? local.camShake : 0.045
        desiredPos.x += (Math.random() - 0.5) * amp
        desiredPos.y += (Math.random() - 0.5) * amp * 0.8
      }
      const desiredLook = pTrans.pos.clone()
        .addScaledVector(pTrans.tan, lookAhead)
        .add(new THREE.Vector3(0, lookHeight, 0))

      const lerpFactor = camMode === 2 ? 1.0 : Math.min(1, dt * 26)
      camPosSmooth.lerp(desiredPos, lerpFactor)
      camLookSmooth.lerp(desiredLook, Math.min(1, dt * 30))
      camera.position.copy(camPosSmooth)
      camera.lookAt(camLookSmooth)
    }

    renderer.render(scene, camera)
    updateHudOverlay()
  }

  // ── HUD 數據更新 ──
  const rpmSegs = Array.from(document.querySelectorAll('#rh-rpm span'))
  const secSegs = Array.from(document.querySelectorAll('#rh-sec-bars span'))
  function updateHudOverlay() {
    if (!roomState || !activeTrack) return
    const nowServer = Date.now() + serverOffsetMs
    const laps = roomState.laps || 2
    const racers = getAllRacersForStandings()
    const me = getDriver()
    const myRank = Math.max(1, racers.findIndex((r) => r.uid === me.uid) + 1)

    $('rh-lap').textContent = 'LAP ' + String(local.lap).padStart(2, '0') + '/' + String(laps).padStart(2, '0')
    const u = (((local.totalZ % activeTrack.trackLength) + activeTrack.trackLength) % activeTrack.trackLength) / activeTrack.trackLength
    const sector = Math.min(5, Math.floor(u * 5) + 1)
    $('rh-sec').textContent = 'S' + sector + ' / 5'
    secSegs.forEach((sp, i) => {
      sp.className = i < sector - 1 ? 'done' : i === sector - 1 ? 'cur' : ''
    })

    const elapsed = roomState.status === 'racing'
      ? (local.finished ? local.finishMs : Math.max(0, nowServer - roomState.startedAt))
      : 0
    $('rh-time').textContent = formatMs(elapsed)
    const bestEl = $('rh-best')
    if (bestEl) bestEl.textContent = local.bestLapMs ? ('最佳 ' + formatMs(local.bestLapMs)) : '最佳 --:--'
    $('rh-pos').textContent = 'P' + myRank + ' / ' + racers.length
    $('rh-cond').textContent = activeTrack.theme.cond

    let nextC = activeTrack.corners[0]
    let bestDistU = 2
    for (const c of activeTrack.corners) {
      const du = (c.u - u + 1) % 1
      if (du < bestDistU) {
        bestDistU = du
        nextC = c
      }
    }
    const distM = Math.max(5, Math.round(bestDistU * 2200))
    $('rh-turn-ico').textContent = nextC.dir
    $('rh-turn-name').textContent = nextC.name
    $('rh-turn-dist').textContent = distM + ' m'
    const turnBox = $('rh-turn-box')
    turnBox.classList.toggle('warn', distM < 180 && nextC.sev >= 2)
    turnBox.classList.toggle('brake', distM < 95 && nextC.sev >= 2)

    const kmh = roomState.status === 'racing' ? Math.round((local.speed / MAX_SPEED) * 248) : 0
    $('rh-spd').textContent = String(kmh)
    $('rh-gear').textContent = roomState.status === 'racing' ? String(local.gear) : 'N'
    $('rh-rpm-num').textContent = (roomState.status === 'racing' ? local.rpm : 1200) + ' RPM'

    const litCount = roomState.status === 'racing'
      ? Math.round(((local.rpm - 2600) / 5900) * rpmSegs.length)
      : 2
    rpmSegs.forEach((sp, i) => {
      sp.className = ''
      if (i < litCount) sp.className = i < 8 ? 'g' : i < 11 ? 'y' : 'r'
    })

    const gasOn = !keys.down && (keys.up || autoGas) && roomState.status === 'racing'
    $('rh-thr').style.width = (gasOn ? 100 : 0) + '%'
    $('rh-brk').style.width = (keys.down && roomState.status === 'racing' ? 100 : 0) + '%'
    $('rh-nit').style.width = Math.round(local.nitro) + '%'
    $('rh-assist').textContent = local.drafting ? '⚡ 尾流吸氣中！' : 'ABS · TC · AT'

    updateMinimap(racers)

    if (roomState.status === 'countdown') {
      const rem = Math.max(1, Math.ceil((roomState.countdownEndAt - nowServer) / 1000))
      centerOverlay.classList.remove('hidden')
      centerTitle.innerHTML = '<span class="rh-cd-num" style="color:' + (rem === 1 ? '#22c55e' : '#facc15') + '">' + rem + '</span>'
      centerSub.textContent = '準備彈射起步！'
    } else if (roomState.status === 'lobby') {
      centerOverlay.classList.remove('hidden')
      centerTitle.textContent = activeTrack.theme.bannerText
      centerSub.textContent = '點擊畫面或下方「🏁 3-2-1 開跑！」立即發車'
    } else if (local.finished) {
      centerOverlay.classList.remove('hidden')
      centerTitle.textContent = '🏁 FINISH! 第 ' + myRank + ' 名'
      centerSub.textContent = formatMs(local.finishMs)
    } else {
      centerOverlay.classList.add('hidden')
    }
  }

  // ── 主迴圈 ──
  let lastTs = performance.now()
  function loop(ts) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000))
    lastTs = ts
    if (isTabActive()) {
      updatePhysics(dt)
      renderFrame(dt)
      void syncTelemetry(false)
    } else {
      updateEngineAudio(0, false, false)
    }
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)

  // ── 鍵盤、HUD 按鈕與觸控綁定 ──
  function setKey(k, v) { keys[k] = v }
  document.addEventListener('keydown', (e) => {
    if (!isTabActive()) return
    const tag = e.target && e.target.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { setKey('left', true); e.preventDefault() }
    else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { setKey('right', true); e.preventDefault() }
    else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') { setKey('up', true); e.preventDefault() }
    else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') { setKey('down', true); e.preventDefault() }
    else if (e.key === ' ' || e.key === 'Shift') { setKey('nitro', true); e.preventDefault() }
    else if (e.key === 'c' || e.key === 'C') { camMode = (camMode + 1) % 3 }
  })
  document.addEventListener('keyup', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') setKey('left', false)
    else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') setKey('right', false)
    else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') setKey('up', false)
    else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') setKey('down', false)
    else if (e.key === ' ' || e.key === 'Shift') setKey('nitro', false)
  })

  function bindHold(id, keyName) {
    const el = $(id)
    if (!el) return
    const on = (e) => { e.preventDefault(); setKey(keyName, true); el.classList.add('pri') }
    const off = (e) => { e.preventDefault(); setKey(keyName, false); el.classList.remove('pri') }
    el.addEventListener('pointerdown', on)
    el.addEventListener('pointerup', off)
    el.addEventListener('pointercancel', off)
    el.addEventListener('pointerleave', off)
  }
  bindHold('rc-left', 'left')
  bindHold('rc-right', 'right')
  bindHold('rc-nitro', 'nitro')
  bindHold('rc-brake', 'down')

  $('rh-cam-btn').onclick = (e) => {
    e.currentTarget.blur()
    camMode = (camMode + 1) % 3
    const names = ['低姿追焦', '廣角追焦', '引擎蓋視角']
    api.toast('視角：' + names[camMode])
  }
  $('rh-line-btn').onclick = (e) => {
    e.currentTarget.blur()
    showRacingLine = !showRacingLine
    if (racingLineMesh) racingLineMesh.visible = showRacingLine
    $('rh-line-btn').classList.toggle('on', showRacingLine)
  }
  $('rh-fs-btn').onclick = (e) => {
    e.currentTarget.blur()
    if (!document.fullscreenElement) stage.requestFullscreen?.().catch(() => {})
    else document.exitFullscreen?.().catch(() => {})
  }

  stage.addEventListener('click', (e) => {
    if (e.target && e.target.closest && e.target.closest('.rh-tr')) return
    if (roomState && roomState.status === 'lobby') $('race-start').click()
  })

  const autoGasBtn = $('rc-autogas')
  if (autoGasBtn) {
    autoGasBtn.onclick = (e) => {
      e.currentTarget.blur()
      autoGas = !autoGas
      autoGasBtn.textContent = autoGas ? '自動油門：開' : '自動油門：關'
      autoGasBtn.classList.toggle('pri', autoGas)
    }
  }

  $('race-join').onclick = async (e) => {
    e.currentTarget.blur()
    if (standaloneSolo) { api.toast('單機試玩模式已就緒，直接按開跑！'); return }
    const me = getDriver()
    const joined = Boolean(roomState && roomState.players && roomState.players[me.uid])
    const res = await api.post(joined ? 'race/leave' : 'race/join')
    if (!res || !res.ok) api.toast('目前為單機試玩模式（未驗簽）')
  }
  $('race-start').onclick = async (e) => {
    e.currentTarget.blur()
    const wantStart = !roomState || roomState.status === 'lobby' || roomState.status === 'finished'
    if (standaloneSolo) {
      if (wantStart) startSoloRace()
      else resetSoloLobby()
      return
    }
    const res = await api.post(wantStart ? 'race/start' : 'race/reset')
    if (!res || !res.ok) {
      if (wantStart) startSoloRace()
      else resetSoloLobby()
    }
  }
  $('race-reset').onclick = async (e) => {
    e.currentTarget.blur()
    if (standaloneSolo) { resetSoloLobby(); return }
    const res = await api.post('race/reset')
    if (!res || !res.ok) resetSoloLobby()
  }
  $('race-share').onclick = (e) => {
    e.currentTarget.blur()
    if (standaloneSolo) { api.toast('單機試玩模式無法發送到群聊'); return }
    api.post('race/share').then((d) => api.toast(d.ok ? '已公佈賽車戰報到群！' : '公佈失敗'))
  }

  document.querySelectorAll('[data-rtrack]').forEach((b) => {
    b.onclick = async (e) => {
      e.currentTarget.blur()
      const tid = b.dataset.rtrack
      if (standaloneSolo) { configSoloRoom({ trackId: tid }); return }
      const res = await api.post('race/config', { trackId: tid })
      if (!res || !res.ok) configSoloRoom({ trackId: tid })
    }
  })
  document.querySelectorAll('[data-rlaps]').forEach((b) => {
    b.onclick = async (e) => {
      e.currentTarget.blur()
      const laps = Number(b.dataset.rlaps)
      if (standaloneSolo) { configSoloRoom({ laps }); return }
      const res = await api.post('race/config', { laps })
      if (!res || !res.ok) configSoloRoom({ laps })
    }
  })

  build3DTrack('macau')

  window.__RACE_ON_STATE__ = (st) => {
    if (st && st.race) {
      standaloneSolo = false
      applyRoomState(st.race, st.serverNow)
    }
  }
  const initial = api.getState()
  if (initial && initial.race) {
    standaloneSolo = false
    applyRoomState(initial.race, initial.serverNow)
  } else {
    standaloneSolo = true
    applyRoomState(createSoloRoomState('macau', 2), Date.now())
  }
})()
`
