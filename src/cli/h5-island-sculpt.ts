// 幸運島與水族館共用；角色造型定義在 h5-island-cast.ts
// 黏土塑形引擎：以有號距離場（SDF）平滑融合形體，再用 surface nets 轉成網格
// 同色部位融成一塊（耳、鼻、髮束），異色部位分件相嵌，交界烘焙接觸陰影
// 重要：全檔位於 String.raw 內，禁止出現反引號或 dollar-brace 插值

import { ISLAND_CAST_JS } from './h5-island-cast.js'

const SCULPT_ENGINE_JS = String.raw`
  function createClaySculptor(THREE) {
    // ── 距離場基本形（回傳負值代表在形體內）──
    function ell(x, y, z, cx, cy, cz, rx, ry, rz) {
      const ax = (x - cx) / rx, ay = (y - cy) / ry, az = (z - cz) / rz
      const k0 = Math.sqrt(ax * ax + ay * ay + az * az)
      if (k0 < 1e-5) return -Math.min(rx, ry, rz)
      const bx = ax / rx, by = ay / ry, bz = az / rz
      return k0 * (k0 - 1) / Math.sqrt(bx * bx + by * by + bz * bz)
    }
    function cap(x, y, z, a, b, ra, rb) {
      const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2]
      const px = x - a[0], py = y - a[1], pz = z - a[2]
      const h = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / Math.max(1e-8, bx * bx + by * by + bz * bz)))
      const dx = px - bx * h, dy = py - by * h, dz = pz - bz * h
      return Math.sqrt(dx * dx + dy * dy + dz * dz) - (ra + (rb - ra) * h)
    }
    function chain(x, y, z, pts, k) {
      let d = 1e3
      for (let i = 0; i < pts.length - 1; i++) d = smin(d, cap(x, y, z, pts[i], pts[i + 1], pts[i][3], pts[i + 1][3]), k)
      return d
    }
    function smin(a, b, k) {
      const h = Math.max(0, k - Math.abs(a - b)) / k
      return Math.min(a, b) - h * h * k * 0.25
    }
    function smax(a, b, k) { return -smin(-a, -b, k) }
    // 手捏不平整：低頻起伏，讓左右不完全對稱
    function wobble(x, y, z, amp, seed) {
      return amp * (Math.sin(x * 7.1 + y * 3.3 + seed) * Math.sin(y * 6.3 - z * 4.1 + seed * 1.7) + 0.6 * Math.sin(z * 8.7 + x * 5.2 - seed) * Math.sin(y * 9.1 + seed * 2.3))
    }

    // ── surface nets：每個跨越表面的格子產生一個頂點 ──
    // 寫成 generator：背景捏製時可在任一段停下，把主執行緒還給畫面
    function* meshSteps(sdf, box, cell) {
      const nx = Math.ceil((box[3] - box[0]) / cell) + 1
      const ny = Math.ceil((box[4] - box[1]) / cell) + 1
      const nz = Math.ceil((box[5] - box[2]) / cell) + 1
      const f = new Float32Array(nx * ny * nz)
      // 先用 4 格見方的區塊中心估距離，離表面夠遠就整塊跳過（距離場為近似值，故留 1.9 倍餘裕）
      const B = 4, reach = B * 0.5 * cell * Math.sqrt(3) * 1.9
      for (let c0 = 0; c0 < nz; c0 += B) for (let b0 = 0; b0 < ny; b0 += B) for (let a0 = 0; a0 < nx; a0 += B) {
        const mid = (B - 1) * 0.5
        const dm = sdf(box[0] + (a0 + mid) * cell, box[1] + (b0 + mid) * cell, box[2] + (c0 + mid) * cell)
        const far = Math.abs(dm) > reach
        for (let c = c0; c < Math.min(nz, c0 + B); c++) for (let b = b0; b < Math.min(ny, b0 + B); b++) for (let a = a0; a < Math.min(nx, a0 + B); a++) {
          const edge = a === 0 || b === 0 || c === 0 || a === nx - 1 || b === ny - 1 || c === nz - 1
          const d = far ? dm : sdf(box[0] + a * cell, box[1] + b * cell, box[2] + c * cell)
          // 邊界強制在形體外，確保網格封閉
          f[a + nx * (b + ny * c)] = edge ? Math.max(d, cell * 0.25) : d
        }
        if (a0 === 0) yield
      }
      const at = (a, b, c) => a + nx * (b + ny * c)
      const vid = new Int32Array(nx * ny * nz).fill(-1)
      const pos = [], idx = []
      const off = [0, 1, nx, nx + 1, nx * ny, nx * ny + 1, nx * ny + nx, nx * ny + nx + 1]
      const E = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7]
      for (let c = 0; c < nz - 1; c++) for (let b = 0; b < ny - 1; b++) for (let a = 0; a < nx - 1; a++) {
        const o = at(a, b, c)
        let neg = 0
        for (let q = 0; q < 8; q++) if (f[o + off[q]] < 0) neg++
        if (neg === 0 || neg === 8) continue
        let sx = 0, sy = 0, sz = 0, n = 0
        for (let e = 0; e < 24; e += 2) {
          const p = E[e], q = E[e + 1], fp = f[o + off[p]], fq = f[o + off[q]]
          if ((fp < 0) === (fq < 0)) continue
          const t = fp / (fp - fq)
          sx += (p & 1) + ((q & 1) - (p & 1)) * t
          sy += ((p >> 1) & 1) + (((q >> 1) & 1) - ((p >> 1) & 1)) * t
          sz += (p >> 2) + ((q >> 2) - (p >> 2)) * t
          n++
        }
        vid[o] = pos.length / 3
        pos.push(box[0] + (a + sx / n) * cell, box[1] + (b + sy / n) * cell, box[2] + (c + sz / n) * cell)
      }
      const quad = (p, q, r, s, flip) => {
        if (flip) idx.push(p, r, q, p, s, r)
        else idx.push(p, q, r, p, r, s)
      }
      const X = 1, Y = nx, Z = nx * ny
      for (let c = 0; c < nz - 1; c++) for (let b = 0; b < ny - 1; b++) for (let a = 0; a < nx - 1; a++) {
        const o = at(a, b, c), s = f[o] < 0
        if (b && c && s !== f[o + X] < 0) quad(vid[o - Y - Z], vid[o - Z], vid[o], vid[o - Y], !s)
        if (a && c && s !== f[o + Y] < 0) quad(vid[o - X - Z], vid[o - X], vid[o], vid[o - Z], !s)
        if (a && b && s !== f[o + Z] < 0) quad(vid[o - X - Y], vid[o - Y], vid[o], vid[o - X], !s)
      }
      return { pos, idx }
    }

    // parts: [{ sdf, box, color, tint?, cell? }]；pivot 為樞紐，輸出頂點以它為原點
    // near：不屬於此網格、但會投下接觸陰影的鄰近距離場
    // 形狀與上色分開：同一個形狀可以換配色而不必重捏
    function* shapeSteps(parts, pivot, cell, near) {
      const P = [], N = [], A = [], I = [], ends = []
      const h = 0.004
      for (const part of parts) {
        const sdf = part.sdf
        const m = yield* meshSteps(sdf, part.box, part.cell || cell)
        const base = P.length / 3
        const pad = 0.05
        const others = parts.filter((o) => o !== part).concat((near || []).map((sdf) => ({ sdf })))
        for (let i = 0; i < m.pos.length; i += 3) {
          if (i % 192 === 0) yield
          let x = m.pos[i], y = m.pos[i + 1], z = m.pos[i + 2]
          let gx = sdf(x + h, y, z) - sdf(x - h, y, z)
          let gy = sdf(x, y + h, z) - sdf(x, y - h, z)
          let gz = sdf(x, y, z + h) - sdf(x, y, z - h)
          const gl = Math.sqrt(gx * gx + gy * gy + gz * gz)
          if (gl > 1e-7) { gx /= gl; gy /= gl; gz /= gl } else { gx = 0; gy = 1; gz = 0 }
          // 貼回真實表面，消除格子階梯感
          const d = Math.max(-cell, Math.min(cell, sdf(x, y, z))) * 0.8
          x -= gx * d; y -= gy * d; z -= gz * d
          P.push(x - pivot[0], y - pivot[1], z - pivot[2])
          N.push(gx, gy, gz)
          // 自身凹溝＋鄰件距離 → 接觸陰影
          const r = 0.055
          let ao = Math.min(1, sdf(x + gx * r, y + gy * r, z + gz * r) / r)
          const qx = x + gx * r * 0.6, qy = y + gy * r * 0.6, qz = z + gz * r * 0.6
          for (const o of others) {
            const b = o.box
            if (b && (qx < b[0] - pad || qy < b[1] - pad || qz < b[2] - pad || qx > b[3] + pad || qy > b[4] + pad || qz > b[5] + pad)) continue
            ao = Math.min(ao, o.sdf(qx, qy, qz) / (r * 0.9))
          }
          ao = Math.max(0, ao)
          A.push(ao * ao * (3 - 2 * ao))
        }
        for (const v of m.idx) I.push(base + v)
        ends.push(P.length / 3)
      }
      return { pos: new Float32Array(P), nrm: new Float32Array(N), ao: new Float32Array(A), idx: new Uint32Array(I), ends }
    }
    function paint(parts, pivot, shape) {
      const col = new Float32Array(shape.pos.length)
      const base = new THREE.Color(), c = new THREE.Color(), dark = new THREE.Color()
      let v = 0
      parts.forEach((part, k) => {
        base.set(part.color)
        for (; v < shape.ends[k]; v++) {
          c.copy(base)
          if (part.tint) part.tint(c, shape.pos[v * 3] + pivot[0], shape.pos[v * 3 + 1] + pivot[1], shape.pos[v * 3 + 2] + pivot[2])
          dark.setRGB(c.r * 0.46, c.g * 0.36, c.b * 0.34)
          dark.lerp(c, shape.ao[v])
          col[v * 3] = dark.r; col[v * 3 + 1] = dark.g; col[v * 3 + 2] = dark.b
        }
      })
      return col
    }
    function toGeometry(shape, col) {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(shape.pos, 3))
      g.setAttribute('normal', new THREE.BufferAttribute(shape.nrm, 3))
      g.setAttribute('color', new THREE.BufferAttribute(col, 3))
      g.setIndex(new THREE.BufferAttribute(shape.idx, 1))
      return g
    }
    function build(parts, pivot, cell, near) {
      const steps = shapeSteps(parts, pivot, cell, near)
      let r = steps.next()
      while (!r.done) r = steps.next()
      return toGeometry(r.value, paint(parts, pivot, r.value))
    }

    // 沿 +z 方向找表面，讓眼睛、嘴巴貼合臉部
    function frontZ(sdf, x, y) {
      let z = 0.8
      for (let i = 0; i < 40; i++) {
        const d = sdf(x, y, z)
        if (d < 0.0008) break
        z -= d * 0.8
      }
      return z
    }
    return { ell, cap, chain, smin, smax, wobble, shapeSteps, paint, toGeometry, build, frontZ }
  }

  // 手捏黏土材質（塑形件專用）：指紋、壓痕、抹痕先算成高度場，貼圖存梯度＋高度＋油潤度
  // 遠看由 mipmap 把梯度平均成零，細節自然淡出、不會閃爍
  function makeClayTouchTex(THREE, size) {
    const hash2 = (x, y) => {
      const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
      return v - Math.floor(v)
    }
    const wrap = (v, n) => ((v % n) + n) % n
    const pn = (u, v, nu, nv, seed) => {
      const x = u * nu, y = v * nv, xi = Math.floor(x), yi = Math.floor(y)
      const fx = x - xi, fy = y - yi
      const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy)
      const h = (a, b) => hash2(wrap(a, nu) + seed * 17.3, wrap(b, nv) + seed * 9.1)
      const p = h(xi, yi) + (h(xi + 1, yi) - h(xi, yi)) * sx
      const q = h(xi, yi + 1) + (h(xi + 1, yi + 1) - h(xi, yi + 1)) * sx
      return p + (q - p) * sy
    }
    const H = new Float32Array(size * size), O = new Float32Array(size * size)
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const u = x / size, v = y / size
      const lump = pn(u, v, 5, 5, 1) * 0.62 + pn(u, v, 11, 11, 2) * 0.30
      const mask = Math.max(0, pn(u, v, 6, 6, 3) - 0.45) * 1.8
      const smear = (pn(u, v, 7, 74, 4) - 0.5) * mask * 0.075
      const pit = Math.max(0, pn(u, v, 62, 62, 5) - 0.87) * -0.40
      const grain = (pn(u, v, 128, 128, 6) - 0.5) * 0.022
      H[y * size + x] = lump * 0.62 + smear + pit + grain
      O[y * size + x] = 0.40 + mask * 0.35
    }
    // 指腹壓痕：橢圓淺坑，內有同心弧紋
    for (let i = 0; i < 15; i++) {
      const cx = hash2(i, 31.7), cy = hash2(i, 57.1), ang = hash2(i, 73.9) * 6.283
      const ra = 0.070 + hash2(i, 11.3) * 0.022, rb = ra * 1.32
      const ca = Math.cos(ang), sa = Math.sin(ang), R = Math.ceil(rb * 1.5 * size)
      const px = Math.round(cx * size), py = Math.round(cy * size)
      for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
        const a = (dx * ca + dy * sa) / size, b = (-dx * sa + dy * ca) / size
        const e = (a * a) / (ra * ra) + (b * b) / (rb * rb)
        if (e > 2.0) continue
        const m = Math.exp(-e * e * 1.6)
        const k = wrap(py + dy, size) * size + wrap(px + dx, size)
        const bend = Math.hypot(a, (b + rb * 0.55) * 0.72) + Math.sin(a * 60 + i) * 0.0016
        H[k] += -0.075 * m + Math.sin(bend * 6.283 / 0.0135) * 0.010 * m
        O[k] = Math.min(1, O[k] + 0.42 * m)
      }
    }
    const data = new Uint8Array(size * size * 4)
    const enc = (g) => Math.max(0, Math.min(255, Math.round(127.5 + g * 127.5)))
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = y * size + x
      const gx = (H[y * size + wrap(x + 1, size)] - H[y * size + wrap(x - 1, size)]) * size * 0.5
      const gy = (H[wrap(y + 1, size) * size + x] - H[wrap(y - 1, size) * size + x]) * size * 0.5
      data[i * 4] = enc(gx * 0.11)
      data[i * 4 + 1] = enc(gy * 0.11)
      data[i * 4 + 2] = Math.max(0, Math.min(255, Math.round(H[i] * 255)))
      data[i * 4 + 3] = Math.round(O[i] * 255)
    }
    const tex = new THREE.DataTexture(data, size, size)
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping
    tex.magFilter = THREE.LinearFilter
    tex.minFilter = THREE.LinearMipmapLinearFilter
    tex.generateMipmaps = true
    tex.anisotropy = 4
    tex.needsUpdate = true
    return tex
  }
  // 角色與島上景物共用同一張手感貼圖；dispose 只釋放顯示記憶體，再用到時會自動重傳
  function clayTouchTexture(THREE) {
    return clayTouchTexture.cached || (clayTouchTexture.cached = makeClayTouchTex(THREE, 512))
  }
  // 同一場景的角色共用一份材質與貼圖
  function createSculptClayMat(THREE, opts) {
    if (createSculptClayMat.cached) return createSculptClayMat.cached
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0 })
    const o = opts || {}
    const clayTouchTex = clayTouchTexture(THREE)
    createSculptClayMat.cached = mat
    mat.addEventListener('dispose', () => {
      clayTouchTex.dispose()
      disposeClayStore(mat)
      createSculptClayMat.cached = null
    })
    const uScale = { value: o.scale !== undefined ? o.scale : 0.92 }
    const uBump = { value: o.bump !== undefined ? o.bump : 0.42 }
    const uGlow = { value: o.glow !== undefined ? o.glow : 0.34 }
    mat.customProgramCacheKey = () => 'clay_sculpt_v1'
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTouch = { value: clayTouchTex }
      sh.uniforms.uTouchScale = uScale
      sh.uniforms.uTouchBump = uBump
      sh.uniforms.uTouchGlow = uGlow
      // 取樣座標與法線都留在物件空間：角色走動時紋理跟著身體，不會滑動
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying highp vec3 vTouchP;\nvarying vec3 vTouchN;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvTouchP = position;\nvTouchN = objectNormal;')
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', [
          '#include <common>',
          'uniform sampler2D uTouch;',
          'uniform float uTouchScale, uTouchBump, uTouchGlow;',
          'uniform mat3 normalMatrix;',
          'varying highp vec3 vTouchP;',
          'varying vec3 vTouchN;',
        ].join('\n'))
        .replace('#include <normal_fragment_maps>', [
          '#include <normal_fragment_maps>',
          '{',
          '  vec3 on = dot(vTouchN, vTouchN) > 1e-6 ? normalize(vTouchN) : vec3(0.0, 1.0, 0.0);',
          '  vec3 w = pow(abs(on), vec3(5.0)); w /= max(1e-4, w.x + w.y + w.z);',
          '  vec3 tp = vTouchP * uTouchScale;',
          '  vec4 tx = texture2D(uTouch, tp.zy + vec2(0.31, 0.17));',
          '  vec4 ty = texture2D(uTouch, tp.xz + vec2(0.73, 0.59));',
          '  vec4 tz = texture2D(uTouch, tp.xy);',
          '  vec2 gx = tx.xy * 2.0 - 1.0, gy = ty.xy * 2.0 - 1.0, gz = tz.xy * 2.0 - 1.0;',
          '  vec3 grad = w.x * vec3(0.0, gx.y, gx.x) + w.y * vec3(gy.x, 0.0, gy.y) + w.z * vec3(gz.x, gz.y, 0.0);',
          '  grad -= on * dot(grad, on);',
          '  normal = normalize(normal - normalMatrix * grad * uTouchBump / max(0.2, length(normalMatrix * on)));',
          '  if (!(dot(normal, normal) > 0.5)) normal = vec3(0.0, 1.0, 0.0);',
          '  float hgt = tx.z * w.x + ty.z * w.y + tz.z * w.z;',
          '  float oil = tx.w * w.x + ty.w * w.y + tz.w * w.z;',
          '  diffuseColor.rgb *= 0.90 + hgt * 0.22;',
          '  roughnessFactor = clamp(roughnessFactor + (0.5 - oil) * 0.34, 0.36, 0.90);',
          '}',
        ].join('\n'))
        // 明暗交界透出暖色：光線在黏土淺層散射
        .replace('#include <lights_fragment_end>', [
          '#include <lights_fragment_end>',
          '#if NUM_DIR_LIGHTS > 0',
          '{',
          '  float nl = dot(normal, directionalLights[0].direction);',
          '  float wrapL = max(0.0, (nl + 0.55) / 1.55) - max(0.0, nl);',
          '  reflectedLight.directDiffuse += max(0.0, wrapL) * uTouchGlow * directionalLights[0].color * RECIPROCAL_PI * diffuseColor.rgb * vec3(1.0, 0.58, 0.42);',
          '}',
          '#endif',
        ].join('\n'))
        .replace('#include <opaque_fragment>', 'outgoingLight = min(outgoingLight, vec3(48.0));\n#include <opaque_fragment>')
    }
    return mat
  }
`

export const ISLAND_SCULPT_JS = SCULPT_ENGINE_JS + '\n' + ISLAND_CAST_JS
