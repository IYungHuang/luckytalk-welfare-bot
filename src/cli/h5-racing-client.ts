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
    THREE = await import('/api/arcade/assets/three.module.js?v=1')
    if (centerSub) centerSub.textContent = '正在建置 3D 賽道與材質…'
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
    macau_pro: 488,
    sunset_pro: 485,
    tokyo_pro: 492,
    alpine_pro: 510,
  }
  const venueOf = (id) => String(id || 'macau').replace(/_pro$/, '')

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
      cond: '晴天 · 微風落葉',
      roadWidth: 11.4,
      worldScale: 1.75,
      skyTop: '#1b5aa0',
      skyBot: '#7db5e6',
      fogColor: '#bfd4e8',
      fogNear: 180,
      fogFar: 640,
      fogDensity: 0.0011,
      sunColor: '#fff5e0',
      sunInt: 2.42,
      hemiSky: '#c7e2fb',
      hemiGnd: '#2b323d',
      hemiInt: 1.06,
      night: false,
      weather: 'dry', // dry | dynamic | wet（LIGHT-WX；預設乾燥）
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
      fogDensity: 0.0011,
      sunColor: '#ffbe7b',
      sunInt: 2.32,
      hemiSky: '#f472b6',
      hemiGnd: '#1e293b',
      hemiInt: 0.97,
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
      cond: '夜間微雨 · 路面濕度 65%',
      roadWidth: 13.6,
      worldScale: 1.70,
      skyTop: '#030712',
      skyBot: '#172038',
      fogColor: '#090e1c',
      fogNear: 150,
      fogFar: 560,
      fogDensity: 0.0014,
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
      cond: '落雪 · 高山髮夾彎',
      roadWidth: 12.4,
      worldScale: 1.65,
      skyTop: '#0369a1',
      skyBot: '#bae6fd',
      fogColor: '#cde8f6',
      fogNear: 170,
      fogFar: 620,
      fogDensity: 0.0010,
      sunColor: '#fffbeb',
      sunInt: 2.36,
      hemiSky: '#bae6fd',
      hemiGnd: '#334155',
      hemiInt: 1.03,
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

  // ── 畫質三段（高／中／節能）＋跨重載保存與低 FPS 自動降級 ──
  const QUALITY_KEY = 'race.quality'
  const QUALITY_AUTO_KEY = 'race.quality.auto'
  const QUALITY_LEVELS = ['high', 'medium', 'low']
  const QUALITY_CFG = {
    high: { label: '高', dpr: 2, msaa: 4, bloomLevels: 5, shadowSize: 2048, particleBudget: 1, weather: true, wetLens: true },
    medium: { label: '中', dpr: 1.5, msaa: 2, bloomLevels: 3, shadowSize: 1024, particleBudget: 0.6, weather: true, wetLens: true },
    // 節能保留輕量天氣粒子（雨絲/雪花/落葉只是 LineSegments+Points），只關掉逐像素濕鏡片
    low: { label: '節能', dpr: 1, msaa: 0, bloomLevels: 0, surface: false, shadows: false, shadowSize: 512, particleBudget: 0.25, weather: true, wetLens: false },
  }
  const isMobileLike = Boolean(
    (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || window.innerWidth <= 768
  )
  let quality = isMobileLike ? 'medium' : 'high'
  try {
    // 自動降級另存並於 7 天後失效：弱機不必每次開啟都重卡一遍，也不會因一次卡頓永久鎖低畫質
    const auto = JSON.parse(localStorage.getItem(QUALITY_AUTO_KEY) || 'null')
    const autoQ = auto && Date.now() - auto.at < 7 * 86400000 ? auto.q : null
    const savedQ = autoQ || localStorage.getItem(QUALITY_KEY)
    if (savedQ && QUALITY_CFG[savedQ]) quality = savedQ
  } catch {}
  let qualityCfg = QUALITY_CFG[quality]
  let raceWeatherReady = false

  // ── WebGL Renderer 與場景初始化 ──
  let renderer
  try {
    renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: quality !== 'low', powerPreference: 'high-performance' })
  } catch (err) {
    if (centerOverlay && centerTitle && centerSub) {
      centerOverlay.classList.remove('hidden')
      centerTitle.textContent = '⚠️ 3D 引擎無法啟用'
      centerSub.textContent = '請確認瀏覽器支援硬體加速'
    }
    return
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, qualityCfg.dpr))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.toneMapping = THREE.NoToneMapping
  renderer.toneMappingExposure = 1.0
  renderer.outputColorSpace = THREE.SRGBColorSpace

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.08, 1600)
  camera.layers.enable(1) // 車手名牌層

  // ── 零相依 HDR Half-Float MSAA + 5 層 Mip 金字塔 Bloom + 鏡頭雨滴 + ACES Filmic 後處理 ──
  function createHdrLensPipeline() {
    const clipCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    const quadGeo = new THREE.PlaneGeometry(2, 2)
    function fullScreen(frag, uniforms) {
      return new THREE.Mesh(
        quadGeo,
        new THREE.ShaderMaterial({
          uniforms,
          vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
          fragmentShader: frag,
          depthTest: false,
          depthWrite: false,
        })
      )
    }
    const isWebGL2 = renderer.capabilities && renderer.capabilities.isWebGL2
    const targetType = isWebGL2 ? THREE.HalfFloatType : THREE.UnsignedByteType
    const sampleCount = isWebGL2 ? Math.min(qualityCfg.msaa || 0, renderer.capabilities.maxSamples || 0) : 0
    let frame
    try {
      frame = new THREE.WebGLRenderTarget(1, 1, { type: targetType, depthBuffer: true, samples: sampleCount })
    } catch {
      frame = new THREE.WebGLRenderTarget(1, 1, { type: THREE.UnsignedByteType, depthBuffer: true, samples: 0 })
    }
    const pyramid = []
    for (let i = 0; i < 5; i++) {
      pyramid.push(new THREE.WebGLRenderTarget(1, 1, { type: frame.texture.type, depthBuffer: false }))
    }

    const blurFrag = [
      'varying vec2 vUv;',
      'uniform sampler2D source;',
      'uniform vec2 size;',
      'uniform float cut;',
      'void main() {',
      '  vec2 d = 0.84 / max(size, vec2(1.0));',
      '  vec3 c = texture2D(source, vUv + d).rgb + texture2D(source, vUv - d).rgb +',
      '           texture2D(source, vUv + vec2(d.x, -d.y)).rgb + texture2D(source, vUv + vec2(-d.x, d.y)).rgb;',
      '  c = min(c * 0.25, vec3(14.0));',
      '  float power = max(max(c.r, c.g), c.b);',
      '  c *= mix(1.0, smoothstep(0.92, 2.5, power), cut);',
      '  gl_FragColor = vec4(c, 1.0);',
      '}',
    ].join('\n')

    const finalFrag = [
      'varying vec2 vUv;',
      'uniform sampler2D frame, tight, broad, halo;',
      'uniform float uTime, uExposure, uWet, uSpeed, uCockpit, uMistLit, uWiperAngle, uWiperPhase, uWiperOmega, uWiperHold, uSpray, uBloom;',
      'uniform vec2 uSize;',
      'uniform mat3 uGlassF, uGlassL, uGlassR;',
      'float hash(vec2 p) {',
      '  vec3 p3 = fract(p.xyx * 0.1031);',
      '  p3 += dot(p3, p3.yzx + 33.33);',
      '  return fract((p3.x + p3.y) * p3.z);',
      '}',
      'vec3 grade(vec3 c) {',
      '  c = max(vec3(0.0), c);',
      '  vec3 fitted = (c * (2.51 * c + 0.055)) / (c * (2.43 * c + 0.59) + 0.165);',
      '  return pow(clamp(fitted, 0.0, 1.0), vec3(0.4545));',
      '}',
      'vec4 bead(vec2 uv, float scale, float rate, float threshold) {',
      '  vec2 grid = uv * scale;',
      '  vec2 id = floor(grid);',
      '  float seed = hash(id + 41.3);',
      '  float t = uTime * (0.17 + 0.22 * seed) * rate + seed * 71.0;',
      '  float age = fract(t);',
      '  float choice = hash(id + floor(t) * 0.153);',
      '  float strength = smoothstep(threshold, threshold + 0.16, choice + uWet * 0.22);',
      '  strength *= smoothstep(0.0, 0.05, age) * (1.0 - smoothstep(0.53, 1.0, age));',
      '  vec2 st = fract(grid) - 0.5;',
      '  st.x += (seed - 0.5) * 0.68 + 0.011 * sin(12.0 * age + seed * 10.0);',
      '  float slip = smoothstep(0.26, 0.98, age) * (0.063 + 0.63 * seed);',
      '  float yOff = slip * (0.61 + 0.39 * choice) - 0.32 + 0.476 * hash(id + 6.9);',
      '  st.y += yOff;',
      '  strength *= 1.0 - smoothstep(0.29, 0.48, abs(st.y - yOff));',
      '  float radius = 0.027 + 0.092 * hash(id + floor(t) + 9.0);',
      '  vec2 local = st / vec2(radius, radius * (1.08 + slip * 0.91));',
      '  local.x *= 1.0 + 0.172 * clamp(local.y, -1.0, 1.0);',
      '  float r = length(local);',
      '  float body = (1.0 - smoothstep(0.32, 1.17, r)) * strength;',
      '  float sparkle = exp(-23.0 * dot(local + vec2(0.21, 0.56), local + vec2(0.21, 0.56))) * strength;',
      '  return vec4(local * body * 0.032, body, sparkle);',
      '}',
      // 玻璃上的水珠：p 為玻璃平面座標（公尺），since＝距上次刮過的秒數；回傳 法線xy、覆蓋、亮點
      'vec4 glassDrops(vec2 p, float cell, float density, float rate, float since, vec2 flow) {',
      '  vec2 g = p / cell;',
      '  vec2 id = floor(g);',
      '  float a = hash(id + 41.3), b = hash(id + 7.7);',
      '  float hz = rate * (0.6 + 0.8 * a);',
      '  float t = uTime * hz + b * 37.0;',
      '  float n = floor(t), age = t - n;',
      '  float c = hash(id + n * 0.371 + 3.0), e = hash(id * 1.7 + n * 0.913);',
      '  float live = step(1.0 - density, c) * step(age / hz, since);',
      '  if (live < 0.5) return vec4(0.0);',
      '  float rad = cell * (0.13 + 0.20 * e * e) * smoothstep(0.0, 0.03, age) * (1.0 - smoothstep(0.82, 1.0, age));',
      '  vec2 q = (fract(g) - 0.5 - (vec2(b, c) - 0.5) * 0.42) * cell - flow * cell * 0.22 * age * age;',
      '  vec2 fd = normalize(flow);',
      '  q -= fd * dot(q, fd) * min(0.55, 0.62 * uSpeed * (0.35 + age));',
      '  float ang = atan(q.y, q.x);',
      '  q /= max(rad * (1.0 + 0.13 * sin(ang * 2.0 + a * 20.0) + 0.07 * sin(ang * 3.0 + b * 30.0)), 1e-5);',
      '  float d = length(q);',
      '  float body = 1.0 - smoothstep(0.80, 1.05, d);',
      '  vec2 hl = q - vec2(-0.30, 0.42);',
      '  return vec4(q * body, body, exp(-dot(hl, hl) * 16.0) * body);',
      '}',
      // 雨點砸在玻璃上：約 0.15 秒內向外炸開的碎冠與飛濺水珠，車速越快越密、越順著風拉長
      'vec4 glassHits(vec2 p, float cell, float hz, float density, float since, vec2 wind) {',
      '  vec2 g = p / cell;',
      '  vec2 id = floor(g);',
      '  float a = hash(id + 23.1), b = hash(id + 61.7);',
      '  float f = hz * (0.75 + 0.5 * a);',
      '  float t = uTime * f + b * 19.0;',
      '  float n = floor(t), sec = (t - n) / f;',
      '  float c = hash(id + n * 0.517 + 5.0), e = hash(id * 1.3 + n * 0.291);',
      '  if (c > density || sec > 0.20 || sec > since) return vec4(0.0);',
      '  float k = sec / 0.20;',
      '  vec2 q = (fract(g) - 0.5 - (vec2(e, hash(id + n * 0.77)) - 0.5) * 0.44) * cell;',
      '  vec2 wd = normalize(wind);',
      '  q -= wd * k * 0.010 * uSpeed;',
      '  float al = dot(q, wd);',
      '  q -= wd * al * (0.15 + 0.55 * uSpeed * k);',
      '  float d = length(q), ang = atan(q.y, q.x);',
      '  float size = cell * (0.16 + 0.22 * e);',
      '  float r = size * (0.18 + 0.82 * pow(k, 0.45));',
      '  float sc = (ang / 6.28318 + 0.5) * 13.0, si = floor(sc), sf = smoothstep(0.0, 1.0, fract(sc));',
      '  vec2 sk = id * 0.37 + n * 0.213;',
      '  float jag = mix(hash(sk + mod(si, 13.0) * 1.71), hash(sk + mod(si + 1.0, 13.0) * 1.71), sf);',
      '  jag *= jag;',
      '  float r2 = r * (0.55 + 0.75 * jag);',
      '  float crown = exp(-pow((d - r2) / (size * 0.13), 2.0)) * (0.10 + 0.90 * jag);',
      '  float core = (1.0 - smoothstep(size * 0.10, size * 0.34, d)) * (1.0 - smoothstep(0.0, 0.45, k));',
      '  float fly = smoothstep(0.45, 0.8, jag) * exp(-pow((d - r * 1.5) / (size * 0.12), 2.0));',
      '  float m = clamp(crown + core + fly, 0.0, 1.0) * (1.0 - smoothstep(0.35, 1.0, k));',
      '  return vec4(q / max(d, 1e-5) * m * 0.9, m * 0.85, m * (0.35 + 0.65 * (1.0 - k)));',
      '}',
      // 被風推著走的水痕：前端水珠＋後方細尾
      'vec4 glassRuns(vec2 p, float since, float dirY) {',
      '  float w = 0.052;',
      '  float col = floor(p.x / w);',
      '  float a = hash(vec2(col, 5.1)), b = hash(vec2(col, 9.4));',
      '  float span = 0.9;',
      '  float y = dirY * p.y + 0.45;',
      '  float t = uTime * (0.14 + 0.20 * a + (0.75 + 0.65 * b) * uSpeed) + b * 7.0;',
      '  float head = fract(t) * span;',
      '  float x = p.x - (col + 0.5) * w - (b - 0.5) * w * 0.5 - 0.0045 * sin(y * 34.0 + a * 20.0) - 0.002 * sin(y * 91.0);',
      '  float back = head - y;',
      '  float wid = 0.0021 * (1.0 - smoothstep(0.0, 0.24, back)) + 0.0004;',
      '  float tail = step(0.0, back) * (1.0 - smoothstep(0.10, 0.26, back)) * (1.0 - smoothstep(wid * 0.5, wid * 1.2, abs(x)));',
      '  vec2 q = vec2(x, (y - head) * 0.72) / 0.0042;',
      '  float body = 1.0 - smoothstep(0.75, 1.1, length(q));',
      '  float on = step(0.45, hash(vec2(col, floor(t)))) * smoothstep(0.35, 1.1, since);',
      '  vec2 hl = q - vec2(-0.3, 0.4);',
      '  return vec4(q * body + vec2(x / wid, 0.0) * tail * 0.55, max(body, tail * 0.75), exp(-dot(hl, hl) * 14.0) * body) * on;',
      '}',
      'vec3 soft(sampler2D img, vec2 uv, float r) {',
      '  vec2 d = r / max(uSize, vec2(1.0));',
      '  return (texture2D(img, uv).rgb * 4.0 + texture2D(img, uv + d).rgb + texture2D(img, uv - d).rgb +',
      '    texture2D(img, uv + d * vec2(-1.0, 1.0)).rgb + texture2D(img, uv + d * vec2(1.0, -1.0)).rgb) * 0.125;',
      '}',
      'float edgeLuma(vec3 c) {',
      '  float y = dot(c, vec3(0.25, 0.61, 0.14));',
      '  return sqrt(y / (y + 0.24));',
      '}',
      'vec3 resolveEdges(vec2 uv) {',
      '  vec2 d = 0.72 / max(uSize, vec2(1.0));',
      '  vec3 c = texture2D(frame, uv).rgb;',
      '  float m = edgeLuma(c);',
      '  float a = edgeLuma(texture2D(frame, uv - d).rgb);',
      '  float b = edgeLuma(texture2D(frame, uv + vec2(d.x, -d.y)).rgb);',
      '  float e = edgeLuma(texture2D(frame, uv + vec2(-d.x, d.y)).rgb);',
      '  float f = edgeLuma(texture2D(frame, uv + d).rgb);',
      '  float low = min(m, min(min(a, b), min(e, f)));',
      '  float high = max(m, max(max(a, b), max(e, f)));',
      '  float width = high - low;',
      '  if (width < max(0.049, 0.146 * high)) return c;',
      '  vec2 edge = vec2((e + f) - (a + b), (a + e) - (b + f));',
      '  float norm = max(abs(edge.x), abs(edge.y)) + 0.013;',
      '  vec2 offset = edge / (norm * max(uSize, vec2(1.0)));',
      '  vec3 mid = 0.5 * (texture2D(frame, uv + 0.535 * offset).rgb + texture2D(frame, uv - 0.535 * offset).rgb);',
      '  vec3 far = 0.5 * mid + 0.25 * (texture2D(frame, uv + 1.57 * offset).rgb + texture2D(frame, uv - 1.57 * offset).rgb);',
      '  float l = edgeLuma(far);',
      '  vec3 filtered = (l < low || l > high) ? mid : far;',
      '  return mix(c, filtered, 0.71 * smoothstep(0.055, 0.24, width));',
      '}',
      'void main() {',
      '  vec2 v = vUv * 2.0 - 1.0;',
      '  vec2 uv = vUv;',
      '  vec4 wet = vec4(0.0);',
      '  float glass = 0.0, gleam = 0.0, wetBlur = 0.0, mist = 0.0;',
      '  if (uCockpit > 0.5) {',
      '    // alpha 為玻璃標記：玻璃面片經深度測試寫入 0，車內物件維持 1，因此水珠只會出現在窗外畫面',
      '    glass = clamp(1.0 - texture2D(frame, vUv).a, 0.0, 1.0);',
      '    if (glass > 0.02) {',
      '      vec3 gF = uGlassF * vec3(v, 1.0);',
      '      vec2 p = gF.xy / gF.z;',
      '      bool front = gF.z > 0.0 && abs(p.x) < 0.575 && abs(p.y) < 0.33;',
      '      float since = 30.0, arcSoft = 0.0;',
      '      vec2 flow = vec2(p.x * 0.9, 1.0) * (0.25 + uSpeed * 1.6);',
      '      if (front) {',
      '        vec2 dP = p - vec2(-0.08, -0.31);',
      '        float rP = length(dP);',
      '        float angP = atan(dP.x, dP.y);',
      '        float inArc = step(0.135, rP) * step(rP, 0.505) * step(abs(angP), 0.92);',
      '        arcSoft = smoothstep(0.135, 0.185, rP) * (1.0 - smoothstep(0.455, 0.505, rP)) * (1.0 - smoothstep(0.80, 0.92, abs(angP)));',
      '        if (inArc > 0.5 && uWet > 0.02) {',
      '          float p0 = asin(clamp(angP / 0.92, -0.999, 0.999));',
      '          float d1 = mod(uWiperPhase - p0, 6.2831853);',
      '          float d2 = mod(uWiperPhase - (3.14159265 - p0), 6.2831853);',
      '          float dm = min(d1, d2);',
      '          since = dm / max(uWiperOmega, 0.001) + (dm > mod(uWiperPhase - 4.7123890, 6.2831853) ? uWiperHold : 0.0);',
      '          // 膠條刮過後留下的極細水膜弧線，約 0.3 秒內蒸散',
      '          wetBlur += (1.0 - smoothstep(0.02, 0.30, since)) * (0.35 + 0.65 * hash(vec2(floor(rP * 420.0), 3.0))) * 0.55;',
      '        }',
      '      } else {',
      '        vec3 gS = (v.x < 0.0 ? uGlassL : uGlassR) * vec3(v, 1.0);',
      '        p = gS.xy / gS.z;',
      '        flow = vec2(v.x < 0.0 ? -1.0 : 1.0, -0.25) * (0.3 + uSpeed * 2.2);',
      '      }',
      '      // 乾燥時也看得到的薄塵與雨刷弧痕',
      '      float dust = hash(floor(p * 900.0)) * 0.5 + 0.5 * hash(floor(p * 260.0) + 9.0);',
      '      gleam = smoothstep(0.80, 1.0, dust) * 0.010 * glass;',
      '      if (uWet > 0.02) {',
      '        float rate = 0.22 + 0.40 * uWet + 0.30 * uSpray + 0.55 * uSpeed;',
      '        vec4 d = glassDrops(p, 0.034, 0.16 + 0.34 * uWet, rate, since, flow);',
      '        vec4 d2 = glassDrops(p + 3.17, 0.017, 0.24 + 0.42 * uWet, rate * 1.2, since, flow);',
      '        vec4 d3 = glassDrops(p + 7.91, 0.0085, 0.26 + 0.36 * uWet, rate * 1.5, since, flow * 0.3);',
      '        d = d.z > 0.04 ? d : (d2.z > 0.04 ? d2 : d3);',
      '        vec4 r = front ? glassRuns(p, since, 1.0) : glassRuns(p.yx, since, v.x < 0.0 ? -1.0 : 1.0).yxzw;',
      '        if (r.z > d.z) d = r;',
      '        if (uSpeed > 0.25 && front) { vec4 r2 = glassRuns(p * 1.7 + 4.3, since, 1.0) * smoothstep(0.25, 0.7, uSpeed); if (r2.z > d.z) d = r2; }',
      '        float hz = 1.7 + 1.5 * uSpeed + 0.9 * uSpray, hd = 0.30 + 0.34 * uWet + 0.20 * uSpeed;',
      '        vec4 h1 = glassHits(p + 1.3, 0.072, hz, hd, since, flow), h2 = glassHits(p + 5.9, 0.041, hz * 1.35, hd, since, flow);',
      '        h1 = h1.z > h2.z ? h1 : h2;',
      '        if (h1.z > 0.02) d = vec4(mix(d.xy, h1.xy, h1.z), max(d.z, h1.z), max(d.w, h1.w * 0.7));',
      '        // 撞擊瞬間的白色碎水，以及越久沒刷越厚的霧白水膜（雨刷經過才有明顯的「刷開」對比）',
      '        mist = h1.w * h1.z * (0.45 + 0.40 * uSpeed) + (0.05 + 0.09 * uSpeed + 0.09 * uSpray) * uWet * mix(0.75, smoothstep(0.10, 1.0, since), arcSoft);',
      '        if (front) {',
      '          // 膠條前緣推著一道水脊，越外圈越厚；行程末端把水甩出扇形外緣',
      '          vec2 dB = p - vec2(-0.08, -0.31);',
      '          float rB = length(dB), dir = cos(uWiperPhase) >= 0.0 ? 1.0 : -1.0;',
      '          float lead = (atan(dB.x, dB.y) - uWiperAngle) * dir * rB;',
      '          d *= mix(1.0, smoothstep(0.010, 0.034, abs(lead)), 1.0 - smoothstep(0.515, 0.53, rB));',
      '          float along = smoothstep(0.13, 0.20, rB) * (1.0 - smoothstep(0.495, 0.515, rB));',
      '          float speedK = abs(cos(uWiperPhase));',
      '          float rag = 0.8 + 0.2 * sin(rB * 60.0 + uTime * 21.0) * sin(rB * 23.0 - uTime * 13.0);',
      '          float wide = (0.006 + 0.014 * rB) * (0.5 + 0.5 * speedK) * (0.7 + 0.5 * rag);',
      '          float ridge = along * smoothstep(0.006, 0.009, lead) * (1.0 - smoothstep(0.008 + wide * 0.4, 0.008 + wide, lead));',
      '          vec2 fg = vec2(lead, rB - uTime * 0.6) * vec2(95.0, 70.0), fi = floor(fg);',
      '          float fs = hash(fi + floor(uTime * 12.0));',
      '          vec2 fq = fract(fg) - 0.5 - (vec2(hash(fi + 3.3), hash(fi + 8.1)) - 0.5) * 0.5;',
      '          float fling = step(0.62, fs) * (1.0 - smoothstep(0.08, 0.10 + 0.22 * fs, length(fq * vec2(1.5, 0.8)))) * smoothstep(0.495, 0.505, rB) * (1.0 - smoothstep(0.52, 0.585, rB)) * smoothstep(-0.07, 0.0, lead) * (1.0 - smoothstep(0.02, 0.06, lead)) * speedK;',
      '          float push = max(ridge * rag, fling * 0.8);',
      '          mist = max(mist * mix(1.0, smoothstep(0.004, 0.016, abs(lead)), 1.0 - smoothstep(0.505, 0.525, rB)), push * (0.30 + 0.35 * uSpeed));',
      '        }',
      '        wet = d * glass;',
      '        wetBlur = (wetBlur + 0.22 * smoothstep(0.3, 2.0, since)) * glass * uWet;',
      '        // 水珠是凸透鏡：裡面看到的是上下左右顛倒的遠景',
      '        uv = vUv - d.xy * vec2(uSize.y / max(uSize.x, 1.0), 1.0) * 0.052 * glass;',
      '        if (texture2D(frame, uv).a > 0.5) uv = vUv;',
      '        if (front) {',
      '          // 折射取樣點若落在雨刷上就不折射，避免雨刷出現缺口與殘影',
      '          vec3 gR = uGlassF * vec3(uv * 2.0 - 1.0, 1.0);',
      '          vec2 dR = gR.xy / gR.z - vec2(-0.08, -0.31);',
      '          if (abs(atan(dR.x, dR.y) - uWiperAngle) * length(dR) < 0.030 && length(dR) < 0.53) uv = vUv;',
      '        }',
      '        mist *= glass;',
      '      }',
      '    }',
      '  } else if (uWet > 0.02) {',
      '    float aspect = uSize.x / max(uSize.y, 1.0);',
      '    vec2 lens = vUv * vec2(aspect, 1.0);',
      '    float impRate = 1.0 + uSpeed * 0.80 + uSpray * 0.90;',
      '    wet = bead(lens + 12.0, 6.8, impRate, 0.77) + bead(lens, 17.0, impRate * 1.40, 0.84) * 0.62;',
      '    // 雨點打擊擴散水環折射擾動（中庸雨勢比例）',
      '    vec2 sg = lens * 12.5;',
      '    vec2 sid = floor(sg);',
      '    float sSeed = hash(sid + 81.7);',
      '    float sAge = fract(uTime * (1.1 + sSeed * 1.2 + uSpeed * 0.9) + sSeed * 37.0);',
      '    vec2 sSt = fract(sg) - 0.5 + (vec2(hash(sid + 2.1), hash(sid + 5.3)) - 0.5) * 0.4;',
      '    float sD = length(sSt);',
      '    float rRing = mix(0.045, 0.34, pow(clamp(sAge / 0.25, 0.0, 1.0), 0.55));',
      '    float ringMask = exp(-pow((sD - rRing) / 0.038, 2.0)) * (1.0 - smoothstep(0.15, 0.31, sAge));',
      '    wet.xy += normalize(sSt + 0.001) * ringMask * 0.020;',
      '    wet.w += ringMask * 0.28;',
      '      wet *= uWet * (0.25 + 0.75 * smoothstep(0.12, 0.82, dot(v, v)));',
      '    uv = vUv - wet.xy * vec2(uSize.y / max(uSize.x, 1.0), 1.0);',
      '  }',
      '  vec3 col = resolveEdges(uv);',
      '  if (uCockpit > 0.5) {',
      '    if (glass > 0.02) {',
      '      vec3 ambient = soft(broad, vec2(vUv.x, min(0.98, vUv.y + 0.18)), 6.0);',
      '      if (wetBlur > 0.01) col = mix(col, soft(frame, uv, 2.6), min(0.8, wetBlur * 1.6));',
      '      float rim = smoothstep(0.35, 1.0, length(wet.xy));',
      '      col = mix(col, soft(frame, uv, 1.6), wet.z * 0.6) * (1.0 - 0.30 * rim * wet.z);',
      '      col += (ambient * 1.5 + 0.05) * wet.w * 0.85 + ambient * (gleam + wetBlur * 0.05);',
      '      col = mix(col, max(col * 1.05, vec3(0.86, 0.94, 1.0) * uMistLit + ambient), clamp(mist, 0.0, 0.8));',
      '    }',
      '  } else if (wet.z > 0.001) {',
      '    col = mix(col, soft(frame, uv, 3.2), min(0.84, wet.z * 1.55));',
      '    col = col * (1.0 - 0.12 * wet.z) + vec3(0.10, 0.14, 0.19) * wet.w;',
      '  }',
      '  if (uBloom > 0.01) col += (soft(tight, uv, 3.5) * 0.14 + soft(broad, uv, 11.0) * 0.22 + soft(halo, uv, 26.0) * 0.26) * uBloom;',
      '  col *= uExposure * (1.0 - (0.14 + uSpeed * 0.08) * dot(v, v));',
      '  vec3 c = grade(col);',
      '  c += (hash(gl_FragCoord.xy + fract(uTime) * 173.0) - 0.5) * 0.014;',
      '  gl_FragColor = vec4(c, 1.0);',
      '}',
    ].join('\n')

    const bloom = fullScreen(blurFrag, {
      source: { value: null },
      size: { value: new THREE.Vector2(1, 1) },
      cut: { value: 0 },
    })
    const final = fullScreen(finalFrag, {
      frame: { value: frame.texture },
      tight: { value: pyramid[1].texture },
      broad: { value: pyramid[3].texture },
      halo: { value: pyramid[4].texture },
      uTime: { value: 0 },
      uExposure: { value: 1.06 },
      uWet: { value: 0 },
      uSpeed: { value: 0 },
      uCockpit: { value: 0 },
      uMistLit: { value: 0.5 },
      uWiperAngle: { value: -0.82 },
      uWiperPhase: { value: 0 },
      uWiperOmega: { value: 9.0 },
      uWiperHold: { value: 0 },
      uSpray: { value: 0 },
      uBloom: { value: 1 },
      uGlassF: { value: new THREE.Matrix3() },
      uGlassL: { value: new THREE.Matrix3() },
      uGlassR: { value: new THREE.Matrix3() },
      uSize: { value: new THREE.Vector2(1, 1) },
    })

    // LIGHT-WX：自動曝光測光（1x1 RT 取 HDR frame 低處 40 點的對數亮度均值，非同步回讀，不卡 GPU）
    const lumaRT = new THREE.WebGLRenderTarget(1, 1, { type: THREE.UnsignedByteType, depthBuffer: false })
    const lumaQuad = fullScreen(
      [
        'varying vec2 vUv;',
        'uniform sampler2D frame;',
        'void main() {',
        '  float s = 0.0;',
        '  for (int j = 0; j < 5; j++) {',
        '    for (int i = 0; i < 8; i++) {',
        '      vec2 uv = vec2(0.10 + 0.80 * (float(i) + 0.5) / 8.0, 0.07 + 0.50 * (float(j) + 0.5) / 5.0);',
        '      s += log2(max(dot(texture2D(frame, uv).rgb, vec3(0.25, 0.61, 0.14)), 0.002));',
        '    }',
        '  }',
        '  gl_FragColor = vec4(clamp((s / 40.0 + 10.0) / 14.0, 0.0, 1.0), 0.0, 0.0, 1.0);',
        '}',
      ].join('\n'),
      { frame: { value: frame.texture } }
    )
    const lumaBuf = new Uint8Array(4)
    let lumaBusy = false, lumaDead = false, lumaLast = 0, lumaVal = 0
    function lumaPoll(nowMs) {
      if (lumaBusy || lumaDead || nowMs - lumaLast < 220) return
      lumaBusy = true
      lumaLast = nowMs
      renderer.setRenderTarget(lumaRT)
      renderer.render(lumaQuad, clipCam)
      renderer.setRenderTarget(null)
      try {
        renderer.readRenderTargetPixelsAsync(lumaRT, 0, 0, 1, 1, lumaBuf).then(
          (b) => { lumaVal = Math.pow(2, (b[0] / 255) * 14 - 10); lumaBusy = false },
          () => { lumaDead = true; lumaBusy = false }
        )
      } catch {
        lumaDead = true
        lumaBusy = false
      }
    }

    return {
      lumaOn: false,
      wiperHold: final.material.uniforms.uWiperHold, // 間歇刷的停留秒數
      mistLit: final.material.uniforms.uMistLit, // 玻璃上白水霧的受光亮度，隨場景日夜設定
      glass: [final.material.uniforms.uGlassF.value, final.material.uniforms.uGlassL.value, final.material.uniforms.uGlassR.value],
      setExposure(v) { final.material.uniforms.uExposure.value = v },
      takeLuma() { const v = lumaVal; lumaVal = 0; return v },
      setQuality(cfg) {
        const maxS = isWebGL2 ? Math.min(4, renderer.capabilities.maxSamples || 0) : 0
        const wanted = Math.max(0, Math.min(maxS, cfg.msaa || 0))
        if (frame.samples !== wanted) {
          frame.dispose()
          frame.samples = wanted
        }
      },
      resize(w, h) {
        final.material.uniforms.uSize.value.set(w, h)
        frame.setSize(w, h)
        let pw = w, ph = h
        for (const dest of pyramid) {
          pw = Math.max(1, Math.round(pw * 0.5))
          ph = Math.max(1, Math.round(ph * 0.5))
          dest.setSize(pw, ph)
        }
      },
      // program 變體取決於當下的 render target，必須綁定 HDR frame 才會編到實際使用的版本
      compile(sc, cam) {
        renderer.setRenderTarget(frame)
        renderer.compile(sc, cam)
        renderer.setRenderTarget(null)
      },
      render(sc, cam, timeSec, wetAmt, spdRatio, isCockpit = false, wiperAng = -0.82, wiperPhase = 0, wiperOmega = 9.0, sprayAmt = 0) {
        renderer.setRenderTarget(frame)
        renderer.render(sc, cam)
        const u = bloom.material.uniforms
        const levels = Math.max(0, Math.min(pyramid.length, qualityCfg.bloomLevels || 0))
        if (levels > 0) {
          let from = frame
          for (let i = 0; i < levels; i++) {
            const dest = pyramid[i]
            u.size.value.set(from.width, from.height)
            u.cut.value = i === 0 ? 1 : 0
            u.source.value = from.texture
            renderer.setRenderTarget(dest)
            renderer.render(bloom, clipCam)
            from = dest
          }
        }
        const fu = final.material.uniforms
        fu.tight.value = levels > 0 ? pyramid[Math.min(1, levels - 1)].texture : frame.texture
        fu.broad.value = levels > 0 ? pyramid[Math.min(3, levels - 1)].texture : frame.texture
        fu.halo.value = levels > 0 ? pyramid[levels - 1].texture : frame.texture
        fu.uBloom.value = levels > 0 ? 1.0 : 0.0
        fu.uTime.value = timeSec
        fu.uWet.value = wetAmt
        fu.uSpeed.value = spdRatio
        fu.uCockpit.value = isCockpit ? 1.0 : 0.0
        fu.uWiperAngle.value = wiperAng
        fu.uWiperPhase.value = wiperPhase
        fu.uWiperOmega.value = wiperOmega
        fu.uSpray.value = sprayAmt
        renderer.setRenderTarget(null)
        renderer.render(final, clipCam)
        if (this.lumaOn) lumaPoll(performance.now())
      },
    }
  }
  const hdrPipeline = createHdrLensPipeline()

  // ── 逐場地環境光照：以該場地實際的天空＋地面算成預濾波環境圖，反射與間接光才對得上現場 ──
  let envTarget = null
  function bakeSkyEnvironment(skyMat, trackId, night) {
    const envScene = new THREE.Scene()
    const own = []
    const add = (geo, mat, y = 0) => {
      const m = new THREE.Mesh(geo, mat)
      m.position.y = y
      envScene.add(m)
      own.push(geo)
      return m
    }
    const flat = (r, g, b, side = THREE.FrontSide) => {
      const m = new THREE.MeshBasicMaterial({ side })
      m.color.setRGB(r, g, b)
      own.push(m)
      return m
    }
    add(new THREE.SphereGeometry(40, 32, 20), skyMat)
    const ground = { macau: [0.085, 0.09, 0.1], sunset: [0.12, 0.085, 0.075], tokyo: [0.012, 0.016, 0.028], alpine: [0.3, 0.33, 0.37] }[trackId]
    add(new THREE.CircleGeometry(39, 40), flat(...ground), -1.1).rotation.x = -Math.PI / 2
    // 地平線附近的護欄／樹木／建築暗帶，給車身側面一道清楚的明暗交界
    const belt = { macau: [0.1, 0.12, 0.11], sunset: [0.13, 0.06, 0.06], tokyo: [0.02, 0.026, 0.05], alpine: [0.2, 0.24, 0.27] }[trackId]
    add(new THREE.CylinderGeometry(30, 30, 4.2, 40, 1, true), flat(...belt, THREE.BackSide), 0.6)
    if (night) {
      const cyan = flat(0.5, 4.2, 7.0, THREE.DoubleSide), pink = flat(7.0, 0.7, 3.6, THREE.DoubleSide), warm = flat(1.9, 1.4, 0.75, THREE.DoubleSide)
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2
        const m = add(new THREE.PlaneGeometry(i % 3 === 2 ? 3.2 : 11, i % 3 === 2 ? 5.5 : 0.55), [cyan, pink, warm][i % 3], i % 3 === 2 ? 7 : 1.6 + (i % 2) * 5.5)
        m.position.x = Math.cos(a) * 27
        m.position.z = Math.sin(a) * 27
        m.lookAt(0, m.position.y, 0)
      }
    }
    const pmrem = new THREE.PMREMGenerator(renderer)
    const prev = envTarget
    envTarget = pmrem.fromScene(envScene, night ? 0.06 : 0.01, 0.1, 100)
    scene.environment = envTarget.texture
    pmrem.dispose()
    if (prev) prev.dispose()
    for (const o of own) o.dispose()
  }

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

  const sparkLight = new THREE.PointLight('#ff9e2c', 0, 18)
  scene.add(sparkLight)

  // ════════ LIGHT-WX BEGIN：澳門時間推移・雲影・動態天候・空氣透視 ════════
  // 單一狀態物件 wx、單一更新函式 wxFrame；所有材質（含自訂 shader、水、天空）一律由 wxApply
  // 自同一狀態複製，不各自演算，因此不會漂移。時間與天候只由賽事時鐘決定（多人一致）。
  const wxU = {
    uWxCloud: { value: new THREE.Vector4(0, 0, 0, 0.0034) }, // xy 風移偏移(m)、z 雲影濃度、w 空間頻率
    uWxWet: { value: 0 }, // 路面／地表濕度 0..1
    uWxLine: { value: 0 }, // 乾燥racing line強度 0..1
    uWxRain: { value: 0 }, // 降雨強度 0..1
    uWxAir: { value: new THREE.Vector4(0, 8, 0.012, 0) }, // x 空氣透視強度、y 基準高度、z 高度衰減
    uWxSunW: { value: new THREE.Vector3(0, 1, 0) },
    uWxWarm: { value: new THREE.Color('#ffd0a0') },
    uWxCool: { value: new THREE.Color('#9fb8d8') },
  }
  const WX_NOISE_GLSL = [
    'uniform vec4 uWxCloud;',
    'float wxH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
    'float wxN(vec2 p) {',
    '  vec2 i = floor(p), f = fract(p);',
    '  f = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(wxH(i), wxH(i + vec2(1.0, 0.0)), f.x), mix(wxH(i + vec2(0.0, 1.0)), wxH(i + vec2(1.0, 1.0)), f.x), f.y);',
    '}',
    '// 世界座標雲影：三層噪聲，只乘進直射陽光',
    'float wxCloudAt(vec3 w) {',
    '  if (uWxCloud.z < 0.002) return 1.0;',
    '  vec2 p = (w.xz + uWxCloud.xy) * uWxCloud.w;',
    '  float n = wxN(p) * 0.60 + wxN(p * 2.37 + 7.1) * 0.28 + wxN(p * 5.3 + 3.3) * 0.12;',
    '  return 1.0 - uWxCloud.z * smoothstep(0.46, 0.66, n);',
    '}',
  ].join('\n')
  const WX_AIR_GLSL = [
    'uniform vec4 uWxAir;',
    'uniform vec3 uWxSunW, uWxWarm, uWxCool;',
    '// 空氣透視：低處霧較濃（遠景塔樓頂與山稜浮出霧層）、背陽面偏冷、朝陽面偏暖',
    'vec3 wxAerial(vec3 col, vec3 fogCol, float f, vec3 wp) {',
    '  if (uWxAir.x < 0.002) return mix(col, fogCol, clamp(f, 0.0, 1.0));',
    '  vec3 vd = normalize(wp - cameraPosition);',
    '  float hz = exp(-max(wp.y - uWxAir.y, 0.0) * uWxAir.z);',
    '  float ff = clamp(f * mix(1.0, 0.52 + 0.92 * hz, uWxAir.x), 0.0, 1.0);',
    '  float sc = pow(max(dot(vd, uWxSunW), 0.0), 3.0);',
    '  vec3 fc = mix(mix(fogCol, uWxCool, 0.5 * (1.0 - sc)), uWxWarm, sc * 0.8);',
    '  return mix(col, mix(fogCol, fc, uWxAir.x), ff);',
    '}',
  ].join('\n')
  // 全域 chunk 補丁（必須早於任何材質編譯）：標準材質的直射光乘雲影、霧改走 wxAerial
  {
    const SC = THREE.ShaderChunk
    const pars0 = SC.lights_pars_begin
    const fb0 = SC.lights_fragment_begin
    const fogP0 = SC.fog_pars_fragment
    const fogF0 = SC.fog_fragment
    if (
      pars0.indexOf('getDirectionalLightInfo') >= 0 &&
      fb0.indexOf('getDirectionalLightInfo( directionalLight, directLight );') >= 0 &&
      fogF0.indexOf('gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );') >= 0
    ) {
      SC.lights_pars_begin =
        pars0 + '\n' + WX_NOISE_GLSL + '\nfloat wxCloudShade(vec3 viewPos) { return wxCloudAt(cameraPosition + viewPos * mat3(viewMatrix)); }'
      SC.lights_fragment_begin = fb0.replace(
        'getDirectionalLightInfo( directionalLight, directLight );',
        'getDirectionalLightInfo( directionalLight, directLight );\n\t\tdirectLight.color *= wxCloudShade( geometryPosition );'
      )
      SC.fog_pars_vertex = SC.fog_pars_vertex.replace('varying float vFogDepth;', 'varying float vFogDepth;\n\tvarying vec3 vWxFogV;')
      SC.fog_vertex = SC.fog_vertex.replace('vFogDepth = - mvPosition.z;', 'vFogDepth = - mvPosition.z;\n\tvWxFogV = mvPosition.xyz;')
      SC.fog_pars_fragment = fogP0.replace('varying float vFogDepth;', 'varying float vFogDepth;\n\tvarying vec3 vWxFogV;\n' + WX_AIR_GLSL)
      SC.fog_fragment = fogF0.replace(
        'gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );',
        'gl_FragColor.rgb = wxAerial( gl_FragColor.rgb, fogColor, fogFactor, cameraPosition + vWxFogV * mat3( viewMatrix ) );'
      )
      // 標準材質預設把共享 uniform 掛上（自帶 onBeforeCompile 的材質另行呼叫 wxAttach）
      THREE.Material.prototype.onBeforeCompile = function (sh) {
        if (sh && sh.uniforms) Object.assign(sh.uniforms, wxU)
      }
    }
  }
  function wxAttach(sh) {
    Object.assign(sh.uniforms, wxU)
  }

  // 時間推移關鍵影格：p=0 與原 macau 主題完全相同，之後走向黃金時刻
  const WX_LAP_SEC = 60 // 以每圈約 60 秒估算整場時長（3 圈 ≈ 3 分鐘 ≙ 遊戲內 25 分鐘）
  const WX_CLOCK0 = 16 * 60 + 30 // 遊戲內起始 16:30
  const WX_CLOCK_SPAN = 25
  const WX_KEYS = [
    { p: 0, el: 25.0, az: 30, sun: '#fff5e0', sunInt: 2.42, hemi: '#c7e2fb', gnd: '#2b323d', hemiInt: 1.06, fog: '#bfd4e8', dens: 0.0011, top: '#1b5aa0', bot: '#7db5e6', exp: 1.06, dusk: 0 },
    { p: 0.5, el: 18.0, az: 44, sun: '#ffe0b0', sunInt: 2.34, hemi: '#dfe0e6', gnd: '#35322f', hemiInt: 1.02, fog: '#d2cdc6', dens: 0.00122, top: '#235ba0', bot: '#bcc3cf', exp: 1.05, dusk: 0.4 },
    { p: 1, el: 11.0, az: 60, sun: '#ffa862', sunInt: 2.28, hemi: '#f2cba8', gnd: '#3b3030', hemiInt: 0.97, fog: '#e2b595', dens: 0.00135, top: '#2a4a86', bot: '#f2a670', exp: 1.0, dusk: 1 },
  ]
  for (const k of WX_KEYS) for (const n of ['sun', 'hemi', 'gnd', 'fog', 'top', 'bot']) k[n + 'C'] = new THREE.Color(k[n])
  const WX_GREY = { fog: new THREE.Color('#9aa5ae'), top: new THREE.Color('#5d6a78'), bot: new THREE.Color('#a8b0b8'), hemi: new THREE.Color('#aeb8c2'), sun: new THREE.Color('#e9e6e0') }
  const WX_CURVES = {
    rain: [[0, 0], [0.22, 0], [0.34, 0.45], [0.46, 0.7], [0.58, 0.62], [0.68, 0.2], [0.74, 0]],
    wet: [[0, 0], [0.22, 0], [0.34, 0.5], [0.46, 0.92], [0.6, 1], [0.72, 0.95], [0.86, 0.78], [1, 0.5]],
    cover: [[0, 0.28], [0.15, 0.34], [0.3, 0.75], [0.42, 0.95], [0.6, 0.9], [0.72, 0.55], [0.86, 0.35], [1, 0.3]],
  }
  function wxCurve(keys, f) {
    if (f <= keys[0][0]) return keys[0][1]
    for (let i = 1; i < keys.length; i++) {
      if (f <= keys[i][0]) {
        const a = keys[i - 1], b = keys[i], t = (f - a[0]) / (b[0] - a[0])
        return a[1] + (b[1] - a[1]) * (t * t * (3 - 2 * t))
      }
    }
    return keys[keys.length - 1][1]
  }
  const wx = {
    on: false,
    mode: 'dry', // dry | dynamic | wet
    userMode: false,
    todForce: null,
    p: 0,
    clockMin: WX_CLOCK0,
    wet: 0, rain: 0, cover: 0.28, line: 0, overcast: 0, sunVis: 1,
    sunDir: new THREE.Vector3(0.45, 0.42, -0.78).normalize(),
    az: 30,
    sunC: new THREE.Color(), sunLit: new THREE.Color(), hemiC: new THREE.Color(), gndC: new THREE.Color(),
    fogC: new THREE.Color(), topC: new THREE.Color(), botC: new THREE.Color(), skyFillC: new THREE.Color(),
    warmC: new THREE.Color(), coolC: new THREE.Color(),
    sunInt: 2.42, hemiInt: 1.06, sunIntEff: 2.42, hemiIntEff: 1.06, dens: 0.0011, exposure: 1.06, dusk: 0,
    auto: 1, autoRef: 0, lumaS: 0,
    targets: [], sharedSunDir: null, skyMat: null, puddles: [], roadW: 11.4, usableW: 4.45,
    env: { job: null, lastP: 0, lastOver: 0, lastAt: 0, azBake: 30, pmrem: null, doneOnce: false },
    resetDone: true,
    log: [],
    glass: false,
  }
  const _wxA = new THREE.Color()
  const _wxB = new THREE.Color()
  function wxLerpKey(name, out, i, t) {
    out.copy(WX_KEYS[i][name + 'C']).lerp(WX_KEYS[i + 1][name + 'C'], t)
    return out
  }
  function wxClockP() {
    if (wx.todForce !== null) return wx.todForce
    const rs = roomState
    if (!rs || !(rs.status === 'racing' || rs.status === 'finished' || rs.status === 'countdown')) return 0
    const t0 = rs.startedAt || rs.countdownEndAt
    if (!t0) return 0
    return Math.max(0, Math.min(1, (Date.now() + serverOffsetMs - t0) / 1000 / ((rs.laps || 3) * WX_LAP_SEC)))
  }
  // 真實走線：由中心線曲率推出「外—內—外」的橫向偏移（lat 與 local.x 同單位，±0.6 以內），
  // 路面 shader（頂點屬性 aWxLine）與 gripMul 共用同一份資料
  function wxRacingLine(curve, N, usableW, roadW) {
    const yaw = new Float32Array(N)
    for (let i = 0; i < N; i++) { const t = curve.getTangentAt(i / N); yaw[i] = Math.atan2(t.x, t.z) }
    const kap = new Float32Array(N)
    for (let i = 0; i < N; i++) {
      let d = yaw[(i + 3) % N] - yaw[(i - 3 + N) % N]
      while (d > Math.PI) d -= Math.PI * 2
      while (d < -Math.PI) d += Math.PI * 2
      kap[i] = -d // 與 lutKappa 同號：正值＝向右（right 向量）轉
    }
    const blur = (src, r) => {
      const o = new Float32Array(N)
      for (let i = 0; i < N; i++) { let a = 0, w = 0; for (let j = -r * 2; j <= r * 2; j++) { const g = Math.exp(-(j * j) / (2 * r * r)); a += src[(i + j + N * 4) % N] * g; w += g } o[i] = a / w }
      return o
    }
    const kn0 = blur(kap, 4), kw0 = blur(kap, 14)
    const sorted = Array.from(kn0, Math.abs).sort((x, y) => x - y)
    const ks = Math.max(1e-4, sorted[Math.floor(N * 0.93)])
    const lat = new Float32Array(N + 1)
    for (let i = 0; i < N; i++) {
      const kn = Math.max(-1, Math.min(1, kn0[i] / ks))
      const kwA = Math.max(-1, Math.min(1, (kw0[(i + 11) % N] / ks) * 1.4))
      const kwB = Math.max(-1, Math.min(1, (kw0[(i - 11 + N) % N] / ks) * 1.4))
      lat[i] = Math.max(-0.6, Math.min(0.6, 0.58 * kn - 0.4 * (kwA + kwB) * 0.5 * (1 - Math.abs(kn))))
    }
    lat[N] = lat[0]
    wx.lineLat = lat
    wx.usableW = usableW
    wx.roadW = roadW
    // 每條邊 2 個頂點：路寬比例偏移
    const attr = new Float32Array((N + 1) * 2)
    for (let i = 0; i <= N; i++) attr[i * 2] = attr[i * 2 + 1] = (lat[i] * usableW) / roadW
    return attr
  }
  function wxLineLatAt(u) {
    const L = wx.lineLat
    if (!L) return 0
    const N = L.length - 1, f = (((u % 1) + 1) % 1) * N, i = Math.floor(f), t = f - i
    return L[i] + (L[(i + 1) % (N + 1)] - L[i]) * t
  }
  // 乾燥帶強度 0..1：與 shader 同式（兩道胎痕＋較寬的柔邊）
  function wxLineMask(u, lat) {
    const d = ((lat - wxLineLatAt(u)) * wx.usableW) / wx.roadW
    const g1 = Math.exp(-Math.pow((Math.abs(d) - 0.075) / 0.04, 2))
    return Math.min(1, g1 + Math.exp(-Math.pow(d / 0.17, 2)) * 0.8)
  }
  const weather = {
    // 目前整體濕度 0..1（乾燥預設為 0）
    wetness: () => (wx.on ? wx.wet : 0),
    rainAmount: () => (wx.on ? wx.rain : 0),
    // 抓地係數：u 為圈內進度 0..1，lateralNorm 同 local.x。racing line 先乾、窪地最滑；乾燥時恆為 1
    gripMul(u, lateralNorm) {
      if (!wx.on || wx.wet < 0.01) return 1
      // 全濕 0.75；乾燥中 racing line 上升到約 0.93、線外約 0.80
      const lw = wx.wet * (1 - 0.75 * wx.line * wxLineMask(u, lateralNorm))
      let g = 1 - 0.25 * lw
      for (const pd of wx.puddles) {
        let du = Math.abs(u - pd.u)
        if (du > 0.5) du = 1 - du
        const dl = Math.abs(lateralNorm - pd.lat)
        if (du < pd.halfU && dl < pd.halfLat) {
          const depth = Math.max(0, Math.min(1, (wx.wet - pd.th) * 3))
          g -= 0.22 * depth * Math.sqrt((1 - du / pd.halfU) * (1 - dl / pd.halfLat))
        }
      }
      return Math.max(0.5, g)
    },
    // 測試用：dry | dynamic | wet；null 回到主題預設
    setMode(m) {
      if (m === null || m === undefined) { wx.userMode = false; return }
      if (m === 'dry' || m === 'dynamic' || m === 'wet') { wx.mode = m; wx.userMode = true }
    },
    // 測試用：下一幀強制重烘焙環境圖
    rebake() { wx.env.lastAt = -1e9; wx.env.lastP = -1 },
    // 測試用：固定時間進度 0..1（null 回到賽事時鐘）
    setTime(p) {
      wx.todForce = p === null || p === undefined ? null : Math.max(0, Math.min(1, p))
    },
    state: () => wx,
  }
  window.raceWeather = weather

  // 賽道建置後的單行掛鉤：登錄所有自訂 shader 的顏色 uniform，建立窪地積水
  function wxOnBuild(trackId, theme, group, skySunDir, curve, samplePts, SAMPLES, halfW, worldLength) {
    wx.on = trackId === 'macau'
    wx.targets = []
    wx.puddles = []
    wx.skyMat = null
    wx.sharedSunDir = skySunDir
    wx.env.job = null
    wx.env.lastP = 0
    wx.env.lastOver = 0
    wx.env.lastAt = performance.now()
    wx.env.azBake = 30
    wx.auto = 1
    wx.autoRef = 0
    wx.resetDone = false
    if (!wx.on) return
    if (!wx.userMode) {
      let q = ''
      try { q = new URLSearchParams(location.search).get('wx') || '' } catch {}
      wx.mode = q === 'dynamic' || q === 'wet' || q === 'dry' ? q : theme.weather || 'dry'
    }
    wx.roadW = theme.roadWidth
    wx.usableW = Math.max(2.6, halfW - 1.25)
    const seen = new Set()
    group.traverse((o) => {
      const m = o.material
      if (!m || !m.isShaderMaterial || seen.has(m)) return
      seen.add(m)
      const u = m.uniforms
      const isSky = Boolean(u.uTop)
      const add = (name, key) => { if (u[name] && u[name].value && u[name].value.isColor) wx.targets.push([u[name].value, key]) }
      add('uSunCol', isSky ? 'sunC' : 'sunLit')
      add('uSkyCol', 'skyFillC')
      add('uFog', 'fogC')
      add('uTop', 'topC')
      add('uBot', 'botC')
      add('uSkyTop', 'topC')
      add('uSkyBot', 'botC')
      if (isSky) wx.skyMat = m
    })
    wxBuildPuddles(group, curve, samplePts, SAMPLES, halfW, worldLength)
    // 預跑一次完整重烘焙：編譯 cube 面 program、PMREM 轉換 program，並配置備用目標
    try {
      if (!wx.env.pmrem) wx.env.pmrem = new THREE.PMREMGenerator(renderer)
      wxEnvPrepare()
    } catch {}
  }
  // 窪地積水：取路面高程的局部低點，濕度越高越早出現（與 gripMul 同一份清單）
  function wxBuildPuddles(group, curve, samplePts, N, halfW, worldLength) {
    const ys = samplePts.map((p) => p.y)
    const cands = []
    for (let i = 0; i < N; i++) {
      let lo = true, hi = -1e9
      for (let d = -14; d <= 14; d++) if (ys[(i + d + N) % N] < ys[i]) { lo = false; break }
      if (!lo) continue
      for (let d = -60; d <= 60; d++) hi = Math.max(hi, ys[(i + d + N) % N])
      cands.push({ i, score: hi - ys[i] })
    }
    cands.sort((a, b) => b.score - a.score)
    const picks = []
    const far = (i) => picks.every((q) => Math.min(Math.abs(q - i), N - Math.abs(q - i)) >= 36)
    for (const c of cands) if (picks.length < 9 && far(c.i)) picks.push(c.i)
    // 地形太平時補上等距點，確保一圈有足夠窪地
    for (let k = 0; picks.length < 7 && k < 24; k++) {
      const i = Math.round(((k * 0.381966 + 0.07) % 1) * N) % N
      if (far(i)) picks.push(i)
    }
    const maskTex = getPuddleMaskTex()
    const UP = new THREE.Vector3(0, 1, 0)
    const usableW = Math.max(2.6, halfW - 1.25)
    const sides = [-0.52, 0.08, 0.5, -0.12, 0.44, -0.46, 0.2, -0.3, 0.38]
    picks.forEach((i, k) => {
      const u = i / N
      const halfU = 11 / worldLength
      const lat = sides[k % sides.length]
      const halfLat = 0.3 + (k % 3) * 0.04
      const th = 0.1 + (k / Math.max(1, picks.length)) * 0.5
      const mat = new THREE.MeshStandardMaterial({
        color: '#0b1018', alphaMap: maskTex, transparent: true, opacity: 0, roughness: 0.03, metalness: 0.9, envMapIntensity: 2.2, depthWrite: false,
      })
      const steps = 8
      const pos = [], uv = [], idx = []
      for (let s = 0; s <= steps; s++) {
        const fu = s / steps
        const pu = (u - halfU + fu * halfU * 2 + 1) % 1
        const pp = curve.getPointAt(pu)
        const pt = curve.getTangentAt(pu).normalize()
        const pr = new THREE.Vector3().crossVectors(pt, UP).normalize()
        const a = (lat - halfLat) * usableW, b = (lat + halfLat) * usableW
        pos.push(pp.x + pr.x * a, pp.y + 0.026, pp.z + pr.z * a, pp.x + pr.x * b, pp.y + 0.026, pp.z + pr.z * b)
        uv.push(0, fu, 1, fu)
        if (s < steps) { const q = s * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2) }
      }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
      geo.setIndex(idx)
      geo.computeVertexNormals()
      const mesh = new THREE.Mesh(geo, mat)
      mesh.renderOrder = 2
      group.add(mesh)
      wx.puddles.push({ u, lat, halfU, halfLat, th, mat })
    })
  }

  // 環境圖重烘焙：每幀只畫 cube 的一個面，最後一幀做 PMREM；尺寸與初次烘焙相同（256），不觸發材質重編
  function wxLog(tag, t0) {
    const ms = performance.now() - t0
    if (ms > 2) { wx.log.push(tag + ':' + ms.toFixed(1)); if (wx.log.length > 60) wx.log.shift() }
  }
  // 環境圖重烘焙用的場景／cube RT／相機整場只建一次，並在建置時完整預跑一次（編譯 program、配置 PMREM 備用目標）
  function wxEnvPrepare() {
    const e = wx.env
    if (e.rt) {
      e.rt.dispose()
      for (const o of e.own) o.dispose()
      if (e.spare) e.spare.dispose()
    }
    const scn = new THREE.Scene()
    const own = []
    const add = (geo, mat, y = 0) => {
      const m = new THREE.Mesh(geo, mat)
      m.position.y = y
      scn.add(m)
      own.push(geo)
      return m
    }
    const flat = (r, g, b, side = THREE.FrontSide) => {
      const m = new THREE.MeshBasicMaterial({ side })
      m.color.setRGB(r, g, b)
      own.push(m)
      return m
    }
    add(new THREE.SphereGeometry(40, 32, 20), wx.skyMat)
    add(new THREE.CircleGeometry(39, 40), flat(0.085, 0.09, 0.1), -1.1).rotation.x = -Math.PI / 2
    add(new THREE.CylinderGeometry(30, 30, 4.2, 40, 1, true), flat(0.1, 0.12, 0.11, THREE.BackSide), 0.6)
    const rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType })
    const cam = new THREE.CubeCamera(0.1, 100, rt)
    cam.coordinateSystem = renderer.coordinateSystem
    cam.updateCoordinateSystem()
    cam.updateMatrixWorld(true)
    e.scn = scn
    e.own = own
    e.rt = rt
    e.cam = cam
    for (let f = 0; f < 6; f++) {
      renderer.setRenderTarget(rt, f)
      renderer.render(scn, cam.children[f])
    }
    renderer.setRenderTarget(null)
    e.spare = e.pmrem.fromCubemap(rt.texture)
  }
  function wxEnvStart() {
    const e = wx.env
    if (e.job || !e.rt) return
    e.job = { face: 0 }
  }
  function wxEnvStep() {
    const e = wx.env, job = e.job
    if (!job) return
    const t0 = performance.now()
    if (job.face < 6) {
      renderer.setRenderTarget(e.rt, job.face)
      renderer.render(e.scn, e.cam.children[job.face])
      renderer.setRenderTarget(null)
      job.face++
      wxLog('face' + job.face, t0)
      return
    }
    // 轉成 cubeUV 寫入備用目標（不配置新貼圖），舊目標退為備用
    const prev = envTarget
    envTarget = e.pmrem.fromCubemap(e.rt.texture, e.spare)
    e.spare = prev
    wxLog('pmrem', t0)
    scene.environment = envTarget.texture
    e.job = null
    e.azBake = wx.az
    e.lastP = wx.p
    e.lastOver = wx.overcast
    e.lastAt = performance.now()
    e.doneOnce = true
    wxLog('swap', t0)
  }

  // 澳門專用雨絲：數量多、依車速斜拉的長條，與既有東京雨絲分開；乾燥時繪製數 0 但保持可見（program 隨賽道一併編譯）
  const WX_RAIN_N = 700
  const wxRainArr = new Float32Array(WX_RAIN_N * 6)
  const wxRainOff = []
  for (let i = 0; i < WX_RAIN_N; i++) wxRainOff.push([(Math.random() - 0.5) * 34, Math.random() * 16, (Math.random() - 0.5) * 46])
  const wxRainGeo = new THREE.BufferGeometry()
  wxRainGeo.setAttribute('position', new THREE.BufferAttribute(wxRainArr, 3))
  const wxRainSys = new THREE.LineSegments(wxRainGeo, new THREE.LineBasicMaterial({ color: '#e8f0fa', transparent: true, opacity: 0.5, depthWrite: false }))
  wxRainSys.frustumCulled = false
  wxRainSys.renderOrder = 3
  scene.add(wxRainSys)
  const _wxFwd = new THREE.Vector3()
  function wxRainUpdate() {
    const n = wx.on && activeTrack && activeTrack.venue === 'macau' ? Math.round(WX_RAIN_N * Math.min(1, wx.rain * 1.4) * Math.max(0.35, qualityCfg.particleBudget)) : 0
    wxRainGeo.setDrawRange(0, n * 2)
    if (!n) return
    wxRainSys.material.opacity = 0.32 + 0.4 * wx.rain
    camera.getWorldDirection(_wxFwd)
    const t = performance.now() * 0.001
    const spd = Math.min(1, local.speed / MAX_SPEED)
    // 雨滴相對車的速度＝下落 − 車速；長條朝反方向拖尾
    let vx = -_wxFwd.x * spd * 38, vy = -26, vz = -_wxFwd.z * spd * 38
    const vl = Math.hypot(vx, vy, vz)
    const len = 1.1 + spd * 2.2
    vx = (vx / vl) * len; vy = (vy / vl) * len; vz = (vz / vl) * len
    const inCab = camMode >= 2 && !cine.on
    const cx = camera.position.x + _wxFwd.x * 9, cy = camera.position.y, cz = camera.position.z + _wxFwd.z * 9
    for (let i = 0; i < n; i++) {
      const ro = wxRainOff[i]
      const x = cx + ro[0], y = cy + ((((ro[1] - t * 26) % 16) + 16) % 16) - 5, z = cz + ro[2], b = i * 6
      const nx = x - vx * 0.5 - camera.position.x, nz = z - vz * 0.5 - camera.position.z
      if (inCab && nx * nx + nz * nz < 14) { wxRainArr.fill(0, b, b + 6); continue } // 車內不下雨
      wxRainArr[b] = x; wxRainArr[b + 1] = y; wxRainArr[b + 2] = z
      wxRainArr[b + 3] = x - vx; wxRainArr[b + 4] = y - vy; wxRainArr[b + 5] = z - vz
    }
    wxRainGeo.attributes.position.needsUpdate = true
  }
  // 座艙擋風玻璃雨滴／雨刷：下雨時對澳門啟用（比照東京），並在載入時預編譯
  function wxGlassOn() {
    return wx.on && wx.glass
  }
  function wxGlassWet(base) {
    return wx.on ? Math.min(1, 0.3 * Math.min(1, wx.rain * 8) + wx.rain * 0.85 + (local.sprayWash || 0) * 0.3) : base
  }
  function wxCompileHook(on) {
    if (playerCar && playerCar.hoodRig) {
      if (on) playerCar.hoodRig.group.visible = playerCar.bodySplash.visible = true
      else playerCar.hoodRig.group.visible = playerCar.bodySplash.visible = false
    }
    if (!wx.on) return
    try {
      const c = playerCar && playerCar.cockpit
      if (!c) return
      if (on) {
        wx.vis = [c.group.visible, c.windshieldRainMesh.visible, c.sideWindowRainMesh.visible, c.wiperPivot.visible]
        c.group.visible = c.windshieldRainMesh.visible = c.sideWindowRainMesh.visible = c.wiperPivot.visible = true
      } else if (wx.vis) {
        c.group.visible = wx.vis[0]; c.windshieldRainMesh.visible = wx.vis[1]; c.sideWindowRainMesh.visible = wx.vis[2]; c.wiperPivot.visible = wx.vis[3]
        wx.vis = null
      }
    } catch {}
  }

  // 大廳天候選擇（單人澳門限定）：一個獨立小區塊，掛在賽道列旁；選擇存 localStorage
  const WX_UI_KEY = 'race.wx.mode'
  try {
    const m = localStorage.getItem(WX_UI_KEY)
    if (m === 'dry' || m === 'dynamic' || m === 'wet') { wx.mode = m; wx.userMode = true }
  } catch {}
  let wxUiEl = null
  function wxLobbyUi() {
    if (!wxUiEl) {
      const anchor = document.querySelector('[data-rtrack="macau"]')
      if (!anchor || !anchor.parentNode) return
      wxUiEl = document.createElement('span')
      wxUiEl.style.cssText = 'margin-left:8px;display:none'
      wxUiEl.innerHTML = '<span class="muted">天氣：</span>' + [['dry', '乾燥'], ['dynamic', '多變'], ['wet', '雨天']].map((c) => '<button class="btn sm" data-wxmode="' + c[0] + '">' + c[1] + '</button>').join('')
      anchor.parentNode.appendChild(wxUiEl)
      wxUiEl.addEventListener('click', (ev) => {
        const b = ev.target && ev.target.closest ? ev.target.closest('[data-wxmode]') : null
        if (!b) return
        weather.setMode(b.getAttribute('data-wxmode'))
        try { localStorage.setItem(WX_UI_KEY, wx.mode) } catch {}
        wxLobbyUi()
      })
    }
    const show = standaloneSolo && roomState && venueOf(roomState.trackId) === 'macau' && (roomState.status === 'lobby' || roomState.status === 'finished')
    wxUiEl.style.display = show ? '' : 'none'
    if (show) for (const b of wxUiEl.querySelectorAll('[data-wxmode]')) b.classList.toggle('pri', b.getAttribute('data-wxmode') === wx.mode)
  }

  // 單一更新函式：時間 → 狀態 → 一次套用到所有材質
  function wxFrame(dt) {
    const tNowSec = performance.now() * 0.001
    if (!wx.on) {
      if (!wx.resetDone) {
        wx.resetDone = true
        wxU.uWxCloud.value.z = 0
        wxU.uWxWet.value = 0
        wxU.uWxRain.value = 0
        wxU.uWxLine.value = 0
        wxU.uWxAir.value.x = 0
        scene.environmentRotation.y = 0
        scene.environmentIntensity = 1
        hdrPipeline.setExposure(1.06)
        hdrPipeline.lumaOn = false
      }
      return
    }
    const p = wxClockP()
    wx.p = p
    wx.clockMin = WX_CLOCK0 + p * WX_CLOCK_SPAN
    // 1. 太陽與天色（關鍵影格內插）
    const seg = p < 0.5 ? 0 : 1
    const t = seg === 0 ? p / 0.5 : (p - 0.5) / 0.5
    const k0 = WX_KEYS[seg], k1 = WX_KEYS[seg + 1]
    const lerp = (a, b) => a + (b - a) * t
    const el = (lerp(k0.el, k1.el) * Math.PI) / 180
    wx.az = lerp(k0.az, k1.az)
    const az = (wx.az * Math.PI) / 180
    wx.sunDir.set(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az))
    wxLerpKey('sun', wx.sunC, seg, t)
    wxLerpKey('hemi', wx.hemiC, seg, t)
    wxLerpKey('gnd', wx.gndC, seg, t)
    wxLerpKey('fog', wx.fogC, seg, t)
    wxLerpKey('top', wx.topC, seg, t)
    wxLerpKey('bot', wx.botC, seg, t)
    wx.sunInt = lerp(k0.sunInt, k1.sunInt)
    wx.hemiInt = lerp(k0.hemiInt, k1.hemiInt)
    wx.dens = lerp(k0.dens, k1.dens)
    wx.exposure = lerp(k0.exp, k1.exp)
    wx.dusk = lerp(k0.dusk, k1.dusk)
    // 2. 天候（閉式函式，只取決於賽事時鐘）
    let wetT = 0, rainT = 0, coverT = 0.28
    const wxMode = standaloneSolo ? wx.mode : 'dry' // 多人房一律乾燥，避免各端天候不一致
    if (wxMode === 'dynamic') {
      wetT = wxCurve(WX_CURVES.wet, p)
      rainT = wxCurve(WX_CURVES.rain, p)
      coverT = wxCurve(WX_CURVES.cover, p)
    } else if (wxMode === 'wet') {
      wetT = 0.95; rainT = 0.55; coverT = 0.85
    }
    wx.wet = wetT
    wx.rain = rainT
    wx.cover = coverT
    wx.overcast = Math.max(0, Math.min(1, (coverT - 0.35) / 0.5))
    wx.line = Math.max(0, Math.min(1, (0.45 - rainT) / 0.35)) * Math.max(0, Math.min(1, (wetT - 0.08) / 0.27))
    wx.sunVis = 1 - 0.72 * wx.overcast
    const oc = wx.overcast
    if (oc > 0) {
      wx.fogC.lerp(WX_GREY.fog, oc * 0.6)
      wx.topC.lerp(WX_GREY.top, oc * 0.85)
      wx.botC.lerp(WX_GREY.bot, oc * 0.8)
      wx.hemiC.lerp(WX_GREY.hemi, oc * 0.55)
      wx.sunC.lerp(WX_GREY.sun, oc * 0.5)
    }
    // 3. 派生顏色（陽光、天空補光、空氣透視暖冷色）
    wx.sunLit.copy(wx.sunC).multiplyScalar(wx.sunVis)
    wx.skyFillC.copy(wx.hemiC)
    wx.warmC.copy(wx.sunC).lerp(wx.fogC, 0.35)
    wx.coolC.copy(wx.fogC).lerp(wx.topC, 0.45)
    // 4. 一次套用
    if (wx.sharedSunDir) wx.sharedSunDir.copy(wx.sunDir)
    activeTrack.sunDir.copy(wx.sunDir)
    sunLight.color.copy(wx.sunC)
    hemiLight.color.copy(wx.hemiC)
    hemiLight.groundColor.copy(wx.gndC)
    wx.sunIntEff = wx.sunInt * wx.sunVis
    wx.hemiIntEff = wx.hemiInt * (1 + 0.14 * oc)
    if (scene.fog) {
      scene.fog.color.copy(wx.fogC)
      scene.fog.density = wx.dens * (1 + 0.55 * oc + 0.25 * wx.rain)
    }
    for (const tg of wx.targets) tg[0].copy(wx[tg[1]])
    if (typeof smokeMat !== 'undefined') {
      smokeMat.uniforms.uSunCol.value.copy(wx.sunLit)
      smokeMat.uniforms.uSkyCol.value.copy(wx.skyFillC)
      smokeMat.uniforms.uFog.value.copy(wx.fogC)
    }
    if (skyUniforms) {
      skyUniforms.uDusk.value = wx.dusk
      skyUniforms.uCover.value = Math.max(0, Math.min(1, (wx.cover - 0.3) / 0.7))
      skyUniforms.uAir.value = 1
    }
    // 雲影：風移偏移取自賽事時鐘（多人一致），賽前以本機時間緩移
    const rs = roomState
    const racing = rs && (rs.status === 'racing' || rs.status === 'finished') && rs.startedAt
    const clk = racing ? Math.max(0, (Date.now() + serverOffsetMs - rs.startedAt) / 1000) : tNowSec
    const cu = wxU.uWxCloud.value
    cu.x = clk * 6.4
    cu.y = clk * 3.1
    cu.z = 0.7 * Math.max(0, Math.min(1, (wx.cover - 0.12) / 0.3)) * (1 - 0.85 * oc)
    for (const pd of wx.puddles) pd.mat.opacity = Math.max(0, Math.min(1, (wx.wet - pd.th) * 3)) * 0.9
    wxU.uWxWet.value = wx.wet
    wxU.uWxRain.value = wx.rain
    wxU.uWxLine.value = wx.line
    wxU.uWxSunW.value.copy(wx.sunDir)
    wxU.uWxWarm.value.copy(wx.warmC)
    wxU.uWxCool.value.copy(wx.coolC)
    wxU.uWxAir.value.x = 1
    wx.glass = wx.rain > 0.012 // 一開始飄雨玻璃就有水，雨刷改以間歇刷對應小雨
    if (qualityCfg.shadows !== false) sunLight.shadow.intensity = 1 - 0.55 * oc
    // 環境圖：旋轉跟著太陽方位；強度隨陰雲；rarely 重烘焙（跨 0.34／0.67／1.0 或陰晴大幅變化）
    const e = wx.env
    scene.environmentRotation.y = ((wx.az - e.azBake) * Math.PI) / 180
    scene.environmentIntensity = 1 - 0.3 * oc
    if (quality !== 'low' && compileState === 'idle') {
      if (e.job) wxEnvStep()
      else if (performance.now() - e.lastAt > 20000 && (Math.floor(p * 2.94) !== Math.floor(e.lastP * 2.94) || Math.abs(oc - e.lastOver) > 0.4)) wxEnvStart()
    }
    // 5. 曝光：時段曝光 × 自動曝光（只在中／高畫質；死區＋速率限制，避免抽動）
    hdrPipeline.lumaOn = quality !== 'low'
    const L = hdrPipeline.takeLuma()
    if (L > 0) {
      wx.lumaS = wx.lumaS > 0 ? wx.lumaS + (L - wx.lumaS) * 0.35 : L
      wx.autoRef = wx.autoRef > 0 ? wx.autoRef + (wx.lumaS - wx.autoRef) * (1 - Math.exp(-0.22 / 45)) : wx.lumaS
    }
    if (wx.autoRef > 0) {
      let want = Math.pow(wx.autoRef / Math.max(wx.lumaS, 1e-4), 0.3)
      want = Math.max(0.86, Math.min(1.18, want))
      if (Math.abs(want / wx.auto - 1) < 0.035) want = wx.auto
      const tau = want > wx.auto ? 2.6 : 1.2
      let nx = wx.auto + (want - wx.auto) * (1 - Math.exp(-dt / tau))
      const step = 0.1 * dt
      nx = Math.max(wx.auto - step, Math.min(wx.auto + step, nx))
      wx.auto = nx
    } else wx.auto = 1
    hdrPipeline.setExposure(wx.exposure * wx.auto * (1 + 0.05 * oc))
  }
  function wxSunBase() {
    return wx.on ? wx.sunIntEff : activeTrack.theme.sunInt
  }
  function wxHemiBase() {
    return wx.on ? wx.hemiIntEff : activeTrack.theme.hemiInt
  }
  // 車輪水霧：雨天澳門比照東京的尾流水霧，量隨濕度
  function wxSprayK() {
    return wx.on ? Math.max(0, Math.min(1, (wx.wet - 0.25) * 1.5)) : 0
  }
  // ════════ LIGHT-WX END ════════

  function syncRendererSize() {
    const rect = stage.getBoundingClientRect()
    const w = Math.max(320, Math.floor(rect.width))
    const h = Math.max(180, Math.floor(rect.height))
    const dpr = renderer.getPixelRatio()
    renderer.setSize(w, h, false)
    hdrPipeline.resize(Math.max(1, Math.floor(w * dpr)), Math.max(1, Math.floor(h * dpr)))
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  }
  function refreshWeatherVisibility() {
    if (!raceWeatherReady) return
    if (rainSystem) rainSystem.visible = Boolean(qualityCfg.weather && activeTrack && activeTrack.venue === 'tokyo')
    if (snowSystem) snowSystem.visible = Boolean(qualityCfg.weather && activeTrack && activeTrack.venue === 'alpine')
    if (leafSystem) leafSystem.visible = Boolean(qualityCfg.weather && activeTrack && activeTrack.venue === 'macau')
  }
  let fpsCooldownUntil = performance.now() + 5000
  let fpsWindowMs = 0
  let fpsWindowFrames = 0
  let lastFrameWasLong = false
  function resetFpsSampling(ms = 4500) {
    fpsWindowMs = 0
    fpsWindowFrames = 0
    fpsCooldownUntil = performance.now() + ms
  }
  function applyQuality(next, opts = {}) {
    if (!QUALITY_CFG[next]) next = 'high'
    quality = next
    qualityCfg = QUALITY_CFG[quality]
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, qualityCfg.dpr))
    const sh = sunLight.shadow
    // 節能檔只留車底接觸陰影。不切 castShadow：燈光組態改變會讓全場 shader 重編而卡頓
    const shadowsOn = qualityCfg.shadows !== false
    sh.autoUpdate = shadowsOn
    sh.intensity = shadowsOn ? 1 : 0
    if (raceWeatherReady) surfaceOn.value = qualityCfg.surface === false ? 0 : 1
    if (sh.mapSize.x !== qualityCfg.shadowSize) {
      sh.mapSize.set(qualityCfg.shadowSize, qualityCfg.shadowSize)
      if (sh.map) {
        sh.map.dispose()
        sh.map = null
      }
    }
    hdrPipeline.setQuality(qualityCfg)
    refreshWeatherVisibility()
    const btn = $('race-quality-btn')
    if (btn) {
      btn.textContent = '🎨 畫質：' + qualityCfg.label
      btn.classList.toggle('pri', quality === 'high')
      btn.title = '切換賽車畫質：高／中／節能（目前：' + qualityCfg.label + (opts.auto ? '，自動降級' : '') + '）'
    }
    syncRendererSize()
    resetFpsSampling(opts.auto ? 6000 : 4500)
    try {
      if (opts.auto) {
        localStorage.setItem(QUALITY_AUTO_KEY, JSON.stringify({ q: quality, at: Date.now() }))
      } else if (!opts.silent) {
        localStorage.removeItem(QUALITY_AUTO_KEY)
        localStorage.setItem(QUALITY_KEY, quality)
      }
    } catch {}
    if (!opts.silent) {
      api.toast((opts.auto ? '⚡ 幀率偏低，已自動降為' : '🎨 畫質切換為') + '「' + qualityCfg.label + '」')
    }
  }
  function noteFrameForQuality(ts, frameMs) {
    if (rp.gen) resetFpsSampling(1500) // 背景建重播機位會占主執行緒，不代表裝置跑不動
    if (document.hidden || quality === 'low' || ts < fpsCooldownUntil) return
    // 單次長幀（編譯／切分頁）不計；連續長幀代表裝置真的跑不動，必須計入
    const isolatedHitch = frameMs > 180 && !lastFrameWasLong
    lastFrameWasLong = frameMs > 180
    if (isolatedHitch || frameMs > 2000) return
    fpsWindowMs += frameMs
    fpsWindowFrames++
    if (fpsWindowMs < 1800 || (fpsWindowFrames < 24 && fpsWindowMs < 4000)) return
    const fps = (fpsWindowFrames * 1000) / fpsWindowMs
    fpsWindowMs = 0
    fpsWindowFrames = 0
    if (fps < 42) applyQuality(quality === 'high' ? 'medium' : 'low', { auto: true })
  }
  applyQuality(quality, { silent: true })
  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(syncRendererSize).observe(stage)
  }
  window.addEventListener('resize', syncRendererSize)

  // ── 確定性平滑 2D Value Noise / FBM 噪點工具（徹底消除顆粒鹽點）──
  function hash2Raw(ix, iy) {
    const n = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123
    return n - Math.floor(n)
  }
  // 產生貼圖時同一格點會被相鄰像素重複取用上百次，查表避免重算 sin
  const HASH_N = 512
  const hashTable = new Float64Array(HASH_N * HASH_N).fill(-1)
  function hash2(ix, iy) {
    if (!(ix >= 0 && iy >= 0 && ix < HASH_N && iy < HASH_N && Number.isInteger(ix) && Number.isInteger(iy))) {
      return hash2Raw(ix, iy)
    }
    const k = iy * HASH_N + ix
    const cached = hashTable[k]
    if (cached >= 0) return cached
    return (hashTable[k] = hash2Raw(ix, iy))
  }
  // 梯度噪聲（-1..1）：值噪聲的等高線會沿格線走，做山形會切出方正的尖錐
  const gradPerm = new Uint8Array(512)
  for (let i = 0; i < 256; i++) gradPerm[i] = i
  for (let i = 255, s = 7919; i > 0; i--) {
    s = (s * 16807) % 2147483647
    const j = s % (i + 1), v = gradPerm[i]
    gradPerm[i] = gradPerm[j]
    gradPerm[j] = v
  }
  for (let i = 0; i < 256; i++) gradPerm[i + 256] = gradPerm[i]
  const gradX = Float64Array.from({ length: 16 }, (_, i) => Math.cos((i / 16) * Math.PI * 2 + 0.2) * 1.5)
  const gradY = Float64Array.from({ length: 16 }, (_, i) => Math.sin((i / 16) * Math.PI * 2 + 0.2) * 1.5)
  function gnoise2(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy
    const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10), uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
    const a = gradPerm[ix & 255], b = gradPerm[(ix + 1) & 255], y0 = iy & 255, y1 = (iy + 1) & 255
    const g00 = gradPerm[a + y0] & 15, g10 = gradPerm[b + y0] & 15, g01 = gradPerm[a + y1] & 15, g11 = gradPerm[b + y1] & 15
    const n00 = gradX[g00] * fx + gradY[g00] * fy, n10 = gradX[g10] * (fx - 1) + gradY[g10] * fy
    const n01 = gradX[g01] * fx + gradY[g01] * (fy - 1), n11 = gradX[g11] * (fx - 1) + gradY[g11] * (fy - 1)
    const p = n00 + (n10 - n00) * ux, q = n01 + (n11 - n01) * ux
    return p + (q - p) * uy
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
  function pnoise2(x, y, period) {
    const ix = Math.floor(x), iy = Math.floor(y)
    const fx = x - ix, fy = y - iy
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy)
    const ix0 = ((ix % period) + period) % period
    const iy0 = ((iy % period) + period) % period
    const ix1 = (ix0 + 1) % period
    const iy1 = (iy0 + 1) % period
    const a = hash2(ix0, iy0), b = hash2(ix1, iy0), c = hash2(ix0, iy1), d = hash2(ix1, iy1)
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
  }
  // 看台頂棚：金屬浪板接縫＋採光帶＋前緣紅帶（空拍可見）
  function getStandRoofTex() {
    return makeCanvasTex('stand_roof_v1', 128, 1024, (g, w, h) => {
      g.fillStyle = '#aab2bc'
      g.fillRect(0, 0, w, h)
      for (let y = 0; y < h; y += 16) {
        g.fillStyle = 'rgba(40,50,66,0.30)'
        g.fillRect(0, y, w, 2)
        g.fillStyle = 'rgba(255,255,255,0.16)'
        g.fillRect(0, y + 2, w, 2)
      }
      for (let y = 52; y < h; y += 128) {
        g.fillStyle = '#6f8ca6'
        g.fillRect(24, y, w - 48, 22)
      }
      g.fillStyle = '#c62828'
      g.fillRect(0, 0, 9, h)
      g.fillStyle = '#4b5563'
      g.fillRect(w - 5, 0, 5, h)
    })
  }

  function getDetailNoiseTex() {
    return makeCanvasTex('shared_detail_fbm_v1', 256, 256, (g, w, h) => {
      const img = g.createImageData(w, h)
      const d = img.data
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const u = x / w, v = y / h
          const n0 = pnoise2(u * 8, v * 8, 8) * 0.50 + pnoise2(u * 16, v * 16, 16) * 0.28 + pnoise2(u * 32, v * 32, 32) * 0.22
          const n1 = pnoise2(u * 24 + 5.1, v * 24 + 3.7, 24) * 0.65 + pnoise2(u * 48, v * 48, 48) * 0.35
          const idx = (y * w + x) * 4
          d[idx] = Math.max(0, Math.min(255, Math.round(n0 * 255)))
          d[idx + 1] = Math.max(0, Math.min(255, Math.round(n1 * 255)))
          d[idx + 2] = Math.max(0, Math.min(255, Math.round(pnoise2(u * 64, v * 64, 64) * 255)))
          d[idx + 3] = 255
        }
      }
      g.putImageData(img, 0, 0)
    }, 1, 1, false)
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

  function makeCoupledPbrMaps(key, w, h, builderFn, repeatX = 1, repeatY = 1, withEmissive = false) {
    if (texCache[key]) return texCache[key]
    const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy())
    const mk = (srgb) => {
      const c = document.createElement('canvas')
      c.width = w
      c.height = h
      const t = new THREE.CanvasTexture(c)
      t.wrapS = THREE.RepeatWrapping
      t.wrapT = THREE.RepeatWrapping
      t.repeat.set(repeatX, repeatY)
      t.anisotropy = aniso
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
      return { ctx: c.getContext('2d'), tex: t }
    }
    const alb = mk(true), rgh = mk(false), bmp = mk(false)
    const emi = withEmissive ? mk(true) : null
    builderFn(alb.ctx, rgh.ctx, bmp.ctx, emi ? emi.ctx : null, w, h)
    alb.tex.needsUpdate = rgh.tex.needsUpdate = bmp.tex.needsUpdate = true
    if (emi) emi.tex.needsUpdate = true
    const pack = { map: alb.tex, roughnessMap: rgh.tex, bumpMap: bmp.tex, emissiveMap: emi ? emi.tex : null }
    texCache[key] = pack
    return pack
  }

  // ── 共用表面細節層 ──
  // 原本每種材質只有一張 2~5 cm/px 的貼圖，近看必糊。這裡以兩張可平鋪的資料貼圖（R=高度、GB=梯度、A=輔助遮罩）
  // 依世界座標疊加骨料、磨耗、積塵、水膜等物理分層；mipmap 會讓遠處自然收斂，不閃爍
  function buildTileTexture(n, sample) {
    const h = new Float32Array(n * n), aux = new Float32Array(n * n), out = [0, 0]
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        sample(x / n, y / n, out)
        h[y * n + x] = out[0]
        aux[y * n + x] = out[1]
      }
    }
    const d = new Uint8Array(n * n * 4)
    const b8 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)))
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const k = y * n + x
        const gx = h[y * n + ((x + 1) % n)] - h[y * n + ((x + n - 1) % n)]
        const gy = h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x]
        d[k * 4] = b8(h[k])
        d[k * 4 + 1] = b8(0.502 + gx * 1.6)
        d[k * 4 + 2] = b8(0.502 + gy * 1.6)
        d[k * 4 + 3] = b8(aux[k])
      }
    }
    const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.magFilter = THREE.LinearFilter
    t.minFilter = THREE.LinearMipmapLinearFilter
    t.generateMipmaps = true
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
    t.needsUpdate = true
    return t
  }
  // 可平鋪 Worley：out = [最近距離, 次近距離, 該格亂數]
  function tileWorley(u, v, cells, seed, out) {
    const x = u * cells, y = v * cells
    const ix = Math.floor(x), iy = Math.floor(y)
    let f1 = 9, f2 = 9, id = 0
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const cx = (ix + i + cells) % cells, cy = (iy + j + cells) % cells
        const dx = ix + i + 0.15 + 0.7 * hash2(cx + seed, cy) - x
        const dy = iy + j + 0.15 + 0.7 * hash2(cx, cy + seed + 61) - y
        const d = dx * dx + dy * dy
        if (d < f1) { f2 = f1; f1 = d; id = hash2(cx + seed + 17, cy + 29) }
        else if (d < f2) f2 = d
      }
    }
    out[0] = Math.sqrt(f1)
    out[1] = Math.sqrt(f2)
    out[2] = id
  }
  let surfaceTex = null
  function getSurfaceTex() {
    if (surfaceTex) return surfaceTex
    const w = [0, 0, 0]
    // A：柏油骨料（大小兩級石子嵌在瀝青裡）
    const agg = buildTileTexture(512, (u, v, out) => {
      tileWorley(u, v, 46, 0, w)
      const big = Math.max(0, 1 - w[0] * 1.55) * (0.45 + 0.55 * w[2])
      const id = w[2]
      tileWorley(u, v, 96, 130, w)
      const small = Math.max(0, 1 - w[0] * 1.5) * (0.3 + 0.5 * w[2])
      out[0] = Math.min(1, 0.16 + Math.max(big, small * 0.72) * 0.86 + (pnoise2(u * 128, v * 128, 128) - 0.5) * 0.14)
      out[1] = big > 0.12 ? id : w[2] * 0.6
    })
    // B：多頻噪聲＋龜裂
    const grain = buildTileTexture(512, (u, v, out) => {
      const n =
        pnoise2(u * 5, v * 5, 5) * 0.36 + pnoise2(u * 11 + 3, v * 11 + 3, 11) * 0.26 +
        pnoise2(u * 23, v * 23, 23) * 0.18 + pnoise2(u * 53, v * 53, 53) * 0.12 + pnoise2(u * 113, v * 113, 113) * 0.08
      const wx = (pnoise2(u * 16, v * 16, 16) - 0.5) * 0.05, wy = (pnoise2(u * 16 + 5, v * 16 + 9, 16) - 0.5) * 0.05
      tileWorley((u + wx + 1) % 1, (v + wy + 1) % 1, 7, 211, w)
      out[0] = Math.max(0, Math.min(1, (n - 0.5) * 1.75 + 0.5))
      out[1] = Math.max(0, 1 - (w[1] - w[0]) * 22)
    })
    surfaceTex = { agg, grain }
    return surfaceTex
  }
  const SURFACE_DECL = [
    'varying vec3 vSfP, vSfN;',
    'uniform sampler2D uSfA, uSfB;',
    'uniform vec3 uSfTint;',
    'uniform float uSfScale, uSfWet, uSfCover, uSfTime, uSfOn, uSfExpo;',
    'uniform float uWxWet, uWxLine, uWxRain;',
    'vec3 sfTriW(vec3 n) { vec3 w = n * n; w = w * w + 1e-5; return w / (w.x + w.y + w.z); }',
    'vec4 sfTri(sampler2D t, vec3 p, vec3 w, out vec3 g) {',
    '  vec4 a = texture2D(t, p.xz), b = texture2D(t, p.zy), c = texture2D(t, p.xy);',
    '  vec2 da = a.gb - 0.502, db = b.gb - 0.502, dc = c.gb - 0.502;',
    '  g = 2.0 * (w.y * vec3(da.x, 0.0, da.y) + w.x * vec3(0.0, db.y, db.x) + w.z * vec3(dc.x, dc.y, 0.0));',
    '  return a * w.y + b * w.x + c * w.z;',
    '}',
    'float sfHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
  ].join('\n')
  const SURFACE_GLSL = {
    road: [
      'vec3 sfG = vec3(0.0);',
      'float sfRoughMul = 1.0, sfRoughMix = 0.0, sfRoughTo = 0.9;',
      'if (uSfOn > 0.5) {',
      '  vec2 q = vSfP.xz;',
      '  float fade = 1.0 - smoothstep(14.0, 70.0, length(vViewPosition));',
      '  vec4 agg = texture2D(uSfA, q * 0.82);',
      '  vec4 mid = texture2D(uSfB, q * 0.17 + 0.3);',
      '  float mac = texture2D(uSfB, q * 0.023).r;',
      '  float lum = dot(diffuseColor.rgb, vec3(0.33));',
      '  float paint = smoothstep(0.30, 0.55, lum);',
      '  float ax = abs(vMapUv.x - 0.5);',
      '  // 胎膠：兩道行駛帶，沿行進方向拉長的不均勻條痕',
      '  float streak = texture2D(uSfB, vec2(vMapUv.x * 1.9, vMapUv.y * 0.021)).r;',
      '  float rb = (ax - 0.19) / 0.085;',
      '  float rubber = exp(-rb * rb) * smoothstep(0.30, 0.66, streak) * (1.0 - paint);',
      '  // 裂縫只出現在老化區塊',
      '  float crack = mid.a * smoothstep(0.56, 0.70, mac);',
      '  vec3 c = diffuseColor.rgb;',
      '  c *= mix(1.0, 0.62 + 0.76 * agg.r, 0.45 + 0.55 * fade) * (0.66 + 0.68 * mac) * (0.84 + 0.32 * mid.r);',
      '  c = mix(c, c * 2.1 + 0.012, smoothstep(0.80, 0.92, agg.a) * 0.55 * fade * (1.0 - paint) * (1.0 - rubber));',
      '  // 白線磨耗：骨料凸點先磨掉漆',
      '  float chip = paint * smoothstep(0.50, 0.74, mid.r * 0.62 + agg.r * 0.42);',
      '  c = mix(c, vec3(0.075, 0.08, 0.09), chip * 0.78);',
      '  c *= (1.0 - 0.46 * rubber) * (1.0 - 0.62 * crack);',
      '  float dust = uSfCover * smoothstep(0.34, 0.49, ax + (mid.r - 0.5) * 0.17 + (mac - 0.5) * 0.10);',
      '  c = mix(c, uSfTint * (0.75 + 0.5 * agg.r), dust * 0.62);',
      '  // 水膜：先填滿骨料縫隙（變暗、變滑），低窪處成為平滑鏡面',
      '  // 天候濕度（uWxWet>0 才生效）：胎痕帶先乾、低窪與骨料縫先積水',
      '  float wxD = vMapUv.x - 0.5 - vWxLine;',
      '  float wxL = min(1.0, exp(-pow((abs(wxD) - 0.075) / 0.04, 2.0)) + exp(-pow(wxD / 0.17, 2.0)) * 0.8) * uWxLine;',
      '  float wl = uWxWet * (1.0 - 0.75 * wxL);',
      '  float wxPot = mac * 0.62 + mid.r * 0.40 + rubber * 0.10;',
      '  float wxFilm = wl * smoothstep(0.66 - 0.26 * wl, 0.82 - 0.26 * wl, wxPot);',
      '  float film = max(uSfWet * smoothstep(0.40, 0.60, wxPot), wxFilm);',
      '  c *= 1.0 - 0.30 * uSfWet - 0.26 * film - 0.46 * wl;',
      '  c = mix(c, c * 2.0 + 0.02, wxL * min(1.0, uWxWet * 1.4) * 0.85);',
      '  if (uWxRain > 0.04 && fade > 0.02) {',
      '    // 雨點濺起的小水環（亮環向外擴散）',
      '    vec2 spq = q * 6.5;',
      '    vec2 spid = floor(spq);',
      '    float spr = sfHash(spid + 31.7);',
      '    float spage = fract(uSfTime * (1.7 + spr) + spr * 11.0);',
      '    vec2 spd = fract(spq) - 0.5 - (vec2(spr, sfHash(spid + 9.1)) - 0.5) * 0.5;',
      '    float spring = exp(-pow((length(spd) - spage * 0.32) / 0.035, 2.0)) * (1.0 - spage) * step(spr, uWxRain * 0.6);',
      '    c += vec3(0.62, 0.68, 0.76) * spring * 0.55 * uWxRain * fade * (0.4 + 0.6 * wl);',
      '  }',
      '  diffuseColor.rgb = c;',
      '  sfRoughMul = (0.84 + 0.26 * agg.r) * (1.0 - 0.26 * rubber) * (1.0 - 0.5 * wl);',
      '  sfRoughMix = max(dust * 0.7 * (1.0 - film), film);',
      '  sfRoughTo = mix(0.95, 0.13, film);',
      '  sfG = vec3(agg.g - 0.502, 0.0, agg.b - 0.502) * 1.25 * fade + vec3(mid.g - 0.502, 0.0, mid.b - 0.502) * 0.34;',
      '  sfG *= (1.0 - 0.94 * film) * (1.0 - 0.35 * rubber);',
      '  if ((uSfWet > 0.5 || uWxRain > 0.04) && fade > 0.02) {',
      '    // 雨滴漣漪：每格一圈、相位錯開',
      '    for (int k = 0; k < 2; k++) {',
      '      vec2 rp = q * (k == 0 ? 2.3 : 3.4) + float(k) * 7.7;',
      '      vec2 id = floor(rp);',
      '      float rnd = sfHash(id + float(k) * 13.0);',
      '      float age = fract(uSfTime * (0.85 + rnd * 0.5) + rnd * 9.0);',
      '      vec2 d = fract(rp) - 0.5 - (vec2(rnd, sfHash(id + 4.2)) - 0.5) * 0.4;',
      '      float r = length(d);',
      '      float rd = r - age * 0.42;',
      '      float ring = sin(rd * 62.0) * exp(-rd * rd * 490.0) * (1.0 - age);',
      '      sfG.xz += d / max(r, 0.02) * ring * 0.16 * film * fade;',
      '    }',
      '  }',
      '}',
    ].join('\n'),
    stone: [
      'vec3 sfG = vec3(0.0);',
      'float sfRoughMul = 1.0, sfRoughMix = 0.0, sfRoughTo = 0.9;',
      'float sfWetK = max(uWxWet, uSfWet) * uSfExpo, sfSoak = sfWetK, sfFilm = 0.0;',
      'if (uSfOn > 0.5) {',
      '  vec3 w = sfTriW(vSfN), g1, g2;',
      '  float fade = 1.0 - smoothstep(18.0 / uSfScale, 95.0 / uSfScale, length(vViewPosition));',
      '  vec4 fine = sfTri(uSfA, vSfP * 0.46 * uSfScale, w, g1);',
      '  vec4 mid = sfTri(uSfB, vSfP * 0.13 * uSfScale, w, g2);',
      '  float hz = abs(vSfN.x) > abs(vSfN.z) ? vSfP.z : vSfP.x;',
      '  float mac = texture2D(uSfB, vec2(hz, vSfP.y) * 0.027 * uSfScale).r;',
      '  // 由上往下的水漬',
      '  float leak = smoothstep(0.52, 0.74, texture2D(uSfB, vec2(hz * 0.19, vSfP.y * 0.014)).r) * (1.0 - w.y);',
      '  vec3 c = diffuseColor.rgb;',
      '  c *= mix(1.0, 0.60 + 0.80 * fine.r, 0.35 + 0.65 * fade) * (0.58 + 0.84 * mid.r) * (0.70 + 0.60 * mac);',
      '  c *= (1.0 - 0.40 * leak) * (1.0 - 0.45 * mid.a * smoothstep(0.45, 0.6, mac));',
      '  // 覆蓋層（苔／草／積雪）依坡度與噪聲附著',
      '  float cover = uSfCover * smoothstep(0.50, 0.72, abs(vSfN.y) * 0.62 + mid.r * 0.36 + (mac - 0.5) * 0.45 + (fine.r - 0.5) * 0.12);',
      '  c = mix(c, uSfTint * (0.66 + 0.46 * fine.r + 0.22 * mid.r), cover);',
      '  // 淋濕：先成片吸水變暗，再於水痕與朝上的面形成水膜',
      '  float wn = mid.r * 0.6 + mac * 0.4;',
      '  sfSoak = smoothstep(0.0, 1.0, sfWetK * 1.7 - wn * 0.7);',
      '  sfFilm = sfWetK * smoothstep(0.50, 0.95, wn * 0.75 + leak * 0.30 + w.y * 0.40) * 0.80;',
      '  diffuseColor.rgb = c;',
      '  sfRoughMul = (0.88 + 0.22 * fine.r) * (1.0 - 0.28 * leak);',
      '  sfRoughMix = cover * 0.7;',
      '  sfG = (g1 * 0.62 * fade + g2 * 0.75) * (1.0 - 0.55 * cover) * (1.0 - 0.7 * sfFilm);',
      '}',
    ].join('\n'),
    metal: [
      'vec3 sfG = vec3(0.0);',
      'float sfRoughMul = 1.0, sfRoughMix = 0.0, sfRoughTo = 0.9;',
      'float sfWetK = max(uWxWet, uSfWet) * uSfExpo, sfSoak = sfWetK, sfFilm = 0.0;',
      'if (uSfOn > 0.5) {',
      '  vec3 w = sfTriW(vSfN), g1;',
      '  float fade = 1.0 - smoothstep(12.0, 60.0, length(vViewPosition));',
      '  vec4 fine = sfTri(uSfB, vSfP * 0.55, w, g1);',
      '  float hz = abs(vSfN.x) > abs(vSfN.z) ? vSfP.z : vSfP.x;',
      '  // 擦撞刮痕：沿車行方向極度拉長',
      '  float scr = texture2D(uSfB, vec2(hz * 0.035, vSfP.y * 1.9)).r;',
      '  float mac = texture2D(uSfB, vec2(hz * 0.05, vSfP.y * 0.12)).r;',
      '  float scratch = smoothstep(0.60, 0.72, scr) * smoothstep(0.42, 0.62, mac);',
      '  float chip = smoothstep(0.735, 0.775, fine.r * 0.66 + mac * 0.40);',
      '  vec3 c = diffuseColor.rgb * (0.80 + 0.40 * mac) * (0.90 + 0.20 * fine.r);',
      '  c = mix(c, vec3(0.055, 0.058, 0.065), scratch * 0.55);',
      '  c = mix(c, mix(vec3(0.30, 0.31, 0.33), vec3(0.21, 0.09, 0.04), smoothstep(0.4, 0.6, fine.a + mac * 0.5)), chip * 0.70 * fade);',
      '  c = mix(c, uSfTint, uSfCover * smoothstep(0.35, 0.75, mac) * 0.30);',
      '  diffuseColor.rgb = c;',
      '  // 漆面不吸水：水膜成片附著、往下拉出水痕，缺漆處較粗',
      '  float run = texture2D(uSfB, vec2(hz * 0.62, vSfP.y * 0.05)).r;',
      '  sfFilm = sfWetK * smoothstep(0.34, 0.70, run * 0.6 + mac * 0.35 + w.y * 0.25) * (1.0 - 0.5 * chip);',
      '  sfRoughMul = 0.72 + 0.50 * mac;',
      '  sfRoughMix = max(scratch * 0.6, chip * 0.5);',
      '  sfRoughTo = 0.78;',
      '  sfG = g1 * 0.16 * fade * (1.0 - 0.7 * sfFilm);',
      '}',
    ].join('\n'),
    // 高山：岩層色帶、依坡度／凹凸／高度積雪、林線以下的暗色林帶；vMt = (日照可見度, 凹陷度)
    mountain: [
      'vec3 sfG = vec3(0.0);',
      'float sfRoughMul = 1.0, sfRoughMix = 0.0, sfRoughTo = 0.9;',
      '{',
      '  vec3 w = sfTriW(vSfN), g1, g2, g3 = vec3(0.0);',
      '  vec3 q = vSfP * uSfScale;',
      '  vec4 b1 = sfTri(uSfB, q * 0.0037, w, g1);',
      '  vec4 b2 = sfTri(uSfB, q * 0.0143 + 0.37, w, g2);', // 節能檔只保留這兩層
      '  vec4 b3 = vec4(0.5);',
      '  float fine = 1.0 - smoothstep(700.0, 1300.0, length(vViewPosition) * uSfScale);',
      '  if (uSfOn > 0.5) b3 = sfTri(uSfB, q * 0.049 + 0.71, w, g3);',
      '  // 岩面起伏較強，雪面較平滑：先以岩面法線判斷積雪，再決定最終起伏',
      '  vec3 gr = g1 * 1.1 + g2 * 1.5 + g3 * 0.9 * fine;',
      '  vec3 rn = normalize(vSfN - (gr - vSfN * dot(gr, vSfN)));',
      '  float alt = q.y / 260.0;',
      '  float snow = smoothstep(0.50, 0.64, rn.y * 0.72 + vSfN.y * 0.22 + vMt.y * 0.55 + (b2.r - 0.5) * 0.22 + clamp(alt, 0.0, 1.2) * 0.07);',
      '  // 岩層：略微傾斜的水平色帶',
      '  float sy = q.y + q.x * 0.16 - q.z * 0.07 + (b1.r - 0.5) * 34.0;',
      '  float band = texture2D(uSfB, vec2(sy * 0.0085, 0.31)).r;',
      '  float seam = texture2D(uSfB, vec2(sy * 0.034, 0.77)).r;',
      '  vec3 rock = mix(vec3(0.105, 0.110, 0.122), vec3(0.275, 0.255, 0.235), smoothstep(0.32, 0.68, band));',
      '  rock *= (0.62 + 0.62 * b2.r) * (0.66 + 0.68 * b3.r) * (0.74 + 0.5 * seam) * (1.0 - 0.45 * b2.a);',
      '  // 岩縫與岩階上的薄雪',
      '  float dustS = smoothstep(0.56, 0.74, b3.r * 0.55 + rn.y * 0.55 + (seam - 0.5) * 0.3);',
      '  rock = mix(rock, uSfTint * 0.72, dustS * 0.55);',
      '  vec3 sn = uSfTint * (0.90 + 0.14 * b2.r);',
      '  vec3 c = mix(rock, sn, snow);',
      '  // 林線以下：遠看成片的針葉林，樹冠間透出積雪',
      '  float fo = uSfCover * (1.0 - smoothstep(22.0, 92.0, q.y + (b1.r - 0.5) * 120.0)) * smoothstep(0.46, 0.66, vSfN.y) * smoothstep(0.40, 0.54, b1.r * 0.5 + b2.r * 0.5);',
      '  c = mix(c, mix(vec3(0.030, 0.050, 0.046), vec3(0.20, 0.24, 0.26), smoothstep(0.50, 0.78, b3.r)), fo * 0.86);',
      '  // 山體自身投影：烘焙日照可見度，陰影面只剩偏藍天光',
      '  c *= mix(vec3(0.40, 0.49, 0.64), vec3(1.0), vMt.x) * (1.0 - 0.30 * clamp(vMt.y * 1.4, 0.0, 1.0) * (1.0 - snow));',
      '  diffuseColor.rgb = c;',
      '  sfG = mix(gr, g1 * 0.45 + g2 * 0.5 + g3 * 0.18 * fine, snow * (1.0 - fo));',
      '  sfRoughMix = 1.0; sfRoughTo = mix(0.93, 0.80, snow);',
      '}',
    ].join('\n'),
    ground: [
      'vec3 sfG = vec3(0.0);',
      'float sfRoughMul = 1.0, sfRoughMix = 0.0, sfRoughTo = 0.9;',
      'if (uSfOn > 0.5) {',
      '  vec2 q = vSfP.xz;',
      '  float fade = 1.0 - smoothstep(25.0, 130.0, length(vViewPosition));',
      '  vec4 fine = texture2D(uSfA, q * 0.31);',
      '  vec4 mid = texture2D(uSfB, q * 0.085);',
      '  float mac = texture2D(uSfB, q * 0.011 + 0.4).r;',
      '  float k = 1.0 - 0.72 * uSfCover;',
      '  diffuseColor.rgb *= mix(vec3(1.0), vec3((0.55 + 0.90 * fine.r) * (0.60 + 0.80 * mid.r) * (0.72 + 0.56 * mac)), k);',
      '  // 雪面晶粒閃光',
      '  float sp = step(0.955, texture2D(uSfA, q * 1.7).a) * step(0.55, sfHash(floor(q * 7.0) + floor(normalize(vViewPosition).xy * 24.0)));',
      '  diffuseColor.rgb += sp * uSfCover * fade * 0.5;',
      '  sfG = vec3(fine.g - 0.502, 0.0, fine.b - 0.502) * 0.9 * fade * k + vec3(mid.g - 0.502, 0.0, mid.b - 0.502) * 1.5;',
      '}',
    ].join('\n'),
  }
  // 沖流帶：海面與沙灘共用同一節奏。每道浪衝上、退下各有遠近，沙子依「多久前被水蓋過」決定深淺
  const SWASH_GLSL = [
    'const float SW_T = 7.0;', // 一道浪的週期（秒）
    'const float SW_P = 0.30;', // 衝到最高點的時刻
    'const float SW_B = 1.5;', // 退到靜水線外的距離（公尺）
    'float swPhase(vec2 xz, float t) {',
    '  return t / SW_T + 0.36 * sin(xz.x * 0.021 + xz.y * 0.013) + 0.20 * sin(xz.y * 0.037 - xz.x * 0.017);',
    '}',
    'float swShape(float x) {',
    '  float d = x < SW_P ? (SW_P - x) / SW_P : (x - SW_P) / (1.0 - SW_P);',
    '  return 1.0 - d * d;',
    '}',
    'float swAmp(float n, vec2 xz) {',
    '  float a = 0.5 + 0.5 * sin(n * 2.399 + xz.x * 0.031 + xz.y * 0.019), b = 0.5 + 0.5 * sin(n * 4.13 + 1.3 - xz.x * 0.013 + xz.y * 0.047);',
    '  return 2.4 + 8.2 * a * sqrt(a) * (0.35 + 0.65 * b);',
    '}',
  ].join('\n')
  // l 為靜水線往岸上的距離（公尺），由幾何頂點給定
  function makeBeachMat(timeU, detailTex) {
    const mat = new THREE.MeshStandardMaterial({ color: '#d6b88e', roughness: 0.95, side: THREE.DoubleSide })
    const sf = getSurfaceTex()
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uBTime: timeU, uBDetail: { value: detailTex }, uBAgg: { value: sf.agg }, uBGrain: { value: sf.grain } })
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aShore;\nvarying float vShore;\nvarying vec3 vBP;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvShore = aShore;\nvBP = (modelMatrix * vec4(position, 1.0)).xyz;')
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uBTime;\nuniform sampler2D uBDetail, uBAgg, uBGrain;\nvarying float vShore;\nvarying vec3 vBP;\n' + SWASH_GLSL)
        .replace('#include <color_fragment>', [
          '#include <color_fragment>',
          'vec2 bq = vBP.xz;',
          'float bDist = length(vViewPosition);',
          'vec4 bFine = texture2D(uBAgg, bq * 0.62), bMid = texture2D(uBGrain, bq * 0.16);',
          'vec3 bMac = texture2D(uBDetail, bq * 0.013).rgb;',
          'float edge = (texture2D(uBDetail, bq * 0.045).r - 0.5) * 4.2 + (texture2D(uBDetail, bq * 0.17).g - 0.5) * 1.3;',
          'float L = vShore + edge;',
          'float ph = swPhase(bq, uBTime), n0 = floor(ph), x0 = ph - n0;',
          '// 往回看 5 道浪，找出最近一次被水蓋過的時間',
          'float since = 99.0, line = 0.0;',
          'for (int k = 0; k < 5; k++) {',
          '  float fk = float(k), top = swAmp(n0 - fk, bq);',
          '  float u = (L + SW_B) / (top + SW_B);',
          '  if (u < 1.0) {',
          '    float r = sqrt(clamp(1.0 - u, 0.0, 1.0));',
          '    float xin = SW_P * (1.0 - r), xout = SW_P + (1.0 - SW_P) * r;',
          '    float age = (x0 + fk - xout) * SW_T;',
          '    if (k == 0 && x0 < xin) age = 99.0;',
          '    since = min(since, max(0.0, age));',
          '  }',
          '  // 每道浪最高處留下的一線殘沫',
          '  float old = (x0 + fk - SW_P) * SW_T;',
          '  if (old > 0.0) line = max(line, exp(-pow((L - top + 0.12) / 0.16, 2.0)) * exp(-old / 5.0));',
          '}',
          'if (vShore < 0.0) since = min(since, 0.6);',
          'float front = -SW_B + (swAmp(n0, bq) + SW_B) * swShape(x0);',
          'float cover = smoothstep(0.0, 0.25, front - L);',
          'float damp = exp(-since / 10.0);', // 沙色變深，約半分鐘乾回原色
          'float gloss = max(cover, exp(-since / 2.6));', // 水膜反光消退較快
          '// 乾沙：顆粒、風紋、乾濕不均的色塊',
          'float bFade = 1.0 - smoothstep(20.0, 90.0, bDist);',
          'float ripple = sin((vShore + (bMac.r - 0.5) * 16.0 + (bMid.r - 0.5) * 1.4) * 9.0) * smoothstep(5.0, 11.0, vShore) * (1.0 - smoothstep(10.0, 34.0, bDist));',
          'vec3 dry = diffuseColor.rgb * (0.80 + 0.40 * bMid.r) * (0.80 + 0.40 * bMac.g) * mix(1.0, 0.62 + 0.76 * bFine.r, bFade) * (1.0 + 0.07 * ripple);',
          'vec3 wetC = dry * vec3(0.40, 0.36, 0.35);',
          'diffuseColor.rgb = mix(dry, wetC, smoothstep(0.02, 0.75, damp));',
          '// 水膜與泡沫',
          'float lace = texture2D(uBDetail, bq * 0.21 + vec2(uBTime * 0.012, 0.0)).g * 0.55 + texture2D(uBDetail, bq * 0.53).r * 0.45;',
          'float rise = 1.0 - smoothstep(SW_P, 0.75, x0);',
          'float head = cover * (1.0 - smoothstep(0.15, 0.5 + 1.1 * rise, front - L));',
          'float web = cover * smoothstep(0.50 + 0.10 * (1.0 - rise), 0.62 + 0.08 * (1.0 - rise), lace) * (0.35 + 0.55 * rise);',
          'float bFoam = clamp(max(head * smoothstep(0.30, 0.52, lace + 0.16 * rise), max(web, line * smoothstep(0.42, 0.60, lace) * 0.8)), 0.0, 1.0);',
          'diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.72, 0.88, 0.92), cover * 0.8);',
        ].join('\n'))
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(0.95, 0.62, damp), mix(0.16, 0.07, cover), gloss * (1.0 - bFoam));')
        .replace('#include <normal_fragment_maps>', [
          '#include <normal_fragment_maps>',
          'vec3 bN = normalize((vec4(normal, 0.0) * viewMatrix).xyz);',
          'if (bN.y < 0.0) bN = -bN;',
          'float bDry = (1.0 - gloss);',
          'vec2 bG = (vec2(bMid.g, bMid.b) - 0.502) * 0.6 * bDry + (vec2(bFine.g, bFine.b) - 0.502) * 0.7 * bFade * bDry;',
          'vec2 bw = texture2D(uBDetail, bq * 0.35 + uBTime * vec2(0.03, 0.02)).rg - 0.5;',
          'bG += bw * 0.10 * cover;',
          'normal = normalize((viewMatrix * vec4(normalize(bN - vec3(bG.x, 0.0, bG.y)), 0.0)).xyz);',
        ].join('\n'))
        .replace('#include <opaque_fragment>', [
          'outgoingLight = min(outgoingLight, vec3(48.0));',
          '// 泡沫與淺水用海面著色器的同一組顏色，兩片網格才接得起來',
          'float shal = cover * (1.0 - smoothstep(1.2, 6.5, vShore));',
          'outgoingLight = mix(outgoingLight, vec3(0.150, 0.066, 0.046) + reflectedLight.indirectSpecular, shal * 0.92);',
          'outgoingLight = mix(outgoingLight, vec3(0.95, 0.74, 0.60), bFoam * 0.86);',
          '#include <opaque_fragment>',
        ].join('\n'))
    }
    mat.customProgramCacheKey = () => 'beach-swash'
    return mat
  }
  const surfaceOn = { value: qualityCfg.surface === false ? 0 : 1 }
  const surfaceTime = { value: 0 }
  // 整場下雨的賽道（東京）：石材與金屬共用的淋濕程度，建場時設定；動態天氣另由 uWxWet 疊加
  const venueWet = { value: 0 }
  function applySurface(mat, kind, opts = {}) {
    const tex = getSurfaceTex()
    const uni = {
      uSfA: { value: tex.agg },
      uSfB: { value: tex.grain },
      uSfTint: { value: new THREE.Color(opts.tint || '#888888') },
      uSfScale: { value: opts.scale || 1 },
      uSfCover: { value: opts.cover || 0 },
      uSfWet: opts.wet === undefined ? venueWet : { value: opts.wet },
      uSfExpo: { value: opts.expo === undefined ? 1 : opts.expo }, // 淋雨程度：棚下 < 1
      uSfTime: surfaceTime,
      uSfOn: surfaceOn,
    }
    const local = kind === 'stone' || kind === 'metal' // 有分區濕痕；其餘維持整片變暗
    const wetColor = kind === 'road' ? '' : local ? '\ndiffuseColor.rgb *= 1.0 - ' + (kind === 'stone' ? '0.34' : '0.14') + ' * sfSoak;' : '\ndiffuseColor.rgb *= 1.0 - 0.24 * uWxWet;'
    const wetRough = kind === 'road' ? '' : local ? '\nroughnessFactor = max(0.04, mix(roughnessFactor * (1.0 - 0.34 * sfSoak), 0.12, sfFilm));' : '\nroughnessFactor = max(0.04, roughnessFactor * (1.0 - 0.34 * uWxWet));'
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uni)
      wxAttach(sh)
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSfP, vSfN;' + (kind === 'road' ? '\nattribute float aWxLine;\nvarying float vWxLine;' : kind === 'mountain' ? '\nattribute vec2 aMt;\nvarying vec2 vMt;' : ''))
        .replace('#include <begin_vertex>', [
          '#include <begin_vertex>',
          'vec4 sfW = vec4(transformed, 1.0);',
          'vec3 sfNrm = objectNormal;',
          '#ifdef USE_INSTANCING',
          'sfW = instanceMatrix * sfW;',
          'sfNrm = mat3(instanceMatrix) * sfNrm;',
          '#endif',
          'vSfP = (modelMatrix * sfW).xyz;',
          'vSfN = normalize(mat3(modelMatrix) * sfNrm + vec3(0.0, 1e-5, 0.0));',
        ].concat(kind === 'road' ? ['vWxLine = aWxLine;'] : kind === 'mountain' ? ['vMt = aMt;'] : []).join('\n'))
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + SURFACE_DECL + (kind === 'road' ? '\nvarying float vWxLine;' : kind === 'mountain' ? '\nvarying vec2 vMt;' : ''))
        .replace('#include <color_fragment>', '#include <color_fragment>\n' + SURFACE_GLSL[kind] + wetColor)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(mix(roughnessFactor * sfRoughMul, sfRoughTo, sfRoughMix), 0.04, 1.0);' + wetRough)
        // 光滑水膜的高光可能超過半浮點上限（65504）變成 Inf，調色後成為黑點
        .replace('#include <opaque_fragment>', 'outgoingLight = min(outgoingLight, vec3(48.0));\n#include <opaque_fragment>')
        .replace('#include <normal_fragment_maps>', [
          '#include <normal_fragment_maps>',
          'vec3 sfNw = (vec4(normal, 0.0) * viewMatrix).xyz;',
          '// 退化三角形的法線為零，正規化會產生 NaN',
          'if (!(dot(sfNw, sfNw) > 0.5)) sfNw = vec3(0.0, 1.0, 0.0);',
          'normal = normalize((viewMatrix * vec4(sfNw - (sfG - sfNw * dot(sfG, sfNw)), 0.0)).xyz);',
        ].join('\n'))
    }
    if (kind === 'mountain') {
      // 高山霧：谷底濃、山頂淡，遠峰仍保有明暗層次
      const base = mat.onBeforeCompile
      mat.onBeforeCompile = (sh) => {
        base(sh)
        sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', [
          'float mtF = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);',
          'mtF *= mix(0.92, 0.50, smoothstep(-20.0, 230.0, vSfP.y));',
          'gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor * vec3(0.80, 0.90, 1.0), mtF);',
        ].join('\n'))
      }
    }
    mat.customProgramCacheKey = () => 'surface-' + kind
    return mat
  }

  function getAsphaltPbr(night) {
    const key = night ? 'pbr_asphalt_night_v2' : 'pbr_asphalt_day_v2'
    return makeCoupledPbrMaps(key, 512, 512, (gA, gR, gB, _e, w, h) => {
      const imgA = gA.createImageData(w, h)
      const imgR = gR.createImageData(w, h)
      const imgB = gB.createImageData(w, h)
      const dA = imgA.data, dR = imgR.data, dB = imgB.data
      const baseR = night ? 20 : 72
      const baseG = night ? 25 : 77
      const baseB = night ? 35 : 86
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const nx = x / w
          const n = fbm2(x * 0.024, y * 0.014) - 0.5
          const micro = (vnoise2(x * 0.19, y * 0.19) - 0.5) * 14
          const groove = Math.exp(-Math.pow((nx - 0.30) / 0.11, 2)) + Math.exp(-Math.pow((nx - 0.70) / 0.11, 2))
          const puddle = night ? Math.max(0, fbm2(x * 0.018 + 7.1, y * 0.012 + 3.4) - 0.44) * 2.2 : 0
          const darkGroove = groove * (night ? 8 : 14)
          const delta = n * 24 + micro - darkGroove
          const idx = (y * w + x) * 4
          dA[idx] = Math.max(0, Math.min(255, baseR + delta))
          dA[idx + 1] = Math.max(0, Math.min(255, baseG + delta))
          dA[idx + 2] = Math.max(0, Math.min(255, baseB + delta))
          dA[idx + 3] = 255

          // 賽車輪胎行駛帶比外側更油亮；夜晚微雨積水處粗糙度低至 ~0.11 產生倒影
          let rough = night
            ? (130 - groove * 48 - Math.min(95, puddle * 105) + (vnoise2(x * 0.19, y * 0.19) - 0.5) * 20)
            : (212 - groove * 96 + (vnoise2(x * 0.19, y * 0.19) - 0.5) * 28)
          rough = Math.max(24, Math.min(245, rough))
          dR[idx] = dR[idx + 1] = dR[idx + 2] = rough
          dR[idx + 3] = 255

          const bump = Math.max(0, Math.min(255, 128 + micro * 5.2 * (1 - groove * 0.45 - Math.min(0.6, puddle * 0.7))))
          dB[idx] = dB[idx + 1] = dB[idx + 2] = bump
          dB[idx + 3] = 255
        }
      }
      gA.putImageData(imgA, 0, 0)
      gR.putImageData(imgR, 0, 0)
      gB.putImageData(imgB, 0, 0)
      const aoL = gA.createLinearGradient(0, 0, 34, 0)
      aoL.addColorStop(0, 'rgba(10,12,16,0.55)')
      aoL.addColorStop(1, 'rgba(10,12,16,0)')
      gA.fillStyle = aoL; gA.fillRect(0, 0, 34, h)
      const aoR = gA.createLinearGradient(w - 34, 0, w, 0)
      aoR.addColorStop(0, 'rgba(10,12,16,0)')
      aoR.addColorStop(1, 'rgba(10,12,16,0.55)')
      gA.fillStyle = aoR; gA.fillRect(w - 34, 0, 34, h)
      gA.fillStyle = night ? '#94a3b8' : '#eef2f6'
      gA.fillRect(20, 0, 8, h)
      gA.fillRect(w - 28, 0, 8, h)
      gR.fillStyle = '#999999'
      gR.fillRect(20, 0, 8, h)
      gR.fillRect(w - 28, 0, 8, h)
    }, 1, 1)
  }

  function getArmcoPbr(type) {
    return makeCoupledPbrMaps('pbr_armco_v2_' + type, 1024, 256, (gA, gR, gB, gE, w, h) => {
      const c1 = type === 'macau' ? [229, 184, 50] : type === 'neon' ? [15, 23, 42] : type === 'orangewhite' ? [249, 115, 22] : [220, 38, 38]
      const c2 = type === 'macau' ? [20, 23, 29] : type === 'neon' ? [28, 25, 68] : [241, 245, 249]
      const segs = 4
      const sw = w / segs
      const imgA = gA.createImageData(w, h)
      const imgR = gR.createImageData(w, h)
      const imgB = gB.createImageData(w, h)
      const dA = imgA.data, dR = imgR.data, dB = imgB.data
      for (let y = 0; y < h; y++) {
        const ny = y / h
        const wave = Math.sin(ny * Math.PI * 4.5)
        const slope = (0.5 - ny) * 0.14
        for (let x = 0; x < w; x++) {
          const panel = Math.floor(x / sw)
          const base = panel % 2 === 0 ? c1 : c2
          const dirt = (fbm2(x * 0.04, y * 0.06) - 0.5) * 18
          const shade = 1 + wave * 0.22 + slope
          const idx = (y * w + x) * 4
          dA[idx] = Math.max(0, Math.min(255, base[0] * shade + dirt))
          dA[idx + 1] = Math.max(0, Math.min(255, base[1] * shade + dirt))
          dA[idx + 2] = Math.max(0, Math.min(255, base[2] * shade + dirt))
          dA[idx + 3] = 255
          const rVal = Math.max(50, Math.min(180, 86 + (fbm2(x * 0.05, y * 0.05) - 0.5) * 52))
          dR[idx] = dR[idx + 1] = dR[idx + 2] = rVal
          dR[idx + 3] = 255
          const bVal = Math.max(0, Math.min(255, 128 + wave * 88))
          dB[idx] = dB[idx + 1] = dB[idx + 2] = bVal
          dB[idx + 3] = 255
        }
      }
      gA.putImageData(imgA, 0, 0)
      gR.putImageData(imgR, 0, 0)
      gB.putImageData(imgB, 0, 0)
      for (let i = 0; i < segs; i++) {
        gA.fillStyle = 'rgba(0,0,0,0.48)'; gA.fillRect(i * sw, 0, 3, h)
        gB.fillStyle = '#181818'; gB.fillRect(i * sw, 0, 3, h)
        gA.fillStyle = 'rgba(15,18,24,0.68)'
        gB.fillStyle = '#202020'
        for (const by of [0.22, 0.50, 0.78]) {
          gA.beginPath(); gA.arc(i * sw + 16, h * by, 4, 0, Math.PI * 2); gA.arc(i * sw + sw - 16, h * by, 4, 0, Math.PI * 2); gA.fill()
          gB.beginPath(); gB.arc(i * sw + 16, h * by, 4, 0, Math.PI * 2); gB.arc(i * sw + sw - 16, h * by, 4, 0, Math.PI * 2); gB.fill()
        }
      }
      for (let i = 0; i < 8; i++) {
        const sx = (i * 137) % w, sy = h * 0.44 + (i % 3) * 10, sw2 = 48 + (i % 4) * 24
        gA.fillStyle = 'rgba(12,14,18,0.24)'; gA.fillRect(sx, sy, sw2, 5)
        gR.fillStyle = '#e0e0e0'; gR.fillRect(sx, sy, sw2, 5)
      }
      const grime = gA.createLinearGradient(0, h * 0.72, 0, h)
      grime.addColorStop(0, 'rgba(12,14,18,0)')
      grime.addColorStop(1, 'rgba(12,14,18,0.45)')
      gA.fillStyle = grime; gA.fillRect(0, h * 0.72, w, h * 0.28)
      if (gE) {
        gE.fillStyle = '#000000'; gE.fillRect(0, 0, w, h)
        if (type === 'neon') {
          gA.fillStyle = '#38bdf8'; gA.fillRect(0, h * 0.45, w * 0.5, 14)
          gA.fillStyle = '#ec4899'; gA.fillRect(w * 0.5, h * 0.45, w * 0.5, 14)
          gE.fillStyle = '#38bdf8'; gE.fillRect(0, h * 0.45, w * 0.5, 14)
          gE.fillStyle = '#ec4899'; gE.fillRect(w * 0.5, h * 0.45, w * 0.5, 14)
        }
      }
    }, 1, 1, type === 'neon')
  }

  function getKerbPbr(type) {
    return makeCoupledPbrMaps('pbr_kerb_v1_' + type, 256, 64, (gA, gR, gB, _e, w, h) => {
      const c1 = type === 'macau' ? '#eab308' : type === 'neon' ? '#38bdf8' : '#dc2626'
      const c2 = type === 'macau' ? '#14171c' : type === 'neon' ? '#0f172a' : '#f1f5f9'
      for (let i = 0; i < 4; i++) {
        gA.fillStyle = i % 2 === 0 ? c1 : c2
        gA.fillRect(i * (w / 4), 0, w / 4, h)
      }
      for (let y = 0; y < h; y += 8) {
        gB.fillStyle = y % 16 === 0 ? '#d8d8d8' : '#787878'
        gB.fillRect(0, y, w, 6)
      }
      gR.fillStyle = '#b8b8b8'; gR.fillRect(0, 0, w, h)
    }, 1, 1)
  }

  // 澳門填海台地街道貼圖：沿路大道＋人行道＋橫街＋縱向幹道＋街廓綠地（y 方向每 57 m 重複）
  function getMacauStreetTex() {
    const t = makeCanvasTex('macau_street_v1', 512, 512, (c, w, h) => {
      c.fillStyle = '#7f838a'
      c.fillRect(0, 0, w, h)
      for (let k = 0; k < 160; k++) {
        c.globalAlpha = 0.12
        c.fillStyle = k % 2 ? '#6c7078' : '#9a9da2'
        c.fillRect(((k * 97) % 460) + 30, (k * 53) % 500, 24 + (k % 5) * 9, 14 + (k % 4) * 8)
      }
      c.globalAlpha = 1
      // 街廓綠地
      c.fillStyle = '#5f8447'
      c.fillRect(96, 96, 176, 130)
      c.fillRect(340, 300, 150, 150)
      c.fillStyle = '#4c6e38'
      c.fillRect(104, 104, 160, 114)
      // 縱向幹道與橫街（柏油）
      c.fillStyle = '#3b3f46'
      c.fillRect(287, 0, 36, h)
      c.fillRect(86, 0, w - 86, 64)
      c.fillRect(86, 256, w - 86, 36)
      // 大道（柏油）、車道線、人行道、路緣
      c.fillRect(0, 0, 66, h)
      c.fillStyle = '#e9e6dc'
      for (let y = 0; y < h; y += 40) c.fillRect(31, y, 4, 22)
      c.fillRect(2, 0, 3, h)
      c.fillStyle = '#b9b7ae'
      c.fillRect(66, 0, 20, h)
      c.fillStyle = '#e9e6dc'
      c.fillRect(65, 0, 2, h)
      // 斑馬線
      for (let k = 0; k < 8; k++) c.fillRect(92 + k * 9, 4, 5, 56)
      for (let x = 100; x < w; x += 44) {
        c.fillRect(x, 30, 20, 3)
        c.fillRect(x, 272, 20, 3)
      }
      for (let y = 20; y < h; y += 44) c.fillRect(303, y, 3, 20)
    }, 1, 0.5)
    t.wrapS = THREE.ClampToEdgeWrapping
    return t
  }

  // 澳門擋土牆立面圖集（5 格，每格 800×512 ＝ 約 11.5 m × 6 m，自地面向上；磁磚 ≈0.28 m）
  function getMacauPanelTex() {
    return makeCanvasTex('macau_wall_panels_v2', 4000, 512, (c, w, h) => {
      const CW = 800
      const rnd = (a, b) => {
        const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
        return v - Math.floor(v)
      }
      const blues = ['#2d5aa0', '#35639f', '#2a4f8c', '#3f72b5']
      const tile = (x, y, tw, th, k, motif) => {
        c.fillStyle = '#f1eee3'
        c.fillRect(x, y, tw, th)
        c.fillStyle = blues[k % 4]
        const mx = x + tw / 2, my = y + th / 2
        if (motif === 0) {
          for (const [ox, oy] of [[-5, 0], [5, 0], [0, -6], [0, 6]]) { c.beginPath(); c.ellipse(mx + ox, my + oy, 4, 4.5, 0, 0, 7); c.fill() }
          c.fillStyle = '#f1eee3'; c.beginPath(); c.arc(mx, my, 2.6, 0, 7); c.fill()
        } else {
          c.beginPath(); c.moveTo(mx, my - 8); c.lineTo(mx + 7, my); c.lineTo(mx, my + 8); c.lineTo(mx - 7, my); c.closePath(); c.fill()
          c.fillStyle = '#f1eee3'; c.beginPath(); c.arc(mx, my, 2.8, 0, 7); c.fill()
          c.fillStyle = blues[(k + 1) % 4]; c.fillRect(x + 1, y + 1, 3, 3); c.fillRect(x + tw - 4, y + th - 4, 3, 3)
        }
        c.fillStyle = 'rgba(80,60,30,' + (rnd(k, 7) * 0.08).toFixed(3) + ')'
        c.fillRect(x, y, tw, th)
        c.strokeStyle = 'rgba(190,184,166,0.9)'
        c.lineWidth = 1
        c.strokeRect(x + 0.5, y + 0.5, tw - 1, th - 1)
      }
      const weather = (x0, amt) => {
        const g = c.createLinearGradient(0, h - 140, 0, h)
        g.addColorStop(0, 'rgba(40,32,24,0)')
        g.addColorStop(1, 'rgba(40,32,24,' + (0.38 * amt).toFixed(2) + ')')
        c.fillStyle = g
        c.fillRect(x0, h - 140, CW, 140)
        for (let k = 0; k < 40; k++) {
          const sx = x0 + rnd(k, x0) * CW, sy = rnd(k, 3) * h * 0.5
          const gg = c.createLinearGradient(0, sy, 0, sy + 160 + rnd(k, 4) * 200)
          gg.addColorStop(0, 'rgba(30,26,20,0.0)')
          gg.addColorStop(0.3, 'rgba(30,26,20,' + (0.07 * amt).toFixed(3) + ')')
          gg.addColorStop(1, 'rgba(30,26,20,0)')
          c.fillStyle = gg
          c.fillRect(sx, sy, 2 + rnd(k, 5) * 3, 360)
        }
        for (let k = 0; k < 260; k++) {
          c.fillStyle = 'rgba(' + (rnd(k, 8) < 0.5 ? '20,16,10' : '240,232,214') + ',' + (0.05 + rnd(k, 9) * 0.07).toFixed(2) + ')'
          c.fillRect(x0 + rnd(k, 10) * CW, rnd(k, 11) * h, 2 + rnd(k, 12) * 6, 1 + rnd(k, 13) * 4)
        }
      }
      // 0: 藍白磁磚（0.25×0.29 m 小磚，兩磚寬藍邊框＋內線框，中央格式花磚）
      {
        const x0 = 0, tw = 20, th = 24
        for (let r = 0; r * th < h; r++) for (let col = 0; col < 40; col++) {
          const x = x0 + col * tw, y = h - (r + 1) * th
          const border = col < 2 || col >= 38 || r < 2
          const inner = col === 2 || col === 37 || r === 2
          if (border) {
            c.fillStyle = '#26467c'
            c.fillRect(x, y, tw, th)
            c.fillStyle = 'rgba(241,238,227,0.9)'
            c.beginPath(); c.arc(x + tw / 2, y + th / 2, 3.2 + ((col + r) % 2), 0, 7); c.fill()
            c.strokeStyle = 'rgba(15,30,60,0.8)'; c.strokeRect(x + 0.5, y + 0.5, tw - 1, th - 1)
          } else if (inner) {
            c.fillStyle = '#f1eee3'; c.fillRect(x, y, tw, th)
            c.fillStyle = '#3a6bb0'; c.fillRect(x, y + th / 2 - 3, tw, 6)
          } else tile(x, y, tw, th, col * 7 + r, (col + r) % 2)
        }
        weather(x0, 1)
      }
      // 1: 赭色灰泥拱窗（拱圈石框、內縮 reveal 陰影、綠色百葉窗扇、窗台、底部磁磚腰帶）
      {
        const x0 = CW
        c.fillStyle = '#d3a566'
        c.fillRect(x0, 0, CW, h)
        for (let k = 0; k < 420; k++) {
          c.fillStyle = 'rgba(' + (rnd(k, 20) < 0.5 ? '120,80,40' : '250,226,180') + ',' + (0.05 + rnd(k, 21) * 0.08).toFixed(2) + ')'
          c.fillRect(x0 + rnd(k, 22) * CW, rnd(k, 23) * h, 4 + rnd(k, 24) * 10, 3 + rnd(k, 25) * 6)
        }
        for (const cxm of [200, 600]) {
          const ax = x0 + cxm, bw = 118, base = 380, spring = 220
          const arch = (rad, bot) => { c.beginPath(); c.moveTo(ax - rad, bot); c.lineTo(ax - rad, spring); c.arc(ax, spring, rad, Math.PI, 0); c.lineTo(ax + rad, bot); c.closePath() }
          c.fillStyle = '#efe4cc'; arch(bw + 22, base + 14); c.fill()
          c.fillStyle = '#3b2a1e'; arch(bw, base); c.fill()
          c.fillStyle = '#5b4332'; arch(bw - 16, base); c.fill()
          const sg = c.createLinearGradient(0, spring - bw, 0, base)
          sg.addColorStop(0, 'rgba(0,0,0,0.55)'); sg.addColorStop(0.5, 'rgba(0,0,0,0.1)'); sg.addColorStop(1, 'rgba(0,0,0,0.0)')
          c.fillStyle = sg; arch(bw - 16, base); c.fill()
          for (const sx of [-1, 1]) {
            const lx = sx < 0 ? ax - bw + 18 : ax + 4
            c.fillStyle = '#3f6a4a'; c.fillRect(lx, spring - 40, bw - 22, base - spring + 40 - 4)
            c.strokeStyle = 'rgba(15,40,25,0.9)'; c.strokeRect(lx + 0.5, spring - 39.5, bw - 23, base - spring + 35)
            for (let y = spring - 34; y < base - 8; y += 8) { c.fillStyle = 'rgba(190,225,190,0.28)'; c.fillRect(lx + 4, y, bw - 30, 2); c.fillStyle = 'rgba(0,0,0,0.28)'; c.fillRect(lx + 4, y + 3, bw - 30, 2) }
          }
          c.fillStyle = '#efe4cc'; c.fillRect(ax - bw - 28, base + 10, 2 * bw + 56, 16)
          c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(ax - bw - 28, base + 26, 2 * bw + 56, 6)
          c.fillStyle = 'rgba(0,0,0,0.3)'; c.fillRect(ax - bw, spring - 2, 12, base - spring)
        }
        for (let r = 0; r < 3; r++) for (let col = 0; col < 40; col++) tile(x0 + col * 20, h - (r + 1) * 24, 20, 24, col * 5 + r, (col + r) % 2)
        c.fillStyle = '#26467c'; c.fillRect(x0, h - 3 * 24 - 5, CW, 5)
        weather(x0, 1.1)
      }
      // 2: 復古旅遊海報壁畫（分層海浪、燈塔、日輪；磚縫與剝落透出）
      {
        const x0 = CW * 2
        c.fillStyle = '#e9ddc0'
        c.fillRect(x0, 0, CW, h)
        const sky = c.createLinearGradient(0, 0, 0, h - 150)
        sky.addColorStop(0, '#d9a45b'); sky.addColorStop(0.55, '#ecc489'); sky.addColorStop(1, '#f2e2bf')
        c.fillStyle = sky; c.fillRect(x0 + 22, 18, CW - 44, h - 36)
        c.save()
        c.beginPath(); c.rect(x0 + 22, 18, CW - 44, h - 36); c.clip()
        const sx = x0 + 250, sy = h - 270
        for (let k = 0; k < 22; k++) { const a = (k / 22) * Math.PI; c.strokeStyle = 'rgba(196,98,58,0.35)'; c.lineWidth = 5; c.beginPath(); c.moveTo(sx + Math.cos(a + Math.PI) * 80, sy + Math.sin(a + Math.PI) * 80); c.lineTo(sx + Math.cos(a + Math.PI) * 190, sy + Math.sin(a + Math.PI) * 190); c.stroke() }
        c.fillStyle = '#c4623a'; c.beginPath(); c.arc(sx, sy, 72, 0, 7); c.fill()
        c.fillStyle = '#d98a52'; c.beginPath(); c.arc(sx, sy, 56, 0, 7); c.fill()
        // 岬角與燈塔
        c.fillStyle = '#4a5a52'; c.beginPath(); c.moveTo(x0 + 520, h - 150); c.quadraticCurveTo(x0 + 620, h - 250, x0 + 780, h - 215); c.lineTo(x0 + 780, h - 150); c.fill()
        c.fillStyle = '#f2ead6'; c.beginPath(); c.moveTo(x0 + 628, h - 232); c.lineTo(x0 + 646, h - 232); c.lineTo(x0 + 642, h - 380); c.lineTo(x0 + 632, h - 380); c.fill()
        c.fillStyle = '#c4623a'; c.fillRect(x0 + 631, h - 318, 14, 20); c.fillRect(x0 + 629, h - 270, 17, 16)
        c.fillStyle = '#1f3a5a'; c.fillRect(x0 + 629, h - 392, 16, 12)
        c.fillStyle = 'rgba(255,240,190,0.6)'; c.beginPath(); c.moveTo(x0 + 637, h - 386); c.lineTo(x0 + 400, h - 420); c.lineTo(x0 + 400, h - 350); c.fill()
        // 分層海浪
        const waves = [['#5f9a98', 150, 10, 0.045], ['#3b7c82', 118, 13, 0.04], ['#2f6370', 82, 15, 0.05], ['#1f3a5a', 46, 18, 0.042]]
        waves.forEach(([col, base, amp, fr], wi) => {
          c.fillStyle = col
          c.beginPath(); c.moveTo(x0, h)
          for (let x = 0; x <= CW; x += 8) c.lineTo(x0 + x, h - base + Math.sin(x * fr + wi * 1.7) * amp)
          c.lineTo(x0 + CW, h); c.fill()
          c.strokeStyle = 'rgba(242,234,214,0.75)'; c.lineWidth = 3
          c.beginPath()
          for (let x = 0; x <= CW; x += 8) c[x ? 'lineTo' : 'moveTo'](x0 + x, h - base + Math.sin(x * fr + wi * 1.7) * amp)
          c.stroke()
        })
        // 帆船
        c.fillStyle = '#f2ead6'; c.beginPath(); c.moveTo(x0 + 395, h - 205); c.lineTo(x0 + 395, h - 275); c.lineTo(x0 + 440, h - 208); c.fill()
        c.fillStyle = '#c4623a'; c.beginPath(); c.moveTo(x0 + 450, h - 208); c.lineTo(x0 + 450, h - 262); c.lineTo(x0 + 480, h - 210); c.fill()
        c.fillStyle = '#1f3a5a'; c.fillRect(x0 + 385, h - 206, 100, 8)
        c.restore()
        c.fillStyle = '#1f3a5a'; c.textAlign = 'center'
        c.font = 'bold 54px Georgia,serif'; c.fillText('MAR E LUZ', x0 + 330, h - 20)
        c.font = '22px Georgia,serif'; c.fillStyle = '#7a3a22'; c.fillText('COSTA DO SOL · 1962', x0 + 640, h - 26)
        c.strokeStyle = '#7a3a22'; c.lineWidth = 3; c.strokeRect(x0 + 22, 18, CW - 44, h - 36)
        // 磚縫與剝落：把磚紋壓在畫面上
        c.strokeStyle = 'rgba(60,44,30,0.2)'; c.lineWidth = 1.5
        for (let y = 0, r = 0; y < h; y += 11, r++) { c.beginPath(); c.moveTo(x0, y); c.lineTo(x0 + CW, y); c.stroke(); for (let x = (r % 2) * 10; x < CW; x += 20) { c.beginPath(); c.moveTo(x0 + x, y); c.lineTo(x0 + x, y + 11); c.stroke() } }
        for (let k = 0; k < 16; k++) { c.fillStyle = 'rgba(205,184,148,0.88)'; c.beginPath(); c.ellipse(x0 + rnd(k, 30) * CW, rnd(k, 31) * h, 14 + rnd(k, 32) * 46, 8 + rnd(k, 33) * 24, rnd(k, 34) * 3, 0, 7); c.fill() }
        weather(x0, 1.4)
      }
      // 3, 4: 贊助板（金屬框、鉚釘、褪色），貼在牆面 0.8–2.9 m 帶
      const boards = [['COSTA AZUL', 'SEGUROS · 保險', '#0f2a5c', '#ffd166'], ['PORTO DOURADO', 'CAFÉ · 咖啡', '#3a1218', '#ffe9b0']]
      boards.forEach(([t1, t2, bg, fg], bi) => {
        const x0 = CW * (3 + bi), by0 = 265, by1 = 444
        c.fillStyle = '#d6d0c0'; c.fillRect(x0, 0, CW, h)
        for (let k = 0; k < 200; k++) { c.fillStyle = 'rgba(70,60,45,0.08)'; c.fillRect(x0 + rnd(k, 40 + bi) * CW, rnd(k, 41) * h, 6, 3) }
        c.fillStyle = bg; c.fillRect(x0 + 20, by0, CW - 40, by1 - by0)
        c.strokeStyle = fg; c.lineWidth = 5; c.strokeRect(x0 + 32, by0 + 12, CW - 64, by1 - by0 - 24)
        c.fillStyle = '#9aa3ad'
        for (const [rx, ry] of [[28, by0 + 8], [CW - 28, by0 + 8], [28, by1 - 8], [CW - 28, by1 - 8]]) { c.beginPath(); c.arc(x0 + rx, ry, 4, 0, 7); c.fill() }
        c.fillStyle = fg; c.textAlign = 'center'
        c.font = 'bold 56px system-ui,sans-serif'; c.fillText(t1, x0 + CW / 2, by0 + 86)
        c.font = 'bold 34px system-ui,sans-serif'; c.fillText(t2, x0 + CW / 2, by0 + 140)
        c.fillStyle = 'rgba(255,255,255,0.07)'; c.fillRect(x0 + 20, by0, CW - 40, 30)
        weather(x0, 0.7)
      })
    })
  }

  // 澳門小廣場：葡式黑白波浪碎石路鋪面＋圓形噴泉＋外框
  function getMacauPlazaTex() {
    return makeCanvasTex('macau_plaza_v1', 1024, 384, (c, w, h) => {
      c.fillStyle = '#efe9da'
      c.fillRect(0, 0, w, h)
      c.fillStyle = '#25272c'
      for (let y = 0; y < h; y += 16) {
        for (let x = 0; x < w; x += 16) {
          const wv = Math.sin(x * 0.045 + y * 0.03) * 8
          if ((Math.floor((y + wv) / 16) + Math.floor(x / 16)) % 2 === 0) c.fillRect(x, y, 16, 16)
        }
      }
      c.fillStyle = '#efe9da'
      c.beginPath()
      c.arc(w / 2, h / 2, 128, 0, 7)
      c.fill()
      c.fillStyle = '#9a9488'
      c.beginPath()
      c.arc(w / 2, h / 2, 100, 0, 7)
      c.fill()
      c.fillStyle = '#3a78b8'
      c.beginPath()
      c.arc(w / 2, h / 2, 82, 0, 7)
      c.fill()
      c.fillStyle = '#dfeaf5'
      c.beginPath()
      c.arc(w / 2, h / 2, 18, 0, 7)
      c.fill()
      c.strokeStyle = '#8f8a7e'
      c.lineWidth = 12
      c.strokeRect(6, 6, w - 12, h - 12)
    })
  }

  function getStoneWallPbr() {
    return makeCoupledPbrMaps('pbr_stone_wall_v2', 512, 256, (gA, gR, gB, _e, w, h) => {
      const rows = 8
      const rh = h / rows
      const imgA = gA.createImageData(w, h)
      const imgR = gR.createImageData(w, h)
      const imgB = gB.createImageData(w, h)
      const dA = imgA.data, dR = imgR.data, dB = imgB.data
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
          const seep = Math.max(0, fbm2(x * 0.025, y * 0.008) - 0.52) * 2.1
          const idx = (y * w + x) * 4
          dA[idx] = Math.max(0, Math.min(255, (tone + warm + grain + bevel) * m * (1 - seep * 0.16) - topMoss))
          dA[idx + 1] = Math.max(0, Math.min(255, (tone + 2 + grain + bevel) * m * (1 - seep * 0.14) - topMoss * 0.3))
          dA[idx + 2] = Math.max(0, Math.min(255, (tone - warm + grain + bevel) * m * (1 - seep * 0.12) - topMoss))
          dA[idx + 3] = 255
          const rVal = Math.max(66, Math.min(238, 212 - seep * 135 + grain * 1.1))
          dR[idx] = dR[idx + 1] = dR[idx + 2] = rVal
          dR[idx + 3] = 255
          const bVal = isMortar ? 32 : Math.max(60, Math.min(250, 162 + grain * 2.5 + bevel * 3.0))
          dB[idx] = dB[idx + 1] = dB[idx + 2] = bVal
          dB[idx + 3] = 255
        }
      }
      gA.putImageData(imgA, 0, 0)
      gR.putImageData(imgR, 0, 0)
      gB.putImageData(imgB, 0, 0)
    }, 1, 1)
  }

  function getCliffRockPbr(alpine) {
    const key = alpine ? 'pbr_cliff_alpine_v1' : 'pbr_cliff_macau_v1'
    return makeCoupledPbrMaps(key, 512, 512, (gA, gR, gB, _e, w, h) => {
      const imgA = gA.createImageData(w, h)
      const imgR = gR.createImageData(w, h)
      const imgB = gB.createImageData(w, h)
      const dA = imgA.data, dR = imgR.data, dB = imgB.data
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const strata = Math.sin(y * 0.11 + fbm2(x * 0.02, y * 0.02) * 5.0) * 0.5 + 0.5
          const grain = fbm2(x * 0.055, y * 0.055)
          const moss = alpine
            ? Math.max(0, fbm2(x * 0.03 + 4.2, y * 0.03 + 1.8) - 0.52) * 2.1
            : Math.max(0, fbm2(x * 0.028 + 2.1, y * 0.028 + 5.7) - 0.44) * 1.9
          const rock = 68 + strata * 34 + (grain - 0.5) * 42
          const idx = (y * w + x) * 4
          if (alpine) {
            dA[idx] = Math.max(0, Math.min(255, rock + moss * 135))
            dA[idx + 1] = Math.max(0, Math.min(255, rock + 4 + moss * 140))
            dA[idx + 2] = Math.max(0, Math.min(255, rock + 10 + moss * 145))
          } else {
            dA[idx] = Math.max(0, Math.min(255, rock * (1 - moss * 0.45) + moss * 44))
            dA[idx + 1] = Math.max(0, Math.min(255, (rock - 4) * (1 - moss * 0.25) + moss * 82))
            dA[idx + 2] = Math.max(0, Math.min(255, (rock - 10) * (1 - moss * 0.5) + moss * 34))
          }
          dA[idx + 3] = 255
          const rVal = Math.max(120, Math.min(248, 224 - strata * 38 + (grain - 0.5) * 35))
          dR[idx] = dR[idx + 1] = dR[idx + 2] = rVal
          dR[idx + 3] = 255
          const bVal = Math.max(20, Math.min(250, 128 + (grain - 0.5) * 130 + (strata - 0.5) * 55))
          dB[idx] = dB[idx + 1] = dB[idx + 2] = bVal
          dB[idx + 3] = 255
        }
      }
      gA.putImageData(imgA, 0, 0)
      gR.putImageData(imgR, 0, 0)
      gB.putImageData(imgB, 0, 0)
    }, 1, 1)
  }


  function getBrakeBoardTex(distText) {
    return makeCanvasTex('pure_brake_' + distText, 128, 96, (g, w, h) => {
      g.fillStyle = '#0f3d28'
      g.fillRect(0, 0, w, h)
      g.strokeStyle = '#f8fafc'
      g.lineWidth = 6
      g.strokeRect(5, 5, w - 10, h - 10)
      g.fillStyle = '#ffffff'
      g.font = 'italic 900 44px system-ui,sans-serif'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(distText, w * 0.5, h * 0.52)
    }, 1, 1, true)
  }

  function getSectorBannerTex(text, accent) {
    return makeCanvasTex('pure_sec_banner_' + text, 1024, 160, (g, w, h) => {
      g.fillStyle = '#0b101b'
      g.fillRect(0, 0, w, h)
      g.fillStyle = accent
      g.fillRect(0, 0, w, 14)
      g.fillRect(0, h - 14, w, 14)
      g.fillStyle = '#ffffff'
      g.font = 'italic 900 68px system-ui,sans-serif'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText(text, w * 0.5, h * 0.52)
    }, 1, 1, true)
  }

  function getGoldLotusPbr() {
    return makeCoupledPbrMaps('pbr_gold_lotus_v1', 256, 512, (gA, gR, gB, _e, w, h) => {
      gA.fillStyle = '#926c15'; gA.fillRect(0, 0, w, h)
      gR.fillStyle = '#242424'; gR.fillRect(0, 0, w, h)
      gB.fillStyle = '#909090'; gB.fillRect(0, 0, w, h)
      const floors = 18, cols = 8
      const fh = h / floors, cw = w / cols
      for (let r = 0; r < floors; r++) {
        gA.fillStyle = '#452b07'; gA.fillRect(0, r * fh, w, 4)
        gB.fillStyle = '#d8d8d8'; gB.fillRect(0, r * fh, w, 4)
        for (let c = 0; c < cols; c++) {
          gA.fillStyle = (r + c) % 3 === 0 ? '#fde047' : '#d9a426'
          gA.fillRect(c * cw + 3, r * fh + 5, cw - 6, fh - 8)
          gR.fillStyle = '#1e1e1e'
          gR.fillRect(c * cw + 3, r * fh + 5, cw - 6, fh - 8)
          gA.fillStyle = '#fef08a'; gA.fillRect(c * cw, r * fh, 3, fh)
          gB.fillStyle = '#e8e8e8'; gB.fillRect(c * cw, r * fh, 3, fh)
        }
      }
    }, 1, 1)
  }

  function getTireStackTex(isRed) {
    return makeCanvasTex('pure_tire_stack_' + (isRed ? 'r' : 'w'), 128, 128, (g, w, h) => {
      g.fillStyle = isRed ? '#b91c1c' : '#e2e8f0'
      g.fillRect(0, 0, w, h)
      for (let tier = 0; tier < 3; tier++) {
        const y0 = tier * (h / 3)
        const th = h / 3
        const grad = g.createLinearGradient(0, y0, 0, y0 + th)
        grad.addColorStop(0.0, 'rgba(15,18,24,0.62)')
        grad.addColorStop(0.25, 'rgba(255,255,255,0.08)')
        grad.addColorStop(0.5, 'rgba(0,0,0,0)')
        grad.addColorStop(0.8, 'rgba(15,18,24,0.45)')
        grad.addColorStop(1.0, 'rgba(10,12,16,0.82)')
        g.fillStyle = grad
        g.fillRect(0, y0, w, th)
        g.fillStyle = '#11141a'
        g.fillRect(0, y0 + th - 5, w, 5)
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

  // 大樓一樓騎樓店面：四間店（招牌、櫥窗、門、捲門）＋夾層窗，夜間招牌與櫥窗自發光
  function getShopfrontTex(night, trackId) {
    const jp = trackId === 'tokyo'
    return makeCanvasTex('shopfront_' + (night ? 'n' : 'd') + (jp ? 'j' : trackId === 'sunset' ? 's' : 'm'), 2048, 512, (g, w, h) => {
      const names = jp ? ['珈琲館', '薬局', '居酒屋', 'ラーメン'] : trackId === 'sunset' ? ['SURF CLUB', 'GELATO', 'OCEAN CAFÉ', 'BEACH MART'] : ['茶餐廳', '藥房', '手信餅家', '咖啡']
      const cols = ['#8e2b22', '#1f5b46', '#24446e', '#a8691b']
      g.fillStyle = night ? '#262d3a' : '#a59c8c'
      g.fillRect(0, 0, w, h)
      for (let i = 0; i < 1400; i++) { g.fillStyle = 'rgba(0,0,0,' + (0.02 + ((i * 37) % 10) / 260) + ')'; g.fillRect((i * 733) % w, (i * 271) % h, 3 + (i % 9), 2 + (i % 5)) }
      const n = 4, bw = w / n
      for (let i = 0; i < n; i++) {
        const x = i * bw
        for (let k = 0; k < 3; k++) {
          const wx = x + 44 + k * 148
          g.fillStyle = night ? '#141a24' : '#d8d2c4'
          g.fillRect(wx - 6, 24, 132, 122)
          const gl = g.createLinearGradient(0, 30, 0, 140)
          gl.addColorStop(0, night ? '#f0c878' : '#7d93a3'); gl.addColorStop(1, night ? '#7a5a2c' : '#28333d')
          g.fillStyle = night && (i + k) % 3 === 0 ? '#0e131b' : gl
          g.fillRect(wx, 30, 120, 110)
          g.fillStyle = night ? '#141a24' : '#d8d2c4'
          g.fillRect(wx + 57, 30, 6, 110)
        }
        g.fillStyle = cols[i]
        g.fillRect(x + 20, 172, bw - 40, 74)
        g.fillStyle = 'rgba(255,255,255,.18)'
        g.fillRect(x + 20, 172, bw - 40, 5)
        g.fillStyle = '#fff4dc'
        g.font = '900 46px system-ui,sans-serif'
        g.textAlign = 'center'
        g.textBaseline = 'middle'
        g.fillText(names[i], x + bw / 2, 211, bw - 80)
        g.fillStyle = 'rgba(0,0,0,.45)'
        g.fillRect(x + 20, 246, bw - 40, 14)
        if (i === 1 && !night) {
          g.fillStyle = '#9aa0a3'
          g.fillRect(x + 30, 260, bw - 60, h - 260)
          g.fillStyle = 'rgba(0,0,0,.22)'
          for (let y = 268; y < h; y += 12) g.fillRect(x + 30, y, bw - 60, 3)
        } else {
          const gl = g.createLinearGradient(0, 260, 0, h)
          gl.addColorStop(0, night ? '#ffe2a6' : '#8b7a5c'); gl.addColorStop(0.5, night ? '#c8954a' : '#4a4236'); gl.addColorStop(1, night ? '#5e4322' : '#1e2023')
          g.fillStyle = gl
          g.fillRect(x + 30, 260, bw - 60, h - 284)
          for (let k = 0; k < 14; k++) {
            g.fillStyle = ['#b8502f', '#d9b45c', '#e8e2d2', '#48705c', '#3b556f'][(k * 3 + i) % 5]
            g.globalAlpha = 0.75
            g.fillRect(x + 48 + ((k * 53) % 230), 330 + (k % 3) * 46, 26 + (k % 4) * 7, 30)
          }
          g.globalAlpha = 1
          g.fillStyle = night ? '#1a202b' : '#e6e0d2'
          for (const fx of [30, 180, 318, bw - 38]) g.fillRect(x + fx, 260, 8, h - 260)
          g.fillStyle = night ? '#1a202b' : '#3a322a'
          g.fillRect(x + 326, 270, bw - 366, h - 270)
          g.fillStyle = night ? '#e9bf74' : '#5f6d74'
          g.fillRect(x + 342, 286, bw - 398, 150)
          g.fillStyle = night ? '#1a202b' : '#5b5348'
          g.fillRect(x + 30, h - 34, 288, 34)
        }
        g.fillStyle = night ? '#394253' : '#c9c1b0'
        g.fillRect(x, 150, 20, h - 150); g.fillRect(x + bw - 20, 150, 20, h - 150)
        g.fillRect(x, 148, bw, 16)
      }
    }, 1, 1, true)
  }

  // 看台前緣贊助帶
  function getStandFasciaTex(trackId, theme) {
    return makeCanvasTex('stand_fascia_' + trackId, 2048, 64, (g, w, h) => {
      const n = 8, pw = w / n
      for (let i = 0; i < n; i++) {
        const sp = theme.sponsors[i % theme.sponsors.length]
        g.fillStyle = sp.bg
        g.fillRect(i * pw, 0, pw, h)
        g.fillStyle = 'rgba(0,0,0,.22)'
        g.fillRect(i * pw, h - 6, pw, 6)
        g.fillRect(i * pw, 0, 2, h)
        g.fillStyle = sp.fg
        g.font = 'italic 900 36px system-ui,sans-serif'
        g.textAlign = 'center'
        g.textBaseline = 'middle'
        g.fillText(sp.text, (i + 0.5) * pw, h * 0.48, pw - 30)
      }
    }, 2, 1, true)
  }

  const PIT_TEAMS = [['APEX', '#b3261e'], ['VECTOR', '#1d4f91'], ['COSTA', '#1f7a4d'], ['GUIA', '#c98a12'], ['NORDIC', '#2b7f95'], ['KITSUNE', '#c4561b'], ['MERIDIAN', '#5a3d8a'], ['ATLAS', '#3c434d']]
  // 車庫上方隊伍燈箱（自左而右為 8 → 1 號車庫，與世界座標 z 遞減方向一致）
  function getPitSignTex() {
    return makeCanvasTex('pit_sign_v1', 4096, 128, (g, w, h) => {
      const n = PIT_TEAMS.length, bw = w / n
      for (let j = 0; j < n; j++) {
        const k = n - 1 - j, [nm, col] = PIT_TEAMS[k], x = j * bw
        g.fillStyle = col
        g.fillRect(x, 0, bw, h)
        g.fillStyle = 'rgba(255,255,255,.12)'
        g.beginPath(); g.moveTo(x + bw * 0.62, 0); g.lineTo(x + bw * 0.74, 0); g.lineTo(x + bw * 0.66, h); g.lineTo(x + bw * 0.54, h); g.fill()
        g.fillStyle = '#f4f6f8'
        g.fillRect(x + 20, 18, 104, 92)
        g.fillStyle = col
        g.textBaseline = 'middle'
        g.textAlign = 'center'
        g.font = '900 76px system-ui,sans-serif'
        g.fillText(String(k + 1), x + 72, 68)
        g.fillStyle = '#ffffff'
        g.textAlign = 'left'
        g.font = 'italic 900 68px system-ui,sans-serif'
        g.fillText(nm, x + 146, 68, bw - 180)
        g.fillStyle = 'rgba(0,0,0,.35)'
        g.fillRect(x, 0, 3, h)
        g.fillRect(x, h - 6, bw, 6)
      }
    }, 1, 1, true)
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

  function getSkidmarkTex() {
    return makeCanvasTex('pure_skid_feathered_v1', 64, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h)
      const gradY = g.createLinearGradient(0, 0, 0, h)
      gradY.addColorStop(0.0, 'rgba(10,12,16,0)')
      gradY.addColorStop(0.22, 'rgba(10,12,16,0.75)')
      gradY.addColorStop(0.78, 'rgba(10,12,16,0.75)')
      gradY.addColorStop(1.0, 'rgba(10,12,16,0)')
      g.fillStyle = gradY
      g.fillRect(8, 0, 18, h)
      g.fillRect(w - 26, 0, 18, h)
    }, 1, 1, false)
  }

  function getGrilleMeshTex() {
    return makeCanvasTex('pure_grille_hex_v1', 128, 128, (g, w, h) => {
      g.fillStyle = '#07090d'
      g.fillRect(0, 0, w, h)
      g.strokeStyle = '#262d3a'
      g.lineWidth = 2.5
      const step = 16
      for (let y = -step; y < h + step; y += step * 0.75) {
        const off = (Math.round(y / (step * 0.75)) % 2) * (step * 0.5)
        for (let x = -step; x < w + step; x += step) {
          g.beginPath()
          g.moveTo(x + off, y)
          g.lineTo(x + off + step * 0.5, y + step * 0.35)
          g.lineTo(x + off + step * 0.5, y + step * 0.75)
          g.stroke()
        }
      }
    }, 2, 1, true)
  }

  function getStreetSignTex(label, bg, fg) {
    return makeCanvasTex('str_sign_' + label + '_' + bg, 128, 384, (g, w, h) => {
      g.fillStyle = bg
      g.fillRect(0, 0, w, h)
      g.strokeStyle = fg
      g.lineWidth = 6
      g.strokeRect(8, 8, w - 16, h - 16)
      g.fillStyle = fg
      g.font = '900 32px system-ui,sans-serif'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      const chars = label.split('')
      const step = (h - 48) / Math.max(1, chars.length)
      chars.forEach((ch, idx) => {
        g.fillText(ch, w * 0.5, 32 + (idx + 0.5) * step)
      })
    }, 1, 1, true)
  }

  function createBuildingShaderMaterial(theme, skySunDir) {
    const detailTex = getDetailNoiseTex()
    const bldgVert = [
      'attribute vec4 aBldgStyle;',
      'attribute vec3 aBldgCol;',
      'varying vec3 vWallCol;',
      'varying vec3 vWorld, vLocalM, vNormalW, vAxis, vBldgSize;',
      'varying vec4 vStyle;',
      'void main() {',
      '  mat4 inst = instanceMatrix;',
      '  vec3 sz = vec3(length(inst[0].xyz), length(inst[1].xyz), length(inst[2].xyz));',
      '  vBldgSize = sz;',
      '  vLocalM = position * sz;',
      '  vAxis = normal;',
      '  vStyle = aBldgStyle;',
      '  vWallCol = aBldgCol;',
      '  vec4 wp = modelMatrix * inst * vec4(position, 1.0);',
      '  vWorld = wp.xyz;',
      '  vNormalW = normalize(mat3(modelMatrix) * mat3(inst) * normal);',
      '  gl_Position = projectionMatrix * viewMatrix * wp;',
      '}',
    ].join('\n')
    const bldgFrag = [
      'varying vec3 vWorld, vLocalM, vNormalW, vAxis, vBldgSize;',
      'varying vec4 vStyle;',
      'varying vec3 vWallCol;',
      'uniform float uNight;',
      'uniform vec3 uSunDir, uSunCol, uSkyCol, uFog;',
      'uniform sampler2D uDetail;',
      'uniform float uWxWet;',
      WX_NOISE_GLSL,
      WX_AIR_GLSL,
      'float h12(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
      'float sq(float x) { return x * x; }',
      'float sat(float x) { return clamp(x, 0.0, 1.0); }',
      'void main() {',
      '  vec3 ax = abs(normalize(vAxis));',
      '  vec3 nW = normalize(vNormalW);',
      '  vec3 viewDir = normalize(cameraPosition - vWorld);',
      '  float styleId = floor(vStyle.x + 0.5);',
      '  float seed = vStyle.y;',
      '  float facade = floor(vStyle.z + 0.5);',
      '  float curtain = step(0.5, facade) * step(facade, 1.5);',
      '  float ribbon = step(1.5, facade) * step(facade, 2.5);',
      '  float balcony = step(2.5, facade) * step(facade, 3.5);',
      '  float fins = step(3.5, facade);',
      '  // Tri-planar FBM patina + screen-space derivative micro-bump',
      '  vec2 triUv = ax.x > ax.z ? vLocalM.zy : vLocalM.xy;',
      '  if (ax.y > 0.67) triUv = vLocalM.xz;',
      '  float patina = texture2D(uDetail, triUv * 0.14).r;',
      '  float bead   = texture2D(uDetail, triUv * 0.55).g;',
      '  float streak = texture2D(uDetail, triUv * vec2(0.32, 0.08)).b;',
      '  vec3 dxW = dFdx(vWorld), dyW = dFdy(vWorld);',
      '  vec3 r1 = cross(dyW, nW), r2 = cross(nW, dxW);',
      '  float det = dot(dxW, r1);',
      '  float relief = 0.045 * patina + 0.018 * bead;',
      '  vec3 pert = (dFdx(relief) * r1 + dFdy(relief) * r2) / max(1e-6, abs(det));',
      '  vec3 nBump = normalize(nW - sign(det) * clamp(pert, vec3(-0.22), vec3(0.22)));',
      '  // 牆色逐棟指定；立面：0 公寓窗 1 玻璃帷幕 2 水平帶窗 3 陽台 4 直向鰭片',
      '  vec3 wallCol = vWallCol;',
      '  wallCol *= (0.72 + patina * 0.46) * (1.0 - max(0.0, 0.62 - streak) * 0.28);',
      '  float isRoof = step(0.67, ax.y);',
      '  float uM = ax.x > ax.z ? (vLocalM.z + vBldgSize.z * 0.5) : (vLocalM.x + vBldgSize.x * 0.5);',
      '  float vM = vLocalM.y + vBldgSize.y * 0.5;',
      '  float bayW = (3.0 + seed * 0.9) - curtain * 1.5 + ribbon * 2.6 + balcony * 1.1 - fins * 1.5;',
      '  float flH = 3.25;',
      '  float fl = floor(vM / flH);',
      '  float by = floor(uM / bayW);',
      '  float fx = fract(uM / bayW);',
      '  float fy = fract(vM / flH);',
      '  float marginX = 0.17 - curtain * 0.13 - ribbon * 0.155 - balcony * 0.03 + fins * 0.07;',
      '  float marginBot = 0.26 - curtain * 0.16 + ribbon * 0.12 + balcony * 0.08 - fins * 0.21;',
      '  float marginTop = 0.84 + curtain * 0.13 + fins * 0.13;',
      '  float inWin = (1.0 - isRoof) * step(marginX, fx) * step(fx, 1.0 - marginX) * step(marginBot, fy) * step(fy, marginTop);',
      '  // Recessed window sill & spandrel AO',
      '  float sillAo = 1.0 - 0.35 * (1.0 - isRoof) * exp(-abs(fy - marginBot) * 14.0);',
      '  // 窗台、滴水汙痕、冷氣室外機、女兒牆壓頂、近地面遮蔽',
      '  float winW = (1.0 - 2.0 * marginX) * bayW, winH = (marginTop - marginBot) * flH;',
      '  float wall = 1.0 - isRoof;',
      '  float belowM = (marginBot - fy) * flH;',
      '  float underWin = wall * step(marginX - 0.02, fx) * step(fx, 1.02 - marginX) * step(0.0, belowM) * (1.0 - curtain) * (1.0 - fins);',
      '  wallCol = mix(wallCol, vec3(dot(wallCol, vec3(0.33))) * 1.35 + 0.03, underWin * step(belowM, 0.09) * 0.8);',
      '  wallCol *= 1.0 - 0.30 * underWin * smoothstep(0.09, 0.14, belowM) * exp(-belowM * 1.6) * smoothstep(0.35, 0.75, streak);',
      '  float acOn = wall * (1.0 - curtain) * (1.0 - ribbon) * (1.0 - fins) * step(0.52, h12(vec2(by * 3.1 + seed, fl * 5.7)));',
      '  vec2 acP = vec2((fx - 0.5) * bayW - 0.35, belowM - 0.48);',
      '  float acBox = acOn * step(abs(acP.x), 0.42) * step(abs(acP.y), 0.27) * step(0.0, belowM);',
      '  float acFan = acBox * (1.0 - smoothstep(0.17, 0.20, length(acP - vec2(0.12, 0.0))));',
      '  wallCol *= 1.0 - 0.45 * acOn * step(abs(acP.x - 0.06), 0.46) * step(abs(acP.y - 0.14), 0.30) * step(0.0, belowM) * (1.0 - acBox);',
      '  wallCol = mix(wallCol, vec3(0.46, 0.46, 0.44), acBox);',
      '  wallCol = mix(wallCol, vec3(0.09), acFan * 0.8);',
      '  float topM = vBldgSize.y - vM;',
      '  wallCol *= wall > 0.5 ? (topM < 0.55 ? 1.22 : 1.0 - 0.38 * exp(-(topM - 0.55) * 2.2)) * (1.0 - 0.28 * exp(-vM * 0.22)) : 1.0;',
      '  // 預鑄板分縫',
      '  float jointU = min(fx, 1.0 - fx) * bayW;',
      '  wallCol *= 1.0 - 0.28 * wall * (1.0 - smoothstep(0.012, 0.045, jointU)) * (1.0 - curtain);',
      '  float slabBand = smoothstep(0.0, 0.06, fy) * (1.0 - smoothstep(0.06, 0.12, fy));',
      '  wallCol = mix(wallCol, wallCol * 0.68, slabBand * (1.0 - isRoof) * 0.55);',
      '  // 陽台：欄板較亮、上緣扶手、板下陰影',
      '  float rail = balcony * (1.0 - isRoof) * step(0.07, fx) * step(fx, 0.93) * step(fy, 0.30);',
      '  wallCol = mix(wallCol, wallCol * (0.80 + 0.45 * step(0.25, fy)), rail);',
      '  sillAo *= 1.0 - 0.45 * balcony * (1.0 - isRoof) * smoothstep(0.80, 1.0, fy);',
      '  // 鰭片：窗間牆凸出的明暗面',
      '  wallCol *= 1.0 + fins * (1.0 - isRoof) * (fx < 0.12 ? 0.22 : fx > 0.88 ? -0.28 : 0.0);',
      '  // Diffuse + GGX concrete specular',
      '  vec3 hVec = normalize(uSunDir + viewDir);',
      '  float nl = max(0.0, dot(nBump, uSunDir));',
      '  float nh = max(0.0, dot(nBump, hVec));',
      '  float rough = clamp(0.68 + patina * 0.24 - bead * 0.18, 0.35, 0.94);',
      '  float a2 = sq(rough * rough);',
      '  float D = a2 / (3.14159 * sq((nh * a2 - nh) * nh + 1.0) + 1e-5);',
      '  // 天空補光降低飽和，避免夕陽陰影面整片變洋紅',
      '  vec3 skyFill = mix(vec3(dot(uSkyCol, vec3(0.3, 0.59, 0.11))) * vec3(1.12, 0.98, 1.0), uSkyCol, uNight > 0.5 ? 1.0 : 0.35);',
      '  vec3 sunC = uSunCol * wxCloudAt(vWorld);',
      '  wallCol *= 1.0 - 0.2 * uWxWet;',
      '  vec3 diffLit = wallCol * (skyFill * (0.28 + 0.14 * nBump.y) + sunC * nl * 0.72) * sillAo + sunC * D * (0.04 + 0.10 * uWxWet) * nl;',
      '  vec3 finalCol = diffLit;',
      '  if (inWin > 0.5) {',
      '    // 2.5D Ray-Box Interior Mapping behind window pane',
      '    vec2 roomUv = vec2((fx - marginX) / (1.0 - 2.0 * marginX), (fy - marginBot) / (marginTop - marginBot));',
      '    vec3 tanR = normalize(cross(vec3(0.0, 1.0, 0.0), nW));',
      '    vec3 tanU = cross(nW, tanR);',
      '    // 牆面 u 方向在世界座標的正負（各面不同），供室內視差與窗洞陰影共用',
      '    float uSg = sign(dFdx(uM) * dot(dxW, tanR) + dFdy(uM) * dot(dyW, tanR) + 1e-7);',
      '    tanR *= uSg;',
      '    vec3 rdW = normalize(vWorld - cameraPosition);',
      '    vec3 rd = vec3(dot(rdW, tanR), dot(rdW, tanU), dot(rdW, -nW));',
      '    float rSeed = h12(vec2(fl * 13.7 + by * 7.3, seed * 19.1 + styleId));',
      '    vec3 p0 = vec3(roomUv * 2.0 - 1.0, 0.0);',
      '    vec3 invR = 1.0 / (abs(rd) + 1e-4) * sign(rd + 1e-5);',
      '    vec3 tMax = vec3((step(0.0, rd.x) * 2.0 - 1.0 - p0.x) * invR.x, (step(0.0, rd.y) * 2.0 - 1.0 - p0.y) * invR.y, (1.15 - p0.z) * invR.z);',
      '    float tHit = min(min(tMax.x, tMax.y), tMax.z);',
      '    vec3 hitP = p0 + rd * tHit;',
      '    float isCeil = step(tMax.y, min(tMax.x, tMax.z)) * step(0.0, rd.y);',
      '    float isFloor = step(tMax.y, min(tMax.x, tMax.z)) * step(rd.y, 0.0);',
      '    float isBack = step(tMax.z, min(tMax.x, tMax.y));',
      '    float litRoom = uNight > 0.5 ? step(0.56, rSeed) : step(0.76, rSeed);',
      '    vec3 roomBase = mix(vec3(0.08, 0.11, 0.16), vec3(0.24, 0.22, 0.19), rSeed);',
      '    if (isCeil > 0.5) {',
      '      float cLight = smoothstep(0.45, 0.15, abs(hitP.x)) * smoothstep(0.85, 0.3, abs(hitP.z - 0.55));',
      '      vec3 bulbCol = curtain > 0.5 ? vec3(0.70, 0.90, 1.0) : vec3(1.0, 0.86, 0.62);',
      '      roomBase = mix(roomBase * 0.8, bulbCol * (1.2 + uNight * 2.2), cLight * (0.35 + litRoom * 0.85));',
      '    } else if (isFloor > 0.5) {',
      '      roomBase *= 0.45;',
      '    } else if (isBack > 0.5) {',
      '      roomBase *= (0.75 + 0.3 * litRoom);',
      '      if (litRoom > 0.5 && uNight > 0.5) roomBase += (curtain > 0.5 ? vec3(0.28, 0.58, 0.88) : vec3(0.95, 0.72, 0.32)) * 1.15;',
      '    } else {',
      '      roomBase *= (0.62 + 0.25 * litRoom);',
      '    }',
      '    // 逐棟玻璃色調：藍灰、綠、茶色',
      '    roomBase *= mix(vec3(0.82, 1.0, 1.16), seed < 0.5 ? vec3(0.86, 1.10, 0.98) : vec3(1.16, 1.0, 0.82), step(0.4, fract(seed * 5.3)));',
      '    roomBase *= uNight > 0.5 ? 1.0 : 0.62;',
      '    // 窗簾：多數住戶為兩側布簾，少數放下捲簾',
      '    float cr = fract(rSeed * 3.7), soft = 1.0 - curtain;',
      '    float side = min(roomUv.x, 1.0 - roomUv.x);',
      '    float drape = step(0.35, cr) * (1.0 - step(0.10 + 0.14 * fract(rSeed * 11.3), side)) * soft;',
      '    vec3 cloth = mix(vec3(0.46, 0.42, 0.35), vec3(0.34, 0.37, 0.40), fract(rSeed * 5.9)) * (0.72 + 0.28 * sin(roomUv.x * winW * 38.0));',
      '    float dayK = uNight > 0.5 ? (0.12 + 0.75 * litRoom) : 0.62;',
      '    roomBase = mix(roomBase, cloth * dayK, drape * 0.9);',
      '    float roll = step(0.84, cr) * step(1.0 - (0.18 + 0.4 * fract(rSeed * 7.13)), roomUv.y) * (1.0 - 0.6 * curtain);',
      '    roomBase = mix(roomBase, vec3(0.50, 0.48, 0.43) * dayK, roll * 0.85);',
      '    // 玻璃反射：天空由地平線往上漸層＋對街建築剪影，各片玻璃角度略有不同',
      '    vec3 gN = normalize(nW + (h12(vec2(by, fl) + seed) - 0.5) * 0.05 * tanR + (h12(vec2(fl, by) * 1.7) - 0.5) * 0.03 * tanU);',
      '    vec3 rf = reflect(-viewDir, gN);',
      '    float fres = 0.16 + 0.10 * curtain + 0.76 * pow(1.0 - max(0.02, dot(nW, viewDir)), 4.0);',
      '    vec3 skyR = mix(uFog * 1.05, uSkyCol * 0.72, smoothstep(0.0, 0.55, rf.y));',
      '    float az = atan(rf.x, rf.z) * 7.0 + seed * 9.0;',
      '    float cityH = 0.05 + 0.20 * h12(vec2(floor(az), 3.0)) * step(0.25, h12(vec2(floor(az), 8.0)));',
      '    skyR = mix(skyR, uFog * 0.34, (1.0 - smoothstep(cityH - 0.006, cityH + 0.006, rf.y)) * 0.85);',
      '    skyR += sunC * 0.9 * pow(max(0.0, dot(rf, uSunDir)), 90.0) + sunC * 0.18 * pow(max(0.0, dot(rf, uSunDir)), 8.0);',
      '    vec3 glass = mix(roomBase, skyR, fres * (uNight > 0.5 ? 0.55 : 0.92));',
      '    // 窗框與中梃（公尺為單位，粗細一致）',
      '    vec2 pm = roomUv * vec2(winW, winH);',
      '    float nDiv = max(1.0, floor(winW / 1.25 + 0.5));',
      '    float cell = fract(roomUv.x * nDiv);',
      '    float mull = min(cell, 1.0 - cell) * winW / nDiv;',
      '    float edge = min(min(pm.x, winW - pm.x), min(pm.y, winH - pm.y));',
      '    float trans = abs(pm.y - winH * 0.74);',
      '    float aaF = max(0.004, fwidth(vM) * 0.7);',
      '    float frame = 1.0 - smoothstep(0.045, 0.045 + aaF, min(edge * 0.75, min(mull, mix(trans, 9.0, max(ribbon, fins)))));',
      '    vec3 frameCol = seed < 0.36 ? vec3(0.62, 0.62, 0.60) : seed < 0.7 ? vec3(0.07, 0.075, 0.08) : vec3(0.23, 0.17, 0.11);',
      '    frameCol *= skyFill * 0.45 + sunC * nl * 0.6;',
      '    // 窗洞深度：太陽方向在牆面上的投影決定上緣／側緣陰影',
      '    float sN = max(0.08, dot(uSunDir, nW));',
      '    vec2 off = vec2(dot(uSunDir, tanR), uSunDir.y) / sN * mix(0.26, 0.06, curtain);',
      '    vec2 sp = pm + off;',
      '    float lit = step(0.0, sp.x) * step(sp.x, winW) * step(sp.y, winH);',
      '    float ao = 1.0 - 0.35 * exp(-(winH - pm.y) * 5.0);',
      '    glass *= ao * mix(0.72, 1.0, lit);',
      '    frameCol *= ao * mix(0.5, 1.0, lit);',
      '    finalCol = mix(glass, frameCol, frame);',
      '    // 遠處窗格小於像素時退成平均色，避免閃爍雜點',
      '    vec3 avg = mix(mix(vec3(0.09, 0.10, 0.12), skyR, fres * 0.9), frameCol, 0.16);',
      '    finalCol = mix(finalCol, uNight > 0.5 ? mix(avg, glass, 0.7) : avg, smoothstep(0.18, 0.5, fwidth(vM) / winH));',
      '  }',
      '  float dist = length(cameraPosition - vWorld);',
      '  float fogF = 1.0 - exp(-pow(dist * 0.00105, 2.0));',
      '  finalCol = wxAerial(finalCol, uFog, fogF, vWorld);',
      '  gl_FragColor = vec4(finalCol, 1.0);',
      '}',
    ].join('\n')
    return new THREE.ShaderMaterial({
      uniforms: {
        uNight: { value: theme.night ? 1.0 : 0.0 },
        uSunDir: { value: skySunDir },
        uSunCol: { value: new THREE.Color(theme.night ? '#7dd3fc' : theme.sunColor) },
        uSkyCol: { value: new THREE.Color(theme.hemiSky) },
        uFog: { value: new THREE.Color(theme.fogColor) },
        uDetail: { value: detailTex },
        ...wxU,
      },
      vertexShader: bldgVert,
      fragmentShader: bldgFrag,
      extensions: { derivatives: true },
    })
  }

  // 各樓型最高屋面：[頂面 Y, 寬, 深, 偏移 X, 偏移 Z]（正規化），屋頂設備據此對位
  const BLDG_ROOFS = [
    [0.5, 0.84, 0.84, 0, 0],
    [0.5, 0.88, 0.88, 0, 0],
    [0.5, 0.58, 0.64, 0, 0],
    [0.49, 0.4, 0.4, 0, 0],
    [0.5, 0.56, 0.64, -0.2, -0.14],
    [0.44, 1.0, 0.6, 0, 0.08],
    [0.5, 0.42, 0.8, -0.27, -0.04],
  ]
  const bldgTowerGeoCache = []
  function getBuildingTowerGeos() {
    if (bldgTowerGeoCache.length > 0) return bldgTowerGeoCache
    // 3 種不同階梯退縮立體建築量體（正規化於 Y ∈ [-0.5, +0.5], 寬深 ~1.0）
    const s0 = createYard()
    s0.box([0, -0.10, 0], [1.0, 0.80, 1.0], '#ffffff', 0)
    s0.box([0, 0.40, 0], [0.84, 0.20, 0.84], '#ffffff', 0)
    s0.box([-0.51, 0, -0.51], [0.06, 1.0, 0.06], '#ffffff', 0)
    s0.box([ 0.51, 0, -0.51], [0.06, 1.0, 0.06], '#ffffff', 0)
    s0.box([-0.51, 0,  0.51], [0.06, 1.0, 0.06], '#ffffff', 0)
    s0.box([ 0.51, 0,  0.51], [0.06, 1.0, 0.06], '#ffffff', 0)

    const s1 = createYard()
    s1.box([0, -0.22, 0], [1.02, 0.56, 1.02], '#ffffff', 0)
    s1.box([0,  0.09, 0], [0.90, 0.06, 0.90], '#ffffff', 0)
    s1.box([0,  0.31, 0], [0.88, 0.38, 0.88], '#ffffff', 0)

    const s2 = createYard()
    s2.box([0, -0.18, 0], [1.0, 0.64, 1.0], '#ffffff', 0)
    s2.box([0,  0.26, 0], [0.78, 0.24, 0.86], '#ffffff', 0)
    s2.box([0,  0.44, 0], [0.58, 0.12, 0.64], '#ffffff', 0)

    // s3 冠頂尖塔：三段收分＋塔冠＋桅杆
    const s3 = createYard()
    s3.box([0, -0.16, 0], [1.0, 0.68, 1.0], '#ffffff', 0)
    s3.box([0,  0.22, 0], [0.82, 0.18, 0.82], '#ffffff', 0)
    s3.box([0,  0.36, 0], [0.62, 0.10, 0.62], '#ffffff', 0)
    s3.box([0,  0.45, 0], [0.40, 0.08, 0.40], '#ffffff', 0)
    s3.rod([0, 0.49, 0], [0, 0.66, 0], 0.028, '#ffffff', 0.028, 6)

    // s4 L 形錯落板樓：主樓到頂、側翼退台
    const s4 = createYard()
    s4.box([-0.20, 0, -0.14], [0.56, 1.0, 0.64], '#ffffff', 0)
    s4.box([0.12, -0.20, 0.10], [0.76, 0.60, 0.80], '#ffffff', 0)
    s4.box([0.30, 0.16, 0.16], [0.36, 0.14, 0.52], '#ffffff', 0)

    // s5 板樓：薄長主體＋凸出的電梯核
    const s5 = createYard()
    s5.box([0, -0.03, 0.08], [1.0, 0.94, 0.60], '#ffffff', 0)
    s5.box([-0.18, 0, -0.30], [0.34, 1.0, 0.36], '#ffffff', 0)

    // s6 雙塔：共用裙樓，一高一低，中段空橋
    const s6 = createYard()
    s6.box([0, -0.37, 0], [1.0, 0.26, 1.0], '#ffffff', 0)
    s6.box([-0.27, 0.12, -0.04], [0.42, 0.76, 0.80], '#ffffff', 0)
    s6.box([0.27, 0.02, 0.06], [0.42, 0.56, 0.76], '#ffffff', 0)
    s6.box([0, 0.06, 0], [0.16, 0.05, 0.24], '#ffffff', 0)

    for (const y of [s0, s1, s2, s3, s4, s5, s6]) {
      const g = y.finish()
      g.userData.shared = true
      bldgTowerGeoCache.push(g)
    }
    return bldgTowerGeoCache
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

  // ── 3 大生態系植物學 Alpha-Cutout 葉片貼圖＋自訂 GLSL 葉片光影著色器＋多枝枒樹木原型 ──
  function getBroadleafClusterTex() {
    return makeCanvasTex('bot_broadleaf_v1', 512, 512, (g, w, h) => {
      g.clearRect(0, 0, w, h)
      // 放射狀木質小枝條
      g.strokeStyle = '#4a3a2a'
      g.lineCap = 'round'
      const twigs = [
        [256, 480, 256, 120, 9], [256, 360, 120, 210, 6], [256, 340, 395, 195, 6],
        [256, 250, 140, 115, 5], [256, 230, 370, 105, 5], [256, 420, 160, 340, 5], [256, 410, 355, 330, 5],
      ]
      for (const [x0, y0, x1, y1, lw] of twigs) {
        g.lineWidth = lw
        g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke()
      }
      // 62 片重疊橢圓葉片（帶中肋葉脈、深淺橄欖綠漸層與透空天隙）
      const palette = ['#1d4217', '#26581e', '#2f6c24', '#3d822c', '#4c9635', '#5ca63e']
      for (let i = 0; i < 62; i++) {
        const a = hash2(i, 1.3) * Math.PI * 2
        const r = 24 + Math.pow(hash2(i, 2.7), 0.72) * 188
        const cx = 256 + Math.cos(a) * r
        const cy = 245 + Math.sin(a) * r * 0.92
        const rot = a + (hash2(i, 4.1) - 0.5) * 0.9
        const len = 32 + hash2(i, 5.9) * 26
        const wid = 16 + hash2(i, 7.3) * 12
        g.save()
        g.translate(cx, cy)
        g.rotate(rot)
        const grad = g.createLinearGradient(-len, 0, len, 0)
        grad.addColorStop(0, palette[i % 3])
        grad.addColorStop(1, palette[3 + (i % 3)])
        g.fillStyle = grad
        g.beginPath()
        g.moveTo(-len, 0)
        g.quadraticCurveTo(0, -wid, len, 0)
        g.quadraticCurveTo(0, wid, -len, 0)
        g.fill()
        g.strokeStyle = 'rgba(180,220,120,0.35)'
        g.lineWidth = 1.6
        g.beginPath(); g.moveTo(-len * 0.85, 0); g.lineTo(len * 0.85, 0); g.stroke()
        g.restore()
      }
    }, 1, 1, true)
  }

  function getPalmFrondCutoutTex() {
    return makeCanvasTex('bot_palm_frond_v1', 512, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h)
      // 中央羽軸葉柄
      g.strokeStyle = '#5c782c'
      g.lineWidth = 7
      g.beginPath(); g.moveTo(0, h * 0.5); g.lineTo(w * 0.96, h * 0.5); g.stroke()
      // 38 對尖銳 V 字羽狀小葉（自然分離透光）
      const pairs = 38
      for (let i = 2; i < pairs; i++) {
        const u = i / pairs
        const x0 = u * w * 0.94
        const span = Math.sin(Math.pow(u, 0.72) * Math.PI) * (h * 0.46)
        const sweep = 24 + u * 34
        for (const sgn of [-1, 1]) {
          g.fillStyle = i % 3 === 0 ? '#3f7c26' : (i % 2 === 0 ? '#4f912f' : '#326920')
          g.beginPath()
          g.moveTo(x0 - 4, h * 0.5)
          g.quadraticCurveTo(x0 + sweep * 0.45, h * 0.5 + sgn * span * 0.65, x0 + sweep, h * 0.5 + sgn * span)
          g.quadraticCurveTo(x0 + sweep * 0.35, h * 0.5 + sgn * span * 0.42, x0 + 5, h * 0.5)
          g.closePath()
          g.fill()
        }
      }
    }, 1, 1, true)
  }

  // 雲杉圖集 1024²：左半＝整棵樹側影（遠景與樹心）、右上＝枝條俯視、右下＝枝條側視（小枝成簾下垂）
  function getSpruceAtlasTex() {
    return makeCanvasTex('bot_spruce_atlas_v1', 1024, 1024, (g) => {
      g.clearRect(0, 0, 1024, 1024)
      g.lineCap = 'round'
      const rn = (a, b) => hash2(a, b)
      const GREENS = ['#14261c', '#1b3325', '#23402d', '#2d4d34', '#19302a', '#38583a']
      const SNOW = ['#eef4fa', '#dfe9f3', '#c9d8e8']
      const line = (x0, y0, x1, y1, w, c) => {
        g.strokeStyle = c
        g.lineWidth = w
        g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke()
      }
      // 小枝：中軸＋兩側密生針葉
      const twig = (x, y, ang, len, seed, tone) => {
        const ca = Math.cos(ang), sa = Math.sin(ang)
        line(x, y, x + ca * len, y + sa * len, 3.2, '#2a2a1e')
        for (let i = 0; i < len / 2.1; i++) {
          const t = i / (len / 2.1), px = x + ca * len * t, py = y + sa * len * t
          for (const s of [-1, 1]) {
            const a = ang + s * (0.62 + rn(seed + i, 3) * 0.4), l = (8.5 + rn(seed + i, 5) * 5) * (1 - t * 0.45)
            line(px, py, px + Math.cos(a) * l, py + Math.sin(a) * l, 2.1, GREENS[Math.min(5, Math.floor(rn(seed + i, 7 + s) * 4 + tone))])
          }
        }
      }
      // 右上：枝條俯視（v=0 在樹幹端），羽狀分枝、中段最寬，上面壓著積雪
      g.save()
      g.beginPath(); g.rect(518, 4, 502, 504); g.clip()
      line(768, 506, 768, 40, 7, '#33291d')
      for (let k = 0; k < 23; k++) {
        const t = k / 23, y = 492 - t * 440
        const len = 225 * Math.sin(Math.min(1, 0.22 + t * 1.15) * Math.PI * 0.5) * (1 - Math.pow(t, 2.2)) + 34
        for (const s of [-1, 1]) twig(768, y, -Math.PI / 2 + s * (1.02 - t * 0.42), len * (0.86 + rn(k, 11 + s) * 0.2), k * 31 + s * 7 + 40, t * 2)
      }
      twig(768, 90, -Math.PI / 2, 70, 900, 2)
      for (let i = 0; i < 620; i++) {
        const t = rn(i, 21), s = rn(i, 22) < 0.5 ? -1 : 1, d = Math.pow(rn(i, 23), 1.35)
        const reach = 190 * Math.sin(Math.min(1, 0.22 + t * 1.15) * Math.PI * 0.5) * (1 - Math.pow(t, 2.2)) + 14
        if (gnoise2(t * 7 + s * 9, d * 3.1 + 5) < -0.12) continue
        const a = -Math.PI / 2 + s * (1.02 - t * 0.42), x = 768 + Math.cos(a) * reach * d, y = 492 - t * 440 + Math.sin(a) * reach * d
        const l = 7 + rn(i, 24) * 12
        line(x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, 4 + rn(i, 25) * 5, SNOW[i % 3])
      }
      g.restore()
      // 右下：枝條側視（u=0 在樹幹端），小枝一束束下垂，上緣一道積雪
      g.save()
      g.beginPath(); g.rect(518, 516, 502, 504); g.clip()
      for (let k = 0; k < 64; k++) {
        const t = rn(k, 31) * 0.96, x = 520 + t * 496
        const len = (150 + rn(k, 32) * 250) * Math.pow(Math.sin(Math.min(1, 0.25 + (1 - t) * 0.95) * Math.PI * 0.5), 1.2) * (1 - 0.55 * t)
        twig(x, 540 + rn(k, 33) * 18, Math.PI / 2 - 0.16 + (rn(k, 34) - 0.5) * 0.34, len, k * 29 + 300, (1 - k / 64) * 0.4 + k / 64)
      }
      line(518, 538, 1016, 538, 8, '#2b281c')
      for (let i = 0; i < 190; i++) {
        const t = rn(i, 41), x = 520 + t * 490, top = rn(i, 42)
        if (gnoise2(t * 9 + 3, 2.5) < -0.2) continue
        const y = 531 + top * top * 58
        line(x, y, x + 10 + rn(i, 43) * 10, y + 3 + rn(i, 44) * 8, 5 + (1 - top) * 6, SNOW[i % 3])
      }
      g.restore()
      // 左半：整棵樹。由下往上疊，每層枝條自樹幹外展下垂，枝上積雪、枝下深影
      g.save()
      g.beginPath(); g.rect(4, 4, 504, 1016); g.clip()
      line(256, 1020, 256, 60, 13, '#2c2319')
      const TI = 34
      for (let ti = 0; ti < TI; ti++) {
        const f = ti / (TI - 1), y = 958 - f * 900, R = 232 * Math.pow(1 - f, 0.82) + 9
        g.fillStyle = 'rgba(9,17,14,0.94)'
        g.beginPath()
        g.moveTo(256, y - 46)
        g.lineTo(256 + R * 0.62, y + 24); g.lineTo(256 - R * 0.62, y + 24)
        g.fill()
        const n = Math.round(17 - f * 9)
        for (let k = 0; k < n; k++) {
          // 方位角投影：先畫後側與兩側，再畫正面
          const c = Math.cos((k / (n - 1)) * Math.PI) * (0.94 + rn(ti * 19 + k, 51) * 0.14), rr = R * Math.abs(c), s = c < 0 ? -1 : 1
          const drop = 20 + R * 0.20 + (1 - Math.abs(c)) * 24, jy = (rn(ti * 19 + k, 52) - 0.5) * 18
          const N = Math.max(4, Math.round(rr / 8))
          for (let q = 0; q <= N; q++) {
            const t = q / N, x = 256 + s * rr * t, yy = y + jy + drop * (t * 1.5 - t * t * 0.55)
            const hang = (16 + R * 0.12) * (1 - t * 0.55), tn = Math.min(5, Math.floor(rn(ti * 19 + k, q + 60) * 3 + t * 2.4))
            for (let z = 0; z < 3; z++) line(x + (z - 1) * 4, yy, x + (z - 1) * 4 + s * 5, yy + hang * (0.7 + rn(ti + q, z + 80) * 0.5), 3, GREENS[Math.max(0, tn - z)])
          }
          if (rn(ti * 19 + k, 53) < 0.80) {
            const a = 0.18 + rn(ti * 19 + k, 54) * 0.2, b = 0.82 + rn(ti * 19 + k, 55) * 0.16
            for (let q = 0; q < 8; q++) {
              const t = a + ((b - a) * q) / 8, x = 256 + s * rr * t, yy = y + jy + drop * (t * 1.5 - t * t * 0.55) - 2
              if (rn(ti * 19 + k, q + 90) < 0.78) line(x, yy, x + (s * rr * (b - a)) / 9, yy + drop * 0.07, 4 + rn(q, ti + 95) * 4, SNOW[(q + ti) % 3])
            }
          }
        }
      }
      line(256, 78, 256, 14, 5, '#2d4d34')
      g.restore()
    })
  }

  function createFoliageShaderMat(mapTex, theme, skySunDir, isPine) {
    const folVert = [
      'attribute vec3 aLeafCol, aSmoothN;',
      'attribute float aWind;',
      'varying vec2 vUv;',
      'varying vec3 vWorld, vSmoothN, vLeafCol;',
      'uniform float uTime;',
      'void main() {',
      '  vUv = uv;',
      '  vLeafCol = aLeafCol;',
      '  mat4 inst = instanceMatrix;',
      '  vec4 wp = modelMatrix * inst * vec4(position, 1.0);',
      '  float phase = wp.x * 0.22 + wp.z * 0.19;',
      '  wp.x += sin(uTime * 1.9 + phase) * aWind * 0.14;',
      '  wp.z += cos(uTime * 1.5 + phase * 1.3) * aWind * 0.11;',
      '  vWorld = wp.xyz;',
      '  vSmoothN = normalize(mat3(modelMatrix) * mat3(inst) * aSmoothN);',
      '  gl_Position = projectionMatrix * viewMatrix * wp;',
      '}',
    ].join('\n')
    const folFrag = [
      'varying vec2 vUv;',
      'varying vec3 vWorld, vSmoothN, vLeafCol;',
      'uniform sampler2D uMap;',
      'uniform vec3 uSunDir, uSunCol, uSkyCol, uFog;',
      'uniform float uIsPine;',
      'uniform float uWxWet;',
      WX_NOISE_GLSL,
      WX_AIR_GLSL,
      'void main() {',
      '  vec4 tex = texture2D(uMap, vUv);',
      '  float cover = 1.0;',
      '  if (uIsPine > 0.5) {',
      '    // 細針葉在遠處 mipmap 會被平均到門檻以下而變稀疏：依縮小倍率補回覆蓋率，並以 MSAA 覆蓋遮罩柔化邊緣',
      '    vec2 tx = fwidth(vUv) * 1024.0;',
      '    float mip = max(0.0, log2(max(tx.x, tx.y)));',
      '    float al = tex.a * (1.0 + 0.28 * mip);',
      '    cover = clamp((al - 0.42) / max(fwidth(al), 0.08) + 0.5, 0.0, 1.0);',
      '    if (cover < 0.3) discard;',
      '    tex.rgb /= max(tex.a, 0.35) * 0.35 + 0.65;',
      '  } else if (tex.a < 0.38) discard;',
      '  vec3 n = normalize(vSmoothN);',
      '  vec3 view = normalize(cameraPosition - vWorld);',
      '  // 葉片表面 dFdx/dFdy 微起伏',
      '  vec3 dx = dFdx(vWorld), dy = dFdy(vWorld);',
      '  float lum = dot(tex.rgb, vec3(0.3, 0.59, 0.11));',
      '  vec3 r1 = cross(dy, n), r2 = cross(n, dx);',
      '  float det = dot(dx, r1);',
      '  vec3 pert = (dFdx(lum) * r1 + dFdy(lum) * r2) / max(1e-6, abs(det));',
      '  n = normalize(n - sign(det) * clamp(pert * 0.14, vec3(-0.18), vec3(0.18)));',
      '  float nl = max(0.0, dot(n, uSunDir));',
      '  float wrapNl = max(0.0, (dot(n, uSunDir) + 0.38) / 1.38);',
      '  // 葉片背光次表面散射 (SSS) 與蠟質高光',
      '  float sss = pow(max(0.0, dot(view, -uSunDir + n * 0.3)), 3.0) * (1.0 - uIsPine * 0.55);',
      '  vec3 h = normalize(uSunDir + view);',
      '  float spec = pow(max(0.0, dot(n, h)), 36.0) * 0.18 * nl;',
      '  vec3 albedo = tex.rgb * vLeafCol * (1.0 - 0.16 * uWxWet);',
      '  vec3 sunC = uSunCol * wxCloudAt(vWorld);',
      '  vec3 col = albedo * (uSkyCol * (0.34 + 0.18 * n.y) + sunC * wrapNl * 0.82) + albedo * sunC * sss * 0.55 + sunC * spec;',
      '  float dist = length(cameraPosition - vWorld);',
      '  float fogF = 1.0 - exp(-pow(dist * 0.00105, 2.0));',
      '  col = wxAerial(col, uFog, fogF, vWorld);',
      '  gl_FragColor = vec4(col, cover);',
      '}',
    ].join('\n')
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uMap: { value: mapTex },
        uSunDir: { value: skySunDir },
        uSunCol: { value: new THREE.Color(theme.night ? '#38bdf8' : theme.sunColor) },
        uSkyCol: { value: new THREE.Color(theme.hemiSky) },
        uFog: { value: new THREE.Color(theme.fogColor) },
        uIsPine: { value: isPine ? 1.0 : 0.0 },
        ...wxU,
      },
      vertexShader: folVert,
      fragmentShader: folFrag,
      side: THREE.DoubleSide,
      extensions: { derivatives: true },
      alphaToCoverage: Boolean(isPine),
    })
    if (isPine) {
      // 陰影深度材質會向本材質取 map／alphaTest：不設的話枝卡會投出整片方形影子
      mat.map = mapTex
      mat.alphaTest = 0.4
    }
    foliageTimeUniforms.push(mat.uniforms.uTime)
    return mat
  }

  function appendLeafCard(posArr, uvArr, smArr, colArr, windArr, idxArr, cx, cy, cz, yaw, pitch, cardW, cardH, nx, ny, nz, ao, windW) {
    const base = posArr.length / 3
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'))
    const hw = cardW * 0.5, hh = cardH * 0.5
    const corners = [[-hw, -hh, 0], [hw, -hh, 0], [hw, hh, 0], [-hw, hh, 0]]
    const uvs = [[0, 0], [1, 0], [1, 1], [0, 1]]
    const v = new THREE.Vector3()
    for (let i = 0; i < 4; i++) {
      v.set(corners[i][0], corners[i][1], corners[i][2]).applyQuaternion(q)
      posArr.push(cx + v.x, cy + v.y, cz + v.z)
      uvArr.push(uvs[i][0], uvs[i][1])
      smArr.push(nx, ny, nz)
      colArr.push(ao * 0.90, ao, ao * 0.85)
      windArr.push(windW)
    }
    idxArr.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }

  const biomeTreeGeoCache = new Map()
  function getBiomeTreeGeos(propType) {
    if (biomeTreeGeoCache.has(propType)) return biomeTreeGeoCache.get(propType)

    // 八角石砌樹穴花壇底座
    const py = createYard()
    py.rod([0, -0.25, 0], [0, 0.26, 0], 1.12, propType === 'palm' ? '#d6c7ae' : '#94989e', 1.06, 8)
    py.rod([0, 0.26, 0], [0, 0.34, 0], 1.14, propType === 'palm' ? '#e7dcc8' : '#b8bcc2', 1.10, 8)
    py.rod([0, 0.18, 0], [0, 0.35, 0], 0.90, propType === 'palm' ? '#b89f78' : '#2e241b', 0.88, 8)
    const planterGeo = py.finish()

    const posArr = [], uvArr = [], smArr = [], colArr = [], windArr = [], idxArr = []

    if (propType === 'palm') {
      // 夕陽海岸彎曲環紋椰棗樹幹 + 18 片 5 段式弧形 Alpha-Cutout 羽狀椰葉
      const ty = createYard()
      const segs = 9
      let px = 0, pyy = -0.3, pz = 0
      for (let s = 0; s < segs; s++) {
        const t0 = s / segs, t1 = (s + 1) / segs
        const nx = Math.sin(t1 * 1.45) * 0.95
        const ny = -0.3 + t1 * 7.8
        const nz = Math.cos(t1 * 0.9) * 0.28 - 0.28
        ty.rod([px, pyy, pz], [nx, ny, nz], 0.34 - t0 * 0.13, s % 2 === 0 ? '#785a40' : '#654932', 0.34 - t1 * 0.13, 8)
        px = nx; pyy = ny; pz = nz
      }
      ty.rod([px, pyy - 0.1, pz], [px + 0.06, pyy + 0.55, pz], 0.22, '#3f5228', 0.18, 8)
      const tipX = px + 0.06, tipY = pyy + 0.52, tipZ = pz

      // 18 片 5 段式下垂弧形羽狀椰葉卡片（每片帶平滑法線與風擺權重）
      for (let f = 0; f < 18; f++) {
        const upper = f >= 10
        const ang = (f / (upper ? 8 : 10)) * Math.PI * 2 + (upper ? 0.35 : 0.1)
        const len = upper ? 2.65 : 3.45
        const lift = upper ? 1.25 : 0.45
        const droop = upper ? -0.55 : -1.75
        const dirX = Math.cos(ang), dirZ = Math.sin(ang)
        const sideX = -dirZ, sideZ = dirX
        const base = posArr.length / 3
        const ribSegs = 5
        for (let k = 0; k <= ribSegs; k++) {
          const u = k / ribSegs
          const dist = u * len
          const yy = tipY + lift * Math.sin(u * Math.PI * 0.68) + droop * u * u
          const cx = tipX + dirX * dist, cz = tipZ + dirZ * dist
          const hw = 0.58 * (0.45 + 0.55 * Math.sin(u * Math.PI * 0.85))
          const tiltDown = 0.16 * u
          for (const sgn of [-1, 1]) {
            posArr.push(cx + sideX * sgn * hw, yy - tiltDown, cz + sideZ * sgn * hw)
            uvArr.push(u, sgn < 0 ? 0 : 1)
            smArr.push(dirX * 0.35, 0.90, dirZ * 0.35)
            const ao = 0.68 + 0.32 * (upper ? 1 : u)
            colArr.push(ao * 0.95, ao, ao * 0.82)
            windArr.push(u * u)
          }
          if (k < ribSegs) {
            const a = base + k * 2, b = a + 1, c = a + 2, d = a + 3
            idxArr.push(a, c, b, b, c, d)
          }
        }
      }
      const crownGeo = new THREE.BufferGeometry()
      crownGeo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3))
      crownGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2))
      crownGeo.setAttribute('aSmoothN', new THREE.Float32BufferAttribute(smArr, 3))
      crownGeo.setAttribute('aLeafCol', new THREE.Float32BufferAttribute(colArr, 3))
      crownGeo.setAttribute('aWind', new THREE.Float32BufferAttribute(windArr, 1))
      crownGeo.setIndex(idxArr)
      crownGeo.computeVertexNormals()
      const res = { planterGeo, trunkGeo: ty.finish(), crownGeo, mapTex: getPalmFrondCutoutTex(), isPine: false }
      planterGeo.userData.shared = true; res.trunkGeo.userData.shared = true; crownGeo.userData.shared = true
      biomeTreeGeoCache.set(propType, res)
      return res
    }

    if (propType === 'pine') {
      // 阿爾卑斯雲杉：16 層枝條，每枝＝下彎的俯視枝面＋垂掛的側視枝簾；樹心以整樹側影填滿，不露空隙
      const ty = createYard()
      for (let r = 0; r < 5; r++) {
        const ra = (r / 5) * Math.PI * 2 + 0.3
        ty.rod([Math.cos(ra) * 0.52, -0.4, Math.sin(ra) * 0.52], [0, 0.7, 0], 0.14, '#3a2c22', 0.10, 6)
      }
      ty.rod([0, -0.5, 0], [0, 9.0, 0], 0.27, '#453529', 0.03, 9)
      const vtx = (x, y, z, u, v, nx, ny, nz, ao, wd) => {
        const l = Math.hypot(nx, ny, nz)
        posArr.push(x, y, z); uvArr.push(u, v); smArr.push(nx / l, ny / l, nz / l)
        colArr.push(ao, ao, ao * 1.03); windArr.push(wd)
        return posArr.length / 3 - 1
      }
      const quad = (a, b, c, d) => idxArr.push(a, b, c, a, c, d)
      const TIERS = 16
      for (let ti = 0; ti < TIERS; ti++) {
        const f = ti / (TIERS - 1), y0 = 1.25 + f * 7.35, R = 2.55 * Math.pow(1 - f, 0.84) + 0.34
        const count = Math.round(9 - f * 4)
        for (let k = 0; k < count; k++) {
          const sd = ti * 13 + k, ang = (k / count) * Math.PI * 2 + ti * 1.13 + (hash2(sd, 3) - 0.5) * 0.4
          const dx = Math.cos(ang), dz = Math.sin(ang), L = R * (0.82 + 0.32 * hash2(sd, 5)), yb = y0 + (hash2(sd, 7) - 0.5) * 0.36
          const W = L * 0.40 + 0.10, H = L * 0.34 + 0.16, droop = 0.62 - f * 0.66
          const pt = (s) => [dx * L * s, yb + L * (0.14 * s - droop * s * s + 0.16 * s * s * s), dz * L * s]
          const rows = [], hang = []
          for (let q = 0; q <= 2; q++) {
            const s = q / 2, [x, y, z] = pt(s), ao = 0.42 + 0.58 * s, wd = (0.15 + f * 0.5) * s
            const v = 0.5 + 0.5 * (0.008 + s * 0.984)
            rows.push([-1, 0, 1].map((e) => vtx(x - dz * e * W, y - Math.abs(e) * W * 0.38, z + dx * e * W, 0.75 + e * 0.244, v, dx * 0.7 - dz * e * 0.5, 0.85, dz * 0.7 + dx * e * 0.5, ao, wd)))
            hang.push([0, 1].map((e) => vtx(x, y + 0.05 - e * H, z, 0.506 + s * 0.488, 0.492 - e * 0.484, dx, 0.42 - e * 0.3, dz, ao * (1 - e * 0.28), wd)))
          }
          for (let q = 0; q < 2; q++) {
            quad(rows[q][0], rows[q][1], rows[q + 1][1], rows[q + 1][0])
            quad(rows[q][1], rows[q][2], rows[q + 1][2], rows[q + 1][1])
            quad(hang[q][0], hang[q][1], hang[q + 1][1], hang[q + 1][0])
          }
        }
      }
      // 樹心與遠景：交叉的整樹側影；法線朝外上方，各面明暗連續
      const silhouette = (w, y1, y2, planes, ao0) => {
        for (let k = 0; k < planes; k++) {
          const a = (k / planes) * Math.PI + 0.35, cx = Math.cos(a), cz = Math.sin(a), ids = []
          for (let r = 0; r <= 2; r++) for (const e of [-1, 0, 1]) {
            const v = r / 2, hw = w * (e ? 1 : 0)
            ids.push(vtx(cx * hw * e, y1 + (y2 - y1) * v, cz * hw * e, 0.25 + e * 0.244, 0.008 + v * 0.984, cx * e + cz * 0.35, 0.55, cz * e - cx * 0.35, ao0 * (0.78 + 0.22 * v), 0.3 * v))
          }
          for (let r = 0; r < 2; r++) for (let e = 0; e < 2; e++) { const b = r * 3 + e; quad(ids[b], ids[b + 1], ids[b + 4], ids[b + 3]) }
        }
      }
      const packCrown = () => {
        const geo = new THREE.BufferGeometry()
        geo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3))
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2))
        geo.setAttribute('aSmoothN', new THREE.Float32BufferAttribute(smArr, 3))
        geo.setAttribute('aLeafCol', new THREE.Float32BufferAttribute(colArr, 3))
        geo.setAttribute('aWind', new THREE.Float32BufferAttribute(windArr, 1))
        geo.setIndex(idxArr)
        geo.computeVertexNormals()
        geo.userData.shared = true
        return geo
      }
      silhouette(1.55, 0.55, 9.7, 3, 0.62)
      const crownGeo = packCrown()
      for (const a of [posArr, uvArr, smArr, colArr, windArr, idxArr]) a.length = 0
      silhouette(2.75, 0.2, 9.75, 3, 1)
      const farGeo = packCrown()
      // 樹腳雪堆（取代不合山區的石砌花壇）
      const my = createYard()
      my.rod([0, -0.5, 0], [0, 0.10, 0], 1.9, '#e6eef5', 1.15, 14)
      my.rod([0, 0.10, 0], [0, 0.30, 0], 1.15, '#f1f6fa', 0.35, 14)
      const res = { planterGeo: my.finish(), trunkGeo: ty.finish(), crownGeo, farGeo, mapTex: getSpruceAtlasTex(), isPine: true }
      res.planterGeo.userData.shared = true; res.trunkGeo.userData.shared = true
      biomeTreeGeoCache.set(propType, res)
      return res
    }

    // 澳門東望洋亞熱帶大榕樹：板根 + 扭轉主幹 + 5 主枝 + 10 側枝 + 氣根 + 88 片交叉植物學葉片卡
    const ty = createYard()
    for (let r = 0; r < 5; r++) {
      const ra = (r / 5) * Math.PI * 2 + 0.2
      ty.rod([Math.cos(ra) * 0.56, -0.45, Math.sin(ra) * 0.56], [0, 0.85, 0], 0.18, '#4e3f32', 0.13, 6)
    }
    ty.wire([[0, -0.4, 0], [0.08, 1.4, -0.05], [-0.04, 3.2, 0.06], [0, 4.1, 0]], 0.34, '#5a493a', 10, false, 8)
    const limbs = [
      [-1.45, 5.1,  0.52], [ 1.45, 5.15, -0.44],
      [ 0.20, 5.25,  1.35], [-0.30, 5.15, -1.30], [0.0, 5.95, 0.0],
    ]
    limbs.forEach((lb, li) => {
      ty.rod([0, 3.45, 0], lb, 0.20, '#5a493a', 0.10, 7)
      ty.rod(lb, [lb[0] * 1.25, lb[1] + 0.75, lb[2] * 1.25], 0.10, '#635141', 0.05, 6)
      if (li % 2 === 0 && li < 4) {
        ty.rod([lb[0] * 0.85, lb[1] - 0.1, lb[2] * 0.85], [lb[0] * 0.88, 1.5, lb[2] * 0.88], 0.028, '#4a3c30', 0.018, 5)
      }
    })
    // 圍繞 5 組主枝端點生成 88 片交叉層疊葉叢卡牌（附帶球化法線與深部 AO）
    const subCrowns = [
      [-1.55, 5.45,  0.55, 1.75], [ 1.55, 5.50, -0.45, 1.75],
      [ 0.20, 5.65,  1.45, 1.65], [-0.30, 5.55, -1.40, 1.65], [0.0, 6.45, 0.0, 1.95],
    ]
    subCrowns.forEach((sc, sci) => {
      const [bx, by, bz, rad] = sc
      const cardsPerCrown = sci === 4 ? 24 : 16
      for (let k = 0; k < cardsPerCrown; k++) {
        const s0 = hash2(sci * 31 + k, 1.9)
        const s1 = hash2(sci * 31 + k, 4.3)
        const theta = s0 * Math.PI * 2
        const phi = Math.acos(2 * s1 - 1)
        const rOff = rad * (0.45 + 0.55 * hash2(sci * 31 + k, 7.1))
        const nx = Math.sin(phi) * Math.cos(theta)
        const ny = Math.cos(phi)
        const nz = Math.sin(phi) * Math.sin(theta)
        const cx = bx + nx * rOff, cy = by + ny * rOff * 0.78, cz = bz + nz * rOff
        const ao = Math.max(0.32, Math.min(1.0, 0.52 + ny * 0.42 + (sci === 4 ? 0.12 : 0)))
        const windW = Math.max(0.15, (cy - 3.8) / 4.2)
        appendLeafCard(posArr, uvArr, smArr, colArr, windArr, idxArr, cx, cy, cz, theta, 0.35 * ny, 1.85, 1.85, nx, ny, nz, ao, windW)
        appendLeafCard(posArr, uvArr, smArr, colArr, windArr, idxArr, cx, cy, cz, theta + Math.PI * 0.5, -0.35 * ny, 1.80, 1.80, nx, ny, nz, ao, windW)
      }
    })
    const crownGeo = new THREE.BufferGeometry()
    crownGeo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3))
    crownGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2))
    crownGeo.setAttribute('aSmoothN', new THREE.Float32BufferAttribute(smArr, 3))
    crownGeo.setAttribute('aLeafCol', new THREE.Float32BufferAttribute(colArr, 3))
    crownGeo.setAttribute('aWind', new THREE.Float32BufferAttribute(windArr, 1))
    crownGeo.setIndex(idxArr)
    crownGeo.computeVertexNormals()
    const res = { planterGeo, trunkGeo: ty.finish(), crownGeo, mapTex: getBroadleafClusterTex(), isPine: false }
    planterGeo.userData.shared = true; res.trunkGeo.userData.shared = true; crownGeo.userData.shared = true
    biomeTreeGeoCache.set(propType, res)
    return res
  }

  // ── 導角方塊幾何（純 Three.js 無相依，提供邊緣高光）──
  function makeRoundedBoxGeo(wx, wy, wz, r, segs = 2) {
    const rad = Math.min(r, wx * 0.45, wy * 0.45, wz * 0.45)
    const geo = new THREE.BoxGeometry(wx, wy, wz, segs * 2 + 1, segs * 2 + 1, segs * 2 + 1)
    if (rad <= 0.0005) return geo
    const pos = geo.attributes.position
    const hx = wx * 0.5 - rad
    const hy = wy * 0.5 - rad
    const hz = wz * 0.5 - rad
    const v = new THREE.Vector3()
    const c = new THREE.Vector3()
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i)
      c.set(
        Math.max(-hx, Math.min(hx, v.x)),
        Math.max(-hy, Math.min(hy, v.y)),
        Math.max(-hz, Math.min(hz, v.z))
      )
      v.sub(c)
      if (v.lengthSq() > 1e-8) {
        v.normalize().multiplyScalar(rad).add(c)
        pos.setXYZ(i, v.x, v.y, v.z)
      }
    }
    geo.computeVertexNormals()
    return geo
  }

  // ── Yard 單一 Buffer 幾何批次器（安全處理索引／非索引幾何，保留硬邊法線）──
  function createYard() {
    const xyz = [], normals = [], cols = [], indices = []
    const qId = new THREE.Quaternion()
    const sOne = new THREE.Vector3(1, 1, 1)
    function add(g, hex, p, q, scale) {
      if (p) {
        g.applyMatrix4(
          new THREE.Matrix4().compose(
            new THREE.Vector3(p[0], p[1], p[2]),
            q || qId,
            scale ? new THREE.Vector3(scale[0], scale[1], scale[2]) : sOne
          )
        )
      }
      const pos = g.getAttribute('position')
      const nrm = g.getAttribute('normal')
      const base = xyz.length / 3
      const c = new THREE.Color(hex)
      for (let i = 0; i < pos.count; i++) {
        xyz.push(pos.getX(i), pos.getY(i), pos.getZ(i))
        normals.push(nrm.getX(i), nrm.getY(i), nrm.getZ(i))
        cols.push(c.r, c.g, c.b)
      }
      const idx = g.getIndex()
      if (idx) {
        for (let i = 0; i < idx.count; i++) indices.push(base + idx.getX(i))
      } else {
        for (let i = 0; i < pos.count; i++) indices.push(base + i)
      }
      g.dispose()
    }
    return {
      box(p, size, hex, rounding = 0, rot = [0, 0, 0]) {
        const g = rounding > 0 ? makeRoundedBoxGeo(size[0], size[1], size[2], rounding, 2) : new THREE.BoxGeometry(size[0], size[1], size[2], 1, 1, size[2] > 20 ? Math.ceil(size[2] / 5) : 1)
        add(g, hex, p, new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2], 'YXZ')))
      },
      rod(a, b, r, hex, tip = r, steps = 8) {
        const va = new THREE.Vector3(a[0], a[1], a[2])
        const vb = new THREE.Vector3(b[0], b[1], b[2])
        const dir = vb.clone().sub(va)
        const len = dir.length()
        if (len < 1e-5) return
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())
        add(new THREE.CylinderGeometry(tip, r, len, steps), hex, [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5], q)
      },
      ball(p, r, hex, scale) {
        add(new THREE.SphereGeometry(r, 28, 18), hex, p, null, scale)
      },
      wire(pts, r, hex, segs = pts.length * 4, closed = false, sides = 6) {
        const curve = new THREE.CatmullRomCurve3(pts.map((pt) => new THREE.Vector3(pt[0], pt[1], pt[2])), closed)
        add(new THREE.TubeGeometry(curve, segs, r, sides, closed), hex)
      },
      ring(p, r, tube, hex, rot = [0, 0, 0], arc = Math.PI * 2) {
        add(
          new THREE.TorusGeometry(r, tube, 10, Math.max(8, Math.ceil(6 * arc)), arc),
          hex,
          p,
          new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2]))
        )
      },
      finish() {
        const geo = new THREE.BufferGeometry()
        geo.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3))
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
        geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3))
        geo.setIndex(indices)
        return geo
      },
    }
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
      // 縱斷面疊加：[u, 高度 m]；平緩起伏 → 葡京彎後階梯盲坡 → 山頂 → 壓縮谷 → 陡降髮夾 → 終點前小丘
      elev: [[0, 0.5], [0.04, 0.5], [0.075, 1.8], [0.125, 8], [0.18, 4], [0.235, 9], [0.28, 12.3], [0.304, 18.5], [0.318, 23.6], [0.328, 27.6], [0.343, 26.4], [0.372, 36.5], [0.393, 43.5], [0.408, 41.8], [0.435, 50], [0.455, 57], [0.47, 55.2], [0.515, 64], [0.535, 64.5], [0.568, 54], [0.583, 49], [0.597, 52.5], [0.622, 56.5], [0.636, 57.5], [0.676, 42.5], [0.724, 24], [0.772, 12.5], [0.8, 12.5], [0.835, 16], [0.885, 5], [0.925, 9.5], [0.975, 0.5]],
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
    macau_pro: {
      pts: [
        [0, 0, 80], [0, 0, -140], [28, 0, -290], [150, 1, -355], [265, 2, -295], [270, 6, -165], [205, 16, -75], [280, 26, 15],
        [245, 29, 125], [145, 23, 145], [195, 14, 225], [145, 10, 275], [95, 7, 215], [60, 5, 285], [10, 3, 250], [-10, 1, 195],
      ],
      corners: [
        { u: 0.12, dir: '↱', name: '水塘彎', sev: 1 },
        { u: 0.27, dir: '↱', name: '葡京彎', sev: 3 },
        { u: 0.40, dir: '↰', name: '嚤囉園', sev: 2 },
        { u: 0.50, dir: '↰', name: '割狗環', sev: 2 },
        { u: 0.67, dir: '↺', name: '髮夾彎', sev: 3 },
        { u: 0.77, dir: '↱', name: '警察彎', sev: 2 },
        { u: 0.81, dir: '↰', name: '漁人碼頭 S 彎', sev: 3 },
        { u: 0.86, dir: '↱', name: '回馬彎', sev: 2 },
      ],
    },
    sunset_pro: {
      pts: [
        [0, 0, 60], [0, 0, -160], [85, 2, -300], [160, 4, -240], [220, 5, -320], [290, 0, -150], [220, 2, -60],
        [265, 2, 0], [170, 6, 110], [230, 4, 180], [195, 3, 240], [85, 0, 275], [110, 0, 200], [-20, 0, 160],
      ],
      corners: [
        { u: 0.21, dir: '↱', name: '黃金海岸彎', sev: 2 },
        { u: 0.28, dir: '↰', name: '斷崖 S 彎', sev: 3 },
        { u: 0.34, dir: '↱', name: '燈塔髮夾', sev: 3 },
        { u: 0.51, dir: '↰', name: '碼頭急彎', sev: 2 },
        { u: 0.56, dir: '↱', name: '棕櫚 S 彎', sev: 2 },
        { u: 0.65, dir: '↰', name: '浪花彎', sev: 2 },
        { u: 0.80, dir: '↱', name: '海灣迴旋', sev: 3 },
        { u: 0.86, dir: '↰', name: '終點 S 彎', sev: 2 },
      ],
    },
    tokyo_pro: {
      pts: [
        [0, 0, 60], [0, 0, -190], [70, 4, -340], [140, 6, -280], [205, 8, -345], [280, 6, -210], [195, 2, -105],
        [260, 0, 20], [180, 3, 70], [210, 5, 160], [95, 4, 235], [60, 2, 170], [-15, 0, 150],
      ],
      corners: [
        { u: 0.25, dir: '↱', name: '台場交流道', sev: 2 },
        { u: 0.31, dir: '↰', name: '彩虹 S 彎', sev: 3 },
        { u: 0.37, dir: '↱', name: '彩虹大橋彎', sev: 3 },
        { u: 0.55, dir: '↰', name: '芝浦迴旋', sev: 2 },
        { u: 0.63, dir: '↱', name: '港區急彎', sev: 3 },
        { u: 0.70, dir: '↰', name: '汐留 S 彎', sev: 2 },
        { u: 0.84, dir: '↱', name: '銀座高架彎', sev: 2 },
        { u: 0.90, dir: '↰', name: '築地彎', sev: 2 },
      ],
    },
    alpine_pro: {
      pts: [
        [0, 0, 60], [0, 2, -160], [95, 15, -280], [220, 28, -230], [165, 35, -100], [265, 30, 20], [230, 19, 160],
        [175, 14, 110], [120, 10, 240], [25, 4, 170],
      ],
      corners: [
        { u: 0.26, dir: '↱', name: '冰川爬坡彎', sev: 2 },
        { u: 0.35, dir: '↱', name: '雪峰彎', sev: 2 },
        { u: 0.46, dir: '↰', name: '冰河彎', sev: 2 },
        { u: 0.67, dir: '↺', name: '雪峰髮夾彎', sev: 3 },
        { u: 0.72, dir: '↻', name: '松林雙髮夾', sev: 3 },
        { u: 0.82, dir: '↱', name: '山谷加速彎', sev: 2 },
      ],
    },
  }

  let trackGroup = null
  let terrainTex = null
  let shoreTex = null
  const _spSize = new THREE.Vector2()
  let rainSystem = null
  let snowSystem = null
  let leafSystem = null
  let leafEmitters = []
  let skyUniforms = null
  let waterUniforms = null
  let foliageTimeUniforms = []
  let startLights = []
  let racingLineMesh = null
  let showRacingLine = true
  let currentTrackId = 'macau'
  let activeTrack = null
  raceWeatherReady = true

  // ── Shader program 跨賽道保留：材質 dispose 會連帶刪除 program，換道時就得全部重編 ──
  // ShaderMaterial 的 program 以原始碼登錄編號比對，每種原始碼留一份材質才能沿用編號
  const shaderKeepers = new Map()
  function keepShaderSource(m) {
    if (!m.isShaderMaterial) return false
    const key = m.vertexShader + m.fragmentShader
    const kept = shaderKeepers.get(key)
    if (kept) return kept === m // 同一材質可能掛在多個 mesh 上，走訪到第二次時仍要保留
    shaderKeepers.set(key, m)
    for (const u of Object.values(m.uniforms)) if (u.value && u.value.isTexture) u.value = null
    return true
  }
  const pinnedPrograms = new WeakSet()
  function pinPrograms() {
    for (const p of renderer.info.programs) {
      if (pinnedPrograms.has(p)) continue
      pinnedPrograms.add(p)
      p.usedTimes++
    }
  }
  // 換道後先在背景平行編譯 shader，期間保留上一張畫面並顯示載入提示，避免主執行緒卡死
  let compileState = 'idle'
  let compileDeadline = 0
  function sceneShadersReady() {
    if (compileState === 'idle') return true
    if (compileState === 'queued') {
      try {
        wxCompileHook(true)
        hdrPipeline.compile(scene, camera)
      } catch {}
      wxCompileHook(false)
      compileState = 'compiling'
      compileDeadline = performance.now() + 4000
    }
    if (performance.now() < compileDeadline && !renderer.info.programs.every((p) => p.isReady())) return false
    compileState = 'idle'
    pinPrograms()
    resetFpsSampling()
    return true
  }

  function disposeGroup(g) {
    if (!g) return
    g.traverse((obj) => {
      if (obj.geometry && !(obj.geometry.userData && obj.geometry.userData.shared)) obj.geometry.dispose()
      if (obj.isInstancedMesh) obj.dispose() // 釋放 instanceMatrix／instanceColor 的 GPU buffer
      if (obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
        for (const m of mats) if (!m.userData.shared && !keepShaderSource(m)) m.dispose()
      }
    })
  }

  // ── 大型 InstancedMesh 依空間切塊：整條賽道的樹／建築原本共用一個包圍球，永遠不會被視錐剔除 ──
  const CHUNK_CELL = 160
  const CHUNK_MIN_TRIS = 8000
  function chunkInstancedMeshes(group) {
    const m4 = new THREE.Matrix4()
    const col = new THREE.Color()
    for (const src of group.children.slice()) {
      if (!src.isInstancedMesh || !src.frustumCulled) continue
      const geo = src.geometry
      const tris = (geo.index ? geo.index.count : geo.attributes.position.count) / 3
      if (tris * src.count < CHUNK_MIN_TRIS) continue
      // 幾何帶逐實例屬性者（高樓 aBldgStyle）索引無法直接重排，維持原樣
      if (Object.values(geo.attributes).some((a) => a.isInstancedBufferAttribute)) continue
      const cells = new Map()
      for (let i = 0; i < src.count; i++) {
        src.getMatrixAt(i, m4)
        const key = Math.floor(m4.elements[12] / CHUNK_CELL) + ',' + Math.floor(m4.elements[14] / CHUNK_CELL)
        const list = cells.get(key)
        if (list) list.push(i)
        else cells.set(key, [i])
      }
      if (cells.size < 2) continue
      for (const ids of cells.values()) {
        const im = new THREE.InstancedMesh(geo, src.material, ids.length)
        ids.forEach((id, k) => {
          src.getMatrixAt(id, m4)
          im.setMatrixAt(k, m4)
          if (src.instanceColor) {
            src.getColorAt(id, col)
            im.setColorAt(k, col)
          }
        })
        im.castShadow = src.castShadow
        im.receiveShadow = src.receiveShadow
        im.renderOrder = src.renderOrder
        im.position.copy(src.position)
        im.quaternion.copy(src.quaternion)
        im.scale.copy(src.scale)
        im.computeBoundingSphere()
        im.boundingSphere.radius += 1.5 // 預留樹冠隨風擺動的位移
        group.add(im)
      }
      group.remove(src)
      src.dispose()
    }
  }

  // ── 起跑區結構沿賽道彎曲：原本是筆直長條，賽道轉彎後維修站與看台會伸進路面 ──
  function bendStraightGroup(group, curve, u0, WL) {
    group.updateMatrix()
    const kids = group.children.slice(), v = new THREE.Vector3(), n = new THREE.Vector3()
    const up = new THREE.Vector3(0, 1, 0), cache = new Map()
    const frame = (z) => {
      const key = Math.round(z * 20)
      let f = cache.get(key)
      if (!f) {
        const u = (((u0 + key / 20 / WL) % 1) + 1) % 1
        const t = curve.getTangentAt(u).normalize()
        const l = new THREE.Vector3().crossVectors(up, t).normalize()
        f = { p: curve.getPointAt(u), l, f: new THREE.Vector3().crossVectors(l, up), z: key / 20 }
        cache.set(key, f)
      }
      return f
    }
    group.position.set(0, 0, 0)
    group.quaternion.identity()
    for (const m of kids) {
      m.updateMatrix()
      const g = m.geometry.clone()
      g.applyMatrix4(m.matrix)
      const P = g.attributes.position, N = g.attributes.normal
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i); n.fromBufferAttribute(N, i)
        const f = frame(v.z)
        const dz = v.z - f.z // 取樣格內的餘量，細管不會被壓扁
        P.setXYZ(i, f.p.x + f.l.x * v.x + f.f.x * dz, f.p.y + v.y, f.p.z + f.l.z * v.x + f.f.z * dz)
        N.setXYZ(i, f.l.x * n.x + f.f.x * n.z, n.y, f.l.z * n.x + f.f.z * n.z)
      }
      m.geometry.dispose()
      m.geometry = g
      m.position.set(0, 0, 0); m.quaternion.identity(); m.scale.set(1, 1, 1)
    }
  }

  // ── 觀眾 ──
  // 頂點色是「部位遮罩」而非顏色：R＝上衣（instanceColor）、G＝膚色、B＝褲裙與頭髮；膚色髮色由位置雜湊決定
  const PERSON_SEAT = 0.5, PERSON_STAND = 0.9
  function makePersonGeo(seated, photo = false) {
    const y = createYard(), b = seated ? PERSON_SEAT : PERSON_STAND
    y.rod([0, b - 0.06, 0], [0, b + 0.5, 0], 0.15, '#f00000', 0.19, 6)
    y.rod([0, b + 0.46, 0], [0, b + 0.6, 0.01], 0.055, '#00d000', 0.055, 5)
    y.rod([0, b + 0.57, 0.015], [0, b + 0.65, 0.02], 0.06, '#00f000', 0.092, 6)
    y.rod([0, b + 0.65, 0.02], [0, b + 0.77, 0.015], 0.092, '#00ff00', 0.094, 6)
    y.rod([0, b + 0.64, -0.03], [0, b + 0.75, -0.02], 0.085, '#000090', 0.106, 6)
    y.rod([0, b + 0.75, -0.01], [0, b + 0.815, -0.008], 0.108, '#000090', 0.085, 6)
    y.rod([0, b + 0.815, -0.008], [0, b + 0.845, -0.008], 0.085, '#000090', 0.03, 6)
    if (seated) {
      y.box([0, b - 0.02, 0.2], [0.34, 0.16, 0.46], '#0000ff')
      y.box([0, b - 0.27, 0.4], [0.3, 0.42, 0.13], '#0000c8')
    } else {
      y.box([-0.09, b * 0.48, 0], [0.14, b * 0.96, 0.17], '#0000ff')
      y.box([0.09, b * 0.48, 0], [0.14, b * 0.96, 0.17], '#0000ee')
    }
    const bodyN = y.finish().attributes.position.count // 之後加入的頂點全屬手臂
    if (photo) {
      // 攝影記者：反光背心、雙手舉機、白色長鏡頭＋遮光罩、機頂閃光燈、單腳架、相機包（中性色＝直接使用頂點色）
      for (const s of [-1, 1]) {
        y.rod([s * 0.22, b + 0.45, 0], [s * 0.25, b + 0.26, 0.2], 0.066, '#d80000', 0.056, 6)
        y.rod([s * 0.25, b + 0.26, 0.2], [s * 0.07, b + 0.58, s > 0 ? 0.25 : 0.42], 0.05, '#00e800', 0.042, 6)
      }
      y.box([0, b + 0.24, 0], [0.405, 0.05, 0.36], '#e6e6e6')
      y.box([0, b + 0.66, 0.2], [0.17, 0.13, 0.1], '#080808')
      y.rod([0, b + 0.655, 0.25], [0, b + 0.645, 0.5], 0.048, '#d6d6d6', 0.062, 9)
      y.rod([0, b + 0.645, 0.5], [0, b + 0.64, 0.62], 0.072, '#0c0c0c', 0.08, 9)
      y.box([0, b + 0.77, 0.21], [0.085, 0.1, 0.08], '#0c0c0c')
      y.box([0, b + 0.79, 0.255], [0.075, 0.05, 0.012], '#f4f4f4')
      y.rod([0, 0, 0.4], [0, b + 0.59, 0.4], 0.014, '#1c1c1c', 0.018, 5)
      y.box([0.25, b + 0.02, -0.06], [0.14, 0.24, 0.3], '#141414')
      const g = y.finish()
      g.setAttribute('aArm', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count), 1))
      return g
    }
    for (const s of [-1, 1]) {
      y.rod([s * 0.235, b + 0.46, 0], [s * 0.25, b + 0.2, 0.02], 0.068, '#d80000', 0.06, 5)
      y.rod([s * 0.25, b + 0.2, 0.02], [s * 0.23, b - 0.04, 0.1], 0.05, '#00e800', 0.048, 5)
    }
    const g = y.finish(), P = g.attributes.position, arm = new Float32Array(P.count)
    for (let i = 0; i < P.count; i++) arm[i] = i >= bodyN ? b + 0.46 : 0
    g.setAttribute('aArm', new THREE.BufferAttribute(arm, 1))
    return g
  }
  function makePersonMat(timeU, night, cheer = 1) {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 })
    if (night) { m.emissive = new THREE.Color('#1a2234'); m.emissiveIntensity = 0.25 }
    m.customProgramCacheKey = () => 'person' // 與其他頂點色材質分開，避免共用到錯的 program
    m.onBeforeCompile = (sh) => {
      wxAttach(sh)
      sh.uniforms.uPT = timeU
      sh.uniforms.uCheer = { value: cheer }
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', [
          '#include <common>',
          'attribute float aArm;',
          'uniform float uPT, uCheer;',
          'float pHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }',
        ].join('\n'))
        .replace('#include <color_vertex>', [
          'vec2 pId = floor(instanceMatrix[3].xz * 8.0) * 0.125;',
          'float pA = pHash(pId), pB = pHash(pId + 3.7), pC = pHash(pId + 9.1);',
          'vec3 pSkin = pA < 0.62 ? mix(vec3(0.72, 0.47, 0.33), vec3(0.83, 0.60, 0.45), pB) : mix(vec3(0.16, 0.08, 0.05), vec3(0.50, 0.29, 0.18), pB);',
          'vec3 pCloth = pC < 0.45 ? vec3(0.030, 0.045, 0.085) : pC < 0.75 ? vec3(0.035) : pC < 0.9 ? vec3(0.26, 0.21, 0.14) : vec3(0.42);',
          'if (position.y > 1.1 && color.b > 0.05 && color.b < 0.5) pCloth = pB < 0.6 ? vec3(0.06, 0.04, 0.03) : pB < 0.8 ? vec3(0.22, 0.12, 0.05) : instanceColor * 1.6;',
          'vColor.rgb = color.r * instanceColor + color.g * pSkin + (color.b > 0.05 ? mix(0.75, 1.0, color.b) : 0.0) * pCloth;',
          'if (color.r == color.g && color.g == color.b) vColor.rgb = color.rgb;',
          'vColor.rgb *= 0.86 + 0.2 * smoothstep(0.4, 1.5, position.y);',
        ].join('\n'))
        .replace('#include <begin_vertex>', [
          '#include <begin_vertex>',
          'float pUp = step(0.74, pB) * uCheer;',
          'float pT = uPT * (3.6 + pC * 2.4) + pA * 40.0;',
          'if (aArm > 0.0 && pUp > 0.5) {',
          '  float an = -(2.45 + 0.38 * sin(pT));',
          '  float dy = transformed.y - aArm, dz = transformed.z;',
          '  transformed.y = aArm + dy * cos(an) - dz * sin(an);',
          '  transformed.z = dy * sin(an) + dz * cos(an);',
          '}',
          'transformed.y += pUp * 0.05 * abs(sin(pT * 0.5));',
          'transformed.x += 0.018 * sin(uPT * 0.9 + pC * 30.0) * step(0.6, transformed.y);',
        ].join('\n'))
    }
    return m
  }
  function addSpectators({ trackId, theme, curve, worldLength, halfW, SAMPLES, stand, bleachers, corners, slope }) {
    let sd = 7
    const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647 }
    const up = new THREE.Vector3(0, 1, 0)
    const frame = (u) => {
      u = ((u % 1) + 1) % 1
      const t = curve.getTangentAt(u).normalize(), l = new THREE.Vector3().crossVectors(up, t).normalize()
      return { p: curve.getPointAt(u), l, yaw: Math.atan2(-l.x, -l.z) }
    }
    const d = new THREE.Object3D()
    d.rotation.order = 'YXZ'
    const seats = [], sitting = [], standing = [], flashes = [], flashBig = []
    const roadSit = [], roadStand = [], crew = [], crewSit = [], press = [], zones = []
    const put = (list, f, lat, y, dyaw, sc, extra) => {
      d.position.set(f.p.x + f.l.x * lat, f.p.y + y, f.p.z + f.l.z * lat)
      d.rotation.set(0, f.yaw + dyaw, 0)
      d.scale.setScalar(sc)
      d.updateMatrix()
      list.push({ m: d.matrix.clone(), x: extra })
    }
    const density = quality === 'high' ? 1 : quality === 'medium' ? 0.65 : 0.3
    // 主看台：每個區塊一種椅色，約八成五滿座，部分站立
    const z0 = stand.z0 + 0.7, n = Math.floor((stand.z1 - stand.z0 - 1.4) / 0.56)
    for (let i = 0; i < n; i++) {
      const z = z0 + i * 0.56, blk = Math.floor((z - stand.z0) / stand.aisle)
      const edge = (z - stand.z0) - Math.round((z - stand.z0) / stand.aisle) * stand.aisle
      if (Math.abs(edge) < 0.95 && z - stand.z0 > 3 && stand.z1 - z > 3) continue
      const f = frame(0.006 + z / worldLength)
      for (let k = 0; k < stand.rows; k++) {
        const lat = stand.x0 + (k + 0.62) * stand.dep, y = stand.y0 + k * stand.rise
        put(seats, f, lat, y, 0, 1, (blk + (k > 6 ? 1 : 0)) % 2)
        if (rnd() > 0.86 * density) continue
        const up1 = rnd() < 0.2
        put(up1 ? standing : sitting, f, up1 ? lat - 0.3 : lat, y, (rnd() - 0.5) * 0.5, 0.92 + rnd() * 0.14, 0)
        if (rnd() < 0.09) flashes.push([f.p.x + f.l.x * (lat - 0.3), f.p.y + y + (up1 ? 1.6 : 1.2), f.p.z + f.l.z * (lat - 0.3)])
      }
    }
    // 彎道小看台：5 排鋼架
    const yd = createYard()
    const bl = { rows: 5, dep: 0.66, rise: 0.42, y0: 0.62, x0: halfW + 1.7, half: 8 }
    for (const bu of bleachers) {
      for (let z = -bl.half; z < bl.half; z += 2) {
        const f = frame(bu + (z + 1) / worldLength)
        const at = (lat, y) => [f.p.x + f.l.x * lat, f.p.y + y, f.p.z + f.l.z * lat]
        for (let k = 0; k < bl.rows; k++) {
          const lat = bl.x0 + (k + 0.5) * bl.dep, y = bl.y0 + k * bl.rise
          yd.box(at(lat, y - 0.03), [bl.dep, 0.06, 2.02], '#8f969e', 0, [0, f.yaw + Math.PI / 2, 0])
          yd.box(at(lat + 0.12, y + 0.4), [0.3, 0.05, 2.0], k % 2 ? '#c9ced4' : '#b7bdc5', 0, [0, f.yaw + Math.PI / 2, 0])
          yd.rod(at(lat, -0.2), at(lat, y), 0.035, '#5b636d', 0.035, 4)
        }
        const back = bl.x0 + bl.rows * bl.dep, ty = bl.y0 + (bl.rows - 1) * bl.rise
        yd.box(at(back, ty + 0.55), [0.05, 1.0, 2.02], theme.sponsors[(Math.round(z / 2) + 8) % theme.sponsors.length].bg, 0, [0, f.yaw + Math.PI / 2, 0])
        yd.rod(at(back, -0.2), at(back, ty + 1.05), 0.045, '#5b636d', 0.045, 4)
      }
      for (let i = 0; i < 28; i++) {
        const f = frame(bu + (-bl.half + 0.3 + i * 0.56) / worldLength)
        for (let k = 0; k < bl.rows; k++) {
          if (rnd() > 0.88 * density) continue
          const up1 = rnd() < 0.35, lat = bl.x0 + (k + 0.62) * bl.dep
          put(up1 ? roadStand : roadSit, f, up1 ? lat - 0.2 : lat, bl.y0 + k * bl.rise, (rnd() - 0.5) * 0.6, 0.92 + rnd() * 0.14, 0)
        }
      }
    }
    // 攝影記者：看台前緣、各彎道外側記者區、維修牆；閃光貼在機頂閃燈上
    const shoot = (u, lat, dyaw, y = -0.08) => {
      const f = frame(u)
      put(press, f, lat, y, (lat < 0 ? Math.PI : 0) + dyaw, 0.96 + rnd() * 0.08, Math.floor(rnd() * 3))
      const v = new THREE.Vector3(0, PERSON_STAND + 0.79, 0.28).applyMatrix4(d.matrix)
      flashBig.push([v.x, v.y, v.z])
    }
    const pn = quality === 'low' ? 0.5 : 1
    for (let k = 0; k < 16 * pn; k++) shoot(0.006 + (-20 + k * (4.9 / pn) + rnd() * 1.6) / worldLength, halfW + 1.2 + rnd() * 0.25, 0.35 + rnd() * 0.6)
    for (let k = 0; k < 6 * pn; k++) shoot(0.006 + (-6 + k * 10.5) / worldLength, -(halfW + 1.05), -0.3 - rnd() * 0.6, 0)
    for (const c of corners) {
      const m0 = c.u * worldLength - 15
      if (m0 < 95 || m0 > worldLength * 0.9) continue
      zones.push([m0 - 1, m0 + 10])
      for (let k = 0; k < 6 * pn; k++) shoot((m0 + k * (1.7 / pn) + rnd() * 0.5) / worldLength, halfW + 1.2 + rnd() * 0.25, (k % 3 ? 0.5 : -0.4) + rnd() * 0.4)
    }
    // 維修區人員：技師、車庫門口待命、計時台工程師、二樓貴賓
    for (let b = 0; b < PIT.n; b++) {
      const zm = PIT.z0 + (b + 0.5) * PIT.bay, at = (z) => frame(0.006 + z / worldLength)
      const spots = [[9.2, -1.5, 0], [8.9, 2.6, 0.3], [11.4, 1.9, -1.6], [13.6, -1.75, 1.7], [14.6, 0.9, 2.8], [7.9, -3.1, 0.6]]
      spots.forEach(([dd, dz, dy], k) => { if (k < 6 * density + 1) put(crew, at(zm + dz + rnd() * 0.3), -(halfW + dd), 0.02, Math.PI + dy + (rnd() - 0.5) * 0.5, 0.95 + rnd() * 0.1, b) })
      for (let k = 0; k < 7 * density; k++) put(standing, at(zm - 4.2 + rnd() * 8.4), -(halfW + 8.85 + rnd() * 0.9), 5.05, Math.PI + (rnd() - 0.5) * 0.7, 0.94 + rnd() * 0.1, 0)
    }
    for (const z of PIT.stands) for (let k = 0; k < 3; k++) put(crewSit, frame(0.006 + (z - 1.3 + k * 1.3) / worldLength), -(halfW + 2.5), 0.28, Math.PI, 0.97, Math.min(7, Math.floor((z - PIT.z0) / PIT.bay)))
    addPitCars(frame, worldLength, halfW)

    // 沿線人群：彎道密、直線疏；護欄後兩排，夕陽海岸右側草坡也有人
    const start = (m) => { const a = ((m % worldLength) + worldLength) % worldLength; return a < 80 || a > worldLength * 0.915 }
    const group = (m0, len, cnt, side) => {
      for (let q = 0; q < cnt * density; q++) {
        const m = m0 + rnd() * len, u = m / worldLength
        if (start(m)) continue
        if (side > 0 && bleachers.some((b) => Math.abs(b - u) * worldLength < bl.half + 1)) continue
        const f = frame(u), row = rnd()
        let lat = halfW + (row < 0.55 ? 1.25 : row < 0.88 ? 1.95 : 4.5) + rnd() * 0.4, y = -0.1
        if (side < 0) {
          lat = halfW + 2.2 + rnd() * 6
          y = slope(Math.round((((u % 1) + 1) % 1) * SAMPLES) % SAMPLES, lat)
          if (y === null) continue
          y -= f.p.y + 0.08
        }
        const child = rnd() < 0.1 ? 0.68 : 1
        if (side > 0 && row < 0.55 && zones.some(([a, b]) => m > a && m < b)) continue
        put(roadStand, f, lat * side, y, (side < 0 ? Math.PI : 0) + (rnd() - 0.5) * 1.1, child * (0.92 + rnd() * 0.15), 0)
        if (rnd() < 0.05) flashes.push([d.position.x, d.position.y + 1.55 * child, d.position.z])
      }
    }
    for (const c of corners) {
      group(c.u * worldLength - 28, 60, 110, 1)
      if (slope) group(c.u * worldLength - 20, 44, 60, -1)
    }
    for (let m = 95; m < worldLength * 0.9; m += 38) if (rnd() < 0.7) group(m, 8 + rnd() * 14, 10 + rnd() * 16, 1)

    const build = (list, geo, mat, tint) => {
      if (!list.length) return null
      const im = new THREE.InstancedMesh(geo, mat, list.length)
      list.forEach((e, k) => { im.setMatrixAt(k, e.m); im.setColorAt(k, tint(e)) })
      trackGroup.add(im)
      return im
    }
    const main = new THREE.Color(theme.sponsors[0].bg), alt = new THREE.Color(theme.night ? '#33507f' : '#c9ced4'), tmp = new THREE.Color()
    const sy = createYard()
    sy.box([0, 0.43, 0.02], [0.47, 0.06, 0.42], '#ffffff', 0)
    sy.box([0, 0.68, -0.2], [0.47, 0.46, 0.05], '#e6e6e6', 0, [-0.14, 0, 0])
    sy.box([0, 0.2, -0.06], [0.06, 0.42, 0.2], '#4a4f57', 0)
    const nk = theme.night ? 1 : 0.2
    build(seats, sy.finish(), lampGlow(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), 'crowd', nk), (e) => tmp.copy(e.x ? alt : main).multiplyScalar(0.86 + rnd() * 0.14))
    const shirts = ['#e8e8e4', '#d9dde0', '#20242b', '#2c3440', '#5e6772', '#8b1e1e', '#c2392f', '#1f4e8c', '#3f7fb8', '#d9a32b', '#2f6b48', '#b7a58a', '#7c5a7e', '#e07b39'].map((c) => new THREE.Color(c))
    const tint = () => tmp.copy(rnd() < 0.16 ? main : shirts[Math.floor(rnd() * shirts.length)]).multiplyScalar(0.75 + rnd() * 0.3)
    const tU = { value: 0 }
    foliageTimeUniforms.push(tU)
    // 看台、維修區有燈；沿線人群只受路燈與燈桿照到
    const pmLit = lampGlow(makePersonMat(tU, theme.night), 'crowd', nk)
    const pmRoad = lampGlow(makePersonMat(tU, theme.night), 'crowd', nk * 0.55)
    const gSit = makePersonGeo(true), gStand = makePersonGeo(false)
    build(sitting, gSit, pmLit, tint)
    build(standing, gStand, pmLit, tint)
    build(roadSit, gSit, pmRoad, tint)
    build(roadStand, gStand, pmRoad, tint)
    const teamTint = (e) => tmp.set(PIT_TEAMS[e.x][1])
    const pmCrew = lampGlow(makePersonMat(tU, theme.night, 0), 'crowd', nk)
    build(crew, gStand, pmCrew, teamTint)
    build(crewSit, gSit, pmCrew, teamTint)
    const vests = ['#ff7a1a', '#d7f03a', '#f2c21b']
    build(press, makePersonGeo(false, true), lampGlow(makePersonMat({ value: 0 }, theme.night), 'crowd', nk * 0.9), (e) => tmp.set(vests[e.x]))
    if (bleachers.length) {
      const fr = new THREE.Mesh(yd.finish(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.35 }))
      fr.receiveShadow = true
      trackGroup.add(fr)
      if (theme.night) {
        // 小看台燈桿
        const my = createYard(), ly = createYard()
        for (const bu of bleachers) for (const z of [-bl.half - 0.6, bl.half + 0.6]) {
          const f = frame(bu + z / worldLength), back = bl.x0 + bl.rows * bl.dep
          const at = (lat, y) => [f.p.x + f.l.x * lat, f.p.y + y, f.p.z + f.l.z * lat]
          my.rod(at(back, -0.2), at(back, 7.2), 0.1, '#4b5563', 0.07, 7)
          my.box(at(back - 0.25, 7.2), [0.9, 0.5, 0.35], '#2b313a', 0, [0, f.yaw, 0])
          ly.box(at(back - 0.46, 7.15), [0.8, 0.4, 0.04], '#ffffff', 0, [0, f.yaw, 0])
        }
        trackGroup.add(
          new THREE.Mesh(my.finish(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.4 })),
          new THREE.Mesh(ly.finish(), new THREE.MeshStandardMaterial({ color: '#000', emissive: '#fff1da', emissiveIntensity: 5 }))
        )
      }
    }

    const fg = new THREE.BufferGeometry()
    const fAll = flashes.concat(flashBig)
    fg.setAttribute('position', new THREE.Float32BufferAttribute(fAll.flat(), 3))
    fg.setAttribute('aSeed', new THREE.Float32BufferAttribute(fAll.map(() => rnd()), 1))
    fg.setAttribute('aBig', new THREE.Float32BufferAttribute(fAll.map((_, k) => (k < flashes.length ? 0 : 1)), 1))
    const fm = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: [
        'attribute float aSeed, aBig;',
        'uniform float uTime;',
        'varying float vFlash;',
        'void main() {',
        '  // 記者連拍：短週期、一次兩閃；觀眾手機：偶爾一閃',
        '  float period = mix(3.0 + aSeed * 8.0, 1.3 + aSeed * 2.6, aBig);',
        '  float ph = fract((uTime + aSeed * 97.31) / period) * period;',
        '  float s1 = pow(max(0.0, 1.0 - ph / 0.13), 2.0);',
        '  float s2 = pow(max(0.0, 1.0 - abs(ph - 0.26) / 0.07), 2.0) * aBig;',
        '  vFlash = max(s1, s2) * mix(0.8, 1.9, aBig);',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  float px = mix(1.6, 3.6, aBig) * vFlash * (210.0 / max(1.0, -mv.z));',
        '  gl_PointSize = vFlash > 0.02 ? clamp(px, mix(1.5, 5.0, aBig), mix(26.0, 74.0, aBig)) : 0.0;',
        '  gl_Position = projectionMatrix * mv;',
        '}',
      ].join('\n'),
      fragmentShader: [
        'varying float vFlash;',
        'void main() {',
        '  float d = length(gl_PointCoord - 0.5) * 2.0;',
        '  vec2 q = abs(gl_PointCoord - 0.5) * 2.0;',
        '  // 亮核＋十字星芒',
        '  float core = pow(max(0.0, 1.0 - d), 2.2) * 1.5 + smoothstep(0.3, 0.05, d) * 2.0;',
        '  float ray = max(0.0, 1.0 - q.x) * smoothstep(0.07, 0.0, q.y) + max(0.0, 1.0 - q.y) * smoothstep(0.07, 0.0, q.x);',
        '  float a = min(1.0, (core + ray * 0.5) * vFlash);',
        '  if (a < 0.02) discard;',
        '  gl_FragColor = vec4(vec3(0.9, 0.95, 1.0) * (0.9 + 1.3 * vFlash), a);',
        '}',
      ].join('\n'),
    })
    const fp = new THREE.Points(fg, fm)
    fp.frustumCulled = false
    trackGroup.add(fp)
    foliageTimeUniforms.push(fm.uniforms.uTime)
  }

  // ── 假光照：夜間看台、車庫、橋塔用頂點光量疊加，不增加即時燈光數（燈數改變會讓全場 shader 重編）──
  function setLampAttr(geo, fn) {
    const P = geo.attributes.position, N = geo.attributes.normal, a = new Float32Array(P.count)
    for (let i = 0; i < P.count; i++) a[i] = fn(P.getX(i), P.getY(i), P.getZ(i), N.getX(i), N.getY(i), N.getZ(i))
    geo.setAttribute('aLamp', new THREE.BufferAttribute(a, 1))
  }
  // mode：attr＝逐頂點光量；crowd＝人與座椅（燈在前上方，依物件法線計算）
  function lampGlow(mat, mode, k, color = '#ffe9cf') {
    const prev = mat.onBeforeCompile, prevKey = Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey') ? mat.customProgramCacheKey() : 'std'
    const own = Object.prototype.hasOwnProperty.call(mat, 'onBeforeCompile')
    const uK = { value: k }, uC = { value: new THREE.Color(color) }
    mat.onBeforeCompile = (sh, rend) => {
      if (own) prev.call(mat, sh, rend)
      else wxAttach(sh)
      sh.uniforms.uLampK = uK
      sh.uniforms.uLampC = uC
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying float vLamp;' + (mode === 'attr' ? '\nattribute float aLamp;' : ''))
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLamp = ' + (mode === 'attr' ? 'aLamp;' : '0.34 + 0.42 * max(0.0, objectNormal.y) + 0.5 * max(0.0, objectNormal.z);'))
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vLamp;\nuniform float uLampK;\nuniform vec3 uLampC;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uLampC * (vLamp * uLampK);')
    }
    mat.customProgramCacheKey = () => 'lamp-' + mode + '-' + prevKey
    return mat
  }

  // ── 阿爾卑斯樹林：80 m 一格，近處整棵枝葉、遠處交叉側影；切換只改 visible，共用同一材質 ──
  let alpTreeCells = []
  let alpDepthMat = null
  function plantSpruces(list, geos, crownMat, barkMat) {
    if (!alpDepthMat) alpDepthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: geos.mapTex, alphaTest: 0.4, side: THREE.DoubleSide })
    const cells = new Map(), d = new THREE.Object3D()
    for (const t of list) {
      const cs = t.far ? 480 : 80 // 山麓樹林每棵只有 24 個三角形，大塊合併省繪製次數
      const key = Math.floor(t.x / cs) + ',' + Math.floor(t.z / cs) + (t.far ? 'f' : '')
      const c = cells.get(key)
      if (c) c.push(t)
      else cells.set(key, [t])
    }
    alpTreeCells = []
    for (const c of cells.values()) {
      const mk = (geo, mat) => new THREE.InstancedMesh(geo, mat, c.length)
      const far = mk(geos.farGeo, crownMat), near = c[0].far ? null : [mk(geos.trunkGeo, barkMat), mk(geos.crownGeo, crownMat)]
      const mid = new THREE.Vector3()
      c.forEach((t, k) => {
        d.position.set(t.x, t.y, t.z)
        d.rotation.set(0, hash2(k + 3, Math.abs(Math.round(t.x)) % 500) * 6.28, 0)
        d.scale.set(t.w, t.h, t.w)
        d.updateMatrix()
        far.setMatrixAt(k, d.matrix)
        if (near) for (const m of near) m.setMatrixAt(k, d.matrix)
        mid.add(d.position)
      })
      mid.divideScalar(c.length)
      trackGroup.add(far)
      if (!near) continue
      near[1].castShadow = quality !== 'low'
      near[1].customDepthMaterial = alpDepthMat
      trackGroup.add(near[0], near[1])
      alpTreeCells.push({ mid, far, near })
    }
  }
  function updateSpruceLod() {
    const lim = quality === 'low' ? 55 : quality === 'medium' ? 110 : 135
    for (const c of alpTreeCells) {
      const on = Math.hypot(c.mid.x - camera.position.x, c.mid.z - camera.position.z) < lim
      c.far.visible = !on
      c.near[0].visible = c.near[1].visible = on
    }
  }

  // ── 阿爾卑斯山體：單一極座標高度場（近處山麓→遠處主峰），侵蝕感稜線；日照陰影與凹陷度逐頂點烘焙 ──
  const ALP = { r0: 455, r1: 1330, segs: 720, rows: 104 }
  function alpineHeight(x, z, t) {
    const wx = x + gnoise2(x * 0.0052 + 11, z * 0.0052) * 64 + gnoise2(x * 0.017, z * 0.017 + 5) * 13
    const wz = z + gnoise2(x * 0.0052, z * 0.0052 + 29) * 64 + gnoise2(x * 0.017 + 8, z * 0.017) * 13
    // 稜線多重分形：上一層越高、下一層細節越強，山頂嶙峋、谷地平緩
    let f = 0.0026, amp = 1, w = 1, sum = 0
    for (let o = 0; o < 8; o++) {
      const r = Math.max(0, 1 - Math.abs(gnoise2(wx * f + o * 17.3, wz * f + o * 9.1)) * 1.35)
      // 大尺度稜線取接近線性的剖面（山坡平直），小尺度才收尖；全部平方會長成一根根石柱
      const s = o === 0 ? r * (0.72 + 0.28 * r) : r * r
      sum += s * amp * w
      w = Math.min(1, Math.max(0, s * 1.7))
      f *= 2.07
      amp *= 0.44
    }
    const e0 = Math.min(1, t / 0.5), rise = e0 * e0 * (3 - 2 * e0)
    const big = 0.78 + 0.5 * gnoise2(x * 0.0021 + 40, z * 0.0021 + 7)
    const back = t > 0.86 ? 1 - (t - 0.86) * 3 : 1
    return -38 + rise * back * (40 + 215 * big * Math.pow(sum * 0.66, 1.25))
  }
  function buildAlpineMassif(cx, cz, sun, low) {
    const segs = low ? ALP.segs / 2 : ALP.segs, rows = low ? ALP.rows / 2 : ALP.rows
    const row = rows + 1, H = new Float32Array(segs * row), rad = new Float32Array(row)
    for (let j = 0; j < row; j++) rad[j] = ALP.r0 + (ALP.r1 - ALP.r0) * Math.pow(j / rows, 1.15)
    const cs = new Float32Array(segs + 1), sn = new Float32Array(segs + 1)
    for (let i = 0; i <= segs; i++) { cs[i] = Math.cos(((i % segs) / segs) * Math.PI * 2); sn[i] = Math.sin(((i % segs) / segs) * Math.PI * 2) }
    for (let i = 0; i < segs; i++) for (let j = 0; j < row; j++) H[i * row + j] = alpineHeight(cx + cs[i] * rad[j], cz + sn[i] * rad[j], (rad[j] - ALP.r0) / (ALP.r1 - ALP.r0))
    // 由世界座標（相對中心）取高度
    const at = (x, z) => {
      const r = Math.sqrt(x * x + z * z)
      if (r <= rad[0] || r >= rad[rows]) return -60
      let a = Math.atan2(z, x) / (Math.PI * 2)
      if (a < 0) a += 1
      const fi = a * segs, i0 = Math.floor(fi) % segs, i1 = (i0 + 1) % segs, ti = fi - Math.floor(fi)
      const fj = Math.pow((r - ALP.r0) / (ALP.r1 - ALP.r0), 1 / 1.15) * rows, j0 = Math.min(rows - 1, Math.floor(fj)), tj = fj - j0
      const p = H[i0 * row + j0] + (H[i0 * row + j0 + 1] - H[i0 * row + j0]) * tj, q = H[i1 * row + j0] + (H[i1 * row + j0 + 1] - H[i1 * row + j0]) * tj
      return p + (q - p) * ti
    }
    const hz = Math.hypot(sun.x, sun.z), sx = sun.x / hz, sz = sun.z / hz, slope = sun.y / hz
    const mt = new Float32Array(segs * row * 2), nrm = new Float32Array(segs * row * 3)
    for (let i = 0; i < segs; i++) {
      const ip = ((i + 1) % segs) * row, im = ((i + segs - 1) % segs) * row, ip3 = ((i + 3) % segs) * row, im3 = ((i + segs - 3) % segs) * row
      for (let j = 0; j < row; j++) {
        const k = i * row + j, h = H[k], x = cs[i] * rad[j], z = sn[i] * rad[j]
        let lit = 1
        for (let d = 9; d < 420 && lit > 0; d *= 1.34) lit = Math.min(lit, 1 - (at(x + sx * d, z + sz * d) - h - slope * d) / (2 + d * 0.045))
        mt[k * 2] = Math.max(0, Math.min(1, lit))
        const ja = Math.min(rows, j + 2), jb = Math.max(0, j - 2)
        mt[k * 2 + 1] = Math.max(-0.5, Math.min(0.6, ((H[ip3 + j] + H[im3 + j] + H[i * row + ja] + H[i * row + jb]) * 0.25 - h) / 16))
        const j1 = Math.min(rows, j + 1), j2 = Math.max(0, j - 1)
        const dr = (H[i * row + j1] - H[i * row + j2]) / (rad[j1] - rad[j2]), da = (H[ip + j] - H[im + j]) / (rad[j] * (Math.PI * 4) / segs)
        const nx = -dr * cs[i] + da * sn[i], nz = -dr * sn[i] - da * cs[i], l = Math.hypot(nx, 1, nz)
        nrm[k * 3] = nx / l; nrm[k * 3 + 1] = 1 / l; nrm[k * 3 + 2] = nz / l
      }
    }
    // 分 12 個扇區，視錐外整區剔除
    const geos = [], SEC = 12, per = segs / SEC
    for (let s = 0; s < SEC; s++) {
      const n = (per + 1) * row, P = new Float32Array(n * 3), N = new Float32Array(n * 3), M = new Float32Array(n * 2), idx = []
      for (let a = 0; a <= per; a++) {
        const i = (s * per + a) % segs
        for (let j = 0; j < row; j++) {
          const o = a * row + j, k = i * row + j
          P[o * 3] = cx + cs[i] * rad[j]; P[o * 3 + 1] = H[k]; P[o * 3 + 2] = cz + sn[i] * rad[j]
          N.set(nrm.subarray(k * 3, k * 3 + 3), o * 3)
          M[o * 2] = mt[k * 2]; M[o * 2 + 1] = mt[k * 2 + 1]
          if (a < per && j < rows) {
            // 對角線取高差小的一邊，稜線不會被切成鋸齒
            const b = o + row, i2 = ((s * per + a + 1) % segs) * row + j
            if (Math.abs(H[k] - H[i2 + 1]) < Math.abs(H[k + 1] - H[i2])) idx.push(o, o + 1, b + 1, o, b + 1, b)
            else idx.push(o, o + 1, b, o + 1, b + 1, b)
          }
        }
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(P, 3))
      g.setAttribute('normal', new THREE.BufferAttribute(N, 3))
      g.setAttribute('aMt', new THREE.BufferAttribute(M, 2))
      g.setIndex(idx)
      geos.push(g)
    }
    return { geos, at: (x, z) => at(x - cx, z - cz) }
  }

  // ── 東京灣斜張橋 ──
  function buildCableBridge(curve, WL, halfW, u0) {
    const up = new THREE.Vector3(0, 1, 0)
    const at = (m, lat, y) => {
      const u = u0 + m / WL, p = curve.getPointAt(u)
      const rt = new THREE.Vector3().crossVectors(curve.getTangentAt(u).normalize(), up).normalize()
      return [p.x + rt.x * lat, p.y + y, p.z + rt.z * lat]
    }
    const tan = curve.getTangentAt(u0).normalize(), yaw = Math.atan2(tan.x, tan.z)
    const ty = createYard(), cy = createYard(), gy = createYard()
    const steel = '#c8d0da', dark = '#7f8a98'
    const foot = halfW + 4.2, headLat = halfW + 2.4, H = 64
    const legLat = (y) => foot + (headLat - foot) * Math.max(0, Math.min(1, y / H))
    // 塔柱分段收分；兩道橫梁＋塔頂梁
    for (const s of [-1, 1]) {
      ty.box(at(0, s * foot, 0), [3.8, 3.4, 5.2], dark, 0.15, [0, yaw, 0])
      for (let q = 0; q < 8; q++) {
        const y0 = (q * H) / 8, y1 = ((q + 1) * H) / 8, w = 2.5 - q * 0.1
        const a = at(0, s * legLat(y0), y0), b = at(0, s * legLat(y1), y1 + 0.02)
        ty.rod(a, b, w * 0.72, steel, (w - 0.1) * 0.72, 4)
      }
      ty.box(at(0, s * legLat(H), H + 0.5), [2.6, 1.2, 3], dark, 0.1, [0, yaw, 0])
      gy.rod(at(0, s * legLat(H), H + 1), at(0, s * legLat(H), H + 2.6), 0.28, '#ff3b30', 0.28, 8)
    }
    for (const [y, h] of [[10.5, 1.7], [36, 1.5], [H - 2.4, 1.8]]) {
      ty.box(at(0, 0, y), [legLat(y) * 2, h, 1.9], steel, 0.08, [0, yaw, 0])
      ty.box(at(0, 0, y - h * 0.5 - 0.06), [legLat(y) * 2, 0.12, 1.5], dark, 0, [0, yaw, 0])
    }
    // 半扇形索面：近塔的索錨低處、遠端的索錨高處，塔上與橋面錨距固定
    const N = 11, edge = halfW + 2.5
    for (const s of [-1, 1]) for (const d of [-1, 1]) {
      for (let k = 0; k < N; k++) {
        const m = d * (14 + k * 8), yT = 33 + k * 2.55
        const a = at(d * 0.9, s * legLat(yT), yT), b = at(m, s * edge, 0.55)
        cy.rod(a, b, 0.085, '#dfe6ee', 0.085, 5)
        const e = [b[0] + (a[0] - b[0]) * 0.035, b[1] + (a[1] - b[1]) * 0.035, b[2] + (a[2] - b[2]) * 0.035]
        ty.rod(b, e, 0.2, dark, 0.14, 7) // 橋面錨管與減振套
        const mt = curve.getTangentAt(u0 + m / WL).normalize()
        ty.box(at(m, s * edge, 0.2), [0.75, 0.75, 1.5], dark, 0.05, [0, Math.atan2(mt.x, mt.z), 0])
        ty.rod(a, [a[0] + (b[0] - a[0]) * 0.02, a[1] + (b[1] - a[1]) * 0.02, a[2] + (b[2] - a[2]) * 0.02], 0.2, dark, 0.16, 7)
      }
      // 邊梁把各錨點連成連續構件
      for (let m = 0; m < 14 + N * 8; m += 4) ty.rod(at(d * m, s * edge, 0.02), at(d * (m + 4.05), s * edge, 0.02), 0.34, dark, 0.34, 4)
    }
    const deckY = curve.getPointAt(u0).y
    const tg = ty.finish(), cg = cy.finish()
    setLampAttr(tg, (x, y) => { const h = y - deckY; return h < 1.2 ? 0.12 : 0.16 + 0.75 * Math.exp(-h / 15) + 0.4 * Math.exp(-Math.abs(h - H) / 9) })
    setLampAttr(cg, (x, y) => 0.22 + 0.3 * Math.exp(-(y - deckY) / 14))
    const tower = new THREE.Mesh(tg, lampGlow(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.25, roughness: 0.5 }), 'attr', 0.85, '#dbe9ff'))
    const cables = new THREE.Mesh(cg, lampGlow(new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.3, roughness: 0.4 }), 'attr', 0.8, '#dbe9ff'))
    const beacons = new THREE.Mesh(gy.finish(), new THREE.MeshStandardMaterial({ color: '#000', emissive: '#ff3b30', emissiveIntensity: 7 }))
    trackGroup.add(tower, cables, beacons)
  }

  // ── 維修區：計時台、維修道、八間車庫、二樓貴賓看台。座標為起跑直線局部座標，d＝離路緣距離（右側），之後隨賽道彎曲 ──
  const PIT = { z0: -21, bay: 9.75, n: 8, front: 9.6, back: 16.2, stands: [-12, 10, 30, 49] }
  function buildPitComplex(group, halfW, theme) {
    const X = (d) => -(halfW + d)
    const y = createYard(), lamp = createYard(), scr = createYard()
    const night = theme.night, low = quality === 'low'
    const len = PIT.bay * PIT.n, zc = PIT.z0 + len / 2
    const bx = (d, yy, z, sd, sy, sz, c, rd = 0, rot) => y.box([X(d), yy, z], [sd, sy, sz], c, rd, rot)
    // 輪胎：軸向 x 或直立堆疊，含胎肩、輪圈、胎壁色帶
    const tyre = (d, yy, z, axis, band) => {
      const c = [X(d), yy, z], o = (t) => (axis === 'y' ? [c[0], c[1] + t, c[2]] : axis === 'z' ? [c[0], c[1], c[2] + t] : [c[0] + t, c[1], c[2]])
      y.rod(o(-0.1), o(0.1), 0.335, '#17181b', 0.335, 14)
      y.rod(o(0.1), o(0.145), 0.335, '#202226', 0.27, 14)
      y.rod(o(-0.145), o(-0.1), 0.27, '#202226', 0.335, 14)
      y.rod(o(-0.15), o(0.15), 0.225, '#9aa1a9', 0.225, 10)
      y.rod(o(-0.155), o(0.155), 0.075, '#2a2d32', 0.075, 6)
      if (band) y.rod(o(-0.147), o(0.147), 0.262, band, 0.262, 14)
    }
    // 地坪：柏油維修道、速限線、車庫前工作區、隊伍停車格
    bx(5.1, -0.06, zc, 8.9, 0.08, 98, night ? '#2b2f36' : '#54575b')
    bx(3.3, -0.012, zc, 0.12, 0.02, 96, '#e9e9e4')
    bx(6.5, -0.012, zc, 0.12, 0.02, 96, '#e9e9e4')
    for (const z of [PIT.z0 - 5, PIT.z0 + len + 5]) { bx(4.9, -0.01, z, 3.1, 0.02, 0.35, '#d0342c'); bx(4.9, -0.01, z + 0.5, 3.1, 0.02, 0.18, '#f0f0ec') }
    for (let k = 0; k < 12; k++) bx(4.9, -0.011, PIT.z0 + 3 + k * 6.6, 0.1, 0.02, 2.4, '#d8b13a')
    // 維修道兩端：消能桶與紅綠燈
    for (const z of [-30.5, 66.5]) {
      for (let k = 0; k < 7; k++) y.rod([X(2.2 + k * 1.1), -0.02, z], [X(2.2 + k * 1.1), 0.95, z], 0.42, k % 2 ? '#e8e8e4' : '#c8372d', 0.4, 10)
      y.rod([X(9.4), 0, z], [X(9.4), 3.2, z], 0.06, '#59616b', 0.06, 6)
      bx(9.4, 3.1, z, 0.3, 0.8, 0.34, '#15181d', 0.03)
      scr.box([X(9.22), 3.28, z], [0.04, 0.2, 0.2], '#4a1210', 0)
      scr.box([X(9.22), 2.92, z], [0.04, 0.2, 0.2], '#35ff7a', 0)
    }
    // 計時台：底座、頂棚、螢幕牆、高腳椅
    for (const z of PIT.stands) {
      const tm = PIT_TEAMS[Math.min(7, Math.floor((z - PIT.z0) / PIT.bay))][1]
      bx(2.15, 0.12, z, 1.9, 0.24, 4.6, '#3b4149')
      bx(1.5, 0.75, z, 0.5, 1.02, 4.4, tm, 0.04)
      bx(1.72, 1.29, z, 0.75, 0.06, 4.4, '#d5d9de')
      for (const dz of [-2.15, 2.15]) { y.rod([X(1.4), 0.2, z + dz], [X(1.4), 2.75, z + dz], 0.045, '#aab1ba', 0.045, 6); y.rod([X(2.9), 0.2, z + dz], [X(2.9), 2.6, z + dz], 0.045, '#aab1ba', 0.045, 6) }
      bx(2.1, 2.78, z, 2.3, 0.1, 4.9, tm, 0.03, [0, 0, 0.06])
      bx(0.98, 2.78, z, 0.06, 0.34, 4.9, '#f1f2f4')
      lamp.box([X(2.1), 2.68, z], [0.1, 0.04, 4.1], '#ffffff', 0)
      for (let k = 0; k < 5; k++) {
        const sz = z - 1.72 + k * 0.86
        bx(1.5, 1.72, sz, 0.07, 0.5, 0.78, '#14171b', 0.02)
        scr.box([X(1.545), 1.72, sz], [0.02, 0.43, 0.71], '#0b2233', 0)
        for (let q = 0; q < 5; q++) scr.box([X(1.56), 1.87 - q * 0.075, sz - 0.1 + ((q * 7 + k * 3) % 5) * 0.03], [0.01, 0.03, 0.3 + ((q * 5 + k) % 4) * 0.07], ['#54d1ff', '#f3d34a', '#7cf29a', '#ffffff', '#ff6a5e'][(q + k) % 5], 0)
      }
      for (let k = 0; k < 3; k++) { const sz = z - 1.3 + k * 1.3; y.rod([X(2.5), 0.24, sz], [X(2.5), 0.72, sz], 0.04, '#8a929c', 0.04, 6); bx(2.5, 0.74, sz, 0.4, 0.07, 0.42, '#20242a', 0.02) }
    }
    // 車庫
    const wall = night ? '#a2a9b2' : '#a4abb3', seam = night ? '#6f7780' : '#7d858e'
    for (let b = 0; b < PIT.n; b++) {
      const z0 = PIT.z0 + b * PIT.bay, zm = z0 + PIT.bay / 2, z1 = z0 + PIT.bay, [, tc] = PIT_TEAMS[b]
      bx(12.9, -0.005, zm, 6.6, 0.05, PIT.bay, '#8f969d')
      bx(12.2, 0.022, zm, 4.9, 0.012, 2.7, tc)
      bx(12.2, 0.026, zm, 4.66, 0.012, 2.46, '#a9afb6')
      // 停車格：黃框＋隊色頂線
      for (const dz of [-2.1, 2.1]) bx(8, -0.008, zm + dz, 2.6, 0.02, 0.1, '#e0b93a')
      bx(6.75, -0.008, zm, 0.1, 0.02, 4.3, tc)
      // 隔間牆、門柱、後牆、踢腳、捲門箱
      bx(12.9, 2.1, z0, 6.6, 4.25, 0.22, wall)
      bx(9.75, 2.1, z0, 0.36, 4.25, 0.62, '#cdd2d7', 0.03)
      // 牆板分縫、線槽、插座箱、安全標示
      for (let q = 1; q < 5; q++) bx(9.7 + q * 1.28, 2.1, z0, 0.025, 4.2, 0.235, seam)
      bx(12.9, 2.62, z0, 6.3, 0.07, 0.27, '#5d656e')
      for (const dz of [-0.15, 0.15]) {
        bx(12.6, 1.35, z0 + dz, 0.5, 0.42, 0.1, '#d9dde1', 0.02)
        for (let q = 0; q < 3; q++) y.rod([X(12.45 + q * 0.15), 1.35, z0 + dz * 1.32], [X(12.45 + q * 0.15), 1.35, z0 + dz * 1.5], 0.045, ['#2b62b0', '#c7372c', '#2b62b0'][q], 0.045, 7)
        bx(10.5, 2.0, z0 + dz * 0.85, 0.34, 0.34, 0.02, '#1f8a4c'); bx(11.1, 2.0, z0 + dz * 0.85, 0.34, 0.34, 0.02, '#e0b93a')
      }
      for (let q = 1; q < 6; q++) bx(16.04, 2.1, z0 + (q * PIT.bay) / 6, 0.02, 4.2, 0.03, seam)
      bx(16.15, 2.1, zm, 0.2, 4.25, PIT.bay, wall)
      bx(16.0, 3.25, zm, 0.06, 1.0, PIT.bay - 0.5, tc)
      bx(16.0, 0.12, zm, 0.06, 0.24, PIT.bay - 0.4, '#4a5058')
      for (const dz of [0.13, PIT.bay - 0.13]) bx(12.9, 1.0, z0 + dz, 6.2, 0.1, 0.03, tc)
      bx(9.95, 4.05, zm, 0.42, 0.42, PIT.bay - 0.6, '#8b939d', 0.04)
      bx(12.9, 4.3, zm, 6.6, 0.12, PIT.bay, '#8e959d')
      for (const dz of [-3.1, 0, 3.1]) { bx(12.7, 4.2, zm + dz, 4.8, 0.08, 0.3, '#7d858f'); lamp.box([X(12.7), 4.14, zm + dz], [4.6, 0.04, 0.2], '#ffffff', 0) }
      // 工具櫃：抽屜縫與把手
      for (let q = 0; q < 4; q++) {
        const cz = zm - 2.5 + q * 1.2
        bx(15.55, 0.58, cz, 0.72, 0.96, 1.12, q % 2 ? '#2b3037' : tc, 0.03)
        for (let h = 0; h < 5; h++) { bx(15.185, 0.24 + h * 0.175, cz, 0.012, 0.014, 1.04, '#0f1114'); bx(15.17, 0.32 + h * 0.175, cz, 0.03, 0.022, 0.56, '#c5cbd2') }
        bx(15.55, 1.09, cz, 0.76, 0.05, 1.16, '#3f454d')
        if (q !== 1) bx(15.6, 1.22, cz - 0.2, 0.26, 0.22, 0.42, ['#c7372c', '#2a2e34', '#d9a52c'][q % 3], 0.02)
        for (const w of [-0.42, 0.42]) y.rod([X(15.3), 0.06, cz + w - 0.03], [X(15.3), 0.06, cz + w + 0.03], 0.06, '#111316', 0.06, 8)
      }
      // 洞洞板與掛具、壁掛螢幕
      bx(16.0, 1.95, zm - 1.4, 0.05, 1.1, 3.6, '#565e68')
      for (let q = 0; q < 12; q++) bx(15.95, 1.75 + ((q * 5) % 4) * 0.18, zm - 3 + q * 0.29, 0.05, 0.2 + (q % 3) * 0.09, 0.05, q % 4 ? '#c9ced4' : '#d8432f')
      for (const dz of [1.6, 3.1]) {
        bx(15.96, 2.1, zm + dz, 0.08, 0.82, 1.36, '#111418', 0.02)
        scr.box([X(15.91), 2.1, zm + dz], [0.02, 0.72, 1.26], '#0a2030', 0)
        for (let q = 0; q < 7; q++) scr.box([X(15.895), 2.36 - q * 0.085, zm + dz - 0.12], [0.01, 0.035, 0.45 + ((q * 3 + b) % 5) * 0.1], ['#54d1ff', '#ffffff', '#7cf29a', '#f3d34a'][(q + b) % 4], 0)
      }
      // 輪胎架：兩層，靠隔間牆；門口另有四疊待換胎
      const bands = ['#e8e8e8', '#e3b62b', '#d63a2f']
      for (const ry of [0.42, 1.2]) {
        y.rod([X(11.2), ry - 0.28, z1 - 0.85], [X(14.7), ry - 0.28, z1 - 0.85], 0.025, '#b9c0c8', 0.025, 5)
        y.rod([X(11.2), ry - 0.28, z1 - 0.35], [X(14.7), ry - 0.28, z1 - 0.35], 0.025, '#b9c0c8', 0.025, 5)
        for (let q = 0; q < (low ? 2 : 5); q++) tyre(11.5 + q * 0.71, ry + 0.06, z1 - 0.6, 'z', bands[(b + (ry > 1 ? 1 : 0)) % 3])
      }
      for (const dd of [11.2, 14.7]) for (const dz of [0.85, 0.35]) y.rod([X(dd), 0, z1 - dz], [X(dd), 1.75, z1 - dz], 0.03, '#b9c0c8', 0.03, 5)
      for (let q = 0; q < 2; q++) for (let h = 0; h < (low ? 1 : 4); h++) tyre(9.05 - q * 0.06, 0.17 + h * 0.3, z0 + 0.75 + q * 0.74, 'y', bands[b % 3])
      // 換胎吊臂與氣管、氣瓶、千斤頂、滅火器、三角錐、手推車
      y.rod([X(10), 3.6, zm + 2.6], [X(6.9), 3.75, zm + 2.6], 0.06, '#c3c9d0', 0.05, 6)
      y.rod([X(6.95), 3.75, zm - 2.2], [X(6.95), 3.75, zm + 2.7], 0.045, '#c3c9d0', 0.045, 6)
      for (const dz of [-2, 2.4]) {
        y.wire([[X(6.95), 3.7, zm + dz], [X(7.1), 2.6, zm + dz + 0.1], [X(7.25), 1.1, zm + dz], [X(7.5), 0.4, zm + dz + 0.25], [X(7.4), 0.06, zm + dz + 0.5]], 0.013, b % 2 ? '#d8432f' : '#e3b62b', 16, false, 6)
        bx(7.4, 0.12, zm + dz + 0.55, 0.34, 0.16, 0.1, '#2a2d32', 0.02)
      }
      for (let q = 0; q < 2; q++) { y.rod([X(10.5 + q * 0.34), 0.02, z0 + 0.36], [X(10.5 + q * 0.34), 1.35, z0 + 0.36], 0.13, q ? '#2f6fb0' : '#4b525b', 0.13, 9); y.rod([X(10.5 + q * 0.34), 1.35, z0 + 0.36], [X(10.5 + q * 0.34), 1.52, z0 + 0.36], 0.12, '#c9ced4', 0.04, 8) }
      y.rod([X(9.5), 0.5, z0 + 0.44], [X(9.5), 0.98, z0 + 0.44], 0.085, '#d0281f', 0.085, 8)
      y.rod([X(9.5), 0.98, z0 + 0.44], [X(9.5), 1.1, z0 + 0.44], 0.03, '#15171a', 0.03, 5)
      bx(8.6, 0.12, zm - 2.9, 1.5, 0.1, 0.34, '#c9372c', 0.03); y.rod([X(9.3), 0.14, zm - 2.9], [X(9.9), 0.95, zm - 2.9], 0.03, '#d8dce1', 0.03, 6)
      for (const dz of [-3.6, 3.6]) { bx(6.9, 0.0, zm + dz, 0.36, 0.04, 0.36, '#1d1f22'); y.rod([X(6.9), 0.02, zm + dz], [X(6.9), 0.55, zm + dz], 0.14, '#ee6a22', 0.03, 8) }
      bx(13.9, 0.55, zm - 3.7, 1.3, 0.06, 0.7, '#c3c9d0', 0.02); bx(13.9, 0.95, zm - 3.7, 1.3, 0.05, 0.7, '#c3c9d0', 0.02)
      bx(13.7, 0.7, zm - 3.7, 0.5, 0.24, 0.4, '#31363d', 0.02); bx(14.1, 1.08, zm - 3.7, 0.34, 0.2, 0.44, tc, 0.02)
      for (const dd of [13.3, 14.5]) for (const dz of [-4, -3.4]) y.rod([X(dd), 0.06, zm + dz], [X(dd), 1.2, zm + dz], 0.022, '#8d959f', 0.022, 5)
      // 二樓：樓板、玻璃帷幕、室內背牆、欄杆
      bx(12.2, 4.92, zm, 7.8, 0.26, PIT.bay, night ? '#8b939d' : '#e3e6e9')
      bx(15.9, 6.4, zm, 0.4, 2.8, PIT.bay, night ? '#6d7580' : '#b9bfc6')
      bx(10.75, 6.35, zm, 0.05, 2.6, PIT.bay, night ? '#8f7c58' : '#3d5363')
      for (let q = 0; q < 5; q++) bx(10.7, 6.35, z0 + q * 1.95, 0.14, 2.6, 0.09, '#eceff2')
      for (const hy of [5.1, 5.95, 7.6]) bx(10.7, hy, zm, 0.12, 0.08, PIT.bay, '#eceff2')
      bx(8.45, 5.98, zm, 0.07, 0.06, PIT.bay, '#dfe4e9')
      for (let q = 0; q < 5; q++) y.rod([X(8.45), 5.05, z0 + q * 1.95], [X(8.45), 5.98, z0 + q * 1.95], 0.025, '#dfe4e9', 0.025, 5)
      bx(8.45, 5.48, zm, 0.02, 0.78, PIT.bay - 0.1, night ? '#51606e' : '#9db4c2')
      lamp.box([X(9.5), 7.66, zm], [0.12, 0.04, PIT.bay - 1.5], '#ffffff', 0)
      // 屋頂、紅色飾條、空調
      bx(12.1, 7.88, zm, 8.6, 0.3, PIT.bay, night ? '#59626f' : '#cfd4d9')
      bx(7.78, 7.92, zm, 0.12, 0.5, PIT.bay, '#c62b22')
      bx(13.2, 8.45, zm, 1.9, 0.85, 2.6, '#8b939d', 0.04); bx(13.2, 8.9, zm, 1.4, 0.08, 2.0, '#33393f')
      y.rod([X(11.2), 8.0, zm + 3], [X(11.2), 8.9, zm + 3], 0.18, '#a6adb5', 0.18, 8)
    }
    bx(12.9, 2.1, PIT.z0 + len, 6.6, 4.25, 0.22, wall); bx(9.75, 2.1, PIT.z0 + len, 0.36, 4.25, 0.62, '#cdd2d7', 0.03)
    bx(16.4, 3.9, zc, 0.24, 7.9, len, '#8a929c')
    for (const z of [PIT.z0 - 0.06, PIT.z0 + len + 0.06]) bx(13.4, 6.3, z, 5.4, 3.1, 0.14, '#c7ccd1')

    const g = y.finish()
    // 光量：車庫內部最亮，燈光由門口向維修道遞減；二樓室內暖光
    setLampAttr(g, (x, yy, z, nx, ny) => {
      const d = -x - halfW
      if (yy > 4.6) return yy > 7.75 ? 0.03 : d > 10.6 && d < 10.9 ? 0.75 : 0.34 + 0.3 * Math.max(0, ny) + 0.2 * Math.max(0, nx)
      if (d > 16.22) return 0.04
      if (d > 9.62) return 0.22 + 0.075 * Math.min(4, yy) + 0.34 * Math.max(0, ny) + 0.22 * Math.max(0, nx)
      return (0.16 + 0.42 * Math.max(0, ny) + 0.12 * Math.abs(nx)) * (0.45 + 0.55 * Math.max(0, (d - 2) / 7.6))
    })
    const body = new THREE.Mesh(g, lampGlow(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.06 }), 'attr', night ? 1 : 0.3, '#fff3e2'))
    body.receiveShadow = true
    const lampMesh = new THREE.Mesh(lamp.finish(), new THREE.MeshStandardMaterial({ color: '#000', emissive: '#fff4e4', emissiveIntensity: night ? 4.5 : 2 }))
    const scrMesh = new THREE.Mesh(scr.finish(), new THREE.MeshBasicMaterial({ vertexColors: true }))
    const sign = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.86, len, 1, 1, 16),
      new THREE.MeshStandardMaterial({ map: getPitSignTex(), roughness: 0.5, emissive: '#ffffff', emissiveMap: getPitSignTex(), emissiveIntensity: night ? 0.85 : 0.12 })
    )
    sign.position.set(X(8.35), 4.75, zc)
    group.add(body, lampMesh, scrMesh, sign)
  }

  // 車庫內停放的賽車：沿用對手車模，整車併成少數網格；幾何與材質跨賽道共用
  const parkedCars = []
  function addPitCars(frame, worldLength, halfW) {
    const bays = quality === 'high' ? [1, 3, 4, 6] : quality === 'medium' ? [3, 4] : []
    bays.forEach((b, k) => {
      if (!parkedCars[k]) {
        const car = createCarMesh([1, 3, 4, 2][k], '').root
        const drop = []
        car.traverse((o) => { if (o.isLight || o.isSprite || o.isPoints || o.isLine) drop.push(o) })
        for (const o of drop) o.removeFromParent()
        collapseMeshes(car)
        car.traverse((o) => { if (o.isMesh) { o.geometry.userData.shared = true; o.material.userData.shared = true; o.castShadow = false } })
        parkedCars[k] = car
      }
      const car = parkedCars[k], f = frame(0.006 + (PIT.z0 + (b + 0.5) * PIT.bay) / worldLength), lat = -(halfW + 12.3)
      car.position.set(f.p.x + f.l.x * lat, f.p.y + 0.035, f.p.z + f.l.z * lat)
      car.rotation.set(0, Math.atan2(-f.l.x, -f.l.z), 0) // 車頭朝維修道
      trackGroup.add(car)
    })
  }

  // ── 右側山脊可用寬度：沿法線外推，直到最近的中心線不再是自己這一站 ──
  // 獨立於 build3DTrack 之外（理由同下方 scanTrackPoints）
  function ridgeRoom(pts, rights, N, halfW, maxW) {
    const raw = new Float32Array(N)
    for (let i = 0; i < N; i++) {
      const p = pts[i], r = rights[i]
      let w = maxW
      for (let d = halfW + 2; d <= halfW + maxW; d += 3) {
        const x = p.x + r.x * d, z = p.z + r.z * d, lim = (d - 1) * (d - 1)
        let hit = false
        for (let k = 0; k < N; k += 2) {
          const dx = pts[k].x - x, dz = pts[k].z - z
          if (dx * dx + dz * dz < lim) { hit = true; break }
        }
        if (hit) { w = Math.max(1.5, d - halfW - 4); break }
      }
      raw[i] = w
    }
    const out = new Float32Array(N + 1)
    for (let i = 0; i < N; i++) {
      // 先取鄰近最小值再平滑，窄處兩側漸變而不會忽高忽低
      let a = 0
      for (let j = -5; j <= 5; j++) { let m = maxW; for (let q = -5; q <= 5; q++) m = Math.min(m, raw[(i + j + q + N) % N]); a += m }
      out[i] = a / 11
    }
    out[N] = out[0]
    return out
  }

  // ── 地形格點掃描 ──
  // 刻意獨立於 build3DTrack 之外：該函式過大，JIT 不會優化其中的迴圈，留在裡面會慢一個量級
  const trackScan = { d2Min: 0, ws: 0, ys: 0, cap: 0 }
  function scanTrackPoints(x, z, px, py, pz, halfW, out) {
    let d2Min = Infinity, ws = 0, ys = 0, cap = Infinity
    for (let i = 0; i < px.length; i++) {
      const qy = py[i]
      const dx = px[i] - x, dz = pz[i] - z
      const d2 = dx * dx + dz * dz
      if (d2 < d2Min) d2Min = d2
      const w = 1 / ((d2 + 25) * (d2 + 25))
      ws += w
      ys += w * qy
      // 任何路段旁都壓在路面以下，地形不會冒出賽道
      const over = Math.sqrt(d2) - halfW - 14
      const cp = over > 0 ? qy - 1.3 + over * 0.45 : qy - 1.3
      if (cp < cap) cap = cp
    }
    out.d2Min = d2Min
    out.ws = ws
    out.ys = ys
    out.cap = cap
  }
  // 縱斷面：保留底曲線的水平線形與 u，只把高度換成 elev 路點的單調三次插值＋輕度平滑（getPointAt/getTangentAt 介面相容）
  function buildElevCurve(base, wp) {
    const M = 4096
    const n = wp.length
    const xs = wp.map((w) => w[0]), ys = wp.map((w) => w[1])
    const hOf = (i) => (((xs[(i + 1) % n] - xs[i]) % 1) + 1) % 1 || 1
    const dd = ys.map((_, i) => (ys[(i + 1) % n] - ys[i]) / hOf(i))
    const mm = ys.map((_, i) => {
      const a = dd[(i - 1 + n) % n], b = dd[i]
      if (a * b <= 0) return 0
      const h0 = hOf((i - 1 + n) % n), h1 = hOf(i), w1 = 2 * h1 + h0, w2 = h1 + 2 * h0
      return (w1 + w2) / (w1 / a + w2 / b)
    })
    let tab = new Float64Array(M)
    let k = 0
    for (let j = 0; j < M; j++) {
      const u = j / M
      while (k < n - 1 && xs[k + 1] <= u) k++
      const hh = hOf(k), t = (u - xs[k]) / hh, t2 = t * t, t3 = t2 * t
      tab[j] = (2 * t3 - 3 * t2 + 1) * ys[k] + (t3 - 2 * t2 + t) * hh * mm[k] + (-2 * t3 + 3 * t2) * ys[(k + 1) % n] + (t3 - t2) * hh * mm[(k + 1) % n]
    }
    for (let p = 0; p < 2; p++) {
      const nx = new Float64Array(M)
      for (let i = 0; i < M; i++) {
        let sum = 0
        for (let d = -3; d <= 3; d++) sum += tab[(i + d + M) % M]
        nx[i] = sum / 7
      }
      tab = nx
    }
    const P = new Float64Array(M * 3), T = new Float64Array(M * 3)
    for (let j = 0; j < M; j++) {
      const q = base.getPointAt(j / M)
      P[j * 3] = q.x; P[j * 3 + 1] = tab[j]; P[j * 3 + 2] = q.z
    }
    let len = 0
    for (let j = 0; j < M; j++) {
      const a = ((j - 1 + M) % M) * 3, b = ((j + 1) % M) * 3
      const dx = P[b] - P[a], dy = P[b + 1] - P[a + 1], dz = P[b + 2] - P[a + 2]
      const l = Math.hypot(dx, dy, dz) || 1
      T[j * 3] = dx / l; T[j * 3 + 1] = dy / l; T[j * 3 + 2] = dz / l
      const c = ((j + 1) % M) * 3
      len += Math.hypot(P[c] - P[j * 3], P[c + 1] - P[j * 3 + 1], P[c + 2] - P[j * 3 + 2])
    }
    const lerp3 = (A, u, out) => {
      u = ((u % 1) + 1) % 1
      const f = u * M, i = Math.floor(f), a = f - i, j = (i + 1) % M
      return out.set(A[i * 3] * (1 - a) + A[j * 3] * a, A[i * 3 + 1] * (1 - a) + A[j * 3 + 1] * a, A[i * 3 + 2] * (1 - a) + A[j * 3 + 2] * a)
    }
    return {
      getPointAt: (u) => lerp3(P, u, new THREE.Vector3()),
      getTangentAt: (u) => lerp3(T, u, new THREE.Vector3()).normalize(),
      getLength: () => len,
    }
  }

  function nearestTrackPoint(x, z, px, pz) {
    let best = 0, bd = Infinity
    for (let i = 0; i < px.length; i += 2) {
      const dx = px[i] - x, dz = pz[i] - z
      const d2 = dx * dx + dz * dz
      if (d2 < bd) { bd = d2; best = i }
    }
    return best
  }

  function build3DTrack(trackId) {
    if (trackGroup) {
      scene.remove(trackGroup)
      disposeGroup(trackGroup)
    }
    trackGroup = new THREE.Group()
    startLights = []
    foliageTimeUniforms = []

    // 困難版（*_pro）共用同場地的佈景／天氣，只換路線；trackId 之後一律代表場地
    const fullTrackId = TRACK_DEFS[trackId] ? trackId : 'macau'
    trackId = venueOf(fullTrackId)
    const theme = TRACK_THEMES[trackId] || TRACK_THEMES.macau
    venueWet.value = trackId === 'tokyo' ? 0.85 : 0
    const def = TRACK_DEFS[fullTrackId]
    const segCount = TRACK_SEGMENTS[fullTrackId] || 460
    const trackLength = segCount * SEGMENT_LENGTH
    const roadW = theme.roadWidth
    const halfW = roadW * 0.5

    scene.fog = new THREE.FogExp2(theme.fogColor, theme.fogDensity || 0.0011)
    hemiLight.color.set(theme.hemiSky)
    hemiLight.groundColor.set(theme.hemiGnd)
    hemiLight.intensity = theme.hemiInt
    sunLight.color.set(theme.sunColor)
    sunLight.intensity = theme.sunInt

    // 1. GLSL 光學透視積雲天空球（透視雲街＋太陽自陰影＋雲縫耶穌光＋遠山剪影）
    const skySunDir = trackId === 'sunset'
      ? new THREE.Vector3(-0.35, 0.16, -0.92).normalize()
      : trackId === 'tokyo'
      ? new THREE.Vector3(0.25, 0.35, -0.90).normalize()
      : new THREE.Vector3(0.45, 0.42, -0.78).normalize()
    const skyFrag = [
      'varying vec3 vWorldPos;',
      'uniform vec3 uTop, uBot, uFog, uSunDir, uSunCol;',
      'uniform float uNight, uSunset, uTime, uGlow, uDusk, uCover, uAir;',
      'float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
      'float vn(vec2 p) {',
      '  vec2 i = floor(p), f = fract(p);',
      '  vec2 u = f * f * (3.0 - 2.0 * f);',
      '  return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), u.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), u.x), u.y);',
      '}',
      'float fbmSky(vec2 p) {',
      '  float s = vn(p) * 0.50;',
      '  s += vn(p * 2.07 + 1.3) * 0.25;',
      '  s += vn(p * 4.13 + 2.7) * 0.15;',
      '  s += vn(p * 8.21 + 5.1) * 0.10;',
      '  return s;',
      '}',
      'void main() {',
      '  vec3 dir = normalize(vWorldPos);',
      '  float h = clamp(dir.y, 0.0, 1.0);',
      '  vec3 col = mix(uBot, uTop, pow(h, 0.52));',
      '  float lift = min(0.95, 2.45 * h / (1.0 + 1.32 * h));',
      '  // 以 dir.xz（單位球天然週期）取樣，避免 atan 在 ±π 繞點斷裂',
      '  vec2 cuv = vec2(dir.x * 1.55 + uTime * 0.012, lift * 3.4 + uTime * 0.006);',
      '  float d0 = fbmSky(cuv * 2.1 + fbmSky(cuv * 1.1) * 0.65);',
      '  float dSun = fbmSky((cuv + uSunDir.xz * 0.045) * 2.1 + fbmSky(cuv * 1.1) * 0.65);',
      '  // 雲量隨時間呼吸式變化（疏密輪替，非靜態）',
      '  float clLo = 0.46 - 0.08 * uGlow - 0.30 * uCover;',
      '  float clHi = 0.75 - 0.07 * uGlow - 0.22 * uCover;',
      '  float cloudMask = smoothstep(clLo, clHi, d0) * smoothstep(0.015, 0.14, h);',
      '  float selfShade = clamp((d0 - dSun) * 4.5 + 0.58, 0.0, 1.0);',
      '  float mu = max(0.0, dot(dir, uSunDir));',
      '  vec3 cDark = uNight > 0.5 ? vec3(0.04, 0.07, 0.14) : (uSunset > 0.5 ? vec3(0.24, 0.12, 0.26) : mix(vec3(0.32, 0.42, 0.56), vec3(0.34, 0.25, 0.34), uDusk) * (1.0 - 0.35 * uCover));',
      '  vec3 cLit  = uNight > 0.5 ? vec3(0.12, 0.18, 0.30) : (uSunset > 0.5 ? vec3(1.12, 0.66, 0.36) : mix(vec3(1.14, 1.13, 1.08), vec3(1.14, 0.78, 0.50), uDusk) * (1.0 - 0.5 * uCover));',
      '  vec3 cloudCol = mix(cDark, cLit, selfShade) + uSunCol * pow(mu, 14.0) * (1.0 - cloudMask * 0.35) * 0.45 * (0.80 + 0.5 * uGlow);',
      '  col = mix(col, cloudCol, cloudMask * (uNight > 0.5 ? 0.65 : 0.88));',
      '  // 雲縫耶穌光 (Crepuscular Sunbeams)',
      '  float beam = 0.0;',
      '  for (int i = 1; i <= 5; i++) {',
      '    vec3 sd = normalize(mix(dir, uSunDir, float(i) * 0.14));',
      '    float sl = min(0.95, 2.45 * max(0.0, sd.y) / (1.0 + 1.32 * max(0.0, sd.y)));',
      '    float sc = fbmSky(vec2(sd.x * 1.4 + uTime * 0.008, sl * 3.4) * 2.1);',
      '    beam += 1.0 - smoothstep(0.42, 0.68, sc);',
      '  }',
      '  beam = (beam * 0.2) * pow(mu, 6.0) * smoothstep(0.0, 0.35, h);',
      '  // 太陽光暈呼吸＋日輪亮度脈動（天空光彩動態化）',
      '  float shimmer = 0.72 + 0.55 * uGlow;',
      '  col += uSunCol * pow(mu, 6.0) * 0.10 * shimmer;',
      '  col += (1.0 - 0.92 * uCover) * uSunCol * (beam * (uNight > 0.5 ? 0.08 : 0.32) * shimmer + pow(mu, 160.0) * 1.9 * (0.78 + 0.55 * uGlow));',
      '  // LIGHT-WX：更遠一層淡山稜（空氣透視分層），僅澳門啟用',
      '  if (uAir > 0.5) {',
      '    float mtnH2 = 0.040 + 0.034 * fbmSky(vec2(dir.x * 1.9 + 3.7, dir.z * 1.9 + 1.9));',
      '    float mtnMask2 = 1.0 - smoothstep(mtnH2 - 0.007, mtnH2 + 0.007, dir.y);',
      '    vec3 mtnCol2 = mix(uFog, uTop * 0.6, 0.12) + uSunCol * pow(mu, 3.0) * 0.05;',
      '    col = mix(col, mtnCol2, mtnMask2 * 0.55 * smoothstep(-0.04, 0.0, dir.y));',
      '  }',
      '  // 遠方地平線低山脈剪影',
      '  float mtnH = 0.018 + 0.022 * fbmSky(vec2(dir.x * 2.6, dir.z * 2.6 + 7.31));',
      '  float mtnMask = 1.0 - smoothstep(mtnH - 0.006, mtnH + 0.006, dir.y);',
      '  vec3 mtnCol = mix(uFog, uTop * 0.45, 0.35);',
      '  col = mix(col, mtnCol, mtnMask * 0.65 * smoothstep(-0.04, 0.0, dir.y));',
      '  float horizonMix = 1.0 - smoothstep(-0.015, 0.045, dir.y);',
      '  col = mix(col, uFog, horizonMix);',
      '  gl_FragColor = vec4(col, 1.0);',
      '}',
    ].join('\n')
    skyUniforms = {
      uTop: { value: new THREE.Color(theme.skyTop) },
      uBot: { value: new THREE.Color(theme.skyBot) },
      uFog: { value: new THREE.Color(theme.fogColor) },
      uSunDir: { value: skySunDir },
      uSunCol: { value: new THREE.Color(theme.night ? '#38bdf8' : theme.sunColor) },
      uNight: { value: theme.night ? 1.0 : 0.0 },
      uSunset: { value: trackId === 'sunset' ? 1.0 : 0.0 },
      uTime: { value: 0 },
      uGlow: { value: 0.5 },
      uDusk: { value: 0 },
      uCover: { value: 0 },
      uAir: { value: 0 },
    }
    const skyMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1150, 36, 22),
      new THREE.ShaderMaterial({
        uniforms: skyUniforms,
        vertexShader: 'varying vec3 vWorldPos; void main(){ vWorldPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: skyFrag,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      })
    )
    trackGroup.add(skyMesh)
    bakeSkyEnvironment(skyMesh.material, trackId, theme.night)
    if (hdrPipeline) hdrPipeline.mistLit.value = theme.night ? 0.16 : 0.62

    // 地面基底與海灣動態水面（澳門水塘彎、夕陽海岸、東京灣）
    const groundColor = theme.night ? '#060a14' : (trackId === 'sunset' ? '#1e3a5f' : trackId === 'alpine' ? '#b4c2ca' : '#2a3428')
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(3400, 3400),
      new THREE.MeshStandardMaterial({ color: groundColor, roughness: 0.96, metalness: 0.0 })
    )
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -35
    ground.receiveShadow = true
    trackGroup.add(ground)

    waterUniforms = null
    let openSpray = null
    if (trackId === 'macau' || trackId === 'sunset' || trackId === 'tokyo') {
      const detailTex = getDetailNoiseTex()
      // 5 道湧浪（波長、陡度、方向）：頂點位移與逐像素法線共用；角頻率採深水色散 ω=√(gk)
      const SWELL = [
        [62.0, 0.050, 0.86, 0.51],
        [38.0, 0.058, 0.62, 0.78],
        [23.0, 0.062, 0.98, 0.17],
        [14.0, 0.066, 0.35, 0.94],
        [8.2, 0.066, 0.93, -0.36],
      ]
      const f1 = (n) => n.toFixed(5)
      const swellGlsl = (fn) => SWELL.map(([wl, st, dx, dz]) => {
        const k = (Math.PI * 2) / wl, l = Math.hypot(dx, dz)
        return '  ' + fn + '(xz, vec2(' + f1(dx / l) + ',' + f1(dz / l) + '), ' + f1(k) + ', ' + f1(Math.sqrt(9.81 * k)) + ', ' + f1(st) + ');'
      }).join('\n')
      const shoreGlsl = [
        'uniform sampler2D uShore;',
        'uniform vec4 uShoreBox;',
        'uniform vec3 uLake;',
        'uniform float uBeach, uTime, uWaveAmp;',
        '// 波峰線緩慢彎曲，避免規律的格狀交會',
        'vec2 bend(vec2 p) {',
        '  return p + vec2(7.5 * sin(p.y * 0.019 + 1.7 * sin(p.x * 0.007)) + 2.6 * sin(p.y * 0.061 + p.x * 0.023), 7.5 * sin(p.x * 0.017 + 2.1 + 1.4 * sin(p.y * 0.009)) + 2.6 * sin(p.x * 0.053 - p.y * 0.031));',
        '}',
        'float shoreDist(vec2 xz) {',
        '  vec2 l = (xz - uShoreBox.xy) / uShoreBox.zw;',
        '  return (l.x > 0.0 && l.x < 1.0 && l.y > 0.0 && l.y < 1.0) ? texture2D(uShore, l).r : 60.0;',
        '}',
        '// 內陸水塘幾乎無浪；沙灘近岸浪高收斂',
        'float calm(vec2 xz, float sd) {',
        '  float lake = mix(0.10, 1.0, smoothstep(1.5, 2.2, distance(xz, uLake.xy) / max(1.0, uLake.z)));',
        '  return lake * (1.0 - 0.93 * uBeach * (1.0 - smoothstep(4.0, 46.0, sd))) * uWaveAmp;',
        '}',
      ].join('\n')
      // 浪峰交會強度：把各道浪的擠壓量疊成 2×2 張量，兩個方向同時被擠壓（小特徵值也大）才會高
      const crossGlsl = [
        'vec3 gTen;',
        'void squeeze(vec2 xz, vec2 d, float k, float w, float st, float t) {',
        '  float s = st * sin(k * dot(d, xz) - w * t);',
        '  gTen += s * vec3(d.x * d.x, d.y * d.y, d.x * d.y);',
        '}',
        'float crossing(vec2 xz, float t) {',
        '  gTen = vec3(0.0);',
        '  // 浪群：大浪成組出現，其餘海面相對平靜',
        '  vec2 gp = xz - vec2(2.6, 1.6) * t;',
        '  float grp = sin(gp.x * 0.031 + 1.9 * sin(gp.y * 0.017)) * sin(gp.y * 0.038 + 1.6 * sin(gp.x * 0.013 + 2.0)) + 0.45 * sin(gp.x * 0.083 + gp.y * 0.057 + 2.2 * sin(gp.y * 0.029));',
        '  xz = bend(xz);',
        swellGlsl('squeeze').replace(/\);/g, ', t);'),
        '  float m = 0.5 * (gTen.x + gTen.y);',
        '  float r = length(vec2(0.5 * (gTen.x - gTen.y), gTen.z));',
        '  return ((m + r) * 0.5 + (m - r) * 1.6) * (0.98 + 0.36 * grp);',
        '}',
      ].join('\n')
      const waterVert = [
        shoreGlsl,
        SWASH_GLSL,
        crossGlsl,
        'varying vec3 vWorld;',
        'varying vec2 vXZ;',
        'varying float vCrest;',
        'float gAmp, gStep, gCrest;',
        'vec3 gDisp;',
        'void swell(vec2 xz, vec2 d, float k, float w, float st) {',
        '  // 網格解析不了的短浪不做位移，避免假條紋（逐像素法線會補上）',
        '  float a = st * gAmp / k * (1.0 - smoothstep(0.9, 2.2, gStep * k));',
        '  float ph = k * dot(d, xz) - w * uTime;',
        '  float s = sin(ph), c = cos(ph);',
        '  gDisp += vec3(d.x * a * c, a * s, d.y * a * c);',
        '  gCrest += s * a;',
        '}',
        'void main() {',
        '  // 以相機為中心的放射網格：近處約 0.3 m，遠處漸疏',
        '  float rad = length(position.xz);',
        '  vec2 xz = position.xz + cameraPosition.xz;',
        '  float sd = shoreDist(xz);',
        '  gAmp = calm(xz, sd); gStep = 0.3 + rad * 0.052; gDisp = vec3(0.0); gCrest = 0.0;',
        swellGlsl('swell').replace(/\(xz,/g, '(bend(xz),'),
        '  vec3 wp = vec3(xz.x, modelMatrix[3].y, xz.y) + gDisp;',
        '  // 交會點擠成尖峰',
        '  wp.y += 0.55 * smoothstep(0.09, 0.21, crossing(xz, uTime) * gAmp) * (1.0 - smoothstep(1.5, 5.0, gStep));',
        '  float nearB = uBeach * (1.0 - smoothstep(4.0, 46.0, sd));',
        '  if (sd > -30.0) wp.y += nearB * (-0.16 + 0.42 * swShape(fract(swPhase(xz, uTime))));',
        '  vWorld = wp; vXZ = xz; vCrest = gCrest;',
        '  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);',
        '}',
      ].join('\n')
      const waterFrag = [
        shoreGlsl,
        crossGlsl,
        'varying vec3 vWorld;',
        'varying vec2 vXZ;',
        'varying float vCrest;',
        'uniform float uNight, uSunset, uShoreClip;',
        'uniform vec3 uSunDir, uSunCol, uFog, uSkyTop, uSkyBot;',
        'uniform sampler2D uDetail;',
        'vec2 gSlope;',
        'float gPix;',
        'void swell(vec2 xz, vec2 d, float k, float w, float st) {',
        '  gSlope += d * (st * cos(k * dot(d, xz) - w * uTime)) * (1.0 - smoothstep(0.8, 2.4, gPix * k));',
        '}',
        'void main() {',
        '  float sh = shoreDist(vWorld.xz);',
        '  if (sh < uShoreClip) discard;',
        '  vec3 toCam = cameraPosition - vWorld;',
        '  float dist = length(toCam);',
        '  vec3 view = toCam / dist;',
        '  // 像素覆蓋的水面尺寸：比它短的波濾掉、轉為粗糙度，遠處不閃爍',
        '  gPix = dist * 0.0016 / max(0.10, sqrt(max(view.y, 0.0)));',
        '  float amp = calm(vXZ, sh);',
        '  gSlope = vec2(0.0);',
        '  vec2 bXZ = bend(vXZ);',
        swellGlsl('swell').replace(/\(xz,/g, '(bXZ,'),
        '  gSlope *= amp;',
        '  // 風浪碎波：尖峰波形＋逐層扭曲，方向散佈在風向兩側',
        '  float gust = texture2D(uDetail, vXZ * 0.0035 + uTime * 0.0015).r;',
        '  float gustAmp = mix(0.55, 1.25, smoothstep(0.35, 0.65, gust)) * mix(0.35, 1.0, clamp(amp, 0.0, 1.0));',
        '  vec2 q = vXZ;',
        '  float k = 1.15, st = 0.105, lost = 0.0, ang = 0.0;',
        '  for (int i = 0; i < 13; i++) {',
        '    ang += 2.39996;',
        '    float th = 0.62 + sin(ang) * 1.65;',
        '    vec2 d = vec2(cos(th), sin(th));',
        '    float ph = k * dot(d, q) - sqrt(9.81 * k) * uTime + ang * 7.0;',
        '    float e = exp(sin(ph) - 1.0);',
        '    float g = e * cos(ph) * st * 1.9;',
        '    float keep = 1.0 - smoothstep(0.7, 2.2, gPix * k);',
        '    gSlope += d * g * keep * gustAmp;',
        '    q -= d * g * 0.55 / k;',
        '    lost += st * st * (1.0 - keep);',
        '    k *= 1.31; st *= 0.94;',
        '  }',
        '  vec3 n = normalize(vec3(-gSlope.x, 1.0, -gSlope.y));',
        '  float rough = sqrt(0.0022 + lost * 0.30 * gustAmp);',
        '  float nv = clamp(dot(n, view), 0.02, 1.0);',
        '  // 粗糙海面的平均菲涅耳：掠射角不會整片變成天空色',
        '  float F = 0.02 + 0.98 * pow(1.0 - nv, 5.0 * exp(-2.69 * rough)) / (1.0 + 22.7 * pow(rough, 1.5));',
        '  vec3 r = reflect(-view, n);',
        '  r.y = abs(r.y) + rough * 0.45;',
        '  r = normalize(r);',
        '  vec3 sky = mix(uSkyBot, uSkyTop, pow(clamp(r.y, 0.0, 1.0), 0.52));',
        '  float mu = max(0.0, dot(r, uSunDir));',
        '  sky += uSunCol * pow(mu, 10.0) * (uSunset > 0.5 ? 0.42 : 0.10);',
        '  // 夜間：岸邊高樓燈火的柔和反光，只被朝岸傾斜的波面接到',
        '  float glow = uNight * exp(-max(sh, 0.0) / 30.0) * smoothstep(0.02, 0.22, abs(n.x) + abs(n.z));',
        '  sky += glow * mix(vec3(0.30, 0.22, 0.13), vec3(0.05, 0.22, 0.34), smoothstep(0.35, 0.65, texture2D(uDetail, vXZ * 0.006).g));',
        '  sky *= 1.0 + uNight * 0.9;',
        '  vec3 deep = uNight > 0.5 ? vec3(0.003, 0.009, 0.022) : (uSunset > 0.5 ? vec3(0.018, 0.045, 0.075) : vec3(0.006, 0.050, 0.085));',
        '  vec3 scat = uNight > 0.5 ? vec3(0.008, 0.035, 0.055) : (uSunset > 0.5 ? vec3(0.06, 0.14, 0.15) : vec3(0.015, 0.170, 0.175));',
        '  // 浪峰透光',
        '  float lift = clamp(vCrest * 0.55 + 0.28, 0.0, 1.0);',
        '  float back = pow(max(0.0, dot(view, -normalize(vec3(uSunDir.x, 0.0, uSunDir.z)))), 3.0);',
        '  vec3 body = deep + scat * (lift * lift * (0.30 + 0.75 * back) + 0.10 * (1.0 - nv));',
        '  float bandW = mix(9.0, 24.0, uBeach);',
        '  body = mix(body, scat * 1.35, (1.0 - smoothstep(0.0, bandW, sh)) * 0.55);',
        '  vec3 col = mix(body, sky, F);',
        '  // 陽光碎閃（GGX 形狀，遠處隨粗糙度展寬）',
        '  vec3 h = normalize(uSunDir + view);',
        '  float nh = max(0.0, dot(n, h));',
        '  float a2 = pow(max(0.045, rough), 2.0); a2 *= a2;',
        '  float den = nh * nh * (a2 - 1.0) + 1.0;',
        '  float spec = a2 / (3.14159 * den * den);',
        '  float fh = 0.02 + 0.98 * pow(1.0 - max(0.0, dot(h, view)), 5.0);',
        '  col += uSunCol * min(6.0, spec * fh * (uNight > 0.5 ? 0.42 : 0.55));',
        '  // 泡沫',
        '  vec3 d2 = texture2D(uDetail, vXZ * 0.068 + vec2(-uTime * 0.010, uTime * 0.008)).rgb;',
        '  vec3 d3 = texture2D(uDetail, vXZ * 0.190 + vec2(uTime * 0.014, uTime * 0.011)).rgb;',
        '  vec3 d1 = texture2D(uDetail, vXZ * 0.022 + vec2(uTime * 0.006, -uTime * 0.005)).rgb;',
        '  float lace = smoothstep(0.34, 0.62, d2.r * 0.45 + d3.g * 0.55);',
        '  vec3 foamCol = uNight > 0.5 ? vec3(0.16, 0.24, 0.34) : (uSunset > 0.5 ? vec3(0.95, 0.74, 0.60) : vec3(0.80, 0.86, 0.89));',
        '  vec2 along = vec2(dot(vXZ, vec2(-0.51, 0.86)), dot(vXZ, vec2(0.86, 0.51)));',
        '  // 白浪：浪峰交會處破碎；往回取樣前幾秒，留下逐漸散開的殘沫',
        '  float f0 = smoothstep(0.105, 0.165, crossing(vXZ, uTime) * amp + (gust - 0.5) * 0.05);',
        '  float trail = 0.0;',
        '  if (gPix < 1.2) {',
        '    trail = max(trail, 0.72 * smoothstep(0.110, 0.170, crossing(vXZ, uTime - 0.55) * amp + (gust - 0.5) * 0.05));',
        '    trail = max(trail, 0.50 * smoothstep(0.115, 0.175, crossing(vXZ, uTime - 1.20) * amp + (gust - 0.5) * 0.05));',
        '    trail = max(trail, 0.32 * smoothstep(0.120, 0.180, crossing(vXZ, uTime - 2.00) * amp + (gust - 0.5) * 0.05));',
        '  }',
        '  float fine = texture2D(uDetail, along * vec2(0.34, 0.80) + uTime * 0.01).g * 0.40 + texture2D(uDetail, along.yx * vec2(1.35, 1.05)).r * 0.28 + d3.r * 0.32;',
        '  // 新沫厚實、殘沫鏤空：門檻隨強度降低',
        '  float cap = max(f0 * smoothstep(0.60 - 0.13 * f0, 0.74 - 0.10 * f0, fine), smoothstep(0.02, 0.5, trail) * smoothstep(0.63 - 0.20 * trail, 0.73 - 0.14 * trail, fine) * 0.75);',
        '  float surge = 0.5 + 0.5 * sin(uTime * 1.2 + d1.r * 9.0 + (vWorld.x + vWorld.z) * 0.05);',
        '  float reach = mix(1.4, 3.2, surge) * mix(1.0, 1.7, uBeach);',
        '  float contact = (1.0 - smoothstep(0.0, reach, sh)) * mix(mix(0.50, 0.10, uBeach), 1.0, lace);',
        '  float ridge = fract(sh / mix(3.4, 7.5, uBeach) + uTime * mix(0.40, 0.28, uBeach) + (d1.g - 0.5) * 1.5);',
        '  float breaker = smoothstep(0.55, 0.93, ridge) * (1.0 - smoothstep(0.95, 1.0, ridge));',
        '  breaker *= (1.0 - smoothstep(bandW * 0.35, bandW, sh)) * lace * smoothstep(0.30, 0.55, d1.b + 0.12);',
        '  if (uBeach > 0.5) {',
      '    // 沙灘淺水：越靠岸越透出濕沙，泡沫花紋與沙灘上的水膜共用',
      '    float see = 0.95 * (1.0 - smoothstep(0.5, 8.0, sh));',
      '    col = mix(col, mix(vec3(0.150, 0.066, 0.046), sky, F * 0.8), see);',
      '    float bl = texture2D(uDetail, vXZ * 0.21 + vec2(uTime * 0.012, 0.0)).g * 0.55 + texture2D(uDetail, vXZ * 0.53).r * 0.45;',
      '    float near = 1.0 - smoothstep(1.0, 5.0, sh);',
      '    contact = mix(contact, smoothstep(0.47, 0.60, bl) * 0.75, near);',
      '    breaker *= 1.0 - near * 0.6;',
      '  }',
      '  col = mix(col, foamCol, clamp(cap * 0.85 + contact * 0.92 + breaker * 0.75, 0.0, 0.95));',
        '  float fogF = 1.0 - exp(-pow(dist * 0.00088, 2.0));',
        '  col = mix(col, uFog, clamp(fogF, 0.0, 1.0));',
        '  gl_FragColor = vec4(col, 1.0);',
        '}',
      ].join('\n')
      waterUniforms = {
        uTime: { value: 0 },
        uWaveAmp: { value: trackId === 'sunset' ? 1.15 : trackId === 'macau' ? 1.0 : 0.85 },
        uNight: { value: theme.night ? 1.0 : 0.0 },
        uSunset: { value: trackId === 'sunset' ? 1.0 : 0.0 },
        uSunDir: { value: skySunDir },
        uSunCol: { value: new THREE.Color(theme.night ? '#38bdf8' : theme.sunColor) },
        uFog: { value: new THREE.Color(theme.fogColor) },
        uDetail: { value: detailTex },
        uSkyTop: { value: new THREE.Color(theme.skyTop) },
        uSkyBot: { value: new THREE.Color(theme.skyBot) },
        uLake: { value: new THREE.Vector3(0, 0, 0.001) },
        uShore: { value: null },
        uShoreBox: { value: new THREE.Vector4(0, 0, 1, 1) },
        uShoreClip: { value: trackId === 'sunset' ? -16 : -1.2 },
        uBeach: { value: trackId === 'sunset' ? 1 : 0 },
      }
      const WR = 112, WS = 168, wPos = [0, 0, 0], wIdx = []
      for (let j = 1; j <= WR; j++) {
        const rad = (1560 * (Math.exp((5.5 * j) / WR) - 1)) / (Math.exp(5.5) - 1)
        for (let i = 0; i < WS; i++) {
          const th = ((i + (j % 2) * 0.5) / WS) * Math.PI * 2
          wPos.push(Math.cos(th) * rad, 0, Math.sin(th) * rad)
          const a = 1 + (j - 1) * WS + i, b = 1 + (j - 1) * WS + ((i + 1) % WS)
          if (j === 1) wIdx.push(0, b, a)
          else {
            const c = a - WS, d = b - WS
            wIdx.push(c, d, a, d, b, a)
          }
        }
      }
      const waterGeo = new THREE.BufferGeometry()
      waterGeo.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3))
      waterGeo.setIndex(wIdx)
      const waterMesh = new THREE.Mesh(
        waterGeo,
        new THREE.ShaderMaterial({
          uniforms: waterUniforms,
          vertexShader: waterVert,
          fragmentShader: waterFrag,
          side: THREE.DoubleSide,
          fog: false,
        })
      )
      waterMesh.position.y = -2.35
      waterMesh.frustumCulled = false // 頂點在著色器中跟隨相機

      // 交會水花：相機周圍的世界座標格點，各格在自己的週期起點檢查是否剛好交會，是才噴
      const OG = 46, OPER = 18, ocell = [], oseed = []
      for (let k = 0; k < OPER; k++) {
        for (let i = 0; i < OG * OG; i++) {
          ocell.push(i % OG, 0, Math.floor(i / OG))
          oseed.push((k + 0.5) / OPER, Math.random(), Math.random())
        }
      }
      const oGeo = new THREE.BufferGeometry()
      oGeo.setAttribute('position', new THREE.Float32BufferAttribute(ocell, 3))
      oGeo.setAttribute('aSeed', new THREE.Float32BufferAttribute(oseed, 3))
      openSpray = {
        geo: oGeo,
        count: OG * OG * OPER,
        vertexShader: [
          shoreGlsl,
          crossGlsl,
          'attribute vec3 aSeed;',
          'uniform float uScale;',
          'varying float vA, vFog, vSeed, vAge;',
          'vec2 gD; float gH, gA;',
          'void swell(vec2 xz, vec2 d, float k, float w, float st) {',
          '  float ph = k * dot(d, xz) - w * uTime;',
          '  gD += d * (st * gA / k) * cos(ph); gH += (st * gA / k) * sin(ph);',
          '}',
          'float h1(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }',
          'void main() {',
          '  const float G = ' + OG.toFixed(1) + ';',
          '  const float CELL = 4.4;',
          '  // 格點固定在世界座標，隨相機環繞取用',
          '  vec2 base = floor(cameraPosition.xz / CELL);',
          '  vec2 id = base + mod(position.xz - base, G) - G * 0.5;',
          '  id += G * step(id, base - G * 0.5) - G * step(base + G * 0.5, id);',
          '  const float CYC = 1.5;',
          '  float ck = uTime / CYC + h1(mod(id, 97.0));',
          '  float age = fract(ck) * CYC - aSeed.x * 0.18;',
          '  float t0 = uTime - fract(ck) * CYC;',
          '  vec2 xz = (id + 0.5 + 0.8 * (vec2(h1(mod(id, 89.0) + floor(ck)), h1(mod(id, 83.0) - floor(ck))) - 0.5)) * CELL;',
          '  float sd = shoreDist(xz);',
          '  gA = calm(xz, sd);',
          '  float power = smoothstep(0.120, 0.19, crossing(xz, t0) * gA) * step(3.0, sd);',
          '  gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0;',
          '  vA = 0.0; vFog = 0.0; vSeed = aSeed.y; vAge = 0.0;',
          '  if (power > 0.001 && age > 0.0) {',
          '    gD = vec2(0.0); gH = 0.0;',
          swellGlsl('swell').replace(/\(xz,/g, '(bend(xz),'),
          '    float th = aSeed.y * 6.2831853;',
          '    float life = clamp(age / 1.05, 0.0, 1.0);',
          '    float up = (0.9 + 3.3 * aSeed.z * aSeed.z) * (0.6 + 0.6 * power);',
          '    vec3 p = vec3(xz.x + gD.x, -2.15 + gH + 0.3 * power, xz.y + gD.y);',
          '    // 往四周炸開，並被風帶往下風處',
          '    p.xz += vec2(cos(th), sin(th)) * (0.9 * fract(aSeed.y * 13.7) + (0.6 + 1.3 * fract(aSeed.z * 7.3)) * age) + vec2(-0.51, 0.86) * (fract(aSeed.y * 29.1) - 0.5) * 3.6 + vec2(0.86, 0.51) * age * 1.9;',
          '    p.y += up * age - 4.9 * age * age;',
          '    vec4 mv = viewMatrix * vec4(p, 1.0);',
          '    float dist = length(mv.xyz);',
          '    vA = power * smoothstep(0.0, 0.08, life) * (1.0 - smoothstep(0.4, 1.0, life)) * smoothstep(2.0, 6.0, dist) * (1.0 - smoothstep(75.0, 100.0, dist));',
          '    vFog = 1.0 - exp(-pow(dist * 0.00088, 2.0));',
          '    vAge = life;',
          '    gl_Position = projectionMatrix * mv;',
          '    gl_PointSize = min(90.0, (0.22 + 0.60 * life + 0.26 * aSeed.y) * uScale / max(0.5, -mv.z));',
          '  }',
          '}',
        ].join('\n'),
      }
      trackGroup.add(waterMesh)
    }

    const pts = def.pts.map((p) => new THREE.Vector3(p[0] * theme.worldScale, p[1] * theme.worldScale, p[2] * theme.worldScale))
    const baseCurve = new THREE.CatmullRomCurve3(pts, true, 'centripetal', 0.5)
    baseCurve.arcLengthDivisions = 2048
    const curve = def.elev ? buildElevCurve(baseCurve, def.elev) : baseCurve
    const worldLength = curve.getLength()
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

    // 2048 點均勻弧長 LUT + C1 平滑曲率（徹底消除分段跳動）
    const LUT_N = 2048
    const lutPts = new Array(LUT_N)
    const lutTans = new Array(LUT_N)
    const lutRights = new Array(LUT_N)
    let lutPitch = new Float32Array(LUT_N)
    let lutKappa = new Float32Array(LUT_N)
    for (let i = 0; i < LUT_N; i++) {
      const u = i / LUT_N
      const p = curve.getPointAt(u)
      const t = curve.getTangentAt(u).normalize()
      const r = new THREE.Vector3().crossVectors(t, UP).normalize()
      lutPts[i] = p
      lutTans[i] = t
      lutRights[i] = r
      lutPitch[i] = Math.asin(Math.max(-0.35, Math.min(0.35, t.y)))
    }
    const dsLut = worldLength / LUT_N
    const kHalf = 8 / dsLut
    const kTa = new THREE.Vector3()
    const kTb = new THREE.Vector3()
    const tanAt = (f, out) => {
      const fl = Math.floor(f)
      const w = f - fl
      const A = lutTans[(((fl % LUT_N) + LUT_N) % LUT_N)]
      const B = lutTans[((((fl + 1) % LUT_N) + LUT_N) % LUT_N)]
      return out.set(A.x + (B.x - A.x) * w, 0, A.z + (B.z - A.z) * w)
    }
    for (let i = 0; i < LUT_N; i++) {
      // 取前後各約 8m 的切線（分數索引線性內插），水平夾角除以間距
      const tPrev = tanAt(i - kHalf, kTa)
      const tNext = tanAt(i + kHalf, kTb)
      // 只取水平分量的有號夾角（垂直曲率不外漏進轉向曲率）
      const crossY = tPrev.x * tNext.z - tPrev.z * tNext.x
      const dotH = tPrev.x * tNext.x + tPrev.z * tNext.z
      lutKappa[i] = Math.atan2(crossY, dotH) / (2 * kHalf * dsLut)
    }
    function smoothCircular(arr, passes) {
      let cur = arr
      for (let p = 0; p < passes; p++) {
        const nxt = new Float32Array(LUT_N)
        for (let i = 0; i < LUT_N; i++) {
          nxt[i] = cur[(i - 1 + LUT_N) % LUT_N] * 0.25 + cur[i] * 0.5 + cur[(i + 1) % LUT_N] * 0.25
        }
        cur = nxt
      }
      return cur
    }
    lutKappa = smoothCircular(lutKappa, 2)
    // 垂直曲率 d(pitch)/ds（1/m）：正＝谷底壓縮、負＝坡頂；約 11.7m 視窗再平滑
    let lutVCurv = new Float32Array(LUT_N)
    const vcW = Math.max(2, Math.round(5.8 / dsLut))
    for (let i = 0; i < LUT_N; i++) {
      lutVCurv[i] = (lutPitch[(i + vcW) % LUT_N] - lutPitch[(i - vcW + LUT_N) % LUT_N]) / (2 * vcW * dsLut)
    }
    lutVCurv = smoothCircular(lutVCurv, 3)
    lutPitch = smoothCircular(lutPitch, 2)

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
    roadGeo.setAttribute('aWxLine', new THREE.Float32BufferAttribute(wxRacingLine(curve, SAMPLES, Math.max(2.6, halfW - 1.25), roadW), 1)) // LIGHT-WX
    const roadPbr = getAsphaltPbr(theme.night)
    const roadMesh = new THREE.Mesh(
      roadGeo,
      applySurface(
        new THREE.MeshStandardMaterial({
          map: roadPbr.map,
          roughnessMap: roadPbr.roughnessMap,
          roughness: 1.0,
          metalness: 0.0,
          envMapIntensity: theme.night ? 1.6 : 1.0,
        }),
        'road',
        {
          tint: { macau: '#6b6250', sunset: '#b08a5c', tokyo: '#1a2130', alpine: '#dfe9f0' }[trackId],
          cover: { macau: 0.55, sunset: 0.8, tokyo: 0.2, alpine: 1.0 }[trackId],
          wet: theme.night ? 1 : 0,
        }
      )
    )
    roadMesh.receiveShadow = true
    trackGroup.add(roadMesh)

    // 2A. 東京灣夜間微雨 3D 鏡面積水區（可視化積水倒影 + 水漂物理採樣區）
    const puddles = []
    if (trackId === 'tokyo') {
      const puddleDefs = [
        { u: 0.08, latNorm: -0.35, halfU: 0.015, halfLat: 0.34, depth: 0.92 },
        { u: 0.16, latNorm:  0.42, halfU: 0.017, halfLat: 0.36, depth: 0.95 },
        { u: 0.24, latNorm: -0.48, halfU: 0.016, halfLat: 0.34, depth: 0.90 },
        { u: 0.35, latNorm:  0.18, halfU: 0.018, halfLat: 0.38, depth: 0.96 },
        { u: 0.44, latNorm: -0.38, halfU: 0.016, halfLat: 0.35, depth: 0.92 },
        { u: 0.54, latNorm:  0.46, halfU: 0.017, halfLat: 0.36, depth: 0.95 },
        { u: 0.63, latNorm: -0.25, halfU: 0.015, halfLat: 0.34, depth: 0.88 },
        { u: 0.76, latNorm:  0.40, halfU: 0.018, halfLat: 0.38, depth: 0.96 },
        { u: 0.85, latNorm: -0.45, halfU: 0.016, halfLat: 0.35, depth: 0.92 },
        { u: 0.93, latNorm:  0.22, halfU: 0.015, halfLat: 0.34, depth: 0.90 },
      ]
      const puddleMat = new THREE.MeshStandardMaterial({
        color: '#060c18',
        alphaMap: getPuddleMaskTex(),
        transparent: true,
        opacity: 0.88,
        roughness: 0.02,
        metalness: 0.94,
        envMapIntensity: 3.2,
        depthWrite: false,
      })
      for (const pd of puddleDefs) {
        puddles.push(pd)
        const pSteps = 10
        const pdPos = [], pdUv = [], pdIdx = []
        const usableW = Math.max(2.6, halfW - 1.25)
        const latCenter = pd.latNorm * usableW
        const latSpan = pd.halfLat * usableW
        for (let s = 0; s <= pSteps; s++) {
          const fu = s / pSteps
          const pu = (pd.u - pd.halfU + fu * pd.halfU * 2 + 1) % 1
          const pp = curve.getPointAt(pu)
          const pt = curve.getTangentAt(pu).normalize()
          const pr = new THREE.Vector3().crossVectors(pt, UP).normalize()
          pdPos.push(pp.x + pr.x * (latCenter - latSpan), pp.y + 0.024, pp.z + pr.z * (latCenter - latSpan))
          pdPos.push(pp.x + pr.x * (latCenter + latSpan), pp.y + 0.024, pp.z + pr.z * (latCenter + latSpan))
          pdUv.push(0, fu, 1, fu)
          if (s < pSteps) {
            const a = s * 2, b = a + 1, c = a + 2, d = a + 3
            pdIdx.push(a, b, c, b, d, c)
          }
        }
        const pdGeo = new THREE.BufferGeometry()
        pdGeo.setAttribute('position', new THREE.Float32BufferAttribute(pdPos, 3))
        pdGeo.setAttribute('uv', new THREE.Float32BufferAttribute(pdUv, 2))
        pdGeo.setIndex(pdIdx)
        pdGeo.computeVertexNormals()
        trackGroup.add(new THREE.Mesh(pdGeo, puddleMat))
      }
    }

    // 2B. 3D 彎心鋸齒路緣石（Apex Rumble Kerbs，物理震動偵測區）
    const kerbZones = []
    const kerbPbr = getKerbPbr(theme.barrierType)
    const kerbMat = applySurface(new THREE.MeshStandardMaterial({
      map: kerbPbr.map,
      roughnessMap: kerbPbr.roughnessMap,
      bumpMap: kerbPbr.bumpMap,
      bumpScale: 0.03,
      roughness: 0.85,
      side: THREE.DoubleSide,
    }), 'metal', { tint: '#4a4a4c', cover: 1 })
    for (const c of def.corners) {
      const uStart = (c.u - 0.028 + 1) % 1
      const uEnd = (c.u + 0.028) % 1
      kerbZones.push([uStart, uEnd])
      const kSteps = 18
      for (const kSide of [-1, 1]) {
        const kPos = [], kUv = [], kIdx = []
        const kIn = (halfW - 0.85) * kSide
        const kOut = (halfW + 0.04) * kSide
        for (let s = 0; s <= kSteps; s++) {
          const ku = (c.u - 0.028 + (s / kSteps) * 0.056 + 1) % 1
          const kp = curve.getPointAt(ku)
          const kt = curve.getTangentAt(ku).normalize()
          const kr = new THREE.Vector3().crossVectors(kt, UP).normalize()
          kPos.push(kp.x + kr.x * kIn, kp.y + 0.015, kp.z + kr.z * kIn)
          kPos.push(kp.x + kr.x * kOut, kp.y + 0.068, kp.z + kr.z * kOut)
          kUv.push(s * 0.45, 0, s * 0.45, 1)
          if (s < kSteps) {
            const a = s * 2, b = a + 1, c2 = a + 2, d = a + 3
            if (kSide > 0) kIdx.push(a, b, c2, b, d, c2)
            else kIdx.push(a, c2, b, b, c2, d)
          }
        }
        const kGeo = new THREE.BufferGeometry()
        kGeo.setAttribute('position', new THREE.Float32BufferAttribute(kPos, 3))
        kGeo.setAttribute('uv', new THREE.Float32BufferAttribute(kUv, 2))
        kGeo.setIndex(kIdx)
        kGeo.computeVertexNormals()
        const km = new THREE.Mesh(kGeo, kerbMat)
        km.receiveShadow = true
        trackGroup.add(km)
      }
    }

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

    // 4. 耦合 PBR 岩石苔蘚山崖（避開澳門水塘彎外港海景 u < 0.135 || u > 0.91，徹底消除素色綠三角！）
    const rhPos = [], rhUv = [], rhIdx = []
    // 右側每一站可用的橫向空間（到與另一段賽道的中線為止）；山脊寬高都收在裡面，折返彎才不會長進對面路面
    const rhRoom = ridgeRoom(samplePts, sampleRights, SAMPLES, halfW, 85)
    const rhW1 = new Float32Array(SAMPLES + 1), rhH = new Float32Array(SAMPLES + 1)
    function smoothStep01(e0, e1, x) {
      const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)))
      return t * t * (3 - 2 * t)
    }
    // 澳門縱斷面視野：左側填海街區台地下沉（看得到下方屋頂）、右側擋土牆與山脊在山頂／陡降段放低（開出下望視野）
    const bumpU = (u, a, b, c, d) => smoothStep01(a, b, u) * (1 - smoothStep01(c, d, u))
    const isMacauVenue = trackId === 'macau' && !!def.elev
    const slabDrop = (u) => (isMacauVenue ? 21 * bumpU(u, 0.305, 0.335, 0.405, 0.44) : 0)
    const openRight = (u) => (isMacauVenue ? Math.max(bumpU(u, 0.45, 0.475, 0.515, 0.54), bumpU(u, 0.628, 0.65, 0.705, 0.73)) : 0)
    for (let i = 0; i <= SAMPLES; i++) {
      const u = (i % SAMPLES) / SAMPLES
      const p = samplePts[i]
      const r = sampleRights[i]
      const hillMask = trackId === 'alpine'
        ? smoothStep01(0.05, 0.11, u) * (1 - smoothStep01(0.90, 0.96, u))
        : smoothStep01(0.135, 0.21, u) * (1 - smoothStep01(0.85, 0.91, u)) * (1 - 0.95 * openRight(u))
      const organicRidge = 14 + 7 * Math.sin(i * 0.19) + 4.5 * Math.cos(i * 0.43)
      const w1 = Math.max(1.2, Math.min(34, rhRoom[i] * 0.55)), w2 = Math.max(w1 + 0.8, Math.min(85, rhRoom[i]))
      let hRise = theme.night ? -4.2 : (-4.2 + hillMask * (organicRidge + 4.2))
      if (hRise > 0) hRise *= w1 / 34
      rhW1[i] = w1; rhH[i] = hRise
      rhPos.push(p.x + r.x * (halfW + 0.8), p.y - 0.15, p.z + r.z * (halfW + 0.8))
      rhPos.push(p.x + r.x * (halfW + w1), p.y + hRise, p.z + r.z * (halfW + w1))
      rhPos.push(p.x + r.x * (halfW + w2), -35, p.z + r.z * (halfW + w2))
      rhUv.push(i * 0.22, 0, i * 0.22, 1.2, i * 0.22, 2.4)
      if (i < SAMPLES) {
        const a = i * 3, b = a + 3
        rhIdx.push(a, a + 1, b, a + 1, b + 1, b)
        rhIdx.push(a + 1, a + 2, b + 1, a + 2, b + 2, b + 1)
      }
    }
    // 右側山坡在橫向距離 lat（自中心線）處的地面高度；超出坡頂回傳 null
    // 阿爾卑斯：坡面改成圓弧剖面＋起伏；f 0..1 為坡腳到坡頂，1..2 為背坡
    const alpTrees = []
    const alpHillY = (i, f, x, z) => {
      const y0 = samplePts[i].y - 0.15, top = samplePts[i].y + rhH[i], e = smoothStep01(0.06, 0.5, f) * (1 - smoothStep01(1.5, 2, f)) * Math.min(1, rhW1[i] / 24) * Math.max(0, Math.min(1, rhH[i] / 8))
      const base = f <= 1 ? y0 + (top - y0) * f * (1.5 - 0.5 * f * f) : top + (-35 - top) * Math.pow(f - 1, 1.7)
      return base + e * (gnoise2(x * 0.038, z * 0.038) * 5.2 + gnoise2(x * 0.11 + 9, z * 0.11) * 1.9 + Math.abs(gnoise2(x * 0.24, z * 0.24)) * 0.9)
    }
    const ridgeYAt = (i, lat) => {
      const f = (lat - halfW - 0.8) / (rhW1[i] - 0.8)
      if (f < 0 || f > 0.92) return null
      if (trackId === 'alpine') return alpHillY(i, f, samplePts[i].x + sampleRights[i].x * lat, samplePts[i].z + sampleRights[i].z * lat)
      return samplePts[i].y - 0.15 + (rhH[i] + 0.15) * f
    }
    if (trackId === 'alpine') {
      const fs = [0, 0.07, 0.15, 0.24, 0.34, 0.45, 0.56, 0.67, 0.78, 0.89, 1, 1.08, 1.17, 1.28, 1.42, 1.6, 1.8, 2]
      rhPos.length = rhUv.length = rhIdx.length = 0
      for (let i = 0; i <= SAMPLES; i++) {
        const k = i % SAMPLES, p = samplePts[k], r = sampleRights[k], w1 = rhW1[k], w2 = Math.max(w1 + 0.8, Math.min(85, rhRoom[k]))
        fs.forEach((f, j) => {
          const lat = halfW + (f <= 1 ? 0.8 + (w1 - 0.8) * f : w1 + (w2 - w1) * (f - 1)), x = p.x + r.x * lat, z = p.z + r.z * lat
          rhPos.push(x, alpHillY(k, f, x, z), z)
          rhUv.push(i * 0.22, f)
          if (i < SAMPLES && j < fs.length - 1) { const a = i * fs.length + j, b = a + fs.length; rhIdx.push(a, a + 1, b, a + 1, b + 1, b) }
        })
      }
    }
    const rhGeo = new THREE.BufferGeometry()
    rhGeo.setAttribute('position', new THREE.Float32BufferAttribute(rhPos, 3))
    rhGeo.setAttribute('uv', new THREE.Float32BufferAttribute(rhUv, 2))
    rhGeo.setIndex(rhIdx)
    rhGeo.computeVertexNormals()
    const cliffPbr = getCliffRockPbr(trackId === 'alpine')
    if (trackId === 'alpine') {
      const mt = new Float32Array((rhPos.length / 3) * 2)
      for (let i = 0; i < mt.length; i += 2) mt[i] = 1
      rhGeo.setAttribute('aMt', new THREE.BufferAttribute(mt, 2))
    }
    trackGroup.add(new THREE.Mesh(
      rhGeo,
      trackId === 'alpine' ? applySurface(new THREE.MeshStandardMaterial({ roughness: 0.94, side: THREE.DoubleSide }), 'mountain', { scale: 5, tint: '#eaf1f7' }) : applySurface(new THREE.MeshStandardMaterial({
        map: theme.night ? null : cliffPbr.map,
        roughnessMap: theme.night ? null : cliffPbr.roughnessMap,
        bumpMap: theme.night ? null : cliffPbr.bumpMap,
        bumpScale: 0.12,
        color: theme.night ? '#161b24' : '#ffffff',
        roughness: 0.95,
        side: THREE.DoubleSide,
      }), 'stone', {
        scale: 0.6,
        tint: { macau: '#4a5a2a', sunset: '#6d6a38', tokyo: '#161b24', alpine: '#eef5fa' }[trackId],
        cover: theme.night ? 0 : 1,
      })
    ))

    // 左側連續都市街區／沙灘岸線／高架橋下濱海走廊（徹底消除孤立水面建築）
    const isCoastalUrban = trackId === 'macau' || trackId === 'sunset' || trackId === 'tokyo'
    const lvPos = [], lvUv = [], lvIdx = []
    const lhPos = [], lhUv = [], lhIdx = []
    const swCopPos = [], swCopIdx = []
    const cityPos = [], cityUv = [], cityIdx = []
    const beachPos = [], beachShore = [], beachUv = [], beachIdx = []
    const seawallStonePbr = getStoneWallPbr()
    // 澳門外側海崖：多列網格＋地層色帶、岩階凸出、壁面植被與濕潤水線（取代單張拉伸的垂直牆）
    const CL_ROWS = 14
    const clPos = [], clUv = [], clCol = [], clIdx = []
    const cliffBulge = (i, j, dep) =>
      Math.max(
        0,
        3.2 * (1 - Math.exp(-dep / 26)) * (0.55 + 0.45 * Math.sin(i * 0.37 + j * 1.7)) +
          (j % 2 ? 1.4 : 0) * smoothStep01(6, 20, dep) +
          0.7 * Math.sin(i * 0.9 + j * 2.3) * smoothStep01(2, 10, dep)
      )

    for (let i = 0; i <= SAMPLES; i++) {
      const u = (i % SAMPLES) / SAMPLES
      const p = samplePts[i]
      const r = sampleRights[i]
      const outerOff = isCoastalUrban ? (halfW + 8.2) : (halfW + 6.2)
      lvPos.push(p.x - r.x * (halfW + 0.55), p.y - 0.06, p.z - r.z * (halfW + 0.55))
      lvPos.push(p.x - r.x * outerOff, p.y - 0.14, p.z - r.z * outerOff)
      lvUv.push(0, i * 0.45, 1, i * 0.45)

      if (isCoastalUrban) {
        if (isMacauVenue) {
          const top = p.y - 0.14
          const inSlab = u >= 0.13 && u <= 0.44
          for (let j = 0; j < CL_ROWS; j++) {
            const y = top + (-8 - top) * (j / (CL_ROWS - 1))
            const dep = top - y
            const off = outerOff + (inSlab ? 0.1 * (j / (CL_ROWS - 1)) : cliffBulge(i, j, dep))
            clPos.push(p.x - r.x * off, y, p.z - r.z * off)
            clUv.push(i * 0.13, dep * 0.06)
            const band = Math.floor(dep / 6 + hash2(i >> 3, j) * 0.6) % 3
            let cr = [0.88, 0.84, 0.76][band], cg = [0.84, 0.82, 0.74][band], cb = [0.76, 0.8, 0.72][band]
            if (j % 2 === 1 && dep > 2 && y > 0 && hash2(i >> 1, j + 40) > 0.5) { cr = 0.5; cg = 0.78; cb = 0.38 }
            if (y < -1) { cr = 0.5; cg = 0.56; cb = 0.6 }
            clCol.push(cr, cg, cb)
          }
        } else {
          lhPos.push(p.x - r.x * outerOff, p.y - 0.14, p.z - r.z * outerOff)
          lhPos.push(p.x - r.x * (outerOff + 0.45), -8.0, p.z - r.z * (outerOff + 0.45))
          lhUv.push(0, i * 0.25, 1, i * 0.25)
        }

        swCopPos.push(p.x - r.x * (outerOff - 0.45), p.y + 0.22, p.z - r.z * (outerOff - 0.45))
        swCopPos.push(p.x - r.x * (outerOff + 0.25), p.y + 0.22, p.z - r.z * (outerOff + 0.25))
        swCopPos.push(p.x - r.x * (outerOff + 0.25), p.y - 0.18, p.z - r.z * (outerOff + 0.25))

        if (trackId === 'sunset') {
          // 夕陽海岸左側：連續 FBM 金黃沙灘＋碎浪淺灘，絕不擋住海平線夕陽
          const bWave = Math.sin(i * 0.23) * 2.5
          beachPos.push(p.x - r.x * (outerOff + 0.3), p.y - 0.55, p.z - r.z * (outerOff + 0.3))
          beachPos.push(p.x - r.x * (outerOff + 19 + bWave), -1.85, p.z - r.z * (outerOff + 19 + bWave))
          beachPos.push(p.x - r.x * (outerOff + 36 + bWave), -4.2, p.z - r.z * (outerOff + 36 + bWave))
          beachUv.push(0, i * 0.22, 0.5, i * 0.22, 1, i * 0.22)
          beachShore.push(22.3 + bWave, 3.6, -13.4)
        }
        if (trackId === 'macau') {
          // 澳門東望洋左側市區段 (u=0.14..0.44)：連續都市街區柏油與人行道平台
          const inLeftCity = (u >= 0.13 && u <= 0.44) ? 1.0 : 0.0
          const cY = inLeftCity > 0.5 ? (p.y - 0.16 - slabDrop(u)) : -12.0
          cityPos.push(p.x - r.x * (outerOff + 0.2), cY, p.z - r.z * (outerOff + 0.2))
          cityPos.push(p.x - r.x * (halfW + 84), cY - 0.2, p.z - r.z * (halfW + 84))
          cityPos.push(p.x - r.x * (halfW + 86), -12.0, p.z - r.z * (halfW + 86))
          cityUv.push(0, i * 0.2, 1, i * 0.2, 1.2, i * 0.2)
        } else if (trackId === 'sunset') {
          // 夕陽海岸右側：連續地中海濱海度假大街露台
          cityPos.push(p.x + r.x * (halfW + 0.6), p.y - 0.12, p.z + r.z * (halfW + 0.6))
          cityPos.push(p.x + r.x * (halfW + 22), p.y - 0.3, p.z + r.z * (halfW + 22))
          cityPos.push(p.x + r.x * (halfW + 24), p.y - 4, p.z + r.z * (halfW + 24))
          cityUv.push(0, i * 0.2, 1, i * 0.2, 1.2, i * 0.2)
        } else if (trackId === 'tokyo') {
          // 東京灣右側芝浦港區連續填海街區島
          cityPos.push(p.x + r.x * (halfW + 14), 0.85, p.z + r.z * (halfW + 14))
          cityPos.push(p.x + r.x * (halfW + 24), 0.85, p.z + r.z * (halfW + 24))
          cityPos.push(p.x + r.x * (halfW + 26), -4.0, p.z + r.z * (halfW + 26))
          cityUv.push(0, i * 0.2, 1, i * 0.2, 1.2, i * 0.2)
        }
      } else {
        lhPos.push(p.x - r.x * outerOff, p.y - 0.25, p.z - r.z * outerOff)
        lhPos.push(p.x - r.x * (halfW + 34), p.y - 36, p.z - r.z * (halfW + 34))
        lhUv.push(0, i * 0.6, 3.0, i * 0.6)
      }
      if (i < SAMPLES) {
        const a = i * 2, b = a + 1, c = a + 2, d = a + 3
        lvIdx.push(a, c, b, b, c, d)
        lhIdx.push(a, c, b, b, c, d)
        if (isMacauVenue) {
          for (let j = 0; j < CL_ROWS - 1; j++) {
            const q0 = i * CL_ROWS + j, q1 = q0 + 1, q2 = q0 + CL_ROWS, q3 = q2 + 1
            clIdx.push(q0, q2, q1, q1, q2, q3)
          }
        }
        if (isCoastalUrban) {
          const sb = i * 3, sn = (i + 1) * 3
          swCopIdx.push(sb, sn, sb + 1, sb + 1, sn, sn + 1, sb + 1, sn + 1, sb + 2, sb + 2, sn + 1, sn + 2)
          if (trackId === 'sunset') {
            beachIdx.push(sb, sn, sb + 1, sb + 1, sn, sn + 1, sb + 1, sn + 1, sb + 2, sb + 2, sn + 1, sn + 2)
          }
          cityIdx.push(sb, sn, sb + 1, sb + 1, sn, sn + 1, sb + 1, sn + 1, sb + 2, sb + 2, sn + 1, sn + 2)
        }
      }
    }
    const lvGeo = new THREE.BufferGeometry()
    lvGeo.setAttribute('position', new THREE.Float32BufferAttribute(lvPos, 3))
    lvGeo.setAttribute('uv', new THREE.Float32BufferAttribute(lvUv, 2))
    lvGeo.setIndex(lvIdx)
    lvGeo.computeVertexNormals()
    trackGroup.add(new THREE.Mesh(
      lvGeo,
      applySurface(new THREE.MeshStandardMaterial({
        color: isCoastalUrban ? (theme.night ? '#1e2533' : (trackId === 'sunset' ? '#c8b698' : '#7b8088')) : '#c3ced6', // 雪地底色：節能檔沒有積雪層，不可用草綠
        roughness: 0.92,
        side: THREE.DoubleSide,
      }), 'stone', { tint: '#e8f0f5', cover: trackId === 'alpine' ? 1 : 0 })
    ))

    const lhGeo = new THREE.BufferGeometry()
    lhGeo.setAttribute('position', new THREE.Float32BufferAttribute(lhPos, 3))
    lhGeo.setAttribute('uv', new THREE.Float32BufferAttribute(lhUv, 2))
    lhGeo.setIndex(lhIdx)
    lhGeo.computeVertexNormals()
    if (!isMacauVenue) trackGroup.add(new THREE.Mesh(
      lhGeo,
      isCoastalUrban
        ? applySurface(new THREE.MeshStandardMaterial({
            map: seawallStonePbr.map,
            roughnessMap: seawallStonePbr.roughnessMap,
            bumpMap: seawallStonePbr.bumpMap,
            bumpScale: 0.08,
            color: theme.night ? '#475569' : '#d6d3cb',
            roughness: 0.92,
            side: THREE.DoubleSide,
          }), 'stone')
        : new THREE.MeshStandardMaterial({
            map: getDiamondSlopeTex(),
            color: '#ffffff',
            roughness: 0.9,
            side: THREE.DoubleSide,
          })
    ))
    if (isMacauVenue) {
      const clGeo = new THREE.BufferGeometry()
      clGeo.setAttribute('position', new THREE.Float32BufferAttribute(clPos, 3))
      clGeo.setAttribute('uv', new THREE.Float32BufferAttribute(clUv, 2))
      clGeo.setAttribute('color', new THREE.Float32BufferAttribute(clCol, 3))
      clGeo.setIndex(clIdx)
      clGeo.computeVertexNormals()
      trackGroup.add(new THREE.Mesh(
        clGeo,
        applySurface(new THREE.MeshStandardMaterial({
          map: seawallStonePbr.map,
          roughnessMap: seawallStonePbr.roughnessMap,
          bumpMap: seawallStonePbr.bumpMap,
          bumpScale: 0.08,
          vertexColors: true,
          roughness: 0.92,
          side: THREE.DoubleSide,
        }), 'stone')
      ))
      // 水線礫岩：沿海崖腳的碎石（低畫質略過）
      if (quality !== 'low') {
        const rocks = []
        for (let i = 0; i < SAMPLES; i += 2) {
          const u = i / SAMPLES
          if ((u >= 0.13 && u <= 0.44) || u < 0.05 || u > 0.95) continue
          const hv = hash2(i, 101), top = samplePts[i].y - 0.14
          rocks.push([i, hv, cliffBulge(i, CL_ROWS - 1, top + 8) + hv * 2.8 + 0.5])
        }
        const rockInst = new THREE.InstancedMesh(
          new THREE.DodecahedronGeometry(1, 0),
          new THREE.MeshStandardMaterial({ color: '#7d7a72', roughness: 0.95, flatShading: true }),
          rocks.length
        )
        const rd = new THREE.Object3D()
        rocks.forEach(([i, hv, lat], k) => {
          const p = samplePts[i], r = sampleRights[i]
          rd.position.set(p.x - r.x * (halfW + 8.2 + lat), -2.7 + hv * 1.3, p.z - r.z * (halfW + 8.2 + lat))
          rd.rotation.set(hv * 5, hv * 11, hv * 3)
          rd.scale.set(0.9 + hv * 1.6, 0.6 + hv * 1.0, 0.9 + ((hv * 7) % 1) * 1.4)
          rd.updateMatrix()
          rockInst.setMatrixAt(k, rd.matrix)
        })
        trackGroup.add(rockInst)
      }
    }
    if (isCoastalUrban) {
      const swCopGeo = new THREE.BufferGeometry()
      swCopGeo.setAttribute('position', new THREE.Float32BufferAttribute(swCopPos, 3))
      swCopGeo.setIndex(swCopIdx)
      swCopGeo.computeVertexNormals()
      trackGroup.add(new THREE.Mesh(
        swCopGeo,
        applySurface(new THREE.MeshStandardMaterial({ color: theme.night ? '#334155' : '#b4b6b4', roughness: 0.78, side: THREE.DoubleSide }), 'stone')
      ))

      const cityGeo = new THREE.BufferGeometry()
      cityGeo.setAttribute('position', new THREE.Float32BufferAttribute(cityPos, 3))
      cityGeo.setAttribute('uv', new THREE.Float32BufferAttribute(cityUv, 2))
      cityGeo.setIndex(cityIdx)
      cityGeo.computeVertexNormals()
      trackGroup.add(new THREE.Mesh(
        cityGeo,
        applySurface(new THREE.MeshStandardMaterial({
          color: isMacauVenue ? '#ffffff' : theme.night ? '#141a26' : (trackId === 'sunset' ? '#8c8376' : '#575d66'),
          map: isMacauVenue ? getMacauStreetTex() : null,
          roughness: 0.90,
          side: THREE.DoubleSide,
        }), 'stone')
      ))
      if (isMacauVenue) {
        // 人行道路緣（凸起 0.16 m）與小廣場（葡式碎石路鋪面），皆貼合台地隨縱坡與下沉
        const slabL = 75.6
        const latAt = (x) => halfW + 8.4 + x * slabL
        const slabYAt = (i, x) => samplePts[i].y - 0.16 - slabDrop(i / SAMPLES) - 0.2 * x
        const i0 = Math.ceil(0.14 * SAMPLES), i1 = Math.floor(0.43 * SAMPLES)
        const kP = [], kI = []
        for (let i = i0; i <= i1; i++) {
          const p = samplePts[i], r = sampleRights[i]
          for (const [x, dy] of [[0.13, 0], [0.13, 0.16], [0.17, 0.16], [0.17, 0]]) {
            kP.push(p.x - r.x * latAt(x), slabYAt(i, x) + dy, p.z - r.z * latAt(x))
          }
          if (i < i1) {
            const b = (i - i0) * 4, n = b + 4
            kI.push(b, n, b + 1, b + 1, n, n + 1, b + 1, n + 1, b + 2, b + 2, n + 1, n + 2, b + 2, n + 2, b + 3, b + 3, n + 2, n + 3)
          }
        }
        const kGeo = new THREE.BufferGeometry()
        kGeo.setAttribute('position', new THREE.Float32BufferAttribute(kP, 3))
        kGeo.setIndex(kI)
        kGeo.computeVertexNormals()
        trackGroup.add(new THREE.Mesh(kGeo, new THREE.MeshStandardMaterial({ color: '#c4c1b6', roughness: 0.85, side: THREE.DoubleSide })))
        const pP = [], pU = [], pI = []
        const pa = Math.ceil(0.366 * SAMPLES), pb = Math.floor(0.394 * SAMPLES)
        for (let i = pa; i <= pb; i++) {
          const p = samplePts[i], r = sampleRights[i]
          const v = (i - pa) / (pb - pa)
          for (const [x, ux] of [[0.4, 0], [0.78, 1]]) {
            pP.push(p.x - r.x * latAt(x), slabYAt(i, x) + 0.06, p.z - r.z * latAt(x))
            pU.push(ux, v)
          }
          if (i < pb) {
            const b = (i - pa) * 2
            pI.push(b, b + 2, b + 1, b + 1, b + 2, b + 3)
          }
        }
        const pGeo = new THREE.BufferGeometry()
        pGeo.setAttribute('position', new THREE.Float32BufferAttribute(pP, 3))
        pGeo.setAttribute('uv', new THREE.Float32BufferAttribute(pU, 2))
        pGeo.setIndex(pI)
        pGeo.computeVertexNormals()
        trackGroup.add(new THREE.Mesh(pGeo, new THREE.MeshStandardMaterial({ map: getMacauPlazaTex(), roughness: 0.8, side: THREE.DoubleSide })))
      }
      if (trackId === 'sunset') {
        const beachGeo = new THREE.BufferGeometry()
        beachGeo.setAttribute('position', new THREE.Float32BufferAttribute(beachPos, 3))
        beachGeo.setAttribute('uv', new THREE.Float32BufferAttribute(beachUv, 2))
        beachGeo.setAttribute('aShore', new THREE.Float32BufferAttribute(beachShore, 1))
        beachGeo.setIndex(beachIdx)
        beachGeo.computeVertexNormals()
        trackGroup.add(new THREE.Mesh(
          beachGeo,
          makeBeachMat(waterUniforms.uTime, getDetailNoiseTex())
        ))
      }
      if (trackId === 'tokyo') {
        // 東京灣首都高架橋混凝土箱樑與 T 型橋墩
        const pierInst = new THREE.InstancedMesh(
          new THREE.BoxGeometry(2.6, 18, 2.2),
          new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.86 }),
          48
        )
        const pDum = new THREE.Object3D()
        for (let k = 0; k < 48; k++) {
          const pu = k / 48
          const pp = curve.getPointAt(pu)
          const pt = curve.getTangentAt(pu).normalize()
          pDum.position.set(pp.x, pp.y - 9.2, pp.z)
          pDum.rotation.set(0, Math.atan2(pt.x, pt.z), 0)
          pDum.updateMatrix()
          pierInst.setMatrixAt(k, pDum.matrix)
        }
        trackGroup.add(pierInst)
      }
    }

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
      const plinth = new THREE.Mesh(pGeo, applySurface(new THREE.MeshStandardMaterial({ color: '#cac5b8', roughness: 0.85, side: THREE.DoubleSide }), 'stone'))
      plinth.receiveShadow = true
      trackGroup.add(plinth)

      const bGeo = new THREE.BufferGeometry()
      bGeo.setAttribute('position', new THREE.Float32BufferAttribute(bPos, 3))
      bGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bUv, 2))
      bGeo.setIndex(bIdx)
      bGeo.computeVertexNormals()
      const armcoPbr = getArmcoPbr(theme.barrierType)
      const barrierMatOpts = {
        map: armcoPbr.map,
        roughnessMap: armcoPbr.roughnessMap,
        bumpMap: armcoPbr.bumpMap,
        bumpScale: 0.045,
        roughness: 0.85,
        metalness: 0.34,
        side: THREE.DoubleSide,
      }
      if (armcoPbr.emissiveMap) {
        barrierMatOpts.emissiveMap = armcoPbr.emissiveMap
        barrierMatOpts.emissive = new THREE.Color('#ffffff')
        barrierMatOpts.emissiveIntensity = 3.6
      }
      const barrier = new THREE.Mesh(bGeo, applySurface(new THREE.MeshStandardMaterial(barrierMatOpts), 'metal', { tint: { macau: '#6f6753', sunset: '#b59468', tokyo: '#10151f', alpine: '#e8f0f5' }[trackId], cover: trackId === 'tokyo' ? 0.3 : 0.8 }))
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
      const wStart = Math.floor(SAMPLES * 0.14)
      const wEnd = Math.floor(SAMPLES * 0.90)
      const wPos = [], wUv = [], wIdx = []
      const cPos = [], cIdx = []
      const wallOff = halfW + 0.85
      const wallH0 = 6.4
      // 澳門擋土牆分段：高石牆／灰泥壁畫牆／低矮開口（看得到山城）／磁磚立面／贊助牆，高度與材質逐段變化
      const WSEC = 0.022
      const wSecTypes = []
      for (let k = 0, prev = -1; k < 48; k++) {
        let t = Math.floor(hash2(k, 17) * 5) % 5
        if (t === prev) t = (t + 2) % 5
        wSecTypes.push(t)
        prev = t
      }
      const WSEC_H = [6.4, 4.4, 2.4, 5.8, 3.6]
      const WSEC_COL = [[1.25, 1.2, 1.1], [1.7, 1.45, 1.05], [1.0, 1.02, 1.08], [1.6, 1.55, 1.45], [1.3, 1.12, 0.95]]
      const wSecIdx = (u) => Math.min(47, Math.floor(u / WSEC))
      const wSecH = (u) => {
        const fq = u / WSEC, k = Math.min(47, Math.floor(fq))
        const hp = WSEC_H[wSecTypes[Math.max(0, k - 1)]]
        return hp + (WSEC_H[wSecTypes[k]] - hp) * smoothStep01(0.04, 0.26, fq - k)
      }
      const wallHAt = (i) => {
        const u = i / SAMPLES
        return isMacauVenue ? Math.min(wSecH(u), wallH0 - 5.0 * openRight(u)) : wallH0 - 5.0 * openRight(u)
      }
      const wCol = []
      for (let i = wStart; i <= wEnd; i++) {
        const idx = i - wStart
        const p = samplePts[i]
        const r = sampleRights[i]
        const wallH = wallHAt(i)
        wPos.push(p.x + r.x * wallOff, p.y - 0.2, p.z + r.z * wallOff)
        wPos.push(p.x + r.x * wallOff, p.y + wallH, p.z + r.z * wallOff)
        wUv.push(idx * 0.14, 0, idx * 0.14, 1)
        if (isMacauVenue) {
          const k = wSecIdx(i / SAMPLES), fq = i / SAMPLES / WSEC - k
          const ca = WSEC_COL[wSecTypes[Math.max(0, k - 1)]], cb = WSEC_COL[wSecTypes[k]], w = smoothStep01(0.04, 0.26, fq)
          const cr = ca[0] + (cb[0] - ca[0]) * w, cg = ca[1] + (cb[1] - ca[1]) * w, cb2 = ca[2] + (cb[2] - ca[2]) * w
          wCol.push(cr, cg, cb2, cr, cg, cb2)
        }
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
      if (isMacauVenue) wGeo.setAttribute('color', new THREE.Float32BufferAttribute(wCol, 3))
      wGeo.computeVertexNormals()
      const stonePbr = getStoneWallPbr()
      const wallMesh = new THREE.Mesh(
        wGeo,
        applySurface(new THREE.MeshStandardMaterial({
          map: stonePbr.map,
          roughnessMap: stonePbr.roughnessMap,
          bumpMap: stonePbr.bumpMap,
          bumpScale: 0.09,
          roughness: 0.95,
          metalness: 0.0,
          vertexColors: isMacauVenue,
          side: THREE.DoubleSide,
        }), 'stone', { tint: trackId === 'alpine' ? '#e6eef4' : '#3d4a26', cover: 0.55 })
      )
      wallMesh.receiveShadow = true
      trackGroup.add(wallMesh)

      const cGeo = new THREE.BufferGeometry()
      cGeo.setAttribute('position', new THREE.Float32BufferAttribute(cPos, 3))
      cGeo.setIndex(cIdx)
      cGeo.computeVertexNormals()
      trackGroup.add(new THREE.Mesh(cGeo, applySurface(new THREE.MeshStandardMaterial({ color: '#b8b5ab', roughness: 0.82, side: THREE.DoubleSide }), 'stone')))

      // 垂直壁柱；澳門高牆段每 7 格加一支寬扶壁（韻律感）
      const pilList = []
      const pilStep = isMacauVenue ? 7 : 14
      for (let k = 0; wStart + k * pilStep <= wEnd; k++) {
        const i = wStart + k * pilStep
        const ty = isMacauVenue ? wSecTypes[wSecIdx(i / SAMPLES)] : 0
        const tall = ty === 0 || ty === 3
        if (isMacauVenue && !tall && k % 2) continue
        pilList.push([i, isMacauVenue && tall && k % 2 === 0])
      }
      const pilInst = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.55, wallH0 + 0.6, 0.55),
        applySurface(new THREE.MeshStandardMaterial({ color: '#9c9b93', roughness: 0.85 }), 'stone'),
        pilList.length
      )
      const pDummy = new THREE.Object3D()
      pilList.forEach(([i, wide], k) => {
        const p = samplePts[i]
        const r = sampleRights[i]
        const wh = wallHAt(i)
        const lat = wide ? wallOff + 0.05 : wallOff - 0.15
        pDummy.position.set(p.x + r.x * lat, p.y + wh * 0.5 - 0.1, p.z + r.z * lat)
        pDummy.rotation.set(0, Math.atan2(sampleTans[i].x, sampleTans[i].z), 0)
        pDummy.scale.set(wide ? 1.9 : 1, (wh + 0.3) / (wallH0 + 0.6), wide ? 2.4 : 1)
        pDummy.updateMatrix()
        pilInst.setMatrixAt(k, pDummy.matrix)
      })
      trackGroup.add(pilInst)

      if (isMacauVenue) {
        // 磁磚／拱龕／壁畫／贊助板立面：單一貼圖圖集（5 格）、單一 draw call；店名皆為虛構
        const panelTex = getMacauPanelTex()
        panelTex.wrapS = panelTex.wrapT = THREE.ClampToEdgeWrapping
        const qPos = [], qUv = [], qIdx = []
        for (let i = wStart; i + 2 <= wEnd; i += 2) {
          const ty = wSecTypes[wSecIdx(i / SAMPLES)]
          if (ty !== 1 && ty !== 3 && ty !== 4) continue
          const h0 = wallHAt(i), h1 = wallHAt(i + 2)
          if (Math.min(h0, h1) < 2.7) continue
          // 壁畫／磁磚不連續鋪滿：每三格留兩格空白石牆
          if (ty !== 4 && (i / 2) % 3 === 2) continue
          const cell = ty === 1 ? 2 : ty === 3 ? ((i / 2) % 3 === 1 ? 1 : 0) : 3 + (Math.floor(i / 4) % 2)
          const base = qPos.length / 3
          for (let c = 0; c < 3; c++) {
            const p = samplePts[i + c], r = sampleRights[i + c], hh = c === 2 ? h1 : c === 0 ? h0 : wallHAt(i + 1)
            const y0 = ty === 4 ? 0.8 : 0.4, y1 = ty === 4 ? Math.min(hh - 0.3, 2.9) : hh - 0.25
            const lat = wallOff - 0.07
            qPos.push(p.x + r.x * lat, p.y + y0, p.z + r.z * lat, p.x + r.x * lat, p.y + y1, p.z + r.z * lat)
            const ux = (cell + 1 - c / 2) / 5
            qUv.push(ux, y0 / 6, ux, y1 / 6)
          }
          for (let c = 0; c < 2; c++) {
            const a = base + c * 2, b = a + 1, c2 = a + 2, d = a + 3
            qIdx.push(a, c2, b, b, c2, d)
          }
        }
        if (qIdx.length) {
          const qGeo = new THREE.BufferGeometry()
          qGeo.setAttribute('position', new THREE.Float32BufferAttribute(qPos, 3))
          qGeo.setAttribute('uv', new THREE.Float32BufferAttribute(qUv, 2))
          qGeo.setIndex(qIdx)
          qGeo.computeVertexNormals()
          trackGroup.add(new THREE.Mesh(qGeo, new THREE.MeshStandardMaterial({ map: panelTex, roughness: 0.78, side: THREE.DoubleSide })))
        }
        // 牆頭九重葛：許多小葉卡（沿用樹冠葉叢著色器），洋紅與綠混色、不規則間距、高度 ≤1.2 m、只在牆高 ≥2.4 m 處
        if (quality !== 'low') {
          const bgTex = makeCanvasTex('macau_bougain_v1', 256, 256, (g, w, h) => {
            g.clearRect(0, 0, w, h)
            const greens = ['#2c5a2a', '#3a6b30', '#4a7d38']
            const pinks = ['#cf5b97', '#dc78ac', '#b8488a', '#e690bb']
            for (let k = 0; k < 46; k++) {
              const a = hash2(k, 5.1) * 6.28, r = 20 + hash2(k, 6.3) * 92
              const x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r * 0.8
              g.fillStyle = greens[k % 3]
              g.beginPath(); g.ellipse(x, y, 17, 9, a, 0, 7); g.fill()
            }
            for (let k = 0; k < 70; k++) {
              const a = hash2(k, 8.7) * 6.28, r = 10 + Math.pow(hash2(k, 9.9), 0.8) * 108
              const x = 128 + Math.cos(a) * r, y = 128 + Math.sin(a) * r * 0.85
              g.fillStyle = pinks[k % 4]
              g.beginPath(); g.ellipse(x, y, 11, 8, a + 0.7, 0, 7); g.fill()
              g.fillStyle = 'rgba(255,230,240,0.5)'
              g.beginPath(); g.arc(x + 1, y, 2.2, 0, 7); g.fill()
            }
          })
          const vp = [], vu = [], vs = [], vc = [], vw = [], vi = []
          for (let k = 0; k < 14; k++) {
            const a = hash2(k, 21) * 6.28, rr = 0.1 + hash2(k, 22) * 0.38
            const cx = Math.cos(a) * rr * 1.5, cy = 0.1 + hash2(k, 23) * 0.62, cz = Math.sin(a) * rr * 0.45
            const nx = cx * 0.5, ny = 1, nz = cz
            const nl = Math.hypot(nx, ny, nz)
            appendLeafCard(vp, vu, vs, vc, vw, vi, cx, cy, cz, hash2(k, 24) * 6.28, (hash2(k, 25) - 0.5) * 1.2, 0.42 + hash2(k, 26) * 0.22, 0.42 + hash2(k, 27) * 0.2, nx / nl, ny / nl, nz / nl, 0.78 + hash2(k, 28) * 0.22, 0.3)
          }
          const bgGeo = new THREE.BufferGeometry()
          bgGeo.setAttribute('position', new THREE.Float32BufferAttribute(vp, 3))
          bgGeo.setAttribute('uv', new THREE.Float32BufferAttribute(vu, 2))
          bgGeo.setAttribute('aSmoothN', new THREE.Float32BufferAttribute(vs, 3))
          bgGeo.setAttribute('aLeafCol', new THREE.Float32BufferAttribute(vc, 3))
          bgGeo.setAttribute('aWind', new THREE.Float32BufferAttribute(vw, 1))
          bgGeo.setIndex(vi)
          const vegList = []
          for (let i = wStart; i <= wEnd; i += 1) {
            const hh = wallHAt(i)
            if (hh < 2.4 || hash2(i, 91) < 0.4) continue
            vegList.push([i, hh, hash2(i, 92) < 0.35, hash2(i, 93)])
          }
          const vegInst = new THREE.InstancedMesh(bgGeo, createFoliageShaderMat(bgTex, theme, skySunDir, false), vegList.length)
          vegList.forEach(([i, hh, hang, hv], k) => {
            const p = samplePts[i], r = sampleRights[i], sc = 1.1 + hv * 0.5
            const lat = wallOff - (hang ? 0.3 : 0.12) + (hv - 0.5) * 0.2
            pDummy.position.set(p.x + r.x * lat, p.y + hh + (hang ? -0.95 : 0.0), p.z + r.z * lat)
            pDummy.rotation.set(0, hv * 6.28, 0)
            pDummy.scale.set(sc * (hang ? 0.8 : 1.2), sc, sc)
            pDummy.updateMatrix()
            vegInst.setMatrixAt(k, pDummy.matrix)
          })
          vegInst.frustumCulled = false
          trackGroup.add(vegInst)
        }
      }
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

    // 沿起跑直線方向對齊 Pit 車庫（懸挑雨棚＋Pit 牆計時台）與階梯看台（樓梯走道＋護欄＋斜撐桁架）
    const straightGroup = new THREE.Group()
    const pS = curve.getPointAt(0.006)
    const tS = curve.getTangentAt(0.006).normalize()
    straightGroup.position.copy(pS)
    straightGroup.lookAt(pS.clone().add(tS))

    buildPitComplex(straightGroup, halfW, theme)
    // 遠鏡頭可見的屋頂／背面：Pit 屋頂板＋空調機組、看台與 Pit 下方的實體地坪
    const py = createYard()
    const concrete = theme.night ? '#2b3446' : '#9aa0a6'
    const roofCol = theme.night ? '#3b4558' : '#b9bfc6'
    py.box([halfW + 8.4, -3.1, 18], [15.6, 6, 100], concrete, 0)
    py.box([-halfW - 9.4, -3.12, 18], [17.6, 6, 100], concrete, 0)
    // 看台背牆、出入口、各階端面封板
    py.box([halfW + 10.12, 3.35, 18], [0.3, 6.7, 86.6], roofCol, 0)
    for (let k = 0; k < 8; k++) {
      py.box([halfW + 10.3, 1.4, -18 + k * 10.3], [0.12, 2.8, 2.6], '#1f2937', 0)
      py.box([halfW + 10.3, 5.0, -18 + k * 10.3], [0.12, 1.5, 7.4], k % 2 ? '#dc2626' : '#1d4ed8', 0)
    }
    // 階梯看台結構：10 排混凝土踏階（淺色止滑邊）＋走道階梯與扶手；座椅與觀眾於第 12 節以實體擺放
    const ST = { rows: 10, dep: 0.8, rise: 0.5, y0: 1.5, x0: halfW + 2.05, z0: -25, z1: 61, aisle: 14.33 }
    const stepCol = [theme.night ? '#3a4356' : '#a3a39d', theme.night ? '#353e50' : '#979892']
    for (let k = 0; k < ST.rows; k++) {
      const top = ST.y0 + k * ST.rise, cx = ST.x0 + (k + 0.5) * ST.dep
      py.box([cx, top * 0.5, 18], [ST.dep, top, 86], stepCol[k % 2], 0)
      py.box([ST.x0 + k * ST.dep + 0.04, top + 0.012, 18], [0.07, 0.03, 86], theme.night ? '#8d97a8' : '#d7d4c8', 0)
    }
    for (let a = 1; a < 6; a++) {
      const az = ST.z0 + a * ST.aisle
      for (let k = 0; k < ST.rows; k++) {
        const top = ST.y0 + k * ST.rise
        py.box([ST.x0 + (k + 0.75) * ST.dep, top + ST.rise * 0.25, az], [ST.dep * 0.5, ST.rise * 0.5, 1.1], '#7f838a', 0)
        py.box([ST.x0 + (k + 0.52) * ST.dep, top + ST.rise * 0.5 + 0.01, az], [0.06, 0.02, 1.1], '#e2b93b', 0)
      }
      const xa = ST.x0 + 0.5, xb = ST.x0 + (ST.rows - 0.5) * ST.dep, yb = ST.y0 + (ST.rows - 1) * ST.rise
      for (const dz of [-0.62, 0.62]) {
        py.rod([xa, ST.y0 + 0.95, az + dz], [xb, yb + 0.95, az + dz], 0.028, '#c3c9d1', 0.028, 5)
        for (let q = 0; q <= 4; q++) py.rod([xa + ((xb - xa) * q) / 4, ST.y0 + ((yb - ST.y0) * q) / 4, az + dz], [xa + ((xb - xa) * q) / 4, ST.y0 + ((yb - ST.y0) * q) / 4 + 0.95, az + dz], 0.025, '#c3c9d1', 0.025, 5)
      }
    }
    // 頂排後方屏風、棚下燈帶與檁條
    py.box([halfW + 10.16, 7.35, 18], [0.12, 1.5, 86], theme.night ? '#253047' : '#5d6b7c', 0)
    for (let k = 0; k < 9; k++) py.box([halfW + 5.8, 8.78, -20 + k * 9.5], [8.2, 0.16, 0.16], '#59636f', 0, [0, 0, -0.14])
    // 棚下投光燈：燈具本體＋發光面（照明以頂點光量模擬，不增加即時燈光）
    const standLamps = createYard()
    for (const lx of [2.2, 5.4, 8.6]) for (let k = 0; k < 14; k++) {
      const lz = -22 + k * 6.15, ly = 9.2 - (lx - 5.8) * 0.141 - 0.3
      py.box([halfW + lx, ly, lz], [0.5, 0.16, 1.5], '#3a4048', 0)
      standLamps.box([halfW + lx, ly - 0.1, lz], [0.36, 0.05, 1.3], '#ffffff', 0)
    }
    const standLampMesh = new THREE.Mesh(standLamps.finish(), new THREE.MeshStandardMaterial({ color: '#000', emissive: '#ffedd0', emissiveIntensity: theme.night ? 5.5 : 1.4 }))
    straightGroup.add(standLampMesh)
    const standShell = new THREE.Mesh(py.finish(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }))
    applySurface(standShell.material, 'stone', { scale: 0.8, tint: '#7a7a74', cover: 0, expo: 0.3 })
    setLampAttr(standShell.geometry, (x, y, z, nx, ny) => (x < halfW + 1 || x > halfW + 10.4 || y < 0.3 ? 0 : y > 8.4 ? 0.22 : 0.34 + 0.5 * Math.max(0, ny) + 0.4 * Math.max(0, -nx)))
    lampGlow(standShell.material, 'attr', theme.night ? 1 : 0.16)
    standShell.receiveShadow = true
    straightGroup.add(standShell)
    const standFascia = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 1.0, 86, 1, 1, 18),
      new THREE.MeshStandardMaterial({ map: getStandFasciaTex(trackId, theme), roughness: 0.6, emissive: '#ffffff', emissiveMap: getStandFasciaTex(trackId, theme), emissiveIntensity: theme.night ? 0.55 : 0.04 })
    )
    standFascia.position.set(halfW + 1.95, ST.y0 - 0.42, 18)
    straightGroup.add(standFascia)
    const standRail = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.05, 86, 1, 1, 18),
      new THREE.MeshStandardMaterial({ color: '#c3c9d1', metalness: 0.6, roughness: 0.35 })
    )
    standRail.position.set(halfW + 1.95, ST.y0 + 0.62, 18)
    straightGroup.add(standRail)
    const canopyMesh = new THREE.Mesh(
      new THREE.BoxGeometry(11.5, 0.35, 88, 1, 1, 18),
      new THREE.MeshStandardMaterial({ map: getStandRoofTex(), metalness: 0.15, roughness: 0.7 })
    )
    canopyMesh.position.set(halfW + 5.8, 9.2, 18)
    canopyMesh.rotation.z = -0.14
    straightGroup.add(canopyMesh)
    for (let pz = -20; pz <= 56; pz += 19) {
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 8.4, 8), pillarMat)
      col.position.set(halfW + 10.6, 4.2, pz)
      const truss = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.22, 0.24), pillarMat)
      truss.position.set(halfW + 5.8, 8.85, pz)
      truss.rotation.z = -0.14
      straightGroup.add(col, truss)
    }
    trackGroup.add(straightGroup)

    bendStraightGroup(straightGroup, curve, 0.006, worldLength)

    // 9c. 場地地形：賽道內側補成連續陸地（阿爾卑斯含外側山谷），讓遠鏡頭下的建築與樹木都落在地面上
    const rnd2 = (a, b) => {
      const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
      return v - Math.floor(v)
    }
    const isAlp = trackId === 'alpine'
    const TN = 120
    let tMinX = Infinity, tMaxX = -Infinity, tMinZ = Infinity, tMaxZ = -Infinity
    const tPts = []
    for (let i = 0; i < SAMPLES; i += 2) {
      const q = samplePts[i]
      tPts.push(q)
      tMinX = Math.min(tMinX, q.x); tMaxX = Math.max(tMaxX, q.x)
      tMinZ = Math.min(tMinZ, q.z); tMaxZ = Math.max(tMaxZ, q.z)
    }
    const tMargin = isAlp ? 250 : 30
    tMinX -= tMargin; tMaxX += tMargin; tMinZ -= tMargin; tMaxZ += tMargin
    const tW = tMaxX - tMinX, tH = tMaxZ - tMinZ
    const tCount = tPts.length
    const tpX = Float64Array.from(tPts, (q) => q.x)
    const tpY = Float64Array.from(tPts, (q) => q.y)
    const tpZ = Float64Array.from(tPts, (q) => q.z)
    // 掃描線：同一 z 的邊界交點只算一次，逐列掃格點時每格只剩幾次比較
    const rowCross = new Float64Array(tCount)
    let rowZ = NaN, rowN = 0
    const insideLoop = (x, z) => {
      if (z !== rowZ) {
        rowZ = z
        rowN = 0
        for (let i = 0, j = tCount - 1; i < tCount; j = i++) {
          if ((tpZ[i] > z) !== (tpZ[j] > z)) {
            rowCross[rowN++] = ((tpX[j] - tpX[i]) * (z - tpZ[i])) / (tpZ[j] - tpZ[i]) + tpX[i]
          }
        }
      }
      let c = false
      for (let i = 0; i < rowN; i++) if (x < rowCross[i]) c = !c
      return c
    }
    const tY = new Float32Array((TN + 1) * (TN + 1))
    const tD = new Float32Array((TN + 1) * (TN + 1))
    const tIn = new Uint8Array((TN + 1) * (TN + 1))
    let lakeX = 0, lakeZ = 0, lakeD = 0
    for (let gz = 0; gz <= TN; gz++) {
      for (let gx = 0; gx <= TN; gx++) {
        const x = tMinX + (gx / TN) * tW, z = tMinZ + (gz / TN) * tH
        const k = gz * (TN + 1) + gx
        scanTrackPoints(x, z, tpX, tpY, tpZ, halfW, trackScan)
        const { d2Min, ws, ys, cap } = trackScan
        const d = Math.sqrt(d2Min)
        const inside = insideLoop(x, z)
        let y = trackId === 'tokyo' ? 0.5 : ys / ws - 0.8
        if (isAlp) {
          const far = smoothStep01(halfW + 20, halfW + 90, d)
          y += far * (7 * Math.sin(x * 0.021 + 1.3) * Math.cos(z * 0.018) + 3 * Math.sin(x * 0.06 + z * 0.045))
          if (!inside) y += (-36.5 - y) * smoothStep01(60, 235, d)
        }
        y = Math.min(y, cap)
        if (!isAlp && !inside) y -= 2 + d * 2.5
        tY[k] = y; tD[k] = d; tIn[k] = inside ? 1 : 0
        if (inside && d > lakeD) { lakeD = d; lakeX = x; lakeZ = z }
      }
    }
    // 沿海場地內陸保留一座水塘／內港（地形下挖到海平面以下，自然露出水面）
    const lakeR = isAlp ? 0 : Math.min(62, lakeD * 0.42)
    const lakeEdge = (x, z) => {
      const a = Math.atan2(z - lakeZ, x - lakeX)
      return Math.hypot(x - lakeX, z - lakeZ) / (lakeR * (1 + 0.13 * Math.sin(a * 3 + 0.8) + 0.07 * Math.sin(a * 5)))
    }
    if (lakeR > 0) {
      for (let gz = 0; gz <= TN; gz++) {
        for (let gx = 0; gx <= TN; gx++) {
          const k = gz * (TN + 1) + gx
          if (!tIn[k]) continue
          const e = lakeEdge(tMinX + (gx / TN) * tW, tMinZ + (gz / TN) * tH)
          if (e < 1.35) tY[k] += (-7 - tY[k]) * (1 - smoothStep01(0.8, 1.35, e))
        }
      }
    }
    if (shoreTex) shoreTex.dispose()
    shoreTex = null
    if (waterUniforms) {
      // 離岸距離圖：外側取「離中心線距離 − 海堤／沙灘水線位移」，內側只有水塘為正值
      const wallOff = halfW + 8.65
      const shoreOffAt = (i) => {
        const u = (i % SAMPLES) / SAMPLES
        if (trackId === 'sunset') return halfW + 8.2 + 22.6 + Math.sin(i * 0.23) * 2.5
        if (trackId === 'macau' && u >= 0.13 && u <= 0.44) return halfW + 84.5
        return wallOff
      }
      // 起跑看台地坪比海堤更外凸，另以方盒距離計算（區域座標：+x 為賽道左側）
      const pS0 = curve.getPointAt(0.006)
      const tS0 = curve.getTangentAt(0.006).normalize()
      const tLen = Math.hypot(tS0.x, tS0.z) || 1
      const fwX = tS0.x / tLen, fwZ = tS0.z / tLen
      const plazaSd = (x, z) => {
        const dx = x - pS0.x, dz = z - pS0.z
        const ax = Math.abs(dx * fwZ - dz * fwX - (halfW + 8.4)) - 7.8
        const az = Math.abs(dx * fwX + dz * fwZ - 18) - 50
        return Math.hypot(Math.max(ax, 0), Math.max(az, 0)) + Math.min(Math.max(ax, az), 0)
      }
      const SN = 224
      const sMargin = halfW + 84.5 + 45
      const sx0 = tMinX + tMargin - sMargin, sz0 = tMinZ + tMargin - sMargin
      const sW = tW - tMargin * 2 + sMargin * 2, sH = tH - tMargin * 2 + sMargin * 2
      const shoreAt = (x, z) => {
        const bi = nearestTrackPoint(x, z, tpX, tpZ) * 2 // tp* 為 samplePts 每 2 點取 1
        let best = Infinity, off = wallOff
        for (let o = -4; o < 4; o++) {
          const i0 = (bi + o + SAMPLES) % SAMPLES
          const a = samplePts[i0], b = samplePts[(i0 + 1) % SAMPLES]
          const ex = b.x - a.x, ez = b.z - a.z
          const t = Math.max(0, Math.min(1, ((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez || 1)))
          const d = Math.hypot(a.x + ex * t - x, a.z + ez * t - z)
          if (d < best) { best = d; off = shoreOffAt(i0 + (t > 0.5 ? 1 : 0)) }
        }
        if (insideLoop(x, z)) {
          const lk = (1.15 - lakeEdge(x, z)) * lakeR
          return lk > -1.2 ? lk : -45 - best
        }
        return trackId === 'sunset' ? best - off : Math.min(best - off, plazaSd(x, z))
      }
      const sArr = new Uint16Array(SN * SN)
      for (let gz = 0; gz < SN; gz++) {
        for (let gx = 0; gx < SN; gx++) {
          sArr[gz * SN + gx] = THREE.DataUtils.toHalfFloat(
            shoreAt(sx0 + ((gx + 0.5) / SN) * sW, sz0 + ((gz + 0.5) / SN) * sH)
          )
        }
      }
      shoreTex = new THREE.DataTexture(sArr, SN, SN, THREE.RedFormat, THREE.HalfFloatType)
      shoreTex.magFilter = THREE.LinearFilter
      shoreTex.minFilter = THREE.LinearFilter
      shoreTex.needsUpdate = true
      waterUniforms.uShore.value = shoreTex
      waterUniforms.uShoreBox.value.set(sx0, sz0, sW, sH)
      waterUniforms.uLake.value.set(lakeX, lakeZ, Math.max(0.001, lakeR))

      // 拍岸水花：單一 draw call，軌跡全在著色器計算，起噴時刻對齊主浪波峰
      const PER = 44
      const spBase = [], spSeed = [], spNrm = []
      for (let i = 0; i < SAMPLES; i++) {
        const q = samplePts[i], r = sampleRights[i]
        const rl = Math.hypot(r.x, r.z) || 1
        const nx = -r.x / rl, nz = -r.z / rl
        const along = (q.x - pS0.x) * fwX + (q.z - pS0.z) * fwZ
        const nearStart = Math.hypot(q.x - pS0.x, q.z - pS0.z) < 90
        const off = trackId !== 'sunset' && nearStart && Math.abs(along - 18) < 50 ? halfW + 16.2 : shoreOffAt(i)
        const x = q.x + nx * (off + 0.5), z = q.z + nz * (off + 0.5)
        if (insideLoop(x, z) || Math.abs(shoreAt(x, z) - 0.5) > 1.2) continue
        for (let k = 0; k < PER; k++) {
          spBase.push(x, -2.2, z)
          spSeed.push(rnd2(i, 71), rnd2(i * PER + k, 72), rnd2(i * PER + k, 73))
          spNrm.push(nx, nz)
        }
      }
      const spGeo = new THREE.BufferGeometry()
      spGeo.setAttribute('position', new THREE.Float32BufferAttribute(spBase, 3))
      spGeo.setAttribute('aSeed', new THREE.Float32BufferAttribute(spSeed, 3))
      spGeo.setAttribute('aNrm', new THREE.Float32BufferAttribute(spNrm, 2))
      const spMat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uBeach: { value: trackId === 'sunset' ? 1 : 0 },
          uBudget: { value: qualityCfg.particleBudget },
          uScale: { value: 600 },
          uCol: { value: new THREE.Color(theme.night ? '#7f9fc4' : trackId === 'sunset' ? '#ffdcc2' : '#f2f9ff') },
          uFog: { value: new THREE.Color(theme.fogColor) },
        },
        vertexShader: [
          'attribute vec3 aSeed;',
          'attribute vec2 aNrm;',
          'uniform float uTime, uBeach, uBudget, uScale;',
          'varying float vA, vFog, vSeed, vAge;',
          '// 波峰線緩慢彎曲，避免規律的格狀交會',
          'vec2 bend(vec2 p) {',
          '  return p + vec2(7.5 * sin(p.y * 0.019 + 1.7 * sin(p.x * 0.007)) + 2.6 * sin(p.y * 0.061 + p.x * 0.023), 7.5 * sin(p.x * 0.017 + 2.1 + 1.4 * sin(p.y * 0.009)) + 2.6 * sin(p.x * 0.053 - p.y * 0.031));',
          '}',
          'float h1(float n) { return fract(sin(n) * 43758.5453); }',
          'void main() {',
          '  // 與海面第二道湧浪（波長 38、方向 0.62,0.78）同相位',
          '  vec2 dir = normalize(vec2(0.62, 0.78));',
          '  float k = 6.2831853 / 38.0;',
          '  float c = sqrt(9.81 * k);',
          '  float cyc = (c * uTime - k * dot(dir, bend(position.xz)) + 1.5708) / 6.2831853;',
          '  // 同一道浪在相鄰數公尺的岸段一起炸開，並非每道浪都夠大',
          '  float wave = floor(cyc);',
          '  float patchId = floor(dot(position.xz, vec2(-aNrm.y, aNrm.x)) / 14.0);',
          '  float power = h1(wave * 12.9 + patchId * 78.2);',
          '  float facing = 0.45 + 0.55 * max(0.0, dot(-aNrm, dir));',
          '  power = smoothstep(0.30, 1.0, power) * facing;',
          '  float age = fract(cyc) * 6.2831853 / c - aSeed.y * 0.25;',
          '  float life = clamp(age / 1.15, 0.0, 1.0);',
          '  float t = max(0.0, age);',
          '  float vy = (1.2 + 6.4 * aSeed.z * aSeed.z) * (0.55 + 0.55 * power) * mix(1.0, 0.42, uBeach);',
          '  vec3 p = position;',
          '  float side = (aSeed.y - 0.5) * 2.0;',
          '  p.xz += vec2(-aNrm.y, aNrm.x) * (side * (2.6 + 1.4 * t) + (fract(aSeed.z * 17.3) - 0.5) * 1.6);',
          '  p.xz += aNrm * ((0.3 + fract(aSeed.z * 31.7) * 2.2) * t + uBeach * 5.0 * aSeed.y);',
          '  p.y += vy * t - 4.9 * t * t;',
          '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
          '  float on = step(0.001, power) * step(0.0, age) * step(aSeed.y, uBudget);',
          '  vA = on * smoothstep(0.0, 0.10, life) * (1.0 - smoothstep(0.35, 1.0, life)) * (0.35 + 0.65 * power);',
          '  vSeed = aSeed.z; vAge = life;',
          '  float dist = length(mv.xyz);',
          '  vFog = 1.0 - exp(-pow(dist * 0.00105, 2.0));',
          '  // 太近的粒子淡出，避免整片白霧糊住鏡頭',
          '  vA *= smoothstep(2.0, 6.0, dist);',
          '  gl_Position = projectionMatrix * mv;',
          '  gl_PointSize = vA > 0.004 ? min(120.0, (0.42 + 0.85 * life + 0.42 * fract(aSeed.z * 53.1)) * uScale / max(0.5, -mv.z)) : 0.0;',
          '}',
        ].join('\n'),
        fragmentShader: [
          'uniform vec3 uCol, uFog;',
          'varying float vA, vFog, vSeed, vAge;',
          'float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
          'float vn(vec2 p) {',
          '  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
          '  return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y);',
          '}',
          'void main() {',
          '  if (vA < 0.004) discard;',
          '  vec2 q = gl_PointCoord - 0.5;',
          '  float r = length(q) * 2.0;',
          '  // 碎裂水滴：高頻噪聲切出顆粒，隨時間越散越稀',
          '  vec2 sq = vec2(q.x * 1.25, q.y * 0.8);',
          '  float n = vn(sq * 9.0 + vSeed * 37.0) * 0.45 + vn(sq * 24.0 + vSeed * 91.0) * 0.55;',
          '  float cut = mix(0.40, 0.66, vAge);',
          '  float body = smoothstep(cut, cut + 0.14, n + (0.5 - r) * 0.22) * (1.0 - smoothstep(0.55, 1.0, r));',
          '  float mist = (1.0 - smoothstep(0.1, 1.0, r)) * vn(q * 5.0 + vSeed * 13.0);',
          '  float a = (body * 0.72 + mist * 0.34) * vA;',
          '  if (a < 0.01) discard;',
          '  vec3 col = uCol * (0.80 + 0.28 * (0.5 - q.y) + 0.1 * n);',
          '  gl_FragColor = vec4(mix(col, uFog, vFog), a);',
          '}',
        ].join('\n'),
        transparent: true,
        depthWrite: false,
      })
      const spPoints = new THREE.Points(spGeo, spMat)
      spPoints.frustumCulled = false
      spPoints.onBeforeRender = (rend, sc, cam) => {
        // 點大小換算：世界公尺 → 像素
        spMat.uniforms.uScale.value = rend.getDrawingBufferSize(_spSize).y * 0.5 * cam.projectionMatrix.elements[5]
        spMat.uniforms.uBudget.value = qualityCfg.particleBudget
      }
      trackGroup.add(spPoints)
      foliageTimeUniforms.push(spMat.uniforms.uTime)

      if (openSpray) {
        const oMat = new THREE.ShaderMaterial({
          uniforms: {
            ...waterUniforms,
            uScale: spMat.uniforms.uScale,
            uCol: spMat.uniforms.uCol,
          },
          vertexShader: openSpray.vertexShader,
          fragmentShader: spMat.fragmentShader,
          transparent: true,
          depthWrite: false,
        })
        const oPoints = new THREE.Points(openSpray.geo, oMat)
        oPoints.frustumCulled = false
        oPoints.onBeforeRender = () => {
          openSpray.geo.setDrawRange(0, Math.floor(openSpray.count * qualityCfg.particleBudget))
        }
        trackGroup.add(oPoints)
      }
    }
    const terrainAt = (arr, x, z) => {
      const fx = Math.max(0, Math.min(TN - 0.001, ((x - tMinX) / tW) * TN))
      const fz = Math.max(0, Math.min(TN - 0.001, ((z - tMinZ) / tH) * TN))
      const ix = Math.floor(fx), iz = Math.floor(fz), ax = fx - ix, az = fz - iz
      const k = iz * (TN + 1) + ix
      return (arr[k] * (1 - ax) + arr[k + 1] * ax) * (1 - az) + (arr[k + TN + 1] * (1 - ax) + arr[k + TN + 2] * ax) * az
    }
    const groundY = (x, z) => terrainAt(tY, x, z)
    const footY = (x, z, hw) => Math.min(
      groundY(x, z), groundY(x - hw, z - hw), groundY(x + hw, z - hw), groundY(x - hw, z + hw), groundY(x + hw, z + hw)
    )
    let towerSpots = []

    // 10. 自訂 GLSL 2.5D 室內視差＋三平面微水泥建築群（連續街區接地、退縮量體、一樓騎樓與文字招牌）
    const dummy = new THREE.Object3D()
    const totalBldgs = trackId === 'alpine' ? 0 : 84
    if (totalBldgs > 0) {
      const bldgShaderMat = createBuildingShaderMaterial(theme, skySunDir)
      const towerGeos = getBuildingTowerGeos()
      const bldgPlacements = []
      const wallPal = (trackId === 'sunset'
        ? ['#f3dcc0', '#e8b08c', '#f5efe4', '#d98f74', '#b9cdc4', '#e6c987']
        : trackId === 'tokyo'
          ? ['#39414f', '#2c3646', '#4a4a55', '#544a48', '#2f424c', '#5a606c']
          : ['#d8c9a8', '#b9bdbe', '#c98f72', '#e6dfd0', '#8fa3a8', '#dcb98a', '#9a8f84']
      ).map((c) => new THREE.Color(c))
      const [minFl, maxFl] = trackId === 'sunset' ? [6, 19] : trackId === 'tokyo' ? [12, 34] : [8, 30]
      let prevStyle = -1, prevFacade = -1, prevCol = -1
      // 隨機挑選但不與前一棟相同，避免相鄰樓房長得一樣
      const pick = (n, h, prev) => {
        const v = Math.floor(h * n) % n
        return v === prev ? (v + 1) % n : v
      }
      // 建築碰撞保護：髮夾彎折返時「對岸半島」遠推建築可能落進另一段路面中央，
      // 放置後量測到中心線最小距離，違反者沿徑向繼續外推，仍無法騰清則捨棄
      const clearSamples = []
      for (let k = 0; k < 1024; k++) clearSamples.push(curve.getPointAt(k / 1024))
      const minCurveDist = (x, z) => {
        let m = Infinity
        for (let k = 0; k < clearSamples.length; k++) {
          const dx = clearSamples[k].x - x
          const dz = clearSamples[k].z - z
          const d = Math.sqrt(dx * dx + dz * dz)
          if (d < m) m = d
        }
        return m
      }
      // 地面高度模型（與上方地形網格同公式）；回傳 null 代表該處是海面或無地面
      const bldgLandY = (u, p, r, side, d) => {
        const off = d - halfW
        if (off < 0) return null
        if (side > 0) {
          const x = p.x + r.x * d, z = p.z + r.z * d
          if (!insideLoop(x, z) || (lakeR > 0 && lakeEdge(x, z) < 1.4)) return null
          const gy = groundY(x, z)
          return gy > -1.9 ? gy : null
        }
        if (trackId === 'macau' && u >= 0.14 && u <= 0.43 && off >= 8.5 && off <= 84) return p.y - 0.16 - slabDrop(u)
        return null
      }
      for (let i = 0; i < totalBldgs; i++) {
        const u = ((i + (hash2(i, 31) - 0.5) * 0.7) / totalBldgs + 0.03) % 1
        const p = curve.getPointAt(u)
        const tan = curve.getTangentAt(u).normalize()
        const r = new THREE.Vector3().crossVectors(tan, UP).normalize()
        // 夕陽海岸：海洋側 (side<0) 完全保留給夕陽與海浪，建築群集中右側陸地度假大道
        // 澳門／東京：依賽道區域配置在連續街區平台或遠岸半島上
        let side = (i % 3 === 0 ? 1 : -1)
        if (trackId === 'sunset') side = 1
        const floors = Math.round(minFl + (maxFl - minFl) * Math.pow(hash2(i, 37), 1.5))
        const styleId = pick(7, hash2(i, 41), prevStyle)
        const facade = pick(5, hash2(i, 43), prevFacade)
        const colId = pick(wallPal.length, hash2(i, 47), prevCol)
        const bw = 14 + hash2(i, 53) * 11
        const bd = 14 + hash2(i, 59) * 11
        const width = Math.max(bw, bd)
        // 先試偏好側，落在海面／懸空則換另一側；都不行就捨棄（不再有海上或浮空大樓）
        let placed = null
        for (const trySide of [side, -side]) {
          let dist = trySide < 0 ? (halfW + 22 + (i % 4) * 11.5) : (halfW + 20 + (i % 4) * 6)
          // 起跑區右側讓出維修道與車庫、東京斜張橋右側讓出索面
          const um = (u > 0.5 ? u - 1 : u) * worldLength
          if (trySide > 0 && um > -60 && um < 100) dist = Math.max(dist, halfW + 21 + width * 0.6)
          if (trySide > 0 && trackId === 'tokyo' && Math.abs(u - 0.365) * worldLength < 112) dist = Math.max(dist, halfW + 9 + width * 0.6)
          let bx = 0, bz = 0, ok = false
          for (let guard = 0; guard < 4; guard++) {
            if (guard === 0 && isMacauVenue && trySide > 0 && openRight(u) > 0.2) dist += 26
            bx = p.x + r.x * dist * trySide
            bz = p.z + r.z * dist * trySide
            if (minCurveDist(bx, bz) - width / 2 >= halfW + 5) { ok = true; break }
            dist += 10
          }
          if (!ok) continue
          // 小廣場（u 0.36–0.40）不蓋樓
          if (isMacauVenue && trySide < 0 && u > 0.355 && u < 0.405 && dist < halfW + 72) continue
          const yNear = bldgLandY(u, p, r, trySide, dist - width / 2)
          const yFar = bldgLandY(u, p, r, trySide, dist + width / 2)
          const yMid = bldgLandY(u, p, r, trySide, dist)
          if (yNear === null || yFar === null || yMid === null) continue
          // 基座取足跡最低點再下沉，斜坡上也不會露出懸空底面
          // 左側台地隨縱坡傾斜：取足跡前後端最低點，坡上不會懸空
          let yFoot = Infinity
          if (trySide > 0) yFoot = footY(bx, bz, width * 0.55)
          else if (isMacauVenue) {
            const hu = (width * 0.62) / worldLength
            for (const du of [-hu, hu]) yFoot = Math.min(yFoot, curve.getPointAt((u + du + 1) % 1).y - 0.16 - slabDrop((u + du + 1) % 1))
          }
          placed = { bx, bz, baseDeckY: Math.min(yNear, yFar, yMid, yFoot) - 0.5, side: trySide }
          break
        }
        if (!placed) continue
        const { bx, bz, baseDeckY, side: placedSide } = placed
        // 台地下沉段的左側樓房降為低矮街屋，讓路面高處看得到屋頂
        const floorsAt = placedSide < 0 && slabDrop(u) > 4 ? Math.min(floors, 4 + (i % 3)) : floors
        prevStyle = styleId
        prevFacade = facade
        prevCol = colId
        const rotY = Math.atan2(tan.x, tan.z)
        bldgPlacements.push({ bx, bz, rotY, width, bw, bd, floors: floorsAt, styleId, facade, colId, baseDeckY, side: placedSide, flip: hash2(i, 61) < 0.5 ? Math.PI : 0, seed: hash2(i, 67) })
      }

      towerSpots = bldgPlacements
      // 分組建立 7 種退縮剪影塔樓 InstancedMesh（附帶 aBldgStyle 屬性）
      const buckets = towerGeos.map(() => [])
      bldgPlacements.forEach((bp, idx) => buckets[bp.styleId].push({ ...bp, idx }))
      buckets.forEach((list, sIdx) => {
        if (list.length === 0) return
        const im = new THREE.InstancedMesh(towerGeos[sIdx], bldgShaderMat, list.length)
        const metaArr = new Float32Array(list.length * 4)
        const colArr = new Float32Array(list.length * 3)
        list.forEach((bp, k) => {
          const towerH = bp.floors * 3.25
          const podiumH = 6.2
          dummy.position.set(bp.bx, bp.baseDeckY + podiumH + towerH * 0.5, bp.bz)
          dummy.scale.set(bp.bw, towerH, bp.bd)
          dummy.rotation.set(0, bp.rotY + bp.flip, 0)
          dummy.updateMatrix()
          im.setMatrixAt(k, dummy.matrix)
          metaArr.set([bp.styleId, bp.seed, bp.facade, 0], k * 4)
          wallPal[bp.colId].toArray(colArr, k * 3)
        })
        im.geometry.setAttribute('aBldgStyle', new THREE.InstancedBufferAttribute(metaArr, 4))
        im.geometry.setAttribute('aBldgCol', new THREE.InstancedBufferAttribute(colArr, 3))
        trackGroup.add(im)
      })

      // 連續街區一樓商業騎樓基座 ＋ 屋頂女兒牆機電設備 ＋ 航空紅燈 ＋ 招牌燈箱
      const bldgCount = bldgPlacements.length
      const pyPod = createYard()
      pyPod.box([0, 0.08, 0], [1.08, 0.16, 1.08], theme.night ? '#283244' : '#737a84', 0.02)
      pyPod.box([0, 0.88, 0], [1.10, 0.12, 1.10], theme.night ? '#334155' : '#94a3b8', 0.02)
      for (const sx of [-0.46, -0.16, 0.16, 0.46]) {
        for (const sz of [-0.50, 0.50]) {
          pyPod.box([sx, 0.48, sz], [0.06, 0.82, 0.06], theme.night ? '#475569' : '#b8b2a6', 0)
        }
      }
      const podiumInst = new THREE.InstancedMesh(
        pyPod.finish(),
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.18 }),
        bldgCount
      )

      const shopTex = getShopfrontTex(theme.night, trackId)
      const shopInst = new THREE.InstancedMesh(
        new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
        new THREE.MeshStandardMaterial({ map: shopTex, roughness: 0.55, metalness: 0.05, emissive: '#ffffff', emissiveMap: shopTex, emissiveIntensity: theme.night ? 0.75 : 0.06 }),
        bldgCount
      )
      const ry = createYard()
      const roofDark = theme.night ? '#1e293b' : '#475569'
      const roofLight = theme.night ? '#334155' : '#94a3b8'
      ry.box([0, 0.55, -0.46], [1.02, 1.1, 0.08], roofDark, 0)
      ry.box([0, 0.55,  0.46], [1.02, 1.1, 0.08], roofDark, 0)
      ry.box([-0.46, 0.55, 0], [0.08, 1.1, 0.92], roofDark, 0)
      ry.box([ 0.46, 0.55, 0], [0.08, 1.1, 0.92], roofDark, 0)
      ry.box([-0.14, 1.85, -0.12], [0.42, 3.5, 0.38], roofDark, 0.02)
      ry.box([ 0.22, 1.15,  0.18], [0.24, 1.6, 0.22], roofLight, 0.01)
      ry.rod([-0.22, 0.6, 0.26], [-0.22, 2.35, 0.26], 0.09, '#cbd5e1', 0.09, 10)
      ry.rod([ 0.00, 0.6, 0.28], [ 0.00, 2.15, 0.28], 0.08, '#cbd5e1', 0.08, 10)
      ry.rod([-0.14, 3.6, -0.12], [-0.14, 9.2, -0.12], 0.018, '#e2e8f0', 0.006, 6)
      const roofMechInst = new THREE.InstancedMesh(
        ry.finish(),
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.45 }),
        bldgCount
      )
      const beaconInst = new THREE.InstancedMesh(
        new THREE.SphereGeometry(0.42, 8, 8),
        new THREE.MeshStandardMaterial({
          color: '#ef4444',
          emissive: '#ef4444',
          emissiveIntensity: (theme.night || trackId === 'sunset') ? 6.0 : 1.0,
        }),
        bldgCount
      )
      const signNames = trackId === 'tokyo' ? ['湾岸GP', '電気街', '珈琲館', '居酒屋'] : ['澳門大賽', '茶餐廳', '海景酒樓', '手信']
      const signCols = theme.night
        ? [['#0f172a', '#38bdf8'], ['#2a0f24', '#f472b6'], ['#1f1408', '#fbbf24'], ['#0d2018', '#4ade80']]
        : [['#991b1b', '#fef08a'], ['#14532d', '#fefce8'], ['#1e3a5f', '#f8fafc'], ['#b45309', '#fff7ed']]
      const signGeo = new THREE.BoxGeometry(0.42, 7.2, 1.85)
      const hasSigns = trackId === 'macau' || trackId === 'tokyo'
      const signLists = signNames.map(() => [])

      bldgPlacements.forEach((bp, i) => {
        const podiumH = 6.2
        const towerH = bp.floors * 3.25
        const towerTopY = bp.baseDeckY + podiumH + towerH
        dummy.position.set(bp.bx, bp.baseDeckY, bp.bz)
        dummy.scale.set(bp.bw + 1.4, podiumH, bp.bd + 1.4)
        dummy.rotation.set(0, bp.rotY, 0)
        dummy.updateMatrix()
        podiumInst.setMatrixAt(i, dummy.matrix)
        shopInst.setMatrixAt(i, dummy.matrix)

        const [rfY, rfW, rfD, rfX, rfZ] = BLDG_ROOFS[bp.styleId]
        const mechH = 0.7 + bp.seed * 0.6
        const roofY = towerTopY - (0.5 - rfY) * towerH
        const ry2 = bp.rotY + bp.flip
        const cosF = Math.cos(ry2), sinF = Math.sin(ry2)
        const atRoof = (lx, y, lz) => dummy.position.set(bp.bx + lx * cosF + lz * sinF, y, bp.bz - lx * sinF + lz * cosF)
        atRoof(rfX * bp.bw, roofY, rfZ * bp.bd)
        dummy.rotation.set(0, ry2, 0)
        dummy.scale.set(bp.bw * rfW * 0.98, mechH, bp.bd * rfD * 0.98)
        dummy.updateMatrix()
        roofMechInst.setMatrixAt(i, dummy.matrix)

        // 航空警示燈只裝在較高的樓
        atRoof((rfX - 0.14 * rfW) * bp.bw, roofY + 9.3 * mechH, (rfZ - 0.12 * rfD) * bp.bd)
        dummy.scale.setScalar(bp.floors >= 16 ? 1 : 0.0001)
        dummy.updateMatrix()
        beaconInst.setMatrixAt(i, dummy.matrix)

        if (!hasSigns || hash2(i, 71) > 0.7) return
        // 招牌掛在面向賽道的立面，避開頂部退縮段
        const cosR = Math.cos(bp.rotY), sinR = Math.sin(bp.rotY)
        const sOff = bp.bw * 0.54 * bp.side
        const sAlong = (hash2(i, 73) - 0.5) * 0.4 * bp.bd
        dummy.position.set(bp.bx + sOff * cosR + sAlong * sinR, bp.baseDeckY + podiumH + 5.8, bp.bz - sOff * sinR + sAlong * cosR)
        dummy.rotation.set(0, bp.rotY, 0)
        dummy.scale.set(1, 1, 1)
        dummy.updateMatrix()
        signLists[Math.floor(hash2(i, 79) * signLists.length) % signLists.length].push(dummy.matrix.clone())
      })
      signLists.forEach((list, k) => {
        if (!list.length) return
        const signTex = getStreetSignTex(signNames[k], signCols[k][0], signCols[k][1])
        const signInst = new THREE.InstancedMesh(
          signGeo,
          new THREE.MeshStandardMaterial({
            map: signTex,
            emissiveMap: theme.night ? signTex : null,
            emissive: theme.night ? '#ffffff' : '#000000',
            emissiveIntensity: theme.night ? 2.4 : 0,
            roughness: 0.4,
          }),
          list.length
        )
        list.forEach((m, j) => signInst.setMatrixAt(j, m))
        trackGroup.add(signInst)
      })
      trackGroup.add(podiumInst, shopInst, roofMechInst, beaconInst)
    }

    alpTreeCells = []
    // 10b. 地形網格＋俯視彩繪貼圖（街廓、公園、水岸／雪原）與內陸低層街區、樹林
    {
      const CELL = 36
      const cx0 = Math.ceil(tMinX / CELL), cx1 = Math.floor(tMaxX / CELL)
      const cz0 = Math.ceil(tMinZ / CELL), cz1 = Math.floor(tMaxZ / CELL)
      const isPark = (i, j) => rnd2(i + 3, j + 7) < 0.26
      const pal = trackId === 'sunset'
        ? { base: '#b59a74', road: '#6f675f', line: '#d9cbb0', park: '#71793f', shore: '#e2c795', blot: ['#a88c66', '#c2a881', '#8f8a56'] }
        : trackId === 'tokyo'
          ? { base: '#2a3244', road: '#171c28', line: '#5b6a86', park: '#1c3a33', shore: '#4a566c', blot: ['#242c3d', '#313a4e', '#20293a'] }
          : isAlp
            ? { base: '#dfe8ee', blot: ['#cdd9e2', '#f3f7fa', '#b9c7cf', '#8d9c8c'] }
            : { base: '#8d9188', road: '#54595f', line: '#d5d8d3', park: '#577a41', shore: '#c9c2ac', blot: ['#80867c', '#999d93', '#6e8157'] }
      const TS = 1024
      const tc = document.createElement('canvas')
      tc.width = TS; tc.height = TS
      const g = tc.getContext('2d')
      const X = (x) => ((x - tMinX) / tW) * TS, Z = (z) => ((z - tMinZ) / tH) * TS
      const px = TS / tW, pz = TS / tH
      g.fillStyle = pal.base
      g.fillRect(0, 0, TS, TS)
      for (let i = 0; i < 900; i++) {
        g.globalAlpha = 0.10 + rnd2(i, 1) * 0.16
        g.fillStyle = pal.blot[i % pal.blot.length]
        g.beginPath()
        g.ellipse(rnd2(i, 2) * TS, rnd2(i, 3) * TS, 6 + rnd2(i, 4) * 34, 5 + rnd2(i, 5) * 22, rnd2(i, 6) * 3, 0, 7)
        g.fill()
      }
      g.globalAlpha = 1
      if (!isAlp) {
        for (let i = cx0 - 1; i <= cx1; i++) {
          for (let j = cz0 - 1; j <= cz1; j++) {
            if (!isPark(i, j)) continue
            g.fillStyle = pal.park
            g.fillRect(X(i * CELL), Z(j * CELL), CELL * px, CELL * pz)
          }
        }
        const lines = (col, w) => {
          g.fillStyle = col
          for (let i = cx0; i <= cx1; i++) g.fillRect(X(i * CELL) - (w * px) / 2, 0, w * px, TS)
          for (let j = cz0; j <= cz1; j++) g.fillRect(0, Z(j * CELL) - (w * pz) / 2, TS, w * pz)
        }
        lines(pal.line, 8.4)
        lines(pal.road, 6.6)
        // 水岸步道
        g.fillStyle = pal.shore
        g.beginPath()
        for (let a = 0; a <= 64; a++) {
          const th = (a / 64) * Math.PI * 2
          const rr = lakeR * (1 + 0.13 * Math.sin(th * 3 + 0.8) + 0.07 * Math.sin(th * 5)) * 1.36
          g.lineTo(X(lakeX + Math.cos(th) * rr), Z(lakeZ + Math.sin(th) * rr))
        }
        g.fill()
      }
      if (terrainTex) terrainTex.dispose()
      terrainTex = new THREE.CanvasTexture(tc)
      terrainTex.colorSpace = THREE.SRGBColorSpace
      terrainTex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())

      const tPos = [], tUv = [], tIdx = []
      for (let gz = 0; gz <= TN; gz++) {
        for (let gx = 0; gx <= TN; gx++) {
          tPos.push(tMinX + (gx / TN) * tW, tY[gz * (TN + 1) + gx], tMinZ + (gz / TN) * tH)
          tUv.push(gx / TN, 1 - gz / TN)
          if (gx < TN && gz < TN) {
            const a = gz * (TN + 1) + gx, b = a + 1, c = a + TN + 1, d = c + 1
            if (isAlp || tIn[a] || tIn[b] || tIn[c] || tIn[d]) tIdx.push(a, c, b, b, c, d)
          }
        }
      }
      const tGeo = new THREE.BufferGeometry()
      tGeo.setAttribute('position', new THREE.Float32BufferAttribute(tPos, 3))
      tGeo.setAttribute('uv', new THREE.Float32BufferAttribute(tUv, 2))
      tGeo.setIndex(tIdx)
      tGeo.computeVertexNormals()
      const terrainMesh = new THREE.Mesh(tGeo, applySurface(new THREE.MeshStandardMaterial({ map: terrainTex, roughness: 0.95 }), 'ground', { cover: isAlp ? 1 : 0 }))
      terrainMesh.receiveShadow = true
      trackGroup.add(terrainMesh)

      // 與賽道、山脊、高樓、水塘保持距離才可落點
      const spotFree = (x, z, rad) => {
        if (!isAlp && !insideLoop(x, z)) return false
        const d = terrainAt(tD, x, z)
        if (d < halfW + 26 + rad) return false
        if (!isAlp && lakeEdge(x, z) < 1.4 + rad / Math.max(1, lakeR)) return false
        if (trackId !== 'tokyo' && d < halfW + 54 + rad) {
          // 右側山脊地形在此範圍內高於地面
          let best = 0, bd = Infinity
          for (let i = 0; i < tPts.length; i++) {
            const q = (tPts[i].x - x) * (tPts[i].x - x) + (tPts[i].z - z) * (tPts[i].z - z)
            if (q < bd) { bd = q; best = i }
          }
          const bu = (best * 2) / SAMPLES
          if (isAlp ? insideLoop(x, z) : bu > 0.14 && bu < 0.9) return false
        }
        for (const t of towerSpots) {
          if (Math.hypot(t.bx - x, t.bz - z) < t.width * 0.75 + rad + 2) return false
        }
        return true
      }
      const houses = [], trees = []
      if (isAlp) {
        for (let i = 0; i < 1500 && trees.length < 420; i++) {
          const x = tMinX + rnd2(i, 11) * tW, z = tMinZ + rnd2(i, 12) * tH
          if (Math.sin(x * 0.017) + Math.cos(z * 0.021 + 1) + rnd2(i, 13) < 0.5) continue
          if (terrainAt(tD, x, z) < 190 && spotFree(x, z, 3)) trees.push([x, z, 0.9 + rnd2(i, 14) * 0.9])
        }
      } else {
        for (let i = cx0 - 1; i <= cx1; i++) {
          for (let j = cz0 - 1; j <= cz1; j++) {
            const park = isPark(i, j)
            for (let q = 0; q < (park ? 6 : 4); q++) {
              const sd = i * 17 + j * 53 + q * 5
              if (park) {
                const x = (i + 0.2 + rnd2(sd, 21) * 0.6) * CELL, z = (j + 0.2 + rnd2(sd, 22) * 0.6) * CELL
                if (spotFree(x, z, 2)) trees.push([x, z, 0.8 + rnd2(sd, 23) * 0.6])
                continue
              }
              const w = 9 + rnd2(sd, 24) * 2.6
              const x = (i + (q % 2 ? 0.70 : 0.30)) * CELL, z = (j + (q < 2 ? 0.30 : 0.70)) * CELL
              if (!spotFree(x, z, w * 0.6)) continue
              const h = trackId === 'sunset' ? 5 + rnd2(sd, 25) * 5 : 6 + rnd2(sd, 25) * 14
              houses.push({ x, z, w, h, c: rnd2(sd, 26) })
            }
          }
        }
      }
      if (trackId === 'macau') {
        // 外側填海街區平台（u 0.14–0.43）補上低層街屋
        for (let k = 0; k < 34; k++) {
          const u = 0.15 + (k / 34) * 0.27
          const q = curve.getPointAt(u)
          const r = new THREE.Vector3().crossVectors(curve.getTangentAt(u).normalize(), UP).normalize()
          for (const off of [58, 74]) {
            const x = q.x - r.x * (halfW + off), z = q.z - r.z * (halfW + off), w = 9.5
            if (Math.abs(u - 0.295) < 0.02 || insideLoop(x, z) || (u > 0.355 && u < 0.405 && off === 58)) continue
            if (towerSpots.some((t) => Math.hypot(t.bx - x, t.bz - z) < t.width * 0.75 + 8)) continue
            if (houses.some((o) => Math.hypot(o.x - x, o.z - z) < 14)) continue
            houses.push({ x, z, w, h: 6 + rnd2(k, off) * 12, c: rnd2(k, off + 1), y: q.y - 0.3 - slabDrop(u) })
          }
        }
      }
      const d3 = new THREE.Object3D()
      if (houses.length) {
        // 完整街屋立面：封檐線＋雙排窗（窗框/中梃/窗台/冷氣機）＋騎樓招牌＋雨棚＋店面與門
        const dark = trackId === 'tokyo'
        const sunset = trackId === 'sunset'
        const winTex = makeCanvasTex('lowrise_v2_' + trackId, 256, 256, (c, w, h) => {
          c.fillStyle = dark ? '#3a4358' : sunset ? '#e9d6b4' : '#f3efe6'
          c.fillRect(0, 0, w, h)
          // 頂部封檐線＋簷下陰影
          c.fillStyle = dark ? '#2b3346' : sunset ? '#c8a97e' : '#cfc9ba'
          c.fillRect(0, 0, w, 10)
          c.fillStyle = 'rgba(10,12,16,0.28)'
          c.fillRect(0, 10, w, 4)
          // 兩排上層窗：窗框深凹、玻璃、垂直中梃、窗台壓條、隨機冷氣外機
          for (const rowY of [34, 118]) {
            for (let a = 0; a < 4; a++) {
              const x = 16 + a * 56
              c.fillStyle = dark ? '#222a3c' : sunset ? '#b0926a' : '#b6b0a2'
              c.fillRect(x - 4, rowY - 5, 48, 60)
              const lit = dark && rnd2(a, rowY) < 0.5
              c.fillStyle = lit ? '#ffd98c' : dark ? '#141b2b' : '#5b6f82'
              c.fillRect(x, rowY, 40, 50)
              c.fillStyle = dark ? '#2c3548' : sunset ? '#c8ab80' : '#cfc9bb'
              c.fillRect(x + 18, rowY, 3, 50)
              c.fillStyle = dark ? '#1c2334' : sunset ? '#9c815c' : '#a49e90'
              c.fillRect(x - 6, rowY + 50, 54, 6)
              if (!dark && rnd2(a + 3, rowY) > 0.5) {
                c.fillStyle = '#98a1ab'
                c.fillRect(x + 26, rowY + 56, 18, 14)
                c.fillStyle = '#5d6670'
                c.fillRect(x + 28, rowY + 58, 5, 10)
              }
            }
          }
          // 騎樓招牌燈箱
          c.fillStyle = dark ? '#101826' : sunset ? '#8a5a3c' : '#5b4636'
          c.fillRect(0, 196, w, 22)
          c.fillStyle = dark ? '#7dd3fc' : sunset ? '#ffd166' : '#f8fafc'
          c.font = 'bold 15px system-ui,sans-serif'
          c.textAlign = 'center'
          c.textBaseline = 'middle'
          c.fillText(dark ? 'CAFE · 喫茶' : sunset ? 'SUNSET BAR' : 'BOUTIQUE', w * 0.5, 208)
          // 雨棚橫板
          c.fillStyle = dark ? '#273043' : sunset ? '#d9b98c' : '#ded8c9'
          c.fillRect(0, 218, w, 10)
          // 店面大玻璃（夜間隨機亮燈）
          c.fillStyle = dark ? (rnd2(9, 7) < 0.6 ? '#f5c877' : '#16202f') : '#68829a'
          c.fillRect(10, 228, 150, 28)
          c.fillStyle = 'rgba(255,255,255,0.16)'
          c.fillRect(10, 228, 150, 8)
          // 入口門扇＋門把
          c.fillStyle = dark ? '#0d1420' : '#7a5b40'
          c.fillRect(176, 224, 56, 32)
          c.fillStyle = dark ? '#2b3548' : '#9a7a58'
          c.fillRect(182, 228, 44, 24)
          c.fillStyle = '#d9dee5'
          c.fillRect(200, 238, 3, 6)
          // 兩端壁柱線
          c.fillStyle = dark ? '#333d52' : sunset ? '#cbb189' : '#d5cfc0'
          c.fillRect(0, 0, 5, h)
          c.fillRect(w - 5, 0, 5, h)
        })
        const side = new THREE.MeshStandardMaterial({
          map: winTex, roughness: 0.85,
          emissive: theme.night ? '#ffffff' : '#000000', emissiveMap: theme.night ? winTex : null, emissiveIntensity: 0.45,
        })
        const roof = new THREE.MeshStandardMaterial({ color: trackId === 'sunset' ? '#b5573a' : theme.night ? '#3c465a' : '#b4b0a6', roughness: 0.9 })
        const hInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), [side, side, roof, roof, side, side], houses.length)
        const capGeo = trackId === 'sunset' ? new THREE.ConeGeometry(0.78, 1, 4).rotateY(Math.PI / 4) : new THREE.BoxGeometry(0.34, 1, 0.42)
        const capInst = new THREE.InstancedMesh(capGeo, roof, houses.length)
        const tints = (trackId === 'sunset' ? ['#fff1dc', '#f4d9b5', '#f2c6a0', '#ffffff'] : theme.night ? ['#ffffff', '#b8c4dd', '#8f9cb8'] : ['#f6e3a8', '#e9c9c0', '#cfe0d4', '#ffffff', '#d6dae0']).map((c) => new THREE.Color(c))
        houses.forEach((o, k) => {
          const base = (o.y !== undefined ? o.y : footY(o.x, o.z, o.w * 0.5)) - 0.6
          const top = (o.y !== undefined ? o.y : groundY(o.x, o.z)) + o.h
          d3.rotation.set(0, 0, 0)
          d3.position.set(o.x, (base + top) / 2, o.z)
          const depth = o.w * (0.72 + 0.28 * ((o.c * 7.3) % 1))
          d3.scale.set(o.w, top - base, depth)
          d3.updateMatrix()
          hInst.setMatrixAt(k, d3.matrix)
          hInst.setColorAt(k, tints[Math.floor(o.c * tints.length)])
          const ch = trackId === 'sunset' ? 2.6 : 1.8
          d3.position.set(o.x, top + ch / 2 - 0.02, o.z)
          d3.scale.set(o.w, ch, depth)
          d3.updateMatrix()
          capInst.setMatrixAt(k, d3.matrix)
        })
        trackGroup.add(hInst, capInst)
      }
      if (isAlp) {
        for (const [x, z, sc] of trees) {
          const h = hash2Raw(x, z)
          alpTrees.push({ x, z, y: groundY(x, z) - 0.25, w: sc * (0.8 + h * 0.3), h: sc * (0.95 + h * 0.4) })
        }
      } else if (trees.length) {
        const ty = createYard()
        const leaf = theme.night ? '#1f4a3c' : trackId === 'sunset' ? '#5d6b32' : '#47702f'
        {
          ty.rod([0, -1, 0], [0, 2.4, 0], 0.28, '#5b4632', 0.2, 5)
          ty.rod([0, 1.9, 0], [0, 3.6, 0], 1.3, leaf, 2.4, 7)
          ty.rod([0, 3.6, 0], [0, 5.6, 0], 2.4, leaf, 0.9, 7)
        }
        const tInst = new THREE.InstancedMesh(ty.finish(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), trees.length)
        trees.forEach(([x, z, sc], k) => {
          d3.position.set(x, groundY(x, z) - 0.1, z)
          d3.rotation.set(0, k * 1.7, 0)
          d3.scale.setScalar(sc)
          d3.updateMatrix()
          tInst.setMatrixAt(k, d3.matrix)
        })
        trackGroup.add(tInst)
      }
    }

    // 11. 生態系分流 3D 樹木（澳門板根榕樹 / 夕陽羽葉椰林 / 阿爾卑斯雪松）＋ 樹穴花壇
    // 彎道小看台：每條賽道 4 座，位於左側草坪／步道，行道樹讓開
    const bleachers = []
    for (const c of def.corners) {
      if (bleachers.length >= 4) break
      const bu = c.u + 6 / worldLength
      if (bu < 0.1 || bu > 0.9 || (isMacauVenue && slabDrop(bu) > 3)) continue
      if (bleachers.every((b) => Math.abs(b - bu) * worldLength > 60)) bleachers.push(bu)
    }
    const avePositions = []
    for (let i = 0; i < 115; i++) {
      const u = (i / 115 + 0.09) % 1
      if (u < 0.09 || u > 0.94) continue
      if (bleachers.some((b) => Math.abs(b - u) * worldLength < 11.5)) continue
      // 高處外側（海／街區）留出視野：這幾段不種行道榕
      if (isMacauVenue && ((u > 0.322 && u < 0.37) || (u > 0.465 && u < 0.535) || (u > 0.6 && u < 0.705))) continue
      avePositions.push({ u, i })
    }

    let macauTreeKit = null
    if (theme.propType === 'tokyo') {
      const poleGeo = new THREE.CylinderGeometry(0.18, 0.24, 4.6, 6)
      const poleMat = new THREE.MeshStandardMaterial({ color: '#334155', roughness: 0.6 })
      const neonGeo = new THREE.BoxGeometry(2.6, 0.30, 0.30)
      const neonMat = new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        emissive: '#38bdf8',
        emissiveIntensity: 4.8,
        roughness: 0.2,
      })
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
      const treeGeos = getBiomeTreeGeos(theme.propType)
      const planterMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 })
      const barkMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 })
      const crownMat = createFoliageShaderMat(treeGeos.mapTex, theme, skySunDir, treeGeos.isPine)

      const planterInst = new THREE.InstancedMesh(treeGeos.planterGeo, planterMat, avePositions.length)
      const trunkInst = new THREE.InstancedMesh(treeGeos.trunkGeo, barkMat, avePositions.length)
      const aveCrownInst = new THREE.InstancedMesh(treeGeos.crownGeo, crownMat, avePositions.length)
      aveCrownInst.castShadow = true
      aveCrownInst.receiveShadow = true

      avePositions.forEach((tp, idx) => {
        const p = curve.getPointAt(tp.u)
        const r = new THREE.Vector3().crossVectors(curve.getTangentAt(tp.u).normalize(), UP).normalize()
        const off = -(halfW + 2.7 + (tp.i % 3) * 0.65)
        const tx = p.x + r.x * off
        const tz = p.z + r.z * off
        const sc = 0.96 + (tp.i % 3) * 0.14
        const rotY = tp.i * 1.15

        dummy.position.set(tx, p.y - 0.06, tz)
        dummy.scale.set(1, 1, 1)
        dummy.rotation.set(0, rotY, 0)
        dummy.updateMatrix()
        planterInst.setMatrixAt(idx, dummy.matrix)

        if (trackId === 'alpine') {
          const v = hash2(tp.i, 201), w = 0.86 + hash2(tp.i, 202) * 0.34
          const bk = -(1.1 + w * 0.9 + hash2(tp.i, 203) * 1.6) // 枝展約 2.7 m，往外退以免伸進護欄
          alpTrees.push({ x: tx + r.x * bk, y: p.y - 0.1, z: tz + r.z * bk, w, h: 0.82 + v * 0.62 })
          dummy.position.set(tx + r.x * bk, p.y - 0.06, tz + r.z * bk)
          dummy.updateMatrix()
          planterInst.setMatrixAt(idx, dummy.matrix)
        }
        dummy.scale.set(sc, sc, sc)
        dummy.updateMatrix()
        trunkInst.setMatrixAt(idx, dummy.matrix)
        aveCrownInst.setMatrixAt(idx, dummy.matrix)
      })
      if (trackId === 'alpine') trackGroup.add(planterInst)
      else trackGroup.add(planterInst, trunkInst, aveCrownInst)
      if (isMacauVenue) macauTreeKit = { treeGeos, barkMat, crownMat }

      // 澳門榕樹落葉發射點：以中心線點為錨（榕冠橫跨路面），葉子以橫向帶覆蓋整條路面＋兩側路肩
      if (trackId === 'macau') {
        leafEmitters = []
        avePositions.forEach((tp) => {
          const p = curve.getPointAt(tp.u)
          const r = new THREE.Vector3().crossVectors(curve.getTangentAt(tp.u).normalize(), UP).normalize()
          leafEmitters.push({
            cx: p.x,
            cz: p.z,
            rx: r.x,
            rz: r.z,
            span: (halfW + 2.2) * 2,
            topY: p.y + 5.0 + Math.random() * 2.8,
            gY: p.y + 0.1,
            sd: Math.random(),
          })
        })
      } else {
        leafEmitters = []
      }

      // 右側山坡森林（嚴格對齊 Section 4 山崖高度公式，且樹幹與樹冠同步種植於山坡）
      const ridgePts = []
      const ridgeCount = 130
      for (let i = 0; i < ridgeCount; i++) {
        const u = 0.14 + (i / ridgeCount) * 0.74
        const hillMask = trackId === 'alpine'
          ? smoothStep01(0.05, 0.11, u) * (1 - smoothStep01(0.90, 0.96, u))
          : smoothStep01(0.135, 0.21, u) * (1 - smoothStep01(0.85, 0.91, u)) * (1 - 0.95 * openRight(u))
        if (hillMask < 0.25) continue
        const p = curve.getPointAt(u)
        const r = new THREE.Vector3().crossVectors(curve.getTangentAt(u).normalize(), UP).normalize()
        const sIdx = Math.round(u * SAMPLES) % SAMPLES
        for (let tier = 0; tier < 2; tier++) {
          const dist = halfW + 4.2 + tier * 7.2 + (i % 3) * 1.1
          const groundY = ridgeYAt(sIdx, dist)
          if (groundY === null) continue
          ridgePts.push({
            x: p.x + r.x * dist,
            y: groundY - 0.35,
            z: p.z + r.z * dist,
            sc: 1.05 + ((i + tier) % 3) * 0.20,
            rotY: i * 0.9 + tier * 1.4,
          })
        }
      }
      if (trackId === 'alpine') {
        for (const rp of ridgePts) {
          const v = hash2Raw(rp.x, rp.z)
          alpTrees.push({ x: rp.x, y: rp.y, z: rp.z, w: 0.85 + v * 0.4, h: 0.85 + ((v * 7) % 1) * 0.65 })
        }
        // 坡面上成叢的散樹
        for (let i = 0; i < (quality === 'low' ? 350 : 900) && alpTrees.length < 1150; i++) {
          const s = Math.floor(hash2(i, 211) * SAMPLES), lat = halfW + 9 + hash2(i, 212) * 24, y = ridgeYAt(s, lat)
          if (y === null || rhH[s] < 6) continue
          const x = samplePts[s].x + sampleRights[s].x * lat, z = samplePts[s].z + sampleRights[s].z * lat
          if (gnoise2(x * 0.03, z * 0.03) < -0.05) continue
          alpTrees.push({ x, y: y - 0.35, z, w: 0.6 + hash2(i, 213) * 0.6, h: 0.6 + hash2(i, 214) * 0.8 })
        }
        // 山體：先建高度場，山麓樹林依同一份高度落點
        const mx = 160 * theme.worldScale, mz = -20 * theme.worldScale
        const massif = buildAlpineMassif(mx, mz, skySunDir, quality === 'low')
        const mtMat = applySurface(new THREE.MeshStandardMaterial({ roughness: 0.94 }), 'mountain', { scale: 1, tint: '#eaf1f7', cover: 1 })
        for (const g of massif.geos) trackGroup.add(new THREE.Mesh(g, mtMat))
        for (let i = 0, n = 0; i < 9000 && n < (quality === 'low' ? 700 : 2600); i++) {
          const a = hash2Raw(i, 221) * Math.PI * 2, rr = ALP.r0 + 18 + Math.pow(hash2Raw(i, 222), 1.5) * 330
          const x = mx + Math.cos(a) * rr, z = mz + Math.sin(a) * rr, y = massif.at(x, z)
          const tl = 70 + gnoise2(x * 0.01, z * 0.01) * 55
          if (y < -34 || y > tl || gnoise2(x * 0.016 + 3, z * 0.016) < -0.12 || Math.abs(massif.at(x + 5, z) - y) + Math.abs(massif.at(x, z + 5) - y) > 8.5) continue
          const v = hash2Raw(i, 223)
          alpTrees.push({ x, y: y - 0.8, z, w: 1 + v * 0.6, h: 1.1 + v * 0.8, far: true })
          n++
        }
        plantSpruces(alpTrees, treeGeos, crownMat, barkMat)
      } else if (ridgePts.length > 0) {
        const ridgeTrunkInst = new THREE.InstancedMesh(treeGeos.trunkGeo, barkMat, ridgePts.length)
        const ridgeCrownInst = new THREE.InstancedMesh(treeGeos.crownGeo, crownMat, ridgePts.length)
        ridgeCrownInst.castShadow = true
        ridgeCrownInst.receiveShadow = true
        ridgePts.forEach((rp, k) => {
          dummy.position.set(rp.x, rp.y, rp.z)
          dummy.scale.set(rp.sc, rp.sc, rp.sc)
          dummy.rotation.set(0, rp.rotY, 0)
          dummy.updateMatrix()
          ridgeTrunkInst.setMatrixAt(k, dummy.matrix)
          ridgeCrownInst.setMatrixAt(k, dummy.matrix)
        })
        trackGroup.add(ridgeTrunkInst, ridgeCrownInst)
      }
    }

    // 12. 座椅與觀眾：主看台、彎道小看台、沿線護欄後的人群（實體人形，含揮手與閃光燈）
    addSpectators({ trackId, theme, curve, worldLength, halfW, SAMPLES, stand: ST, bleachers, corners: def.corners, slope: trackId === 'sunset' ? ridgeYAt : null })

    // 澳門生活感：台地行道樹／停放車輛、彎道觀眾與旗手、隨風飄動的旗幟（皆為 InstancedMesh；低畫質略過）
    if (isMacauVenue && macauTreeKit && quality !== 'low') {
      const { treeGeos: tk, barkMat: tkBark, crownMat: tkCrown } = macauTreeKit
      const slabLat = (x) => halfW + 8.4 + x * 75.6
      const slabYAt = (i, x) => samplePts[i].y - 0.16 - slabDrop(i / SAMPLES) - 0.2 * x
      const ld = new THREE.Object3D()
      // 1) 台地行道樹（人行道）與廣場樹
      const trees = []
      for (let i = Math.ceil(0.14 * SAMPLES); i <= Math.floor(0.43 * SAMPLES); i += 4) trees.push([i, 0.15, 0.85 + hash2(i, 111) * 0.2])
      for (let i = Math.ceil(0.366 * SAMPLES); i <= Math.floor(0.394 * SAMPLES); i += 3) trees.push([i, 0.43, 0.8], [i, 0.75, 0.8])
      const tTrunk = new THREE.InstancedMesh(tk.trunkGeo, tkBark, trees.length)
      const tCrown = new THREE.InstancedMesh(tk.crownGeo, tkCrown, trees.length)
      trees.forEach(([i, x, sc], k) => {
        const p = samplePts[i], r = sampleRights[i]
        ld.position.set(p.x - r.x * slabLat(x), slabYAt(i, x) + (x < 0.2 ? 0.16 : 0.06), p.z - r.z * slabLat(x))
        ld.rotation.set(0, k * 1.9, 0)
        ld.scale.setScalar(sc)
        ld.updateMatrix()
        tTrunk.setMatrixAt(k, ld.matrix)
        tCrown.setMatrixAt(k, ld.matrix)
      })
      trackGroup.add(tTrunk, tCrown)
      // 2) 停放車輛（沿大道路邊，車頭順路向、隨坡度俯仰；顏色由 instanceColor 決定）
      const cy = createYard()
      cy.box([0, 0.55, 0], [1.85, 0.7, 4.3], '#ffffff', 0.15)
      cy.box([0, 1.15, -0.15], [1.6, 0.55, 2.3], '#1b2430', 0.15)
      for (const wx of [-0.9, 0.9]) for (const wz of [-1.4, 1.4]) cy.rod([wx - 0.08, 0.34, wz], [wx + 0.08, 0.34, wz], 0.34, '#111318', 0.34, 8)
      const cars = []
      for (let i = Math.ceil(0.14 * SAMPLES); i <= Math.floor(0.43 * SAMPLES); i += 2) if (hash2(i, 121) < 0.55) cars.push(i)
      const carInst = new THREE.InstancedMesh(cy.finish(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.35 }), cars.length)
      const carCols = ['#d94a3a', '#f2f2f0', '#2f5fa8', '#2b2f36', '#e0b83a', '#8e9aa6', '#3f8f5a'].map((c) => new THREE.Color(c))
      cars.forEach((i, k) => {
        const p = samplePts[i], r = sampleRights[i], t = sampleTans[i]
        ld.position.set(p.x - r.x * slabLat(0.095), slabYAt(i, 0.095) + 0.02, p.z - r.z * slabLat(0.095))
        ld.rotation.set(-Math.asin(Math.max(-0.5, Math.min(0.5, t.y))), Math.atan2(t.x, t.z) + (hash2(i, 122) < 0.5 ? 0 : Math.PI), 0, 'YXZ')
        ld.scale.set(1, 1, 1)
        ld.updateMatrix()
        carInst.setMatrixAt(k, ld.matrix)
        carInst.setColorAt(k, carCols[Math.floor(hash2(i, 123) * carCols.length)])
      })
      carInst.frustumCulled = false // 不分塊：整批 1 個 draw call
      trackGroup.add(carInst)
      // 3) 旗桿與頂點著色器飄動的旗幟
      const spots = [0.13, 0.29, 0.43, 0.71, 0.83]
      const flags = []
      spots.forEach((cu, si) => {
        for (let k = 0; k < 3; k++) flags.push([cu - 0.008 + k * 0.007 + hash2(k, si + 160) * 0.002, halfW + 3.4, si * 3 + k])
      })
      const py = createYard()
      py.rod([0, 0, 0], [0, 5.2, 0], 0.07, '#9aa3ad', 0.05, 6)
      const poleInst = new THREE.InstancedMesh(py.finish(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.5 }), flags.length)
      const flagT = { value: 0 }
      foliageTimeUniforms.push(flagT)
      const flagMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide })
      flagMat.onBeforeCompile = (sh) => {
        sh.uniforms.uFlagT = flagT
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nuniform float uFlagT;\nvarying float vFold;')
          .replace('#include <begin_vertex>', [
            'vec3 transformed = vec3(position);',
            'float fw = position.x / 1.2;',
            'float ph = uFlagT * 4.6 + position.x * 6.0 + position.y * 1.6 + instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23;',
            'transformed.z += sin(ph) * 0.2 * fw;',
            'transformed.y += sin(ph * 0.7 + 1.3) * 0.05 * fw;',
            'vFold = cos(ph) * fw;',
          ].join('\n'))
      }
      flagMat.onBeforeCompile = ((orig) => (sh) => {
        orig(sh)
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying float vFold;')
          .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 0.72 + 0.4 * (vFold * 0.5 + 0.5);')
      })(flagMat.onBeforeCompile)
      flagMat.customProgramCacheKey = () => 'macau-flag-v2'
      const flagInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.2, 0.75, 12, 3).translate(0.6, 0, 0), flagMat, flags.length)
      const fCols = ['#facc15', '#ef4444', '#22a35a', '#2563eb', '#ffffff'].map((c) => new THREE.Color(c))
      flags.forEach(([u, lat, k], idx) => {
        const p = curve.getPointAt((u + 1) % 1), t = curve.getTangentAt((u + 1) % 1).normalize()
        const r = new THREE.Vector3().crossVectors(t, UP).normalize()
        ld.position.set(p.x - r.x * lat, p.y - 0.1, p.z - r.z * lat)
        ld.rotation.set(0, 0, 0)
        ld.scale.set(1, 1, 1)
        ld.updateMatrix()
        poleInst.setMatrixAt(idx, ld.matrix)
        ld.position.y += 4.7
        ld.rotation.set(0, Math.atan2(-t.z, t.x), 0)
        ld.updateMatrix()
        flagInst.setMatrixAt(idx, ld.matrix)
        flagInst.setColorAt(idx, fCols[k % fCols.length])
      })
      trackGroup.add(poleInst, flagInst)
    }

    // 路燈（含懸臂）＋HDR 發光燈頭＋數位旗號板＋澳門彎道藍底路牌
    const lampCount = 28
    const lampPoleInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.08, 0.11, 7.0, 6),
      new THREE.MeshStandardMaterial({ color: '#4b5563', metalness: 0.6, roughness: 0.4 }),
      lampCount
    )
    const lampArmInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1.4, 0.08, 0.08),
      new THREE.MeshStandardMaterial({ color: '#4b5563', metalness: 0.6, roughness: 0.4 }),
      lampCount
    )
    const lampLit = theme.night || trackId === 'sunset'
    const lampHeadInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.95, 0.16, 0.38),
      new THREE.MeshStandardMaterial({
        color: lampLit ? '#fff7ed' : '#94a3b8',
        emissive: lampLit ? (theme.night ? '#7dd3fc' : '#fbbf24') : '#000000',
        emissiveIntensity: lampLit ? 6.5 : 0,
        roughness: 0.3,
      }),
      lampCount
    )
    for (let i = 0; i < lampCount; i++) {
      const u = (i / lampCount + 0.04) % 1
      const p = curve.getPointAt(u)
      const t = curve.getTangentAt(u).normalize()
      const r = new THREE.Vector3().crossVectors(t, UP).normalize()
      const yaw = Math.atan2(t.x, t.z)
      dummy.position.set(p.x - r.x * (halfW + 0.85), p.y + 3.5, p.z - r.z * (halfW + 0.85))
      dummy.scale.set(1, 1, 1)
      dummy.rotation.set(0, yaw, 0)
      dummy.updateMatrix()
      lampPoleInst.setMatrixAt(i, dummy.matrix)
      dummy.position.set(p.x - r.x * (halfW + 0.25), p.y + 6.96, p.z - r.z * (halfW + 0.25))
      dummy.rotation.set(0, yaw, 0)
      dummy.updateMatrix()
      lampArmInst.setMatrixAt(i, dummy.matrix)
      dummy.position.set(p.x - r.x * (halfW - 0.35), p.y + 6.90, p.z - r.z * (halfW - 0.35))
      dummy.rotation.set(0, yaw + Math.PI * 0.5, 0)
      dummy.updateMatrix()
      lampHeadInst.setMatrixAt(i, dummy.matrix)
    }
    trackGroup.add(lampPoleInst, lampArmInst, lampHeadInst)

    // 14 座接地鋼柱＋消光黑遮光罩數位旗號 LED 板（僅正面朝向來車方向發光，杜絕懸浮綠方塊）
    const marshalCount = 14
    const my = createYard()
    my.rod([0, 0, 0], [0, 2.35, 0], 0.045, '#334155', 0.045, 6)
    my.box([0, 2.55, 0], [0.80, 0.56, 0.14], '#0b0e14', 0.02)
    const marshalHousingInst = new THREE.InstancedMesh(
      my.finish(),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65, metalness: 0.45 }),
      marshalCount
    )
    const marshalLedInst = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.66, 0.42),
      new THREE.MeshStandardMaterial({ color: '#16a34a', emissive: '#22c55e', emissiveIntensity: 1.35 }),
      marshalCount
    )
    for (let i = 0; i < marshalCount; i++) {
      const u = (i / marshalCount + 0.06) % 1
      const p = curve.getPointAt(u)
      const t = curve.getTangentAt(u).normalize()
      const r = new THREE.Vector3().crossVectors(t, UP).normalize()
      const yaw = Math.atan2(t.x, t.z)
      const mx = p.x + r.x * (halfW + 0.72)
      const mz = p.z + r.z * (halfW + 0.72)
      dummy.position.set(mx, p.y, mz)
      dummy.rotation.set(0, yaw, 0)
      dummy.scale.set(1, 1, 1)
      dummy.updateMatrix()
      marshalHousingInst.setMatrixAt(i, dummy.matrix)

      dummy.position.set(mx - t.x * 0.08, p.y + 2.55, mz - t.z * 0.08)
      dummy.rotation.set(0, yaw + Math.PI, 0)
      dummy.updateMatrix()
      marshalLedInst.setMatrixAt(i, dummy.matrix)
    }
    trackGroup.add(marshalHousingInst, marshalLedInst)

    // 3 座賽段計時跨道龍門架 (u = 0.26, 0.52, 0.80)
    const secBanners = [
      { u: 0.26, text: 'SECTOR 2 // GUIA', accent: '#eab308' },
      { u: 0.52, text: 'APEX // MOTORSPORT', accent: '#38bdf8' },
      { u: 0.80, text: 'FINAL SECTOR', accent: '#ef4444' },
    ]
    for (const sb of secBanners) {
      const pB = curve.getPointAt(sb.u)
      const tB = curve.getTangentAt(sb.u).normalize()
      const sg = new THREE.Group()
      sg.position.copy(pB)
      sg.lookAt(pB.clone().add(new THREE.Vector3(tB.x, 0, tB.z)))
      const p1 = new THREE.Mesh(new THREE.BoxGeometry(0.55, 6.8, 0.55), pillarMat)
      p1.position.set(-halfW - 0.9, 3.4, 0)
      const p2 = p1.clone()
      p2.position.x = halfW + 0.9
      const bMesh = new THREE.Mesh(
        new THREE.BoxGeometry(roadW + 2.4, 1.45, 0.55),
        new THREE.MeshStandardMaterial({ map: getSectorBannerTex(sb.text, sb.accent), roughness: 0.4 })
      )
      bMesh.position.set(0, 6.0, 0)
      sg.add(p1, p2, bMesh)
      trackGroup.add(sg)
    }

    // 重煞彎道 150 / 100 / 50 公尺距離牌 + 3 層疊堆紅白賽車輪胎牆
    const tireCapMat = new THREE.MeshStandardMaterial({ color: '#14171d', roughness: 0.9 })
    const tireStackMats = [
      [new THREE.MeshStandardMaterial({ map: getTireStackTex(true), roughness: 0.85 }), tireCapMat, tireCapMat],
      [new THREE.MeshStandardMaterial({ map: getTireStackTex(false), roughness: 0.82 }), tireCapMat, tireCapMat],
    ]
    const tireStackGeo = new THREE.CylinderGeometry(0.38, 0.38, 1.05, 14)
    for (const c of def.corners) {
      if (c.sev >= 2) {
        for (const [du, txt] of [[0.045, '150'], [0.030, '100'], [0.015, '50']]) {
          const bu = (c.u - du + 1) % 1
          const p = curve.getPointAt(bu)
          const t = curve.getTangentAt(bu).normalize()
          const r = new THREE.Vector3().crossVectors(t, UP).normalize()
          const bg = new THREE.Group()
          bg.position.set(p.x - r.x * (halfW + 0.95), p.y + 1.45, p.z - r.z * (halfW + 0.95))
          bg.lookAt(bg.position.clone().add(new THREE.Vector3(t.x, 0, t.z)))
          const bm = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.72, 0.06), new THREE.MeshStandardMaterial({ map: getBrakeBoardTex(txt), roughness: 0.4 }))
          const bp = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.45, 6), pillarMat)
          bp.position.set(0, -0.72, 0)
          bg.add(bm, bp)
          trackGroup.add(bg)
        }
        // 外側輪胎牆
        for (let ti = 0; ti < 10; ti++) {
          const tu = (c.u - 0.012 + ti * 0.003 + 1) % 1
          const p = curve.getPointAt(tu)
          const r = new THREE.Vector3().crossVectors(curve.getTangentAt(tu).normalize(), UP).normalize()
          const tm = new THREE.Mesh(tireStackGeo, tireStackMats[ti % 2])
          tm.position.set(p.x - r.x * (halfW + 0.14), p.y + 0.52, p.z - r.z * (halfW + 0.14))
          trackGroup.add(tm)
        }
      }
    }

    // ── 賽道專屬英雄地標（Yard + 耦合 PBR 建構）──
    if (trackId === 'macau') {
      // 1) 新葡京風格金色蓮花地標塔（耦合金色玻璃帷幕 PBR）
      const pL = curve.getPointAt(0.295)
      const rL = new THREE.Vector3().crossVectors(curve.getTangentAt(0.295).normalize(), UP).normalize()
      const lx = pL.x - rL.x * (halfW + 34)
      const lz = pL.z - rL.z * (halfW + 34)
      const goldPbr = getGoldLotusPbr()
      const goldMat = new THREE.MeshStandardMaterial({
        map: goldPbr.map,
        roughnessMap: goldPbr.roughnessMap,
        bumpMap: goldPbr.bumpMap,
        bumpScale: 0.04,
        metalness: 0.76,
        roughness: 0.9,
      })
      const bronzeMat = new THREE.MeshStandardMaterial({ color: '#452b07', metalness: 0.65, roughness: 0.35 })
      const lotusGrp = new THREE.Group()
      lotusGrp.position.set(lx, def.elev ? pL.y - 0.16 - 27 : -12, lz)
      const baseBlock = new THREE.Mesh(makeRoundedBoxGeo(22, 34, 22, 0.8, 2), bronzeMat)
      baseBlock.position.set(0, 17, 0)
      lotusGrp.add(baseBlock)
      for (let k = 0; k < 8; k++) {
        const ang = (k / 8) * Math.PI * 2
        const petal = new THREE.Mesh(makeRoundedBoxGeo(8.5, 26, 2.8, 0.5, 2), goldMat)
        petal.position.set(Math.cos(ang) * 10, 34, Math.sin(ang) * 10)
        petal.rotation.set(0.22, ang, 0)
        lotusGrp.add(petal)
      }
      const lotusShaft = new THREE.Mesh(makeRoundedBoxGeo(16, 48, 16, 1.8, 2), goldMat)
      lotusShaft.position.set(0, 62, 0)
      lotusShaft.rotation.y = 0.4
      const lotusCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 1.4, 26, 8), goldMat)
      lotusCrown.position.set(0, 99, 0)
      lotusGrp.add(lotusShaft, lotusCrown)
      trackGroup.add(lotusGrp)

      // 2) 東望洋山頂白燈塔（u = 0.555 右側山脊）
      const pH = curve.getPointAt(0.555)
      const rH = new THREE.Vector3().crossVectors(curve.getTangentAt(0.555).normalize(), UP).normalize()
      const hx = pH.x + rH.x * (halfW + 18)
      const hz = pH.z + rH.z * (halfW + 18)
      const lhy = createYard()
      lhy.box([0, 2.5, 0], [8, 5, 10], '#f1f5f9', 0.2)
      lhy.rod([0, 4, 0], [0, 17, 0], 2.2, '#f8fafc', 1.7, 12)
      lhy.ring([0, 17.2, 0], 2.1, 0.28, '#dc2626', [Math.PI * 0.5, 0, 0])
      lhy.rod([0, 19.5, 0], [0, 21.5, 0], 1.3, '#b45309', 0.2, 10)
      const guiaMesh = new THREE.Mesh(
        lhy.finish(),
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.2 })
      )
      guiaMesh.position.set(hx, pH.y + 13, hz)
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.85, 10, 10),
        new THREE.MeshStandardMaterial({ color: '#fef08a', emissive: '#fde047', emissiveIntensity: 6.0 })
      )
      beacon.position.set(hx, pH.y + 31.3, hz)
      trackGroup.add(guiaMesh, beacon)
    } else if (trackId === 'tokyo') {
      // 斜張橋（u = 0.365）：H 形橋塔跨過路面，索面沿彎道逐根錨在橋面邊緣
      buildCableBridge(curve, worldLength, halfW, 0.365)
    } else if (trackId === 'sunset') {
      // 夕陽海岬燈塔（u = 0.38）
      const pC = curve.getPointAt(0.38)
      const rC = new THREE.Vector3().crossVectors(curve.getTangentAt(0.38).normalize(), UP).normalize()
      const cy = createYard()
      cy.rod([0, 0, 0], [0, 22, 0], 2.8, '#f8fafc', 1.9, 12)
      cy.rod([0, 9, 0], [0, 14, 0], 2.55, '#ea580c', 2.35, 12)
      cy.rod([0, 22, 0], [0, 25, 0], 1.6, '#1e293b', 0.3, 10)
      const coastLH = new THREE.Mesh(cy.finish(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }))
      coastLH.position.set(pC.x - rC.x * (halfW + 22), pC.y - 1, pC.z - rC.z * (halfW + 22))
      trackGroup.add(coastLH)
    } else if (trackId === 'alpine') {
      // 阿爾卑斯路肩花崗岩巨石群：切面位移出不規則稜角，頂面積雪
      const boulderGeo = new THREE.IcosahedronGeometry(1.0, 4)
      {
        const bp = boulderGeo.attributes.position
        for (let i = 0; i < bp.count; i++) {
          const x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i)
          let k = 1 + gnoise2(x * 1.3 + y * 0.9 + 4, z * 1.3 - y * 0.7) * 0.34 + gnoise2(x * 3.4 - y * 2 + 9, z * 3.4 + y * 2.6) * 0.11
          // 幾個平切面，像崩落的岩塊
          for (const [a, b, c, d] of [[0.5, 0.7, 0.5, 0.74], [-0.8, 0.3, 0.5, 0.78], [0.2, 0.4, -0.9, 0.76], [0.9, -0.1, -0.3, 0.8]]) { const q = x * a + y * b + z * c; if (q * k > d) k = d / q }
          bp.setXYZ(i, x * k, y * k, z * k)
        }
        boulderGeo.computeVertexNormals()
      }
      const boulderInst = new THREE.InstancedMesh(
        boulderGeo,
        applySurface(new THREE.MeshStandardMaterial({ color: '#767b82', roughness: 0.94 }), 'stone', { scale: 1.6, tint: '#edf3f8', cover: 1 }),
        36
      )
      for (let i = 0; i < 36; i++) {
        const u = (i / 36 + 0.07) % 1
        const p = curve.getPointAt(u)
        const r = new THREE.Vector3().crossVectors(curve.getTangentAt(u).normalize(), UP).normalize()
        const side = i % 2 === 0 ? -1 : 1
        const dist = halfW + 4.8 + (i % 4) * 1.4
        const rx = p.x + r.x * dist * side, rz = p.z + r.z * dist * side
        dummy.position.set(rx, side < 0 ? groundY(rx, rz) + 0.2 : p.y - 0.15, rz)
        dummy.scale.set(1.1 + (i % 3) * 0.45, 0.75 + (i % 2) * 0.35, 1.0 + (i % 3) * 0.3)
        dummy.rotation.set(i * 0.4, i * 1.1, i * 0.2)
        dummy.updateMatrix()
        boulderInst.setMatrixAt(i, dummy.matrix)
      }
      trackGroup.add(boulderInst)
      // 阿爾卑斯斜頂木屋群
      const cy = createYard()
      // 石砌基座、橫疊原木牆、出簷斜頂與厚雪、百葉窗、山牆陽台、煙囪
      cy.box([0, -1.7, 0], [8.9, 4.4, 11.4], '#7b7f84')
      for (let q = 0; q < 9; q++) cy.box([0, 0.68 + q * 0.34, 0], [8.5 + (q % 2) * 0.07, 0.31, 11 + (q % 2) * 0.07], ['#6b4226', '#5d3820', '#75492b'][q % 3])
      cy.box([0, 2.0, 0], [8.42, 3.1, 10.92], '#3a2415')
      for (let q = 0; q < 10; q++) { const y = 3.75 + q * 0.3; cy.box([0, y, 0], [2 * (6.75 - y) * 1.5, 0.27, 10.9], q % 2 ? '#5d3820' : '#6b4226') }
      for (const s of [-1, 1]) {
        cy.box([s * 2.95, 5.12, 0], [6.7, 0.2, 13.2], '#35281f', 0, [0, 0, -s * 0.52])
        cy.box([s * 2.86, 5.42, 0], [6.5, 0.42, 13.0], '#eef4f9', 0.16, [0, 0, -s * 0.52])
        for (let q = 0; q < 9; q++) cy.box([s * 4.95, 3.82, -5.9 + q * 1.47], [1.7, 0.15, 0.13], '#4a3020', 0, [0, 0, -s * 0.52])
        // 長邊窗戶：窗框、玻璃、十字櫺、百葉扇、窗台積雪
        for (const z of [-3.5, 0, 3.5]) {
          const lit = z === 0
          cy.box([s * 4.3, 2.1, z], [0.1, 1.32, 1.22], '#efe6d6')
          cy.box([s * 4.34, 2.1, z], [0.08, 1.12, 1.02], lit ? '#f0b765' : '#26323d')
          cy.box([s * 4.37, 2.1, z], [0.06, 1.12, 0.06], '#efe6d6')
          cy.box([s * 4.37, 2.2, z], [0.06, 0.06, 1.02], '#efe6d6')
          for (const e of [-1, 1]) cy.box([s * 4.34, 2.1, z + e * 0.92], [0.08, 1.32, 0.52], '#2f5a41')
          cy.box([s * 4.42, 1.4, z], [0.3, 0.1, 1.5], '#eef4f9')
        }
        // 山牆面：門窗與陽台
        cy.box([0, 1.6, s * 5.52], [1.15, 2.2, 0.1], '#3b2618')
        cy.box([0.34, 1.6, s * 5.58], [0.07, 0.07, 0.06], '#c9a35a')
        for (const e of [-1, 1]) {
          cy.box([e * 2.6, 2.0, s * 5.53], [1.4, 1.25, 0.1], '#efe6d6')
          cy.box([e * 2.6, 2.0, s * 5.57], [1.2, 1.05, 0.08], e > 0 ? '#f0b765' : '#26323d')
          cy.box([e * 2.6, 2.0, s * 5.6], [0.06, 1.05, 0.06], '#efe6d6')
          cy.box([e * 1.0, 4.75, s * 5.5], [1.0, 1.15, 0.1], '#efe6d6')
          cy.box([e * 1.0, 4.75, s * 5.54], [0.82, 0.97, 0.08], '#26323d')
        }
        cy.box([0, 3.6, s * 6.0], [7.0, 0.16, 1.15], '#4a3020')
        cy.box([0, 4.62, s * 6.5], [7.0, 0.11, 0.13], '#5d3820')
        cy.box([0, 4.71, s * 6.5], [6.9, 0.08, 0.17], '#eef4f9')
        for (let q = 0; q <= 22; q++) cy.box([-3.45 + q * 0.3136, 4.13, s * 6.5], [0.09, 0.95, 0.05], '#5d3820')
      }
      cy.box([0, 6.78, 0], [0.9, 0.34, 13.0], '#eef4f9', 0.14)
      cy.box([1.9, 6.7, 2.4], [0.85, 2.0, 0.85], '#83807b')
      cy.box([1.9, 7.78, 2.4], [1.05, 0.16, 1.05], '#5f5d5a')
      cy.box([1.9, 7.93, 2.4], [0.98, 0.18, 0.98], '#eef4f9', 0.07)
      const chaletInst = new THREE.InstancedMesh(
        cy.finish(),
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
        16
      )
      for (let i = 0; i < 16; i++) {
        const u = 0.06 + (i / 16) * 0.89
        const p = curve.getPointAt(u)
        const t = curve.getTangentAt(u).normalize()
        const r = new THREE.Vector3().crossVectors(t, UP).normalize()
        const dist = halfW + 17 + (i % 3) * 5
        const hx = p.x - r.x * dist, hz = p.z - r.z * dist
        dummy.position.set(hx, groundY(hx, hz) + 0.1, hz)
        dummy.scale.set(1, 1, 1)
        dummy.rotation.set(0, Math.atan2(t.x, t.z), 0)
        dummy.updateMatrix()
        chaletInst.setMatrixAt(i, dummy.matrix)
      }
      trackGroup.add(chaletInst)
    }

    for (const c of def.corners) {
      const su = (c.u - 0.03 + 1) % 1
      const p = curve.getPointAt(su)
      const t = curve.getTangentAt(su).normalize()
      const r = new THREE.Vector3().crossVectors(t, UP).normalize()
      const signGroup = new THREE.Group()
      signGroup.position.set(p.x - r.x * (halfW + 1.1), p.y + 3.4, p.z - r.z * (halfW + 1.1))
      signGroup.lookAt(signGroup.position.clone().add(new THREE.Vector3(t.x, 0, t.z)))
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

    chunkInstancedMeshes(trackGroup)
    scene.add(trackGroup)
    const sPosOut = new THREE.Vector3()
    const sTanOut = new THREE.Vector3()
    const sRightOut = new THREE.Vector3()
    function sampleTrack(uRaw) {
      const u = ((uRaw % 1) + 1) % 1
      const f = u * LUT_N
      const i0 = Math.floor(f) % LUT_N
      const i1 = (i0 + 1) % LUT_N
      const t = f - Math.floor(f)
      sPosOut.lerpVectors(lutPts[i0], lutPts[i1], t)
      sTanOut.lerpVectors(lutTans[i0], lutTans[i1], t).normalize()
      sRightOut.lerpVectors(lutRights[i0], lutRights[i1], t).normalize()
      const kappa = lutKappa[i0] + (lutKappa[i1] - lutKappa[i0]) * t
      const roadPitch = lutPitch[i0] + (lutPitch[i1] - lutPitch[i0]) * t
      const vCurv = lutVCurv[i0] + (lutVCurv[i1] - lutVCurv[i0]) * t
      return { pos: sPosOut, tan: sTanOut, right: sRightOut, kappa, roadPitch, vCurv }
    }
    // 只回傳路面高度（不動共用輸出物件，鏡頭取樣用）
    function roadYAt(uRaw) {
      const f = (((uRaw % 1) + 1) % 1) * LUT_N
      const i0 = Math.floor(f) % LUT_N
      const t = f - Math.floor(f)
      return lutPts[i0].y + (lutPts[(i0 + 1) % LUT_N].y - lutPts[i0].y) * t
    }

    wxOnBuild(trackId, theme, trackGroup, skySunDir, curve, samplePts, SAMPLES, halfW, worldLength) // LIGHT-WX
    activeTrack = {
      id: fullTrackId,
      venue: trackId,
      theme,
      sunDir: skySunDir.clone(),
      curve,
      trackLength,
      worldLength,
      roadW,
      halfW,
      corners: def.corners,
      kerbZones,
      puddles,
      samplePts,
      curvatures,
      signedCurvatures,
      SAMPLES,
      LUT_N,
      sampleTrack,
      roadYAt,
      mapCenter: { x: cx, z: cz, scale: mapScale },
    }
    compileState = 'queued'
    refreshWeatherVisibility()
    buildMinimapSvg()
  }

  // ── SVG 小地圖（含黃色分段點與車頭方向紅色三角形指標）──
  const minimapEl = $('race-minimap')
  const raceHudEl = $('race-hud')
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
  function getCarLiveryTex(colorIdx, hex, stripeHex) {
    const accents = ['#facc15', '#38bdf8', '#f8fafc', '#a7f3d0', '#f472b6', '#fef08a']
    const acc = accents[colorIdx % accents.length]
    return makeCoupledPbrMaps('livery_pbr_v3_' + colorIdx + '_' + hex, 1024, 1024, (gA, gR, gB, _e, w, h) => {
      gA.fillStyle = hex
      gA.fillRect(0, 0, w, h)
      gR.fillStyle = '#1f1f1f'
      gR.fillRect(0, 0, w, h)
      gB.fillStyle = '#808080'
      gB.fillRect(0, 0, w, h)

      const pat = colorIdx % 3
      if (pat === 0) {
        // 中央雙條紋 + 兩側賽道肩線
        gA.fillStyle = '#f8fafc'
        gA.fillRect(w * 0.5 - 66, 0, 132, h)
        gA.fillStyle = stripeHex
        gA.fillRect(w * 0.5 - 52, 0, 104, h)
        gR.fillStyle = '#6e6e6e'
        gR.fillRect(w * 0.5 - 52, 0, 104, h)
      } else if (pat === 1) {
        // 廠隊雙斜線賽車塗裝 + 碳纖維引擎蓋中段
        gA.fillStyle = '#14171c'
        gA.fillRect(w * 0.5 - 110, 0, 220, h * 0.34)
        gR.fillStyle = '#7a7a7a'
        gR.fillRect(w * 0.5 - 110, 0, 220, h * 0.34)
        gA.fillStyle = acc
        gA.beginPath()
        gA.moveTo(0, h * 0.42); gA.lineTo(w, h * 0.68); gA.lineTo(w, h * 0.78); gA.lineTo(0, h * 0.52)
        gA.closePath(); gA.fill()
      } else {
        // 耐力賽三色幾何分割塗裝
        gA.fillStyle = stripeHex
        gA.fillRect(0, h * 0.64, w, h * 0.36)
        gR.fillStyle = '#6a6a6a'
        gR.fillRect(0, h * 0.64, w, h * 0.36)
        gA.fillStyle = acc
        gA.fillRect(0, h * 0.61, w, h * 0.03)
      }

      // 鈑件接縫線（引擎蓋、車門、油箱蓋凹槽）
      gA.strokeStyle = 'rgba(8,10,14,0.68)'
      gB.strokeStyle = '#202020'
      gA.lineWidth = 4
      gB.lineWidth = 5
      for (const strokeTarget of [gA, gB]) {
        strokeTarget.strokeRect(w * 0.24, h * 0.05, w * 0.52, h * 0.25)
        strokeTarget.beginPath()
        strokeTarget.moveTo(w * 0.14, h * 0.36); strokeTarget.lineTo(w * 0.14, h * 0.72)
        strokeTarget.moveTo(w * 0.86, h * 0.36); strokeTarget.lineTo(w * 0.86, h * 0.72)
        strokeTarget.stroke()
      }
      applyPaintGrain(gR, gB, w, h)
    }, 1, 1, false)
  }
  // 橘皮微粗糙＋清漆厚度變異：噪聲只算一張 512² 可平鋪表，各車塗裝共用
  let paintGrain = null
  function applyPaintGrain(gR, gB, w, h) {
    if (!paintGrain) {
      paintGrain = new Float32Array(512 * 512)
      for (let y = 0; y < 512; y++) {
        for (let x = 0; x < 512; x++) {
          paintGrain[y * 512 + x] = (hash2(x, y) - 0.5) * 16 + (pnoise2((x / 512) * 24, (y / 512) * 24, 24) - 0.5) * 22
        }
      }
    }
    const imgB = gB.getImageData(0, 0, w, h)
    const imgR = gR.getImageData(0, 0, w, h)
    const dB = imgB.data, dR = imgR.data
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const n = paintGrain[(y & 511) * 512 + (x & 511)]
        const idx = (y * w + x) * 4
        dB[idx] = Math.max(8, Math.min(247, dB[idx] + n))
        dR[idx] = Math.max(10, Math.min(240, dR[idx] + n * 0.5))
      }
    }
    gB.putImageData(imgB, 0, 0)
    gR.putImageData(imgR, 0, 0)
  }
  // ── 側板塗裝：俯視投影在垂直側面沒有解析度、會拉成條紋，側面改用自己的側視貼圖 ──
  // 上半為右側、下半為左側（各自正向，文字不鏡像）；SIDE_* 為車身座標的公尺範圍
  const SIDE_Z0 = -2.36, SIDE_LEN = 4.67, SIDE_Y0 = 0.09, SIDE_H = 0.62
  function sidePanelUv(x, y, z) {
    const right = x > 0
    const u = right ? (SIDE_Z0 + SIDE_LEN - z) / SIDE_LEN : (z - SIDE_Z0) / SIDE_LEN
    const v = Math.max(0.012, Math.min(0.988, (y - SIDE_Y0) / SIDE_H))
    return [u, right ? 0.5 + v * 0.5 : v * 0.5]
  }
  function getCarSideTex(colorIdx, hex, stripeHex) {
    const nums = ['73', '08', '24', '91', '55', '19']
    const accents = ['#facc15', '#38bdf8', '#f8fafc', '#a7f3d0', '#f472b6', '#fef08a']
    const num = nums[colorIdx % nums.length]
    const acc = accents[colorIdx % accents.length]
    return makeCoupledPbrMaps('livery_side_v1_' + colorIdx + '_' + hex, 2048, 1024, (gA, gR, gB, _e, w, h) => {
      gA.fillStyle = hex
      gA.fillRect(0, 0, w, h)
      gR.fillStyle = '#1f1f1f'
      gR.fillRect(0, 0, w, h)
      gB.fillStyle = '#808080'
      gB.fillRect(0, 0, w, h)
      const pat = colorIdx % 3
      for (const right of [true, false]) {
        const top = right ? 0 : h / 2
        for (const g of [gA, gR, gB]) {
          g.save()
          g.beginPath()
          g.rect(0, top, w, h / 2)
          g.clip()
          // 之後一律以公分作畫：X(z) 為橫向、Y(y) 為縱向，兩軸比例由變換吸收，圖案不變形
          g.translate(0, top)
          g.scale(w / (SIDE_LEN * 100), h / 2 / (SIDE_H * 100))
        }
        const X = (z) => (right ? SIDE_Z0 + SIDE_LEN - z : z - SIDE_Z0) * 100
        const Y = (y) => (SIDE_Y0 + SIDE_H - y) * 100
        const poly = (g, pts) => {
          g.beginPath()
          pts.forEach(([z, y], i) => (i ? g.lineTo(X(z), Y(y)) : g.moveTo(X(z), Y(y))))
          g.closePath()
          g.fill()
        }
        const band = (z0, z1, color, rough) => {
          // 上緣對齊俯視塗裝的分界，往下向後斜切
          const pts = [[z0, 0.75], [z1, 0.75], [z1 + 0.34, 0.05], [z0 + 0.34, 0.05]]
          gA.fillStyle = color
          poly(gA, pts)
          if (rough) {
            gR.fillStyle = rough
            poly(gR, pts)
          }
        }
        if (pat === 1) {
          // 俯視斜帶在左右腰線的落點不同，分別對齊
          const zAt = (xn) => SIDE_Z0 + SIDE_LEN * (1 - (0.42 + 0.26 * xn))
          const z1 = zAt(right ? 0.885 : 0.115)
          band(z1 - SIDE_LEN * 0.1, z1, acc, null)
        } else if (pat === 2) {
          band(-3.2, SIDE_Z0 + SIDE_LEN * 0.36, stripeHex, '#6a6a6a')
          band(SIDE_Z0 + SIDE_LEN * 0.36, SIDE_Z0 + SIDE_LEN * 0.39, acc, null)
        }
        // 下緣碳纖側裙＋跳色細線
        gA.fillStyle = '#11141a'
        poly(gA, [[-2.4, 0.2], [2.4, 0.235], [2.4, 0.05], [-2.4, 0.05]])
        gR.fillStyle = '#7a7a7a'
        poly(gR, [[-2.4, 0.2], [2.4, 0.235], [2.4, 0.05], [-2.4, 0.05]])
        gA.fillStyle = acc
        poly(gA, [[-2.4, 0.212], [2.4, 0.247], [2.4, 0.235], [-2.4, 0.2]])
        // 車門接縫
        for (const g of [gA, gB]) {
          g.strokeStyle = g === gA ? 'rgba(8,10,14,0.7)' : '#202020'
          g.lineWidth = 0.7
          g.beginPath()
          g.moveTo(X(-0.62), Y(0.75)); g.lineTo(X(-0.58), Y(0.27)); g.lineTo(X(0.66), Y(0.27)); g.lineTo(X(0.78), Y(0.75))
          g.stroke()
        }
        // 圓形號碼牌
        gA.fillStyle = '#0f172a'
        gA.beginPath(); gA.arc(X(0.33), Y(0.42), 13.6, 0, Math.PI * 2); gA.fill()
        gA.fillStyle = '#f8fafc'
        gA.beginPath(); gA.arc(X(0.33), Y(0.42), 12.6, 0, Math.PI * 2); gA.fill()
        gA.fillStyle = '#0f172a'
        gA.textAlign = 'center'
        gA.textBaseline = 'middle'
        gA.font = 'italic 900 17px system-ui,sans-serif'
        gA.fillText(num, X(0.33) - 0.5, Y(0.415))
        // 斜帶為淺色的塗裝用深字，其餘用白字
        gA.fillStyle = pat === 2 ? '#0f172a' : 'rgba(248,250,252,0.94)'
        gA.font = 'italic 900 ' + (pat === 2 ? 9.5 : 11) + 'px system-ui,sans-serif'
        gA.fillText('APEX GT3', X(pat === 2 ? -0.15 : -0.24), Y(0.42))
        for (const g of [gA, gR, gB]) g.restore()
      }
      applyPaintGrain(gR, gB, w, h)
    }, 1, 1, false)
  }
  // 把放樣車身的側面四邊形拆成獨立幾何（自帶側視 UV），沿用原法線，接縫處光影連續
  function splitSidePanels(geo, rLen, isSide) {
    const { position, normal } = geo.attributes
    const keep = [], sPos = [], sNrm = [], sUv = [], sIdx = []
    const remap = new Map()
    const quads = (Math.floor(position.count / rLen) - 1) * (rLen - 1)
    const src = geo.index
    for (let i = 0; i < src.count; i++) {
      const q = Math.floor(i / 6)
      const v = src.getX(i)
      if (q >= quads || !isSide(q % (rLen - 1))) {
        keep.push(v)
        continue
      }
      if (!remap.has(v)) {
        remap.set(v, sPos.length / 3)
        const x = position.getX(v), y = position.getY(v), z = position.getZ(v)
        sPos.push(x, y, z)
        sNrm.push(normal.getX(v), normal.getY(v), normal.getZ(v))
        sUv.push(...sidePanelUv(x, y, z))
      }
      sIdx.push(remap.get(v))
    }
    geo.setIndex(keep)
    const side = new THREE.BufferGeometry()
    side.setAttribute('position', new THREE.Float32BufferAttribute(sPos, 3))
    side.setAttribute('normal', new THREE.Float32BufferAttribute(sNrm, 3))
    side.setAttribute('uv', new THREE.Float32BufferAttribute(sUv, 2))
    side.setIndex(sIdx)
    return side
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

  // 余弦平滑放樣環：把折線控制點插值成流線曲線（C1 連續，消除塊狀稜角）
  function smoothCosineRing(pts) {
    const out = [pts[0].slice()]
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i]
      const p1 = pts[i + 1]
      const lastSeg = i === pts.length - 2
      for (let k = 1; k <= 3; k++) {
        if (lastSeg && k === 3) break
        const e = 0.5 - Math.cos((Math.PI * k) / 3) * 0.5
        out.push([p0[0] + (p1[0] - p0[0]) * e, p0[1] + (p1[1] - p0[1]) * e, p0[2]])
      }
    }
    out.push(pts[pts.length - 1].slice())
    return out
  }


  // 遮陽貼膜的車內面：深色半透明膜，外側贊助字只透出淡淡的反字，下緣是陶瓷黑點漸層
  function getSunStripTex() {
    return makeCanvasTex('cockpit_sunstrip_v2', 1024, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h)
      g.fillStyle = 'rgba(7,9,13,0.97)'
      g.fillRect(0, 0, w, h * 0.70)
      g.save()
      g.translate(w, 0)
      g.scale(-1, 1)
      g.fillStyle = 'rgba(120,132,150,0.16)'
      g.font = 'italic 900 50px system-ui,sans-serif'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.fillText('APEX MOTORSPORT  //  GT3', w * 0.5, h * 0.36)
      g.restore()
      g.fillStyle = 'rgba(7,9,13,0.97)'
      for (let r = 0; r < 5; r++) {
        for (let x = 0; x < w / 8 + 1; x++) {
          g.beginPath()
          g.arc(x * 8 + (r % 2) * 4, h * 0.70 + 3 + r * 7, 4.6 - r * 0.85, 0, Math.PI * 2)
          g.fill()
        }
      }
    }, 1, 1, true)
  }

  // 方向盤正面：底色均勻（碳纖紋由材質即時計算），只畫雷雕字、分區線與旋鈕刻度
  function getGt3WheelFaceplateTex() {
    return makeCanvasTex('gt3_wheel_faceplate_v2', 1024, 528, (g, w, h) => {
      g.fillStyle = '#4a4f58'
      g.fillRect(0, 0, w, h)
      const X = (m) => ((m + 0.132) / 0.264) * w, Y = (m) => h - ((m + 0.064) / 0.136) * h
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      const label = (mx, my, txt, col = '#f1f5f9', size = 19) => {
        g.fillStyle = col
        g.font = '800 ' + size + 'px system-ui,sans-serif'
        g.fillText(txt, X(mx), Y(my))
      }
      label(-0.066, 0.0445, 'PIT', '#ff9b9b')
      label(0.066, 0.0445, 'FLASH', '#ffd27a')
      label(-0.076, 0.0065, 'RADIO', '#9fd0ff')
      label(0.076, 0.0065, 'DRINK', '#9ff0b8')
      label(-0.042, 0.0085, 'PAGE')
      label(0.042, 0.0085, 'OK')
      for (const [mx, my, txt, col] of [[-0.042, -0.035, 'TC', '#7cc7ff'], [0, -0.037, 'ABS', '#ffc061'], [0.042, -0.035, 'MAP', '#86efac']]) {
        for (let i = 0; i < 12; i++) {
          const a = -Math.PI * 1.25 + (i / 11) * Math.PI * 1.5
          g.strokeStyle = i % 3 === 0 ? '#f8fafc' : '#aab4c2'
          g.lineWidth = i % 3 === 0 ? 3.4 : 2
          g.beginPath()
          g.moveTo(X(mx) + Math.cos(a) * 47, Y(my) + Math.sin(a) * 47)
          g.lineTo(X(mx) + Math.cos(a) * 55, Y(my) + Math.sin(a) * 55)
          g.stroke()
        }
        label(mx, my + 0.0175, txt, col, 20)
      }
    }, 1, 1, true)
  }

  // 車內標籤圖集：一張貼圖、一次繪製收掉所有銘牌、警示貼與接觸陰影；[x, y, w, h]（像素）
  const CAB_DECALS = {
    shadow: [0, 0, 256, 256], fire: [256, 0, 256, 128], fuse: [512, 0, 512, 256], cage: [256, 128, 256, 64],
    unit: [256, 192, 256, 64], timer: [0, 256, 256, 64], gear: [256, 256, 128, 256], bias: [384, 256, 256, 256], door: [640, 256, 384, 128], tag: [640, 384, 256, 128],
  }
  function getCabDecalTex() {
    return makeCanvasTex('cockpit_decals_v1', 1024, 512, (g, w, h) => {
      g.clearRect(0, 0, w, h)
      const sh = g.createRadialGradient(128, 128, 10, 128, 128, 126)
      sh.addColorStop(0, 'rgba(0,0,0,0.85)')
      sh.addColorStop(0.5, 'rgba(0,0,0,0.45)')
      sh.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = sh
      g.fillRect(0, 0, 256, 256)
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      const plate = (r, bg, edge) => {
        g.fillStyle = bg
        g.fillRect(r[0] + 2, r[1] + 2, r[2] - 4, r[3] - 4)
        if (edge) { g.strokeStyle = edge; g.lineWidth = 4; g.strokeRect(r[0] + 8, r[1] + 8, r[2] - 16, r[3] - 16) }
      }
      const text = (s, x, y, size, col, align = 'center') => {
        g.textAlign = align
        g.fillStyle = col
        g.font = '800 ' + size + 'px system-ui,sans-serif'
        g.fillText(s, x, y)
      }
      const D = CAB_DECALS
      plate(D.fire, '#b3161b', '#f4f1ec')
      text('FIRE', 384, 46, 50, '#f7f4ef')
      text('PULL TO ACTIVATE', 384, 92, 20, '#f7f4ef')
      plate(D.fuse, '#1a1c21', '#6b7380')
      ;['ECU', 'ABS', 'PUMP', 'LIGHT', 'RADIO', 'AUX'].forEach((s, i) => {
        text(s, 512 + 92 + (i % 3) * 164, i < 3 ? 108 : 226, 26, '#e3e8ee')
      })
      plate(D.cage, '#e9ecef', '#9aa2ad')
      text('CDS 45 x 2.5  No. 0073', 384, 161, 18, '#2a2e35')
      text('APEX DATA UNIT', 384, 225, 27, '#b9c1cc')
      text('LAP TIMER', 128, 289, 34, '#c4cbd6')
      ;['1', '2', '3', '4', '5', '6'].forEach((s, i) => text(s, 320, 282 + i * 42, 30, i === 0 ? '#ff9a2e' : '#dfe5ec'))
      // 煞車比例旋鈕刻度
      for (let i = 0; i <= 20; i++) {
        const a = Math.PI * 0.75 + (i / 20) * Math.PI * 1.5
        g.strokeStyle = i % 5 === 0 ? '#f2f5f8' : '#9aa4b1'
        g.lineWidth = i % 5 === 0 ? 5 : 3
        g.beginPath()
        g.moveTo(512 + Math.cos(a) * 84, 384 + Math.sin(a) * 84)
        g.lineTo(512 + Math.cos(a) * 102, 384 + Math.sin(a) * 102)
        g.stroke()
      }
      text('BRAKE BIAS', 512, 490, 25, '#f2f5f8')
      text('R', 428, 478, 24, '#9fd0ff')
      text('F', 596, 478, 24, '#ffb08a')
      plate(D.door, '#14161a', '')
      text('APEX', 832, 306, 58, '#c9ced6')
      text('MOTORSPORT', 832, 352, 25, '#8b93a0')
      plate(D.tag, '#f0b21c', '#1a1a1a')
      text('EXIT', 768, 430, 46, '#16181b')
      text('PULL STRAP', 768, 474, 22, '#16181b')
    }, 1, 1, true)
  }

  // 中控開關面板：黑色陽極鋁板＋雷雕標示
  function getSwitchPanelTex() {
    return makeCanvasTex('cockpit_switch_panel_v1', 768, 576, (g, w, h) => {
      g.fillStyle = '#17191e'
      g.fillRect(0, 0, w, h)
      for (let y = 0; y < h; y++) {
        g.fillStyle = 'rgba(255,255,255,' + (0.012 + 0.03 * Math.abs(Math.sin(y * 12.9898) * 43758.5453 % 1)) + ')'
        g.fillRect(0, y, w, 1)
      }
      g.strokeStyle = '#69727f'
      g.lineWidth = 3
      g.strokeRect(26, 26, w - 52, h - 52)
      g.beginPath()
      g.moveTo(26, h * 0.52)
      g.lineTo(w - 26, h * 0.52)
      g.stroke()
      g.fillStyle = '#dfe5ec'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.font = '800 30px system-ui,sans-serif'
      const xs = [0.165, 0.388, 0.612, 0.835]
      ;['RAIN', 'FOG', 'WIPER', 'FAN'].forEach((s, i) => g.fillText(s, w * xs[i], h * 0.45))
      ;['MAIN', 'IGN', 'FUEL', 'START'].forEach((s, i) => g.fillText(s, w * xs[i], h * 0.90))
      g.fillStyle = '#ffb454'
      g.fillRect(w * 0.835 - 48, h * 0.945, 96, 5)
    }, 1, 1, true)
  }

  function getPuddleMaskTex() {
    return makeCanvasTex('tokyo_puddle_mask_v1', 256, 256, (g, w, h) => {
      const img = g.createImageData(w, h)
      const d = img.data
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const nx = (x / w) * 2 - 1
          const ny = (y / h) * 2 - 1
          const r = Math.hypot(nx * 1.05, ny * 0.92)
          const edgeNoise = (fbm2(x * 0.045, y * 0.045) - 0.5) * 0.42
          const alpha = Math.max(0, Math.min(1, (0.86 - (r + edgeNoise)) * 4.5))
          const val = Math.round(alpha * 255)
          const idx = (y * w + x) * 4
          d[idx] = val; d[idx + 1] = val; d[idx + 2] = val; d[idx + 3] = 255
        }
      }
      g.putImageData(img, 0, 0)
    }, 1, 1, false)
  }

  // ── 環向胎紋圓弧胎 PBR（u = 環向、v = 輪廓向：胎紋塊＋環向胎壁賽車字＋圓弧胎肩＋胎圈凹槽）──
  function getTireRadialPbr() {
    return makeCoupledPbrMaps('tire_radial_pbr_v1', 512, 256, (gA, gR, gB, _e, w, h) => {
      const imgA = gA.createImageData(w, h)
      const imgR = gR.createImageData(w, h)
      const imgB = gB.createImageData(w, h)
      const dA = imgA.data, dR = imgR.data, dB = imgB.data
      for (let y = 0; y < h; y++) {
        const v = y / h
        const tread = v > 0.34 && v < 0.66
        const bead = v < 0.055 || v > 0.945
        const shoulder = !tread && !bead && (v > 0.26 && v < 0.44 || v > 0.56 && v < 0.74)
        for (let x = 0; x < w; x++) {
          const u = x / w
          const idx = (y * w + x) * 4
          let base = 20, rgh = 205, bump = 132
          if (tread) {
            const main = Math.max(0, 1 - Math.abs(Math.sin(u * Math.PI * 2 * 28)) * 2.4)
            const micro = Math.sin(u * Math.PI * 2 * 112 + v * 40)
            const side = Math.max(0, 1 - Math.abs(micro) * 5.5)
            base = 26 + micro * 2
            rgh = 228
            bump = 92 + (1 - Math.min(1, main + side)) * 72
          } else if (bead) {
            base = 13
            rgh = 188
            bump = 122
          } else if (shoulder) {
            bump = 146
          }
          dA[idx] = base; dA[idx + 1] = base + 2; dA[idx + 2] = base + 6; dA[idx + 3] = 255
          dR[idx] = dR[idx + 1] = dR[idx + 2] = rgh; dR[idx + 3] = 255
          dB[idx] = dB[idx + 1] = dB[idx + 2] = bump; dB[idx + 3] = 255
        }
      }
      gA.putImageData(imgA, 0, 0)
      gR.putImageData(imgR, 0, 0)
      gB.putImageData(imgB, 0, 0)
      // 胎壁賽車字（環向 u 方向可讀，兩面各一條）
      const drawWallText = (vc, txt) => {
        gA.fillStyle = '#181d26'
        gA.fillRect(0, h * vc - 12, w, 24)
        gA.fillStyle = '#d5dbe6'
        gA.font = 'italic 900 15px system-ui,sans-serif'
        gA.textAlign = 'left'
        gA.textBaseline = 'middle'
        const mw = gA.measureText(txt).width
        for (const cx of [w * 0.25, w * 0.75]) gA.fillText(txt, cx - mw / 2, h * vc + 1)
      }
      drawWallText(0.175, 'APEX GT3 · RACING ZERO ·')
      drawWallText(0.825, 'APEX GT3 · RACING ZERO ·')
      // 胎肩白色輪廓線＋胎圈凹槽
      gA.strokeStyle = '#c8cdd8'
      gA.lineWidth = 3
      for (const vc of [0.325, 0.675]) {
        gA.beginPath(); gA.moveTo(0, h * vc); gA.lineTo(w, h * vc); gA.stroke()
      }
      gB.strokeStyle = '#3c3c3c'
      gB.lineWidth = 4
      for (const vc of [0.055, 0.945]) {
        gB.beginPath(); gB.moveTo(0, h * vc); gB.lineTo(w, h * vc); gB.stroke()
      }
    }, 1, 1, false)
  }

  // ── 鋁圈髮絲紋面盤（5 輻 Y 型凹槽＋外圈亮緣＋中央單鎖凹坑＋6 螺絲孔，與 3D 輻條對齊）──
  function getWheelDiscTex() {
    return makeCanvasTex('wheel_disc_v1', 512, 512, (g, w, h) => {
      const cx = w / 2, cy = h / 2
      g.fillStyle = '#0b0e14'
      g.fillRect(0, 0, w, h)
      const rg = g.createRadialGradient(cx, cy, 8, cx, cy, 250)
      rg.addColorStop(0, '#39414f')
      rg.addColorStop(0.55, '#232a36')
      rg.addColorStop(0.85, '#161b24')
      rg.addColorStop(1, '#0d1118')
      g.fillStyle = rg
      g.beginPath(); g.arc(cx, cy, 250, 0, Math.PI * 2); g.fill()
      g.strokeStyle = 'rgba(148,163,184,0.10)'
      g.lineWidth = 1
      for (let r = 18; r < 248; r += 5) {
        g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke()
      }
      g.lineCap = 'round'
      for (let sp = 0; sp < 5; sp++) {
        const a = (sp / 5) * Math.PI * 2 + Math.PI / 2
        for (const da of [-0.16, 0.16]) {
          g.strokeStyle = 'rgba(5,7,10,0.85)'
          g.lineWidth = 26
          g.beginPath()
          g.moveTo(cx + Math.cos(a + da) * 40, cy + Math.sin(a + da) * 40)
          g.lineTo(cx + Math.cos(a + da) * 218, cy + Math.sin(a + da) * 218)
          g.stroke()
        }
      }
      g.strokeStyle = '#8b95a6'
      g.lineWidth = 7
      g.beginPath(); g.arc(cx, cy, 236, 0, Math.PI * 2); g.stroke()
      g.strokeStyle = 'rgba(15,20,28,0.9)'
      g.lineWidth = 10
      g.beginPath(); g.arc(cx, cy, 248, 0, Math.PI * 2); g.stroke()
      g.fillStyle = '#11151d'
      g.beginPath(); g.arc(cx, cy, 44, 0, Math.PI * 2); g.fill()
      g.strokeStyle = '#59637a'; g.lineWidth = 3
      g.beginPath(); g.arc(cx, cy, 44, 0, Math.PI * 2); g.stroke()
      for (let i = 0; i < 6; i++) {
        const la = (i / 6) * Math.PI * 2
        const lx = cx + Math.cos(la) * 31, ly = cy + Math.sin(la) * 31
        g.fillStyle = '#05070b'
        g.beginPath(); g.arc(lx, ly, 8, 0, Math.PI * 2); g.fill()
        g.strokeStyle = '#39414f'; g.lineWidth = 2
        g.beginPath(); g.arc(lx, ly, 8, 0, Math.PI * 2); g.stroke()
      }
    }, 1, 1, true)
  }

  // ── 通風槽煞車碟面（20 道徑向散熱槽＋髮絲紋摩擦環＋中心鋼帽）──
  function getSlottedDiscTex() {
    return makeCanvasTex('slotted_disc_v1', 256, 256, (g, w, h) => {
      const cx = w / 2, cy = h / 2
      const rg = g.createRadialGradient(cx, cy, 10, cx, cy, 128)
      rg.addColorStop(0, '#3a4150')
      rg.addColorStop(0.42, '#4a5262')
      rg.addColorStop(0.8, '#565f70')
      rg.addColorStop(0.97, '#6a7383')
      rg.addColorStop(1, '#39404d')
      g.fillStyle = rg
      g.fillRect(0, 0, w, h)
      g.strokeStyle = 'rgba(12,15,20,0.25)'
      g.lineWidth = 1
      for (let r = 58; r < 126; r += 4) {
        g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.stroke()
      }
      for (let i = 0; i < 20; i++) {
        g.save()
        g.translate(cx, cy)
        g.rotate((i / 20) * Math.PI * 2)
        g.fillStyle = 'rgba(8,10,14,0.92)'
        g.fillRect(52, -3.4, 62, 6.8)
        g.restore()
      }
      g.fillStyle = '#272d3a'
      g.beginPath(); g.arc(cx, cy, 46, 0, Math.PI * 2); g.fill()
      g.strokeStyle = '#161b24'; g.lineWidth = 3
      g.beginPath(); g.arc(cx, cy, 46, 0, Math.PI * 2); g.stroke()
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2
        g.fillStyle = '#0d1118'
        g.beginPath(); g.arc(cx + Math.cos(a) * 28, cy + Math.sin(a) * 28, 6, 0, Math.PI * 2); g.fill()
      }
    }, 1, 1, true)
  }

  // ── 輪胎旋轉曲面幾何（13 點圓弧輪廓：圓弧胎肩＋凸拱胎冠＋胎圈）；軸向 X、uv.u = 環向 ──
  function buildTireGeo() {
    const profile = [
      [0.205, -0.160], [0.221, -0.160], [0.258, -0.150], [0.299, -0.122],
      [0.333, -0.075], [0.353, -0.028], [0.360, 0.0], [0.353, 0.028],
      [0.333, 0.075], [0.299, 0.122], [0.258, 0.150], [0.221, 0.160], [0.205, 0.160],
    ]
    const segs = 40
    const pos = [], uv = [], idx = []
    for (let i = 0; i < profile.length; i++) {
      const [r, xo] = profile[i]
      for (let j = 0; j <= segs; j++) {
        const a = (j / segs) * Math.PI * 2
        pos.push(Math.cos(a) * r, Math.sin(a) * r, xo)
        uv.push(j / segs, i / (profile.length - 1))
      }
    }
    const n = profile.length
    for (let i = 0; i < n - 1; i++) {
      for (let j = 0; j < segs; j++) {
        const a = i * (segs + 1) + j
        const b = a + 1
        const c = a + segs + 1
        const d = c + 1
        idx.push(a, b, c, b, d, c)
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    geo.rotateY(Math.PI / 2)
    return geo
  }

  // ── 氮氣電漿噴焰：單 Draw-Call FBM 體積 shader（HDR 白藍核心→藍→紫、時間抖動、additive）──
  function makeNitroFlameMat(coreRGB, outerRGB, seed) {
    return new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOn: { value: 0 },
        uSeed: { value: seed },
        uCore: { value: new THREE.Color().setRGB(coreRGB[0], coreRGB[1], coreRGB[2]) },
        uOuter: { value: new THREE.Color().setRGB(outerRGB[0], outerRGB[1], outerRGB[2]) },
      },
      vertexShader: [
        'varying vec2 vUv;',
        'void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      ].join('\n'),
      fragmentShader: [
        'varying vec2 vUv;',
        'uniform float uTime, uOn, uSeed;',
        'uniform vec3 uCore, uOuter;',
        'float h21(vec2 p) { vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.x + q.y) * q.z); }',
        'float vnz(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);',
        '  float a = h21(i), b = h21(i + vec2(1.0, 0.0)), c = h21(i + vec2(0.0, 1.0)), d = h21(i + vec2(1.0, 1.0));',
        '  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }',
        'float fbm(vec2 p) { float v = 0.0, amp = 0.55; for (int k = 0; k < 4; k++) { v += amp * vnz(p); p = p * 2.13 + 7.7; amp *= 0.55; } return v; }',
        'void main() {',
        '  if (uOn <= 0.003) discard;',
        '  float t = uTime * (7.5 + uSeed * 2.0);',
        '  float v01 = vUv.y;',
        '  float n = fbm(vec2(vUv.x * 6.0 + uSeed, t + v01 * 5.0));',
        '  float n2 = fbm(vec2(vUv.x * 14.0 - uSeed * 3.1, t * 1.7 - v01 * 8.0));',
        '  float len = pow(1.0 - v01, 1.6) * (0.55 + 0.85 * n);',
        '  float body = smoothstep(0.05, 0.55, len) * smoothstep(1.0, 0.72, v01) * uOn;',
        '  if (body <= 0.01) discard;',
        '  float core = smoothstep(0.30, 0.95, n2) * (1.0 - v01) * uOn;',
        '  vec3 col = mix(uOuter, uCore, clamp(core * 1.25, 0.0, 1.0));',
        '  col *= (2.2 + 3.4 * core);',
        '  gl_FragColor = vec4(col, clamp(body, 0.0, 1.0) * 0.9);',
        '}',
      ].join('\n'),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
  }

  // ── GT3 第一人稱全包覆碳纖維/麂皮駕駛艙建模器（車手手套＋連桿換檔撥片＋512px MoTeC DDU＋VBOX OLED＋聯動雨刷）──
  // ── 駕駛艙內裝材質：內裝由程序幾何拼成、沒有 UV，改以物件座標逐像素產生材質紋理 ──
  const CABIN_KIND = { alcantara: 0, carbon: 1, plastic: 2, powder: 3, perforated: 4, brushed: 5, weave: 6 }
  const CABIN_DECL = [
    'varying vec3 vCabP, vCabN, vCabX, vCabY, vCabZ;',
    'uniform sampler2D uSfA, uSfB;',
    'uniform float uCabKind, uCabIn, uCabGlow, uCabSweep;',
    'uniform vec3 uCabOff;',
    'float cabSheen;',
    'vec3 cabG;',
    'float cabRough, cabLine;',
  ].join('\n')
  const CABIN_BODY = [
    'vec3 cabA = abs(vCabN);',
    'vec2 cq = cabA.y > cabA.x && cabA.y > cabA.z ? vCabP.xz : (cabA.x > cabA.z ? vCabP.zy : vCabP.xy);',
    'vec2 cg = vec2(0.0);',
    'vec4 soft = texture2D(uSfB, cq * 3.1);',
    'float px = max(length(dFdx(cq)), length(dFdy(cq)));',
    'cabRough = roughness;',
    'cabSheen = 0.0;',
    'if (uCabKind < 0.5 || uCabKind > 3.5 && uCabKind < 4.5) {',
    '  // 麂皮：極短絨面，手掌順逆毛只留下大片淡淡的明暗，近看才有細纖維',
    '  vec4 f1 = texture2D(uSfB, cq * 46.0), f2 = texture2D(uSfB, cq * vec2(118.0, 92.0));',
    '  float nap = 1.0 - smoothstep(0.0006, 0.0026, px);',
    '  diffuseColor.rgb *= mix(1.0, (0.62 + 0.76 * f1.r) * (0.70 + 0.60 * f2.r), nap) * (0.66 + 0.68 * smoothstep(0.25, 0.75, soft.r));',
    '  cg = ((f1.gb - 0.502) * 0.55 + (f2.gb - 0.502) * 0.6) * nap;',
    '  cabRough = 0.97;',
    '  cabSheen = 1.6;',
    '  if (uCabKind > 3.5) {',
    '    // 打孔',
    '    vec2 hp = cq / 0.0042;',
    '    hp.x += 0.5 * mod(floor(hp.y), 2.0);',
    '    float hole = 1.0 - smoothstep(0.17, 0.27, length(fract(hp) - 0.5));',
    '    diffuseColor.rgb *= 1.0 - 0.8 * hole * (1.0 - smoothstep(0.0012, 0.003, px));',
    '  }',
    '} else if (uCabKind < 1.5) {',
    '  // 2x2 斜紋碳纖＋亮光透明漆：紗束是各向異性的反光體，明暗隨視角互換，漆面本身平滑',
    '  vec2 t = cq / 0.0026;',
    '  vec2 c = floor(t), f = fract(t) - 0.5;',
    '  float over = step(mod(c.x + c.y, 4.0), 1.5);',
    '  float vis = 1.0 - smoothstep(0.0007, 0.0020, px);',
    '  vec3 axU = cabA.y > cabA.x && cabA.y > cabA.z ? vCabX : (cabA.x > cabA.z ? vCabZ : vCabX);',
    '  vec3 axV = cabA.y > cabA.x && cabA.y > cabA.z ? vCabZ : vCabY;',
    '  vec3 tow = normalize(over > 0.5 ? axU : axV), tow2 = normalize(over > 0.5 ? axV : axU);',
    '  float e = over > 0.5 ? f.y : f.x, l = over > 0.5 ? f.x : f.y;',
    '  vec3 vd = normalize(vViewPosition);',
    '  float along = dot(normalize(tow + normalize(vCabN.x * vCabX + vCabN.y * vCabY + vCabN.z * vCabZ) * l * 0.5), vd);',
    '  float lustre = pow(max(0.0, 1.0 - along * along), 7.0), lustre2 = pow(max(0.0, 1.0 - pow(dot(tow2, vd), 2.0)), 7.0);',
    '  float fibre = texture2D(uSfB, over > 0.5 ? cq * vec2(14.0, 260.0) : cq * vec2(260.0, 14.0)).r;',
    '  float tone = (0.20 + 0.95 * lustre) * (1.0 - 1.5 * e * e) * (0.82 + 0.36 * fibre);',
    '  diffuseColor.rgb *= mix(0.20 + 0.45 * (lustre + lustre2), tone, vis);',
    '  cg = (soft.gb - 0.502) * 0.035;',
    '  cabRough = 0.17 + 0.10 * smoothstep(0.55, 0.8, soft.r);',
    '} else if (uCabKind < 2.5) {',
    '  // 射出成型皮紋塑膠',
    '  vec4 f1 = texture2D(uSfA, cq * 9.5);',
    '  float gr = 1.0 - smoothstep(0.0005, 0.0022, px);',
    '  diffuseColor.rgb *= mix(1.0, 0.84 + 0.32 * f1.r, gr) * (0.88 + 0.24 * soft.r);',
    '  cg = (f1.gb - 0.502) * 0.5 * gr;',
    '  cabRough = 0.52 + 0.20 * f1.r;',
    '} else if (uCabKind < 3.5) {',
    '  // 粉體烤漆：均勻細橘皮，只有常被手套碰到的地方略髒',
    '  vec4 f1 = texture2D(uSfB, cq * 42.0);',
    '  float grime = smoothstep(0.60, 0.86, soft.r);',
    '  diffuseColor.rgb *= (0.97 + 0.06 * f1.r) * mix(vec3(1.0), vec3(0.78, 0.76, 0.72), grime * 0.30);',
    '  cg = (f1.gb - 0.502) * 0.10;',
    '  cabRough = 0.34 + 0.16 * grime;',
    '} else if (uCabKind < 5.5) {',
    '  // 髮絲紋鋁',
    '  float br = texture2D(uSfB, cq * vec2(5.0, 210.0)).r;',
    '  diffuseColor.rgb *= 0.78 + 0.44 * br;',
    '  cabRough = 0.26 + 0.24 * br;',
    '} else {',
    '  // 尼龍織帶／防火布套：平織粗紗，紗線隆起、縫隙偏暗',
    '  vec2 t = cq / 0.0016;',
    '  vec2 c = floor(t), f = fract(t) - 0.5;',
    '  float over = mod(c.x + c.y, 2.0);',
    '  float vis = 1.0 - smoothstep(0.0005, 0.0016, px);',
    '  float e = over > 0.5 ? f.y : f.x;',
    '  diffuseColor.rgb *= mix(0.92, (1.25 - 2.6 * e * e) * (0.86 + 0.28 * over), vis) * (0.78 + 0.44 * smoothstep(0.25, 0.75, soft.r));',
    '  cg = (over > 0.5 ? vec2(0.0, f.y) : vec2(f.x, 0.0)) * 0.7 * vis + (soft.gb - 0.502) * 0.5;',
    '  cabRough = 0.80;',
    '  cabSheen = 0.8;',
    '}',
    'cabG = cg.x * (cabA.y > cabA.x && cabA.y > cabA.z ? vCabX : (cabA.x > cabA.z ? vCabZ : vCabX)) + cg.y * (cabA.y > cabA.x && cabA.y > cabA.z ? vCabZ : vCabY);',
  ].join('\n')
  const CABIN_LIGHT = [
    'if (uCabIn > 0.5) {',
    '  // 車內遮蔽：直射光只從前擋落在儀表台前緣；天空光隨深度被車頂與門板擋掉',
    '  float sun = mix(1.0, 0.16, smoothstep(-0.80, -0.50, vCabP.z)) * smoothstep(0.50, 0.74, vCabP.y);',
    '  float amb = mix(0.30, 0.85, smoothstep(0.56, 0.84, vCabP.y)) * mix(1.0, 0.62, smoothstep(-0.75, -0.15, vCabP.z)) * mix(1.0, 0.55, smoothstep(1.02, 1.12, vCabP.y));',
    '  if (uCabKind > 2.5) { sun = max(sun, 0.55); amb = max(amb, 0.9); } // 防滾籠貼著車窗，受光充足',
    '  reflectedLight.directDiffuse *= sun;',
    '  reflectedLight.directSpecular *= sun * (uCabKind > 0.5 && uCabKind < 1.5 ? 0.22 : uCabKind > 4.5 ? 0.3 : 0.6);',
    '  reflectedLight.indirectDiffuse *= amb;',
    '  reflectedLight.indirectSpecular *= amb * 0.6;',
    '}',
    'vec3 cabW = vCabP + uCabOff;',
    'if (uCabGlow > 0.01) {',
    '  // 夜間：螢幕把冷白光打在方向盤背面、手邊與儀表台；路燈從前擋由前往後掃過車室',
    '  vec3 ld = vec3(-0.17, 0.80, -0.45) - cabW, ld2 = vec3(-0.41, 0.77, -0.36) - cabW;',
    '  float g1 = max(0.0, dot(vCabN, normalize(ld)) * 0.8 + 0.2) / (1.0 + dot(ld, ld) * 60.0);',
    '  float g2 = max(0.0, dot(vCabN, normalize(ld2)) * 0.8 + 0.2) / (1.0 + dot(ld2, ld2) * 90.0);',
    '  float sw = abs(fract(uCabSweep + cabW.z * 0.55 + cabW.x * 0.12) - 0.5);',
    '  float band = exp(-sw * sw * 90.0) * max(0.0, vCabN.y * 0.8 + vCabN.z * 0.12 + 0.08) * (1.0 - smoothstep(0.98, 1.10, cabW.y));',
    '  reflectedLight.directDiffuse += diffuseColor.rgb * (vec3(0.62, 0.80, 1.0) * (g1 * 1.1 + g2 * 0.7) + vec3(1.0, 0.80, 0.55) * band * 0.55) * uCabGlow;',
    '  reflectedLight.directSpecular += (1.0 - cabRough) * (1.0 - cabRough) * (vec3(0.62, 0.80, 1.0) * g1 * 0.10 + vec3(1.0, 0.82, 0.6) * band * 0.16) * uCabGlow;',
    '}',
    'float cabRim = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);',
    'reflectedLight.indirectDiffuse += diffuseColor.rgb * irradiance * cabSheen * cabRim * cabRim * 0.5;',
  ].join('\n')
  // inCabin：幾何以座艙座標建模時為 true，才能依位置計算遮蔽
  // off：方向盤等子群組以自身座標建模，補上群組位置供夜間光照計算
  const cabU = { uCabGlow: { value: 0 }, uCabSweep: { value: 0 } }
  function cabinMat(kind, params, inCabin = true, off = [0, 0, 0]) {
    const tex = getSurfaceTex()
    const mat = new THREE.MeshStandardMaterial({ envMapIntensity: inCabin ? 1 : 0.5, ...params })
    mat.onBeforeCompile = (sh) => {
      wxAttach(sh) // LIGHT-WX
      Object.assign(sh.uniforms, {
        uSfA: { value: tex.agg },
        uSfB: { value: tex.grain },
        uCabKind: { value: CABIN_KIND[kind] },
        uCabIn: { value: inCabin ? 1 : 0 },
        uCabOff: { value: new THREE.Vector3(off[0], off[1], off[2]) },
        uCabGlow: cabU.uCabGlow,
        uCabSweep: cabU.uCabSweep,
      })
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vCabP, vCabN, vCabX, vCabY, vCabZ;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCabP = position; vCabN = normal; vCabX = normalMatrix[0]; vCabY = normalMatrix[1]; vCabZ = normalMatrix[2];')
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + CABIN_DECL)
        .replace('#include <color_fragment>', '#include <color_fragment>\n' + CABIN_BODY)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = cabRough;')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal - (cabG - normal * dot(cabG, normal)));')
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n' + CABIN_LIGHT)
    }
    mat.customProgramCacheKey = () => 'cabin'
    return mat
  }

  // 燈號材質：頂點色同時決定底色與自發光，一個 mesh 收掉所有按鍵與指示燈
  function lampMat(strength, roughness) {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: '#ffffff', emissiveIntensity: strength, roughness, metalness: 0 })
    mat.onBeforeCompile = (sh) => {
      wxAttach(sh)
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= vColor.rgb;')
    }
    mat.customProgramCacheKey = () => 'cab-lamp'
    return mat
  }

  // ── 車內／車外後視鏡：只在駕駛艙視角，把車尾往後的實景畫進小張 HDR 貼圖 ──
  const mirrorTarget = new THREE.WebGLRenderTarget(512, 160, { type: THREE.HalfFloatType })
  const mirrorCam = new THREE.PerspectiveCamera(19, 3.2, 0.1, 1600)
  mirrorCam.layers.enable(1)
  const _mirrorAim = new THREE.Vector3()
  let mirrorTick = 0
  // u0–u1：取用畫面的左右範圍；鏡像左右相反，UV 直接寫成反向
  function makeMirrorGlass(geo, u0, u1) {
    const uv = geo.attributes.uv
    for (let i = 0; i < uv.count; i++) uv.setX(i, u1 + (u0 - u1) * uv.getX(i))
    const mat = new THREE.MeshBasicMaterial({ map: mirrorTarget.texture, color: '#d5dde6' })
    return new THREE.Mesh(geo, mat)
  }
  function renderMirror(car) {
    const every = quality === 'low' ? 4 : 2
    if (mirrorTick++ % every) return
    // 鏡頭置於尾翼後方往後看，自車不入鏡，也不必切換 visible（會牽動燈光數而重編 shader）
    car.root.updateMatrixWorld()
    mirrorCam.position.set(0, 1.05, 2.62).applyMatrix4(car.root.matrixWorld)
    mirrorCam.lookAt(_mirrorAim.set(0, 0.55, 14).applyMatrix4(car.root.matrixWorld))
    const hidden = []
    for (const m of opponentMeshes.values()) {
      m.root.traverse((o) => {
        if (o.isSprite && o.visible) {
          o.visible = false
          hidden.push(o)
        }
      })
    }
    const autoShadow = renderer.shadowMap.autoUpdate
    renderer.shadowMap.autoUpdate = false
    renderer.setRenderTarget(mirrorTarget)
    renderer.render(scene, mirrorCam)
    renderer.setRenderTarget(null)
    renderer.shadowMap.autoUpdate = autoShadow
    for (const o of hidden) o.visible = true
  }

  function makeWiperMesh() {
    const wpy = createYard()
    wpy.rod([0, 0, 0], [0, 0.036, 0.012], 0.016, '#14171d', 0.014, 8)
    wpy.rod([-0.007, 0.02, 0.005], [-0.004, 0.24, 0.005], 0.006, '#11141a', 0.005, 5)
    wpy.rod([ 0.007, 0.02, 0.005], [ 0.004, 0.24, 0.005], 0.006, '#11141a', 0.005, 5)
    wpy.box([0, 0.325, 0.008], [0.013, 0.36, 0.012], '#090c12', 0.003)
    return new THREE.Mesh(
      wpy.finish(),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.45 })
    )
  }
  function makeGlassMarkMat() {
    return new THREE.ShaderMaterial({
      vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'void main() { gl_FragColor = vec4(0.0); }',
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.ZeroFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.ZeroFactor,
    })
  }
  // 引擎蓋視角的擋風玻璃：與駕駛艙共用同一套玻璃雨水與雨刷，平面正對鏡頭
  function createHoodRig() {
    const group = new THREE.Group()
    group.position.set(0, 1.235, -0.885) // 距離配合視角，雨刷底座剛好在畫面下緣之外
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(4, 2.4), makeGlassMarkMat())
    pane.renderOrder = 60
    const wiperPivot = new THREE.Group()
    wiperPivot.position.set(-0.08, -0.31, -0.010)
    wiperPivot.add(makeWiperMesh())
    group.add(pane, wiperPivot)
    group.visible = false
    return {
      group,
      wiperPivot,
      projectGlass(cam, out) {
        cam.updateMatrixWorld(true)
        pane.updateWorldMatrix(true, false)
        const e = _hoodM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).multiply(pane.matrixWorld).elements
        for (let i = 0; i < 3; i++) out[i].set(e[0], e[4], e[12], e[1], e[5], e[13], e[3], e[7], e[15]).invert()
      },
    }
  }
  const _hoodM = new THREE.Matrix4()

  function createCockpitRig(col, carbonMat) {
    const group = new THREE.Group()
    group.visible = false

    const alcantaraMat = cabinMat('alcantara', { color: '#383b42', vertexColors: true, metalness: 0 })
    const cabinCarbonMat = cabinMat('carbon', { color: '#4b5058', vertexColors: true, metalness: 0 })
    const cabinPlasticMat = cabinMat('plastic', { color: '#3c3f46', vertexColors: true, metalness: 0 })
    const metal = createYard() // 髮絲鋁件、螺絲
    const yardDdu = createYard()
    const yard2 = createYard() // 線材、孔洞等深色小件
    const trim2 = createYard() // 儀表座、排檔座等塑膠件
    const lamps = createYard() // 指示燈
    const screw = (p, r = 0.0032) => {
      metal.rod(p, [p[0], p[1], p[2] + 0.002], r, '#c9ced6', r * 0.82, 12)
      metal.rod([p[0], p[1], p[2] + 0.0018], [p[0], p[1], p[2] + 0.0023], r * 0.45, '#23262b', r * 0.45, 6)
    }

    const DX = -0.17

    // 1. 全包覆碳纖維麂皮座艙盆體（壓低上儀表台與 DDU 遮陽罩以釋放前方視線＋抬高封閉式車頂）
    const tub = createYard()
    const shell = createYard() // 碳纖件
    const trim = createYard() // 塑膠件
    tub.box([0, 0.70, -0.76], [1.28, 0.14, 0.46], '#ffffff', 0.03, [0.10, 0, 0])
    tub.box([DX, 0.775, -0.70], [0.54, 0.036, 0.30], '#d4d8e0', 0.015, [0.06, 0, 0])
    // 左側方向盤柱 DDU 精巧防眩遮光罩（頂緣壓低至 y=0.870，不擋前方賽道視線）
    shell.box([DX - 0.095, 0.820, -0.50], [0.014, 0.084, 0.085], '#ffffff', 0.006)
    shell.box([DX + 0.095, 0.820, -0.50], [0.014, 0.084, 0.085], '#ffffff', 0.006)
    shell.box([DX, 0.864, -0.50], [0.204, 0.014, 0.085], '#ffffff', 0.006)
    // 擋風玻璃底部除霧出風柵
    for (let v = -2; v <= 2; v++) {
      trim.box([v * 0.14, 0.781, -0.84], [0.104, 0.012, 0.056], '#6b7280', 0.004)
      for (let s = 0; s < 4; s++) trim.box([v * 0.14, 0.7885, -0.860 + s * 0.013], [0.088, 0.0035, 0.004], '#1b1d21', 0, [0.6, 0, 0])
    }
    // 儀表台中央碳纖飾板與快拆扣
    shell.box([0.30, 0.763, -0.66], [0.40, 0.010, 0.20], '#ffffff', 0.004, [0.10, 0, 0])
    for (const [qx, qz] of [[0.13, -0.585], [0.47, -0.585], [0.13, -0.735], [0.47, -0.735]]) {
      const qy = 0.769 + (-0.66 - qz) * -0.10
      metal.rod([qx, qy - 0.001, qz], [qx, qy + 0.0022, qz], 0.0075, '#b9bfc8', 0.0068, 20)
      metal.box([qx, qy + 0.0025, qz], [0.0095, 0.0008, 0.0016], '#1c1e22', 0, [0, 0.7, 0])
    }
    // 駕駛座包覆式黑色下座艙圍板與中控鞍座
    trim.box([0, 0.58, -0.42], [1.18, 0.14, 0.56], '#ffffff', 0.02)
    trim.box([-0.60, 0.66, -0.25], [0.06, 0.24, 1.02], '#ffffff', 0.015)
    trim.box([ 0.16, 0.65, -0.44], [0.26, 0.18, 0.36], '#ffffff', 0.015, [0.22, -0.14, 0])
    // 封閉式碳纖維／麂皮車頂內襯、結構肋條、前擋頂樑、側窗上緣與 A 柱內飾
    tub.box([0, 1.175, 0.06], [1.14, 0.045, 0.86], '#ffffff', 0.015)
    shell.box([0, 1.152, -0.10], [0.98, 0.016, 0.036], '#ffffff', 0.005)
    shell.box([0, 1.152,  0.16], [0.98, 0.016, 0.036], '#ffffff', 0.005)
    shell.box([0, 1.135, -0.35], [1.12, 0.055, 0.14], '#ffffff', 0.015, [0.42, 0, 0])
    shell.box([-0.55, 1.145, 0.06], [0.09, 0.075, 0.90], '#ffffff', 0.015)
    shell.box([ 0.55, 1.145, 0.06], [0.09, 0.075, 0.90], '#ffffff', 0.015)
    shell.box([-0.572, 0.935, -0.553], [0.045, 0.56, 0.030], '#ffffff', 0.01, [0.946, 0, 0])
    shell.box([ 0.572, 0.935, -0.553], [0.045, 0.56, 0.030], '#ffffff', 0.01, [0.946, 0, 0])
    // 儀表台前緣雙車縫線（車隊色）
    for (const dz of [0, 0.011]) {
      for (let i = 0; i < 76; i++) {
        trim.box([-0.6 + i * 0.016, 0.7515 + dz * 0.1, -0.554 - dz], [0.010, 0.0024, 0.0024], col.hex, 0)
      }
    }

    // 右側副駕深藍灰門板＋內凹門把與銀色門鎖拉柄
    const weave = createYard() // 織帶、布套
    const door = createYard(), doorSuede = createYard()
    for (const s of [-1, 1]) {
      // 碳纖門板：上緣圓角扶手、內凹麂皮面、橡膠封條與一排固定螺絲
      door.box([s * 0.602, 0.612, -0.24], [0.040, 0.20, 1.06], '#ffffff', 0.012)
      door.box([s * 0.590, 0.716, -0.24], [0.058, 0.026, 1.06], '#ffffff', 0.012)
      doorSuede.box([s * 0.580, 0.640, -0.20], [0.010, 0.085, 0.62], '#ffffff', 0.004)
      trim2.rod([s * 0.612, 0.733, -0.76], [s * 0.612, 0.733, 0.28], 0.0062, '#5b5f68', 0.0062, 10)
      for (let i = 0; i < 7; i++) {
        const bz = -0.66 + i * 0.14
        metal.rod([s * 0.583, 0.7285, bz], [s * 0.583, 0.7312, bz], 0.0058, '#c9ced6', 0.0050, 14)
        metal.rod([s * 0.583, 0.7305, bz], [s * 0.583, 0.7318, bz], 0.0026, '#17191c', 0.0026, 6)
      }
      for (let i = 0; i < 44; i++) trim.box([s * 0.5742, 0.6855, -0.50 + i * 0.0140], [0.0016, 0.0016, 0.0088], col.hex, 0)
      // 拉帶與門鎖把手
      weave.wire([[s * 0.578, 0.690, -0.34], [s * 0.545, 0.688, -0.31], [s * 0.540, 0.688, -0.25], [s * 0.578, 0.690, -0.22]], 0.0062, '#c22a2a', 30, false, 8)
      metal.rod([s * 0.580, 0.690, -0.345], [s * 0.573, 0.690, -0.345], 0.0075, '#c9ced6', 0.0068, 16)
      metal.rod([s * 0.580, 0.690, -0.215], [s * 0.573, 0.690, -0.215], 0.0075, '#c9ced6', 0.0068, 16)
      metal.box([s * 0.572, 0.694, -0.44], [0.010, 0.016, 0.075], '#b5bcc6', 0.004, [0.12, 0, 0])
      metal.rod([s * 0.582, 0.694, -0.472], [s * 0.566, 0.694, -0.472], 0.0105, '#8d949e', 0.0105, 24)
    }
    group.add(new THREE.Mesh(door.finish(), cabinCarbonMat), new THREE.Mesh(doorSuede.finish(), alcantaraMat))

    // 3. 白色粉體塗裝 FIA 防滾籠、左側安全尼龍網、左右車外白色空氣力學後視鏡與右上方橢圓內後視鏡
    const cageMat = cabinMat('powder', { color: '#ffffff', vertexColors: true, metalness: 0 })
    const cageYard = createYard()
    // 左／右 A 柱主鋼管 + 補強角撐 + 副駕側斜向防撞桿與下橫桿 + 車頂縱桿與前橫桿
    cageYard.rod([-0.56, 0.71, -0.72], [-0.49, 1.135, -0.33], 0.024, '#edf2f7', 0.024, 28)
    cageYard.rod([-0.56, 0.71, -0.50], [-0.50, 1.09, -0.34], 0.017, '#edf2f7', 0.017, 24)
    cageYard.rod([ 0.56, 0.71, -0.72], [ 0.49, 1.135, -0.33], 0.024, '#edf2f7', 0.024, 28)
    cageYard.rod([ 0.56, 0.72, -0.70], [ 0.53, 1.04, -0.02], 0.019, '#edf2f7', 0.019, 24)
    cageYard.rod([ 0.535, 0.765, -0.69], [ 0.535, 0.800, 0.30], 0.018, '#edf2f7', 0.018, 24)
    cageYard.rod([-0.49, 1.135, -0.33], [ 0.49, 1.135, -0.33], 0.022, '#edf2f7', 0.022, 24)
    cageYard.rod([-0.49, 1.135, -0.33], [-0.49, 1.145,  0.35], 0.022, '#edf2f7', 0.022, 24)
    cageYard.rod([ 0.49, 1.135, -0.33], [ 0.49, 1.145,  0.35], 0.022, '#edf2f7', 0.022, 24)
    // 管件接點的焊道與鞍板，避免管口直接截斷
    const lerp3 = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f]
    // 魚鱗焊道：沿管口排一圈略微錯落的小焊珠
    const weld = (p, dir, r) => {
      const d = new THREE.Vector3(dir[0], dir[1], dir[2]).normalize()
      const u = new THREE.Vector3(0, 0, 1).cross(d).normalize(), w = d.clone().cross(u)
      const n = Math.round(r * 1150)
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, c = Math.cos(a) * r, s = Math.sin(a) * r
        const q = [p[0] + u.x * c + w.x * s, p[1] + u.y * c + w.y * s, p[2] + u.z * c + w.z * s]
        cageYard.rod([q[0] - d.x * 0.0034, q[1] - d.y * 0.0034, q[2] - d.z * 0.0034], [q[0] + d.x * 0.0034, q[1] + d.y * 0.0034, q[2] + d.z * 0.0034], 0.0030, i % 2 ? '#d5dade' : '#e6eaee', 0.0021, 6)
      }
    }
    for (const sx of [-1, 1]) {
      const A = [sx * 0.56, 0.71, -0.72], B = [sx * 0.49, 1.135, -0.33], dir = [B[0] - A[0], B[1] - A[1], B[2] - A[2]]
      cageYard.ball(B, 0.0262, '#edf2f7')
      weld(lerp3(A, B, 0.952), dir, 0.0245)
      weld([sx * 0.462, 1.135, -0.33], [1, 0, 0], 0.0225)
      weld([sx * 0.4902, 1.1354, -0.302], [0, 0.015, 1], 0.0225)
      weld(lerp3(A, B, 0.045), dir, 0.0250)
      // 底座：鋼板＋四顆六角螺栓
      cageYard.box([sx * 0.556, 0.722, -0.715], [0.094, 0.008, 0.094], '#e3e7eb', 0.003)
      for (const bx of [-0.036, 0.036]) for (const bz of [-0.036, 0.036]) {
        metal.rod([sx * 0.556 + bx, 0.726, -0.715 + bz], [sx * 0.556 + bx, 0.7275, -0.715 + bz], 0.0082, '#aab1bb', 0.0082, 20)
        metal.rod([sx * 0.556 + bx, 0.7275, -0.715 + bz], [sx * 0.556 + bx, 0.7335, -0.715 + bz], 0.0062, '#c9ced6', 0.0060, 6)
      }
      // 管材編號貼與走線：P 型夾固定的通訊線
      for (const f of [0.14, 0.24, 0.34]) {
        const c = lerp3(A, B, f)
        metal.rod(lerp3(A, B, f - 0.008), lerp3(A, B, f + 0.008), 0.0252, '#8d949e', 0.0252, 28)
        metal.rod([c[0] - sx * 0.020, c[1], c[2] + 0.014], [c[0] - sx * 0.020, c[1], c[2] + 0.024], 0.0036, '#d5dae1', 0.0036, 6)
      }
      yard2.wire([0.06, 0.14, 0.24, 0.34, 0.40].map((f) => { const c = lerp3(A, B, f); return [c[0] - sx * 0.022, c[1] + 0.004, c[2] + 0.020] }), 0.0040, '#33363c', 30, false, 10)
    }
    cageYard.ball([-0.50, 1.09, -0.34], 0.0195, '#edf2f7')
    // 左側兩管之間的減重補強板（沖孔翻邊）
    {
      const A = [-0.56, 0.71, -0.72], B = [-0.49, 1.135, -0.33], C = [-0.56, 0.71, -0.50], D = [-0.50, 1.09, -0.34]
      for (const f of [0.10, 0.20, 0.30]) {
        const p = lerp3(lerp3(A, B, f), lerp3(C, D, f + 0.02), 0.5)
        const half = (0.22 * (1 - f) - 0.045) * 0.5
        cageYard.box(p, [0.005, 0.030, half * 2 + 0.01], '#e6eaee', 0.002, [0, 0, -0.14])
        for (const q of [-0.5, 0, 0.5]) {
          cageYard.ring([p[0] + 0.003, p[1], p[2] + q * half * 1.35], 0.0095, 0.0022, '#eef1f4', [0, Math.PI / 2, 0])
          yard2.rod([p[0] - 0.0028, p[1], p[2] + q * half * 1.35], [p[0] + 0.0032, p[1], p[2] + q * half * 1.35], 0.0088, '#0d0e11', 0.0088, 20)
        }
      }
    }
    // FIA 防撞泡棉：包住駕駛頭部可及的管段，兩端以束帶固定
    const pad = (a, b, f0, f1, r) => {
      weave.rod(lerp3(a, b, f0), lerp3(a, b, f1), r, '#ffffff', r, 32)
      const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])
      // 兩端收邊與露出的泡棉斷面
      for (const [f, s] of [[f0, 1], [f1, -1]]) {
        weave.rod(lerp3(a, b, f), lerp3(a, b, f + (s * 0.010) / L), r + 0.0016, '#8b8f97', r + 0.0016, 32)
        tub2.rod(lerp3(a, b, f - (s * 0.002) / L), lerp3(a, b, f + (s * 0.001) / L), r * 0.96, '#8a8278', r * 0.96, 32)
      }
      // 魔鬼氈束帶＋金屬扣環，朝向駕駛的一側有雙排車縫
      const mid = (f0 + f1) / 2
      for (const f of [f0 + 0.16 * (f1 - f0), mid, f1 - 0.16 * (f1 - f0)]) {
        weave.rod(lerp3(a, b, f - 0.011 / L), lerp3(a, b, f + 0.011 / L), r + 0.0020, '#3d4047', r + 0.0020, 32)
      }
    }
    const tub2 = createYard()
    pad([-0.56, 0.71, -0.72], [-0.49, 1.135, -0.33], 0.36, 0.94, 0.0335)
    pad([0.56, 0.71, -0.72], [0.49, 1.135, -0.33], 0.36, 0.94, 0.0335)
    pad([-0.49, 1.135, -0.33], [0.49, 1.135, -0.33], 0.08, 0.60, 0.031)
    const cabLit = cabinMat('plastic', { vertexColors: true, metalness: 0 })
    group.add(new THREE.Mesh(tub2.finish(), cabLit), new THREE.Mesh(yard2.finish(), cabLit))
    group.add(new THREE.Mesh(cageYard.finish(), cageMat))

    const yard = createYard()
    // 駕駛左側黑色賽車尼龍安全網
    for (let n = 0; n < 5; n++) weave.box([-0.578, 0.752 + n * 0.047, -0.26], [0.0020, 0.0135, 0.78], '#50545d', 0)
    for (let m = 0; m < 9; m++) {
      const nz = -0.60 + m * 0.085
      weave.box([-0.5805, 0.846, nz], [0.0020, 0.215, 0.0135], '#464a52', 0)
      for (let n = 0; n < 5; n++) trim.box([-0.5766, 0.752 + n * 0.047, nz], [0.0008, 0.0085, 0.0085], '#a83a3a', 0, [Math.PI / 4, 0, 0]) // 交叉車縫
    }
    // 安全網上緣掛桿與快拆扣
    metal.rod([-0.578, 0.953, -0.64], [-0.578, 0.953, 0.14], 0.0048, '#a7aeb8', 0.0048, 14)
    metal.box([-0.574, 0.953, -0.40], [0.012, 0.022, 0.040], '#c9ced6', 0.003)
    lamps.box([-0.5665, 0.953, -0.40], [0.004, 0.011, 0.018], '#b01a1a', 0.0015)
    const paint = createYard()
    // 左右車外流線後視鏡＋黑色雙支撐臂＋鏡面
    for (const sx of [-1, 1]) {
      shell.rod([sx * 0.615, 0.755, -0.575], [sx * 0.735, 0.828, -0.565], 0.0085, '#ffffff', 0.0070, 16)
      shell.rod([sx * 0.615, 0.775, -0.605], [sx * 0.745, 0.838, -0.585], 0.0060, '#ffffff', 0.0055, 16)
      paint.ball([sx * 0.782, 0.852, -0.540], 1, col.hex, [0.090, 0.043, 0.026])
      paint.ball([sx * 0.782, 0.851, -0.556], 1, col.hex, [0.074, 0.034, 0.052])
      paint.box([sx * 0.782, 0.851, -0.524], [0.166, 0.076, 0.026], col.hex, 0.012)
      trim2.box([sx * 0.782, 0.851, -0.5075], [0.150, 0.064, 0.006], '#3a3d43', 0.0028)
      const wingGlass = makeMirrorGlass(new THREE.PlaneGeometry(0.135, 0.056), sx < 0 ? 0.5 : 0, sx < 0 ? 1 : 0.5)
      wingGlass.position.set(sx * 0.78, 0.85, -0.503)
      group.add(wingGlass)
    }
    group.add(new THREE.Mesh(paint.finish(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.15 })))
    // 左側方向盤轉向機柱＋黃色陽極氧化回正定位環
    yard.rod([DX, 0.70, -0.56], [DX, 0.750, -0.40], 0.023, '#3a3e46', 0.023, 24)
    metal.rod([DX, 0.742, -0.425], [DX, 0.748, -0.395], 0.030, '#d8b23a', 0.030, 32) // 快拆座
    metal.rod([DX, 0.748, -0.395], [DX, 0.750, -0.382], 0.024, '#aeb5bf', 0.024, 32)
    // 中控 Button Box 外殼、左平板支架、上儀表藍盒 Racelogic 外殼（整體壓低不遮擋視線）
    // 左側資訊幕：鋁框＋橡膠防撞角＋實體按鍵，球頭支架鎖在儀表台
    const tabQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.08, 0.36, 0))
    const tabAt = (x, y, z) => { const v = new THREE.Vector3(x, y, z).applyQuaternion(tabQ); return [v.x - 0.4185, v.y + 0.768, v.z - 0.3985] }
    const tabRot = [-0.08, 0.36, 0]
    metal.box(tabAt(0, 0, -0.004), [0.196, 0.130, 0.013], '#6a717c', 0.006, tabRot)
    yard.box(tabAt(0, 0, 0.0015), [0.186, 0.120, 0.008], '#24262b', 0.004, tabRot)
    for (const cx of [-1, 1]) for (const cy of [-1, 1]) {
      yard.box(tabAt(cx * 0.091, cy * 0.058, -0.002), [0.022, 0.022, 0.019], '#33363c', 0.006, tabRot)
      metal.rod(tabAt(cx * 0.091, cy * 0.058, 0.007), tabAt(cx * 0.091, cy * 0.058, 0.0092), 0.0034, '#cfd4db', 0.0030, 14)
      yard2.rod(tabAt(cx * 0.091, cy * 0.058, 0.009), tabAt(cx * 0.091, cy * 0.058, 0.0096), 0.0016, '#0e0f12', 0.0016, 6)
    }
    for (let i = 0; i < 4; i++) yard.box(tabAt(0.0885, 0.027 - i * 0.018, 0.0055), [0.0075, 0.0125, 0.0050], i === 0 ? '#8f2323' : '#4a4e56', 0.002, tabRot)
    metal.rod([-0.432, 0.752, -0.418], [-0.446, 0.742, -0.452], 0.0075, '#8d949e', 0.0075, 20)
    metal.ball([-0.449, 0.740, -0.459], 0.0135, '#b9c0c9')
    yard.box([-0.452, 0.724, -0.466], [0.030, 0.038, 0.026], '#33363c', 0.006)
    metal.rod([-0.437, 0.726, -0.466], [-0.428, 0.726, -0.466], 0.0085, '#c9ced6', 0.0085, 8)
    metal.rod([-0.455, 0.700, -0.478], [-0.452, 0.718, -0.468], 0.011, '#8d949e', 0.011, 20)
    yard.box([ 0.055, 0.768, -0.476], [0.150, 0.122, 0.030], '#3a3e46', 0.008, [-0.08, -0.18, 0])
    // 單圈計時盒：陽極鋁殼、散熱鰭片、端板螺絲與航空接頭
    metal.box([0.09, 0.832, -0.666], [0.130, 0.058, 0.030], '#2b4f9c', 0.005, [-0.06, -0.08, 0])
    for (let i = 0; i < 9; i++) metal.box([0.045 + i * 0.0112, 0.8625, -0.667 + i * 0.0009], [0.0040, 0.005, 0.024], '#2b4f9c', 0.001, [-0.06, -0.08, 0])
    yard.box([0.0888, 0.832, -0.6525], [0.121, 0.051, 0.005], '#15171b', 0.002, [-0.06, -0.08, 0])
    for (const cx of [-1, 1]) for (const cy of [-1, 1]) screw([0.0888 + cx * 0.0575, 0.832 + cy * 0.0222, -0.6495 + cx * 0.0046 + cy * 0.0013], 0.0022)
    metal.rod([0.160, 0.826, -0.660], [0.176, 0.824, -0.662], 0.0070, '#aab1bb', 0.0062, 18)
    for (const fx of [0.055, 0.125]) {
      metal.rod([fx, 0.752, -0.668], [fx, 0.806, -0.668], 0.0050, '#8d949e', 0.0050, 14)
      metal.rod([fx, 0.768, -0.668], [fx, 0.7715, -0.668], 0.0105, '#b5bcc6', 0.0098, 22)
    }
    // 胎溫胎壓幕：與左側同系列外框
    const tyQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.20, -0.42, 0, 'YXZ'))
    const tyAt = (x, y, z) => { const v = new THREE.Vector3(x, y, z).applyQuaternion(tyQ); return [v.x + 0.3515, v.y + 0.822, v.z - 0.5995] }
    const tyRot = [-0.20, -0.42, 0]
    metal.box(tyAt(0, 0, -0.003), [0.152, 0.090, 0.012], '#6a717c', 0.005, tyRot)
    yard.box(tyAt(0, 0, 0.0025), [0.143, 0.081, 0.008], '#24262b', 0.004, tyRot)
    for (const cx of [-1, 1]) for (const cy of [-1, 1]) {
      metal.rod(tyAt(cx * 0.0675, cy * 0.0365, 0.006), tyAt(cx * 0.0675, cy * 0.0365, 0.0082), 0.0026, '#cfd4db', 0.0023, 12)
      yard2.rod(tyAt(cx * 0.0675, cy * 0.0365, 0.008), tyAt(cx * 0.0675, cy * 0.0365, 0.0086), 0.0012, '#0e0f12', 0.0012, 6)
    }
    metal.rod([0.360, 0.756, -0.625], [0.356, 0.790, -0.610], 0.0075, '#8d949e', 0.0075, 18)
    metal.ball([0.356, 0.790, -0.610], 0.0115, '#b9c0c9')
    metal.rod([0.360, 0.766, -0.625], [0.360, 0.770, -0.625], 0.0170, '#aab1bb', 0.0155, 28)
    // 斷路器面板
    metal.box([0.496, 0.728, -0.524], [0.130, 0.066, 0.006], '#3a3e45', 0.002)
    for (let i = 0; i < 6; i++) {
      const bx = 0.4545 + (i % 3) * 0.0415, by = i < 3 ? 0.7495 : 0.7190
      metal.rod([bx, by, -0.5205], [bx, by, -0.5165], 0.0062, '#aab1bb', 0.0062, 6)
      yard2.rod([bx, by, -0.5165], [bx, by, -0.5090], 0.0040, '#1c1e22', 0.0036, 18)
      lamps.ring([bx, by, -0.5115], 0.0038, 0.0005, i === 4 ? '#d03030' : '#e8ebef')
    }
    // 中控鞍座：碳纖蓋板、煞車比例旋鈕、橡膠防塵套
    const conQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.22, -0.14, 0, 'YXZ'))
    const conAt = (x, y, z) => { const v = new THREE.Vector3(x, y, z).applyQuaternion(conQ); return [v.x + 0.16, v.y + 0.65, v.z - 0.44] }
    const conRot = [0.22, -0.14, 0]
    shell.box(conAt(0.004, 0.0925, 0.02), [0.236, 0.006, 0.300], '#ffffff', 0.003, conRot)
    for (const cx of [-0.104, 0.112]) for (const cz of [-0.10, 0.02, 0.14]) {
      metal.rod(conAt(cx, 0.095, cz), conAt(cx, 0.0978, cz), 0.0056, '#c9ced6', 0.0049, 14)
      yard2.rod(conAt(cx, 0.0974, cz), conAt(cx, 0.0984, cz), 0.0025, '#0e0f12', 0.0025, 6)
    }
    metal.rod(conAt(0.070, 0.095, 0.045), conAt(0.070, 0.099, 0.045), 0.0205, '#8d949e', 0.0198, 36)
    yard.rod(conAt(0.070, 0.099, 0.045), conAt(0.070, 0.117, 0.045), 0.0150, '#3a3d44', 0.0140, 32)
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2, c = Math.cos(a) * 0.0148, s = Math.sin(a) * 0.0148
      yard.rod(conAt(0.070 + c, 0.100, 0.045 + s), conAt(0.070 + c * 0.95, 0.1165, 0.045 + s * 0.95), 0.0011, '#2c2f35', 0.0010, 6)
    }
    metal.rod(conAt(0.070, 0.117, 0.045), conAt(0.070, 0.1185, 0.045), 0.0125, '#c8452a', 0.0120, 32)
    lamps.box(conAt(0.070, 0.1190, 0.037), [0.0018, 0.0010, 0.0095], '#f4f7fa', 0, conRot)
    // 線束：編織套管沿儀表台走線，束帶固定
    yard.wire([[-0.47, 0.735, -0.42], [-0.50, 0.71, -0.50], [-0.40, 0.775, -0.60], [-0.28, 0.785, -0.66], [DX, 0.79, -0.60]], 0.0052, '#26282d', 40, false, 10)
    yard.wire([[0.09, 0.812, -0.68], [0.14, 0.790, -0.71], [0.24, 0.786, -0.72], [0.34, 0.782, -0.76]], 0.0036, '#26282d', 28, false, 8)
    yard.wire([[0.10, 0.725, -0.49], [0.16, 0.70, -0.55], [0.27, 0.735, -0.57], [0.33, 0.772, -0.60]], 0.0048, '#26282d', 28, false, 10)
    // 滅火器拉環：紅色標示牌＋鋼索套管＋完整拉環
    metal.box([0.381, 0.728, -0.524], [0.082, 0.066, 0.006], '#8e1418', 0.002)
    metal.rod([0.381, 0.729, -0.521], [0.381, 0.729, -0.508], 0.0068, '#c9ced6', 0.0060, 20)
    lamps.ring([0.381, 0.7165, -0.5060], 0.0135, 0.0026, '#d02020')
    metal.rod([0.381, 0.729, -0.508], [0.381, 0.729, -0.5045], 0.0044, '#e3e7ec', 0.0044, 16)
    for (const [sx, sy] of [[-0.066, 0.052], [0.066, 0.052], [-0.066, -0.052], [0.066, -0.052]]) {
      screw([0.055 + sx * 0.984, 0.768 + sy, -0.459 + sx * 0.18 - sy * 0.08])
    }
    group.add(new THREE.Mesh(
      yard.finish(),
      cabinMat('plastic', { vertexColors: true, metalness: 0 })
    ))

    // 右上方廣角橢圓車內後視鏡＋吊桿
    const ovalMirrorPivot = new THREE.Group()
    ovalMirrorPivot.position.set(0.14, 1.050, -0.375)
    ovalMirrorPivot.rotation.y = -0.18
    const ovalFrame = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.018, 48), carbonMat)
    ovalFrame.rotation.x = Math.PI * 0.5
    ovalFrame.scale.set(1.35, 1.0, 0.44)
    const ovalGlass = makeMirrorGlass(new THREE.CircleGeometry(0.078, 32), 0, 1)
    ovalGlass.scale.set(1.32, 0.42, 1)
    ovalGlass.position.z = 0.010
    const ovalRim = new THREE.Mesh(new THREE.TorusGeometry(0.0815, 0.0034, 12, 64), cabinMat('brushed', { color: '#4a4f58', metalness: 0.9 }, false))
    ovalRim.scale.set(1.35, 0.44, 1)
    ovalRim.position.z = 0.0095
    const om = createYard()
    om.ball([0, 0.040, -0.010], 0.0115, '#b9c0c9')
    om.rod([0, 0.050, -0.010], [0, 0.094, -0.004], 0.0065, '#8d949e', 0.0065, 20)
    om.box([0, 0.094, -0.004], [0.046, 0.008, 0.026], '#8d949e', 0.003)
    for (const s of [-1, 1]) om.rod([s * 0.016, 0.0885, -0.004], [s * 0.016, 0.0905, -0.004], 0.0040, '#e3e7ec', 0.0040, 6)
    ovalMirrorPivot.add(ovalFrame, ovalGlass, ovalRim, new THREE.Mesh(om.finish(), cabinMat('brushed', { vertexColors: true, metalness: 0.9 }, false)))
    group.add(ovalMirrorPivot)

    // 擋風玻璃頂部 APEX GT3 遮陽貼膜（緊貼前擋頂樑與傾斜角）
    const sunStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(1.08, 0.110),
      new THREE.MeshBasicMaterial({ map: getSunStripTex(), transparent: true, depthWrite: true, alphaTest: 0.4 })
    )
    sunStrip.position.set(0, 1.088, -0.345)
    sunStrip.rotation.x = 0.946
    group.add(sunStrip)

    // Button Box 上 4 顆橘色發光環形按鈕 + 4 支銀色撥桿開關 + 綠色換檔/狀態圓燈
    const buttonBoxGroup = new THREE.Group()
    buttonBoxGroup.position.set(0.055, 0.768, -0.47)
    buttonBoxGroup.rotation.set(-0.08, -0.18, 0)
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.138, 0.1035), new THREE.MeshStandardMaterial({ map: getSwitchPanelTex(), roughness: 0.42, metalness: 0.55 }))
    panel.position.z = 0.0103
    const bbMetal = createYard(), bbPlastic = createYard(), bbLamp = createYard()
    const ringCol = ['#ff9a2e', '#ff9a2e', '#37c8ff', '#37e07a']
    for (let i = 0; i < 4; i++) {
      const bx = -0.0462 + i * 0.0308
      // 上排：自照式按鍵（金屬圈、矽膠帽、細光環）
      bbMetal.ring([bx, 0.0225, 0.0115], 0.0098, 0.0017, '#b8bec7')
      bbLamp.ring([bx, 0.0225, 0.0122], 0.0074, 0.0008, ringCol[i])
      bbPlastic.rod([bx, 0.0225, 0.009], [bx, 0.0225, 0.0142], 0.0068, '#24262b', 0.0062, 24)
      // 下排：撥桿開關（六角螺帽＋錐形撥桿＋防誤觸護欄）
      bbMetal.rod([bx, -0.022, 0.0100], [bx, -0.022, 0.0135], 0.0062, '#aab1bb', 0.0062, 6)
      const up = i !== 3
      bbMetal.rod([bx, -0.022, 0.0125], [bx, -0.022 + (up ? 0.0085 : -0.0085), 0.0265], 0.0017, '#e3e7ec', 0.0030, 14)
      if (i < 3) for (const s of [-1, 1]) bbMetal.wire([[bx + s * 0.0095, -0.034, 0.010], [bx + s * 0.0095, -0.032, 0.024], [bx + s * 0.0095, -0.012, 0.024], [bx + s * 0.0095, -0.010, 0.010]], 0.0011, '#8d949e', 18, false, 8)
    }
    // 啟動鍵護蓋
    bbLamp.box([0.0462, -0.0135, 0.0165], [0.0165, 0.0035, 0.013], '#b01414', 0.0015, [0.5, 0, 0])
    const bbOff = [0.055, 0.768, -0.47]
    buttonBoxGroup.add(
      panel,
      new THREE.Mesh(bbMetal.finish(), cabinMat('brushed', { vertexColors: true, metalness: 0.9 }, false, bbOff)),
      new THREE.Mesh(bbPlastic.finish(), cabinMat('plastic', { vertexColors: true, metalness: 0 }, false, bbOff)),
      new THREE.Mesh(bbLamp.finish(), lampMat(1.5, 0.35))
    )
    group.add(buttonBoxGroup)
    // 換檔提示燈：小型嵌入式寶石燈，附金屬燈座
    const greenLampMat = new THREE.MeshStandardMaterial({ color: '#0f3d22', emissive: '#22c55e', emissiveIntensity: 0.9, roughness: 0.12 })
    const greenLamp = new THREE.Mesh(new THREE.SphereGeometry(0.0062, 20, 12), greenLampMat)
    greenLamp.scale.z = 0.55
    greenLamp.position.set(0.155, 0.8145, -0.478)
    metal.ring([0.155, 0.8145, -0.480], 0.0078, 0.0018, '#aab1bb')
    trim2.rod([0.155, 0.8145, -0.510], [0.155, 0.8145, -0.480], 0.0092, '#ffffff', 0.0092, 24)
    trim2.rod([0.155, 0.775, -0.535], [0.155, 0.850, -0.505], 0.009, '#ffffff', 0.009, 18) // 錶座支架

    group.add(greenLamp)

    // 右側圓形類比渦輪/油壓錶（256x256 刻度盤 + 實體 3D 指針）
    const gaugeCanvas = document.createElement('canvas')
    gaugeCanvas.width = 256; gaugeCanvas.height = 256
    const gg = gaugeCanvas.getContext('2d')
    gg.fillStyle = '#0b0c0f'
    gg.beginPath(); gg.arc(128, 128, 122, 0, Math.PI * 2); gg.fill()
    gg.strokeStyle = '#94a3b8'; gg.lineWidth = 8
    gg.beginPath(); gg.arc(128, 128, 118, 0, Math.PI * 2); gg.stroke()
    for (let t = 0; t <= 20; t++) {
      const a = Math.PI * 0.75 + (t / 20) * Math.PI * 1.5
      const r0 = t % 4 === 0 ? 86 : 96
      gg.strokeStyle = t >= 16 ? '#ef4444' : '#e2e8f0'
      gg.lineWidth = t % 4 === 0 ? 4 : 2
      gg.beginPath()
      gg.moveTo(128 + Math.cos(a) * r0, 128 + Math.sin(a) * r0)
      gg.lineTo(128 + Math.cos(a) * 108, 128 + Math.sin(a) * 108)
      gg.stroke()
    }
    gg.fillStyle = '#38bdf8'; gg.font = 'bold 20px system-ui,sans-serif'; gg.textAlign = 'center'
    gg.fillText('BOOST', 128, 184)
    const gaugeTex = new THREE.CanvasTexture(gaugeCanvas)
    gaugeTex.colorSpace = THREE.SRGBColorSpace
    const boostGaugeGroup = new THREE.Group()
    boostGaugeGroup.scale.setScalar(0.86)
    boostGaugeGroup.position.set(0.155, 0.862, -0.49)
    boostGaugeGroup.rotation.set(-0.08, -0.18, 0)
    const gaugeFace = new THREE.Mesh(
      new THREE.CircleGeometry(0.036, 48),
      new THREE.MeshStandardMaterial({ map: gaugeTex, emissiveMap: gaugeTex, emissive: '#ffffff', emissiveIntensity: 0.55, roughness: 0.55 })
    )
    const boostNeedle = new THREE.Group()
    const needleMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.0028, 0.026, 0.003),
      new THREE.MeshStandardMaterial({ color: '#ff5a2a', emissive: '#ff4a1c', emissiveIntensity: 0.9 })
    )
    needleMesh.position.y = 0.011
    boostNeedle.add(needleMesh)
    boostNeedle.position.z = 0.003
    const gaugeBezel = new THREE.Mesh(new THREE.TorusGeometry(0.0365, 0.0036, 12, 48), cabinMat('brushed', { color: '#9aa3ae', metalness: 0.9 }, false))
    const gaugeCup = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.034, 0.03, 40), cabinMat('carbon', { color: '#3a3f48', metalness: 0.1 }, false))
    gaugeCup.rotation.x = Math.PI * 0.5
    gaugeCup.position.z = -0.017
    const needleCap = new THREE.Mesh(new THREE.CylinderGeometry(0.0046, 0.0052, 0.004, 24), new THREE.MeshStandardMaterial({ color: '#15171b', roughness: 0.35 }))
    needleCap.rotation.x = Math.PI * 0.5
    needleCap.position.z = 0.0045
    // 凸面錶玻璃：只留反光
    const lensGeo = new THREE.SphereGeometry(0.075, 32, 10, 0, Math.PI * 2, 0, 0.49)
    lensGeo.rotateX(Math.PI * 0.5)
    lensGeo.translate(0, 0, -0.0615)
    const lens = new THREE.Mesh(lensGeo, new THREE.MeshStandardMaterial({ color: '#0a0c10', transparent: true, opacity: 0.10, roughness: 0.04, metalness: 0, depthWrite: false, blending: THREE.AdditiveBlending }))
    boostGaugeGroup.add(gaugeFace, boostNeedle, needleCap, gaugeBezel, gaugeCup, lens)
    group.add(boostGaugeGroup)

    // 右側序列式垂直排檔桿（紅色陽極底座＋黑色防滑握把，換檔前後撥動）
    const seqShifter = new THREE.Group()
    seqShifter.position.set(0.135, 0.67, -0.39)
    const sOff = [0.135, 0.67, -0.39]
    const sMetal = createYard(), sCarbon = createYard(), sGrip = createYard()
    // 車削鋁連桿（減重孔）→ 碳纖管 → 麂皮握把＋鋁蓋
    sMetal.box([0, 0.030, 0], [0.020, 0.062, 0.010], '#b3bac4', 0.003)
    for (const hy of [0.016, 0.032, 0.048]) sMetal.rod([0, hy, -0.0056], [0, hy, 0.0056], 0.0046, '#16181c', 0.0046, 20)
    sMetal.ring([0, 0.062, 0], 0.0098, 0.0028, '#c8ced6', [Math.PI / 2, 0, 0])
    sCarbon.rod([0, 0.060, 0], [0, 0.112, 0], 0.0085, '#ffffff', 0.0085, 24)
    sMetal.rod([0, 0.108, 0], [0, 0.114, 0], 0.0128, '#c8ced6', 0.0138, 28)
    sGrip.rod([0, 0.114, 0], [0, 0.146, 0], 0.0138, '#ffffff', 0.0168, 28)
    sGrip.rod([0, 0.146, 0], [0, 0.166, 0], 0.0168, '#ffffff', 0.0150, 28)
    sCarbon.rod([0, 0.166, 0], [0, 0.1695, 0], 0.0150, '#ffffff', 0.0128, 28)
    seqShifter.add(
      new THREE.Mesh(sMetal.finish(), cabinMat('brushed', { vertexColors: true, metalness: 0.9 }, false, sOff)),
      new THREE.Mesh(sCarbon.finish(), cabinMat('carbon', { color: '#4b5058', vertexColors: true, metalness: 0 }, false, sOff)),
      new THREE.Mesh(sGrip.finish(), cabinMat('alcantara', { color: '#2b2d33', vertexColors: true, metalness: 0 }, false, sOff))
    )
    // 排檔座（固定件）
    metal.box([0.135, 0.7385, -0.39], [0.074, 0.006, 0.094], '#4a4f58', 0.002, [0.22, -0.14, 0])
    for (let i = 0; i < 5; i++) trim2.ring([0.135, 0.743 + i * 0.0042, -0.39], 0.0225 - i * 0.0028, 0.0034, '#9a9da4', [Math.PI / 2, 0, 0]) // 伸縮防塵套
    group.add(seqShifter)

    // 10 顆弧形超轉換檔 LED 燈條（設於方向盤柱 DDU 上方，整體壓低不擋視線）
    const shiftLeds = []
    const ledGeo = new THREE.SphereGeometry(0.0040, 14, 10)
    ledGeo.scale(1, 1, 0.6)
    for (let i = 0; i < 10; i++) {
      const baseCol = i < 4 ? '#22c55e' : i < 7 ? '#eab308' : '#ef4444'
      const mat = new THREE.MeshStandardMaterial({ color: '#3a3d42', emissive: baseCol, emissiveIntensity: 0, roughness: 0.18 })
      const led = new THREE.Mesh(ledGeo, mat)
      const uLed = (i - 4.5) / 4.5
      led.position.set(DX + uLed * 0.072, 0.8645 - uLed * uLed * 0.001, -0.4568)
      group.add(led)
      shiftLeds.push(mat)
    }

    // 主駕駛座方向盤柱高對比 MoTeC DDU（512x288）
    const dduCanvas = document.createElement('canvas')
    dduCanvas.width = 512; dduCanvas.height = 288
    const dduCtx = dduCanvas.getContext('2d')
    const dduTex = new THREE.CanvasTexture(dduCanvas)
    dduTex.colorSpace = THREE.SRGBColorSpace
    const dduScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.165, 0.088),
      new THREE.MeshStandardMaterial({ color: '#1a1d22', map: dduTex, emissiveMap: dduTex, emissive: '#ffffff', emissiveIntensity: 0.8, roughness: 0.10 })
    )
    dduScreen.position.set(DX, 0.806, -0.478)
    dduScreen.rotation.x = -0.14
    group.add(dduScreen)
    yardDdu.box([DX, 0.8055, -0.4865], [0.186, 0.104, 0.014], '#ffffff', 0.005, [-0.14, 0, 0])
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) screw([DX + sx * 0.0875, 0.8055 + sy * 0.046, -0.4795 - sy * 0.0065], 0.0026)

    // 左側即時賽道地圖與即時排名平板（320x200）
    const tabletCanvas = document.createElement('canvas')
    tabletCanvas.width = 640; tabletCanvas.height = 400
    const tabletCtx = tabletCanvas.getContext('2d')
    const tabletTex = new THREE.CanvasTexture(tabletCanvas)
    tabletTex.colorSpace = THREE.SRGBColorSpace
    const tabletScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.160, 0.100),
      new THREE.MeshStandardMaterial({ color: '#1a1d22', map: tabletTex, emissiveMap: tabletTex, emissive: '#ffffff', emissiveIntensity: 0.8, roughness: 0.10 })
    )
    {
      const tp = tabAt(-0.006, 0.0035, 0.0060)
      tabletScreen.position.set(tp[0], tp[1], tp[2])
    }
    tabletScreen.rotation.set(-0.08, 0.36, 0)
    group.add(tabletScreen)

    // 上儀表台四輪胎溫/抓地力矩陣螢幕 + 右上藍色 Racelogic 單圈計時盒（256x96）
    const tireCanvas = document.createElement('canvas')
    tireCanvas.width = 384; tireCanvas.height = 216
    const tyreT = [64, 64, 62, 62]
    const tireCtx = tireCanvas.getContext('2d')
    const tireTex = new THREE.CanvasTexture(tireCanvas)
    tireTex.colorSpace = THREE.SRGBColorSpace
    const tireScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.124, 0.0698),
      new THREE.MeshStandardMaterial({ color: '#1a1d22', map: tireTex, emissiveMap: tireTex, emissive: '#ffffff', emissiveIntensity: 0.85, roughness: 0.24 })
    )
    {
      const tp = tyAt(0, 0, 0.0070)
      tireScreen.position.set(tp[0], tp[1], tp[2])
    }
    tireScreen.rotation.set(-0.20, -0.42, 0, 'YXZ')
    group.add(tireScreen)

    const vboxCanvas = document.createElement('canvas')
    vboxCanvas.width = 512; vboxCanvas.height = 192
    const vboxCtx = vboxCanvas.getContext('2d')
    const vboxTex = new THREE.CanvasTexture(vboxCanvas)
    vboxTex.colorSpace = THREE.SRGBColorSpace
    const vboxScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.108, 0.0405),
      new THREE.MeshStandardMaterial({ color: '#1a1d22', map: vboxTex, emissiveMap: vboxTex, emissive: '#ffffff', emissiveIntensity: 0.85, roughness: 0.25 })
    )
    vboxScreen.position.set(0.09, 0.832, -0.649)
    vboxScreen.rotation.set(-0.06, -0.08, 0)
    group.add(vboxScreen)

    // 擬真蝴蝶型編織碳纖維 GT3 方向盤（CNC 鋁合金保護環＋滾花旋鈕＋麂皮人體工學握把）
    const wheelHub = new THREE.Group()
    const wOff = [DX, 0.750, -0.35]
    wheelHub.position.set(wOff[0], wOff[1], wOff[2])
    wheelHub.rotation.x = -0.16

    const wheelShape = new THREE.Shape()
    wheelShape.moveTo(-0.098, 0.056)
    wheelShape.quadraticCurveTo(0, 0.072, 0.098, 0.056)
    wheelShape.quadraticCurveTo(0.132, 0.046, 0.132, 0.008)
    wheelShape.quadraticCurveTo(0.132, -0.046, 0.095, -0.058)
    wheelShape.quadraticCurveTo(0.048, -0.064, 0.024, -0.046)
    wheelShape.lineTo(-0.024, -0.046)
    wheelShape.quadraticCurveTo(-0.048, -0.064, -0.095, -0.058)
    wheelShape.quadraticCurveTo(-0.132, -0.046, -0.132, 0.008)
    wheelShape.quadraticCurveTo(-0.132, 0.046, -0.098, 0.056)

    const wheelBodyGeo = new THREE.ExtrudeGeometry(wheelShape, {
      depth: 0.018,
      bevelEnabled: true,
      bevelThickness: 0.003,
      bevelSize: 0.003,
      bevelSegments: 2,
      curveSegments: 14,
    })
    wheelBodyGeo.translate(0, 0, -0.009)
    const wheelBodyMat = cabinMat('carbon', { color: '#4b5058', metalness: 0 }, false, wOff)
    wheelHub.add(new THREE.Mesh(wheelBodyGeo, wheelBodyMat))

    // 正面 2x2 斜紋編織碳纖維貼面（正規化 UV 對應絲印字樣與六角螺絲）
    const faceGeo = new THREE.ShapeGeometry(wheelShape, 14)
    const fPos = faceGeo.attributes.position
    const fUv = new Float32Array(fPos.count * 2)
    for (let i = 0; i < fPos.count; i++) {
      fUv[i * 2] = (fPos.getX(i) + 0.132) / 0.264
      fUv[i * 2 + 1] = (fPos.getY(i) + 0.064) / 0.136
    }
    faceGeo.setAttribute('uv', new THREE.BufferAttribute(fUv, 2))
    const faceMat = cabinMat('carbon', { map: getGt3WheelFaceplateTex(), color: '#ffffff', metalness: 0 }, false, wOff)
    const faceMesh = new THREE.Mesh(faceGeo, faceMat)
    faceMesh.position.z = 0.0124
    wheelHub.add(faceMesh)

    // 左右人體工學打孔麂皮握把＋上方拇指支撐凸緣＋12 點鐘陽極紅定位環
    const gripMat = cabinMat('perforated', { color: '#2b2d33', metalness: 0, vertexColors: true }, false, wOff)
    const wy = createYard(), wMetal = createYard(), wPlastic = createYard(), wLamp = createYard()
    for (const s of [-1, 1]) {
      wy.wire([[s * 0.094, -0.062, -0.010], [s * 0.130, -0.030, 0.005], [s * 0.137, 0.000, 0.008], [s * 0.131, 0.028, 0.004], [s * 0.114, 0.050, -0.006], [s * 0.088, 0.058, -0.012]], 0.0172, '#ffffff', 30, false, 20)
      // 握把內側縫線（車隊色）
      for (let i = 0; i < 17; i++) {
        const a = -0.62 + (i / 16) * 1.24
        wPlastic.box([s * (0.1185 - 0.018 * a * a), a * 0.062, 0.0205 - 0.006 * a * a], [0.0048, 0.0011, 0.0011], col.hex, 0, [0, 0, s * (0.5 - a * 0.5)])
      }
    }
    // 12 點鐘定位帶：縫在麂皮上的色帶，不是金屬塊
    wPlastic.box([0, 0.0635, 0.000], [0.015, 0.0050, 0.0262], '#c01f1f', 0.002)
    // 中央快拆轂：車削鋁環＋六顆內六角螺絲
    wMetal.ring([0, 0.004, 0.0145], 0.0178, 0.0022, '#c3c9d1')
    wMetal.rod([0, 0.004, 0.010], [0, 0.004, 0.0150], 0.0165, '#4b515a', 0.0165, 40)
    wMetal.rod([0, 0.004, 0.0150], [0, 0.004, 0.0185], 0.0082, '#c3c9d1', 0.0074, 32)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6, bx = Math.cos(a) * 0.0122, by = 0.004 + Math.sin(a) * 0.0122
      wMetal.rod([bx, by, 0.0148], [bx, by, 0.0172], 0.0024, '#e3e7ec', 0.0022, 14)
      wMetal.rod([bx, by, 0.0170], [bx, by, 0.0174], 0.0012, '#15171a', 0.0012, 6)
    }
    for (const [bx, by] of [[-0.098, 0.046], [0.098, 0.046], [-0.094, -0.050], [0.094, -0.050], [-0.020, 0.056], [0.020, 0.056]]) {
      wMetal.rod([bx, by, 0.0120], [bx, by, 0.0142], 0.0030, '#d5dae1', 0.0026, 14)
      wMetal.rod([bx, by, 0.0140], [bx, by, 0.0144], 0.0014, '#15171a', 0.0014, 6)
    }
    // 矽膠按鍵：車削護圈內的圓頂鍵帽，白天靠材質本色、夜裡才看得出背光
    for (const [bx, by, bcol] of [
      [-0.066, 0.032, '#c01f1f'], [0.066, 0.032, '#c9760c'], [-0.076, -0.006, '#1769b0'],
      [0.076, -0.006, '#1c8a44'], [-0.042, -0.004, '#5b6470'], [0.042, -0.004, '#5b6470'],
    ]) {
      wMetal.ring([bx, by, 0.0138], 0.0076, 0.0016, '#b4bbc5')
      wPlastic.rod([bx, by, 0.0118], [bx, by, 0.0132], 0.0070, '#1a1c20', 0.0070, 24)
      wLamp.rod([bx, by, 0.0126], [bx, by, 0.0158], 0.0056, bcol, 0.0053, 24)
      wLamp.rod([bx, by, 0.0158], [bx, by, 0.0172], 0.0053, bcol, 0.0032, 24)
    }
    // 滾花旋鈕：以細齒做出真實的防滑紋
    for (const [rx, ry, rcol] of [[-0.042, -0.035, '#2c8fd0'], [0, -0.037, '#d08a1f'], [0.042, -0.035, '#2fa35a']]) {
      wMetal.rod([rx, ry, 0.0118], [rx, ry, 0.0150], 0.0108, '#8d949e', 0.0104, 36)
      wPlastic.rod([rx, ry, 0.0150], [rx, ry, 0.0240], 0.0080, '#34373d', 0.0076, 28)
      for (let i = 0; i < 22; i++) {
        const a = (i / 22) * Math.PI * 2
        wPlastic.box([rx + Math.cos(a) * 0.0080, ry + Math.sin(a) * 0.0080, 0.0193], [0.0011, 0.0011, 0.0080], '#2b2e33', 0, [0, 0, a])
      }
      wMetal.rod([rx, ry, 0.0238], [rx, ry, 0.0246], 0.0064, rcol, 0.0060, 28)
      wLamp.box([rx, ry + 0.0040, 0.0248], [0.0013, 0.0060, 0.0008], '#f4f7fa', 0)
    }
    for (const s of [-1, 1]) {
      wMetal.rod([s * 0.095, 0.009, 0.0120], [s * 0.095, 0.023, 0.0120], 0.0062, '#6f7680', 0.0062, 24)
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI
        wMetal.box([s * 0.095 + Math.cos(a) * 0.0062, 0.016, 0.0120 + Math.sin(a) * 0.0062], [0.0009, 0.0125, 0.0009], '#c3c9d1', 0)
      }
    }
    wheelHub.add(
      new THREE.Mesh(wy.finish(), gripMat),
      new THREE.Mesh(wMetal.finish(), cabinMat('brushed', { vertexColors: true, metalness: 0.9 }, false, wOff)),
      new THREE.Mesh(wPlastic.finish(), cabinMat('plastic', { vertexColors: true, metalness: 0 }, false, wOff)),
      new THREE.Mesh(wLamp.finish(), lampMat(0.28, 0.42))
    )

    // 獨立可動左右鋁合金換檔撥片
    const paddleMat = cabinMat('carbon', { color: '#565b64', metalness: 0 }, false, wOff)
    const paddleL = new THREE.Mesh(makeRoundedBoxGeo(0.056, 0.044, 0.006, 0.002, 1), paddleMat)
    paddleL.position.set(-0.088, 0, -0.022)
    const paddleR = new THREE.Mesh(makeRoundedBoxGeo(0.056, 0.044, 0.006, 0.002, 1), paddleMat)
    paddleR.position.set(0.088, 0, -0.022)
    wheelHub.add(paddleL, paddleR)
    group.add(wheelHub)

    // 貼合前擋傾斜角的修長 GT3 雨刷（總展長 0.51m，大扇形掃過主駕駛視線）
    const wiperMount = new THREE.Group()
    wiperMount.position.set(-0.08, 0.760, -0.825)
    wiperMount.rotation.x = 0.946
    const wiperPivot = new THREE.Group()
    wiperPivot.add(makeWiperMesh())
    wiperPivot.position.z = -0.010 // 貼近玻璃，避免與玻璃面上的水脊產生視差； 雨刷在玻璃外側
    wiperMount.add(wiperPivot)
    group.add(wiperMount)

    // 車窗標記面片：不上色，只把畫面 alpha 寫成 0（＝玻璃）；水珠、塵痕由後製依玻璃平面座標計算。
    // 有深度測試，方向盤、儀表、防滾籠會擋掉標記，所以車內永遠不會出現水紋。
    const glassMarkMat = makeGlassMarkMat()
    // 標籤與接觸陰影：併成單一面片網格
    const dPos = [], dNrm = [], dUv = [], dIdx = []
    const decal = (key, p, size, rot = [0, 0, 0], order = 'YXZ') => {
      const r = CAB_DECALS[key], q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rot[0], rot[1], rot[2], order)), b = dPos.length / 3
      const nv = new THREE.Vector3(0, 0, 1).applyQuaternion(q)
      for (const [cx, cy] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) {
        const v = new THREE.Vector3(cx * size[0], cy * size[1], 0).applyQuaternion(q)
        dPos.push(v.x + p[0], v.y + p[1], v.z + p[2])
        dNrm.push(nv.x, nv.y, nv.z)
        dUv.push((r[0] + (cx + 0.5) * r[2]) / 1024, 1 - (r[1] + (0.5 - cy) * r[3]) / 512)
      }
      dIdx.push(b, b + 1, b + 2, b, b + 2, b + 3)
    }
    const flat = -Math.PI / 2 + 0.10, conFlat = -Math.PI / 2 + 0.22
    decal('shadow', [0.205, 0.7702, -0.665], [0.20, 0.13], [flat, 0, 0])
    decal('shadow', [0.365, 0.7700, -0.625], [0.24, 0.13], [flat, 0, 0])
    decal('shadow', conAt(-0.022, 0.0962, 0.055), [0.13, 0.15], [conFlat, -0.14, 0])
    decal('shadow', conAt(0.070, 0.0962, 0.050), [0.080, 0.080], [conFlat, -0.14, 0])
    decal('bias', conAt(0.070, 0.0965, 0.048), [0.074, 0.074], [conFlat, -0.14, 0])
    decal('gear', conAt(-0.080, 0.0965, 0.075), [0.022, 0.044], [conFlat, -0.14, 0])
    decal('fire', [0.381, 0.7495, -0.5205], [0.070, 0.0300])
    decal('fuse', [0.496, 0.728, -0.5206], [0.126, 0.0625])
    decal('timer', [0.0880, 0.8075, -0.6478], [0.040, 0.0058], [-0.06, -0.08, 0], 'XYZ')
    decal('unit', tabAt(-0.006, -0.0555, 0.0062), [0.050, 0.0078], tabRot, 'XYZ')
    for (const s of [-1, 1]) {
      const c = lerp3([s * 0.56, 0.71, -0.72], [s * 0.49, 1.135, -0.33], 0.29)
      decal('cage', [c[0] - s * 0.004, c[1] + 0.018, c[2] + 0.0185], [0.034, 0.0085], [-0.74, 0, s > 0 ? 1.50 : -1.50])
      decal('door', [s * 0.5742, 0.640, -0.02], [0.17, 0.056], [0, -s * Math.PI / 2, 0])
      decal('tag', [s * 0.5738, 0.660, -0.28], [0.052, 0.026], [0, -s * Math.PI / 2, 0])
    }
    const dGeo = new THREE.BufferGeometry()
    dGeo.setAttribute('position', new THREE.Float32BufferAttribute(dPos, 3))
    dGeo.setAttribute('normal', new THREE.Float32BufferAttribute(dNrm, 3))
    dGeo.setAttribute('uv', new THREE.Float32BufferAttribute(dUv, 2))
    dGeo.setIndex(dIdx)
    group.add(
      new THREE.Mesh(tub.finish(), alcantaraMat),
      new THREE.Mesh(shell.finish(), cabinCarbonMat),
      new THREE.Mesh(trim.finish(), cabinPlasticMat),
      new THREE.Mesh(weave.finish(), cabinMat('weave', { color: '#3a3d44', vertexColors: true, metalness: 0 })),
      new THREE.Mesh(dGeo, new THREE.MeshStandardMaterial({ map: getCabDecalTex(), transparent: true, depthWrite: false, roughness: 0.6, metalness: 0, envMapIntensity: 0.4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })),
      new THREE.Mesh(metal.finish(), cabinMat('brushed', { vertexColors: true, metalness: 0.9 })),
      new THREE.Mesh(trim2.finish(), cabinPlasticMat),
      new THREE.Mesh(yardDdu.finish(), cabinPlasticMat),
      new THREE.Mesh(lamps.finish(), lampMat(0.35, 0.35))
    )
    const windshieldRainMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.14, 0.64), glassMarkMat)
    windshieldRainMesh.position.set(0, 0.945, -0.565)
    windshieldRainMesh.rotation.x = 0.946
    windshieldRainMesh.renderOrder = 60
    const sideWindowRainMesh = new THREE.Group()
    for (const sx of [-1, 1]) {
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.46), glassMarkMat)
      pane.position.set(sx * 0.625, 0.93, -0.16)
      pane.rotation.y = sx > 0 ? -Math.PI * 0.5 : Math.PI * 0.5
      pane.renderOrder = 60
      sideWindowRainMesh.add(pane)
    }
    group.add(windshieldRainMesh, sideWindowRainMesh)
    const _glassM = new THREE.Matrix4()
    // 螢幕座標 → 玻璃平面座標（單應性矩陣），後製用它把水珠釘在玻璃上
    function projectGlass(cam, out) {
      const panes = [windshieldRainMesh, sideWindowRainMesh.children[0], sideWindowRainMesh.children[1]]
      cam.updateMatrixWorld(true)
      for (let i = 0; i < 3; i++) {
        panes[i].updateWorldMatrix(true, false)
        const e = _glassM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).multiply(panes[i].matrixWorld).elements
        out[i].set(e[0], e[4], e[12], e[1], e[5], e[13], e[3], e[7], e[15]).invert()
      }
    }

    let dduTick = 0
    return {
      group,
      wheelHub,
      wiperPivot,
      windshieldRainMesh,
      sideWindowRainMesh,
      projectGlass,
      paddleL,
      paddleR,
      seqShifter,
      boostNeedle,
      greenLampMat,
      updateDdu(kmh, gear, rpm, nitro, lap, laps, bestMs, extra) {
        const ratio = Math.max(0, Math.min(1, (rpm - 2600) / 5800))
        const litN = Math.round(ratio * 10)
        const flashOn = rpm > 8050 ? (Math.floor(performance.now() / 80) % 2 === 0) : true
        for (let i = 0; i < 10; i++) {
          shiftLeds[i].emissiveIntensity = (i < litN && flashOn) ? 4.2 : 0.0
        }
        greenLampMat.emissiveIntensity = rpm > 7600 ? 5.0 : 2.2
        boostNeedle.rotation.z = Math.PI * 0.72 - ratio * Math.PI * 1.44
        dduTick++
        if (dduTick % 3 !== 0) return
        const ex = extra || {}

        // 1. 高對比主 MoTeC DDU (512x288)
        const g = dduCtx
        g.fillStyle = '#05070a'
        g.fillRect(0, 0, 512, 288)
        // 頂部轉速條：刻度＋漸進色塊
        for (let i = 0; i < 40; i++) {
          const on = i < Math.round(ratio * 40)
          g.fillStyle = on ? (i >= 34 ? '#ff3b30' : i >= 26 ? '#ffc021' : '#27d867') : '#181c22'
          g.fillRect(12 + i * 12.3, 12, 9.6, 22)
        }
        g.strokeStyle = '#2a3038'
        g.lineWidth = 2
        g.beginPath()
        g.moveTo(0, 46); g.lineTo(512, 46)
        g.moveTo(176, 46); g.lineTo(176, 226)
        g.moveTo(336, 46); g.lineTo(336, 226)
        g.moveTo(0, 226); g.lineTo(512, 226)
        g.stroke()
        g.textBaseline = 'middle'
        // 中：檔位；左：車速；右：圈數與轉速
        g.textAlign = 'center'
        g.fillStyle = ratio > 0.93 ? '#ff5147' : '#ffffff'
        g.font = '900 168px system-ui,sans-serif'
        g.fillText(String(gear), 256, 144)
        g.fillStyle = '#ffffff'
        g.font = '800 74px system-ui,sans-serif'
        g.fillText(String(kmh), 88, 108)
        g.fillStyle = '#8b96a5'
        g.font = '700 20px system-ui,sans-serif'
        g.fillText('km/h', 88, 156)
        g.fillStyle = '#56c7ff'
        g.font = '700 26px ui-monospace,monospace'
        g.fillText(String(rpm), 88, 198)
        g.fillStyle = '#8b96a5'
        g.font = '700 20px system-ui,sans-serif'
        g.fillText('LAP', 424, 68)
        g.fillText('BEST', 424, 148)
        g.fillStyle = '#ffffff'
        g.font = '800 42px system-ui,sans-serif'
        g.fillText(lap + '/' + laps, 424, 104)
        g.fillStyle = '#d38bff'
        g.font = '700 27px ui-monospace,monospace'
        g.fillText(bestMs ? formatMs(bestMs) : '--:--', 424, 188)
        const badges = [
          ['ABS', ex.absActive, '#ff3b30'],
          ['TC', ex.tcActive, '#ffb020'],
          ['AQUA', (ex.aquaFactor || 0) > 0.16, '#2aa8ff'],
        ]
        for (let i = 0; i < 3; i++) {
          const b = badges[i]
          g.fillStyle = b[1] ? b[2] : '#12161b'
          g.fillRect(12 + i * 98, 238, 88, 38)
          g.fillStyle = b[1] ? '#05070a' : '#6b7684'
          g.font = '800 20px system-ui,sans-serif'
          g.fillText(b[0], 56 + i * 98, 258)
        }
        g.fillStyle = '#8b96a5'
        g.font = '700 18px system-ui,sans-serif'
        g.fillText('N2O', 334, 258)
        g.fillStyle = '#12161b'
        g.fillRect(362, 246, 138, 22)
        g.fillStyle = '#2aa8ff'
        g.fillRect(362, 246, 138 * Math.max(0, Math.min(1, (nitro || 0) / 100)), 22)
        dduTex.needsUpdate = true

        // 2. 左側即時賽道地圖與排名平板 (320x200)
        const tg = tabletCtx
        tg.setTransform(2, 0, 0, 2, 0, 0)
        tg.fillStyle = '#070a0e'
        tg.fillRect(0, 0, 320, 200)
        tg.fillStyle = '#10151c'
        tg.fillRect(0, 0, 320, 24)
        tg.fillStyle = '#1b222c'
        tg.fillRect(187, 24, 1, 176)
        tg.textBaseline = 'middle'
        tg.textAlign = 'left'
        tg.fillStyle = '#8d99a8'
        tg.font = '700 11px system-ui,sans-serif'
        tg.fillText('STANDINGS', 8, 13)
        tg.fillText('TRACK', 196, 13)
        tg.textAlign = 'right'
        tg.fillStyle = '#27d867'
        tg.fillText('GPS', 312, 13)
        const racers = ex.racers || []
        const lead = racers[0]
        for (let i = 0; i < Math.min(6, racers.length); i++) {
          const r = racers[i]
          const yRow = 39 + i * 28
          tg.fillStyle = r.isMe ? '#0f3550' : i % 2 ? '#0b0f14' : '#0e131a'
          tg.fillRect(4, yRow - 12, 179, 25)
          tg.fillStyle = r.isMe ? '#38bdf8' : i === 0 ? '#f2b632' : '#2b3440'
          tg.fillRect(4, yRow - 12, 24, 25)
          tg.textAlign = 'center'
          tg.fillStyle = r.isMe || i === 0 ? '#071018' : '#dbe3ec'
          tg.font = '900 15px system-ui,sans-serif'
          tg.fillText(String(i + 1), 16, yRow + 1)
          tg.textAlign = 'left'
          tg.fillStyle = r.isMe ? '#ffffff' : '#cfd8e2'
          tg.font = '700 13px system-ui,sans-serif'
          tg.fillText(String(r.name || '').replace(/^AI-/, '').slice(0, 6), 35, yRow + 1)
          tg.textAlign = 'right'
          tg.fillStyle = r.isMe ? '#9bdcff' : '#8d99a8'
          tg.font = '700 12px ui-monospace,monospace'
          const gap = lead ? Math.max(0, (lead.totalZ || 0) - (r.totalZ || 0)) / 2000 : 0
          tg.fillText(i === 0 ? 'LEAD' : '+' + Math.min(99.9, gap).toFixed(1), 179, yRow + 1)
        }
        if (activeTrack && activeTrack.samplePts && activeTrack.mapCenter) {
          const pts = activeTrack.samplePts
          const mc = activeTrack.mapCenter
          const mapOx = 254, mapOy = 112, mapScale = mc.scale * 1.0
          tg.strokeStyle = '#2b3644'
          tg.lineWidth = 8
          tg.beginPath()
          for (let i = 0; i < pts.length; i += 4) {
            const px = mapOx + (pts[i].x - mc.x) * mapScale
            const py = mapOy + (pts[i].z - mc.z) * mapScale
            if (i === 0) tg.moveTo(px, py); else tg.lineTo(px, py)
          }
          tg.closePath()
          tg.stroke()
          tg.strokeStyle = '#dfe7f0'
          tg.lineWidth = 2.5
          tg.stroke()
          for (const r of racers) {
            const ru = (((r.totalZ || 0) % activeTrack.trackLength) + activeTrack.trackLength) % activeTrack.trackLength / activeTrack.trackLength
            const idx = Math.floor(ru * (pts.length - 1))
            const rp = pts[idx]
            if (rp) {
              tg.fillStyle = r.isMe ? '#38bdf8' : '#ffb020'
              tg.beginPath()
              tg.arc(mapOx + (rp.x - mc.x) * mapScale, mapOy + (rp.z - mc.z) * mapScale, r.isMe ? 5.5 : 3.5, 0, Math.PI * 2)
              tg.fill()
            }
          }
        }
        tabletTex.needsUpdate = true

        // 3. 上儀表台四輪胎抓地矩陣 (160x96)
        const tr = tireCtx
        const wL = ex.waterL || 0, wR = ex.waterR || 0
        tr.setTransform(2, 0, 0, 2, 0, 0)
        tr.fillStyle = '#070a0e'
        tr.fillRect(0, 0, 192, 108)
        tr.textBaseline = 'middle'
        tr.textAlign = 'center'
        tr.fillStyle = '#8d99a8'
        tr.font = '700 10px system-ui,sans-serif'
        tr.fillText('TYRE °C', 96, 10)
        // 俯視車身輪廓
        tr.strokeStyle = '#44505f'
        tr.lineWidth = 1.5
        tr.beginPath()
        tr.moveTo(86, 22); tr.quadraticCurveTo(96, 17, 106, 22)
        tr.lineTo(109, 46); tr.lineTo(107, 66); tr.lineTo(110, 92); tr.lineTo(82, 92); tr.lineTo(85, 66); tr.lineTo(83, 46)
        tr.closePath()
        tr.stroke()
        tr.strokeRect(88, 46, 16, 19)
        for (let i = 0; i < 4; i++) {
          const left = i % 2 === 0, front = i < 2
          const wv = left ? wL : wR
          // 胎溫：隨車速、側向 G 與打滑上升，碰水下降（平滑逼近）
          const want = 62 + Math.min(1, kmh / 240) * 20 + Math.max(0, (ex.latG || 0) * (left ? 7 : -7)) + (ex.skidding ? 14 : 0) + (front ? 3 : 0) - wv * 24 - (ex.isWet ? 12 : 0)
          tyreT[i] += (want - tyreT[i]) * 0.02
          const T = tyreT[i]
          const c = T < 62 ? '#3aa9f5' : T < 92 ? '#2fd06b' : T < 104 ? '#f2b632' : '#ff4b3e'
          const x = left ? 64 : 114, y = front ? 24 : 66
          for (let k = 0; k < 3; k++) {
            tr.globalAlpha = k === 1 ? 1 : 0.72
            tr.fillStyle = c
            tr.fillRect(x + k * 5, y, 4, 24)
          }
          tr.globalAlpha = 1
          tr.textAlign = left ? 'right' : 'left'
          tr.fillStyle = '#ffffff'
          tr.font = '800 19px system-ui,sans-serif'
          tr.fillText(String(Math.round(T)), left ? 56 : 137, y + 8)
          tr.fillStyle = '#8d99a8'
          tr.font = '700 10px ui-monospace,monospace'
          tr.fillText((1.55 + T * 0.0042).toFixed(2) + ' bar', left ? 56 : 137, y + 22)
        }
        tireTex.needsUpdate = true

        // 4. 上儀表台藍色 Racelogic 單圈計時盒 (256x96)
        const vg = vboxCtx
        vg.setTransform(2, 0, 0, 2, 0, 0)
        vg.fillStyle = '#04060a'
        vg.fillRect(0, 0, 256, 96)
        vg.fillStyle = '#f2b632'
        vg.fillRect(8, 8, 58, 46)
        vg.textBaseline = 'middle'
        vg.textAlign = 'center'
        vg.fillStyle = '#0a0c10'
        vg.font = '900 34px system-ui,sans-serif'
        vg.fillText('P' + (ex.rank || 1), 37, 33)
        vg.textAlign = 'right'
        vg.fillStyle = '#ffffff'
        vg.font = '800 29px ui-monospace,monospace'
        vg.fillText(formatMs(ex.lapElapsedMs || 0), 248, 32)
        vg.fillStyle = '#1b222c'
        vg.fillRect(8, 62, 240, 1)
        vg.textAlign = 'left'
        vg.fillStyle = ex.isWet ? '#4fc3ff' : '#35d873'
        vg.font = '800 17px system-ui,sans-serif'
        vg.fillText(ex.isWet ? 'WET' : 'DRY', 10, 79)
        const grip = ex.isWet ? Math.round((1 - (ex.aquaFactor || 0) * 0.5) * 78) : 100
        vg.fillStyle = '#1b222c'
        vg.fillRect(58, 73, 132, 11)
        vg.fillStyle = ex.isWet ? '#4fc3ff' : '#35d873'
        vg.fillRect(58, 73, 1.32 * grip, 11)
        vg.textAlign = 'right'
        vg.fillStyle = '#cfd8e2'
        vg.fillText(grip + '%', 248, 79)
        vboxTex.needsUpdate = true
      },
    }
  }

  // ── 對手車零件合併：約 70 個 mesh 依材質收斂，外觀不變、大幅減少 Draw Call ──
  // 純色 Standard 材質的差異（顏色／粗糙度／金屬度）烘進頂點屬性，全部對手車共用同一材質
  let carPartsMat = null
  function getCarPartsMat() {
    if (carPartsMat) return carPartsMat
    carPartsMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 })
    carPartsMat.userData.shared = true
    carPartsMat.onBeforeCompile = (sh) => {
      wxAttach(sh) // LIGHT-WX
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aRoughMetal;\nvarying vec2 vRoughMetal;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoughMetal = aRoughMetal;')
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vRoughMetal;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRoughMetal.x;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vRoughMetal.y;')
    }
    carPartsMat.customProgramCacheKey = () => 'car-parts'
    return carPartsMat
  }
  function isBakeableCarMat(m) {
    return Boolean(
      m.isMeshStandardMaterial && !m.isMeshPhysicalMaterial && !m.transparent && !m.map &&
      m.side === THREE.FrontSide && m.emissive.getHex() === 0
    )
  }
  function collapseMeshes(container) {
    const buckets = new Map()
    const retired = new Set()
    const visit = (node, parentMat) => {
      for (const o of node.children) {
        o.updateMatrix()
        const rel = new THREE.Matrix4().multiplyMatrices(parentMat, o.matrix)
        if (o.isMesh) {
          const bake = isBakeableCarMat(o.material)
          const key = (bake ? 'parts' : o.material.uuid) + (o.castShadow ? ':s' : '')
          if (!buckets.has(key)) buckets.set(key, { bake, mat: o.material, cast: o.castShadow, items: [] })
          buckets.get(key).items.push({ mesh: o, rel })
        }
        visit(o, rel)
      }
    }
    visit(container, new THREE.Matrix4())
    const v = new THREE.Vector3()
    const nm = new THREE.Matrix3()
    const merged = []
    for (const { bake, mat, cast, items } of buckets.values()) {
      const pos = [], nrm = [], uv = [], col = [], rm = [], idx = []
      for (const { mesh, rel } of items) {
        const g = mesh.geometry
        const { position, normal, uv: gUv, color } = g.attributes
        const base = pos.length / 3
        nm.getNormalMatrix(rel)
        for (let i = 0; i < position.count; i++) {
          v.fromBufferAttribute(position, i).applyMatrix4(rel)
          pos.push(v.x, v.y, v.z)
          v.fromBufferAttribute(normal, i).applyMatrix3(nm).normalize()
          nrm.push(v.x, v.y, v.z)
          if (bake) {
            const c = mesh.material.color
            const vc = mesh.material.vertexColors && color
            col.push(c.r * (vc ? color.getX(i) : 1), c.g * (vc ? color.getY(i) : 1), c.b * (vc ? color.getZ(i) : 1))
            rm.push(mesh.material.roughness, mesh.material.metalness)
          } else {
            uv.push(gUv ? gUv.getX(i) : 0, gUv ? gUv.getY(i) : 0)
          }
        }
        const n = g.index ? g.index.count : position.count
        for (let i = 0; i < n; i++) idx.push(base + (g.index ? g.index.getX(i) : i))
        if (bake) retired.add(mesh.material)
      }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
      if (bake) {
        geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
        geo.setAttribute('aRoughMetal', new THREE.Float32BufferAttribute(rm, 2))
      } else {
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
      }
      geo.setIndex(idx)
      const out = new THREE.Mesh(geo, bake ? getCarPartsMat() : mat)
      out.castShadow = cast
      merged.push(out)
    }
    container.traverse((o) => { if (o.isMesh) o.geometry.dispose() })
    for (const m of retired) m.dispose()
    container.clear()
    if (merged.length) container.add(...merged)
  }
  // 後輪不轉向且同軸同速 → 兩輪併為一根軸；前輪各自保留轉向樞軸
  function compactOpponentCar(root, bodyTilt, wheels, frontPivots) {
    const rearFixed = new THREE.Group()
    const rearAxle = new THREE.Group()
    for (const pivot of wheels.map((w) => w.parent)) {
      if (frontPivots.includes(pivot)) continue
      const spin = wheels.find((w) => w.parent === pivot)
      rearAxle.position.set(0, pivot.position.y, pivot.position.z)
      spin.position.x = pivot.position.x
      rearAxle.add(spin)
      rearFixed.add(pivot)
    }
    collapseMeshes(bodyTilt)
    collapseMeshes(rearAxle)
    collapseMeshes(rearFixed)
    root.add(rearAxle, rearFixed)
    const frontSpins = wheels.filter((w) => frontPivots.includes(w.parent))
    for (const spin of frontSpins) {
      const pivot = spin.parent
      pivot.remove(spin)
      collapseMeshes(pivot)
      collapseMeshes(spin)
      pivot.add(spin)
    }
    return [...frontSpins, rearAxle]
  }

  // 車身雨水：水珠、順風水痕與撞擊碎水，全部以車身座標計算；雨停時整段跳過
  const carRainU = {
    uCarRain: { value: new THREE.Vector4(0, 0, 0, 0) }, // 時間、附著水量、雨勢、車速比
    uCarRainLit: { value: 0.5 },
  }
  const CAR_RAIN_DECL = [
    'uniform vec4 uCarRain;',
    'uniform float uCarRainLit;',
    'uniform mat3 normalMatrix;',
    'varying vec3 vCarN;',
    'float crH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
    // 附著水珠：xy 為坡度、z 為遮罩
    'vec3 crBeads(vec2 p, float cell, float amt, float px) {',
    '  vec2 g = p / cell, id = floor(g);',
    '  float born = floor(uCarRain.x * 0.35 + crH(id) * 9.0);',
    '  float a = crH(id + born * 0.37), b = crH(id * 1.7 + born * 0.71);',
    '  vec2 q = fract(g) - 0.5 - (vec2(a, b) - 0.5) * 0.5;',
    '  q.y /= 1.0 + 1.1 * uCarRain.w * b;',
    '  float r = 0.14 + 0.20 * a, d = length(q) / r;',
    '  float m = step(crH(id + 7.7 + born), amt) * (1.0 - smoothstep(0.80, 1.05, d)) * (1.0 - smoothstep(0.16, 0.42, px / cell));',
    '  return vec3(q / r * m, m);',
    '}',
    // 被風推著走的水痕（風向為 +y）
    'vec3 crRuns(vec2 p, float w, float amt, float px) {',
    '  float col = floor(p.x / w), a = crH(vec2(col, 3.1)), b = crH(vec2(col, 8.3));',
    '  float t = uCarRain.x * (0.10 + 0.12 * a + (0.9 + 0.8 * b) * uCarRain.w) + b * 11.0;',
    '  float y = p.y / 1.5 + 2.0 + a, hy = fract(y - t);',
    '  float n = floor(y - t);',
    '  float x = p.x - (col + 0.5) * w - (crH(vec2(col, n)) - 0.5) * w * 0.5 - 0.006 * sin(p.y * 21.0 + a * 30.0) - 0.003 * sin(p.y * 57.0);',
    '  float on = step(crH(vec2(col + 0.5, n)), amt);',
    '  float tail = smoothstep(0.62, 1.0, hy);',
    '  float wid = 0.0018 + 0.0042 * tail * tail;',
    '  float m = on * step(0.62, hy) * tail * (1.0 - smoothstep(wid * 0.6, wid * 1.2, abs(x))) * (1.0 - smoothstep(0.004, 0.012, px));',
    '  return vec3(x / wid * m, 0.0, m);',
    '}',
    // 雨點撞擊：約 0.18 秒的白色碎冠，順風偏移拉長
    'vec3 crHits(vec2 p, float cell, float hz, float dens, float px) {',
    '  vec2 g = p / cell, id = floor(g);',
    '  float a = crH(id + 31.0), b = crH(id + 57.0), f = hz * (0.75 + 0.5 * a);',
    '  float t = uCarRain.x * f + b * 17.0, n = mod(floor(t), 512.0), sec = fract(t) / f;',
    '  if (sec > 0.18 || crH(id + n * 0.517) > dens) return vec3(0.0);',
    '  float k = sec / 0.18, e = crH(id * 1.3 + n * 0.291);',
    '  vec2 q = (fract(g) - 0.5 - (vec2(e, crH(id + n * 0.77)) - 0.5) * 0.5) * cell;',
    '  q.y -= k * 0.030 * uCarRain.w;',
    '  q.y /= 1.0 + (0.4 + 3.2 * k) * uCarRain.w;',
    '  float d = length(q), size = cell * (0.07 + 0.20 * e * e);',
    '  float sc = (atan(q.y, q.x) / 6.28318 + 0.5) * 11.0, si = floor(sc);',
    '  vec2 sk = id * 0.37 + n * 0.213;',
    '  float jag = mix(crH(sk + mod(si, 11.0) * 1.71), crH(sk + mod(si + 1.0, 11.0) * 1.71), smoothstep(0.0, 1.0, fract(sc)));',
    '  jag *= jag;',
    '  float r = size * (0.15 + 0.85 * sqrt(k)) * (0.45 + 0.95 * jag), w = max(size * 0.15, px * 0.7);',
    '  float m = exp(-pow((d - r) / w, 2.0)) * smoothstep(0.05, 0.6, jag) + (1.0 - smoothstep(0.0, size * 0.4, d)) * (1.0 - smoothstep(0.0, 0.4, k));',
    '  m = clamp(m, 0.0, 1.0) * (1.0 - smoothstep(0.35, 1.0, k)) * (1.0 - smoothstep(0.10, 0.30, px / cell));',
    '  return vec3(q / max(d, 1e-5) * m, m);',
    '}',
  ].join('\n')
  const CAR_RAIN_BODY = [
    '{',
    '  // 導數不可放在分支內',
    '  float top = smoothstep(0.35, 0.70, vCarN.y);',
    '  vec2 cp = vec2(top > 0.5 ? vCarP.x : vCarP.y * 1.3 + 5.0, vCarP.z);',
    '  float px = max(length(dFdx(vCarP)), length(dFdy(vCarP)));',
    '  if (uCarRain.y > 0.01) {',
    '    float up = 0.35 + 0.65 * top;',
    '    vec3 b1 = crBeads(cp, 0.021, 0.50 * uCarRain.y * up, px), b2 = crBeads(cp + 3.7, 0.0105, 0.62 * uCarRain.y, px);',
    '    vec3 w = b1.z > 0.04 ? b1 : b2;',
    '    vec3 ru = crRuns(cp, 0.060, 0.75 * uCarRain.y, px);',
    '    if (ru.z > w.z) w = ru;',
    '    float mist = 0.0;',
    '    if (uCarRain.z > 0.01) {',
    '      float hz = 1.9 + 1.4 * uCarRain.w, dn = (0.22 + 0.38 * uCarRain.z) * up;',
    '      vec3 h1 = crHits(cp + 1.1, 0.105, hz, dn, px), h2 = crHits(cp + 6.3, 0.058, hz * 1.3, dn, px);',
    '      if (h2.z > h1.z) h1 = h2;',
    '      w = mix(w, h1, h1.z);',
    '      mist = h1.z;',
    '    }',
    '    vec3 axA = top > 0.5 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);',
    '    vec3 bend = normalMatrix * (axA * w.x + vec3(0.0, 0.0, 1.0) * w.y);',
    '    normal = normalize(normal + bend * 0.55);',
    '    #ifdef USE_CLEARCOAT',
    '      clearcoatNormal = normalize(clearcoatNormal + bend * 0.75);',
    '    #endif',
    '    roughnessFactor = mix(roughnessFactor, 0.12, clamp(w.z, 0.0, 1.0) * 0.7);',
    '    diffuseColor.rgb *= 1.0 - 0.22 * w.z * smoothstep(0.5, 1.0, length(w.xy));',
    '    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.86, 0.92), mist * 0.5);',
    '    totalEmissiveRadiance += vec3(0.86, 0.94, 1.0) * uCarRainLit * mist * 0.35;',
    '  }',
    '}',
  ].join('\n')
  function carRainPatch(sh) {
    Object.assign(sh.uniforms, carRainU)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCarP;\nvarying vec3 vCarN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCarP = position;\nvCarN = normal;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCarP;\n' + CAR_RAIN_DECL)
      .replace('#include <clearcoat_normal_fragment_maps>', '#include <clearcoat_normal_fragment_maps>\n' + CAR_RAIN_BODY)
  }

  // 玩家車上跳起的碎水：每點自帶落點與週期，拋物線在頂點著色器計算，一次繪製
  function createBodySplash(heightAt) {
    const N = 420, pos = new Float32Array(N * 3), rnd = new Float32Array(N * 4)
    for (let i = 0; i < N; i++) {
      const k = Math.floor(i / 3) // 三顆一組從同一落點彈開
      const h = (s) => { const v = Math.sin(k * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v) }
      const x = (h(1) - 0.5) * 1.5, z = -2.1 + h(2) * 3.9
      pos[i * 3] = x; pos[i * 3 + 1] = heightAt(x, z) + 0.006; pos[i * 3 + 2] = z
      rnd[i * 4] = h(3); rnd[i * 4 + 1] = h(4); rnd[i * 4 + 2] = (i % 3) / 3 + h(5); rnd[i * 4 + 3] = Math.random()
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    geo.setAttribute('aRnd', new THREE.BufferAttribute(rnd, 4))
    const mat = new THREE.ShaderMaterial({
      uniforms: { uCarRain: carRainU.uCarRain, uCarRainLit: carRainU.uCarRainLit, uPx: { value: 900 } },
      vertexShader: [
        'attribute vec4 aRnd;',
        'uniform vec4 uCarRain;',
        'uniform float uPx;',
        'varying float vA;',
        'void main() {',
        '  float f = 2.2 + 1.6 * aRnd.x, t = uCarRain.x * f + aRnd.y * 7.0;',
        '  float s = fract(t) / f, life = 0.16 + 0.10 * aRnd.w;',
        '  float on = step(s, life) * step(fract(sin(floor(t) * 12.9898 + aRnd.y * 78.233) * 43758.5453), 0.25 + 0.75 * uCarRain.z) * step(0.01, uCarRain.z);',
        '  float an = aRnd.z * 6.28318;',
        '  vec3 v = vec3(cos(an) * 0.28, 0.65 + 0.55 * aRnd.w, sin(an) * 0.28);',
        '  vec3 p = position + v * s + vec3(0.0, -4.9 * s * s, uCarRain.w * 9.0 * s * s);',
        '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
        '  vA = on * (1.0 - smoothstep(0.45, 1.0, s / life));',
        '  gl_PointSize = on * clamp((0.0045 + 0.0055 * aRnd.w) * uPx / max(0.2, -mv.z), 1.0, 14.0);',
        '  gl_Position = on > 0.5 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);',
        '}',
      ].join('\n'),
      fragmentShader: [
        'uniform float uCarRainLit;',
        'varying float vA;',
        'void main() {',
        '  float d = length(gl_PointCoord - 0.5) * 2.0;',
        '  gl_FragColor = vec4(vec3(0.86, 0.94, 1.0) * uCarRainLit * 1.7, vA * 0.8 * (1.0 - smoothstep(0.45, 1.0, d)));',
        '}',
      ].join('\n'),
      transparent: true,
      depthWrite: false,
    })
    const pts = new THREE.Points(geo, mat)
    pts.frustumCulled = false
    pts.renderOrder = 4
    pts.onBeforeRender = (r, s, cam) => { mat.uniforms.uPx.value = r.getDrawingBufferSize(_crSize).y * 0.5 * cam.projectionMatrix.elements[5]; mat.uniformsNeedUpdate = true }
    return pts
  }
  const _crSize = new THREE.Vector2()

  // 以車身座標挖出四個輪拱（車體為單一放樣曲面，用 discard 比重建拓樸單純）
  const ARCH_R = 0.335
  const ARCH_Y = 0.27
  function cutWheelArches(mat) {
    mat.onBeforeCompile = (sh) => {
      wxAttach(sh) // LIGHT-WX
      carRainPatch(sh)
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (abs(vCarP.x) > 0.80 && length(vec2(abs(vCarP.z) - 1.38, vCarP.y - ' + ARCH_Y.toFixed(2) + ')) < ' + ARCH_R.toFixed(3) + ') discard;')
    }
    mat.customProgramCacheKey = () => 'car-body-rain'
    return mat
  }
  function createCarMesh(colorIdx, labelName, withCockpit = false) {
    const col = CAR_COLORS[colorIdx % CAR_COLORS.length]
    const root = new THREE.Group()
    const bodyTilt = new THREE.Group()
    root.add(bodyTilt)

    const liveryPbr = getCarLiveryTex(colorIdx, col.hex, col.stripe)
    const paintMat = new THREE.MeshPhysicalMaterial({
      map: liveryPbr.map,
      roughnessMap: liveryPbr.roughnessMap,
      bumpMap: liveryPbr.bumpMap,
      bumpScale: 0.008,
      metalness: 0.16,
      roughness: 1.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.34,
      clearcoatRoughnessMap: liveryPbr.roughnessMap,
      anisotropy: 0.3,
      anisotropyRotation: Math.PI * 0.5,
      envMapIntensity: 1.05,
    })
    const solidRedMat = new THREE.MeshPhysicalMaterial({
      color: col.hex,
      metalness: 0.18,
      roughness: 0.15,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.05,
    })
    const carbonMat = new THREE.MeshStandardMaterial({ color: '#13161c', roughness: 0.42, metalness: 0.38 })
    // 深色煙黑玻璃：外面看不到駕駛艙（保留鏡面反射＋薄膜干涉的「玻璃感」）
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#04070c',
      metalness: 0.35,
      roughness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.07,
      iridescence: 0.35,
      iridescenceIOR: 1.3,
      iridescenceThicknessMinimum: 110,
      iridescenceThicknessMaximum: 420,
      transparent: true,
      opacity: 0.98,
      envMapIntensity: 2.6,
      side: THREE.FrontSide,
    })
    glassMat.onBeforeCompile = carRainPatch
    glassMat.customProgramCacheKey = () => 'car-glass-rain'
    const rearGlowTex = getRearGlowTex()
    const rearMat = new THREE.MeshStandardMaterial({
      map: rearGlowTex,
      emissiveMap: rearGlowTex,
      emissive: new THREE.Color('#ff3d1f'),
      emissiveIntensity: 2.6,
      roughness: 0.35,
    })
    const rainMat = new THREE.MeshStandardMaterial({
      color: '#ff2a1a',
      emissive: '#ff2211',
      emissiveIntensity: 4.5,
      roughness: 0.2,
    })
    const headMat = new THREE.MeshStandardMaterial({
      color: '#f8fafc',
      emissive: '#e0f2fe',
      emissiveIntensity: 5.5,
      roughness: 0.2,
    })
    const flameMat = makeNitroFlameMat([1.5, 2.4, 3.4], [0.30, 0.62, 1.30], 1.7)
    const flameCoreMat = makeNitroFlameMat([4.4, 5.1, 6.0], [1.2, 2.8, 4.8], 2.9)

    // 超柔和寬底接觸陰影
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 6.0),
      new THREE.MeshBasicMaterial({ map: getShadowTex(), transparent: true, depthWrite: false })
    )
    shadowPlane.rotation.x = -Math.PI / 2
    shadowPlane.position.y = 0.025
    root.add(shadowPlane)

    // 1. 寬體低趴下盤＋肌肉輪拱放樣（32 點平滑細分 + Livery UV）
    // 三種車身剪影：0 GT3 寬體／1 Speedster 低姿敞篷／2 GT4 長尾 Fastback（與貼花色系同組）
    const bodyStyle = colorIdx % 3
    // 單一連續曲面：葉子板在輪上隆起、腰線內收、引擎蓋居中下凹，輪胎完全收在車寬之內
    const ease = (e0, e1, x) => {
      const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)))
      return t * t * (3 - 2 * t)
    }
    const hump = (z, c, w) => Math.exp(-Math.pow((z - c) / w, 2))
    const crestK = [1, 0.97, 1.02][bodyStyle]
    const bodySection = (z) => {
      const nose = ease(-2.40, -1.62, z), tail = 1 - ease(1.75, 2.36, z)
      const front = hump(z, -1.36, 0.50), rear = hump(z, 1.36, 0.62)
      const halfW = (0.915 + 0.075 * Math.max(front, rear)) * (0.84 + 0.16 * Math.sqrt(nose)) * (0.92 + 0.08 * tail)
      const crest = ((0.33 + 0.235 * nose) + 0.085 * front * nose + 0.105 * rear) * crestK - 0.02 * (1 - tail)
      const deck = Math.min(crest, 0.30 + 0.17 * ease(-2.40, -1.55, z) + 0.065 * ease(-1.6, -0.75, z) + 0.03 * ease(0.8, 1.8, z))
      return { halfW, crest, deck, floor: 0.13 + 0.04 * ease(1.7, 2.3, z) }
    }
    const bodyStations = []
    for (let i = 0; i <= 44; i++) bodyStations.push([-2.36 + (4.67 * i) / 44])
    const bodyGeo = buildLoftedMeshWithPlanarUV(bodyStations, ([z]) => {
      const { halfW: w, crest: h, deck: d, floor: y0 } = bodySection(z)
      const side = [
        [w * 0.50, y0], [w * 0.90, y0 + 0.004], [w * 0.98, y0 + 0.05], [w, y0 + (h - y0) * 0.42],
        [w * 0.985, y0 + (h - y0) * 0.72], [w * 0.94, y0 + (h - y0) * 0.92], [w * 0.86, h], [w * 0.74, h - (h - d) * 0.10],
        [w * 0.61, h - (h - d) * 0.66], [w * 0.48, d + 0.004], [w * 0.26, d + 0.012],
      ]
      const ctrl = [[0, y0], ...side, [0, d + 0.016], ...side.map(([x, y]) => [-x, y]).reverse(), [0, y0]]
      // Catmull-Rom 細分：截面為平滑曲線，沒有折面
      const ring = []
      for (let i = 0; i < ctrl.length - 1; i++) {
        const p0 = ctrl[Math.max(0, i - 1)], p1 = ctrl[i], p2 = ctrl[i + 1], p3 = ctrl[Math.min(ctrl.length - 1, i + 2)]
        for (let k = 0; k < 2; k++) {
          const t = k / 2
          const cr = (n) => 0.5 * (2 * p1[n] + (p2[n] - p0[n]) * t + (2 * p0[n] - 5 * p1[n] + 4 * p2[n] - p3[n]) * t * t + (3 * p1[n] - p0[n] - 3 * p2[n] + p3[n]) * t * t * t)
          ring.push([cr(0), cr(1), z])
        }
      }
      ring.push([0, y0, z])
      return ring
    }, -2.36, 2.31, 1.12)
    cutWheelArches(paintMat)
    const mainBody = new THREE.Mesh(bodyGeo, paintMat)
    mainBody.castShadow = true
    // 截面環每個控制點細分 2 段；控制點 2–6（右）與 18–22（左）為垂直側面
    const sideGeo = splitSidePanels(bodyGeo, 49, (j) => (j >= 4 && j < 12) || (j >= 36 && j < 44))
    const sidePbr = getCarSideTex(colorIdx, col.hex, col.stripe)
    const sideMat = paintMat.clone()
    sideMat.map = sidePbr.map
    sideMat.roughnessMap = sideMat.clearcoatRoughnessMap = sidePbr.roughnessMap
    sideMat.bumpMap = sidePbr.bumpMap
    cutWheelArches(sideMat)
    const sideBody = new THREE.Mesh(sideGeo, sideMat)
    sideBody.castShadow = true
    mainBody.add(sideBody)
    bodyTilt.add(mainBody)

    // 2. 獨立內縮流線深海軍藍座艙玻璃＋紅色 A/C 柱框架
    // 三套座艙弧線：0 GT3 泡泡艙／1 Speedster 低拱短艙／2 Fastback 長尾艙
    const cabinStationSets = [
      [
        [-0.85, 0.52, 0.50, 0.68, 0.42],
        [-0.30, 0.53, 0.53, 0.92, 0.40],
        [ 0.30, 0.53, 0.52, 0.93, 0.39],
        [ 0.90, 0.54, 0.48, 0.80, 0.36],
        [ 1.45, 0.55, 0.42, 0.64, 0.32],
      ],
      [
        [-0.85, 0.52, 0.49, 0.70, 0.41],
        [-0.30, 0.53, 0.52, 0.88, 0.39],
        [ 0.30, 0.53, 0.51, 0.89, 0.38],
        [ 0.88, 0.54, 0.47, 0.76, 0.35],
        [ 1.40, 0.55, 0.41, 0.60, 0.31],
      ],
      [
        [-0.85, 0.52, 0.50, 0.70, 0.42],
        [-0.30, 0.53, 0.53, 0.90, 0.40],
        [ 0.30, 0.53, 0.52, 0.91, 0.39],
        [ 0.92, 0.54, 0.48, 0.79, 0.36],
        [ 1.48, 0.55, 0.43, 0.67, 0.33],
        [ 2.02, 0.55, 0.38, 0.55, 0.29],
      ],
    ]
    const CABIN_W = 1.24 // 座艙與車身同步加寬，避免水滴狀窄艙
    const cabinStations = cabinStationSets[bodyStyle].map(([z, ysi, wsi, yr, wrf]) => [z, ysi - 0.02, wsi * CABIN_W, yr, wrf * CABIN_W])
    // 玻璃環：圓角＋外鼓＋圓頂（取代四點折線塊狀）
    const glassRing = (st) => {
      const [z, ysi, wsi, yr, wrf] = st
      const raw = [
        [0, ysi, z], [wsi * 0.99, ysi + 0.006, z], [wrf * 0.97, yr - 0.012, z],
        [wrf * 0.6, yr + 0.006, z], [0, yr + 0.012, z],
        [-wrf * 0.6, yr + 0.006, z], [-wrf * 0.97, yr - 0.012, z],
        [-wsi * 0.99, ysi + 0.006, z], [0, ysi, z],
      ]
      return smoothCosineRing(raw)
    }
    const glassGeo = buildLoftedMeshWithPlanarUV(cabinStations, glassRing, cabinStations[0][0], cabinStations[cabinStations.length - 1][0], 0.7)
    const cabinGlass = new THREE.Mesh(glassGeo, glassMat)
    bodyTilt.add(cabinGlass)

    // 座艙後段（駕駛席後方）車體色填充殼：由玻璃末三截內縮自動派生，任何弧線都封閉不透空
    const cabinFillerStations = cabinStations.slice(-3).map(([z, ysi, wsi, yr, wrf], k) => [
      k === 0 ? z + 0.06 : k === 2 ? z - 0.015 : z,
      ysi + 0.02,
      wsi - 0.028,
      yr - 0.022,
      wrf - 0.028,
    ])
    const cabinFillerGeo = buildLoftedMeshWithPlanarUV(
      cabinFillerStations,
      glassRing,
      cabinFillerStations[0][0],
      cabinFillerStations[cabinFillerStations.length - 1][0],
      0.7
    )
    const cabinFiller = new THREE.Mesh(cabinFillerGeo, paintMat)
    bodyTilt.add(cabinFiller)

    // 車頂紅色頂蓋與黑賽車條紋＋進氣口（尺寸／高度隨剪影）
    const roofParams = [
      { scoop: [0.24, 0.07, 0.32], scoopY: 1.005, scoopZ: -0.06, antY: 1.12, antZ: 0.30 },
      { scoop: [0.22, 0.06, 0.30], scoopY: 0.975, scoopZ: -0.06, antY: 1.08, antZ: 0.28 },
      { scoop: [0.26, 0.065, 0.36], scoopY: 0.985, scoopZ: 0.18, antY: 1.10, antZ: 0.52 },
    ][bodyStyle]
    // 車頂蓋：貼合玻璃穹頂的放樣帶（取代懸浮方盒，消除塊狀感）
    const capZ0 = cabinStations[1][0]
    const capZ1 = cabinStations[cabinStations.length - 1][0]
    const capTopAt = (zq) => {
      for (let i = 0; i < cabinStations.length - 1; i++) {
        const a = cabinStations[i]
        const b = cabinStations[i + 1]
        if (zq >= a[0] && zq <= b[0]) {
          const t = (zq - a[0]) / (b[0] - a[0] || 1)
          return [a[3] + (b[3] - a[3]) * t, a[4] + (b[4] - a[4]) * t]
        }
      }
      const last = cabinStations[cabinStations.length - 1]
      return [last[3], last[4]]
    }
    const capStations = []
    for (let i = 0; i <= 6; i++) {
      const rz = capZ0 + ((capZ1 - capZ0) * i) / 6
      const top = capTopAt(rz)
      capStations.push([rz, top[0], top[1]])
    }
    const capGeo = buildLoftedMeshWithPlanarUV(capStations, (st) => {
      const [z, yr, wrf] = st
      const raw = [
        [0, yr - 0.034, z], [wrf * 0.7, yr - 0.028, z], [wrf * 0.96, yr + 0.004, z],
        [wrf * 0.55, yr + 0.038, z], [0, yr + 0.048, z],
        [-wrf * 0.55, yr + 0.038, z], [-wrf * 0.96, yr + 0.004, z],
        [-wrf * 0.7, yr - 0.028, z], [0, yr - 0.034, z],
      ]
      return smoothCosineRing(raw)
    }, capZ0, capZ1, 0.7)
    let bodySplash = null, hoodRig = null
    if (withCockpit) {
      bodySplash = createBodySplash((x, z) => {
        const ax = Math.abs(x)
        if (z > capZ0 && z < capZ1 && ax < capTopAt(z)[1] * 0.9) return capTopAt(z)[0] + 0.04
        const s = bodySection(z)
        return s.deck + (s.crest - s.deck) * ease(s.halfW * 0.48, s.halfW * 0.74, ax)
      })
      bodySplash.visible = false
      hoodRig = createHoodRig()
      bodyTilt.add(bodySplash, hoodRig.group)
    }
    const roofCap = new THREE.Mesh(capGeo, paintMat)
    roofCap.castShadow = true
    const roofScoop = new THREE.Mesh(makeRoundedBoxGeo(roofParams.scoop[0], roofParams.scoop[1], roofParams.scoop[2], 0.02, 2), carbonMat)
    roofScoop.position.set(0, roofParams.scoopY, roofParams.scoopZ)
    roofScoop.castShadow = true
    bodyTilt.add(roofCap, roofScoop)

    // 2B. 半透明座艙外框 A/B/C 柱＋雨刷＋引擎蓋散熱百葉＋內部防滾籠／賽車椅／車手安全帽
    const cf = createYard()
    cf.rod([-0.47, 0.54, -0.84], [-0.34, 0.90, -0.31], 0.020, '#0f1218', 0.018, 6)
    cf.rod([ 0.47, 0.54, -0.84], [ 0.34, 0.90, -0.31], 0.020, '#0f1218', 0.018, 6)
    cf.rod([-0.46, 0.55,  0.25], [-0.34, 0.91,  0.25], 0.022, '#0f1218', 0.020, 6)
    cf.rod([ 0.46, 0.55,  0.25], [ 0.34, 0.91,  0.25], 0.022, '#0f1218', 0.020, 6)
    cf.rod([-0.40, 0.56,  1.42], [-0.30, 0.77,  0.93], 0.022, col.hex, 0.020, 6)
    cf.rod([ 0.40, 0.56,  1.42], [ 0.30, 0.77,  0.93], 0.022, col.hex, 0.020, 6)
    // 前擋單支賽車雨刷＋後引擎蓋 4 道散熱百葉
    cf.rod([0, 0.55, -0.84], [0.13, 0.70, -0.62], 0.008, '#14171d', 0.006, 4)
    for (let lv = 0; lv < 4; lv++) {
      cf.box([0, 0.60 - lv * 0.018, 1.00 + lv * 0.13], [0.52, 0.015, 0.055], '#11141a', 0.004, [0.18, 0, 0])
    }
    const cabinFrame = new THREE.Mesh(
      cf.finish(),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.35 })
    )
    cabinFrame.castShadow = true
    // A/B/C 柱框架高度貼合各剪艙頂（敞篷 Speedster 降為低姿 cowling 拱桿）
    cabinFrame.scale.set(CABIN_W, [1, 0.96, 0.97][bodyStyle], 1)
    bodyTilt.add(cabinFrame)

    const iy = createYard()
    // 內部鋼管防滾籠 X-brace + 桶型賽車椅 + 方向盤 + 車手安全帽與深色鏡片
    iy.rod([-0.40, 0.48,  0.24], [ 0.40, 0.88,  0.24], 0.018, col.hex, 0.018, 6)
    iy.rod([ 0.40, 0.48,  0.24], [-0.40, 0.88,  0.24], 0.018, col.hex, 0.018, 6)
    iy.rod([-0.42, 0.48,  0.24], [-0.42, 0.88,  0.24], 0.020, col.hex, 0.020, 6)
    iy.rod([ 0.42, 0.48,  0.24], [ 0.42, 0.88,  0.24], 0.020, col.hex, 0.020, 6)
    iy.box([0, 0.60, 0.12], [0.40, 0.44, 0.12], '#11141a', 0.02, [-0.18, 0, 0])
    iy.box([0, 0.80, 0.02], [0.20, 0.22, 0.22], '#f8fafc', 0.09)
    iy.box([0, 0.815, -0.09], [0.16, 0.07, 0.05], '#0f172a', 0.01)
    iy.ring([0, 0.64, -0.26], 0.11, 0.015, '#1e222b', [0.2, 0, 0])
    const interiorPreview = new THREE.Mesh(
      iy.finish(),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.25 })
    )
    // 防滾籠／座椅高度隨艙頂縮放，不穿頂
    interiorPreview.scale.y = [1, 0.97, 0.98][bodyStyle]
    bodyTilt.add(interiorPreview)

    // 3. 輪拱內襯＋導角前下擾流＋雙層定風翼風刀＋蜂巢進氣網＋葉子板散熱鰭片＋拖車鉤＋8 片擴散器
    // 輪拱內襯只畫背面＝從外側看進去的空腔；車身對應區域由 cutWheelArches 挖開，外緣由下方碳纖唇環收邊
    const wellMat = new THREE.MeshBasicMaterial({ color: '#07090d', side: THREE.BackSide })
    const wellGeo = new THREE.CylinderGeometry(ARCH_R - 0.006, ARCH_R - 0.006, 0.25, 28, 1, false, -0.55, Math.PI + 1.1) // 底部留空，不穿地
    wellGeo.rotateZ(Math.PI / 2)
    for (const [wx, wy, wz] of [[-0.85, ARCH_Y, -1.38], [0.85, ARCH_Y, -1.38], [-0.85, ARCH_Y, 1.38], [0.85, ARCH_Y, 1.38]]) {
      const w = new THREE.Mesh(wellGeo, wellMat)
      w.position.set(wx, wy, wz)
      bodyTilt.add(w)
    }
    // 輪拱導角唇環（碳纖維半圓拱，框住輪胎形成真輪拱）
    const archGeo = new THREE.TorusGeometry(ARCH_R + 0.006, 0.014, 8, 30, Math.PI)
    archGeo.rotateY(Math.PI / 2)
    for (const [ax, az] of [[-0.982, -1.38], [0.982, -1.38], [-0.982, 1.38], [0.982, 1.38]]) {
      const arch = new THREE.Mesh(archGeo, carbonMat)
      arch.position.set(ax, ARCH_Y, az)
      arch.castShadow = true
      bodyTilt.add(arch)
    }
    const splitter = new THREE.Mesh(makeRoundedBoxGeo(1.5, 0.065, 4.62, 0.025, 2), carbonMat)
    splitter.position.set(0, 0.105, -0.02)
    bodyTilt.add(splitter)

    const grilleMat = new THREE.MeshStandardMaterial({ map: getGrilleMeshTex(), roughness: 0.6, metalness: 0.5 })
    const frontGrille = new THREE.Mesh(new THREE.BoxGeometry(0.90, 0.14, 0.05), grilleMat)
    frontGrille.position.set(0, 0.20, -2.36)
    bodyTilt.add(frontGrille)

    // 碳纖維空力細節套件（前擾流支撐桿、雙層風刀、前後拖車環、側裙定風翼、葉子板散熱百葉、後擴散器）
    const ay = createYard()
    for (const sx of [-0.36, 0.36]) {
      ay.rod([sx, 0.14, -2.28], [sx, 0.26, -2.20], 0.011, '#cbd5e1', 0.011, 6)
    }
    for (const sx of [-0.90, 0.90]) {
      ay.box([sx, 0.24, -2.02], [0.16, 0.024, 0.32], '#13161c', 0.008, [0, 0, sx < 0 ? 0.18 : -0.18])
      ay.box([sx * 1.01, 0.32, -1.94], [0.13, 0.02, 0.26], '#13161c', 0.008, [0, 0, sx < 0 ? 0.22 : -0.22])
      // 碳纖維側裙與後端導流立翼
      ay.box([sx, 0.135, 0.0], [0.12, 0.035, 2.10], '#13161c', 0.01)
      ay.box([sx * 1.04, 0.20, 0.90], [0.028, 0.15, 0.24], '#13161c', 0.006)
      // 前後葉子板氣流百葉開孔
      for (let lv = 0; lv < 4; lv++) {
        ay.box([sx * 0.93, bodySection(-1.48 + lv * 0.08).crest - 0.002, -1.48 + lv * 0.08], [0.15, 0.015, 0.045], '#0c0f14', 0.004, [0.22, 0, 0])
      }
    }
    // 紅色前／後拖車環
    ay.ring([0.46, 0.21, -2.36], 0.045, 0.011, '#ef4444', [Math.PI * 0.5, 0, 0])
    ay.ring([-0.42, 0.22, 2.32], 0.045, 0.011, '#ef4444', [Math.PI * 0.5, 0, 0])
    // 引擎蓋雙散熱導流槽
    for (const sx of [-0.26, 0.26]) {
      ay.box([sx, bodySection(-1.5).deck + 0.008, -1.50], [0.22, 0.022, 0.36], '#0e1117', 0.006, [0.14, 0, 0])
    }
    // 8 片碳纖維擴散器翼片
    for (let i = -3.5; i <= 3.5; i += 1) {
      ay.box([i * 0.20, 0.165, 2.19], [0.030, 0.19, 0.32], '#13161c', 0.004)
    }
    bodyTilt.add(new THREE.Mesh(
      ay.finish(),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.38 })
    ))

    const rearFascia = new THREE.Mesh(makeRoundedBoxGeo(1.50, 0.36, 0.06, 0.015, 1), rearMat)
    rearFascia.position.set(0, 0.40, 2.31)
    bodyTilt.add(rearFascia)

    // 立體突出式雙層 LED 尾燈條（導角燈組＋煞車亮度連動）
    const rearBladeMat = new THREE.MeshStandardMaterial({ color: '#ff2a1a', emissive: '#ff2211', emissiveIntensity: 3.4, roughness: 0.2, metalness: 0.1 })
    for (const sx of [-0.52, 0.52]) {
      const topBlade = new THREE.Mesh(makeRoundedBoxGeo(0.44, 0.026, 0.034, 0.010, 2), rearBladeMat)
      topBlade.position.set(sx, 0.50, 2.335)
      const botBlade = new THREE.Mesh(makeRoundedBoxGeo(0.38, 0.022, 0.032, 0.009, 2), rearBladeMat)
      botBlade.position.set(sx, 0.44, 2.335)
      bodyTilt.add(topBlade, botBlade)
    }

    // 中央 3 條式 F1 雨燈（導角版）
    for (let i = 0; i < 3; i++) {
      const bar = new THREE.Mesh(makeRoundedBoxGeo(0.09, 0.016, 0.04, 0.006, 1), rainMat)
      bar.position.set(0, 0.18 + i * 0.026, 2.32)
      bodyTilt.add(bar)
    }

    // 雙出鈦合金燒藍尾管（iridescence 氧化層）＋緊湊型高能氮氣電漿噴焰＋尾部跳動點光源
    const exGeo = new THREE.CylinderGeometry(0.105, 0.11, 0.22, 16)
    exGeo.rotateX(Math.PI / 2)
    const exMat = new THREE.MeshPhysicalMaterial({
      color: '#aeb6c2',
      metalness: 0.92,
      roughness: 0.2,
      iridescence: 0.85,
      iridescenceIOR: 1.32,
      iridescenceThicknessMinimum: 90,
      iridescenceThicknessMaximum: 380,
    })
    const exRimGeo = new THREE.TorusGeometry(0.096, 0.013, 8, 16)
    const exRimMat = new THREE.MeshStandardMaterial({ color: '#38bdf8', metalness: 0.85, roughness: 0.22 })
    const exInGeo = new THREE.CylinderGeometry(0.082, 0.082, 0.23, 12)
    exInGeo.rotateX(Math.PI / 2)
    const exInMat = new THREE.MeshBasicMaterial({ color: '#090b10' })
    for (const sx of [-0.20, 0.20]) {
      const ex = new THREE.Mesh(exGeo, exMat)
      ex.position.set(sx, 0.22, 2.28)
      const exRim = new THREE.Mesh(exRimGeo, exRimMat)
      exRim.position.set(sx, 0.22, 2.385)
      const exIn = new THREE.Mesh(exInGeo, exInMat)
      exIn.position.set(sx, 0.22, 2.29)
      bodyTilt.add(ex, exRim, exIn)
    }
    const flameGeo = new THREE.ConeGeometry(0.105, 0.52, 12)
    flameGeo.rotateX(Math.PI / 2)
    const flameCoreGeo = new THREE.ConeGeometry(0.056, 0.34, 10)
    flameCoreGeo.rotateX(Math.PI / 2)
    const flameL = new THREE.Mesh(flameGeo, flameMat)
    flameL.position.set(-0.20, 0.22, 2.55)
    flameL.renderOrder = 10
    const flameR = flameL.clone()
    flameR.position.x = 0.22
    const flameCoreL = new THREE.Mesh(flameCoreGeo, flameCoreMat)
    flameCoreL.position.set(-0.20, 0.22, 2.46)
    flameCoreL.renderOrder = 11
    const flameCoreR = flameCoreL.clone()
    flameCoreR.position.x = 0.22
    bodyTilt.add(flameL, flameR, flameCoreL, flameCoreR)

    let exhaustLight = null
    if (withCockpit) {
      exhaustLight = new THREE.PointLight('#38bdf8', 0, 12)
      exhaustLight.position.set(0, 0.27, 2.52)
      bodyTilt.add(exhaustLight)
    }

    // 4. 尾翼（隨剪影）：0 GT3 Swan-Neck／1 Speedster 環抱式（翼尖直接落進葉子板）／2 GT4 低翼
    // 單片翼型沿翼展放樣，翼尖以圓弧下彎成端板，不另掛平板；翼展收在車寬之內
    const wingSpec = [
      { y: 0.845, half: 0.87, drop: 0.13, chord: 0.30, z: 2.06 },
      { y: 0.755, half: 0.84, drop: 0.24, chord: 0.27, z: 2.08 },
      { y: 0.765, half: 0.87, drop: 0.09, chord: 0.28, z: 2.07 },
    ][bodyStyle]
    const bendR = 0.085
    const wingPath = []
    for (let i = 0; i <= 12; i++) {
      const x = (i / 12) * (wingSpec.half - bendR)
      // 中段微沉、往外略揚的鷗翼弧
      wingPath.push([x, wingSpec.y - 0.018 * Math.cos((i / 12) * Math.PI * 0.5), 0])
    }
    for (let i = 1; i <= 7; i++) {
      const t = (i / 7) * Math.PI * 0.5
      wingPath.push([wingSpec.half - bendR + Math.sin(t) * bendR, wingSpec.y - bendR + Math.cos(t) * bendR, t])
    }
    wingPath.push([wingSpec.half, wingSpec.y - bendR - wingSpec.drop, Math.PI * 0.5])
    const fullPath = [...wingPath.slice(1).reverse().map(([x, y, t]) => [-x, y, -t]), ...wingPath]
    const FOIL = [[0, 0], [0.03, 0.045], [0.12, 0.072], [0.32, 0.078], [0.62, 0.048], [0.97, 0.012], [1, 0.052], [1, -0.006], [0.62, -0.026], [0.3, -0.05], [0.08, -0.038], [0, 0]]
    const wPos = [], wIdx = []
    for (const [x, y, t] of fullPath) {
      const tip = Math.abs(t) / (Math.PI * 0.5)
      const chord = wingSpec.chord * (1 - 0.16 * Math.pow(Math.abs(x) / wingSpec.half, 3))
      for (const [c, th] of FOIL) {
        const zOff = (c - 0.42) * chord
        const n = th * chord * (1 - 0.35 * tip) + c * 0.034 * (1 - tip) // 攻角：後緣略高
        wPos.push(x + Math.sin(t) * n, y + Math.cos(t) * n, wingSpec.z + zOff + 0.03 * tip)
      }
    }
    const fl = FOIL.length
    for (let i = 0; i < fullPath.length - 1; i++) {
      for (let j = 0; j < fl - 1; j++) {
        const p = i * fl + j
        wIdx.push(p, p + 1, p + fl, p + 1, p + fl + 1, p + fl)
      }
    }
    for (const base of [0, (fullPath.length - 1) * fl]) {
      for (let j = 1; j < fl - 2; j++) base ? wIdx.push(base, base + j, base + j + 1) : wIdx.push(base, base + j + 1, base + j)
    }
    const wingGeo = new THREE.BufferGeometry()
    wingGeo.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3))
    wingGeo.setIndex(wIdx)
    wingGeo.computeVertexNormals()
    const wing = new THREE.Mesh(wingGeo, new THREE.MeshStandardMaterial({ color: '#13161c', roughness: 0.34, metalness: 0.38, side: THREE.DoubleSide }))
    wing.castShadow = true
    bodyTilt.add(wing)
    if (bodyStyle !== 1) {
      // 薄片支架：前緣自後甲板弧形升起，從上方勾住翼面
      const top = wingSpec.y - (bodyStyle === 0 ? -0.022 : 0.02), foot = bodySection(1.85).deck - 0.02
      const neck = new THREE.Shape()
      neck.moveTo(-1.78, foot)
      neck.bezierCurveTo(-1.80, foot + 0.14, -1.84, top + 0.005, -2.00, top + 0.012)
      neck.lineTo(-2.10, top + 0.004)
      neck.lineTo(-2.10, top - 0.018)
      neck.bezierCurveTo(-1.96, top - 0.02, -1.93, foot + 0.12, -1.94, foot)
      neck.closePath()
      const neckGeo = new THREE.ExtrudeGeometry(neck, { depth: 0.018, bevelEnabled: false, curveSegments: 10 })
      neckGeo.rotateY(Math.PI / 2)
      for (const sx of [-0.40, 0.382]) {
        const nk = new THREE.Mesh(neckGeo, carbonMat)
        nk.position.x = sx
        nk.castShadow = true
        bodyTilt.add(nk)
      }
    }

    // 內嵌式雙透鏡頭燈組（導角 DRL＋凸弧透鏡穹頂）＋導角後視鏡＋車頂天線＋夜間頭燈 SpotLight
    const headBucketMat = new THREE.MeshStandardMaterial({ color: '#0b0e14', roughness: 0.4, metalness: 0.5 })
    const lensGeo = new THREE.SphereGeometry(0.034, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5)
    const lensMat = new THREE.MeshPhysicalMaterial({
      color: '#0d1420',
      metalness: 0.2,
      roughness: 0.03,
      clearcoat: 1.0,
      iridescence: 0.32,
      iridescenceIOR: 1.25,
      transparent: true,
      opacity: 0.9,
      envMapIntensity: 2.6,
    })
    for (const sx of [-0.61, 0.61]) {
      const bucket = new THREE.Mesh(makeRoundedBoxGeo(0.28, 0.10, 0.065, 0.015, 1), headBucketMat)
      bucket.position.set(sx, 0.262, -2.35)
      const drl = new THREE.Mesh(makeRoundedBoxGeo(0.25, 0.02, 0.03, 0.008, 1), headMat)
      drl.position.set(sx, 0.232, -2.38)
      const proj1 = new THREE.Mesh(new THREE.CylinderGeometry(0.030, 0.030, 0.03, 10), headMat)
      proj1.rotation.x = Math.PI * 0.5
      proj1.position.set(sx - 0.065, 0.272, -2.372)
      const proj2 = proj1.clone()
      proj2.position.x = sx + 0.065
      bodyTilt.add(bucket, drl, proj1, proj2)
      for (const dx of [-0.065, 0.065]) {
        const lens = new THREE.Mesh(lensGeo, lensMat)
        lens.rotation.x = -Math.PI * 0.5
        lens.scale.set(1, 0.55, 1)
        lens.position.set(sx + dx, 0.272, -2.388)
        bodyTilt.add(lens)
      }
    }

    let headSpot = null
    if (withCockpit) {
      headSpot = new THREE.SpotLight('#e0f2fe', 0, 95, Math.PI * 0.24, 0.45, 1.3)
      headSpot.position.set(0, 0.34, -2.25)
      const spotTarget = new THREE.Object3D()
      spotTarget.position.set(0, 0.1, -28)
      bodyTilt.add(headSpot, spotTarget)
      headSpot.target = spotTarget
    }

    const extMirrors = new THREE.Group()
    const my = createYard()
    for (const sx of [-0.56, 0.56]) {
      my.rod([sx, 0.55, -0.45], [sx * 1.20, 0.61, -0.45], 0.015, '#13161c', 0.013, 6)
      my.box([sx * 1.24, 0.63, -0.375], [0.14, 0.05, 0.01], '#94a3b8', 0.003)
    }
    extMirrors.add(new THREE.Mesh(
      my.finish(),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.38 })
    ))
    const mirL = new THREE.Mesh(makeRoundedBoxGeo(0.20, 0.07, 0.13, 0.025, 2), solidRedMat)
    mirL.position.set(-0.70, 0.63, -0.45)
    const mirR = mirL.clone()
    mirR.position.x = 0.70
    extMirrors.add(mirL, mirR)
    extMirrors.position.set(0, 0.05, 0)
    bodyTilt.add(extMirrors)

    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.28, 6), carbonMat)
    ant.position.set(0, roofParams.antY, roofParams.antZ)
    bodyTilt.add(ant)

    // 4 顆環向胎紋圓弧寬胎（凸拱胎冠＋圓弧胎肩＋胎壁賽車字）+ 髮絲紋面盤 + Y 型 10 輻鍛造鋁圈 + 中央單鎖螺母 + 靜止多活塞煞車卡鉗 + 通風槽碟盤
    const tireGeo = buildTireGeo()
    const tirePbr = getTireRadialPbr()
    const tireMat = new THREE.MeshStandardMaterial({
      map: tirePbr.map,
      roughnessMap: tirePbr.roughnessMap,
      bumpMap: tirePbr.bumpMap,
      bumpScale: 0.02,
      roughness: 1.0,
      metalness: 0.04,
      side: THREE.DoubleSide,
    })

    const ry = createYard()
    ry.ring([0, 0, 0], 0.226, 0.011, '#cbd5e1', [0, Math.PI * 0.5, 0])
    for (let sp = 0; sp < 5; sp++) {
      const a0 = (sp / 5) * Math.PI * 2
      const aL = a0 - 0.16, aR = a0 + 0.16
      ry.rod([0, Math.cos(a0) * 0.06, Math.sin(a0) * 0.06], [0, Math.cos(aL) * 0.222, Math.sin(aL) * 0.222], 0.021, '#aab2bd', 0.015, 6)
      ry.rod([0, Math.cos(a0) * 0.06, Math.sin(a0) * 0.06], [0, Math.cos(aR) * 0.222, Math.sin(aR) * 0.222], 0.021, '#aab2bd', 0.015, 6)
    }
    ry.rod([-0.03, 0, 0], [0.03, 0, 0], 0.048, col.hex, 0.048, 8)
    const spokeGeo = ry.finish()
    const spokeMat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.88, roughness: 0.22 })

    const wheelDiscGeo = new THREE.CircleGeometry(0.148, 30)
    const wheelDiscMat = new THREE.MeshStandardMaterial({
      map: getWheelDiscTex(),
      bumpMap: getWheelDiscTex(),
      bumpScale: 0.012,
      metalness: 0.84,
      roughness: 0.3,
      side: THREE.DoubleSide,
    })

    const discGeo = new THREE.CylinderGeometry(0.132, 0.132, 0.04, 20)
    discGeo.rotateZ(Math.PI / 2)
    const discFaceGeo = new THREE.CircleGeometry(0.133, 32)
    const slottedTex = getSlottedDiscTex()
    const caliperGeo = makeRoundedBoxGeo(0.07, 0.105, 0.07, 0.012, 1)
    const caliperMat = new THREE.MeshStandardMaterial({ color: colorIdx === 2 ? '#ef4444' : '#eab308', roughness: 0.28, metalness: 0.45 })
    const brakeDiscMats = []

    let wheels = []
    const frontPivots = []
    const wheelOffsets = [
      [-0.84, 0.27, -1.38, true],
      [ 0.84, 0.27, -1.38, true],
      [-0.85, 0.27,  1.38, false],
      [ 0.85, 0.27,  1.38, false],
    ]
    for (const [wx, wy, wz, isFront] of wheelOffsets) {
      const pivot = new THREE.Group()
      pivot.position.set(wx, wy, wz)
      const spinGroup = new THREE.Group()
      const tire = new THREE.Mesh(tireGeo, tireMat)
      tire.scale.setScalar(0.75)
      tire.castShadow = true
      const wDisc = new THREE.Mesh(wheelDiscGeo, wheelDiscMat)
      wDisc.rotation.y = wx < 0 ? -Math.PI * 0.5 : Math.PI * 0.5
      wDisc.position.x = wx < 0 ? -0.102 : 0.102
      const spokes = new THREE.Mesh(spokeGeo, spokeMat)
      spokes.scale.setScalar(0.75)
      spokes.position.x = wx < 0 ? -0.109 : 0.109
      spinGroup.add(tire, wDisc, spokes)

      // 對手車四碟共用材質（熱度永遠同步），讓後軸可合併
      const discMat = (!withCockpit && brakeDiscMats[0]) || new THREE.MeshStandardMaterial({
        color: '#64748b',
        emissive: '#ff4d12',
        emissiveIntensity: 0,
        metalness: 0.78,
        roughness: 0.32,
      })
      if (!brakeDiscMats.includes(discMat)) brakeDiscMats.push(discMat)
      const disc = new THREE.Mesh(discGeo, discMat)
      disc.position.x = wx < 0 ? -0.038 : 0.038
      const discFaceMat = (!withCockpit && brakeDiscMats[1]) || new THREE.MeshStandardMaterial({
        map: slottedTex,
        emissive: '#ff4d12',
        emissiveIntensity: 0,
        metalness: 0.62,
        roughness: 0.4,
        side: THREE.DoubleSide,
      })
      if (!brakeDiscMats.includes(discFaceMat)) brakeDiscMats.push(discFaceMat)
      const discFace = new THREE.Mesh(discFaceGeo, discFaceMat)
      discFace.rotation.y = wx < 0 ? -Math.PI * 0.5 : Math.PI * 0.5
      discFace.position.x = wx < 0 ? -0.057 : 0.057
      spinGroup.add(disc, discFace)

      const caliper = new THREE.Mesh(caliperGeo, caliperMat)
      caliper.position.set(wx < 0 ? -0.045 : 0.045, 0.03, isFront ? 0.098 : -0.098)

      pivot.add(spinGroup, caliper)
      root.add(pivot)
      wheels.push(spinGroup)
      if (isFront) frontPivots.push(pivot)
    }

    // 前後雙 A-arm 懸掛連桿（接輪樞、深藍鋼管、不隨車身傾側）＋側裙霓虹底光條
    const sy = createYard()
    for (const [wx, wy, wz] of wheelOffsets) {
      const sgn = wx < 0 ? -1 : 1
      sy.rod([sgn * 0.60, 0.54, wz * 0.90], [wx * 1.02, wy - 0.03, wz], 0.026, '#242b38', 0.026, 7)
      sy.rod([sgn * 0.56, 0.22, wz * 0.94], [wx * 1.02, wy + 0.02, wz], 0.030, '#242b38', 0.030, 7)
      sy.rod([sgn * 0.70, 0.38, wz * 1.06], [wx * 0.98, wy, wz], 0.016, '#3a4353', 0.016, 6)
    }
    root.add(new THREE.Mesh(
      sy.finish(),
      new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.6, roughness: 0.44 })
    ))
    const skirtMat = new THREE.MeshStandardMaterial({ color: '#05070b', emissive: col.glow, emissiveIntensity: 2.2, roughness: 0.35, metalness: 0.2 })
    for (const sx of [-0.97, 0.97]) {
      const skirt = new THREE.Mesh(makeRoundedBoxGeo(0.05, 0.03, 1.9, 0.012, 1), skirtMat)
      skirt.position.set(sx, 0.115, 0.02)
      bodyTilt.add(skirt)
    }

    const cockpit = withCockpit ? createCockpitRig(col, carbonMat) : null
    if (cockpit) bodyTilt.add(cockpit.group)
    else wheels = compactOpponentCar(root, bodyTilt, wheels, frontPivots)

    let labelTex = null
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
      labelTex = ntex
      const nameSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: ntex, transparent: true }))
      nameSprite.position.set(0, 1.6, 0)
      nameSprite.scale.set(3.2, 0.8, 1)
      nameSprite.layers.set(1) // 1＝車手名牌；重播時主鏡頭關閉此層
      root.add(nameSprite)
    }

    return {
      root,
      bodyTilt,
      mainBody,
      cabinGlass,
      bodySplash,
      hoodRig,
      cabinFrame,
      interiorPreview,
      roofCap,
      roofScoop,
      extMirrors,
      rearMat,
      rainMat,
      flameMat,
      flameCoreMat,
      brakeDiscMats,
      headSpot,
      exhaustLight,
      cockpit,
      wheels,
      frontPivots,
      colorIdx,
      labelName,
      dispose() {
        disposeGroup(root)
        if (labelTex) labelTex.dispose() // 名牌為每車專屬貼圖，材質 dispose 不會連帶釋放
      },
    }
  }

  // ── 3D HDR 碰撞火花、單一 Draw Call 自訂 GLSL 體積 FBM 煙霧／水花、持久胎痕與東京灣雨絲系統 ──
  const sparkPool = []
  const skidPool = []
  const sparkGeo = new THREE.BoxGeometry(0.018, 0.018, 0.22)
  const skidGeo = new THREE.PlaneGeometry(0.42, 1.35)
  skidGeo.rotateX(-Math.PI / 2)
  const skidTex = getSkidmarkTex()
  for (let i = 0; i < 64; i++) {
    const hdrCol = i % 2 === 0 ? new THREE.Color(3.6, 2.5, 0.6) : new THREE.Color(3.8, 1.3, 0.3)
    const mat = new THREE.MeshBasicMaterial({ color: hdrCol, transparent: true, opacity: 0, depthWrite: false })
    const m = new THREE.Mesh(sparkGeo, mat)
    m.visible = false
    scene.add(m)
    sparkPool.push({ mesh: m, mat, vx: 0, vy: 0, vz: 0, floorY: 0, life: 0, maxLife: 0.38 })
  }
  for (let i = 0; i < 120; i++) {
    const mat = new THREE.MeshBasicMaterial({ map: skidTex, transparent: true, opacity: 0, depthWrite: false })
    const m = new THREE.Mesh(skidGeo, mat)
    m.visible = false
    scene.add(m)
    skidPool.push({ mesh: m, mat, life: 0, maxLife: 4.5 })
  }
  let sparkCursor = 0
  let skidCursor = 0
  let sparkFlash = 0

  // 240 顆單一 Draw Call 體積 FBM 雲團煙霧系統（輪胎白煙、碰撞塵霧、雨天水霧）
  const MAX_SMOKE = 240
  const smPosArr = new Float32Array(MAX_SMOKE * 4 * 3)
  const smCornerArr = new Float32Array(MAX_SMOKE * 4 * 2)
  const smUvArr = new Float32Array(MAX_SMOKE * 4 * 2)
  const smMetaArr = new Float32Array(MAX_SMOKE * 4 * 4)
  const smTintArr = new Float32Array(MAX_SMOKE * 4 * 4)
  const smGlowArr = new Float32Array(MAX_SMOKE * 4)
  const smIndices = []
  const smParticles = []
  const cornerPts = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]
  const uvPts = [[0, 0], [1, 0], [1, 1], [0, 1]]
  for (let i = 0; i < MAX_SMOKE; i++) {
    const vBase = i * 4
    for (let k = 0; k < 4; k++) {
      smPosArr[(vBase + k) * 3 + 1] = -999
      smCornerArr[(vBase + k) * 2] = cornerPts[k][0]
      smCornerArr[(vBase + k) * 2 + 1] = cornerPts[k][1]
      smUvArr[(vBase + k) * 2] = uvPts[k][0]
      smUvArr[(vBase + k) * 2 + 1] = uvPts[k][1]
    }
    smIndices.push(vBase, vBase + 1, vBase + 2, vBase, vBase + 2, vBase + 3)
    smParticles.push({
      x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0,
      size0: 0.5, size1: 2.2, life: 0, maxLife: 1.0,
      rot: 0, rotVel: 0, seed: (i * 0.618) % 1,
      r: 0.9, g: 0.92, b: 0.95, baseOp: 0.5, glow: 0,
    })
  }
  const smGeo = new THREE.BufferGeometry()
  smGeo.setAttribute('position', new THREE.BufferAttribute(smPosArr, 3))
  smGeo.setAttribute('aCorner', new THREE.BufferAttribute(smCornerArr, 2))
  smGeo.setAttribute('uv', new THREE.BufferAttribute(smUvArr, 2))
  smGeo.setAttribute('aMeta', new THREE.BufferAttribute(smMetaArr, 4))
  smGeo.setAttribute('aTint', new THREE.BufferAttribute(smTintArr, 4))
  smGeo.setAttribute('aGlow', new THREE.BufferAttribute(smGlowArr, 1))
  smGeo.setIndex(smIndices)

  const smokeVert = [
    'attribute vec2 aCorner;',
    'attribute vec4 aMeta, aTint;',
    'attribute float aGlow;',
    'varying vec2 vUv;',
    'varying vec4 vMeta, vTint;',
    'varying float vGlow;',
    'varying vec3 vWorld;',
    'void main() {',
    '  vUv = uv;',
    '  vMeta = aMeta;',
    '  vTint = aTint;',
    '  vGlow = aGlow;',
    '  if (aTint.a <= 0.002) {',
    '    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);',
    '    return;',
    '  }',
    '  vec3 camR = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);',
    '  vec3 camU = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);',
    '  float c = cos(aMeta.z), s = sin(aMeta.z);',
    '  vec2 rc = vec2(aCorner.x * c - aCorner.y * s, aCorner.x * s + aCorner.y * c) * aMeta.x;',
    '  vec3 wp = position + camR * rc.x + camU * rc.y;',
    '  vWorld = wp;',
    '  gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);',
    '}',
  ].join('\n')
  const smokeFrag = [
    'varying vec2 vUv;',
    'varying vec4 vMeta, vTint;',
    'varying float vGlow;',
    'varying vec3 vWorld;',
    'uniform sampler2D uDetail;',
    'uniform float uTime;',
    'uniform vec3 uSunDir, uSunCol, uSkyCol, uFog;',
    'float sampleFbm(vec2 p) {',
    '  float a = texture2D(uDetail, p).r;',
    '  float b = texture2D(uDetail, p * 2.13 + 0.37).g;',
    '  float c = texture2D(uDetail, p * 4.31 - 0.19).b;',
    '  return a * 0.55 + b * 0.30 + c * 0.15;',
    '}',
    'void main() {',
    '  if (vTint.a <= 0.002) discard;',
    '  vec2 q = vUv - 0.5;',
    '  float r2 = dot(q, q) * 4.0;',
    '  if (r2 > 1.0) discard;',
    '  float age = vMeta.y;',
    '  vec2 fuv = vUv * 0.85 + vec2(vMeta.w * 3.7, uTime * 0.06 + vMeta.w * 1.9);',
    '  float warp = sampleFbm(fuv * 0.9);',
    '  float d0 = sampleFbm(fuv + vec2(warp * 0.24, -age * 0.18));',
    '  float dx = sampleFbm(fuv + vec2(warp * 0.24 + 0.04, -age * 0.18));',
    '  float dy = sampleFbm(fuv + vec2(warp * 0.24, -age * 0.18 + 0.04));',
    '  float radial = pow(1.0 - r2, 1.35);',
    '  float density = radial * smoothstep(0.18 + age * 0.34, 0.72 + age * 0.16, d0 + radial * 0.36);',
    '  if (density <= 0.01) discard;',
    '  vec3 nPuff = normalize(vec3((d0 - dx) * 5.0 + q.x * 1.1, (d0 - dy) * 5.0 + q.y * 1.1 + 0.35, 0.85));',
    '  float nl = max(0.0, dot(nPuff, uSunDir) * 0.65 + 0.35);',
    '  vec3 lit = vTint.rgb * (uSkyCol * 0.45 + uSunCol * nl * 0.82);',
    '  lit += vec3(1.0, 0.18, 0.10) * vGlow * (1.0 - age) * 1.65;',
    '  float dist = length(cameraPosition - vWorld);',
    '  float fogF = 1.0 - exp(-pow(dist * 0.00105, 2.0));',
    '  lit = mix(lit, uFog, clamp(fogF, 0.0, 1.0));',
    '  gl_FragColor = vec4(lit, density * vTint.a);',
    '}',
  ].join('\n')
  const smokeMat = new THREE.ShaderMaterial({
    uniforms: {
      uDetail: { value: getDetailNoiseTex() },
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.45, 0.42, -0.78).normalize() },
      uSunCol: { value: new THREE.Color('#fff5e0') },
      uSkyCol: { value: new THREE.Color('#c7e2fb') },
      uFog: { value: new THREE.Color('#bfd4e8') },
    },
    vertexShader: smokeVert,
    fragmentShader: smokeFrag,
    transparent: true,
    depthWrite: false,
  })
  const smokeMesh = new THREE.Mesh(smGeo, smokeMat)
  smokeMesh.frustumCulled = false
  scene.add(smokeMesh)
  let smokeCursor = 0

  // 140 條相機跟隨中雨絲（東京灣夜間雨戰賽道啟用）
  const RAIN_COUNT = 140
  const rainArr = new Float32Array(RAIN_COUNT * 6)
  const rainOffsets = []
  for (let i = 0; i < RAIN_COUNT; i++) {
    rainOffsets.push([(Math.random() - 0.5) * 32, Math.random() * 14, (Math.random() - 0.5) * 36])
  }
  const rainGeo = new THREE.BufferGeometry()
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainArr, 3))
  rainSystem = new THREE.LineSegments(
    rainGeo,
    new THREE.LineBasicMaterial({ color: '#bae6fd', transparent: true, opacity: 0.27, depthWrite: false })
  )
  rainSystem.frustumCulled = false
  rainSystem.visible = false
  scene.add(rainSystem)

  // 相機跟隨柔白雪花點（阿爾卑斯山道啟用）
  const snowDotTex = makeCanvasTex('snow-dot', 32, 32, (g) => {
    const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16)
    grd.addColorStop(0, 'rgba(255,255,255,1)')
    grd.addColorStop(0.55, 'rgba(255,255,255,0.85)')
    grd.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grd
    g.fillRect(0, 0, 32, 32)
  })
  const SNOW_COUNT = 190
  const snowArr = new Float32Array(SNOW_COUNT * 3)
  const snowOffsets = []
  for (let i = 0; i < SNOW_COUNT; i++) {
    // [x, 初相, z, 擺動相位, 速度係數]
    snowOffsets.push([(Math.random() - 0.5) * 34, Math.random() * 14, (Math.random() - 0.5) * 40, Math.random() * 6.283, 0.4 + Math.random() * 0.9])
  }
  const snowGeo = new THREE.BufferGeometry()
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowArr, 3))
  snowSystem = new THREE.Points(
    snowGeo,
    new THREE.PointsMaterial({
      map: snowDotTex,
      color: '#ffffff',
      size: 0.2,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    })
  )
  snowSystem.frustumCulled = false
  snowSystem.visible = false
  scene.add(snowSystem)

  // 澳門榕樹落葉：世界座標葉池（發射點於 build 時對齊樹冠），緩慢翻滾飄落＋微向路面漂移
  const leafTex = makeCanvasTex('leaf-spr', 64, 64, (g) => {
    g.translate(32, 32)
    g.rotate(-0.5)
    const grd = g.createLinearGradient(-24, 0, 24, 0)
    grd.addColorStop(0, 'rgba(86,114,44,0.98)')
    grd.addColorStop(0.55, 'rgba(126,148,58,0.96)')
    grd.addColorStop(1, 'rgba(190,172,72,0.92)')
    g.fillStyle = grd
    g.beginPath()
    g.moveTo(-24, 0)
    g.quadraticCurveTo(-8, -11, 20, -3)
    g.quadraticCurveTo(24, 0, 20, 3)
    g.quadraticCurveTo(-8, 11, -24, 0)
    g.fill()
    g.strokeStyle = 'rgba(66,88,34,0.7)'
    g.lineWidth = 1.4
    g.beginPath()
    g.moveTo(-22, 0)
    g.lineTo(21, 0)
    g.stroke()
    g.lineWidth = 1
    for (let v = -15; v <= 12; v += 7) {
      g.beginPath(); g.moveTo(v, 0); g.lineTo(v + 5, -5); g.stroke()
      g.beginPath(); g.moveTo(v, 0); g.lineTo(v + 5, 5); g.stroke()
    }
  })
  const LEAF_COUNT = 1280
  const leafArr = new Float32Array(LEAF_COUNT * 3)
  const leafSeeds = new Float32Array(LEAF_COUNT)
  for (let i = 0; i < LEAF_COUNT; i++) leafSeeds[i] = Math.random()
  const leafGeo = new THREE.BufferGeometry()
  leafGeo.setAttribute('position', new THREE.BufferAttribute(leafArr, 3))
  leafGeo.setAttribute('aSeed', new THREE.BufferAttribute(leafSeeds, 1))
  const leafMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uTex: { value: leafTex } },
    transparent: true,
    depthWrite: false,
    vertexShader: [
      'attribute float aSeed;',
      'uniform float uTime;',
      'varying float vRot;',
      'varying float vSeed;',
      'void main() {',
      '  vRot = aSeed * 6.283 + uTime * (0.9 + aSeed * 1.4);',
      '  vSeed = aSeed;',
      '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
      '  gl_PointSize = (1.3 + aSeed * 1.0) * (205.0 / max(1.0, -mv.z));',
      '  gl_Position = projectionMatrix * mv;',
      '}',
    ].join('\n'),
    fragmentShader: [
      'uniform sampler2D uTex;',
      'varying float vRot;',
      'varying float vSeed;',
      'void main() {',
      '  vec2 p = gl_PointCoord - 0.5;',
      '  float c = cos(vRot), s = sin(vRot);',
      '  p = mat2(c, -s, s, c) * p + 0.5;',
      '  vec4 tex = texture2D(uTex, p);',
      '  if (tex.a < 0.02) discard;',
      '  vec3 dry = vec3(0.72, 0.62, 0.28);',
      '  vec3 col = mix(tex.rgb, dry, vSeed * 0.35);',
      '  gl_FragColor = vec4(col, tex.a * 0.9);',
      '}',
    ].join('\n'),
  })
  leafSystem = new THREE.Points(leafGeo, leafMat)
  leafSystem.frustumCulled = false
  leafSystem.visible = false
  scene.add(leafSystem)

  function emitSparks(pos, dirSign, count = 14) {
    sparkFlash = 22
    sparkLight.position.set(pos.x, pos.y + 0.65, pos.z)
    const n = Math.max(2, Math.round(count * qualityCfg.particleBudget))
    for (let i = 0; i < n; i++) {
      const p = sparkPool[sparkCursor]
      sparkCursor = (sparkCursor + 1) % sparkPool.length
      p.mesh.position.set(pos.x, pos.y + 0.45 + Math.random() * 0.35, pos.z)
      p.floorY = pos.y
      p.vx = dirSign * (3.2 + Math.random() * 6.5) + (Math.random() - 0.5) * 3
      p.vy = 2.6 + Math.random() * 5.8
      p.vz = (Math.random() - 0.5) * 8.5
      p.life = 0.30 + Math.random() * 0.24
      p.maxLife = p.life
      p.mesh.visible = true
      p.mat.opacity = 1
    }
  }

  function emitSkidmarks(pos, tan, right) {
    for (const side of [-0.95, 0.95]) {
      const sk = skidPool[skidCursor]
      skidCursor = (skidCursor + 1) % skidPool.length
      sk.mesh.position.set(pos.x + right.x * side - tan.x * 1.38, pos.y + 0.024, pos.z + right.z * side - tan.z * 1.38)
      sk.mesh.rotation.set(0, Math.atan2(tan.x, tan.z), 0)
      sk.life = 4.5
      sk.maxLife = 4.5
      sk.mesh.visible = true
      sk.mat.opacity = 0.55
    }
  }

  function spawnFbmPuff(x, y, z, vx, vy, vz, size0, size1, life, r, g, b, baseOp, glow) {
    if (qualityCfg.particleBudget < 0.99 && Math.random() > qualityCfg.particleBudget) return
    const p = smParticles[smokeCursor]
    smokeCursor = (smokeCursor + 1) % MAX_SMOKE
    p.x = x; p.y = y; p.z = z
    p.vx = vx; p.vy = vy; p.vz = vz
    p.size0 = size0; p.size1 = size1
    p.life = life; p.maxLife = life
    p.rot = Math.random() * Math.PI * 2
    p.rotVel = (Math.random() - 0.5) * 1.4
    p.r = r; p.g = g; p.b = b
    p.baseOp = baseOp
    p.glow = glow
  }

  function emitSmoke(pos, tan, right, intensity = 1.0, tailGlow = 0.0) {
    for (const side of [-0.95, 0.95]) {
      const wx = pos.x + (right ? right.x * side - tan.x * 1.38 : (Math.random() - 0.5) * 1.5)
      const wz = pos.z + (right ? right.z * side - tan.z * 1.38 : (Math.random() - 0.5) * 1.5)
      spawnFbmPuff(
        wx + (Math.random() - 0.5) * 0.25, pos.y + 0.28, wz + (Math.random() - 0.5) * 0.25,
        (Math.random() - 0.5) * 1.4, 0.75 + Math.random() * 0.85, (Math.random() - 0.5) * 1.4,
        0.55, 2.25 + intensity * 0.85, 0.65 + Math.random() * 0.30,
        0.92, 0.94, 0.97, Math.min(0.62, 0.38 * intensity), tailGlow
      )
    }
  }

  function emitCollisionBurstSmoke(pos, intensity = 1.0) {
    const n = 5
    for (let i = 0; i < n; i++) {
      spawnFbmPuff(
        pos.x + (Math.random() - 0.5) * 0.8, pos.y + 0.35 + Math.random() * 0.3, pos.z + (Math.random() - 0.5) * 0.8,
        (Math.random() - 0.5) * 3.8, 1.1 + Math.random() * 1.6, (Math.random() - 0.5) * 3.8,
        0.65, 2.8 + intensity * 1.2, 0.72 + Math.random() * 0.35,
        0.72, 0.74, 0.78, Math.min(0.68, 0.45 * intensity), 0.15
      )
    }
  }

  function emitWetRoostSpray(pos, tan, right, spdRatio, tailGlow) {
    if (!qualityCfg.wetLens) return
    for (const side of [-0.88, 0.88]) {
      spawnFbmPuff(
        pos.x + right.x * side - tan.x * 1.65, pos.y + 0.32, pos.z + right.z * side - tan.z * 1.65,
        -tan.x * 2.2 + (Math.random() - 0.5) * 1.1, 1.0 + spdRatio * 1.4, -tan.z * 2.2 + (Math.random() - 0.5) * 1.1,
        0.55, 2.4 + spdRatio * 1.5, 0.42 + Math.random() * 0.18,
        0.78, 0.86, 0.96, 0.24 + spdRatio * 0.16, tailGlow
      )
    }
  }

  function emitPuddleSplash(pos, tan, right, waterL, waterR, spdRatio) {
    for (const [side, wVal] of [[-0.95, waterL], [0.95, waterR]]) {
      if (wVal < 0.58) continue
      const sx = Math.sign(side)
      spawnFbmPuff(
        pos.x + right.x * side, pos.y + 0.35, pos.z + right.z * side,
        right.x * sx * (2.6 + spdRatio * 2.4) - tan.x * 1.4, 2.2 + spdRatio * 2.5, right.z * sx * (2.6 + spdRatio * 2.4) - tan.z * 1.4,
        0.65, 2.9 + spdRatio * 1.8, 0.48 + Math.random() * 0.20,
        0.84, 0.92, 1.0, 0.34 + wVal * 0.18, 0.12
      )
    }
  }

  function updateParticles(dt) {
    if (sparkFlash > 0.05) {
      sparkFlash *= Math.exp(-dt * 16)
      sparkLight.intensity = camMode === 2 && !cine.on ? sparkFlash * 0.04 : sparkFlash // 車內被車身擋住，只留微光
    } else {
      sparkLight.intensity = 0
    }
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
      if (p.mesh.position.y < p.floorY + 0.04) {
        p.mesh.position.y = p.floorY + 0.04
        p.vy = Math.abs(p.vy) * 0.42
      }
      p.mesh.lookAt(p.mesh.position.x + p.vx, p.mesh.position.y + p.vy, p.mesh.position.z + p.vz)
      p.mat.opacity = Math.max(0, p.life / p.maxLife)
    }
    if (activeTrack && activeTrack.theme) {
      smokeMat.uniforms.uTime.value = performance.now() * 0.001
      smokeMat.uniforms.uSunCol.value.set(activeTrack.theme.night ? '#38bdf8' : activeTrack.theme.sunColor)
      smokeMat.uniforms.uSkyCol.value.set(activeTrack.theme.hemiSky)
      smokeMat.uniforms.uFog.value.set(activeTrack.theme.fogColor)
    }
    for (let i = 0; i < MAX_SMOKE; i++) {
      const p = smParticles[i]
      const vBase = i * 4
      if (p.life <= 0) {
        for (let k = 0; k < 4; k++) smTintArr[(vBase + k) * 4 + 3] = 0
        continue
      }
      p.life -= dt
      if (p.life <= 0) {
        for (let k = 0; k < 4; k++) smTintArr[(vBase + k) * 4 + 3] = 0
        continue
      }
      p.vx *= Math.exp(-dt * 2.2)
      p.vz *= Math.exp(-dt * 2.2)
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.z += p.vz * dt
      p.rot += p.rotVel * dt
      const age = 1 - Math.max(0, p.life / p.maxLife)
      const sz = p.size0 + (p.size1 - p.size0) * Math.pow(age, 0.72)
      const op = p.baseOp * Math.sin(Math.min(1, age * 4.5) * Math.PI * 0.5) * (1 - age)
      for (let k = 0; k < 4; k++) {
        const i3 = (vBase + k) * 3, i4 = (vBase + k) * 4
        smPosArr[i3] = p.x; smPosArr[i3 + 1] = p.y; smPosArr[i3 + 2] = p.z
        smMetaArr[i4] = sz; smMetaArr[i4 + 1] = age; smMetaArr[i4 + 2] = p.rot; smMetaArr[i4 + 3] = p.seed
        smTintArr[i4] = p.r; smTintArr[i4 + 1] = p.g; smTintArr[i4 + 2] = p.b; smTintArr[i4 + 3] = op
        smGlowArr[vBase + k] = p.glow
      }
    }
    smGeo.attributes.position.needsUpdate = true
    smGeo.attributes.aMeta.needsUpdate = true
    smGeo.attributes.aTint.needsUpdate = true
    smGeo.attributes.aGlow.needsUpdate = true
    for (const sk of skidPool) {
      if (sk.life <= 0) continue
      sk.life -= dt
      if (sk.life <= 0) {
        sk.mesh.visible = false
        continue
      }
      sk.mat.opacity = Math.max(0, (sk.life / sk.maxLife) * 0.52)
    }
  }

  // ── 遊戲物理常數（40~45 秒單圈真實澳門街道節奏）──
  const MAX_SPEED = 2400
  const NITRO_MAX_SPEED = 3100
  const ACCEL = 1400
  const NITRO_ACCEL = 2500
  const BRAKE = -3800
  const DECEL = -850
  // 街機化重力：沿坡重力縮放、下坡超速上限、上坡高速額外阻力（功率受限）
  const GRAV_ARC = 9.81 * 3.0
  const OVERSPEED = 0.06
  const CLIMB_DRAG = 5.0
  // AI 步速：直線極速與彎速縮放（p 0..1）
  const AI_TOP = 0.925
  const AI_TOP_SPAN = 0.03
  const AI_PACE0 = 0.965
  const AI_PACE_SPAN = 0.042

  let roomState = null
  let standaloneSolo = false
  let serverOffsetMs = 0

  function getDriver() {
    const m = api.getMe && api.getMe()
    return (m && m.uid) ? m : { uid: 'solo_local', name: '你' }
  }

  function createSoloRoomState(trackId, laps) {
    const d = getDriver()
    // lab 除錯：?race_color=N 固定單機車色（預設 0；用於逐色檢視車體剪影）
    let soloColor = 0
    try {
      const n = parseInt(new URLSearchParams(location.search).get('race_color'), 10)
      if (Number.isInteger(n) && n >= 0 && n < CAR_COLORS.length) soloColor = n
    } catch (e) {}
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
        [d.uid]: { uid: d.uid, name: d.name, colorIdx: soloColor, totalZ: 0, x: -0.42, speed: 0, steer: 0, nitro: false, lap: 1, finished: false, finishMs: null },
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
  let touchSteer = 0
  let autoGas = true
  let camMode = 0
  const RACE_RECORDS_KEY = 'race.records.v1'
  const RACE_GHOST_KEY = 'race.ghost'
  let raceRecords = {}
  try {
    const raw = localStorage.getItem(RACE_RECORDS_KEY)
    if (raw) raceRecords = JSON.parse(raw) || {}
  } catch {}
  let ghostEnabled = true
  try {
    const gRaw = localStorage.getItem(RACE_GHOST_KEY)
    if (gRaw === '0') ghostEnabled = false
  } catch {}
  function saveRaceRecords() {
    try { localStorage.setItem(RACE_RECORDS_KEY, JSON.stringify(raceRecords)) } catch {}
  }
  function syncGhostBtn() {
    const btn = $('race-ghost-btn')
    if (!btn) return
    btn.textContent = ghostEnabled ? '👻 幽靈車：開' : '👻 幽靈車：關'
    btn.classList.toggle('pri', ghostEnabled)
  }
  syncGhostBtn()
  let lapSamples = []
  let lastSampleLapMs = -1
  let ghostMesh = null
  let ghostHoloMat = null
  function ensureGhostMesh() {
    if (ghostMesh) return ghostMesh
    ghostMesh = createCarMesh(1, 'GHOST', false)
    if (!ghostHoloMat) {
      ghostHoloMat = new THREE.MeshLambertMaterial({
        color: 0x7dd3fc,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.45,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      })
    }
    ghostMesh.root.traverse((obj) => {
      if (obj.material) {
        const prev = Array.isArray(obj.material) ? obj.material : [obj.material]
        for (const m of prev) {
          if (m && m !== ghostHoloMat && !m.userData.shared && m.dispose) m.dispose()
        }
        if (obj.isMesh && obj.geometry && obj.geometry.type === 'PlaneGeometry') {
          obj.visible = false
        } else if (obj.isMesh) {
          obj.material = ghostHoloMat
        } else {
          obj.visible = false
        }
      }
      obj.castShadow = false
      obj.receiveShadow = false
    })
    ghostMesh.root.visible = false
    scene.add(ghostMesh.root)
    return ghostMesh
  }
  // 幽靈車軌跡：每點取前後 4 點做二次回歸，濾掉取樣時間誤差（含舊存檔），並求出速度供平滑插值
  const ghostTracks = new WeakMap()
  const ghostPose = { z: 0, x: 0, psi: 0, steer: 0, speed: 0 }
  function ghostFit(ts, vs, i, lo, hi, out) {
    let s1 = 0, s2 = 0, s3 = 0, s4 = 0, y0 = 0, y1 = 0, y2 = 0
    const n = hi - lo + 1
    for (let k = lo; k <= hi; k++) {
      const d = (ts[k] - ts[i]) / 100, d2 = d * d, v = vs[k] - vs[i]
      s1 += d; s2 += d2; s3 += d2 * d; s4 += d2 * d2
      y0 += v; y1 += v * d; y2 += v * d2
    }
    const c0 = s2 * s4 - s3 * s3, c1 = s1 * s4 - s2 * s3, c2 = s1 * s3 - s2 * s2
    const det = n * c0 - s1 * c1 + s2 * c2
    if (n < 4 || Math.abs(det) < 1e-6) {
      const a = Math.max(0, i - 1), b = Math.min(ts.length - 1, i + 1)
      out[0] = vs[i]
      out[1] = (vs[b] - vs[a]) / Math.max(1, ts[b] - ts[a])
      return
    }
    out[0] = vs[i] + (y0 * c0 - y1 * c1 + y2 * c2) / det
    out[1] = (-y0 * c1 + y1 * (n * s4 - s2 * s2) - y2 * (n * s3 - s1 * s2)) / det / 100
  }
  function ghostTrack(samples) {
    let g = ghostTracks.get(samples)
    if (g) return g
    const TL = activeTrack.trackLength, ts = [], zs = [], xs = []
    for (const s of samples) {
      let z = s[1]
      const n = ts.length
      if (n && z < zs[n - 1] - TL / 2) z += TL // 最後一點可能已過終點線
      if (n && s[0] <= ts[n - 1]) continue
      ts.push(s[0]); zs.push(z); xs.push(s[2])
    }
    const n = ts.length, fit = [0, 0]
    g = { n, t: ts, z: new Float64Array(n), vz: new Float64Array(n), x: new Float64Array(n), vx: new Float64Array(n) }
    for (let i = 0; i < n; i++) {
      const lo = Math.max(0, i - 4), hi = Math.min(n - 1, i + 4)
      ghostFit(ts, zs, i, lo, hi, fit)
      g.z[i] = fit[0]; g.vz[i] = Math.max(0, fit[1])
      ghostFit(ts, xs, i, lo, hi, fit)
      g.x[i] = fit[0]; g.vx[i] = fit[1]
    }
    ghostTracks.set(samples, g)
    return g
  }
  // 回傳共用物件；幽靈車跑完後沿原速度滑行 1.2 秒再消失
  function sampleGhostAt(samples, tMs) {
    if (!samples || samples.length < 2 || !activeTrack) return null
    const g = ghostTrack(samples), n = g.n, o = ghostPose
    if (n < 2) return null
    let vz = 0, vx = 0
    if (tMs >= g.t[n - 1]) {
      const over = tMs - g.t[n - 1]
      if (over > 1200) return null
      vz = g.vz[n - 1]
      o.z = g.z[n - 1] + vz * over
      o.x = g.x[n - 1]
    } else {
      const tt = Math.max(g.t[0], tMs)
      let lo = 0, hi = n - 1
      while (lo + 1 < hi) {
        const mid = (lo + hi) >> 1
        if (g.t[mid] <= tt) lo = mid
        else hi = mid
      }
      const h = g.t[hi] - g.t[lo], f = (tt - g.t[lo]) / h, f2 = f * f, f3 = f2 * f
      const a = 2 * f3 - 3 * f2 + 1, b = (f3 - 2 * f2 + f) * h, c = 3 * f2 - 2 * f3, d = (f3 - f2) * h
      const da = (6 * f2 - 6 * f) / h, db = 3 * f2 - 4 * f + 1, dd = 3 * f2 - 2 * f
      o.z = a * g.z[lo] + b * g.vz[lo] + c * g.z[hi] + d * g.vz[hi]
      o.x = a * g.x[lo] + b * g.vx[lo] + c * g.x[hi] + d * g.vx[hi]
      vz = da * (g.z[lo] - g.z[hi]) + db * g.vz[lo] + dd * g.vz[hi]
      vx = da * (g.x[lo] - g.x[hi]) + db * g.vx[lo] + dd * g.vx[hi]
    }
    const mpz = activeTrack.worldLength / activeTrack.trackLength
    o.speed = Math.max(0, vz * 1000)
    o.psi = Math.max(-0.35, Math.min(0.35, Math.atan2(vx * (activeTrack.halfW - 1.25), Math.max(0.004, vz * mpz))))
    o.steer = Math.max(-1, Math.min(1, activeTrack.sampleTrack(o.z / activeTrack.trackLength).kappa * 6.4))
    return o
  }
  // 與玩家車同一個插值時刻，兩車相對位置才不會抖動
  function ghostRenderMs(simMs) {
    const a = local.physAlpha !== undefined ? local.physAlpha : 1
    return simMs - (1 - a) * FIXED_DT * 1000
  }
  function placeGhost(samples, simMs, dt) {
    const pt = sampleGhostAt(samples, ghostRenderMs(simMs))
    ghostMesh.root.visible = Boolean(pt)
    if (pt) placeCarOnTrack(ghostMesh, pt.z, pt.x, pt.steer, pt.psi, pt.speed, false, false, 0, 0, dt)
  }

  const local = {
    lapSimMs: 0,
    totalZ: 0,
    x: 0,
    vx: 0,
    psi: 0,
    yawRate: 0,
    latVel: 0,
    throttlePedal: 0,
    brakePedal: 0,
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
    vLoad: 1,
    lightT: 0,
    camFloat: 0,
    heave: 0,
    heaveVel: 0,
    ovCap: 0,
    camShake: 0,
    shakeAmp: 0,
    shakePhase: 0,
    hitCd: 0,
    prevZ: 0,
    prevX: 0,
    prevPsi: 0,
    prevRoll: 0,
    prevPitch: 0,
    physAcc: 0,
    physAlpha: 1,
    onKerb: false,
    skidding: false,
    kerbTimer: 0,
    shiftKick: 0,
  }

  let playerCar = createCarMesh(0, null, true)
  scene.add(playerCar.root)
  const opponentMeshes = new Map()

  function syncPlayerCarColor(colorIdx) {
    if (playerCar.colorIdx === colorIdx) return
    scene.remove(playerCar.root)
    playerCar.dispose()
    playerCar = createCarMesh(colorIdx, null, true)
    scene.add(playerCar.root)
  }

  // ══════════ 音訊 v2 開始：GT3 式純合成音響（引擎／輪胎／環境／混音／音樂）══════════
  // 全部原創合成：預渲染引擎迴圈緩衝（燃燒脈衝列＋汽缸差異＋排氣共振）→ 依轉速交叉淡化＋變速；
  // 單一總線（壓縮＋限幅＋軟削波保證峰值 < -1 dBFS），子匯流排與避讓；節點數於比賽中恆定。
  function raRng(seed) {
    let s = seed >>> 0
    return function () {
      s = (s + 0x6d2b79f5) >>> 0
      let t = s
      t = Math.imul(t ^ (t >>> 15), t | 1)
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }
  function raBq(kind, f, q, sr) {
    const w = (2 * Math.PI * f) / sr
    const al = Math.sin(w) / (2 * q)
    const cs = Math.cos(w)
    let b0, b1, b2
    if (kind === 'lp') { b0 = (1 - cs) / 2; b1 = 1 - cs; b2 = b0 }
    else { b0 = (1 + cs) / 2; b1 = -(1 + cs); b2 = b0 }
    const a0 = 1 + al
    return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: (-2 * cs) / a0, a2: (1 - al) / a0 }
  }
  // 環形雙遍濾波：第二遍寫回，使迴圈首尾狀態連續
  function raFilt(x, c) {
    const N = x.length
    let z1 = 0
    let z2 = 0
    for (let pass = 0; pass < 2; pass++) {
      for (let n = 0; n < N; n++) {
        const v = x[n]
        const o = c.b0 * v + z1
        z1 = c.b1 * v - c.a1 * o + z2
        z2 = c.b2 * v - c.a2 * o
        if (pass === 1) x[n] = o
      }
    }
  }
  function raNorm(x, rms, peakMax) {
    const N = x.length
    let m = 0
    for (let n = 0; n < N; n++) m += x[n]
    m /= N
    let e = 0
    for (let n = 0; n < N; n++) { x[n] -= m; e += x[n] * x[n] }
    const k = rms / Math.sqrt(e / N + 1e-12)
    let pk = 0
    for (let n = 0; n < N; n++) { x[n] *= k; pk = Math.max(pk, Math.abs(x[n])) }
    if (pk > peakMax) { const k2 = peakMax / pk; for (let n = 0; n < N; n++) x[n] *= k2 }
  }
  // 六缸（水平對臥）引擎：每 720° 6 次點火，左右氣缸排共振不同，缸間振幅／時序微差
  function raBuildEngine(sr, rpm, cycles, on, seed) {
    const rng = raRng(seed)
    const N = Math.round((cycles * 120 * sr) / rpm)
    const rpmN = (cycles * 120 * sr) / N
    const cyc = N / cycles
    const x = new Float32Array(N)
    const rn = Math.min(1, rpmN / 9000)
    const tail = Math.min(N - 1, Math.floor(sr * (on ? 0.024 : 0.032)))
    const cylAmp = [1.0, 0.93, 1.07, 0.96, 1.04, 0.9]
    const tau1 = on ? 0.0042 : 0.0078
    const tau2 = on ? 0.0021 : 0.0036
    const ampBase = on ? 1 : 0.5
    const TP = 6.2831853
    for (let c = 0; c < cycles; c++) {
      for (let k = 0; k < 6; k++) {
        const jit = (rng() - 0.5) * (on ? 0.014 : 0.045) * (cyc / 6)
        const pos = c * cyc + (k / 6) * cyc + jit
        const f1 = (k & 1 ? 238 : 196) * (0.85 + 0.35 * rn)
        const f2 = f1 * 3.07
        const f3 = f1 * 0.5
        const a = ampBase * cylAmp[k] * (0.93 + rng() * 0.14)
        const i0 = Math.floor(pos)
        const fr = pos - i0
        for (let j = 0; j < tail; j++) {
          const t = Math.max(0, (j - fr) / sr)
          const att = 1 - Math.exp(-t / 0.00022)
          const s = att * (Math.exp(-t / tau1) * Math.sin(TP * f1 * t) + 0.5 * Math.exp(-t / tau2) * Math.sin(TP * f2 * t + 0.8) + 0.4 * Math.exp(-t / 0.0034) * Math.sin(TP * f3 * t + 0.3))
          x[(((i0 + j) % N) + N) % N] += a * s
        }
        const nb = Math.floor(sr * 0.0022)
        const nbAmp = a * (on ? 0.55 : 0.12)
        for (let j = 0; j < nb; j++) x[(((i0 + j) % N) + N) % N] += nbAmp * (rng() * 2 - 1) * Math.exp(-j / (sr * 0.0006))
      }
    }
    // 進氣脈動噪聲（隨點火頻率起伏）
    // 噪聲先多產生 F 個樣本，首段與延伸段等功率交叉，使迴圈接縫連續
    let lp = 0
    const kLp = 1 - Math.exp((-TP * 1400) / sr)
    const F = Math.min(400, N >> 2)
    const nz = new Float32Array(N + F)
    for (let n = 0; n < N + F; n++) { lp += (rng() * 2 - 1 - lp) * kLp; nz[n] = lp }
    for (let n = 0; n < N; n++) {
      const m = 0.5 + 0.5 * Math.cos((TP * 6 * n) / cyc + 1.1)
      let v = nz[n]
      if (n < F) { const w = n / F; v = nz[n] * Math.sqrt(w) + nz[n + N] * Math.sqrt(1 - w) }
      x[n] += (on ? 0.66 : 0.18) * m * v
    }
    raNorm(x, 0.3, 4)
    const drive = on ? 2.3 : 1.15
    for (let n = 0; n < N; n++) { const v = x[n]; x[n] = Math.tanh(drive * (v + 0.1 * v * Math.abs(v))) }
    raFilt(x, raBq('lp', on ? 5200 : 2300, 0.7, sr))
    raFilt(x, raBq('hp', 38, 0.7, sr))
    raNorm(x, on ? 0.22 : 0.13, 0.95)
    return { data: x, N, rpmN }
  }
  // 油門收放爆音：稀疏短促爆裂＋低頻悶響
  function raBuildCrackle(sr, seed) {
    const rng = raRng(seed)
    const N = Math.floor(sr * 3)
    const x = new Float32Array(N)
    let t = Math.floor(sr * 0.05)
    while (t < N - sr * 0.1) {
      const a = 0.35 + rng() * 0.65
      const len = Math.floor(sr * (0.004 + rng() * 0.008))
      const f = 110 + rng() * 70
      for (let j = 0; j < len * 3 && t + j < N; j++) {
        const e = Math.exp(-j / len)
        x[t + j] += a * e * ((rng() * 2 - 1) * 0.8 + 0.7 * Math.sin((6.2831853 * f * j) / sr))
      }
      t += Math.floor(sr * (0.03 + -Math.log(1 - rng() * 0.98) * 0.1))
    }
    raFilt(x, raBq('hp', 90, 0.7, sr))
    raNorm(x, 0.12, 0.9)
    return x
  }
  function raBuildIR(sr, seed) {
    const rng = raRng(seed)
    const N = Math.floor(sr * 1.1)
    const L = new Float32Array(N)
    const R = new Float32Array(N)
    const taps = [0.011, 0.019, 0.027, 0.041, 0.057, 0.073]
    for (let k = 0; k < taps.length; k++) {
      const p = Math.floor(taps[k] * sr)
      L[p] += 0.8 / (1 + k * 0.5) * (rng() > 0.5 ? 1 : -1)
      R[p + 17 + k * 5] += 0.8 / (1 + k * 0.5) * (rng() > 0.5 ? 1 : -1)
    }
    let l1 = 0
    let r1 = 0
    for (let n = 0; n < N; n++) {
      const e = Math.exp((-3.2 * n) / (sr * 0.9)) * Math.min(1, n / (sr * 0.02))
      const k = 0.5 * Math.exp((-n * 2.2) / sr) + 0.08
      l1 += (rng() * 2 - 1 - l1) * k
      r1 += (rng() * 2 - 1 - r1) * k
      L[n] += l1 * e * 0.45
      R[n] += r1 * e * 0.45
    }
    return [L, R]
  }
  function raBuildNoise(sr, pink, seed) {
    const rng = raRng(seed)
    const N = Math.floor(sr * 4)
    const x = new Float32Array(N)
    let b0 = 0, b1 = 0, b2 = 0
    for (let n = 0; n < N; n++) {
      const w = rng() * 2 - 1
      if (pink) { b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; x[n] = (b0 + b1 + b2 + w * 0.1848) * 0.25 } else x[n] = w * 0.7
    }
    return x
  }
  const RA_ANCH = [900, 2200, 3700, 5300, 7000, 8800]
  const RA_CYC = [4, 9, 14, 14, 14, 14]

  // ── 音訊圖建構（ctx 可為 AudioContext 或 OfflineAudioContext）──
  function raCreate(ctx, opts) {
    opts = opts || {}
    const SR = ctx.sampleRate
    const A = { ctx, ready: false, mode: 0 }
    const gn = (v) => { const n = ctx.createGain(); n.gain.value = v; return n }
    const bqf = (type, f, q, g) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; if (q != null) n.Q.value = q; if (g != null) n.gain.value = g; return n }
    const tc = (p, v, tau) => p.setTargetAtTime(v, ctx.currentTime, tau)
    const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
    const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }

    // 總線：masterIn → 壓縮 → 限幅 → 軟削波（峰值上限 0.868 ≈ -1.2 dBFS）→ 總開關 → 輸出
    const masterIn = gn(0.52)
    const dcHp = bqf('highpass', 22, 0.7)
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -16; comp.knee.value = 14; comp.ratio.value = 3.5; comp.attack.value = 0.006; comp.release.value = 0.2
    const lim = ctx.createDynamicsCompressor()
    lim.threshold.value = -5; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.08
    const clip = ctx.createWaveShaper()
    const curve = new Float32Array(2049)
    for (let i = 0; i < 2049; i++) {
      const xx = (i - 1024) / 1024
      const ax = Math.abs(xx)
      const y = ax <= 0.7 ? ax : 0.7 + 0.18 * Math.tanh((ax - 0.7) / 0.18)
      curve[i] = xx < 0 ? -y : y
    }
    clip.curve = curve
    clip.oversample = '2x'
    const masterOut = gn(0)
    masterIn.connect(dcHp); dcHp.connect(comp); comp.connect(lim); lim.connect(clip); clip.connect(masterOut); masterOut.connect(ctx.destination)
    A.out = clip

    // 子匯流排（世界組可避讓；cue／音樂不被避讓）
    const worldSum = gn(1)
    const worldOn = gn(0)
    const worldDuck = gn(1)
    worldSum.connect(worldOn); worldOn.connect(worldDuck); worldDuck.connect(masterIn)
    const busEng = gn(0.6), busOpp = gn(0.85), busTyre = gn(0.3), busAmb = gn(0.6)
    const busSfx = gn(1), busMusic = gn(0)
    busEng.connect(worldSum); busOpp.connect(worldSum); busTyre.connect(worldSum); busAmb.connect(worldSum)
    busSfx.connect(masterIn); busMusic.connect(masterIn)
    A.busSfx = busSfx
    A.buses = { eng: busEng, opp: busOpp, tyre: busTyre, amb: busAmb, sfx: busSfx, music: busMusic }

    // 牆面反射（左右各一條短延遲）＋場景殘響（卷積）
    const reflIn = gn(1)
    busEng.connect(reflIn); busTyre.connect(reflIn); busOpp.connect(reflIn)
    const dly = [], dlyG = []
    for (let s = 0; s < 2; s++) {
      const d = ctx.createDelay(0.12)
      d.delayTime.value = 0.02
      const f = bqf('lowpass', 3800, 0.6)
      const g = gn(0)
      const p = ctx.createStereoPanner()
      p.pan.value = s ? 0.85 : -0.85
      reflIn.connect(d); d.connect(f); f.connect(g); g.connect(p); p.connect(worldSum)
      dly.push(d); dlyG.push(g)
    }
    const conv = ctx.createConvolver()
    const convG = gn(0.1)
    reflIn.connect(conv); conv.connect(convG); convG.connect(worldSum)

    // 引擎：on／off 兩層 × 6 轉速錨點，皆為迴圈緩衝
    const engSum = gn(1)
    const cutG = gn(1)
    const limG = gn(1)
    engSum.connect(cutG); cutG.connect(limG)
    const extHp = bqf('highpass', 55, 0.7)
    const extPk = bqf('peaking', 1100, 0.8, 2.5)
    const extHs = bqf('highshelf', 4500, 0.7, 3)
    const extG = gn(1)
    limG.connect(extHp); extHp.connect(extPk); extPk.connect(extHs); extHs.connect(extG)
    const ckLp = bqf('lowpass', 2100, 0.6)
    const ckPk = bqf('peaking', 110, 1.2, 4)
    const ckG = gn(0)
    limG.connect(ckLp); ckLp.connect(ckPk); ckPk.connect(ckG)
    extG.connect(busEng); ckG.connect(busEng)
    const engSrc = [[], []], engG = [[], []], engRate = [[], []], engNative = [[], []]
    for (let l = 0; l < 2; l++) for (let i = 0; i < 6; i++) {
      const s = ctx.createBufferSource(); s.loop = true
      const g = gn(0)
      s.connect(g); g.connect(engSum)
      engSrc[l].push(s); engG[l].push(g); engRate[l].push(1); engNative[l].push(RA_ANCH[i])
    }
    // 爆音層（閘控）
    const crSrc = ctx.createBufferSource(); crSrc.loop = true
    const crBp = bqf('bandpass', 1500, 0.55)
    const crGate = gn(0)
    crSrc.connect(crBp); crBp.connect(crGate); crGate.connect(engSum)
    // 進氣怒吼＋變速箱嘯叫
    const nA = ctx.createBufferSource(), nB = ctx.createBufferSource(), nC = ctx.createBufferSource()
    nA.loop = nB.loop = nC.loop = true
    const inBp = bqf('bandpass', 400, 3)
    const inG = gn(0)
    nA.connect(inBp); inBp.connect(inG); inG.connect(ckLp)
    const whOsc = ctx.createOscillator(); whOsc.type = 'triangle'; whOsc.frequency.value = 300
    const whG = gn(0)
    whOsc.connect(whG); whG.connect(ckLp); whG.connect(extHp)

    // 輪胎／路面／風
    // 胎面摩擦：兩段寬頻噪聲（低頻刮擦＋中頻嘶磨），以低頻黏滑調變出粗糙顆粒；不使用任何單音振盪器，避免哨音
    const sqChop = gn(0.62)
    const sqLp = bqf('lowpass', 2100, 0.5)
    const sqB1 = bqf('bandpass', 430, 1.3), sqB2 = bqf('bandpass', 860, 1.6), sqB3 = bqf('bandpass', 640, 4.5)
    const sqG1 = gn(0), sqG2 = gn(0), sqG3 = gn(0)
    nC.connect(sqB1); sqB1.connect(sqG1); sqG1.connect(sqChop)
    nA.connect(sqB2); sqB2.connect(sqG2); sqG2.connect(sqChop)
    nB.connect(sqB3); sqB3.connect(sqG3); sqG3.connect(sqChop)
    sqChop.connect(sqLp); sqLp.connect(busTyre)
    const sqLfoA = ctx.createOscillator(), sqLfoB = ctx.createOscillator()
    sqLfoA.type = 'sawtooth'; sqLfoA.frequency.value = 29
    sqLfoB.type = 'triangle'; sqLfoB.frequency.value = 43
    const sqLfoGA = gn(0.2), sqLfoGB = gn(0.16)
    sqLfoA.connect(sqLfoGA); sqLfoGA.connect(sqChop.gain)
    sqLfoB.connect(sqLfoGB); sqLfoGB.connect(sqChop.gain)
    const scBp = bqf('bandpass', 520, 1.1)
    const scG = gn(0)
    nB.connect(scBp); scBp.connect(scG); scG.connect(busTyre)
    const rdLp = bqf('lowpass', 240, 0.7)
    const rdG = gn(0)
    nC.connect(rdLp); rdLp.connect(rdG); rdG.connect(busTyre)
    const rdBp = bqf('bandpass', 700, 0.6)
    const rdG2 = gn(0)
    nB.connect(rdBp); rdBp.connect(rdG2); rdG2.connect(busTyre)
    const wdLp = bqf('lowpass', 700, 0.5)
    const wdG = gn(0)
    nA.connect(wdLp); wdLp.connect(wdG); wdG.connect(busAmb)
    const hsHp = bqf('highpass', 2600, 0.6)
    const hsG = gn(0)
    nB.connect(hsHp); hsHp.connect(hsG); hsG.connect(busTyre)
    const kbOsc = ctx.createOscillator(); kbOsc.type = 'sawtooth'; kbOsc.frequency.value = 40
    const kbLp = bqf('lowpass', 320, 0.8)
    const kbG = gn(0)
    kbOsc.connect(kbLp); nC.connect(kbLp); kbLp.connect(kbG); kbG.connect(busTyre)
    const wlBp = bqf('bandpass', 2200, 1.3)
    const wlG = gn(0)
    nA.connect(wlBp); wlBp.connect(wlG); wlG.connect(busTyre)
    const wlLo = bqf('bandpass', 380, 0.9)
    const wlLoG = gn(0)
    nC.connect(wlLo); wlLo.connect(wlLoG); wlLoG.connect(busTyre)

    // 環境：人群、海浪、雨
    const lfos = []
    const mkLfo = (f) => { const o = ctx.createOscillator(); o.frequency.value = f; lfos.push(o); return o }
    const crowdG = gn(0)
    const cf = [[560, 1.4, 0.33], [1250, 2, 0.57], [2500, 2.5, 0.91]]
    for (let i = 0; i < 3; i++) {
      const b = bqf('bandpass', cf[i][0], cf[i][1])
      const g = gn(0.45)
      const lf = mkLfo(cf[i][2]); const lg = gn(0.3)
      lf.connect(lg); lg.connect(g.gain)
      nB.connect(b); b.connect(g); g.connect(crowdG)
    }
    crowdG.connect(busAmb)
    const seaG = gn(0)
    const seaLp = bqf('lowpass', 430, 0.5)
    const seaG1 = gn(0.5); const seaL1 = mkLfo(0.11); const seaD1 = gn(0.35)
    seaL1.connect(seaD1); seaD1.connect(seaG1.gain)
    nC.connect(seaLp); seaLp.connect(seaG1); seaG1.connect(seaG)
    const seaBp = bqf('bandpass', 1900, 0.5)
    const seaG2 = gn(0.12); const seaL2 = mkLfo(0.14); const seaD2 = gn(0.1)
    seaL2.connect(seaD2); seaD2.connect(seaG2.gain)
    nA.connect(seaBp); seaBp.connect(seaG2); seaG2.connect(seaG)
    seaG.connect(busAmb)
    const rainG = gn(0)
    const rnHp = bqf('highpass', 1500, 0.6); const rnLp = bqf('lowpass', 9000, 0.6)
    nB.connect(rnHp); rnHp.connect(rnLp); rnLp.connect(rainG)
    const rnBp = bqf('bandpass', 3400, 0.7); const rnG2 = gn(0.5); const rnL = mkLfo(0.7); const rnD = gn(0.18)
    rnL.connect(rnD); rnD.connect(rnG2.gain)
    nA.connect(rnBp); rnBp.connect(rnG2); rnG2.connect(rainG)
    const roofBp = bqf('bandpass', 900, 0.8); const roofG = gn(0)
    nC.connect(roofBp); roofBp.connect(roofG); roofG.connect(rainG)
    rainG.connect(busAmb)

    // 對手引擎：3 個固定語音槽（共用緩衝，低／高轉速兩源交叉）
    const vox = []
    for (let v = 0; v < 3; v++) {
      const sa = ctx.createBufferSource(), sb = ctx.createBufferSource()
      sa.loop = sb.loop = true
      const ga = gn(0), gb = gn(0)
      const lp = bqf('lowpass', 6000, 0.6)
      const vg = gn(0)
      const pan = ctx.createStereoPanner()
      sa.connect(ga); sb.connect(gb); ga.connect(lp); gb.connect(lp); lp.connect(vg); vg.connect(pan); pan.connect(busOpp)
      vox.push({ sa, sb, ga, gb, lp, vg, pan, id: -1, pd: 0, vr: 0, rpm: 4000, gain: 0 })
    }

    // 狀態
    const S = { mode: 0, enabled: false, rpm: 1000, throttle: 0, brake: 0, gear: 1, kmh: 0, nitro: false, latG: 0, skid: 0, abs: 0, kerb: 0, wall: 0, venue: 'macau', cam: 0, u: 0, dL: 6, dR: 6, ratio: 0, opp: [{ on: 0, id: 0, dx: 0, dz: 0, d2: 0, rpm: 4000, ld: 1 }, { on: 0, id: 0, dx: 0, dz: 0, d2: 0, rpm: 4000, ld: 1 }, { on: 0, id: 0, dx: 0, dz: 0, d2: 0, rpm: 4000, ld: 1 }] }
    A.S = S
    const R = { t: -1, rpm: 1000, load: 0, loadA: 0, gear: 0, cut: 0, blip: 0, limT: 0, limPh: 0, pop: 0, popAmp: 0, prevLoadT: 0, slip: 0, kerb: 0, wall: 0, c: 0, world: 0, rng: raRng(77) }
    const aw = new Float32Array(6)
    const awO = new Float32Array(3)
    let buildQ = []
    let built = 0
    let ir = null
    A.pending = () => buildQ.length

    function bufOf(data, rate) { const b = ctx.createBuffer(1, data.length, rate || SR); b.copyToChannel(data, 0); return b }
    // 建構任務：每個任務 < 約 12 ms，由 pump 依預算逐個執行
    function enqueue() {
      for (let l = 0; l < 2; l++) for (let i = 0; i < 6; i++) buildQ.push(() => {
        const r = raBuildEngine(SR, RA_ANCH[i], RA_CYC[i], l === 0, 1000 + l * 100 + i)
        const src = engSrc[l][i]
        src.buffer = bufOf(r.data)
        engNative[l][i] = r.rpmN
        src.start(0, R.rng() * 0.05)
        if (l === 0 && (i === 2 || i === 4)) A.oppBuf[i === 2 ? 0 : 1] = { buf: src.buffer, native: r.rpmN }
      })
      buildQ.push(() => { crSrc.buffer = bufOf(raBuildCrackle(SR, 91)); crSrc.start(0, 0) })
      buildQ.push(() => {
        const [L, Rr] = raBuildIR(SR, 5)
        const b = ctx.createBuffer(2, L.length, SR); b.copyToChannel(L, 0); b.copyToChannel(Rr, 1); conv.buffer = b
      })
      buildQ.push(() => {
        const wn = bufOf(raBuildNoise(SR, false, 11)), pn = bufOf(raBuildNoise(SR, true, 12))
        nA.buffer = wn; nB.buffer = wn; nC.buffer = pn
        nA.start(0, 0); nB.start(0, 1.7); nC.start(0, 0.9)
        whOsc.start(); sqLfoA.start(); sqLfoB.start(); kbOsc.start(); for (const o of lfos) o.start()
      })
      buildQ.push(() => {
        for (let v = 0; v < 3; v++) {
          vox[v].sa.buffer = A.oppBuf[0].buf; vox[v].sb.buffer = A.oppBuf[1].buf
          vox[v].sa.start(0, v * 0.07); vox[v].sb.start(0, v * 0.05)
        }
      })
    }
    A.oppBuf = [null, null]
    A.pump = (budgetMs) => {
      const t0 = performance.now()
      while (buildQ.length && performance.now() - t0 < budgetMs) { buildQ.shift()(); built++ }
      if (!buildQ.length && !A.ready) { A.ready = true; A.onReady && A.onReady() }
      return buildQ.length
    }
    enqueue()
    A.buildAll = () => { A.pump(1e9) }
    function schedPump() { if (A.pending() === 0 || A._timer) return; A._timer = setTimeout(() => { A._timer = 0; A.pump(10); schedPump() }, 0) }
    if (!opts.immediate) schedPump()

    // 一次性事件
    A.duck = (depth, hold, rel) => {
      const t = ctx.currentTime
      const p = worldDuck.gain
      p.cancelScheduledValues(t); p.setTargetAtTime(depth, t, 0.008); p.setTargetAtTime(1, t + hold, rel / 3)
    }
    A.thunk = (vol) => {
      const t = ctx.currentTime
      const o = ctx.createOscillator(); const g = gn(0)
      o.frequency.setValueAtTime(95, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.09)
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.11)
      o.connect(g); g.connect(busEng)
      o.start(t); o.stop(t + 0.12)
      o.onended = () => { o.disconnect(); g.disconnect() }
    }
    A.tone = (freq, dur, type, vol) => {
      const t = ctx.currentTime
      const o = ctx.createOscillator(); const g = gn(0); const f = bqf('lowpass', Math.min(7000, freq * 4), 0.7)
      o.type = type; o.frequency.value = freq
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0008, t + dur)
      o.connect(f); f.connect(g); g.connect(busSfx)
      o.start(t); o.stop(t + dur + 0.02)
      o.onended = () => { o.disconnect(); f.disconnect(); g.disconnect() }
      if (vol >= 0.09) A.duck(0.62, dur * 0.5, 0.45)
    }

    function anchorW(rpm, out) {
      const n = out.length
      out.fill(0)
      if (rpm <= RA_ANCH[0]) { out[0] = 1; return }
      if (rpm >= RA_ANCH[n - 1]) { out[n - 1] = 1; return }
      let i = 0
      while (rpm >= RA_ANCH[i + 1]) i++
      const t = Math.log(rpm / RA_ANCH[i]) / Math.log(RA_ANCH[i + 1] / RA_ANCH[i])
      out[i] = Math.cos(t * 1.5707963); out[i + 1] = Math.sin(t * 1.5707963)
    }

    // ── 每幀更新 ──
    A.update = () => {
      const now = ctx.currentTime
      tc(masterOut.gain, S.enabled ? 1 : 0, S.enabled ? 0.04 : 0.025)
      let dt = R.t < 0 ? 0.016 : now - R.t
      if (dt < 0.007) return
      R.t = now
      if (dt > 0.1) dt = 0.1
      const en = S.enabled && A.ready
      if (!en) return
      const inRace = S.mode === 2
      R.world += ((inRace ? 1 : 0) - R.world) * (1 - Math.exp(-dt / 0.25))
      tc(worldOn.gain, R.world, 0.12)
      const wantMusic = S.mode === 1
      musicTick(now, wantMusic)
      if (R.world < 0.003 && !inRace) { tc(dlyG[0].gain, 0, 0.1); tc(dlyG[1].gain, 0, 0.1); tc(convG.gain, 0.2, 0.3); return }

      const rpmN = clamp((S.rpm - 900) / 7900, 0, 1)
      const thr = S.throttle
      // 換檔：升檔斷油（切到 off 層）、降檔補油
      if (S.gear !== R.gear) {
        if (R.gear > 0 && S.kmh > 25 && Math.abs(S.gear - R.gear) === 1) {
          if (S.gear > R.gear) { R.cut = 0.09; A.thunk(0.16); R.pop = 0.28; R.popAmp = 0.45 }
          else { R.cut = 0.04; R.blip = 0.16; A.thunk(0.22); R.pop = 0.45; R.popAmp = 0.7 }
        }
        R.gear = S.gear
      }
      if (R.cut > 0) R.cut -= dt
      if (R.blip > 0) R.blip -= dt
      // 鬆油門：爆音
      const loadT = clamp(thr * (1 - S.brake * 0.6), 0, 1)
      if (R.prevLoadT > 0.6 && loadT < 0.2 && S.rpm > 4200) { R.pop = 0.9 + rpmN * 0.9; R.popAmp = 0.4 + 0.5 * rpmN }
      R.prevLoadT = loadT
      // 轉速動態（含補油、限轉器抖動）
      let tgt = S.rpm + (R.blip > 0 ? 850 * Math.sin((R.blip / 0.16) * 3.14159) : 0)
      if (S.rpm > 8400 && thr > 0.6) R.limT += dt; else R.limT = 0
      const limOn = R.limT > 0.12
      if (limOn) { R.limPh += dt * 13; tgt = 8500 + (R.limPh % 1 < 0.55 ? 0 : -330) } else R.limPh = 0
      R.rpm += (tgt - R.rpm) * (1 - Math.exp(-dt / (tgt > R.rpm ? 0.04 : 0.065)))
      R.load += (loadT - R.load) * (1 - Math.exp(-dt / 0.07))
      R.loadA += ((R.cut > 0 ? 0 : R.load) - R.loadA) * (1 - Math.exp(-dt / 0.025))
      const onW = Math.sqrt(R.loadA), offW = Math.sqrt(1 - R.loadA) * 0.85
      const vol = 0.42 + 0.58 * rpmN + (S.nitro ? 0.1 : 0)
      anchorW(R.rpm, aw)
      for (let i = 0; i < 6; i++) {
        const w = aw[i]
        if (w > 0.001) {
          tc(engSrc[0][i].playbackRate, R.rpm / engNative[0][i], 0.012)
          tc(engSrc[1][i].playbackRate, R.rpm / engNative[1][i], 0.012)
        }
        tc(engG[0][i].gain, w * onW * vol, 0.014)
        tc(engG[1][i].gain, w * offW * vol * (0.55 + 0.45 * rpmN), 0.014)
      }
      tc(cutG.gain, R.cut > 0 ? 0.3 : 1, 0.006)
      tc(limG.gain, limOn ? (R.limPh % 1 < 0.55 ? 1 : 0.2) : 1, 0.005)
      if (R.pop > 0) { R.pop -= dt; tc(crGate.gain, R.pop > 0 ? R.popAmp * Math.min(1, R.pop / 0.5) : 0, 0.02) } else tc(crGate.gain, 0, 0.03)
      tc(crBp.frequency, 900 + rpmN * 1500, 0.05)
      // 座艙／車外音色權重
      const cT = S.cam === 2 ? 1 : S.cam === 1 ? 0.55 : S.cam === 3 ? 0.12 : 0.18
      R.c += (cT - R.c) * (1 - Math.exp(-dt / 0.12))
      const c = R.c
      tc(ckG.gain, c * 1.05, 0.05); tc(extG.gain, 1 - c * 0.92, 0.05)
      tc(inBp.frequency, clamp(S.rpm / 20 * 2, 160, 900), 0.05)
      tc(inG.gain, 0.2 * Math.pow(R.loadA, 1.5) * rpmN * (0.4 + c), 0.04)
      tc(whOsc.frequency, 90 + S.kmh * 8.5, 0.05)
      tc(whG.gain, 0.012 * Math.min(1, S.kmh / 140) * (0.5 + 0.5 * (1 - R.loadA)) * (0.35 + c), 0.06)

      // 輪胎、路面
      const sp = Math.min(1, S.kmh / 250)
      let slipT = Math.max(S.skid * 0.55, (Math.abs(S.latG) - 0.85) / 1.1, S.abs * 0.4, (S.brake > 0.6 && S.kmh > 90 ? 0.18 : 0))
      slipT = clamp(slipT, 0, 1) * Math.min(1, S.kmh / 70)
      R.slip += (slipT - R.slip) * (1 - Math.exp(-dt / (slipT > R.slip ? 0.05 : 0.14)))
      const wet = S.venue === 'tokyo' ? 1 : 0
      const sq = sstep(0.22, 0.85, R.slip) * (1 - 0.3 * wet)
      const sqV = sq * (1 - 0.35 * c)
      tc(sqG1.gain, sqV * 1.5, 0.04); tc(sqB1.frequency, 360 + sp * 110 + R.slip * 120, 0.06)
      tc(sqG2.gain, sqV * 0.9, 0.04); tc(sqB2.frequency, 740 + sp * 160 + R.slip * 180, 0.06)
      tc(sqG3.gain, sqV * R.slip * 0.8, 0.05); tc(sqB3.frequency, 560 + sp * 90 + R.slip * 130, 0.06)
      tc(sqLfoA.frequency, 22 + sp * 26, 0.1); tc(sqLfoB.frequency, 37 + sp * 31, 0.1)
      tc(scG.gain, (R.slip * 0.5 + Math.max(0, Math.abs(S.latG) - 0.5) * 0.08) * (1 - 0.3 * c), 0.04)
      tc(scBp.frequency, 380 + R.slip * 420, 0.05)
      tc(rdG.gain, Math.pow(sp, 1.2) * 0.8 * (0.8 + 0.5 * c), 0.08); tc(rdLp.frequency, 130 + S.kmh * 2.2, 0.08)
      tc(rdG2.gain, Math.pow(sp, 1.5) * 0.3 * (0.8 + 0.4 * c), 0.08); tc(rdBp.frequency, 500 + S.kmh * 3, 0.08)
      tc(wdG.gain, sp * sp * 0.55 * (1 - 0.55 * c) + (S.venue === 'alpine' ? 0.03 : 0), 0.1); tc(wdLp.frequency, 380 + sp * 1500, 0.1)
      tc(hsG.gain, wet * Math.pow(sp, 1.1) * 0.16 * (1 - 0.3 * c), 0.1)
      R.kerb += (S.kerb - R.kerb) * (1 - Math.exp(-dt / 0.03))
      tc(kbG.gain, R.kerb * 0.55 * Math.min(1, S.kmh / 60), 0.03); tc(kbOsc.frequency, 20 + S.kmh * 0.42, 0.04)
      R.wall += (S.wall - R.wall) * (1 - Math.exp(-dt / 0.04))
      const wl = R.wall * Math.min(1, S.kmh / 100)
      tc(wlG.gain, wl * 0.5, 0.03); tc(wlBp.frequency, 1300 + S.kmh * 5, 0.05); tc(wlLoG.gain, wl * 0.6, 0.03)

      // 環境
      const d0 = Math.min(S.u, 1 - S.u)
      tc(crowdG.gain, (1 - sstep(0, 0.07, d0)) * 0.38 * (1 - 0.5 * c), 0.25)
      const seaK = S.venue === 'sunset' ? 0.8 : S.venue === 'macau' ? 0.4 : 0
      tc(seaG.gain, seaK * 0.3 * (1 - 0.6 * sp) * (1 - 0.5 * c), 0.4)
      tc(rainG.gain, wet * 0.17 * (1 - 0.25 * c), 0.4); tc(roofG.gain, c * wet * 0.5, 0.3)

      // 牆面反射／場景殘響：近牆時延遲短、增益高；場地決定吸收與殘響
      const wallF = S.venue === 'tokyo' ? 1.15 : S.venue === 'macau' ? 1 : S.venue === 'sunset' ? 0.6 : 0.4
      tc(dly[0].delayTime, clamp((2 * S.dL) / 343, 0.003, 0.11), 0.08); tc(dly[1].delayTime, clamp((2 * S.dR) / 343, 0.003, 0.11), 0.08)
      tc(dlyG[0].gain, wallF * 0.5 / (1 + S.dL / 3.5) * (0.4 + 0.6 * sp), 0.1); tc(dlyG[1].gain, wallF * 0.5 / (1 + S.dR / 3.5) * (0.4 + 0.6 * sp), 0.1)
      const revK = S.venue === 'tokyo' ? 0.22 : S.venue === 'macau' ? 0.17 : S.venue === 'sunset' ? 0.1 : 0.07
      tc(convG.gain, revK * (1 - 0.3 * c) * (0.8 + 0.4 * Math.sin(S.u * 6.2832 * 3)), 0.3)

      // 對手：最近 3 台。依 id 維持語音槽，Doppler＝距離變化率
      for (let k = 0; k < 3; k++) { awO[k] = -1 }
      for (let k = 0; k < 3; k++) {
        const o = S.opp[k]
        if (!o.on) continue
        let slot = -1
        for (let v = 0; v < 3; v++) if (vox[v].id === o.id) slot = v
        if (slot < 0) {
          for (let v = 0; v < 3 && slot < 0; v++) {
            let used = vox[v].id >= 0
            if (used) { used = false; for (let q = 0; q < 3; q++) if (S.opp[q].on && S.opp[q].id === vox[v].id) used = true }
            if (!used) slot = v
          }
          if (slot < 0) continue
          vox[slot].id = o.id; vox[slot].pd = -1
        }
        awO[k] = slot
      }
      for (let v = 0; v < 3; v++) {
        const V = vox[v]
        let found = null
        for (let k = 0; k < 3; k++) if (awO[k] === v) found = S.opp[k]
        if (!found) { V.id = -1; tc(V.vg.gain, 0, 0.04); continue }
        const d = Math.sqrt(found.dx * found.dx + found.dz * found.dz + 2.25)
        const vr = V.pd < 0 ? 0 : (d - V.pd) / dt
        V.pd = d
        V.vr += (clamp(vr, -80, 80) - V.vr) * (1 - Math.exp(-dt / 0.12))
        const dop = 343 / (343 + V.vr)
        const rr = clamp(found.rpm, 3000, 8800)
        const wHi = clamp((rr - 4200) / 2400, 0, 1)
        tc(V.sa.playbackRate, (rr / A.oppBuf[0].native) * dop, 0.03); tc(V.sb.playbackRate, (rr / A.oppBuf[1].native) * dop, 0.03)
        tc(V.ga.gain, Math.cos(wHi * 1.5707963), 0.03); tc(V.gb.gain, Math.sin(wHi * 1.5707963), 0.03)
        const behind = found.dz < 0 ? 0.7 : 1
        const att = (1.0 / (1 + Math.pow(d / 9, 1.6))) * (d > 150 ? 0 : 1) * behind * (0.85 + 0.15 * found.ld) * (1 - 0.35 * c)
        tc(V.vg.gain, att, 0.05)
        tc(V.lp.frequency, (1600 + 8500 / (1 + d / 22)) * (found.dz < 0 ? 0.6 : 1) * (1 - 0.3 * c), 0.06)
        tc(V.pan.pan, clamp(found.dx / Math.max(d, 3.5), -0.9, 0.9), 0.04)
      }
    }

    // ── 原創生成式音樂（大廳／結算）：爵士電子、靜謐 ──
    let M = null
    const CH = { m9: [0, 3, 7, 10, 14], d13: [0, 4, 7, 10, 14, 21], M9: [0, 4, 7, 11, 14], m7: [0, 3, 7, 10], M7s: [0, 4, 7, 11, 18] }
    const MEL = { m9: [0, 2, 3, 5, 7, 10, 12, 14], d13: [0, 2, 4, 7, 9, 10, 12, 14], M9: [0, 2, 4, 7, 9, 11, 12, 14], m7: [0, 2, 3, 5, 7, 10, 12, 14], M7s: [0, 2, 4, 6, 7, 11, 12, 14] }
    const PROG = [
      [[50, 'm9'], [43, 'd13'], [48, 'M9'], [45, 'm7']],
      [[53, 'M9'], [52, 'm7'], [50, 'm9'], [43, 'd13']],
      [[45, 'm9'], [50, 'd13'], [55, 'M9'], [48, 'M7s']],
    ]
    const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12)
    function musicBuild() {
      const m = { rng: raRng(2024), next: 0, step: 0, bar: 0, prog: 0, oscs: [], pad: [], ep: [], padI: 0, epI: 0, mel: 72, born: ctx.currentTime }
      const reg = (o) => { m.oscs.push(o); o.start(); return o }
      const mix = gn(0.9); mix.connect(busMusic)
      const padLp = bqf('lowpass', 1300, 0.5); const padG = gn(0.9); padLp.connect(padG); padG.connect(mix); padG.connect(reflIn)
      for (let i = 0; i < 8; i++) {
        const a = reg(ctx.createOscillator()), b = reg(ctx.createOscillator()); a.type = 'sine'; b.type = 'triangle'; b.detune.value = 7
        const g = gn(0); a.connect(g); b.connect(g); g.connect(padLp)
        m.pad.push({ a, b, g })
      }
      const epLp = bqf('lowpass', 3200, 0.5); const epBus = gn(0.8); epLp.connect(epBus); epBus.connect(mix); epBus.connect(reflIn)
      const dl = ctx.createDelay(1.5); dl.delayTime.value = 0.75 * (60 / 74); const dlf = bqf('lowpass', 2000, 0.5); const fb = gn(0.36); const dw = gn(0.38)
      epBus.connect(dl); dl.connect(dlf); dlf.connect(fb); fb.connect(dl); dlf.connect(dw); dw.connect(mix)
      for (let i = 0; i < 5; i++) {
        const c = reg(ctx.createOscillator()), md = reg(ctx.createOscillator()); const mg = gn(0); const g = gn(0)
        md.connect(mg); mg.connect(c.frequency); c.connect(g); g.connect(epLp)
        m.ep.push({ c, md, mg, g })
      }
      const bo = reg(ctx.createOscillator()), bo2 = reg(ctx.createOscillator()); bo.type = 'sine'; bo2.type = 'triangle'
      const bLp = bqf('lowpass', 420, 0.7); const bG = gn(0); const b2 = gn(0.25)
      bo.connect(bLp); bo2.connect(b2); b2.connect(bLp); bLp.connect(bG); bG.connect(mix)
      m.bass = { bo, bo2, g: bG }
      const hs = ctx.createBufferSource(); hs.buffer = nC.buffer; hs.loop = true; hs.start(0, 0.3); m.oscs.push(hs)
      const hHp = bqf('highpass', 6500, 0.6); const hG = gn(0); hs.connect(hHp); hHp.connect(hG); hG.connect(mix)
      m.hat = hG
      m.mix = mix; m.extra = [padLp, padG, epLp, epBus, dl, dlf, fb, dw, bLp, bG, b2, hHp, hG]
      m.eighth = 60 / 74 / 2
      m.next = ctx.currentTime + 0.15
      return m
    }
    function musicStep(m, t) {
      const eighth = m.eighth
      const s8 = m.step % 8
      const chordIdx = m.bar % 4
      const [root, q] = PROG[m.prog][chordIdx]
      const sw = s8 % 2 ? eighth * 0.16 : 0
      const T = t + sw
      if (s8 === 0) {
        // 鋪底和弦（4 音循環使用語音）
        const tones = CH[q]
        for (let i = 0; i < 4; i++) {
          const n = tones[(i + 1) % tones.length] + root
          const p = m.pad[m.padI++ % 8]; const f = mtof(n)
          p.a.frequency.setValueAtTime(f, T); p.b.frequency.setValueAtTime(f, T)
          const g = p.g.gain; g.cancelScheduledValues(T); g.setValueAtTime(0, T); g.linearRampToValueAtTime(0.034, T + 1.0); g.setValueAtTime(0.034, T + eighth * 7); g.linearRampToValueAtTime(0, T + eighth * 8 + 1.6)
        }
        // 電鋼琴：根音附近分解
        const tones2 = CH[q]
        for (let i = 0; i < 3; i++) epNote(m, T + i * 0.035, root + 12 + tones2[(i * 2 + 1) % tones2.length], 0.07)
      }
      if (s8 === 5 && m.rng() < 0.55) { const tn = CH[q]; epNote(m, T, root + 12 + tn[2], 0.06); epNote(m, T + 0.03, root + 12 + tn[3 % tn.length], 0.05) }
      if (s8 === 0 || s8 === 3 || (s8 === 6 && m.rng() < 0.4)) {
        const n = (s8 === 3 && m.rng() < 0.5 ? root - 5 : root) - 12
        const f = mtof(n); const g = m.bass.g.gain
        m.bass.bo.frequency.setValueAtTime(f, T); m.bass.bo2.frequency.setValueAtTime(f * 2, T)
        g.cancelScheduledValues(T); g.setValueAtTime(0, T); g.linearRampToValueAtTime(0.17, T + 0.02); g.exponentialRampToValueAtTime(0.002, T + eighth * 2.6)
      }
      if (m.rng() < (s8 === 2 || s8 === 4 || s8 === 6 ? 0.34 : 0.26)) {
        const cand = []
        const base = (root % 12) + 60
        for (const o of MEL[q]) { if (base + o <= 84) cand.push(base + o) }
        let bi = 0
        for (let i = 0; i < cand.length; i++) if (Math.abs(cand[i] - m.mel) < Math.abs(cand[bi] - m.mel)) bi = i
        bi = clamp(bi + Math.floor(m.rng() * 5) - 2, 0, cand.length - 1)
        m.mel = cand[bi]
        epNote(m, T + eighth * 0.02, m.mel, 0.045 + m.rng() * 0.035)
      }
      if (s8 % 2 === 1 || m.rng() < 0.3) {
        const g = m.hat.gain; g.cancelScheduledValues(T); g.setValueAtTime(0, T); g.linearRampToValueAtTime(s8 % 2 ? 0.035 : 0.018, T + 0.003); g.exponentialRampToValueAtTime(0.0005, T + 0.07)
      }
      m.step++
      if (m.step % 8 === 0) { m.bar++; if (m.bar % 4 === 0) m.prog = (m.prog + (m.rng() < 0.5 ? 1 : 2)) % PROG.length }
    }
    function epNote(m, t, midi, vel) {
      const v = m.ep[m.epI++ % 5]; const f = mtof(midi)
      v.c.frequency.setValueAtTime(f, t); v.md.frequency.setValueAtTime(f, t)
      v.mg.gain.cancelScheduledValues(t); v.mg.gain.setValueAtTime(f * 1.3, t); v.mg.gain.exponentialRampToValueAtTime(f * 0.06, t + 0.9)
      v.g.gain.cancelScheduledValues(t); v.g.gain.setValueAtTime(0, t); v.g.gain.linearRampToValueAtTime(vel, t + 0.004); v.g.gain.exponentialRampToValueAtTime(0.0006, t + 1.7); v.g.gain.setValueAtTime(0, t + 1.75)
    }
    function musicTick(now, want) {
      if (want && !M) M = musicBuild()
      if (!M) return
      if (want) {
        tc(busMusic.gain, 0.9, 0.5)
        if (M.next < now - 0.5) M.next = now + 0.05
        while (M.next < now + 0.45) { musicStep(M, M.next); M.next += M.eighth }
      } else {
        tc(busMusic.gain, 0, 0.25)
        if (now - (M.offAt || (M.offAt = now)) > 2.5) {
          for (const o of M.oscs) { try { o.stop() } catch (e) {} o.disconnect() }
          M.mix.disconnect(); for (const n of M.extra) n.disconnect()
          for (const p of M.pad) { p.g.disconnect() }
          for (const p of M.ep) { p.g.disconnect(); p.mg.disconnect() }
          M = null
        }
      }
      if (M && want) M.offAt = 0
    }
    A.music = () => M
    return A
  }

  // ── 遊戲端對接（單一入口）：從 local／aiCars／roomState 填入狀態 ──
  let RA = null
  function raEnsure() {
    if (!api.sfxOn || !api.sfxOn()) return RA
    const ctxA = api.getAudioCtx && api.getAudioCtx()
    if (!ctxA) return RA
    if (ctxA.state === 'suspended') ctxA.resume().catch(() => {})
    if (!RA && ctxA.state === 'running') RA = raCreate(ctxA)
    return RA
  }
  function raRpmOfKmh(kmh) {
    const gb = [0, 58, 98, 140, 182, 222, 262]
    let g = 1
    for (let i = 1; i <= 6; i++) if (kmh >= gb[i - 1]) g = i
    const r = Math.min(1, Math.max(0.24, (kmh - gb[g - 1]) / Math.max(1, gb[g] - gb[g - 1])))
    return 3200 + r * 5250
  }
  function raFrame(rpmRatio, nitro, active, spdRatio) {
    const enabled = Boolean(api.sfxOn && api.sfxOn()) && !document.hidden
    const a = raEnsure()
    if (!a) return
    const S = a.S
    S.enabled = enabled && spdRatio > -0.5
    const st = roomState ? roomState.status : 'lobby'
    const raceLive = (st === 'countdown' || st === 'racing') && spdRatio > -0.5
    S.mode = spdRatio < -0.5 ? 0 : raceLive ? 2 : 1
    if (S.mode === 2 && activeTrack) {
      const kmh = (local.speed / MAX_SPEED) * 248
      S.kmh = kmh
      S.gear = local.gear
      S.throttle = active && !local.finished ? Math.max(local.throttlePedal || 0, nitro ? 1 : 0) : 0
      S.brake = local.brakePedal || 0
      S.nitro = Boolean(nitro)
      if (st === 'countdown') S.rpm = 1000 + rpmRatio * 9000
      else if (local.finished) S.rpm = 1500 + Math.min(1, kmh / 120) * 1200
      else if (local.gear === 1) S.rpm = Math.max(1000 + 7300 * Math.min(1, kmh / 52), 1000 + S.throttle * 4200 * (1 - Math.min(1, kmh / 20)))
      else S.rpm = local.rpm
      S.latG = local.latG || 0
      S.skid = local.skidding ? 1 : 0
      S.abs = local.absActive ? 1 : 0
      S.kerb = local.onKerb && local.speed > 350 ? 1 : 0
      S.wall = Math.abs(local.x) >= 0.86 && local.speed > 250 ? 1 : 0
      S.venue = activeTrack.venue
      S.cam = camMode
      const TL = activeTrack.trackLength
      S.u = (((local.totalZ % TL) + TL) % TL) / TL
      const mpz = activeTrack.worldLength / TL
      const uhw = Math.max(2.6, activeTrack.halfW - 1.25)
      S.dL = Math.max(0.8, (0.88 + local.x) * uhw + 0.5)
      S.dR = Math.max(0.8, (0.88 - local.x) * uhw + 0.5)
      // 最近 3 台對手（不配置新物件）
      let n = 0
      for (let k = 0; k < 3; k++) S.opp[k].on = 0
      for (let i = 0; i < aiCars.length; i++) {
        const ai = aiCars[i]
        let dz = ai.totalZ - local.totalZ
        dz = ((((dz + TL / 2) % TL) + TL) % TL) - TL / 2
        const dxm = (ai.x - local.x) * uhw
        const dzm = dz * mpz
        const d2 = dxm * dxm + dzm * dzm
        let ins = -1
        if (n < 3) { ins = n; n++ } else {
          let worst = 0
          for (let k = 1; k < 3; k++) if (S.opp[k].d2 > S.opp[worst].d2) worst = k
          if (d2 < S.opp[worst].d2) ins = worst
        }
        if (ins >= 0) {
          const o = S.opp[ins]
          o.on = 1; o.id = i; o.dx = dxm; o.dz = dzm; o.d2 = d2
          const ak = (ai.speed / MAX_SPEED) * 248
          o.rpm = st === 'countdown' || ak < 8 ? 3600 + 1200 * Math.sin(Date.now() * 0.004 + i) : raRpmOfKmh(ak)
          o.ld = ai.braking ? 0.5 : 1
        }
      }
    }
    a.update()
  }
  function raOnVis() { if (document.hidden && RA) { RA.S.enabled = false; RA.update() } }
  document.addEventListener('visibilitychange', raOnVis)
  function raSfxOut(ctxA) {
    return RA && RA.ctx === ctxA ? RA.busSfx : ctxA.destination
  }
  // ══════════ 音訊 v2 結束 ══════════

  // 相容入口：舊名稱保留，內部全部轉交 v2
  function ensureEngineAudio() {
    return raEnsure() ? api.getAudioCtx() : null
  }

  function updateEngineAudio(rpmRatio, nitro, active, spdRatio = 0) {
    raFrame(rpmRatio, nitro, active, spdRatio)
  }

  function playTone(freq, dur, type = 'sine', vol = 0.1) {
    if (!api.sfxOn()) return
    const a = raEnsure()
    if (a && a.ready) { a.tone(freq, dur, type, vol); return }
    const ctxAudio = api.getAudioCtx()
    if (!ctxAudio) return
    try {
      const o = ctxAudio.createOscillator()
      const g = ctxAudio.createGain()
      o.type = type
      o.frequency.value = freq
      g.gain.setValueAtTime(0, ctxAudio.currentTime)
      g.gain.linearRampToValueAtTime(vol, ctxAudio.currentTime + 0.006)
      g.gain.exponentialRampToValueAtTime(0.001, ctxAudio.currentTime + dur)
      o.connect(g)
      g.connect(ctxAudio.destination)
      o.start()
      o.stop(ctxAudio.currentTime + dur)
    } catch {}
  }

  let lastSplashSoundMs = 0
  function playWaterSplashSynth(intensity) {
    const nowMs = performance.now()
    if (nowMs - lastSplashSoundMs < 140) return
    lastSplashSoundMs = nowMs
    if (!api.sfxOn || !api.sfxOn()) return
    const ctxAudio = api.getAudioCtx && api.getAudioCtx()
    if (!ctxAudio) return
    try {
      if (!noiseBuffer) {
        noiseBuffer = ctxAudio.createBuffer(1, Math.floor(ctxAudio.sampleRate * 0.35), ctxAudio.sampleRate)
        const data = noiseBuffer.getChannelData(0)
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      }
      const now = ctxAudio.currentTime
      const src = ctxAudio.createBufferSource()
      src.buffer = noiseBuffer
      const bp = ctxAudio.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.setValueAtTime(620 + intensity * 520, now)
      bp.Q.value = 0.85
      const g = ctxAudio.createGain()
      g.gain.setValueAtTime(Math.min(0.14, 0.04 + intensity * 0.09), now)
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.16)
      src.connect(bp); bp.connect(g); g.connect(raSfxOut(ctxAudio))
      src.start(now); src.stop(now + 0.16)
    } catch {}
  }

  let noiseBuffer = null
  function playCollisionSynth(intensity, isScrape = false) {
    if (!api.sfxOn || !api.sfxOn()) return
    const ctxAudio = api.getAudioCtx && api.getAudioCtx()
    if (!ctxAudio) return
    try {
      if (!noiseBuffer) {
        noiseBuffer = ctxAudio.createBuffer(1, Math.floor(ctxAudio.sampleRate * 0.35), ctxAudio.sampleRate)
        const data = noiseBuffer.getChannelData(0)
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      }
      const now = ctxAudio.currentTime
      const src = ctxAudio.createBufferSource()
      src.buffer = noiseBuffer
      const bp = ctxAudio.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.setValueAtTime(isScrape ? 1850 + Math.random() * 650 : 920 + intensity * 480, now)
      bp.Q.value = isScrape ? 3.5 : 1.4
      const g = ctxAudio.createGain()
      const vol = isScrape ? Math.min(0.08, 0.025 + intensity * 0.04) : Math.min(0.24, 0.09 + intensity * 0.14)
      const dur = isScrape ? 0.065 : 0.22
      g.gain.setValueAtTime(vol, now)
      g.gain.exponentialRampToValueAtTime(0.001, now + dur)
      src.connect(bp)
      bp.connect(g)
      g.connect(raSfxOut(ctxAudio))
      src.start(now)
      src.stop(now + dur)

      if (!isScrape) {
        const sub = ctxAudio.createOscillator()
        const sg = ctxAudio.createGain()
        sub.type = 'triangle'
        sub.frequency.setValueAtTime(115 + intensity * 35, now)
        sub.frequency.exponentialRampToValueAtTime(34, now + 0.16)
        sg.gain.setValueAtTime(Math.min(0.26, 0.10 + intensity * 0.16), now)
        sg.gain.exponentialRampToValueAtTime(0.001, now + 0.18)
        sub.connect(sg)
        sg.connect(raSfxOut(ctxAudio))
        sub.start(now)
        sub.stop(now + 0.18)
      }
    } catch {}
  }

  function triggerCollisionFx(intensity, dirSign, hitPos, isScrape = false) {
    if (!isScrape && intensity > 0.22) {
      local.shakeAmp = Math.min(0.08, 0.022 + intensity * 0.055)
      local.shakePhase = 0
    }
    if (!isScrape && hitFlashEl && intensity > 0.25) {
      hitFlashEl.style.opacity = String(Math.min(0.65, 0.20 + intensity * 0.40))
      setTimeout(() => { if (hitFlashEl) hitFlashEl.style.opacity = '0' }, 90)
    }
    const pos = hitPos || playerCar.root.position
    emitSparks(pos, dirSign, isScrape ? 5 : 22)
    if (!isScrape) emitCollisionBurstSmoke(pos, intensity)
    playCollisionSynth(intensity, isScrape)
    if (!isScrape && RA) RA.duck(0.5, 0.12, 0.5)
    if (!isScrape && api.haptic) api.haptic(Math.round(25 + intensity * 45), Math.min(1, intensity), 0.3)
  }

  // ── AI 陪跑車隊 ──
  // 可重現亂數（mulberry32）：同賽事種子 → 同樣的 AI 個性與小失誤
  function aiRnd(a) {
    a.rs = (a.rs + 0x6d2b79f5) | 0
    let t = Math.imul(a.rs ^ (a.rs >>> 15), 1 | a.rs)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  function spawnAiPack(seed, humanCount, laps) {
    const aiCount = Math.max(1, 6 - humanCount)
    const list = []
    for (let i = 0; i < aiCount; i++) {
      const h = ((seed * (i + 3)) % 97) / 97
      // 個性：整體步速 p（0 最快）以分層方式攤開，再各有煞車／過彎／爬坡的強弱
      const rs0 = (Math.imul(seed | 0, 2654435761) ^ Math.imul(i + 1, 40503)) | 0
      const rg = { rs: rs0 }
      aiRnd(rg)
      const pace = aiCount > 1 ? ((i + (Math.abs(seed | 0) % aiCount) + aiCount) % aiCount) / (aiCount - 1) : 0.5
      const pk = aiRnd(rg) * 2 - 1
      const pb = aiRnd(rg) * 2 - 1
      const pc = aiRnd(rg) * 2 - 1
      const cIdx = (local.colorIdx + i + 1) % CAR_COLORS.length
      // 接在真人車手之後的發車格（與伺服器 RACE_GRID_* 一致），不與真人重疊
      const startZ = (humanCount + i) * 190
      const startX = (humanCount + i) % 2 === 0 ? -0.42 : 0.42
      list.push({
        uid: 'ai_' + i,
        name: AI_NAMES[i % AI_NAMES.length],
        colorIdx: cIdx,
        totalZ: startZ,
        prevZ: startZ,
        x: startX,
        prevX: startX,
        targetX: startX,
        laneBias: (i % 2 === 0 ? -0.22 : 0.22) + (h - 0.5) * 0.16,
        latVel: 0,
        avoidX: 0,
        bumpYieldX: 0,
        bumpTimer: 0,
        hitCd: 0,
        scrapeCd: 0,
        speed: 0,
        baseMax: MAX_SPEED * (AI_TOP - AI_TOP_SPAN * pace),
        pace: AI_PACE0 * (1 - AI_PACE_SPAN * pace),
        cK: 9.5 - 0.7 * pk,
        brkG: 2.4 + 0.5 * pb,
        look: 0.022 + 0.003 * pb,
        dnB: 3 + 0.8 * pc,
        clmB: 0.8 - 0.14 * pc,
        rs: rs0,
        nextMist: 14 + aiRnd(rg) * 26,
        mistLeft: 0,
        mistDir: 1,
        steer: 0,
        psi: 0,
        prevPsi: 0,
        yawRate: 0,
        roll: 0,
        prevRoll: 0,
        rollVel: 0,
        pitch: 0,
        prevPitch: 0,
        braking: false,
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
    local.totalZ = myRec ? (myRec.totalZ || 0) : 0
    local.x = myRec ? myRec.x : 0
    local.vx = 0
    local.psi = 0
    local.yawRate = 0
    local.latVel = 0
    local.throttlePedal = 0
    local.brakePedal = 0
    local.speed = 0
    local.steer = 0
    local.nitro = 65
    local.nitroActive = false
    local.lap = 1
    local.lapStartMs = race.startedAt || Date.now()
    const savedRec = raceRecords[race.trackId]
    local.bestLapMs = savedRec && savedRec.bestLapMs ? savedRec.bestLapMs : null
    lapSamples = []
    lastSampleLapMs = -1
    local.lapSimMs = 0
    local.finished = false
    local.finishMs = null
    local.drafting = false
    local.lastRound = race.round
    local.lastCountdownSec = -1
    local.camShake = 0
    local.shakeAmp = 0
    local.shakePhase = 0
    local.roll = 0
    local.rollVel = 0
    local.pitch = 0
    local.pitchVel = 0
    local.vLoad = 1
    local.lightT = 0
    local.camFloat = 0
    local.heave = 0
    local.heaveVel = 0
    local.ovCap = 0
    local.scrapeCd = 0
    local.paddleKickL = 0
    local.paddleKickR = 0
    local.headLatOff = 0
    local.headLongOff = 0
    local.headApexYaw = 0
    local.absActive = false
    local.tcActive = false
    local.aquaFactor = 0
    local.sprayWash = 0
    local.waterL = 0
    local.waterR = 0
    local.latG = 0
    local.accelG = 0
    local.prevZ = local.totalZ
    local.prevX = local.x
    local.prevPsi = 0
    local.prevRoll = 0
    local.prevPitch = 0
    local.physAcc = 0
    local.physAlpha = 1
    local.onKerb = false
    local.skidding = false
    local.shiftKick = 0
    local.colorIdx = myRec ? myRec.colorIdx : 0
    syncPlayerCarColor(local.colorIdx)
    remoteCars.clear()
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

  let raceResetConfirmTimer = null
  let raceResetConfirmPending = false

  function renderRaceUI() {
    if (!roomState) return
    wxLobbyUi() // LIGHT-WX
    const me = getDriver()
    const players = Object.values(roomState.players || {})
    const queuedList = Object.values(roomState.queuedPlayers || {})
    const joined = Boolean(roomState.players && roomState.players[me.uid])
    const queued = Boolean(roomState.queuedPlayers && roomState.queuedPlayers[me.uid])
    const baseTheme = TRACK_THEMES[venueOf(roomState.trackId)] || TRACK_THEMES.macau
    const theme = /_pro$/.test(roomState.trackId || '') ? { ...baseTheme, name: baseTheme.name + '・困難' } : baseTheme

    const stEl = $('race-st')
    if (standaloneSolo) {
      if (roomState.status === 'lobby') {
        stEl.textContent = theme.name + '・' + roomState.laps + ' 圈｜單機試駕模式（未連線）'
      } else if (roomState.status === 'countdown') {
        stEl.textContent = '🚦 準備發車！（單機試駕模式）'
      } else if (roomState.status === 'racing') {
        stEl.textContent = '🏁 單機試駕中！' + theme.name + '・方向鍵/觸控轉向，空白鍵/🔥 氮氣'
      } else {
        stEl.textContent = '🏁 單機試駕完賽！'
      }
    } else if (roomState.status === 'lobby') {
      stEl.textContent = theme.name + '・' + roomState.laps + ' 圈｜車隊 ' + players.length + '/6 人（1人即可開跑，自動補 AI GT3 車隊）'
    } else if (roomState.status === 'countdown') {
      stEl.textContent = '🚦 準備發車！紅燈全滅後全油門衝刺！'
    } else if (roomState.status === 'racing') {
      stEl.textContent = joined
        ? ('🏁 競速中！' + theme.name + '・方向鍵/觸控轉向，空白鍵/🔥 氮氣')
        : (queued
          ? '👀 觀戰中・已預約下局起跑（本局結束自動排上發車格）'
          : '👀 觀戰模式（點「預約下局起跑」即可自動參加下一局）')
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

    const activeRace = roomState.status === 'countdown' || roomState.status === 'racing'
    if (isTabActive()) {
      document.body.classList.toggle('in-play', activeRace)
      if (!activeRace) document.body.classList.remove('landscape-force', 'landscape-off')
    }
    const joinBtn = $('race-join')
    if (activeRace) {
      if (joined) {
        joinBtn.textContent = '✅ 比賽中'
        joinBtn.classList.remove('pri')
        joinBtn.disabled = true
      } else {
        joinBtn.disabled = false
        joinBtn.textContent = queued ? '✅ 已預約下局（點取消）' : '🙋 預約下局起跑'
        joinBtn.classList.toggle('pri', !queued)
      }
    } else {
      joinBtn.disabled = false
      joinBtn.textContent = joined ? '✅ 已就位（點退出）' : '🙋 加入起跑線 (' + players.length + '/6)'
      joinBtn.classList.toggle('pri', !joined)
    }

    const startBtn = $('race-start')
    if (activeRace) {
      startBtn.textContent = joined ? '🏎️ 比賽進行中' : '👀 觀戰中 · 等待下局'
      startBtn.classList.remove('pri')
      startBtn.disabled = true
    } else {
      startBtn.disabled = false
      startBtn.classList.add('pri')
      startBtn.textContent = roomState.status === 'lobby' ? '🏁 3-2-1 開跑！' : '🔄 再開一局'
    }

    const resetBtn = $('race-reset')
    if (resetBtn && !raceResetConfirmPending) {
      resetBtn.textContent = activeRace ? '結束本局' : '回大廳'
      resetBtn.disabled = roomState.status === 'lobby' && !standaloneSolo
    }

    document.querySelectorAll('[data-rtrack]').forEach((b) => {
      b.classList.toggle('pri', b.dataset.rtrack === venueOf(roomState.trackId))
    })
    document.querySelectorAll('[data-rdiff]').forEach((b) => {
      b.classList.toggle('pri', (b.dataset.rdiff === 'hard') === /_pro$/.test(roomState.trackId || ''))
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
          '<b>' + esc(s.name) + (s.uid === me.uid ? ' (你)' : '') + '</b> ' + (s.finished ? formatMs(s.finishMs) : Math.round(s.progress * 100) + '%') +
          '</span>'
      }).join('')
    } else if (players.length) {
      rosterEl.innerHTML = '參賽車手：' + players.map((p) => {
        const c = CAR_COLORS[p.colorIdx % CAR_COLORS.length]
        return '<span style="display:inline-flex;align-items:center;gap:3px;margin-right:8px">' +
          '<span style="width:10px;height:10px;border-radius:50%;background:' + c.hex + ';display:inline-block"></span>' +
          '<b>' + esc(p.name) + (p.uid === me.uid ? ' (你)' : '') + '</b></span>'
      }).join('') + (queuedList.length
        ? ' ｜ 下局預約：' + queuedList.map((q) => '<b>' + esc(q.name) + (q.uid === me.uid ? ' (你)' : '') + '</b>').join('、')
        : '')
    } else {
      rosterEl.textContent = '目前尚無車手，直接點「🏁 3-2-1 開跑！」即可單人開戰或揪團競速！'
    }
  }

  // ── WebSocket 20Hz 即時同步（斷線自動降級 200ms HTTP）──
  let syncBusy = false
  let lastSyncAt = 0
  async function syncTelemetry(force = false) {
    if (!roomState || !isTabActive() || standaloneSolo) return
    const active = roomState.status === 'countdown' || roomState.status === 'racing'
    if (!active && !force) return
    const useWs = Boolean(api.isWsOpen && api.isWsOpen())
    const now = Date.now()
    const minInterval = useWs ? 50 : 200
    if (!force && ((!useWs && syncBusy) || now - lastSyncAt < minInterval)) return
    const m = api.getMe && api.getMe()
    if (!m || !m.uid) return
    const joined = Boolean(roomState.players && roomState.players[m.uid])
    if (!joined && !force) return

    const payload = {
      totalZ: Math.round(local.totalZ),
      x: Number(local.x.toFixed(3)),
      speed: Math.round(local.speed),
      steer: Number(local.steer.toFixed(2)),
      nitro: local.nitroActive,
      lap: local.lap,
      finished: local.finished,
      finishMs: local.finishMs,
    }
    lastSyncAt = now
    if (useWs && api.sendWs('race/sync', payload)) {
      return
    }

    syncBusy = true
    try {
      const res = await api.post('race/sync', payload)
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

  // ── 120Hz 固定步長 GT3 物理與輪胎抓地力圓模擬 ──
  const FIXED_DT = 1 / 120
  function stepPhysics(dt, nowServer, laps, totalGoalZ, isPlayer) {
    if (local.hitCd > 0) local.hitCd = Math.max(0, local.hitCd - dt)
    if (local.scrapeCd > 0) local.scrapeCd = Math.max(0, local.scrapeCd - dt)
    if (local.shakeAmp > 0.0005) {
      local.shakeAmp *= Math.exp(-dt * 9.5)
      local.shakePhase += dt * 34
    } else {
      local.shakeAmp = 0
    }

    for (const r of remoteCars.values()) {
      r.targetZ += r.speed * dt * 0.85
      r.totalZ += (r.targetZ - r.totalZ) * (1 - Math.exp(-dt * 8))
      r.x += (r.targetX - r.x) * (1 - Math.exp(-dt * 8))
    }

    const metersPerZ = activeTrack.worldLength / activeTrack.trackLength
    const usableHalfW = Math.max(2.6, activeTrack.halfW - 1.25)
    const isTokyoWetTrack = activeTrack.venue === 'tokyo'

    function sampleSurfaceWater(uVal, xNorm) {
      if (!isTokyoWetTrack) return 0
      const ax = Math.abs(xNorm)
      let w = ax < 0.35 ? 0.32 : ax > 0.68 ? 0.56 : 0.42
      if (activeTrack.puddles) {
        for (const pd of activeTrack.puddles) {
          let du = Math.abs(uVal - pd.u)
          if (du > 0.5) du = 1.0 - du
          const dLat = Math.abs(xNorm - pd.latNorm)
          if (du < pd.halfU && dLat < pd.halfLat) {
            const fu = 1 - du / pd.halfU
            const fl = 1 - dLat / pd.halfLat
            const depthHere = pd.depth * Math.sqrt(fu * fl)
            if (depthHere > w) w = depthHere
          }
        }
      }
      return w
    }

    for (const ai of aiCars) {
      if (ai.finished) continue
      if (ai.hitCd > 0) ai.hitCd = Math.max(0, ai.hitCd - dt)
      if (ai.scrapeCd > 0) ai.scrapeCd = Math.max(0, ai.scrapeCd - dt)
      if (ai.bumpTimer > 0) ai.bumpTimer = Math.max(0, ai.bumpTimer - dt)
      else ai.bumpYieldX *= Math.exp(-dt * 3.5)

      const uAi = (((ai.totalZ % activeTrack.trackLength) + activeTrack.trackLength) % activeTrack.trackLength) / activeTrack.trackLength
      const trkAhead = activeTrack.sampleTrack((uAi + (ai.look || 0.022)) % 1)
      const kappaAhead = trkAhead.kappa
      const pitchAhead = trkAhead.roadPitch
      const vcAhead = trkAhead.vCurv
      // 目前路段坡度（共用輸出物件，立刻讀出數值）
      const sinAi = Math.sin(activeTrack.sampleTrack(uAi).roadPitch)
      // 前方下坡彎提早減速；坡頂（輕）彎更慢、谷底（重）略快
      const aiVMs = ai.speed * metersPerZ
      const lfAi = Math.max(0.7, Math.min(1.15, 1 + (aiVMs * aiVMs * vcAhead) / GRAV_ARC))
      const dnAhead = Math.max(0, -Math.sin(pitchAhead))
      const cornerCut = (Math.abs(kappaAhead) * (ai.cK || 9.5) * (1 + (ai.dnB || 3) * dnAhead)) / lfAi
      let aiTargetMax = Math.min(ai.baseMax, MAX_SPEED * Math.max(0.54, 1.0 - cornerCut) * (isTokyoWetTrack ? 0.89 : 1.0))
      aiTargetMax *= ai.pace || 1
      if (sinAi > 0) aiTargetMax *= 1 - (ai.clmB || 0.8) * Math.min(0.2, sinAi)
      // 小失誤：偶爾晚剎／打滑一下（可重現亂數，不作弊追趕）
      if (ai.mistLeft > 0) {
        ai.mistLeft -= dt
        aiTargetMax *= 0.9
        ai.latVel += ai.mistDir * 5 * dt
      } else if ((ai.nextMist -= dt) <= 0) {
        ai.nextMist = (16 + aiRnd(ai) * 28) * (1.5 - (1 - (ai.pace || 1) / AI_PACE0) / AI_PACE_SPAN * 0.5)
        if (ai.speed > 1200) {
          ai.mistLeft = 0.6 + aiRnd(ai) * 0.6
          ai.mistDir = aiRnd(ai) < 0.5 ? -1 : 1
        }
      }
      if (wx.on && !isTokyoWetTrack) {
        // 濕滑：彎速依抓地下修，直線略降
        const gAi = weather.gripMul(uAi, ai.x)
        if (gAi < 1) aiTargetMax *= Math.max(0.55, 1 - (1 - gAi) * (0.35 + Math.min(1, Math.abs(kappaAhead) * 60)))
      }

      // AI 主動煞車防追撞＋變道超車避讓（偵測前方 15m 內同道慢車）
      let avoidTarget = 0
      let minAheadDist = 999
      let aheadSpeed = aiTargetMax
      const checkCorridor = (other) => {
        const dsM = (other.totalZ - ai.totalZ) * metersPerZ
        const dLatM = Math.abs(other.x - ai.x) * usableHalfW
        if (dsM > 0.4 && dsM < 15 && dLatM < 2.35) {
          if (dsM < minAheadDist) {
            minAheadDist = dsM
            aheadSpeed = other.speed || 0
          }
          let dir = ai.x >= other.x ? 1 : -1
          if (ai.x * dir > 0.52) dir = -dir
          avoidTarget = dir * 0.62
        } else if (Math.abs(dsM) < 4.2 && dLatM < 2.1 && avoidTarget === 0) {
          // 並排：朝外讓開一點，不互相擠壓
          avoidTarget = (ai.x >= other.x ? 1 : -1) * 0.32
        }
      }
      for (const other of aiCars) {
        if (other !== ai && !other.finished) checkCorridor(other)
      }
      if (isPlayer && !local.finished) checkCorridor(local)

      let emergencyBrake = false
      if (minAheadDist < 10.5 && ai.speed > aheadSpeed + 25) {
        aiTargetMax = Math.min(aiTargetMax, aheadSpeed * (minAheadDist < 6.5 ? 0.86 : 0.96))
        if (minAheadDist < 7.5) emergencyBrake = true
      }

      ai.braking = emergencyBrake || ai.speed > aiTargetMax + 90
      const accel = ai.braking ? (aiTargetMax - ai.speed) * (emergencyBrake ? 3.8 : ai.brkG || 2.4) : (aiTargetMax - ai.speed) * 1.15
      const aiGrav = (GRAV_ARC * sinAi) / metersPerZ
      ai.speed = Math.max(380, Math.min(ai.baseMax, ai.speed + (accel - aiGrav) * dt))
      ai.totalZ += ai.speed * dt

      ai.avoidX = (ai.avoidX || 0) + (avoidTarget - (ai.avoidX || 0)) * (1 - Math.exp(-dt * 3.8))
      const apexTarget = Math.max(-0.55, Math.min(0.55, kappaAhead * 14))
      const desiredX = Math.max(-0.80, Math.min(0.80, apexTarget * 0.52 + (ai.laneBias || 0) * 0.45 + ai.avoidX + (ai.bumpYieldX || 0)))
      const prevX = ai.x
      const trackGain = ai.bumpTimer > 0 ? 0.55 : 2.3
      ai.x += (desiredX - ai.x) * (1 - Math.exp(-dt * trackGain)) + ((ai.latVel || 0) * dt) / usableHalfW
      ai.x = Math.max(-0.88, Math.min(0.88, ai.x))
      ai.latVel = (ai.latVel || 0) * Math.exp(-dt * 8.0)

      const dxRate = (ai.x - prevX) / dt
      ai.steer = Math.max(-1, Math.min(1, dxRate * 0.8))
      // 由偏航角速度積分與回正阻尼驅動（受撞擊時會甩尾並自然救車）
      const targetPsi = Math.max(-0.22, Math.min(0.22, dxRate * 0.25))
      const yawTorque = (targetPsi - ai.psi) * 16.0 - ai.yawRate * 5.8
      ai.yawRate = Math.max(-2.6, Math.min(2.6, ai.yawRate + yawTorque * dt))
      ai.psi = Math.max(-0.65, Math.min(0.65, ai.psi + ai.yawRate * dt))

      // 彈簧阻尼側傾懸吊
      const targetAiRoll = -ai.steer * (ai.speed / MAX_SPEED) * 0.065
      ai.rollVel = (ai.rollVel || 0) + ((targetAiRoll - ai.roll) * 42 - (ai.rollVel || 0) * 9.5) * dt
      ai.roll = Math.max(-0.11, Math.min(0.11, ai.roll + ai.rollVel * dt))

      if ((Math.abs(ai.latVel) > 1.85 || Math.abs(ai.yawRate) > 0.55) && Math.random() < 0.35) {
        const tAi = activeTrack.sampleTrack(uAi)
        const aiPos = tAi.pos.clone().addScaledVector(tAi.right, ai.x * usableHalfW)
        emitSmoke(aiPos, tAi.tan, tAi.right, 0.9, ai.braking ? 0.8 : 0.1)
      }
      if (isTokyoWetTrack && ai.speed > 1100 && Math.random() < 0.35) {
        const wAiL = sampleSurfaceWater(uAi, ai.x - 0.15)
        const wAiR = sampleSurfaceWater(uAi, ai.x + 0.15)
        if (Math.max(wAiL, wAiR) > 0.60) {
          const tAi = activeTrack.sampleTrack(uAi)
          const aiPos = tAi.pos.clone().addScaledVector(tAi.right, ai.x * usableHalfW)
          emitPuddleSplash(aiPos, tAi.tan, tAi.right, wAiL, wAiR, Math.min(1, ai.speed / MAX_SPEED))
        }
      }

      if (ai.totalZ >= totalGoalZ) {
        ai.totalZ = totalGoalZ
        ai.finished = true
        ai.finishMs = Math.max(8000, nowServer - roomState.startedAt)
      }
    }

    if (isPlayer && !local.finished) {
      const gp = api.readGamepad && api.readGamepad()
      const gpSteer = gp ? (Math.abs(gp.lx) > 0.01 ? gp.lx : ((gp.dpadR ? 1 : 0) - (gp.dpadL ? 1 : 0))) : 0
      if (gp && gp.y && !local._prevGpY) {
        camMode = (camMode + 1) % 4
        if (typeof syncCamBtn === 'function') syncCamBtn()
      }
      local._prevGpY = Boolean(gp && gp.y)
      const steerInput = Math.max(-1, Math.min(1, ((keys.right ? 1 : 0) - (keys.left ? 1 : 0)) + touchSteer + gpSteer))
      const steerRate = steerInput !== 0 ? 14.0 : 18.0
      local.steer += (steerInput - local.steer) * (1 - Math.exp(-dt * steerRate))

      // 類比扳機：死區 0.06 後線性重映射；鍵盤／按鈕仍是 0/1
      const trig = (v) => (v > 0.06 ? Math.min(1, (v - 0.06) / 0.88) : 0)
      const brakeT = keys.down || Boolean(gp && gp.b) ? 1 : gp ? trig(gp.lt) : 0
      const brake = brakeT > 0.02
      const gasT = brake ? 0 : keys.up || autoGas || Boolean(gp && gp.a) ? 1 : gp ? trig(gp.rt) : 0
      const gas = gasT > 0.02
      local.throttlePedal += (gasT - local.throttlePedal) * (1 - Math.exp(-dt * 12))
      local.brakePedal += (brakeT - local.brakePedal) * (1 - Math.exp(-dt * 18))

      const wantNitro = (keys.nitro || Boolean(gp && (gp.x || gp.rb))) && local.nitro > 4
      local.nitroActive = wantNitro && gas
      if (local.nitroActive) {
        local.nitro = Math.max(0, local.nitro - 26 * dt)
      } else {
        local.nitro = Math.min(100, local.nitro + (local.drafting ? 18 : 6.5) * dt)
      }

      const prevSpd = local.speed
      const spdRatio0 = Math.min(1.3, local.speed / MAX_SPEED)
      const maxSpd = local.nitroActive ? NITRO_MAX_SPEED : MAX_SPEED
      const uCur = (((local.totalZ % activeTrack.trackLength) + activeTrack.trackLength) % activeTrack.trackLength) / activeTrack.trackLength
      // 路面坡度與垂直曲率 → 垂直載重係數（坡頂輕、谷底重），時間平滑
      const trk = activeTrack.sampleTrack(uCur)
      const sinG = Math.sin(trk.roadPitch)
      const vMs0 = local.speed * metersPerZ
      const vlT = Math.max(0.55, Math.min(1.4, 1 + (vMs0 * vMs0 * trk.vCurv) / GRAV_ARC))
      local.vLoad += (vlT - local.vLoad) * (1 - Math.exp(-dt * 9))
      const vLoad = local.vLoad
      // 過坡頂：車輪卸載超過 0.1 秒後重新受力 → 落地壓縮＋小幅震動
      if (vLoad < 0.8) {
        local.lightT += dt
      } else if (vLoad > 0.92 && local.lightT > 0) {
        if (local.lightT > 0.1) {
          const sev = Math.min(1, local.lightT / 0.45)
          local.heaveVel -= 0.55 * sev
          local.shakeAmp = Math.max(local.shakeAmp, 0.008 + 0.014 * sev)
        }
        local.lightT = 0
      }
      // 天氣抓地（Tokyo 用自己的濕地模型，不重複套用；乾燥恆為 1）
      const gripW = wx.on && !isTokyoWetTrack ? weather.gripMul(uCur, local.x) : 1
      // 煞車隨坡度：下坡明顯變長、上坡縮短
      const brakeSlope = Math.max(0.72, Math.min(1.3, 1 + 0.7 * sinG))
      const waterL = sampleSurfaceWater(uCur, local.x - 0.16)
      const waterR = sampleSurfaceWater(uCur, local.x + 0.16)
      const surfaceWater = Math.max(waterL, waterR)
      local.waterL = waterL
      local.waterR = waterR
      const aquaFactor = isTokyoWetTrack
        ? Math.max(0, Math.min(1, (spdRatio0 - 0.45) / 0.50)) * Math.max(0, Math.min(1, (surfaceWater - 0.54) / 0.38))
        : 0
      local.aquaFactor = aquaFactor
      local.absActive = false
      local.tcActive = false

      if (local.brakePedal > 0.02) {
        let brakeMu = isTokyoWetTrack ? (0.78 - aquaFactor * 0.26 - (local.onKerb ? 0.12 : 0)) : 1.0
        if (isTokyoWetTrack && local.brakePedal > 0.65 && spdRatio0 > 0.30) {
          local.absActive = true
          brakeMu *= 0.86 + 0.14 * Math.sin(nowServer * 0.115)
        }
        local.speed += BRAKE * brakeMu * vLoad * gripW * brakeSlope * local.brakePedal * (0.85 + 0.25 * Math.min(1, spdRatio0)) * dt
      } else if (local.throttlePedal > 0.02) {
        let torque = (1.32 - 0.52 * Math.min(1, spdRatio0)) * (local.nitroActive ? NITRO_ACCEL : ACCEL) * local.throttlePedal * (1 - (1 - gripW) * 0.6)
        if (isTokyoWetTrack && (local.throttlePedal > 0.72 || local.nitroActive) && (Math.abs(local.steer) > 0.36 || Math.abs(local.psi) > 0.14 || local.onKerb || aquaFactor > 0.15)) {
          local.tcActive = true
          torque *= 0.74
          local.yawRate += Math.sign(local.steer || local.psi || 1) * 0.26 * dt
        }
        const drag = 140 + 360 * spdRatio0 * spdRatio0
        local.speed += (torque - drag) * dt
      } else {
        local.speed += (DECEL - 280 * spdRatio0 * spdRatio0) * dt
      }
      // 沿坡重力：上坡高速加重（功率受限），下坡允許小幅超速
      local.speed -= ((GRAV_ARC * sinG) / metersPerZ) * (sinG > 0 ? 1 + CLIMB_DRAG * spdRatio0 * spdRatio0 : 1) * dt
      const ovT = sinG < 0 ? Math.min(1, -sinG / 0.12) * OVERSPEED : 0
      local.ovCap += (ovT - local.ovCap) * (1 - Math.exp(-dt * (ovT > local.ovCap ? 2.5 : 0.8)))
      if (aquaFactor > 0.05) {
        local.speed = Math.max(0, local.speed - aquaFactor * 740 * dt)
      }

      local.drafting = false
      let nearSpray = 0
      for (const other of [...aiCars, ...remoteCars.values()]) {
        const dz = other.totalZ - local.totalZ
        const dLat = Math.abs(other.x - local.x)
        if (dz > 55 && dz < 460 && dLat < 0.42) {
          local.drafting = true
        }
        if (isTokyoWetTrack && dz > 40 && dz < 920 && dLat < 0.60 && (other.speed || 0) > 650) {
          nearSpray = Math.max(nearSpray, 1.0 - dz / 920)
        }
      }
      local.sprayWash = (local.sprayWash || 0) + (nearSpray - (local.sprayWash || 0)) * (1 - Math.exp(-dt * 4.5))
      if (local.drafting) local.speed += 340 * dt

      local.speed = Math.max(0, Math.min(local.nitroActive ? maxSpd : MAX_SPEED * (1 + local.ovCap), local.speed))
      const spdRatio = local.speed / MAX_SPEED
      const v = local.speed * metersPerZ

      const u = uCur
      const kappa = trk.kappa

      // 速度感應轉向＋濕地水漂與磨擦圓（低速靈活髮夾彎，積水區浮動＋左右積水不對稱拉扯）
      let effectiveYaw = 0
      let overLimit = 0
      if (v >= 0.4) {
        const steerAuthority = (1.75 / (1.0 + spdRatio * spdRatio * 1.45)) * (1.0 - aquaFactor * 0.46) * (0.88 + 0.12 * vLoad)
        const cmdYawRate = local.steer * steerAuthority * Math.min(1, v / 4.5)
        let maxLatAcc = (2.25 - 0.30 * local.brakePedal) * 9.81 * vLoad * gripW * (isTokyoWetTrack ? (0.86 - aquaFactor * 0.22) : 1.0)
        if (isTokyoWetTrack && local.onKerb) maxLatAcc *= 0.84
        const reqLatAcc = Math.abs(cmdYawRate * v)
        if (reqLatAcc > maxLatAcc) {
          effectiveYaw = Math.sign(cmdYawRate) * (maxLatAcc / v)
          overLimit = (reqLatAcc - maxLatAcc) / maxLatAcc
          local.speed = Math.max(0, local.speed - Math.min(0.22, overLimit * 0.18) * local.speed * dt)
        } else {
          effectiveYaw = cmdYawRate
        }
      }
      local.yawRate += (effectiveYaw - local.yawRate) * (1 - Math.exp(-dt * 24))
      if (aquaFactor > 0.14) {
        local.yawRate += (waterR - waterL) * spdRatio * 8.5 * dt
        if (Math.random() < 0.45) {
          const pCur = trk.pos.clone().addScaledVector(trk.right, local.x * usableHalfW)
          emitPuddleSplash(pCur, trk.tan, trk.right, waterL, waterR, spdRatio)
        }
        playWaterSplashSynth(aquaFactor)
      }

      const alignRate = -local.psi * (2.6 + (1 - Math.abs(steerInput)) * 2.4)
      local.psi += (local.yawRate - kappa * v + alignRate) * dt
      local.psi = Math.max(-0.62, Math.min(0.62, local.psi))

      let latMeters = local.x * usableHalfW
      latMeters += (v * Math.sin(local.psi) + local.latVel) * dt
      local.latVel *= Math.exp(-dt * 14)
      local.x = latMeters / usableHalfW

      const actualLatG = Math.abs(local.yawRate * v) / 9.81
      if ((local.brakePedal > 0.5 && local.speed > 750) || actualLatG > 1.72 || overLimit > 0.08 || Math.abs(local.latVel) > 2.1) {
        if (Math.random() < 0.45) {
          const pCur = trk.pos.clone().addScaledVector(trk.right, local.x * usableHalfW)
          emitSmoke(pCur, trk.tan, trk.right, 1.0, local.brakePedal > 0.3 ? 1.0 : 0.15)
        }
        local.skidding = true
      } else {
        local.skidding = false
      }

      // 偵測是否壓上彎心鋸齒路緣石
      let onKerb = false
      if (Math.abs(local.x) > 0.72 && activeTrack.kerbZones) {
        for (const kz of activeTrack.kerbZones) {
          if (kz[0] <= kz[1] ? (u >= kz[0] && u <= kz[1]) : (u >= kz[0] || u <= kz[1])) {
            onKerb = true
            break
          }
        }
      }
      local.onKerb = onKerb
      if (onKerb && local.speed > 350) {
        local.kerbTimer = (local.kerbTimer || 0) + dt
        if (local.kerbTimer > 0.065) {
          local.kerbTimer = 0
          // 路緣石音改由音訊 v2 持續合成
        }
      }

      // 零彈珠效應護欄順滑貼牆物理
      const wallLimit = 0.88
      if (local.x < -wallLimit || local.x > wallLimit) {
        const sideSign = local.x > 0 ? 1 : -1
        const outwardVel = sideSign * (v * Math.sin(local.psi) + local.latVel)
        local.x = sideSign * wallLimit
        if (sideSign * local.psi > 0) {
          local.psi *= Math.exp(-dt * 22)
        }
        local.latVel = -sideSign * Math.min(0.8, Math.max(0, outwardVel * 0.12))
        local.speed *= Math.exp(-dt * (0.45 + Math.min(2.5, Math.max(0, outwardVel) * 0.14)))
        if (outwardVel > 3.2 && local.hitCd <= 0 && local.speed > 420) {
          local.hitCd = 0.45
          triggerCollisionFx(Math.min(1, outwardVel / 14), -sideSign)
        }
      }

      local.totalZ += local.speed * dt
      local.lapSimMs += dt * 1000
      const lapElapsed = local.lapSimMs
      if ((lastSampleLapMs < 0 || lapElapsed - lastSampleLapMs >= 99.9) && lapSamples.length < 900) {
        lastSampleLapMs = lapElapsed
        const zInLap = ((local.totalZ % activeTrack.trackLength) + activeTrack.trackLength) % activeTrack.trackLength
        lapSamples.push([Math.round(lapElapsed * 10) / 10, Math.round(zInLap * 10) / 10, Math.round(local.x * 1000) / 1000])
      }

      // 雙迭代全車 2D OBB SAT 剛體碰撞解算（零穿模、牆邊擠壓回彈、真實世界座標火花）
      resolveCarCollisions(dt, isPlayer)

      const nextLap = Math.min(laps, Math.floor(local.totalZ / activeTrack.trackLength) + 1)
      if (nextLap > local.lap) {
        const lapDur = nowServer - local.lapStartMs
        if (lapDur > 3000 && (!local.bestLapMs || lapDur < local.bestLapMs)) {
          local.bestLapMs = lapDur
          const tid = activeTrack.id
          const prev = raceRecords[tid] || {}
          raceRecords[tid] = { ...prev, bestLapMs: lapDur, ghost: lapSamples.slice(0, 900) }
          saveRaceRecords()
        }
        lapSamples = []
        lastSampleLapMs = -1
        local.lapSimMs = ((local.totalZ % activeTrack.trackLength) / Math.max(1, local.speed)) * 1000
        local.lapStartMs = nowServer
        local.lap = nextLap
      }

      const prevGear = local.gear
      const kmh = Math.round((local.speed / MAX_SPEED) * 248)
      const gearBounds = [0, 58, 98, 140, 182, 222, 262]
      let g = 1
      for (let i = 1; i <= 6; i++) {
        if (kmh >= gearBounds[i - 1]) g = i
      }
      local.gear = g
      if (g !== prevGear && local.speed > 260) {
        local.shiftKick = g > prevGear ? -0.016 : 0.014
        if (g > prevGear) {
          local.paddleKickR = 1.0
          local.seqKick = -1.0
        } else {
          local.paddleKickL = 1.0
          local.seqKick = 1.0
        }
        // 換檔音由音訊 v2 依檔位變化合成
      }
      local.shiftKick = (local.shiftKick || 0) * Math.exp(-dt * 12)
      const low = gearBounds[g - 1]
      const high = gearBounds[g]
      const ratio = Math.min(1, Math.max(0.24, (kmh - low) / Math.max(1, high - low)))
      local.rpm = Math.round(3200 + ratio * 5250 + (local.tcActive ? 550 : 0))

      // 物理 G 值驅動彈簧阻尼側傾與俯仰（碰撞與 ABS 點煞時可產生真實懸吊晃動）
      const latG = Math.max(-2.4, Math.min(2.4, (local.yawRate * v) / 9.81))
      const kerbRipple = local.onKerb && Math.abs(local.x) > 0.78 && local.speed > 350 ? Math.sin(nowServer * 0.045) * 0.004 : 0
      const targetRoll = Math.max(-0.045, Math.min(0.045, -latG * 0.019)) + kerbRipple
      const accelG = Math.max(-1.8, Math.min(1.4, ((local.speed - prevSpd) * metersPerZ) / (Math.max(dt, 1e-4) * 9.81)))
      const absJudder = local.absActive ? Math.sin(nowServer * 0.115) * 0.003 : 0
      const loadD = vLoad - 1
      const targetPitch = Math.max(-0.018, Math.min(0.024, -accelG * 0.012)) + local.shiftKick + absJudder + loadD * 0.022
      // 車身升沉：谷底壓縮、坡頂伸展（彈簧阻尼，限幅幾公分）
      const targetHeave = Math.max(-0.02, Math.min(0.04, -loadD * 0.07))
      local.heaveVel += ((targetHeave - local.heave) * 200 - local.heaveVel * 22.0) * dt
      local.heave = Math.max(-0.025, Math.min(0.045, local.heave + local.heaveVel * dt))
      local.latG = latG
      local.accelG = accelG
      local.rollVel = (local.rollVel || 0) + ((targetRoll - local.roll) * 160 - (local.rollVel || 0) * 24.0) * dt
      local.pitchVel = (local.pitchVel || 0) + ((targetPitch - local.pitch) * 160 - (local.pitchVel || 0) * 24.0) * dt
      local.roll = Math.max(-0.11, Math.min(0.11, local.roll + local.rollVel * dt))
      local.pitch = Math.max(-0.07, Math.min(0.07, local.pitch + local.pitchVel * dt))

      updateEngineAudio(ratio, local.nitroActive, true, spdRatio)

      if (local.totalZ >= totalGoalZ) {
        local.totalZ = totalGoalZ
        local.finished = true
        local.finishMs = Math.max(8000, nowServer - roomState.startedAt)
        const lastLapDur = nowServer - local.lapStartMs
        const tid = activeTrack.id
        const prevRec = raceRecords[tid] || {}
        let recChanged = false
        if (!prevRec.bestFinishMs || local.finishMs < prevRec.bestFinishMs) {
          prevRec.bestFinishMs = local.finishMs
          recChanged = true
        }
        if (lastLapDur > 3000 && (!local.bestLapMs || lastLapDur < local.bestLapMs)) {
          local.bestLapMs = lastLapDur
          prevRec.bestLapMs = lastLapDur
          prevRec.ghost = lapSamples.slice(0, 900)
          recChanged = true
        }
        if (recChanged) {
          raceRecords[tid] = prevRec
          saveRaceRecords()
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

  function syncBodyWorldPose(b, trackLength, usableHalfW, metersPerZ) {
    const u = (((b.ref.totalZ % trackLength) + trackLength) % trackLength) / trackLength
    const trk = activeTrack.sampleTrack(u)
    const latM = b.ref.x * usableHalfW
    b.wx = trk.pos.x + trk.right.x * latM
    b.wy = trk.pos.y
    b.wz = trk.pos.z + trk.right.z * latM
    b.tx = trk.tan.x; b.tz = trk.tan.z
    b.rxT = trk.right.x; b.rzT = trk.right.z
    const psi = b.ref.psi || 0
    const cp = Math.cos(psi), sp = Math.sin(psi)
    // 車體在世界 XZ 平面的真實前向向量與右向向量
    b.fx = b.tx * cp + b.rxT * sp
    b.fz = b.tz * cp + b.rzT * sp
    const fLen = Math.hypot(b.fx, b.fz) || 1
    b.fx /= fLen; b.fz /= fLen
    b.rx = b.fz
    b.rz = -b.fx
    b.vZ = (b.ref.speed || 0) * metersPerZ
  }

  function resolveCarCollisions(dt, isPlayer) {
    if (!activeTrack) return
    const HALF_W = 1.07
    const HALF_L = 2.34
    const trackLen = activeTrack.trackLength
    const metersPerZ = activeTrack.worldLength / trackLen
    const usableHalfW = Math.max(2.6, activeTrack.halfW - 1.25)
    const maxLatM = 0.88 * usableHalfW

    const bodies = []
    if (isPlayer && !local.finished) {
      bodies.push({ ref: local, isLocal: true, isAi: false, invMass: 1.0 })
    }
    for (const ai of aiCars) {
      if (!ai.finished) bodies.push({ ref: ai, isLocal: false, isAi: true, invMass: 1.05 })
    }
    for (const r of remoteCars.values()) {
      if (!r.finished) bodies.push({ ref: r, isLocal: false, isAi: false, invMass: 0 })
    }
    if (bodies.length < 2) return
    for (const b of bodies) syncBodyWorldPose(b, trackLen, usableHalfW, metersPerZ)

    for (let iter = 0; iter < 3; iter++) {
      for (let i = 0; i < bodies.length; i++) {
        const A = bodies[i]
        for (let j = i + 1; j < bodies.length; j++) {
          const B = bodies[j]
          const wSum = A.invMass + B.invMass
          if (wSum <= 0) continue

          const dx = B.wx - A.wx
          const dz = B.wz - A.wz
          if (dx * dx + dz * dz > 34.0) continue

          const axes = [
            [A.rx, A.rz], [A.fx, A.fz],
            [B.rx, B.rz], [B.fx, B.fz],
          ]
          let minPen = Infinity
          let nx = 1, nz = 0
          let separated = false
          for (let a = 0; a < 4; a++) {
            const ax = axes[a][0], az = axes[a][1]
            const dist = Math.abs(dx * ax + dz * az)
            const rA = HALF_W * Math.abs(A.rx * ax + A.rz * az) + HALF_L * Math.abs(A.fx * ax + A.fz * az)
            const rB = HALF_W * Math.abs(B.rx * ax + B.rz * az) + HALF_L * Math.abs(B.fx * ax + B.fz * az)
            const pen = rA + rB - dist
            if (pen <= 0) {
              separated = true
              break
            }
            if (pen < minPen) {
              minPen = pen
              nx = ax
              nz = az
            }
          }
          if (separated) continue

          if (dx * nx + dz * nz < 0) {
            nx = -nx
            nz = -nz
          }

          // 1. 真實 3D 世界座標剛體位置分離 + 護欄牆邊溢位回推（零彎道畸變、零穿模）
          const sep = minPen + 0.015
          const moveA = -sep * (A.invMass / wSum)
          const moveB =  sep * (B.invMass / wSum)
          if (A.invMass > 0) {
            const dLatA = (nx * A.rxT + nz * A.rzT) * moveA
            const dSA   = (nx * A.tx  + nz * A.tz)  * moveA
            A.ref.x = (A.ref.x * usableHalfW + dLatA) / usableHalfW
            A.ref.totalZ = Math.max(0, A.ref.totalZ + dSA / metersPerZ)
          }
          if (B.invMass > 0) {
            const dLatB = (nx * B.rxT + nz * B.rzT) * moveB
            const dSB   = (nx * B.tx  + nz * B.tz)  * moveB
            B.ref.x = (B.ref.x * usableHalfW + dLatB) / usableHalfW
            B.ref.totalZ = Math.max(0, B.ref.totalZ + dSB / metersPerZ)
          }
          // 護欄夾擊溢位回推
          const wallLimit = maxLatM / usableHalfW
          if (B.ref.x > wallLimit) {
            const over = B.ref.x - wallLimit
            B.ref.x = wallLimit
            if (A.invMass > 0) A.ref.x = Math.max(-wallLimit, A.ref.x - over)
          } else if (B.ref.x < -wallLimit) {
            const over = -wallLimit - B.ref.x
            B.ref.x = -wallLimit
            if (A.invMass > 0) A.ref.x = Math.min(wallLimit, A.ref.x + over)
          }
          if (A.ref.x > wallLimit) {
            const over = A.ref.x - wallLimit
            A.ref.x = wallLimit
            if (B.invMass > 0) B.ref.x = Math.max(-wallLimit, B.ref.x - over)
          } else if (A.ref.x < -wallLimit) {
            const over = -wallLimit - A.ref.x
            A.ref.x = -wallLimit
            if (B.invMass > 0) B.ref.x = Math.min(wallLimit, B.ref.x + over)
          }
          syncBodyWorldPose(A, trackLen, usableHalfW, metersPerZ)
          syncBodyWorldPose(B, trackLen, usableHalfW, metersPerZ)

          // 2. 首輪執行耦合線性＋角動量力矩衝量、懸吊側傾晃動與接觸點火花
          if (iter === 0) {
            const cx = A.wx + nx * (HALF_W * Math.abs(A.rx * nx + A.rz * nz) + HALF_L * Math.abs(A.fx * nx + A.fz * nz) - minPen * 0.5)
            const cz = A.wz + nz * (HALF_W * Math.abs(A.rx * nx + A.rz * nz) + HALF_L * Math.abs(A.fx * nx + A.fz * nz) - minPen * 0.5)
            const rAx = cx - A.wx, rAz = cz - A.wz
            const rBx = cx - B.wx, rBz = cz - B.wz
            const rCrossA = rAx * nz - rAz * nx
            const rCrossB = rBx * nz - rBz * nx
            const invIA = A.invMass * 0.34
            const invIB = B.invMass * 0.34

            const vAx = A.fx * A.vZ + A.rxT * (A.ref.latVel || 0) - (A.ref.yawRate || 0) * rAz
            const vAz = A.fz * A.vZ + A.rzT * (A.ref.latVel || 0) + (A.ref.yawRate || 0) * rAx
            const vBx = B.fx * B.vZ + B.rxT * (B.ref.latVel || 0) - (B.ref.yawRate || 0) * rBz
            const vBz = B.fz * B.vZ + B.rzT * (B.ref.latVel || 0) + (B.ref.yawRate || 0) * rBx

            const rvx = vBx - vAx
            const rvz = vBz - vAz
            const vn = rvx * nx + rvz * nz
            const tx = -nz, tz = nx
            const vt = rvx * tx + rvz * tz

            if (vn < 0) {
              const restitution = 0.25
              const denom = wSum + rCrossA * rCrossA * invIA + rCrossB * rCrossB * invIB
              const jImp = -(1 + restitution) * vn / Math.max(0.01, denom)
              const applyImp = (body, sign, invI, rCross) => {
                if (body.invMass <= 0) return
                const ix = nx * jImp * sign, iz = nz * jImp * sign
                const dLatV = (ix * body.rxT + iz * body.rzT) * body.invMass
                const dFwdV = (ix * body.tx  + iz * body.tz)  * body.invMass
                body.ref.latVel = (body.ref.latVel || 0) + dLatV
                body.ref.speed = Math.max(0, body.ref.speed + dFwdV / metersPerZ)
                body.ref.yawRate = Math.max(-2.2, Math.min(2.2, (body.ref.yawRate || 0) + rCross * jImp * sign * invI))
                body.ref.rollVel = (body.ref.rollVel || 0) - dLatV * 0.16
                if (body.isAi) {
                  body.ref.bumpYieldX = Math.max(-0.55, Math.min(0.55, (body.ref.bumpYieldX || 0) + Math.sign(dLatV || 1) * 0.28))
                  body.ref.bumpTimer = 0.85
                }
              }
              applyImp(A, -1, invIA, rCrossA)
              applyImp(B,  1, invIB, rCrossB)
            }

            // 切線摩擦減速
            const mu = 0.20
            if (A.invMass > 0) A.ref.speed *= Math.exp(-dt * mu * 7.5)
            if (B.invMass > 0) B.ref.speed *= Math.exp(-dt * mu * 7.5)

            const contactPos = new THREE.Vector3(cx, (A.wy + B.wy) * 0.5 + 0.35, cz)
            if ((A.isLocal || B.isLocal) && vn < -1.9 && local.hitCd <= 0) {
              local.hitCd = 0.24
              triggerCollisionFx(Math.min(1.0, Math.abs(vn) / 14), A.isLocal ? -Math.sign(nx || 1) : Math.sign(nx || 1), contactPos, false)
            } else if ((A.isLocal || B.isLocal) && Math.abs(vt) > 1.4 && local.scrapeCd <= 0 && (A.vZ > 4 || B.vZ > 4)) {
              local.scrapeCd = 0.055
              triggerCollisionFx(Math.min(0.6, Math.abs(vt) / 18), A.isLocal ? -Math.sign(nx || 1) : Math.sign(nx || 1), contactPos, true)
            }
          }
        }
      }
    }
  }

  // 與開賽 AI 起跑間距一致（spawnAiPack：每台 +190），倒數時位置幾乎不跳動
  const GRID_GAP_Z = 190
  function gridSlotPose(k) {
    return { z: (k * GRID_GAP_Z) % activeTrack.trackLength, x: Math.round(k) % 2 === 0 ? -0.42 : 0.42 }
  }
  function parkCarsOnGrid(myUid) {
    // 依房間名單順序排格（與伺服器起跑順序相同，每位玩家看到的排列一致）
    const order = Object.keys((roomState && roomState.players) || {})
    if (!order.includes(myUid)) order.push(myUid)
    // 大廳先補滿 AI 車隊供展示（真人加入即讓位）；結算階段保留原車隊供成績使用
    if (roomState.status === 'lobby') {
      const key = order.length + ':' + local.colorIdx
      if (aiCars.length === 0 || local.lobbyAiKey !== key) {
        local.lobbyAiKey = key
        spawnAiPack(roomState.seed || 1001, order.length, roomState.laps || 2)
      }
    }
    let k = 0
    const park = (c, slot) => {
      const g = gridSlotPose(slot)
      c.totalZ = g.z; c.prevZ = g.z; c.x = g.x; c.prevX = g.x
      if ('targetZ' in c) { c.targetZ = g.z; c.targetX = g.x }
      c.psi = 0; c.prevPsi = 0; c.speed = 0; c.steer = 0
    }
    for (const id of order) {
      const car = id === myUid ? local : remoteCars.get(id)
      if (car) park(car, k)
      k++
    }
    for (const ai of aiCars) park(ai, k++)
    local.gridCount = k
  }

  function updatePhysics(frameDt) {
    if (!roomState || !activeTrack) return
    if (rxReplayStep(frameDt)) return
    updateParticles(frameDt)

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
      local.prevZ = local.totalZ
      local.prevX = local.x
      local.prevPsi = local.psi
      local.prevRoll = local.roll
      local.prevPitch = local.pitch
      for (const ai of aiCars) {
        ai.prevZ = ai.totalZ; ai.prevX = ai.x; ai.prevPsi = ai.psi; ai.prevRoll = ai.roll; ai.prevPitch = ai.pitch || 0
      }
      local.physAlpha = 1
      updateEngineAudio(0.35 + Math.sin(nowServer * 0.025) * 0.1, false, isPlayer)
      return
    }

    if (roomState.status !== 'racing') {
      startLights.forEach((m) => m.color.set('#22c55e'))
      updateEngineAudio(0, false, false)
      local.lap = 1
      local.prevZ = local.totalZ
      local.prevX = local.x
      local.prevPsi = 0
      local.prevRoll = 0
      local.prevPitch = 0
      for (const ai of aiCars) {
        ai.prevZ = ai.totalZ; ai.prevX = ai.x; ai.prevPsi = ai.psi; ai.prevRoll = ai.roll; ai.prevPitch = ai.pitch || 0
      }
      // 開賽前：所有車停在發車格（固定錯位），不再自動巡航互相穿模
      parkCarsOnGrid(me.uid)
      local.speed = 0
      local.physAlpha = 1
      return
    }

    startLights.forEach((m) => m.color.set('#22c55e'))

    local.physAcc += Math.min(0.05, frameDt)
    let steps = 0
    while (local.physAcc >= FIXED_DT && steps < 6) {
      local.prevZ = local.totalZ
      local.prevX = local.x
      local.prevPsi = local.psi
      local.prevRoll = local.roll
      local.prevPitch = local.pitch
      for (const ai of aiCars) {
        ai.prevZ = ai.totalZ; ai.prevX = ai.x; ai.prevPsi = ai.psi; ai.prevRoll = ai.roll; ai.prevPitch = ai.pitch || 0
      }
      stepPhysics(FIXED_DT, nowServer, laps, totalGoalZ, isPlayer)
      rxStep(FIXED_DT)
      local.physAcc -= FIXED_DT
      steps++
    }
    local.physAlpha = Math.max(0, Math.min(1, local.physAcc / FIXED_DT))
  }

  // ── 3D 物件位置更新與零抖動車身相對角度阻尼追焦鏡頭 ──
  const UP = new THREE.Vector3(0, 1, 0)
  const camFwd = new THREE.Vector3(0, 0, -1)
  let camOffY = 0
  let camLookY = 0
  let camInit = false

  function placeCarOnTrack(carMesh, totalZ, xNorm, steer, psi, speed, nitro, braking, roll, pitch, dt) {
    if (!activeTrack) return null
    const { trackLength, halfW } = activeTrack
    const u = (((totalZ % trackLength) + trackLength) % trackLength) / trackLength
    const trk = activeTrack.sampleTrack(u)
    const p = trk.pos
    const tan = trk.tan
    const right = trk.right

    const lat = xNorm * (halfW - 1.25)
    carMesh.root.position.set(p.x + right.x * lat, p.y, p.z + right.z * lat)

    const yawTarget = carMesh.root.position.clone().add(tan)
    carMesh.root.lookAt(yawTarget)
    carMesh.root.rotateY(Math.PI - psi)

    carMesh.bodyTilt.rotation.z = roll
    carMesh.bodyTilt.rotation.x = pitch

    const wheelSpin = (speed / 500) * dt * 4.5
    for (const w of carMesh.wheels) w.rotation.x -= wheelSpin
    for (const fp of carMesh.frontPivots) fp.rotation.y = -steer * 0.42 - psi * 0.25

    carMesh.rearMat.emissiveIntensity = braking ? 9.5 : 2.6
    if (carMesh.rainMat) {
      carMesh.rainMat.emissiveIntensity = 4.5 + Math.sin(performance.now() * 0.012) * 2.2
    }
    if (carMesh.brakeDiscMats) {
      const heat = braking ? Math.min(5.0, (speed / MAX_SPEED) * 5.0) : 0.0
      for (const dm of carMesh.brakeDiscMats) dm.emissiveIntensity = heat
    }
    carMesh.flameMat.visible = Boolean(nitro) // 未噴氮氣時整個略過，不送全透明 Draw Call
    const flameOn = nitro ? 1.0 : 0.0
    carMesh.flameMat.uniforms.uOn.value = flameOn
    carMesh.flameMat.uniforms.uTime.value = performance.now() * 0.001
    if (carMesh.flameCoreMat) {
      carMesh.flameCoreMat.visible = Boolean(nitro)
      carMesh.flameCoreMat.uniforms.uOn.value = flameOn
      carMesh.flameCoreMat.uniforms.uTime.value = performance.now() * 0.001
    }
    return { pos: carMesh.root.position.clone(), tan: tan.clone(), right: right.clone() }
  }

  let skidTick = 0
  const eyeLocal = new THREE.Vector3()
  const lookLocal = new THREE.Vector3()
  const targetFwd = new THREE.Vector3()
  const _camDir = new THREE.Vector3()
  const smooth01 = (x) => {
    const t = Math.max(0, Math.min(1, x))
    return t * t * (3 - 2 * t)
  }

  // ── 跟拍運鏡：中途離開比賽或完賽後，車隊放慢巡航，鏡頭隨車緩慢環繞 ──
  // 只改畫面上的車位，不動 local／aiCars（排名、同步、發車格都照原本流程）
  const CINE_CRUISE = 950 // 約 98 km/h
  const cine = { on: false, armed: false, track: null, me: { z: 0, x: 0, v: 0, psi: 0, steer: 0, roll: 0, braking: false }, cars: new Map(), ang: 0, t: 0, blend: 0, dock: 0, off: new THREE.Vector3(), quat: new THREE.Quaternion(), pos: new THREE.Vector3() }
  const cineList = []
  function cineSetOn(on) {
    if (cine.on === on) return
    cine.on = on
    stage.classList.toggle('rx-cine', on)
    if (!on) stage.classList.remove('rx-dock')
    if (on) camera.layers.disable(1)
    else if (!rp.on) camera.layers.enable(1)
    if (racingLineMesh && !rp.on) racingLineMesh.visible = showRacingLine && !on
    camInit = false
    cine.dock = 0
  }
  function cineCapture(withMe) {
    const m = cine.me
    if (withMe) { m.z = local.totalZ; m.x = local.x; m.v = local.speed; m.psi = local.psi; m.steer = local.steer; m.roll = local.roll }
    for (const list of [aiCars, remoteCars.values()]) {
      for (const r of list) {
        let c = cine.cars.get(r.uid)
        if (!c) cine.cars.set(r.uid, (c = { z: 0, x: 0, v: 0, psi: 0, steer: 0, roll: 0, braking: false }))
        c.z = r.totalZ; c.x = r.x; c.v = r.speed || 0; c.psi = r.psi || 0; c.steer = r.steer || 0; c.roll = r.roll || 0
      }
    }
  }
  function cineStep(dt) {
    const st = roomState ? roomState.status : ''
    if (!st || rp.on || st === 'countdown' || (cine.track && cine.track !== activeTrack)) {
      cineSetOn(false)
      if (!rp.on) { cine.armed = false; cine.track = null }
      return
    }
    if (st === 'racing' && !local.finished) {
      cineSetOn(false)
      if (roomState.players && roomState.players[getDriver().uid]) {
        if (!cine.armed) cine.cars.clear()
        cine.armed = true
        cine.track = activeTrack
        cineCapture(true)
      }
      return
    }
    if (!cine.armed) return
    if (!cine.on) {
      cineSetOn(true)
      // 由目前鏡頭接手；車內視角與重播結束則直接切到車尾
      cine.off.copy(camera.position).sub(playerCar.root.position)
      cine.quat.copy(camera.quaternion)
      cine.blend = camMode < 2 && cine.off.length() < 14 ? 1 : 0
      cine.ang = 0
      cine.t = 0
    }
    cine.t += dt
    const TL = activeTrack.trackLength, mpz = activeTrack.worldLength / TL
    // 多人房自己先完賽時，其他車仍在比賽，只有自己巡航
    const solo = st === 'racing'
    if (solo) cineCapture(false) // 持續記錄他車位置，全員結束時才不會跳位
    cineList.length = 0
    cineList.push(cine.me)
    if (!solo) {
      let k = 0
      for (const list of [aiCars, remoteCars.values()]) {
        for (const r of list) {
          let c = cine.cars.get(r.uid)
          if (!c) cine.cars.set(r.uid, (c = { z: cine.me.z + (40 + 24 * k) / mpz, x: 0, v: CINE_CRUISE, psi: 0, steer: 0, roll: 0, braking: false }))
          cineList.push(c)
          k++
        }
      }
    }
    for (const c of cineList) {
      const u = (c.z + 9 / mpz) / TL, kap = activeTrack.sampleTrack(u).kappa
      let want = Math.min(CINE_CRUISE, Math.sqrt(5.5 / Math.max(1e-4, Math.abs(kap))) / mpz)
      let side = false, cap = 1e9
      for (const o of cineList) {
        if (o === c) continue
        const g = (((o.z - c.z) % TL) + TL) % TL * mpz
        // 保持 18 m 以上車距，鏡頭環繞時不會穿過別台車
        if (g < 34) want = Math.min(want, o.v * Math.max(0.6, Math.min(1, (g - 9) / 9)) + Math.max(0, g - 18) * 12)
        if (g < 14 || activeTrack.worldLength - g < 14) side = true
        // 同車道：追近速度隨距離收斂，保證不追撞；並排不同車道則維持原線
        if (g < 60 && Math.abs(o.x - c.x) * (activeTrack.halfW - 1.25) < 2.2) cap = Math.min(cap, o.v + Math.sqrt(16 * Math.max(0, g - 6.5)) / mpz - (g < 6.5 ? 60 : 0))
      }
      c.braking = c.v > want + 90
      c.v += Math.max((-9 / mpz) * dt, Math.min((3.2 / mpz) * dt, want - c.v))
      c.v = Math.max(0, Math.min(c.v, cap))
      c.z += c.v * dt
      if (!side) c.x += Math.max(-0.12 * dt, Math.min(0.12 * dt, (c === cine.me ? (solo ? 0.7 : 0) : Math.sign(c.x) * 0.2) - c.x))
      const e = 1 - Math.exp(-dt * 4)
      c.psi -= c.psi * e
      c.roll -= c.roll * e
      c.steer += (Math.max(-1, Math.min(1, kap * 6.4)) - c.steer) * e
    }
  }
  function cineCamera(dt, car) {
    const still = api.reducedMotion && api.reducedMotion()
    cine.ang = still ? 0.55 : cine.ang + dt * 0.17 * Math.min(1, cine.t / 2.5) // 約 37 秒繞一圈
    const a = cine.ang, hw = activeTrack.halfW
    // 在賽道座標內繞行：縱向沿中心線取樣、橫向不超出路面，彎道與坡道都不會穿牆或穿地
    const s = activeTrack.sampleTrack((cine.me.z / activeTrack.trackLength) - (Math.cos(a) * 7.2) / activeTrack.worldLength)
    const lat = Math.max(0.8 - hw, Math.min(hw - 0.8, cine.me.x * (hw - 1.25) - Math.sin(a) * 5.4))
    cine.pos.copy(s.pos).addScaledVector(s.right, lat)
    cine.pos.y += 1.75 + Math.sin(a * 0.5 + 0.4) * 0.75
    if (cine.blend > 0) {
      cine.blend = Math.max(0, cine.blend - dt / 2.4)
      const k = smooth01(cine.blend)
      cine.pos.sub(car).lerp(cine.off, k).add(car)
      camera.position.copy(cine.pos)
      camera.lookAt(car.x, car.y + 0.62, car.z)
      camera.quaternion.slerp(cine.quat, k)
    } else {
      camera.position.copy(cine.pos)
      camera.lookAt(car.x, car.y + 0.62, car.z)
    }
    // 成績單靠左時，把車讓到畫面右側
    const dock = rx.modal === 'results' && stage.clientWidth > 700
    stage.classList.toggle('rx-dock', dock)
    cine.dock += ((dock ? 1 : 0) - cine.dock) * (1 - Math.exp(-dt * 2.2))
    if (cine.dock > 0.001) camera.rotateY(0.33 * cine.dock)
  }

  function renderFrame(dt) {
    if (!activeTrack) return
    cineStep(dt)
    const cm = cine.on ? cine.me : null
    wxFrame(dt) // LIGHT-WX

    const alpha = local.physAlpha !== undefined ? local.physAlpha : 1
    const renderZ = local.prevZ + (local.totalZ - local.prevZ) * alpha
    const renderX = local.prevX + (local.x - local.prevX) * alpha
    const renderPsi = local.prevPsi + (local.psi - local.prevPsi) * alpha
    const renderRoll = local.prevRoll + (local.roll - local.prevRoll) * alpha
    const renderPitch = local.prevPitch + (local.pitch - local.prevPitch) * alpha

    const isBraking = (keys.down && roomState && roomState.status === 'racing') || rxReplayBrake
    const pTrans = placeCarOnTrack(
      playerCar,
      cm ? cm.z : renderZ,
      cm ? cm.x : renderX,
      cm ? cm.steer : local.steer,
      cm ? cm.psi : renderPsi,
      cm ? cm.v : local.speed,
      !cm && local.nitroActive,
      cm ? cm.braking : isBraking,
      cm ? cm.roll : renderRoll,
      cm ? 0 : renderPitch,
      dt
    )
    playerCar.bodyTilt.position.y = local.heave

    if (pTrans) {
      // 平行光方向與天空太陽方向一致，建築／山脈受光面對得上
      sunLight.position.copy(pTrans.pos).addScaledVector(activeTrack.sunDir, 95)
      sunLight.target.position.copy(pTrans.pos)
      if (local.skidding && roomState && roomState.status === 'racing') {
        skidTick++
        if (skidTick % 2 === 0) emitSkidmarks(pTrans.pos, pTrans.tan, pTrans.right)
      }
    }

    if (playerCar.headSpot) {
      playerCar.headSpot.intensity = activeTrack.theme.night ? 18 : 0
    }
    if (playerCar.exhaustLight) {
      playerCar.exhaustLight.intensity = local.nitroActive ? (5.5 + Math.random() * 2.5) : 0
    }
    const tNow = performance.now() * 0.001
    const isCockpit = camMode === 2 && !cm
    raceHudEl.classList.toggle('in-cockpit', isCockpit)
    if (playerCar.extMirrors) playerCar.extMirrors.visible = !isCockpit
    playerCar.cabinGlass.visible = !isCockpit
    if (playerCar.cabinFrame) playerCar.cabinFrame.visible = !isCockpit
    if (playerCar.interiorPreview) playerCar.interiorPreview.visible = !isCockpit
    playerCar.roofCap.visible = !isCockpit
    if (playerCar.roofScoop) playerCar.roofScoop.visible = !isCockpit
    const WIPER_MAX_ANG = 0.92
    const spdRatio0 = Math.min(1, local.speed / MAX_SPEED)
    const rainGlass = activeTrack.venue === 'tokyo' || wxGlassOn()
    const wiperOmega = rainGlass ? (4.8 + spdRatio0 * 1.4 + (local.sprayWash || 0) * 1.2) : 0
    if (rainGlass) {
      // 小雨間歇刷：每趟回到停放位置後停一下，雨越小停越久；東京灣與大雨維持連續
      const rest = Math.PI * 1.5, prev = local.wiperPhase || 0
      const pause = wx.on ? Math.max(0, Math.min(2.6, (0.36 - wx.rain) * 8)) : 0
      if (local.wiperHolding) {
        hdrPipeline.wiperHold.value += dt
        if (hdrPipeline.wiperHold.value >= pause) local.wiperHolding = false
      } else {
        let next = prev + dt * wiperOmega
        if (prev < rest && next >= rest) {
          hdrPipeline.wiperHold.value = 0
          if (pause > 0.05) { next = rest; local.wiperHolding = true }
        }
        local.wiperPhase = next % (Math.PI * 2)
      }
    } else {
      local.wiperPhase = 0
      local.wiperHolding = false
      hdrPipeline.wiperHold.value = 0
    }
    const wiperAng = rainGlass ? Math.sin(local.wiperPhase) * WIPER_MAX_ANG : -WIPER_MAX_ANG
    const hoodGlass = camMode === 3 && !cm && rainGlass && Boolean(playerCar.hoodRig)
    if (playerCar.hoodRig) {
      playerCar.hoodRig.group.visible = hoodGlass
      playerCar.hoodRig.wiperPivot.rotation.z = -wiperAng
    }
    const bodyRain = activeTrack.venue === 'tokyo' ? 0.62 : wx.on ? wx.rain : 0
    const cru = carRainU.uCarRain.value
    cru.set(tNow % 600, activeTrack.venue === 'tokyo' ? 0.85 : wx.on ? Math.min(1, wx.wet) : 0, bodyRain, spdRatio0)
    carRainU.uCarRainLit.value = hdrPipeline.mistLit.value
    if (playerCar.bodySplash) playerCar.bodySplash.visible = bodyRain > 0.01 && !isCockpit
    const cockpitRacers = isCockpit ? getAllRacersForStandings() : null
    if (playerCar.cockpit) {
      playerCar.cockpit.group.visible = isCockpit
      if (isCockpit) {
        playerCar.cockpit.wheelHub.rotation.z = -local.steer * 0.82
        cabU.uCabGlow.value = activeTrack.theme.night ? 1 : 0
        cabU.uCabSweep.value = ((renderZ / activeTrack.trackLength) * activeTrack.worldLength * 0.042) % 1
        playerCar.cockpit.wiperPivot.rotation.z = -wiperAng
        playerCar.cockpit.wiperPivot.visible = rainGlass
        local.paddleKickL = (local.paddleKickL || 0) * Math.exp(-dt * 14)
        local.paddleKickR = (local.paddleKickR || 0) * Math.exp(-dt * 14)
        local.seqKick = (local.seqKick || 0) * Math.exp(-dt * 14)
        playerCar.cockpit.paddleL.position.z = -0.022 + local.paddleKickL * 0.015
        playerCar.cockpit.paddleR.position.z = -0.022 + local.paddleKickR * 0.015
        if (playerCar.cockpit.seqShifter) {
          playerCar.cockpit.seqShifter.rotation.x = local.seqKick * 0.16
        }
        const kmhHud = roomState && roomState.status === 'racing' ? Math.round((local.speed / MAX_SPEED) * 248) : 0
        const myRank = Math.max(1, cockpitRacers.findIndex((r) => r.isMe) + 1)
        playerCar.cockpit.updateDdu(
          kmhHud,
          roomState && roomState.status === 'racing' ? local.gear : 'N',
          roomState && roomState.status === 'racing' ? local.rpm : 1200,
          local.nitro,
          local.lap,
          (roomState && roomState.laps) || 2,
          local.bestLapMs,
          {
            latG: local.latG || 0,
            accelG: local.accelG || 0,
            waterL: local.waterL || 0,
            waterR: local.waterR || 0,
            skidding: local.skidding,
            absActive: local.absActive,
            tcActive: local.tcActive,
            aquaFactor: local.aquaFactor || 0,
            rank: myRank,
            racers: cockpitRacers,
            lapElapsedMs: roomState && roomState.status === 'racing' ? Math.max(0, Date.now() + serverOffsetMs - (local.lapStartMs || Date.now())) : 0,
            isWet: rainGlass,
          }
        )
      }
    }

    const activeOpponents = new Set()
    const isTokyoWet = (activeTrack.venue === 'tokyo' || wxSprayK() > 0.05) && roomState && roomState.status === 'racing'
    if (pTrans && isTokyoWet && local.speed > 750 && Math.random() < 0.55 * (wx.on ? wxSprayK() : 1)) {
      emitWetRoostSpray(pTrans.pos, pTrans.tan, pTrans.right, Math.min(1, local.speed / MAX_SPEED), isBraking ? 1.0 : 0.25)
    }
    for (const r of [...remoteCars.values(), ...aiCars]) {
      activeOpponents.add(r.uid)
      let mesh = opponentMeshes.get(r.uid)
      // 跨局重用車體；只有換色或改名才重建，離場者由下方清理
      if (mesh && (mesh.colorIdx !== r.colorIdx || mesh.labelName !== r.name)) {
        scene.remove(mesh.root)
        mesh.dispose()
        mesh = null
      }
      if (!mesh) {
        mesh = createCarMesh(r.colorIdx, r.name, false)
        opponentMeshes.set(r.uid, mesh)
        scene.add(mesh.root)
      }
      const rZ = r.prevZ !== undefined ? (r.prevZ + (r.totalZ - r.prevZ) * alpha) : r.totalZ
      const rX = r.prevX !== undefined ? (r.prevX + (r.x - r.prevX) * alpha) : r.x
      const rPsi = r.prevPsi !== undefined ? (r.prevPsi + ((r.psi || 0) - r.prevPsi) * alpha) : (r.psi || 0)
      const rRoll = r.prevRoll !== undefined ? (r.prevRoll + ((r.roll || 0) - r.prevRoll) * alpha) : (r.roll || 0)
      const rPitch = r.prevPitch !== undefined ? (r.prevPitch + ((r.pitch || 0) - r.prevPitch) * alpha) : (r.pitch || 0)
      const cv = cm && roomState.status !== 'racing' ? cine.cars.get(r.uid) : null
      if (cv) {
        placeCarOnTrack(mesh, cv.z, cv.x, cv.steer, cv.psi, cv.v, false, cv.braking, cv.roll, 0, dt)
        continue
      }
      const oTrans = placeCarOnTrack(mesh, rZ, rX, r.steer || 0, rPsi, r.speed || 0, Boolean(r.nitro), Boolean(r.braking), rRoll, rPitch, dt)
      if (oTrans && isTokyoWet && (r.speed || 0) > 800 && Math.random() < 0.28 * (wx.on ? wxSprayK() : 1)) {
        emitWetRoostSpray(oTrans.pos, oTrans.tan, oTrans.right, Math.min(1, (r.speed || 0) / MAX_SPEED), r.braking ? 0.9 : 0.2)
      }
    }
    for (const [uid, mesh] of opponentMeshes.entries()) {
      if (!activeOpponents.has(uid)) {
        scene.remove(mesh.root)
        mesh.dispose()
        opponentMeshes.delete(uid)
      }
    }
    const ghostRec = activeTrack && raceRecords[activeTrack.id]
    const showGhost = Boolean(
      ghostEnabled &&
      !rx.chal &&
      roomState &&
      roomState.status === 'racing' &&
      !local.finished &&
      ghostRec &&
      Array.isArray(ghostRec.ghost) &&
      ghostRec.ghost.length > 1
    )
    if (showGhost) {
      ensureGhostMesh()
      placeGhost(ghostRec.ghost, local.lapSimMs, dt)
    } else if (ghostMesh) {
      ghostMesh.root.visible = false
    }

    const spdRatio = Math.min(1, local.speed / MAX_SPEED)
    if (pTrans) {
      const targetFov = cm ? 46 : camMode === 2 ? 56 : camMode === 3 ? 66 : (50 + spdRatio * 6 + (local.nitroActive ? 4 : 0) + Math.max(-2, Math.min(2.5, (1 - local.vLoad) * 4)))
      camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-dt * (cm ? 1.4 : 8)))
      camera.updateProjectionMatrix()

      const shakeOff = (api.reducedMotion && api.reducedMotion()) ? 0 : (local.shakeAmp > 0.001 ? Math.sin(local.shakePhase) * local.shakeAmp : 0)
      const showcase = cm || roomState.status === 'lobby' || roomState.status === 'finished'
      if (cm) {
        cineCamera(dt, pTrans.pos)
        local.camLift = 0
        local.camBlendT = 0
      } else if (showcase) {
        // 開賽前展示運鏡：環繞車隊 → 低角度車頭 → 空拍賽道，約 7 秒切一鏡
        const t = performance.now() * 0.001
        const shot = Math.floor(t / 7) % 3
        const mid = gridSlotPose(Math.max(0, ((local.gridCount || 1) - 1) / 2))
        const ts = activeTrack.sampleTrack(mid.z / activeTrack.trackLength)
        const c = ts.pos.clone(), tan = ts.tan.clone(), rgt = ts.right.clone()
        if (shot === 0) {
          // 沿賽道方向的橢圓軌道：橫向半徑不超出路面，避免鏡頭穿進護欄
          const a = t * 0.22
          const halfRoad = activeTrack.halfW || 5.5
          camera.position.copy(c).addScaledVector(tan, Math.cos(a) * 16).addScaledVector(rgt, Math.sin(a) * (halfRoad - 1.2))
          camera.position.y = c.y + 3.8
          camera.lookAt(c.x, c.y + 0.7, c.z)
        } else if (shot === 1) {
          // 留在自己車道前方，橫移幅度小於鄰車車身間距
          const sw = Math.sin(t * 0.35) * 0.9
          camera.position.copy(pTrans.pos).addScaledVector(pTrans.tan, 5.9).addScaledVector(pTrans.right, sw)
          camera.position.y += 0.8
          camera.lookAt(pTrans.pos.x, pTrans.pos.y + 0.6, pTrans.pos.z)
        } else {
          camera.position.copy(c).addScaledVector(tan, -34).addScaledVector(rgt, Math.sin(t * 0.12) * 4)
          camera.position.y = c.y + 22
          camera.lookAt(c.x + tan.x * 45, c.y, c.z + tan.z * 45)
        }
        local.camLift = 0
        local.showcaseCamPos = camera.position.clone()
        local.showcaseCamQuat = camera.quaternion.clone()
        local.camBlendT = 1
        camInit = false
      } else if (camMode === 2) {
        playerCar.root.updateMatrixWorld(true)
        const kerbBob = local.onKerb && Math.abs(local.x) > 0.78 && local.speed > 350 ? Math.sin(performance.now() * 0.045) * 0.004 : 0
        const aquaShake = (local.aquaFactor || 0) > 0.18 ? Math.sin(performance.now() * 0.09) * 0.004 * local.aquaFactor : 0
        local.headLatOff = (local.headLatOff || 0) + (Math.max(-0.032, Math.min(0.032, -(local.latG || 0) * 0.014)) - (local.headLatOff || 0)) * (1 - Math.exp(-dt * 9))
        local.headLongOff = (local.headLongOff || 0) + (Math.max(-0.026, Math.min(0.020, -(local.accelG || 0) * 0.014)) - (local.headLongOff || 0)) * (1 - Math.exp(-dt * 10))
        local.headApexYaw = (local.headApexYaw || 0) + (local.steer * 0.44 - (local.headApexYaw || 0)) * (1 - Math.exp(-dt * 7.5))
        eyeLocal.set(-0.17 + local.headLatOff + shakeOff * 0.35, 0.942 + kerbBob + aquaShake - Math.max(0, -local.headLongOff * 0.35) + shakeOff * 0.25, 0.03 + local.headLongOff)
        lookLocal.set(-0.17 + local.headApexYaw, 0.42, -16)
        playerCar.bodyTilt.localToWorld(eyeLocal)
        playerCar.bodyTilt.localToWorld(lookLocal)
        camera.position.copy(eyeLocal)
        camera.lookAt(lookLocal)
      } else if (camMode === 3) {
        playerCar.root.updateMatrixWorld(true)
        eyeLocal.set(0, 1.24 + shakeOff * 0.3, -0.45)
        lookLocal.set(0, 1.05, -22)
        playerCar.bodyTilt.localToWorld(eyeLocal)
        playerCar.bodyTilt.localToWorld(lookLocal)
        camera.position.copy(eyeLocal)
        camera.lookAt(lookLocal)
      } else {
        // 車身相對角度阻尼鏡頭（恆定距離 distBack，徹底消除縱向抖動！）
        targetFwd.set(pTrans.tan.x, 0, pTrans.tan.z).normalize()
        targetFwd.addScaledVector(pTrans.right, Math.sin(renderPsi * 0.55)).normalize()
        if (!camInit) {
          camFwd.copy(targetFwd)
        } else {
          camFwd.lerp(targetFwd, 1 - Math.exp(-dt * 9.5)).normalize()
        }
        const distBack = camMode === 0 ? 4.65 : 7.6
        const heightUp = camMode === 0 ? 1.64 : 2.75
        const lookAhead = 11.5
        const lookHeight = 0.88
        // 以實際取樣的車後／前方路面高度定位：爬坡看見路抬升、坡頂遮住後方、下坡展開縱深
        const uCam = (((renderZ % activeTrack.trackLength) + activeTrack.trackLength) % activeTrack.trackLength) / activeTrack.trackLength
        const wlCam = activeTrack.worldLength
        const yBack = activeTrack.roadYAt(uCam - distBack / wlCam)
        const yAhead = activeTrack.roadYAt(uCam + lookAhead / wlCam)
        const offT = (yBack - pTrans.pos.y) * 0.95 + heightUp
        const lookT = (yAhead - pTrans.pos.y) * 0.92 + lookHeight
        if (!camInit) {
          camOffY = offT
          camLookY = lookT
          camInit = true
        } else {
          // 過坡度變化時鏡頭略為遲滯
          camOffY += (offT - camOffY) * (1 - Math.exp(-dt * 5.5))
          camLookY += (lookT - camLookY) * (1 - Math.exp(-dt * 6.5))
        }
        // 坡頂短暫「浮」起、谷底壓低（時間平滑，避免抖動）
        const floatT = Math.max(-0.22, Math.min(0.26, (1 - local.vLoad) * 0.5))
        local.camFloat += (floatT - local.camFloat) * (1 - Math.exp(-dt * 7))
        const camY = Math.max(yBack + 0.9, pTrans.pos.y + camOffY + local.camFloat)
        camera.position.set(pTrans.pos.x - camFwd.x * distBack + shakeOff, camY + shakeOff * 0.4, pTrans.pos.z - camFwd.z * distBack)
        camera.lookAt(pTrans.pos.x + camFwd.x * lookAhead, pTrans.pos.y + camLookY, pTrans.pos.z + camFwd.z * lookAhead)
      }
      // 離開展示運鏡（倒數開始）時，約 1.2 秒平順拉回車尾視角
      if (!showcase && local.camBlendT > 0 && local.showcaseCamPos) {
        local.camBlendT = Math.max(0, local.camBlendT - dt / 1.2)
        const k = local.camBlendT * local.camBlendT * (3 - 2 * local.camBlendT)
        camera.position.lerp(local.showcaseCamPos, k)
        camera.position.y += Math.sin(Math.PI * k) * 4 // 以弧線越過車隊，不從車身中間穿過
        camera.quaternion.slerp(local.showcaseCamQuat, k)
      }
      // 外部鏡頭靠近任何對手車身時平滑抬高，避免穿進車體
      if (!showcase && camMode < 2) {
        let want = 0
        for (const m of opponentMeshes.values()) {
          m.root.getWorldDirection(_camDir)
          const dx = camera.position.x - m.root.position.x, dz = camera.position.z - m.root.position.z
          const along = Math.abs(dx * _camDir.x + dz * _camDir.z)
          const across = Math.abs(dx * _camDir.z - dz * _camDir.x)
          const near = (1 - smooth01((along - 2.8) / 2.6)) * (1 - smooth01((across - 1.3) / 0.9))
          want = Math.max(want, near * (m.root.position.y + 2.5 - camera.position.y))
        }
        local.camLift = (local.camLift || 0) + (want - (local.camLift || 0)) * (1 - Math.exp(-dt * (want > (local.camLift || 0) ? 16 : 5)))
        camera.position.y += local.camLift
      }
    }

    rxRenderHook(dt)
    if (rp.on) rxReplayCamera(dt)
    wxRainUpdate() // LIGHT-WX
    if (rainSystem && rainSystem.visible) {
      const posAttr = rainGeo.attributes.position
      const arr = posAttr.array
      const t = performance.now() * 0.001
      const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z
      for (let i = 0; i < RAIN_COUNT; i++) {
        const ro = rainOffsets[i]
        const ry = ((ro[1] - t * 24) % 14 + 14) % 14 - 4
        const x = cx + ro[0]
        const y = cy + ry
        const z = cz + ro[2]
        const base = i * 6
        if ((isCockpit || hoodGlass) && ro[0] * ro[0] + ro[2] * ro[2] < 9) { arr.fill(0, base, base + 6); continue } // 車內不下雨
        arr[base] = x; arr[base + 1] = y; arr[base + 2] = z
        arr[base + 3] = x - 0.125; arr[base + 4] = y + 0.76; arr[base + 5] = z - 0.22
      }
      posAttr.needsUpdate = true
    }

    if (snowSystem && snowSystem.visible) {
      const sArr = snowGeo.attributes.position.array
      const tS = performance.now() * 0.001
      const sx = camera.position.x, sy = camera.position.y, sz = camera.position.z
      for (let i = 0; i < SNOW_COUNT; i++) {
        const so = snowOffsets[i]
        const y = sy + (((so[1] - tS * (1.5 + so[4] * 0.6)) % 14 + 14) % 14) - 4
        sArr[i * 3] = sx + so[0] + Math.sin(tS * (0.7 + so[4] * 0.8) + so[3]) * 1.5
        sArr[i * 3 + 1] = y
        sArr[i * 3 + 2] = sz + so[2] + Math.cos(tS * (0.5 + so[4] * 0.6) + so[3]) * 1.1
      }
      snowGeo.attributes.position.needsUpdate = true
    }

    if (leafSystem && leafSystem.visible && leafEmitters.length > 0) {
      const lArr = leafGeo.attributes.position.array
      const tL = performance.now() * 0.001
      leafMat.uniforms.uTime.value = tL
      const em = leafEmitters
      const nEm = em.length
      for (let i = 0; i < LEAF_COUNT; i++) {
        const e = em[i % nEm]
        const sd = e.sd * 9.7 + i * 0.61803
        const dur = 6.5 + (i % 7) * 0.9
        const cyc = ((tL / dur + e.sd * 7.31) % 1 + 1) % 1
        // 橫向帶：覆蓋整條路面＋兩側路肩；黃金比取樣避免整齊成排
        const lateral = (((i * 0.61803) % 1) - 0.5) * e.span
        const wob = 0.9 + cyc * 1.3
        const drift = cyc * (1.1 + (i % 3) * 0.5) * ((i % 2) === 0 ? 1 : -1)
        lArr[i * 3] = e.cx + e.rx * (lateral + drift) + Math.sin(tL * (0.5 + (i % 5) * 0.13) + sd * 3.1) * wob
        lArr[i * 3 + 1] = e.topY - cyc * (e.topY - e.gY)
        lArr[i * 3 + 2] = e.cz + e.rz * (lateral + drift) + Math.cos(tL * (0.4 + (i % 5) * 0.11) + sd * 4.7) * (wob * 0.85)
      }
      leafGeo.attributes.position.needsUpdate = true
    }

    // 天空光彩與雲朵呼吸：慢速雙正弦調變，驅動天空 shader、平行光與半球光
    const skyGlow = 0.5 + 0.5 * Math.sin(tNow * 0.105) * Math.cos(tNow * 0.047 + 0.9)
    if (skyUniforms) {
      skyUniforms.uTime.value = tNow
      skyUniforms.uGlow.value = skyGlow
    }
    if (activeTrack) {
      sunLight.intensity = wxSunBase() * (0.93 + 0.14 * skyGlow)
      hemiLight.intensity = wxHemiBase() * (0.95 + 0.10 * skyGlow)
    }
    if (waterUniforms) waterUniforms.uTime.value = tNow
    surfaceTime.value = tNow % 1000
    for (const tu of foliageTimeUniforms) tu.value = tNow
    if (alpTreeCells.length) updateSpruceLod()
    for (const pc of parkedCars) pc.visible = pc.position.distanceToSquared(camera.position) < 22500 // 遠處看不見車庫內部
    const wetAmt = isCockpit || hoodGlass
      ? rainGlass ? wxGlassWet(Math.min(1.0, 0.62 + (local.sprayWash || 0) * 0.36)) : 0.0
      : activeTrack.venue === 'tokyo' && qualityCfg.wetLens ? Math.min(1.0, 0.56 + (local.sprayWash || 0) * 0.36) : 0.0
    if (isCockpit && playerCar.cockpit) playerCar.cockpit.projectGlass(camera, hdrPipeline.glass)
    else if (hoodGlass) playerCar.hoodRig.projectGlass(camera, hdrPipeline.glass)
    if (isCockpit && compileState === 'idle') renderMirror(playerCar)
    if (sceneShadersReady()) hdrPipeline.render(scene, camera, tNow, wetAmt, spdRatio, isCockpit || hoodGlass, wiperAng, local.wiperPhase || 0, Math.max(0.1, wiperOmega), local.sprayWash || 0)
    captureRecorderFrame()
    updateHudOverlay()
  }

  // ── 30 FPS 實況轉播合成錄影器（同步擷取 WebGL 畫面＋疊加賽事遙測 HUD）──
  const recCanvas = document.createElement('canvas')
  recCanvas.width = 1280
  recCanvas.height = 720
  const recCtx = recCanvas.getContext('2d')
  let mediaRecorder = null
  let recChunks = []
  let recBlobUrl = null

  function captureRecorderFrame() {
    if (!mediaRecorder || mediaRecorder.state !== 'recording' || !recCtx) return
    recCtx.drawImage(cv, 0, 0, 1280, 720)
    if (!roomState || !activeTrack) return

    const kmh = roomState.status === 'racing' ? Math.round((local.speed / MAX_SPEED) * 248) : 0
    const gearStr = roomState.status === 'racing' ? String(local.gear) : 'N'
    const camNames = ['低姿追焦', '廣角追焦', 'GT3 駕駛艙', '引擎蓋視角']

    // 左上資訊卡
    recCtx.fillStyle = 'rgba(10,14,23,0.82)'
    recCtx.fillRect(20, 20, 250, 96)
    recCtx.fillStyle = '#94a3b8'
    recCtx.font = 'bold 14px system-ui,sans-serif'
    recCtx.textAlign = 'left'
    recCtx.fillText('LAP ' + String(local.lap).padStart(2, '0') + '/' + String(roomState.laps || 2).padStart(2, '0') + '  ' + ($('rh-pos')?.textContent || ''), 32, 42)
    recCtx.fillStyle = '#ffffff'
    recCtx.font = 'bold 26px system-ui,sans-serif'
    recCtx.fillText($('rh-time')?.textContent || '00:00.000', 32, 74)
    recCtx.fillStyle = '#eab308'
    recCtx.font = 'bold 13px system-ui,sans-serif'
    recCtx.fillText(activeTrack.theme.name + ' · ' + activeTrack.theme.cond, 32, 100)

    // 中上彎道提示
    recCtx.fillStyle = 'rgba(10,14,23,0.82)'
    recCtx.fillRect(530, 20, 220, 56)
    recCtx.fillStyle = '#facc15'
    recCtx.font = 'bold 22px system-ui,sans-serif'
    recCtx.fillText(($('rh-turn-ico')?.textContent || '') + ' ' + ($('rh-turn-name')?.textContent || ''), 546, 50)
    recCtx.fillStyle = '#cbd5e1'
    recCtx.font = 'bold 14px system-ui,sans-serif'
    recCtx.fillText($('rh-turn-dist')?.textContent || '', 546, 68)

    // 右上 REC 與視角標籤
    recCtx.fillStyle = 'rgba(10,14,23,0.82)'
    recCtx.fillRect(1020, 20, 240, 38)
    recCtx.fillStyle = '#ef4444'
    recCtx.beginPath(); recCtx.arc(1042, 39, 6, 0, Math.PI * 2); recCtx.fill()
    recCtx.fillStyle = '#ffffff'
    recCtx.font = 'bold 14px system-ui,sans-serif'
    recCtx.fillText('REC  ' + camNames[camMode], 1058, 44)

    // 右下遙測儀表
    recCtx.fillStyle = 'rgba(10,14,23,0.84)'
    recCtx.fillRect(980, 558, 280, 142)
    const lit = roomState.status === 'racing' ? Math.round(((local.rpm - 2600) / 5900) * 14) : 2
    for (let i = 0; i < 14; i++) {
      recCtx.fillStyle = i < lit ? (i < 8 ? '#22c55e' : i < 11 ? '#eab308' : '#ef4444') : '#1e293b'
      recCtx.fillRect(996 + i * 18, 572, 13, 8)
    }
    recCtx.fillStyle = '#ef4444'
    recCtx.font = 'italic 900 44px system-ui,sans-serif'
    recCtx.fillText(gearStr, 1002, 634)
    recCtx.fillStyle = '#ffffff'
    recCtx.font = 'italic 900 46px system-ui,sans-serif'
    recCtx.textAlign = 'right'
    recCtx.fillText(String(kmh), 1205, 634)
    recCtx.font = 'bold 15px system-ui,sans-serif'
    recCtx.fillStyle = '#94a3b8'
    recCtx.fillText('km/h', 1248, 634)
    recCtx.textAlign = 'left'

    const gasOn = !keys.down && (keys.up || autoGas) && roomState.status === 'racing'
    const bars = [
      ['油門', gasOn ? 1 : 0, '#22c55e', 654],
      ['煞車', keys.down && roomState.status === 'racing' ? 1 : 0, '#ef4444', 670],
      ['氮氣', Math.max(0, Math.min(1, local.nitro / 100)), '#38bdf8', 686],
    ]
    for (const [lbl, val, colHex, by] of bars) {
      recCtx.fillStyle = '#94a3b8'
      recCtx.font = '12px system-ui,sans-serif'
      recCtx.fillText(lbl, 996, by)
      recCtx.fillStyle = '#1e293b'
      recCtx.fillRect(1034, by - 9, 210, 8)
      recCtx.fillStyle = colHex
      recCtx.fillRect(1034, by - 9, Math.round(210 * val), 8)
    }
  }

  function toggleRecording() {
    const recBtn = $('rh-rec-btn')
    const dlEl = $('rh-dl-rec')
    if (!recBtn) return
    if (mediaRecorder && mediaRecorder.state === 'recording') {
      mediaRecorder.stop()
      recBtn.classList.remove('rec')
      return
    }
    if (typeof MediaRecorder === 'undefined' || !recCanvas.captureStream) {
      api.toast('此瀏覽器不支援實況錄影')
      return
    }
    const candidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4']
    let mimeType = ''
    for (const m of candidates) {
      if (MediaRecorder.isTypeSupported(m)) { mimeType = m; break }
    }
    recChunks = []
    if (dlEl) dlEl.style.display = 'none'
    const stream = recCanvas.captureStream(30)
    mediaRecorder = mimeType
      ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6000000 })
      : new MediaRecorder(stream, { videoBitsPerSecond: 6000000 })
    mediaRecorder.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) recChunks.push(ev.data) }
    mediaRecorder.onstop = () => {
      const usedMime = mediaRecorder.mimeType || mimeType || 'video/webm'
      const blob = new Blob(recChunks, { type: usedMime })
      if (recBlobUrl) URL.revokeObjectURL(recBlobUrl)
      recBlobUrl = URL.createObjectURL(blob)
      if (dlEl) {
        dlEl.href = recBlobUrl
        dlEl.download = 'luckytalk-gt3-playtest.' + (usedMime.includes('mp4') ? 'mp4' : 'webm')
        dlEl.style.display = 'inline-flex'
      }
      api.toast('🎥 錄影完成！點右上角綠色 ⬇ 下載影片')
    }
    mediaRecorder.start(250)
    recBtn.classList.add('rec')
    api.toast('🔴 開始實況錄影 (30 FPS)...')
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
    const savedBest = activeTrack && raceRecords[activeTrack.id] && raceRecords[activeTrack.id].bestLapMs
    const shownBest = local.bestLapMs || savedBest || null
    if (bestEl) bestEl.textContent = shownBest ? ('最佳 ' + formatMs(shownBest)) : '最佳 --:--'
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
    $('rh-assist').textContent = (local.aquaFactor || 0) > 0.18
      ? '💧 水漂 AQUA!'
      : local.absActive
      ? '⚠️ ABS 防鎖死'
      : local.tcActive
      ? '⚠️ TC 循跡介入'
      : (local.sprayWash || 0) > 0.35
      ? '🌧️ 前車水霧尾流'
      : local.drafting
      ? '⚡ 尾流吸氣中！'
      : (activeTrack.venue === 'tokyo' ? 'ABS · TC · WET' : 'ABS · TC · AT')
    $('rh-assist').classList.toggle(
      'idle',
      !((local.aquaFactor || 0) > 0.18 || local.absActive || local.tcActive || (local.sprayWash || 0) > 0.35 || local.drafting)
    )

    updateMinimap(racers)

    if (roomState.status === 'countdown') {
      const rem = Math.max(1, Math.ceil((roomState.countdownEndAt - nowServer) / 1000))
      centerOverlay.classList.remove('hidden')
      centerTitle.innerHTML = '<span class="rh-cd-num" style="color:' + (rem === 1 ? '#22c55e' : '#facc15') + '">' + rem + '</span>'
      centerSub.textContent = '準備彈射起步！'
    } else if (compileState !== 'idle') {
      centerOverlay.classList.remove('hidden')
      centerTitle.textContent = '⏳ 載入賽道中…'
      centerSub.textContent = activeTrack.theme.name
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
    rxHud()
  }

  // ═══════════════════════════════════════════════════════════════════
  // RX 區塊 A：駕照挑戰／三段計時／幽靈差距／成績單
  // 與物理、鏡頭、燈光解耦：只透過 rxStep / rxHud / rxRenderHook / rxLocked 掛鉤接入。
  // ═══════════════════════════════════════════════════════════════════
  const RX_Z2KMH = 248 / MAX_SPEED
  const RX_KMH2Z = MAX_SPEED / 248
  const RX_CHAL_KEY = 'race.chal.v2'
  const RX_TIMES_KEY = 'race.chal.times.v2'
  const RX_SEC_KEY = 'race.sectors.v2'
  const RX_VENUE = { macau: '澳門東望洋', sunset: '夕陽海岸', tokyo: '東京灣', alpine: '阿爾卑斯' }
  const rxTrackName = (id) => (RX_VENUE[venueOf(id)] || id) + (/_pro$/.test(id) ? '・困難' : '')

  // 挑戰資料表（唯一事實來源）。u 為單圈比例；kmh0 起始時速；gates 為過線限速閘門；
  // medals = [金, 銀, 銅] 毫秒。坡度物理改動後請用 __RACE_CHALLENGES__.calibrate(id, 參考毫秒) 重新校準。
  const RX_CHALLENGES = [
    { id: 'lisboa', name: '葡京彎煞車', track: 'macau', u0: 0.1, x0: 0, kmh0: 150, u1: 0.335,
      gates: [{ u: 0.2, vmax: 200 }], medals: [10070, 10920, 12340],
      tip: '在煞車板前一次踩到底，入彎前放開煞車，視線看彎心而不是牆。' },
    { id: 'hairpin', name: '髮夾彎折返', track: 'macau', u0: 0.64, x0: 0, kmh0: 120, u1: 0.775,
      gates: [{ u: 0.7, vmax: 125 }], medals: [8680, 9410, 10640],
      tip: '髮夾彎寧可晚一點給油：先把車頭帶進彎心，再平順加速出彎。' },
    { id: 'esses', name: '連續 S 彎', track: 'macau_pro', u0: 0.7, x0: 0, kmh0: 110, u1: 0.885,
      gates: [], medals: [15280, 16580, 18740],
      tip: '把前一個彎的出口當成下一個彎的入口，方向盤動作越小越快。' },
    { id: 'climb', name: '山路爬升', track: 'alpine', u0: 0.02, x0: 0, kmh0: 60, u1: 0.36,
      gates: [], medals: [14930, 16200, 18310],
      tip: '上坡會吃掉動能：入彎前少煞、出彎早給油，氮氣留給最陡的直線。' },
    { id: 'wet', name: '雨夜芝浦迴旋', track: 'tokyo', u0: 0.49, x0: 0, kmh0: 120, u1: 0.625,
      gates: [{ u: 0.55, vmax: 170 }], medals: [6580, 7140, 8070],
      tip: '濕滑路面提前輕煞，彎中不要突然收油或猛打方向。' },
    { id: 'clean', name: '無碰撞全圈', track: 'sunset', u0: 0.012, x0: 0, kmh0: 100, u1: 0.985,
      gates: [], medals: [38780, 42070, 47560],
      tip: '穩定比極限重要：每個彎固定同一個切入點，整圈不碰牆、不壓出邊線。' },
  ]
  function rxLoad(key) { try { return JSON.parse(localStorage.getItem(key) || 'null') || {} } catch (e) { return {} } }
  function rxSave(key, v) { try { localStorage.setItem(key, JSON.stringify(v)) } catch (e) {} }
  const rxChalStore = rxLoad(RX_CHAL_KEY)
  const rxSecStore = rxLoad(RX_SEC_KEY)
  ;(function () {
    const o = rxLoad(RX_TIMES_KEY)
    for (const d of RX_CHALLENGES) if (Array.isArray(o[d.id]) && o[d.id].length === 3) d.medals = o[d.id].slice()
  })()
  const rxDef = (id) => RX_CHALLENGES.find((d) => d.id === id) || null
  const rxMedalOf = (d, ms) => (ms <= d.medals[0] ? 3 : ms <= d.medals[1] ? 2 : ms <= d.medals[2] ? 1 : 0)
  const RX_MEDAL_NAME = ['未達標', '銅', '銀', '金']

  function rxFmt(ms) {
    if (!(ms >= 0)) return '--:--.---'
    const t = Math.round(ms), m = Math.floor(t / 60000), s = Math.floor(t / 1000) % 60
    return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s + '.' + ('00' + (t % 1000)).slice(-3)
  }
  const rxSecFmt = (ms) => (ms > 0 ? (ms / 1000).toFixed(3) : '--')
  const rxSigned = (ms) => (ms < 0 ? '-' : '+') + (Math.abs(ms) / 1000).toFixed(2)

  const rx = {
    lock: false, round: -1, track: '', simMs: 0, lastZ: 0, pendingChal: null, chal: null,
    secIdx: 0, lapIdx: 0, lapStart: 0, secStart: 0, nextB: 0, curSec: [0, 0, 0], laps: [], bestSec: [0, 0, 0],
    priorBestLap: 0, ghostSamples: null, flashUntil: 0, cellHold: 0, cellDirty: true, cellCls: ['', '', ''], cellTxt: ['--', '--', '--'],
    finDone: false, results: null, resultsAt: 0, modal: '', recOn: false, mode: '', dTxt: '', ui: null, lastChal: null,
  }
  const rxLocked = () => rx.lock

  // ── 樣式與 DOM ──
  ;(function rxInitUi() {
    const css = [
      '.rx-sec{display:grid;grid-template-columns:repeat(3,1fr);gap:3px;margin:4px 0 2px}',
      '.rx-sec span{display:flex;justify-content:space-between;gap:4px;font:700 9px ui-monospace,Menlo,monospace;color:#94a3b8;border-bottom:2px solid rgba(255,255,255,.14);padding-bottom:1px}',
      '.rx-sec span.g{color:#4ade80;border-color:#4ade80}.rx-sec span.r{color:#f87171;border-color:#f87171}.rx-sec span.p{color:#c4b5fd;border-color:#c4b5fd}',
      '.rx-delta{display:flex;justify-content:space-between;font:800 11px ui-monospace,Menlo,monospace;color:#94a3b8;margin-top:2px}',
      '.rx-delta.g b{color:#4ade80}.rx-delta.r b{color:#f87171}',
      '.rx-flash{position:absolute;top:66px;left:50%;transform:translateX(-50%);padding:5px 14px;border-radius:6px;background:rgba(10,14,22,.82);backdrop-filter:blur(8px);border:1px solid rgba(255,255,255,.14);font:800 13px ui-monospace,Menlo,monospace;color:#e2e8f0;opacity:0;transition:opacity .2s;pointer-events:none;white-space:nowrap}',
      '.rx-flash.on{opacity:1}.rx-flash.g{border-color:#4ade80;color:#4ade80}.rx-flash.r{border-color:#f87171;color:#f87171}.rx-flash.p{border-color:#c4b5fd;color:#c4b5fd}',
      '.rx-brief{position:absolute;left:50%;bottom:64px;transform:translateX(-50%);max-width:86%;text-align:center;padding:8px 14px;border-radius:8px;background:rgba(10,14,22,.84);backdrop-filter:blur(8px);border:1px solid rgba(255,255,255,.12);color:#e2e8f0;font:600 12px ui-sans-serif,system-ui,sans-serif;opacity:0;transition:opacity .35s;pointer-events:none}',
      '.rx-brief.on{opacity:1}.rx-brief b{display:block;font-size:14px;color:#fff;margin-bottom:2px}.rx-brief .tm{font:700 11px ui-monospace,Menlo,monospace;color:#e8c25a;margin-top:3px}.rx-brief i{display:block;font-style:normal;color:#7dd3fc;margin-top:3px}',
      '.rx-bar{position:absolute;right:12px;top:50px;display:none;gap:6px;z-index:6}.rx-bar.on{display:flex}',
      '.rx-tim.ph{position:absolute;left:50%;bottom:6px;transform:translateX(-50%);width:126px;background:rgba(10,14,22,.78);border:1px solid rgba(255,255,255,.1);border-radius:6px;padding:3px 6px;z-index:5;pointer-events:none}.rx-tim.ph .rx-sec i{display:none}.rx-tim.ph .rx-sec{margin:0}',
      '.rx-bar.wait{display:none!important}@media (hover:none){.rx-chip{display:none!important}}@media (hover:none){.rx-btn small{display:none}}.rx-waiting .rx-tim.ph{display:none}@media (max-width:520px){.rx-waiting .rh-br{visibility:hidden}.rx-brief{top:auto;bottom:4px;left:4px;right:4px;width:auto;max-width:none;transform:none;padding:3px 6px;font-size:9px}.rx-brief b{font-size:11px}.rx-brief i{display:none}.rx-brief .tm{font-size:9px}}',
      '@media (orientation:landscape) and (hover:none) and (pointer:coarse){.rx-tim.ph{bottom:56px}.rx-bar{top:48px;right:10px}.rx-brief{bottom:44px;left:calc(50% + 38px);max-width:270px;padding:5px 10px;font-size:11px}.rx-brief .tm{font-size:10px}.rx-brief i{display:none}}',
      '@media (hover:hover) and (pointer:fine) and (min-width:701px){body.rx-fit .race-console:not(:fullscreen) .race-stage{width:min(100%,calc((100vh - 20px) * 16 / 9));width:min(100%,calc((100dvh - 20px) * 16 / 9));margin-left:auto;margin-right:auto}}',
      '.rx-btn{font:700 12px ui-sans-serif,system-ui,sans-serif;color:#e2e8f0;background:rgba(15,20,28,.86);border:1px solid rgba(255,255,255,.18);border-radius:8px;padding:9px 14px;min-height:40px;cursor:pointer;backdrop-filter:blur(6px)}',
      '.rx-btn:hover{border-color:#7dd3fc;color:#fff}.rx-btn.pri{background:#0e7490;border-color:#22d3ee;color:#fff}.rx-btn small{opacity:.6;margin-left:6px;font-weight:600}',
      '.rx-chip{position:absolute;left:50%;bottom:14px;transform:translateX(-50%);display:none;z-index:6}.rx-chip.on{display:block}',
      '.rx-modal{position:absolute;inset:0;z-index:40;display:none;align-items:center;justify-content:center;background:rgba(5,8,14,.62);backdrop-filter:blur(3px);overflow:auto;padding:12px;box-sizing:border-box}',
      '.rx-modal.show{display:flex}.rx-card{width:min(640px,100%);margin:auto;background:rgba(12,17,26,.92);border:1px solid rgba(255,255,255,.12);border-radius:12px;padding:18px 20px;color:#e2e8f0;font-family:ui-sans-serif,system-ui,sans-serif;box-shadow:0 20px 60px rgba(0,0,0,.55)}',
      '.rx-eye{display:flex;justify-content:space-between;align-items:baseline;font:700 11px ui-sans-serif,sans-serif;letter-spacing:.14em;color:#7dd3fc;text-transform:uppercase}.rx-eye span{letter-spacing:.02em;color:#94a3b8;text-transform:none;font-size:12px}',
      '.rx-hero{display:flex;align-items:center;gap:16px;margin:12px 0 10px}.rx-pos{font:900 40px ui-sans-serif,sans-serif;line-height:1;color:#fff}.rx-pos small{font-size:16px;color:#94a3b8;margin-left:2px}',
      '.rx-big{font:800 30px ui-monospace,Menlo,monospace;color:#fff;letter-spacing:.01em}.rx-big.bad{color:#f87171;font-size:22px}',
      '.rx-medal{width:46px;height:46px;border-radius:50%;display:flex;align-items:center;justify-content:center;font:900 16px ui-sans-serif,sans-serif;color:#1b1407;border:2px solid rgba(255,255,255,.35);flex:none}',
      '.rx-medal.m3{background:radial-gradient(circle at 35% 30%,#fde68a,#d4a62a)}.rx-medal.m2{background:radial-gradient(circle at 35% 30%,#f1f5f9,#9aa6b4)}.rx-medal.m1{background:radial-gradient(circle at 35% 30%,#f2c29a,#b9794a)}.rx-medal.m0{background:rgba(255,255,255,.06);color:#94a3b8;font-size:11px}',
      '.rx-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:6px 0 12px}.rx-stats div{background:rgba(255,255,255,.05);border-radius:8px;padding:8px 10px}.rx-stats i{display:block;font-style:normal;font-size:10px;color:#94a3b8;letter-spacing:.06em}.rx-stats b{font:800 15px ui-monospace,Menlo,monospace;color:#fff}.rx-stats em{font-style:normal;font-size:10px;color:#c4b5fd;margin-left:6px}',
      '.rx-tbl{width:100%;border-collapse:collapse;font:600 13px ui-monospace,Menlo,monospace;margin-bottom:12px}.rx-tbl th{font:700 10px ui-sans-serif,sans-serif;color:#94a3b8;text-align:right;padding:3px 6px;letter-spacing:.06em}.rx-tbl td{text-align:right;padding:4px 6px;border-top:1px solid rgba(255,255,255,.07)}.rx-tbl td:first-child,.rx-tbl th:first-child{text-align:left;color:#94a3b8}.rx-tbl td.p{color:#c4b5fd}.rx-tbl td.g{color:#4ade80}',
      '.rx-tiers{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:10px 0}.rx-tiers div{border:1px solid rgba(255,255,255,.1);border-radius:8px;padding:7px 9px;font:700 12px ui-monospace,Menlo,monospace;color:#94a3b8}.rx-tiers div.hit{border-color:#7dd3fc;color:#fff;background:rgba(125,211,252,.1)}.rx-tiers i{display:block;font:700 10px ui-sans-serif,sans-serif;font-style:normal;margin-bottom:2px}',
      '.rx-tip{font-size:12px;color:#cbd5e1;margin:6px 0 12px;line-height:1.5}.rx-btns{display:flex;flex-wrap:wrap;gap:8px}.rx-btns .rx-btn{flex:1 1 120px}',
      '.rx-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin-top:12px}.rx-ch{text-align:left;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.1);border-radius:10px;padding:10px 12px;color:#e2e8f0;cursor:pointer;font-family:inherit;min-height:64px}.rx-ch:hover{border-color:#7dd3fc}.rx-ch b{display:block;font-size:14px;color:#fff}.rx-ch span{display:block;font-size:11px;color:#94a3b8;margin-top:2px}.rx-ch .tm{font:600 10px ui-monospace,Menlo,monospace;color:#cbd5e1}.rx-ch em{font:700 11px ui-monospace,Menlo,monospace;font-style:normal;color:#7dd3fc}',
      '@media (max-width:700px){.rx-bar{top:44px;right:6px}.rx-bar .rx-btn{min-height:32px;padding:5px 9px;font-size:11px}.rx-modal{position:fixed;z-index:2100;align-items:flex-start;padding:10px}.rx-card{padding:14px}.rx-big{font-size:24px}.rx-pos{font-size:32px}.rx-grid{grid-template-columns:1fr}.rx-flash{top:50px;font-size:11px}.rx-brief{font-size:11px}}',
      '@media (max-height:480px) and (orientation:landscape){.rx-card{padding:10px 14px}.rx-hero{margin:6px 0}.rx-big{font-size:22px}.rx-grid{grid-template-columns:repeat(3,1fr)}.rx-ch{min-height:0;padding:6px 8px}}',
    ].join('')
    const st = document.createElement('style')
    st.textContent = css
    document.head.appendChild(st)
    const mk = (cls, parent) => { const d = document.createElement('div'); d.className = cls; (parent || stage).appendChild(d); return d }
    const tl = document.querySelector('.rh-tl')
    const tim = mk('rx-tim', tl)
    const secBox = mk('rx-sec', tim)
    secBox.innerHTML = '<span><i>S1</i><b>--</b></span><span><i>S2</i><b>--</b></span><span><i>S3</i><b>--</b></span>'
    const delta = mk('rx-delta', tim)
    delta.innerHTML = '<i>DELTA</i><b>--</b>'
    delta.style.display = 'none'
    const ui = { secBox, delta, cells: secBox.children, dB: delta.querySelector('b'), flash: mk('rx-flash'), brief: mk('rx-brief'), bar: mk('rx-bar'), chip: mk('rx-chip'), modal: mk('rx-modal') }
    ui.bar.innerHTML = '<button class="rx-btn" data-rx="retry">重試<small>R</small></button><button class="rx-btn" data-rx="menu">挑戰選單<small>Esc</small></button>'
    ui.chip.innerHTML = '<button class="rx-btn pri" data-rx="menu">駕照挑戰</button>'
    for (const el of [ui.bar, ui.chip, ui.modal]) el.addEventListener('click', rxClick)
    ui.modal.addEventListener('click', (e) => e.stopPropagation())
    rx.ui = ui
    // 手機（窄螢幕／橫向觸控）：計時列移出左上角面板，改放畫面底部中央（避開時速表、小地圖與觸控鍵）
    const mq = window.matchMedia('(max-width:520px), (orientation:landscape) and (hover:none) and (pointer:coarse)')
    const place = () => {
      if (mq.matches) { if (tim.parentNode !== stage) { stage.appendChild(tim); tim.classList.add('ph') } }
      else if (tim.parentNode !== tl) { tl.appendChild(tim); tim.classList.remove('ph') }
    }
    place()
    if (mq.addEventListener) mq.addEventListener('change', place)
    // 桌機：競速中讓整個舞台塞進視窗，並在開賽／縮放後把舞台捲進視野
    let fitOn = false
    const toView = () => {
      const r = stage.getBoundingClientRect()
      if (r.top < 0 || r.bottom > window.innerHeight) window.scrollBy({ top: r.top - Math.max(0, (window.innerHeight - r.height) / 2), behavior: 'instant' })
    }
    rx.setFit = (on) => {
      if (on === fitOn) return
      fitOn = on
      document.body.classList.toggle('rx-fit', on)
      if (on) requestAnimationFrame(() => requestAnimationFrame(toView))
    }
    window.addEventListener('resize', () => { if (fitOn) setTimeout(toView, 150) })
  })()

  // ── 計時引擎 ──
  const rxCross = (zb, z, dt) => {
    const span = z - rx.lastZ
    const f = span > 1e-6 ? Math.min(1, Math.max(0, (z - zb) / span)) : 0
    return rx.simMs - dt * 1000 * f
  }
  function rxBegin() {
    rx.round = roomState.round
    rx.track = activeTrack.id
    rx.simMs = 0
    rx.lastZ = local.totalZ
    rx.chal = rx.pendingChal
    if (rx.chal) rx.chal.retry = Boolean(rx.chal.retry)
    rx.pendingChal = null
    rx.finDone = false
    rx.results = null
    rx.recOn = standaloneSolo
    if (rx.recOn) rxRecInit()
    rxCloseModal()
    const L = activeTrack.trackLength
    rx.secIdx = 0; rx.lapIdx = 0; rx.lapStart = 0; rx.secStart = 0; rx.laps.length = 0
    rx.curSec[0] = rx.curSec[1] = rx.curSec[2] = 0
    for (let i = 0; i < 3; i++) { rx.cellCls[i] = ''; rx.cellTxt[i] = '--' }
    rx.cellDirty = true; rx.cellHold = 0
    rx.ui.delta.style.display = 'none'
    const rec = raceRecords[rx.track]
    rx.priorBestLap = (rec && rec.bestLapMs) || 0
    rx.ghostSamples = rec && Array.isArray(rec.ghost) && rec.ghost.length > 1 ? rec.ghost : null
    if (rx.chal) {
      const d = rx.chal.def, st = rxChalStore[d.id]
      rx.chal.z0 = d.u0 * L; rx.chal.z1 = d.u1 * L
      rx.chal.phase = rx.chal.retry ? 'lead' : 'wait'; rx.chal.cd = 3.2; rx.chal.acc = 0; rx.chal.samples = []; rx.chal.splits = [0, 0, 0]
      rx.chal.gz = d.gates.map((g) => g.u * L); rx.chal.gdone = d.gates.map(() => false)
      rx.bestSec = st && st.splits ? st.splits.slice() : [0, 0, 0]
      rx.ghostSamples = st && st.ghost && st.ghost.length > 1 ? st.ghost : null
      rx.nextB = rx.chal.z0 + (rx.chal.z1 - rx.chal.z0) / 3
      rx.chal.briefUntil = rx.chal.retry ? performance.now() + 2200 : Infinity
      rx.cdTxt = ''
    } else {
      const s = rxSecStore[rx.track]
      rx.bestSec = Array.isArray(s) && s.length === 3 ? s.slice() : [0, 0, 0]
      rx.nextB = L / 3
    }
  }
  function rxFlash(txt, cls) {
    const f = rx.ui.flash
    f.textContent = txt
    f.className = 'rx-flash on ' + cls
    rx.flashUntil = performance.now() + 2600
  }
  function rxSectorCross(dt, z) {
    const L = activeTrack.trackLength
    const t = rxCross(rx.nextB, z, dt), k = rx.secIdx
    const st = t - rx.secStart, best = rx.bestSec[k]
    rx.curSec[k] = st
    let cls = ''
    if (best) cls = st < best ? 'p' : st <= best + 1 ? 'g' : 'r'
    rx.cellCls[k] = cls
    rx.cellTxt[k] = rxSecFmt(st)
    rx.cellDirty = true
    rxFlash('S' + (k + 1) + '  ' + rxSecFmt(st) + (best ? '  ' + rxSigned(st - best) : ''), cls)
    if (!best || st < best) {
      if (rx.chal) rx.chal.splits[k] = st
      else { rx.bestSec[k] = st; rxSecStore[rx.track] = rx.bestSec.slice(); rxSave(RX_SEC_KEY, rxSecStore) }
    } else if (rx.chal) rx.chal.splits[k] = st
    rx.secStart = t
    rx.secIdx++
    if (rx.secIdx >= 3) {
      if (!rx.chal) {
        const lt = t - rx.lapStart
        rx.laps.push({ s: rx.curSec.slice(), t: lt })
        rx.lapStart = t; rx.secIdx = 0; rx.lapIdx++
        rx.cellHold = performance.now() + 3000
      }
    }
    const c = rx.chal
    rx.nextB = c ? c.z0 + ((c.z1 - c.z0) * (rx.secIdx + 1)) / 3 : rx.lapIdx * L + (L * (rx.secIdx + 1)) / 3
    if (c && rx.secIdx >= 3) rx.nextB = Infinity
  }
  function rxGhostTimeAt(s, z) {
    const n = s.length
    if (n < 2) return -1
    if (z <= s[0][1]) return s[0][0]
    if (z >= s[n - 1][1]) return -1
    let lo = 0, hi = n - 1
    while (lo + 1 < hi) { const m = (lo + hi) >> 1; if (s[m][1] <= z) lo = m; else hi = m }
    const a = s[lo], b = s[hi], sp = b[1] - a[1]
    return sp > 1e-6 ? a[0] + ((b[0] - a[0]) * (z - a[1])) / sp : a[0]
  }

  // 每個固定物理步呼叫（hook：updatePhysics 內 stepPhysics 之後）
  function rxStep(dt) {
    if (!roomState || !activeTrack) return
    // 完賽那一步 stepPhysics 已把狀態改成 finished，仍要處理最後一步
    if (roomState.status !== 'racing' && !(roomState.status === 'finished' && !rx.finDone && rx.round === roomState.round)) return
    if (rx.pendingChal && compileState !== 'idle') { rxChalPose(rx.pendingChal.def); return }
    if (rx.round !== roomState.round || rx.track !== activeTrack.id) rxBegin()
    if (rx.finDone) return
    const z = local.totalZ
    const cp = rx.chal && rx.chal.phase
    if (cp === 'wait' || cp === 'lead') {
      // 開場：wait＝凍結倒數；lead＝滾動助跑（可操控、時鐘未啟動），過起點線才開始計時
      const r = rxChalPre(dt, z)
      if (r === 0) { rx.lastZ = local.totalZ; return }
    } else rx.simMs += dt * 1000
    if (z >= rx.nextB && rx.secIdx < 3) rxSectorCross(dt, z)
    if (rx.recOn) rxRecStep(dt)
    if (rx.chal) rxChalStep(dt, z)
    rx.lastZ = z
    if (local.finished && !rx.finDone && !rx.chal) rxFinish()
  }

  // ── 挑戰流程 ──
  // 回傳 0＝仍在開場；1＝剛過起點線（simMs 已設為過線後的零頭，本步不再累加）
  function rxChalPre(dt, z) {
    const c = rx.chal
    if (c.phase === 'wait') {
      rxChalPose(c.def)
      c.cd -= dt
      if (c.cd <= 0) { c.phase = 'lead'; c.goUntil = performance.now() + 700; c.briefUntil = performance.now() + 1800; playTone(880, 0.25, 'sawtooth', 0.1) }
      else if (Math.ceil(c.cd) !== c.beep) { c.beep = Math.ceil(c.cd); if (c.cd < 3) playTone(440, 0.1, 'square', 0.08) }
      return 0
    }
    if (Math.abs(local.x) >= 0.8795) { rx.simMs = 0; rxChalEnd(false, '撞到護欄', 0, dt); return 0 }
    if (z < c.z0) return 0
    const span = z - rx.lastZ
    const f = span > 1e-6 ? Math.min(1, Math.max(0, (z - c.z0) / span)) : 0
    rx.simMs = dt * 1000 * f
    c.phase = 'run'
    rx.lastZ = c.z0
    return 1
  }
  function rxChalPose(d) {
    const L = activeTrack.trackLength
    const spd = d.kmh0 * RX_KMH2Z
    local.totalZ = local.prevZ = Math.max(0, d.u0 * L - spd * 0.9)
    local.x = local.prevX = d.x0 || 0
    local.psi = local.prevPsi = 0
    local.yawRate = 0; local.latVel = 0; local.vx = 0; local.steer = 0
    local.roll = local.prevRoll = 0; local.pitch = local.prevPitch = 0
    local.speed = spd
    local.throttlePedal = 1; local.brakePedal = 0
    local.nitro = 65; local.nitroActive = false
    local.finished = false; local.finishMs = null
    local.physAcc = 0; local.physAlpha = 1; local.lap = 1; local.hitCd = 0
    local.lapStartMs = Date.now()
    camInit = false; local.camBlendT = 0
  }
  function rxChalStart(id, retry) {
    const d = rxDef(id)
    if (!d) return
    rx.lock = true
    rx.chal = null
    rx.pendingChal = { def: d, retry: Boolean(retry) }
    rx.lastChal = null
    rx.results = null
    standaloneSolo = true
    const now = Date.now()
    const next = createSoloRoomState(d.track, 1)
    next.round = ((roomState && roomState.round) || 0) + 1
    next.status = 'racing'; next.startedAt = now; next.countdownEndAt = now
    serverOffsetMs = 0
    rxCloseModal()
    applyRoomState(next, now)
    aiCars = []
    if (activeTrack && activeTrack.id === d.track) rxChalPose(d)
    else rxChalPoseLater = d
  }
  let rxChalPoseLater = null
  function rxChalEnd(ok, reason, tMs, dt) {
    const c = rx.chal, d = c.def
    c.phase = ok ? 'done' : 'fail'
    local.finished = true
    local.finishMs = tMs
    rx.finDone = true
    rxRecord()
    const prev = rxChalStore[d.id]
    let isBest = false
    if (ok) {
      if (!prev || tMs < prev.ms) {
        isBest = true
        rxChalStore[d.id] = { ms: Math.round(tMs), ghost: c.samples, splits: c.splits.map(Math.round) }
        rxSave(RX_CHAL_KEY, rxChalStore)
      }
      playTone(1046, 0.3, 'triangle', 0.12)
    } else playTone(160, 0.25, 'sawtooth', 0.1)
    const best = rxChalStore[d.id]
    rx.results = { kind: 'chal', def: d, ok, reason, ms: tMs, medal: ok ? rxMedalOf(d, tMs) : 0, isBest, bestMs: best ? best.ms : 0 }
    rx.lastChal = { id: d.id, ok, reason, ms: Math.round(tMs), medal: rx.results.medal }
    rx.resultsAt = performance.now() + (ok ? 800 : 500)
  }
  function rxChalStep(dt, z) {
    const c = rx.chal, d = c.def
    if (c.phase !== 'run') return
    c.acc += dt
    if (c.acc >= 0.1) {
      c.acc -= 0.1
      if (c.samples.length < 1500) c.samples.push([Math.round(rx.simMs * 10) / 10, Math.round(z * 10) / 10, Math.round(local.x * 1000) / 1000])
    }
    if (Math.abs(local.x) >= 0.8795) return rxChalEnd(false, '撞到護欄', rx.simMs, dt)
    if (d.xMax && Math.abs(local.x) > d.xMax) return rxChalEnd(false, '壓出路面邊線', rx.simMs, dt)
    for (let i = 0; i < c.gz.length; i++) {
      if (c.gdone[i] || z < c.gz[i]) continue
      c.gdone[i] = true
      const kmh = local.speed * RX_Z2KMH, g = d.gates[i]
      if (g.vmax && kmh > g.vmax) return rxChalEnd(false, '入彎過快：' + Math.round(kmh) + ' km/h（限速 ' + g.vmax + '）', rx.simMs, dt)
      if (g.vmin && kmh < g.vmin) return rxChalEnd(false, '速度不足：' + Math.round(kmh) + ' km/h（需 ' + g.vmin + '）', rx.simMs, dt)
    }
    if (rx.simMs > d.medals[2] * 1.5) return rxChalEnd(false, '超過時間上限', rx.simMs, dt)
    if (z >= c.z1) {
      const t = rxCross(c.z1, z, dt)
      c.samples.push([Math.round(t), Math.round(c.z1 * 10) / 10, Math.round(local.x * 1000) / 1000])
      rxChalEnd(true, '', t, dt)
    }
  }
  function rxRule(d) {
    const p = ['不可撞護欄']
    if (d.xMax) p.push('不可壓出邊線')
    for (const g of d.gates) if (g.vmax) p.push('彎前時速 ≤ ' + g.vmax + ' km/h')
    return p.join('・')
  }

  // ── 免費賽完賽 ──
  function rxFinish() {
    rx.finDone = true
    if (!rx.recOn) return
    rxRecord()
    const st = roomState.finalStandings || [], me = getDriver()
    const idx = Math.max(0, st.findIndex((s) => s.uid === me.uid))
    const rank = idx + 1
    const total = local.finishMs
    let gap = ''
    if (rank > 1 && st[0].finished) gap = '落後冠軍 +' + ((st[0].finishMs - total) * -1 / 1000).toFixed(3).replace('-', '')
    else if (rank === 1 && st[1]) {
      if (st[1].finished) gap = '領先 ' + ((st[1].finishMs - total) / 1000).toFixed(3) + ' 秒'
      else {
        const goal = activeTrack.trackLength * (roomState.laps || 2)
        const est = ((1 - st[1].progress) * goal) / (goal / (total / 1000))
        gap = '領先約 ' + est.toFixed(1) + ' 秒'
      }
    }
    let bestLap = 0, bi = -1
    rx.laps.forEach((l, i) => { if (!bestLap || l.t < bestLap) { bestLap = l.t; bi = i } })
    rx.results = {
      kind: 'race', track: rxTrackName(rx.track), nLaps: roomState.laps || 2, rank, racers: st.length, total, gap,
      laps: rx.laps.slice(), bestLap, bi, newBest: bestLap > 0 && (!rx.priorBestLap || bestLap < rx.priorBestLap), medal: rank <= 3 ? 4 - rank : 0,
    }
    rx.resultsAt = performance.now() + 1600
  }

  // ── 彈窗 ──
  function rxCloseModal() { rx.modal = ''; if (rx.ui) rx.ui.modal.className = 'rx-modal' }
  function rxMedalHtml(m, none) { return '<div class="rx-medal m' + m + '">' + (m ? RX_MEDAL_NAME[m] : none || '完賽') + '</div>' }
  function rxBtnHtml(act, label, key, pri) { return '<button class="rx-btn' + (pri ? ' pri' : '') + '" data-rx="' + act + '">' + label + (key ? '<small>' + key + '</small>' : '') + '</button>' }
  function rxShowResults() {
    const R = rx.results
    if (!R) return
    rx.modal = 'results'
    let h = '<div class="rx-card">'
    if (R.kind === 'chal') {
      const d = R.def, nx = RX_CHALLENGES[(RX_CHALLENGES.indexOf(d) + 1) % RX_CHALLENGES.length]
      h += '<div class="rx-eye">駕照挑戰<span>' + esc(rxTrackName(d.track)) + '</span></div>'
      h += '<div class="rx-hero">' + rxMedalHtml(R.medal, R.ok ? '' : '失敗') + '<div><div style="font-weight:800;color:#fff;font-size:16px">' + esc(d.name) + '</div>'
      h += R.ok ? '<div class="rx-big">' + rxFmt(R.ms) + '</div>' : '<div class="rx-big bad">失敗：' + esc(R.reason) + '</div>'
      h += '</div></div><div class="rx-tiers">'
      for (let i = 0; i < 3; i++) h += '<div class="' + (R.ok && R.medal === 3 - i ? 'hit' : '') + '"><i>' + ['金', '銀', '銅'][i] + '</i>' + rxFmt(d.medals[i]) + '</div>'
      h += '</div><div class="rx-stats"><div><i>個人最佳</i><b>' + (R.bestMs ? rxFmt(R.bestMs) : '--') + '</b>' + (R.isBest ? '<em>新紀錄</em>' : '') + '</div>'
      h += '<div><i>最佳獎牌</i><b>' + (R.bestMs ? RX_MEDAL_NAME[rxMedalOf(d, R.bestMs)] : '--') + '</b></div><div><i>規則</i><b style="font-size:11px">' + esc(rxRule(d)) + '</b></div></div>'
      h += '<div class="rx-tip">' + esc(d.tip) + '</div><div class="rx-btns">' + rxBtnHtml('retry', '重試', 'R', true)
      if (rx.recN > 1) h += rxBtnHtml('replay', '重播', 'V')
      h += rxBtnHtml('next', '下一個：' + esc(nx.name), 'N') + rxBtnHtml('menu', '挑戰選單', 'Esc') + '</div>'
    } else {
      h += '<div class="rx-eye">Race Result<span>' + esc(R.track) + '・' + R.nLaps + ' 圈</span></div>'
      h += '<div class="rx-hero"><div class="rx-pos">P' + R.rank + '<small>/' + R.racers + '</small></div>' + rxMedalHtml(R.medal) + '<div class="rx-big">' + rxFmt(R.total) + '</div></div>'
      h += '<div class="rx-stats"><div><i>最佳單圈</i><b>' + (R.bestLap ? rxFmt(R.bestLap) : '--') + '</b>' + (R.newBest ? '<em>新紀錄</em>' : '') + '</div>'
      h += '<div><i>差距</i><b style="font-size:12px">' + esc(R.gap || '--') + '</b></div><div><i>完成圈數</i><b>' + R.laps.length + '/' + R.nLaps + '</b></div></div>'
      h += '<table class="rx-tbl"><tr><th>單圈</th><th>S1</th><th>S2</th><th>S3</th><th>時間</th></tr>'
      R.laps.forEach((l, i) => {
        h += '<tr><td>L' + (i + 1) + '</td>'
        for (let k = 0; k < 3; k++) h += '<td>' + rxSecFmt(l.s[k]) + '</td>'
        h += '<td class="' + (i === R.bi ? 'p' : '') + '">' + rxFmt(l.t) + '</td></tr>'
      })
      h += '</table><div class="rx-btns">' + rxBtnHtml('retry', '重新挑戰', 'R', true)
      if (rx.recN > 1) h += rxBtnHtml('replay', '重播', 'V')
      h += rxBtnHtml('next', '下一場：' + esc(rxTrackName(rxNextTrack())), 'N') + rxBtnHtml('menu', '回大廳', 'Esc') + '</div>'
    }
    rx.ui.modal.innerHTML = h + '</div>'
    rx.ui.modal.className = 'rx-modal show'
    rxPrepAsync()
  }
  function rxNextTrack() {
    const v = ['macau', 'sunset', 'tokyo', 'alpine'], cur = venueOf(rx.track)
    return v[(v.indexOf(cur) + 1) % 4] + (/_pro$/.test(rx.track) ? '_pro' : '')
  }
  function rxOpenMenu() {
    if (roomState && (roomState.status === 'countdown' || (roomState.status === 'racing' && !rx.chal && !rx.pendingChal))) return
    rx.modal = 'menu'
    let h = '<div class="rx-card"><div class="rx-eye">駕照挑戰<span>短測驗・即時重試・幽靈車</span></div><div class="rx-grid">'
    for (const d of RX_CHALLENGES) {
      const b = rxChalStore[d.id]
      h += '<button class="rx-ch" data-rx-chal="' + d.id + '"><b>' + esc(d.name) + '</b><span>' + esc(rxTrackName(d.track)) + '・' + esc(rxRule(d)) + '</span><span class="tm">金 ' + rxSecFmt(d.medals[0]) + '　銀 ' + rxSecFmt(d.medals[1]) + '　銅 ' + rxSecFmt(d.medals[2]) + ' 秒</span><em>' + (b ? '最佳 ' + RX_MEDAL_NAME[rxMedalOf(d, b.ms)] + '　' + rxFmt(b.ms) : '尚未挑戰') + '</em></button>'
    }
    h += '</div><div class="rx-btns" style="margin-top:12px">' + rxBtnHtml('close', '關閉', 'Esc') + '</div></div>'
    rx.ui.modal.innerHTML = h
    rx.ui.modal.className = 'rx-modal show'
  }
  function rxExitToLobby() {
    rx.lock = false; rx.chal = null; rx.pendingChal = null; rx.results = null
    rxCloseModal()
    resetSoloLobby()
  }
  function rxAct(a) {
    if (a === 'retry') {
      if (rx.chal) rxChalStart(rx.chal.def.id, true)
      else if (rx.results && rx.results.kind === 'race') { rxCloseModal(); rx.results = null; startSoloRace() }
    } else if (a === 'next') {
      if (rx.chal) rxChalStart(RX_CHALLENGES[(RX_CHALLENGES.indexOf(rx.chal.def) + 1) % RX_CHALLENGES.length].id)
      else if (rx.results && rx.results.kind === 'race') { const t = rxNextTrack(); rxCloseModal(); rx.results = null; configSoloRoom({ trackId: t }); startSoloRace() }
    } else if (a === 'menu') {
      if (rx.chal || rx.modal === 'results') { if (rx.chal) { rx.results = null; rxOpenMenu() } else rxExitToLobby() } else rxOpenMenu()
    } else if (a === 'close') {
      rxCloseModal()
      if (!rx.chal && !rx.pendingChal) rx.lock = false
    } else if (a === 'replay' && typeof rxReplayStart === 'function') rxReplayStart()
  }
  function rxClick(e) {
    const b = e.target.closest('[data-rx],[data-rx-chal]')
    if (!b) return
    e.stopPropagation()
    if (b.dataset.rxChal) rxChalStart(b.dataset.rxChal)
    else rxAct(b.dataset.rx)
  }
  document.addEventListener('keydown', (e) => {
    if (!isTabActive() || e.repeat) return
    const tag = e.target && e.target.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
    const k = e.key.toLowerCase()
    const active = rx.modal || rx.chal || rx.pendingChal || (rx.results && roomState && roomState.status === 'finished')
    if (rx.replayOn && rx.replayOn()) {
      if (k === 'escape' || k === ' ' || k === 'enter') { rxReplayStop(true); e.preventDefault(); e.stopImmediatePropagation() }
      else if (k === 'r') { rxReplayStop(false); rxAct('retry'); e.preventDefault(); e.stopImmediatePropagation() }
      return
    }
    if (!active) return
    let a = ''
    if (k === 'r') a = rx.modal === 'menu' ? '' : 'retry'
    else if (k === 'n' && rx.modal === 'results') a = 'next'
    else if (k === 'v' && rx.modal === 'results') a = 'replay'
    else if (k === 'escape') a = rx.modal === 'menu' ? 'close' : rx.chal && !rx.modal ? 'menu' : rx.modal === 'results' && rx.results && rx.results.kind === 'race' ? 'menu' : 'menu'
    if (!a) return
    if (a === 'retry' && !rx.chal && !rx.results) return
    e.preventDefault(); e.stopImmediatePropagation()
    rxAct(a)
  }, true)

  // ── HUD（hook：updateHudOverlay 結尾）與渲染掛鉤 ──
  function rxHud() {
    const ui = rx.ui, now = performance.now()
    if (!ui || !roomState) return
    const st = roomState.status
    const chalOn = Boolean(rx.chal || rx.pendingChal)
    if (chalOn && st === 'lobby') { rx.chal = null; rx.pendingChal = null; rx.lock = false }
    if (rxChalPoseLater && activeTrack && activeTrack.id === rxChalPoseLater.track) { rxChalPose(rxChalPoseLater); rxChalPoseLater = null }
    const mode = rx.chal || rx.pendingChal ? 'c' : ''
    if (mode !== rx.mode) {
      rx.mode = mode
      ui.bar.classList.toggle('on', mode === 'c')
    }
    ui.chip.classList.toggle('on', st === 'lobby' && !rx.modal && !mode)
    rx.setFit(isTabActive() && (st === 'racing' || st === 'countdown' || Boolean(rx.modal) || Boolean(rx.results) || Boolean(mode) || (rx.replayOn && rx.replayOn())))
    if (rx.flashUntil && now > rx.flashUntil) { rx.flashUntil = 0; ui.flash.classList.remove('on') }
    if (rx.cellHold && now > rx.cellHold) { rx.cellHold = 0; for (let i = 0; i < 3; i++) { rx.cellCls[i] = ''; rx.cellTxt[i] = '--' } rx.cellDirty = true }
    if (rx.cellDirty) {
      rx.cellDirty = false
      for (let i = 0; i < 3; i++) { const c = ui.cells[i]; c.className = rx.cellCls[i]; c.lastChild.textContent = rx.cellTxt[i] }
    }
    if (rx.results && !rx.modal && now >= rx.resultsAt && !(rx.replayOn && rx.replayOn())) rxShowResults()
    if (st !== 'racing' || rx.finDone || rx.round !== roomState.round) {
      if (ui.delta.style.display !== 'none' && (rx.finDone || st !== 'racing')) ui.delta.style.display = 'none'
    }
    const c = rx.chal
    if (st === 'racing' && !rx.finDone && rx.round === roomState.round && rx.ghostSamples && (!c || c.phase === 'run')) {
      const L = activeTrack.trackLength
      const zIn = c ? local.totalZ : local.totalZ - rx.lapIdx * L
      const gt = rxGhostTimeAt(rx.ghostSamples, zIn)
      if (gt >= 0) {
        const d = Math.round((rx.simMs - (c ? 0 : rx.lapStart) - gt) / 10)
        if (ui.delta.style.display === 'none') ui.delta.style.display = ''
        const txt = rxSigned(d * 10)
        if (txt !== rx.dTxt) { rx.dTxt = txt; ui.dB.textContent = txt; ui.delta.className = 'rx-delta ' + (d <= 0 ? 'g' : 'r') }
      }
    }
    if (c) {
      const d = c.def
      $('rh-lap').textContent = d.name
      $('rh-sec').textContent = Math.max(0, Math.min(100, Math.round(((local.totalZ - c.z0) / (c.z1 - c.z0)) * 100))) + '%'
      $('rh-time').textContent = rxFmt(c.phase === 'done' || c.phase === 'fail' ? local.finishMs : c.phase === 'run' ? rx.simMs : 0)
      const b = rxChalStore[d.id]
      $('rh-best').textContent = b ? '最佳 ' + rxFmt(b.ms) : '最佳 --:--'
      const nm = c.phase !== 'run' ? 0 : rx.simMs <= d.medals[0] ? 3 : rx.simMs <= d.medals[1] ? 2 : rx.simMs <= d.medals[2] ? 1 : 0
      $('rh-pos').textContent = c.phase === 'wait' || c.phase === 'lead' ? '' : nm ? '目標 ' + RX_MEDAL_NAME[nm] : '已超時'
      const cdTxt = c.phase === 'wait' ? String(Math.max(1, Math.min(3, Math.ceil(c.cd)))) : now < (c.goUntil || 0) ? 'GO' : ''
      if (cdTxt) {
        centerOverlay.classList.remove('hidden')
        if (cdTxt !== rx.cdTxt) { centerTitle.innerHTML = '<span class="rh-cd-num" style="color:' + (cdTxt === 'GO' || cdTxt === '1' ? '#22c55e' : '#facc15') + '">' + cdTxt + '</span>'; centerSub.textContent = cdTxt === 'GO' || window.innerWidth <= 520 ? '' : '時鐘將在過起點線時開始' }
      } else centerOverlay.classList.add('hidden')
      rx.cdTxt = cdTxt
      ui.bar.classList.toggle('wait', c.phase === 'wait')
      stage.classList.toggle('rx-waiting', now < (c.briefUntil || 0))
      const br = ui.brief
      const on = now < (c.briefUntil || 0)
      if (on !== br.classList.contains('on')) {
        br.classList.toggle('on', on)
        if (on) br.innerHTML = '<b>' + esc(d.name) + '</b>' + esc(rxRule(d)) + '<div class="tm">金 ' + rxFmt(d.medals[0]) + '　銀 ' + rxFmt(d.medals[1]) + '　銅 ' + rxFmt(d.medals[2]) + (b ? '　最佳 ' + rxFmt(b.ms) : '') + '</div><i>' + esc(d.tip) + '</i>'
      }
    } else if (ui.brief.classList.contains('on')) { ui.brief.classList.remove('on'); stage.classList.remove('rx-waiting') }
  }
  function rxRenderHook(dt) {
    if (rp.on && ghostMesh) ghostMesh.root.visible = false
    const c = rx.chal
    if (!c || !ghostMesh) return
    const show = ghostEnabled && c.phase === 'run' && rx.ghostSamples
    if (show) placeGhost(rx.ghostSamples, rx.simMs, dt)
    else ghostMesh.root.visible = false
  }
  const rxEntry = $('rx-chal-btn')
  if (rxEntry) rxEntry.onclick = (e) => { e.currentTarget.blur(); rxOpenMenu() }

  // 校準／除錯掛鉤（瀏覽器主控台即可用，不需 node）：
  //   __RACE_CHALLENGES__.calibrate('lisboa', 參考毫秒)  → 以參考時間設定金銀銅並存入 localStorage，回傳可貼回資料表的一行
  window.__RACE_CHALLENGES__ = {
    table: RX_CHALLENGES,
    last: () => rx.lastChal,
    phase: () => (rx.chal ? rx.chal.phase : ''),
    start: (id) => rxChalStart(id),
    setTimes(id, g, s, b) {
      const d = rxDef(id)
      if (!d) return null
      d.medals = [g, s, b]
      const o = rxLoad(RX_TIMES_KEY); o[id] = d.medals.slice(); rxSave(RX_TIMES_KEY, o)
      return id + ': medals: [' + d.medals.join(', ') + ']'
    },
    calibrate(id, refMs, mulG = 1.06, mulS = 1.15, mulB = 1.3) {
      return this.setTimes(id, Math.round(refMs * mulG), Math.round(refMs * mulS), Math.round(refMs * mulB))
    },
    reset() { try { localStorage.removeItem(RX_TIMES_KEY); localStorage.removeItem(RX_CHAL_KEY) } catch (e) {} },
  }

  // ═══════════════════════════════════════════════════════════════════
  // RX 區塊 B：賽後 TV 轉播式重播（20 Hz 緊湊紀錄＋賽道旁機位，已用射線檢查）
  // 掛鉤：rxReplayStep（updatePhysics 開頭）、rxRenderHook（renderFrame 鏡頭之後）、rxReplayBrake（煞車燈）
  // ═══════════════════════════════════════════════════════════════════
  const RX_HZ = 20, RX_MAXF = 8400, RX_STRIDE = 54
  let rxRec = null
  let rxReplayBrake = false
  rx.recN = 0
  rx.recAcc = 0
  rx.recCars = 1
  const rp = { on: false, t: 0, shots: [], st: [], si: -1, cut: true, camSaved: 0, report: null, endU: 0, fov: 50, ui: null, label: '' }
  rx.replayOn = () => rp.on

  function rxRecInit() {
    if (!rxRec) rxRec = new Float32Array(RX_MAXF * RX_STRIDE)
    rx.recN = 0
    rx.recAcc = 1 / RX_HZ
    rx.recCars = Math.min(6, 1 + aiCars.length)
  }
  function rxRecStep(dt) {
    rx.recAcc += dt
    if (rx.recAcc < 1 / RX_HZ - 1e-6) return
    rx.recAcc -= 1 / RX_HZ
    rxRecord()
  }
  function rxRecord() {
    if (!rxRec || rx.recN >= RX_MAXF) return
    const a = rxRec, o = rx.recN * RX_STRIDE
    a[o] = local.totalZ; a[o + 1] = local.x; a[o + 2] = local.psi; a[o + 3] = local.speed; a[o + 4] = local.steer
    a[o + 5] = (local.brakePedal > 0.4 ? 1 : 0) + (local.nitroActive ? 2 : 0)
    a[o + 6] = local.roll; a[o + 7] = local.pitch; a[o + 8] = local.heave || 0
    for (let i = 0; i < rx.recCars - 1; i++) {
      const c = aiCars[i], p = o + 9 + i * 9
      if (!c) break
      a[p] = c.totalZ; a[p + 1] = c.x; a[p + 2] = c.psi || 0; a[p + 3] = c.speed || 0; a[p + 4] = c.steer || 0
      a[p + 5] = (c.braking ? 1 : 0) + (c.nitro ? 2 : 0)
      a[p + 6] = c.roll || 0; a[p + 7] = c.pitch || 0
    }
    rx.recN++
  }
  function rxApplyCar(c, o0, o1, a, me) {
    const A = rxRec
    const z = A[o0] + (A[o1] - A[o0]) * a
    c.totalZ = c.prevZ = z
    c.x = c.prevX = A[o0 + 1] + (A[o1 + 1] - A[o0 + 1]) * a
    c.psi = c.prevPsi = A[o0 + 2] + (A[o1 + 2] - A[o0 + 2]) * a
    c.speed = A[o0 + 3] + (A[o1 + 3] - A[o0 + 3]) * a
    c.steer = A[o0 + 4] + (A[o1 + 4] - A[o0 + 4]) * a
    c.roll = c.prevRoll = A[o0 + 6] + (A[o1 + 6] - A[o0 + 6]) * a
    c.pitch = c.prevPitch = A[o0 + 7] + (A[o1 + 7] - A[o0 + 7]) * a
    const fl = A[o0 + 5]
    if (me) { local.nitroActive = (fl & 2) !== 0; rxReplayBrake = (fl & 1) !== 0; local.physAlpha = 1; local.skidding = false; local.heave = A[o0 + 8] + (A[o1 + 8] - A[o0 + 8]) * a }
    else { c.braking = (fl & 1) !== 0; c.nitro = (fl & 2) !== 0 }
  }
  // hook：updatePhysics 開頭；回傳 true 代表本幀由重播接管
  function rxReplayStep(dt) {
    if (!rp.on) return false
    rp.t += dt * 1000
    const last = (rx.recN - 1) * (1000 / RX_HZ)
    if (rp.t > last + 1400) { rxReplayStop(true); return false }
    const f = Math.min(rp.t, last) / (1000 / RX_HZ)
    const i0 = Math.max(0, Math.min(rx.recN - 2, Math.floor(f))), a = Math.min(1, f - i0)
    rxApplyCar(local, i0 * RX_STRIDE, (i0 + 1) * RX_STRIDE, a, true)
    for (let i = 0; i < rx.recCars - 1 && i < aiCars.length; i++) rxApplyCar(aiCars[i], i0 * RX_STRIDE + 9 + i * 9, (i0 + 1) * RX_STRIDE + 9 + i * 9, a, false)
    rxReplayAudio(i0 * RX_STRIDE, (i0 + 1) * RX_STRIDE)
    return true
  }
  // 以重播狀態驅動音訊 v2（引擎轉速、對手、風噪、路緣等全部走既有 raFrame）
  const RX_GEAR_B = [0, 58, 98, 140, 182, 222, 262]
  function rxReplayAudio(o0, o1) {
    const kmh = Math.round((local.speed / MAX_SPEED) * 248)
    let g = 1
    for (let i = 1; i <= 6; i++) if (kmh >= RX_GEAR_B[i - 1]) g = i
    const ratio = Math.min(1, Math.max(0.24, (kmh - RX_GEAR_B[g - 1]) / Math.max(1, RX_GEAR_B[g] - RX_GEAR_B[g - 1])))
    local.gear = g
    local.rpm = Math.round(3200 + ratio * 5250)
    local.throttlePedal = rxReplayBrake ? 0 : rxRec[o1 + 3] - rxRec[o0 + 3] >= -2 ? 1 : 0.2
    local.brakePedal = rxReplayBrake ? 1 : 0
    local.latG = local.steer * Math.min(1, local.speed / MAX_SPEED) * 1.4
    const st = roomState.status, fin = local.finished
    roomState.status = 'racing'
    local.finished = false
    updateEngineAudio(ratio, local.nitroActive, true, Math.min(1.3, local.speed / MAX_SPEED))
    roomState.status = st
    local.finished = fin
  }

  // ── 射線檢查：機位不得在地下、牆後或物件內 ──
  const rxRay = new THREE.Raycaster()
  const rxO = new THREE.Vector3(), rxD = new THREE.Vector3(), rxHits = []
  function rxRayHit(ox, oy, oz, dx, dy, dz, len) {
    rxRay.set(rxO.set(ox, oy, oz), rxD.set(dx, dy, dz))
    rxRay.near = 0; rxRay.far = len
    rxHits.length = 0
    // 只測與線段外接球相交的網格（InstancedMesh 以分塊球體粗篩），其餘走 Three 內建 raycast
    const cx = ox + dx * len * 0.5, cy = oy + dy * len * 0.5, cz = oz + dz * len * 0.5, hl = len * 0.5
    for (let i = 0; i < rxMeshes.length; i++) {
      const m = rxMeshes[i], ddx = m.cx - cx, ddy = m.cy - cy, ddz = m.cz - cz, rr = m.r + hl
      if (ddx * ddx + ddy * ddy + ddz * ddz > rr * rr) continue
      m.o.raycast(rxRay, rxHits)
    }
    rxHits.sort((a, b) => a.distance - b.distance)
    for (let i = 0; i < rxHits.length; i++) {
      const o = rxHits[i].object, m = o.material
      if (o.isPoints || o.isLine || o.isSprite || o.visible === false) continue
      if (m && !Array.isArray(m) && m.transparent && m.depthWrite === false) continue
      return rxHits[i].distance
    }
    return -1
  }
  let rxMeshes = []
  const rxSph = new THREE.Sphere()
  function rxCollectMeshes() {
    rxMeshes = []
    trackGroup.updateMatrixWorld(true)
    trackGroup.traverse((o) => {
      if (!o.isMesh || !o.geometry) return
      if (o.isInstancedMesh) { if (!o.boundingSphere) o.computeBoundingSphere() } else if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere()
      rxSph.copy(o.isInstancedMesh ? o.boundingSphere : o.geometry.boundingSphere).applyMatrix4(o.matrixWorld)
      rxMeshes.push({ o, cx: rxSph.center.x, cy: rxSph.center.y, cz: rxSph.center.z, r: rxSph.radius })
    })
  }
  const rxTP = new THREE.Vector3(), rxTT = new THREE.Vector3(), rxTR = new THREE.Vector3()
  function rxTrackAt(u, lat, h, pos, tan, rgt) {
    const s = activeTrack.sampleTrack(u)
    if (tan) tan.copy(s.tan)
    if (rgt) rgt.copy(s.right)
    pos.set(s.pos.x + s.right.x * lat, s.pos.y + h, s.pos.z + s.right.z * lat)
    return pos
  }
  const RX_VAR = [
    [[4.6, 2.6], [3.2, 3.3], [6.5, 4.4], [8.5, 5.5]], // 0 路邊立桿：護欄外側距離, 高度
    [[-0.8, 0.42], [-1.1, 0.5], [-1.4, 0.6]], // 1 低位路緣：護欄內側
    [[9, 12], [6, 16], [12, 20]], // 2 高位俯瞰
  ]
  function* rxCamValid(st, x, y, z, kind) {
    const WL = activeTrack.worldLength
    yield
    // 1) 地面：下方 0.25 m 內不得有面，且上方不得被地面蓋住
    const d1 = rxRayHit(x, y + 0.6, z, 0, -1, 0, 30)
    if (d1 < 0.6 + 0.25) return false
    yield
    if (kind !== 1) { const d2 = rxRayHit(x, y + 40, z, 0, -1, 0, 80); if (d2 >= 0 && y + 40 - d2 > y - 0.1) return false }
    // 2) 物件內：四向近距探針由外朝機位打
    const pl = kind === 1 ? 0.45 : 1.2
    for (let k = 0; k < 4; k++) {
      const dx = k === 0 ? 1 : k === 1 ? -1 : 0, dz = k === 2 ? 1 : k === 3 ? -1 : 0
      if (rxRayHit(x + dx * pl, y, z + dz * pl, -dx, 0, -dz, pl - 0.02) >= 0) return false
      yield
    }
    if (rxRayHit(x, y + pl, z, 0, -1, 0, pl - 0.02) >= 0) return false
    // 3) 視線：機位到近處被攝點不得被遮擋；遠處由逐鏡頭檢查裁掉被擋的時段
    for (const du of [-35, 0]) {
      for (const lat of [-3, 3]) {
        rxTrackAt(st.u + du / WL, lat, 0.85, rxTP)
        const dx = x - rxTP.x, dy = y - rxTP.y, dz = z - rxTP.z, len = Math.hypot(dx, dy, dz)
        if (len < 1) continue
        if (rxRayHit(rxTP.x, rxTP.y, rxTP.z, dx / len, dy / len, dz / len, len - 0.5) >= 0) return false
        yield
      }
    }
    return true
  }
  function rxOutside(u) {
    const WL = activeTrack.worldLength, a = new THREE.Vector3(), b = new THREE.Vector3(), r = new THREE.Vector3()
    rxTrackAt(u - 25 / WL, 0, 0, rxTP, a, null)
    rxTrackAt(u + 25 / WL, 0, 0, rxTP, b, r)
    return (b.x - a.x) * r.x + (b.z - a.z) * r.z > 0 ? -1 : 1
  }
  const rxStCache = {}
  function* rxBuildStations() {
    const T = activeTrack, hw = T.halfW, WL = T.worldLength
    const cached = rxStCache[T.id]
    const cand = [{ u: rp.endU + 0.004, kind: 0, side: 1, name: '終點線', keep: true }]
    if (!cached) for (const c of T.corners) {
      const o = rxOutside(c.u)
      cand.push({ u: c.u - 0.022, kind: 0, side: o, name: c.name + '・入彎' }, { u: c.u + 0.002, kind: 1, side: -o, name: c.name + '・低位' }, { u: c.u + 0.024, kind: 2, side: o, name: c.name + '・俯瞰' })
    }
    const kept = []
    const near = (a, b) => { let d = Math.abs(a - b) % 1; if (d > 0.5) d = 1 - d; return d * WL < 40 }
    for (const c of cand) if (c.keep) kept.push(c)
    for (const c of cand) if (!c.keep && !kept.some((k) => near(k.u, c.u))) kept.push(c)
    const ok = []
    let tries = 0, nCand = kept.length
    rxCollectMeshes()
    for (const c of kept) {
      c.u = ((c.u % 1) + 1) % 1
      for (const [off, h] of RX_VAR[c.kind]) {
        tries++
        const s = T.sampleTrack(c.u)
        const lat = c.side * (hw + off)
        const x = s.pos.x + s.right.x * lat, y = s.pos.y + h, z = s.pos.z + s.right.z * lat
        const good = yield* rxCamValid(c, x, y, z, c.kind)
        if (good) { c.x = x; c.y = y; c.z = z; ok.push(c); break }
      }
    }
    if (cached) { nCand += cached.n; for (const c of cached.st) if (!ok.some((k) => near(k.u, c.u))) ok.push(c) } else rxStCache[T.id] = { n: kept.length - 1, st: ok.filter((c) => !c.keep) }
    ok.sort((a, b) => a.u - b.u)
    rp.report = { candidates: nCand, valid: ok.length, variants: tries, meshes: rxMeshes.length, losCuts: 0 }
    return ok
  }
  const rxWrap = (x) => ((((x + 0.5) % 1) + 1) % 1) - 0.5
  function* rxBuildShots(st) {
    const L = activeTrack.trackLength, WL = activeTrack.worldLength, S = RX_STRIDE
    const shots = []
    let cur = { t0: 0, kind: 3, si: -1 }
    shots.push(cur)
    let fol = 4, lastSi = -1
    for (let i = 1; i < rx.recN; i++) {
      const t = (i * 1000) / RX_HZ, dur = t - cur.t0
      if (dur < 1600) continue
      const u = ((rxRec[i * S] % L) + L) % L / L
      let end = false
      if (cur.si >= 0) end = rxWrap(u - st[cur.si].u) * WL > 40 || dur > 6500
      else end = dur > 3300
      let want = -1, bd = 1e9
      if (cur.si < 0 || end) {
        for (let k = 0; k < st.length; k++) {
          if (k === lastSi && cur.si >= 0) continue
          const ahead = rxWrap(st[k].u - u) * WL
          if (ahead > 10 && ahead < 125 && ahead < bd) { bd = ahead; want = k }
        }
      }
      let next = null
      if (want >= 0 && want !== cur.si) next = { t0: t, kind: st[want].kind, si: want }
      else if (end) { fol = fol === 4 ? 3 : 4; next = { t0: t, kind: fol, si: -1 } }
      if (next) { if (cur.si >= 0) lastSi = cur.si; cur.t1 = t; cur = next; shots.push(cur) }
    }
    cur.t1 = rx.recN * (1000 / RX_HZ) + 2000
    // 逐鏡頭視線檢查：沿鏡頭時段每 0.1 秒射線檢查機位到車手，被柵欄／桿件擋住就提早切走或改追尾
    const hw = activeTrack.halfW, lastT = (rx.recN - 1) * (1000 / RX_HZ)
    for (let k = 0; k < shots.length; k++) {
      const sh = shots[k]
      if (sh.si < 0) continue
      const c = st[sh.si]
      // 找鏡頭時段內最長的一段清楚視野；頭尾被擋的部分改追尾
      let a0 = -1, b0 = -1, run = -1
      const tEnd = Math.min(sh.t1, lastT)
      for (let t = sh.t0; t <= tEnd; t += 100) {
        const i = Math.min(rx.recN - 1, Math.round(t / (1000 / RX_HZ)))
        rxTrackAt(rxRec[i * S] / L, rxRec[i * S + 1] * (hw - 1.25), 0.8, rxTP)
        const dx = rxTP.x - c.x, dy = rxTP.y - c.y, dz = rxTP.z - c.z, len = Math.hypot(dx, dy, dz)
        const hit = len > 1 && rxRayHit(c.x, c.y, c.z, dx / len, dy / len, dz / len, len - 0.6) >= 0
        yield
        if (hit) run = -1
        else { if (run < 0) run = t; if (a0 < 0 || t - run > b0 - a0) { a0 = run; b0 = t } }
      }
      const t0 = sh.t0, t1 = sh.t1
      if (a0 < 0 || b0 - a0 < 1200) { rp.report.losCuts++; sh.kind = 3; sh.si = -1; continue }
      const tail = b0 + 100 < tEnd, head = a0 > t0
      if (!tail && !head) continue
      rp.report.losCuts++
      sh.t0 = a0
      if (tail) { sh.t1 = b0; shots.splice(k + 1, 0, { t0: b0, t1, kind: 3, si: -1 }) }
      if (head) { shots.splice(k, 0, { t0, t1: a0, kind: 3, si: -1 }); k++ }
    }
    // 相鄰的追尾鏡頭併成一個，避免無意義的切換
    for (let k = shots.length - 1; k > 0; k--) if (shots[k].kind === 3 && shots[k - 1].kind === 3 && shots[k].t1 - shots[k - 1].t0 < 6000) { shots[k - 1].t1 = shots[k].t1; shots.splice(k, 1) }
    return shots
  }
  const rxLook = new THREE.Vector3(), rxCP = new THREE.Vector3()
  function rxReplayCamera(dt) {
    let idx = rp.si
    if (idx < 0 || rp.t < rp.shots[idx].t0 || (rp.shots[idx].t1 && rp.t >= rp.shots[idx].t1)) {
      idx = 0
      while (idx < rp.shots.length - 1 && rp.t >= rp.shots[idx].t1) idx++
      rp.si = idx; rp.cut = true
      const sh = rp.shots[idx]
      rp.label = (sh.kind === 3 ? '追尾' : sh.kind === 4 ? '保險桿' : rp.st[sh.si].name) + '　' + (idx + 1) + '/' + rp.shots.length
      rp.ui.lbl.textContent = rp.label
    }
    const sh = rp.shots[idx], L = activeTrack.trackLength, WL = activeTrack.worldLength, hw = activeTrack.halfW
    const car = playerCar.root.position
    const u = (((local.totalZ % L) + L) % L) / L
    let fovT = 50
    if (sh.kind <= 2) {
      const s = rp.st[sh.si]
      camera.position.set(s.x, s.y, s.z)
      rxCP.set(car.x, car.y + 0.6, car.z)
      const dist = camera.position.distanceTo(rxCP)
      fovT = Math.max(11, Math.min(sh.kind === 1 ? 46 : 40, 2 * Math.atan(3.4 / Math.max(2, dist)) * 57.3))
      if (sh.kind === 1 && dist < 1.9) { sh.kind = 3 }
    } else if (sh.kind === 3) {
      const lat = Math.max(-(hw - 1.2), Math.min(hw - 1.2, local.x * (hw - 1.25) * 0.8))
      rxTrackAt(u - 8.4 / WL, lat, 2.1, camera.position, rxTT, null)
      rxCP.set(car.x + rxTT.x * 5, car.y + 0.9, car.z + rxTT.z * 5)
      fovT = 58
    } else {
      rxTrackAt(u + 2.9 / WL, local.x * (hw - 1.25), 0.55, camera.position, rxTT, null)
      rxCP.set(camera.position.x + rxTT.x * 30, camera.position.y + 0.6, camera.position.z + rxTT.z * 30)
      fovT = 70
    }
    if (rp.cut) { rxLook.copy(rxCP); rp.fov = fovT; rp.cut = false }
    else { rxLook.lerp(rxCP, 1 - Math.exp(-dt * (sh.kind >= 3 ? 20 : 12))); rp.fov += (fovT - rp.fov) * (1 - Math.exp(-dt * 6)) }
    camera.fov = rp.fov
    camera.lookAt(rxLook)
    camera.updateProjectionMatrix()
    const sec = Math.floor(rp.t / 1000)
    if (sec !== rp.sec) { rp.sec = sec; rp.ui.time.textContent = rxFmt(rp.t).slice(0, 8) + ' / ' + rxFmt((rx.recN - 1) * 50).slice(0, 8) }
  }
  // ── 重播 UI ──
  ;(function () {
    const mk = (cls, html) => { const d = document.createElement('div'); d.className = cls; if (html) d.innerHTML = html; stage.appendChild(d); return d }
    const st = document.createElement('style')
    st.textContent = '.rx-cine .rh-tl,.rx-cine .rh-tc,.rx-cine .rh-bl,.rx-cine .rh-br{visibility:hidden}.rx-cine .rh-center{justify-content:flex-end;padding-bottom:64px;background:linear-gradient(0deg,rgba(8,12,21,.5),rgba(8,12,21,0) 32%)}.rx-dock .rh-center{opacity:0}.rx-dock .rx-modal{justify-content:flex-start;background:linear-gradient(90deg,rgba(5,8,14,.7),rgba(5,8,14,0) 64%);backdrop-filter:none}.rx-dock .rx-card{width:min(440px,47%);margin:auto 0;background:rgba(12,17,26,.82)}' +
      '.rx-lb{position:absolute;left:0;right:0;height:11%;background:#000;z-index:30;pointer-events:none;transition:transform .5s}.rx-lb.t{top:0;transform:translateY(-100%)}.rx-lb.b{bottom:0;transform:translateY(100%)}.rx-replay .rx-lb{transform:none}.rx-replay .race-hud{visibility:hidden}.rx-replay .rx-bar,.rx-replay .rx-tim.ph,.rx-replay .rx-flash{display:none!important}body.rx-replay-on .race-touch{visibility:hidden}.rx-rp{position:absolute;inset:0;z-index:31;display:none;cursor:pointer}.rx-replay .rx-rp{display:block}.rx-rp .tag{position:absolute;left:3%;top:calc(11% + 10px);font:800 12px ui-sans-serif,sans-serif;letter-spacing:.14em;color:#fff;text-shadow:0 1px 6px #000}.rx-rp .tag i{font-style:normal;color:#ef4444;margin-right:6px}.rx-rp .tm{position:absolute;left:3%;bottom:calc(11% + 10px);font:700 12px ui-monospace,Menlo,monospace;color:#e2e8f0;text-shadow:0 1px 6px #000}.rx-rp .rx-btn{position:absolute;right:3%;bottom:calc(11% + 8px)}'
    document.head.appendChild(st)
    mk('rx-lb t'); mk('rx-lb b')
    const ov = mk('rx-rp', '<div class="tag"><i>重播</i><span class="l"></span></div><div class="tm"></div><button class="rx-btn pri" data-rxrp="skip">跳過<small>Space</small></button>')
    ov.addEventListener('click', (e) => { e.stopPropagation(); rxReplayStop(true) })
    rp.ui = { lbl: ov.querySelector('.l'), time: ov.querySelector('.tm') }
  })()
  // 建機位與鏡頭表（含射線檢查，約 1 秒）：成績單出現後延遲預先建好，按「重播」時才不會卡頓
  function* rxPrepGen(key) {
    const t0 = performance.now()
    rp.endU = ((((rxRec[(rx.recN - 1) * RX_STRIDE] % activeTrack.trackLength) + activeTrack.trackLength) % activeTrack.trackLength) / activeTrack.trackLength)
    const st = yield* rxBuildStations()
    const shots = yield* rxBuildShots(st)
    rp.report.buildMs = Math.round(performance.now() - t0)
    rp.st = st; rp.shots = shots; rp.si = -1
    rp.key = key
  }
  // 按下重播時背景預建尚未完成：先用車上鏡頭開播，建好後自動換成賽道旁機位
  function rxPrepReplay() {
    if (rp.key === rx.round + ':' + rx.recN) return
    const end = rx.recN * (1000 / RX_HZ) + 2000
    const sh = []
    for (let t = 0, k = 0; t < end; t += 4000, k++) sh.push({ t0: t, t1: t + 4000, kind: k % 2 ? 4 : 3, si: -1 })
    rp.st = []; rp.shots = sh
    rxPrepAsync()
  }
  // 成績單出現後在背景分片預建（每條射線讓出一次，每片約 6 ms）
  function rxPrepAsync() {
    const key = rx.round + ':' + rx.recN
    if (rp.key === key || rx.recN < 2 || rp.gen) return
    rp.gen = rxPrepGen(key); rp.genKey = key
    const step = () => {
      if (!rp.gen || rp.genKey !== key || rx.round + ':' + rx.recN !== key) { if (rp.genKey === key) rp.gen = null; return }
      const t0 = performance.now()
      while (performance.now() - t0 < 6) { if (rp.gen.next().done) { rp.gen = null; return } }
      setTimeout(step, 8)
    }
    setTimeout(step, 200)
  }
  function rxReplayStart() {
    if (rp.on || rx.recN < 2) return
    rx.lock = true
    rxCloseModal()
    rxPrepReplay()
    rp.on = true; rp.t = 0; rp.si = -1; rp.cut = true; rp.sec = -1
    rp.camSaved = camMode; camMode = 0
    camera.layers.disable(1)
    if (racingLineMesh) racingLineMesh.visible = false
    stage.classList.add('rx-replay'); document.body.classList.add('rx-replay-on')
  }
  function rxReplayStop(toResults) {
    if (!rp.on) return
    rp.on = false
    camMode = rp.camSaved; rxReplayBrake = false
    camera.layers.enable(1)
    if (racingLineMesh) racingLineMesh.visible = showRacingLine && !cine.on
    camInit = false
    stage.classList.remove('rx-replay'); document.body.classList.remove('rx-replay-on')
    if (toResults && rx.results) rxShowResults()
  }
  window.__RACE_REPLAY__ = { state: () => rp, start: () => rxReplayStart(), stop: () => rxReplayStop(true), frames: () => rx.recN }

  // ── 主迴圈 ──
  let lastTs = performance.now()
  function loop(ts) {
    requestAnimationFrame(loop)
    const rawFrameMs = Math.max(0, ts - lastTs)
    const dt = Math.min(0.05, Math.max(0.001, rawFrameMs / 1000))
    lastTs = ts
    if (isTabActive()) {
      updatePhysics(dt)
      renderFrame(dt)
      void syncTelemetry(false)
      noteFrameForQuality(ts, rawFrameMs)
    } else {
      updateEngineAudio(0, false, false, -1)
    }
  }
  requestAnimationFrame(loop)

  // ── 鍵盤、HUD 按鈕與觸控綁定 ──
  function setKey(k, v) { keys[k] = v }
  const consoleEl = $('race-console') || stage
  document.addEventListener('keydown', (e) => {
    if (!isTabActive()) return
    const tag = e.target && e.target.tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { setKey('left', true); e.preventDefault() }
    else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { setKey('right', true); e.preventDefault() }
    else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') { setKey('up', true); e.preventDefault() }
    else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') { setKey('down', true); e.preventDefault() }
    else if (e.key === ' ' || e.key === 'Shift') { setKey('nitro', true); e.preventDefault() }
    else if (e.key === 'c' || e.key === 'C') { camMode = (camMode + 1) % 4 }
    else if (e.key === 'r' || e.key === 'R') { toggleRecording() }
  })
  document.addEventListener('keyup', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') setKey('left', false)
    else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') setKey('right', false)
    else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') setKey('up', false)
    else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') setKey('down', false)
    else if (e.key === ' ' || e.key === 'Shift') setKey('nitro', false)
  })

  const pedalResetters = []
  function bindHold(id, keyName) {
    const el = $(id)
    if (!el) return
    const pointers = new Set()
    pedalResetters.push(() => {
      pointers.clear()
      el.classList.remove('held')
    })
    const on = (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      e.preventDefault()
      try { el.setPointerCapture(e.pointerId) } catch {}
      pointers.add(e.pointerId)
      setKey(keyName, true)
      el.classList.add('held')
      if (navigator.vibrate) navigator.vibrate(8)
    }
    const off = (e) => {
      if (!pointers.has(e.pointerId)) return
      pointers.delete(e.pointerId)
      if (pointers.size > 0) return
      setKey(keyName, false)
      el.classList.remove('held')
    }
    el.addEventListener('pointerdown', on)
    el.addEventListener('pointerup', off)
    el.addEventListener('pointercancel', off)
    el.addEventListener('lostpointercapture', off)
    el.addEventListener('contextmenu', (e) => e.preventDefault())
  }
  bindHold('rc-gas', 'up')
  bindHold('rc-brake', 'down')
  bindHold('rc-nitro', 'nitro')

  // 左側類比拖曳轉向：拖得越遠轉得越多，放開自動回正
  const steerEl = $('rt-steer')
  const steerKnobEl = $('rt-steer-knob')
  let steerPid = null
  function updateTouchSteer(clientX) {
    if (!steerEl || !steerKnobEl) return
    const rect = steerEl.getBoundingClientRect()
    const cx = rect.left + rect.width / 2
    const maxR = Math.max(24, rect.width / 2 - 26)
    let dx = clientX - cx
    if (dx > maxR) dx = maxR
    if (dx < -maxR) dx = -maxR
    const norm = dx / maxR
    touchSteer = Math.abs(norm) < 0.08 ? 0 : Math.max(-1, Math.min(1, norm))
    steerKnobEl.style.transform = 'translate(' + dx.toFixed(1) + 'px,0)'
  }
  if (steerEl && steerKnobEl) {
    steerEl.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      e.preventDefault()
      if (steerPid !== null) return
      steerPid = e.pointerId
      try { steerEl.setPointerCapture(e.pointerId) } catch {}
      steerEl.classList.add('active')
      updateTouchSteer(e.clientX)
      if (navigator.vibrate) navigator.vibrate(6)
    })
    steerEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== steerPid) return
      e.preventDefault()
      updateTouchSteer(e.clientX)
    })
    const endSteer = (e) => {
      if (e.pointerId !== steerPid) return
      steerPid = null
      touchSteer = 0
      steerKnobEl.style.transform = ''
      steerEl.classList.remove('active')
    }
    steerEl.addEventListener('pointerup', endSteer)
    steerEl.addEventListener('pointercancel', endSteer)
    steerEl.addEventListener('lostpointercapture', endSteer)
    steerEl.addEventListener('contextmenu', (e) => e.preventDefault())
  }

  const resetTouchState = () => {
    keys.left = false; keys.right = false; keys.up = false; keys.down = false; keys.nitro = false
    pedalResetters.forEach((fn) => fn())
    touchSteer = 0
    steerPid = null
    if (steerKnobEl) steerKnobEl.style.transform = ''
    if (steerEl) steerEl.classList.remove('active')
    document.querySelectorAll('.rt-pedal.held').forEach((el) => el.classList.remove('held'))
  }
  window.addEventListener('blur', resetTouchState)
  document.addEventListener('visibilitychange', () => { if (document.hidden) resetTouchState() })
  consoleEl.addEventListener('contextmenu', (e) => e.preventDefault())

  $('rh-cam-btn').onclick = (e) => {
    e.currentTarget.blur()
    camMode = (camMode + 1) % 4
    const names = ['低姿追焦', '廣角追焦', 'GT3 駕駛艙', '引擎蓋視角']
    api.toast('視角：' + names[camMode])
  }
  $('rh-line-btn').onclick = (e) => {
    e.currentTarget.blur()
    showRacingLine = !showRacingLine
    if (racingLineMesh) racingLineMesh.visible = showRacingLine && !cine.on
    $('rh-line-btn').classList.toggle('on', showRacingLine)
  }
  const tryLockLandscape = () => {
    try {
      if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {})
    } catch {}
  }
  $('rh-fs-btn').onclick = (e) => {
    e.currentTarget.blur()
    if (!document.fullscreenElement) {
      document.body.classList.remove('landscape-off')
      document.body.classList.add('landscape-force')
      const req = consoleEl.requestFullscreen?.()
      if (req && req.then) req.then(tryLockLandscape).catch(() => {})
      else tryLockLandscape()
    } else {
      document.body.classList.remove('landscape-force')
      document.exitFullscreen?.().catch(() => {})
      try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock() } catch {}
    }
  }
  const recBtnEl = $('rh-rec-btn')
  if (recBtnEl) {
    recBtnEl.onclick = (e) => {
      e.currentTarget.blur()
      toggleRecording()
    }
  }

  const autoGasBtn = $('rc-autogas')
  if (autoGasBtn) {
    autoGasBtn.onclick = (e) => {
      e.currentTarget.blur()
      autoGas = !autoGas
      autoGasBtn.textContent = autoGas ? '自動油門：開' : '自動油門：關'
      autoGasBtn.classList.toggle('pri', autoGas)
    }
  }
  const qualityBtn = $('race-quality-btn')
  if (qualityBtn) {
    qualityBtn.onclick = (e) => {
      e.currentTarget.blur()
      const idx = QUALITY_LEVELS.indexOf(quality)
      applyQuality(QUALITY_LEVELS[(idx + 1) % QUALITY_LEVELS.length])
    }
  }
  const ghostBtn = $('race-ghost-btn')
  if (ghostBtn) {
    ghostBtn.onclick = (e) => {
      e.currentTarget.blur()
      ghostEnabled = !ghostEnabled
      try { localStorage.setItem(RACE_GHOST_KEY, ghostEnabled ? '1' : '0') } catch {}
      syncGhostBtn()
    }
  }

  $('race-join').onclick = async (e) => {
    e.currentTarget.blur()
    if (standaloneSolo) { api.toast('單機試玩模式已就緒，直接按開跑！'); return }
    const me = getDriver()
    const joined = Boolean(roomState && roomState.players && roomState.players[me.uid])
    const queued = Boolean(roomState && roomState.queuedPlayers && roomState.queuedPlayers[me.uid])
    const res = await api.post((joined || queued) ? 'race/leave' : 'race/join')
    if (!res || !res.ok) api.toast((res && res.error) ? res.error : '目前為單機試玩模式（未驗簽）')
  }
  $('race-start').onclick = async (e) => {
    e.currentTarget.blur()
    const wantStart = !roomState || roomState.status === 'lobby' || roomState.status === 'finished'
    if (!wantStart) return
    if (standaloneSolo) {
      startSoloRace()
      return
    }
    const res = await api.post('race/start')
    if (!res || !res.ok) startSoloRace()
  }
  stage.addEventListener('click', (e) => {
    if (e.target && e.target.closest && e.target.closest('button, a')) return
    const wantStart = !roomState || roomState.status === 'lobby' || roomState.status === 'finished'
    if (wantStart) $('race-start')?.click()
  })
  $('race-reset').onclick = async (e) => {
    e.currentTarget.blur()
    if (standaloneSolo) { resetSoloLobby(); return }
    const activeRace = roomState && (roomState.status === 'countdown' || roomState.status === 'racing')
    if (activeRace && !raceResetConfirmPending) {
      raceResetConfirmPending = true
      const resetBtn = $('race-reset')
      if (resetBtn) resetBtn.textContent = '⚠️ 再點一次結束本局'
      clearTimeout(raceResetConfirmTimer)
      raceResetConfirmTimer = setTimeout(() => {
        raceResetConfirmPending = false
        if (resetBtn) {
          const stillActive = roomState && (roomState.status === 'countdown' || roomState.status === 'racing')
          resetBtn.textContent = stillActive ? '結束本局' : '回大廳'
        }
      }, 3000)
      return
    }
    clearTimeout(raceResetConfirmTimer)
    raceResetConfirmPending = false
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
      const hard = /_pro$/.test((roomState && roomState.trackId) || '')
      const tid = b.dataset.rtrack + (hard ? '_pro' : '')
      if (standaloneSolo) { configSoloRoom({ trackId: tid }); return }
      const res = await api.post('race/config', { trackId: tid })
      if (!res || !res.ok) configSoloRoom({ trackId: tid })
    }
  })
  document.querySelectorAll('[data-rdiff]').forEach((b) => {
    b.onclick = async (e) => {
      e.currentTarget.blur()
      const venue = venueOf((roomState && roomState.trackId) || currentTrackId)
      const tid = venue + (b.dataset.rdiff === 'hard' ? '_pro' : '')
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
  ensureGhostMesh() // 先建好，讓首次背景編譯一併涵蓋幽靈車材質

  window.__RACE_ON_STATE__ = (st) => {
    if (st && st.race && !rxLocked()) {
      standaloneSolo = false
      applyRoomState(st.race, st.serverNow)
    }
  }
  if (api.onWsMessage) {
    api.onWsMessage((msg) => {
      if (msg && (msg.type === 'race' || msg.type === 'hello' || msg.type === 'state') && msg.race && !rxLocked()) {
        standaloneSolo = false
        applyRoomState(msg.race, msg.serverNow)
      }
    })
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
