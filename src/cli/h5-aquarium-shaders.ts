// 100% 純 Three.js 程序化水族館 HDR 渲染管線、預烘焙 PMREM 環境、耦合 PBR 貼圖與共用 GLSL 著色器
// 由 h5-aquarium-client.ts 與 h5-aquarium-hall.ts 共同載入使用
// 硬性規則：
//   1. 全檔位於 String.raw 內，嚴禁任何未轉義反引號或 dollar-brace 插值（含註解）
//   2. 僅宣告 createAquariumShaders、createAquariumTimeSync、disposeAquariumGroup 三個頂層函式，嚴禁污染全域識別字

export const AQUARIUM_SHADERS_JS = String.raw`
  function createAquariumShaders(THREE, renderer) {
    // ── 1. 區域決定性雜訊與數學輔助（封裝於工廠內，不污染全域）──
    const wrap = (a, n) => ((a % n) + n) % n
    function hash2(x, y, s) {
      const n = Math.sin(x * 127.1 + y * 311.7 + (s || 0) * 74.7) * 43758.5453123
      return n - Math.floor(n)
    }
    function tileNoise(u, v, nx, ny, s) {
      const nX = Math.max(1, nx || 8)
      const nY = Math.max(1, ny || nX)
      const x = u * nX, y = v * nY
      const ix = Math.floor(x), iy = Math.floor(y)
      const fx = x - ix, fy = y - iy
      const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy)
      const h = (i, j) => hash2(wrap(ix + i, nX), wrap(iy + j, nY), s)
      return (h(0, 0) * (1 - ux) + h(1, 0) * ux) * (1 - uy) + (h(0, 1) * (1 - ux) + h(1, 1) * ux) * uy
    }
    function tileFbm(u, v, baseFreq, oct, s) {
      const nOct = Math.max(1, oct || 3)
      let sum = 0, amp = 0.54, freq = Math.max(1, Math.round(baseFreq || 4)), norm = 0
      for (let i = 0; i < nOct; i++) {
        sum += tileNoise(u, v, freq, freq, (s || 0) + i * 17.3) * amp
        norm += amp
        amp *= 0.52
        freq *= 2
      }
      return norm > 0 ? sum / norm : 0
    }
    function tileCells(u, v, n, s) {
      const count = Math.max(1, Math.round(n || 8))
      const x = u * count, y = v * count
      const ix = Math.floor(x), iy = Math.floor(y)
      let a = 9, b = 9
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const cx = wrap(ix + i, count), cy = wrap(iy + j, count)
          const d = Math.hypot(ix + i + hash2(cx, cy, s || 0) - x, iy + j + hash2(cx, cy, (s || 0) + 1) - y)
          if (d < a) { b = a; a = d }
          else if (d < b) b = d
        }
      }
      return Math.min(1, b - a)
    }
    function clamp01(x) {
      return x < 0 ? 0 : x > 1 ? 1 : x
    }
    function smoothstep(e0, e1, x) {
      const t = clamp01((x - e0) / (e1 - e0 || 1))
      return t * t * (3 - 2 * t)
    }

    const caps = renderer && renderer.capabilities ? renderer.capabilities : {}
    const exts = renderer && renderer.extensions ? renderer.extensions : null
    const maxAniso = Math.min(8, typeof caps.getMaxAnisotropy === 'function' ? caps.getMaxAnisotropy() : 4)

    // ── 2. HdrAquariumPipeline（HalfFloat MSAA + 5 階 Bloom + Subpixel AA + Narkowicz ACES）──
    function createHdrPipeline() {
      const canHdr = Boolean(
        caps.isWebGL2 &&
        exts &&
        (exts.has('EXT_color_buffer_half_float') || exts.has('EXT_color_buffer_float'))
      )
      const desiredType = canHdr ? THREE.HalfFloatType : THREE.UnsignedByteType
      const desiredSamples = canHdr ? Math.min(4, caps.maxSamples || 0) : 0

      let frame = null
      let activeType = desiredType
      try {
        frame = new THREE.WebGLRenderTarget(1, 1, {
          type: desiredType,
          depthBuffer: true,
          samples: desiredSamples,
        })
      } catch (e) {
        activeType = THREE.UnsignedByteType
        frame = new THREE.WebGLRenderTarget(1, 1, {
          type: THREE.UnsignedByteType,
          depthBuffer: true,
          samples: 0,
        })
      }

      const pyramid = []
      for (let i = 0; i < 5; i++) {
        pyramid.push(new THREE.WebGLRenderTarget(1, 1, {
          type: activeType,
          depthBuffer: false,
          samples: 0,
          magFilter: THREE.LinearFilter,
          minFilter: THREE.LinearFilter,
        }))
      }

      const clipCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
      const quadGeo = new THREE.PlaneGeometry(2, 2)
      const quadVert = [
        'varying vec2 vUv;',
        'void main() {',
        '  vUv = uv;',
        '  gl_Position = vec4(position.xy, 0.0, 1.0);',
        '}',
      ].join('\n')

      const blurMat = new THREE.ShaderMaterial({
        uniforms: {
          source: { value: null },
          size: { value: new THREE.Vector2(1, 1) },
          cut: { value: 0 },
        },
        depthTest: false,
        depthWrite: false,
        vertexShader: quadVert,
        fragmentShader: [
          'varying vec2 vUv;',
          'uniform sampler2D source;',
          'uniform vec2 size;',
          'uniform float cut;',
          'void main() {',
          '  vec2 d = 0.84 / max(size, vec2(1.0));',
          '  vec3 c = texture2D(source, vUv + d).rgb + texture2D(source, vUv - d).rgb +',
          '           texture2D(source, vUv + vec2(d.x, -d.y)).rgb + texture2D(source, vUv + vec2(-d.x, d.y)).rgb;',
          '  c *= 0.25;',
          '  if (!(dot(c, c) >= 0.0)) c = vec3(0.0);',
          '  c = clamp(c, vec3(0.0), vec3(12.0));',
          '  float power = max(max(c.r, c.g), c.b);',
          '  c *= mix(1.0, smoothstep(0.92, 2.05, power), cut);',
          '  gl_FragColor = vec4(c, 1.0);',
          '}',
        ].join('\n'),
      })
      const blurScene = new THREE.Scene()
      blurScene.add(new THREE.Mesh(quadGeo, blurMat))

      const finalUniforms = {
        frame: { value: frame.texture },
        tight: { value: pyramid[1].texture },
        broad: { value: pyramid[3].texture },
        halo: { value: pyramid[4].texture },
        uSize: { value: new THREE.Vector2(800, 500) },
        uTime: { value: 0 },
        uExposure: { value: 1.06 },
        uWarmth: { value: 0.05 },
        uBloomBoost: { value: 1.0 },
      }
      const finalMat = new THREE.ShaderMaterial({
        uniforms: finalUniforms,
        depthTest: false,
        depthWrite: false,
        vertexShader: quadVert,
        fragmentShader: [
          'varying vec2 vUv;',
          'uniform sampler2D frame, tight, broad, halo;',
          'uniform vec2 uSize;',
          'uniform float uTime, uExposure, uWarmth, uBloomBoost;',
          'float hash(vec2 p) {',
          '  vec3 p3 = fract(p.xyx * 0.1031);',
          '  p3 += dot(p3, p3.yzx + 33.33);',
          '  return fract((p3.x + p3.y) * p3.z);',
          '}',
          'vec3 softTap(sampler2D img, vec2 uv, float r) {',
          '  vec2 d = r / max(uSize, vec2(1.0));',
          '  return (texture2D(img, uv).rgb * 4.0 + texture2D(img, uv + d).rgb + texture2D(img, uv - d).rgb +',
          '    texture2D(img, uv + vec2(-d.x, d.y)).rgb + texture2D(img, uv + vec2(d.x, -d.y)).rgb) * 0.125;',
          '}',
          'float edgeLuma(vec3 c) {',
          '  float y = dot(c, vec3(0.25, 0.61, 0.14));',
          '  return sqrt(y / (y + 0.24));',
          '}',
          'vec3 resolveEdges(vec2 uv) {',
          '  vec2 d = 0.72 / max(uSize, vec2(1.0));',
          '  vec3 c = texture2D(frame, uv).rgb;',
          '  float m = edgeLuma(c);',
          '  float a = edgeLuma(texture2D(frame, uv - d).rgb);',
          '  float b = edgeLuma(texture2D(frame, uv + vec2(d.x, -d.y)).rgb);',
          '  float e = edgeLuma(texture2D(frame, uv + vec2(-d.x, d.y)).rgb);',
          '  float f = edgeLuma(texture2D(frame, uv + d).rgb);',
          '  float low = min(m, min(min(a, b), min(e, f)));',
          '  float high = max(m, max(max(a, b), max(e, f)));',
          '  float width = high - low;',
          '  if (width < max(0.049, 0.146 * high)) return c;',
          '  vec2 edge = vec2((e + f) - (a + b), (a + e) - (b + f));',
          '  float norm = max(abs(edge.x), abs(edge.y)) + 0.013;',
          '  vec2 offset = edge / (norm * max(uSize, vec2(1.0)));',
          '  vec3 mid = 0.5 * (texture2D(frame, uv + 0.535 * offset).rgb + texture2D(frame, uv - 0.535 * offset).rgb);',
          '  vec3 far = 0.5 * mid + 0.25 * (texture2D(frame, uv + 1.57 * offset).rgb + texture2D(frame, uv - 1.57 * offset).rgb);',
          '  float l = edgeLuma(far);',
          '  vec3 filtered = (l < low || l > high) ? mid : far;',
          '  return mix(c, filtered, 0.71 * smoothstep(0.055, 0.24, width));',
          '}',
          'vec3 grade(vec3 c) {',
          '  c = max(vec3(0.0), c);',
          '  vec3 f = (c * (2.51 * c + 0.055)) / (c * (2.43 * c + 0.59) + 0.165);',
          '  return pow(clamp(f, 0.0, 1.0), vec3(0.4545));',
          '}',
          'void main() {',
          '  vec3 col = resolveEdges(vUv);',
          '  if (!(dot(col, col) >= 0.0)) col = vec3(0.0);',
          '  vec3 bloom = softTap(tight, vUv, 3.0) * 0.11 + softTap(broad, vUv, 10.0) * 0.16 + softTap(halo, vUv, 22.0) * 0.19;',
          '  if (!(dot(bloom, bloom) >= 0.0)) bloom = vec3(0.0);',
          '  col += bloom * max(0.0, uBloomBoost);',
          '  col *= uExposure;',
          '  col *= mix(vec3(1.0), vec3(1.0 + uWarmth, 1.0 + uWarmth * 0.35, 1.0 - uWarmth * 0.65), 0.72);',
          '  vec2 v = vUv * 2.0 - 1.0;',
          '  col *= 1.0 - dot(v, v) * 0.09;',
          '  vec3 outC = grade(col);',
          '  outC += (hash(gl_FragCoord.xy + fract(uTime) * 173.0) - 0.5) * 0.009;',
          '  gl_FragColor = vec4(clamp(outC, 0.0, 1.0), 1.0);',
          '}',
        ].join('\n'),
      })
      const finalScene = new THREE.Scene()
      finalScene.add(new THREE.Mesh(quadGeo, finalMat))

      return {
        isHdr: activeType === THREE.HalfFloatType,
        uniforms: finalUniforms,
        setToneParams(exposure, warmth, bloomBoost) {
          if (typeof exposure === 'number' && isFinite(exposure)) finalUniforms.uExposure.value = exposure
          if (typeof warmth === 'number' && isFinite(warmth)) finalUniforms.uWarmth.value = warmth
          if (typeof bloomBoost === 'number' && isFinite(bloomBoost)) finalUniforms.uBloomBoost.value = bloomBoost
        },
        resize(cssW, cssH) {
          const dpr = renderer && typeof renderer.getPixelRatio === 'function' ? renderer.getPixelRatio() : 1
          let rw = Math.max(1, Math.round((cssW || 1) * dpr))
          let rh = Math.max(1, Math.round((cssH || 1) * dpr))
          finalUniforms.uSize.value.set(rw, rh)
          frame.setSize(rw, rh)
          for (let i = 0; i < pyramid.length; i++) {
            rw = Math.max(1, Math.round(rw * 0.5))
            rh = Math.max(1, Math.round(rh * 0.5))
            pyramid[i].setSize(rw, rh)
          }
        },
        render(scene, camera, simTime, gradeOpts) {
          if (!scene || !camera) return
          if (gradeOpts) {
            if (typeof gradeOpts.exposure === 'number' && isFinite(gradeOpts.exposure)) finalUniforms.uExposure.value = gradeOpts.exposure
            if (typeof gradeOpts.warmth === 'number' && isFinite(gradeOpts.warmth)) finalUniforms.uWarmth.value = gradeOpts.warmth
            if (typeof gradeOpts.bloomBoost === 'number' && isFinite(gradeOpts.bloomBoost)) finalUniforms.uBloomBoost.value = gradeOpts.bloomBoost
          }
          renderer.setRenderTarget(frame)
          renderer.render(scene, camera)
          let from = frame
          for (let i = 0; i < pyramid.length; i++) {
            const dest = pyramid[i]
            blurMat.uniforms.size.value.set(from.width, from.height)
            blurMat.uniforms.cut.value = from === frame ? 1.0 : 0.0
            blurMat.uniforms.source.value = from.texture
            renderer.setRenderTarget(dest)
            renderer.render(blurScene, clipCam)
            from = dest
          }
          finalUniforms.uTime.value = (simTime || 0) % 1000
          renderer.setRenderTarget(null)
          renderer.render(finalScene, clipCam)
        },
        dispose() {
          frame.dispose()
          for (let i = 0; i < pyramid.length; i++) pyramid[i].dispose()
          quadGeo.dispose()
          blurMat.dispose()
          finalMat.dispose()
        },
      }
    }
    const hdrPipeline = createHdrPipeline()

    // ── 3. PMREM 預烘焙環境貼圖（hall/tank × day/dusk/night 共 6 張，零執行期重烘卡頓）──
    const envRenderTargets = []
    function bakeEnvMap(buildFn, stage) {
      const envScene = new THREE.Scene()
      const tempGeos = []
      const tempMats = []
      function addBoxOrMesh(geo, hex, hdrMul, pos, rot, side) {
        tempGeos.push(geo)
        const c = new THREE.Color(hex).multiplyScalar(hdrMul)
        const mat = new THREE.MeshBasicMaterial({ color: c, side: side || THREE.FrontSide })
        tempMats.push(mat)
        const m = new THREE.Mesh(geo, mat)
        if (pos) m.position.set(pos[0], pos[1], pos[2])
        if (rot) m.rotation.set(rot[0], rot[1], rot[2])
        envScene.add(m)
        return m
      }
      buildFn(envScene, stage, addBoxOrMesh)
      const pmremGen = new THREE.PMREMGenerator(renderer)
      const rt = pmremGen.fromScene(envScene, 0.04)
      pmremGen.dispose()
      for (let i = 0; i < tempGeos.length; i++) tempGeos[i].dispose()
      for (let i = 0; i < tempMats.length; i++) tempMats[i].dispose()
      rt.texture.userData.shared = true
      envRenderTargets.push(rt)
      return rt.texture
    }

    function buildHallEnvScene(envScene, stage, addMesh) {
      // 透明玻璃採光穹頂 IBL 環境：依日／黃昏／夜真實天空色溫耦合
      const skyHex = stage === 'night' ? '#0c1733' : stage === 'dusk' ? '#4b3b6e' : '#5a9ae6'
      const skyMul = stage === 'night' ? 0.62 : stage === 'dusk' ? 0.92 : 1.25
      addMesh(new THREE.SphereGeometry(20, 32, 16), skyHex, skyMul, [0, 0, 0], null, THREE.BackSide)

      // 天空地平線散射光帶（日：清透天光／黃昏：金橘晚霞／夜：星夜藍霧）
      const hzHex = stage === 'night' ? '#1b315e' : stage === 'dusk' ? '#ff9248' : '#d8ecff'
      const hzMul = stage === 'night' ? 0.75 : stage === 'dusk' ? 2.15 : 1.35
      addMesh(new THREE.CylinderGeometry(18.5, 18.5, 5.5, 32, 1, true), hzHex, hzMul, [0, 4.2, 0], null, THREE.BackSide)

      // 暗部地平線腰帶：讓鍍金青銅與超白玻璃切角出現清晰明暗對比切線
      const beltHex = stage === 'night' ? '#040712' : stage === 'dusk' ? '#180d10' : '#1b140d'
      addMesh(new THREE.CylinderGeometry(16, 16, 3.8, 32, 1, true), beltHex, 0.34, [0, -0.2, 0], null, THREE.BackSide)

      // 頂部 HDR 天窗亮面
      const ocHex = stage === 'night' ? '#6da4ff' : stage === 'dusk' ? '#ffb56b' : '#fff7e2'
      const ocMul = stage === 'night' ? 1.20 : stage === 'dusk' ? 2.15 : 2.75
      addMesh(new THREE.CircleGeometry(7.6, 32), ocHex, ocMul, [0, 14.5, 0], [Math.PI * 0.5, 0, 0], THREE.DoubleSide)

      // 8 道鍍金穹頂拱肋反射弧，讓拋光地坪與曲面玻璃映出清晰的宮殿結構反光
      const ribHex = stage === 'night' ? '#d4a259' : stage === 'dusk' ? '#ffc178' : '#ffd98a'
      const ribMul = stage === 'night' ? 0.85 : stage === 'dusk' ? 1.25 : 1.45
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2
        addMesh(new THREE.TorusGeometry(13.8, 0.22, 6, 32, Math.PI), ribHex, ribMul, [0, 0.2, 0], [0, a, 0], THREE.DoubleSide)
      }

      // 12 盞周圍暖金宮殿廊柱壁燭與吊燈 HDR 反光燈帶
      const stripHex = stage === 'night' ? '#ffbc54' : stage === 'dusk' ? '#ffab58' : '#ffe3ad'
      const stripMul = stage === 'night' ? 2.25 : stage === 'dusk' ? 1.75 : 1.15
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2
        const r = 13.6
        addMesh(
          new THREE.PlaneGeometry(2.6, 1.8),
          stripHex,
          stripMul,
          [Math.cos(a) * r, 4.6, Math.sin(a) * r],
          [0, -a - Math.PI * 0.5, 0],
          THREE.DoubleSide
        )
      }

      // 暖象牙大理石地面漫反射盤
      const flHex = stage === 'night' ? '#242b3d' : stage === 'dusk' ? '#7a5740' : '#d6c3a4'
      const flMul = stage === 'night' ? 0.36 : stage === 'dusk' ? 0.60 : 0.86
      addMesh(new THREE.CircleGeometry(16, 24), flHex, flMul, [0, -6.0, 0], [-Math.PI * 0.5, 0, 0], THREE.DoubleSide)
    }

    function buildTankEnvScene(envScene, stage, addMesh) {
      const boxHex = stage === 'night' ? '#070d1e' : stage === 'dusk' ? '#26141d' : '#122836'
      addMesh(new THREE.SphereGeometry(18, 24, 16), boxHex, 0.85, [0, 0, 0], null, THREE.BackSide)

      // 暗部地平線腰帶
      const beltHex = stage === 'night' ? '#03060d' : stage === 'dusk' ? '#11090e' : '#08141c'
      addMesh(new THREE.CylinderGeometry(14, 14, 3.8, 24, 1, true), beltHex, 0.40, [0, -0.3, 0], null, THREE.BackSide)

      // 頂部 ADA RGB LED 燈帶高亮度發光條（玻璃切角與水面高光主反射源）
      const ledHex = stage === 'night' ? '#64adff' : stage === 'dusk' ? '#ffd39c' : '#eefaff'
      const ledMul = stage === 'night' ? 1.55 : stage === 'dusk' ? 2.15 : 2.60
      addMesh(new THREE.PlaneGeometry(11.5, 2.2), ledHex, ledMul, [0, 10.6, 0], [Math.PI * 0.5, 0, 0], THREE.DoubleSide)

      // 側逆光柔和展間壁面反射條
      const sideHex = stage === 'night' ? '#2b5ca8' : stage === 'dusk' ? '#db7c54' : '#58b4d1'
      const sideMul = stage === 'night' ? 0.72 : stage === 'dusk' ? 0.95 : 0.88
      addMesh(new THREE.PlaneGeometry(5.4, 3.2), sideHex, sideMul, [-11.5, 3.2, -3.0], [0, Math.PI * 0.42, 0], THREE.DoubleSide)
      addMesh(new THREE.PlaneGeometry(5.4, 3.2), sideHex, sideMul * 0.85, [11.5, 3.2, -3.0], [0, -Math.PI * 0.42, 0], THREE.DoubleSide)

      // 底部溪砂暖反光盤
      const gndHex = stage === 'night' ? '#1d2738' : stage === 'dusk' ? '#5c4234' : '#a89678'
      const gndMul = stage === 'night' ? 0.30 : stage === 'dusk' ? 0.50 : 0.70
      addMesh(new THREE.CircleGeometry(13, 24), gndHex, gndMul, [0, -6.0, 0], [-Math.PI * 0.5, 0, 0], THREE.DoubleSide)
    }

    const envs = {
      hall: {
        day: bakeEnvMap(buildHallEnvScene, 'day'),
        dusk: bakeEnvMap(buildHallEnvScene, 'dusk'),
        night: bakeEnvMap(buildHallEnvScene, 'night'),
      },
      tank: {
        day: bakeEnvMap(buildTankEnvScene, 'day'),
        dusk: bakeEnvMap(buildTankEnvScene, 'dusk'),
        night: bakeEnvMap(buildTankEnvScene, 'night'),
      },
    }

    // ── 4. 高解析程序化 PBR 貼圖工廠（像素對齊 albedo / roughness / normal）──
    function configureSharedTex(tex, srgb, repX, repY) {
      tex.wrapS = THREE.RepeatWrapping
      tex.wrapT = THREE.RepeatWrapping
      if (repX || repY) tex.repeat.set(repX || 1, repY || 1)
      tex.magFilter = THREE.LinearFilter
      tex.minFilter = THREE.LinearMipmapLinearFilter
      tex.generateMipmaps = true
      tex.anisotropy = maxAniso
      tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
      tex.userData.shared = true
      tex.needsUpdate = true
      return tex
    }

    function makeMaterialMaps(THREE_REF, opts) {
      const size = opts.size || 256
      const tile = opts.tile || 0.5
      const depth = opts.depth || 0.002
      const fn = opts.fn
      const count = size * size
      const hBuf = new Float32Array(count)
      const col = new Uint8Array(count * 4)
      const rgh = new Uint8Array(count * 4)
      const nrm = new Uint8Array(count * 4)

      for (let y = 0; y < size; y++) {
        const v = y / size
        for (let x = 0; x < size; x++) {
          const i = y * size + x
          const o = i * 4
          const p = fn(x / size, v)
          hBuf[i] = p.h
          if (p.rgb) {
            col[o] = Math.round(255 * Math.pow(clamp01(p.rgb[0]), 1 / 2.2))
            col[o + 1] = Math.round(255 * Math.pow(clamp01(p.rgb[1]), 1 / 2.2))
            col[o + 2] = Math.round(255 * Math.pow(clamp01(p.rgb[2]), 1 / 2.2))
          } else {
            const g = Math.round(255 * Math.pow(clamp01(p.c !== undefined ? p.c : 0.8), 1 / 2.2))
            col[o] = col[o + 1] = col[o + 2] = g
          }
          col[o + 3] = 255
          const rv = Math.round(255 * Math.min(1, Math.max(0.03, p.r !== undefined ? p.r : 0.5)))
          rgh[o] = rgh[o + 1] = rgh[o + 2] = rv
          rgh[o + 3] = 255
        }
      }

      const k = (depth * size) / (2 * tile)
      for (let y = 0; y < size; y++) {
        const ym = wrap(y - 1, size) * size
        const yp = wrap(y + 1, size) * size
        const y0 = y * size
        for (let x = 0; x < size; x++) {
          const xm = wrap(x - 1, size)
          const xp = wrap(x + 1, size)
          const sx = (hBuf[y0 + xm] - hBuf[y0 + xp]) * k
          const sy = (hBuf[ym + x] - hBuf[yp + x]) * k
          const l = Math.hypot(sx, sy, 1)
          const o = (y0 + x) * 4
          nrm[o] = Math.round(127.5 + (127.5 * sx) / l)
          nrm[o + 1] = Math.round(127.5 + (127.5 * sy) / l)
          nrm[o + 2] = Math.round(127.5 + 127.5 / l)
          nrm[o + 3] = 255
        }
      }

      const mkTex = (data, srgb) => configureSharedTex(new THREE_REF.DataTexture(data, size, size), srgb)
      return {
        map: mkTex(col, true),
        roughnessMap: mkTex(rgh, false),
        normalMap: mkTex(nrm, false),
      }
    }

    function makeCoupledPbrMaps(THREE_REF, size, drawFn, repX, repY, anisotropy) {
      const mk = (srgb) => {
        const c = document.createElement('canvas')
        c.width = c.height = size
        const tex = new THREE_REF.CanvasTexture(c)
        configureSharedTex(tex, srgb, repX || 1, repY || 1)
        if (anisotropy) tex.anisotropy = anisotropy
        return { c, ctx: c.getContext('2d'), tex }
      }
      const alb = mk(true), rgh = mk(false), bmp = mk(false)
      drawFn(alb.ctx, rgh.ctx, bmp.ctx)
      alb.tex.needsUpdate = true
      rgh.tex.needsUpdate = true
      bmp.tex.needsUpdate = true

      // 從 bump 畫布同步導出高對比凹槽法線貼圖
      const bmpData = bmp.ctx.getImageData(0, 0, size, size).data
      const nrmData = new Uint8Array(size * size * 4)
      const slopeK = 2.6
      for (let y = 0; y < size; y++) {
        const ym = wrap(y - 1, size) * size
        const yp = wrap(y + 1, size) * size
        const y0 = y * size
        for (let x = 0; x < size; x++) {
          const xm = wrap(x - 1, size)
          const xp = wrap(x + 1, size)
          const hL = bmpData[(y0 + xm) * 4] / 255
          const hR = bmpData[(y0 + xp) * 4] / 255
          const hU = bmpData[(ym + x) * 4] / 255
          const hD = bmpData[(yp + x) * 4] / 255
          const sx = (hL - hR) * slopeK
          const sy = (hU - hD) * slopeK
          const l = Math.hypot(sx, sy, 1)
          const o = (y0 + x) * 4
          nrmData[o] = Math.round(127.5 + (127.5 * sx) / l)
          nrmData[o + 1] = Math.round(127.5 + (127.5 * sy) / l)
          nrmData[o + 2] = Math.round(127.5 + 127.5 / l)
          nrmData[o + 3] = 255
        }
      }
      const normalMap = configureSharedTex(new THREE_REF.DataTexture(nrmData, size, size), false, repX || 1, repY || 1)
      if (anisotropy) normalMap.anisotropy = anisotropy
      return { map: alb.tex, roughnessMap: rgh.tex, bumpMap: bmp.tex, normalMap }
    }

    function makeDetailNoiseTex() {
      const size = 256
      const data = new Uint8Array(size * size * 4)
      for (let y = 0; y < size; y++) {
        const v = y / size
        for (let x = 0; x < size; x++) {
          const u = x / size
          const r = tileFbm(u, v, 6, 3, 1)
          const g = tileFbm(u, v, 14, 3, 7)
          const b = tileNoise(u, v, 48, 48, 13) * 0.65 + tileNoise(u, v, 96, 96, 21) * 0.35
          const a = tileCells(u, v, 18, 29)
          const o = (y * size + x) * 4
          data[o] = Math.round(clamp01(r) * 255)
          data[o + 1] = Math.round(clamp01(g) * 255)
          data[o + 2] = Math.round(clamp01(b) * 255)
          data[o + 3] = Math.round(clamp01(a) * 255)
        }
      }
      return configureSharedTex(new THREE.DataTexture(data, size, size), false)
    }

    // 9 套共享高解析程序化 PBR 貼圖組
    const carrara = makeMaterialMaps(THREE, {
      size: 512,
      tile: 1.4,
      depth: 0.0024,
      fn: (u, v) => {
        const wx = tileFbm(u, v, 3, 4, 11)
        const wy = tileFbm(u, v, 3, 4, 23)
        const p = (u + v * 0.62) * 3.8 + wx * 2.25 + wy * 1.45
        const vRaw = Math.abs(Math.sin(p * Math.PI))
        const primaryVein = Math.pow(Math.max(0, 1.0 - vRaw * 4.2), 2.35)
        const subRaw = Math.abs(Math.sin((u * 2.4 - v * 1.6 + wy * 2.0) * Math.PI * 3.0))
        const goldRaw = Math.abs(Math.sin((u * 1.7 + v * 2.3 - wx * 1.7) * Math.PI * 2.0))
        const secVein = Math.pow(Math.max(0, 1.0 - subRaw * 5.8), 2.6) * 0.58
        const goldVein = Math.pow(Math.max(0, 1.0 - goldRaw * 11.5), 3.0) * 0.42
        const vein = Math.min(1, primaryVein + secVein)
        const cloud = tileFbm(u, v, 6, 3, 37)
        const grain = tileNoise(u, v, 96, 96, 43)
        const r = 0.89 - vein * 0.30 + goldVein * 0.08 + (cloud - 0.5) * 0.07 + (grain - 0.5) * 0.025
        const g = 0.86 - vein * 0.31 - goldVein * 0.01 + (cloud - 0.5) * 0.06 + (grain - 0.5) * 0.022
        const b = 0.81 - vein * 0.28 - goldVein * 0.14 + (cloud - 0.5) * 0.05 + (grain - 0.5) * 0.020
        return {
          h: 0.70 - vein * 0.28 - goldVein * 0.10 + (cloud - 0.5) * 0.07 + (grain - 0.5) * 0.03,
          rgb: [r, g, b],
          r: 0.25 + vein * 0.08 - goldVein * 0.06 + (cloud - 0.5) * 0.07,
        }
      },
    })

    const neroPortoro = makeMaterialMaps(THREE, {
      size: 512,
      tile: 1.2,
      depth: 0.0028,
      fn: (u, v) => {
        const wx = tileFbm(u, v, 3, 4, 41)
        const wy = tileFbm(u, v, 4, 4, 53)
        const streak = Math.abs(Math.sin((u * 3.0 + v * 1.65 + wx * 2.55) * Math.PI))
        const goldVein = Math.pow(Math.max(0, 1.0 - streak * 8.2), 2.9)
        const fine = Math.pow(Math.max(0, 1.0 - Math.abs(Math.sin((u * 2.1 - v * 2.6 + wy * 2.35) * Math.PI * 2.0)) * 10.5), 3.2) * 0.72
        const calcite = Math.pow(Math.max(0, 1.0 - Math.abs(Math.sin((u * 1.5 - v * 3.1 + wx * 1.9) * Math.PI * 2.0)) * 14.0), 3.4) * 0.45
        const vein = Math.min(1, goldVein + fine)
        const micro = tileNoise(u, v, 64, 64, 61)
        const cloud = tileFbm(u, v, 6, 2, 67)
        const r = 0.065 + (cloud - 0.5) * 0.025 + vein * 0.76 + calcite * 0.62 + (micro - 0.5) * 0.015
        const g = 0.060 + (cloud - 0.5) * 0.020 + vein * 0.54 + calcite * 0.60 + (micro - 0.5) * 0.015
        const b = 0.058 + (cloud - 0.5) * 0.018 + vein * 0.16 + calcite * 0.56 + (micro - 0.5) * 0.012
        return {
          h: 0.64 - vein * 0.25 - calcite * 0.12 + (micro - 0.5) * 0.05,
          rgb: [r, g, b],
          r: 0.18 + vein * 0.12 + calcite * 0.08 + (micro - 0.5) * 0.05,
        }
      },
    })

    const baroqueFloor = makeCoupledPbrMaps(
      THREE,
      512,
      (ctxA, ctxR, ctxB) => {
        const cx = 256, cy = 256
        const setRgh = (val) => {
          const v = Math.round(clamp01(val) * 255)
          return 'rgb(' + v + ',' + v + ',' + v + ')'
        }
        const setBmp = (val) => {
          const v = Math.round(clamp01(val) * 255)
          return 'rgb(' + v + ',' + v + ',' + v + ')'
        }

        // 底盤基底（暖象牙石）
        ctxA.fillStyle = '#e7dac4'
        ctxA.fillRect(0, 0, 512, 512)
        ctxR.fillStyle = setRgh(0.26)
        ctxR.fillRect(0, 0, 512, 512)
        ctxB.fillStyle = setBmp(0.78)
        ctxB.fillRect(0, 0, 512, 512)

        // 16 瓣巴洛克放射星芒扇片
        const rays = 16
        for (let i = 0; i < rays; i++) {
          const a0 = (i / rays) * Math.PI * 2
          const a1 = ((i + 1) / rays) * Math.PI * 2
          const isEven = i % 2 === 0
          ctxA.beginPath()
          ctxA.moveTo(cx, cy)
          ctxA.arc(cx, cy, 254, a0, a1)
          ctxA.closePath()
          ctxA.fillStyle = isEven ? '#efe2ce' : '#c9ae85'
          ctxA.fill()

          ctxR.beginPath()
          ctxR.moveTo(cx, cy)
          ctxR.arc(cx, cy, 254, a0, a1)
          ctxR.closePath()
          ctxR.fillStyle = setRgh(isEven ? 0.23 : 0.30)
          ctxR.fill()
        }

        // 同心石材與嵌金邊帶
        const bands = [
          { r: 246, w: 12, col: '#2d231a', rgh: 0.30, bmp: 0.72 },
          { r: 237, w: 5, col: '#cfa346', rgh: 0.20, bmp: 0.86 },
          { r: 196, w: 14, col: '#5a4533', rgh: 0.28, bmp: 0.74 },
          { r: 187, w: 5, col: '#d4a94d', rgh: 0.20, bmp: 0.88 },
          { r: 142, w: 8, col: '#eadcc6', rgh: 0.24, bmp: 0.80 },
          { r: 108, w: 14, col: '#3e2f22', rgh: 0.29, bmp: 0.72 },
          { r: 99, w: 5, col: '#d6ab52', rgh: 0.20, bmp: 0.88 },
          { r: 58, w: 7, col: '#c79b42', rgh: 0.20, bmp: 0.86 },
        ]
        for (let i = 0; i < bands.length; i++) {
          const bd = bands[i]
          ctxA.beginPath(); ctxA.arc(cx, cy, bd.r, 0, Math.PI * 2)
          ctxA.strokeStyle = bd.col; ctxA.lineWidth = bd.w; ctxA.stroke()
          ctxR.beginPath(); ctxR.arc(cx, cy, bd.r, 0, Math.PI * 2)
          ctxR.strokeStyle = setRgh(bd.rgh); ctxR.lineWidth = bd.w; ctxR.stroke()
          ctxB.beginPath(); ctxB.arc(cx, cy, bd.r, 0, Math.PI * 2)
          ctxB.strokeStyle = setBmp(bd.bmp); ctxB.lineWidth = bd.w; ctxB.stroke()
        }

        // 石板放射接縫與環形灰縫凹槽（粗糙度 0.70、高度凹陷）
        ctxA.strokeStyle = 'rgba(54,42,30,0.62)'
        ctxA.lineWidth = 2.0
        ctxR.strokeStyle = setRgh(0.70)
        ctxR.lineWidth = 2.5
        ctxB.strokeStyle = setBmp(0.14)
        ctxB.lineWidth = 2.5
        for (let i = 0; i < rays; i++) {
          const a = (i / rays) * Math.PI * 2
          const x2 = cx + Math.cos(a) * 255
          const y2 = cy + Math.sin(a) * 255
          ctxA.beginPath(); ctxA.moveTo(cx + Math.cos(a) * 58, cy + Math.sin(a) * 58); ctxA.lineTo(x2, y2); ctxA.stroke()
          ctxR.beginPath(); ctxR.moveTo(cx + Math.cos(a) * 58, cy + Math.sin(a) * 58); ctxR.lineTo(x2, y2); ctxR.stroke()
          ctxB.beginPath(); ctxB.moveTo(cx + Math.cos(a) * 58, cy + Math.sin(a) * 58); ctxB.lineTo(x2, y2); ctxB.stroke()
        }
        const seamRadii = [164, 218]
        for (let i = 0; i < seamRadii.length; i++) {
          ctxA.beginPath(); ctxA.arc(cx, cy, seamRadii[i], 0, Math.PI * 2); ctxA.stroke()
          ctxR.beginPath(); ctxR.arc(cx, cy, seamRadii[i], 0, Math.PI * 2); ctxR.stroke()
          ctxB.beginPath(); ctxB.arc(cx, cy, seamRadii[i], 0, Math.PI * 2); ctxB.stroke()
        }

        // 微細石脈與拋光斑紋
        for (let i = 0; i < 90; i++) {
          const rx = hash2(i, 1.3, 9) * 512
          const ry = hash2(i, 7.1, 12) * 512
          const rr = 6 + hash2(i, 3.7, 5) * 18
          ctxA.fillStyle = i % 2 === 0 ? 'rgba(255,250,240,0.08)' : 'rgba(130,104,76,0.08)'
          ctxA.beginPath(); ctxA.arc(rx, ry, rr, 0, Math.PI * 2); ctxA.fill()
          ctxR.fillStyle = i % 2 === 0 ? 'rgba(56,56,56,0.10)' : 'rgba(84,84,84,0.10)'
          ctxR.beginPath(); ctxR.arc(rx, ry, rr, 0, Math.PI * 2); ctxR.fill()
        }
      },
      1,
      1,
      maxAniso
    )

    const ormoluGold = makeMaterialMaps(THREE, {
      size: 256,
      tile: 0.14,
      depth: 0.00024,
      fn: (u, v) => {
        const brush = tileNoise(u, v, 3, 128, 71) * 0.6 + tileNoise(u, v, 8, 64, 73) * 0.4
        const patina = tileFbm(u, v, 6, 3, 79)
        const crevice = clamp01(Math.max(0, 0.50 - patina) * 2.1)
        return {
          h: 0.58 + brush * 0.32 - crevice * 0.46,
          rgb: [
            0.98 * (1 - crevice) + 0.38 * crevice + (brush - 0.5) * 0.06,
            0.81 * (1 - crevice) + 0.25 * crevice + (brush - 0.5) * 0.05,
            0.42 * (1 - crevice) + 0.11 * crevice + (brush - 0.5) * 0.04,
          ],
          r: 0.13 * (1 - crevice) + 0.46 * crevice + (brush - 0.5) * 0.08,
        }
      },
    })

    const driftwood = makeMaterialMaps(THREE, {
      size: 256,
      tile: 0.36,
      depth: 0.0032,
      fn: (u, v) => {
        const warp = tileFbm(u, v, 3, 3, 83) * 0.22
        const grain = Math.sin((u * 14 + warp * 5.0) * Math.PI * 2) * 0.5 + 0.5
        const furrow = Math.pow(tileNoise(u + warp * 0.1, v, 36, 6, 89), 2.2)
        const bark = tileFbm(u, v, 10, 3, 97)
        const h = clamp01(0.76 - furrow * 0.52 - grain * 0.16 + (bark - 0.5) * 0.18)
        return {
          h,
          rgb: [
            0.46 - furrow * 0.18 + grain * 0.08,
            0.33 - furrow * 0.14 + grain * 0.06,
            0.24 - furrow * 0.10 + grain * 0.04,
          ],
          r: 0.65 + furrow * 0.22 + (1 - grain) * 0.05,
        }
      },
    })

    const seiryu = makeMaterialMaps(THREE, {
      size: 256,
      tile: 0.5,
      depth: 0.0042,
      fn: (u, v) => {
        const f = tileFbm(u, v, 4, 3, 101)
        const strata = Math.floor((u * 0.65 + v * 0.85 + f * 0.45) * 7.0) / 7.0
        const calciteRaw = Math.abs(Math.sin((u * 2.0 - v * 3.0 + f * 1.4) * Math.PI * 2))
        const calcite = Math.pow(Math.max(0, 1.0 - calciteRaw * 8.5), 2.6)
        const grain = tileNoise(u, v, 28, 28, 107)
        const h = clamp01(strata * 0.62 + f * 0.28 + grain * 0.10)
        return {
          h,
          rgb: [
            0.36 + strata * 0.12 + calcite * 0.42 + (grain - 0.5) * 0.06,
            0.41 + strata * 0.13 + calcite * 0.40 + (grain - 0.5) * 0.06,
            0.46 + strata * 0.14 + calcite * 0.36 + (grain - 0.5) * 0.06,
          ],
          r: 0.78 - strata * 0.14 - calcite * 0.18 + (grain - 0.5) * 0.08,
        }
      },
    })

    const dragon = makeMaterialMaps(THREE, {
      size: 256,
      tile: 0.48,
      depth: 0.0048,
      fn: (u, v) => {
        const cellA = tileCells(u, v, 9, 113)
        const cellB = tileCells(u, v, 20, 127)
        const pit = smoothstep(0.16, 0.52, cellA) * 0.72 + smoothstep(0.12, 0.46, cellB) * 0.28
        const earth = tileFbm(u, v, 5, 3, 131)
        const h = clamp01(pit * 0.74 + earth * 0.26)
        return {
          h,
          rgb: [
            0.38 + pit * 0.22 + (earth - 0.5) * 0.10,
            0.31 + pit * 0.18 + (earth - 0.5) * 0.08,
            0.22 + pit * 0.12 + (earth - 0.5) * 0.06,
          ],
          r: 0.88 - pit * 0.24 + (earth - 0.5) * 0.08,
        }
      },
    })

    const sand = makeMaterialMaps(THREE, {
      size: 256,
      tile: 0.35,
      depth: 0.0018,
      fn: (u, v) => {
        const pebble = tileCells(u, v, 36, 139)
        const fine = tileNoise(u, v, 84, 84, 149)
        const ripple = Math.sin((u * 3.0 + tileFbm(u, v, 4, 2, 151) * 0.5) * Math.PI * 2) * 0.5 + 0.5
        const speck = hash2(Math.floor(u * 128), Math.floor(v * 128), 157) > 0.90 ? -0.14 : 0.0
        const h = clamp01(pebble * 0.45 + fine * 0.35 + ripple * 0.20)
        return {
          h,
          rgb: [
            0.78 + (pebble - 0.5) * 0.16 + (fine - 0.5) * 0.10 + speck,
            0.72 + (pebble - 0.5) * 0.15 + (fine - 0.5) * 0.09 + speck,
            0.59 + (pebble - 0.5) * 0.13 + (fine - 0.5) * 0.08 + speck * 0.8,
          ],
          r: 0.66 + (1 - pebble) * 0.18 + (fine - 0.5) * 0.08,
        }
      },
    })

    const detailNoise = makeDetailNoiseTex()

    // 7 套新增高解析程序化 PBR 貼圖組（支援赤陶、珊瑚、桌形珊瑚、腦珊瑚、海帶、巨硨磲貝、海葵）
    const terracotta = makeMaterialMaps(THREE, {
      size: 256,
      tile: 0.42,
      depth: 0.0036,
      fn: (u, v) => {
        const wheel = Math.sin((v * 28 + tileFbm(u, v, 3, 2, 163) * 0.25) * Math.PI * 2) * 0.5 + 0.5
        const clay = tileFbm(u, v, 7, 3, 167)
        const grain = tileNoise(u, v, 64, 64, 173)
        const crust = smoothstep(0.28, 0.62, 1.0 - tileCells(u, v, 10, 179)) * smoothstep(0.45, 0.72, tileFbm(u, v, 4, 2, 181))
        const algae = smoothstep(0.56, 0.85, tileFbm(u, v, 5, 3, 191)) * (1.0 - crust)
        const h = clamp01(0.52 + wheel * 0.14 + (clay - 0.5) * 0.22 + crust * 0.24 + (grain - 0.5) * 0.08)
        let r = 0.72 + (wheel - 0.5) * 0.06 + (clay - 0.5) * 0.12 + (grain - 0.5) * 0.05
        let g = 0.39 + (wheel - 0.5) * 0.04 + (clay - 0.5) * 0.08 + (grain - 0.5) * 0.04
        let b = 0.26 + (wheel - 0.5) * 0.03 + (clay - 0.5) * 0.06 + (grain - 0.5) * 0.03
        r = r * (1 - crust) + 0.83 * crust
        g = g * (1 - crust) + 0.80 * crust
        b = b * (1 - crust) + 0.73 * crust
        r = r * (1 - algae * 0.38) + 0.24 * algae * 0.38
        g = g * (1 - algae * 0.38) + 0.38 * algae * 0.38
        b = b * (1 - algae * 0.38) + 0.22 * algae * 0.38
        return {
          h,
          rgb: [r, g, b],
          r: clamp01(0.84 - wheel * 0.06 - crust * 0.14 + algae * 0.06 + (grain - 0.5) * 0.08),
        }
      },
    })

    const coral = makeMaterialMaps(THREE, {
      size: 256,
      tile: 0.28,
      depth: 0.0044,
      fn: (u, v) => {
        const calA = tileCells(u, v, 22, 193)
        const calB = tileCells(u, v, 44, 197)
        const poreA = smoothstep(0.06, 0.34, calA)
        const poreB = smoothstep(0.08, 0.36, calB)
        const rim = smoothstep(0.18, 0.32, calA) * (1.0 - smoothstep(0.32, 0.54, calA))
        const grain = tileNoise(u, v, 72, 72, 199)
        const bio = tileFbm(u, v, 5, 3, 205)
        const h = clamp01(0.24 + poreA * 0.46 + poreB * 0.16 + rim * 0.14 + (grain - 0.5) * 0.08)
        const tone = 0.74 + poreA * 0.22 + rim * 0.08 + (bio - 0.5) * 0.08 + (grain - 0.5) * 0.04
        return {
          h,
          rgb: [tone, tone * 0.96, tone * 0.95],
          r: clamp01(0.82 - poreA * 0.20 - rim * 0.08 + (grain - 0.5) * 0.08),
        }
      },
    })

    const tableCoral = makeMaterialMaps(THREE, {
      size: 256,
      tile: 0.36,
      depth: 0.0038,
      fn: (u, v) => {
        const warp = tileFbm(u, v, 4, 3, 211) * 0.18
        const ringWave = Math.sin((v * 10 + warp * 4.0) * Math.PI * 2) * 0.5 + 0.5
        const radial = Math.sin((u * 32 + warp * 6.0) * Math.PI * 2) * 0.5 + 0.5
        const pore = smoothstep(0.10, 0.38, tileCells(u, v, 28, 223))
        const grain = tileNoise(u, v, 64, 64, 227)
        const h = clamp01(ringWave * 0.48 + radial * 0.18 + pore * 0.26 + (grain - 0.5) * 0.08)
        const base = 0.74 + ringWave * 0.16 + radial * 0.06 + pore * 0.08 + (grain - 0.5) * 0.04
        return {
          h,
          rgb: [base, base * 0.97, base * 0.91],
          r: clamp01(0.76 - ringWave * 0.16 - radial * 0.06 + (grain - 0.5) * 0.08),
        }
      },
    })

    const brainCoral = makeMaterialMaps(THREE, {
      size: 256,
      tile: 0.30,
      depth: 0.0056,
      fn: (u, v) => {
        const wx = tileFbm(u, v, 4, 3, 229) * 1.45
        const wy = tileFbm(u, v, 4, 3, 233) * 1.45
        const wave = Math.sin((u * 6 + wx * 2.4) * Math.PI * 2) * Math.cos((v * 6 + wy * 2.4) * Math.PI * 2)
        const meander = Math.abs(wave + (tileFbm(u, v, 8, 2, 239) - 0.5) * 0.42)
        const ridge = smoothstep(0.08, 0.52, meander)
        const septa = Math.sin((u * 38 + v * 38 + wx * 7.0) * Math.PI * 2) * 0.5 + 0.5
        const grain = tileNoise(u, v, 72, 72, 241)
        const h = clamp01(0.10 + ridge * 0.76 + septa * 0.10 * ridge + (grain - 0.5) * 0.06)
        const c = 0.46 + ridge * 0.48 + septa * 0.05 * ridge
        return {
          h,
          rgb: [c, c * 0.98, c * 0.93],
          r: clamp01(0.88 - ridge * 0.32 + (grain - 0.5) * 0.08),
        }
      },
    })

    const kelp = makeMaterialMaps(THREE, {
      size: 256,
      tile: 0.34,
      depth: 0.0024,
      fn: (u, v) => {
        const warp = tileFbm(u, v, 4, 3, 251) * 0.14
        const veins = Math.sin((u * 14 + warp * 5.0) * Math.PI * 2) * 0.5 + 0.5
        const midrib = Math.exp(-Math.pow((u - 0.5) / 0.10, 2))
        const cells = tileFbm(u, v, 10, 3, 257)
        const micro = tileNoise(u, v, 64, 64, 263)
        const h = clamp01(0.38 + veins * 0.24 + midrib * 0.32 + (cells - 0.5) * 0.14)
        const gold = smoothstep(0.45, 0.85, cells)
        return {
          h,
          rgb: [
            0.46 + gold * 0.28 + veins * 0.08 + midrib * 0.06 + (micro - 0.5) * 0.04,
            0.66 + gold * 0.20 + veins * 0.10 + midrib * 0.08 + (micro - 0.5) * 0.04,
            0.28 + gold * 0.10 + veins * 0.05 + (micro - 0.5) * 0.03,
          ],
          r: clamp01(0.34 - midrib * 0.08 - veins * 0.04 + (cells - 0.5) * 0.10),
        }
      },
    })

    const clam = makeMaterialMaps(THREE, {
      size: 256,
      tile: 0.36,
      depth: 0.0052,
      fn: (u, v) => {
        const rib = Math.cos(u * 7 * Math.PI * 2) * 0.5 + 0.5
        const scutePhase = (v * 12 + rib * 0.28 + tileFbm(u, v, 3, 2, 269) * 0.15) % 1
        const scute = scutePhase < 0.78 ? scutePhase / 0.78 : (1 - scutePhase) / 0.22
        const chalk = tileFbm(u, v, 7, 3, 271)
        const grain = tileNoise(u, v, 64, 64, 277)
        const h = clamp01(rib * 0.52 + scute * 0.38 + (chalk - 0.5) * 0.12)
        const band = 0.72 + rib * 0.14 + scute * 0.10 + (chalk - 0.5) * 0.10 + (grain - 0.5) * 0.04
        return {
          h,
          rgb: [band, band * 0.96, band * 0.88],
          r: clamp01(0.84 - rib * 0.14 - scute * 0.08 + (grain - 0.5) * 0.08),
        }
      },
    })

    const anemone = makeMaterialMaps(THREE, {
      size: 256,
      tile: 0.24,
      depth: 0.0028,
      fn: (u, v) => {
        const warp = tileFbm(u, v, 4, 3, 281) * 0.24
        const fold = Math.sin((u * 18 + warp * 5.0) * Math.PI * 2) * 0.5 + 0.5
        const rings = Math.sin((v * 8 + warp * 2.0) * Math.PI * 2) * 0.5 + 0.5
        const tissue = tileFbm(u, v, 8, 3, 283)
        const h = clamp01(0.32 + fold * 0.42 + rings * 0.16 + (tissue - 0.5) * 0.12)
        const c = 0.76 + fold * 0.16 + rings * 0.06 + (tissue - 0.5) * 0.08
        return {
          h,
          rgb: [c, c * 0.92, c * 0.96],
          r: clamp01(0.26 + (1 - fold) * 0.14 + (tissue - 0.5) * 0.08),
        }
      },
    })

    const textures = {
      carrara,
      neroPortoro,
      baroqueFloor,
      ormoluGold,
      driftwood,
      seiryu,
      dragon,
      sand,
      detailNoise,
      terracotta,
      coral,
      tableCoral,
      brainCoral,
      kelp,
      clam,
      anemone,
    }

    // ── 4B. WebGL2 安全材質槽綁定與 CC0 外部貼圖非同步水合 ──
    let disposed = false
    const boundPbrMaterials = []

    function bindPbrMaps(mat, texKey, opts) {
      if (!mat) return mat
      const texSet = textures[texKey]
      if (!texSet) return mat
      const o = opts || {}
      if (texSet.map) mat.map = texSet.map
      if (texSet.normalMap) mat.normalMap = texSet.normalMap
      if (texSet.roughnessMap) mat.roughnessMap = texSet.roughnessMap
      if (!o.keepRoughness) mat.roughness = 1.0
      if (o.normalScale !== undefined && mat.normalScale && typeof mat.normalScale.set === 'function') {
        mat.normalScale.set(o.normalScale, o.normalScale)
      }
      mat.needsUpdate = true
      let exists = false
      for (let i = 0; i < boundPbrMaterials.length; i++) {
        if (boundPbrMaterials[i].mat === mat && boundPbrMaterials[i].texKey === texKey) {
          exists = true
          break
        }
      }
      if (!exists) boundPbrMaterials.push({ mat, texKey })
      return mat
    }

    const AQ_ASSET_CACHE_NAME = 'lt-aquarium-assets-v3'
    const aqAssetInflight = new Map()

    function fetchCachedAquariumAsset(assetId, onProgress) {
      const url = '/api/arcade/assets/aquarium/' + assetId
      if (typeof fetch !== 'function') {
        return Promise.reject(new Error('fetch unavailable'))
      }
      const existing = aqAssetInflight.get(url)
      if (existing) return existing
      const hasCache = typeof caches !== 'undefined' && caches && typeof caches.open === 'function'

      const fetchAndCache = (cacheObj) => {
        return fetch(url).then((resp) => {
          if (!resp || !resp.ok) throw new Error('asset fetch failed: ' + assetId)
          const ct = (resp.headers && resp.headers.get && resp.headers.get('content-type')) || 'application/octet-stream'
          const etag = (resp.headers && resp.headers.get && resp.headers.get('etag')) || ''
          const clRaw = (resp.headers && resp.headers.get && resp.headers.get('content-length')) || ''
          const total = parseInt(clRaw, 10) || 0

          const storeAndReturn = (buf) => {
            if (cacheObj && typeof Response !== 'undefined') {
              try {
                const hdrs = { 'Content-Type': ct }
                if (etag) hdrs['ETag'] = etag
                Promise.resolve(cacheObj.put(url, new Response(buf.slice(0), { status: 200, headers: hdrs }))).catch(() => {})
              } catch {}
            }
            if (onProgress) onProgress(1, false, buf.byteLength, total || buf.byteLength)
            return { buffer: buf, fromCache: false, contentType: ct }
          }

          if (onProgress && resp.body && typeof resp.body.getReader === 'function') {
            const reader = resp.body.getReader()
            const chunks = []
            let loaded = 0
            const pump = () =>
              reader.read().then((step) => {
                if (step.done) {
                  const out = new Uint8Array(loaded)
                  let off = 0
                  for (let i = 0; i < chunks.length; i++) {
                    out.set(chunks[i], off)
                    off += chunks[i].byteLength
                  }
                  return storeAndReturn(out.buffer)
                }
                const val = step.value
                if (val && val.byteLength) {
                  chunks.push(val)
                  loaded += val.byteLength
                  const ratio = total > 0 ? Math.min(0.99, loaded / total) : 0.5
                  onProgress(ratio, false, loaded, total)
                }
                return pump()
              })
            return pump()
          }

          return resp.arrayBuffer().then((buf) => storeAndReturn(buf))
        })
      }

      const task = (hasCache
        ? Promise.resolve(caches.open(AQ_ASSET_CACHE_NAME)).catch(() => null)
        : Promise.resolve(null)
      )
        .then((cacheObj) => {
          if (!cacheObj) return fetchAndCache(null)
          return Promise.resolve(cacheObj.match(url))
            .catch(() => null)
            .then((hit) => {
              if (!hit) return fetchAndCache(cacheObj)
              const ct = (hit.headers && hit.headers.get && hit.headers.get('content-type')) || 'application/octet-stream'
              const cachedEtag = (hit.headers && hit.headers.get && hit.headers.get('etag')) || ''
              return hit.arrayBuffer().then((buf) => {
                if (onProgress) onProgress(1, true, buf.byteLength, buf.byteLength)
                // 背景非阻塞 ETag 驗證：版本更新時靜默刷新本機快取供下次使用
                Promise.resolve(fetch(url, { method: 'HEAD' }))
                  .then((headResp) => {
                    if (!headResp || !headResp.ok) return
                    const srvEtag = (headResp.headers && headResp.headers.get && headResp.headers.get('etag')) || ''
                    if (srvEtag && cachedEtag && srvEtag !== cachedEtag) {
                      fetchAndCache(cacheObj).catch(() => {})
                    }
                  })
                  .catch(() => {})
                return { buffer: buf, fromCache: true, contentType: ct }
              })
            })
        })
        .finally(() => {
          aqAssetInflight.delete(url)
        })

      aqAssetInflight.set(url, task)
      return task
    }

    const canHydrateCc0 =
      typeof fetch === 'function' &&
      typeof Image !== 'undefined' &&
      typeof Blob !== 'undefined' &&
      typeof URL !== 'undefined' &&
      typeof URL.createObjectURL === 'function'

    function hydrateCc0Slot(texKey, slot, assetId) {
      if (!canHydrateCc0 || disposed) return
      const texSet = textures[texKey]
      if (!texSet) return
      fetchCachedAquariumAsset(assetId)
        .then((res) => {
          if (disposed || !res || !res.buffer) return null
          return new Blob([res.buffer], { type: res.contentType || 'application/octet-stream' })
        })
        .then((blob) => {
          if (disposed || !blob) return
          const objUrl = URL.createObjectURL(blob)
          const img = new Image()
          img.onload = () => {
            try { URL.revokeObjectURL(objUrl) } catch {}
            if (disposed) return
            const oldTex = texSet[slot]
            const nextTex = new THREE.Texture(img)
            nextTex.colorSpace = slot === 'map' ? THREE.SRGBColorSpace : THREE.NoColorSpace
            nextTex.wrapS = THREE.RepeatWrapping
            nextTex.wrapT = THREE.RepeatWrapping
            if (oldTex && oldTex.repeat && nextTex.repeat && typeof nextTex.repeat.copy === 'function') {
              nextTex.repeat.copy(oldTex.repeat)
            }
            nextTex.magFilter = THREE.LinearFilter
            nextTex.minFilter = THREE.LinearMipmapLinearFilter
            nextTex.generateMipmaps = true
            nextTex.anisotropy = maxAniso
            nextTex.userData.shared = true
            nextTex.needsUpdate = true
            texSet[slot] = nextTex
            for (let i = 0; i < boundPbrMaterials.length; i++) {
              const entry = boundPbrMaterials[i]
              if (entry.texKey === texKey && entry.mat) {
                entry.mat[slot] = nextTex
                entry.mat.needsUpdate = true
              }
            }
            if (oldTex && typeof oldTex.dispose === 'function') {
              try { oldTex.dispose() } catch {}
            }
          }
          img.onerror = () => {
            try { URL.revokeObjectURL(objUrl) } catch {}
          }
          img.src = objUrl
        })
        .catch(() => {})
    }

    if (canHydrateCc0) {
      const cc0HydrateList = [
        ['terracotta', 'map', 'tex-terracotta-map'],
        ['terracotta', 'normalMap', 'tex-terracotta-nrm'],
        ['terracotta', 'roughnessMap', 'tex-terracotta-rgh'],
        ['driftwood', 'map', 'tex-driftwood-map'],
        ['driftwood', 'normalMap', 'tex-driftwood-nrm'],
        ['driftwood', 'roughnessMap', 'tex-driftwood-rgh'],
        ['seiryu', 'map', 'tex-seiryu-map'],
        ['seiryu', 'normalMap', 'tex-seiryu-nrm'],
        ['seiryu', 'roughnessMap', 'tex-seiryu-rgh'],
        ['sand', 'map', 'tex-sand-map'],
        ['sand', 'normalMap', 'tex-sand-nrm'],
        ['sand', 'roughnessMap', 'tex-sand-rgh'],
      ]
      for (let i = 0; i < cc0HydrateList.length; i++) {
        hydrateCc0Slot(cc0HydrateList[i][0], cc0HydrateList[i][1], cc0HydrateList[i][2])
      }
    }

    // ── 5. 共用焦散 Uniforms 與 GLSL Shader Patches ──
    const causticUniforms = {
      uTime: { value: 0 },
      uCausticCol: { value: new THREE.Color('#96f4ff') },
      uCausticStr: { value: 0.72 },
      uClarity: { value: 0.96 },
      uSunDir: { value: new THREE.Vector3(0.45, 0.85, 0.35).normalize() },
    }

    function patchMaterial(mat, key, cfg) {
      if (!mat) return mat
      const o = cfg || {}
      const ownCompile = Object.prototype.hasOwnProperty.call(mat, 'onBeforeCompile')
      const prev = mat.onBeforeCompile
      const ownKey = Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey')
      const prevKey = ownKey ? String(mat.customProgramCacheKey()) : 'std'
      const vertexList = o.vertex || []
      const fragmentList = o.fragment || []
      const uniforms = o.uniforms || {}

      const insert = (src, list, stage) => {
        let out = src
        for (let i = 0; i < list.length; i++) {
          const anchor = list[i][0]
          const code = list[i][1]
          if (out.indexOf(anchor) === -1) {
            throw new Error(String(key) + ': ' + stage + ' anchor not found: ' + anchor)
          }
          out = out.replace(anchor, () => anchor + '\n' + code)
        }
        return out
      }

      mat.onBeforeCompile = (sh, r) => {
        if (ownCompile && typeof prev === 'function') prev.call(mat, sh, r)
        const keys = Object.keys(uniforms)
        for (let i = 0; i < keys.length; i++) {
          sh.uniforms[keys[i]] = uniforms[keys[i]]
        }
        sh.vertexShader = insert(sh.vertexShader, vertexList, 'vertex')
        sh.fragmentShader = insert(sh.fragmentShader, fragmentList, 'fragment')
      }

      const nextKey = prevKey.indexOf('aq_') === 0 ? (prevKey + '|' + key) : ('aq_' + prevKey + '|' + key)
      mat.customProgramCacheKey = () => nextKey
      mat.needsUpdate = true
      return mat
    }

    const WORLD_PARS = [
      '#ifndef AQ_WORLD_VARYING',
      '#define AQ_WORLD_VARYING',
      'varying highp vec3 vAqWorld;',
      'varying highp vec3 vAqWorldN;',
      '#endif',
    ].join('\n')

    const WORLD_VERTEX = [
      ['#include <common>', WORLD_PARS],
      [
        '#include <project_vertex>',
        [
          '{',
          '  vec4 aqPw = vec4(transformed, 1.0);',
          '  vec3 aqPn = objectNormal;',
          '  #ifdef USE_BATCHING',
          '    aqPw = batchingMatrix * aqPw;',
          '    aqPn = mat3(batchingMatrix) * aqPn;',
          '  #endif',
          '  #ifdef USE_INSTANCING',
          '    aqPw = instanceMatrix * aqPw;',
          '    aqPn = mat3(instanceMatrix) * aqPn;',
          '  #endif',
          '  vAqWorld = (modelMatrix * aqPw).xyz;',
          '  vec3 aqWn = mat3(modelMatrix) * aqPn;',
          '  vAqWorldN = dot(aqWn, aqWn) > 1e-6 ? normalize(aqWn) : vec3(0.0, 1.0, 0.0);',
          '}',
        ].join('\n'),
      ],
    ]

    const OPAQUE_CLAMP_CODE = [
      '#ifndef AQ_OPAQUE_CLAMP',
      '#define AQ_OPAQUE_CLAMP',
      'if (!(dot(gl_FragColor.rgb, gl_FragColor.rgb) >= 0.0)) gl_FragColor.rgb = vec3(0.0);',
      'gl_FragColor.rgb = min(gl_FragColor.rgb, vec3(48.0));',
      '#endif',
    ].join('\n')

    function addTriplanarDetailPatch(mat, key, opts) {
      const o = opts || {}
      const scale = o.scale !== undefined ? o.scale : 1.0
      const bumpScale = o.bumpScale !== undefined ? o.bumpScale : 0.024
      const roughAmp = o.roughAmp !== undefined ? o.roughAmp : 0.12
      const colorAmp = o.colorAmp !== undefined ? o.colorAmp : 0.08
      const detailSize = o.detailSize !== undefined ? o.detailSize : 0.045
      return patchMaterial(mat, key || 'triplanar_v1', {
        uniforms: {
          uAqDetailTex: { value: detailNoise },
          uAqTriScale: { value: scale },
          uAqTriBump: { value: bumpScale },
          uAqTriRough: { value: roughAmp },
          uAqTriColor: { value: colorAmp },
          uAqDetailSize: { value: detailSize },
        },
        vertex: WORLD_VERTEX,
        fragment: [
          [
            '#include <common>',
            WORLD_PARS +
              '\n' +
              [
                'uniform sampler2D uAqDetailTex;',
                'uniform float uAqTriScale, uAqTriBump, uAqTriRough, uAqTriColor, uAqDetailSize;',
              ].join('\n'),
          ],
          [
            '#include <normal_fragment_maps>',
            [
              '{',
              '  if (!(dot(normal, normal) > 0.5)) normal = vec3(0.0, 1.0, 0.0);',
              '  vec3 wn = dot(vAqWorldN, vAqWorldN) > 1e-6 ? normalize(vAqWorldN) : vec3(0.0, 1.0, 0.0);',
              '  vec3 an = abs(wn);',
              '  vec2 tUv = (an.x > an.z ? vAqWorld.zy : vAqWorld.xy) * uAqTriScale;',
              '  if (an.y > 0.66) tUv = vAqWorld.xz * uAqTriScale;',
              '  vec4 dn1 = texture2D(uAqDetailTex, tUv * 0.48);',
              '  vec4 dn2 = texture2D(uAqDetailTex, tUv * 1.95 + vec2(0.31, 0.17));',
              '  float pxSize = length(fwidth(vAqWorld));',
              '  float fade = 1.0 - smoothstep(0.18, 0.65, pxSize / max(0.005, uAqDetailSize));',
              '  float hMicro = ((dn1.r - 0.5) * 0.62 + (dn2.b - 0.5) * 0.38) * uAqTriBump * fade;',
              '  vec3 dx = dFdx(vViewPosition);',
              '  vec3 dy = dFdy(vViewPosition);',
              '  vec3 r1 = cross(dy, normal);',
              '  vec3 r2 = cross(normal, dx);',
              '  float det = dot(dx, r1);',
              '  vec3 pert = (dFdx(hMicro) * r1 + dFdy(hMicro) * r2) / max(0.00001, abs(det));',
              '  normal = normal - sign(det) * clamp(pert, vec3(-0.22), vec3(0.22));',
              '  if (!(dot(normal, normal) > 0.5)) normal = vec3(0.0, 1.0, 0.0);',
              '  normal = normalize(normal);',
              '  float modCol = 1.0 + ((dn1.g - 0.5) * 0.7 + (dn2.a - 0.5) * 0.3) * uAqTriColor * fade;',
              '  diffuseColor.rgb *= modCol;',
              '  roughnessFactor = clamp(roughnessFactor + (dn2.r - 0.5) * uAqTriRough * fade + (1.0 - fade) * 0.08, 0.06, 0.98);',
              '}',
            ].join('\n'),
          ],
          ['#include <opaque_fragment>', OPAQUE_CLAMP_CODE],
        ],
      })
    }

    const UTIME_UNIFORM_GUARD = [
      '#ifndef AQ_UTIME_UNIFORM',
      '#define AQ_UTIME_UNIFORM',
      'uniform highp float uTime;',
      '#endif',
    ].join('\n')

    const UNDERWATER_REFRACT_SHADOW_VERT_CODE = [
      '#ifndef AQ_UNDERWATER_SHADOW_REFRACT',
      '#define AQ_UNDERWATER_SHADOW_REFRACT',
      '#if defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS > 0 )',
      '  if ( uWaterLineY < 500.0 && vAqWorld.y < uWaterLineY ) {',
      '    float aqSubD = uWaterLineY - vAqWorld.y;',
      '    vec3 aqLa = normalize( uSunDir );',
      '    float aqLaY = max( 0.25, aqLa.y );',
      '    vec2 aqLwXZ = aqLa.xz * 0.75;',
      '    float aqLwY = sqrt( max( 0.15, 1.0 - dot( aqLwXZ, aqLwXZ ) ) );',
      '    vec2 aqRefractShift = ( aqLwXZ / aqLwY - aqLa.xz / aqLaY ) * aqSubD;',
      '    vec2 aqWaveShift = vec2(',
      '      sin( vAqWorld.x * 3.8 + uTime * 1.9 ),',
      '      cos( vAqWorld.z * 4.1 - uTime * 1.7 )',
      '    ) * ( 0.020 * clamp( aqSubD * 0.8, 0.0, 1.0 ) );',
      '    vec4 aqRefractWorld = shadowWorldPosition + vec4( aqRefractShift.x + aqWaveShift.x, 0.0, aqRefractShift.y + aqWaveShift.y, 0.0 );',
      '    vDirectionalShadowCoord[ 0 ] = directionalShadowMatrix[ 0 ] * aqRefractWorld;',
      '  }',
      '#endif',
      '#endif',
    ].join('\n')

    const UNDERWATER_SHADOW_VERTEX = [
      [
        '#include <common>',
        WORLD_PARS +
          '\n' +
          UTIME_UNIFORM_GUARD +
          '\n' +
          [
            '#ifndef AQ_SUNDIR_UNIFORM',
            '#define AQ_SUNDIR_UNIFORM',
            'uniform vec3 uSunDir;',
            '#endif',
            '#ifndef AQ_WATERLINE_UNIFORM',
            '#define AQ_WATERLINE_UNIFORM',
            'uniform float uWaterLineY;',
            '#endif',
          ].join('\n'),
      ],
      WORLD_VERTEX[1],
      ['#include <shadowmap_vertex>', UNDERWATER_REFRACT_SHADOW_VERT_CODE],
    ]

    function addWorldCausticsPatch(mat, key, sharedUniforms, opts) {
      const o = opts || {}
      const cu = sharedUniforms || causticUniforms
      const waterLineY = o.waterLineY !== undefined ? o.waterLineY : 999.0
      const wetBand = o.wetBand !== undefined ? o.wetBand : 0.28
      const wetDarken = o.wetDarken !== undefined ? o.wetDarken : 0.58
      const wetRough = o.wetRough !== undefined ? o.wetRough : 0.12
      const strength = o.strength !== undefined ? o.strength : 1.0
      const maxDepth = o.maxDepth !== undefined ? o.maxDepth : 4.2
      const scale = o.scale !== undefined ? o.scale : 1.45
      return patchMaterial(mat, key || 'caustics_v2', {
        uniforms: {
          uTime: cu.uTime,
          uCausticCol: cu.uCausticCol,
          uCausticStr: cu.uCausticStr,
          uClarity: cu.uClarity,
          uSunDir: cu.uSunDir,
          uWaterLineY: { value: waterLineY },
          uWetBand: { value: wetBand },
          uWetDarken: { value: wetDarken },
          uWetRough: { value: wetRough },
          uCausticMul: { value: strength },
          uCausticDepth: { value: maxDepth },
          uCausticScale: { value: scale },
        },
        vertex: UNDERWATER_SHADOW_VERTEX,
        fragment: [
          [
            '#include <common>',
            WORLD_PARS +
              '\n' +
              UTIME_UNIFORM_GUARD +
              '\n' +
              [
                '#ifndef AQ_CAUSTIC_COMMON_UNIFORMS',
                '#define AQ_CAUSTIC_COMMON_UNIFORMS',
                'uniform vec3 uCausticCol, uSunDir;',
                'uniform float uCausticStr;',
                '#endif',
                '#ifndef AQ_WATERLINE_UNIFORM',
                '#define AQ_WATERLINE_UNIFORM',
                'uniform float uWaterLineY;',
                '#endif',
                'uniform float uClarity, uWetBand, uWetDarken, uWetRough, uCausticMul, uCausticDepth, uCausticScale;',
                'float aqCausticWave(highp vec2 p, highp float t) {',
                '  float a = sin(p.x * 3.1 + sin(p.y * 2.6 + t * 1.4) * 1.25 + t * 1.15);',
                '  float b = cos(p.y * 3.4 + cos(p.x * 2.8 - t * 1.2) * 1.25 - t * 1.05);',
                '  float c = sin((p.x - p.y) * 2.4 + t * 0.95);',
                '  return pow(1.0 - clamp(abs(a * 0.42 + b * 0.42 + c * 0.24), 0.0, 1.0), 2.25);',
                '}',
              ].join('\n'),
          ],
          [
            '#include <normal_fragment_maps>',
            [
              '{',
              '  if (uWaterLineY < 500.0) {',
              '    float wetMask = 1.0 - smoothstep(uWaterLineY - 0.04, uWaterLineY + max(0.02, uWetBand), vAqWorld.y);',
              '    diffuseColor.rgb *= mix(1.0, uWetDarken, wetMask);',
              '    roughnessFactor = mix(roughnessFactor, min(roughnessFactor, uWetRough), wetMask);',
              '  }',
              '}',
            ].join('\n'),
          ],
          [
            '#include <aomap_fragment>',
            [
              '{',
              '  float aqSunShadow = 1.0;',
              '  #if defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS > 0 )',
              '    if ( receiveShadow ) {',
              '      DirectionalLightShadow aqDls = directionalLightShadows[ 0 ];',
              '      aqSunShadow = getShadow( directionalShadowMap[ 0 ], aqDls.shadowMapSize, aqDls.shadowIntensity, aqDls.shadowBias, aqDls.shadowRadius, vDirectionalShadowCoord[ 0 ] );',
              '    }',
              '  #endif',
              '  vec3 wn = dot(vAqWorldN, vAqWorldN) > 1e-6 ? normalize(vAqWorldN) : vec3(0.0, 1.0, 0.0);',
              '  float upWeight = smoothstep(-0.15, 0.72, wn.y);',
              '  float sunFacing = max(0.22, dot(wn, normalize(uSunDir)) * 0.55 + 0.45);',
              '  float subMask = 1.0;',
              '  float depthFade = 1.0;',
              '  if (uWaterLineY < 500.0) {',
              '    subMask = 1.0 - smoothstep(uWaterLineY - 0.02, uWaterLineY + 0.14, vAqWorld.y);',
              '    float d = max(0.0, uWaterLineY - vAqWorld.y);',
              '    depthFade = exp(-d / max(0.6, uCausticDepth));',
              '  }',
              '  reflectedLight.directDiffuse *= mix(1.0, mix(0.26, 1.0, aqSunShadow), subMask);',
              '  reflectedLight.indirectDiffuse *= mix(1.0, mix(0.30, 1.0, aqSunShadow), subMask);',
              '  reflectedLight.indirectSpecular *= mix(1.0, mix(0.34, 1.0, aqSunShadow), subMask);',
              '  highp vec2 projXZ = (vAqWorld.xz - normalize(uSunDir).xz * (vAqWorld.y * 0.25)) * uCausticScale;',
              '  float c1 = aqCausticWave(projXZ, uTime);',
              '  float c2 = aqCausticWave(projXZ * 1.38 + vec2(3.7, -2.1), -uTime * 0.85);',
              '  float caust = (c1 * 0.72 + c2 * 0.62) * aqSunShadow;',
              '  float clarityBoost = 0.35 + 0.65 * clamp(uClarity, 0.0, 1.0);',
              '  vec3 cBase = mix(vec3(0.38), diffuseColor.rgb, 0.55);',
              '  reflectedLight.directDiffuse += cBase * uCausticCol * (caust * upWeight * sunFacing * subMask * depthFade * uCausticStr * uCausticMul * clarityBoost);',
              '}',
            ].join('\n'),
          ],
          ['#include <opaque_fragment>', OPAQUE_CLAMP_CODE],
        ],
      })
    }

    function addPlantSwayPatch(mat, key, plantUniforms) {
      const pu = plantUniforms || {}
      const uniforms = {
        uTime: pu.uTime || causticUniforms.uTime,
        uSwayAmp: pu.uSwayAmp || { value: 0.14 },
        uPlantH: pu.uPlantH || { value: 1.0 },
        uBaseY: pu.uBaseY || { value: 0.0 },
        uSssCol: pu.uSssCol || { value: new THREE.Color('#74f295') },
        uSssStr: pu.uSssStr || { value: 0.22 },
        uFlowDir: pu.uFlowDir || { value: new THREE.Vector2(1.0, 0.15) },
        uFlowStrength: pu.uFlowStrength || { value: 0.25 },
        uTurbulence: pu.uTurbulence || { value: 1.0 },
      }
      return patchMaterial(mat, key || 'plant_sway_v2', {
        uniforms,
        vertex: [
          [
            '#include <common>',
            [
              UTIME_UNIFORM_GUARD,
              'uniform float uSwayAmp, uPlantH, uBaseY, uFlowStrength, uTurbulence;',
              'uniform vec2 uFlowDir;',
              'varying float vAqPlantH;',
            ].join('\n'),
          ],
          [
            '#include <beginnormal_vertex>',
            [
              'float aqRelY = max(0.0, position.y - uBaseY);',
              'float aqHFrac = clamp(aqRelY / max(0.05, uPlantH), 0.0, 1.0);',
              'float aqLock = smoothstep(0.012, 0.05, aqRelY) * pow(aqHFrac, 1.6);',
              'vec3 aqOrigin = vec3(modelMatrix[3].xyz);',
              '#ifdef USE_INSTANCING',
              '  aqOrigin += vec3(instanceMatrix[3].xyz);',
              '#endif',
              'vec2 aqFlowN = dot(uFlowDir, uFlowDir) > 1e-6 ? normalize(uFlowDir) : vec2(1.0, 0.0);',
              'vec2 aqPerpN = vec2(-aqFlowN.y, aqFlowN.x);',
              'float aqFlowProj = dot(aqOrigin.xz + position.xz * 0.65, aqFlowN);',
              'float aqPerpProj = dot(aqOrigin.xz + position.xz * 0.85, aqPerpN);',
              'float aqTurb = max(0.15, uTurbulence);',
              'float aqPhA = uTime * (1.45 + 0.25 * aqTurb) - aqFlowProj * 2.25 - aqHFrac * 1.95;',
              'float aqPhB = uTime * (2.65 + 0.45 * aqTurb) - aqFlowProj * 3.85 + aqPerpProj * 1.60 - aqHFrac * 3.10;',
              'float aqSurge = (sin(aqPhA) * 0.68 + sin(aqPhB) * 0.32 * min(1.6, aqTurb)) * uSwayAmp;',
              'float aqCross = (cos(aqPhA * 0.82 + aqPerpProj) * 0.58 + sin(aqPhB * 1.15) * 0.42 * min(1.6, aqTurb)) * uSwayAmp * 0.56;',
              'float aqLean = uFlowStrength * (0.65 + 0.35 * sin(uTime * 0.72 - aqFlowProj * 0.9)) * max(0.04, uSwayAmp * 1.4);',
              'vec2 aqDisp = (aqFlowN * (aqLean + aqSurge) + aqPerpN * aqCross) * aqLock;',
              'float aqDx = aqDisp.x;',
              'float aqDz = aqDisp.y;',
              'float aqSlopeScale = 1.6 / max(0.15, uPlantH);',
              'objectNormal = objectNormal + vec3(-aqDx * aqSlopeScale, 0.0, -aqDz * aqSlopeScale);',
              'if (!(dot(objectNormal, objectNormal) > 1e-5)) objectNormal = vec3(0.0, 1.0, 0.0);',
              'objectNormal = normalize(objectNormal);',
              'if (!(dot(objectNormal, objectNormal) > 0.5)) objectNormal = vec3(0.0, 1.0, 0.0);',
            ].join('\n'),
          ],
          [
            '#include <begin_vertex>',
            [
              'transformed.x += aqDx;',
              'transformed.z += aqDz;',
              'transformed.y -= min(aqRelY * 0.35, (aqDx * aqDx + aqDz * aqDz) * 0.32);',
              'vAqPlantH = aqHFrac;',
            ].join('\n'),
          ],
        ],
        fragment: [
          [
            '#include <common>',
            [
              'uniform vec3 uSssCol;',
              'uniform float uSssStr;',
              'varying float vAqPlantH;',
            ].join('\n'),
          ],
          [
            '#include <emissivemap_fragment>',
            [
              '{',
              '  float nv = abs(dot(normal, normalize(vViewPosition)));',
              '  float rimSss = pow(1.0 - clamp(nv, 0.0, 1.0), 1.8) * 0.55 + 0.45;',
              '  totalEmissiveRadiance += diffuseColor.rgb * uSssCol * (uSssStr * rimSss * (0.25 + 0.75 * vAqPlantH));',
              '}',
            ].join('\n'),
          ],
          ['#include <opaque_fragment>', OPAQUE_CLAMP_CODE],
        ],
      })
    }

    function addFishSwimPatch(mat, key, swimUniforms) {
      const su = swimUniforms || {}
      const sharedKey = typeof key === 'string' && key.length ? key : 'fish_swim_v3'
      const uniforms = {
        uSwimPhase: su.uSwimPhase || { value: 0 },
        uSwimAmp: su.uSwimAmp || { value: 1.0 },
        uIridescence: su.uIridescence || { value: 0.0 },
        uIridescentCol: su.uIridescentCol || { value: new THREE.Color('#67e8f9') },
        uFishKind: su.uFishKind || { value: 0.0 },
        uScaleSheen: su.uScaleSheen || { value: 0.16 },
        uFishLen: su.uFishLen || { value: 0.5 },
        uTailFreqScale: su.uTailFreqScale || { value: 1.0 },
        uLocalFwdZ: su.uLocalFwdZ || { value: 0.0 },
        uGlbSwimProfile: su.uGlbSwimProfile || { value: new THREE.Vector3(0.46, 0.018, 0.022) },
        uGlbFinMask: su.uGlbFinMask || { value: new THREE.Vector4(0.125, 0.26, 0.18, 0.285) },
        uTime: su.uTime || causticUniforms.uTime,
        uCausticCol: su.uCausticCol || causticUniforms.uCausticCol,
        uCausticStr: su.uCausticStr || causticUniforms.uCausticStr,
        uSunDir: su.uSunDir || causticUniforms.uSunDir,
      }
      return patchMaterial(mat, sharedKey, {
        uniforms,
        vertex: [
          [
            '#include <common>',
            WORLD_PARS +
              '\n' +
              UTIME_UNIFORM_GUARD +
              '\n' +
              [
                'attribute float aFishU;',
                'uniform highp float uSwimPhase;',
                'uniform float uSwimAmp, uFishKind, uFishLen, uTailFreqScale, uLocalFwdZ;',
                'uniform vec3 uGlbSwimProfile;',
                'uniform vec4 uGlbFinMask;',
                'varying vec2 vAqFishUv;',
                'varying float vAqFishU;',
                'varying float vAqFishY;',
              ].join('\n'),
          ],
          [
            '#include <beginnormal_vertex>',
            [
              'float aqFu = clamp(aFishU, 0.0, 1.0);',
              'float aqFishLenSafe = max(0.05, uFishLen);',
              'float aqIsGlb = step(2.5, uFishKind);',
              'float aqEnvProc = pow(clamp((aqFu - 0.10) / 0.90, 0.0, 1.0), 1.45);',
              'float aqEnvGlb = pow(clamp((aqFu - 0.24) / 0.76, 0.0, 1.0), 1.65);',
              'float aqEnv = mix(aqEnvProc, aqEnvGlb, aqIsGlb);',
              'float aqWaveK = mix(5.2, 3.6, aqIsGlb);',
              'float aqWavePh = uSwimPhase * uTailFreqScale - aqFu * aqWaveK;',
              'float aqSwayScale = mix(1.0, uGlbSwimProfile.x, aqIsGlb);',
              'float aqAmpLocal = aqFishLenSafe * 0.16 * min(1.35, uSwimAmp) * aqEnv;',
              'float aqActiveBody = step(uFishKind, 1.49) + aqIsGlb;',
              'float aqSway = sin(aqWavePh) * aqAmpLocal * aqSwayScale * aqActiveBody;',
              'float aqSlope = cos(aqWavePh) * (aqWaveK / aqFishLenSafe) * aqAmpLocal * aqSwayScale * aqActiveBody;',
              'float aqFwdZ = step(0.5, uLocalFwdZ);',
              'float aqLatPos = mix(position.z, position.x, aqFwdZ);',
              'float aqLatNorm = abs(aqLatPos) / aqFishLenSafe;',
              'float aqYNorm = abs(position.y) / aqFishLenSafe;',
              'float aqGillMask = aqIsGlb * smoothstep(0.16, 0.22, aqFu) * smoothstep(0.32, 0.24, aqFu) * smoothstep(0.20, 0.05, aqYNorm);',
              'float aqGillPulse = sin(uTime * 3.8 + uSwimPhase * 0.14) * (aqFishLenSafe * 0.0032) * aqGillMask;',
              'float aqPecMask = aqIsGlb * smoothstep(uGlbFinMask.x, uGlbFinMask.y, aqLatNorm) * smoothstep(0.14, 0.26, aqFu) * smoothstep(0.60, 0.34, aqFu);',
              'float aqPecPhase = uSwimPhase * 1.125 + aqLatNorm * 9.0;',
              'float aqPecFlutter = sin(aqPecPhase) * (aqFishLenSafe * uGlbSwimProfile.z) * aqPecMask * min(1.35, uSwimAmp);',
              'float aqPecFeather = cos(aqPecPhase) * (aqFishLenSafe * uGlbSwimProfile.z * 0.65) * aqPecMask * min(1.35, uSwimAmp);',
              'float aqFinYMask = aqIsGlb * smoothstep(uGlbFinMask.z, uGlbFinMask.w, aqYNorm) * smoothstep(0.20, 0.42, aqFu);',
              'float aqFinRipple = sin(uSwimPhase * 0.825 * uTailFreqScale - aqFu * 6.8 - aqYNorm * 4.2) * (aqFishLenSafe * uGlbSwimProfile.y) * aqFinYMask * min(1.35, uSwimAmp);',
              'float aqSwayLat = aqSway + aqFinRipple;',
              'vAqFishUv = uv;',
              'vAqFishU = aqFu;',
              'vAqFishY = normal.y;',
              'if (aqFwdZ > 0.5) {',
              '  objectNormal.z -= aqSlope * objectNormal.x;',
              '} else {',
              '  objectNormal.x -= aqSlope * objectNormal.z;',
              '}',
              'if (!(dot(objectNormal, objectNormal) > 1e-5)) objectNormal = vec3(0.0, 1.0, 0.0);',
              'objectNormal = normalize(objectNormal);',
              'if (!(dot(objectNormal, objectNormal) > 0.5)) objectNormal = vec3(0.0, 1.0, 0.0);',
            ].join('\n'),
          ],
          [
            '#include <begin_vertex>',
            [
              'float aqArcComp = min(0.04 * aqFishLenSafe, 0.5 * aqSlope * aqSlope * aqFishLenSafe * 0.08) * aqActiveBody;',
              'if (aqFwdZ > 0.5) {',
              '  transformed.x += aqSwayLat + aqGillPulse * sign(aqLatPos);',
              '  transformed.z += aqPecFlutter * 0.85 + aqArcComp;',
              '} else {',
              '  transformed.z += aqSwayLat + aqGillPulse * sign(aqLatPos);',
              '  transformed.x += aqPecFlutter * 0.85 + aqArcComp;',
              '}',
              'transformed.y += aqPecFeather * sign(aqLatPos) * 0.62;',
            ].join('\n'),
          ],
          WORLD_VERTEX[1],
        ],
        fragment: [
          [
            '#include <common>',
            WORLD_PARS +
              '\n' +
              UTIME_UNIFORM_GUARD +
              '\n' +
              [
                '#ifndef AQ_CAUSTIC_COMMON_UNIFORMS',
                '#define AQ_CAUSTIC_COMMON_UNIFORMS',
                'uniform vec3 uCausticCol, uSunDir;',
                'uniform float uCausticStr;',
                '#endif',
                'uniform float uIridescence, uFishKind, uScaleSheen;',
                'uniform vec3 uIridescentCol;',
                'varying vec2 vAqFishUv;',
                'varying float vAqFishU, vAqFishY;',
                'vec2 aqFishScale(vec2 uv, float u) {',
                '  vec2 g = vec2(uv.x * 38.0, uv.y * 22.0);',
                '  vec2 a = fract(g) - 0.5;',
                '  vec2 b = fract(g + 0.5) - 0.5;',
                '  float da = abs(a.x) * 0.82 + abs(a.y);',
                '  float db = abs(b.x) * 0.82 + abs(b.y);',
                '  float sdf = min(da, db);',
                '  float mask = smoothstep(0.18, 0.26, u) * smoothstep(0.96, 0.84, u);',
                '  float dome = smoothstep(0.54, 0.14, sdf) * mask;',
                '  float rim = smoothstep(0.36, 0.50, sdf) * smoothstep(0.58, 0.46, sdf) * mask;',
                '  return vec2(dome, rim);',
                '}',
                'float aqFishFinRay(vec2 uv) {',
                '  float r1 = 0.5 + 0.5 * sin(uv.y * 42.0 + uv.x * 3.5);',
                '  float r2 = 0.5 + 0.5 * sin(uv.y * 84.0 - uv.x * 2.0);',
                '  return mix(r1, r1 * 0.65 + r2 * 0.35, smoothstep(0.35, 0.85, uv.x));',
                '}',
                'float aqFishCaust(highp vec2 p, highp float t) {',
                '  float a = sin(p.x * 3.1 + sin(p.y * 2.6 + t * 1.4) * 1.25 + t * 1.15);',
                '  float b = cos(p.y * 3.4 + cos(p.x * 2.8 - t * 1.2) * 1.25 - t * 1.05);',
                '  return pow(1.0 - clamp(abs(a * 0.46 + b * 0.46), 0.0, 1.0), 2.3);',
                '}',
              ].join('\n'),
          ],
          [
            '#include <roughnessmap_fragment>',
            [
              '{',
              '  float aqPxR = length(fwidth(vAqWorld));',
              '  float aqFadeR = 1.0 - smoothstep(0.0022, 0.009, aqPxR);',
              '  if (uFishKind < 0.5) {',
              '    vec2 scR = aqFishScale(vAqFishUv, vAqFishU);',
              '    roughnessFactor = clamp(roughnessFactor + (scR.y * 0.09 - scR.x * 0.05) * aqFadeR + (1.0 - aqFadeR) * 0.04, 0.06, 0.78);',
              '    diffuseColor.rgb *= mix(0.88, 1.12, smoothstep(-0.65, 0.65, -vAqFishY));',
              '    diffuseColor.rgb *= (1.0 - scR.y * 0.09 * aqFadeR);',
              '    float gillCurveU = 0.225 - 0.028 * vAqFishY * vAqFishY;',
              '    float gillArc = exp(-pow((vAqFishU - gillCurveU) / 0.012, 2.0)) * smoothstep(0.68, 0.12, abs(vAqFishY));',
              '    diffuseColor.rgb *= (1.0 - 0.22 * gillArc);',
              '  } else if (uFishKind < 2.5) {',
              '    float rayR = aqFishFinRay(vAqFishUv);',
              '    diffuseColor.rgb *= (0.86 + 0.22 * rayR);',
              '    diffuseColor.a *= mix(1.0, 0.38 + 0.44 * rayR, smoothstep(0.42, 1.0, vAqFishUv.x));',
              '    roughnessFactor = clamp(roughnessFactor + (1.0 - rayR) * 0.08, 0.12, 0.85);',
              '  } else {',
              '    roughnessFactor = clamp(roughnessFactor * 0.82, 0.10, 0.72);',
              '  }',
              '}',
            ].join('\n'),
          ],
          [
            '#include <normal_fragment_maps>',
            [
              '{',
              '  if (!(dot(normal, normal) > 0.5)) normal = vec3(0.0, 1.0, 0.0);',
              '  float aqPxN = length(fwidth(vAqWorld));',
              '  float aqFadeN = 1.0 - smoothstep(0.0022, 0.009, aqPxN);',
              '  vec2 scN = aqFishScale(vAqFishUv, vAqFishU);',
              '  float rayN = aqFishFinRay(vAqFishUv);',
              '  float aqBumpH = 0.0;',
              '  if (uFishKind < 0.5) {',
              '    aqBumpH = (scN.x * 0.0055 - scN.y * 0.0030) * aqFadeN;',
              '  } else if (uFishKind < 2.5) {',
              '    aqBumpH = (rayN - 0.5) * 0.0032 * aqFadeN;',
              '  }',
              '  vec3 aqDx = dFdx(vViewPosition);',
              '  vec3 aqDy = dFdy(vViewPosition);',
              '  vec3 aqR1 = cross(aqDy, normal);',
              '  vec3 aqR2 = cross(normal, aqDx);',
              '  float aqDet = dot(aqDx, aqR1);',
              '  vec3 aqPert = (dFdx(aqBumpH) * aqR1 + dFdy(aqBumpH) * aqR2) / max(0.00001, abs(aqDet));',
              '  normal = normal - sign(aqDet) * clamp(aqPert, vec3(-0.26), vec3(0.26));',
              '  if (!(dot(normal, normal) > 0.5)) normal = vec3(0.0, 1.0, 0.0);',
              '  normal = normalize(normal);',
              '}',
            ].join('\n'),
          ],
          [
            '#include <emissivemap_fragment>',
            [
              '{',
              '  float aqPxE = length(fwidth(vAqWorld));',
              '  float aqFadeE = 1.0 - smoothstep(0.0022, 0.009, aqPxE);',
              '  float nv = clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0);',
              '  float fres = pow(1.0 - nv, 2.4);',
              '  if (uFishKind < 0.5) {',
              '    vec2 scE = aqFishScale(vAqFishUv, vAqFishU);',
              '    float latIrid = exp(-pow(vAqFishY / 0.14, 2.0)) * smoothstep(0.20, 0.32, vAqFishU) * smoothstep(0.92, 0.78, vAqFishU);',
              '    totalEmissiveRadiance += mix(diffuseColor.rgb, vec3(0.85, 0.96, 1.0), 0.35) * (uScaleSheen * fres * (0.85 + 0.35 * scE.x * aqFadeE));',
              '    if (uIridescence > 0.001) {',
              '      totalEmissiveRadiance += uIridescentCol * fres * uIridescence * (0.72 + 0.58 * latIrid);',
              '    } else if (uScaleSheen > 0.05) {',
              '      totalEmissiveRadiance += uIridescentCol * fres * (0.045 * latIrid);',
              '    }',
              '  } else if (uFishKind < 2.5) {',
              '    float rayE = aqFishFinRay(vAqFishUv);',
              '    totalEmissiveRadiance += diffuseColor.rgb * (0.08 + 0.18 * (1.0 - nv) * (0.65 + 0.35 * rayE));',
              '  } else {',
              '    totalEmissiveRadiance += mix(diffuseColor.rgb, vec3(0.84, 0.96, 1.0), 0.28) * (uScaleSheen * fres * 0.65);',
              '    if (uIridescence > 0.001) {',
              '      totalEmissiveRadiance += uIridescentCol * fres * uIridescence * 0.55;',
              '    }',
              '  }',
              '}',
            ].join('\n'),
          ],
          [
            '#include <aomap_fragment>',
            [
              '{',
              '  vec3 wnFish = dot(vAqWorldN, vAqWorldN) > 1e-6 ? normalize(vAqWorldN) : vec3(0.0, 1.0, 0.0);',
              '  float upBack = smoothstep(-0.08, 0.78, wnFish.y);',
              '  float sunFace = max(0.25, dot(wnFish, normalize(uSunDir)) * 0.55 + 0.45);',
              '  highp vec2 fProj = (vAqWorld.xz - normalize(uSunDir).xz * (vAqWorld.y * 0.22)) * 2.1;',
              '  float fc1 = aqFishCaust(fProj, uTime);',
              '  float fc2 = aqFishCaust(fProj * 1.36 + vec2(3.1, -1.7), -uTime * 0.85);',
              '  float fCaust = fc1 * 0.65 + fc2 * 0.55;',
              '  float caustScale = uFishKind < 0.5 ? 0.52 : (uFishKind >= 2.5 ? 0.42 : 0.24);',
              '  reflectedLight.directDiffuse += mix(vec3(0.35), diffuseColor.rgb, 0.65) * uCausticCol * (fCaust * upBack * sunFace * uCausticStr * caustScale);',
              '}',
            ].join('\n'),
          ],
          ['#include <opaque_fragment>', OPAQUE_CLAMP_CODE],
        ],
      })
    }

    function makeGlassFresnelMat(THREE_REF, opts) {
      const T = THREE_REF || THREE
      const o = opts || {}
      const baseOpacity = o.baseOpacity !== undefined ? o.baseOpacity : 0.08
      const edgeOpacity = o.edgeOpacity !== undefined ? o.edgeOpacity : 0.42
      const edgeColor = o.edgeColor !== undefined ? o.edgeColor : 0x9ef7ea
      const mat = new T.MeshPhysicalMaterial({
        color: o.color !== undefined ? o.color : 0xdffaff,
        transparent: true,
        opacity: baseOpacity,
        depthWrite: false,
        roughness: o.roughness !== undefined ? o.roughness : 0.05,
        metalness: o.metalness !== undefined ? o.metalness : 0.04,
        ior: 1.52,
        reflectivity: 0.92,
        clearcoat: o.clearcoat !== undefined ? o.clearcoat : 1.0,
        clearcoatRoughness: 0.04,
        envMapIntensity: o.envMapIntensity !== undefined ? o.envMapIntensity : 1.85,
        side: o.side !== undefined ? o.side : T.DoubleSide,
      })
      // 嚴禁開啟 transmission > 0，改用 Schlick Fresnel 掠射高光反射與透明度調製
      mat.transmission = 0
      return patchMaterial(mat, o.key || 'glass_fresnel_v1', {
        uniforms: {
          uGlassBaseAlpha: { value: baseOpacity },
          uGlassEdgeAlpha: { value: edgeOpacity },
          uGlassEdgeCol: { value: new T.Color(edgeColor) },
        },
        fragment: [
          [
            '#include <common>',
            'uniform float uGlassBaseAlpha, uGlassEdgeAlpha;\nuniform vec3 uGlassEdgeCol;',
          ],
          [
            '#include <normal_fragment_maps>',
            [
              '{',
              '  float nv = clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0);',
              '  float fres = pow(1.0 - nv, 3.8);',
              '  diffuseColor.a = clamp(mix(uGlassBaseAlpha, uGlassEdgeAlpha, fres), 0.02, 0.92);',
              '  diffuseColor.rgb = mix(diffuseColor.rgb, uGlassEdgeCol, fres * 0.55);',
              '}',
            ].join('\n'),
          ],
          ['#include <opaque_fragment>', OPAQUE_CLAMP_CODE],
        ],
      })
    }

    function addBaroqueFloorPatch(mat, key, hallUniforms) {
      const hu = hallUniforms || {}
      return patchMaterial(mat, key || 'baroque_floor_v2', {
        uniforms: {
          uAqDetailTex: { value: detailNoise },
          uLampCol: hu.uLampCol || { value: new THREE.Color(0xffc96b) },
          uLampRad: hu.uLampRad || { value: 0.16 },
        },
        vertex: WORLD_VERTEX,
        fragment: [
          [
            '#include <common>',
            WORLD_PARS + '\nuniform sampler2D uAqDetailTex;\nuniform vec3 uLampCol;\nuniform float uLampRad;',
          ],
          [
            '#include <normal_fragment_maps>',
            [
              '{',
              '  vec2 pXZ = vAqWorld.xz;',
              '  float r = length(pXZ);',
              '  float ang = atan(pXZ.y, pXZ.x);',
              '  float fwR = max(0.0025, fwidth(r));',
              '  float fwAng = max(0.0005, fwidth(ang));',
              '  // 16 瓣極座標放射星芒拼花與同心嵌金銅條',
              '  float sector = (ang + 3.14159265) / 6.28318530 * 16.0;',
              '  float secIdx = floor(sector);',
              '  float secF = fract(sector);',
              '  float isEven = mod(secIdx, 2.0);',
              '  float radialSeam = min(secF, 1.0 - secF) * (r * 0.392699);',
              '  float ringSeam = 1.0;',
              '  ringSeam = min(ringSeam, abs(r - 4.50));',
              '  ringSeam = min(ringSeam, abs(r - 6.45));',
              '  ringSeam = min(ringSeam, abs(r - 8.35));',
              '  ringSeam = min(ringSeam, abs(r - 11.20));',
              '  ringSeam = min(ringSeam, abs(r - 14.30));',
              '  // 基礎區域石材配色與天然石脈偏移（相鄰板材截然不同）',
              '  float slabId = secIdx + floor(r * 0.42) * 19.0;',
              '  vec2 veinUv = pXZ * 0.16 + vec2(fract(slabId * 0.37), fract(slabId * 0.71));',
              '  vec4 d1 = texture2D(uAqDetailTex, veinUv);',
              '  vec4 d2 = texture2D(uAqDetailTex, pXZ * 0.68 + vec2(d1.r * 0.25, d1.g * 0.22));',
              '  float vLine = pow(max(0.0, 1.0 - abs(sin((pXZ.x * 0.85 + pXZ.y * 0.55 + d1.r * 2.4) * 3.14159)) * 4.5), 2.2);',
              '  vec3 colIvory = mix(vec3(0.86, 0.81, 0.73), vec3(0.63, 0.57, 0.50), vLine * 0.65) * (0.94 + d2.r * 0.10);',
              '  vec3 colSiena = mix(vec3(0.72, 0.58, 0.40), vec3(0.52, 0.39, 0.25), vLine * 0.70) * (0.93 + d2.g * 0.12);',
              '  vec3 colPortoro = mix(vec3(0.09, 0.085, 0.082), vec3(0.78, 0.58, 0.26), pow(vLine, 1.9) * 0.72);',
              '  vec3 stoneCol = colIvory;',
              '  float stoneRough = 0.26 + vLine * 0.05 + (d2.b - 0.5) * 0.05;',
              '  if (r < 4.52) {',
              '    stoneCol = colPortoro; stoneRough = 0.25 + vLine * 0.05;',
              '  } else if (r < 8.35) {',
              '    float starEdge = r - (6.45 + (0.5 - abs(secF - 0.5)) * 2.65);',
              '    stoneCol = (starEdge < 0.0 ? (isEven > 0.5 ? colIvory : colSiena) : (isEven > 0.5 ? colSiena : colIvory));',
              '    stoneRough = (isEven > 0.5 ? 0.26 : 0.30) + (d2.r - 0.5) * 0.05;',
              '  } else if (r < 11.20) {',
              '    float alt = mod(floor(sector + 0.5), 2.0);',
              '    stoneCol = alt > 0.5 ? colIvory : mix(colIvory, colSiena, 0.42);',
              '    stoneRough = 0.27 + (d2.r - 0.5) * 0.05;',
              '  } else if (r < 14.30) {',
              '    stoneCol = mod(floor(sector * 2.0), 2.0) > 0.5 ? colIvory : colSiena * 0.96;',
              '    stoneRough = 0.29 + (d2.r - 0.5) * 0.05;',
              '  } else {',
              '    stoneCol = colPortoro; stoneRough = 0.26;',
              '  }',
              '  // 同心嵌金銅條（4.50, 6.45, 8.35, 11.20, 14.30）',
              '  float brassMask = 1.0 - smoothstep(0.022, 0.028 + fwR, ringSeam);',
              '  // 放射與環形 3mm 灰縫凹槽（fwidth 抗鋸齒）',
              '  float groutDist = min(radialSeam, ringSeam);',
              '  float groutMask = (1.0 - smoothstep(0.004, 0.011 + fwR * 1.4, groutDist)) * (1.0 - brassMask);',
              '  // 切邊微倒角法線擾動',
              '  float bevelH = brassMask * 0.006 - groutMask * 0.014 + (d2.b - 0.5) * 0.003;',
              '  vec3 fdx = dFdx(vViewPosition);',
              '  vec3 fdy = dFdy(vViewPosition);',
              '  vec3 r1 = cross(fdy, normal);',
              '  vec3 r2 = cross(normal, fdx);',
              '  float det = dot(fdx, r1);',
              '  vec3 pert = (dFdx(bevelH) * r1 + dFdy(bevelH) * r2) / max(0.00001, abs(det));',
              '  normal = normal - sign(det) * clamp(pert, vec3(-0.18), vec3(0.18));',
              '  if (!(dot(normal, normal) > 0.5)) normal = vec3(0.0, 1.0, 0.0);',
              '  normal = normalize(normal);',
              '  diffuseColor.rgb = mix(stoneCol, vec3(0.16, 0.13, 0.10), groutMask * 0.72);',
              '  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.88, 0.68, 0.28), brassMask);',
              '  roughnessFactor = clamp(mix(mix(stoneRough, 0.82, groutMask), 0.19, brassMask), 0.16, 0.96);',
              '  metalnessFactor = mix(0.02, 0.88, brassMask);',
              '}',
            ].join('\n'),
          ],
          [
            '#include <aomap_fragment>',
            [
              '{',
              '  vec2 qXZ = vAqWorld.xz;',
              '  float qr = length(qXZ);',
              '  float qa = atan(qXZ.y, qXZ.x);',
              '  // 中央環狀魚缸基座接觸 AO',
              '  float aoRing = 1.0 - 0.58 * exp(-max(0.0, qr - 4.20) * 2.4);',
              '  // 12 根科林斯柱礎接觸 AO (COL_R = 12.6, offset = PI/12)',
              '  float colStep = 0.52359877;',
              '  float colIdx = floor((qa - 0.26179938) / colStep + 0.5);',
              '  float colAng = colIdx * colStep + 0.26179938;',
              '  float dCol = length(qXZ - vec2(cos(colAng), sin(colAng)) * 12.6);',
              '  float aoCol = 1.0 - 0.55 * exp(-max(0.0, dCol - 0.72) * 2.8);',
              '  // 8 座個人魚缸展台接觸 AO (PED_R = 9.2, base = PI*0.5 - PI/8)',
              '  float pedStep = 0.78539816;',
              '  float pedBase = 1.17809724;',
              '  float pedIdx = floor((qa - pedBase) / pedStep + 0.5);',
              '  float pedAng = pedIdx * pedStep + pedBase;',
              '  float dPed = length(qXZ - vec2(cos(pedAng), sin(pedAng)) * 9.2);',
              '  float aoPed = 1.0 - 0.52 * exp(-max(0.0, dPed - 0.85) * 2.6);',
              '  // 外牆護牆板牆腳接觸 AO',
              '  float aoWall = 1.0 - 0.48 * smoothstep(14.6, 15.55, qr);',
              '  float floorAo = clamp(min(min(aoRing, aoCol), min(aoPed, aoWall)), 0.25, 1.0);',
              '  reflectedLight.indirectDiffuse *= floorAo;',
              '  reflectedLight.indirectSpecular *= mix(0.28, 1.0, floorAo * floorAo);',
              '  reflectedLight.directDiffuse *= mix(0.72, 1.0, floorAo);',
              '}',
            ].join('\n'),
          ],
          ['#include <opaque_fragment>', OPAQUE_CLAMP_CODE],
        ],
      })
    }

    function addHallArchPatch(mat, key, hallUniforms, opts) {
      const o = opts || {}
      const hu = hallUniforms || {}
      const ashlar = o.ashlar ? 1.0 : 0.0
      const blockW = o.blockW !== undefined ? o.blockW : 1.45
      const blockH = o.blockH !== undefined ? o.blockH : 0.74
      const cylRadius = o.cylRadius !== undefined ? o.cylRadius : 0.0
      const modeId = o.creviceMode === 'column' ? 1.0 : o.creviceMode === 'pedestal' ? 2.0 : o.creviceMode === 'ringBase' ? 3.0 : 0.0
      return patchMaterial(mat, key || 'hall_arch_v2', {
        uniforms: {
          uAqDetailTex: { value: detailNoise },
          uLampCol: hu.uLampCol || { value: new THREE.Color(0xffc96b) },
          uLampRad: hu.uLampRad || { value: 0.16 },
          uArchAshlar: { value: ashlar },
          uBlockW: { value: blockW },
          uBlockH: { value: blockH },
          uCylR: { value: cylRadius },
          uCreviceMode: { value: modeId },
        },
        vertex: WORLD_VERTEX,
        fragment: [
          [
            '#include <common>',
            WORLD_PARS + '\nuniform sampler2D uAqDetailTex;\nuniform vec3 uLampCol;\nuniform float uLampRad, uArchAshlar, uBlockW, uBlockH, uCylR, uCreviceMode;',
          ],
          [
            '#include <normal_fragment_maps>',
            [
              '{',
              '  if (!(dot(normal, normal) > 0.5)) normal = vec3(0.0, 1.0, 0.0);',
              '  vec3 wn = dot(vAqWorldN, vAqWorldN) > 1e-6 ? normalize(vAqWorldN) : vec3(0.0, 1.0, 0.0);',
              '  vec3 an = abs(wn);',
              '  vec2 tUv = (an.x > an.z ? vAqWorld.zy : vAqWorld.xy) * 0.65;',
              '  if (an.y > 0.66) tUv = vAqWorld.xz * 0.65;',
              '  vec4 dn1 = texture2D(uAqDetailTex, tUv * 0.52);',
              '  vec4 dn2 = texture2D(uAqDetailTex, tUv * 2.1 + vec2(0.19, 0.43));',
              '  float pxSize = length(fwidth(vAqWorld));',
              '  float fade = 1.0 - smoothstep(0.16, 0.65, pxSize / 0.055);',
              '  float seamH = 0.0;',
              '  if (uArchAshlar > 0.5) {',
              '    float uCoord = uCylR > 0.5 ? (atan(vAqWorld.z, vAqWorld.x) * uCylR) : (an.x > an.z ? vAqWorld.z : vAqWorld.x);',
              '    float row = floor(vAqWorld.y / max(0.1, uBlockH));',
              '    float uOff = mod(row, 2.0) * (uBlockW * 0.5);',
              '    float bu = (uCoord + uOff) / max(0.1, uBlockW);',
              '    float bv = vAqWorld.y / max(0.1, uBlockH);',
              '    float colId = floor(bu);',
              '    float fu = min(fract(bu), 1.0 - fract(bu)) * uBlockW;',
              '    float fv = min(fract(bv), 1.0 - fract(bv)) * uBlockH;',
              '    float seamD = min(fu, fv);',
              '    float fw = max(0.004, pxSize * 0.9);',
              '    float sMask = (1.0 - smoothstep(0.005, 0.015 + fw, seamD)) * fade;',
              '    float toneVar = (fract(sin(colId * 12.9898 + row * 78.233) * 43758.5453) - 0.5) * 0.08;',
              '    diffuseColor.rgb *= (1.0 + toneVar);',
              '    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.46, sMask);',
              '    roughnessFactor = clamp(mix(roughnessFactor, 0.76, sMask), 0.08, 0.98);',
              '    seamH = -sMask * 0.022;',
              '  }',
              '  float hMicro = ((dn1.r - 0.5) * 0.58 + (dn2.b - 0.5) * 0.42) * 0.016 * fade + seamH;',
              '  vec3 dx = dFdx(vViewPosition);',
              '  vec3 dy = dFdy(vViewPosition);',
              '  vec3 r1 = cross(dy, normal);',
              '  vec3 r2 = cross(normal, dx);',
              '  float det = dot(dx, r1);',
              '  vec3 pert = (dFdx(hMicro) * r1 + dFdy(hMicro) * r2) / max(0.00001, abs(det));',
              '  normal = normal - sign(det) * clamp(pert, vec3(-0.22), vec3(0.22));',
              '  if (!(dot(normal, normal) > 0.5)) normal = vec3(0.0, 1.0, 0.0);',
              '  normal = normalize(normal);',
              '  diffuseColor.rgb *= 1.0 + ((dn1.g - 0.5) * 0.65 + (dn2.a - 0.5) * 0.35) * 0.05 * fade;',
              '  roughnessFactor = clamp(roughnessFactor + (dn2.r - 0.5) * 0.08 * fade, 0.08, 0.96);',
              '  if (uCreviceMode >= 0.5 && uCreviceMode < 1.5) {',
              '    vec2 cvUv = (vAqWorld.xz * 0.42 + vec2(vAqWorld.y * 0.24, -vAqWorld.y * 0.19)) + vec2(dn1.r - 0.5, dn1.g - 0.5) * 0.55;',
              '    vec4 cvD = texture2D(uAqDetailTex, cvUv * 0.65);',
              '    float cVein = pow(max(0.0, 1.0 - abs(sin((vAqWorld.x * 1.15 + vAqWorld.y * 0.85 + vAqWorld.z * 1.05 + cvD.r * 2.4) * 3.14159)) * 5.2), 2.2);',
              '    float cGold = pow(max(0.0, 1.0 - abs(sin((vAqWorld.z * 1.6 - vAqWorld.y * 1.2 + cvD.g * 2.2) * 3.14159)) * 9.5), 3.0);',
              '    vec3 cCol = mix(vec3(0.93, 0.90, 0.84), vec3(0.46, 0.43, 0.40), cVein * 0.58 * fade);',
              '    cCol = mix(cCol, vec3(0.76, 0.60, 0.34), cGold * 0.42 * fade);',
              '    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * cCol * 1.06, 0.62);',
              '    roughnessFactor = clamp(roughnessFactor + cVein * 0.06, 0.14, 0.92);',
              '  }',
              '}',
            ].join('\n'),
          ],
          [
            '#include <emissivemap_fragment>',
            [
              '{',
              '  if (uCreviceMode < 1.5) {',
              '    float qa = atan(vAqWorld.z, vAqWorld.x);',
              '    float scStep = 0.52359877;',
              '    float scIdx = floor(qa / scStep + 0.5);',
              '    float scAng = scIdx * scStep;',
              '    vec3 scPos = vec3(cos(scAng) * 14.85, 4.05, sin(scAng) * 14.85);',
              '    float dSc = length(vAqWorld - scPos);',
              '    float sconceFalloff = 1.0 / (1.0 + dSc * dSc * 0.28);',
              '    totalEmissiveRadiance += diffuseColor.rgb * uLampCol * (sconceFalloff * uLampRad * 0.72);',
              '  } else if (uCreviceMode < 2.5) {',
              '    float vitGlow = exp(-pow((vAqWorld.y - 1.30) * 3.8, 2.0));',
              '    totalEmissiveRadiance += diffuseColor.rgb * uLampCol * (vitGlow * (0.08 + uLampRad * 0.16));',
              '  }',
              '}',
            ].join('\n'),
          ],
          [
            '#include <aomap_fragment>',
            [
              '{',
              '  float archAo = 1.0;',
              '  if (uCreviceMode < 0.5) {',
              '    float aBase = mix(0.56, 1.0, smoothstep(0.0, 0.65, vAqWorld.y));',
              '    float aDado = 1.0 - 0.34 * exp(-abs(vAqWorld.y - 2.32) * 5.0);',
              '    float aCornice = mix(1.0, 0.52, smoothstep(8.15, 9.25, vAqWorld.y));',
              '    archAo = aBase * aDado * aCornice;',
              '  } else if (uCreviceMode < 1.5) {',
              '    float aFoot = mix(0.62, 1.0, smoothstep(0.0, 0.45, vAqWorld.y));',
              '    float aNeck = 1.0 - 0.32 * exp(-pow((vAqWorld.y - 7.85) * 1.9, 2.0));',
              '    vec2 radDir = length(vAqWorld.xz) > 0.01 ? normalize(vAqWorld.xz) : vec2(1.0, 0.0);',
              '    float fluteAo = 0.78 + 0.22 * clamp(abs(dot(normalize(vAqWorldN.xz + vec2(1e-5)), radDir)), 0.0, 1.0);',
              '    archAo = aFoot * aNeck * fluteAo;',
              '  } else {',
              '    float aFoot = mix(0.55, 1.0, smoothstep(0.0, 0.35, vAqWorld.y));',
              '    float aTop = 1.0 - 0.28 * exp(-pow((vAqWorld.y - 1.15) * 6.0, 2.0));',
              '    archAo = aFoot * aTop;',
              '  }',
              '  reflectedLight.indirectDiffuse *= archAo;',
              '  reflectedLight.indirectSpecular *= mix(0.35, 1.0, archAo);',
              '}',
            ].join('\n'),
          ],
          ['#include <opaque_fragment>', OPAQUE_CLAMP_CODE],
        ],
      })
    }

    function addMarbleColumnPatch(mat, key, hallUniforms) {
      const hu = hallUniforms || {}
      return patchMaterial(mat, key || 'hall_marble_column_v1', {
        uniforms: {
          uAqDetailTex: { value: detailNoise },
          uLampCol: hu.uLampCol || { value: new THREE.Color(0xffc96b) },
          uLampRad: hu.uLampRad || { value: 0.16 },
        },
        vertex: [
          ['#include <common>', WORLD_PARS + '\nattribute float aFluteDepth;\nvarying float vAqFlute;'],
          [
            '#include <worldpos_vertex>',
            [
              '{',
              '  vec4 aqWp = vec4( transformed, 1.0 );',
              '  #ifdef USE_INSTANCING',
              '    aqWp = instanceMatrix * aqWp;',
              '  #endif',
              '  aqWp = modelMatrix * aqWp;',
              '  vAqWorld = aqWp.xyz;',
              '  vec3 aqWn = objectNormal;',
              '  #ifdef USE_INSTANCING',
              '    aqWn = mat3( instanceMatrix ) * aqWn;',
              '  #endif',
              '  vAqWorldN = mat3( modelMatrix ) * aqWn;',
              '  vAqFlute = clamp( aFluteDepth, 0.0, 1.0 );',
              '}',
            ].join('\n'),
          ],
        ],
        fragment: [
          [
            '#include <common>',
            WORLD_PARS + '\nvarying float vAqFlute;\nuniform sampler2D uAqDetailTex;\nuniform vec3 uLampCol;\nuniform float uLampRad;',
          ],
          [
            '#include <normal_fragment_maps>',
            [
              '{',
              '  if (!(dot(normal, normal) > 0.5)) normal = vec3(0.0, 1.0, 0.0);',
              '  float pxSize = length(fwidth(vAqWorld));',
              '  float fade = 1.0 - smoothstep(0.18, 0.72, pxSize / 0.045);',
              '  // 5 節古典堆疊大理石鼓接縫（y = 0.96..7.64）',
              '  float drumH = 1.336;',
              '  float relY = max(0.0, vAqWorld.y - 0.96);',
              '  float drumId = floor(relY / drumH);',
              '  float drumFrac = fract(relY / drumH);',
              '  float seamDist = min(drumFrac, 1.0 - drumFrac) * drumH;',
              '  float drumEdge = (vAqWorld.y > 1.05 && vAqWorld.y < 7.55) ? (1.0 - smoothstep(0.004, 0.013 + pxSize * 0.9, seamDist)) * fade : 0.0;',
              '  float drumSeed = fract(sin(drumId * 37.71 + floor(atan(vAqWorld.z, vAqWorld.x) * 3.0) * 19.3) * 43758.5453);',
              '  // 無限解析世界空間 Calacatta / Carrara 金灰大理石脈紋',
              '  vec3 mp = vAqWorld * 0.72 + vec3(drumSeed * 3.4, drumId * 1.15, -drumSeed * 2.1);',
              '  vec4 d1 = texture2D(uAqDetailTex, mp.xz * 0.45 + vec2(mp.y * 0.31, -mp.y * 0.22));',
              '  vec4 d2 = texture2D(uAqDetailTex, vec2(mp.x + mp.z, mp.y * 1.25) * 0.42 + vec2(d1.r * 0.36, d1.g * 0.28));',
              '  float pA = (mp.x * 1.35 + mp.y * 0.95 + mp.z * 1.18) + d1.r * 2.8 + d2.g * 1.4;',
              '  float veinMain = pow(max(0.0, 1.0 - abs(sin(pA * 3.14159)) * 4.8), 2.1);',
              '  float pB = (mp.x * 0.90 - mp.y * 1.42 + mp.z * 0.85) + d2.r * 2.2;',
              '  float veinSub = pow(max(0.0, 1.0 - abs(sin(pB * 3.14159 * 2.0)) * 6.5), 2.4) * 0.58;',
              '  float pG = (mp.z * 1.55 + mp.y * 1.12 - mp.x * 0.78) + d1.g * 2.4;',
              '  float veinGold = pow(max(0.0, 1.0 - abs(sin(pG * 3.14159)) * 10.5), 3.0) * 0.78;',
              '  float vein = clamp(veinMain + veinSub, 0.0, 1.0);',
              '  float drumTone = 1.0 + (drumSeed - 0.5) * 0.065;',
              '  vec3 baseIvory = vec3(0.92, 0.885, 0.825) * (0.94 + d2.r * 0.10) * drumTone;',
              '  vec3 slateCol = vec3(0.41, 0.385, 0.36);',
              '  vec3 goldCol = vec3(0.76, 0.60, 0.32);',
              '  vec3 marbleCol = mix(baseIvory, slateCol, vein * 0.62);',
              '  marbleCol = mix(marbleCol, goldCol, veinGold * 0.55);',
              '  // 接縫微凹暗色灰縫',
              '  marbleCol = mix(marbleCol, vec3(0.20, 0.18, 0.15), drumEdge * 0.68);',
              '  // 細微晶體高度微擾法線＋石鼓倒角法線',
              '  float hRel = -drumEdge * 0.024 + (d2.b - 0.5) * 0.011 * fade - vein * 0.005 * fade;',
              '  vec3 dx = dFdx(vViewPosition);',
              '  vec3 dy = dFdy(vViewPosition);',
              '  vec3 r1 = cross(dy, normal);',
              '  vec3 r2 = cross(normal, dx);',
              '  float det = dot(dx, r1);',
              '  vec3 pert = (dFdx(hRel) * r1 + dFdy(hRel) * r2) / max(0.00001, abs(det));',
              '  normal = normal - sign(det) * clamp(pert, vec3(-0.24), vec3(0.24));',
              '  if (!(dot(normal, normal) > 0.5)) normal = vec3(0.0, 1.0, 0.0);',
              '  normal = normalize(normal);',
              '  diffuseColor.rgb = marbleCol;',
              '  // 凹槽略呈霧面打磨、凸稜高度拋光對比',
              '  float baseRgh = mix(0.19, 0.34, vAqFlute);',
              '  roughnessFactor = clamp(mix(baseRgh + vein * 0.07 + (d2.r - 0.5) * 0.05, 0.78, drumEdge), 0.14, 0.94);',
              '}',
            ].join('\n'),
          ],
          [
            '#include <emissivemap_fragment>',
            [
              '{',
              '  float qa = atan(vAqWorld.z, vAqWorld.x);',
              '  float scStep = 0.52359877;',
              '  float scIdx = floor(qa / scStep + 0.5);',
              '  float scAng = scIdx * scStep;',
              '  vec3 scPos = vec3(cos(scAng) * 14.85, 4.05, sin(scAng) * 14.85);',
              '  float dSc = length(vAqWorld - scPos);',
              '  float sconceFalloff = 1.0 / (1.0 + dSc * dSc * 0.28);',
              '  totalEmissiveRadiance += diffuseColor.rgb * uLampCol * (sconceFalloff * uLampRad * 0.68);',
              '  float nv = clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0);',
              '  float polish = pow(1.0 - nv, 4.2) * (1.0 - vAqFlute * 0.65);',
              '  totalEmissiveRadiance += vec3(0.95, 0.91, 0.84) * (polish * 0.055);',
              '}',
            ].join('\n'),
          ],
          [
            '#include <aomap_fragment>',
            [
              '{',
              '  float fluteAo = mix(1.0, 0.56, vAqFlute);',
              '  float drumH2 = 1.336;',
              '  float rY2 = max(0.0, vAqWorld.y - 0.96);',
              '  float dFrac2 = fract(rY2 / drumH2);',
              '  float sD2 = min(dFrac2, 1.0 - dFrac2) * drumH2;',
              '  float drumAo = (vAqWorld.y > 1.05 && vAqWorld.y < 7.55) ? mix(0.72, 1.0, smoothstep(0.0, 0.055, sD2)) : 1.0;',
              '  float aFoot = mix(0.60, 1.0, smoothstep(0.96, 1.48, vAqWorld.y));',
              '  float aNeck = 1.0 - 0.34 * exp(-pow((vAqWorld.y - 7.62) * 2.2, 2.0));',
              '  float colAo = clamp(fluteAo * drumAo * aFoot * aNeck, 0.30, 1.0);',
              '  reflectedLight.indirectDiffuse *= colAo;',
              '  reflectedLight.indirectSpecular *= mix(0.26, 1.0, colAo * colAo);',
              '  reflectedLight.directDiffuse *= mix(0.80, 1.0, colAo);',
              '}',
            ].join('\n'),
          ],
          ['#include <opaque_fragment>', OPAQUE_CLAMP_CODE],
        ],
      })
    }

    function addSubmergedStatuePatch(mat, key, sharedUniforms, opts) {
      const o = opts || {}
      const cu = sharedUniforms || causticUniforms
      const waterLineY = o.waterLineY !== undefined ? o.waterLineY : 2.64
      return patchMaterial(mat, key || 'submerged_statue_v2', {
        uniforms: {
          uTime: cu.uTime,
          uCausticCol: cu.uCausticCol,
          uCausticStr: cu.uCausticStr,
          uSunDir: cu.uSunDir,
          uWaterLineY: { value: waterLineY },
        },
        vertex: UNDERWATER_SHADOW_VERTEX,
        fragment: [
          [
            '#include <common>',
            WORLD_PARS +
              '\n' +
              UTIME_UNIFORM_GUARD +
              '\n' +
              [
                '#ifndef AQ_CAUSTIC_COMMON_UNIFORMS',
                '#define AQ_CAUSTIC_COMMON_UNIFORMS',
                'uniform vec3 uCausticCol, uSunDir;',
                'uniform float uCausticStr;',
                '#endif',
                '#ifndef AQ_WATERLINE_UNIFORM',
                '#define AQ_WATERLINE_UNIFORM',
                'uniform float uWaterLineY;',
                '#endif',
                'float aqStatCaust(highp vec2 p, highp float t) {',
                '  float a = sin(p.x * 3.3 + sin(p.y * 2.8 + t * 1.4) * 1.2 + t * 1.15);',
                '  float b = cos(p.y * 3.5 + cos(p.x * 2.9 - t * 1.2) * 1.2 - t * 1.05);',
                '  return pow(1.0 - clamp(abs(a * 0.5 + b * 0.5), 0.0, 1.0), 2.4);',
                '}',
              ].join('\n'),
          ],
          [
            '#include <normal_fragment_maps>',
            [
              '{',
              '  float aqSlosh = sin(length(vAqWorld.xz) * 5.2 - uTime * 2.0) * 0.016 + cos(vAqWorld.x * 2.7 + vAqWorld.z * 2.3 + uTime * 1.5) * 0.012 + sin(vAqWorld.x * 7.4 - vAqWorld.z * 6.8 + uTime * 2.75) * 0.007;',
              '  float aqDynWL = uWaterLineY + aqSlosh;',
              '  float wetMask = 1.0 - smoothstep(uWaterLineY - 0.02, uWaterLineY + 0.14 + aqSlosh * 0.45, vAqWorld.y);',
              '  float subMask = 1.0 - smoothstep(aqDynWL - 0.024, aqDynWL + 0.018, vAqWorld.y);',
              '  float subD = clamp((aqDynWL - vAqWorld.y) / 2.0, 0.0, 1.0);',
              '  diffuseColor.rgb *= mix(1.0, 0.60, wetMask);',
              '  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.66, 0.89, 0.97) + vec3(0.02, 0.08, 0.12), subMask * (0.35 + 0.45 * subD));',
              '  roughnessFactor = mix(roughnessFactor, min(roughnessFactor, 0.10), wetMask);',
              '}',
            ].join('\n'),
          ],
          [
            '#include <aomap_fragment>',
            [
              '{',
              '  float aqSunShadow = 1.0;',
              '  #if defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS > 0 )',
              '    if ( receiveShadow ) {',
              '      DirectionalLightShadow aqDls = directionalLightShadows[ 0 ];',
              '      aqSunShadow = getShadow( directionalShadowMap[ 0 ], aqDls.shadowMapSize, aqDls.shadowIntensity, aqDls.shadowBias, aqDls.shadowRadius, vDirectionalShadowCoord[ 0 ] );',
              '    }',
              '  #endif',
              '  vec3 wn = dot(vAqWorldN, vAqWorldN) > 1e-6 ? normalize(vAqWorldN) : vec3(0.0, 1.0, 0.0);',
              '  float aqSlosh = sin(length(vAqWorld.xz) * 5.2 - uTime * 2.0) * 0.016 + cos(vAqWorld.x * 2.7 + vAqWorld.z * 2.3 + uTime * 1.5) * 0.012 + sin(vAqWorld.x * 7.4 - vAqWorld.z * 6.8 + uTime * 2.75) * 0.007;',
              '  float aqDynWL = uWaterLineY + aqSlosh;',
              '  float subMask = 1.0 - smoothstep(aqDynWL - 0.026, aqDynWL + 0.024, vAqWorld.y);',
              '  float meniscus = exp(-pow((vAqWorld.y - aqDynWL) / 0.014, 2.0));',
              '  float upSide = clamp(wn.y * 0.65 + 0.45, 0.0, 1.0);',
              '  reflectedLight.directDiffuse *= mix(1.0, mix(0.28, 1.0, aqSunShadow), subMask);',
              '  reflectedLight.indirectDiffuse *= mix(1.0, mix(0.32, 1.0, aqSunShadow), subMask);',
              '  reflectedLight.indirectSpecular *= mix(1.0, mix(0.36, 1.0, aqSunShadow), subMask);',
              '  highp vec2 cUv = (vAqWorld.xz - normalize(uSunDir).xz * (vAqWorld.y * 0.22)) * 2.15;',
              '  float caust = (aqStatCaust(cUv, uTime) * 0.68 + aqStatCaust(cUv * 1.42 + vec2(2.7, -1.9), -uTime * 0.88) * 0.52) * aqSunShadow;',
              '  float depthFade = exp(-max(0.0, aqDynWL - vAqWorld.y) * 0.38);',
              '  reflectedLight.directDiffuse += diffuseColor.rgb * uCausticCol * (caust * upSide * subMask * depthFade * uCausticStr * 1.28);',
              '  totalEmissiveRadiance += vec3(0.56, 0.86, 0.96) * (meniscus * 0.13 * mix(0.35, 1.0, aqSunShadow));',
              '}',
            ].join('\n'),
          ],
          ['#include <opaque_fragment>', OPAQUE_CLAMP_CODE],
        ],
      })
    }

    function createShallowWaterSim(THREE_REF, opts) {
      const T = THREE_REF || THREE
      const o = opts || {}
      const cols = o.cols || 64
      const rows = o.rows || 64
      const minX = o.minX !== undefined ? o.minX : -3.8
      const maxX = o.maxX !== undefined ? o.maxX : 3.8
      const minZ = o.minZ !== undefined ? o.minZ : -3.8
      const maxZ = o.maxZ !== undefined ? o.maxZ : 3.8
      const spanX = Math.max(0.01, maxX - minX)
      const spanZ = Math.max(0.01, maxZ - minZ)
      const insideFn = o.insideFn || (() => true)

      const count = cols * rows
      const uPrev = new Float32Array(count)
      const uCurr = new Float32Array(count)
      const uNext = new Float32Array(count)
      const mask = new Uint8Array(count)
      const texData = new Uint8Array(count * 4)

      for (let r = 0; r < rows; r++) {
        const wz = minZ + ((r + 0.5) / rows) * spanZ
        for (let c = 0; c < cols; c++) {
          const wx = minX + ((c + 0.5) / cols) * spanX
          const idx = r * cols + c
          const inside = insideFn(wx, wz) ? 1 : 0
          mask[idx] = inside
          texData[idx * 4] = 128
          texData[idx * 4 + 1] = 128
          texData[idx * 4 + 2] = 128
          texData[idx * 4 + 3] = inside ? 255 : 0
        }
      }

      const tex = new T.DataTexture(texData, cols, rows, T.RGBAFormat)
      tex.wrapS = tex.wrapT = T.ClampToEdgeWrapping
      tex.magFilter = T.LinearFilter
      tex.minFilter = T.LinearFilter
      tex.needsUpdate = true

      let curPrev = uPrev, curCurr = uCurr, curNext = uNext

      function disturb(wx, wz, radius, impulse) {
        const rRad = Math.max(0.08, radius || 0.28)
        const amp = impulse !== undefined ? impulse : 0.42
        const cMin = Math.max(1, Math.floor(((wx - rRad - minX) / spanX) * cols))
        const cMax = Math.min(cols - 2, Math.ceil(((wx + rRad - minX) / spanX) * cols))
        const rMin = Math.max(1, Math.floor(((wz - rRad - minZ) / spanZ) * rows))
        const rMax = Math.min(rows - 2, Math.ceil(((wz + rRad - minZ) / spanZ) * rows))
        const r2 = rRad * rRad
        for (let r = rMin; r <= rMax; r++) {
          const cz = minZ + ((r + 0.5) / rows) * spanZ
          for (let c = cMin; c <= cMax; c++) {
            const idx = r * cols + c
            if (!mask[idx]) continue
            const cx = minX + ((c + 0.5) / cols) * spanX
            const d2 = (cx - wx) * (cx - wx) + (cz - wz) * (cz - wz)
            if (d2 >= r2) continue
            const w = Math.exp((-d2 / Math.max(0.001, r2)) * 3.2)
            let v = curCurr[idx] + amp * w
            if (!(v >= -1.0 && v <= 1.0)) v = v > 1.0 ? 1.0 : -1.0
            curCurr[idx] = v
          }
        }
      }

      let acc = 0
      function step(dt) {
        acc += Math.min(0.05, Math.max(0.001, dt || 0.016))
        const fixed = 1 / 60
        let steps = 0
        while (acc >= fixed && steps < 2) {
          acc -= fixed
          steps++
          for (let r = 1; r < rows - 1; r++) {
            const ro = r * cols
            for (let c = 1; c < cols - 1; c++) {
              const i = ro + c
              if (!mask[i]) { curNext[i] = 0; continue }
              const hL = mask[i - 1] ? curCurr[i - 1] : curCurr[i] * 0.86
              const hR = mask[i + 1] ? curCurr[i + 1] : curCurr[i] * 0.86
              const hU = mask[i - cols] ? curCurr[i - cols] : curCurr[i] * 0.86
              const hD = mask[i + cols] ? curCurr[i + cols] : curCurr[i] * 0.86
              const lap = hL + hR + hU + hD - 4.0 * curCurr[i]
              let v = (curCurr[i] * 1.984 - curPrev[i] * 0.984) + 0.235 * lap
              if (!(v >= -1.0 && v <= 1.0)) v = v > 1.0 ? 1.0 : (v < -1.0 ? -1.0 : 0.0)
              curNext[i] = v * 0.991
            }
          }
          const tmp = curPrev
          curPrev = curCurr
          curCurr = curNext
          curNext = tmp
        }
        if (steps > 0) {
          for (let r = 1; r < rows - 1; r++) {
            const ro = r * cols
            for (let c = 1; c < cols - 1; c++) {
              const i = ro + c
              const h = curCurr[i]
              const dx = curCurr[i + 1] - curCurr[i - 1]
              const dz = curCurr[i + cols] - curCurr[i - cols]
              const oIdx = i * 4
              texData[oIdx] = Math.max(0, Math.min(255, Math.round((h * 0.5 + 0.5) * 255)))
              texData[oIdx + 1] = Math.max(0, Math.min(255, Math.round((dx * 2.4 + 0.5) * 255)))
              texData[oIdx + 2] = Math.max(0, Math.min(255, Math.round((dz * 2.4 + 0.5) * 255)))
              texData[oIdx + 3] = mask[i] ? 255 : 0
            }
          }
          tex.needsUpdate = true
        }
      }

      return { tex, cols, rows, minX, maxX, minZ, maxZ, spanX, spanZ, disturb, step }
    }

    function makeWaterSurfaceMat(THREE_REF, sharedUniforms, opts) {
      const T = THREE_REF || THREE
      const cu = sharedUniforms || causticUniforms
      const o = opts || {}
      const waveSim = o.waveSim || null
      const dummyWaveData = new Uint8Array([128, 128, 128, 255])
      const dummyWaveTex = new T.DataTexture(dummyWaveData, 1, 1, T.RGBAFormat)
      dummyWaveTex.needsUpdate = true
      const rawContours = Array.isArray(o.statueContours) ? o.statueContours : []
      const contourArr = []
      for (let i = 0; i < 12; i++) {
        const c = rawContours[i]
        contourArr.push(c ? new T.Vector3(c[0] || 0, c[1] || 0, c[2] || 0) : new T.Vector3(0, 0, 0))
      }
      const waterUniforms = {
        uCol: { value: new T.Color(o.color !== undefined ? o.color : 0x52c8e8) },
        uSkyCol: { value: new T.Color(o.skyColor !== undefined ? o.skyColor : 0xfff5de) },
        uCamPos: { value: new T.Vector3(0, 4.5, 14.2) },
        uStatueContours: { value: contourArr },
        uWaveTex: { value: waveSim ? waveSim.tex : dummyWaveTex },
        uWaveBounds: { value: waveSim ? new T.Vector4(waveSim.minX, waveSim.minZ, 1.0 / waveSim.spanX, 1.0 / waveSim.spanZ) : new T.Vector4(-4, -4, 0.125, 0.125) },
        uHasWaveSim: { value: waveSim ? 1.0 : 0.0 },
      }
      const statueSdfGlsl = [
        'uniform vec3 uStatueContours[12];',
        'vec3 aqStatueSdf(highp vec2 p) {',
        '  float d = 99.0;',
        '  vec2 g = vec2(0.0, 1.0);',
        '  for (int i = 0; i < 12; i++) {',
        '    vec3 c = uStatueContours[i];',
        '    if (c.z <= 0.001) continue;',
        '    vec2 dv = p - c.xy;',
        '    float len = max(1e-4, length(dv));',
        '    float di = len - c.z;',
        '    vec2 gi = dv / len;',
        '    float k = (i == 11) ? 0.025 : 0.13;',
        '    if (d > 50.0) {',
        '      d = di;',
        '      g = gi;',
        '    } else {',
        '      float h = clamp(0.5 + 0.5 * (di - d) / k, 0.0, 1.0);',
        '      d = mix(di, d, h) - k * h * (1.0 - h);',
        '      g = normalize(mix(gi, g, h) + vec2(1e-6));',
        '    }',
        '  }',
        '  return vec3(d, g);',
        '}',
      ].join('\n')
      const mat = new T.MeshStandardMaterial({
        color: 0xffffff,
        transparent: true,
        depthWrite: false,
        roughness: 0.08,
        metalness: 0.05,
        side: T.DoubleSide,
      })
      patchMaterial(mat, o.key || 'hall_water_surface_shadow_v2', {
        uniforms: {
          uTime: cu.uTime,
          uSunDir: cu.uSunDir,
          uCol: waterUniforms.uCol,
          uSkyCol: waterUniforms.uSkyCol,
          uCamPos: waterUniforms.uCamPos,
          uStatueContours: waterUniforms.uStatueContours,
          uWaveTex: waterUniforms.uWaveTex,
          uWaveBounds: waterUniforms.uWaveBounds,
          uHasWaveSim: waterUniforms.uHasWaveSim,
        },
        vertex: [
          ['#include <common>', WORLD_PARS + '\n' + UTIME_UNIFORM_GUARD + '\nuniform sampler2D uWaveTex;\nuniform vec4 uWaveBounds;\nuniform float uHasWaveSim;\n' + statueSdfGlsl],
          [
            '#include <begin_vertex>',
            [
              '{',
              '  vec2 aqWxz = (modelMatrix * vec4(transformed, 1.0)).xz;',
              '  float aqRw = sin(length(aqWxz) * 5.2 - uTime * 2.0) * 0.011 + cos(aqWxz.x * 2.7 + aqWxz.y * 2.3 + uTime * 1.5) * 0.008;',
              '  if (uHasWaveSim > 0.5) {',
              '    vec2 wuvV = clamp((aqWxz - uWaveBounds.xy) * uWaveBounds.zw, 0.01, 0.99);',
              '    vec4 wvV = texture2D(uWaveTex, wuvV);',
              '    aqRw += (wvV.r - 0.5) * 2.0 * 0.048 * smoothstep(0.1, 0.65, wvV.a);',
              '  }',
              '  vec3 aqSd = aqStatueSdf(aqWxz);',
              '  if (aqSd.x < 1.15) {',
              '    float dPos = max(0.0, aqSd.x);',
              '    aqRw += sin(dPos * 21.0 - uTime * 2.65) * exp(-dPos * 2.5) * 0.0085;',
              '    aqRw += exp(-dPos * 18.0) * 0.012;',
              '  }',
              '  transformed.z += aqRw;',
              '}',
            ].join('\n'),
          ],
          WORLD_VERTEX[1],
        ],
        fragment: [
          [
            '#include <common>',
            WORLD_PARS + '\n' + UTIME_UNIFORM_GUARD + '\nuniform vec3 uCol, uSkyCol, uSunDir, uCamPos;\nuniform sampler2D uWaveTex;\nuniform vec4 uWaveBounds;\nuniform float uHasWaveSim;\n' + statueSdfGlsl,
          ],
          [
            '#include <opaque_fragment>',
            [
              '{',
              '  float aqWaterShadow = 1.0;',
              '  #if defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS > 0 )',
              '    if ( receiveShadow ) {',
              '      DirectionalLightShadow aqDls = directionalLightShadows[ 0 ];',
              '      aqWaterShadow = getShadow( directionalShadowMap[ 0 ], aqDls.shadowMapSize, aqDls.shadowIntensity, aqDls.shadowBias, aqDls.shadowRadius, vDirectionalShadowCoord[ 0 ] );',
              '    }',
              '  #endif',
              '  float r = length(vAqWorld.xz);',
              '  vec3 sd = aqStatueSdf(vAqWorld.xz);',
              '  float dStat = sd.x;',
              '  vec2 gStat = sd.yz;',
              '  vec3 V = normalize(uCamPos - vAqWorld);',
              '  vec3 L = normalize(uSunDir);',
              '  float dhx = cos(vAqWorld.x * 5.4 + uTime * 1.9) * 0.045 + cos(vAqWorld.x * 9.1 - vAqWorld.z * 6.4 - uTime * 2.2) * 0.028;',
              '  float dhz = sin(vAqWorld.z * 5.8 - uTime * 1.7) * 0.045 - sin(vAqWorld.x * 6.4 + vAqWorld.z * 8.6 + uTime * 2.0) * 0.028;',
              '  float simSteep = 0.0;',
              '  if (uHasWaveSim > 0.5) {',
              '    vec2 wuvF = clamp((vAqWorld.xz - uWaveBounds.xy) * uWaveBounds.zw, 0.005, 0.995);',
              '    vec4 wvF = texture2D(uWaveTex, wuvF);',
              '    float sxSim = (wvF.g - 0.5) * 2.0;',
              '    float szSim = (wvF.b - 0.5) * 2.0;',
              '    dhx += sxSim * 1.45;',
              '    dhz += szSim * 1.45;',
              '    simSteep = clamp(length(vec2(sxSim, szSim)) * 1.65, 0.0, 1.0);',
              '  }',
              '  float dPos = max(0.0, dStat);',
              '  float lapWave = 0.0;',
              '  if (dStat < 1.65) {',
              '    float lapEnv = exp(-dPos * 1.85) * smoothstep(-0.08, 0.02, dStat);',
              '    float angMod = atan(vAqWorld.z, vAqWorld.x);',
              '    float phA = dPos * 20.0 - uTime * 2.55;',
              '    float phB = dPos * 34.0 - uTime * 3.70 + angMod * 3.0;',
              '    lapWave = (sin(phA) * 0.72 + sin(phB) * 0.28) * lapEnv;',
              '    float lapSlope = (cos(phA) * 0.155 + cos(phB) * 0.068) * lapEnv;',
              '    dhx += gStat.x * lapSlope;',
              '    dhz += gStat.y * lapSlope;',
              '  }',
              '  vec3 N = normalize(vec3(-dhx, 1.0, -dhz));',
              '  float statMeniscus = exp(-dPos * 22.0) * smoothstep(-0.06, 0.01, dStat);',
              '  float statCrest = max(0.0, lapWave);',
              '  float outerMeniscus = smoothstep(3.53, 3.63, r);',
              '  float meniscus = max(statMeniscus * 0.36 + statCrest * 0.24 + simSteep * 0.38, outerMeniscus * 0.48);',
              '  vec3 wCol = uCol;',
              '  float wAlpha = 0.22;',
              '  if (uCamPos.y >= 2.63) {',
              '    float fres = 0.03 + 0.97 * pow(1.0 - max(0.0, dot(N, V)), 4.6);',
              '    vec3 H = normalize(L + V);',
              '    float sunSpec = pow(max(0.0, dot(N, H)), 96.0) * 1.15;',
              '    vec3 litCol = mix(uCol * 0.58, uSkyCol, fres * 0.80) + uSkyCol * (sunSpec * aqWaterShadow);',
              '    vec3 shCol = mix(vec3(0.035, 0.135, 0.195), uSkyCol * 0.22, fres * 0.35);',
              '    wCol = mix(shCol, litCol, aqWaterShadow);',
              '    wCol += vec3(0.20, 0.44, 0.54) * lapWave * mix(0.45, 1.0, aqWaterShadow) * 0.28;',
              '    wCol = mix(wCol, vec3(0.66, 0.90, 0.97) * mix(0.45, 1.0, aqWaterShadow), meniscus * 0.44);',
              '    wAlpha = clamp(0.16 + fres * 0.40 + meniscus * 0.18 + abs(lapWave) * 0.08 + sunSpec * aqWaterShadow * 0.25 + (1.0 - aqWaterShadow) * 0.20, 0.14, 0.78);',
              '  } else {',
              '    float cosTheta = max(0.0, dot(-N, V));',
              '    float tir = 1.0 - smoothstep(0.42, 0.72, cosTheta);',
              '    vec3 litSub = mix(uCol * 0.78, vec3(0.70, 0.91, 0.98), tir * 0.65);',
              '    vec3 shSub = vec3(0.03, 0.12, 0.18);',
              '    wCol = mix(shSub, litSub, mix(0.35, 1.0, aqWaterShadow));',
              '    wCol += vec3(0.18, 0.42, 0.52) * lapWave * 0.24;',
              '    wCol = mix(wCol, vec3(0.66, 0.90, 0.97) * mix(0.45, 1.0, aqWaterShadow), outerMeniscus * 0.46 + statCrest * 0.18);',
              '    wAlpha = clamp(0.05 + tir * 0.30 + outerMeniscus * 0.26 + abs(lapWave) * 0.07 + (1.0 - aqWaterShadow) * 0.18, 0.05, 0.56);',
              '  }',
              '  gl_FragColor = vec4(min(wCol, vec3(6.0)), wAlpha);',
              '}',
            ].join('\n'),
          ],
          ['#include <opaque_fragment>', OPAQUE_CLAMP_CODE],
        ],
      })
      if (!mat.userData) mat.userData = {}
      mat.userData.waterUniforms = waterUniforms
      return mat
    }

    const patches = {
      patchMaterial,
      addTriplanarDetailPatch,
      addWorldCausticsPatch,
      addPlantSwayPatch,
      addFishSwimPatch,
      makeGlassFresnelMat,
      addBaroqueFloorPatch,
      addHallArchPatch,
      addMarbleColumnPatch,
      addSubmergedStatuePatch,
      createShallowWaterSim,
      makeWaterSurfaceMat,
    }

    return {
      hdrPipeline,
      envs,
      textures,
      patches,
      causticUniforms,
      bindPbrMaps,
      fetchCachedAquariumAsset,
      disposeGroup: disposeAquariumGroup,
      dispose() {
        disposed = true
        boundPbrMaterials.length = 0
        hdrPipeline.dispose()
        for (let i = 0; i < envRenderTargets.length; i++) envRenderTargets[i].dispose()
        const texKeys = Object.keys(textures)
        for (let i = 0; i < texKeys.length; i++) {
          const entry = textures[texKeys[i]]
          if (!entry) continue
          if (typeof entry.dispose === 'function') {
            entry.dispose()
          } else {
            if (entry.map && typeof entry.map.dispose === 'function') entry.map.dispose()
            if (entry.roughnessMap && typeof entry.roughnessMap.dispose === 'function') entry.roughnessMap.dispose()
            if (entry.normalMap && typeof entry.normalMap.dispose === 'function') entry.normalMap.dispose()
            if (entry.bumpMap && typeof entry.bumpMap.dispose === 'function') entry.bumpMap.dispose()
          }
        }
      },
    }
  }

  // ── 外部島嶼 TIME_STAGES（日／黃昏／夜）單向光線同步接收器 ──
  function createAquariumTimeSync(opts) {
    const o = opts || {}
    const saveKey = o.saveKey || 'luckytalk_island_v1'
    const channelName = o.channelName || 'luckytalk_island_sync'

    function normalizeTimeStageId(raw) {
      if (typeof raw !== 'string') return 'day'
      const v = raw.trim().toLowerCase()
      if (v === 'dusk' || v === 'sunset') return 'dusk'
      if (v === 'night' || v === 'moon') return 'night'
      return 'day'
    }

    function readSavedStage() {
      try {
        const raw = localStorage.getItem(saveKey)
        if (!raw) return 'day'
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === 'object') {
          if (parsed.timeStage) return normalizeTimeStageId(parsed.timeStage)
          if (parsed.stage && parsed.stage.id) return normalizeTimeStageId(parsed.stage.id)
        }
      } catch {}
      return 'day'
    }

    // 3 時段大廳與個人缸物理光線查表（戲劇化頂級博物館明暗對比 Chiaroscuro）
    const HALL_TABLE = {
      day: {
        sunAz: 0.42, sunEl: 0.90,
        skyCol: [1.0, 0.93, 0.78], skyInt: 2.35,
        oculusCol: [1.0, 0.96, 0.88], oculusMul: 1.65,
        shaftCol: [1.0, 0.90, 0.68], shaftAlpha: 0.24,
        hemiSky: [0.85, 0.78, 0.68], hemiGnd: [0.16, 0.13, 0.11], hemiInt: 0.42,
        bgCol: [0.09, 0.08, 0.07], fogCol: [0.12, 0.10, 0.09], fogDensity: 0.017,
        lampCol: [1.0, 0.76, 0.38], lampInt: 0.85,
        causticCol: [0.42, 0.95, 1.0], causticStr: 1.05,
        aquaCol: [0.18, 0.82, 0.96], aquaInt: 3.4,
        exposure: 0.94, warmth: 0.08, bloomBoost: 0.82,
      },
      dusk: {
        sunAz: 2.74, sunEl: 0.86,
        skyCol: [1.0, 0.58, 0.32], skyInt: 1.85,
        oculusCol: [1.0, 0.68, 0.42], oculusMul: 1.38,
        shaftCol: [1.0, 0.60, 0.34], shaftAlpha: 0.26,
        hemiSky: [0.88, 0.56, 0.44], hemiGnd: [0.14, 0.10, 0.12], hemiInt: 0.34,
        bgCol: [0.10, 0.06, 0.07], fogCol: [0.16, 0.09, 0.08], fogDensity: 0.020,
        lampCol: [1.0, 0.70, 0.28], lampInt: 1.55,
        causticCol: [1.0, 0.74, 0.44], causticStr: 0.88,
        aquaCol: [0.16, 0.78, 0.94], aquaInt: 3.8,
        exposure: 0.92, warmth: 0.16, bloomBoost: 0.92,
      },
      night: {
        sunAz: -0.42, sunEl: 1.08,
        skyCol: [0.44, 0.66, 1.0], skyInt: 0.80,
        oculusCol: [0.08, 0.15, 0.30], oculusMul: 0.75,
        shaftCol: [0.44, 0.64, 1.0], shaftAlpha: 0.12,
        hemiSky: [0.14, 0.24, 0.44], hemiGnd: [0.06, 0.08, 0.12], hemiInt: 0.24,
        bgCol: [0.03, 0.05, 0.10], fogCol: [0.05, 0.08, 0.16], fogDensity: 0.022,
        lampCol: [1.0, 0.74, 0.32], lampInt: 2.55,
        causticCol: [0.34, 0.70, 1.0], causticStr: 0.68,
        aquaCol: [0.14, 0.74, 1.0], aquaInt: 4.5,
        exposure: 0.96, warmth: -0.02, bloomBoost: 1.05,
      },
    }

    const TANK_TABLE = {
      day: {
        sunAz: 0.72, sunEl: 0.84,
        bgTop: [0.071, 0.153, 0.200], bgBot: [0.031, 0.071, 0.102], bgGlow: [0.184, 0.443, 0.549],
        keyCol: [1.0, 0.973, 0.922], keyInt: 2.45,
        hemiCol: [0.541, 0.843, 0.961], hemiInt: 1.05,
        rimCol: [0.416, 0.831, 0.941], rimInt: 1.0,
        rayCol: [0.600, 0.929, 1.0], rayAlpha: 0.38,
        causticCol: [0.588, 0.957, 1.0], causticStr: 0.85,
        ledCol: [0.933, 0.980, 1.0], ledMul: 1.5,
        exposure: 1.08, warmth: 0.04, bloomBoost: 1.0,
      },
      dusk: {
        sunAz: -2.18, sunEl: 0.30,
        bgTop: [0.180, 0.098, 0.133], bgBot: [0.055, 0.047, 0.086], bgGlow: [0.788, 0.435, 0.290],
        keyCol: [1.0, 0.667, 0.420], keyInt: 2.05,
        hemiCol: [0.627, 0.451, 0.541], hemiInt: 0.82,
        rimCol: [1.0, 0.573, 0.369], rimInt: 1.25,
        rayCol: [1.0, 0.714, 0.478], rayAlpha: 0.42,
        causticCol: [1.0, 0.780, 0.522], causticStr: 0.72,
        ledCol: [1.0, 0.831, 0.639], ledMul: 1.3,
        exposure: 1.05, warmth: 0.16, bloomBoost: 1.08,
      },
      night: {
        sunAz: 2.48, sunEl: 0.80,
        bgTop: [0.012, 0.024, 0.064], bgBot: [0.005, 0.011, 0.032], bgGlow: [0.09, 0.25, 0.56],
        keyCol: [0.58, 0.82, 1.0], keyInt: 1.55,
        hemiCol: [0.169, 0.286, 0.478], hemiInt: 0.62,
        rimCol: [0.294, 0.549, 1.0], rimInt: 0.95,
        rayCol: [0.400, 0.667, 1.0], rayAlpha: 0.26,
        causticCol: [0.353, 0.655, 1.0], causticStr: 0.65,
        ledCol: [0.353, 0.647, 1.0], ledMul: 1.6,
        exposure: 1.02, warmth: -0.05, bloomBoost: 1.18,
      },
    }

    function mix3(a, b, c, wa, wb, wc) {
      return [
        a[0] * wa + b[0] * wb + c[0] * wc,
        a[1] * wa + b[1] * wb + c[1] * wc,
        a[2] * wa + b[2] * wb + c[2] * wc,
      ]
    }
    function mixScalar(a, b, c, wa, wb, wc) {
      return a * wa + b * wb + c * wc
    }
    function mixAngle3(azA, azB, azC, wa, wb, wc) {
      const sx = Math.sin(azA) * wa + Math.sin(azB) * wb + Math.sin(azC) * wc
      const cx = Math.cos(azA) * wa + Math.cos(azB) * wb + Math.cos(azC) * wc
      return Math.atan2(sx, cx)
    }

    let targetStage = readSavedStage()
    let wDay = targetStage === 'day' ? 1 : 0
    let wDusk = targetStage === 'dusk' ? 1 : 0
    let wNight = targetStage === 'night' ? 1 : 0
    let boundIslandEvents = null
    let unsubIslandEvents = null

    function setTargetStage(raw) {
      const next = normalizeTimeStageId(raw)
      targetStage = next
      return next
    }

    function attachIslandEvents() {
      const ev = typeof window !== 'undefined' ? window.__ISLAND_EVENTS__ : null
      if (!ev || typeof ev.on !== 'function' || boundIslandEvents === ev) return
      if (typeof unsubIslandEvents === 'function') {
        try { unsubIslandEvents() } catch {}
      }
      boundIslandEvents = ev
      unsubIslandEvents = ev.on('time:change', (payload) => {
        const raw = payload && payload.stage ? payload.stage.id : (payload && payload.id)
        if (raw) setTargetStage(raw)
      })
    }

    function refreshFromStorage() {
      attachIslandEvents()
      return setTargetStage(readSavedStage())
    }

    const onCustomTime = (e) => {
      const d = e && e.detail
      const raw = d && d.stage ? d.stage.id : (d && d.id)
      if (raw) setTargetStage(raw)
    }
    const onStorage = (e) => {
      if (!e || e.key === saveKey || e.key === null) refreshFromStorage()
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('luckytalk:island-time', onCustomTime)
      window.addEventListener('storage', onStorage)
    }

    let bc = null
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        bc = new BroadcastChannel(channelName)
        bc.onmessage = (ev) => {
          const msg = ev && ev.data
          if (msg && msg.type === 'time:change') {
            const raw = msg.stage ? msg.stage.id : msg.id
            if (raw) setTargetStage(raw)
          }
        }
      } catch {}
    }
    attachIslandEvents()

    function step(dt, reducedMotion) {
      const tDay = targetStage === 'day' ? 1 : 0
      const tDusk = targetStage === 'dusk' ? 1 : 0
      const tNight = targetStage === 'night' ? 1 : 0
      const rate = reducedMotion ? 14.0 : 3.2
      const alpha = 1 - Math.exp(-Math.max(0.001, dt || 0.016) * rate)
      wDay += (tDay - wDay) * alpha
      wDusk += (tDusk - wDusk) * alpha
      wNight += (tNight - wNight) * alpha
      const sum = wDay + wDusk + wNight || 1
      wDay /= sum
      wDusk /= sum
      wNight /= sum
      if (Math.abs(tDay - wDay) < 0.001 && Math.abs(tDusk - wDusk) < 0.001 && Math.abs(tNight - wNight) < 0.001) {
        wDay = tDay
        wDusk = tDusk
        wNight = tNight
      }
      const pos = wDusk * 1.0 + wNight * 2.0

      const hd = HALL_TABLE.day, hk = HALL_TABLE.dusk, hn = HALL_TABLE.night
      const td = TANK_TABLE.day, tk = TANK_TABLE.dusk, tn = TANK_TABLE.night

      const hallLighting = {
        sunAz: mixAngle3(hd.sunAz, hk.sunAz, hn.sunAz, wDay, wDusk, wNight),
        sunEl: mixScalar(hd.sunEl, hk.sunEl, hn.sunEl, wDay, wDusk, wNight),
        skyCol: mix3(hd.skyCol, hk.skyCol, hn.skyCol, wDay, wDusk, wNight),
        skyInt: mixScalar(hd.skyInt, hk.skyInt, hn.skyInt, wDay, wDusk, wNight),
        oculusCol: mix3(hd.oculusCol, hk.oculusCol, hn.oculusCol, wDay, wDusk, wNight),
        oculusMul: mixScalar(hd.oculusMul, hk.oculusMul, hn.oculusMul, wDay, wDusk, wNight),
        shaftCol: mix3(hd.shaftCol, hk.shaftCol, hn.shaftCol, wDay, wDusk, wNight),
        shaftAlpha: mixScalar(hd.shaftAlpha, hk.shaftAlpha, hn.shaftAlpha, wDay, wDusk, wNight),
        hemiSky: mix3(hd.hemiSky, hk.hemiSky, hn.hemiSky, wDay, wDusk, wNight),
        hemiGnd: mix3(hd.hemiGnd, hk.hemiGnd, hn.hemiGnd, wDay, wDusk, wNight),
        hemiInt: mixScalar(hd.hemiInt, hk.hemiInt, hn.hemiInt, wDay, wDusk, wNight),
        bgCol: mix3(hd.bgCol, hk.bgCol, hn.bgCol, wDay, wDusk, wNight),
        fogCol: mix3(hd.fogCol, hk.fogCol, hn.fogCol, wDay, wDusk, wNight),
        fogDensity: mixScalar(hd.fogDensity, hk.fogDensity, hn.fogDensity, wDay, wDusk, wNight),
        lampCol: mix3(hd.lampCol, hk.lampCol, hn.lampCol, wDay, wDusk, wNight),
        lampInt: mixScalar(hd.lampInt, hk.lampInt, hn.lampInt, wDay, wDusk, wNight),
        causticCol: mix3(hd.causticCol, hk.causticCol, hn.causticCol, wDay, wDusk, wNight),
        causticStr: mixScalar(hd.causticStr, hk.causticStr, hn.causticStr, wDay, wDusk, wNight),
        aquaCol: mix3(hd.aquaCol, hk.aquaCol, hn.aquaCol, wDay, wDusk, wNight),
        aquaInt: mixScalar(hd.aquaInt, hk.aquaInt, hn.aquaInt, wDay, wDusk, wNight),
        exposure: mixScalar(hd.exposure, hk.exposure, hn.exposure, wDay, wDusk, wNight),
        warmth: mixScalar(hd.warmth, hk.warmth, hn.warmth, wDay, wDusk, wNight),
        bloomBoost: mixScalar(hd.bloomBoost, hk.bloomBoost, hn.bloomBoost, wDay, wDusk, wNight),
      }

      const tankLighting = {
        sunAz: mixAngle3(td.sunAz, tk.sunAz, tn.sunAz, wDay, wDusk, wNight),
        sunEl: mixScalar(td.sunEl, tk.sunEl, tn.sunEl, wDay, wDusk, wNight),
        bgTop: mix3(td.bgTop, tk.bgTop, tn.bgTop, wDay, wDusk, wNight),
        bgBot: mix3(td.bgBot, tk.bgBot, tn.bgBot, wDay, wDusk, wNight),
        bgGlow: mix3(td.bgGlow, tk.bgGlow, tn.bgGlow, wDay, wDusk, wNight),
        keyCol: mix3(td.keyCol, tk.keyCol, tn.keyCol, wDay, wDusk, wNight),
        keyInt: mixScalar(td.keyInt, tk.keyInt, tn.keyInt, wDay, wDusk, wNight),
        hemiCol: mix3(td.hemiCol, tk.hemiCol, tn.hemiCol, wDay, wDusk, wNight),
        hemiInt: mixScalar(td.hemiInt, tk.hemiInt, tn.hemiInt, wDay, wDusk, wNight),
        rimCol: mix3(td.rimCol, tk.rimCol, tn.rimCol, wDay, wDusk, wNight),
        rimInt: mixScalar(td.rimInt, tk.rimInt, tn.rimInt, wDay, wDusk, wNight),
        rayCol: mix3(td.rayCol, tk.rayCol, tn.rayCol, wDay, wDusk, wNight),
        rayAlpha: mixScalar(td.rayAlpha, tk.rayAlpha, tn.rayAlpha, wDay, wDusk, wNight),
        causticCol: mix3(td.causticCol, tk.causticCol, tn.causticCol, wDay, wDusk, wNight),
        causticStr: mixScalar(td.causticStr, tk.causticStr, tn.causticStr, wDay, wDusk, wNight),
        ledCol: mix3(td.ledCol, tk.ledCol, tn.ledCol, wDay, wDusk, wNight),
        ledMul: mixScalar(td.ledMul, tk.ledMul, tn.ledMul, wDay, wDusk, wNight),
        exposure: mixScalar(td.exposure, tk.exposure, tn.exposure, wDay, wDusk, wNight),
        warmth: mixScalar(td.warmth, tk.warmth, tn.warmth, wDay, wDusk, wNight),
        bloomBoost: mixScalar(td.bloomBoost, tk.bloomBoost, tn.bloomBoost, wDay, wDusk, wNight),
      }

      const dominantStage = wNight >= 0.5 ? 'night' : wDusk >= 0.5 ? 'dusk' : 'day'
      return {
        pos,
        wDay,
        wDusk,
        wNight,
        stageId: targetStage,
        dominantStage,
        hallLighting,
        tankLighting,
      }
    }

    return {
      normalizeTimeStageId,
      readSavedStage,
      getTargetStage: () => targetStage,
      setTargetStage,
      refreshFromStorage,
      step,
      dispose() {
        if (typeof window !== 'undefined') {
          window.removeEventListener('luckytalk:island-time', onCustomTime)
          window.removeEventListener('storage', onStorage)
        }
        if (bc) {
          try { bc.close() } catch {}
          bc = null
        }
        if (typeof unsubIslandEvents === 'function') {
          try { unsubIslandEvents() } catch {}
          unsubIslandEvents = null
        }
        boundIslandEvents = null
      },
    }
  }

  // ── 共用資源釋放工具（跳過 userData.shared === true 之共享貼圖／幾何／材質）──
  function disposeAquariumGroup(root) {
    if (!root || typeof root.traverse !== 'function') return
    const texKeys = ['map', 'roughnessMap', 'normalMap', 'bumpMap', 'emissiveMap', 'alphaMap']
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
          if (!m || (m.userData && m.userData.shared)) continue
          for (let k = 0; k < texKeys.length; k++) {
            const tx = m[texKeys[k]]
            if (tx && !(tx.userData && tx.userData.shared) && typeof tx.dispose === 'function') {
              try { tx.dispose() } catch {}
            }
          }
          if (typeof m.dispose === 'function') {
            try { m.dispose() } catch {}
          }
        }
      }
    })
  }
`
