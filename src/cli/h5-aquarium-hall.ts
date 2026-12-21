// 巴洛克古典暖金宮殿・海神波塞頓海洋博物館大廳（純 Three.js 程序化幾何 + Canvas 大理石紋理 + GLSL）
// 第 1 層可走動 3D 展廳：
//   - 12 根科林斯凹槽大理石柱＋鍍金柱頭＋圓拱壁龕＋暖金藻井穹頂與中央天窗
//   - 中央海神波塞頓巨像（卡拉拉大理石＋鍍金三叉戟與浪紋披風）
//   - 從波塞頓「小腿中段至腳底」的 360° 環狀群組超大水族箱（曲面超白玻璃＋焦散＋氣泡幕＋群魚環游）
//   - 外圈 8 座巴洛克大理石展台＋真實 3D 迷你個人水族箱（點擊或走近即可進入第 2 層個人養殖畫面）
// 重要：全檔位於 String.raw 內，請勿出現未轉義反引號或錢號加大括號插值。

export const AQUARIUM_HALL_JS = String.raw`
  function createBaroqueAquariumHall(THREE, opts) {
    const createFishMesh = opts.createFishMesh
    const onOpenPersonalTank = opts.onOpenPersonalTank || (() => {})
    const onFeedGroupTank = opts.onFeedGroupTank || (() => {})
    const onToast = opts.toast || (() => {})
    const labelsHost = opts.labelsHost || null
    const domCanvas = opts.domCanvas || null

    const hallScene = new THREE.Scene()
    hallScene.background = new THREE.Color(0x2d241b)
    hallScene.fog = new THREE.FogExp2(0x3a2e22, 0.018)

    const hallCam = new THREE.PerspectiveCamera(48, 16 / 9, 0.12, 95)

    // ── 固定暖金宮殿燈光系統（不於執行期增減燈光）──
    const hemi = new THREE.HemisphereLight(0xfff1d6, 0x5c4631, 1.08)
    hallScene.add(hemi)
    const skylight = new THREE.DirectionalLight(0xffeec9, 2.35)
    skylight.position.set(3.5, 16.5, 5.2)
    hallScene.add(skylight)
    const warmFill = new THREE.DirectionalLight(0xffcb8a, 0.85)
    warmFill.position.set(-9.5, 7.0, -8.5)
    hallScene.add(warmFill)
    const aquaGlow = new THREE.PointLight(0x52c8f0, 2.8, 14.0, 1.4)
    aquaGlow.position.set(0, 1.85, 0)
    hallScene.add(aquaGlow)
    const crownGlow = new THREE.PointLight(0xffe2a8, 2.4, 22.0, 1.2)
    crownGlow.position.set(0, 9.5, 0)
    hallScene.add(crownGlow)

    // ── 程序化 Canvas 大理石／拼花紋理產生器（零外部貼圖）──
    function makeMarbleTex(baseHex, veinHex, accentHex, repeatX, repeatY) {
      const c = document.createElement('canvas')
      c.width = 256; c.height = 256
      const ctx = c.getContext('2d')
      ctx.fillStyle = baseHex
      ctx.fillRect(0, 0, 256, 256)
      for (let i = 0; i < 24; i++) {
        ctx.strokeStyle = i % 3 === 0 ? accentHex : veinHex
        ctx.globalAlpha = 0.08 + (i % 4) * 0.045
        ctx.lineWidth = 1.2 + (i % 3) * 1.4
        ctx.beginPath()
        let x = (i * 37) % 256, y = 0
        ctx.moveTo(x, y)
        for (let s = 1; s <= 10; s++) {
          x += Math.sin(s * 1.3 + i * 2.1) * 18 + 6
          y = (s / 10) * 256
          ctx.lineTo(x, y)
        }
        ctx.stroke()
      }
      ctx.globalAlpha = 1
      const tex = new THREE.CanvasTexture(c)
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping
      tex.repeat.set(repeatX || 1, repeatY || 1)
      tex.colorSpace = THREE.SRGBColorSpace
      return tex
    }

    function makeFloorTex() {
      const c = document.createElement('canvas')
      c.width = 512; c.height = 512
      const ctx = c.getContext('2d')
      ctx.fillStyle = '#eadec9'
      ctx.fillRect(0, 0, 512, 512)
      const cx = 256, cy = 256
      // 放射狀巴洛克大理石星芒拼花
      const rays = 16
      for (let i = 0; i < rays; i++) {
        const a0 = (i / rays) * Math.PI * 2
        const a1 = ((i + 1) / rays) * Math.PI * 2
        ctx.beginPath()
        ctx.moveTo(cx, cy)
        ctx.arc(cx, cy, 254, a0, a1)
        ctx.closePath()
        ctx.fillStyle = i % 2 === 0 ? '#efe3cf' : '#c7b08e'
        ctx.fill()
      }
      // 同心圓嵌金邊線
      const rings = [[248, '#b58d3d', 8], [198, '#5f4b38', 10], [190, '#c9a14a', 4], [142, '#eadec9', 6], [108, '#4a3a2c', 12], [100, '#cfa651', 4]]
      for (let i = 0; i < rings.length; i++) {
        ctx.beginPath()
        ctx.arc(cx, cy, rings[i][0], 0, Math.PI * 2)
        ctx.strokeStyle = rings[i][1]
        ctx.lineWidth = rings[i][2]
        ctx.stroke()
      }
      const tex = new THREE.CanvasTexture(c)
      tex.colorSpace = THREE.SRGBColorSpace
      return tex
    }

    const ivoryMarbleTex = makeMarbleTex('#f0e7d8', '#c6b8a2', '#b99d73', 2, 2)
    const darkMarbleTex = makeMarbleTex('#3e332a', '#685646', '#9a7d4a', 2, 1)
    const statueMarbleTex = makeMarbleTex('#f5f0e6', '#d8d0c2', '#cbbba2', 2, 2)
    const floorTex = makeFloorTex()

    const ivoryMat = new THREE.MeshStandardMaterial({ map: ivoryMarbleTex, color: 0xf7efe1, roughness: 0.34, metalness: 0.04 })
    const warmWallMat = new THREE.MeshStandardMaterial({ map: ivoryMarbleTex, color: 0xead8be, roughness: 0.48, metalness: 0.03 })
    const darkStoneMat = new THREE.MeshStandardMaterial({ map: darkMarbleTex, color: 0x4b3c2f, roughness: 0.28, metalness: 0.12 })
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xd4a94a, roughness: 0.24, metalness: 0.86 })
    const bronzeGoldMat = new THREE.MeshStandardMaterial({ color: 0xc89632, roughness: 0.22, metalness: 0.9, emissive: 0x5c3e0a, emissiveIntensity: 0.14 })
    const statueMat = new THREE.MeshStandardMaterial({ map: statueMarbleTex, color: 0xfaf6ee, roughness: 0.26, metalness: 0.06 })
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xfff3d1, emissive: 0xffc86b, emissiveIntensity: 1.45, roughness: 0.2 })

    // ── 1. 古典暖金宮殿圓廳建築（半徑 15.5m，高挑藻井穹頂）──
    const HALL_R = 15.2
    const floorMesh = new THREE.Mesh(
      new THREE.CircleGeometry(HALL_R + 0.5, 64),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.18, metalness: 0.12 })
    )
    floorMesh.rotation.x = -Math.PI * 0.5
    floorMesh.receiveShadow = true
    hallScene.add(floorMesh)

    // 圓廳外牆＋壁龕護牆板＋鍍金腰線
    const outerWall = new THREE.Mesh(
      new THREE.CylinderGeometry(HALL_R, HALL_R, 9.2, 48, 1, true),
      new THREE.MeshStandardMaterial({ map: ivoryMarbleTex, color: 0xe3cfaf, roughness: 0.56, side: THREE.BackSide })
    )
    outerWall.position.y = 4.6
    hallScene.add(outerWall)
    const dadoBand = new THREE.Mesh(
      new THREE.CylinderGeometry(HALL_R - 0.06, HALL_R - 0.06, 2.2, 48, 1, true),
      new THREE.MeshStandardMaterial({ map: darkMarbleTex, color: 0x614d3a, roughness: 0.38, side: THREE.BackSide })
    )
    dadoBand.position.y = 1.1
    hallScene.add(dadoBand)
    for (const ry of [2.22, 8.85, 9.25]) {
      const cornice = new THREE.Mesh(new THREE.TorusGeometry(HALL_R - 0.22, ry === 8.85 ? 0.22 : 0.12, 10, 64), ry === 9.25 ? goldMat : ivoryMat)
      cornice.rotation.x = Math.PI * 0.5
      cornice.position.y = ry
      hallScene.add(cornice)
    }

    // 12 根科林斯凹槽大理石柱＋鍍金柱頭＋壁燈
    const COL_COUNT = 12
    const COL_R = 12.6
    for (let i = 0; i < COL_COUNT; i++) {
      const a = (i / COL_COUNT) * Math.PI * 2 + Math.PI / 12
      const cx = Math.cos(a) * COL_R
      const cz = Math.sin(a) * COL_R
      const colGrp = new THREE.Group()
      colGrp.position.set(cx, 0, cz)
      colGrp.rotation.y = -a

      const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.72, 1.18), darkStoneMat)
      plinth.position.y = 0.36
      colGrp.add(plinth)
      const baseRing = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.54, 0.28, 16), goldMat)
      baseRing.position.y = 0.84
      colGrp.add(baseRing)
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.43, 6.9, 16), ivoryMat)
      shaft.position.y = 4.4
      colGrp.add(shaft)
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.38, 0.62, 14), goldMat)
      cap.position.y = 8.1
      colGrp.add(cap)
      const abacus = new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.22, 1.16), ivoryMat)
      abacus.position.y = 8.52
      colGrp.add(abacus)

      // 暖金巴洛克雙燈壁燭
      if (i % 2 === 0) {
        const sconce = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), lampMat)
        sconce.position.set(-0.56, 4.1, 0)
        colGrp.add(sconce)
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.08), goldMat)
        arm.position.set(-0.44, 3.92, 0)
        colGrp.add(arm)
      }
      hallScene.add(colGrp)
    }

    // 巴洛克暖金藻井穹頂＋中央採光天窗
    const domeGeo = new THREE.SphereGeometry(HALL_R, 36, 16, 0, Math.PI * 2, 0, Math.PI * 0.46)
    const domeMat = new THREE.MeshStandardMaterial({ color: 0xe8d4b2, roughness: 0.48, metalness: 0.08, side: THREE.BackSide })
    const dome = new THREE.Mesh(domeGeo, domeMat)
    dome.position.y = 9.0
    hallScene.add(dome)
    for (let i = 0; i < 6; i++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(HALL_R - 0.15, 0.14, 8, 36, Math.PI), goldMat)
      rib.position.y = 9.0
      rib.rotation.y = (i * Math.PI) / 6
      hallScene.add(rib)
    }
    const oculusRing = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.24, 12, 36), goldMat)
    oculusRing.rotation.x = Math.PI * 0.5
    oculusRing.position.y = 14.9
    hallScene.add(oculusRing)
    const oculusSky = new THREE.Mesh(
      new THREE.CircleGeometry(3.3, 32),
      new THREE.MeshBasicMaterial({ color: 0xfff8e6, side: THREE.DoubleSide })
    )
    oculusSky.rotation.x = Math.PI * 0.5
    oculusSky.position.y = 14.95
    hallScene.add(oculusSky)

    // 懸掛巴洛克鍍金環形大吊燈
    const chandelier = new THREE.Group()
    chandelier.position.y = 9.6
    const cRing = new THREE.Mesh(new THREE.TorusGeometry(4.6, 0.12, 10, 48), goldMat)
    cRing.rotation.x = Math.PI * 0.5
    chandelier.add(cRing)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), lampMat)
      bulb.position.set(Math.cos(a) * 4.6, -0.22, Math.sin(a) * 4.6)
      chandelier.add(bulb)
    }
    hallScene.add(chandelier)

    // ── 2. 中央環狀群組超大水族箱（包覆波塞頓小腿至腳底：y = 0.65..2.65）──
    const RING_R_OUT = 3.55
    const RING_R_IN = 1.68
    const TANK_Y_BOT = 0.68
    const TANK_Y_TOP = 2.68
    const TANK_H = TANK_Y_TOP - TANK_Y_BOT

    const poseidonCenterGroup = new THREE.Group()
    hallScene.add(poseidonCenterGroup)

    // 下層巴洛克深色大理石＋鍍金環形基座
    const baseStep1 = new THREE.Mesh(new THREE.CylinderGeometry(RING_R_OUT + 0.48, RING_R_OUT + 0.62, 0.24, 48), darkStoneMat)
    baseStep1.position.y = 0.12
    poseidonCenterGroup.add(baseStep1)
    const baseDrum = new THREE.Mesh(new THREE.CylinderGeometry(RING_R_OUT + 0.18, RING_R_OUT + 0.28, TANK_Y_BOT - 0.18, 48), darkStoneMat)
    baseDrum.position.y = 0.22 + (TANK_Y_BOT - 0.18) * 0.5
    poseidonCenterGroup.add(baseDrum)
    const trimBot = new THREE.Mesh(new THREE.TorusGeometry(RING_R_OUT + 0.08, 0.09, 10, 64), goldMat)
    trimBot.rotation.x = Math.PI * 0.5
    trimBot.position.y = TANK_Y_BOT
    poseidonCenterGroup.add(trimBot)
    const trimTop = new THREE.Mesh(new THREE.TorusGeometry(RING_R_OUT + 0.05, 0.085, 10, 64), goldMat)
    trimTop.rotation.x = Math.PI * 0.5
    trimTop.position.y = TANK_Y_TOP
    poseidonCenterGroup.add(trimTop)

    // 8 條巴洛克鍍金細框立柱（襯托超大曲面玻璃氣勢）
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, TANK_H, 8), goldMat)
      rib.position.set(Math.cos(a) * (RING_R_OUT + 0.02), TANK_Y_BOT + TANK_H * 0.5, Math.sin(a) * (RING_R_OUT + 0.02))
      poseidonCenterGroup.add(rib)
    }

    // 環狀魚缸水底砂床＋焦散 Shader
    const ringBedMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: 'varying vec3 vW; void main(){ vec4 wp = modelMatrix * vec4(position,1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }',
      fragmentShader: [
        'uniform float uTime; varying vec3 vW;',
        'float caust(vec2 p, float t){',
        '  float a = sin(p.x * 2.8 + t * 1.1) * cos(p.y * 2.6 - t * 0.9);',
        '  float b = sin((p.x * 2.1 - p.y * 2.4) + t * 0.85) * cos((p.x * 1.8 + p.y * 3.0) - t * 1.15);',
        '  return pow(clamp(1.0 - abs(a + b) * 0.55, 0.0, 1.0), 4.5);',
        '}',
        'void main(){',
        '  vec3 base = vec3(0.18, 0.36, 0.44);',
        '  float c = caust(vW.xz * 1.4, uTime) * 0.72 + caust(vW.xz * 2.2 + 3.1, -uTime * 0.7) * 0.42;',
        '  vec3 col = base + vec3(0.55, 0.92, 1.0) * c * 0.58;',
        '  gl_FragColor = vec4(col, 1.0);',
        '}',
      ].join('\n'),
    })
    const ringFloor = new THREE.Mesh(new THREE.RingGeometry(0.1, RING_R_OUT - 0.03, 56), ringBedMat)
    ringFloor.rotation.x = -Math.PI * 0.5
    ringFloor.position.y = TANK_Y_BOT + 0.04
    poseidonCenterGroup.add(ringFloor)

    // 浸水礁岩與珊瑚叢（環繞波塞頓雙腳）
    const reefMat = new THREE.MeshStandardMaterial({ color: 0x4f5a60, roughness: 0.88, flatShading: true })
    const coralCols = [0xf472b6, 0x38bdf8, 0xfb923c, 0xa855f7]
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.15
      const rr = i % 2 === 0 ? 1.55 : 2.55
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32 + (i % 3) * 0.1, 1), reefMat)
      rock.scale.set(1.25, 0.75 + (i % 2) * 0.25, 1.05)
      rock.position.set(Math.cos(a) * rr, TANK_Y_BOT + 0.18, Math.sin(a) * rr)
      poseidonCenterGroup.add(rock)
      if (i % 2 === 0) {
        const cm = new THREE.MeshStandardMaterial({ color: coralCols[(i / 2) % coralCols.length], roughness: 0.55 })
        const branch = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.45, 7), cm)
        branch.position.set(Math.cos(a) * (rr + 0.18), TANK_Y_BOT + 0.44, Math.sin(a) * (rr + 0.18))
        branch.rotation.z = (i % 4 === 0 ? 0.25 : -0.25)
        poseidonCenterGroup.add(branch)
      }
    }

    // 環狀透明水體＋超白曲面玻璃＋波動水面半月板
    const waterWall = new THREE.Mesh(
      new THREE.CylinderGeometry(RING_R_OUT - 0.03, RING_R_OUT - 0.03, TANK_H - 0.06, 64, 1, true),
      new THREE.MeshPhysicalMaterial({ color: 0x36b5df, transparent: true, opacity: 0.24, roughness: 0.06, metalness: 0.05, side: THREE.DoubleSide, depthWrite: false })
    )
    waterWall.position.y = TANK_Y_BOT + TANK_H * 0.5
    poseidonCenterGroup.add(waterWall)
    const waterSurfaceRing = new THREE.Mesh(
      new THREE.RingGeometry(0.15, RING_R_OUT - 0.02, 56),
      new THREE.MeshPhysicalMaterial({ color: 0x8be9ff, transparent: true, opacity: 0.48, roughness: 0.08, side: THREE.DoubleSide, depthWrite: false })
    )
    waterSurfaceRing.rotation.x = -Math.PI * 0.5
    waterSurfaceRing.position.y = TANK_Y_TOP - 0.04
    poseidonCenterGroup.add(waterSurfaceRing)

    // ── 3. 中央主視覺：海神波塞頓古典大理石巨像（雙腳與小腿浸沒於環狀大魚缸內）──
    const poseidon = new THREE.Group()
    // 礁石踏台（藏於環缸內中央）
    const pRock = new THREE.Mesh(new THREE.CylinderGeometry(1.12, 1.48, 0.72, 16), reefMat)
    pRock.position.y = TANK_Y_BOT + 0.36
    poseidon.add(pRock)

    // 浸水雙足與肌肉小腿（LatheGeometry 連續雕塑，y = 0.72 .. 2.85）
    const legPts = [
      new THREE.Vector2(0.16, 0.0),
      new THREE.Vector2(0.22, 0.38),
      new THREE.Vector2(0.26, 0.85),
      new THREE.Vector2(0.22, 1.25),
      new THREE.Vector2(0.28, 1.68),
      new THREE.Vector2(0.32, 2.25),
    ]
    const legGeo = new THREE.LatheGeometry(legPts, 16)
    for (const side of [-1, 1]) {
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), statueMat)
      foot.scale.set(0.75, 0.45, 1.45)
      foot.position.set(side * 0.38, TANK_Y_BOT + 0.74, side < 0 ? 0.14 : -0.02)
      poseidon.add(foot)
      const leg = new THREE.Mesh(legGeo, statueMat)
      leg.position.set(side * 0.38, TANK_Y_BOT + 0.72, side < 0 ? 0.06 : -0.06)
      leg.rotation.x = side < 0 ? 0.04 : -0.04
      poseidon.add(leg)
    }

    // 古典褶皺長袍／腰裙（LatheGeometry 柔順下擺）
    const skirtPts = [
      new THREE.Vector2(0.86, 0.0),
      new THREE.Vector2(0.82, 0.32),
      new THREE.Vector2(0.74, 0.72),
      new THREE.Vector2(0.68, 1.15),
      new THREE.Vector2(0.72, 1.40),
    ]
    const skirt = new THREE.Mesh(new THREE.LatheGeometry(skirtPts, 24), statueMat)
    skirt.position.set(0, 2.75, 0)
    poseidon.add(skirt)
    for (let f = 0; f < 10; f++) {
      const fa = (f / 10) * Math.PI * 2
      const fold = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.085, 1.28, 8), statueMat)
      fold.position.set(Math.cos(fa) * 0.72, 3.42, Math.sin(fa) * 0.72)
      fold.rotation.z = Math.cos(fa) * 0.08
      fold.rotation.x = -Math.sin(fa) * 0.08
      poseidon.add(fold)
    }
    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.71, 0.068, 10, 28), bronzeGoldMat)
    belt.rotation.x = Math.PI * 0.5
    belt.position.set(0, 4.02, 0)
    poseidon.add(belt)

    // 連續倒三角英雄軀幹（LatheGeometry，無突兀球體接縫）
    const torsoPts = [
      new THREE.Vector2(0.01, 0.0),
      new THREE.Vector2(0.62, 0.05),
      new THREE.Vector2(0.58, 0.42),
      new THREE.Vector2(0.66, 0.85),
      new THREE.Vector2(0.82, 1.32),
      new THREE.Vector2(0.88, 1.56),
      new THREE.Vector2(0.46, 1.72),
      new THREE.Vector2(0.24, 1.82),
    ]
    const torsoGeo = new THREE.LatheGeometry(torsoPts, 24)
    const torso = new THREE.Mesh(torsoGeo, statueMat)
    torso.scale.set(1.08, 1.0, 0.68)
    torso.position.set(0, 4.02, 0)
    poseidon.add(torso)

    // 斜披肩式巴洛克海浪披風（從左肩優雅斜掛至身後）
    const sashCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.78, 5.55, 0.22),
      new THREE.Vector3(-0.22, 5.15, 0.56),
      new THREE.Vector3(0.48, 4.42, 0.42),
      new THREE.Vector3(0.66, 3.85, -0.18),
    ])
    poseidon.add(new THREE.Mesh(new THREE.TubeGeometry(sashCurve, 20, 0.16, 10, false), statueMat))
    const cape = new THREE.Mesh(
      new THREE.CylinderGeometry(0.82, 1.48, 2.85, 18, 1, true, Math.PI * 0.68, Math.PI * 0.64),
      statueMat
    )
    cape.position.set(0, 4.18, -0.26)
    cape.rotation.x = 0.18
    poseidon.add(cape)

    // 頸部、威嚴希臘頭像（面向正前 +Z）、捲髮長鬚與鍍金月桂冠
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.25, 0.42, 14), statueMat)
    neck.position.set(0, 5.88, 0)
    poseidon.add(neck)
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 18, 16), statueMat)
    head.scale.set(0.88, 1.12, 0.96)
    head.position.set(0, 6.32, 0.04)
    poseidon.add(head)
    // 希臘鼻樑與眉骨
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.22, 6), statueMat)
    nose.rotation.x = Math.PI * 0.5
    nose.position.set(0, 6.32, 0.42)
    poseidon.add(nose)
    // 威嚴濃密波浪長鬚（向前下方自然垂落）
    const beard = new THREE.Mesh(new THREE.SphereGeometry(0.30, 14, 12), statueMat)
    beard.scale.set(1.02, 1.32, 0.72)
    beard.position.set(0, 5.92, 0.26)
    poseidon.add(beard)
    // 環頭波浪長髮
    for (let i = 0; i < 8; i++) {
      const a = Math.PI * 0.78 + (i / 7) * Math.PI * 1.44
      const curl = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), statueMat)
      curl.position.set(Math.sin(a) * 0.36, 6.46 - (Math.abs(i - 3.5) * 0.04), Math.cos(a) * 0.32 - 0.06)
      poseidon.add(curl)
    }
    const crown = new THREE.Mesh(new THREE.TorusGeometry(0.39, 0.055, 10, 24), bronzeGoldMat)
    crown.rotation.x = Math.PI * 0.5 - 0.14
    crown.position.set(0, 6.66, 0.02)
    poseidon.add(crown)

    // 雙肩無縫曲面肌肉手臂（TubeGeometry，右手確實握緊鍍金三叉戟）
    const rArmCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.84, 5.52, 0.02),
      new THREE.Vector3(1.28, 5.38, 0.18),
      new THREE.Vector3(1.52, 5.72, 0.32),
    ])
    poseidon.add(new THREE.Mesh(new THREE.TubeGeometry(rArmCurve, 16, 0.17, 10, false), statueMat))
    const rHand = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), statueMat)
    rHand.position.set(1.54, 5.76, 0.32)
    poseidon.add(rHand)

    const lArmCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.84, 5.52, 0.02),
      new THREE.Vector3(-1.26, 5.05, 0.18),
      new THREE.Vector3(-1.12, 4.48, 0.36),
    ])
    poseidon.add(new THREE.Mesh(new THREE.TubeGeometry(lArmCurve, 16, 0.17, 10, false), statueMat))
    const lHand = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), statueMat)
    lHand.position.set(-1.1, 4.44, 0.38)
    poseidon.add(lHand)

    // 鍍金青銅三叉戟（完整入鏡，三叉尖鋒輝映穹頂暖光）
    const trident = new THREE.Group()
    trident.position.set(1.54, 5.76, 0.32)
    trident.rotation.z = -0.06
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 5.4, 12), bronzeGoldMat)
    shaft.position.y = -0.85
    trident.add(shaft)
    const crossBar = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.055, 8, 18, Math.PI), bronzeGoldMat)
    crossBar.rotation.z = Math.PI
    crossBar.position.y = 1.98
    trident.add(crossBar)
    for (const px of [-0.38, 0, 0.38]) {
      const prong = new THREE.Mesh(new THREE.ConeGeometry(0.078, px === 0 ? 0.92 : 0.68, 10), bronzeGoldMat)
      prong.position.set(px, px === 0 ? 2.42 : 2.24, 0)
      trident.add(prong)
    }
    poseidon.add(trident)
    poseidonCenterGroup.add(poseidon)

    // ── 4. 環狀大魚缸內 360° 氣泡幕＋群組魚群＋下沉飼料 ──
    const HALL_BUBBLES = 72
    const bGeo = new THREE.SphereGeometry(0.04, 7, 6)
    const bMat = new THREE.MeshBasicMaterial({ color: 0xe6fbff, transparent: true, opacity: 0.62 })
    const bIM = new THREE.InstancedMesh(bGeo, bMat, HALL_BUBBLES)
    const bData = []
    const tmpObj = new THREE.Object3D()
    for (let i = 0; i < HALL_BUBBLES; i++) {
      bData.push({
        ang: (i / HALL_BUBBLES) * Math.PI * 2 + Math.random() * 0.2,
        rad: RING_R_IN + 0.25 + Math.random() * (RING_R_OUT - RING_R_IN - 0.55),
        y: TANK_Y_BOT + 0.1 + Math.random() * (TANK_H - 0.2),
        spd: 0.45 + Math.random() * 0.65,
        sz: 0.5 + Math.random() * 0.8,
      })
    }
    poseidonCenterGroup.add(bIM)

    const ringFishGroup = new THREE.Group()
    poseidonCenterGroup.add(ringFishGroup)
    const ringFishRuntimes = []
    const groupPellets = []
    const gpGeo = new THREE.SphereGeometry(0.045, 7, 6)
    const gpMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.7 })

    function spawnGroupFeed() {
      for (let i = 0; i < 12; i++) {
        if (groupPellets.length >= 28) break
        const a = Math.random() * Math.PI * 2
        const rr = RING_R_IN + 0.45 + Math.random() * (RING_R_OUT - RING_R_IN - 0.8)
        const m = new THREE.Mesh(gpGeo, gpMat)
        m.position.set(Math.cos(a) * rr, TANK_Y_TOP - 0.06, Math.sin(a) * rr)
        poseidonCenterGroup.add(m)
        groupPellets.push({ mesh: m, vy: 0.22 + Math.random() * 0.14, life: 10 })
      }
    }

    function syncGroupFish(fishList) {
      while (ringFishGroup.children.length > 0) ringFishGroup.remove(ringFishGroup.children[0])
      ringFishRuntimes.length = 0
      const list = Array.isArray(fishList) ? fishList : []
      for (let i = 0; i < list.length; i++) {
        const f = list[i]
        const built = createFishMesh(f)
        built.group.scale.multiplyScalar(1.08)
        ringFishGroup.add(built.group)
        const ang = (i / Math.max(1, list.length)) * Math.PI * 2
        const dir = i % 3 === 0 ? -1 : 1
        ringFishRuntimes.push({
          group: built.group,
          tailPivot: built.tailPivot,
          finL: built.finL,
          finR: built.finR,
          ang,
          rad: 2.0 + (i % 4) * 0.34,
          yBase: TANK_Y_BOT + 0.42 + (i % 3) * 0.46,
          spd: dir * (0.28 + (i % 5) * 0.06),
          dir,
          phase: Math.random() * 6.28,
        })
      }
    }

    // ── 5. 外圈 8 座巴洛克大理石展台＋真實 3D 個人小水族箱 ──
    const PED_COUNT = 8
    const PED_R = 9.2
    const pedestalsGroup = new THREE.Group()
    hallScene.add(pedestalsGroup)
    const pedHitMeshes = []
    const pedLabels = []
    const miniFishRuntimes = []
    const pedObstacles = []

    function rebuildMemberPedestals(memberTanks) {
      while (pedestalsGroup.children.length > 0) pedestalsGroup.remove(pedestalsGroup.children[0])
      pedHitMeshes.length = 0
      miniFishRuntimes.length = 0
      pedObstacles.length = 0
      if (labelsHost) labelsHost.innerHTML = ''
      pedLabels.length = 0

      const members = Array.isArray(memberTanks) ? memberTanks : []
      for (let i = 0; i < PED_COUNT; i++) {
        const a = (i / PED_COUNT) * Math.PI * 2 + Math.PI * 0.5
        const px = Math.cos(a) * PED_R
        const pz = Math.sin(a) * PED_R
        pedObstacles.push({ x: px, z: pz, r: 1.38 })
        const mt = members[i] || null

        const pg = new THREE.Group()
        pg.position.set(px, 0, pz)
        pg.lookAt(0, 0, 0)

        // 巴洛克大理石展台底座
        const isMe = Boolean(mt && mt.isMe)
        const base = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.24, 1.24), isMe ? bronzeGoldMat : darkStoneMat)
        base.position.y = 0.12
        pg.add(base)
        const col = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.96, 1.0), ivoryMat)
        col.position.y = 0.72
        pg.add(col)
        const topSlab = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.14, 1.28), isMe ? goldMat : darkStoneMat)
        topSlab.position.y = 1.24
        pg.add(topSlab)

        if (mt) {
          // 個人專屬 3D 迷你玻璃水族箱（內含真實迷你魚群）
          const miniW = 1.62, miniH = 1.06, miniD = 0.94
          const miniY = 1.32 + miniH * 0.5
          const waterCol = mt.lightMode === 'moon' ? 0x1e3a8a : mt.lightMode === 'sunset' ? 0xd97706 : 0x0ea5e9
          const box = new THREE.Mesh(
            new THREE.BoxGeometry(miniW, miniH, miniD),
            new THREE.MeshPhysicalMaterial({ color: waterCol, transparent: true, opacity: 0.34, roughness: 0.08, metalness: 0.08, emissive: waterCol, emissiveIntensity: isMe ? 0.36 : 0.22 })
          )
          box.position.y = miniY
          box.userData = { memberTank: mt }
          pg.add(box)
          pedHitMeshes.push(box)
          const edge = new THREE.LineSegments(
            new THREE.EdgesGeometry(new THREE.BoxGeometry(miniW, miniH, miniD)),
            new THREE.LineBasicMaterial({ color: isMe ? 0xfef08a : 0xbae6fd })
          )
          edge.position.y = miniY
          pg.add(edge)
          const lid = new THREE.Mesh(new THREE.BoxGeometry(miniW + 0.06, 0.07, miniD + 0.06), goldMat)
          lid.position.y = 1.32 + miniH + 0.03
          pg.add(lid)
          // 迷你展缸內 3D 游魚
          const prevs = mt.fishPreview || []
          for (let fi = 0; fi < Math.min(4, prevs.length); fi++) {
            const mf = createFishMesh({ speciesId: prevs[fi].speciesId || 'neon_tetra', stage: 'adult', mutation: prevs[fi].mutation || 'normal' })
            mf.group.scale.setScalar(0.55)
            pg.add(mf.group)
            miniFishRuntimes.push({
              group: mf.group,
              tailPivot: mf.tailPivot,
              y: miniY - 0.18 + (fi % 2) * 0.28,
              ang: (fi / 4) * Math.PI * 2,
              spd: (fi % 2 === 0 ? 1 : -1) * (1.2 + fi * 0.25),
              rx: 0.44,
              rz: 0.22,
              phase: fi * 1.4,
            })
          }
          if (labelsHost) {
            const btn = document.createElement('button')
            btn.type = 'button'
            btn.className = 'aq-hall-label' + (isMe ? ' me' : '')
            btn.innerHTML = '<b>' + (isMe ? '✨ 我的水族箱' : mt.ownerName) + '</b><span>' + mt.tankName + ' · ' + mt.fishCount + '條</span>'
            btn.onclick = (e) => {
              e.stopPropagation()
              onOpenPersonalTank(mt)
            }
            labelsHost.appendChild(btn)
            pedLabels.push({ el: btn, x: px, y: 2.95, z: pz })
          }
        } else {
          // 空展台（預留給未來的群組成員）
          if (labelsHost) {
            const sp = document.createElement('div')
            sp.className = 'aq-hall-label empty'
            sp.textContent = '預留展台'
            labelsHost.appendChild(sp)
            pedLabels.push({ el: sp, x: px, y: 1.95, z: pz })
          }
        }
        pedestalsGroup.add(pg)
      }
    }

    // ── 6. 可在大廳自由走動的訪客角色 ──
    const visitor = new THREE.Group()
    const vCoat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.65 })
    const vSkin = new THREE.MeshStandardMaterial({ color: 0xf1d2b6, roughness: 0.72 })
    const vHair = new THREE.MeshStandardMaterial({ color: 0x3b2a20, roughness: 0.8 })
    const vTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.28, 0.78, 12), vCoat)
    vTorso.position.y = 0.92
    visitor.add(vTorso)
    const vHead = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 12), vSkin)
    vHead.position.y = 1.54
    visitor.add(vHead)
    const vCap = new THREE.Mesh(new THREE.SphereGeometry(0.23, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), vHair)
    vCap.position.y = 1.58
    visitor.add(vCap)
    const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.52, 8), darkStoneMat)
    legL.position.set(-0.1, 0.26, 0)
    const legR = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 0.52, 8), darkStoneMat)
    legR.position.set(0.1, 0.26, 0)
    visitor.add(legL, legR)
    hallScene.add(visitor)

    const pState = { x: 0, z: 7.0, rot: Math.PI, target: null, walkPhase: 0 }
    const keys = { w: 0, a: 0, s: 0, d: 0 }
    const camState = { yaw: 0, pitch: 0.18, dist: 14.0, targetYaw: 0, targetPitch: 0.18, targetDist: 14.0 }
    const walkRipple = new THREE.Mesh(
      new THREE.RingGeometry(0.22, 0.34, 24),
      new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.8, side: THREE.DoubleSide })
    )
    walkRipple.rotation.x = -Math.PI * 0.5
    walkRipple.visible = false
    hallScene.add(walkRipple)
    let rippleT = 0

    // 碰撞解算（限定圓廳內部、避開波塞頓環缸與外圈展台）
    function clampHallPos(x, z) {
      let rx = x, rz = z
      const r = Math.hypot(rx, rz)
      if (r < 4.25) {
        const d = r || 1
        rx = (rx / d) * 4.25
        rz = (rz / d) * 4.25
      } else if (r > 11.4) {
        rx = (rx / r) * 11.4
        rz = (rz / r) * 11.4
      }
      for (let i = 0; i < pedObstacles.length; i++) {
        const ob = pedObstacles[i]
        const dx = rx - ob.x, dz = rz - ob.z
        const d = Math.hypot(dx, dz)
        if (d < ob.r) {
          const cd = d || 1
          rx = ob.x + (dx / cd) * ob.r
          rz = ob.z + (dz / cd) * ob.r
        }
      }
      return { x: rx, z: rz }
    }

    // ── 鍵盤、拖曳環繞、點擊走動／點擊展台／點擊環缸餵食 ──
    const hallRay = new THREE.Raycaster()
    const hallNdc = new THREE.Vector2()
    let dragging = false, moved = 0, lastX = 0, lastY = 0
    const tmpProj = new THREE.Vector3()

    function onKey(e, down) {
      const k = (e.key || '').toLowerCase()
      if (k === 'w' || k === 'arrowup') keys.w = down ? 1 : 0
      if (k === 's' || k === 'arrowdown') keys.s = down ? 1 : 0
      if (k === 'a' || k === 'arrowleft') keys.a = down ? 1 : 0
      if (k === 'd' || k === 'arrowright') keys.d = down ? 1 : 0
    }
    window.addEventListener('keydown', (e) => onKey(e, true))
    window.addEventListener('keyup', (e) => onKey(e, false))

    function bindCanvasEvents() {
      if (!domCanvas) return
      domCanvas.addEventListener('pointerdown', (e) => {
        if (!opts.isHallMode || !opts.isHallMode()) return
        dragging = true; moved = 0; lastX = e.clientX; lastY = e.clientY
      })
      window.addEventListener('pointermove', (e) => {
        if (!dragging || !opts.isHallMode || !opts.isHallMode()) return
        const dx = e.clientX - lastX, dy = e.clientY - lastY
        moved += Math.hypot(dx, dy)
        lastX = e.clientX; lastY = e.clientY
        camState.targetYaw -= dx * 0.005
        camState.targetPitch = Math.max(0.06, Math.min(0.62, camState.targetPitch + dy * 0.004))
      })
      window.addEventListener('pointerup', (e) => {
        if (!dragging || !opts.isHallMode || !opts.isHallMode()) return
        dragging = false
        if (moved >= 7) return
        const rect = domCanvas.getBoundingClientRect()
        hallNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
        hallNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
        hallRay.setFromCamera(hallNdc, hallCam)
        const pHits = hallRay.intersectObjects(pedHitMeshes, false)
        if (pHits.length && pHits[0].object.userData.memberTank) {
          onOpenPersonalTank(pHits[0].object.userData.memberTank)
          return
        }
        const tankHits = hallRay.intersectObject(waterWall, false)
        if (tankHits.length) {
          spawnGroupFeed()
          onFeedGroupTank()
          return
        }
        const fHits = hallRay.intersectObject(floorMesh, false)
        if (fHits.length) {
          const safe = clampHallPos(fHits[0].point.x, fHits[0].point.z)
          pState.target = safe
          walkRipple.position.set(safe.x, 0.03, safe.z)
          walkRipple.visible = true
          rippleT = 0
        }
      })
      domCanvas.addEventListener('wheel', (e) => {
        if (!opts.isHallMode || !opts.isHallMode()) return
        e.preventDefault()
        camState.targetDist = Math.max(6.2, Math.min(14.5, camState.targetDist + e.deltaY * 0.008))
      }, { passive: false })
    }
    bindCanvasEvents()

    function updateAndRender(renderer, simTime, dt, w, h) {
      if (hallCam.aspect !== w / h) {
        hallCam.aspect = w / h
        hallCam.updateProjectionMatrix()
      }
      ringBedMat.uniforms.uTime.value = simTime

      // 氣泡上升
      for (let i = 0; i < HALL_BUBBLES; i++) {
        const b = bData[i]
        b.y += b.spd * dt
        if (b.y > TANK_Y_TOP - 0.06) b.y = TANK_Y_BOT + 0.1
        tmpObj.position.set(Math.cos(b.ang) * b.rad, b.y, Math.sin(b.ang) * b.rad)
        tmpObj.scale.setScalar(b.sz)
        tmpObj.updateMatrix()
        bIM.setMatrixAt(i, tmpObj.matrix)
      }
      bIM.instanceMatrix.needsUpdate = true

      // 飼料下沉
      for (let i = groupPellets.length - 1; i >= 0; i--) {
        const p = groupPellets[i]
        p.life -= dt
        p.mesh.position.y = Math.max(TANK_Y_BOT + 0.08, p.mesh.position.y - p.vy * dt)
        if (p.life <= 0) { poseidonCenterGroup.remove(p.mesh); groupPellets.splice(i, 1) }
      }

      // 群組魚隻 360° 環繞波塞頓小腿悠游
      for (let i = 0; i < ringFishRuntimes.length; i++) {
        const rf = ringFishRuntimes[i]
        rf.ang += rf.spd * dt
        rf.phase += dt * 9.0
        const fx = Math.cos(rf.ang) * rf.rad
        const fz = Math.sin(rf.ang) * rf.rad
        const fy = rf.yBase + Math.sin(simTime * 1.1 + rf.phase * 0.1) * 0.12
        rf.group.position.set(fx, fy, fz)
        const tx = -Math.sin(rf.ang) * rf.dir
        const tz = Math.cos(rf.ang) * rf.dir
        rf.group.rotation.y = Math.atan2(-tz, tx)
        rf.tailPivot.rotation.y = Math.sin(rf.phase) * 0.42
        rf.finL.rotation.y = 0.55 + Math.sin(rf.phase) * 0.2
        rf.finR.rotation.y = -0.55 - Math.sin(rf.phase) * 0.2
      }

      // 個人小魚缸內迷你魚群
      for (let i = 0; i < miniFishRuntimes.length; i++) {
        const mf = miniFishRuntimes[i]
        mf.ang += mf.spd * dt
        mf.phase += dt * 10
        const x = Math.cos(mf.ang) * mf.rx
        const z = Math.sin(mf.ang) * mf.rz
        mf.group.position.set(x, mf.y, z)
        const dir = mf.spd >= 0 ? 1 : -1
        mf.group.rotation.y = Math.atan2(-Math.cos(mf.ang) * mf.rz * dir, -Math.sin(mf.ang) * mf.rx * dir)
        mf.tailPivot.rotation.y = Math.sin(mf.phase) * 0.4
      }

      // 訪客角色行走動畫
      const ix = keys.d - keys.a
      const iz = keys.s - keys.w
      let moving = false
      if (ix !== 0 || iz !== 0) {
        pState.target = null
        const fwdX = -Math.sin(camState.yaw), fwdZ = -Math.cos(camState.yaw)
        const rgtX = Math.cos(camState.yaw), rgtZ = -Math.sin(camState.yaw)
        const mx = fwdX * (-iz) + rgtX * ix
        const mz = fwdZ * (-iz) + rgtZ * ix
        const ml = Math.hypot(mx, mz) || 1
        const next = clampHallPos(pState.x + (mx / ml) * 4.2 * dt, pState.z + (mz / ml) * 4.2 * dt)
        pState.x = next.x; pState.z = next.z
        pState.rot = Math.atan2(mx, mz)
        moving = true
      } else if (pState.target) {
        const dx = pState.target.x - pState.x, dz = pState.target.z - pState.z
        const d = Math.hypot(dx, dz)
        if (d < 0.22) {
          pState.target = null
        } else {
          const step = Math.min(d, 4.2 * dt)
          const next = clampHallPos(pState.x + (dx / d) * step, pState.z + (dz / d) * step)
          pState.x = next.x; pState.z = next.z
          pState.rot = Math.atan2(dx, dz)
          moving = true
        }
      }
      visitor.position.set(pState.x, 0, pState.z)
      visitor.rotation.y = pState.rot
      if (moving) {
        pState.walkPhase += dt * 10
        legL.rotation.x = Math.sin(pState.walkPhase) * 0.45
        legR.rotation.x = -Math.sin(pState.walkPhase) * 0.45
      } else {
        legL.rotation.x *= 0.85
        legR.rotation.x *= 0.85
      }
      if (walkRipple.visible) {
        rippleT += dt
        const sc = 1 + rippleT * 2.2
        walkRipple.scale.setScalar(sc)
        walkRipple.material.opacity = Math.max(0, 0.85 - rippleT * 1.4)
        if (rippleT > 0.65) walkRipple.visible = false
      }

      // 攝影機平滑環繞波塞頓中央大廳（完整收納波塞頓三叉戟＋環缸＋外圈展台）
      const damp = Math.min(1, dt * 6.5)
      camState.yaw += (camState.targetYaw - camState.yaw) * damp
      camState.pitch += (camState.targetPitch - camState.pitch) * damp
      camState.dist += (camState.targetDist - camState.dist) * damp
      const lookY = 3.25
      hallCam.position.set(
        Math.sin(camState.yaw) * Math.cos(camState.pitch) * camState.dist,
        Math.sin(camState.pitch) * camState.dist + 2.35,
        Math.cos(camState.yaw) * Math.cos(camState.pitch) * camState.dist
      )
      hallCam.lookAt(0, lookY, 0)

      renderer.render(hallScene, hallCam)

      // 投影 3D 個人展台名牌（遮蔽中央波塞頓雕像背後的空展台名牌）
      for (let i = 0; i < pedLabels.length; i++) {
        const pl = pedLabels[i]
        tmpProj.set(pl.x, pl.y, pl.z).project(hallCam)
        if (tmpProj.z > 1 || tmpProj.z < -1) {
          pl.el.style.display = 'none'
          continue
        }
        const sx = (tmpProj.x * 0.5 + 0.5) * w
        const sy = (-tmpProj.y * 0.5 + 0.5) * h
        const isBehindPoseidon = pl.el.classList.contains('empty') && Math.abs(sx - w * 0.5) < 120 && sy < h * 0.72
        if (isBehindPoseidon) {
          pl.el.style.display = 'none'
          continue
        }
        pl.el.style.display = 'flex'
        pl.el.style.transform = 'translate(-50%, -100%) translate(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px)'
      }
    }

    return {
      syncGroupFish,
      rebuildMemberPedestals,
      spawnGroupFeed,
      updateAndRender,
      setLabelsVisible(v) {
        if (labelsHost) labelsHost.style.display = v ? 'block' : 'none'
      },
      resetCamera() {
        camState.targetYaw = 0; camState.targetPitch = 0.18; camState.targetDist = 14.0
      },
    }
  }
`
