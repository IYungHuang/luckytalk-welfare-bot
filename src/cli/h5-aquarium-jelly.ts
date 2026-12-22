// 水母缸的水體光學、群體分層與長觸手水母（海刺水母型）的物理模擬；由 h5-aquarium-hall.ts 使用
// 硬性規範：String.raw 內不可有反引號、錢號加大括號或 TypeScript 語法。

export const AQUARIUM_JELLY_JS = String.raw`
  // ── 水體：視線在水中的實際路徑長決定吸收，紅光先消失，遠處褪成該高度的水色 ──
  const JELLY_WATER_GLSL = [
    'vec3 jwColor(float h, float dm) {',
    '  h = clamp(h, 0.0, 1.0);',
    '  vec3 deepBot = mix(vec3(0.002, 0.012, 0.055), vec3(0.004, 0.026, 0.088), dm);',
    '  vec3 midBlue = mix(vec3(0.005, 0.048, 0.165), vec3(0.010, 0.082, 0.215), dm);',
    '  vec3 topCyan = mix(vec3(0.018, 0.155, 0.340), vec3(0.034, 0.220, 0.410), dm);',
    '  return mix(mix(deepBot, midBlue, smoothstep(0.0, 0.56, h)), topCyan, pow(h, 1.55));',
    '}',
    '// 只算穿出玻璃圓柱之後的距離。大廳鏡頭拉遠時半徑會超過玻璃（人在對側），所以一律取較遠的交點',
    'float jwPath(vec3 cam, vec3 p, float rGlass) {',
    '  vec3 d = p - cam;',
    '  float a = max(1e-5, dot(d.xz, d.xz)), b = dot(cam.xz, d.xz), c = dot(cam.xz, cam.xz) - rGlass * rGlass;',
    '  float q = b * b - a * c, t = q > 0.0 ? (-b + sqrt(q)) / a : 0.0;',
    '  float len = clamp(length(d) * (1.0 - clamp(t, 0.0, 1.0)), 0.0, 60.0);',
    '  // 斜看時光程會拉得很長，柔性收斂在 7 公尺內，遠處仍留一點本色',
    '  return 7.0 * (1.0 - exp(-len / 7.0));',
    '}',
    'vec3 jwAbsorb(vec3 col, float path, float h, float dm) {',
    '  vec3 T = exp(-vec3(0.30, 0.175, 0.150) * path);',
    '  return col * T + jwColor(h, dm) * (1.0 - T);',
    '}',
  ].join('\n')

  // 遠處水母用的減面：同一小格（且貼圖座標相近）的頂點併成一個
  function decimateJellyGeo(THREE, geo, cells) {
    const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv
    geo.computeBoundingBox()
    const bb = geo.boundingBox, size = Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z) / cells
    const map = new Map(), remap = new Uint32Array(p.count), acc = []
    for (let i = 0; i < p.count; i++) {
      const key = Math.floor((p.getX(i) - bb.min.x) / size) + '_' + Math.floor((p.getY(i) - bb.min.y) / size) + '_' + Math.floor((p.getZ(i) - bb.min.z) / size) +
        (uv ? '_' + Math.floor(uv.getX(i) * 6) + '_' + Math.floor(uv.getY(i) * 6) : '')
      let k = map.get(key)
      if (k === undefined) { k = acc.length; map.set(key, k); acc.push([0, 0, 0, 0, 0, 0, 0, 0, 0]) }
      remap[i] = k
      const a = acc[k]
      a[0] += p.getX(i); a[1] += p.getY(i); a[2] += p.getZ(i)
      if (n) { a[3] += n.getX(i); a[4] += n.getY(i); a[5] += n.getZ(i) }
      if (uv) { a[6] += uv.getX(i); a[7] += uv.getY(i) }
      a[8]++
    }
    const P = new Float32Array(acc.length * 3), N = new Float32Array(acc.length * 3), U = new Float32Array(acc.length * 2)
    acc.forEach((a, k) => {
      const l = Math.hypot(a[3], a[4], a[5]) || 1
      for (let c = 0; c < 3; c++) { P[k * 3 + c] = a[c] / a[8]; N[k * 3 + c] = a[3 + c] / l }
      U[k * 2] = a[6] / a[8]; U[k * 2 + 1] = a[7] / a[8]
    })
    const src = geo.getIndex(), cnt = src ? src.count : p.count, idx = []
    for (let i = 0; i < cnt; i += 3) {
      const a = remap[src ? src.getX(i) : i], b = remap[src ? src.getX(i + 1) : i + 1], c = remap[src ? src.getX(i + 2) : i + 2]
      if (a !== b && b !== c && a !== c) idx.push(a, b, c)
    }
    const out = new THREE.BufferGeometry()
    out.setAttribute('position', new THREE.BufferAttribute(P, 3))
    out.setAttribute('normal', new THREE.BufferAttribute(N, 3))
    if (uv) out.setAttribute('uv', new THREE.BufferAttribute(U, 2))
    out.setIndex(idx)
    return out
  }

  // ── 長觸手水母的動力學（純數值，不碰繪圖）──
  // cfg: { x, y, z, R, seed, bounds: { rMin, rMax, yMin, yMax, thMin, thMax } }
  function createJellySim(cfg) {
    const R = cfg.R, B = cfg.bounds, H = R * 0.78
    const rnd = (k) => { const v = Math.sin(cfg.seed * 91.7 + k * 47.3) * 43758.5453; return v - Math.floor(v) }
    const chains = []
    const add = (kind, count, nodes, len, rootT) => {
      for (let i = 0; i < count; i++) {
        const phi = ((i + (kind === 'arm' ? 0.5 : 0.25 + 0.5 * rnd(i + 60))) / count) * Math.PI * 2
        const L = len * (kind === 'arm' ? 0.88 + 0.24 * rnd(i + 5) : 0.76 + 0.24 * rnd(i + 11))
        chains.push({ kind, phi, rootT, n: nodes, seg: L / (nodes - 1), seed: rnd(i + 31) * 6.283, p: new Float32Array(nodes * 3), q: new Float32Array(nodes * 3) })
      }
    }
    add('tentacle', 24, 28, 4.5, 0.97)
    add('arm', 4, 18, 2.7, 0.16)
    const s = {
      R, H, chains, bell: 0, lag: 0, rate: 0, phase: rnd(1), rest: 0, time: rnd(2) * 50,
      pos: [cfg.x, cfg.y, cfg.z], vel: [0, 0, 0], ax: [0, 1, 0],
    }
    // 傘面（局部座標）：t = 0 傘頂、1 傘緣；收縮由傘頂傳到傘緣，必須與 JELLY_BELL_GLSL 相同
    s.bellPoint = (t, phi, out) => {
      const k = s.bell + (s.lag - s.bell) * t, a = t * 1.60
      const r = R * Math.pow(Math.sin(a), 0.92) * (1 - 0.36 * k * t * Math.sqrt(t))
      out[0] = Math.cos(phi) * r
      out[1] = H * Math.cos(a) * (1 + 0.16 * k) - R * 0.16 * k * t * t
      out[2] = Math.sin(phi) * r
      return out
    }
    const tmp = [0, 0, 0], bx = [1, 0, 0], bz = [0, 0, 1], U = [0, 0, 0]
    function basis() {
      const a = s.ax, l = Math.hypot(a[1], a[0]) || 1
      bx[0] = a[1] / l; bx[1] = -a[0] / l; bx[2] = 0
      bz[0] = bx[1] * a[2] - bx[2] * a[1]; bz[1] = bx[2] * a[0] - bx[0] * a[2]; bz[2] = bx[0] * a[1] - bx[1] * a[0]
      s.bx = bx; s.bz = bz
    }
    function rootOf(c, out) {
      if (c.kind === 'arm') {
        // 口腕從傘下中央的口柄長出
        tmp[0] = Math.cos(c.phi) * R * 0.13; tmp[1] = H * (0.42 + 0.10 * s.bell); tmp[2] = Math.sin(c.phi) * R * 0.13
      } else s.bellPoint(c.rootT, c.phi, tmp)
      for (let k = 0; k < 3; k++) out[k] = s.pos[k] + bx[k] * tmp[0] + s.ax[k] * tmp[1] + bz[k] * tmp[2]
      return out
    }
    // 水流：緩慢環流＋收縮時傘下往下噴的水柱＋舒張時傘緣外側往上捲回的渦流
    function flow(x, y, z) {
      const t = s.time
      U[0] = 0.050 * Math.sin(t * 0.21 + y * 0.85 + cfg.seed) + 0.024 * Math.sin(t * 0.53 - y * 1.7 + z * 0.9)
      U[1] = 0.012 * Math.sin(t * 0.17 + x * 0.8)
      U[2] = 0.036 * Math.cos(t * 0.18 + y * 0.70 + cfg.seed * 1.7) + 0.020 * Math.sin(t * 0.47 + y * 1.5 + x)
      const dx = x - s.pos[0], dy = y - s.pos[1], dz = z - s.pos[2]
      const al = dx * s.ax[0] + dy * s.ax[1] + dz * s.ax[2], r2 = Math.max(0, dx * dx + dy * dy + dz * dz - al * al)
      const below = Math.exp(-Math.max(0, -al) / (R * 2.6)), core = Math.exp(-r2 / (R * R * 0.62))
      const jet = s.rate > 0 ? -0.62 * s.rate * core * below : 0.0
      const curl = s.rate < 0 ? -0.40 * s.rate * Math.exp(-Math.pow((Math.sqrt(r2) - R) / (R * 0.45), 2)) * below : 0.0
      for (let k = 0; k < 3; k++) U[k] += s.ax[k] * (jet + curl)
      return U
    }
    const root = [0, 0, 0]
    function clampNode(p, i) {
      let x = p[i], z = p[i + 2]
      const r = Math.hypot(x, z) || 1, rr = Math.max(B.rMin, Math.min(B.rMax, r))
      let th = Math.atan2(x, z)
      if (th < 0) th += Math.PI * 2
      const tt = Math.max(B.thMin, Math.min(B.thMax, th))
      if (rr !== r || tt !== th) { p[i] = Math.sin(tt) * rr; p[i + 2] = Math.cos(tt) * rr }
      p[i + 1] = Math.max(B.yMin, Math.min(B.yMax, p[i + 1]))
    }
    function stepChain(c, h) {
      const p = c.p, q = c.q, arm = c.kind === 'arm'
      const et = 1 - Math.exp(-h * (arm ? 2.6 : 1.5)), en = 1 - Math.exp(-h * (arm ? 6.0 : 4.6))
      rootOf(c, root)
      for (let i = 1; i < c.n; i++) {
        const a = i * 3, b = a - 3
        let tx = p[a] - p[b], ty = p[a + 1] - p[b + 1], tz = p[a + 2] - p[b + 2]
        const tl = Math.hypot(tx, ty, tz) || 1
        tx /= tl; ty /= tl; tz /= tl
        let vx = (p[a] - q[a]) / h, vy = (p[a + 1] - q[a + 1]) / h, vz = (p[a + 2] - q[a + 2]) / h
        flow(p[a], p[a + 1], p[a + 2])
        const rx = vx - U[0], ry = vy - U[1], rz = vz - U[2], along = rx * tx + ry * ty + rz * tz
        // 細長體在水中：側向阻力約為順向的兩三倍，所以會沿自己的長度滑行
        vx -= tx * along * et + (rx - tx * along) * en
        vy -= ty * along * et + (ry - ty * along) * en + (arm ? 0.30 : 0.36) * h
        vz -= tz * along * et + (rz - tz * along) * en
        q[a] = p[a]; q[a + 1] = p[a + 1]; q[a + 2] = p[a + 2]
        p[a] += vx * h; p[a + 1] += vy * h; p[a + 2] += vz * h
        clampNode(p, a)
      }
      for (let k = 0; k < 3; k++) { q[k] = p[k]; p[k] = root[k] }
      // 長度約束：先雙向鬆弛，最後由根到尖收緊，觸手不會被拉長
      for (let it = 0; it < 4; it++) {
        const last = it === 3
        for (let i = 1; i < c.n; i++) {
          const a = i * 3, b = a - 3
          const dx = p[a] - p[b], dy = p[a + 1] - p[b + 1], dz = p[a + 2] - p[b + 2], d = Math.hypot(dx, dy, dz) || 1e-6
          const e = (d - c.seg) / d, wa = last || i === 1 ? 1 : 0.5, wb = 1 - wa
          p[a] -= dx * e * wa; p[a + 1] -= dy * e * wa; p[a + 2] -= dz * e * wa
          p[b] += dx * e * wb; p[b + 1] += dy * e * wb; p[b + 2] += dz * e * wb
        }
      }
    }
    function sub(h) {
      s.time += h
      // 收縮快、舒張慢，之後滑行；太低就游得勤一點
      let target = 0
      if (s.rest > 0) s.rest -= h
      else {
        s.phase += h / 2.7
        if (s.phase < 0.28) { const v = Math.sin((s.phase / 0.28) * Math.PI * 0.5); target = v * v }
        else if (s.phase < 1) target = Math.pow(1 - (s.phase - 0.28) / 0.72, 1.7)
        else {
          s.phase = 0
          s.rest = Math.max(0.1, 0.5 + (s.pos[1] - cfg.y) * 2.6 + rnd(Math.floor(s.time * 7)) * 0.9)
        }
      }
      const before = s.bell
      s.bell += (target - s.bell) * (1 - Math.exp(-h * 8))
      s.lag += (s.bell - s.lag) * (1 - Math.exp(-h * 5))
      s.rate = Math.max(-2, Math.min(2.4, (s.bell - before) / h))
      const thrust = Math.max(0, s.rate) * 0.21
      const hx = cfg.x + Math.sin(s.time * 0.071 + cfg.seed) * 0.34 - s.pos[0], hz = cfg.z + Math.cos(s.time * 0.057 + cfg.seed) * 0.26 - s.pos[2]
      // 先轉身再前進：推力永遠沿傘軸
      let wx = Math.max(-0.30, Math.min(0.30, hx * 0.65)), wz = Math.max(-0.30, Math.min(0.30, hz * 0.65))
      const turn = 1 - Math.exp(-h * (0.35 + Math.max(0, s.rate) * 0.5))
      s.ax[0] += (wx - s.ax[0]) * turn; s.ax[2] += (wz - s.ax[2]) * turn; s.ax[1] = 1
      const al = Math.hypot(s.ax[0], 1, s.ax[2])
      for (let k = 0; k < 3; k++) s.ax[k] /= al
      const sp = Math.hypot(s.vel[0], s.vel[1], s.vel[2]), drag = Math.exp(-h * (0.45 + sp * 2.2))
      for (let k = 0; k < 3; k++) s.vel[k] = (s.vel[k] + s.ax[k] * thrust * h) * drag
      s.vel[1] -= 0.048 * h
      for (let k = 0; k < 3; k++) s.pos[k] += s.vel[k] * h
      s.pos[1] = Math.max(cfg.y - 0.7, Math.min(cfg.y + 0.7, s.pos[1]))
      basis()
      for (let i = 0; i < chains.length; i++) stepChain(chains[i], h)
    }
    let carry = 0
    s.step = (dt) => {
      carry = Math.min(0.05, carry + Math.max(0, Number.isFinite(dt) ? dt : 0))
      while (carry >= 1 / 60) { sub(1 / 60); carry -= 1 / 60 }
    }
    basis()
    for (const c of chains) {
      rootOf(c, root)
      for (let i = 0; i < c.n; i++) {
        const o = i * 3, k = i / (c.n - 1)
        c.p[o] = c.q[o] = root[0] + Math.sin(c.seed + k * 5) * 0.12 * k
        c.p[o + 1] = c.q[o + 1] = root[1] - i * c.seg
        c.p[o + 2] = c.q[o + 2] = root[2] + Math.cos(c.seed + k * 4) * 0.12 * k
      }
    }
    // 預跑到自然垂掛，進場第一眼就是游動中的樣子
    for (let i = 0; i < 260; i++) sub(1 / 60)
    return s
  }

  const JELLY_BELL_GLSL = [
    'vec3 bellP(float t, float phi, float inner) {',
    '  float k = mix(uBell, uLag, t), a = t * 1.60;',
    '  float r = uR * pow(max(sin(a), 0.0), 0.92) * (1.0 - 0.36 * k * t * sqrt(t));',
    '  float y = uH * cos(a) * (1.0 + 0.16 * k) - uR * 0.16 * k * t * t;',
    '  // 傘緣 32 片小瓣，收縮時往內摺',
    '  float lap = pow(abs(sin(phi * 16.0)), 0.7);',
    '  y -= uR * 0.075 * lap * pow(t, 14.0) * (1.0 - inner);',
    '  r += uR * 0.012 * cos(phi * 32.0) * pow(t, 5.0);',
    '  r *= mix(1.0, 0.90, inner); y = mix(y, y * 0.70 + uH * 0.02, inner);',
    '  return vec3(cos(phi) * r, y, sin(phi) * r);',
    '}',
  ].join('\n')

  function createGiantJelly(THREE, cfg) {
    const sim = createJellySim(cfg)
    const group = new THREE.Group()
    const shared = {
      uTime: cfg.uTime, uDayMix: cfg.uDayMix, uCausticCol: cfg.uCausticCol,
      uGlass: { value: cfg.rGlass }, uYBot: { value: cfg.yBot }, uYSpan: { value: cfg.ySpan },
      uPx: { value: 0.001 }, uTint: { value: new THREE.Color(cfg.tint) }, uDark: { value: new THREE.Color(cfg.dark) },
    }
    const HEAD = 'uniform float uTime, uDayMix, uGlass, uYBot, uYSpan;\nuniform vec3 uCausticCol, uTint, uDark;\n' + JELLY_WATER_GLSL + '\n' + [
      // 水面透下的光：上亮下暗，加上流動的焦散
      'vec3 jwLight(vec3 p) {',
      '  float h = clamp((p.y - uYBot) / uYSpan, 0.0, 1.0);',
      '  float a = sin(p.x * 3.1 + p.z * 1.9 + uTime * 1.3 + sin(p.y * 1.4 - uTime * 0.8)), b = sin(p.x * 2.2 - p.z * 2.8 - uTime * 1.1);',
      '  float c = pow(clamp(1.0 - abs(a + b) * 0.5, 0.0, 1.0), 3.5);',
      '  return mix(vec3(0.78, 0.76, 0.84), vec3(1.45, 1.32, 1.20), h) * mix(0.78, 1.0, uDayMix) + uCausticCol * c * 0.30 * h;',
      '}',
    ].join('\n') + '\n'
    const mk = (uniforms, vs, fs, side) => new THREE.ShaderMaterial({
      uniforms: Object.assign({}, shared, uniforms), vertexShader: vs, fragmentShader: HEAD + fs, transparent: true, depthWrite: false, side,
    })
    const meshes = []
    const put = (geo, mat, order, parent) => {
      const m = new THREE.Mesh(geo, mat)
      m.frustumCulled = false; m.renderOrder = order
      ;(parent || group).add(m); meshes.push(m)
      return m
    }

    // 傘：外傘＋較小的內傘（肌肉層），先畫背面再畫正面
    const NT = 30, NP = 128, bp = [], bi = []
    for (let inner = 1; inner >= 0; inner--) {
      const base = bp.length / 3
      for (let i = 0; i <= NT; i++) for (let j = 0; j <= NP; j++) bp.push(0.012 + 0.988 * (i / NT), (j / NP) * Math.PI * 2, inner)
      for (let i = 0; i < NT; i++) for (let j = 0; j < NP; j++) {
        const a = base + i * (NP + 1) + j, b = a + NP + 1
        bi.push(a, a + 1, b, b, a + 1, b + 1)
      }
    }
    const bellGeo = new THREE.BufferGeometry()
    bellGeo.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3))
    bellGeo.setIndex(bi)
    const bellU = { uBell: { value: 0 }, uLag: { value: 0 }, uR: { value: sim.R }, uH: { value: sim.H } }
    const bellVs = 'uniform float uBell, uLag, uR, uH;\ncentroid varying vec3 vW, vN;\ncentroid varying vec3 vB;\n' + JELLY_BELL_GLSL + '\n' + [
      'void main() {',
      '  vec3 p = bellP(position.x, position.y, position.z);',
      '  vec3 dt = bellP(position.x + 0.01, position.y, position.z) - p, dp = bellP(position.x, position.y + 0.01, position.z) - p;',
      '  vN = normalize(mat3(modelMatrix) * cross(dp, dt));',
      '  vB = position;',
      '  vec4 w = modelMatrix * vec4(p, 1.0);',
      '  vW = w.xyz;',
      '  gl_Position = projectionMatrix * viewMatrix * w;',
      '}',
    ].join('\n')
    const bellFs = [
      'centroid varying vec3 vW, vN;',
      'centroid varying vec3 vB;',
      'float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }',
      'float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }',
      'void main() {',
      '  vec3 V = normalize(cameraPosition - vW), N = normalize(vN);',
      '  float ndv = min(1.0, abs(dot(N, V))), rim = pow(1.0 - ndv, 2.2), t = vB.x, inner = vB.z;',
      '  // 16 道放射條紋，往傘緣變寬；邊緣帶顆粒感',
      '  float s = abs(fract(vB.y * 16.0 / 6.28318) - 0.5) * 2.0;',
      '  float grain = noise(vec2(vB.y * 34.0, t * 30.0));',
      '  float stripe = smoothstep(0.62 - t * 0.24, 0.86 - t * 0.10, s + (grain - 0.5) * 0.30) * smoothstep(0.16, 0.42, t) * (1.0 - smoothstep(0.90, 1.0, t) * 0.4);',
      '  float freckle = smoothstep(0.66, 0.90, noise(vec2(vB.y * 26.0, t * 44.0))) * 0.35;',
      '  // 胃腔四個馬蹄形生殖腺，隔著傘透出來',
      '  float g = abs(sin(vB.y * 2.0)), gonad = exp(-pow((t - 0.30 - 0.07 * g) / 0.060, 2.0)) * smoothstep(0.10, 0.55, g);',
      '  vec3 base = mix(uTint, uDark, clamp(stripe * 0.85 + freckle, 0.0, 1.0));',
      '  base = mix(base, uDark * 1.15, gonad * inner * 0.8);',
      '  vec3 L = jwLight(vW);',
      '  // 光從水面穿過薄組織：背光面反而亮',
      '  float back = pow(clamp(dot(-V, normalize(vec3(0.0, 0.75, 0.0) - V * 0.4)), 0.0, 1.0), 2.0);',
      '  vec3 col = base * L * (0.62 + 0.30 * max(N.y, 0.0) + 0.35 * back) + mix(uTint, vec3(1.0), 0.35) * rim * 0.34 * L;',
      '  vec3 Hh = normalize(V + vec3(0.0, 1.0, 0.0));',
      '  col += vec3(0.85, 0.96, 1.0) * pow(max(dot(N, Hh), 0.0), 70.0) * 0.45 * (1.0 - inner) * (gl_FrontFacing ? 1.0 : 0.0);',
      '  float a = mix(0.42, 0.92, rim) + stripe * 0.34 + gonad * inner * 0.45 + smoothstep(0.90, 1.0, t) * 0.14 + 0.10 * (1.0 - t);',
      '  float h = (vW.y - uYBot) / uYSpan, path = jwPath(cameraPosition, vW, uGlass);',
      '  gl_FragColor = vec4(jwAbsorb(col, path, h, uDayMix), clamp(a, 0.0, 0.94) * (gl_FrontFacing ? 0.90 : 0.70) * (1.0 - inner * 0.35));',
      '}',
    ].join('\n')
    const pivot = new THREE.Group()
    pivot.matrixAutoUpdate = false
    group.add(pivot)
    const bellBack = mk(bellU, bellVs, bellFs, THREE.BackSide), bellFront = mk(bellU, bellVs, bellFs, THREE.FrontSide)
    put(bellGeo, bellBack, cfg.order, pivot)

    const P3 = [0, 0, 0], T3 = [0, 0, 0]
    // 觸手與口腕：節點由模擬更新，寬度在頂點著色器展開
    // sub：每段再細分，節點之間以 Catmull-Rom 內插，彎曲處不會出現折角
    const strip = (list, cols, sub) => {
      let nv = 0
      const rows = (c) => (c.n - 1) * sub + 1
      for (const c of list) nv += rows(c) * cols
      const pos = new Float32Array(nv * 3), tan = new Float32Array(nv * 3), dat = new Float32Array(nv * 3), idx = []
      let v = 0
      for (const c of list) {
        const m = rows(c)
        for (let i = 0; i < m; i++) for (let j = 0; j < cols; j++) {
          dat[v * 3] = (j / (cols - 1)) * 2 - 1; dat[v * 3 + 1] = i / (m - 1); dat[v * 3 + 2] = c.seed
          if (i < m - 1 && j < cols - 1) idx.push(v, v + 1, v + cols, v + cols, v + 1, v + cols + 1)
          v++
        }
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage))
      g.setAttribute('aTan', new THREE.BufferAttribute(tan, 3).setUsage(THREE.DynamicDrawUsage))
      g.setAttribute('aDat', new THREE.BufferAttribute(dat, 3))
      g.setIndex(idx)
      return { g, write() {
        let o = 0
        for (const c of list) for (let i = 0, m = rows(c); i < m; i++) {
          const s1 = Math.min(c.n - 2, Math.floor(i / sub)), u = i / sub - s1, p = c.p
          const i1 = s1 * 3, i2 = i1 + 3, i0 = Math.max(0, s1 - 1) * 3, i3 = Math.min(c.n - 1, s1 + 2) * 3
          for (let k = 0; k < 3; k++) {
            const a = p[i0 + k], b = p[i1 + k], d = p[i2 + k], e = p[i3 + k]
            const q1 = d - a, q2 = 2 * a - 5 * b + 4 * d - e, q3 = 3 * b - a - 3 * d + e
            P3[k] = b + 0.5 * u * (q1 + u * (q2 + u * q3)); T3[k] = q1 + u * (2 * q2 + 3 * u * q3)
          }
          const l = Math.hypot(T3[0], T3[1], T3[2]) || 1
          for (let j = 0; j < cols; j++, o += 3) for (let k = 0; k < 3; k++) { pos[o + k] = P3[k]; tan[o + k] = T3[k] / l }
        }
        g.attributes.position.needsUpdate = true; g.attributes.aTan.needsUpdate = true
      } }
    }
    const tent = strip(sim.chains.filter((c) => c.kind === 'tentacle'), 2, 2)
    const arms = strip(sim.chains.filter((c) => c.kind === 'arm'), 9, 5)
    const armMat = mk({}, [
      'uniform float uTime;',
      'attribute vec3 aTan, aDat;',
      'centroid varying vec3 vW, vD, vN;',
      '// 皺褶只長在兩側邊緣，越靠外摺得越密；回傳（側向、摺起）位移',
      'vec2 frill(float s, float v) {',
      '  float w = 0.150 * smoothstep(-0.05, 0.14, v) * pow(max(1.0 - v, 0.0), 0.60) + 0.008;',
      '  float e = s * s, ph = v * 46.0 + aDat.z * 3.0 + s * 1.7 - uTime * 0.55;',
      '  return vec2(s * w * (1.0 + 0.22 * e * sin(ph * 0.61)), (sin(ph) * 0.62 + sin(ph * 2.3 + s) * 0.24) * e * w);',
      '}',
      'void main() {',
      '  float v = aDat.y, s = aDat.x, tw = v * 5.2 + aDat.z;',
      '  vec3 T = normalize(aTan), A = normalize(cross(T, vec3(0.31, 0.12, 0.94))), C = cross(T, A);',
      '  vec3 X = A * cos(tw) + C * sin(tw), Z = cross(T, X);',
      '  vec2 f = frill(s, v), fs = (frill(s + 0.05, v) - f) / 0.05, fv = (frill(s, v + 0.004) - f) / 0.004;',
      '  vec3 p = position + X * f.x + Z * f.y;',
      '  vN = cross(X * fs.x + Z * fs.y, T * 2.7 + X * fv.x + Z * fv.y);',
      '  vW = p; vD = aDat;',
      '  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);',
      '}',
    ].join('\n'), [
      'centroid varying vec3 vW, vD, vN;',
      'void main() {',
      '  vec3 V = normalize(cameraPosition - vW), N = normalize(vN + vec3(1e-6, 0.0, 0.0));',
      '  float ndv = min(1.0, abs(dot(N, V))), e = vD.x * vD.x, fade = 1.0 - smoothstep(0.86, 1.0, vD.y);',
      '  vec3 base = mix(mix(uDark, uTint, 0.45), mix(uTint, vec3(1.0, 0.92, 0.80), 0.42), e);',
      '  vec3 col = base * jwLight(vW) * (0.50 + 0.38 * abs(N.y) + 0.40 * pow(1.0 - ndv, 2.0));',
      '  float a = (0.52 + 0.30 * (1.0 - ndv) + 0.14 * (1.0 - e)) * fade;',
      '  gl_FragColor = vec4(jwAbsorb(col, jwPath(cameraPosition, vW, uGlass), (vW.y - uYBot) / uYSpan, uDayMix), a);',
      '}',
    ].join('\n'), THREE.DoubleSide)
    put(arms.g, armMat, cfg.order + 0.01)
    const tentMat = mk({}, [
      'uniform float uPx;',
      'attribute vec3 aTan, aDat;',
      'centroid varying vec3 vW, vD;',
      'centroid varying float vA;',
      'void main() {',
      '  vec3 toCam = cameraPosition - position;',
      '  vec3 S = normalize(cross(normalize(aTan), toCam) + vec3(1e-5, 0.0, 0.0));',
      '  // 半徑往尖端收細，沿途有刺細胞團鼓起；太細時至少留 0.65 像素，改用透明度補償',
      '  float w = mix(0.0105, 0.0034, pow(aDat.y, 0.7)) * (1.0 + 0.22 * sin(aDat.y * 210.0 + aDat.z * 5.0));',
      '  float lo = 0.65 * uPx * length(toCam), ww = max(w, lo);',
      '  vA = w / ww;',
      '  vec3 p = position + S * (aDat.x * ww);',
      '  vW = p; vD = aDat;',
      '  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);',
      '}',
    ].join('\n'), [
      'centroid varying vec3 vW, vD;',
      'centroid varying float vA;',
      'void main() {',
      '  float n = sqrt(max(0.0, 1.0 - vD.x * vD.x));',
      '  vec3 base = mix(mix(uDark, uTint, 0.35), mix(uTint, vec3(1.0, 0.88, 0.72), 0.25), vD.y);',
      '  vec3 col = base * jwLight(vW) * (0.62 + 0.55 * pow(1.0 - n, 1.5) + 0.18 * n);',
      '  float a = mix(0.95, 0.62, vD.y) * (1.0 - smoothstep(0.93, 1.0, vD.y)) * smoothstep(0.0, 0.35, n) * mix(1.0, vA, 0.75);',
      '  gl_FragColor = vec4(jwAbsorb(col, jwPath(cameraPosition, vW, uGlass), (vW.y - uYBot) / uYSpan, uDayMix), a);',
      '}',
    ].join('\n'), THREE.DoubleSide)
    put(tent.g, tentMat, cfg.order + 0.02)
    put(bellGeo, bellFront, cfg.order + 0.03, pivot)

    const vx = new THREE.Vector3(), vy = new THREE.Vector3(), vz = new THREE.Vector3()
    function sync(uPx) {
      if (uPx) shared.uPx.value = uPx
      bellU.uBell.value = sim.bell; bellU.uLag.value = sim.lag
      vx.fromArray(sim.bx); vy.fromArray(sim.ax); vz.fromArray(sim.bz)
      pivot.matrix.makeBasis(vx, vy, vz).setPosition(sim.pos[0], sim.pos[1], sim.pos[2])
      pivot.matrixWorldNeedsUpdate = true
      tent.write(); arms.write()
    }
    sync()
    return { group, sim, meshes, step(dt, uPx) { sim.step(dt); sync(uPx) } }
  }
`
