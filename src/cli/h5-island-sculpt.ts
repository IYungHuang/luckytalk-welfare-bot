// 幸運島與水族館共用的角色模組：改這裡，兩邊的主角會一起變
// 黏土塑形引擎：以有號距離場（SDF）平滑融合形體，再用 surface nets 轉成網格
// 同色部位融成一塊（耳、鼻、髮束），異色部位分件相嵌，交界烘焙接觸陰影
// 重要：全檔位於 String.raw 內，禁止出現反引號或 dollar-brace 插值

export const ISLAND_SCULPT_JS = String.raw`
  function createClaySculptor(THREE) {
    // ── 距離場基本形（回傳負值代表在形體內）──
    function ell(x, y, z, cx, cy, cz, rx, ry, rz) {
      const ax = (x - cx) / rx, ay = (y - cy) / ry, az = (z - cz) / rz
      const k0 = Math.sqrt(ax * ax + ay * ay + az * az)
      if (k0 < 1e-5) return -Math.min(rx, ry, rz)
      const bx = ax / rx, by = ay / ry, bz = az / rz
      return k0 * (k0 - 1) / Math.sqrt(bx * bx + by * by + bz * bz)
    }
    function cap(x, y, z, a, b, ra, rb) {
      const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2]
      const px = x - a[0], py = y - a[1], pz = z - a[2]
      const h = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / Math.max(1e-8, bx * bx + by * by + bz * bz)))
      const dx = px - bx * h, dy = py - by * h, dz = pz - bz * h
      return Math.sqrt(dx * dx + dy * dy + dz * dz) - (ra + (rb - ra) * h)
    }
    function chain(x, y, z, pts, k) {
      let d = 1e3
      for (let i = 0; i < pts.length - 1; i++) d = smin(d, cap(x, y, z, pts[i], pts[i + 1], pts[i][3], pts[i + 1][3]), k)
      return d
    }
    function smin(a, b, k) {
      const h = Math.max(0, k - Math.abs(a - b)) / k
      return Math.min(a, b) - h * h * k * 0.25
    }
    function smax(a, b, k) { return -smin(-a, -b, k) }
    // 手捏不平整：低頻起伏，讓左右不完全對稱
    function wobble(x, y, z, amp, seed) {
      return amp * (Math.sin(x * 7.1 + y * 3.3 + seed) * Math.sin(y * 6.3 - z * 4.1 + seed * 1.7) + 0.6 * Math.sin(z * 8.7 + x * 5.2 - seed) * Math.sin(y * 9.1 + seed * 2.3))
    }

    // ── surface nets：每個跨越表面的格子產生一個頂點 ──
    function mesh(sdf, box, cell) {
      const nx = Math.ceil((box[3] - box[0]) / cell) + 1
      const ny = Math.ceil((box[4] - box[1]) / cell) + 1
      const nz = Math.ceil((box[5] - box[2]) / cell) + 1
      const f = new Float32Array(nx * ny * nz)
      let i = 0
      for (let c = 0; c < nz; c++) for (let b = 0; b < ny; b++) for (let a = 0; a < nx; a++) {
        const edge = a === 0 || b === 0 || c === 0 || a === nx - 1 || b === ny - 1 || c === nz - 1
        const d = sdf(box[0] + a * cell, box[1] + b * cell, box[2] + c * cell)
        // 邊界強制在形體外，確保網格封閉
        f[i++] = edge ? Math.max(d, cell * 0.25) : d
      }
      const at = (a, b, c) => a + nx * (b + ny * c)
      const vid = new Int32Array(nx * ny * nz).fill(-1)
      const pos = [], idx = []
      const off = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1]
      const E = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7]
      for (let c = 0; c < nz - 1; c++) for (let b = 0; b < ny - 1; b++) for (let a = 0; a < nx - 1; a++) {
        const o = at(a, b, c)
        let neg = 0
        for (let q = 0; q < 8; q++) if (f[o + off[q]] < 0) neg++
        if (neg === 0 || neg === 8) continue
        let sx = 0, sy = 0, sz = 0, n = 0
        for (let e = 0; e < 24; e += 2) {
          const p = E[e], q = E[e + 1], fp = f[o + off[p]], fq = f[o + off[q]]
          if ((fp < 0) === (fq < 0)) continue
          const t = fp / (fp - fq)
          sx += (p & 1) + ((q & 1) - (p & 1)) * t
          sy += ((p >> 1) & 1) + (((q >> 1) & 1) - ((p >> 1) & 1)) * t
          sz += (p >> 2) + ((q >> 2) - (p >> 2)) * t
          n++
        }
        vid[o] = pos.length / 3
        pos.push(box[0] + (a + sx / n) * cell, box[1] + (b + sy / n) * cell, box[2] + (c + sz / n) * cell)
      }
      const quad = (p, q, r, s, flip) => {
        if (flip) idx.push(p, r, q, p, s, r)
        else idx.push(p, q, r, p, r, s)
      }
      const X = 1, Y = nx, Z = nx * ny
      for (let c = 0; c < nz - 1; c++) for (let b = 0; b < ny - 1; b++) for (let a = 0; a < nx - 1; a++) {
        const o = at(a, b, c), s = f[o] < 0
        if (b && c && s !== f[o + X] < 0) quad(vid[o - Y - Z], vid[o - Z], vid[o], vid[o - Y], !s)
        if (a && c && s !== f[o + Y] < 0) quad(vid[o - X - Z], vid[o - X], vid[o], vid[o - Z], !s)
        if (a && b && s !== f[o + Z] < 0) quad(vid[o - X - Y], vid[o - Y], vid[o], vid[o - X], !s)
      }
      return { pos, idx }
    }

    // parts: [{ sdf, box, color, tint?, cell? }]；pivot 為樞紐，輸出頂點以它為原點
    // near：不屬於此網格、但會投下接觸陰影的鄰近距離場
    function build(parts, pivot, cell, near) {
      const P = [], N = [], C = [], I = []
      const c = new THREE.Color(), dark = new THREE.Color()
      const h = 0.004
      for (const part of parts) {
        const sdf = part.sdf
        const m = mesh(sdf, part.box, part.cell || cell)
        const base = P.length / 3
        const others = parts.filter((o) => o !== part).map((o) => o.sdf).concat(near || [])
        for (let i = 0; i < m.pos.length; i += 3) {
          let x = m.pos[i], y = m.pos[i + 1], z = m.pos[i + 2]
          let gx = sdf(x + h, y, z) - sdf(x - h, y, z)
          let gy = sdf(x, y + h, z) - sdf(x, y - h, z)
          let gz = sdf(x, y, z + h) - sdf(x, y, z - h)
          const gl = Math.sqrt(gx * gx + gy * gy + gz * gz)
          if (gl > 1e-7) { gx /= gl; gy /= gl; gz /= gl } else { gx = 0; gy = 1; gz = 0 }
          // 貼回真實表面，消除格子階梯感
          const d = Math.max(-cell, Math.min(cell, sdf(x, y, z))) * 0.8
          x -= gx * d; y -= gy * d; z -= gz * d
          P.push(x - pivot[0], y - pivot[1], z - pivot[2])
          N.push(gx, gy, gz)
          // 自身凹溝＋鄰件距離 → 接觸陰影
          const r = 0.055
          let ao = Math.min(1, sdf(x + gx * r, y + gy * r, z + gz * r) / r)
          for (const o of others) ao = Math.min(ao, o(x + gx * r * 0.6, y + gy * r * 0.6, z + gz * r * 0.6) / (r * 0.9))
          ao = Math.max(0, ao); ao = ao * ao * (3 - 2 * ao)
          c.set(part.color)
          if (part.tint) part.tint(c, x, y, z)
          dark.setRGB(c.r * 0.46, c.g * 0.36, c.b * 0.34)
          dark.lerp(c, ao)
          C.push(dark.r, dark.g, dark.b)
        }
        for (const v of m.idx) I.push(base + v)
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
      g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3))
      g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3))
      g.setIndex(I)
      return g
    }

    // 沿 +z 方向找表面，讓眼睛、嘴巴貼合臉部
    function frontZ(sdf, x, y) {
      let z = 0.8
      for (let i = 0; i < 40; i++) {
        const d = sdf(x, y, z)
        if (d < 0.0008) break
        z -= d * 0.8
      }
      return z
    }
    return { ell, cap, chain, smin, smax, wobble, build, frontZ }
  }

  // 角色塑形：座標單位沿用舊版（腳底 y=0，頭頂約 y=1.5），由 bodyRig 統一放大
  function createSculptedAvatar(THREE, mat, look, cell) {
    const S = createClaySculptor(THREE)
    const { ell, cap, chain, smin, smax, wobble } = S
    const thin = cell * 0.72

    // ── 頭 ──
    const face = (x, y, z) => {
      let d = ell(x, y, z, 0, 1.10, 0, 0.375, 0.345, 0.345)
      d = smin(d, ell(x, y, z, -0.165, 1.00, 0.13, 0.19, 0.155, 0.175), 0.14)
      d = smin(d, ell(x, y, z, 0.172, 0.995, 0.13, 0.19, 0.155, 0.175), 0.14)
      d = smin(d, ell(x, y, z, 0, 1.035, 0.352, 0.046, 0.038, 0.040), 0.035)
      for (const s of [-1, 1]) {
        d = smin(d, ell(x, y, z, s * 0.385, 1.07, -0.01, 0.058, 0.088, 0.060), 0.045)
        d = smax(d, -ell(x, y, z, s * 0.425, 1.07, 0.035, 0.030, 0.048, 0.034), 0.03)
      }
      d = smin(d, cap(x, y, z, [0, 0.70, 0], [0, 0.90, 0], 0.13, 0.14), 0.06)
      return d + wobble(x, y, z, 0.004, 1.3)
    }
    // 髮束由頭頂旋渦往外撥，彼此只輕微融合以保留溝痕
    const LOCKS = [
      [[0.10, 1.46, 0.02, 0.10], [-0.06, 1.44, 0.25, 0.095], [-0.21, 1.31, 0.325, 0.045]],
      [[0.12, 1.47, 0.02, 0.10], [0.03, 1.43, 0.29, 0.090], [-0.065, 1.30, 0.375, 0.038]],
      [[0.14, 1.46, 0.02, 0.10], [0.15, 1.42, 0.26, 0.090], [0.10, 1.31, 0.365, 0.036]],
      [[0.16, 1.45, 0.00, 0.10], [0.28, 1.37, 0.19, 0.090], [0.285, 1.22, 0.265, 0.040]],
      [[0.06, 1.46, 0.00, 0.10], [-0.23, 1.40, 0.15, 0.095], [-0.345, 1.23, 0.195, 0.042]],
      [[0.00, 1.45, -0.05, 0.11], [-0.31, 1.32, -0.02, 0.095], [-0.395, 1.17, 0.02, 0.040]],
      [[0.18, 1.44, -0.05, 0.11], [0.35, 1.30, -0.02, 0.095], [0.405, 1.17, 0.02, 0.040]],
      // 後腦：上層短束蓋住下層長束，長短與傾斜刻意不齊
      [[-0.04, 1.42, -0.15, 0.11], [-0.33, 1.24, -0.17, 0.105], [-0.355, 1.01, -0.13, 0.042]],
      [[0.14, 1.42, -0.15, 0.11], [0.34, 1.24, -0.17, 0.105], [0.345, 1.04, -0.12, 0.042]],
      [[-0.08, 1.32, -0.24, 0.10], [-0.25, 1.10, -0.29, 0.100], [-0.19, 0.89, -0.27, 0.036]],
      [[0.02, 1.30, -0.28, 0.10], [-0.06, 1.07, -0.355, 0.095], [-0.015, 0.85, -0.29, 0.034]],
      [[0.14, 1.32, -0.24, 0.10], [0.23, 1.10, -0.30, 0.100], [0.265, 0.90, -0.24, 0.036]],
      [[0.10, 1.32, -0.26, 0.09], [0.12, 1.08, -0.345, 0.085], [0.09, 0.90, -0.31, 0.032]],
      [[0.04, 1.45, -0.12, 0.10], [-0.16, 1.32, -0.30, 0.090], [-0.215, 1.13, -0.385, 0.034]],
      [[0.10, 1.45, -0.12, 0.10], [0.06, 1.33, -0.33, 0.092], [0.02, 1.16, -0.435, 0.032]],
      [[0.14, 1.45, -0.12, 0.10], [0.25, 1.31, -0.28, 0.090], [0.215, 1.12, -0.385, 0.034]],
    ]
    const hair = (x, y, z) => {
      let d = ell(x, y, z, 0, 1.17, -0.075, 0.395, 0.345, 0.345)
      d = smax(d, -ell(x, y, z, 0, 0.99, 0.30, 0.37, 0.30, 0.36), 0.05)
      for (const l of LOCKS) d = smin(d, chain(x, y, z, l, 0.03), 0.022)
      return d + wobble(x, y, z, 0.005, 4.1)
    }
    // 眉毛：中段最高的柔和弧線，左右高低略不同
    const browPts = [-1, 1].map((s) => [[0.092, 1.214], [0.142, 1.224], [0.194, 1.200]].map((q, i) => {
      const bx = s * q[0], by = q[1] + (s > 0 ? 0.008 : 0)
      return [bx, by, S.frontZ(face, bx, by), i === 1 ? 0.0165 : 0.011]
    }))
    const brow = (x, y, z) => Math.min(chain(x, y, z, browPts[0], 0.01), chain(x, y, z, browPts[1], 0.01))
    const mouthPts = [-0.052, -0.026, 0, 0.026, 0.052].map((mx) => {
      const my = 0.952 + mx * mx * 7.5
      return [mx, my, S.frontZ(face, mx, my) - 0.002, 0.0085]
    })
    const mouth = (x, y, z) => chain(x, y, z, mouthPts, 0.004)

    // ── 身體 ──
    const coat = (x, y, z) => {
      const t = Math.max(0, Math.min(1, (y - 0.20) / 0.54))
      const a = Math.atan2(x, z)
      const zz = z / 0.90
      const rr = Math.sqrt(x * x + zz * zz)
      const flare = (1 - t) * (1 - t)
      let r = 0.225 + 0.085 * Math.sin(Math.min(1, t * 1.2) * Math.PI) * 0.55 + flare * 0.095
      r += flare * 0.016 * Math.sin(a * 7 + 0.8) + 0.004 * Math.sin(a * 3 + y * 11)
      let d = (rr - r) * 0.86
      d = smax(d, y - 0.735, 0.10)
      d = smax(d, 0.205 + 0.008 * Math.sin(a * 5) - y, 0.045)
      d = smin(d, ell(x, y, z, -0.20, 0.645, 0, 0.115, 0.085, 0.105), 0.07)
      d = smin(d, ell(x, y, z, 0.20, 0.645, 0, 0.115, 0.085, 0.105), 0.07)
      // 下襬捲邊與前襟壓痕
      const hem = Math.sqrt(Math.pow(rr - r - 0.002, 2) + Math.pow(y - 0.243, 2)) - 0.024
      d = smin(d, hem, 0.018)
      if (z > 0) d = smax(d, -cap(x, y, z, [0.012, 0.22, 0.31], [0.004, 0.66, 0.25], 0.011, 0.009), 0.02)
      return d + wobble(x, y, z, 0.005, 2.2)
    }
    const coatZ = (x, y) => S.frontZ(coat, x, y)
    const pockets = (x, y, z) => {
      let d = 1e3
      for (const s of [-1, 1]) {
        const pz = coatZs[s > 0 ? 0 : 1]
        let p = ell(x, y, z, s * 0.165, 0.375, pz - 0.012, 0.070, 0.062, 0.034)
        p = smin(p, cap(x, y, z, [s * 0.112, 0.420, pz + 0.004], [s * 0.216, 0.414, pz - 0.026], 0.017, 0.017), 0.012)
        d = Math.min(d, p)
      }
      return d
    }
    const coatZs = [coatZ(0.165, 0.375), coatZ(-0.165, 0.375)]
    const btn = [0.55, 0.44, 0.33].map((by) => [0.050, by, coatZ(0.050, by)])
    const buttons = (x, y, z) => {
      let d = 1e3
      for (const b of btn) d = Math.min(d, ell(x, y, z, b[0], b[1], b[2] + 0.004, 0.026, 0.026, 0.015))
      return d
    }
    const scarf = (x, y, z) => {
      const a = Math.atan2(x, z)
      const rr = Math.sqrt(x * x + z * z * 1.10)
      const ring = (cy, R, r, ph) => {
        const yy = cy + 0.014 * Math.sin(a * 2 + ph) + 0.022 * Math.cos(a)* -1
        const q = rr - R
        return Math.sqrt(q * q + (y - yy) * (y - yy) * 0.86) - r * (1 + 0.09 * Math.sin(a * 6 + ph))
      }
      let d = smin(ring(0.735, 0.205, 0.062, 0.4), ring(0.805, 0.190, 0.052, 2.1), 0.022)
      d = smin(d, ell(x, y, z, 0.115, 0.715, 0.235, 0.062, 0.056, 0.050), 0.018)
      d = smin(d, tail(x, y, z, 0.125, 0.70, 0.250, 0.185, 0.45, 0.292, 0.058, 0.026), 0.016)
      return d + wobble(x, y, z, 0.003, 5.2)
    }
    // 扁平圍巾尾：膠囊壓扁，尾端切出流蘇
    function tail(x, y, z, ax, ay, az, bx, by, bz, w, th) {
      const t = Math.max(0, Math.min(1, (ay - y) / (ay - by)))
      const cx = ax + (bx - ax) * t, cz = az + (bz - az) * t
      const ww = w * (0.82 + 0.30 * t)
      const qx = Math.abs(x - cx) - ww + th, qz = Math.abs(z - cz)
      const qy = Math.max(y - ay, by - y)
      let d = Math.sqrt(Math.pow(Math.max(0, qx), 2) + qz * qz + Math.pow(Math.max(0, qy), 2)) - th
      if (y < by + 0.05) d = smax(d, 0.012 - Math.abs(((x - cx) / 0.036 + 50.5) % 1 - 0.5) * 0.036, 0.008)
      return d
    }
    const pack = (x, y, z) => {
      let d = ell(x, y, z, 0, 0.47, -0.305, 0.180, 0.185, 0.115)
      d = smin(d, ell(x, y, z, 0, 0.385, -0.395, 0.105, 0.075, 0.050), 0.018)
      return d + wobble(x, y, z, 0.004, 3.4)
    }
    const flap = (x, y, z) => {
      const o = ell(x, y, z, 0, 0.475, -0.312, 0.200, 0.200, 0.130)
      return smax(smax(o, 0.50 + 0.03 * Math.cos(x * 14) - y, 0.03), -(o + 0.034), 0.012)
    }
    const straps = (x, y, z) => {
      let d = 1e3
      for (const s of [-1, 1]) d = Math.min(d, chain(x, y, z, [[s * 0.135, 0.63, -0.22, 0.026], [s * 0.175, 0.735, -0.04, 0.026], [s * 0.175, 0.66, 0.155, 0.026], [s * 0.205, 0.50, 0.190, 0.024]], 0.02))
      return d
    }

    // ── 手、腳 ──
    const sleeve = (s) => (x, y, z) => {
      let d = chain(x, y, z, [[s * 0.235, 0.655, 0, 0.082], [s * 0.325, 0.535, 0.015, 0.082], [s * 0.360, 0.425, 0.050, 0.078]], 0.03)
      d = smin(d, ell(x, y, z, s * 0.362, 0.412, 0.054, 0.094, 0.034, 0.090), 0.014)
      return d + wobble(x, y, z, 0.004, 6 + s)
    }
    const hand = (s) => (x, y, z) => {
      let d = ell(x, y, z, s * 0.368, 0.345, 0.070, 0.062, 0.072, 0.066)
      d = smin(d, cap(x, y, z, [s * 0.335, 0.365, 0.110], [s * 0.312, 0.335, 0.138], 0.026, 0.021), 0.022)
      return d
    }
    const trouser = (s) => (x, y, z) => cap(x, y, z, [s * 0.118, 0.27, 0], [s * 0.125, 0.15, 0], 0.092, 0.086)
    const boot = (s) => (x, y, z) => {
      let d = ell(x, y, z, s * 0.134, 0.082, 0.072, 0.104, 0.088, 0.142)
      d = smin(d, cap(x, y, z, [s * 0.128, 0.10, -0.012], [s * 0.126, 0.165, -0.012], 0.096, 0.094), 0.05)
      const cuff = Math.sqrt(Math.pow(Math.hypot(x - s * 0.126, z + 0.012) - 0.092, 2) + Math.pow(y - 0.172, 2)) - 0.021
      d = smin(d, cuff, 0.012)
      return smax(d, 0.022 - y, 0.02)
    }
    const sole = (s) => (x, y, z) => {
      const d = ell(x, y, z, s * 0.134, 0.03, 0.055, 0.114, 0.06, 0.158)
      return smax(smax(d, y - 0.042, 0.012), 0.004 - y, 0.010)
    }

    // 手臂會擺動，接觸陰影只烘在肩部，否則舉手後身側會留下黑印
    const shoulderOnly = (sdf) => (x, y, z) => Math.max(sdf(x, y, z), 0.60 - y)
    const NECK = [0, 0.80, 0]
    const blush = new THREE.Color(look.blush), warm = new THREE.Color(look.skinWarm)
    const skinTint = (c, x, y, z) => {
      if (z > 0) {
        for (const s of [-1, 1]) {
          const dx = x - s * 0.222, dy = y - 0.985
          c.lerp(blush, 0.66 * Math.exp(-(dx * dx / 0.0046 + dy * dy / 0.0036)))
        }
        const nx = x, ny = y - 1.03
        c.lerp(warm, 0.55 * Math.exp(-(nx * nx + ny * ny) / 0.0022))
      }
      c.lerp(warm, 0.45 * Math.max(0, Math.min(1, (Math.abs(x) - 0.36) / 0.05)))
    }
    const scarfTint = (c, x, y, z) => {
      if (z > 0.2 && y < 0.55 && y > 0.515) c.set(look.scarfStripe)
    }

    const mk = (geo, parent, x, y, z) => {
      const m = new THREE.Mesh(geo, mat)
      m.castShadow = true
      m.position.set(x, y, z)
      parent.add(m)
      return m
    }
    const bodyRig = new THREE.Group()
    const headRig = new THREE.Group()
    headRig.position.set(NECK[0], NECK[1], NECK[2])
    bodyRig.add(headRig)

    mk(S.build([
      { sdf: face, box: [-0.50, 0.50, -0.42, 0.50, 1.50, 0.46], color: look.skin, tint: skinTint },
      { sdf: hair, box: [-0.56, 0.78, -0.56, 0.56, 1.70, 0.50], color: look.hair },
      { sdf: brow, box: [-0.26, 1.13, 0.16, 0.26, 1.29, 0.44], color: look.hair, cell: thin * 0.6 },
      { sdf: mouth, box: [-0.08, 0.92, 0.22, 0.08, 1.00, 0.42], color: look.mouth, cell: thin * 0.4 },
    ], NECK, cell, [scarf]), headRig, 0, 0, 0)

    mk(S.build([
      { sdf: coat, box: [-0.44, 0.14, -0.42, 0.44, 0.80, 0.42], color: look.coat },
      { sdf: scarf, box: [-0.34, 0.36, -0.34, 0.34, 0.97, 0.38], color: look.scarf, tint: scarfTint, cell: thin },
      { sdf: pockets, box: [-0.27, 0.28, 0.12, 0.27, 0.47, 0.38], color: look.coatTrim, cell: thin },
      { sdf: buttons, box: [0.0, 0.28, 0.18, 0.10, 0.60, 0.38], color: look.button, cell: thin * 0.6 },
      { sdf: pack, box: [-0.24, 0.24, -0.48, 0.24, 0.70, -0.15], color: look.pack },
      { sdf: flap, box: [-0.25, 0.42, -0.48, 0.25, 0.72, -0.14], color: look.packTrim, cell: thin },
      { sdf: straps, box: [-0.27, 0.44, -0.29, 0.27, 0.80, 0.26], color: look.packTrim, cell: thin },
    ], [0, 0, 0], cell, [face, shoulderOnly(sleeve(-1)), shoulderOnly(sleeve(1))]), bodyRig, 0, 0, 0)

    const limbs = {}
    for (const s of [-1, 1]) {
      const k = s < 0 ? 'L' : 'R'
      const lo = (a, b) => Math.min(s * a, s * b), hi = (a, b) => Math.max(s * a, s * b)
      const sh = [s * 0.235, 0.655, 0]
      limbs['arm' + k] = mk(S.build([
        { sdf: sleeve(s), box: [lo(0.10, 0.50), 0.28, -0.15, hi(0.10, 0.50), 0.78, 0.20], color: look.coat },
        { sdf: hand(s), box: [lo(0.26, 0.46), 0.24, -0.02, hi(0.26, 0.46), 0.44, 0.19], color: look.skin, cell: thin },
      ], sh, cell, [shoulderOnly(coat)]), bodyRig, sh[0], sh[1], sh[2])
      // 樞紐在髖部；走路程式以 z=0.04 為站立基準
      limbs['leg' + k] = mk(S.build([
        { sdf: trouser(s), box: [lo(-0.05, 0.25), 0.0, -0.13, hi(-0.05, 0.25), 0.40, 0.13], color: look.trouser },
        { sdf: boot(s), box: [lo(-0.05, 0.28), -0.03, -0.16, hi(-0.05, 0.28), 0.30, 0.25], color: look.boot, cell: thin },
        { sdf: sole(s), box: [lo(-0.05, 0.28), -0.05, -0.17, hi(-0.05, 0.28), 0.08, 0.25], color: look.sole, cell: thin },
      ], [0, 0.30, 0.04], cell, [coat]), bodyRig, 0, 0.30, 0.04)
    }

    // ── 眼睛：嵌入臉部的亮面黑珠，眼白光點兩顆 ──
    const eyes = new THREE.Group()
    const eyeMat = new THREE.MeshStandardMaterial({ color: '#17151a', roughness: 0.10, metalness: 0.0 })
    const shineMat = new THREE.MeshBasicMaterial({ color: '#fffaf0' })
    for (const s of [-1, 1]) {
      const ex = s * 0.142, ey = 1.085, ez = S.frontZ(face, ex, ey)
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 20, 16), eyeMat)
      eye.scale.set(0.92, 1.18, 0.62)
      eye.position.set(ex, ey - NECK[1], ez - 0.004)
      eye.rotation.y = s * 0.36
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.0145, 10, 8), shineMat)
      shine.position.set(ex - 0.014, ey - NECK[1] + 0.024, ez + 0.022)
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.007, 8, 6), shineMat)
      glint.position.set(ex + 0.016, ey - NECK[1] - 0.022, ez + 0.022)
      eyes.add(eye, shine, glint)
    }
    headRig.add(eyes)
    return { bodyRig, headRig, eyes, armL: limbs.armL, armR: limbs.armR, legL: limbs.legL, legR: limbs.legR, legRestY: 0.30 }
  }

  // 手捏黏土材質（塑形件專用）：指紋、壓痕、抹痕先算成高度場，貼圖存梯度＋高度＋油潤度
  // 遠看由 mipmap 把梯度平均成零，細節自然淡出、不會閃爍
  function makeClayTouchTex(THREE, size) {
    const hash2 = (x, y) => {
      const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
      return v - Math.floor(v)
    }
    const wrap = (v, n) => ((v % n) + n) % n
    const pn = (u, v, nu, nv, seed) => {
      const x = u * nu, y = v * nv, xi = Math.floor(x), yi = Math.floor(y)
      const fx = x - xi, fy = y - yi
      const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy)
      const h = (a, b) => hash2(wrap(a, nu) + seed * 17.3, wrap(b, nv) + seed * 9.1)
      const p = h(xi, yi) + (h(xi + 1, yi) - h(xi, yi)) * sx
      const q = h(xi, yi + 1) + (h(xi + 1, yi + 1) - h(xi, yi + 1)) * sx
      return p + (q - p) * sy
    }
    const H = new Float32Array(size * size), O = new Float32Array(size * size)
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size
      const lump = pn(u, v, 5, 5, 1) * 0.62 + pn(u, v, 11, 11, 2) * 0.30
      const mask = Math.max(0, pn(u, v, 6, 6, 3) - 0.45) * 1.8
      const smear = (pn(u, v, 7, 74, 4) - 0.5) * mask * 0.075
      const pit = Math.max(0, pn(u, v, 62, 62, 5) - 0.87) * -0.40
      const grain = (pn(u, v, 128, 128, 6) - 0.5) * 0.022
      H[y * size + x] = lump * 0.62 + smear + pit + grain
      O[y * size + x] = 0.40 + mask * 0.35
    }
    // 指腹壓痕：橢圓淺坑，內有同心弧紋
    for (let i = 0; i < 15; i++) {
      const cx = hash2(i, 31.7), cy = hash2(i, 57.1), ang = hash2(i, 73.9) * 6.283
      const ra = 0.070 + hash2(i, 11.3) * 0.022, rb = ra * 1.32
      const ca = Math.cos(ang), sa = Math.sin(ang), R = Math.ceil(rb * 1.5 * size)
      const px = Math.round(cx * size), py = Math.round(cy * size)
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
        const a = (dx * ca + dy * sa) / size, b = (-dx * sa + dy * ca) / size
        const e = (a * a) / (ra * ra) + (b * b) / (rb * rb)
        if (e > 2.0) continue
        const m = Math.exp(-e * e * 1.6)
        const k = wrap(py + dy, size) * size + wrap(px + dx, size)
        const bend = Math.hypot(a, (b + rb * 0.55) * 0.72) + Math.sin(a * 60 + i) * 0.0016
        H[k] += -0.075 * m + Math.sin(bend * 6.283 / 0.0135) * 0.010 * m
        O[k] = Math.min(1, O[k] + 0.42 * m)
      }
    }
    const data = new Uint8Array(size * size * 4)
    const enc = (g) => Math.max(0, Math.min(255, Math.round(127.5 + g * 127.5)))
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = y * size + x
      const gx = (H[y * size + wrap(x + 1, size)] - H[y * size + wrap(x - 1, size)]) * size * 0.5
      const gy = (H[wrap(y + 1, size) * size + x] - H[wrap(y - 1, size) * size + x]) * size * 0.5
      data[i * 4] = enc(gx * 0.11)
      data[i * 4 + 1] = enc(gy * 0.11)
      data[i * 4 + 2] = Math.max(0, Math.min(255, Math.round(H[i] * 255)))
      data[i * 4 + 3] = Math.round(O[i] * 255)
    }
    const tex = new THREE.DataTexture(data, size, size)
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping
    tex.magFilter = THREE.LinearFilter
    tex.minFilter = THREE.LinearMipmapLinearFilter
    tex.generateMipmaps = true
    tex.anisotropy = 4
    tex.needsUpdate = true
    return tex
  }
  function createSculptClayMat(THREE, opts) {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0 })
    const o = opts || {}
    const clayTouchTex = makeClayTouchTex(THREE, 512)
    mat.addEventListener('dispose', () => clayTouchTex.dispose())
    const uScale = { value: o.scale !== undefined ? o.scale : 0.92 }
    const uBump = { value: o.bump !== undefined ? o.bump : 0.42 }
    const uGlow = { value: o.glow !== undefined ? o.glow : 0.34 }
    mat.customProgramCacheKey = () => 'clay_sculpt_v1'
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTouch = { value: clayTouchTex }
      sh.uniforms.uTouchScale = uScale
      sh.uniforms.uTouchBump = uBump
      sh.uniforms.uTouchGlow = uGlow
      // 取樣座標與法線都留在物件空間：角色走動時紋理跟著身體，不會滑動
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying highp vec3 vTouchP;\nvarying vec3 vTouchN;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvTouchP = position;\nvTouchN = objectNormal;')
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', [
          '#include <common>',
          'uniform sampler2D uTouch;',
          'uniform float uTouchScale, uTouchBump, uTouchGlow;',
          'uniform mat3 normalMatrix;',
          'varying highp vec3 vTouchP;',
          'varying vec3 vTouchN;',
        ].join('\n'))
        .replace('#include <normal_fragment_maps>', [
          '#include <normal_fragment_maps>',
          '{',
          '  vec3 on = dot(vTouchN, vTouchN) > 1e-6 ? normalize(vTouchN) : vec3(0.0, 1.0, 0.0);',
          '  vec3 w = pow(abs(on), vec3(5.0)); w /= max(1e-4, w.x + w.y + w.z);',
          '  vec3 tp = vTouchP * uTouchScale;',
          '  vec4 tx = texture2D(uTouch, tp.zy + vec2(0.31, 0.17));',
          '  vec4 ty = texture2D(uTouch, tp.xz + vec2(0.73, 0.59));',
          '  vec4 tz = texture2D(uTouch, tp.xy);',
          '  vec2 gx = tx.xy * 2.0 - 1.0, gy = ty.xy * 2.0 - 1.0, gz = tz.xy * 2.0 - 1.0;',
          '  vec3 grad = w.x * vec3(0.0, gx.y, gx.x) + w.y * vec3(gy.x, 0.0, gy.y) + w.z * vec3(gz.x, gz.y, 0.0);',
          '  grad -= on * dot(grad, on);',
          '  normal = normalize(normal - normalMatrix * grad * uTouchBump / max(0.2, length(normalMatrix * on)));',
          '  if (!(dot(normal, normal) > 0.5)) normal = vec3(0.0, 1.0, 0.0);',
          '  float hgt = tx.z * w.x + ty.z * w.y + tz.z * w.z;',
          '  float oil = tx.w * w.x + ty.w * w.y + tz.w * w.z;',
          '  diffuseColor.rgb *= 0.90 + hgt * 0.22;',
          '  roughnessFactor = clamp(roughnessFactor + (0.5 - oil) * 0.34, 0.36, 0.90);',
          '}',
        ].join('\n'))
        // 明暗交界透出暖色：光線在黏土淺層散射
        .replace('#include <lights_fragment_end>', [
          '#include <lights_fragment_end>',
          '#if NUM_DIR_LIGHTS > 0',
          '{',
          '  float nl = dot(normal, directionalLights[0].direction);',
          '  float wrapL = max(0.0, (nl + 0.55) / 1.55) - max(0.0, nl);',
          '  reflectedLight.directDiffuse += max(0.0, wrapL) * uTouchGlow * directionalLights[0].color * RECIPROCAL_PI * diffuseColor.rgb * vec3(1.0, 0.58, 0.42);',
          '}',
          '#endif',
        ].join('\n'))
        .replace('#include <opaque_fragment>', 'outgoingLight = min(outgoingLight, vec3(48.0));\n#include <opaque_fragment>')
    }
    return mat
  }

  // 玩家造型的唯一來源：島嶼與水族館都呼叫這裡，只傳三個主色
  function createPlayerAvatarRig(THREE, coatHex, hairHex, scarfHex) {
    const coarse = Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
    return createSculptedAvatar(THREE, createSculptClayMat(THREE), {
      skin: '#ecc09c', skinWarm: '#df8f6c', blush: '#e07a6c', hair: hairHex, mouth: '#8a3f34',
      coat: coatHex, coatTrim: '#48593a', button: '#c9a36a', scarf: scarfHex, scarfStripe: '#ecd9b4',
      pack: '#6b452c', packTrim: '#8c5f3c', trouser: '#4a4038', boot: '#6a402a', sole: '#33241b',
    }, coarse ? 0.034 : 0.022)
  }
`
