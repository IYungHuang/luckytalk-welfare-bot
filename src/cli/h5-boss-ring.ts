// Boss 對決的環狀選單：以英雄為圓心的兩層透明圓環。內環是類別，外環隨類別滾動展開招式，環外是命中格刻度
// 由 h5-boss-client.ts 串在 BOSS_CINE_JS 之後（BossRing）。環放在主場景並吃深度，後半圈會繞到英雄身後。
// 金屬件 assets/boss/menu_ring.glb 由 scripts/make_boss_menu_ring.py 產生；圖示沿用 card_*.glb 武器模型。燈光固定，發亮一律走材質。
// 字串內不可出現反引號或「錢號＋左大括號」。

export const BOSS_RING_JS = String.raw`var BossRing = (() => {
  'use strict'
  const { clamp, lerp, smooth } = BossCine
  const OPEN_MS = 520, CAST_MS = 260, DROP_MS = 220
  const CATS = [
    { id: 'basic', name: '普攻', color: '#3fe0a0' },
    { id: 'phys', name: '物攻', color: '#ff6a4d' },
    { id: 'skill', name: '技能', color: '#58b4ff' },
    { id: 'field', name: '地形', color: '#ffb84a' },
  ]

  /** 各層半徑與字級（CSS px）。step 為相鄰選項的夾角 */
  function metrics(w, h) {
    if (w / h < 1.05) {
      const k = clamp(Math.min(w / 344, h / 500), 0.86, 1.25)
      return { compact: true, r: [48 * k, 82 * k, 90 * k, 158 * k], step1: 0.72, step2: 0.38, f1: 14 * k, f2: 13 * k, sub: Math.max(12, 12 * k), icon: 40 * k, gem: 172 * k, gemR: 6.5 * k }
    }
    const k = clamp(h / 631, 0.66, 1.25)
    return { compact: false, r: [112 * k, 158 * k, 170 * k, 258 * k], step1: 0.6, step2: 0.52, f1: 19 * k, f2: 17.5 * k, sub: Math.max(12, 14 * k), icon: 62 * k, gem: 278 * k, gemR: 8.5 * k }
  }
  /** 依目前選項決定類別與兩層的滾動目標 */
  function target(items, id) {
    const it = items.find((x) => x.id === id) || items[0]; if (!it) return { cat: 0, idx: 0, cats: [] }
    const cats = CATS.filter((c) => items.some((x) => x.cat === c.id))
    return { cat: cats.findIndex((c) => c.id === it.cat), idx: items.filter((x) => x.cat === it.cat).indexOf(it), cats }
  }
  /** 選項在環上的位置（px，圓心為原點，y 向上）。o＝與選中者相差幾格，open＝展開程度，dir＝展開方向 */
  function spot(m, layer, o, open, dir) {
    const r = layer === 1 ? (m.r[0] + m.r[1]) / 2 : lerp(m.r[1], (m.r[2] + m.r[3]) / 2, open), a = -o * (layer === 1 ? m.step1 : m.step2) * (layer === 1 ? 1 : open)
    return { x: Math.cos(a) * r * dir, y: Math.sin(a) * r, a }
  }
  /** 項目內的排版（px，相對項目中心）。窄螢幕沒選中的只留文字，三個選項才放得進底部橫條之上 */
  function layout(m, near) {
    if (!m.compact) return { icon: 1, name: -m.icon * 0.42, sub: -m.icon * 0.42 - m.f2 * 1.02, subA: 1 }
    const name = lerp(7, -m.icon * 0.34, near)
    return { icon: near, name, sub: name - m.f2 * 1.02, subA: 1 - near } // 選中項的副標已寫在路線列與說明板
  }
  /** 往前或往後滾一格，跨類別連續，不可用的也會停（看得到原因），到底就停 */
  function roll(items, id, d) {
    const i = items.findIndex((x) => x.id === id)
    return items[clamp((i < 0 ? 0 : i) + d, 0, items.length - 1)].id
  }

  /** 出入場狀態機：只在「收起 → 亮出」的邊緣展開；第一次看到直接就位 */
  function createFlow() {
    let shown = null, dealAt = -1e9, hideAt = -1e9, casting = false
    return {
      step(show, now, cast) {
        let ev = null
        if (shown === null) { shown = show; return null }
        if (show && !shown) { dealAt = now; ev = 'deal' }
        if (!show && shown) { hideAt = now; casting = cast; ev = cast ? 'cast' : 'drop' }
        shown = show
        return ev
      },
      skip() { shown = null; dealAt = -1e9 },
      /** open 0..1 展開程度；cast 0..1 出招收束；visible */
      pose(now) {
        if (shown) return { open: clamp((now - dealAt) / OPEN_MS, 0, 1), cast: 0, visible: true }
        const k = clamp((now - hideAt) / (casting ? CAST_MS : DROP_MS), 0, 1)
        return { open: casting ? 1 : 1 - k, cast: casting ? k : 0, visible: k < 1 }
      },
    }
  }

  const FONT = '"Songti TC","Noto Serif TC","Noto Serif CJK TC","PMingLiU",serif'
  function textCanvas(w, h, text, size, colors) {
    const c = document.createElement('canvas'); c.width = w; c.height = h
    const g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.font = '900 ' + size + 'px ' + FONT
    g.translate(w / 2, h / 2); g.scale(Math.min(1, w * 0.95 / g.measureText(text).width), 1)
    g.shadowColor = 'rgba(0,0,0,.9)'; g.shadowBlur = size * 0.2
    g.strokeStyle = 'rgba(6,8,18,.95)'; g.lineWidth = size * 0.2; g.strokeText(text, 0, 0); g.shadowBlur = 0
    const gr = g.createLinearGradient(0, -size / 2, 0, size / 2); colors.forEach((k, i) => gr.addColorStop(i / (colors.length - 1), k))
    g.fillStyle = gr; g.fillText(text, 0, 0)
    return c
  }

  function create(THREE, env) {
    const { scene, camera, loadGlb, normalizeGlb, maxAniso, sfx } = env
    const flow = createFlow(), root = new THREE.Group(), dial = new THREE.Group()
    root.visible = false; root.add(dial); scene.add(root)
    const uTime = { value: 0 }, acc = new THREE.Color(CATS[0].color), accT = new THREE.Color()
    const NOISE = [
      'float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}',
      'float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}',
      'float fbm(vec2 p){return vn(p)*.55+vn(p*2.1+7.)*.3+vn(p*4.3+3.)*.15;}',
    ].join('\n')
    // 玻璃環：一張面片用極座標畫兩層玻璃帶、流光、刻度與選中扇區
    const QUAD = 720
    const glassU = {
      uTime, uAcc: { value: acc }, uDir: { value: 1 }, uR: { value: new THREE.Vector4(112, 158, 170, 258) }, uStep: { value: new THREE.Vector2(0.6, 0.52) },
      uRoll: { value: new THREE.Vector2() }, uSpan: { value: new THREE.Vector2(1, 1) }, uOpen: { value: 0 }, uFade: { value: 1 }, uFlash: { value: 0 }, uPix: { value: 1 },
    }
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(QUAD, QUAD), new THREE.ShaderMaterial({
      uniforms: glassU, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
      vertexShader: 'varying vec2 vP;void main(){vP=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: NOISE + [
        'uniform float uTime,uDir,uOpen,uFade,uFlash,uPix;uniform vec3 uAcc;uniform vec4 uR;uniform vec2 uStep,uRoll,uSpan;varying vec2 vP;',
        'float band(float r,float a,float b){float w=1.2*uPix;return smoothstep(a-w,a+w,r)*(1.-smoothstep(b-w,b+w,r));}',
        'float line(float d,float w){return 1.-smoothstep(w*.4*uPix,w*1.4*uPix,abs(d));}',
        'void main(){',
        '  vec2 p=vec2(vP.x*uDir,vP.y);float r=length(p),a=atan(p.y,p.x),aa=abs(a);',
        '  float sweep=smoothstep(uOpen*3.5,uOpen*3.5-.35,aa);',
        '  float n=fbm(vec2(a*3.+uTime*.12,r*.022-uTime*.1)),n2=fbm(vec2(a*6.-uTime*.2,r*.05));',
        '  vec3 col=vec3(0.);float al=0.;',
        '  for(int k=0;k<2;k++){',
        '    float r0=k==0?uR.x:uR.z,r1=k==0?uR.y:uR.w,st=k==0?uStep.x:uStep.y,ro=k==0?uRoll.x:uRoll.y,sp=k==0?uSpan.x:uSpan.y;',
        '    float far=k==0?mix(1.,.34,smoothstep(1.5,2.4,aa)):1.-smoothstep(1.05,1.32,aa);',
        '    float b=band(r,r0,r1)*far;float t=(r-r0)/(r1-r0);',
        '    float rim=pow(abs(t*2.-1.),5.);',
        '    float cell=a/st-ro;float inRange=step(-sp-.5,-cell)*0.+1.;',
        '    float sep=line((fract(cell)-.5)*st*r,1.)*(1.-smoothstep(1.,1.3,aa))*smoothstep(.02,.2,t)*smoothstep(.98,.8,t);',
        '    float sel=1.-smoothstep(st*.5-.012,st*.5+.012,aa);',
        '    float fall=exp(-aa*aa/(st*st)*1.3);',
        '    vec3 g=mix(vec3(.03,.05,.11),uAcc*.22,.25+.5*n);',
        '    g+=uAcc*smoothstep(.5,.85,n)*.26+uAcc*rim*(.3+.35*n2)+vec3(1.)*pow(max(0.,1.-abs(t-.8)*7.),2.)*.1*smoothstep(-.6,1.6,a)*(.5+n2);',
        '    g+=sep*uAcc*.4*inRange;',
        '    g+=sel*(uAcc*(.26+.5*t*t+.12*sin(uTime*4.))+vec3(1.,.95,.85)*(line(aa*r-st*.5*r,1.4)*.55+rim*.35));',
        '    float ga=(.4+.18*n+.3*rim+sel*.16+fall*.08)*b;',
        '    col=mix(col,g,step(.001,b));al=max(al,ga);',
        '    float ed=(line(r-r0,1.1)+line(r-r1,1.1))*far;col+=mix(uAcc,vec3(1.),.35)*ed*.75;al=max(al,ed*.75);',
        '  }',
        // 外圈細刻度：滾動時跟著轉
        '  float tr=uR.w+13.*(uR.w/258.);float tick=line((fract((a+uRoll.y*uStep.y)/.0436)-.5)*.0436*r,.8)*band(r,tr-3.,tr+3.)*(1.-smoothstep(.8,1.15,aa));',
        '  col+=uAcc*tick;al=max(al,tick*.7);',
        // 選中的扇區往霸王方向射出一束光
        '  float ray=exp(-abs(p.y)*.07)*smoothstep(uR.w,uR.w+6.,p.x)*(1.-smoothstep(uR.w+8.,uR.w+80.,p.x));col+=uAcc*ray*.8;al=max(al,ray*.45);',
        '  float halo=exp(-abs(r-uR.w)*.05)*(1.-smoothstep(.9,1.4,aa))*.12;col+=uAcc*halo;al=max(al,halo*.5);',
        '  col+=uAcc*uFlash*1.4*step(.001,al)+uFlash*.5*step(.001,al);',
        '  gl_FragColor=vec4(col,clamp(al*(1.+uFlash),0.,1.)*sweep*uFade);if(gl_FragColor.a<.004)discard;',
        '}',
      ].join('\n'),
    }))
    glass.renderOrder = 30; dial.add(glass)

    // 雕花金屬：inner 隨滾動轉動，outer 固定朝向霸王
    const metal = [], gears = new THREE.Group(), arc = new THREE.Group(); dial.add(gears, arc)
    let waiting = 1
    const done = () => { if (--waiting === 0) warm() }
    loadGlb('menu_ring.glb').then((res) => {
      if (!res || !res.scene) return
      for (const [name, into] of [['inner', gears], ['outer', arc]]) {
        const src = res.scene.getObjectByName(name); if (!src) continue
        src.position.set(0, 0, 0); into.add(src)
        src.traverse((o) => {
          if (!o.isMesh) return
          const m = o.material = o.material.clone(); o.frustumCulled = false; m.transparent = true; o.renderOrder = 31
          if (m.name === 'gold') { m.color.setRGB(0.8, 0.42, 0.11); m.metalness = 0.62; m.roughness = 0.34; m.envMapIntensity = 0.9; m.emissive.setHex(0xffa53a) }
          metal.push({ m, gold: m.name === 'gold' })
        })
      }
    }).finally(done)

    const labelGeo = new THREE.PlaneGeometry(1, 1)
    function label() {
      const m = new THREE.Mesh(labelGeo, new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, depthTest: false, toneMapped: false })); m.renderOrder = 40; m.userData.key = ''
      return m
    }
    /** 內容變了才重畫 */
    function write(m, text, em, colors) {
      const key = text + colors[0]
      if (m.userData.key !== key) {
        const old = m.material.map, n = Math.max(2, text.length), t = new THREE.CanvasTexture(textCanvas(Math.round(n * 84 + 36), 120, text, 80, colors)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso
        m.userData.key = key; m.userData.ratio = (n * 84 + 36) / 120; m.material.map = t; m.material.needsUpdate = !old; if (old) old.dispose()
      }
      m.scale.set(em * 1.5 * m.userData.ratio, em * 1.5, 1)
    }
    const catNodes = CATS.map((c) => { const t = label(); dial.add(t); return { c, t, x: 0, y: 0, a: 0, w: 0 } })
    // 招式節點：依 id 建一次，之後只改位置與內容
    const nodes = new Map()
    function addNode(id, glb, tilt, turn) {
      const n = { id, g: new THREE.Group(), icon: new THREE.Group(), name: label(), sub: label(), mats: [], o: 0, a: 0 }
      n.g.add(n.icon, n.name, n.sub); dial.add(n.g); nodes.set(id, n)
      waiting += 1
      loadGlb(glb).then((res) => {
        if (!res || !res.scene) return
        const r = normalizeGlb(res.scene, 1); r.position.y = -0.5
        const face = new THREE.Group(), lean = new THREE.Group(); if (turn) face.rotation.y = Math.PI / 2; face.add(r); lean.rotation.z = tilt; lean.add(face); n.icon.add(lean)
        r.traverse((o) => {
          if (!o.isMesh) return
          o.castShadow = o.receiveShadow = false; o.frustumCulled = false; o.renderOrder = 36
          const m = o.material = o.material.clone(); m.transparent = true; m.emissive = m.emissive || new THREE.Color(); m.emissiveMap = m.map || null
          n.mats.push({ m, base: m.color.clone() })
        })
      }).finally(done)
    }
    // 刀劍與鎚的模型以側刃朝前，轉 90 度亮出寬面再斜放
    addNode('stay', 'card_steady.glb', -0.68, true); addNode('left', 'card_steady.glb', 0.95, true); addNode('right', 'card_steady.glb', -0.95, true)
    addNode('power', 'card_power.glb', -0.68, true); addNode('smash', 'card_smash.glb', -0.6, true)
    addNode('guard', 'card_guard.glb', 0.05, false); addNode('rally', 'card_rally.glb', -0.24, false)
    addNode('topple', 'pillar_basalt.glb', 0.3, false); addNode('rescue', 'card_guard.glb', -0.2, false)

    const gems = [], gemGeo = new THREE.OctahedronGeometry(1, 0)
    for (let i = 0; i < 4; i++) {
      const m = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.2, metalness: 0.3, transparent: true }), g = new THREE.Mesh(gemGeo, m); g.renderOrder = 38; m.depthTest = true; dial.add(g); gems.push({ g, m, lit: 0 })
    }

    function warm() {
      const undo = []
      root.traverse((o) => { undo.push([o, o.visible]); o.visible = true })
      env.prewarm()
      for (const [o, v] of undo) o.visible = v
      ready = true
    }

    let W = 1000, H = 600, M = metrics(W, H), ready = false, catF = 0, idxF = 0, catId = '', wide = 0, hover = null, spots = [], center = { x: 0, y: 0 }, edge = { x: 0, y: 0, dir: 1 }, dir = 1
    const v = new THREE.Vector3(), q = new THREE.Quaternion(), anchor = new THREE.Vector3()
    const toScreen = (x, y) => { v.set(x, y, 0); dial.localToWorld(v); v.project(camera); return { x: (v.x + 1) / 2 * W, y: (1 - v.y) / 2 * H } }
    return {
      flow, open: false, events: { deal: 0, cast: 0, drop: 0 },
      get metrics() { return M }, get spots() { return spots }, get center() { return center }, get edge() { return edge },
      resize(w, h) { W = w; H = h; M = metrics(w, h) },
      over(x, y) { return this.open && Math.hypot(x - center.x, y - center.y) < M.gem + 14 },
      /** 舞台座標 → { id } 招式或 { cat } 類別；空白處回傳 null */
      hit(x, y) {
        if (!this.open) return null
        let best = null, low = 1
        for (const s of spots) { const d = Math.max(Math.abs(x - s.x) / s.hw, Math.abs(y - s.y) / s.hh); if (d < low) { low = d; best = s } }
        return best
      },
      hoverAt(x, y) { const s = this.hit(x, y); hover = s ? s.id || s.cat : null; return s },
      leave() { hover = null },
      /**
       * 每幀更新，要在相機定位之後。f：show、cast、items[{id, cat, name, sub, danger, ok}]、sel、focus、slots、dir、at（英雄胸口，世界座標）、reduced
       */
      update(now, dt, f) {
        const ev = flow.step(f.show && ready, now, !!f.cast); if (ev) this.events[ev]++
        if (ev === 'deal') { dir = f.dir; anchor.copy(f.at); wide = 0; if (sfx) sfx.deal(5, 60) }
        this.open = f.show && ready
        const p = flow.pose(now), open = f.reduced ? (this.open ? 1 : 0) : p.open
        root.visible = p.visible && (open > 0) && !(f.reduced && !this.open); if (!root.visible) { spots = []; return }
        uTime.value = now / 1000
        const t = now / 1000, k = 1 - Math.exp(-dt * 13)
        if (this.open) { dir = f.dir; anchor.lerp(f.at, 1 - Math.exp(-dt * 10)) }

        // 圓心鎖在英雄身上、面向鏡頭再斜一個角度：靠霸王那側朝外，另一側繞到英雄背後
        v.copy(anchor).sub(camera.position); q.copy(camera.quaternion)
        const depth = Math.max(0.5, -v.applyQuaternion(q.invert()).z), px = 2 * depth * Math.tan(camera.fov * Math.PI / 360) / H
        root.position.copy(anchor); root.quaternion.copy(camera.quaternion)
        const e = 1 - Math.pow(1 - open, 3), c2 = p.cast * p.cast
        dial.rotation.set(-0.1, -dir * lerp(1.25, 0.42, e), (1 - e) * dir * 0.9 + c2 * dir * 1.6)
        dial.scale.setScalar(px * lerp(0.35, 1, e) * lerp(1, 0.3, c2))

        const tg = target(f.items, f.sel), cur = tg.cats[tg.cat] || CATS[0]
        if (cur.id !== catId) { catId = cur.id; idxF = tg.idx; wide = Math.min(wide, 0.15) }
        const jump = f.reduced || ev === 'deal'
        catF = jump ? tg.cat : catF + (tg.cat - catF) * k; idxF = jump ? tg.idx : idxF + (tg.idx - idxF) * k
        wide += (1 - wide) * (1 - Math.exp(-dt * 9)); if (f.reduced) wide = 1
        acc.lerp(accT.set(cur.color), k)
        const u = glassU, fade = 1 - c2
        u.uDir.value = dir; u.uR.value.set(M.r[0], M.r[1], lerp(M.r[1], M.r[2], wide), lerp(M.r[1] + 4, M.r[3], wide)); u.uStep.value.set(M.step1, M.step2)
        u.uRoll.value.set(catF, idxF); u.uSpan.value.set(tg.cats.length, 3); u.uOpen.value = e; u.uFade.value = fade; u.uFlash.value = p.cast * 0.9 + Math.max(0, 1 - Math.abs(open - 0.75) / 0.25) * 0.25; u.uPix.value = 1

        const mid = (M.r[1] + M.r[2]) / 2
        gears.scale.setScalar(mid); gears.rotation.z = dir * (catF * M.step1 + idxF * 0.35) + t * 0.02
        arc.scale.setScalar((M.r[3] + 6) / 1.53 * lerp(0.7, 1, wide)); arc.rotation.z = dir > 0 ? 0 : Math.PI
        for (const m of metal) { m.m.opacity = fade; if (m.gold) m.m.emissiveIntensity = 0.12 + p.cast; else { m.m.color.copy(acc).multiplyScalar(0.5); m.m.emissive.copy(acc); m.m.emissiveIntensity = 0.7 + 0.25 * Math.sin(t * 4) + p.cast } }

        const out = []
        catNodes.forEach((n) => {
          const i = tg.cats.indexOf(n.c); n.t.visible = i >= 0; if (i < 0) return
          const s = spot(M, 1, i - catF, 1, dir), near = Math.max(0, 1 - Math.abs(i - catF)), hov = hover === n.c.id
          write(n.t, n.c.name, M.f1 * (1 + near * 0.14 + (hov ? 0.08 : 0)), near > 0.5 ? ['#ffffff', '#fff0c4'] : ['#dfe8f7', '#b4c2da'])
          n.t.position.set(s.x, s.y, 4); n.t.material.opacity = fade * smooth(0.25, 0.7, open - Math.abs(i - catF) * 0.08) * (near > 0.5 || hov ? 1 : 0.85)
          const c = toScreen(s.x, s.y); out.push({ cat: n.c.id, x: c.x, y: c.y, hw: Math.max(22, (M.r[1] - M.r[0]) / 2 + 2), hh: Math.max(22, M.step1 * (M.r[0] + M.r[1]) / 4) })
        })
        const mine = f.items.filter((x) => x.cat === cur.id)
        for (const n of nodes.values()) {
          const i = mine.findIndex((x) => x.id === n.id); n.g.visible = i >= 0; if (i < 0) { n.o = 0; continue }
          const it = mine[i], s = spot(M, 2, i - idxF, wide, dir), near = Math.max(0, 1 - Math.abs(i - idxF)), hov = hover === n.id
          const pop = smooth(0.35 + Math.abs(i - tg.idx) * 0.12, 0.85, f.reduced ? 1 : Math.min(open, 0.35 + wide * 0.65))
          n.g.position.set(s.x, s.y, 8 + near * 10); n.g.scale.setScalar(pop * (1 + near * 0.12 + (hov ? 0.07 : 0)))
          const lay = layout(M, near), seen = fade * pop * (M.compact ? 1 - smooth(1.2, 1.7, Math.abs(i - idxF)) : 1), op = seen * (it.ok ? 1 : 0.5) * lay.icon
          n.icon.visible = lay.icon > 0.02
          n.icon.scale.setScalar(M.icon * Math.max(0.02, lay.icon) * (n.id === 'guard' || n.id === 'rescue' ? 0.72 : n.id === 'topple' ? 0.8 : n.id === 'rally' ? 0.86 : 1)); n.icon.position.set(0, M.f2 * 0.55, 0)
          n.icon.rotation.y = Math.sin(t * 1.3 + i) * 0.22 + near * Math.sin(t * 2) * 0.1
          for (const m of n.mats) { m.m.opacity = op; m.m.color.copy(m.base).multiplyScalar(it.ok ? 1 : 0.45); m.m.emissive.setScalar(1); m.m.emissiveIntensity = it.ok ? 0.3 + near * 0.2 + p.cast : 0.05 }
          write(n.name, it.name, M.f2, it.ok ? ['#ffffff', near > 0.5 ? '#ffe2a0' : '#d5e0f2'] : ['#9aa3b5', '#7b8496']); n.name.position.set(0, lay.name, 6); n.name.material.opacity = seen
          n.sub.visible = !!it.sub; if (it.sub) { write(n.sub, it.sub, M.sub, it.danger ? ['#ffb09a', '#ff6a4a'] : ['#cfe6ff', '#9fc4ee']); n.sub.position.set(0, lay.sub, 6); n.sub.material.opacity = seen * lay.subA }
          if (seen < 0.3) continue
          const c = toScreen(s.x, s.y); out.push({ id: n.id, x: c.x, y: c.y, hw: Math.max(22, (M.r[3] - M.r[2]) / 2), hh: Math.max(22, M.step2 * (M.r[2] + M.r[3]) / 4) })
        }
        gems.forEach((g, i) => {
          g.g.visible = i < f.slots; if (!g.g.visible) return
          const a = (i - (f.slots - 1) / 2) * -0.105, lit = i >= f.slots - f.focus
          g.lit += ((lit ? 1 : 0) - g.lit) * k
          g.g.position.set(Math.cos(a) * M.gem * dir, Math.sin(a) * M.gem, 6); g.g.scale.setScalar(M.gemR * (1 + g.lit * 0.35) * smooth(0.7, 1, open)); g.g.rotation.y = t * (1.2 + g.lit * 3) + i
          g.m.color.copy(acc).lerp(accT.setHex(0xffb300), g.lit); g.m.emissive.copy(g.m.color); g.m.emissiveIntensity = 0.35 + g.lit * 1.1; g.m.opacity = fade
        })
        spots = this.open ? out : []; center = toScreen(0, 0)
        const ed = toScreen(dir * (M.gem + 16), 0); edge = { x: ed.x, y: ed.y, dir }
      },
    }
  }
  return { CATS, metrics, target, spot, layout, roll, createFlow, create, OPEN_MS, CAST_MS }
})();
`
