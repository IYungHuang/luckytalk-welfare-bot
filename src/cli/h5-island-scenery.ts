// 島上景物的黏土塑形：樹、草緣、卵石、踏腳石板、花草、蘑菇、荷葉與蓮花；與角色用同一套塑形引擎（h5-island-sculpt.ts）
// 每種只捏 2–3 款，擺放時靠縮放、旋轉與配色變化
// 重要：全檔位於 String.raw 內，禁止出現反引號或 dollar-brace 插值

export const ISLAND_SCENERY_JS = String.raw`
  function createClayScenery(THREE) {
    const S = createClaySculptor(THREE)
    const { ell, cap, chain, smin, smax, wobble } = S
    const ORIGIN = [0, 0, 0]
    function bakeShape(parts, cell) {
      const steps = S.shapeSteps(parts, ORIGIN, cell, null)
      let r = steps.next()
      while (!r.done) r = steps.next()
      return r.value
    }

    // ── 散件：半徑約 1 的底形，由 ClayYard 併入大網格並上色 ──
    // 拇指往下按的淺坑，深淺與位置每款不同
    const dent = (x, y, z, d, list) => {
      for (const q of list) d = smax(d, -ell(x, y, z, q[0], q[1], q[2], q[3], q[3] * 0.8, q[3]), 0.16)
      return d
    }
    const LOOSE = {
      bush: [
        [[0.35, 0.98, 0.25, 0.30], [-0.55, 0.80, -0.2, 0.26]],
        [[-0.2, 1.02, 0.35, 0.34], [0.72, 0.66, -0.3, 0.28]],
        [[0.05, 1.04, -0.35, 0.28], [-0.62, 0.70, 0.45, 0.30]],
      ].map((dents, i) => ({
        cell: 0.24,
        sdf: (x, y, z) => {
          let d = ell(x, y, z, 0, 0, 0, 0.98, 0.96, 0.98)
          d = smin(d, ell(x, y, z, 0.42 - i * 0.4, 0.22, 0.45, 0.56, 0.60, 0.56), 0.12)
          return dent(x, y, z, d, dents) + wobble(x * 0.5, y * 0.5, z * 0.5, 0.05, 3 + i * 5)
        },
      })),
      pebble: [
        [[0.3, 1.0, 0.2, 0.30]], [[-0.4, 0.92, -0.2, 0.34]], [[0.1, 0.95, -0.5, 0.28]],
      ].map((dents, i) => ({
        cell: 0.30,
        sdf: (x, y, z) => dent(x, y, z, ell(x, y, z, 0, 0, 0, 1.0, 0.98, 1.0), dents) + wobble(x * 0.45, y * 0.45, z * 0.45, 0.10, 11 + i * 7),
      })),
      // 石板：頂面固定在 y=1，厚度由擺放時的縮放決定，腳印與踩踏高度才對得上
      slab: [0, 1, 2].map((i) => ({
        cell: 0.21,
        sdf: (x, y, z) => {
          const a = Math.atan2(z, x)
          const rim = 1.0 + 0.045 * Math.sin(a * 3 + i * 2.1) + 0.030 * Math.sin(a * 5 - i)
          const d = Math.hypot(x, z) - rim
          return smax(smax(d, (y - 0.98) * 0.30, 0.13), (-1 - y) * 0.30, 0.06)
        },
        box: [-1.25, -1.6, -1.25, 1.25, 1.7, 1.25],
      })),
      // 葉片：葉柄在原點、朝 +y 長 2 單位，葉面朝 -z、葉尖往 +z 垂；厚度放大 2.4 倍捏，擺放時壓回來
      leaf: [0, 1, 2].map((i) => ({
        cell: 0.21,
        sdf: (x, y, z) => {
          const u = x - 0.10 * Math.sin(y * 1.5 + i * 2.1), w = z - y * y * (0.16 + i * 0.05)
          let d = chain(u, y, w, [[0, 0.02, 0, 0.13], [0, 0.72, 0, 0.44], [0, 1.30, 0, 0.32], [0, 1.88, 0, 0.09]], 0.10)
          d = smax(d, Math.abs(w) - 0.24, 0.12)
          return smax(d, -cap(u, y, w, [0, 0.25, -0.30], [0, 1.60, -0.28], 0.13, 0.08), 0.06)
        },
        box: [-0.75, -0.30, -0.70, 0.75, 2.30, 1.85],
      })),
      // 五瓣小花，花面朝 +z，半徑約 1；花心另放 button
      blossom: [0, 1].map((i) => ({
        cell: 0.17,
        sdf: (x, y, z) => {
          let d = 1e3
          for (let k = 0; k < 5; k++) {
            const a = (k / 5) * Math.PI * 2 + 0.3 + 0.10 * Math.sin(k * 2.7 + i), c = Math.cos(a), s = Math.sin(a)
            const u = x * c + y * s, v = y * c - x * s, w = z - u * u * 0.34
            d = smin(d, smax(cap(u, v, w * 0.9, [0.16, 0, 0], [0.68 + 0.05 * Math.sin(k * 3 + i), 0, 0], 0.17, 0.335), Math.abs(w) - 0.17, 0.10), 0.035)
          }
          return d
        },
        box: [-1.25, -1.25, -0.35, 1.25, 1.25, 0.80],
      })),
      button: [{ cell: 0.36, sdf: (x, y, z) => ell(x, y, z, 0, 0, 0, 1, 1, 1), box: [-1.4, -1.4, -1.4, 1.4, 1.4, 1.4] }],
      // 花梗：底在原點、高 1；橫向放大 8 倍捏
      stem: [{ cell: 0.17, sdf: (x, y, z) => smax(Math.hypot(x - 0.5 * Math.sin(y * 2.6), z) - 0.42 + y * 0.08, Math.abs(y - 0.5) * 1.0 - 0.52, 0.06), box: [-0.7, -0.25, -0.7, 1.2, 1.25, 0.7] }],
      // 花槽：長邊沿 z（長寬比 2:1），上寬下窄、槽口一圈厚邊，中間挖空放土
      trough: [0, 1].map((i) => ({
        cell: 0.17,
        sdf: (x, y, z) => {
          const slab = (hx, hz, r) => {
            const u = Math.abs(x) - hx + r, v = Math.abs(z) - hz + r
            return Math.hypot(Math.max(u, 0), Math.max(v, 0)) + Math.min(Math.max(u, v), 0) - r
          }
          let d = smax(slab(0.80 + y * 0.10, 1.80 + y * 0.10, 0.30), Math.abs(y) - 0.95, 0.16)
          d = smin(d, smax(slab(0.98, 1.98, 0.34), Math.abs(y - 0.72) - 0.22, 0.14), 0.06)
          d = smax(d, -smax(slab(0.62, 1.62, 0.24), 0.42 - y, 0.08), 0.08)
          return d + wobble(x * 0.7, y * 0.7, z * 0.7, 0.035, 5 + i * 3)
        },
        box: [-1.25, -1.20, -2.25, 1.25, 1.20, 2.25],
      })),
      // 蘑菇傘：傘緣往內捲，頂上各按一下；傘柄底部略胖
      mushcap: [0, 1].map((i) => ({
        cell: 0.15,
        sdf: (x, y, z) => {
          let d = ell(x, y, z, 0, 0, 0, 1.0, 0.82, 1.0)
          d = smax(d, -0.10 - y + 0.05 * Math.sin(Math.atan2(z, x) * 3 + i), 0.16)
          d = smax(d, -ell(x, y, z, 0, -0.22, 0, 0.72, 0.26, 0.72), 0.08)
          return smax(d, -ell(x, y, z, 0.42 - i * 0.8, 0.78, 0.30, 0.30, 0.20, 0.30), 0.14) + wobble(x * 0.6, y * 0.6, z * 0.6, 0.04, 2 + i * 4)
        },
        box: [-1.25, -0.40, -1.25, 1.25, 1.10, 1.25],
      })),
      mushstem: [{ cell: 0.17, sdf: (x, y, z) => chain(x, y, z, [[0, 0.24, 0, 0.46], [0.05, 0.90, 0, 0.32], [0, 1.60, 0, 0.36]], 0.10), box: [-0.70, -0.45, -0.70, 0.70, 2.15, 0.70] }],
    }
    // 崖邊藤蔓離鏡頭遠又數量多，格子略粗
    LOOSE.leafFar = LOOSE.leaf.map((q) => ({ ...q, cell: 0.25 }))
    LOOSE.blossomFar = LOOSE.blossom.map((q) => ({ ...q, cell: 0.19 }))
    const loose = {}
    function looseGeo(kind, i) {
      const n = i % LOOSE[kind].length, key = kind + n
      if (!loose[key]) {
        const def = LOOSE[kind][n]
        const shape = bakeShape([{ sdf: def.sdf, box: def.box || [-1.45, -1.45, -1.45, 1.45, 1.45, 1.45], color: '#ffffff' }], def.cell)
        const g = loose[key] = new THREE.BufferGeometry()
        g.setAttribute('position', new THREE.BufferAttribute(shape.pos, 3))
        g.setAttribute('normal', new THREE.BufferAttribute(shape.nrm, 3))
        g.setIndex(new THREE.BufferAttribute(shape.idx, 1))
      }
      return loose[key]
    }
    // yard.add 只讀取頂點，同一份底形可重複使用
    const place = (yard, kind, i, p, hex, scale, rot, ao) => yard.add(looseGeo(kind, i), hex, p, rot, scale, ao)

    // ── 樹：樹幹含根部與枝椏一體成形；樹冠是幾團黏土捏在一起，接縫留淺溝 ──
    const TRUNK = (x, y, z) => {
      let d = chain(x, y, z, [[0, 0.02, 0, 0.20], [0.03, 0.55, 0.01, 0.145], [-0.02, 1.15, 0, 0.115], [0, 1.80, 0, 0.09]], 0.05)
      for (let i = 0; i < 5; i++) {
        const a = i * 1.257 + 0.4
        d = smin(d, chain(x, y, z, [[Math.cos(a) * 0.10, 0.20, Math.sin(a) * 0.10, 0.09], [Math.cos(a) * 0.30, 0.09, Math.sin(a) * 0.30, 0.055]], 0.04), 0.09)
      }
      d = smin(d, chain(x, y, z, [[0, 1.0, 0, 0.08], [0.24, 1.30, 0.10, 0.065], [0.42, 1.62, 0.18, 0.05]], 0.04), 0.07)
      d = smin(d, chain(x, y, z, [[0, 1.08, 0, 0.075], [-0.22, 1.34, -0.09, 0.06], [-0.38, 1.66, -0.15, 0.05]], 0.04), 0.07)
      // 直向刮痕
      return d + 0.008 * Math.sin(Math.atan2(z, x) * 7 + y * 2.4) + wobble(x, y, z, 0.006, 4.4)
    }
    // [x, y, z, 半徑, 色階]
    const CROWNS = [
      [[0, 0.46, 0, 0.80, 0], [-0.52, 0.10, 0.30, 0.56, 1], [0.54, 0.14, 0.24, 0.57, 1], [0.06, 0.06, -0.54, 0.57, 2], [-0.40, 0.62, -0.28, 0.47, 0], [0.42, 0.60, -0.18, 0.45, 0], [0.0, 0.06, 0.56, 0.45, 1]],
      [[-0.06, 0.56, 0.02, 0.74, 0], [0.56, 0.08, 0.10, 0.60, 1], [-0.58, 0.16, 0.08, 0.55, 1], [-0.12, 0.02, -0.52, 0.56, 2], [0.24, 0.94, -0.06, 0.42, 0], [0.18, 0.10, 0.54, 0.50, 1], [0.44, 0.54, -0.38, 0.42, 2]],
      [[0.04, 0.40, 0, 0.84, 0], [-0.46, 0.20, 0.44, 0.50, 1], [0.60, 0.22, 0.14, 0.52, 1], [0.14, 0.12, -0.60, 0.52, 2], [-0.56, 0.42, -0.26, 0.48, 2], [-0.10, 0.92, 0.10, 0.44, 0], [0.26, 0.04, 0.56, 0.46, 1]],
    ]
    const crownParts = (i, pal) => {
      const blobs = CROWNS[i]
      const cols = pal.map((c) => new THREE.Color(c))
      // 最深的一階往中間色收，免得單獨一團看起來像破洞
      cols[2].lerp(cols[1], 0.55)
      const blob = (q, x, y, z) => ell(x, y, z, q[0], q[1], q[2], q[3] * 1.05, q[3] * 0.92, q[3] * 1.05)
      const sdf = (x, y, z) => {
        let d = 1e3
        for (const q of blobs) d = smin(d, blob(q, x, y, z), 0.045)
        // 每團各按一下，留下淺窩
        for (let k = 0; k < blobs.length; k++) {
          const q = blobs[k], a = k * 2.4 + i, r = q[3]
          d = smax(d, -ell(x, y, z, q[0] + Math.cos(a) * r * 0.74, q[1] + r * 0.62, q[2] + Math.sin(a) * r * 0.74, r * 0.27, r * 0.24, r * 0.27), 0.09)
        }
        return d + wobble(x, y, z, 0.016, 6 + i * 3)
      }
      // 顏色跟著最近的那團走，交界留一小段混色
      const tint = (c, x, y, z) => {
        let r = 0, g = 0, b = 0, sum = 0
        for (const q of blobs) {
          const w = Math.exp(-Math.max(-0.2, blob(q, x, y, z)) * 11)
          const k = cols[q[4]]
          r += k.r * w; g += k.g * w; b += k.b * w; sum += w
        }
        c.setRGB(r / sum, g / sum, b / sum)
        c.multiplyScalar(0.80 + 0.26 * Math.max(0, Math.min(1, (y + 0.45) / 1.6)))
      }
      return [{ sdf, tint, color: pal[0], box: [-1.35, -0.75, -1.35, 1.40, 1.60, 1.35] }]
    }
    const crownShapes = [], crownGeos = {}
    let trunkGeo = null
    function tree(i, pal) {
      const n = i % CROWNS.length
      const parts = crownParts(n, pal), key = n + pal.join()
      if (!crownShapes[n]) crownShapes[n] = bakeShape(parts, 0.098)
      if (!crownGeos[key]) crownGeos[key] = S.toGeometry(crownShapes[n], S.paint(parts, ORIGIN, crownShapes[n]))
      if (!trunkGeo) trunkGeo = S.build([{ sdf: TRUNK, box: [-0.60, -0.16, -0.60, 0.60, 1.98, 0.60], color: '#63432d' }], ORIGIN, 0.062, null)
      return { trunk: trunkGeo, crown: crownGeos[key] }
    }
    // ── 草花：葉子圍成一叢，幾朵花高低錯開 ──
    const LEAF_THICK = 1 / 2.4
    const leaf = (yard, i, p, hex, size, rot, far) => place(yard, far ? 'leafFar' : 'leaf', i, p, hex, [size, size, size * LEAF_THICK], rot, 0.34)
    function flower(yard, i, p, hex, size, rot, far) {
      place(yard, far ? 'blossomFar' : 'blossom', i, p, hex, [size, size, size], rot, 0.10)
      // 花心沿花面法線往外一點（旋轉順序同 yard：先 x 再 y）
      const out = size * 0.16, cx = Math.cos(rot[0])
      place(yard, 'button', 0, [p[0] + Math.sin(rot[1]) * cx * out, p[1] - Math.sin(rot[0]) * out, p[2] + Math.cos(rot[1]) * cx * out], '#e0a63a', [size * 0.30, size * 0.30, size * 0.22], rot, 0.12)
    }
    function flowerClump(yard, idx, x, y, z, hex) {
      const rnd = (k) => { const v = Math.sin(idx * 37.7 + k * 91.3) * 43758.5453; return v - Math.floor(v) }
      const greens = ['#4d7529', '#5f8a36', '#729a40']
      for (let k = 0; k < 7; k++) {
        const a = (k / 7) * Math.PI * 2 + idx * 0.7 + rnd(k) * 0.35
        leaf(yard, k, [x + Math.sin(a) * 0.05, y - 0.02, z + Math.cos(a) * 0.05], greens[(k + idx) % 3], 0.150 + rnd(k + 9) * 0.045, [0.50 + (k % 2) * 0.42 + rnd(k + 3) * 0.12, a, 0])
      }
      const n = 2 + (idx % 2)
      for (let k = 0; k < n; k++) {
        const a = idx * 1.3 + (k / n) * Math.PI * 2, r = k ? 0.17 : 0.05, h = (k ? 0.24 : 0.37) + rnd(k + 20) * 0.06
        const fx = x + Math.sin(a) * r, fz = z + Math.cos(a) * r
        place(yard, 'stem', 0, [fx, y - 0.01, fz], '#5f8a36', [0.042, h, 0.042], [0, a, 0], 0.30)
        flower(yard, k + idx, [fx, y + h, fz], hex, k ? 0.092 : 0.125, [-0.95 + rnd(k + 30) * 0.25, a, 0])
      }
    }
    // 橋邊花槽：(x, y, z) 是槽身中心，yaw 讓長邊順著橋；花高低錯開，都朝 out（橋外側，±1）微傾
    function planter(yard, idx, x, y, z, yaw, out, hex) {
      const sn = Math.sin(yaw), cs = Math.cos(yaw)
      // 槽內座標：u 朝橋外、v 沿長邊
      const at = (u, v, h) => [x + cs * out * u + sn * v, y + h, z - sn * out * u + cs * v]
      const face = yaw + out * Math.PI * 0.5
      place(yard, 'trough', idx, [x, y, z], '#b4744f', [0.13, 0.15, 0.13], [0, yaw, 0], 0.30)
      place(yard, 'button', 0, at(0, 0, 0.075), '#4a3324', [0.088, 0.045, 0.215], [0, yaw, 0], 0.20)
      const greens = ['#4d7529', '#5f8a36', '#729a40']
      for (let k = 0; k < 7; k++) {
        const v = (k - 3) * 0.055
        leaf(yard, k + idx, at(0.01, v, 0.09), greens[(k + idx) % 3], 0.088 + (k % 3) * 0.010, [0.35 + (k % 2) * 0.45, face + (k - 3) * -0.42 * out, 0], true)
      }
      for (let k = 0; k < 3; k++) {
        const v = (k - 1) * 0.135, h = k === 1 ? 0.185 : 0.125 + ((idx + k) % 2) * 0.025
        const p = at(0.025, v, 0.09)
        place(yard, 'stem', 0, p, '#5f8a36', [0.030, h, 0.030], [0, yaw, 0], 0.30)
        flower(yard, k + idx, [p[0], p[1] + h, p[2]], hex, k === 1 ? 0.092 : 0.078, [-0.72 - (k % 2) * 0.15, face + (1 - k) * 0.35 * out, 0], true)
      }
    }
    function mushroom(yard, i, x, y, z, size) {
      const lean = 0.10 + (i % 3) * 0.05, a = i * 2.1
      place(yard, 'mushstem', 0, [x, y, z], '#e8dcc6', [0.17 * size, 0.16 * size, 0.17 * size], [lean, a, 0], 0.34)
      const cx = x + Math.sin(a) * lean * 0.26 * size, cz = z + Math.cos(a) * lean * 0.26 * size, cy = y + 0.27 * size
      place(yard, 'mushcap', i, [cx, cy, cz], '#c94c38', [0.215 * size, 0.190 * size, 0.215 * size], [lean, a, 0], 0.30)
      // 奶油色圓點貼著傘面
      for (let k = 0; k < 6; k++) {
        const b = k * 2.4 + i, up = k === 0 ? 1.45 : k % 2 ? 0.85 : 0.42, c = Math.cos(up), r = (k % 2 ? 0.034 : 0.042) * size
        place(yard, 'button', 0, [cx + Math.sin(b) * c * 0.212 * size, cy + Math.sin(up) * 0.158 * size, cz + Math.cos(b) * c * 0.212 * size], '#ece2cf', [r, r, r * 0.42], [-up, b, 0], 0)
      }
    }

    // ── 荷葉與蓮花：放大捏再縮回去，接觸陰影的比例才對 ──
    const padGeos = {}
    function lilyPad(i, hex) {
      const key = (i % 2) + hex
      if (padGeos[key]) return padGeos[key]
      const light = new THREE.Color(hex).lerp(new THREE.Color('#b9cf6a'), 0.45), seed = i % 2
      const spread = (x, z) => Math.abs(((Math.atan2(z, x) / (Math.PI * 2)) * 9 + 9.5) % 1 - 0.5)
      const sdf = (x, y, z) => {
        const r = Math.hypot(x, z), a = Math.atan2(z, x)
        const rim = 0.97 + 0.030 * Math.sin(a * 5 + seed * 2) + 0.018 * Math.sin(a * 8 - seed)
        const e = Math.max(0, Math.min(1, (r - 0.74) / 0.24))
        // 緣口微微捲起，葉脈壓成放射狀淺溝
        const vein = 0.055 * Math.exp(-Math.pow(spread(x, z) * r * 0.70, 2) / 0.0016) * Math.min(1, r * 3) * (1 - e)
        const top = 0.115 + 0.12 * e * e - vein
        let d = smax(r - rim, Math.max(y - top, -0.10 - y + 0.08 * e * e) * 0.9, 0.09)
        // 荷葉缺口
        return smax(d, x > -0.05 ? (x + 0.02) * 0.27 - Math.abs(z) : -0.05, 0.05)
      }
      const geo = S.build([{ sdf, color: hex, box: [-1.12, -0.24, -1.12, 1.12, 0.34, 1.12], tint: (c, x, y, z) => {
        const r = Math.hypot(x, z)
        c.lerp(light, 0.55 * Math.exp(-Math.pow(spread(x, z) * r * 0.70, 2) / 0.0030) + 0.30 * Math.max(0, 1 - r * 2.2))
      } }], ORIGIN, 0.066, null)
      geo.scale(0.44, 0.20, 0.44)
      return (padGeos[key] = geo)
    }
    let lotusGeo = null
    function lotus() {
      if (lotusGeo) return lotusGeo
      // 花瓣沿半徑往外再往上收尖；lift 愈大愈直立
      const ring = (n, off, len, lift, w) => (x, y, z) => {
        let d = 1e3
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2 + off, c = Math.cos(a), s = Math.sin(a)
          const u = x * c + z * s, v = z * c - x * s
          if (u < -0.3) continue
          const q = chain(u, y - v * v * 0.35, v * w, [[0.10, 0.08, 0, 0.09], [len * 0.55, 0.10 + lift * 0.34, 0, 0.150], [len * 0.84, 0.12 + lift * 0.72, 0, 0.105], [len, 0.14 + lift, 0, 0.040]], 0.05)
          d = smin(d, q, 0.02)
        }
        return d
      }
      const deep = new THREE.Color('#d9668f'), pale = new THREE.Color('#f7d3da')
      const blush = (c, x, y, z) => { const t = Math.min(1, Math.hypot(x, z) / 0.95); c.copy(pale).lerp(deep, t * t * 0.75) }
      const box = [-1.15, -0.10, -1.15, 1.15, 0.95, 1.15]
      lotusGeo = S.build([
        { sdf: ring(8, 0.2, 0.98, 0.30, 0.58), color: '#e892ac', box, tint: blush },
        { sdf: ring(6, 0.55, 0.62, 0.55, 0.58), color: '#f0a9bd', box, tint: (c, x, y, z) => { c.copy(pale).lerp(deep, 0.30 * Math.min(1, y / 0.7)) } },
        { sdf: (x, y, z) => ell(x, y, z, 0, 0.24, 0, 0.20, 0.17, 0.20) + 0.012 * Math.sin(x * 40) * Math.sin(z * 40), color: '#eab52f', box: [-0.32, 0, -0.32, 0.32, 0.50, 0.32] },
      ], ORIGIN, 0.056, null)
      lotusGeo.scale(0.235, 0.235, 0.235)
      return lotusGeo
    }
    return { place, tree, leaf, flower, flowerClump, planter, mushroom, lilyPad, lotus }
  }
`
