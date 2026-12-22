// Boss 對決的手牌：版面、點選判定、雕花牌框、石龕牌窗、發牌與出牌演出
// 由 h5-boss-client.ts 串在 BOSS_CINE_JS 之後（BossHand）。
// 牌框與石龕由 scripts/make_boss_card_frame.py 產生；武器沿用 assets/boss/card_*.glb。燈光固定，發亮一律走材質。
// 字串內不可出現反引號或「錢號＋左大括號」。

export const BOSS_HAND_JS = String.raw`var BossHand = (() => {
  'use strict'
  const { clamp, lerp, smooth } = BossCine
  const CARD_W = 1.2, CARD_TOP = 0.9, CARD_BOT = 0.87 // 牌面局部單位：寬、中心到上緣、中心到下緣
  const SEL = 1.27, DEAL_MS = 380, DEAL_GAP = 70, CAST_MS = 260, DROP_MS = 420
  const NAME_EM = 0.22, INFO_EM = 0.2 // 牌名與數值的字高（局部單位）

  /** 版面（CSS px，原點在舞台左上）。寬螢幕的牌半沉在下緣；窄螢幕要讓出底部操作列 */
  function layout(w, h, n, sel) {
    const compact = w < 940, mid = (n - 1) / 2
    const cw = Math.min(compact ? (w - 14) / (n + 0.12) : 112, h * 0.17, 112), s = cw / CARD_W
    const gap = compact ? Math.min(cw * 1.1, (w - 14 - cw) / (n - 1)) : cw * 1.06
    const floor = compact ? h - 52 : h - 6
    const sink = compact ? 0 : 0.36
    const slots = []
    for (let i = 0; i < n; i++) {
      const o = i - mid, away = sel < 0 || i === sel ? 0 : Math.sign(i - sel) * cw * (compact ? 0.04 : 0.17)
      const lift = i === sel
      const big = s * SEL
      let x = w / 2 + o * gap + away
      if (lift) x = clamp(x, cw * SEL * 0.5 + 9, w - cw * SEL * 0.5 - 9)
      slots.push({ x, y: lift ? floor - (CARD_BOT - (compact ? 0 : 0.27)) * big : floor - (CARD_BOT - sink) * s + o * o * cw * (compact ? 0.012 : 0.03), s: lift ? big : s, rot: lift ? 0 : -o * (compact ? 0.02 : 0.05) })
    }
    return { slots, sel, cw, gap, compact, w, h }
  }
  /** 點選：選中的牌優先，其餘用固定直欄判定，牌抬起時游標停在下緣也不會閃爍 */
  function pick(L, x, y) {
    if (L.sel >= 0) {
      const c = L.slots[L.sel]
      if (Math.abs(x - c.x) <= CARD_W * 0.5 * c.s && y >= c.y - CARD_TOP * c.s) return L.sel
    }
    let best = -1, bd = L.gap * 0.56
    L.slots.forEach((c, i) => {
      if (i === L.sel) return
      const d = Math.abs(x - c.x)
      if (d < bd && y >= c.y - CARD_TOP * c.s - 6 && y <= c.y + CARD_BOT * c.s + 6) { bd = d; best = i }
    })
    return best
  }
  const outBack = (k) => 1 + 2.1 * Math.pow(k - 1, 3) + 1.1 * Math.pow(k - 1, 2)

  /** 手牌出入場狀態機：只在「收起 → 亮出」的邊緣發牌；第一次與瞬間同步直接就位 */
  function createFlow() {
    let shown = null, dealAt = -1e9, hideAt = -1e9, castIdx = -1
    return {
      step(show, now, cast) {
        let ev = null
        if (shown === null) { shown = show; if (!show) hideAt = -1e9; return null }
        if (show && !shown) { dealAt = now; castIdx = -1; ev = 'deal' }
        if (!show && shown) { hideAt = now; castIdx = cast; ev = cast >= 0 ? 'cast' : 'drop' }
        shown = show
        return ev
      },
      skip() { shown = null; dealAt = -1e9; castIdx = -1 },
      /** 第 i 張：deal 0..1（1＝就位）、cast 0..1（出牌進度）、drop 0..1（落下進度） */
      pose(i, now) {
        if (shown) return { deal: clamp((now - dealAt - i * DEAL_GAP) / DEAL_MS, 0, 1), cast: 0, drop: 0 }
        const t = now - hideAt
        return i === castIdx ? { deal: 1, cast: clamp(t / CAST_MS, 0, 1), drop: 0 } : { deal: 1, cast: 0, drop: clamp(t / DROP_MS, 0, 1) }
      },
    }
  }

  // ── 牌面文字（只有字，圖案全在 3D）──
  const FONT = '"Songti TC","STSongti-TC-Black","Noto Serif TC","Noto Serif CJK TC","PMingLiU",serif'
  function textCanvas(w, h, lines) {
    const c = document.createElement('canvas'); c.width = w; c.height = h
    const g = c.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'
    for (const l of lines) {
      g.font = '900 ' + l.size + 'px ' + (l.font || FONT)
      const fit = Math.min(1, w * (l.max || 0.97) / g.measureText(l.text).width)
      g.save(); g.translate(w / 2, l.y); g.scale(fit, 1)
      g.strokeStyle = l.stroke || 'rgba(12,6,8,.92)'; g.lineWidth = l.size * 0.16; g.strokeText(l.text, 0, 0)
      const gr = g.createLinearGradient(0, -l.size / 2, 0, l.size / 2)
      l.colors.forEach((k, i) => gr.addColorStop(i / (l.colors.length - 1), k))
      g.fillStyle = gr; g.fillText(l.text, 0, 0); g.restore()
    }
    return c
  }

  function create(THREE, env) {
    const { cards, group, fov, camZ, loadGlb, normalizeGlb, maxAniso, sfx } = env
    const flow = createFlow(), items = [], uTime = { value: 0 }
    const alcove = { value: null }
    const loader = new THREE.TextureLoader()
    const blank = new THREE.DataTexture(new Uint8Array([70, 128, 0, 255]), 1, 1); blank.needsUpdate = true
    alcove.value = blank
    loader.load('/api/arcade/assets/boss/card_alcove.png', (t) => { t.anisotropy = maxAniso; alcove.value = t; loaded() }, undefined, () => loaded())
    const tex = (c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso; return t }
    const NOISE = [
      'float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}',
      'float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}',
      'float fbm(vec2 p){return vn(p)*.55+vn(p*2.1+7.)*.3+vn(p*4.3+3.)*.15;}',
    ].join('\n')
    const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}'
    // 牌窗：石龕算圖依深度做視差，深處透出牌色的光與流霧，火星上飄
    const windowMat = (col) => new THREE.ShaderMaterial({
      uniforms: { tMap: alcove, uTime, uAccent: { value: new THREE.Color(col) }, uTilt: { value: new THREE.Vector2() }, uFocus: { value: 0 }, uDim: { value: 1 }, uFlash: { value: 0 }, uText: { value: 0 } },
      vertexShader: VS,
      fragmentShader: NOISE + [
        'uniform sampler2D tMap;uniform float uTime,uFocus,uDim,uFlash,uText;uniform vec3 uAccent;uniform vec2 uTilt;varying vec2 vUv;',
        'void main(){',
        '  vec2 q=(vUv-.5)*.9+.5;vec2 uv=q;',
        '  for(int i=0;i<3;i++){float d=texture2D(tMap,uv).g;uv=q+uTilt*(.62-d)*.11;}',
        '  vec3 m=texture2D(tMap,uv).rgb;float l=pow(m.r,1.7),deep=1.-m.g;',
        '  vec3 shade=mix(vec3(.05,.04,.1),uAccent,.34);',
        '  vec3 col=mix(shade*l*1.5,uAccent*l*1.9+vec3(1.,.9,.72)*l*l*.75,smoothstep(.1,.75,l));',
        '  float mist=fbm(vec2(uv.x*3.2,uv.y*2.2-uTime*.16)+uTilt*.4);',
        '  col+=uAccent*smoothstep(.42,.85,mist)*(.1+deep*.5)*(.55+uFocus*.7);',
        '  col+=uAccent*exp(-dot((uv-vec2(.5,.52))*vec2(3.4,2.6),(uv-vec2(.5,.52))*vec2(3.4,2.6)))*(.22+uFocus*.5+.06*sin(uTime*2.4));',
        '  for(int k=0;k<2;k++){float fk=float(k);vec2 g=vec2(vUv.x*(7.+fk*4.)+sin(uTime*.7+vUv.y*5.+fk)*.35,vUv.y*(9.+fk*5.)-uTime*(1.1+fk*.7));vec2 id=floor(g);float r=h21(id+fk*17.);vec2 f=fract(g)-vec2(.5+(r-.5)*.6,.5);col+=mix(uAccent,vec3(1.,.86,.55),.6)*smoothstep(.13,0.,length(f))*step(.86,r)*(.5+uFocus);}',
        '  vec2 e=min(vUv,1.-vUv);col*=mix(.3,1.,smoothstep(0.,.13,min(e.x,e.y)));',
        '  col*=mix(1.,.34,smoothstep(.36,.1,vUv.y)*uFocus*uText);',
        '  col=mix(vec3(dot(col,vec3(.3,.5,.2)))*.5,col,uDim)*mix(.55,1.,uDim)+uFlash*(uAccent+.5);',
        '  gl_FragColor=vec4(pow(max(col,0.),vec3(1./2.2)),1.);',
        '}',
      ].join('\n'),
    })
    // 選中時牌後的火光：沿牌緣往上舔的焰氣
    const auraMat = (col) => new THREE.ShaderMaterial({
      uniforms: { uTime, uAccent: { value: new THREE.Color(col) }, uOn: { value: 0 } },
      vertexShader: VS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      fragmentShader: NOISE + [
        'uniform float uTime,uOn;uniform vec3 uAccent;varying vec2 vUv;',
        'void main(){',
        '  vec2 p=(vUv-.5)*vec2(2.4,3.);float n=fbm(vec2(p.x*2.6,p.y*1.7-uTime*1.3));',
        '  vec2 q=abs(p)-vec2(.56,.8);float d=length(max(q,0.))+min(max(q.x,q.y),0.);',
        '  float up=smoothstep(-1.,1.1,p.y);d-=(n-.42)*(.12+up*.3);',
        '  float a=exp(-max(d,0.)*9.)*.85+exp(-max(d,0.)*30.)*.7;',
        '  vec2 e=min(vUv,1.-vUv);a*=smoothstep(0.,.1,min(e.x,e.y));',
        '  gl_FragColor=vec4(pow(mix(uAccent,vec3(1.,.82,.45),.45*exp(-max(d,0.)*14.)),vec3(1./2.2))*a*uOn,1.);',
        '}',
      ].join('\n'),
    })
    const infoCanvas = (card, acc) => textCanvas(800, 352, [
      { text: '命中 ' + acc + '%' + (acc < Math.round(card.accuracy * 100) ? ' ▼' : ''), size: 800 * INFO_EM, y: 88, max: 0.86, colors: ['#fff6da', '#ffd98a'] },
      { text: card.short, size: 800 * INFO_EM, y: 256, max: 0.86, colors: ['#ffffff', '#e8ecf8'] },
    ])
    const winGeo = new THREE.PlaneGeometry(1.09, 1.55), auraGeo = new THREE.PlaneGeometry(2.4, 3)
    const nameGeo = new THREE.PlaneGeometry(1.0, 0.27), infoGeo = new THREE.PlaneGeometry(1.0, 0.44), costGeo = new THREE.PlaneGeometry(0.24, 0.24)
    const gemGeo = new THREE.OctahedronGeometry(0.075, 0)
    const label = (g, c, x, y, z) => {
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex(c), transparent: true, depthWrite: false, toneMapped: false }))
      m.position.set(x, y, z); return m
    }

    cards.forEach((card, idx) => {
      const g = new THREE.Group(), it = { g, card, idx, mats: [], gems: [], x: 0, y: 0, s: 0, rot: 0, tx: 0, ty: 0, on: 0, live: false }
      it.win = new THREE.Mesh(winGeo, windowMat(card.color)); it.win.position.z = -0.06; g.add(it.win)
      it.aura = new THREE.Mesh(auraGeo, auraMat(card.color)); it.aura.position.z = -0.11; g.add(it.aura)
      const px = 800
      it.name = label(nameGeo, textCanvas(px, px * 0.27, [{ text: card.name, size: px * NAME_EM, y: px * 0.14, colors: ['#fffaf0', '#ffe9b8', '#e8b45e'] }]), 0, 0.565, 0.125); g.add(it.name)
      it.acc = Math.round(card.accuracy * 100)
      it.info = label(infoGeo, infoCanvas(card, it.acc), 0, -0.52, 0.2); it.info.material.depthTest = false; it.info.renderOrder = 5; g.add(it.info)
      if (card.cost > 0) { it.cost = label(costGeo, textCanvas(256, 256, [{ text: String(card.cost), size: 235, y: 138, colors: ['#fffdf2', '#ffe7a6'], stroke: 'rgba(70,24,0,.95)' }]), -0.5, 0.8, 0.2); g.add(it.cost) }
      // 武器：刀劍與鎚的模型以側刃朝前，轉 90 度亮出寬面再斜放
      const slot = new THREE.Group(), tilt = new THREE.Group(), face = new THREE.Group()
      const blade = card.id === 'steady' || card.id === 'power' || card.id === 'smash', H = card.id === 'guard' ? 0.86 : card.id === 'rally' ? 1.06 : 1.3
      tilt.rotation.z = blade ? -0.68 : card.id === 'rally' ? -0.24 : 0.07; if (blade) face.rotation.y = Math.PI / 2
      slot.add(tilt); tilt.add(face); g.add(slot); it.slot = slot
      loadGlb(card.glb).then((res) => { if (!res || !res.scene) return; const r = normalizeGlb(res.scene, H); r.position.y = -H / 2; r.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = false }); face.add(r) }).finally(() => loaded())
      const n = card.slots, gx = 0.2
      for (let k = 0; k < n; k++) {
        const mat = new THREE.MeshStandardMaterial({ color: card.color, emissive: card.color, emissiveIntensity: 0.4, flatShading: true, roughness: 0.18, metalness: 0.3 })
        const m = new THREE.Mesh(gemGeo, mat); m.position.set((k - (n - 1) / 2) * gx, -0.6, 0.2); g.add(m); it.gems.push({ m, mat })
      }
      g.visible = false; group.add(g); items.push(it)
    })

    loadGlb('card_frame.glb').then((res) => {
      for (const it of items) {
        if (!res || !res.scene) { // 牌框載入失敗：至少有一圈邊
          const m = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.66), new THREE.MeshStandardMaterial({ color: it.card.color, roughness: 0.4, metalness: 0.4 }))
          m.position.z = -0.08; it.g.add(m); continue
        }
        const f = res.scene.clone(true)
        f.traverse((o) => {
          if (o.name === 'badge' && !it.card.cost) o.visible = false
          if (!o.isMesh) return
          o.material = o.material.clone()
          const kind = o.material.name, m = o.material
          if (kind === 'enamel') { m.color.set(it.card.color).multiplyScalar(0.4); m.emissive.set(it.card.color); m.metalness = 0.15 }
          if (kind === 'amber') { m.color.setRGB(0.5, 0.13, 0.01); m.emissive.set(0xff6a00) }
          m.envMapIntensity = kind === 'gold' ? 0.62 : 0.4
          if (kind === 'gold') { m.color.setRGB(0.62, 0.3, 0.075); m.metalness = 0.72; m.roughness = 0.36 }
          it.mats.push({ m, kind, base: m.color.clone() })
        })
        it.g.add(f)
      }
    }).finally(() => loaded())

    // 載入期先把每張牌完整畫一次到小畫布外的目標：貼圖、頂點與著色器都在這時上傳，開戰亮牌不卡頓
    let waiting = cards.length + 2
    function loaded() {
      if (--waiting > 0) return
      const undo = []
      group.traverse((o) => { undo.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false })
      for (const it of items) it.g.scale.setScalar(Math.max(it.g.scale.x, 0.01))
      env.prewarm()
      for (const [o, v, c] of undo) { o.visible = v; o.frustumCulled = c }
    }

    let L = layout(1000, 600, cards.length, 0), hover = -1, unit = 0.01
    return {
      flow, items,
      resize(w, h) { L = layout(w, h, cards.length, L.sel); unit = 2 * camZ * Math.tan(fov * Math.PI / 360) / h },
      /** 舞台座標（px）→ 牌 id；收起時一律沒有 */
      hit(x, y, touch) { const i = this.open ? pick(L, x, y) : -1; hover = touch ? -1 : i; return i < 0 ? null : cards[i].id },
      leave() { hover = -1 },
      get layout() { return L },
      open: false,
      events: { deal: 0, cast: 0, drop: 0 }, // 除錯計數
      /** f：reduced、show、selected、focus、castId、affordable(card)、accuracy(card)、ptrX/ptrY */
      update(now, dt, f) {
        const reduced = !!f.reduced
        uTime.value = now / 1000
        const t = now / 1000, sel = cards.findIndex((c) => c.id === f.selected)
        if (sel !== L.sel) L = layout(L.w, L.h, cards.length, sel)
        this.open = f.show; if (!f.show) hover = -1
        const ev = flow.step(f.show, now, f.castId ? cards.findIndex((c) => c.id === f.castId) : -1)
        if (ev) this.events[ev]++
        if (ev === 'deal' && sfx) sfx.deal(cards.length, DEAL_GAP)
        const k = 1 - Math.exp(-dt * 15)
        for (const it of items) {
          const c = L.slots[it.idx], isSel = it.idx === sel && f.show, isHov = it.idx === hover, p = flow.pose(it.idx, now)
          const ty = c.y - (isHov && !isSel ? L.cw * 0.16 : 0)
          if (!it.live || (p.deal === 0 && !reduced)) { it.x = c.x; it.y = ty; it.s = c.s; it.rot = c.rot; it.live = true }
          if (f.show) { it.x += (c.x - it.x) * k; it.y += (ty - it.y) * k; it.s += (c.s - it.s) * k; it.rot += (c.rot - it.rot) * k }
          let x = it.x, y = it.y, s = it.s, rz = it.rot, ry = -(it.x - L.w / 2) / L.w * 0.3, rx = -0.06, flash = 0
          if (p.deal < 1 && !reduced) { // 從右下牌堆翻飛入手
            const e = outBack(p.deal), q = 1 - smooth(0, 0.85, p.deal)
            x = lerp(L.w * 0.98, x, e); y = lerp(L.h + L.cw, y, smooth(0, 0.7, p.deal)) - Math.sin(p.deal * Math.PI) * L.cw * 0.5
            rz -= q * 1.5; ry += q * 1.45; flash = Math.max(0, 1 - Math.abs(p.deal - 0.82) / 0.18) * 0.35
          }
          if (p.cast > 0) { // 出牌：燃亮、縮成一道光撲向英雄；停在判定圈下方
            const e = p.cast * p.cast
            x = lerp(x, L.w / 2, e); y = lerp(y, L.h * 0.68, e); s *= lerp(1, 0.1, e); rz += e * 1.3; ry += e * 2.2; flash = p.cast * 1.6
          }
          if (p.drop > 0) y += p.drop * p.drop * L.h * 0.45
          const gone = p.cast >= 1 || p.drop >= 1 || (reduced && !f.show)
          it.g.visible = !gone; if (gone) continue
          it.on += ((isSel || p.cast > 0 ? 1 : isHov ? 0.55 : 0) - it.on) * k
          const on = it.on, z = isSel || p.cast > 0 ? 0.35 : isHov ? 0.16 : 0.02 * it.idx, persp = (camZ - z) / camZ
          // 游標傾斜：牌像拿在手上，石龕景深隨之移動
          const mx = isHov ? clamp((f.px - c.x) / (CARD_W * c.s) * 2, -1, 1) : Math.sin(t * 0.8 + it.idx) * 0.3, my = isHov ? clamp((c.y - f.py) / (CARD_W * c.s) * 1.5, -1, 1) : Math.cos(t * 0.65 + it.idx * 1.7) * 0.3
          it.tx += (mx - it.tx) * k; it.ty += (my - it.ty) * k
          it.g.position.set((x - L.w / 2) * unit * persp, (L.h / 2 - y) * unit * persp, z)
          it.g.scale.setScalar(s * unit * persp)
          it.g.rotation.set(rx - it.ty * 0.16, ry + it.tx * 0.2, rz)
          const ok = f.affordable(it.card), dim = ok ? 1 : 0, wu = it.win.material.uniforms
          wu.uTilt.value.set(it.tx, it.ty); wu.uFocus.value = on; wu.uDim.value += (dim - wu.uDim.value) * k; wu.uFlash.value = flash; wu.uText.value = L.compact ? 1 : 0
          it.aura.material.uniforms.uOn.value = ok ? smooth(0.5, 1, on) * (0.85 + 0.15 * Math.sin(t * 5)) + flash : 0
          it.aura.visible = it.aura.material.uniforms.uOn.value > 0.01
          const lum = lerp(0.38, 1, wu.uDim.value)
          for (const m of it.mats) {
            m.m.color.copy(m.base).multiplyScalar(lum)
            if (m.kind === 'enamel') m.m.emissiveIntensity = lum * (0.12 + on * (0.6 + 0.25 * Math.sin(t * 5))) + flash
            else if (m.kind === 'amber') m.m.emissiveIntensity = ok ? 0.12 + on * 0.25 : 0.02
            else if (m.kind === 'gold') { m.m.emissive.setHex(0xffb347); m.m.emissiveIntensity = on * 0.1 + flash * 0.8 }
          }
          it.name.material.color.setScalar(lerp(0.5, 1, wu.uDim.value)); if (it.cost) it.cost.material.color.setScalar(ok ? 1 : 0.7)
          const acc = Math.round(f.accuracy(it.card) * 100)
          if (L.compact && acc !== it.acc) { it.acc = acc; const old = it.info.material.map; it.info.material.map = tex(infoCanvas(it.card, acc)); old.dispose() }
          it.info.material.opacity = smooth(0.35, 0.9, on); it.info.visible = L.compact && on > 0.35 // 寬螢幕的數值寫在左側說明板
          it.slot.position.set(it.tx * 0.03, -0.17 + on * 0.07 + Math.sin(t * 2.1 + it.idx) * 0.018, 0.17 + on * 0.06)
          it.slot.rotation.y = Math.sin(t * 1.1 + it.idx) * 0.16 + it.tx * 0.19
          it.slot.scale.setScalar(1 + on * 0.06)
          const rnd = it.card.slots - (isSel ? f.focus : 0)
          it.gems.forEach((q, n) => {
            const lit = isSel && n >= rnd
            q.mat.color.set(lit ? 0xffb300 : it.card.color).multiplyScalar(lum); q.mat.emissive.set(lit ? 0xf59f00 : it.card.color); q.mat.emissiveIntensity = lit ? 1.5 : 0.25 * lum + on * 0.3
            q.m.scale.setScalar((lit ? 1.35 : 1) * lerp(1, 0.85, on)); q.m.rotation.y = t * (lit ? 4.5 : 1.2) + n
            q.m.position.y = L.compact ? lerp(-0.62, -0.2, on) : lerp(-0.27, -0.29, on); q.m.position.z = lerp(0.2, 0.26, on)
          })
        }
      },
    }
  }
  return { layout, pick, createFlow, create, SEL, NAME_EM, INFO_EM, CARD_W, CARD_TOP, DEAL_MS, DEAL_GAP, CAST_MS }
})();
`
