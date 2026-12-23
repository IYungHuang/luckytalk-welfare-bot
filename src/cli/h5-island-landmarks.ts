// 100% 純 Three.js 程序化黏土 × 層次紙藝（Clay × Layered Papercraft）地標與建設模組
// 提供 LANDMARK_REGISTRY、UPGRADE_REGISTRY、buildIslandLandmarks、buildIslandFountain、
// buildIslandPondAndDock、buildIslandUpgrades 供 h5-island-client.ts 串接。

export const ISLAND_LANDMARKS_JS = String.raw`
  // ── 地標與建設資料驅動註冊表（單一事實來源）──
  const LANDMARK_REGISTRY = []
  const LANDMARKS = LANDMARK_REGISTRY
  const LANDMARK_DEFS = LANDMARK_REGISTRY

  function registerLandmark(def) {
    if (!def || !def.id) return def
    const norm = Object.assign({}, def, {
      r: def.r !== undefined ? def.r : (def.radius !== undefined ? def.radius : 3.0),
      radius: def.radius !== undefined ? def.radius : (def.r !== undefined ? def.r : 3.0),
      labelH: def.labelH !== undefined ? def.labelH : (def.labelHeight !== undefined ? def.labelHeight : 2.9),
      labelHeight: def.labelHeight !== undefined ? def.labelHeight : (def.labelH !== undefined ? def.labelH : 2.9),
      actions: Array.isArray(def.actions) && def.actions.length > 0 ? def.actions : (def.action ? [def.action] : []),
      action: def.action || (Array.isArray(def.actions) && def.actions[0]) || null,
    })
    const idx = LANDMARK_REGISTRY.findIndex((item) => item.id === norm.id)
    if (idx >= 0) LANDMARK_REGISTRY[idx] = norm
    else LANDMARK_REGISTRY.push(norm)
    return norm
  }

  const UPGRADE_REGISTRY = []
  const UPGRADE_DEFS = UPGRADE_REGISTRY

  function registerUpgrade(def) {
    if (!def || !def.id) return def
    const idx = UPGRADE_REGISTRY.findIndex((item) => item.id === def.id)
    if (idx >= 0) UPGRADE_REGISTRY[idx] = def
    else UPGRADE_REGISTRY.push(def)
    return def
  }

  // ── 共用紙藝／發光配接輔助工具（無外部資源、零反引號）──
  function makeLandmarkHelpers(ctx) {
    const THREE = ctx.THREE
    const paperMat = (hex, opts) => {
      if (ctx.paperMat) return ctx.paperMat(hex, opts)
      return ctx.clayMat(hex, opts)
    }
    const clayMat = (hex, opts) => ctx.clayMat(hex, opts)
    const regGlow = (mat, nightInt, dayInt, duskInt) => {
      const nI = nightInt !== undefined ? nightInt : 2.4
      const dI = dayInt !== undefined ? dayInt : 0.0
      const uI = duskInt !== undefined ? duskInt : (dI * 0.35 + nI * 0.65)
      mat.userData.glowCurve = { day: dI, dusk: uI, night: nI }
      if (ctx.regNightGlow) return ctx.regNightGlow(mat, nI, dI, uI)
      return mat
    }
    const makeYard = () => (ctx.createClayYard ? ctx.createClayYard(THREE) : null)
    const makePaperYard = () => (ctx.createPaperYard ? ctx.createPaperYard(THREE) : null)

    function roundBox(w, h, d, r) {
      if (ctx.makeRoundedBoxGeo) {
        return ctx.makeRoundedBoxGeo.length >= 5
          ? ctx.makeRoundedBoxGeo(THREE, w, h, d, r)
          : ctx.makeRoundedBoxGeo(w, h, d, r)
      }
      const bw = Math.max(0.01, w), bh = Math.max(0.01, h), bd = Math.max(0.01, d)
      const rad = Math.max(0.002, Math.min(r !== undefined ? r : 0.07, bw * 0.36, bh * 0.36, bd * 0.36))
      const hw = Math.max(0.001, bw * 0.5 - rad), hh = Math.max(0.001, bh * 0.5 - rad)
      const sh = new THREE.Shape()
      sh.moveTo(-hw, -hh - rad); sh.lineTo(hw, -hh - rad)
      sh.quadraticCurveTo(hw + rad, -hh - rad, hw + rad, -hh); sh.lineTo(hw + rad, hh)
      sh.quadraticCurveTo(hw + rad, hh + rad, hw, hh + rad); sh.lineTo(-hw, hh + rad)
      sh.quadraticCurveTo(-hw - rad, hh + rad, -hw - rad, hh); sh.lineTo(-hw - rad, -hh)
      sh.quadraticCurveTo(-hw - rad, -hh - rad, -hw, -hh - rad)
      const g = new THREE.ExtrudeGeometry(sh, {
        depth: Math.max(0.006, bd - rad * 2),
        bevelEnabled: true,
        bevelThickness: rad,
        bevelSize: rad * 0.35,
        bevelSegments: 2,
        curveSegments: 4,
      })
      g.center()
      return g
    }

    function lathe(pts, segs) {
      if (ctx.makeLatheGeo) {
        return ctx.makeLatheGeo.length >= 3
          ? ctx.makeLatheGeo(THREE, pts, segs)
          : ctx.makeLatheGeo(pts, segs)
      }
      return new THREE.LatheGeometry(
        pts.map(([x, y]) => new THREE.Vector2(Math.max(0.001, x), y)),
        segs || 24
      )
    }

    // 層次剪紙輪廓幾何輔助（ExtrudeGeometry 搭配細微摺紙倒角）
    function makePaperCutGeo(shape, depth, bevel) {
      const d = depth !== undefined ? depth : 0.036
      const b = bevel !== undefined ? bevel : 0.008
      const g = new THREE.ExtrudeGeometry(shape, {
        depth: d,
        bevelEnabled: b > 0,
        bevelThickness: b,
        bevelSize: b * 0.7,
        bevelSegments: 2,
        curveSegments: 8,
      })
      g.center()
      return g
    }

    function makeScallopedGeo(width, height, depth, scallops) {
      const cnt = Math.max(3, scallops || 6)
      const hw = width * 0.5
      const hh = height * 0.5
      const step = width / cnt
      const sh = new THREE.Shape()
      sh.moveTo(-hw, hh)
      sh.lineTo(hw, hh)
      sh.lineTo(hw, -hh * 0.35)
      for (let i = cnt - 1; i >= 0; i--) {
        const x1 = -hw + (i + 1) * step
        const x0 = -hw + i * step
        const xm = (x0 + x1) * 0.5
        sh.quadraticCurveTo(xm, -hh * 1.25, x0, -hh * 0.35)
      }
      sh.closePath()
      return makePaperCutGeo(sh, depth || 0.032, 0.006)
    }

    function makePennantGeo(w, h, notch) {
      const sh = new THREE.Shape()
      sh.moveTo(0, h * 0.5)
      sh.lineTo(w, notch ? h * 0.22 : 0)
      if (notch) {
        sh.lineTo(w * 0.76, 0)
        sh.lineTo(w, -h * 0.22)
      }
      sh.lineTo(0, -h * 0.5)
      sh.closePath()
      const g = makePaperCutGeo(sh, 0.028, 0.005)
      g.translate(w * 0.45, 0, 0)
      return g
    }

    function makeStarGeo(outerR, innerR, pts) {
      const n = pts || 5
      const sh = new THREE.Shape()
      for (let i = 0; i < n * 2; i++) {
        const a = (i / (n * 2)) * Math.PI * 2 - Math.PI * 0.5
        const r = i % 2 === 0 ? outerR : innerR
        if (i === 0) sh.moveTo(Math.cos(a) * r, Math.sin(a) * r)
        else sh.lineTo(Math.cos(a) * r, Math.sin(a) * r)
      }
      sh.closePath()
      return makePaperCutGeo(sh, 0.034, 0.006)
    }

    function makePineCutoutGeo(w, h, tiers) {
      const sh = new THREE.Shape()
      const t = tiers || 3
      sh.moveTo(0, h)
      for (let i = 1; i <= t; i++) {
        const frac = i / t
        const yBot = h * (1.0 - frac * 0.85)
        const xW = w * 0.5 * (0.42 + frac * 0.58)
        sh.lineTo(xW, yBot)
        if (i < t) sh.lineTo(xW * 0.48, yBot + h * 0.06)
      }
      sh.lineTo(w * 0.14, 0)
      sh.lineTo(-w * 0.14, 0)
      for (let i = t; i >= 1; i--) {
        const frac = i / t
        const yBot = h * (1.0 - frac * 0.85)
        const xW = w * 0.5 * (0.42 + frac * 0.58)
        if (i < t) sh.lineTo(-xW * 0.48, yBot + h * 0.06)
        sh.lineTo(-xW, yBot)
      }
      sh.closePath()
      return makePaperCutGeo(sh, 0.042, 0.008)
    }

    function makeLayeredBannerGeo(w, h) {
      const sh = new THREE.Shape()
      const hw = w * 0.5
      sh.moveTo(-hw, h * 0.5)
      sh.lineTo(hw, h * 0.5)
      sh.lineTo(hw, -h * 0.25)
      sh.lineTo(0, -h * 0.55)
      sh.lineTo(-hw, -h * 0.25)
      sh.closePath()
      return makePaperCutGeo(sh, 0.032, 0.006)
    }

    return {
      paperMat,
      clayMat,
      regGlow,
      makeYard,
      makePaperYard,
      roundBox,
      lathe,
      makePaperCutGeo,
      makeScallopedGeo,
      makePennantGeo,
      makeStarGeo,
      makePineCutoutGeo,
      makeLayeredBannerGeo,
    }
  }

  // ── 1. 🏆 榮譽拱頂鐘樓（修復 D3：深邃暗色拱門前廳＋內嵌書架＋暖琥珀燈泡＋皇家紙藝錦旗）──
  registerLandmark({
    id: 'rank',
    name: '🏆 榮譽拱頂鐘樓',
    tab: 'rank',
    x: 0.0,
    z: -7.8,
    r: 3.0,
    labelH: 4.85,
    action: { label: '🏆 查看排行榜', tab: 'rank', pri: true },
    build(ctx, g) {
      const THREE = ctx.THREE
      const h = makeLandmarkHelpers(ctx)
      const ly = h.makeYard()

      // 三層暖砂岩台階
      for (let s = 0; s < 3; s++) {
        ly.bevelBox([0, 0.14 + s * 0.18, 1.85 - s * 0.24], [1.95 - s * 0.22, 0.18, 0.60], '#d4c4aa', 0.05, null, 0.36)
      }
      // 圓塔基座與上方環樑
      ly.cyl([0, 0.24, 0], 1.72, 1.76, 0.48, 20, '#cfc0a6', null, 0.38)
      ly.cyl([0, 2.46, 0], 1.68, 1.64, 0.22, 20, '#d8c9b0', null, 0.28)
      // 6 根圓塔壁柱
      for (let p = 0; p < 6; p++) {
        const a = (p / 6) * Math.PI * 2 + 0.56
        ly.cyl([Math.cos(a) * 1.56, 1.38, Math.sin(a) * 1.56], 0.14, 0.16, 2.24, 10, '#cbb99c', null, 0.30)
      }

      // 84 片重疊陶瓦圓頂＋內襯暗陶穹殼
      ly.sphere([0, 2.50, 0], 1.48, '#8a442c', [1.0, 0.92, 1.0], null, 0.32)
      const tileCols = ['#c86842', '#b55634', '#d67a52']
      for (let row = 0; row < 6; row++) {
        const phi = 0.18 + (row / 6) * 1.22
        const rr = Math.cos(phi) * 1.64
        const yy = 2.46 + Math.sin(phi) * 1.48
        const cnt = Math.max(6, Math.round(18 * Math.cos(phi)))
        for (let k = 0; k < cnt; k++) {
          const a = (k / cnt) * Math.PI * 2 + row * 0.18
          ly.bevelBox(
            [Math.cos(a) * rr, yy, Math.sin(a) * rr],
            [0.46, 0.34, 0.14],
            tileCols[(row + k) % 3],
            0.04,
            [phi * 0.85, -a + Math.PI * 0.5, 0],
            0.28
          )
        }
      }

      // 13 塊拱門楔石與古銅拱心石
      for (let i = 0; i <= 12; i++) {
        const a = (i / 12) * Math.PI
        ly.bevelBox(
          [Math.cos(a) * 0.78, 1.22 + Math.sin(a) * 0.88, 1.56],
          [0.24, 0.24, 0.36],
          i === 6 ? '#dba444' : '#cfc0a6',
          0.05,
          [0, 0, a - Math.PI * 0.5],
          0.30
        )
      }

      // 開放拱門弧形牆體（thetaStart=0.56 留出正面 +Z 深邃門洞，絕不封死！）
      const drumGeo = new THREE.CylinderGeometry(1.56, 1.64, 2.02, 24, 1, false, 0.56, Math.PI * 2 - 1.12)
      const drumMesh = new THREE.Mesh(drumGeo, ctx.clayMat('#ded0b8', { roughness: 0.86, side: THREE.DoubleSide }))
      drumMesh.position.set(0, 1.44, 0)
      drumMesh.castShadow = true
      drumMesh.receiveShadow = true
      g.add(drumMesh)

      // 正面真拱洞牆板（外框挖出半圓拱洞，讓視線直接深入暗色前廳）
      const archWallShape = new THREE.Shape()
      archWallShape.moveTo(-1.05, 0)
      archWallShape.lineTo(-0.74, 0)
      archWallShape.lineTo(-0.74, 0.80)
      archWallShape.absarc(0, 0.80, 0.74, Math.PI, 0, true)
      archWallShape.lineTo(0.74, 0)
      archWallShape.lineTo(1.05, 0)
      archWallShape.lineTo(1.05, 2.02)
      archWallShape.lineTo(-1.05, 2.02)
      archWallShape.closePath()
      const archWallGeo = new THREE.ExtrudeGeometry(archWallShape, {
        depth: 0.24,
        bevelEnabled: true,
        bevelThickness: 0.03,
        bevelSize: 0.03,
        bevelSegments: 2,
        curveSegments: 16,
      })
      const archWall = new THREE.Mesh(archWallGeo, ctx.clayMat('#ded0b8', { roughness: 0.86 }))
      archWall.position.set(0, 0.44, 1.32)
      archWall.castShadow = true
      archWall.receiveShadow = true
      g.add(archWall)

      // 深邃暗色拱門前廳（#1c171a 暗紅木／深海藍內腔＋內縮暗拱框＋雙側書架＋黃銅獎盃台）
      const darkAlcoveMat = ctx.clayMat('#1c171a', { roughness: 0.94, side: THREE.DoubleSide })
      const alcoveShell = new THREE.Mesh(new THREE.CylinderGeometry(1.36, 1.36, 2.02, 18, 1, false, 0.58, Math.PI * 2 - 1.16), darkAlcoveMat)
      alcoveShell.position.set(0, 1.44, 0)
      g.add(alcoveShell)

      const alcoveBack = new THREE.Mesh(h.makePaperCutGeo(new THREE.Shape().moveTo(-0.92, -0.96).lineTo(0.92, -0.96).lineTo(0.92, 0.96).lineTo(-0.92, 0.96).closePath(), 0.14, 0.02), darkAlcoveMat)
      alcoveBack.position.set(0, 1.38, 0.28)
      g.add(alcoveBack)

      const alcoveFloor = new THREE.Mesh(h.roundBox(1.70, 0.10, 1.38, 0.03), ctx.clayMat('#2b201e', { roughness: 0.90 }))
      alcoveFloor.position.set(0, 0.49, 0.84)
      alcoveFloor.receiveShadow = true
      g.add(alcoveFloor)

      // 拱門內緣深色套框（Coffered Arch Intrados）
      const intrados = new THREE.Mesh(new THREE.TorusGeometry(0.73, 0.095, 8, 18, Math.PI), ctx.clayMat('#2c2224', { roughness: 0.90 }))
      intrados.position.set(0, 1.24, 1.34)
      g.add(intrados)

      // 室內微型黏土書架與彩色書脊（置於深色洞穴兩側）
      const shelfY = createAlcoveBooks(ly)
      function createAlcoveBooks(yard) {
        const spineCols = ['#b83a3a', '#3b6998', '#d4a243', '#4c7a4e', '#8c4b6e']
        for (const sx of [-0.56, 0.56]) {
          yard.bevelBox([sx, 1.05, 0.82], [0.22, 1.06, 0.72], '#3f281c', 0.03, null, 0.45)
          for (let row = 0; row < 3; row++) {
            for (let b = 0; b < 4; b++) {
              yard.bevelBox(
                [sx + (sx < 0 ? 0.08 : -0.08), 0.72 + row * 0.28, 0.58 + b * 0.15],
                [0.10, 0.19, 0.11],
                spineCols[(row + b + (sx > 0 ? 2 : 0)) % spineCols.length],
                0.02,
                null,
                0.28
              )
            }
          }
        }
        return true
      }
      if (shelfY) {
        // 內室中央講台與黃銅榮譽獎盃
        const lectern = new THREE.Mesh(h.roundBox(0.32, 0.52, 0.28, 0.04), ctx.walnutMat)
        lectern.position.set(0, 0.74, 0.68)
        const trophy = new THREE.Mesh(h.lathe([[0.01, 0], [0.11, 0], [0.04, 0.10], [0.12, 0.24], [0.14, 0.34], [0.01, 0.32]], 12), ctx.brassMat)
        trophy.position.set(0, 1.02, 0.68)
        g.add(lectern, trophy)
      }

      // 局部暖琥珀燈絲球（懸於暗處洞頂，對比強烈不發白）
      const filamentMat = h.regGlow(
        h.clayMat('#ffaf45', { emissive: '#ff9d2e', emissiveIntensity: 0.95, roughness: 0.35 }),
        3.2,
        0.95,
        2.2
      )
      const filamentOrb = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), filamentMat)
      filamentOrb.position.set(0, 1.72, 0.76)
      const bulbChain = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.34, 6), ctx.brassMat)
      bulbChain.position.set(0, 1.92, 0.76)
      const backGlowMat = h.regGlow(
        h.paperMat('#c98746', { backlit: true, emissive: '#ff8e24', emissiveIntensity: 0.42 }),
        1.65,
        0.38,
        1.05
      )
      const backGlowPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 1.05), backGlowMat)
      backGlowPlate.position.set(0, 1.12, 0.38)
      g.add(filamentOrb, bulbChain, backGlowPlate)

      // 頂部黃銅塔尖與桂冠徽章（懸停微抬群組）
      const hoverGroup = new THREE.Group()
      const finial = new THREE.Mesh(h.lathe([[0.01, 0], [0.34, 0], [0.14, 0.22], [0.24, 0.45], [0.01, 0.78]], 16), ctx.brassMat)
      finial.position.y = 3.92
      const wreath = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.06, 8, 18), ctx.brassMat)
      wreath.position.set(0, 2.58, 1.68)
      hoverGroup.add(finial, wreath)
      g.add(hoverGroup)

      // 層次紙藝皇家徽章錦旗＋金邊扇貝流蘇（移至拱門上方山牆處，完全不遮擋台階）
      const bannerGroup = new THREE.Group()
      bannerGroup.position.set(0, 2.26, 1.68)
      const bBack = new THREE.Mesh(h.makeLayeredBannerGeo(0.92, 0.42), h.paperMat('#992d38'))
      bBack.rotation.x = -0.08
      const bTrim = new THREE.Mesh(h.makeScallopedGeo(0.96, 0.16, 0.026, 7), h.paperMat('#d9a441'))
      bTrim.position.set(0, -0.18, 0.04)
      bTrim.rotation.x = -0.08
      const bCrest = new THREE.Mesh(h.makeStarGeo(0.11, 0.05, 5), h.paperMat('#ece3cf'))
      bCrest.position.set(0, 0.02, 0.045)
      bCrest.rotation.x = -0.08
      bannerGroup.add(bBack, bTrim, bCrest)
      g.add(bannerGroup)

      for (const sx of [-1.24, 1.24]) {
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 1.35, 8), ctx.brassMat)
        pole.position.set(sx, 0.92, 1.18)
        const stdBanner = new THREE.Mesh(h.makeLayeredBannerGeo(0.32, 0.62), h.paperMat('#8e2934'))
        stdBanner.position.set(sx, 1.12, 1.24)
        const stdEdge = new THREE.Mesh(h.makeScallopedGeo(0.34, 0.12, 0.022, 4), h.paperMat('#d9a441'))
        stdEdge.position.set(sx, 0.78, 1.255)
        g.add(pole, stdBanner, stdEdge)
      }

      // 鐘樓黃金光束（由 beam 建設解鎖）
      const beamPivot = new THREE.Group()
      beamPivot.position.y = 3.65
      const beamMat = new THREE.MeshBasicMaterial({ color: '#fef08a', transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false })
      const beam = new THREE.Mesh(new THREE.ConeGeometry(2.0, 12.5, 14, 1, true), beamMat)
      beam.rotation.z = Math.PI * 0.5
      beam.position.x = 6.2
      beamPivot.add(beam)
      beamPivot.visible = Boolean(ctx.save && ctx.save.upgrades && ctx.save.upgrades.beam)
      g.add(beamPivot)

      const lmMesh = new THREE.Mesh(ly.finish(), ctx.vertexClayMat)
      lmMesh.castShadow = true
      lmMesh.receiveShadow = true
      g.add(lmMesh)

      return {
        hoverGroup,
        crest: wreath,
        finial,
        beamPivot,
        beamMat,
        bannerGroup,
        filamentOrb,
        hoverAmt: 0,
      }
    },
    animate(ref, t, dt, state) {
      if (!ref) return
      const target = state && state.hovered ? 1 : 0
      ref.hoverAmt += (target - ref.hoverAmt) * Math.min(1, dt * 9)
      if (ref.hoverGroup) {
        ref.hoverGroup.position.y = ref.hoverAmt * 0.18 + Math.sin(t * 1.8) * 0.02
        ref.hoverGroup.rotation.y = ref.hoverAmt * Math.sin(t * 2.4) * 0.08
      }
      if (ref.bannerGroup) {
        ref.bannerGroup.rotation.x = Math.sin(t * 2.0) * 0.04
      }
    },
  })

  // ── 2. 🏎️ 城市競速工坊（柏油跑道＋雙層陶瓦看台＋12部件GT3跑車＋紙藝方格旗／廣告板／層次松樹剪紙）──
  registerLandmark({
    id: 'race',
    name: '🏎️ 城市競速工坊',
    tab: 'race',
    x: -30.3,
    z: 0.0,
    r: 3.1,
    labelH: 2.9,
    action: { label: '🏎️ 進入城市競速', tab: 'race', pri: true },
    build(ctx, g) {
      const THREE = ctx.THREE
      const h = makeLandmarkHelpers(ctx)
      const ly = h.makeYard()

      const trackX = 0.52
      const trackR = 1.26
      const asphalt = new THREE.Mesh(new THREE.TorusGeometry(trackR, 0.34, 10, 36), h.clayMat('#3a404a', { roughness: 0.90 }))
      asphalt.rotation.x = Math.PI * 0.5
      asphalt.position.set(trackX, 0.08, 0)
      asphalt.receiveShadow = true
      g.add(asphalt)

      for (let k = 0; k < 18; k++) {
        const ka = (k / 18) * Math.PI * 2
        ly.bevelBox([trackX + Math.cos(ka) * 0.90, 0.12, Math.sin(ka) * 0.90], [0.16, 0.12, 0.30], k % 2 ? '#b8323e' : '#e6d7be', 0.04, [0, -ka, 0], 0.32)
      }

      // 雙層看台移至賽道外側 x = -1.74（寬 0.96 → x ∈ [-2.22, -1.26]，與跑道外緣 -1.08 保留淨距）
      ly.bevelBox([-1.74, 0.32, 0], [0.96, 0.62, 2.18], '#dfd0b8', 0.09, null, 0.35)
      ly.bevelBox([-1.88, 0.80, 0], [0.68, 0.52, 2.08], '#7d323c', 0.08, null, 0.30)
      for (let row = 0; row < 4; row++) {
        for (let k = 0; k < 9; k++) {
          ly.bevelBox([-2.16 + row * 0.34, 1.56 - row * 0.08, -1.04 + k * 0.26], [0.38, 0.12, 0.28], (row + k) % 2 ? '#c86842' : '#b55634', 0.04, [0, 0, -0.18], 0.26)
        }
      }
      const specCols = ['#f43f5e', '#3b82f6', '#fbbf24', '#10b981', '#a855f7']
      for (let s = 0; s < 6; s++) ly.sphere([-1.44, 0.72, -0.80 + s * 0.32], 0.11, specCols[s % 5], null, null, 0.22)

      // 起跑拱門與 LED 訊號條
      const archX = trackX + trackR
      for (const gz of [-0.62, 0.62]) ly.bevelBox([archX, 0.72, gz], [0.22, 1.44, 0.22], '#2a3d5c', 0.05, null, 0.30)
      ly.bevelBox([archX, 1.48, 0], [0.28, 0.28, 1.48], '#2a3d5c', 0.06, null, 0.25)
      const lightStrip = new THREE.Mesh(
        h.roundBox(0.32, 0.14, 0.74, 0.04),
        h.regGlow(h.clayMat('#4ade80', { emissive: '#22c55e', emissiveIntensity: 0.75 }), 2.5, 0.75, 1.8)
      )
      lightStrip.position.set(archX, 1.46, 0)
      g.add(lightStrip)

      // 紙藝層次裝飾 1：拱門頂端交叉方格旗
      const flagGroup = new THREE.Group()
      flagGroup.position.set(archX, 1.64, 0)
      for (const side of [-1, 1]) {
        const fPivot = new THREE.Group()
        fPivot.position.set(0, 0, side * 0.18)
        fPivot.rotation.x = side * 0.36
        const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.02, 0.64, 6), ctx.brassMat)
        stick.position.y = 0.30
        const flagBody = new THREE.Mesh(h.makePennantGeo(0.46, 0.28, false), h.paperMat('#e8e0cf'))
        flagBody.position.set(0.02, 0.46, 0)
        // 交錯黑格貼紙片
        for (let r = 0; r < 2; r++) {
          for (let c = 0; c < 3; c++) {
            if ((r + c) % 2 === 0) {
              const sq = new THREE.Mesh(h.roundBox(0.11, 0.10, 0.04, 0.005), h.paperMat('#27292e'))
              sq.position.set(0.09 + c * 0.12, 0.40 + r * 0.11, 0)
              fPivot.add(sq)
            }
          }
        }
        fPivot.add(stick, flagBody)
        flagGroup.add(fPivot)
      }
      g.add(flagGroup)

      // 紙藝層次裝飾 2：賽道維修區贊助廣告板
      for (let b = 0; b < 3; b++) {
        const ang = -0.35 + b * 0.35
        const bx = trackX + Math.cos(ang) * 1.82
        const bz = Math.sin(ang) * 1.82
        const board = new THREE.Group()
        board.position.set(bx, 0.28, bz)
        board.rotation.y = -ang + Math.PI * 0.5
        const backP = new THREE.Mesh(h.roundBox(0.62, 0.30, 0.036, 0.008), h.paperMat(b % 2 ? '#a82c38' : '#2a3d5c'))
        const frontP = new THREE.Mesh(h.roundBox(0.50, 0.18, 0.036, 0.006), h.paperMat('#e8dec8'))
        frontP.position.z = 0.024
        const stripeP = new THREE.Mesh(h.roundBox(0.36, 0.06, 0.024, 0.004), h.paperMat('#d9a441'))
        stripeP.position.z = 0.045
        board.add(backP, frontP, stripeP)
        g.add(board)
      }

      // 紙藝層次裝飾 3：看台後方三層剪紙松樹剪影
      const pineSpecs = [
        [-2.44, -0.75, 0.72, 1.35, '#3b5924'],
        [-2.56, 0.05, 0.85, 1.65, '#4c6e32'],
        [-2.42, 0.82, 0.68, 1.26, '#60863f'],
      ]
      for (const [px, pz, pw, ph, col] of pineSpecs) {
        const pine = new THREE.Mesh(h.makePineCutoutGeo(pw, ph, 3), h.paperMat(col))
        pine.position.set(px, ph * 0.5, pz)
        pine.rotation.y = Math.PI * 0.5 + 0.15
        pine.castShadow = true
        g.add(pine)
      }

      // 12 部件雕塑迷你 GT3 跑車
      const miniCar = new THREE.Group()
      const mcY = h.makeYard()
      mcY.bevelBox([0, 0.10, 0], [0.40, 0.16, 0.72], '#c9343b', 0.06, null, 0.25)
      mcY.bevelBox([0, 0.22, -0.04], [0.30, 0.14, 0.34], '#2a3d5c', 0.05, null, 0.20)
      mcY.bevelBox([0, 0.27, -0.30], [0.44, 0.05, 0.12], '#dba444', 0.02, null, 0.10)
      mcY.bevelBox([0, 0.05, 0.36], [0.42, 0.04, 0.09], '#25282e', 0.02, null, 0.20)
      for (const [wx, wz] of [[-0.20, 0.20], [0.20, 0.20], [-0.20, -0.20], [0.20, -0.20]]) {
        mcY.cyl([wx, 0.07, wz], 0.08, 0.08, 0.06, 10, '#222429', [0, 0, Math.PI * 0.5], 0.20)
      }
      miniCar.add(new THREE.Mesh(mcY.finish(), ctx.vertexClayMat))
      const hlMat = h.regGlow(h.clayMat('#fef08a', { emissive: '#fde047', emissiveIntensity: 0.7 }), 2.2, 0.5, 1.4)
      for (const hx of [-0.12, 0.12]) {
        const hl = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 6), hlMat)
        hl.position.set(hx, 0.12, 0.35)
        miniCar.add(hl)
      }
      miniCar.position.set(archX, 0.18, 0)
      g.add(miniCar)

      const lmMesh = new THREE.Mesh(ly.finish(), ctx.vertexClayMat)
      lmMesh.castShadow = true
      lmMesh.receiveShadow = true
      g.add(lmMesh)

      return {
        miniCar,
        gt3Car: miniCar,
        trackX,
        trackR,
        hoverGroup: flagGroup,
        flags: flagGroup,
        hoverAmt: 0,
      }
    },
    animate(ref, t, dt, state) {
      if (!ref) return
      const target = state && state.hovered ? 1 : 0
      ref.hoverAmt += (target - ref.hoverAmt) * Math.min(1, dt * 9)
      if (ref.miniCar) {
        const a = t * 2.2
        const tx = ref.trackX !== undefined ? ref.trackX : 0.52
        const tr = ref.trackR !== undefined ? ref.trackR : 1.26
        ref.miniCar.position.set(tx + Math.cos(a) * tr, 0.18, Math.sin(a) * tr)
        ref.miniCar.rotation.y = -a
      }
      if (ref.hoverGroup) {
        ref.hoverGroup.position.y = 1.64 + ref.hoverAmt * 0.16
        ref.hoverGroup.rotation.z = Math.sin(t * 4.2) * (0.04 + ref.hoverAmt * 0.08)
      }
    },
  })

  // ── 3. 🪖 鋼鐵突擊哨站（石板碉堡＋沙包＋旋轉雷達＋SV-001 戰車＋紙藝偽裝網／戰術地圖架／飄揚隊旗）──
  registerLandmark({
    id: 'metal',
    name: '🪖 鋼鐵突擊哨站',
    tab: 'metal',
    x: -31.7,
    z: -7.0,
    r: 2.9,
    labelH: 2.9,
    action: { label: '🪖 進入鋼鐵突擊', tab: 'metal', pri: true },
    build(ctx, g) {
      const THREE = ctx.THREE
      const h = makeLandmarkHelpers(ctx)
      const ly = h.makeYard()

      // 碉堡本體＋深色槍眼內腔（整體後移 dz=-0.34，避免與前方戰車／沙包穿模）
      ly.bevelBox([0, 0.60, -0.34], [2.25, 1.18, 1.72], '#5f6956', 0.12, null, 0.38)
      ly.bevelBox([0, 0.42, 0.50], [0.76, 0.62, 0.18], '#1a1e1a', 0.04, null, 0.50)
      for (let row = 0; row < 3; row++) {
        for (let k = 0; k < 7; k++) {
          ly.bevelBox([-1.14 + k * 0.38, 1.24 + row * 0.10, -1.02 + row * 0.68], [0.42, 0.12, 0.72], (row + k) % 2 ? '#4f5d6b' : '#404c59', 0.04, null, 0.28)
        }
      }
      // 14 袋雙層沙包陣地（右前象限 x∈[0.18,1.44]）＋彈藥木箱
      for (let r = 0; r < 2; r++) {
        for (let i = 0; i < 7; i++) {
          const sx = 0.22 + i * 0.20
          const sz = 0.94 + Math.sin((i / 6) * Math.PI) * 0.22
          ly.sphere([sx, 0.16 + r * 0.22, sz], 0.21, '#cbb68e', [1.18, 0.62, 0.82], [0, (i - 3) * 0.12, 0], 0.32)
        }
      }
      ly.bevelBox([1.18, 0.21, 0.76], [0.44, 0.38, 0.44], '#b38047', 0.06, [0, 0.3, 0], 0.32)

      // 旋轉雷達天線
      const radar = new THREE.Group()
      radar.position.set(0.68, 1.56, -0.59)
      radar.add(new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.095, 0.54, 10), ctx.brassMat))
      const dish = new THREE.Mesh(h.lathe([[0.01, 0], [0.28, 0.05], [0.48, 0.22], [0.44, 0.26], [0.01, 0.04]], 20), ctx.creamClayMat)
      dish.position.set(0, 0.28, 0.10)
      dish.rotation.x = Math.PI * 0.38
      radar.add(dish)
      g.add(radar)

      // SV-001 雕塑戰車（獨立停放於左前空地 (-0.92, 0, 1.16)，與碉堡／沙包完全分離）
      const tankPivot = new THREE.Group()
      tankPivot.position.set(-0.92, 0, 1.16)
      tankPivot.rotation.y = 0.22
      const tkY = h.makeYard()
      tkY.bevelBox([0, 0.28, 0], [0.72, 0.36, 0.88], '#9ca6b0', 0.09, null, 0.32)
      tkY.bevelBox([-0.36, 0.20, 0], [0.20, 0.30, 0.94], '#403832', 0.08, null, 0.38)
      tkY.bevelBox([0.36, 0.20, 0], [0.20, 0.30, 0.94], '#403832', 0.08, null, 0.38)
      tkY.sphere([0, 0.54, 0], 0.30, '#85919c', [1.05, 0.85, 1.05], null, 0.25)
      tkY.cyl([0, 0.56, 0.44], 0.055, 0.075, 0.64, 10, '#dba444', [Math.PI * 0.5, 0, 0], 0.18)
      const tkMesh = new THREE.Mesh(tkY.finish(), ctx.vertexClayMat)
      tkMesh.castShadow = true
      tankPivot.add(tkMesh)
      g.add(tankPivot)

      // 警示琥珀燈
      const beacon = new THREE.Mesh(
        new THREE.SphereGeometry(0.12, 12, 10),
        h.regGlow(h.clayMat('#f59e0b', { emissive: '#f59e0b', emissiveIntensity: 0.95 }), 3.0, 0.9, 2.0)
      )
      beacon.position.set(-0.78, 1.48, 0.21)
      g.add(beacon)

      // 紙藝層次裝飾 1：屋簷雙層迷彩遮網流蘇
      const camoA = new THREE.Mesh(h.makeScallopedGeo(2.38, 0.22, 0.030, 8), h.paperMat('#516640'))
      camoA.position.set(0, 1.30, 0.58)
      const camoB = new THREE.Mesh(h.makeScallopedGeo(2.26, 0.16, 0.026, 7), h.paperMat('#7d7247'))
      camoB.position.set(0.06, 1.24, 0.615)
      g.add(camoA, camoB)

      // 紙藝層次裝飾 2：戰術地圖畫架（落地三腳架穩貼 y = 0）
      const easel = new THREE.Group()
      easel.position.set(1.46, 0, 0.16)
      easel.rotation.y = -0.45
      const legMat = ctx.walnutMat
      const eBack = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.86, 6), legMat)
      eBack.position.set(0, 0.40, -0.14)
      eBack.rotation.x = 0.28
      const eLegL = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.86, 6), legMat)
      eLegL.position.set(-0.18, 0.40, 0.06)
      eLegL.rotation.set(-0.14, 0, -0.16)
      const eLegR = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.86, 6), legMat)
      eLegR.position.set(0.18, 0.40, 0.06)
      eLegR.rotation.set(-0.14, 0, 0.16)
      const mapBoard = new THREE.Mesh(h.roundBox(0.56, 0.42, 0.032, 0.006), h.paperMat('#e6dcc6'))
      mapBoard.position.set(0, 0.62, 0.06)
      mapBoard.rotation.x = -0.22
      const mapMark = new THREE.Mesh(h.makeStarGeo(0.065, 0.03, 4), h.paperMat('#b8323e'))
      mapMark.position.set(0.08, 0.64, 0.095)
      mapMark.rotation.x = -0.22
      easel.add(eBack, eLegL, eLegR, mapBoard, mapMark)
      g.add(easel)

      // 紙藝層次裝飾 3：部隊長條飄揚隊旗
      const pennantPivot = new THREE.Group()
      pennantPivot.position.set(-1.05, 1.36, -1.02)
      const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.96, 8), ctx.brassMat)
      flagPole.position.y = 0.48
      const pennant = new THREE.Mesh(h.makePennantGeo(0.62, 0.26, true), h.paperMat('#b8323e'))
      pennant.position.set(0.02, 0.80, 0)
      const pennantStripe = new THREE.Mesh(h.makePennantGeo(0.32, 0.12, false), h.paperMat('#d9a441'))
      pennantStripe.position.set(0.04, 0.80, 0.026)
      pennantPivot.add(flagPole, pennant, pennantStripe)
      g.add(pennantPivot)

      const lmMesh = new THREE.Mesh(ly.finish(), ctx.vertexClayMat)
      lmMesh.castShadow = true
      lmMesh.receiveShadow = true
      g.add(lmMesh)

      return {
        radar,
        radarDish: radar,
        tankPivot,
        pennant: pennantPivot,
        hoverGroup: pennantPivot,
        hoverAmt: 0,
      }
    },
    animate(ref, t, dt, state) {
      if (!ref) return
      const target = state && state.hovered ? 1 : 0
      ref.hoverAmt += (target - ref.hoverAmt) * Math.min(1, dt * 9)
      if (ref.radar) ref.radar.rotation.y = t * (1.1 + ref.hoverAmt * 1.4)
      if (ref.tankPivot) ref.tankPivot.rotation.y = 0.22 + Math.sin(t * 0.9) * 0.06
      if (ref.pennant) ref.pennant.rotation.y = Math.sin(t * 4.5) * (0.14 + ref.hoverAmt * 0.16)
    },
  })

  // ── 4. 🧱 方塊魔法小屋（扇貝藍屋瓦＋深色內凹街機櫥窗＋旋轉方塊王冠＋紙藝霓虹招牌／星芒剪紙）──
  registerLandmark({
    id: 'tetris',
    name: '🧱 方塊魔法小屋',
    tab: 'tetris',
    x: -25.7,
    z: -8.4,
    r: 2.9,
    labelH: 4.0,
    action: { label: '🧱 進入方塊Effect', tab: 'tetris', pri: true },
    build(ctx, g) {
      const THREE = ctx.THREE
      const h = makeLandmarkHelpers(ctx)
      const ly = h.makeYard()

      // 奶油色屋身＋深色內凹櫥窗框（防止青色亮窗貼面過白）
      ly.bevelBox([0, 0.86, 0], [2.25, 1.72, 1.92], '#ded0b8', 0.12, null, 0.34)
      ly.bevelBox([0.78, 2.08, -0.45], [0.44, 0.95, 0.44], '#9e5338', 0.06, null, 0.36)
      ly.sphere([0.78, 2.72, -0.45], 0.16, '#e5ddd0', [1.1, 0.8, 1.1], null, 0.15)
      ly.sphere([0.86, 2.94, -0.42], 0.11, '#e5ddd0', null, null, 0.12)

      // 56 片扇貝藍屋瓦＋黃銅屋脊
      const sCols = ['#4f6d8e', '#3e5875', '#6382a3']
      for (const side of [-1, 1]) {
        for (let row = 0; row < 4; row++) {
          for (let k = 0; k < 7; k++) {
            const zz = side * (0.22 + row * 0.30)
            const yy = 2.48 - row * 0.24
            ly.bevelBox([-1.08 + k * 0.36, yy, zz], [0.40, 0.14, 0.36], sCols[(row + k) % 3], 0.05, [side * 0.62, 0, 0], 0.28)
          }
        }
      }
      ly.bevelBox([0, 2.66, 0], [2.62, 0.20, 0.26], '#dba444', 0.07, null, 0.20)

      // 深色機台外殼框＋內縮發光青色街機螢幕＋街機按鈕
      const cabFrame = new THREE.Mesh(h.roundBox(1.64, 0.98, 0.20, 0.05), ctx.clayMat('#171e2b', { roughness: 0.90 }))
      cabFrame.position.set(0, 0.94, 0.92)
      const win = new THREE.Mesh(
        h.roundBox(1.36, 0.72, 0.08, 0.03),
        h.regGlow(h.clayMat('#5eead4', { emissive: '#22d3ee', emissiveIntensity: 0.62 }), 2.3, 0.58, 1.55)
      )
      win.position.set(0, 0.94, 0.96)
      const sill = new THREE.Mesh(h.roundBox(1.70, 0.12, 0.26, 0.04), ctx.walnutMat)
      sill.position.set(0, 0.44, 1.00)
      g.add(cabFrame, win, sill)
      for (const [bx, bc] of [[-0.45, '#f43f5e'], [-0.25, '#facc15'], [0.25, '#22d3ee'], [0.45, '#a855f7']]) {
        const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.05, 8), h.clayMat(bc))
        btn.position.set(bx, 0.52, 1.06)
        g.add(btn)
      }

      // 紙藝層次裝飾 1：街機懸掛招牌 Marquee
      const marquee = new THREE.Group()
      marquee.position.set(0, 1.66, 1.04)
      const mqBack = new THREE.Mesh(h.roundBox(1.52, 0.36, 0.042, 0.01), h.paperMat('#22334d'))
      const mqFront = new THREE.Mesh(h.roundBox(1.36, 0.24, 0.032, 0.008), h.paperMat('#e8dec8'))
      mqFront.position.z = 0.028
      const mqBadge = new THREE.Mesh(h.makeStarGeo(0.085, 0.04, 4), h.paperMat('#f59e0b'))
      mqBadge.position.set(-0.48, 0, 0.052)
      const mqBadgeR = new THREE.Mesh(h.makeStarGeo(0.085, 0.04, 4), h.paperMat('#22d3ee'))
      mqBadgeR.position.set(0.48, 0, 0.052)
      marquee.add(mqBack, mqFront, mqBadge, mqBadgeR)
      g.add(marquee)

      // 紙藝層次裝飾 2：屋簷閃耀星芒剪紙
      const sparkleGroup = new THREE.Group()
      for (const [sx, sy, sz, sc] of [[-1.22, 2.02, 0.92, '#ebd678'], [1.22, 2.02, 0.92, '#e69c5c'], [-1.15, 2.55, 0.45, '#7dd3fc']]) {
        const star = new THREE.Mesh(h.makeStarGeo(0.16, 0.06, 4), h.paperMat(sc))
        star.position.set(sx, sy, sz)
        sparkleGroup.add(star)
      }
      g.add(sparkleGroup)

      // 旋轉發光方塊王冠
      const tetGroup = new THREE.Group()
      tetGroup.position.set(0, 3.35, 0)
      ;[[-0.54, 0, '#22d3ee'], [-0.18, 0, '#22d3ee'], [0.18, 0, '#22d3ee'], [-0.18, 0.36, '#22d3ee'], [0.58, 0.18, '#facc15'], [0.58, 0.54, '#facc15'], [-0.74, 0.52, '#f43f5e']].forEach(([bx, by, bcol]) => {
        const blk = new THREE.Mesh(
          h.roundBox(0.32, 0.32, 0.32, 0.07),
          h.regGlow(h.clayMat(bcol, { emissive: bcol, emissiveIntensity: 0.52 }), 1.8, 0.45, 1.2)
        )
        blk.position.set(bx, by, 0)
        tetGroup.add(blk)
      })
      g.add(tetGroup)

      const lmMesh = new THREE.Mesh(ly.finish(), ctx.vertexClayMat)
      lmMesh.castShadow = true
      lmMesh.receiveShadow = true
      g.add(lmMesh)

      return {
        tetGroup,
        tetrisCrown: tetGroup,
        hoverGroup: tetGroup,
        sparkleGroup,
        hoverAmt: 0,
      }
    },
    animate(ref, t, dt, state) {
      if (!ref) return
      const target = state && state.hovered ? 1 : 0
      ref.hoverAmt += (target - ref.hoverAmt) * Math.min(1, dt * 9)
      if (ref.tetGroup) {
        ref.tetGroup.rotation.y = t * (0.85 + ref.hoverAmt * 1.1)
        ref.tetGroup.position.y = 3.35 + ref.hoverAmt * 0.22 + Math.sin(t * 2.1) * 0.05
      }
      if (ref.sparkleGroup) {
        ref.sparkleGroup.rotation.z = Math.sin(t * 2.5) * 0.06
      }
    },
  })

  // ── 4b. 🐲 岩魔討伐殿（整棟就是霸王：斗篷敞開成門洞、角冠兜帽當屋頂、手握青光杖；背後一圈玄武岩柱）──
  registerLandmark({
    id: 'boss',
    name: '🐲 岩魔討伐殿',
    tab: 'boss',
    x: -25.0,
    z: 0.4,
    r: 2.7,
    labelH: 4.1,
    entryYaw: 0,
    action: { label: '🐲 進入 Boss 對決', tab: 'boss', pri: true },
    build(ctx, g) {
      const THREE = ctx.THREE
      const h = makeLandmarkHelpers(ctx)
      const ly = h.makeYard()
      const ROBE = '#4b4357', ROBE_DK = '#383144', BONE = '#d8c9a8', STONE = '#8b7f86'

      // 一體成形的漸細泥條：pts 走向，r0→r1 粗細，兩端收圓
      const horn = (yard, pts, r0, r1, hex, ao, flat) => {
        const cv = new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(q[0], q[1], q[2])))
        const N = 26, M = 12, geo = new THREE.TubeGeometry(cv, N, 1, M, false), p = geo.attributes.position, c = new THREE.Vector3()
        for (let i = 0; i <= N; i++) {
          const q = i / N, cap = Math.min(1, Math.sqrt(Math.max(0, Math.min(q, 1 - q) * 14 + 0.02))), r = (r0 + (r1 - r0) * q) * cap
          cv.getPointAt(q, c)
          for (let k = 0; k <= M; k++) {
            const id = i * (M + 1) + k
            p.setXYZ(id, c.x + (p.getX(id) - c.x) * r, c.y + (p.getY(id) - c.y) * r, c.z + (p.getZ(id) - c.z) * r * (flat || 1))
          }
        }
        geo.computeVertexNormals()
        yard.add(geo, hex, null, null, null, ao === undefined ? 0.2 : ao)
      }

      // 圓潤石座與門前踏石
      ly.lathe([0, 0, 0], [[0.01, 0], [1.62, 0], [1.66, 0.10], [1.56, 0.22], [0.01, 0.24]], 30, STONE, null, 0.42)
      ly.lathe([0.02, 0, 1.52], [[0.01, 0], [0.50, 0], [0.50, 0.07], [0.42, 0.12], [0.01, 0.13]], 18, '#a39890', null, 0.35)
      ly.lathe([-0.05, 0, 2.02], [[0.01, 0], [0.34, 0], [0.34, 0.05], [0.28, 0.08], [0.01, 0.09]], 16, '#b0a59a', null, 0.35)

      // 背後的六角玄武岩柱：中間高、兩側低，頂端收一圈圓角
      const pCols = ['#7b6a6c', '#6a6172', '#86736a', '#5e5868']
      for (let i = 0; i < 13; i++) {
        const u = i / 12, a = Math.PI * (1.13 - u * 1.26)
        const wob = Math.sin(i * 12.9) * 0.5 + 0.5
        const rr = 1.30 + (i % 2) * 0.15, hh = 0.75 + Math.sin(u * Math.PI) * 1.25 + wob * 0.42, w = 0.24 + wob * 0.05
        const col = new THREE.LatheGeometry([[0.001, 0], [w * 1.08, 0], [w, hh - 0.07], [w * 0.80, hh], [0.001, hh + 0.02]].map((q) => new THREE.Vector2(q[0], q[1])), 6)
        ly.add(col.toNonIndexed(), pCols[(i * 7) % 4], [Math.cos(a) * rr, 0.08, -Math.sin(a) * rr * 0.92 - 0.02], [Math.sin(i * 3.1) * 0.05, i * 0.7, Math.cos(i * 2.3) * 0.05], null, 0.45)
      }

      // 斗篷：帶垂褶的旋轉體，下襬外擴
      const robe = new THREE.LatheGeometry([[0.98, 0.18], [0.92, 0.42], [0.80, 0.86], [0.70, 1.30], [0.66, 1.66], [0.60, 1.90], [0.40, 2.12], [0.20, 2.24]].map((q) => new THREE.Vector2(q[0], q[1])), 72)
      const rp = robe.attributes.position
      for (let i = 0; i < rp.count; i++) {
        const x = rp.getX(i), y = rp.getY(i), z = rp.getZ(i), a = Math.atan2(x, z)
        const deep = Math.max(0, 1 - y / 2.1), fold = 1 + (Math.sin(a * 11 + y * 0.9) * 0.055 + Math.sin(a * 5 + 1.3) * 0.03) * (0.25 + deep)
        rp.setXYZ(i, x * fold, y + (y < 0.2 ? Math.sin(a * 11) * 0.035 : 0), z * fold * 0.92)
      }
      robe.computeVertexNormals()
      ly.add(robe, ROBE, null, null, null, 0.40)

      // 肩上的破披肩：一圈下垂的厚布片
      ly.sphere([0, 1.94, -0.02], 0.70, ROBE_DK, [1.02, 0.36, 0.82], null, 0.30)
      const cape = new THREE.LatheGeometry([[0.42, 2.14], [0.66, 2.05], [0.80, 1.90], [0.87, 1.70], [0.91, 1.46], [0.86, 1.45], [0.80, 1.68]].map((q) => new THREE.Vector2(q[0], q[1])), 96)
      const cp = cape.attributes.position
      for (let i = 0; i < cp.count; i++) {
        const x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i), a = Math.atan2(x, z), low = Math.max(0, Math.min(1, (1.95 - y) / 0.5))
        // 下襬撕成長短不一的尖片；正面往上收，讓出門洞
        const tear = Math.pow(Math.abs(Math.sin(a * 6.5 + 0.6)), 0.7) * (0.11 + 0.06 * Math.sin(a * 3 + 1)), open = Math.exp(-a * a * 5)
        const wave = 1 + Math.sin(a * 13 + 1.2) * 0.035 * low
        cp.setXYZ(i, x * wave, y - low * (tear - 0.06) + low * open * 0.30, z * wave * 0.86)
      }
      cape.computeVertexNormals()
      ly.add(cape, ROBE_DK, null, null, null, 0.34)
      // 肩上骨刺
      for (const side of [-1, 1]) {
        for (let k = 0; k < 3; k++) {
          const bx = side * (0.50 + k * 0.13), by = 2.10 - k * 0.09
          horn(ly, [[bx, by - 0.08, -0.02 - k * 0.06], [bx + side * (0.12 + k * 0.03), by + 0.12, -0.06 - k * 0.06], [bx + side * (0.16 + k * 0.05), by + 0.34, -0.12 - k * 0.06]], 0.098, 0.018, BONE, 0.16)
        }
      }

      // 門洞：斗篷往兩側掀開，裡面是深色內腔、石階與肋骨
      const arch = new THREE.Shape()
      arch.moveTo(-0.40, 0); arch.lineTo(-0.36, 0.72); arch.quadraticCurveTo(-0.30, 1.16, 0, 1.42)
      arch.quadraticCurveTo(0.30, 1.16, 0.36, 0.72); arch.lineTo(0.40, 0); arch.closePath()
      const cave = new THREE.ExtrudeGeometry(arch, { depth: 0.34, bevelEnabled: false, curveSegments: 10 })
      ly.add(cave, '#17131a', [0, 0.20, 0.50], null, null, 0.1)
      for (const side of [-1, 1]) {
        // 掀起的布邊：由上往下越來越厚
        horn(ly, [[side * 0.03, 1.74, 0.66], [side * 0.20, 1.36, 0.80], [side * 0.36, 0.86, 0.90], [side * 0.47, 0.22, 0.98]], 0.10, 0.17, '#5a5068', 0.24)
        horn(ly, [[side * 0.16, 1.70, 0.62], [side * 0.36, 1.30, 0.74], [side * 0.55, 0.80, 0.82], [side * 0.68, 0.22, 0.86]], 0.07, 0.13, '#50475e', 0.24)
        for (let k = 0; k < 3; k++) {
          const y = 1.30 - k * 0.17, w = 0.13 + k * 0.05
          ly.tube([[side * 0.02, y + 0.03, 0.87], [side * w, y + 0.02, 0.88], [side * (w + 0.05), y - 0.07, 0.86]], 0.026, BONE, 10, 6, 0.1)
        }
      }
      ly.bevelBox([0, 0.27, 0.98], [0.66, 0.12, 0.30], '#9a8f93', 0.045, null, 0.30)
      ly.bevelBox([0, 0.38, 0.86], [0.56, 0.12, 0.22], '#857a82', 0.045, null, 0.30)

      // 右臂垂下按著劍柄、左臂握杖：袖子由粗到細，袖口外翻
      const sleeve = (pts) => {
        horn(ly, pts, 0.25, 0.17, '#403850', 0.24)
        const e = pts[pts.length - 1], m = pts[pts.length - 2], d = [e[0] - m[0], e[1] - m[1], e[2] - m[2]]
        // 袖口：垂下一片尖角布
        horn(ly, [[e[0] - d[0] * 0.55, e[1] - d[1] * 0.55 - 0.03, e[2] - d[2] * 0.55], [e[0] - d[0] * 0.18, e[1] - 0.17, e[2] - d[2] * 0.18], [e[0] - d[0] * 0.02, e[1] - 0.46, e[2] - d[2] * 0.10]], 0.18, 0.02, ROBE_DK, 0.2)
      }
      sleeve([[-0.62, 1.84, 0.02], [-0.98, 1.62, 0.34], [-1.24, 1.44, 0.72]])
      sleeve([[0.62, 1.84, 0.02], [1.00, 1.56, 0.34], [1.27, 1.26, 0.66]])
      const hand = (x, y, z, side) => {
        ly.sphere([x, y, z], 0.115, BONE, [1, 0.95, 1], null, 0.15)
        for (let k = 0; k < 4; k++) ly.tube([[x - side * 0.05, y + 0.07 - k * 0.055, z + 0.06], [x + side * 0.04, y + 0.075 - k * 0.055, z + 0.14], [x + side * 0.12, y + 0.06 - k * 0.055, z + 0.06]], 0.027, BONE, 8, 6, 0.1)
      }
      hand(-1.34, 1.42, 0.82, -1); hand(1.36, 1.18, 0.78, 1)

      // 扭轉木杖：兩股泥條絞在一起，頂端四爪抓著青光石
      for (let n = 0; n < 2; n++) {
        const pts = []
        for (let s = 0; s <= 18; s++) { const q = s / 18, a = q * 11 + n * Math.PI; pts.push([-1.36 + Math.cos(a) * 0.05, 0.02 + q * 2.42, 0.86 + Math.sin(a) * 0.05]) }
        ly.tube(pts, 0.062, n ? '#6d4a35' : '#5a3b2a', 48, 7, 0.2)
      }
      for (let k = 0; k < 4; k++) {
        const a = k * Math.PI * 0.5 + 0.4, c = Math.cos(a), s = Math.sin(a)
        ly.tube([[-1.36 + c * 0.05, 2.36, 0.86 + s * 0.05], [-1.36 + c * 0.25, 2.52, 0.86 + s * 0.25], [-1.36 + c * 0.24, 2.78, 0.86 + s * 0.24], [-1.36 + c * 0.10, 2.98, 0.86 + s * 0.10]], 0.044, '#5a3b2a', 14, 6, 0.1)
      }

      // 討伐隊留下的大劍：插在石頭上
      ly.rock([1.38, 0.10, 0.82], 0.30, '#7d737c', [1.15, 0.62, 1.0], [0, 0.5, 0], 0.4)
      const bl = new THREE.Shape()
      bl.moveTo(-0.045, 0); bl.lineTo(-0.10, 0.18); bl.lineTo(-0.105, 0.80); bl.lineTo(0.105, 0.80); bl.lineTo(0.10, 0.18); bl.lineTo(0.045, 0); bl.closePath()
      ly.add(new THREE.ExtrudeGeometry(bl, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.022, bevelSize: 0.016, bevelSegments: 2 }), '#b9c0c8', [1.38, 0.16, 0.79], [0, 0.2, 0], null, 0.16)
      ly.tube([[1.17, 0.94, 0.86], [1.38, 0.98, 0.81], [1.59, 0.94, 0.77]], 0.052, '#c9973f', 12, 8, 0.1)
      ly.rod([1.38, 0.98, 0.81], [1.38, 1.26, 0.81], 0.045, '#7a3b30', 0.1)
      ly.sphere([1.38, 1.32, 0.81], 0.075, '#c9973f', null, null, 0.1)

      // 火盆
      const flames = []
      const fireMat = h.regGlow(h.clayMat('#ff9a3c', { emissive: '#ff7a1a', emissiveIntensity: 0.9 }), 3.0, 0.9, 2.1)
      const fireGeo = h.lathe([[0.01, 0], [0.09, 0.015], [0.14, 0.07], [0.152, 0.14], [0.13, 0.22], [0.088, 0.30], [0.05, 0.37], [0.024, 0.43], [0.002, 0.49]], 20)
      for (const side of [-1, 1]) {
        const fx = side * 0.80, fz = 1.12
        ly.lathe([fx, 0.18, fz], [[0.01, 0], [0.17, 0], [0.13, 0.07], [0.06, 0.13], [0.06, 0.34], [0.20, 0.46], [0.23, 0.54], [0.18, 0.54], [0.01, 0.46]], 16, '#5b4a48', null, 0.3)
        const fl = new THREE.Group(); fl.position.set(fx, 0.68, fz)
        fl.add(new THREE.Mesh(fireGeo, fireMat))
        g.add(fl); flames.push(fl)
      }

      // 頭：兜帽、骷髏臉與角冠，會緩緩轉頭
      const head = new THREE.Group(); head.position.set(0, 2.16, 0.10)
      const hy = h.makeYard()
      hy.sphere([0, 0.30, -0.10], 0.47, ROBE_DK, [0.98, 1.10, 0.94], null, 0.30)
      hy.sphere([0, 0.05, -0.16], 0.40, ROBE_DK, [1.20, 0.72, 0.95], null, 0.30)
      const rim = []
      for (let s = 0; s <= 16; s++) { const a = -0.45 + (s / 16) * (Math.PI + 0.9); rim.push([Math.cos(a) * 0.36, 0.28 + Math.sin(a) * 0.43, 0.24 - Math.abs(Math.cos(a)) * 0.04]) }
      hy.tube(rim, 0.075, '#4b4260', 40, 8, 0.12)
      hy.sphere([0, 0.30, 0.17], 0.33, '#15111a', [0.92, 1.08, 0.50], null, 0)
      hy.sphere([0, 0.36, 0.24], 0.245, BONE, [0.98, 0.98, 0.80], null, 0.14)
      for (const side of [-1, 1]) {
        hy.sphere([side * 0.135, 0.24, 0.32], 0.085, BONE, [1, 0.8, 0.9], null, 0.12)
        hy.sphere([side * 0.095, 0.335, 0.405], 0.072, '#17131a', [1.05, 1.0, 0.55], null, 0)
      }
      hy.sphere([0, 0.255, 0.445], 0.030, '#17131a', [0.8, 1.3, 0.5], null, 0)
      hy.sphere([0, 0.13, 0.28], 0.150, BONE, [0.95, 0.72, 0.85], null, 0.22)
      for (let k = -2; k <= 2; k++) hy.sphere([k * 0.047, 0.165, 0.405 - Math.abs(k) * 0.012], 0.026, '#efe4c9', [0.8, 1.25, 0.6], null, 0.1)
      // 角冠：前短後長，往外翻
      for (let k = 0; k < 7; k++) {
        const a = -1.35 + k * 0.45, tall = 0.36 + (k % 2 ? 0 : 0.20) + (k === 3 ? 0.12 : 0)
        const cx = Math.sin(a), cz = Math.cos(a) * 0.72
        const at = (q) => [cx * (0.38 + q * 0.10 + q * q * 0.10), 0.56 + q * tall - Math.abs(cx) * 0.10, cz * 0.38 - 0.06 - q * 0.05]
        horn(hy, [at(0), at(0.5), at(1)], 0.088, 0.016, '#b98a48', 0.18)
      }
      const band = []
      for (let s = 0; s <= 12; s++) { const a = -1.5 + s * 0.25; band.push([Math.sin(a) * 0.41, 0.63 - Math.abs(Math.sin(a)) * 0.10, Math.cos(a) * 0.30 - 0.05]) }
      hy.tube(band, 0.055, '#b98a48', 40, 8, 0.12)
      const headMesh = new THREE.Mesh(hy.finish(), ctx.vertexClayMat)
      headMesh.castShadow = true
      head.add(headMesh)
      const eyeMat = h.regGlow(h.clayMat('#7ff0ff', { emissive: '#35d8ff', emissiveIntensity: 1.3 }), 3.2, 1.3, 2.4)
      const eyes = []
      for (const side of [-1, 1]) {
        const e = new THREE.Mesh(new THREE.SphereGeometry(0.034, 12, 10), eyeMat)
        e.position.set(side * 0.095, 0.335, 0.440); head.add(e); eyes.push(e)
      }
      g.add(head)

      const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 2), h.regGlow(h.clayMat('#6fe3f2', { emissive: '#28c6e6', emissiveIntensity: 0.85 }), 3.0, 0.85, 2.0))
      orb.position.set(-1.36, 2.70, 0.86)
      g.add(orb)
      // 門內的火堆：與火盆同一種火
      const ember = new THREE.Group(); ember.position.set(0, 0.42, 0.90)
      const emberFire = new THREE.Mesh(fireGeo, fireMat); emberFire.scale.set(0.72, 0.80, 0.55)
      ember.add(emberFire); g.add(ember)

      const lmMesh = new THREE.Mesh(ly.finish(), ctx.vertexClayMat)
      lmMesh.castShadow = true
      lmMesh.receiveShadow = true
      g.add(lmMesh)

      return { head, eyes, orb, ember, flames, hoverAmt: 0 }
    },
    animate(ref, t, dt, state) {
      if (!ref) return
      const target = state && state.hovered ? 1 : 0
      ref.hoverAmt += (target - ref.hoverAmt) * Math.min(1, dt * 9)
      const a = ref.hoverAmt
      if (ref.head) {
        // 平時慢慢掃視；有人靠近就低頭盯著門口
        ref.head.rotation.y = Math.sin(t * 0.42) * 0.30 * (1 - a)
        ref.head.rotation.x = 0.05 + Math.sin(t * 0.9) * 0.025 + a * 0.20
      }
      if (ref.eyes) for (let i = 0; i < ref.eyes.length; i++) ref.eyes[i].scale.setScalar(1 + a * 0.45 + Math.sin(t * 2.2) * 0.06)
      if (ref.orb) { ref.orb.rotation.y = t * (0.5 + a * 1.6); ref.orb.scale.setScalar(1 + Math.sin(t * 1.7) * 0.04 + a * 0.16) }
      if (ref.ember) ref.ember.scale.setScalar(1 + Math.sin(t * 5.1) * 0.10 + a * 0.35)
      if (ref.flames) for (let i = 0; i < ref.flames.length; i++) {
        const f = ref.flames[i], n = Math.sin(t * 8.3 + i * 2.1) * 0.5 + Math.sin(t * 13.7 + i) * 0.5
        f.scale.set(1 - n * 0.05, 1 + n * 0.13 + a * 0.30, 1 - n * 0.05); f.rotation.z = Math.sin(t * 4.1 + i * 1.7) * 0.07; f.rotation.y = t * 0.8 + i
      }
    },
  })

  // ── 5. 🧩 休閒木格柵茶屋（架高緣側＋背光紙藝障子門＋72片朱瓦＋肋條紙燈籠＋紙藝暖簾／扇貝屋簷飾帶）──
  registerLandmark({
    id: 'casual',
    name: '🧩 休閒木格柵茶屋',
    tab: 'ttt',
    x: 7.5,
    z: 1.3,
    r: 3.0,
    labelH: 2.9,
    actions: [
      { label: '❌ 井字棋', tab: 'ttt', pri: true },
      { label: '⚫ 黑白棋', tab: 'oth' },
      { label: '✊ 猜拳', tab: 'rps' },
    ],
    build(ctx, g) {
      const THREE = ctx.THREE
      const h = makeLandmarkHelpers(ctx)
      const ly = h.makeYard()

      // 架高胡桃木緣側＋榻榻米＋格子木柱
      ly.bevelBox([0, 0.16, 0], [2.78, 0.32, 2.38], '#5c3e2a', 0.09, null, 0.35)
      ly.bevelBox([0, 0.34, 0], [1.96, 0.08, 1.54], '#cec37c', 0.03, null, 0.18)
      for (let i = -3; i <= 3; i++) ly.bevelBox([i * 0.24, 0.92, 0.32], [0.055, 1.28, 0.055], '#4d3221', 0.02, null, 0.25)
      for (const px of [-1.06, 1.06]) {
        for (const pz of [-0.84, 0.84]) ly.cyl([px, 0.96, pz], 0.09, 0.10, 1.60, 10, '#4d3221', null, 0.30)
      }

      // 72 片朱紅陶瓦屋頂＋黃銅棟樑
      const rCols = ['#b83e32', '#9e3328', '#cf5042']
      for (const side of [-1, 1]) {
        for (let row = 0; row < 4; row++) {
          for (let k = 0; k < 8; k++) {
            ly.bevelBox([-1.26 + k * 0.36, 2.38 - row * 0.22, side * (0.24 + row * 0.32)], [0.40, 0.14, 0.38], rCols[(row + k) % 3], 0.05, [side * 0.56, 0, 0], 0.28)
          }
        }
      }
      ly.bevelBox([0, 2.52, 0], [3.15, 0.20, 0.24], '#dba444', 0.07, null, 0.18)

      // 戶外圍棋矮桌＋布坐墊＋黑白棋子（內移至 z=0.82，完全穩坐於緣側木平台上）
      ly.bevelBox([0, 0.46, 0.82], [0.64, 0.26, 0.58], '#6e4930', 0.05, null, 0.30)
      ly.cyl([-0.56, 0.38, 0.82], 0.16, 0.16, 0.20, 10, '#7d323c', null, 0.30)
      ly.cyl([0.56, 0.38, 0.82], 0.16, 0.16, 0.20, 10, '#7d323c', null, 0.30)
      ly.sphere([-0.10, 0.61, 0.78], 0.045, '#1e1f22', [1.2, 0.55, 1.2], null, 0.1)
      ly.sphere([0.11, 0.61, 0.86], 0.045, '#e8e0cf', [1.2, 0.55, 1.2], null, 0.1)

      // 深色內室背殼＋背光紙藝障子門（Backlit Shoji Screen）
      const darkTeaRoom = new THREE.Mesh(h.roundBox(1.66, 1.18, 1.12, 0.04), ctx.clayMat('#221814', { roughness: 0.94 }))
      darkTeaRoom.position.set(0, 0.92, -0.32)
      g.add(darkTeaRoom)

      const shojiMat = h.regGlow(
        h.paperMat('#eddcc0', { backlit: true, emissive: '#ffaa33', emissiveIntensity: 0.48 }),
        2.4,
        0.46,
        1.55
      )
      const shojiScreen = new THREE.Mesh(h.roundBox(1.52, 1.04, 0.06, 0.02), shojiMat)
      shojiScreen.position.set(0, 0.92, 0.26)
      g.add(shojiScreen)

      // 雙側背光紙燈籠（附上下木蓋與水平竹肋環）
      const lanternGroup = new THREE.Group()
      const lantMat = h.regGlow(
        h.paperMat('#eee0b8', { backlit: true, emissive: '#f59e0b', emissiveIntensity: 0.80 }),
        3.2,
        0.75,
        2.1
      )
      for (const lx of [-1.18, 1.18]) {
        const lg = new THREE.Group()
        lg.position.set(lx, 1.48, 1.02)
        const body = new THREE.Mesh(h.lathe([[0.01, -0.22], [0.16, -0.12], [0.20, 0], [0.16, 0.12], [0.01, 0.22]], 14), lantMat)
        const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.10, 0.05, 10), ctx.darkIronMat)
        capTop.position.y = 0.22
        const capBot = capTop.clone()
        capBot.position.y = -0.22
        const rib = new THREE.Mesh(new THREE.TorusGeometry(0.195, 0.014, 6, 16), ctx.darkIronMat)
        rib.rotation.x = Math.PI * 0.5
        lg.add(body, capTop, capBot, rib)
        lanternGroup.add(lg)
      }
      g.add(lanternGroup)

      // 紙藝層次裝飾 1：門口三片靛藍暖簾（Noren）＋圓形家紋貼紙
      const norenGroup = new THREE.Group()
      norenGroup.position.set(0, 1.44, 0.72)
      for (let i = -1; i <= 1; i++) {
        const panel = new THREE.Group()
        panel.position.set(i * 0.34, 0, 0)
        const cloth = new THREE.Mesh(h.roundBox(0.29, 0.42, 0.026, 0.005), h.paperMat('#2c4566'))
        cloth.position.y = -0.21
        const crest = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.032, 14), h.paperMat('#e8dec8'))
        crest.rotation.x = Math.PI * 0.5
        crest.position.set(0, -0.18, 0.006)
        panel.add(cloth, crest)
        norenGroup.add(panel)
      }
      g.add(norenGroup)

      // 紙藝層次裝飾 2：前屋簷扇貝紙藝彩飾帶
      const eavesBunting = new THREE.Mesh(h.makeScallopedGeo(2.86, 0.16, 0.024, 9), h.paperMat('#e6d9c2'))
      eavesBunting.position.set(0, 1.62, 1.18)
      g.add(eavesBunting)

      const lmMesh = new THREE.Mesh(ly.finish(), ctx.vertexClayMat)
      lmMesh.castShadow = true
      lmMesh.receiveShadow = true
      g.add(lmMesh)

      return {
        norenGroup,
        lanternGroup,
        hoverGroup: lanternGroup,
        hoverAmt: 0,
      }
    },
    animate(ref, t, dt, state) {
      if (!ref) return
      const target = state && state.hovered ? 1 : 0
      ref.hoverAmt += (target - ref.hoverAmt) * Math.min(1, dt * 9)
      if (ref.norenGroup) {
        ref.norenGroup.rotation.x = Math.sin(t * 2.2) * (0.06 + ref.hoverAmt * 0.08)
      }
      if (ref.hoverGroup) {
        ref.hoverGroup.position.y = ref.hoverAmt * 0.12
      }
    },
  })

  // ── 6. 📋 福委珍奶烘焙坊（條紋吧台＋珍珠奶茶＋旋轉抽獎輪盤＋紙藝條紋遮陽裙邊／黑板立牌／派對三角旗）──
  registerLandmark({
    id: 'welfare',
    name: '📋 福委珍奶烘焙坊',
    tab: 'order',
    x: -4.3,
    z: 6.3,
    r: 3.0,
    labelH: 2.9,
    actions: [
      { label: '🧋 團購', tab: 'order', pri: true },
      { label: '📊 投票', tab: 'poll' },
      { label: '🎡 抽獎', tab: 'wheel' },
      { label: '🎲 分組', tab: 'team' },
    ],
    build(ctx, g) {
      const THREE = ctx.THREE
      const h = makeLandmarkHelpers(ctx)
      const ly = h.makeYard()

      // 吧台與胡桃木桌面＋深色內凹展示櫃
      ly.bevelBox([0, 0.49, 0], [2.42, 0.96, 1.44], '#ded0b8', 0.10, null, 0.34)
      ly.bevelBox([0, 1.00, 0], [2.62, 0.16, 1.62], '#5c3e2a', 0.06, null, 0.28)
      ly.bevelBox([0, 0.56, 0.68], [1.45, 0.52, 0.16], '#291d17', 0.04, null, 0.42)
      for (const [cx, cc] of [[-0.42, '#f29eb6'], [0, '#facc15'], [0.42, '#7dd3fc']]) {
        ly.sphere([cx, 0.48, 0.72], 0.11, cc, [1.0, 0.85, 1.0], null, 0.18)
      }
      for (let i = 0; i < 6; i++) {
        ly.bevelBox([-1.10 + i * 0.44, 1.72, 0.08], [0.46, 0.18, 1.82], i % 2 ? '#ded0b8' : '#802b38', 0.06, [0.24, 0, 0], 0.25)
      }

      // 巨型雕塑珍珠奶茶（加水平托盤座，珍珠顯露於前緣杯底）
      const bobaSaucer = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.50, 0.10, 18), ctx.brassMat)
      bobaSaucer.position.set(-0.42, 1.88, 0.06)
      const boba = new THREE.Group()
      boba.position.set(-0.42, 2.36, 0.06)
      const bobaCup = new THREE.Mesh(h.lathe([[0.01, -0.44], [0.30, -0.44], [0.43, 0.44], [0.01, 0.44]], 20), h.clayMat('#d9a97c', { roughness: 0.40 }))
      const bobaLid = new THREE.Mesh(new THREE.SphereGeometry(0.43, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), ctx.creamClayMat)
      bobaLid.position.set(0, 0.42, 0)
      const straw = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.72, 10), ctx.burgundyClayMat)
      straw.position.set(0.10, 0.72, 0)
      straw.rotation.z = -0.22
      boba.add(bobaCup, bobaLid, straw)
      for (let p = 0; p < 6; p++) {
        const pa = (p / 6) * Math.PI * 2
        const prl = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), h.clayMat('#221a16', { roughness: 0.2 }))
        prl.position.set(Math.cos(pa) * 0.35, -0.38, Math.sin(pa) * 0.35)
        boba.add(prl)
      }

      // 獨立胡桃木＋黃銅 A 字立架幸運抽獎輪盤（移至吧台右側 (1.92, 0, 0.36)，完全消除穿模）
      const wheelStand = new THREE.Group()
      wheelStand.position.set(1.92, 0, 0.36)
      wheelStand.rotation.y = -0.28
      const wBase = new THREE.Mesh(h.roundBox(0.78, 0.12, 0.54, 0.04), ctx.walnutMat)
      wBase.position.y = 0.06
      wBase.castShadow = true
      wBase.receiveShadow = true
      const wPostL = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.06, 1.22, 8), ctx.walnutMat)
      wPostL.position.set(-0.26, 0.62, -0.04)
      wPostL.rotation.z = -0.20
      const wPostR = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.06, 1.22, 8), ctx.walnutMat)
      wPostR.position.set(0.26, 0.62, -0.04)
      wPostR.rotation.z = 0.20
      const wCross = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.56, 8), ctx.brassMat)
      wCross.rotation.z = Math.PI * 0.5
      wCross.position.set(0, 0.48, -0.04)
      const wHubPin = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.24, 10), ctx.brassMat)
      wHubPin.rotation.x = Math.PI * 0.5
      wHubPin.position.set(0, 1.18, 0.02)
      const pointerBracket = new THREE.Mesh(h.roundBox(0.10, 0.16, 0.10, 0.02), ctx.brassMat)
      pointerBracket.position.set(0, 1.78, 0.06)
      const pointerTri = new THREE.Mesh(h.makePennantGeo(0.16, 0.18, false), h.paperMat('#c9343b'))
      pointerTri.rotation.z = -Math.PI * 0.5
      pointerTri.position.set(0, 1.69, 0.14)

      const wheelDisc = new THREE.Group()
      wheelDisc.position.set(0, 1.18, 0.09)
      wheelDisc.add(new THREE.Mesh(new THREE.TorusGeometry(0.54, 0.05, 8, 24), ctx.brassMat))
      ;['#d94638', '#f59e0b', '#facc15', '#34d399', '#38bdf8', '#818cf8', '#f472b6', '#2dd4bf'].forEach((wc, s) => {
        const sl = new THREE.Mesh(new THREE.CylinderGeometry(0.51, 0.51, 0.08, 8, 1, false, (s / 8) * Math.PI * 2, Math.PI / 4), h.clayMat(wc))
        sl.rotation.x = Math.PI * 0.5
        wheelDisc.add(sl)
        const pa = (s / 8) * Math.PI * 2
        const pin = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 6), ctx.brassMat)
        pin.position.set(Math.cos(pa) * 0.52, Math.sin(pa) * 0.52, 0.05)
        wheelDisc.add(pin)
      })
      const hubCap = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), ctx.brassMat)
      hubCap.position.z = 0.06
      wheelDisc.add(hubCap)
      wheelStand.add(wBase, wPostL, wPostR, wCross, wHubPin, pointerBracket, pointerTri, wheelDisc)
      g.add(bobaSaucer, boba, wheelStand)

      // 紙藝層次裝飾 1：屋簷紅白雙色扇貝遮陽裙邊
      for (let i = 0; i < 6; i++) {
        const val = new THREE.Mesh(h.makeScallopedGeo(0.44, 0.20, 0.028, 2), h.paperMat(i % 2 ? '#e6dac4' : '#802b38'))
        val.position.set(-1.10 + i * 0.44, 1.46, 0.96)
        g.add(val)
      }

      // 紙藝層次裝飾 2：門前菜單黑板立牌（完整落地 A 字架）
      const menuStand = new THREE.Group()
      menuStand.position.set(-1.54, 0, 0.84)
      menuStand.rotation.y = 0.42
      const boardFrame = new THREE.Mesh(h.roundBox(0.48, 0.62, 0.045, 0.015), ctx.walnutMat)
      boardFrame.position.set(0, 0.31, 0.04)
      boardFrame.rotation.x = -0.18
      const rearLeg = new THREE.Mesh(h.roundBox(0.44, 0.58, 0.036, 0.012), ctx.walnutMat)
      rearLeg.position.set(0, 0.29, -0.14)
      rearLeg.rotation.x = 0.22
      const slateFace = new THREE.Mesh(h.roundBox(0.38, 0.48, 0.025, 0.006), h.paperMat('#262b30'))
      slateFace.position.set(0, 0.33, 0.066)
      slateFace.rotation.x = -0.18
      const chalkCup = new THREE.Mesh(h.makeStarGeo(0.065, 0.032, 5), h.paperMat('#f4c678'))
      chalkCup.position.set(0, 0.43, 0.088)
      chalkCup.rotation.x = -0.18
      menuStand.add(boardFrame, rearLeg, slateFace, chalkCup)
      g.add(menuStand)

      // 紙藝層次裝飾 3：派對三角旗串
      const bunting = new THREE.Group()
      const penCols = ['#f43f5e', '#facc15', '#38bdf8', '#4ade80', '#fb923c']
      for (let i = 0; i < 5; i++) {
        const tri = new THREE.Mesh(h.makePennantGeo(0.24, 0.24, false), h.paperMat(penCols[i % penCols.length]))
        tri.position.set(-0.88 + i * 0.44, 1.18, 0.88)
        tri.rotation.z = -Math.PI * 0.5
        bunting.add(tri)
      }
      g.add(bunting)

      const lmMesh = new THREE.Mesh(ly.finish(), ctx.vertexClayMat)
      lmMesh.castShadow = true
      lmMesh.receiveShadow = true
      g.add(lmMesh)

      return {
        wheel: wheelDisc,
        wheelDisc,
        wheelStand,
        boba,
        hoverGroup: boba,
        hoverAmt: 0,
      }
    },
    animate(ref, t, dt, state) {
      if (!ref) return
      const target = state && state.hovered ? 1 : 0
      ref.hoverAmt += (target - ref.hoverAmt) * Math.min(1, dt * 9)
      if (ref.wheel) ref.wheel.rotation.z = t * (0.9 + ref.hoverAmt * 2.2)
      if (ref.hoverGroup) {
        ref.hoverGroup.position.y = 2.36 + ref.hoverAmt * 0.18 + Math.sin(t * 2.4) * 0.04
        ref.hoverGroup.rotation.y = Math.sin(t * 1.4) * 0.15
      }
    },
  })

  // ── 7. 島嶼水族館（巴洛克水晶穹頂溫室 × 古銅拱肋 × 內見微縮波塞頓環缸 × 皇冠小鯨魚風向標）──
  registerLandmark({
    id: 'aquarium',
    name: '🐠 島嶼水族館',
    tab: 'aquarium',
    x: 22.5,
    z: 13.8,
    r: 2.6,
    labelH: 3.65,
    rotY: -0.68,
    entryYaw: -0.68,
    action: { label: '🐠 進入我的水族箱', tab: 'aquarium', pri: true },
    actions: [{ label: '🐠 進入我的水族箱', tab: 'aquarium', pri: true }],
    build(ctx, g) {
      const THREE = ctx.THREE
      const h = makeLandmarkHelpers(ctx)
      const ly = h.makeYard()

      // 16 塊倒角暖石灰岩基座圈＋內層露台＋3 階正面迎賓台階
      const stonePal = ['#d8cab2', '#cfc0a6', '#ded2bc']
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2
        ly.bevelBox(
          [Math.cos(a) * 1.50, 0.14, Math.sin(a) * 1.50],
          [0.34, 0.28, 0.62],
          stonePal[i % 3],
          0.05,
          [0, -a, 0],
          0.32
        )
      }
      ly.cyl([0, 0.19, 0], 1.42, 1.46, 0.38, 28, '#ded0b8', null, 0.28)
      ly.cyl([0, 0.36, 0], 1.32, 1.35, 0.10, 28, '#d5c6ad', null, 0.24)
      for (let s = 0; s < 3; s++) {
        ly.bevelBox(
          [0, 0.10 + s * 0.11, 1.76 - s * 0.19],
          [1.00 + (2 - s) * 0.18, 0.12, 0.34],
          stonePal[(s + 1) % 3],
          0.035,
          null,
          0.30
        )
      }

      // 開放正面拱門的 28 段石灰岩圓塔牆體＋深海青石材腰線（無鋸齒破圖）
      const drumMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(1.22, 1.25, 0.96, 28, 1, false, 0.48, Math.PI * 2 - 0.96),
        ctx.clayMat('#ded0b8', { roughness: 0.84, side: THREE.DoubleSide })
      )
      drumMesh.position.set(0, 0.88, 0)
      drumMesh.castShadow = true
      drumMesh.receiveShadow = true
      g.add(drumMesh)

      const dadoMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(1.265, 1.285, 0.22, 28, 1, false, 0.48, Math.PI * 2 - 0.96),
        ctx.clayMat('#3b6d85', { roughness: 0.78, side: THREE.DoubleSide })
      )
      dadoMesh.position.set(0, 0.48, 0)
      dadoMesh.castShadow = true
      dadoMesh.receiveShadow = true
      g.add(dadoMesh)

      // 6 根對稱石灰岩壁柱（避開正面 +Z 門廊）＋古銅柱礎柱頭
      const baySpan = Math.PI * 2 - 1.24
      for (let p = 0; p < 6; p++) {
        const ang = 0.62 + (p / 5) * baySpan
        const px = Math.sin(ang) * 1.24
        const pz = Math.cos(ang) * 1.24
        ly.cyl([px, 0.88, pz], 0.092, 0.105, 0.96, 10, '#cbbba0', null, 0.26)
        const baseRing = new THREE.Mesh(new THREE.CylinderGeometry(0.118, 0.128, 0.07, 10), ctx.brassMat)
        baseRing.position.set(px, 0.43, pz)
        const capRing = new THREE.Mesh(new THREE.CylinderGeometry(0.126, 0.104, 0.07, 10), ctx.brassMat)
        capRing.position.set(px, 1.33, pz)
        g.add(baseRing, capRing)
      }

      // 挑簷線腳＋古銅穹頂壓環（完全隔開牆面與水晶穹頂，徹底消除鋸齒接縫）
      ly.cyl([0, 1.39, 0], 1.30, 1.25, 0.12, 28, '#e2d5be', null, 0.24)
      const drumBrassRing = new THREE.Mesh(new THREE.TorusGeometry(1.23, 0.046, 10, 36), ctx.brassMat)
      drumBrassRing.rotation.x = Math.PI * 0.5
      drumBrassRing.position.set(0, 1.45, 0)
      drumBrassRing.castShadow = true
      g.add(drumBrassRing)

      // 5 扇對稱古銅鉚釘海事圓舷窗（置於壁柱間距正中央）
      const portGlassMat = h.regGlow(
        h.clayMat('#7dd3fc', { roughness: 0.18, emissive: '#0ea5e9', emissiveIntensity: 0.72 }),
        2.3,
        0.35,
        1.35
      )
      const portRecessMat = ctx.clayMat('#0c2233', { roughness: 0.92 })
      for (let i = 0; i < 5; i++) {
        const ang = 0.62 + ((i + 0.5) / 5) * baySpan
        const nx = Math.sin(ang)
        const nz = Math.cos(ang)
        const pf = new THREE.Group()
        pf.position.set(nx * 1.24, 0.92, nz * 1.24)
        pf.lookAt(nx * 3.0, 0.92, nz * 3.0)
        const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.034, 8, 20), ctx.brassMat)
        const backDisc = new THREE.Mesh(new THREE.CircleGeometry(0.165, 16), portRecessMat)
        backDisc.position.z = -0.02
        const glass = new THREE.Mesh(new THREE.CircleGeometry(0.155, 16), portGlassMat)
        glass.position.z = 0.008
        pf.add(bezel, backDisc, glass)
        for (let b = 0; b < 4; b++) {
          const ba = (b / 4) * Math.PI * 2 + Math.PI * 0.25
          const bolt = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 6), ctx.brassMat)
          bolt.position.set(Math.cos(ba) * 0.175, Math.sin(ba) * 0.175, 0.026)
          pf.add(bolt)
        }
        g.add(pf)
      }

      // 深邃暗海藍內凹前廳＋正面 +Z 對稱雙柱巴洛克拱門門廊
      const darkHallMat = ctx.clayMat('#0d1f30', { roughness: 0.92, side: THREE.DoubleSide })
      const alcoveShell = new THREE.Mesh(
        new THREE.CylinderGeometry(1.06, 1.06, 0.98, 20, 1, false, 0.50, Math.PI * 2 - 1.00),
        darkHallMat
      )
      alcoveShell.position.set(0, 0.88, 0)
      const alcoveFloor = new THREE.Mesh(
        new THREE.CylinderGeometry(1.08, 1.08, 0.08, 24),
        ctx.clayMat('#10263a', { roughness: 0.88 })
      )
      alcoveFloor.position.set(0, 0.40, 0)
      g.add(alcoveShell, alcoveFloor)

      const archWallSh = new THREE.Shape()
      archWallSh.moveTo(-0.74, 0)
      archWallSh.lineTo(-0.46, 0)
      archWallSh.lineTo(-0.46, 0.58)
      archWallSh.absarc(0, 0.58, 0.46, Math.PI, 0, true)
      archWallSh.lineTo(0.46, 0)
      archWallSh.lineTo(0.74, 0)
      archWallSh.lineTo(0.74, 1.04)
      archWallSh.lineTo(-0.74, 1.04)
      archWallSh.closePath()
      const archWallGeo = new THREE.ExtrudeGeometry(archWallSh, {
        depth: 0.22,
        bevelEnabled: true,
        bevelThickness: 0.025,
        bevelSize: 0.025,
        bevelSegments: 2,
        curveSegments: 16,
      })
      const archWall = new THREE.Mesh(archWallGeo, ctx.clayMat('#ded0b8', { roughness: 0.84 }))
      archWall.position.set(0, 0.36, 1.08)
      archWall.castShadow = true
      archWall.receiveShadow = true
      g.add(archWall)

      // 拱門雙側古典石柱＋古銅柱礎柱頭＋9 塊楔石（正中黃金拱心石）
      for (const sx of [-0.58, 0.58]) {
        ly.cyl([sx, 0.88, 1.30], 0.085, 0.098, 0.94, 10, '#d8cab2', null, 0.24)
        const cBase = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.128, 0.08, 10), ctx.brassMat)
        cBase.position.set(sx, 0.42, 1.30)
        const cCap = new THREE.Mesh(new THREE.CylinderGeometry(0.126, 0.100, 0.08, 10), ctx.brassMat)
        cCap.position.set(sx, 1.34, 1.30)
        g.add(cBase, cCap)
      }
      for (let i = 0; i <= 8; i++) {
        const a = (i / 8) * Math.PI
        ly.bevelBox(
          [Math.cos(a) * 0.49, 0.94 + Math.sin(a) * 0.49, 1.24],
          [0.14, 0.14, 0.22],
          i === 4 ? '#dfa444' : '#d8cab2',
          0.03,
          [0, 0, a - Math.PI * 0.5],
          0.26
        )
      }
      // 門楣水平線腳＋巴洛克三角形山牆＋層次紙雕海藍扇貝徽章
      ly.bevelBox([0, 1.38, 1.28], [1.46, 0.12, 0.32], '#e2d5be', 0.03, null, 0.24)
      ly.bevelBox([-0.36, 1.54, 1.28], [0.80, 0.10, 0.28], '#dfd2ba', 0.025, [0, 0, 0.34], 0.22)
      ly.bevelBox([0.36, 1.54, 1.28], [0.80, 0.10, 0.28], '#dfd2ba', 0.025, [0, 0, -0.34], 0.22)
      const crestShell = new THREE.Mesh(h.makeScallopedGeo(0.52, 0.18, 0.03, 5), h.paperMat('#2b6e8c'))
      crestShell.position.set(0, 1.53, 1.41)
      const crestPearl = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 10), ctx.brassMat)
      crestPearl.position.set(0, 1.53, 1.445)
      g.add(crestShell, crestPearl)

      // 雙側古銅暖光海事壁燈
      const sconceGlowMat = h.regGlow(
        h.paperMat('#ffe4a3', { backlit: true, emissive: '#ff9d2e', emissiveIntensity: 0.82 }),
        3.0,
        0.55,
        1.9
      )
      for (const sx of [-0.80, 0.80]) {
        const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.14), ctx.brassMat)
        bracket.position.set(sx, 1.08, 1.20)
        const globe = new THREE.Mesh(new THREE.SphereGeometry(0.078, 10, 8), sconceGlowMat)
        globe.position.set(sx, 1.04, 1.27)
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.105, 0.08, 8), ctx.brassMat)
        cap.position.set(sx, 1.13, 1.27)
        g.add(bracket, globe, cap)
      }

      // 穹頂內景：微縮波塞頓環形水族缸＋大理石海神＋金色三叉戟＋3 隻環游迷你珊瑚魚
      const ringTankMat = h.regGlow(
        new THREE.MeshStandardMaterial({
          color: '#38bdf8',
          emissive: '#0284c7',
          emissiveIntensity: 0.45,
          roughness: 0.16,
          metalness: 0.08,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
        }),
        1.85,
        0.42,
        1.15
      )
      const ringTank = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.64, 0.76, 24), ringTankMat)
      ringTank.position.set(0, 0.82, 0)
      ringTank.renderOrder = 1
      const ringRail = new THREE.Mesh(new THREE.TorusGeometry(0.65, 0.03, 8, 28), ctx.brassMat)
      ringRail.rotation.x = Math.PI * 0.5
      ringRail.position.set(0, 1.21, 0)
      const miniMarbleMat = h.clayMat('#e6dfd3', { roughness: 0.45 })
      const miniPoseidon = new THREE.Mesh(
        h.lathe(
          [
            [0.01, 0],
            [0.24, 0],
            [0.20, 0.22],
            [0.14, 0.48],
            [0.18, 0.72],
            [0.15, 0.88],
            [0.09, 0.96],
            [0.11, 1.08],
            [0.01, 1.16],
          ],
          16
        ),
        miniMarbleMat
      )
      miniPoseidon.position.set(0, 0.82, 0)
      const tridentShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.018, 0.82, 8), ctx.brassMat)
      tridentShaft.position.set(0.20, 1.66, 0.06)
      tridentShaft.rotation.z = -0.10
      const tridentCross = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.025, 0.025), ctx.brassMat)
      tridentCross.position.set(0.24, 2.02, 0.06)
      const tridentTipC = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.16, 6), ctx.brassMat)
      tridentTipC.position.set(0.25, 2.12, 0.06)
      const tridentTipL = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.12, 6), ctx.brassMat)
      tridentTipL.position.set(0.17, 2.09, 0.06)
      const tridentTipR = new THREE.Mesh(new THREE.ConeGeometry(0.016, 0.12, 6), ctx.brassMat)
      tridentTipR.position.set(0.32, 2.09, 0.06)
      g.add(ringTank, ringRail, miniPoseidon, tridentShaft, tridentCross, tridentTipC, tridentTipL, tridentTipR)

      const innerFishGroup = new THREE.Group()
      innerFishGroup.position.set(0, 0.86, 0)
      const fishCols = ['#fb7185', '#facc15', '#a78bfa']
      for (let f = 0; f < 3; f++) {
        const fa = (f / 3) * Math.PI * 2
        const fGrp = new THREE.Group()
        fGrp.position.set(Math.cos(fa) * 0.48, (f - 1) * 0.14, Math.sin(fa) * 0.48)
        fGrp.rotation.y = -fa + Math.PI * 0.5
        const fMat = h.clayMat(fishCols[f], { roughness: 0.42, emissive: fishCols[f], emissiveIntensity: 0.18 })
        const fBody = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 8), fMat)
        fBody.scale.set(0.65, 0.90, 1.55)
        const fTail = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.08, 6), fMat)
        fTail.rotation.x = Math.PI * 0.5
        fTail.position.set(0, 0, -0.095)
        fGrp.add(fBody, fTail)
        innerFishGroup.add(fGrp)
      }
      g.add(innerFishGroup)

      // 通透水晶玻璃穹頂（y = 1.46 起算，與牆頂古銅環完美密合）
      const domeMat = h.regGlow(
        new THREE.MeshStandardMaterial({
          color: '#dff4ff',
          roughness: 0.08,
          metalness: 0.14,
          emissive: '#0c4a6e',
          emissiveIntensity: 0.16,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
        }),
        0.85,
        0.14,
        0.48
      )
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(1.18, 32, 18, 0, Math.PI * 2, 0, Math.PI * 0.50),
        domeMat
      )
      dome.position.set(0, 1.46, 0)
      dome.renderOrder = 2
      g.add(dome)

      // 6 道纖細古銅經線拱肋＋2 道古銅緯線環
      for (let i = 0; i < 6; i++) {
        const rib = new THREE.Mesh(new THREE.TorusGeometry(1.195, 0.026, 8, 32, Math.PI), ctx.brassMat)
        rib.position.set(0, 1.46, 0)
        rib.rotation.y = (i * Math.PI) / 6
        g.add(rib)
      }
      const purlinLow = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.018, 6, 32), ctx.brassMat)
      purlinLow.rotation.x = Math.PI * 0.5
      purlinLow.position.set(0, 2.05, 0)
      const purlinHigh = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.018, 6, 28), ctx.brassMat)
      purlinHigh.rotation.x = Math.PI * 0.5
      purlinHigh.position.set(0, 2.46, 0)
      g.add(purlinLow, purlinHigh)

      // 屋頂古銅圓頂燈塔基座＋十字方位風向軸
      const oculusRing = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.032, 8, 24), ctx.brassMat)
      oculusRing.rotation.x = Math.PI * 0.5
      oculusRing.position.set(0, 2.63, 0)
      const cupolaBase = new THREE.Mesh(
        new THREE.CylinderGeometry(0.22, 0.27, 0.12, 16),
        h.clayMat('#2f7485', { roughness: 0.62 })
      )
      cupolaBase.position.set(0, 2.66, 0)
      const cupolaGlowMat = h.regGlow(
        h.paperMat('#c8f0ff', { backlit: true, emissive: '#38bdf8', emissiveIntensity: 0.78 }),
        2.6,
        0.38,
        1.55
      )
      const cupolaLantern = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.16, 14), cupolaGlowMat)
      cupolaLantern.position.set(0, 2.75, 0)
      const cupolaCap = new THREE.Mesh(
        h.lathe(
          [
            [0.24, 0],
            [0.21, 0.05],
            [0.12, 0.11],
            [0.04, 0.15],
            [0.01, 0.18],
          ],
          16
        ),
        ctx.brassMat
      )
      cupolaCap.position.set(0, 2.81, 0)
      const vaneMast = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.026, 0.44, 8), ctx.brassMat)
      vaneMast.position.set(0, 3.00, 0)
      const rodNS = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.46, 6), ctx.brassMat)
      rodNS.rotation.x = Math.PI * 0.5
      rodNS.position.set(0, 2.91, 0)
      const rodEW = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.46, 6), ctx.brassMat)
      rodEW.rotation.z = Math.PI * 0.5
      rodEW.position.set(0, 2.91, 0)
      g.add(oculusRing, cupolaBase, cupolaLantern, cupolaCap, vaneMast, rodNS, rodEW)
      for (const [bx, bz] of [[0.23, 0], [-0.23, 0], [0, 0.23], [0, -0.23]]) {
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), ctx.brassMat)
        orb.position.set(bx, 2.91, bz)
        g.add(orb)
      }

      // 精雕皇冠小鯨魚海神風向標（雙色身軀＋新月雙尾鰭＋雙胸鰭＋背鰭＋黑亮珠眼＋金冠＋水珠）
      const whaleGrp = new THREE.Group()
      whaleGrp.position.set(0, 3.16, 0)
      const wBlueMat = h.clayMat('#1e6fa0', { roughness: 0.52 })
      const wCreamMat = h.clayMat('#e8dec8', { roughness: 0.68 })
      const wEyeMat = new THREE.MeshStandardMaterial({ color: '#161821', roughness: 0.06, metalness: 0.14 })
      const wShineMat = new THREE.MeshBasicMaterial({ color: '#ffffff' })
      const wSpoutMat = h.clayMat('#e0f2fe', { roughness: 0.14, emissive: '#7dd3fc', emissiveIntensity: 0.35 })

      const wBody = new THREE.Mesh(new THREE.SphereGeometry(0.20, 16, 12), wBlueMat)
      wBody.scale.set(1.42, 0.86, 0.84)
      wBody.position.set(0.04, 0, 0)
      const wBelly = new THREE.Mesh(new THREE.SphereGeometry(0.18, 14, 10), wCreamMat)
      wBelly.scale.set(1.26, 0.58, 0.72)
      wBelly.position.set(0.06, -0.068, 0)
      const wTailStem = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.105, 0.24, 10), wBlueMat)
      wTailStem.rotation.z = Math.PI * 0.5 - 0.36
      wTailStem.position.set(-0.22, 0.035, 0)
      const wCollar = new THREE.Mesh(new THREE.TorusGeometry(0.135, 0.015, 6, 18), ctx.brassMat)
      wCollar.rotation.y = Math.PI * 0.5
      wCollar.position.set(-0.08, 0.005, 0)
      whaleGrp.add(wBody, wBelly, wTailStem, wCollar)

      for (const sz of [-1, 1]) {
        const fluke = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 8), wBlueMat)
        fluke.scale.set(0.85, 0.22, 1.35)
        fluke.position.set(-0.34, 0.09, sz * 0.105)
        fluke.rotation.set(sz * 0.16, sz * -0.45, 0.24)
        const fin = new THREE.Mesh(new THREE.SphereGeometry(0.082, 10, 8), wBlueMat)
        fin.scale.set(1.18, 0.22, 0.68)
        fin.position.set(0.04, -0.055, sz * 0.15)
        fin.rotation.set(sz * 0.28, sz * -0.35, -0.18)
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), wEyeMat)
        eye.position.set(0.18, 0.032, sz * 0.132)
        const shine = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 6), wShineMat)
        shine.position.set(0.194, 0.044, sz * 0.152)
        whaleGrp.add(fluke, fin, eye, shine)
      }
      const dorsal = new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.12, 8), wBlueMat)
      dorsal.scale.set(1.25, 1.0, 0.45)
      dorsal.position.set(-0.06, 0.14, 0)
      dorsal.rotation.z = 0.36
      const crownBase = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.054, 0.045, 8), ctx.brassMat)
      crownBase.position.set(0.11, 0.148, 0)
      const crownTip = new THREE.Mesh(new THREE.ConeGeometry(0.058, 0.055, 6), ctx.brassMat)
      crownTip.position.set(0.11, 0.188, 0)
      const spoutA = new THREE.Mesh(new THREE.SphereGeometry(0.026, 8, 8), wSpoutMat)
      spoutA.position.set(0.15, 0.23, 0.042)
      const spoutB = new THREE.Mesh(new THREE.SphereGeometry(0.020, 8, 8), wSpoutMat)
      spoutB.position.set(0.15, 0.275, -0.042)
      whaleGrp.add(dorsal, crownBase, crownTip, spoutA, spoutB)
      g.add(whaleGrp)

      const lmMesh = new THREE.Mesh(ly.finish(), ctx.vertexClayMat)
      lmMesh.castShadow = true
      lmMesh.receiveShadow = true
      g.add(lmMesh)
      return { whaleGrp, innerFishGroup, hoverAmt: 0 }
    },
    animate(ref, t, dt, state) {
      if (!ref) return
      const target = state && state.hovered ? 1 : 0
      ref.hoverAmt += (target - ref.hoverAmt) * Math.min(1, dt * 8)
      if (ref.whaleGrp) {
        ref.whaleGrp.position.y = 3.16 + Math.sin(t * 2.1) * 0.035 + ref.hoverAmt * 0.10
        ref.whaleGrp.rotation.y = t * (0.48 + ref.hoverAmt * 1.15)
        ref.whaleGrp.rotation.z = Math.sin(t * 2.4) * 0.06
      }
      if (ref.innerFishGroup) {
        ref.innerFishGroup.rotation.y = -t * 0.65
      }
    },
  })

  // ── 統一建置所有地標（遍歷 LANDMARK_REGISTRY，零硬編碼 switch）──
  function buildIslandLandmarks(ctx) {
    const THREE = ctx.THREE
    const scene = ctx.scene
    const heightAt = ctx.heightAt
    const labelsEl = ctx.labelsEl
    const focusOrEnterLandmark = ctx.focusOrEnterLandmark

    const landmarkAnimRefs = {}
    const clickableLandmarks = []
    const labelNodes = {}

    LANDMARK_REGISTRY.forEach((lm) => {
      const g = new THREE.Group()
      g.position.set(lm.x, heightAt ? heightAt(lm.x, lm.z) : 0.9, lm.z)
      if (typeof lm.rotY === 'number') g.rotation.y = lm.rotY
      g.userData.landmarkId = lm.id

      const ringMat = new THREE.MeshBasicMaterial({
        color: '#fde68a',
        transparent: true,
        opacity: 0.20,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
      const ring = new THREE.Mesh(new THREE.RingGeometry(1.55, 1.78, 32), ringMat)
      ring.rotation.x = -Math.PI * 0.5
      ring.position.y = 0.08
      g.add(ring)
      lm.ring = ring

      const ref = lm.build ? (lm.build(ctx, g) || {}) : {}
      ref.ring = ring
      ref.group = g
      landmarkAnimRefs[lm.id] = ref
      if (ref.beamPivot) landmarkAnimRefs.beamPivot = ref.beamPivot
      if (ref.miniCar) landmarkAnimRefs.miniCar = ref.miniCar
      if (ref.radar) landmarkAnimRefs.radar = ref.radar
      if (ref.tetGroup) landmarkAnimRefs.tetGroup = ref.tetGroup
      if (ref.wheel) landmarkAnimRefs.wheel = ref.wheel

      lm.group = g
      g.traverse((ch) => {
        if (ch.isMesh) ch.userData.landmarkId = lm.id
      })
      if (scene) scene.add(g)
      clickableLandmarks.push(g)

      if (labelsEl) {
        const el = document.createElement('button')
        el.type = 'button'
        el.className = 'isl-label'
        const nameSpan = document.createElement('span')
        nameSpan.textContent = lm.name
        const badgeSpan = document.createElement('span')
        badgeSpan.className = 'isl-badge'
        badgeSpan.style.display = 'none'
        el.appendChild(nameSpan)
        el.appendChild(badgeSpan)
        el.onclick = (e) => {
          e.stopPropagation()
          if (focusOrEnterLandmark) focusOrEnterLandmark(lm)
        }
        labelsEl.appendChild(el)
        labelNodes[lm.id] = { el, badge: badgeSpan }
      }
    })

    function animateLandmarks(t, dt, hoveredId, playerPos) {
      for (let i = 0; i < LANDMARK_REGISTRY.length; i++) {
        const lm = LANDMARK_REGISTRY[i]
        const ref = landmarkAnimRefs[lm.id]
        if (!ref) continue
        const hovered = hoveredId === lm.id
        const near = playerPos ? Math.hypot(playerPos.x - lm.x, playerPos.z - lm.z) <= lm.r : false
        if (ref.ring && ref.ring.material) {
          const targetOp = hovered ? 0.72 : near ? 0.56 : 0.16
          ref.ring.material.opacity += (targetOp - ref.ring.material.opacity) * Math.min(1, dt * 10)
          const pulse = hovered ? 1.0 + Math.sin(t * 5.0) * 0.04 : 1.0
          ref.ring.scale.set(pulse, pulse, 1)
        }
        if (lm.animate) lm.animate(ref, t, dt, { hovered, near })
      }
    }

    return {
      landmarkAnimRefs,
      clickableLandmarks,
      labelNodes,
      animateLandmarks,
      LANDMARKS: LANDMARK_REGISTRY,
    }
  }

  // ── 7. 中央雕刻砂岩兩層許願噴泉（36 顆雙層水珠＋水面同心許願波紋＋互動鉤子）──
  function buildIslandFountain(ctx) {
    const THREE = ctx.THREE
    const h = makeLandmarkHelpers(ctx)
    const fountainGroup = new THREE.Group()
    fountainGroup.position.set(0, ctx.heightAt ? ctx.heightAt(0, 0) : 0.96, 0)

    const stoneCols = ['#d1c2aa', '#bfab90', '#dbd0bc']
    const fy = h.makeYard()
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2
      fy.bevelBox([Math.cos(a) * 1.82, 0.28, Math.sin(a) * 1.82], [0.42, 0.48, 0.74], stoneCols[i % 3], 0.08, [0, -a, 0], 0.36)
    }
    fy.lathe(
      [0, 0.15, 0],
      [[0.01, 0], [0.56, 0], [0.32, 0.65], [0.24, 1.15], [0.96, 1.32], [0.98, 1.48], [0.72, 1.44], [0.18, 1.28], [0.14, 1.82], [0.32, 1.94], [0.01, 2.12]],
      22,
      '#dfd0b8',
      null,
      0.28
    )
    const fMesh = new THREE.Mesh(fy.finish(), ctx.vertexClayMat)
    fMesh.castShadow = true
    fMesh.receiveShadow = true
    const fRim = new THREE.Mesh(new THREE.TorusGeometry(1.82, 0.065, 8, 32), ctx.brassMat)
    fRim.rotation.x = Math.PI * 0.5
    fRim.position.y = 0.54
    const fBed = new THREE.Mesh(
      new THREE.CylinderGeometry(1.63, 1.63, 0.14, 28),
      ctx.clayMat('#c7b293', { roughness: 0.90 })
    )
    fBed.position.y = 0.20
    const fountainSim = ctx.createShallowWaterSim
      ? ctx.createShallowWaterSim(THREE, {
        cols: 36,
        rows: 36,
        minX: -1.68,
        maxX: 1.68,
        minZ: -1.68,
        maxZ: 1.68,
        insideFn: (x, z) => Math.hypot(x, z) <= 1.62,
      })
      : null
    const fountainPoolMat = (fountainSim && ctx.createWaterMaterial)
      ? ctx.createWaterMaterial(fountainSim, { amp: 0.065, shallow: '#5ce1e6', deep: '#168aad', bed: '#c7b293' })
      : new THREE.MeshStandardMaterial({ color: '#3bc2d4', emissive: '#0c7c96', emissiveIntensity: 0.22, roughness: 0.10, metalness: 0.18 })
    const fWaterGeo = new THREE.CircleGeometry(1.62, 36)
    fWaterGeo.rotateX(-Math.PI * 0.5)
    const fWater = new THREE.Mesh(fWaterGeo, fountainPoolMat)
    fWater.position.y = 0.42
    fountainGroup.add(fMesh, fRim, fBed, fWater)

    const plumeDrops = []
    const dropGeo = new THREE.SphereGeometry(0.068, 8, 6)
    const dropMat = new THREE.MeshBasicMaterial({ color: '#e6f7ff', transparent: true, opacity: 0.88 })
    for (let i = 0; i < 36; i++) {
      const d = new THREE.Mesh(dropGeo, dropMat)
      const tier = i < 24 ? 0 : 1
      fountainGroup.add(d)
      plumeDrops.push({ mesh: d, a: (i / (tier === 0 ? 24 : 12)) * Math.PI * 2, p: (i % 12) / 12, tier, lastPh: 0 })
    }

    const fountainRippleRings = []
    for (let i = 0; i < 3; i++) {
      const rMat = new THREE.MeshBasicMaterial({ color: '#fef08a', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
      const rMesh = new THREE.Mesh(new THREE.RingGeometry(0.32, 0.42, 24), rMat)
      rMesh.rotation.x = -Math.PI * 0.5
      rMesh.position.y = 0.46
      rMesh.visible = false
      fountainGroup.add(rMesh)
      fountainRippleRings.push({ mesh: rMesh, mat: rMat, age: 99 })
    }

    const goldenStarGroup = new THREE.Group()
    goldenStarGroup.position.y = 2.68
    const starA = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), ctx.brassMat)
    const starB = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.055, 10, 28), ctx.brassMat)
    goldenStarGroup.add(starA, starB)
    goldenStarGroup.visible = Boolean(ctx.save && ctx.save.upgrades && ctx.save.upgrades.fountain)
    fountainGroup.add(goldenStarGroup)

    if (ctx.scene) ctx.scene.add(fountainGroup)

    let surgeTimer = 0
    function onPulse() {
      surgeTimer = 1.6
      if (fountainSim) fountainSim.disturb(0, 0, 0.52, 0.85)
      for (let i = 0; i < fountainRippleRings.length; i++) {
        fountainRippleRings[i].age = -i * 0.22
        fountainRippleRings[i].mesh.visible = true
      }
    }
    function animate(t, dt) {
      if (surgeTimer > 0) surgeTimer = Math.max(0, surgeTimer - dt)
      const boost = 1.0 + (surgeTimer > 0 ? Math.sin(Math.min(1, surgeTimer / 1.6) * Math.PI) * 0.72 : 0)
      for (let i = 0; i < plumeDrops.length; i++) {
        const pd = plumeDrops[i]
        const ph = (t * (0.95 + (boost - 1) * 0.5) + pd.p) % 1
        const rMax = pd.tier === 0 ? 1.18 : 0.72
        const rr = ph * rMax
        const arcH = (pd.tier === 0 ? 1.08 : 0.68) * boost
        pd.mesh.position.set(Math.cos(pd.a) * rr, 1.56 + Math.sin(ph * Math.PI) * arcH - ph * 1.05, Math.sin(pd.a) * rr)
        if (fountainSim && ph < pd.lastPh && i % 3 === 0) {
          fountainSim.disturb(Math.cos(pd.a) * rMax, Math.sin(pd.a) * rMax, 0.26, 0.28 * boost)
        }
        pd.lastPh = ph
      }
      if (fountainSim) fountainSim.step(dt)
      for (let i = 0; i < fountainRippleRings.length; i++) {
        const rr = fountainRippleRings[i]
        if (!rr.mesh.visible) continue
        rr.age += dt
        if (rr.age < 0) { rr.mat.opacity = 0; continue }
        const sc = 1.0 + rr.age * 2.8
        rr.mesh.scale.set(sc, sc, 1)
        rr.mat.opacity = Math.max(0, 0.85 - rr.age * 0.85)
        if (rr.age >= 1.0) rr.mesh.visible = false
      }
      if (goldenStarGroup.visible) {
        const sp = 1.0 + (surgeTimer > 0 ? 2.4 : 0)
        goldenStarGroup.rotation.y += dt * 1.4 * sp
        starB.rotation.x += dt * 1.9 * sp
      }
    }

    return {
      fountainGroup,
      plumeDrops,
      goldenStarGroup,
      starB,
      fountainRippleRings,
      fountainPoolMat,
      fountainSim,
      clickTarget: fountainGroup,
      hoverGroup: goldenStarGroup,
      onPulse,
      animate,
    }
  }

  // ── 8. 8 字型雙池塘（一大一小＋實體淺水波物理＋拱形雪松貫通橋＋4 片浮動荷葉＋青蛙呱呱＆烏龜慢慢）──
  function buildIslandPondAndDock(ctx) {
    const THREE = ctx.THREE
    const h = makeLandmarkHelpers(ctx)
    const POND_X = ctx.POND_X !== undefined ? ctx.POND_X : 3.65
    const POND_Z = ctx.POND_Z !== undefined ? ctx.POND_Z : 9.20
    const POND_R = ctx.POND_R !== undefined ? ctx.POND_R : 2.69
    const POND_B_X = ctx.POND_B_X !== undefined ? ctx.POND_B_X : 7.47
    const POND_B_Z = ctx.POND_B_Z !== undefined ? ctx.POND_B_Z : 7.67
    const POND_B_R = ctx.POND_B_R !== undefined ? ctx.POND_B_R : 1.71
    const POND_N_X = ctx.POND_N_X !== undefined ? ctx.POND_N_X : 5.85
    const POND_N_Z = ctx.POND_N_Z !== undefined ? ctx.POND_N_Z : 8.31
    const POND_N_R = ctx.POND_N_R !== undefined ? ctx.POND_N_R : 1.23
    const PIER_Z_MIN = ctx.PIER_Z_MIN !== undefined ? ctx.PIER_Z_MIN : POND_Z - POND_R - 0.65
    const PIER_Z_MAX = ctx.PIER_Z_MAX !== undefined ? ctx.PIER_Z_MAX : POND_Z + POND_R + 0.65
    const pondDistFn = ctx.pondSignedDist || ((x, z) => Math.hypot(x - POND_X, z - POND_Z) - POND_R)
    const bridgeYFn = ctx.bridgeDeckY || (() => 0.98)
    const pondMinX = Math.min(POND_X - POND_R, POND_B_X - POND_B_R) - 0.42
    const pondMaxX = Math.max(POND_X + POND_R, POND_B_X + POND_B_R) + 0.42
    const pondMinZ = Math.min(POND_Z - POND_R, POND_B_Z - POND_B_R) - 0.85
    const pondMaxZ = Math.max(POND_Z + POND_R, POND_B_Z + POND_B_R) + 0.42

    const pondGroup = new THREE.Group()

    // 2D 淺水波 PDE 模擬器（覆蓋放大 +20% 面積的 8 字型大池＋小池＋連通腰部）
    const pondSim = ctx.createShallowWaterSim
      ? ctx.createShallowWaterSim(THREE, {
        cols: 68,
        rows: 52,
        minX: pondMinX,
        maxX: pondMaxX,
        minZ: pondMinZ,
        maxZ: pondMaxZ,
        insideFn: (x, z) => pondDistFn(x, z) <= 0.04,
      })
      : null

    // 沙質黏土池底（強化折射深度感與焦散網格）
    const bedMat = ctx.clayMat('#b8a382', { roughness: 0.94 })
    const bedBig = new THREE.Mesh(new THREE.CylinderGeometry(POND_R + 0.04, POND_R - 0.2, 0.14, 28), bedMat)
    bedBig.position.set(POND_X, 0.48, POND_Z)
    const bedSmall = new THREE.Mesh(new THREE.CylinderGeometry(POND_B_R + 0.04, POND_B_R - 0.18, 0.14, 24), bedMat)
    bedSmall.position.set(POND_B_X, 0.48, POND_B_Z)
    const bedNeck = new THREE.Mesh(new THREE.CylinderGeometry(POND_N_R + 0.04, POND_N_R - 0.14, 0.14, 20), bedMat)
    bedNeck.position.set(POND_N_X, 0.48, POND_N_Z)
    pondGroup.add(bedBig, bedSmall, bedNeck)

    // 細分 8 字型實體水體網格（72×54 裁剪至 pondSignedDist <= 0.18，讓水波真實起伏）
    function makeFigure8WaterGeo() {
      const nx = 72, nz = 54
      const minX = pondMinX, maxX = pondMaxX, minZ = pondMinZ, maxZ = pondMaxZ
      const posArr = []
      const idxArr = []
      const insideVert = new Uint8Array((nx + 1) * (nz + 1))
      for (let j = 0; j <= nz; j++) {
        const wz = minZ + (j / nz) * (maxZ - minZ)
        for (let i = 0; i <= nx; i++) {
          const wx = minX + (i / nx) * (maxX - minX)
          const d = pondDistFn(wx, wz)
          posArr.push(wx, 0.74, wz)
          insideVert[j * (nx + 1) + i] = d <= 0.18 ? 1 : 0
        }
      }
      for (let j = 0; j < nz; j++) {
        for (let i = 0; i < nx; i++) {
          const a = j * (nx + 1) + i
          const b = a + 1
          const c = a + (nx + 1)
          const d = c + 1
          if (insideVert[a] || insideVert[b] || insideVert[c] || insideVert[d]) {
            idxArr.push(a, c, b, b, c, d)
          }
        }
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3))
      g.setIndex(idxArr)
      g.computeVertexNormals()
      return g
    }

    const pondWaterMat = (pondSim && ctx.createWaterMaterial)
      ? ctx.createWaterMaterial(pondSim, { amp: 0.095, shallow: '#4ad4d9', deep: '#0e6987', bed: '#c7b293' })
      : new THREE.MeshStandardMaterial({ color: '#3bc2d4', emissive: '#0c7c96', emissiveIntensity: 0.14, roughness: 0.12, metalness: 0.18, transparent: true, opacity: 0.88 })
    const pondWater = new THREE.Mesh(makeFigure8WaterGeo(), pondWaterMat)
    pondWater.renderOrder = 2
    pondGroup.add(pondWater)

    // 4 片荷葉（隨水波起伏搖曳，青蛙／烏龜停歇時微微下沉）；造型在 h5-island-scenery.ts
    const lotusSpecs = [
      { x: POND_X - 1.82, z: POND_Z - 0.23, hasBlossom: false },
      { x: POND_X + 1.65, z: POND_Z - 0.37, hasBlossom: true },
      { x: POND_B_X + 0.30, z: POND_B_Z - 0.64, hasBlossom: false },
      { x: POND_B_X + 0.46, z: POND_B_Z + 0.66, hasBlossom: true },
    ]
    const lilyPads = []
    for (let i = 0; i < lotusSpecs.length; i++) {
      const ls = lotusSpecs[i]
      const padGroup = new THREE.Group()
      padGroup.position.set(ls.x, 0.77, ls.z)
      const pad = new THREE.Mesh(ctx.scenery.lilyPad(i, i % 2 ? '#6b9a45' : '#588a3a'), ctx.vertexClayMat)
      pad.castShadow = true
      pad.rotation.y = i * 1.4
      padGroup.add(pad)
      if (ls.hasBlossom) {
        const fl = new THREE.Mesh(ctx.scenery.lotus(), ctx.vertexClayMat)
        fl.position.set(-0.14, 0.012, -0.10)
        fl.castShadow = true
        padGroup.add(fl)
      }
      pondGroup.add(padGroup)
      lilyPads.push({ group: padGroup, x: ls.x, z: ls.z, sink: 0, targetSink: 0 })
    }

    // ── 貫通大池塘兩側的拱形雪松木橋（北岸廣場 <-> 南岸草地，13 塊斜切橋板＋弧形護欄）──
    const pierGroup = new THREE.Group()
    const pierYard = h.makeYard()
    const plankCount = 15
    for (let i = 0; i < plankCount; i++) {
      const frac = i / (plankCount - 1)
      const pz = PIER_Z_MIN + frac * (PIER_Z_MAX - PIER_Z_MIN)
      const py = bridgeYFn(pz)
      const slope = (bridgeYFn(pz + 0.08) - bridgeYFn(pz - 0.08)) / 0.16
      pierYard.bevelBox([POND_X, py - 0.05, pz], [1.92, 0.12, 0.44], i % 2 ? '#8f6139' : '#9e6f44', 0.04, [-Math.atan(slope), 0, 0], 0.28)
    }
    const postZList = [PIER_Z_MIN + 0.25, POND_Z - 1.25, POND_Z + 1.25, PIER_Z_MAX - 0.25]
    for (const px of [POND_X - 0.82, POND_X + 0.82]) {
      for (let k = 0; k < postZList.length; k++) {
        const pz = postZList[k]
        const py = bridgeYFn(pz)
        pierYard.cyl([px, py + 0.12, pz], 0.095, 0.11, 1.05, 9, '#5c3e2a', null, 0.30)
        pierYard.sphere([px, py + 0.66, pz], 0.105, '#dba444', null, null, 0.15)
        if (k < postZList.length - 1) {
          const nz = postZList[k + 1]
          const ny = bridgeYFn(nz)
          pierYard.rod([px, py + 0.48, pz], [px, ny + 0.48, nz], 0.055, '#6e4729')
        }
      }
    }
    const pierMesh = new THREE.Mesh(pierYard.finish(), ctx.vertexClayMat)
    pierMesh.castShadow = true
    pierMesh.receiveShadow = true
    pierGroup.add(pierMesh)

    const midY = bridgeYFn(POND_Z)
    const dockLantern = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.09, 0.24, 8),
      h.regGlow(h.paperMat('#f0dfb2', { backlit: true, emissive: '#ffaa33', emissiveIntensity: 0.75 }), 2.8, 0.45, 1.8)
    )
    dockLantern.position.set(POND_X + 0.82, midY + 0.82, POND_Z + 1.25)
    const dockCap = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.14, 8), ctx.darkIronMat)
    dockCap.position.set(POND_X + 0.82, midY + 0.98, POND_Z + 1.25)
    pierGroup.add(dockLantern, dockCap)

    // 橋畔黏土釣具架＋木魚簍桶（明確的垂釣互動入口，不擋橋面中央步道）
    const fishingSpotGroup = new THREE.Group()
    fishingSpotGroup.position.set(POND_X - 0.64, midY - 0.02, POND_Z - 0.55)
    const bucketYard = h.makeYard()
    bucketYard.cyl([0, 0.16, 0], 0.18, 0.14, 0.30, 10, '#7c5333', null, 0.30)
    bucketYard.cyl([0, 0.08, 0], 0.158, 0.152, 0.035, 10, '#c89b42', null, 0.14)
    bucketYard.cyl([0, 0.24, 0], 0.175, 0.169, 0.035, 10, '#c89b42', null, 0.14)
    bucketYard.cyl([0, 0.275, 0], 0.152, 0.152, 0.02, 10, '#3e9eb5', null, 0.08)
    bucketYard.sphere([0.04, 0.33, 0.02], 0.055, '#eb6b24', [1.2, 0.65, 0.8], [0.2, 0.5, -0.5], 0.15)
    const bucketMesh = new THREE.Mesh(bucketYard.finish(), ctx.vertexClayMat)
    bucketMesh.castShadow = true
    fishingSpotGroup.add(bucketMesh)

    const restingRodGroup = new THREE.Group()
    restingRodGroup.position.set(-0.08, 0.10, 0.18)
    restingRodGroup.rotation.set(0.32, 0.40, 0.24)
    const rRodY = h.makeYard()
    rRodY.cyl([0, 0.12, 0], 0.026, 0.032, 0.28, 7, '#a87b4c', null, 0.22)
    rRodY.cyl([0, 0.72, 0], 0.011, 0.022, 0.96, 7, '#7a5432', null, 0.20)
    rRodY.cyl([0.045, 0.24, 0.02], 0.045, 0.045, 0.05, 8, '#dfa946', [0, 0, Math.PI * 0.5], 0.12)
    const restingRodMesh = new THREE.Mesh(rRodY.finish(), ctx.vertexClayMat)
    restingRodMesh.castShadow = true
    restingRodGroup.add(restingRodMesh)
    fishingSpotGroup.add(restingRodGroup)
    fishingSpotGroup.traverse((ch) => { if (ch.isMesh) ch.userData.isFishingSpot = true })
    pierGroup.add(fishingSpotGroup)
    pondGroup.add(pierGroup)

    // 浮標與同心水波環（位於大池西側開放水域）
    const dockTipX = POND_X - 1.48
    const dockTipZ = POND_Z + 0.15
    const bobberGroup = new THREE.Group()
    bobberGroup.add(
      new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), h.clayMat('#e84a3c', { emissive: '#e84a3c', emissiveIntensity: 0.4 })),
      new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), ctx.creamClayMat)
    )
    bobberGroup.position.set(dockTipX, 0.78, dockTipZ)
    bobberGroup.visible = false
    pondGroup.add(bobberGroup)

    const pondRipples = []
    for (let i = 0; i < 3; i++) {
      const rMat = new THREE.MeshBasicMaterial({ color: '#e0f2fe', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
      const rMesh = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.25, 22), rMat)
      rMesh.rotation.x = -Math.PI * 0.5
      rMesh.position.set(dockTipX, 0.78, dockTipZ)
      rMesh.visible = false
      pondGroup.add(rMesh)
      pondRipples.push({ mesh: rMesh, mat: rMat, age: 99 })
    }

    // 共用公仔級亮面黑圓珠眼、雙白高光、草莓腮紅材質（池中游魚）
    const cuteEyeMat = new THREE.MeshStandardMaterial({ color: '#161821', roughness: 0.06, metalness: 0.12 })
    const cuteShineMat = new THREE.MeshBasicMaterial({ color: '#ffffff' })
    const cuteCheekMat = h.clayMat('#f48ca4', { roughness: 0.72 })

    // ── 青蛙（呱呱）與烏龜（慢慢）：造型在 h5-island-critters.ts ──
    const sculptPond = createClayCritters(THREE)
    const frogGroup = new THREE.Group()
    const { rig: frogRig, throat: frogThroat, armL: frogArmL, armR: frogArmR, legL: frogLegL, legR: frogLegR } = sculptPond.frog()
    frogGroup.add(frogRig)
    frogGroup.traverse((ch) => { if (ch.isMesh) ch.userData.isFrog = true })
    pondGroup.add(frogGroup)
    // 後腿往後蹬、前腳收攏；姿勢逐格靠近目標，不瞬間跳換
    const frogPose = { leg: 0, arm: 0, tilt: 0 }
    function poseFrog(leg, arm, tilt, beat) {
      if (!beat) return
      frogPose.leg += (leg - frogPose.leg) * 0.55
      frogPose.arm += (arm - frogPose.arm) * 0.55
      frogPose.tilt += (tilt - frogPose.tilt) * 0.55
      frogLegL.rotation.x = frogLegR.rotation.x = frogPose.leg
      frogArmL.rotation.x = frogArmR.rotation.x = frogPose.arm
      frogRig.rotation.x = frogPose.tilt
    }

    const turtleGroup = new THREE.Group()
    const turtleRig = new THREE.Group()
    turtleGroup.add(turtleRig)
    const { rig: turtleClay, head: turtleHeadPivot, tail: turtleTailPivot, limbs: turtleLimbs } = sculptPond.turtle()
    turtleRig.add(turtleClay)
    // 停拍：每個划水週期 16 格
    const holdPhase = (ph) => Math.floor(ph / (Math.PI / 8)) * (Math.PI / 8)
    function poseTurtleLimb(limb, phase, amp, restBias, liftAmp) {
      const fwdReach = Math.sin(phase) * amp + restBias
      const lift = Math.cos(phase) * liftAmp - 0.05
      limb.pivot.rotation.y = -limb.sideSign * fwdReach
      limb.pivot.rotation.z = limb.sideSign * lift
    }
    const [tFL, tFR, tBL, tBR] = turtleLimbs.map((pivot, i) => ({ pivot, sideSign: i % 2 ? -1 : 1 }))
    turtleGroup.traverse((ch) => { if (ch.isMesh) ch.userData.isTurtle = true })
    pondGroup.add(turtleGroup)

    // 池塘內安全導航與角度工具（確保青蛙／烏龜不穿岸、不撞橋柱、不穿過其他荷葉）
    const SWIM_SPOTS = [
      [POND_X - 1.65, POND_Z + 0.77], [POND_X - 1.72, POND_Z - 1.23],
      [POND_X + 1.65, POND_Z + 0.57], [POND_N_X + 0.10, POND_N_Z - 0.01],
      [POND_B_X - 0.32, POND_B_Z - 0.47], [POND_B_X - 0.24, POND_B_Z + 0.73],
    ]
    function _clampUnit(v, lo, hi) {
      return Math.max(lo, Math.min(hi, v))
    }
    function _sstep(e0, e1, v) {
      const u = _clampUnit((v - e0) / Math.max(0.0001, e1 - e0), 0, 1)
      return u * u * (3 - 2 * u)
    }
    function lerpAngle(cur, target, maxStep) {
      let diff = target - cur
      while (diff > Math.PI) diff -= Math.PI * 2
      while (diff < -Math.PI) diff += Math.PI * 2
      if (Math.abs(diff) <= maxStep) return { rot: target, diff: 0 }
      return { rot: cur + Math.sign(diff) * maxStep, diff }
    }
    function clampPondSwimPos(x, z, skipPadIdx) {
      let rx = x, rz = z
      for (let it = 0; it < 2; it++) {
        if (ctx.pondSignedDist) {
          const pd = ctx.pondSignedDist(rx, rz)
          if (pd > -0.44) {
            const eps = 0.06
            const gx = ctx.pondSignedDist(rx + eps, rz) - ctx.pondSignedDist(rx - eps, rz)
            const gz = ctx.pondSignedDist(rx, rz + eps) - ctx.pondSignedDist(rx, rz - eps)
            const gl = Math.hypot(gx, gz) || 1
            const push = pd + 0.44
            rx -= (gx / gl) * push
            rz -= (gz / gl) * push
          }
        }
        for (const pbx of [POND_X - 0.82, POND_X + 0.82]) {
          for (let k = 0; k < postZList.length; k++) {
            const dx = rx - pbx, dz = rz - postZList[k]
            const d = Math.hypot(dx, dz)
            if (d < 0.38) {
              const dl = d || 1
              rx = pbx + (dx / dl) * 0.38
              rz = postZList[k] + (dz / dl) * 0.38
            }
          }
        }
        for (let i = 0; i < lilyPads.length; i++) {
          if (i === skipPadIdx) continue
          const lp = lilyPads[i]
          const dx = rx - lp.x, dz = rz - lp.z
          const d = Math.hypot(dx, dz)
          if (d < 0.56) {
            const dl = d || 1
            rx = lp.x + (dx / dl) * 0.56
            rz = lp.z + (dz / dl) * 0.56
          }
        }
      }
      return { x: rx, z: rz }
    }
    function computeSwimSubTarget(curX, curZ, goalX, goalZ) {
      if ((curX < POND_N_X - 0.45 && goalX > POND_N_X + 0.40) || (curX > POND_N_X + 0.40 && goalX < POND_N_X - 0.45)) {
        if (Math.hypot(curX - POND_N_X, curZ - POND_N_Z) > 0.45) return { x: POND_N_X, z: POND_N_Z }
      }
      if ((curX < POND_X - 0.40 && goalX > POND_X + 0.40) || (curX > POND_X + 0.40 && goalX < POND_X - 0.40)) {
        if (Math.hypot(curX - POND_X, curZ - POND_Z) > 0.45) return { x: POND_X, z: POND_Z }
      }
      return { x: goalX, z: goalZ }
    }
    function padRestPos(padIdx) {
      const p = lilyPads[Math.max(0, padIdx)]
      const ls = lotusSpecs[Math.max(0, padIdx)]
      if (!p) return { x: 0, z: 0 }
      return ls && ls.hasBlossom ? { x: p.x + 0.07, z: p.z + 0.06 } : { x: p.x, z: p.z }
    }

    const frogState = { mode: 'pad', padIdx: 0, timer: 5.0, tx: POND_X - 1.55, tz: POND_Z - 1.10, x: lilyPads[0].x, z: lilyPads[0].z, y: 0.78, rot: 0.6, sx: 0, sz: 0, sy: 0.78, jumpT: 0, wakeTimer: 0 }

    // ── 6 種截然不同 3D 剪影的水下魚種（共用 buildFishSpeciesModel，同時用於池中游魚與第一人稱戰利品特寫）──
    const POND_FISH_SPECS = [
      { tier: 0, species: 'clown', name: '🐠 小丑魚', coins: 12, col: '#f26a21', stripe: '#faf3e6', scale: 0.90, pull: 0.72, x: POND_X - 1.58, z: POND_Z + 0.43 },
      { tier: 0, species: 'puffer', name: '🐡 蜜桃河豚', coins: 15, col: '#f472b6', stripe: '#fef3c7', scale: 0.92, pull: 0.85, x: POND_B_X - 0.30, z: POND_B_Z + 0.46 },
      { tier: 1, species: 'koi', name: '⭐ 琉璃錦鯉', coins: 18, col: '#faf5eb', stripe: '#e63e2a', scale: 1.02, pull: 0.98, x: POND_X - 1.36, z: POND_Z - 1.03 },
      { tier: 1, species: 'angel', name: '💠 藍紋神仙魚', coins: 22, col: '#0284c7', stripe: '#facc15', scale: 0.98, pull: 1.08, x: POND_B_X - 0.54, z: POND_B_Z - 0.44 },
      { tier: 2, species: 'tuna', name: '🐟 黃金鮪魚', coins: 30, col: '#1d4ed8', stripe: '#facc15', scale: 1.20, pull: 1.28, x: POND_X + 1.72, z: POND_Z - 0.17 },
      { tier: 3, species: 'treasure', name: '🧰 沉船秘寶魚', coins: 50, col: '#7e22ce', stripe: '#dfa946', scale: 1.26, pull: 1.52, x: POND_B_X + 0.10, z: POND_B_Z - 0.30 },
    ]
    const fishEyeGeo = new THREE.SphereGeometry(0.028, 10, 8)
    const fishShGeo = new THREE.SphereGeometry(0.010, 6, 6)
    const fishSmallFinGeo = h.makePennantGeo(0.11, 0.085, false)
    function makeRoundedTailGeo(len, halfW) {
      const sh = new THREE.Shape()
      sh.moveTo(0, 0)
      sh.quadraticCurveTo(-len * 0.55, halfW, -len, halfW * 0.72)
      sh.quadraticCurveTo(-len * 1.15, 0, -len, -halfW * 0.72)
      sh.quadraticCurveTo(-len * 0.55, -halfW, 0, 0)
      const g = h.makePaperCutGeo(sh, 0.018, 0.004)
      g.rotateY(-Math.PI * 0.5)
      return g
    }
    function makeForkedTailGeo(len, halfW, notch) {
      const sh = new THREE.Shape()
      sh.moveTo(0, 0)
      sh.quadraticCurveTo(-len * 0.42, halfW * 0.9, -len, halfW)
      sh.lineTo(-len * (1.0 - notch), 0)
      sh.lineTo(-len, -halfW)
      sh.quadraticCurveTo(-len * 0.42, -halfW * 0.9, 0, 0)
      const g = h.makePaperCutGeo(sh, 0.018, 0.004)
      g.rotateY(-Math.PI * 0.5)
      return g
    }
    const pondFishTimeUniform = { value: 0 }
    const POND_FISH_GLB_MAP = {
      clown: { assetId: 'fish-clownfish', headAxis: 'z', len: 0.58 },
      puffer: { assetId: 'fish-puffer', headAxis: 'z', len: 0.56 },
      koi: { assetId: 'fish-koi', headAxis: 'z', len: 0.78 },
      angel: { assetId: 'fish-angelfish', headAxis: 'z', len: 0.62 },
      tuna: { assetId: 'fish-golden-tuna', headAxis: 'z', len: 0.86 },
      treasure: { assetId: 'fish-treasure-dragon', headAxis: 'x', len: 0.90 },
    }
    const pondFishGlbPending = new Map()
    let pondGltfLoaderPromise = null
    function getPondGltfLoader() {
      if (pondGltfLoaderPromise) return pondGltfLoaderPromise
      pondGltfLoaderPromise = import('/api/arcade/assets/jsm/loaders/GLTFLoader.js')
        .then((mod) => {
          const GLTFLoader = mod.GLTFLoader || mod.default
          return GLTFLoader ? new GLTFLoader() : null
        })
        .catch(() => null)
      return pondGltfLoaderPromise
    }
    function loadPondFishGlb(spKey) {
      const meta = POND_FISH_GLB_MAP[spKey]
      if (!meta || typeof fetch !== 'function' || typeof window === 'undefined') return Promise.resolve(null)
      if (!window.__LT_FISH_GLB_CACHE__) window.__LT_FISH_GLB_CACHE__ = {}
      const gCache = window.__LT_FISH_GLB_CACHE__
      if (gCache[meta.assetId]) return Promise.resolve(gCache[meta.assetId])
      if (pondFishGlbPending.has(meta.assetId)) return pondFishGlbPending.get(meta.assetId)
      const p = (async () => {
        try {
          const loader = await getPondGltfLoader()
          if (!loader || typeof loader.parse !== 'function') return null
          let buf = null
          if (typeof caches !== 'undefined') {
            try {
              const cache = await caches.open('lt-aquarium-assets-v3')
              const hit = await cache.match('/api/arcade/assets/aquarium/' + meta.assetId)
              if (hit) buf = await hit.arrayBuffer()
            } catch {}
          }
          if (!buf) {
            const res = await fetch('/api/arcade/assets/aquarium/' + meta.assetId)
            if (!res.ok) return null
            if (typeof caches !== 'undefined') {
              try {
                const cache = await caches.open('lt-aquarium-assets-v3')
                await cache.put('/api/arcade/assets/aquarium/' + meta.assetId, res.clone())
              } catch {}
            }
            buf = await res.arrayBuffer()
          }
          const gltf = await new Promise((resolve, reject) => {
            loader.parse(buf, '/api/arcade/assets/aquarium/', resolve, reject)
          })
          const root = gltf && (gltf.scene || (gltf.scenes && gltf.scenes[0]))
          if (!root) return null
          // 與水族館共用同一個正規化快取（魚頭朝 +X，全長 1.0）
          const holder = new THREE.Group()
          holder.add(root)
          if (meta.headAxis === 'z') root.rotation.y = Math.PI * 0.5
          holder.updateMatrixWorld(true)
          const box = new THREE.Box3().setFromObject(holder)
          const size = new THREE.Vector3()
          const center = new THREE.Vector3()
          box.getSize(size)
          box.getCenter(center)
          const normLen = Math.max(0.001, size.x)
          const normScale = 1.0 / normLen
          root.position.sub(center)
          const norm = new THREE.Group()
          norm.add(holder)
          norm.scale.setScalar(normScale)
          norm.updateMatrixWorld(true)
          const invMat = new THREE.Matrix4()
          const wp = new THREE.Vector3()
          norm.traverse((obj) => {
            if (!obj.isMesh || !obj.geometry || !obj.geometry.attributes || !obj.geometry.attributes.position) return
            const pos = obj.geometry.attributes.position
            const uArr = new Float32Array(pos.count)
            invMat.copy(obj.matrixWorld)
            for (let i = 0; i < pos.count; i++) {
              wp.fromBufferAttribute(pos, i).applyMatrix4(invMat)
              uArr[i] = Math.max(0, Math.min(1, 0.5 - wp.x))
            }
            obj.geometry.setAttribute('aFishU', new THREE.BufferAttribute(uArr, 1))
            obj.geometry.userData.shared = true
          })
          const entry = { root: norm, assetId: meta.assetId, headAxis: meta.headAxis, rawLen: normLen, hasFishU: true }
          gCache[meta.assetId] = entry
          return entry
        } catch {
          return null
        }
      })()
      pondFishGlbPending.set(meta.assetId, p)
      return p
    }

    function buildFishSpeciesModel(spec) {
      const sp = spec && spec.species ? spec.species : 'clown'
      const grp = new THREE.Group()
      const fy = h.makeYard()
      const tailPivot = new THREE.Group()
      const finLPivot = new THREE.Group()
      const finRPivot = new THREE.Group()
      let eyeX = 0.078, eyeY = 0.036, eyeZ = 0.135
      let finMat = h.paperMat(spec.stripe || '#fef08a')

      if (sp === 'puffer') {
        fy.sphere([0, 0.01, 0], 0.165, '#f472b6', [1.04, 0.98, 1.08], null, 0.16)
        fy.sphere([0, -0.028, 0.02], 0.155, '#fef3c7', [0.98, 0.88, 1.00], null, 0.12)
        const spikeDirs = [
          [0, 1, 0.25], [0, 1, -0.35], [-0.72, 0.72, 0.2], [0.72, 0.72, 0.2],
          [-0.78, 0.62, -0.45], [0.78, 0.62, -0.45], [-0.98, 0.10, -0.15], [0.98, 0.10, -0.15],
          [-0.78, -0.58, 0.1], [0.78, -0.58, 0.1], [0, -0.95, 0.15], [0, -0.88, -0.45],
          [-0.55, 0.25, -0.82], [0.55, 0.25, -0.82],
        ]
        for (let i = 0; i < spikeDirs.length; i++) {
          const d = spikeDirs[i]
          const l = Math.hypot(d[0], d[1], d[2]) || 1
          const nx = d[0] / l, ny = d[1] / l, nz = d[2] / l
          fy.sphere([nx * 0.165, ny * 0.155, nz * 0.168], 0.026, i % 2 ? '#fef3c7' : '#fbcfe8', [1.0, 1.0, 1.0], null, 0.08)
        }
        const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.008, 6, 12), h.clayMat('#fb7185'))
        mouth.position.set(0, -0.005, 0.172)
        grp.add(mouth)
        for (const sx of [-1, 1]) {
          const chk = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), cuteCheekMat)
          chk.scale.set(0.55, 0.75, 1.05)
          chk.position.set(sx * 0.132, 0.002, 0.095)
          grp.add(chk)
        }
        tailPivot.position.set(0, 0, -0.17)
        const tMesh = new THREE.Mesh(makeRoundedTailGeo(0.11, 0.085), h.paperMat('#fef3c7'))
        tailPivot.add(tMesh)
        finLPivot.position.set(-0.155, -0.01, 0.02)
        finRPivot.position.set(0.155, -0.01, 0.02)
        eyeX = 0.112; eyeY = 0.056; eyeZ = 0.115
        finMat = h.paperMat('#fde68a')
      } else if (sp === 'koi') {
        fy.sphere([0, 0, 0], 0.138, '#faf5eb', [0.68, 0.74, 1.88], null, 0.14)
        fy.sphere([0, 0.072, 0.12], 0.078, '#e63e2a', [0.95, 0.65, 1.05], null, 0.10)
        fy.sphere([0.026, 0.068, -0.03], 0.082, '#e63e2a', [0.85, 0.62, 1.25], null, 0.10)
        fy.sphere([-0.032, 0.058, -0.13], 0.058, '#f59e0b', [0.82, 0.62, 1.15], null, 0.08)
        fy.sphere([-0.036, 0.048, 0.02], 0.042, '#23262f', [0.65, 0.65, 0.95], null, 0.06)
        fy.sphere([0.038, 0.042, -0.10], 0.034, '#23262f', [0.65, 0.65, 0.90], null, 0.06)
        for (const sx of [-1, 1]) {
          fy.rod([sx * 0.038, -0.018, 0.22], [sx * 0.078, -0.036, 0.275], 0.008, '#f59e0b')
        }
        const dorsal = new THREE.Mesh(h.makePennantGeo(0.24, 0.12, false), h.paperMat('#f8fafc'))
        dorsal.rotation.y = Math.PI * 0.5
        dorsal.position.set(0, 0.115, -0.04)
        grp.add(dorsal)
        tailPivot.position.set(0, 0, -0.24)
        const tMesh = new THREE.Mesh(makeForkedTailGeo(0.24, 0.155, 0.42), h.paperMat('#faf5eb'))
        const tTip = new THREE.Mesh(makeForkedTailGeo(0.11, 0.115, 0.35), h.paperMat('#e63e2a'))
        tTip.position.set(0, 0, -0.12)
        tailPivot.add(tMesh, tTip)
        finLPivot.position.set(-0.088, -0.035, 0.06)
        finRPivot.position.set(0.088, -0.035, 0.06)
        eyeX = 0.072; eyeY = 0.032; eyeZ = 0.165
        finMat = h.paperMat('#fef3c7')
      } else if (sp === 'angel') {
        fy.sphere([0, 0, 0], 0.145, '#0ea5e9', [0.46, 1.38, 1.24], null, 0.14)
        for (const [sz, sCol] of [[0.075, '#facc15'], [-0.015, '#2563eb'], [-0.095, '#facc15']]) {
          fy.bevelBox([0, 0.0, sz], [0.142, 0.28, 0.042], sCol, 0.016, [0.16, 0, 0], 0.08)
        }
        const dorSh = new THREE.Shape()
        dorSh.moveTo(0.08, 0)
        dorSh.quadraticCurveTo(-0.06, 0.16, -0.22, 0.26)
        dorSh.lineTo(-0.14, 0)
        dorSh.closePath()
        const dorGeo = h.makePaperCutGeo(dorSh, 0.018, 0.004)
        dorGeo.rotateY(-Math.PI * 0.5)
        const dorMesh = new THREE.Mesh(dorGeo, h.paperMat('#facc15'))
        dorMesh.position.set(0, 0.13, -0.02)
        const venMesh = new THREE.Mesh(dorGeo, h.paperMat('#facc15'))
        venMesh.rotation.x = Math.PI
        venMesh.position.set(0, -0.13, -0.01)
        grp.add(dorMesh, venMesh)
        tailPivot.position.set(0, 0, -0.17)
        const tMesh = new THREE.Mesh(makeForkedTailGeo(0.14, 0.115, 0.12), h.paperMat('#facc15'))
        tailPivot.add(tMesh)
        finLPivot.position.set(-0.066, -0.02, 0.04)
        finRPivot.position.set(0.066, -0.02, 0.04)
        eyeX = 0.056; eyeY = 0.055; eyeZ = 0.115
        finMat = h.paperMat('#38bdf8')
      } else if (sp === 'tuna') {
        fy.sphere([0, 0, 0], 0.135, '#1d4ed8', [0.72, 0.84, 2.02], null, 0.12)
        fy.sphere([0, -0.018, 0.01], 0.128, '#fef08a', [0.68, 0.72, 1.88], null, 0.10)
        fy.bevelBox([0, 0.012, 0], [0.205, 0.040, 0.36], '#facc15', 0.016, null, 0.08)
        for (const fz of [-0.18, -0.225, -0.265]) {
          fy.bevelBox([0, 0.095, fz], [0.022, 0.045, 0.032], '#facc15', 0.006, [-0.35, 0, 0], 0.06)
          fy.bevelBox([0, -0.088, fz], [0.022, 0.042, 0.030], '#facc15', 0.006, [0.35, 0, 0], 0.06)
        }
        const tDorSh = new THREE.Shape()
        tDorSh.moveTo(0.06, 0)
        tDorSh.quadraticCurveTo(-0.04, 0.12, -0.15, 0.16)
        tDorSh.lineTo(-0.06, 0)
        tDorSh.closePath()
        const tDorGeo = h.makePaperCutGeo(tDorSh, 0.020, 0.004)
        tDorGeo.rotateY(-Math.PI * 0.5)
        const dFin = new THREE.Mesh(tDorGeo, h.paperMat('#facc15'))
        dFin.position.set(0, 0.095, -0.02)
        const vFin = new THREE.Mesh(tDorGeo, h.paperMat('#facc15'))
        vFin.rotation.x = Math.PI
        vFin.scale.setScalar(0.75)
        vFin.position.set(0, -0.088, -0.06)
        grp.add(dFin, vFin)
        tailPivot.position.set(0, 0, -0.27)
        const tMesh = new THREE.Mesh(makeForkedTailGeo(0.16, 0.175, 0.62), h.paperMat('#facc15'))
        tailPivot.add(tMesh)
        finLPivot.position.set(-0.092, -0.015, 0.08)
        finRPivot.position.set(0.092, -0.015, 0.08)
        eyeX = 0.072; eyeY = 0.028; eyeZ = 0.185
        finMat = h.paperMat('#facc15')
      } else if (sp === 'treasure') {
        fy.sphere([0, 0, 0], 0.148, '#7e22ce', [0.86, 1.08, 1.48], null, 0.16)
        fy.bevelBox([0, 0.005, 0.06], [0.265, 0.25, 0.042], '#dfa946', 0.014, null, 0.10)
        fy.bevelBox([0, 0.005, -0.07], [0.245, 0.23, 0.042], '#dfa946', 0.014, null, 0.10)
        fy.cyl([0, 0.148, 0.0], 0.062, 0.048, 0.065, 6, '#dfa946', null, 0.08)
        const gemMat = h.clayMat('#38bdf8', { emissive: '#38bdf8', emissiveIntensity: 1.4, roughness: 0.20, key: 'fish_gem' })
        for (const sx of [-1, 1]) {
          const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.042, 0), gemMat)
          gem.position.set(sx * 0.128, 0.012, -0.005)
          grp.add(gem)
        }
        const stalkCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, 0.12, 0.10),
          new THREE.Vector3(0, 0.23, 0.18),
          new THREE.Vector3(0, 0.19, 0.29),
        ])
        const stalk = new THREE.Mesh(new THREE.TubeGeometry(stalkCurve, 10, 0.012, 6, false), ctx.brassMat)
        const lampOrb = new THREE.Mesh(
          new THREE.SphereGeometry(0.046, 10, 8),
          h.clayMat('#fde047', { emissive: '#fde047', emissiveIntensity: 1.65, roughness: 0.18, key: 'fish_lantern' })
        )
        lampOrb.position.set(0, 0.16, 0.29)
        grp.add(stalk, lampOrb)
        tailPivot.position.set(0, 0, -0.21)
        const tMesh = new THREE.Mesh(makeRoundedTailGeo(0.18, 0.145), h.paperMat('#dfa946'))
        const tInner = new THREE.Mesh(makeForkedTailGeo(0.15, 0.095, 0.30), h.paperMat('#9333ea'))
        tInner.position.set(0, 0, -0.01)
        tailPivot.add(tMesh, tInner)
        finLPivot.position.set(-0.122, -0.025, 0.03)
        finRPivot.position.set(0.122, -0.025, 0.03)
        eyeX = 0.092; eyeY = 0.052; eyeZ = 0.125
        finMat = h.paperMat('#dfa946')
      } else {
        // 小丑魚：鮮橘水滴胖身體＋3 條白底黑邊寬環帶＋圓扇尾鰭
        fy.sphere([0, 0, 0], 0.145, '#f26a21', [0.78, 0.96, 1.38], null, 0.14)
        for (const [bz, bw, sSc] of [[0.088, 0.050, 0.88], [-0.012, 0.056, 1.00], [-0.112, 0.042, 0.72]]) {
          fy.sphere([0, 0.0, bz], 0.138 * sSc, '#22242c', [0.82, 0.98, 0.42], null, 0.08)
          fy.sphere([0, 0.0, bz], 0.140 * sSc, '#faf3e6', [0.84, 1.00, 0.28], null, 0.08)
        }
        fy.sphere([0, 0.128, 0.02], 0.055, '#f26a21', [0.42, 0.85, 1.25], null, 0.10)
        fy.sphere([0, 0.122, -0.075], 0.052, '#f26a21', [0.42, 0.82, 1.15], null, 0.10)
        tailPivot.position.set(0, 0, -0.19)
        const tMesh = new THREE.Mesh(makeRoundedTailGeo(0.15, 0.125), h.paperMat('#f26a21'))
        const tBand = new THREE.Mesh(makeRoundedTailGeo(0.11, 0.095), h.paperMat('#faf3e6'))
        tailPivot.add(tMesh, tBand)
        finLPivot.position.set(-0.105, -0.022, 0.04)
        finRPivot.position.set(0.105, -0.022, 0.04)
        eyeX = 0.078; eyeY = 0.036; eyeZ = 0.138
        finMat = h.paperMat('#f26a21')
      }

      const bodyMat = sp === 'treasure'
        ? h.clayMat('#ffffff', { vertexColors: true, emissive: '#a855f7', emissiveIntensity: 0.28, key: 'fish_rare_v2' })
        : ctx.vertexClayMat
      const bodyMesh = new THREE.Mesh(fy.finish(), bodyMat)
      grp.add(bodyMesh)

      for (const sx of [-1, 1]) {
        const eye = new THREE.Mesh(fishEyeGeo, cuteEyeMat)
        eye.position.set(sx * eyeX, eyeY, eyeZ)
        const sh = new THREE.Mesh(fishShGeo, cuteShineMat)
        sh.position.set(sx * (eyeX + 0.012), eyeY + 0.010, eyeZ + 0.020)
        grp.add(eye, sh)
      }

      const finL = new THREE.Mesh(fishSmallFinGeo, finMat)
      finL.position.set(-0.048, 0, -0.02)
      finL.rotation.y = Math.PI * 0.25
      finLPivot.add(finL)
      const finR = new THREE.Mesh(fishSmallFinGeo, finMat)
      finR.position.set(0.048, 0, -0.02)
      finR.rotation.y = Math.PI * 0.75
      finRPivot.add(finR)

      grp.add(tailPivot, finLPivot, finRPivot)
      const glbMeta = POND_FISH_GLB_MAP[sp]
      if (glbMeta) {
        const fallbackChildren = grp.children.slice()
        const phaseOff = Math.random() * 6.28
        loadPondFishGlb(sp).then((entry) => {
          if (!entry || !entry.root) return
          try {
            const holder = new THREE.Group()
            const clone = entry.root.clone(true)
            // 共用快取魚頭朝 +X；主島池塘魚朝 +Z -> 旋轉 -90°
            clone.rotation.y = -Math.PI * 0.5
            clone.scale.setScalar(glbMeta.len)
            clone.traverse((obj) => {
              if (!obj.isMesh) return
              obj.castShadow = false
              obj.receiveShadow = false
              const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
              const nextMats = mats.map((srcMat) => {
                if (!srcMat || !srcMat.isMeshStandardMaterial) return srcMat
                const mt = srcMat.clone()
                mt.roughness = Math.max(0.22, Math.min(0.65, mt.roughness || 0.36))
                mt.metalness = Math.min(0.32, mt.metalness || 0.08)
                if (sp === 'treasure') {
                  mt.emissive = new THREE.Color('#a855f7')
                  mt.emissiveIntensity = 0.24
                }
                mt.onBeforeCompile = (shader) => {
                  shader.uniforms.uPondFishTime = pondFishTimeUniform
                  shader.uniforms.uPondFishPhase = { value: phaseOff }
                  shader.uniforms.uPondFwdZ = { value: glbMeta.headAxis === 'z' ? 1.0 : 0.0 }
                  const pondFinMask =
                    sp === 'clown'
                      ? new THREE.Vector4(0.195 * 1.9, 0.275 * 1.9, 0.245 * 1.9, 0.345 * 1.9)
                      : sp === 'puffer'
                        ? new THREE.Vector4(0.365 * 1.9, 0.42 * 1.9, 0.395 * 1.9, 0.46 * 1.9)
                        : sp === 'koi'
                          ? new THREE.Vector4(0.125 * 1.9, 0.26 * 1.9, 0.18 * 1.9, 0.285 * 1.9)
                          : sp === 'angel'
                            ? new THREE.Vector4(0.078 * 1.58, 0.128 * 1.58, 0.295 * 1.58, 0.46 * 1.58)
                            : sp === 'tuna'
                              ? new THREE.Vector4(0.092 * 1.9, 0.148 * 1.9, 0.145 * 1.9, 0.225 * 1.9)
                              : new THREE.Vector4(0.115 * 1.9, 0.195 * 1.9, 0.155 * 1.9, 0.265 * 1.9)
                  const pondSwayAmp = sp === 'puffer' ? 0.068 : sp === 'clown' ? 0.088 : 0.115
                  const pondFinAmp = sp === 'puffer' ? 0.018 : sp === 'clown' ? 0.028 : 0.036
                  shader.uniforms.uPondFinMask = { value: pondFinMask }
                  shader.uniforms.uPondSwayAmp = { value: pondSwayAmp }
                  shader.uniforms.uPondFinAmp = { value: pondFinAmp }
                  shader.vertexShader =
                    'uniform float uPondFishTime, uPondFishPhase, uPondFwdZ, uPondSwayAmp, uPondFinAmp;\nuniform vec4 uPondFinMask;\n' +
                    shader.vertexShader
                  shader.vertexShader = shader.vertexShader.replace(
                    '#include <begin_vertex>',
                    [
                      '#include <begin_vertex>',
                      'float pfFwd = uPondFwdZ > 0.5 ? position.z : position.x;',
                      'float pfLat = uPondFwdZ > 0.5 ? position.x : position.z;',
                      'float pfU = clamp(0.5 - pfFwd * 0.52, 0.0, 1.0);',
                      'float pfEnv = pow(clamp((pfU - 0.24) / 0.76, 0.0, 1.0), 1.65);',
                      'float pfSway = sin(uPondFishTime * 6.2 + uPondFishPhase - pfU * 3.6) * uPondSwayAmp * pfEnv;',
                      'float pfGill = smoothstep(0.16, 0.22, pfU) * smoothstep(0.32, 0.24, pfU) * smoothstep(0.20, 0.05, abs(position.y));',
                      'float pfGillPulse = sin(uPondFishTime * 3.8 + uPondFishPhase) * 0.0055 * pfGill;',
                      'float pfPec = smoothstep(uPondFinMask.x, uPondFinMask.y, abs(pfLat)) * smoothstep(0.14, 0.26, pfU) * smoothstep(0.60, 0.34, pfU);',
                      'float pfPecFl = sin(uPondFishTime * 5.75 + uPondFishPhase + abs(pfLat) * 6.0) * uPondFinAmp * pfPec;',
                      'float pfPecLift = cos(uPondFishTime * 5.75 + uPondFishPhase + abs(pfLat) * 6.0) * (uPondFinAmp * 0.58) * pfPec;',
                      'float pfFinY = smoothstep(uPondFinMask.z, uPondFinMask.w, abs(position.y)) * smoothstep(0.20, 0.42, pfU);',
                      'float pfRipple = sin(uPondFishTime * 3.9 + uPondFishPhase - pfU * 6.8 - abs(position.y) * 4.2) * (uPondFinAmp * 0.72) * pfFinY;',
                      'if (uPondFwdZ > 0.5) {',
                      '  transformed.x += pfSway + pfRipple + pfGillPulse * sign(pfLat);',
                      '  transformed.z += pfPecFl * 0.82;',
                      '} else {',
                      '  transformed.z += pfSway + pfRipple + pfGillPulse * sign(pfLat);',
                      '  transformed.x += pfPecFl * 0.82;',
                      '}',
                      'transformed.y += pfPecLift * sign(pfLat) * 0.55;',
                    ].join('\n'),
                  )
                }
                mt.customProgramCacheKey = () => 'pond_fish_glb_sway_v1_' + sp
                mt.needsUpdate = true
                return mt
              })
              obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0]
            })
            holder.add(clone)
            for (let ci = 0; ci < fallbackChildren.length; ci++) {
              fallbackChildren[ci].visible = false
            }
            grp.add(holder)
          } catch {}
        })
      }
      return { group: grp, tailPivot, finLPivot, finRPivot }
    }
    const fishFeedSpot = { active: false, x: 0, z: 0, timer: 0, rippleT: 0 }
    function attractFishToFeed(fx, fz, dur) {
      fishFeedSpot.active = true
      fishFeedSpot.x = fx
      fishFeedSpot.z = fz
      fishFeedSpot.timer = dur || 5.5
      fishFeedSpot.rippleT = 0.05
      for (let i = 0; i < pondFishList.length; i++) {
        const f = pondFishList[i]
        if (!f.controlled) {
          const a = (i / Math.max(1, pondFishList.length)) * Math.PI * 2
          f.tx = fx + Math.cos(a) * 0.34
          f.tz = fz + Math.sin(a) * 0.34
        }
      }
    }
    const pondFishList = []
    function makeUnderwaterFish(spec, idx) {
      const model = buildFishSpeciesModel(spec)
      model.group.scale.setScalar(spec.scale)
      model.group.position.set(spec.x, 0.57, spec.z)
      pondGroup.add(model.group)
      const spSpot = SWIM_SPOTS[idx % SWIM_SPOTS.length]
      return {
        id: 'fish_' + idx,
        tier: spec.tier,
        species: spec.species,
        name: spec.name,
        coins: spec.coins,
        col: spec.col,
        stripe: spec.stripe,
        scale: spec.scale,
        pull: spec.pull,
        group: model.group,
        tailPivot: model.tailPivot,
        finLPivot: model.finLPivot,
        finRPivot: model.finRPivot,
        x: spec.x,
        y: 0.57,
        z: spec.z,
        rot: Math.random() * 6.28,
        tx: spSpot[0],
        tz: spSpot[1],
        speed: 0.36 + Math.random() * 0.16,
        controlled: false,
      }
    }
    for (let i = 0; i < POND_FISH_SPECS.length; i++) {
      pondFishList.push(makeUnderwaterFish(POND_FISH_SPECS[i], i))
    }
    const turtInit = padRestPos(2)
    const turtState = {
      mode: 'bask',
      padIdx: 2,
      targetPadIdx: -1,
      timer: 9.0,
      tx: 5.75,
      tz: 5.75,
      x: turtInit.x,
      z: turtInit.z,
      y: 0.78,
      rot: -0.9,
      exitRot: -0.9,
      sx: 0,
      sz: 0,
      sy: 0.78,
      transT: 0,
      gaitPhase: 0,
      splashed: false,
      wakeTimer: 0,
    }

    function pickFreePad(excludeIdx) {
      const free = []
      for (let i = 0; i < lilyPads.length; i++) {
        if (i !== excludeIdx && frogState.padIdx !== i && turtState.padIdx !== i) free.push(i)
      }
      return free.length > 0 ? free[Math.floor(Math.random() * free.length)] : 0
    }
    function pickNearestFreePad(x, z, excludeIdx) {
      let best = -1
      let bestD = Infinity
      for (let i = 0; i < lilyPads.length; i++) {
        if (i === excludeIdx || frogState.padIdx === i || turtState.padIdx === i) continue
        const d = Math.hypot(lilyPads[i].x - x, lilyPads[i].z - z)
        if (d < bestD) { bestD = d; best = i }
      }
      return best >= 0 ? best : pickFreePad(excludeIdx)
    }
    function startJumpToWater(st) {
      const sp = SWIM_SPOTS[Math.floor(Math.random() * SWIM_SPOTS.length)]
      st.sx = st.x; st.sz = st.z; st.sy = st.y
      st.tx = sp[0]; st.tz = sp[1]
      st.mode = 'jump_water'
      st.jumpT = 0
      st.padIdx = -1
    }
    function startJumpToPad(st, otherIdx) {
      const pIdx = pickFreePad(otherIdx)
      st.sx = st.x; st.sz = st.z; st.sy = st.y
      st.tx = lilyPads[pIdx].x; st.tz = lilyPads[pIdx].z
      st.padIdx = pIdx
      st.mode = 'jump_pad'
      st.jumpT = 0
    }
    function startTurtleCrawlOff() {
      const lp = lilyPads[Math.max(0, turtState.padIdx)]
      const cx = lp ? lp.x : turtState.x
      const cz = lp ? lp.z : turtState.z
      let bestX = cx, bestZ = cz + 0.54, bestScore = Infinity
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2
        const ex = cx + Math.cos(a) * 0.54
        const ez = cz + Math.sin(a) * 0.54
        const pd = ctx.pondSignedDist ? ctx.pondSignedDist(ex, ez) : -1
        let score = pd
        for (const pbx of [POND_X - 0.82, POND_X + 0.82]) {
          for (let j = 0; j < postZList.length; j++) {
            if (Math.hypot(ex - pbx, ez - postZList[j]) < 0.45) score += 2.0
          }
        }
        if (score < bestScore) { bestScore = score; bestX = ex; bestZ = ez }
      }
      turtState.sx = turtState.x
      turtState.sz = turtState.z
      turtState.sy = turtState.y
      turtState.tx = bestX
      turtState.tz = bestZ
      turtState.exitRot = Math.atan2(bestX - turtState.sx, bestZ - turtState.sz)
      turtState.mode = 'crawl_off_pad'
      turtState.transT = 0
      turtState.splashed = false
    }
    function startTurtleSwimToPad() {
      const pIdx = pickNearestFreePad(turtState.x, turtState.z, frogState.padIdx)
      turtState.targetPadIdx = pIdx
      turtState.mode = 'swim_to_pad'
    }
    function triggerFrogAct() {
      if (frogState.mode === 'pad') startJumpToWater(frogState)
      else if (frogState.mode === 'swim') startJumpToPad(frogState, turtState.padIdx)
      if (pondSim) pondSim.disturb(frogState.x, frogState.z, 0.42, 0.75)
    }
    function triggerTurtleAct() {
      if (turtState.mode === 'bask') startTurtleCrawlOff()
      else if (turtState.mode === 'swim') startTurtleSwimToPad()
      if (pondSim) pondSim.disturb(turtState.x, turtState.z, 0.34, 0.38)
    }

    if (ctx.scene) ctx.scene.add(pondGroup)

    function sampleWave(x, z) {
      return pondSim ? pondSim.sample(x, z) : { h: 0, dx: 0, dz: 0 }
    }
    function emitRipple(x, z, colorHex) {
      const rx = x !== undefined ? x : bobberGroup.position.x
      const rz = z !== undefined ? z : bobberGroup.position.z
      if (pondSim) pondSim.disturb(rx, rz, 0.42, 0.72)
      for (let i = 0; i < pondRipples.length; i++) {
        const rp = pondRipples[i]
        if (!rp.mesh.visible || rp.age > 0.7) {
          rp.mesh.position.set(rx, 0.77, rz)
          if (colorHex) rp.mat.color.set(colorHex)
          rp.age = 0
          rp.mesh.visible = true
          break
        }
      }
    }
    function onPulse(x, z) {
      emitRipple(x, z, '#fde047')
    }

    let frogBeat = -1
    function stepFrog(t, dt) {
      const st = frogState
      const tick = Math.floor(t * CLAY_FPS), th = tick / CLAY_FPS, beat = tick !== frogBeat
      frogBeat = tick
      if (st.mode === 'pad') {
        const p = lilyPads[Math.max(0, st.padIdx)]
        if (p) {
          p.targetSink = Math.min(p.targetSink, -0.055)
          st.x = p.x; st.z = p.z
          st.y = p.group.position.y + 0.02
        }
        st.timer -= dt
        if (st.timer <= 0) startJumpToWater(st)
        frogGroup.position.set(st.x, st.y, st.z)
        frogGroup.rotation.y = st.rot + Math.sin(th * 1.4) * 0.12
        poseFrog(0, 0, 0, beat)
        // 只有鳴囊鼓起，身體不伸縮
        frogThroat.scale.setScalar(1 + Math.max(0, Math.sin(th * 3.4)) * 0.22)
      } else if (st.mode === 'jump_water' || st.mode === 'jump_pad') {
        st.jumpT = Math.min(1, st.jumpT + dt / 0.55)
        const u = st.jumpT
        st.x = st.sx + (st.tx - st.sx) * u
        st.z = st.sz + (st.tz - st.sz) * u
        st.y = st.sy + (0.76 - st.sy) * u + Math.sin(u * Math.PI) * 0.90
        st.rot = Math.atan2(st.tx - st.sx, st.tz - st.sz)
        frogGroup.position.set(st.x, st.y, st.z)
        frogGroup.rotation.y = st.rot
        // 蹬出去時後腿伸直，落下前收回坐姿
        if (u < 0.72) poseFrog(1.75, 0.65, -0.32, beat)
        else poseFrog(0.2, -0.25, 0.16, beat)
        frogThroat.scale.setScalar(1)
        if (u >= 1) {
          if (st.mode === 'jump_water') {
            st.mode = 'swim'
            st.timer = 6 + Math.random() * 4
            const sp = SWIM_SPOTS[Math.floor(Math.random() * SWIM_SPOTS.length)]
            st.tx = sp[0]; st.tz = sp[1]
            if (pondSim) pondSim.disturb(st.x, st.z, 0.40, 0.78)
          } else {
            st.mode = 'pad'
            st.timer = 5 + Math.random() * 3
            if (pondSim) pondSim.disturb(st.x, st.z, 0.32, 0.45)
          }
        }
      } else {
        st.timer -= dt
        st.wakeTimer -= dt
        if (Math.hypot(st.tx - st.x, st.tz - st.z) < 0.35) {
          const sp = SWIM_SPOTS[Math.floor(Math.random() * SWIM_SPOTS.length)]
          st.tx = sp[0]; st.tz = sp[1]
        }
        const sub = computeSwimSubTarget(st.x, st.z, st.tx, st.tz)
        const dx = sub.x - st.x, dz = sub.z - st.z
        const wantRot = Math.atan2(dx, dz)
        const turn = lerpAngle(st.rot, wantRot, 3.2 * dt)
        st.rot = turn.rot
        const kickPhase = t * 7.2
        const pulseSpeed = 0.95 * (0.45 + 0.75 * Math.max(0, Math.sin(kickPhase)))
        const nextPos = clampPondSwimPos(
          st.x + Math.sin(st.rot) * pulseSpeed * dt,
          st.z + Math.cos(st.rot) * pulseSpeed * dt,
          -1
        )
        st.x = nextPos.x; st.z = nextPos.z
        const w = sampleWave(st.x, st.z)
        st.y = 0.69 + w.h * 0.08
        frogGroup.position.set(st.x, st.y, st.z)
        frogGroup.rotation.y = st.rot
        poseFrog(1.05 + Math.sin(th * 7.2) * 0.62, 0.30 - Math.sin(th * 7.2) * 0.40, 0, beat)
        frogThroat.scale.setScalar(1)
        if (pondSim && st.wakeTimer <= 0) {
          st.wakeTimer = 0.32
          pondSim.disturb(st.x, st.z, 0.26, 0.28)
        }
        if (st.timer <= 0) startJumpToPad(st, turtState.padIdx)
      }
    }

    function stepTurtle(t, dt) {
      const st = turtState
      const th = Math.floor(t * CLAY_FPS) / CLAY_FPS
      if (st.mode === 'bask') {
        const pIdx = Math.max(0, st.padIdx)
        const p = lilyPads[pIdx]
        const rp = padRestPos(pIdx)
        if (p) {
          p.targetSink = Math.min(p.targetSink, -0.055)
          st.x = rp.x; st.z = rp.z
          st.y = p.group.position.y + 0.022
          turtleRig.rotation.x = p.group.rotation.x
          turtleRig.rotation.z = p.group.rotation.z
        }
        st.timer -= dt
        turtleGroup.position.set(st.x, st.y, st.z)
        turtleGroup.rotation.y = st.rot
        turtleHeadPivot.rotation.y = Math.sin(th * 0.82) * 0.30
        turtleHeadPivot.rotation.x = -0.06 + Math.sin(th * 0.5) * 0.04
        turtleTailPivot.rotation.y = Math.sin(th * 0.9) * 0.08
        poseTurtleLimb(tFL, 0, 0, 0.20, 0)
        poseTurtleLimb(tFR, 0, 0, 0.20, 0)
        poseTurtleLimb(tBL, 0, 0, -0.22, 0)
        poseTurtleLimb(tBR, 0, 0, -0.22, 0)
        if (st.timer <= 0) startTurtleCrawlOff()
      } else if (st.mode === 'crawl_off_pad') {
        st.transT = Math.min(1, st.transT + dt / 1.65)
        const u = st.transT
        const moveU = _sstep(0.28, 1.0, u)
        const p = lilyPads[Math.max(0, st.padIdx)]
        const padY = p ? (p.group.position.y + 0.022) : st.sy
        if (p) p.targetSink = Math.min(p.targetSink, -0.068 * (1.0 - moveU * 0.75))
        const turn = lerpAngle(st.rot, st.exitRot, 2.2 * dt)
        st.rot = turn.rot
        st.x = st.sx + (st.tx - st.sx) * moveU
        st.z = st.sz + (st.tz - st.sz) * moveU
        const w = sampleWave(st.x, st.z)
        const swimY = 0.688 + w.h * 0.08
        st.y = padY + (swimY - padY) * moveU
        st.gaitPhase += dt * 4.4
        const ph = holdPhase(st.gaitPhase)
        poseTurtleLimb(tFL, ph, 0.36, 0.08, 0.16)
        poseTurtleLimb(tBR, ph + 0.35, 0.36, -0.08, 0.16)
        poseTurtleLimb(tFR, ph + Math.PI, 0.36, 0.08, 0.16)
        poseTurtleLimb(tBL, ph + Math.PI + 0.35, 0.36, -0.08, 0.16)
        turtleGroup.position.set(st.x, st.y, st.z)
        turtleGroup.rotation.y = st.rot + Math.sin(ph) * 0.04
        turtleRig.rotation.x = Math.sin(moveU * Math.PI) * 0.24
        turtleRig.rotation.z = Math.cos(ph) * 0.04
        turtleHeadPivot.rotation.y = 0
        turtleHeadPivot.rotation.x = 0.06 * moveU
        turtleTailPivot.rotation.y = Math.sin(ph) * 0.18
        if (moveU >= 0.58 && !st.splashed) {
          st.splashed = true
          if (pondSim) pondSim.disturb(st.x, st.z, 0.34, 0.40)
        }
        if (u >= 1) {
          st.mode = 'swim'
          st.padIdx = -1
          st.timer = 10 + Math.random() * 5
          const sp = SWIM_SPOTS[Math.floor(Math.random() * SWIM_SPOTS.length)]
          st.tx = sp[0]; st.tz = sp[1]
        }
      } else if (st.mode === 'climb_onto_pad') {
        st.transT = Math.min(1, st.transT + dt / 1.75)
        const u = st.transT
        const ease = u * u * (3 - 2 * u)
        const pIdx = Math.max(0, st.padIdx)
        const p = lilyPads[pIdx]
        const padY = p ? (p.group.position.y + 0.022) : 0.78
        if (p) p.targetSink = Math.min(p.targetSink, -0.078 * Math.sin(u * Math.PI * 0.75) - 0.055 * u)
        const turn = lerpAngle(st.rot, Math.atan2(st.tx - st.sx, st.tz - st.sz), 2.4 * dt)
        st.rot = turn.rot
        st.x = st.sx + (st.tx - st.sx) * ease
        st.z = st.sz + (st.tz - st.sz) * ease
        st.y = st.sy + (padY - st.sy) * ease
        st.gaitPhase += dt * 4.5
        const ph = holdPhase(st.gaitPhase)
        poseTurtleLimb(tFL, ph, 0.48, 0.10, 0.24)
        poseTurtleLimb(tBR, ph + 0.35, 0.48, -0.10, 0.24)
        poseTurtleLimb(tFR, ph + Math.PI, 0.48, 0.10, 0.24)
        poseTurtleLimb(tBL, ph + Math.PI + 0.35, 0.48, -0.10, 0.24)
        turtleGroup.position.set(st.x, st.y, st.z)
        turtleGroup.rotation.y = st.rot + Math.sin(ph) * 0.045
        turtleRig.rotation.x = -Math.sin(u * Math.PI) * 0.24
        turtleRig.rotation.z = Math.cos(ph) * 0.045
        turtleHeadPivot.rotation.y = 0
        turtleHeadPivot.rotation.x = -0.10 * Math.sin(u * Math.PI)
        turtleTailPivot.rotation.y = Math.sin(ph) * 0.20
        if (u >= 1) {
          st.mode = 'bask'
          st.timer = 8 + Math.random() * 4
          if (pondSim) pondSim.disturb(st.sx, st.sz, 0.28, 0.24)
        }
      } else {
        st.wakeTimer -= dt
        let goalX = st.tx, goalZ = st.tz
        let skipPad = -1
        if (st.mode === 'swim_to_pad') {
          if (frogState.padIdx === st.targetPadIdx || st.targetPadIdx < 0) {
            st.targetPadIdx = pickNearestFreePad(st.x, st.z, frogState.padIdx)
          }
          const tp = lilyPads[st.targetPadIdx]
          if (tp) {
            goalX = tp.x; goalZ = tp.z
            skipPad = st.targetPadIdx
            const dPad = Math.hypot(tp.x - st.x, tp.z - st.z)
            if (dPad <= 0.52) {
              const rp = padRestPos(st.targetPadIdx)
              st.padIdx = st.targetPadIdx
              st.sx = st.x; st.sz = st.z; st.sy = st.y
              st.tx = rp.x; st.tz = rp.z
              st.mode = 'climb_onto_pad'
              st.transT = 0
              if (pondSim) pondSim.disturb(st.x, st.z, 0.26, 0.22)
              return
            }
          }
        } else {
          st.timer -= dt
          if (Math.hypot(st.tx - st.x, st.tz - st.z) < 0.32) {
            const sp = SWIM_SPOTS[Math.floor(Math.random() * SWIM_SPOTS.length)]
            st.tx = sp[0]; st.tz = sp[1]
            goalX = st.tx; goalZ = st.tz
          }
          if (st.timer <= 0) startTurtleSwimToPad()
        }
        const sub = computeSwimSubTarget(st.x, st.z, goalX, goalZ)
        const dx = sub.x - st.x, dz = sub.z - st.z
        const wantRot = Math.atan2(dx, dz)
        const turn = lerpAngle(st.rot, wantRot, 1.35 * dt)
        st.rot = turn.rot
        const turnFactor = Math.max(0.35, Math.cos(turn.diff))
        st.gaitPhase += dt * 3.3
        const ph = holdPhase(st.gaitPhase)
        poseTurtleLimb(tFL, ph, 0.46, 0.06, 0.18)
        poseTurtleLimb(tBR, ph + 0.35, 0.46, -0.06, 0.18)
        poseTurtleLimb(tFR, ph + Math.PI, 0.46, 0.06, 0.18)
        poseTurtleLimb(tBL, ph + Math.PI + 0.35, 0.46, -0.06, 0.18)
        const surge = 0.68 + 0.32 * Math.abs(Math.cos(st.gaitPhase))
        const spd = 0.27 * surge * turnFactor
        const nextPos = clampPondSwimPos(
          st.x + Math.sin(st.rot) * spd * dt,
          st.z + Math.cos(st.rot) * spd * dt,
          skipPad
        )
        st.x = nextPos.x; st.z = nextPos.z
        const w = sampleWave(st.x, st.z)
        st.y = 0.688 + w.h * 0.08
        turtleGroup.position.set(st.x, st.y, st.z)
        turtleGroup.rotation.y = st.rot + Math.sin(ph) * 0.048
        turtleRig.rotation.x = w.dz * 0.22 - 0.03
        turtleRig.rotation.z = Math.cos(ph) * 0.042 - w.dx * 0.22
        turtleHeadPivot.rotation.y = _clampUnit(turn.diff * 0.35, -0.32, 0.32)
        turtleHeadPivot.rotation.x = -0.04 + Math.sin(ph * 0.5) * 0.03
        turtleTailPivot.rotation.y = Math.sin(ph) * 0.22
        if (pondSim && st.wakeTimer <= 0) {
          st.wakeTimer = 0.55
          pondSim.disturb(st.x, st.z, 0.24, 0.20)
        }
      }
    }

    function animate(t, dt) {
      if (pondSim) pondSim.step(dt)
      for (let i = 0; i < lilyPads.length; i++) lilyPads[i].targetSink = 0
      stepFrog(t, dt)
      stepTurtle(t, dt)
      if (fishFeedSpot.active) {
        fishFeedSpot.timer -= dt
        fishFeedSpot.rippleT -= dt
        if (fishFeedSpot.rippleT <= 0 && pondSim) {
          fishFeedSpot.rippleT = 0.28
          pondSim.disturb(
            fishFeedSpot.x + (Math.random() - 0.5) * 0.32,
            fishFeedSpot.z + (Math.random() - 0.5) * 0.32,
            0.22,
            0.24
          )
        }
        if (fishFeedSpot.timer <= 0) fishFeedSpot.active = false
      }
      pondFishTimeUniform.value = t
      for (let i = 0; i < pondFishList.length; i++) {
        const f = pondFishList[i]
        if (!f.controlled) {
          let goalX = f.tx, goalZ = f.tz, burstW = Math.sin(t * 0.95 + i * 2.1), spdMult = burstW > 0.1 ? (0.45 + 0.85 * (burstW - 0.1)) : 0.22, wagFreq = 9.5, targetY = 0.56 + Math.sin(t * 1.4 + i * 1.3) * 0.032
          if (pondSim && f.y > 0.61) {
            f.wakeCd = (f.wakeCd || 0) - dt
            if (f.wakeCd <= 0) {
              f.wakeCd = 0.36 + Math.random() * 0.25
              pondSim.disturb(f.x, f.z, 0.24, 0.18)
            }
          }
          if (fishFeedSpot.active) {
            const fa = t * 2.4 + i * 1.26
            goalX = fishFeedSpot.x + Math.cos(fa) * 0.34
            goalZ = fishFeedSpot.z + Math.sin(fa) * 0.34
            spdMult = 2.35
            wagFreq = 20.0
            targetY = 0.67 + Math.sin(t * 5.0 + i) * 0.02
          } else if (Math.hypot(f.tx - f.x, f.tz - f.z) < 0.38) {
            const sp = SWIM_SPOTS[Math.floor(Math.random() * SWIM_SPOTS.length)]
            f.tx = sp[0] + (Math.random() - 0.5) * 0.45
            f.tz = sp[1] + (Math.random() - 0.5) * 0.45
            goalX = f.tx; goalZ = f.tz
          }
          const sub = computeSwimSubTarget(f.x, f.z, goalX, goalZ)
          const wantRot = Math.atan2(sub.x - f.x, sub.z - f.z)
          const turn = lerpAngle(f.rot, wantRot, (fishFeedSpot.active ? 4.4 : 2.2) * dt)
          f.rot = turn.rot
          const nextF = clampPondSwimPos(
            f.x + Math.sin(f.rot) * f.speed * spdMult * dt,
            f.z + Math.cos(f.rot) * f.speed * spdMult * dt,
            -1
          )
          f.x = nextF.x; f.z = nextF.z
          f.y += (targetY - f.y) * Math.min(1, dt * 4.5)
          f.group.position.set(f.x, f.y, f.z)
          f.group.rotation.y = f.rot
          f.tailPivot.rotation.y = Math.sin(t * wagFreq + i * 1.7) * (fishFeedSpot.active ? 0.52 : 0.42)
          if (f.finLPivot && f.finRPivot) {
            const fl = Math.sin(t * (wagFreq * 0.72) + i) * 0.28
            f.finLPivot.rotation.y = fl
            f.finRPivot.rotation.y = -fl
          }
        }
      }
      for (let i = 0; i < lilyPads.length; i++) {
        const lp = lilyPads[i]
        lp.sink += (lp.targetSink - lp.sink) * Math.min(1, dt * 8)
        const w = sampleWave(lp.x, lp.z)
        lp.group.position.y = 0.77 + w.h * 0.09 + lp.sink
        lp.group.rotation.z = -w.dx * 0.35
        lp.group.rotation.x = w.dz * 0.35
      }
      for (let i = 0; i < pondRipples.length; i++) {
        const rp = pondRipples[i]
        if (!rp.mesh.visible) continue
        rp.age += dt
        const sc = 0.8 + rp.age * 2.6
        rp.mesh.scale.set(sc, sc, 1)
        rp.mat.opacity = Math.max(0, 0.85 - rp.age * 1.1)
        if (rp.age >= 0.85) rp.mesh.visible = false
      }
    }

    return {
      pondGroup,
      pondWater,
      pierGroup,
      bobberGroup,
      pondRipples,
      pondSim,
      sampleWave,
      lilyPads,
      frogGroup,
      turtleGroup,
      fishingSpotGroup,
      restingRodGroup,
      pondFishList,
      buildFishSpeciesModel,
      clampPondSwimPos,
      attractFishToFeed,
      triggerFrogAct,
      triggerTurtleAct,
      pondCenter: { x: POND_X, z: POND_Z, r: POND_R },
      dockTip: { x: dockTipX, y: 0.78, z: dockTipZ },
      clickTarget: pierGroup,
      hoverGroup: pierGroup,
      emitRipple,
      onPulse,
      animate,
    }
  }

  // ── 8B. 幸運飼料攤（位於福委珍奶烘焙坊前方，可購買飼料餵雞＆餵魚）──
  function buildFeedStand(ctx) {
    const THREE = ctx.THREE
    const h = makeLandmarkHelpers(ctx)
    const fx = ctx.FEED_STAND_X !== undefined ? ctx.FEED_STAND_X : -3.85
    const fz = ctx.FEED_STAND_Z !== undefined ? ctx.FEED_STAND_Z : 8.85
    const fy = ctx.heightAt ? ctx.heightAt(fx, fz) : 0.88

    const group = new THREE.Group()
    group.position.set(fx, fy, fz)
    group.rotation.y = 0.24

    const cy = h.makeYard()
    cy.bevelBox([0, 0.48, 0], [1.12, 0.10, 0.72], '#6e4930', 0.03, null, 0.24)
    cy.bevelBox([0, 0.16, 0], [0.96, 0.06, 0.56], '#5c3e2a', 0.02, null, 0.22)
    for (const sx of [-0.46, 0.46]) {
      for (const sz of [-0.26, 0.26]) {
        cy.cyl([sx, 0.24, sz], 0.042, 0.048, 0.48, 8, '#4d3221', null, 0.24)
        cy.cyl([sx, 0.90, sz], 0.032, 0.036, 0.88, 8, '#5c3e2a', null, 0.22)
      }
    }
    cy.rod([0.56, 0.50, -0.18], [0.76, 0.54, -0.18], 0.026, '#5c3e2a')
    cy.rod([0.56, 0.50, 0.18], [0.76, 0.54, 0.18], 0.026, '#5c3e2a')
    const cartMesh = new THREE.Mesh(cy.finish(), ctx.vertexClayMat)
    cartMesh.castShadow = true
    cartMesh.receiveShadow = true
    group.add(cartMesh)

    for (const wz of [-0.39, 0.39]) {
      const wheel = new THREE.Group()
      wheel.position.set(-0.32, 0.24, wz)
      wheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.20, 0.028, 7, 16), ctx.walnutMat))
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.055, 8), ctx.brassMat)
      hub.rotation.x = Math.PI * 0.5
      wheel.add(hub)
      for (let sp = 0; sp < 4; sp++) {
        const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.38, 6), ctx.walnutMat)
        spoke.rotation.z = (sp / 4) * Math.PI
        wheel.add(spoke)
      }
      group.add(wheel)
    }

    const sacksPivot = new THREE.Group()
    sacksPivot.position.set(0, 0.53, 0)
    const sy = h.makeYard()
    sy.sphere([-0.26, 0.17, 0.02], 0.19, '#c8a878', [0.95, 1.02, 0.92], null, 0.24)
    sy.cyl([-0.26, 0.31, 0.02], 0.088, 0.11, 0.06, 10, '#7c5333', null, 0.16)
    sy.sphere([-0.26, 0.34, 0.02], 0.078, '#f5c542', [1.1, 0.55, 1.1], null, 0.12)
    sy.sphere([0.08, 0.15, -0.02], 0.17, '#b5915f', [1.0, 0.94, 0.94], null, 0.24)
    sy.cyl([0.08, 0.27, -0.02], 0.082, 0.10, 0.05, 10, '#7c5333', null, 0.16)
    sy.sphere([0.08, 0.30, -0.02], 0.072, '#eab308', [1.15, 0.55, 1.1], null, 0.12)
    sy.cyl([0.36, 0.14, 0.06], 0.11, 0.12, 0.26, 12, '#c66844', null, 0.20)
    sy.sphere([0.36, 0.26, 0.06], 0.095, '#d97736', [1.0, 0.45, 1.0], null, 0.12)
    const sacksMesh = new THREE.Mesh(sy.finish(), ctx.vertexClayMat)
    sacksMesh.castShadow = true
    sacksPivot.add(sacksMesh)
    const scoop = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.018, 0.20, 8), ctx.brassMat)
    scoop.position.set(0.36, 0.31, 0.08)
    scoop.rotation.set(0.32, 0, -0.35)
    sacksPivot.add(scoop)
    group.add(sacksPivot)

    for (let i = 0; i < 5; i++) {
      const strip = new THREE.Mesh(
        h.roundBox(0.24, 0.07, 0.86, 0.018),
        h.paperMat(i % 2 ? '#e8dcc6' : '#c66844')
      )
      strip.position.set(-0.48 + i * 0.24, 1.36, 0.02)
      strip.rotation.x = 0.20
      strip.castShadow = true
      group.add(strip)
      const val = new THREE.Mesh(
        h.makeScallopedGeo(0.24, 0.12, 0.022, 2),
        h.paperMat(i % 2 ? '#e8dcc6' : '#d98a3a')
      )
      val.position.set(-0.48 + i * 0.24, 1.24, 0.44)
      group.add(val)
    }

    const signPivot = new THREE.Group()
    signPivot.position.set(0, 1.18, 0.45)
    const signCord = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.010, 0.14, 6), ctx.darkIronMat)
    signCord.position.y = -0.07
    const signDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.032, 16), h.paperMat('#f0dfb2'))
    signDisc.rotation.x = Math.PI * 0.5
    signDisc.position.y = -0.22
    const signGrain = new THREE.Mesh(h.makeStarGeo(0.075, 0.036, 5), h.paperMat('#eab308'))
    signGrain.position.set(0, -0.22, 0.022)
    signPivot.add(signCord, signDisc, signGrain)
    group.add(signPivot)

    group.traverse((ch) => { if (ch.isMesh) ch.userData.isFeedStand = true })
    if (ctx.scene) ctx.scene.add(group)

    let bounceT = 0
    return {
      group,
      sacksPivot,
      signPivot,
      bounce() { bounceT = 0.55 },
      animate(t, dt) {
        signPivot.rotation.z = Math.sin(t * 2.1) * 0.07
        if (bounceT > 0) {
          bounceT = Math.max(0, bounceT - dt)
          const u = 1 - bounceT / 0.55
          const sc = 1.0 + Math.sin(u * Math.PI) * 0.16
          sacksPivot.scale.set(1.0 + Math.sin(u * Math.PI) * 0.10, sc, 1.0 + Math.sin(u * Math.PI) * 0.10)
        } else {
          sacksPivot.scale.set(1, 1, 1)
        }
      },
    }
  }

  // ── 9. 可解鎖建設物件註冊表（與商店 UI 共用 UPGRADE_REGISTRY）──
  registerUpgrade({
    id: 'beach',
    icon: '🏖️',
    name: '陽光沙灘組',
    desc: '陽傘與躺椅點綴池畔',
    cost: 20,
    build(ctx) {
      const THREE = ctx.THREE
      const h = makeLandmarkHelpers(ctx)
      const g = new THREE.Group()
      const spots = [
        [(ctx.POND_X !== undefined ? ctx.POND_X : 3.65) - 3.45, (ctx.POND_Z !== undefined ? ctx.POND_Z : 9.20), '#b8323e', -0.60, 0.20],
        [(ctx.POND_B_X !== undefined ? ctx.POND_B_X : 7.47) + 2.26, (ctx.POND_B_Z !== undefined ? ctx.POND_B_Z : 7.67) - 0.27, '#2a5a8c', 0.56, 0.22],
        [(ctx.POND_X !== undefined ? ctx.POND_X : 3.65) - 3.15, (ctx.POND_Z !== undefined ? ctx.POND_Z : 9.20) + 2.40, '#dba444', -0.56, 0.15],
      ]
      const creamPaper = h.paperMat('#e8dec8')
      const woodMat = ctx.walnutMat
      spots.forEach(([bx, bz, col, dx, dz], idx) => {
        const by = ctx.heightAt ? ctx.heightAt(bx, bz) : 0.85
        const parasol = new THREE.Group()
        parasol.position.set(bx, by, bz)
        parasol.rotation.set(0.06, idx * 0.6, (idx - 1) * 0.08)

        const baseDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.20, 0.08, 10), ctx.brassMat)
        baseDisc.position.y = 0.04
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.052, 1.82, 8), woodMat)
        pole.position.y = 0.91
        pole.castShadow = true

        // 尖頂弧面條紋遮陽傘罩（10 片交錯色＋奶油白拼接，立體錐面不再扁平）
        const canopyGroup = new THREE.Group()
        canopyGroup.position.y = 1.62
        const colorMat = ctx.clayMat(col, { roughness: 0.78 })
        const creamMat = ctx.clayMat('#e8dec8', { roughness: 0.82 })
        const gores = 10
        const goreAngle = (Math.PI * 2) / gores
        for (let s = 0; s < gores; s++) {
          const slice = new THREE.Mesh(
            new THREE.ConeGeometry(0.86, 0.54, 3, 1, false, s * goreAngle, goreAngle + 0.02),
            s % 2 === 0 ? colorMat : creamMat
          )
          slice.position.y = 0.25
          slice.castShadow = true
          canopyGroup.add(slice)
          // 傘緣扇貝紙藝垂邊
          const aMid = (s + 0.5) * goreAngle
          const tab = new THREE.Mesh(h.makeScallopedGeo(0.46, 0.14, 0.024, 2), s % 2 === 0 ? creamPaper : h.paperMat(col))
          tab.position.set(Math.sin(aMid) * 0.79, -0.04, Math.cos(aMid) * 0.79)
          tab.rotation.y = aMid
          canopyGroup.add(tab)
        }
        const finial = new THREE.Mesh(
          h.lathe([[0.01, 0], [0.08, 0.02], [0.04, 0.08], [0.06, 0.14], [0.01, 0.20]], 10),
          ctx.brassMat
        )
        finial.position.y = 0.50
        canopyGroup.add(finial)
        parasol.add(baseDisc, pole, canopyGroup)

        const ch = new THREE.Mesh(h.roundBox(0.54, 0.14, 1.08, 0.05), ctx.creamClayMat)
        ch.position.set(bx + dx, by + 0.12, bz + dz)
        ch.rotation.y = 0.4
        const towel = new THREE.Mesh(h.roundBox(0.42, 0.04, 0.66, 0.01), h.paperMat(col))
        towel.position.set(bx + dx, by + 0.20, bz + dz)
        towel.rotation.y = 0.4
        g.add(parasol, ch, towel)
      })
      // 衝浪板點綴（位於 8 字池塘鵝卵石圈外側）
      const sbx = 8.05, sbz = 7.35, sby = ctx.heightAt ? ctx.heightAt(sbx, sbz) : 0.84
      const surf = new THREE.Mesh(h.roundBox(0.32, 1.15, 0.07, 0.12), h.paperMat('#38bdf8'))
      surf.position.set(sbx, sby + 0.52, sbz)
      surf.rotation.set(0.18, -0.35, 0.12)
      g.add(surf)
      return { group: g, extra: { surf } }
    },
    animate() {},
  })

  registerUpgrade({
    id: 'lights',
    icon: '✨',
    name: '環島夜景串燈',
    desc: '復古鍛鐵暖燈環繞石板道',
    cost: 25,
    build(ctx) {
      const THREE = ctx.THREE
      const h = makeLandmarkHelpers(ctx)
      const g = new THREE.Group()
      const lampsList = []
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.3
        const lx = Math.cos(a) * 5.1
        const lz = Math.sin(a) * 5.1
        const ly = ctx.heightAt ? ctx.heightAt(lx, lz) : 0.92
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 1.6, 8), ctx.darkIronMat)
        post.position.set(lx, ly + 0.8, lz)
        const bulbMat = h.regGlow(
          h.paperMat('#f6d786', { backlit: true, emissive: '#ffaa33', emissiveIntensity: 0.85 }),
          3.2,
          0.45,
          2.1
        )
        const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), bulbMat)
        bulb.position.set(lx, ly + 1.68, lz)
        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.14, 8), ctx.darkIronMat)
        cap.position.set(lx, ly + 1.84, lz)
        g.add(post, bulb, cap)
        lampsList.push({ post, bulb, cap, phase: i * 1.1 })
      }
      return { group: g, extra: { lampsList } }
    },
    animate(ref, t) {
      if (!ref || !ref.lampsList) return
      for (let i = 0; i < ref.lampsList.length; i++) {
        const l = ref.lampsList[i]
        const s = 1.0 + Math.sin(t * 3.0 + l.phase) * 0.03
        l.bulb.scale.set(s, s, s)
      }
    },
  })

  registerUpgrade({
    id: 'ferris',
    icon: '🎡',
    name: '黃銅摩天輪',
    desc: '東側高地旋轉地標',
    cost: 30,
    build(ctx) {
      const THREE = ctx.THREE
      const h = makeLandmarkHelpers(ctx)
      const g = new THREE.Group()
      g.position.set(9.9, ctx.heightAt ? ctx.heightAt(9.9, -1.8) : 0.9, -1.8)
      const ferrisWheel = new THREE.Group()
      ferrisWheel.position.y = 2.8
      ferrisWheel.add(new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.11, 8, 28), ctx.brassMat))
      const ferrisCabins = []
      ;['#d94638', '#facc15', '#38bdf8', '#a855f7', '#4ade80', '#fb923c'].forEach((cc, i) => {
        const a = (i / 6) * Math.PI * 2
        const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 3.8, 6), ctx.brassMat)
        sp.rotation.z = a
        ferrisWheel.add(sp)
        const cab = new THREE.Mesh(
          h.roundBox(0.42, 0.42, 0.42, 0.08),
          h.regGlow(ctx.clayMat(cc, { emissive: cc, emissiveIntensity: 0.45 }), 1.8, 0.35, 1.1)
        )
        cab.position.set(Math.cos(a) * 1.9, Math.sin(a) * 1.9, 0)
        ferrisWheel.add(cab)
        ferrisCabins.push(cab)
      })
      const fwL = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, 3.3, 8), ctx.navyClayMat)
      fwL.position.set(-0.55, 1.4, 0.4)
      fwL.rotation.z = -0.24
      const fwR = fwL.clone()
      fwR.position.x = 0.55
      fwR.rotation.z = 0.24
      const booth = new THREE.Mesh(h.roundBox(0.68, 0.62, 0.56, 0.06), h.paperMat('#e8dec8'))
      booth.position.set(0, 0.31, 0.85)
      const boothTop = new THREE.Mesh(h.makeScallopedGeo(0.76, 0.20, 0.04, 4), h.paperMat('#b8323e'))
      boothTop.position.set(0, 0.64, 1.12)
      g.add(ferrisWheel, fwL, fwR, booth, boothTop)
      return { group: g, extra: { ferrisWheel, ferrisCabins } }
    },
    animate(ref, t) {
      if (!ref || !ref.ferrisWheel) return
      ref.ferrisWheel.rotation.z = t * 0.35
      if (ref.ferrisCabins) {
        for (let i = 0; i < ref.ferrisCabins.length; i++) {
          ref.ferrisCabins[i].rotation.z = -ref.ferrisWheel.rotation.z
        }
      }
    },
  })

  registerUpgrade({
    id: 'beam',
    icon: '🗼',
    name: '鐘樓黃金光束',
    desc: '旋轉燈束照亮浮島',
    cost: 35,
    build(ctx, refs) {
      const rankRef = refs && refs.landmarkAnimRefs && refs.landmarkAnimRefs.rank
      const bp = (rankRef && rankRef.beamPivot) || (refs && refs.landmarkAnimRefs && refs.landmarkAnimRefs.beamPivot)
      if (bp) bp.visible = Boolean(ctx.save && ctx.save.upgrades && ctx.save.upgrades.beam)
      return { group: bp || new ctx.THREE.Group(), external: true, extra: { beamPivot: bp, beamMat: rankRef && rankRef.beamMat } }
    },
    animate(ref, t, dt, env) {
      const bp = ref && ref.beamPivot
      if (!bp || !bp.visible) return
      bp.rotation.y = t * 0.75
      if (ref.beamMat && env && env.daylightMask !== undefined) {
        ref.beamMat.opacity = 0.04 + (1.0 - env.daylightMask) * 0.16
      }
    },
  })

  registerUpgrade({
    id: 'yacht',
    icon: '⛵',
    name: '巡航模型艇',
    desc: '環繞浮島航行',
    cost: 40,
    build(ctx) {
      const THREE = ctx.THREE
      const h = makeLandmarkHelpers(ctx)
      const g = new THREE.Group()
      const yHull = new THREE.Mesh(h.roundBox(1.2, 0.52, 2.5, 0.14), ctx.creamClayMat)
      yHull.position.set(0, 0.25, 0)
      const yCab = new THREE.Mesh(h.roundBox(0.88, 0.46, 1.25, 0.10), ctx.navyClayMat)
      yCab.position.set(0, 0.68, -0.2)
      const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 2.1, 8), ctx.brassMat)
      mast.position.set(0, 1.55, 0.15)
      const sailShape = new THREE.Shape()
      sailShape.moveTo(0, 0)
      sailShape.lineTo(0, 1.55)
      sailShape.lineTo(0.95, 0.15)
      sailShape.closePath()
      const sail = new THREE.Mesh(h.makePaperCutGeo(sailShape, 0.024, 0.004), h.paperMat('#ebe2d0'))
      sail.position.set(0.02, 0.96, 0.16)
      sail.rotation.y = Math.PI * 0.5
      const pennant = new THREE.Mesh(h.makePennantGeo(0.32, 0.14, false), h.paperMat('#c9343b'))
      pennant.position.set(0, 2.54, 0.15)
      pennant.rotation.y = -Math.PI * 0.5
      g.add(yHull, yCab, mast, sail, pennant)
      return { group: g, extra: { yachtGroup: g } }
    },
    animate(ref, t) {
      const yg = ref && ref.group
      if (!yg) return
      yg.position.set(Math.cos(-t * 0.14 + 2.2) * 18.2, -0.8 + Math.sin(t * 2.0) * 0.15, Math.sin(-t * 0.14 + 2.2) * 18.2)
      yg.rotation.y = t * 0.14 - 2.2
      yg.rotation.z = Math.sin(t * 1.8) * 0.05
    },
  })

  registerUpgrade({
    id: 'fountain',
    icon: '🎆',
    name: '黃金許願噴泉',
    desc: '噴泉升起旋轉金星',
    cost: 50,
    build(ctx, refs) {
      const THREE = ctx.THREE
      const h = makeLandmarkHelpers(ctx)
      const g = new THREE.Group()
      g.position.set(0, ctx.heightAt ? ctx.heightAt(0, 0) : 0.96, 0)
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2
        const sp = new THREE.Mesh(h.makeStarGeo(0.18, 0.075, 4), ctx.brassMat)
        sp.position.set(Math.cos(a) * 1.95, 1.35, Math.sin(a) * 1.95)
        g.add(sp)
      }
      if (refs && refs.goldenStarGroup) {
        refs.goldenStarGroup.visible = Boolean(ctx.save && ctx.save.upgrades && ctx.save.upgrades.fountain)
      }
      return { group: g, extra: { fountainPlusGroup: g, goldenStarGroup: refs && refs.goldenStarGroup } }
    },
    animate(ref, t) {
      if (ref && ref.group) {
        ref.group.rotation.y = -t * 0.55
        ref.group.position.y = (ref.baseY !== undefined ? ref.baseY : ref.group.position.y)
        if (ref.goldenStarGroup && !ref.goldenStarGroup.visible) ref.goldenStarGroup.visible = true
      }
    },
  })

  function buildIslandUpgrades(ctx, refs) {
    const upgradeGroups = {}
    const upgradeRefs = {}
    let ferrisWheel = null
    let ferrisCabins = []
    let beamPivot = null
    let yachtGroup = null
    let beachGroup = null
    let lampsList = []
    let fountainPlusGroup = null

    UPGRADE_REGISTRY.forEach((up) => {
      const res = up.build ? up.build(ctx, refs) : null
      if (!res || !res.group) return
      const g = res.group
      if (!res.external && ctx.scene && !g.parent) ctx.scene.add(g)
      g.visible = Boolean(ctx.save && ctx.save.upgrades && ctx.save.upgrades[up.id])
      upgradeGroups[up.id] = g
      const uRef = Object.assign({ group: g, baseY: g.position.y }, res.extra || {})
      upgradeRefs[up.id] = uRef
      if (up.id === 'ferris') {
        ferrisWheel = uRef.ferrisWheel || null
        ferrisCabins = uRef.ferrisCabins || []
      } else if (up.id === 'beam') {
        beamPivot = uRef.beamPivot || g
      } else if (up.id === 'yacht') {
        yachtGroup = g
      } else if (up.id === 'beach') {
        beachGroup = g
      } else if (up.id === 'lights') {
        lampsList = uRef.lampsList || []
      } else if (up.id === 'fountain') {
        fountainPlusGroup = g
      }
    })

    function animateUpgrades(t, dt, env) {
      for (let i = 0; i < UPGRADE_REGISTRY.length; i++) {
        const up = UPGRADE_REGISTRY[i]
        const uRef = upgradeRefs[up.id]
        if (!uRef || !uRef.group || !uRef.group.visible) continue
        if (up.animate) up.animate(uRef, t, dt, env)
      }
    }

    return {
      upgradeGroups,
      upgradeRefs,
      UPGRADE_REGISTRY,
      UPGRADE_DEFS,
      ferrisWheel,
      ferrisCabins,
      beamPivot,
      yachtGroup,
      beachGroup,
      lampsList,
      fountainPlusGroup,
      animateUpgrades,
    }
  }
`
