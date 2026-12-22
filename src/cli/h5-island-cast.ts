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

  // 群友：髮型×服裝取四位主要角色沒用過的 12 種組合，各有 3 組配色；招牌配件（橘子髮夾、稻苗、眼鏡、飯糰）不外借
  const SKIN_FAIR = { skin: '#f0c8a8', skinWarm: '#e2906f', blush: '#e8806a', mouth: '#94402f' }
  const SKIN_WARM = { skin: '#dba880', skinWarm: '#c97a58', blush: '#cf7058', mouth: '#7e392b' }
  const SKIN_DEEP = { skin: '#a8714c', skinWarm: '#97573c', blush: '#a8503c', mouth: '#5e2a22' }
  const GUEST_LOOKS = [
    { hairStyle: 'buns', outfit: 'peacoat', shape: { girth: -0.010, flare: 0.8, stature: 0.98, eye: 1.06, smile: 1.2 }, trouser: '#4a4147', boot: '#5a3a30', sole: '#2b1f1a', button: '#d8b87a',
      ways: [
        { ...SKIN_FAIR, hair: '#2f2523', coat: '#6d4a66', coatTrim: '#5a3c55', scarf: '#d8b48a' },
        { ...SKIN_DEEP, hair: '#231a18', coat: '#b98a3e', coatTrim: '#9c7230', scarf: '#5f7f78' },
        { ...SKIN_WARM, hair: '#8a5230', coat: '#4c6b64', coatTrim: '#3d5852', scarf: '#d98f86' },
      ] },
    { hairStyle: 'bowl', outfit: 'duffle', shape: { flare: 0.9, stature: 0.95, cheek: 1.04 }, trouser: '#4b443c', boot: '#5d4030', sole: '#2c211b', button: '#d9b983', pack: '#7a5636', packTrim: '#9c6f48',
      ways: [
        { ...SKIN_WARM, hair: '#5a3a26', coat: '#2f5f5c', coatTrim: '#264e4b', scarf: '#d9775a', scarfStripe: '#f0dcb8' },
        { ...SKIN_FAIR, hair: '#a86f3e', coat: '#8c4a3a', coatTrim: '#743b2e', scarf: '#d9c49a', scarfStripe: '#5d7a86' },
        { ...SKIN_DEEP, hair: '#1f1917', coat: '#c9b38a', coatTrim: '#b09a70', scarf: '#7a3540', scarfStripe: '#ead7b2' },
      ] },
    { hairStyle: 'tousled', outfit: 'overalls', shape: { girth: 0.012, flare: 0.5, stature: 1.02, smile: 1.25 }, boot: '#6b452f', sole: '#2e221b', button: '#d8b25c',
      ways: [
        { ...SKIN_FAIR, hair: '#8a5a34', coat: '#b9503f', overall: '#4d6480', trouser: '#4d6480', scarf: '#e5d3a8' },
        { ...SKIN_WARM, hair: '#2b201c', coat: '#d9c9a4', overall: '#5b6e4c', trouser: '#5b6e4c', scarf: '#c5703c' },
        { ...SKIN_DEEP, hair: '#33231c', coat: '#5d8a8c', overall: '#8a5a3c', trouser: '#8a5a3c', scarf: '#e0b45a' },
      ] },
    { hairStyle: 'beanie', outfit: 'bow', shape: { girth: -0.012, flare: 1.4, stature: 0.96, eye: 1.08, smile: 1.3 }, trouser: '#e3d3b8', boot: '#6d3f38', sole: '#33221d', button: '#e0b860', pack: '#8f6a4a', packTrim: '#6e4d34',
      ways: [
        { ...SKIN_FAIR, hair: '#3a2a22', coat: '#b56a76', coatTrim: '#efe0c4', scarf: '#6f8f7a', hat: '#dfbd86', hatTrim: '#b56a76' },
        { ...SKIN_WARM, hair: '#6f4429', coat: '#6f8a6a', coatTrim: '#efe3c8', scarf: '#c9604a', hat: '#c9604a', hatTrim: '#efe3c8' },
        { ...SKIN_DEEP, hair: '#241b18', coat: '#c98a4a', coatTrim: '#f0e0c0', scarf: '#5a4a72', hat: '#5a4a72', hatTrim: '#e9c98a' },
      ] },
    { hairStyle: 'beanie', outfit: 'duffle', shape: { flare: 0.8, stature: 1.04, mouthW: 0.95 }, trouser: '#46423e', boot: '#4f3a2c', sole: '#271e19', button: '#e3cf9f', pack: '#4f5b48', packTrim: '#6a7760',
      ways: [
        { ...SKIN_WARM, hair: '#33251e', coat: '#a07a4e', coatTrim: '#886540', scarf: '#3f6b6a', scarfStripe: '#e8d8b4', hat: '#a8433a', hatTrim: '#ead9bd' },
        { ...SKIN_DEEP, hair: '#1f1816', coat: '#4a5a86', coatTrim: '#3c4a70', scarf: '#d9a441', scarfStripe: '#7a3a34', hat: '#d9a441', hatTrim: '#efe2c6' },
        { ...SKIN_FAIR, hair: '#b0713a', coat: '#6e6a62', coatTrim: '#5a5650', scarf: '#c2584a', scarfStripe: '#efe0c4', hat: '#e4d5b8', hatTrim: '#c2584a' },
      ] },
    { hairStyle: 'tousled', outfit: 'peacoat', shape: { girth: -0.014, flare: 0.5, stature: 1.06, smile: 0.8 }, trouser: '#57504a', boot: '#42302a', sole: '#241b17', button: '#cfa75a',
      ways: [
        { ...SKIN_FAIR, hair: '#b07a45', coat: '#45474f', coatTrim: '#373941', scarf: '#b8933f' },
        { ...SKIN_DEEP, hair: '#221a17', coat: '#7d3b3f', coatTrim: '#672e32', scarf: '#d8c8a6' },
        { ...SKIN_WARM, hair: '#4f3222', coat: '#b89a6c', coatTrim: '#9d8056', scarf: '#476a78' },
      ] },
    { hairStyle: 'bowl', outfit: 'bow', shape: { girth: -0.006, flare: 1.35, stature: 0.93, eye: 1.05, cheek: 1.05, smile: 1.2 }, trouser: '#e8dcc4', boot: '#5a4336', sole: '#2b211c', button: '#efd9a4', pack: '#a0623a', packTrim: '#7d4a2c',
      ways: [
        { ...SKIN_FAIR, hair: '#6b3a24', coat: '#5f7ba0', coatTrim: '#f0e4cc', scarf: '#c8553f' },
        { ...SKIN_WARM, hair: '#261d1a', coat: '#d08a72', coatTrim: '#f2e4c8', scarf: '#4f6f66' },
        { ...SKIN_DEEP, hair: '#3a261d', coat: '#8f9a5a', coatTrim: '#efe6c8', scarf: '#d98a3a' },
      ] },
    { hairStyle: 'buns', outfit: 'overalls', shape: { girth: 0.016, flare: 0.6, stature: 0.94, eye: 1.05, smile: 1.3 }, boot: '#5c4a3a', sole: '#2a211b', button: '#e6cf9a',
      ways: [
        { ...SKIN_WARM, hair: '#4a2c20', coat: '#9db8a0', overall: '#a04f3a', trouser: '#a04f3a', scarf: '#e0b04a' },
        { ...SKIN_FAIR, hair: '#c08848', coat: '#e6b8a4', overall: '#56708c', trouser: '#56708c', scarf: '#efe0c0' },
        { ...SKIN_DEEP, hair: '#1f1917', coat: '#e0c078', overall: '#5e4a6e', trouser: '#5e4a6e', scarf: '#c9654c' },
      ] },
    { hairStyle: 'beanie', outfit: 'overalls', shape: { girth: 0.026, flare: 0.5, stature: 0.95, cheek: 1.06 }, boot: '#7a4a32', sole: '#30231b', button: '#5a3e28',
      ways: [
        { ...SKIN_FAIR, hair: '#5a3a28', coat: '#d8c3a0', overall: '#66733f', trouser: '#66733f', scarf: '#8a3f4a', hat: '#d98a3a', hatTrim: '#efe2c4' },
        { ...SKIN_WARM, hair: '#2a1f1b', coat: '#8aa6b8', overall: '#b08a4c', trouser: '#b08a4c', scarf: '#a8483c', hat: '#4d6a58', hatTrim: '#e6d4a8' },
        { ...SKIN_DEEP, hair: '#2c1f1a', coat: '#c9705a', overall: '#4a5662', trouser: '#4a5662', scarf: '#e3cf9c', hat: '#b9a07a', hatTrim: '#c9705a' },
      ] },
    { hairStyle: 'bowl', outfit: 'peacoat', shape: { girth: 0.010, flare: 0.6, stature: 1.0, browY: -0.020, smile: 0.9 }, trouser: '#4d463f', boot: '#3f3029', sole: '#231b17', button: '#e0c07a',
      ways: [
        { ...SKIN_WARM, hair: '#1f1a1a', coat: '#94502f', coatTrim: '#7c4126', scarf: '#d9cfb8' },
        { ...SKIN_FAIR, hair: '#7a4a2c', coat: '#5a6f58', coatTrim: '#4a5d49', scarf: '#d9a0a0' },
        { ...SKIN_DEEP, hair: '#2a1e1a', coat: '#8fa3ad', coatTrim: '#768a94', scarf: '#b5602f' },
      ] },
    { hairStyle: 'buns', outfit: 'duffle', shape: { flare: 1.0, stature: 0.97, eye: 1.08, smile: 1.2 }, trouser: '#55494a', boot: '#6e4634', sole: '#2f221c', button: '#e8d2a0', pack: '#8a5a48', packTrim: '#a97660',
      ways: [
        { ...SKIN_DEEP, hair: '#2a1c18', coat: '#55659a', coatTrim: '#465485', scarf: '#e3a9a0', scarfStripe: '#f2e4cc' },
        { ...SKIN_FAIR, hair: '#9a5a32', coat: '#c7a06a', coatTrim: '#ad8752', scarf: '#6b4a72', scarfStripe: '#ecd8b0' },
        { ...SKIN_WARM, hair: '#33231d', coat: '#a85a5a', coatTrim: '#8f4848', scarf: '#e6d6b0', scarfStripe: '#5a7a70' },
      ] },
    { hairStyle: 'tousled', outfit: 'bow', shape: { girth: -0.010, flare: 1.2, stature: 1.0, smile: 1.1 }, trouser: '#d9c8a8', boot: '#4a3830', sole: '#271e1a', button: '#f0dca8', pack: '#5a4636', packTrim: '#75593f',
      ways: [
        { ...SKIN_WARM, hair: '#3f2a20', coat: '#c79a48', coatTrim: '#f0e2c2', scarf: '#8a3440' },
        { ...SKIN_DEEP, hair: '#1e1716', coat: '#4a7a80', coatTrim: '#efe0c0', scarf: '#e0a04a' },
        { ...SKIN_FAIR, hair: '#c98f52', coat: '#7a5a80', coatTrim: '#efe2cc', scarf: '#d9b45a' },
      ] },
  ]
  // 同一個 uid 不論何時、在哪個場景、由誰看，都是同一副模樣
  function uidHash(uid) {
    let h = 2166136261
    for (const ch of String(uid || '')) h = Math.imul(h ^ ch.codePointAt(0), 16777619)
    h = Math.imul(h ^ (h >>> 15), 2246822519)
    return (h ^ (h >>> 13)) >>> 0
  }
  function guestRole(uid) {
    const h = uidHash(uid)
    return 'g' + (h % GUEST_LOOKS.length) + '.' + (Math.floor(h / GUEST_LOOKS.length) % 3)
  }
  function avatarLook(role) {
    if (AVATAR_CAST[role]) return Object.assign({ key: role, shapeKey: role }, AVATAR_CAST[role])
    const m = /^g(\d+)\.(\d)$/.exec(role)
    const base = m && GUEST_LOOKS[Number(m[1])]
    if (!base || !base.ways[Number(m[2])]) throw new Error('unknown avatar role: ' + role)
    return Object.assign({ key: role, shapeKey: 'g' + m[1] }, base, base.ways[Number(m[2])])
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
      const cream = new kit.THREE.Color('#f6dcae'), rind = new kit.THREE.Color(kit.look.clip || '#ffffff')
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
      ].concat(kit.look.clip ? [{ sdf: disc, box: [0.17, 1.25, 0.17, 0.36, 1.44, 0.36], color: kit.look.clip, tint: slice, cell: kit.low ? 0.016 : 0.009 }] : [])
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
      ].concat(kit.look.frame ? [{ sdf: glasses, box: [-0.44, 0.96, -0.02, 0.44, 1.20, 0.46], color: kit.look.frame, cell: kit.low ? 0.015 : 0.0095 }] : [])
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
      ].concat(kit.look.sprout ? [{ sdf: sprout, box: [-0.16, 1.42, -0.10, 0.18, 1.75, 0.08], color: kit.look.sprout, cell: kit.tiny }] : [])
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
      ].concat(look.rice ? [
        { sdf: onigiri, box: [-0.09, 0.43, 0.18, 0.09, 0.58, 0.42], color: look.rice, cell: tiny },
        { sdf: nori, box: [-0.05, 0.43, 0.18, 0.05, 0.51, 0.42], color: look.nori, cell: kit.low ? 0.016 : 0.009 },
      ] : [])
    },
  }

  const CLAY_SLOTS = ['head', 'body', 'armL', 'legL', 'armR', 'legR']
  const CLAY_NECK = [0, 0.80, 0]

  // 角色塑形：列出六個部位各要捏哪些零件，座標單位沿用舊版（腳底 y=0，頭頂約 y=1.5）
  function planAvatar(THREE, look, cell, low) {
    const P = Object.assign({ girth: 0, flare: 1, cheek: 1, stature: 1, eye: 1, mouthW: 1, smile: 1, browTilt: 0, browY: 0 }, look.shape)
    const S = createClaySculptor(THREE)
    const { ell, cap, chain, smin, smax, wobble } = S
    const thin = cell * 0.72
    const jobs = {}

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
    const NECK = CLAY_NECK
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
    const brows = look.hairStyle === 'buns' ? [] : [{ sdf: brow, box: [-0.26, 1.09, 0.16, 0.26, 1.31, 0.44], color: look.hair, cell: Math.min(0.016, thin * 0.6) }]
    const kit = { THREE, S, P, look, cell, thin, low, face, coat, coatZ, tiny: Math.max(0.011, thin * 0.6) }
    const headParts = AVATAR_HAIR[look.hairStyle](kit)
    const wear = AVATAR_OUTFIT[look.outfit](kit)
    jobs.head = [[
      { sdf: face, box: [-0.52, 0.50, -0.42, 0.52, 1.50, 0.46], color: look.skin, tint: skinTint },
      { sdf: mouth, box: [-0.10, 0.92, 0.20, 0.10, 1.01, 0.43], color: look.mouth, cell: Math.min(0.011, thin * 0.4) },
    ].concat(brows, headParts), NECK, [wear[0].sdf]]

    const w = P.girth
    jobs.body = [[
      { sdf: coat, box: [-0.46 - w, 0.14, -0.44 - w, 0.46 + w, 0.80, 0.44 + w], color: look.coat },
    ].concat(wear), [0, 0, 0], [face, shoulderOnly(sleeve(-1)), shoulderOnly(sleeve(1))]]

    for (const s of [-1, 1]) {
      const k = s < 0 ? 'L' : 'R'
      const lo = (a, b) => Math.min(s * a, s * b), hi = (a, b) => Math.max(s * a, s * b)
      const sh = [s * (0.235 + dx), 0.655, 0]
      jobs['arm' + k] = [[
        { sdf: sleeve(s), box: [lo(0.10, 0.50 + dx), 0.28, -0.15, hi(0.10, 0.50 + dx), 0.78, 0.20], color: look.coat },
        { sdf: hand(s), box: [lo(0.20, 0.48 + dx), 0.24, -0.02, hi(0.20, 0.48 + dx), 0.44, 0.19], color: look.skin, cell: thin },
      ], sh, [shoulderOnly(coat)]]
      // 樞紐在髖部；走路程式以 z=0.04 為站立基準
      jobs['leg' + k] = [[
        { sdf: trouser(s), box: [lo(-0.05, 0.25), 0.0, -0.13, hi(-0.05, 0.25), 0.40, 0.13], color: look.trouser },
        { sdf: boot(s), box: [lo(-0.05, 0.28), -0.03, -0.16, hi(-0.05, 0.28), 0.30, 0.25], color: look.boot, cell: thin },
        { sdf: sole(s), box: [lo(-0.05, 0.28), -0.05, -0.17, hi(-0.05, 0.28), 0.08, 0.25], color: look.sole, cell: thin },
      ], [0, 0.30, 0.04], [coat]]
    }
    // 外框留白是照近看版的格子抓的，粗格子要多留一圈才不會切到形體
    if (low) for (const job of Object.values(jobs)) job[0] = job[0].map((q) => ({ ...q, box: q.box.map((v, i) => v + (i < 3 ? -cell : cell)) }))
    return { S, jobs, cell }
  }


  // ── 捏製與快取 ──
  // high：近看；low：遠看，三角面約為五分之一
  function clayCell(look, level) {
    if (level === 'low') return 0.055
    const coarse = Boolean(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)
    return coarse ? 0.036 : (look.key === 'me' ? 0.025 : 0.029)
  }
  // 島嶼與水族館是兩包獨立腳本，靠 window 共用，進第二個場景時不必重捏
  function clayBakes(look, level) {
    const all = window.__CLAY_CAST_CACHE__ || (window.__CLAY_CAST_CACHE__ = { shapes: {}, paints: {} })
    const size = '@' + clayCell(look, level)
    const shapes = all.shapes[look.shapeKey + size] || (all.shapes[look.shapeKey + size] = {})
    const paints = all.paints[look.key + size] || (all.paints[look.key + size] = {})
    return { shapes, paints, ready: CLAY_SLOTS.every((k) => paints[k]) }
  }
  function* bakeSteps(THREE, look, level) {
    const { shapes, paints, ready } = clayBakes(look, level)
    if (ready) return
    const plan = planAvatar(THREE, look, clayCell(look, level), level === 'low')
    for (const k of CLAY_SLOTS) {
      const [parts, pivot, near] = plan.jobs[k]
      if (!shapes[k]) shapes[k] = yield* plan.S.shapeSteps(parts, pivot, plan.cell, near)
      if (!paints[k]) paints[k] = plan.S.paint(parts, pivot, shapes[k])
      yield
    }
  }
  // 場景內同造型共用 BufferGeometry，隨材質一起釋放；玩家離開不可釋放它們
  function clayStore(mat) {
    return mat.userData.clayStore || (mat.userData.clayStore = { geos: {}, eye: null })
  }
  function disposeClayStore(mat) {
    const store = mat.userData.clayStore
    if (!store) return
    for (const set of Object.values(store.geos)) for (const g of Object.values(set)) g.dispose()
    if (store.eye) for (const o of Object.values(store.eye)) o.dispose()
    mat.userData.clayStore = null
  }
  function clayGeometries(THREE, mat, look, level) {
    const store = clayStore(mat), key = look.key + '@' + level
    if (store.geos[key]) return store.geos[key]
    for (const step of bakeSteps(THREE, look, level)) void step
    const { shapes, paints } = clayBakes(look, level)
    const S = createClaySculptor(THREE), set = {}
    for (const k of CLAY_SLOTS) {
      set[k] = S.toGeometry(shapes[k], paints[k])
      set[k].userData.shared = true
    }
    return (store.geos[key] = set)
  }

  // 眼皮是替換件：半闔與全闔各捏一份，眨眼時整片換上，不壓扁眼球
  function clayLids(THREE, mat, look, sockets) {
    const store = clayStore(mat), key = look.key + '@lids'
    if (!store.geos[key]) {
      const S = createClaySculptor(THREE), { ell, chain, smax } = S
      const build = (shut) => {
        const parts = []
        for (const [ex, ey, ez, ry, size] of sockets) {
          const c = Math.cos(ry), s = Math.sin(ry)
          const local = (f) => (x, y, z) => f((x - ex) * c - (z - ez) * s, y - ey, (x - ex) * s + (z - ez) * c)
          const w = 0.052 * size, h = 0.064 * size, d = 0.044
          const box = [ex - 0.08 * size, ey - 0.09 * size, ez - 0.07, ex + 0.08 * size, ey + 0.09 * size, ez + 0.07]
          const rim = shut ? [-0.016, -0.026, -0.016] : [-0.004, 0.016, -0.004]
          const lash = [-1, 0, 1].map((k, i) => {
            const lx = k * w * 0.80, ly = rim[i] * size
            return [lx, ly, d * Math.sqrt(Math.max(0, 1 - Math.pow(lx / w, 2) - Math.pow(ly / h, 2))), 0.0075]
          })
          parts.push(
            { sdf: local((x, y, z) => { const q = ell(x, y, z, 0, 0, 0, w, h, d); return shut ? q : smax(q, (rim[1] - 0.020 * Math.pow(x / (w * 0.8), 2)) * size - y, 0.008) }), box, color: look.skin },
            { sdf: local((x, y, z) => chain(x, y, z, lash, 0.006)), box, color: '#2a1c18' }
          )
        }
        const geo = S.build(parts, CLAY_NECK, 0.0095, null)
        geo.userData.shared = true
        return geo
      }
      store.geos[key] = { half: build(false), shut: build(true) }
    }
    const set = store.geos[key]
    return { half: new THREE.Mesh(set.half, mat), shut: new THREE.Mesh(set.shut, mat) }
  }

  // 組裝：關節樞紐與近遠版本無關，切換時只換 mesh.geometry
  function createSculptedAvatar(THREE, mat, look, level) {
    const geos = clayGeometries(THREE, mat, look, level)
    const plan = planAvatar(THREE, look, clayCell(look, level), level === 'low')
    const bodyRig = new THREE.Group()
    const headRig = new THREE.Group()
    headRig.position.set(CLAY_NECK[0], CLAY_NECK[1], CLAY_NECK[2])
    // 腰部以上自成一組：重心轉移時上身動、雙腳留在原地
    const torso = new THREE.Group()
    torso.add(headRig)
    bodyRig.add(torso)
    const meshes = {}
    for (const k of CLAY_SLOTS) {
      const m = meshes[k] = new THREE.Mesh(geos[k], mat)
      m.castShadow = true
      // 腿的零件本來就以左右位置定義，樞紐同在中線
      if (k === 'head') headRig.add(m)
      else {
        if (k !== 'body') m.position.set(...plan.jobs[k][1])
        ;(k === 'legL' || k === 'legR' ? bodyRig : torso).add(m)
      }
    }

    // ── 眼睛：嵌入臉部的亮面黑珠，眼白光點兩顆 ──
    const store = clayStore(mat)
    if (!store.eye) {
      store.eye = {
        ball: new THREE.SphereGeometry(0.05, 20, 16),
        shine: new THREE.SphereGeometry(0.0145, 10, 8),
        glint: new THREE.SphereGeometry(0.007, 8, 6),
        ballMat: new THREE.MeshStandardMaterial({ color: '#17151a', roughness: 0.10, metalness: 0.0 }),
        shineMat: new THREE.MeshBasicMaterial({ color: '#fffaf0' }),
      }
      for (const o of Object.values(store.eye)) o.userData.shared = true
    }
    const E = store.eye
    const eyes = new THREE.Group(), sockets = []
    for (const s of [-1, 1]) {
      const ex = s * 0.142, ey = 1.085, ez = plan.S.frontZ(plan.jobs.head[0][0].sdf, ex, ey)
      const size = (look.shape && look.shape.eye) || 1
      sockets.push([ex, ey, ez - 0.004, s * 0.36, size])
      const eye = new THREE.Mesh(E.ball, E.ballMat)
      eye.scale.set(0.92 * size, 1.18 * size, 0.62)
      eye.position.set(ex, ey - CLAY_NECK[1], ez - 0.004)
      eye.rotation.y = s * 0.36
      const shine = new THREE.Mesh(E.shine, E.shineMat)
      shine.position.set(ex - 0.014, ey - CLAY_NECK[1] + 0.024, ez + 0.022)
      const glint = new THREE.Mesh(E.glint, E.shineMat)
      glint.position.set(ex + 0.016, ey - CLAY_NECK[1] - 0.022, ez + 0.022)
      eyes.add(eye, shine, glint)
    }
    headRig.add(eyes)
    // 身高差做在內層，外層 bodyRig 的縮放由各場景的走路程式控制
    const outer = new THREE.Group()
    bodyRig.scale.setScalar((look.shape && look.shape.stature) || 1)
    outer.add(bodyRig)
    return { bodyRig: outer, torso, headRig, eyes, lids: { half: null, shut: null, make: () => clayLids(THREE, mat, look, sockets) }, armL: meshes.armL, armR: meshes.armR, legL: meshes.legL, legR: meshes.legR, legRestY: 0.30, clay: { look, level, meshes, mat } }
  }

  // ── 人物不互穿（兩個場景共用）──
  // mover 與 others 都有 x、z；每次最多移動 maxStep，place 負責避開場景障礙
  // heading 為行進方向：被擋時順著對方身側滑過，而不是頂著走
  function keepApart(mover, others, minD, maxStep, place, heading) {
    const x0 = mover.x, z0 = mover.z
    let left = maxStep
    for (let pass = 0; pass < 2; pass++) for (const o of others) {
      if (o === mover || left < 1e-5) continue
      let dx = mover.x - o.x, dz = mover.z - o.z
      const d = Math.hypot(dx, dz), need = minD - d
      if (need < 1e-4) continue
      // 同點出生時沒有方向可推，各自依對方的識別碼散開
      if (d < 0.001) { dx = Math.cos(o.seed || 0); dz = Math.sin(o.seed || 0) } else { dx /= d; dz /= d }
      const step = Math.min(need, left)
      left -= step
      let px = dx * step, pz = dz * step
      if (heading) {
        const side = (heading.x * -dz + heading.z * dx >= 0 ? 1 : -1) * step * 0.6
        px += -dz * side; pz += dx * side
      }
      let p = place(mover.x, mover.z, mover.x + px, mover.z + pz)
      let gain = Math.hypot(p.x - o.x, p.z - o.z) - d
      // 背後是障礙物退不開：改往兩側找出路，都不行就留在原地
      if (gain < step * 0.3) for (const side of [-1, 1]) {
        const q = place(mover.x, mover.z, mover.x + (dx * 0.3 - dz * side) * step, mover.z + (dz * 0.3 + dx * side) * step)
        const g = Math.hypot(q.x - o.x, q.z - o.z) - d
        if (g > gain) { gain = g; p = q }
      }
      if (gain <= 0) continue
      mover.x = p.x; mover.z = p.z
    }
    return Math.hypot(mover.x - x0, mover.z - z0)
  }
  // 場景碰撞或旁人推擠可能把人推向另一個人：已經太近時，任何一步都不准比原本更靠近
  function holdBack(mover, others, minD, prevX, prevZ) {
    for (const o of others) {
      if (o === mover) continue
      const d = Math.hypot(mover.x - o.x, mover.z - o.z)
      if (d < minD - 0.04 && d < Math.hypot(prevX - o.x, prevZ - o.z)) { mover.x = prevX; mover.z = prevZ; return }
    }
  }
  // 玩家專用：有人站在窄道裡、兩側都繞不過時，間距逐漸放寬，避免有人站著就堵死通道
  function keepPlayerApart(me, others, minD, dt, place, prevX, prevZ, moving) {
    const heading = moving ? { x: Math.sin(me.rot), z: Math.cos(me.rot) } : null
    const room = minD * (1 - 0.6 * Math.max(0, Math.min(1, (me.squeezeT || 0) - 0.6)))
    const pushed = keepApart(me, others, room, 7.5 * dt, place, heading)
    holdBack(me, others, room, prevX, prevZ)
    // 擠過去的途中維持放寬，離開對方身邊才恢復
    const passing = moving && others.some((o) => Math.hypot(me.x - o.x, me.z - o.z) < minD + 0.02)
    let stuck = passing && (me.x - prevX) * heading.x + (me.z - prevZ) * heading.z < 0.9 * dt
    // 沒有人也走不過去（頂著牆或池邊）就不算被人堵住
    if (stuck) {
      const free = place(prevX, prevZ, prevX + heading.x * 4 * dt, prevZ + heading.z * 4 * dt)
      stuck = Math.hypot(free.x - prevX, free.z - prevZ) > 2.4 * dt
    }
    // 對方身旁任一側站得下就該繞過去，兩側都沒路才算通道被堵
    if (stuck) {
      const standable = (x, z) => {
        const q = place(x, z, x, z)
        return Math.hypot(q.x - x, q.z - z) < 0.08 && !others.some((o) => Math.hypot(o.x - x, o.z - z) < minD * 0.9)
      }
      stuck = others.some((o) => {
        const dx = o.x - me.x, dz = o.z - me.z
        if (Math.hypot(dx, dz) > minD + 0.02 || dx * heading.x + dz * heading.z <= 0) return false
        const sx = -heading.z * minD, sz = heading.x * minD
        return !standable(o.x + sx, o.z + sz) && !standable(o.x - sx, o.z - sz)
      })
    }
    me.squeezeT = Math.max(0, Math.min(1.6, (me.squeezeT || 0) + (stuck ? dt : passing ? 0 : -dt * 0.7)))
    return pushed
  }
  // 前方有人就提早側身繞過；選定一側後維持到通過為止，免得左右猶豫。回傳單位方向
  function steerClear(mover, dx, dz, others, radius) {
    let near = null, best = radius
    for (const o of others) {
      if (o === mover) continue
      const ox = o.x - mover.x, oz = o.z - mover.z, d = Math.hypot(ox, oz)
      if (d < best && ox * dx + oz * dz > -0.1 * d) { best = d; near = o }
    }
    if (!near) { mover.dodge = null; return { x: dx, z: dz } }
    const ox = (near.x - mover.x) / (best || 1), oz = (near.z - mover.z) / (best || 1)
    if (!mover.dodge || mover.dodge.who !== near) mover.dodge = { who: near, side: dx * -oz + dz * ox >= 0 ? 1 : -1 }
    const w = Math.min(1, (1 - best / radius) * 2.2), side = mover.dodge.side
    // 愈近愈貼著對方外圍走，不再往對方方向前進
    const into = Math.max(0, dx * ox + dz * oz) * w
    const x = dx - ox * into - oz * side * w, z = dz - oz * into + ox * side * w
    const l = Math.hypot(x, z) || 1
    return { x: x / l, z: z / l }
  }
  // 走路、讓路、推擠先合成這一格想去的位置，再限速並平滑成連續速度；回傳實際速率
  function glide(mover, fromX, fromZ, maxV, dt, place) {
    let vx = (mover.x - fromX) / dt, vz = (mover.z - fromZ) / dt
    const v = Math.hypot(vx, vz)
    if (v > maxV) { vx *= maxV / v; vz *= maxV / v }
    const k = 1 - Math.exp(-dt * 9)
    mover.vx = (mover.vx || 0) + (vx - (mover.vx || 0)) * k
    mover.vz = (mover.vz || 0) + (vz - (mover.vz || 0)) * k
    mover.x = fromX; mover.z = fromZ
    // 兩股力量抵銷時就站定，不原地微顫
    if (Math.hypot(mover.vx, mover.vz) < 0.2) return 0
    const p = place(fromX, fromZ, fromX + mover.vx * dt, fromZ + mover.vz * dt)
    const mx = p.x - fromX, mz = p.z - fromZ, m = Math.hypot(mx, mz), lim = maxV * dt
    const c = m > lim ? lim / m : 1
    mover.x = fromX + mx * c; mover.z = fromZ + mz * c
    return (m * c) / dt
  }
  // 繞障礙、被推開加總後仍不超過 maxV，避免瞬間衝出去
  function capStep(mover, prevX, prevZ, maxStep) {
    const dx = mover.x - prevX, dz = mover.z - prevZ, d = Math.hypot(dx, dz)
    if (d > maxStep) { mover.x = prevX + (dx / d) * maxStep; mover.z = prevZ + (dz / d) * maxStep }
  }
  // 朝實際前進方向慢慢轉身
  function turnToward(rot, vx, vz, dt, rate) {
    const d = Math.atan2(vx, vz) - rot
    return rot + Math.atan2(Math.sin(d), Math.cos(d)) * (1 - Math.exp(-dt * (rate || 7)))
  }
  // 目的地被人站住時，走到旁邊就算到了
  function crowdReach(dest, others, minD, reach) {
    return others.some((o) => Math.hypot(o.x - dest.x, o.z - dest.z) < minD) ? minD + 0.12 : reach
  }

  // ── 近遠切換 ──
  // 依角色在畫面上的高度（實際像素）決定；進出門檻錯開，免得在邊界來回跳
  const CLAY_HIGH_PX = 120, CLAY_LOW_PX = 100, CLAY_MAX_HIGH = 8, CLAY_BAKE_MS = 4
  const clayQueue = []
  let clayPrewarmed = false
  function queueClayBake(THREE, look, level) {
    const id = look.key + '@' + level
    if (clayQueue.some((q) => q.id === id)) return
    clayQueue.push({ id, steps: bakeSteps(THREE, look, level) })
  }
  function updateClayLod(THREE, avatars, camera, viewH) {
    const unit = viewH / (2 * Math.tan(camera.fov * Math.PI / 360))
    // 離線算圖要一律用近看版，見 scripts/render-veil-plates.js
    const forced = window.__CLAY_LOD__
    const list = []
    for (const av of avatars) {
      if (!av || !av.clay) continue
      const px = unit * 1.6 * av.bodyRig.scale.y / Math.max(0.1, camera.position.distanceTo(av.group.position))
      list.push({ clay: av.clay, px })
    }
    list.sort((a, b) => b.px - a.px)
    list.forEach(({ clay, px }, i) => {
      const near = px > (clay.level === 'high' ? CLAY_LOW_PX : CLAY_HIGH_PX) && i < CLAY_MAX_HIGH
      const want = forced || (near ? 'high' : 'low')
      if (want === clay.level) return
      if (!clayBakes(clay.look, want).ready) return queueClayBake(THREE, clay.look, want)
      const geos = clayGeometries(THREE, clay.mat, clay.look, want)
      for (const k of CLAY_SLOTS) clay.meshes[k].geometry = geos[k]
      clay.level = want
    })
    // 群友隨時會來，先把 12 種形狀的遠看版在閒暇時捏好
    if (!clayPrewarmed && !clayQueue.length) {
      clayPrewarmed = true
      GUEST_LOOKS.forEach((_, i) => queueClayBake(THREE, avatarLook('g' + i + '.0'), 'low'))
    }
    const until = performance.now() + CLAY_BAKE_MS
    while (clayQueue.length && performance.now() < until) if (clayQueue[0].steps.next().done) clayQueue.shift()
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
    const slide = 0.045, swing = 0.34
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
    if (av.headRig) av.headRig.rotation.z = c * 0.030 * a + (av.headTilt || 0)
    // 手與同側的腳反向擺動
    av.armL.rotation.x = s * 0.38 * a
    av.armR.rotation.x = -s * 0.38 * a * (1 - av.waveMix) - 2.05 * av.waveMix
    if (av.shadow) av.shadow.scale.set(1, 1, 1)
  }

  // ── 站著也有生命：眨眼、轉頭看人、換腳站（兩個場景共用）──
  // 與步態同樣停拍，每秒 CLAY_FPS 格；每位各走各的節奏，不會整群同步
  const CLAY_FPS = 12, HEAD_TURN_MAX = 0.62
  const LID_FRAMES = ['half', 'shut', 'half']
  function setClayLid(av, name) {
    const lids = av.lids
    if (name && !lids.half) {
      Object.assign(lids, lids.make())
      av.headRig.add(lids.half, lids.shut)
    }
    if (lids.half) { lids.half.visible = name === 'half'; lids.shut.visible = name === 'shut' }
    av.eyes.visible = name !== 'shut'
  }
  function updateClayLife(avatars, dt) {
    const rnd = (a, b) => a + Math.random() * (b - a)
    const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))
    for (const av of avatars) {
      const L = av.life || (av.life = { tick: rnd(0, 0.08), blink: rnd(0.6, 4), lid: -1, think: rnd(0, 2), who: null, glance: 0, nod: 0, yaw: 0, pitch: 0, side: Math.random() < 0.5 ? -1 : 1, hold: rnd(0.5, 3), sway: 0 })
      L.tick += dt
      if (L.tick < 1 / CLAY_FPS) continue
      const h = Math.min(0.25, L.tick)
      L.tick = 0
      const idle = 1 - (av.gaitMix || 0)

      // 眨眼：間隔不規則，偶爾連眨兩下
      if (L.lid >= 0) {
        L.lid++
        if (L.lid >= LID_FRAMES.length) { L.lid = -1; L.blink = Math.random() < 0.15 ? 0.12 : rnd(2.2, 5.6) }
      } else if ((L.blink -= h) <= 0) L.lid = 0
      setClayLid(av, L.lid >= 0 ? LID_FRAMES[L.lid] : null)

      // 視線：附近有人就多半看著對方，不然隨意看看四周；走路時大致朝前
      const me = av.group.position, face = av.group.rotation.y
      const bearing = (o) => wrap(Math.atan2(o.group.position.x - me.x, o.group.position.z - me.z) - face)
      if ((L.think -= h) <= 0) {
        L.think = rnd(1.4, 4)
        L.who = null
        let near = 3.4
        if (Math.random() < 0.75) for (const o of avatars) {
          if (o === av) continue
          const d = Math.hypot(o.group.position.x - me.x, o.group.position.z - me.z)
          if (d < near && Math.abs(bearing(o)) < 1.5) { near = d; L.who = o }
        }
        L.glance = L.who || Math.random() < 0.4 ? 0 : rnd(-0.55, 0.55)
        L.nod = L.who ? 0 : rnd(-0.07, 0.09)
      }
      // 對方走到背後或離開場景就不再盯著
      if (L.who && (!L.who.group.parent || Math.abs(bearing(L.who)) > 1.7)) { L.who = null; L.glance = 0 }
      const want = Math.max(-HEAD_TURN_MAX, Math.min(HEAD_TURN_MAX, L.who ? bearing(L.who) : L.glance)) * (0.3 + 0.7 * idle)
      const turn = want - L.yaw
      if (Math.abs(turn) > 0.025) L.yaw += Math.max(-0.17, Math.min(0.17, turn * 0.42))
      L.pitch += (L.nod * idle - L.pitch) * 0.35

      // 換腳站：上身移到支撐腳上方，頭保持端正，另一隻腳略往外開
      if ((L.hold -= h) <= 0) { L.hold = rnd(2.6, 5.5); L.side = -L.side }
      L.sway += (L.side * idle - L.sway) * 0.28
      const roll = -L.sway * 0.042, hip = 0.30
      av.torso.rotation.z = roll
      av.torso.position.set(L.sway * 0.020 + Math.sin(roll) * hip, hip * (1 - Math.cos(roll)), 0)
      av.legL.rotation.y = -Math.max(0, L.sway) * 0.16
      av.legR.rotation.y = Math.max(0, -L.sway) * 0.16
      av.headRig.rotation.y = L.yaw
      av.headRig.rotation.x = L.pitch
      av.headTilt = -roll * 0.7 - L.yaw * 0.06
    }
  }

  // 兩個場景唯一的角色入口：role 為 AVATAR_CAST 的鍵，或 guestRole(uid) 給的群友造型
  // 群友是在遊戲進行中加入，先用遠看版，走近才在背景捏細
  function createCastAvatarRig(THREE, role) {
    return createSculptedAvatar(THREE, createSculptClayMat(THREE), avatarLook(role), AVATAR_CAST[role] ? 'high' : 'low')
  }
`
