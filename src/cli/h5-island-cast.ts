// 角色名冊：每個人的髮型、體型、服裝與配色只定義在這裡，幸運島與水族館共用
// 重要：全檔位於 String.raw 內，禁止出現反引號或 dollar-brace 插值

export const ISLAND_CAST_JS = String.raw`
  const AVATAR_CAST = {
    me: {
      hairStyle: 'tousled', outfit: 'duffle', shape: {},
      skin: '#ecc09c', skinWarm: '#df8f6c', blush: '#e07a6c', mouth: '#8a3f34', hair: '#4a3324',
      coat: '#566b46', coatTrim: '#48593a', button: '#c9a36a', scarf: '#c97a36', scarfStripe: '#ecd9b4',
      pack: '#6b452c', packTrim: '#8c5f3c', trouser: '#4a4038', boot: '#6a402a', sole: '#33241b',
    },
    // 小橘：雙丸子頭、橘子片髮夾、傘襬外套、斜背小包
    orange: {
      hairStyle: 'buns', outfit: 'bow',
      shape: { girth: -0.012, flare: 1.5, stature: 0.97, eye: 1.1, mouthW: 1.12, smile: 1.35 },
      skin: '#f0c5a4', skinWarm: '#e2906f', blush: '#e8806a', mouth: '#94402f', hair: '#7a3f22',
      coat: '#8c3540', coatTrim: '#ead7b2', button: '#e0a63c', scarf: '#e0a43a', clip: '#ef8f2e',
      pack: '#b8763f', packTrim: '#8a5530', trouser: '#e6d6bb', boot: '#7a3a30', sole: '#3a241d',
    },
    // 阿藍：瘦高、毛線帽、圓框眼鏡、雙排釦外套
    blue: {
      hairStyle: 'beanie', outfit: 'peacoat',
      shape: { girth: -0.018, flare: 0.45, cheek: 0.94, stature: 1.07, mouthW: 0.8, smile: 0.55, browTilt: 0.003 },
      skin: '#e6b692', skinWarm: '#d68a68', blush: '#d98270', mouth: '#83402f', hair: '#4b3324',
      coat: '#2f4a72', coatTrim: '#263d60', button: '#d8b25c', scarf: '#c86842', hat: '#5f8fb8', hatTrim: '#e3d8c2',
      frame: '#2f2622', trouser: '#55504c', boot: '#4a3528', sole: '#271d18',
    },
    // 米粒：矮圓、香菇頭、頭頂稻苗、吊帶褲、飯糰胸章
    rice: {
      hairStyle: 'bowl', outfit: 'overalls',
      shape: { girth: 0.034, flare: 0.55, cheek: 1.09, stature: 0.91, eye: 0.95, mouthW: 0.95, smile: 1.1, browY: -0.030 },
      skin: '#efc6a6', skinWarm: '#e08f70', blush: '#e57f70', mouth: '#8f4034', hair: '#2e211b',
      coat: '#e4d6bd', overall: '#b5793a', button: '#6b4526', scarf: '#4f7596', sprout: '#7fa03f',
      rice: '#efe8da', nori: '#2b3a30', trouser: '#b5793a', boot: '#5e6b4a', sole: '#2d2a22',
    },
  }

  // 髮型：回傳頭部追加的零件
  const AVATAR_HAIR = {
    tousled(kit) {
      const { ell, chain, smin, smax, wobble } = kit.S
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
      return [{ sdf: hair, box: [-0.56, 0.78, -0.56, 0.56, 1.70, 0.50], color: kit.look.hair }]
    },
    buns(kit) {
      const { ell, chain, smin, smax, wobble } = kit.S
      const locks = []
      for (const bx of [-0.21, -0.105, 0.005, 0.11, 0.21]) locks.push([[bx * 0.35, 1.45, 0.04, 0.09], [bx * 0.9, 1.40, 0.27, 0.075], [bx, 1.255, 0.372 - bx * bx * 1.9, 0.050]])
      for (const s of [-1, 1]) {
        locks.push([[s * 0.16, 1.43, 0, 0.10], [s * 0.38, 1.24, 0.075, 0.085], [s * 0.375, 1.00, 0.115, 0.046]])
        locks.push([[s * 0.16, 1.42, -0.06, 0.11], [s * 0.40, 1.20, -0.09, 0.095], [s * 0.355, 0.93, -0.08, 0.055]])
        locks.push([[s * 0.12, 1.40, -0.16, 0.11], [s * 0.29, 1.18, -0.275, 0.100], [s * 0.25, 0.92, -0.235, 0.058]])
        locks.push([[s * 0.05, 1.40, -0.18, 0.11], [s * 0.105, 1.18, -0.375, 0.100], [s * 0.09, 0.91, -0.315, 0.058]])
      }
      const hair = (x, y, z) => {
        let d = ell(x, y, z, 0, 1.17, -0.065, 0.400, 0.345, 0.355)
        d = smax(d, -ell(x, y, z, 0, 0.98, 0.30, 0.35, 0.30, 0.36), 0.05)
        for (const l of locks) d = smin(d, chain(x, y, z, l, 0.03), 0.020)
        return d + wobble(x, y, z, 0.004, 7.7)
      }
      // 丸子：表面螺旋溝痕，像搓成條再盤起來
      const buns = (x, y, z) => {
        let d = 1e3
        for (const s of [-1, 1]) {
          const cx = x - s * 0.275, cy = y - 1.485, cz = z + 0.075
          const spiral = Math.sin(Math.atan2(cz, cx * s) + Math.sqrt(cx * cx + cz * cz) * 58 + cy * 24)
          d = Math.min(d, ell(cx, cy, cz, 0, 0, 0, 0.125, 0.112, 0.122) + spiral * 0.007)
        }
        return d
      }
      // 橘子片髮夾：薄圓片，貼在瀏海側邊朝外
      const n = [0.62, 0.42, 0.66], c = [0.262, 1.345, 0.262]
      const disc = (x, y, z) => {
        const px = x - c[0], py = y - c[1], pz = z - c[2]
        const t = px * n[0] + py * n[1] + pz * n[2]
        const r = Math.sqrt(Math.max(0, px * px + py * py + pz * pz - t * t))
        return smax(r - 0.066, Math.abs(t) - 0.020, 0.018)
      }
      const cream = new kit.THREE.Color('#f6dcae'), rind = new kit.THREE.Color(kit.look.clip)
      const pulp = new kit.THREE.Color('#f7ae4e')
      const slice = (col, x, y, z) => {
        const px = x - c[0], py = y - c[1], pz = z - c[2]
        const t = px * n[0] + py * n[1] + pz * n[2]
        const r = Math.sqrt(Math.max(0, px * px + py * py + pz * pz - t * t))
        const u = px * n[2] - pz * n[0]
        const spoke = Math.abs(Math.sin(Math.atan2(py, u) * 3))
        col.copy(r > 0.054 ? rind : (r > 0.045 || spoke < 0.30 ? cream : pulp))
      }
      return [
        { sdf: hair, box: [-0.56, 0.74, -0.54, 0.56, 1.62, 0.48], color: kit.look.hair },
        { sdf: buns, box: [-0.46, 1.32, -0.26, 0.46, 1.65, 0.10], color: kit.look.hair },
        { sdf: disc, box: [0.17, 1.25, 0.17, 0.36, 1.44, 0.36], color: kit.look.clip, tint: slice, cell: 0.009 },
      ]
    },
    beanie(kit) {
      const { ell, cap, chain, smin, smax, wobble } = kit.S
      const rim = (z) => 1.215 + z * 0.17
      const knit = (x, z, k) => k * Math.cos(Math.atan2(x, z + 0.03) * 24)
      const dome = (x, y, z) => ell(x, y, z, 0, 1.215, -0.035, 0.420, 0.375, 0.395)
      const hat = (x, y, z) => smax(dome(x, y, z) + knit(x, z, 0.0045), rim(z) - y, 0.03) + wobble(x, y, z, 0.004, 2.9)
      const fold = (x, y, z) => smax(dome(x, y, z) - 0.026 + knit(x, z, 0.0075), Math.abs(y - rim(z) - 0.042) - 0.052, 0.04)
      const pom = (x, y, z) => ell(x, y, z, 0.01, 1.645, -0.055, 0.098, 0.092, 0.098) + 0.010 * Math.sin(x * 62) * Math.sin(y * 58) * Math.sin(z * 60)
      const locks = [
        [[-0.20, 1.28, 0.27, 0.07], [-0.06, 1.262, 0.352, 0.058], [0.075, 1.195, 0.372, 0.026]],
        [[0.04, 1.29, 0.31, 0.07], [0.185, 1.250, 0.318, 0.055], [0.270, 1.150, 0.282, 0.024]],
        [[-0.16, 1.28, 0.28, 0.07], [-0.265, 1.225, 0.262, 0.050], [-0.320, 1.120, 0.220, 0.022]],
      ]
      for (const s of [-1, 1]) locks.push([[s * 0.35, 1.24, 0.07, 0.07], [s * 0.378, 1.15, 0.095, 0.045], [s * 0.372, 1.06, 0.115, 0.022]])
      for (const bx of [-0.27, -0.14, 0.0, 0.13, 0.26]) {
        const bz = -Math.sqrt(0.125 - bx * bx)
        locks.push([[bx, 1.20, bz + 0.03, 0.085], [bx * 1.06, 1.06, bz - 0.01, 0.075], [bx * 1.0, 0.925 + Math.abs(bx) * 0.12, bz + 0.045, 0.034]])
      }
      const hair = (x, y, z) => {
        let d = 1e3
        for (const l of locks) d = smin(d, chain(x, y, z, l, 0.03), 0.022)
        return d
      }
      const ez = kit.S.frontZ(kit.face, 0.142, 1.085) + 0.030
      const glasses = (x, y, z) => {
        const ax = Math.abs(x)
        const q = Math.sqrt((ax - 0.142) * (ax - 0.142) + (y - 1.082) * (y - 1.082)) - 0.090
        const lz = z - (ez - Math.max(0, ax - 0.142) * 0.30)
        let d = Math.sqrt(q * q + lz * lz) - 0.0115
        d = Math.min(d, cap(x, y, z, [-0.056, 1.098, ez + 0.004], [0.056, 1.098, ez + 0.004], 0.0105, 0.0105))
        const s = x < 0 ? -1 : 1
        return Math.min(d, chain(x, y, z, [[s * 0.230, 1.095, ez - 0.026, 0.0105], [s * 0.338, 1.100, 0.235, 0.0105], [s * 0.396, 1.112, 0.07, 0.0105]], 0.004))
      }
      return [
        { sdf: hair, box: [-0.50, 0.84, -0.50, 0.50, 1.40, 0.46], color: kit.look.hair },
        { sdf: hat, box: [-0.50, 1.08, -0.50, 0.50, 1.66, 0.44], color: kit.look.hat },
        { sdf: fold, box: [-0.52, 1.06, -0.52, 0.52, 1.44, 0.46], color: kit.look.hat, cell: kit.thin },
        { sdf: pom, box: [-0.13, 1.51, -0.20, 0.15, 1.78, 0.09], color: kit.look.hatTrim, cell: kit.thin },
        { sdf: glasses, box: [-0.44, 0.96, -0.02, 0.44, 1.20, 0.46], color: kit.look.frame, cell: 0.0095 },
      ]
    },
    bowl(kit) {
      const { ell, chain, smin, smax, wobble } = kit.S
      const hair = (x, y, z) => {
        const a = Math.abs(Math.atan2(x, z + 0.02))
        const t = Math.max(0, Math.min(1, (a - 0.75) / 1.5)), e = t * t * (3 - 2 * t)
        const edge = 1.236 - 0.245 * e + 0.010 * Math.sin(a * 9)
        let d = ell(x, y, z, 0, 1.155, -0.020, 0.428, 0.368, 0.408)
        // 垂直髮痕，愈靠近髮尾愈深
        d += 0.0075 * Math.cos(Math.atan2(x, z + 0.02) * 17) * Math.max(0, Math.min(1, (1.46 - y) / 0.25))
        return smax(d, edge - y, 0.045) + wobble(x, y, z, 0.004, 9.1)
      }
      const sprout = (x, y, z) => {
        let d = chain(x, y, z, [[0.0, 1.49, -0.03, 0.017], [0.012, 1.575, -0.025, 0.014], [0.0, 1.625, -0.02, 0.012]], 0.01)
        d = smin(d, chain(x, y, z, [[0.0, 1.61, -0.02, 0.014], [0.065, 1.675, -0.01, 0.030], [0.135, 1.680, 0.0, 0.008]], 0.02), 0.012)
        return smin(d, chain(x, y, z, [[0.0, 1.61, -0.02, 0.014], [-0.055, 1.655, -0.03, 0.026], [-0.110, 1.650, -0.035, 0.007]], 0.02), 0.012)
      }
      return [
        { sdf: hair, box: [-0.50, 0.88, -0.50, 0.50, 1.60, 0.46], color: kit.look.hair },
        { sdf: sprout, box: [-0.16, 1.42, -0.10, 0.18, 1.75, 0.08], color: kit.look.sprout, cell: kit.tiny },
      ]
    },
  }

  // 服裝：第一件必為領口（會在下巴投出接觸陰影）
  const AVATAR_OUTFIT = {
    duffle(kit) {
      const { ell, cap, chain, smin, smax, wobble } = kit.S
      const { coatZ, look, thin } = kit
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
      const scarfTint = (c, x, y, z) => {
        if (z > 0.2 && y < 0.55 && y > 0.515) c.set(look.scarfStripe)
      }
      return [
        { sdf: scarf, box: [-0.34, 0.36, -0.34, 0.34, 0.97, 0.38], color: look.scarf, tint: scarfTint, cell: thin },
        { sdf: pockets, box: [-0.27, 0.28, 0.12, 0.27, 0.47, 0.38], color: look.coatTrim, cell: thin },
        { sdf: buttons, box: [0.0, 0.28, 0.18, 0.10, 0.60, 0.38], color: look.button, cell: thin * 0.6 },
        { sdf: pack, box: [-0.24, 0.24, -0.48, 0.24, 0.70, -0.15], color: look.pack },
        { sdf: flap, box: [-0.25, 0.42, -0.48, 0.25, 0.72, -0.14], color: look.packTrim, cell: thin },
        { sdf: straps, box: [-0.27, 0.44, -0.29, 0.27, 0.80, 0.26], color: look.packTrim, cell: thin },
      ]
    },
    bow(kit) {
      const { ell, cap, chain, smin, smax } = kit.S
      const { coat, coatZ, look, thin, tiny } = kit
      // 圓領：前方開口的扁環
      const collar = (x, y, z) => {
        const rr = Math.sqrt(x * x + z * z * 1.12)
        const q = (rr - 0.215) / 0.078, w = (y - 0.728 + (rr - 0.215) * 0.62) / 0.034
        let d = (Math.sqrt(q * q + w * w) - 1) * 0.034
        if (z > 0) d = smax(d, 0.022 - Math.abs(x) - Math.max(0, 0.76 - y) * 0.25, 0.02)
        return d
      }
      const bz = coatZ(0, 0.665) + 0.062
      const bow = (x, y, z) => {
        let d = ell(x, y, z, 0, 0.675, bz + 0.012, 0.036, 0.034, 0.032)
        for (const s of [-1, 1]) {
          let w = chain(x, y, z, [[s * 0.03, 0.675, bz, 0.024], [s * 0.115, 0.702, bz - 0.010, 0.050], [s * 0.128, 0.652, bz - 0.014, 0.044]], 0.03)
          w = smax(w, -ell(x, y, z, s * 0.105, 0.678, bz + 0.045, 0.034, 0.020, 0.030), 0.015)
          d = smin(d, w, 0.012)
          d = smin(d, chain(x, y, z, [[s * 0.015, 0.655, bz, 0.022], [s * 0.052, 0.590, bz + 0.006, 0.024], [s * 0.070, 0.535, bz + 0.016, 0.019]], 0.015), 0.012)
        }
        return d
      }
      const hemBand = (x, y, z) => smax(coat(x, y, z) - 0.013, Math.abs(y - 0.262) - 0.024, 0.020)
      const btn = [0.46, 0.36].map((by) => [0, by, coatZ(0, by)])
      const buttons = (x, y, z) => Math.min(...btn.map((b) => ell(x, y, z, b[0], b[1], b[2] + 0.006, 0.028, 0.028, 0.016)))
      // 斜背帶貼著外套走，包包落在左後腰
      const on = (x, y) => [x, y, coatZ(x, y) + 0.010, 0.017]
      const strapPts = [[0.150, 0.725, -0.10, 0.017], [0.165, 0.735, 0.06, 0.017], on(0.130, 0.63), on(0.085, 0.59), on(0.035, 0.55), on(-0.02, 0.51), on(-0.08, 0.465), on(-0.14, 0.425), on(-0.20, 0.39), [-0.285, 0.36, 0.09, 0.017], [-0.315, 0.345, -0.03, 0.017], [-0.235, 0.345, -0.21, 0.017]]
      const strapBack = [[0.150, 0.725, -0.10, 0.017], [0.075, 0.60, -0.215, 0.017], [-0.055, 0.46, -0.262, 0.017], [-0.150, 0.37, -0.285, 0.017]]
      const strap = (x, y, z) => Math.min(chain(x, y, z, strapPts, 0.012), chain(x, y, z, strapBack, 0.012))
      const bag = (x, y, z) => ell(x, y, z, -0.165, 0.330, -0.330, 0.118, 0.100, 0.066)
      const lid = (x, y, z) => smax(ell(x, y, z, -0.165, 0.335, -0.334, 0.130, 0.110, 0.078), 0.340 - y, 0.02)
      return [
        { sdf: collar, box: [-0.33, 0.62, -0.32, 0.33, 0.83, 0.32], color: look.coatTrim, cell: thin },
        { sdf: bow, box: [-0.21, 0.48, 0.12, 0.21, 0.79, 0.46], color: look.scarf, cell: thin },
        { sdf: hemBand, box: [-0.50, 0.19, -0.48, 0.50, 0.33, 0.48], color: look.coatTrim, cell: thin },
        { sdf: buttons, box: [-0.06, 0.30, 0.16, 0.06, 0.52, 0.42], color: look.button, cell: tiny },
        { sdf: strap, box: [-0.36, 0.29, -0.36, 0.24, 0.80, 0.38], color: look.packTrim, cell: thin },
        { sdf: bag, box: [-0.32, 0.20, -0.43, -0.02, 0.46, -0.22], color: look.pack, cell: thin },
        { sdf: lid, box: [-0.33, 0.28, -0.45, 0.0, 0.48, -0.22], color: look.packTrim, cell: thin },
      ]
    },
    peacoat(kit) {
      const { ell, cap, smin, smax, wobble } = kit.S
      const { coatZ, look, thin, tiny } = kit
      const snood = (x, y, z) => {
        const a = Math.atan2(x, z), rr = Math.sqrt(x * x + z * z * 1.10)
        const ring = (cy, R, r, ph) => {
          const yy = cy - 0.020 * Math.cos(a) + 0.010 * Math.sin(a * 3 + ph)
          return Math.sqrt((rr - R) * (rr - R) + (y - yy) * (y - yy) * 0.8) - r * (1 + 0.07 * Math.sin(a * 9 + ph))
        }
        return smin(ring(0.728, 0.208, 0.060, 0.6), ring(0.800, 0.190, 0.052, 2.6), 0.020)
      }
      // 翻領：左右兩片斜貼在胸前
      const lapel = (x, y, z) => {
        let d = 1e3
        for (const s of [-1, 1]) {
          const z0 = coatZ(s * 0.10, 0.63), z1 = coatZ(s * 0.05, 0.50)
          d = Math.min(d, cap(x, y, z, [s * 0.125, 0.650, z0 - 0.010], [s * 0.048, 0.500, z1 - 0.004], 0.046, 0.016))
        }
        return d
      }
      const btn = []
      for (const by of [0.450, 0.365, 0.280]) for (const bx of [-0.068, 0.068]) btn.push([bx, by, coatZ(bx, by)])
      const buttons = (x, y, z) => {
        let d = 1e3
        for (const b of btn) d = Math.min(d, ell(x, y, z, b[0], b[1], b[2] + 0.005, 0.024, 0.024, 0.015))
        return d
      }
      const pz = [coatZ(0.165, 0.345), coatZ(-0.165, 0.345)]
      const pockets = (x, y, z) => {
        const s = x < 0 ? -1 : 1, q = pz[s > 0 ? 0 : 1]
        return cap(x, y, z, [s * 0.128, 0.362, q + 0.006], [s * 0.212, 0.332, q - 0.040], 0.022, 0.022)
      }
      const belt = (x, y, z) => smax(kit.coat(x, y, z) - 0.012, Math.max(Math.abs(y - 0.405) - 0.024, z + 0.06), 0.016)
      return [
        { sdf: snood, box: [-0.34, 0.60, -0.34, 0.34, 0.93, 0.34], color: look.scarf, cell: thin },
        { sdf: lapel, box: [-0.20, 0.46, 0.08, 0.20, 0.72, 0.34], color: look.coatTrim, cell: thin },
        { sdf: buttons, box: [-0.12, 0.23, 0.12, 0.12, 0.50, 0.36], color: look.button, cell: tiny },
        { sdf: pockets, box: [-0.26, 0.28, 0.06, 0.26, 0.41, 0.34], color: look.coatTrim, cell: thin },
        { sdf: belt, box: [-0.36, 0.35, -0.36, 0.36, 0.46, 0.02], color: look.coatTrim, cell: thin },
      ]
    },
    overalls(kit) {
      const { ell, cap, chain, smin, smax } = kit.S
      const { coat, coatZ, look, thin, tiny } = kit
      const kerchief = (x, y, z) => {
        const a = Math.atan2(x, z), rr = Math.sqrt(x * x + z * z * 1.08)
        const yy = 0.755 - 0.030 * Math.cos(a)
        let d = Math.sqrt((rr - 0.222) * (rr - 0.222) + (y - yy) * (y - yy) * 0.8) - 0.052 * (1 + 0.06 * Math.sin(a * 7))
        const kz = coatZ(0, 0.67) + 0.026
        d = smin(d, ell(x, y, z, 0, 0.700, kz, 0.042, 0.036, 0.034), 0.02)
        for (const s of [-1, 1]) d = smin(d, chain(x, y, z, [[s * 0.012, 0.690, kz, 0.022], [s * 0.062, 0.640, kz - 0.004, 0.030], [s * 0.098, 0.610, kz - 0.016, 0.012]], 0.015), 0.014)
        return d
      }
      const overall = (x, y, z) => {
        const shell = coat(x, y, z) - 0.015
        let d = smax(shell, y - 0.435, 0.022)
        d = smin(d, smax(shell - 0.002, Math.max(Math.abs(x) - 0.135, y - 0.600, 0.06 - z), 0.022), 0.012)
        // 褲襠分線
        return smax(d, -cap(x, y, z, [0, 0.175, -0.45], [0, 0.175, 0.45], 0.058, 0.058), 0.03)
      }
      const fz = coatZ(0.105, 0.585) + 0.014
      // 背後沿衣服表面取點，否則中段會沉進布料
      const strapBack = [[0.160, 0.745, -0.02], [0.158, 0.730, -0.12]].concat([[0.148, 0.66], [0.135, 0.60], [0.120, 0.53], [0.105, 0.46], [0.092, 0.40]].map(([bx, by]) => [bx, by, -coatZ(bx, by) - 0.008]))
      const straps = (x, y, z) => {
        const s = x < 0 ? -1 : 1
        return Math.min(
          chain(x, y, z, [[s * 0.108, 0.575, fz, 0.022], [s * 0.150, 0.705, 0.130, 0.022], [s * 0.160, 0.745, -0.02, 0.022]], 0.015),
          chain(x, y, z, strapBack.map((q) => [s * q[0], q[1], q[2], 0.022]), 0.015),
        )
      }
      const buttons = (x, y, z) => ell(Math.abs(x), y, z, 0.108, 0.572, fz + 0.022, 0.025, 0.025, 0.014)
      // 飯糰胸章
      const rz = coatZ(0, 0.505) + 0.022
      const onigiri = (x, y, z) => {
        const tri = chain(x, y, z, [[0, 0.532, rz, 0.024], [0.036, 0.480, rz, 0.024], [-0.036, 0.480, rz, 0.024], [0, 0.532, rz, 0.024]], 0.01)
        return smin(tri, ell(x, y, z, 0, 0.500, rz, 0.036, 0.034, 0.024), 0.02)
      }
      const nori = (x, y, z) => smax(onigiri(x, y, z) - 0.004, Math.max(Math.abs(x) - 0.019, y - 0.488), 0.006)
      return [
        { sdf: kerchief, box: [-0.36, 0.57, -0.36, 0.36, 0.87, 0.40], color: look.scarf, cell: thin },
        { sdf: overall, box: [-0.48, 0.12, -0.46, 0.48, 0.66, 0.46], color: look.overall },
        { sdf: straps, box: [-0.21, 0.34, -0.38, 0.21, 0.80, 0.36], color: look.overall, cell: thin },
        { sdf: buttons, box: [-0.16, 0.52, 0.16, 0.16, 0.62, 0.40], color: look.button, cell: tiny },
        { sdf: onigiri, box: [-0.09, 0.43, 0.18, 0.09, 0.58, 0.42], color: look.rice, cell: tiny },
        { sdf: nori, box: [-0.05, 0.43, 0.18, 0.05, 0.51, 0.42], color: look.nori, cell: 0.009 },
      ]
    },
  }

  // 角色塑形：座標單位沿用舊版（腳底 y=0，頭頂約 y=1.5），由 bodyRig 統一放大
  function createSculptedAvatar(THREE, mat, look, cell, baked) {
    const P = Object.assign({ girth: 0, flare: 1, cheek: 1, stature: 1, eye: 1, mouthW: 1, smile: 1, browTilt: 0, browY: 0 }, look.shape)
    const S = createClaySculptor(THREE)
    const { ell, cap, chain, smin, smax, wobble } = S
    const thin = cell * 0.72
    // 依呼叫順序重用捏好的頂點資料；不同場景各自建立 BufferGeometry，釋放時互不影響
    let bakeIdx = 0
    const sculpt = (parts, pivot, size, near) => {
      const i = bakeIdx++
      if (!baked[i]) baked[i] = S.bake(parts, pivot, size, near)
      return S.toGeometry(baked[i])
    }

    // ── 頭 ──
    const face = (x, y, z) => {
      let d = ell(x, y, z, 0, 1.10, 0, 0.375, 0.345, 0.345)
      d = smin(d, ell(x, y, z, -0.165 * P.cheek, 1.00, 0.13, 0.19 * P.cheek, 0.155 * P.cheek, 0.175), 0.14)
      d = smin(d, ell(x, y, z, 0.172 * P.cheek, 0.995, 0.13, 0.19 * P.cheek, 0.155 * P.cheek, 0.175), 0.14)
      d = smin(d, ell(x, y, z, 0, 1.035, 0.352, 0.046, 0.038, 0.040), 0.035)
      for (const s of [-1, 1]) {
        d = smin(d, ell(x, y, z, s * 0.385, 1.07, -0.01, 0.058, 0.088, 0.060), 0.045)
        d = smax(d, -ell(x, y, z, s * 0.425, 1.07, 0.035, 0.030, 0.048, 0.034), 0.03)
      }
      d = smin(d, cap(x, y, z, [0, 0.70, 0], [0, 0.90, 0], 0.13, 0.14), 0.06)
      return d + wobble(x, y, z, 0.004, 1.3)
    }
    // 眉毛：中段最高的柔和弧線，左右高低略不同
    const browPts = [-1, 1].map((s) => [[0.092, 1.214], [0.142, 1.224], [0.194, 1.200]].map((q, i) => {
      const bx = s * q[0], by = q[1] + (s > 0 ? 0.008 : 0) + (i - 1) * P.browTilt + P.browY
      return [bx, by, S.frontZ(face, bx, by), i === 1 ? 0.0165 : 0.011]
    }))
    const brow = (x, y, z) => Math.min(chain(x, y, z, browPts[0], 0.01), chain(x, y, z, browPts[1], 0.01))
    const mouthPts = [-0.052, -0.026, 0, 0.026, 0.052].map((m0) => {
      const mx = m0 * P.mouthW, my = 0.952 + m0 * m0 * 7.5 * P.smile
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
      let r = 0.225 + P.girth + 0.085 * Math.sin(Math.min(1, t * 1.2) * Math.PI) * 0.55 + flare * 0.095 * P.flare
      r += flare * 0.016 * Math.sin(a * 7 + 0.8) + 0.004 * Math.sin(a * 3 + y * 11)
      let d = (rr - r) * 0.86
      d = smax(d, y - 0.735, 0.10)
      d = smax(d, 0.205 + 0.008 * Math.sin(a * 5) - y, 0.045)
      d = smin(d, ell(x, y, z, -0.20 - P.girth * 0.7, 0.645, 0, 0.115, 0.085, 0.105), 0.07)
      d = smin(d, ell(x, y, z, 0.20 + P.girth * 0.7, 0.645, 0, 0.115, 0.085, 0.105), 0.07)
      // 下襬捲邊與前襟壓痕
      const hem = Math.sqrt(Math.pow(rr - r - 0.002, 2) + Math.pow(y - 0.243, 2)) - 0.024
      d = smin(d, hem, 0.018)
      // 前襟壓痕沿外套表面走，並在下襬前收掉，避免挖穿捲邊
      if (z > 0) d = smax(d, 0.012 - Math.max(0, 0.31 - y) * 0.6 - Math.sqrt((x - 0.008) * (x - 0.008) + (rr - r) * (rr - r)), 0.02)
      return d + wobble(x, y, z, 0.005, 2.2)
    }
    const coatZ = (x, y) => S.frontZ(coat, x, y)
    // ── 手、腳 ──
    const dx = P.girth * 0.85
    const sleeve = (s) => (x0, y, z) => {
      const x = x0 - s * dx
      let d = chain(x, y, z, [[s * 0.235, 0.655, 0, 0.082], [s * 0.325, 0.535, 0.015, 0.082], [s * 0.360, 0.425, 0.050, 0.078]], 0.03)
      d = smin(d, ell(x, y, z, s * 0.362, 0.412, 0.054, 0.094, 0.034, 0.090), 0.014)
      return d + wobble(x, y, z, 0.004, 6 + s)
    }
    const hand = (s) => (x0, y, z) => {
      const x = x0 - s * dx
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

    const brows = look.hairStyle === 'buns' ? [] : [{ sdf: brow, box: [-0.26, 1.09, 0.16, 0.26, 1.31, 0.44], color: look.hair, cell: thin * 0.6 }]
    const kit = { THREE, S, P, look, cell, thin, face, coat, coatZ, tiny: Math.max(0.011, thin * 0.6) }
    const headParts = AVATAR_HAIR[look.hairStyle](kit)
    const wear = AVATAR_OUTFIT[look.outfit](kit)
    mk(sculpt([
      { sdf: face, box: [-0.52, 0.50, -0.42, 0.52, 1.50, 0.46], color: look.skin, tint: skinTint },
      { sdf: mouth, box: [-0.10, 0.92, 0.20, 0.10, 1.01, 0.43], color: look.mouth, cell: thin * 0.4 },
    ].concat(brows, headParts), NECK, cell, [wear[0].sdf]), headRig, 0, 0, 0)

    const w = P.girth
    mk(sculpt([
      { sdf: coat, box: [-0.46 - w, 0.14, -0.44 - w, 0.46 + w, 0.80, 0.44 + w], color: look.coat },
    ].concat(wear), [0, 0, 0], cell, [face, shoulderOnly(sleeve(-1)), shoulderOnly(sleeve(1))]), bodyRig, 0, 0, 0)

    const limbs = {}
    for (const s of [-1, 1]) {
      const k = s < 0 ? 'L' : 'R'
      const lo = (a, b) => Math.min(s * a, s * b), hi = (a, b) => Math.max(s * a, s * b)
      const sh = [s * (0.235 + dx), 0.655, 0]
      limbs['arm' + k] = mk(sculpt([
        { sdf: sleeve(s), box: [lo(0.10, 0.50 + dx), 0.28, -0.15, hi(0.10, 0.50 + dx), 0.78, 0.20], color: look.coat },
        { sdf: hand(s), box: [lo(0.20, 0.48 + dx), 0.24, -0.02, hi(0.20, 0.48 + dx), 0.44, 0.19], color: look.skin, cell: thin },
      ], sh, cell, [shoulderOnly(coat)]), bodyRig, sh[0], sh[1], sh[2])
      // 樞紐在髖部；走路程式以 z=0.04 為站立基準
      limbs['leg' + k] = mk(sculpt([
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
      eye.scale.set(0.92 * P.eye, 1.18 * P.eye, 0.62)
      eye.position.set(ex, ey - NECK[1], ez - 0.004)
      eye.rotation.y = s * 0.36
      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.0145, 10, 8), shineMat)
      shine.position.set(ex - 0.014, ey - NECK[1] + 0.024, ez + 0.022)
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.007, 8, 6), shineMat)
      glint.position.set(ex + 0.016, ey - NECK[1] - 0.022, ez + 0.022)
      eyes.add(eye, shine, glint)
    }
    headRig.add(eyes)
    // 身高差做在內層，外層 bodyRig 的縮放由各場景的走路程式控制
    const outer = new THREE.Group()
    bodyRig.scale.setScalar(P.stature)
    outer.add(bodyRig)
    return { bodyRig: outer, headRig, eyes, armL: limbs.armL, armR: limbs.armR, legL: limbs.legL, legR: limbs.legR, legRestY: 0.30 }
  }

  // 黏土偶步態（兩個場景共用）：偶不會彈也不會拉伸，只換腳、移重心；
  // 姿勢逐格停拍，每個步行週期 CLAY_POSES 格，位移仍維持平滑
  const CLAY_POSES = 8
  function applyClayGait(av, phase, moving, dt, amp) {
    const k = 1 - Math.exp(-Math.min(0.1, dt || 0.016) * 16)
    av.gaitMix = (av.gaitMix || 0) + ((moving ? 1 : 0) - (av.gaitMix || 0)) * k
    av.waveMix = (av.waveMix || 0) + ((av.waveTimer > 0 ? 1 : 0) - (av.waveMix || 0)) * k
    const a = (av.gaitMix < 0.02 ? 0 : av.gaitMix) * (amp === undefined ? 1 : amp)
    const step = Math.PI * 2 / CLAY_POSES
    const held = Math.floor(phase / step + 1e-4) * step
    const s = Math.sin(held), c = Math.cos(held)
    // 舊版短腿沒有髖部樞紐，只能靠平移跨步
    const jointed = av.legRestY > 0.2
    const slide = jointed ? 0.045 : 0.11, swing = jointed ? 0.34 : 0.12
    av.legL.position.z = 0.04 + s * slide * a
    av.legR.position.z = 0.04 - s * slide * a
    av.legL.rotation.x = -s * swing * a
    av.legR.rotation.x = s * swing * a
    // 往前跨的那隻腳離地；雙腳張開時略抬，免得鞋尖插進地面
    const spread = Math.abs(s) * 0.045
    av.legL.position.y = av.legRestY + (spread + Math.max(0, c) * 0.05) * a
    av.legR.position.y = av.legRestY + (spread + Math.max(0, -c) * 0.05) * a
    // 重心壓向支撐腳，頭部反向補正
    av.bodyRig.position.y = Math.abs(c) * 0.018 * a
    av.bodyRig.rotation.z = -c * 0.050 * a
    av.bodyRig.rotation.x = 0.030 * a
    if (av.headRig) av.headRig.rotation.z = c * 0.030 * a
    // 手與同側的腳反向擺動
    av.armL.rotation.x = s * 0.38 * a
    av.armR.rotation.x = -s * 0.38 * a * (1 - av.waveMix) - 2.05 * av.waveMix
    if (av.shadow) av.shadow.scale.set(1, 1, 1)
  }

  // 兩個場景唯一的角色入口：role 為 AVATAR_CAST 的鍵；主角用較細的網格
  function createCastAvatarRig(THREE, role) {
    const look = AVATAR_CAST[role]
    if (!look) throw new Error('unknown avatar role: ' + role)
    const coarse = Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
    const cell = role === 'me' ? 0.025 : 0.029
    const size = coarse ? 0.036 : cell
    // 島嶼與水族館是兩包獨立腳本，靠 window 共用，進第二個場景時不必重捏
    const cache = window.__CLAY_CAST_CACHE__ || (window.__CLAY_CAST_CACHE__ = {})
    const key = role + '@' + size
    return createSculptedAvatar(THREE, createSculptClayMat(THREE), look, size, cache[key] || (cache[key] = []))
  }
`
