// 合金彈頭風格 2 人線上合作橫向捲軸射擊（IRON SLUG / 鋼鐵突擊）前端引擎
// 由 /api/arcade/assets/metalslug.js 動態載入，零外部美術依賴，程序化像素風繪製＋Web Audio 復古街機音效

export const METALSLUG_CLIENT_JS = String.raw`(() => {
  'use strict'
  const api = window.__ARCADE_BRIDGE__
  if (!api) return

  const $ = (id) => document.getElementById(id)
  const cv = $('metal-cv')
  const stageEl = $('metal-stage')
  if (!cv || !stageEl) return
  const ctx = cv.getContext('2d')
  if (!ctx) return

  // ── 內部復古寬螢幕解析度（640x360，16:9 清晰像素風）──
  const W = 640
  const H = 360
  const GROUND_Y = 304
  cv.width = W
  cv.height = H

  const STAGES = {
    jungle: {
      id: 'jungle',
      name: '🌴 M1 叢林瀑布',
      length: 3400,
      bossX: 3120,
      bossName: 'IRON FORTRESS 鐵壁巨獸',
      bossType: 'fortress',
      bossMaxHp: 160,
      diff: 1.0,
      tankX: 1380,
      skyTop: '#1d4d6b',
      skyMid: '#4c93a8',
      skyBot: '#f3d7a8',
      farColor: '#3a626b',
      farHighlight: '#618f96',
      midColor: '#254a3f',
      midHighlight: '#3b6e56',
      groundTop: '#6b9436',
      groundTopLight: '#97c44b',
      groundBody: '#6e492c',
      groundDark: '#472d19',
    },
    beach: {
      id: 'beach',
      name: '🏖️ M2 搶灘殘骸',
      length: 3600,
      bossX: 3320,
      bossName: 'GIANT HERMIT 巨螯裝甲蟹',
      bossType: 'hermit',
      bossMaxHp: 190,
      diff: 1.1,
      tankX: 1460,
      skyTop: '#1e6091',
      skyMid: '#4ea8de',
      skyBot: '#d9f0ff',
      farColor: '#48768f',
      farHighlight: '#7ba6bd',
      midColor: '#1d6f8a',
      midHighlight: '#48cae4',
      groundTop: '#e0b36b',
      groundTopLight: '#f5d491',
      groundBody: '#b88346',
      groundDark: '#875b2c',
    },
    desert: {
      id: 'desert',
      name: '🏜️ M3 沙漠峽谷',
      length: 3700,
      bossX: 3420,
      bossName: 'SAND SCORPION 沙暴重砲車',
      bossType: 'scorpion',
      bossMaxHp: 210,
      diff: 1.2,
      tankX: 1520,
      skyTop: '#5c1d2e',
      skyMid: '#b84a39',
      skyBot: '#f7b267',
      farColor: '#7a3538',
      farHighlight: '#a65146',
      midColor: '#5e2b27',
      midHighlight: '#8c4435',
      groundTop: '#d48b47',
      groundTopLight: '#f0b169',
      groundBody: '#8f4d28',
      groundDark: '#5e2f17',
    },
    citadel: {
      id: 'citadel',
      name: '🏚️ M4 廢墟要塞',
      length: 3800,
      bossX: 3500,
      bossName: 'SKY DREADNOUGHT 赤紅女武神',
      bossType: 'gunship',
      bossMaxHp: 240,
      diff: 1.3,
      tankX: 1580,
      skyTop: '#120e21',
      skyMid: '#3d1e38',
      skyBot: '#a84e39',
      farColor: '#251e33',
      farHighlight: '#3d3252',
      midColor: '#302436',
      midHighlight: '#4a3852',
      groundTop: '#6e7482',
      groundTopLight: '#9ca3af',
      groundBody: '#3d404a',
      groundDark: '#23252d',
    },
  }

  const WEAPONS = {
    P: { name: 'PISTOL', label: 'P', fireRate: 0.14, dmg: 2, speed: 560, ammoAdd: 999, color: '#fde047' },
    H: { name: 'HEAVY MACHINE GUN', label: 'H', fireRate: 0.065, dmg: 2, speed: 640, ammoAdd: 180, color: '#fb923c' },
    S: { name: 'SHOTGUN', label: 'S', fireRate: 0.34, dmg: 12, speed: 460, ammoAdd: 30, color: '#f87171' },
    R: { name: 'ROCKET LAUNCHER', label: 'R', fireRate: 0.3, dmg: 10, speed: 410, ammoAdd: 32, color: '#38bdf8' },
    F: { name: 'FLAME SHOT', label: 'F', fireRate: 0.08, dmg: 3, speed: 340, ammoAdd: 70, color: '#facc15' },
  }

  // ── 離屏像素精靈烘焙引擎（手繪像素矩陣，零外部依賴、真街機像素美術）──
  function bakeSprite(pal, rows, scale = 2) {
    const h = rows.length
    const w = rows[0].length
    const c = document.createElement('canvas')
    c.width = w * scale
    c.height = h * scale
    const g = c.getContext('2d')
    for (let y = 0; y < h; y++) {
      const row = rows[y]
      for (let x = 0; x < w; x++) {
        const ch = row[x]
        const col = pal[ch]
        if (col) {
          g.fillStyle = col
          g.fillRect(x * scale, y * scale, scale, scale)
        }
      }
    }
    return c
  }

  function bakeFlash(rows, scale = 2, fill = '#fff7ed', edge = '#fb923c') {
    const h = rows.length
    const w = rows[0].length
    const c = document.createElement('canvas')
    c.width = w * scale
    c.height = h * scale
    const g = c.getContext('2d')
    for (let y = 0; y < h; y++) {
      const row = rows[y]
      for (let x = 0; x < w; x++) {
        const ch = row[x]
        if (ch !== '.' && ch !== ' ') {
          g.fillStyle = ch === 'k' ? edge : fill
          g.fillRect(x * scale, y * scale, scale, scale)
        }
      }
    }
    return c
  }

  function makeCommandoPal(isP1) {
    return {
      k: '#0f172a',
      h: isP1 ? '#b45309' : '#3b2416',
      H: isP1 ? '#f59e0b' : '#6b442a',
      b: isP1 ? '#dc2626' : '#eab308',
      B: isP1 ? '#f87171' : '#fef08a',
      s: '#fed7aa',
      S: '#e0a070',
      w: '#ffffff',
      v: isP1 ? '#e2e8f0' : '#38bdf8',
      V: isP1 ? '#94a3b8' : '#0284c7',
      u: isP1 ? '#cbd5e1' : '#7dd3fc',
      g: '#334155',
      p: isP1 ? '#475569' : '#3f6212',
      P: isP1 ? '#334155' : '#2a420d',
      t: '#78350f',
      T: '#451a03',
      y: '#facc15',
    }
  }

  const CMD_IDLE = [
    '....kkkkkk......',
    '...kHHhHHhk.....',
    '..kHhhHHhhk.....',
    'kkbBBBBBBbkk....',
    '.kksssssssk.....',
    '...kSsswksk.....',
    '...kSsssssk.....',
    '....kSsssk......',
    '...kkvvvvkk.....',
    '..kSsvvvVvsk....',
    '..kSsvvvVvsk....',
    '...kkvVyvvkk....',
    '...kggggggk.....',
    '...kppkkppk.....',
    '...kpPkkPpK.....'.replace('K', 'k'),
    '...kppkkppk.....',
    '...kppkkppk.....',
    '..ktttkktttk....',
    '..kTTTkkTTTk....',
    '..kkkkkkkkkk....',
  ]
  const CMD_RUN1 = [
    '....kkkkkk......',
    '...kHHhHHhk.....',
    '..kHhhHHhhk.....',
    'kkbBBBBBBbkk....',
    '.kksssssssk.....',
    '...kSsswksk.....',
    '...kSsssssk.....',
    '....kSsssk......',
    '...kkvvvvkk.....',
    '..kSsvvvVvsk....',
    '..kSsvvvVvsk....',
    '...kkvVyvvkk....',
    '...kggggggk.....',
    '..kppk..kppk....',
    '.kppk....kPpk...',
    '.kPpk.....kppk..',
    'ktttk.....ktttk.',
    'kTTTk.....kTTTk.',
    'kkkkk.....kkkkk.',
    '................',
  ]
  const CMD_RUN2 = [
    '................',
    '....kkkkkk......',
    '...kHHhHHhk.....',
    '..kHhhHHhhk.....',
    'kkbBBBBBBbkk....',
    '.kksssssssk.....',
    '...kSsswksk.....',
    '...kSsssssk.....',
    '....kSsssk......',
    '...kkvvvvkk.....',
    '..kSsvvvVvsk....',
    '..kSsvvvVvsk....',
    '...kkvVyvvkk....',
    '...kggggggk.....',
    '....kppkppk.....',
    '....kpPkPpk.....',
    '...ktttktttk....',
    '...kTTTkTTTk....',
    '...kkkkkkkkk....',
    '................',
  ]
  const CMD_CROUCH = [
    '................',
    '................',
    '................',
    '................',
    '....kkkkkk......',
    '...kHHhHHhk.....',
    '..kHhhHHhhk.....',
    'kkbBBBBBBbkk....',
    '.kksssssssk.....',
    '...kSsswksk.....',
    '...kSsssssk.....',
    '..kkvvvvvvkk....',
    '.kSsvvvVvvvsk...',
    '..kkggggggkk....',
    '..kppppppPPk....',
    '.kppPkkkppPpk...',
    '.ktttk..ktttk...',
    '.kTTTk..kTTTk...',
    '.kkkkk..kkkkk...',
    '................',
  ]

  const REBEL_PAL = {
    k: '#0f172a',
    m: '#65a30d',
    M: '#84cc16',
    d: '#3f6212',
    s: '#fde68a',
    S: '#d4a359',
    c: '#a3a352',
    C: '#6b7038',
    b: '#451a03',
    g: '#334155',
    G: '#94a3b8',
    r: '#dc2626',
    R: '#f87171',
  }
  const GREN_PAL = { ...REBEL_PAL, m: '#b91c1c', M: '#ef4444', d: '#7f1d1d', c: '#991b1b', C: '#6b1212' }

  const EN_WALK1 = [
    '....kkkkkkk.....',
    '...kMMmmmmdk....',
    '..kmmmmmmmmmk...',
    '..kkkkkkkkkkk...',
    '...kSssksSk.....',
    '...kSsssssk.....',
    '..kkcccccckk....',
    '.kbbkccccCck....',
    '.kbbkccccCck....',
    '..kkggggggkk....',
    '...kcckkcck.....',
    '..kcck..kCck....',
    '..kCck...kcck...',
    '.kbbbk...kbbbk..',
    '.kkkkk...kkkkk..',
  ]
  const EN_WALK2 = [
    '................',
    '....kkkkkkk.....',
    '...kMMmmmmdk....',
    '..kmmmmmmmmmk...',
    '..kkkkkkkkkkk...',
    '...kSssksSk.....',
    '...kSsssssk.....',
    '..kkcccccckk....',
    '.kbbkccccCck....',
    '.kbbkccccCck....',
    '..kkggggggkk....',
    '....kcckcck.....',
    '....kCckCck.....',
    '...kbbbkbbbk....',
    '...kkkkkkkkk....',
  ]

  const POW_PAL = {
    k: '#0f172a',
    w: '#f8fafc',
    W: '#cbd5e1',
    s: '#fed7aa',
    S: '#d99b66',
    o: '#d97706',
    O: '#92400e',
    y: '#facc15',
  }
  const POW_TIED = [
    '...kkkkkkkk.....',
    '..kwwwwwwwwk....',
    '..kwWssssWwk....',
    '..kwsksskwwk....',
    '..kwwwwwwwwk....',
    '...kwwwwwwk.....',
    '...kWwwwwWk.....',
    '...kkoooook.....',
    '..kyyyyyyyyk....',
    '...kooooOok.....',
    '..kyyyyyyyyk....',
    '...kooooOok.....',
    '...ksskkssk.....',
    '...kSSkkSSk.....',
    '...kkkkkkkk.....',
  ]
  const POW_SALUTE = [
    '...kkkkkkkk..kk.',
    '..kwwwwwwwwkksk.',
    '..kwWssssWwkksk.',
    '..kwsksskwwksk..',
    '..kwwwwwwwwksk..',
    '...kwwwwwwksk...',
    '...kWwwwwWkk....',
    '...kkoooook.....',
    '...kooooOok.....',
    '...kooooOok.....',
    '...kooooOok.....',
    '...ksskkssk.....',
    '...kSSkkSSk.....',
    '...ksskkssk.....',
    '...kkkkkkkk.....',
  ]
  const POW_RUN1 = [
    '...kkkkkkkk.....',
    '..kwwwwwwwwk....',
    '..kwWssssWwk....',
    '..kwsksskwwk....',
    'kk.kwwwwwwwwk.kk',
    'ksk.kwwwwwwk.ksk',
    '.kskkkoooookksk.',
    '..kkkooooOokkk..',
    '....kooooOok....',
    '...kssk..kssk...',
    '..kssk....kSSk..',
    '.kSSk......kssk.',
    '.kkkk......kkkk.',
    '................',
    '................',
  ]
  const POW_RUN2 = [
    '................',
    '...kkkkkkkk.....',
    '..kwwwwwwwwk....',
    '..kwWssssWwk....',
    '..kwsksskwwk....',
    '.kkwwwwwwwwkk...',
    'ksk.kwwwwwwkksk.',
    '.kk.kkoooook.kk.',
    '....kooooOok....',
    '....kooooOok....',
    '....ksskssk.....',
    '....kSSkSSk.....',
    '....kkkkkkk.....',
    '................',
    '................',
  ]

  const TANK_PAL = {
    k: '#0f172a',
    w: '#f8fafc',
    l: '#e2e8f0',
    m: '#94a3b8',
    d: '#475569',
    D: '#1e293b',
    c: '#38bdf8',
    C: '#bae6fd',
    y: '#facc15',
    r: '#ef4444',
  }
  const TANK_BODY = [
    '.........kkkkkkkkkkkkk............',
    '.......kkwwwwwwwwlllllkk..........',
    '......kwllllllllllllmmmkk.........',
    '.....kwllllmmmmmmCCccmmmdk........',
    '....kkllllmmmmmmmccccmmmddk.......',
    '...kddmmmmmmmmmmmccccmmmddkk......',
    '..kkkkkkkkkkkkkkkkkkkkkkkkkkk.....',
    '.kwllllllwwwwwwwwllllllllllmmk....',
    'kwllllyyyllllllmmmmmmmmlllllmmk...',
    'kllllrryylllllmmmmmmmmmmllllmmk...',
    'klllllllmmmmmmmmmmmmmmmmlllllyk...',
    'kmmmmmmmmmmmmmmmmmmmmmmmmmmmdyk...',
    'kddmmmmmmmmmmmmmmmmmmmmmmmmdddk...',
    '.kdddddddddddddddddddddddddddk....',
    '..kkkkkkkkkkkkkkkkkkkkkkkkkkk.....',
  ]

  const HELI_PAL = {
    k: '#0f172a',
    l: '#84cc16',
    m: '#4d7c0f',
    d: '#365314',
    c: '#38bdf8',
    C: '#bae6fd',
    r: '#dc2626',
    g: '#475569',
  }
  const HELI_BODY = [
    '..........kkkk................',
    '......kkkkllllkkkk............',
    '....kkllllmmmmmmmmkk..........',
    '...kCCccmmmmmmmmmmmmkkkkkkkkkk',
    '..kCCcccmmmmmmmmmmmmmmmmdmmmkr',
    '..kcccccmmmmmmmmmmddddddddmmkr',
    '..kdddddmmmmmmmmmmdddddkkkkkkk',
    '...kdddddddddddddddddk........',
    '....kkgggggggggggggkk.........',
    '......kk..kkkk..kk............',
  ]

  const TRUCK_PAL = {
    k: '#0f172a',
    l: '#84cc16',
    m: '#4d7c0f',
    d: '#365314',
    r: '#dc2626',
    y: '#facc15',
    c: '#38bdf8',
    C: '#bae6fd',
    g: '#334155',
    G: '#64748b',
  }
  const TRUCK_BODY = [
    '....kkkkkkkkkk......................',
    '...krrrrrrrrrrk.....................',
    'kkkrrryyrrrrrrk.....................',
    '..krrrrrrrrrrrk.....kkkkkkkkkk......',
    '.kkkkkkkkkkkkkkkkkkkllllllllmmk.....',
    'kllllllllllllmmmmmmklCCccmmmmmmk....',
    'klllmmmmmmmmmmmmmmmklccccmmmmmmmk...',
    'klllmmmmmmmmmmmmmmmklccccmmmmmmmk...',
    'kmmmmmmmmmmmmmmmmmmkmmmmmmmmmmmyk...',
    'kddddddddddddddddddkddddddddddddk...',
    '.kgggggggggggggggggggggggggggggk....',
    '..kkkkkkkkkkkkkkkkkkkkkkkkkkkkk.....',
  ]

  const CRATE_PAL = { k: '#0f172a', l: '#f59e0b', m: '#b45309', d: '#78350f', s: '#cbd5e1' }
  const CRATE_GRID = [
    'kkkkkkkkkkkkkkkk',
    'ksllllllllllllsk',
    'kllmmmmmmmmmmllk',
    'klmlddddddddmllk',
    'klmmlmmmmmmlmmlk',
    'klmmmlmmmmlmmmlk',
    'klmdmmlmmlmdmmlk',
    'klmmmmllllmmmmlk',
    'klmmmmllllmmmmlk',
    'klmdmmlmmlmdmmlk',
    'klmmmlmmmmlmmmlk',
    'klmmlmmmmmmlmmlk',
    'klmlddddddddmllk',
    'kllmmmmmmmmmmllk',
    'ksddddddddddddsk',
    'kkkkkkkkkkkkkkkk',
  ]

  const BARREL_PAL = { k: '#0f172a', h: '#fca5a5', r: '#ef4444', d: '#991b1b', y: '#facc15', o: '#ea580c' }
  const BARREL_GRID = [
    '..kkkkkkkkkk..',
    '.khhrrrrrrddk.',
    'kddrrrrrrrrddk',
    'khhrrrrrrrrddk',
    'khhrrrrrrrrddk',
    'kddrrrrrrrrddk',
    'kyyyyyyyyyyyyk',
    'kyykykkyykkyyk',
    'kyykykkyykkyyk',
    'kyyyyyyyyyyyyk',
    'khhrrrrrrrrddk',
    'khhrrrrrrrrddk',
    'kddrrrrrrrrddk',
    'khhrrrrrrrrddk',
    'khhrrrrrrrrddk',
    'kddrrrrrrrrddk',
    '.kddddddddddk.',
    '..kkkkkkkkkk..',
  ]

  const SPR = {
    p1: {
      idle: bakeSprite(makeCommandoPal(true), CMD_IDLE, 2),
      run1: bakeSprite(makeCommandoPal(true), CMD_RUN1, 2),
      run2: bakeSprite(makeCommandoPal(true), CMD_RUN2, 2),
      crouch: bakeSprite(makeCommandoPal(true), CMD_CROUCH, 2),
    },
    p2: {
      idle: bakeSprite(makeCommandoPal(false), CMD_IDLE, 2),
      run1: bakeSprite(makeCommandoPal(false), CMD_RUN1, 2),
      run2: bakeSprite(makeCommandoPal(false), CMD_RUN2, 2),
      crouch: bakeSprite(makeCommandoPal(false), CMD_CROUCH, 2),
    },
    soldier: {
      w1: bakeSprite(REBEL_PAL, EN_WALK1, 2),
      w2: bakeSprite(REBEL_PAL, EN_WALK2, 2),
      f1: bakeFlash(EN_WALK1, 2),
    },
    grenadier: {
      w1: bakeSprite(GREN_PAL, EN_WALK1, 2),
      w2: bakeSprite(GREN_PAL, EN_WALK2, 2),
      f1: bakeFlash(EN_WALK1, 2),
    },
    pow: {
      tied: bakeSprite(POW_PAL, POW_TIED, 2),
      salute: bakeSprite(POW_PAL, POW_SALUTE, 2),
      run1: bakeSprite(POW_PAL, POW_RUN1, 2),
      run2: bakeSprite(POW_PAL, POW_RUN2, 2),
    },
    tank: {
      body: bakeSprite(TANK_PAL, TANK_BODY, 2),
      flash: bakeFlash(TANK_BODY, 2),
    },
    heli: {
      body: bakeSprite(HELI_PAL, HELI_BODY, 2),
      flash: bakeFlash(HELI_BODY, 2),
    },
    truck: {
      body: bakeSprite(TRUCK_PAL, TRUCK_BODY, 2),
      flash: bakeFlash(TRUCK_BODY, 2),
    },
    crate: {
      normal: bakeSprite(CRATE_PAL, CRATE_GRID, 2),
      flash: bakeFlash(CRATE_GRID, 2, '#fef08a', '#f97316'),
    },
    barrel: {
      normal: bakeSprite(BARREL_PAL, BARREL_GRID, 2),
      flash: bakeFlash(BARREL_GRID, 2, '#fff7ed', '#facc15'),
    },
  }

  // ── AI 雪碧圖素材庫（Neo Geo 風手繪像素圖集；載入完成前自動沿用程序化精靈）──
  // p1/p2: 4x2（待機／跑步 x3、持槍待機／蹲射／向上射擊／小刀）
  // enemies: 4x2（步槍兵／開火兵／擲彈兵／盾兵；POW 綁縛／敬禮／狂奔 x2）
  // vehicles: 3x2（戰車／直升機／裝甲車；木箱／油桶／爆炸）
  // bosses: 2x2（鐵壁巨獸／巨螯裝甲蟹／沙暴重砲車／赤紅女武神）
  const ART_SRC = {
    p1: ['p1_sheet.png', 4, 2, 64, 64],
    p2: ['p2_sheet.png', 4, 2, 64, 64],
    enemies: ['enemies_sheet.png', 4, 2, 64, 64],
    vehicles: ['vehicles_sheet.png', 3, 2, 112, 84],
    bosses: ['bosses_sheet.png', 2, 2, 184, 136],
    bg_jungle: ['bg_jungle.png', 1, 1, 640, 360],
    bg_beach: ['bg_beach.png', 1, 1, 640, 360],
    bg_desert: ['bg_desert.png', 1, 1, 640, 360],
    bg_citadel: ['bg_citadel.png', 1, 1, 640, 360],
  }
  const ART = {}
  for (const key of Object.keys(ART_SRC)) {
    const def = ART_SRC[key]
    const rec = { img: new Image(), ready: false, cols: def[1], rows: def[2], cw: def[3], ch: def[4] }
    rec.img.onload = () => { rec.ready = rec.img.naturalWidth > 0 }
    rec.img.src = '/api/arcade/assets/metal/' + def[0]
    ART[key] = rec
  }
  const ART_FLASH = new Map()
  function artReady(key) {
    const a = ART[key]
    return Boolean(a && a.ready && a.img.naturalWidth > 0)
  }
  function artFlashCanvas(key, col, row) {
    const a = ART[key]
    const cacheKey = key + ':' + col + ':' + row
    const cached = ART_FLASH.get(cacheKey)
    if (cached) return cached
    const c = document.createElement('canvas')
    c.width = a.cw
    c.height = a.ch
    const g = c.getContext('2d')
    g.imageSmoothingEnabled = false
    g.drawImage(a.img, col * a.cw, row * a.ch, a.cw, a.ch, 0, 0, a.cw, a.ch)
    g.globalCompositeOperation = 'source-in'
    g.fillStyle = '#fff7ed'
    g.fillRect(0, 0, a.cw, a.ch)
    ART_FLASH.set(cacheKey, c)
    return c
  }
  function drawArt(key, col, row, dx, dy, dw, dh, flash) {
    const a = ART[key]
    if (!a || !a.ready) return false
    const src = flash ? artFlashCanvas(key, col, row) : a.img
    if (flash) {
      ctx.drawImage(src, 0, 0, a.cw, a.ch, dx, dy, dw, dh)
    } else {
      ctx.drawImage(src, col * a.cw, row * a.ch, a.cw, a.ch, dx, dy, dw, dh)
    }
    return true
  }

  // ── Web Audio 復古街機音效合成器 ──
  function playSfx(type) {
    if (!api.sfxOn || !api.sfxOn()) return
    const ac = api.getAudioCtx && api.getAudioCtx()
    if (!ac) return
    if (ac.state === 'suspended') ac.resume().catch(() => {})
    const now = ac.currentTime
    const mkNoise = (dur, freq, gainVal, q = 1) => {
      const len = Math.max(1, Math.floor(ac.sampleRate * dur))
      const buf = ac.createBuffer(1, len, ac.sampleRate)
      const data = buf.getChannelData(0)
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
      const src = ac.createBufferSource()
      src.buffer = buf
      const flt = ac.createBiquadFilter()
      flt.type = 'bandpass'
      flt.frequency.setValueAtTime(freq, now)
      flt.Q.value = q
      const g = ac.createGain()
      g.gain.setValueAtTime(gainVal, now)
      g.gain.exponentialRampToValueAtTime(0.001, now + dur)
      src.connect(flt).connect(g).connect(ac.destination)
      src.start(now)
      src.stop(now + dur)
    }
    const mkTone = (oscType, f1, f2, dur, gainVal, delay = 0) => {
      const osc = ac.createOscillator()
      const g = ac.createGain()
      osc.type = oscType
      osc.frequency.setValueAtTime(f1, now + delay)
      if (f2 !== f1) osc.frequency.exponentialRampToValueAtTime(Math.max(20, f2), now + delay + dur)
      g.gain.setValueAtTime(gainVal, now + delay)
      g.gain.exponentialRampToValueAtTime(0.001, now + delay + dur)
      osc.connect(g).connect(ac.destination)
      osc.start(now + delay)
      osc.stop(now + delay + dur)
    }

    if (type === 'pistol') {
      mkTone('square', 420, 120, 0.07, 0.11)
      mkNoise(0.05, 1600, 0.08)
    } else if (type === 'hmg') {
      mkTone('sawtooth', 310, 95, 0.055, 0.1)
      mkNoise(0.04, 1200, 0.09)
    } else if (type === 'shotgun') {
      mkNoise(0.2, 650, 0.22, 0.6)
      mkTone('sawtooth', 160, 45, 0.16, 0.16)
    } else if (type === 'rocket') {
      mkNoise(0.24, 900, 0.14, 0.8)
      mkTone('triangle', 220, 90, 0.2, 0.12)
    } else if (type === 'flame') {
      mkNoise(0.11, 520, 0.1, 0.5)
    } else if (type === 'knife') {
      mkTone('triangle', 900, 260, 0.07, 0.12)
    } else if (type === 'jump') {
      mkTone('square', 180, 420, 0.1, 0.08)
    } else if (type === 'boom') {
      mkNoise(0.36, 220, 0.26, 0.5)
      mkTone('sawtooth', 110, 28, 0.34, 0.18)
    } else if (type === 'bigboom') {
      mkNoise(0.65, 140, 0.32, 0.4)
      mkTone('sawtooth', 90, 22, 0.6, 0.22)
    } else if (type === 'pickup') {
      mkTone('square', 523, 523, 0.07, 0.11, 0)
      mkTone('square', 659, 659, 0.07, 0.11, 0.07)
      mkTone('square', 784, 1046, 0.16, 0.13, 0.14)
    } else if (type === 'pow') {
      mkTone('triangle', 440, 660, 0.08, 0.12, 0)
      mkTone('triangle', 660, 880, 0.14, 0.12, 0.08)
    } else if (type === 'hurt') {
      mkTone('sawtooth', 260, 70, 0.22, 0.16)
    } else if (type === 'start') {
      mkTone('square', 392, 392, 0.09, 0.11, 0)
      mkTone('square', 523, 523, 0.09, 0.11, 0.1)
      mkTone('square', 659, 659, 0.09, 0.11, 0.2)
      mkTone('square', 784, 784, 0.24, 0.13, 0.3)
    } else if (type === 'victory') {
      const notes = [523, 659, 784, 1046, 784, 1046]
      notes.forEach((n, i) => mkTone('square', n, n, i === 5 ? 0.35 : 0.1, 0.12, i * 0.11))
    }
  }

  // ── 房間與連線狀態 ──
  let roomState = null
  let selectedStageId = 'jungle'
  let localMode = false // 單機即時試玩 fallback
  let activeRound = 0
  let syncTimer = 0
  let syncInFlight = false
  let pendingBossDamage = 0
  let pendingKilled = new Set()
  let pendingRescued = new Set()
  let pendingBroken = new Set()
  let pendingTankAction = 'none'

  // ── 操控狀態（鍵盤 + 手機觸控共用）──
  const keys = {
    left: false,
    right: false,
    up: false,
    down: false,
    fire: false,
    jump: false,
    grenade: false,
    tank: false,
  }
  const prevKeys = { jump: false, grenade: false, tank: false }

  // ── 遊戲世界狀態 ──
  let world = null

  function seededRand(seed) {
    let s = seed >>> 0
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0
      return s / 4294967296
    }
  }

  function createWorld(stageId, seed, bossMaxHp) {
    const st = STAGES[stageId] || STAGES.jungle
    const rng = seededRand(seed || 2025)
    const enemies = []
    const pows = []
    const crates = []
    const barrels = []
    const platforms = []

    // 高台與橋樑平台（高度 68px / 126px，輕鬆一跳即可上台、連跳上二樓）
    for (let px = 420; px < st.bossX - 420; px += 460) {
      platforms.push({ x: px, y: GROUND_Y - 68, w: 132, h: 14 })
      if (rng() > 0.35) {
        platforms.push({ x: px + 128, y: GROUND_Y - 126, w: 104, h: 14 })
      }
    }

    // 沿路生成戰俘 POW（第一位在 x=320 送重機槍 H，讓開局就爽快！）
    const weaponDrops = ['H', 'S', 'R', 'F', 'H', 'S']
    let powIdx = 0
    for (let x = 320; x < st.bossX - 280; x += 500) {
      pows.push({
        id: 'pow_' + powIdx,
        x,
        y: GROUND_Y,
        tied: true,
        rescued: false,
        saluteTimer: 0,
        dropPending: false,
        fleeing: false,
        drop: weaponDrops[powIdx % weaponDrops.length],
        anim: 0,
      })
      powIdx++
    }

    // 可破壞彈藥木箱 / 沙包
    let crateIdx = 0
    for (let x = 280; x < st.bossX - 240; x += 360) {
      crates.push({
        id: 'crate_' + crateIdx,
        x: x + Math.floor(rng() * 50),
        y: GROUND_Y,
        hp: 4,
        maxHp: 4,
        flash: 0,
        broken: false,
        drop: crateIdx % 3 === 0 ? 'GRENADE' : crateIdx % 3 === 1 ? 'SCORE' : weaponDrops[crateIdx % weaponDrops.length],
      })
      crateIdx++
    }

    // DANGER 爆裂油桶（打爆引發連環大爆炸）
    let barrelIdx = 0
    for (let x = 420; x < st.bossX - 220; x += 430) {
      barrels.push({
        id: 'barrel_' + barrelIdx++,
        x: x + Math.floor(rng() * 60),
        y: GROUND_Y,
        hp: 3,
        flash: 0,
        exploded: false,
      })
    }

    // 漸進式叛軍波次（開局友善、中段漸強、後段載具戰，拒絕一開始就地獄！）
    let eIdx = 0
    const diff = st.diff || 1.0
    const addEnemy = (type, x, y, hp, score) => {
      enemies.push({
        id: 'en_' + eIdx++,
        type, // 'soldier' | 'grenadier' | 'shield' | 'heli' | 'truck'
        x,
        y,
        vx: 0,
        vy: 0,
        hp,
        maxHp: hp,
        facing: -1,
        fireCd: 1.5 + rng() * 1.4,
        aimGlint: 0,
        flash: 0,
        anim: rng() * 10,
        alive: true,
        score,
        baseY: y,
      })
    }

    const waveStep = Math.round(240 / Math.sqrt(diff))
    for (let x = 450; x < st.bossX - 260; x += waveStep) {
      const progress = (x - 450) / Math.max(1, st.bossX - 710)
      const r = rng()
      if (progress < 0.3) {
        // 前段 30%：只有標準步兵，讓玩家熟悉節奏並拿重機槍
        addEnemy('soldier', x, GROUND_Y, 3, 200)
        if (rng() > 0.65) addEnemy('soldier', x + 58, GROUND_Y, 3, 200)
      } else if (progress < 0.62) {
        // 中段：加入投彈兵與少量盾牌兵
        if (r < 0.5) {
          addEnemy('soldier', x, GROUND_Y, 3, 200)
          if (rng() > 0.55) addEnemy('soldier', x + 56, GROUND_Y, 3, 200)
        } else if (r < 0.8) {
          addEnemy('grenadier', x, GROUND_Y, 4, 300)
        } else {
          addEnemy('shield', x, GROUND_Y, 6, 450)
        }
      } else {
        // 後段（拿到戰車後）：混入直升機與裝甲車
        if (r < 0.36) {
          addEnemy('soldier', x, GROUND_Y, 3, 200)
        } else if (r < 0.58) {
          addEnemy('grenadier', x, GROUND_Y, 4, 300)
        } else if (r < 0.74) {
          addEnemy('shield', x, GROUND_Y, 6, 450)
        } else if (r < 0.88) {
          addEnemy('heli', x + 40, 108 + Math.floor(rng() * 28), 10, 700)
        } else {
          addEnemy('truck', x + 30, GROUND_Y, 15, 1000)
        }
      }
    }

    // 關底 BOSS
    const boss = {
      type: st.bossType,
      name: st.bossName,
      x: st.bossX + 180,
      y: st.bossType === 'gunship' ? 118 : GROUND_Y,
      hp: bossMaxHp || st.bossMaxHp,
      maxHp: bossMaxHp || st.bossMaxHp,
      active: false,
      dead: false,
      flash: 0,
      recoil: 0,
      phase: 1,
      attackTimer: 2.1,
      attackIdx: 0,
      nextAttack: 1,
      telegraph: 0,
      deathTimer: 0,
      hoverT: 0,
    }

    const tankX = st.tankX || 1440
    const me = api.getMe ? api.getMe() : { uid: 'local', name: 'P1' }
    const mySlot = roomState && roomState.players && roomState.players[me.uid] ? roomState.players[me.uid].slot : 0

    return {
      stageId,
      stage: st,
      time: 0,
      hitStop: 0,
      cameraX: 0,
      shake: 0,
      bannerText: 'MISSION START!',
      bannerSub: st.name,
      bannerTimer: 2.0,
      goArrowTimer: 0,
      platforms,
      enemies,
      pows,
      crates,
      barrels,
      pickups: [],
      bullets: [],
      eBullets: [],
      grenades: [],
      particles: [],
      blasts: [],
      muzzleFlashes: [],
      shockwaves: [],
      corpses: [],
      shells: [],
      floatTexts: [],
      boss,
      tank: {
        x: tankX,
        y: GROUND_Y,
        vy: 0,
        hp: 4,
        maxHp: 4,
        facing: 1,
        driverUid: null,
        destroyed: false,
        flash: 0,
        gunAngle: 0,
        recoil: 0,
        scaleX: 1,
        scaleY: 1,
        wheelRot: 0,
        selfDestruct: false,
        sdVx: 0,
        sdTimer: 0,
      },
      player: {
        uid: me.uid,
        name: me.name || 'COMMANDO',
        slot: mySlot,
        x: 110 + mySlot * 50,
        y: GROUND_Y,
        vx: 0,
        vy: 0,
        facing: 1,
        aimY: 0,
        crouch: false,
        onGround: true,
        prevOnGround: true,
        fireCd: 0,
        recoil: 0,
        landSquash: 0,
        knifeTimer: 0,
        inTank: false,
        alive: true,
        respawnTimer: 0,
        invulnTimer: 2.6,
        lives: 5,
        weapon: 'P',
        ammo: 999,
        grenades: 12,
        score: 0,
        kills: 0,
        pows: 0,
        anim: 0,
        hmgSweep: 0,
      },
      remotes: {}, // uid -> interpolated remote player
      status: 'playing', // 'playing' | 'victory' | 'gameover'
    }
  }

  // ── 粒子與特效工具 ──
  function spawnExplosion(x, y, radius = 28, big = false) {
    if (!world) return
    world.shake = Math.max(world.shake, big ? 14 : 6.5)
    if (big) world.hitStop = Math.max(world.hitStop, 0.032)
    playSfx(big ? 'bigboom' : 'boom')

    // 手繪爆炸雪碧圖（快速放大淡出，疊在粒子火球之上）
    world.blasts.push({
      x,
      y,
      r: radius * (big ? 1.0 : 0.8),
      rot: Math.random() * Math.PI * 2,
      life: big ? 0.32 : 0.2,
      maxLife: big ? 0.32 : 0.2,
    })

    // 衝擊波光環
    world.shockwaves.push({
      x,
      y,
      r: big ? 10 : 6,
      maxR: radius * (big ? 1.55 : 1.2),
      life: big ? 0.3 : 0.2,
      maxLife: big ? 0.3 : 0.2,
      color: big ? '#fef08a' : '#fb923c',
    })

    // 亮白核心閃光
    world.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      r: big ? radius * 0.65 : radius * 0.5,
      life: 0.1,
      maxLife: 0.1,
      color: '#ffffff',
      kind: 'core',
    })

    // 多層濃煙與橘紅火球
    const count = big ? 30 : 15
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2
      const sp = (big ? 55 : 35) + Math.random() * (big ? 185 : 115)
      const isSmoke = i % 3 === 0
      const maxLife = (big ? 0.52 : 0.34) + Math.random() * (isSmoke ? 0.38 : 0.22)
      world.particles.push({
        x: x + (Math.random() - 0.5) * radius * 0.45,
        y: y + (Math.random() - 0.5) * radius * 0.45,
        vx: Math.cos(a) * sp * (isSmoke ? 0.65 : 1),
        vy: Math.sin(a) * sp - (isSmoke ? 60 : 35),
        r: (big ? 7 : 4.5) + Math.random() * (big ? 11 : 6),
        life: maxLife,
        maxLife,
        color: isSmoke ? (i % 6 === 0 ? '#334155' : '#64748b') : (i % 3 === 1 ? '#fef08a' : i % 2 === 0 ? '#f97316' : '#dc2626'),
        smoke: isSmoke,
        kind: isSmoke ? 'smoke' : 'fire',
      })
    }

    // 飛散碎塊（有重力與彈跳）
    const debrisCount = big ? 12 : 6
    for (let i = 0; i < debrisCount; i++) {
      const a = -Math.PI * (0.15 + Math.random() * 0.7)
      const sp = (big ? 140 : 90) + Math.random() * (big ? 190 : 130)
      world.particles.push({
        x: x + (Math.random() - 0.5) * 14,
        y: y + (Math.random() - 0.5) * 10,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 40,
        r: (big ? 3 : 2) + Math.random() * 2.5,
        life: 0.65 + Math.random() * 0.35,
        maxLife: 1.0,
        color: i % 2 === 0 ? '#1e293b' : '#b45309',
        kind: 'debris',
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 18,
      })
    }
  }

  function spawnMuzzleFlash(x, y, angle, size = 14, color = '#fef08a') {
    if (!world) return
    world.muzzleFlashes.push({
      x,
      y,
      angle,
      size,
      color,
      life: 0.065,
      maxLife: 0.065,
    })
  }

  function spawnSpark(x, y, color = '#fde047') {
    if (!world) return
    for (let i = 0; i < 6; i++) {
      const a = Math.random() * Math.PI * 2
      const sp = 60 + Math.random() * 130
      world.particles.push({
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 35,
        r: 1.8 + Math.random() * 2.2,
        life: 0.16 + Math.random() * 0.12,
        maxLife: 0.28,
        color,
        smoke: false,
        kind: 'spark',
      })
    }
  }

  function addFloatText(x, y, text, color = '#fde047') {
    if (!world) return
    world.floatTexts.push({ x, y, text, color, life: 1.0 })
  }

  function spawnPickup(x, y, kind) {
    if (!world) return
    world.pickups.push({
      x,
      y: y - 16,
      vy: -155,
      kind, // 'H'|'S'|'R'|'F'|'GRENADE'|'SCORE'
      life: 16,
    })
  }

  function detonateBarrel(br) {
    if (!world || br.exploded) return
    br.exploded = true
    const rad = 112
    spawnExplosion(br.x, br.y - 18, 68, true)
    addFloatText(br.x, br.y - 44, 'BOOM!', '#fb923c')
    for (const en of world.enemies) {
      if (en.alive && Math.hypot(en.x - br.x, en.y - 18 - (br.y - 18)) < rad) {
        damageEnemy(en, 18)
      }
    }
    for (const cr of world.crates) {
      if (!cr.broken && Math.hypot(cr.x - br.x, cr.y - br.y) < rad) {
        cr.broken = true
        pendingBroken.add(cr.id)
        spawnPickup(cr.x, cr.y, cr.drop)
      }
    }
    for (const other of world.barrels) {
      if (!other.exploded && Math.hypot(other.x - br.x, other.y - br.y) < rad + 20) {
        detonateBarrel(other)
      }
    }
    if (world.boss.active && !world.boss.dead && Math.hypot(world.boss.x - br.x, world.boss.y - 44 - br.y) < rad + 55) {
      damageBoss(18)
    }
  }

  // ── 傷害與擊殺共用函式 ──
  function damageEnemy(en, dmg, isMelee = false) {
    if (!en.alive) return
    en.hp -= dmg
    en.flash = 0.12
    spawnSpark(en.x, en.y - 20, isMelee ? '#ffffff' : '#fde047')
    if (en.hp <= 0) {
      en.alive = false
      world.player.score += en.score
      world.player.kills += 1
      pendingKilled.add(en.id)
      addFloatText(en.x, en.y - 38, '+' + en.score, '#fde047')
      if (isMelee) world.hitStop = Math.max(world.hitStop, 0.028)
      const isVehicle = en.type === 'truck' || en.type === 'heli'
      spawnExplosion(en.x, en.y - 20, isVehicle ? 44 : 18, isVehicle)
      if (!isVehicle) {
        // 合金彈頭招牌：小兵中彈誇張後仰飛出
        const knockDir = en.x >= world.player.x ? 1 : -1
        world.corpses.push({
          x: en.x,
          y: en.y - 16,
          vx: knockDir * (120 + Math.random() * 80),
          vy: -190 - Math.random() * 60,
          rot: 0,
          vrot: knockDir * (9 + Math.random() * 5),
          color: en.type === 'grenadier' ? '#b91c1c' : '#6b7c3a',
          life: 0.72,
          maxLife: 0.72,
        })
      }
    }
  }

  function damageBoss(dmg) {
    const b = world.boss
    if (!b.active || b.dead) return
    const prevPhase = b.phase
    b.hp = Math.max(0, b.hp - dmg)
    b.flash = 0.09
    pendingBossDamage += dmg
    world.player.score += dmg * 20
    if (prevPhase === 1 && b.hp < b.maxHp * 0.5 && b.hp > 0) {
      world.hitStop = Math.max(world.hitStop, 0.04)
      spawnExplosion(b.x - 20, b.y - 45, 50, true)
      addFloatText(b.x, b.y - 96, 'PHASE 2!', '#f87171')
    }
    if (b.hp <= 0) {
      b.dead = true
      b.deathTimer = 2.4
      world.player.score += 5000
      world.hitStop = 0.05
      spawnExplosion(b.x, b.y - 50, 78, true)
      playSfx('victory')
    }
  }

  function hurtPlayer() {
    const p = world.player
    if (!p.alive || p.invulnTimer > 0) return
    if (p.inTank && !world.tank.destroyed) {
      world.tank.hp -= 1
      world.tank.flash = 0.25
      world.shake = 9
      playSfx('hurt')
      if (world.tank.hp <= 0) {
        // 戰車爆裂，玩家彈出並獲得短暫無敵
        world.tank.destroyed = true
        world.tank.driverUid = null
        p.inTank = false
        p.vy = -340
        p.invulnTimer = 2.0
        pendingTankAction = 'exit'
        spawnExplosion(world.tank.x, world.tank.y - 24, 54, true)
      }
      return
    }
    p.alive = false
    p.lives -= 1
    p.weapon = 'P'
    p.ammo = 999
    playSfx('hurt')
    spawnExplosion(p.x, p.y - 18, 22, false)
    if (p.lives > 0) {
      p.respawnTimer = 1.6
    } else if (localMode) {
      world.status = 'gameover'
      world.bannerText = 'MISSION FAILED'
      world.bannerSub = '點擊下方「🚀 開始任務」再戰！'
      world.bannerTimer = 99
    }
  }

  // ── 射擊、近戰小刀、手榴彈、戰車 ──
  function fireWeapon() {
    const p = world.player
    if (!p.alive) return

    // 駕駛戰車時：重型火神砲連射
    if (p.inTank && !world.tank.destroyed) {
      p.fireCd = 0.085
      const ang = p.aimY === -1 ? -Math.PI / 2 : (p.facing > 0 ? 0 : Math.PI)
      const vx = Math.cos(ang) * 660
      const vy = Math.sin(ang) * 660 + (Math.random() - 0.5) * 45
      const mx = world.tank.x + Math.cos(ang) * 36
      const my = world.tank.y - 34 + Math.sin(ang) * 18
      world.bullets.push({
        x: mx,
        y: my,
        vx, vy,
        dmg: 3,
        type: 'H',
        life: 0.9,
        fromMe: true,
      })
      world.tank.recoil = Math.max(world.tank.recoil, 0.35)
      spawnMuzzleFlash(mx, my, ang, 18, '#fde047')
      world.shells.push({ x: world.tank.x, y: world.tank.y - 38, vx: -p.facing * (50 + Math.random() * 45), vy: -110 - Math.random() * 45, life: 0.65 })
      playSfx('hmg')
      return
    }

    // 近身自動切換小刀（合金彈頭靈魂！）
    const meleeRange = 46
    for (const en of world.enemies) {
      if (!en.alive || en.type === 'heli' || en.type === 'truck') continue
      const dx = en.x - p.x
      const dy = Math.abs(en.y - p.y)
      if (Math.abs(dx) < meleeRange && dy < 36 && Math.sign(dx || p.facing) === p.facing) {
        p.knifeTimer = 0.16
        p.fireCd = 0.18
        playSfx('knife')
        damageEnemy(en, 6, true)
        return
      }
    }
    for (const pow of world.pows) {
      if (!pow.tied) continue
      if (Math.abs(pow.x - p.x) < meleeRange && Math.abs(pow.y - p.y) < 38) {
        p.knifeTimer = 0.16
        p.fireCd = 0.18
        playSfx('knife')
        rescuePow(pow)
        return
      }
    }

    const wDef = WEAPONS[p.weapon] || WEAPONS.P
    p.fireCd = wDef.fireRate

    // 射擊方向（支援 8 方向＋空中往下射）
    let dx = p.facing
    let dy = 0
    if (p.aimY === -1) {
      dx = (keys.left || keys.right) ? p.facing * 0.7 : 0
      dy = (keys.left || keys.right) ? -0.7 : -1
    } else if (p.aimY === 1 && !p.onGround) {
      dx = 0
      dy = 1
    }
    const len = Math.hypot(dx, dy) || 1
    dx /= len
    dy /= len

    const muzzleX = p.x + dx * 20
    const muzzleY = p.y - (p.crouch ? 16 : 26) + dy * 12
    const aimAngle = Math.atan2(dy, dx)

    if (p.weapon === 'S') {
      // 散彈槍大範圍衝擊波
      world.bullets.push({
        x: muzzleX, y: muzzleY,
        vx: dx * wDef.speed, vy: dy * wDef.speed,
        dmg: wDef.dmg, type: 'S', life: 0.22, fromMe: true, radius: 28,
      })
      p.recoil = 1.0
      world.shake = Math.max(world.shake, 4.5)
      spawnMuzzleFlash(muzzleX, muzzleY, aimAngle, 26, '#fb923c')
      playSfx('shotgun')
    } else if (p.weapon === 'H') {
      const spread = (Math.random() - 0.5) * 0.14
      const a = aimAngle + spread
      world.bullets.push({
        x: muzzleX, y: muzzleY,
        vx: Math.cos(a) * wDef.speed, vy: Math.sin(a) * wDef.speed,
        dmg: wDef.dmg, type: 'H', life: 0.9, fromMe: true,
      })
      p.recoil = 0.55
      spawnMuzzleFlash(muzzleX, muzzleY, a, 19, '#fde047')
      world.shells.push({ x: p.x, y: p.y - 24, vx: -p.facing * (45 + Math.random() * 45), vy: -95 - Math.random() * 50, life: 0.65 })
      playSfx('hmg')
    } else if (p.weapon === 'R') {
      world.bullets.push({
        x: muzzleX, y: muzzleY,
        vx: dx * wDef.speed, vy: dy * wDef.speed,
        dmg: wDef.dmg, type: 'R', life: 1.2, fromMe: true,
      })
      p.recoil = 1.0
      world.shake = Math.max(world.shake, 3.5)
      spawnMuzzleFlash(muzzleX, muzzleY, aimAngle, 22, '#38bdf8')
      playSfx('rocket')
    } else if (p.weapon === 'F') {
      world.bullets.push({
        x: muzzleX, y: muzzleY,
        vx: dx * wDef.speed, vy: dy * wDef.speed + (Math.random() - 0.5) * 40,
        dmg: wDef.dmg, type: 'F', life: 0.42, fromMe: true, radius: 15,
      })
      p.recoil = 0.35
      spawnMuzzleFlash(muzzleX, muzzleY, aimAngle, 16, '#facc15')
      playSfx('flame')
    } else {
      world.bullets.push({
        x: muzzleX, y: muzzleY,
        vx: dx * wDef.speed, vy: dy * wDef.speed,
        dmg: wDef.dmg, type: 'P', life: 0.95, fromMe: true,
      })
      p.recoil = 0.45
      spawnMuzzleFlash(muzzleX, muzzleY, aimAngle, 12, '#fef08a')
      playSfx('pistol')
    }

    if (p.weapon !== 'P') {
      p.ammo -= 1
      if (p.ammo <= 0) {
        p.weapon = 'P'
        p.ammo = 999
      }
    }
  }

  function throwGrenade() {
    const p = world.player
    if (!p.alive) return
    if (p.inTank && !world.tank.destroyed) {
      // 戰車主砲！
      if (p.grenades <= 0) return
      p.grenades -= 1
      const cx = world.tank.x + world.tank.facing * 38
      const cy = world.tank.y - 34
      world.grenades.push({
        x: cx,
        y: cy,
        vx: world.tank.facing * 430,
        vy: -130,
        bounces: 0,
        isShell: true,
        life: 1.6,
      })
      world.tank.recoil = 1.0
      world.tank.scaleX = 0.88
      world.tank.scaleY = 1.12
      spawnMuzzleFlash(cx, cy, world.tank.facing > 0 ? 0 : Math.PI, 28, '#fb923c')
      world.shake = Math.max(world.shake, 7)
      playSfx('shotgun')
      return
    }
    if (p.grenades <= 0) return
    p.grenades -= 1
    world.grenades.push({
      x: p.x + p.facing * 12,
      y: p.y - 26,
      vx: p.facing * 230 + p.vx * 0.35,
      vy: -260,
      bounces: 1,
      isShell: false,
      life: 1.4,
    })
    playSfx('jump')
  }

  function toggleTank() {
    const p = world.player
    const tk = world.tank
    if (!p.alive || tk.destroyed) return
    if (p.inTank) {
      // 若按著「下」＋戰車鍵 => SLUG ATTACK 緊急彈射自爆衝撞！
      if (keys.down) {
        tk.selfDestruct = true
        tk.sdVx = tk.facing * 260
        tk.sdTimer = 1.1
        tk.driverUid = null
        p.inTank = false
        p.vy = -340
        p.invulnTimer = 1.2
        pendingTankAction = 'exit'
        addFloatText(tk.x, tk.y - 54, 'SLUG ATTACK!', '#fb923c')
        playSfx('rocket')
      } else {
        tk.driverUid = null
        p.inTank = false
        p.vy = -260
        p.invulnTimer = 0.6
        pendingTankAction = 'exit'
        playSfx('jump')
      }
    } else if (!tk.driverUid && Math.abs(p.x - tk.x) < 58 && Math.abs(p.y - tk.y) < 52) {
      tk.driverUid = p.uid
      p.inTank = true
      p.x = tk.x
      p.y = tk.y
      pendingTankAction = 'board'
      addFloatText(tk.x, tk.y - 56, 'IRON SLUG READY!', '#38bdf8')
      playSfx('pickup')
    }
  }

  function rescuePow(pow) {
    if (!pow.tied) return
    pow.tied = false
    pow.rescued = true
    pow.saluteTimer = 1.05
    pow.dropPending = true
    world.player.pows += 1
    world.player.score += 1000
    pendingRescued.add(pow.id)
    addFloatText(pow.x, pow.y - 46, 'THANK YOU! +1000', '#4ade80')
    playSfx('pow')
  }

  // ── 主更新迴圈（60fps 固定物理步長）──
  function updateWorld(dt) {
    if (!world) return
    if (world.hitStop > 0) {
      world.hitStop = Math.max(0, world.hitStop - dt)
      if (world.shake > 0) world.shake = Math.max(0, world.shake - dt * 12)
      return
    }
    world.time += dt
    if (world.shake > 0) world.shake = Math.max(0, world.shake - dt * 26)
    if (world.bannerTimer > 0) world.bannerTimer = Math.max(0, world.bannerTimer - dt)

    const p = world.player
    const tk = world.tank

    // 復活倒數
    if (!p.alive && p.lives > 0) {
      p.respawnTimer -= dt
      if (p.respawnTimer <= 0) {
        p.alive = true
        p.x = Math.max(world.cameraX + 90, p.x)
        p.y = 60
        p.vy = 0
        p.invulnTimer = 2.6
        addFloatText(p.x, 80, 'DROP IN!', '#38bdf8')
      }
    }
    if (p.invulnTimer > 0) p.invulnTimer = Math.max(0, p.invulnTimer - dt)
    if (p.fireCd > 0) p.fireCd = Math.max(0, p.fireCd - dt)
    if (p.knifeTimer > 0) p.knifeTimer = Math.max(0, p.knifeTimer - dt)
    if (p.recoil > 0) p.recoil = Math.max(0, p.recoil - dt * 6.5)
    if (p.landSquash > 0) p.landSquash = Math.max(0, p.landSquash - dt * 5.5)

    // 玩家輸入與物理
    if (p.alive && world.status === 'playing') {
      p.prevOnGround = p.onGround
      const move = (keys.right ? 1 : 0) - (keys.left ? 1 : 0)
      if (move !== 0) p.facing = move > 0 ? 1 : -1
      p.aimY = keys.up ? -1 : keys.down ? 1 : 0
      p.crouch = keys.down && p.onGround && !p.inTank

      const speed = p.inTank ? 155 : (p.crouch ? 78 : 175)
      p.vx = move * speed

      if (keys.jump && !prevKeys.jump && p.onGround) {
        p.vy = p.inTank ? -355 : -428
        p.onGround = false
        if (p.inTank && !tk.destroyed) {
          tk.scaleX = 0.86
          tk.scaleY = 1.18
        }
        playSfx('jump')
      }
      if (keys.grenade && !prevKeys.grenade) throwGrenade()
      if (keys.tank && !prevKeys.tank) toggleTank()
      if (keys.fire && p.fireCd <= 0) fireWeapon()

      p.vy += 960 * dt
      const prevY = p.y
      p.x += p.vx * dt
      p.y += p.vy * dt

      // 落地與平台判定
      p.onGround = false
      if (!p.inTank && p.vy >= 0 && !keys.down) {
        for (const pl of world.platforms) {
          if (p.x >= pl.x - 10 && p.x <= pl.x + pl.w + 10 && prevY <= pl.y + 4 && p.y >= pl.y) {
            p.y = pl.y
            p.vy = 0
            p.onGround = true
            break
          }
        }
      }
      if (p.y >= GROUND_Y) {
        p.y = GROUND_Y
        p.vy = 0
        p.onGround = true
      }

      // 落地壓縮彈性（Squash & Stretch）
      if (p.onGround && !p.prevOnGround) {
        p.landSquash = 1.0
        if (p.inTank && !tk.destroyed) {
          tk.scaleX = 1.18
          tk.scaleY = 0.82
          world.shake = Math.max(world.shake, 3)
          spawnSpark(tk.x - 16, tk.y - 2, '#cbd5e1')
          spawnSpark(tk.x + 16, tk.y - 2, '#cbd5e1')
        }
      }

      // 邊界限制
      const minX = world.cameraX + 20
      const maxX = world.boss.active ? world.stage.bossX + 240 : world.stage.length
      p.x = Math.max(minX, Math.min(maxX, p.x))
      if (Math.abs(p.vx) > 5) p.anim += dt * 11

      // 若在戰車內，同步戰車位置並碾壓敵兵
      if (p.inTank && !tk.destroyed) {
        tk.x = p.x
        tk.y = p.y
        tk.facing = p.facing
        tk.wheelRot += p.vx * dt * 0.08
        for (const en of world.enemies) {
          if (en.alive && (en.type === 'soldier' || en.type === 'grenadier' || en.type === 'shield')) {
            if (Math.abs(en.x - tk.x) < 34 && Math.abs(en.y - tk.y) < 32) {
              damageEnemy(en, 99, true)
            }
          }
        }
      }
    }

    // 戰車彈性回彈與後座力衰減
    tk.scaleX += (1 - tk.scaleX) * Math.min(1, dt * 12)
    tk.scaleY += (1 - tk.scaleY) * Math.min(1, dt * 12)
    if (tk.recoil > 0) tk.recoil = Math.max(0, tk.recoil - dt * 5.5)

    prevKeys.jump = keys.jump
    prevKeys.grenade = keys.grenade
    prevKeys.tank = keys.tank

    // 戰車自爆衝鋒（SLUG ATTACK）
    if (tk.selfDestruct && !tk.destroyed) {
      tk.x += tk.sdVx * dt
      tk.sdTimer -= dt
      for (const en of world.enemies) {
        if (en.alive && Math.abs(en.x - tk.x) < 42 && Math.abs(en.y - tk.y) < 48) {
          damageEnemy(en, 35, true)
        }
      }
      if (world.boss.active && !world.boss.dead && Math.abs(world.boss.x - tk.x) < 95) {
        tk.sdTimer = 0
      }
      if (tk.sdTimer <= 0) {
        tk.destroyed = true
        tk.hp = 0
        spawnExplosion(tk.x, tk.y - 24, 90, true)
        for (const en of world.enemies) {
          if (en.alive && Math.hypot(en.x - tk.x, en.y - tk.y) < 120) damageEnemy(en, 40)
        }
        if (world.boss.active && !world.boss.dead && Math.abs(world.boss.x - tk.x) < 160) {
          damageBoss(40)
        }
      }
    }
    if (tk.flash > 0) tk.flash = Math.max(0, tk.flash - dt)

    // 橫向捲軸鏡頭（只往前推，進入 Boss 區後鎖定）
    const targetCam = Math.min(world.stage.bossX - 240, Math.max(world.cameraX, p.x - W * 0.36))
    world.cameraX += (targetCam - world.cameraX) * Math.min(1, dt * 8)
    if (!world.boss.active && world.cameraX >= world.stage.bossX - 280) {
      world.boss.active = true
      world.bannerText = 'WARNING!'
      world.bannerSub = world.boss.name
      world.bannerTimer = 2.4
      playSfx('start')
    }
    // 提醒玩家往前衝的 GO! 箭頭
    const nearbyEnemies = world.enemies.some((e) => e.alive && e.x > world.cameraX && e.x < world.cameraX + W + 40)
    if (!nearbyEnemies && !world.boss.active && world.status === 'playing') {
      world.goArrowTimer += dt
    } else {
      world.goArrowTimer = 0
    }

    // 玩家子彈更新與碰撞
    for (let i = world.bullets.length - 1; i >= 0; i--) {
      const b = world.bullets[i]
      b.x += b.vx * dt
      b.y += b.vy * dt
      b.life -= dt
      if (b.type === 'R' && Math.random() < 0.6) {
        world.particles.push({ x: b.x, y: b.y, vx: -b.vx * 0.1, vy: -15, r: 3.5, life: 0.2, maxLife: 0.2, color: '#cbd5e1', smoke: true })
      }
      let hit = false
      const hitR = b.radius || 10

      // 打斷戰俘繩索
      for (const pow of world.pows) {
        if (pow.tied && Math.abs(b.x - pow.x) < 18 + hitR * 0.4 && Math.abs(b.y - (pow.y - 18)) < 24) {
          rescuePow(pow)
          if (b.type !== 'S') hit = true
        }
      }
      // 打破木箱
      for (const cr of world.crates) {
        if (!cr.broken && Math.abs(b.x - cr.x) < 20 + hitR * 0.4 && Math.abs(b.y - (cr.y - 16)) < 22) {
          cr.hp -= b.dmg
          cr.flash = 0.1
          spawnSpark(b.x, b.y, '#d97706')
          if (cr.hp <= 0) {
            cr.broken = true
            pendingBroken.add(cr.id)
            spawnExplosion(cr.x, cr.y - 16, 20, false)
            spawnPickup(cr.x, cr.y, cr.drop)
          }
          if (b.type !== 'S' && b.type !== 'F') hit = true
        }
      }
      // 射擊 DANGER 爆裂油桶
      if (!hit) {
        for (const br of world.barrels) {
          if (!br.exploded && Math.abs(b.x - br.x) < 16 + hitR * 0.4 && Math.abs(b.y - (br.y - 17)) < 22) {
            br.hp -= b.dmg
            br.flash = 0.1
            spawnSpark(b.x, b.y, '#fb923c')
            if (br.hp <= 0) detonateBarrel(br)
            if (b.type !== 'S' && b.type !== 'F') { hit = true; break }
          }
        }
      }
      // 命中敵人
      if (!hit) {
        for (const en of world.enemies) {
          if (!en.alive) continue
          const ew = en.type === 'truck' ? 36 : en.type === 'heli' ? 32 : 16
          const eh = en.type === 'truck' ? 38 : en.type === 'heli' ? 28 : 34
          if (Math.abs(b.x - en.x) < ew + hitR * 0.5 && b.y >= en.y - eh - hitR * 0.4 && b.y <= en.y + 8) {
            damageEnemy(en, b.dmg)
            if (b.type === 'R') {
              spawnExplosion(b.x, b.y, 44, false)
              for (const e2 of world.enemies) {
                if (e2.alive && e2 !== en && Math.hypot(e2.x - b.x, e2.y - 18 - b.y) < 62) damageEnemy(e2, 6)
              }
            }
            if (b.type !== 'S' && b.type !== 'F') { hit = true; break }
          }
        }
      }
      // 命中 Boss
      if (!hit && world.boss.active && !world.boss.dead) {
        const bs = world.boss
        const bw = bs.type === 'gunship' ? 88 : 82
        const bh = bs.type === 'gunship' ? 68 : 96
        const byTop = bs.type === 'gunship' ? bs.y - 36 : bs.y - bh
        const byBot = bs.type === 'gunship' ? bs.y + 36 : bs.y
        if (Math.abs(b.x - bs.x) < bw && b.y >= byTop && b.y <= byBot) {
          damageBoss(b.dmg)
          spawnSpark(b.x, b.y, '#fb923c')
          if (b.type === 'R') spawnExplosion(b.x, b.y, 42, false)
          if (b.type !== 'S') hit = true
        }
      }

      if (hit || b.life <= 0 || b.y > GROUND_Y + 6) {
        if (b.type === 'R' && b.y > GROUND_Y) spawnExplosion(b.x, GROUND_Y - 6, 36, false)
        world.bullets.splice(i, 1)
      }
    }

    // 手榴彈與戰車砲彈
    for (let i = world.grenades.length - 1; i >= 0; i--) {
      const g = world.grenades[i]
      g.x += g.vx * dt
      g.y += g.vy * dt
      g.vy += (g.isShell ? 420 : 720) * dt
      g.life -= dt

      let explode = g.life <= 0
      if (g.y >= GROUND_Y - 4) {
        g.y = GROUND_Y - 4
        if (g.bounces > 0) {
          g.bounces -= 1
          g.vy = -170
          g.vx *= 0.65
        } else {
          explode = true
        }
      }
      for (const en of world.enemies) {
        if (en.alive && Math.abs(g.x - en.x) < 28 && Math.abs(g.y - (en.y - 20)) < 28) { explode = true; break }
      }
      if (world.boss.active && !world.boss.dead && Math.abs(g.x - world.boss.x) < 84 && Math.abs(g.y - (world.boss.y - 44)) < 68) {
        explode = true
      }

      if (explode) {
        const rad = g.isShell ? 84 : 68
        const dmg = g.isShell ? 18 : 14
        spawnExplosion(g.x, g.y - 6, rad, g.isShell)
        for (const en of world.enemies) {
          if (en.alive && Math.hypot(en.x - g.x, en.y - 18 - g.y) < rad) damageEnemy(en, dmg)
        }
        for (const cr of world.crates) {
          if (!cr.broken && Math.hypot(cr.x - g.x, cr.y - 14 - g.y) < rad) {
            cr.broken = true
            pendingBroken.add(cr.id)
            spawnPickup(cr.x, cr.y, cr.drop)
          }
        }
        for (const br of world.barrels) {
          if (!br.exploded && Math.hypot(br.x - g.x, br.y - 16 - g.y) < rad + 16) {
            detonateBarrel(br)
          }
        }
        if (world.boss.active && !world.boss.dead && Math.hypot(world.boss.x - g.x, world.boss.y - 44 - g.y) < rad + 45) {
          damageBoss(dmg)
        }
        world.grenades.splice(i, 1)
      }
    }

    // 敵人 AI 與射擊（友善街機彈速＋開火前閃光預警，依關卡難度微幅遞增）
    const diff = world.stage.diff || 1.0
    for (const en of world.enemies) {
      if (!en.alive) continue
      if (en.flash > 0) en.flash = Math.max(0, en.flash - dt)
      const dist = en.x - p.x
      if (en.x > world.cameraX + W + 40 || en.x < world.cameraX - 120) continue
      en.facing = dist >= 0 ? -1 : 1
      en.anim += dt * 7
      en.fireCd -= dt
      en.aimGlint = en.fireCd <= 0.38 && en.fireCd > 0 ? (0.38 - en.fireCd) / 0.38 : 0

      if (en.type === 'soldier') {
        if (Math.abs(dist) > 170) en.x += en.facing * 42 * dt
        if (en.fireCd <= 0) {
          en.fireCd = (2.5 + Math.random() * 1.0) / Math.sqrt(diff)
          world.eBullets.push({ x: en.x + en.facing * 12, y: en.y - 22, vx: en.facing * 115 * diff, vy: 0, r: 4, life: 4, color: '#fbbf24' })
        }
      } else if (en.type === 'grenadier') {
        if (Math.abs(dist) > 205) en.x += en.facing * 32 * dt
        if (en.fireCd <= 0) {
          en.fireCd = (2.9 + Math.random() * 1.0) / Math.sqrt(diff)
          world.eBullets.push({ x: en.x, y: en.y - 26, vx: en.facing * 105 * diff, vy: -220, gravity: 460, r: 5, life: 4, color: '#ef4444' })
        }
      } else if (en.type === 'shield') {
        if (Math.abs(dist) > 130) en.x += en.facing * 34 * dt
        if (en.fireCd <= 0) {
          en.fireCd = 2.75 / Math.sqrt(diff)
          world.eBullets.push({ x: en.x + en.facing * 14, y: en.y - 20, vx: en.facing * 110 * diff, vy: 0, r: 4.5, life: 4, color: '#f97316' })
        }
      } else if (en.type === 'heli') {
        en.y = en.baseY + Math.sin(world.time * 2.6 + en.anim) * 14
        en.x += Math.sin(world.time * 1.0 + en.anim) * 30 * dt
        if (en.fireCd <= 0) {
          en.fireCd = 2.65 / Math.sqrt(diff)
          const dx = p.x - en.x
          const dy = (p.y - 20) - en.y
          const l = Math.hypot(dx, dy) || 1
          world.eBullets.push({ x: en.x, y: en.y + 14, vx: (dx / l) * 120 * diff, vy: (dy / l) * 120 * diff, r: 5, life: 4.5, color: '#facc15' })
        }
      } else if (en.type === 'truck') {
        if (en.fireCd <= 0) {
          en.fireCd = 2.85 / Math.sqrt(diff)
          world.eBullets.push({ x: en.x - 28, y: en.y - 32, vx: -125 * diff, vy: -110, gravity: 360, r: 6, life: 4, color: '#f97316' })
        }
      }
    }

    // BOSS AI 與多階段攻擊（含 0.72 秒高對比攻擊預警與合理彈速）
    const bs = world.boss
    if (bs.active && !bs.dead) {
      if (bs.flash > 0) bs.flash = Math.max(0, bs.flash - dt)
      if (bs.recoil > 0) bs.recoil = Math.max(0, bs.recoil - dt * 5)
      bs.phase = bs.hp < bs.maxHp * 0.5 ? 2 : 1
      bs.hoverT += dt
      if (bs.type === 'gunship') {
        bs.y = 108 + Math.sin(bs.hoverT * 1.8) * 22
        bs.x = world.stage.bossX + 165 + Math.cos(bs.hoverT * 1.0) * 50
      } else {
        bs.x = world.stage.bossX + 175 + Math.sin(bs.hoverT * 0.8) * 30
      }
      // 第二階段冒濃煙與火星
      if (bs.phase === 2 && Math.random() < 0.25) {
        world.particles.push({
          x: bs.x + (Math.random() - 0.5) * 90,
          y: bs.y - (bs.type === 'gunship' ? 20 : 75),
          vx: (Math.random() - 0.5) * 24,
          vy: -45 - Math.random() * 35,
          r: 6 + Math.random() * 6,
          life: 0.65,
          maxLife: 0.65,
          color: '#334155',
          smoke: true,
          kind: 'smoke',
        })
      }
      bs.attackTimer -= dt
      // 攻擊前 0.72 秒開始亮起蓄力預警
      bs.telegraph = bs.attackTimer <= 0.72 && bs.attackTimer > 0 ? Math.min(1, (0.72 - bs.attackTimer) / 0.72) : 0
      if (bs.attackTimer <= 0) {
        bs.attackTimer = bs.phase === 2 ? 1.55 : 2.15
        bs.attackIdx = bs.nextAttack
        bs.nextAttack = (bs.nextAttack + 1) % 3
        bs.telegraph = 0
        bs.recoil = 1.0
        if (bs.attackIdx === 0) {
          // 扇形機砲彈幕（緩速好閃）
          for (let k = -1; k <= 1; k++) {
            const dx = p.x - bs.x
            const dy = (p.y - 22) - (bs.y - 34)
            const a = Math.atan2(dy, dx) + k * 0.24
            world.eBullets.push({ x: bs.x - 42, y: bs.y - 34, vx: Math.cos(a) * 135 * diff, vy: Math.sin(a) * 135 * diff, r: 6, life: 5, color: '#fb7185' })
          }
          spawnMuzzleFlash(bs.x - 52, bs.y - 34, Math.PI, 24, '#fb7185')
          playSfx('hmg')
        } else if (bs.attackIdx === 1) {
          // 高拋迫擊砲彈
          const count = bs.phase === 2 ? 3 : 2
          for (let k = 0; k < count; k++) {
            world.eBullets.push({
              x: bs.x - 10 + k * 20,
              y: bs.y - (bs.type === 'gunship' ? 0 : 72),
              vx: -90 - k * 55,
              vy: bs.type === 'gunship' ? 35 : -260,
              gravity: 400,
              r: 7,
              life: 5,
              color: '#f97316',
            })
          }
          spawnMuzzleFlash(bs.x - 10, bs.y - (bs.type === 'gunship' ? 0 : 78), -Math.PI * 0.65, 22, '#f97316')
          playSfx('rocket')
        } else {
          // 低空高能主砲光彈（發射前有青白色雷射預警線）
          const shotY = bs.type === 'gunship' ? bs.y + 18 : GROUND_Y - 26
          world.eBullets.push({ x: bs.x - 56, y: shotY, vx: -175 * diff, vy: 0, r: 8, life: 4.5, color: '#38bdf8', isBeam: true })
          spawnMuzzleFlash(bs.x - 62, shotY, Math.PI, 32, '#7dd3fc')
          world.shake = Math.max(world.shake, 5)
          playSfx('shotgun')
        }
      }
    } else if (bs.dead && bs.deathTimer > 0) {
      bs.deathTimer -= dt
      if (Math.random() < 0.32) {
        spawnExplosion(bs.x + (Math.random() - 0.5) * 120, bs.y - 40 + (Math.random() - 0.5) * 70, 36, false)
      }
      if (bs.deathTimer <= 0 && world.status === 'playing') {
        world.status = 'victory'
        world.bannerText = 'MISSION COMPLETE!'
        world.bannerSub = 'TOTAL SCORE ' + world.player.score.toLocaleString()
        world.bannerTimer = 99
      }
    }

    // 敵人子彈更新與玩家受擊判定
    for (let i = world.eBullets.length - 1; i >= 0; i--) {
      const eb = world.eBullets[i]
      eb.x += eb.vx * dt
      eb.y += eb.vy * dt
      if (eb.gravity) eb.vy += eb.gravity * dt
      eb.life -= dt
      if (p.alive && p.invulnTimer <= 0) {
        const hitH = p.inTank ? 34 : (p.crouch ? 18 : 28)
        const hitW = p.inTank ? 24 : 9
        if (Math.abs(eb.x - p.x) < hitW + eb.r * 0.8 && eb.y >= p.y - hitH && eb.y <= p.y - 2) {
          hurtPlayer()
          world.eBullets.splice(i, 1)
          continue
        }
      }
      if (eb.life <= 0 || eb.y > GROUND_Y + 4) {
        if (eb.gravity && eb.y >= GROUND_Y) spawnSpark(eb.x, GROUND_Y - 2, '#f97316')
        world.eBullets.splice(i, 1)
      }
    }

    // 戰俘解救後：敬禮 → 掏道具 → 奔跑離場
    for (const pow of world.pows) {
      if (pow.rescued) {
        pow.anim += dt * 12
        if (pow.saluteTimer > 0) {
          pow.saluteTimer -= dt
          if (pow.dropPending && pow.saluteTimer <= 0.45) {
            pow.dropPending = false
            spawnPickup(pow.x + 14, pow.y, pow.drop)
          }
        } else {
          pow.fleeing = true
          pow.x -= 140 * dt
        }
      }
    }

    // 木箱與油桶受擊閃光衰減
    for (const cr of world.crates) if (cr.flash > 0) cr.flash = Math.max(0, cr.flash - dt)
    for (const br of world.barrels) if (br.flash > 0) br.flash = Math.max(0, br.flash - dt)

    // 掉落道具物理與拾取
    for (let i = world.pickups.length - 1; i >= 0; i--) {
      const pk = world.pickups[i]
      pk.vy += 680 * dt
      pk.y += pk.vy * dt
      if (pk.y >= GROUND_Y) { pk.y = GROUND_Y; pk.vy = 0 }
      pk.life -= dt
      if (p.alive && Math.abs(pk.x - p.x) < 28 && Math.abs(pk.y - p.y) < 34) {
        playSfx('pickup')
        if (pk.kind === 'GRENADE') {
          p.grenades = Math.min(99, p.grenades + 10)
          addFloatText(p.x, p.y - 44, '+10 BOMBS!', '#38bdf8')
        } else if (pk.kind === 'SCORE') {
          p.score += 1500
          addFloatText(p.x, p.y - 44, 'MEDAL +1500', '#fde047')
        } else if (WEAPONS[pk.kind]) {
          const w = WEAPONS[pk.kind]
          p.weapon = pk.kind
          p.ammo = w.ammoAdd
          world.bannerText = w.name + '!'
          world.bannerSub = 'AMMO +' + w.ammoAdd
          world.bannerTimer = 1.4
          addFloatText(p.x, p.y - 44, w.label + '!', w.color)
        }
        world.pickups.splice(i, 1)
        continue
      }
      if (pk.life <= 0) world.pickups.splice(i, 1)
    }

    // 遠端隊友位置平滑插值
    for (const r of Object.values(world.remotes)) {
      r.x += (r.tx - r.x) * Math.min(1, dt * 12)
      r.y += (r.ty - r.y) * Math.min(1, dt * 12)
      r.anim += dt * (Math.abs(r.vx) > 5 ? 10 : 2)
    }

    // 粒子、槍口火焰、衝擊波、飛散敵屍、彈殼、飄字
    for (let i = world.particles.length - 1; i >= 0; i--) {
      const pt = world.particles[i]
      pt.x += pt.vx * dt
      pt.y += pt.vy * dt
      if (pt.kind === 'debris') {
        pt.vy += 620 * dt
        pt.rot = (pt.rot || 0) + (pt.vrot || 0) * dt
        if (pt.y >= GROUND_Y - 2) {
          pt.y = GROUND_Y - 2
          pt.vy *= -0.42
          pt.vx *= 0.72
        }
      } else if (pt.kind === 'smoke' || pt.smoke) {
        pt.vy += -36 * dt
        pt.r += dt * 10
      } else if (pt.kind !== 'core') {
        pt.vy += 220 * dt
      }
      pt.life -= dt
      if (pt.life <= 0) world.particles.splice(i, 1)
    }
    for (let i = world.blasts.length - 1; i >= 0; i--) {
      const bl = world.blasts[i]
      bl.life -= dt
      if (bl.life <= 0) world.blasts.splice(i, 1)
    }
    for (let i = world.muzzleFlashes.length - 1; i >= 0; i--) {
      const mf = world.muzzleFlashes[i]
      mf.life -= dt
      if (mf.life <= 0) world.muzzleFlashes.splice(i, 1)
    }
    for (let i = world.shockwaves.length - 1; i >= 0; i--) {
      const sw = world.shockwaves[i]
      sw.life -= dt
      sw.r = sw.maxR * (1 - Math.max(0, sw.life / sw.maxLife))
      if (sw.life <= 0) world.shockwaves.splice(i, 1)
    }
    for (let i = world.corpses.length - 1; i >= 0; i--) {
      const cp = world.corpses[i]
      cp.x += cp.vx * dt
      cp.y += cp.vy * dt
      cp.vy += 680 * dt
      cp.rot += cp.vrot * dt
      if (cp.y >= GROUND_Y - 4) {
        cp.y = GROUND_Y - 4
        cp.vy *= -0.35
        cp.vx *= 0.65
        cp.vrot *= 0.5
      }
      cp.life -= dt
      if (cp.life <= 0) world.corpses.splice(i, 1)
    }
    for (let i = world.shells.length - 1; i >= 0; i--) {
      const sh = world.shells[i]
      sh.x += sh.vx * dt
      sh.y += sh.vy * dt
      sh.vy += 480 * dt
      sh.life -= dt
      if (sh.life <= 0) world.shells.splice(i, 1)
    }
    for (let i = world.floatTexts.length - 1; i >= 0; i--) {
      const ft = world.floatTexts[i]
      ft.y -= 34 * dt
      ft.life -= dt
      if (ft.life <= 0) world.floatTexts.splice(i, 1)
    }
  }

  // ── 復古像素風繪製層（4 大專屬場景＋手繪像素精靈圖集）──
  function drawGroundStrip(st, camX) {
    // 前景地面（4 關各有專屬質感：草地石磚 / 沙灘礁岩 / 紅砂鐵軌 / 鋼板警戒線）
    ctx.fillStyle = st.groundTop
    ctx.fillRect(0, GROUND_Y, W, 11)
    ctx.fillStyle = st.groundTopLight
    ctx.fillRect(0, GROUND_Y, W, 3)
    ctx.fillStyle = '#0f172a'
    ctx.fillRect(0, GROUND_Y - 1, W, 1)

    ctx.fillStyle = st.groundBody
    ctx.fillRect(0, GROUND_Y + 11, W, H - GROUND_Y - 11)
    const tileOff = -(camX % 32)
    for (let x = tileOff - 32; x < W + 32; x += 32) {
      const tx = Math.round(x)
      if (st.id === 'jungle') {
        ctx.fillStyle = '#4d7c0f'
        ctx.fillRect(tx + 3, GROUND_Y - 4, 3, 4)
        ctx.fillRect(tx + 8, GROUND_Y - 5, 2, 5)
        ctx.fillRect(tx + 19, GROUND_Y - 3, 3, 3)
      } else if (st.id === 'beach') {
        ctx.fillStyle = '#f5d491'
        ctx.fillRect(tx + 5, GROUND_Y + 4, 10, 2)
        ctx.fillStyle = '#875b2c'
        ctx.fillRect(tx + 20, GROUND_Y + 6, 4, 3)
      } else if (st.id === 'desert') {
        ctx.fillStyle = '#78350f'
        ctx.fillRect(tx + 2, GROUND_Y + 3, 12, 3)
        ctx.fillStyle = '#cbd5e1'
        ctx.fillRect(tx, GROUND_Y + 1, 32, 2)
      } else {
        ctx.fillStyle = '#facc15'
        ctx.fillRect(tx + 4, GROUND_Y + 4, 10, 3)
        ctx.fillStyle = '#1e293b'
        ctx.fillRect(tx + 18, GROUND_Y + 4, 10, 3)
      }
      ctx.fillStyle = st.groundDark
      ctx.fillRect(tx, GROUND_Y + 15, 27, 13)
      ctx.fillRect(tx + 12, GROUND_Y + 33, 26, 15)
      ctx.fillStyle = 'rgba(255,255,255,0.09)'
      ctx.fillRect(tx + 1, GROUND_Y + 15, 25, 2)
      ctx.fillRect(tx + 13, GROUND_Y + 33, 24, 2)
    }
  }

  // 手繪關卡背景：鏡像無縫拼接＋慢速視差捲動
  function drawArtBackdrop(st, camX) {
    const a = ART['bg_' + st.id]
    if (!a || !a.ready) return false
    const tileW = 640
    const span = tileW * 2
    const off = (((camX * 0.12) % span) + span) % span
    ctx.save()
    ctx.translate(-off, 0)
    ctx.drawImage(a.img, 0, 0, 640, 360)
    ctx.save()
    ctx.translate(tileW * 2, 0)
    ctx.scale(-1, 1)
    ctx.drawImage(a.img, 0, 0, 640, 360)
    ctx.restore()
    ctx.drawImage(a.img, tileW * 2, 0, 640, 360)
    ctx.restore()
    return true
  }

  function drawBackground(st, camX) {
    const t = world ? world.time : 0
    ctx.imageSmoothingEnabled = false

    if (drawArtBackdrop(st, camX)) {
      // 大氣色調與前景暗角，讓手繪背景與像素角色融合
      const tone = ctx.createLinearGradient(0, 0, 0, GROUND_Y)
      tone.addColorStop(0, 'rgba(8, 14, 24, 0.14)')
      tone.addColorStop(0.6, 'rgba(8, 14, 24, 0.02)')
      tone.addColorStop(1, 'rgba(8, 14, 24, 0.22)')
      ctx.fillStyle = tone
      ctx.fillRect(0, 0, W, GROUND_Y)
      drawGroundStrip(st, camX)
      return
    }

    // 天空多段漸層
    const g = ctx.createLinearGradient(0, 0, 0, GROUND_Y)
    g.addColorStop(0, st.skyTop)
    g.addColorStop(0.55, st.skyMid)
    g.addColorStop(1, st.skyBot)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, W, GROUND_Y)

    // 太陽 / 餘暉 / 月暈
    const sunX = Math.round(520 - (camX * 0.025) % 140)
    const sunY = st.id === 'desert' ? 118 : 70
    ctx.fillStyle = st.id === 'beach' ? 'rgba(255,255,240,0.28)' : st.id === 'desert' ? 'rgba(251,146,60,0.28)' : 'rgba(254,240,138,0.2)'
    ctx.beginPath()
    ctx.arc(sunX, sunY, 52, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = st.id === 'desert' ? '#fde047' : st.id === 'citadel' ? '#fdba74' : '#fef9c3'
    ctx.beginPath()
    ctx.arc(sunX, sunY, 26, 0, Math.PI * 2)
    ctx.fill()

    // 多層像素積雲（帶高光與雲底陰影）
    const cloudOff = -((camX * 0.05 + t * 5) % 260)
    for (let x = cloudOff - 260; x < W + 260; x += 260) {
      const cx = Math.round(x)
      const cLight = st.id === 'citadel' ? 'rgba(148,163,184,0.2)' : st.id === 'desert' ? 'rgba(254,215,170,0.45)' : 'rgba(255,255,255,0.68)'
      const cDark = st.id === 'citadel' ? 'rgba(30,41,59,0.35)' : st.id === 'desert' ? 'rgba(194,65,12,0.28)' : 'rgba(148,163,184,0.32)'
      ctx.fillStyle = cLight
      ctx.fillRect(cx + 18, 38, 72, 12)
      ctx.fillRect(cx + 30, 28, 44, 12)
      ctx.fillRect(cx + 42, 22, 20, 8)
      ctx.fillStyle = cDark
      ctx.fillRect(cx + 22, 48, 66, 4)

      ctx.fillStyle = cLight
      ctx.fillRect(cx + 148, 74, 58, 10)
      ctx.fillRect(cx + 160, 66, 32, 10)
      ctx.fillStyle = cDark
      ctx.fillRect(cx + 150, 82, 54, 3)
    }

    if (st.id === 'jungle') {
      // ── M1 叢林瀑布：不規則峭壁山脈＋動態飛瀑＋羽狀棕櫚樹＋石造神廟遺跡 ──
      const farOff = -(camX * 0.12) % 240
      for (let x = farOff - 240; x < W + 240; x += 240) {
        const fx = Math.round(x)
        // 多階峭壁山脊（非簡單三角形）
        ctx.fillStyle = st.farColor
        ctx.beginPath()
        ctx.moveTo(fx, GROUND_Y)
        ctx.lineTo(fx + 24, 178)
        ctx.lineTo(fx + 52, 162)
        ctx.lineTo(fx + 74, 128)
        ctx.lineTo(fx + 106, 134)
        ctx.lineTo(fx + 132, 174)
        ctx.lineTo(fx + 168, 152)
        ctx.lineTo(fx + 206, 186)
        ctx.lineTo(fx + 240, GROUND_Y)
        ctx.fill()
        // 山壁受光岩面
        ctx.fillStyle = st.farHighlight
        ctx.beginPath()
        ctx.moveTo(fx + 74, 128)
        ctx.lineTo(fx + 106, 134)
        ctx.lineTo(fx + 96, 182)
        ctx.lineTo(fx + 68, 170)
        ctx.fill()
        // 遠景動態瀑布（發亮水柱＋流動水紋＋底部水霧）
        ctx.fillStyle = '#bae6fd'
        ctx.fillRect(fx + 82, 138, 18, GROUND_Y - 138)
        ctx.fillStyle = '#e0f2fe'
        const wfShift = Math.floor(t * 90) % 24
        for (let wy = 140 + wfShift; wy < GROUND_Y - 16; wy += 24) {
          ctx.fillRect(fx + 85, wy, 4, 10)
          ctx.fillRect(fx + 93, wy + 8, 3, 9)
        }
        ctx.fillStyle = 'rgba(224,242,254,0.65)'
        ctx.fillRect(fx + 74, GROUND_Y - 22, 34, 14)
      }

      // 大氣薄霧
      const haze = ctx.createLinearGradient(0, 180, 0, GROUND_Y)
      haze.addColorStop(0, 'rgba(243,215,168,0)')
      haze.addColorStop(1, 'rgba(243,215,168,0.28)')
      ctx.fillStyle = haze
      ctx.fillRect(0, 180, W, GROUND_Y - 180)

      // 中景羽狀棕櫚樹＋石遺跡＋藤蔓（視差 0.34x）
      const midOff = -(camX * 0.34) % 180
      for (let x = midOff - 180; x < W + 180; x += 180) {
        const mx = Math.round(x)
        // 古老青苔石柱
        ctx.fillStyle = '#334e48'
        ctx.fillRect(mx + 122, 232, 34, 72)
        ctx.fillStyle = '#4a6b62'
        ctx.fillRect(mx + 118, 226, 42, 8)
        ctx.fillRect(mx + 126, 236, 8, 66)
        ctx.fillStyle = '#3f6212'
        ctx.fillRect(mx + 120, 224, 24, 5)
        // 彎曲棕櫚樹幹（像素階梯狀）
        ctx.fillStyle = '#4a3525'
        for (let s = 0; s < 10; s++) {
          ctx.fillRect(mx + 42 + Math.round(Math.sin(s * 0.25) * 6), 296 - s * 10, 10 - Math.floor(s * 0.2), 11)
        }
        // 羽狀棕櫚葉片（多方向扇形簇，非圓球！）
        const tx = mx + 48
        const ty = 198
        const drawFrond = (dx, dy, len) => {
          ctx.fillStyle = st.midColor
          for (let k = 0; k < len; k += 4) {
            const fx2 = tx + dx * k
            const fy2 = ty + dy * k + (k * k) * 0.014
            ctx.fillRect(Math.round(fx2), Math.round(fy2), 8, 5)
          }
          ctx.fillStyle = st.midHighlight
          for (let k = 0; k < len * 0.7; k += 5) {
            const fx2 = tx + dx * k
            const fy2 = ty + dy * k + (k * k) * 0.014 - 2
            ctx.fillRect(Math.round(fx2), Math.round(fy2), 6, 3)
          }
        }
        drawFrond(-1, -0.35, 36)
        drawFrond(1, -0.35, 36)
        drawFrond(-0.85, 0.1, 30)
        drawFrond(0.85, 0.1, 30)
        drawFrond(-0.35, -0.7, 26)
        drawFrond(0.35, -0.7, 26)
        // 灌木叢剪影
        ctx.fillStyle = '#1f3d33'
        ctx.fillRect(mx + 2, 280, 32, 24)
        ctx.fillRect(mx + 8, 272, 18, 10)
        ctx.fillRect(mx + 86, 282, 28, 22)
      }
    } else if (st.id === 'beach') {
      // ── M2 搶灘殘骸：碧海藍天＋擱淺戰艦 R-724＋閃耀海浪＋沙袋陣地 ──
      // 遠方海島
      const farOff = -(camX * 0.1) % 320
      for (let x = farOff - 320; x < W + 320; x += 320) {
        const fx = Math.round(x)
        ctx.fillStyle = st.farColor
        ctx.beginPath()
        ctx.moveTo(fx + 20, 218)
        ctx.lineTo(fx + 80, 178)
        ctx.lineTo(fx + 145, 196)
        ctx.lineTo(fx + 190, 218)
        ctx.fill()
      }
      // 碧藍大海＋動態波光
      ctx.fillStyle = '#0ea5e9'
      ctx.fillRect(0, 216, W, 62)
      ctx.fillStyle = '#0284c7'
      ctx.fillRect(0, 216, W, 18)
      ctx.fillStyle = 'rgba(224,242,254,0.55)'
      const waveShift = Math.floor(t * 36) % 48
      for (let wx = -waveShift; wx < W + 48; wx += 48) {
        ctx.fillRect(wx, 228, 22, 2)
        ctx.fillRect(wx + 16, 246, 26, 2)
        ctx.fillRect(wx + 8, 264, 30, 3)
      }
      // 擱淺傾斜戰艦殘骸（致敬合金彈頭 3 第一關海灘！）
      const shipOff = -(camX * 0.24) % 420
      for (let x = shipOff - 420; x < W + 420; x += 420) {
        const sx = Math.round(x + 90)
        ctx.save()
        ctx.translate(sx, 244)
        ctx.rotate(-0.14)
        ctx.fillStyle = '#334155'
        ctx.fillRect(-72, -32, 148, 36)
        ctx.fillStyle = '#475569'
        ctx.fillRect(-44, -64, 62, 34)
        ctx.fillStyle = '#1e293b'
        ctx.fillRect(-26, -78, 12, 18)
        ctx.fillRect(-60, -44, 28, 6)
        ctx.fillStyle = '#9a3412'
        ctx.fillRect(-68, -6, 140, 10)
        ctx.fillStyle = '#f8fafc'
        ctx.font = 'bold 9px monospace'
        ctx.fillText('R-724', -24, -14)
        ctx.restore()
      }
      // 白色浪花拍岸與沙灘中景沙袋
      ctx.fillStyle = '#e0f2fe'
      const foam = Math.round(Math.sin(t * 3.5) * 4)
      ctx.fillRect(0, 276 + foam * 0.4, W, 6)
      ctx.fillStyle = '#d4a359'
      ctx.fillRect(0, 280, W, 24)
      const midOff = -(camX * 0.4) % 200
      for (let x = midOff - 200; x < W + 200; x += 200) {
        const mx = Math.round(x)
        // 沙袋防禦工事
        ctx.fillStyle = '#785a3a'
        ctx.fillRect(mx + 34, 286, 46, 18)
        ctx.fillStyle = '#a68256'
        ctx.fillRect(mx + 36, 288, 18, 7)
        ctx.fillRect(mx + 56, 288, 18, 7)
        ctx.fillRect(mx + 44, 280, 22, 8)
      }
    } else if (st.id === 'desert') {
      // ── M3 沙漠峽谷：紅岩平頂山＋夕陽熱浪＋油田抽油機＋高架鐵橋 ──
      const farOff = -(camX * 0.14) % 280
      for (let x = farOff - 280; x < W + 280; x += 280) {
        const fx = Math.round(x)
        // 平頂峽谷岩台（Mesa）
        ctx.fillStyle = st.farColor
        ctx.fillRect(fx + 14, 152, 92, GROUND_Y - 152)
        ctx.fillRect(fx + 28, 134, 62, 20)
        ctx.fillRect(fx + 142, 174, 110, GROUND_Y - 174)
        ctx.fillRect(fx + 162, 158, 68, 18)
        // 夕陽受光岩壁
        ctx.fillStyle = st.farHighlight
        ctx.fillRect(fx + 14, 152, 14, GROUND_Y - 152)
        ctx.fillRect(fx + 142, 174, 16, GROUND_Y - 174)
      }
      // 夕陽熱霧
      const haze = ctx.createLinearGradient(0, 190, 0, GROUND_Y)
      haze.addColorStop(0, 'rgba(247,178,103,0)')
      haze.addColorStop(1, 'rgba(247,178,103,0.32)')
      ctx.fillStyle = haze
      ctx.fillRect(0, 190, W, GROUND_Y - 190)
      // 中景峽谷鐵橋與仙人掌（0.35x）
      const midOff = -(camX * 0.35) % 200
      for (let x = midOff - 200; x < W + 200; x += 200) {
        const mx = Math.round(x)
        // 鐵橋橋墩
        ctx.fillStyle = st.midColor
        ctx.fillRect(mx + 20, 226, 18, 78)
        ctx.fillRect(mx + 120, 226, 18, 78)
        ctx.fillRect(mx, 220, 200, 10)
        ctx.fillStyle = st.midHighlight
        ctx.fillRect(mx, 220, 200, 3)
        // 仙人掌剪影
        ctx.fillStyle = '#3f6212'
        ctx.fillRect(mx + 74, 260, 8, 44)
        ctx.fillRect(mx + 64, 272, 10, 6)
        ctx.fillRect(mx + 64, 262, 6, 12)
        ctx.fillRect(mx + 82, 276, 10, 6)
        ctx.fillRect(mx + 86, 266, 6, 12)
      }
    } else {
      // ── M4 廢墟要塞：防空探照燈＋燃燒摩天樓殘骸＋鋼骨要塞＋飄散火星 ──
      // 掃描探照燈光束
      for (let i = 0; i < 2; i++) {
        const sx = 160 + i * 310
        const ang = Math.sin(t * (0.9 + i * 0.3) + i * 2) * 0.42
        ctx.save()
        ctx.translate(sx, GROUND_Y)
        ctx.rotate(ang)
        ctx.fillStyle = 'rgba(254, 240, 138, 0.09)'
        ctx.beginPath()
        ctx.moveTo(-8, 0)
        ctx.lineTo(-42, -320)
        ctx.lineTo(42, -320)
        ctx.lineTo(8, 0)
        ctx.closePath()
        ctx.fill()
        ctx.restore()
      }
      // 遠景殘破都市剪影（0.15x）
      const farOff = -(camX * 0.15) % 200
      for (let x = farOff - 200; x < W + 200; x += 200) {
        const fx = Math.round(x)
        ctx.fillStyle = st.farColor
        ctx.fillRect(fx + 10, 132, 48, GROUND_Y - 132)
        ctx.fillRect(fx + 66, 172, 42, GROUND_Y - 172)
        ctx.fillRect(fx + 116, 118, 56, GROUND_Y - 118)
        // 燃燒橘紅窗火
        ctx.fillStyle = 'rgba(249, 115, 22, 0.7)'
        ctx.fillRect(fx + 22, 158, 6, 8)
        ctx.fillRect(fx + 36, 186, 6, 8)
        ctx.fillRect(fx + 132, 146, 8, 9)
        ctx.fillRect(fx + 150, 174, 7, 8)
      }
      // 中景鋼骨殘牆（0.36x）
      const midOff = -(camX * 0.36) % 160
      for (let x = midOff - 160; x < W + 160; x += 160) {
        const mx = Math.round(x)
        ctx.fillStyle = st.midColor
        ctx.fillRect(mx + 14, 204, 88, 100)
        ctx.fillStyle = st.midHighlight
        ctx.fillRect(mx + 14, 204, 88, 5)
        ctx.fillStyle = '#18111e'
        ctx.fillRect(mx + 26, 224, 20, 26)
        ctx.fillRect(mx + 62, 224, 20, 26)
        ctx.fillStyle = '#251a2b'
        ctx.fillRect(mx + 112, 214, 10, 90)
        ctx.fillRect(mx + 112, 240, 32, 6)
      }
      // 空中飄散火星
      ctx.fillStyle = 'rgba(251, 146, 60, 0.7)'
      for (let i = 0; i < 14; i++) {
        const ex = (i * 53 + t * 22 - camX * 0.4) % W
        const ey = (i * 37 + t * 18) % (GROUND_Y - 20)
        ctx.fillRect(Math.round((ex + W) % W), Math.round(GROUND_Y - ey), 2, 2)
      }
    }

    drawGroundStrip(st, camX)
  }

  function drawCommando(pl, isRemote) {
    if (!pl.alive || pl.inTank) return
    if (pl.invulnTimer > 0 && Math.floor(world.time * 18) % 2 === 0) return

    ctx.save()
    ctx.translate(Math.round(pl.x - world.cameraX), Math.round(pl.y))
    if (isRemote) ctx.globalAlpha = 0.92
    const f = pl.facing || 1
    const squash = pl.landSquash || 0
    ctx.scale(f * (1 + squash * 0.14), 1 - squash * 0.14)

    const isP1 = pl.slot === 0
    const set = isP1 ? SPR.p1 : SPR.p2
    const moving = Math.abs(pl.vx || 0) > 6
    const crouch = Boolean(pl.crouch)
    const recoilShift = (pl.recoil || 0) * 3.5

    // 地面陰影
    ctx.fillStyle = 'rgba(15, 23, 42, 0.38)'
    ctx.beginPath()
    ctx.ellipse(0, 0, 13, 3.5, 0, 0, Math.PI * 2)
    ctx.fill()

    // 選擇對應動作幀精靈（AI 雪碧圖優先，未載入時用程序化像素圖）
    const artKey = isP1 ? 'p1' : 'p2'
    const useArt = artReady(artKey)
    if (useArt) {
      let col = 0
      let row = 0
      if (pl.knifeTimer > 0) {
        row = 1
        col = 3
      } else if (crouch) {
        row = 1
        col = 1
      } else if (pl.aimY === -1) {
        row = 1
        col = 2
      } else if (moving || !pl.onGround) {
        col = 1 + (Math.floor((pl.anim || 0) * 0.55) % 3)
      }
      drawArt(artKey, col, row, -30 - recoilShift * 0.45, -60, 60, 60, false)
    } else {
      let spr = set.idle
      if (crouch) spr = set.crouch
      else if (!pl.onGround) spr = set.run1
      else if (moving) spr = Math.floor((pl.anim || 0) * 0.9) % 2 === 0 ? set.run1 : set.run2
      ctx.drawImage(spr, -16 - recoilShift * 0.3, -40)

      // 動態飄揚頭巾尾
      const bandColor = isP1 ? '#ef4444' : '#facc15'
      const tailY = crouch ? -25 : -33
      const wave = Math.sin(world.time * 18 + (pl.anim || 0)) * 2.2
      ctx.fillStyle = '#0f172a'
      ctx.fillRect(-19, tailY - 1 + wave, 8, 5)
      ctx.fillStyle = bandColor
      ctx.fillRect(-18, tailY + wave, 7, 3)

      // 武器與槍口方向（依武器顯示不同輪廓＋後座力）
      const gunY = crouch ? -14 : -22
      ctx.save()
      ctx.translate(2 - recoilShift, gunY)
      if (pl.aimY === -1) ctx.rotate(-Math.PI / 2)
      else if (pl.aimY === 1 && !pl.onGround) ctx.rotate(Math.PI / 2)
      const wp = pl.weapon || 'P'
      const wColor = (WEAPONS[wp] || WEAPONS.P).color
      ctx.fillStyle = '#0f172a'
      if (wp === 'R') {
        ctx.fillRect(-6, -5, 28, 9)
        ctx.fillStyle = '#475569'
        ctx.fillRect(-5, -4, 26, 7)
        ctx.fillStyle = wColor
        ctx.fillRect(16, -4, 5, 7)
      } else if (wp === 'H') {
        ctx.fillRect(-2, -4, 23, 7)
        ctx.fillStyle = '#334155'
        ctx.fillRect(-1, -3, 21, 5)
        ctx.fillStyle = '#b45309'
        ctx.fillRect(2, 2, 7, 5)
        ctx.fillStyle = wColor
        ctx.fillRect(16, -2, 4, 3)
      } else if (wp === 'S') {
        ctx.fillRect(-1, -4, 19, 7)
        ctx.fillStyle = '#78350f'
        ctx.fillRect(-1, -3, 7, 5)
        ctx.fillStyle = '#334155'
        ctx.fillRect(6, -3, 11, 5)
        ctx.fillStyle = wColor
        ctx.fillRect(14, -3, 4, 5)
      } else if (wp === 'F') {
        ctx.fillRect(-2, -4, 20, 7)
        ctx.fillStyle = '#dc2626'
        ctx.fillRect(-1, -3, 9, 5)
        ctx.fillStyle = wColor
        ctx.fillRect(13, -3, 5, 5)
      } else {
        ctx.fillRect(0, -4, 15, 6)
        ctx.fillStyle = '#334155'
        ctx.fillRect(1, -3, 13, 4)
        ctx.fillStyle = wColor
        ctx.fillRect(10, -2, 4, 2)
      }
      ctx.restore()

      // 近身刀光
      if (pl.knifeTimer > 0) {
        ctx.strokeStyle = '#38bdf8'
        ctx.lineWidth = 6
        ctx.beginPath()
        ctx.arc(10, gunY - 2, 20, -1.0, 1.0)
        ctx.stroke()
        ctx.strokeStyle = '#ffffff'
        ctx.lineWidth = 3
        ctx.beginPath()
        ctx.arc(10, gunY - 2, 18, -0.95, 0.95)
        ctx.stroke()
      }
    }

    ctx.restore()

    // 頭頂 P1/P2 標記
    ctx.fillStyle = '#0f172a'
    ctx.font = 'bold 10px monospace'
    ctx.textAlign = 'center'
    const label = (isP1 ? 'P1 ' : 'P2 ') + (pl.name || '').slice(0, 6)
    const labelY = useArt ? (crouch ? -50 : -64) : (crouch ? -36 : -47)
    ctx.fillText(label, pl.x - world.cameraX + 1, pl.y + labelY + 1)
    ctx.fillStyle = isP1 ? '#f87171' : '#38bdf8'
    ctx.fillText(label, pl.x - world.cameraX, pl.y + labelY)
  }

  function drawTank(tk) {
    if (tk.destroyed) return
    const x = Math.round(tk.x - world.cameraX)
    const y = Math.round(tk.y)
    const engineBob = tk.driverUid ? Math.sin(world.time * 28) * 1.2 : 0
    const recoilX = (tk.recoil || 0) * 6

    ctx.save()
    ctx.translate(x, y)
    ctx.fillStyle = 'rgba(15, 23, 42, 0.42)'
    ctx.beginPath()
    ctx.ellipse(0, 0, 35, 5, 0, 0, Math.PI * 2)
    ctx.fill()

    ctx.scale(tk.facing * (tk.scaleX || 1), tk.scaleY || 1)
    if (tk.recoil > 0.05) ctx.rotate(-tk.recoil * 0.08)

    const useArt = artReady('vehicles')
    if (useArt) {
      // SV-01 IRON SLUG 手繪雪碧圖（履帶、砲塔與主砲一體成形）
      ctx.translate(0, engineBob)
      drawArt('vehicles', 0, 0, -48 - recoilX * 0.35, -72, 96, 72, tk.flash > 0)
    } else {
      // 履帶外框與動態旋轉路輪
      ctx.fillStyle = '#0f172a'
      ctx.fillRect(-32, -16, 64, 16)
      ctx.fillStyle = '#334155'
      ctx.fillRect(-30, -14, 60, 12)
      const rot = tk.wheelRot || 0
      for (let wx = -22; wx <= 22; wx += 14.5) {
        ctx.fillStyle = '#94a3b8'
        ctx.beginPath()
        ctx.arc(wx, -8, 5.2, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = '#1e293b'
        ctx.beginPath()
        ctx.arc(wx + Math.cos(rot) * 2.2, -8 + Math.sin(rot) * 2.2, 1.8, 0, Math.PI * 2)
        ctx.fill()
      }

      // SV-01 IRON SLUG 像素精靈車身（隨引擎微震）
      ctx.translate(0, engineBob)
      ctx.drawImage(tk.flash > 0 ? SPR.tank.flash : SPR.tank.body, -34, -44)
    }

    // 車頭燈光束
    if (tk.driverUid) {
      ctx.fillStyle = 'rgba(254, 240, 138, 0.22)'
      ctx.beginPath()
      ctx.moveTo(26, -24)
      ctx.lineTo(70, -34)
      ctx.lineTo(70, -12)
      ctx.closePath()
      ctx.fill()
    }

    // 主砲管（帶後座力回縮；使用雪碧圖時砲管已內含）
    if (!useArt) {
      ctx.fillStyle = '#0f172a'
      ctx.fillRect(15 - recoilX, -37, 26, 10)
      ctx.fillStyle = '#475569'
      ctx.fillRect(16 - recoilX, -36, 23, 8)
      ctx.fillStyle = '#94a3b8'
      ctx.fillRect(16 - recoilX, -35, 20, 2)
      ctx.fillStyle = '#1e293b'
      ctx.fillRect(37 - recoilX, -38, 5, 12)
    }

    ctx.restore()

    const tagY = useArt ? -80 : -55
    ctx.textAlign = 'center'
    ctx.font = 'bold 10px monospace'
    if (!tk.driverUid) {
      ctx.fillStyle = '#0f172a'
      ctx.fillText('▲ IRON SLUG [E上車]', x + 1, y + tagY + 1)
      ctx.fillStyle = '#38bdf8'
      ctx.fillText('▲ IRON SLUG [E上車]', x, y + tagY)
    } else {
      const barY = useArt ? -80 : -57
      for (let i = 0; i < tk.maxHp; i++) {
        ctx.fillStyle = '#0f172a'
        ctx.fillRect(x - 25 + i * 13, y + barY, 12, 7)
        ctx.fillStyle = i < tk.hp ? '#4ade80' : '#334155'
        ctx.fillRect(x - 24 + i * 13, y + barY + 1, 10, 5)
      }
    }
  }

  function drawEnemy(en) {
    if (!en.alive) return
    const x = Math.round(en.x - world.cameraX)
    const y = Math.round(en.y)
    if (x < -80 || x > W + 80) return

    ctx.save()
    ctx.translate(x, y)
    ctx.scale(en.facing, 1)
    const flash = en.flash > 0

    const artVehicles = artReady('vehicles')
    const artEnemies = artReady('enemies')
    if (en.type === 'heli') {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.25)'
      ctx.fillRect(-18, GROUND_Y - y - 2, 36, 4)
      if (artVehicles) {
        drawArt('vehicles', 1, 0, -46, -64, 92, 69, flash)
        const rw = 30 + Math.abs(Math.sin(world.time * 38)) * 20
        ctx.fillStyle = 'rgba(241, 245, 249, 0.55)'
        ctx.fillRect(-rw, -59, rw * 2, 2)
      } else {
        ctx.drawImage(flash ? SPR.heli.flash : SPR.heli.body, -30, -24)
        const rw = 24 + Math.abs(Math.sin(world.time * 38)) * 22
        ctx.fillStyle = 'rgba(241, 245, 249, 0.88)'
        ctx.fillRect(-rw - 4, -27, rw * 2, 3)
      }
    } else if (en.type === 'truck') {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.4)'
      ctx.fillRect(-36, -2, 72, 4)
      if (artVehicles) {
        drawArt('vehicles', 2, 0, -48, -69, 96, 72, flash)
      } else {
        ctx.drawImage(flash ? SPR.truck.flash : SPR.truck.body, -36, -38)
        ctx.fillStyle = '#0f172a'
        ctx.fillRect(-32, -13, 64, 13)
        for (const wx of [-22, 0, 22]) {
          ctx.fillStyle = '#94a3b8'
          ctx.beginPath()
          ctx.arc(wx, -6, 5, 0, Math.PI * 2)
          ctx.fill()
        }
      }
    } else {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.34)'
      ctx.beginPath()
      ctx.ellipse(0, 0, 10, 3, 0, 0, Math.PI * 2)
      ctx.fill()
      if (artEnemies) {
        let col = 0
        if (en.type === 'grenadier') col = 2
        else if (en.type === 'shield') col = 3
        else if (en.aimGlint > 0) col = 1
        drawArt('enemies', col, 0, -28, -56, 56, 56, flash)
      } else {
        const set = en.type === 'grenadier' ? SPR.grenadier : SPR.soldier
        const frame = flash ? set.f1 : (Math.floor(en.anim * 0.8) % 2 === 0 ? set.w1 : set.w2)
        ctx.drawImage(frame, -16, -30)
        if (en.type === 'shield') {
          ctx.fillStyle = '#0f172a'
          ctx.fillRect(6, -32, 10, 30)
          ctx.fillStyle = flash ? '#fff7ed' : '#64748b'
          ctx.fillRect(7, -31, 8, 28)
          ctx.fillStyle = '#cbd5e1'
          ctx.fillRect(8, -29, 3, 24)
          ctx.fillStyle = '#0f172a'
          ctx.fillRect(8, -24, 6, 3)
        } else {
          ctx.fillStyle = '#0f172a'
          ctx.fillRect(4, -20, 13, 5)
          ctx.fillStyle = '#475569'
          ctx.fillRect(5, -19, 11, 3)
        }
      }
    }

    // 敵人開火前 0.38 秒亮起瞄準閃光（讓玩家提前反應！）
    if (en.aimGlint > 0) {
      const gx = en.type === 'heli' ? -8 : en.type === 'truck' ? -26 : artEnemies ? 22 : 16
      const gy = en.type === 'heli' ? -22 : en.type === 'truck' ? -46 : artEnemies ? -30 : -18
      ctx.fillStyle = 'rgba(254, 240, 138, ' + (0.45 + en.aimGlint * 0.55).toFixed(2) + ')'
      ctx.beginPath()
      ctx.arc(gx, gy, 3 + en.aimGlint * 4, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }

  function drawBoss(bs) {
    if (!bs.active || (bs.dead && bs.deathTimer <= 0)) return
    const x = Math.round(bs.x - world.cameraX)
    const y = Math.round(bs.y)
    const flash = bs.flash > 0
    const rec = (bs.recoil || 0) * 8

    ctx.save()
    ctx.translate(x + rec * 0.35, y)

    const artBosses = artReady('bosses')
    if (artBosses) {
      // 2x2 Boss 手繪雪碧圖：鐵壁巨獸／巨螯裝甲蟹／沙暴重砲車／赤紅女武神
      const col = bs.type === 'hermit' || bs.type === 'gunship' ? 1 : 0
      const row = bs.type === 'scorpion' || bs.type === 'gunship' ? 1 : 0
      const bob = bs.type === 'gunship' ? Math.sin(world.time * 2.6) * 4 : Math.sin(world.time * 5) * 1.4
      drawArt('bosses', col, row, -92, -136 + bob, 184, 136, flash)
    } else if (bs.type === 'gunship') {
      // M4 赤紅女武神空中堡壘
      ctx.fillStyle = '#0f172a'
      ctx.fillRect(-88, -38, 176, 62)
      ctx.fillRect(-62, -54, 124, 24)
      ctx.fillStyle = flash ? '#fb923c' : '#991b1b'
      ctx.fillRect(-85, -35, 170, 56)
      ctx.fillStyle = flash ? '#fef08a' : '#dc2626'
      ctx.fillRect(-85, -35, 170, 16)
      ctx.fillStyle = flash ? '#fff7ed' : '#7f1d1d'
      ctx.fillRect(-59, -51, 118, 20)
      ctx.fillStyle = '#450a0a'
      for (let rx = -72; rx <= 72; rx += 24) ctx.fillRect(rx, -26, 3, 3)
      ctx.fillStyle = '#facc15'
      ctx.fillRect(-72, -16, 24, 12)
      ctx.fillStyle = '#fef9c3'
      ctx.fillRect(-70, -14, 10, 4)
      const fl = 14 + Math.random() * 16
      ctx.fillStyle = '#f97316'
      ctx.fillRect(-56, 20, 22, fl)
      ctx.fillRect(34, 20, 22, fl)
      ctx.fillStyle = '#fef08a'
      ctx.fillRect(-51, 20, 12, fl * 0.65)
      ctx.fillRect(39, 20, 12, fl * 0.65)
      ctx.fillStyle = '#0f172a'
      ctx.fillRect(-100 + rec, -14, 20, 12)
      ctx.fillRect(-94 + rec, 4, 18, 10)
    } else if (bs.type === 'hermit') {
      // M2 巨螯裝甲蟹 GIANT HERMIT（致敬合金彈頭 3 海灘巨蟹！）
      const legBob = Math.sin(world.time * 8) * 4
      // 蟹腳
      ctx.fillStyle = '#0f172a'
      for (let i = -2; i <= 2; i++) {
        ctx.fillRect(i * 26 - 8, -22 + (i % 2 === 0 ? legBob : -legBob), 12, 24)
      }
      ctx.fillStyle = flash ? '#fb923c' : '#b45309'
      for (let i = -2; i <= 2; i++) {
        ctx.fillRect(i * 26 - 6, -20 + (i % 2 === 0 ? legBob : -legBob), 8, 20)
      }
      // 巨型裝甲螺殼
      ctx.fillStyle = '#0f172a'
      ctx.fillRect(-74, -84, 152, 66)
      ctx.fillRect(-46, -110, 106, 32)
      ctx.fillStyle = flash ? '#fb923c' : '#9a3412'
      ctx.fillRect(-70, -80, 144, 58)
      ctx.fillStyle = flash ? '#fef08a' : '#c2410c'
      ctx.fillRect(-70, -80, 144, 18)
      ctx.fillStyle = flash ? '#fff7ed' : '#7c2d12'
      ctx.fillRect(-42, -106, 98, 28)
      // 巨大機械螯（會開合夾擊）
      const snap = Math.abs(Math.sin(world.time * 5)) * 7
      ctx.fillStyle = '#0f172a'
      ctx.fillRect(-106 + rec, -60 - snap, 38, 18)
      ctx.fillRect(-102 + rec, -40 + snap, 34, 14)
      ctx.fillStyle = flash ? '#fef08a' : '#ea580c'
      ctx.fillRect(-103 + rec, -58 - snap, 32, 13)
      ctx.fillRect(-99 + rec, -38 + snap, 28, 10)
      // 發光黃眼護目鏡與背砲
      ctx.fillStyle = '#0f172a'
      ctx.fillRect(-52, -70, 32, 16)
      ctx.fillStyle = bs.phase === 2 ? '#ef4444' : '#facc15'
      ctx.fillRect(-48, -66, 24, 8)
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(-44, -65, 8, 3)
      ctx.fillStyle = '#334155'
      ctx.fillRect(-84 + rec, -96, 46, 12)
    } else if (bs.type === 'scorpion') {
      // M3 沙暴重砲車 SAND SCORPION（蠍尾重砲裝甲載具）
      ctx.fillStyle = '#0f172a'
      ctx.fillRect(-82, -22, 164, 22)
      for (let wx = -64; wx <= 64; wx += 24) {
        ctx.fillStyle = '#d97706'
        ctx.beginPath()
        ctx.arc(wx, -11, 8, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.fillStyle = '#0f172a'
      ctx.fillRect(-74, -68, 148, 48)
      ctx.fillStyle = flash ? '#fb923c' : '#b45309'
      ctx.fillRect(-70, -64, 140, 42)
      ctx.fillStyle = flash ? '#fef08a' : '#d97706'
      ctx.fillRect(-70, -64, 140, 14)
      // 彎曲高聳蠍尾主砲
      ctx.fillStyle = '#0f172a'
      ctx.fillRect(36, -114, 24, 52)
      ctx.fillRect(-26, -120, 86, 22)
      ctx.fillStyle = flash ? '#fff7ed' : '#92400e'
      ctx.fillRect(40, -110, 16, 46)
      ctx.fillRect(-22, -116, 78, 14)
      ctx.fillStyle = '#334155'
      ctx.fillRect(-78 + rec, -112, 58, 12)
      ctx.fillRect(-92 + rec, -48, 30, 12)
      // 駕駛核心
      ctx.fillStyle = bs.phase === 2 ? '#ef4444' : '#38bdf8'
      ctx.fillRect(-46, -54, 22, 12)
    } else {
      // M1 鐵壁巨獸巨型裝甲車 IRON FORTRESS
      ctx.fillStyle = '#0f172a'
      ctx.fillRect(-84, -24, 168, 24)
      ctx.fillStyle = '#1e293b'
      ctx.fillRect(-82, -22, 164, 20)
      for (let wx = -66; wx <= 66; wx += 22) {
        ctx.fillStyle = '#94a3b8'
        ctx.beginPath()
        ctx.arc(wx, -11, 8, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = '#334155'
        ctx.beginPath()
        ctx.arc(wx, -11, 3.5, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.fillStyle = '#0f172a'
      ctx.fillRect(-79, -77, 158, 56)
      ctx.fillRect(-49, -107, 98, 35)
      ctx.fillStyle = flash ? '#fb923c' : '#475569'
      ctx.fillRect(-76, -74, 152, 52)
      ctx.fillStyle = flash ? '#fef08a' : '#64748b'
      ctx.fillRect(-76, -74, 152, 12)
      ctx.fillStyle = flash ? '#fff7ed' : (bs.phase === 2 ? '#dc2626' : '#334155')
      ctx.fillRect(-46, -104, 92, 32)
      ctx.fillStyle = '#1e293b'
      ctx.fillRect(46, -118, 12, 22)
      for (let rx = -64; rx <= 64; rx += 26) ctx.fillRect(rx, -66, 3, 3)
      ctx.fillStyle = '#0f172a'
      ctx.fillRect(-104 + rec, -90, 58, 13)
      ctx.fillRect(-96 + rec, -58, 38, 14)
      ctx.fillStyle = '#64748b'
      ctx.fillRect(-102 + rec, -88, 52, 4)
      ctx.fillRect(-94 + rec, -56, 32, 4)
      ctx.fillStyle = bs.phase === 2 ? '#fef08a' : '#ef4444'
      ctx.fillRect(-26, -94, 18, 14)
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(-22, -91, 6, 5)
    }

    // 高對比攻擊蓄力預警
    if (bs.telegraph > 0 && !bs.dead) {
      const pulse = 0.55 + Math.sin(world.time * 42) * 0.45
      if (bs.nextAttack === 2) {
        const ly = bs.type === 'gunship' ? 18 : -26
        ctx.fillStyle = 'rgba(56, 189, 248, ' + (0.28 + bs.telegraph * 0.45 * pulse).toFixed(2) + ')'
        ctx.fillRect(-620, ly - 3, 560, 6)
        ctx.fillStyle = 'rgba(224, 242, 254, ' + (0.5 + bs.telegraph * 0.5).toFixed(2) + ')'
        ctx.fillRect(-620, ly - 1, 560, 2)
        const orbR = 6 + bs.telegraph * 11
        ctx.fillStyle = '#38bdf8'
        ctx.beginPath()
        ctx.arc(-58, ly, orbR, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = '#ffffff'
        ctx.beginPath()
        ctx.arc(-58, ly, orbR * 0.52, 0, Math.PI * 2)
        ctx.fill()
      } else {
        const cy = bs.nextAttack === 1 ? (bs.type === 'gunship' ? 0 : -76) : -34
        const cx = bs.nextAttack === 1 ? -10 : -50
        ctx.fillStyle = 'rgba(251, 146, 60, ' + (0.4 + bs.telegraph * 0.6 * pulse).toFixed(2) + ')'
        ctx.beginPath()
        ctx.arc(cx, cy, 5 + bs.telegraph * 8, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    ctx.restore()
  }

  function render() {
    if (!world) {
      // 大廳待機畫面（即時預覽所選 4 大關卡場景）
      const previewId = (roomState && roomState.stageId) || selectedStageId || 'jungle'
      const previewSt = STAGES[previewId] || STAGES.jungle
      drawBackground(previewSt, 0)
      ctx.fillStyle = 'rgba(0,0,0,0.44)'
      ctx.fillRect(0, 0, W, H)
      ctx.textAlign = 'center'
      ctx.fillStyle = '#0f172a'
      ctx.font = '900 34px monospace'
      ctx.fillText('IRON SLUG 鋼鐵突擊', W / 2 + 2, H / 2 - 20)
      ctx.fillStyle = '#facc15'
      ctx.fillText('IRON SLUG 鋼鐵突擊', W / 2, H / 2 - 22)
      ctx.fillStyle = '#bae6fd'
      ctx.font = 'bold 15px sans-serif'
      ctx.fillText('目前關卡：' + previewSt.name + '・BOSS：' + previewSt.bossName, W / 2, H / 2 + 8)
      ctx.fillStyle = '#e2e8f0'
      ctx.font = 'bold 13px sans-serif'
      ctx.fillText('2 人線上合作街機射擊・點擊下方「🚀 開始任務！」立即空降', W / 2, H / 2 + 34)
      return
    }

    ctx.save()
    if (world.shake > 0.5) {
      ctx.translate((Math.random() - 0.5) * world.shake, (Math.random() - 0.5) * world.shake)
    }

    drawBackground(world.stage, world.cameraX)

    // 工業鋼架平台（桁架與警戒條紋）
    for (const pl of world.platforms) {
      const px = Math.round(pl.x - world.cameraX)
      if (px + pl.w < -20 || px > W + 20) continue
      // 鋼架本體與外框
      ctx.fillStyle = '#0f172a'
      ctx.fillRect(px - 1, pl.y - 1, pl.w + 2, pl.h + 2)
      ctx.fillStyle = '#57534e'
      ctx.fillRect(px, pl.y, pl.w, pl.h)
      // 頂部金屬反光邊
      ctx.fillStyle = '#a8a29e'
      ctx.fillRect(px, pl.y, pl.w, 3)
      // 警戒斜紋與桁架鉚釘
      ctx.fillStyle = '#eab308'
      for (let gx = px + 4; gx < px + pl.w - 8; gx += 16) {
        ctx.fillRect(gx, pl.y + 5, 8, 3)
      }
      ctx.fillStyle = '#292524'
      for (let gx = px + 10; gx < px + pl.w - 6; gx += 20) {
        ctx.fillRect(gx, pl.y + 9, 6, 4)
      }
    }

    // 細緻木紋彈藥箱精靈（含受擊閃白）
    const artVehicles = artReady('vehicles')
    for (const cr of world.crates) {
      if (cr.broken) continue
      const cx = Math.round(cr.x - world.cameraX)
      if (cx < -30 || cx > W + 30) continue
      if (artVehicles) drawArt('vehicles', 0, 1, cx - 24, cr.y - 46, 48, 46, cr.flash > 0)
      else ctx.drawImage(cr.flash > 0 ? SPR.crate.flash : SPR.crate.normal, cx - 16, cr.y - 32)
    }

    // DANGER 爆裂紅油桶精靈
    for (const br of world.barrels) {
      if (br.exploded) continue
      const bx = Math.round(br.x - world.cameraX)
      if (bx < -30 || bx > W + 30) continue
      if (artVehicles) drawArt('vehicles', 1, 1, bx - 22, br.y - 44, 44, 44, br.flash > 0)
      else ctx.drawImage(br.flash > 0 ? SPR.barrel.flash : SPR.barrel.normal, bx - 14, br.y - 36)
    }

    // 戰俘 POW 精靈（綁縛 → 敬禮 → 掏寶 → 狂奔）
    for (const pow of world.pows) {
      const px = Math.round(pow.x - world.cameraX)
      if (px < -40 || px > W + 40) continue
      const runBob = pow.fleeing ? Math.abs(Math.sin(pow.anim)) * 3 : 0
      ctx.save()
      ctx.translate(px, Math.round(pow.y - runBob))
      ctx.fillStyle = 'rgba(15, 23, 42, 0.34)'
      ctx.beginPath()
      ctx.ellipse(0, runBob, 10, 3, 0, 0, Math.PI * 2)
      ctx.fill()
      if (artReady('enemies')) {
        let col = 0
        if (!pow.tied) {
          if (pow.saluteTimer > 0) col = 1
          else col = 2 + (Math.floor(pow.anim * 0.9) % 2)
        }
        drawArt('enemies', col, 1, -25, -50, 50, 50, false)
      } else {
        let pspr = SPR.pow.tied
        if (!pow.tied) {
          if (pow.saluteTimer > 0) pspr = SPR.pow.salute
          else pspr = Math.floor(pow.anim * 0.9) % 2 === 0 ? SPR.pow.run1 : SPR.pow.run2
        }
        ctx.drawImage(pspr, -16, -30)
      }
      if (pow.tied) {
        const powLabelY = artReady('enemies') ? -53 : -34
        ctx.fillStyle = '#0f172a'
        ctx.font = 'bold 9px monospace'
        ctx.textAlign = 'center'
        ctx.fillText('POW', 1, powLabelY + 1)
        ctx.fillStyle = '#4ade80'
        ctx.fillText('POW', 0, powLabelY)
      }
      ctx.restore()
    }

    // 掉落道具箱（高對比黑框黃字經典街機方塊）
    for (const pk of world.pickups) {
      const px = Math.round(pk.x - world.cameraX)
      const hover = Math.sin(world.time * 8 + pk.x) * 2
      const py = Math.round(pk.y + hover)
      ctx.fillStyle = '#0f172a'
      ctx.fillRect(px - 12, py - 24, 24, 24)
      ctx.fillStyle = '#1e293b'
      ctx.fillRect(px - 10, py - 22, 20, 20)
      ctx.strokeStyle = '#facc15'
      ctx.lineWidth = 2
      ctx.strokeRect(px - 10, py - 22, 20, 20)
      ctx.fillStyle = pk.kind === 'GRENADE' ? '#38bdf8' : pk.kind === 'SCORE' ? '#fde047' : (WEAPONS[pk.kind]?.color || '#fff')
      ctx.font = '900 13px monospace'
      ctx.textAlign = 'center'
      ctx.fillText(pk.kind === 'GRENADE' ? 'B' : pk.kind === 'SCORE' ? '$' : pk.kind, px, py - 8)
    }

    // 飛散敵兵殘影（誇張中彈後仰）
    for (const cp of world.corpses) {
      ctx.save()
      ctx.globalAlpha = Math.max(0, cp.life / cp.maxLife)
      ctx.translate(Math.round(cp.x - world.cameraX), Math.round(cp.y))
      ctx.rotate(cp.rot)
      ctx.fillStyle = '#0f172a'
      ctx.fillRect(-7, -12, 14, 22)
      ctx.fillStyle = cp.color
      ctx.fillRect(-6, -10, 12, 14)
      ctx.fillStyle = '#fde68a'
      ctx.fillRect(-4, -17, 8, 7)
      ctx.restore()
    }

    // 戰車、敵人、Boss、遠端隊友、本地玩家
    drawTank(world.tank)
    for (const en of world.enemies) drawEnemy(en)
    drawBoss(world.boss)
    for (const r of Object.values(world.remotes)) drawCommando(r, true)
    drawCommando(world.player, false)

    // 誇張槍口火焰（Muzzle Flash）
    for (const mf of world.muzzleFlashes) {
      const mx = mf.x - world.cameraX
      const ratio = mf.life / mf.maxLife
      const sz = mf.size * (0.75 + ratio * 0.45)
      ctx.save()
      ctx.translate(mx, mf.y)
      ctx.rotate(mf.angle)
      ctx.fillStyle = mf.color
      ctx.beginPath()
      ctx.moveTo(0, -sz * 0.35)
      ctx.lineTo(sz * 1.45, 0)
      ctx.lineTo(0, sz * 0.35)
      ctx.lineTo(sz * 0.45, sz * 0.55)
      ctx.lineTo(-sz * 0.2, 0)
      ctx.lineTo(sz * 0.45, -sz * 0.55)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.ellipse(sz * 0.35, 0, sz * 0.48, sz * 0.22, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }

    // 玩家子彈（曳光彈尾跡與高亮度核心）
    for (const b of world.bullets) {
      const bx = b.x - world.cameraX
      const ang = Math.atan2(b.vy, b.vx)
      ctx.save()
      ctx.translate(bx, b.y)
      ctx.rotate(ang)
      if (b.type === 'S') {
        const rad = b.radius || 24
        ctx.fillStyle = 'rgba(251, 146, 60, 0.55)'
        ctx.beginPath()
        ctx.arc(0, 0, rad, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = 'rgba(254, 240, 138, 0.85)'
        ctx.beginPath()
        ctx.arc(0, 0, rad * 0.55, 0, Math.PI * 2)
        ctx.fill()
      } else if (b.type === 'F') {
        const fr = 9 + Math.random() * 6
        ctx.fillStyle = '#ef4444'
        ctx.beginPath()
        ctx.arc(0, 0, fr, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = '#facc15'
        ctx.beginPath()
        ctx.arc(2, 0, fr * 0.65, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = '#ffffff'
        ctx.beginPath()
        ctx.arc(3, 0, fr * 0.3, 0, Math.PI * 2)
        ctx.fill()
      } else if (b.type === 'R') {
        // 火箭彈＋噴射尾焰
        ctx.fillStyle = '#f97316'
        ctx.fillRect(-14, -2.5, 8, 5)
        ctx.fillStyle = '#0f172a'
        ctx.fillRect(-8, -4, 17, 8)
        ctx.fillStyle = '#e2e8f0'
        ctx.fillRect(-7, -3, 13, 6)
        ctx.fillStyle = '#ef4444'
        ctx.fillRect(5, -3, 4, 6)
      } else if (b.type === 'H') {
        // 重機槍長條曳光彈
        ctx.fillStyle = 'rgba(251, 146, 60, 0.45)'
        ctx.fillRect(-20, -2.5, 22, 5)
        ctx.fillStyle = '#fde047'
        ctx.fillRect(-10, -2, 16, 4)
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(-2, -1, 8, 2)
      } else {
        ctx.fillStyle = '#facc15'
        ctx.fillRect(-7, -2, 13, 4)
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(-1, -1, 7, 2)
      }
      ctx.restore()
    }

    // 敵人子彈（高對比外暈＋白芯）
    for (const eb of world.eBullets) {
      const ex = eb.x - world.cameraX
      if (eb.isBeam) {
        // Boss 高能青白光砲彈
        ctx.fillStyle = 'rgba(56, 189, 248, 0.35)'
        ctx.fillRect(ex - 16, eb.y - eb.r * 1.4, 38, eb.r * 2.8)
        ctx.fillStyle = '#38bdf8'
        ctx.beginPath()
        ctx.ellipse(ex, eb.y, eb.r * 1.8, eb.r, 0, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = '#ffffff'
        ctx.beginPath()
        ctx.ellipse(ex, eb.y, eb.r * 1.1, eb.r * 0.5, 0, 0, Math.PI * 2)
        ctx.fill()
      } else {
        ctx.fillStyle = '#0f172a'
        ctx.beginPath()
        ctx.arc(ex, eb.y, eb.r + 1.5, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = eb.color || '#ef4444'
        ctx.beginPath()
        ctx.arc(ex, eb.y, eb.r, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = '#ffffff'
        ctx.beginPath()
        ctx.arc(ex, eb.y, eb.r * 0.45, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    // 手榴彈與戰車砲彈
    for (const g of world.grenades) {
      const gx = g.x - world.cameraX
      ctx.fillStyle = '#0f172a'
      ctx.beginPath()
      ctx.arc(gx, g.y, g.isShell ? 7.5 : 5.5, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = g.isShell ? '#facc15' : '#4ade80'
      ctx.beginPath()
      ctx.arc(gx, g.y, g.isShell ? 6 : 4.2, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(gx - 2, g.y - 2, 2, 2)
    }

    // 衝擊波光環
    for (const sw of world.shockwaves) {
      ctx.save()
      ctx.globalAlpha = Math.max(0, sw.life / sw.maxLife) * 0.85
      ctx.strokeStyle = sw.color
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(sw.x - world.cameraX, sw.y, sw.r, 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()
    }

    // 手繪爆炸雪碧圖（放大＋旋轉＋淡出）
    if (artReady('vehicles')) {
      for (const bl of world.blasts) {
        const ratio = Math.max(0, bl.life / bl.maxLife)
        const sz = bl.r * (1.9 - ratio * 0.4)
        ctx.save()
        ctx.globalAlpha = Math.min(1, ratio * 1.7)
        ctx.translate(bl.x - world.cameraX, bl.y)
        ctx.rotate(bl.rot + (1 - ratio) * 0.35)
        drawArt('vehicles', 2, 1, -sz / 2, -sz / 2, sz, sz, false)
        ctx.restore()
      }
    }

    // 彈殼與多層爆炸粒子／碎塊
    ctx.fillStyle = '#fde047'
    for (const sh of world.shells) ctx.fillRect(sh.x - world.cameraX, sh.y, 3, 2)
    for (const pt of world.particles) {
      const alpha = Math.max(0, pt.life / pt.maxLife)
      const px = pt.x - world.cameraX
      if (pt.kind === 'debris') {
        ctx.save()
        ctx.globalAlpha = alpha
        ctx.translate(px, pt.y)
        ctx.rotate(pt.rot || 0)
        ctx.fillStyle = pt.color
        ctx.fillRect(-pt.r, -pt.r * 0.65, pt.r * 2, pt.r * 1.3)
        ctx.restore()
      } else {
        ctx.globalAlpha = pt.kind === 'smoke' ? alpha * 0.7 : alpha
        ctx.fillStyle = pt.color
        ctx.beginPath()
        ctx.arc(px, pt.y, pt.r, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    ctx.globalAlpha = 1

    // 飄浮文字（加陰影更清晰）
    ctx.font = 'bold 12px monospace'
    ctx.textAlign = 'center'
    for (const ft of world.floatTexts) {
      const fx = ft.x - world.cameraX
      ctx.fillStyle = '#0f172a'
      ctx.fillText(ft.text, fx + 1, ft.y + 1)
      ctx.fillStyle = ft.color
      ctx.fillText(ft.text, fx, ft.y)
    }

    ctx.restore()

    // ── 街機 HUD 覆蓋層（仿經典合金彈頭雙人介面＋底部戰俘列）──
    const p = world.player
    const wDef = WEAPONS[p.weapon] || WEAPONS.P
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)'
    ctx.fillRect(8, 8, 236, 46)
    ctx.strokeStyle = '#facc15'
    ctx.lineWidth = 1.5
    ctx.strokeRect(8, 8, 236, 46)

    // 武器方形高對比圖標 [H]/[S]/[R]/[F]/[P]
    ctx.fillStyle = '#0f172a'
    ctx.fillRect(14, 14, 30, 34)
    ctx.strokeStyle = wDef.color
    ctx.lineWidth = 2
    ctx.strokeRect(14, 14, 30, 34)
    ctx.fillStyle = wDef.color
    ctx.font = '900 18px monospace'
    ctx.textAlign = 'center'
    ctx.fillText(p.weapon, 29, 37)

    ctx.textAlign = 'left'
    ctx.font = 'bold 11px monospace'
    ctx.fillStyle = p.slot === 0 ? '#f87171' : '#38bdf8'
    ctx.fillText((p.slot === 0 ? '1UP ' : '2UP ') + '❤'.repeat(Math.max(0, p.lives)), 52, 24)
    ctx.fillStyle = '#facc15'
    ctx.fillText('SCORE ' + String(p.score).padStart(7, '0'), 142, 24)
    ctx.fillStyle = '#e2e8f0'
    ctx.fillText('ARMS ' + (p.weapon === 'P' ? '∞' : String(p.ammo).padStart(3, '0')) + '   BOMB ' + String(p.grenades).padStart(2, '0'), 52, 44)

    // 駕駛戰車時顯示 SLUG 裝甲條
    if (p.inTank && !world.tank.destroyed) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.8)'
      ctx.fillRect(8, 58, 124, 14)
      ctx.fillStyle = '#38bdf8'
      ctx.font = 'bold 9px monospace'
      ctx.fillText('SLUG', 13, 68)
      for (let i = 0; i < world.tank.maxHp; i++) {
        ctx.fillStyle = i < world.tank.hp ? '#4ade80' : '#334155'
        ctx.fillRect(48 + i * 26, 61, 22, 8)
      }
    }

    // 隊友狀態 HUD（右上角）
    const remList = Object.values(world.remotes)
    if (remList.length > 0) {
      const r = remList[0]
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)'
      ctx.fillRect(W - 210, 8, 202, 46)
      ctx.strokeStyle = '#38bdf8'
      ctx.strokeRect(W - 210, 8, 202, 46)
      ctx.fillStyle = r.slot === 0 ? '#f87171' : '#38bdf8'
      ctx.fillText((r.slot === 0 ? '1UP ' : '2UP ') + (r.name || 'ALLY').slice(0, 7) + ' ❤' + r.lives, W - 202, 24)
      ctx.fillStyle = '#facc15'
      ctx.fillText('SCORE ' + String(r.score || 0).padStart(7, '0'), W - 202, 44)
    }

    // 底部左下角：本關已解救戰俘（POW）迷你小人列（致敬正統合金彈頭）
    if (p.pows > 0) {
      const maxIcons = Math.min(p.pows, 10)
      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)'
      ctx.fillRect(8, H - 26, 46 + maxIcons * 15, 20)
      ctx.fillStyle = '#4ade80'
      ctx.font = 'bold 9px monospace'
      ctx.textAlign = 'left'
      ctx.fillText('POW', 14, H - 13)
      for (let i = 0; i < maxIcons; i++) {
        const ix = 44 + i * 15
        const iy = H - 10
        ctx.fillStyle = '#d97706'
        ctx.fillRect(ix, iy - 8, 7, 8)
        ctx.fillStyle = '#fed7aa'
        ctx.fillRect(ix + 1, iy - 13, 5, 5)
        ctx.fillStyle = '#f8fafc'
        ctx.fillRect(ix, iy - 14, 7, 2)
        ctx.fillRect(ix + 1, iy - 9, 5, 2)
      }
    }

    // Boss 血條（分段街機血條＋Phase 2 警告閃爍）
    if (world.boss.active && !world.boss.dead) {
      const bw = 280
      const bx = (W - bw) / 2
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)'
      ctx.fillRect(bx - 5, 58, bw + 10, 24)
      ctx.strokeStyle = world.boss.phase === 2 && Math.floor(world.time * 8) % 2 === 0 ? '#facc15' : '#ef4444'
      ctx.lineWidth = 1.5
      ctx.strokeRect(bx - 5, 58, bw + 10, 24)
      const hpRatio = Math.max(0, world.boss.hp / world.boss.maxHp)
      ctx.fillStyle = world.boss.phase === 2 ? '#f97316' : '#ef4444'
      ctx.fillRect(bx, 68, bw * hpRatio, 10)
      ctx.fillStyle = 'rgba(255,255,255,0.28)'
      ctx.fillRect(bx, 68, bw * hpRatio, 3)
      ctx.fillStyle = '#fef08a'
      ctx.font = 'bold 10px monospace'
      ctx.textAlign = 'center'
      ctx.fillText(world.boss.name + (world.boss.phase === 2 ? ' [ENRAGED]' : ''), W / 2, 66)
    }

    // 經典閃爍 GO! → 箭頭
    if (world.goArrowTimer > 0.6 && Math.floor(world.time * 4) % 2 === 0) {
      ctx.fillStyle = '#facc15'
      ctx.font = '900 22px monospace'
      ctx.textAlign = 'right'
      ctx.fillText('GO! ➔', W - 18, 92)
    }

    // 中央任務橫幅（MISSION START / HEAVY MACHINE GUN / MISSION COMPLETE）
    if (world.bannerTimer > 0) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.76)'
      ctx.fillRect(0, H / 2 - 42, W, 80)
      ctx.textAlign = 'center'
      ctx.fillStyle = '#facc15'
      ctx.font = '900 28px monospace'
      ctx.fillText(world.bannerText, W / 2, H / 2 - 4)
      ctx.fillStyle = '#f8fafc'
      ctx.font = 'bold 13px sans-serif'
      ctx.fillText(world.bannerSub, W / 2, H / 2 + 22)
    }
  }

  // ── 2 人線上同步邏輯（120ms 週期）──
  function applyServerState(ms) {
    if (!ms) return
    roomState = ms
    updateLobbyUi(ms)

    const me = api.getMe ? api.getMe() : { uid: 'local' }

    if (ms.status === 'playing') {
      localMode = false
      if (!world || activeRound !== ms.round) {
        activeRound = ms.round
        pendingBossDamage = 0
        pendingKilled.clear()
        pendingRescued.clear()
        pendingBroken.clear()
        world = createWorld(ms.stageId, ms.seed, ms.bossMaxHp)
        playSfx('start')
      }
      // 同步遠端隊友與世界進度
      world.cameraX = Math.max(world.cameraX, ms.cameraX || 0)
      if (ms.bossActive) world.boss.active = true
      if (typeof ms.bossHp === 'number') {
        world.boss.hp = Math.min(world.boss.hp, ms.bossHp)
      }
      const kSet = new Set(ms.killedIds || [])
      for (const en of world.enemies) if (en.alive && kSet.has(en.id)) en.alive = false
      const rSet = new Set(ms.rescuedPowIds || [])
      for (const pow of world.pows) {
        if (pow.tied && rSet.has(pow.id)) { pow.tied = false; pow.rescued = true; pow.saluteTimer = 0 }
      }
      const bSet = new Set(ms.brokenCrateIds || [])
      for (const cr of world.crates) if (!cr.broken && bSet.has(cr.id)) cr.broken = true

      // 戰車狀態同步（非本人駕駛時跟隨伺服器）
      if (ms.tank && ms.tank.driverUid !== me.uid) {
        world.tank.x = ms.tank.x
        world.tank.y = ms.tank.y || GROUND_Y
        world.tank.hp = ms.tank.hp
        world.tank.facing = ms.tank.facing
        world.tank.driverUid = ms.tank.driverUid
        world.tank.destroyed = ms.tank.destroyed
        if (world.player.inTank) world.player.inTank = false
      }

      // 遠端隊友列表
      const activeRemoteUids = new Set()
      for (const pl of Object.values(ms.players || {})) {
        if (pl.uid === me.uid) {
          world.player.slot = pl.slot
          continue
        }
        activeRemoteUids.add(pl.uid)
        if (!world.remotes[pl.uid]) {
          world.remotes[pl.uid] = { ...pl, tx: pl.x, ty: pl.y || GROUND_Y, y: pl.y || GROUND_Y, anim: 0, invulnTimer: pl.invuln ? 1 : 0, knifeTimer: 0 }
        } else {
          const rm = world.remotes[pl.uid]
          rm.tx = pl.x
          rm.ty = pl.y || GROUND_Y
          rm.vx = pl.vx
          rm.facing = pl.facing
          rm.aimY = pl.aimY
          rm.crouch = pl.crouch
          rm.inTank = pl.inTank
          rm.alive = pl.alive
          rm.lives = pl.lives
          rm.weapon = pl.weapon
          rm.score = pl.score
          rm.slot = pl.slot
          rm.name = pl.name
          rm.invulnTimer = pl.invuln ? 1 : 0
          rm.knifeTimer = pl.knife ? 0.15 : 0
        }
      }
      for (const uid of Object.keys(world.remotes)) {
        if (!activeRemoteUids.has(uid)) delete world.remotes[uid]
      }
    } else if (ms.status === 'victory' && world && world.status !== 'victory') {
      world.status = 'victory'
      world.boss.hp = 0
      world.boss.dead = true
      world.bannerText = 'MISSION COMPLETE!'
      world.bannerSub = '兩人合作過關！可點「📣 公佈戰報」'
      world.bannerTimer = 99
      playSfx('victory')
    } else if (ms.status === 'gameover' && world && world.status !== 'gameover') {
      world.status = 'gameover'
      world.bannerText = 'MISSION FAILED'
      world.bannerSub = '全隊陣亡・點擊「🚀 開始任務」再戰！'
      world.bannerTimer = 99
    } else if (ms.status === 'lobby' && !localMode) {
      world = null
      activeRound = 0
    }
  }

  async function syncToServer() {
    if (!world || localMode || syncInFlight || !roomState || roomState.status !== 'playing') return
    syncInFlight = true
    const p = world.player
    const tk = world.tank
    const bossDmg = pendingBossDamage
    const killed = Array.from(pendingKilled)
    const rescued = Array.from(pendingRescued)
    const broken = Array.from(pendingBroken)
    const tAction = pendingTankAction
    pendingBossDamage = 0
    pendingKilled.clear()
    pendingRescued.clear()
    pendingBroken.clear()
    pendingTankAction = 'none'

    try {
      const res = await api.post('metal/sync', {
        x: Math.round(p.x),
        y: Math.round(p.y),
        vx: Math.round(p.vx),
        vy: Math.round(p.vy),
        facing: p.facing,
        aimY: p.aimY,
        crouch: p.crouch,
        shooting: keys.fire,
        knife: p.knifeTimer > 0,
        inTank: p.inTank,
        alive: p.alive,
        invuln: p.invulnTimer > 0,
        lives: p.lives,
        weapon: p.weapon,
        ammo: p.ammo,
        grenades: p.grenades,
        score: p.score,
        kills: p.kills,
        pows: p.pows,
        cameraX: Math.round(world.cameraX),
        bossDamage: bossDmg,
        bossActive: world.boss.active,
        killedIds: killed,
        rescuedPowIds: rescued,
        brokenCrateIds: broken,
        tank: {
          x: Math.round(tk.x),
          y: Math.round(tk.y),
          hp: tk.hp,
          facing: tk.facing,
          destroyed: tk.destroyed,
          action: tAction,
        },
      })
      if (res && res.metal) applyServerState(res.metal)
    } catch {
      // 網路短暫失敗時保留增量下次補送
      pendingBossDamage += bossDmg
      killed.forEach((id) => pendingKilled.add(id))
      rescued.forEach((id) => pendingRescued.add(id))
      broken.forEach((id) => pendingBroken.add(id))
    } finally {
      syncInFlight = false
    }
  }

  function updateLobbyUi(ms) {
    const stEl = $('metal-st')
    const rosterEl = $('metal-roster')
    const players = Object.values(ms.players || {}).sort((a, b) => a.slot - b.slot)
    const st = STAGES[ms.stageId] || STAGES.jungle
    if (stEl) {
      const tag = ms.status === 'playing' ? '🔥 激戰中' : ms.status === 'victory' ? '🏆 任務完成' : ms.status === 'gameover' ? '💀 任務失敗' : '🪖 大廳待機'
      stEl.textContent = '🪖 鋼鐵突擊 IRON SLUG・' + st.name + '・' + tag + '（' + players.length + '/2 人）'
    }
    if (rosterEl) {
      if (players.length === 0) {
        rosterEl.innerHTML = '目前尚無隊員，點「🙋 加入小隊」或直接「🚀 開始任務」即可出擊（最多 2 人線上合作）！'
      } else {
        rosterEl.innerHTML = players.map((p) => {
          const badge = p.slot === 0 ? '<b style="color:#f87171">[P1 紅頭巾]</b>' : '<b style="color:#38bdf8">[P2 藍護目鏡]</b>'
          return badge + ' ' + String(p.name || '').replace(/[<>&]/g, '') + ' — ' + (p.score || 0).toLocaleString() + ' 分（擊殺 ' + (p.kills || 0) + ' / 戰俘 ' + (p.pows || 0) + '）'
        }).join('<br>')
      }
    }
    document.querySelectorAll('[data-mstage]').forEach((btn) => {
      btn.classList.toggle('pri', btn.getAttribute('data-mstage') === ms.stageId)
    })
  }

  // ── 綁定按鈕與操控（鍵盤＋手機多點觸控）──
  const keyMap = {
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    KeyJ: 'fire', KeyZ: 'fire', Space: 'fire',
    KeyK: 'jump', KeyX: 'jump',
    KeyL: 'grenade', KeyC: 'grenade',
    KeyE: 'tank', ShiftLeft: 'tank', ShiftRight: 'tank',
  }

  function isMetalActive() {
    const panel = $('p-metal')
    return Boolean(panel && panel.classList.contains('active'))
  }

  window.addEventListener('keydown', (e) => {
    if (!isMetalActive()) return
    const k = keyMap[e.code]
    if (k) {
      e.preventDefault()
      keys[k] = true
    }
  })
  window.addEventListener('keyup', (e) => {
    const k = keyMap[e.code]
    if (k) keys[k] = false
  })
  window.addEventListener('blur', () => {
    Object.keys(keys).forEach((k) => { keys[k] = false })
  })

  // 手機觸控虛擬按鈕（支援多指同時按住移動＋射擊＋跳躍）
  const padBindings = [
    ['mp-left', 'left'],
    ['mp-right', 'right'],
    ['mp-up', 'up'],
    ['mp-down', 'down'],
    ['mp-fire', 'fire'],
    ['mp-jump', 'jump'],
    ['mp-bomb', 'grenade'],
    ['mp-tank', 'tank'],
  ]
  padBindings.forEach(([id, k]) => {
    const el = $(id)
    if (!el) return
    const down = (e) => { e.preventDefault(); keys[k] = true; el.classList.add('held') }
    const up = (e) => { e.preventDefault(); keys[k] = false; el.classList.remove('held') }
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    el.addEventListener('pointerleave', up)
  })

  // 房間動作按鈕
  const bindBtn = (id, fn) => { const el = $(id); if (el) el.onclick = fn }
  bindBtn('metal-join', async () => {
    const r = await api.post('metal/join', {})
    if (r && !r.ok && r.error) api.toast(r.error)
  })
  bindBtn('metal-start', async () => {
    const r = await api.post('metal/start', {})
    if (!r || !r.ok) {
      // 未登入或離線環境自動啟用單機試玩（採用目前所選 4 大關卡）
      localMode = true
      const sid = selectedStageId || (roomState && roomState.stageId) || 'jungle'
      const st = STAGES[sid] || STAGES.jungle
      world = createWorld(st.id, Date.now() % 99991, st.bossMaxHp)
      playSfx('start')
      api.toast('已啟動單機演練：' + st.name)
    }
  })
  bindBtn('metal-reset', async () => {
    localMode = false
    world = null
    await api.post('metal/reset', {})
  })
  bindBtn('metal-share', async () => {
    const r = await api.post('metal/share', {})
    if (r && r.ok) api.toast('已公佈鋼鐵突擊戰報到群組！')
  })
  bindBtn('metal-fs', () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    else stageEl.requestFullscreen && stageEl.requestFullscreen().catch(() => {})
  })
  document.querySelectorAll('[data-mstage]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const stageId = btn.getAttribute('data-mstage')
      if (!stageId || !STAGES[stageId]) return
      selectedStageId = stageId
      document.querySelectorAll('[data-mstage]').forEach((b) => {
        b.classList.toggle('pri', b.getAttribute('data-mstage') === stageId)
      })
      api.post('metal/config', { stageId })
    })
  })

  // ── 註冊 SSE 回呼與啟動主迴圈 ──
  window.__METAL_ON_STATE__ = applyServerState
  const initSt = api.getState && api.getState()
  if (initSt && initSt.metal) applyServerState(initSt.metal)

  let lastTs = performance.now()
  function loop(ts) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000))
    lastTs = ts
    if (isMetalActive()) {
      if (world) {
        updateWorld(dt)
        syncTimer += dt
        if (syncTimer >= 0.12) {
          syncTimer = 0
          syncToServer()
        }
      }
      render()
    }
    requestAnimationFrame(loop)
  }
  requestAnimationFrame(loop)
})()
`
