// 巴洛克古典暖金宮殿・海神波塞頓海洋博物館大廳（100% 純 Three.js 程序化幾何 + PBR 貼圖 + HDR + GLSL）
// 第 1 層可走動 3D 展廳：
//   - 12 根實體凹槽科林斯大理石柱＋雙階 Portoro 柱礎＋Attic 鍍金線腳＋雙層茛苕葉與渦卷柱頭
//   - 12 跨圓拱壁龕＋Portoro 護牆板＋鍍金壁燭＋雙層挑簷齒飾＋36 格暖金藻井穹頂與天窗體積光柱
//   - 512x512 巴洛克 16 瓣星芒拼花大理石鏡面地坪＋環缸外圍水光焦散倒影＋雙環 18 燭水晶大吊燈
//   - 中央解剖級海神波塞頓巨像（胸腹肌、鎖骨、捲曲長鬚、飛揚披風、鎏金三叉戟、水下濕潤焦散小腿）
//   - 雙層曲面超白玻璃環狀群組巨缸（外圈雙壁與切角＋內無乾牆讓雙腳真實浸水＋焦散礁岩珊瑚群魚）
//   - 外圈 8 座三段式巴洛克展台＋真實 3D 微縮水草缸（點選展台或標籤進入第 2 層個人養殖畫面）
// 硬性規範：全檔位於 String.raw 內，嚴禁出現任何未轉義反引號或錢號加大括號插值，不可污染全域識別字。

