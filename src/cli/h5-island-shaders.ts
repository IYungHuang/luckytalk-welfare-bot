// 100% 純 Three.js 程序化材質／著色器／幾何批次與 HDR 管線（由 h5-island-client.ts 組合載入）
// 規則：String.raw 內禁止出現反引號與 dollar-brace 插值；GLSL 統一以單引號陣列 .join('\n') 建構

export const ISLAND_SHADERS_JS = String.raw`
  // ── 決定性雜訊與數學輔助 ──
  function hash2(x, y) {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123
    return s - Math.floor(s)
  }
  function vnoise(x, y) {
    const ix = Math.floor(x), iy = Math.floor(y)
    const fx = x - ix, fy = y - iy
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy)
    const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1)
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy
  }
  function fbm(x, y, oct) {
    const nOct = Math.max(1, oct || 3)
    let sum = 0, amp = 0.55, freq = 1.0, norm = 0
    for (let i = 0; i < nOct; i++) {
      sum += vnoise(x * freq + i * 13.1, y * freq + i * 7.3) * amp
      norm += amp
      amp *= 0.52
      freq *= 2.07
    }
    return norm > 0 ? sum / norm : 0
  }
  function smoothstep(a, b, x) {
    if (b === a) return x < a ? 0 : 1
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)
  }

  // ── 倒角方盒／旋壓／波浪紙帶幾何建置器 ──
  function makeRoundedBoxGeo(THREE, w, h, d, r, segs) {
    const bw = Math.max(0.01, w), bh = Math.max(0.01, h), bd = Math.max(0.01, d)
    const rad = Math.max(0.002, Math.min(r !== undefined ? r : 0.07, bw * 0.36, bh * 0.36, bd * 0.36))
    const s = Math.max(1, segs || 2)
    const hw = Math.max(0.001, bw * 0.5 - rad)
    const hh = Math.max(0.001, bh * 0.5 - rad)
    const sh = new THREE.Shape()
    sh.moveTo(-hw, -hh - rad); sh.lineTo(hw, -hh - rad)
    sh.quadraticCurveTo(hw + rad, -hh - rad, hw + rad, -hh); sh.lineTo(hw + rad, hh)
    sh.quadraticCurveTo(hw + rad, hh + rad, hw, hh + rad); sh.lineTo(-hw, hh + rad)
    sh.quadraticCurveTo(-hw - rad, hh + rad, -hw - rad, hh); sh.lineTo(-hw - rad, -hh)
    sh.quadraticCurveTo(-hw - rad, -hh - rad, -hw, -hh - rad)
    const geo = new THREE.ExtrudeGeometry(sh, {
      depth: Math.max(0.006, bd - rad * 2),
      bevelEnabled: true,
      bevelThickness: rad,
      bevelSize: rad * 0.35,
      bevelSegments: s,
      curveSegments: Math.max(2, s + 2),
    })
    geo.center()
    return geo
  }

  function makeLatheGeo(THREE, pts, segs) {
    const vecPts = pts.map(([x, y]) => new THREE.Vector2(Math.max(0.001, x), y))
    return new THREE.LatheGeometry(vecPts, Math.max(6, segs || 24))
  }

  function makeScallopedRibbonGeo(THREE, rInner, rOuter, waves, amp, height, segs) {
    const ri = Math.max(0, rInner || 0)
    const ro = Math.max(ri + 0.04, rOuter || 1.0)
    const wCount = Math.max(3, waves || 16)
    const wAmp = amp !== undefined ? amp : 0.14
    const h = Math.max(0.01, height || 0.06)
    const nSegs = Math.max(24, segs || Math.max(64, wCount * 4))
    const sh = new THREE.Shape()
    for (let i = 0; i < nSegs; i++) {
      const a = (i / nSegs) * Math.PI * 2
      const lobe = Math.abs(Math.sin(a * wCount * 0.5))
      const r = Math.max(ri + 0.025, ro + wAmp * lobe)
      const x = Math.cos(a) * r, y = Math.sin(a) * r
      if (i === 0) sh.moveTo(x, y)
      else sh.lineTo(x, y)
    }
    sh.closePath()
    if (ri > 0.01) {
      const hole = new THREE.Path()
      for (let i = nSegs - 1; i >= 0; i--) {
        const a = (i / nSegs) * Math.PI * 2
        const x = Math.cos(a) * ri, y = Math.sin(a) * ri
        if (i === nSegs - 1) hole.moveTo(x, y)
        else hole.lineTo(x, y)
      }
      hole.closePath()
      sh.holes.push(hole)
    }
    const bThick = Math.min(0.010, h * 0.22)
    const bSize = Math.min(0.010, Math.max(0.002, (ro - ri) * 0.12))
    const geo = new THREE.ExtrudeGeometry(sh, {
      depth: h,
      bevelEnabled: true,
      bevelThickness: bThick,
      bevelSize: bSize,
      bevelSegments: 1,
      curveSegments: 1,
    })
    geo.rotateX(-Math.PI * 0.5)
    geo.translate(0, -h * 0.5, 0)
    geo.computeVertexNormals()
    return geo
  }

  // ── 頂點縫隙 AO ClayYard 批次建置器 ──
  function createClayYard(THREE) {
    const pos = [], nrm = [], col = [], idx = []
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler()
    const sv = new THREE.Vector3(), tv = new THREE.Vector3()
    const c = new THREE.Color(), umber = new THREE.Color('#35261d')
    function add(geo, hex, p, rot, scale, aoBot) {
      if (!geo.attributes.normal) geo.computeVertexNormals()
      eu.set(rot ? rot[0] : 0, rot ? rot[1] : 0, rot ? rot[2] : 0, 'YXZ')
      q.setFromEuler(eu)
      const px = p ? p[0] : 0, py = p ? p[1] : 0, pz = p ? p[2] : 0
      const sx = scale ? scale[0] : 1, sy = scale ? scale[1] : 1, sz = scale ? scale[2] : 1
      const isx = Math.abs(sx) > 1e-4 ? 1 / sx : 1
      const isy = Math.abs(sy) > 1e-4 ? 1 / sy : 1
      const isz = Math.abs(sz) > 1e-4 ? 1 / sz : 1
      tv.set(px, py, pz)
      sv.set(sx, sy, sz)
      m4.compose(tv, q, sv)
      geo.computeBoundingBox()
      const minY = geo.boundingBox ? geo.boundingBox.min.y : -0.5
      const maxY = geo.boundingBox ? geo.boundingBox.max.y : 0.5
      const spanY = Math.max(0.01, maxY - minY)
      const gp = geo.attributes.position
      const gn = geo.attributes.normal
      const base = pos.length / 3
      const ao = aoBot !== undefined ? aoBot : 0.30
      for (let i = 0; i < gp.count; i++) {
        const lx = gp.getX(i), ly = gp.getY(i), lz = gp.getZ(i)
        const hNorm = Math.max(0, Math.min(1, (ly - minY) / spanY))
        c.set(hex).lerp(umber, (1.0 - hNorm) * ao)
        tv.set(lx, ly, lz).applyMatrix4(m4)
        pos.push(tv.x, tv.y, tv.z)
        sv.set(gn.getX(i) * isx, gn.getY(i) * isy, gn.getZ(i) * isz).applyQuaternion(q)
        if (sv.lengthSq() < 1e-8) sv.set(0, 1, 0)
        else sv.normalize()
        nrm.push(sv.x, sv.y, sv.z)
        col.push(c.r, c.g, c.b)
      }
      const gi = geo.getIndex()
      if (gi) {
        for (let i = 0; i < gi.count; i++) idx.push(base + gi.getX(i))
      } else {
        for (let i = 0; i < gp.count; i++) idx.push(base + i)
      }
      geo.dispose()
    }
    return {
      add,
      bevelBox: (p, size, hex, rad, rot, ao) => add(makeRoundedBoxGeo(THREE, size[0], size[1], size[2], rad !== undefined ? rad : 0.06, 2), hex, p, rot, null, ao),
      sphere: (p, r, hex, scale, rot, ao) => add(new THREE.SphereGeometry(r, 12, 9), hex, p, rot, scale, ao),
      rock: (p, r, hex, scale, rot, ao) => add(new THREE.DodecahedronGeometry(r, 1), hex, p, rot, scale, ao),
      cyl: (p, rt, rb, h, segs, hex, rot, ao) => add(new THREE.CylinderGeometry(rt, rb, h, segs || 10), hex, p, rot, null, ao),
      lathe: (p, pts, segs, hex, rot, ao) => add(makeLatheGeo(THREE, pts, segs || 18), hex, p, rot, null, ao),
      rod: (a, b, r, hex, ao) => {
        const va = new THREE.Vector3(a[0], a[1], a[2]), vb = new THREE.Vector3(b[0], b[1], b[2])
        const dir = vb.clone().sub(va), len = dir.length()
        if (len < 0.001) return
        const mid = va.add(vb).multiplyScalar(0.5)
        const qq = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())
        const g = new THREE.CylinderGeometry(r * 0.9, r, len, 7)
        const gM = new THREE.Matrix4().compose(mid, qq, new THREE.Vector3(1, 1, 1))
        g.applyMatrix4(gM)
        add(g, hex, [0, 0, 0], null, null, ao !== undefined ? ao : 0.24)
      },
      tube: (pts, r, hex, segs, rSegs, ao) => {
        if (!pts || pts.length < 2) return
        const curve = new THREE.CatmullRomCurve3(pts.map((pt) => new THREE.Vector3(pt[0], pt[1], pt[2])))
        const g = new THREE.TubeGeometry(curve, Math.max(8, segs || 20), Math.max(0.01, r || 0.05), Math.max(5, rSegs || 6), false)
        add(g, hex, [0, 0, 0], null, null, ao !== undefined ? ao : 0.24)
      },
      finish: () => {
        const bg = new THREE.BufferGeometry()
        bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
        bg.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
        bg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
        if (idx.length > 0) bg.setIndex(idx)
        return bg
      },
      dispose: () => {
        pos.length = 0; nrm.length = 0; col.length = 0; idx.length = 0
      },
    }
  }

  // ── 紙藝層疊批次建置器（支援切片紙板、ExtrudeGeometry、曲摺紙片與層間 AO）──
  function capPaperColor(c) {
    const maxC = Math.max(c.r, c.g, c.b)
    if (maxC > 0.835) c.multiplyScalar(0.835 / maxC)
    return c
  }

  function createPaperYard(THREE) {
    const pos = [], nrm = [], col = [], idx = []
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler()
    const sv = new THREE.Vector3(), tv = new THREE.Vector3()
    const c = new THREE.Color(), shadowCol = new THREE.Color('#473b32')

    function add(geo, hex, p, rot, scale, opts) {
      if (!geo.attributes.normal) geo.computeVertexNormals()
      const o = opts || {}
      eu.set(rot ? rot[0] : 0, rot ? rot[1] : 0, rot ? rot[2] : 0, 'YXZ')
      q.setFromEuler(eu)
      const px = p ? p[0] : 0, py = p ? p[1] : 0, pz = p ? p[2] : 0
      const sx = scale ? scale[0] : 1, sy = scale ? scale[1] : 1, sz = scale ? scale[2] : 1
      const isx = Math.abs(sx) > 1e-4 ? 1 / sx : 1
      const isy = Math.abs(sy) > 1e-4 ? 1 / sy : 1
      const isz = Math.abs(sz) > 1e-4 ? 1 / sz : 1
      tv.set(px, py, pz)
      sv.set(sx, sy, sz)
      m4.compose(tv, q, sv)
      geo.computeBoundingBox()
      const minY = geo.boundingBox ? geo.boundingBox.min.y : -0.5
      const maxY = geo.boundingBox ? geo.boundingBox.max.y : 0.5
      const spanY = Math.max(0.005, maxY - minY)
      const layerIdx = Math.max(0, o.layerIdx || 0)
      const layerShade = Math.max(0.74, 1.0 - layerIdx * 0.055)
      const aoBot = o.ao !== undefined ? o.ao : 0.14
      const gp = geo.attributes.position
      const gn = geo.attributes.normal
      const gc = geo.attributes.color
      const base = pos.length / 3
      for (let i = 0; i < gp.count; i++) {
        const lx = gp.getX(i), ly = gp.getY(i), lz = gp.getZ(i)
        c.set(hex !== undefined ? hex : '#ece5d8')
        capPaperColor(c)
        if (gc) c.setRGB(c.r * gc.getX(i), c.g * gc.getY(i), c.b * gc.getZ(i))
        const hNorm = Math.max(0, Math.min(1, (ly - minY) / spanY))
        c.lerp(shadowCol, (1.0 - hNorm) * aoBot)
        c.multiplyScalar(layerShade)
        tv.set(lx, ly, lz).applyMatrix4(m4)
        pos.push(tv.x, tv.y, tv.z)
        sv.set(gn.getX(i) * isx, gn.getY(i) * isy, gn.getZ(i) * isz).applyQuaternion(q)
        if (sv.lengthSq() < 1e-8) sv.set(0, 1, 0)
        else sv.normalize()
        nrm.push(sv.x, sv.y, sv.z)
        col.push(c.r, c.g, c.b)
      }
      const gi = geo.getIndex()
      if (gi) {
        for (let i = 0; i < gi.count; i++) idx.push(base + gi.getX(i))
      } else {
        for (let i = 0; i < gp.count; i++) idx.push(base + i)
      }
      geo.dispose()
    }

    function addBox(p, size, hex, rot, opts) {
      const o = opts || {}
      const rad = o.bevel !== undefined ? o.bevel : 0.008
      const g = makeRoundedBoxGeo(THREE, size[0], size[1], size[2], rad, 1)
      add(g, hex, p, rot, o.scale, o)
    }

    function addExtrudedShape(shape, opts) {
      const o = opts || {}
      const depth = Math.max(0.02, Math.min(0.08, o.depth !== undefined ? o.depth : 0.042))
      const bThick = o.bevelThickness !== undefined ? o.bevelThickness : 0.007
      const bSize = o.bevelSize !== undefined ? o.bevelSize : 0.006
      const g = new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: o.bevelEnabled !== undefined ? o.bevelEnabled : true,
        bevelThickness: bThick,
        bevelSize: bSize,
        bevelSegments: o.bevelSegments || 1,
        curveSegments: o.curveSegments || 8,
      })
      if (o.center) g.center()
      else g.translate(0, 0, -depth * 0.5)
      g.computeVertexNormals()
      add(g, o.color !== undefined ? o.color : '#ece5d8', o.pos || [0, 0, 0], o.rot, o.scale, o)
    }

    function addFoldedSheet(w, h, foldAngle, curl, color, opts) {
      const o = opts || {}
      const sw = Math.max(0.04, w || 0.6), sh = Math.max(0.04, h || 0.4)
      const segW = Math.max(4, o.segsW || 12), segH = Math.max(2, o.segsH || 6)
      const thick = Math.max(0.012, o.thickness || 0.026)
      const g = new THREE.BoxGeometry(sw, sh, thick, segW, segH, 1)
      const gp = g.attributes.position
      const cols = new Float32Array(gp.count * 3)
      const halfFold = (foldAngle !== undefined ? foldAngle : 0.35) * 0.5
      const curlAmt = curl !== undefined ? curl : 0.06
      const axisY = o.axis === 'y'
      for (let i = 0; i < gp.count; i++) {
        let x = gp.getX(i), y = gp.getY(i), z = gp.getZ(i)
        const u = axisY ? (y / (sh * 0.5)) : (x / (sw * 0.5))
        const absU = Math.abs(u)
        if (axisY) {
          const sign = y >= 0 ? 1 : -1
          const dist = Math.abs(y)
          y = sign * Math.cos(halfFold) * dist
          z += Math.sin(halfFold) * dist + curlAmt * (u * u)
        } else {
          const sign = x >= 0 ? 1 : -1
          const dist = Math.abs(x)
          x = sign * Math.cos(halfFold) * dist
          z += Math.sin(halfFold) * dist + curlAmt * (u * u)
        }
        gp.setXYZ(i, x, y, z)
        const creaseAo = 1.0 - Math.exp(-absU * 6.5) * 0.14
        cols[i * 3] = creaseAo
        cols[i * 3 + 1] = creaseAo
        cols[i * 3 + 2] = creaseAo
      }
      g.setAttribute('color', new THREE.BufferAttribute(cols, 3))
      g.computeVertexNormals()
      add(g, color !== undefined ? color : '#ece5d8', o.pos || [0, 0, 0], o.rot, o.scale, o)
    }

    return {
      add,
      box: addBox,
      addBox,
      strip: (p, size, hex, rot, opts) => addBox(p, size, hex, rot, opts),
      addExtrudedShape,
      addFoldedSheet,
      addRibbon: (rInner, rOuter, waves, amp, height, hex, p, rot, segs, opts) => {
        const g = makeScallopedRibbonGeo(THREE, rInner, rOuter, waves, amp, height, segs)
        add(g, hex, p, rot, opts && opts.scale, opts)
      },
      finish: () => {
        const bg = new THREE.BufferGeometry()
        bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
        bg.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
        bg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
        if (idx.length > 0) bg.setIndex(idx)
        return bg
      },
      dispose: () => {
        pos.length = 0; nrm.length = 0; col.length = 0; idx.length = 0
      },
    }
  }

  // ── 劇場級天空穹頂（棉紙纖維底紋 + 柔和日暮光暈 + 層疊剪紙星空銀河與金箔星辰）──
  function createSkyDome(THREE, targetScene) {
    const skyUniforms = {
      uTop: { value: new THREE.Color('#dbe8f5') },
      uMid: { value: new THREE.Color('#efeae0') },
      uHorizon: { value: new THREE.Color('#faf6ef') },
      uSunDir: { value: new THREE.Vector3(16, 26, 18).normalize() },
      uSunCol: { value: new THREE.Color('#fff2d6') },
      uMoonAlpha: { value: 0.0 },
      uDuskBand: { value: 0.0 },
      uNight: { value: 0.0 },
      uTime: { value: 0.0 },
    }
    const skyMesh = new THREE.Mesh(
      new THREE.SphereGeometry(140, 32, 20),
      new THREE.ShaderMaterial({
        uniforms: skyUniforms,
        side: THREE.BackSide,
        depthWrite: false,
        vertexShader: 'varying vec3 vDir; void main() { vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: [
          'varying vec3 vDir;',
          'uniform vec3 uTop, uMid, uHorizon, uSunDir, uSunCol;',
          'uniform float uMoonAlpha, uDuskBand, uNight, uTime;',
          'float h21(vec2 p) {',
          '  vec3 p3 = fract(p.xyx * 0.1031);',
          '  p3 += dot(p3, p3.yzx + 33.33);',
          '  return fract((p3.x + p3.y) * p3.z);',
          '}',
          'float vnoise2(vec2 p) {',
          '  vec2 i = floor(p);',
          '  vec2 f = fract(p);',
          '  vec2 u = f * f * (3.0 - 2.0 * f);',
          '  return mix(',
          '    mix(h21(i), h21(i + vec2(1.0, 0.0)), u.x),',
          '    mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), u.x),',
          '    u.y',
          '  );',
          '}',
          'void main() {',
          '  vec3 dir = normalize(vDir);',
          '  float y = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);',
          '  vec3 col = mix(uHorizon, uMid, smoothstep(0.16, 0.56, y));',
          '  col = mix(col, uTop, smoothstep(0.46, 0.95, y));',
          '  // 手工棉漿卡紙底紋（讓日／暮／夜天幕皆呈溫潤霧面藝術紙質感）',
          '  vec2 paperUv = dir.xz / max(0.32, abs(dir.y) + 0.35);',
          '  float pTooth = (vnoise2(paperUv * 36.0) - 0.5) * 0.032 + (vnoise2(paperUv * 92.0 + vec2(5.1, 2.7)) - 0.5) * 0.018;',
          '  col *= 1.0 + pTooth;',
          '  if (uDuskBand > 0.005) {',
          '    float horBand = exp(-pow((dir.y - 0.04) / 0.16, 2.0));',
          '    vec2 sXz = normalize(uSunDir.xz + vec2(0.0001));',
          '    vec2 dXz = normalize(dir.xz + vec2(0.0001));',
          '    float sunAz = clamp(dot(dXz, sXz) * 0.5 + 0.5, 0.0, 1.0);',
          '    vec3 duskGlow = mix(vec3(0.92, 0.45, 0.44), vec3(1.0, 0.72, 0.40), sunAz);',
          '    col += duskGlow * horBand * uDuskBand * (0.24 + 0.34 * sunAz);',
          '  }',
          '  // 柔和舞台背光暈（取代舊版平面圓盤，實體 3D 紙雕太陽／彎月改由單幕劇懸絲裝置呈現）',
          '  vec3 sDir = normalize(uSunDir);',
          '  float dAng = length(dir - sDir);',
          '  float sunCorona = exp(-dAng * 5.2) * 0.24 + exp(-dAng * 2.0) * 0.09;',
          '  float moonHalo = exp(-dAng * 6.4) * 0.18 + exp(-dAng * 2.4) * 0.06;',
          '  float dayAlpha = clamp(1.0 - uMoonAlpha, 0.0, 1.0);',
          '  col += uSunCol * sunCorona * dayAlpha;',
          '  col += vec3(0.76, 0.85, 1.0) * moonHalo * uMoonAlpha;',
          '  // 夜空層疊剪紙銀河帶（3 階等高紙雕帶＋剪紙邊緣落影）＋雙族群手工星辰',
          '  if (uNight > 0.05 && dir.y > -0.32) {',
          '    float nightFade = smoothstep(0.05, 0.82, uNight) * smoothstep(-0.32, -0.05, dir.y);',
          '    vec2 skyP = vec2(dir.x, dir.y * 1.25 - dir.z * 0.12);',
          '    // 斜向銀河中心線（貼合俯視鏡頭地平線上方，左下掃向右上方）',
          '    float bandRaw = (skyP.y + 0.04) - skyP.x * 0.28;',
          '    float warp = (vnoise2(dir.xz * 4.2 + dir.y * 3.1 + vec2(1.4, 2.9)) - 0.5) * 0.22',
          '               + (vnoise2(dir.xz * 9.5 + dir.y * 7.2 + vec2(7.3, 4.1)) - 0.5) * 0.09;',
          '    float bandField = 1.0 - abs(bandRaw + warp) * 3.1;',
          '    // 三層階梯式剪紙輪廓帶',
          '    float step1 = smoothstep(0.18, 0.23, bandField);',
          '    float step2 = smoothstep(0.42, 0.47, bandField);',
          '    float step3 = smoothstep(0.66, 0.71, bandField);',
          '    // 剪紙交界暗邊落影（仿影箱層疊厚卡紙陰影）',
          '    float sh1 = smoothstep(0.13, 0.19, bandField) * (1.0 - step1);',
          '    float sh2 = smoothstep(0.37, 0.43, bandField) * (1.0 - step2);',
          '    float sh3 = smoothstep(0.61, 0.67, bandField) * (1.0 - step3);',
          '    vec3 mw1 = vec3(0.075, 0.149, 0.306);',
          '    vec3 mw2 = vec3(0.129, 0.243, 0.451);',
          '    vec3 mw3 = vec3(0.220, 0.369, 0.600);',
          '    vec3 mwCol = col;',
          '    mwCol *= 1.0 - (sh1 * 0.26 + sh2 * 0.24 + sh3 * 0.22);',
          '    mwCol = mix(mwCol, mw1 * (1.0 + pTooth * 1.4), step1 * 0.88);',
          '    mwCol = mix(mwCol, mw2 * (1.0 + pTooth * 1.6), step2 * 0.86);',
          '    mwCol = mix(mwCol, mw3 * (1.0 + pTooth * 1.8), step3 * 0.82);',
          '    col = mix(col, mwCol, nightFade);',
          '    // 族群 A：銳利四角菱形／針孔金箔星辰（銀河帶內密度較高）',
          '    vec2 sUv1 = dir.xz / max(0.28, abs(dir.y) + 0.24) * 52.0;',
          '    vec2 id1 = floor(sUv1);',
          '    vec2 f1 = fract(sUv1) - 0.5;',
          '    float st1 = h21(id1);',
          '    float thresh1 = mix(0.968, 0.915, step1);',
          '    if (st1 > thresh1) {',
          '      vec2 off1 = (vec2(h21(id1 + 3.1), h21(id1 + 7.7)) - 0.5) * 0.42;',
          '      vec2 q = abs(f1 - off1);',
          '      float dDiamond = (q.x + q.y) + min(q.x, q.y) * 1.8;',
          '      float starMask = 1.0 - smoothstep(0.08, 0.22, dDiamond);',
          '      float tw1 = 0.65 + 0.35 * sin(uTime * 2.1 + st1 * 90.0);',
          '      vec3 sCol1 = st1 > 0.975 ? vec3(0.96, 0.79, 0.42) : vec3(0.96, 0.92, 0.83);',
          '      col += sCol1 * starMask * tw1 * nightFade * 1.35;',
          '    }',
          '    // 族群 B：圓潤浮雕黏土小點星（均勻散落於夜空穹頂）',
          '    vec2 sUv2 = dir.xy / max(0.32, abs(dir.z) + 0.32) * 28.0;',
          '    vec2 id2 = floor(sUv2);',
          '    vec2 f2 = fract(sUv2) - 0.5;',
          '    float st2 = h21(id2 + vec2(17.3, 9.2));',
          '    if (st2 > 0.962) {',
          '      vec2 off2 = (vec2(h21(id2 + 11.4), h21(id2 + 5.8)) - 0.5) * 0.45;',
          '      float rDot = length(f2 - off2);',
          '      float dotMask = 1.0 - smoothstep(0.07, 0.16, rDot);',
          '      float tw2 = 0.72 + 0.28 * sin(uTime * 1.5 + st2 * 62.0);',
          '      vec3 sCol2 = st2 > 0.982 ? vec3(0.97, 0.93, 0.85) : vec3(0.86, 0.91, 1.0);',
          '      col += sCol2 * dotMask * tw2 * nightFade * 0.85;',
          '    }',
          '  }',
          '  gl_FragColor = vec4(min(col, vec3(6.0)), 1.0);',
          '}',
        ].join('\n'),
      })
    )
    if (targetScene) targetScene.add(skyMesh)
    return { skyUniforms, skyMesh }
  }

  function applySkyKeyframes(skyUniformsObj, kf) {
    if (!skyUniformsObj || !kf) return
    if (kf.top !== undefined) skyUniformsObj.uTop.value.set(kf.top)
    if (kf.mid !== undefined) skyUniformsObj.uMid.value.set(kf.mid)
    if (kf.horizon !== undefined) skyUniformsObj.uHorizon.value.set(kf.horizon)
    if (kf.sunDir !== undefined) {
      if (Array.isArray(kf.sunDir)) skyUniformsObj.uSunDir.value.set(kf.sunDir[0], kf.sunDir[1], kf.sunDir[2]).normalize()
      else skyUniformsObj.uSunDir.value.copy(kf.sunDir).normalize()
    }
    if (kf.sunCol !== undefined) skyUniformsObj.uSunCol.value.set(kf.sunCol)
    if (kf.moonAlpha !== undefined) skyUniformsObj.uMoonAlpha.value = kf.moonAlpha
    if (kf.duskBand !== undefined) skyUniformsObj.uDuskBand.value = kf.duskBand
    if (kf.night !== undefined) skyUniformsObj.uNight.value = kf.night
    if (kf.time !== undefined) skyUniformsObj.uTime.value = kf.time
  }

  // ── 完整島嶼著色器／管線／天空穹頂／共用材質工廠 ──
  function createIslandShaders(THREE, renderer, scene, camera) {
    // 1) HDR MSAA + 5 階 Mip 金字塔 Bloom + 輕度移軸 + ACES Filmic 後處理管線
    function createHdrDioramaPipeline() {
      const isWebGL2 = Boolean(renderer.capabilities && renderer.capabilities.isWebGL2)
      const maxSamples = (renderer.capabilities && renderer.capabilities.maxSamples) || 0
      const wantedSamples = isWebGL2 ? Math.min(4, maxSamples) : 0
      const targetType = isWebGL2 ? THREE.HalfFloatType : THREE.UnsignedByteType

      let frame = null
      try {
        frame = new THREE.WebGLRenderTarget(800, 500, {
          type: targetType,
          depthBuffer: true,
          samples: wantedSamples,
        })
      } catch {
        frame = new THREE.WebGLRenderTarget(800, 500, {
          type: THREE.UnsignedByteType,
          depthBuffer: true,
          samples: 0,
        })
      }
      const pType = frame.texture.type
      const pyramid = []
      for (let i = 0; i < 5; i++) {
        pyramid.push(new THREE.WebGLRenderTarget(1, 1, { type: pType, depthBuffer: false, samples: 0 }))
      }

      const clipCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
      const quadGeo = new THREE.PlaneGeometry(2, 2)
      const quadVert = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'

      const blurMat = new THREE.ShaderMaterial({
        uniforms: { source: { value: null }, size: { value: new THREE.Vector2(1, 1) }, cut: { value: 0 } },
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
          '  float p = max(max(c.r, c.g), c.b);',
          '  c *= mix(1.0, smoothstep(1.08, 2.25, p), cut);',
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
        uExposure: { value: 1.04 },
        uWarmth: { value: 0.05 },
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
          'uniform float uTime, uExposure, uWarmth;',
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
          '  vec3 f = (c * (2.51 * c + 0.045)) / (c * (2.43 * c + 0.59) + 0.145);',
          '  return pow(clamp(f, 0.0, 1.0), vec3(0.4545));',
          '}',
          'void main() {',
          '  vec2 px = 1.0 / max(uSize, vec2(1.0));',
          '  vec3 col = resolveEdges(vUv);',
          '  float blurAmt = smoothstep(0.10, 0.0, vUv.y) * 0.65 + smoothstep(0.89, 1.0, vUv.y) * 0.70;',
          '  if (blurAmt > 0.01) {',
          '    float r = blurAmt * 2.1;',
          '    vec3 sum = col * 2.0;',
          '    for (int i = 0; i < 8; i++) {',
          '      float a = float(i) * 0.785398;',
          '      sum += texture2D(frame, clamp(vUv + vec2(cos(a), sin(a)) * r * px, 0.002, 0.998)).rgb;',
          '    }',
          '    col = sum / 10.0;',
          '  }',
          '  if (!(dot(col, col) >= 0.0)) col = vec3(0.0);',
          '  col += softTap(tight, vUv, 3.0) * 0.10 + softTap(broad, vUv, 10.0) * 0.16 + softTap(halo, vUv, 22.0) * 0.18;',
          '  col *= uExposure;',
          '  col *= mix(vec3(1.0), vec3(1.0 + uWarmth, 1.0 + uWarmth * 0.35, 1.0 - uWarmth * 0.65), 0.70);',
          '  vec2 v = vUv * 2.0 - 1.0;',
          '  col *= 1.0 - dot(v, v) * 0.11;',
          '  vec3 outC = grade(col);',
          '  outC += (hash(gl_FragCoord.xy + fract(uTime) * 173.0) - 0.5) * 0.010;',
          '  gl_FragColor = vec4(outC, 1.0);',
          '}',
        ].join('\n'),
      })
      const finalScene = new THREE.Scene()
      finalScene.add(new THREE.Mesh(quadGeo, finalMat))

      return {
        uniforms: finalUniforms,
        setToneParams(exposure, warmth) {
          if (typeof exposure === 'number' && isFinite(exposure)) finalUniforms.uExposure.value = exposure
          if (typeof warmth === 'number' && isFinite(warmth)) finalUniforms.uWarmth.value = warmth
        },
        resize(w, h) {
          const dpr = renderer.getPixelRatio()
          let rw = Math.max(1, Math.round(w * dpr))
          let rh = Math.max(1, Math.round(h * dpr))
          finalUniforms.uSize.value.set(rw, rh)
          frame.setSize(rw, rh)
          for (const dest of pyramid) {
            rw = Math.max(1, Math.round(rw * 0.5))
            rh = Math.max(1, Math.round(rh * 0.5))
            dest.setSize(rw, rh)
          }
        },
        render(t) {
          renderer.setRenderTarget(frame)
          renderer.render(scene, camera)
          let from = frame
          for (const dest of pyramid) {
            blurMat.uniforms.size.value.set(from.width, from.height)
            blurMat.uniforms.cut.value = from === frame ? 1 : 0
            blurMat.uniforms.source.value = from.texture
            renderer.setRenderTarget(dest)
            renderer.render(blurScene, clipCam)
            from = dest
          }
          finalUniforms.uTime.value = (t || 0) % 1000
          renderer.setRenderTarget(null)
          renderer.render(finalScene, clipCam)
        },
        dispose() {
          frame.dispose()
          for (const dest of pyramid) dest.dispose()
          quadGeo.dispose()
          blurMat.dispose()
          finalMat.dispose()
        },
      }
    }
    const hdrPipeline = createHdrDioramaPipeline()

    // 2) 手捏黏土：與角色共用指紋、壓痕、抹痕貼圖（h5-island-sculpt.ts）
    const clayTouchTex = clayTouchTexture(THREE)

    function patchClayMat(mat, key, opts) {
      const o = opts || {}
      const k = key || 'std'
      const uRim = { value: o.rimStrength !== undefined ? o.rimStrength : 0.095 }
      const uAo = { value: o.aoStrength !== undefined ? o.aoStrength : 0.42 }
      const uScale = { value: o.grainScale !== undefined ? o.grainScale : 1.0 }
      const uLump = { value: o.lump !== undefined ? o.lump : 0.034 }
      const uBump = { value: o.touchBump !== undefined ? o.touchBump : 0.46 }
      mat.customProgramCacheKey = () => 'clay_v5_' + k
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uClayTouch = { value: clayTouchTex }
        sh.uniforms.uClayBump = uBump
        sh.uniforms.uClayLump = uLump
        sh.uniforms.uClayRim = uRim
        sh.uniforms.uClayAo = uAo
        sh.uniforms.uClayScale = uScale
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nvarying highp vec3 vClayL;\nvarying highp vec3 vClayLN;\nvarying highp vec3 vClayN;')
          .replace('#include <project_vertex>', [
            '#include <project_vertex>',
            '{',
            // 取樣座標跟著物件走（只取縮放），會動的東西紋理才不會滑動；實例以位置錯開，避免每顆一樣
            '  vec3 cn = objectNormal;',
            '  vec3 cs = vec3(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz), length(modelMatrix[2].xyz));',
            '  vec3 co = vec3(0.0);',
            '  #ifdef USE_BATCHING',
            '    cn = mat3(batchingMatrix) * cn;',
            '    cs *= vec3(length(batchingMatrix[0].xyz), length(batchingMatrix[1].xyz), length(batchingMatrix[2].xyz));',
            '    co = batchingMatrix[3].xyz;',
            '  #endif',
            '  #ifdef USE_INSTANCING',
            '    cn = mat3(instanceMatrix) * cn;',
            '    cs *= vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));',
            '    co = instanceMatrix[3].xyz;',
            '  #endif',
            '  vClayL = position * cs + co;',
            '  vClayLN = objectNormal / max(cs, vec3(1e-4));',
            '  vec3 wn = mat3(modelMatrix) * cn;',
            '  vClayN = dot(wn, wn) > 1e-6 ? normalize(wn) : vec3(0.0, 1.0, 0.0);',
            '}',
          ].join('\n'))
        sh.fragmentShader = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform sampler2D uClayTouch;\nuniform float uClayRim, uClayAo, uClayScale, uClayBump, uClayLump;\nvarying highp vec3 vClayL;\nvarying highp vec3 vClayLN;\nvarying highp vec3 vClayN;')
          .replace('#include <normal_fragment_maps>', [
            '#include <normal_fragment_maps>',
            '{',
            '  if (!(dot(normal, normal) > 0.5)) normal = vec3(0.0, 1.0, 0.0);',
            '  vec3 wn = dot(vClayN, vClayN) > 1e-6 ? normalize(vClayN) : vec3(0.0, 1.0, 0.0);',
            '  vec3 on = dot(vClayLN, vClayLN) > 1e-8 ? normalize(vClayLN) : vec3(0.0, 1.0, 0.0);',
            '  vec3 w = pow(abs(on), vec3(5.0)); w /= max(1e-4, w.x + w.y + w.z);',
            '  vec3 tp = vClayL * 0.78 * uClayScale;',
            '  vec4 tx = texture2D(uClayTouch, tp.zy + vec2(0.31, 0.17));',
            '  vec4 ty = texture2D(uClayTouch, tp.xz + vec2(0.73, 0.59));',
            '  vec4 tz = texture2D(uClayTouch, tp.xy);',
            '  vec2 gx = tx.xy * 2.0 - 1.0, gy = ty.xy * 2.0 - 1.0, gz = tz.xy * 2.0 - 1.0;',
            '  vec3 grad = w.x * vec3(0.0, gx.y, gx.x) + w.y * vec3(gy.x, 0.0, gy.y) + w.z * vec3(gz.x, gz.y, 0.0);',
            // 大面積（草地、牆面）靠非週期的緩起伏打散貼圖重複感：壓痕有深有淺
            '  float sa = dot(vClayL, vec3(2.1, 1.3, -1.7)), sb = dot(vClayL, vec3(-1.4, 2.3, 1.9)), sc = dot(vClayL, vec3(0.83, -0.7, 0.61));',
            '  float press = 0.62 + 0.38 * sin(sc + 1.3 * sin(sa * 0.41));',
            '  grad = grad * uClayBump * press + uClayLump * (cos(sa) * vec3(2.1, 1.3, -1.7) + cos(sb + 1.7) * vec3(-1.4, 2.3, 1.9));',
            '  grad -= on * dot(grad, on);',
            // 由表面梯度換成視空間法線，不需要逐物件的法線矩陣
            '  vec3 vx = dFdx(-vViewPosition), vy = dFdy(-vViewPosition);',
            '  vec3 r1 = cross(vy, normal), r2 = cross(normal, vx);',
            '  float det = dot(vx, r1);',
            '  vec3 pert = sign(det) * (dot(grad, dFdx(vClayL)) * r1 + dot(grad, dFdy(vClayL)) * r2) / max(1e-9, abs(det));',
            '  normal = normal - clamp(pert, vec3(-0.6), vec3(0.6));',
            '  if (!(dot(normal, normal) > 0.01)) normal = vec3(0.0, 1.0, 0.0);',
            '  normal = normalize(normal);',
            '  float hgt = tx.z * w.x + ty.z * w.y + tz.z * w.z;',
            '  float oil = tx.w * w.x + ty.w * w.y + tz.w * w.z;',
            '  float pigment = 0.90 + hgt * 0.20 + 0.035 * sin(sb * 0.37 + sin(sc));',
            '  float aoUnder = smoothstep(-0.85, 0.35, wn.y);',
            '  vec3 umberTint = mix(vec3(1.0), vec3(0.62, 0.49, 0.40), uClayAo);',
            '  diffuseColor.rgb *= pigment * mix(umberTint, vec3(1.0), aoUnder);',
            '  roughnessFactor = clamp(roughnessFactor - 0.10 + (0.5 - oil) * 0.30, 0.46, 0.94);',
            '  float nv = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);',
            '  float upBias = mix(0.24, 1.0, clamp(wn.y * 0.5 + 0.5, 0.0, 1.0));',
            '  float sheen = pow(1.0 - nv, 3.2) * uClayRim * upBias;',
            '  diffuseColor.rgb += diffuseColor.rgb * sheen * vec3(1.06, 0.98, 0.88);',
            '}',
          ].join('\n'))
          // 明暗交界透出暖色，與角色同一種淺層散射
          .replace('#include <lights_fragment_end>', [
            '#include <lights_fragment_end>',
            '#if NUM_DIR_LIGHTS > 0',
            '{',
            '  float nl = dot(normal, directionalLights[0].direction);',
            '  float wrapL = max(0.0, (nl + 0.55) / 1.55) - max(0.0, nl);',
            '  reflectedLight.directDiffuse += wrapL * 0.20 * directionalLights[0].color * RECIPROCAL_PI * diffuseColor.rgb * vec3(1.0, 0.70, 0.52);',
            '}',
            '#endif',
          ].join('\n'))
          .replace('#include <opaque_fragment>', 'outgoingLight = min(outgoingLight, vec3(48.0));\n#include <opaque_fragment>')
      }
      mat.needsUpdate = true
      return mat
    }

    // 3) 256x256 紙藝棉漿纖維貼圖 + 嚴格三平面世界／物件空間 patchPapercraftMat（零 UV 依賴）
    function makePaperNoiseTex() {
      const size = 256
      const data = new Uint8Array(size * size * 4)
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const u = x / size, v = y / size
          // 交叉棉漿／木漿短纖維紋（R 通道）
          const fA = vnoise(x * 0.65 + y * 0.28, y * 0.18 - x * 0.09)
          const fB = vnoise(y * 0.62 - x * 0.25, x * 0.20 + y * 0.11)
          const warp = Math.sin((u * 18.0 + v * 11.0) * 3.14159 + fA * 2.2) * 0.5 + 0.5
          const pFiber = Math.max(0, Math.min(1, fA * 0.45 + fB * 0.40 + warp * 0.15))
          // 中尺度紙張肌理起伏（G 通道）
          const pSheet = fbm(x * 0.06 + 5.2, y * 0.06 + 9.4, 3)
          // 粗纖維／自然雜點 fleck（B 通道）
          const pFleck = hash2(x * 2.3 + 7.1, y * 2.3 + 3.9) * 0.7 + vnoise(x * 0.9, y * 0.9) * 0.3
          // 細微壓紋齒感（A 通道）
          const pTooth = hash2(x * 1.1, y * 1.1) * 0.55 + vnoise(x * 0.48, y * 0.48) * 0.45
          const idx = (y * size + x) * 4
          data[idx] = Math.round(pFiber * 255)
          data[idx + 1] = Math.round(pSheet * 255)
          data[idx + 2] = Math.round(pFleck * 255)
          data[idx + 3] = Math.round(pTooth * 255)
        }
      }
      const tex = new THREE.DataTexture(data, size, size)
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping
      tex.magFilter = THREE.LinearFilter
      tex.minFilter = THREE.LinearMipmapLinearFilter
      tex.generateMipmaps = true
      tex.needsUpdate = true
      return tex
    }
    const paperNoiseTex = makePaperNoiseTex()

    function patchPapercraftMat(mat, key, opts) {
      const o = opts || {}
      const k = key || 'std'
      const isBacklit = Boolean(o.backlit)
      const uFiberScale = { value: o.fiberScale !== undefined ? o.fiberScale : 1.0 }
      const uEdgeAccent = { value: o.edgeAccent !== undefined ? o.edgeAccent : 0.08 }
      mat.customProgramCacheKey = () => (isBacklit ? 'paper_lit_v4_' : 'paper_v4_') + k
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uPaperNoise = { value: paperNoiseTex }
        sh.uniforms.uPaperScale = uFiberScale
        sh.uniforms.uPaperEdge = uEdgeAccent
        sh.vertexShader = sh.vertexShader
          .replace('#include <common>', '#include <common>\nvarying highp vec3 vPaperW;\nvarying highp vec3 vPaperN;')
          .replace('#include <project_vertex>', [
            '#include <project_vertex>',
            '{',
            '  vec4 pw = vec4(transformed, 1.0);',
            '  vec3 pn = objectNormal;',
            '  #ifdef USE_BATCHING',
            '    pw = batchingMatrix * pw;',
            '    pn = mat3(batchingMatrix) * pn;',
            '  #endif',
            '  #ifdef USE_INSTANCING',
            '    pw = instanceMatrix * pw;',
            '    pn = mat3(instanceMatrix) * pn;',
            '  #endif',
            '  vPaperW = (modelMatrix * pw).xyz;',
            '  vec3 wn = mat3(modelMatrix) * pn;',
            '  vPaperN = dot(wn, wn) > 1e-6 ? normalize(wn) : vec3(0.0, 1.0, 0.0);',
            '}',
          ].join('\n'))
        let frag = sh.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform sampler2D uPaperNoise;\nuniform float uPaperScale, uPaperEdge;\nvarying highp vec3 vPaperW;\nvarying highp vec3 vPaperN;')
          .replace('#include <color_fragment>', '#include <color_fragment>\nfloat _paperFiber = 1.0;')
          .replace('#include <normal_fragment_maps>', [
            '#include <normal_fragment_maps>',
            '{',
            '  if (!(dot(normal, normal) > 0.5)) normal = vec3(0.0, 1.0, 0.0);',
            '  vec3 pwn = dot(vPaperN, vPaperN) > 1e-6 ? normalize(vPaperN) : vec3(0.0, 1.0, 0.0);',
            '  vec3 apn = abs(pwn);',
            '  vec2 pUv = (apn.x > apn.z ? vPaperW.zy : vPaperW.xy) * uPaperScale;',
            '  if (apn.y > 0.65) pUv = vPaperW.xz * uPaperScale;',
            '  vec4 pn1 = texture2D(uPaperNoise, pUv * 1.15);',
            '  vec4 pn2 = texture2D(uPaperNoise, pUv * 3.80 + vec2(0.37, 0.19));',
            '  float hPaper = (pn1.r - 0.5) * 0.016 + (pn2.a - 0.5) * 0.010 + (pn1.g - 0.5) * 0.012;',
            '  vec3 pdx = dFdx(vViewPosition);',
            '  vec3 pdy = dFdy(vViewPosition);',
            '  vec3 pr1 = cross(pdy, normal);',
            '  vec3 pr2 = cross(normal, pdx);',
            '  float pdet = dot(pdx, pr1);',
            '  vec3 ppert = (dFdx(hPaper) * pr1 + dFdy(hPaper) * pr2) / max(0.00001, abs(pdet));',
            '  normal = normal - sign(pdet) * clamp(ppert * 0.85, vec3(-0.16), vec3(0.16));',
            '  if (!(dot(normal, normal) > 0.5)) normal = vec3(0.0, 1.0, 0.0);',
            '  normal = normalize(normal);',
            '  float creaseEdge = smoothstep(0.10, 0.62, length(fwidth(pwn)));',
            '  float ribCut = 1.0 - abs(pwn.y);',
            '  float fleck = smoothstep(0.82, 0.98, pn2.b) * 0.065;',
            '  float tooth = 0.965 + (pn1.g - 0.5) * 0.06 + (pn2.r - 0.5) * 0.04 - fleck;',
            '  diffuseColor.rgb = diffuseColor.rgb * tooth + diffuseColor.rgb * (creaseEdge * uPaperEdge + ribCut * 0.025);',
            '  diffuseColor.rgb *= mix(0.84, 1.0, smoothstep(-0.8, 0.3, pwn.y));',
            '  roughnessFactor = clamp(roughnessFactor + (pn2.a - 0.5) * 0.08, 0.84, 0.96);',
            '  _paperFiber = clamp(pn1.r * 0.62 + pn2.a * 0.38 - fleck * 1.6, 0.42, 1.15);',
            '}',
          ].join('\n'))
          .replace('#include <opaque_fragment>', 'outgoingLight = min(outgoingLight, vec3(48.0));\n#include <opaque_fragment>')
        if (isBacklit) {
          frag = frag.replace('#include <emissivemap_fragment>', [
            '#include <emissivemap_fragment>',
            '{',
            '  float ribMask = clamp(0.76 + _paperFiber * 0.30, 0.55, 1.12);',
            '  vec3 paperWarm = mix(vec3(1.0, 0.92, 0.80), diffuseColor.rgb * vec3(1.16, 1.00, 0.82), 0.55);',
            '  totalEmissiveRadiance = totalEmissiveRadiance * paperWarm * ribMask;',
            '}',
          ].join('\n'))
        }
        sh.fragmentShader = frag
      }
      mat.needsUpdate = true
      return mat
    }

    // 4) 共用黏土／紙藝／金屬材質工廠與調色盤（淺色均低於 #ece5d8 避免 Bloom 過曝）
    function clayMat(color, opts) {
      const o = opts || {}
      const colObj = new THREE.Color(color !== undefined ? color : '#ded0b8')
      if (!o.uncapped) capPaperColor(colObj)
      const m = new THREE.MeshStandardMaterial({
        color: colObj,
        roughness: o.roughness !== undefined ? o.roughness : 0.86,
        metalness: o.metalness !== undefined ? o.metalness : 0.0,
        emissive: o.emissive || '#000000',
        emissiveIntensity: o.emissiveIntensity || 0,
        transparent: Boolean(o.transparent),
        opacity: o.opacity !== undefined ? o.opacity : 1.0,
        side: o.side || THREE.FrontSide,
        vertexColors: Boolean(o.vertexColors),
      })
      return patchClayMat(m, o.key || 'std', o)
    }

    function paperMat(color, opts) {
      const o = opts || {}
      const colObj = capPaperColor(new THREE.Color(color !== undefined ? color : '#e5dccb'))
      const isBacklit = Boolean(o.backlit)
      const emissive = o.emissive !== undefined ? o.emissive : (isBacklit ? '#ffb056' : '#000000')
      const emissiveInt = o.emissiveIntensity !== undefined ? o.emissiveIntensity : (isBacklit ? 0.22 : 0)
      const m = new THREE.MeshStandardMaterial({
        color: colObj,
        roughness: o.roughness !== undefined ? o.roughness : 0.90,
        metalness: o.metalness !== undefined ? o.metalness : 0.0,
        emissive,
        emissiveIntensity: emissiveInt,
        transparent: Boolean(o.transparent),
        opacity: o.opacity !== undefined ? o.opacity : 1.0,
        side: o.side || THREE.FrontSide,
        vertexColors: Boolean(o.vertexColors),
      })
      return patchPapercraftMat(m, o.key || 'std', o)
    }

    const brassMat = new THREE.MeshStandardMaterial({ color: '#dfa946', metalness: 0.82, roughness: 0.25 })
    const darkIronMat = new THREE.MeshStandardMaterial({ color: '#2b3138', metalness: 0.78, roughness: 0.42 })
    const creamClayMat = clayMat('#ded0b8', { roughness: 0.86, key: 'cream' })
    const terracottaMat = clayMat('#c66844', { roughness: 0.88, key: 'terracotta' })
    const walnutMat = clayMat('#5c3e2a', { roughness: 0.86, key: 'walnut' })
    const navyClayMat = clayMat('#2a3d5c', { roughness: 0.82, key: 'navy' })
    const burgundyClayMat = clayMat('#7d323c', { roughness: 0.82, key: 'burgundy' })
    const slateClayMat = clayMat('#4f6d8e', { roughness: 0.84, key: 'slate' })
    const mossClayMat = clayMat('#4d7529', { roughness: 0.90, key: 'moss' })
    const vertexClayMat = patchClayMat(
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.87, metalness: 0.0 }),
      'vc_base'
    )
    // 草地：大片平面，拇指壓痕與起伏要比小物件深才看得出手捏
    const groundClayMat = patchClayMat(
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.0 }),
      'vc_base',
      { touchBump: 0.95, grainScale: 0.62, lump: 0.085 }
    )
    const vertexPaperMat = patchPapercraftMat(
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.90, metalness: 0.0 }),
      'vp_base'
    )

    // 可擴充主題預設註冊表
    const shaderPresets = new Map()
    function registerShaderPreset(name, cfg) {
      if (!name || !cfg) return null
      shaderPresets.set(name, cfg)
      return cfg
    }
    function getShaderPresetMat(name) {
      const cfg = shaderPresets.get(name)
      if (!cfg) return null
      if (cfg.type === 'paper') return paperMat(cfg.color, cfg.opts)
      return clayMat(cfg.color, cfg.opts)
    }

    const { skyUniforms, skyMesh } = createSkyDome(THREE, scene)

    // 5) 2D 淺水波 PDE 物理求解器＋Fresnel/焦散/岸邊泡沫實體水體著色器
    function createShallowWaterSim(THREE_REF, opts) {
      const o = opts || {}
      const cols = o.cols || 48
      const rows = o.rows || 48
      const minX = o.minX !== undefined ? o.minX : -2
      const maxX = o.maxX !== undefined ? o.maxX : 2
      const minZ = o.minZ !== undefined ? o.minZ : -2
      const maxZ = o.maxZ !== undefined ? o.maxZ : 2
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

      const tex = new THREE_REF.DataTexture(texData, cols, rows, THREE_REF.RGBAFormat)
      tex.wrapS = tex.wrapT = THREE_REF.ClampToEdgeWrapping
      tex.magFilter = THREE_REF.LinearFilter
      tex.minFilter = THREE_REF.LinearFilter
      tex.needsUpdate = true

      let curPrev = uPrev, curCurr = uCurr, curNext = uNext

      function disturb(wx, wz, radius, impulse) {
        const rRad = Math.max(0.08, radius || 0.35)
        const amp = impulse !== undefined ? impulse : 0.45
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
              const hL = mask[i - 1] ? curCurr[i - 1] : curCurr[i] * 0.85
              const hR = mask[i + 1] ? curCurr[i + 1] : curCurr[i] * 0.85
              const hU = mask[i - cols] ? curCurr[i - cols] : curCurr[i] * 0.85
              const hD = mask[i + cols] ? curCurr[i + cols] : curCurr[i] * 0.85
              const lap = hL + hR + hU + hD - 4.0 * curCurr[i]
              let v = (curCurr[i] * 1.982 - curPrev[i] * 0.982) + 0.24 * lap
              if (!(v >= -1.0 && v <= 1.0)) v = (v > 1.0) ? 1.0 : (v < -1.0 ? -1.0 : 0.0)
              curNext[i] = v * 0.992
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
              texData[oIdx + 1] = Math.max(0, Math.min(255, Math.round((dx * 2.2 + 0.5) * 255)))
              texData[oIdx + 2] = Math.max(0, Math.min(255, Math.round((dz * 2.2 + 0.5) * 255)))
              texData[oIdx + 3] = mask[i] ? 255 : 0
            }
          }
          tex.needsUpdate = true
        }
      }

      const _sampleOut = { h: 0, dx: 0, dz: 0 }
      function sample(wx, wz) {
        const fc = Math.max(1, Math.min(cols - 2.001, ((wx - minX) / spanX) * cols - 0.5))
        const fr = Math.max(1, Math.min(rows - 2.001, ((wz - minZ) / spanZ) * rows - 0.5))
        const c0 = Math.floor(fc), r0 = Math.floor(fr)
        const tx = fc - c0, tz = fr - r0
        const i00 = r0 * cols + c0
        const h00 = curCurr[i00], h10 = curCurr[i00 + 1]
        const h01 = curCurr[i00 + cols], h11 = curCurr[i00 + cols + 1]
        const h0 = h00 + (h10 - h00) * tx
        const h1 = h01 + (h11 - h01) * tx
        _sampleOut.h = h0 + (h1 - h0) * tz
        _sampleOut.dx = (h10 - h00) * (1 - tz) + (h11 - h01) * tz
        _sampleOut.dz = (h01 - h00) * (1 - tx) + (h11 - h10) * tx
        return _sampleOut
      }

      return { tex, cols, rows, minX, maxX, minZ, maxZ, spanX, spanZ, disturb, step, sample }
    }

    function createWaterMaterial(sim, opts) {
      const o = opts || {}
      const uniforms = {
        uWaveTex: { value: sim.tex },
        uBounds: { value: new THREE.Vector4(sim.minX, sim.minZ, 1.0 / sim.spanX, 1.0 / sim.spanZ) },
        uTime: skyUniforms.uTime,
        uSunDir: skyUniforms.uSunDir,
        uSunCol: skyUniforms.uSunCol,
        uSkyTop: skyUniforms.uTop,
        uSkyHorizon: skyUniforms.uHorizon,
        uShallowCol: { value: new THREE.Color(o.shallow || '#4ad4d9') },
        uDeepCol: { value: new THREE.Color(o.deep || '#0e6987') },
        uBedCol: { value: new THREE.Color(o.bed || '#c7b293') },
        uNight: skyUniforms.uNight,
        uWaveAmp: { value: o.amp !== undefined ? o.amp : 0.09 },
      }
      return new THREE.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        vertexShader: [
          'uniform sampler2D uWaveTex;',
          'uniform vec4 uBounds;',
          'uniform float uTime, uWaveAmp;',
          'varying vec3 vWorldPos;',
          'varying vec2 vWUv;',
          'void main() {',
          '  vec4 wp = modelMatrix * vec4(position, 1.0);',
          '  vec2 wuv = (wp.xz - uBounds.xy) * uBounds.zw;',
          '  vec4 wv = texture2D(uWaveTex, clamp(wuv, 0.01, 0.99));',
          '  float edge = smoothstep(0.10, 0.65, wv.a);',
          '  float h = (wv.r - 0.5) * 2.0 * uWaveAmp * edge;',
          '  float cap = (sin(wp.x * 5.2 + uTime * 2.2) * cos(wp.z * 4.8 - uTime * 1.9)) * 0.012 * edge;',
          '  wp.y += h + cap;',
          '  vWorldPos = wp.xyz;',
          '  vWUv = wuv;',
          '  gl_Position = projectionMatrix * viewMatrix * wp;',
          '}',
        ].join('\n'),
        fragmentShader: [
          'uniform sampler2D uWaveTex;',
          'uniform vec3 uSunDir, uSunCol, uSkyTop, uSkyHorizon, uShallowCol, uDeepCol, uBedCol;',
          'uniform float uTime, uNight;',
          'varying vec3 vWorldPos;',
          'varying vec2 vWUv;',
          'float causticPat(vec2 p, float t) {',
          '  float a = sin(p.x * 7.5 + sin(p.y * 5.2 + t * 1.6) * 1.4 + t * 1.3);',
          '  float b = cos(p.y * 7.8 + cos(p.x * 5.6 - t * 1.4) * 1.4 - t * 1.1);',
          '  float c = sin((p.x + p.y) * 5.4 - t * 1.5);',
          '  float v = abs(a * 0.45 + b * 0.45 + c * 0.25);',
          '  return pow(1.0 - clamp(v, 0.0, 1.0), 4.0);',
          '}',
          'void main() {',
          '  vec4 wv = texture2D(uWaveTex, clamp(vWUv, 0.005, 0.995));',
          '  float sx = (wv.g - 0.5) * 2.0;',
          '  float sz = (wv.b - 0.5) * 2.0;',
          '  float cx = cos(vWorldPos.x * 6.4 + uTime * 2.4) * 0.065 + sin(vWorldPos.z * 8.1 - uTime * 2.0) * 0.045;',
          '  float cz = sin(vWorldPos.z * 6.1 - uTime * 2.1) * 0.065 + cos(vWorldPos.x * 7.7 + uTime * 1.8) * 0.045;',
          '  vec3 N = normalize(vec3(-(sx * 1.9 + cx), 1.0, -(sz * 1.9 + cz)));',
          '  vec3 V = normalize(cameraPosition - vWorldPos);',
          '  vec3 L = normalize(uSunDir);',
          '  vec3 R = reflect(-V, N);',
          '  float fresnel = 0.06 + 0.94 * pow(1.0 - max(dot(N, V), 0.0), 3.8);',
          '  float depthMask = smoothstep(0.08, 0.92, wv.a);',
          '  vec3 bodyCol = mix(uShallowCol, uDeepCol, clamp(0.32 + depthMask * 0.52, 0.0, 1.0));',
          '  vec2 refrUv = vWorldPos.xz + N.xz * 0.16;',
          '  float caust = causticPat(refrUv, uTime) * (1.0 - uNight * 0.65);',
          '  vec3 bedLight = mix(uBedCol * 0.85, vec3(0.95, 0.98, 1.0), caust * 0.55);',
          '  vec3 waterBase = mix(bodyCol, bodyCol * 0.72 + bedLight * 0.28 + caust * vec3(0.22, 0.34, 0.36), 0.62);',
          '  vec3 skyRefl = mix(uSkyHorizon, uSkyTop, clamp(R.y * 0.8 + 0.15, 0.0, 1.0));',
          '  vec3 H = normalize(L + V);',
          '  float spec = pow(max(dot(N, H), 0.0), 96.0) * (1.25 - uNight * 0.45);',
          '  float steep = clamp(length(vec2(sx, sz)) * 1.4, 0.0, 1.0);',
          '  float shoreFoam = (1.0 - smoothstep(0.18, 0.86, wv.a)) * 0.48 + steep * 0.32;',
          '  vec3 col = mix(waterBase, skyRefl, clamp(fresnel * 0.68, 0.08, 0.78));',
          '  col += uSunCol * spec;',
          '  col = mix(col, vec3(0.94, 0.97, 0.98), clamp(shoreFoam, 0.0, 0.68));',
          '  float alpha = clamp(0.54 + depthMask * 0.12 + fresnel * 0.18 + shoreFoam * 0.16, 0.48, 0.88);',
          '  gl_FragColor = vec4(min(col, vec3(5.0)), alpha);',
          '}',
        ].join('\n'),
      })
    }

    return {
      hdrPipeline,
      patchClayMat,
      patchPapercraftMat,
      clayMat,
      paperMat,
      brassMat,
      darkIronMat,
      creamClayMat,
      terracottaMat,
      walnutMat,
      navyClayMat,
      burgundyClayMat,
      slateClayMat,
      mossClayMat,
      vertexClayMat,
      groundClayMat,
      vertexPaperMat,
      skyUniforms,
      skyMesh,
      createSkyDome,
      applySkyKeyframes,
      createShallowWaterSim,
      createWaterMaterial,
      registerShaderPreset,
      getShaderPresetMat,
      dispose() {
        hdrPipeline.dispose()
        clayTouchTex.dispose()
        paperNoiseTex.dispose()
      },
    }
  }
`
