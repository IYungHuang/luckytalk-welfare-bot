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
    POST: 1050,             // 最後一下命中後到退回陣位
    ACK_WAIT: 2500,         // 等伺服器確認自己出招的上限
    PERFECT_FREEZE: 80,
    PARRY_FREEZE: 75,
    LAST_PARRY_FREEZE: 130, // 這一輪最後一刀，後面沒有要判定的了
    COUNTER_FREEZE: 90,
    BLOW_FREEZE: 50,        // 反擊第二拍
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
    steady: { clip: 'Slash', raise: 0.24, contact: 0.36, end: 1.1, beats: [0] },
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
    // beats：普攻每一下命中，距第一下的毫秒數（騎士、聖騎士與動作檔的接觸格一致；法師、弓手是彈道落點）
    // leap：命中時的離地高度，沒寫就用 MOVE_LEAP；back：原地施法命中後幾毫秒開始與結束退回陣位，要等定格的姿勢收完，才不會跪著往後滑
    0: movesOf({
      steady: { clip: 'Slash', raise: 0.24, contact: 0.36, end: 1.5, beats: [0, 250, 500] },
      power: { clip: 'Cleave', raise: 0.3, contact: 0.43, end: 1.5 },
      smash: { clip: 'Crush', raise: 0.42, contact: 0.54, end: 1.9, beats: [0, 480], leap: 0 },
      guard: { clip: 'Ward', raise: 0.3, contact: 0.48, end: 1.6, back: [740, 1030] },
      rally: { clip: 'Roar', raise: 0.28, contact: 0.4, end: 1.35, back: [620, 1000] },
      parryAt: [[-0.55, 2.25], [0.55, 2.25]],
    }),
    // 法師、弓手的 back 從最後一拍起算；tip 寫在招式裡的，優先於角色的
    1: movesOf({
      steady: { clip: 'Slash', raise: 0.24, contact: 0.36, end: 1.1, beats: [0, 130, 260] },
      power: { clip: 'Cleave', raise: 0.3, contact: 0.43, end: 1.4, back: [480, 880], tip: ['HandL', 0.16] },
      smash: { clip: 'Crush', raise: 0.42, contact: 0.54, end: 1.8, beats: [0, 250, 500], back: [370, 760] },
      guard: { clip: 'Ward', raise: 0.3, contact: 0.48, end: 1.55, back: [650, 1000] },
      rally: { clip: 'Call', raise: 0.28, contact: 0.4, end: 1.75, beats: [0, 480], back: [490, 900] },
      parryAt: [[-0.25, 2.1], [0.15, 2.0]], tip: ['HandR', 0.5],
    }),
    2: movesOf({
      steady: { clip: 'Slash', raise: 0.24, contact: 0.36, end: 1.1, beats: [0, 90, 180] },
      power: { clip: 'Cleave', raise: 0.3, contact: 0.43, end: 1.45, back: [570, 960] },
      smash: { clip: 'Crush', raise: 0.42, contact: 0.54, end: 1.85, beats: [0, 250, 500], back: [420, 800] },
      guard: { clip: 'Ward', raise: 0.3, contact: 0.48, end: 1.55, back: [670, 1010] },
      rally: { clip: 'Flare', raise: 0.28, contact: 0.4, end: 1.75, beats: [0, 480], back: [490, 900] },
      parryAt: [[-0.45, 2.0], [0.2, 1.95]], tip: ['HandL', 0.16],
    }),
    3: movesOf({
      steady: { clip: 'Slash', raise: 0.24, contact: 0.36, end: 1.5, beats: [0, 400] },
      power: { clip: 'Cleave', raise: 0.3, contact: 0.43, end: 1.45, leap: 0, tip: ['HandR', 0.62] },
      smash: { clip: 'Crush', raise: 0.42, contact: 0.54, end: 1.55, leap: 0 },
      guard: { clip: 'Ward', raise: 0.3, contact: 0.48, end: 1.55, back: [680, 1020] },
      rally: { clip: 'Oath', raise: 0.28, contact: 0.4, end: 1.85, beats: [0, 250, 500], back: [560, 940] },
      parryAt: [[-0.4, 1.95], [0.08, 1.95]],
    }),
  }
  // 沒有專屬動作的模型（或舊快取）退回通用動作，不可停在 Idle
  const CLIP_FALLBACK = { Slash: 'Attack', Cleave: 'Attack', Crush: 'Attack', Ram: 'Attack', Counter: 'Attack', Ward: 'Cast', Roar: 'Cast', Call: 'Cast', Flare: 'Cast', Oath: 'Cast', ParryA: 'Parry', ParryB: 'Parry', Down: 'Hit' }
  const STANCE_LEN = { ReadyDefend: 1.4 }
  function moveOf(kind, act) { return (MOVES[kind] && MOVES[kind][act]) || null }
  /** 座位（p.hero）與角色（p.kind）是兩回事：同一角色可以重複上場 */
  function kindOf(p) { return p.kind === undefined ? p.hero : p.kind }
  function stanceOf(hero, kind) { const m = moveOf(hero, 'stance'); return (m && m[kind]) || null }
  /** 蓄力 → 停住 → 命中前開始揮下，k 為 0..1 的出招進度 */
  function swingT(m, k) { return k < 0.84 ? lerp(0, m.raise, smooth(0.04, 0.66, k)) : lerp(m.raise, m.contact - 0.015, (k - 0.84) / 0.16) }

  // ── 進攻按法 ──  依角色與招式各有一種；還沒設計的招式共用單擊
  // tap：在每一拍按下；charge：按住，三顆亮起後放開，過熱降一級；draw：按住拉弓，滿弦瞬間放開，拉過頭就失手
  // end：最晚何時收場；loose：放開到命中的時間
  const TAP = { type: 'tap', beats: [T.QTE_TARGET], perfect: 115, good: 230, end: 1050 }
  const PATTERNS = [
    {
      steady: { type: 'tap', beats: [760, 1010, 1260], perfect: 75, good: 122, end: 1385 },
      // 斷空斬：按住把劍舉過頭，滿了就放；鐵壁與戰吼的效果不看按得準不準，判定放寬
      power: { type: 'draw', full: 720, perfect: 95, good: 210, end: 1200, loose: 110 },
      smash: { type: 'tap', beats: [760, 1240], perfect: 100, good: 200, end: 1440 },
      guard: { type: 'tap', beats: [760], perfect: 150, good: 280, end: 1050 },
      rally: { type: 'charge', steps: [200, 400, 600], over: 1500, end: 1900, loose: 120 },
    },
    // 四個角色都一樣：五招用五種不同的按法（單擊、兩拍、三拍、按到滿、三段蓄力）
    {
      steady: { type: 'charge', steps: [260, 520, 780], over: 1250, end: 1800, loose: 120 },
      power: { type: 'draw', full: 760, perfect: 95, good: 205, end: 1250, loose: 110 },
      smash: { type: 'tap', beats: [760, 1010, 1260], perfect: 80, good: 124, end: 1390 },
      guard: { type: 'tap', beats: [760], perfect: 150, good: 280, end: 1050 },
      rally: { type: 'tap', beats: [760, 1240], perfect: 140, good: 235, end: 1480 },
    },
    {
      steady: { type: 'draw', full: 820, perfect: 80, good: 190, end: 1200, loose: 50 },
      power: { type: 'charge', steps: [300, 600, 900], over: 1300, end: 1900, loose: 60 },
      smash: { type: 'tap', beats: [760, 1010, 1260], perfect: 80, good: 124, end: 1390 },
      guard: { type: 'tap', beats: [760], perfect: 150, good: 280, end: 1050 },
      rally: { type: 'tap', beats: [760, 1240], perfect: 140, good: 235, end: 1480 },
    },
    {
      steady: { type: 'tap', beats: [760, 1160], perfect: 100, good: 195, end: 1360 },
      power: { type: 'charge', steps: [280, 560, 840], over: 1350, end: 1900, loose: 120 },
      smash: { type: 'tap', beats: [1000], perfect: 90, good: 190, end: 1200 },
      guard: { type: 'draw', full: 700, perfect: 170, good: 330, end: 1400, loose: 120 },
      rally: { type: 'tap', beats: [760, 1010, 1260], perfect: 105, good: 125, end: 1390 },
    },
  ]
  const HOLD_MIN = 180 // 比這更短的按住當成誤觸，重新等玩家按住
  function patternOf(kind, card) { return (PATTERNS[kind] && PATTERNS[kind][card]) || TAP }
  /** 每一下配給最近的拍子，一拍只認第一次按下，連打沒有好處 */
  function judgeTaps(pat, presses) {
    const out = pat.beats.map(() => null), reach = pat.beats.length > 1 ? (pat.beats[1] - pat.beats[0]) / 2 : Infinity
    for (const at of presses) {
      let i = 0
      pat.beats.forEach((b, n) => { if (Math.abs(at - b) < Math.abs(at - pat.beats[i])) i = n })
      const d = Math.abs(at - pat.beats[i])
      if (out[i] === null && d <= reach) out[i] = d <= pat.perfect ? 'perfect' : d <= pat.good ? 'good' : 'miss'
    }
    return out
  }
  function judgeHold(pat, held) {
    if (pat.type === 'charge') return held < pat.steps[1] ? 'miss' : held < pat.steps[2] || held > pat.over ? 'good' : 'perfect'
    const d = Math.abs(held - pat.full); return d <= pat.perfect ? 'perfect' : d <= pat.good ? 'good' : 'miss'
  }
  /** 多拍合成一個等第交給伺服器：全對（騎士容一拍稍偏）才算完美 */
  function totalGrade(grades) {
    const k = grades.reduce((s, g) => s + (g === 'perfect' ? 2 : g === 'good' ? 1 : 0), 0) / (grades.length * 2)
    return k >= 0.8 ? 'perfect' : k >= 0.3 ? 'good' : 'miss'
  }
  function beatsOf(p) { const m = moveOf(kindOf(p), p.card); return (m && m.beats) || [0] }
  function lastBeat(p) { const b = beatsOf(p); return b[b.length - 1] }
  /** 第 i 拍還有幾毫秒命中；按住型還沒放開時是無限遠 */
  function moteLeft(p, i) {
    const b = beatsOf(p)[i]; if (p.impactT !== null) return b - (p.t - p.impactT)
    if (!p.own) return T.REMOTE_WINDUP - p.t + b
    const pat = patternOf(kindOf(p), p.card); if (pat.type === 'tap') return pat.beats[0] - p.t + b
    return p.loose === null || p.loose === undefined ? Infinity : pat.loose - (p.t - p.loose) + b
  }
  /** 蓄力總長（毫秒）與目前進度 0..1；按住型在放開前停在蓄滿 */
  function windOf(p) {
    if (!p.own) return { full: T.REMOTE_WINDUP, k: clamp(p.t / T.REMOTE_WINDUP, 0, 1) }
    const pat = patternOf(kindOf(p), p.card)
    if (pat.type === 'tap') return { full: pat.beats[0], k: clamp(p.t / pat.beats[0], 0, 1) }
    const full = pat.type === 'charge' ? pat.steps[2] : pat.full, pull = (t) => 0.84 * clamp(t / full, 0, 1)
    if (p.loose === undefined || p.loose === null) return { full, k: pull(p.t) }
    return { full, k: lerp(pull(p.loose), 1, clamp((p.t - p.loose) / pat.loose, 0, 1)) }
  }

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
        const kind = kindAt(hero), p = { id: nextId++, hero, kind, own: true, cam: true, style: styleFor(kind, card), card, from: from || null, grade: null, grades: null, t: 0, impactT: null, loose: null, live: false, beatNo: 1, act: null, abort: false }
        perfs.push(p)
        return p
      },
      /** 最後一擊已打到、餘韻也過了 → 可以開始倒下 */
      settled() {
        if (waiting.length) return false
        if (counter) return counter.hit && counter.t >= T.COUNTER_IMPACT + 450
        return perfs.every((p) => p.impactT !== null && !p.live && p.t - p.impactT >= 420 + lastBeat(p))
      },
      /** 進攻 QTE 期間以真實時間推進，確保光環與衝刺同步 */
      syncOwn(elapsedMs) { const p = d.own(); if (p && (p.impactT === null || p.live)) p.t = elapsedMs },
      /** live：後面還有拍子要判定，先不頓幀，時間繼續跟著真實時鐘 */
      impactOwn(grade, live) { const p = d.own(); if (p && p.impactT === null) { p.live = !!live; impact(p, grade) } },
      /** 按住型放開的瞬間 */
      looseOwn() { const p = d.own(); if (p && p.loose === null) p.loose = p.t },
      gradeOwn(grades) { const p = d.own(); if (p) p.grades = grades },
      /** 最後一拍判完 */
      finishOwn(grade) {
        const p = d.own(); if (!p || !p.live) return
        p.live = false; p.grade = grade
        if (grade === 'perfect' && p.cam) clock.freeze(T.PERFECT_FREEZE)
      },
      abortOwn() {
        const p = d.own()
        // 已打出去才被退回：不再等伺服器確認
        if (p) { p.live = false; p.act = p.act || {} }
        if (p && p.impactT === null) { p.abort = true; p.cam = false; p.impactT = p.t }
      },
      /** 伺服器確認的出招。自己的併入既有演出，隊友的另開一段 */
      action(act, hero, mine, from) {
        if (!d.enabled) { if (h.onImpact) h.onImpact(null, act); return }
        const roll = act.roll || {}
        if (mine) {
          const p = d.own()
          if (p && !p.act) {
            p.act = act; p.live = false
            if (p.impactT === null) impact(p, roll.qte || 'good')
            return
          }
        }
        if (counter) { waiting.push({ act, hero, mine, from }); return }
        const cam = !perfs.some((p) => p.cam), kind = kindAt(hero)
        perfs.push({ id: nextId++, hero, kind, own: false, cam, style: styleFor(kind, roll.card), card: roll.card, from: from || null, grade: null, t: 0, impactT: null, beatNo: 1, act, abort: false })
      },
      startCounter() {
        if (!d.enabled) { if (h.onCounterHit) h.onCounterHit(); return }
        d.finishPerfs()
        clock.clear()
        counter = { t: 0, hit: false, beatNo: 1, beats: [0] }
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
            if (!p.live) p.t += dt
            const q = p.t - p.impactT, beats = beatsOf(p)
            while (!p.abort && p.beatNo < beats.length && q >= beats[p.beatNo]) { const i = p.beatNo++; if (h.onBeat) h.onBeat(p, i) }
            // 伺服器還沒確認自己的出招：先留著，免得晚到的結果又演一次
            const wait = p.own && !p.act && !p.abort ? T.ACK_WAIT : 0
            if (!p.live && q >= T.POST + lastBeat(p) + wait) perfs = perfs.filter((x) => x !== p)
          }
        }
        if (counter) {
          counter.t += dt
          if (!counter.hit && counter.t >= T.COUNTER_IMPACT) {
            counter.t = T.COUNTER_IMPACT; counter.hit = true
            if (h.counterBeats) counter.beats = h.counterBeats()
            clock.freeze(T.COUNTER_FREEZE)
            if (h.onCounterHit) h.onCounterHit()
          }
          while (counter.hit && counter.beatNo < counter.beats.length && counter.t >= T.COUNTER_IMPACT + counter.beats[counter.beatNo]) {
            const i = counter.beatNo++
            clock.freeze(T.BLOW_FREEZE)
            if (h.onCounterBeat) h.onCounterBeat(i)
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
      if (grade === 'perfect' && p.cam && !p.live) clock.freeze(T.PERFECT_FREEZE)
      if (h.onImpact) h.onImpact(p, p.act)
    }
    return d
  }

  // ── 時間軸取樣（stageRig 座標；英雄位移相對於自己的陣位）──
  const CONTACT_Z = -2.75
  const MOVE_LEAP = 0.75 // 專屬動作的騰空高度：太高收招會掉出鏡頭
  function heroContact(home, style) {
    if (style === 'shove') return { x: lerp(home.x, pillarX(laneOf(home.x)), 0.5), y: 0, z: 1.2 }
    if (style === 'ranged') return { x: home.x * 0.92, y: 0, z: home.z - 0.55 }
    if (style === 'support') return { x: home.x * 0.8, y: 0, z: home.z - 1.0 }
    return { x: home.x * 0.45, y: 1.55, z: CONTACT_Z }
  }
  function windupPos(home, c, k, melee) {
    if (!melee) { const e = smooth(0, 0.55, k); return { x: lerp(home.x, c.x, e), y: 0, z: lerp(home.z, c.z, e) } }
    const back = smooth(0, 0.18, k) * (1 - smooth(0.18, 0.4, k)) * 0.3
    const e = smooth(0.2, 1, k)
    return { x: lerp(home.x, c.x, e), y: c.y * smooth(0.55, 1, k), z: lerp(home.z, c.z, e) + back }
  }
  /** 專屬動作的近戰：落地、把收招演完，再滑回陣位 */
  function recoverHeavy(home, c, q, last) {
    const e = smooth(620, 1030, q - (last || 0))
    return { x: lerp(c.x, home.x, e), y: c.y * (1 - smooth(30, 230, q)), z: lerp(c.z, home.z, e) }
  }
  function recoverPos(home, c, q, melee, back) {
    if (!melee) { const e = smooth(back ? back[0] : 480, back ? back[1] : 980, q); return { x: lerp(c.x, home.x, e), y: 0, z: lerp(c.z, home.z, e) } }
    const e = smooth(400, 960, q)
    const hop = Math.sin(clamp((q - 400) / 560, 0, 1) * Math.PI) * 0.55
    return { x: lerp(c.x, home.x, e), y: c.y * (1 - smooth(110, 400, q)) + hop, z: lerp(c.z, home.z, e) }
  }
  /** 英雄位置與動作；p 為 perf，home 為陣位 */
  function heroPose(p, home) {
    const melee = p.style === 'melee'
    const mv = moveOf(kindOf(p), p.card), body = mv ? 0.3 : 1 // 專屬動作自帶身體前傾
    const c = heroContact(home, p.style), start = p.from || home
    if (mv && melee) c.y = mv.leap === undefined ? MOVE_LEAP : mv.leap
    const last = lastBeat(p), clip = mv ? mv.clip : p.style === 'support' ? 'Cast' : 'Attack'
    const raise = clip === 'Attack' ? 0.233 : 0.3, contact = clip === 'Attack' ? 0.433 : 0.36
    if (p.impactT === null) {
      const k = windOf(p).k
      const pos = windupPos(start, c, k, melee)
      return { pos, clip, clipT: mv ? swingT(mv, k) : lerp(0.033, raise, smooth(0.1, 0.75, k)), lean: body * (melee ? smooth(0.15, 0.5, k) * 0.42 : p.style === 'shove' ? smooth(0.4, 0.9, k) * 0.3 : 0), snap: false, dash: (melee || !!p.from) && k > 0.12 && k < 0.98 }
    }
    const q = p.t - p.impactT, hitK = windOf(Object.assign({}, p, { t: p.impactT })).k
    if (p.abort) {
      const from = windupPos(start, c, hitK, melee), e = smooth(0, 420, q)
      return { pos: { x: lerp(from.x, home.x, e), y: from.y * (1 - e), z: lerp(from.z, home.z, e) }, clip: null, clipT: 0, lean: 0, snap: false, dash: false }
    }
    // 提早按（含失誤）時從當下位置 60ms 內補到接觸點
    const from = windupPos(start, c, hitK, melee)
    const land = mv && melee ? recoverHeavy(home, c, q, last) : recoverPos(home, c, melee ? q : q - last, melee, mv && mv.back), snapK = smooth(0, 60, q + 20)
    return {
      pos: { x: lerp(from.x, land.x, snapK), y: lerp(from.y, land.y, snapK), z: lerp(from.z, land.z, snapK) },
      clip: q < (mv ? (mv.end - mv.contact) * 1000 : 760) ? clip : null, clipT: mv ? Math.min(mv.end, mv.contact + q / 1000) : Math.min(0.8, contact + q * 0.0006),
      lean: melee ? body * ( 0.3 * (1 - smooth(60, 380, q)) - 0.16 * Math.sin(clamp((q - 400) / 560, 0, 1) * Math.PI)) : 0,
      snap: q < 40, dash: melee && (mv ? q > 660 + last && q < 960 + last : q > 430 && q < 800),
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
  /** 由機位與構圖反推視線：讓 anchor 落在畫面的 n（-1..1） */
  function frame(pos, anchor, n, fov, aspect) {
    const tv = Math.tan(fov * Math.PI / 360), dx = anchor.x - pos.x, dy = anchor.y - pos.y, dz = anchor.z - pos.z
    let yaw = Math.atan2(dx, -dz), pit = Math.atan2(dy, Math.hypot(dx, dz)), look = null
    for (let i = 0; i < 9; i++) {
      look = { x: pos.x + Math.sin(yaw) * Math.cos(pit) * 10, y: pos.y + Math.sin(pit) * 10, z: pos.z - Math.cos(yaw) * Math.cos(pit) * 10 }
      if (i === 8) break
      const s = project({ pos, look, fov }, anchor, aspect)
      yaw += (s.x - n[0]) * tv * aspect * 0.9 / Math.max(0.4, Math.cos(pit)); pit = clamp(pit + (s.y - n[1]) * tv * 0.9, -1.2, 1.2)
    }
    return look
  }
  function segDist(a, b, p) {
    const dx = b.x - a.x, dz = b.z - a.z, k = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz), 0, 1)
    return Math.hypot(a.x + dx * k - p.x, a.z + dz * k - p.z)
  }
  /**
   * 選招鏡位：側後 3/4，英雄在一側、霸王連頭在另一側。blocks：[{x, z, r}] 石柱與隊友。
   * dir：霸王與選單展開的方向（1＝畫面右側）
   */
  function menuCam(home, aspect) {
    // 英雄固定在左、霸王在右；擋到的隊友與石柱由畫面淡出，不換邊
    const narrow = aspect < 1.05, side = home.x < -1 ? -1 : home.x > 1 ? 1 : 0
    const az = narrow ? [160, 148, 128][side + 1] : [128, 118, 124][side + 1], fov = narrow ? 72 : 56
    const pos = around({ x: home.x, y: 0.35, z: home.z }, az, narrow ? 3.5 : 3.6, 0.5, 1); pos.x = Math.min(pos.x, 4.9)
    return { pos, look: frame(pos, { x: home.x, y: 1.55, z: home.z }, narrow ? [-0.46, 0.05] : [-0.5, -0.25], fov, aspect), fov, roll: 0, dir: 1 }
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
  // ── 逐招分鏡：TAKES[角色][招式]，沒列的招式走 SHOTS ──  英雄在左、霸王在右，機位都在 +x 側
  // 每顆鏡頭是一串關鍵格，at：'k'＝蓄力進度、'q'＝最後一下命中後的毫秒；同一顆鏡頭內機位在世界座標裡連續移動
  // az／azN：方位（寬／窄螢幕），d 距離，y 高度，n 英雄胸口在畫面的位置，follow：跟著人走的比例（0＝釘在命中點），party：命中後隊友也入鏡，r：右路往側面收的比例（預設 0.45；越大越能避開霸王甩出的手）
  const TAKES = {
    // 騎士：一鏡到底，側面跟著衝，三刀打完才推近
    0: { steady: [{ id: 'a', until: null, keys: [
      { at: ['k', 0], az: 58, azN: 44, d: 2.4, y: 0.7, fov: 46, n: [-0.3, -0.1] },
      { at: ['k', 0.74], az: 110, azN: 126, d: 3.8, y: 0.3, fov: 60, n: [-0.46, -0.42] },
      { at: ['q', 130], az: 110, azN: 126, d: 3.7, y: 0.3, fov: 59, n: [-0.46, -0.4] },
      { at: ['q', 620], az: 100, azN: 112, d: 2.9, y: 0.6, fov: 50, n: [-0.4, -0.18] },
    ] }],
    // 斷空斬：低角度仰拍舉劍，切到側面停住不動，劈下後才推近
    power: [{ id: 'a', until: 0.4, keys: [
      { at: ['k', 0], az: 36, azN: 30, d: 2.7, y: 0.25, fov: 52, n: [-0.26, -0.3] },
      { at: ['k', 0.4], az: 28, azN: 24, d: 2.5, y: 0.05, fov: 54, n: [-0.26, -0.36] },
    ] }, { id: 'b', until: null, keys: [
      { at: ['k', 0.4], az: 104, azN: 122, r: 0.5, d: 4.1, y: 0.2, fov: 62, n: [-0.46, -0.5] },
      { at: ['q', 160], az: 106, azN: 122, r: 0.95, d: 4.0, y: 0.2, fov: 62, n: [-0.44, -0.42] },
      { at: ['q', 620], az: 74, azN: 78, d: 2.9, y: 0.35, fov: 52, n: [-0.38, -0.12] },
    ] }],
    // 旋身碎擊：正面看他沉身，切到低位側面跟著掃，第二下砸地後停在腳邊
    smash: [{ id: 'a', until: 0.46, open: [{ az: 60, azN: 52, d: 2.3, y: 0.55, fov: 52, n: [-0.3, -0.12] }, { az: 64, azN: 56, d: 2.15, y: 0.4, fov: 52, n: [-0.3, -0.14] }], keys: [
      { at: ['k', 0], az: 56, azN: 52, d: 2.7, y: 0.55, fov: 48, n: [-0.3, -0.12] },
      { at: ['k', 0.46], az: 60, azN: 56, d: 2.4, y: 0.3, fov: 48, n: [-0.3, -0.16] },
    ] }, { id: 'b', until: null, keys: [
      { at: ['k', 0.46], az: 116, azN: 132, r: 0.75, d: 3.9, y: 0.1, fov: 60, n: [-0.46, -0.44] },
      { at: ['q', 120], az: 108, azN: 122, r: 1.1, d: 3.7, y: 0.1, fov: 62, n: [-0.42, -0.42] },
      { at: ['q', 640], az: 78, azN: 84, d: 3.0, y: 0.2, fov: 54, n: [-0.38, -0.2] },
    ] }],
    // 鐵壁：近看劍尖落地，落地後一路後拉，把身後的隊伍收進來
    guard: [{ id: 'a', until: null, party: true, keys: [
      { at: ['k', 0], az: 34, azN: 28, d: 2.6, y: 0.7, fov: 46, n: [-0.24, -0.14] },
      { at: ['q', 0], az: 28, azN: 24, d: 2.4, y: 0.3, fov: 48, n: [-0.2, -0.2] },
      { at: ['q', 620], az: 44, azN: 34, d: 4.5, y: 1.0, fov: 54, n: [-0.12, -0.3] },
    ] }],
    // 戰吼：貼地仰拍吸氣，舉劍瞬間鏡頭彈開，隊伍一起入鏡
    rally: [{ id: 'a', until: null, party: true, keys: [
      { at: ['k', 0], az: 26, azN: 22, d: 2.5, y: 0.3, fov: 48, n: [-0.18, -0.2] },
      { at: ['k', 0.84], az: 18, azN: 16, d: 2.2, y: 0.05, fov: 50, n: [-0.14, -0.3] },
      { at: ['q', 260], az: 16, azN: 14, d: 3.7, y: 0.2, fov: 58, n: [-0.06, -0.34] },
      { at: ['q', 800], az: 10, azN: 10, d: 4.0, y: 0.35, fov: 58, n: [-0.04, -0.34] },
    ] }] },
    // 法師：慢慢靠近聚光的手，切到身後看光飛出去
    1: { steady: [{ id: 'a', until: 0.46, keys: [
      { at: ['k', 0], az: 40, azN: 36, d: 2.8, y: 0.9, fov: 46, n: [-0.28, -0.12] },
      { at: ['k', 0.46], az: 48, azN: 42, d: 2.5, y: 0.8, fov: 44, n: [-0.28, -0.1] },
    ] }, { id: 'b', until: null, keys: [
      { at: ['k', 0.46], az: 124, azN: 148, d: 3.5, y: 0.5, fov: 56, n: [-0.5, -0.32] },
      { at: ['q', 0], az: 122, azN: 146, d: 3.35, y: 0.45, fov: 60, n: [-0.5, -0.34] },
      { at: ['q', 420], az: 122, azN: 122, d: 3.0, y: 0.6, fov: 54, n: [-0.48, -0.28] },
    ] }],
    // 指星：仰拍舉到天上的手指，切到肩後看光束貫穿
    power: [{ id: 'a', until: 0.5, open: [{ az: 48, azN: 42, d: 2.3, y: 0.4, fov: 52, n: [-0.28, -0.14] }, { az: 52, azN: 46, d: 2.15, y: 0.2, fov: 52, n: [-0.28, -0.18] }], keys: [
      { at: ['k', 0], az: 52, azN: 44, d: 2.8, y: 0.4, fov: 50, n: [-0.26, -0.24] },
      { at: ['k', 0.5], az: 44, azN: 38, d: 2.4, y: 0.15, fov: 54, n: [-0.26, -0.4] },
    ] }, { id: 'b', until: null, keys: [
      { at: ['k', 0.5], az: 116, azN: 140, d: 3.7, y: 0.4, fov: 60, n: [-0.5, -0.36] },
      { at: ['q', 60], az: 114, azN: 138, d: 3.5, y: 0.4, fov: 62, n: [-0.5, -0.36] },
      { at: ['q', 560], az: 106, azN: 122, d: 3.0, y: 0.5, fov: 54, n: [-0.46, -0.26] },
    ] }],
    // 天墜：壓低仰拍，留出整片天空給隕石
    smash: [{ id: 'a', until: 0.42, keys: [
      { at: ['k', 0], az: 40, azN: 34, d: 3.1, y: 0.2, fov: 54, n: [-0.26, -0.3] },
      { at: ['k', 0.42], az: 34, azN: 30, d: 2.9, y: 0.05, fov: 56, n: [-0.26, -0.36] },
    ] }, { id: 'b', until: null, keys: [
      { at: ['k', 0.42], az: 128, azN: 146, d: 4.2, y: 0.1, fov: 66, n: [-0.5, -0.5] },
      { at: ['q', 60], az: 124, azN: 136, d: 4.0, y: 0.1, fov: 67, n: [-0.5, -0.5] },
      { at: ['q', 620], az: 104, azN: 102, d: 3.3, y: 0.25, fov: 58, n: [-0.48, -0.36] },
    ] }],
    // 冰霜緩刀：近看杖落地，再拉開看寒氣鋪向隊伍
    guard: [{ id: 'a', until: null, party: true, keys: [
      { at: ['k', 0], az: 38, azN: 32, d: 2.8, y: 0.6, fov: 48, n: [-0.24, -0.14] },
      { at: ['q', 0], az: 40, azN: 34, d: 2.6, y: 0.35, fov: 50, n: [-0.24, -0.2] },
      { at: ['q', 620], az: 50, azN: 40, d: 4.3, y: 1.2, fov: 56, n: [-0.18, -0.3] },
    ] }],
    // 祈喚：跟著她俯身、再跟著她起身仰望
    rally: [{ id: 'a', until: null, party: true, keys: [
      { at: ['k', 0], az: 40, azN: 32, d: 2.7, y: 0.7, fov: 48, n: [-0.22, -0.1] },
      { at: ['k', 0.86], az: 36, azN: 30, d: 2.5, y: 0.45, fov: 48, n: [-0.22, -0.14] },
      { at: ['q', 120], az: 26, azN: 22, d: 3.4, y: 0.1, fov: 58, n: [-0.12, -0.36] },
      { at: ['q', 700], az: 18, azN: 16, d: 4.0, y: 0.3, fov: 58, n: [-0.08, -0.34] },
    ] }] },
    // 弓手：近側面長鏡頭，靜止；放箭瞬間鏡頭收緊
    2: { steady: [{ id: 'a', until: 0.46, keys: [
      { at: ['k', 0], az: 80, azN: 66, d: 2.9, y: 1.1, fov: 42, n: [-0.36, -0.08] },
      { at: ['k', 0.46], az: 76, azN: 62, d: 2.65, y: 1.05, fov: 40, n: [-0.34, -0.08] },
    ] }, { id: 'b', until: null, keys: [
      { at: ['k', 0.46], az: 146, azN: 158, d: 3.0, y: 0.9, fov: 60, n: [-0.52, -0.32] },
      { at: ['q', -180], az: 146, azN: 158, d: 3.0, y: 0.9, fov: 60, n: [-0.52, -0.32] },
      { at: ['q', -40], az: 146, azN: 158, d: 2.95, y: 0.9, fov: 50, n: [-0.5, -0.3] },
      { at: ['q', 700], az: 148, azN: 159, d: 2.8, y: 0.9, fov: 52, n: [-0.5, -0.28] },
    ] }],
    // 滿弦：貼近拉弓的手，慢慢推近；放箭切到箭後方
    power: [{ id: 'a', until: 0.62, open: [{ az: 48, azN: 42, d: 2.3, y: 0.5, fov: 52, n: [-0.28, -0.14] }, { az: 52, azN: 46, d: 2.15, y: 0.5, fov: 52, n: [-0.28, -0.18] }], keys: [
      { at: ['k', 0], az: 72, azN: 60, d: 2.9, y: 0.5, fov: 44, n: [-0.32, -0.1] },
      { at: ['k', 0.62], az: 58, azN: 50, d: 2.1, y: 0.6, fov: 42, n: [-0.26, -0.06] },
    ] }, { id: 'b', until: null, keys: [
      { at: ['k', 0.62], az: 132, azN: 150, d: 3.4, y: 0.25, fov: 60, n: [-0.52, -0.42] },
      { at: ['q', 40], az: 128, azN: 146, d: 3.6, y: 0.25, fov: 64, n: [-0.52, -0.42] },
      { at: ['q', 600], az: 118, azN: 130, d: 3.0, y: 0.35, fov: 54, n: [-0.48, -0.3] },
    ] }],
    // 迴旋躍射：低處等他跳起，三箭都在同一顆鏡頭裡，跟著他落地
    smash: [{ id: 'a', until: 0.34, open: [{ az: 48, azN: 42, d: 2.3, y: 0.4, fov: 52, n: [-0.28, -0.14] }, { az: 52, azN: 46, d: 2.15, y: 0.3, fov: 52, n: [-0.28, -0.18] }], keys: [
      { at: ['k', 0], az: 62, azN: 52, d: 3.0, y: 0.4, fov: 50, n: [-0.3, -0.2] },
      { at: ['k', 0.34], az: 60, azN: 50, d: 2.9, y: 0.2, fov: 52, n: [-0.3, -0.26] },
    ] }, { id: 'b', until: null, keys: [
      { at: ['k', 0.34], az: 112, azN: 136, d: 4.3, y: 0.05, fov: 64, n: [-0.5, -0.36] },
      { at: ['q', 60], az: 118, azN: 140, d: 4.0, y: 0.1, fov: 64, n: [-0.5, -0.4] },
      { at: ['q', 560], az: 102, azN: 104, d: 3.1, y: 0.3, fov: 54, n: [-0.46, -0.28] },
    ] }],
    // 煙幕：俯看箭釘地面，煙起之後拉開
    guard: [{ id: 'a', until: null, party: true, open: [{ az: 48, azN: 42, d: 2.3, y: 0.8, fov: 52, n: [-0.28, -0.14] }, { az: 52, azN: 46, d: 2.15, y: 0.7, fov: 52, n: [-0.28, -0.18] }], keys: [
      { at: ['k', 0], az: 56, azN: 46, d: 2.8, y: 0.9, fov: 48, n: [-0.26, -0.1] },
      { at: ['q', 0], az: 50, azN: 42, d: 2.8, y: 0.8, fov: 50, n: [-0.26, -0.1] },
      { at: ['q', 620], az: 48, azN: 38, d: 4.4, y: 0.6, fov: 56, n: [-0.18, -0.28] },
    ] }],
    // 信號箭：仰拍，箭升空時鏡頭跟著抬，炸開時隊伍在下方
    rally: [{ id: 'a', until: null, party: true, keys: [
      { at: ['k', 0], az: 46, azN: 38, d: 2.8, y: 0.5, fov: 50, n: [-0.24, -0.22] },
      { at: ['k', 0.86], az: 36, azN: 30, d: 2.7, y: 0.1, fov: 56, n: [-0.2, -0.42] },
      { at: ['q', 0], az: 28, azN: 24, d: 3.8, y: 0.05, fov: 64, n: [-0.12, -0.52] },
      { at: ['q', 700], az: 20, azN: 18, d: 4.1, y: 0.2, fov: 62, n: [-0.08, -0.46] },
    ] }] },
    // 聖騎士：貼地仰拍正面，切到低位釘住，看他整個人撞進畫面
    3: { steady: [{ id: 'a', until: 0.58, keys: [
      { at: ['k', 0], az: 30, azN: 26, d: 3.0, y: 0.1, fov: 50, n: [-0.24, -0.18] },
      { at: ['k', 0.58], az: 24, azN: 20, d: 2.8, y: 0.1, fov: 50, n: [-0.24, -0.2] },
    ] }, { id: 'b', until: null, follow: 0.7, keys: [
      { at: ['k', 0.58], az: 120, azN: 134, d: 4.0, y: 0.05, fov: 62, n: [-0.42, -0.52] },
      { at: ['q', 520], az: 120, azN: 134, d: 3.9, y: 0.05, fov: 60, n: [-0.42, -0.5] },
    ] }],
    // 審判：仰拍錘頭一段段亮起，切到側面看光柱砸落
    power: [{ id: 'a', until: 0.55, keys: [
      { at: ['k', 0], az: 40, azN: 34, d: 2.9, y: 0.2, fov: 52, n: [-0.26, -0.32] },
      { at: ['k', 0.55], az: 34, azN: 28, d: 2.7, y: 0.05, fov: 56, n: [-0.26, -0.42] },
    ] }, { id: 'b', until: null, keys: [
      { at: ['k', 0.55], az: 98, azN: 118, r: 0.5, d: 4.4, y: 0.35, fov: 62, n: [-0.46, -0.42] },
      { at: ['q', 120], az: 100, azN: 118, r: 0.9, d: 4.2, y: 0.3, fov: 62, n: [-0.44, -0.42] },
      { at: ['q', 620], az: 88, azN: 94, d: 2.9, y: 0.5, fov: 54, n: [-0.4, -0.2] },
    ] }],
    // 天槌：拉遠，讓巨錘整支入鏡，砸下時往前推
    smash: [{ id: 'a', until: 0.5, open: [{ az: 48, azN: 42, d: 2.3, y: 0.4, fov: 52, n: [-0.28, -0.14] }, { az: 52, azN: 46, d: 2.15, y: 0.2, fov: 52, n: [-0.28, -0.18] }], keys: [
      { at: ['k', 0], az: 54, azN: 48, d: 3.1, y: 0.4, fov: 50, n: [-0.28, -0.16] },
      { at: ['k', 0.5], az: 46, azN: 40, d: 2.9, y: 0.1, fov: 54, n: [-0.26, -0.36] },
    ] }, { id: 'b', until: null, keys: [
      { at: ['k', 0.5], az: 118, azN: 134, r: 0.6, d: 4.8, y: 0.1, fov: 68, n: [-0.48, -0.52] },
      { at: ['q', 80], az: 114, azN: 130, r: 0.9, d: 4.6, y: 0.1, fov: 68, n: [-0.46, -0.52] },
      { at: ['q', 640], az: 92, azN: 100, d: 3.4, y: 0.3, fov: 58, n: [-0.42, -0.3] },
    ] }],
    // 聖盾：平視盾面舉起，砸地時壓低，最後拉開
    guard: [{ id: 'a', until: null, party: true, keys: [
      { at: ['k', 0], az: 40, azN: 34, d: 2.9, y: 0.7, fov: 48, n: [-0.24, -0.12] },
      { at: ['q', 0], az: 34, azN: 28, d: 2.7, y: 0.15, fov: 52, n: [-0.22, -0.24] },
      { at: ['q', 620], az: 46, azN: 36, d: 4.4, y: 1.2, fov: 56, n: [-0.14, -0.3] },
    ] }],
    // 聖誓：近看錘敲盾，三下一下比一下退，舉錘時全隊入鏡
    rally: [{ id: 'a', until: null, party: true, keys: [
      { at: ['k', 0], az: 44, azN: 36, d: 3.1, y: 0.7, fov: 50, n: [-0.24, -0.2] },
      { at: ['k', 0.86], az: 40, azN: 32, d: 2.8, y: 0.5, fov: 52, n: [-0.22, -0.24] },
      { at: ['q', 0], az: 32, azN: 26, d: 3.0, y: 0.3, fov: 54, n: [-0.16, -0.24] },
      { at: ['q', 420], az: 22, azN: 20, d: 4.0, y: 0.2, fov: 60, n: [-0.08, -0.38] },
    ] }] },
  }
  function takesOf(kind, card) { return (TAKES[kind] && TAKES[kind][card]) || null }
  /** 右路或石柱擋住 +x 側時，開場改用偏正面的機位；胸口不朝正面的招式用 take.open 另外指定 */
  const PLAIN_OPEN = [{ az: -10, azN: -10, d: 2.7, y: 0.5, fov: 48, n: [-0.22, -0.1] }, { az: -16, azN: -16, d: 2.45, y: 0.5, fov: 46, n: [-0.22, -0.1] }]
  /** 兩個關鍵格之間的機位與構圖；c：環繞中心，anchor：要放在畫面 n 處的點 */
  function keyed(a, b, e, c, anchor, home, narrow, aspect, wall) {
    const place = (g) => { let az = narrow ? g.azN : g.az; if (!wall && home.x > 1.2 && az > 92) az = 92 + (az - 92) * (g.r || 0.45) // 右路：機位往側面收，霸王才會留在畫面右邊
      const o = around(c, az, g.d * (narrow ? 1.1 : 1), g.y, 1); o.x = clamp(o.x, -4.5, wall || 4.5); if (wall && az > 90 && o.x === wall) o.z = Math.max(o.z, c.z + Math.sqrt(Math.max(0, 11.5 - (o.x - c.x) * (o.x - c.x)))) // 被岩壁擋住就往後退，不貼著英雄
      if (wall && az <= 90 && o.x === wall) { const d = g.d * (narrow ? 1.1 : 1); o.z = Math.min(o.z, c.z - Math.sqrt(Math.max(0, d * d - (o.x - c.x) * (o.x - c.x)))) } // 正面鏡頭則繞到前方，維持原距離
      o.z = Math.max(o.z, CONTACT_Z - 1.05)
      o.y = Math.max(o.y, 0.35 + 1.0 * smooth(3.1, 4.1, Math.abs(o.x))) // 場邊有矮牆，機位靠外就得抬高
      return o }
    const pa = place(a), pb = place(b), pos = { x: lerp(pa.x, pb.x, e), y: lerp(pa.y, pb.y, e), z: lerp(pa.z, pb.z, e) }
    const fov = lerp(a.fov, b.fov, e) + (narrow ? 10 : 0), n = [lerp(a.n[0], b.n[0], e), lerp(a.n[1], b.n[1], e) * (narrow ? 0.55 : 1)]
    return { pos, fov, look: frame(pos, anchor, n, fov, aspect) }
  }
  function takeCam(p, home, heroPos, narrow, pillar, aspect) {
    const kind = kindOf(p), hit = p.impactT !== null, k = hit ? 1 : windOf(p).k, last = lastBeat(p), q = hit ? p.t - p.impactT - last : -last - 1000 * (1 - k)
    const list = takesOf(kind, p.card), take = list.find((s) => s.until === null || (!hit && k < s.until)), ct = heroContact(home, p.style)
    const fol = take.follow === undefined ? 1 : take.follow, cx = hit ? ct.x : lerp(ct.x, heroPos.x, fol), cz = hit ? ct.z : lerp(ct.z, heroPos.z, fol)
    const c = { x: cx, y: 0.35, z: cz }, post = typeof pillar === 'number' ? { x: pillar, z: 0.35 } : null, far = 1
    let i = 0
    const past = (key) => (key.at[0] === 'k' ? hit || k >= key.at[1] : (hit || key.at[1] < 0) && q >= key.at[1])
    while (i < take.keys.length - 1 && past(take.keys[i + 1])) i++
    let a = take.keys[i], b = take.keys[Math.min(i + 1, take.keys.length - 1)]
    const first = take === list[0] && (home.x > 1.2 || (post && segDist(around(home, narrow ? list[0].keys[0].azN : list[0].keys[0].az, 2.8, 0, 1), home, post) < 0.95))
    const open = take.open || PLAIN_OPEN
    if (first && a === take.keys[0]) a = Object.assign({}, open[0], { at: a.at })
    if (first && take.until !== null) b = Object.assign({}, open[1], { at: b.at })
    // 兩個關鍵格之間：同單位用自己的刻度，蓄力 → 命中以命中時刻銜接
    let e = 0
    if (a !== b && a.at[0] === b.at[0]) e = clamp(((a.at[0] === 'k' ? k : q) - a.at[1]) / (b.at[1] - a.at[1]), 0, 1)
    else if (a !== b) e = hit ? 1 : clamp((k - a.at[1]) / (1 - a.at[1]), 0, 1)
    e = e * e * (3 - 2 * e)
    const anchor = { x: hit ? ct.x : heroPos.x, y: 0.35 + 1.2 + heroPos.y * 0.6, z: hit ? ct.z : heroPos.z }
    if (fol < 1) { anchor.x = cx; anchor.z = cz }
    const shot = keyed(a, b, e, c, anchor, home, narrow, aspect), pos = shot.pos
    const end = T.POST - 120
    // 從英雄正面混合回後方會穿過他的身體，拍到一整片背：這種收尾直接切鏡
    const front = take.party || Math.abs(Math.atan2(pos.x - anchor.x, anchor.z - pos.z)) < 1.4
    return {
      w: front ? (q < end - 130 ? 1 : 0) : 1 - smooth(end - 260, end, q), shot: take.id, id: p.id + take.id, party: !!take.party && hit && q < T.POST - 380, // 蓄力特寫只拍主角，命中後隊友才入鏡
      yaw: Math.atan2(pos.x - anchor.x, anchor.z - pos.z) * 180 / Math.PI,
      pos, look: shot.look, fov: shot.fov,
      roll: kind === 0 && hit && p.style === 'melee' ? 0.045 * Math.exp(-Math.max(0, q + last) / 220) : 0,
    }
  }
  /** 進攻鏡位。同一 shot 內連續，只在 shot 改變時切鏡；pillar：石柱 x（沒有則 null） */
  function attackCam(p, home, heroPos, narrow, pillar, aspect) {
    if (takesOf(kindOf(p), p.card)) return takeCam(p, home, heroPos, narrow, pillar, aspect || (narrow ? 0.66 : 1.8))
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
  // 四人各自的反擊：beats 為每一下距命中的毫秒（與 Counter 動作的關鍵格一致），land：命中後幾毫秒著地（要早於第二拍）
  // z／leap：命中當下的站位與騰空高度。騎士、聖騎士貼身；法師懸在半途；弓手躍到霸王面前滿弓
  const COUNTERS = [
    { beats: [0, 140], land: 110, z: CONTACT_Z, leap: 1.2 },
    { beats: [0, 230], land: 150, z: -0.9, leap: 1.0 },
    { beats: [0, 170], land: 200, z: -1.5, leap: 1.3 },
    { beats: [0, 260], land: 95, z: CONTACT_Z + 0.1, leap: 1.45 },
  ]
  const COUNTER_X = [-0.75, 0.75, -1.75, 1.75], COUNTER_HOLD = 820 // 收招定格演完才退回陣位
  /** slot：0 給畫面的主角（離岩壁最遠、構圖最好），隊友依序往外站 */
  function counterSpot(slot, kind) { const m = COUNTERS[kind]; return { x: COUNTER_X[slot], y: m.leap, z: m.z + (slot < 2 ? 0 : 0.35) } }
  function counterHero(t, home, slot, kind0) {
    const kind = kind0 === undefined ? slot : kind0, m = COUNTERS[kind], c = counterSpot(slot, kind), start = 560 + slot * 25, mv = moveOf(kind, 'counter')
    if (t < T.COUNTER_IMPACT) {
      const k = clamp((t - start) / (T.COUNTER_IMPACT - start), 0, 1), crouch = smooth(180, 520, t) * (1 - smooth(560, 680, t)), e = k * k * (2 - k)
      return {
        pos: { x: lerp(home.x, c.x, e), y: c.y * smooth(0.35, 0.95, k), z: lerp(home.z, c.z, e) + crouch * 0.28 }, clip: mv.clip,
        clipT: t < start ? 0.3 * smooth(80, 520, t) : k < 0.82 ? lerp(0.3, mv.raise, k / 0.82) : lerp(mv.raise, mv.contact - 0.015, (k - 0.82) / 0.18),
        lean: 0.25 * (crouch * 0.2 + smooth(0, 0.3, k) * 0.45), snap: false, dash: k > 0.02 && k < 0.8,
      }
    }
    const q = t - T.COUNTER_IMPACT, e = smooth(COUNTER_HOLD, 1260, q)
    return {
      pos: { x: lerp(c.x, home.x, e), y: c.y * (1 - smooth(10, m.land, q)), z: lerp(c.z, home.z, e) }, clip: q < (mv.end - mv.contact) * 1000 ? mv.clip : null, clipT: Math.min(mv.end, mv.contact + q / 1000),
      lean: 0.08 * (1 - smooth(60, 380, q)), snap: q < 40, dash: q > COUNTER_HOLD + 40 && q < 1180,
    }
  }
  // 反擊分鏡：四人各自一套，英雄在左、霸王在右。at 為反擊時間（毫秒）；最後一次切鏡在命中前半秒
  const COUNTER_TAKES = [
    // 騎士：正面沉身 → 側面一鏡跟到底，兩刀斬完才推近殘心
    [{ until: 620, keys: [
      { at: 0, az: -4, azN: -4, d: 2.6, y: 0.5, fov: 46, n: [-0.2, -0.1] },
      { at: 620, az: -18, azN: -18, d: 2.35, y: 0.25, fov: 46, n: [-0.2, -0.14] },
    ] }, { until: null, keys: [
      { at: 620, az: 116, azN: 128, d: 4.5, y: 0.2, fov: 62, n: [-0.46, -0.42] },
      { at: 1180, az: 126, azN: 132, d: 4.4, y: 0.25, fov: 62, n: [-0.48, -0.4] },
      { at: 1420, az: 124, azN: 130, d: 4.2, y: 0.3, fov: 60, n: [-0.47, -0.38] },
      { at: 1900, az: 88, azN: 106, d: 2.9, y: 0.6, fov: 50, n: [-0.4, -0.16] },
    ] }],
    // 法師：慢慢升起，切到身後高處看她懸空砸杖、推掌
    [{ until: 640, keys: [
      { at: 0, az: -6, azN: -6, d: 2.7, y: 0.9, fov: 46, n: [-0.2, -0.12] },
      { at: 640, az: -20, azN: -20, d: 2.55, y: 0.3, fov: 48, n: [-0.2, -0.24] },
    ] }, { until: null, keys: [
      { at: 640, az: 140, azN: 152, d: 4.2, y: 1.5, fov: 54, n: [-0.46, -0.3] },
      { at: 1180, az: 128, azN: 146, d: 3.8, y: 1.1, fov: 56, n: [-0.48, -0.3] },
      { at: 1410, az: 116, azN: 136, d: 3.5, y: 0.8, fov: 56, n: [-0.5, -0.28] },
      { at: 2000, az: 100, azN: 122, d: 3.0, y: 0.7, fov: 52, n: [-0.46, -0.2] },
    ] }],
    // 弓手：側臉特寫 → 低機位從肩後看他躍起，放箭瞬間收緊
    [{ until: 620, keys: [
      { at: 0, az: 70, azN: 58, d: 2.8, y: 1.0, fov: 42, n: [-0.34, -0.08] },
      { at: 620, az: 62, azN: 52, d: 2.65, y: 0.6, fov: 42, n: [-0.32, -0.24] },
    ] }, { until: null, keys: [
      { at: 620, az: 146, azN: 158, d: 3.6, y: 0.1, fov: 62, n: [-0.5, -0.3] },
      { at: 1060, az: 144, azN: 156, d: 3.3, y: 0.1, fov: 62, n: [-0.5, -0.3] },
      { at: 1200, az: 144, azN: 156, d: 3.2, y: 0.1, fov: 50, n: [-0.46, -0.26] },
      { at: 1500, az: 138, azN: 152, d: 3.2, y: 0.3, fov: 54, n: [-0.48, -0.3] },
      { at: 2000, az: 112, azN: 134, d: 2.9, y: 0.6, fov: 50, n: [-0.46, -0.16] },
    ] }],
    // 聖騎士：貼地仰拍蹲身 → 低位釘住，看他整個人連錘砸進畫面
    [{ until: 640, keys: [
      { at: 0, az: 34, azN: 28, d: 3.0, y: 0.35, fov: 50, n: [-0.24, -0.16] },
      { at: 640, az: 26, azN: 22, d: 2.6, y: 0.1, fov: 50, n: [-0.24, -0.12] },
    ] }, { until: null, follow: 0.8, keys: [
      { at: 640, az: 122, azN: 134, d: 4.5, y: 0.05, fov: 64, n: [-0.42, -0.42] },
      { at: 1440, az: 124, azN: 134, d: 4.4, y: 0.05, fov: 64, n: [-0.44, -0.42] },
      { at: 2000, az: 98, azN: 118, d: 3.2, y: 0.35, fov: 54, n: [-0.42, -0.28] },
    ] }],
  ]
  function counterCam(t, home, narrow, slot, kind0, aspect0) {
    const s0 = slot || 0, kind = kind0 === undefined ? s0 : kind0, aspect = aspect0 || (narrow ? 0.66 : 1.8), list = COUNTER_TAKES[kind]
    const si = list.findIndex((s) => s.until === null || t < s.until), take = list[si], hit = t >= T.COUNTER_IMPACT, ct = counterSpot(s0, kind), h = counterHero(t, home, s0, kind).pos
    const fol = take.follow === undefined ? 1 : take.follow, x = hit ? ct.x : lerp(ct.x, h.x, fol), z = hit ? ct.z : lerp(ct.z, h.z, fol) // 退回陣位時鏡頭留在原地
    let i = 0
    while (i < take.keys.length - 1 && t >= take.keys[i + 1].at) i++
    const a = take.keys[i], b = take.keys[Math.min(i + 1, take.keys.length - 1)], e = a === b ? 0 : smooth(a.at, b.at, t)
    const s = keyed(a, b, e, { x, y: 0.35 + h.y * 0.35, z }, { x, y: (narrow ? 1.55 : 1.2) + h.y * 0.6, z }, home, narrow, aspect, 3.4), q = t - T.COUNTER_IMPACT, name = si ? 'b' : 'a'
    return {
      w: 1 - smooth(2200, 2460, t), shot: name, id: 'counter' + name, yaw: Math.atan2(s.pos.x - x, z - s.pos.z) * 180 / Math.PI, pos: s.pos, look: s.look, fov: s.fov,
      roll: kind === 0 && q > 0 ? 0.05 * Math.exp(-q / 200) : 0,
      speed: si && kind !== 1 ? smooth(640, 780, t) * (1 - smooth(1080, T.COUNTER_IMPACT, t)) * (kind === 3 ? 0.6 : 1) : 0,
    }
  }

  // ── 防守機位 ──  四人各自的側後 3/4：斬波從右邊的霸王飛向左邊的英雄，武器接觸點不跟頭疊在一起
  // 整串連擊不切鏡。az：邊路／中路；close：最後一刀格擋後往側面繞近，銜接反擊開場
  const GUARDS = [
    { az: [126, 118], azN: [154, 146], d: 4.3, y: 0.45, fov: 62, n: [-0.48, -0.34], close: { az: -34, d: 0.74, fov: -8 } },
    { az: [136, 130], azN: [158, 150], d: 4.6, y: 1.3, fov: 60, n: [-0.46, -0.4], close: { az: -46, d: 0.78, fov: -6 } },
    { az: [120, 108], azN: [160, 146], d: 4.7, y: 0.8, fov: 60, n: [-0.54, -0.38], close: { az: -30, d: 0.7, fov: -10 } },
    { az: [130, 124], azN: [156, 148], d: 4.0, y: 0.05, fov: 64, n: [-0.44, -0.4], close: { az: -40, d: 0.8, fov: -8 } },
  ]
  /** near：0 整串連擊用的機位，1 最後一刀格擋後的近景。右路緊貼岩壁，改從場內側拍（左右鏡像） */
  function guardCam(home, aspect, kind, near) {
    const g = GUARDS[kind], narrow = aspect < 1.05, lane = laneOf(home.x), s = lane === 2 ? -1 : 1, k = (near || 0) * (narrow ? 0.5 : 1)
    const fov = (narrow ? 74 : g.fov) + g.close.fov * k, az = (narrow ? g.azN : g.az)[lane === 1 ? 1 : 0] + g.close.az * k
    const pos = around({ x: home.x, y: 0.35, z: home.z }, az, (narrow ? 3.7 : g.d) * lerp(1, g.close.d, k), narrow ? lerp(0.35, g.y, 0.5) : g.y, s)
    pos.x = clamp(pos.x, -3.75, 3.75); pos.y = Math.max(pos.y, 0.35 + 1.1 * smooth(3.1, 4.1, Math.abs(pos.x)))
    const n = [s * (narrow ? -0.44 : lerp(g.n[0], -0.3, k)), lerp(narrow ? -0.12 : g.n[1], -0.05, k)]
    return { pos, look: frame(pos, { x: home.x, y: 1.55, z: home.z }, n, fov, aspect), fov, roll: 0 }
  }

  // ── 閃避 ──  騎士側滑、法師瞬移、弓手翻躍、聖騎士舉盾半步頂住。t 毫秒，dir 為往哪側
  const DODGE_MS = 460
  function dodgePose(kind, t, dir) {
    const s = smooth(0, 120, t) * (1 - smooth(250, DODGE_MS, t))
    if (kind === 1) { const b = t < 100 ? 0 : 1 - smooth(270, DODGE_MS, t); return { x: dir * 1.35 * b, y: 0, z: 0.25 * b, roll: 0, seen: 1 - smooth(0, 60, t) * (1 - smooth(130, 210, t)) } }
    if (kind === 2) return { x: dir * 1.3 * s, y: 0.7 * Math.sin(clamp(t / 260, 0, 1) * Math.PI), z: 0.45 * s, roll: -dir * 0.42 * s, seen: 1 }
    if (kind === 3) return { x: dir * 0.6 * s, y: 0, z: 0.6 * s, roll: -dir * 0.1 * s, seen: 1 }
    return { x: dir * 1.2 * s, y: 0, z: 0.35 * s, roll: -dir * 0.3 * s, seen: 1 }
  }
  /** 快刀會打斷還沒歸位的閃避：從當下的偏移平滑接到新反應，不瞬移 */
  function carry(from, t) { const k = from ? 1 - smooth(0, 110, t) : 0; return { x: k && from.x * k, y: k && from.y * k, z: k && from.z * k, roll: k && from.roll * k } }
  /** 往有空間的一側閃：邊路往中間，中路避開石柱，沒有石柱就左右輪流 */
  function dodgeSide(homeX, pillar, i) {
    const lane = laneOf(homeX)
    if (lane !== 1) return lane === 0 ? 1 : -1
    return typeof pillar === 'number' && Math.abs(pillar) < 1.5 ? (pillar > 0 ? -1 : 1) : i % 2 ? -1 : 1
  }
  /** 反擊命中後霸王後仰幅度 */
  function counterReel(t) {
    const q = t - T.COUNTER_IMPACT
    return q < 0 ? 0 : smooth(-60, 170, q) * (1 - smooth(560, 1200, q))
  }

  return { PATTERNS, HOLD_MIN, patternOf, judgeTaps, judgeHold, totalGrade, beatsOf, lastBeat, windOf, moteLeft, frame, TAKES, takesOf, J, judge, LANE_X, laneSpot, laneOf, pillarX, menuCam, project, segDist, SHOTS, CUT, HEAD, T, clamp, lerp, smooth, createClock, createDirector, styleFor, MOVES, CLIP_FALLBACK, STANCE_LEN, moveOf, kindOf, stanceOf, swingT, heroPose, attackCam, visualLead, bossPose, waveAt, counterBars, COUNTERS, COUNTER_HOLD, counterSpot, counterHero, COUNTER_TAKES, counterCam, counterReel, GUARDS, guardCam, DODGE_MS, dodgePose, dodgeSide, carry }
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
  // 四人的代表色：餘燼紅、奧術青、葉綠、聖金；STAR_AT 是霸王身上的三個命中點
  const KIND_COL = [0xff7a3c, 0x5fd0ff, 0x9be86a, 0xffc23d], STAR_AT = [[-0.45, 3.2, -3.9], [0.4, 3.9, -4.0], [0, 3.5, -3.8]], v3c = new THREE.Vector3()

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
  const rings = pool(14, () => {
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
    if (quiet && o.z > -2) return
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
  const stars = pool(8, () => {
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
    if (quiet && o.z > -2) return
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
  const beams = pool(8, () => {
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
    if (quiet) return
    const m = take(beams), u = m.material.uniforms
    m.userData.age = 55; m.userData.life = thin ? 380 : 560
    u.uA.value.copy(a); u.uB.value.copy(b); u.uW.value = thin ? 0.24 : 0.62; u.uThin.value = thin ? 1 : 0; setCol(u.uCol, color); m.visible = true; updateStar(m, 0)
  }

  // ── 法師的三顆光點：蓄力時繞著杖頭逐顆亮起，放開後依序飛向霸王 ──
  const motes = pool(3, () => {
    const m = fxMesh(ringGeo, fxMat({
      uniforms: { uTime, uSize: { value: 0.3 }, uRot: { value: 0 }, uLit: { value: 0 }, uSeed: { value: 0 }, uCol: { value: new THREE.Color() } },
      vertexShader: BILL_VERT,
      fragmentShader: [
        'uniform float uTime, uLit, uSeed; uniform vec3 uCol; varying vec2 vUv;', NOISE,
        'void main() {',
        '  vec2 p = (vUv - 0.5) * 2.0; float r = length(p), a = atan(p.y, p.x);',
        '  float n = fbm(vec2(cos(a), sin(a)) * 2.0 + uTime * 1.4 + uSeed);',
        '  float core = exp(-r * r * mix(60.0, 26.0, uLit)), halo = exp(-r * r * 6.0) * (0.35 + 0.65 * n);',
        '  float rune = exp(-pow((r - 0.52) * 16.0, 2.0)) * smoothstep(0.35, 0.6, vn(vec2(a * 2.6 + uTime * 2.0, uSeed))) * uLit;',
        '  float f = smoothstep(1.0, 0.7, r) * mix(0.32, 1.0, uLit);',
        '  gl_FragColor = vec4((uCol * (halo * 0.8 + rune * 0.9 + core * 0.7) + vec3(1.0) * core * uLit) * f, halo * f * 0.2);',
        '}',
      ].join('\n'),
    }), 32)
    m.userData.lit = 0; m.material.uniforms.uSeed.value = Math.random() * 9; fxRoot.add(m); return m
  })
  const MOTE_FLY = 190
  /** p：正在演的法師普攻（沒有則 null） */
  function stepMotes(p, dv) {
    const tip = v3c, has = p && muzzle(p.hero, tip), beats = p ? BossCine.beatsOf(p) : null, w = p ? BossCine.windOf(p) : null
    motes.forEach((m, i) => {
      const u = m.material.uniforms
      if (!has || p.abort) { m.visible = false; m.userData.lit = 0; return }
      const pat = BossCine.patternOf(1, 'steady'), lit = p.own && p.impactT === null ? (p.loose === null ? p.t : p.loose) >= pat.steps[i] : w.k > 0.25 + i * 0.25 || p.impactT !== null
      if (lit && m.userData.lit < 0.05) { sparks({ x: tip.x, y: tip.y, z: tip.z, count: 8, speed: 2.4, color: KIND_COL[1], life: 0.35, size: 0.018 }) }
      m.userData.lit += ((lit ? 1 : 0) - m.userData.lit) * (1 - Math.exp(-dv * 0.02))
      const t = uTime.value * 3.2 + i * Math.PI * 2 / 3, tight = 0.34 - 0.1 * w.k
      const toHit = BossCine.moteLeft(p, i)
      if (toHit <= -20) { m.visible = false; return }
      const u0 = clamp(1 - toHit / Math.min(MOTE_FLY, pat.loose + beats[i]), 0, 1), e = u0 * u0 * 0.6 + u0 * 0.4, bow = Math.sin(u0 * Math.PI) * 0.9
      if (e === 0 || !m.userData.from) m.userData.from = { x: tip.x + Math.cos(t) * tight, y: tip.y + 0.12 + Math.sin(t) * tight, z: tip.z + Math.sin(t * 0.7) * 0.12 }
      const f = m.userData.from, to = STAR_AT[i]
      m.position.set(lerp(f.x, to[0], e) + [-0.7, 0.2, 0.8][i] * bow, lerp(f.y, to[1], e) + [0.5, 0.9, 0.2][i] * bow, lerp(f.z, to[2], e))
      u.uLit.value = m.userData.lit; u.uSize.value = lerp(0.3, 0.5, e); setCol(u.uCol, i === 1 ? 0xb48cff : KIND_COL[1]); m.visible = true
      if (e > 0 && dv > 0) sparks({ x: m.position.x, y: m.position.y, z: m.position.z, count: 3, speed: 0.8, color: KIND_COL[1], life: 0.35, size: 0.02, spread: 0.1 })
    })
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
  function trail(i, color, gap, life, alpha) {
    const now = uTime.value * 1000
    if (now - lastGhost[i] < gap) return
    lastGhost[i] = now; ghost(i, color, life, alpha)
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

  let flash = 0, shake = 0, thud = 0, punch = 0, defW = 0, vig = 0, reel = 0, sink = 0, stuck = 0
  // ── 蓄力光：掛在指尖、弓弦或錘頭，按住越久越亮，分段蓄力一段跳一級 ──
  const glows = pool(4, () => { const m = fxMesh(ringGeo, motes[0].material.clone(), 32); m.material.uniforms.uTime = uTime; m.material.uniforms.uSeed.value = Math.random() * 9; m.userData.lit = 0; fxRoot.add(m); return m })
  function stepGlow(m, p, dv) {
    const kind = BossCine.kindOf(p), pat = BossCine.patternOf(kind, p.card), u = m.material.uniforms, w = BossCine.windOf(p)
    if (p.impactT !== null || p.abort || (!p.cam && out.shot) || !muzzle(p.hero, v3c, BossCine.moveOf(kind, p.card).tip)) { m.visible = false; m.userData.lit = 0; m.userData.stage = 0; return }
    const held = p.loose === null || p.loose === undefined ? p.t : p.loose, stage = pat.type !== 'charge' ? 0 : p.own ? pat.steps.filter((s) => held >= s).length : Math.min(3, Math.floor(w.k * 3.4))
    const want = pat.type === 'charge' ? stage / 3 : clamp(w.k / 0.84, 0, 1)
    if (stage > (m.userData.stage || 0)) sparks({ x: v3c.x, y: v3c.y, z: v3c.z, count: 10 + stage * 8, speed: 2.2 + stage * 0.8, color: KIND_COL[kind], life: 0.4, size: 0.02 })
    m.userData.stage = stage; m.userData.lit += (want - m.userData.lit) * (1 - Math.exp(-dv * 0.018))
    m.position.copy(v3c); u.uLit.value = m.userData.lit; u.uSize.value = 0.22 + 0.62 * m.userData.lit + 0.03 * Math.sin(uTime.value * 22) * m.userData.lit; setCol(u.uCol, KIND_COL[kind]); m.visible = w.k > 0.05
  }

  // ── 隕石：帶裂紋的岩塊拖著火尾，位置由「還有幾毫秒命中」推算 ──
  const rockGeo = (() => {
    const g = new THREE.IcosahedronGeometry(1, 5), pos = g.attributes.position, v = new THREE.Vector3()
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).normalize()
      const n = Math.sin(v.x * 3.1 + v.y * 2.3) * 0.13 + Math.sin(v.y * 5.7 - v.z * 4.1) * 0.09 + Math.sin(v.z * 9.3 + v.x * 7.9) * 0.045 + Math.sin(v.x * 17 + v.y * 13 + v.z * 19) * 0.02
      v.multiplyScalar(1 + n - 0.12 * Math.max(0, Math.sin(v.x * 4.4 + v.z * 5.2))); pos.setXYZ(i, v.x, v.y, v.z)
    }
    g.computeVertexNormals(); return g
  })()
  const meteors = pool(3, (() => { let no = 0; return () => {
    const rock = fxMesh(rockGeo, fxMat({
      depthWrite: true, side: THREE.FrontSide,
      uniforms: { uTime, uSeed: { value: no * 3.7 }, uCol: { value: new THREE.Color() } },
      vertexShader: 'varying vec3 vN, vV, vP; void main() { vP = position; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: [
        'uniform float uTime, uSeed; uniform vec3 uCol; varying vec3 vN, vV, vP;', NOISE,
        'void main() {',
        '  float n = fbm(vP.xy * 2.6 + vP.z * 1.9 + uSeed), m = fbm(vP.yz * 5.0 - vP.x * 3.0 + uSeed);',
        '  float crack = pow(1.0 - abs(n * 2.0 - 1.0), 26.0) + 0.25 * pow(1.0 - abs(m * 2.0 - 1.0), 30.0);',
        '  float f = pow(1.0 - max(0.0, dot(normalize(vN), normalize(vV))), 2.2);',
        '  vec3 stone = vec3(0.34, 0.29, 0.40) * (0.35 + 1.1 * m) * (0.62 + 0.38 * vN.y);',
        '  gl_FragColor = vec4(stone + uCol * (crack * 1.5 + f * 0.9) + vec3(1.0) * pow(crack, 3.0) * 0.5, 1.0);',
        '}',
      ].join('\n'),
    }), 21)
    const tail = fxMesh(ringGeo, fxMat({
      uniforms: { uTime, uA: { value: new THREE.Vector3() }, uB: { value: new THREE.Vector3() }, uW: { value: 0.6 }, uSeed: { value: no * 2.1 }, uCol: { value: new THREE.Color() } },
      vertexShader: [
        'uniform vec3 uA, uB; uniform float uW; varying vec2 vUv;',
        'void main() { vUv = uv; vec3 a = (modelViewMatrix * vec4(uA, 1.0)).xyz, b = (modelViewMatrix * vec4(uB, 1.0)).xyz;',
        '  vec3 p = mix(a, b, uv.x); vec3 s = normalize(cross(b - a, -p)); p += s * (uv.y - 0.5) * 2.0 * uW * mix(1.0, 0.35, uv.x); gl_Position = projectionMatrix * vec4(p, 1.0); }',
      ].join('\n'),
      fragmentShader: [
        'uniform float uTime, uSeed; uniform vec3 uCol; varying vec2 vUv;', NOISE,
        'void main() {',
        '  float y = abs(vUv.y - 0.5) * 2.0, x = vUv.x;',
        '  float n = fbm(vec2(x * 4.0 - uTime * 7.0, vUv.y * 5.0 + uSeed)), e = y + (n - 0.5) * 0.9 + x * 0.35;',
        '  float body = smoothstep(1.0, 0.25, e) * (1.0 - x) * smoothstep(0.0, 0.05, x), hot = smoothstep(0.55, 0.0, e + x * 0.9) * (1.0 - x);',
        '  gl_FragColor = vec4(uCol * body * 0.9 + vec3(1.0, 0.95, 0.9) * hot * 0.7, body * 0.35);',
        '}',
      ].join('\n'),
    }), 20)
    rock.userData.tail = tail; rock.userData.no = no++; fxRoot.add(rock); fxRoot.add(tail); return rock
  } })())
  const METEOR_FLY = 460, METEOR_AT = [[-1.15, 3.1, -3.6, 0.8], [1.3, 4.1, -3.8, 0.85], [0.1, 4.6, -3.4, 1.5]]
  function stepMeteors(p) {
    meteors.forEach((m, i) => {
      const left = p && !p.abort ? BossCine.moteLeft(p, i) : -1, t = m.userData.tail
      if (!(left > 0 && left < METEOR_FLY)) { m.visible = t.visible = false; return }
      const u = 1 - left / METEOR_FLY, e = u * u * 0.55 + u * 0.45, to = METEOR_AT[i], fx = to[0] * 1.6 - 1.4, fy = 12.5, fz = to[2] + 6.5, tu = t.material.uniforms
      m.position.set(lerp(fx, to[0], e), lerp(fy, to[1], e), lerp(fz, to[2], e)); m.scale.setScalar(to[3]); m.rotation.set(uTime.value * 7 + i, uTime.value * 4, i)
      tu.uA.value.set(m.position.x, m.position.y, m.position.z); const back = Math.max(0, e - 0.42)
      tu.uB.value.set(lerp(fx, to[0], back), lerp(fy, to[1], back), lerp(fz, to[2], back)); tu.uW.value = to[3] * 1.5
      setCol(m.material.uniforms.uCol, i === 1 ? 0xa77dff : KIND_COL[1]); setCol(tu.uCol, i === 1 ? 0xa77dff : KIND_COL[1]); m.visible = t.visible = true
    })
  }

  // ── 天槌：直接取聖騎士模型手上那把錘，放大成光錘 ──
  const hammer = fxMesh(ringGeo, fxMat({
    side: THREE.FrontSide, depthWrite: true,
    uniforms: { uTime, uK: { value: 0 }, uCol: { value: new THREE.Color() } },
    vertexShader: 'varying vec3 vN, vV, vP; void main() { vP = position; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
    fragmentShader: [
      'uniform float uTime, uK; uniform vec3 uCol; varying vec3 vN, vV, vP;', NOISE,
      'void main() {',
      '  float n = fbm(vP.xy * 7.0 + vP.z * 5.0); if (n < uK * 1.05 - 0.05) discard;',
      '  float f = pow(1.0 - max(0.0, dot(normalize(vN), normalize(vV))), 1.8), edge = uK > 0.01 ? smoothstep(0.12, 0.0, n - uK) : 0.0;',
      '  float vein = smoothstep(0.55, 0.75, fbm(vP.zy * 9.0 - uTime * 0.8));',
      '  gl_FragColor = vec4(uCol * (0.3 + 0.22 * vN.y + f * 1.25 + vein * 0.4) + vec3(1.0, 0.97, 0.85) * (0.1 + f * f * 0.7 + edge), 0.4);',
      '}',
    ].join('\n'),
  }), 21)
  fxRoot.add(hammer)
  /** 只取跟著右手骨走、位在握把以外的三角形；頂點搬到手骨座標：原點在握把，+y 是錘頭 */
  function hammerFrom(i) {
    const sm = heroes[i].skinned; if (hammer.userData.ready || !sm) return hammer.userData.ready
    const b = sm.skeleton.bones.findIndex((x) => x.name === 'HandR'), g = sm.geometry; if (b < 0 || !g.index) return false
    const mat = new THREE.Matrix4().multiplyMatrices(sm.skeleton.boneInverses[b], sm.bindMatrix), si = g.attributes.skinIndex, sw = g.attributes.skinWeight, pos = g.attributes.position
    const held = (k) => { let w = 0; for (let c = 0; c < 4; c++) if (si.getComponent(k, c) === b) w += sw.getComponent(k, c); return w > 0.9 }
    const out0 = [], a = new THREE.Vector3(), tri = [0, 0, 0]; let top = -Infinity
    for (let k = 0; k < g.index.count; k += 3) {
      for (let c = 0; c < 3; c++) tri[c] = g.index.getX(k + c)
      if (!tri.every(held)) continue
      const pts = tri.map((q) => a.fromBufferAttribute(pos, q).applyMatrix4(mat).toArray()); if (pts.some((q) => q[1] < 0.12)) continue
      for (const q of pts) { out0.push(q[0], q[1], q[2]); top = Math.max(top, q[1]) }
    }
    if (out0.length < 300) return false
    const span = [0, 0]; for (let k = 0; k < out0.length; k += 3) { span[0] = Math.max(span[0], Math.abs(out0[k])); span[1] = Math.max(span[1], Math.abs(out0[k + 2])) }
    hammer.userData.spin = span[0] > span[1] ? Math.PI / 2 : 0 // 錘面朝下砸：長軸要落在揮動的平面上
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(out0, 3)); geo.computeVertexNormals()
    // 打擊面：錘頭中段朝揮動方向最外側的一點，命中的光要從這裡炸開
    const headAt = top - Math.min(span[0], span[1]); hammer.userData.face = [headAt, Math.max(span[0], span[1])]
    hammer.geometry = geo; hammer.userData.ready = true; hammer.userData.tall = top; return true
  }
  const HAMMER_FLY = 420, HAMMER_STAY = 460, HAMMER_END = -0.7
  function hammerPivot(home) { return { x: home.x * 0.2, y: 3.9, z: -0.1 } }
  function hammerHit(home) {
    const o = hammerPivot(home), f = hammer.userData.face; if (!f) return { x: o.x, y: CHEST.y, z: CHEST.z }
    const k = 3.9 / hammer.userData.tall, c = Math.cos(HAMMER_END), s = Math.sin(HAMMER_END)
    return { x: o.x, y: o.y + k * (f[0] * c + f[1] * s), z: o.z + k * (f[0] * s - f[1] * c) }
  }
  function stepHammer(p) {
    const left = p && !p.abort && hammerFrom(p.hero) ? BossCine.moteLeft(p, 0) : -9999
    if (!(left < HAMMER_FLY && left > -HAMMER_STAY)) { hammer.visible = false; return }
    const u = clamp(1 - left / HAMMER_FLY, 0, 1), e = u * u * (0.4 + 0.6 * u), gone = smooth(120, HAMMER_STAY, -left), rise = left < 0 ? 0.25 * Math.sin(clamp(-left / 160, 0, 1) * Math.PI) : 0
    // 跟聖騎士同一個動作：從他頭上往後仰，整支往前掄下
    const o = hammerPivot(heroes[p.hero].home); hammer.position.set(o.x, o.y, o.z); hammer.rotation.set(lerp(0.9, HAMMER_END, e) + rise, hammer.userData.spin, 0); hammer.scale.setScalar(3.9 / hammer.userData.tall)
    hammer.material.uniforms.uK.value = gone; setCol(hammer.material.uniforms.uCol, KIND_COL[3]); hammer.visible = true
  }

  // ── 煙：會長大、會飄的雲團，壓在英雄腳邊與身後 ──
  const smokes = pool(18, () => {
    const m = fxMesh(ringGeo, fxMat({
      uniforms: { uTime, uSize: { value: 1 }, uRot: { value: 0 }, uK: { value: 0 }, uSeed: { value: 0 }, uCol: { value: new THREE.Color() } },
      vertexShader: BILL_VERT,
      fragmentShader: [
        'uniform float uTime, uK, uSeed; uniform vec3 uCol; varying vec2 vUv;', NOISE,
        'void main() {',
        '  vec2 p = (vUv - 0.5) * 2.0; float r = length(p);',
        '  float n = fbm(p * 1.7 + uSeed + vec2(0.0, -uTime * 0.25)), m = fbm(p * 4.2 - uSeed + uTime * 0.12);',
        '  float d = smoothstep(1.0, 0.15, r + (n - 0.5) * 0.9) * smoothstep(0.12 + uK * 0.55, 0.6 + uK * 0.35, n * 0.65 + m * 0.5);',
        '  float a = d * smoothstep(0.0, 0.08, uK) * (1.0 - smoothstep(0.55, 1.0, uK)) * 0.72;',
        '  vec3 c = uCol * (0.42 + 0.75 * m + 0.35 * p.y);',
        '  gl_FragColor = vec4(c * a, a);',
        '}',
      ].join('\n'),
    }), 19)
    fxRoot.add(m); return m
  })
  function smoke(o) {
    if (quiet) return
    const m = take(smokes), d = m.userData, u = m.material.uniforms
    d.age = 0; d.life = (o.life || 1100) * (0.8 + Math.random() * 0.4); d.size = o.size * (0.8 + Math.random() * 0.4); d.vx = o.vx || 0; d.vy = o.vy === undefined ? 0.35 : o.vy; d.vz = o.vz || 0
    m.position.set(o.x, o.y, o.z); u.uSeed.value = Math.random() * 40; u.uRot.value = Math.random() * 6.28; setCol(u.uCol, o.color); m.visible = true; updateSmoke(m, 0)
  }
  function updateSmoke(m, dt) {
    const d = m.userData; d.age += dt; if (d.age >= d.life) { d.age = -1; m.visible = false; return }
    const k = d.age / d.life, s = dt / 1000 * Math.exp(-k * 2.5); m.position.x += d.vx * s; m.position.y += d.vy * s; m.position.z += d.vz * s
    m.material.uniforms.uK.value = k; m.material.uniforms.uSize.value = d.size * (0.45 + 0.75 * (1 - Math.pow(1 - k, 3)))
  }

  // ── 冰霜：結晶紋從落點長出去，停一下再化掉 ──
  const frosts = pool(3, () => {
    const m = fxMesh(ringGeo, fxMat({
      uniforms: { uTime, uK: { value: 0 }, uSeed: { value: 0 }, uCol: { value: new THREE.Color() } },
      vertexShader: UV_VERT,
      fragmentShader: [
        'uniform float uTime, uK, uSeed; uniform vec3 uCol; varying vec2 vUv;', NOISE,
        'vec2 h2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }',
        'vec2 cell(vec2 p) { vec2 g = floor(p), f = fract(p); float a = 8.0, b = 8.0;',
        '  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(float(x), float(y)); float d = length(o + h2(g + o) - f); if (d < a) { b = a; a = d; } else if (d < b) b = d; }',
        '  return vec2(a, b - a); }',
        'void main() {',
        '  vec2 p = (vUv - 0.5) * 2.0; float r = length(p), a = atan(p.y, p.x);',
        '  float spike = 0.72 + 0.28 * fbm(vec2(cos(a), sin(a)) * 4.0 + uSeed), grow = 1.0 - pow(1.0 - clamp(uK * 3.2, 0.0, 1.0), 3.0);',
        '  vec2 c1 = cell(p * vec2(5.0, 5.0) + uSeed), c2 = cell(p * 12.0 - uSeed);',
        '  float line = smoothstep(0.09, 0.0, c1.y) + 0.5 * smoothstep(0.12, 0.0, c2.y), rim = exp(-pow((r - spike * grow) * 14.0, 2.0));',
        '  float in0 = smoothstep(spike * grow, spike * grow - 0.12, r) * smoothstep(1.0, 0.9, r), fade = 1.0 - smoothstep(0.6, 1.0, uK + (c1.x - 0.4) * 0.3);',
        '  float glint = pow(max(0.0, sin(c1.x * 9.0 + uTime * 3.0 + uSeed)), 12.0) * 0.4;',
        '  vec3 c = uCol * (line * 0.65 + 0.16 + glint) + vec3(1.0) * (line * line * 0.12 + rim * 0.4);',
        '  gl_FragColor = vec4(c * in0 * fade + uCol * rim * fade * 0.6 * step(r, 1.0), in0 * fade * 0.38);',
        '}',
      ].join('\n'),
    }), 17)
    fxRoot.add(m); return m
  })
  function frost(o) {
    if (quiet) return
    const m = take(frosts); m.userData.age = 0; m.userData.life = o.life || 1300; m.position.set(o.x, o.y, o.z); m.rotation.set(-Math.PI / 2, 0, 0); m.scale.setScalar(o.size)
    setCol(m.material.uniforms.uCol, 0x9fe4ff); m.material.uniforms.uSeed.value = Math.random() * 20; m.visible = true; updateStar(m, 0)
  }

  // ── 信號彈：升空那一段；炸開由第二拍觸發 ──
  const FLARE_TOP = { y: 5.6, z: 1.6 }
  function stepFlare(m, p, dv) {
    const d = m.userData, b = BossCine.beatsOf(p)[1], q = p.impactT === null ? -1 : p.t - p.impactT
    if (p.abort || q < 20 || q > b || !d.from || hidden(p)) { m.visible = false; return }
    const e = 1 - Math.pow(1 - q / b, 2), h = heroes[p.hero].home, u = m.material.uniforms
    m.position.set(lerp(d.from.x, h.x * 0.9, e), lerp(d.from.y, FLARE_TOP.y, e), lerp(d.from.z, FLARE_TOP.z, e))
    u.uLit.value = 1; u.uSize.value = 0.42; setCol(u.uCol, 0xffd27a); m.visible = true
    if (dv > 0) sparks({ x: m.position.x, y: m.position.y - 0.1, z: m.position.z, count: 4, speed: 0.6, dy: -1.6, color: 0xffb85a, life: 0.7, size: 0.022, spread: 0.08 })
  }

  /** 各角色專屬招式中，要跟著進度走的東西 */
  function stepActs(perfs, dv) {
    const find = (kind, card) => perfs.find((p) => p.card === card && BossCine.kindOf(p) === kind) || null
    stepMeteors(find(1, 'smash')); stepHammer(find(3, 'smash'))
    for (const [n, kind] of [[0, 1], [1, 2], [2, 3]]) { const p = find(kind, 'power'); if (p) stepGlow(glows[n], p, dv); else { glows[n].visible = false; glows[n].userData.lit = 0; glows[n].userData.stage = 0 } }
    const fl = find(2, 'rally'); if (fl) stepFlare(glows[3], fl, dv); else { glows[3].visible = false; glows[3].userData.from = null }
    for (const m of smokes) if (m.visible) updateSmoke(m, dv)
    for (const m of frosts) if (m.visible) updateStar(m, dv)
  }

  const heroReact = heroes.map(() => null)
  const v3a = new THREE.Vector3(), v3b = new THREE.Vector3()
  const CHEST = { x: 0, y: 3.6, z: -3.9 }
  const CARD_COL = { steady: 0x54e0a0, power: 0xff6a3c, smash: 0xffc23d, guard: 0x5ab4ff, rally: 0xff9a2e, topple: 0xffa050, rescue: 0x7df0c0 }

  /** 光束起點：直接取杖頭、弓握把的骨頭位置（舞台座標） */
  function muzzle(i, to, at) {
    const tip = at || BossCine.moveOf(kindAt(i), 'tip'), sk = tip && heroes[i].skinned && heroes[i].skinned.skeleton
    const bone = sk && sk.bones.find((b) => b.name === tip[0])
    if (!bone) return false
    bone.updateWorldMatrix(true, false); to.set(0, tip[1], 0).applyMatrix4(bone.matrixWorld); stageRig.worldToLocal(to)
    return true
  }
  // 命中當下骨架還停在前一幀；遠程要等動作貼到接觸格，下一幀才開火
  const late = []
  /** 普攻每一下：形狀、顏色依角色，完美只加強度，不換色 */
  function basicFx(p, i) {
    const kind = BossCine.kindOf(p), home = heroes[p.hero].home, g = (p.grades && p.grades[i]) || p.grade || 'good', perfect = g === 'perfect', miss = g === 'miss'
    const col = KIND_COL[kind], pow = miss ? 0.6 : perfect ? 1.25 : 1, x = home.x * 0.45, last = i === BossCine.beatsOf(p).length - 1
    if (kind === 0) {
      // 鋼白彎月，刀緣帶餘燼：右上劈左下 → 反手 → 直刺
      if (i < 2) slash({ x, y: 2.5, z: -3.55, size: 1.75 * pow, rz: i ? -0.8 : 0.7, ry: 0.2, flip: !!i, color: 0x9fc4ff, hot: 0xffffff, body: 0.5, age: 40, life: 340, sweep: 110 })
      else { v3a.set(x, 1.75, -2.9); v3b.set(x * 0.6, 3.0, -4.7); beam(v3a, v3b, 0xcfe2ff, true); ring({ x, y: 2.7, z: -4.0, size: 2.0 * pow, color: col, life: 420 }) }
      sparks({ x, y: 2.6, z: -3.7, count: miss ? 10 : perfect ? 60 : 30, speed: 6.5 * pow, color: col, life: 0.55, dz: 1.6, dx: i === 1 ? -2 : 2 })
    } else if (kind === 1) {
      const at = STAR_AT[i]
      ring({ x: at[0], y: at[1], z: at[2], size: (last ? 2.6 : 1.5) * pow, color: i === 1 ? 0xa77dff : col, life: 560 })
      star({ x: at[0], y: at[1], z: at[2] + 0.1, size: 1.1 * pow, color: col, life: 260 })
      sparks({ x: at[0], y: at[1], z: at[2] + 0.1, count: miss ? 8 : perfect ? 46 : 26, speed: 3.2, dy: 2.2, color: col, life: 0.9, spread: 0.5 })
    } else if (kind === 2) {
      const at = STAR_AT[i]
      if (!muzzle(p.hero, v3a)) v3a.set(home.x, 1.8, home.z - 0.7)
      v3a.y += (i - 1) * 0.07; v3b.set(at[0], at[1], at[2] - 0.2); beam(v3a, v3b, col, true)
      star({ x: at[0], y: at[1], z: at[2] + 0.1, size: 0.85 * pow, color: 0xdcffc4, life: 200, rot: 0.785 })
      if (last) ring({ x: 0, y: 3.5, z: -3.9, size: 1.6 * pow, color: col, life: 360 })
      sparks({ x: at[0], y: at[1], z: at[2] + 0.2, count: miss ? 6 : perfect ? 32 : 18, speed: 7, color: col, life: 0.35, size: 0.02, dz: 3 })
    } else if (i === 0) {
      // 錘：貼地橫掃的金色寬弧
      slash({ x, y: 2.0, z: -3.5, size: 1.9 * pow, rz: 0.16, color: col, hot: 0xfff2c8, body: 0.3, age: 40, life: 400, sweep: 150 })
      sparks({ x, y: 2.2, z: -3.7, count: miss ? 10 : 40, speed: 6, color: col, life: 0.6, dx: 3, dz: 1.4 })
    } else {
      // 盾：正面撞出直立衝擊環，腳下震起一圈
      // 環與閃光都在盾前（霸王身上），不蓋住聖騎士自己
      ring({ x: x * 0.6, y: 2.7, z: -4.3, size: 2.3 * pow, color: col, life: 440, age: 90 }); ring({ x: x * 0.8, y: 0.44, z: -3.6, size: 3.0 * pow, color: col, life: 620, ground: true })
      star({ x: x * 0.6, y: 2.6, z: -4.2, size: 1.1 * pow, color: col, life: 260 })
      sparks({ x: x * 0.7, y: 0.7, z: -3.9, count: miss ? 14 : perfect ? 80 : 44, speed: 5, dy: 3.4, color: col, life: 0.8, spread: 1.4 })
    }
    reel = Math.max(reel, miss ? 0.1 : (last ? 0.5 : 0.28) * pow)
    if (p.cam) { if (kind === 3) thud = Math.max(thud, miss ? 0.4 : i ? 1.6 : 0.9); else shake = Math.max(shake, (kind === 0 ? 0.45 : 0.22) * pow) }
  }
  /** 騎士四招：鋼白刀光加餘燼，弧面順著劍走過的平面（直劈立著、橫掃躺平）。完美只加強度 */
  function knightFx(p, i) {
    const home = heroes[p.hero].home, hp = BossCine.heroPose(p, home).pos, g = (p.grades && p.grades[i]) || p.grade || 'good', perfect = g === 'perfect', miss = g === 'miss'
    const pow = miss ? 0.6 : perfect ? 1.25 : 1, col = KIND_COL[0], steel = 0x9fc4ff, x = home.x * 0.45
    if (p.card === 'power') {
      // 一道直劈貫穿霸王，裂痕沿地面往前竄
      slash({ x: hp.x, y: 2.0, z: -3.0, size: 1.7 * pow, rz: -1.57, ry: 1.4, color: steel, hot: 0xeaf2ff, body: 0.35, age: 40, life: 460, sweep: 90, grow: 0.1 })
      if (!miss) { v3a.set(x, 0.55, -3.2); v3b.set(x * 0.3, 0.55, -8.5); beam(v3a, v3b, col, false); v3a.set(x * 0.7, 0.6, -4.2); v3b.set(x * 0.7, 7.4, -4.8); beam(v3a, v3b, 0xcfe2ff, true) }
      ring({ x, y: 0.44, z: -3.3, size: 3.2 * pow, color: col, life: 640, ground: true })
      sparks({ x, y: 0.7, z: -3.6, count: miss ? 14 : perfect ? 120 : 70, speed: 6 * pow, dy: 4.5, color: col, life: 0.8, dz: -3, spread: 0.7 })
      reel = Math.max(reel, 0.62 * pow); if (p.cam) { shake = Math.max(shake, 1.25 * pow); if (perfect) flash = 0.08 }
    } else if (p.card === 'smash' && i === 0) {
      // 貼地橫掃
      slash({ x: hp.x, y: 1.45, z: -2.8, size: 1.6 * pow, rx: -1.4, flip: true, color: steel, hot: 0xeaf2ff, body: 0.3, age: 40, life: 360, sweep: 110 })
      sparks({ x, y: 1.4, z: -3.7, count: miss ? 8 : 34, speed: 6, color: col, life: 0.5, dx: 4, dz: 1.2 })
      reel = Math.max(reel, 0.22 * pow); if (p.cam) shake = Math.max(shake, 0.4 * pow)
    } else if (p.card === 'smash') {
      // 過頂重砸：地面震開兩圈，碎石往上噴
      slash({ x: hp.x, y: 1.8, z: -3.0, size: 1.6 * pow, rz: -1.57, ry: 1.4, color: col, hot: 0xfff0dc, body: 0.3, age: 45, life: 340, sweep: 80 })
      ring({ x, y: 0.44, z: -3.5, size: 4.6 * pow, color: col, life: 800, ground: true }); ring({ x, y: 0.46, z: -3.5, size: 2.4 * pow, color: 0xfff0dc, life: 480, ground: true, age: 80 })
      sparks({ x, y: 0.6, z: -3.7, count: miss ? 16 : perfect ? 120 : 76, speed: 4.6, dy: 5.5, color: 0xffb27a, life: 0.95, spread: 1.8 })
      reel = Math.max(reel, 0.7 * pow); if (p.cam) thud = Math.max(thud, 2.4 * pow)
    } else if (p.card === 'guard') {
      // 劍尖釘進地面：只有自己腳下震一圈
      star({ x: hp.x, y: 0.6, z: hp.z - 0.5, size: 1.1, color: 0xdfeaff, life: 220 })
      ring({ x: hp.x, y: 0.44, z: hp.z - 0.4, size: 2.4 * pow, color: 0x7fb2ff, life: 620, ground: true })
      sparks({ x: hp.x, y: 0.5, z: hp.z - 0.5, count: miss ? 10 : 44, speed: 3.6, dy: 2.6, color: col, life: 0.6, spread: 0.4 })
      reel = Math.max(reel, 0.1); if (p.cam) thud = Math.max(thud, 1.3 * pow)
    } else {
      // 吼聲：從身後一圈圈往外推，不蓋住騎士，餘燼往上捲
      for (const n of [0, 1, 2]) ring({ x: hp.x, y: 1.9, z: hp.z + 0.9 + n * 0.3, size: (1.5 + n * 1.0) * pow, color: n === 1 ? 0xffd0a0 : col, life: 460 + n * 120, age: n ? n * 80 : undefined })
      sparks({ x: hp.x, y: 0.6, z: hp.z, count: miss ? 14 : 70, speed: 2.4, dy: 5, color: col, life: 1.1, spread: 1.2 })
      reel = Math.max(reel, 0.28 * pow); if (p.cam) shake = Math.max(shake, 0.8 * pow)
    }
  }
  /** 三人共用的讀數：評價、強弱、站位 */
  function actInfo(p, i) {
    const g = (p.grades && p.grades[i]) || p.grade || 'good', home = heroes[p.hero].home, kind = BossCine.kindOf(p)
    return { home, hp: BossCine.heroPose(p, home).pos, perfect: g === 'perfect', miss: g === 'miss', pow: g === 'miss' ? 0.6 : g === 'perfect' ? 1.25 : 1, col: KIND_COL[kind], x: home.x * 0.45, last: i === BossCine.beatsOf(p).length - 1 }
  }
  function kick(p, r, s, t) { reel = Math.max(reel, r); if (p.cam) { if (s) shake = Math.max(shake, s); if (t) thud = Math.max(thud, t) } }
  /** 法師：藍紫星光，結晶與隕石 */
  function mageFx(p, i) {
    const { hp, perfect, miss, pow, col, last } = actInfo(p, i), violet = 0xa77dff
    if (p.card === 'power') {
      // 一道細而亮的主光，外面繞一層紫光，貫穿到霸王身後
      if (!muzzle(p.hero, v3a, BossCine.moveOf(1, 'power').tip)) v3a.set(hp.x, 1.9, hp.z - 0.7)
      star({ x: v3a.x, y: v3a.y, z: v3a.z - 0.1, size: 1.0 * pow, color: col, life: 240 })
      v3b.set(0.1, 4.0, -8.5); beam(v3a, v3b, col, false); if (!miss) beam(v3a, v3b, 0xe8f6ff, true)
      for (const n of [0, 1, 2]) { const k = 0.3 + n * 0.22; ring({ x: lerp(v3a.x, 0.1, k), y: lerp(v3a.y, 4, k), z: lerp(v3a.z, -8.5, k), size: (0.55 + n * 0.25) * pow, color: violet, life: 420 + n * 90, age: 60 }) }
      star({ x: 0.05, y: 3.6, z: -3.7, size: 2.0 * pow, color: col, life: 320 }); ring({ x: 0.05, y: 3.6, z: -3.8, size: 2.7 * pow, color: col, life: 600 })
      sparks({ x: 0.05, y: 3.6, z: -3.7, count: miss ? 14 : perfect ? 110 : 64, speed: 7 * pow, color: col, life: 0.8, dz: 2 })
      kick(p, 0.62 * pow, 1.0 * pow); if (p.cam && perfect) flash = 0.08
    } else if (p.card === 'smash') {
      const at = METEOR_AT[i], c = i === 1 ? violet : col, s = last ? 1.6 : 1
      star({ x: at[0], y: at[1], z: at[2] + 0.4, size: 1.3 * s * pow, color: c, life: 280 }); ring({ x: at[0], y: at[1], z: at[2] + 0.2, size: 1.7 * s * pow, color: c, life: 480 })
      if (last) { ring({ x: 0, y: 0.44, z: -3.4, size: 4.8 * pow, color: col, life: 820, ground: true }); ring({ x: 0, y: 0.46, z: -3.4, size: 2.6 * pow, color: violet, life: 560, ground: true, age: 80 }) }
      sparks({ x: at[0], y: at[1], z: at[2] + 0.3, count: miss ? 10 : (perfect ? 56 : 34) * s, speed: 5 * s, dy: 2.6, color: c, life: 0.8, spread: 0.6, dz: 1.5 })
      sparks({ x: at[0], y: at[1], z: at[2] + 0.2, count: miss ? 4 : 18 * s, speed: 3.4, dy: 3, color: 0x6f6480, life: 1.0, spread: 0.7, size: 0.05 })
      kick(p, (last ? 0.7 : 0.3) * pow, last ? 0 : 0.35 * pow, last ? 2.2 * pow : 0)
    } else if (p.card === 'guard') {
      const s = miss ? 0.6 : 1
      frost({ x: hp.x, y: 0.42, z: hp.z - 0.5, size: 3.4 * s, life: 1500 }); star({ x: hp.x + 0.2, y: 0.6, z: hp.z - 0.4, size: 1.0 * pow, color: 0xd6f2ff, life: 220 })
      for (let n = 0; n < (miss ? 3 : 7); n++) { const a = -0.9 + n * 0.3; smoke({ x: hp.x + Math.sin(a) * 0.7, y: 0.6, z: hp.z - 0.7 - Math.cos(a) * 0.5, size: 0.8, vx: Math.sin(a) * 2.2, vy: 0.2, vz: -Math.cos(a) * 3.2, color: 0x9fcfe6, life: 1000 }) }
      sparks({ x: hp.x, y: 0.55, z: hp.z - 0.5, count: miss ? 10 : 54, speed: 3, dy: 2.4, color: 0xbfeaff, life: 0.9, spread: 0.6, size: 0.022 })
      kick(p, 0.1, 0, 1.0 * pow)
    } else if (i === 0) {
      // 低：掌心按地，光從腳邊的地面亮起
      ring({ x: hp.x, y: 0.44, z: hp.z, size: 1.9 * pow, color: violet, life: 760, ground: true }); ring({ x: hp.x, y: 0.46, z: hp.z, size: 1.1, color: col, life: 520, ground: true, age: 60 })
      sparks({ x: hp.x, y: 0.5, z: hp.z, count: miss ? 10 : 36, speed: 0.9, dy: 2.2, color: violet, life: 1.0, spread: 1.4 }); kick(p, 0.05, 0.15)
    } else {
      // 高：光柱從地面升起，立環放在身後
      v3a.set(hp.x, 0.4, hp.z + 0.9); v3b.set(hp.x, 7.5, hp.z + 1.2); beam(v3a, v3b, col, false)
      for (const n of [0, 1]) ring({ x: hp.x, y: 1.8 + n * 0.7, z: hp.z + 0.9 + n * 0.2, size: (1.3 + n * 0.8) * pow, color: n ? violet : col, life: 640 + n * 160, age: 40 })
      ring({ x: hp.x, y: 0.44, z: hp.z, size: 3.6 * pow, color: col, life: 860, ground: true })
      sparks({ x: hp.x, y: 0.7, z: hp.z + 0.3, count: miss ? 14 : 80, speed: 1.6, dy: 4.6, color: 0xbfe6ff, life: 1.3, spread: 1.4 }); kick(p, 0.2 * pow, 0.4 * pow)
    }
  }
  /** 弓手：葉綠箭光、灰綠煙、琥珀色信號彈 */
  function archerFx(p, i) {
    const { home, hp, perfect, miss, pow, col, last } = actInfo(p, i)
    if (!muzzle(p.hero, v3a)) v3a.set(home.x, 1.8, home.z - 0.7)
    if (p.card === 'power') {
      // 一箭貫穿：箭身亮白、風壓環沿路張開、霸王身後噴出去
      v3b.set(0, 3.9, -9); beam(v3a, v3b, col, false); if (!miss) beam(v3a, v3b, 0xf4ffe6, true)
      star({ x: v3a.x, y: v3a.y, z: v3a.z - 0.2, size: 0.9 * pow, color: 0xdcffc4, life: 180, rot: 0.785 })
      for (const n of [0, 1, 2]) { const k = 0.12 + n * 0.13; ring({ x: lerp(v3a.x, 0, k), y: lerp(v3a.y, 3.9, k), z: lerp(v3a.z, -9, k), size: (0.6 + n * 0.35) * pow, color: 0xdcffc4, life: 360 + n * 80, age: 40 }) }
      star({ x: 0, y: 3.4, z: -3.7, size: 1.9 * pow, color: col, life: 260, rot: 0.785 }); ring({ x: 0, y: 3.4, z: -3.8, size: 2.4 * pow, color: col, life: 520 })
      sparks({ x: 0, y: 3.4, z: -3.8, count: miss ? 12 : perfect ? 100 : 60, speed: 6 * pow, color: col, life: 0.6, dz: -6, size: 0.024 })
      sparks({ x: hp.x, y: 0.5, z: hp.z, count: 24, speed: 3, dy: 1, dz: 2, color: 0xb9a48c, life: 0.6, spread: 0.7 })
      kick(p, 0.6 * pow, 0.95 * pow); if (p.cam && perfect) flash = 0.07
    } else if (p.card === 'smash') {
      const at = [[-0.7, 4.3, -3.9], [0.7, 3.6, -3.9], [0, 2.8, -3.7]][i]
      v3b.set(at[0], at[1], at[2] - 0.3); beam(v3a, v3b, col, true); if (last && !miss) { v3a.x += 0.08; beam(v3a, v3b, 0xf4ffe6, true) }
      star({ x: at[0], y: at[1], z: at[2] + 0.2, size: (last ? 1.6 : 0.95) * pow, color: 0xdcffc4, life: 220, rot: 0.785 }); ring({ x: at[0], y: at[1], z: at[2], size: (last ? 2.4 : 1.3) * pow, color: col, life: 420 })
      sparks({ x: at[0], y: at[1], z: at[2] + 0.2, count: miss ? 8 : last ? 64 : 28, speed: 6.5, color: col, life: 0.5, size: 0.024, dz: 2.5 })
      if (last) { ring({ x: hp.x, y: 0.44, z: hp.z, size: 1.8, color: 0xb9a48c, life: 520, ground: true }); sparks({ x: hp.x, y: 0.5, z: hp.z, count: 26, speed: 2.8, dy: 1.4, color: 0xb9a48c, life: 0.6, spread: 0.6 }) }
      kick(p, (last ? 0.55 : 0.26) * pow, (last ? 0.7 : 0.25) * pow)
    } else if (p.card === 'guard') {
      const gx = hp.x, gz = hp.z - 1.25
      v3b.set(gx, 0.45, gz); beam(v3a, v3b, 0xdcffc4, true); ring({ x: gx, y: 0.44, z: gz, size: 1.8 * pow, color: col, life: 460, ground: true })
      // 前面只留貼地的薄煙，厚的往兩側與身後捲，人還看得到
      const N = miss ? 5 : 12
      for (let n = 0; n < N; n++) { const a = n / N * Math.PI * 2, back = Math.cos(a) > -0.2; smoke({ x: gx + Math.sin(a) * 0.5, y: back ? 0.9 : 0.45, z: gz + Math.cos(a) * 0.5 + (back ? 0.6 : 0), size: back ? 1.25 : 0.7, vx: Math.sin(a) * 3.4, vy: back ? 0.8 : 0.1, vz: Math.cos(a) * 3.4, color: 0x8f9c86, life: 1400 }) }
      sparks({ x: gx, y: 0.5, z: gz, count: 30, speed: 3.4, dy: 2, color: 0xb9a48c, life: 0.5, spread: 0.4 }); kick(p, 0.08, 0, 0.8 * pow)
    } else if (i === 0) {
      glows[3].userData.from = { x: v3a.x, y: v3a.y + 0.4, z: v3a.z }
      star({ x: v3a.x, y: v3a.y + 0.3, z: v3a.z, size: 0.8, color: 0xffd27a, life: 180, rot: 0.785 }); sparks({ x: v3a.x, y: v3a.y + 0.2, z: v3a.z, count: 18, speed: 2, dy: 3, color: 0xffb85a, life: 0.4 }); kick(p, 0.05, 0.2)
    } else {
      const x = home.x * 0.9, y = FLARE_TOP.y, z = FLARE_TOP.z
      star({ x, y, z, size: 2.4 * pow, color: 0xffd27a, life: 420 }); star({ x, y, z, size: 1.5 * pow, color: col, life: 520, rot: 0.785 }); ring({ x, y, z, size: 2.6 * pow, color: 0xffc46a, life: 760 })
      sparks({ x, y, z, count: miss ? 30 : 150, speed: 4.4, dy: 0.4, color: 0xffc46a, life: 1.5, size: 0.034 }); sparks({ x, y, z, count: miss ? 10 : 60, speed: 2.6, dy: -0.6, color: col, life: 1.7, size: 0.028 }); kick(p, 0.2 * pow, 0.5 * pow)
    }
  }
  /** 聖騎士：聖金光柱、巨錘、盾牆 */
  function paladinFx(p, i) {
    const { hp, perfect, miss, pow, col, x, last } = actInfo(p, i), white = 0xfff2c8
    if (p.card === 'power') {
      // 錘落地的同時，光柱從天上貫下來
      v3a.set(x * 0.6, 11, -4.4); v3b.set(x * 0.6, 0.4, -3.9); beam(v3a, v3b, col, false); if (!miss) beam(v3a, v3b, white, true)
      slash({ x: hp.x, y: 1.8, z: -3.0, size: 1.55 * pow, rz: -1.57, ry: 1.4, color: col, hot: white, body: 0.3, age: 45, life: 360, sweep: 90 })
      ring({ x, y: 0.44, z: -3.4, size: 4.0 * pow, color: col, life: 780, ground: true }); star({ x: x * 0.6, y: 2.4, z: -3.7, size: 1.9 * pow, color: col, life: 300 })
      sparks({ x, y: 0.7, z: -3.6, count: miss ? 14 : perfect ? 120 : 72, speed: 5 * pow, dy: 5, color: col, life: 1.0, spread: 1.2 })
      kick(p, 0.66 * pow, 0, 2.2 * pow); if (p.cam && perfect) flash = 0.08
    } else if (p.card === 'smash') {
      const at = hammerHit(heroes[p.hero].home)
      star({ x: at.x, y: at.y, z: at.z + 0.2, size: 2.6 * pow, color: col, life: 340 }); ring({ x: at.x, y: at.y, z: at.z, size: 3.2 * pow, color: white, life: 520 })
      ring({ x: 0, y: 0.44, z: -3.4, size: 5.4 * pow, color: col, life: 900, ground: true }); ring({ x: 0, y: 0.46, z: -3.4, size: 3.0 * pow, color: white, life: 560, ground: true, age: 90 })
      sparks({ x: at.x, y: at.y, z: at.z + 0.1, count: miss ? 20 : perfect ? 140 : 96, speed: 7 * pow, dy: 2, color: col, life: 0.9, spread: 1.0, dz: 2 })
      sparks({ x: 0, y: 0.6, z: -3.4, count: miss ? 8 : 50, speed: 4, dy: 5, color: 0xffdf9a, life: 1.0, spread: 2.4 })
      kick(p, 0.85 * pow, 0, 3.0 * pow); if (p.cam && perfect) flash = 0.1
    } else if (p.card === 'guard') {
      star({ x: hp.x, y: 0.7, z: hp.z - 0.6, size: 1.2 * pow, color: white, life: 240 }); ring({ x: hp.x, y: 0.44, z: hp.z - 0.5, size: 3.0 * pow, color: col, life: 700, ground: true })
      for (const n of [-1, 0, 1]) { v3a.set(hp.x + n * 0.75, 0.4, hp.z - 0.75 + Math.abs(n) * 0.25); v3b.set(hp.x + n * 0.75, n ? 2.1 : 2.7, hp.z - 0.75 + Math.abs(n) * 0.25); beam(v3a, v3b, col, true) }
      sparks({ x: hp.x, y: 0.5, z: hp.z - 0.6, count: miss ? 10 : 60, speed: 3.4, dy: 3.2, color: col, life: 0.8, spread: 0.8 }); kick(p, 0.12, 0, 1.6 * pow)
    } else {
      // 錘敲盾：盾面濺光，一下比一下大；最後一下從腳下升起光
      const s = 0.8 + i * 0.35
      star({ x: hp.x + 0.12, y: 1.45, z: hp.z - 0.62, size: 0.75 * s * pow, color: white, life: 180 }); ring({ x: hp.x, y: 0.44, z: hp.z, size: 1.5 * s * pow, color: col, life: 520 + i * 90, ground: true })
      sparks({ x: hp.x + 0.12, y: 1.45, z: hp.z - 0.62, count: miss ? 6 : 16 + i * 12, speed: 3.6, color: col, life: 0.45, size: 0.022 })
      if (last) { for (const n of [0, 1]) ring({ x: hp.x, y: 1.9, z: hp.z + 0.9 + n * 0.3, size: (1.6 + n) * pow, color: n ? white : col, life: 620 + n * 160, age: 40 }); sparks({ x: hp.x, y: 0.6, z: hp.z + 0.2, count: miss ? 14 : 70, speed: 1.8, dy: 4.6, color: 0xffdf9a, life: 1.2, spread: 1.3 }) }
      kick(p, 0.08 + 0.08 * i, 0, 0.5 + i * 0.4)
    }
  }
  const CONFIRM_COL = [
    { shard: 0xa9caff, guard: 0x8db8ff, heal: 0xffb060 },
    { shard: 0xb9a0ff, guard: 0x9fe4ff, heal: 0xa8dcff },
    { shard: 0xc8f59a, guard: 0xa9b89a, heal: 0xb6f08a },
    { shard: 0xffd873, guard: 0xffd468, heal: 0xffdf9a },
  ]
  /** 伺服器確認成功才有的效果：碎盾、全隊減傷、全隊回血。各角色自己的顏色與質感 */
  function confirmFx(p) {
    const a = p.act, kind = BossCine.kindOf(p), C = CONFIRM_COL[kind]; if (p.confirmed || p.card === 'steady' || !C || !a || p.impactT === null || p.abort || p.t - p.impactT < BossCine.lastBeat(p) + 60) return
    p.confirmed = true
    if (a.shieldBroken) {
      star({ x: 0, y: CHEST.y, z: CHEST.z + 0.3, size: 2.0, color: C.shard, life: 260 }); ring({ x: 0, y: CHEST.y - 0.4, z: CHEST.z, size: 3.4, color: C.shard, life: 560 })
      sparks({ x: 0, y: CHEST.y - 0.4, z: CHEST.z + 0.2, count: 130, speed: 8, dy: 1.5, color: C.shard, life: 1.0, spread: 1.6, size: 0.034 })
    }
    if (!a.guarded && !a.rallied) return
    // 冰霜緩刀：寒氣爬到霸王腳下，格擋變寬是因為刀真的慢了
    if (a.guarded && kind === 1) { frost({ x: 0, y: 0.45, z: -3.4, size: 3.2, life: 1300 }); sparks({ x: 0, y: 3.4, z: -3.6, count: 50, speed: 1.4, dy: -0.8, color: 0xd6f2ff, life: 1.2, spread: 1.8, size: 0.022 }) }
    for (const v of heroes) {
      if (!v.group.visible || v.downed) continue
      const x = v.group.position.x, z = v.group.position.z
      if (a.guarded) {
        ring({ x, y: 0.44, z, size: 1.9, color: C.guard, life: 900, ground: true }); ring({ x, y: 1.5, z: z + 0.6, size: 1.3, color: C.guard, life: 760, age: 70 }) // 立環放在身後，不蓋住臉
        sparks({ x, y: 0.6, z: z - 0.4, count: 20, speed: 1.2, dy: 2.4, color: C.guard, life: 0.9, spread: 0.8 })
      } else {
        ring({ x, y: 0.44, z, size: 2.0, color: KIND_COL[kind], life: 800, ground: true })
        sparks({ x, y: 0.5, z, count: 34, speed: 0.9, dy: 4.2, color: C.heal, life: 1.2, spread: 0.8 })
      }
    }
  }
  const ACT_FX = [knightFx, mageFx, archerFx, paladinFx], OWN_CARDS = { power: 1, smash: 1, guard: 1, rally: 1 }
  // 特寫中看不到的隊友也在出招：打在霸王身上的光照常，從他們身上發出來的收掉，不然畫面裡會有憑空的光球與光束
  let quiet = false
  function hidden(p) { return !p.cam && !!out.shot && !out.party }
  function ownFx(p) { return OWN_CARDS[p.card] && ACT_FX[BossCine.kindOf(p)] }
  function onBeat(p, i) { const fx = ownFx(p); quiet = hidden(p); if (fx) fx(p, i); else basicFx(p, i); quiet = false }
  /** 每一拍判定的回饋，落在霸王身上，不蓋住英雄 */
  function onTick(grade) {
    if (grade !== 'perfect') return
    const h = env.mySeat(), kind = kindAt(h); star({ x: heroes[h].home.x * 0.45, y: 3.0, z: -3.6, size: 1.0, color: KIND_COL[kind], life: 220, rot: 0.785 })
  }
  function onImpact(p) {
    // 從杖頭、指尖、弓弦射出去的，要等骨架貼到接觸格才開火
    if (ownFx(p)) { if (p.style === 'ranged' || BossCine.kindOf(p) === 2) late.push(p); else onBeat(p, 0); return }
    if (p.card === 'steady' && BossCine.takesOf(BossCine.kindOf(p), 'steady')) {
      if (BossCine.kindOf(p) === 2) late.push(p); else onBeat(p, 0)
      return
    }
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
  let parryNo = 0, tilt = 0, near = 0, nearAt = -1
  /** 格擋：接觸點的火花、環與鏡頭反應依角色；last：這一輪最後一刀，鏡頭繞近銜接反擊 */
  function onParry(last) {
    parryNo += 1
    const seat = env.mySeat(), h = heroes[seat] || heroes[0], kind = kindAt(seat), side = parryNo % 2 ? 1 : -1, big = last ? 1.35 : 1
    const at = BossCine.moveOf(kind, 'parryAt')[parryNo % 2], x = h.home.x * 0.94 + at[0], y = at[1], z = h.home.z - 0.95, col = KIND_COL[kind]
    // 斬波被打碎：紅光往霸王那邊倒飛
    sparks({ x, y: y - 0.2, z: z - 0.2, count: 26, speed: 5, color: 0xff3a1e, life: 0.5, dz: -5, spread: 0.9 })
    if (kind === 0) {
      // 兩刃相擊：細而硬的白星，火花沿刀身斜飛
      star({ x, y, z, size: 1.25 * big, life: 220, color: 0xdfeaff, rot: 0.5 })
      slash({ x, y: y - 0.1, z: z - 0.1, size: 0.55, rz: side * 0.9, color: 0x9fc4ff, hot: 0xffffff, body: 0.3, age: 50, life: 170, sweep: 60, flip: side < 0 })
      sparks({ x, y, z, count: last ? 110 : 64, speed: 8.5, color: col, life: 0.55, dx: side * 4, dy: 3, size: 0.02 })
      shake = Math.max(shake, 0.9); tilt = side * 0.075 * big; punch = 0.55
    } else if (kind === 1) {
      // 結界漣漪：兩圈錯開的青紫光環，碎光慢慢飄起
      ring({ x, y: y - 0.25, z: z - 0.1, size: 1.35 * big, color: col, life: 620 }); ring({ x, y: y - 0.25, z: z - 0.25, size: 1.9 * big, color: 0xa77dff, life: 760, age: 90 })
      star({ x, y, z, size: 0.8 * big, life: 260, color: col, rot: 0.785 })
      sparks({ x, y: y - 0.2, z, count: last ? 70 : 40, speed: 2.2, dy: 1.8, color: col, life: 1.1, spread: 1.1, size: 0.024 })
      shake = Math.max(shake, 0.3); punch = 0.35
    } else if (kind === 2) {
      // 弓身一撥：斬波被切成兩道細光斜斜滑開
      v3a.set(x, y, z); v3b.set(x + side * 2.4, y + 1.5, z - 1.2); beam(v3a, v3b, 0xff6a4a, true); v3b.set(x - side * 0.8, y - 1.2, z + 2.2); beam(v3a, v3b, col, true)
      star({ x, y, z, size: 0.9 * big, life: 170, color: 0xdcffc4, rot: 0.785 })
      sparks({ x, y, z, count: last ? 54 : 32, speed: 7, color: col, life: 0.35, dx: side * 6, size: 0.018 })
      shake = Math.max(shake, 0.4); tilt = side * -0.05 * big; punch = 0.25
    } else {
      // 整面盾頂住：盾前直立金環、腳下震起一圈，只有上下震
      ring({ x, y: y - 0.45, z: z - 0.15, size: 1.3 * big, color: col, life: 420 }); ring({ x: h.home.x, y: 0.43, z: h.home.z - 0.3, size: 2.6 * big, color: col, life: 560, ground: true })
      star({ x, y: y - 0.3, z: z - 0.1, size: 1.1 * big, life: 240, color: 0xffe7a8 })
      sparks({ x: h.home.x, y: 0.6, z: h.home.z - 0.5, count: last ? 70 : 40, speed: 3.4, dy: 2.6, color: col, life: 0.7, spread: 1.4 })
      thud = Math.max(thud, 1.7 * big); punch = 0.4
    }
    flash = last ? 0.06 : 0.03; if (last) nearAt = 0
    reactAll('Parry')
  }
  function onDodge(i, pillar) {
    const seat = env.mySeat(), h = heroes[seat]; if (!h) return
    const dir = BossCine.dodgeSide(h.home.x, pillar, i), kind = kindAt(seat), col = KIND_COL[kind]
    if (kind === 1) sparks({ x: h.home.x, y: 1.5, z: h.home.z, count: 46, speed: 1.6, dy: 1.4, color: col, life: 0.8, spread: 1.0 })
    else sparks({ x: h.home.x, y: 0.5, z: h.home.z, count: kind === 3 ? 34 : 20, speed: 2.4, dy: 1.2, dx: dir * -2, color: kind === 3 ? col : 0xb9a48c, life: 0.5, spread: 0.7 })
    if (kind === 3) thud = Math.max(thud, 0.8); else tilt = dir * (kind === 2 ? 0.06 : 0.035)
    reactAll('Dodge', dir)
  }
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
  function reactAll(kind, dir) { const i = env.mySeat(); if (heroes[i]) heroReact[i] = { kind, t: 0, dir: dir || 1, from: heroReact[i] ? heroes[i].off : null } }
  // 反擊的畫面主角：自己；自己倒地時改拍第一位站著的隊友
  let lead = -1, crossT = 0
  function findLead() { const me = env.mySeat(); if (heroes[me] && !heroes[me].downed) return me; const i = heroes.findIndex((v) => v.group.visible && !v.downed); return i < 0 ? me : i }
  const leadSeat = () => (lead < 0 ? findLead() : lead)
  const slotFor = (i) => { const me = leadSeat(); return i === me ? 0 : i < me ? i + 1 : i }
  /** 反擊的第 i 下。爆光一律落在霸王身上（z 約 -4 以後），不蓋住英雄 */
  function counterFx(i) {
    const seat = leadSeat(), kind = kindAt(seat), col = KIND_COL[kind], c = BossCine.counterSpot(0, kind), x = c.x * 0.55
    if (kind === 0) {
      // 兩刀分開落下，第二刀補成叉：鋼白刀光，刀緣才帶餘燼
      slash({ x, y: 2.75, z: -4.35, size: 1.95, rz: i ? -0.85 : 0.6, ry: 0.15, flip: !!i, color: 0xa9caff, hot: 0xffffff, body: 0.45, age: 45, life: i ? 480 : 420, sweep: 90, grow: 0.08 })
      sparks({ x, y: 2.9, z: -4.1, count: i ? 130 : 70, speed: 10, color: col, life: 0.9, size: 0.032, dx: i ? -4 : 4, dz: 2 })
      if (i) { ring({ x, y: 2.9, z: -4.5, size: 3.4, color: col, life: 620 }); star({ x, y: 3.1, z: -4.5, size: 1.5, color: 0xdfeaff, life: 260, rot: 0.785 }) }
      shake = Math.max(shake, i ? 1.7 : 1.1)
    } else if (kind === 1) {
      if (i === 0) {
        // 杖頭砸下：霸王腳下綻開法陣，碎光往上抽
        ring({ x: 0, y: 0.45, z: -4.0, size: 4.2, color: 0xa77dff, life: 1100, ground: true }); ring({ x: 0, y: 0.47, z: -4.0, size: 2.8, color: col, life: 900, ground: true, age: 90 })
        sparks({ x: 0, y: 0.7, z: -4.0, count: 90, speed: 2.6, dy: 7, color: 0xa77dff, life: 1.2, spread: 3.0 }); shake = Math.max(shake, 0.5)
      } else {
        // 左掌轟出：粗光束貫到胸口
        if (!muzzle(seat, v3a, ['HandL', 0.2])) v3a.set(c.x, 1.8, c.z - 0.6)
        v3b.set(0, 3.7, -4.4); beam(v3a, v3b, col, false)
        for (const n of [0, 1, 2]) ring({ x: STAR_AT[n][0], y: STAR_AT[n][1], z: -4.4, size: 1.9 + n * 0.7, color: n === 1 ? 0xa77dff : col, life: 560 + n * 160, age: 20 + n * 40 })
        star({ x: 0, y: 3.7, z: -4.3, size: 1.7, color: col, life: 320 }); sparks({ x: 0, y: 3.7, z: -4.2, count: 120, speed: 6, dy: 2, color: col, life: 1.1, spread: 0.8 }); shake = Math.max(shake, 1.1)
      }
    } else if (kind === 2) {
      if (i === 0) {
        // 貼臉滿弓：一箭貫穿，兩道風壓跟在旁邊
        if (!muzzle(seat, v3a)) v3a.set(c.x, 0.35 + c.y + 1.7, c.z - 0.6)
        for (const o of [[0, 0], [-0.16, 0.12], [0.16, -0.1]]) { v3b.set(o[0] * 3, 3.7 + o[1] * 3, -7.5); beam(v3a, v3b, o[0] ? col : 0xe9ffd8, true) }
        star({ x: 0, y: 3.6, z: -4.4, size: 1.3, color: 0xdcffc4, life: 200, rot: 0.785 }); sparks({ x: 0, y: 3.6, z: -4.4, count: 60, speed: 6, color: col, life: 0.45, dz: -8, size: 0.02 }); shake = Math.max(shake, 0.7)
      } else {
        // 箭從背後穿出才炸開
        ring({ x: 0, y: 3.6, z: -4.8, size: 3.2, color: col, life: 460 }); ring({ x: 0, y: 3.6, z: -4.9, size: 1.8, color: 0xdcffc4, life: 380, age: 80 })
        sparks({ x: 0, y: 3.6, z: -4.6, count: 120, speed: 11, color: col, life: 0.6, size: 0.024 }); shake = Math.max(shake, 1)
      }
    } else if (i === 0) {
      // 重錘砸地：兩圈地震環，碎光被震得往上跳
      slash({ x, y: 2.1, z: -4.1, size: 1.7, rz: -1.1, color: col, hot: 0xfff2c8, body: 0.3, age: 60, life: 300, sweep: 80 })
      ring({ x, y: 0.44, z: -3.5, size: 5.4, color: col, life: 900, ground: true }); ring({ x, y: 0.46, z: -3.5, size: 3.0, color: 0xfff2c8, life: 560, ground: true, age: 90 })
      sparks({ x, y: 0.6, z: -3.6, count: 110, speed: 4.5, dy: 6, color: col, life: 1.0, spread: 2.4 }); thud = 3
    } else {
      // 盾擊把霸王頂開
      ring({ x: x * 0.6, y: 2.7, z: -4.5, size: 3.6, color: col, life: 560, age: 60 }); star({ x: x * 0.6, y: 2.7, z: -4.5, size: 1.5, color: 0xffe7a8, life: 260 })
      sparks({ x: x * 0.6, y: 2.4, z: -4.3, count: 100, speed: 9, color: col, life: 0.8, dz: -2, size: 0.032 }); thud = Math.max(thud, 2)
    }
    if (i) reel = Math.max(reel, 0.55)
    flash = i ? 0.05 : 0.1
  }
  let allies = [] // 隊友同時反擊：特寫裡看不到人，用各自顏色的命中光表示
  function onCounterHit() {
    counterFx(0); allies = []
    for (let i = 0; i < heroes.length; i++) if (i !== leadSeat() && heroes[i].group.visible && !heroes[i].downed) allies.push({ left: 70 + allies.length * 80, col: KIND_COL[kindAt(i)], at: STAR_AT[allies.length % 3] })
  }
  function stepAllies(dv) {
    allies = allies.filter((a) => {
      a.left -= dv; if (a.left > 0) return true
      star({ x: a.at[0] * 2.2, y: a.at[1] + 0.5, z: -4.6, size: 1.1, color: a.col, life: 240 }); sparks({ x: a.at[0] * 2.2, y: a.at[1] + 0.5, z: -4.5, count: 34, speed: 6, color: a.col, life: 0.6 }); return false
    })
  }

  /** 陣位跟著站位走。出招中的人由演出帶位，其他人滑步過去 */
  let camX = 0
  function stepHomes(dv, perfs, counter) {
    // 反擊中站位坍塌：鏡頭與出手都用舊陣位，收招要退回時才換到新陣位（這一刻位置還沒開始動，不會跳）
    const hold = counter && counter.t < T.COUNTER_IMPACT + BossCine.COUNTER_HOLD
    for (let i = 0; i < heroes.length; i++) {
      const v = heroes[i]; if (!v.goal || hold) continue
      const k = counter || perfs.some((p) => p.hero === i && !p.abort) ? 1 : 1 - Math.exp(-dv * 0.007)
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
    while (late.length) { const p = late.shift(); if (p.card === 'steady' || ownFx(p)) onBeat(p, 0); else impactFx(p) }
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
    const perfs = D.perfs(); for (const p of perfs) confirmFx(p)
    if (!counter) lead = -1; else if (lead < 0) lead = findLead()
    const me0 = heroes[env.mySeat()] || heroes[0]
    stepHomes(dv, perfs, counter); stepAllies(dv)
    for (let i = 0; i < heroes.length; i++) {
      const v = heroes[i]; if (!v.group.visible) continue
      let pose = null
      if (counter && v.downed) pose = null
      else if (counter) pose = BossCine.counterHero(counter.t, v.home, slotFor(i), v.kind)
      else { for (const p of perfs) if (p.hero === i) pose = BossCine.heroPose(p, v.home) }
      let x = v.home.x, y = 0, z = v.home.z, lean = 0, roll = 0, clip = null, clipT = 0, snap = false
      const r = heroReact[i]; v.ghosted = 1
      v.off = null
      if (pose) {
        x = pose.pos.x; y = pose.pos.y; z = pose.pos.z; lean = pose.lean; clip = pose.clip; clipT = pose.clipT; snap = pose.snap
        heroReact[i] = null
        if (pose.dash && v.seen > 0.5) trail(i, counter ? KIND_COL[v.kind] : 0x6fb7ff, counter ? 80 : 75, 260, counter ? 0.42 : 0.9)
      } else if (r) {
        r.t += dv
        const dur = r.kind === 'Dodge' ? BossCine.DODGE_MS : r.kind === 'Parry' ? 420 : 520
        if (r.t >= dur) heroReact[i] = null
        else if (r.kind === 'Dodge') {
          const d = BossCine.dodgePose(v.kind, r.t, r.dir)
          x += d.x; y = d.y; z += d.z; roll = d.roll; v.ghosted = d.seen; clip = 'Dodge'; clipT = clamp(0.06 + r.t / 1000, 0.033, 0.5)
          if (r.t < 190 && v.kind !== 3) trail(i, KIND_COL[v.kind], v.kind === 1 ? 90 : 60, 380)
        } else if (r.kind === 'Parry') { const s = 1 - smooth(40, dur, r.t); z += [0.24, 0.1, 0.18, 0.34][v.kind] * s; const pc = BossCine.moveOf(v.kind, 'parry')
          if (pc) { clip = pc[parryNo % 2]; clipT = Math.min(0.5, BossCine.moveOf(v.kind, 'parryContact') + r.t / 1000) } else { clip = 'Parry'; clipT = clamp(0.167 + r.t / 1400, 0, 0.55) }
          snap = r.t < 30 }
        else { const s = smooth(0, 60, r.t) * (1 - smooth(150, dur, r.t)); z += 0.55 * s; lean = -0.22 * s; clip = 'Hit'; clipT = clamp(0.1 + r.t / 1000, 0, 0.6) }
        const c = BossCine.carry(r.from, r.t); x += c.x; y += c.y; z += c.z; roll += c.roll
        v.off = { x: x - v.home.x, y, z: z - v.home.z, roll }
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

    stepActs(perfs, dv)
    stepMotes(perfs.find((p) => p.card === 'steady' && BossCine.kindOf(p) === 1) || null, dv)

    // 霸王
    const D0 = f.def
    let rear = 0, bossClip = null, bossT = 0, bossSnap = false
    const bp = D0 ? BossCine.bossPose(f.defElapsed, D0.hits, D0.results, D0.at, D0.feintAt) : null
    if (bp) { rear = bp.rear; bossClip = bp.clip; bossT = bp.clipT; bossSnap = Math.abs(bp.lead) < 20 }
    const side = me0.home.x > 1 ? -0.5 : 0.5 // 斬波面向防守鏡頭；右路的鏡頭在另一側
    for (let i = 0; i < waves.length; i++) {
      const m = waves[i]
      const w = D0 && i < D0.hits.length ? BossCine.waveAt(D0.hits[i] - f.defElapsed, D0.results[i]) : null
      m.visible = !!w
      if (!w) continue
      const st = (WAVE_STYLE[D0.id] || WAVE_STYLE.abyss_slash)[i] || { rz: 0, s: 2.4 }
      const u = m.material.uniforms
      m.position.set(lerp(0, BossCine.LANE_X[D0.lane] * 0.94, w.k), st.ground ? lerp(0.9, 0.35, Math.min(1, w.k)) : lerp(3.4, 1.35, Math.min(1, w.k)), lerp(-4.2, 1.05, w.k))
      m.rotation.set(st.ground ? -0.25 : 0, st.ground ? 0 : side, st.rz); m.scale.setScalar(st.s * lerp(0.55, 1, Math.min(1, w.k)))
      u.uFade.value = w.fade; u.uSeed.value = i * 4.7
      if (w.k > 0.1 && w.k < 1 && dv > 0) sparks({ x: m.position.x, y: m.position.y, z: m.position.z, count: 2, speed: 2.5, color: 0xff3a1e, spread: st.s * 1.1, life: 0.4, size: 0.02 })
    }
    const cr = counter ? BossCine.counterReel(counter.t) : 0
    reel *= Math.exp(-dv * 0.0052)
    if (!bossClip) {
      let q = -1
      if (counter) { if (counter.hit) q = (counter.t - T.COUNTER_IMPACT) * 0.55 }
      else for (const p of perfs) if (p.impactT !== null && !p.abort && p.grade !== 'miss') { const since = p.t - p.impactT, hits = BossCine.beatsOf(p).filter((b) => b <= since); q = Math.max(q, since - hits[hits.length - 1]) }
      if (q >= 0 && q < 480) { bossClip = 'Hit'; bossT = clamp(0.12 + q / 1000, 0, 0.6); bossSnap = q < 30 }
    }
    const boss = env.getBossAnim(); if (boss) boss.drive(bossClip, bossT, bossSnap)
    sink = clamp(sink + (f.won ? dv / 1500 : -dv / 300), 0, 1)
    const sk = sink * sink
    // 反擊演完才陷進斷橋，否則霸王往前沉會蓋住落點
    stuck += ((f.stuck && !counter ? 1 : 0) - stuck) * (1 - Math.exp(-dv * 0.006))
    const st0 = stuck, strain = st0 * Math.sin(uTime.value * 9) * 0.025
    out.rear = rear
    bossGroup.position.set(0, -5.2 + Math.sin(uTime.value * 1.55) * 0.22 * (1 - sk) - sk * 11 - st0 * 1.5, -5.8 + st0 * 0.9 + rear * 0.9 - reel * 0.9 - cr * 0.95 - sk * 1.5)
    bossGroup.rotation.set(0.12 + rear * 0.14 - reel * 0.16 - cr * 0.2 - sk * 0.35 + st0 * 0.16, strain, cr * 0.05 + st0 * 0.09 * (f.stuckLane === 0 ? 1 : -1) + strain)

    // 鏡位
    const kd = 1 - Math.exp(-f.realDt * 0.007)
    // 右路的防守機位在英雄另一側，混合過去會穿過英雄與石柱：停在原鏡，等選單或反擊開始時直接切
    const across = !f.defending && defW > 0.02 && me0.home.x > 1
    out.cut = false; crossT = across ? crossT + f.realDt : 0
    if (across && (counter || f.menuOpen || crossT > 900)) { out.cut = f.menuOpen && !counter; defW = 0; near = 0 }
    else if (!across) defW += ((f.defending && !counter ? 1 : 0) - defW) * kd
    // 最後一刀格擋後繞近，直到輪到我方或反擊開始
    if (across) nearAt = -1
    else if (counter || !f.defending) nearAt = -1; else if (nearAt >= 0) nearAt += f.realDt
    near = across ? near : nearAt < 0 ? near * (1 - kd) : smooth(0, 420, nearAt)
    vig += ((counter ? 0.7 : f.defending ? 1 : 0) - vig) * kd
    let c = null, star = env.mySeat()
    const me = heroes[counter ? lead : env.mySeat()] || heroes[0]
    if (counter) { star = lead; c = BossCine.counterCam(counter.t, me.home, f.narrow, 0, me.kind, camera.aspect) }
    else for (const p of perfs) if (p.cam && !(f.menuOpen && !p.own)) { // 自己正在選招時，隊友出招不搶鏡頭
      // 出招當下就決定從哪側拍，石柱中途碎掉也不換邊
      if (p.camPillar === undefined) p.camPillar = f.pillarX
      star = p.hero
      c = BossCine.attackCam(p, heroes[p.hero].home, BossCine.heroPose(p, heroes[p.hero].home).pos, f.narrow, p.camPillar, camera.aspect)
    }
    out.path = counter ? [me.home, BossCine.counterSpot(0, me.kind)] : null
    cam.w = c ? c.w : 0; out.shot = c && c.w ? c.id : ''; out.star = star; out.party = !!(c && c.party)
    if (c) { cam.pos.set(c.pos.x, c.pos.y, c.pos.z); cam.look.set(c.look.x, c.look.y, c.look.z); cam.fov = c.fov; cam.roll = c.roll }
    out.sway = 1 - Math.max(cam.w, defW * 0.55)
    ovU.uBar.value = counter ? BossCine.counterBars(counter.t) : 0
    ovU.uSpeed.value = c && c.speed && !red ? c.speed : 0
    ovU.uVig.value = vig
    flash *= Math.exp(-dv * 0.011); ovU.uFlash.value = red ? flash * 0.3 : flash
    tilt *= Math.exp(-dv * 0.0085); thud *= Math.exp(-dv * 0.009); shake *= Math.exp(-dv * 0.0075); punch *= Math.exp(-dv * 0.0085)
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
    const me = heroes[env.mySeat()] || heroes[0], g = BossCine.guardCam(me.home, camera.aspect, me.kind, near)
    v3a.set(g.pos.x, g.pos.y + rigY, g.pos.z); basePos.lerp(v3a, dw)
    v3a.set(g.look.x, g.look.y + rigY, g.look.z); baseLook.lerp(v3a, dw)
    let fov = lerp(base.fov, g.fov, dw)
    v3a.copy(cam.pos); v3a.y += rigY; basePos.lerp(v3a, w)
    v3a.copy(cam.look); v3a.y += rigY; baseLook.lerp(v3a, w)
    fov = lerp(fov, cam.fov, w)
    let roll = cam.roll * w
    out.guard = dw > 0.3
    if (!red) {
      roll += tilt
      const t = uTime.value * 1000, s = shake * 0.075
      basePos.y += Math.sin(t * 0.055) * thud * 0.07 // 聖騎士：只有上下震
      basePos.x += Math.sin(t * 0.071) * s; basePos.y += Math.sin(t * 0.093 + 1.3) * s; roll += Math.sin(t * 0.059 + 0.6) * s * 0.14
      v3b.copy(baseLook).sub(basePos).normalize(); basePos.addScaledVector(v3b, punch * 0.75); fov -= punch * 3
    }
    if (out.debugCam) { const d = out.debugCam; basePos.set(d[0], d[1] + rigY, d[2]); baseLook.set(d[3], d[4] + rigY, d[5]); fov = d[6]; roll = 0 }
    camera.position.copy(basePos); camera.lookAt(baseLook); camera.rotateZ(roll)
    if (Math.abs(camera.fov - fov) > 0.001) { camera.fov = fov; camera.updateProjectionMatrix() }
    faceFx()
  }
  function cancel() {
    for (const m of slashes.concat(rings, stars, beams, motes, waves, ghosts, glows, meteors, smokes, frosts, [hammer])) { m.visible = false; m.userData.age = -1 }
    for (let i = 0; i < heroReact.length; i++) heroReact[i] = null
    for (let i = 0; i < SN; i++) sMeta.setX(i, -100)
    sMeta.needsUpdate = true
    flash = 0; shake = 0; thud = 0; punch = 0; reel = 0; tilt = 0; near = 0; nearAt = -1; allies = []; cam.w = 0
  }
  return Object.assign(out, {
    sunk: () => sink >= 0.9, lead: leadSeat,
    update, cancel, warm, addHero, dropHero, onImpact, onBeat, onTick, onParry, onDodge, onHit, onCounterHit, onCounterBeat: counterFx, onRubble, onGleam, onAftershock, sparks,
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
