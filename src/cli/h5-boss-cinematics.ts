// Boss 對決電影化演出（《33 號遠征隊》式攻防運鏡）
// 兩段 String.raw 客戶端腳本，由 h5-boss-client.ts 串在本體前面：
//   BOSS_CINE_CORE_JS  純邏輯：雙時鐘、演出佇列、時間軸取樣（不碰 THREE，可在 node 單元測試）
//   BOSS_CINE_STAGE_JS Three.js 特效池、殘影、鏡位混合、暗角／黑邊疊層
// 原則：格擋／QTE 判定一律走真實時間；頓幀與慢動作只影響這裡的兩個演出時鐘。
// 字串內不可出現反引號或「錢號＋左大括號」。

export const BOSS_CINE_CORE_JS = String.raw`var BossCine = (() => {
  'use strict'
  const T = {
    QTE_TARGET: 760,        // 進攻 QTE 完美點 = 揮擊接觸點（與 client QTE_TARGET_MS 一致）
    REMOTE_WINDUP: 520,     // 隊友出招：收到結果後的衝刺時間
    POST: 1050,             // 命中後到退回陣位
    PERFECT_FREEZE: 80,
    PARRY_FREEZE: 75,
    COUNTER_FREEZE: 90,
    COUNTER_IMPACT: 1180,
    COUNTER_SLOW: 520,
    COUNTER_SCALE: 0.25,
    COUNTER_END: 2500,
    DEFENSE_CAP: 3000,      // 防守最多為演出延後多久（server 防守逾時 10s）
    WINDUP_LEAD: 560,
    STRIKE_CONTACT: 267,    // Strike clip 的接觸幀
    WAVE_LEAD: 310,         // 斬波在揮杖下劈時才離手
    GLEAM_LEAD: 250,        // 出刀閃光：真刀才有，假動作沒有
    RECOVER: 100,           // 前一刀接觸後至少停這麼久才抬手（快刀的接觸幀才看得到）
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)) }
  function lerp(a, b, k) { return a + (b - a) * k }
  function smooth(a, b, v) { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k) }

  // ── 防守判定：與 src/cloud/tugboss.ts 的 judgeDefense 同一份邏輯，改一邊要改兩邊 ──
  const J = { PARRY: 145, DODGE: 245, LATE: 165, EARLY_FAIL: 380, COOLDOWN: 260 }
  function judge(hits, inputs, bonus, until) {
    const results = hits.map(() => null), leads = hits.map(() => 0)
    const parryWin = J.PARRY + bonus, dodgeWin = J.DODGE + bonus, late = Math.max(J.LATE, parryWin)
    const expire = (at) => {
      for (let i = 0; i < hits.length; i++) if (results[i] === null && at - hits[i] > late) { results[i] = 'hit'; leads[i] = -late }
    }
    let lastAt = -Infinity
    for (const input of inputs) {
      if (input.at > until) break
      if (input.at - lastAt < J.COOLDOWN) continue
      lastAt = input.at
      expire(input.at)
      let best = -1, diff = Infinity
      for (let i = 0; i < hits.length; i++) {
        const d = Math.abs(input.at - hits[i])
        if (results[i] === null && d < diff) { diff = d; best = i }
      }
      if (best < 0) continue
      let result = null
      if (input.mode === 'parry' && diff <= parryWin) result = 'parry'
      else if (input.mode === 'dodge' && diff <= dodgeWin) result = 'dodge'
      else if (diff <= J.EARLY_FAIL) result = 'hit'
      if (result) { results[best] = result; leads[best] = hits[best] - input.at }
    }
    expire(until)
    return { results, leads }
  }

  // ── 站位 ──
  const LANE_X = [-2.4, 0, 2.4]
  /** 同一路多人時錯開 */
  function laneSpot(lane, idx, count) {
    if (count <= 1) return { x: LANE_X[lane], z: 1.6 }
    const row = Math.floor(idx / 2), inRow = Math.min(2, count - row * 2)
    return { x: LANE_X[lane] + (inRow === 2 ? (idx % 2 ? 0.52 : -0.52) : 0), z: 1.5 + row * 0.95 }
  }
  /** 石柱在站位旁邊，不擋衝刺路線 */
  function pillarX(lane) { return LANE_X[lane] + [-0.8, 0.98, 0.8][lane] }
  function laneOf(x) { return x < -1.2 ? 0 : x > 1.2 ? 2 : 1 }

  // ── 雙時鐘：dir（只被頓幀暫停，推進時間軸）、vis（再乘慢動作，推進粒子／骨架／搖擺）──
  function createClock() {
    let freeze = 0, slowLeft = 0, slowScale = 1
    const c = {
      dir: 0, vis: 0, dDir: 0, dVis: 0,
      step(realMs) {
        let ms = Math.max(0, realMs)
        const eaten = Math.min(freeze, ms)
        freeze -= eaten; ms -= eaten
        c.dDir = ms
        const slowed = Math.min(slowLeft, ms)
        slowLeft -= slowed
        c.dVis = slowed * slowScale + (ms - slowed)
        c.dir += c.dDir; c.vis += c.dVis
      },
      freeze(ms) { freeze = Math.max(freeze, ms) },
      slow(scale, ms) { slowScale = scale; slowLeft = ms },
      frozen() { return freeze > 0 },
      clear() { freeze = 0; slowLeft = 0; slowScale = 1 },
    }
    return c
  }

  function styleFor(hero, card) {
    if (card === 'topple') return 'shove'
    if (card === 'guard' || card === 'rally' || card === 'rescue') return 'support'
    return hero === 1 || hero === 2 ? 'ranged' : 'melee'
  }

  // ── 專屬動作表（秒）──  時間點要與 scripts/knight_moves.py、party_moves.py 的關鍵格一致
  // raise：蓄滿停住；contact：命中；end：收招完
  // 四人共用同一組時間點，動作內容各自不同；parryAt：格擋接觸點相對英雄的 [x, 高度]（A、B）
  // tip：遠程光束的起點骨頭與沿骨頭方向的距離（杖頭、弓握把）
  const movesOf = (extra) => Object.assign({
    steady: { clip: 'Slash', raise: 0.24, contact: 0.36, end: 1.1 },
    power: { clip: 'Cleave', raise: 0.3, contact: 0.43, end: 1.2 },
    smash: { clip: 'Crush', raise: 0.42, contact: 0.54, end: 1.25 },
    guard: { clip: 'Ward', raise: 0.3, contact: 0.48, end: 1.3 },
    rally: { clip: 'Roar', raise: 0.28, contact: 0.4, end: 1.35 },
    rescue: { clip: 'Roar', raise: 0.28, contact: 0.4, end: 1.35 },
    topple: { clip: 'Ram', raise: 0.24, contact: 0.36, end: 1.05 },
    counter: { clip: 'Counter', raise: 0.6, contact: 0.72, end: 2 },
    stance: { steady: 'ReadySteady', power: 'ReadyPower', smash: 'ReadySmash', guard: 'ReadyGuard', rally: 'ReadyRally', defend: 'ReadyDefend' },
    parry: ['ParryA', 'ParryB'], parryContact: 0.1, down: 'Down', downEnd: 0.7,
  }, extra)
  const MOVES = {
    0: movesOf({ parryAt: [[-0.55, 2.25], [0.55, 2.25]] }),
    1: movesOf({ parryAt: [[-0.25, 2.1], [0.15, 2.0]], tip: ['HandR', 0.5] }),
    2: movesOf({ parryAt: [[-0.45, 2.0], [0.2, 1.95]], tip: ['HandL', 0.16] }),
    3: movesOf({ parryAt: [[-0.4, 1.95], [0.08, 1.95]] }),
  }
  // 沒有專屬動作的模型（或舊快取）退回通用動作，不可停在 Idle
  const CLIP_FALLBACK = { Slash: 'Attack', Cleave: 'Attack', Crush: 'Attack', Ram: 'Attack', Counter: 'Attack', Ward: 'Cast', Roar: 'Cast', ParryA: 'Parry', ParryB: 'Parry', Down: 'Hit' }
  const STANCE_LEN = { ReadyDefend: 1.4 }
  function moveOf(kind, act) { return (MOVES[kind] && MOVES[kind][act]) || null }
  /** 座位（p.hero）與角色（p.kind）是兩回事：同一角色可以重複上場 */
  function kindOf(p) { return p.kind === undefined ? p.hero : p.kind }
  function stanceOf(hero, kind) { const m = moveOf(hero, 'stance'); return (m && m[kind]) || null }
  /** 蓄力 → 停住 → 命中前開始揮下，k 為 0..1 的出招進度 */
  function swingT(m, k) { return k < 0.84 ? lerp(0, m.raise, smooth(0.04, 0.66, k)) : lerp(m.raise, m.contact - 0.015, (k - 0.84) / 0.16) }

  // ── 演出佇列 ──
  // perf: { id, hero, own, cam, style, card, grade, t, impactT, act, abort }
  function createDirector(hooks) {
    const h = hooks || {}
    const clock = createClock()
    let perfs = [], counter = null, waiting = [], nextId = 1
    let gate = null
    const kindAt = (seat) => (h.kind ? h.kind(seat) : seat)
    const d = {
      enabled: false,
      clock,
      perfs() { return perfs },
      counter() { return counter },
      own() { return perfs.find((p) => p.own && !p.abort) || null },
      busy() { return !!counter || perfs.length > 0 || waiting.length > 0 },
      /** 還有「血量已扣、畫面還沒打到」的演出 */
      pendingImpact() {
        return !!(counter && !counter.hit) || waiting.length > 0 || perfs.some((p) => p.act && p.impactT === null)
      },
      /** from：換位前的陣位（沒換位可省略） */
      beginOwn(hero, card, from) {
        if (!d.enabled) return null
        // 自己出手優先：隊友的演出讓出鏡頭，殘留的頓幀不能卡住自己的 QTE
        for (const p of perfs) p.cam = false
        clock.clear()
        const kind = kindAt(hero), p = { id: nextId++, hero, kind, own: true, cam: true, style: styleFor(kind, card), card, from: from || null, grade: null, t: 0, impactT: null, act: null, abort: false }
        perfs.push(p)
        return p
      },
      /** 最後一擊已打到、餘韻也過了 → 可以開始倒下 */
      settled() {
        if (waiting.length) return false
        if (counter) return counter.hit && counter.t >= T.COUNTER_IMPACT + 450
        return perfs.every((p) => p.impactT !== null && p.t - p.impactT >= 420)
      },
      /** 進攻 QTE 期間以真實時間推進，確保光環與衝刺同步 */
      syncOwn(elapsedMs) { const p = d.own(); if (p && p.impactT === null) p.t = elapsedMs },
      impactOwn(grade) { const p = d.own(); if (p && p.impactT === null) impact(p, grade) },
      abortOwn() {
        const p = d.own()
        if (p && p.impactT === null) { p.abort = true; p.cam = false; p.impactT = p.t }
      },
      /** 伺服器確認的出招。自己的併入既有演出，隊友的另開一段 */
      action(act, hero, mine, from) {
        if (!d.enabled) { if (h.onImpact) h.onImpact(null, act); return }
        const roll = act.roll || {}
        if (mine) {
          const p = d.own()
          if (p && !p.act) {
            p.act = act
            if (p.impactT === null) impact(p, roll.qte || 'good')
            return
          }
        }
        if (counter) { waiting.push({ act, hero, mine, from }); return }
        const cam = !perfs.some((p) => p.cam), kind = kindAt(hero)
        perfs.push({ id: nextId++, hero, kind, own: false, cam, style: styleFor(kind, roll.card), card: roll.card, from: from || null, grade: null, t: 0, impactT: null, act, abort: false })
      },
      startCounter() {
        if (!d.enabled) { if (h.onCounterHit) h.onCounterHit(); return }
        d.finishPerfs()
        clock.clear()
        counter = { t: 0, hit: false }
        if (!(h.reduced && h.reduced())) clock.slow(T.COUNTER_SCALE, T.COUNTER_SLOW)
        if (h.onCounterStart) h.onCounterStart()
      },
      /** 推進一幀。realMs 為真實經過時間 */
      step(realMs) {
        clock.step(realMs)
        const dt = clock.dDir
        for (const p of perfs.slice()) {
          if (p.impactT === null) {
            if (p.own) continue
            p.t += dt
            if (p.t >= T.REMOTE_WINDUP) { p.t = T.REMOTE_WINDUP; impact(p, (p.act && p.act.roll && p.act.roll.qte) || 'good') }
          } else {
            p.t += dt
            if (p.t - p.impactT >= T.POST) perfs = perfs.filter((x) => x !== p)
          }
        }
        if (counter) {
          counter.t += dt
          if (!counter.hit && counter.t >= T.COUNTER_IMPACT) {
            counter.t = T.COUNTER_IMPACT; counter.hit = true
            clock.freeze(T.COUNTER_FREEZE)
            if (h.onCounterHit) h.onCounterHit()
          }
          if (counter.t >= T.COUNTER_END) {
            counter = null
            const q = waiting; waiting = []
            for (const w of q) d.action(w.act, w.hero, w.mine, w.from)
            if (h.onIdle) h.onIdle()
          }
        }
      },
      /** 快轉：補發所有還沒觸發的命中，直接收場 */
      finishPerfs() {
        const left = perfs; perfs = []
        for (const p of left) if (p.impactT === null && p.act && h.onImpact) h.onImpact(null, p.act)
      },
      fastForward() {
        d.finishPerfs()
        if (counter) { const c = counter; counter = null; if (!c.hit && h.onCounterHit) h.onCounterHit() }
        const q = waiting; waiting = []
        for (const w of q) if (h.onImpact) h.onImpact(null, w.act)
        clock.clear()
      },
      cancelAll() { perfs = []; counter = null; waiting = []; gate = null; clock.clear() },
      // ── 防守閘門：進攻演完才開始計時，最多延後 DEFENSE_CAP ──
      gateKey() { return gate ? gate.key : null },
      armGate(key, now) { if (!gate || gate.key !== key) gate = { key, at: now } },
      clearGate() { gate = null },
      pollGate(now) {
        if (!gate) return false
        const late = now - gate.at >= T.DEFENSE_CAP
        if (d.busy() && !late) return false
        if (d.busy()) d.fastForward()
        clock.clear()
        gate = null
        return true
      },
    }
    function impact(p, grade) {
      p.grade = grade; p.impactT = p.t
      if (grade === 'perfect' && p.cam) clock.freeze(T.PERFECT_FREEZE)
      if (h.onImpact) h.onImpact(p, p.act)
    }
    return d
  }

  // ── 時間軸取樣（stageRig 座標；英雄位移相對於自己的陣位）──
  const CONTACT_Z = -2.75
  const MOVE_LEAP = 0.75 // 專屬動作的騰空高度：太高收招會掉出鏡頭
  function heroContact(home, style, slot) {
    if (style === 'shove') return { x: lerp(home.x, pillarX(laneOf(home.x)), 0.5), y: 0, z: 1.2 }
    if (style === 'ranged') return { x: home.x * 0.92, y: 0, z: home.z - 0.55 }
    if (style === 'support') return { x: home.x * 0.8, y: 0, z: home.z - 1.0 }
    if (slot !== undefined) return { x: [-0.75, 0.75, -1.75, 1.75][slot], y: 1.35, z: CONTACT_Z - (slot < 2 ? 0 : -0.35) }
    return { x: home.x * 0.45, y: 1.55, z: CONTACT_Z }
  }
  function windupPos(home, c, k, melee) {
    if (!melee) { const e = smooth(0, 0.55, k); return { x: lerp(home.x, c.x, e), y: 0, z: lerp(home.z, c.z, e) } }
    const back = smooth(0, 0.18, k) * (1 - smooth(0.18, 0.4, k)) * 0.3
    const e = smooth(0.2, 1, k)
    return { x: lerp(home.x, c.x, e), y: c.y * smooth(0.55, 1, k), z: lerp(home.z, c.z, e) + back }
  }
  /** 專屬動作的近戰：落地、把收招演完，再滑回陣位 */
  function recoverHeavy(home, c, q) {
    const e = smooth(620, 1030, q)
    return { x: lerp(c.x, home.x, e), y: c.y * (1 - smooth(30, 230, q)), z: lerp(c.z, home.z, e) }
  }
  function recoverPos(home, c, q, melee) {
    if (!melee) { const e = smooth(480, 980, q); return { x: lerp(c.x, home.x, e), y: 0, z: lerp(c.z, home.z, e) } }
    const e = smooth(400, 960, q)
    const hop = Math.sin(clamp((q - 400) / 560, 0, 1) * Math.PI) * 0.55
    return { x: lerp(c.x, home.x, e), y: c.y * (1 - smooth(110, 400, q)) + hop, z: lerp(c.z, home.z, e) }
  }
  /** 英雄位置與動作；p 為 perf，home 為陣位 */
  function heroPose(p, home) {
    const melee = p.style === 'melee'
    const mv = moveOf(kindOf(p), p.card), body = mv ? 0.3 : 1 // 專屬動作自帶身體前傾
    const c = heroContact(home, p.style), start = p.from || home
    if (mv && melee) c.y = MOVE_LEAP
    const total = p.own ? T.QTE_TARGET : T.REMOTE_WINDUP
    const clip = mv ? mv.clip : p.style === 'support' ? 'Cast' : 'Attack'
    const raise = clip === 'Attack' ? 0.233 : 0.3, contact = clip === 'Attack' ? 0.433 : 0.36
    if (p.impactT === null) {
      const k = clamp(p.t / total, 0, 1)
      const pos = windupPos(start, c, k, melee)
      return { pos, clip, clipT: mv ? swingT(mv, k) : lerp(0.033, raise, smooth(0.1, 0.75, k)), lean: body * (melee ? smooth(0.15, 0.5, k) * 0.42 : p.style === 'shove' ? smooth(0.4, 0.9, k) * 0.3 : 0), snap: false, dash: (melee || !!p.from) && k > 0.12 && k < 0.98 }
    }
    const q = p.t - p.impactT
    if (p.abort) {
      const from = windupPos(start, c, clamp(p.impactT / total, 0, 1), melee), e = smooth(0, 420, q)
      return { pos: { x: lerp(from.x, home.x, e), y: from.y * (1 - e), z: lerp(from.z, home.z, e) }, clip: null, clipT: 0, lean: 0, snap: false, dash: false }
    }
    // 提早按（含失誤）時從當下位置 60ms 內補到接觸點
    const from = windupPos(start, c, clamp(p.impactT / total, 0, 1), melee)
    const land = mv && melee ? recoverHeavy(home, c, q) : recoverPos(home, c, q, melee), snapK = smooth(0, 60, q + 20)
    return {
      pos: { x: lerp(from.x, land.x, snapK), y: lerp(from.y, land.y, snapK), z: lerp(from.z, land.z, snapK) },
      clip: q < (mv ? (mv.end - mv.contact) * 1000 : 760) ? clip : null, clipT: mv ? Math.min(mv.end, mv.contact + q / 1000) : Math.min(0.8, contact + q * 0.0006),
      lean: melee ? body * ( 0.3 * (1 - smooth(60, 380, q)) - 0.16 * Math.sin(clamp((q - 400) / 560, 0, 1) * Math.PI)) : 0,
      snap: q < 40, dash: melee && (mv ? q > 660 && q < 960 : q > 430 && q < 800),
    }
  }
  // ── 鏡位 ──  座標為 stageRig 局部；英雄面向 -z（霸王）
  const HEAD = { x: 0, y: 7.2, z: -5.6 } // 霸王的頭
  /** 繞著 c 取景：yaw 0＝正面，90＝側面，180＝背後；s＝拍哪一側 */
  function around(c, yaw, dist, y, s) {
    const a = yaw * Math.PI / 180
    return { x: c.x + Math.sin(a) * dist * s, y: c.y + y, z: c.z - Math.cos(a) * dist }
  }
  /** 把點投影到畫面（-1..1），供構圖與測試使用 */
  function project(cam, pt, aspect) {
    const fx = cam.look.x - cam.pos.x, fy = cam.look.y - cam.pos.y, fz = cam.look.z - cam.pos.z, fl = Math.hypot(fx, fy, fz)
    const f = [fx / fl, fy / fl, fz / fl], rl = Math.hypot(f[2], f[0]), r = [-f[2] / rl, 0, f[0] / rl]
    const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]]
    const d = [pt.x - cam.pos.x, pt.y - cam.pos.y, pt.z - cam.pos.z], dot = (a) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2]
    const w = dot(f), t = Math.tan(cam.fov * Math.PI / 360)
    return { x: dot(r) / (w * t * aspect), y: dot(u) / (w * t), w }
  }
  function segDist(a, b, p) {
    const dx = b.x - a.x, dz = b.z - a.z, k = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz), 0, 1)
    return Math.hypot(a.x + dx * k - p.x, a.z + dz * k - p.z)
  }
  /**
   * 選招鏡位：側後 3/4，英雄在一側、霸王連頭在另一側。blocks：[{x, z, r}] 石柱與隊友。
   * dir：霸王與選單展開的方向（1＝畫面右側）
   */
  function menuCam(home, blocks, aspect) {
    const narrow = aspect < 1.05, prefer = home.x > 0.6 ? -1 : 1, fov = narrow ? 70 : 60, tv = Math.tan((fov * Math.PI) / 360)
    const offs = narrow
      ? [[1.9, 3.3], [1.4, 3.7], [1.0, 4.0], [0.6, 4.2], [0.2, 4.3], [2.4, 3.0]]
      : [[3.2, 1.7], [2.9, 2.3], [2.6, 2.9], [2.1, 3.4], [1.6, 3.8], [1.1, 4.1], [0.6, 4.3]]
    let best = null, low = Infinity
    offs.forEach(([ox, oz], i) => {
      for (const dir of [prefer, -prefer]) {
        const pos = { x: home.x + ox * dir, y: 1.25, z: home.z + oz }
        // 英雄固定在畫面一側，霸王的頭固定在血條下方；橫向落點由機位決定，列入評分
        const yaw = Math.atan2(home.x - pos.x, pos.z - home.z) + dir * Math.atan((narrow ? 0.36 : 0.4) * tv * aspect)
        const elev = Math.atan2(HEAD.y - pos.y, Math.hypot(HEAD.x - pos.x, HEAD.z - pos.z)), pitch = elev - Math.atan((narrow ? 0.48 : 0.52) * tv)
        const cam = { pos, look: { x: pos.x + Math.sin(yaw) * 10, y: pos.y + Math.tan(pitch) * 10, z: pos.z - Math.cos(yaw) * 10 }, fov, roll: 0, dir }
        const hx = project(cam, HEAD, aspect).x * dir
        let cost = i * 0.35 + (dir === prefer ? 0 : 0.3) + Math.max(0, Math.abs(pos.x) - 4) * 4 + (Math.max(0, hx - 0.66) + Math.max(0, 0.05 - hx)) * 30
        for (const o of blocks) {
          cost += Math.max(0, o.r + 0.45 - segDist(pos, home, o)) * 5 + Math.max(0, o.r + 0.35 - segDist(pos, HEAD, o)) * 3 + Math.max(0, o.r + 0.9 - Math.hypot(pos.x - o.x, pos.z - o.z)) * 5
        }
        if (cost < low) { low = cost; best = cam }
      }
    })
    return best
  }

  // ── 進攻分鏡 ──
  // a 蓄力特寫 → b 側後同框衝刺（一路留到霸王受擊）→ c 正面收招。角度為方位：0＝在霸王那側正對英雄，正值＝+x 側。
  // 騎士每招都會扭身，左右鏡像會拍到披風，所以 az 依胸口朝向逐招指定，第一個可用的優先，其餘為石柱或牆面擋住時的備案。
  const CUT = 0.42 // a 切 b 的時刻（出招進度）；之後到命中不再切鏡，留給玩家看判定圈
  const HOLD = 350 // 命中後先停在 b 鏡，等霸王甩出的手收回再切正面
  const SIDE_B = [[112, 122], [-112, -122]]
  const SHOTS = {
    steady: {
      a: { az: [[54, 62], [112, 104], [14, 20]], d: [2.3, 1.9], y: 0.75, fov: 46 },
      b: { az: SIDE_B, d: [3.9, 3.9], y: 0.75, fov: 56 },
      c: { az: [[62, 54]], d: [2.35, 2.25], y: 0.75, fov: 54 },
    },
    power: {
      a: { az: [[34, 22], [-10, -18], [92, 84]], d: [2.2, 1.9], y: 0.1, fov: 54 },
      b: { az: SIDE_B, d: [4.0, 3.8], y: 0.4, fov: 58 },
      c: { az: [[30, 40]], d: [2.4, 2.3], y: 0.35, fov: 56 },
    },
    smash: {
      a: { az: [[-62, -46], [-12, -20], [-112, -104]], d: [2.6, 2.1], y: 0.55, fov: 48 },
      b: { az: SIDE_B, d: [4.1, 3.9], y: 1.3, fov: 56 },
      c: { az: [[62, 52]], d: [2.7, 2.6], y: 0.6, fov: 54 },
    },
    guard: {
      a: { az: [[24, 14], [-34, -20]], d: [2.4, 2.1], y: 0.45, fov: 48 },
      b: { az: [[20, 44], [-26, -46]], d: [2.6, 3.2], y: 0.5, fov: 52 },
      c: { az: [[44, 76], [-46, -66]], d: [3.2, 4.0], y: 0.5, fov: 52 },
    },
    rally: {
      a: { az: [[44, 24], [-14, -6], [96, 88]], d: [2.5, 2.2], y: 0.15, fov: 54 },
      b: { az: [[24, 54], [-6, -20]], d: [2.6, 3.3], y: 0.1, fov: 58 },
      c: { az: [[54, 78], [-20, -58]], d: [3.3, 4.0], y: 0.1, fov: 58 },
    },
    topple: {
      a: { az: [[122, 116]], d: [2.5, 2.5], y: 0.7, fov: 50 },
      b: { az: [[116, 124]], d: [3.2, 3.5], y: 0.9, fov: 56 },
      c: { az: [[124, 116]], d: [3.5, 3.6], y: 0.9, fov: 56 },
    },
    // 還沒有專屬動作的近戰英雄：站姿較正、武器較高，鏡頭放遠一點
    plain: {
      a: { az: [[38, 28], [-38, -28]], d: [3.0, 2.7], y: 0.6, fov: 52 },
      b: { az: SIDE_B, d: [3.9, 3.9], y: 0.75, fov: 56 },
      c: { az: [[52, 42]], d: [3.2, 3.0], y: 0.6, fov: 56 },
    },
    ranged: {
      a: { az: [[36, 24], [-36, -24]], d: [2.2, 1.9], y: 0.9, fov: 46 },
      b: { az: [[128, 112], [-128, -112]], d: [3.1, 3.0], y: 0.9, fov: 56 },
      c: { az: [[66, 50], [-66, -50]], d: [2.7, 2.6], y: 0.9, fov: 54 },
    },
  }
  const WALL = 4.55 // 兩側岩壁，鏡頭不可超過
  /** 從備選方位挑一個：不撞牆、石柱不擋在鏡頭與英雄之間。只看定值，同一鏡內不會換邊 */
  function pickAz(g, spots, far, pillar) {
    const post = typeof pillar === 'number' ? { x: pillar, z: 0.35 } : null
    let best = g.az[0], low = Infinity
    g.az.forEach((az, i) => {
      let cost = i * 0.3
      for (const c of spots) for (const n of [0, 1]) {
        const e = around(c, az[n], g.d[n] * far, 0, 1)
        cost += Math.max(0, Math.abs(e.x) - WALL) * 0.6 + (post ? Math.max(0, 0.95 - segDist(e, c, post)) * 5 + Math.max(0, 1.4 - Math.hypot(e.x - post.x, e.z - post.z)) * 3 : 0)
      }
      if (cost < low) { low = cost; best = az }
    })
    return best
  }
  /** 進攻鏡位。同一 shot 內連續，只在 shot 改變時切鏡；pillar：石柱 x（沒有則 null） */
  function attackCam(p, home, heroPos, narrow, pillar) {
    const total = p.own ? T.QTE_TARGET : T.REMOTE_WINDUP, hit = p.impactT !== null, far = narrow ? 1.22 : 1
    const k = hit ? 1 : clamp(p.t / total, 0, 1), q = hit ? p.t - p.impactT : 0
    const set = SHOTS[p.style === 'ranged' ? 'ranged' : p.style === 'melee' && !MOVES[kindOf(p)] ? 'plain' : p.card] || SHOTS.steady, stay = p.style === 'support', melee = p.style === 'melee'
    const shot = hit && (stay || q >= HOLD) ? 'c' : !hit && k < CUT ? 'a' : 'b', g = set[shot], ct = heroContact(home, p.style)
    const e = shot === 'a' ? k / CUT : shot === 'b' ? smooth(CUT, 1, k) : stay ? smooth(0, 760, q) : smooth(HOLD, 760, q)
    const c = { x: heroPos.x, y: 0.35 + heroPos.y * (shot === 'b' ? 0.6 : 0.85), z: heroPos.z }
    if (hit) { c.x = ct.x; c.z = ct.z } // 收招時英雄後撤，鏡頭留在原地
    const az = pickAz(g, shot === 'a' ? [home] : shot === 'c' ? [ct] : [home, ct], far, pillar), yaw = lerp(az[0], az[1], e), side = yaw < 0 ? -1 : 1
    const pos = around(c, yaw, lerp(g.d[0], g.d[1], e) * far, g.y, 1); pos.z = Math.max(pos.z, CONTACT_Z - 1.05); pos.x = clamp(pos.x, -WALL, WALL) // 不可鑽進霸王的袍子
    // 側拍把視線往霸王偏，兩人同框；正面特寫把英雄放在三分線上，不被判定圈蓋住臉
    const duo = shot === 'a' || (melee && shot === 'c') ? 0 : smooth(55, 105, Math.abs(yaw)), third = (narrow ? 0.12 : 0.46) * (1 - duo) * side, a = (yaw * Math.PI) / 180
    return {
      w: q < 860 ? 1 : 0, shot, id: p.id + shot, yaw,
      pos,
      look: { x: lerp(c.x, 0, duo * 0.5) + Math.cos(a) * third, y: c.y + 1.2 + duo * 1.25 + (shot === 'a' ? 0.12 : 0), z: c.z - duo * 1.9 + Math.sin(a) * third },
      fov: g.fov + (narrow ? 8 : 0) - (p.grade === 'perfect' ? 5 * (1 - smooth(40, 460, q)) : 0),
      roll: p.grade === 'perfect' ? side * -0.1 * (1 - smooth(60, 480, q)) : shot === 'a' ? side * 0.035 : 0,
    }
  }

  // ── 霸王連擊：全部由「距離命中還剩幾 ms」推算 ──
  // hits: 命中時刻；results: null|parry|dodge|hit；at: 各段結算當下的 lead（未結算為 null）
  function visualLead(lead, result, atLead) {
    // 提早格擋或失誤：立刻貼到接觸點。閃避照原速劈過去
    return (result === 'parry' || result === 'hit') && atLead > 0 ? lead - atLead : lead
  }
  function strikeRear(lead) { return lerp(-0.25, 1.15, smooth(T.STRIKE_CONTACT, 0, lead)) * (1 - smooth(-60, -400, lead)) }
  function bossPose(el, hits, results, at, feintAt) {
    let past = null
    for (let i = 0; i < hits.length; i++) {
      const lead = visualLead(hits[i] - el, results[i], at[i])
      // 快刀：前一刀剛接觸時不可被下一刀的抬手蓋掉
      const since = i > 0 ? el - hits[i - 1] : Infinity
      if (since < T.RECOVER) break
      if (lead > T.WINDUP_LEAD) {
        // 假動作：抬手、急頓、收回，沒有閃光也沒有斬波
        const f = feintAt ? el - feintAt : -999
        if (i === hits.length - 1 && f > -300 && f < 260) {
          const up = smooth(-300, -60, f) * (1 - smooth(120, 260, f)), jab = smooth(-20, 50, f) * (1 - smooth(70, 220, f))
          return { hit: i, clip: 'Windup', clipT: lerp(0.033, 0.45, up), lead, rear: -0.25 * up + 0.5 * jab }
        }
        break
      }
      if (lead > T.STRIKE_CONTACT) return { hit: i, clip: 'Windup', clipT: lerp(0.45, 0.033, (lead - T.STRIKE_CONTACT) / (T.WINDUP_LEAD - T.STRIKE_CONTACT)), lead, rear: lerp(since < 400 ? strikeRear(-since) : 0, -0.25, smooth(T.WINDUP_LEAD, T.STRIKE_CONTACT, lead)) }
      if (lead > -400) past = { hit: i, clip: 'Strike', clipT: clamp((T.STRIKE_CONTACT - lead) / 1000, 0.033, 0.667), lead, rear: strikeRear(lead) }
    }
    return past
  }
  /** 斬波位置：0 = 離手，1 = 抵達英雄；閃避後繼續穿過 */
  function waveAt(lead, result) {
    // pass：不是打我的那一段（被石柱擋下或砸在別路），到點就消失
    if (result === 'pass' && lead < 0) return null
    if (lead > T.WAVE_LEAD || result === 'parry' || result === 'hit') return null
    if (lead >= 0) { const k = 1 - lead / T.WAVE_LEAD; return { k: k * k * 0.55 + k * 0.45, fade: smooth(0, 0.18, k) } }
    if (result === 'dodge') return lead < -260 ? null : { k: 1 + -lead / 260 * 0.75, fade: 1 - smooth(60, 260, -lead) }
    return { k: 1 + Math.min(165, -lead) / 165 * 0.06, fade: 1 }
  }

  // ── 完美反擊 ──
  function counterBars(t) { return smooth(0, 260, t) * (1 - smooth(2080, 2460, t)) }
  function counterHero(t, home, slot, kind) {
    const c = heroContact(home, 'melee', slot), start = 560 + slot * 25
    const mv = moveOf(kind === undefined ? slot : kind, 'counter'), body = mv ? 0.25 : 1
    if (t < T.COUNTER_IMPACT) {
      const k = clamp((t - start) / (T.COUNTER_IMPACT - start), 0, 1)
      const crouch = smooth(180, 520, t) * (1 - smooth(560, 680, t))
      const e = k * k * (2 - k)
      return { pos: { x: lerp(home.x, c.x, e), y: c.y * smooth(0.5, 1, k), z: lerp(home.z, c.z, e) + crouch * 0.28 }, clip: mv ? mv.clip : 'Attack', clipT: mv ? (t < start ? 0.3 * smooth(80, 520, t) : k < 0.82 ? lerp(0.3, mv.raise, k / 0.82) : lerp(mv.raise, mv.contact - 0.015, (k - 0.82) / 0.18)) : lerp(0.033, 0.233, smooth(240, 760, t)), lean: body * (crouch * 0.2 + smooth(0, 0.3, k) * 0.45), snap: false, dash: k > 0.02 }
    }
    const q = t - T.COUNTER_IMPACT
    return { pos: recoverPos(home, c, q, true), clip: mv ? (q < (mv.end - mv.contact) * 1000 ? mv.clip : null) : q < 700 ? 'Attack' : null, clipT: mv ? Math.min(mv.end, mv.contact + q / 1000) : Math.min(0.8, 0.433 + q * 0.0006), lean: body * 0.3 * (1 - smooth(60, 380, q)), snap: q < 40, dash: q > 430 && q < 800 }
  }
  // 反擊分鏡：a 沉身正面特寫 → b 騰空側拍、看霸王挨斬 → c 正面收招 → d 兩人對峙
  const COUNTER_SHOTS = {
    a: { az: [[-8, -58], [16, -40]], d: [2.3, 1.75], y: 0.2, fov: 48 },
    b: { az: [[-84, -126], [84, 126]], d: [3.4, 4.0], y: 0.4, fov: 66 },
    c: { az: [[-66, -54]], d: [2.9, 2.7], y: 0.35, fov: 54 },
    d: { az: [[-122, -112], [122, 112]], d: [3.4, 3.9], y: 0.7, fov: 58 },
  }
  function counterCam(t, home, narrow, slot, pillar) {
    const q = t - T.COUNTER_IMPACT, shot = t < 560 ? 'a' : q < HOLD ? 'b' : q < 860 ? 'c' : 'd', far = narrow ? 1.22 : 1
    const h = counterHero(t, home, slot || 0).pos, hc = heroContact(home, 'melee', slot || 0), g = COUNTER_SHOTS[shot]
    const e = shot === 'a' ? smooth(0, 560, t) : shot === 'b' ? smooth(560, T.COUNTER_IMPACT, t) : shot === 'c' ? smooth(HOLD, 860, q) : smooth(860, 1400, q)
    const c = shot === 'c' ? { x: hc.x, y: 0.35 + lerp(0.9, 0.1, smooth(0, 520, q)), z: hc.z } : { x: h.x, y: 0.35 + h.y * 0.75, z: h.z }
    const az = pickAz(g, shot === 'b' ? [home, hc] : shot === 'c' ? [hc] : [home], far, pillar), yaw = lerp(az[0], az[1], e), side = yaw < 0 ? -1 : 1
    const pos = around(c, yaw, lerp(g.d[0], g.d[1], e) * far, g.y, 1); pos.z = Math.max(pos.z, CONTACT_Z - 1.05); pos.x = clamp(pos.x, -WALL, WALL)
    const duo = shot === 'a' || shot === 'c' ? 0 : smooth(55, 105, Math.abs(yaw)), a = (yaw * Math.PI) / 180, third = (narrow ? 0.1 : 0.4) * (1 - duo) * side
    return {
      w: t < 2380 ? 1 : 0, shot, id: 'counter' + shot, yaw,
      pos,
      look: { x: lerp(c.x, 0, duo * 0.5) + Math.cos(a) * third, y: c.y + 1.1 + duo * 1.5, z: c.z - duo * 1.9 + Math.sin(a) * third },
      fov: g.fov + (narrow ? 8 : 0),
      roll: q > 0 ? side * 0.08 * (1 - smooth(80, 520, q)) : side * -0.045,
      speed: shot === 'b' ? smooth(560, 720, t) * (1 - smooth(1080, T.COUNTER_IMPACT, t)) : 0,
    }
  }
  /** 反擊命中後霸王後仰幅度 */
  function counterReel(t) {
    const q = t - T.COUNTER_IMPACT
    return q < 0 ? 0 : smooth(-60, 170, q) * (1 - smooth(560, 1200, q))
  }

  return { J, judge, LANE_X, laneSpot, laneOf, pillarX, menuCam, project, segDist, SHOTS, CUT, HEAD, T, clamp, lerp, smooth, createClock, createDirector, styleFor, MOVES, CLIP_FALLBACK, STANCE_LEN, moveOf, kindOf, stanceOf, swingT, heroPose, attackCam, visualLead, bossPose, waveAt, counterBars, counterHero, counterCam, counterReel }
})();
`

