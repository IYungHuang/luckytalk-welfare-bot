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
    const onExitToIsland = opts.onExitToIsland || (() => {})
    const onAssetProgress = opts.onAssetProgress || null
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

    let hallShadowDirty = true
    let lastShadowAz = -999
    let lastShadowEl = -999
    // ── 固定暖金宮殿燈光系統（絕不於執行期增刪燈光或動態切換 castShadow）──
    const hemi = new THREE.HemisphereLight(0xd9c7ad, 0x29211b, 0.42)
    hallScene.add(hemi)

    const skylight = new THREE.DirectionalLight(0xffedc7, 2.35)
    skylight.position.set(11.0, 16.5, 9.5)
    skylight.castShadow = true
    skylight.shadow.mapSize.set(1024, 1024)
    skylight.shadow.radius = 2.6
    skylight.shadow.camera.near = 1.5
    skylight.shadow.camera.far = 44.0
    skylight.shadow.camera.left = -15.4
    skylight.shadow.camera.right = 15.4
    skylight.shadow.camera.top = 15.4
    skylight.shadow.camera.bottom = -15.4
    skylight.shadow.bias = -0.00045
    skylight.shadow.normalBias = 0.018
    hallScene.add(skylight)

    const warmFill = new THREE.DirectionalLight(0xffcb8a, 0.26)
    warmFill.position.set(-10.5, 6.8, -9.5)
    hallScene.add(warmFill)

    const aquaGlow = new THREE.PointLight(0x2ed1f5, 3.4, 18.5, 1.25)
    aquaGlow.position.set(0, 2.05, 0)
    hallScene.add(aquaGlow)

    const crownGlow = new THREE.PointLight(0xffe2a8, 0.95, 24.0, 1.2)
    crownGlow.position.set(0, 9.3, 0)
    hallScene.add(crownGlow)

    // ── 共享建築光影與壁燭輻射 Uniforms（由 applyTimeLighting 同步更新）──
    const hallArchUniforms = {
      uLampCol: { value: new THREE.Color(0xffc96b) },
      uLampRad: { value: 0.16 },
      uTime: sharedCaustics.uTime,
    }

    // ── 共享 PBR 材質組（支援 shaders.bindPbrMaps CC0 水合替換，全部標記 userData.shared = true）──
    function makePbrOrFallback(texOrKey, fallbackOpts, patchCfg) {
      const mOpts = Object.assign({}, fallbackOpts)
      const isKey = typeof texOrKey === 'string'
      const texSet = isKey ? (tex ? tex[texOrKey] : null) : texOrKey
      if (!isKey && texSet) {
        if (texSet.map) mOpts.map = texSet.map
        if (texSet.roughnessMap) {
          mOpts.roughnessMap = texSet.roughnessMap
          mOpts.roughness = 1.0
        }
        if (texSet.normalMap) mOpts.normalMap = texSet.normalMap
      }
      const mat = new THREE.MeshStandardMaterial(mOpts)
      if (isKey) {
        if (shaders && typeof shaders.bindPbrMaps === 'function') {
          shaders.bindPbrMaps(mat, texOrKey, {
            keepRoughness: Boolean(patchCfg && patchCfg.keepRoughness),
          })
        } else if (texSet) {
          if (texSet.map) mat.map = texSet.map
          if (texSet.normalMap) mat.normalMap = texSet.normalMap
          if (texSet.roughnessMap) {
            mat.roughnessMap = texSet.roughnessMap
            if (!(patchCfg && patchCfg.keepRoughness)) mat.roughness = 1.0
          }
        }
      }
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
      const mOpts = { color: 0xffffff, roughness: 0.26, metalness: 0.02, envMapIntensity: 0.82 }
      const mat = new THREE.MeshStandardMaterial(mOpts)
      if (patches && typeof patches.addMarbleColumnPatch === 'function') {
        patches.addMarbleColumnPatch(mat, 'hall_marble_column_v1', hallArchUniforms)
      }
      return markShared(mat)
    })()

    const wallCarraraMat = makePbrOrFallback(
      tex ? tex.carrara : null,
      { color: 0xd4bfa0, roughness: 0.50, metalness: 0.02, envMapIntensity: 0.62, side: THREE.BackSide, normalScale: new THREE.Vector2(0.85, 0.85) },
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
      { color: 0xffffff, roughness: 0.20, metalness: 0.04, envMapIntensity: 0.95, normalScale: new THREE.Vector2(1.05, 1.05) },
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
      'seiryu',
      { color: 0x9aaab2, roughness: 0.86, metalness: 0.02, envMapIntensity: 0.65, normalScale: new THREE.Vector2(0.72, 0.72) },
      {
        causticsKey: 'hall_reef_caust_v1',
        caustics: { waterLineY: 2.66, wetBand: 0.24, wetDarken: 0.64, wetRough: 0.44, strength: 1.24, maxDepth: 2.4, scale: 1.8 },
        triplanarKey: 'hall_reef_tri_v1',
        triplanar: { scale: 1.2, bumpScale: 0.014, roughAmp: 0.08, colorAmp: 0.08, detailSize: 0.035 },
      }
    )

    const ringBedMat = makePbrOrFallback(
      'sand',
      { color: 0xd8ecf2, roughness: 0.78, metalness: 0.02, envMapIntensity: 0.62, normalScale: new THREE.Vector2(0.78, 0.78) },
      {
        causticsKey: 'hall_ring_bed_v1',
        caustics: { waterLineY: 2.66, wetBand: 0.18, wetDarken: 0.74, wetRough: 0.38, strength: 1.44, maxDepth: 2.4, scale: 1.9 },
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

    // ── 大廳實體巴洛克拱門出入口（南側壁龕 i === 3，z = +14.42，附雙扇半開銅門與海島天光背景）──
    const PORTAL_BAY_INDEX = 3
    let portalHitMesh = null
    let portalVistaMat = null
    let portalLabelEl = null
    const portalWorldPos = { x: 0, y: 2.8, z: HALL_R - 0.55 }
    if (labelsHost && typeof document !== 'undefined') {
      portalLabelEl = document.createElement('button')
      portalLabelEl.type = 'button'
      portalLabelEl.className = 'aq-hall-label aq-portal-label'
      portalLabelEl.innerHTML = '<b>🚪 水族館出入口</b><span>點擊返回幸運島</span>'
      portalLabelEl.addEventListener('click', (ev) => {
        ev.stopPropagation()
        onExitToIsland()
      })
      labelsHost.appendChild(portalLabelEl)
    }

    for (let i = 0; i < COL_COUNT; i++) {
      const a = (i / COL_COUNT) * Math.PI * 2
      const bay = new THREE.Group()
      bay.position.set(Math.cos(a) * (HALL_R - 0.18), 0, Math.sin(a) * (HALL_R - 0.18))
      bay.lookAt(0, 0, 0)

      if (i === PORTAL_BAY_INDEX) {
        // 宏偉雙柱拱門門框
        for (const side of [-1, 1]) {
          const jamb = new THREE.Mesh(markShared(new THREE.BoxGeometry(0.56, 4.9, 0.72)), carraraMat)
          jamb.position.set(side * 1.78, 2.45, 0.24)
          jamb.castShadow = true; jamb.receiveShadow = true
          bay.add(jamb)
          const pCol = new THREE.Mesh(markShared(new THREE.CylinderGeometry(0.20, 0.23, 4.45, 16)), carraraMat)
          pCol.position.set(side * 1.96, 2.52, 0.58)
          pCol.castShadow = true
          bay.add(pCol)
          const pBase = new THREE.Mesh(markShared(new THREE.BoxGeometry(0.56, 0.34, 0.56)), portoroMat)
          pBase.position.set(side * 1.96, 0.17, 0.58)
          bay.add(pBase)
          const pCap = new THREE.Mesh(markShared(new THREE.BoxGeometry(0.54, 0.26, 0.54)), goldMat)
          pCap.position.set(side * 1.96, 4.86, 0.58)
          bay.add(pCap)
          // 門廊兩側暖金歡迎落地燈（僅使用 emissive 發光，不新增動態光源）
          const lPost = new THREE.Mesh(markShared(new THREE.CylinderGeometry(0.06, 0.11, 1.35, 10)), bronzeGoldMat)
          lPost.position.set(side * 2.32, 0.675, 0.92)
          bay.add(lPost)
          const lBase = new THREE.Mesh(markShared(new THREE.CylinderGeometry(0.18, 0.22, 0.16, 12)), portoroMat)
          lBase.position.set(side * 2.32, 0.08, 0.92)
          bay.add(lBase)
          const lGlobe = new THREE.Mesh(markShared(new THREE.SphereGeometry(0.16, 12, 10)), lampMat)
          lGlobe.position.set(side * 2.32, 1.48, 0.92)
          bay.add(lGlobe)
          const lCap = new THREE.Mesh(markShared(new THREE.ConeGeometry(0.15, 0.16, 10)), goldMat)
          lCap.position.set(side * 2.32, 1.66, 0.92)
          bay.add(lCap)
        }
        // 半圓拱門楣與巴洛克鎏金拱心石
        const pArch = new THREE.Mesh(markShared(new THREE.TorusGeometry(1.78, 0.24, 10, 28, Math.PI)), goldMat)
        pArch.position.set(0, 4.78, 0.34)
        bay.add(pArch)
        const pArchTrim = new THREE.Mesh(markShared(new THREE.TorusGeometry(1.98, 0.10, 8, 28, Math.PI)), carraraMat)
        pArchTrim.position.set(0, 4.78, 0.42)
        bay.add(pArchTrim)
        const pCornice = new THREE.Mesh(markShared(new THREE.BoxGeometry(4.85, 0.28, 0.92)), carraraMat)
        pCornice.position.set(0, 5.12, 0.48)
        bay.add(pCornice)
        const pKey = new THREE.Mesh(markShared(new THREE.BoxGeometry(0.46, 0.62, 0.42)), goldMat)
        pKey.position.set(0, 6.56, 0.40)
        bay.add(pKey)
        const pCrest = new THREE.Mesh(markShared(new THREE.OctahedronGeometry(0.28, 1)), goldMat)
        pCrest.position.set(0, 7.06, 0.44)
        bay.add(pCrest)

        // 門外海島天光景深（隨 applyTimeLighting 日／黃昏／夜即時連動）
        portalVistaMat = new THREE.ShaderMaterial({
          uniforms: {
            uTop: { value: new THREE.Color(0x3a82d6) },
            uHoriz: { value: new THREE.Color(0xcce6ff) },
            uSea: { value: new THREE.Color(0x1f8fa8) },
          },
          vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: [
            'uniform vec3 uTop, uHoriz, uSea; varying vec2 vUv;',
            'void main(){',
            '  vec3 col = vUv.y < 0.36 ? mix(uSea * 0.72, uHoriz, smoothstep(0.0, 0.36, vUv.y)) : mix(uHoriz, uTop, pow(clamp((vUv.y - 0.36) / 0.64, 0.0, 1.0), 0.75));',
            '  float glow = smoothstep(0.18, 0.85, 1.0 - abs(vUv.x - 0.5) * 1.9);',
            '  col += vec3(0.10, 0.14, 0.16) * glow * 0.55;',
            '  gl_FragColor = vec4(col, 1.0);',
            '}',
          ].join('\n'),
          side: THREE.FrontSide,
        })
        const vistaPlane = new THREE.Mesh(markShared(new THREE.PlaneGeometry(3.25, 6.25)), portalVistaMat)
        vistaPlane.position.set(0, 3.12, 0.04)
        bay.add(vistaPlane)

        // 雙扇半開鎏金玻璃大門
        for (const side of [-1, 1]) {
          const doorPivot = new THREE.Group()
          doorPivot.position.set(side * 1.50, 0, 0.24)
          doorPivot.rotation.y = side > 0 ? 0.86 : -0.86
          const frame = new THREE.Mesh(markShared(new THREE.BoxGeometry(1.42, 4.72, 0.10)), bronzeGoldMat)
          frame.position.set(-side * 0.71, 2.36, 0)
          doorPivot.add(frame)
          const glass = new THREE.Mesh(markShared(new THREE.BoxGeometry(1.12, 3.92, 0.06)), crystalMat)
          glass.position.set(-side * 0.71, 2.42, 0)
          doorPivot.add(glass)
          const handle = new THREE.Mesh(markShared(new THREE.CylinderGeometry(0.032, 0.032, 0.62, 8)), goldMat)
          handle.position.set(-side * 1.24, 1.35, 0.09)
          doorPivot.add(handle)
          bay.add(doorPivot)
        }

        // 門檻金邊大理石地毯
        const runnerBorder = new THREE.Mesh(markShared(new THREE.BoxGeometry(3.38, 0.03, 3.2)), goldMat)
        runnerBorder.position.set(0, 0.015, 1.85)
        bay.add(runnerBorder)
        const runnerInner = new THREE.Mesh(markShared(new THREE.BoxGeometry(3.04, 0.036, 2.95)), portoroMat)
        runnerInner.position.set(0, 0.018, 1.85)
        runnerInner.receiveShadow = true
        bay.add(runnerInner)

        // 隱藏點擊感應區
        portalHitMesh = new THREE.Mesh(
          markShared(new THREE.BoxGeometry(3.4, 5.8, 0.9)),
          markShared(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }))
        )
        portalHitMesh.position.set(0, 2.9, 0.35)
        portalHitMesh.userData.isExitPortal = true
        bay.add(portalHitMesh)

        hallScene.add(bay)
        continue
      }

      // 北側 120° 落地式水母牆區域（bay 7..11）不擺壁龕／金框／壁燈，避免穿過水母牆背板
      if (i >= 7 && i <= 11) {
        hallScene.add(bay)
        continue
      }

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

    const colShaftGeo = markShared(createFlutedShaftGeo(0.45, 0.38, 6.68, 20, 100, 8))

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

    // ── 波塞頓正後方：120°（1/3 圓牆）落地式經典冷光水母巨幕牆 ──
    const JWALL_THETA_START = Math.PI - Math.PI / 3
    const JWALL_THETA_LEN = (Math.PI * 2) / 3
    const JWALL_R_FRONT = 13.72
    const JWALL_R_BACK = 15.18
    const JWALL_Y_BOT = 0.35
    const JWALL_Y_TOP = 8.15
    const JWALL_H = JWALL_Y_TOP - JWALL_Y_BOT
    const JWALL_Y_MID = (JWALL_Y_BOT + JWALL_Y_TOP) * 0.5
    const jellyWallGroup = new THREE.Group()
    hallScene.add(jellyWallGroup)

    // 經典深海靛藍冷光背板（接入 sharedCaustics：同步太陽／月光角度 uSunDir、uCausticCol 與日／黃昏／夜色溫）
    const jellyBackMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: sharedCaustics.uTime,
        uSunDir: sharedCaustics.uSunDir,
        uCausticCol: sharedCaustics.uCausticCol,
        uCausticStr: sharedCaustics.uCausticStr,
        uDayMix: { value: 1.0 },
      },
      vertexShader: [
        'varying vec2 vUv;',
        'void main() {',
        '  vUv = uv;',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}',
      ].join('\n'),
      fragmentShader: [
        'uniform float uTime;',
        'uniform vec3 uSunDir;',
        'uniform vec3 uCausticCol;',
        'uniform float uCausticStr;',
        'uniform float uDayMix;',
        'varying vec2 vUv;',
        'float jCaustic(vec2 p, float t) {',
        '  float w1 = sin(p.x * 1.4 + t * 0.55 + sin(p.y * 1.1 - t * 0.35));',
        '  float w2 = sin(p.x * 2.2 - t * 0.42 + cos(p.y * 1.7 + t * 0.48));',
        '  float w3 = sin((p.x + p.y) * 1.8 + t * 0.31);',
        '  return pow(clamp(1.0 - abs(w1 + w2 * 0.7 + w3 * 0.5) * 0.42, 0.0, 1.0), 4.0);',
        '}',
        'void main() {',
        '  float h = clamp(vUv.y, 0.0, 1.0);',
        '  float dm = clamp(uDayMix, 0.0, 1.0);',
        '  vec3 deepBot = mix(vec3(0.002, 0.014, 0.068), vec3(0.005, 0.028, 0.098), dm);',
        '  vec3 midBlue = mix(vec3(0.006, 0.056, 0.195), vec3(0.012, 0.090, 0.245), dm);',
        '  vec3 topCyan = mix(vec3(0.020, 0.175, 0.385), vec3(0.036, 0.235, 0.445), dm);',
        '  vec3 col = mix(deepBot, midBlue, smoothstep(0.0, 0.56, h));',
        '  col = mix(col, topCyan, pow(h, 1.55));',
        '  // 多層斜射冷光水下體積光束（傾角同步 uSunDir.x）',
        '  float sunTilt = clamp(uSunDir.x * 4.2, -3.2, 3.2);',
        '  float slant = vUv.x * 18.0 + (1.0 - h) * (1.8 + sunTilt);',
        '  float cur1 = pow(0.5 + 0.5 * sin(slant * 1.05 + uTime * 0.26), 5.0);',
        '  float cur2 = pow(0.5 + 0.5 * sin(slant * 1.95 - uTime * 0.19 + 1.4), 6.0);',
        '  float cur3 = pow(0.5 + 0.5 * sin(slant * 3.10 + uTime * 0.15 + 2.8), 7.0);',
        '  float edgeVignette = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);',
        '  float rayFade = smoothstep(0.08, 0.96, h) * (0.45 + 0.55 * edgeVignette);',
        '  vec3 causTint = mix(vec3(0.14, 0.56, 0.88), uCausticCol, 0.45);',
        '  vec3 rayCol = mix(vec3(0.05, 0.28, 0.58), causTint * 0.72, dm) * (0.72 + 0.34 * clamp(uCausticStr, 0.2, 1.2));',
        '  col += rayCol * (cur1 * 0.52 + cur2 * 0.34 + cur3 * 0.20) * rayFade;',
        '  // 背板細緻波動焦散紋理',
        '  float cBack = jCaustic(vec2(vUv.x * 22.0, h * 9.0), uTime * 0.85);',
        '  col += causTint * cBack * smoothstep(0.15, 0.95, h) * 0.24 * clamp(uCausticStr, 0.35, 1.25);',
        '  // 頂部冷光折射亮緣與底部幽藍反光',
        '  float rimGlow = exp(-pow((h - 0.985) * 13.0, 2.0));',
        '  float surfShimmer = 0.84 + 0.16 * sin(vUv.x * 38.0 + uTime * 1.65);',
        '  col += mix(vec3(0.16, 0.58, 0.90), uCausticCol, 0.32) * rimGlow * 0.74 * surfShimmer;',
        '  float botGlow = exp(-pow((h - 0.025) * 11.0, 2.0));',
        '  col += vec3(0.03, 0.16, 0.34) * botGlow * 0.34;',
        '  col *= 0.80 + 0.20 * edgeVignette;',
        '  float lum = mix(1.18, 0.94, dm);',
        '  gl_FragColor = vec4(col * lum, 1.0);',
        '}',
      ].join('\n'),
      side: THREE.BackSide,
      toneMapped: true,
    })
    const jBackMesh = new THREE.Mesh(
      markShared(
        new THREE.CylinderGeometry(JWALL_R_BACK, JWALL_R_BACK, JWALL_H, 64, 1, true, JWALL_THETA_START, JWALL_THETA_LEN)
      ),
      jellyBackMat
    )
    jBackMesh.position.y = JWALL_Y_MID
    jellyWallGroup.add(jBackMesh)

    // 底部細膩深海細砂墊層（同步 sharedCaustics 雙層干涉焦散）
    const jFloorFixedGeo = markShared(new THREE.BufferGeometry())
    {
      const segs = 56
      const posArr = []
      const uvArr = []
      const idxArr = []
      for (let i = 0; i <= segs; i++) {
        const u = i / segs
        const th = JWALL_THETA_START + u * JWALL_THETA_LEN
        const s = Math.sin(th), c = Math.cos(th)
        posArr.push(s * JWALL_R_FRONT, JWALL_Y_BOT + 0.01, c * JWALL_R_FRONT)
        uvArr.push(u, 0)
        posArr.push(s * JWALL_R_BACK, JWALL_Y_BOT + 0.01, c * JWALL_R_BACK)
        uvArr.push(u, 1)
        if (i < segs) {
          const a = i * 2
          idxArr.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
        }
      }
      jFloorFixedGeo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3))
      jFloorFixedGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2))
      jFloorFixedGeo.setIndex(idxArr)
      jFloorFixedGeo.computeVertexNormals()
    }
    const jFloorMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: sharedCaustics.uTime,
        uCausticCol: sharedCaustics.uCausticCol,
        uCausticStr: sharedCaustics.uCausticStr,
        uDayMix: { value: 1.0 },
      },
      vertexShader: [
        'varying vec2 vUv;',
        'void main() {',
        '  vUv = uv;',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}',
      ].join('\n'),
      fragmentShader: [
        'uniform float uTime, uCausticStr, uDayMix;',
        'uniform vec3 uCausticCol;',
        'varying vec2 vUv;',
        'void main() {',
        '  vec2 p = vec2(vUv.x * 28.0, vUv.y * 3.8);',
        '  float a = sin(p.x * 1.3 + uTime * 0.85 + sin(p.y * 2.1 - uTime * 0.6));',
        '  float b = sin(p.x * 1.9 - uTime * 0.62 + cos(p.y * 2.7 + uTime * 0.72));',
        '  float c = pow(clamp(1.0 - abs(a + b) * 0.48, 0.0, 1.0), 4.5);',
        '  float d = pow(clamp(1.0 - abs(sin((p.x - p.y) * 1.7 + uTime * 0.55)), 0.0, 1.0), 5.0);',
        '  vec3 baseSand = mix(vec3(0.014, 0.048, 0.115), vec3(0.025, 0.075, 0.145), vUv.y);',
        '  vec3 causTint = mix(vec3(0.14, 0.56, 0.88), uCausticCol, 0.45);',
        '  vec3 causCol = causTint * (c * 0.72 + d * 0.36) * clamp(uCausticStr, 0.35, 1.25);',
        '  float edgeFade = smoothstep(0.0, 0.14, vUv.y) * smoothstep(1.0, 0.76, vUv.y);',
        '  vec3 col = baseSand + causCol * (0.45 + 0.55 * edgeFade) * mix(1.18, 0.88, clamp(uDayMix, 0.0, 1.0));',
        '  gl_FragColor = vec4(col, 1.0);',
        '}',
      ].join('\n'),
      side: THREE.DoubleSide,
    })
    jellyWallGroup.add(new THREE.Mesh(jFloorFixedGeo, jFloorMat))

    // 水母牆前方大理石地板的冷藍焦散倒影弧帶（呼應波塞頓大缸 floorCausticMat）
    const jHallFloorSpillGeo = markShared(new THREE.BufferGeometry())
    {
      const segs = 56
      const rIn = 11.35
      const rOut = JWALL_R_FRONT - 0.04
      const posArr = []
      const uvArr = []
      const idxArr = []
      for (let i = 0; i <= segs; i++) {
        const u = i / segs
        const th = JWALL_THETA_START + u * JWALL_THETA_LEN
        const s = Math.sin(th), c = Math.cos(th)
        posArr.push(s * rIn, 0.018, c * rIn)
        uvArr.push(u, 0)
        posArr.push(s * rOut, 0.018, c * rOut)
        uvArr.push(u, 1)
        if (i < segs) {
          const a = i * 2
          idxArr.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
        }
      }
      jHallFloorSpillGeo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3))
      jHallFloorSpillGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2))
      jHallFloorSpillGeo.setIndex(idxArr)
      jHallFloorSpillGeo.computeVertexNormals()
    }
    const jHallFloorSpillMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: sharedCaustics.uTime,
        uCausticCol: sharedCaustics.uCausticCol,
        uDayMix: { value: 1.0 },
      },
      vertexShader: [
        'varying vec2 vUv;',
        'void main() {',
        '  vUv = uv;',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}',
      ].join('\n'),
      fragmentShader: [
        'uniform float uTime, uDayMix;',
        'uniform vec3 uCausticCol;',
        'varying vec2 vUv;',
        'void main() {',
        '  vec2 p = vec2(vUv.x * 26.0, vUv.y * 5.2);',
        '  float a = sin(p.x * 1.15 + uTime * 0.72 + sin(p.y * 2.0 - uTime * 0.48));',
        '  float b = sin(p.x * 1.85 - uTime * 0.56 + cos(p.y * 2.5 + uTime * 0.62));',
        '  float c = pow(clamp(1.0 - abs(a + b) * 0.46, 0.0, 1.0), 4.0);',
        '  float edgeX = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);',
        '  float spillY = smoothstep(0.0, 0.96, vUv.y) * smoothstep(1.0, 0.92, vUv.y);',
        '  vec3 col = mix(vec3(0.08, 0.44, 0.78), uCausticCol, 0.35);',
        '  float nightBoost = 1.0 - clamp(uDayMix, 0.0, 1.0) * 0.55;',
        '  float alpha = clamp((0.045 + c * 0.12) * spillY * edgeX * nightBoost, 0.0, 0.16);',
        '  gl_FragColor = vec4(col, alpha);',
        '}',
      ].join('\n'),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    })
    const jHallFloorSpillMesh = new THREE.Mesh(jHallFloorSpillGeo, jHallFloorSpillMat)
    jHallFloorSpillMesh.renderOrder = 1
    jellyWallGroup.add(jHallFloorSpillMesh)

    // 頂部動態波光水面（多向毛細氣泡破水漣漪，呼應下方 360 顆上升微氣泡）
    const jTopWaterGeo = markShared(new THREE.BufferGeometry())
    {
      const segs = 56
      const posArr = []
      const uvArr = []
      const idxArr = []
      for (let i = 0; i <= segs; i++) {
        const u = i / segs
        const th = JWALL_THETA_START + u * JWALL_THETA_LEN
        const s = Math.sin(th), c = Math.cos(th)
        posArr.push(s * JWALL_R_FRONT, JWALL_Y_TOP - 0.08, c * JWALL_R_FRONT)
        uvArr.push(u, 0)
        posArr.push(s * JWALL_R_BACK, JWALL_Y_TOP - 0.08, c * JWALL_R_BACK)
        uvArr.push(u, 1)
        if (i < segs) {
          const a = i * 2
          idxArr.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
        }
      }
      jTopWaterGeo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3))
      jTopWaterGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2))
      jTopWaterGeo.setIndex(idxArr)
      jTopWaterGeo.computeVertexNormals()
    }
    const jTopWaterMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: sharedCaustics.uTime,
        uCausticCol: sharedCaustics.uCausticCol,
      },
      vertexShader: [
        'uniform float uTime;',
        'varying vec2 vUv;',
        'varying float vWave;',
        'void main() {',
        '  vUv = uv;',
        '  vec3 p = position;',
        '  float w = sin(uv.x * 46.0 + uTime * 1.45) * 0.022 + cos(uv.y * 12.0 - uTime * 1.1) * 0.018;',
        '  float rip = sin(uv.x * 84.0 - uTime * 2.4 + uv.y * 18.0) * 0.008;',
        '  p.y += w + rip;',
        '  vWave = w + rip;',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);',
        '}',
      ].join('\n'),
      fragmentShader: [
        'uniform float uTime;',
        'uniform vec3 uCausticCol;',
        'varying vec2 vUv;',
        'varying float vWave;',
        'void main() {',
        '  float r1 = pow(0.5 + 0.5 * sin(vUv.x * 54.0 + uTime * 1.8 + vUv.y * 10.0), 4.0);',
        '  float r2 = pow(0.5 + 0.5 * sin(vUv.x * 32.0 - uTime * 1.35 + vUv.y * 16.0), 5.0);',
        '  // 對齊左(0.17)、中(0.50)、右(0.83)三座高速噴發泡泡柱的破水毛細漣漪中心',
        '  float b1 = sin(length((vUv - vec2(0.17, 0.82)) * vec2(14.0, 4.0)) * 9.0 - uTime * 5.0) * 0.5 + 0.5;',
        '  float b2 = sin(length((vUv - vec2(0.50, 0.82)) * vec2(14.0, 4.0)) * 10.0 - uTime * 4.6 + 1.7) * 0.5 + 0.5;',
        '  float b3 = sin(length((vUv - vec2(0.83, 0.82)) * vec2(14.0, 4.0)) * 9.5 - uTime * 5.2 + 3.1) * 0.5 + 0.5;',
        '  float bubRip = pow(max(b1 * 0.55, max(b2 * 0.58, b3 * 0.55)), 2.8) * 0.55;',
        '  vec3 hiCol = mix(vec3(0.68, 0.94, 1.0), uCausticCol, 0.35);',
        '  vec3 col = mix(vec3(0.08, 0.42, 0.68), hiCol, clamp(r1 * 0.55 + r2 * 0.40 + bubRip, 0.0, 1.0));',
        '  float alpha = clamp(0.42 + r1 * 0.24 + r2 * 0.16 + bubRip * 0.26 + vWave * 3.0, 0.28, 0.88);',
        '  gl_FragColor = vec4(col, alpha);',
        '}',
      ].join('\n'),
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    jellyWallGroup.add(new THREE.Mesh(jTopWaterGeo, jTopWaterMat))

    // 落地式低矮黑金大理石踢腳底座＋頂部暖金壓條＋隱藏冷光燈帶
    const makeArcBoxBand = (rIn, rOut, y0, y1, mat) => {
      const segs = 56
      const pos = []
      const idx = []
      for (let i = 0; i <= segs; i++) {
        const th = JWALL_THETA_START + (i / segs) * JWALL_THETA_LEN
        const s = Math.sin(th), c = Math.cos(th)
        pos.push(s * rIn, y0, c * rIn)
        pos.push(s * rIn, y1, c * rIn)
        pos.push(s * rOut, y1, c * rOut)
        pos.push(s * rOut, y0, c * rOut)
        if (i < segs) {
          const b = i * 4, n = b + 4
          // front face (facing hall center)
          idx.push(b, b + 1, n, b + 1, n + 1, n)
          // top face
          idx.push(b + 1, b + 2, n + 1, b + 2, n + 2, n + 1)
          // bottom face
          idx.push(b + 3, b, n + 3, b, n, n + 3)
        }
      }
      const g = markShared(new THREE.BufferGeometry())
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      g.setIndex(idx)
      g.computeVertexNormals()
      const m = new THREE.Mesh(g, mat)
      m.receiveShadow = true
      return m
    }
    jellyWallGroup.add(makeArcBoxBand(JWALL_R_FRONT - 0.10, JWALL_R_BACK + 0.08, 0.0, JWALL_Y_BOT, portoroMat))
    jellyWallGroup.add(makeArcBoxBand(JWALL_R_FRONT - 0.13, JWALL_R_FRONT + 0.08, JWALL_Y_BOT - 0.04, JWALL_Y_BOT + 0.03, goldMat))
    jellyWallGroup.add(makeArcBoxBand(JWALL_R_FRONT - 0.14, JWALL_R_BACK + 0.10, JWALL_Y_TOP, JWALL_Y_TOP + 0.42, portoroMat))
    jellyWallGroup.add(makeArcBoxBand(JWALL_R_FRONT - 0.17, JWALL_R_FRONT + 0.06, JWALL_Y_TOP - 0.05, JWALL_Y_TOP + 0.06, goldMat))

    const jColdLedMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc })
    const jLedTop = makeArcBoxBand(JWALL_R_FRONT + 0.04, JWALL_R_FRONT + 0.22, JWALL_Y_TOP - 0.06, JWALL_Y_TOP, jColdLedMat)
    jellyWallGroup.add(jLedTop)

    // 兩端封板與兩條細長暖金垂直分格框（三連幅全景）
    const endCapGeo = markShared(new THREE.BoxGeometry(0.24, JWALL_Y_TOP + 0.42, JWALL_R_BACK - JWALL_R_FRONT + 0.28))
    const mullionGeo = markShared(new THREE.BoxGeometry(0.09, JWALL_H + 0.08, 0.16))
    for (let k = 0; k <= 3; k++) {
      const th = JWALL_THETA_START + (k / 3) * JWALL_THETA_LEN
      const s = Math.sin(th), c = Math.cos(th)
      if (k === 0 || k === 3) {
        const rm = (JWALL_R_FRONT + JWALL_R_BACK) * 0.5
        const cap = new THREE.Mesh(endCapGeo, portoroMat)
        cap.position.set(s * rm, (JWALL_Y_TOP + 0.42) * 0.5, c * rm)
        cap.rotation.y = th
        jellyWallGroup.add(cap)
        const trimCap = new THREE.Mesh(mullionGeo, goldMat)
        trimCap.position.set(s * (JWALL_R_FRONT - 0.06), JWALL_Y_MID, c * (JWALL_R_FRONT - 0.06))
        trimCap.rotation.y = th
        jellyWallGroup.add(trimCap)
      } else {
        const mul = new THREE.Mesh(mullionGeo, bronzeGoldMat)
        mul.position.set(s * (JWALL_R_FRONT - 0.03), JWALL_Y_MID, c * (JWALL_R_FRONT - 0.03))
        mul.rotation.y = th
        jellyWallGroup.add(mul)
      }
    }

    // 落地式超白彎曲觀賞玻璃（Fresnel 邊緣冷青折射＋緩慢滑動反光高光）
    const jGlassMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 } },
      vertexShader: [
        'varying vec2 vUv;',
        'varying vec3 vNormalW;',
        'varying vec3 vViewDir;',
        'void main() {',
        '  vUv = uv;',
        '  vec4 wp = modelMatrix * vec4(position, 1.0);',
        '  vNormalW = normalize(mat3(modelMatrix) * normal);',
        '  vViewDir = normalize(cameraPosition - wp.xyz);',
        '  gl_Position = projectionMatrix * viewMatrix * wp;',
        '}',
      ].join('\n'),
      fragmentShader: [
        'uniform float uTime;',
        'varying vec2 vUv;',
        'varying vec3 vNormalW;',
        'varying vec3 vViewDir;',
        'void main() {',
        '  float ndv = abs(dot(normalize(vNormalW), normalize(vViewDir)));',
        '  float fres = pow(1.0 - clamp(ndv, 0.0, 1.0), 2.8);',
        '  float sheen = pow(max(0.0, 1.0 - abs(vUv.x - fract(uTime * 0.035) * 1.4 + 0.2) * 5.2), 3.0) * 0.14;',
        '  float edgeY = smoothstep(0.0, 0.04, vUv.y) * smoothstep(1.0, 0.96, vUv.y);',
        '  float edgeTint = (1.0 - edgeY) * 0.28;',
        '  vec3 col = mix(vec3(0.55, 0.86, 1.0), vec3(0.88, 0.97, 1.0), clamp(fres + sheen, 0.0, 1.0));',
        '  float alpha = clamp(0.045 + fres * 0.22 + sheen * 0.35 + edgeTint * 0.45, 0.04, 0.34);',
        '  gl_FragColor = vec4(col, alpha);',
        '}',
      ].join('\n'),
      transparent: true,
      depthWrite: false,
      side: THREE.BackSide,
    })
    const jGlassMesh = new THREE.Mesh(
      markShared(
        new THREE.CylinderGeometry(JWALL_R_FRONT, JWALL_R_FRONT, JWALL_H, 64, 1, true, JWALL_THETA_START, JWALL_THETA_LEN)
      ),
      jGlassMat
    )
    jGlassMesh.position.y = JWALL_Y_MID
    jGlassMesh.renderOrder = 5
    jellyWallGroup.add(jGlassMesh)

    // 中層與後層半透明冷光體積光幕（插在水母群之間，讓前排水母游在光束前、後排半隱於光霧中）
    const jVolLayerMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: sharedCaustics.uTime,
        uSunDir: sharedCaustics.uSunDir,
        uCausticCol: sharedCaustics.uCausticCol,
        uDayMix: jellyBackMat.uniforms.uDayMix,
      },
      vertexShader: [
        'varying vec2 vUv;',
        'void main() {',
        '  vUv = uv;',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}',
      ].join('\n'),
      fragmentShader: [
        'uniform float uTime, uDayMix;',
        'uniform vec3 uSunDir, uCausticCol;',
        'varying vec2 vUv;',
        'void main() {',
        '  float h = clamp(vUv.y, 0.0, 1.0);',
        '  float sunTilt = clamp(uSunDir.x * 4.0, -3.0, 3.0);',
        '  float s = vUv.x * 16.0 + (1.0 - h) * (1.7 + sunTilt);',
        '  float r1 = pow(0.5 + 0.5 * sin(s * 1.10 + uTime * 0.24), 5.0);',
        '  float r2 = pow(0.5 + 0.5 * sin(s * 2.15 - uTime * 0.18 + 1.9), 6.0);',
        '  float edgeX = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);',
        '  float vFade = smoothstep(0.04, 0.42, h) * smoothstep(1.0, 0.82, h);',
        '  vec3 col = mix(vec3(0.04, 0.26, 0.52), uCausticCol, 0.35);',
        '  float haze = 0.038 * (1.0 - h * 0.45);',
        '  float ray = (r1 * 0.085 + r2 * 0.050) * smoothstep(0.18, 0.96, h);',
        '  float alpha = clamp((haze + ray) * edgeX * vFade * mix(1.22, 0.92, clamp(uDayMix, 0.0, 1.0)), 0.0, 0.16);',
        '  gl_FragColor = vec4(col, alpha);',
        '}',
      ].join('\n'),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
    })
    const jVolDeepMesh = new THREE.Mesh(
      markShared(new THREE.CylinderGeometry(14.82, 14.82, JWALL_H, 48, 1, true, JWALL_THETA_START, JWALL_THETA_LEN)),
      jVolLayerMat
    )
    jVolDeepMesh.position.y = JWALL_Y_MID
    jVolDeepMesh.renderOrder = 1
    jellyWallGroup.add(jVolDeepMesh)
    const jVolMidMesh = new THREE.Mesh(
      markShared(new THREE.CylinderGeometry(14.32, 14.32, JWALL_H, 48, 1, true, JWALL_THETA_START, JWALL_THETA_LEN)),
      jVolLayerMat
    )
    jVolMidMesh.position.y = JWALL_Y_MID
    jVolMidMesh.renderOrder = 3
    jellyWallGroup.add(jVolMidMesh)

    // 雙層微小氣泡簾幕（360 顆：前景視差柔焦氣泡＋中前層結晶氣泡＋底層霧化氣泡簾，單一 Draw Call）
    const JWALL_BUB_COUNT = 360
    const jbPos = new Float32Array(JWALL_BUB_COUNT * 3)
    const jbSeed = new Float32Array(JWALL_BUB_COUNT * 3)
    for (let i = 0; i < JWALL_BUB_COUNT; i++) {
      const isFg = i < 65
      const isCurtain = !isFg && i < 250
      const th = JWALL_THETA_START + 0.025 + Math.random() * (JWALL_THETA_LEN - 0.05)
      const rad = isFg
        ? JWALL_R_FRONT + 0.08 + Math.random() * 0.14
        : isCurtain
          ? JWALL_R_BACK - 0.09 - Math.random() * 0.24
          : JWALL_R_FRONT + 0.26 + Math.random() * (JWALL_R_BACK - JWALL_R_FRONT - 0.56)
      jbPos[i * 3] = Math.sin(th) * rad
      jbPos[i * 3 + 1] = JWALL_Y_BOT + 0.08 + Math.random() * (JWALL_H - 0.16)
      jbPos[i * 3 + 2] = Math.cos(th) * rad
      jbSeed[i * 3] = Math.random() * 6.28318
      jbSeed[i * 3 + 1] = isFg ? 0.24 + Math.random() * 0.28 : isCurtain ? 0.34 + Math.random() * 0.46 : 0.18 + Math.random() * 0.32
      jbSeed[i * 3 + 2] = isFg ? (0.85 + Math.random() * 1.15) * 1.35 : isCurtain ? 0.42 + Math.random() * 0.72 : 0.72 + Math.random() * 1.45
    }
    const jbGeo = markShared(new THREE.BufferGeometry())
    jbGeo.setAttribute('position', new THREE.BufferAttribute(jbPos, 3))
    jbGeo.setAttribute('aSeed', new THREE.BufferAttribute(jbSeed, 3))
    const jbMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uYBot: { value: JWALL_Y_BOT + 0.06 },
        uH: { value: JWALL_H - 0.14 },
        uPixelRatio: { value: Math.min(2, window.devicePixelRatio || 1) },
      },
      vertexShader: [
        'uniform float uTime, uYBot, uH, uPixelRatio;',
        'attribute vec3 aSeed;',
        'varying float vAlpha;',
        'void main() {',
        '  vec3 p = position;',
        '  float span = max(1.0, uH);',
        '  float yRel = mod(p.y - uYBot + uTime * aSeed.y, span);',
        '  float hFrac = yRel / span;',
        '  p.y = uYBot + yRel;',
        '  // 水流渦旋搖曳＋越高減壓微膨脹',
        '  float swayAmp = 0.045 + hFrac * 0.075;',
        '  p.x += sin(uTime * 1.35 + aSeed.x + yRel * 1.15) * swayAmp;',
        '  p.z += cos(uTime * 1.05 + aSeed.x * 1.4 + yRel * 0.88) * (swayAmp * 0.72);',
        '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
        '  float depth = max(1.5, -mv.z);',
        '  float expand = 0.82 + hFrac * 0.56;',
        '  gl_PointSize = clamp((17.5 * aSeed.z * expand * uPixelRatio) / depth, 1.4, 8.8);',
        '  float fade = smoothstep(0.0, 0.42, yRel) * smoothstep(span, span - 0.62, yRel);',
        '  vAlpha = fade * (0.24 + 0.28 * sin(uTime * 2.4 + aSeed.x));',
        '  gl_Position = projectionMatrix * mv;',
        '}',
      ].join('\n'),
      fragmentShader: [
        'varying float vAlpha;',
        'void main() {',
        '  float d = length(gl_PointCoord - vec2(0.5));',
        '  if (d > 0.5) discard;',
        '  float rim = smoothstep(0.5, 0.22, d) * smoothstep(0.06, 0.36, d);',
        '  float spec1 = smoothstep(0.22, 0.0, length(gl_PointCoord - vec2(0.35, 0.33)));',
        '  float spec2 = smoothstep(0.14, 0.0, length(gl_PointCoord - vec2(0.66, 0.68))) * 0.45;',
        '  vec3 col = mix(vec3(0.58, 0.88, 1.0), vec3(0.96, 0.99, 1.0), clamp(spec1 + spec2, 0.0, 1.0));',
        '  gl_FragColor = vec4(col, vAlpha * (rim * 0.82 + spec1 * 0.95 + spec2 * 0.55));',
        '}',
      ].join('\n'),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const jbPts = new THREE.Points(jbGeo, jbMat)
    jbPts.renderOrder = 4
    jellyWallGroup.add(jbPts)

    // 深海懸浮微粒／海洋雪（180 顆：前景柔焦視差微粒＋深層星塵微粒）
    const JWALL_SNOW_COUNT = 180
    const jsPos = new Float32Array(JWALL_SNOW_COUNT * 3)
    const jsSeed = new Float32Array(JWALL_SNOW_COUNT * 3)
    for (let i = 0; i < JWALL_SNOW_COUNT; i++) {
      const isFg = i < 34
      const th = JWALL_THETA_START + 0.03 + Math.random() * (JWALL_THETA_LEN - 0.06)
      const rad = isFg
        ? JWALL_R_FRONT + 0.08 + Math.random() * 0.14
        : JWALL_R_FRONT + 0.26 + Math.random() * (JWALL_R_BACK - JWALL_R_FRONT - 0.50)
      jsPos[i * 3] = Math.sin(th) * rad
      jsPos[i * 3 + 1] = JWALL_Y_BOT + 0.25 + Math.random() * (JWALL_H - 0.5)
      jsPos[i * 3 + 2] = Math.cos(th) * rad
      jsSeed[i * 3] = Math.random() * 6.28318
      jsSeed[i * 3 + 1] = 0.04 + Math.random() * 0.08
      jsSeed[i * 3 + 2] = isFg ? (0.65 + Math.random() * 0.85) * 1.35 : 0.45 + Math.random() * 0.95
    }
    const jsGeo = markShared(new THREE.BufferGeometry())
    jsGeo.setAttribute('position', new THREE.BufferAttribute(jsPos, 3))
    jsGeo.setAttribute('aSeed', new THREE.BufferAttribute(jsSeed, 3))
    const jsMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(2, window.devicePixelRatio || 1) },
      },
      vertexShader: [
        'uniform float uTime, uPixelRatio;',
        'attribute vec3 aSeed;',
        'varying float vAlpha;',
        'void main() {',
        '  vec3 p = position;',
        '  p.x += sin(uTime * 0.24 + aSeed.x) * 0.18;',
        '  p.y += cos(uTime * 0.19 + aSeed.x * 1.4) * 0.14;',
        '  p.z += sin(uTime * 0.16 + aSeed.x * 0.9) * 0.12;',
        '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
        '  float depth = max(1.5, -mv.z);',
        '  gl_PointSize = clamp((13.0 * aSeed.z * uPixelRatio) / depth, 1.0, 4.2);',
        '  vAlpha = 0.16 + 0.18 * (0.5 + 0.5 * sin(uTime * 1.4 + aSeed.x * 2.1));',
        '  gl_Position = projectionMatrix * mv;',
        '}',
      ].join('\n'),
      fragmentShader: [
        'varying float vAlpha;',
        'void main() {',
        '  float d = length(gl_PointCoord - vec2(0.5));',
        '  if (d > 0.5) discard;',
        '  float bokeh = pow(smoothstep(0.5, 0.0, d), 1.8);',
        '  gl_FragColor = vec4(vec3(0.68, 0.92, 1.0), vAlpha * bokeh);',
        '}',
      ].join('\n'),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const jsPts = new THREE.Points(jsGeo, jsMat)
    jsPts.renderOrder = 4
    jellyWallGroup.add(jsPts)

    // 左(0.17)、中(0.50)、右(0.83) 三座綿密細緻且較快速噴發的泡泡柱（共 1350 顆，單一 GPU Draw Call）
    const JCOL_COUNT = 1350
    const jColPos = new Float32Array(JCOL_COUNT * 3)
    const jColAttr = new Float32Array(JCOL_COUNT * 4)
    const jColFracs = [0.17, 0.50, 0.83]
    for (let i = 0; i < JCOL_COUNT; i++) {
      const colFrac = jColFracs[i % 3]
      const th = JWALL_THETA_START + colFrac * JWALL_THETA_LEN
      const rad = JWALL_R_BACK - 0.32 + (Math.random() - 0.5) * 0.14
      jColPos[i * 3] = Math.sin(th) * rad
      jColPos[i * 3 + 1] = JWALL_Y_BOT + 0.05 + Math.random() * (JWALL_H - 0.12)
      jColPos[i * 3 + 2] = Math.cos(th) * rad
      jColAttr[i * 4] = Math.random() * 6.28318 // phase
      jColAttr[i * 4 + 1] = 1.35 + Math.random() * 0.85 // brisker upward jet
      jColAttr[i * 4 + 2] = 0.34 + Math.random() * 0.58 // ultra-fine mist + crisp tiny bubbles
      jColAttr[i * 4 + 3] = (Math.random() - 0.5) * 1.15 // tighter cohesive column plume
    }
    const jColGeo = markShared(new THREE.BufferGeometry())
    jColGeo.setAttribute('position', new THREE.BufferAttribute(jColPos, 3))
    jColGeo.setAttribute('aCol', new THREE.BufferAttribute(jColAttr, 4))
    const jColBubMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: sharedCaustics.uTime,
        uYBot: { value: JWALL_Y_BOT + 0.04 },
        uH: { value: JWALL_H - 0.10 },
        uPixelRatio: { value: Math.min(2, window.devicePixelRatio || 1) },
      },
      vertexShader: [
        'uniform float uTime, uYBot, uH, uPixelRatio;',
        'attribute vec4 aCol;',
        'varying float vAlpha;',
        'void main() {',
        '  vec3 p = position;',
        '  float span = max(1.0, uH);',
        '  float yRel = mod(p.y - uYBot + uTime * aCol.y, span);',
        '  float hFrac = yRel / span;',
        '  p.y = uYBot + yRel;',
        '  // 底部緊密噴嘴向上呈羽狀微散開＋渦流輕搖',
        '  float plume = aCol.w * (0.04 + hFrac * 0.24);',
        '  float turb = sin(uTime * 3.1 + aCol.x + yRel * 2.2) * (0.02 + hFrac * 0.09);',
        '  float turbZ = cos(uTime * 2.6 + aCol.x * 1.3 + yRel * 1.8) * (0.02 + hFrac * 0.06);',
        '  p.x += plume + turb;',
        '  p.z += turbZ;',
        '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
        '  float depth = max(1.5, -mv.z);',
        '  float expand = 0.72 + hFrac * 0.55;',
        '  gl_PointSize = clamp((24.0 * aCol.z * expand * uPixelRatio) / depth, 1.8, 7.2);',
        '  float fade = smoothstep(0.0, 0.08, hFrac) * smoothstep(1.0, 0.88, hFrac);',
        '  vAlpha = fade * (0.52 + 0.30 * sin(uTime * 4.4 + aCol.x));',
        '  gl_Position = projectionMatrix * mv;',
        '}',
      ].join('\n'),
      fragmentShader: [
        'varying float vAlpha;',
        'void main() {',
        '  float d = length(gl_PointCoord - vec2(0.5));',
        '  if (d > 0.5) discard;',
        '  float core = smoothstep(0.5, 0.10, d);',
        '  float spec = smoothstep(0.24, 0.0, length(gl_PointCoord - vec2(0.36, 0.34)));',
        '  vec3 col = mix(vec3(0.76, 0.96, 1.0), vec3(1.0, 1.0, 1.0), spec);',
        '  gl_FragColor = vec4(col, vAlpha * (core * 0.85 + spec * 0.95));',
        '}',
      ].join('\n'),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const jColBubPts = new THREE.Points(jColGeo, jColBubMat)
    jColBubPts.renderOrder = 4
    jellyWallGroup.add(jColBubPts)

    // 水母牆內的 206 隻 CC0 水母（7 個自然聚落 Smack ＋ 18 隻獨行個體；隨機 50 隻前後景深度漫遊）
    const jellyTimeUniform = { value: 0 }
    const jellyInstBatches = []
    const JELLY_SPECS = []
    {
      const kinds = ['moon', 'pink', 'box']
      const JELLY_CLUSTERS = [
        { frac: 0.14, y: 5.5, rBase: 0.58, tier: 0.5, sFrac: 0.085, sY: 1.15, dom: 'moon', count: 32, dir: 1 },
        { frac: 0.20, y: 2.3, rBase: 0.34, tier: 0.0, sFrac: 0.075, sY: 0.95, dom: 'pink', count: 24, dir: 1 },
        { frac: 0.36, y: 4.2, rBase: 1.08, tier: 1.0, sFrac: 0.080, sY: 1.25, dom: 'box', count: 28, dir: -1 },
        { frac: 0.52, y: 6.1, rBase: 0.72, tier: 0.5, sFrac: 0.085, sY: 0.95, dom: 'moon', count: 26, dir: 1 },
        { frac: 0.68, y: 3.6, rBase: 0.36, tier: 0.0, sFrac: 0.085, sY: 1.15, dom: 'pink', count: 32, dir: -1 },
        { frac: 0.84, y: 5.7, rBase: 1.12, tier: 1.0, sFrac: 0.075, sY: 1.10, dom: 'box', count: 26, dir: -1 },
        { frac: 0.82, y: 2.1, rBase: 0.66, tier: 0.5, sFrac: 0.075, sY: 0.85, dom: 'box', count: 20, dir: 1 },
      ]
      const countsLeft = { moon: 69, pink: 69, box: 68 }
      const pickKind = (dom, idx) => {
        if (countsLeft[dom] > 0 && idx % 5 !== 0) {
          countsLeft[dom]--
          return dom
        }
        const alt = kinds.find((k) => countsLeft[k] > 0) || dom
        countsLeft[alt]--
        return alt
      }
      const pseudo = (seed) => {
        const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453
        return x - Math.floor(x)
      }
      let idx = 0
      for (let c = 0; c < JELLY_CLUSTERS.length; c++) {
        const cl = JELLY_CLUSTERS[c]
        for (let k = 0; k < cl.count; k++) {
          const i = idx++
          // 三個均勻亂數相加模擬高斯核心群聚（中心密、外圍疏）
          const gF = (pseudo(i * 3.1 + 1.2) + pseudo(i * 5.7 + 4.3) + pseudo(i * 7.3 + 2.1) - 1.5) * 0.68
          const gY = (pseudo(i * 2.9 + 6.4) + pseudo(i * 4.3 + 0.8) + pseudo(i * 8.1 + 3.5) - 1.5) * 0.68
          const gR = (pseudo(i * 6.1 + 1.7) + pseudo(i * 3.7 + 5.2) - 1.0) * 0.55
          const h3 = pseudo(i * 9.3 + 0.5)
          const kind = pickKind(cl.dom, k)
          const depthRover = (i * 13 + 5) % 206 < 50
          const scMult = depthRover ? 0.96 : cl.tier === 0.0 ? 1.18 : cl.tier === 0.5 ? 0.94 : 0.58
          const baseSc = kind === 'moon' ? 0.24 + h3 * 0.14 : kind === 'box' ? 0.22 + h3 * 0.12 : 0.20 + h3 * 0.11
          JELLY_SPECS.push({
            kind,
            depthTier: depthRover ? -1.0 : cl.tier,
            depthRover,
            roverFreq: 0.18 + h3 * 0.13,
            roverPhase: (i * 2.39) % 6.28318,
            frac: Math.max(0.03, Math.min(0.97, cl.frac + gF * cl.sFrac)),
            rOff: Math.max(0.22, Math.min(1.36, cl.rBase + gR * 0.22)),
            y: Math.max(0.88, Math.min(7.52, cl.y + gY * cl.sY)),
            sc: baseSc * scMult,
            ph: (i * 1.93) % 6.28318,
            spd: 0.78 + h3 * 0.44,
            dir: cl.dir,
          })
        }
      }
      // 剩餘 18 隻獨行漫遊個體，自然穿過聚落之間的深藍光束留白通道
      const remaining = 206 - JELLY_SPECS.length
      for (let s = 0; s < remaining; s++) {
        const i = idx++
        const h1 = pseudo(i * 4.1 + 2.3)
        const h2 = pseudo(i * 6.7 + 1.1)
        const h3 = pseudo(i * 8.9 + 3.7)
        const kind = kinds.find((k) => countsLeft[k] > 0) || kinds[s % 3]
        countsLeft[kind]--
        const depthRover = (i * 13 + 5) % 206 < 50
        const tier = s % 3 === 0 ? 0.0 : s % 3 === 1 ? 0.5 : 1.0
        const scMult = depthRover ? 0.96 : tier === 0.0 ? 1.18 : tier === 0.5 ? 0.94 : 0.58
        const baseSc = kind === 'moon' ? 0.24 + h3 * 0.14 : kind === 'box' ? 0.22 + h3 * 0.12 : 0.20 + h3 * 0.11
        JELLY_SPECS.push({
          kind,
          depthTier: depthRover ? -1.0 : tier,
          depthRover,
          roverFreq: 0.18 + h3 * 0.13,
          roverPhase: (i * 2.39) % 6.28318,
          frac: 0.05 + h1 * 0.90,
          rOff: tier === 0.0 ? 0.26 + h2 * 0.22 : tier === 0.5 ? 0.58 + h2 * 0.30 : 0.96 + h2 * 0.38,
          y: 1.05 + h2 * 6.35,
          sc: baseSc * scMult,
          ph: (i * 1.93) % 6.28318,
          spd: 0.78 + h3 * 0.44,
          dir: s % 2 === 0 ? 1 : -1,
        })
      }
    }
    ;(async () => {
      try {
        const mod = await import('/api/arcade/assets/jsm/loaders/GLTFLoader.js')
        const GLTFLoader = mod.GLTFLoader || mod.default
        if (!GLTFLoader) return
        const loader = new GLTFLoader()
        const loadJelly = async (key, url) => {
          window.__LT_JELLY_CACHE__ = window.__LT_JELLY_CACHE__ || {}
          if (window.__LT_JELLY_CACHE__[key]) return window.__LT_JELLY_CACHE__[key]
          let buf = null
          try {
            if (typeof caches !== 'undefined') {
              const cache = await caches.open('lt-aquarium-assets-v3')
              const hit = await cache.match(url)
              if (hit) buf = await hit.arrayBuffer()
              else {
                const res = await fetch(url)
                if (res.ok) {
                  await cache.put(url, res.clone())
                  buf = await res.arrayBuffer()
                }
              }
            } else {
              const res = await fetch(url)
              if (res.ok) buf = await res.arrayBuffer()
            }
          } catch {}
          if (!buf) return null
          const parsed = await new Promise((resolve, reject) => loader.parse(buf, '', resolve, reject))
          const root = parsed && parsed.scene ? parsed.scene : null
          if (!root) return null
          let meshRef = null
          root.traverse((o) => {
            if (!meshRef && o.isMesh) meshRef = o
          })
          if (!meshRef) return null
          const box = new THREE.Box3().setFromObject(root)
          const sz = new THREE.Vector3(), ct = new THREE.Vector3()
          box.getSize(sz)
          box.getCenter(ct)
          const maxD = Math.max(0.001, sz.x, sz.y, sz.z)
          const geo = meshRef.geometry.clone()
          geo.translate(-ct.x, -ct.y, -ct.z)
          const entry = { root, geo, mat: meshRef.material, center: ct, normScale: 1.0 / maxD }
          window.__LT_JELLY_CACHE__[key] = entry
          return entry
        }
        const [moonAsset, pinkAsset, boxAsset] = await Promise.all([
          loadJelly('moon', '/api/arcade/assets/aquarium/inv-moon-jellyfish'),
          loadJelly('pink', '/api/arcade/assets/aquarium/inv-pink-jellyfish'),
          loadJelly('box', '/api/arcade/assets/aquarium/inv-box-jellyfish'),
        ])
        const assetsByKind = { moon: moonAsset, pink: pinkAsset, box: boxAsset }
        for (const kind of ['moon', 'pink', 'box']) {
          const asset = assetsByKind[kind]
          if (!asset || !asset.geo || !asset.mat) continue
          const specs = JELLY_SPECS.filter((s) => s.kind === kind)
          if (!specs.length) continue
          const geo = asset.geo.clone()
          const instData = new Float32Array(specs.length * 3)
          for (let i = 0; i < specs.length; i++) {
            instData[i * 3] = specs[i].ph
            instData[i * 3 + 1] = specs[i].spd
            instData[i * 3 + 2] = specs[i].depthTier
          }
          geo.setAttribute('aJellyInst', new THREE.InstancedBufferAttribute(instData, 3))
          const dynData = new Float32Array(specs.length * 4)
          const dynAttr = new THREE.InstancedBufferAttribute(dynData, 4)
          dynAttr.setUsage(THREE.DynamicDrawUsage)
          geo.setAttribute('aJellyDyn', dynAttr)
          const srcMat = Array.isArray(asset.mat) ? asset.mat[0] : asset.mat
          const mt = srcMat.clone()
          const glowTint = kind === 'pink' ? 0xf9a8d4 : kind === 'box' ? 0x67e8f9 : 0xe0f2fe
          mt.transparent = true
          mt.opacity = kind === 'pink' ? 0.90 : kind === 'box' ? 0.84 : 0.86
          mt.roughness = 0.22
          mt.metalness = 0.04
          mt.emissive = new THREE.Color(glowTint)
          mt.emissiveIntensity = kind === 'pink' ? 0.52 : kind === 'box' ? 0.62 : 0.66
          mt.depthWrite = false
          const bellSpecsByKind = {
            moon: new THREE.Vector4(0.02, 0.89, 0.14, 0.72),
            pink: new THREE.Vector4(-0.02, 0.95, 0.12, 1.15),
            box: new THREE.Vector4(-0.28, 0.95, -0.18, 1.05),
          }
          mt.onBeforeCompile = (shader) => {
            shader.uniforms.uJellyTime = jellyTimeUniform
            shader.uniforms.uBellSpec = { value: bellSpecsByKind[kind] || bellSpecsByKind.moon }
            shader.uniforms.uSunDir = sharedCaustics.uSunDir
            shader.uniforms.uCausticCol = sharedCaustics.uCausticCol
            shader.uniforms.uCausticStr = sharedCaustics.uCausticStr
            shader.uniforms.uDayMix = jellyBackMat.uniforms.uDayMix
            shader.vertexShader =
              'uniform float uJellyTime;\nuniform vec4 uBellSpec;\nattribute vec3 aJellyInst;\nattribute vec4 aJellyDyn;\nvarying vec3 vJellyWPos;\nvarying float vJellyDepth;\nvarying float vJellyTier;\n' +
              shader.vertexShader
            shader.vertexShader = shader.vertexShader.replace(
              '#include <begin_vertex>',
              [
                '#include <begin_vertex>',
                'vJellyTier = aJellyInst.z;',
                // 由狀態機驅動：x=bellContract, y=tailLag(慣性延遲), z=surge(推進速度), w=restCalm(滑行休息)
                'float bell = aJellyDyn.x;',
                'float tailLag = aJellyDyn.y;',
                'float surge = aJellyDyn.z;',
                'float restCalm = aJellyDyn.w;',
                // 傘蓋：由傘頂(bH=1)向傘緣(bH=0)傳遞的彈性收縮波；休息時(bell=0)維持自然張傘
                'float bH = clamp((position.y - uBellSpec.x) / max(0.1, uBellSpec.y - uBellSpec.x), 0.0, 1.0);',
                'float bellWave = mix(mix(bell, tailLag, 0.45), bell, bH);',
                'float jBell = smoothstep(uBellSpec.x - 0.12, uBellSpec.x + 0.12, position.y);',
                'float marginW = sin(clamp(1.0 - bH, 0.0, 1.0) * 2.2) * (1.0 - smoothstep(0.78, 1.0, bH));',
                'float radScale = 1.0 - bellWave * 0.36 * marginW * jBell;',
                'transformed.xz *= radScale;',
                'transformed.y += bellWave * 0.12 * jBell * (0.35 + 0.65 * bH);',
                // 觸腳：純被動流體二次運動（無主動肌肉）
                'float jTail = smoothstep(uBellSpec.x + 0.08, uBellSpec.x - 0.14, position.y);',
                'float tDist = clamp((uBellSpec.x - position.y) / max(0.35, uBellSpec.x + 0.95), 0.0, 1.0);',
                'float tRadLen = length(position.xz);',
                'vec2 tRadDir = tRadLen > 0.001 ? (position.xz / tRadLen) : vec2(1.0, 0.0);',
                'float tAng = atan(position.z, position.x);',
                // 1) 噴射收縮推動時：被動拉直並向中軸收束成流線拖尾
                'float tPinch = clamp(bell * 0.65 + surge * 0.45, 0.0, 1.0);',
                'transformed.y -= tPinch * (0.32 * uBellSpec.w) * pow(tDist, 1.1) * jTail;',
                'transformed.xz -= tRadDir * (tPinch * (0.24 * uBellSpec.w) * pow(tDist, 1.15) * jTail);',
                // 2) 回彈減速與滑行休息時：慣性追上並柔和向外綻開成漂浮網
                'float tBloom = clamp((tailLag - bell) * 1.35 + restCalm * 0.42, 0.0, 1.0);',
                'transformed.xz += tRadDir * (tBloom * (0.26 * uBellSpec.w) * pow(tDist, 1.25) * jTail);',
                // 3) 極輕柔失重洋流擺動（不亂甩）
                'float slowPh = uJellyTime * 0.85 + aJellyInst.x - tDist * 3.6 + tAng * 1.6;',
                'vec2 tTanDir = vec2(-tRadDir.y, tRadDir.x);',
                'float swayAmp = (0.075 + 0.055 * tailLag) * uBellSpec.w * pow(tDist, 1.45) * jTail;',
                'transformed.xz += tRadDir * (sin(slowPh) * swayAmp * 0.68) + tTanDir * (cos(slowPh * 0.88) * swayAmp * 0.62);',
              ].join('\n')
            )
            shader.vertexShader = shader.vertexShader.replace(
              '#include <worldpos_vertex>',
              [
                '#include <worldpos_vertex>',
                'vec4 jWp4 = vec4(transformed, 1.0);',
                '#ifdef USE_INSTANCING',
                'jWp4 = instanceMatrix * jWp4;',
                '#endif',
                'jWp4 = modelMatrix * jWp4;',
                'vJellyWPos = jWp4.xyz;',
                'vJellyDepth = clamp((length(jWp4.xz) - 13.72) / 1.46, 0.0, 1.0);',
              ].join('\n')
            )
            shader.fragmentShader =
              'uniform float uJellyTime;\nuniform vec3 uSunDir;\nuniform vec3 uCausticCol;\nuniform float uCausticStr;\nuniform float uDayMix;\nvarying vec3 vJellyWPos;\nvarying float vJellyDepth;\nvarying float vJellyTier;\n' +
              shader.fragmentShader
            shader.fragmentShader = shader.fragmentShader.replace(
              '#include <emissivemap_fragment>',
              [
                '#include <emissivemap_fragment>',
                'float jc1 = sin(vJellyWPos.x * 3.1 + vJellyWPos.z * 1.9 + uJellyTime * 1.35 + sin(vJellyWPos.y * 2.4 - uJellyTime * 0.85));',
                'float jc2 = sin(vJellyWPos.x * 2.2 - vJellyWPos.z * 2.8 - uJellyTime * 1.1 + cos(vJellyWPos.y * 3.1 + uJellyTime * 0.72));',
                'float jc = pow(clamp(1.0 - abs(jc1 + jc2) * 0.5, 0.0, 1.0), 3.6);',
                'float jcSun = clamp(0.45 + 0.55 * dot(normalize(vec3(0.0, 1.0, 0.0)), normalize(uSunDir + vec3(0.0, 0.25, 0.0))), 0.35, 1.0);',
                'totalEmissiveRadiance += uCausticCol * jc * (0.28 * jcSun * clamp(uCausticStr, 0.35, 1.25)) * (1.0 - vJellyTier * 0.45);',
              ].join('\n')
            )
            shader.fragmentShader = shader.fragmentShader.replace(
              '#include <dithering_fragment>',
              [
                'float dFac = vJellyTier < 0.0 ? clamp(vJellyDepth * 1.05, 0.0, 1.0) : clamp(vJellyDepth * 0.65 + vJellyTier * 0.45, 0.0, 1.0);',
                'float jLuma = dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114));',
                'gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(jLuma), dFac * 0.45);',
                'vec3 jFogCol = mix(vec3(0.008, 0.056, 0.195), vec3(0.018, 0.115, 0.275), clamp(uDayMix, 0.0, 1.0));',
                'gl_FragColor.rgb = mix(gl_FragColor.rgb, jFogCol, dFac * 0.76);',
                'gl_FragColor.a *= mix(1.0, 0.40, dFac);',
                '#include <dithering_fragment>',
              ].join('\n')
            )
          }
          mt.customProgramCacheKey = () => 'jelly_inst_bio_v7_' + kind
          mt.needsUpdate = true
          const im = new THREE.InstancedMesh(geo, mt, specs.length)
          im.frustumCulled = false
          im.renderOrder = 2
          const items = []
          for (let i = 0; i < specs.length; i++) {
            const sp = specs[i]
            const baseTh = JWALL_THETA_START + sp.frac * JWALL_THETA_LEN
            const baseR = JWALL_R_FRONT + sp.rOff
            const s = asset.normScale * sp.sc * 1.45
            // 初始約 35% 在拍打推進、65% 在張傘滑行休息
            const startPulse = (i * 7 + (kind === 'pink' ? 2 : kind === 'box' ? 5 : 0)) % 10 < 3.5
            const initBell = startPulse ? 0.45 : 0.0
            const initLag = startPulse ? 0.22 : 0.06
            const initVel = startPulse ? 0.16 : 0.03
            dynData[i * 4] = initBell
            dynData[i * 4 + 1] = initLag
            dynData[i * 4 + 2] = Math.min(1, initVel * 2.2)
            dynData[i * 4 + 3] = startPulse ? 0.0 : 1.0
            items.push({
              homeTh: baseTh,
              homeR: baseR,
              homeY: sp.y,
              curTh: baseTh,
              curR: baseR,
              curY: sp.y,
              headingTh: (sp.dir || 1) * (0.008 + Math.random() * 0.012),
              headingY: 0.22 + Math.random() * 0.18,
              mode: startPulse ? 'pulse' : 'glide',
              pulsesLeft: startPulse ? 1 + (i % 3) : 0,
              pulseT: startPulse ? Math.random() * 0.8 : 0,
              timer: startPulse ? 0 : 1.0 + Math.random() * 4.5,
              bell: initBell,
              tailLag: initLag,
              surgeVel: initVel,
              aimX: 0,
              aimZ: 0,
              ph: sp.ph,
              spd: sp.spd,
              dir: sp.dir || 1,
              scale: s,
              depthRover: Boolean(sp.depthRover),
              roverFreq: sp.roverFreq || 0.22,
              roverPhase: sp.roverPhase || 0,
            })
            tmpObj.position.set(Math.sin(baseTh) * baseR, sp.y, Math.cos(baseTh) * baseR)
            tmpObj.rotation.set(0, baseTh + Math.PI, 0)
            tmpObj.scale.setScalar(s)
            tmpObj.updateMatrix()
            im.setMatrixAt(i, tmpObj.matrix)
          }
          dynAttr.needsUpdate = true
          im.instanceMatrix.needsUpdate = true
          jellyWallGroup.add(im)
          jellyInstBatches.push({ im, items, dynAttr })
        }
      } catch {}
    })()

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
    function localRingFloorY(x, z) {
      const r = Math.hypot(x, z)
      const ang = Math.atan2(z, x)
      const mound = Math.sin(ang * 5.0 + r * 1.4) * 0.06 + Math.cos(ang * 3.0 - r * 2.2) * 0.04
      const innerLift = (1 - smoothstep(0.4, 1.8, r)) * 0.14
      return TANK_Y_BOT + 0.05 + mound + innerLift
    }
    const ringFloorGeo = new THREE.RingGeometry(0.28, RING_R_OUT - 0.05, 96, 24)
    ringFloorGeo.rotateX(-Math.PI * 0.5)
    const rfPos = ringFloorGeo.attributes.position
    const rfUv = ringFloorGeo.attributes.uv
    for (let i = 0; i < rfPos.count; i++) {
      const x = rfPos.getX(i), z = rfPos.getZ(i)
      rfPos.setY(i, localRingFloorY(x, z) - (TANK_Y_BOT + 0.05))
      if (rfUv) rfUv.setXY(i, x * 1.45, z * 1.45)
    }
    ringFloorGeo.computeVertexNormals()
    const ringFloor = new THREE.Mesh(markShared(ringFloorGeo), ringBedMat)
    ringFloor.position.y = TANK_Y_BOT + 0.05
    ringFloor.receiveShadow = true
    poseidonCenterGroup.add(ringFloor)

    // ── 環狀大缸 3D 避障包絡清單、巨硨磲貝執行期陣列與水流強度狀態 ──
    let currentBubblerLv = typeof opts.bubblerLv === 'number' ? opts.bubblerLv : 2
    const ringObstacles = [
      { kind: 'poseidon_base', x: 0, z: 0, yMin: TANK_Y_BOT, yMax: 1.35, r: 1.45 },
      { kind: 'poseidon_legs', x: 0, z: 0, yMin: 1.35, yMax: TANK_Y_TOP, r: 1.12 },
      { kind: 'trident_shaft', x: 1.54, z: 0.34, yMin: 1.80, yMax: TANK_Y_TOP, r: 0.22 },
    ]
    const clamRuntimes = []
    const bubbleVentOrigins = []

    function applyTubeColorGradient(geo, hexBot, hexTop, tipStart) {
      const pos = geo && geo.attributes ? geo.attributes.position : null
      const uv = geo && geo.attributes ? geo.attributes.uv : null
      if (!pos) return geo
      const cA = new THREE.Color(hexBot)
      const cB = new THREE.Color(hexTop)
      const cTmp = new THREE.Color()
      const cols = new Float32Array(pos.count * 3)
      const ts = tipStart !== undefined ? tipStart : 0.0
      for (let i = 0; i < pos.count; i++) {
        const rawT = uv ? Math.max(0, Math.min(1, uv.getY(i))) : 0.5
        const t = ts > 0 ? smoothstep(ts, 0.92, rawT) : rawT
        cTmp.copy(cA).lerp(cB, t)
        cols[i * 3] = cTmp.r
        cols[i * 3 + 1] = cTmp.g
        cols[i * 3 + 2] = cTmp.b
      }
      geo.setAttribute('color', new THREE.BufferAttribute(cols, 3))
      return geo
    }

    // ── 愛琴海沉沒遺蹟礁石、多品種 PBR 珊瑚、海藻、海葵與巨硨磲貝（全區位於 r ∈ [1.45, 3.28]）──
    const coralPalette = [0xf472b6, 0x38bdf8, 0xfb923c, 0xc084fc]
    const coralMats = coralPalette.map((hex, idx) =>
      makePbrOrFallback('coral', { color: hex, roughness: 1.0, metalness: 0.02, envMapIntensity: 0.78, vertexColors: true, normalScale: new THREE.Vector2(0.88, 0.88) }, {
        causticsKey: 'hall_coral_caust_v3_' + idx,
        caustics: { waterLineY: 2.66, wetBand: 0.22, wetDarken: 0.74, wetRough: 0.34, strength: 1.10, maxDepth: 2.4, scale: 1.85 },
      })
    )
    const tableCoralMat = makePbrOrFallback('tableCoral', { color: 0xf48db4, roughness: 1.0, metalness: 0.02, envMapIntensity: 0.76, side: THREE.DoubleSide, vertexColors: true, normalScale: new THREE.Vector2(0.85, 0.85) }, {
      causticsKey: 'hall_table_coral_v2',
      caustics: { waterLineY: 2.66, wetBand: 0.20, wetDarken: 0.72, wetRough: 0.34, strength: 1.12, maxDepth: 2.4, scale: 1.9 },
    })
    const brainCoralMats = [
      makePbrOrFallback('brainCoral', { color: 0x3aa899, roughness: 1.0, metalness: 0.02, envMapIntensity: 0.74, vertexColors: true, normalScale: new THREE.Vector2(0.95, 0.95) }, {
        causticsKey: 'hall_brain_teal_v2',
        caustics: { waterLineY: 2.66, wetBand: 0.18, wetDarken: 0.76, wetRough: 0.36, strength: 1.12, maxDepth: 2.4, scale: 1.9 },
      }),
      makePbrOrFallback('brainCoral', { color: 0xd99e46, roughness: 1.0, metalness: 0.02, envMapIntensity: 0.74, vertexColors: true, normalScale: new THREE.Vector2(0.95, 0.95) }, {
        causticsKey: 'hall_brain_amber_v2',
        caustics: { waterLineY: 2.66, wetBand: 0.18, wetDarken: 0.76, wetRough: 0.36, strength: 1.12, maxDepth: 2.4, scale: 1.9 },
      }),
    ]
    const hallAmphoraMat = makePbrOrFallback('terracotta', { color: 0xf7e8de, roughness: 1.0, metalness: 0.02, envMapIntensity: 0.72, vertexColors: true, normalScale: new THREE.Vector2(0.82, 0.82) }, {
      causticsKey: 'hall_amphora_v2',
      caustics: { waterLineY: 2.66, wetBand: 0.20, wetDarken: 0.70, wetRough: 0.38, strength: 1.12, maxDepth: 2.4, scale: 1.85 },
    })
    const drumMat = (() => {
      const m = makePbrOrFallback('seiryu', { color: 0xf0eadc, roughness: 1.0, metalness: 0.02, envMapIntensity: 0.82, vertexColors: true, normalScale: new THREE.Vector2(0.68, 0.68) }, null)
      if (patches && typeof patches.addSubmergedStatuePatch === 'function') {
        patches.addSubmergedStatuePatch(m, 'hall_drum_wet_v1', sharedCaustics, { waterLineY: 2.66 })
      }
      return m
    })()

    const kelpFlowUniforms = {
      uTime: sharedCaustics.uTime,
      uSwayAmp: { value: 0.17 },
      uPlantH: { value: 1.35 },
      uBaseY: { value: 0.0 },
      uSssCol: { value: new THREE.Color('#7ff5be') },
      uSssStr: { value: 0.34 },
      uFlowDir: { value: new THREE.Vector2(1.0, 0.24) },
      uFlowStrength: { value: 0.30 },
      uTurbulence: { value: 1.05 },
    }
    const kelpMat = makePbrOrFallback('kelp', { color: 0xffffff, vertexColors: true, roughness: 1.0, metalness: 0.02, envMapIntensity: 0.72, side: THREE.DoubleSide, normalScale: new THREE.Vector2(0.76, 0.76) }, null)
    if (patches && typeof patches.addPlantSwayPatch === 'function') {
      patches.addPlantSwayPatch(kelpMat, 'hall_kelp_sway_v1', kelpFlowUniforms)
    }

    const anemoneBaseMat = makePbrOrFallback('anemone', { color: 0xf4e4fa, roughness: 1.0, metalness: 0.02, envMapIntensity: 0.75, vertexColors: true, normalScale: new THREE.Vector2(0.78, 0.78) }, {
      causticsKey: 'hall_anemone_base_caust_v1',
      caustics: { waterLineY: 2.66, wetBand: 0.18, wetDarken: 0.78, wetRough: 0.32, strength: 1.05, maxDepth: 2.4, scale: 1.9 },
    })
    const anemoneFlowUniforms = {
      uTime: sharedCaustics.uTime,
      uSwayAmp: { value: 0.11 },
      uPlantH: { value: 0.48 },
      uBaseY: { value: 0.0 },
      uSssCol: { value: new THREE.Color('#f0abfc') },
      uSssStr: { value: 0.48 },
      uFlowDir: { value: new THREE.Vector2(1.0, 0.24) },
      uFlowStrength: { value: 0.26 },
      uTurbulence: { value: 1.12 },
    }
    const hallAnemoneMat = makePbrOrFallback('anemone', { color: 0xffffff, vertexColors: true, emissive: 0xa855f7, emissiveIntensity: 0.22, roughness: 1.0, metalness: 0.02, envMapIntensity: 0.74, normalScale: new THREE.Vector2(0.75, 0.75) }, null)
    if (patches && typeof patches.addPlantSwayPatch === 'function') {
      patches.addPlantSwayPatch(hallAnemoneMat, 'hall_anemone_sway_v1', anemoneFlowUniforms)
    }

    // 礁石基礎群＋6 座分叉鹿角珊瑚群落（共享分支幾何）
    const staghornBranchGeos = []
    for (let b = 0; b < 5; b++) {
      const ba = (b / 5) * Math.PI * 2
      const pMid = new THREE.Vector3(Math.cos(ba) * 0.12, 0.22 + (b % 2) * 0.07, Math.sin(ba) * 0.12)
      const pTop = new THREE.Vector3(Math.cos(ba) * 0.22, 0.44 + (b % 2) * 0.12, Math.sin(ba) * 0.22)
      const brCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), pMid, pTop])
      const mainBrGeo = applyTubeColorGradient(
        createTaperedTubeGeo(brCurve, 10, 6, (t) => 0.052 * (1 - t * 0.66), true),
        0x78626b,
        0xfff2f6,
        0.15
      )
      const fa = ba + (b % 2 ? 0.58 : -0.58)
      const fCurve = new THREE.CatmullRomCurve3([
        pMid,
        new THREE.Vector3(pMid.x + Math.cos(fa) * 0.14, pMid.y + 0.18, pMid.z + Math.sin(fa) * 0.14),
      ])
      const subBrGeo = applyTubeColorGradient(
        createTaperedTubeGeo(fCurve, 7, 5, (t) => 0.030 * (1 - t * 0.62), true),
        0x8a7079,
        0xfff5f8,
        0.10
      )
      staghornBranchGeos.push({ main: markShared(mainBrGeo), sub: markShared(subBrGeo) })
    }

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.16
      const rr = i % 2 === 0 ? 1.62 : 2.68
      const rockR = 0.30 + (i % 3) * 0.08
      const rx = Math.cos(a) * rr
      const rz = Math.sin(a) * rr
      const ry = Math.max(TANK_Y_BOT + 0.12, localRingFloorY(rx, rz) + 0.10)
      const rockGeo = createSculptedRockGeo(rockR, 3, i * 2.1 + 0.7, 0.70)
      const rock = new THREE.Mesh(rockGeo, reefMat)
      rock.position.set(rx, ry, rz)
      rock.rotation.y = a + i * 0.5
      rock.castShadow = true
      rock.receiveShadow = true
      poseidonCenterGroup.add(rock)
      ringObstacles.push({ kind: 'reef_rock', x: rx, z: rz, yMin: TANK_Y_BOT, yMax: ry + rockR * 0.76, r: rockR * 1.12 })
      if (i % 3 === 1) {
        bubbleVentOrigins.push({ x: rx, y: ry + rockR * 0.45, z: rz, r: 0.14 })
      }

      if (i % 2 === 0) {
        const cm = coralMats[(i / 2) % coralMats.length]
        const cx = Math.cos(a) * (rr + 0.20)
        const cz = Math.sin(a) * (rr + 0.20)
        const cy = Math.max(TANK_Y_BOT + 0.10, localRingFloorY(cx, cz) + 0.08)
        const coralGrp = new THREE.Group()
        coralGrp.position.set(cx, cy, cz)
        coralGrp.rotation.y = i * 0.4
        for (let b = 0; b < 5; b++) {
          const branch = new THREE.Mesh(staghornBranchGeos[b].main, cm)
          branch.receiveShadow = true
          branch.castShadow = true
          coralGrp.add(branch)
          const subBr = new THREE.Mesh(staghornBranchGeos[b].sub, cm)
          subBr.receiveShadow = true
          coralGrp.add(subBr)
        }
        poseidonCenterGroup.add(coralGrp)
        ringObstacles.push({ kind: 'staghorn_coral', x: cx, z: cz, yMin: TANK_Y_BOT, yMax: cy + 0.58, r: 0.34 })
      }
    }

    // 2 座半埋傾斜希臘凹槽大理石殘柱（銳利凹槽稜線 arrises + 頂底破損缺角 + 中央方孔榫槽 empolion）
    const makeFlutedDrumGeo = (r, h) => {
      const rSeg = 100
      const hSeg = 10
      const flutes = 20
      const sqHalf = Math.min(0.068, r * 0.25)
      const sockDepth = Math.min(0.058, h * 0.10)
      const pos = []
      const uv = []
      const col = []
      const idx = []

      const fluteAt = (u) => {
        const fRaw = (u * flutes) % 1
        const fFrac = fRaw < 0 ? fRaw + 1 : fRaw
        if (fFrac > 0.08 && fFrac < 0.92) {
          return Math.pow(Math.sin(((fFrac - 0.08) / 0.84) * Math.PI), 0.72)
        }
        return 0
      }
      const rimChips = (ang) => {
        const tChip = Math.max(0, Math.sin(ang * 2.0 + 0.7) * 0.62 + Math.cos(ang * 5.0 - 0.9) * 0.38 - 0.36)
        const bChip = Math.max(0, Math.cos(ang * 3.0 - 1.2) * 0.58 + Math.sin(ang * 4.0 + 0.5) * 0.42 - 0.44)
        return { tChip, bChip }
      }
      const pushV = (vx, vy, vz, uu, vv, cr, cg, cb) => {
        pos.push(vx, vy, vz)
        uv.push(uu, vv)
        col.push(cr, cg, cb)
      }

      // 側面柱身（j = 0..hSeg）
      const sideBase = 0
      const cols = rSeg + 1
      for (let j = 0; j <= hSeg; j++) {
        const v = j / hSeg
        for (let i = 0; i <= rSeg; i++) {
          const u = i / rSeg
          const ang = u * Math.PI * 2
          const carve = fluteAt(u)
          const ch = rimChips(ang)
          const yBot = -h * 0.5 + ch.bChip * h * 0.11
          const yTop = h * 0.5 - ch.tChip * h * 0.15
          const vy = yBot + (yTop - yBot) * v
          const chipBevel = (ch.tChip * smoothstep(0.76, 1.0, v) + ch.bChip * (1.0 - smoothstep(0.0, 0.24, v))) * 0.036
          const rad = r * (1.0 + 0.025 * (1.0 - v) - carve * 0.088) - chipBevel
          const algae = carve * 0.62 + (ch.tChip + ch.bChip) * 0.25
          const cr = 0.91 - algae * 0.26
          const cg = 0.89 - algae * 0.19
          const cb = 0.82 - algae * 0.27
          pushV(Math.cos(ang) * rad, vy, Math.sin(ang) * rad, u * 2.5, v * 1.4, cr, cg, cb)
        }
      }
      for (let j = 0; j < hSeg; j++) {
        for (let i = 0; i < rSeg; i++) {
          const a = sideBase + j * cols + i
          const b = a + 1
          const c = a + cols
          const d = c + 1
          idx.push(a, c, b, b, c, d)
        }
      }

      // 頂／底端面（外圈 -> 中環 -> 方孔榫槽緣 -> 方孔槽壁底 -> 中心）
      const addCapWithEmpolion = (isTop) => {
        const capBase = pos.length / 3
        const rings = 5
        for (let k = 0; k < rings; k++) {
          for (let i = 0; i <= rSeg; i++) {
            const u = i / rSeg
            const ang = u * Math.PI * 2
            const ca = Math.cos(ang), sa = Math.sin(ang)
            const carve = fluteAt(u)
            const ch = rimChips(ang)
            const chip = isTop ? ch.tChip : ch.bChip
            const rimY = isTop ? (h * 0.5 - chip * h * 0.15) : (-h * 0.5 + chip * h * 0.11)
            const flatY = isTop ? h * 0.5 : -h * 0.5
            const rOuter = r * (1.0 + (isTop ? 0.0 : 0.025) - carve * 0.088) - chip * 0.036
            const rSq = sqHalf / Math.max(0.001, Math.max(Math.abs(ca), Math.abs(sa)))
            let rr = rOuter
            let vy = rimY
            let tone = 0.88 - chip * 0.18
            if (k === 1) {
              rr = rSq + (rOuter - rSq) * 0.55
              vy = rimY * 0.35 + flatY * 0.65
              tone = 0.90
            } else if (k === 2) {
              rr = rSq
              vy = flatY
              tone = 0.86
            } else if (k === 3) {
              rr = rSq
              vy = isTop ? (flatY - sockDepth) : (flatY + sockDepth)
              tone = 0.46
            } else if (k === 4) {
              rr = 0.002
              vy = isTop ? (flatY - sockDepth) : (flatY + sockDepth)
              tone = 0.38
            }
            pushV(ca * rr, vy, sa * rr, 0.5 + ca * (rr / r) * 0.45, 0.5 + sa * (rr / r) * 0.45, tone, tone * 0.98, tone * 0.90)
          }
        }
        for (let k = 0; k < rings - 1; k++) {
          for (let i = 0; i < rSeg; i++) {
            const a = capBase + k * cols + i
            const b = a + 1
            const c = a + cols
            const d = c + 1
            if (isTop) idx.push(a, c, b, b, c, d)
            else idx.push(a, b, c, b, d, c)
          }
        }
      }
      addCapWithEmpolion(true)
      addCapWithEmpolion(false)

      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
      g.setIndex(idx)
      g.computeVertexNormals()
      return markShared(g)
    }
    const drumGeoA = makeFlutedDrumGeo(0.28, 0.72)
    for (const [ra, rr, rx, rz] of [[0.58, 2.48, 0.92, 0.35], [3.72, 2.62, -0.78, 0.42]]) {
      const dx = Math.cos(ra) * rr
      const dz = Math.sin(ra) * rr
      const dy = Math.max(TANK_Y_BOT + 0.16, localRingFloorY(dx, dz) + 0.13)
      const colDrum = new THREE.Mesh(drumGeoA, drumMat)
      colDrum.position.set(dx, dy, dz)
      colDrum.rotation.set(rx, ra, rz)
      colDrum.castShadow = true
      colDrum.receiveShadow = true
      poseidonCenterGroup.add(colDrum)
      ringObstacles.push({ kind: 'column_drum', x: dx, z: dz, yMin: TANK_Y_BOT, yMax: dy + 0.44, r: 0.44 })
    }

    // 2 只沉沒雙耳赤陶古希臘陶罐（Terracotta PBR + 輪製頸圈 + 深暗罐口內腔 + 雙耳塑形）
    const hallAmphoraGeo = (() => {
      const prof = [
        new THREE.Vector2(0.004, 0.0),
        new THREE.Vector2(0.055, 0.025),
        new THREE.Vector2(0.042, 0.055),
        new THREE.Vector2(0.145, 0.14),
        new THREE.Vector2(0.195, 0.22),
        new THREE.Vector2(0.175, 0.31),
        new THREE.Vector2(0.086, 0.38),
        new THREE.Vector2(0.072, 0.42),
        new THREE.Vector2(0.084, 0.445),
        new THREE.Vector2(0.074, 0.465),
        new THREE.Vector2(0.112, 0.505),
        new THREE.Vector2(0.104, 0.520),
        new THREE.Vector2(0.062, 0.505),
        new THREE.Vector2(0.056, 0.420),
        new THREE.Vector2(0.046, 0.320),
        new THREE.Vector2(0.004, 0.270),
      ]
      const g = new THREE.LatheGeometry(prof, 24)
      const gp = g.attributes.position
      const cols = new Float32Array(gp.count * 3)
      const segRows = prof.length
      for (let i = 0; i < gp.count; i++) {
        const vx = gp.getX(i), vy = gp.getY(i), vz = gp.getZ(i)
        const rad = Math.hypot(vx, vz)
        const row = i % segRows
        const isInterior = row >= 12
        if (isInterior) {
          const depthDark = row >= 14 ? 0.06 : 0.16
          cols[i * 3] = depthDark * 1.1
          cols[i * 3 + 1] = depthDark * 0.72
          cols[i * 3 + 2] = depthDark * 0.55
        } else {
          const baseMoss = Math.max(0, 1.0 - vy / 0.18) * 0.24
          const rimLight = smoothstep(0.42, 0.52, vy) * 0.08
          cols[i * 3] = Math.min(1, 0.96 - baseMoss * 0.55 + rimLight)
          cols[i * 3 + 1] = Math.min(1, 0.90 - baseMoss * 0.18 + rimLight)
          cols[i * 3 + 2] = Math.min(1, 0.85 - baseMoss * 0.35 + rimLight)
        }
        if (rad > 0.01 && row >= 3 && row <= 6) {
          const rib = Math.sin(vy * 55.0) * 0.004
          gp.setX(i, vx * (1 + rib))
          gp.setZ(i, vz * (1 + rib))
        }
      }
      g.setAttribute('color', new THREE.BufferAttribute(cols, 3))
      g.computeVertexNormals()
      return markShared(g)
    })()
    const amphoraHandleGeos = [-1, 1].map((sx) => {
      const hc = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sx * 0.072, 0.445, 0),
        new THREE.Vector3(sx * 0.155, 0.465, 0),
        new THREE.Vector3(sx * 0.205, 0.395, 0),
        new THREE.Vector3(sx * 0.165, 0.295, 0),
      ])
      const hg = applyTubeColorGradient(
        createTaperedTubeGeo(hc, 14, 7, (t) => 0.022 - Math.sin(t * Math.PI) * 0.004, true),
        0xf0ddd2,
        0xf8eae0
      )
      return markShared(hg)
    })
    for (const [aa, rr, ry] of [[2.18, 2.68, 0.4], [5.12, 2.58, 2.1]]) {
      const ax = Math.cos(aa) * rr
      const az = Math.sin(aa) * rr
      const ay = Math.max(TANK_Y_BOT + 0.13, localRingFloorY(ax, az) + 0.11)
      const ag = new THREE.Group()
      ag.position.set(ax, ay, az)
      ag.rotation.set(0.15, ry, 1.18)
      const pot = new THREE.Mesh(hallAmphoraGeo, hallAmphoraMat)
      pot.castShadow = true; pot.receiveShadow = true
      ag.add(pot)
      for (let h = 0; h < amphoraHandleGeos.length; h++) {
        const hm = new THREE.Mesh(amphoraHandleGeos[h], hallAmphoraMat)
        hm.castShadow = true; hm.receiveShadow = true
        ag.add(hm)
      }
      poseidonCenterGroup.add(ag)
      ringObstacles.push({ kind: 'amphora', x: ax, z: az, yMin: TANK_Y_BOT, yMax: ay + 0.36, r: 0.30 })
    }

    // 5 座層疊波浪桌形盤珊瑚（Montipora + tableCoral PBR + 生長輪輻褶皺）
    const tableDiscGeos = [0, 1].map((ly) => {
      const pR = ly === 0 ? 0.34 : 0.23
      const dGeo = new THREE.CylinderGeometry(pR, pR * 0.26, 0.055, 32, 3)
      const dp = dGeo.attributes.position
      const cols = new Float32Array(dp.count * 3)
      for (let k = 0; k < dp.count; k++) {
        const vx = dp.getX(k), vy = dp.getY(k), vz = dp.getZ(k)
        const r = Math.hypot(vx, vz)
        const frac = Math.min(1, r / pR)
        const ang = Math.atan2(vz, vx)
        if (r > pR * 0.25) {
          const pleat = Math.sin(ang * 7.0 + ly * 1.4) * 0.032 * Math.pow(frac, 1.4)
          const ringRidge = Math.sin(frac * 18.0) * 0.006 * frac
          const dish = Math.pow(frac, 1.7) * 0.036
          dp.setY(k, vy + pleat + ringRidge + dish)
        }
        const rimBright = smoothstep(0.55, 1.0, frac)
        const topShade = vy >= 0 ? 1.0 : 0.68
        cols[k * 3] = (0.76 + rimBright * 0.24) * topShade
        cols[k * 3 + 1] = (0.68 + rimBright * 0.30) * topShade
        cols[k * 3 + 2] = (0.72 + rimBright * 0.26) * topShade
      }
      dGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3))
      dGeo.computeVertexNormals()
      return markShared(dGeo)
    })
    for (let t = 0; t < 5; t++) {
      const ta = (t / 5) * Math.PI * 2 + 0.85
      const tr = 2.18 + (t % 2) * 0.32
      const tx = Math.cos(ta) * tr
      const tz = Math.sin(ta) * tr
      const ty = Math.max(TANK_Y_BOT + 0.16, localRingFloorY(tx, tz) + 0.14)
      const tg = new THREE.Group()
      tg.position.set(tx, ty, tz)
      tg.rotation.y = ta * 1.3
      for (let ly = 0; ly < 2; ly++) {
        const disc = new THREE.Mesh(tableDiscGeos[ly], tableCoralMat)
        disc.position.y = ly * 0.16
        disc.castShadow = true; disc.receiveShadow = true
        tg.add(disc)
      }
      poseidonCenterGroup.add(tg)
      ringObstacles.push({ kind: 'table_coral', x: tx, z: tz, yMin: TANK_Y_BOT, yMax: ty + 0.30, r: 0.38 })
    }

    // 4 顆迷宮溝槽腦珊瑚（Brain Coral + brainCoral PBR + 深凹腦溝與稜線頂點色）
    const makeBrainGeo = (rad) => {
      const g = new THREE.SphereGeometry(rad, 32, 22)
      const gp = g.attributes.position
      const cols = new Float32Array(gp.count * 3)
      for (let k = 0; k < gp.count; k++) {
        const vx = gp.getX(k), vy = gp.getY(k), vz = gp.getZ(k)
        const wx = vx * 21.0 + Math.sin(vz * 16.0) * 1.6
        const wz = vz * 21.0 + Math.cos(vy * 18.0) * 1.4
        const ridge = Math.sin(wx) * Math.cos(wz) + 0.35 * Math.sin((vx - vz) * 32.0 + vy * 14.0)
        const sc = 1.0 + ridge * 0.085
        const valley = smoothstep(-0.6, 0.7, ridge)
        gp.setXYZ(k, vx * sc * 1.08, Math.max(-rad * 0.32, vy * sc * 0.78), vz * sc * 1.08)
        const lum = 0.54 + valley * 0.46
        cols[k * 3] = lum
        cols[k * 3 + 1] = lum * (0.94 + valley * 0.06)
        cols[k * 3 + 2] = lum * 0.90
      }
      g.setAttribute('color', new THREE.BufferAttribute(cols, 3))
      g.computeVertexNormals()
      return markShared(g)
    }
    const brainGeoSmall = makeBrainGeo(0.22)
    const brainGeoLarge = makeBrainGeo(0.27)
    for (let b = 0; b < 4; b++) {
      const ba = (b / 4) * Math.PI * 2 + 0.42
      const br = 2.42 + (b % 2) * 0.45
      const bx = Math.cos(ba) * br
      const bz = Math.sin(ba) * br
      const rad = b % 2 === 0 ? 0.22 : 0.27
      const by = Math.max(TANK_Y_BOT + 0.11, localRingFloorY(bx, bz) + 0.09)
      const bm = new THREE.Mesh(b % 2 === 0 ? brainGeoSmall : brainGeoLarge, brainCoralMats[b % 2])
      bm.position.set(bx, by, bz)
      bm.castShadow = true
      bm.receiveShadow = true
      poseidonCenterGroup.add(bm)
      ringObstacles.push({ kind: 'brain_coral', x: bx, z: bz, yMin: TANK_Y_BOT, yMax: by + rad * 0.88, r: rad * 1.18 })
    }

    // 4 朵搖曳海葵（肉質摺皺口盤底座 + 單一連續膨大螢光尖端觸手，絕不脫離懸浮）
    const anemoneBaseGeo = (() => {
      const rSeg = 28, hSeg = 6
      const pos = [], uv = [], col = [], idx = []
      const colsStride = rSeg + 1
      for (let j = 0; j <= hSeg; j++) {
        const v = j / hSeg
        for (let i = 0; i <= rSeg; i++) {
          const u = i / rSeg
          const ang = u * Math.PI * 2
          const pleat = Math.sin(ang * 14.0) * 0.012 * Math.sin(v * Math.PI)
          let rBase = 0.165 - Math.sin(v * Math.PI * 0.7) * 0.045 + smoothstep(0.6, 1.0, v) * 0.065
          let vy = v * 0.088
          if (v > 0.88) {
            rBase *= 0.45
            vy = 0.062
          }
          const rr = rBase + pleat
          pos.push(Math.cos(ang) * rr, vy, Math.sin(ang) * rr)
          uv.push(u * 2.0, v)
          const tint = 0.48 + v * 0.42 + Math.max(0, pleat * 8.0) * 0.10
          col.push(tint * 0.96, tint * 0.56, tint * 1.0)
        }
      }
      for (let j = 0; j < hSeg; j++) {
        for (let i = 0; i < rSeg; i++) {
          const a = j * colsStride + i
          const b = a + 1
          const c = a + colsStride
          const d = c + 1
          idx.push(a, c, b, b, c, d)
        }
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
      g.setIndex(idx)
      g.computeVertexNormals()
      return markShared(g)
    })()

    const anemoneTentacleGeos = [0, 1, 2].map((v) => {
      const lenH = 0.34 + v * 0.065
      const reach = 0.14 + v * 0.025
      const tc = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(reach * 0.45, lenH * 0.52, 0.012),
        new THREE.Vector3(reach * 0.92, lenH * 0.88, -0.015),
        new THREE.Vector3(reach, lenH, 0),
      ])
      const geo = createTaperedTubeGeo(tc, 14, 7, (t) => {
        if (t > 0.78) {
          const b = (t - 0.78) / 0.22
          return Math.max(0.003, 0.014 + Math.sin(b * Math.PI) * 0.015 - Math.pow(b, 2.2) * 0.011)
        }
        return 0.023 * (1 - t * 0.38)
      }, false)
      applyTubeColorGradient(geo, 0x7e22ce, v === 1 ? 0x99f6e4 : 0xf5b8ff, 0.68)
      return markShared(geo)
    })

    for (let aIdx = 0; aIdx < 4; aIdx++) {
      const aa = (aIdx / 4) * Math.PI * 2 + 1.18
      const ar = 2.02 + (aIdx % 2) * 0.54
      const ax = Math.cos(aa) * ar
      const az = Math.sin(aa) * ar
      const ay = Math.max(TANK_Y_BOT + 0.07, localRingFloorY(ax, az) + 0.05)
      const ag = new THREE.Group()
      ag.position.set(ax, ay, az)
      const baseDisc = new THREE.Mesh(anemoneBaseGeo, anemoneBaseMat)
      baseDisc.castShadow = true; baseDisc.receiveShadow = true
      ag.add(baseDisc)
      for (let k = 0; k < 14; k++) {
        const ka = (k / 14) * Math.PI * 2 + aIdx * 0.3
        const ringR = k % 2 === 0 ? 0.068 : 0.115
        const tMesh = new THREE.Mesh(anemoneTentacleGeos[k % 3], hallAnemoneMat)
        tMesh.position.set(Math.cos(ka) * ringR, 0.048, Math.sin(ka) * ringR)
        tMesh.rotation.y = -ka
        ag.add(tMesh)
      }
      poseidonCenterGroup.add(ag)
      ringObstacles.push({ kind: 'anemone', x: ax, z: az, yMin: TANK_Y_BOT, yMax: ay + 0.48, r: 0.28 })
    }

    // 8 叢搖曳長葉海帶（葉緣波浪皺褶 + 中央葉脈 + 基部附著器 + 深橄欖綠至金綠漸層）
    const kelpHoldfastGeo = markShared(createSculptedRockGeo(0.082, 2, 7.1, 0.46))
    const kelpBladeGeos = [0, 1, 2].map((v) => {
      const bh = 0.88 + v * 0.22
      const bg = new THREE.PlaneGeometry(0.18, bh, 6, 18)
      bg.translate(0, bh * 0.5, 0)
      const bp = bg.attributes.position
      const cols = new Float32Array(bp.count * 3)
      const cRoot = new THREE.Color(0x223d1f)
      const cMid = new THREE.Color(0x368044)
      const cTip = new THREE.Color(0x9be05a)
      const cTmp = new THREE.Color()
      for (let i = 0; i < bp.count; i++) {
        const lx = bp.getX(i), ly = bp.getY(i)
        const f = Math.max(0, Math.min(1, ly / bh))
        const nx = lx / 0.09
        const widthProfile = 0.22 + smoothstep(0.0, 0.28, f) * 0.82 * (1.0 - Math.pow(f, 1.55) * 0.88)
        const stipe = f < 0.06 ? 0.18 : widthProfile
        const midrib = Math.exp(-Math.pow(nx / 0.22, 2)) * (1.0 - f * 0.55) * 0.015
        const ruffle = Math.sin(f * Math.PI * 7.5 + v * 1.4) * Math.pow(Math.abs(nx), 1.35) * 0.030 * smoothstep(0.08, 0.22, f) * (1.0 - f * 0.35)
        const sCurve = Math.sin(f * Math.PI * 1.5 + v * 0.8) * 0.048 * f
        bp.setXYZ(i, lx * stipe, ly, midrib + ruffle + sCurve)
        if (f < 0.45) cTmp.copy(cRoot).lerp(cMid, f / 0.45)
        else cTmp.copy(cMid).lerp(cTip, (f - 0.45) / 0.55)
        cols[i * 3] = cTmp.r
        cols[i * 3 + 1] = cTmp.g
        cols[i * 3 + 2] = cTmp.b
      }
      bg.setAttribute('color', new THREE.BufferAttribute(cols, 3))
      bg.computeVertexNormals()
      return markShared(bg)
    })
    const kelpAngles = [0.22, 0.78, 2.38, 2.95, 3.55, 4.18, 4.82, 5.58]
    for (let ki = 0; ki < kelpAngles.length; ki++) {
      const ka = kelpAngles[ki]
      const kr = 2.25 + (ki % 3) * 0.30
      const kx = Math.cos(ka) * kr
      const kz = Math.sin(ka) * kr
      const ky = Math.max(TANK_Y_BOT + 0.02, localRingFloorY(kx, kz))
      const kg = new THREE.Group()
      kg.position.set(kx, ky, kz)
      const holdfast = new THREE.Mesh(kelpHoldfastGeo, reefMat)
      holdfast.position.y = 0.015
      holdfast.receiveShadow = true
      kg.add(holdfast)
      for (let bl = 0; bl < 5; bl++) {
        const blade = new THREE.Mesh(kelpBladeGeos[(bl + ki) % 3], kelpMat)
        blade.rotation.y = (bl / 5) * Math.PI * 2 + ki * 0.5
        blade.position.set(Math.cos(bl * 1.4) * 0.055, 0.0, Math.sin(bl * 1.4) * 0.055)
        kg.add(blade)
      }
      poseidonCenterGroup.add(kg)
      ringObstacles.push({ kind: 'kelp', x: kx, z: kz, yMin: TANK_Y_BOT, yMax: ky + 1.35, r: 0.24 })
    }

    // 3 顆巨硨磲貝（深波浪放射肋殼 + 交錯鱗片皺褶 + 螢光虹彩外套膜 + 呼吸開合 clamRuntimes）
    const makeClamValveGeo = (ribSign) => {
      const uSeg = 28, vSeg = 14
      const colsStride = uSeg + 1
      const pos = [], uv = [], col = [], idx = []
      for (let j = 0; j <= vSeg; j++) {
        const v = 0.04 + (j / vSeg) * 0.96
        for (let i = 0; i <= uSeg; i++) {
          const u = i / uSeg
          const theta = (u - 0.5) * Math.PI * 0.92
          const rib = Math.cos(theta * 7.0) * ribSign
          const scute = Math.pow(Math.max(0, Math.sin(v * 6.0 * Math.PI)), 2.2) * 0.016 * Math.max(0, rib) * smoothstep(0.18, 0.92, v)
          const scallop = rib * 0.024 * Math.pow(v, 1.8)
          const rRad = v * 0.32 + scallop
          const x = Math.sin(theta) * rRad * 1.12
          const z = Math.cos(theta) * rRad
          const domeY = Math.sin(v * Math.PI * 0.86) * Math.cos(theta * 0.88) * 0.11 + rib * 0.022 * smoothstep(0.15, 0.95, v) + scute
          pos.push(x, domeY, z)
          uv.push(u, v)
          const chalk = 0.84 + rib * 0.08 + scute * 3.5
          col.push(Math.min(1, chalk), Math.min(1, chalk * 0.96), Math.min(1, chalk * 0.89))
        }
      }
      for (let j = 0; j < vSeg; j++) {
        for (let i = 0; i < uSeg; i++) {
          const a = j * colsStride + i
          const b = a + 1
          const c = a + colsStride
          const d = c + 1
          idx.push(a, c, b, b, c, d)
        }
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
      g.setIndex(idx)
      g.computeVertexNormals()
      return markShared(g)
    }
    const clamTopValveGeo = makeClamValveGeo(1.0)
    const clamBotValveGeo = makeClamValveGeo(-1.0)
    const clamMantleGeo = (() => {
      const uSeg = 26, vSeg = 8
      const colsStride = uSeg + 1
      const pos = [], uv = [], col = [], idx = []
      const cCore = new THREE.Color(0x162454)
      const cMid = new THREE.Color(0x0ea5e9)
      const cEdge = new THREE.Color(0x34f5d6)
      const cTmp = new THREE.Color()
      for (let j = 0; j <= vSeg; j++) {
        const v = 0.10 + (j / vSeg) * 0.82
        for (let i = 0; i <= uSeg; i++) {
          const u = i / uSeg
          const theta = (u - 0.5) * Math.PI * 0.84
          const wave = Math.cos(theta * 7.0)
          const rRad = v * 0.27 + wave * 0.014 * v
          const x = Math.sin(theta) * rRad * 1.04
          const z = Math.cos(theta) * rRad
          const puff = Math.sin(v * Math.PI) * 0.045 + Math.abs(wave) * 0.016 * v
          pos.push(x, puff, z)
          uv.push(u, v)
          if (v < 0.55) cTmp.copy(cCore).lerp(cMid, (v - 0.1) / 0.45)
          else cTmp.copy(cMid).lerp(cEdge, (v - 0.55) / 0.37)
          col.push(cTmp.r, cTmp.g, cTmp.b)
        }
      }
      for (let j = 0; j < vSeg; j++) {
        for (let i = 0; i < uSeg; i++) {
          const a = j * colsStride + i
          const b = a + 1
          const c = a + colsStride
          const d = c + 1
          idx.push(a, c, b, b, c, d)
        }
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
      g.setIndex(idx)
      g.computeVertexNormals()
      return markShared(g)
    })()
    const clamPearlGeo = markShared(new THREE.SphereGeometry(0.052, 12, 10))
    const clamShellMat = makePbrOrFallback('clam', { color: 0xfbf5ea, roughness: 1.0, metalness: 0.02, envMapIntensity: 0.78, side: THREE.DoubleSide, vertexColors: true, normalScale: new THREE.Vector2(0.90, 0.90) }, {
      causticsKey: 'hall_clam_shell_v1',
      caustics: { waterLineY: 2.66, wetBand: 0.18, wetDarken: 0.78, wetRough: 0.34, strength: 1.12, maxDepth: 2.4, scale: 1.9 },
    })
    const clamMantleMat = (() => {
      const m = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        roughness: 0.24,
        metalness: 0.06,
        emissive: new THREE.Color(0x0ea5e9),
        emissiveIntensity: 0.22,
        side: THREE.DoubleSide,
        normalScale: new THREE.Vector2(0.8, 0.8),
      })
      if (shaders && typeof shaders.bindPbrMaps === 'function') {
        shaders.bindPbrMaps(m, 'anemone', { keepRoughness: true })
      }
      if (patches && typeof patches.patchMaterial === 'function') {
        patches.patchMaterial(m, 'hall_clam_mantle_v1', {
          uniforms: { uTime: sharedCaustics.uTime },
          vertex: [
            ['#include <common>', 'varying vec2 vAqClamUv;'],
            ['#include <begin_vertex>', 'vAqClamUv = uv;'],
          ],
          fragment: [
            ['#include <common>', 'uniform highp float uTime;\nvarying vec2 vAqClamUv;'],
            [
              '#include <emissivemap_fragment>',
              [
                '{',
                '  float nv = clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0);',
                '  float fres = pow(1.0 - nv, 2.2);',
                '  float iridShift = 0.5 + 0.5 * sin(vAqClamUv.x * 26.0 + vAqClamUv.y * 12.0 + uTime * 1.1);',
                '  vec3 iridCol = mix(vec3(0.08, 0.92, 0.86), vec3(0.62, 0.35, 1.0), iridShift);',
                '  totalEmissiveRadiance += iridCol * (0.20 + fres * 0.85);',
                '}',
              ].join('\n'),
            ],
            ['#include <opaque_fragment>', 'if (!(dot(gl_FragColor.rgb, gl_FragColor.rgb) >= 0.0)) gl_FragColor.rgb = vec3(0.0);\ngl_FragColor.rgb = min(gl_FragColor.rgb, vec3(48.0));'],
          ],
        })
      }
      return markShared(m)
    })()
    const clamPearlMat = markShared(new THREE.MeshPhysicalMaterial({ color: 0xfff9ec, emissive: 0xffe4a0, emissiveIntensity: 0.45, roughness: 0.10, metalness: 0.18, clearcoat: 1.0, envMapIntensity: 1.6 }))
    for (let c = 0; c < 3; c++) {
      const ca = c * 2.08 + 1.02
      const cr = 2.86
      const cx = Math.cos(ca) * cr
      const cz = Math.sin(ca) * cr
      const cy = Math.max(TANK_Y_BOT + 0.07, localRingFloorY(cx, cz) + 0.05)
      const cg = new THREE.Group()
      cg.position.set(cx, cy, cz)
      cg.rotation.y = -ca + Math.PI * 0.5

      const botValve = new THREE.Mesh(clamBotValveGeo, clamShellMat)
      botValve.position.set(0, 0.06, -0.15)
      botValve.rotation.z = Math.PI
      botValve.rotation.x = 0.08
      botValve.castShadow = true; botValve.receiveShadow = true
      cg.add(botValve)

      const topValve = new THREE.Mesh(clamTopValveGeo, clamShellMat)
      topValve.position.set(0, 0.06, -0.15)
      topValve.rotation.x = -0.34
      topValve.castShadow = true; topValve.receiveShadow = true
      cg.add(topValve)

      const mantleMesh = new THREE.Mesh(clamMantleGeo, clamMantleMat)
      mantleMesh.position.set(0, 0.055, -0.13)
      cg.add(mantleMesh)

      const pearlMesh = new THREE.Mesh(clamPearlGeo, clamPearlMat)
      pearlMesh.position.set(0, 0.085, 0.03)
      cg.add(pearlMesh)

      poseidonCenterGroup.add(cg)
      clamRuntimes.push({
        group: cg,
        topValve,
        botValve,
        mantleMesh,
        pearlMesh,
        phase: c * 2.1,
        x: cx,
        y: cy,
        z: cz,
        baseOpen: 0.45 + (c % 2) * 0.15,
        reflex: 0.0,
      })
      ringObstacles.push({ kind: 'clam', x: cx, z: cz, yMin: TANK_Y_BOT, yMax: cy + 0.36, r: 0.30 })
      bubbleVentOrigins.push({ x: cx, y: cy + 0.16, z: cz, r: 0.08 })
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

    // 波塞頓雕塑於水位線（y ≈ 2.64m）之 12 圓內縮貼合橫截面 SDF（前 11 圓為雙腿／衣褶／海豚浪座，第 12 圓為三叉戟長柄）
    const POSEIDON_WATERLINE_CIRCLES = [
      [0.869, 0.66, 0.295],
      [-1.237, -0.567, 0.255],
      [0.188, -0.801, 0.305],
      [1.807, -0.607, 0.298],
      [-0.036, 0.377, 0.345],
      [1.006, -0.142, 0.29],
      [-0.518, -0.487, 0.325],
      [1.696, -0.083, 0.24],
      [1.057, -0.943, 0.302],
      [0.628, 1.069, 0.248],
      [0.42, 0.233, 0.29],
      [-0.714, 0.244, 0.078],
    ]
    const poseidonContourUniformVecs = POSEIDON_WATERLINE_CIRCLES.map(
      (c) => new THREE.Vector3(c[0], c[1], c[2]),
    )
    function pushOutOfPoseidonWaterline(px, pz, pad) {
      let x = px
      let z = pz
      for (let pass = 0; pass < 2; pass++) {
        for (let ci = 0; ci < POSEIDON_WATERLINE_CIRCLES.length; ci++) {
          const c = POSEIDON_WATERLINE_CIRCLES[ci]
          const minR = c[2] + pad
          const dx = x - c[0]
          const dz = z - c[1]
          const dSq = dx * dx + dz * dz
          if (dSq < minR * minR) {
            const d = Math.sqrt(dSq)
            if (d > 1e-4) {
              x = c[0] + (dx / d) * minR
              z = c[1] + (dz / d) * minR
            } else {
              const or = Math.hypot(c[0], c[1]) || 1
              x = c[0] + (c[0] / or) * minR
              z = c[1] + (c[1] / or) * minR
            }
          }
        }
      }
      const sr = Math.hypot(x, z) || 1
      if (sr > RING_R_OUT - 0.16) {
        const k = (RING_R_OUT - 0.16) / sr
        x *= k
        z *= k
      }
      return { x, z }
    }

    // ── 環缸真實 2D 淺水波 PDE 物理場（與主島池塘同級：氣泡破泡／餵食真實擾動並撞擊波塞頓與玻璃壁反射）──
    const ringWaveSim = patches && typeof patches.createShallowWaterSim === 'function'
      ? patches.createShallowWaterSim(THREE, {
        cols: 64,
        rows: 64,
        minX: -RING_R_OUT,
        maxX: RING_R_OUT,
        minZ: -RING_R_OUT,
        maxZ: RING_R_OUT,
        insideFn: (wx, wz) => {
          if (Math.hypot(wx, wz) > RING_R_OUT - 0.08) return false
          for (let ci = 0; ci < POSEIDON_WATERLINE_CIRCLES.length; ci++) {
            const c = POSEIDON_WATERLINE_CIRCLES[ci]
            if (Math.hypot(wx - c[0], wz - c[1]) < c[2] - 0.01) return false
          }
          return true
        },
      })
      : null

    // 波動環狀水面半月板（受天光真實陰影 + 2D 淺水波物理場 + 雙向 Snell's Window 光學 + 波塞頓輪廓拍岸漣漪）
    const ringWaterMat = patches && typeof patches.makeWaterSurfaceMat === 'function'
      ? markShared(patches.makeWaterSurfaceMat(THREE, sharedCaustics, {
        color: 0x52c8e8,
        skyColor: 0xfff5de,
        statueContours: POSEIDON_WATERLINE_CIRCLES,
        waveSim: ringWaveSim,
        key: 'hall_water_surface_shadow_v2',
      }))
      : markShared(new THREE.MeshStandardMaterial({ color: 0x52c8e8, transparent: true, opacity: 0.26, depthWrite: false, side: THREE.DoubleSide }))
    const ringWaterUniforms = (ringWaterMat.userData && ringWaterMat.userData.waterUniforms) || {
      uCol: { value: new THREE.Color(0x52c8e8) },
      uSkyCol: { value: new THREE.Color(0xfff5de) },
      uCamPos: { value: new THREE.Vector3(0, 4.5, 14.2) },
      uStatueContours: { value: poseidonContourUniformVecs },
    }
    const waterSurfaceRing = new THREE.Mesh(
      markShared(new THREE.RingGeometry(0.18, RING_R_OUT - 0.04, 112, 32)),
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
    // 預設與實機動態萃取之波塞頓水下 3D 球體包絡（覆蓋 y ∈ [0.68, 2.68] 全部網格頂點）
    const POSEIDON_GLB_SPHERES = [
      [1.399, 1.329, 0.282, 0.524], [1.502, 1.974, -0.306, 0.554], [1.949, 1.425, -0.782, 0.477],
      [0.86, 1.972, 0.275, 0.463], [-0.906, 1.297, 0.162, 0.541], [-0.239, 1.975, -0.279, 0.482],
      [0.8, 2.523, 0.817, 0.461], [0.27, 2.562, 0.204, 0.478], [2.061, 0.844, 0.293, 0.475],
      [0.303, 1.409, -0.236, 0.432], [0.88, 1.364, 0.27, 0.473], [2.031, 0.884, -0.865, 0.504],
      [-0.75, 2.502, -0.645, 0.462], [1.418, 2.508, -0.272, 0.434], [1.442, 1.457, -0.991, 0.522],
      [0.856, 0.747, -0.882, 0.468], [0.845, 0.894, 0.779, 0.424], [-0.349, 1.361, 0.107, 0.47],
      [-0.859, 0.739, -0.855, 0.554], [1.388, 2.497, -0.828, 0.45], [1.923, 1.403, -0.293, 0.495],
      [-0.351, 1.979, -1.007, 0.452], [0.837, 1.989, -1.092, 0.412], [0.464, 2.144, 0.024, 0.481],
      [-1.43, 0.846, -0.302, 0.428], [1.393, 0.717, 0.302, 0.541], [-0.804, 1.992, -0.315, 0.532],
      [0.354, 1.378, -1.06, 0.446], [0.301, 2.523, -1.046, 0.442], [0.249, 0.893, 0.252, 0.451],
      [0.912, 2.481, -0.211, 0.399], [-0.873, 1.433, -0.98, 0.43], [-0.305, 0.881, 0.717, 0.376],
      [1.838, 2.586, -0.264, 0.359], [-0.246, 0.818, -0.918, 0.426], [-0.187, 2.486, 0.193, 0.456],
      [-1.351, 0.854, 0.707, 0.348], [1.939, 0.879, 0.701, 0.396], [1.402, 0.82, -0.923, 0.445],
      [-1.302, 1.37, -0.253, 0.424], [-0.832, 0.944, 0.299, 0.481], [-1.389, 0.87, -0.841, 0.43],
      [1.404, 1.334, 0.696, 0.439], [0.307, 0.823, -0.941, 0.441], [2.074, 0.846, -0.282, 0.482],
      [0.84, 2.001, 0.717, 0.406], [0.33, 0.892, 0.727, 0.397], [-0.264, 2.523, -0.899, 0.42],
      [0.834, 2.538, -1.056, 0.399], [-0.661, 2.521, 0.201, 0.328], [-0.322, 2.465, -0.271, 0.403],
      [0.851, 0.701, -0.288, 0.379], [-0.297, 0.793, -0.229, 0.451], [0.785, 2.495, 0.276, 0.478],
      [-1.389, 0.861, 0.29, 0.416], [-0.29, 1.388, -1.083, 0.399], [-0.701, 1.918, 0.107, 0.473],
      [1.395, 0.701, -0.286, 0.387], [-1.276, 2.667, -0.486, 0.19], [1.862, 1.293, 0.303, 0.408],
      [0.793, 1.389, -1.094, 0.432], [1.423, 1.94, -0.858, 0.471], [0.299, 0.876, -0.233, 0.452],
      [-1.213, 1.352, -0.728, 0.429], [-0.849, 0.91, 0.705, 0.374], [0.295, 1.976, -1.064, 0.438],
      [0.855, 0.701, 0.267, 0.404], [-0.227, 1.36, -0.184, 0.494], [1.319, 2.307, 0.089, 0.307],
      [0.747, 1.989, -0.17, 0.377], [-1.376, 0.78, -1.187, 0.308], [-0.273, 0.942, 0.259, 0.445],
      [-0.79, 0.786, -0.218, 0.432], [-1.184, 1.783, -0.654, 0.154], [1.798, 2.656, -0.612, 0.196],
      [0.312, 1.93, -0.159, 0.474], [0.911, 1.354, 0.686, 0.432], [-0.746, 1.89, -0.804, 0.446],
      [-1.204, 1.766, -0.317, 0.317], [0.728, 1.518, -0.04, 0.375], [1.407, 0.916, 0.749, 0.409],
    ]
    const poseidonGlbObstacles = POSEIDON_GLB_SPHERES.map((s) => ({ x: s[0], y: s[1], z: s[2], r: s[3] }))

    function extractPoseidonGlbColliders(rootObj) {
      rootObj.updateMatrixWorld(true)
      const cs = 0.56
      const cells = new Map()
      const v = new THREE.Vector3()
      rootObj.traverse((obj) => {
        if (!obj.isMesh || !obj.geometry || !obj.geometry.attributes || !obj.geometry.attributes.position) return
        const p = obj.geometry.attributes.position
        for (let i = 0; i < p.count; i++) {
          v.fromBufferAttribute(p, i).applyMatrix4(obj.matrixWorld)
          if (v.y < 0.65 || v.y > 2.75) continue
          const k = Math.floor(v.x / cs) + ',' + Math.floor(v.y / cs) + ',' + Math.floor(v.z / cs)
          let c = cells.get(k)
          if (!c) {
            c = { sx: 0, sy: 0, sz: 0, pts: [] }
            cells.set(k, c)
          }
          c.sx += v.x
          c.sy += v.y
          c.sz += v.z
          c.pts.push([v.x, v.y, v.z])
        }
      })
      const out = []
      cells.forEach((c) => {
        const n = c.pts.length
        if (!n) return
        const cx = c.sx / n
        const cy = c.sy / n
        const cz = c.sz / n
        let maxD = 0
        for (let i = 0; i < n; i++) {
          const pt = c.pts[i]
          const d = Math.hypot(pt[0] - cx, pt[1] - cy, pt[2] - cz)
          if (d > maxD) maxD = d
        }
        out.push({ x: cx, y: cy, z: cz, r: maxD + 0.03 })
      })
      return out
    }

    let poseidonRevealT = 1
    let poseidonRevealActive = false
    const poseidonGlbHolder = new THREE.Group()
    poseidonCenterGroup.add(poseidonGlbHolder)
    ;(async () => {
      const reportProgress = (payload) => {
        if (onAssetProgress) {
          try { onAssetProgress(payload) } catch {}
        }
      }
      try {
        reportProgress({ stage: 'loader', ratio: 0.12, fromCache: false, done: false })
        const mod = await import('/api/arcade/assets/jsm/loaders/GLTFLoader.js')
        const GLTFLoader = mod.GLTFLoader || mod.default
        if (!GLTFLoader) {
          poseidon.visible = true
          reportProgress({ stage: 'error', ratio: 1, fromCache: false, done: true })
          return
        }
        const loader = new GLTFLoader()
        const onParsed = (gltf) => {
          const root = gltf && (gltf.scene || (gltf.scenes && gltf.scenes[0]))
          if (!root) {
            poseidon.visible = true
            reportProgress({ stage: 'error', ratio: 1, fromCache: false, done: true })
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
                    mt.envMapIntensity = 0.88
                    mt.roughness = Math.min(0.68, Math.max(0.36, mt.roughness || 0.48))
                    if (patches && typeof patches.addSubmergedStatuePatch === 'function') {
                      patches.addSubmergedStatuePatch(mt, 'meshy_poseidon_wet_' + (matPatchIdx++), sharedCaustics, { waterLineY: 2.64 })
                    }
                    mt.needsUpdate = true
                  }
                }
              }
            }
          })
          poseidonGlbHolder.position.y = -0.24
          poseidonRevealT = 0
          poseidonRevealActive = true
          poseidonGlbHolder.add(root)
          poseidon.visible = false
          hallShadowDirty = true
          reportProgress({ stage: 'ready', ratio: 1, fromCache: Boolean(usedLocalCache), done: true })
        }
        const onLoadErr = () => {
          poseidon.visible = true
          reportProgress({ stage: 'error', ratio: 1, fromCache: false, done: true })
        }
        let usedLocalCache = false
        if (shaders && typeof shaders.fetchCachedAquariumAsset === 'function' && typeof loader.parse === 'function') {
          const assetRes = await shaders.fetchCachedAquariumAsset('poseidon', (ratio, fromCache, loaded, total) => {
            usedLocalCache = Boolean(fromCache)
            reportProgress({ stage: 'poseidon', ratio: 0.15 + ratio * 0.78, fromCache: Boolean(fromCache), loaded: loaded || 0, total: total || 0, done: false })
          })
          reportProgress({ stage: 'parse', ratio: 0.96, fromCache: usedLocalCache, done: false })
          loader.parse(assetRes.buffer, '/api/arcade/assets/aquarium/', onParsed, onLoadErr)
        } else {
          loader.load('/api/arcade/assets/aquarium/poseidon', onParsed, undefined, onLoadErr)
        }
      } catch {
        poseidon.visible = true
        reportProgress({ stage: 'error', ratio: 1, fromCache: false, done: true })
      }
    })()

    // ── 4. 環狀大魚缸內物理浮力氣泡幕＋3D 避障群游魚群＋下沉飼料 ──
    const HALL_BUBBLES = 96
    const bGeo = markShared(new THREE.SphereGeometry(0.034, 10, 8))
    const bMat = markShared(new THREE.ShaderMaterial({
      uniforms: {
        uCol: { value: new THREE.Color(0x9be6fa) },
      },
      vertexShader: [
        'varying vec3 vN;',
        'varying vec3 vV;',
        'void main(){',
        '  vec4 lp = vec4(position, 1.0);',
        '  vec3 ln = normal;',
        '  #ifdef USE_INSTANCING',
        '    lp = instanceMatrix * lp;',
        '    ln = mat3(instanceMatrix) * ln;',
        '  #endif',
        '  vec4 mv = modelViewMatrix * lp;',
        '  vN = normalize(normalMatrix * ln);',
        '  vV = normalize(-mv.xyz);',
        '  gl_Position = projectionMatrix * mv;',
        '}',
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uCol;',
        'varying vec3 vN, vV;',
        'void main(){',
        '  vec3 n = normalize(vN);',
        '  vec3 v = normalize(vV);',
        '  float nv = clamp(abs(dot(n, v)), 0.0, 1.0);',
        '  float fres = pow(max(0.0001, 1.0 - nv), 2.35);',
        '  float spec = pow(max(0.0, dot(n, normalize(vec3(-0.35, 0.72, 0.60)))), 26.0);',
        '  vec3 col = mix(uCol * 0.55, vec3(0.76, 0.93, 0.98), clamp(fres + spec * 0.75, 0.0, 1.0));',
        '  float alpha = clamp(0.06 + fres * 0.50 + spec * 0.36, 0.05, 0.68);',
        '  gl_FragColor = vec4(col, alpha);',
        '}',
      ].join('\n'),
      transparent: true,
      depthWrite: false,
    }))
    const bIM = new THREE.InstancedMesh(bGeo, bMat, HALL_BUBBLES)
    const bData = []
    const tmpObj = new THREE.Object3D()
    for (let i = 0; i < HALL_BUBBLES; i++) {
      const useVent = bubbleVentOrigins.length > 0 && i % 5 !== 0
      let vx, vy0, vz, rSpread
      if (useVent) {
        const vo = bubbleVentOrigins[i % bubbleVentOrigins.length]
        const jAng = ((i * 137.5) % 360) * (Math.PI / 180)
        const jR = ((i * 29) % 100) / 100 * vo.r
        vx = vo.x + Math.cos(jAng) * jR
        vz = vo.z + Math.sin(jAng) * jR
        vy0 = vo.y
        rSpread = vo.r
      } else {
        const a = (i / HALL_BUBBLES) * Math.PI * 2 + (i % 7) * 0.13
        const rr = 1.72 + ((i * 37) % 100) / 100 * (RING_R_OUT - 1.98)
        vx = Math.cos(a) * rr
        vz = Math.sin(a) * rr
        vy0 = localRingFloorY(vx, vz) + 0.08
        rSpread = 0.14
      }
      const startFrac = ((i * 53) % 100) / 100
      const startY = vy0 + startFrac * Math.max(0.4, TANK_Y_TOP - 0.08 - vy0)
      bData.push({
        baseX: vx,
        baseY: vy0,
        baseZ: vz,
        x: vx,
        y: startY,
        z: vz,
        ang: Math.atan2(vz, vx),
        rad: Math.hypot(vx, vz),
        rSpread,
        v0: 0.24 + (i % 5) * 0.06,
        vy: 0.36 + (i % 5) * 0.10,
        sz: i % 3 === 0 ? 0.52 + (i % 4) * 0.16 : 0.86 + (i % 3) * 0.20,
        wob: i * 0.73,
        wobFreq: 2.4 + (i % 4) * 0.55,
        surfTimer: 0,
        surfDur: 0,
        surfX: vx,
        surfZ: vz,
        surfVx: 0,
        surfVz: 0,
      })
    }
    bIM.renderOrder = 3
    poseidonCenterGroup.add(bIM)

    // ── 障礙避讓佈點求解器（避免氣泡柱、海葵、海星與珊瑚／陶罐／礁石穿模） ──
    function findClearReefSpot(prefAng, prefR, footprintR, extraList) {
      const angOffsets = [0, 0.08, -0.08, 0.16, -0.16, 0.25, -0.25, 0.36, -0.36, 0.50, -0.50, 0.68, -0.68, 0.90, -0.90]
      const rCandidates = [prefR, prefR + 0.25, prefR - 0.25, 2.95, 2.55, 2.15, 3.18]
      const rMin = 1.82 + footprintR * 0.5
      const rMax = RING_R_OUT - footprintR - 0.18
      let bestX = Math.cos(prefAng) * Math.max(rMin, Math.min(rMax, prefR))
      let bestZ = Math.sin(prefAng) * Math.max(rMin, Math.min(rMax, prefR))
      let bestClear = -1e9
      for (let ri = 0; ri < rCandidates.length; ri++) {
        const rr = rCandidates[ri]
        if (rr < rMin || rr > rMax) continue
        for (let ai = 0; ai < angOffsets.length; ai++) {
          const aa = prefAng + angOffsets[ai]
          const cx = Math.cos(aa) * rr
          const cz = Math.sin(aa) * rr
          let minClear = 1e9
          let ok = true
          for (let oi = 0; oi < ringObstacles.length; oi++) {
            const ob = ringObstacles[oi]
            if (ob.kind === 'poseidon_base' || ob.kind === 'poseidon_legs') continue
            const clear = Math.hypot(cx - ob.x, cz - ob.z) - (ob.r + footprintR + 0.14)
            if (clear < minClear) minClear = clear
            if (clear < 0) ok = false
          }
          if (extraList) {
            for (let ei = 0; ei < extraList.length; ei++) {
              const ex = extraList[ei]
              const clear = Math.hypot(cx - ex.x, cz - ex.z) - (ex.r + footprintR + 0.16)
              if (clear < minClear) minClear = clear
              if (clear < 0) ok = false
            }
          }
          if (ok) return { x: cx, z: cz }
          if (minClear > bestClear) {
            bestClear = minClear
            bestX = cx
            bestZ = cz
          }
        }
      }
      return { x: bestX, z: bestZ }
    }

    // ── 主大缸 3 道綿密細緻氣泡柱（左前 / 後中 / 右前，單一 GPU Draw Call） ──
    const placedMegaCols = []
    const megaColOrigins = [
      { ang: 2.28, r: 2.68 },
      { ang: -Math.PI * 0.5, r: 2.68 },
      { ang: 0.86, r: 2.68 },
    ].map((c) => {
      const p = findClearReefSpot(c.ang, c.r, 0.14, placedMegaCols)
      placedMegaCols.push({ x: p.x, z: p.z, r: 0.14 })
      return p
    })
    const MCOL_COUNT = 720
    const mColPos = new Float32Array(MCOL_COUNT * 3)
    const mColAttr = new Float32Array(MCOL_COUNT * 4)
    const mColSpan = new Float32Array(MCOL_COUNT * 2)
    for (let i = 0; i < MCOL_COUNT; i++) {
      const co = megaColOrigins[i % 3]
      const ox = co.x + (Math.random() - 0.5) * 0.08
      const oz = co.z + (Math.random() - 0.5) * 0.08
      const y0 = localRingFloorY(ox, oz) + 0.04
      const yTop = TANK_Y_TOP - 0.05
      const span = Math.max(0.5, yTop - y0)
      mColPos[i * 3] = ox
      mColPos[i * 3 + 1] = y0 + Math.random() * span
      mColPos[i * 3 + 2] = oz
      mColAttr[i * 4] = Math.random() * 6.28318
      mColAttr[i * 4 + 1] = 0.68 + Math.random() * 0.50
      mColAttr[i * 4 + 2] = 0.32 + Math.random() * 0.54
      mColAttr[i * 4 + 3] = (Math.random() - 0.5) * 1.0
      mColSpan[i * 2] = y0
      mColSpan[i * 2 + 1] = span
    }
    const mColGeo = markShared(new THREE.BufferGeometry())
    mColGeo.setAttribute('position', new THREE.BufferAttribute(mColPos, 3))
    mColGeo.setAttribute('aCol', new THREE.BufferAttribute(mColAttr, 4))
    mColGeo.setAttribute('aSpan', new THREE.BufferAttribute(mColSpan, 2))
    const mColBubMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: sharedCaustics.uTime,
        uPixelRatio: { value: Math.min(2, window.devicePixelRatio || 1) },
      },
      vertexShader: [
        'uniform float uTime, uPixelRatio;',
        'attribute vec4 aCol;',
        'attribute vec2 aSpan;',
        'varying float vAlpha;',
        'void main() {',
        '  vec3 p = position;',
        '  float span = max(0.5, aSpan.y);',
        '  float yRel = mod(p.y - aSpan.x + uTime * aCol.y, span);',
        '  float hFrac = yRel / span;',
        '  p.y = aSpan.x + yRel;',
        '  float plume = aCol.w * (0.015 + hFrac * 0.13);',
        '  float turbX = sin(uTime * 3.0 + aCol.x + yRel * 2.8) * (0.012 + hFrac * 0.045);',
        '  float turbZ = cos(uTime * 2.5 + aCol.x * 1.3 + yRel * 2.4) * (0.012 + hFrac * 0.045);',
        '  p.x += plume + turbX;',
        '  p.z += plume * 0.6 + turbZ;',
        '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
        '  float depth = max(1.2, -mv.z);',
        '  float expand = 0.72 + hFrac * 0.50;',
        '  gl_PointSize = clamp((19.0 * aCol.z * expand * uPixelRatio) / depth, 1.6, 6.0);',
        '  float fade = smoothstep(0.0, 0.08, hFrac) * smoothstep(1.0, 0.88, hFrac);',
        '  vAlpha = fade * (0.50 + 0.28 * sin(uTime * 4.2 + aCol.x));',
        '  gl_Position = projectionMatrix * mv;',
        '}',
      ].join('\n'),
      fragmentShader: [
        'varying float vAlpha;',
        'void main() {',
        '  float d = length(gl_PointCoord - vec2(0.5));',
        '  if (d > 0.5) discard;',
        '  float core = smoothstep(0.5, 0.10, d);',
        '  float spec = smoothstep(0.24, 0.0, length(gl_PointCoord - vec2(0.36, 0.34)));',
        '  vec3 col = mix(vec3(0.76, 0.96, 1.0), vec3(1.0, 1.0, 1.0), spec);',
        '  gl_FragColor = vec4(col, vAlpha * (core * 0.82 + spec * 0.92));',
        '}',
      ].join('\n'),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    const megaColBubPts = new THREE.Points(mColGeo, mColBubMat)
    megaColBubPts.renderOrder = 4
    poseidonCenterGroup.add(megaColBubPts)
    let megaColRipTimer = 0
    let megaColRipIdx = 0

    // ── 環缸破泡水面物理：柔和雙波峰折射毛細漣漪（遇波塞頓雕塑與三叉戟自動截斷並反射回波）＋微水珠噴濺 ──
    const HALL_RIPPLES = 42
    const hRipGeo = markShared(new THREE.PlaneGeometry(0.18, 0.18))
    hRipGeo.rotateX(-Math.PI * 0.5)
    const hRipLives = new Float32Array(HALL_RIPPLES)
    hRipLives.fill(1)
    if (typeof THREE.InstancedBufferAttribute === 'function') {
      hRipGeo.setAttribute('aLife', new THREE.InstancedBufferAttribute(hRipLives, 1))
    }
    const hRipMat = markShared(new THREE.ShaderMaterial({
      uniforms: {
        uStatueContours: { value: poseidonContourUniformVecs },
      },
      vertexShader: [
        'attribute float aLife;',
        'varying float vLife;',
        'varying vec2 vLocalXZ;',
        'varying vec2 vWorldXZ;',
        'varying vec2 vCenterXZ;',
        'varying float vScale;',
        'void main(){',
        '  vLife = aLife;',
        '  vLocalXZ = position.xz;',
        '  vec4 lp = vec4(position, 1.0);',
        '  vec2 cXZ = vec2(0.0);',
        '  float sc = 1.0;',
        '  #ifdef USE_INSTANCING',
        '    lp = instanceMatrix * lp;',
        '    cXZ = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);',
        '    sc = length(vec2(instanceMatrix[0][0], instanceMatrix[0][2]));',
        '  #endif',
        '  vWorldXZ = lp.xz;',
        '  vCenterXZ = cXZ;',
        '  vScale = max(0.001, sc);',
        '  gl_Position = projectionMatrix * modelViewMatrix * lp;',
        '}',
      ].join('\n'),
      fragmentShader: [
        'uniform vec3 uStatueContours[12];',
        'varying float vLife;',
        'varying vec2 vLocalXZ;',
        'varying vec2 vWorldXZ;',
        'varying vec2 vCenterXZ;',
        'varying float vScale;',
        'float aqRipStatueD(highp vec2 p) {',
        '  float d = 99.0;',
        '  for (int i = 0; i < 12; i++) {',
        '    vec3 c = uStatueContours[i];',
        '    if (c.z <= 0.001) continue;',
        '    float di = length(p - c.xy) - c.z;',
        '    float k = (i == 11) ? 0.025 : 0.13;',
        '    if (d > 50.0) d = di;',
        '    else {',
        '      float h = clamp(0.5 + 0.5 * (di - d) / k, 0.0, 1.0);',
        '      d = mix(di, d, h) - k * h * (1.0 - h);',
        '    }',
        '  }',
        '  return d;',
        '}',
        'void main(){',
        '  if (vLife >= 0.999) discard;',
        '  float u = length(vLocalXZ) / 0.09;',
        '  if (u > 1.0) discard;',
        '  float wallClip = smoothstep(3.60, 3.51, length(vWorldXZ));',
        '  if (wallClip <= 0.002) discard;',
        '  float dStat = aqRipStatueD(vWorldXZ);',
        '  float statClip = smoothstep(-0.025, 0.015, dStat);',
        '  if (statClip <= 0.002) discard;',
        '  float crest1 = exp(-pow((u - 0.84) / 0.055, 2.0));',
        '  float crest2 = exp(-pow((u - 0.56) / 0.050, 2.0)) * 0.48 * (1.0 - vLife * 0.35);',
        '  float trough = exp(-pow((u - 0.70) / 0.055, 2.0)) * 0.34;',
        '  float rMaxW = max(0.02, 0.09 * vScale);',
        '  float dCenter = max(0.0, aqRipStatueD(vCenterXZ));',
        '  float reflCrest = 0.0;',
        '  if (0.84 * rMaxW > dCenter && dStat < 0.28) {',
        '    float uRefl = (dCenter + max(0.0, dStat)) / rMaxW;',
        '    reflCrest = exp(-pow((uRefl - 0.84) / 0.068, 2.0)) * exp(-max(0.0, dStat) * 7.5) * 0.65;',
        '  }',
        '  float contactRim = (crest1 + crest2) * exp(-max(0.0, dStat) * 26.0) * 0.55;',
        '  float fade = smoothstep(0.0, 0.10, vLife) * pow(max(0.0, 1.0 - vLife), 1.58);',
        '  float crest = clamp(crest1 + crest2 + reflCrest + contactRim, 0.0, 1.25);',
        '  vec3 troughCol = vec3(0.05, 0.22, 0.32);',
        '  vec3 crestCol = vec3(0.62, 0.88, 0.96);',
        '  vec3 col = mix(troughCol, crestCol, clamp(crest / max(0.001, crest + trough), 0.0, 1.0));',
        '  float alpha = clamp((crest * 0.11 + trough * 0.05) * fade * wallClip * statClip, 0.0, 0.14);',
        '  if (alpha <= 0.003) discard;',
        '  gl_FragColor = vec4(col, alpha);',
        '}',
      ].join('\n'),
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
    }))
    const hallRippleIM = new THREE.InstancedMesh(hRipGeo, hRipMat, HALL_RIPPLES)
    hallRippleIM.renderOrder = 5
    const hallRipples = []
    for (let i = 0; i < HALL_RIPPLES; i++) {
      hallRipples.push({ active: false, x: 0, z: 0, life: 1, dur: 0.7, scale: 1 })
      tmpObj.scale.setScalar(0)
      tmpObj.updateMatrix()
      hallRippleIM.setMatrixAt(i, tmpObj.matrix)
    }
    hallRippleIM.instanceMatrix.needsUpdate = true
    poseidonCenterGroup.add(hallRippleIM)
    let hallRipCursor = 0
    function spawnHallRipple(rx, rz, scale) {
      const safe = pushOutOfPoseidonWaterline(rx, rz, 0.035)
      if (ringWaveSim && typeof ringWaveSim.disturb === 'function') {
        ringWaveSim.disturb(safe.x, safe.z, 0.24 + (scale || 1) * 0.10, 0.34)
      }
      const r = hallRipples[hallRipCursor]
      hallRipCursor = (hallRipCursor + 1) % HALL_RIPPLES
      r.active = true
      r.x = safe.x
      r.z = safe.z
      r.life = 0
      r.dur = 0.62 + Math.random() * 0.36
      r.scale = scale || 1
    }

    const HALL_DROPLETS = 32
    const hDropGeo = markShared(new THREE.SphereGeometry(0.011, 6, 5))
    const hDropMat = markShared(new THREE.MeshBasicMaterial({ color: 0xbfefff, transparent: true, opacity: 0.52, depthWrite: false }))
    const hallDropletIM = new THREE.InstancedMesh(hDropGeo, hDropMat, HALL_DROPLETS)
    hallDropletIM.renderOrder = 5
    const hallDroplets = []
    for (let i = 0; i < HALL_DROPLETS; i++) {
      hallDroplets.push({ active: false, x: 0, y: TANK_Y_TOP, z: 0, vx: 0, vy: 0, vz: 0, sz: 1 })
      tmpObj.scale.setScalar(0)
      tmpObj.updateMatrix()
      hallDropletIM.setMatrixAt(i, tmpObj.matrix)
    }
    hallDropletIM.instanceMatrix.needsUpdate = true
    poseidonCenterGroup.add(hallDropletIM)
    let hallDropCursor = 0
    function spawnHallDroplets(dx, dz, count) {
      for (let k = 0; k < count; k++) {
        const d = hallDroplets[hallDropCursor]
        hallDropCursor = (hallDropCursor + 1) % HALL_DROPLETS
        const ang = Math.random() * Math.PI * 2
        const hSpd = 0.12 + Math.random() * 0.28
        d.active = true
        d.x = dx
        d.y = TANK_Y_TOP - 0.025
        d.z = dz
        d.vx = Math.cos(ang) * hSpd
        d.vy = 0.72 + Math.random() * 0.68
        d.vz = Math.sin(ang) * hSpd
        d.sz = 0.65 + Math.random() * 0.65
      }
    }

    const ringFishGroup = new THREE.Group()
    poseidonCenterGroup.add(ringFishGroup)
    const ringFishRuntimes = []
    const groupPellets = []
    const gpGeo = markShared(new THREE.SphereGeometry(0.045, 7, 6))
    const gpMat = markShared(new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.7 }))

    function getRingInnerR(y) {
      return y < 1.35 ? 1.45 : 1.12
    }

    function clampRingFishPos(pos, vel, effRadius) {
      const ceilY = TANK_Y_TOP - 0.22
      for (let iter = 0; iter < 3; iter++) {
        const floorY = localRingFloorY(pos.x, pos.z) + effRadius + 0.14
        if (pos.y < floorY) {
          pos.y = floorY
          if (vel && vel.y < 0) vel.y *= -0.25
        } else if (pos.y > ceilY) {
          pos.y = ceilY
          if (vel && vel.y > 0) vel.y *= -0.25
        }

        // 1. 波塞頓 GLB 雕塑 3D 水下球體包絡硬性無穿透推離
        for (let si = 0; si < poseidonGlbObstacles.length; si++) {
          const sp = poseidonGlbObstacles[si]
          const minD = sp.r + effRadius + 0.025
          const dx = pos.x - sp.x
          const dy = pos.y - sp.y
          const dz = pos.z - sp.z
          const dSq = dx * dx + dy * dy + dz * dz
          if (dSq >= minD * minD) continue
          const pinnedFloor = pos.y <= floorY + 0.05 && dy < 0
          const pinnedCeil = pos.y >= ceilY - 0.05 && dy > 0
          if (pinnedFloor || pinnedCeil) {
            const horizMinD = Math.sqrt(Math.max(0.0004, minD * minD - dy * dy)) + 0.01
            const hd = Math.hypot(dx, dz)
            let nx, nz
            if (hd > 1e-4) {
              nx = dx / hd
              nz = dz / hd
            } else {
              const hr = Math.hypot(pos.x, pos.z) || 1
              nx = pos.x / hr
              nz = pos.z / hr
            }
            pos.x = sp.x + nx * horizMinD
            pos.z = sp.z + nz * horizMinD
            if (vel) {
              const vn = vel.x * nx + vel.z * nz
              if (vn < 0) {
                vel.x -= nx * vn * 1.02
                vel.z -= nz * vn * 1.02
              }
            }
          } else {
            const d = Math.sqrt(dSq)
            let nx, ny, nz
            if (d > 1e-4) {
              nx = dx / d
              ny = dy / d
              nz = dz / d
            } else {
              const hr = Math.hypot(pos.x, pos.z) || 1
              nx = pos.x / hr
              ny = 0
              nz = pos.z / hr
            }
            pos.x = sp.x + nx * minD
            pos.y = sp.y + ny * minD
            pos.z = sp.z + nz * minD
            if (vel) {
              const vn = vel.x * nx + vel.y * ny + vel.z * nz
              if (vn < 0) {
                vel.x -= nx * vn * 1.02
                vel.y -= ny * vn * 1.02
                vel.z -= nz * vn * 1.02
              }
            }
          }
        }

        // 2. 礁石／珊瑚／柱鼓／陶罐／海帶／海葵／巨硨磲貝障礙推離
        for (let oi = 0; oi < ringObstacles.length; oi++) {
          const ob = ringObstacles[oi]
          if (ob.kind === 'poseidon_base' || ob.kind === 'poseidon_legs') continue
          if (pos.y + effRadius <= ob.yMin || pos.y - effRadius >= ob.yMax) continue
          const dx = pos.x - ob.x
          const dz = pos.z - ob.z
          const d = Math.hypot(dx, dz)
          const minD = ob.r + effRadius + 0.04
          if (d < minD) {
            if (pos.y > ob.yMax - 0.12 && ob.yMax + effRadius + 0.04 < ceilY) {
              pos.y = ob.yMax + effRadius + 0.04
              if (vel && vel.y < 0.05) vel.y = 0.08
            } else {
              const inv = 1 / Math.max(1e-4, d)
              const nx = d > 1e-4 ? dx * inv : 1
              const nz = d > 1e-4 ? dz * inv : 0
              pos.x = ob.x + nx * minD
              pos.z = ob.z + nz * minD
              if (vel) {
                const vn = vel.x * nx + vel.z * nz
                if (vn < 0) {
                  vel.x -= nx * vn * 1.02
                  vel.z -= nz * vn * 1.02
                }
              }
            }
          }
        }

        // 3. 內外環牆與上下底面再次夾限
        const rIn = getRingInnerR(pos.y) + effRadius + 0.12
        const rOut = RING_R_OUT - effRadius - 0.22
        const r = Math.hypot(pos.x, pos.z)
        if (r < rIn || r > rOut) {
          const inv = 1 / Math.max(1e-4, r)
          const nx = r > 1e-4 ? pos.x * inv : 1
          const nz = r > 1e-4 ? pos.z * inv : 0
          const targetR = r < rIn ? rIn : rOut
          pos.x = nx * targetR
          pos.z = nz * targetR
          if (vel) {
            const vn = vel.x * nx + vel.z * nz
            if ((r < rIn && vn < 0) || (r > rOut && vn > 0)) {
              vel.x -= nx * vn * 1.02
              vel.z -= nz * vn * 1.02
            }
          }
        }
        const floorFinal = localRingFloorY(pos.x, pos.z) + effRadius + 0.14
        if (pos.y < floorFinal) pos.y = floorFinal
        else if (pos.y > ceilY) pos.y = ceilY
      }
    }

    function spawnGroupFeed() {
      for (let i = 0; i < 12; i++) {
        if (groupPellets.length >= 28) break
        const a = Math.random() * Math.PI * 2
        const rr = 2.65 + Math.random() * Math.max(0.25, RING_R_OUT - 2.98)
        const px = Math.cos(a) * rr
        const pz = Math.sin(a) * rr
        const m = new THREE.Mesh(gpGeo, gpMat)
        m.position.set(px, TANK_Y_TOP - 0.06, pz)
        poseidonCenterGroup.add(m)
        groupPellets.push({ mesh: m, vy: 0.20 + Math.random() * 0.14, life: 10, phase: Math.random() * 6.28 })
        if (ringWaveSim && typeof ringWaveSim.disturb === 'function') {
          ringWaveSim.disturb(px, pz, 0.34, 0.58)
        }
      }
    }

    function getSpeciesLayerY(layer, idx) {
      if (layer === 'top') return TANK_Y_BOT + 1.44 + (idx % 3) * 0.12
      if (layer === 'low') return TANK_Y_BOT + 0.44 + (idx % 3) * 0.14
      return TANK_Y_BOT + 0.92 + (idx % 3) * 0.16
    }

    function syncGroupFish(fishList) {
      safeDisposeGroup(ringFishGroup)
      while (ringFishGroup.children.length > 0) ringFishGroup.remove(ringFishGroup.children[0])
      ringFishRuntimes.length = 0
      const list = Array.isArray(fishList) ? fishList : []
      for (let i = 0; i < list.length; i++) {
        const f = list[i]
        const built = createFishMesh(f)
        if (built.group && built.group.scale) built.group.scale.multiplyScalar(1.08)
        if (built.group && built.group.rotation) built.group.rotation.order = 'YZX'
        ringFishGroup.add(built.group)
        const speciesId = built.speciesId || (f && f.speciesId) || 'neon_tetra'
        const swimUniforms = built.swimUniforms || (built.group && built.group.userData ? built.group.userData.swimUniforms : null)
        const finUniforms = built.finUniforms || null
        const rawRadius = Number.isFinite(built.fishRadius) ? built.fishRadius : 0.14
        const effRadius = Math.max(0.08, Math.min(0.28, rawRadius * 1.08))
        const fishLen = Number.isFinite(built.fishLen) ? built.fishLen : 0.50
        const fishHalfLen = Number.isFinite(built.fishHalfLen) ? built.fishHalfLen : fishLen * 0.5
        const schooling = typeof built.schooling === 'boolean'
          ? built.schooling
          : (speciesId === 'neon_tetra' || speciesId === 'guppy' || speciesId === 'discus')
        const preferredLayer = built.preferredLayer ||
          (speciesId === 'neon_tetra' || speciesId === 'guppy' || speciesId === 'golden_tuna'
            ? 'top'
            : (speciesId === 'koi' || speciesId === 'puffer' ? 'low' : 'mid'))
        const baseSpeed = Number.isFinite(built.baseSpeed) ? built.baseSpeed : 1.0

        const ang = (i / Math.max(1, list.length)) * Math.PI * 2 + 0.18
        const orbitDir = i % 3 === 0 ? -1 : 1
        const startY = getSpeciesLayerY(preferredLayer, i)
        const startR = Math.min(RING_R_OUT - effRadius - 0.25, Math.max(2.74 + effRadius * 0.5, 2.80 + (i % 3) * 0.11))
        const pos = new THREE.Vector3(Math.cos(ang) * startR, startY, Math.sin(ang) * startR)
        const spdInit = (0.30 + (i % 4) * 0.05) * baseSpeed
        const vel = new THREE.Vector3(-Math.sin(ang) * orbitDir * spdInit, 0, Math.cos(ang) * orbitDir * spdInit)
        clampRingFishPos(pos, vel, effRadius)
        const clampedRad = Math.hypot(pos.x, pos.z)
        built.group.position.copy(pos)
        const initYaw = Math.atan2(-vel.z, vel.x)
        built.group.rotation.y = initYaw

        ringFishRuntimes.push({
          group: built.group,
          tailPivot: built.tailPivot,
          finL: built.finL,
          finR: built.finR,
          pelvicL: built.pelvicL || null,
          pelvicR: built.pelvicR || null,
          swimUniforms,
          finUniforms,
          speciesId,
          fishRadius: effRadius,
          fishLen,
          fishHalfLen,
          pecAttach: built.pecAttach || null,
          pelvicAttach: built.pelvicAttach || null,
          schooling,
          preferredLayer,
          baseSpeed,
          targetLayerY: startY,
          preferredRad: clampedRad,
          orbitDir,
          pos,
          vel,
          yaw: initYaw,
          roll: 0,
          pitch: 0,
          phase: Math.random() * 6.28,
          wanderSeed: i * 1.91 + 0.5,
        })
      }
    }

    // ── 4b. 主大缸 3 群動態變換隊形小小魚（沙丁魚 18 + 日光燈魚 16 + 四線笛鯛 14 = 48 隻，3 個 InstancedMesh Draw Call）──
    const MEGA_SCHOOL_SPECS = [
      { key: 'sardine', assetId: 'wf-sardina_pilchardus', headAxis: 'x', count: 18, fishLen: 0.145, yMin: 2.02, yMax: 2.44, rMin: 1.85, rMax: 3.28, orbitDir: 1, initAng: 0.4 },
      { key: 'tetra', assetId: 'fish-neon-tetra', headAxis: 'z', count: 16, fishLen: 0.135, yMin: 1.45, yMax: 1.98, rMin: 1.75, rMax: 3.22, orbitDir: -1, initAng: 2.5 },
      { key: 'snapper', assetId: 'wf-lutjanus_kasmira', headAxis: 'x', count: 14, fishLen: 0.165, yMin: 1.05, yMax: 1.56, rMin: 1.85, rMax: 3.22, orbitDir: 1, initAng: 4.6 },
    ]
    const SCHOOL_FORMATIONS = [
      { name: 'cloud', stretchFwd: 0.44, stretchSide: 0.36, stretchVert: 0.24, cohesionW: 1.15, alignW: 0.55 },
      { name: 'ribbon', stretchFwd: 0.88, stretchSide: 0.18, stretchVert: 0.14, cohesionW: 1.35, alignW: 1.05 },
      { name: 'ball', stretchFwd: 0.26, stretchSide: 0.26, stretchVert: 0.26, cohesionW: 1.65, alignW: 0.72 },
      { name: 'fan', stretchFwd: 0.34, stretchSide: 0.62, stretchVert: 0.16, cohesionW: 1.20, alignW: 0.88 },
    ]
    const megaSchoolGroup = new THREE.Group()
    poseidonCenterGroup.add(megaSchoolGroup)
    const megaSchools = []
    for (let si = 0; si < MEGA_SCHOOL_SPECS.length; si++) {
      const sp = MEGA_SCHOOL_SPECS[si]
      const midY = (sp.yMin + sp.yMax) * 0.5
      const midR = (sp.rMin + sp.rMax) * 0.52
      const lPos = new THREE.Vector3(Math.cos(sp.initAng) * midR, midY, Math.sin(sp.initAng) * midR)
      const tx0 = -Math.sin(sp.initAng) * sp.orbitDir
      const tz0 = Math.cos(sp.initAng) * sp.orbitDir
      const lVel = new THREE.Vector3(tx0 * 0.26, 0, tz0 * 0.26)
      const fishes = []
      for (let fi = 0; fi < sp.count; fi++) {
        const sTheta = Math.random() * Math.PI * 2
        const sPhi = Math.acos(2 * Math.random() - 1)
        const sR = 0.22 + Math.random() * 0.78
        const fx = lPos.x + Math.sin(sPhi) * Math.cos(sTheta) * 0.35
        const fy = Math.max(sp.yMin, Math.min(sp.yMax, lPos.y + Math.cos(sPhi) * 0.18))
        const fz = lPos.z + Math.sin(sPhi) * Math.sin(sTheta) * 0.35
        const fPos = new THREE.Vector3(fx, fy, fz)
        const fVel = lVel.clone()
        clampRingFishPos(fPos, fVel, 0.06)
        fishes.push({
          pos: fPos,
          vel: fVel,
          yaw: Math.atan2(-fVel.z, fVel.x),
          roll: 0,
          pitch: 0,
          phase: Math.random() * 6.28318,
          slotTheta: sTheta,
          slotPhi: sPhi,
          slotR: sR,
          slotDrift: 0.25 + Math.random() * 0.55,
          slotSeed: fi * 1.37 + si * 7.1,
          scaleVar: 0.84 + Math.random() * 0.32,
          spdVar: 0.88 + Math.random() * 0.26,
        })
      }
      const f0 = SCHOOL_FORMATIONS[si % SCHOOL_FORMATIONS.length]
      megaSchools.push({
        spec: sp,
        fishes,
        ang: sp.initAng,
        rad: midR,
        y: midY,
        targetRad: midR,
        targetY: midY,
        orbitDir: sp.orbitDir,
        pos: lPos,
        vel: lVel,
        mode: si === 1 ? 'active' : 'calm',
        modeTimer: si === 1 ? 2.4 : 4.2 + si * 1.1,
        burstIntensity: si === 1 ? 1.0 : 0.0,
        formIdx: si % SCHOOL_FORMATIONS.length,
        formTimer: 5.2 + si * 1.6,
        formCur: {
          stretchFwd: f0.stretchFwd,
          stretchSide: f0.stretchSide,
          stretchVert: f0.stretchVert,
          cohesionW: f0.cohesionW,
          alignW: f0.alignW,
        },
        mesh: null,
        swimArr: null,
        swimAttr: null,
      })
    }
    const schoolTmpObj = new THREE.Object3D()
    const schoolFwd = new THREE.Vector3()
    const schoolRight = new THREE.Vector3()
    const schoolUp = new THREE.Vector3(0, 1, 0)
    const schoolTarget = new THREE.Vector3()
    let schoolKtx2Loader = null
    let schoolLoaderPromise = null
    let schoolDisposed = false
    function getSchoolGltfLoader() {
      if (schoolLoaderPromise) return schoolLoaderPromise
      schoolLoaderPromise = Promise.all([
        import('/api/arcade/assets/jsm/loaders/GLTFLoader.js'),
        import('/api/arcade/assets/jsm/loaders/KTX2Loader.js'),
        import('/api/arcade/assets/jsm/libs/meshopt_decoder.module.js'),
      ])
        .then(([gltfMod, ktxMod, meshoptMod]) => {
          const GLTFLoader = gltfMod.GLTFLoader || gltfMod.default
          const KTX2Loader = ktxMod.KTX2Loader || ktxMod.default
          const MeshoptDecoder = meshoptMod.MeshoptDecoder || meshoptMod.default
          if (!GLTFLoader) return null
          const loader = new GLTFLoader()
          if (KTX2Loader && opts && opts.renderer) {
            try {
              schoolKtx2Loader = new KTX2Loader()
              schoolKtx2Loader.setTranscoderPath('/api/arcade/assets/jsm/libs/basis/')
              schoolKtx2Loader.detectSupport(opts.renderer)
              loader.setKTX2Loader(schoolKtx2Loader)
            } catch {}
          }
          if (MeshoptDecoder && typeof loader.setMeshoptDecoder === 'function') {
            loader.setMeshoptDecoder(MeshoptDecoder)
          }
          return loader
        })
        .catch(() => null)
      return schoolLoaderPromise
    }
    function loadMegaSchools() {
      if (typeof fetch !== 'function' || typeof window === 'undefined') return
      getSchoolGltfLoader().then((loader) => {
        if (!loader || schoolDisposed) return
        for (let si = 0; si < megaSchools.length; si++) {
          const sc = megaSchools[si]
          const sp = sc.spec
          ;(async () => {
            try {
              let buf = null
              if (shaders && typeof shaders.fetchCachedAquariumAsset === 'function') {
                const res = await shaders.fetchCachedAquariumAsset(sp.assetId)
                buf = res && res.buffer ? res.buffer : null
              }
              if (!buf) {
                const res = await fetch('/api/arcade/assets/aquarium/' + sp.assetId)
                if (res.ok) buf = await res.arrayBuffer()
              }
              if (!buf || schoolDisposed) return
              const gltf = await new Promise((resolve, reject) => {
                loader.parse(buf, '/api/arcade/assets/aquarium/', resolve, reject)
              })
              if (schoolDisposed) return
              const root = gltf && (gltf.scene || (gltf.scenes && gltf.scenes[0]))
              if (!root) return
              let srcMesh = null
              root.traverse((obj) => {
                if (!srcMesh && obj.isMesh && obj.geometry) srcMesh = obj
              })
              if (!srcMesh) return
              root.updateMatrixWorld(true)
              const geo = srcMesh.geometry.clone()
              geo.applyMatrix4(srcMesh.matrixWorld)
              if (sp.headAxis === 'z') geo.rotateY(Math.PI * 0.5)
              geo.computeBoundingBox()
              const bb = geo.boundingBox
              const size = new THREE.Vector3()
              const center = new THREE.Vector3()
              bb.getSize(size)
              bb.getCenter(center)
              geo.translate(-center.x, -center.y, -center.z)
              const normScale = 1.0 / Math.max(0.001, size.x)
              geo.scale(normScale, normScale, normScale)
              const posAttr = geo.attributes.position
              const uArr = new Float32Array(posAttr.count)
              for (let vi = 0; vi < posAttr.count; vi++) {
                uArr[vi] = Math.max(0, Math.min(1, 0.5 - posAttr.getX(vi)))
              }
              geo.setAttribute('aFishU', new THREE.BufferAttribute(uArr, 1))
              const swimArr = new Float32Array(sp.count * 3)
              const swimAttr = new THREE.InstancedBufferAttribute(swimArr, 3)
              geo.setAttribute('aSwim', swimAttr)

              const srcMat = Array.isArray(srcMesh.material) ? srcMesh.material[0] : srcMesh.material
              const mat = srcMat && typeof srcMat.clone === 'function'
                ? srcMat.clone()
                : new THREE.MeshStandardMaterial({ color: 0xe2e8f0 })
              mat.roughness = Math.max(0.18, Math.min(0.44, Number.isFinite(mat.roughness) ? mat.roughness : 0.30))
              mat.envMapIntensity = 1.45
              if (typeof mat.onBeforeCompile === 'function') {
                mat.customProgramCacheKey = () => 'school_fish_inst_v1_' + sp.key
                mat.onBeforeCompile = (shader) => {
                  shader.vertexShader = shader.vertexShader
                    .replace(
                      '#include <common>',
                      '#include <common>\nattribute float aFishU;\nattribute vec3 aSwim;\n'
                    )
                    .replace(
                      '#include <begin_vertex>',
                      [
                        '#include <begin_vertex>',
                        'float sfU = aFishU;',
                        'float sfEnv = pow(smoothstep(0.06, 1.0, sfU), 1.65);',
                        'transformed.z += sin(aSwim.x - sfU * 5.2) * (0.075 * aSwim.y) * sfEnv + aSwim.z * (sfU * sfU) * 0.24;',
                        'transformed.y += sin(aSwim.x - sfU * 4.2) * 0.010 * sfEnv;',
                        'float sfGill = smoothstep(0.08, 0.22, sfU) * (1.0 - smoothstep(0.26, 0.42, sfU));',
                        'transformed.z *= 1.0 + sin(aSwim.x * 0.42) * 0.018 * sfGill;',
                      ].join('\n')
                    )
                }
              }
              mat.needsUpdate = true

              const im = new THREE.InstancedMesh(geo, mat, sp.count)
              im.frustumCulled = false
              im.castShadow = false
              im.receiveShadow = false
              megaSchoolGroup.add(im)
              sc.mesh = im
              sc.swimArr = swimArr
              sc.swimAttr = swimAttr
            } catch {}
          })()
        }
      })
    }
    loadMegaSchools()

    // ── 4c. 主大缸 4 座不同品種海葵、4 隻不同品種海星與 4 隻寄生悠遊小小丑魚 ──
    const HALL_GLB_ANEMONES = [
      { key: 'rose', ang: 2.52, r: 2.52, scale: [0.44, 0.42, 0.44], tint: 0xf472b6, emissive: 0xc084fc, emInt: 0.26, phase: 0.0 },
      { key: 'green', ang: 0.62, r: 2.48, scale: [0.54, 0.30, 0.54], tint: 0x4ade80, emissive: 0x2dd4bf, emInt: 0.24, phase: 1.7 },
      { key: 'amber', ang: 1.92, r: 2.24, scale: [0.40, 0.50, 0.40], tint: 0xfbbf24, emissive: 0xf59e0b, emInt: 0.22, phase: 3.1 },
      { key: 'crimson', ang: -0.68, r: 2.55, scale: [0.42, 0.38, 0.42], tint: 0xfb7185, emissive: 0xe11d48, emInt: 0.22, phase: 4.8 },
    ]
    const placedInverts = []
    const anemoneHomes = HALL_GLB_ANEMONES.map((sp) => {
      const footprintR = sp.scale[0] * 0.56
      const spot = findClearReefSpot(sp.ang, sp.r, footprintR, placedInverts)
      const ay = localRingFloorY(spot.x, spot.z) - 0.015
      placedInverts.push({ x: spot.x, z: spot.z, r: footprintR })
      ringObstacles.push({ kind: 'anemone_glb', x: spot.x, z: spot.z, yMin: TANK_Y_BOT, yMax: ay + sp.scale[1] * 0.94, r: footprintR })
      return { x: spot.x, y: ay, z: spot.z, topY: ay + sp.scale[1] * 0.96, rad: sp.scale[0] * 0.55 }
    })
    const HALL_GLB_STARFISH = [
      { key: 'blue_linckia', ang: 2.15, r: 2.95, scale: [0.28, 0.28, 0.28], tint: 0xffffff, emissive: 0x000000, emInt: 0.0, yaw: 0.55, tiltX: 0.05, tiltZ: -0.04 },
      { key: 'red_fromia', ang: 0.98, r: 2.88, scale: [0.22, 0.24, 0.22], tint: 0xff5a5f, emissive: 0x991b1b, emInt: 0.10, yaw: 1.85, tiltX: -0.04, tiltZ: 0.06 },
      { key: 'golden_chip', ang: 0.18, r: 2.82, scale: [0.30, 0.44, 0.30], tint: 0xf59e0b, emissive: 0x78350f, emInt: 0.08, yaw: 3.12, tiltX: 0.06, tiltZ: 0.03 },
      { key: 'purple_bat', ang: -2.35, r: 2.78, scale: [0.26, 0.34, 0.26], tint: 0xc084fc, emissive: 0x6b21a8, emInt: 0.10, yaw: 4.45, tiltX: -0.05, tiltZ: -0.05 },
    ]
    const starfishSpots = HALL_GLB_STARFISH.map((sp) => {
      const footprintR = sp.scale[0] * 0.56
      const spot = findClearReefSpot(sp.ang, sp.r, footprintR, placedInverts)
      const sy = localRingFloorY(spot.x, spot.z) + 0.012
      placedInverts.push({ x: spot.x, z: spot.z, r: footprintR })
      ringObstacles.push({ kind: 'starfish_glb', x: spot.x, z: spot.z, yMin: TANK_Y_BOT, yMax: sy + 0.10, r: sp.scale[0] * 0.52 })
      return { x: spot.x, y: sy, z: spot.z }
    })
    const anemoneClowns = anemoneHomes.map((h, i) => ({
      homeIdx: i,
      pos: new THREE.Vector3(h.x + h.rad + 0.10, h.topY + 0.14, h.z),
      vel: new THREE.Vector3(0.08, 0, -0.06),
      yaw: 0,
      roll: 0,
      pitch: 0,
      phase: i * 1.65,
      orbitT: i * 1.57,
      scale: 0.12 + (i % 3) * 0.007,
      dartSeed: i * 2.31 + 0.7,
    }))
    let anemoneClownMesh = null
    let anemoneClownSwimArr = null
    let anemoneClownSwimAttr = null
    const reefInvertGroup = new THREE.Group()
    poseidonCenterGroup.add(reefInvertGroup)
    function loadHallReefInvertsAndClowns() {
      if (typeof fetch !== 'function' || typeof window === 'undefined') return
      getSchoolGltfLoader().then((loader) => {
        if (!loader || schoolDisposed) return
        const loadAssetBuf = async (assetId) => {
          let buf = null
          if (shaders && typeof shaders.fetchCachedAquariumAsset === 'function') {
            const res = await shaders.fetchCachedAquariumAsset(assetId)
            buf = res && res.buffer ? res.buffer : null
          }
          if (!buf) {
            const res = await fetch('/api/arcade/assets/aquarium/' + assetId)
            if (res.ok) buf = await res.arrayBuffer()
          }
          return buf
        }
        // 1) 4 座不同品種海葵
        ;(async () => {
          try {
            const buf = await loadAssetBuf('inv-sea-anemone')
            if (!buf || schoolDisposed) return
            const gltf = await new Promise((resolve, reject) => {
              loader.parse(buf, '/api/arcade/assets/aquarium/', resolve, reject)
            })
            if (schoolDisposed) return
            const root = gltf && (gltf.scene || (gltf.scenes && gltf.scenes[0]))
            if (!root) return
            let srcMesh = null
            root.traverse((obj) => {
              if (!srcMesh && obj.isMesh && obj.geometry) srcMesh = obj
            })
            if (!srcMesh) return
            root.updateMatrixWorld(true)
            const geo = srcMesh.geometry.clone()
            geo.applyMatrix4(srcMesh.matrixWorld)
            geo.computeBoundingBox()
            const bb = geo.boundingBox
            const size = new THREE.Vector3()
            const center = new THREE.Vector3()
            bb.getSize(size)
            bb.getCenter(center)
            geo.translate(-center.x, -bb.min.y, -center.z)
            const normScale = 1.0 / Math.max(0.001, Math.max(size.x, size.y, size.z))
            geo.scale(normScale, normScale, normScale)
            const srcMat = Array.isArray(srcMesh.material) ? srcMesh.material[0] : srcMesh.material
            for (let i = 0; i < HALL_GLB_ANEMONES.length; i++) {
              const sp = HALL_GLB_ANEMONES[i]
              const h = anemoneHomes[i]
              const mat =
                srcMat && typeof srcMat.clone === 'function'
                  ? srcMat.clone()
                  : new THREE.MeshStandardMaterial({ color: sp.tint })
              mat.color = new THREE.Color(sp.tint)
              mat.emissive = new THREE.Color(sp.emissive)
              mat.emissiveIntensity = sp.emInt
              mat.roughness = 0.56
              mat.envMapIntensity = 0.85
              if (typeof mat.onBeforeCompile === 'function') {
                mat.customProgramCacheKey = () => 'anemone_glb_sway_v1_' + i
                const uPhaseVal = sp.phase
                mat.onBeforeCompile = (shader) => {
                  shader.uniforms.uTime = sharedCaustics.uTime
                  shader.uniforms.uPhase = { value: uPhaseVal }
                  shader.vertexShader = shader.vertexShader
                    .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uPhase;\n')
                    .replace(
                      '#include <begin_vertex>',
                      [
                        '#include <begin_vertex>',
                        'float anSway = smoothstep(0.12, 0.95, position.y);',
                        'transformed.x += sin(uTime * 1.45 + uPhase + position.z * 3.8 + position.y * 2.2) * 0.085 * anSway;',
                        'transformed.z += cos(uTime * 1.22 + uPhase * 1.3 + position.x * 3.6 + position.y * 2.0) * 0.075 * anSway;',
                        'transformed.y += sin(uTime * 1.85 + uPhase + position.x * 4.0) * 0.024 * anSway;',
                      ].join('\n'),
                    )
                }
              }
              mat.needsUpdate = true
              const mesh = new THREE.Mesh(geo, mat)
              mesh.position.set(h.x, h.y, h.z)
              mesh.scale.set(sp.scale[0], sp.scale[1], sp.scale[2])
              mesh.rotation.y = i * 1.6 + 0.3
              mesh.castShadow = false
              mesh.receiveShadow = true
              reefInvertGroup.add(mesh)
            }
          } catch {}
        })()
        // 2) 4 隻不同品種海星
        ;(async () => {
          try {
            const buf = await loadAssetBuf('inv-blue-linckia-starfish')
            if (!buf || schoolDisposed) return
            const gltf = await new Promise((resolve, reject) => {
              loader.parse(buf, '/api/arcade/assets/aquarium/', resolve, reject)
            })
            if (schoolDisposed) return
            const root = gltf && (gltf.scene || (gltf.scenes && gltf.scenes[0]))
            if (!root) return
            let srcMesh = null
            root.traverse((obj) => {
              if (!srcMesh && obj.isMesh && obj.geometry) srcMesh = obj
            })
            if (!srcMesh) return
            root.updateMatrixWorld(true)
            const geo = srcMesh.geometry.clone()
            geo.applyMatrix4(srcMesh.matrixWorld)
            geo.computeBoundingBox()
            const bb = geo.boundingBox
            const size = new THREE.Vector3()
            const center = new THREE.Vector3()
            bb.getSize(size)
            bb.getCenter(center)
            geo.translate(-center.x, -bb.min.y, -center.z)
            const normScale = 1.0 / Math.max(0.001, Math.max(size.x, size.z))
            geo.scale(normScale, normScale, normScale)
            const srcMat = Array.isArray(srcMesh.material) ? srcMesh.material[0] : srcMesh.material
            for (let i = 0; i < HALL_GLB_STARFISH.length; i++) {
              const sp = HALL_GLB_STARFISH[i]
              const sx = starfishSpots[i].x
              const sy = starfishSpots[i].y
              const sz = starfishSpots[i].z
              const mat =
                srcMat && typeof srcMat.clone === 'function'
                  ? srcMat.clone()
                  : new THREE.MeshStandardMaterial({ color: sp.tint })
              mat.color = new THREE.Color(sp.tint)
              if (sp.emInt > 0) {
                mat.emissive = new THREE.Color(sp.emissive)
                mat.emissiveIntensity = sp.emInt
              }
              mat.roughness = 0.72
              mat.envMapIntensity = 0.78
              mat.needsUpdate = true
              const mesh = new THREE.Mesh(geo, mat)
              mesh.position.set(sx, sy, sz)
              mesh.scale.set(sp.scale[0], sp.scale[1], sp.scale[2])
              mesh.rotation.set(sp.tiltX, sp.yaw, sp.tiltZ)
              mesh.castShadow = false
              mesh.receiveShadow = true
              reefInvertGroup.add(mesh)
            }
          } catch {}
        })()
        // 3) 4 隻寄生海葵的小小小丑魚（單一 InstancedMesh Draw Call）
        ;(async () => {
          try {
            const buf = await loadAssetBuf('fish-clownfish')
            if (!buf || schoolDisposed) return
            const gltf = await new Promise((resolve, reject) => {
              loader.parse(buf, '/api/arcade/assets/aquarium/', resolve, reject)
            })
            if (schoolDisposed) return
            const root = gltf && (gltf.scene || (gltf.scenes && gltf.scenes[0]))
            if (!root) return
            let srcMesh = null
            root.traverse((obj) => {
              if (!srcMesh && obj.isMesh && obj.geometry) srcMesh = obj
            })
            if (!srcMesh) return
            root.updateMatrixWorld(true)
            const geo = srcMesh.geometry.clone()
            geo.applyMatrix4(srcMesh.matrixWorld)
            geo.rotateY(Math.PI * 0.5)
            geo.computeBoundingBox()
            const bb = geo.boundingBox
            const size = new THREE.Vector3()
            const center = new THREE.Vector3()
            bb.getSize(size)
            bb.getCenter(center)
            geo.translate(-center.x, -center.y, -center.z)
            const normScale = 1.0 / Math.max(0.001, size.x)
            geo.scale(normScale, normScale, normScale)
            const posAttr = geo.attributes.position
            const uArr = new Float32Array(posAttr.count)
            for (let vi = 0; vi < posAttr.count; vi++) {
              uArr[vi] = Math.max(0, Math.min(1, 0.5 - posAttr.getX(vi)))
            }
            geo.setAttribute('aFishU', new THREE.BufferAttribute(uArr, 1))
            const swimArr = new Float32Array(anemoneClowns.length * 3)
            const swimAttr = new THREE.InstancedBufferAttribute(swimArr, 3)
            geo.setAttribute('aSwim', swimAttr)
            const srcMat = Array.isArray(srcMesh.material) ? srcMesh.material[0] : srcMesh.material
            const mat =
              srcMat && typeof srcMat.clone === 'function'
                ? srcMat.clone()
                : new THREE.MeshStandardMaterial({ color: 0xf97316 })
            mat.roughness = 0.30
            mat.envMapIntensity = 1.35
            if (typeof mat.onBeforeCompile === 'function') {
              mat.customProgramCacheKey = () => 'anemone_clown_inst_v1'
              mat.onBeforeCompile = (shader) => {
                shader.vertexShader = shader.vertexShader
                  .replace('#include <common>', '#include <common>\nattribute float aFishU;\nattribute vec3 aSwim;\n')
                  .replace(
                    '#include <begin_vertex>',
                    [
                      '#include <begin_vertex>',
                      'float acU = aFishU;',
                      'float acEnv = pow(smoothstep(0.08, 1.0, acU), 1.65);',
                      'transformed.z += sin(aSwim.x - acU * 5.0) * (0.072 * aSwim.y) * acEnv + aSwim.z * (acU * acU) * 0.22;',
                      'transformed.y += sin(aSwim.x - acU * 4.0) * 0.008 * acEnv;',
                    ].join('\n'),
                  )
              }
            }
            mat.needsUpdate = true
            const im = new THREE.InstancedMesh(geo, mat, anemoneClowns.length)
            im.frustumCulled = false
            im.castShadow = false
            im.receiveShadow = false
            reefInvertGroup.add(im)
            anemoneClownMesh = im
            anemoneClownSwimArr = swimArr
            anemoneClownSwimAttr = swimAttr
          } catch {}
        })()
      })
    }
    loadHallReefInvertsAndClowns()

    // ── 5. 外圈 8 座巴洛克三段式大理石展台＋微縮 3D 超白玻璃水草缸（PED_R = 9.2m，偏移 PI/8 留出正前宮殿走道）──
    const PED_COUNT = 8
    const PED_R = 9.2
    const pedestalsGroup = new THREE.Group()
    hallScene.add(pedestalsGroup)
    const pedHitMeshes = []
    const pedLabels = []
    const miniFishRuntimes = []
    // 避開正北 120° 落地水母牆視野（-150°..-30°）與正南大門（+90°），8 座展台分列東／西兩翼
    const PED_ANGLES_DEG = [60, 32, 4, -22, 120, 148, 176, 202]
    const pedPositions = []
    for (let i = 0; i < PED_COUNT; i++) {
      const a = (PED_ANGLES_DEG[i] * Math.PI) / 180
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
    const miniPlantMat = makePbrOrFallback('kelp', { color: 0x35b35d, roughness: 1.0, envMapIntensity: 0.70, side: THREE.DoubleSide, normalScale: new THREE.Vector2(0.70, 0.70) }, null)
    const miniRockMat = makePbrOrFallback('seiryu', { color: 0x9aaab2, roughness: 1.0, envMapIntensity: 0.68, normalScale: new THREE.Vector2(0.72, 0.72) }, null)
    const miniSubMats = {
      coral_reef: makePbrOrFallback('sand', { color: 0xe6dcc2, roughness: 1.0, normalScale: new THREE.Vector2(0.85, 0.85) }, null),
      zen_iwagumi: makePbrOrFallback('sand', { color: 0x8d97a0, roughness: 1.0, normalScale: new THREE.Vector2(0.85, 0.85) }, null),
      ada_planted: makePbrOrFallback('sand', { color: 0x62503d, roughness: 1.0, normalScale: new THREE.Vector2(0.85, 0.85) }, null),
    }
    const miniWaterMat = markShared(new THREE.MeshPhysicalMaterial({
      color: 0x7be3f5,
      transparent: true,
      opacity: 0.24,
      roughness: 0.06,
      metalness: 0.05,
      side: THREE.DoubleSide,
      depthWrite: false,
    }))
    function localMiniSubY(x, z, miniBotY) {
      return (miniBotY || 0) + 0.07 + (0.47 - z) * 0.14 + Math.sin(x * 3.1) * 0.025
    }
    const miniSubGeo = (() => {
      const g = new THREE.PlaneGeometry(miniW - 0.06, miniD - 0.06, 12, 8)
      g.rotateX(-Math.PI * 0.5)
      const sp = g.attributes.position
      const suv = g.attributes.uv
      for (let i = 0; i < sp.count; i++) {
        const x = sp.getX(i), z = sp.getZ(i)
        sp.setY(i, localMiniSubY(x, z, 0))
        if (suv) suv.setXY(i, x * 1.65, z * 1.65)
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
    const miniAirStoneGeo = markShared(new THREE.CylinderGeometry(0.042, 0.048, 0.018, 12))
    const miniAirStoneMat = markShared(
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85, metalness: 0.12 }),
    )
    const MINI_BOT_Y = 1.35
    // 每個個人小魚缸共用的小而綿密氣泡柱（180 顆＝主大缸單柱 240 顆少 25%，單一 GPU Draw Call）
    const MINI_COL_COUNT = 180
    const miniColSpan = Math.max(0.3, miniH - 0.22)
    const miniColY0 = MINI_BOT_Y + 0.12
    const miniColPos = new Float32Array(MINI_COL_COUNT * 3)
    const miniColAttr = new Float32Array(MINI_COL_COUNT * 4)
    for (let i = 0; i < MINI_COL_COUNT; i++) {
      miniColPos[i * 3] = 0.50 + (Math.random() - 0.5) * 0.04
      miniColPos[i * 3 + 1] = miniColY0 + Math.random() * miniColSpan
      miniColPos[i * 3 + 2] = -0.22 + (Math.random() - 0.5) * 0.04
      miniColAttr[i * 4] = Math.random() * 6.28318
      miniColAttr[i * 4 + 1] = 0.42 + Math.random() * 0.32
      miniColAttr[i * 4 + 2] = 0.26 + Math.random() * 0.44
      miniColAttr[i * 4 + 3] = (Math.random() - 0.5) * 1.0
    }
    const miniColGeo = markShared(new THREE.BufferGeometry())
    miniColGeo.setAttribute('position', new THREE.BufferAttribute(miniColPos, 3))
    miniColGeo.setAttribute('aCol', new THREE.BufferAttribute(miniColAttr, 4))
    const miniColBubMat = markShared(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: sharedCaustics.uTime,
          uYBot: { value: miniColY0 },
          uH: { value: miniColSpan },
          uPixelRatio: { value: Math.min(2, window.devicePixelRatio || 1) },
        },
        vertexShader: [
          'uniform float uTime, uYBot, uH, uPixelRatio;',
          'attribute vec4 aCol;',
          'varying float vAlpha;',
          'void main() {',
          '  vec3 p = position;',
          '  float span = max(0.3, uH);',
          '  float yRel = mod(p.y - uYBot + uTime * aCol.y, span);',
          '  float hFrac = yRel / span;',
          '  p.y = uYBot + yRel;',
          '  float plume = aCol.w * (0.008 + hFrac * 0.055);',
          '  float turbX = sin(uTime * 3.2 + aCol.x + yRel * 5.0) * (0.008 + hFrac * 0.025);',
          '  float turbZ = cos(uTime * 2.7 + aCol.x * 1.3 + yRel * 4.4) * (0.008 + hFrac * 0.025);',
          '  p.x += plume + turbX;',
          '  p.z += plume * 0.6 + turbZ;',
          '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
          '  float depth = max(1.0, -mv.z);',
          '  float expand = 0.72 + hFrac * 0.45;',
          '  gl_PointSize = clamp((13.5 * aCol.z * expand * uPixelRatio) / depth, 1.3, 4.5);',
          '  float fade = smoothstep(0.0, 0.08, hFrac) * smoothstep(1.0, 0.88, hFrac);',
          '  vAlpha = fade * (0.48 + 0.28 * sin(uTime * 4.4 + aCol.x));',
          '  gl_Position = projectionMatrix * mv;',
          '}',
        ].join('\n'),
        fragmentShader: [
          'varying float vAlpha;',
          'void main() {',
          '  float d = length(gl_PointCoord - vec2(0.5));',
          '  if (d > 0.5) discard;',
          '  float core = smoothstep(0.5, 0.10, d);',
          '  float spec = smoothstep(0.24, 0.0, length(gl_PointCoord - vec2(0.36, 0.34)));',
          '  vec3 col = mix(vec3(0.76, 0.96, 1.0), vec3(1.0, 1.0, 1.0), spec);',
          '  gl_FragColor = vec4(col, vAlpha * (core * 0.80 + spec * 0.90));',
          '}',
        ].join('\n'),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    )
    const miniLocalObstacles = [
      { x: -0.34, yMin: MINI_BOT_Y, yMax: MINI_BOT_Y + 0.36, z: -0.10, r: 0.22 },
      { x: 0.32, yMin: MINI_BOT_Y, yMax: MINI_BOT_Y + 0.28, z: -0.06, r: 0.17 },
      { x: -0.48, yMin: MINI_BOT_Y, yMax: MINI_BOT_Y + 0.50, z: -0.20, r: 0.15 },
      { x: 0.46, yMin: MINI_BOT_Y, yMax: MINI_BOT_Y + 0.46, z: -0.18, r: 0.15 },
    ]

    function clampMiniFishPos(pos, vel, effRadius, miniBotY) {
      const xLim = 0.66
      const zLim = 0.34
      const yMin = localMiniSubY(pos.x, pos.z, miniBotY) + effRadius + 0.08
      const yMax = miniBotY + miniH - 0.18

      if (pos.x < -xLim) { pos.x = -xLim; if (vel && vel.x < 0) vel.x *= -0.4 }
      else if (pos.x > xLim) { pos.x = xLim; if (vel && vel.x > 0) vel.x *= -0.4 }

      if (pos.z < -zLim) { pos.z = -zLim; if (vel && vel.z < 0) vel.z *= -0.4 }
      else if (pos.z > zLim) { pos.z = zLim; if (vel && vel.z > 0) vel.z *= -0.4 }

      if (pos.y < yMin) { pos.y = yMin; if (vel && vel.y < 0) vel.y *= -0.3 }
      else if (pos.y > yMax) { pos.y = yMax; if (vel && vel.y > 0) vel.y *= -0.3 }

      for (let oi = 0; oi < miniLocalObstacles.length; oi++) {
        const ob = miniLocalObstacles[oi]
        if (pos.y + effRadius <= ob.yMin || pos.y - effRadius >= ob.yMax) continue
        const dx = pos.x - ob.x
        const dz = pos.z - ob.z
        const d = Math.hypot(dx, dz)
        const minD = ob.r + effRadius + 0.02
        if (d < minD) {
          if (pos.y > ob.yMax - 0.08 && ob.yMax + effRadius + 0.02 < yMax) {
            pos.y = ob.yMax + effRadius + 0.02
            if (vel && vel.y < 0.04) vel.y = 0.06
          } else {
            const inv = 1 / Math.max(1e-4, d)
            const nx = d > 1e-4 ? dx * inv : 0
            const nz = d > 1e-4 ? dz * inv : 1
            pos.x = ob.x + nx * minD
            pos.z = ob.z + nz * minD
            if (vel) {
              const vn = vel.x * nx + vel.z * nz
              if (vn < 0) {
                vel.x -= nx * vn * 1.02
                vel.z -= nz * vn * 1.02
              }
            }
          }
        }
      }

      pos.x = Math.max(-xLim, Math.min(xLim, pos.x))
      pos.z = Math.max(-zLim, Math.min(zLim, pos.z))
      const floorClamp = localMiniSubY(pos.x, pos.z, miniBotY) + effRadius + 0.08
      pos.y = Math.max(floorClamp, Math.min(yMax, pos.y))
    }

    function buildMiniAquariumContents(pg, mt, miniBotY, isMe) {
      const subMat = miniSubMats[mt.theme] || miniSubMats.ada_planted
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

      // 微縮陶瓷氣泡石與小而綿密氣泡柱（renderOrder = 5，位於玻璃箱內）
      const airStone = new THREE.Mesh(miniAirStoneGeo, miniAirStoneMat)
      airStone.position.set(0.50, miniBotY + 0.11, -0.22)
      pg.add(airStone)
      const miniBubPts = new THREE.Points(miniColGeo, miniColBubMat)
      miniBubPts.renderOrder = 5
      pg.add(miniBubPts)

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
      for (let i = 0; i < pedLabels.length; i++) {
        const oldEl = pedLabels[i].el
        if (oldEl && oldEl.parentNode) oldEl.parentNode.removeChild(oldEl)
      }
      pedLabels.length = 0
      hallShadowDirty = true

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
          const miniBotY = MINI_BOT_Y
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

          // 微縮缸內 3D 迷你魚群（pg 局部安全盒體游動 + 避障 + 擺尾同步）
          const prevs = mt.fishPreview || []
          for (let fi = 0; fi < Math.min(4, prevs.length); fi++) {
            const mf = createFishMesh({
              speciesId: prevs[fi].speciesId || 'neon_tetra',
              stage: 'adult',
              mutation: prevs[fi].mutation || 'normal',
            })
            if (mf.group && mf.group.scale) mf.group.scale.setScalar(0.55)
            if (mf.group && mf.group.rotation) mf.group.rotation.order = 'YZX'
            pg.add(mf.group)
            const swimUniforms = mf.swimUniforms || (mf.group && mf.group.userData ? mf.group.userData.swimUniforms : null)
            const finUniforms = mf.finUniforms || null
            const rawRadius = Number.isFinite(mf.fishRadius) ? mf.fishRadius : 0.14
            const effRadius = Math.max(0.04, Math.min(0.11, rawRadius * 0.55))
            const fishLen = Number.isFinite(mf.fishLen) ? mf.fishLen : 0.50
            const baseSpeed = Number.isFinite(mf.baseSpeed) ? mf.baseSpeed : 1.0
            const startX = -0.32 + (fi % 3) * 0.30
            const startZ = 0.08 + (fi % 2) * 0.14
            const startY = miniBotY + 0.42 + (fi % 2) * 0.24
            const pos = new THREE.Vector3(startX, startY, startZ)
            const dir = fi % 2 === 0 ? 1 : -1
            const vel = new THREE.Vector3(dir * 0.36 * baseSpeed, 0, (fi % 2 === 0 ? -0.10 : 0.10))
            clampMiniFishPos(pos, vel, effRadius, miniBotY)
            mf.group.position.copy(pos)
            const initYaw = Math.atan2(-vel.z, vel.x)
            mf.group.rotation.y = initYaw
            miniFishRuntimes.push({
              group: mf.group,
              tailPivot: mf.tailPivot,
              finL: mf.finL,
              finR: mf.finR,
              pelvicL: mf.pelvicL || null,
              pelvicR: mf.pelvicR || null,
              swimUniforms,
              finUniforms,
              fishRadius: effRadius,
              fishLen,
              pecAttach: mf.pecAttach || null,
              pelvicAttach: mf.pelvicAttach || null,
              baseSpeed,
              miniBotY,
              pos,
              vel,
              yaw: initYaw,
              roll: 0,
              pitch: 0,
              targetY: startY,
              phase: fi * 1.4,
              wanderSeed: i * 3.1 + fi * 1.7,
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
      let bodyRig, armL, armR, legL, legR
      let legRestY = 0.10
      if (isMe) {
        // 玩家與幸運島共用同一個造型來源（h5-island-sculpt.ts）
        ;({ bodyRig, armL, armR, legL, legR, legRestY } = createPlayerAvatarRig(THREE, coatHex, hairHex, scarfHex))
      } else {
        bodyRig = new THREE.Group()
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
        armL = new THREE.Mesh(armGeo, cMat); armL.scale.set(0.92, 1.38, 0.92); armL.position.set(-0.33, 0.48, 0)
        armR = new THREE.Mesh(armGeo, cMat); armR.scale.set(0.92, 1.38, 0.92); armR.position.set(0.33, 0.48, 0)
        const bootGeo = markShared(new THREE.BoxGeometry(0.16, 0.18, 0.26))
        legL = new THREE.Mesh(bootGeo, packMat); legL.position.set(-0.13, 0.10, 0.04)
        legR = new THREE.Mesh(bootGeo, packMat); legR.position.set(0.13, 0.10, 0.04)
        bodyRig.add(armL, armR, legL, legR)
      }
      bodyRig.scale.set(0.86, 0.86, 0.86)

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
      return { group: g, bodyRig, armL, armR, legL, legR, legRestY, shadow, tagEl, bubbleEl, bubbleUntil: 0, waveTimer: 0, name: name || '你' }
    }

    function applyMuseumGait(av, phase, moving, dt, amp) {
      if (!av || !av.bodyRig) return
      const a = amp !== undefined ? amp : 1.0
      const baseSc = 0.86
      const damp = 1 - Math.exp(-Math.min(0.1, dt || 0.016) * 14)
      const targetBob = moving ? Math.abs(Math.sin(phase)) * 0.13 * a : (av.waveTimer > 0 ? Math.abs(Math.sin(av.waveTimer * 14)) * 0.12 : 0)
      av.bodyRig.position.y += (targetBob - av.bodyRig.position.y) * damp
      const targetSy = moving ? 1.0 + Math.sin(phase * 2) * 0.045 * a : 1.0
      const sxz = 1.0 / Math.sqrt(Math.max(0.5, targetSy))
      av.bodyRig.scale.set(baseSc * sxz, baseSc * targetSy, baseSc * sxz)
      const targetLegLZ = moving ? Math.sin(phase) * 0.14 * a : 0.04
      const targetLegRZ = moving ? -Math.sin(phase) * 0.14 * a : 0.04
      const targetLegLY = av.legRestY + (moving ? Math.max(0, Math.sin(phase)) * 0.055 * a : 0)
      const targetLegRY = av.legRestY + (moving ? Math.max(0, -Math.sin(phase)) * 0.055 * a : 0)
      const targetLegLX = moving ? -Math.sin(phase) * 0.34 * a : 0
      const targetLegRX = moving ? Math.sin(phase) * 0.34 * a : 0
      av.legL.position.z += (targetLegLZ - av.legL.position.z) * damp
      av.legR.position.z += (targetLegRZ - av.legR.position.z) * damp
      av.legL.position.y += (targetLegLY - av.legL.position.y) * damp
      av.legR.position.y += (targetLegRY - av.legR.position.y) * damp
      av.legL.rotation.x += (targetLegLX - av.legL.rotation.x) * damp
      av.legR.rotation.x += (targetLegRX - av.legR.rotation.x) * damp
      // 手與同側的腳反向擺動
      const targetArmLX = moving ? Math.sin(phase) * 0.65 * a : 0
      av.armL.rotation.x += (targetArmLX - av.armL.rotation.x) * damp
      if (av.waveTimer > 0) {
        av.armR.rotation.x += (-2.05 - av.armR.rotation.x) * damp
      } else {
        const targetArmRX = moving ? -Math.sin(phase) * 0.65 * a : 0
        av.armR.rotation.x += (targetArmRX - av.armR.rotation.x) * damp
      }
      if (av.shadow) {
        const shSc = moving ? 1.0 - Math.abs(Math.sin(phase)) * 0.12 * a : 1.0
        av.shadow.scale.set(shSc, shSc, 1)
      }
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

    // ── 常駐示範訪客（與幸運島一致：小橘、阿藍、米粒於大廳環道漫步賞魚，不影響真實群友連線）──
    const HALL_NPC_SPECS = [
      { name: '小橘', shirt: '#e07a5f', hair: '#4a3324', acc: '#fde68a', ang: 0.65, rad: 6.7 },
      { name: '阿藍', shirt: '#3b6998', hair: '#2a221b', acc: '#7dd3fc', ang: 2.35, rad: 7.6 },
      { name: '米粒', shirt: '#7f5539', hair: '#3d2817', acc: '#fbcfe8', ang: 4.15, rad: 7.1 },
    ]
    const HALL_NPC_LINES = ['這隻神仙魚好優雅～', '波塞頓三叉戟氣勢滿分！', '水下焦散光影好療癒', '等一下去看看我的魚缸', '一起來餵群組大缸吧！']
    const hallNpcs = []
    for (let i = 0; i < HALL_NPC_SPECS.length; i++) {
      const sp = HALL_NPC_SPECS[i]
      const av = createMuseumAvatar(sp.shirt, sp.hair, sp.acc, sp.name, false)
      const nx = Math.cos(sp.ang) * sp.rad
      const nz = Math.sin(sp.ang) * sp.rad
      av.group.position.set(nx, 0, nz)
      av.group.rotation.y = Math.atan2(-nx, -nz)
      hallScene.add(av.group)
      hallNpcs.push({
        av,
        x: nx,
        z: nz,
        rot: Math.atan2(-nx, -nz),
        ang: sp.ang,
        rad: sp.rad,
        targetAng: sp.ang + 0.55,
        targetRad: sp.rad,
        pauseTimer: 1.8 + i * 1.4,
        bubbleTimer: 4.5 + i * 3.8,
        walkPhase: i * 1.7,
        dir: i % 2 === 0 ? 1 : -1,
        stuckTime: 0,
      })
    }
    function pickSafeNpcTarget(n) {
      let bestAng = n.ang + n.dir * 0.65
      let bestRad = 6.2
      for (let t = 0; t < 8; t++) {
        const candAng = n.ang + n.dir * (0.45 + Math.random() * 0.75)
        const candRad = 5.25 + Math.random() * 2.15
        const tx = Math.cos(candAng) * candRad
        const tz = Math.sin(candAng) * candRad
        const s = clampHallPos(tx, tz)
        if (Math.hypot(s.x - tx, s.z - tz) >= 0.06) continue
        let clearNpc = true
        for (let j = 0; j < hallNpcs.length; j++) {
          const other = hallNpcs[j]
          if (other === n) continue
          if (Math.hypot(other.x - tx, other.z - tz) < 0.75) {
            clearNpc = false
            break
          }
        }
        if (clearNpc) {
          n.targetAng = candAng
          n.targetRad = candRad
          n.stuckTime = 0
          return
        }
        bestAng = candAng
        bestRad = candRad
      }
      n.targetAng = bestAng
      n.targetRad = bestRad
      n.stuckTime = 0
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
        '  if (kind > 0.5 && kind < 1.5) {',
        '    float rAng = atan(p.z, p.x) + t * 0.24;',
        '    float rRad = length(p.xz) + sin(t * 0.85 + ph) * 0.14;',
        '    p.x = cos(rAng) * rRad;',
        '    p.z = sin(rAng) * rRad;',
        '    p.y = 2.55 + mod(p.y - 2.55 + t * 0.22, 2.85);',
        '  } else {',
        '    p.x += sin(t * 0.95 + ph) * 0.42 + cos(t * 0.52 + ph * 1.7) * 0.18;',
        '    p.z += cos(t * 0.88 + ph * 1.3) * 0.42 + sin(t * 0.48 - ph) * 0.18;',
        '    float yMin = kind > 1.5 ? 1.4 : 0.8;',
        '    float ySpan = kind > 1.5 ? 3.8 : 13.8;',
        '    p.y = yMin + mod(p.y - yMin + t * 0.22, ySpan);',
        '  }',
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
    let jellyInspectMode = false
    const jellyCam = {
      theta: Math.PI,
      targetTheta: Math.PI,
      y: 5.4,
      targetY: 5.4,
      dist: 3.2,
      targetDist: 3.2,
      lookYaw: 0,
      targetLookYaw: 0,
      pitch: 0,
      targetPitch: 0,
    }
    const camPosCur = new THREE.Vector3(0, 4.6, 14.0)
    const camLookCur = new THREE.Vector3(0, 3.35, 0)
    const camPosTgt = new THREE.Vector3()
    const camLookTgt = new THREE.Vector3()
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
    let lastHoverMs = 0
    function setCursor(c) {
      if (domCanvas && domCanvas.style.cursor !== c) domCanvas.style.cursor = c
    }
    const tmpProj = new THREE.Vector3()
    const tmpVec = new THREE.Vector3()
    const DOWN_VEC = new THREE.Vector3(0, -1, 0)

    function clearInputs() {
      keys.w = 0; keys.a = 0; keys.s = 0; keys.d = 0
      dragging = false
      moved = 0
      setCursor('grab')
    }

    function setKeyState(e, down) {
      const k = (e.key || '').toLowerCase()
      if (k === 'w' || k === 'arrowup') keys.w = down ? 1 : 0
      if (k === 's' || k === 'arrowdown') keys.s = down ? 1 : 0
      if (k === 'a' || k === 'arrowleft') keys.a = down ? 1 : 0
      if (k === 'd' || k === 'arrowright') keys.d = down ? 1 : 0
    }

    function syncInspectButtons() {
      if (typeof document === 'undefined') return
      const jellyBtn = document.getElementById('aq-hall-jelly-btn')
      const ringBtn = document.getElementById('aq-hall-ring-btn')
      if (jellyBtn) {
        jellyBtn.textContent = jellyInspectMode ? '← 退出水母牆' : '🪼 觀賞水母牆'
        jellyBtn.classList.toggle('pri', jellyInspectMode)
      }
      if (ringBtn) {
        ringBtn.textContent = ringInspectMode ? '← 退出大缸' : '🔍 觀賞波塞頓大缸'
        ringBtn.classList.toggle('pri', !jellyInspectMode)
      }
    }

    function setRingInspect(on) {
      ringInspectMode = Boolean(on)
      if (ringInspectMode) {
        jellyInspectMode = false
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
      syncInspectButtons()
    }

    function setJellyInspect(on, hitPoint) {
      jellyInspectMode = Boolean(on)
      if (jellyInspectMode) {
        ringInspectMode = false
        if (hitPoint && typeof hitPoint.x === 'number' && typeof hitPoint.z === 'number') {
          let th = Math.atan2(hitPoint.x, hitPoint.z)
          if (th < 0) th += Math.PI * 2
          jellyCam.targetTheta = Math.max(JWALL_THETA_START + 0.10, Math.min(JWALL_THETA_START + JWALL_THETA_LEN - 0.10, th))
          jellyCam.targetY = Math.max(1.8, Math.min(5.8, hitPoint.y || 3.9))
        } else {
          jellyCam.targetTheta = Math.PI
          jellyCam.targetY = 5.4
        }
        jellyCam.targetDist = 3.2
        jellyCam.targetLookYaw = 0
        jellyCam.targetPitch = 0
        onToast('🪼 近景觀賞冷光水母牆中（拖曳抓移瀏覽・滾輪貼近玻璃・按 Esc 或移動退出）')
      } else {
        camState.targetDist = 14.2
        camState.targetPitch = 0.16
        camState.targetLookY = 3.35
      }
      syncInspectButtons()
    }

    const onWindowKeyDown = (e) => {
      if (!isHallActive()) return
      if (e.key === 'Escape' && (ringInspectMode || jellyInspectMode)) {
        if (jellyInspectMode) setJellyInspect(false)
        else setRingInspect(false)
        return
      }
      const k = (e.key || '').toLowerCase()
      if (jellyInspectMode && (k === 'w' || k === 'a' || k === 's' || k === 'd' || k.startsWith('arrow'))) {
        setJellyInspect(false)
      }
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
      setCursor('grabbing')
    }
    const onWindowPointerMove = (e) => {
      if (!isHallActive()) return
      if (!dragging) {
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
        if (domCanvas && now - lastHoverMs >= 80) {
          lastHoverMs = now
          const rect = domCanvas.getBoundingClientRect()
          if (rect.width && rect.height && e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom) {
            hallNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
            hallNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
            hallRay.setFromCamera(hallNdc, hallCam)
            let isHover = false
            const pHits = hallRay.intersectObjects(pedHitMeshes, false)
            if (pHits.length && pHits[0].object.userData.memberTank) isHover = true
            else if (portalHitMesh && hallRay.intersectObject(portalHitMesh, false).length) isHover = true
            else if (!ringInspectMode && hallRay.intersectObject(waterWall, false).length) isHover = true
            else if (!jellyInspectMode && jGlassMesh && hallRay.intersectObject(jGlassMesh, false).length) isHover = true
            setCursor(isHover ? 'pointer' : 'grab')
          }
        }
        return
      }
      setCursor('grabbing')
      const dx = e.clientX - lastX, dy = e.clientY - lastY
      moved += Math.hypot(dx, dy)
      lastX = e.clientX; lastY = e.clientY
      if (jellyInspectMode) {
        // 直覺抓取拖曳：向右拖將牆面往右拉、向下拖仰望上方水面／向下壓低視角
        jellyCam.targetTheta = Math.max(
          JWALL_THETA_START + 0.10,
          Math.min(JWALL_THETA_START + JWALL_THETA_LEN - 0.10, jellyCam.targetTheta + dx * 0.0024)
        )
        jellyCam.targetLookYaw = Math.max(-0.28, Math.min(0.28, jellyCam.targetLookYaw - dx * 0.0012))
        jellyCam.targetPitch = Math.max(-0.38, Math.min(0.42, jellyCam.targetPitch + dy * 0.0022))
        jellyCam.targetY = Math.max(1.8, Math.min(5.8, jellyCam.targetY + dy * 0.006))
        return
      }
      camState.targetYaw -= dx * 0.005
      camState.targetPitch = Math.max(0.06, Math.min(0.62, camState.targetPitch + dy * 0.004))
    }
    const onWindowPointerUp = (e) => {
      if (!dragging || !isHallActive()) return
      dragging = false
      setCursor('grab')
      if (moved >= 7 || !domCanvas) return
      const rect = domCanvas.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      hallNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1
      hallNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1
      hallRay.setFromCamera(hallNdc, hallCam)
      const pHits = hallRay.intersectObjects(pedHitMeshes, false)
      const portalHits = portalHitMesh ? hallRay.intersectObject(portalHitMesh, false) : []
      const tankHits = hallRay.intersectObject(waterWall, false)
      const jellyHits = jGlassMesh ? hallRay.intersectObject(jGlassMesh, false) : []
      const pHit = pHits.length && pHits[0].object.userData.memberTank ? pHits[0] : null
      const exitHit = portalHits.length ? portalHits[0] : null
      const tHit = tankHits.length ? tankHits[0] : null
      const jHit = jellyHits.length ? jellyHits[0] : null
      if (exitHit && (!pHit || exitHit.distance <= pHit.distance) && (!tHit || exitHit.distance <= tHit.distance)) {
        onExitToIsland()
        return
      }
      if (pHit && (!tHit || pHit.distance <= tHit.distance)) {
        onOpenPersonalTank(pHit.object.userData.memberTank)
        return
      }
      if (tHit && (!jHit || tHit.distance <= jHit.distance)) {
        if (!ringInspectMode) {
          setRingInspect(true)
        } else {
          spawnGroupFeed()
          onFeedGroupTank()
        }
        return
      }
      if (jHit) {
        setJellyInspect(true, jHit.point)
        return
      }
      const fHits = hallRay.intersectObject(floorMesh, false)
      if (fHits.length) {
        if (jellyInspectMode) setJellyInspect(false)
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
      setCursor('grab')
    }
    const onCanvasWheel = (e) => {
      if (!isHallActive()) return
      e.preventDefault()
      if (jellyInspectMode) {
        jellyCam.targetDist = Math.max(1.35, Math.min(6.5, jellyCam.targetDist + e.deltaY * 0.006))
        return
      }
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
      if (Math.abs(az - lastShadowAz) > 0.015 || Math.abs(clampedEl - lastShadowEl) > 0.015) {
        lastShadowAz = az
        lastShadowEl = clampedEl
        hallShadowDirty = true
      }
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
      crownGlow.intensity = 0.95 + duskWeight * 0.45 + nightWeight * 0.85
      warmFill.intensity = 0.26 - nightWeight * 0.10 + duskWeight * 0.10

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
      jellyBackMat.uniforms.uDayMix.value = Math.max(0, Math.min(1, 1.0 - nightWeight))
      jFloorMat.uniforms.uDayMix.value = Math.max(0, Math.min(1, 1.0 - nightWeight))
      jHallFloorSpillMat.uniforms.uDayMix.value = Math.max(0, Math.min(1, 1.0 - nightWeight))

      // 同步透明玻璃穹頂外的 360° 天空球色溫
      if (dominant === 'night') {
        skyDomeMat.uniforms.uTop.value.setRGB(0.04, 0.08, 0.22)
        skyDomeMat.uniforms.uHoriz.value.setRGB(0.14, 0.20, 0.36)
        skyDomeMat.uniforms.uNight.value = 1.0
        if (portalVistaMat) {
          portalVistaMat.uniforms.uTop.value.setRGB(0.04, 0.08, 0.22)
          portalVistaMat.uniforms.uHoriz.value.setRGB(0.14, 0.20, 0.36)
          portalVistaMat.uniforms.uSea.value.setRGB(0.04, 0.14, 0.26)
        }
      } else if (dominant === 'dusk') {
        skyDomeMat.uniforms.uTop.value.setRGB(0.28, 0.34, 0.62)
        skyDomeMat.uniforms.uHoriz.value.setRGB(0.95, 0.62, 0.42)
        skyDomeMat.uniforms.uNight.value = 0.15
        if (portalVistaMat) {
          portalVistaMat.uniforms.uTop.value.setRGB(0.28, 0.34, 0.62)
          portalVistaMat.uniforms.uHoriz.value.setRGB(0.95, 0.62, 0.42)
          portalVistaMat.uniforms.uSea.value.setRGB(0.18, 0.42, 0.56)
        }
      } else {
        skyDomeMat.uniforms.uTop.value.setRGB(0.23, 0.51, 0.84)
        skyDomeMat.uniforms.uHoriz.value.setRGB(0.82, 0.91, 1.0)
        skyDomeMat.uniforms.uNight.value = 0.0
        if (portalVistaMat) {
          portalVistaMat.uniforms.uTop.value.setRGB(0.23, 0.51, 0.84)
          portalVistaMat.uniforms.uHoriz.value.setRGB(0.82, 0.91, 1.0)
          portalVistaMat.uniforms.uSea.value.setRGB(0.12, 0.56, 0.66)
        }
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
        hallScene.environmentIntensity = 0.62 - duskWeight * 0.08 - nightWeight * 0.18
      }

      if (typeof hl.exposure === 'number') currentGrade.exposure = hl.exposure
      if (typeof hl.warmth === 'number') currentGrade.warmth = hl.warmth
      if (typeof hl.bloomBoost === 'number') currentGrade.bloomBoost = hl.bloomBoost
    }

    function wrapAngleDelta(a) {
      let d = a
      while (d > Math.PI) d -= Math.PI * 2
      while (d < -Math.PI) d += Math.PI * 2
      return d
    }

    function syncFishFinsAndUniforms(rt, swimAmp) {
      const freqScale = (rt.swimUniforms && rt.swimUniforms.uTailFreqScale ? rt.swimUniforms.uTailFreqScale.value : 1.0) || 1.0
      if (rt.swimUniforms) {
        if (rt.swimUniforms.uSwimPhase) rt.swimUniforms.uSwimPhase.value = rt.phase
        if (rt.swimUniforms.uSwimAmp) rt.swimUniforms.uSwimAmp.value = swimAmp
      } else if (rt.tailPivot) {
        rt.tailPivot.rotation.y = Math.sin(rt.phase * freqScale) * 0.42 * Math.min(1.5, swimAmp)
      }
      if (rt.finUniforms) {
        if (rt.finUniforms.uSwimPhase) rt.finUniforms.uSwimPhase.value = rt.phase
        if (rt.finUniforms.uSwimAmp) rt.finUniforms.uSwimAmp.value = swimAmp
      }

      const flutter = Math.sin(rt.phase * 1.15) * (0.16 + Math.min(0.14, swimAmp * 0.08))
      if (rt.pecAttach && rt.finL && rt.finR) {
        const pa = rt.pecAttach
        const fu = Math.max(0, Math.min(1, pa.uRoot !== undefined ? pa.uRoot : 0.35))
        const fLen = Math.max(0.05, rt.fishLen || 0.50)
        const env = Math.pow(Math.max(0, Math.min(1, (fu - 0.10) / 0.90)), 1.55)
        const wavePh = rt.phase * freqScale - fu * 5.2
        const ampLocal = fLen * 0.16 * swimAmp * env
        const swayZ = Math.sin(wavePh) * ampLocal
        const slopeX = Math.cos(wavePh) * (5.2 / fLen) * ampLocal
        const yawWave = Math.atan(slopeX)
        const zBase = pa.zBase !== undefined ? pa.zBase : 0.05
        const baseYaw = pa.baseYaw !== undefined ? pa.baseYaw : 0.55
        rt.finL.position.z = zBase + swayZ
        rt.finR.position.z = -zBase + swayZ
        rt.finL.rotation.y = baseYaw + yawWave + flutter
        rt.finR.rotation.y = -baseYaw + yawWave - flutter
      } else {
        if (rt.finL) rt.finL.rotation.y = 0.52 + flutter
        if (rt.finR) rt.finR.rotation.y = -0.52 - flutter
      }

      if (rt.pelvicL && rt.pelvicR) {
        if (rt.pelvicAttach) {
          const pv = rt.pelvicAttach
          const fu = Math.max(0, Math.min(1, pv.uRoot !== undefined ? pv.uRoot : 0.44))
          const fLen = Math.max(0.05, rt.fishLen || 0.50)
          const env = Math.pow(Math.max(0, Math.min(1, (fu - 0.10) / 0.90)), 1.55)
          const wavePh = rt.phase * freqScale - fu * 5.2
          const ampLocal = fLen * 0.16 * swimAmp * env
          const swayZ = Math.sin(wavePh) * ampLocal
          const slopeX = Math.cos(wavePh) * (5.2 / fLen) * ampLocal
          const yawWave = Math.atan(slopeX)
          const zBase = pv.zBase !== undefined ? pv.zBase : 0.03
          const baseYaw = pv.baseYaw !== undefined ? pv.baseYaw : 0.32
          rt.pelvicL.position.z = zBase + swayZ
          rt.pelvicR.position.z = -zBase + swayZ
          rt.pelvicL.rotation.y = baseYaw + yawWave + flutter * 0.6
          rt.pelvicR.rotation.y = -baseYaw + yawWave - flutter * 0.6
        } else {
          rt.pelvicL.rotation.y = 0.30 + flutter * 0.6
          rt.pelvicR.rotation.y = -0.30 - flutter * 0.6
        }
      }
    }

    function updateAndRender(renderer, simTime, dt, w, h) {
      if (!w || !h || w <= 0 || h <= 0) return
      const stepDt = Math.min(0.05, Math.max(0.001, dt || 0.016))
      if (hallCam.aspect !== w / h) {
        hallCam.aspect = w / h
        hallCam.updateProjectionMatrix()
      }
      const wrappedTime = (simTime || 0) % 1000
      sharedCaustics.uTime.value = wrappedTime
      oculusSkyMat.uniforms.uTime.value = wrappedTime
      shaftMat.uniforms.uTime.value = wrappedTime
      jellyBackMat.uniforms.uTime.value = wrappedTime
      jFloorMat.uniforms.uTime.value = wrappedTime
      jTopWaterMat.uniforms.uTime.value = wrappedTime
      jGlassMat.uniforms.uTime.value = wrappedTime
      jbMat.uniforms.uTime.value = wrappedTime
      jsMat.uniforms.uTime.value = wrappedTime
      jellyTimeUniform.value = wrappedTime
      for (let jb = 0; jb < jellyInstBatches.length; jb++) {
        const batch = jellyInstBatches[jb]
        const items = batch.items
        const dynArr = batch.dynAttr ? batch.dynAttr.array : null
        const bellEase = 1 - Math.exp(-stepDt * 10.0)
        const lagEase = 1 - Math.exp(-stepDt * 2.4)
        const oriEase = 1 - Math.exp(-stepDt * 3.2)
        const glideDrag = Math.exp(-stepDt * 1.15)
        for (let ji = 0; ji < items.length; ji++) {
          const jr = items[ji]
          let targetBell = 0
          if (jr.mode === 'pulse') {
            jr.pulseT += stepDt * (0.62 * jr.spd)
            if (jr.pulseT < 0.36) {
              const pNorm = jr.pulseT / 0.36
              const snap = Math.sin(pNorm * Math.PI * 0.5)
              targetBell = snap * snap
              jr.surgeVel = Math.min(0.42, jr.surgeVel + stepDt * 0.85 * snap)
            } else if (jr.pulseT < 1.0) {
              const rNorm = (jr.pulseT - 0.36) / 0.64
              targetBell = Math.pow(1 - rNorm, 1.55)
              jr.surgeVel *= Math.exp(-stepDt * 0.65)
            } else {
              jr.pulsesLeft -= 1
              if (jr.pulsesLeft > 0) {
                jr.pulseT = 0
              } else {
                jr.mode = 'glide'
                jr.timer = 2.4 + Math.random() * 3.8
                jr.pulseT = 0
                targetBell = 0
              }
            }
          } else {
            jr.timer -= stepDt
            jr.surgeVel *= glideDrag
            // 滑行休息時柔和微沉，接近缸底或時間到再啟動下一次推進
            jr.curY -= 0.028 * stepDt
            if (jr.timer <= 0 || jr.curY < JWALL_Y_BOT + 0.65) {
              jr.mode = 'pulse'
              jr.pulsesLeft = 1 + Math.floor(Math.random() * 3)
              jr.pulseT = 0
              // 溫柔引導回各自聚落區域，避免長期分散或貼牆
              const dTh = jr.homeTh - jr.curTh
              const dY = jr.homeY - jr.curY
              jr.headingTh = dTh * 0.14 + jr.dir * 0.008 + (Math.random() - 0.5) * 0.014
              jr.headingY = Math.max(0.08, Math.min(0.45, 0.22 + dY * 0.18 + (Math.random() - 0.5) * 0.08))
            }
          }

          // 推進與緩慢洋流漂移（含隨機 50 隻前景 ↔ 背景緩慢深度漫遊）
          jr.curTh += jr.headingTh * (0.28 + jr.surgeVel * 4.2) * stepDt
          jr.curTh += Math.sin(wrappedTime * 0.11 + jr.ph) * 0.0028 * stepDt
          jr.curY += (jr.headingY * jr.surgeVel) * stepDt
          let curScale = jr.scale
          if (jr.depthRover) {
            const rFrac = 0.5 + 0.5 * Math.sin(wrappedTime * jr.roverFreq + jr.roverPhase)
            jr.curR = JWALL_R_FRONT + 0.24 + rFrac * (JWALL_R_BACK - JWALL_R_FRONT - 0.48)
            curScale = jr.scale * (1.16 - rFrac * 0.46)
          } else {
            jr.curR += (jr.homeR - jr.curR) * stepDt * 0.15 + Math.cos(wrappedTime * 0.09 + jr.ph * 1.3) * 0.015 * stepDt
          }

          jr.curTh = Math.max(JWALL_THETA_START + 0.04, Math.min(JWALL_THETA_START + JWALL_THETA_LEN - 0.04, jr.curTh))
          jr.curR = Math.max(JWALL_R_FRONT + 0.24, Math.min(JWALL_R_BACK - 0.24, jr.curR))
          jr.curY = Math.max(JWALL_Y_BOT + 0.45, Math.min(JWALL_Y_TOP - 0.48, jr.curY))

          // 傘蓋與觸腳真實慣性延遲
          jr.bell += (targetBell - jr.bell) * bellEase
          jr.tailLag += (jr.bell - jr.tailLag) * lagEase

          const sTh = Math.sin(jr.curTh), cTh = Math.cos(jr.curTh)
          tmpObj.position.set(sTh * jr.curR, jr.curY, cTh * jr.curR)

          // 推進時微傾朝前進方向，滑行休息時柔和回正
          const leanAmt = jr.mode === 'pulse' ? Math.min(1, 0.45 + jr.surgeVel * 1.8) : 0.22
          const tgtAimX = Math.max(-0.42, Math.min(0.42, -sTh * jr.headingTh * 14.0 * leanAmt))
          const tgtAimZ = Math.max(-0.42, Math.min(0.42, -cTh * jr.headingTh * 14.0 * leanAmt))
          jr.aimX += (tgtAimX - jr.aimX) * oriEase
          jr.aimZ += (tgtAimZ - jr.aimZ) * oriEase
          const yawY = jr.curTh + Math.PI + Math.sin(wrappedTime * 0.12 + jr.ph) * 0.26
          tmpObj.rotation.set(jr.aimX, yawY, jr.aimZ)
          tmpObj.scale.setScalar(curScale)
          tmpObj.updateMatrix()
          batch.im.setMatrixAt(ji, tmpObj.matrix)

          if (dynArr) {
            dynArr[ji * 4] = jr.bell
            dynArr[ji * 4 + 1] = jr.tailLag
            dynArr[ji * 4 + 2] = Math.min(1, jr.surgeVel * 2.2)
            dynArr[ji * 4 + 3] = jr.mode === 'glide' ? 1.0 : 0.0
          }
        }
        batch.im.instanceMatrix.needsUpdate = true
        if (batch.dynAttr) batch.dynAttr.needsUpdate = true
      }

      if (timeSync && typeof timeSync.step === 'function') {
        const tState = timeSync.step(stepDt, isReducedMotion())
        applyTimeLighting(tState)
      }

      // 環缸水流與曝氣強度（驅動海帶、海葵、氣泡次級動態）
      const bLv = typeof opts.getBubblerLv === 'function' ? Math.max(1, opts.getBubblerLv()) : currentBubblerLv
      const flowScale = 0.78 + (bLv - 1) * 0.28
      kelpFlowUniforms.uFlowDir.value.set(Math.cos(wrappedTime * 0.14), Math.sin(wrappedTime * 0.14))
      kelpFlowUniforms.uFlowStrength.value = 0.24 * flowScale
      kelpFlowUniforms.uTurbulence.value = 0.90 + (bLv - 1) * 0.24
      anemoneFlowUniforms.uFlowDir.value.copy(kelpFlowUniforms.uFlowDir.value)
      anemoneFlowUniforms.uFlowStrength.value = 0.20 * flowScale
      anemoneFlowUniforms.uTurbulence.value = 0.96 + (bLv - 1) * 0.26

      // 氣泡上升（浮力加速 + 水深減壓膨脹 + 扁球擺動 + 切向水流漂移）
      const activeBubbles = Math.min(HALL_BUBBLES, 54 + Math.max(0, bLv - 1) * 21)
      const hSpan = Math.max(0.4, TANK_Y_TOP - 0.08 - (TANK_Y_BOT + 0.08))
      for (let i = 0; i < HALL_BUBBLES; i++) {
        const b = bData[i]
        if (i >= activeBubbles) {
          b.surfTimer = 0
          tmpObj.scale.setScalar(0)
          tmpObj.updateMatrix()
          bIM.setMatrixAt(i, tmpObj.matrix)
          continue
        }
        if (b.surfTimer > 0) {
          b.surfTimer += stepDt
          let sx = b.surfX + b.surfVx * stepDt
          let sz = b.surfZ + b.surfVz * stepDt
          const pushedSurf = pushOutOfPoseidonWaterline(sx, sz, 0.05)
          b.surfX = pushedSurf.x
          b.surfZ = pushedSurf.z
          const sp = Math.min(1, b.surfTimer / Math.max(0.06, b.surfDur))
          const bs = b.sz * 1.18
          tmpObj.position.set(b.surfX, TANK_Y_TOP - 0.042, b.surfZ)
          tmpObj.scale.set(bs * (1.18 + sp * 0.24), bs * Math.max(0.16, 0.36 - sp * 0.18), bs * (1.18 + sp * 0.24))
          if (b.surfTimer >= b.surfDur) {
            spawnHallRipple(b.surfX, b.surfZ, 0.58 + b.sz * 0.52)
            if (b.sz > 0.84) spawnHallDroplets(b.surfX, b.surfZ, b.sz > 1.04 ? 2 : 1)
            b.surfTimer = 0
            const jAng = Math.random() * Math.PI * 2
            const jR = Math.random() * b.rSpread
            b.x = b.baseX + Math.cos(jAng) * jR
            b.z = b.baseZ + Math.sin(jAng) * jR
            b.y = b.baseY
            b.ang = Math.atan2(b.z, b.x)
            b.rad = Math.hypot(b.x, b.z)
          }
          tmpObj.updateMatrix()
          bIM.setMatrixAt(i, tmpObj.matrix)
          continue
        }
        const frac = Math.max(0, Math.min(1, (b.y - b.baseY) / hSpan))
        const riseV = (b.v0 + frac * 0.44) * flowScale
        b.y += riseV * stepDt
        const newFrac = Math.max(0, Math.min(1, (b.y - b.baseY) / hSpan))
        const driftAng = b.ang + newFrac * 0.22 * flowScale + Math.sin(wrappedTime * 1.45 + b.wob) * 0.042 + Math.cos(wrappedTime * 2.9 + b.wob * 1.7) * 0.018
        const driftRad = Math.max(getRingInnerR(b.y) + 0.14, Math.min(RING_R_OUT - 0.18, b.rad + Math.cos(wrappedTime * 1.85 + b.wob) * 0.032))
        let wx = Math.cos(driftAng) * driftRad
        let wz = Math.sin(driftAng) * driftRad
        if (b.y > TANK_Y_TOP - 0.42) {
          const blend = Math.min(1, (b.y - (TANK_Y_TOP - 0.42)) / 0.36)
          const pushed = pushOutOfPoseidonWaterline(wx, wz, 0.05)
          wx += (pushed.x - wx) * blend
          wz += (pushed.z - wz) * blend
        }
        if (b.y > TANK_Y_TOP - 0.06) {
          b.surfTimer = 0.001
          b.surfDur = (i % 4 === 0 ? 0.24 : 0.09) + Math.random() * 0.16
          b.surfX = wx
          b.surfZ = wz
          b.surfVx = (Math.random() - 0.5) * 0.16
          b.surfVz = (Math.random() - 0.5) * 0.16
        }
        const expand = 1.0 + newFrac * 0.46
        const oblate = Math.sin(wrappedTime * b.wobFreq + b.wob) * 0.16
        const scXZ = b.sz * expand * (1.0 + oblate)
        const scY = b.sz * expand * (1.0 - oblate * 0.45)
        tmpObj.position.set(wx, Math.min(TANK_Y_TOP - 0.044, b.y), wz)
        tmpObj.scale.set(scXZ, scY, scXZ)
        tmpObj.updateMatrix()
        bIM.setMatrixAt(i, tmpObj.matrix)
      }
      bIM.instanceMatrix.needsUpdate = true

      if (ringWaveSim && typeof ringWaveSim.disturb === 'function') {
        megaColRipTimer += stepDt
        if (megaColRipTimer >= 0.18) {
          megaColRipTimer = 0
          const co = megaColOrigins[megaColRipIdx % megaColOrigins.length]
          megaColRipIdx = (megaColRipIdx + 1) % megaColOrigins.length
          ringWaveSim.disturb(
            co.x + (Math.random() - 0.5) * 0.12,
            co.z + (Math.random() - 0.5) * 0.12,
            0.20,
            0.16,
          )
        }
      }
      if (ringWaveSim && typeof ringWaveSim.step === 'function') {
        ringWaveSim.step(stepDt)
      }
      // 更新環缸水面毛細漣漪環與微水珠
      for (let i = 0; i < HALL_RIPPLES; i++) {
        const r = hallRipples[i]
        if (!r.active) {
          hRipLives[i] = 1
          tmpObj.scale.setScalar(0)
        } else {
          r.life += stepDt / r.dur
          if (r.life >= 1) {
            r.active = false
            hRipLives[i] = 1
            tmpObj.scale.setScalar(0)
          } else {
            hRipLives[i] = r.life
            const expand = (0.45 + (1 - Math.pow(1 - r.life, 2.05)) * 1.65) * r.scale
            tmpObj.position.set(r.x, TANK_Y_TOP - 0.035, r.z)
            tmpObj.scale.set(expand, 1, expand)
          }
        }
        tmpObj.updateMatrix()
        hallRippleIM.setMatrixAt(i, tmpObj.matrix)
      }
      hallRippleIM.instanceMatrix.needsUpdate = true
      if (hRipGeo.attributes && hRipGeo.attributes.aLife) hRipGeo.attributes.aLife.needsUpdate = true

      for (let i = 0; i < HALL_DROPLETS; i++) {
        const d = hallDroplets[i]
        if (!d.active) {
          tmpObj.scale.setScalar(0)
        } else {
          d.vy -= 9.2 * stepDt
          d.x += d.vx * stepDt
          d.y += d.vy * stepDt
          d.z += d.vz * stepDt
          if (d.y <= TANK_Y_TOP - 0.042) {
            d.active = false
            tmpObj.scale.setScalar(0)
          } else {
            tmpObj.position.set(d.x, d.y, d.z)
            tmpObj.scale.setScalar(d.sz)
          }
        }
        tmpObj.updateMatrix()
        hallDropletIM.setMatrixAt(i, tmpObj.matrix)
      }
      hallDropletIM.instanceMatrix.needsUpdate = true

      // 巨硨磲貝緩慢開合呼吸動態（魚隻近距經過時微幅收合反應）
      for (let ci = 0; ci < clamRuntimes.length; ci++) {
        const cr = clamRuntimes[ci]
        let nearFish = 0
        for (let fi = 0; fi < ringFishRuntimes.length; fi++) {
          const rf = ringFishRuntimes[fi]
          const dx = rf.pos.x - cr.x
          const dy = rf.pos.y - (cr.y + 0.18)
          const dz = rf.pos.z - cr.z
          if (dx * dx + dy * dy + dz * dz < 0.28) {
            nearFish = 1
            break
          }
        }
        cr.reflex += (nearFish - cr.reflex) * Math.min(1, stepDt * 3.5)
        const breath = 0.5 + 0.42 * Math.sin(wrappedTime * 0.55 + cr.phase) + 0.08 * Math.sin(wrappedTime * 1.25 + cr.phase)
        const openAmt = Math.max(0.12, Math.min(1.0, cr.baseOpen * (0.64 + 0.36 * breath) * (1.0 - cr.reflex * 0.52)))
        cr.topValve.rotation.x = -(0.20 + openAmt * 0.36)
        cr.botValve.rotation.x = 0.05 + openAmt * 0.05
        cr.mantleMesh.scale.set(0.96 + openAmt * 0.10, 0.68 + openAmt * 0.42, 0.96 + openAmt * 0.08)
        cr.pearlMesh.position.y = 0.075 + openAmt * 0.022
      }

      // 飼料下沉並貼合地形沙床
      for (let i = groupPellets.length - 1; i >= 0; i--) {
        const p = groupPellets[i]
        p.life -= stepDt
        const curX = p.mesh.position.x
        const curZ = p.mesh.position.z
        const curFloor = localRingFloorY(curX, curZ) + 0.05
        if (p.mesh.position.y > curFloor) {
          p.mesh.position.y = Math.max(curFloor, p.mesh.position.y - p.vy * stepDt)
          const pAng = Math.atan2(curZ, curX) + 0.08 * stepDt
          const pRad = Math.hypot(curX, curZ) + Math.sin(wrappedTime * 2.2 + (p.phase || 0)) * 0.04 * stepDt
          p.mesh.position.x = Math.cos(pAng) * pRad
          p.mesh.position.z = Math.sin(pAng) * pRad
        }
        if (p.life <= 0) { poseidonCenterGroup.remove(p.mesh); groupPellets.splice(i, 1) }
      }

      // 群組魚隻 3D 速度向量游動 AI（切線流場 + 分層 + Boids 群游 + 尋食 + 前瞻避障 + 零穿透）
      for (let i = 0; i < ringFishRuntimes.length; i++) {
        const rf = ringFishRuntimes[i]
        const px = rf.pos.x, py = rf.pos.y, pz = rf.pos.z
        const rNow = Math.hypot(px, pz) || 1
        const rx = px / rNow, rz = pz / rNow
        const tx = -rz * rf.orbitDir, tz = rx * rf.orbitDir

        let ax = 0, ay = 0, az = 0
        let foraging = false

        // 1. 尋食 groupPellets（2.8m 內主動轉向搶食，0.26m 內吃掉並觸發氣泡回饋）
        if (groupPellets.length > 0) {
          let bestPelletIdx = -1
          let bestDistSq = 7.84
          for (let pi = 0; pi < groupPellets.length; pi++) {
            const pm = groupPellets[pi].mesh.position
            const dx = pm.x - px, dy = pm.y - py, dz = pm.z - pz
            const dSq = dx * dx + dy * dy + dz * dz
            if (dSq < bestDistSq) {
              bestDistSq = dSq
              bestPelletIdx = pi
            }
          }
          if (bestPelletIdx >= 0) {
            const pm = groupPellets[bestPelletIdx].mesh.position
            const d = Math.sqrt(bestDistSq)
            if (d < 0.26) {
              poseidonCenterGroup.remove(groupPellets[bestPelletIdx].mesh)
              groupPellets.splice(bestPelletIdx, 1)
              const popB = bData[i % bData.length]
              if (popB) {
                popB.x = pm.x
                popB.y = Math.min(TANK_Y_TOP - 0.14, pm.y + 0.04)
                popB.z = pm.z
                popB.ang = Math.atan2(pm.z, pm.x)
                popB.rad = Math.hypot(pm.x, pm.z)
              }
            } else {
              foraging = true
              const inv = 1 / d
              ax += (pm.x - px) * inv * 2.15
              ay += (pm.y - py) * inv * 1.85
              az += (pm.z - pz) * inv * 2.15
            }
          }
        }

        // 2. 切線環流巡航（含停游／衝滑 Burst-and-Glide 呼吸節奏）+ 半徑帶與物種泳層維持
        if (!foraging) {
          const burstWave = Math.sin(wrappedTime * 0.46 + rf.wanderSeed * 2.1)
          const burst = burstWave > 0.38 ? 0.25 + 0.75 * Math.pow((burstWave - 0.38) / 0.62, 1.5) : 0.06
          const cruiseTargetSpd = (0.16 + 0.28 * burst) * rf.baseSpeed
          const wanderRad = rf.preferredRad + Math.sin(wrappedTime * 0.20 + rf.wanderSeed * 1.7) * 0.26
          const targetY = rf.targetLayerY + Math.sin(wrappedTime * 0.36 + rf.wanderSeed) * 0.13 + Math.sin(wrappedTime * 1.05 + rf.wanderSeed) * 0.025
          ax += (tx * cruiseTargetSpd - rf.vel.x) * 1.05 + (wanderRad - rNow) * rx * 0.55
          az += (tz * cruiseTargetSpd - rf.vel.z) * 1.05 + (wanderRad - rNow) * rz * 0.55
          ay += (targetY - py) * 1.05
        }
        // 近水面魚隻真實攪動 2D 淺水波尾跡
        if (ringWaveSim && rf.pos.y > TANK_Y_TOP - 0.38) {
          rf.wakeCd = (rf.wakeCd || 0) - stepDt
          if (rf.wakeCd <= 0) {
            rf.wakeCd = 0.28 + Math.random() * 0.18
            ringWaveSim.disturb(rf.pos.x, rf.pos.z, 0.28, 0.22)
          }
        }

        // 3. Boids 同種群游（分離 + 對齊 + 凝聚）與異種個人安全距
        let sepX = 0, sepY = 0, sepZ = 0
        let aliX = 0, aliY = 0, aliZ = 0, aliCnt = 0
        let cohX = 0, cohY = 0, cohZ = 0, cohCnt = 0
        for (let j = 0; j < ringFishRuntimes.length; j++) {
          if (i === j) continue
          const other = ringFishRuntimes[j]
          const dx = px - other.pos.x
          const dy = py - other.pos.y
          const dz = pz - other.pos.z
          const dSq = dx * dx + dy * dy + dz * dz
          if (dSq < 1e-6 || dSq > 2.72) continue
          const d = Math.sqrt(dSq)
          const minPersonal = rf.fishRadius + other.fishRadius + 0.14
          if (d < minPersonal) {
            const wSep = (minPersonal - d) / minPersonal
            const inv = 1 / d
            sepX += dx * inv * wSep * 2.2
            sepY += dy * inv * wSep * 1.4
            sepZ += dz * inv * wSep * 2.2
          }
          if (rf.schooling && other.speciesId === rf.speciesId) {
            if (d < 1.35) {
              aliX += other.vel.x; aliY += other.vel.y; aliZ += other.vel.z
              aliCnt++
            }
            if (d < 1.65) {
              cohX += other.pos.x; cohY += other.pos.y; cohZ += other.pos.z
              cohCnt++
            }
          }
        }
        ax += sepX; ay += sepY; az += sepZ
        if (aliCnt > 0) {
          ax += (aliX / aliCnt - rf.vel.x) * 0.72
          ay += (aliY / aliCnt - rf.vel.y) * 0.45
          az += (aliZ / aliCnt - rf.vel.z) * 0.72
        }
        if (cohCnt > 0) {
          ax += (cohX / cohCnt - px) * 0.45
          ay += (cohY / cohCnt - py) * 0.28
          az += (cohZ / cohCnt - pz) * 0.45
        }

        // 4. 前瞻避障轉向力（針對 ringObstacles、沙床、水面與內外玻璃）
        const curSpd = Math.hypot(rf.vel.x, rf.vel.y, rf.vel.z) || 0.4
        const lookDist = Math.max(0.42, curSpd * 0.72)
        const dirX = rf.vel.x / curSpd, dirY = rf.vel.y / curSpd, dirZ = rf.vel.z / curSpd
        const lx = px + dirX * lookDist
        const ly = py + dirY * lookDist
        const lz = pz + dirZ * lookDist
        const lookR = Math.hypot(lx, lz) || 1
        const rInSafe = getRingInnerR(ly) + rf.fishRadius + 0.20
        const rOutSafe = RING_R_OUT - rf.fishRadius - 0.30
        if (lookR < rInSafe) {
          const push = (rInSafe - lookR) * 3.8
          ax += (lx / lookR) * push + tx * 0.65
          az += (lz / lookR) * push + tz * 0.65
        } else if (lookR > rOutSafe) {
          const push = (lookR - rOutSafe) * 3.8
          ax -= (lx / lookR) * push - tx * 0.65
          az -= (lz / lookR) * push - tz * 0.65
        }
        const lookFloor = localRingFloorY(lx, lz) + rf.fishRadius + 0.20
        const lookCeil = TANK_Y_TOP - 0.26
        if (ly < lookFloor) ay += (lookFloor - ly) * 4.2
        else if (ly > lookCeil) ay -= (ly - lookCeil) * 4.2

        for (let si = 0; si < poseidonGlbObstacles.length; si++) {
          const sp = poseidonGlbObstacles[si]
          const sdx = lx - sp.x, sdy = ly - sp.y, sdz = lz - sp.z
          const safeR = sp.r + rf.fishRadius + 0.20
          const dSq = sdx * sdx + sdy * sdy + sdz * sdz
          if (dSq < safeR * safeR) {
            const d = Math.sqrt(dSq) || 0.04
            const nx = d > 0.04 ? sdx / d : rx
            const nz = d > 0.04 ? sdz / d : rz
            const strength = ((safeR - d) / safeR) * 3.4
            const tangDot = rf.vel.x * (-nz) + rf.vel.z * nx
            const tangSide = Math.abs(tangDot) > 0.04 ? (tangDot >= 0 ? 1 : -1) : rf.orbitDir
            ax += (nx * 0.72 - nz * 0.68 * tangSide) * strength
            az += (nz * 0.72 + nx * 0.68 * tangSide) * strength
            if (py > sp.y + sp.r * 0.4) ay += strength * 0.32
          }
        }

        for (let oi = 0; oi < ringObstacles.length; oi++) {
          const ob = ringObstacles[oi]
          if (ob.kind === 'poseidon_base' || ob.kind === 'poseidon_legs') continue
          if (ly + rf.fishRadius <= ob.yMin || ly - rf.fishRadius >= ob.yMax + 0.08) continue
          const odx = lx - ob.x, odz = lz - ob.z
          const od = Math.hypot(odx, odz)
          const safeR = ob.r + rf.fishRadius + 0.16
          if (od < safeR) {
            const inv = 1 / Math.max(0.04, od)
            const nx = od > 0.04 ? odx * inv : rx
            const nz = od > 0.04 ? odz * inv : rz
            const strength = ((safeR - od) / safeR) * 3.2
            const tangDot = rf.vel.x * (-nz) + rf.vel.z * nx
            const tangSide = Math.abs(tangDot) > 0.04 ? (tangDot >= 0 ? 1 : -1) : rf.orbitDir
            ax += (nx * 0.72 - nz * 0.68 * tangSide) * strength
            az += (nz * 0.72 + nx * 0.68 * tangSide) * strength
            if (py > ob.yMax - 0.16) ay += strength * 0.45
          }
        }

        // 5. 平滑轉向角速度限制 + 速度夾限 + 位置硬性無穿透解算
        const prevYaw = Math.atan2(-rf.vel.z, rf.vel.x)
        const desiredVx = rf.vel.x + ax * stepDt
        const desiredVy = (rf.vel.y + ay * stepDt) * (1 - Math.min(0.4, stepDt * 0.8))
        const desiredVz = rf.vel.z + az * stepDt
        const desiredYaw = Math.atan2(-desiredVz, desiredVx)
        const maxTurn = (foraging ? 3.8 : 2.1) * stepDt
        const dYaw = Math.max(-maxTurn, Math.min(maxTurn, wrapAngleDelta(desiredYaw - prevYaw)))
        const nextYaw = prevYaw + dYaw
        const horizSpd = Math.hypot(desiredVx, desiredVz)
        rf.vel.x = Math.cos(nextYaw) * horizSpd
        rf.vel.z = -Math.sin(nextYaw) * horizSpd
        rf.vel.y = Math.max(-0.42, Math.min(0.42, desiredVy))

        const minSpd = 0.12 * rf.baseSpeed
        const maxSpd = (foraging ? 1.15 : 0.58) * rf.baseSpeed
        const spd = Math.hypot(rf.vel.x, rf.vel.y, rf.vel.z) || 0.01
        if (spd > maxSpd) rf.vel.multiplyScalar(maxSpd / spd)
        else if (spd < minSpd) rf.vel.multiplyScalar(minSpd / spd)

        rf.pos.addScaledVector(rf.vel, stepDt)
        clampRingFishPos(rf.pos, rf.vel, rf.fishRadius)

        // 6. 姿態（偏航 + 轉向內側傾 banking roll + 垂直俯仰）與速度耦合擺尾／對接魚鰭
        rf.group.position.copy(rf.pos)
        const velYaw = Math.atan2(-rf.vel.z, rf.vel.x)
        const visStep = Math.max(-3.4 * stepDt, Math.min(3.4 * stepDt, wrapAngleDelta(velYaw - rf.yaw)))
        rf.yaw += visStep
        const rawTurnRate = visStep / stepDt
        rf.smoothTurnRate = (rf.smoothTurnRate || 0) + (rawTurnRate - (rf.smoothTurnRate || 0)) * (1 - Math.exp(-stepDt * 6.5))
        const finalSpd = Math.hypot(rf.vel.x, rf.vel.y, rf.vel.z)
        const targetRoll = Math.max(-0.28, Math.min(0.28, -rf.smoothTurnRate * 0.11))
        const targetPitch = Math.max(-0.34, Math.min(0.34, Math.atan2(rf.vel.y, Math.max(0.08, Math.hypot(rf.vel.x, rf.vel.z)))))
        const oriDamp = 1 - Math.exp(-stepDt * 8.5)
        rf.roll += (targetRoll - rf.roll) * oriDamp
        rf.pitch += (targetPitch - rf.pitch) * oriDamp
        rf.group.rotation.set(rf.roll, rf.yaw, rf.pitch)

        rf.phase = (rf.phase + stepDt * (3.6 + finalSpd * 4.4)) % 628.3185
        const swimAmp = Math.min(1.55, 0.44 + finalSpd * 0.65 + Math.abs(rf.smoothTurnRate) * 0.06)
        syncFishFinsAndUniforms(rf, swimAmp)
      }

      // 3 群動態變換隊形小小魚（間歇性積極衝刺 / 悠閒懸停 + 變形陣列 + Boids + S 彎與 C 彎游姿）
      for (let si = 0; si < megaSchools.length; si++) {
        const sc = megaSchools[si]
        const sp = sc.spec
        sc.modeTimer -= stepDt
        if (sc.modeTimer <= 0) {
          if (sc.mode === 'calm') {
            sc.mode = 'active'
            sc.modeTimer = 2.2 + Math.random() * 2.0
            if (Math.random() < 0.28) sc.orbitDir = -sc.orbitDir
            sc.targetRad = sp.rMin + Math.random() * (sp.rMax - sp.rMin)
            sc.targetY = sp.yMin + Math.random() * (sp.yMax - sp.yMin)
          } else {
            sc.mode = 'calm'
            sc.modeTimer = 4.0 + Math.random() * 3.5
            sc.targetRad = Math.max(sp.rMin, Math.min(sp.rMax, sc.rad + (Math.random() - 0.5) * 0.5))
            sc.targetY = Math.max(sp.yMin, Math.min(sp.yMax, sc.y + (Math.random() - 0.5) * 0.22))
          }
        }
        const targetBurst = sc.mode === 'active' ? 1.0 : 0.0
        sc.burstIntensity += (targetBurst - sc.burstIntensity) * (1 - Math.exp(-stepDt * 2.2))

        sc.formTimer -= stepDt
        if (sc.formTimer <= 0) {
          sc.formTimer = 5.0 + Math.random() * 4.0
          if (sc.mode === 'active') {
            sc.formIdx = Math.random() < 0.62 ? 1 : 2
          } else {
            sc.formIdx = Math.random() < 0.55 ? 0 : 3
          }
        }
        const ft = SCHOOL_FORMATIONS[sc.formIdx]
        const fDamp = 1 - Math.exp(-stepDt * 0.85)
        sc.formCur.stretchFwd += (ft.stretchFwd - sc.formCur.stretchFwd) * fDamp
        sc.formCur.stretchSide += (ft.stretchSide - sc.formCur.stretchSide) * fDamp
        sc.formCur.stretchVert += (ft.stretchVert - sc.formCur.stretchVert) * fDamp
        sc.formCur.cohesionW += (ft.cohesionW - sc.formCur.cohesionW) * fDamp
        sc.formCur.alignW += (ft.alignW - sc.formCur.alignW) * fDamp

        const leaderSpd = (0.20 + sc.burstIntensity * 0.92) + Math.sin(wrappedTime * 1.4 + si * 2.3) * (0.06 + sc.burstIntensity * 0.14)
        sc.rad += (sc.targetRad - sc.rad) * (1 - Math.exp(-stepDt * (0.45 + sc.burstIntensity * 0.9)))
        sc.y += (sc.targetY - sc.y) * (1 - Math.exp(-stepDt * (0.55 + sc.burstIntensity * 1.0)))
        sc.ang += (sc.orbitDir * leaderSpd * stepDt) / Math.max(1.2, sc.rad)
        const nextLx = Math.cos(sc.ang) * sc.rad
        const nextLz = Math.sin(sc.ang) * sc.rad
        const nextLy = sc.y + Math.sin(wrappedTime * 0.72 + si * 1.9) * 0.06
        sc.vel.set((nextLx - sc.pos.x) / Math.max(0.008, stepDt), (nextLy - sc.pos.y) / Math.max(0.008, stepDt), (nextLz - sc.pos.z) / Math.max(0.008, stepDt))
        sc.pos.set(nextLx, nextLy, nextLz)

        schoolFwd.copy(sc.vel)
        if (schoolFwd.lengthSq() < 1e-5) schoolFwd.set(-Math.sin(sc.ang) * sc.orbitDir, 0, Math.cos(sc.ang) * sc.orbitDir)
        schoolFwd.normalize()
        schoolRight.crossVectors(schoolFwd, schoolUp)
        if (schoolRight.lengthSq() < 1e-5) schoolRight.set(1, 0, 0)
        else schoolRight.normalize()

        const fishes = sc.fishes
        for (let fi = 0; fi < fishes.length; fi++) {
          const sf = fishes[fi]
          sf.slotTheta += stepDt * sf.slotDrift * (0.65 + sc.burstIntensity * 0.9)
          const sinPhi = Math.sin(sf.slotPhi)
          const offF = Math.cos(sf.slotTheta) * sinPhi * sf.slotR * sc.formCur.stretchFwd
          const offS = Math.sin(sf.slotTheta) * sinPhi * sf.slotR * sc.formCur.stretchSide
          const offV = (Math.cos(sf.slotPhi) + Math.sin(wrappedTime * 0.9 + sf.slotSeed) * 0.25) * sf.slotR * sc.formCur.stretchVert
          schoolTarget.copy(sc.pos)
            .addScaledVector(schoolFwd, offF)
            .addScaledVector(schoolRight, offS)
          schoolTarget.y += offV

          let ax = (schoolTarget.x - sf.pos.x) * (1.55 * sc.formCur.cohesionW)
          let ay = (schoolTarget.y - sf.pos.y) * (1.85 * sc.formCur.cohesionW)
          let az = (schoolTarget.z - sf.pos.z) * (1.55 * sc.formCur.cohesionW)

          let sepX = 0, sepY = 0, sepZ = 0
          let aliX = 0, aliY = 0, aliZ = 0, aliCnt = 0
          for (let j = 0; j < fishes.length; j++) {
            if (j === fi) continue
            const o = fishes[j]
            const dx = sf.pos.x - o.pos.x
            const dy = sf.pos.y - o.pos.y
            const dz = sf.pos.z - o.pos.z
            const dSq = dx * dx + dy * dy + dz * dz
            if (dSq < 1e-6 || dSq > 0.36) continue
            const d = Math.sqrt(dSq)
            if (d < 0.13) {
              const w = (0.13 - d) / 0.13
              const inv = 1 / d
              sepX += dx * inv * w * 2.8
              sepY += dy * inv * w * 2.0
              sepZ += dz * inv * w * 2.8
            }
            if (d < 0.52) {
              aliX += o.vel.x; aliY += o.vel.y; aliZ += o.vel.z
              aliCnt++
            }
          }
          ax += sepX; ay += sepY; az += sepZ
          if (aliCnt > 0) {
            const aw = sc.formCur.alignW * (0.85 + sc.burstIntensity * 0.9)
            ax += (aliX / aliCnt - sf.vel.x) * aw
            ay += (aliY / aliCnt - sf.vel.y) * (aw * 0.6)
            az += (aliZ / aliCnt - sf.vel.z) * aw
          } else {
            ax += (sc.vel.x - sf.vel.x) * 0.9
            az += (sc.vel.z - sf.vel.z) * 0.9
          }

          // 前瞻避障（內外玻璃、底床、水面與造景／波塞頓雕塑平滑繞開）
          const preSpd = Math.hypot(sf.vel.x, sf.vel.y, sf.vel.z) || 0.2
          const lookD = 0.28 + preSpd * 0.35
          const lx = sf.pos.x + (sf.vel.x / preSpd) * lookD
          const ly = sf.pos.y + (sf.vel.y / preSpd) * lookD
          const lz = sf.pos.z + (sf.vel.z / preSpd) * lookD
          const lRad = Math.hypot(lx, lz) || 1
          const rInS = getRingInnerR(ly) + 0.16
          const rOutS = RING_R_OUT - 0.28
          if (lRad < rInS) {
            const push = (rInS - lRad) * 4.2
            ax += (lx / lRad) * push
            az += (lz / lRad) * push
          } else if (lRad > rOutS) {
            const push = (lRad - rOutS) * 4.2
            ax -= (lx / lRad) * push
            az -= (lz / lRad) * push
          }
          const fLim = localRingFloorY(lx, lz) + 0.18
          const cLim = TANK_Y_TOP - 0.24
          if (ly < fLim) ay += (fLim - ly) * 4.5
          else if (ly > cLim) ay -= (ly - cLim) * 4.5
          for (let oi = 0; oi < poseidonGlbObstacles.length; oi++) {
            const ob = poseidonGlbObstacles[oi]
            const dx = lx - ob.x, dy = ly - ob.y, dz = lz - ob.z
            const safeR = ob.r + 0.14
            const dSq = dx * dx + dy * dy + dz * dz
            if (dSq < safeR * safeR) {
              const d = Math.sqrt(dSq) || 0.04
              const w = ((safeR - d) / safeR) * 3.8
              ax += (dx / d) * w
              ay += (dy / d) * w * 0.45
              az += (dz / d) * w
            }
          }
          for (let oi = 0; oi < ringObstacles.length; oi++) {
            const ob = ringObstacles[oi]
            if (ob.kind === 'poseidon_base' || ob.kind === 'poseidon_legs') continue
            if (ly + 0.08 <= ob.yMin || ly - 0.08 >= ob.yMax + 0.08) continue
            const dx = lx - ob.x, dz = lz - ob.z
            const d = Math.hypot(dx, dz)
            const safeR = ob.r + 0.12
            if (d < safeR) {
              const inv = 1 / Math.max(0.04, d)
              const w = ((safeR - d) / safeR) * 3.4
              ax += dx * inv * w
              az += dz * inv * w
              if (sf.pos.y > ob.yMax - 0.14) ay += w * 0.45
            }
          }

          sf.vel.x += ax * stepDt
          sf.vel.y += ay * stepDt
          sf.vel.z += az * stepDt
          const maxSpd = (0.36 + sc.burstIntensity * 1.15) * sf.spdVar
          const minSpd = 0.14 * sf.spdVar
          const curS = Math.hypot(sf.vel.x, sf.vel.y, sf.vel.z) || 0.01
          if (curS > maxSpd) sf.vel.multiplyScalar(maxSpd / curS)
          else if (curS < minSpd) sf.vel.multiplyScalar(minSpd / curS)

          sf.pos.addScaledVector(sf.vel, stepDt)
          clampRingFishPos(sf.pos, sf.vel, 0.06)

          const vYaw = Math.atan2(-sf.vel.z, sf.vel.x)
          const dYaw = Math.max(-4.2 * stepDt, Math.min(4.2 * stepDt, wrapAngleDelta(vYaw - sf.yaw)))
          sf.yaw += dYaw
          const rawTurnRate = dYaw / Math.max(0.008, stepDt)
          sf.smoothTurnRate = (sf.smoothTurnRate || 0) + (rawTurnRate - (sf.smoothTurnRate || 0)) * (1 - Math.exp(-stepDt * 6.5))
          const fSpd = Math.hypot(sf.vel.x, sf.vel.y, sf.vel.z)
          const tRoll = Math.max(-0.38, Math.min(0.38, -sf.smoothTurnRate * 0.15))
          const tPitch = Math.max(-0.40, Math.min(0.40, Math.atan2(sf.vel.y, Math.max(0.08, Math.hypot(sf.vel.x, sf.vel.z)))))
          const sDamp = 1 - Math.exp(-stepDt * 9.5)
          sf.roll += (tRoll - sf.roll) * sDamp
          sf.pitch += (tPitch - sf.pitch) * sDamp
          sf.phase = (sf.phase + stepDt * (5.5 + fSpd * 11.5)) % 628.3185

          if (sc.mesh) {
            schoolTmpObj.position.copy(sf.pos)
            schoolTmpObj.rotation.set(sf.roll, sf.yaw, sf.pitch, 'YZX')
            schoolTmpObj.scale.setScalar(sp.fishLen * sf.scaleVar)
            schoolTmpObj.updateMatrix()
            sc.mesh.setMatrixAt(fi, schoolTmpObj.matrix)
            const sAmp = Math.min(1.85, 0.55 + fSpd * 1.1 + sc.burstIntensity * 0.35)
            const tBend = Math.max(-0.80, Math.min(0.80, sf.smoothTurnRate * 0.20))
            sc.swimArr[fi * 3] = sf.phase
            sc.swimArr[fi * 3 + 1] = sAmp
            sc.swimArr[fi * 3 + 2] = tBend
          }
        }
        if (sc.mesh) {
          sc.mesh.instanceMatrix.needsUpdate = true
          sc.swimAttr.needsUpdate = true
        }
      }

      // 4 隻小小丑魚在各自海葵觸手旁俏皮 8 字悠遊（偶爾探頭衝出再鑽回）
      if (anemoneClownMesh) {
        for (let ci = 0; ci < anemoneClowns.length; ci++) {
          const cf = anemoneClowns[ci]
          const home = anemoneHomes[cf.homeIdx]
          const dart = Math.max(0, Math.sin(wrappedTime * 0.52 + cf.dartSeed))
          cf.orbitT += stepDt * (0.68 + dart * 0.55)
          const rOrbit = home.rad * 0.85 + 0.12 + 0.12 * Math.sin(cf.orbitT * 0.7 + cf.dartSeed) + dart * 0.16
          const tx = home.x + Math.cos(cf.orbitT) * rOrbit
          const tz = home.z + Math.sin(cf.orbitT * 2.0) * rOrbit * 0.65
          const ty = home.topY + 0.08 + 0.12 * Math.sin(cf.orbitT * 1.4 + cf.dartSeed) + dart * 0.14
          const ax = (tx - cf.pos.x) * 3.2
          const ay = (ty - cf.pos.y) * 3.4
          const az = (tz - cf.pos.z) * 3.2
          cf.vel.x += ax * stepDt
          cf.vel.y += ay * stepDt
          cf.vel.z += az * stepDt
          const damping = 1 - Math.min(0.45, stepDt * 2.8)
          cf.vel.multiplyScalar(damping)
          const spd = Math.hypot(cf.vel.x, cf.vel.y, cf.vel.z) || 0.01
          if (spd > 0.55) cf.vel.multiplyScalar(0.55 / spd)
          cf.pos.addScaledVector(cf.vel, stepDt)
          clampRingFishPos(cf.pos, cf.vel, 0.05)

          const vYaw = Math.atan2(-cf.vel.z, cf.vel.x)
          const dYaw = Math.max(-4.0 * stepDt, Math.min(4.0 * stepDt, wrapAngleDelta(vYaw - cf.yaw)))
          cf.yaw += dYaw
          const rawTurnRate = dYaw / Math.max(0.008, stepDt)
          cf.smoothTurnRate = (cf.smoothTurnRate || 0) + (rawTurnRate - (cf.smoothTurnRate || 0)) * (1 - Math.exp(-stepDt * 6.5))
          const fSpd = Math.hypot(cf.vel.x, cf.vel.y, cf.vel.z)
          const tRoll = Math.max(-0.32, Math.min(0.32, -cf.smoothTurnRate * 0.13))
          const tPitch = Math.max(-0.36, Math.min(0.36, Math.atan2(cf.vel.y, Math.max(0.06, Math.hypot(cf.vel.x, cf.vel.z)))))
          const cDamp = 1 - Math.exp(-stepDt * 9.5)
          cf.roll += (tRoll - cf.roll) * cDamp
          cf.pitch += (tPitch - cf.pitch) * cDamp
          cf.phase = (cf.phase + stepDt * (7.2 + fSpd * 10.5)) % 628.3185

          schoolTmpObj.position.copy(cf.pos)
          schoolTmpObj.rotation.set(cf.roll, cf.yaw, cf.pitch, 'YZX')
          schoolTmpObj.scale.setScalar(cf.scale)
          schoolTmpObj.updateMatrix()
          anemoneClownMesh.setMatrixAt(ci, schoolTmpObj.matrix)
          anemoneClownSwimArr[ci * 3] = cf.phase
          anemoneClownSwimArr[ci * 3 + 1] = Math.min(1.6, 0.65 + fSpd * 1.4)
          anemoneClownSwimArr[ci * 3 + 2] = Math.max(-0.70, Math.min(0.70, cf.smoothTurnRate * 0.16))
        }
        anemoneClownMesh.instanceMatrix.needsUpdate = true
        anemoneClownSwimAttr.needsUpdate = true
      }

      // 個人小魚缸內迷你魚群（pg 局部空間避障游動 + 側傾 + 擺尾耦合）
      for (let i = 0; i < miniFishRuntimes.length; i++) {
        const mf = miniFishRuntimes[i]
        const px = mf.pos.x, py = mf.pos.y, pz = mf.pos.z
        const curSpd = Math.hypot(mf.vel.x, mf.vel.y, mf.vel.z) || 0.25
        const dirX = mf.vel.x / curSpd, dirY = mf.vel.y / curSpd, dirZ = mf.vel.z / curSpd
        const lookDist = Math.max(0.22, curSpd * 0.55)
        const lx = px + dirX * lookDist
        const ly = py + dirY * lookDist
        const lz = pz + dirZ * lookDist

        let ax = Math.sin(wrappedTime * 0.75 + mf.wanderSeed) * 0.35
        let ay = (mf.targetY + Math.sin(wrappedTime * 0.9 + mf.wanderSeed * 1.3) * 0.12 - py) * 1.6
        let az = Math.cos(wrappedTime * 0.68 + mf.wanderSeed * 1.5) * 0.28

        if (lx > 0.54) ax -= (lx - 0.54) * 5.2
        else if (lx < -0.54) ax += (-0.54 - lx) * 5.2
        if (lz > 0.26) az -= (lz - 0.26) * 5.8
        else if (lz < -0.26) az += (-0.26 - lz) * 5.8
        const miniFloor = localMiniSubY(lx, lz, mf.miniBotY) + mf.fishRadius + 0.12
        const miniCeil = mf.miniBotY + miniH - 0.20
        if (ly < miniFloor) ay += (miniFloor - ly) * 5.0
        else if (ly > miniCeil) ay -= (ly - miniCeil) * 5.0

        for (let oi = 0; oi < miniLocalObstacles.length; oi++) {
          const ob = miniLocalObstacles[oi]
          if (ly + mf.fishRadius <= ob.yMin || ly - mf.fishRadius >= ob.yMax + 0.05) continue
          const dx = lx - ob.x, dz = lz - ob.z
          const d = Math.hypot(dx, dz)
          const safeR = ob.r + mf.fishRadius + 0.08
          if (d < safeR) {
            const inv = 1 / Math.max(0.03, d)
            const nx = d > 0.03 ? dx * inv : 0
            const nz = d > 0.03 ? dz * inv : 1
            const push = ((safeR - d) / safeR) * 4.2
            ax += (nx - nz * 0.6) * push
            az += (nz + nx * 0.6) * push
            if (py > ob.yMax - 0.08) ay += push * 0.45
          }
        }

        // 同展台迷你魚群柔和間距分離
        for (let j = 0; j < miniFishRuntimes.length; j++) {
          if (i === j) continue
          const other = miniFishRuntimes[j]
          if (other.group.parent !== mf.group.parent) continue
          const dx = px - other.pos.x, dy = py - other.pos.y, dz = pz - other.pos.z
          const dSq = dx * dx + dy * dy + dz * dz
          const minD = mf.fishRadius + other.fishRadius + 0.10
          if (dSq > 1e-6 && dSq < minD * minD) {
            const d = Math.sqrt(dSq)
            const wSep = ((minD - d) / minD) * 2.4
            ax += (dx / d) * wSep
            ay += (dy / d) * wSep * 0.8
            az += (dz / d) * wSep
          }
        }

        const prevYaw = Math.atan2(-mf.vel.z, mf.vel.x)
        const dvx = mf.vel.x + ax * stepDt
        const dvy = (mf.vel.y + ay * stepDt) * (1 - Math.min(0.4, stepDt * 0.8))
        const dvz = mf.vel.z + az * stepDt
        const dYaw = Math.max(-3.8 * stepDt, Math.min(3.8 * stepDt, wrapAngleDelta(Math.atan2(-dvz, dvx) - prevYaw)))
        const nextYaw = prevYaw + dYaw
        const hSpd = Math.hypot(dvx, dvz)
        mf.vel.x = Math.cos(nextYaw) * hSpd
        mf.vel.z = -Math.sin(nextYaw) * hSpd
        mf.vel.y = Math.max(-0.35, Math.min(0.35, dvy))

        const minSpd = 0.20 * mf.baseSpeed
        const maxSpd = 0.56 * mf.baseSpeed
        const spd = Math.hypot(mf.vel.x, mf.vel.y, mf.vel.z) || 0.01
        if (spd > maxSpd) mf.vel.multiplyScalar(maxSpd / spd)
        else if (spd < minSpd) mf.vel.multiplyScalar(minSpd / spd)

        mf.pos.addScaledVector(mf.vel, stepDt)
        clampMiniFishPos(mf.pos, mf.vel, mf.fishRadius, mf.miniBotY)

        mf.group.position.copy(mf.pos)
        const velYaw = Math.atan2(-mf.vel.z, mf.vel.x)
        const visStep = Math.max(-4.5 * stepDt, Math.min(4.5 * stepDt, wrapAngleDelta(velYaw - mf.yaw)))
        mf.yaw += visStep
        const turnRate = visStep / stepDt
        const finalSpd = Math.hypot(mf.vel.x, mf.vel.y, mf.vel.z)
        const targetRoll = Math.max(-0.24, Math.min(0.24, -turnRate * 0.10))
        const targetPitch = Math.max(-0.30, Math.min(0.30, Math.atan2(mf.vel.y, Math.max(0.06, Math.hypot(mf.vel.x, mf.vel.z)))))
        const oriDamp = 1 - Math.exp(-stepDt * 8.5)
        mf.roll += (targetRoll - mf.roll) * oriDamp
        mf.pitch += (targetPitch - mf.pitch) * oriDamp
        mf.group.rotation.set(mf.roll, mf.yaw, mf.pitch)

        mf.phase = (mf.phase + stepDt * (7.2 + finalSpd * 7.5)) % 628.3185
        const swimAmp = Math.min(1.55, 0.62 + finalSpd * 0.95 + Math.abs(turnRate) * 0.07)
        syncFishFinsAndUniforms(mf, swimAmp)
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
        pState.walkPhase += dt * 13
      }
      if (visitorObj.waveTimer > 0) visitorObj.waveTimer = Math.max(0, visitorObj.waveTimer - dt)
      applyMuseumGait(visitorObj, pState.walkPhase, moving, dt, 1.0)
      if (walkRipple.visible) {
        rippleT += dt
        const sc = 1 + rippleT * 2.2
        walkRipple.scale.setScalar(sc)
        walkRipple.material.opacity = Math.max(0, 0.85 - rippleT * 1.4)
        if (rippleT > 0.65) walkRipple.visible = false
      }

      // 攝影機平滑環繞波塞頓中央大廳，或平滑滑軌至水母牆中／近景觀賞
      const damp = Math.min(1, dt * 6.5)
      if (jellyInspectMode) {
        jellyCam.theta += (jellyCam.targetTheta - jellyCam.theta) * damp
        jellyCam.y += (jellyCam.targetY - jellyCam.y) * damp
        jellyCam.dist += (jellyCam.targetDist - jellyCam.dist) * damp
        jellyCam.targetLookYaw *= Math.pow(0.28, dt)
        jellyCam.lookYaw += (jellyCam.targetLookYaw - jellyCam.lookYaw) * damp
        jellyCam.pitch += (jellyCam.targetPitch - jellyCam.pitch) * damp
        const jLookR = JWALL_R_FRONT + 0.55
        const jCamR = Math.max(5.8, JWALL_R_FRONT - jellyCam.dist)
        camPosTgt.set(Math.sin(jellyCam.theta) * jCamR, jellyCam.y, Math.cos(jellyCam.theta) * jCamR)
        const lookTh = jellyCam.theta + jellyCam.lookYaw
        const lookDist = Math.max(1.2, jLookR - jCamR)
        const lookYOff = Math.tan(jellyCam.pitch) * lookDist
        camLookTgt.set(Math.sin(lookTh) * jLookR, Math.max(0.55, Math.min(7.85, jellyCam.y + lookYOff)), Math.cos(lookTh) * jLookR)
      } else {
        camState.yaw += (camState.targetYaw - camState.yaw) * damp
        camState.pitch += (camState.targetPitch - camState.pitch) * damp
        camState.dist += (camState.targetDist - camState.dist) * damp
        const lookY = camState.lookY + (camState.targetLookY - camState.lookY) * damp
        camState.lookY = lookY
        camPosTgt.set(
          Math.sin(camState.yaw) * Math.cos(camState.pitch) * camState.dist,
          Math.sin(camState.pitch) * camState.dist + (ringInspectMode ? 1.55 : 2.35),
          Math.cos(camState.yaw) * Math.cos(camState.pitch) * camState.dist
        )
        camLookTgt.set(0, lookY, 0)
      }
      camPosCur.lerp(camPosTgt, damp)
      camLookCur.lerp(camLookTgt, damp)
      hallCam.position.copy(camPosCur)
      hallCam.lookAt(camLookCur)

      // 第三人稱鏡頭遮蔽平滑透明化：沿鏡頭至目標點的實際視線段淡化前景大理石柱（支援中央大缸與水母牆觀賞）
      const occCamX = hallCam.position.x
      const occCamZ = hallCam.position.z
      const segDx = camLookCur.x - occCamX
      const segDz = camLookCur.z - occCamZ
      const segLen = Math.hypot(segDx, segDz)
      const occCamR = Math.hypot(occCamX, occCamZ)
      const occFx = segLen > 0.01 ? segDx / segLen : (occCamR > 0.01 ? -occCamX / occCamR : 0)
      const occFz = segLen > 0.01 ? segDz / segLen : (occCamR > 0.01 ? -occCamZ / occCamR : -1)
      const occDamp = 1 - Math.exp(-Math.min(0.1, Math.max(0.001, dt || 0.016)) * 12)
      for (let i = 0; i < hallColumns.length; i++) {
        const col = hallColumns[i]
        const dx = col.x - occCamX
        const dz = col.z - occCamZ
        const along = dx * occFx + dz * occFz
        const perp = Math.abs(dx * -occFz + dz * occFx)
        const distCam = Math.hypot(dx, dz)
        let targetAlpha = 1.0
        if (jellyInspectMode && along > 0.35 && along < segLen - 0.35 && perp < 1.45) {
          const tCol = Math.max(0, Math.min(1, (perp - 0.72) / 0.73))
          targetAlpha = Math.min(targetAlpha, 0.12 + 0.88 * tCol * tCol * (3 - 2 * tCol))
        } else if (!jellyInspectMode && occCamR > 3.5 && along > -0.65 && along < Math.min(6.2, occCamR - 2.6)) {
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

      if (poseidonRevealActive) {
        poseidonRevealT = Math.min(1, poseidonRevealT + dt * 1.55)
        const easeOut = 1 - Math.pow(1 - poseidonRevealT, 3)
        poseidonGlbHolder.position.y = -0.24 * (1 - easeOut)
        if (poseidonRevealT >= 1) poseidonRevealActive = false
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
        visitorObj.armR.rotation.z = 0.2 + Math.sin(nowPerf * 0.018) * 0.35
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
        const rMoving = dist > 0.05
        if (rMoving) r.walkPhase += dt * 12
        if (r.av.waveTimer > 0) r.av.waveTimer = Math.max(0, r.av.waveTimer - dt)
        applyMuseumGait(r.av, r.walkPhase, rMoving, dt, 0.95)
        if (r.av.tagEl) {
          tmpProj.set(r.x, 1.62, r.z).project(hallCam)
          if (tmpProj.z <= 1 && tmpProj.z >= -1) {
            r.av.tagEl.style.display = 'block'
            r.av.tagEl.style.transform = 'translate(-50%, -100%) translate(' + ((tmpProj.x * 0.5 + 0.5) * w).toFixed(1) + 'px,' + ((-tmpProj.y * 0.5 + 0.5) * h).toFixed(1) + 'px)'
          } else r.av.tagEl.style.display = 'none'
        }
      }

      // 常駐示範訪客繞行環缸漫步與賞魚氣泡
      const npcCamX = hallCam.position.x
      const npcCamZ = hallCam.position.z
      const npcCamDist = Math.hypot(npcCamX, npcCamZ)
      for (let i = 0; i < hallNpcs.length; i++) {
        const n = hallNpcs[i]
        let nMoving = false
        if (n.pauseTimer > 0) {
          n.pauseTimer -= dt
          const lookRot = Math.atan2(-n.x, -n.z)
          let dRot = lookRot - n.rot
          while (dRot > Math.PI) dRot -= Math.PI * 2
          while (dRot < -Math.PI) dRot += Math.PI * 2
          n.rot += dRot * Math.min(1, dt * 4)
          if (n.pauseTimer <= 0) {
            pickSafeNpcTarget(n)
          }
        } else {
          const curRad = Math.hypot(n.x, n.z) || 6.0
          const rx = n.x / curRad
          const rz = n.z / curRad
          const dAng = wrapAngleDelta(n.targetAng - n.ang)
          const dRad = n.targetRad - curRad
          const arcDist = Math.hypot(dAng * curRad, dRad)
          if (arcDist < 0.30) {
            n.pauseTimer = 3.2 + Math.random() * 3.0
            n.stuckTime = 0
          } else {
            const tangDir = dAng >= 0 ? 1 : -1
            const tx = -rz * tangDir
            const tz = rx * tangDir
            let mvX = tx * Math.min(1.0, Math.abs(dAng) * curRad * 1.8) + rx * Math.max(-0.85, Math.min(0.85, dRad * 1.25))
            let mvZ = tz * Math.min(1.0, Math.abs(dAng) * curRad * 1.8) + rz * Math.max(-0.85, Math.min(0.85, dRad * 1.25))
            // 展台與其他 NPC 柔和斥力繞行
            for (let oi = 0; oi < pedObstacles.length; oi++) {
              const ob = pedObstacles[oi]
              const ox = n.x - ob.x
              const oz = n.z - ob.z
              const od = Math.hypot(ox, oz) || 0.01
              const safeR = ob.r + 0.55
              if (od < safeR) {
                const w = ((safeR - od) / safeR) * 1.9
                mvX += (ox / od) * w
                mvZ += (oz / od) * w
              }
            }
            for (let j = 0; j < hallNpcs.length; j++) {
              const other = hallNpcs[j]
              if (other === n) continue
              const ox = n.x - other.x
              const oz = n.z - other.z
              const od = Math.hypot(ox, oz) || 0.01
              if (od < 0.90) {
                const w = ((0.90 - od) / 0.90) * 1.1
                mvX += (ox / od) * w
                mvZ += (oz / od) * w
              }
            }
            const mvLen = Math.hypot(mvX, mvZ) || 1
            const step = Math.min(arcDist, 1.48 * dt)
            const prevX = n.x
            const prevZ = n.z
            const safe = clampHallPos(n.x + (mvX / mvLen) * step, n.z + (mvZ / mvLen) * step)
            const moved = Math.hypot(safe.x - prevX, safe.z - prevZ)
            n.x = safe.x
            n.z = safe.z
            n.ang = Math.atan2(n.z, n.x)
            if (moved > 0.002) {
              const moveRot = Math.atan2(safe.x - prevX, safe.z - prevZ)
              n.rot += wrapAngleDelta(moveRot - n.rot) * (1 - Math.exp(-dt * 7.0))
              n.walkPhase += dt * 8.2
              nMoving = true
            }
            if (moved < step * 0.35) {
              n.stuckTime = (n.stuckTime || 0) + dt
              if (n.stuckTime > 0.55) {
                n.dir = -n.dir
                n.pauseTimer = 1.0 + Math.random() * 1.2
                n.stuckTime = 0
                nMoving = false
              }
            } else {
              n.stuckTime = Math.max(0, (n.stuckTime || 0) - dt * 2)
            }
          }
        }
        applyMuseumGait(n.av, n.walkPhase, nMoving, dt, 0.78)
        n.bubbleTimer -= dt
        if (n.bubbleTimer <= 0) {
          n.bubbleTimer = 9 + Math.random() * 8
          showAvatarBubble(n.av, HALL_NPC_LINES[Math.floor(Math.random() * HALL_NPC_LINES.length)], 3200)
        }
        if (n.av.waveTimer > 0) {
          n.av.waveTimer = Math.max(0, n.av.waveTimer - dt)
          n.av.armR.rotation.z = -2.1 + Math.sin(nowPerf * 0.018) * 0.4
        } else {
          n.av.armR.rotation.z *= 0.85
        }
        n.av.group.position.set(n.x, 0, n.z)
        n.av.group.rotation.y = n.rot

        const sDx = n.x - npcCamX
        const sDz = n.z - npcCamZ
        const sSq = sDx * sDx + sDz * sDz
        let nT = sSq > 1e-6 ? -(npcCamX * sDx + npcCamZ * sDz) / sSq : 0
        nT = Math.max(0, Math.min(1, nT))
        const nLine = Math.hypot(npcCamX + sDx * nT, npcCamZ + sDz * nT)
        const nOccl = nT > 0.05 && nT < 0.95 && nLine < 3.9 && Math.hypot(sDx, sDz) > npcCamDist
        if (n.av.tagEl) {
          tmpProj.set(n.x, 1.62, n.z).project(hallCam)
          if (!nOccl && tmpProj.z <= 1 && tmpProj.z >= -1) {
            n.av.tagEl.style.display = 'block'
            n.av.tagEl.style.transform = 'translate(-50%, -100%) translate(' + ((tmpProj.x * 0.5 + 0.5) * w).toFixed(1) + 'px,' + ((-tmpProj.y * 0.5 + 0.5) * h).toFixed(1) + 'px)'
          } else n.av.tagEl.style.display = 'none'
        }
        if (n.av.bubbleEl) {
          if (!nOccl && nowPerf < n.av.bubbleUntil) {
            tmpProj.set(n.x, 1.92, n.z).project(hallCam)
            if (tmpProj.z <= 1 && tmpProj.z >= -1) {
              n.av.bubbleEl.style.display = 'block'
              n.av.bubbleEl.style.transform = 'translate(-50%, -100%) translate(' + ((tmpProj.x * 0.5 + 0.5) * w).toFixed(1) + 'px,' + ((-tmpProj.y * 0.5 + 0.5) * h).toFixed(1) + 'px)'
            } else n.av.bubbleEl.style.display = 'none'
          } else n.av.bubbleEl.style.display = 'none'
        }
      }

      if (hallShadowDirty && renderer && renderer.shadowMap) {
        renderer.shadowMap.needsUpdate = true
        hallShadowDirty = false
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

      if (portalLabelEl) {
        const pdx = portalWorldPos.x - camX
        const pdz = portalWorldPos.z - camZ
        const pSegSq = pdx * pdx + pdz * pdz
        let ptClose = pSegSq > 1e-6 ? -(camX * pdx + camZ * pdz) / pSegSq : 0
        ptClose = Math.max(0, Math.min(1, ptClose))
        const pLineDist = Math.hypot(camX + pdx * ptClose, camZ + pdz * ptClose)
        const pOccluded = ptClose > 0.05 && ptClose < 0.95 && pLineDist < R_OCCLUDE && Math.hypot(pdx, pdz) > camDistToCenter
        tmpProj.set(portalWorldPos.x, portalWorldPos.y, portalWorldPos.z).project(hallCam)
        if (pOccluded || tmpProj.z > 1 || tmpProj.z < -1) {
          portalLabelEl.style.display = 'none'
        } else {
          const psx = (tmpProj.x * 0.5 + 0.5) * w
          const psy = (-tmpProj.y * 0.5 + 0.5) * h
          portalLabelEl.style.display = 'flex'
          portalLabelEl.style.transform = 'translate(-50%, -100%) translate(' + psx.toFixed(1) + 'px,' + psy.toFixed(1) + 'px)'
          const nearPortal = Math.hypot(pState.x, pState.z - 12.6) < 2.2
          portalLabelEl.classList.toggle('near', nearPortal)
        }
      }
    }

    function dispose() {
      schoolDisposed = true
      if (schoolKtx2Loader && typeof schoolKtx2Loader.dispose === 'function') {
        try { schoolKtx2Loader.dispose() } catch {}
        schoolKtx2Loader = null
      }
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
        domCanvas.style.cursor = ''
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
      hallNpcs.length = 0
      portalHitMesh = null
      portalLabelEl = null
      if (labelsHost) {
        labelsHost.innerHTML = ''
        if (portalLabelEl) labelsHost.appendChild(portalLabelEl)
      }
      pedHitMeshes.length = 0
      pedLabels.length = 0
      hallShadowDirty = true
      clamRuntimes.length = 0
      ringObstacles.length = 0
      poseidonGlbObstacles.length = 0
      bubbleVentOrigins.length = 0
      miniFishRuntimes.length = 0
      ringFishRuntimes.length = 0
      groupPellets.length = 0
    }

    return {
      poseidonCenterGroup,
      syncGroupFish,
      rebuildMemberPedestals,
      spawnGroupFeed,
      setBubblerLv(lv) {
        if (typeof lv === 'number' && isFinite(lv)) currentBubblerLv = Math.max(1, Math.min(3, lv))
      },
      updateAndRender,
      setLabelsVisible(v) {
        if (labelsHost) labelsHost.style.display = v ? 'block' : 'none'
      },
      resetCamera() {
        setRingInspect(false)
        setJellyInspect(false)
        camState.targetYaw = 0; camState.targetPitch = 0.16; camState.targetDist = 14.2
      },
      toggleRingInspect() { setRingInspect(!ringInspectMode) },
      toggleJellyInspect() { setJellyInspect(!jellyInspectMode) },
      triggerGreeting,
      upsertRemotePlayer,
      applyTimeLighting,
      clearInputs,
      dispose,
    }
  }
`