export const AQUARIUM_HALL_JS = String.raw`
  function createBaroqueAquariumHall(THREE, opts) {
    const createFishMesh = opts.createFishMesh
    const shaders = opts && opts.shaders ? opts.shaders : null
    const timeSync = opts && opts.timeSync ? opts.timeSync : null
    const onOpenPersonalTank = opts.onOpenPersonalTank || (() => {})
    const onFeedGroupTank = opts.onFeedGroupTank || (() => {})
    const onToast = opts.toast || (() => {})
    const labelsHost = opts.labelsHost || null
    const domCanvas = opts.domCanvas || null

    const tex = shaders && shaders.textures ? shaders.textures : null
    const patches = shaders && shaders.patches ? shaders.patches : null
    const sharedCaustics = shaders && shaders.causticUniforms ? shaders.causticUniforms : {
      uTime: { value: 0 },
      uCausticCol: { value: new THREE.Color(0x99f5ff) },
      uCausticStr: { value: 0.85 },
      uClarity: { value: 0.96 },
      uSunDir: { value: new THREE.Vector3(0.45, 0.85, 0.35).normalize() },
    }

    function isHallActive() {
      return Boolean(opts && typeof opts.isHallMode === 'function' && opts.isHallMode())
    }

    function isReducedMotion() {
      if (opts && typeof opts.reducedMotion === 'function') return Boolean(opts.reducedMotion())
      if (opts && typeof opts.reducedMotion === 'boolean') return opts.reducedMotion
      try {
        return typeof window !== 'undefined' &&
          typeof window.matchMedia === 'function' &&
          window.matchMedia('(prefers-reduced-motion: reduce)').matches
      } catch {
        return false
      }
    }

    function safeDisposeGroup(root) {
      if (!root) return
      if (shaders && typeof shaders.disposeGroup === 'function') {
        shaders.disposeGroup(root)
        return
      }
      if (typeof root.traverse !== 'function') return
      root.traverse((obj) => {
        if (obj.geometry && !(obj.geometry.userData && obj.geometry.userData.shared)) {
          try { obj.geometry.dispose() } catch {}
        }
        if (obj.isInstancedMesh && typeof obj.dispose === 'function') {
          try { obj.dispose() } catch {}
        }
        if (obj.material) {
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
          for (let i = 0; i < mats.length; i++) {
            const m = mats[i]
            if (m && !(m.userData && m.userData.shared) && typeof m.dispose === 'function') {
              try { m.dispose() } catch {}
            }
          }
        }
      })
    }

    function markShared(obj) {
      if (obj) {
        if (!obj.userData) obj.userData = {}
        obj.userData.shared = true
      }
      return obj
    }

    function smoothstep(e0, e1, x) {
      const t = Math.max(0, Math.min(1, (x - e0) / Math.max(1e-6, e1 - e0)))
      return t * t * (3 - 2 * t)
    }

    // ── 程序化幾何輔助函式（全部封裝於工廠內，避免外部全域污染）──
    function mergeGeos(geos) {
      const nonIndexed = []
      let totalVerts = 0
      for (let i = 0; i < geos.length; i++) {
        const src = geos[i]
        if (!src) continue
        const g = src.index ? src.toNonIndexed() : src.clone()
        if (!g.getAttribute('normal')) g.computeVertexNormals()
        const pos = g.getAttribute('position')
        if (pos) {
          totalVerts += pos.count
          nonIndexed.push(g)
        } else {
          g.dispose()
        }
      }
      const posArr = new Float32Array(totalVerts * 3)
      const nrmArr = new Float32Array(totalVerts * 3)
      const uvArr = new Float32Array(totalVerts * 2)
      let offset = 0
      for (let i = 0; i < nonIndexed.length; i++) {
        const g = nonIndexed[i]
        const pos = g.getAttribute('position')
        const nrm = g.getAttribute('normal')
        const uv = g.getAttribute('uv')
        const cnt = pos.count
        posArr.set(pos.array, offset * 3)
        if (nrm) nrmArr.set(nrm.array, offset * 3)
        if (uv) uvArr.set(uv.array, offset * 2)
        offset += cnt
        g.dispose()
      }
      const merged = new THREE.BufferGeometry()
      merged.setAttribute('position', new THREE.BufferAttribute(posArr, 3))
      merged.setAttribute('normal', new THREE.BufferAttribute(nrmArr, 3))
      merged.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2))
      merged.computeBoundingBox()
      merged.computeBoundingSphere()
      return merged
    }

    function createFlutedShaftGeo(rBot, rTop, height, flutes, radSegs, hSegs) {
      const rSeg = radSegs || 160
      const ySeg = hSegs || 22
      const fluteCount = flutes || 20
      const cols = rSeg + 1
      const rows = ySeg + 1
      const pos = new Float32Array(cols * rows * 3)
      const uv = new Float32Array(cols * rows * 2)
      const fluteDepth = new Float32Array(cols * rows)
      const indices = []

      for (let j = 0; j < rows; j++) {
        const v = j / ySeg
        const y = v * height
        const entasis = Math.sin(v * Math.PI) * 0.018
        const baseFlare = (1 - smoothstep(0.0, 0.048, v)) * 0.032
        const neck = smoothstep(0.92, 0.985, v) * 0.016
        const rBase = rBot + (rTop - rBot) * Math.pow(Math.max(0, v), 0.92) + entasis + baseFlare - neck
        // 半圓收尾（apophyge endings）
        const botCap = smoothstep(0.042, 0.088, v)
        const topCap = 1 - smoothstep(0.905, 0.948, v)
        const fluteFade = Math.sqrt(Math.max(0, botCap * topCap))

        for (let i = 0; i < cols; i++) {
          const u = i / rSeg
          const theta = u * Math.PI * 2
          const fRaw = (u * fluteCount) % 1
          const fFrac = fRaw < 0 ? fRaw + 1 : fRaw
          let carve = 0
          if (fFrac > 0.16 && fFrac < 0.84) {
            carve = Math.pow(Math.sin(((fFrac - 0.16) / 0.68) * Math.PI), 0.78)
          }
          const fd = carve * fluteFade
          const r = rBase - fd * 0.040
          const idx = j * cols + i
          pos[idx * 3] = Math.cos(theta) * r
          pos[idx * 3 + 1] = y
          pos[idx * 3 + 2] = Math.sin(theta) * r
          uv[idx * 2] = u * 2.5
          uv[idx * 2 + 1] = v * 3.5
          fluteDepth[idx] = fd
        }
      }

      for (let j = 0; j < ySeg; j++) {
        for (let i = 0; i < rSeg; i++) {
          const a = j * cols + i
          const b = a + 1
          const c = (j + 1) * cols + i
          const d = c + 1
          indices.push(a, c, b, b, c, d)
        }
      }

      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
      geo.setAttribute('aFluteDepth', new THREE.BufferAttribute(fluteDepth, 1))
      geo.setIndex(indices)
      geo.computeVertexNormals()
      return geo
    }

    function createTaperedTubeGeo(curve, segs, radSegs, radiusFn, capEnds) {
      const tSeg = segs || 20
      const rSeg = radSegs || 10
      const cols = rSeg + 1
      const rows = tSeg + 1
      const pts = []
      const tangs = []
      for (let i = 0; i <= tSeg; i++) {
        const t = i / tSeg
        pts.push(curve.getPointAt(t))
        tangs.push(curve.getTangentAt(t).normalize())
      }

      // Parallel-transport Bishop frame（防止急轉處扭曲翻轉）
      const normals = []
      const binormals = []
      const t0 = tangs[0]
      let ref = Math.abs(t0.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)
      let n0 = new THREE.Vector3().crossVectors(t0, ref).normalize()
      let b0 = new THREE.Vector3().crossVectors(t0, n0).normalize()
      normals.push(n0)
      binormals.push(b0)

      const rotMat = new THREE.Matrix4()
      for (let i = 1; i <= tSeg; i++) {
        const prevT = tangs[i - 1]
        const curT = tangs[i]
        const nPrev = normals[i - 1].clone()
        const axis = new THREE.Vector3().crossVectors(prevT, curT)
        const sinA = axis.length()
        if (sinA > 1e-5) {
          axis.divideScalar(sinA)
          const cosA = Math.max(-1, Math.min(1, prevT.dot(curT)))
          const angle = Math.acos(cosA)
          rotMat.makeRotationAxis(axis, angle)
          nPrev.applyMatrix4(rotMat).normalize()
        }
        const bCur = new THREE.Vector3().crossVectors(curT, nPrev).normalize()
        normals.push(nPrev)
        binormals.push(bCur)
      }

      const pos = new Float32Array(cols * rows * 3)
      const uv = new Float32Array(cols * rows * 2)
      const indices = []
      for (let i = 0; i < rows; i++) {
        const t = i / tSeg
        const p = pts[i]
        const n = normals[i]
        const b = binormals[i]
        const r = Math.max(0.002, radiusFn(t))
        for (let j = 0; j < cols; j++) {
          const u = j / rSeg
          const a = u * Math.PI * 2
          const ca = Math.cos(a), sa = Math.sin(a)
          const idx = i * cols + j
          pos[idx * 3] = p.x + (n.x * ca + b.x * sa) * r
          pos[idx * 3 + 1] = p.y + (n.y * ca + b.y * sa) * r
          pos[idx * 3 + 2] = p.z + (n.z * ca + b.z * sa) * r
          uv[idx * 2] = u
          uv[idx * 2 + 1] = t
        }
      }

      for (let i = 0; i < tSeg; i++) {
        for (let j = 0; j < rSeg; j++) {
          const a = i * cols + j
          const b = a + 1
          const c = (i + 1) * cols + j
          const d = c + 1
          indices.push(a, b, c, b, d, c)
        }
      }

      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
      geo.setIndex(indices)
      geo.computeVertexNormals()
      if (capEnds) {
        const cap0 = new THREE.SphereGeometry(Math.max(0.004, radiusFn(0)), 8, 6)
        cap0.translate(pts[0].x, pts[0].y, pts[0].z)
        const cap1 = new THREE.SphereGeometry(Math.max(0.004, radiusFn(1)), 8, 6)
        cap1.translate(pts[tSeg].x, pts[tSeg].y, pts[tSeg].z)
        const res = mergeGeos([geo, cap0, cap1])
        geo.dispose(); cap0.dispose(); cap1.dispose()
        return res
      }
      return geo
    }

    function createSculptedRockGeo(radius, detail, seed, ySquash) {
      const geo = new THREE.IcosahedronGeometry(radius, detail || 3)
      const p = geo.attributes.position
      const v = new THREE.Vector3()
      const sqY = ySquash !== undefined ? ySquash : 0.78
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i)
        const dir = v.clone().normalize()
        const n1 = Math.sin(dir.x * 3.7 + seed) * Math.cos(dir.y * 4.1 - seed * 0.7) * Math.sin(dir.z * 3.5 + seed * 1.3)
        const n2 = Math.sin(dir.x * 8.3 - dir.z * 6.9 + seed * 2.1) * 0.45
        const ridge = Math.abs(Math.sin(dir.y * 5.2 + dir.x * 3.1 + seed)) * 0.22
        const disp = 1.0 + n1 * 0.24 + n2 * 0.14 - ridge
        v.multiplyScalar(disp)
        v.y *= sqY
        if (v.y < -radius * 0.45) v.y = -radius * 0.45 + (v.y + radius * 0.45) * 0.2
        p.setXYZ(i, v.x, v.y, v.z)
      }
      geo.computeVertexNormals()
      return geo
    }

    // ── 場景與攝影機初始化 ──
    const hallScene = new THREE.Scene()
    hallScene.background = new THREE.Color(0x2d241b)
    hallScene.fog = new THREE.FogExp2(0x3d2f21, 0.014)
    if (shaders && shaders.envs && shaders.envs.hall && shaders.envs.hall.day) {
      hallScene.environment = shaders.envs.hall.day
      hallScene.environmentIntensity = 1.05
    }

    const hallCam = new THREE.PerspectiveCamera(48, 16 / 9, 0.12, 95)

    // ── 固定暖金宮殿燈光系統（絕不於執行期增刪燈光或動態切換 castShadow）──
    const hemi = new THREE.HemisphereLight(0xfff0d4, 0x664e36, 1.12)
    hallScene.add(hemi)

    const skylight = new THREE.DirectionalLight(0xfff3d6, 2.55)
    skylight.position.set(11.0, 16.5, 9.5)
    skylight.castShadow = true
    skylight.shadow.mapSize.set(2048, 2048)
    skylight.shadow.radius = 2.2
    skylight.shadow.camera.near = 1.5
    skylight.shadow.camera.far = 44.0
    skylight.shadow.camera.left = -15.4
    skylight.shadow.camera.right = 15.4
    skylight.shadow.camera.top = 15.4
    skylight.shadow.camera.bottom = -15.4
    skylight.shadow.bias = -0.00045
    skylight.shadow.normalBias = 0.018
    hallScene.add(skylight)

    const warmFill = new THREE.DirectionalLight(0xffcb8a, 0.72)
    warmFill.position.set(-10.5, 6.8, -9.5)
    hallScene.add(warmFill)

    const aquaGlow = new THREE.PointLight(0x52c8f0, 2.4, 15.5, 1.35)
    aquaGlow.position.set(0, 1.78, 0)
    hallScene.add(aquaGlow)

    const crownGlow = new THREE.PointLight(0xffe2a8, 2.1, 24.0, 1.2)
    crownGlow.position.set(0, 9.3, 0)
    hallScene.add(crownGlow)

    // ── 共享建築光影與壁燭輻射 Uniforms（由 applyTimeLighting 同步更新）──
    const hallArchUniforms = {
      uLampCol: { value: new THREE.Color(0xffc96b) },
      uLampRad: { value: 0.16 },
      uTime: sharedCaustics.uTime,
    }

    // ── 共享 PBR 材質組（零外部貼圖，全部標記 userData.shared = true）──
    function makePbrOrFallback(texSet, fallbackOpts, patchCfg) {
      const mOpts = Object.assign({}, fallbackOpts)
      if (texSet) {
        if (texSet.map) mOpts.map = texSet.map
        if (texSet.roughnessMap) {
          mOpts.roughnessMap = texSet.roughnessMap
          mOpts.roughness = 1.0
        }
        if (texSet.normalMap) mOpts.normalMap = texSet.normalMap
      }
      const mat = new THREE.MeshStandardMaterial(mOpts)
      if (patchCfg && patches) {
        if (patchCfg.caustics) {
          patches.addWorldCausticsPatch(mat, patchCfg.causticsKey, sharedCaustics, patchCfg.caustics)
        }
        if (patchCfg.triplanar) {
          patches.addTriplanarDetailPatch(mat, patchCfg.triplanarKey, patchCfg.triplanar)
        }
        if (patchCfg.arch && typeof patches.addHallArchPatch === 'function') {
          patches.addHallArchPatch(mat, patchCfg.archKey, hallArchUniforms, patchCfg.arch)
        }
        if (patchCfg.baroqueFloor && typeof patches.addBaroqueFloorPatch === 'function') {
          patches.addBaroqueFloorPatch(mat, patchCfg.baroqueFloorKey, hallArchUniforms)
        }
      }
      return markShared(mat)
    }

    const carraraMat = makePbrOrFallback(
      tex ? tex.carrara : null,
      { color: 0xf7efe2, roughness: 0.28, metalness: 0.02, envMapIntensity: 0.96, normalScale: new THREE.Vector2(0.85, 0.85) },
      { archKey: 'hall_carrara_arch_v2', arch: { ashlar: 0, creviceMode: 'column' } }
    )

    const columnShaftMat = (() => {
      const mOpts = { color: 0xffffff, roughness: 0.24, metalness: 0.02, envMapIntensity: 1.05 }
      const mat = new THREE.MeshStandardMaterial(mOpts)
      if (patches && typeof patches.addMarbleColumnPatch === 'function') {
        patches.addMarbleColumnPatch(mat, 'hall_marble_column_v1', hallArchUniforms)
      }
      return markShared(mat)
    })()

    const wallCarraraMat = makePbrOrFallback(
      tex ? tex.carrara : null,
      { color: 0xebd8bb, roughness: 0.40, metalness: 0.02, envMapIntensity: 0.90, side: THREE.BackSide, normalScale: new THREE.Vector2(0.75, 0.75) },
      { archKey: 'hall_wall_carrara_arch_v2', arch: { ashlar: 1, cylRadius: 15.6, blockW: 1.62, blockH: 0.78, creviceMode: 'wall' } }
    )

    const portoroMat = makePbrOrFallback(
      tex ? tex.neroPortoro : null,
      { color: 0xffffff, roughness: 0.24, metalness: 0.06, envMapIntensity: 1.25, normalScale: new THREE.Vector2(0.95, 0.95) },
      { archKey: 'hall_portoro_arch_v2', arch: { ashlar: 1, blockW: 1.15, blockH: 0.42, creviceMode: 'ringBase' } }
    )

    const dadoPortoroMat = makePbrOrFallback(
      tex ? tex.neroPortoro : null,
      { color: 0xf4ece0, roughness: 0.26, metalness: 0.05, envMapIntensity: 1.15, side: THREE.BackSide, normalScale: new THREE.Vector2(0.90, 0.90) },
      { archKey: 'hall_dado_portoro_arch_v2', arch: { ashlar: 1, cylRadius: 15.52, blockW: 1.62, blockH: 0.58, creviceMode: 'wall' } }
    )

    const goldMat = makePbrOrFallback(
      tex ? tex.ormoluGold : null,
      { color: 0xdca842, roughness: 0.22, metalness: 1.0, envMapIntensity: 1.38, normalScale: new THREE.Vector2(0.55, 0.55) },
      null
    )

    const bronzeGoldMat = makePbrOrFallback(
      tex ? tex.ormoluGold : null,
      { color: 0xc99234, roughness: 0.24, metalness: 1.0, envMapIntensity: 1.45, normalScale: new THREE.Vector2(0.65, 0.65) },
      null
    )

    const floorMat = makePbrOrFallback(
      patches && typeof patches.addBaroqueFloorPatch === 'function' ? null : (tex ? tex.baroqueFloor : null),
      { color: 0xffffff, roughness: 0.28, metalness: 0.02, envMapIntensity: 0.86, normalScale: new THREE.Vector2(0.95, 0.95) },
      { baroqueFloor: true, baroqueFloorKey: 'hall_baroque_floor_v2' }
    )

    const domeMat = makePbrOrFallback(
      tex ? tex.carrara : null,
      { color: 0xedd6b0, roughness: 0.42, metalness: 0.04, envMapIntensity: 0.92, side: THREE.BackSide, normalScale: new THREE.Vector2(0.55, 0.55) },
      { triplanarKey: 'hall_dome_v1', triplanar: { scale: 0.35, bumpScale: 0.015, roughAmp: 0.08, colorAmp: 0.05, detailSize: 0.07 } }
    )

    const statueDryMat = makePbrOrFallback(
      tex ? tex.carrara : null,
      { color: 0xf9f4eb, roughness: 0.28, metalness: 0.03, envMapIntensity: 0.96, side: THREE.DoubleSide, normalScale: new THREE.Vector2(0.55, 0.55) },
      { triplanarKey: 'hall_statue_dry_v1', triplanar: { scale: 0.95, bumpScale: 0.014, roughAmp: 0.06, colorAmp: 0.04, detailSize: 0.04 } }
    )

    const statueWetMat = makePbrOrFallback(
      tex ? tex.carrara : null,
      { color: 0xf9f4eb, roughness: 0.28, metalness: 0.03, envMapIntensity: 1.08, normalScale: new THREE.Vector2(0.55, 0.55) },
      {
        causticsKey: 'hall_poseidon_wet_v1',
        caustics: { waterLineY: 2.66, wetBand: 0.30, wetDarken: 0.56, wetRough: 0.12, strength: 1.22, maxDepth: 2.4, scale: 1.65 },
        triplanarKey: 'hall_statue_wet_v1',
        triplanar: { scale: 0.95, bumpScale: 0.014, roughAmp: 0.06, colorAmp: 0.04, detailSize: 0.04 },
      }
    )

    const reefMat = makePbrOrFallback(
      tex ? tex.seiryu : null,
      { color: 0x8ea0a8, roughness: 0.80, metalness: 0.03, envMapIntensity: 0.88, normalScale: new THREE.Vector2(1.05, 1.05) },
      {
        causticsKey: 'hall_reef_caust_v1',
        caustics: { waterLineY: 2.66, wetBand: 0.24, wetDarken: 0.62, wetRough: 0.20, strength: 1.28, maxDepth: 2.4, scale: 1.8 },
        triplanarKey: 'hall_reef_tri_v1',
        triplanar: { scale: 1.2, bumpScale: 0.026, roughAmp: 0.12, colorAmp: 0.08, detailSize: 0.035 },
      }
    )

    const ringBedMat = makePbrOrFallback(
      tex ? tex.sand : null,
      { color: 0xa6c5cf, roughness: 0.72, metalness: 0.02, envMapIntensity: 0.72, normalScale: new THREE.Vector2(0.95, 0.95) },
      {
        causticsKey: 'hall_ring_bed_v1',
        caustics: { waterLineY: 2.66, wetBand: 0.18, wetDarken: 0.72, wetRough: 0.26, strength: 1.48, maxDepth: 2.4, scale: 1.9 },
      }
    )

    const lampMat = markShared(new THREE.MeshStandardMaterial({
      color: 0xfff2cc,
      emissive: new THREE.Color(0xffc96b),
      emissiveIntensity: 0.45,
      roughness: 0.22,
      metalness: 0.0,
    }))

    const candleWaxMat = markShared(new THREE.MeshStandardMaterial({
      color: 0xf4ead5,
      roughness: 0.62,
      metalness: 0.0,
      emissive: 0x3b2208,
      emissiveIntensity: 0.08,
    }))

    const crystalMat = markShared(new THREE.MeshPhysicalMaterial({
      color: 0xfff7e6,
      transparent: true,
      opacity: 0.74,
      roughness: 0.04,
      metalness: 0.05,
      ior: 1.65,
      clearcoat: 1.0,
      clearcoatRoughness: 0.03,
      envMapIntensity: 2.2,
    }))

    const ringGlassMat = patches && typeof patches.makeGlassFresnelMat === 'function'
      ? markShared(patches.makeGlassFresnelMat(THREE, {
          color: 0xdffaff,
          baseOpacity: 0.09,
          edgeOpacity: 0.46,
          edgeColor: 0x7ef2e2,
          roughness: 0.04,
          metalness: 0.04,
          clearcoat: 1.0,
          envMapIntensity: 2.0,
          side: THREE.DoubleSide,
          key: 'hall_ring_glass_v1',
        }))
      : markShared(new THREE.MeshPhysicalMaterial({
          color: 0x36b5df,
          transparent: true,
          opacity: 0.20,
          roughness: 0.06,
          metalness: 0.05,
          side: THREE.DoubleSide,
          depthWrite: false,
        }))

    const bevelEdgeMat = markShared(new THREE.MeshPhysicalMaterial({
      color: 0x6ee7d8,
      transparent: true,
      opacity: 0.50,
      roughness: 0.06,
      metalness: 0.04,
      clearcoat: 1.0,
      envMapIntensity: 1.85,
      depthWrite: false,
    }))

    const miniGlassMat = patches && typeof patches.makeGlassFresnelMat === 'function'
      ? markShared(patches.makeGlassFresnelMat(THREE, {
          color: 0xd8f8ff,
          baseOpacity: 0.08,
          edgeOpacity: 0.40,
          edgeColor: 0x86f5e6,
          roughness: 0.04,
          envMapIntensity: 1.9,
          side: THREE.DoubleSide,
          key: 'hall_mini_glass_v1',
        }))
      : markShared(new THREE.MeshPhysicalMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.24,
          roughness: 0.08,
          side: THREE.DoubleSide,
          depthWrite: false,
        }))

    // ── 1. 古典暖金宮殿圓廳建築（HALL_R = 15.6m, COL_R = 12.6m, 穹頂 y = 9.2..15.4m）──
    const HALL_R = 15.6
    const WALL_H = 9.2
    const COL_R = 12.6
    const COL_COUNT = 12
    const OCULUS_R = 3.40
    const DOME_TOP_Y = 15.4

    const floorMesh = new THREE.Mesh(
      markShared(new THREE.CircleGeometry(HALL_R + 0.6, 72)),
      floorMat
    )
    floorMesh.rotation.x = -Math.PI * 0.5
    floorMesh.receiveShadow = true
    hallScene.add(floorMesh)

    // 環缸外圍地面水光焦散折射映射層（隨時間與時段波動）
    const floorCausticMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: sharedCaustics.uTime,
        uCol: sharedCaustics.uCausticCol,
        uStr: sharedCaustics.uCausticStr,
        uSunDir: sharedCaustics.uSunDir,
      },
      vertexShader: [
        'varying vec3 vW;',
        'void main() {',
        '  vec4 wp = modelMatrix * vec4(position, 1.0);',
        '  vW = wp.xyz;',
        '  gl_Position = projectionMatrix * viewMatrix * wp;',
        '}',
      ].join('\n'),
      fragmentShader: [
        'uniform highp float uTime;',
        'uniform vec3 uCol, uSunDir;',
        'uniform float uStr;',
        'varying vec3 vW;',
        'float caustF(vec2 p, float t) {',
        '  float a = sin(p.x * 2.4 + sin(p.y * 2.1 + t * 1.2) + t * 1.1);',
        '  float b = cos(p.y * 2.6 + cos(p.x * 2.2 - t * 1.0) - t * 0.9);',
        '  return pow(1.0 - clamp(abs(a + b) * 0.5, 0.0, 1.0), 4.0);',
        '}',
        'void main() {',
        '  float r = length(vW.xz);',
        '  float ringMask = smoothstep(3.75, 4.35, r) * (1.0 - smoothstep(5.8, 7.6, r));',
        '  vec2 sDir = -normalize(uSunDir.xz + vec2(1e-5));',
        '  float shWake = 1.0 - 0.85 * smoothstep(0.35, 0.82, dot(normalize(vW.xz + vec2(1e-5)), sDir));',
        '  float c = caustF(vW.xz * 1.35, uTime) * 0.65 + caustF(vW.xz * 2.1 + 2.4, -uTime * 0.8) * 0.45;',
        '  float alpha = ringMask * c * shWake * clamp(uStr, 0.15, 1.2) * 0.24;',
        '  gl_FragColor = vec4(uCol, alpha);',
        '}',
      ].join('\n'),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const floorCausticRing = new THREE.Mesh(
      markShared(new THREE.RingGeometry(3.72, 7.65, 72, 4)),
      floorCausticMat
    )
    floorCausticRing.rotation.x = -Math.PI * 0.5
    floorCausticRing.position.y = 0.01
    floorCausticRing.renderOrder = 1
    hallScene.add(floorCausticRing)

    // 外牆與 Portoro 護牆板（Dado）
    const outerWall = new THREE.Mesh(
      markShared(new THREE.CylinderGeometry(HALL_R, HALL_R, WALL_H, 72, 1, true)),
      wallCarraraMat
    )
    outerWall.position.y = WALL_H * 0.5
    outerWall.receiveShadow = true
    hallScene.add(outerWall)

    const dadoBand = new THREE.Mesh(
      markShared(new THREE.CylinderGeometry(HALL_R - 0.08, HALL_R - 0.08, 2.35, 72, 1, true)),
      dadoPortoroMat
    )
    dadoBand.position.y = 1.175
    dadoBand.receiveShadow = true
    hallScene.add(dadoBand)

    // 雙層環形挑簷（腰線 y = 2.35m, 主挑簷 architrave/frieze/cornice y = 8.65..9.28m）
    const beltSpecs = [
      { r: HALL_R - 0.16, tube: 0.11, y: 2.36, mat: goldMat },
      { r: HALL_R - 0.22, tube: 0.16, y: 8.62, mat: carraraMat },
      { r: HALL_R - 0.18, tube: 0.10, y: 8.88, mat: goldMat },
      { r: HALL_R - 0.34, tube: 0.24, y: 9.20, mat: carraraMat },
      { r: HALL_R - 0.44, tube: 0.10, y: 9.32, mat: goldMat },
    ]
    for (let i = 0; i < beltSpecs.length; i++) {
      const bs = beltSpecs[i]
      const ring = new THREE.Mesh(
        markShared(new THREE.TorusGeometry(bs.r, bs.tube, 10, 72)),
        bs.mat
      )
      ring.rotation.x = Math.PI * 0.5
      ring.position.y = bs.y
      hallScene.add(ring)
    }

    // 72 顆主挑簷齒飾（Dentil Blocks via InstancedMesh）
    const DENTIL_COUNT = 72
    const dentilGeo = markShared(new THREE.BoxGeometry(0.24, 0.22, 0.28))
    const dentilIM = new THREE.InstancedMesh(dentilGeo, goldMat, DENTIL_COUNT)
    const dentilObj = new THREE.Object3D()
    for (let i = 0; i < DENTIL_COUNT; i++) {
      const a = (i / DENTIL_COUNT) * Math.PI * 2
      dentilObj.position.set(Math.cos(a) * (HALL_R - 0.30), 9.00, Math.sin(a) * (HALL_R - 0.30))
      dentilObj.rotation.set(0, -a, 0)
      dentilObj.updateMatrix()
      dentilIM.setMatrixAt(i, dentilObj.matrix)
    }
    dentilIM.instanceMatrix.needsUpdate = true
    hallScene.add(dentilIM)

    // 12 跨半圓拱壁龕（Arched Niches）＋ Portoro 鑲金壁板 ＋ 巴洛克壁燭
    const nicheBackGeo = markShared(new THREE.BoxGeometry(2.38, 4.9, 0.26))
    const nichePilGeo = markShared(new THREE.BoxGeometry(0.32, 4.2, 0.36))
    const nicheArchGeo = markShared(new THREE.TorusGeometry(1.19, 0.14, 10, 24, Math.PI))
    const nicheKeystoneGeo = markShared(new THREE.BoxGeometry(0.30, 0.42, 0.34))
    const dadoFrameGeo = markShared(new THREE.BoxGeometry(2.9, 1.45, 0.08))
    const sconcePlateGeo = markShared(new THREE.CylinderGeometry(0.20, 0.16, 0.06, 12))
    const sconceCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, -0.14, 0.22),
      new THREE.Vector3(0, 0.08, 0.42),
    ])
    const sconceArmGeo = markShared(createTaperedTubeGeo(sconceCurve, 12, 8, (t) => 0.036 - t * 0.012, true))
    const sconceCupGeo = markShared(new THREE.CylinderGeometry(0.11, 0.05, 0.08, 12))
    const candleStickGeo = markShared(new THREE.CylinderGeometry(0.042, 0.046, 0.28, 10))
    const flameGeo = markShared(new THREE.ConeGeometry(0.055, 0.18, 10))
    flameGeo.translate(0, 0.09, 0)
    const hurricaneShadeGeo = markShared(new THREE.CylinderGeometry(0.088, 0.068, 0.24, 12, 1, true))
    const nicheMoldingGeo = markShared(new THREE.BoxGeometry(2.04, 3.85, 0.07))
    const nicheMoldingInnerGeo = markShared(new THREE.BoxGeometry(1.82, 3.62, 0.09))

    for (let i = 0; i < COL_COUNT; i++) {
      const a = (i / COL_COUNT) * Math.PI * 2
      const bay = new THREE.Group()
      bay.position.set(Math.cos(a) * (HALL_R - 0.18), 0, Math.sin(a) * (HALL_R - 0.18))
      bay.lookAt(0, 0, 0)

      // 護牆板鑲金框線
      const dadoFrame = new THREE.Mesh(dadoFrameGeo, goldMat)
      dadoFrame.position.set(0, 1.20, 0.04)
      bay.add(dadoFrame)
      const dadoInner = new THREE.Mesh(markShared(new THREE.BoxGeometry(2.68, 1.24, 0.10)), portoroMat)
      dadoInner.position.set(0, 1.20, 0.05)
      bay.add(dadoInner)

      // 半圓拱壁龕＋巴洛克凹槽飾框（Bolection Molding）
      const nBack = new THREE.Mesh(nicheBackGeo, portoroMat)
      nBack.position.set(0, 5.1, -0.02)
      bay.add(nBack)
      const nMoldGold = new THREE.Mesh(nicheMoldingGeo, goldMat)
      nMoldGold.position.set(0, 4.68, 0.11)
      bay.add(nMoldGold)
      const nMoldIn = new THREE.Mesh(nicheMoldingInnerGeo, portoroMat)
      nMoldIn.position.set(0, 4.68, 0.12)
      bay.add(nMoldIn)
      for (const side of [-1, 1]) {
        const pil = new THREE.Mesh(nichePilGeo, carraraMat)
        pil.position.set(side * 1.24, 4.55, 0.14)
        bay.add(pil)
        const pCap = new THREE.Mesh(markShared(new THREE.BoxGeometry(0.42, 0.20, 0.44)), goldMat)
        pCap.position.set(side * 1.24, 6.70, 0.16)
        bay.add(pCap)
      }
      const arch = new THREE.Mesh(nicheArchGeo, goldMat)
      arch.position.set(0, 6.72, 0.16)
      bay.add(arch)
      const keystone = new THREE.Mesh(nicheKeystoneGeo, goldMat)
      keystone.position.set(0, 7.96, 0.22)
      bay.add(keystone)

      // 壁龕內巴洛克暖金壁燭（含 HDR 自發光燭火＋吹製水晶防風玻璃罩）
      const plate = new THREE.Mesh(sconcePlateGeo, goldMat)
      plate.rotation.x = Math.PI * 0.5
      plate.position.set(0, 3.65, 0.14)
      bay.add(plate)
      const arm = new THREE.Mesh(sconceArmGeo, goldMat)
      arm.position.set(0, 3.65, 0.16)
      bay.add(arm)
      const cup = new THREE.Mesh(sconceCupGeo, goldMat)
      cup.position.set(0, 3.74, 0.58)
      bay.add(cup)
      const stick = new THREE.Mesh(candleStickGeo, candleWaxMat)
      stick.position.set(0, 3.91, 0.58)
      bay.add(stick)
      const flame = new THREE.Mesh(flameGeo, lampMat)
      flame.position.set(0, 4.05, 0.58)
      bay.add(flame)
      const shade = new THREE.Mesh(hurricaneShadeGeo, crystalMat)
      shade.position.set(0, 4.08, 0.58)
      bay.add(shade)

      hallScene.add(bay)
    }

    // ── 12 根實體 20 凹槽 Calacatta 科林斯大理石柱（共用幾何 kit，降低 draw calls）──
    const colPlinthGeo = (() => {
      const p1 = new THREE.BoxGeometry(1.44, 0.24, 1.44)
      p1.translate(0, 0.12, 0)
      const p1b = new THREE.CylinderGeometry(0.95 * 1.414, 1.02 * 1.414, 0.07, 4)
      p1b.rotateY(Math.PI * 0.25)
      p1b.translate(0, 0.275, 0)
      const p2 = new THREE.BoxGeometry(1.26, 0.22, 1.26)
      p2.translate(0, 0.42, 0)
      const p2b = new THREE.CylinderGeometry(0.84 * 1.414, 0.89 * 1.414, 0.05, 4)
      p2b.rotateY(Math.PI * 0.25)
      p2b.translate(0, 0.545, 0)
      const m = mergeGeos([p1, p1b, p2, p2b])
      p1.dispose(); p1b.dispose(); p2.dispose(); p2b.dispose()
      return markShared(m)
    })()

    const colBaseGoldGeo = (() => {
      const fillet = new THREE.BoxGeometry(1.28, 0.04, 1.28)
      fillet.translate(0, 0.585, 0)
      const scotia = new THREE.TorusGeometry(0.455, 0.045, 10, 32)
      scotia.rotateX(Math.PI * 0.5)
      scotia.translate(0, 0.785, 0)
      const torTop = new THREE.TorusGeometry(0.445, 0.055, 10, 32)
      torTop.rotateX(Math.PI * 0.5)
      torTop.translate(0, 0.915, 0)
      const m = mergeGeos([fillet, scotia, torTop])
      fillet.dispose(); scotia.dispose(); torTop.dispose()
      return markShared(m)
    })()

    const colBaseMarbleGeo = (() => {
      // 古典 Attic 柱礎剖面（下凸圓 Torus → 內凹 Scotia → 上凸圓 Torus）
      const prof = [
        new THREE.Vector2(0.58, 0.60),
        new THREE.Vector2(0.60, 0.65),
        new THREE.Vector2(0.57, 0.71),
        new THREE.Vector2(0.49, 0.74),
        new THREE.Vector2(0.45, 0.79),
        new THREE.Vector2(0.48, 0.84),
        new THREE.Vector2(0.52, 0.89),
        new THREE.Vector2(0.49, 0.95),
        new THREE.Vector2(0.45, 0.98),
      ]
      return markShared(new THREE.LatheGeometry(prof, 32))
    })()

    const colShaftGeo = markShared(createFlutedShaftGeo(0.45, 0.38, 6.68, 20, 160, 22))

    // 巴洛克複合科林斯柱頭（雙層立體茛苕葉環＋四角渦卷 Volutes＋頂板 Abacus）
    const colCapGoldGeo = (() => {
      const parts = []
      const neckRing = new THREE.TorusGeometry(0.385, 0.042, 8, 24)
      neckRing.rotateX(Math.PI * 0.5)
      neckRing.translate(0, 7.66, 0)
      parts.push(neckRing)

      const bell = new THREE.CylinderGeometry(0.50, 0.36, 0.70, 20)
      bell.translate(0, 8.03, 0)
      parts.push(bell)

      // 雙層 8+8 茛苕葉（外捲葉尖）
      for (let tier = 0; tier < 2; tier++) {
        const yBase = tier === 0 ? 7.82 : 8.10
        const rBase = tier === 0 ? 0.42 : 0.47
        const leafH = tier === 0 ? 0.34 : 0.36
        for (let k = 0; k < 8; k++) {
          const ang = (k / 8) * Math.PI * 2 + (tier * Math.PI) / 8
          const leafCurve = new THREE.CatmullRomCurve3([
            new THREE.Vector3(Math.cos(ang) * rBase, yBase, Math.sin(ang) * rBase),
            new THREE.Vector3(Math.cos(ang) * (rBase + 0.09), yBase + leafH * 0.65, Math.sin(ang) * (rBase + 0.09)),
            new THREE.Vector3(Math.cos(ang) * (rBase + 0.16), yBase + leafH * 0.90, Math.sin(ang) * (rBase + 0.16)),
          ])
          const leafGeo = createTaperedTubeGeo(leafCurve, 8, 6, (t) => 0.085 * (1 - t * 0.58), true)
          parts.push(leafGeo)
        }
      }

      // 四角巴洛克渦卷（Volutes）
      for (let c = 0; c < 4; c++) {
        const ang = (c / 4) * Math.PI * 2 + Math.PI * 0.25
        const vx = Math.cos(ang) * 0.58
        const vz = Math.sin(ang) * 0.58
        const volute = new THREE.TorusGeometry(0.11, 0.042, 8, 16)
        volute.rotateY(-ang + Math.PI * 0.5)
        volute.translate(vx, 8.36, vz)
        parts.push(volute)
      }

      const merged = mergeGeos(parts)
      for (let i = 0; i < parts.length; i++) parts[i].dispose()
      return markShared(merged)
    })()

    const colAbacusGeo = (() => {
      const ech = new THREE.CylinderGeometry(0.58 * 1.414, 0.49 * 1.414, 0.09, 4)
      ech.rotateY(Math.PI * 0.25)
      ech.translate(0, 8.43, 0)
      const ab1 = new THREE.BoxGeometry(1.18, 0.12, 1.18)
      ab1.translate(0, 8.53, 0)
      const ab2 = new THREE.CylinderGeometry(0.64 * 1.414, 0.60 * 1.414, 0.08, 4)
      ab2.rotateY(Math.PI * 0.25)
      ab2.translate(0, 8.63, 0)
      const m = mergeGeos([ech, ab1, ab2])
      ech.dispose(); ab1.dispose(); ab2.dispose()
      return markShared(m)
    })()

    const hallColumns = []
    const makeColFadeMat = (baseMat) => {
      const fm = baseMat && typeof baseMat.clone === 'function' ? baseMat.clone() : Object.assign({}, baseMat)
      fm.transparent = true
      fm.opacity = 1
      fm.depthWrite = false
      if (baseMat && baseMat.onBeforeCompile) fm.onBeforeCompile = baseMat.onBeforeCompile
      if (baseMat && baseMat.customProgramCacheKey) fm.customProgramCacheKey = baseMat.customProgramCacheKey
      return fm
    }

    for (let i = 0; i < COL_COUNT; i++) {
      const a = (i / COL_COUNT) * Math.PI * 2 + Math.PI / 12
      const colX = Math.cos(a) * COL_R
      const colZ = Math.sin(a) * COL_R
      const colGrp = new THREE.Group()
      colGrp.position.set(colX, 0, colZ)
      colGrp.rotation.y = -a

      const plinth = new THREE.Mesh(colPlinthGeo, portoroMat)
      plinth.castShadow = true; plinth.receiveShadow = true
      const baseM = new THREE.Mesh(colBaseMarbleGeo, carraraMat)
      const baseG = new THREE.Mesh(colBaseGoldGeo, goldMat)
      const shaft = new THREE.Mesh(colShaftGeo, columnShaftMat)
      shaft.position.y = 0.96
      shaft.castShadow = true; shaft.receiveShadow = true
      const capG = new THREE.Mesh(colCapGoldGeo, goldMat)
      capG.castShadow = true
      const abacus = new THREE.Mesh(colAbacusGeo, carraraMat)
      abacus.castShadow = true; abacus.receiveShadow = true
      colGrp.add(plinth, baseM, baseG, shaft, capG, abacus)

      const portoroFade = makeColFadeMat(portoroMat)
      const carraraFade = makeColFadeMat(carraraMat)
      const goldFade = makeColFadeMat(goldMat)
      const shaftFade = makeColFadeMat(columnShaftMat)
      hallColumns.push({
        x: colX,
        z: colZ,
        alpha: 1,
        faded: false,
        fadeMats: [portoroFade, carraraFade, goldFade, shaftFade],
        parts: [
          { mesh: plinth, opaqueMat: portoroMat, fadeMat: portoroFade },
          { mesh: baseM, opaqueMat: carraraMat, fadeMat: carraraFade },
          { mesh: baseG, opaqueMat: goldMat, fadeMat: goldFade },
          { mesh: shaft, opaqueMat: columnShaftMat, fadeMat: shaftFade },
          { mesh: capG, opaqueMat: goldMat, fadeMat: goldFade },
          { mesh: abacus, opaqueMat: carraraMat, fadeMat: carraraFade },
        ],
      })

      hallScene.add(colGrp)
    }

    // ── 透明巴洛克玻璃採光穹頂 ＋ 360° 外部動態天空球（直透日／黃昏／夜真實天色）──
    const DOME_R_BASE = HALL_R - 0.15
    const DOME_H = DOME_TOP_Y - WALL_H
    const PHI_MAX = Math.acos(OCULUS_R / DOME_R_BASE)
    const skyDomeMat = new THREE.ShaderMaterial({
      uniforms: {
        uTop: { value: new THREE.Color(0x3a82d6) },
        uHoriz: { value: new THREE.Color(0xcce6ff) },
        uNight: { value: 0.0 },
        uTime: { value: 0.0 },
      },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'uniform vec3 uTop, uHoriz; uniform float uNight, uTime; varying vec3 vDir;',
        'float sh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
        'float sn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(sh(i),sh(i+vec2(1,0)),f.x), mix(sh(i+vec2(0,1)),sh(i+vec2(1,1)),f.x), f.y); }',
        'void main(){',
        '  float h = clamp(vDir.y, 0.0, 1.0);',
        '  vec3 sky = mix(uHoriz, uTop, pow(h, 0.62));',
        '  vec2 cuv = vDir.xz / (h + 0.35) * 1.4 + vec2(uTime * 0.012, uTime * 0.004);',
        '  float cl = smoothstep(0.48, 0.82, sn(cuv) * 0.65 + sn(cuv * 2.3) * 0.35);',
        '  sky = mix(sky, mix(vec3(0.98, 0.99, 1.0), vec3(0.35, 0.42, 0.56), uNight), cl * 0.62 * smoothstep(0.02, 0.25, h));',
        '  if (uNight > 0.05) {',
        '    float st = step(0.9965, sh(floor(vDir.xz / (h + 0.2) * 110.0)));',
        '    sky += vec3(0.95, 0.97, 1.0) * st * uNight * smoothstep(0.1, 0.4, h);',
        '  }',
        '  gl_FragColor = vec4(sky, 1.0);',
        '}',
      ].join('\n'),
      side: THREE.BackSide,
      depthWrite: false,
    })
    const skyDome = new THREE.Mesh(markShared(new THREE.SphereGeometry(58, 32, 18)), skyDomeMat)
    skyDome.position.y = 6.0
    hallScene.add(skyDome)

    const glassDomeMat = patches && typeof patches.makeGlassFresnelMat === 'function'
      ? markShared(patches.makeGlassFresnelMat(THREE, {
          color: 0xe8f6ff,
          baseOpacity: 0.06,
          edgeOpacity: 0.36,
          edgeColor: 0xbce6ff,
          roughness: 0.04,
          metalness: 0.05,
          clearcoat: 1.0,
          envMapIntensity: 1.75,
          side: THREE.DoubleSide,
          key: 'hall_dome_glass_v2',
        }))
      : markShared(new THREE.MeshPhysicalMaterial({
          color: 0xe6f4ff,
          transparent: true,
          opacity: 0.14,
          roughness: 0.05,
          metalness: 0.06,
          depthWrite: false,
          side: THREE.DoubleSide,
          envMapIntensity: 1.35,
        }))
    const domePts = []
    for (let i = 0; i <= 24; i++) {
      const phi = (i / 24) * PHI_MAX
      const r = DOME_R_BASE * Math.cos(phi)
      const y = DOME_H * (Math.sin(phi) / Math.sin(PHI_MAX))
      domePts.push(new THREE.Vector2(r, y))
    }
    const domeGeo = markShared(new THREE.LatheGeometry(domePts, 64))
    const dome = new THREE.Mesh(domeGeo, glassDomeMat)
    dome.position.y = WALL_H
    hallScene.add(dome)

    // 16 道雙層斷面巴洛克金屬穹頂拱肋（外框＋內法蘭＋鑄陰影）
    const domeRibMat = markShared(new THREE.MeshStandardMaterial({ color: 0xcabca5, roughness: 0.40, metalness: 0.28 }))
    const domeCurvePts = []
    const domeInnerCurvePts = []
    for (let s = 0; s <= 18; s++) {
      const phi = (s / 18) * PHI_MAX
      const r = (DOME_R_BASE - 0.08) * Math.cos(phi)
      const y = WALL_H + DOME_H * (Math.sin(phi) / Math.sin(PHI_MAX)) - 0.04
      domeCurvePts.push(new THREE.Vector3(r, y, 0))
      domeInnerCurvePts.push(new THREE.Vector3((DOME_R_BASE - 0.22) * Math.cos(phi), y - 0.09, 0))
    }
    const domeRibCurve = new THREE.CatmullRomCurve3(domeCurvePts)
    const domeInnerCurve = new THREE.CatmullRomCurve3(domeInnerCurvePts)
    const singleRibGeo = markShared(createTaperedTubeGeo(domeRibCurve, 22, 8, (t) => 0.115 - t * 0.03, false))
    const singleInnerRibGeo = markShared(createTaperedTubeGeo(domeInnerCurve, 22, 6, (t) => 0.048 - t * 0.012, false))
    for (let i = 0; i < 16; i++) {
      const rib = new THREE.Mesh(singleRibGeo, i % 2 === 0 ? goldMat : domeRibMat)
      rib.rotation.y = (i / 16) * Math.PI * 2
      rib.castShadow = true
      hallScene.add(rib)
      const innerRib = new THREE.Mesh(singleInnerRibGeo, i % 2 === 0 ? bronzeGoldMat : domeRibMat)
      innerRib.rotation.y = (i / 16) * Math.PI * 2
      hallScene.add(innerRib)
    }

    // 48 顆穹頂拱肋與環梁交叉處鎏金鉚飾圓花（Boss Medallions）
    const bossGeo = markShared(new THREE.SphereGeometry(0.11, 10, 8))
    const bossIM = new THREE.InstancedMesh(bossGeo, goldMat, 48)
    const bossObj = new THREE.Object3D()
    let bossIdx = 0
    for (const frac of [0.24, 0.52, 0.78]) {
      const phi = frac * PHI_MAX
      const rr = (DOME_R_BASE - 0.12) * Math.cos(phi)
      const yy = WALL_H + DOME_H * (Math.sin(phi) / Math.sin(PHI_MAX)) - 0.06
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2
        bossObj.position.set(Math.cos(a) * rr, yy, Math.sin(a) * rr)
        bossObj.lookAt(0, WALL_H, 0)
        bossObj.scale.set(1.0, 1.0, 0.52)
        bossObj.updateMatrix()
        bossIM.setMatrixAt(bossIdx++, bossObj.matrix)
      }
    }
    bossIM.instanceMatrix.needsUpdate = true
    hallScene.add(bossIM)

    const rosetteGoldMat = markShared(new THREE.MeshStandardMaterial({
      map: tex ? tex.ormoluGold.map : null,
      roughnessMap: tex ? tex.ormoluGold.roughnessMap : null,
      normalMap: tex ? tex.ormoluGold.normalMap : null,
      color: 0xe0ae4e,
      metalness: 0.88,
      roughness: 0.26,
      emissive: new THREE.Color(0x5c3e12),
      emissiveIntensity: 0.22,
      envMapIntensity: 1.25,
    }))
    const rosetteGeo = markShared(new THREE.CylinderGeometry(0.22, 0.12, 0.08, 8))
    const rosetteIM = new THREE.InstancedMesh(rosetteGeo, rosetteGoldMat, 36)
    rosetteIM.visible = false
    const rosObj = new THREE.Object3D()
    let rosIdx = 0
    for (const frac of [0.24, 0.52, 0.78]) {
      const phi = frac * PHI_MAX
      const rr = (DOME_R_BASE - 0.12) * Math.cos(phi)
      const yy = WALL_H + DOME_H * (Math.sin(phi) / Math.sin(PHI_MAX)) - 0.06
      const cofferRing = new THREE.Mesh(markShared(new THREE.TorusGeometry(rr, 0.095, 8, 64)), goldMat)
      cofferRing.rotation.x = Math.PI * 0.5
      cofferRing.position.y = yy
      hallScene.add(cofferRing)

      const midPhi = (frac - 0.12) * PHI_MAX
      const mr = (DOME_R_BASE - 0.08) * Math.cos(midPhi)
      const my = WALL_H + DOME_H * (Math.sin(midPhi) / Math.sin(PHI_MAX)) - 0.05
      for (let k = 0; k < 12; k++) {
        const a = ((k + 0.5) / 12) * Math.PI * 2
        rosObj.position.set(Math.cos(a) * mr, my, Math.sin(a) * mr)
        rosObj.lookAt(0, WALL_H + 1.0, 0)
        rosObj.rotateX(Math.PI * 0.5)
        rosObj.updateMatrix()
        rosetteIM.setMatrixAt(rosIdx++, rosObj.matrix)
      }
    }
    rosetteIM.instanceMatrix.needsUpdate = true
    hallScene.add(rosetteIM)

    // 中央鍍金天窗環（Oculus Ring）與隨 TIME_STAGES 變色的 HDR 天空圓盤
    const oculusRing = new THREE.Mesh(
      markShared(new THREE.TorusGeometry(OCULUS_R + 0.04, 0.24, 14, 56)),
      goldMat
    )
    oculusRing.rotation.x = Math.PI * 0.5
    oculusRing.position.y = DOME_TOP_Y
    hallScene.add(oculusRing)

    const oculusSkyMat = new THREE.ShaderMaterial({
      uniforms: {
        uCol: { value: new THREE.Color(0xfff9e8) },
        uMul: { value: 1.8 },
        uNight: { value: 0.0 },
        uTime: { value: 0.0 },
      },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'uniform vec3 uCol;',
        'uniform float uMul, uNight, uTime;',
        'varying vec2 vUv;',
        'float starHash(vec2 p) {',
        '  vec3 q = fract(p.xyx * 0.1031);',
        '  q += dot(q, q.yzx + 33.33);',
        '  return fract((q.x + q.y) * q.z);',
        '}',
        'void main() {',
        '  vec2 d = (vUv - 0.5) * 2.0;',
        '  float r = length(d);',
        '  float centerGlow = exp(-r * r * 1.65);',
        '  vec3 sky = uCol * uMul * mix(0.62, 1.25, centerGlow);',
        '  if (uNight > 0.05) {',
        '    vec2 cell = floor(vUv * 42.0);',
        '    float sh = starHash(cell);',
        '    float tw = 0.65 + 0.35 * sin(uTime * 2.4 + sh * 25.0);',
        '    float star = step(0.972, sh) * smoothstep(0.35, 0.05, length(fract(vUv * 42.0) - 0.5)) * tw;',
        '    float moon = smoothstep(0.20, 0.15, length(d - vec2(0.28, 0.24)));',
        '    sky += vec3(0.75, 0.88, 1.0) * (star * 1.8 + moon * 1.4) * uNight;',
        '  }',
        '  gl_FragColor = vec4(sky, 1.0);',
        '}',
      ].join('\n'),
      side: THREE.DoubleSide,
    })
    const oculusSky = new THREE.Mesh(markShared(new THREE.CircleGeometry(OCULUS_R, 48)), oculusSkyMat)
    oculusSky.rotation.x = Math.PI * 0.5
    oculusSky.position.y = DOME_TOP_Y + 0.06
    hallScene.add(oculusSky)

    // 4 層柔和體積光柱（Volumetric Oculus Shafts，跟隨 sunAz / sunEl 傾斜與變色）
    const oculusShaftPivot = new THREE.Group()
    oculusShaftPivot.position.set(0, DOME_TOP_Y - 0.08, 0)
    hallScene.add(oculusShaftPivot)

    const shaftMat = new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0xfff0c4) },
        uAlpha: { value: 0.16 },
        uTime: { value: 0.0 },
      },
      vertexShader: [
        'varying vec2 vUv;',
        'varying vec3 vNView;',
        'varying vec3 vViewDir;',
        'void main() {',
        '  vUv = uv;',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  vNView = normalize(normalMatrix * normal);',
        '  vViewDir = normalize(-mv.xyz);',
        '  gl_Position = projectionMatrix * mv;',
        '}',
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uColor;',
        'uniform float uAlpha, uTime;',
        'varying vec2 vUv;',
        'varying vec3 vNView, vViewDir;',
        'void main() {',
        '  float edge = pow(abs(dot(normalize(vNView), normalize(vViewDir))), 1.75);',
        '  float vFade = smoothstep(0.02, 0.36, vUv.y) * smoothstep(1.0, 0.72, vUv.y);',
        '  float mote = 0.82 + 0.18 * sin(vUv.x * 18.8495 + uTime * 0.9) * cos(vUv.y * 8.0 - uTime * 0.65);',
        '  float a = edge * vFade * mote * uAlpha * 0.42;',
        '  gl_FragColor = vec4(uColor, a);',
        '}',
      ].join('\n'),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })

    const shaftScales = [0.62, 0.80, 0.96, 1.12]
    const shaftLen = 14.2
    for (let i = 0; i < shaftScales.length; i++) {
      const sc = shaftScales[i]
      const sg = markShared(new THREE.CylinderGeometry(OCULUS_R * 0.84 * sc, OCULUS_R * 1.48 * sc, shaftLen, 32, 1, true))
      sg.translate(0, -shaftLen * 0.5, 0)
      const sm = new THREE.Mesh(sg, shaftMat)
      sm.renderOrder = 4
      oculusShaftPivot.add(sm)
    }

    // ── 雙環巴洛克鍍金水晶大吊燈（18 盞燭台臂＋懸鏈＋水晶稜鏡，開孔讓天窗光柱貫穿）──
    const chandelier = new THREE.Group()
    chandelier.position.y = 9.6
    const outerCR = 4.65
    const innerCR = 2.85

    const cRingOut = new THREE.Mesh(markShared(new THREE.TorusGeometry(outerCR, 0.11, 12, 56)), goldMat)
    cRingOut.rotation.x = Math.PI * 0.5
    cRingOut.position.y = -0.65
    chandelier.add(cRingOut)

    const cRingIn = new THREE.Mesh(markShared(new THREE.TorusGeometry(innerCR, 0.085, 10, 48)), goldMat)
    cRingIn.rotation.x = Math.PI * 0.5
    cRingIn.position.y = 0.55
    chandelier.add(cRingIn)

    // 6 條斜向懸掛鍊條至天窗環內緣＋6 道 S 捲形連接臂
    const strutCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(innerCR, 0.55, 0),
      new THREE.Vector3((innerCR + outerCR) * 0.5, 0.12, 0),
      new THREE.Vector3(outerCR, -0.65, 0),
    ])
    const strutGeo = markShared(createTaperedTubeGeo(strutCurve, 12, 6, () => 0.042, false))
    const chainRodGeo = markShared(new THREE.CylinderGeometry(0.025, 0.025, 5.45, 6))
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2
      const strut = new THREE.Mesh(strutGeo, goldMat)
      strut.rotation.y = a
      chandelier.add(strut)

      const chain = new THREE.Mesh(chainRodGeo, goldMat)
      chain.position.set(Math.cos(a) * ((innerCR + OCULUS_R) * 0.5), 3.18, Math.sin(a) * ((innerCR + OCULUS_R) * 0.5))
      chain.rotation.z = Math.cos(a) * -0.11
      chain.rotation.x = Math.sin(a) * 0.11
      chandelier.add(chain)
    }

    // 18 盞燭台臂（外環 12＋內環 6）＋水晶稜鏡垂飾
    const prismGeo = markShared(new THREE.OctahedronGeometry(0.11, 0))
    prismGeo.scale(0.62, 1.85, 0.62)
    function addChandelierCandle(radius, yPos, ang) {
      const cg = new THREE.Group()
      cg.position.set(Math.cos(ang) * radius, yPos, Math.sin(ang) * radius)
      cg.rotation.y = -ang
      const arm = new THREE.Mesh(markShared(new THREE.BoxGeometry(0.24, 0.045, 0.045)), goldMat)
      arm.position.set(0.12, 0.02, 0)
      cg.add(arm)
      const cup = new THREE.Mesh(sconceCupGeo, goldMat)
      cup.position.set(0.22, 0.07, 0)
      cg.add(cup)
      const stick = new THREE.Mesh(candleStickGeo, candleWaxMat)
      stick.scale.setScalar(0.85)
      stick.position.set(0.22, 0.22, 0)
      cg.add(stick)
      const fl = new THREE.Mesh(flameGeo, lampMat)
      fl.position.set(0.22, 0.34, 0)
      cg.add(fl)
      const drop = new THREE.Mesh(prismGeo, crystalMat)
      drop.position.set(0, -0.26, 0)
      cg.add(drop)
      chandelier.add(cg)
    }
    for (let i = 0; i < 12; i++) addChandelierCandle(outerCR, -0.65, (i / 12) * Math.PI * 2)
    for (let i = 0; i < 6; i++) addChandelierCandle(innerCR, 0.55, (i / 6) * Math.PI * 2 + Math.PI / 6)
    hallScene.add(chandelier)

    // ── 2. 中央環狀群組大型水族箱（y = 0.68..2.68, R_out = 3.65m；內側無乾牆，波塞頓雙腿真實泡水）──
    const RING_R_OUT = 3.65
    const RING_R_IN = 1.68
    const TANK_Y_BOT = 0.68
    const TANK_Y_TOP = 2.68
    const TANK_H = TANK_Y_TOP - TANK_Y_BOT

    const poseidonCenterGroup = new THREE.Group()
    hallScene.add(poseidonCenterGroup)

    // 雙階 Portoro 深色大理石底座＋鍍金雕花環框＋8 根銅柱
    const baseStep1 = new THREE.Mesh(
      markShared(new THREE.CylinderGeometry(RING_R_OUT + 0.56, RING_R_OUT + 0.68, 0.24, 64)),
      portoroMat
    )
    baseStep1.position.y = 0.12
    baseStep1.receiveShadow = true
    poseidonCenterGroup.add(baseStep1)

    const baseDrum = new THREE.Mesh(
      markShared(new THREE.CylinderGeometry(RING_R_OUT + 0.20, RING_R_OUT + 0.32, TANK_Y_BOT - 0.18, 64)),
      portoroMat
    )
    baseDrum.position.y = 0.22 + (TANK_Y_BOT - 0.18) * 0.5
    baseDrum.castShadow = true
    baseDrum.receiveShadow = true
    poseidonCenterGroup.add(baseDrum)

    const baseMoldingMid = new THREE.Mesh(
      markShared(new THREE.TorusGeometry(RING_R_OUT + 0.38, 0.052, 10, 72)),
      goldMat
    )
    baseMoldingMid.rotation.x = Math.PI * 0.5
    baseMoldingMid.position.y = 0.26
    poseidonCenterGroup.add(baseMoldingMid)

    const trimBot = new THREE.Mesh(markShared(new THREE.TorusGeometry(RING_R_OUT + 0.10, 0.095, 12, 72)), goldMat)
    trimBot.rotation.x = Math.PI * 0.5
    trimBot.position.y = TANK_Y_BOT
    poseidonCenterGroup.add(trimBot)

    const trimTop = new THREE.Mesh(markShared(new THREE.TorusGeometry(RING_R_OUT + 0.07, 0.085, 12, 72)), goldMat)
    trimTop.rotation.x = Math.PI * 0.5
    trimTop.position.y = TANK_Y_TOP + 0.02
    trimTop.castShadow = true
    poseidonCenterGroup.add(trimTop)

    // 超白玻璃頂緣淡青綠切角環（Low-Iron Bevel Edge）
    const glassRimRing = new THREE.Mesh(
      markShared(new THREE.TorusGeometry(RING_R_OUT - 0.025, 0.032, 8, 72)),
      bevelEdgeMat
    )
    glassRimRing.rotation.x = Math.PI * 0.5
    glassRimRing.position.y = TANK_Y_TOP - 0.01
    glassRimRing.renderOrder = 7
    poseidonCenterGroup.add(glassRimRing)

    // 8 根雕花銅柱（含上下柱礎/柱頭與中央環節；錯開 π/8 讓正面與四向軸線正對透明曲面玻璃窗）
    const stanchionCollarGeo = markShared(new THREE.CylinderGeometry(0.082, 0.090, 0.085, 12))
    const stanchionRingGeo = markShared(new THREE.TorusGeometry(0.064, 0.022, 8, 14))
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8
      const rx = Math.cos(a) * (RING_R_OUT + 0.04)
      const rz = Math.sin(a) * (RING_R_OUT + 0.04)
      const rib = new THREE.Mesh(markShared(new THREE.CylinderGeometry(0.048, 0.054, TANK_H, 12)), bronzeGoldMat)
      rib.position.set(rx, TANK_Y_BOT + TANK_H * 0.5, rz)
      rib.castShadow = true
      poseidonCenterGroup.add(rib)
      for (const cy of [TANK_Y_BOT + 0.045, TANK_Y_TOP - 0.025]) {
        const col = new THREE.Mesh(stanchionCollarGeo, goldMat)
        col.position.set(rx, cy, rz)
        poseidonCenterGroup.add(col)
      }
      for (const ky of [TANK_Y_BOT + 0.16, TANK_Y_BOT + TANK_H * 0.5, TANK_Y_TOP - 0.14]) {
        const kn = new THREE.Mesh(stanchionRingGeo, goldMat)
        kn.rotation.x = Math.PI * 0.5
        kn.position.set(rx, ky, rz)
        poseidonCenterGroup.add(kn)
      }
    }

    // 環狀魚缸高低起伏沙床（sand PBR + 世界動態焦散 + Snell 折射水下陰影）
    const ringFloorGeo = new THREE.RingGeometry(0.28, RING_R_OUT - 0.05, 96, 24)
    ringFloorGeo.rotateX(-Math.PI * 0.5)
    const rfPos = ringFloorGeo.attributes.position
    for (let i = 0; i < rfPos.count; i++) {
      const x = rfPos.getX(i), z = rfPos.getZ(i)
      const r = Math.hypot(x, z)
      const ang = Math.atan2(z, x)
      const mound = Math.sin(ang * 5.0 + r * 1.4) * 0.06 + Math.cos(ang * 3.0 - r * 2.2) * 0.04
      const innerLift = (1 - smoothstep(0.4, 1.8, r)) * 0.14
      rfPos.setY(i, mound + innerLift)
    }
    ringFloorGeo.computeVertexNormals()
    const ringFloor = new THREE.Mesh(markShared(ringFloorGeo), ringBedMat)
    ringFloor.position.y = TANK_Y_BOT + 0.05
    ringFloor.receiveShadow = true
    poseidonCenterGroup.add(ringFloor)

    // ── 愛琴海沉沒遺蹟礁石、多品種珊瑚、搖曳海草、巨硨磲貝與細石造景（全區位於 r ∈ [1.45, 3.28]，留出正前視窗）──
    const coralPalette = [0xf472b6, 0x38bdf8, 0xfb923c, 0xc084fc]
    const coralMats = coralPalette.map((hex, idx) =>
      makePbrOrFallback(null, { color: hex, roughness: 0.44, metalness: 0.02, envMapIntensity: 0.90 }, {
        causticsKey: 'hall_coral_caust_v2_' + idx,
        caustics: { waterLineY: 2.66, wetBand: 0.22, wetDarken: 0.72, wetRough: 0.22, strength: 1.05, maxDepth: 2.4, scale: 1.85 },
      })
    )
    const tableCoralMat = makePbrOrFallback(null, { color: 0xe879a0, roughness: 0.46, metalness: 0.02, envMapIntensity: 0.85, side: THREE.DoubleSide }, {
      causticsKey: 'hall_table_coral_v1',
      caustics: { waterLineY: 2.66, wetBand: 0.20, wetDarken: 0.70, wetRough: 0.24, strength: 1.1, maxDepth: 2.4, scale: 1.9 },
    })
    const brainCoralMats = [
      makePbrOrFallback(null, { color: 0x2d8a7e, roughness: 0.60, metalness: 0.02 }, {
        causticsKey: 'hall_brain_teal_v1',
        caustics: { waterLineY: 2.66, wetBand: 0.18, wetDarken: 0.74, wetRough: 0.26, strength: 1.1, maxDepth: 2.4, scale: 1.9 },
      }),
      makePbrOrFallback(null, { color: 0xc28a3a, roughness: 0.58, metalness: 0.02 }, {
        causticsKey: 'hall_brain_amber_v1',
        caustics: { waterLineY: 2.66, wetBand: 0.18, wetDarken: 0.74, wetRough: 0.26, strength: 1.1, maxDepth: 2.4, scale: 1.9 },
      }),
    ]
    const hallAmphoraMat = makePbrOrFallback(tex ? tex.seiryu : null, { color: 0xb66c4a, roughness: 0.84, metalness: 0.02 }, {
      causticsKey: 'hall_amphora_v1',
      caustics: { waterLineY: 2.66, wetBand: 0.20, wetDarken: 0.68, wetRough: 0.26, strength: 1.1, maxDepth: 2.4, scale: 1.85 },
    })
    const kelpMat = markShared(new THREE.MeshStandardMaterial({ color: 0x1e6f4a, roughness: 0.48, metalness: 0.02, side: THREE.DoubleSide }))
    if (patches && typeof patches.addPlantSwayPatch === 'function') {
      patches.addPlantSwayPatch(kelpMat, 'hall_kelp_sway_v1', {
        uTime: sharedCaustics.uTime,
        uSwayAmp: { value: 0.16 },
        uPlantH: { value: 1.15 },
        uBaseY: { value: 0.0 },
        uSssCol: { value: new THREE.Color('#6ee7b7') },
        uSssStr: { value: 0.30 },
      })
    }
    const hallAnemoneMat = markShared(new THREE.MeshStandardMaterial({ color: 0x9333ea, emissive: 0xc084fc, emissiveIntensity: 0.26, roughness: 0.38 }))
    if (patches && typeof patches.addPlantSwayPatch === 'function') {
      patches.addPlantSwayPatch(hallAnemoneMat, 'hall_anemone_sway_v1', {
        uTime: sharedCaustics.uTime,
        uSwayAmp: { value: 0.10 },
        uPlantH: { value: 0.45 },
        uBaseY: { value: 0.0 },
        uSssCol: { value: new THREE.Color('#f0abfc') },
        uSssStr: { value: 0.45 },
      })
    }

    // 礁石基礎群＋6 座分叉鹿角珊瑚群落
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.16
      const rr = i % 2 === 0 ? 1.62 : 2.68
      const rockGeo = createSculptedRockGeo(0.30 + (i % 3) * 0.08, 3, i * 2.1 + 0.7, 0.70)
      const rock = new THREE.Mesh(rockGeo, reefMat)
      rock.position.set(Math.cos(a) * rr, TANK_Y_BOT + 0.16, Math.sin(a) * rr)
      rock.rotation.y = a + i * 0.5
      rock.castShadow = true
      rock.receiveShadow = true
      poseidonCenterGroup.add(rock)

      if (i % 2 === 0) {
        const cm = coralMats[(i / 2) % coralMats.length]
        const coralGrp = new THREE.Group()
        coralGrp.position.set(Math.cos(a) * (rr + 0.20), TANK_Y_BOT + 0.14, Math.sin(a) * (rr + 0.20))
        for (let b = 0; b < 5; b++) {
          const ba = (b / 5) * Math.PI * 2 + i * 0.4
          const pMid = new THREE.Vector3(Math.cos(ba) * 0.12, 0.22 + (b % 2) * 0.07, Math.sin(ba) * 0.12)
          const pTop = new THREE.Vector3(Math.cos(ba) * 0.22, 0.44 + (b % 2) * 0.12, Math.sin(ba) * 0.22)
          const brCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), pMid, pTop])
          const branch = new THREE.Mesh(createTaperedTubeGeo(brCurve, 10, 6, (t) => 0.052 * (1 - t * 0.68), true), cm)
          branch.receiveShadow = true
          coralGrp.add(branch)
          // 次級 Y 形分叉
          const fa = ba + (b % 2 ? 0.58 : -0.58)
          const fCurve = new THREE.CatmullRomCurve3([
            pMid,
            new THREE.Vector3(pMid.x + Math.cos(fa) * 0.14, pMid.y + 0.18, pMid.z + Math.sin(fa) * 0.14),
          ])
          const subBr = new THREE.Mesh(createTaperedTubeGeo(fCurve, 7, 5, (t) => 0.030 * (1 - t * 0.65), true), cm)
          subBr.receiveShadow = true
          coralGrp.add(subBr)
        }
        poseidonCenterGroup.add(coralGrp)
      }
    }

    // 2 座半埋傾斜希臘凹槽大理石殘柱（愛琴海神廟遺蹟）
    const makeFlutedDrumGeo = (r, h) => {
      const g = new THREE.CylinderGeometry(r, r * 1.03, h, 36, 4)
      const gp = g.attributes.position
      for (let k = 0; k < gp.count; k++) {
        const vx = gp.getX(k), vz = gp.getZ(k)
        const rad = Math.hypot(vx, vz)
        if (rad > r * 0.65) {
          const ang = Math.atan2(vz, vx)
          const flute = Math.sin(ang * 14.0) * 0.022
          const nr = rad + flute
          gp.setX(k, (vx / rad) * nr)
          gp.setZ(k, (vz / rad) * nr)
        }
      }
      g.computeVertexNormals()
      return markShared(g)
    }
    const drumGeoA = makeFlutedDrumGeo(0.28, 0.72)
    for (const [ra, rr, rx, rz] of [[0.58, 2.48, 0.92, 0.35], [3.72, 2.62, -0.78, 0.42]]) {
      const colDrum = new THREE.Mesh(drumGeoA, statueWetMat)
      colDrum.position.set(Math.cos(ra) * rr, TANK_Y_BOT + 0.18, Math.sin(ra) * rr)
      colDrum.rotation.set(rx, ra, rz)
      colDrum.castShadow = true
      colDrum.receiveShadow = true
      poseidonCenterGroup.add(colDrum)
    }

    // 2 只沉沒雙耳赤陶古希臘陶罐
    const hallAmphoraGeo = markShared(new THREE.LatheGeometry([
      new THREE.Vector2(0.01, 0.0),
      new THREE.Vector2(0.08, 0.04),
      new THREE.Vector2(0.19, 0.18),
      new THREE.Vector2(0.18, 0.30),
      new THREE.Vector2(0.08, 0.40),
      new THREE.Vector2(0.075, 0.48),
      new THREE.Vector2(0.11, 0.52),
      new THREE.Vector2(0.06, 0.49),
    ], 18))
    for (const [aa, rr, ry] of [[2.18, 2.68, 0.4], [5.12, 2.58, 2.1]]) {
      const ag = new THREE.Group()
      ag.position.set(Math.cos(aa) * rr, TANK_Y_BOT + 0.16, Math.sin(aa) * rr)
      ag.rotation.set(0.15, ry, 1.18)
      const pot = new THREE.Mesh(hallAmphoraGeo, hallAmphoraMat)
      pot.castShadow = true; pot.receiveShadow = true
      ag.add(pot)
      for (const sx of [-1, 1]) {
        const hc = new THREE.CatmullRomCurve3([
          new THREE.Vector3(sx * 0.075, 0.46, 0),
          new THREE.Vector3(sx * 0.20, 0.42, 0),
          new THREE.Vector3(sx * 0.17, 0.25, 0),
        ])
        ag.add(new THREE.Mesh(new THREE.TubeGeometry(hc, 10, 0.018, 6, false), hallAmphoraMat))
      }
      poseidonCenterGroup.add(ag)
    }

    // 5 座層疊波浪桌形盤珊瑚（Montipora）
    for (let t = 0; t < 5; t++) {
      const ta = (t / 5) * Math.PI * 2 + 0.85
      const tr = 2.18 + (t % 2) * 0.32
      const tg = new THREE.Group()
      tg.position.set(Math.cos(ta) * tr, TANK_Y_BOT + 0.20, Math.sin(ta) * tr)
      for (let ly = 0; ly < 2; ly++) {
        const pR = ly === 0 ? 0.34 : 0.22
        const dGeo = new THREE.CylinderGeometry(pR, pR * 0.45, 0.06, 24, 1)
        const dp = dGeo.attributes.position
        for (let k = 0; k < dp.count; k++) {
          const vx = dp.getX(k), vz = dp.getZ(k)
          const r = Math.hypot(vx, vz)
          if (r > pR * 0.5) dp.setY(k, dp.getY(k) + Math.sin(Math.atan2(vz, vx) * 7.0 + ly * 1.4) * 0.032)
        }
        dGeo.computeVertexNormals()
        const disc = new THREE.Mesh(dGeo, tableCoralMat)
        disc.position.y = ly * 0.16
        disc.castShadow = true; disc.receiveShadow = true
        tg.add(disc)
      }
      poseidonCenterGroup.add(tg)
    }

    // 4 顆迷宮溝槽腦珊瑚（Brain Coral）
    const makeBrainGeo = (rad) => {
      const g = new THREE.SphereGeometry(rad, 24, 18)
      const gp = g.attributes.position
      for (let k = 0; k < gp.count; k++) {
        const vx = gp.getX(k), vy = gp.getY(k), vz = gp.getZ(k)
        const ridge = Math.sin(vx * 24.0 + Math.sin(vz * 18.0)) * Math.cos(vy * 22.0)
        const sc = 1.0 + ridge * 0.08
        gp.setXYZ(k, vx * sc * 1.08, Math.max(-rad * 0.35, vy * sc * 0.78), vz * sc * 1.08)
      }
      g.computeVertexNormals()
      return g
    }
    for (let b = 0; b < 4; b++) {
      const ba = (b / 4) * Math.PI * 2 + 0.42
      const br = 2.42 + (b % 2) * 0.45
      const bm = new THREE.Mesh(makeBrainGeo(0.22 + (b % 2) * 0.05), brainCoralMats[b % 2])
      bm.position.set(Math.cos(ba) * br, TANK_Y_BOT + 0.14, Math.sin(ba) * br)
      bm.receiveShadow = true
      poseidonCenterGroup.add(bm)
    }

    // 4 朵搖曳海葵
    for (let aIdx = 0; aIdx < 4; aIdx++) {
      const aa = (aIdx / 4) * Math.PI * 2 + 1.18
      const ar = 2.02 + (aIdx % 2) * 0.54
      const ag = new THREE.Group()
      ag.position.set(Math.cos(aa) * ar, TANK_Y_BOT + 0.10, Math.sin(aa) * ar)
      for (let k = 0; k < 12; k++) {
        const ka = (k / 12) * Math.PI * 2
        const tc = new THREE.CatmullRomCurve3([
          new THREE.Vector3(Math.cos(ka) * 0.08, 0, Math.sin(ka) * 0.08),
          new THREE.Vector3(Math.cos(ka) * 0.16, 0.22, Math.sin(ka) * 0.16),
          new THREE.Vector3(Math.cos(ka + 0.18) * 0.22, 0.38 + (k % 3) * 0.06, Math.sin(ka + 0.18) * 0.22),
        ])
        ag.add(new THREE.Mesh(createTaperedTubeGeo(tc, 7, 5, (t) => 0.025 * (1 - t * 0.58), true), hallAnemoneMat))
      }
      poseidonCenterGroup.add(ag)
    }

    // 8 叢搖曳長葉海帶／水蘭（刻意避開 +Z 正前方觀賞軸線，讓波塞頓雙腿清晰無遮蔽）
    const kelpAngles = [0.22, 0.78, 2.38, 2.95, 3.55, 4.18, 4.82, 5.58]
    for (let ki = 0; ki < kelpAngles.length; ki++) {
      const ka = kelpAngles[ki]
      const kr = 2.25 + (ki % 3) * 0.30
      const kg = new THREE.Group()
      kg.position.set(Math.cos(ka) * kr, TANK_Y_BOT + 0.06, Math.sin(ka) * kr)
      for (let bl = 0; bl < 5; bl++) {
        const bh = 0.85 + (bl % 3) * 0.24
        const bg = new THREE.PlaneGeometry(0.11, bh, 2, 10)
        bg.translate(0, bh * 0.5, 0)
        const bp = bg.attributes.position
        for (let v = 0; v < bp.count; v++) {
          const ly = bp.getY(v)
          const f = ly / bh
          bp.setX(v, bp.getX(v) * (1.0 - f * 0.45))
          bp.setZ(v, Math.sin(f * Math.PI * 2.5 + bl) * 0.06 * f)
        }
        bg.computeVertexNormals()
        const blade = new THREE.Mesh(bg, kelpMat)
        blade.rotation.y = (bl / 5) * Math.PI * 2 + ki * 0.5
        blade.position.set(Math.cos(bl * 1.4) * 0.08, 0, Math.sin(bl * 1.4) * 0.08)
        kg.add(blade)
      }
      poseidonCenterGroup.add(kg)
    }

    // 3 顆巨硨磲貝＋發光小珍珠
    const clamPearlMat = markShared(new THREE.MeshPhysicalMaterial({ color: 0xfff8e8, emissive: 0xffe6a8, emissiveIntensity: 0.55, roughness: 0.12, metalness: 0.15 }))
    for (let c = 0; c < 3; c++) {
      const ca = c * 2.08 + 1.02
      const cr = 2.86
      const cg = new THREE.Group()
      cg.position.set(Math.cos(ca) * cr, TANK_Y_BOT + 0.09, Math.sin(ca) * cr)
      cg.rotation.y = -ca + Math.PI * 0.5
      for (const sgn of [-1, 1]) {
        const shell = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), statueWetMat)
        shell.scale.set(1.25, 0.55, 0.90)
        shell.rotation.x = sgn > 0 ? 0.55 : Math.PI - 0.18
        cg.add(shell)
      }
      const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), clamPearlMat)
      pearl.position.set(0, 0.09, 0.02)
      cg.add(pearl)
      poseidonCenterGroup.add(cg)
    }

    // 外圈雙面壁厚感超白玻璃牆（僅於 R_out = 3.65m 形成內外壁厚，不阻隔中央水體與波塞頓雙腿）
    const waterWall = new THREE.Mesh(
      markShared(new THREE.CylinderGeometry(RING_R_OUT, RING_R_OUT, TANK_H - 0.04, 72, 1, true)),
      ringGlassMat
    )
    waterWall.position.y = TANK_Y_BOT + TANK_H * 0.5
    waterWall.renderOrder = 6
    poseidonCenterGroup.add(waterWall)

    const innerGlassWall = new THREE.Mesh(
      markShared(new THREE.CylinderGeometry(RING_R_OUT - 0.048, RING_R_OUT - 0.048, TANK_H - 0.04, 72, 1, true)),
      ringGlassMat
    )
    innerGlassWall.position.y = TANK_Y_BOT + TANK_H * 0.5
    innerGlassWall.renderOrder = 5
    poseidonCenterGroup.add(innerGlassWall)

    // 水體內部體積青藍散射柱（Water Depth Tint Haze + 波塞頓順光陰影尾流）
    const volWaterMat = new THREE.ShaderMaterial({
      uniforms: {
        uTint: { value: new THREE.Color(0x2899b8) },
        uSunDir: sharedCaustics.uSunDir,
      },
      vertexShader: [
        'varying vec2 vUv;',
        'varying vec3 vNView;',
        'varying vec3 vViewDir;',
        'varying vec3 vWorld;',
        'void main() {',
        '  vUv = uv;',
        '  vec4 wp = modelMatrix * vec4(position, 1.0);',
        '  vWorld = wp.xyz;',
        '  vec4 mv = viewMatrix * wp;',
        '  vNView = normalize(normalMatrix * normal);',
        '  vViewDir = normalize(-mv.xyz);',
        '  gl_Position = projectionMatrix * mv;',
        '}',
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uTint, uSunDir;',
        'varying vec2 vUv;',
        'varying vec3 vNView, vViewDir, vWorld;',
        'void main() {',
        '  float edge = pow(1.0 - abs(dot(normalize(vNView), normalize(vViewDir))), 2.1);',
        '  float depth = mix(1.0, 0.42, vUv.y);',
        '  vec2 sDir = -normalize(uSunDir.xz + vec2(1e-5));',
        '  float wake = smoothstep(0.15, 0.75, dot(normalize(vWorld.xz + vec2(1e-5)), sDir));',
        '  vec3 col = mix(uTint * 1.15, uTint * 0.28, wake);',
        '  float a = mix(clamp(0.04 + depth * 0.05 + edge * 0.07, 0.04, 0.14), clamp(0.10 + depth * 0.08 + edge * 0.08, 0.10, 0.22), wake);',
        '  gl_FragColor = vec4(col, a);',
        '}',
      ].join('\n'),
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
    })
    const volWaterCyl = new THREE.Mesh(
      markShared(new THREE.CylinderGeometry(RING_R_OUT - 0.07, RING_R_OUT - 0.07, TANK_H - 0.06, 72, 1, true)),
      volWaterMat
    )
    volWaterCyl.position.y = TANK_Y_BOT + TANK_H * 0.5
    volWaterCyl.renderOrder = 2
    poseidonCenterGroup.add(volWaterCyl)

    // 波動環狀水面半月板（受天光真實陰影 + 雙向 Snell's Window 物理光學）
    const ringWaterMat = patches && typeof patches.makeWaterSurfaceMat === 'function'
      ? markShared(patches.makeWaterSurfaceMat(THREE, sharedCaustics, { color: 0x52c8e8, skyColor: 0xfff5de, key: 'hall_water_surface_shadow_v1' }))
      : markShared(new THREE.MeshStandardMaterial({ color: 0x52c8e8, transparent: true, opacity: 0.26, depthWrite: false, side: THREE.DoubleSide }))
    const ringWaterUniforms = (ringWaterMat.userData && ringWaterMat.userData.waterUniforms) || {
      uCol: { value: new THREE.Color(0x52c8e8) },
      uSkyCol: { value: new THREE.Color(0xfff5de) },
      uCamPos: { value: new THREE.Vector3(0, 4.5, 14.2) },
    }
    const waterSurfaceRing = new THREE.Mesh(
      markShared(new THREE.RingGeometry(0.28, RING_R_OUT - 0.04, 96, 24)),
      ringWaterMat
    )
    waterSurfaceRing.rotation.x = -Math.PI * 0.5
    waterSurfaceRing.position.y = TANK_Y_TOP - 0.04
    waterSurfaceRing.receiveShadow = true
    waterSurfaceRing.renderOrder = 4
    poseidonCenterGroup.add(waterSurfaceRing)

    // ── 3. 中央主視覺：海神波塞頓古典大理石巨像（解剖肌肉雕刻 + 浸水小腿焦散 + 鎏金三叉戟）──
    const poseidon = new THREE.Group()

    // 中央浸水礁石踏台＋巴洛克海浪捲紋基座（y = 0.68..1.26，讓雙足穩踏礁石頂面）
    const mainPlinthRock = new THREE.Mesh(createSculptedRockGeo(1.12, 3, 4.2, 0.36), reefMat)
    mainPlinthRock.position.y = TANK_Y_BOT + 0.20
    poseidon.add(mainPlinthRock)

    for (let w = 0; w < 6; w++) {
      const wa = (w / 6) * Math.PI * 2 + 0.2
      const waveCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(wa) * 1.12, TANK_Y_BOT + 0.12, Math.sin(wa) * 1.12),
        new THREE.Vector3(Math.cos(wa + 0.28) * 0.88, TANK_Y_BOT + 0.40, Math.sin(wa + 0.28) * 0.88),
        new THREE.Vector3(Math.cos(wa + 0.48) * 0.72, TANK_Y_BOT + 0.54, Math.sin(wa + 0.48) * 0.72),
      ])
      const scroll = new THREE.Mesh(createTaperedTubeGeo(waveCurve, 12, 8, (t) => 0.14 * (1 - t * 0.55), true), statueWetMat)
      poseidon.add(scroll)
    }

    // 浸水雙足與解剖雕塑小腿（足背、腳踝、脛骨前稜、腓腸肌雙肚、膝蓋，真實浸沒於 y = 1.18..2.66）
    function buildSculptedLeg(side) {
      const lg = new THREE.Group()
      // 腳掌＋足背拱起
      const footGeo = new THREE.SphereGeometry(0.24, 16, 12)
      const fp = footGeo.attributes.position
      for (let i = 0; i < fp.count; i++) {
        let fx = fp.getX(i), fy = fp.getY(i), fz = fp.getZ(i)
        fx *= 0.70
        fy = fy < 0 ? fy * 0.22 : fy * 0.52 + Math.max(0, -fz) * 0.15
        fz *= 1.55
        if (fz > 0.18) fy *= 0.78
        fp.setXYZ(i, fx, fy, fz)
      }
      footGeo.computeVertexNormals()
      const foot = new THREE.Mesh(footGeo, statueWetMat)
      foot.position.set(0, 0.06, 0.12)
      lg.add(foot)

      // 小腿至膝上（y = 0.08..1.65 relative -> world y = 1.24..2.81）
      const legGeo = new THREE.CylinderGeometry(0.26, 0.14, 1.58, 24, 18)
      legGeo.translate(0, 0.85, 0)
      const lp = legGeo.attributes.position
      for (let i = 0; i < lp.count; i++) {
        const vx = lp.getX(i), vy = lp.getY(i), vz = lp.getZ(i)
        const v = Math.max(0, Math.min(1, (vy - 0.06) / 1.58))
        const ang = Math.atan2(vx, vz) // 0 = front (+Z), PI = back (-Z)
        const r = Math.hypot(vx, vz) || 1
        // 腓腸肌隆起（小腿肚中上段後方）與脛骨前緣、腳踝內外髁、膝蓋骨
        const calfBelly = Math.exp(-Math.pow((v - 0.56) / 0.22, 2)) * Math.max(0, -Math.cos(ang)) * (0.068 + 0.025 * Math.cos(ang * 2.0))
        const shinCrest = Math.exp(-Math.pow((v - 0.45) / 0.28, 2)) * Math.pow(Math.max(0, Math.cos(ang)), 3) * 0.032
        const kneeCap = Math.exp(-Math.pow((v - 0.86) / 0.10, 2)) * Math.max(0, Math.cos(ang)) * 0.048
        const ankleFlare = Math.exp(-Math.pow((v - 0.08) / 0.07, 2)) * Math.abs(Math.sin(ang)) * 0.025
        const nr = r + calfBelly + shinCrest + kneeCap + ankleFlare
        lp.setXYZ(i, (vx / r) * nr, vy, (vz / r) * nr)
      }
      legGeo.computeVertexNormals()
      const calf = new THREE.Mesh(legGeo, statueWetMat)
      calf.castShadow = true; calf.receiveShadow = true
      lg.add(calf)
      return lg
    }

    const leftLeg = buildSculptedLeg(-1)
    leftLeg.position.set(-0.40, TANK_Y_BOT + 0.54, 0.16)
    leftLeg.rotation.set(0.06, 0.12, 0.04)
    poseidon.add(leftLeg)

    const rightLeg = buildSculptedLeg(1)
    rightLeg.position.set(0.40, TANK_Y_BOT + 0.54, -0.10)
    rightLeg.rotation.set(-0.06, -0.14, -0.04)
    poseidon.add(rightLeg)

    // 古典深褶皺海神長裙（y = 2.66..4.08，底部略微浸水承接水線濕潤感＋垂直衣褶起伏）
    const skirtGeo = new THREE.CylinderGeometry(0.66, 0.94, 1.44, 56, 18)
    skirtGeo.translate(0, 0.72, 0)
    const skPos = skirtGeo.attributes.position
    for (let i = 0; i < skPos.count; i++) {
      const vx = skPos.getX(i), vy = skPos.getY(i), vz = skPos.getZ(i)
      const v = Math.max(0, Math.min(1, vy / 1.44))
      const ang = Math.atan2(vx, vz)
      const r = Math.hypot(vx, vz) || 1
      const rawFold = Math.cos(ang * 14 + v * 1.1)
      const foldRidge = Math.sign(rawFold) * Math.pow(Math.abs(rawFold), 0.72)
      const fold1 = foldRidge * (0.068 * (1 - v * 0.48))
      const fold2 = Math.sin(ang * 7 - v * 1.8) * (0.036 * (1 - v * 0.42))
      const hemWave = (1 - smoothstep(0.0, 0.25, v)) * Math.cos(ang * 14) * 0.024
      const swayBack = -Math.sin(v * Math.PI) * 0.06
      const nr = r + fold1 + fold2 + hemWave
      skPos.setXYZ(i, (vx / r) * nr, vy, (vz / r) * nr * 0.76 + swayBack)
    }
    skirtGeo.computeVertexNormals()
    const skirt = new THREE.Mesh(skirtGeo, statueWetMat)
    skirt.position.set(0, 2.66, 0)
    skirt.castShadow = true; skirt.receiveShadow = true
    poseidon.add(skirt)

    const belt = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.068, 12, 32), bronzeGoldMat)
    belt.rotation.x = Math.PI * 0.5
    belt.scale.set(1.06, 0.78, 1)
    belt.position.set(0, 4.05, 0)
    poseidon.add(belt)
    const beltBuckle = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 1), bronzeGoldMat)
    beltBuckle.scale.set(1.2, 0.9, 0.45)
    beltBuckle.position.set(0, 4.05, 0.51)
    poseidon.add(beltBuckle)

    // 高精細英雄解剖軀幹（胸大肌、鎖骨、肋弓、六塊腹肌、背闊肌與脊柱溝，y = 4.02..5.90）
    const torsoGeo = new THREE.CylinderGeometry(0.68, 0.56, 1.88, 36, 26)
    torsoGeo.translate(0, 0.94, 0)
    const tPos = torsoGeo.attributes.position
    for (let i = 0; i < tPos.count; i++) {
      let vx = tPos.getX(i), vy = tPos.getY(i), vz = tPos.getZ(i)
      const v = Math.max(0, Math.min(1, vy / 1.88)) // 0 = waist, 1 = shoulder/neck base
      const ang = Math.atan2(vx, vz) // 0 = chest (+Z), +-PI = back (-Z)
      const sinA = Math.sin(ang), cosA = Math.cos(ang)

      // 英雄倒三角 V 型輪廓（腰細、胸廓寬、斜方肌收至頸根）
      let latScale = 1.0
      if (v < 0.25) latScale = 0.92 + v * 0.35
      else if (v < 0.78) latScale = 1.01 + smoothstep(0.25, 0.78, v) * 0.36
      else latScale = 1.37 - smoothstep(0.78, 1.0, v) * 0.95

      let depthScale = 0.68 + smoothstep(0.3, 0.75, v) * 0.10 - smoothstep(0.84, 1.0, v) * 0.32
      let nx = vx * latScale
      let nz = vz * depthScale

      // 胸大肌（Pectorals）與胸骨溝
      const pecV = Math.exp(-Math.pow((v - 0.67) / 0.13, 2))
      const pecSide = smoothstep(0.06, 0.35, Math.abs(sinA)) * Math.max(0, cosA)
      const pecPuff = pecV * pecSide * 0.12
      const sternalCleft = pecV * Math.exp(-Math.pow(sinA / 0.14, 2)) * Math.max(0, cosA) * 0.045

      // 鎖骨（Clavicle）
      const clavV = Math.exp(-Math.pow((v - 0.84) / 0.035, 2)) * Math.max(0, cosA) * smoothstep(0.08, 0.7, Math.abs(sinA)) * 0.032

      // 六塊腹肌（Rectus abdominis）與腹斜肌
      const absV = smoothstep(0.08, 0.22, v) * (1 - smoothstep(0.48, 0.60, v))
      const absBlocks = Math.pow(Math.max(0, Math.sin((v - 0.10) * Math.PI * 6.8)), 0.7) * Math.exp(-Math.pow(sinA / 0.38, 2)) * (1 - Math.exp(-Math.pow(sinA / 0.08, 2)) * 0.75) * Math.max(0, cosA)
      const absPuff = absV * absBlocks * 0.048

      // 背闊肌與脊柱溝
      const backMask = Math.max(0, -cosA)
      const spineFurrow = backMask * Math.exp(-Math.pow(sinA / 0.14, 2)) * smoothstep(0.1, 0.85, v) * 0.045
      const latBack = backMask * Math.exp(-Math.pow((v - 0.62) / 0.22, 2)) * smoothstep(0.15, 0.65, Math.abs(sinA)) * 0.065

      const radialPush = pecPuff - sternalCleft + clavV + absPuff - spineFurrow + latBack
      const r2 = Math.hypot(nx, nz) || 1
      nx += (nx / r2) * radialPush
      nz += (nz / r2) * radialPush
      tPos.setXYZ(i, nx, vy, nz)
    }
    torsoGeo.computeVertexNormals()
    const torso = new THREE.Mesh(torsoGeo, statueDryMat)
    torso.position.set(0, 4.02, 0)
    torso.castShadow = true; torso.receiveShadow = true
    poseidon.add(torso)

    // 斜披肩帶＋巴洛克飛揚披風（多道深凹摺皺自由曲面網格）
    const sashCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.78, 5.56, 0.16),
      new THREE.Vector3(-0.24, 5.14, 0.56),
      new THREE.Vector3(0.46, 4.44, 0.44),
      new THREE.Vector3(0.68, 3.88, -0.22),
    ])
    poseidon.add(new THREE.Mesh(createTaperedTubeGeo(sashCurve, 22, 10, (t) => 0.14 + Math.sin(t * Math.PI) * 0.04, true), statueDryMat))

    const capeGeo = new THREE.PlaneGeometry(2.55, 3.15, 28, 22)
    const cp = capeGeo.attributes.position
    for (let i = 0; i < cp.count; i++) {
      const u = cp.getX(i) / 1.275 // -1..1
      const v = Math.max(0, Math.min(1, (cp.getY(i) + 1.575) / 3.15)) // 0 (bottom) .. 1 (shoulder top)
      const invV = Math.max(0, 1 - v)
      const width = 0.65 + invV * 0.72
      const x = u * width + invV * 0.22 * Math.sin(v * 2.2)
      const y = 2.60 + v * 2.98 - u * u * 0.18 * invV
      const deepFold = Math.sin(u * Math.PI * 3.5 + invV * 1.4) * (0.18 + invV * 0.16)
      const billow = -0.48 - Math.pow(invV, 0.85) * 0.85 - Math.abs(u) * 0.26 + deepFold
      cp.setXYZ(i, x, y, billow)
    }
    capeGeo.computeVertexNormals()
    const cape = new THREE.Mesh(capeGeo, statueDryMat)
    cape.castShadow = true; cape.receiveShadow = true
    poseidon.add(cape)

    // 頸部、希臘古典頭像（眉弓、眼窩、鼻樑、微張唇）、分束捲曲長鬚、飄逸捲髮與七芒海神王冠
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.25, 0.44, 16), statueDryMat)
    neck.position.set(0, 5.92, 0.02)
    poseidon.add(neck)

    const headGeo = new THREE.SphereGeometry(0.42, 36, 28)
    const hp = headGeo.attributes.position
    for (let i = 0; i < hp.count; i++) {
      let x = hp.getX(i), y = hp.getY(i), z = hp.getZ(i)
      x *= 0.86; y *= 1.14; z *= 0.96
      if (z > 0.16) {
        // 顴骨、深邃眉弓、眼窩陰影對比、高挺希臘直鼻樑與雙唇雕刻
        const eyeY = y - 0.055
        const eyeDistL = Math.hypot(x + 0.132, eyeY)
        const eyeDistR = Math.hypot(x - 0.132, eyeY)
        const minEyeDist = Math.min(eyeDistL, eyeDistR)
        const socket = Math.exp(-Math.pow(minEyeDist / 0.072, 2)) * 0.068
        const eyeball = Math.exp(-Math.pow(minEyeDist / 0.032, 2)) * 0.024
        const brow = Math.exp(-Math.pow((y - 0.132) / 0.034, 2)) * smoothstep(0.27, 0.035, Math.abs(x)) * 0.058
        const cheek = Math.exp(-Math.pow((y + 0.03) / 0.055, 2)) * Math.exp(-Math.pow((Math.abs(x) - 0.17) / 0.055, 2)) * 0.034
        const noseBridge = Math.exp(-Math.pow(x / 0.038, 2)) * smoothstep(0.16, 0.03, Math.abs(y - 0.015)) * 0.115
        const noseTip = Math.exp(-Math.pow(x / 0.036, 2)) * Math.exp(-Math.pow((y + 0.065) / 0.035, 2)) * 0.042
        const lips = Math.exp(-Math.pow((y + 0.155) / 0.032, 2)) * Math.exp(-Math.pow(x / 0.105, 2)) * 0.034
        z += brow + cheek + noseBridge + noseTip + lips + eyeball - socket
      }
      hp.setXYZ(i, x, y, z)
    }
    headGeo.computeVertexNormals()
    const head = new THREE.Mesh(headGeo, statueDryMat)
    head.position.set(0, 6.38, 0.06)
    head.castShadow = true
    poseidon.add(head)

    // 多束捲曲分層長鬚（11 束漸細渦卷 TubeGeometry）
    for (let b = 0; b < 11; b++) {
      const frac = (b - 5) / 5
      const bx = frac * 0.24
      const bz = 0.36 - Math.abs(frac) * 0.10
      const len = 0.48 - Math.abs(frac) * 0.16
      const beardCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(bx, 6.18, bz),
        new THREE.Vector3(bx * 1.15 + Math.sin(b * 1.7) * 0.04, 6.18 - len * 0.45, bz + 0.06),
        new THREE.Vector3(bx * 0.95 - Math.cos(b * 2.1) * 0.05, 6.18 - len * 0.85, bz + 0.02),
        new THREE.Vector3(bx * 0.85 + Math.sin(b) * 0.06, 6.18 - len, bz - 0.04),
      ])
      const lock = new THREE.Mesh(createTaperedTubeGeo(beardCurve, 12, 7, (t) => 0.055 * (1 - t * 0.72), true), statueDryMat)
      poseidon.add(lock)
    }

    // 向後飄逸捲髮束（14 束立體捲髮）
    for (let h = 0; h < 14; h++) {
      const a = Math.PI * 0.62 + (h / 13) * Math.PI * 1.76
      const sx = Math.sin(a) * 0.34, sz = Math.cos(a) * 0.34 + 0.02
      const sy = 6.56 - Math.abs(h - 6.5) * 0.03
      const hairCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx * 0.86, sy, sz * 0.86),
        new THREE.Vector3(sx * 1.18, sy - 0.14, sz * 1.16 - 0.10),
        new THREE.Vector3(sx * 1.32, sy - 0.38, sz * 1.25 - 0.24),
      ])
      const hLock = new THREE.Mesh(createTaperedTubeGeo(hairCurve, 10, 7, (t) => 0.088 * (1 - t * 0.62), true), statueDryMat)
      poseidon.add(hLock)
    }

    // 七芒海神鎏金王冠（ormoluGold PBR）
    const crownBand = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.05, 10, 28), bronzeGoldMat)
    crownBand.rotation.x = Math.PI * 0.5 - 0.12
    crownBand.position.set(0, 6.72, 0.03)
    poseidon.add(crownBand)
    for (let s = 0; s < 7; s++) {
      const sa = -Math.PI * 0.52 + (s / 6) * Math.PI * 1.04
      const spH = s === 3 ? 0.38 : s === 2 || s === 4 ? 0.30 : 0.22
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.042, spH, 8), bronzeGoldMat)
      spike.position.set(Math.sin(sa) * 0.38, 6.78 + spH * 0.45, Math.cos(sa) * 0.36 + 0.03)
      spike.rotation.z = -Math.sin(sa) * 0.25
      spike.rotation.x = Math.cos(sa) * 0.18
      poseidon.add(spike)
    }

    // 變半徑肌肉手臂（肩部三角肌球形過渡＋緩和曲率去折扁＋肘關節球形過渡＋手掌指節）
    const shoulderGeo = new THREE.SphereGeometry(0.215, 16, 12)
    const elbowGeo = new THREE.SphereGeometry(0.155, 14, 10)

    const rShoulder = new THREE.Mesh(shoulderGeo, statueDryMat)
    rShoulder.scale.set(1.12, 1.05, 0.92)
    rShoulder.position.set(0.80, 5.55, 0.03)
    rShoulder.castShadow = true
    poseidon.add(rShoulder)

    const rArmCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.76, 5.54, 0.02),
      new THREE.Vector3(1.10, 5.42, 0.10),
      new THREE.Vector3(1.38, 5.44, 0.24),
      new THREE.Vector3(1.54, 5.76, 0.34),
    ])
    const rArm = new THREE.Mesh(
      createTaperedTubeGeo(rArmCurve, 26, 14, (t) => 0.185 - t * 0.075 + Math.sin(t * Math.PI) * 0.018, true),
      statueDryMat
    )
    rArm.castShadow = true
    poseidon.add(rArm)

    const rElbow = new THREE.Mesh(elbowGeo, statueDryMat)
    rElbow.position.set(1.36, 5.44, 0.24)
    poseidon.add(rElbow)

    // 右手握柄掌指
    const rHandGrp = new THREE.Group()
    rHandGrp.position.set(1.54, 5.76, 0.34)
    const rPalm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.16), statueDryMat)
    rHandGrp.add(rPalm)
    for (let f = 0; f < 4; f++) {
      const finger = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.024, 6, 10, Math.PI * 1.25), statueDryMat)
      finger.rotation.x = Math.PI * 0.5
      finger.position.set(0.02, -0.055 + f * 0.038, 0.02)
      rHandGrp.add(finger)
    }
    poseidon.add(rHandGrp)

    const lShoulder = new THREE.Mesh(shoulderGeo, statueDryMat)
    lShoulder.scale.set(1.12, 1.05, 0.92)
    lShoulder.position.set(-0.80, 5.55, 0.03)
    lShoulder.castShadow = true
    poseidon.add(lShoulder)

    const lArmCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.76, 5.54, 0.02),
      new THREE.Vector3(-1.12, 5.22, 0.16),
      new THREE.Vector3(-1.30, 4.84, 0.32),
      new THREE.Vector3(-1.16, 4.50, 0.48),
    ])
    const lArm = new THREE.Mesh(
      createTaperedTubeGeo(lArmCurve, 26, 14, (t) => 0.185 - t * 0.075 + Math.sin(t * Math.PI) * 0.018, true),
      statueDryMat
    )
    lArm.castShadow = true
    poseidon.add(lArm)

    const lElbow = new THREE.Mesh(elbowGeo, statueDryMat)
    lElbow.scale.set(1.0, 1.10, 1.0)
    lElbow.position.set(-1.26, 4.86, 0.30)
    poseidon.add(lElbow)

    const lHandGrp = new THREE.Group()
    lHandGrp.position.set(-1.16, 4.50, 0.48)
    lHandGrp.rotation.set(0.32, 0.28, 0.22)
    const lPalmGeo = new THREE.SphereGeometry(0.105, 14, 10)
    lPalmGeo.scale(0.85, 0.36, 0.96)
    const lPalm = new THREE.Mesh(lPalmGeo, statueDryMat)
    lPalm.position.set(0, 0, 0.05)
    lHandGrp.add(lPalm)
    const lThumbCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.06, 0.0, 0.02),
      new THREE.Vector3(0.12, -0.02, 0.07),
      new THREE.Vector3(0.15, -0.04, 0.13),
    ])
    lHandGrp.add(new THREE.Mesh(createTaperedTubeGeo(lThumbCurve, 8, 6, (t) => 0.025 * (1 - t * 0.45), true), statueDryMat))
    const fingerSpecs = [
      { x0: 0.052, splay: 0.032, len: 0.13, drop: -0.02 },
      { x0: 0.018, splay: 0.008, len: 0.145, drop: -0.015 },
      { x0: -0.018, splay: -0.014, len: 0.135, drop: -0.02 },
      { x0: -0.052, splay: -0.036, len: 0.108, drop: -0.028 },
    ]
    for (let f = 0; f < fingerSpecs.length; f++) {
      const fs = fingerSpecs[f]
      const fCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(fs.x0, 0.005, 0.11),
        new THREE.Vector3(fs.x0 + fs.splay * 0.5, 0.012, 0.11 + fs.len * 0.52),
        new THREE.Vector3(fs.x0 + fs.splay, fs.drop, 0.11 + fs.len),
      ])
      lHandGrp.add(new THREE.Mesh(createTaperedTubeGeo(fCurve, 8, 6, (t) => 0.021 * (1 - t * 0.45), true), statueDryMat))
    }
    poseidon.add(lHandGrp)

    // 古銅鎏金三叉戟（螺旋節環長柄＋新月橫樑＋帶倒鉤三矛頭，ormoluGold PBR）
    const trident = new THREE.Group()
    trident.position.set(1.54, 5.76, 0.34)
    trident.rotation.z = -0.05
    const tridentShaftLen = 5.75
    const trShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.058, tridentShaftLen, 16), bronzeGoldMat)
    trShaft.position.y = -0.95
    trShaft.castShadow = true
    trident.add(trShaft)
    for (const ny of [-2.4, -0.6, 0.5, 1.82]) {
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.025, 8, 16), goldMat)
      collar.rotation.x = Math.PI * 0.5
      collar.position.y = ny
      trident.add(collar)
    }
    const crossBar = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.052, 10, 22, Math.PI), bronzeGoldMat)
    crossBar.rotation.z = Math.PI
    crossBar.position.y = 2.02
    trident.add(crossBar)
    // 兩端捲曲浪渦
    for (const sx of [-1, 1]) {
      const tipScroll = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.028, 8, 14, Math.PI * 1.4), goldMat)
      tipScroll.position.set(sx * 0.47, 2.04, 0)
      tipScroll.rotation.z = sx > 0 ? 0.3 : Math.PI - 0.3
      trident.add(tipScroll)
    }
    // 三矛頭（中央矛頭＋兩側帶倒鉤側矛）
    for (const px of [-0.42, 0, 0.42]) {
      const pH = px === 0 ? 0.98 : 0.72
      const prong = new THREE.Mesh(new THREE.ConeGeometry(px === 0 ? 0.082 : 0.068, pH, 4), bronzeGoldMat)
      prong.position.set(px, px === 0 ? 2.46 : 2.28, 0)
      prong.rotation.y = Math.PI * 0.25
      trident.add(prong)
      // 倒鉤翼片
      const barb = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.18, 4), goldMat)
      barb.position.set(px, px === 0 ? 2.08 : 2.00, 0)
      barb.rotation.z = Math.PI
      barb.rotation.y = Math.PI * 0.25
      trident.add(barb)
    }
    poseidon.add(trident)
    poseidon.visible = false
    poseidonCenterGroup.add(poseidon)

    // ── 載入 Meshy AI 高精度波塞頓大理石雕塑 (.bin Binary glTF 2.0，附 4 張 PBR 貼圖) ──
    const poseidonGlbHolder = new THREE.Group()
    poseidonCenterGroup.add(poseidonGlbHolder)
    ;(async () => {
      try {
        const mod = await import('/api/arcade/assets/jsm/loaders/GLTFLoader.js')
        const GLTFLoader = mod.GLTFLoader || mod.default
        if (!GLTFLoader) {
          poseidon.visible = true
          return
        }
        const loader = new GLTFLoader()
        loader.load(
          '/api/arcade/assets/aquarium/poseidon',
          (gltf) => {
            const root = gltf.scene || (gltf.scenes && gltf.scenes[0])
            if (!root) {
              poseidon.visible = true
              return
            }
            const pedNode = root.getObjectByName && root.getObjectByName('MarblePedestal')
            if (pedNode && pedNode.parent) pedNode.parent.remove(pedNode)
            const box = new THREE.Box3().setFromObject(root)
            const size = new THREE.Vector3()
            box.getSize(size)
            const targetH = 7.45
            const s = size.y > 0.01 ? targetH / size.y : 1.0
            root.scale.setScalar(s)
            box.setFromObject(root)
            const center = new THREE.Vector3()
            box.getCenter(center)
            root.position.x -= center.x
            root.position.z -= center.z
            // 底部海浪與海豚基座貼入環狀魚缸水底，讓小腿至腳底真實浸沒水中
            root.position.y += (TANK_Y_BOT + 0.02) - box.min.y
            let matPatchIdx = 0
            root.traverse((obj) => {
              if (obj.isMesh) {
                obj.castShadow = true
                obj.receiveShadow = true
                if (obj.material) {
                  const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
                  for (let mi = 0; mi < mats.length; mi++) {
                    const mt = mats[mi]
                    if (mt.isMeshStandardMaterial) {
                      mt.envMapIntensity = 1.05
                      mt.roughness = Math.min(0.68, Math.max(0.32, mt.roughness || 0.48))
                      if (patches && typeof patches.addSubmergedStatuePatch === 'function') {
                        patches.addSubmergedStatuePatch(mt, 'meshy_poseidon_wet_' + (matPatchIdx++), sharedCaustics, { waterLineY: 2.64 })
                      }
                      mt.needsUpdate = true
                    }
                  }
                }
              }
            })
            poseidonGlbHolder.add(root)
            poseidon.visible = false
          },
          undefined,
          () => {
            // 載入失敗自動顯示程序化 fallback 雕塑
            poseidon.visible = true
          }
        )
      } catch {
        poseidon.visible = true
      }
    })()

    // ── 4. 環狀大魚缸內 360° 雙層氣泡幕＋群組魚群＋下沉飼料 ──
    const HALL_BUBBLES = 96
    const bGeo = markShared(new THREE.SphereGeometry(0.038, 8, 6))
    const bMat = markShared(new THREE.MeshPhysicalMaterial({
      color: 0xe8fcff,
      transparent: true,
      opacity: 0.58,
      roughness: 0.05,
      metalness: 0.05,
      clearcoat: 1.0,
      envMapIntensity: 1.6,
    }))
    const bIM = new THREE.InstancedMesh(bGeo, bMat, HALL_BUBBLES)
    const bData = []
    const tmpObj = new THREE.Object3D()
    for (let i = 0; i < HALL_BUBBLES; i++) {
      bData.push({
        ang: (i / HALL_BUBBLES) * Math.PI * 2 + (i % 7) * 0.11,
        rad: RING_R_IN + 0.22 + ((i * 37) % 100) / 100 * (RING_R_OUT - RING_R_IN - 0.50),
        y: TANK_Y_BOT + 0.12 + ((i * 53) % 100) / 100 * (TANK_H - 0.24),
        spd: 0.42 + (i % 5) * 0.14,
        sz: i % 3 === 0 ? 0.55 + (i % 4) * 0.18 : 0.95 + (i % 3) * 0.22,
        wob: i * 0.7,
      })
    }
    bIM.renderOrder = 3
    poseidonCenterGroup.add(bIM)

    const ringFishGroup = new THREE.Group()
    poseidonCenterGroup.add(ringFishGroup)
    const ringFishRuntimes = []
    const groupPellets = []
    const gpGeo = markShared(new THREE.SphereGeometry(0.045, 7, 6))
    const gpMat = markShared(new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.7 }))

    function spawnGroupFeed() {
      for (let i = 0; i < 12; i++) {
        if (groupPellets.length >= 28) break
        const a = Math.random() * Math.PI * 2
        const rr = RING_R_IN + 0.42 + Math.random() * (RING_R_OUT - RING_R_IN - 0.75)
        const m = new THREE.Mesh(gpGeo, gpMat)
        m.position.set(Math.cos(a) * rr, TANK_Y_TOP - 0.06, Math.sin(a) * rr)
        poseidonCenterGroup.add(m)
        groupPellets.push({ mesh: m, vy: 0.22 + Math.random() * 0.14, life: 10 })
      }
    }

    function syncGroupFish(fishList) {
      safeDisposeGroup(ringFishGroup)
      while (ringFishGroup.children.length > 0) ringFishGroup.remove(ringFishGroup.children[0])
      ringFishRuntimes.length = 0
      const list = Array.isArray(fishList) ? fishList : []
      for (let i = 0; i < list.length; i++) {
        const f = list[i]
        const built = createFishMesh(f)
        built.group.scale.multiplyScalar(1.08)
        ringFishGroup.add(built.group)
        const swimUniforms = built.swimUniforms || (built.group && built.group.userData ? built.group.userData.swimUniforms : null)
        const ang = (i / Math.max(1, list.length)) * Math.PI * 2
        const dir = i % 3 === 0 ? -1 : 1
        ringFishRuntimes.push({
          group: built.group,
          tailPivot: built.tailPivot,
          finL: built.finL,
          finR: built.finR,
          swimUniforms,
          ang,
          rad: 1.95 + (i % 4) * 0.36,
          yBase: TANK_Y_BOT + 0.44 + (i % 3) * 0.48,
          spd: dir * (0.28 + (i % 5) * 0.06),
          dir,
          phase: Math.random() * 6.28,
        })
      }
    }

    // ── 5. 外圈 8 座巴洛克三段式大理石展台＋微縮 3D 超白玻璃水草缸（PED_R = 9.2m，偏移 PI/8 留出正前宮殿走道）──
    const PED_COUNT = 8
    const PED_R = 9.2
    const PED_BASE_ANGLE = Math.PI * 0.5 - Math.PI / 8
    const pedestalsGroup = new THREE.Group()
    hallScene.add(pedestalsGroup)
    const pedHitMeshes = []
    const pedLabels = []
    const miniFishRuntimes = []
    const pedPositions = []
    for (let i = 0; i < PED_COUNT; i++) {
      const a = (i / PED_COUNT) * Math.PI * 2 + PED_BASE_ANGLE
      pedPositions.push({ x: Math.cos(a) * PED_R, z: Math.sin(a) * PED_R, r: 1.45 })
    }
    const pedObstacles = pedPositions.slice()

    // 共用巴洛克展台底座幾何（全倒角斜切線腳 + 凹槽飾板；userData.shared = true）
    const pedPlinthGeo = (() => {
      const b1 = new THREE.CylinderGeometry(1.06 * 1.414, 1.11 * 1.414, 0.14, 4)
      b1.rotateY(Math.PI * 0.25)
      b1.scale(1.0, 1.0, 0.65)
      b1.translate(0, 0.07, 0)
      const b2 = new THREE.CylinderGeometry(0.94 * 1.414, 1.01 * 1.414, 0.13, 4)
      b2.rotateY(Math.PI * 0.25)
      b2.scale(1.0, 1.0, 0.64)
      b2.translate(0, 0.205, 0)
      const b3 = new THREE.BoxGeometry(1.78, 0.045, 1.12)
      b3.translate(0, 0.29, 0)
      const m = mergeGeos([b1, b2, b3])
      b1.dispose(); b2.dispose(); b3.dispose()
      return markShared(m)
    })()

    const pedShaftGeo = (() => {
      const core = new THREE.BoxGeometry(1.50, 0.84, 0.90)
      const topBevel = new THREE.CylinderGeometry(0.84 * 1.414, 0.76 * 1.414, 0.06, 4)
      topBevel.rotateY(Math.PI * 0.25)
      topBevel.scale(1.0, 1.0, 0.62)
      topBevel.translate(0, 0.43, 0)
      const botBevel = new THREE.CylinderGeometry(0.76 * 1.414, 0.83 * 1.414, 0.06, 4)
      botBevel.rotateY(Math.PI * 0.25)
      botBevel.scale(1.0, 1.0, 0.62)
      botBevel.translate(0, -0.43, 0)
      const m = mergeGeos([core, topBevel, botBevel])
      core.dispose(); topBevel.dispose(); botBevel.dispose()
      return markShared(m)
    })()

    const pedInlayGeo = (() => {
      const parts = []
      for (const sz of [-0.455, 0.455]) {
        const p = new THREE.BoxGeometry(1.16, 0.54, 0.03)
        p.translate(0, 0.72, sz)
        parts.push(p)
      }
      for (const sx of [-0.755, 0.755]) {
        const p = new THREE.BoxGeometry(0.03, 0.54, 0.58)
        p.translate(sx, 0.72, 0)
        parts.push(p)
      }
      const m = mergeGeos(parts)
      for (let i = 0; i < parts.length; i++) parts[i].dispose()
      return markShared(m)
    })()

    const pedTrimGeo = (() => {
      const parts = []
      const botTrim = new THREE.BoxGeometry(1.68, 0.045, 1.04)
      botTrim.translate(0, 0.32, 0)
      const topNeck = new THREE.BoxGeometry(1.74, 0.055, 1.08)
      topNeck.translate(0, 1.15, 0)
      // 4 根正面／側面凹槽柱身銅飾條＋上下環節
      for (const sx of [-0.68, 0.68]) {
        for (const sz of [-0.42, 0.42]) {
          const pil = new THREE.CylinderGeometry(0.038, 0.042, 0.82, 10)
          pil.translate(sx, 0.73, sz)
          parts.push(pil)
          const r1 = new THREE.TorusGeometry(0.048, 0.014, 6, 12)
          r1.rotateX(Math.PI * 0.5); r1.translate(sx, 0.39, sz); parts.push(r1)
          const r2 = new THREE.TorusGeometry(0.048, 0.014, 6, 12)
          r2.rotateX(Math.PI * 0.5); r2.translate(sx, 1.07, sz); parts.push(r2)
        }
      }
      // 正面鎏金浮雕銘牌框
      const plaque = new THREE.BoxGeometry(0.76, 0.24, 0.04)
      plaque.translate(0, 0.74, 0.475)
      parts.push(botTrim, topNeck, plaque)
      const m = mergeGeos(parts)
      for (let i = 0; i < parts.length; i++) parts[i].dispose()
      return markShared(m)
    })()

    const pedCorniceGeo = (() => {
      const c0 = new THREE.CylinderGeometry(0.96 * 1.414, 0.88 * 1.414, 0.09, 4)
      c0.rotateY(Math.PI * 0.25)
      c0.scale(1.0, 1.0, 0.64)
      c0.translate(0, 1.21, 0)
      const c1 = new THREE.BoxGeometry(1.96, 0.09, 1.26)
      c1.translate(0, 1.28, 0)
      const pad = new THREE.BoxGeometry(1.68, 0.035, 1.00)
      pad.translate(0, 1.34, 0)
      const m = mergeGeos([c0, c1, pad])
      c0.dispose(); c1.dispose(); pad.dispose()
      return markShared(m)
    })()

    const miniW = 1.62, miniH = 1.06, miniD = 0.94
    const miniGlassBoxGeo = markShared(new THREE.BoxGeometry(miniW, miniH, miniD))
    const miniHitGeo = markShared(new THREE.BoxGeometry(miniW + 0.06, miniH + 0.16, miniD + 0.06))
    const miniHitMat = markShared(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.0, depthWrite: false }))

    // 博物館超白玻璃展示罩 3D 立體黃銅包角與底座托框（取代原本 1px LineSegments 工程線框）
    const miniVitrineFrameGeo = (() => {
      const parts = []
      const hw = miniW * 0.5, hh = miniH * 0.5, hd = miniD * 0.5
      // 4 根精密黃銅角柱
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const post = new THREE.BoxGeometry(0.022, miniH + 0.014, 0.022)
          post.translate(sx * hw, 0, sz * hd)
          parts.push(post)
        }
      }
      // 底部斜接承托框
      for (const sz of [-1, 1]) {
        const bar = new THREE.BoxGeometry(miniW + 0.032, 0.030, 0.026)
        bar.translate(0, -hh + 0.010, sz * hd)
        parts.push(bar)
      }
      for (const sx of [-1, 1]) {
        const bar = new THREE.BoxGeometry(0.026, 0.030, miniD + 0.032)
        bar.translate(sx * hw, -hh + 0.010, 0)
        parts.push(bar)
      }
      const m = mergeGeos(parts)
      for (let i = 0; i < parts.length; i++) parts[i].dispose()
      return markShared(m)
    })()

    const miniTopBevelGeo = (() => {
      const parts = []
      const hw = miniW * 0.5, hh = miniH * 0.5, hd = miniD * 0.5
      for (const sz of [-1, 1]) {
        const bar = new THREE.BoxGeometry(miniW + 0.016, 0.016, 0.018)
        bar.translate(0, hh, sz * hd)
        parts.push(bar)
      }
      for (const sx of [-1, 1]) {
        const bar = new THREE.BoxGeometry(0.018, 0.016, miniD + 0.016)
        bar.translate(sx * hw, hh, 0)
        parts.push(bar)
      }
      const m = mergeGeos(parts)
      for (let i = 0; i < parts.length; i++) parts[i].dispose()
      return markShared(m)
    })()
    const miniUplightGeo = markShared(new THREE.PlaneGeometry(miniW + 0.08, miniD + 0.08))
    const miniUplightMat = markShared(new THREE.MeshBasicMaterial({ color: 0xfff3d4, transparent: true, opacity: 0.42, depthWrite: false }))
    const miniPlantMat = makePbrOrFallback(null, { color: 0x16803c, roughness: 0.56, side: THREE.DoubleSide }, null)
    const miniRockMat = makePbrOrFallback(tex ? tex.seiryu : null, { color: 0x6b7b84, roughness: 0.82 }, null)
    const miniWaterMat = markShared(new THREE.MeshPhysicalMaterial({
      color: 0x7be3f5,
      transparent: true,
      opacity: 0.24,
      roughness: 0.06,
      metalness: 0.05,
      side: THREE.DoubleSide,
      depthWrite: false,
    }))
    const miniSubGeo = (() => {
      const g = new THREE.PlaneGeometry(miniW - 0.06, miniD - 0.06, 12, 8)
      g.rotateX(-Math.PI * 0.5)
      const sp = g.attributes.position
      for (let i = 0; i < sp.count; i++) {
        const x = sp.getX(i), z = sp.getZ(i)
        const backSlope = (0.47 - z) * 0.14
        const mound = Math.sin(x * 3.1) * 0.025
        sp.setY(i, 0.07 + backSlope + mound)
      }
      g.computeVertexNormals()
      return markShared(g)
    })()
    const miniRockGeo1 = markShared(createSculptedRockGeo(0.16, 2, 1.4, 1.25))
    const miniRockGeo2 = markShared(createSculptedRockGeo(0.12, 2, 3.1, 0.9))
    const miniLeafLGeos = [
      markShared(new THREE.PlaneGeometry(0.075, 0.34)),
      markShared(new THREE.PlaneGeometry(0.075, 0.44)),
    ]
    const miniLeafRGeos = [
      markShared(new THREE.PlaneGeometry(0.068, 0.30)),
      markShared(new THREE.PlaneGeometry(0.068, 0.39)),
    ]
    const miniWaterGeo = markShared(new THREE.PlaneGeometry(miniW - 0.05, miniD - 0.05))
    const miniLedBarGeo = markShared(new THREE.BoxGeometry(miniW - 0.14, 0.022, 0.07))
    const miniLedPostGeo = markShared(new THREE.CylinderGeometry(0.012, 0.014, 0.11, 8))
    const miniLedGlowGeo = markShared(new THREE.PlaneGeometry(miniW - 0.22, 0.042))
    const miniCrestGeo = markShared(new THREE.OctahedronGeometry(0.085, 0))

    function buildMiniAquariumContents(pg, mt, miniBotY, isMe) {
      const subCol = mt.theme === 'coral_reef' ? 0xd9cfb4 : mt.theme === 'zen_iwagumi' ? 0x6c757d : 0x3b3024
      const subMat = new THREE.MeshStandardMaterial({ color: subCol, roughness: 0.88 })
      const subMesh = new THREE.Mesh(miniSubGeo, subMat)
      subMesh.position.y = miniBotY
      pg.add(subMesh)

      // 微縮石景與水草叢（複用已快取共享幾何）
      const r1 = new THREE.Mesh(miniRockGeo1, miniRockMat)
      r1.position.set(-0.34, miniBotY + 0.16, -0.10)
      pg.add(r1)
      const r2 = new THREE.Mesh(miniRockGeo2, miniRockMat)
      r2.position.set(0.32, miniBotY + 0.13, -0.06)
      pg.add(r2)

      for (let k = 0; k < 5; k++) {
        const ang = (k / 5) * Math.PI * 2
        const leaf = new THREE.Mesh(miniLeafLGeos[k % 2], miniPlantMat)
        leaf.position.set(-0.48 + Math.cos(ang) * 0.06, miniBotY + 0.25, -0.20 + Math.sin(ang) * 0.05)
        leaf.rotation.set(0.14, ang, 0.08)
        pg.add(leaf)
        const leafR = new THREE.Mesh(miniLeafRGeos[k % 2], miniPlantMat)
        leafR.position.set(0.46 + Math.cos(ang) * 0.06, miniBotY + 0.23, -0.18 + Math.sin(ang) * 0.05)
        leafR.rotation.set(0.12, -ang, -0.08)
        pg.add(leafR)
      }

      // 微縮水面與博物館黃銅纖細後置燈軌（雙細柱穩固支撐於後方玻璃緣）
      const miniWater = new THREE.Mesh(miniWaterGeo, miniWaterMat)
      miniWater.rotation.x = -Math.PI * 0.5
      miniWater.position.y = miniBotY + miniH - 0.08
      miniWater.renderOrder = 4
      pg.add(miniWater)

      const lightCol = mt.lightMode === 'moon' ? 0x60a5fa : mt.lightMode === 'sunset' ? 0xffb36b : 0xeefaff
      const railZ = -miniD * 0.34
      const railY = miniBotY + miniH + 0.095
      const railMat = isMe ? goldMat : bronzeGoldMat
      const miniLedBar = new THREE.Mesh(miniLedBarGeo, railMat)
      miniLedBar.position.set(0, railY, railZ)
      miniLedBar.rotation.x = 0.20
      pg.add(miniLedBar)
      for (const sx of [-1, 1]) {
        const post = new THREE.Mesh(miniLedPostGeo, railMat)
        post.position.set(sx * (miniW * 0.5 - 0.11), miniBotY + miniH + 0.045, railZ)
        pg.add(post)
      }
      const miniLedGlow = new THREE.Mesh(
        miniLedGlowGeo,
        new THREE.MeshBasicMaterial({ color: lightCol, side: THREE.DoubleSide })
      )
      miniLedGlow.rotation.x = Math.PI * 0.5 + 0.20
      miniLedGlow.position.set(0, railY - 0.013, railZ + 0.003)
      pg.add(miniLedGlow)
    }

    function rebuildMemberPedestals(memberTanks) {
      safeDisposeGroup(pedestalsGroup)
      while (pedestalsGroup.children.length > 0) pedestalsGroup.remove(pedestalsGroup.children[0])
      pedHitMeshes.length = 0
      miniFishRuntimes.length = 0
      pedObstacles.length = 0
      if (labelsHost) labelsHost.innerHTML = ''
      pedLabels.length = 0

      const members = Array.isArray(memberTanks) ? memberTanks : []
      for (let i = 0; i < PED_COUNT; i++) {
        const posItem = pedPositions[i]
        const px = posItem.x
        const pz = posItem.z
        pedObstacles.push({ x: px, z: pz, r: posItem.r })
        const mt = members[i] || null

        const pg = new THREE.Group()
        pg.position.set(px, 0, pz)
        pg.lookAt(0, 0, 0)

        const isMe = Boolean(mt && mt.isMe)
        // 三段式巴洛克階梯柱座
        const plinth = new THREE.Mesh(pedPlinthGeo, isMe ? bronzeGoldMat : portoroMat)
        plinth.castShadow = true; plinth.receiveShadow = true
        pg.add(plinth)

        const col = new THREE.Mesh(pedShaftGeo, carraraMat)
        col.position.y = 0.72
        col.castShadow = true; col.receiveShadow = true
        pg.add(col)

        const inlay = new THREE.Mesh(pedInlayGeo, portoroMat)
        pg.add(inlay)

        const trim = new THREE.Mesh(pedTrimGeo, isMe ? goldMat : bronzeGoldMat)
        pg.add(trim)

        const cornice = new THREE.Mesh(pedCorniceGeo, isMe ? goldMat : portoroMat)
        cornice.castShadow = true; cornice.receiveShadow = true
        pg.add(cornice)

        if (mt) {
          const miniBotY = 1.35
          const miniY = miniBotY + miniH * 0.5

          const uplight = new THREE.Mesh(miniUplightGeo, miniUplightMat)
          uplight.rotation.x = -Math.PI * 0.5
          uplight.position.y = miniBotY + 0.008
          pg.add(uplight)

          buildMiniAquariumContents(pg, mt, miniBotY, isMe)

          // 超白玻璃箱＋立體黃銅包角展示罩＋低鐵青綠切角頂框（無 1px 除錯線框）
          const glassBox = new THREE.Mesh(miniGlassBoxGeo, miniGlassMat)
          glassBox.position.y = miniY
          glassBox.renderOrder = 6
          pg.add(glassBox)

          const vitrineFrame = new THREE.Mesh(miniVitrineFrameGeo, isMe ? goldMat : bronzeGoldMat)
          vitrineFrame.position.y = miniY
          vitrineFrame.renderOrder = 7
          pg.add(vitrineFrame)

          const topBevel = new THREE.Mesh(miniTopBevelGeo, bevelEdgeMat)
          topBevel.position.y = miniY
          topBevel.renderOrder = 7
          pg.add(topBevel)

          // 點擊命中體（完整包覆微縮缸，保證任何角度都能穩定點擊進入第 2 層）
          const hitMesh = new THREE.Mesh(miniHitGeo, miniHitMat)
          hitMesh.position.y = miniY
          hitMesh.userData = { memberTank: mt }
          pg.add(hitMesh)
          pedHitMeshes.push(hitMesh)

          if (isMe) {
            const crest = new THREE.Mesh(miniCrestGeo, goldMat)
            crest.scale.set(1.2, 1.5, 0.55)
            crest.position.set(0, miniBotY + miniH + 0.19, 0)
            pg.add(crest)
          }

          // 微縮缸內 3D 迷你魚群（支援 swimUniforms 與 tailPivot 雙相容）
          const prevs = mt.fishPreview || []
          for (let fi = 0; fi < Math.min(4, prevs.length); fi++) {
            const mf = createFishMesh({
              speciesId: prevs[fi].speciesId || 'neon_tetra',
              stage: 'adult',
              mutation: prevs[fi].mutation || 'normal',
            })
            mf.group.scale.setScalar(0.55)
            pg.add(mf.group)
            const swimUniforms = mf.swimUniforms || (mf.group && mf.group.userData ? mf.group.userData.swimUniforms : null)
            miniFishRuntimes.push({
              group: mf.group,
              tailPivot: mf.tailPivot,
              finL: mf.finL,
              finR: mf.finR,
              swimUniforms,
              y: miniY - 0.16 + (fi % 2) * 0.24,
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
            const bEl = document.createElement('b')
            bEl.textContent = isMe ? '✨ 我的水族箱' : String(mt.ownerName || '成員')
            const spEl = document.createElement('span')
            spEl.textContent = String(mt.tankName || '水族箱') + ' · ' + String(mt.fishCount || 0) + '條'
            btn.appendChild(bEl)
            btn.appendChild(spEl)
            btn.onclick = (e) => {
              e.stopPropagation()
              onOpenPersonalTank(mt)
            }
            labelsHost.appendChild(btn)
            // 微調投影錨點：略抬高於微縮缸頂（2.56m），同時避免最前方展台標籤壓到中央環缸玻璃前緣
            pedLabels.push({ el: btn, x: px, y: 2.56, z: pz })
          }
        } else {
          if (labelsHost) {
            const sp = document.createElement('div')
            sp.className = 'aq-hall-label empty'
            sp.textContent = '預留展台'
            labelsHost.appendChild(sp)
            pedLabels.push({ el: sp, x: px, y: 1.78, z: pz })
          }
        }
        pedestalsGroup.add(pg)
      }
    }

    // ── 6. 與浮空島完全一致的 Q 版精緻角色 + 多人同廳 WebSocket 即時同步 ──
    function createMuseumAvatar(coatHex, hairHex, scarfHex, name, isMe) {
      const g = new THREE.Group()
      const bodyRig = new THREE.Group()
      bodyRig.scale.set(0.86, 0.86, 0.86)
      const cMat = markShared(new THREE.MeshStandardMaterial({ color: new THREE.Color(coatHex), roughness: 0.62 }))
      const hMat = markShared(new THREE.MeshStandardMaterial({ color: new THREE.Color(hairHex), roughness: 0.72 }))
      const sMat = markShared(new THREE.MeshStandardMaterial({ color: new THREE.Color(scarfHex), roughness: 0.68 }))
      const skinMat = markShared(new THREE.MeshStandardMaterial({ color: 0xf0d8bd, roughness: 0.55 }))
      const creamMat = markShared(new THREE.MeshStandardMaterial({ color: 0xe8dac3, roughness: 0.72 }))
      const packMat = markShared(new THREE.MeshStandardMaterial({ color: 0x5c3e2a, roughness: 0.72 }))

      // 層次大衣＋襯衫領口＋小背包＋針織圍巾
      const coat = new THREE.Mesh(markShared(new THREE.CylinderGeometry(0.22, 0.34, 0.56, 14)), cMat)
      coat.position.y = 0.46; coat.castShadow = true; bodyRig.add(coat)
      const vest = new THREE.Mesh(markShared(new THREE.BoxGeometry(0.16, 0.34, 0.12)), creamMat)
      vest.position.set(0, 0.42, 0.20); bodyRig.add(vest)
      const pack = new THREE.Mesh(markShared(new THREE.BoxGeometry(0.30, 0.32, 0.16)), packMat)
      pack.position.set(0, 0.46, -0.25); bodyRig.add(pack)
      const scarf = new THREE.Mesh(markShared(new THREE.CylinderGeometry(0.27, 0.29, 0.14, 14)), sMat)
      scarf.position.y = 0.72; bodyRig.add(scarf)
      const scarfTail = new THREE.Mesh(markShared(new THREE.BoxGeometry(0.11, 0.32, 0.08)), sMat)
      scarfTail.position.set(0.14, 0.52, 0.26); scarfTail.rotation.z = -0.14; bodyRig.add(scarfTail)

      // 圓潤臉蛋、雙耳、15 束立體波浪髮絲、亮眼高光與腮紅
      const head = new THREE.Mesh(markShared(new THREE.SphereGeometry(0.38, 16, 14)), skinMat)
      head.scale.set(1.02, 0.98, 0.98); head.position.set(0, 1.08, 0); head.castShadow = true; bodyRig.add(head)
      for (const sx of [-1, 1]) {
        const ear = new THREE.Mesh(markShared(new THREE.SphereGeometry(0.085, 8, 8)), skinMat)
        ear.position.set(sx * 0.37, 1.04, -0.02); bodyRig.add(ear)
      }
      const hairBase = new THREE.Mesh(markShared(new THREE.SphereGeometry(0.40, 14, 12)), hMat)
      hairBase.scale.set(1.05, 0.92, 1.04); hairBase.position.set(0, 1.18, -0.09); bodyRig.add(hairBase)
      for (let i = -3; i <= 3; i++) {
        const bang = new THREE.Mesh(markShared(new THREE.SphereGeometry(0.14, 8, 8)), hMat)
        bang.scale.set(1.05, 0.80, 1.22)
        bang.position.set(i * 0.105, 1.32 - Math.abs(i) * 0.035, 0.20 - Math.abs(i) * 0.04)
        bodyRig.add(bang)
      }
      for (let i = 0; i < 6; i++) {
        const ha = -2.2 + (i / 5) * 4.4
        const lock = new THREE.Mesh(markShared(new THREE.SphereGeometry(0.16, 8, 8)), hMat)
        lock.scale.set(1.0, 0.85, 1.0)
        lock.position.set(Math.sin(ha) * 0.34, 1.26, Math.cos(ha) * 0.28 - 0.12); bodyRig.add(lock)
      }
      const eyeMat = markShared(new THREE.MeshStandardMaterial({ color: 0x1b1d24, roughness: 0.08, metalness: 0.1 }))
      const shineMat = markShared(new THREE.MeshBasicMaterial({ color: 0xffffff }))
      const cheekMat = markShared(new THREE.MeshBasicMaterial({ color: 0xeb94a8, transparent: true, opacity: 0.46 }))
      for (const sx of [-1, 1]) {
        const eye = new THREE.Mesh(markShared(new THREE.SphereGeometry(0.048, 10, 8)), eyeMat)
        eye.position.set(sx * 0.135, 1.02, 0.355)
        const shine = new THREE.Mesh(markShared(new THREE.SphereGeometry(0.016, 6, 6)), shineMat)
        shine.position.set(sx * 0.125, 1.04, 0.396)
        const cheek = new THREE.Mesh(markShared(new THREE.CircleGeometry(0.068, 12)), cheekMat)
        cheek.position.set(sx * 0.215, 0.95, 0.325); cheek.rotation.y = sx * 0.45
        bodyRig.add(eye, shine, cheek)
      }
      const armGeo = markShared(new THREE.SphereGeometry(0.095, 10, 8))
      const armL = new THREE.Mesh(armGeo, cMat); armL.scale.set(0.92, 1.38, 0.92); armL.position.set(-0.33, 0.48, 0)
      const armR = new THREE.Mesh(armGeo, cMat); armR.scale.set(0.92, 1.38, 0.92); armR.position.set(0.33, 0.48, 0)
      const bootGeo = markShared(new THREE.BoxGeometry(0.16, 0.18, 0.26))
      const legL = new THREE.Mesh(bootGeo, packMat); legL.position.set(-0.13, 0.10, 0.04)
      const legR = new THREE.Mesh(bootGeo, packMat); legR.position.set(0.13, 0.10, 0.04)
      bodyRig.add(armL, armR, legL, legR)

      const shadow = new THREE.Mesh(
        markShared(new THREE.CircleGeometry(0.45, 16)),
        markShared(new THREE.MeshBasicMaterial({ color: 0x241b14, transparent: true, opacity: 0.28, depthWrite: false }))
      )
      shadow.rotation.x = -Math.PI * 0.5; shadow.position.y = 0.02
      g.add(shadow, bodyRig)

      let tagEl = null, bubbleEl = null
      if (labelsHost && !isMe) {
        tagEl = document.createElement('div')
        tagEl.className = 'aq-player-tag'
        tagEl.textContent = name || '訪客'
        labelsHost.appendChild(tagEl)
      }
      if (labelsHost) {
        bubbleEl = document.createElement('div')
        bubbleEl.className = 'aq-chat-bubble'
        labelsHost.appendChild(bubbleEl)
      }
      return { group: g, bodyRig, armL, armR, legL, legR, tagEl, bubbleEl, bubbleUntil: 0, waveTimer: 0, name: name || '你' }
    }

    const visitorObj = createMuseumAvatar('#566b46', '#4a3324', '#c97a36', '你', true)
    const visitor = visitorObj.group
    const legL = visitorObj.legL
    const legR = visitorObj.legR
    hallScene.add(visitor)

    const remotePlayers = new Map()
    const PALETTES = [
      ['#3b6998', '#2a221b', '#f59e0b'],
      ['#9f3a5b', '#422c1e', '#fde68a'],
      ['#2f7d6e', '#1e293b', '#fb7185'],
      ['#6b4c9a', '#3b281c', '#38bdf8'],
    ]
    function colorIndexFromUid(uid) {
      let h = 0
      const s = String(uid || '')
      for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0
      return h % PALETTES.length
    }
    function showAvatarBubble(av, msg, ms) {
      if (!av || !av.bubbleEl) return
      av.bubbleEl.textContent = String(msg || '').slice(0, 40)
      av.bubbleUntil = performance.now() + (ms || 3200)
      av.waveTimer = 0.9
    }
    function upsertRemotePlayer(msg) {
      if (!msg || !msg.uid) return
      let r = remotePlayers.get(msg.uid)
      if (!r) {
        const pal = PALETTES[colorIndexFromUid(msg.uid)]
        const av = createMuseumAvatar(pal[0], pal[1], pal[2], msg.name || '群友', false)
        hallScene.add(av.group)
        r = { uid: msg.uid, av, x: msg.x || 0, z: msg.z || 6, tx: msg.x || 0, tz: msg.z || 6, rot: msg.rot || 0, lastAt: performance.now(), walkPhase: 0 }
        remotePlayers.set(msg.uid, r)
      }
      r.tx = Number(msg.x) || 0
      r.tz = Number(msg.z) || 0
      r.rot = Number(msg.rot) || 0
      r.lastAt = performance.now()
      if (msg.bubble) showAvatarBubble(r.av, msg.bubble, 3200)
    }

    const GREETINGS = ['波塞頓雕像超壯觀！', '大家一起來看魚群～', '你的水草缸好漂亮！', '來餵群組大魚缸囉！']
    function triggerGreeting() {
      const msg = GREETINGS[Math.floor(Math.random() * GREETINGS.length)]
      showAvatarBubble(visitorObj, msg, 3200)
      if (opts.onSyncState) opts.onSyncState({ x: pState.x, z: pState.z, rot: pState.rot, bubble: msg })
      onToast('💬 ' + msg)
    }

    const hallMoteCount = 280
    const motePos = new Float32Array(hallMoteCount * 3)
    const moteSeed = new Float32Array(hallMoteCount * 4)
    for (let i = 0; i < hallMoteCount; i++) {
      const h1 = Math.sin(i * 127.1 + 31.7) * 43758.5453
      const h2 = Math.sin(i * 269.5 + 17.3) * 43758.5453
      const h3 = Math.sin(i * 419.2 + 53.1) * 43758.5453
      const h4 = Math.sin(i * 113.7 + 91.9) * 43758.5453
      const r1 = h1 - Math.floor(h1)
      const r2 = h2 - Math.floor(h2)
      const r3 = h3 - Math.floor(h3)
      const r4 = h4 - Math.floor(h4)
      const ang = r1 * Math.PI * 2
      let rad, y, kind
      if (i < 180) {
        // 圓廳天窗光柱與空氣對流微塵
        rad = 0.7 + Math.sqrt(r2) * 12.1
        y = 0.8 + r3 * 13.8
        kind = 0.0
      } else if (i < 240) {
        // 環狀大缸水面上方微細水霧粒子
        rad = 1.5 + r2 * 2.9
        y = 2.55 + r3 * 2.85
        kind = 1.0
      } else {
        // 外圈壁燭與展台暖金浮塵
        rad = 8.4 + r2 * 6.1
        y = 1.4 + r3 * 3.8
        kind = 2.0
      }
      motePos[i * 3] = Math.cos(ang) * rad
      motePos[i * 3 + 1] = y
      motePos[i * 3 + 2] = Math.sin(ang) * rad
      moteSeed[i * 4] = r4 * 6.28318
      moteSeed[i * 4 + 1] = 0.25 + r2 * 0.45
      moteSeed[i * 4 + 2] = 0.6 + r3 * 0.85
      moteSeed[i * 4 + 3] = kind
    }
    const hallMoteGeo = new THREE.BufferGeometry()
    hallMoteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3))
    hallMoteGeo.setAttribute('aSeed', new THREE.BufferAttribute(moteSeed, 4))
    const hallMoteMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: sharedCaustics.uTime,
        uMotion: { value: isReducedMotion() ? 0.0 : 1.0 },
        uPixelRatio: { value: typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1 },
        uSunDir: sharedCaustics.uSunDir,
        uSunCol: { value: new THREE.Color(0xfff0c4) },
        uShaftStr: { value: 0.95 },
        uAquaCol: { value: new THREE.Color(0x52c8f0) },
        uLampCol: { value: new THREE.Color(0xffc96b) },
        uLampInt: { value: 0.45 },
      },
      vertexShader: [
        'attribute vec4 aSeed;',
        'uniform highp float uTime;',
        'uniform float uMotion, uPixelRatio, uShaftStr, uLampInt;',
        'uniform vec3 uSunDir, uSunCol, uAquaCol, uLampCol;',
        'varying vec3 vCol;',
        'varying float vAlpha, vDepth;',
        'void main() {',
        '  float ph = aSeed.x;',
        '  float spd = aSeed.y;',
        '  float kind = aSeed.w;',
        '  float t = uTime * uMotion * spd;',
        '  vec3 p = position;',
        '  p.x += sin(t * 0.95 + ph) * 0.42 + cos(t * 0.52 + ph * 1.7) * 0.18;',
        '  p.z += cos(t * 0.88 + ph * 1.3) * 0.42 + sin(t * 0.48 - ph) * 0.18;',
        '  float yMin = kind > 0.5 && kind < 1.5 ? 2.55 : (kind > 1.5 ? 1.4 : 0.8);',
        '  float ySpan = kind > 0.5 && kind < 1.5 ? 2.85 : (kind > 1.5 ? 3.8 : 13.8);',
        '  p.y = yMin + mod(p.y - yMin + t * 0.22, ySpan);',
        '  // 天窗體積光錐測試',
        '  vec3 O = vec3(0.0, 15.32, 0.0);',
        '  vec3 D = normalize(vec3(-uSunDir.x * 0.72, -max(0.22, uSunDir.y), -uSunDir.z * 0.72));',
        '  float tRay = max(0.0, dot(p - O, D));',
        '  vec3 C = O + D * tRay;',
        '  float dBeam = length(p - C);',
        '  float rBeam = 3.15 + tRay * 0.16;',
        '  float inBeam = 1.0 - smoothstep(rBeam * 0.68, rBeam * 1.12, dBeam);',
        '  // 波塞頓雕塑 3D 陰影錐遮蔽（光束穿過雕像後方時微塵變暗）',
        '  float statueShadow = 1.0;',
        '  if (p.y < 7.9) {',
        '    vec3 sc = vec3(0.0, 3.8, 0.0);',
        '    float tP = dot(p - sc, D);',
        '    if (tP > 0.0) {',
        '      float dSh = length((p - sc) - D * tP);',
        '      float shMask = 1.0 - smoothstep(0.95, 1.58, dSh);',
        '      statueShadow = mix(1.0, 0.12, shMask * smoothstep(0.0, 0.8, tP));',
        '    }',
        '  }',
        '  float twinkle = 0.5 + 0.5 * sin(uTime * (1.8 + spd * 2.0) + ph * 3.1);',
        '  float litBeam = inBeam * statueShadow * uShaftStr;',
        '  vec3 col = uSunCol * (0.06 + litBeam * (1.85 + 1.05 * twinkle));',
        '  float alpha = 0.04 + litBeam * (0.44 + 0.28 * twinkle);',
        '  if (kind > 0.5 && kind < 1.5) {',
        '    col = mix(col, uAquaCol * 1.15, 0.65);',
        '    alpha = max(alpha, 0.14 + 0.18 * twinkle);',
        '  } else if (kind > 1.5) {',
        '    col = uLampCol * (0.35 + uLampInt * 0.55) * (0.8 + 0.4 * twinkle);',
        '    alpha = (0.12 + uLampInt * 0.14) * (0.7 + 0.3 * twinkle);',
        '  }',
        '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
        '  vDepth = -mv.z;',
        '  vCol = min(col, vec3(8.0));',
        '  vAlpha = alpha * smoothstep(0.8, 2.4, vDepth);',
        '  gl_PointSize = clamp((15.5 * aSeed.z * uPixelRatio) / max(1.2, vDepth), 2.0, 12.5);',
        '  gl_Position = projectionMatrix * mv;',
        '}',
      ].join('\n'),
      fragmentShader: [
        'varying vec3 vCol;',
        'varying float vAlpha, vDepth;',
        'void main() {',
        '  vec2 q = (gl_PointCoord - 0.5) * 2.0;',
        '  float d2 = dot(q, q);',
        '  if (d2 > 1.0) discard;',
        '  float r = sqrt(d2);',
        '  float bokeh = exp(-d2 * 5.5) * 0.85 + smoothstep(1.0, 0.35, r) * 0.25;',
        '  gl_FragColor = vec4(vCol, clamp(vAlpha * bokeh, 0.0, 0.72));',
        '}',
      ].join('\n'),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const hallMotes = new THREE.Points(hallMoteGeo, hallMoteMat)
    hallMotes.renderOrder = 8
    hallScene.add(hallMotes)

    const pState = { x: 0, z: 7.0, rot: Math.PI, target: null, walkPhase: 0 }
    const keys = { w: 0, a: 0, s: 0, d: 0 }
    let ringInspectMode = false
    const camState = { yaw: 0, pitch: 0.16, dist: 14.2, targetYaw: 0, targetPitch: 0.16, targetDist: 14.2, lookY: 3.35, targetLookY: 3.35 }
    let wsSyncAcc = 0
    const walkRipple = new THREE.Mesh(
      markShared(new THREE.RingGeometry(0.22, 0.34, 24)),
      new THREE.MeshBasicMaterial({ color: 0xfde68a, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false })
    )
    walkRipple.rotation.x = -Math.PI * 0.5
    walkRipple.visible = false
    hallScene.add(walkRipple)
    let rippleT = 0

    // 碰撞解算（限定圓廳內部、避開波塞頓環缸 4.30m 與外圈展台 1.45m）
    function clampHallPos(x, z) {
      let rx = x, rz = z
      const r = Math.hypot(rx, rz)
      if (r < 4.30) {
        const d = r || 1
        rx = (rx / d) * 4.30
        rz = (rz / d) * 4.30
      } else if (r > 11.45) {
        rx = (rx / r) * 11.45
        rz = (rz / r) * 11.45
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

    // ── 鍵盤、拖曳環繞、點擊走動／點擊展台／點擊環缸餵食（全部嚴格檢查 opts.isHallMode()）──
    const hallRay = new THREE.Raycaster()
    const hallNdc = new THREE.Vector2()
    let dragging = false, moved = 0, lastX = 0, lastY = 0
    const tmpProj = new THREE.Vector3()
    const tmpVec = new THREE.Vector3()
    const DOWN_VEC = new THREE.Vector3(0, -1, 0)

    function clearInputs() {
      keys.w = 0; keys.a = 0; keys.s = 0; keys.d = 0
      dragging = false
      moved = 0
    }

    function setKeyState(e, down) {
      const k = (e.key || '').toLowerCase()
      if (k === 'w' || k === 'arrowup') keys.w = down ? 1 : 0
      if (k === 's' || k === 'arrowdown') keys.s = down ? 1 : 0
      if (k === 'a' || k === 'arrowleft') keys.a = down ? 1 : 0
      if (k === 'd' || k === 'arrowright') keys.d = down ? 1 : 0
    }

    function setRingInspect(on) {
      ringInspectMode = Boolean(on)
      if (ringInspectMode) {
        const bayStep = Math.PI / 4
        const bayPhase = ((camState.targetYaw % bayStep) + bayStep) % bayStep
        if (Math.abs(bayPhase - Math.PI / 8) < 0.14) {
          camState.targetYaw = Math.round(camState.targetYaw / bayStep) * bayStep
        }
        camState.targetDist = 5.15
        camState.targetPitch = 0.08
        camState.targetLookY = 1.68
        onToast('🔍 近景 360° 觀賞波塞頓大缸中（拖曳環繞・滾輪拉近・按 Esc 或移動離開）')
      } else {
        camState.targetDist = 14.2
        camState.targetPitch = 0.16
        camState.targetLookY = 3.35
      }
    }

    const onWindowKeyDown = (e) => {
      if (!isHallActive()) return
      if (e.key === 'Escape' && ringInspectMode) { setRingInspect(false); return }
      setKeyState(e, true)
    }
    const onWindowKeyUp = (e) => {
      if (!isHallActive()) return
      setKeyState(e, false)
    }
    const onWindowBlur = () => {
      if (isHallActive()) clearInputs()
    }
    const onPointerDown = (e) => {
      if (!isHallActive()) return
      dragging = true; moved = 0; lastX = e.clientX; lastY = e.clientY
    }
    const onWindowPointerMove = (e) => {
      if (!dragging || !isHallActive()) return
      const dx = e.clientX - lastX, dy = e.clientY - lastY
      moved += Math.hypot(dx, dy)
      lastX = e.clientX; lastY = e.clientY
      camState.targetYaw -= dx * 0.005
      camState.targetPitch = Math.max(0.06, Math.min(0.62, camState.targetPitch + dy * 0.004))
    }
    const onWindowPointerUp = (e) => {
      if (!dragging || !isHallActive()) return
      dragging = false
      if (moved >= 7 || !domCanvas) return
      const rect = domCanvas.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      hallNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
      hallNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
      hallRay.setFromCamera(hallNdc, hallCam)
      const pHits = hallRay.intersectObjects(pedHitMeshes, false)
      const tankHits = hallRay.intersectObject(waterWall, false)
      const pHit = pHits.length && pHits[0].object.userData.memberTank ? pHits[0] : null
      const tHit = tankHits.length ? tankHits[0] : null
      if (pHit && (!tHit || pHit.distance <= tHit.distance)) {
        onOpenPersonalTank(pHit.object.userData.memberTank)
        return
      }
      if (tHit) {
        if (!ringInspectMode) {
          setRingInspect(true)
        } else {
          spawnGroupFeed()
          onFeedGroupTank()
        }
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
    }
    const onWindowPointerCancel = () => {
      if (!isHallActive()) return
      dragging = false
    }
    const onCanvasWheel = (e) => {
      if (!isHallActive()) return
      e.preventDefault()
      const minD = ringInspectMode ? 3.95 : 5.8
      camState.targetDist = Math.max(minD, Math.min(14.8, camState.targetDist + e.deltaY * 0.008))
    }

    if (typeof window !== 'undefined') {
      window.addEventListener('keydown', onWindowKeyDown)
      window.addEventListener('keyup', onWindowKeyUp)
      window.addEventListener('blur', onWindowBlur)
      window.addEventListener('pointermove', onWindowPointerMove)
      window.addEventListener('pointerup', onWindowPointerUp)
      window.addEventListener('pointercancel', onWindowPointerCancel)
    }
    if (domCanvas) {
      domCanvas.addEventListener('pointerdown', onPointerDown)
      domCanvas.addEventListener('wheel', onCanvasWheel, { passive: false })
    }

    // ── 外部 TIME_STAGES 單向光線應用（僅更新現有固定燈光與 uniforms，不增刪燈光）──
    let currentGrade = { exposure: 1.06, warmth: 0.06, bloomBoost: 1.0 }
    let currentEnvStage = 'day'

    function applyArrColor(col, arr) {
      if (col && Array.isArray(arr) && arr.length >= 3) {
        col.setRGB(arr[0], arr[1], arr[2])
      }
    }

    function applyTimeLighting(lightState) {
      if (!lightState) return
      const hl = lightState.hallLighting ? lightState.hallLighting : lightState
      const dominant = lightState.dominantStage || (hl.skyInt < 1.2 ? 'night' : hl.warmth > 0.12 ? 'dusk' : 'day')

      const az = typeof hl.sunAz === 'number' ? hl.sunAz : 0.72
      const el = typeof hl.sunEl === 'number' ? hl.sunEl : 0.84
      const clampedEl = Math.max(0.20, el)
      const sunDist = 22.0
      const cosEl = Math.cos(clampedEl)
      const sx = Math.cos(az) * cosEl * sunDist
      const sy = Math.sin(clampedEl) * sunDist
      const sz = Math.sin(az) * cosEl * sunDist
      skylight.position.set(sx, sy, sz)
      applyArrColor(skylight.color, hl.skyCol)
      if (typeof hl.skyInt === 'number') skylight.intensity = hl.skyInt

      applyArrColor(hemi.color, hl.hemiSky)
      applyArrColor(hemi.groundColor, hl.hemiGnd)
      if (typeof hl.hemiInt === 'number') hemi.intensity = hl.hemiInt

      applyArrColor(aquaGlow.color, hl.aquaCol)
      if (typeof hl.aquaInt === 'number') aquaGlow.intensity = hl.aquaInt

      const nightWeight = dominant === 'night' ? 1.0 : (lightState.wNight !== undefined ? lightState.wNight : 0.0)
      const duskWeight = lightState.wDusk !== undefined ? lightState.wDusk : (dominant === 'dusk' ? 1.0 : 0.0)
      crownGlow.intensity = 1.65 + duskWeight * 0.85 + nightWeight * 1.35
      warmFill.intensity = 0.72 - nightWeight * 0.28 + duskWeight * 0.22

      applyArrColor(hallScene.background, hl.bgCol)
      if (hallScene.fog) {
        applyArrColor(hallScene.fog.color, hl.fogCol)
        if (typeof hl.fogDensity === 'number') hallScene.fog.density = hl.fogDensity
      }

      applyArrColor(lampMat.emissive, hl.lampCol)
      if (typeof hl.lampInt === 'number') lampMat.emissiveIntensity = hl.lampInt
      applyArrColor(hallArchUniforms.uLampCol.value, hl.lampCol)
      hallArchUniforms.uLampRad.value = 0.16 + duskWeight * 0.62 + nightWeight * 1.29
      applyArrColor(hallMoteMat.uniforms.uSunCol.value, hl.shaftCol)
      hallMoteMat.uniforms.uShaftStr.value = (typeof hl.shaftAlpha === 'number' ? hl.shaftAlpha : 0.16) * 5.6
      applyArrColor(hallMoteMat.uniforms.uAquaCol.value, hl.aquaCol)
      applyArrColor(hallMoteMat.uniforms.uLampCol.value, hl.lampCol)
      hallMoteMat.uniforms.uLampInt.value = typeof hl.lampInt === 'number' ? hl.lampInt : 0.45
      hallMoteMat.uniforms.uMotion.value = isReducedMotion() ? 0.0 : 1.0

      applyArrColor(oculusSkyMat.uniforms.uCol.value, hl.oculusCol)
      if (typeof hl.oculusMul === 'number') oculusSkyMat.uniforms.uMul.value = hl.oculusMul
      oculusSkyMat.uniforms.uNight.value = nightWeight

      // 同步透明玻璃穹頂外的 360° 天空球色溫
      if (dominant === 'night') {
        skyDomeMat.uniforms.uTop.value.setRGB(0.04, 0.08, 0.22)
        skyDomeMat.uniforms.uHoriz.value.setRGB(0.14, 0.20, 0.36)
        skyDomeMat.uniforms.uNight.value = 1.0
      } else if (dominant === 'dusk') {
        skyDomeMat.uniforms.uTop.value.setRGB(0.28, 0.34, 0.62)
        skyDomeMat.uniforms.uHoriz.value.setRGB(0.95, 0.62, 0.42)
        skyDomeMat.uniforms.uNight.value = 0.15
      } else {
        skyDomeMat.uniforms.uTop.value.setRGB(0.23, 0.51, 0.84)
        skyDomeMat.uniforms.uHoriz.value.setRGB(0.82, 0.91, 1.0)
        skyDomeMat.uniforms.uNight.value = 0.0
      }

      applyArrColor(shaftMat.uniforms.uColor.value, hl.shaftCol)
      if (typeof hl.shaftAlpha === 'number') shaftMat.uniforms.uAlpha.value = hl.shaftAlpha

      // 體積光束隨太陽方向斜射（從天窗向地心傾斜）
      tmpVec.set(-Math.cos(az) * cosEl * 0.72, -Math.sin(clampedEl), -Math.sin(az) * cosEl * 0.72).normalize()
      oculusShaftPivot.quaternion.setFromUnitVectors(DOWN_VEC, tmpVec)

      // 同步焦散與水面色溫
      applyArrColor(sharedCaustics.uCausticCol.value, hl.causticCol)
      if (typeof hl.causticStr === 'number') sharedCaustics.uCausticStr.value = hl.causticStr
      sharedCaustics.uClarity.value = 0.96
      sharedCaustics.uSunDir.value.set(sx, sy, sz).normalize()
      applyArrColor(ringWaterUniforms.uSkyCol.value, hl.oculusCol)

      if (shaders && shaders.envs && shaders.envs.hall && shaders.envs.hall[dominant]) {
        if (currentEnvStage !== dominant) {
          currentEnvStage = dominant
          hallScene.environment = shaders.envs.hall[dominant]
        }
        hallScene.environmentIntensity = 1.06 - duskWeight * 0.12 - nightWeight * 0.24
      }

      if (typeof hl.exposure === 'number') currentGrade.exposure = hl.exposure
      if (typeof hl.warmth === 'number') currentGrade.warmth = hl.warmth
      if (typeof hl.bloomBoost === 'number') currentGrade.bloomBoost = hl.bloomBoost
    }

    function updateAndRender(renderer, simTime, dt, w, h) {
      if (!w || !h || w <= 0 || h <= 0) return
      if (hallCam.aspect !== w / h) {
        hallCam.aspect = w / h
        hallCam.updateProjectionMatrix()
      }
      const wrappedTime = (simTime || 0) % 1000
      sharedCaustics.uTime.value = wrappedTime
      oculusSkyMat.uniforms.uTime.value = wrappedTime
      shaftMat.uniforms.uTime.value = wrappedTime

      if (timeSync && typeof timeSync.step === 'function') {
        const tState = timeSync.step(dt, isReducedMotion())
        applyTimeLighting(tState)
      }

      // 氣泡上升（雙層尺寸與柔和水平微擺）
      for (let i = 0; i < HALL_BUBBLES; i++) {
        const b = bData[i]
        b.y += b.spd * dt
        if (b.y > TANK_Y_TOP - 0.06) b.y = TANK_Y_BOT + 0.10
        const wobAng = b.ang + Math.sin(wrappedTime * 2.1 + b.wob) * 0.028
        tmpObj.position.set(Math.cos(wobAng) * b.rad, b.y, Math.sin(wobAng) * b.rad)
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
        rf.ang = (rf.ang + rf.spd * dt) % (Math.PI * 2)
        rf.phase = (rf.phase + dt * 9.0) % 628.3185
        const fx = Math.cos(rf.ang) * rf.rad
        const fz = Math.sin(rf.ang) * rf.rad
        const fy = rf.yBase + Math.sin(wrappedTime * 1.1 + rf.phase * 0.1) * 0.12
        rf.group.position.set(fx, fy, fz)
        const tx = -Math.sin(rf.ang) * rf.dir
        const tz = Math.cos(rf.ang) * rf.dir
        rf.group.rotation.y = Math.atan2(-tz, tx)
        rf.group.rotation.z = rf.dir * 0.13 + Math.sin(wrappedTime * 1.4 + rf.phase * 0.15) * 0.05
        rf.group.rotation.x = Math.cos(wrappedTime * 1.1 + rf.phase * 0.1) * 0.07
        if (rf.swimUniforms) {
          if (rf.swimUniforms.uSwimPhase) rf.swimUniforms.uSwimPhase.value = rf.phase
          if (rf.swimUniforms.uSwimAmp) rf.swimUniforms.uSwimAmp.value = 1.05
        } else if (rf.tailPivot) {
          rf.tailPivot.rotation.y = Math.sin(rf.phase) * 0.42
        }
        if (rf.finL) rf.finL.rotation.y = 0.55 + Math.sin(rf.phase) * 0.2
        if (rf.finR) rf.finR.rotation.y = -0.55 - Math.sin(rf.phase) * 0.2
      }

      // 個人小魚缸內迷你魚群
      for (let i = 0; i < miniFishRuntimes.length; i++) {
        const mf = miniFishRuntimes[i]
        mf.ang = (mf.ang + mf.spd * dt) % (Math.PI * 2)
        mf.phase = (mf.phase + dt * 10.0) % 628.3185
        const x = Math.cos(mf.ang) * mf.rx
        const z = Math.sin(mf.ang) * mf.rz
        mf.group.position.set(x, mf.y, z)
        const dir = mf.spd >= 0 ? 1 : -1
        mf.group.rotation.y = Math.atan2(-Math.cos(mf.ang) * mf.rz * dir, -Math.sin(mf.ang) * mf.rx * dir)
        if (mf.swimUniforms) {
          if (mf.swimUniforms.uSwimPhase) mf.swimUniforms.uSwimPhase.value = mf.phase
          if (mf.swimUniforms.uSwimAmp) mf.swimUniforms.uSwimAmp.value = 0.95
        } else if (mf.tailPivot) {
          mf.tailPivot.rotation.y = Math.sin(mf.phase) * 0.40
        }
        if (mf.finL) mf.finL.rotation.y = 0.50 + Math.sin(mf.phase) * 0.18
        if (mf.finR) mf.finR.rotation.y = -0.50 - Math.sin(mf.phase) * 0.18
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
      const lookY = camState.lookY + (camState.targetLookY - camState.lookY) * damp
      camState.lookY = lookY
      hallCam.position.set(
        Math.sin(camState.yaw) * Math.cos(camState.pitch) * camState.dist,
        Math.sin(camState.pitch) * camState.dist + (ringInspectMode ? 1.55 : 2.35),
        Math.cos(camState.yaw) * Math.cos(camState.pitch) * camState.dist
      )
      hallCam.lookAt(0, lookY, 0)

      // 第三人稱鏡頭遮蔽平滑透明化：僅淡化位於鏡頭與中央魚缸視線錐體內的前景大理石柱
      const occCamX = hallCam.position.x
      const occCamZ = hallCam.position.z
      const occCamR = Math.hypot(occCamX, occCamZ)
      const occFx = occCamR > 0.01 ? -occCamX / occCamR : 0
      const occFz = occCamR > 0.01 ? -occCamZ / occCamR : -1
      const occDamp = 1 - Math.exp(-Math.min(0.1, Math.max(0.001, dt || 0.016)) * 12)
      for (let i = 0; i < hallColumns.length; i++) {
        const col = hallColumns[i]
        const dx = col.x - occCamX
        const dz = col.z - occCamZ
        const along = dx * occFx + dz * occFz
        const perp = Math.abs(dx * -occFz + dz * occFx)
        const distCam = Math.hypot(dx, dz)
        let targetAlpha = 1.0
        if (occCamR > 3.5 && along > -0.65 && along < Math.min(6.2, occCamR - 2.6)) {
          const coneMax = Math.min(3.45, Math.max(2.35, Math.max(0, along) * 0.82 + 1.35))
          const coneInner = coneMax * 0.65
          if (perp < coneMax) {
            const tCone = Math.max(0, Math.min(1, (perp - coneInner) / Math.max(0.01, coneMax - coneInner)))
            const sCone = tCone * tCone * (3 - 2 * tCone)
            targetAlpha = Math.min(targetAlpha, 0.14 + 0.86 * sCone)
          }
        }
        if (distCam < 3.55 && along > -0.85) {
          const tNear = Math.max(0, Math.min(1, (distCam - 2.35) / 1.2))
          const sNear = tNear * tNear * (3 - 2 * tNear)
          targetAlpha = Math.min(targetAlpha, 0.14 + 0.86 * sNear)
        }
        col.alpha += (targetAlpha - col.alpha) * occDamp
        if (col.alpha < 0.99) {
          if (!col.faded) {
            for (let j = 0; j < col.parts.length; j++) {
              col.parts[j].mesh.material = col.parts[j].fadeMat
              col.parts[j].mesh.renderOrder = 8
            }
            col.faded = true
          }
          for (let j = 0; j < col.fadeMats.length; j++) {
            col.fadeMats[j].opacity = col.alpha
          }
        } else if (col.faded) {
          for (let j = 0; j < col.parts.length; j++) {
            col.parts[j].mesh.material = col.parts[j].opaqueMat
            col.parts[j].mesh.renderOrder = 0
          }
          col.alpha = 1
          col.faded = false
        }
      }

      ringWaterUniforms.uCamPos.value.copy(hallCam.position)
      skyDomeMat.uniforms.uTime.value = wrappedTime

      // 同步本地與遠端多人角色動作與名牌氣泡
      const nowPerf = performance.now()
      wsSyncAcc += dt
      if (wsSyncAcc > 0.16 && opts.onSyncState) {
        wsSyncAcc = 0
        opts.onSyncState({ x: pState.x, z: pState.z, rot: pState.rot })
      }
      if (visitorObj.waveTimer > 0) {
        visitorObj.waveTimer = Math.max(0, visitorObj.waveTimer - dt)
        visitorObj.armR.rotation.z = -2.1 + Math.sin(nowPerf * 0.018) * 0.4
      } else {
        visitorObj.armR.rotation.z *= 0.85
      }
      if (visitorObj.bubbleEl) {
        if (nowPerf < visitorObj.bubbleUntil) {
          tmpProj.set(pState.x, 1.85, pState.z).project(hallCam)
          if (tmpProj.z <= 1 && tmpProj.z >= -1) {
            visitorObj.bubbleEl.style.display = 'block'
            visitorObj.bubbleEl.style.transform = 'translate(-50%, -100%) translate(' + ((tmpProj.x * 0.5 + 0.5) * w).toFixed(1) + 'px,' + ((-tmpProj.y * 0.5 + 0.5) * h).toFixed(1) + 'px)'
          }
        } else {
          visitorObj.bubbleEl.style.display = 'none'
        }
      }
      for (const [ruid, r] of remotePlayers.entries()) {
        if (nowPerf - r.lastAt > 20000) {
          hallScene.remove(r.av.group)
          if (r.av.tagEl) r.av.tagEl.remove()
          if (r.av.bubbleEl) r.av.bubbleEl.remove()
          remotePlayers.delete(ruid)
          continue
        }
        const dx = r.tx - r.x, dz = r.tz - r.z
        const dist = Math.hypot(dx, dz)
        r.x += dx * Math.min(1, dt * 8)
        r.z += dz * Math.min(1, dt * 8)
        r.av.group.position.set(r.x, 0, r.z)
        r.av.group.rotation.y = r.rot
        if (dist > 0.05) {
          r.walkPhase += dt * 10
          r.av.legL.rotation.x = Math.sin(r.walkPhase) * 0.45
          r.av.legR.rotation.x = -Math.sin(r.walkPhase) * 0.45
        }
        if (r.av.tagEl) {
          tmpProj.set(r.x, 1.62, r.z).project(hallCam)
          if (tmpProj.z <= 1 && tmpProj.z >= -1) {
            r.av.tagEl.style.display = 'block'
            r.av.tagEl.style.transform = 'translate(-50%, -100%) translate(' + ((tmpProj.x * 0.5 + 0.5) * w).toFixed(1) + 'px,' + ((-tmpProj.y * 0.5 + 0.5) * h).toFixed(1) + 'px)'
          } else r.av.tagEl.style.display = 'none'
        }
      }

      if (shaders && shaders.hdrPipeline && typeof shaders.hdrPipeline.render === 'function') {
        shaders.hdrPipeline.render(hallScene, hallCam, wrappedTime, currentGrade)
      } else {
        renderer.render(hallScene, hallCam)
      }

      // 投影 3D 個人展台名牌（2D XZ 線段遮擋檢測 + 近景中央環缸後方標籤隱藏，避免預留展台浮於水面上）
      const camX = hallCam.position.x
      const camZ = hallCam.position.z
      const camDistToCenter = Math.hypot(camX, camZ)
      const R_OCCLUDE = 4.0
      for (let i = 0; i < pedLabels.length; i++) {
        const pl = pedLabels[i]
        const segDx = pl.x - camX
        const segDz = pl.z - camZ
        const segLenSq = segDx * segDx + segDz * segDz
        let tClose = segLenSq > 1e-6 ? -(camX * segDx + camZ * segDz) / segLenSq : 0
        tClose = Math.max(0, Math.min(1, tClose))
        const nearX = camX + segDx * tClose
        const nearZ = camZ + segDz * tClose
        const lineDistToOrigin = Math.hypot(nearX, nearZ)
        const pedDistCam = Math.hypot(segDx, segDz)
        const isOccludedByRingTank = tClose > 0.05 && tClose < 0.95 && lineDistToOrigin < R_OCCLUDE && pedDistCam > camDistToCenter

        tmpProj.set(pl.x, pl.y, pl.z).project(hallCam)
        if (tmpProj.z > 1 || tmpProj.z < -1) {
          pl.el.style.display = 'none'
          continue
        }
        const sx = (tmpProj.x * 0.5 + 0.5) * w
        const sy = (-tmpProj.y * 0.5 + 0.5) * h
        const isEmpty = pl.el.classList.contains('empty')
        const inCenterProj = Math.abs(sx - w * 0.5) < w * 0.34 && sy < h * 0.85
        if ((isEmpty && isOccludedByRingTank) || (camDistToCenter < 10.5 && isOccludedByRingTank && inCenterProj)) {
          pl.el.style.display = 'none'
          continue
        }
        pl.el.style.display = 'flex'
        pl.el.style.transform = 'translate(-50%, -100%) translate(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px)'
      }
    }

    function dispose() {
      clearInputs()
      if (typeof window !== 'undefined') {
        window.removeEventListener('keydown', onWindowKeyDown)
        window.removeEventListener('keyup', onWindowKeyUp)
        window.removeEventListener('blur', onWindowBlur)
        window.removeEventListener('pointermove', onWindowPointerMove)
        window.removeEventListener('pointerup', onWindowPointerUp)
        window.removeEventListener('pointercancel', onWindowPointerCancel)
      }
      if (domCanvas) {
        domCanvas.removeEventListener('pointerdown', onPointerDown)
        domCanvas.removeEventListener('wheel', onCanvasWheel)
      }
      safeDisposeGroup(hallScene)
      for (let i = 0; i < hallColumns.length; i++) {
        const col = hallColumns[i]
        for (let j = 0; j < col.fadeMats.length; j++) {
          const fm = col.fadeMats[j]
          if (fm && typeof fm.dispose === 'function') fm.dispose()
        }
      }
      hallColumns.length = 0
      if (labelsHost) labelsHost.innerHTML = ''
      pedHitMeshes.length = 0
      pedLabels.length = 0
      miniFishRuntimes.length = 0
      ringFishRuntimes.length = 0
      groupPellets.length = 0
    }

    return {
      poseidonCenterGroup,
      syncGroupFish,
      rebuildMemberPedestals,
      spawnGroupFeed,
      updateAndRender,
      setLabelsVisible(v) {
        if (labelsHost) labelsHost.style.display = v ? 'block' : 'none'
      },
      resetCamera() {
        setRingInspect(false)
        camState.targetYaw = 0; camState.targetPitch = 0.16; camState.targetDist = 14.2
      },
      toggleRingInspect() { setRingInspect(!ringInspectMode) },
      triggerGreeting,
      upsertRemotePlayer,
      applyTimeLighting,
      clearInputs,
      dispose,
    }
  }
`
