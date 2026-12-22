// 島上景物的黏土塑形：樹、草緣、卵石、踏腳石板；與角色用同一套塑形引擎（h5-island-sculpt.ts）
// 每種只捏 2–3 款，擺放時靠縮放、旋轉與配色變化
// 重要：全檔位於 String.raw 內，禁止出現反引號或 dollar-brace 插值

export const ISLAND_SCENERY_JS = String.raw`
  function createClayScenery(THREE) {
    const S = createClaySculptor(THREE)
    const { ell, chain, smin, smax, wobble } = S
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
    }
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
    return { place, tree }
  }
`