export const BOSS_CINE_STAGE_JS = String.raw`BossCine.createStage = (THREE, env) => {
  'use strict'
  const { T, clamp, lerp, smooth } = BossCine
  const { scene, camera, stageRig, heroes, bossGroup, renderer } = env
  const kindAt = (i) => (heroes[i] ? heroes[i].kind : i)
  const uTime = { value: 0 }
  const NOISE = [
    'float h21(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }',
    'float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
    '  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }',
    'float fbm(vec2 p) { return vn(p) * 0.55 + vn(p * 2.1 + 7.3) * 0.3 + vn(p * 4.3 + 1.7) * 0.15; }',
  ].join('\n')
  const UV_VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'
  // 預乘混合：rgb 直接加亮、a 壓暗背景，暗紅斬波在暗背景上才有實體感
  function fxMat(opts) {
    return new THREE.ShaderMaterial(Object.assign({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }, opts))
  }
  function fxMesh(geo, mat, order) {
    const m = new THREE.Mesh(geo, mat)
    m.frustumCulled = false; m.visible = false; m.renderOrder = order || 20
    return m
  }
  const fxRoot = new THREE.Group(); stageRig.add(fxRoot)

  // ── 弧形劍氣：帶弓形厚度的彎月網格，沿弧長掃過並侵蝕消散 ──
  function arcGeometry() {
    const U = 56, V = 8, pos = [], uv = [], idx = []
    for (let i = 0; i <= U; i++) {
      const u = i / U, a = lerp(-1.4, 1.4, u) + Math.PI / 2
      const width = 0.40 * Math.pow(Math.sin(u * Math.PI), 0.9) + 0.004
      for (let j = 0; j <= V; j++) {
        const v = j / V, r = 1 - width * (1 - v)
        pos.push(Math.cos(a) * r, Math.sin(a) * r - 0.35, 0.42 * Math.cos((u - 0.5) * Math.PI) * v)
        uv.push(u, v)
      }
    }
    for (let i = 0; i < U; i++) for (let j = 0; j < V; j++) {
      const a = i * (V + 1) + j, b = a + V + 1
      idx.push(a, b, a + 1, b, b + 1, a + 1)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.setIndex(idx)
    return g
  }
  const arcGeo = arcGeometry()
  /** 反擊用的長直劍痕：中段微弓、兩端收尖，uv 與弧形相同以共用著色器 */
  function bladeGeometry() {
    const U = 40, V = 8, pos = [], uv = [], idx = []
    for (let i = 0; i <= U; i++) for (let j = 0; j <= V; j++) {
      const u = i / U, v = j / V, w = 0.17 * Math.pow(Math.sin(u * Math.PI), 0.7) + 0.002
      pos.push((u - 0.5) * 2, 0.07 * Math.sin(u * Math.PI) + (v - 0.75) * w, 0.16 * Math.sin(u * Math.PI)); uv.push(u, v)
    }
    for (let i = 0; i < U; i++) for (let j = 0; j < V; j++) { const a = i * (V + 1) + j, b = a + V + 1; idx.push(a, b, a + 1, b, b + 1, a + 1) }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx)
    return g
  }
  const bladeGeo = bladeGeometry()
  function slashMat() {
    return fxMat({
      uniforms: { uTime, uHead: { value: 0 }, uTail: { value: 0 }, uFade: { value: 1 }, uBody: { value: 0 }, uSeed: { value: 0 }, uCol: { value: new THREE.Color() }, uHot: { value: new THREE.Color() } },
      vertexShader: UV_VERT,
      fragmentShader: [
        'uniform float uTime, uHead, uTail, uFade, uBody, uSeed; uniform vec3 uCol, uHot; varying vec2 vUv;', NOISE,
        'void main() {',
        '  float u = vUv.x, v = vUv.y;',
        '  float streak = fbm(vec2(u * 5.0 - uTime * 3.0 + uSeed, v * 15.0 + uSeed * 3.1));',
        '  float rag = fbm(vec2(u * 13.0 + uSeed, v * 3.0 - uTime * 1.5));',
        '  float head = smoothstep(uHead, uHead - 0.10, u);',
        '  float tail = smoothstep(uTail - 0.05, uTail + 0.22, u + (rag - 0.5) * 0.35);',
        '  float edge = smoothstep(0.45, 0.93, v) * smoothstep(1.0, 0.965, v);',
        '  float veil = pow(v, 1.7) * smoothstep(1.0, 0.94, v) * smoothstep(0.18, 0.78, streak + v * 0.28);',
        '  float ends = smoothstep(0.0, 0.13, u) * smoothstep(1.0, 0.87, u);',
        '  float m = head * tail * ends * uFade;',
        '  float lead = exp(-pow((uHead - u) * 9.0, 2.0)) * edge;',
        '  vec3 c = uCol * (veil * 0.62 + edge * 0.55) + uHot * (pow(edge, 3.5) * (0.35 + 0.5 * rag) + lead * 0.45);',
        '  float a = clamp((veil * 0.9 + edge * 0.5) * uBody, 0.0, 0.92);',
        '  gl_FragColor = vec4(c * m, a * m);',
        '}',
      ].join('\n'),
    })
  }
  // 特效直接輸出 sRGB（不經 tone mapping），顏色要先轉回顯示值
  function setCol(u, c) { u.value.set(c).convertLinearToSRGB() }
  function pool(n, make) { const a = []; for (let i = 0; i < n; i++) { const m = make(); m.userData.age = -1; a.push(m) } return a }
  function take(arr) {
    let best = arr[0]
    for (const m of arr) { if (!m.visible) return m; if (m.userData.age > best.userData.age) best = m }
    return best
  }
  const slashes = pool(8, () => { const m = fxMesh(arcGeo, slashMat(), 24); fxRoot.add(m); return m })
  function slash(o) {
    const m = take(slashes), u = m.material.uniforms
    m.geometry = o.blade ? bladeGeo : arcGeo; m.material.depthTest = !o.blade
    m.userData.age = o.age === undefined ? 70 : o.age
    m.userData.life = o.life || 420; m.userData.sweep = o.sweep || 150; m.userData.grow = o.grow || 0.12; m.userData.size = o.size
    m.position.set(o.x, o.y, o.z); m.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0); m.userData.ry = o.ry || 0
    setCol(u.uCol, o.color); setCol(u.uHot, o.hot || 0xfff3d0); u.uBody.value = o.body || 0.25; u.uSeed.value = Math.random() * 20
    m.userData.flip = o.flip ? -1 : 1
    m.visible = true; updateSlash(m, 0)
  }
  function updateSlash(m, dt) {
    const d = m.userData; d.age += dt
    if (d.age >= d.life) { d.age = -1; m.visible = false; return }
    const u = m.material.uniforms, k = d.age / d.life
    u.uHead.value = clamp(d.age / d.sweep, 0, 1) * 1.12
    u.uTail.value = lerp(-0.4, 1.25, smooth(0.28, 1, k)); u.uFade.value = 1 - smooth(0.72, 1, k)
    const s = d.size * (1 + d.grow * k); m.scale.set(s * d.flip, s, s)
  }

  // ── 霸王斬波（位置由 lead 推算，不走壽命）──
  const waves = pool(3, () => { const m = fxMesh(arcGeo, slashMat(), 23); const u = m.material.uniforms; setCol(u.uCol, 0xc40f1c); setCol(u.uHot, 0xff7a48); u.uBody.value = 0.95; u.uHead.value = 1.3; u.uTail.value = -0.5; fxRoot.add(m); return m })
  const WAVE_STYLE = {
    abyss_slash: [{ rz: 2.5, s: 2.5 }, { rz: -2.5, s: 2.5 }],
    wolnir_slam: [{ rz: 0, s: 2.9, ground: 1 }, { rz: 0, s: 3.5, ground: 1 }],
    void_barrage: [{ rz: 1.95, s: 2.0 }, { rz: -1.95, s: 2.0 }, { rz: 3.14, s: 2.6 }],
    shield_ritual: [{ rz: 0, s: 3.2, ground: 1 }],
  }

  // ── 衝擊環 ──
  const ringGeo = new THREE.PlaneGeometry(2, 2)
  const rings = pool(6, () => {
    const m = fxMesh(ringGeo, fxMat({
      uniforms: { uTime, uK: { value: 0 }, uSeed: { value: 0 }, uCol: { value: new THREE.Color() } },
      vertexShader: UV_VERT,
      fragmentShader: [
        'uniform float uTime, uK, uSeed; uniform vec3 uCol; varying vec2 vUv;', NOISE,
        'void main() {',
        '  vec2 p = (vUv - 0.5) * 2.0; float r = length(p), a = atan(p.y, p.x);',
        '  float n = fbm(vec2(cos(a), sin(a)) * 3.2 + uSeed + uK * 1.5);',
        '  float R = 0.92 * uK, w = mix(0.16, 0.05, uK);',
        '  float d = r - R + (n - 0.5) * 0.10;',
        '  float ring = exp(-pow(d / w, 2.0)) + 0.5 * exp(-pow((d + w * 2.0) / (w * 2.6), 2.0)) * n;',
        '  float dust = smoothstep(R, R * 0.45, r) * smoothstep(0.0, R * 0.7, r) * n * 0.3;',
        '  float f = (1.0 - uK) * smoothstep(1.0, 0.86, r) * smoothstep(0.32, 0.6, n + (1.0 - uK) * 0.4);',
        '  vec3 c = uCol * (ring + dust) + vec3(1.0, 0.92, 0.75) * pow(ring, 3.0) * 0.22;',
        '  gl_FragColor = vec4(c * f * 0.8, ring * f * 0.45);',
        '}',
      ].join('\n'),
    }), 22)
    fxRoot.add(m); return m
  })
  function ring(o) {
    const m = take(rings), u = m.material.uniforms
    m.userData.age = o.age || 40; m.userData.life = o.life || 520
    m.position.set(o.x, o.y, o.z); m.rotation.set(o.ground ? -Math.PI / 2 : (o.rx || 0), 0, 0); m.userData.ground = !!o.ground; m.scale.setScalar(o.size)
    setCol(u.uCol, o.color); u.uSeed.value = Math.random() * 30; m.visible = true; updateRing(m, 0)
  }
  function updateRing(m, dt) {
    const d = m.userData; d.age += dt
    if (d.age >= d.life) { d.age = -1; m.visible = false; return }
    m.material.uniforms.uK.value = 1 - Math.pow(1 - d.age / d.life, 2.2)
  }

  // ── 十字星芒（面向鏡頭）──
  const BILL_VERT = [
    'uniform float uSize, uRot; varying vec2 vUv;',
    'void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);',
    '  float c = cos(uRot), s = sin(uRot); mv.xy += mat2(c, s, -s, c) * position.xy * uSize; gl_Position = projectionMatrix * mv; }',
  ].join('\n')
  const stars = pool(4, () => {
    const m = fxMesh(ringGeo, fxMat({
      depthTest: false,
      uniforms: { uK: { value: 0 }, uSize: { value: 1 }, uRot: { value: 0 }, uSeed: { value: 0 }, uCol: { value: new THREE.Color() } },
      vertexShader: BILL_VERT,
      fragmentShader: [
        'uniform float uK, uSeed; uniform vec3 uCol; varying vec2 vUv;', NOISE,
        'void main() {',
        '  vec2 p = (vUv - 0.5) * 2.0; float r = length(p); vec2 q = abs(p);',
        '  float len = mix(1.0, 0.45, uK);',
        '  float w = mix(0.020, 0.006, uK);',
        '  float fx = w / (q.y + w * 0.6) * pow(max(0.0, 1.0 - q.x / len), 2.2);',
        '  float fy = w / (q.x + w * 0.6) * pow(max(0.0, 1.0 - q.y / len), 2.2);',
        '  float a = atan(p.y, p.x);',
        '  float rays = pow(vn(vec2(a * 9.0 + uSeed, uSeed)), 5.0) * pow(max(0.0, 1.0 - r / (0.45 + 0.35 * uK)), 1.6);',
        '  float core = exp(-r * r * mix(70.0, 130.0, uK));',
        '  float halo = exp(-r * r * 7.0) * 0.32;',
        '  float f = pow(1.0 - uK, 1.4) * smoothstep(1.0, 0.75, r);',
        '  float hot = fx + fy + core;',
        '  vec3 c = uCol * (halo * 0.7 + rays * 1.5 + min(hot, 1.3) * 0.6) + vec3(1.0, 0.95, 0.82) * smoothstep(0.55, 1.8, hot) * 0.85;',
        '  gl_FragColor = vec4(c * f, 0.0);',
        '}',
      ].join('\n'),
    }), 40)
    fxRoot.add(m); return m
  })
  function star(o) {
    const m = take(stars), u = m.material.uniforms
    m.userData.age = 25; m.userData.life = o.life || 340; m.position.set(o.x, o.y, o.z)
    u.uSize.value = o.size; u.uRot.value = o.rot || 0; setCol(u.uCol, o.color || 0xffc23d); u.uSeed.value = Math.random() * 50; m.visible = true; updateStar(m, 0)
  }
  function updateStar(m, dt) {
    const d = m.userData; d.age += dt
    if (d.age >= d.life) { d.age = -1; m.visible = false; return }
    m.material.uniforms.uK.value = d.age / d.life
  }

  // ── 法術光束／光矢 ──
  const beams = pool(4, () => {
    const m = fxMesh(ringGeo, fxMat({
      uniforms: { uTime, uA: { value: new THREE.Vector3() }, uB: { value: new THREE.Vector3() }, uW: { value: 0.3 }, uK: { value: 0 }, uThin: { value: 0 }, uCol: { value: new THREE.Color() } },
      vertexShader: [
        'uniform vec3 uA, uB; uniform float uW; varying vec2 vUv; varying float vD;',
        'void main() { vUv = uv; vec3 a = (modelViewMatrix * vec4(uA, 1.0)).xyz, b = (modelViewMatrix * vec4(uB, 1.0)).xyz;',
        '  vec3 p = mix(a, b, uv.x); vec3 s = normalize(cross(b - a, -p)); p += s * (uv.y - 0.5) * 2.0 * uW; vD = -p.z; gl_Position = projectionMatrix * vec4(p, 1.0); }',
      ].join('\n'),
      fragmentShader: [
        'uniform float uTime, uK, uThin; uniform vec3 uCol; varying vec2 vUv; varying float vD;', NOISE,
        'void main() {',
        '  float u = vUv.x, v = (vUv.y - 0.5) * 2.0;',
        '  float n = fbm(vec2(u * 7.0 - uTime * 9.0, v * 2.5 + 3.0));',
        '  float wob = (vn(vec2(u * 5.0 - uTime * 7.0, 2.0)) - 0.5) * 0.35 * (1.0 - uThin);',
        '  float d = abs(v + wob);',
        '  float reach = smoothstep(uK * 5.0 + 0.02, uK * 5.0 - 0.12, u);',
        '  float tail = smoothstep(uK * 1.6 - 0.75, uK * 1.6 - 0.45, u + (n - 0.5) * 0.3);',
        '  float core = exp(-d * d * mix(60.0, 180.0, uThin));',
        '  float veil = exp(-d * d * 7.0) * smoothstep(0.25, 0.75, n);',
        '  float f = reach * tail * (1.0 - smoothstep(0.6, 1.0, uK)) * smoothstep(0.0, 0.04, u) * smoothstep(1.6, 3.2, vD);',
        '  gl_FragColor = vec4((uCol * (veil * 1.2 + core * 0.9) + vec3(1.0) * pow(core, 1.6) * 0.9) * f, veil * f * 0.25);',
        '}',
      ].join('\n'),
    }), 25)
    fxRoot.add(m); return m
  })
  function beam(a, b, color, thin) {
    const m = take(beams), u = m.material.uniforms
    m.userData.age = 55; m.userData.life = thin ? 380 : 560
    u.uA.value.copy(a); u.uB.value.copy(b); u.uW.value = thin ? 0.24 : 0.62; u.uThin.value = thin ? 1 : 0; setCol(u.uCol, color); m.visible = true; updateStar(m, 0)
  }

  // ── 火花：速度方向拉長的亮絲，軌跡在 GPU 算（頓幀時跟著視覺時鐘停住）──
  const SN = 420
  const sGeo = new THREE.InstancedBufferGeometry()
  sGeo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); sGeo.setIndex([0, 1, 2, 0, 2, 3])
  const sPos = new THREE.InstancedBufferAttribute(new Float32Array(SN * 3), 3), sVel = new THREE.InstancedBufferAttribute(new Float32Array(SN * 3), 3)
  const sMeta = new THREE.InstancedBufferAttribute(new Float32Array(SN * 4), 4), sCol = new THREE.InstancedBufferAttribute(new Float32Array(SN * 3), 3)
  for (const at of [sPos, sVel, sMeta, sCol]) at.setUsage(THREE.DynamicDrawUsage)
  for (let i = 0; i < SN; i++) sMeta.setXYZW(i, -100, 0.01, 0, 0)
  sGeo.setAttribute('aPos', sPos); sGeo.setAttribute('aVel', sVel); sGeo.setAttribute('aMeta', sMeta); sGeo.setAttribute('aCol', sCol)
  sGeo.instanceCount = SN
  const sparkMesh = fxMesh(sGeo, fxMat({
    uniforms: { uTime },
    vertexShader: [
      'uniform float uTime; attribute vec3 aPos, aVel, aCol; attribute vec4 aMeta; varying vec2 vQ; varying vec3 vC; varying float vK;',
      'void main() {',
      '  float age = uTime - aMeta.x; float k = age / aMeta.y; vK = k; vQ = position.xy; vC = aCol;',
      '  if (k < 0.0 || k >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }',
      '  float drag = (1.0 - exp(-3.2 * age)) / 3.2;',
      '  vec3 p = aPos + aVel * drag - vec3(0.0, aMeta.w * age * age, 0.0);',
      '  vec3 v = aVel * exp(-3.2 * age) - vec3(0.0, 2.0 * aMeta.w * age, 0.0);',
      '  vec4 mv = modelViewMatrix * vec4(p, 1.0); vec3 vv = (modelViewMatrix * vec4(v, 0.0)).xyz;',
      '  vec2 dir = length(vv.xy) > 0.001 ? normalize(vv.xy) : vec2(0.0, 1.0);',
      '  float len = aMeta.z * (1.0 + length(vv.xy) * 0.9);',
      '  mv.xy += dir * position.y * len + vec2(-dir.y, dir.x) * position.x * aMeta.z * (1.0 - k * 0.5);',
      '  gl_Position = projectionMatrix * mv;',
      '}',
    ].join('\n'),
    fragmentShader: [
      'varying vec2 vQ; varying vec3 vC; varying float vK;',
      'void main() {',
      '  float d = exp(-vQ.x * vQ.x * 5.0) * pow(max(0.0, 1.0 - abs(vQ.y)), 1.3);',
      '  float f = d * (1.0 - vK * vK);',
      '  gl_FragColor = vec4(mix(vC, vec3(1.0, 0.95, 0.82), d * d * (1.0 - vK)) * f * 1.5, 0.0);',
      '}',
    ].join('\n'),
  }), 30)
  sparkMesh.visible = true; fxRoot.add(sparkMesh)
  let sNext = 0
  const tmpC = new THREE.Color()
  function sparks(o) {
    const n = o.count || 40, t0 = uTime.value - (o.age === undefined ? 0.03 : o.age), sp = o.speed || 6
    tmpC.set(o.color || 0xffb52e).convertLinearToSRGB()
    for (let i = 0; i < n; i++) {
      const k = sNext; sNext = (sNext + 1) % SN
      const a = Math.random() * Math.PI * 2, z = Math.random() * 2 - 1, r = Math.sqrt(1 - z * z), s = sp * (0.25 + Math.random() * Math.random() * 1.2)
      sPos.setXYZ(k, o.x + (Math.random() - 0.5) * (o.spread || 0.2), o.y + (Math.random() - 0.5) * (o.spread || 0.2), o.z + (Math.random() - 0.5) * (o.spread || 0.2))
      sVel.setXYZ(k, Math.cos(a) * r * s + (o.dx || 0), Math.sin(a) * r * s + (o.dy === undefined ? sp * 0.18 : o.dy), z * s * 0.8 + (o.dz || 0))
      sMeta.setXYZW(k, t0, (o.life || 0.6) * (0.5 + Math.random() * 0.8), (o.size || 0.028) * (0.6 + Math.random()), 2.4)
      sCol.setXYZ(k, tmpC.r, tmpC.g * (0.8 + Math.random() * 0.3), tmpC.b)
    }
    for (const at of [sPos, sVel, sMeta, sCol]) at.needsUpdate = true
  }

  // ── 殘影：與英雄共用幾何，凍結當下骨骼矩陣，菲涅耳薄殼 ──
  const ghosts = []
  const ghostVert = [
    '#include <common>', '#include <skinning_pars_vertex>', 'varying vec3 vN, vV;',
    'void main() {',
    '#include <beginnormal_vertex>', '#include <skinbase_vertex>', '#include <skinnormal_vertex>', '#include <defaultnormal_vertex>',
    '#include <begin_vertex>', '#include <skinning_vertex>', '#include <project_vertex>',
    '  vN = normalize(transformedNormal); vV = normalize(-mvPosition.xyz);',
    '}',
  ].join('\n')
  const ghostFrag = [
    'uniform vec3 uCol; uniform float uA; varying vec3 vN, vV;',
    'void main() { float f = 1.0 - abs(dot(normalize(vN), normalize(vV))); float g = pow(f, 1.6) * 0.85 + 0.10; gl_FragColor = vec4(uCol * g * uA, g * uA * 0.22); }',
  ].join('\n')
  /** 換角色時先拿掉舊模型的殘影 */
  function dropHero(i) {
    heroes[i].skinned = null; heroReact[i] = null
    for (let n = ghosts.length - 1; n >= 0; n--) if (ghosts[n].userData.hero === i) {
      const g = ghosts[n]; scene.remove(g); g.skeleton.dispose(); g.material.dispose(); ghosts.splice(n, 1)
    }
  }
  function addHero(i) {
    // 弓手的弓是另一個材質（另一個 SkinnedMesh），殘影取面數最多的身體
    const v = heroes[i]; let sm = null
    v.group.traverse((o) => { if (o.isSkinnedMesh && (!sm || o.geometry.index.count > sm.geometry.index.count)) sm = o })
    if (!sm) return
    v.skinned = sm
    for (let n = 0; n < 2; n++) {
      const g = new THREE.SkinnedMesh(sm.geometry, fxMat({ uniforms: { uCol: { value: new THREE.Color(0x6fb7ff) }, uA: { value: 0 } }, vertexShader: ghostVert, fragmentShader: ghostFrag, side: THREE.FrontSide }))
      const sk = new THREE.Skeleton(sm.skeleton.bones, sm.skeleton.boneInverses)
      sk.computeBoneTexture(); sk.update = () => {}
      g.bind(sk, sm.bindMatrix)
      g.castShadow = false; g.receiveShadow = false; g.frustumCulled = false; g.visible = false; g.renderOrder = 18
      g.userData = { age: -1, life: 300, hero: i, a: 1 }
      scene.add(g); ghosts.push(g)
    }
    warm()
  }
  function ghost(i, color, life, alpha) {
    const src = heroes[i] && heroes[i].skinned
    if (!src || !src.skeleton.boneMatrices) return
    let best = null
    for (const g of ghosts) if (g.userData.hero === i && (!best || g.userData.age < 0 || (best.userData.age >= 0 && g.userData.age > best.userData.age))) best = g
    if (!best) return
    // 直接取「這一刻」的骨骼世界矩陣，殘影不受之後的動作影響
    heroes[i].group.updateWorldMatrix(true, true)
    const sk = best.skeleton, m = new THREE.Matrix4()
    for (let b = 0; b < sk.bones.length; b++) m.multiplyMatrices(sk.bones[b].matrixWorld, sk.boneInverses[b]).toArray(sk.boneMatrices, b * 16)
    sk.boneTexture.needsUpdate = true
    best.userData.age = 0; best.userData.life = life || 300; best.userData.a = alpha || 0.9
    setCol(best.material.uniforms.uCol, color); best.visible = true
  }
  const lastGhost = heroes.map(() => -999)
  function trail(i, color, gap, life) {
    const now = uTime.value * 1000
    if (now - lastGhost[i] < gap) return
    lastGhost[i] = now; ghost(i, color, life)
  }

  // ── 全螢幕疊層：暗角、黑邊、閃光、俯衝速度線 ──
  const ovScene = new THREE.Scene(), ovCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const ovU = { uTime, uVig: { value: 0 }, uTint: { value: new THREE.Color(0.10, 0.0, 0.015) }, uBar: { value: 0 }, uFlash: { value: 0 }, uFlashCol: { value: new THREE.Color(1, 0.86, 0.55) }, uSpeed: { value: 0 }, uAspect: { value: 1.6 } }
  const ovMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), fxMat({
    depthTest: false, uniforms: ovU,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: [
      'uniform float uTime, uVig, uBar, uFlash, uSpeed, uAspect; uniform vec3 uTint, uFlashCol; varying vec2 vUv;', NOISE,
      'void main() {',
      '  vec2 p = (vUv - 0.5) * 2.0; float r = length(p * vec2(0.86, 0.92));',
      '  float v = smoothstep(0.42, 1.28, r) * uVig;',
      '  vec3 c = uTint * v; float a = v * 0.88;',
      '  float ang = atan(p.y, p.x * uAspect) * 26.0;',
      '  float st = smoothstep(0.70, 0.92, vn(vec2(ang, uTime * 9.0))) * smoothstep(0.55, 1.25, r) * uSpeed;',
      '  c += vec3(1.0, 0.86, 0.66) * st * 0.38;',
      '  c += uFlashCol * uFlash * (0.35 + 0.65 * smoothstep(1.5, 0.0, r));',
      '  float bar = step(1.0 - uBar * 0.115, abs(vUv.y - 0.5) * 2.0 * 0.5 + 0.5);',
      '  c = mix(c, vec3(0.0), bar); a = mix(a, 1.0, bar);',
      '  gl_FragColor = vec4(c, a);',
      '}',
    ].join('\n'),
  }))
  ovMesh.frustumCulled = false; ovScene.add(ovMesh)

  // 首次觸發不卡：所有特效先編譯一次（連同隱藏物件）
  function warm() { try { renderer.compile(scene, camera); renderer.compile(ovScene, ovCam) } catch {} }

  let flash = 0, shake = 0, punch = 0, defW = 0, vig = 0, reel = 0, sink = 0, stuck = 0
  const heroReact = heroes.map(() => null)
  const v3a = new THREE.Vector3(), v3b = new THREE.Vector3()
  const CHEST = { x: 0, y: 3.6, z: -3.9 }
  const CARD_COL = { steady: 0x54e0a0, power: 0xff6a3c, smash: 0xffc23d, guard: 0x5ab4ff, rally: 0xff9a2e, topple: 0xffa050, rescue: 0x7df0c0 }

  /** 光束起點：直接取杖頭、弓握把的骨頭位置（舞台座標） */
  function muzzle(i, to) {
    const tip = BossCine.moveOf(kindAt(i), 'tip'), sk = tip && heroes[i].skinned && heroes[i].skinned.skeleton
    const bone = sk && sk.bones.find((b) => b.name === tip[0])
    if (!bone) return false
    bone.updateWorldMatrix(true, false); to.set(0, tip[1], 0).applyMatrix4(bone.matrixWorld); stageRig.worldToLocal(to)
    return true
  }
  // 命中當下骨架還停在前一幀；遠程要等動作貼到接觸格，下一幀才開火
  const late = []
  function onImpact(p) {
    if (p.style === 'ranged' && BossCine.moveOf(BossCine.kindOf(p), 'tip')) late.push(p); else impactFx(p)
    if (p.cam) { shake = Math.max(shake, p.grade === 'perfect' ? 1 : p.grade === 'miss' ? 0.2 : 0.5); if (p.grade === 'perfect') flash = 0.14 }
  }
  function impactFx(p) {
    const home = heroes[p.hero].home, hp = BossCine.heroPose(p, home).pos
    const perfect = p.grade === 'perfect', col = perfect ? 0xffa01a : (CARD_COL[p.card] || 0xffc23d)
    const miss = p.grade === 'miss', side = home.x <= 0 ? 1 : -1
    if (p.style === 'shove') {
      star({ x: hp.x, y: 1.5, z: hp.z - 0.5, size: perfect ? 2.6 : 1.8, color: col })
      ring({ x: hp.x, y: 0.42, z: hp.z - 0.4, size: 2.8, color: col, ground: true })
      sparks({ x: hp.x, y: 1.4, z: hp.z - 0.6, count: perfect ? 90 : 50, speed: 8, color: col, life: 0.6, dz: -3 })
    } else if (p.style === 'melee') {
      const kn = !!BossCine.moveOf(BossCine.kindOf(p), p.card), y = kn ? 2.55 : 0.35 + 1.55 + 1.15 // 有真的揮劍時，光效讓位給動作
      const base = { x: home.x * 0.45, y, z: -3.55, color: col, hot: perfect ? 0xfff0b8 : 0xfffaf0 }
      slash(Object.assign({}, base, { size: miss ? 1.25 : 1.95, rz: side * 0.62, ry: side * 0.25, flip: side < 0, body: 0.6 }))
      if (p.card === 'steady' && !miss) slash(Object.assign({}, base, { size: 1.6, rz: side * -0.95, age: -60, life: 380, flip: side > 0 }))
      if (p.card === 'power' || p.card === 'smash' || perfect) ring({ x: base.x, y, z: kn ? -4.1 : -3.6, size: perfect ? 3.0 : 2.3, color: col })
      if (perfect) star({ x: base.x, y, z: kn ? -3.9 : -3.3, size: kn ? 1.5 : 2.2, life: kn ? 220 : undefined })
      sparks({ x: base.x, y, z: -3.4, count: perfect ? 110 : miss ? 14 : 44, speed: perfect ? 10 : 6.5, color: col, life: perfect ? 0.85 : 0.55, size: perfect ? 0.036 : 0.028, dz: 2.2 })
    } else if (p.style === 'ranged') {
      const mage = BossCine.kindOf(p) === 1, bc = perfect ? 0xffb21e : mage ? 0x6aa8ff : 0x7df0c0
      if (!muzzle(p.hero, v3a)) v3a.set(hp.x, 0.35 + 1.45, hp.z - 0.55)
      if (mage) star({ x: v3a.x, y: v3a.y, z: v3a.z - 0.1, size: perfect ? 1.5 : 1.1, color: bc, life: 240 })
      v3b.set(CHEST.x + (Math.random() - 0.5) * 0.4, CHEST.y, CHEST.z)
      beam(v3a, v3b, bc, !mage)
      if (!mage && !miss) { v3a.x += 0.2; v3a.y += 0.18; v3b.x += 0.5; v3b.y += 0.55; beam(v3a, v3b, bc, true) }
      star({ x: v3b.x, y: CHEST.y, z: CHEST.z + 0.3, size: perfect ? 2.8 : 1.5, color: bc })
      ring({ x: v3b.x, y: CHEST.y, z: CHEST.z, size: perfect ? 3.2 : 2.1, color: bc })
      sparks({ x: v3b.x, y: CHEST.y, z: CHEST.z + 0.2, count: perfect ? 110 : miss ? 12 : 48, speed: perfect ? 10 : 6, color: bc, life: perfect ? 0.85 : 0.6, dz: 2 })
    } else {
      ring({ x: hp.x, y: 0.42, z: hp.z, size: 3.6, color: col, ground: true, life: 760 })
      ring({ x: hp.x, y: 0.44, z: hp.z, size: 2.2, color: col, ground: true, life: 560, age: 90 })
      star({ x: hp.x, y: 2.5, z: hp.z, size: perfect ? 2.4 : 1.6, color: col })
      sparks({ x: hp.x, y: 1.0, z: hp.z, count: perfect ? 90 : 46, speed: 2.6, dy: 3.6, color: col, life: 1.0, spread: 1.3 })
      ring({ x: 0, y: CHEST.y, z: CHEST.z, size: 1.9, color: col, age: 0 })
    }
    if (p.style !== 'shove') reel = Math.max(reel, miss ? 0.12 : perfect ? 0.6 : 0.32)
  }
  let parryNo = 0
  function onParry() {
    parryNo += 1
    const h = heroes[env.mySeat()] || heroes[0]
    const x = h.home.x * 0.94, z = h.home.z - 0.85
    // 有專屬格擋動作時，火花落在劍身交擊處，不蓋住人
    const kn = BossCine.moveOf(kindAt(env.mySeat()), 'parry'), at = BossCine.moveOf(kindAt(env.mySeat()), 'parryAt'), bx = kn ? x + at[parryNo % 2][0] : x, by = kn ? at[parryNo % 2][1] : 1.75
    star({ x: bx, y: by, z, size: kn ? 1.9 : 2.5, life: kn ? 300 : 400 }); star({ x: bx, y: by, z, size: 1.4, rot: 0.785, life: 260 })
    ring({ x, y: 1.75, z: z - 0.1, size: 2.0, color: 0xffb52e, life: 380 })
    sparks({ x: bx, y: by, z, count: 90, speed: 8, color: 0xffb52e, life: 0.6, dz: -1.5, size: 0.022 })
    flash = 0.1; shake = 1; punch = 1; reactAll('Parry')
  }
  function onDodge(dir) { reactAll('Dodge', dir) }
  /** 落石或崩塌砸中霸王 */
  function onRubble(big) {
    ring({ x: 0, y: CHEST.y, z: CHEST.z, size: big ? 4 : 3, color: 0xffa050 })
    star({ x: 0, y: CHEST.y, z: CHEST.z + 0.3, size: 2.2, color: 0xffa050 })
    sparks({ x: 0, y: CHEST.y, z: CHEST.z + 0.2, count: 120, speed: 9, color: 0xffa050, life: 0.8, dz: 2, spread: 0.8 })
    reel = Math.max(reel, 0.8); shake = Math.max(shake, 1.3)
  }
  /** 出刀閃光：看到才是真刀 */
  function onGleam(i) {
    star({ x: i % 2 ? 1.5 : -1.5, y: 5.0, z: -3.6, size: 2.1, color: 0xff6a4a, life: 260, rot: 0.4 })
  }
  function onAftershock(lane) { ring({ x: BossCine.LANE_X[lane], y: 0.44, z: 0.8, size: 5.2, color: 0xff4a22, ground: true, life: 620 }) }
  function onHit() {
    const h = heroes[env.mySeat()] || heroes[0]
    ring({ x: h.home.x, y: 0.42, z: h.home.z - 0.4, size: 3.4, color: 0xff2a1c, ground: true })
    sparks({ x: h.home.x, y: 1.4, z: h.home.z - 0.4, count: 60, speed: 7, color: 0xff3a1e, dz: 2.5, life: 0.6 })
    shake = 1.25; reactAll('Hit')
  }
  // 只有自己：每個人面對的是不同站位的攻擊
  function reactAll(kind, dir) { const i = env.mySeat(); if (heroes[i]) heroReact[i] = { kind, t: 0, dir: dir || 1 } }
  function onCounterHit() {
    slash({ blade: true, x: 0, y: 2.95, z: -2.9, size: 4.6, rz: 0.72, color: 0xff9c1c, hot: 0xffe9ae, life: 900, sweep: 90, age: 85, body: 0.75, grow: 0.06 })
    slash({ blade: true, x: 0, y: 2.95, z: -2.8, size: 4.6, rz: -0.72, color: 0xff9c1c, hot: 0xffe9ae, life: 900, sweep: 90, age: 85, body: 0.75, grow: 0.06, flip: true })
    star({ x: 0, y: 2.95, z: -2.7, size: 2.4, rot: 0.785, life: 420 })
    ring({ x: 0, y: 2.95, z: -3.3, size: 5.2, color: 0xff9226, life: 900 }); ring({ x: 0, y: 0.45, z: -2.9, size: 6.0, color: 0xff8a2e, life: 1000, ground: true })
    sparks({ x: 0, y: 2.95, z: -3.0, count: 200, speed: 13, color: 0xffb52e, life: 1.1, size: 0.04, dz: 3, spread: 0.8 })
    flash = 0.26; shake = 1.8
  }

  /** 陣位跟著站位走。出招中的人由演出帶位，其他人滑步過去 */
  let camX = 0
  function stepHomes(dv, perfs) {
    for (let i = 0; i < heroes.length; i++) {
      const v = heroes[i]; if (!v.goal) continue
      const k = perfs.some((p) => p.hero === i && !p.abort) ? 1 : 1 - Math.exp(-dv * 0.007)
      v.home.x += (v.goal.x - v.home.x) * k; v.home.z += (v.goal.z - v.home.z) * k
    }
    const me = heroes[env.mySeat()] || heroes[0]
    camX += (me.home.x - camX) * (1 - Math.exp(-dv * 0.004)); out.camX = camX
  }
  const cam = { w: 0, pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 62, roll: 0 }
  const out = { sway: 1, camX: 0, camera(base) { return applyCamera(base) } }
  /**
   * 每幀更新。f: { dir, dDir, dVis, realDt（毫秒）, director, def（防守場次或 null）, defElapsed, defending, reduced, narrow, won }
   */
  function update(f) {
    uTime.value += f.dVis / 1000
    while (late.length) impactFx(late.shift())
    const dv = f.dVis, D = f.director, counter = D.counter(), red = f.reduced
    for (const m of slashes) if (m.userData.age !== -1 || m.visible) stepDelayed(m, dv, updateSlash)
    for (const m of rings) if (m.visible) updateRing(m, dv)
    for (const m of stars) if (m.visible) updateStar(m, dv)
    for (const m of beams) if (m.visible) updateStar(m, dv)
    for (const g of ghosts) {
      if (!g.visible) continue
      g.userData.age += dv; const k = g.userData.age / g.userData.life
      if (k >= 1) { g.visible = false; g.userData.age = -1 } else g.material.uniforms.uA.value = g.userData.a * (1 - k) * (1 - k)
    }

    // 英雄
    const perfs = D.perfs()
    stepHomes(dv, perfs)
    for (let i = 0; i < heroes.length; i++) {
      const v = heroes[i]; if (!v.group.visible) continue
      let pose = null
      if (counter) pose = BossCine.counterHero(counter.t, v.home, i, v.kind)
      else { for (const p of perfs) if (p.hero === i) pose = BossCine.heroPose(p, v.home) }
      let x = v.home.x, y = 0, z = v.home.z, lean = 0, roll = 0, clip = null, clipT = 0, snap = false
      const r = heroReact[i]
      if (pose) {
        x = pose.pos.x; y = pose.pos.y; z = pose.pos.z; lean = pose.lean; clip = pose.clip; clipT = pose.clipT; snap = pose.snap
        heroReact[i] = null
        if (pose.dash) trail(i, counter ? 0xffb347 : 0x6fb7ff, counter ? 60 : 75, 260)
      } else if (r) {
        r.t += dv
        const dur = r.kind === 'Dodge' ? 460 : r.kind === 'Parry' ? 420 : 520
        if (r.t >= dur) heroReact[i] = null
        else if (r.kind === 'Dodge') {
          const s = smooth(0, 120, r.t) * (1 - smooth(250, dur, r.t))
          x += r.dir * 1.25 * s; z += 0.3 * s; roll = -r.dir * 0.3 * s; clip = 'Dodge'; clipT = clamp(0.06 + r.t / 1000, 0.033, 0.5)
          if (r.t < 190) trail(i, 0x7cc4ff, 60, 380)
        } else if (r.kind === 'Parry') { const s = 1 - smooth(40, dur, r.t); z += 0.22 * s; const pc = BossCine.moveOf(v.kind, 'parry')
          if (pc) { clip = pc[parryNo % 2]; clipT = Math.min(0.5, BossCine.moveOf(v.kind, 'parryContact') + r.t / 1000) } else { clip = 'Parry'; clipT = clamp(0.167 + r.t / 1400, 0, 0.55) }
          snap = r.t < 30 }
        else { const s = smooth(0, 60, r.t) * (1 - smooth(150, dur, r.t)); z += 0.55 * s; lean = -0.22 * s; clip = 'Hit'; clipT = clamp(0.1 + r.t / 1000, 0, 0.6) }
      }
      v.group.position.set(x, 0.35 + y + (pose ? 0 : Math.sin(uTime.value * 2.8 + v.phase) * 0.012), z)
      // 倒地：往後躺下，被救起時站回來
      v.fall = clamp((v.fall || 0) + (v.downed && !pose ? dv / 520 : -dv / 420), 0, 1)
      if (v.fall > 0) {
        const e = smooth(0, 1, v.fall), dn = BossCine.moveOf(v.kind, 'down')
        if (dn) { clip = dn; clipT = BossCine.moveOf(v.kind, 'downEnd') * v.fall } else { lean = lerp(lean, -1.42, e); v.group.position.y += 0.16 * e; clip = 'Hit'; clipT = 0.13 }
      }
      // 沒有演出時擺起手式：選哪張牌就擺哪個架勢
      const stance = !clip && f.stance ? BossCine.stanceOf(v.kind, f.stance(i)) : null
      if (stance) { clip = stance; clipT = uTime.value % (BossCine.STANCE_LEN[stance] || 2) }
      v.group.rotation.set(lean, v.yaw, roll)
      if (v.shadow) v.shadow.position.y = 0.02 - y
      if (v.anim) v.anim.drive(clip, clipT, snap, !!stance)
    }

    // 霸王
    const D0 = f.def
    let rear = 0, bossClip = null, bossT = 0, bossSnap = false
    const bp = D0 ? BossCine.bossPose(f.defElapsed, D0.hits, D0.results, D0.at, D0.feintAt) : null
    if (bp) { rear = bp.rear; bossClip = bp.clip; bossT = bp.clipT; bossSnap = Math.abs(bp.lead) < 20 }
    for (let i = 0; i < waves.length; i++) {
      const m = waves[i]
      const w = D0 && i < D0.hits.length ? BossCine.waveAt(D0.hits[i] - f.defElapsed, D0.results[i]) : null
      m.visible = !!w
      if (!w) continue
      const st = (WAVE_STYLE[D0.id] || WAVE_STYLE.abyss_slash)[i] || { rz: 0, s: 2.4 }
      const u = m.material.uniforms
      m.position.set(lerp(0, BossCine.LANE_X[D0.lane] * 0.94, w.k), st.ground ? lerp(0.9, 0.35, Math.min(1, w.k)) : lerp(3.4, 1.35, Math.min(1, w.k)), lerp(-4.2, 1.05, w.k))
      m.rotation.set(st.ground ? -0.25 : 0, 0, st.rz); m.scale.setScalar(st.s * lerp(0.55, 1, Math.min(1, w.k)))
      u.uFade.value = w.fade; u.uSeed.value = i * 4.7
      if (w.k > 0.1 && w.k < 1 && dv > 0) sparks({ x: m.position.x, y: m.position.y, z: m.position.z, count: 2, speed: 2.5, color: 0xff3a1e, spread: st.s * 1.1, life: 0.4, size: 0.02 })
    }
    const cr = counter ? BossCine.counterReel(counter.t) : 0
    reel *= Math.exp(-dv * 0.0052)
    if (!bossClip) {
      let q = -1
      if (counter) { if (counter.hit) q = (counter.t - T.COUNTER_IMPACT) * 0.55 }
      else for (const p of perfs) if (p.impactT !== null && !p.abort && p.grade !== 'miss') q = Math.max(q, p.t - p.impactT)
      if (q >= 0 && q < 480) { bossClip = 'Hit'; bossT = clamp(0.12 + q / 1000, 0, 0.6); bossSnap = q < 30 }
    }
    const boss = env.getBossAnim(); if (boss) boss.drive(bossClip, bossT, bossSnap)
    sink = clamp(sink + (f.won ? dv / 1500 : -dv / 300), 0, 1)
    const sk = sink * sink
    stuck += ((f.stuck ? 1 : 0) - stuck) * (1 - Math.exp(-dv * 0.006))
    const st0 = stuck, strain = st0 * Math.sin(uTime.value * 9) * 0.025
    out.rear = rear
    bossGroup.position.set(0, -5.2 + Math.sin(uTime.value * 1.55) * 0.22 * (1 - sk) - sk * 11 - st0 * 1.5, -5.8 + st0 * 0.9 + rear * 0.9 - reel * 0.9 - cr * 1.7 - sk * 1.5)
    bossGroup.rotation.set(0.12 + rear * 0.14 - reel * 0.16 - cr * 0.3 - sk * 0.35 + st0 * 0.16, strain, cr * 0.05 + st0 * 0.09 * (f.stuckLane === 0 ? 1 : -1) + strain)

    // 鏡位
    const kd = 1 - Math.exp(-f.realDt * 0.007)
    defW += ((f.defending && !counter ? 1 : 0) - defW) * kd
    vig += ((counter ? 0.7 : f.defending ? 1 : 0) - vig) * kd
    let c = null, star = env.mySeat()
    const me = heroes[env.mySeat()] || heroes[0]
    if (counter) c = BossCine.counterCam(counter.t, me.home, f.narrow, env.mySeat(), f.pillarX)
    else for (const p of perfs) if (p.cam && !(f.menuOpen && !p.own)) { // 自己正在選招時，隊友出招不搶鏡頭
      // 出招當下就決定從哪側拍，石柱中途碎掉也不換邊
      if (p.camPillar === undefined) p.camPillar = f.pillarX
      star = p.hero
      c = BossCine.attackCam(p, heroes[p.hero].home, BossCine.heroPose(p, heroes[p.hero].home).pos, f.narrow, p.camPillar)
    }
    cam.w = c ? c.w : 0; out.shot = c && c.w ? c.id : ''; out.star = star
    if (c) { cam.pos.set(c.pos.x, c.pos.y, c.pos.z); cam.look.set(c.look.x, c.look.y, c.look.z); cam.fov = c.fov; cam.roll = c.roll }
    out.sway = 1 - Math.max(cam.w, defW * 0.55)
    ovU.uBar.value = counter ? BossCine.counterBars(counter.t) : 0
    ovU.uSpeed.value = c && c.speed && !red ? c.speed : 0
    ovU.uVig.value = vig
    flash *= Math.exp(-dv * 0.011); ovU.uFlash.value = red ? flash * 0.3 : flash
    shake *= Math.exp(-dv * 0.0075); punch *= Math.exp(-dv * 0.0085)
  }
  function stepDelayed(m, dt, fn) {
    // age < 0 且 visible：延後出場的第二刀
    if (m.userData.age < 0 && m.visible) { m.userData.age = Math.min(0.001, m.userData.age + dt); m.material.uniforms.uFade.value = 0; return }
    if (m.visible) fn(m, dt)
  }
  /** 刀光與衝擊環轉向鏡頭（只轉水平），側拍才不會變成薄片。要在相機定位之後呼叫 */
  function faceFx() {
    v3a.copy(camera.position); fxRoot.updateWorldMatrix(true, false); fxRoot.worldToLocal(v3a)
    for (const m of slashes) if (m.visible) m.rotation.y = m.userData.ry * 0.5 + Math.atan2(v3a.x - m.position.x, v3a.z - m.position.z)
    for (const m of rings) if (m.visible && !m.userData.ground) m.rotation.y = Math.atan2(v3a.x - m.position.x, v3a.z - m.position.z)
  }
  const basePos = new THREE.Vector3(), baseLook = new THREE.Vector3()
  /** base: { pos, look, fov }（世界座標）；反應期鏡位、演出鏡位、震動依序疊上去 */
  function applyCamera(base) {
    const red = env.reduced(), rigY = stageRig.position.y, dw = red ? 0 : defW, w = red ? 0 : cam.w
    basePos.copy(base.pos); baseLook.copy(base.look)
    v3a.set(0.25 + camX * 0.62, 0.95 + rigY, base.pos.z - 1.35 - (out.rear || 0) * 0.25); basePos.lerp(v3a, dw)
    v3a.set(camX * 0.2, 4.15 + rigY, -5.8); baseLook.lerp(v3a, dw)
    let fov = lerp(base.fov, base.fov - 3, dw)
    v3a.copy(cam.pos); v3a.y += rigY; basePos.lerp(v3a, w)
    v3a.copy(cam.look); v3a.y += rigY; baseLook.lerp(v3a, w)
    fov = lerp(fov, cam.fov, w)
    let roll = cam.roll * w
    if (!red) {
      const t = uTime.value * 1000, s = shake * 0.075
      basePos.x += Math.sin(t * 0.071) * s; basePos.y += Math.sin(t * 0.093 + 1.3) * s; roll += Math.sin(t * 0.059 + 0.6) * s * 0.14
      v3b.copy(baseLook).sub(basePos).normalize(); basePos.addScaledVector(v3b, punch * 0.75); fov -= punch * 3
    }
    if (out.debugCam) { const d = out.debugCam; basePos.set(d[0], d[1] + rigY, d[2]); baseLook.set(d[3], d[4] + rigY, d[5]); fov = d[6]; roll = 0 }
    camera.position.copy(basePos); camera.lookAt(baseLook); camera.rotateZ(roll)
    if (Math.abs(camera.fov - fov) > 0.001) { camera.fov = fov; camera.updateProjectionMatrix() }
    faceFx()
  }
  function cancel() {
    for (const m of slashes.concat(rings, stars, beams, waves, ghosts)) { m.visible = false; m.userData.age = -1 }
    for (let i = 0; i < heroReact.length; i++) heroReact[i] = null
    for (let i = 0; i < SN; i++) sMeta.setX(i, -100)
    sMeta.needsUpdate = true
    flash = 0; shake = 0; punch = 0; reel = 0; cam.w = 0
  }
  return Object.assign(out, {
    sunk: () => sink >= 0.9,
    update, cancel, warm, addHero, dropHero, onImpact, onParry, onDodge, onHit, onCounterHit, onRubble, onGleam, onAftershock, sparks,
    /** goals: [{ x, z, downed }]，instant 用於開局 */
    setHomes(goals, instant) {
      goals.forEach((g, i) => { const v = heroes[i]; if (!v || !g) return; v.goal = { x: g.x, z: g.z }; v.downed = !!g.downed; if (instant) { v.home.x = g.x; v.home.z = g.z; v.fall = 0 } })
    },
    renderOverlay() {
      if (ovU.uVig.value < 0.004 && ovU.uBar.value < 0.002 && ovU.uFlash.value < 0.004 && ovU.uSpeed.value < 0.004) return
      ovU.uAspect.value = camera.aspect; renderer.clearDepth(); renderer.render(ovScene, ovCam)
    },
  })
};
`

export const BOSS_CINE_JS = BOSS_CINE_CORE_JS + BOSS_CINE_STAGE_JS
