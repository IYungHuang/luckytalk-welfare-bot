// 小動物的黏土塑形：公雞、母雞、小雞、會走路的蛋、池塘的青蛙與烏龜；材質與塑形引擎和角色同一套（h5-island-sculpt.ts）
// 臉朝 +z，腳底在 y=0。腳、翅膀、蛋殼蓋的樞紐位置由走路程式直接寫入，改尺寸時要一起看 h5-island-client.ts
// 重要：全檔位於 String.raw 內，禁止出現反引號或 dollar-brace 插值

export const ISLAND_CRITTERS_JS = String.raw`
  function createClayCritters(THREE) {
    const S = createClaySculptor(THREE)
    const { ell, cap, chain, smin, smax, wobble } = S
    const mat = createSculptClayMat(THREE)
    const store = clayStore(mat).geos
    const coarse = Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
    // 縮放後約與角色同一級的格子；嘴與裂縫等細節另外指定
    const K = coarse ? 1.25 : 1
    const CELL = 0.036 * K, FINE = 0.022 * K, TINY = 0.015 * K
    const shapes = {}
    // 同形狀只捏一次，換配色只重新上色
    function sculpt(key, parts, pivot) {
      if (!shapes[key]) {
        const steps = S.shapeSteps(parts, pivot, CELL, null)
        let r = steps.next()
        while (!r.done) r = steps.next()
        shapes[key] = r.value
      }
      const id = 'critter_' + key + parts.map((p) => p.color).join()
      if (!store[id]) {
        const geo = S.toGeometry(shapes[key], S.paint(parts, pivot, shapes[key]))
        geo.userData.shared = true
        store[id] = { geo }
      }
      const m = new THREE.Mesh(store[id].geo, mat)
      m.castShadow = true
      m.position.set(pivot[0], pivot[1], pivot[2])
      return m
    }

    // ── 共用零件 ──
    const eyeMat = new THREE.MeshStandardMaterial({ color: '#17151a', roughness: 0.10, metalness: 0 })
    const shineMat = new THREE.MeshBasicMaterial({ color: '#fffaf0' })
    if (!store.critter_eye) {
      store.critter_eye = { ball: new THREE.SphereGeometry(1, 16, 12), shine: new THREE.SphereGeometry(1, 8, 6) }
      store.critter_eye.ball.userData.shared = store.critter_eye.shine.userData.shared = true
    }
    // 亮面黑珠嵌進臉部；turn 為眼珠朝外的角度
    function addEyes(torso, face, ex, ey, r, turn) {
      for (const s of [-1, 1]) {
        const g = new THREE.Group()
        g.position.set(s * ex, ey, S.frontZ(face, s * ex, ey) - r * 0.10)
        g.rotation.y = s * turn
        const ball = new THREE.Mesh(store.critter_eye.ball, eyeMat)
        ball.scale.set(r * 0.94, r * 1.14, r * 0.62)
        const shine = new THREE.Mesh(store.critter_eye.shine, shineMat)
        shine.scale.setScalar(r * 0.29)
        shine.position.set(-r * 0.28, r * 0.42, r * 0.50)
        g.add(ball, shine)
        torso.add(g)
      }
    }
    // 腮紅抹在黏土上，夜裡跟著變暗
    const blushTint = (hex, cx, cy, r, k) => {
      const pink = new THREE.Color(hex)
      return (c, x, y, z) => {
        if (z <= 0) return
        for (const s of [-1, 1]) {
          const dx = x - s * cx, dy = y - cy
          c.lerp(pink, k * Math.exp(-(dx * dx + dy * dy * 1.5) / (r * r)))
        }
      }
    }
    // 三趾小腳，f 為大小；樞紐在離地 0.07
    const foot = (f, hex) => sculpt('foot' + f, [{
      color: hex, cell: FINE, box: [-0.13 * f, -0.03, -0.11 * f, 0.13 * f, 0.20, 0.17 * f],
      sdf: (x, y, z) => {
        const r = 0.026 * f
        let d = cap(x, y, z, [0, r, 0], [0, 0.155, -0.005], r * 1.10, r * 1.15)
        for (const s of [-1, 0, 1]) d = smin(d, cap(x, y, z, [0, r, 0], [s * 0.062 * f, r * 0.9, (s ? 0.082 : 0.104) * f], r, r * 0.92), 0.020)
        d = smin(d, cap(x, y, z, [0, r, 0], [0, r * 0.85, -0.050 * f], r, r * 0.80), 0.018)
        return smax(d, 0.002 - y, 0.008)
      },
    }], [0, 0.07, 0])
    // 翅膀：貼著身體弧面壓上去的一片黏土，後緣分成幾指
    function wings(key, body, hex, pivot, plan, x1) {
      return [-1, 1].map((s) => sculpt(key + s, [{
        color: hex, cell: FINE,
        box: [s < 0 ? -x1 : 0.06, plan.y0, plan.z0, s < 0 ? -0.06 : x1, plan.y1, plan.z1],
        sdf: (x, y, z) => {
          let d = cap(0, y, z, plan.arm[0], plan.arm[1], plan.arm[0][3], plan.arm[1][3])
          for (const t of plan.tips) d = smin(d, cap(0, y, z, plan.arm[1], t, plan.arm[1][3] * 0.62, t[3]), 0.012)
          return smax(d, Math.abs(body(x, y, z) - 0.014) - 0.034, 0.030)
        },
      }], [s * pivot[0], pivot[1], pivot[2]]))
    }
    const beak = (hex, y0, z0, w, h, l) => ({
      color: hex, cell: TINY, box: [-w - 0.03, y0 - h - 0.05, z0 - l, w + 0.03, y0 + h + 0.04, z0 + l + 0.04],
      sdf: (x, y, z) => {
        const droop = y + Math.max(0, z - z0) * 0.22
        let d = ell(x, droop, z, 0, y0, z0, w, h, l)
        d = smin(d, ell(x, droop, z, 0, y0 - h * 0.72, z0 - l * 0.10, w * 0.72, h * 0.62, l * 0.70), 0.006)
        return smax(d, -(Math.hypot(droop - (y0 - h * 0.46), Math.min(0, z - z0 + l * 0.2)) - 0.0055), 0.007)
      },
    })

    // ── 公雞、母雞 ──
    function poultry(kind) {
      const isR = kind === 'rooster'
      const body = (x, y, z) => {
        let d = ell(x, y, z, 0, 0.315, -0.03, 0.262, 0.225, 0.292)
        d = smin(d, ell(x, y, z, 0, 0.30, 0.10, 0.215, 0.185, 0.190), 0.08)
        d = smin(d, ell(x, y, z, 0, 0.42, -0.24, 0.115, 0.105, 0.110), 0.12)
        return d + wobble(x, y, z, 0.006, isR ? 2 : 4)
      }
      const face = (x, y, z) => {
        let d = ell(x, y, z, 0, 0.605, 0.165, 0.172, 0.166, 0.163)
        d = smin(d, cap(x, y, z, [0, 0.445, 0.070], [0, 0.57, 0.135], isR ? 0.200 : 0.188, 0.145), 0.06)
        // 頸羽下緣剪成一圈圓齒
        const a = Math.atan2(x, z - 0.05)
        return smax(d, 0.395 - 0.024 * Math.abs(Math.sin(a * 4.5)) - y, 0.016) + wobble(x, y, z, 0.004, 7)
      }
      const comb = isR
        ? [[0.770, 0.278, 0.036, 0.050], [0.815, 0.218, 0.040, 0.072], [0.822, 0.146, 0.040, 0.076], [0.785, 0.078, 0.038, 0.058]]
        : [[0.768, 0.248, 0.030, 0.034], [0.786, 0.190, 0.032, 0.046], [0.772, 0.132, 0.030, 0.036]]
      const wat = isR ? 1 : 0.62
      const tailCols = isR ? ['#2a6f54', '#284166', '#c85a32', '#d9a441', '#2a6f54'] : ['#e8d5b7', '#b86832', '#8d4c26']
      const feather = (i) => {
        const f = i / (tailCols.length - 1) - 0.5, low = Math.abs(f)
        // 公雞的尾羽往上再往後垂，母雞是短短一撮
        return isR
          ? [[f * 0.10, 0.42, -0.25, 0.046], [f * 0.24, 0.62 - low * 0.10, -0.365, 0.060], [f * 0.36, 0.755 - low * 0.18, -0.455, 0.056], [f * 0.44, 0.755 - low * 0.26, -0.555, 0.040], [f * 0.48, 0.690 - low * 0.30, -0.610, 0.022]]
          : [[f * 0.10, 0.42, -0.25, 0.052], [f * 0.20, 0.555 - low * 0.06, -0.350, 0.064], [f * 0.26, 0.655 - low * 0.12, -0.405, 0.040]]
      }
      const torso = new THREE.Group()
      torso.add(sculpt(kind, [
        { color: isR ? '#efe6d5' : '#c97b42', box: [-0.36, 0.04, -0.42, 0.36, 0.64, 0.36], sdf: body, tint: (c, x, y) => c.multiplyScalar(0.88 + 0.16 * Math.min(1, y / 0.5)) },
        { color: isR ? '#b85a32' : '#e8d5b7', box: [-0.27, 0.33, -0.18, 0.27, 0.82, 0.38], sdf: face, tint: blushTint('#ee8f86', 0.122, 0.550, 0.040, isR ? 0.45 : 0.75) },
        beak('#e89532', 0.592, 0.335, 0.050, 0.040, 0.078),
        {
          color: '#c9343b', cell: FINE, box: [-0.07, 0.68, -0.02, 0.07, 0.94, 0.37],
          sdf: (x, y, z) => {
            let d = cap(x, y, z, [0, 0.752, 0.245], [0, 0.748, 0.100], 0.030, 0.030)
            for (const q of comb) d = smin(d, ell(x, y, z, 0, q[0], q[1], q[2], q[3], q[3] * 0.62), 0.014)
            return d
          },
        },
        {
          color: '#c9343b', cell: FINE, box: [-0.10, 0.36, 0.22, 0.10, 0.58, 0.42],
          sdf: (x, y, z) => smin(
            ell(x, y, z, -0.030 * wat, 0.535 - 0.055 * wat, 0.322, 0.029 * wat + 0.004, 0.056 * wat, 0.028),
            ell(x, y, z, 0.031 * wat, 0.532 - 0.055 * wat, 0.322, 0.029 * wat + 0.004, 0.053 * wat, 0.028), 0.006),
        },
      ].concat(tailCols.map((color, i) => ({
        color, cell: FINE * 1.2, box: [-0.36, 0.32, -0.70, 0.36, 0.90, -0.14],
        sdf: (x, y, z) => chain(x, y, z, feather(i), 0.05) + wobble(x, y, z, 0.003, i),
      }))), [0, 0, 0]))
      addEyes(torso, face, 0.092, 0.632, 0.033, 0.55)
      const [wingL, wingR] = wings(kind + '_wing', body, isR ? '#c85a32' : '#d6985e', [0.235, 0.445, 0], {
        y0: 0.16, y1: 0.54, z0: -0.34, z1: 0.22,
        arm: [[0, 0.385, 0.075, 0.078], [0, 0.350, -0.070, 0.072]],
        tips: [[0, 0.365, -0.215, 0.036], [0, 0.300, -0.190, 0.038], [0, 0.248, -0.125, 0.038]],
      }, 0.40)
      torso.add(wingL, wingR)
      return { torso, wingL, wingR, scale: isR ? 1.05 : 0.94, footF: 1.22, footX: 0.10 }
    }

    // ── 小雞：三隻同一個形狀，換身體色與冠、領巾的顏色 ──
    function chick(spec) {
      const accent = spec.accent || '#e0483e'
      const body = (x, y, z) => {
        let d = ell(x, y, z, 0, 0.245, -0.015, 0.250, 0.205, 0.248)
        d = smin(d, ell(x, y, z, 0, 0.500, 0.045, 0.216, 0.198, 0.206), 0.075)
        return d + wobble(x, y, z, 0.006, 2)
      }
      const torso = new THREE.Group()
      const knotZ = S.frontZ(body, 0.075, 0.352)
      torso.add(sculpt('chick', [
        {
          color: spec.color, box: [-0.32, 0.01, -0.33, 0.32, 0.75, 0.33], sdf: body,
          tint: ((blush) => (c, x, y, z) => { c.multiplyScalar(0.90 + 0.13 * Math.min(1, y / 0.55)); blush(c, x, y, z) })(blushTint('#f0806a', 0.150, 0.458, 0.040, 0.80)),
        },
        beak('#ea5d1c', 0.482, 0.258, 0.052, 0.034, 0.062),
        {
          color: '#e67e1e', cell: FINE, box: [-0.12, 0.22, -0.42, 0.12, 0.48, -0.16],
          sdf: (x, y, z) => {
            let d = 1e3
            for (const s of [-1, 0, 1]) d = smin(d, cap(x, y, z, [0, 0.300, -0.215], [s * 0.050, 0.395 - Math.abs(s) * 0.035, -0.325], 0.042, 0.027), 0.010)
            return d
          },
        },
        {
          color: accent, cell: FINE, box: [-0.12, 0.62, -0.05, 0.13, 0.84, 0.15],
          sdf: (x, y, z) => {
            let d = chain(x, y, z, [[0, 0.675, 0.045, 0.036], [-0.008, 0.742, 0.040, 0.032], [0.012, 0.782, 0.062, 0.018]], 0.02)
            d = smin(d, cap(x, y, z, [-0.020, 0.675, 0.040], [-0.062, 0.728, 0.028], 0.030, 0.021), 0.012)
            return smin(d, cap(x, y, z, [0.020, 0.675, 0.040], [0.064, 0.722, 0.032], 0.030, 0.020), 0.012)
          },
        },
        {
          // 領巾沿著脖子表面繞一圈，前面打一個結
          color: accent, cell: FINE, box: [-0.31, 0.24, -0.30, 0.31, 0.44, 0.34],
          sdf: (x, y, z) => {
            let d = Math.hypot(body(x, y, z), (y - 0.365) * 0.92) - 0.026
            d = smin(d, ell(x, y, z, 0.075, 0.352, knotZ + 0.018, 0.034, 0.032, 0.026), 0.010)
            d = smin(d, cap(x, y, z, [0.070, 0.340, knotZ + 0.014], [0.042, 0.285, knotZ + 0.012], 0.018, 0.026), 0.008)
            return smin(d, cap(x, y, z, [0.082, 0.340, knotZ + 0.014], [0.118, 0.292, knotZ - 0.002], 0.018, 0.025), 0.008)
          },
        },
      ], [0, 0, 0]))
      addEyes(torso, body, 0.106, 0.530, 0.036, 0.50)
      const [wingL, wingR] = wings('chick_wing', body, '#efa024', [0.235, 0.320, 0], {
        y0: 0.10, y1: 0.40, z0: -0.27, z1: 0.17,
        arm: [[0, 0.270, 0.045, 0.062], [0, 0.245, -0.060, 0.052]],
        tips: [[0, 0.258, -0.155, 0.028], [0, 0.205, -0.125, 0.029]],
      }, 0.36)
      torso.add(wingL, wingR)
      return { torso, wingL, wingR, scale: 0.64, footF: 1, footX: 0.095 }
    }

    // ── 會走路的蛋：上下兩片蛋殼以鋸齒裂縫相咬，掀開才看得到裡面 ──
    const CAP_Y = 0.46
    function egg(spec) {
      const shell = (x, y, z) => ell(x, y, z, 0, 0.395, 0, 0.288, y > 0.395 ? 0.365 : 0.295, 0.288) + wobble(x, y, z, 0.004, 5)
      const crack = (x, z) => {
        const u = Math.atan2(x, z) / (Math.PI * 2) * 9 + 0.25
        return CAP_Y + 0.030 * (Math.abs((u - Math.floor(u)) * 4 - 2) - 1)
      }
      const torso = new THREE.Group()
      torso.add(sculpt('egg', [
        {
          color: '#f2eadc', cell: CELL * 0.8, box: [-0.33, 0.06, -0.33, 0.33, 0.54, 0.33],
          sdf: (x, y, z) => smax(shell(x, y, z), (y - crack(x, z) + 0.004) * 0.72, 0.012),
          tint: ((blush) => (c, x, y, z) => { c.multiplyScalar(0.88 + 0.14 * Math.min(1, y / 0.4)); blush(c, x, y, z) })(blushTint('#ef8f86', 0.158, 0.318, 0.036, 0.75)),
        },
        // 內層是深色的空洞
        { color: '#33211c', box: [-0.30, 0.38, -0.30, 0.30, 0.56, 0.30], sdf: (x, y, z) => smax(shell(x, y, z) + 0.056, y - 0.492, 0.030) },
        {
          color: spec.color, cell: FINE, box: [-0.34, 0.13, -0.34, 0.34, 0.29, 0.34],
          sdf: (x, y, z) => smax(Math.abs(shell(x, y, z)) - 0.017, Math.abs(y - 0.212 - 0.006 * Math.sin(Math.atan2(x, z) * 3)) - 0.036, 0.018),
        },
      ], [0, 0, 0]))
      addEyes(torso, shell, 0.098, 0.372, 0.041, 0.36)
      const shellCap = sculpt('egg_cap', [{
        color: '#f2eadc', cell: FINE, box: [-0.33, 0.38, -0.33, 0.33, 0.81, 0.33],
        sdf: (x, y, z) => {
          const d = shell(x, y, z)
          return smax(smax(d, (crack(x, z) + 0.004 - y) * 0.72, 0.012), -(d + 0.046), 0.012)
        },
      }], [0, CAP_Y, 0])
      torso.add(shellCap)
      return { torso, wingL: null, wingR: null, shellCap, scale: 0.67, footF: 1.05, footX: 0.11 }
    }

    // 貼著身體弧面的一塊色土，比身體略高；做成實心，太薄會捏出破洞。region 為正面投影的範圍
    const patch = (body, region, lift) => (x, y, z) => smax(region(x, y, z), body(x, y, z) - lift, 0.018)

    // ── 青蛙：坐姿，寬扁大頭、奶油色肚皮、蝴蝶結與歪戴的小金冠；內層縮放 0.64 ──
    function frog() {
      const green = '#6cc653'
      const skin = (x, y, z) => {
        let d = ell(x, y, z, 0, 0.215, -0.030, 0.272, 0.215, 0.245)
        d = smin(d, ell(x, y, z, 0, 0.430, 0.045, 0.318, 0.215, 0.268), 0.07)
        for (const s of [-1, 1]) {
          d = smin(d, ell(x, y, z, s * 0.205, 0.375, 0.120, 0.140, 0.115, 0.135), 0.08)
          d = smin(d, ell(x, y, z, s * 0.188, 0.610, 0.080, 0.122, 0.122, 0.112), 0.045)
        }
        return d + wobble(x, y, z, 0.006, 3)
      }
      const blush = blushTint('#f08a8e', 0.262, 0.378, 0.052, 0.85)
      const bowZ = S.frontZ(skin, 0, 0.262) + 0.020
      const smile = [-0.105, -0.055, 0, 0.055, 0.105].map((x) => {
        const y = 0.392 + x * x * 3.4
        return [x, y, S.frontZ(skin, x, y) + 0.012, 0.0125]
      })
      // 小金冠歪一邊；一圈五個圓頭
      const crown = (x, y, z) => {
        const ca = Math.cos(0.16), sa = Math.sin(0.16), dy = y - 0.668, dz = z - 0.045
        const u = x * ca + dy * sa, v = dy * ca - x * sa
        let d = Math.hypot((Math.hypot(u, dz) - 0.074) * 0.95, Math.max(0, Math.abs(v - 0.008) - 0.014)) - 0.015
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2 + 0.3, px = Math.cos(a) * 0.076, pz = Math.sin(a) * 0.076
          d = smin(d, cap(u, v, dz, [px, 0.015, pz], [px * 1.10, 0.066, pz * 1.10], 0.021, 0.012), 0.012)
          d = Math.min(d, Math.hypot(u - px * 1.14, v - 0.080, dz - pz * 1.14) - 0.017)
        }
        return d
      }
      const torso = new THREE.Group()
      torso.add(sculpt('frog', [
        { color: green, box: [-0.40, -0.04, -0.33, 0.40, 0.78, 0.38], sdf: skin, tint: (c, x, y, z) => { c.multiplyScalar(0.86 + 0.18 * Math.min(1, y / 0.55)); blush(c, x, y, z) } },
        {
          color: '#faf1d6', cell: FINE * 1.2, box: [-0.30, 0.0, 0.02, 0.30, 0.45, 0.38],
          sdf: patch(skin, (x, y, z) => smax(smin((Math.hypot(x / 0.190, (y - 0.170) / 0.165) - 1) * 0.165, (Math.hypot(x / 0.235, (y - 0.330) / 0.075) - 1) * 0.075, 0.06), 0.05 - z, 0.02), 0.013),
        },
        { color: '#284d22', cell: TINY, box: [-0.14, 0.36, 0.16, 0.14, 0.46, 0.37], sdf: (x, y, z) => chain(x, y, z, smile, 0.006) },
        { color: '#f0bd4a', cell: TINY, box: [-0.15, 0.60, -0.09, 0.15, 0.81, 0.18], sdf: crown },
        {
          color: '#ee5a72', cell: TINY, box: [-0.13, 0.19, bowZ - 0.06, 0.13, 0.33, bowZ + 0.07],
          sdf: (x, y, z) => {
            let d = 1e3
            // 兩瓣中間收緊，表面各壓一道摺痕
            for (const s of [-1, 1]) d = Math.min(d, smax(chain(x, y, z, [[s * 0.018, 0.262, bowZ, 0.018], [s * 0.076, 0.264, bowZ - 0.004, 0.037]], 0.02), -cap(x, y, z, [s * 0.030, 0.262, bowZ + 0.040], [s * 0.095, 0.264, bowZ + 0.046], 0.009, 0.010), 0.010))
            return smin(d, ell(x, y, z, 0, 0.262, bowZ + 0.008, 0.024, 0.028, 0.026), 0.007)
          },
        },
      ], [0, 0, 0]))
      addEyes(torso, skin, 0.190, 0.622, 0.073, 0.20)
      const throat = sculpt('frog_throat', [{ color: '#fcf4dc', cell: FINE, box: [-0.16, 0.22, 0.10, 0.16, 0.41, 0.36], sdf: (x, y, z) => ell(x, y, z, 0, 0.318, 0.215, 0.115, 0.058, 0.085) }], [0, 0.318, 0.200])
      torso.add(throat)
      const arm = (s) => sculpt('frog_arm' + s, [{
        color: green, cell: FINE, box: [Math.min(s * 0.08, s * 0.38), -0.03, 0.02, Math.max(s * 0.08, s * 0.38), 0.34, 0.36],
        sdf: (x, y, z) => {
          let d = chain(x, y, z, [[s * 0.238, 0.255, 0.115, 0.056], [s * 0.262, 0.150, 0.170, 0.046], [s * 0.215, 0.046, 0.205, 0.042]], 0.03)
          for (const k of [-1, 0, 1]) d = smin(d, cap(x, y, z, [s * 0.215, 0.036, 0.215], [s * 0.215 + k * 0.052, 0.027, 0.272 - Math.abs(k) * 0.016], 0.024, 0.027), 0.014)
          return smax(d, 0.002 - y, 0.008)
        },
      }], [s * 0.238, 0.255, 0.115])
      const leg = (s) => sculpt('frog_leg' + s, [{
        color: '#63b94b', cell: FINE * 1.2, box: [Math.min(s * 0.14, s * 0.56), -0.03, -0.30, Math.max(s * 0.14, s * 0.56), 0.36, 0.30],
        sdf: (x, y, z) => {
          let d = ell(x, y, z, s * 0.285, 0.155, -0.060, 0.105, 0.140, 0.178)
          d = smin(d, cap(x, y, z, [s * 0.310, 0.055, -0.020], [s * 0.370, 0.034, 0.110], 0.050, 0.036), 0.03)
          // 三趾之間留薄蹼
          d = smin(d, ell(x, y, z, s * 0.385, 0.020, 0.150, 0.082, 0.022, 0.078), 0.02)
          for (const k of [-1, 0, 1]) d = smin(d, cap(x, y, z, [s * 0.372, 0.028, 0.110], [s * (0.392 + k * 0.074), 0.026, 0.226 - Math.abs(k) * 0.024], 0.026, 0.028), 0.016)
          return smax(d, 0.002 - y, 0.008)
        },
      }], [s * 0.270, 0.150, -0.070])
      const armL = arm(-1), armR = arm(1), legL = leg(-1), legR = leg(1)
      const rig = new THREE.Group()
      rig.add(torso, armL, armR, legL, legR)
      rig.scale.setScalar(0.64)
      return { rig, throat, armL, armR, legL, legR }
    }

    // ── 烏龜：波蘿麵包殼一體壓出九塊鼓起的盾片，奶油色捲邊，背上長嫩芽 ──
    function turtle() {
      const dome = (x, y, z) => ell(x, y, z, 0, 0.190, -0.020, 0.352, 0.350, 0.382)
      const seeds = []
      for (const [x, z, hex] of [
        [0, -0.020, '#e6b65a'], [0, 0.215, '#74cc82'], [0, -0.255, '#74cc82'],
        [-0.225, 0.120, '#5ec07a'], [0.225, 0.120, '#5ec07a'], [-0.225, -0.160, '#5ec07a'], [0.225, -0.160, '#5ec07a'],
        [-0.330, -0.020, '#4bb070'], [0.330, -0.020, '#4bb070'], [-0.170, 0.330, '#4bb070'], [0.170, 0.330, '#4bb070'], [-0.170, -0.370, '#4bb070'], [0.170, -0.370, '#4bb070'],
      ]) {
        const u = Math.min(0.96, Math.pow(x / 0.352, 2) + Math.pow((z + 0.02) / 0.382, 2))
        seeds.push([x, 0.190 + 0.350 * Math.sqrt(1 - u), z, new THREE.Color(hex)])
      }
      const nearest = (x, y, z) => {
        let a = 1e3, b = 1e3, who = seeds[0]
        for (const q of seeds) {
          const d = Math.hypot(x - q[0], y - q[1], z - q[2])
          if (d < a) { b = a; a = d; who = q } else if (d < b) b = d
        }
        return { gap: b - a, who }
      }
      const shell = (x, y, z) => {
        const d = dome(x, y, z)
        const g = d > -0.08 && d < 0.10 ? nearest(x, y, z).gap : 0.2
        return smax(d + 0.024 * Math.exp(-(g * g) / 0.0016), 0.135 - y, 0.02) * 0.9 + wobble(x, y, z, 0.004, 8)
      }
      const face = (x, y, z) => {
        let d = ell(x, y, z, 0, 0.312, 0.490, 0.232, 0.205, 0.212)
        for (const s of [-1, 1]) d = smin(d, ell(x, y, z, s * 0.135, 0.262, 0.520, 0.108, 0.096, 0.104), 0.07)
        d = smin(d, cap(x, y, z, [0, 0.205, 0.270], [0, 0.260, 0.400], 0.105, 0.120), 0.06)
        return d + wobble(x, y, z, 0.005, 5)
      }
      const rig = new THREE.Group()
      // 兩片胖葉夾一顆花苞
      const leaf = (s) => (x, y, z) => {
        const a = s * 0.50, dx = x - 0.100 - s * 0.058, dy = y - 0.688, dz = z + 0.045
        return ell(dx * Math.cos(a) + dy * Math.sin(a), dy * Math.cos(a) - dx * Math.sin(a), dz, 0, 0, 0, 0.068, 0.022, 0.040)
      }
      rig.add(sculpt('turtle', [
        { color: '#4bb070', cell: 0.026 * K, box: [-0.42, 0.08, -0.46, 0.42, 0.60, 0.42], sdf: shell, tint: (c, x, y, z) => { c.copy(nearest(x, y, z).who[3]).multiplyScalar(0.82 + 0.24 * Math.min(1, y / 0.5)) } },
        {
          color: '#f4e5c0', box: [-0.46, 0.0, -0.50, 0.46, 0.25, 0.46],
          sdf: (x, y, z) => {
            const zz = (z + 0.02) / 1.08, a = Math.atan2(x, zz)
            const rim = Math.hypot(Math.hypot(x, zz) - 0.366, (y - 0.138) * 1.05) - 0.044 - 0.005 * Math.sin(a * 11)
            return smin(rim, ell(x, y, z, 0, 0.115, -0.020, 0.345, 0.082, 0.370), 0.03)
          },
        },
        { color: '#4e9d38', cell: TINY, box: [0.05, 0.48, -0.09, 0.15, 0.71, 0.0], sdf: (x, y, z) => chain(x, y, z, [[0.092, 0.510, -0.045, 0.020], [0.106, 0.600, -0.045, 0.015], [0.100, 0.680, -0.045, 0.016]], 0.01) },
        { color: '#93d96c', cell: TINY, box: [-0.02, 0.62, -0.11, 0.22, 0.76, 0.02], sdf: (x, y, z) => smin(leaf(-1)(x, y, z), leaf(1)(x, y, z), 0.01) },
        { color: '#f18bab', cell: TINY, box: [0.04, 0.65, -0.11, 0.16, 0.79, 0.02], sdf: (x, y, z) => smin(ell(x, y, z, 0.100, 0.712, -0.045, 0.038, 0.040, 0.038), ell(x, y, z, 0.100, 0.744, -0.045, 0.018, 0.026, 0.018), 0.02) },
      ], [0, 0, 0]))
      const NECK = [0, 0.222, 0.289]
      const head = new THREE.Group()
      head.position.set(NECK[0], NECK[1], NECK[2])
      const smile = [-0.062, -0.032, 0, 0.032, 0.062].map((x) => {
        const y = 0.262 + x * x * 6
        return [x, y, S.frontZ(face, x, y) + 0.010, 0.0105]
      })
      const blush = blushTint('#f08a8e', 0.182, 0.272, 0.044, 0.85)
      const faceMesh = sculpt('turtle_head', [
        { color: '#84d07b', box: [-0.31, 0.06, 0.12, 0.31, 0.55, 0.74], sdf: face, tint: (c, x, y, z) => { c.multiplyScalar(0.88 + 0.14 * Math.min(1, y / 0.45)); blush(c, x, y, z) } },
        { color: '#f7efd4', cell: FINE * 1.2, box: [-0.20, 0.06, 0.42, 0.20, 0.30, 0.76], sdf: patch(face, (x, y, z) => smax((Math.hypot(x / 0.150, (y - 0.186) / 0.070) - 1) * 0.070, 0.47 - z, 0.02), 0.012) },
        { color: '#284d22', cell: TINY, box: [-0.10, 0.23, 0.58, 0.10, 0.32, 0.75], sdf: (x, y, z) => chain(x, y, z, smile, 0.006) },
      ], NECK)
      faceMesh.position.set(0, 0, 0)
      const eyes = new THREE.Group()
      eyes.position.set(-NECK[0], -NECK[1], -NECK[2])
      addEyes(eyes, face, 0.128, 0.352, 0.056, 0.42)
      head.add(faceMesh, eyes)
      // 前後腳同一份，樞紐在殼緣內側
      const limb = (s, x, z) => {
        const m = sculpt('turtle_limb' + s, [
          {
            color: '#78cf72', cell: FINE * 1.2, box: [Math.min(s * 0.10, s * 0.62), -0.01, -0.16, Math.max(s * 0.10, s * 0.62), 0.22, 0.18],
            sdf: (px, y, pz) => smax(chain(px, (y - 0.080) * 1.35, pz, [[s * 0.200, 0.020, 0, 0.062], [s * 0.370, 0.006, 0.006, 0.074], [s * 0.480, -0.006, 0.022, 0.068]], 0.03) * 0.74, 0.024 - y, 0.012) + wobble(px, y, pz, 0.003, 4),
          },
          {
            color: '#f5ecd2', cell: TINY, box: [Math.min(s * 0.48, s * 0.61), 0.0, -0.09, Math.max(s * 0.48, s * 0.61), 0.12, 0.13],
            sdf: (px, y, pz) => Math.min(...[-1, 0, 1].map((k) => ell(px, y, pz, s * (0.545 - Math.abs(k) * 0.016), 0.056, 0.022 + k * 0.046, 0.026, 0.022, 0.020))),
          },
        ], [s * 0.265, 0.100, 0])
        m.position.set(s * x, 0.100, z)
        return m
      }
      const limbs = [limb(1, 0.265, 0.215), limb(-1, 0.265, 0.215), limb(1, 0.245, -0.230), limb(-1, 0.245, -0.230)]
      const tail = sculpt('turtle_tail', [{ color: '#78cf72', cell: FINE, box: [-0.10, 0.01, -0.58, 0.10, 0.20, -0.28], sdf: (x, y, z) => chain(x, y, z, [[0, 0.117, -0.350, 0.055], [0, 0.105, -0.450, 0.036], [0.012, 0.118, -0.515, 0.018]], 0.02) }], [0, 0.117, -0.370])
      rig.add(head, tail, ...limbs)
      rig.scale.setScalar(0.64)
      rig.position.y = -0.012
      return { rig, head, tail, limbs }
    }

    function build(spec) {
      const m = spec.kind === 'chick' ? chick(spec) : spec.kind === 'egg' ? egg(spec) : poultry(spec.kind)
      const bodyRig = new THREE.Group()
      const legL = foot(m.footF, '#e08a2e'), legR = foot(m.footF, '#e08a2e')
      legL.position.set(-m.footX, 0.07, 0.02)
      legR.position.set(m.footX, 0.07, 0.02)
      bodyRig.add(m.torso, legL, legR)
      bodyRig.scale.setScalar(m.scale)
      return { bodyRig, torso: m.torso, wingL: m.wingL, wingR: m.wingR, legL, legR, shellCap: m.shellCap || null }
    }
    return Object.assign(build, { frog, turtle })
  }

  // 前傾以臀部為軸，腳留在地上；啄食與走路共用
  function leanCritter(c, rx, rz, up) {
    const hip = 0.16
    c.torso.rotation.set(rx, 0, rz || 0)
    c.torso.position.set(0, hip * (1 - Math.cos(rx)) + (up || 0), -hip * Math.sin(rx))
  }
`
