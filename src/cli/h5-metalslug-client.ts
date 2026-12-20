// 2–4 人線上合作橫向捲軸射擊（IRON SQUAD / 鋼鐵突擊）前端引擎
// 由 /api/arcade/assets/metalslug.js 動態載入，零外部美術依賴，程序化像素風繪製＋Web Audio 復古街機音效

export const METALSLUG_CLIENT_JS = String.raw`(() => {
  'use strict'
  const api = window.__ARCADE_BRIDGE__
  if (!api) return

  const $ = (id) => document.getElementById(id)
  const cv = $('metal-cv')
  const stageEl = $('metal-stage')
  const consoleEl = $('metal-console') || stageEl
  if (!cv || !stageEl) return
  const ctx = cv.getContext('2d')
  if (!ctx) return

  // ── 內部復古寬螢幕解析度（640x360，16:9 清晰像素風）──
  const W = 640
  const H = 360
  const GROUND_Y = 320
  const GROUND_TOP_Y = 292
  cv.width = W
  cv.height = H

  // ── 即時可調參數：開發控制台 __MS_DEBUG__.shield(size, lift) / frame(scale) 立即生效，免重新載入 ──
  // shieldSize：盾直徑（null = 預設站立 100／蹲 84）；shieldLift：圓心相對直徑上提比例（0.2 = 20%）
  // shieldAlpha：護盾透明度倍率（乘在 0.62+層數×0.1 上；0.3＝幾乎半透明、只有淡淡一圈）
  // shieldRestFade：俘虜演出（敬禮→掏寶→狂奔）期間護盾淡出的透明度，不擋視覺焦點
  // lobbyFrame：大廳前景外框放大倍率（放大＝左右前景被推出畫面邊緣、中央表演露出更多）
  const TUNE = { shieldSize: null, shieldLift: 0.2, shieldAlpha: 0.3, shieldRestFade: 0.12, lobbyFrame: 1.3 }

  const STAGES = {
    jungle: {
      id: 'jungle',
      name: '🌴 M1 叢林瀑布',
      length: 7600,
      bossX: 7260,
      bossName: 'IRON FORTRESS 鐵壁巨獸',
      bossType: 'fortress',
      bossMaxHp: 160,
      diff: 1.0,
      tankX: 3500,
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
      length: 8000,
      bossX: 7660,
      bossName: 'GIANT HERMIT 巨螯裝甲蟹',
      bossType: 'hermit',
      bossMaxHp: 190,
      diff: 1.1,
      tankX: 3700,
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
      length: 8300,
      bossX: 7960,
      bossName: 'SAND SCORPION 沙暴重砲車',
      bossType: 'scorpion',
      bossMaxHp: 210,
      diff: 1.2,
      tankX: 3850,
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
      length: 8700,
      bossX: 8360,
      bossName: 'SKY DREADNOUGHT 赤紅女武神',
      bossType: 'gunship',
      bossMaxHp: 240,
      diff: 1.3,
      tankX: 4050,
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
    P: { name: 'PISTOL', label: 'P', fireRate: 0.19, dmg: 1, speed: 560, ammoAdd: 999, color: '#fde047' },
    H: { name: 'HEAVY MACHINE GUN', label: 'H', fireRate: 0.085, dmg: 1, speed: 640, ammoAdd: 140, color: '#fb923c' },
    S: { name: 'SHOTGUN', label: 'S', fireRate: 0.45, dmg: 4, speed: 460, ammoAdd: 20, color: '#f87171' },
    R: { name: 'ROCKET LAUNCHER', label: 'R', fireRate: 0.42, dmg: 6, speed: 410, ammoAdd: 22, color: '#38bdf8' },
    F: { name: 'FLAME SHOT', label: 'F', fireRate: 0.12, dmg: 2, speed: 340, ammoAdd: 55, color: '#facc15' },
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
    p1: ['p1_sheet.png', 4, 3, 64, 64],
    p2: ['p2_sheet.png', 4, 3, 64, 64],
    p3: ['p3_sheet.png', 4, 3, 64, 64],
    p4: ['p4_sheet.png', 4, 3, 64, 64],
    throwArt: ['throw_sheet.png', 2, 2, 64, 64],
    throwArt34: ['throw_p34_sheet.png', 2, 2, 64, 64],
    enemies: ['enemies_sheet.png', 4, 2, 64, 64],
    soldier: ['enemy_soldier_sheet.png', 4, 2, 64, 64],
    special: ['enemy_special_sheet.png', 4, 2, 64, 64],
    vehicles: ['vehicles_sheet.png', 3, 2, 112, 84],
    tankAnim: ['tank_anim_sheet.png', 4, 1, 112, 84],
    vulcan: ['tank_vulcan_sheet.png', 5, 1, 48, 48],
    bosses: ['bosses_sheet.png', 2, 2, 184, 136],
    items: ['items_sheet.png', 4, 2, 32, 32],
    ground: ['terrain_ground_sheet.png', 2, 2, 256, 68],
    props: ['props_terrain_sheet.png', 2, 2, 128, 64],
    tower: ['tower_sheet.png', 3, 1, 256, 256],
    gimmickOilWell: ['gimmick_oilwell_sheet.png', 4, 2, 128, 128],
    gimmickProps: ['gimmick_props_sheet.png', 4, 3, 64, 64],
    parachuteCanopy: ['parachute_canopy_sheet.png', 2, 1, 64, 64],
    // 牢籠：欄＝關卡材質（0 竹籠／1 鐵柵／2 鋼牢／3 漂流木），列＝0 完好／1 受損
    cages: ['cage_sheet.png', 4, 2, 64, 80],
    // 補給站：欄 0 待機／欄 1 靠近亮燈
    supply: ['supply_sheet.png', 2, 1, 128, 112],
    // 主角護甲護盾（2x2 四格旋轉動畫）
    shield: ['shield_sheet.png', 2, 2, 64, 64],
    // Boss 攻擊特效：上排藍／紅電漿彗星各 2 格動畫；下排橘／青蓄力球、衝擊波環、落石
    bossfx: ['bossfx_sheet.png', 4, 2, 48, 48],
    // 槍口火焰像素雪碧圖
    muzzle: ['muzzle_sheet.png', 1, 1, 48, 48],
    bg_jungle: ['bg_jungle.png', 1, 1, 640, 360],
    bg_beach: ['bg_beach.png', 1, 1, 640, 360],
    bg_desert: ['bg_desert.png', 1, 1, 640, 360],
    bg_citadel: ['bg_citadel.png', 1, 1, 640, 360],
    // 視差深度層（768x432 透明條帶；雲霧＝上半、前景＝頂角＋底緣、中心留空）
    cl_jungle: ['cl_jungle.png', 1, 1, 768, 432],
    cl_beach: ['cl_beach.png', 1, 1, 768, 432],
    cl_desert: ['cl_desert.png', 1, 1, 768, 432],
    cl_citadel: ['cl_citadel.png', 1, 1, 768, 432],
    fg_jungle: ['fg_jungle.png', 1, 1, 768, 432],
    fg_beach: ['fg_beach.png', 1, 1, 768, 432],
    fg_desert: ['fg_desert.png', 1, 1, 768, 432],
    fg_citadel: ['fg_citadel.png', 1, 1, 768, 432],
    // v3 三段式前景：起點框 fgs／中段連接帶 fgm（左右 15%＋中心全空、可平鋪）／終點框 fge
    fgs_jungle: ['fgs_jungle.png', 1, 1, 768, 432],
    fgm_jungle: ['fgm_jungle.png', 1, 1, 768, 432],
    fge_jungle: ['fge_jungle.png', 1, 1, 768, 432],
    fgs_beach: ['fgs_beach.png', 1, 1, 768, 432],
    fgm_beach: ['fgm_beach.png', 1, 1, 768, 432],
    fge_beach: ['fge_beach.png', 1, 1, 768, 432],
    fgs_desert: ['fgs_desert.png', 1, 1, 768, 432],
    fgm_desert: ['fgm_desert.png', 1, 1, 768, 432],
    fge_desert: ['fge_desert.png', 1, 1, 768, 432],
    fgs_citadel: ['fgs_citadel.png', 1, 1, 768, 432],
    fgm_citadel: ['fgm_citadel.png', 1, 1, 768, 432],
    fge_citadel: ['fge_citadel.png', 1, 1, 768, 432],
    // 大廳輪播封面照（4 角色同框 × 4 場景，640×360 全幅）
    cover_jungle: ['cover_jungle.png', 1, 1, 640, 360],
    cover_beach: ['cover_beach.png', 1, 1, 640, 360],
    cover_desert: ['cover_desert.png', 1, 1, 640, 360],
    cover_citadel: ['cover_citadel.png', 1, 1, 640, 360],
  }
  const ART = {}
  for (const key of Object.keys(ART_SRC)) {
    const def = ART_SRC[key]
    const rec = { img: new Image(), ready: false, cols: def[1], rows: def[2], cw: def[3], ch: def[4] }
    rec.img.onload = () => { rec.ready = rec.img.naturalWidth > 0 }
    rec.img.src = '/api/arcade/assets/metal/' + def[0] + '?v=21'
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
  function drawArtRegion(key, col, row, syFrac, shFrac, dx, dy, dw, dh) {
    const a = ART[key]
    if (!a || !a.ready) return false
    const sy = row * a.ch + a.ch * syFrac
    const sh = a.ch * shFrac
    ctx.drawImage(a.img, col * a.cw, sy, a.cw, sh, dx, dy + dh * syFrac, dw, dh * shFrac)
    return true
  }

  // ── 音效／BGM 偏好持久化與 Web Audio 復古街機合成器 ──
  const METAL_AUDIO_KEY = 'metal.audio'
  let audioPrefs = { vol: 0.7, sfx: true, bgm: true }
  try {
    const raw = localStorage.getItem(METAL_AUDIO_KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (typeof parsed.vol === 'number' && Number.isFinite(parsed.vol)) audioPrefs.vol = Math.max(0, Math.min(1, parsed.vol))
      if (typeof parsed.sfx === 'boolean') audioPrefs.sfx = parsed.sfx
      if (typeof parsed.bgm === 'boolean') audioPrefs.bgm = parsed.bgm
    }
  } catch {}
  function saveAudioPrefs() {
    try { localStorage.setItem(METAL_AUDIO_KEY, JSON.stringify(audioPrefs)) } catch {}
  }
  function syncAudioUi() {
    const bgmBtn = $('metal-bgm-btn')
    if (bgmBtn) {
      bgmBtn.textContent = audioPrefs.bgm ? '🎵 BGM：開' : '🎵 BGM：關'
      bgmBtn.classList.toggle('pri', audioPrefs.bgm)
    }
    const sfxBtn = $('metal-sfx-btn')
    if (sfxBtn) {
      sfxBtn.textContent = audioPrefs.sfx ? '🔊 音效：開' : '🔇 音效：關'
      sfxBtn.classList.toggle('pri', audioPrefs.sfx)
    }
    const volEl = $('metal-vol')
    if (volEl) volEl.value = String(Math.round(audioPrefs.vol * 100))
  }
  let paused = false

  function playSfx(type) {
    if (!audioPrefs.sfx || audioPrefs.vol <= 0) return
    if (api.sfxOn && !api.sfxOn()) return
    const ac = api.getAudioCtx && api.getAudioCtx()
    if (!ac) return
    if (ac.state === 'suspended') ac.resume().catch(() => {})
    const now = ac.currentTime
    const vScale = audioPrefs.vol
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
      g.gain.setValueAtTime(Math.max(0.001, gainVal * vScale), now)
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
      g.gain.setValueAtTime(Math.max(0.001, gainVal * vScale), now + delay)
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
    } else if (type === 'throw') {
      mkNoise(0.09, 980, 0.09, 0.7)
      mkTone('triangle', 320, 170, 0.09, 0.09)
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

  // ── 護甲與牢籠 ──
  const ARMOR_MAX = 3
  const CAGE_HP = 6
  // Boss 出招間隔：本輪整體 -10%，第二階段（半血後）再提高頻率
  const BOSS_ATTACK_BASE = { 1: 2.6, 2: 1.95 }
  const BOSS_ATTACK_SHRINK = 0.9
  const BOSS_PHASE2_BOOST = 0.85
  function bossAttackInterval(phase) {
    const base = (phase === 2 ? BOSS_ATTACK_BASE[2] : BOSS_ATTACK_BASE[1]) * BOSS_ATTACK_SHRINK
    return Math.round((phase === 2 ? base * BOSS_PHASE2_BOOST : base) * 100) / 100
  }
  // Boss 各招式的實際槍口／發射源（相對 bs.x/bs.y）：彈幕、槍口閃光與蓄力預警共用，對齊 bosses_sheet 雪碧圖
  function bossMuzzle(bs, idx) {
    if (bs.type === 'hermit') {
      if (idx === 0) return { x: -46, y: -36 }
      if (idx === 1) return { x: -30, y: -110 }
      if (idx === 2) return { x: -58, y: -26 }
      if (idx === 3) return { x: -58, y: -14 }
    } else if (bs.type === 'scorpion') {
      if (idx === 0) return { x: -44, y: -38 }
      if (idx === 1) return { x: -20, y: -106 }
      if (idx === 2) return { x: -56, y: -26 }
      if (idx === 3) return { x: -56, y: -14 }
    } else if (bs.type === 'gunship') {
      if (idx === 0) return { x: -18, y: -12 }
      if (idx === 1) return { x: -62, y: -34 }
      if (idx === 2) return { x: -84, y: -48 }
      if (idx === 3) return { x: -46, y: -10 }
    } else {
      if (idx === 0) return { x: -44, y: -34 }
      if (idx === 1) return { x: -10, y: -74 }
      if (idx === 2) return { x: -56, y: -26 }
      if (idx === 3) return { x: -60, y: -14 }
    }
    return { x: -50, y: -34 }
  }
  // 預先抽下一招（不連續重複）：蓄力預警才能畫在真正要出招的槍口
  function pickNextBossAttack(bs) {
    const pool = bs.phase === 2 ? [0, 1, 2, 3, 4, 5] : [0, 1, 2, 3, 5]
    let h = Math.floor(Math.random() * pool.length)
    if (pool[h] === bs.attackIdx) h = (h + 1) % pool.length
    return pool[h]
  }
  // 各關牢籠底座高度（px，依 cage_sheet 繪製尺寸量測）
  const CAGE_BASE_LIFT = { jungle: 0, beach: 6, desert: 11, citadel: 6 }

  // ── 4 人隊員槽位設定 ──
  // 玩家編號（依加入順序）決定代表色；角色外觀另由 charId 決定，可重複
  const SLOT_META = [
    { tag: 'P1', up: '1UP', color: '#f87171', dark: '#7f1d1d' },
    { tag: 'P2', up: '2UP', color: '#38bdf8', dark: '#0c4a6e' },
    { tag: 'P3', up: '3UP', color: '#4ade80', dark: '#14532d' },
    { tag: 'P4', up: '4UP', color: '#facc15', dark: '#713f12' },
  ]
  const CHAR_META = [
    { name: '赤隼', artKey: 'p1', trait: '紅頭巾・重機槍 H 60' },
    { name: '蒼鏡', artKey: 'p2', trait: '護目鏡・開局護甲 +1' },
    { name: '影狼', artKey: 'p3', trait: '墨鏡・火箭 R 15' },
    { name: '金雀', artKey: 'p4', trait: '金髮頭帶・手榴彈 10' },
  ]
  // ── 角色開局配備（與伺服器 startMetalMission 一致）──
  const START_GRENADES = 6
  const CHAR_LOADOUT = [
    { weapon: 'H', ammo: 60, armor: 0, grenades: START_GRENADES }, // 赤隼：重機槍 H 60
    { weapon: 'P', ammo: 999, armor: 1, grenades: START_GRENADES }, // 蒼鏡：開局 1 層護甲
    { weapon: 'R', ammo: 15, armor: 0, grenades: START_GRENADES }, // 影狼：火箭 R 15
    { weapon: 'P', ammo: 999, armor: 0, grenades: 10 }, // 金雀：手榴彈 10（其他人 6）
  ]
  // ── 金幣與補給站（單關內有效，各自用自己的錢，每項每人限購一次）──
  const SUPPLY_ITEMS = [
    { id: 'armor', label: '護甲 +1', cost: 15 },
    { id: 'bombs', label: '手榴彈 +5', cost: 10 },
    { id: 'hmg', label: 'H 補滿', cost: 20 },
  ]
  function supplyOptionRects() {
    const cw = 150
    const ch = 46
    const gap = 8
    const x0 = (W - (cw * 3 + gap * 2)) / 2
    return SUPPLY_ITEMS.map((it, i) => ({ x: x0 + i * (cw + gap), y: 108, w: cw, h: ch, idx: i }))
  }
  // 大廳選人卡的畫布座標（640×360，底部橫排，讓上方輪播封面照露出來）
  function charCardRects() {
    const cw = 142
    const ch = 58
    const gap = 10
    const x0 = (W - (cw * 4 + gap * 3)) / 2
    return [0, 1, 2, 3].map((c) => ({ x: x0 + c * (cw + gap), y: 292, w: cw, h: ch }))
  }
  // 大廳封面輪播：4 場景（每張 4 角色同框）＋該場景前景外框
  const LOBBY_STAGE_ORDER = ['jungle', 'beach', 'desert', 'citadel']
  const LOBBY_COVER_MS = 3800
  let lobbyCoverIdx = 0
  let lobbyCoverAt = performance.now()
  let lobbyStageManual = false
  let lobbyShownStage = ''
  let lobbyPrevStage = ''
  let lobbySwitchAt = 0
  let lastLobbyRoomStage = ''
  function resetLobbyCarousel() {
    const idx = LOBBY_STAGE_ORDER.indexOf(selectedStageId)
    lobbyCoverIdx = idx >= 0 ? idx : 0
    lobbyCoverAt = performance.now()
    lobbyStageManual = false
  }
  const charOf = (pl) => {
    const c = pl && pl.charId !== undefined && pl.charId !== null ? Number(pl.charId) : pl ? pl.slot : 0
    return c >= 0 && c <= 3 ? c : 0
  }
  const CHAR_STORE_KEY = 'metal.charId'
  let selectedChar = 0
  try {
    const saved = Number(localStorage.getItem(CHAR_STORE_KEY))
    if ([0, 1, 2, 3].includes(saved)) selectedChar = saved
  } catch {}
  // 開局倒數：看到新的 launchAt 時以本機時間起算 3 秒（避免裝置時鐘誤差）
  const COUNTDOWN_MS = 3000
  let seenLaunchAt = 0
  let localLaunchDeadline = 0
  function countdownLeftMs() {
    if (!roomState || roomState.status === 'playing' || !roomState.launchAt) return 0
    return Math.max(0, localLaunchDeadline - Date.now())
  }

  // ── 房間與連線狀態 ──
  let roomState = null
  let selectedStageId = 'jungle'
  let localMode = false // 單機即時試玩 fallback
  let activeRound = 0
  let lastSyncStartMs = 0
  let syncInFlight = false
  let pendingBossDamage = 0
  let pendingBossAttack = null
  let pendingKilled = new Set()
  let pendingRescued = new Set()
  let pendingBroken = new Set()
  let pendingExplodedBarrels = new Set()
  let pendingDestroyedTowers = new Set()
  let pendingDetonatedMines = new Set()
  let pendingOilWellDamage = {}
  let pendingFoundSecrets = new Set()
  let pendingClearedAmbushes = new Set()
  let pendingShots = []
  const seenShotIds = new Set()
  let shotSeq = 0
  let pendingTankAction = 'none'
  let lastLobbyKey = ''
  let lastLobbyDomMs = 0

  function queueShot(kind, weapon, x, y, vx, vy) {
    if (localMode) return
    const me = api.getMe ? api.getMe() : { uid: 'p' }
    if (pendingShots.length >= 12) pendingShots.shift()
    pendingShots.push({
      id: String(me.uid || 'p').slice(0, 12) + '_' + (++shotSeq),
      kind,
      weapon: weapon || 'P',
      x: Math.round(x),
      y: Math.round(y),
      vx: Math.round(vx),
      vy: Math.round(vy),
    })
  }

  // ── 操控狀態（鍵盤 + 手機觸控共用）──
  const keys = {
    left: false,
    right: false,
    up: false,
    down: false,
    fire: false,
    knife: false,
    jump: false,
    grenade: false,
    tank: false,
  }
  const prevKeys = { jump: false, grenade: false, tank: false, knife: false }

  // ── 遊戲世界狀態 ──
  let world = null

  // 伏擊戰：觸發／換波／生成（房主與隊友端共用，敵人 id 為確定性）
  function triggerAmbush(amb) {
    amb.triggered = true
    amb.active = true
    amb.waveIdx = 0
    world.bannerText = amb.title
    world.bannerSub = amb.sub
    world.bannerTimer = 1.6
    playSfx('start')
    spawnAmbushWave(amb)
  }
  function advanceAmbushWave(amb) {
    amb.waveIdx++
    world.bannerText = 'WAVE ' + (amb.waveIdx + 1) + '!'
    world.bannerSub = '敵方增援抵達！'
    world.bannerTimer = 1.2
    spawnAmbushWave(amb)
  }
  function spawnAmbushWave(amb) {
    const wave = (amb.waves && amb.waves[amb.waveIdx]) || []
    const DEF = { soldier: [3, 250], grenadier: [4, 350], shield: [6, 450], heli: [10, 700], truck: [14, 1000] }
    for (const sp of wave) {
      const enId = 'amb_' + amb.id + '_' + amb.spawnIdx++
      if (world.enemies.some((e) => e.id === enId)) continue
      const x = sp.s === 'L' ? amb.lockCamX - sp.o : amb.lockCamX + W + sp.o
      const y = sp.t === 'heli' ? sp.y || 114 : GROUND_Y
      const hp = sp.hp || DEF[sp.t][0]
      world.enemies.push({
        id: enId,
        type: sp.t, x, y, vx: 0, vy: 0, hp, maxHp: hp, facing: x > world.player.x ? -1 : 1,
        fireCd: 1.2 + Math.random() * 1.0, aimGlint: 0, flash: 0,
        anim: Math.random() * 10, phase: Math.random() * 6.28, alive: true,
        score: sp.sc || DEF[sp.t][1], baseY: y, ambushId: amb.id,
        targetX: sp.tx ? amb.lockCamX + W - sp.tx : undefined,
        isMidBoss: Boolean(sp.mb),
      })
    }
  }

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
    const waterZones = []
    const elevatedSpawns = []

    // 分段地形結構：階梯高台（terrace）／高架長橋（bridge）／狙擊平台（platform）輪替出現
    // 依種子洗牌段型（每輪 bag 打散，避免每關都是 階梯→長橋→高塔 固定輪替）
    const segBag = []
    const nextSegMode = () => {
      if (segBag.length === 0) {
        const fresh = [0, 1, 2, 3, 4, 5]
        for (let i = fresh.length - 1; i > 0; i--) {
          const j = Math.floor(rng() * (i + 1))
          const t = fresh[i]
          fresh[i] = fresh[j]
          fresh[j] = t
        }
        segBag.push(...fresh)
      }
      return segBag.shift()
    }
    let segIdx = 0
    for (let px = 360 + Math.floor(rng() * 80); px < st.bossX - 440; px += 400 + Math.floor(rng() * 180)) {
      const mode = nextSegMode()
      if (mode === 3) {
        // 開闊地：只有零散矮掩體，留給地面混戰
        if (rng() > 0.4) platforms.push({ x: px + Math.floor(rng() * 120), y: GROUND_Y - 36 - Math.floor(rng() * 16), w: 80 + Math.floor(rng() * 40), h: 14, kind: 'platform' })
        segIdx++
        continue
      }
      if (mode === 4) {
        // 之字形跳台：三階交錯往上，頂端有守軍
        const up = rng() > 0.5
        for (let k = 0; k < 3; k++) {
          platforms.push({ x: px + k * 92, y: GROUND_Y - (up ? 44 + k * 38 : 120 - k * 38), w: 84, h: 14, kind: k === 1 ? 'bridge' : 'platform' })
        }
        const topK = up ? 2 : 0
        elevatedSpawns.push({ type: rng() > 0.5 ? 'soldier' : 'grenadier', x: px + topK * 92 + 42, y: GROUND_Y - 120, minX: px + topK * 92 + 12, maxX: px + topK * 92 + 72 })
        segIdx++
        continue
      }
      if (mode === 5) {
        // 低空長走道：一條很長的低橋，下方可蹲行穿越
        const len = 220 + Math.floor(rng() * 120)
        platforms.push({ x: px, y: GROUND_Y - 56, w: len, h: 14, kind: 'bridge' })
        elevatedSpawns.push({ type: 'soldier', x: px + len - 50, y: GROUND_Y - 56, minX: px + 30, maxX: px + len - 20 })
        segIdx++
        continue
      }
      if (mode === 0) {
        // 階梯式實心高台（可逐層跳上，高處配置守軍）
        platforms.push({ x: px, y: GROUND_Y - 40, w: 120, h: 14, kind: 'terrace' })
        platforms.push({ x: px + 108, y: GROUND_Y - 82, w: 148, h: 14, kind: 'terrace' })
        elevatedSpawns.push({ type: segIdx % 2 === 0 ? 'soldier' : 'grenadier', x: px + 185, y: GROUND_Y - 82, minX: px + 128, maxX: px + 236 })
        if (rng() > 0.45) {
          platforms.push({ x: px + 244, y: GROUND_Y - 122, w: 112, h: 14, kind: 'platform' })
        }
      } else if (mode === 1) {
        // 上下雙路線長橋（走上層木橋或下層地面突破）
        platforms.push({ x: px - 30, y: GROUND_Y - 62, w: 96, h: 14, kind: 'platform' })
        platforms.push({ x: px + 60, y: GROUND_Y - 94, w: 230, h: 14, kind: 'bridge' })
        elevatedSpawns.push({ type: 'soldier', x: px + 175, y: GROUND_Y - 94, minX: px + 80, maxX: px + 270 })
      } else {
        // 雙層高低狙擊台（上層為可破壞木鋼瞭望高塔）
        platforms.push({ x: px, y: GROUND_Y - 68, w: 136, h: 14, kind: 'platform' })
        const tower = { x: px + 146, y: GROUND_Y - 118, w: 124, h: 14, kind: 'tower', hp: 8, maxHp: 8, destructible: true, destroyed: false, shake: 0, flash: 0, collapseT: 0 }
        platforms.push(tower)
        elevatedSpawns.push({ type: 'grenadier', x: px + 208, y: GROUND_Y - 118, minX: px + 166, maxX: px + 250, towerRef: tower })
      }
      segIdx++
    }

    // 淺水灘區域（僅 M1 叢林瀑布溪流；M2 搶灘改用沙灘原生浪花貼圖）
    if (st.id === 'jungle') {
      waterZones.push({ x: 580, w: 280 })
      waterZones.push({ x: 2140, w: 300 })
      waterZones.push({ x: st.tankX + 680, w: 280 })
    }

    // Boss 戰場戰術低台（躲避低空掃射與打空中 Boss）
    platforms.push({ x: st.bossX - 180, y: GROUND_Y - 72, w: 120, h: 14, kind: 'platform' })

    const findNearestPlat = (wx) => {
      for (const pl of platforms) {
        if (!pl.destructible && wx >= pl.x + 20 && wx <= pl.x + pl.w - 20) return pl
      }
      return null
    }

    // 沿路生成戰俘 POW（第一位在 x=320 送重機槍 H；部分高價值 POW 配置於高台）
    const weaponDrops = ['H', 'S', 'R', 'F', 'H', 'S']
    // 戰俘掉落加權隨機（武器／手雷／勳章／食物／彈藥補給／稀有 1UP；同一關 1UP 最多 1 個）
    let lifeLeft = 1
    const rollPowDrop = () => {
      const r = rng()
      if (r < 0.34) return ['H', 'S', 'R', 'F'][Math.floor(rng() * 4)]
      if (r < 0.52) return 'GRENADE'
      if (r < 0.66) return 'SCORE'
      if (r < 0.8) return 'FOOD'
      if (r < 0.92 || lifeLeft <= 0) return 'AMMO'
      lifeLeft--
      return 'LIFE'
    }
    let powIdx = 0
    let cagedCount = 0
    for (let x = 320; x < st.bossX - 280; x += 420 + Math.floor(rng() * 160)) {
      const elevPl = powIdx >= 1 && powIdx % 2 === 1 ? findNearestPlat(x) : null
      // 牢籠俘虜：每關 1–2 位（地面），需先打破牢籠，獎勵加倍護甲
      const cageRoll = rng()
      const caged = !elevPl && powIdx >= 2 && cagedCount < 2 && (cagedCount === 0 || cageRoll < 0.35)
      if (caged) cagedCount++
      pows.push({
        caged,
        cageHp: caged ? CAGE_HP : 0,
        cageFlash: 0,
        cageShake: 0,
        id: 'pow_' + powIdx,
        x: elevPl ? Math.round(elevPl.x + elevPl.w * 0.5) : x,
        y: elevPl ? elevPl.y : GROUND_Y,
        tied: true,
        rescued: false,
        saluteTimer: 0,
        dropPending: false,
        fleeing: false,
        drop: powIdx === 0 ? 'H' : rollPowDrop(),
        anim: 0,
      })
      powIdx++
    }

    // 可破壞彈藥木箱 / 沙包（部分置於高台＋加入載具維修箱 REPAIR）
    let crateIdx = 0
    for (let x = 280; x < st.bossX - 240; x += 360) {
      const cx = x + Math.floor(rng() * 50)
      const elevPl = crateIdx % 3 === 2 ? findNearestPlat(cx) : null
      const dropKind = crateIdx % 4 === 3 ? 'REPAIR' : crateIdx % 3 === 0 ? 'GRENADE' : crateIdx % 3 === 1 ? 'SCORE' : weaponDrops[crateIdx % weaponDrops.length]
      crates.push({
        id: 'crate_' + crateIdx,
        x: elevPl ? Math.round(elevPl.x + elevPl.w * 0.35) : cx,
        y: elevPl ? elevPl.y : GROUND_Y,
        hp: 4,
        maxHp: 4,
        flash: 0,
        broken: false,
        drop: dropKind,
      })
      crateIdx++
    }

    // 隱藏射擊互動點（每關 3 處：依隨機種子分布在不同水平區段與高/中/低高度，連續射擊 4 次掉高分寶石與隨機重武）
    const secrets = []
    const secZoneW = (st.bossX - 900) / 3
    const secHeights = [
      () => GROUND_Y - (46 + Math.floor(rng() * 24)),
      () => GROUND_Y - (98 + Math.floor(rng() * 44)),
      () => GROUND_Y - (156 + Math.floor(rng() * 38)),
    ]
    const secWeapons = ['H', 'S', 'R', 'F']
    for (let si = 0; si < 3; si++) {
      const hFn = secHeights[Math.floor(rng() * secHeights.length)]
      secrets.push({
        id: 'sec_' + si,
        x: Math.round(480 + si * secZoneW + (0.15 + rng() * 0.7) * secZoneW),
        y: hFn(),
        hp: 4,
        found: false,
        flash: 0,
        dropWeapon: secWeapons[Math.floor(rng() * secWeapons.length)],
      })
    }

    // 關卡專屬機關（M1 天降蛋與蛇／M2 海上艦砲轟炸／M3 噴油井＋反戰車地雷／M4 夜空探照燈＋天降要塞大砲彈）
    const oilWells = []
    if (st.id === 'desert') {
      oilWells.push({
        id: 'oil_0',
        x: Math.round(st.bossX * 0.24 + rng() * 60),
        y: GROUND_Y,
        hp: 24,
        maxHp: 24,
        destroyed: false,
        flash: 0,
        cycle: rng() * 1.5,
      })
      oilWells.push({
        id: 'oil_1',
        x: Math.round(st.bossX * 0.66 + rng() * 60),
        y: GROUND_Y,
        hp: 24,
        maxHp: 24,
        destroyed: false,
        flash: 0,
        cycle: 1.2 + rng() * 1.5,
      })
    }
    const mines = []
    if (st.id === 'desert') {
      for (let mx = 620; mx < st.bossX - 360; mx += 340) {
        const candX = mx + Math.floor(rng() * 60)
        if (oilWells.some((ow) => Math.abs(candX - ow.x) < 90)) continue
        mines.push({ id: 'mine_' + mines.length, x: candX, y: GROUND_Y, armed: true, flash: 0 })
      }
    }
    const searchlights = []
    const citadelShellTriggers = []
    if (st.id === 'citadel') {
      for (let sx = 720; sx < st.bossX - 420; sx += 760) {
        searchlights.push({ x: sx, phase: sx * 0.01, lockT: 0, cooldown: 0 })
      }
      const cZoneW = (st.bossX - 1300) / 3
      for (let ci = 0; ci < 3; ci++) {
        const triggerX = Math.round(820 + ci * cZoneW + (0.15 + rng() * 0.7) * cZoneW)
        citadelShellTriggers.push({
          triggerX,
          targetX: Math.min(st.bossX - 110, Math.round(triggerX + 75 + rng() * 120)),
          triggered: false,
        })
      }
    }
    const jungleDropTriggers = []
    if (st.id === 'jungle') {
      const jZoneW = (st.bossX - 1100) / 4
      for (let ji = 0; ji < 4; ji++) {
        const triggerX = Math.round(650 + ji * jZoneW + (0.15 + rng() * 0.7) * jZoneW)
        jungleDropTriggers.push({
          triggerX,
          eggCount: 1 + (rng() < 0.55 ? 1 : 0),
          snakeCount: 1 + (rng() < 0.55 ? 1 : 0),
          eggOffsets: [Math.round(80 + rng() * 180), Math.round(120 + rng() * 180)],
          snakeOffsets: [Math.round(100 + rng() * 190), Math.round(140 + rng() * 190)],
          triggered: false,
        })
      }
    }
    let shellSeed = ((seed || 2025) * 1664525 + 1013904223) >>> 0
    const shellRng = () => {
      shellSeed = (shellSeed * 1664525 + 1013904223) >>> 0
      return shellSeed / 4294967296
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
        phase: rng() * Math.PI * 2,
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

    // 確保每關都有兩架武裝直升機登場（供戰車對空火神砲展現威力）
    addEnemy('heli', (st.tankX || 1440) + 260, 122, 10, 700)
    addEnemy('heli', st.bossX - 580, 118, 10, 700)

    // 高台／長橋駐守敵兵（活動範圍鎖定在所屬平台內）
    for (const sp of elevatedSpawns) {
      addEnemy(sp.type, sp.x, sp.y, sp.type === 'grenadier' ? 4 : 3, sp.type === 'grenadier' ? 300 : 200)
      const last = enemies[enemies.length - 1]
      last.platMinX = sp.minX
      last.platMaxX = sp.maxX
      if (sp.towerRef) last.towerRef = sp.towerRef
    }

    // 鎖鏡頭伏擊戰區（Ambush Gates：進場鎖鏡頭、清光敵波解鎖 GO!）
    // 伏擊劇本：依種子從 5 種劇本抽 3 場（位置也隨機），每場 1–3 波，清完一波才來下一波
    // 生成規格：t 類型、s 'R' 右側入場／'L' 左側包抄、o 偏移、y 高度（直升機）、hp、sc 分數、mb 中魔王、tx 卡車停點（距右緣）
    const AMBUSH_SCRIPTS = {
      armor: {
        title: 'AMBUSH!', sub: '裝甲運兵車突襲！',
        waves: [
          [{ t: 'truck', s: 'R', o: 24, hp: 30, sc: 2500, mb: true, tx: 82 }, { t: 'soldier', s: 'R', o: 8 }, { t: 'shield', s: 'R', o: 60 }],
          [{ t: 'grenadier', s: 'R', o: 30 }, { t: 'soldier', s: 'L', o: 16 }],
        ],
      },
      pincer: {
        title: 'PINCER ATTACK!', sub: '前後夾擊！背後也有敵人！',
        waves: [
          [{ t: 'soldier', s: 'R', o: 8 }, { t: 'soldier', s: 'L', o: 16 }, { t: 'soldier', s: 'R', o: 52 }],
          [{ t: 'grenadier', s: 'L', o: 20 }, { t: 'shield', s: 'R', o: 20 }, { t: 'soldier', s: 'L', o: 60 }],
        ],
      },
      air: {
        title: 'AIR RAID!', sub: '擊落武裝直升機！',
        waves: [
          [{ t: 'heli', s: 'R', o: 10, y: 112 }, { t: 'soldier', s: 'R', o: 30 }],
          [{ t: 'heli', s: 'R', o: 10, y: 128 }, { t: 'heli', s: 'L', o: 40, y: 100 }],
        ],
      },
      phalanx: {
        title: 'SHIELD WALL!', sub: '突破盾牌方陣！用手榴彈！',
        waves: [
          [{ t: 'shield', s: 'R', o: 8 }, { t: 'shield', s: 'R', o: 44 }, { t: 'grenadier', s: 'R', o: 84 }],
          [{ t: 'shield', s: 'R', o: 8 }, { t: 'grenadier', s: 'R', o: 50 }, { t: 'grenadier', s: 'L', o: 20 }],
        ],
      },
      convoy: {
        title: 'HEAVY ASSAULT!', sub: '殲滅三波增援部隊！',
        waves: [
          [{ t: 'soldier', s: 'R', o: 8 }, { t: 'soldier', s: 'R', o: 48 }],
          [{ t: 'truck', s: 'R', o: 20, hp: 14, sc: 1000, tx: 78 }, { t: 'soldier', s: 'L', o: 16 }],
          [{ t: 'heli', s: 'R', o: 10, y: 114 }, { t: 'grenadier', s: 'R', o: 44 }],
        ],
      },
    }
    const scriptKeys = Object.keys(AMBUSH_SCRIPTS)
    for (let i = scriptKeys.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1))
      const t = scriptKeys[i]
      scriptKeys[i] = scriptKeys[j]
      scriptKeys[j] = t
    }
    const ambushXs = [
      Math.round(st.bossX * (0.2 + rng() * 0.08)),
      Math.round((st.tankX || 3500) + 700 + rng() * 500),
      Math.round(st.bossX * (0.8 + rng() * 0.05)),
    ]
    const ambushes = ambushXs.map((tx, i) => {
      const sc = AMBUSH_SCRIPTS[scriptKeys[i]]
      return {
        id: 'amb_' + (i + 1),
        triggerX: tx,
        lockCamX: tx - 220,
        title: sc.title,
        sub: sc.sub,
        waves: sc.waves,
        waveIdx: 0,
        spawnIdx: 0,
        triggered: false,
        active: false,
        cleared: false,
      }
    })

    // 關底 BOSS（血量本輪 +20%；多人時由伺服器傳入已縮放的 bossMaxHp）
    const resolvedBossMaxHp = bossMaxHp || Math.round(st.bossMaxHp * 1.2)
    const boss = {
      type: st.bossType,
      name: st.bossName,
      x: st.bossX + 180,
      y: st.bossType === 'gunship' ? 118 : GROUND_Y,
      hp: resolvedBossMaxHp,
      maxHp: resolvedBossMaxHp,
      active: false,
      dead: false,
      flash: 0,
      recoil: 0,
      phase: 1,
      attackTimer: bossAttackInterval(1),
      attackIdx: 0,
      nextAttack: 1,
      telegraph: 0,
      deathTimer: 0,
      hoverT: 0,
    }

    const tankX = st.tankX || 1440
    const me = api.getMe ? api.getMe() : { uid: 'local', name: 'P1' }
    const myRoomPl = !localMode && roomState && roomState.players ? roomState.players[me.uid] : null
    const mySlot = myRoomPl ? myRoomPl.slot : 0
    const myChar = myRoomPl ? charOf(myRoomPl) : selectedChar
    const loadout = CHAR_LOADOUT[myChar] || CHAR_LOADOUT[0]

    // 補給站：Boss 區前空地（避開平台／木箱／油桶／油井／地雷），靠近跳 3 個選項
    let supplyX = Math.round(st.bossX - 560)
    for (let tries = 0; tries < 16; tries++) {
      const blocked =
        platforms.some((pl) => supplyX + 74 > pl.x && supplyX - 74 < pl.x + pl.w) ||
        crates.some((cr) => Math.abs(cr.x - supplyX) < 64) ||
        barrels.some((br) => Math.abs(br.x - supplyX) < 64) ||
        pows.some((pw) => Math.abs(pw.x - supplyX) < 56) ||
        oilWells.some((ow) => Math.abs(ow.x - supplyX) < 80) ||
        mines.some((mn) => Math.abs(mn.x - supplyX) < 80)
      if (!blocked) break
      supplyX -= 64
    }
    const supply = {
      x: Math.max(tankX + 300, Math.round(supplyX)),
      y: GROUND_Y,
      near: false,
      bought: { armor: false, bombs: false, hmg: false },
    }

    return {
      stageId,
      seed: seed || 2025,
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
      waterZones,
      secrets,
      oilWells,
      mines,
      searchlights,
      citadelShellTriggers,
      skyShells: [],
      jungleDropTriggers,
      jungleEggs: [],
      jungleSnakes: [],
      shellings: [],
      shellingTimer: 4.5,
      shellRng,
      supplyDrops: [],
      supplyTimer: 14,
      supply,
      ambushes,
      enemies,
      pows,
      crates,
      barrels,
      pickups: [],
      bullets: [],
      eBullets: [],
      grenades: [],
      particles: [],
      ripples: [],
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
        charId: myChar,
        x: 240 + mySlot * 44, // 起點框景左側 25-35% 是濃密區，生成點放在框景漸淡區外讓角色立刻可見（首敵人在 450+）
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
        grenadeTimer: 0,
        inTank: false,
        alive: true,
        respawnTimer: 0,
        invulnTimer: 2.6,
        lives: 5,
        armor: loadout.armor,
        armorGlow: 0,
        weapon: loadout.weapon,
        ammo: loadout.ammo,
        grenades: loadout.grenades,
        coins: 0,
        score: 0,
        kills: 0,
        pows: 0,
        stagePows: 0,
        anim: 0,
        hmgSweep: 0,
        lastAimY: 0,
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

  function spawnWaterSplash(x, big, dir) {
    if (!world || !world.particles) return
    const plumeCount = big ? 7 : 4
    const dropCount = big ? 10 : 5
    const f = dir || 1
    for (let i = 0; i < plumeCount; i++) {
      const spread = (i / Math.max(1, plumeCount - 1) - 0.5) * 1.4
      world.particles.push({
        x: x + spread * (big ? 16 : 9),
        y: GROUND_Y - 1,
        vx: spread * (big ? 58 : 34) - f * (big ? 14 : 18),
        vy: -(big ? 95 : 58) - Math.random() * (big ? 55 : 32),
        w: big ? 4 : 3,
        h: big ? 6 : 4,
        life: big ? 0.28 : 0.21,
        maxLife: big ? 0.28 : 0.21,
        color: i % 2 === 0 ? '#e0f2fe' : '#7dd3fc',
        kind: 'splash',
      })
    }
    for (let i = 0; i < dropCount; i++) {
      world.particles.push({
        x: x + (Math.random() - 0.5) * (big ? 24 : 12),
        y: GROUND_Y - 2,
        vx: (Math.random() - 0.5) * (big ? 115 : 68) - f * 12,
        vy: -(big ? 85 : 52) - Math.random() * (big ? 75 : 40),
        w: 2,
        h: 2,
        life: big ? 0.36 : 0.26,
        maxLife: big ? 0.36 : 0.26,
        color: Math.random() < 0.55 ? '#ffffff' : '#38bdf8',
        kind: 'splash',
      })
    }
    if (world.ripples) {
      world.ripples.push({
        x,
        y: GROUND_Y + 1,
        rx: big ? 10 : 5,
        maxRx: big ? 28 : 16,
        life: big ? 0.55 : 0.38,
        maxLife: big ? 0.55 : 0.38,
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
    let ty = y
    for (let k = 0; k < 5; k++) {
      if (world.floatTexts.some((ft) => Math.abs(ft.x - x) < 58 && Math.abs(ft.y - ty) < 15)) {
        ty -= 15
      } else {
        break
      }
    }
    world.floatTexts.push({ x, y: ty, text, color, life: 1.0 })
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
    if (!localMode) pendingExplodedBarrels.add(br.id)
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
    en.flash = 0.085
    // 受擊硬直＋擊退：重擊打得更遠、硬直更長，並中斷敵人下一發（MS 招牌「打斷」感）
    en.kbVx = (en.x >= world.player.x ? 1 : -1) * (isMelee ? 170 : dmg >= 6 ? 140 : dmg >= 4 ? 95 : 55)
    en.hitTimer = isMelee ? 0.22 : dmg >= 6 ? 0.2 : 0.14
    en.fireCd = Math.max(en.fireCd || 0, en.hitTimer + (dmg >= 6 ? 0.35 : 0.12))
    // 高傷害命中＝短停格（子彈連發不打斷節奏，重擊才有「鉸」的感覺）
    if (dmg >= 6) world.hitStop = Math.max(world.hitStop, 0.05)
    else if (dmg >= 4) world.hitStop = Math.max(world.hitStop, 0.022)
    spawnSpark(en.x, en.y - 20, isMelee ? '#ffffff' : '#fde047')
    if (en.hp <= 0) {
      en.alive = false
      world.player.score += en.score
      world.player.kills += 1
      world.player.coins = (world.player.coins || 0) + 1
      pendingKilled.add(en.id)
      addFloatText(en.x, en.y - 38, '+' + en.score, '#fde047')
      if (isMelee) world.hitStop = Math.max(world.hitStop, 0.028)
      if (en.isMidBoss) {
        addFloatText(en.x, en.y - 68, 'MID-BOSS DESTROYED!', '#facc15')
        spawnPickup(en.x, en.y, 'S')
      }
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
          enType: en.type,
          facing: -knockDir,
          life: 0.72,
          maxLife: 0.72,
        })
      }
    }
  }

  function damageTower(pl, dmg) {
    if (!pl || !pl.destructible || pl.destroyed) return
    pl.hp -= dmg
    pl.flash = 0.08
    pl.shake = 0.18
    const cx = pl.x + pl.w * 0.5
    spawnSpark(cx + (Math.random() - 0.5) * 40, pl.y + 24, '#f59e0b')
    if (pl.hp <= 0) {
      pl.destroyed = true
      pl.collapseT = 0.55
      if (!localMode) pendingDestroyedTowers.add('tw_' + pl.x)
      world.shake = Math.max(world.shake, 7)
      world.player.score += 800
      addFloatText(cx, pl.y - 16, '+800 TOWER DOWN!', '#fde047')
      spawnExplosion(cx - 24, pl.y + 24, 48, true)
      spawnExplosion(cx + 22, GROUND_Y - 34, 44, true)
      if (world.shockwaves) {
        world.shockwaves.push({ x: cx, y: GROUND_Y - 24, r: 8, maxR: 72, life: 0.34, maxLife: 0.34, color: '#fbbf24' })
      }
      spawnPickup(cx, GROUND_Y, 'H')
      for (const en of world.enemies) {
        if (en.alive && en.towerRef === pl) damageEnemy(en, 99, true)
      }
    }
  }

  function damageOilWell(ow, dmg) {
    if (!ow || ow.destroyed) return
    ow.hp -= dmg
    ow.flash = 0.1
    if (!localMode) {
      pendingOilWellDamage[ow.id] = (pendingOilWellDamage[ow.id] || 0) + dmg
    }
    spawnSpark(ow.x, ow.y - 42, '#fb923c')
    if (ow.hp <= 0) {
      ow.destroyed = true
      ow.hp = 0
      ow.collapseT = 0.22
      world.player.score += 1200
      world.shake = Math.max(world.shake, 8)
      spawnExplosion(ow.x, ow.y - 34, 64, true)
      spawnExplosion(ow.x - 16, ow.y - 68, 42, false)
      addFloatText(ow.x, ow.y - 84, 'OIL WELL DESTROYED! +1200', '#fb923c')
      spawnPickup(ow.x, ow.y - 12, 'GRENADE')
      world.goArrowTimer = Math.max(world.goArrowTimer || 0, 2.0)
      playSfx('explosion')
    }
  }

  function damageJungleEgg(eg, dmg) {
    if (!eg || !eg.alive) return
    eg.hp -= dmg
    eg.flash = 0.1
    spawnSpark(eg.x, eg.y - 10, '#fde047')
    if (eg.hp <= 0) {
      eg.alive = false
      if (!localMode && eg.id) pendingKilled.add(eg.id)
      world.player.score += 300
      spawnExplosion(eg.x, eg.y - 10, 18, false)
      addFloatText(eg.x, eg.y - 26, '+300', '#a3e635')
      if (Math.random() < 0.5) spawnPickup(eg.x, eg.y, 'SCORE')
    }
  }

  function damageJungleSnake(sn, dmg) {
    if (!sn || !sn.alive) return
    sn.hp -= dmg
    sn.flash = 0.1
    spawnSpark(sn.x, sn.y - 6, '#4ade80')
    if (sn.hp <= 0) {
      sn.alive = false
      if (!localMode && sn.id) pendingKilled.add(sn.id)
      world.player.score += 250
      world.player.kills += 1
      world.player.coins = (world.player.coins || 0) + 1
      spawnExplosion(sn.x, sn.y - 6, 16, false)
      addFloatText(sn.x, sn.y - 22, '+250', '#4ade80')
    }
  }

  function damageBoss(dmg) {
    const b = world.boss
    if (!b.active || b.dead) return
    const prevPhase = b.phase
    b.hp = Math.max(0, b.hp - dmg)
    b.flash = 0.09
    // 受擊微震（重擊更明顯）：讓每一發打在 Boss 上有實體感
    b.stagger = Math.max(b.stagger || 0, dmg >= 6 ? 1 : 0.5)
    if ((b.weakT || 0) > 0) dmg *= 2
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
      if (api.haptic) api.haptic(45, 0.6, 0.3)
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
    if ((p.armor || 0) > 0) {
      // 護甲吸收一次攻擊：短暫無敵＋碎甲特效
      p.armor -= 1
      p.armorGlow = 1
      p.invulnTimer = 1.2
      world.shake = Math.max(world.shake || 0, 6)
      playSfx('hurt')
      spawnSpark(p.x, p.y - 22, '#93c5fd')
      spawnSpark(p.x + 6, p.y - 14, '#e0f2fe')
      addFloatText(p.x, p.y - 58, p.armor > 0 ? 'ARMOR ' + p.armor : 'ARMOR BROKEN!', '#93c5fd')
      return
    }
    p.alive = false
    p.lives -= 1
    p.armor = 0
    p.stagePows = 0
    p.weapon = 'P'
    p.ammo = 999
    playSfx('hurt')
    spawnExplosion(p.x, p.y - 18, 22, false)
    if (p.lives > 0) {
      p.respawnTimer = 1.6
    } else if (localMode) {
      world.status = 'gameover'
      world.finishTime = world.time
      world.bannerText = 'MISSION FAILED'
      world.bannerSub = '點擊下方「🚀 開始任務」再戰！'
      world.bannerTimer = 99
    }
  }

  function swingKnife(onlyIfTarget = false) {
    const p = world.player
    if (!p.alive || p.inTank) return false
    const meleeRange = onlyIfTarget ? 48 : 56
    let hitEnemy = null
    for (const en of world.enemies) {
      if (!en.alive || en.type === 'heli' || en.type === 'truck') continue
      const dx = en.x - p.x
      const dy = Math.abs(en.y - p.y)
      if (Math.abs(dx) < meleeRange && dy < 38 && Math.sign(dx || p.facing) === p.facing) {
        hitEnemy = en
        break
      }
    }
    let hitSnake = null
    if (!hitEnemy) {
      for (const sn of world.jungleSnakes || []) {
        if (!sn.alive) continue
        if (Math.abs(sn.x - p.x) < meleeRange && Math.abs(sn.y - p.y) < 38) {
          hitSnake = sn
          break
        }
      }
    }
    let hitPow = null
    if (!hitEnemy && !hitSnake) {
      for (const pow of world.pows) {
        if (!pow.tied) continue
        if (Math.abs(pow.x - p.x) < meleeRange && Math.abs(pow.y - p.y) < 40) {
          hitPow = pow
          break
        }
      }
    }
    let hitCrate = null
    if (!onlyIfTarget && !hitEnemy && !hitSnake && !hitPow) {
      for (const cr of world.crates) {
        if (cr.broken) continue
        const dx = cr.x - p.x
        if (Math.abs(dx) < meleeRange && Math.abs(cr.y - p.y) < 38 && Math.sign(dx || p.facing) === p.facing) {
          hitCrate = cr
          break
        }
      }
    }
    if (onlyIfTarget && !hitEnemy && !hitSnake && !hitPow) return false
    p.knifeTimer = 0.22
    p.fireCd = 0.22
    playSfx('knife')
    if (hitEnemy) {
      damageEnemy(hitEnemy, 6, true)
    } else if (hitSnake) {
      damageJungleSnake(hitSnake, 6)
    } else if (hitPow) {
      rescuePow(hitPow)
    } else if (hitCrate) {
      hitCrate.hp -= 4
      hitCrate.flash = 0.1
      spawnSpark(hitCrate.x, hitCrate.y - 16, '#d97706')
      if (hitCrate.hp <= 0) {
        hitCrate.broken = true
        pendingBroken.add(hitCrate.id)
        spawnExplosion(hitCrate.x, hitCrate.y - 16, 20, false)
        spawnPickup(hitCrate.x, hitCrate.y, hitCrate.drop)
      }
    }
    return true
  }

  // ── 射擊、近戰小刀、手榴彈、戰車 ──
  function fireWeapon() {
    const p = world.player
    if (!p.alive) return

    // 駕駛戰車時：重型火神砲連射（支援水平／斜上／正上方瞄準）
    if (p.inTank && !world.tank.destroyed) {
      p.fireCd = 0.105
      const localAng = world.tank.gunAngle || 0
      const ang = p.facing > 0 ? localAng : Math.PI - localAng
      const vx = Math.cos(ang) * 660
      const vy = Math.sin(ang) * 660 + (Math.random() - 0.5) * 16
      const pivotX = world.tank.x + p.facing * 6
      const pivotY = world.tank.y - 46
      const mx = pivotX + Math.cos(ang) * 26
      const my = pivotY + Math.sin(ang) * 26
      world.bullets.push({
        x: mx,
        y: my,
        vx, vy,
        dmg: 2,
        type: 'H',
        life: 0.9,
        fromMe: true,
        tank: true,
      })
      queueShot('bullet', 'H', mx, my, vx, vy)
      world.tank.recoil = Math.max(world.tank.recoil, 0.35)
      spawnMuzzleFlash(mx, my, ang, 18, '#fde047')
      world.shells.push({ x: world.tank.x, y: world.tank.y - 38, vx: -p.facing * (50 + Math.random() * 45), vy: -110 - Math.random() * 45, life: 0.65 })
      playSfx('hmg')
      return
    }

    // 近身自動切換小刀（合金彈頭靈魂！）
    if (swingKnife(true)) return

    const wDef = WEAPONS[p.weapon] || WEAPONS.P
    p.fireCd = wDef.fireRate

    // 射擊方向（經典合金彈頭：站立按↑垂直 90° 向上，跑動／跳躍移動中按↑斜上 45° 射擊，空中按↓垂直向下）
    let dx = p.facing
    let dy = 0
    const diagUp = p.aimY === -1 && (keys.left || keys.right)
    if (diagUp) {
      dx = p.facing * 0.7071
      dy = -0.7071
    } else if (p.aimY === -1) {
      dx = 0
      dy = -1
    } else if (p.aimY === 1 && !p.onGround) {
      dx = 0
      dy = 1
    }
    const len = Math.hypot(dx, dy) || 1
    dx /= len
    dy /= len

    const muzzleX = diagUp ? p.x + p.facing * 18 : p.aimY === -1 ? p.x + p.facing * 4 : p.x + dx * 20
    const muzzleY = diagUp ? p.y - 44 : p.aimY === -1 ? p.y - 54 : p.y - (p.crouch ? 16 : 26) + dy * 12
    const aimAngle = Math.atan2(dy, dx)

    if (p.weapon === 'S') {
      // 散彈槍三向扇形毀滅爆風
      for (const sOff of [-0.14, 0, 0.14]) {
        const a = aimAngle + sOff
        world.bullets.push({
          x: muzzleX, y: muzzleY,
          vx: Math.cos(a) * wDef.speed, vy: Math.sin(a) * wDef.speed,
          dmg: wDef.dmg, type: 'S', life: 0.22, fromMe: true, radius: 24,
          hitSet: new Set(),
        })
      }
      queueShot('bullet', 'S', muzzleX, muzzleY, Math.cos(aimAngle) * wDef.speed, Math.sin(aimAngle) * wDef.speed)
      p.recoil = 1.0
      world.shake = Math.max(world.shake, 4.5)
      spawnMuzzleFlash(muzzleX, muzzleY, aimAngle, 26, '#fb923c')
      playSfx('shotgun')
    } else if (p.weapon === 'H') {
      if (p.aimY !== p.lastAimY) p.hmgSweep = 0.18
      p.lastAimY = p.aimY
      const sweepOff = p.hmgSweep > 0 ? (p.aimY === -1 ? 1 : -1) * (p.hmgSweep / 0.18) * 0.45 * p.facing : 0
      const spread = (Math.random() - 0.5) * 0.14
      const a = aimAngle + sweepOff + spread
      const bvx = Math.cos(a) * wDef.speed
      const bvy = Math.sin(a) * wDef.speed
      world.bullets.push({
        x: muzzleX, y: muzzleY,
        vx: bvx, vy: bvy,
        dmg: wDef.dmg, type: 'H', life: 0.9, fromMe: true,
      })
      queueShot('bullet', 'H', muzzleX, muzzleY, bvx, bvy)
      p.recoil = 0.55
      spawnMuzzleFlash(muzzleX, muzzleY, a, 19, '#fde047')
      world.shells.push({ x: p.x, y: p.y - 24, vx: -p.facing * (45 + Math.random() * 45), vy: -95 - Math.random() * 50, life: 0.65 })
      playSfx('hmg')
    } else if (p.weapon === 'R') {
      const bvx = dx * wDef.speed
      const bvy = dy * wDef.speed
      world.bullets.push({
        x: muzzleX, y: muzzleY,
        vx: bvx, vy: bvy,
        dmg: wDef.dmg, type: 'R', life: 1.2, fromMe: true,
      })
      queueShot('bullet', 'R', muzzleX, muzzleY, bvx, bvy)
      p.recoil = 1.0
      world.shake = Math.max(world.shake, 3.5)
      spawnMuzzleFlash(muzzleX, muzzleY, aimAngle, 22, '#38bdf8')
      playSfx('rocket')
    } else if (p.weapon === 'F') {
      const bvx = dx * wDef.speed
      const bvy = dy * wDef.speed + (Math.random() - 0.5) * 40
      world.bullets.push({
        x: muzzleX, y: muzzleY,
        vx: bvx, vy: bvy,
        dmg: wDef.dmg, type: 'F', life: 0.42, fromMe: true, radius: 15,
        hitSet: new Set(),
      })
      queueShot('bullet', 'F', muzzleX, muzzleY, bvx, bvy)
      p.recoil = 0.35
      spawnMuzzleFlash(muzzleX, muzzleY, aimAngle, 16, '#facc15')
      playSfx('flame')
    } else {
      const bvx = dx * wDef.speed
      const bvy = dy * wDef.speed
      world.bullets.push({
        x: muzzleX, y: muzzleY,
        vx: bvx, vy: bvy,
        dmg: wDef.dmg, type: 'P', life: 0.95, fromMe: true,
      })
      queueShot('bullet', 'P', muzzleX, muzzleY, bvx, bvy)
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
      // 戰車主砲！（向上瞄準時高拋射擊，可轟炸直升機）
      if (p.grenades <= 0) return
      p.grenades -= 1
      const aimUp = p.aimY === -1
      const cx = world.tank.x + world.tank.facing * (aimUp ? 20 : 38)
      const cy = world.tank.y - (aimUp ? 48 : 34)
      const flashAng = aimUp ? (world.tank.facing > 0 ? -Math.PI / 4 : -Math.PI * 0.75) : (world.tank.facing > 0 ? 0 : Math.PI)
      const svx = world.tank.facing * (aimUp ? 260 : 430)
      const svy = aimUp ? -330 : -130
      world.grenades.push({
        x: cx,
        y: cy,
        vx: svx,
        vy: svy,
        bounces: 0,
        isShell: true,
        fromMe: true,
        life: 1.6,
      })
      queueShot('shell', 'P', cx, cy, svx, svy)
      world.tank.recoil = 1.0
      world.tank.scaleX = 0.88
      world.tank.scaleY = 1.12
      spawnMuzzleFlash(cx, cy, flashAng, 28, '#fb923c')
      world.shake = Math.max(world.shake, 7)
      playSfx('shotgun')
      return
    }
    if (p.grenades <= 0) return
    p.grenades -= 1
    p.grenadeTimer = 0.26
    const gx = p.x + p.facing * 12
    const gy = p.y - 30
    const gvx = p.facing * 230 + p.vx * 0.35
    const gvy = -260
    world.grenades.push({
      x: gx,
      y: gy,
      vx: gvx,
      vy: gvy,
      bounces: 1,
      isShell: false,
      fromMe: true,
      life: 1.4,
    })
    queueShot('grenade', 'P', gx, gy, gvx, gvy)
    playSfx('throw')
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
      addFloatText(tk.x, tk.y - 56, 'IRON TANK READY!', '#38bdf8')
      playSfx('pickup')
    }
  }

  // POW 解救：感謝台詞池＋分數/硬幣等級＋隨機獎勵（每位俘虜給不同東西，不再固定護甲）
  const POW_THANKS = [
    ['THANK YOU!', '#4ade80'],
    ['THANKS, FRIEND!', '#4ade80'],
    ['謝謝你，朋友!', '#38bdf8'],
    ['自由啦!!', '#38bdf8'],
    ['下次換我救你!', '#fbbf24'],
    ['敬你，戰友!', '#f472b6']
  ]
  const rollPowReward = () => {
    const r = Math.random()
    if (r < 0.1) return { score: 2000, coin: 15, lucky: true }
    if (r < 0.4) return { score: 1500, coin: 10, lucky: false }
    return { score: 1000, coin: 5, lucky: false }
  }
  // POW 隨機獎勵池（加權）：每位俘虜給不同禮物；牢籠俘虜／LUCKY POW 效果加倍
  const POW_BONUS = [
    {
      w: 24,
      color: '#93c5fd',
      give: (p, m) => {
        if ((p.armor || 0) < ARMOR_MAX) {
          p.armor += m
          p.armorGlow = 1
          return 'ARMOR+' + m
        }
        return 'ARMOR MAX'
      }
    },
    {
      w: 18,
      color: '#38bdf8',
      give: (p, m) => {
        p.grenades = Math.min(10, (p.grenades || 0) + 2 * m)
        return '+' + 2 * m + ' BOMBS'
      }
    },
    {
      w: 16,
      color: '#facc15',
      give: (p, m) => {
        if (p.weapon !== 'P' && WEAPONS[p.weapon]) {
          p.ammo = Math.min(999, p.ammo + WEAPONS[p.weapon].ammoAdd * m)
          return 'AMMO REFILL'
        }
        p.grenades = Math.min(10, (p.grenades || 0) + 2 * m)
        return '+' + 2 * m + ' BOMBS'
      }
    },
    {
      w: 16,
      color: '#fb923c',
      give: (p, m) => {
        p.invulnTimer = Math.max(p.invulnTimer || 0, 1.2)
        p.score += 800 * m
        return 'RATION +' + 800 * m
      }
    },
    {
      w: 26,
      color: '#fde047',
      give: (p, m) => {
        p.score += 600 * m
        return 'BONUS +' + 600 * m
      }
    }
  ]
  const rollPowBonus = () => {
    let r = Math.random() * POW_BONUS.reduce((s, b) => s + b.w, 0)
    for (const b of POW_BONUS) {
      r -= b.w
      if (r <= 0) return b
    }
    return POW_BONUS[0]
  }

  function rescuePow(pow) {
    if (!pow.tied) return
    if (pow.caged && pow.cageHp > 0) {
      damageCage(pow, 2)
      return
    }
    const fromCage = Boolean(pow.cageBroken)
    pow.tied = false
    pow.rescued = true
    pow.saluteTimer = 1.05 + Math.random() * 0.45
    pow.dropPending = true
    const p = world.player
    p.pows += 1
    p.stagePows = (p.stagePows || 0) + 1
    const tier = rollPowReward()
    const score = fromCage ? tier.score * 2 : tier.score
    const coin = fromCage ? tier.coin * 2 : tier.coin
    p.score += score
    p.coins = (p.coins || 0) + coin
    // 隨機獎勵：每位俘虜給不同禮物（牢籠俘虜／LUCKY POW 效果加倍）
    const bonus = rollPowBonus()
    const mult = (fromCage ? 2 : 1) + (tier.lucky ? 1 : 0)
    const bonusTxt = bonus.give(p, mult)
    pendingRescued.add(pow.id)
    // 俘虜演出（敬禮→掏寶→狂奔）期間護盾淡出，不擋視覺焦點
    world.shieldRestUntil = world.time + 2.6
    const thanks = POW_THANKS[Math.floor(Math.random() * POW_THANKS.length)]
    addFloatText(pow.x, pow.y - 46, thanks[0] + ' +' + score + ' COIN+' + coin, thanks[1])
    addFloatText(pow.x, pow.y - 58, bonusTxt, bonus.color)
    if (tier.lucky) addFloatText(pow.x, pow.y - 70, '★ LUCKY POW!', '#fbbf24')
    playSfx('pow')
  }

  // 牢籠：子彈／小刀／爆炸打破後自動解救
  function damageCage(pow, dmg) {
    if (!pow.caged || pow.cageHp <= 0 || !pow.tied) return
    pow.cageHp -= dmg
    pow.cageFlash = 0.1
    pow.cageShake = 0.18
    spawnSpark(pow.x + (Math.random() - 0.5) * 16, pow.y - 22, '#d6b26e')
    if (pow.cageHp <= 0) breakCage(pow)
  }

  function breakCage(pow) {
    pow.cageHp = 0
    pow.cageBroken = true
    world.player.coins = (world.player.coins || 0) + 10
    addFloatText(pow.x, pow.y - 68, 'CAGE BROKEN! COIN+10', '#fde047')
    for (let k = 0; k < 10; k++) {
      world.particles.push({
        x: pow.x + (Math.random() - 0.5) * 26,
        y: pow.y - 10 - Math.random() * 30,
        vx: (Math.random() - 0.5) * 220,
        vy: -80 - Math.random() * 160,
        r: 2 + Math.random() * 2,
        life: 0.6,
        maxLife: 0.6,
        color: k % 2 === 0 ? '#a16207' : '#d6b26e',
      })
    }
    playSfx('knife')
    rescuePow(pow)
  }

  // ── 補給站購買（本機金幣，每項每人限購一次）──
  function supplyItemState(idx) {
    const p = world.player
    const sup = world.supply
    const item = SUPPLY_ITEMS[idx]
    if (!item || !sup) return { can: false, reason: '' }
    if (sup.bought[item.id]) return { can: false, reason: '已購買' }
    if (item.id === 'armor' && (p.armor || 0) >= ARMOR_MAX) return { can: false, reason: '護甲已滿' }
    if (item.id === 'bombs' && p.grenades >= 10) return { can: false, reason: '手榴彈已滿' }
    if (item.id === 'hmg' && p.weapon === 'H' && p.ammo >= WEAPONS.H.ammoAdd) return { can: false, reason: 'H 已補滿' }
    if ((p.coins || 0) < item.cost) return { can: false, reason: '金幣不足' }
    return { can: true, reason: '可購買' }
  }
  function buySupply(idx) {
    if (!world || !world.supply || !world.supply.near || world.status !== 'playing') return false
    const p = world.player
    if (!p.alive) return false
    const item = SUPPLY_ITEMS[idx]
    const st = supplyItemState(idx)
    if (!item || !st.can) return false
    p.coins -= item.cost
    if (item.id === 'armor') {
      p.armor = Math.min(ARMOR_MAX, (p.armor || 0) + 1)
      p.armorGlow = 1
      addFloatText(p.x, p.y - 50, '護甲 +1 (-' + item.cost + ')', '#93c5fd')
    } else if (item.id === 'bombs') {
      p.grenades = Math.min(10, p.grenades + 5)
      addFloatText(p.x, p.y - 50, '手榴彈 +5 (-' + item.cost + ')', '#38bdf8')
    } else if (item.id === 'hmg') {
      p.weapon = 'H'
      p.ammo = WEAPONS.H.ammoAdd
      addFloatText(p.x, p.y - 50, 'H 補滿 (-' + item.cost + ')', '#fb923c')
    }
    world.supply.bought[item.id] = true
    playSfx('pickup')
    return true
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
    if (p.grenadeTimer > 0) p.grenadeTimer = Math.max(0, p.grenadeTimer - dt)
    if (p.recoil > 0) p.recoil = Math.max(0, p.recoil - dt * 6.5)
    if (p.hmgSweep > 0) p.hmgSweep = Math.max(0, p.hmgSweep - dt)
    if (p.landSquash > 0) p.landSquash = Math.max(0, p.landSquash - dt * 5.5)

    // 玩家輸入與物理
    if (p.alive && world.status === 'playing') {
      p.prevOnGround = p.onGround
      const move = (keys.right ? 1 : 0) - (keys.left ? 1 : 0)
      if (move !== 0) p.facing = move > 0 ? 1 : -1
      p.aimY = keys.up ? -1 : keys.down ? 1 : 0
      p.crouch = keys.down && p.onGround && !p.inTank

      const speed = p.inTank ? 155 : (p.crouch ? 0 : 175)
      // 移動慣性：加速比煞車略快，約 100ms 到頂速——保留 MS 的輕快但有重量
      const targetVx = move * speed
      const vxK = targetVx === 0 ? 11 : 15
      p.vx += (targetVx - p.vx) * Math.min(1, dt * vxK)
      if (targetVx === 0 && Math.abs(p.vx) < 2) p.vx = 0

      // 土狼時間 0.09s＋跳躍緩衝 0.12s：邊緣跳、落地前預跳都能接住
      if (p.onGround) p.coyote = 0.09
      else if (p.coyote > 0) p.coyote = Math.max(0, p.coyote - dt)
      if (keys.jump && !prevKeys.jump) p.jumpBuf = 0.12
      else if (p.jumpBuf > 0) p.jumpBuf = Math.max(0, p.jumpBuf - dt)

      if (p.jumpBuf > 0 && p.coyote > 0) {
        p.jumpBuf = 0
        p.coyote = 0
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
      if (keys.knife && !prevKeys.knife && p.fireCd <= 0 && !p.inTank) swingKnife(false)
      if (keys.fire && p.fireCd <= 0) fireWeapon()

      p.vy += 960 * dt
      // 跳躍手感：上升中放鍵即截斷（輕跳）；按住跳僅在頂點附近略緩，避免等速飄降的懸浮感
      if (p.vy < -150 && !keys.jump) p.vy = -150
      if (p.vy > 300 && keys.jump && !p.inTank) p.vy = 300
      const prevY = p.y
      const inWaterDrag = world.stage.id === 'jungle' && p.y >= GROUND_Y - 2 && world.waterZones && world.waterZones.some((wz) => p.x >= wz.x && p.x <= wz.x + wz.w)
      p.x += p.vx * (inWaterDrag ? 0.78 : 1) * dt
      p.y += p.vy * dt

      // 落地與平台判定（戰車亦能躍上高台與木橋）
      p.onGround = false
      if (p.vy >= 0 && !keys.down) {
        for (const pl of world.platforms) {
          if (!pl.destroyed && p.x >= pl.x - 2 && p.x <= pl.x + pl.w + 2 && prevY <= pl.y + 4 && p.y >= pl.y) {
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

      // 落地壓縮彈性（Squash & Stretch）＋淺水區水花
      const inWater = world.waterZones && world.waterZones.some((wz) => p.x >= wz.x && p.x <= wz.x + wz.w)
      if (p.onGround && !p.prevOnGround) {
        p.landSquash = 1.0
        if (inWater && p.y >= GROUND_Y - 2) {
          spawnWaterSplash(p.x, true, p.facing)
        }
        if (p.inTank && !tk.destroyed) {
          tk.scaleX = 1.18
          tk.scaleY = 0.82
          world.shake = Math.max(world.shake, 3)
          spawnSpark(tk.x - 16, tk.y - 2, '#cbd5e1')
          spawnSpark(tk.x + 16, tk.y - 2, '#cbd5e1')
        }
      } else if (p.onGround && inWater && p.y >= GROUND_Y - 2 && Math.abs(p.vx) > 20) {
        const stepIdx = Math.floor((p.anim || 0) * 0.85) % 4
        if (p.inTank) {
          if (Math.floor(world.time * 10) !== p.lastTankSplashTick) {
            p.lastTankSplashTick = Math.floor(world.time * 10)
            spawnWaterSplash(p.x - p.facing * 20, false, p.facing)
          }
        } else if ((stepIdx === 1 || stepIdx === 3) && p.lastSplashStep !== stepIdx) {
          p.lastSplashStep = stepIdx
          spawnWaterSplash(p.x - p.facing * 4, false, p.facing)
        }
      }

      // 邊界限制（受鎖鏡頭伏擊戰、視窗右緣、M3 未破壞噴油井與 Boss 戰邊界約束）
      const activeAmbush = world.ambushes && world.ambushes.find((a) => a.active)
      const blockingWell = world.oilWells && world.oilWells.find((ow) => !ow.destroyed)
      const minX = world.cameraX + 20
      let maxX = activeAmbush ? activeAmbush.lockCamX + W - 24 : world.boss.active ? world.stage.bossX + 340 : world.stage.length
      maxX = Math.min(maxX, world.cameraX + W - 28)
      if (blockingWell) maxX = Math.min(maxX, blockingWell.x - 36)
      if (minX > maxX) p.x = maxX
      else p.x = Math.max(minX, Math.min(maxX, p.x))
      if (Math.abs(p.vx) > 5) p.anim += dt * 11

      // 若在戰車內，同步戰車位置、旋轉副砲管並碾壓敵兵
      if (p.inTank && !tk.destroyed) {
        tk.x = p.x
        tk.y = p.y
        tk.vx = p.vx
        tk.facing = p.facing
        tk.wheelRot += p.vx * dt * 0.08
        const targetGun = p.aimY === -1 ? ((keys.left || keys.right) ? -Math.PI / 4 : -Math.PI / 2) : 0
        tk.gunAngle = (tk.gunAngle || 0) + (targetGun - (tk.gunAngle || 0)) * Math.min(1, dt * 11)
        for (const en of world.enemies) {
          if (en.alive && (en.type === 'soldier' || en.type === 'grenadier' || en.type === 'shield')) {
            if (Math.abs(en.x - tk.x) < 34 && Math.abs(en.y - tk.y) < 32) {
              damageEnemy(en, 99, true)
            }
          }
        }
        for (const sn of world.jungleSnakes || []) {
          if (sn.alive && sn.onGround && Math.abs(sn.x - tk.x) < 34 && Math.abs(sn.y - tk.y) < 28) {
            damageJungleSnake(sn, 99)
          }
        }
      } else {
        tk.vx = 0
      }
    }

    // 補給站：走近時跳 3 個選項
    if (world.supply) {
      const sup = world.supply
      sup.near = p.alive && world.status === 'playing' && Math.abs(p.x - sup.x) < 56 && p.y >= GROUND_Y - 34
    }

    // 遠端駕駛戰車時平滑插值與履帶輪轉動
    if (!p.inTank && !tk.destroyed && tk.driverUid && tk.tx !== undefined) {
      const prevTx = tk.x
      tk.x += (tk.tx - tk.x) * Math.min(1, dt * 10)
      tk.y += ((tk.ty !== undefined ? tk.ty : tk.y) - tk.y) * Math.min(1, dt * 10)
      tk.wheelRot += (tk.x - prevTx) * 0.08
    }

    // 戰車發動中排氣管煙塵
    if (tk.driverUid && !tk.destroyed && Math.random() < (Math.abs(tk.vx || 0) > 5 ? 0.35 : 0.14)) {
      world.particles.push({
        x: tk.x - tk.facing * 32,
        y: tk.y - 46,
        vx: -tk.facing * (18 + Math.random() * 22),
        vy: -32 - Math.random() * 24,
        r: 2.5 + Math.random() * 2.5,
        life: 0.42,
        maxLife: 0.42,
        color: '#94a3b8',
        smoke: true,
        kind: 'smoke',
      })
    }

    // 戰車彈性回彈與後座力衰減
    tk.scaleX += (1 - tk.scaleX) * Math.min(1, dt * 12)
    tk.scaleY += (1 - tk.scaleY) * Math.min(1, dt * 12)
    if (tk.recoil > 0) tk.recoil = Math.max(0, tk.recoil - dt * 5.5)

    prevKeys.jump = keys.jump
    prevKeys.grenade = keys.grenade
    prevKeys.tank = keys.tank
    prevKeys.knife = keys.knife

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
      for (const ow of world.oilWells || []) {
        if (!ow.destroyed && Math.abs(ow.x - tk.x) < 44) tk.sdTimer = 0
      }
      if (tk.sdTimer <= 0) {
        tk.destroyed = true
        tk.hp = 0
        spawnExplosion(tk.x, tk.y - 24, 90, true)
        for (const en of world.enemies) {
          if (en.alive && Math.hypot(en.x - tk.x, en.y - tk.y) < 120) damageEnemy(en, 40)
        }
        for (const ow of world.oilWells || []) {
          if (!ow.destroyed && Math.abs(ow.x - tk.x) < 120) damageOilWell(ow, 40)
        }
        if (world.boss.active && !world.boss.dead && Math.abs(world.boss.x - tk.x) < 160) {
          damageBoss(40)
        }
      }
    }
    if (tk.flash > 0) tk.flash = Math.max(0, tk.flash - dt)

    // 鎖鏡頭伏擊戰（Ambush Gate）狀態機
    let maxCamX = world.stage.bossX - 240
    const blockingWellCam = world.oilWells && world.oilWells.find((ow) => !ow.destroyed)
    if (blockingWellCam) maxCamX = Math.min(maxCamX, blockingWellCam.x - W + 115)
    const ambushAuthority = localMode || !roomState || !roomState.hostUid || roomState.hostUid === p.uid
    if (world.ambushes) {
      const leadAmbX = Math.max(p.x, world.cameraX + W * 0.45)
      for (const amb of world.ambushes) {
        // 伏擊觸發／換波／清場只由房主（或單機）判定，隊友端依伺服器 ambushWaves／clearedAmbushIds 跟進
        if (ambushAuthority && !amb.triggered && leadAmbX >= amb.triggerX) triggerAmbush(amb)
        if (amb.active) {
          maxCamX = Math.min(maxCamX, amb.lockCamX)
          const stillAlive = world.enemies.some((e) => e.alive && (e.ambushId === amb.id || (e.x >= amb.lockCamX + 8 && e.x <= amb.lockCamX + W - 8)))
          if (!ambushAuthority) {
            // 隊友端：不自行換波／清場
          } else if (!stillAlive && amb.waves && amb.waveIdx < amb.waves.length - 1) {
            advanceAmbushWave(amb)
          } else if (!stillAlive) {
            amb.active = false
            amb.cleared = true
            if (!localMode) pendingClearedAmbushes.add(amb.id)
            world.player.score += 1500
            addFloatText(p.x, p.y - 54, 'AREA CLEAR! +1500', '#4ade80')
            world.goArrowTimer = 2.0
            playSfx('pickup')
          }
        }
      }
    }

    // 橫向捲軸鏡頭（只往前推，受伏擊戰區、油井、隊友防拉扯與 Boss 區鎖定）
    if (!localMode) {
      const nowMs = Date.now()
      let minAliveTeamX = Infinity
      for (const r of Object.values(world.remotes)) {
        if (r.alive && nowMs - (r.lastSeenMs || 0) < 10000) {
          const rx = (r.vx || 0) > 20 ? Math.max(r.x, r.tx || r.x) : r.x
          minAliveTeamX = Math.min(minAliveTeamX, rx)
        }
      }
      if (Number.isFinite(minAliveTeamX)) {
        maxCamX = Math.min(maxCamX, Math.max(world.cameraX, minAliveTeamX - 14))
      }
    }
    const targetCam = Math.min(maxCamX, Math.max(world.cameraX, p.x - W * 0.36, world.serverCamX || 0))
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
      const canHit = (b, key) => {
        if (!b.hitSet) return true
        if (b.hitSet.has(key)) return false
        b.hitSet.add(key)
        return true
      }

      // 打破木箱
      for (const cr of world.crates) {
        if (!cr.broken && Math.abs(b.x - cr.x) < 20 + hitR * 0.4 && Math.abs(b.y - (cr.y - 16)) < 22) {
          if (b.fromMe && canHit(b, cr.id)) {
            cr.hp -= b.dmg
            cr.flash = 0.1
            spawnSpark(b.x, b.y, '#d97706')
            if (cr.hp <= 0) {
              cr.broken = true
              pendingBroken.add(cr.id)
              spawnExplosion(cr.x, cr.y - 16, 20, false)
              spawnPickup(cr.x, cr.y, cr.drop)
            }
          } else if (!b.fromMe) {
            spawnSpark(b.x, b.y, '#d97706')
          }
          if (b.type !== 'S' && b.type !== 'F') hit = true
        }
      }
      // 射擊 DANGER 爆裂油桶
      if (!hit) {
        for (const br of world.barrels) {
          if (!br.exploded && Math.abs(b.x - br.x) < 16 + hitR * 0.4 && Math.abs(b.y - (br.y - 17)) < 22) {
            if (b.fromMe && canHit(b, br.id)) {
              br.hp -= b.dmg
              br.flash = 0.1
              spawnSpark(b.x, b.y, '#fb923c')
              if (br.hp <= 0) detonateBarrel(br)
            } else if (!b.fromMe) {
              spawnSpark(b.x, b.y, '#fb923c')
            }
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
          // 戰車火神砲砲口較高：對地面目標往上放寬判定，水平掃射才打得到步兵
          const tankReach = b.tank && en.type !== 'heli' ? 26 : 0
          if (Math.abs(b.x - en.x) < ew + hitR * 0.5 && b.y >= en.y - eh - tankReach - hitR * 0.4 && b.y <= en.y + 8) {
            if (en.type === 'shield' && (b.type === 'P' || b.type === 'H') && Math.sign(b.vx) !== en.facing) {
              spawnSpark(b.x, b.y, '#38bdf8')
              hit = true
              break
            }
            if (b.fromMe && canHit(b, en.id)) {
              damageEnemy(en, b.dmg)
              if (b.type === 'R') {
                spawnExplosion(b.x, b.y, 44, false)
                for (const e2 of world.enemies) {
                  if (e2.alive && e2 !== en && Math.hypot(e2.x - b.x, e2.y - 18 - b.y) < 62) damageEnemy(e2, 3)
                }
              }
            } else if (!b.fromMe && canHit(b, en.id)) {
              spawnSpark(b.x, b.y, '#fde047')
              if (b.type === 'R') spawnExplosion(b.x, b.y, 44, false)
            }
            if (b.type !== 'S' && b.type !== 'F') { hit = true; break }
          }
        }
      }
      // 命中可破壞瞭望高塔
      if (!hit) {
        for (const pl of world.platforms) {
          if (pl.destructible && !pl.destroyed && b.x >= pl.x && b.x <= pl.x + pl.w && b.y >= pl.y && b.y <= GROUND_Y) {
            if (b.fromMe && canHit(b, 'tw_' + pl.x)) damageTower(pl, b.dmg)
            else if (!b.fromMe) spawnSpark(b.x, b.y, '#f59e0b')
            if (b.type !== 'S' && b.type !== 'F') { hit = true; break }
          }
        }
      }
      // 命中 M3 沙漠噴油井
      if (!hit && world.oilWells) {
        for (const ow of world.oilWells) {
          if (!ow.destroyed && Math.abs(b.x - ow.x) < 26 + hitR * 0.4 && b.y >= ow.y - 84 && b.y <= ow.y) {
            if (b.fromMe && canHit(b, ow.id)) damageOilWell(ow, b.dmg)
            else if (!b.fromMe) spawnSpark(b.x, b.y, '#fb923c')
            if (b.type !== 'S' && b.type !== 'F') { hit = true; break }
          }
        }
      }
      // 命中牢籠
      if (!hit) {
        for (const pow of world.pows) {
          if (pow.caged && pow.tied && pow.cageHp > 0 && Math.abs(b.x - pow.x) < 18 + hitR * 0.4 && b.y >= pow.y - 44 && b.y <= pow.y + 2) {
            if (b.fromMe && canHit(b, 'cage_' + pow.id)) damageCage(pow, b.dmg)
            else if (!b.fromMe) spawnSpark(b.x, b.y, '#d6b26e')
            if (b.type !== 'S' && b.type !== 'F') { hit = true; break }
          }
        }
      }
      // 命中 M1 叢林天降蛋與蛇
      if (!hit && world.jungleEggs) {
        for (const eg of world.jungleEggs) {
          if (eg.alive && Math.abs(b.x - eg.x) < 14 + hitR * 0.4 && Math.abs(b.y - (eg.y - 10)) < 16) {
            if (b.fromMe && canHit(b, eg.id)) damageJungleEgg(eg, b.dmg)
            else if (!b.fromMe) spawnSpark(b.x, b.y, '#fde047')
            if (b.type !== 'S' && b.type !== 'F') { hit = true; break }
          }
        }
      }
      if (!hit && world.jungleSnakes) {
        for (const sn of world.jungleSnakes) {
          if (sn.alive && Math.abs(b.x - sn.x) < 16 + hitR * 0.4 && Math.abs(b.y - (sn.y - 8)) < 16) {
            if (b.fromMe && canHit(b, sn.id)) damageJungleSnake(sn, b.dmg)
            else if (!b.fromMe) spawnSpark(b.x, b.y, '#a3e635')
            if (b.type !== 'S' && b.type !== 'F') { hit = true; break }
          }
        }
      }
      // 命中隱藏射擊互動點
      if (!hit && world.secrets) {
        for (const sc of world.secrets) {
          if (!sc.found && Math.abs(b.x - sc.x) < 18 && Math.abs(b.y - sc.y) < 22) {
            if (b.fromMe && canHit(b, sc.id)) {
              sc.hp -= 1
              sc.flash = 0.1
              spawnSpark(b.x, b.y, '#fde047')
              if (sc.hp <= 0) {
                sc.found = true
                if (!localMode) pendingFoundSecrets.add(sc.id)
                world.player.score += 3000
                addFloatText(sc.x, sc.y - 16, 'SECRET +3000!', '#fde047')
                spawnPickup(sc.x, sc.y, 'SCORE')
                spawnPickup(sc.x + 18, sc.y, sc.dropWeapon || 'H')
              }
            } else if (!b.fromMe) {
              spawnSpark(b.x, b.y, '#fde047')
            }
            if (b.type !== 'S' && b.type !== 'F') { hit = true; break }
          }
        }
      }
      // 命中 M3 沙漠地雷
      if (!hit && world.mines) {
        for (const mn of world.mines) {
          if (mn.armed && Math.abs(b.x - mn.x) < 16 && b.y >= mn.y - 16) {
            if (b.fromMe) {
              mn.armed = false
              if (!localMode && mn.id) pendingDetonatedMines.add(mn.id)
              spawnExplosion(mn.x, mn.y - 8, 56, true)
              for (const en of world.enemies) {
                if (en.alive && Math.hypot(en.x - mn.x, en.y - mn.y) < 76) damageEnemy(en, 14)
              }
            } else {
              spawnSpark(b.x, b.y, '#fb923c')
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
          if (b.fromMe && canHit(b, 'boss')) {
            damageBoss(b.dmg)
            spawnSpark(b.x, b.y, '#fb923c')
            if (b.type === 'R') spawnExplosion(b.x, b.y, 42, false)
          } else if (!b.fromMe && canHit(b, 'boss')) {
            spawnSpark(b.x, b.y, '#fb923c')
            if (b.type === 'R') spawnExplosion(b.x, b.y, 42, false)
          }
          if (b.type !== 'S' && b.type !== 'F') hit = true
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
      for (const pl of world.platforms) {
        if (pl.destructible && !pl.destroyed && g.x >= pl.x && g.x <= pl.x + pl.w && g.y >= pl.y && g.y <= GROUND_Y) {
          explode = true
          break
        }
      }
      for (const ow of world.oilWells || []) {
        if (!ow.destroyed && Math.abs(g.x - ow.x) < 28 && g.y >= ow.y - 86) {
          explode = true
          break
        }
      }

      if (explode) {
        const rad = g.isShell ? 84 : 68
        const dmg = g.isShell ? 13 : 9
        spawnExplosion(g.x, g.y - 6, rad, g.isShell)
        if (g.fromMe !== false) {
          for (const pl of world.platforms) {
            if (pl.destructible && !pl.destroyed && g.x >= pl.x - rad * 0.5 && g.x <= pl.x + pl.w + rad * 0.5 && g.y >= pl.y - 24) {
              damageTower(pl, dmg)
            }
          }
          for (const ow of world.oilWells || []) {
            if (!ow.destroyed && Math.abs(g.x - ow.x) < rad + 20 && g.y >= ow.y - 100) {
              damageOilWell(ow, dmg)
            }
          }
          for (const pow of world.pows) {
            if (pow.caged && pow.tied && pow.cageHp > 0 && Math.hypot(pow.x - g.x, pow.y - 20 - g.y) < rad + 10) damageCage(pow, dmg)
          }
          for (const eg of world.jungleEggs || []) {
            if (eg.alive && Math.hypot(eg.x - g.x, eg.y - 10 - g.y) < rad) damageJungleEgg(eg, dmg)
          }
          for (const sn of world.jungleSnakes || []) {
            if (sn.alive && Math.hypot(sn.x - g.x, sn.y - 8 - g.y) < rad) damageJungleSnake(sn, dmg)
          }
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
        }
        world.grenades.splice(i, 1)
      }
    }

    // 敵人 AI 與射擊（友善街機彈速＋開火前閃光預警；非房主優先跟隨房主敵兵座標）
    const diff = world.stage.diff || 1.0
    const introGrace = world.bannerTimer > 0.6
    // 全域開火節流：同屏敵彈上限＋兩發之間最短間隔＋只有畫面內、距離夠近的敵人能開火
    const shotCap = 3 + Object.keys(world.remotes || {}).length
    let liveShots = world.eBullets.length
    world.enemyShotGate = Math.max(0, (world.enemyShotGate || 0) - dt)
    const enemyMayFire = (en) => {
      const onScreen = en.x > world.cameraX + 8 && en.x < world.cameraX + W - 8
      if (world.enemyShotGate > 0 || liveShots >= shotCap || !onScreen || Math.abs(en.x - p.x) > W * 0.6) return false
      world.enemyShotGate = (0.65 + Math.random() * 0.35) / Math.sqrt(diff)
      liveShots++
      return true
    }
    const enemyNowMs = Date.now()
    // 卡車放兵只由房主（或單機）生成，隊友端由房主快照補上
    const ambushAuthorityEn = localMode || !roomState || !roomState.hostUid || roomState.hostUid === p.uid
    for (const en of world.enemies) {
      if (!en.alive) continue
      if (en.flash > 0) en.flash = Math.max(0, en.flash - dt)
      if ((en.hitTimer || 0) > 0) en.hitTimer = Math.max(0, en.hitTimer - dt)
      if ((en.fireAnimTimer || 0) > 0) en.fireAnimTimer = Math.max(0, en.fireAnimTimer - dt)
      if ((en.recoil || 0) > 0) en.recoil = Math.max(0, en.recoil - dt * 5.5)
      en.moving = false
      const dist = en.x - p.x
      if (!en.ambushId && (en.x > world.cameraX + W + 40 || en.x < world.cameraX - 120)) continue
      const hostSynced = Boolean(en.syncedAt && enemyNowMs - en.syncedAt < 650)
      if (hostSynced) {
        const dxSync = (en.tx !== undefined ? en.tx : en.x) - en.x
        en.x += dxSync * Math.min(1, dt * 12)
        if (en.ty !== undefined) en.y += (en.ty - en.y) * Math.min(1, dt * 12)
        if (Math.abs(dxSync) > 1.2) en.moving = true
      } else if ((en.kbVx || 0) !== 0) {
        // 受擊擊退（房主／單機端；隊友端由房主座標同步補上）
        en.x += en.kbVx * dt
        en.kbVx *= Math.max(0, 1 - dt * 7)
        if (Math.abs(en.kbVx) < 8) en.kbVx = 0
      }
      en.facing = dist >= 0 ? -1 : 1
      en.anim += dt * 7
      if (introGrace) {
        en.aimGlint = 0
      } else {
        en.fireCd -= dt
        // 進入開火預警前先向全域節流預約；沒預約到就延後，不顯示預警閃光（避免舉槍閃光卻沒子彈）
        if (en.fireCd <= 0.38 && !en.shotReserved) {
          if (enemyMayFire(en)) en.shotReserved = true
          else en.fireCd = 0.5 + Math.random() * 0.5
        }
        en.aimGlint = en.shotReserved && en.fireCd > 0 ? Math.min(1, (0.38 - en.fireCd) / 0.38) : 0
      }

      if (en.type === 'soldier') {
        if (!hostSynced) {
          if (Math.abs(dist) > 150) {
            en.x += en.facing * 48 * dt
            en.moving = true
          } else if (Math.abs(dist) >= 80 && en.aimGlint <= 0 && (en.fireAnimTimer || 0) <= 0) {
            en.x += Math.sin(world.time * 1.8 + (en.phase || 0)) * 24 * dt
            en.moving = true
          }
        }
        if (!introGrace && en.fireCd <= 0 && en.shotReserved) {
          en.shotReserved = false
          en.fireCd = (2.7 + Math.random() * 1.0) / Math.sqrt(diff)
          en.fireAnimTimer = 0.24
          if (!artReady('soldier')) spawnMuzzleFlash(en.x + en.facing * 20, en.y - 26, en.facing > 0 ? 0 : Math.PI, 10, '#fde047')
          world.eBullets.push({ x: en.x + en.facing * 18, y: en.y - 26, vx: en.facing * 115 * diff, vy: 0, r: 4, life: 4, color: '#fbbf24' })
        }
      } else if (en.type === 'grenadier') {
        if (!hostSynced) {
          if (Math.abs(dist) > 195) {
            en.x += en.facing * 36 * dt
            en.moving = true
          } else if (Math.abs(dist) < 105) {
            en.x -= en.facing * 30 * dt
            en.moving = true
          }
        }
        if (!introGrace && en.fireCd <= 0 && en.shotReserved) {
          en.shotReserved = false
          en.fireCd = (3.1 + Math.random() * 1.0) / Math.sqrt(diff)
          en.fireAnimTimer = 0.24
          world.eBullets.push({ x: en.x + en.facing * 8, y: en.y - 28, vx: en.facing * 105 * diff, vy: -220, gravity: 460, r: 5, life: 4, color: '#ef4444' })
        }
      } else if (en.type === 'shield') {
        if (!hostSynced && Math.abs(dist) > 85) {
          en.x += en.facing * 36 * dt
          en.moving = true
        }
        if (!introGrace && en.fireCd <= 0 && en.shotReserved) {
          en.shotReserved = false
          en.fireCd = (2.9 + Math.random() * 0.7) / Math.sqrt(diff)
          en.fireAnimTimer = 0.24
          if (!artReady('special')) spawnMuzzleFlash(en.x + en.facing * 20, en.y - 24, en.facing > 0 ? 0 : Math.PI, 10, '#fb923c')
          world.eBullets.push({ x: en.x + en.facing * 18, y: en.y - 24, vx: en.facing * 110 * diff, vy: 0, r: 4.5, life: 4, color: '#f97316' })
        }
      } else if (en.type === 'heli') {
        en.y = en.baseY + Math.sin(world.time * 2.4 + (en.phase || 0)) * 14
        if (Math.abs(dist) > 210) {
          en.x += en.facing * 44 * dt
          en.moving = true
        } else {
          en.x += Math.sin(world.time * 1.2 + (en.phase || 0)) * 28 * dt
        }
        if (en.hp <= en.maxHp * 0.5 && Math.random() < 0.18) {
          world.particles.push({ x: en.x - en.facing * 12, y: en.y - 24, vx: -en.facing * 18, vy: -28, r: 4, life: 0.45, maxLife: 0.45, color: '#475569', smoke: true, kind: 'smoke' })
        }
        if (!introGrace && en.fireCd <= 0 && en.shotReserved) {
          en.shotReserved = false
          en.fireCd = (2.8 + Math.random() * 0.7) / Math.sqrt(diff)
          en.fireAnimTimer = 0.24
          en.recoil = 1.0
          const dx = p.x - en.x
          const dy = (p.y - 20) - en.y
          const l = Math.hypot(dx, dy) || 1
          world.eBullets.push({ x: en.x + en.facing * 22, y: en.y - 10, vx: (dx / l) * 120 * diff, vy: (dy / l) * 120 * diff, r: 5, life: 4.5, color: '#facc15' })
        }
      } else if (en.type === 'truck') {
        if (en.targetX !== undefined && en.x > en.targetX) {
          en.x = Math.max(en.targetX, en.x - 65 * dt)
          en.moving = true
          en.wheelRot = (en.wheelRot || 0) + dt * 10
          if (Math.random() < 0.22) {
            world.particles.push({ x: en.x + 26, y: en.y - 4, vx: 20 + Math.random() * 18, vy: -18 - Math.random() * 14, r: 3, life: 0.36, maxLife: 0.36, color: '#94a3b8', smoke: true, kind: 'smoke' })
          }
        } else {
          en.spawnCd = (en.spawnCd === undefined ? 2.5 : en.spawnCd) - dt
          if (en.spawnCd <= 0 && ambushAuthorityEn) {
            en.spawnCd = en.isMidBoss ? 3.8 : 4.6
            const activeFromTruck = world.enemies.filter((e) => e.alive && e.fromTruckId === en.id).length
            if (activeFromTruck < 2) {
              world.enemies.push({
                id: en.id + '_add_' + (en.addCount = (en.addCount || 0) + 1),
                type: 'soldier',
                x: en.x - 26,
                y: GROUND_Y,
                hp: 2,
                maxHp: 2,
                facing: -1,
                alive: true,
                fireCd: 0.9,
                aimGlint: 0,
                flash: 0,
                anim: 0,
                score: 200,
                phase: Math.random() * 6,
                fromTruckId: en.id,
              })
            }
          }
        }
        if (en.hp <= en.maxHp * 0.5 && Math.random() < 0.2) {
          world.particles.push({ x: en.x + 8, y: en.y - 44, vx: 10, vy: -32, r: 4.5, life: 0.48, maxLife: 0.48, color: '#334155', smoke: true, kind: 'smoke' })
        }
        if (!introGrace && en.fireCd <= 0 && en.shotReserved) {
          en.shotReserved = false
          en.fireCd = (3.0 + Math.random() * 0.7) / Math.sqrt(diff)
          en.fireAnimTimer = 0.24
          en.recoil = 1.0
          spawnMuzzleFlash(en.x + en.facing * 26, en.y - 44, en.facing > 0 ? 0 : Math.PI, 13, '#fb923c')
          world.eBullets.push({ x: en.x + en.facing * 26, y: en.y - 44, vx: en.facing * 125 * diff, vy: -110, gravity: 360, r: 6, life: 4, color: '#f97316' })
        }
      }
      if (en.parachute) {
        en.y += 68 * dt
        if (en.y >= GROUND_Y) {
          en.y = GROUND_Y
          en.parachute = false
        }
      }
      if (en.platMinX !== undefined && en.platMaxX !== undefined) {
        en.x = Math.max(en.platMinX, Math.min(en.platMaxX, en.x))
      }
      if (en.ambushId && world.ambushes) {
        const amb = world.ambushes.find((a) => a.id === en.ambushId && a.active)
        if (amb) {
          const leftBound = amb.lockCamX + 20
          const rightBound = amb.lockCamX + W - 20
          if (!en.enteredAmbush) {
            if (en.x < leftBound + 8) {
              en.x += 68 * dt
              en.moving = true
            } else if (en.x > rightBound - 8 && en.type !== 'truck') {
              en.x -= 68 * dt
              en.moving = true
            } else {
              en.enteredAmbush = true
            }
          } else {
            en.x = Math.max(leftBound, Math.min(rightBound, en.x))
          }
        }
      }
      if (en.moving && en.type !== 'heli' && en.y >= GROUND_Y - 2 && world.waterZones && world.waterZones.some((wz) => en.x >= wz.x && en.x <= wz.x + wz.w)) {
        const eStep = Math.floor((en.anim || 0) * 1.1) % 4
        if ((eStep === 1 || eStep === 3) && en.lastSplashStep !== eStep) {
          en.lastSplashStep = eStep
          spawnWaterSplash(en.x - en.facing * 4, false, en.facing)
        }
      }
    }

    // BOSS AI 與關卡專屬多階段攻擊（每隻 BOSS 各自擁有獨特移動與 3 種彈幕）
    const bs = world.boss
    if (bs.active && !bs.dead) {
      if (bs.flash > 0) bs.flash = Math.max(0, bs.flash - dt)
      if (bs.recoil > 0) bs.recoil = Math.max(0, bs.recoil - dt * 5)
      if ((bs.stagger || 0) > 0) bs.stagger = Math.max(0, bs.stagger - dt * 5)
      if ((bs.lungeT || 0) > 0) bs.lungeT = Math.max(0, bs.lungeT - dt)
      bs.phase = bs.hp < bs.maxHp * 0.5 ? 2 : 1
      bs.hoverT += dt
      if (bs.type === 'gunship') {
        bs.y = 104 + Math.sin(bs.hoverT * 2.1) * 24
        bs.x = world.stage.bossX + 145 + Math.cos(bs.hoverT * 1.35) * 95
      } else if (bs.type === 'hermit') {
        const lungeOff = (bs.lungeT || 0) > 0 ? -Math.sin((bs.lungeT / 0.55) * Math.PI) * 92 : 0
        bs.x = world.stage.bossX + 175 + Math.sin(bs.hoverT * 1.45) * 42 + lungeOff
      } else if (bs.type === 'scorpion') {
        bs.x = world.stage.bossX + 170 + Math.sin(bs.hoverT * 1.25) * 48
        if (Math.random() < 0.22) {
          world.particles.push({ x: bs.x + 48, y: bs.y - 6, vx: 26, vy: -14, r: 3.5, life: 0.34, maxLife: 0.34, color: '#d97706', smoke: true, kind: 'smoke' })
        }
      } else {
        bs.x = world.stage.bossX + 180 + Math.sin(bs.hoverT * 0.72) * 26
        if (Math.random() < 0.16) {
          world.particles.push({ x: bs.x + 54, y: bs.y - 4, vx: 18, vy: -12, r: 3, life: 0.32, maxLife: 0.32, color: '#64748b', smoke: true, kind: 'smoke' })
        }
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
      if ((bs.weakT || 0) > 0) {
        bs.weakT = Math.max(0, bs.weakT - dt)
        if (Math.random() < 0.5) spawnSpark(bs.x + (Math.random() - 0.5) * 70, bs.y - 40 + (Math.random() - 0.5) * 50, '#fde047')
      }
      // 攻擊前 0.72 秒開始亮起蓄力預警
      bs.telegraph = bs.attackTimer <= 0.72 && bs.attackTimer > 0 ? Math.min(1, (0.72 - bs.attackTimer) / 0.72) : 0
      // Boss 出招由房主（或單機）決定並廣播；隊友端只依伺服器事件重播同一招（同瞄準點、同落石空檔）
      const bossAuthority = localMode || !roomState || !roomState.hostUid || roomState.hostUid === p.uid
      let bossEv = null
      if (bossAuthority && bs.attackTimer <= 0) {
        // 出招：使用預抽的 bs.nextAttack（讓蓄力預警與實際招一致），不連續重複；0–2 專屬招、3 橫掃光束、4 落石雨（二階段）、5 過熱破綻
        bs.attackCount = (bs.attackCount || 0) + 1
        const pool = bs.phase === 2 ? [0, 1, 2, 3, 4, 5] : [0, 1, 2, 3, 5]
        if (!pool.includes(bs.nextAttack) || bs.nextAttack === bs.attackIdx) bs.nextAttack = pickNextBossAttack(bs)
        bs.attackIdx = bs.nextAttack
        bs.nextAttack = pickNextBossAttack(bs)
        // 瞄準目標輪流挑存活隊員，不只打房主
        const cands = [[p.uid, p]].concat(Object.entries(world.remotes || {})).filter((c) => c[1] && c[1].alive)
        const pick = cands.length ? cands[Math.floor(Math.random() * cands.length)] : [p.uid, p]
        const tgt = pick[1]
        bs.seq = (bs.seq || 0) + 1
        bossEv = { seq: bs.seq, idx: bs.attackIdx, tx: Math.round(tgt.x), ty: Math.round(tgt.y), gap: Math.floor(Math.random() * 6), hoverT: bs.hoverT, tu: pick[0], next: bs.nextAttack }
        if (!localMode) pendingBossAttack = bossEv
      } else if (!bossAuthority && world.remoteBossAttack && world.remoteBossAttack.seq > (bs.seq || 0)) {
        bossEv = world.remoteBossAttack
        bs.seq = bossEv.seq
        bs.hoverT = bossEv.hoverT
      }
      if (bossEv) {
        bs.attackTimer = bossAttackInterval(bs.phase)
        bs.attackIdx = bossEv.idx
        if (typeof bossEv.next === 'number') bs.nextAttack = bossEv.next
        const aimX = bossEv.tx
        const aimY = bossEv.ty
        bs.telegraph = 0
        bs.recoil = 1.0
        if (bs.attackIdx === 3) {
          // 共通：橫掃光束（地面 Boss 貼地發射，跳起來或爬上 Boss 區平台閃避）；空中 Boss 由機腹斜射落地，不再從地面憑空冒出
          const mz = bossMuzzle(bs, 3)
          if (bs.type === 'gunship') {
            addFloatText(p.x, p.y - 70, '⚠ 光束斜射！', '#f43f5e')
            for (let k = 0; k < 4; k++) {
              world.eBullets.push({ x: bs.x + mz.x - 30 * k, y: bs.y + mz.y + 23 * k, vx: -230, vy: 150, r: 10, life: 5, color: '#f43f5e', isBeam: true })
            }
            spawnMuzzleFlash(bs.x + mz.x, bs.y + mz.y, Math.PI * 0.65, 36, '#fda4af')
          } else {
            addFloatText(p.x, p.y - 70, '⚠ 跳起來閃！', '#f43f5e')
            for (let k = 0; k < 4; k++) {
              world.eBullets.push({ x: bs.x + mz.x + k * 34, y: bs.y + mz.y, vx: -230, vy: 0, r: 10, life: 5, color: '#f43f5e', isBeam: true })
            }
            spawnMuzzleFlash(bs.x + mz.x - 4, bs.y + mz.y, Math.PI, 36, '#fda4af')
          }
          world.shake = Math.max(world.shake, 6)
          playSfx('shotgun')
        } else if (bs.attackIdx === 4) {
          // 共通（二階段）：全場落石雨，留一個安全空檔
          world.shake = Math.max(world.shake, 8)
          addFloatText(p.x, p.y - 70, '⚠ 落石！找空檔！', '#fbbf24')
          const gap = bossEv.gap
          for (let k = 0; k < 6; k++) {
            if (k === gap) continue
            world.eBullets.push({ x: world.stage.bossX - 190 + k * ((W - 100) / 5), y: -40 - k * 18, vx: 0, vy: 30, gravity: 240, r: 9, life: 5, color: '#a8a29e', fx: 'rock' })
          }
          playSfx('rocket')
        } else if (bs.attackIdx === 5) {
          // 共通：過熱破綻 —— 3 秒內受到雙倍傷害，並延後下一招
          bs.weakT = 3.2
          bs.attackTimer += 1.4 * BOSS_ATTACK_SHRINK
          bs.recoil = 0
          addFloatText(bs.x - 20, bs.y - 110, 'OVERHEAT! 弱點 x2', '#fde047')
          spawnExplosion(bs.x - 10, bs.y - 50, 30, false)
          playSfx('pickup')
        } else if (bs.type === 'hermit') {
          if (bs.attackIdx === 0) {
            // M2 巨蟹：彈跳電漿球（落地彈跳 2 次）
            const mz = bossMuzzle(bs, 0)
            for (let k = 0; k < (bs.phase === 2 ? 3 : 2); k++) {
              world.eBullets.push({ x: bs.x + mz.x, y: bs.y + mz.y, vx: (-115 - k * 35) * diff, vy: -165 - k * 30, gravity: 480, bounces: 2, r: 7, life: 5.5, color: '#38bdf8' })
            }
            spawnMuzzleFlash(bs.x + mz.x - 6, bs.y + mz.y, Math.PI, 24, '#f97316')
            playSfx('shotgun')
          } else if (bs.attackIdx === 1) {
            // M2 巨蟹：4 發錯落海灘迫砲彈（從背甲砲口噴出）
            const mz = bossMuzzle(bs, 1)
            const count = bs.phase === 2 ? 4 : 3
            for (let k = 0; k < count; k++) {
              world.eBullets.push({ x: bs.x + mz.x + k * 12, y: bs.y + mz.y, vx: -80 - k * 48, vy: -245 - k * 18, gravity: 410, r: 7, life: 5, color: '#fb923c' })
            }
            spawnMuzzleFlash(bs.x + mz.x - 4, bs.y + mz.y + 2, -Math.PI * 0.65, 22, '#f97316')
            playSfx('rocket')
          } else {
            // M2 巨蟹：巨螯前衝＋雙低空光束
            bs.lungeT = 0.55
            world.eBullets.push({ x: bs.x - 58, y: GROUND_Y - 26, vx: -185 * diff, vy: 0, r: 8, life: 4.5, color: '#f43f5e', isBeam: true })
            world.eBullets.push({ x: bs.x - 58, y: GROUND_Y - 46, vx: -165 * diff, vy: 0, r: 6, life: 4.5, color: '#fb7185' })
            spawnMuzzleFlash(bs.x - 62, GROUND_Y - 28, Math.PI, 30, '#fda4af')
            world.shake = Math.max(world.shake, 5)
            playSfx('shotgun')
          }
        } else if (bs.type === 'scorpion') {
          if (bs.attackIdx === 0) {
            // M3 沙漠蠍王：5 向扇形破片彈幕
            const mz = bossMuzzle(bs, 0)
            for (let k = -2; k <= 2; k++) {
              const dx = aimX - (bs.x + mz.x)
              const dy = (aimY - 22) - (bs.y + mz.y)
              const a = Math.atan2(dy, dx) + k * 0.19
              world.eBullets.push({ x: bs.x + mz.x, y: bs.y + mz.y, vx: Math.cos(a) * 145 * diff, vy: Math.sin(a) * 145 * diff, r: 5.5, life: 5, color: '#facc15' })
            }
            spawnMuzzleFlash(bs.x + mz.x - 10, bs.y + mz.y, Math.PI, 26, '#fde047')
            playSfx('hmg')
          } else if (bs.attackIdx === 1) {
            // M3 沙漠蠍王：溫和追蹤刺針飛彈（從尾刺砲口發射）
            const mz = bossMuzzle(bs, 1)
            const count = bs.phase === 2 ? 3 : 2
            for (let k = 0; k < count; k++) {
              world.eBullets.push({ x: bs.x + mz.x, y: bs.y + mz.y, vx: -105 - k * 25, vy: -95 + k * 30, homing: true, homingT: 1.8, homeUid: bossEv.tu, r: 6.5, life: 5, color: '#f97316' })
            }
            spawnMuzzleFlash(bs.x + mz.x - 2, bs.y + mz.y + 2, -Math.PI * 0.75, 24, '#f97316')
            playSfx('rocket')
          } else {
            // M3 沙漠蠍王：高速連發電磁砲
            world.eBullets.push({ x: bs.x - 56, y: GROUND_Y - 26, vx: -205 * diff, vy: 0, r: 8, life: 4.5, color: '#38bdf8', isBeam: true })
            world.eBullets.push({ x: bs.x - 28, y: GROUND_Y - 26, vx: -195 * diff, vy: 0, r: 7, life: 4.5, color: '#7dd3fc', isBeam: true })
            spawnMuzzleFlash(bs.x - 62, GROUND_Y - 26, Math.PI, 34, '#fb923c')
            world.shake = Math.max(world.shake, 5)
            playSfx('shotgun')
          }
        } else if (bs.type === 'gunship') {
          if (bs.attackIdx === 0) {
            // M4 赤紅女武神：地毯式空投炸彈（從機腹彈艙投下）
            const mz = bossMuzzle(bs, 0)
            const count = bs.phase === 2 ? 5 : 4
            for (let k = 0; k < count; k++) {
              const off = k - (count - 1) / 2
              world.eBullets.push({ x: bs.x + mz.x + off * 30, y: bs.y + mz.y, vx: off * 28, vy: 35, gravity: 380, r: 7, life: 4.5, color: '#ef4444' })
            }
            spawnMuzzleFlash(bs.x + mz.x, bs.y + mz.y, Math.PI * 0.5, 24, '#f97316')
            playSfx('rocket')
          } else if (bs.attackIdx === 1) {
            // M4 赤紅女武神：4 發斜下火神機砲連射（從機首下方砲口）
            const mz = bossMuzzle(bs, 1)
            const dx = aimX - (bs.x + mz.x)
            const dy = (aimY - 20) - (bs.y + mz.y)
            const baseA = Math.atan2(dy, dx)
            for (let k = -1.5; k <= 1.5; k += 1) {
              const a = baseA + k * 0.16
              world.eBullets.push({ x: bs.x + mz.x, y: bs.y + mz.y, vx: Math.cos(a) * 155 * diff, vy: Math.sin(a) * 155 * diff, r: 5.5, life: 5, color: '#fb7185' })
            }
            spawnMuzzleFlash(bs.x + mz.x - 6, bs.y + mz.y, baseA, 24, '#fb7185')
            playSfx('hmg')
          } else {
            // M4 赤紅女武神：雙聯裝追蹤等離子光彈（機首主砲＋下顎副砲各一發）
            const m1 = bossMuzzle(bs, 2)
            const m2 = { x: -62, y: -34 }
            const d1x = aimX - (bs.x + m1.x)
            const d1y = (aimY - 20) - (bs.y + m1.y)
            const l1 = Math.hypot(d1x, d1y) || 1
            const d2x = aimX - (bs.x + m2.x)
            const d2y = (aimY - 20) - (bs.y + m2.y)
            const l2 = Math.hypot(d2x, d2y) || 1
            world.eBullets.push({ x: bs.x + m1.x, y: bs.y + m1.y, vx: (d1x / l1) * 185 * diff, vy: (d1y / l1) * 185 * diff, r: 8, life: 4.5, color: '#38bdf8', isBeam: true })
            world.eBullets.push({ x: bs.x + m2.x, y: bs.y + m2.y, vx: (d2x / l2) * 175 * diff, vy: (d2y / l2) * 175 * diff, r: 7, life: 4.5, color: '#7dd3fc', isBeam: true })
            spawnMuzzleFlash(bs.x + m2.x - 4, bs.y + m2.y, Math.atan2(d2y, d2x), 32, '#fb923c')
            world.shake = Math.max(world.shake, 5)
            playSfx('shotgun')
          }
        } else {
          // M1 鐵壁巨獸（5 發扇形雙機砲／迫擊砲＋二階段增援小兵／重砲光束）
          if (bs.attackIdx === 0) {
            const mz = bossMuzzle(bs, 0)
            const dx = aimX - (bs.x + mz.x)
            const dy = (aimY - 22) - (bs.y + mz.y)
            const baseA = Math.atan2(dy, dx)
            for (let k = -2; k <= 2; k++) {
              const a = baseA + k * 0.18
              world.eBullets.push({ x: bs.x + mz.x, y: bs.y + mz.y, vx: Math.cos(a) * 135 * diff, vy: Math.sin(a) * 135 * diff, r: 6, life: 5, color: '#fb7185' })
            }
            spawnMuzzleFlash(bs.x + mz.x - 8, bs.y + mz.y, Math.PI, 24, '#fb7185')
            playSfx('hmg')
          } else if (bs.attackIdx === 1) {
            const mz = bossMuzzle(bs, 1)
            const count = bs.phase === 2 ? 3 : 2
            for (let k = 0; k < count; k++) {
              world.eBullets.push({
                x: bs.x + mz.x + k * 20,
                y: bs.y + mz.y,
                vx: -90 - k * 55,
                vy: -260,
                gravity: 400,
                r: 7,
                life: 5,
                color: '#f97316',
              })
            }
            if (bossAuthority && bs.phase === 2 && world.enemies.filter((e) => e.alive && e.bossAdd).length < 2) {
              world.enemies.push({
                id: 'boss_add_' + bossEv.seq,
                type: 'soldier',
                x: bs.x - 48,
                y: GROUND_Y,
                hp: 2,
                maxHp: 2,
                facing: -1,
                alive: true,
                fireCd: 1.1,
                aimGlint: 0,
                flash: 0,
                anim: 0,
                score: 150,
                phase: Math.random() * 6,
                bossAdd: true,
              })
            }
            spawnMuzzleFlash(bs.x + mz.x, bs.y + mz.y - 4, -Math.PI * 0.65, 22, '#f97316')
            playSfx('rocket')
          } else {
            const mz = bossMuzzle(bs, 2)
            const shotY = bs.y + mz.y
            world.eBullets.push({ x: bs.x + mz.x, y: shotY, vx: -175 * diff, vy: 0, r: 8, life: 4.5, color: '#38bdf8', isBeam: true })
            spawnMuzzleFlash(bs.x + mz.x - 6, shotY, Math.PI, 32, '#fb923c')
            if (world.shockwaves) {
              world.shockwaves.push({ x: bs.x + mz.x, y: shotY, r: 6, maxR: 42, life: 0.25, maxLife: 0.25, color: '#fb923c' })
            }
            world.shake = Math.max(world.shake, 5)
            playSfx('shotgun')
          }
        }
      }
    } else if (bs.dead && bs.deathTimer > 0) {
      bs.deathTimer -= dt
      if (Math.random() < 0.32) {
        spawnExplosion(bs.x + (Math.random() - 0.5) * 120, bs.y - 40 + (Math.random() - 0.5) * 70, 36, false)
      }
      if (bs.deathTimer <= 0 && world.status === 'playing') {
        world.status = 'victory'
        world.finishTime = world.time
        const powBonus = (p.stagePows || 0) * 3000
        const tankBonus = !tk.destroyed ? 5000 : 0
        p.score += powBonus + tankBonus
        world.bannerText = 'MISSION COMPLETE!'
        world.bannerSub = 'POW x' + (p.stagePows || 0) + ' (+' + powBonus + ')・TANK (+' + tankBonus + ')・按 [N] 下一關'
        world.bannerTimer = 99
      }
    }

    // 敵人子彈更新與玩家受擊判定
    for (let i = world.eBullets.length - 1; i >= 0; i--) {
      const ebDt = dt * 0.88 // 敵彈整體慢 12%，弧線形狀不變、更好閃
      const eb = world.eBullets[i]
      // 追蹤彈追房主指定的同一位隊員（各端一致）；找不到該隊員才退回追本機玩家
      const homeTgt = eb.homing ? (eb.homeUid && eb.homeUid !== p.uid && world.remotes[eb.homeUid]) || p : null
      if (eb.homing && (eb.homingT || 0) > 0 && homeTgt && homeTgt.alive) {
        eb.homingT -= dt
        const tx = homeTgt.x - eb.x
        const ty = (homeTgt.y - 18) - eb.y
        const spd = Math.hypot(eb.vx, eb.vy) || 130
        const curA = Math.atan2(eb.vy, eb.vx)
        const tgtA = Math.atan2(ty, tx)
        let dA = tgtA - curA
        while (dA > Math.PI) dA -= Math.PI * 2
        while (dA < -Math.PI) dA += Math.PI * 2
        const nextA = curA + Math.max(-dt * 2.2, Math.min(dt * 2.2, dA))
        eb.vx = Math.cos(nextA) * spd
        eb.vy = Math.sin(nextA) * spd
      }
      eb.x += eb.vx * ebDt
      eb.y += eb.vy * ebDt
      if (eb.gravity) eb.vy += eb.gravity * ebDt
      if ((eb.bounces || 0) > 0 && eb.y >= GROUND_Y - 4) {
        eb.y = GROUND_Y - 4
        eb.vy = -Math.max(150, Math.abs(eb.vy) * 0.72)
        eb.bounces -= 1
        spawnSpark(eb.x, GROUND_Y - 2, eb.color || '#38bdf8')
      }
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

    if (world.player.armorGlow > 0) world.player.armorGlow = Math.max(0, world.player.armorGlow - dt * 2.2)
    // 戰俘解救後：敬禮 → 掏道具 → 奔跑離場
    for (const pow of world.pows) {
      if (pow.cageFlash > 0) pow.cageFlash = Math.max(0, pow.cageFlash - dt)
      if (pow.cageShake > 0) pow.cageShake = Math.max(0, pow.cageShake - dt)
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

    // 木箱、油桶與可破壞高塔狀態衰減
    for (const cr of world.crates) if (cr.flash > 0) cr.flash = Math.max(0, cr.flash - dt)
    for (const pl of world.platforms) {
      if (pl.flash > 0) pl.flash = Math.max(0, pl.flash - dt)
      if (pl.shake > 0) pl.shake = Math.max(0, pl.shake - dt)
      if (pl.destroyed && pl.collapseT > 0) pl.collapseT = Math.max(0, pl.collapseT - dt)
    }
    for (const br of world.barrels) if (br.flash > 0) br.flash = Math.max(0, br.flash - dt)

    // 關卡專屬機關更新（M1 天降蛋與蛇／M2 海上艦砲轟炸／M3 噴油井＋地雷／M4 夜空探照燈＋天降要塞大砲彈／Boss 空投）
    if (world.stage.id === 'jungle' && world.status === 'playing' && !world.boss.dead) {
      const leadX = Math.max(p.x, world.cameraX + W * 0.45)
      for (const tr of world.jungleDropTriggers || []) {
        if (!tr.triggered && leadX >= tr.triggerX) {
          tr.triggered = true
          addFloatText(p.x, p.y - 66, 'JUNGLE AMBUSH!', '#a3e635')
          const eggCount = tr.eggCount || 1
          const snakeCount = tr.snakeCount || 1
          for (let ei = 0; ei < eggCount; ei++) {
            const off = (tr.eggOffsets && tr.eggOffsets[ei]) || 120
            const ex = Math.min(world.stage.bossX - 100, Math.max(world.cameraX + 70, tr.triggerX + off))
            world.jungleEggs.push({
              id: 'egg_' + tr.triggerX + '_' + ei,
              x: ex,
              y: 8 - ei * 20,
              vy: 55 + ei * 12,
              hp: 2,
              alive: true,
              flash: 0,
              phase: ei * 1.7,
              hatchTimer: 0,
            })
            spawnSpark(ex, 12, '#4ade80')
          }
          for (let si = 0; si < snakeCount; si++) {
            const off = (tr.snakeOffsets && tr.snakeOffsets[si]) || 150
            const sx = Math.min(world.stage.bossX - 100, Math.max(world.cameraX + 70, tr.triggerX + off))
            world.jungleSnakes.push({
              id: 'snk_' + tr.triggerX + '_' + si,
              x: sx,
              y: -26 - si * 28,
              vy: 58 + si * 10,
              vx: 0,
              hp: 2,
              alive: true,
              onGround: false,
              facing: sx >= p.x ? -1 : 1,
              flash: 0,
              phase: si * 1.9,
              life: 14,
            })
          }
        }
      }
      for (let i = world.jungleEggs.length - 1; i >= 0; i--) {
        const eg = world.jungleEggs[i]
        if (!eg.alive) { world.jungleEggs.splice(i, 1); continue }
        if (eg.flash > 0) eg.flash = Math.max(0, eg.flash - dt)
        if (eg.hatchTimer > 0) {
          eg.hatchTimer -= dt
          if (eg.hatchTimer <= 0) {
            eg.alive = false
            world.jungleSnakes.push({
              id: 'snk_hatch_' + Math.floor(world.time * 1000) + '_' + world.jungleSnakes.length,
              x: eg.x,
              y: GROUND_Y,
              vy: 0,
              vx: (eg.x >= p.x ? -1 : 1) * 78,
              hp: 2,
              alive: true,
              onGround: true,
              facing: eg.x >= p.x ? -1 : 1,
              flash: 0,
              phase: Math.random() * 6.28,
              landT: 0.1,
              life: 14,
            })
            world.jungleEggs.splice(i, 1)
          }
          continue
        }
        eg.vy += 260 * dt
        eg.y += eg.vy * dt
        if (p.alive && Math.abs(p.x - eg.x) < 18 && Math.abs((p.y - 20) - (eg.y - 10)) < 20) {
          eg.alive = false
          spawnExplosion(eg.x, eg.y - 8, 22, false)
          hurtPlayer()
          world.jungleEggs.splice(i, 1)
          continue
        }
        if (eg.y >= GROUND_Y) {
          eg.y = GROUND_Y
          eg.hatchTimer = 0.38
          for (let sp = 0; sp < 5; sp++) {
            world.particles.push({
              x: eg.x + (Math.random() - 0.5) * 10,
              y: GROUND_Y - 6,
              vx: (Math.random() - 0.5) * 95,
              vy: -55 - Math.random() * 75,
              r: 2 + Math.random() * 1.5,
              life: 0.28,
              maxLife: 0.28,
              color: sp % 2 === 0 ? '#fef3c7' : '#a3e635',
            })
          }
        }
      }
      for (let i = world.jungleSnakes.length - 1; i >= 0; i--) {
        const sn = world.jungleSnakes[i]
        if (!sn.alive) { world.jungleSnakes.splice(i, 1); continue }
        if (sn.flash > 0) sn.flash = Math.max(0, sn.flash - dt)
        if (sn.landT > 0) sn.landT = Math.max(0, sn.landT - dt)
        sn.life -= dt
        if (!sn.onGround) {
          sn.vy += 230 * dt
          sn.y += sn.vy * dt
          sn.x += Math.sin(world.time * 9 + sn.phase) * 32 * dt
          if (sn.y >= GROUND_Y) {
            sn.y = GROUND_Y
            sn.vy = 0
            sn.onGround = true
            sn.landT = 0.1
            spawnSpark(sn.x, GROUND_Y - 2, '#65a30d')
          }
        } else {
          const dir = p.x >= sn.x ? 1 : -1
          sn.facing = dir
          sn.x += dir * 78 * dt
        }
        if (p.alive && Math.abs(p.x - sn.x) < 18 && Math.abs(p.y - sn.y) < 20) {
          hurtPlayer()
          sn.alive = false
          spawnSpark(sn.x, sn.y - 6, '#4ade80')
          world.jungleSnakes.splice(i, 1)
          continue
        }
        if (sn.life <= 0 || sn.x < world.cameraX - 80) {
          world.jungleSnakes.splice(i, 1)
        }
      }
    }
    if (world.stage.id === 'beach' && world.status === 'playing' && !world.boss.dead) {
      world.shellingTimer -= dt
      if (world.shellingTimer <= 0) {
        const sRng = world.shellRng || Math.random
        world.shellingTimer = 6.2
        const targetX = Math.min(world.stage.bossX - 120, Math.max(world.cameraX + 90, world.cameraX + 180 + sRng() * 220))
        const dur = 1.35
        world.shellings.push({
          x: targetX,
          startX: targetX + 190 + sRng() * 90,
          startY: 166,
          dur,
          timer: dur,
          flashT: 0.28,
        })
        playSfx('shotgun')
      }
      for (let i = world.shellings.length - 1; i >= 0; i--) {
        const sh = world.shellings[i]
        sh.timer -= dt
        if (sh.flashT > 0) sh.flashT = Math.max(0, sh.flashT - dt)
        const prog = 1 - Math.max(0, sh.timer / (sh.dur || 1.35))
        if (Math.random() < 0.55) {
          const sx = sh.startX + (sh.x - sh.startX) * prog
          const sy = sh.startY + (GROUND_Y - sh.startY) * prog - Math.sin(prog * Math.PI) * 145
          world.particles.push({ x: sx, y: sy, vx: 12, vy: -18, r: 3, life: 0.25, maxLife: 0.25, color: '#94a3b8', smoke: true })
        }
        if (sh.timer <= 0) {
          spawnExplosion(sh.x, GROUND_Y - 12, 48, true)
          for (let sp = 0; sp < 6; sp++) {
            world.particles.push({
              x: sh.x + (Math.random() - 0.5) * 18,
              y: GROUND_Y - 4,
              vx: (Math.random() - 0.5) * 110,
              vy: -90 - Math.random() * 95,
              r: 2 + Math.random() * 2,
              life: 0.35,
              maxLife: 0.35,
              color: sp % 2 === 0 ? '#e2c792' : '#d97706',
            })
          }
          if (p.alive && Math.abs(p.x - sh.x) < 28 && p.y >= GROUND_Y - 26) hurtPlayer()
          for (const en of world.enemies) {
            if (en.alive && Math.abs(en.x - sh.x) < 56 && en.y >= GROUND_Y - 36) damageEnemy(en, 12)
          }
          world.shellings.splice(i, 1)
        }
      }
    }
    if (world.oilWells) {
      for (const ow of world.oilWells) {
        if (ow.flash > 0) ow.flash = Math.max(0, ow.flash - dt)
        if (ow.collapseT > 0) ow.collapseT = Math.max(0, ow.collapseT - dt)
        if (ow.destroyed) continue
        const phase = (world.time + ow.cycle) % 3.2
        ow.erupting = phase >= 1.7
        if (ow.erupting && Math.random() < 0.45) {
          world.particles.push({
            x: ow.x + (Math.random() - 0.5) * 18,
            y: ow.y - 78 - Math.random() * 140,
            vx: (Math.random() - 0.5) * 28,
            vy: -140 - Math.random() * 60,
            r: 4 + Math.random() * 3,
            life: 0.35,
            maxLife: 0.35,
            color: Math.random() < 0.45 ? '#f97316' : '#1e293b',
            smoke: true,
          })
        }
        if (ow.erupting && p.alive && Math.abs(p.x - ow.x) < 26) {
          hurtPlayer()
        }
      }
    }
    if (world.stage.id === 'citadel' && world.status === 'playing' && !world.boss.dead) {
      const leadX = Math.max(p.x, world.cameraX + W * 0.45)
      for (const tr of world.citadelShellTriggers || []) {
        if (!tr.triggered && leadX >= tr.triggerX) {
          tr.triggered = true
          const targetX = tr.targetX || Math.min(world.stage.bossX - 110, tr.triggerX + 110)
          world.skyShells.push({
            x: targetX,
            startX: targetX + 130,
            startY: -44,
            dur: 1.25,
            timer: 1.25,
          })
          addFloatText(targetX, p.y - 78, 'INCOMING SHELL!', '#f87171')
          playSfx('rocket')
        }
      }
      for (let i = world.skyShells.length - 1; i >= 0; i--) {
        const sh = world.skyShells[i]
        sh.timer -= dt
        const prog = 1 - Math.max(0, sh.timer / sh.dur)
        const fallT = prog * prog
        const sx = sh.startX + (sh.x - sh.startX) * prog
        const sy = sh.startY + (GROUND_Y - sh.startY) * fallT
        if (Math.random() < 0.7) {
          world.particles.push({ x: sx, y: sy, vx: 18, vy: -26, r: 4, life: 0.28, maxLife: 0.28, color: Math.random() < 0.4 ? '#fb923c' : '#64748b', smoke: true })
        }
        if (sh.timer <= 0) {
          spawnExplosion(sh.x, GROUND_Y - 14, 66, true)
          world.shake = Math.max(world.shake, 9)
          if (p.alive && Math.abs(p.x - sh.x) < 38 && p.y >= GROUND_Y - 32) hurtPlayer()
          for (const en of world.enemies) {
            if (en.alive && Math.abs(en.x - sh.x) < 76 && en.y >= GROUND_Y - 40) damageEnemy(en, 15)
          }
          world.skyShells.splice(i, 1)
        }
      }
    }
    if (world.mines) {
      for (const mn of world.mines) {
        if (!mn.armed) continue
        if (p.alive && p.y >= GROUND_Y - 6 && Math.abs(p.x - mn.x) < (p.inTank ? 24 : 15)) {
          mn.armed = false
          if (!localMode && mn.id) pendingDetonatedMines.add(mn.id)
          spawnExplosion(mn.x, mn.y - 8, 56, true)
          hurtPlayer()
          for (const en of world.enemies) {
            if (en.alive && Math.hypot(en.x - mn.x, en.y - mn.y) < 76) damageEnemy(en, 14)
          }
        }
      }
    }
    if (world.searchlights && world.status === 'playing') {
      for (const sl of world.searchlights) {
        if (sl.cooldown > 0) sl.cooldown = Math.max(0, sl.cooldown - dt)
        const beamX = sl.x + Math.sin(world.time * 1.4 + sl.phase) * 140
        if (sl.cooldown <= 0 && p.alive && Math.abs(p.x - beamX) < 34) {
          sl.lockT += dt
          if (sl.lockT >= 0.85) {
            sl.lockT = 0
            sl.cooldown = 7.5
            addFloatText(p.x, p.y - 60, 'ALERT! PARATROOPERS!', '#f87171')
            for (const off of [-48, 48]) {
              world.enemies.push({
                id: 'para_' + Math.floor(world.time * 1000) + '_' + world.enemies.length,
                type: 'soldier',
                x: Math.max(world.cameraX + 40, Math.min(world.cameraX + W - 40, p.x + off)),
                y: 20,
                hp: 2,
                maxHp: 2,
                facing: off > 0 ? -1 : 1,
                alive: true,
                fireCd: 1.4,
                aimGlint: 0,
                flash: 0,
                anim: 0,
                score: 250,
                phase: Math.random() * 6,
                parachute: true,
              })
            }
          }
        } else {
          sl.lockT = Math.max(0, sl.lockT - dt * 0.5)
        }
      }
    }
    if (world.boss.active && !world.boss.dead && world.status === 'playing') {
      world.supplyTimer -= dt
      if (world.supplyTimer <= 0) {
        world.supplyTimer = 16
        const kinds = ['H', 'S', 'R', 'GRENADE']
        const dropKind = kinds[Math.floor(Math.random() * kinds.length)]
        world.supplyDrops.push({
          x: world.cameraX + 120 + Math.random() * 260,
          y: 20,
          kind: dropKind,
        })
      }
    }
    if (world.supplyDrops) {
      for (let i = world.supplyDrops.length - 1; i >= 0; i--) {
        const sd = world.supplyDrops[i]
        sd.y += 58 * dt
        const floor = findFloorInfo(sd.x, sd.y)
        if (sd.y >= floor.y) {
          spawnPickup(sd.x, floor.y - 4, sd.kind)
          world.supplyDrops.splice(i, 1)
        }
      }
    }
    if (world.secrets) {
      for (const sc of world.secrets) if (sc.flash > 0) sc.flash = Math.max(0, sc.flash - dt)
    }

    // 掉落道具物理與拾取（支援停在平台上、同武器彈藥疊加、載具維修箱 REPAIR）
    for (let i = world.pickups.length - 1; i >= 0; i--) {
      const pk = world.pickups[i]
      pk.vy += 680 * dt
      pk.y += pk.vy * dt
      const pFloor = findFloorInfo(pk.x, pk.y)
      if (pk.y >= pFloor.y) { pk.y = pFloor.y; pk.vy = 0 }
      pk.life -= dt
      if (p.alive && Math.abs(pk.x - p.x) < 28 && Math.abs(pk.y - p.y) < 34) {
        playSfx('pickup')
        if (pk.kind === 'GRENADE') {
          p.grenades = Math.min(10, p.grenades + 5)
          addFloatText(p.x, p.y - 44, '+5 BOMBS!', '#38bdf8')
        } else if (pk.kind === 'SCORE') {
          p.score += 1500
          p.coins = (p.coins || 0) + 5
          addFloatText(p.x, p.y - 44, 'MEDAL +1500  COIN+5', '#fde047')
        } else if (pk.kind === 'FOOD') {
          p.score += 800
          p.invulnTimer = Math.max(p.invulnTimer || 0, 1.2)
          addFloatText(p.x, p.y - 44, 'RATION +800', '#fb923c')
        } else if (pk.kind === 'AMMO') {
          if (p.weapon !== 'P' && WEAPONS[p.weapon]) {
            p.ammo = Math.min(999, p.ammo + WEAPONS[p.weapon].ammoAdd)
            addFloatText(p.x, p.y - 44, 'AMMO REFILL!', '#facc15')
          } else {
            p.grenades = Math.min(10, p.grenades + 3)
            addFloatText(p.x, p.y - 44, '+3 BOMBS!', '#38bdf8')
          }
        } else if (pk.kind === 'LIFE') {
          p.lives = Math.min(9, p.lives + 1)
          addFloatText(p.x, p.y - 44, '1UP!', '#4ade80')
        } else if (pk.kind === 'REPAIR') {
          if (!tk.destroyed && tk.hp < tk.maxHp) {
            tk.hp = Math.min(tk.maxHp, tk.hp + 2)
            addFloatText(p.x, p.y - 44, 'SLUG REPAIR +2!', '#4ade80')
          } else {
            p.lives = Math.min(9, p.lives + 1)
            addFloatText(p.x, p.y - 44, '1UP!', '#4ade80')
          }
        } else if (WEAPONS[pk.kind]) {
          const w = WEAPONS[pk.kind]
          const sameW = p.weapon === pk.kind
          p.weapon = pk.kind
          p.ammo = sameW ? Math.min(999, p.ammo + w.ammoAdd) : w.ammoAdd
          world.bannerText = w.name + '!'
          world.bannerSub = (sameW ? 'TOTAL AMMO ' : 'AMMO +') + (sameW ? p.ammo : w.ammoAdd)
          world.bannerTimer = 1.4
          addFloatText(p.x, p.y - 44, w.label + '!', w.color)
        }
        world.pickups.splice(i, 1)
        continue
      }
      if (pk.life <= 0) world.pickups.splice(i, 1)
    }

    // 遠端隊友位置平滑插值＋速度外推（降低網路同步頓挫感）
    for (const r of Object.values(world.remotes)) {
      if ((r.extrapT || 0) < 0.24 && Math.abs(r.vx || 0) > 4) {
        r.tx = Math.max(0, Math.min(world.stage.length + 200, r.tx + r.vx * dt * 0.85))
        r.extrapT = (r.extrapT || 0) + dt
      }
      r.x += (r.tx - r.x) * Math.min(1, dt * 11)
      r.y += (r.ty - r.y) * Math.min(1, dt * 11)
      const rMoving = Math.abs(r.vx || 0) > 6 || Math.abs((r.tx || r.x) - r.x) > 2.5
      r.anim += dt * (rMoving ? 11 : 2)
      if (!r.onGround && Math.abs(r.y - findFloorInfo(r.x, r.y).y) < 3) {
        r.onGround = true
      }
      if (r.recoil > 0) r.recoil = Math.max(0, r.recoil - dt * 3.5)
      if (r.grenadeTimer > 0) r.grenadeTimer = Math.max(0, r.grenadeTimer - dt)
      if (r.knifeTimer > 0) r.knifeTimer = Math.max(0, r.knifeTimer - dt)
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
      } else if (pt.kind === 'splash') {
        pt.vy += 420 * dt
        if (pt.y >= GROUND_Y + 2) pt.life = 0
      } else if (pt.kind === 'smoke' || pt.smoke) {
        pt.vy += -36 * dt
        pt.r += dt * 10
      } else if (pt.kind !== 'core') {
        pt.vy += 220 * dt
      }
      pt.life -= dt
      if (pt.life <= 0) world.particles.splice(i, 1)
    }
    if (world.ripples) {
      for (let i = world.ripples.length - 1; i >= 0; i--) {
        const rp = world.ripples[i]
        rp.life -= dt
        const prog = 1 - Math.max(0, rp.life / rp.maxLife)
        rp.rx = rp.maxRx * (0.35 + prog * 0.65)
        if (rp.life <= 0) world.ripples.splice(i, 1)
      }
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
    // 經典《越南大戰》微俯角（~30°）寬闊可走地面（優先使用手繪 Neo Geo 無縫地面貼圖）
    const topY = GROUND_TOP_Y
    const t = world ? world.time : 0
    if (artReady('ground')) {
      const a = ART.ground
      const col = st.id === 'beach' || st.id === 'citadel' ? 1 : 0
      const row = st.id === 'desert' || st.id === 'citadel' ? 1 : 0
      const tileW = 256
      const tileH = H - topY
      const off = ((camX % tileW) + tileW) % tileW
      for (let gx = -off; gx < W + tileW; gx += tileW) {
        ctx.drawImage(a.img, col * a.cw, row * a.ch, a.cw, a.ch, Math.round(gx), topY, tileW, tileH)
      }
      ctx.fillStyle = 'rgba(15, 23, 42, 0.35)'
      ctx.fillRect(0, topY, W, 1.5)
      if (st.id === 'beach') {
        const waveShift = Math.sin(t * 2.5) * 2
        ctx.fillStyle = 'rgba(224, 242, 254, 0.45)'
        for (let wx = -((camX * 1.04) % 48); wx < W + 48; wx += 48) {
          ctx.fillRect(Math.round(wx + 6), Math.round(H - 18 + waveShift), 22, 2)
        }
      }
      return
    }
    const g = ctx.createLinearGradient(0, topY, 0, H)
    if (st.id === 'jungle') {
      g.addColorStop(0, '#5a8230')
      g.addColorStop(0.16, '#705136')
      g.addColorStop(0.65, '#593d27')
      g.addColorStop(1, '#362619')
    } else if (st.id === 'beach') {
      g.addColorStop(0, '#f3d18e')
      g.addColorStop(0.38, '#d9ab62')
      g.addColorStop(0.66, '#a98047')
      g.addColorStop(1, '#1d7a94')
    } else if (st.id === 'desert') {
      g.addColorStop(0, '#e39e56')
      g.addColorStop(0.32, '#c4793c')
      g.addColorStop(0.72, '#915129')
      g.addColorStop(1, '#5d3117')
    } else {
      g.addColorStop(0, '#6e7685')
      g.addColorStop(0.28, '#4a505d')
      g.addColorStop(0.75, '#343842')
      g.addColorStop(1, '#1e2129')
    }
    ctx.fillStyle = g
    ctx.fillRect(0, topY, W, H - topY)

    // 遠側岸線／路緣陰影線
    ctx.fillStyle = 'rgba(15, 23, 42, 0.45)'
    ctx.fillRect(0, topY, W, 1.5)

    // 微俯角透視地面細節（草叢、車轍、沙紋、路磚縫與前景視差帶）
    const tileOff = -(camX % 48)
    const fgOff = -((camX * 1.07) % 64)
    if (st.id === 'jungle') {
      ctx.fillStyle = '#4d7c0f'
      for (let x = tileOff - 48; x < W + 48; x += 48) {
        const tx = Math.round(x)
        ctx.fillRect(tx + 4, topY - 3, 3, 4)
        ctx.fillRect(tx + 9, topY - 4, 2, 5)
        ctx.fillRect(tx + 28, topY - 2, 4, 3)
        // 泥土路車轍與碎石
        ctx.fillStyle = 'rgba(35, 22, 12, 0.28)'
        ctx.fillRect(tx + 6, GROUND_Y + 8, 22, 3)
        ctx.fillRect(tx + 18, GROUND_Y + 22, 18, 3)
        ctx.fillStyle = 'rgba(163, 148, 122, 0.35)'
        ctx.fillRect(tx + 14, GROUND_Y + 14, 4, 2)
        ctx.fillRect(tx + 36, GROUND_Y + 28, 5, 2)
        ctx.fillStyle = '#4d7c0f'
      }
      // 前景較深苔蘚草緣
      ctx.fillStyle = 'rgba(20, 48, 24, 0.42)'
      for (let x = fgOff - 64; x < W + 64; x += 64) {
        ctx.fillRect(Math.round(x) + 8, H - 10, 36, 10)
      }
    } else if (st.id === 'beach') {
      // 乾沙與濕沙紋理
      for (let x = tileOff - 48; x < W + 48; x += 48) {
        const tx = Math.round(x)
        ctx.fillStyle = 'rgba(255, 248, 220, 0.32)'
        ctx.fillRect(tx + 6, topY + 6, 16, 2)
        ctx.fillRect(tx + 28, topY + 14, 12, 2)
        ctx.fillStyle = 'rgba(120, 74, 28, 0.25)'
        ctx.fillRect(tx + 12, GROUND_Y + 14, 14, 2)
      }
      // 搶灘前景海浪拍岸（動態白沫＋藍綠浪線）
      const surfY = H - 22 + Math.sin(t * 2.4) * 3
      ctx.fillStyle = 'rgba(14, 165, 233, 0.55)'
      ctx.fillRect(0, surfY, W, H - surfY)
      ctx.fillStyle = 'rgba(224, 242, 254, 0.85)'
      for (let x = fgOff - 64; x < W + 64; x += 64) {
        const wx = Math.round(x)
        const waveOff = Math.sin(t * 3 + wx * 0.04) * 2
        ctx.fillRect(wx + 2, Math.round(surfY + waveOff), 42, 3)
        ctx.fillRect(wx + 46, Math.round(surfY + 2 - waveOff), 16, 2)
      }
    } else if (st.id === 'desert') {
      for (let x = tileOff - 48; x < W + 48; x += 48) {
        const tx = Math.round(x)
        ctx.fillStyle = 'rgba(254, 215, 170, 0.25)'
        ctx.fillRect(tx + 4, topY + 8, 22, 2)
        ctx.fillStyle = 'rgba(92, 42, 18, 0.3)'
        ctx.fillRect(tx + 10, GROUND_Y + 10, 28, 3)
        ctx.fillRect(tx + 2, GROUND_Y + 26, 24, 3)
      }
    } else {
      // 要塞柏油裂縫路面＋黃色道路中線
      ctx.fillStyle = 'rgba(250, 204, 21, 0.55)'
      for (let x = tileOff - 48; x < W + 48; x += 48) {
        const tx = Math.round(x)
        ctx.fillRect(tx + 8, GROUND_Y + 12, 22, 3)
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(tx + 16, topY + 2)
        ctx.lineTo(tx + 6, H)
        ctx.stroke()
      }
    }
  }

  // 手繪關卡背景：無縫循環拼貼＋慢速視差捲動
  // 舊版鏡像拼接會在圖邊形成明顯的對稱摺線（主視覺位於畫面中央的構圖會被鏡像成蝴蝶狀）；
  // 這裡改把左右邊緣做交叉淡化（交叉帶寬＝寬度 15%），再線性平鋪，接縫處只有平滑過渡、沒有鏡像軸。
  const SEAM_TILES = new Map()
  function seamlessLoopTile(img, blendFrac) {
    const cached = SEAM_TILES.get(img)
    if (cached && cached.blendFrac === blendFrac) return cached
    const W0 = img.naturalWidth
    const H0 = img.naturalHeight
    const B = Math.max(4, Math.min(Math.round(W0 * blendFrac), Math.floor(W0 / 2) - 1))
    const T = W0 - B
    const mid = T - B
    const sc = document.createElement('canvas')
    sc.width = W0
    sc.height = H0
    const sg = sc.getContext('2d')
    sg.drawImage(img, 0, 0)
    const sd = sg.getImageData(0, 0, W0, H0).data
    const out = document.createElement('canvas')
    out.width = T
    out.height = H0
    const og = out.getContext('2d')
    const od = og.createImageData(T, H0)
    const dst = od.data
    for (let y = 0; y < H0; y++) {
      const rowBase = y * W0 * 4
      const outBase = y * T * 4
      for (let x = 0; x < T; x++) {
        const oi = outBase + x * 4
        if (x < mid) {
          const si = rowBase + (x + B) * 4
          dst[oi] = sd[si]
          dst[oi + 1] = sd[si + 1]
          dst[oi + 2] = sd[si + 2]
          dst[oi + 3] = sd[si + 3]
        } else {
          const u = x - mid
          let t = u / (B - 1)
          t = t * t * (3 - 2 * t)
          const si1 = rowBase + (T + u) * 4
          const si2 = rowBase + u * 4
          const a1 = sd[si1 + 3] / 255
          const a2 = sd[si2 + 3] / 255
          const oa = a1 * (1 - t) + a2 * t
          if (oa <= 0.0001) {
            dst[oi] = 0
            dst[oi + 1] = 0
            dst[oi + 2] = 0
            dst[oi + 3] = 0
          } else {
            const w1 = (a1 * (1 - t)) / oa
            const w2 = (a2 * t) / oa
            dst[oi] = Math.round(sd[si1] * w1 + sd[si2] * w2)
            dst[oi + 1] = Math.round(sd[si1 + 1] * w1 + sd[si2 + 1] * w2)
            dst[oi + 2] = Math.round(sd[si1 + 2] * w1 + sd[si2 + 2] * w2)
            dst[oi + 3] = Math.round(oa * 255)
          }
        }
      }
    }
    og.putImageData(od, 0, 0)
    const entry = { canvas: out, tileW: T, blendFrac }
    SEAM_TILES.set(img, entry)
    return entry
  }

  function drawLoopStrip(img, blendFrac, off, dy = 0) {
    const tile = seamlessLoopTile(img, blendFrac)
    const tw = tile.tileW
    const th = tile.canvas.height
    const o = ((off % tw) + tw) % tw
    ctx.save()
    ctx.translate(-o, dy)
    ctx.imageSmoothingEnabled = false
    for (let x = 0; x < W + tw; x += tw) ctx.drawImage(tile.canvas, x, 0, tw, th)
    ctx.restore()
  }

  function drawArtBackdrop(st, camX) {
    const a = ART['bg_' + st.id]
    if (!a || !a.ready) return false
    drawLoopStrip(a.img, 0.15, camX * 0.12)

    // 動態雲霧層（視差 0.045 慢於背景＋緩速漂移，疊出遠景層次）
    const cl = ART['cl_' + st.id]
    if (cl && cl.ready) {
      const t = world ? world.time : 0
      drawLoopStrip(cl.img, 0.15, camX * 0.045 + t * 6)
    }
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
      // 遠景掃描探照燈光束（漸層淡出）
      for (let i = 0; i < 2; i++) {
        const sx = 160 + i * 310
        const ang = Math.sin(t * (0.9 + i * 0.3) + i * 2) * 0.42
        ctx.save()
        ctx.globalCompositeOperation = 'lighter'
        ctx.translate(sx, GROUND_Y)
        ctx.rotate(ang)
        const bgGrad = ctx.createLinearGradient(0, 0, 0, -320)
        bgGrad.addColorStop(0, 'rgba(254, 240, 138, 0.16)')
        bgGrad.addColorStop(0.55, 'rgba(254, 240, 138, 0.06)')
        bgGrad.addColorStop(1, 'rgba(254, 240, 138, 0)')
        ctx.fillStyle = bgGrad
        ctx.beginPath()
        ctx.moveTo(-7, 0)
        ctx.lineTo(-48, -320)
        ctx.lineTo(48, -320)
        ctx.lineTo(7, 0)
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

  function findFloorInfo(wx, wy) {
    let best = GROUND_Y
    let minX = -Infinity
    let maxX = Infinity
    for (const pl of world.platforms) {
      if (!pl.destroyed && wx >= pl.x - 2 && wx <= pl.x + pl.w + 2 && pl.y >= wy - 2 && pl.y < best) {
        best = pl.y
        minX = pl.x
        maxX = pl.x + pl.w
      }
    }
    return { y: best, minX, maxX }
  }

  function drawClippedShadow(sx, floor, rx, ry, alpha) {
    ctx.save()
    if (floor.y < GROUND_Y) {
      const cMin = Math.round(floor.minX - world.cameraX)
      const cMax = Math.round(floor.maxX - world.cameraX)
      ctx.beginPath()
      ctx.rect(cMin, floor.y - 8, Math.max(0, cMax - cMin), 16)
      ctx.clip()
      ctx.fillStyle = 'rgba(15, 23, 42, ' + (alpha * 0.65).toFixed(2) + ')'
      ctx.beginPath()
      ctx.ellipse(sx, Math.round(floor.y), rx * 1.15, ry * 1.15, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = 'rgba(15, 23, 42, ' + alpha.toFixed(2) + ')'
    ctx.beginPath()
    ctx.ellipse(sx, Math.round(floor.y), rx, ry, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  function drawCommando(pl, isRemote) {
    if (!pl.alive || pl.inTank) return
    if (pl.invulnTimer > 0 && Math.floor(world.time * 18) % 2 === 0) return

    // 地面影子固定貼在腳下最近的平台或地面上，並裁切於平台邊界內避免懸空
    const floor = findFloorInfo(pl.x, pl.y)
    const airH = Math.max(0, floor.y - pl.y)
    const shScale = Math.max(0.45, 1 - airH / 220)
    drawClippedShadow(Math.round(pl.x - world.cameraX), floor, 13 * shScale, 3.5 * shScale, 0.38 * shScale)
    // 腳底玩家代表色光圈（同角色時靠顏色分辨；只在多人時顯示）
    if (Object.keys(world.remotes || {}).length > 0) {
      const ringMeta = SLOT_META[pl.slot] || SLOT_META[0]
      ctx.save()
      ctx.globalAlpha = 0.55 * shScale + (isRemote ? 0 : 0.15)
      ctx.strokeStyle = ringMeta.color
      ctx.lineWidth = isRemote ? 1.5 : 2.2
      ctx.beginPath()
      ctx.ellipse(Math.round(pl.x - world.cameraX), Math.round(floor.y), 16 * shScale, 4.5 * shScale, 0, 0, Math.PI * 2)
      ctx.stroke()
      ctx.restore()
    }

    ctx.save()
    ctx.translate(Math.round(pl.x - world.cameraX), Math.round(pl.y))
    if (isRemote) ctx.globalAlpha = 0.92
    const f = pl.facing || 1
    const squash = pl.landSquash || 0
    ctx.scale(f * (1 + squash * 0.14), 1 - squash * 0.14)

    const meta = SLOT_META[pl.slot] || SLOT_META[0]
    const artKey = CHAR_META[charOf(pl)].artKey
    const isMale = artKey === 'p1' || artKey === 'p3'
    const set = isMale ? SPR.p1 : SPR.p2
    const onGnd = pl.onGround !== undefined ? Boolean(pl.onGround) : Math.abs(pl.y - floor.y) < 8
    const moving = Math.abs(pl.vx || 0) > 6 || (isRemote && Math.abs((pl.tx !== undefined ? pl.tx : pl.x) - pl.x) > 2.5)
    const crouch = Boolean(pl.crouch)
    const recoilShift = (pl.recoil || 0) * 3.5

    // 選擇對應動作幀精靈（AI 雪碧圖優先，未載入時用程序化像素圖）
    const useArt = artReady(artKey)
    const gunY = crouch ? -14 : -22
    if (useArt) {
      // 經典合金彈頭上下半身分離合成（對齊每格腰帶 X 中心點，支援 90° 仰射／45° 斜射／揮刀）
      const P1_WAIST_CX = [
        [28.5, 24.5, 30.0, 24.5], // row 0: run 0..3
        [26.0, 31.5, 25.5, 33.5], // row 1: idle, aim90, aim45, crouch
        [27.0, 35.0, 25.5, 32.5], // row 2: jump, knife1, knife2, airDown (measured at hips)
      ]
      const P2_WAIST_CX = [
        [29.5, 25.0, 29.0, 25.5], // row 0: run 0..3
        [26.0, 30.0, 25.5, 34.0], // row 1: idle, aim90, aim45, crouch
        [27.0, 34.5, 25.0, 30.5], // row 2: jump, knife1, knife2, airDown (measured at hips)
      ]
      const P3_WAIST_CX = [
        [26.0, 25.0, 27.0, 25.0], // row 0: run 0..3 (Tarma)
        [26.0, 30.0, 26.0, 25.0], // row 1: idle, aim90, aim45, crouch
        [27.0, 34.0, 24.0, 33.0], // row 2: jump, knife1, knife2, airDown
      ]
      const P4_WAIST_CX = [
        [27.0, 23.0, 27.0, 26.0], // row 0: run 0..3 (Eri)
        [24.0, 30.0, 26.0, 23.0], // row 1: idle, aim90, aim45, crouch
        [25.0, 33.0, 23.0, 30.0], // row 2: jump, knife1, knife2, airDown
      ]
      const THROW_WAIST_CX = [
        [36.0, 25.5], // P1 windup, follow-through
        [38.0, 26.5], // P2 windup, follow-through
      ]
      const THROW_P34_WAIST_CX = [
        [29.0, 24.0], // P3 Tarma windup, follow-through
        [35.0, 26.0], // P4 Eri windup, follow-through
      ]
      const WAIST_CX = ({ p1: P1_WAIST_CX, p2: P2_WAIST_CX, p3: P3_WAIST_CX, p4: P4_WAIST_CX })[artKey] || P1_WAIST_CX
      let lowRow = 1
      let lowCol = 0
      let runBob = 0
      let runLean = 0
      if (!onGnd) {
        lowRow = 2
        lowCol = 0
      } else if (crouch) {
        lowRow = 1
        lowCol = 3
      } else if (moving) {
        lowRow = 0
        lowCol = Math.floor((pl.anim || 0) * 0.85) % 4
        runBob = 0
        runLean = 0.03
      }

      const throwing = (pl.grenadeTimer || 0) > 0 && pl.knifeTimer <= 0
      const throwKey = (artKey === 'p3' || artKey === 'p4') ? 'throwArt34' : 'throwArt'
      const useThrowSheet = throwing && artReady(throwKey)
      let upRow = lowRow
      let upCol = lowCol
      if (pl.knifeTimer > 0) {
        upRow = 2
        upCol = pl.knifeTimer > 0.14 ? 1 : 2
      } else if (throwing && !useThrowSheet) {
        upRow = 2
        upCol = pl.grenadeTimer > 0.14 ? 1 : 2
      } else if (crouch) {
        upRow = 1
        upCol = 3
      } else if (pl.aimY === -1) {
        upRow = 1
        upCol = moving ? 2 : 1
      } else if (pl.aimY === 1 && !onGnd) {
        upRow = 2
        upCol = 3
      }

      // 靜止站立，或地面揮刀弓步時，直接畫完整單張避免腰部錯位
      if ((!moving && onGnd && !throwing) || (pl.knifeTimer > 0 && onGnd)) {
        lowRow = upRow
        lowCol = upCol
      }

      const heroSz = isMale ? 68 : 64
      const throwSz = isMale ? 57 : 55
      const scaleH = heroSz / 64
      const scaleThrow = throwSz / 64
      const baseShiftX = (26.0 - WAIST_CX[lowRow][lowCol]) * scaleH
      const dx = -heroSz / 2 - recoilShift * 0.45 + baseShiftX
      const dy = -heroSz - runBob
      ctx.save()
      if (meta.filter && meta.filter !== 'none') ctx.filter = meta.filter
      if (useThrowSheet) {
        const tRow = isMale ? 0 : 1
        const tCol = pl.grenadeTimer > 0.14 ? 0 : 1
        const tCx = (throwKey === 'throwArt34' ? THROW_P34_WAIST_CX : THROW_WAIST_CX)[tRow][tCol]
        const tdy = -throwSz - runBob
        if (!moving && onGnd) {
          const tdx = -throwSz / 2 - recoilShift * 0.45 + (26.0 - tCx) * scaleThrow
          drawArt(throwKey, tCol, tRow, tdx, tdy, throwSz, throwSz, false)
        } else {
          const throwDx = -heroSz / 2 - recoilShift * 0.45 + 26.0 * scaleH - tCx * scaleThrow
          drawArtRegion(artKey, lowCol, lowRow, 0.62, 0.38, dx, dy, heroSz, heroSz)
          drawArtRegion(throwKey, tCol, tRow, 0, 0.64, throwDx, tdy - 4, throwSz, throwSz)
        }
      } else {
        if (runLean && upRow === lowRow) ctx.rotate(runLean)
        if (upRow === lowRow && upCol === lowCol) {
          drawArt(artKey, lowCol, lowRow, dx, dy, heroSz, heroSz, false)
        } else {
          const upShiftX = (WAIST_CX[lowRow][lowCol] - WAIST_CX[upRow][upCol]) * scaleH
          drawArtRegion(artKey, lowCol, lowRow, 0.62, 0.38, dx, dy, heroSz, heroSz)
          drawArtRegion(artKey, upCol, upRow, 0, 0.64, dx + upShiftX, dy, heroSz, heroSz)
        }
      }
      ctx.filter = 'none'
      ctx.restore()
    } else {
      let spr = set.idle
      if (crouch) spr = set.crouch
      else if (!onGnd) spr = set.run1
      else if (moving) spr = Math.floor((pl.anim || 0) * 0.9) % 2 === 0 ? set.run1 : set.run2
      ctx.drawImage(spr, -16 - recoilShift * 0.3, -40)

      // 動態飄揚頭巾尾
      const bandColor = meta.color || (isMale ? '#ef4444' : '#facc15')
      const tailY = crouch ? -25 : -33
      const wave = Math.sin(world.time * 18 + (pl.anim || 0)) * 2.2
      ctx.fillStyle = '#0f172a'
      ctx.fillRect(-19, tailY - 1 + wave, 8, 5)
      ctx.fillStyle = bandColor
      ctx.fillRect(-18, tailY + wave, 7, 3)

      // 武器與槍口方向（依武器顯示不同輪廓＋後座力）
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
    }

    // 近身刀光（雪碧圖與程序化模式共用）
    if (pl.knifeTimer > 0) {
      const kx = useArt ? 22 : 10
      const ky = useArt ? (crouch ? -22 : -32) : gunY - 2
      const kr = useArt ? 22 : 20
      ctx.save()
      ctx.globalAlpha = Math.min(1, pl.knifeTimer / 0.14)
      ctx.strokeStyle = '#38bdf8'
      ctx.lineWidth = 6
      ctx.beginPath()
      ctx.arc(kx, ky, kr, -1.0, 1.0)
      ctx.stroke()
      ctx.strokeStyle = '#ffffff'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.arc(kx, ky, kr - 2, -0.95, 0.95)
      ctx.stroke()
      ctx.restore()
    }

    ctx.restore()

    // 護甲護盾（僅本機玩家；AI 像素盾雪碧圖 4 格旋轉動畫，層數越多越亮，受擊／獲得時閃亮）
    if (pl === world.player && (pl.armor || 0) > 0 && pl.alive) {
      const scx = Math.round(pl.x - world.cameraX)
      let saMul = TUNE.shieldAlpha ?? 0.3
      // 俘虜演出（敬禮→掏寶→狂奔）期間護盾淡出，不擋視覺焦點
      if (world.time < (world.shieldRestUntil || 0)) saMul *= TUNE.shieldRestFade ?? 0.12
      const sa = Math.min(1, (0.62 + Math.min(3, pl.armor) * 0.1 + (pl.armorGlow || 0) * 0.34) * saMul)
      const ssz = (TUNE.shieldSize ?? (crouch ? 84 : 100)) + (pl.armorGlow || 0) * 4
      // 圓心上提 TUNE.shieldLift 比例：氣泡環住上半身、頭頂在氣泡中上區
      const scy = Math.round(pl.y - (crouch ? 12 : 16) - ssz * TUNE.shieldLift)
      if (artReady('shield')) {
        const sCol = Math.floor(world.time * 7) % 2
        const sRow = Math.floor(world.time * 7 / 2) % 2
        ctx.save()
        ctx.imageSmoothingEnabled = false
        ctx.globalAlpha = sa
        ctx.drawImage(ART['shield'].img, sCol * 64, sRow * 64, 64, 64, Math.round(scx - ssz / 2), Math.round(scy - ssz / 2), Math.round(ssz), Math.round(ssz))
        ctx.restore()
      } else {
        // 降級：離散像素橢圓環
        ctx.save()
        ctx.fillStyle = 'rgba(56, 189, 248, ' + sa.toFixed(2) + ')'
        const rx = Math.round(ssz * (crouch ? 0.2 : 0.17))
        const ry = Math.round(ssz * (crouch ? 0.24 : 0.27))
        for (let k = 0; k < 24; k++) {
          const ang = (k / 24) * Math.PI * 2
          ctx.fillRect(Math.round(scx + Math.cos(ang) * rx) - 2, Math.round(scy + Math.sin(ang) * ry) - 2, 4, 4)
        }
        ctx.restore()
      }
    }

    // 頭頂名牌：玩家代表色底＋白字＋指向角色的小三角；自己標 YOU；隊友附武器簡寫與護甲格
    const isMe = !isRemote
    const nm = (pl.name || '').slice(0, 8)
    const wTag = isRemote && pl.weapon && pl.weapon !== 'P' ? ' [' + pl.weapon + ']' : ''
    const label = meta.tag + ' ' + (isMe && Object.keys(world.remotes || {}).length > 0 ? 'YOU' : nm) + wTag
    const labelY = useArt ? (crouch ? -52 : -66) : (crouch ? -38 : -49)
    const lx = Math.round(pl.x - world.cameraX)
    const ly = Math.round(pl.y + labelY)
    ctx.font = (isMe ? 'bold 10px' : 'bold 9px') + ' monospace'
    ctx.textAlign = 'center'
    const tw = Math.ceil(ctx.measureText(label).width) + 8
    const th = isMe ? 13 : 12
    ctx.save()
    ctx.globalAlpha = isRemote ? 0.88 : 0.95
    ctx.fillStyle = meta.dark
    ctx.fillRect(lx - tw / 2, ly - th + 3, tw, th)
    ctx.fillStyle = meta.color
    ctx.fillRect(lx - tw / 2, ly - th + 3, 3, th)
    if (isMe) {
      ctx.strokeStyle = meta.color
      ctx.lineWidth = 1
      ctx.strokeRect(lx - tw / 2 + 0.5, ly - th + 3.5, tw - 1, th - 1)
    }
    ctx.beginPath()
    ctx.moveTo(lx - 3, ly + 3)
    ctx.lineTo(lx + 3, ly + 3)
    ctx.lineTo(lx, ly + 7)
    ctx.closePath()
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.fillText(label, lx + 1, ly)
    const arm = Math.max(0, Math.min(3, pl.armor || 0))
    if (isRemote && arm > 0) {
      const pipW = 6, gap = 2, totalW = arm * pipW + (arm - 1) * gap
      for (let i = 0; i < arm; i++) {
        ctx.fillStyle = '#60a5fa'
        ctx.fillRect(lx - totalW / 2 + i * (pipW + gap), ly + 8, pipW, 3)
      }
    }
    ctx.restore()
  }

  function drawTank(tk) {
    if (tk.destroyed) return
    const x = Math.round(tk.x - world.cameraX)
    const y = Math.round(tk.y)
    const engineBob = tk.driverUid ? Math.sin(world.time * 28) * 1.2 : 0
    const recoilX = (tk.recoil || 0) * 6

    const tkAirH = Math.max(0, GROUND_Y - tk.y)
    const tkShScale = Math.max(0.5, 1 - tkAirH / 220)
    ctx.fillStyle = 'rgba(15, 23, 42, ' + (0.42 * tkShScale).toFixed(2) + ')'
    ctx.beginPath()
    ctx.ellipse(x, GROUND_Y, 35 * tkShScale, 5 * tkShScale, 0, 0, Math.PI * 2)
    ctx.fill()

    ctx.save()
    ctx.translate(x, y)

    ctx.scale(tk.facing * (tk.scaleX || 1), tk.scaleY || 1)
    if (tk.recoil > 0.05) ctx.rotate(-tk.recoil * 0.08)

    const useTankAnim = artReady('tankAnim')
    const useArt = useTankAnim || artReady('vehicles')
    if (useTankAnim) {
      const driving = Math.abs(tk.vx || 0) > 5
      let tCol = 0
      let pitch = 0
      if (driving) {
        tCol = 2 + (Math.floor(Math.abs(tk.wheelRot || 0) * 0.85) % 2)
        pitch = (tk.vx || 0) * tk.facing > 0 ? -0.025 : 0.025
      } else if (tk.driverUid) {
        tCol = Math.floor(world.time * 6) % 2
      }
      if (pitch) ctx.rotate(pitch)
      ctx.translate(0, engineBob)
      drawArt('tankAnim', tCol, 0, -48 - recoilX * 0.35, -72, 96, 72, tk.flash > 0)
    } else if (useArt) {
      // 鋼鐵戰車手繪雪碧圖（履帶、砲塔與主砲一體成形）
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

      // 鋼鐵戰車像素精靈車身（隨引擎微震）
      ctx.translate(0, engineBob)
      ctx.drawImage(tk.flash > 0 ? SPR.tank.flash : SPR.tank.body, -34, -44)
    }

    // 車頭燈光束
    if (tk.driverUid) {
      ctx.fillStyle = 'rgba(254, 240, 138, 0.22)'
      ctx.beginPath()
      ctx.moveTo(36, -34)
      ctx.lineTo(80, -44)
      ctx.lineTo(80, -22)
      ctx.closePath()
      ctx.fill()
    }

    // SV-01 五段離散角度手繪火神砲塔（0° / 22.5° / 45° / 67.5° / 90°）
    if (artReady('vulcan')) {
      const ang = tk.gunAngle || 0
      const vIdx = Math.max(0, Math.min(4, Math.round((-ang / (Math.PI / 2)) * 4)))
      const rx = -Math.cos(ang) * recoilX * 0.45
      const ry = -Math.sin(ang) * recoilX * 0.45
      drawArt('vulcan', vIdx, 0, -14 + rx, -68 + ry, 46, 46, tk.flash > 0)
    } else {
      ctx.save()
      ctx.translate(6, -46)
      ctx.rotate(tk.gunAngle || 0)
      ctx.fillStyle = '#0f172a'
      ctx.fillRect(-3, -4, 24 - recoilX * 0.5, 8)
      ctx.fillStyle = '#64748b'
      ctx.fillRect(-2, -3, 21 - recoilX * 0.5, 6)
      ctx.fillStyle = '#cbd5e1'
      ctx.fillRect(-1, -2, 18 - recoilX * 0.5, 2)
      ctx.fillStyle = '#1e293b'
      ctx.fillRect(17 - recoilX * 0.5, -4, 5, 8)
      ctx.restore()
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
      ctx.fillText('▲ 鋼鐵戰車 [E上車]', x + 1, y + tagY + 1)
      ctx.fillStyle = '#38bdf8'
      ctx.fillText('▲ 鋼鐵戰車 [E上車]', x, y + tagY)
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

    if (en.type !== 'heli' && en.type !== 'truck') {
      const floor = findFloorInfo(en.x, en.y)
      drawClippedShadow(x, floor, 10, 3, 0.34)
    }

    ctx.save()
    ctx.translate(x, y)
    ctx.scale(en.facing, 1)
    const flash = en.flash > 0

    const artVehicles = artReady('vehicles')
    const artEnemies = artReady('enemies')
    if (en.type === 'heli') {
      const heliRecoil = (en.recoil || 0) * 4
      const heliPitch = en.moving ? -0.08 : Math.sin(world.time * 3 + (en.phase || 0)) * 0.03
      ctx.fillStyle = 'rgba(15, 23, 42, 0.25)'
      ctx.fillRect(-18, GROUND_Y - y - 2, 36, 4)
      ctx.save()
      ctx.translate(-heliRecoil * 0.4, 0)
      ctx.rotate(heliPitch - (en.recoil || 0) * 0.05)
      if (artVehicles) {
        drawArt('vehicles', 1, 0, -46, -64, 92, 69, flash)
        const rw = 26 + Math.abs(Math.sin(world.time * 44)) * 24
        ctx.fillStyle = 'rgba(241, 245, 249, 0.62)'
        ctx.fillRect(-rw, -59, rw * 2, 2)
        ctx.fillStyle = 'rgba(226, 232, 240, 0.45)'
        ctx.fillRect(-rw * 0.65, -61, rw * 1.3, 1.5)
        if (Math.floor(world.time * 32) % 2 === 0) {
          ctx.fillStyle = 'rgba(241, 245, 249, 0.6)'
          ctx.fillRect(-44, -42, 2, 12)
        }
      } else {
        ctx.drawImage(flash ? SPR.heli.flash : SPR.heli.body, -30, -24)
        const rw = 24 + Math.abs(Math.sin(world.time * 38)) * 22
        ctx.fillStyle = 'rgba(241, 245, 249, 0.88)'
        ctx.fillRect(-rw - 4, -27, rw * 2, 3)
      }
      ctx.restore()
    } else if (en.type === 'truck') {
      const engBob = Math.sin(world.time * 26 + (en.phase || 0)) * 1.1
      const driveBob = en.moving ? Math.abs(Math.sin((en.wheelRot || 0) * 1.4)) * 1.6 : 0
      const trRec = (en.recoil || 0) * 5
      ctx.fillStyle = 'rgba(15, 23, 42, 0.4)'
      ctx.fillRect(-36, -2, 72, 4)
      ctx.save()
      ctx.translate(-trRec * 0.45, engBob - driveBob)
      if (en.moving) ctx.rotate(-0.024)
      if (trRec > 0.2) ctx.rotate(-trRec * 0.012)
      if (artVehicles) {
        drawArt('vehicles', 2, 0, -48, -69, 96, 72, flash)
        if (en.moving) {
          const spin = Math.floor((en.wheelRot || 0) * 1.2) % 2
          ctx.fillStyle = 'rgba(203, 213, 225, 0.72)'
          for (const wx of [-24, -6, 12, 28]) {
            ctx.fillRect(wx + (spin ? 1 : -1), -5, 4, 2)
          }
        }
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
      ctx.restore()
    } else {
      if (en.type === 'soldier' && artReady('soldier')) {
        let row = 1
        let col = 0
        if (flash || (en.hitTimer || 0) > 0) {
          row = 1
          col = 2
        } else if ((en.fireAnimTimer || 0) > 0) {
          row = 1
          col = 1
        } else if (en.aimGlint > 0) {
          row = 1
          col = 0
        } else if (en.moving) {
          row = 0
          col = Math.floor(en.anim * 1.1) % 4
        }
        drawArt('soldier', col, row, -27, -54, 54, 54, flash)
      } else if ((en.type === 'grenadier' || en.type === 'shield') && artReady('special')) {
        let row = en.type === 'shield' ? 1 : 0
        let col = 0
        if (en.type === 'grenadier') {
          if ((en.fireAnimTimer || 0) > 0) col = 3
          else if (en.aimGlint > 0) col = 2
          else if (en.moving) col = Math.floor(en.anim * 1.0) % 2
        } else {
          if ((en.fireAnimTimer || 0) > 0 || en.aimGlint > 0) col = 2
          else if (en.moving) col = Math.floor(en.anim * 0.9) % 2
        }
        drawArt('special', col, row, -27, -54, 54, 54, flash)
      } else if (artEnemies) {
        let col = 0
        const firing = (en.fireAnimTimer || 0) > 0
        if (en.type === 'grenadier') col = 2
        else if (en.type === 'shield') col = 3
        else if (firing) col = 1
        const walkBob = en.moving ? Math.abs(Math.sin(en.anim * 1.4)) * 3.5 : 0
        const walkTilt = en.moving ? Math.sin(en.anim * 1.4) * 0.06 : 0
        const fireTilt = firing ? -0.07 : 0
        ctx.save()
        ctx.translate(0, -walkBob)
        ctx.rotate(walkTilt + fireTilt)
        drawArt('enemies', col, 0, -28, -56, 56, 56, flash)
        ctx.restore()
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
      const gx = en.type === 'heli' ? (artVehicles ? 26 : -8) : en.type === 'truck' ? (artVehicles ? 16 : -26) : en.type === 'grenadier' ? -16 : en.type === 'shield' ? 22 : (artReady('soldier') || artEnemies) ? 24 : 16
      const gy = en.type === 'heli' ? -18 : en.type === 'truck' ? (artVehicles ? -56 : -46) : en.type === 'grenadier' ? -36 : en.type === 'shield' ? -22 : (artReady('soldier') || artEnemies) ? -28 : -18
      ctx.fillStyle = 'rgba(254, 240, 138, ' + (0.45 + en.aimGlint * 0.55).toFixed(2) + ')'
      ctx.beginPath()
      ctx.arc(gx, gy, 3 + en.aimGlint * 4, 0, Math.PI * 2)
      ctx.fill()
    }
    // 降落傘空降傘兵傘衣＋中 Boss 血條
    if (en.parachute && en.y < GROUND_Y - 4) {
      ctx.save()
      ctx.scale(en.facing, 1)
      ctx.translate(0, -34)
      ctx.rotate(Math.sin(world.time * 4 + (en.phase || 0)) * 0.1)
      if (artReady('parachuteCanopy')) {
        const pCol = Math.floor(world.time * 5 + (en.phase || 0)) % 2
        drawArt('parachuteCanopy', pCol, 0, -27, -48, 54, 48, false)
      } else {
        ctx.strokeStyle = '#cbd5e1'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.moveTo(-12, -28); ctx.lineTo(-4, -4)
        ctx.moveTo(12, -28); ctx.lineTo(4, -4)
        ctx.stroke()
        ctx.fillStyle = '#e2e8f0'
        ctx.beginPath()
        ctx.arc(0, -28, 14, Math.PI, 0)
        ctx.closePath()
        ctx.fill()
      }
      ctx.restore()
    }
    if (en.isMidBoss && en.maxHp > 0) {
      const bw = 56
      const ratio = Math.max(0, en.hp / en.maxHp)
      ctx.scale(en.facing, 1)
      ctx.fillStyle = '#0f172a'
      ctx.fillRect(-bw / 2 - 1, -76, bw + 2, 7)
      ctx.fillStyle = '#facc15'
      ctx.fillRect(-bw / 2, -75, Math.round(bw * ratio), 5)
      ctx.scale(en.facing, 1)
    }
    ctx.restore()
  }

  // 像素風 Boss 光束蓄力預警：離散像素虛線沿射線行進（不用平滑發光線）
  function drawPixelWarnBeam(x1, y1, x2, y2, progress) {
    const dx = x2 - x1
    const dy = y2 - y1
    const len = Math.hypot(dx, dy) || 1
    const ux = dx / len
    const uy = dy / len
    const pulse = 0.6 + Math.sin(world.time * 42) * 0.4
    const step = 12
    const march = (world.time * 90) % step
    ctx.save()
    for (let d = 4 - march; d < len; d += step) {
      const dd = Math.max(0, d)
      const px = Math.round(x1 + ux * dd)
      const py = Math.round(y1 + uy * dd)
      if (px < -10 || px > W + 10 || py < -10 || py > H + 10) continue
      ctx.fillStyle = 'rgba(8, 25, 48, ' + (0.55 + progress * 0.35).toFixed(2) + ')'
      ctx.fillRect(px - 4, py - 3, 8, 6)
      ctx.fillStyle = 'rgba(125, 211, 252, ' + (0.5 + progress * 0.4 * pulse).toFixed(2) + ')'
      ctx.fillRect(px - 3, py - 2, 6, 4)
      ctx.fillStyle = 'rgba(240, 249, 255, ' + (0.45 + progress * 0.5).toFixed(2) + ')'
      ctx.fillRect(px - 1, py - 1, 2, 2)
    }
    ctx.restore()
  }

  function drawBoss(bs) {
    if (!bs.active || (bs.dead && bs.deathTimer <= 0)) return
    const x = Math.round(bs.x - world.cameraX)
    const y = Math.round(bs.y)
    const flash = bs.flash > 0
    const rec = (bs.recoil || 0) * 8
    const sg = (bs.stagger || 0) * 4

    ctx.save()
    ctx.translate(x + rec * 0.35 + (sg > 0 ? (Math.random() - 0.5) * sg : 0), y + (sg > 0 ? (Math.random() - 0.5) * sg * 0.7 : 0))

    const artBosses = artReady('bosses')
    if (artBosses) {
      // 2x2 Boss 手繪雪碧圖：鐵壁巨獸／巨螯裝甲蟹／沙暴重砲車／赤紅女武神（附加引擎微震、後座傾斜與噴射火焰）
      const col = bs.type === 'hermit' || bs.type === 'gunship' ? 1 : 0
      const row = bs.type === 'scorpion' || bs.type === 'gunship' ? 1 : 0
      const bob = bs.type === 'gunship' ? Math.sin(world.time * 2.6) * 4 : Math.sin(world.time * 24) * 1.1
      const pitch = bs.type === 'gunship' ? Math.cos(bs.hoverT * 1.35) * -0.06 : 0
      ctx.save()
      ctx.translate(0, bob)
      ctx.rotate(pitch + (bs.recoil || 0) * 0.045)
      if (bs.type === 'gunship') {
        const fl = 14 + Math.abs(Math.sin(world.time * 32)) * 12
        ctx.fillStyle = '#f97316'
        ctx.fillRect(-52, -4, 18, fl)
        ctx.fillRect(34, -4, 18, fl)
        ctx.fillStyle = '#fef08a'
        ctx.fillRect(-48, -4, 10, fl * 0.6)
        ctx.fillRect(38, -4, 10, fl * 0.6)
      }
      drawArt('bosses', col, row, -92, -136, 184, 136, flash)
      ctx.restore()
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

    // 高對比攻擊蓄力預警：位置與實際出招共用 bossMuzzle，畫在真正會開火的槍口（落石／過熱不畫）
    // 統一走 AI 像素特效雪碧圖＋離散像素虛線，和 16-bit 手繪風格一致
    if (bs.telegraph > 0 && !bs.dead) {
      const pulse = 0.6 + Math.sin(world.time * 42) * 0.4
      const na = bs.nextAttack
      const artFx = artReady('bossfx')
      if (na === 3) {
        const mz = bossMuzzle(bs, 3)
        const isGun = bs.type === 'gunship'
        const ex = isGun ? mz.x - 420 : mz.x - 560
        const ey = isGun ? mz.y + 274 : mz.y
        drawPixelWarnBeam(mz.x, mz.y, ex, ey, bs.telegraph)
        if (artFx) {
          const sz = Math.round(24 + bs.telegraph * 26 + pulse * 4)
          ctx.save()
          ctx.imageSmoothingEnabled = false
          // 青藍蓄力球（col 1, row 1）
          ctx.drawImage(ART['bossfx'].img, 48, 48, 48, 48, Math.round(mz.x - sz / 2), Math.round(mz.y - sz / 2), sz, sz)
          ctx.restore()
        } else {
          ctx.fillStyle = '#0c4a6e'
          ctx.fillRect(Math.round(mz.x - 10), Math.round(mz.y - 10), 20, 20)
          ctx.fillStyle = '#38bdf8'
          ctx.fillRect(Math.round(mz.x - 7), Math.round(mz.y - 7), 14, 14)
          ctx.fillStyle = '#ffffff'
          ctx.fillRect(Math.round(mz.x - 3), Math.round(mz.y - 3), 6, 6)
        }
      } else if (na >= 0 && na <= 2) {
        const mz = bossMuzzle(bs, na)
        if (artFx) {
          const sz = Math.round(20 + bs.telegraph * 28 + pulse * 5)
          ctx.save()
          ctx.imageSmoothingEnabled = false
          // 橘黃蓄力球（col 0, row 1）
          ctx.drawImage(ART['bossfx'].img, 0, 48, 48, 48, Math.round(mz.x - sz / 2), Math.round(mz.y - sz / 2), sz, sz)
          ctx.restore()
        } else {
          ctx.fillStyle = '#7c2d12'
          ctx.fillRect(Math.round(mz.x - 8), Math.round(mz.y - 8), 16, 16)
          ctx.fillStyle = '#fb923c'
          ctx.fillRect(Math.round(mz.x - 5), Math.round(mz.y - 5), 10, 10)
          ctx.fillStyle = '#fff7ed'
          ctx.fillRect(Math.round(mz.x - 2), Math.round(mz.y - 2), 4, 4)
        }
      }
    }
    ctx.restore()
  }

  function render() {
    if (!world) {
      // 大廳：4 場景封面照輪播（4 角色同框＋場景前景外框）＋底部選人卡＋隊員卡＋倒數
      const now = performance.now()
      const rs = roomState && roomState.stageId && STAGES[roomState.stageId] ? roomState.stageId : ''
      if (rs && rs !== lastLobbyRoomStage) {
        if (lastLobbyRoomStage && rs !== selectedStageId) {
          selectedStageId = rs
          lobbyStageManual = true
        }
        lastLobbyRoomStage = rs
      }
      let previewId
      if (lobbyStageManual && STAGES[selectedStageId]) {
        previewId = selectedStageId
      } else {
        const elapsed = Math.max(0, now - lobbyCoverAt)
        if (elapsed >= LOBBY_COVER_MS) {
          const steps = Math.floor(elapsed / LOBBY_COVER_MS)
          lobbyCoverIdx = (lobbyCoverIdx + steps) % LOBBY_STAGE_ORDER.length
          lobbyCoverAt += steps * LOBBY_COVER_MS
        }
        previewId = LOBBY_STAGE_ORDER[lobbyCoverIdx % LOBBY_STAGE_ORDER.length]
      }
      if (previewId !== lobbyShownStage) {
        lobbyPrevStage = lobbyShownStage
        lobbyShownStage = previewId
        lobbySwitchAt = now
      }
      const fade = Math.min(1, Math.max(0, (now - lobbySwitchAt) / 420))
      const drawLobbyArt = (stageId, alpha) => {
        if (!stageId || alpha <= 0) return
        const st = STAGES[stageId] || STAGES.jungle
        ctx.save()
        ctx.globalAlpha = alpha
        if (!drawArt('cover_' + stageId, 0, 0, 0, 0, W, H, false)) {
          drawBackground(st, 0)
          ctx.fillStyle = 'rgba(0,0,0,0.35)'
          ctx.fillRect(0, 0, W, H)
        }
        ctx.restore()
      }
      drawLobbyArt(lobbyPrevStage, 1)
      drawLobbyArt(previewId, fade)
      // 場景前景外框（fge_*）蓋在封面照上，形成各關卡專屬畫框
      // 外框放大居中（TUNE.lobbyFrame）：左右前景被推出畫面邊緣，中央表演露出更多
      const drawLobbyFrame = (stageId, alpha) => {
        if (!stageId || alpha <= 0) return
        const fs = TUNE.lobbyFrame || 1.3
        const fw = Math.round(W * fs)
        const fh = Math.round(H * fs)
        const fx = Math.round((W - fw) / 2)
        const fy = Math.round((H - fh) / 2)
        ctx.save()
        ctx.globalAlpha = alpha
        if (!drawArt('fge_' + stageId, 0, 0, fx, fy, fw, fh, false)) {
          drawArt('fg_' + stageId, 0, 0, fx, fy, fw, fh, false)
        }
        ctx.restore()
      }
      drawLobbyFrame(lobbyPrevStage, 1)
      drawLobbyFrame(previewId, fade)

      // 上下暗角讓標題／卡片文字清晰
      let lg = ctx.createLinearGradient(0, 0, 0, 96)
      lg.addColorStop(0, 'rgba(2,6,23,0.74)')
      lg.addColorStop(1, 'rgba(2,6,23,0)')
      ctx.fillStyle = lg
      ctx.fillRect(0, 0, W, 96)
      lg = ctx.createLinearGradient(0, 232, 0, H)
      lg.addColorStop(0, 'rgba(2,6,23,0)')
      lg.addColorStop(1, 'rgba(2,6,23,0.9)')
      ctx.fillStyle = lg
      ctx.fillRect(0, 232, W, H - 232)

      const previewSt = STAGES[previewId] || STAGES.jungle
      const lobbyPlayers = roomState && roomState.status !== 'playing' ? Object.values(roomState.players || {}).sort((a, b) => a.slot - b.slot) : []
      const meUid = (api.getMe ? api.getMe() : { uid: 'local' }).uid
      const meIn = lobbyPlayers.find((pl) => pl.uid === meUid)
      const myPick = meIn ? charOf(meIn) : selectedChar

      // 頂部：隊員卡（代表色＋角色＋準備狀態）
      if (lobbyPlayers.length) {
        const cw = 132
        const x0 = W / 2 - (lobbyPlayers.length * (cw + 8) - 8) / 2
        lobbyPlayers.forEach((pl, i) => {
          const sm = SLOT_META[pl.slot] || SLOT_META[0]
          const cm = CHAR_META[charOf(pl)]
          const cx = x0 + i * (cw + 8)
          const cy = 8
          ctx.fillStyle = 'rgba(15, 23, 42, 0.85)'
          ctx.fillRect(cx, cy, cw, 44)
          ctx.fillStyle = sm.color
          ctx.fillRect(cx, cy, 4, 44)
          if (artReady(cm.artKey)) drawArt(cm.artKey, 0, 1, cx + 6, cy + 2, 40, 40, false)
          ctx.textAlign = 'left'
          ctx.font = 'bold 11px monospace'
          ctx.fillStyle = sm.color
          ctx.fillText(sm.tag + ' ' + cm.name, cx + 48, cy + 14)
          ctx.font = 'bold 10px sans-serif'
          ctx.fillStyle = '#e2e8f0'
          ctx.fillText(String(pl.name || '').slice(0, 8), cx + 48, cy + 27)
          ctx.fillStyle = pl.ready ? '#4ade80' : '#94a3b8'
          ctx.fillText(pl.uid === roomState.hostUid ? '👑 房主' : pl.ready ? '✔ 準備好了' : '… 尚未準備', cx + 48, cy + 40)
        })
      } else {
        ctx.textAlign = 'center'
        ctx.font = '900 26px monospace'
        ctx.lineWidth = 4
        ctx.strokeStyle = 'rgba(2,6,23,0.85)'
        ctx.strokeText('IRON SQUAD 鋼鐵突擊', W / 2, 36)
        ctx.fillStyle = '#facc15'
        ctx.fillText('IRON SQUAD 鋼鐵突擊', W / 2, 36)
        ctx.lineWidth = 1
      }
      // 場景說明＋輪播圓點（點封面任處可切換場景）
      const capY = lobbyPlayers.length ? 66 : 58
      ctx.textAlign = 'left'
      ctx.font = 'bold 12px sans-serif'
      const capText = previewSt.name + '・BOSS：' + previewSt.bossName
      const pillW = Math.round(ctx.measureText(capText).width + 74)
      const pillX = Math.round(W / 2 - pillW / 2)
      const pillY = capY - 13
      ctx.fillStyle = 'rgba(2,6,23,0.74)'
      ctx.fillRect(pillX, pillY, pillW, 22)
      ctx.strokeStyle = 'rgba(148,163,184,0.55)'
      ctx.lineWidth = 1
      ctx.strokeRect(pillX + 0.5, pillY + 0.5, pillW - 1, 21)
      ctx.fillStyle = '#bae6fd'
      ctx.fillText(capText, pillX + 12, capY + 2)
      for (let i = 0; i < LOBBY_STAGE_ORDER.length; i++) {
        const on = LOBBY_STAGE_ORDER[i] === previewId
        const dx = pillX + pillW - 12 - (LOBBY_STAGE_ORDER.length - 1 - i) * 11
        ctx.beginPath()
        ctx.arc(dx, capY - 2, on ? 3.6 : 2.4, 0, Math.PI * 2)
        ctx.fillStyle = on ? '#facc15' : '#64748b'
        ctx.fill()
      }
      ctx.textAlign = 'center'
      ctx.font = '900 13px sans-serif'
      ctx.lineWidth = 3
      ctx.strokeStyle = 'rgba(2,6,23,0.85)'
      const promptText = '▼ 選擇角色 SELECT YOUR SOLDIER ▼'
      ctx.strokeText(promptText, W / 2, capY + 30)
      ctx.fillStyle = '#facc15'
      ctx.fillText(promptText, W / 2, capY + 30)
      ctx.lineWidth = 1

      // 角色卡（底部橫排）
      const rects = charCardRects()
      rects.forEach((rc, c) => {
        const cm = CHAR_META[c]
        const picked = c === myPick
        const pulse = picked ? 0.5 + 0.5 * Math.sin(performance.now() / 180) : 0
        ctx.fillStyle = picked ? 'rgba(66, 32, 6, 0.9)' : 'rgba(15, 23, 42, 0.86)'
        ctx.fillRect(rc.x, rc.y, rc.w, rc.h)
        ctx.lineWidth = picked ? 3 : 1.5
        ctx.strokeStyle = picked ? 'rgba(250, 204, 21, ' + (0.7 + pulse * 0.3).toFixed(2) + ')' : 'rgba(148, 163, 184, 0.65)'
        ctx.strokeRect(rc.x + 0.5, rc.y + 0.5, rc.w - 1, rc.h - 1)
        const portrait = 48
        const bob = picked ? Math.sin(performance.now() / 220) * 1.5 : 0
        if (artReady(cm.artKey)) {
          drawArt(cm.artKey, 0, picked ? 0 : 1, rc.x + 5, rc.y + 5 + bob, portrait, portrait, false)
        }
        ctx.textAlign = 'left'
        ctx.font = '900 14px sans-serif'
        ctx.fillStyle = picked ? '#facc15' : '#f1f5f9'
        ctx.fillText(cm.name, rc.x + 58, rc.y + 24)
        ctx.font = 'bold 8px sans-serif'
        ctx.fillStyle = '#94a3b8'
        ctx.fillText(cm.trait, rc.x + 58, rc.y + 39, rc.w - 63)
        // 選了這個角色的隊員（代表色徽章）
        const takers = lobbyPlayers.filter((pl) => charOf(pl) === c)
        takers.forEach((pl, k) => {
          const sm = SLOT_META[pl.slot] || SLOT_META[0]
          const dx = rc.x + rc.w - 22 - k * 20
          ctx.fillStyle = sm.color
          ctx.fillRect(dx, rc.y + 5, 18, 11)
          ctx.textAlign = 'center'
          ctx.fillStyle = '#0f172a'
          ctx.font = 'bold 8px monospace'
          ctx.fillText(sm.tag, dx + 9, rc.y + 13.5)
        })
      })

      const cdLeft = countdownLeftMs()
      if (cdLeft > 0 || (roomState && roomState.launchAt && roomState.status !== 'playing')) {
        const n = Math.max(1, Math.ceil(cdLeft / 1000))
        const frac = (cdLeft % 1000) / 1000
        ctx.fillStyle = 'rgba(0,0,0,0.62)'
        ctx.fillRect(0, H / 2 - 36, W, 84)
        ctx.font = 'bold 12px sans-serif'
        ctx.fillStyle = '#e2e8f0'
        ctx.fillText('小隊即將空降…', W / 2, H / 2 - 16)
        ctx.font = '900 ' + Math.round(40 + frac * 16) + 'px monospace'
        ctx.fillStyle = '#facc15'
        ctx.fillText(cdLeft > 0 ? String(n) : 'GO!', W / 2, H / 2 + 34)
      } else {
        ctx.textAlign = 'center'
        ctx.fillStyle = '#e2e8f0'
        ctx.font = 'bold 10px sans-serif'
        const hint = meIn
          ? (meIn.uid === roomState.hostUid ? '點角色換人・點封面換場景・全員準備或按「🚀 開始任務」出擊' : '點角色換人・點封面換場景・按「✋ 準備好了」等待出擊')
          : '點角色選人・點封面切換場景 →「🙋 加入小隊」或「🚀 直接出擊」'
        ctx.lineWidth = 3
        ctx.strokeStyle = 'rgba(2,6,23,0.9)'
        ctx.strokeText(hint, W / 2, 285)
        ctx.fillText(hint, W / 2, 285)
        ctx.lineWidth = 1
      }
      return
    }

    ctx.save()
    if (world.shake > 0.5 && !(api.reducedMotion && api.reducedMotion())) {
      ctx.translate((Math.random() - 0.5) * world.shake, (Math.random() - 0.5) * world.shake)
    }

    drawBackground(world.stage, world.cameraX)

    // 關卡主題化平台與階梯實心高台（優先使用手繪 Neo Geo 地形質感表）
    const sid = world.stage.id
    const artProps = artReady('props')
    for (const pl of world.platforms) {
      const px = Math.round(pl.x - world.cameraX)
      if (px + pl.w < -20 || px > W + 20) continue
      if (pl.kind === 'tower') {
        if (pl.destroyed && (pl.collapseT || 0) <= 0) continue
        const dropOff = pl.destroyed ? Math.pow(1 - (pl.collapseT / 0.55), 2) * 90 : 0
        const sx = pl.shake > 0 ? Math.round((Math.random() - 0.5) * 5) : 0
        const ty = Math.round(pl.y + dropOff)
        const legH = Math.max(0, GROUND_Y - ty)
        ctx.save()
        if (pl.destroyed) ctx.globalAlpha = Math.max(0, pl.collapseT / 0.55)
        ctx.translate(sx, 0)
        if (artReady('tower')) {
          const tCol = pl.destroyed ? 2 : pl.hp <= pl.maxHp * 0.5 ? 1 : 0
          const drawW = 196
          const drawH = 182
          const drawX = Math.round(px + (pl.w - drawW) * 0.5)
          const drawY = pl.destroyed ? GROUND_Y - drawH : pl.y - 64
          ctx.beginPath()
          ctx.rect(drawX, 0, drawW, GROUND_Y + 4)
          ctx.clip()
          drawArt('tower', tCol, 0, drawX, drawY, drawW, drawH, pl.flash > 0)
        } else {
          // 金屬／木桁架支撐柱與交叉斜撐（未載入貼圖時退回程序化）
          ctx.fillStyle = pl.flash > 0 ? '#fef08a' : '#334155'
          ctx.fillRect(px + 10, ty + 10, 10, legH)
          ctx.fillRect(px + pl.w - 20, ty + 10, 10, legH)
          ctx.fillStyle = '#1e293b'
          ctx.fillRect(px + 12, ty + 10, 4, legH)
          ctx.fillRect(px + pl.w - 18, ty + 10, 4, legH)
          ctx.strokeStyle = pl.flash > 0 ? '#fde047' : '#475569'
          ctx.lineWidth = 4
          ctx.beginPath()
          ctx.moveTo(px + 16, ty + 16); ctx.lineTo(px + pl.w - 16, GROUND_Y - 6)
          ctx.moveTo(px + pl.w - 16, ty + 16); ctx.lineTo(px + 16, GROUND_Y - 6)
          ctx.stroke()
          ctx.fillStyle = pl.flash > 0 ? '#fff7ed' : '#78350f'
          ctx.fillRect(px, ty, pl.w, 12)
          ctx.fillStyle = pl.flash > 0 ? '#fde047' : '#b45309'
          ctx.fillRect(px, ty, pl.w, 4)
          ctx.fillStyle = '#0f172a'
          for (let bx = px + 14; bx < px + pl.w - 8; bx += 22) ctx.fillRect(bx, ty, 2, 12)
          if (pl.hp <= pl.maxHp * 0.5 && !pl.destroyed) {
            ctx.fillStyle = 'rgba(15, 23, 42, 0.55)'
            ctx.fillRect(px + 28, ty + 2, 16, 4)
            ctx.fillRect(px + 68, ty + 5, 18, 3)
          }
        }
        ctx.restore()
      } else if (pl.kind === 'terrace') {
        const wallH = Math.max(0, GROUND_Y - pl.y)
        if (artProps) {
          const ap = ART.props
          ctx.save()
          ctx.beginPath()
          ctx.rect(px, pl.y, pl.w, wallH)
          ctx.clip()
          // 依平台寬度均分整數格，避免雪碧圖在平台尾端被切半
          const tN = Math.max(1, Math.round(pl.w / 128))
          const tW = pl.w / tN
          for (let ti = 0; ti < tN; ti++) {
            ctx.drawImage(ap.img, 1 * ap.cw, 0, ap.cw, ap.ch, px + ti * tW, pl.y, tW + 0.5, Math.max(64, wallH))
          }
          if (sid === 'beach') {
            ctx.fillStyle = 'rgba(224, 179, 107, 0.28)'
            ctx.fillRect(px, pl.y, pl.w, wallH)
          } else if (sid === 'desert') {
            ctx.fillStyle = 'rgba(194, 65, 12, 0.26)'
            ctx.fillRect(px, pl.y, pl.w, wallH)
          } else if (sid === 'citadel') {
            ctx.fillStyle = 'rgba(30, 41, 59, 0.36)'
            ctx.fillRect(px, pl.y, pl.w, wallH)
          }
          ctx.restore()
        } else {
          ctx.fillStyle = world.stage.groundDark
          ctx.fillRect(px, pl.y + 4, pl.w, wallH - 4)
          ctx.fillStyle = world.stage.groundBody
          ctx.fillRect(px + 2, pl.y + 6, pl.w - 4, Math.max(0, wallH - 8))
          ctx.fillStyle = 'rgba(0, 0, 0, 0.2)'
          for (let bx = px + 8; bx < px + pl.w - 14; bx += 26) {
            for (let by = pl.y + 14; by < GROUND_Y - 8; by += 18) {
              ctx.fillRect(bx, by, 16, 8)
            }
          }
          ctx.fillStyle = '#0f172a'
          ctx.fillRect(px - 1, pl.y - 1, pl.w + 2, 8)
          ctx.fillStyle = world.stage.groundTop
          ctx.fillRect(px, pl.y, pl.w, 7)
          ctx.fillStyle = world.stage.groundTopLight
          ctx.fillRect(px, pl.y, pl.w, 2)
        }
      } else if (artProps) {
        const ap = ART.props
        const pCol = sid === 'beach' || sid === 'citadel' ? 1 : 0
        const dy = pCol === 1 ? pl.y - 21 : pl.y - 18
        const clipTop = pCol === 1 ? pl.y - 21 : pl.y - 18
        const clipH = pCol === 1 ? 48 : 38
        ctx.save()
        ctx.beginPath()
        ctx.rect(px, clipTop, pl.w, clipH)
        ctx.clip()
        const tN = Math.max(1, Math.round(pl.w / 128))
        const tW = pl.w / tN
        for (let ti = 0; ti < tN; ti++) {
          ctx.drawImage(ap.img, pCol * ap.cw, 1 * ap.ch, ap.cw, ap.ch, px + ti * tW, dy, tW + 0.5, 46)
        }
        ctx.restore()
      } else if (sid === 'jungle') {
        // 叢林原木吊橋＋垂掛藤蔓
        ctx.fillStyle = '#0f172a'
        ctx.fillRect(px - 1, pl.y - 1, pl.w + 2, pl.h + 2)
        ctx.fillStyle = '#78350f'
        ctx.fillRect(px, pl.y, pl.w, pl.h)
        ctx.fillStyle = '#b45309'
        ctx.fillRect(px, pl.y, pl.w, 4)
        ctx.fillStyle = '#451a03'
        for (let bx = px + 14; bx < px + pl.w - 4; bx += 18) ctx.fillRect(bx, pl.y, 2, pl.h)
        ctx.fillStyle = '#4d7c0f'
        for (let vx = px + 10; vx < px + pl.w - 10; vx += 34) {
          ctx.fillRect(vx, pl.y + pl.h, 3, 7 + (vx % 5))
        }
      } else if (sid === 'beach') {
        // 搶灘沙包棧橋＋漂流木板
        ctx.fillStyle = '#0f172a'
        ctx.fillRect(px - 1, pl.y - 1, pl.w + 2, pl.h + 2)
        ctx.fillStyle = '#92400e'
        ctx.fillRect(px, pl.y, pl.w, 5)
        ctx.fillStyle = '#65a30d'
        for (let sx = px + 2; sx < px + pl.w - 16; sx += 20) {
          ctx.fillRect(sx, pl.y + 5, 18, 8)
          ctx.fillStyle = '#84cc16'
          ctx.fillRect(sx + 2, pl.y + 6, 12, 2)
          ctx.fillStyle = '#65a30d'
        }
      } else if (sid === 'desert') {
        // 沙漠礦坑木桁架
        ctx.fillStyle = '#0f172a'
        ctx.fillRect(px - 1, pl.y - 1, pl.w + 2, pl.h + 2)
        ctx.fillStyle = '#9a3412'
        ctx.fillRect(px, pl.y, pl.w, pl.h)
        ctx.fillStyle = '#d97706'
        ctx.fillRect(px, pl.y, pl.w, 3)
        ctx.fillStyle = '#431407'
        for (let bx = px + 8; bx < px + pl.w - 8; bx += 22) ctx.fillRect(bx, pl.y + 5, 4, 8)
      } else {
        // 要塞鉚釘鐵橋
        ctx.fillStyle = '#0f172a'
        ctx.fillRect(px - 1, pl.y - 1, pl.w + 2, pl.h + 2)
        ctx.fillStyle = '#475569'
        ctx.fillRect(px, pl.y, pl.w, pl.h)
        ctx.fillStyle = '#94a3b8'
        ctx.fillRect(px, pl.y, pl.w, 3)
        ctx.fillStyle = '#f59e0b'
        for (let gx = px + 6; gx < px + pl.w - 8; gx += 18) ctx.fillRect(gx, pl.y + 6, 4, 3)
      }
    }

    function getWaterShorePoints(wx, w, topY, expandX, expandY, seed) {
      const steps = 24
      const leftX = wx - expandX
      const rightX = wx + w + expandX
      const span = Math.max(20, rightX - leftX)
      const peakH = H - (topY - expandY)
      const pts = []
      for (let i = 0; i <= steps; i++) {
        const t = i / steps
        const env = Math.pow(Math.sin(t * Math.PI), 0.52)
        const undul = (Math.sin(t * Math.PI * 3 + seed) * 5 + Math.sin(t * Math.PI * 7 + seed * 1.7) * 2.5) * Math.sin(t * Math.PI)
        const px = Math.round((leftX + t * span) / 2) * 2
        const py = Math.round((H - env * peakH + undul) / 2) * 2
        pts.push({ x: px, y: Math.min(H + 2, py) })
      }
      return { pts, leftX: pts[0].x, rightX: pts[pts.length - 1].x }
    }

    function traceWaterPath(shore) {
      ctx.beginPath()
      ctx.moveTo(shore.leftX, H + 2)
      for (let i = 0; i < shore.pts.length; i++) {
        ctx.lineTo(shore.pts[i].x, shore.pts[i].y)
      }
      ctx.lineTo(shore.rightX, H + 2)
      ctx.closePath()
    }

    // 微俯角有機淺水灣底層（無銳角、四層像素漸層岸線＋動態拍岸白沫）
    if (world.waterZones) {
      for (const wz of world.waterZones) {
        const wx = Math.round(wz.x - world.cameraX)
        if (wx + wz.w < -40 || wx > W + 40) continue
        const topY = GROUND_Y - 7
        const seed = wz.x * 0.013

        // 第 1 層：岸邊濕潤泥沙暈染
        const haloShore = getWaterShorePoints(wx, wz.w, topY, 18, 7, seed)
        ctx.save()
        traceWaterPath(haloShore)
        ctx.fillStyle = sid === 'beach' ? 'rgba(138, 98, 52, 0.42)' : 'rgba(24, 20, 16, 0.44)'
        ctx.fill()
        ctx.restore()

        // 第 2 層：淺灘半透明水緣（讓底下泥沙隱約透出）
        const rimShore = getWaterShorePoints(wx, wz.w, topY, 8, 2, seed)
        ctx.save()
        traceWaterPath(rimShore)
        ctx.fillStyle = sid === 'beach' ? 'rgba(56, 189, 248, 0.34)' : 'rgba(20, 148, 166, 0.38)'
        ctx.fill()
        ctx.restore()

        // 第 3 層：內側深水核心＋貼圖（無生硬邊框）
        const coreShore = getWaterShorePoints(wx, wz.w, topY, -8, -6, seed)
        const wg = ctx.createLinearGradient(0, topY, 0, H)
        wg.addColorStop(0, 'rgba(56, 189, 248, 0.56)')
        wg.addColorStop(0.35, 'rgba(14, 116, 144, 0.78)')
        wg.addColorStop(1, 'rgba(12, 74, 110, 0.90)')

        ctx.save()
        traceWaterPath(coreShore)
        ctx.fillStyle = wg
        ctx.fill()
        ctx.clip()
        if (artProps) {
          const ap = ART.props
          const wShift = (world.time * 24) % 128
          ctx.globalAlpha = 0.78
          for (let tx = coreShore.leftX - wShift; tx < coreShore.rightX + 128; tx += 128) {
            ctx.drawImage(ap.img, 0, 0, ap.cw, ap.ch, Math.round(tx), topY - 4, 128, H - topY + 6)
          }
          ctx.globalAlpha = 1
          ctx.fillStyle = 'rgba(14, 116, 144, 0.14)'
          ctx.fillRect(coreShore.leftX, topY - 4, coreShore.rightX - coreShore.leftX, H - topY + 6)
        } else {
          ctx.fillStyle = 'rgba(224, 242, 254, 0.36)'
          const flow = (world.time * 28) % 36
          for (let wy = topY + 6; wy < H; wy += 11) {
            for (let rx = coreShore.leftX + flow; rx < coreShore.rightX; rx += 36) {
              ctx.fillRect(Math.round(rx), wy, 16, 2)
            }
          }
        }
        ctx.restore()

        // 第 4 層：自然苔石岸邊微粒與不規則水緣反光（移除生硬行進白條）
        for (let i = 1; i < rimShore.pts.length - 1; i++) {
          const pt = rimShore.pts[i]
          if (i % 2 === 0) {
            ctx.fillStyle = 'rgba(18, 32, 22, 0.36)'
            ctx.fillRect(pt.x - 3, pt.y - 1, 5, 2)
          }
          if (i % 3 === 1) {
            const glintShift = Math.round(Math.sin(world.time * 2.2 + seed + i * 1.1))
            ctx.fillStyle = 'rgba(186, 230, 253, 0.22)'
            ctx.fillRect(pt.x - 2 + glintShift, pt.y + 1, 4, 1)
          }
        }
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

    // 牢籠（在已平移到 POW 腳底的座標系內繪製）
    function drawCage(pow) {
      const sid = world.stage.id
      const pal = sid === 'jungle'
        ? { bar: '#a16207', hi: '#d6b26e', frame: '#713f12', rope: '#84cc16' }
        : sid === 'desert'
          ? { bar: '#78716c', hi: '#d6d3d1', frame: '#44403c', rope: '#b45309' }
          : { bar: '#475569', hi: '#cbd5e1', frame: '#1e293b', rope: '#64748b' }
      const shake = pow.cageShake > 0 ? Math.sin(world.time * 90) * 1.6 : 0
      const dmgRatio = 1 - pow.cageHp / CAGE_HP
      if (artReady('cages')) {
        const cCol = sid === 'jungle' ? 0 : sid === 'desert' ? 1 : sid === 'beach' ? 3 : 2
        const cRow = dmgRatio >= 0.5 ? 1 : 0
        ctx.save()
        ctx.translate(shake, 0)
        // 半透明讓籠內俘虜透出；受擊閃白時全不透明
        ctx.globalAlpha = pow.cageFlash > 0 ? 1 : 0.85
        drawArt('cages', cCol, cRow, -26, -65, 52, 65, pow.cageFlash > 0)
        ctx.restore()
        return
      }
      const cw = 34
      const ch = 46
      ctx.save()
      ctx.translate(shake, 0)
      const flash = pow.cageFlash > 0
      // 頂與底框
      ctx.fillStyle = flash ? '#ffffff' : pal.frame
      ctx.fillRect(-cw / 2 - 2, -ch - 3, cw + 4, 5)
      ctx.fillRect(-cw / 2 - 2, -3, cw + 4, 4)
      // 直條（受損後歪斜）
      for (let i = 0; i < 6; i++) {
        const bx = -cw / 2 + 2 + i * ((cw - 4) / 5)
        const lean = dmgRatio > 0.4 && i % 2 === 1 ? (i - 2.5) * dmgRatio * 1.6 : 0
        ctx.fillStyle = flash ? '#ffffff' : pal.bar
        ctx.save()
        ctx.translate(bx, -ch + 2)
        ctx.rotate(lean * 0.05)
        ctx.fillRect(-1.5, 0, 3, ch - 4)
        ctx.fillStyle = pal.hi
        ctx.fillRect(-1.5, 0, 1, ch - 4)
        ctx.restore()
      }
      // 中段綁繩
      ctx.fillStyle = pal.rope
      ctx.fillRect(-cw / 2, -ch * 0.55, cw, 2)
      ctx.restore()
    }

    // 戰俘 POW 精靈（綁縛 → 敬禮 → 掏寶 → 狂奔）
    for (const pow of world.pows) {
      const px = Math.round(pow.x - world.cameraX)
      if (px < -40 || px > W + 40) continue
      const runBob = pow.fleeing ? Math.abs(Math.sin(pow.anim)) * 3 : 0
      // 敬禮中小慶祝彈跳（saluteTimer 每位俘虜不同，節奏自然錯開）
      const saluteBob = !pow.tied && pow.saluteTimer > 0 ? Math.abs(Math.sin(pow.saluteTimer * 14)) * 2 : 0
      ctx.save()
      ctx.translate(px, Math.round(pow.y - runBob - saluteBob))
      ctx.fillStyle = 'rgba(15, 23, 42, 0.34)'
      ctx.beginPath()
      ctx.ellipse(0, runBob + saluteBob, 10, 3, 0, 0, Math.PI * 2)
      ctx.fill()
      const POW_SZ = [36, 45, 46, 45]
      let powSz = POW_SZ[0]
      // 籠內俘虜墊到牢籠底座上，不被底座吃掉下半身
      const inCageNow = pow.caged && pow.tied && pow.cageHp > 0
      const cageLift = inCageNow && artReady('cages') ? CAGE_BASE_LIFT[world.stage.id] || 0 : 0
      ctx.save()
      ctx.translate(0, -cageLift)
      if (artReady('enemies')) {
        let col = 0
        if (!pow.tied) {
          if (pow.saluteTimer > 0) col = 1
          else col = 2 + (Math.floor(pow.anim * 0.9) % 2)
        }
        powSz = POW_SZ[col]
        drawArt('enemies', col, 1, -powSz / 2, -powSz, powSz, powSz, false)
      } else {
        let pspr = SPR.pow.tied
        if (!pow.tied) {
          if (pow.saluteTimer > 0) pspr = SPR.pow.salute
          else pspr = Math.floor(pow.anim * 0.9) % 2 === 0 ? SPR.pow.run1 : SPR.pow.run2
        }
        ctx.drawImage(pspr, -16, -30)
      }
      ctx.restore()
      if (inCageNow) drawCage(pow)
      if (pow.tied) {
        const powLabelY = artReady('enemies') ? -(powSz + 3) - (pow.caged && pow.cageHp > 0 ? 6 : 0) : -34
        const nearPow = Math.abs(world.player.x - pow.x) < 110
        const inCage = pow.caged && pow.cageHp > 0
        const powTag = inCage ? (nearPow ? '牢籠 POW [射擊打破]' : '牢籠 POW') : nearPow ? 'POW [F小刀]' : 'POW'
        ctx.fillStyle = '#0f172a'
        ctx.font = 'bold 9px monospace'
        ctx.textAlign = 'center'
        ctx.fillText(powTag, 1, powLabelY + 1)
        ctx.fillStyle = nearPow ? '#fde047' : '#4ade80'
        ctx.fillText(powTag, 0, powLabelY)
      }
      ctx.restore()
    }

    // 隱藏射擊互動點（微閃石碑／晶簇）、M3 沙漠地雷、M2 艦砲預警圈、M4 探照燈與空投傘包
    if (world.secrets) {
      for (const sc of world.secrets) {
        if (sc.found) continue
        const sx = Math.round(sc.x - world.cameraX)
        if (sx < -20 || sx > W + 20) continue
        const pulse = 0.4 + Math.abs(Math.sin(world.time * 4 + sc.x)) * 0.6
        ctx.fillStyle = sc.flash > 0 ? '#ffffff' : 'rgba(253, 224, 71, ' + (0.45 * pulse).toFixed(2) + ')'
        ctx.fillRect(sx - 4, sc.y - 4, 8, 8)
        ctx.fillStyle = 'rgba(255, 255, 255, ' + (0.75 * pulse).toFixed(2) + ')'
        ctx.fillRect(sx - 1, sc.y - 7, 2, 14)
        ctx.fillRect(sx - 7, sc.y - 1, 14, 2)
      }
    }
    if (world.mines) {
      for (const mn of world.mines) {
        if (!mn.armed) continue
        const mx = Math.round(mn.x - world.cameraX)
        if (mx < -20 || mx > W + 20) continue
        if (artReady('gimmickProps')) {
          drawArt('gimmickProps', 2, 2, mx - 12, mn.y - 22, 24, 24, false)
          if (Math.floor(world.time * 6 + mn.x) % 2 === 0) {
            ctx.fillStyle = 'rgba(239, 68, 68, 0.7)'
            ctx.fillRect(mx - 2, mn.y - 12, 4, 2)
          }
        } else {
          ctx.fillStyle = '#0f172a'
          ctx.fillRect(mx - 8, mn.y - 4, 16, 4)
          ctx.fillStyle = '#475569'
          ctx.fillRect(mx - 6, mn.y - 6, 12, 3)
          if (Math.floor(world.time * 6 + mn.x) % 2 === 0) {
            ctx.fillStyle = '#ef4444'
            ctx.fillRect(mx - 2, mn.y - 8, 4, 3)
          }
        }
      }
    }
    if (world.oilWells) {
      for (const ow of world.oilWells) {
        const ox = Math.round(ow.x - world.cameraX)
        if (ox < -70 || ox > W + 70) continue
        const artWell = artReady('gimmickOilWell')
        const phase = (world.time + ow.cycle) % 3.2
        const simmering = !ow.destroyed && phase >= 1.15 && phase < 1.7
        const erupting = !ow.destroyed && phase >= 1.7
        const igniting = !ow.destroyed && phase >= 1.7 && phase < 1.88
        const joltX = ow.flash > 0 ? Math.sin(world.time * 60) * 2.5 : simmering ? Math.sin(world.time * 42) * ((phase - 1.15) / 0.55) * 2.2 : erupting ? Math.sin(world.time * 36) * 1.2 : 0

        ctx.save()
        if (artWell) {
          // 1. 地面滲油池（R1C3）
          drawArt('gimmickOilWell', 3, 1, ox - 44, ow.y - 44, 88, 44, false)

          if (ow.destroyed) {
            const cRatio = ow.collapseT > 0 ? Math.min(1, ow.collapseT / 0.22) : 0
            ctx.save()
            ctx.translate(ox, ow.y + 4)
            ctx.scale(1 + cRatio * 0.14, 1 - cRatio * 0.45)
            drawArt('gimmickOilWell', 2, 0, -52, -112, 104, 112, false)
            ctx.restore()
          } else {
            // 2. 噴發油火柱（在井塔後方從井口一路向上平鋪捲動）
            if (erupting) {
              const gCol = Math.floor(world.time * 12) % 3
              const colW = 58
              const colH = 96
              const nozzleY = ow.y - 84
              const scrollY = (world.time * 320) % colH
              ctx.save()
              ctx.beginPath()
              ctx.rect(ox - 40, 0, 80, nozzleY + 10)
              ctx.clip()
              for (let ty = nozzleY + scrollY - colH; ty > -colH; ty -= colH) {
                const sway = Math.round(Math.sin(world.time * 18 + ty * 0.04) * 2)
                drawArt('gimmickOilWell', gCol, 1, ox - colW / 2 + sway, ty, colW, colH, false)
              }
              ctx.restore()
              if (igniting) {
                drawArt('gimmickOilWell', 3, 0, ox - 40, ow.y - 118, 80, 80, false)
              }
            }

            // 3. 井塔本體（完好 R0C0／蓄壓或半血以下 R0C1）
            const dCol = (simmering || ow.hp <= ow.maxHp * 0.5) ? 1 : 0
            const sy = igniting ? 0.94 : simmering ? 1 - 0.03 * Math.abs(Math.sin(world.time * 24)) : 1
            ctx.save()
            ctx.translate(Math.round(ox + joltX), ow.y + 4)
            ctx.scale(2 - sy, sy)
            drawArt('gimmickOilWell', dCol, 0, -52, -112, 104, 112, ow.flash > 0)
            ctx.restore()

            // 4. 血條與 DESTROY! 標籤（避開噴發火柱，顯示在井塔左側）
            const ratio = Math.max(0, ow.hp / ow.maxHp)
            const hudX = ox - 46
            const hudY = ow.y - 78
            ctx.fillStyle = 'rgba(15, 23, 42, 0.85)'
            ctx.fillRect(hudX - 18, hudY, 36, 5)
            ctx.fillStyle = '#f97316'
            ctx.fillRect(hudX - 17, hudY + 1, Math.round(34 * ratio), 3)
            if (Math.abs(world.player.x - ow.x) < 260) {
              ctx.fillStyle = '#0f172a'
              ctx.font = 'bold 9px monospace'
              ctx.textAlign = 'center'
              ctx.fillText('DESTROY!', hudX + 1, hudY - 4)
              ctx.fillStyle = '#fde047'
              ctx.fillText('DESTROY!', hudX, hudY - 5)
            }
          }
        } else {
          // 程序化降級備援
          ctx.fillStyle = 'rgba(15, 23, 42, 0.72)'
          ctx.beginPath()
          ctx.ellipse(ox, ow.y + 2, 28, 7, 0, 0, Math.PI * 2)
          ctx.fill()
          if (ow.destroyed) {
            ctx.fillStyle = '#1e293b'
            ctx.fillRect(ox - 18, ow.y - 16, 36, 16)
          } else {
            ctx.fillStyle = ow.flash > 0 ? '#ffffff' : '#475569'
            ctx.fillRect(ox - 14 + joltX, ow.y - 78, 28, 78)
            if (erupting) {
              ctx.fillStyle = 'rgba(249, 115, 22, 0.85)'
              ctx.fillRect(ox - 10, 0, 20, ow.y - 78)
            }
          }
        }
        ctx.restore()
      }
    }
    if (world.shellings) {
      for (const sh of world.shellings) {
        const sx = Math.round(sh.x - world.cameraX)
        const dur = sh.dur || 1.35
        const prog = Math.min(1, 1 - Math.max(0, sh.timer / dur))
        const startScreenX = Math.round((sh.startX || sh.x + 220) - world.cameraX)
        const startY = sh.startY || 166
        const artProps = artReady('gimmickProps')

        // 海平線戰艦砲口閃光
        if (sh.flashT > 0 && startScreenX > -40 && startScreenX < W + 40) {
          const fRatio = sh.flashT / 0.28
          if (artProps) {
            const fSz = Math.round(48 * (0.65 + 0.55 * fRatio))
            ctx.save()
            ctx.globalAlpha = Math.min(1, fRatio * 1.2)
            drawArt('gimmickProps', 1, 1, startScreenX - fSz / 2, startY - fSz / 2, fSz, fSz, false)
            ctx.restore()
          } else {
            ctx.save()
            ctx.fillStyle = 'rgba(253, 224, 71, ' + fRatio.toFixed(2) + ')'
            ctx.beginPath()
            ctx.arc(startScreenX, startY, 16 * fRatio, 0, Math.PI * 2)
            ctx.fill()
            ctx.restore()
          }
        }

        // 地面著彈陰影＋像素準星環
        if (sx >= -40 && sx <= W + 40) {
          const r = 10 + (1 - prog) * 12
          ctx.save()
          ctx.fillStyle = 'rgba(15, 23, 42, ' + (0.22 + prog * 0.38).toFixed(2) + ')'
          ctx.beginPath()
          ctx.ellipse(sx, GROUND_Y + 2, r, r * 0.3, 0, 0, Math.PI * 2)
          ctx.fill()
          if (artProps) {
            const retSz = Math.round(28 + (1 - prog) * 20)
            ctx.translate(sx, GROUND_Y + 2)
            ctx.scale(1, 0.36)
            ctx.globalAlpha = 0.55 + prog * 0.45
            drawArt('gimmickProps', 3, 1, -retSz / 2, -retSz / 2, retSz, retSz, false)
          } else {
            ctx.strokeStyle = 'rgba(251, 146, 60, ' + (0.45 + prog * 0.5).toFixed(2) + ')'
            ctx.lineWidth = 1.5
            ctx.beginPath()
            ctx.ellipse(sx, GROUND_Y + 2, r + 3, (r + 3) * 0.3, 0, 0, Math.PI * 2)
            ctx.stroke()
          }
          ctx.restore()
        }

        // 海上飛來的高拋物線艦砲彈（帶 2.5D 景深縮放）
        const curX = startScreenX + (sx - startScreenX) * prog
        const curY = startY + (GROUND_Y - startY) * prog - Math.sin(prog * Math.PI) * 145
        if (curX >= -40 && curX <= W + 40) {
          const dx = sx - startScreenX
          const dy = (GROUND_Y - startY) - Math.cos(prog * Math.PI) * Math.PI * 145
          const ang = Math.atan2(dy, dx)
          const depthScale = 0.78 + prog * 0.34
          ctx.save()
          ctx.translate(curX, curY)
          ctx.rotate(ang)
          ctx.scale(depthScale, depthScale)
          if (artProps) {
            drawArt('gimmickProps', 0, 1, -18, -18, 36, 36, false)
          } else {
            ctx.fillStyle = '#334155'
            ctx.fillRect(-7, -3.5, 13, 7)
          }
          ctx.restore()
        }
      }
    }
    if (world.skyShells) {
      for (const sh of world.skyShells) {
        const sx = Math.round(sh.x - world.cameraX)
        const prog = Math.min(1, 1 - Math.max(0, sh.timer / sh.dur))
        const fallT = prog * prog
        const startScreenX = Math.round(sh.startX - world.cameraX)
        const curX = startScreenX + (sx - startScreenX) * prog
        const curY = sh.startY + (GROUND_Y - sh.startY) * fallT
        const artProps = artReady('gimmickProps')

        if (sx >= -50 && sx <= W + 50) {
          const r = 12 + (1 - prog) * 16
          ctx.save()
          ctx.fillStyle = 'rgba(15, 23, 42, ' + (0.24 + prog * 0.42).toFixed(2) + ')'
          ctx.beginPath()
          ctx.ellipse(sx, GROUND_Y + 2, r, r * 0.3, 0, 0, Math.PI * 2)
          ctx.fill()
          if (artProps) {
            const retSz = Math.round(34 + (1 - prog) * 24)
            ctx.translate(sx, GROUND_Y + 2)
            ctx.scale(1, 0.36)
            ctx.globalAlpha = 0.6 + 0.4 * Math.abs(Math.sin(world.time * (prog > 0.7 ? 18 : 8)))
            drawArt('gimmickProps', 3, 1, -retSz / 2, -retSz / 2, retSz, retSz, false)
          } else {
            ctx.strokeStyle = 'rgba(248, 113, 113, 0.8)'
            ctx.lineWidth = 2
            ctx.beginPath()
            ctx.ellipse(sx, GROUND_Y + 2, r + 4, (r + 4) * 0.3, 0, 0, Math.PI * 2)
            ctx.stroke()
          }
          ctx.restore()
        }
        if (curX >= -50 && curX <= W + 50 && curY > -50) {
          const dy = 2 * Math.max(0.15, prog) * (GROUND_Y - sh.startY)
          const ang = Math.atan2(dy, sx - startScreenX)
          ctx.save()
          ctx.translate(curX, curY)
          ctx.rotate(ang)
          ctx.scale(1 + 0.12 * prog, 1 - 0.06 * prog)
          if (artProps) {
            drawArt('gimmickProps', 2, 1, -22, -22, 44, 44, false)
          } else {
            ctx.fillStyle = '#1e293b'
            ctx.fillRect(-10, -5, 18, 10)
          }
          ctx.restore()
        }
      }
    }
    if (world.jungleEggs) {
      for (const eg of world.jungleEggs) {
        if (!eg.alive) continue
        const ex = Math.round(eg.x - world.cameraX)
        if (ex < -30 || ex > W + 30) continue
        const floorInfo = findFloorInfo(eg.x, eg.y)
        const hRatio = Math.max(0.25, 1 - Math.max(0, floorInfo.y - eg.y) / 260)
        drawClippedShadow(ex, floorInfo, 9 * hRatio, 2.8 * hRatio, 0.32 * hRatio)
        ctx.save()
        ctx.translate(ex, eg.y - 12)
        if (eg.hatchTimer > 0) {
          // 落地破殼：先壓扁再抖動，讓裂殼圖格停留可見
          const hp = 1 - eg.hatchTimer / 0.38
          const squash = Math.max(0, 1 - hp * 4) * 0.22
          ctx.rotate(Math.sin(world.time * 46) * 0.14 * (1 - hp))
          ctx.scale(1 + squash, 1 - squash)
        } else {
          ctx.rotate(Math.sin(world.time * 11 + (eg.phase || 0)) * 0.16)
          const sy = 1 + Math.min(0.14, (eg.vy || 0) / 1600)
          ctx.scale(1 / sy, sy)
        }
        if (artReady('gimmickProps')) {
          const eCol = (eg.hatchTimer > 0 || eg.hp <= 1) ? 1 : 0
          drawArt('gimmickProps', eCol, 0, -15, -15, 30, 30, eg.flash > 0)
        } else {
          ctx.fillStyle = eg.flash > 0 ? '#ffffff' : '#fef3c7'
          ctx.beginPath()
          ctx.ellipse(0, 0, 7, 10, 0, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.restore()
      }
    }
    if (world.jungleSnakes) {
      for (const sn of world.jungleSnakes) {
        if (!sn.alive) continue
        const sx = Math.round(sn.x - world.cameraX)
        if (sx < -30 || sx > W + 30) continue
        const floorInfo = findFloorInfo(sn.x, sn.y)
        const hRatio = Math.max(0.25, 1 - Math.max(0, floorInfo.y - sn.y) / 260)
        drawClippedShadow(sx, floorInfo, 13 * hRatio, 3.2 * hRatio, 0.32 * hRatio)
        ctx.save()
        ctx.translate(sx, sn.y)
        ctx.scale(sn.facing || -1, 1)
        if (!sn.onGround) {
          ctx.rotate(Math.sin(world.time * 9 + sn.phase) * 0.32)
          ctx.scale(0.92, 1.08)
        } else if (sn.landT > 0) {
          ctx.scale(1.24, 0.76)
        }
        if (artReady('gimmickProps')) {
          // 空中用盤蛇圖格、落地用爬行圖格；爬行以伸縮＋擺頭做蛇行，不再兩張姿勢互切跳格
          const sCol = sn.onGround && !(sn.landT > 0) ? 3 : 2
          if (sn.onGround && sCol === 3) {
            const wv = Math.sin(world.time * 13 + sn.phase)
            ctx.scale(1 + wv * 0.07, 1 - wv * 0.05)
            ctx.rotate(Math.sin(world.time * 6.5 + sn.phase) * 0.04)
          }
          drawArt('gimmickProps', sCol, 0, -20, -36, 40, 38, sn.flash > 0)
        } else {
          ctx.fillStyle = sn.flash > 0 ? '#ffffff' : '#16a34a'
          ctx.fillRect(-10, -8, 20, 8)
        }
        ctx.restore()
      }
    }
    if (world.searchlights) {
      for (const sl of world.searchlights) {
        const beamX = sl.x + Math.sin(world.time * 1.4 + sl.phase) * 140
        const bx = Math.round(beamX - world.cameraX)
        const ox = Math.round(sl.x - world.cameraX)
        if (bx < -160 || bx > W + 160) continue
        const lockRatio = Math.min(1, (sl.lockT || 0) / 0.85)
        const alerting = sl.lockT > 0.05
        const flicker = 0.92 + 0.08 * Math.sin(world.time * 19 + sl.phase * 7)
        const rgb = alerting ? '248, 95, 72' : '255, 206, 112'
        const coreRgb = alerting ? '254, 215, 195' : '255, 246, 206'
        const spotY = GROUND_Y + 4
        const aimAng = Math.max(-0.75, Math.min(0.75, Math.atan2(spotY - 8, bx - ox) - Math.PI / 2))
        const lensX = ox - Math.sin(aimAng) * 18
        const lensY = 8 + Math.cos(aimAng) * 18

        ctx.save()
        // 1. 頂部鋼鐵懸吊軌道＋旋轉裝甲探照燈座
        ctx.fillStyle = '#1e293b'
        ctx.fillRect(ox - 24, 0, 48, 4)
        ctx.save()
        ctx.translate(ox, 8)
        ctx.rotate(aimAng + (alerting ? Math.sin(world.time * 40) * 0.02 : 0))
        if (artReady('gimmickProps')) {
          drawArt('gimmickProps', alerting ? 1 : 0, 2, -23, -10, 46, 46, false)
        } else {
          ctx.fillStyle = '#0f172a'
          ctx.fillRect(-9, -4, 18, 12)
        }
        ctx.restore()

        // 2. 加法混色體積光錐（對齊旋轉後的燈頭透鏡口）
        ctx.globalCompositeOperation = 'lighter'
        const layers = [
          { topW: 11, botW: 52, aTop: 0.11, aMid: 0.055, aBot: 0.02, c: rgb },
          { topW: 8, botW: 32, aTop: 0.18, aMid: 0.09, aBot: 0.04, c: rgb },
          { topW: 4, botW: 13, aTop: 0.25, aMid: 0.11, aBot: 0.045, c: coreRgb },
        ]
        for (const ly of layers) {
          const grad = ctx.createLinearGradient(lensX, lensY, bx, spotY)
          grad.addColorStop(0, 'rgba(' + ly.c + ', ' + (ly.aTop * flicker).toFixed(3) + ')')
          grad.addColorStop(0.55, 'rgba(' + ly.c + ', ' + (ly.aMid * flicker).toFixed(3) + ')')
          grad.addColorStop(1, 'rgba(' + ly.c + ', ' + (ly.aBot * flicker).toFixed(3) + ')')
          ctx.fillStyle = grad
          ctx.beginPath()
          ctx.moveTo(lensX - ly.topW, lensY)
          ctx.lineTo(lensX + ly.topW, lensY)
          ctx.lineTo(bx + ly.botW, spotY)
          ctx.lineTo(bx - ly.botW, spotY)
          ctx.closePath()
          ctx.fill()
        }

        // 透鏡高光光暈
        const lensGrad = ctx.createRadialGradient(lensX, lensY, 1, lensX, lensY, 20)
        lensGrad.addColorStop(0, 'rgba(' + coreRgb + ', ' + (0.72 * flicker).toFixed(2) + ')')
        lensGrad.addColorStop(0.45, 'rgba(' + rgb + ', 0.22)')
        lensGrad.addColorStop(1, 'rgba(' + rgb + ', 0)')
        ctx.fillStyle = lensGrad
        ctx.beginPath()
        ctx.arc(lensX, lensY, 20, 0, Math.PI * 2)
        ctx.fill()

        // 3. 光束內部飄浮微塵／火星粒子
        for (let di = 0; di < 7; di++) {
          const tProg = ((world.time * (0.22 + (di % 3) * 0.07) + di * 0.143 + sl.phase) % 1)
          const py = lensY + 8 + tProg * (spotY - lensY - 16)
          const cx = lensX + (bx - lensX) * tProg
          const halfW = (6 + 26 * tProg) * Math.sin(world.time * 2.1 + di * 1.7) * 0.72
          const px = cx + halfW
          const pAlpha = (1 - Math.abs(tProg - 0.5) * 1.4) * 0.6 * flicker
          if (pAlpha > 0.05) {
            ctx.fillStyle = 'rgba(' + coreRgb + ', ' + pAlpha.toFixed(2) + ')'
            ctx.fillRect(Math.round(px), Math.round(py), 2, 2)
          }
        }

        // 4. 地面橢圓反光光斑＋鎖定警示環
        ctx.save()
        ctx.translate(bx, spotY)
        ctx.scale(1, 0.28)
        const poolGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, 44)
        poolGrad.addColorStop(0, 'rgba(' + coreRgb + ', ' + ((alerting ? 0.48 : 0.30) * flicker).toFixed(2) + ')')
        poolGrad.addColorStop(0.55, 'rgba(' + rgb + ', ' + (0.14 * flicker).toFixed(2) + ')')
        poolGrad.addColorStop(1, 'rgba(' + rgb + ', 0)')
        ctx.fillStyle = poolGrad
        ctx.beginPath()
        ctx.arc(0, 0, 44, 0, Math.PI * 2)
        ctx.fill()
        if (alerting) {
          ctx.strokeStyle = 'rgba(248, 113, 113, ' + (0.45 + 0.45 * Math.sin(world.time * 18)).toFixed(2) + ')'
          ctx.lineWidth = 3
          ctx.beginPath()
          ctx.arc(0, 0, 38 * (1 - lockRatio * 0.25), 0, Math.PI * 2)
          ctx.stroke()
        }
        ctx.restore()
        ctx.restore()
      }
    }
    // 補給站（Boss 區前空地：靠近亮燈，可花金幣購買護甲／手榴彈／H 補滿）
    if (world.supply) {
      const sup = world.supply
      const sx = Math.round(sup.x - world.cameraX)
      if (sx > -96 && sx < W + 96) {
        ctx.save()
        ctx.translate(sx, GROUND_Y)
        if (sup.near) {
          const glow = ctx.createRadialGradient(0, -4, 4, 0, -4, 86)
          glow.addColorStop(0, 'rgba(250, 204, 21, 0.30)')
          glow.addColorStop(1, 'rgba(250, 204, 21, 0)')
          ctx.fillStyle = glow
          ctx.beginPath()
          ctx.ellipse(0, -2, 86, 22, 0, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.fillStyle = 'rgba(15, 23, 42, 0.34)'
        ctx.beginPath()
        ctx.ellipse(0, 0, 60, 9, 0, 0, Math.PI * 2)
        ctx.fill()
        const bob = sup.near ? Math.sin(world.time * 5) * 1.5 : 0
        if (artReady('supply')) {
          drawArt('supply', sup.near ? 1 : 0, 0, -64, -112 + bob, 128, 112, false)
        } else {
          // 程序化降級：軍綠補給攤＋條紋雨棚
          ctx.fillStyle = '#1e293b'
          ctx.fillRect(-56, -92, 112, 92)
          ctx.fillStyle = '#3f4a2a'
          ctx.fillRect(-52, -88, 104, 88)
          ctx.fillStyle = '#0f172a'
          ctx.fillRect(-44, -62, 88, 42)
          ctx.fillStyle = '#111827'
          ctx.fillRect(-40, -58, 80, 36)
          ctx.fillStyle = '#facc15'
          ctx.fillRect(-27, -112, 54, 12)
          ctx.fillStyle = '#0f172a'
          ctx.font = 'bold 9px monospace'
          ctx.textAlign = 'center'
          ctx.fillText('SUPPLY', 0, -103)
          for (let i = 0; i < 6; i++) {
            ctx.fillStyle = i % 2 === 0 ? '#b45309' : '#f8fafc'
            ctx.fillRect(-60 + i * 20, -134, 20, 16)
          }
          ctx.fillStyle = '#0f172a'
          ctx.fillRect(-60, -118, 120, 3)
        }
        // 名牌與靠近提示
        const label = sup.near ? '補給站 ▲ 選購中' : '補給站'
        ctx.font = 'bold 10px monospace'
        ctx.textAlign = 'center'
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)'
        ctx.fillRect(-40, -148, 80, 15)
        ctx.fillStyle = sup.near ? '#facc15' : '#e2e8f0'
        ctx.fillText(label, 0, -137)
        ctx.restore()
      }
    }
    if (world.supplyDrops) {
      for (const sd of world.supplyDrops) {
        const dx = Math.round(sd.x - world.cameraX)
        const dy = Math.round(sd.y)
        ctx.save()
        ctx.translate(dx, dy - 18)
        ctx.rotate(Math.sin(world.time * 3.5 + sd.x * 0.02) * 0.08)
        if (artReady('gimmickProps')) {
          drawArt('gimmickProps', 3, 2, -22, -26, 44, 44, false)
        } else {
          ctx.fillStyle = '#92400e'
          ctx.fillRect(-9, 6, 18, 14)
        }
        ctx.restore()
      }
    }

    const artItems = artReady('items')

    // 掉落道具箱（手繪軍需箱／手雷包／勳章＋角標）
    for (const pk of world.pickups) {
      const px = Math.round(pk.x - world.cameraX)
      const hover = Math.sin(world.time * 8 + pk.x) * 2
      const py = Math.round(pk.y + hover)
      const tag = pk.kind === 'GRENADE' ? 'B' : pk.kind === 'SCORE' ? '$' : pk.kind === 'REPAIR' ? 'R+' : pk.kind === 'FOOD' ? '肉' : pk.kind === 'AMMO' ? 'A' : pk.kind === 'LIFE' ? '1UP' : pk.kind
      const tagColor = pk.kind === 'GRENADE' ? '#38bdf8' : pk.kind === 'SCORE' ? '#fde047' : pk.kind === 'REPAIR' || pk.kind === 'LIFE' ? '#4ade80' : pk.kind === 'FOOD' ? '#fb923c' : pk.kind === 'AMMO' ? '#facc15' : (WEAPONS[pk.kind]?.color || '#fff')
      if (artItems) {
        const col = pk.kind === 'SCORE' ? 3 : pk.kind === 'GRENADE' ? 2 : 1
        drawArt('items', col, 1, px - 13, py - 26, 26, 26, false)
        if (pk.kind !== 'SCORE') {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.88)'
          ctx.fillRect(px + 2, py - 14, 12, 12)
          ctx.strokeStyle = tagColor
          ctx.lineWidth = 1
          ctx.strokeRect(px + 2, py - 14, 12, 12)
          ctx.fillStyle = tagColor
          ctx.font = '900 9px monospace'
          ctx.textAlign = 'center'
          ctx.fillText(tag, px + 8, py - 5)
        }
      } else {
        ctx.fillStyle = '#0f172a'
        ctx.fillRect(px - 12, py - 24, 24, 24)
        ctx.fillStyle = '#1e293b'
        ctx.fillRect(px - 10, py - 22, 20, 20)
        ctx.strokeStyle = '#facc15'
        ctx.lineWidth = 2
        ctx.strokeRect(px - 10, py - 22, 20, 20)
        ctx.fillStyle = tagColor
        ctx.font = '900 13px monospace'
        ctx.textAlign = 'center'
        ctx.fillText(tag, px, py - 8)
      }
    }

    // 飛散敵兵殘影（手繪擊飛死亡精靈，未載入時退回程序化方塊）
    for (const cp of world.corpses) {
      ctx.save()
      ctx.globalAlpha = Math.max(0, cp.life / cp.maxLife)
      ctx.translate(Math.round(cp.x - world.cameraX), Math.round(cp.y))
      ctx.rotate(Math.max(-0.25, Math.min(0.25, cp.rot * 0.25)))
      if (cp.enType === 'grenadier' && artReady('special')) {
        ctx.scale(cp.facing || 1, 1)
        drawArt('special', 3, 1, -28, -28, 56, 56, false)
      } else if (artReady('soldier')) {
        ctx.scale(cp.facing || 1, 1)
        drawArt('soldier', 3, 1, -28, -28, 56, 56, false)
      } else {
        ctx.fillStyle = '#0f172a'
        ctx.fillRect(-7, -12, 14, 22)
        ctx.fillStyle = cp.color
        ctx.fillRect(-6, -10, 12, 14)
        ctx.fillStyle = '#fde68a'
        ctx.fillRect(-4, -17, 8, 7)
      }
      ctx.restore()
    }

    // 戰車、敵人、Boss、遠端隊友、本地玩家
    drawTank(world.tank)
    for (const en of world.enemies) drawEnemy(en)
    drawBoss(world.boss)
    for (const r of Object.values(world.remotes)) {
      if (r.alive) {
        drawCommando(r, true)
      } else {
        const dx = Math.round(r.x - world.cameraX)
        const dy = Math.round((r.y || GROUND_Y) - 22)
        if (dx >= -40 && dx <= W + 40) {
          ctx.save()
          ctx.fillStyle = 'rgba(127, 29, 29, 0.88)'
          ctx.fillRect(dx - 28, dy - 10, 56, 14)
          ctx.strokeStyle = '#f87171'
          ctx.strokeRect(dx - 28, dy - 10, 56, 14)
          ctx.fillStyle = '#fecaca'
          ctx.font = 'bold 9px monospace'
          ctx.textAlign = 'center'
          ctx.fillText(r.lives > 0 ? '💀 WAIT' : '💀 DOWN', dx, dy)
          ctx.restore()
        }
      }
    }
    drawCommando(world.player, false)

    // 前景涉水遮罩＋斷續像素接觸波紋（讓角色靴子與戰車履帶真的浸在水裡）
    if (world.waterZones) {
      const drawContactFoam = (ex, ew) => {
        const rx = Math.round(ex - world.cameraX)
        const jitter = Math.round(Math.sin(world.time * 8 + ex * 0.1) * 1.5)
        ctx.fillStyle = 'rgba(224, 242, 254, 0.72)'
        ctx.fillRect(rx - ew, GROUND_Y, 5, 2)
        ctx.fillRect(rx - Math.round(ew * 0.35), GROUND_Y + 1 + (jitter > 0 ? 1 : 0), 6, 1)
        ctx.fillRect(rx + Math.round(ew * 0.45), GROUND_Y, 5, 2)
      }
      for (const wz of world.waterZones) {
        const wx = Math.round(wz.x - world.cameraX)
        if (wx + wz.w < -40 || wx > W + 40) continue
        const topY = GROUND_Y - 7
        const maskShore = getWaterShorePoints(wx, wz.w, topY, 6, 0, wz.x * 0.013)
        ctx.save()
        traceWaterPath(maskShore)
        ctx.fillStyle = 'rgba(14, 165, 233, 0.22)'
        ctx.fill()
        ctx.clip()
        if (world.player.alive && !world.player.inTank && world.player.y >= GROUND_Y - 2 && world.player.x >= wz.x && world.player.x <= wz.x + wz.w) {
          drawContactFoam(world.player.x, 11)
        }
        for (const r of Object.values(world.remotes)) {
          if (r.alive && !r.inTank && r.y >= GROUND_Y - 2 && r.x >= wz.x && r.x <= wz.x + wz.w) {
            drawContactFoam(r.x, 11)
          }
        }
        if (!world.tank.destroyed && world.tank.y >= GROUND_Y - 2 && world.tank.x >= wz.x - 20 && world.tank.x <= wz.x + wz.w + 20) {
          drawContactFoam(world.tank.x, 28)
        }
        for (const en of world.enemies) {
          if (en.alive && en.type !== 'heli' && en.y >= GROUND_Y - 2 && en.x >= wz.x && en.x <= wz.x + wz.w) {
            drawContactFoam(en.x, en.type === 'truck' ? 26 : 10)
          }
        }
        for (const pow of world.pows) {
          if (pow.y >= GROUND_Y - 2 && pow.x >= wz.x && pow.x <= wz.x + wz.w) {
            drawContactFoam(pow.x, 9)
          }
        }
        if (world.ripples) {
          for (const rp of world.ripples) {
            if (rp.x < wz.x - 10 || rp.x > wz.x + wz.w + 10) continue
            const rx = Math.round(rp.x - world.cameraX)
            const ry = Math.round(rp.y)
            const rad = Math.round(rp.rx)
            const a = Math.max(0, rp.life / rp.maxLife) * 0.85
            ctx.fillStyle = 'rgba(224, 242, 254, ' + a.toFixed(2) + ')'
            const segs = 6
            for (let s = 0; s < segs; s++) {
              const ang = (s / segs) * Math.PI * 2 + 0.25
              const px = rx + Math.round(Math.cos(ang) * rad)
              const py = ry + Math.round(Math.sin(ang) * (rad * 0.26))
              ctx.fillRect(px - 2, py, 4, 2)
            }
          }
        }
        ctx.restore()
      }
    }

    // 槍口火焰（AI 像素雪碧圖；未載入時用離散像素星芒降級）
    for (const mf of world.muzzleFlashes) {
      const mx = mf.x - world.cameraX
      const ratio = mf.life / mf.maxLife
      const sz = mf.size * (1.75 + ratio * 0.45)
      ctx.save()
      ctx.translate(Math.round(mx), Math.round(mf.y))
      ctx.rotate(mf.angle)
      ctx.imageSmoothingEnabled = false
      ctx.globalAlpha = Math.min(1, 0.55 + ratio * 0.45)
      if (artReady('muzzle')) {
        ctx.drawImage(ART['muzzle'].img, 0, 0, 48, 48, Math.round(-sz * 0.26), Math.round(-sz / 2), Math.round(sz), Math.round(sz))
      } else {
        ctx.fillStyle = mf.color
        ctx.fillRect(0, -2, Math.round(sz * 0.9), 4)
        ctx.fillRect(Math.round(sz * 0.25), -Math.round(sz * 0.32), Math.round(sz * 0.42), Math.round(sz * 0.64))
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(Math.round(sz * 0.12), -2, Math.round(sz * 0.4), 4)
      }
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
        if (artItems) {
          drawArt('items', 1, 0, -13, -8, 26, 16, false)
        } else {
          // 火箭彈＋噴射尾焰
          ctx.fillStyle = '#f97316'
          ctx.fillRect(-14, -2.5, 8, 5)
          ctx.fillStyle = '#0f172a'
          ctx.fillRect(-8, -4, 17, 8)
          ctx.fillStyle = '#e2e8f0'
          ctx.fillRect(-7, -3, 13, 6)
          ctx.fillStyle = '#ef4444'
          ctx.fillRect(5, -3, 4, 6)
        }
      } else if (b.type === 'H') {
        if (artItems) {
          drawArt('items', 0, 0, -11, -7, 22, 14, false)
        } else {
          // 重機槍長條曳光彈
          ctx.fillStyle = 'rgba(251, 146, 60, 0.45)'
          ctx.fillRect(-20, -2.5, 22, 5)
          ctx.fillStyle = '#fde047'
          ctx.fillRect(-10, -2, 16, 4)
          ctx.fillStyle = '#ffffff'
          ctx.fillRect(-2, -1, 8, 2)
        }
      } else if (artItems) {
        drawArt('items', 0, 0, -8, -5, 16, 10, false)
      } else {
        ctx.fillStyle = '#facc15'
        ctx.fillRect(-7, -2, 13, 4)
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(-1, -1, 7, 2)
      }
      ctx.restore()
    }

    // 敵人子彈（AI 像素雪碧圖：電漿彗星／飛彈／落石／炸彈；未載入時用離散像素降級）
    for (const eb of world.eBullets) {
      const ex = eb.x - world.cameraX
      if (eb.isBeam) {
        // Boss 電漿／光束彈：AI 像素彗星雪碧圖（藍／紅各 2 格動畫），順飛行方向旋轉
        const bAng = Math.atan2(eb.vy || 0, eb.vx || -1)
        const colHex = String(eb.color || '').toLowerCase()
        const isRed = colHex === '#f43f5e' || colHex === '#fb7185' || colHex === '#ef4444' || colHex === '#f97316'
        const sz = Math.max(26, eb.r * 3.2 + 12)
        if (artReady('bossfx')) {
          const f = Math.floor(world.time * 16 + eb.x * 0.04) % 2
          const col = (isRed ? 2 : 0) + f
          ctx.save()
          ctx.translate(Math.round(ex), Math.round(eb.y))
          ctx.rotate(bAng)
          ctx.imageSmoothingEnabled = false
          ctx.drawImage(ART['bossfx'].img, col * 48, 0, 48, 48, Math.round(-sz / 2), Math.round(-sz / 2), Math.round(sz), Math.round(sz))
          ctx.restore()
        } else {
          ctx.save()
          ctx.translate(Math.round(ex), Math.round(eb.y))
          ctx.rotate(bAng)
          ctx.fillStyle = isRed ? '#b91c1c' : '#0369a1'
          ctx.fillRect(-Math.round(sz * 0.5), -3, Math.round(sz), 6)
          ctx.fillStyle = isRed ? '#f97316' : '#38bdf8'
          ctx.fillRect(-Math.round(sz * 0.28), -5, Math.round(sz * 0.62), 10)
          ctx.fillStyle = '#ffffff'
          ctx.fillRect(-2, -2, 8, 4)
          ctx.restore()
        }
      } else if (eb.fx === 'rock' && artReady('bossfx')) {
        // Boss 落石雨：AI 像素岩石翻滾落下
        ctx.save()
        ctx.translate(Math.round(ex), Math.round(eb.y))
        ctx.rotate(world.time * 6 + eb.x * 0.07)
        ctx.imageSmoothingEnabled = false
        ctx.drawImage(ART['bossfx'].img, 144, 48, 48, 48, -12, -12, 24, 24)
        ctx.restore()
      } else if (artItems) {
        ctx.save()
        ctx.translate(ex, eb.y)
        if (eb.gravity) {
          ctx.rotate(world.time * 11)
          drawArt('items', 0, 1, -9, -9, 18, 18, false)
        } else if (eb.homing) {
          ctx.rotate(Math.atan2(eb.vy || 0, eb.vx || 1))
          drawArt('items', 1, 0, -13, -8, 26, 16, false)
        } else {
          ctx.rotate(Math.atan2(eb.vy || 0, eb.vx || 1))
          drawArt('items', 3, 0, -8, -6, 16, 12, false)
        }
        ctx.restore()
      } else {
        ctx.fillStyle = '#0f172a'
        ctx.fillRect(Math.round(ex - eb.r - 1), Math.round(eb.y - eb.r - 1), Math.round((eb.r + 1) * 2), Math.round((eb.r + 1) * 2))
        ctx.fillStyle = eb.color || '#ef4444'
        ctx.fillRect(Math.round(ex - eb.r), Math.round(eb.y - eb.r), Math.round(eb.r * 2), Math.round(eb.r * 2))
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(Math.round(ex - eb.r * 0.45), Math.round(eb.y - eb.r * 0.45), Math.round(eb.r * 0.9), Math.round(eb.r * 0.9))
      }
    }

    // 手榴彈與戰車砲彈
    for (const g of world.grenades) {
      const gx = g.x - world.cameraX
      if (artItems) {
        ctx.save()
        ctx.translate(gx, g.y)
        if (g.isShell) {
          ctx.rotate(Math.atan2(g.vy || 0, g.vx || 1))
          drawArt('items', 3, 0, -11, -8, 22, 16, false)
        } else {
          ctx.rotate(world.time * 13 * Math.sign(g.vx || 1))
          drawArt('items', 2, 0, -9, -9, 18, 18, false)
        }
        ctx.restore()
      } else {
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
    }

    // 衝擊波光環（AI 像素環形雪碧圖；未載入時離散像素環降級）
    for (const sw of world.shockwaves) {
      const sx = sw.x - world.cameraX
      const lifeA = Math.max(0, sw.life / sw.maxLife)
      const sz = Math.max(12, sw.r * 2.2)
      ctx.save()
      ctx.globalAlpha = Math.min(1, lifeA * 1.15)
      ctx.imageSmoothingEnabled = false
      if (artReady('bossfx')) {
        ctx.drawImage(ART['bossfx'].img, 96, 48, 48, 48, Math.round(sx - sz / 2), Math.round(sw.y - sz / 2), Math.round(sz), Math.round(sz))
      } else {
        ctx.fillStyle = sw.color
        for (let k = 0; k < 16; k++) {
          const a = (k / 16) * Math.PI * 2
          ctx.fillRect(Math.round(sx + Math.cos(a) * sw.r) - 2, Math.round(sw.y + Math.sin(a) * sw.r) - 2, 4, 4)
        }
      }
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
      if (pt.kind === 'splash') {
        ctx.globalAlpha = Math.min(1, alpha * 1.2)
        ctx.fillStyle = pt.color
        ctx.fillRect(Math.round(px - (pt.w || 2) * 0.5), Math.round(pt.y - (pt.h || 2)), pt.w || 2, pt.h || 2)
      } else if (pt.kind === 'debris') {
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

    // 前景三段層（v5）：起點圖一張兩用——左半貼起點、右半貼終點；中段連接帶可平鋪（world.noFg 供 QA 關掉前景做對比）
    if (world.noFg) {
      // QA 對比模式：不畫前景
    } else if (artReady('fgs_' + sid) && artReady('fgm_' + sid)) {
      const sImg = ART['fgs_' + sid].img
      const mImg = ART['fgm_' + sid].img
      const sw = sImg.naturalWidth // 768
      const sh = sImg.naturalHeight // 432
      const hw = Math.round(sw / 2)
      const half = W / 2 // 每半佔螢幕 320px
      const bossX = world.stage.bossX
      // 中段連接帶：640 → bossX-640 平鋪（資產左右各 15% 全空 → 接縫處是空白、看不出縫）
      const mStart = W
      const mEnd = bossX - W
      if (mEnd > mStart) {
        let i = Math.floor((world.cameraX - mStart) / W)
        if (i < 0) i = 0
        for (;;) {
          const tx = mStart + i * W
          if (tx + W > mEnd) break
          const sx = tx - world.cameraX
          if (sx <= W && sx + W >= 0) ctx.drawImage(mImg, sx, 0, W, H)
          i++
        }
      }
      // 起點：起點圖左半（資產左 50%），貼在 world 0（修飾在左緣＝關卡入口，方向朝右開闊）
      const sx0 = -world.cameraX
      if (sx0 > -half && sx0 < W) ctx.drawImage(sImg, 0, 0, hw, sh, sx0, 0, half, H)
      // 終點：起點圖右半（資產右 50%），右緣貼齊畫面右緣（Boss 戰 camera=bossX-240 → 畫面右緣=bossX+400）
      const sx1 = bossX + 80 - world.cameraX
      if (sx1 > -half && sx1 < W) ctx.drawImage(sImg, hw, 0, hw, sh, sx1, 0, half, H)
    } else if (artReady('fg_' + sid)) {
      // 降級：v2 整屏條帶（頂角＋底緣、中心空）
      const fa = ART['fg_' + sid]
      drawLoopStrip(fa.img, 0.15, world.cameraX * 1.15)
    } else {
    // 程序化前景：1.22x 低矮底邊剪影（貼齊畫面最底緣 <= 10px，避開水窪不刺穿水面）
    const fgSpan = 420
    const fgOff = (((world.cameraX * 1.22) % fgSpan) + fgSpan) % fgSpan
    ctx.save()
    for (let fx = -fgOff; fx < W + fgSpan; fx += fgSpan) {
      const worldFgX = world.cameraX + fx
      const overWater = world.waterZones && world.waterZones.some((wz) => worldFgX + 48 >= wz.x && worldFgX <= wz.x + wz.w)
      if (overWater) continue
      if (sid === 'jungle') {
        ctx.fillStyle = 'rgba(6, 28, 18, 0.34)'
        ctx.fillRect(Math.round(fx), H - 8, 22, 8)
        ctx.fillRect(Math.round(fx + 6), H - 10, 10, 2)
      } else if (sid === 'beach') {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.28)'
        ctx.fillRect(Math.round(fx + 8), H - 7, 26, 7)
      } else if (sid === 'desert') {
        ctx.fillStyle = 'rgba(45, 20, 12, 0.32)'
        ctx.fillRect(Math.round(fx), H - 8, 32, 8)
        ctx.fillRect(Math.round(fx + 10), H - 10, 12, 2)
      } else {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.36)'
        ctx.fillRect(Math.round(fx + 8), H - 10, 18, 10)
        ctx.fillRect(Math.round(fx + 28), H - 6, 10, 6)
      }
    }
    ctx.restore()
    }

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
    ctx.fillRect(8, 8, 288, 46)
    ctx.strokeStyle = '#facc15'
    ctx.lineWidth = 1.5
    ctx.strokeRect(8, 8, 288, 46)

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
    const myMeta = SLOT_META[p.slot] || SLOT_META[0]
    ctx.fillStyle = myMeta.color
    const livesTxt = myMeta.up + ' ' + '❤'.repeat(Math.max(0, p.lives))
    ctx.fillText(livesTxt, 52, 24)
    // 護甲格（盾形，空格為暗色）
    // 放在第二列右側，避開 SCORE
    const armorX = 206
    for (let ai = 0; ai < ARMOR_MAX; ai++) {
      const on = ai < (p.armor || 0)
      const ax = armorX + ai * 11
      ctx.fillStyle = on ? (p.armorGlow > 0 && ai === p.armor - 1 ? '#e0f2fe' : '#60a5fa') : 'rgba(148, 163, 184, 0.35)'
      ctx.beginPath()
      ctx.moveTo(ax, 35)
      ctx.lineTo(ax + 8, 35)
      ctx.lineTo(ax + 8, 40)
      ctx.lineTo(ax + 4, 45)
      ctx.lineTo(ax, 40)
      ctx.closePath()
      ctx.fill()
    }
    ctx.fillStyle = '#facc15'
    ctx.fillText('SCORE ' + String(p.score).padStart(7, '0'), 142, 24)
    ctx.fillStyle = '#fde047'
    ctx.fillText('COIN ' + String(p.coins || 0).padStart(2, '0'), 236, 24)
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

    // 隊友在畫面外：左右邊緣代表色箭頭＋距離
    for (const r of Object.values(world.remotes)) {
      if (!r.alive && !(r.lives > 0)) continue
      const rx = r.x - world.cameraX
      if (rx >= -6 && rx <= W + 6) continue
      const left = rx < 0
      const rMeta = SLOT_META[r.slot] || SLOT_META[1]
      const ay = Math.max(70, Math.min(GROUND_Y - 20, (r.y || GROUND_Y) - 26))
      const ax = left ? 10 : W - 10
      const dist = Math.round(Math.abs(left ? rx : rx - W) / 10)
      const bob = Math.sin(world.time * 6) * 2
      ctx.save()
      ctx.translate(ax + (left ? bob : -bob), ay)
      ctx.fillStyle = 'rgba(15, 23, 42, 0.75)'
      ctx.fillRect(left ? 6 : -46, -9, 40, 18)
      ctx.fillStyle = rMeta.color
      ctx.beginPath()
      ctx.moveTo(left ? -2 : 2, 0)
      ctx.lineTo(left ? 8 : -8, -8)
      ctx.lineTo(left ? 8 : -8, 8)
      ctx.closePath()
      ctx.fill()
      ctx.font = 'bold 9px monospace'
      ctx.textAlign = 'center'
      ctx.fillText(rMeta.tag + ' ' + dist + 'm', left ? 26 : -26, 3)
      ctx.restore()
    }

    // 隊友狀態 HUD（右上角，支援最多 3 名隊友，含護甲／武器／倒地狀態）
    const remList = Object.values(world.remotes).sort((a, b) => a.slot - b.slot).slice(0, 3)
    if (remList.length === 1) {
      const r = remList[0]
      const rMeta = SLOT_META[r.slot] || SLOT_META[1]
      const rArm = Math.max(0, Math.min(3, r.armor || 0))
      ctx.fillStyle = 'rgba(15, 23, 42, 0.78)'
      ctx.fillRect(W - 210, 8, 202, 46)
      ctx.strokeStyle = r.alive ? rMeta.color : '#ef4444'
      ctx.strokeRect(W - 210, 8, 202, 46)
      ctx.fillStyle = rMeta.color
      ctx.fillText(rMeta.up + ' ' + (r.name || 'ALLY').slice(0, 6) + ' ❤' + r.lives + ' [' + (r.weapon || 'P') + ']' + (r.alive ? '' : ' DOWN'), W - 202, 24)
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = i < rArm ? '#60a5fa' : '#334155'
        ctx.fillRect(W - 202 + i * 10, 34, 8, 6)
      }
      ctx.fillStyle = '#facc15'
      ctx.fillText('SCORE ' + String(r.score || 0).padStart(7, '0'), W - 164, 43)
    } else if (remList.length > 1) {
      remList.forEach((r, idx) => {
        const rMeta = SLOT_META[r.slot] || SLOT_META[1]
        const rArm = Math.max(0, Math.min(3, r.armor || 0))
        const ry = 8 + idx * 26
        ctx.fillStyle = 'rgba(15, 23, 42, 0.78)'
        ctx.fillRect(W - 210, ry, 202, 24)
        ctx.strokeStyle = r.alive ? rMeta.color : '#ef4444'
        ctx.strokeRect(W - 210, ry, 202, 24)
        ctx.font = 'bold 10px monospace'
        ctx.fillStyle = rMeta.color
        ctx.fillText(rMeta.up + ' ' + (r.name || 'ALLY').slice(0, 5) + ' ❤' + r.lives + ' [' + (r.weapon || 'P') + ']' + (r.alive ? '' : ' 💀'), W - 204, ry + 15)
        for (let i = 0; i < 3; i++) {
          ctx.fillStyle = i < rArm ? '#60a5fa' : '#334155'
          ctx.fillRect(W - 92 + i * 6, ry + 9, 4, 5)
        }
        ctx.fillStyle = '#facc15'
        ctx.fillText(String(r.score || 0).padStart(6, '0'), W - 62, ry + 15)
      })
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

    // 補給站購買面板（走近 3 選項：數字鍵／點畫布；畫在最上層避免被橫幅蓋住）
    if (world.supply && world.supply.near && world.status === 'playing') {
      const ropts = supplyOptionRects()
      ctx.save()
      const panelX = ropts[0].x - 10
      const panelW = ropts[2].x + ropts[2].w - ropts[0].x + 20
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)'
      ctx.fillRect(panelX, 84, panelW, 80)
      ctx.strokeStyle = '#facc15'
      ctx.lineWidth = 1.5
      ctx.strokeRect(panelX + 0.5, 84.5, panelW - 1, 79)
      ctx.textAlign = 'left'
      ctx.font = 'bold 10px monospace'
      ctx.fillStyle = '#facc15'
      ctx.fillText('補給站 SUPPLY STATION', panelX + 8, 99)
      ctx.textAlign = 'right'
      ctx.fillStyle = '#fde047'
      ctx.fillText('金幣 ' + String(p.coins || 0), panelX + panelW - 8, 99)
      for (const rc of ropts) {
        const item = SUPPLY_ITEMS[rc.idx]
        const st = supplyItemState(rc.idx)
        ctx.fillStyle = st.can ? 'rgba(30, 41, 59, 0.96)' : 'rgba(30, 41, 59, 0.55)'
        ctx.fillRect(rc.x, rc.y, rc.w, rc.h)
        ctx.strokeStyle = st.can ? '#38bdf8' : '#475569'
        ctx.lineWidth = 1.5
        ctx.strokeRect(rc.x + 0.5, rc.y + 0.5, rc.w - 1, rc.h - 1)
        ctx.textAlign = 'left'
        ctx.font = 'bold 11px monospace'
        ctx.fillStyle = st.can ? '#f8fafc' : '#64748b'
        ctx.fillText('[' + (rc.idx + 1) + '] ' + item.label, rc.x + 8, rc.y + 18)
        ctx.font = 'bold 10px monospace'
        ctx.fillStyle = st.can ? '#fde047' : '#94a3b8'
        ctx.fillText('金幣 ' + item.cost + (st.can ? '' : '・' + st.reason), rc.x + 8, rc.y + 36)
      }
      ctx.restore()
    }
  }

  // ── 2–4 人線上同步邏輯（120ms 週期）──
  function applyServerState(ms) {
    if (!ms) return
    roomState = ms
    if (ms.launchAt && ms.launchAt !== seenLaunchAt) {
      seenLaunchAt = ms.launchAt
      localLaunchDeadline = Date.now() + COUNTDOWN_MS
      playSfx('pow')
    } else if (!ms.launchAt) {
      seenLaunchAt = 0
      localLaunchDeadline = 0
    }
    updateLobbyUi(ms)

    const me = api.getMe ? api.getMe() : { uid: 'local' }

    if (ms.status === 'playing') {
      localMode = false
      if (!world || activeRound !== ms.round) {
        activeRound = ms.round
        pendingBossDamage = 0
        pendingBossAttack = null
        pendingKilled.clear()
        pendingRescued.clear()
        pendingBroken.clear()
        pendingExplodedBarrels.clear()
        pendingDestroyedTowers.clear()
        pendingDetonatedMines.clear()
        pendingOilWellDamage = {}
        pendingFoundSecrets.clear()
        pendingClearedAmbushes.clear()
        pendingShots = []
        seenShotIds.clear()
        world = createWorld(ms.stageId, ms.seed, ms.bossMaxHp)
        playSfx('start')
      }
      // 先同步關卡機關（油井、隱藏點、伏擊戰），避免後續 cameraX 同步時被舊狀態鎖住
      if (ms.oilWellHp && world.oilWells) {
        for (const ow of world.oilWells) {
          const srvHp = ms.oilWellHp[ow.id]
          if (typeof srvHp === 'number') {
            ow.hp = Math.min(ow.hp, srvHp)
            if (ow.hp <= 0 && !ow.destroyed) {
              ow.destroyed = true
              ow.hp = 0
              ow.collapseT = 0.22
              spawnExplosion(ow.x, ow.y - 34, 64, true)
              addFloatText(ow.x, ow.y - 84, 'OIL WELL DESTROYED!', '#fb923c')
            }
          }
        }
      }
      if (Array.isArray(ms.foundSecretIds) && world.secrets) {
        const fsSet = new Set(ms.foundSecretIds)
        for (const sc of world.secrets) {
          if (!sc.found && fsSet.has(sc.id)) {
            sc.found = true
            sc.hp = 0
          }
        }
      }
      if (Array.isArray(ms.clearedAmbushIds) && world.ambushes) {
        const caSet = new Set(ms.clearedAmbushIds)
        for (const amb of world.ambushes) {
          if (!amb.cleared && caSet.has(amb.id)) {
            amb.triggered = true
            amb.active = false
            amb.cleared = true
            for (const en of world.enemies) {
              if (en.alive && en.ambushId === amb.id) en.alive = false
            }
          }
        }
      }
      // 隊友端跟隨房主的伏擊觸發與波次（敵人 id 為確定性，與房主端一致）
      if (ms.hostUid && ms.hostUid !== me.uid && ms.ambushWaves && world.ambushes) {
        for (const amb of world.ambushes) {
          const w = ms.ambushWaves[amb.id]
          if (typeof w !== 'number' || amb.cleared) continue
          if (!amb.triggered) triggerAmbush(amb)
          while (amb.waveIdx < Math.min(w, (amb.waves || []).length - 1)) advanceAmbushWave(amb)
        }
      }

      // 同步世界鏡頭與進度（受本機尚未破壞油井與伏擊區上限保護）
      let localCamCap = world.stage.bossX - 240
      const localBlockWell = world.oilWells && world.oilWells.find((ow) => !ow.destroyed)
      if (localBlockWell) localCamCap = Math.min(localCamCap, localBlockWell.x - W + 115)
      if (world.ambushes) {
        for (const amb of world.ambushes) {
          if (amb.active) localCamCap = Math.min(localCamCap, amb.lockCamX)
        }
      }
      world.serverCamX = Math.max(world.serverCamX || 0, Math.min(ms.cameraX || 0, localCamCap))
      if (ms.bossActive && !world.boss.active) {
        // 街機式全隊集合：有人觸發 Boss 戰，落後的隊友直接空降到 Boss 區，和房主同場開打
        world.boss.active = true
        const arenaCam = world.stage.bossX - 240
        if (world.cameraX < arenaCam - 40) {
          world.cameraX = arenaCam
          const pl = world.player
          if (pl.inTank && !world.tank.destroyed) world.tank.x = arenaCam + 90
          pl.x = Math.max(pl.x, arenaCam + 70)
          pl.y = GROUND_Y - 80
          pl.vy = 0
          pl.invulnTimer = Math.max(pl.invulnTimer || 0, 2)
          world.bannerText = 'WARNING!'
          world.bannerSub = '全隊集合！' + world.boss.name
          world.bannerTimer = 2.4
          playSfx('start')
        }
      }
      if (ms.bossAttack && typeof ms.bossAttack.seq === 'number') world.remoteBossAttack = ms.bossAttack
      if (typeof ms.bossHp === 'number') {
        world.boss.hp = Math.min(world.boss.hp, ms.bossHp)
      }
      const kSet = new Set(ms.killedIds || [])
      for (const en of world.enemies) if (en.alive && kSet.has(en.id)) en.alive = false
      for (const eg of world.jungleEggs || []) if (eg.alive && kSet.has(eg.id)) eg.alive = false
      for (const sn of world.jungleSnakes || []) if (sn.alive && kSet.has(sn.id)) sn.alive = false
      const rSet = new Set(ms.rescuedPowIds || [])
      for (const pow of world.pows) {
        if (pow.tied && rSet.has(pow.id)) { pow.tied = false; pow.rescued = true; pow.saluteTimer = 0; if (pow.caged && pow.cageHp > 0) { pow.cageHp = 0; pow.cageBroken = true } }
      }
      const bSet = new Set(ms.brokenCrateIds || [])
      for (const cr of world.crates) {
        if (!cr.broken && bSet.has(cr.id)) {
          cr.broken = true
          spawnExplosion(cr.x, cr.y - 16, 18, false)
        }
      }
      const ebSet = new Set(ms.explodedBarrelIds || [])
      for (const br of world.barrels) {
        if (!br.exploded && ebSet.has(br.id)) {
          br.exploded = true
          spawnExplosion(br.x, br.y - 18, 68, true)
        }
      }
      const dtSet = new Set(ms.destroyedTowerIds || [])
      for (const pl of world.platforms) {
        if (pl.destructible && !pl.destroyed && dtSet.has('tw_' + pl.x)) {
          pl.destroyed = true
          pl.hp = 0
          pl.collapseT = 0.55
          spawnExplosion(pl.x + pl.w * 0.5, pl.y + 24, 44, true)
        }
      }
      const dmSet = new Set(ms.detonatedMineIds || [])
      if (world.mines) {
        for (const mn of world.mines) {
          if (mn.armed && mn.id && dmSet.has(mn.id)) {
            mn.armed = false
            spawnExplosion(mn.x, mn.y - 8, 56, true)
          }
        }
      }

      // 戰車狀態同步（非本人駕駛時跟隨伺服器平滑插值）
      if (ms.tank && ms.tank.driverUid !== me.uid) {
        const ty = ms.tank.y || GROUND_Y
        if (Math.abs(ms.tank.x - world.tank.x) > 180) {
          world.tank.x = ms.tank.x
          world.tank.y = ty
        }
        world.tank.tx = ms.tank.x
        world.tank.ty = ty
        world.tank.hp = ms.tank.hp
        world.tank.facing = ms.tank.facing
        world.tank.driverUid = ms.tank.driverUid
        world.tank.destroyed = ms.tank.destroyed
        if (world.player.inTank) world.player.inTank = false
      }

      // 遠端隊友列表
      const activeRemoteUids = new Set()
      const nowMs = Date.now()
      for (const pl of Object.values(ms.players || {})) {
        if (pl.uid === me.uid) {
          world.player.slot = pl.slot
          world.player.charId = charOf(pl)
          continue
        }
        activeRemoteUids.add(pl.uid)
        const ry = pl.y || GROUND_Y
        const rOnGnd = pl.onGround !== undefined ? Boolean(pl.onGround) : Math.abs(ry - findFloorInfo(pl.x, ry).y) < 8
        if (!world.remotes[pl.uid]) {
          world.remotes[pl.uid] = { ...pl, vy: pl.vy || 0, onGround: rOnGnd, tx: pl.x, ty: ry, y: ry, anim: 0, invulnTimer: pl.invuln ? 1 : 0, knifeTimer: 0, recoil: 0, grenadeTimer: 0, extrapT: 0, lastSeenMs: nowMs }
        } else {
          const rm = world.remotes[pl.uid]
          rm.tx = pl.x
          rm.ty = ry
          rm.vx = pl.vx
          rm.vy = pl.vy || 0
          rm.onGround = rOnGnd
          rm.extrapT = 0
          rm.facing = pl.facing
          rm.aimY = pl.aimY
          rm.crouch = pl.crouch
          rm.inTank = pl.inTank
          rm.alive = pl.alive
          rm.lives = pl.lives
          rm.weapon = pl.weapon
          rm.armor = pl.armor || 0
          rm.score = pl.score
          rm.slot = pl.slot
          rm.charId = charOf(pl)
          rm.name = pl.name
          rm.invulnTimer = pl.invuln ? 1 : 0
          if (pl.knife) rm.knifeTimer = 0.15
          rm.lastSeenMs = nowMs
        }
      }
      for (const uid of Object.keys(world.remotes)) {
        if (!activeRemoteUids.has(uid)) delete world.remotes[uid]
      }

      // 遠端隊友子彈與手榴彈可視化（僅視覺效果，不重複扣血）
      if (Array.isArray(ms.recentShots)) {
        for (const sh of ms.recentShots) {
          if (!sh || !sh.id || sh.uid === me.uid || seenShotIds.has(sh.id)) continue
          seenShotIds.add(sh.id)
          if (seenShotIds.size > 240) {
            const first = seenShotIds.values().next().value
            if (first !== undefined) seenShotIds.delete(first)
          }
          const rm = world.remotes[sh.uid]
          if (sh.kind === 'grenade' || sh.kind === 'shell') {
            world.grenades.push({
              x: sh.x,
              y: sh.y,
              vx: sh.vx,
              vy: sh.vy,
              bounces: sh.kind === 'shell' ? 0 : 1,
              isShell: sh.kind === 'shell',
              fromMe: false,
              life: sh.kind === 'shell' ? 1.6 : 1.4,
            })
            if (rm) rm.grenadeTimer = 0.26
          } else {
            const wp = WEAPONS[sh.weapon] ? sh.weapon : 'P'
            const ang = Math.atan2(sh.vy || 0, sh.vx || 1)
            const spd = Math.hypot(sh.vx || 0, sh.vy || 0) || (WEAPONS[wp] || WEAPONS.P).speed
            if (wp === 'S') {
              for (const sOff of [-0.14, 0, 0.14]) {
                const a = ang + sOff
                world.bullets.push({
                  x: sh.x, y: sh.y,
                  vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
                  dmg: 0, type: 'S', life: 0.22, fromMe: false, radius: 24,
                  hitSet: new Set(),
                })
              }
            } else {
              world.bullets.push({
                x: sh.x,
                y: sh.y,
                vx: sh.vx,
                vy: sh.vy,
                dmg: 0,
                type: wp,
                life: wp === 'F' ? 0.42 : wp === 'R' ? 1.2 : 0.9,
                fromMe: false,
                radius: wp === 'F' ? 15 : 10,
                hitSet: wp === 'F' ? new Set() : undefined,
              })
            }
            spawnMuzzleFlash(sh.x, sh.y, ang, wp === 'S' ? 24 : 16, (WEAPONS[wp] || WEAPONS.P).color)
            if (rm) rm.recoil = 0.55
          }
        }
      }

      // 房主存活敵兵位置同步（非房主套用）
      if (ms.hostUid && ms.hostUid !== me.uid && Array.isArray(ms.liveEnemies)) {
        const snapMap = new Map()
        for (const sn of ms.liveEnemies) snapMap.set(sn.id, sn)
        // 房主有、本機沒有的敵人（如卡車放兵）→ 依快照補生成，確保大家看到同一批敵人
        const knownIds = new Set(world.enemies.map((e) => e.id))
        const killedSet = new Set(ms.killedIds || [])
        for (const sn of ms.liveEnemies) {
          if (knownIds.has(sn.id) || killedSet.has(sn.id) || !sn.type) continue
          const ambM = /^amb_(amb_\d+)_/.exec(sn.id)
          world.enemies.push({
            id: sn.id, type: sn.type, x: sn.x, y: sn.y, vx: 0, vy: 0,
            hp: sn.hp, maxHp: sn.maxHp || sn.hp, facing: sn.facing,
            fireCd: 1.5 + Math.random(), aimGlint: 0, flash: 0, anim: 0,
            phase: Math.random() * 6.28, alive: true, score: 200, baseY: sn.y,
            ambushId: ambM ? ambM[1] : undefined, enteredAmbush: true,
          })
        }
        for (const en of world.enemies) {
          if (!en.alive) continue
          const sn = snapMap.get(en.id)
          if (sn) {
            en.tx = sn.x
            en.ty = sn.y
            en.facing = sn.facing
            en.hp = Math.min(en.hp, sn.hp)
            en.syncedAt = nowMs
          }
        }
      }
    } else if (ms.status === 'victory' && world && world.status !== 'victory') {
      world.status = 'victory'
      world.boss.hp = 0
      world.boss.dead = true
      world.bannerText = 'MISSION COMPLETE!'
      world.bannerSub = '小隊合作過關！可點「📣 公佈戰報」'
      world.bannerTimer = 99
      playSfx('victory')
    } else if (ms.status === 'gameover' && world && world.status !== 'gameover') {
      world.status = 'gameover'
      world.bannerText = 'MISSION FAILED'
      world.bannerSub = '全隊陣亡・點擊「🚀 開始任務」再戰！'
      world.bannerTimer = 99
    } else if (ms.status === 'lobby' && !localMode) {
      const wasWorld = Boolean(world)
      world = null
      activeRound = 0
      if (wasWorld) resetLobbyCarousel()
    }
  }

  async function syncToServer() {
    if (!world || localMode || !roomState || roomState.status !== 'playing') return
    const useWs = Boolean(api.isWsOpen && api.isWsOpen())
    if (!useWs && syncInFlight) return
    if (!useWs) syncInFlight = true
    lastSyncStartMs = performance.now()
    const me = api.getMe ? api.getMe() : { uid: 'local' }
    const p = world.player
    const tk = world.tank
    const bossDmg = pendingBossDamage
    const bossAtk = pendingBossAttack
    pendingBossAttack = null
    const killed = Array.from(pendingKilled)
    const rescued = Array.from(pendingRescued)
    const broken = Array.from(pendingBroken)
    const explodedBarrels = Array.from(pendingExplodedBarrels)
    const destroyedTowers = Array.from(pendingDestroyedTowers)
    const detonatedMines = Array.from(pendingDetonatedMines)
    const oilDmg = pendingOilWellDamage
    const foundSec = Array.from(pendingFoundSecrets)
    const clearedAmb = Array.from(pendingClearedAmbushes)
    const shots = pendingShots
    const tAction = pendingTankAction
    pendingBossDamage = 0
    pendingKilled.clear()
    pendingRescued.clear()
    pendingBroken.clear()
    pendingExplodedBarrels.clear()
    pendingDestroyedTowers.clear()
    pendingDetonatedMines.clear()
    pendingOilWellDamage = {}
    pendingFoundSecrets.clear()
    pendingClearedAmbushes.clear()
    pendingShots = []
    pendingTankAction = 'none'

    let liveEnemies
    if (roomState.hostUid === me.uid) {
      liveEnemies = []
      for (const en of world.enemies) {
        if (!en.alive) continue
        if (en.x < world.cameraX - 60 || en.x > world.cameraX + W + 120) continue
        liveEnemies.push({
          id: en.id,
          type: en.type,
          maxHp: en.maxHp,
          x: Math.round(en.x),
          y: Math.round(en.y),
          vx: Math.round(en.vx || 0),
          facing: en.facing || -1,
          hp: Math.max(0, Math.ceil(en.hp || 0)),
        })
        if (liveEnemies.length >= 24) break
      }
    }

    const payload = {
      x: Math.round(p.x),
      y: Math.round(p.y),
      vx: Math.round(p.vx),
      vy: Math.round(p.vy),
      facing: p.facing,
      aimY: p.aimY,
      crouch: p.crouch,
      onGround: Boolean(p.onGround),
      shooting: keys.fire,
      knife: p.knifeTimer > 0,
      inTank: p.inTank,
      alive: p.alive,
      invuln: p.invulnTimer > 0,
      lives: p.lives,
      weapon: p.weapon,
      ammo: p.ammo,
      grenades: p.grenades,
      armor: p.armor || 0,
      coins: p.coins || 0,
      score: p.score,
      kills: p.kills,
      pows: p.pows,
      cameraX: Math.round(world.cameraX),
      bossDamage: bossDmg,
      bossActive: world.boss.active,
      killedIds: killed,
      rescuedPowIds: rescued,
      brokenCrateIds: broken,
      explodedBarrelIds: explodedBarrels,
      destroyedTowerIds: destroyedTowers,
      detonatedMineIds: detonatedMines,
      oilWellDamage: oilDmg,
      foundSecretIds: foundSec,
      clearedAmbushIds: clearedAmb,
      shots,
      liveEnemies,
      bossAttack: roomState.hostUid === me.uid && bossAtk ? bossAtk : undefined,
      ambushWaves: roomState.hostUid === me.uid && world.ambushes ? Object.fromEntries(world.ambushes.filter((a) => a.triggered).map((a) => [a.id, a.waveIdx || 0])) : undefined,
      tank: {
        x: Math.round(tk.x),
        y: Math.round(tk.y),
        hp: tk.hp,
        facing: tk.facing,
        destroyed: tk.destroyed,
        action: tAction,
      },
    }

    if (useWs && api.sendWs('metal/sync', payload)) {
      return
    }

    try {
      const res = await api.post('metal/sync', payload)
      if (res && res.metal) applyServerState(res.metal)
    } catch {
      // 網路短暫失敗時保留增量下次補送
      pendingBossDamage += bossDmg
      killed.forEach((id) => pendingKilled.add(id))
      rescued.forEach((id) => pendingRescued.add(id))
      broken.forEach((id) => pendingBroken.add(id))
      explodedBarrels.forEach((id) => pendingExplodedBarrels.add(id))
      destroyedTowers.forEach((id) => pendingDestroyedTowers.add(id))
      detonatedMines.forEach((id) => pendingDetonatedMines.add(id))
      for (const [id, d] of Object.entries(oilDmg)) {
        pendingOilWellDamage[id] = (pendingOilWellDamage[id] || 0) + d
      }
      foundSec.forEach((id) => pendingFoundSecrets.add(id))
      clearedAmb.forEach((id) => pendingClearedAmbushes.add(id))
    } finally {
      syncInFlight = false
    }
  }

  let resetConfirmTimer = null
  let resetConfirmPending = false
  const resultEl = $('metal-result')
  let lastResultKey = ''
  let dismissedResultKey = ''

  function fmtResultTime(sec) {
    const total = Math.max(0, Math.floor(Number(sec) || 0))
    return String(Math.floor(total / 60)).padStart(2, '0') + ':' + String(total % 60).padStart(2, '0')
  }
  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  }
  function startLocalWorld(stageId, carry) {
    const st = STAGES[stageId] || STAGES.jungle
    const prev = carry ? world : null
    const carryScore = prev && prev.player ? prev.player.score : 0
    const carryLives = prev && prev.player ? Math.max(3, prev.player.lives) : 3
    selectedStageId = st.id
    document.querySelectorAll('[data-mstage]').forEach((b) => b.classList.toggle('pri', b.getAttribute('data-mstage') === st.id))
    world = createWorld(st.id, ((Date.now() + Math.floor(Math.random() * 50000)) % 99991) || 1)
    if (carry) {
      world.player.score = carryScore
      world.player.lives = carryLives
    }
    lastResultKey = ''
    dismissedResultKey = ''
    setPaused(false)
    updateResultPanel()
    playSfx('start')
  }
  function updateResultPanel() {
    if (!resultEl) return
    const onlineDone = !localMode && roomState && (roomState.status === 'victory' || roomState.status === 'gameover')
    const done = localMode ? Boolean(world && world.status !== 'playing') : Boolean(onlineDone)
    if (!done) {
      if (lastResultKey !== '') {
        lastResultKey = ''
        resultEl.classList.add('hidden')
      }
      return
    }
    const victory = localMode ? Boolean(world && world.status === 'victory') : roomState.status === 'victory'
    const st = (world && world.stage) || STAGES[(roomState && roomState.stageId) || selectedStageId] || STAGES.jungle
    const p = world ? world.player : null
    const me = api.getMe ? api.getMe() : { uid: 'local' }
    let rows = []
    if (localMode || !roomState || !roomState.players) {
      if (p) rows.push({ name: p.name || '你', slot: p.slot || 0, score: p.score || 0, kills: p.kills || 0, pows: p.pows || 0, coins: p.coins || 0 })
    } else {
      rows = Object.values(roomState.players).map((pl) => ({
        name: pl.name, slot: pl.slot || 0, score: pl.score || 0, kills: pl.kills || 0, pows: pl.pows || 0, coins: pl.coins || 0,
      }))
      rows.sort((a, b) => b.score - a.score)
    }
    const myOnline = !localMode && roomState && roomState.players && roomState.players[me.uid]
    const main = p && myOnline
      ? {
          score: Math.max(p.score || 0, myOnline.score || 0),
          kills: Math.max(p.kills || 0, myOnline.kills || 0),
          pows: Math.max(p.pows || 0, myOnline.pows || 0),
          coins: Math.max(p.coins || 0, myOnline.coins || 0),
        }
      : p
        ? { score: p.score || 0, kills: p.kills || 0, pows: p.pows || 0, coins: p.coins || 0 }
        : (myOnline || rows[0] || { score: 0, kills: 0, pows: 0, coins: 0 })
    const elapsed = localMode
      ? (world ? (world.finishTime != null ? world.finishTime : (world.time || 0)) : 0)
      : Math.max(0, (((roomState && roomState.finishedAt) || Date.now()) - ((roomState && roomState.startedAt) || Date.now())) / 1000)
    const key = (localMode ? 'local' : 'online') + '|' + (victory ? 'v' : 'g') + '|' + st.id + '|' + Math.round(elapsed * 10) + '|' + Math.round(main.score) + '|' + Math.round(main.kills) + '|' + Math.round(main.pows) + '|' + Math.round(main.coins) + '|' + rows.map((r) => r.name + ':' + r.score + ':' + r.kills + ':' + r.pows + ':' + r.coins).join(',')
    if (key === lastResultKey) return
    lastResultKey = key
    if (key === dismissedResultKey) {
      resultEl.classList.add('hidden')
      return
    }
    const statBox = (label, val) => '<div class="metal-result-stat"><small>' + label + '</small><b>' + escHtml(val) + '</b></div>'
    const rowHtml = rows.map((r) => {
      const sm = SLOT_META[r.slot] || SLOT_META[0]
      return '<div style="color:' + sm.color + '">' + escHtml(sm.tag) + ' ' + escHtml(r.name) + ' — <b>' + Math.round(r.score).toLocaleString() + '</b> 分・擊殺 ' + r.kills + '・戰俘 ' + r.pows + '・金幣 ' + r.coins + '</div>'
    }).join('')
    const isHost = Boolean(roomState && roomState.hostUid === me.uid)
    const canNext = localMode || isHost
    const html = '<div class="metal-result-card">' +
      '<div class="metal-result-title' + (victory ? '' : ' fail') + '">' + (victory ? '🏆 MISSION COMPLETE!' : '💀 MISSION FAILED') + '</div>' +
      '<div class="metal-result-sub">' + escHtml(st.name) + '・耗時 ' + fmtResultTime(elapsed) + '・' + (localMode ? '單機演練' : '多人合作') + '</div>' +
      '<div class="metal-result-stats">' +
        statBox('本局得分', Math.round(main.score).toLocaleString()) +
        statBox('擊殺敵人', main.kills) +
        statBox('解救戰俘', main.pows) +
        statBox('金幣', main.coins) +
      '</div>' +
      '<div class="metal-result-rows">' + (rowHtml || '<span class="muted">尚無隊員資料</span>') + '</div>' +
      '<div class="metal-result-actions">' +
        '<button class="btn pri sm" data-mres="retry">↻ ' + (localMode ? '再戰本關' : '準備再戰') + '</button>' +
        (canNext ? '<button class="btn sm" data-mres="next">⏭ 下一關</button>' : '') +
        (!localMode ? '<button class="btn sm" data-mres="share">📣 公佈戰報</button>' : '') +
        '<button class="btn sm" data-mres="close">✕ 關閉</button>' +
      '</div>' +
    '</div>'
    resultEl.innerHTML = html
    resultEl.classList.remove('hidden')
  }
  function bindResultPanel() {
    if (!resultEl) return
    resultEl.addEventListener('click', async (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('[data-mres]') : null
      if (!btn) return
      e.preventDefault()
      btn.blur()
      const act = btn.getAttribute('data-mres')
      if (act === 'close') {
        dismissedResultKey = lastResultKey
        resultEl.classList.add('hidden')
        return
      }
      if (act === 'share') {
        const r = await api.post('metal/share', {})
        if (r && r.ok) api.toast('已公佈鋼鐵突擊戰報到群組！')
        return
      }
      const me = api.getMe ? api.getMe() : { uid: 'local' }
      if (localMode) {
        if (act === 'retry') {
          const cur = selectedStageId && STAGES[selectedStageId] ? selectedStageId : (world && world.stage ? world.stage.id : 'jungle')
          startLocalWorld(cur, false)
        } else if (act === 'next') {
          const orderIds = ['jungle', 'beach', 'desert', 'citadel']
          const curId = world && world.stage ? world.stage.id : selectedStageId
          const next = orderIds[(orderIds.indexOf(curId) + 1) % orderIds.length]
          startLocalWorld(next, true)
        }
        return
      }
      if (act === 'retry') {
        const host = Boolean(roomState && roomState.hostUid === me.uid)
        const r = await api.post(host ? 'metal/start' : 'metal/ready', host ? { charId: selectedChar } : { ready: true })
        if (r && r.error) api.toast(r.error)
      } else if (act === 'next') {
        if (!roomState || roomState.hostUid !== me.uid) {
          api.toast('等待房主開始下一關')
          return
        }
        const orderIds = ['jungle', 'beach', 'desert', 'citadel']
        const curId = (roomState && roomState.stageId) || 'jungle'
        const next = orderIds[(orderIds.indexOf(curId) + 1) % orderIds.length]
        const cfg = await api.post('metal/config', { stageId: next })
        if (cfg && cfg.ok) {
          const r = await api.post('metal/start', { charId: selectedChar })
          if (r && r.error) api.toast(r.error)
        }
      }
    })
  }

  function updateLobbyUi(ms) {
    const inPlay = Boolean(isMetalActive() && (ms.status === 'playing' || (localMode && world && world.status === 'playing')))
    if (isMetalActive()) {
      document.body.classList.toggle('in-play', inPlay)
      if (!inPlay) document.body.classList.remove('landscape-force', 'landscape-off')
    }
    const me = api.getMe ? api.getMe() : { uid: 'local' }
    const players = Object.values(ms.players || {}).sort((a, b) => a.slot - b.slot)
    const myPlayer = ms.players && ms.players[me.uid]
    const joined = Boolean(myPlayer)
    const key = ms.status + '|' + ms.stageId + '|' + (ms.hostUid || '') + '|' + me.uid + '|' + (localMode ? 1 : 0) + '|' + players.map((p) => p.uid + ':' + p.slot + ':' + charOf(p) + ':' + (p.ready ? 1 : 0) + ':' + (p.score || 0) + ':' + (p.kills || 0) + ':' + (p.pows || 0)).join(',') + '|' + (ms.launchAt || 0)
    const nowMs = Date.now()
    if (key === lastLobbyKey) return
    if (ms.status === 'playing' && lastLobbyKey.startsWith('playing|' + ms.stageId + '|') && nowMs - lastLobbyDomMs < 1000 && players.length === lastLobbyKey.split('|')[5].split(',').filter(Boolean).length) {
      return
    }
    lastLobbyKey = key
    lastLobbyDomMs = nowMs
    const stEl = $('metal-st')
    const rosterEl = $('metal-roster')
    const st = STAGES[ms.stageId] || STAGES.jungle
    if (stEl) {
      if (localMode) {
        stEl.textContent = '🪖 鋼鐵突擊・單機演練模式（未連線）'
      } else {
        const tag = ms.status === 'playing' ? '🔥 激戰中' : ms.status === 'victory' ? '🏆 任務完成' : ms.status === 'gameover' ? '💀 任務失敗' : '🪖 大廳待機'
        stEl.textContent = '🪖 鋼鐵突擊 IRON SQUAD・' + st.name + '・' + tag + '（' + players.length + '/4 人）'
      }
    }
    if (rosterEl) {
      if (players.length === 0) {
        rosterEl.innerHTML = '目前尚無隊員，點「🙋 加入小隊」或直接「🚀 直接出擊」即可出擊（最多 4 人群組同房合作）！'
      } else {
        const charCount = {}
        players.forEach((p) => { const c = charOf(p); charCount[c] = (charCount[c] || 0) + 1 })
        const inLobby = ms.status !== 'playing'
        rosterEl.innerHTML = players.map((p) => {
          const sMeta = SLOT_META[p.slot] || SLOT_META[0]
          const cMeta = CHAR_META[charOf(p)]
          const dot = '<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:' + sMeta.color + ';margin-right:4px;vertical-align:middle"></span>'
          const badge = dot + '<b style="color:' + sMeta.color + '">' + sMeta.tag + '</b> ' + cMeta.name + (charCount[charOf(p)] > 1 ? '<span class="muted">（同角色，看顏色）</span>' : '')
          const tags = (p.uid === ms.hostUid ? ' 👑' : '') + (p.uid === me.uid ? ' (你)' : '')
          const tail = inLobby
            ? (p.uid === ms.hostUid ? ' — 房主' : p.ready ? ' — ✔ 準備好了' : ' — … 尚未準備')
            : ' — ' + (p.score || 0).toLocaleString() + ' 分（擊殺 ' + (p.kills || 0) + ' / 戰俘 ' + (p.pows || 0) + '）'
          return badge + '・' + String(p.name || '').replace(/[<>&]/g, '') + tags + tail
        }).join('<br>')
      }
    }
    const joinBtn = $('metal-join')
    const startBtn = $('metal-start')
    const resetBtn = $('metal-reset')
    if (joinBtn && startBtn) {
      if (ms.status === 'playing') {
        if (joined) {
          joinBtn.textContent = '🚪 退出小隊'
          joinBtn.classList.remove('pri')
          joinBtn.disabled = false
          startBtn.textContent = '🔥 任務進行中'
          startBtn.classList.remove('pri')
          startBtn.disabled = true
        } else if (players.length < 4) {
          joinBtn.textContent = '⚡ 中途空降支援 (' + players.length + '/4)'
          joinBtn.classList.add('pri')
          joinBtn.disabled = false
          startBtn.textContent = '🔥 任務進行中'
          startBtn.classList.remove('pri')
          startBtn.disabled = true
        } else {
          joinBtn.textContent = '小隊已滿 (4/4)'
          joinBtn.classList.remove('pri')
          joinBtn.disabled = true
          startBtn.textContent = '👀 觀戰中'
          startBtn.classList.remove('pri')
          startBtn.disabled = true
        }
      } else {
        startBtn.disabled = false
        joinBtn.disabled = false
        if (joined) {
          joinBtn.textContent = '🚪 退出小隊（P' + ((myPlayer.slot || 0) + 1) + '）'
          joinBtn.classList.remove('pri')
          const isHost = ms.hostUid === me.uid
          if (ms.launchAt) {
            startBtn.textContent = '⏳ 倒數中…'
            startBtn.classList.add('pri')
            startBtn.disabled = isHost
          } else if (isHost || players.length <= 1) {
            const readyN = players.filter((p) => p.ready || p.uid === ms.hostUid).length
            startBtn.textContent = players.length <= 1 ? '🚀 開始任務' : '🚀 開始任務（' + readyN + '/' + players.length + ' 準備）'
            startBtn.classList.add('pri')
          } else {
            startBtn.textContent = myPlayer.ready ? '↩️ 取消準備' : '✋ 準備好了'
            startBtn.classList.toggle('pri', !myPlayer.ready)
          }
        } else {
          joinBtn.textContent = '🙋 加入小隊'
          joinBtn.classList.add('pri')
          startBtn.textContent = '🚀 直接出擊'
          startBtn.classList.remove('pri')
        }
      }
    }
    if (resetBtn && !resetConfirmPending) {
      resetBtn.textContent = ms.status === 'playing' ? '結束本局' : '回大廳'
      resetBtn.disabled = ms.status === 'lobby' && !localMode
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
    KeyF: 'knife', KeyU: 'knife', KeyV: 'knife',
    KeyK: 'jump', KeyX: 'jump',
    KeyL: 'grenade', KeyC: 'grenade',
    KeyE: 'tank', ShiftLeft: 'tank', ShiftRight: 'tank',
  }

  const playedStages = new Set()

  function isMetalActive() {
    const panel = $('p-metal')
    return Boolean(panel && panel.classList.contains('active'))
  }

  window.addEventListener('keydown', (e) => {
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return
    if (!isMetalActive()) return
    if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat && world && world.status === 'playing') {
      e.preventDefault()
      setPaused(!paused)
      return
    }
    if (paused) return
    if (e.code === 'KeyN' && world && world.status === 'victory' && localMode) {
      e.preventDefault()
      const order = ['jungle', 'beach', 'desert', 'citadel']
      // 隨機挑下一關（避開剛玩過的，打完一輪才重複）
      playedStages.add(world.stageId)
      let pool = order.filter((id) => !playedStages.has(id))
      if (pool.length === 0) {
        playedStages.clear()
        playedStages.add(world.stageId)
        pool = order.filter((id) => id !== world.stageId)
      }
      const nextStage = pool[Math.floor(Math.random() * pool.length)]
      const carryScore = world.player.score
      const carryLives = Math.max(3, world.player.lives)
      selectedStage = nextStage
      document.querySelectorAll('[data-mstage]').forEach((b) => b.classList.toggle('pri', b.getAttribute('data-mstage') === nextStage))
      world = createWorld(nextStage, ((Date.now() + Math.floor(Math.random() * 50000)) % 99991) || 1)
      world.player.score = carryScore
      world.player.lives = carryLives
      playSfx('start')
      return
    }
    // 補給站：靠近時按 1／2／3 購買（各自用自己的金幣，每項限購一次）
    if (world && world.supply && world.supply.near && /^(Digit|Numpad)[1-3]$/.test(e.code)) {
      e.preventDefault()
      buySupply(Number(e.code.slice(-1)) - 1)
      return
    }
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
  // ── 手機觸控：左側 8 向虛擬搖桿（移動＋斜上瞄準）＋右側多指動作按鈕 ──
  const clearMoveKeys = () => {
    keys.left = false
    keys.right = false
    keys.up = false
    keys.down = false
  }
  const stickEl = $('mp-stick')
  const knobEl = $('mp-knob')
  let stickPid = null
  function updateStick(clientX, clientY) {
    if (!stickEl || !knobEl) return
    const rect = stickEl.getBoundingClientRect()
    const cx = rect.left + rect.width / 2
    const cy = rect.top + rect.height / 2
    const maxR = Math.max(24, rect.width * 0.34)
    let dx = clientX - cx
    let dy = clientY - cy
    const dist = Math.hypot(dx, dy)
    if (dist > maxR) {
      dx = (dx / dist) * maxR
      dy = (dy / dist) * maxR
    }
    knobEl.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)'
    const nx = dx / maxR
    const ny = dy / maxR
    keys.left = nx < -0.34
    keys.right = nx > 0.34
    keys.up = ny < -0.34
    keys.down = ny > 0.34
    // 斜向稍微放寬判定，讓跑動＋斜上瞄準更容易觸發
    if (Math.abs(nx) > 0.22 && Math.abs(ny) > 0.22) {
      if (nx < 0) keys.left = true
      if (nx > 0) keys.right = true
      if (ny < 0) keys.up = true
      if (ny > 0) keys.down = true
    }
  }
  if (stickEl && knobEl) {
    stickEl.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      e.preventDefault()
      if (stickPid !== null) return
      stickPid = e.pointerId
      try { stickEl.setPointerCapture(e.pointerId) } catch {}
      stickEl.classList.add('active')
      updateStick(e.clientX, e.clientY)
      if (navigator.vibrate) navigator.vibrate(6)
    })
    stickEl.addEventListener('pointermove', (e) => {
      if (e.pointerId !== stickPid) return
      e.preventDefault()
      updateStick(e.clientX, e.clientY)
    })
    const endStick = (e) => {
      if (e.pointerId !== stickPid) return
      stickPid = null
      clearMoveKeys()
      knobEl.style.transform = ''
      stickEl.classList.remove('active')
    }
    stickEl.addEventListener('pointerup', endStick)
    stickEl.addEventListener('pointercancel', endStick)
    stickEl.addEventListener('lostpointercapture', endStick)
    stickEl.addEventListener('contextmenu', (e) => e.preventDefault())
  }

  const actionButtons = [
    ['mp-fire', 'fire', false],
    ['mp-jump', 'jump', true],
    ['mp-knife', 'knife', true],
    ['mp-bomb', 'grenade', true],
    ['mp-tank', 'tank', true],
  ]
  const actionResetters = []
  actionButtons.forEach(([id, k, pulse]) => {
    const el = $(id)
    if (!el) return
    const pointers = new Set()
    let releaseTimer = null
    actionResetters.push(() => {
      pointers.clear()
      if (releaseTimer) { clearTimeout(releaseTimer); releaseTimer = null }
      el.classList.remove('held')
    })
    const down = (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      e.preventDefault()
      try { el.setPointerCapture(e.pointerId) } catch {}
      pointers.add(e.pointerId)
      if (releaseTimer) { clearTimeout(releaseTimer); releaseTimer = null }
      keys[k] = true
      el.classList.add('held')
      if (navigator.vibrate) navigator.vibrate(8)
    }
    const up = (e) => {
      if (!pointers.has(e.pointerId)) return
      pointers.delete(e.pointerId)
      if (pointers.size > 0) return
      el.classList.remove('held')
      if (pulse) {
        // 單發動作維持至少 45ms，避免 pointerdown/up 落在同一幀而漏觸發
        releaseTimer = setTimeout(() => { keys[k] = false; releaseTimer = null }, 45)
      } else {
        keys[k] = false
      }
    }
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    el.addEventListener('lostpointercapture', up)
    el.addEventListener('contextmenu', (e) => e.preventDefault())
  })

  const resetTouchState = () => {
    Object.keys(keys).forEach((k) => { keys[k] = false })
    actionResetters.forEach((fn) => fn())
    stickPid = null
    if (knobEl) knobEl.style.transform = ''
    if (stickEl) stickEl.classList.remove('active')
    document.querySelectorAll('.mp-act.held').forEach((el) => el.classList.remove('held'))
  }
  const pauseEl = $('metal-pause')
  const blurHintEl = $('metal-blur-hint')
  let blurHintTimer = null
  function isSoloPlaying() {
    return Boolean(world && world.status === 'playing' && (localMode || Object.keys(world.remotes || {}).length === 0))
  }
  function showBlurHint(msg) {
    if (!blurHintEl) return
    blurHintEl.textContent = msg
    blurHintEl.classList.remove('hidden')
    clearTimeout(blurHintTimer)
    blurHintTimer = setTimeout(() => blurHintEl.classList.add('hidden'), 2600)
  }
  function setPaused(next) {
    if (next && !isSoloPlaying()) {
      api.toast('多人合作中無法暫停')
      return
    }
    paused = Boolean(next)
    if (paused) resetTouchState()
    if (pauseEl) pauseEl.classList.toggle('hidden', !paused)
    const pBtn = $('metal-pause-btn')
    if (pBtn) pBtn.textContent = paused ? '▶ 繼續' : '⏸ 暫停'
  }
  window.addEventListener('blur', resetTouchState)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      resetTouchState()
      if (isSoloPlaying() && !paused) setPaused(true)
    } else if (isMetalActive() && world && world.status === 'playing' && !localMode && Object.keys(world.remotes || {}).length > 0) {
      if (world.player) world.player.invulnTimer = Math.max(world.player.invulnTimer || 0, 1.5)
      showBlurHint('⚠️ 已返回戰場（多人合作不會暫停）')
    }
  })
  consoleEl.addEventListener('contextmenu', (e) => e.preventDefault())

  // 房間動作按鈕
  const bindBtn = (id, fn) => { const el = $(id); if (el) el.onclick = (e) => { el.blur(); return fn(e) } }
  bindBtn('metal-join', async () => {
    const me = api.getMe ? api.getMe() : { uid: 'local' }
    const joined = Boolean(roomState && roomState.players && roomState.players[me.uid])
    const r = await api.post(joined ? 'metal/leave' : 'metal/join', { charId: selectedChar })
    if (r && !r.ok && r.error) api.toast(r.error)
  })
  bindBtn('metal-start', async () => {
    if (roomState && roomState.status === 'playing') return
    const me = api.getMe ? api.getMe() : { uid: 'local' }
    const mine = roomState && roomState.players ? roomState.players[me.uid] : null
    const nPlayers = roomState && roomState.players ? Object.keys(roomState.players).length : 0
    if (!localMode && mine && roomState.hostUid !== me.uid && nPlayers > 1) {
      // 非房主：切換準備
      const rr = await api.post('metal/ready', { ready: !mine.ready })
      if (rr && !rr.ok && rr.error) api.toast(rr.error)
      return
    }
    const r = await api.post('metal/start', { charId: selectedChar })
    if (!r || !r.ok) {
      // 未登入或離線環境自動啟用單機試玩（採用目前所選 4 大關卡）
      localMode = true
      setPaused(false)
      const sid = selectedStageId || (roomState && roomState.stageId) || 'jungle'
      const st = STAGES[sid] || STAGES.jungle
      world = createWorld(st.id, ((Date.now() + Math.floor(Math.random() * 50000)) % 99991) || 1)
      playSfx('start')
      updateLobbyUi(roomState || { status: 'lobby', stageId: st.id, players: {} })
      api.toast('已啟動單機演練：' + st.name)
    }
  })
  bindBtn('metal-reset', async () => {
    if (!localMode && roomState && roomState.status === 'playing' && !resetConfirmPending) {
      resetConfirmPending = true
      const resetBtn = $('metal-reset')
      if (resetBtn) resetBtn.textContent = '⚠️ 再點一次結束本局'
      clearTimeout(resetConfirmTimer)
      resetConfirmTimer = setTimeout(() => {
        resetConfirmPending = false
        if (resetBtn) resetBtn.textContent = (roomState && roomState.status === 'playing') ? '結束本局' : '回大廳'
      }, 3000)
      return
    }
    clearTimeout(resetConfirmTimer)
    resetConfirmPending = false
    setPaused(false)
    localMode = false
    world = null
    resetLobbyCarousel()
    await api.post('metal/reset', {})
  })
  bindBtn('metal-share', async () => {
    const r = await api.post('metal/share', {})
    if (r && r.ok) api.toast('已公佈鋼鐵突擊戰報到群組！')
  })
  const tryLockLandscape = () => {
    try {
      if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {})
    } catch {}
  }
  bindBtn('metal-fs', () => {
    if (document.fullscreenElement) {
      document.body.classList.remove('landscape-force')
      document.exitFullscreen().catch(() => {})
      try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock() } catch {}
    } else {
      document.body.classList.remove('landscape-off')
      document.body.classList.add('landscape-force')
      if (consoleEl.requestFullscreen) {
        const req = consoleEl.requestFullscreen()
        if (req && req.then) req.then(tryLockLandscape).catch(() => {})
        else tryLockLandscape()
      } else {
        tryLockLandscape()
      }
    }
  })
  document.querySelectorAll('[data-mstage]').forEach((btn) => {
    btn.addEventListener('click', () => {
      btn.blur()
      const stageId = btn.getAttribute('data-mstage')
      if (!stageId || !STAGES[stageId]) return
      selectedStageId = stageId
      lobbyStageManual = true
      const idx = LOBBY_STAGE_ORDER.indexOf(stageId)
      if (idx >= 0) {
        lobbyCoverIdx = idx
        lobbyCoverAt = performance.now()
      }
      document.querySelectorAll('[data-mstage]').forEach((b) => {
        b.classList.toggle('pri', b.getAttribute('data-mstage') === stageId)
      })
      api.post('metal/config', { stageId })
    })
  })
  document.querySelectorAll('[data-mchar]').forEach((btn) => {
    btn.addEventListener('click', () => {
      btn.blur()
      pickChar(Number(btn.getAttribute('data-mchar')))
    })
  })
  function pickChar(c) {
      if (![0, 1, 2, 3].includes(c)) return
      selectedChar = c
      try { localStorage.setItem(CHAR_STORE_KEY, String(c)) } catch {}
      syncCharButtons()
      if (world && world.player && (localMode || !roomState || roomState.status !== 'playing')) world.player.charId = c
      const me = api.getMe ? api.getMe() : { uid: 'local' }
      if (!localMode && roomState && roomState.players && roomState.players[me.uid]) {
        if (roomState.status === 'playing') api.toast('任務進行中，下一局才會換角色')
        else api.post('metal/char', { charId: c })
      }
      playSfx('pickup')
  }
  // 大廳畫面上直接點角色卡選人；任務中點補給站選項購買
  cv.addEventListener('click', (e) => {
    const rect = cv.getBoundingClientRect()
    const x = ((e.clientX - rect.left) / rect.width) * W
    const y = ((e.clientY - rect.top) / rect.height) * H
    if (world) {
      if (world.supply && world.supply.near && world.status === 'playing') {
        const hit = supplyOptionRects().find((rc) => x >= rc.x && x <= rc.x + rc.w && y >= rc.y && y <= rc.y + rc.h)
        if (hit && supplyItemState(hit.idx).can) buySupply(hit.idx)
      }
      return
    }
    const hit = charCardRects().findIndex((rc) => x >= rc.x && x <= rc.x + rc.w && y >= rc.y && y <= rc.y + rc.h)
    if (hit >= 0) {
      pickChar(hit)
      return
    }
    // 大廳點封面照：切換下一場景（並選定該關卡、停止自動輪播）
    if (y < 288) {
      const curId = lobbyShownStage || selectedStageId || 'jungle'
      const idx = LOBBY_STAGE_ORDER.indexOf(curId)
      const nextIdx = (idx + 1) % LOBBY_STAGE_ORDER.length
      const nextId = LOBBY_STAGE_ORDER[nextIdx]
      selectedStageId = nextId
      lobbyStageManual = true
      lobbyCoverIdx = nextIdx
      lobbyCoverAt = performance.now()
      document.querySelectorAll('[data-mstage]').forEach((b) => b.classList.toggle('pri', b.getAttribute('data-mstage') === nextId))
      api.post('metal/config', { stageId: nextId })
      playSfx('pickup')
    }
  })
  function syncCharButtons() {
    document.querySelectorAll('[data-mchar]').forEach((b) => {
      b.classList.toggle('pri', Number(b.getAttribute('data-mchar')) === selectedChar)
    })
  }
  syncCharButtons()
  syncAudioUi()
  bindResultPanel()
  bindBtn('metal-pause-btn', () => {
    if (!world || world.status !== 'playing') return
    setPaused(!paused)
  })
  bindBtn('metal-bgm-btn', () => {
    audioPrefs.bgm = !audioPrefs.bgm
    saveAudioPrefs()
    syncAudioUi()
  })
  bindBtn('metal-sfx-btn', () => {
    audioPrefs.sfx = !audioPrefs.sfx
    saveAudioPrefs()
    syncAudioUi()
  })
  const metalVolEl = $('metal-vol')
  if (metalVolEl) {
    metalVolEl.addEventListener('input', () => {
      audioPrefs.vol = Math.max(0, Math.min(1, Number(metalVolEl.value) / 100))
      saveAudioPrefs()
    })
  }
  if (pauseEl) {
    pauseEl.addEventListener('click', (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('[data-mpause]') : null
      if (!btn) return
      btn.blur()
      const act = btn.getAttribute('data-mpause')
      if (act === 'resume') setPaused(false)
      else if (act === 'restart') {
        setPaused(false)
        if (localMode) startLocalWorld(selectedStageId || 'jungle', false)
        else api.post('metal/start', { charId: selectedChar })
      } else if (act === 'lobby') {
        setPaused(false)
        if (localMode) {
          world = null
          localMode = false
          resetLobbyCarousel()
        } else {
          api.post('metal/reset', {})
        }
      }
    })
  }
  // 16-bit 合成 BGM 節奏排程器（4 關各一組 loop）
  let bgmStep = 0
  const BGM_PATTERNS = {
    jungle: { bass: [110, 0, 110, 147, 131, 0, 131, 165, 110, 0, 110, 147, 165, 147, 131, 98], lead: [440, 0, 523, 587, 659, 0, 587, 523, 440, 0, 392, 440, 523, 587, 659, 0] },
    beach: { bass: [98, 0, 98, 131, 147, 0, 147, 165, 131, 0, 131, 147, 110, 0, 98, 110], lead: [392, 440, 494, 0, 587, 0, 523, 494, 440, 0, 494, 523, 587, 0, 659, 0] },
    desert: { bass: [110, 110, 0, 116, 131, 0, 147, 131, 110, 110, 0, 116, 147, 131, 116, 98], lead: [440, 466, 554, 0, 587, 554, 466, 440, 440, 554, 659, 0, 587, 554, 466, 0] },
    citadel: { bass: [82, 0, 82, 98, 110, 0, 123, 110, 82, 0, 82, 98, 131, 123, 110, 98], lead: [330, 0, 392, 440, 494, 0, 440, 392, 330, 392, 494, 523, 587, 0, 523, 494] },
  }
  setInterval(() => {
    if (!audioPrefs.bgm || audioPrefs.vol <= 0 || paused || document.hidden) return
    if (!isMetalActive() || !world || world.status !== 'playing') return
    if (api.sfxOn && !api.sfxOn()) return
    const ac = api.getAudioCtx && api.getAudioCtx()
    if (!ac || ac.state !== 'running') return
    const pat = BGM_PATTERNS[(world.stage && world.stage.id) || 'jungle'] || BGM_PATTERNS.jungle
    const step = bgmStep++ % 16
    const now = ac.currentTime
    const vol = audioPrefs.vol
    const bf = pat.bass[step]
    if (bf > 0) {
      const o = ac.createOscillator(), g = ac.createGain()
      o.type = 'triangle'
      o.frequency.setValueAtTime(bf, now)
      g.gain.setValueAtTime(Math.max(0.001, 0.08 * vol), now)
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.12)
      o.connect(g).connect(ac.destination)
      o.start(now); o.stop(now + 0.12)
    }
    const lf = pat.lead[step]
    if (lf > 0) {
      const o = ac.createOscillator(), g = ac.createGain()
      o.type = 'square'
      o.frequency.setValueAtTime(lf, now)
      g.gain.setValueAtTime(Math.max(0.001, 0.035 * vol), now)
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.11)
      o.connect(g).connect(ac.destination)
      o.start(now); o.stop(now + 0.11)
    }
  }, 155)
  // 倒數期間每 250ms 刷新大廳按鈕文字
  setInterval(() => {
    if (!roomState || !roomState.launchAt || roomState.status === 'playing') return
    const startBtn = $('metal-start')
    const left = countdownLeftMs()
    if (startBtn) startBtn.textContent = left > 0 ? '⏳ ' + Math.ceil(left / 1000) + ' 秒後出擊' : '🚀 出擊！'
  }, 250)

  // ── Debug hook（lab／CDP 截圖 QA 用：跳攝影機、強制開 Boss、讀 world 狀態）──
  window.__MS_DEBUG__ = {
    get world() {
      return world
    },
    get room() {
      return roomState
    },
    /** 護盾即時調參（免重新載入）：shield(110, 0.3)＝直徑 110、圓心上提 30%；shield(null) 恢復預設尺寸 */
    shield(size, lift) {
      if (size !== undefined) TUNE.shieldSize = size
      if (lift !== undefined) TUNE.shieldLift = lift
      return { shieldSize: TUNE.shieldSize, shieldLift: TUNE.shieldLift }
    },
    /** 護盾透明度即時調參：shieldAlpha(0.5)＝更透（0＝全透、1＝最實） */
    shieldAlpha(a) {
      if (a !== undefined) TUNE.shieldAlpha = a
      return { shieldAlpha: TUNE.shieldAlpha }
    },
    /** 大廳前景框即時調參（免重新載入）：frame(1.4)＝外框放大 1.4 倍；frame(1)＝原樣 */
    frame(scale) {
      if (scale !== undefined) TUNE.lobbyFrame = scale
      return { lobbyFrame: TUNE.lobbyFrame }
    },
    jump(wx) {
      if (!world) return false
      const cam = Math.max(0, Math.min(wx, world.stage.length - 640) - 640 * 0.36)
      world.cameraX = cam
      world.serverCamX = cam
      world.player.x = Math.max(60, wx)
      world.player.vx = 0
      return true
    },
    bossFight() {
      if (!world || !world.boss) return false
      world.boss.active = true
      const cam = world.stage.bossX - 240
      world.cameraX = cam
      world.serverCamX = cam
      world.player.x = cam + 90
      return true
    },
  }

  // ── 註冊 SSE + WebSocket 回呼與啟動主迴圈 ──
  window.__METAL_ON_STATE__ = applyServerState
  if (api.onWsMessage) {
    api.onWsMessage((msg) => {
      if (msg && (msg.type === 'metal' || msg.type === 'hello' || msg.type === 'state') && msg.metal) {
        applyServerState(msg.metal)
      }
    })
  }
  const initSt = api.getState && api.getState()
  if (initSt && initSt.metal) applyServerState(initSt.metal)

  let gpHeld = {}
  let prevGpStart = false
  function pollGamepad() {
    const gp = api.readGamepad && api.readGamepad()
    const setGpKey = (k, on) => {
      if (on) {
        keys[k] = true
        gpHeld[k] = true
      } else if (gpHeld[k]) {
        keys[k] = false
        gpHeld[k] = false
      }
    }
    if (!gp) {
      for (const k of Object.keys(gpHeld)) {
        if (gpHeld[k]) { keys[k] = false; gpHeld[k] = false }
      }
      prevGpStart = false
      return
    }
    if (gp.start && !prevGpStart && world && world.status === 'playing') setPaused(!paused)
    prevGpStart = gp.start
    if (paused) return
    setGpKey('left', gp.dpadL || gp.lx < -0.35)
    setGpKey('right', gp.dpadR || gp.lx > 0.35)
    setGpKey('up', gp.dpadU || gp.ly < -0.45)
    setGpKey('down', gp.dpadD || gp.ly > 0.45)
    setGpKey('jump', gp.a)
    setGpKey('shoot', gp.x || gp.rb || gp.rt > 0.4)
    setGpKey('grenade', gp.b)
    setGpKey('knife', gp.y)
    setGpKey('tank', gp.lb)
  }

  let lastTs = performance.now()
  function loop(ts) {
    requestAnimationFrame(loop)
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000))
    lastTs = ts
    if (isMetalActive()) {
      pollGamepad()
      if (world) {
        if (!paused) updateWorld(dt)
        const wsReady = Boolean(api.isWsOpen && api.isWsOpen())
        const intervalMs = wsReady ? 45 : 75
        if ((wsReady || !syncInFlight) && performance.now() - lastSyncStartMs >= intervalMs) {
          syncToServer()
        }
      }
      render()
      updateResultPanel()
    }
  }
  requestAnimationFrame(loop)
})()
`
