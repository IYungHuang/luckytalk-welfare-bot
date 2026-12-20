// Tetris Effect-inspired 3D 聯覺俄羅斯方塊引擎（由 /api/arcade/assets/tetris.js 動態載入）
// 特色：
//   1. Three.js WebGL2 HDR Bloom + 4 大音畫同步 3D 舞台（深海星塵／日落霓虹／極光星雲／量子核心）
//   2. 4 軌分軌混音引擎：支援外掛 4 軌音檔（Drums / Bass / Harmony / Lead）隨等級與連擊動態淡入，
//      若無外掛音檔則自動啟用純 WebAudio 4 軌合成器＋五聲音階操作音效
//   3. 專業方塊手感：7-Bag 隨機袋、SRS 牆踢旋轉、500ms Lock Delay、DAS/ARR、3-NEXT、HOLD
//   4. 招牌 ZONE 系統：集滿能量凍結重力累積消行，結束時一次引爆全場並觸發高能粒子與音效高潮
//   5. 完整保留群組「合作通關／對戰送垃圾行」多人即時同步

export const TETRIS_CLIENT_JS = String.raw`(async () => {
  'use strict'
  const api = window.__ARCADE_BRIDGE__
  if (!api) return

  const $ = (id) => document.getElementById(id)
  const stageEl = $('tet-stage')
  const bgCv = $('tet-bg-cv')
  const cv = $('tet-cv')
  if (!stageEl || !bgCv || !cv) return

  // ── 動態載入 Three.js（失敗時降級為純 2D 粒子背景）──
  let THREE = null
  try {
    THREE = await import('/api/arcade/assets/three.module.js')
  } catch {
    THREE = null
  }

  // ── 色彩與 7-Bag / SRS 常數 ──
  const SHAPES = [
    [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // 0: I
    [[1,1],[1,1]],                             // 1: O
    [[0,1,0],[1,1,1],[0,0,0]],                 // 2: T
    [[0,1,1],[1,1,0],[0,0,0]],                 // 3: S
    [[1,1,0],[0,1,1],[0,0,0]],                 // 4: Z
    [[1,0,0],[1,1,1],[0,0,0]],                 // 5: J
    [[0,0,1],[1,1,1],[0,0,0]],                 // 6: L
  ]
  const SHAPE_BOUNDS = SHAPES.map((m) => {
    let minX = 9, maxX = -1, minY = 9, maxY = -1
    for (let y = 0; y < m.length; y++) {
      for (let x = 0; x < m[y].length; x++) {
        if (m[y][x]) {
          if (x < minX) minX = x
          if (x > maxX) maxX = x
          if (y < minY) minY = y
          if (y > maxY) maxY = y
        }
      }
    }
    return { minX, maxX, minY, maxY, pw: maxX - minX + 1, ph: maxY - minY + 1, midX: (minX + maxX) * 0.5, midY: (minY + maxY) * 0.5 }
  })
  const TCOL = [
    '#22d3ee', // I - cyan
    '#facc15', // O - gold
    '#c084fc', // T - violet
    '#4ade80', // S - emerald
    '#fb7185', // Z - rose
    '#60a5fa', // J - sapphire
    '#fb923c', // L - amber
    '#64748b', // Garbage
    '#e2e8f0', // Zone silver
  ]
  const TGLOW = [
    'rgba(34,211,238,0.65)',
    'rgba(250,204,21,0.65)',
    'rgba(192,132,252,0.65)',
    'rgba(74,222,128,0.65)',
    'rgba(251,113,133,0.65)',
    'rgba(96,165,250,0.65)',
    'rgba(251,146,60,0.65)',
    'rgba(148,163,184,0.4)',
    'rgba(255,255,255,0.85)',
  ]

  // SRS Kick Tables (JLSTZ & I)
  const KICKS_JLSTZ = {
    '0>1': [[0,0],[-1,0],[-1,-1],[0,2],[-1,2]],
    '1>0': [[0,0],[1,0],[1,1],[0,-2],[1,-2]],
    '1>2': [[0,0],[1,0],[1,1],[0,-2],[1,-2]],
    '2>1': [[0,0],[-1,0],[-1,-1],[0,2],[-1,2]],
    '2>3': [[0,0],[1,0],[1,-1],[0,2],[1,2]],
    '3>2': [[0,0],[-1,0],[-1,1],[0,-2],[-1,-2]],
    '3>0': [[0,0],[-1,0],[-1,1],[0,-2],[-1,-2]],
    '0>3': [[0,0],[1,0],[1,-1],[0,2],[1,2]],
  }
  const KICKS_I = {
    '0>1': [[0,0],[-2,0],[1,0],[-2,1],[1,-2]],
    '1>0': [[0,0],[2,0],[-1,0],[2,-1],[-1,2]],
    '1>2': [[0,0],[-1,0],[2,0],[-1,-2],[2,1]],
    '2>1': [[0,0],[1,0],[-2,0],[1,2],[-2,-1]],
    '2>3': [[0,0],[2,0],[-1,0],[2,-1],[-1,2]],
    '3>2': [[0,0],[-2,0],[1,0],[-2,1],[1,-2]],
    '3>0': [[0,0],[1,0],[-2,0],[1,2],[-2,-1]],
    '0>3': [[0,0],[-1,0],[2,0],[-1,-2],[2,1]],
  }

  // 4 個聯覺舞台設定
  const WORLDS = [
    { id: 'biolume', name: '深海星塵', sub: 'THE DEEP BIOLUME', bg: 0x030816, c1: 0x06b6d4, c2: 0x3b82f6, accent: '#22d3ee', rgb: '34,211,238' },
    { id: 'sunset',  name: '日落霓虹', sub: 'SUNSET NYLON',     bg: 0x13061a, c1: 0xf97316, c2: 0xec4899, accent: '#fb923c', rgb: '251,146,60' },
    { id: 'aurora',  name: '極光星雲', sub: 'AURORA COSMOS',    bg: 0x041214, c1: 0x10b981, c2: 0xa855f7, accent: '#34d399', rgb: '52,211,153' },
    { id: 'quantum', name: '量子核心', sub: 'QUANTUM CORE',     bg: 0x090818, c1: 0xfacc15, c2: 0x38bdf8, accent: '#facc15', rgb: '250,204,21' },
  ]

  // ── 4 軌音訊混音與程序化合成引擎 ──
  class StemAudioEngine {
    constructor() {
      this.ctx = null
      this.masterGain = null
      this.sfxGain = null
      this.filter = null
      this.analyser = null
      this.freqData = null
      this.stemGains = [null, null, null, null]
      this.stemBuffers = [null, null, null, null]
      this.stemSources = [null, null, null, null]
      this.stemLabels = ['Drums', 'Bass', 'Harmony', 'Lead']
      this.userStemMuted = [false, false, false, false]
      this.mixTargets = [1.0, 0.52, 0.30, 0.10]
      this.hasExternalStems = false
      this.externalTrackName = ''
      this.serverTracks = []
      this.trackCache = new Map()
      this.playing = false
      this.muted = false
      this.globalMuted = false
      this.volume = 0.8
      this.seqTimer = null
      this.step = 0
      this.bpm = 124
      this.energy = { bass: 0, mid: 0, high: 0, beat: 0, flux: 0 }
      this._bassAvg = 0
      this._lastBeatTime = 0
      this._unlocked = false
      this._loadingTracks = new Map()
      this._activeFadeGain = null
      this._fadingSources = []
    }

    ensureCtx() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {})
        return this.ctx
      }
      const ctx = api.getAudioCtx ? api.getAudioCtx() : new (window.AudioContext || window.webkitAudioContext)()
      if (!ctx) return null
      this.ctx = ctx

      this.filter = ctx.createBiquadFilter()
      this.filter.type = 'lowpass'
      this.filter.frequency.value = 18000
      this.filter.Q.value = 1.2

      this.analyser = ctx.createAnalyser()
      this.analyser.fftSize = 128
      this.analyser.smoothingTimeConstant = 0.55
      this.freqData = new Uint8Array(this.analyser.frequencyBinCount)

      this.masterComp = ctx.createDynamicsCompressor()
      this.masterComp.threshold.value = -10
      this.masterComp.knee.value = 12
      this.masterComp.ratio.value = 4
      this.masterComp.attack.value = 0.004
      this.masterComp.release.value = 0.16

      this.masterGain = ctx.createGain()
      this.masterGain.gain.value = this.isMuted() ? 0 : 1.25 * this.volume

      // 音效專屬空間感匯流排（柔化濾波＋立體聲殘響，清晰且融入音樂）
      this.sfxGain = ctx.createGain()
      this.sfxGain.gain.value = this.isMuted() ? 0 : 0.88 * this.volume

      this.sfxFilter = ctx.createBiquadFilter()
      this.sfxFilter.type = 'lowpass'
      this.sfxFilter.frequency.value = 5200
      this.sfxFilter.Q.value = 0.7

      this.sfxDry = ctx.createGain()
      this.sfxDry.gain.value = 0.85
      this.sfxWet = ctx.createGain()
      this.sfxWet.gain.value = 0.42

      const revLen = Math.floor(ctx.sampleRate * 1.25)
      const revBuf = ctx.createBuffer(2, revLen, ctx.sampleRate)
      for (let ch = 0; ch < 2; ch++) {
        const d = revBuf.getChannelData(ch)
        for (let i = 0; i < revLen; i++) {
          d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / revLen, 2.8)
        }
      }
      this.sfxReverb = ctx.createConvolver()
      this.sfxReverb.buffer = revBuf

      for (let i = 0; i < 4; i++) {
        const g = ctx.createGain()
        g.gain.value = i === 0 ? 1 : 0
        g.connect(this.filter)
        this.stemGains[i] = g
      }

      this.filter.connect(this.analyser)
      this.analyser.connect(this.masterGain)
      this.masterGain.connect(this.masterComp)

      this.sfxGain.connect(this.sfxFilter)
      this.sfxFilter.connect(this.sfxDry)
      this.sfxFilter.connect(this.sfxReverb)
      this.sfxReverb.connect(this.sfxWet)
      this.sfxDry.connect(this.masterComp)
      this.sfxWet.connect(this.masterComp)

      this.masterComp.connect(ctx.destination)
      // 預烘共用 1 秒白噪音緩衝（消除硬降／消行／旋轉音效執行期 createBuffer + Math.exp 迴圈卡頓）
      const noiseLen = Math.max(4096, Math.floor(ctx.sampleRate * 1.0))
      const noiseBuf = ctx.createBuffer(1, noiseLen, ctx.sampleRate)
      const noiseData = noiseBuf.getChannelData(0)
      for (let i = 0; i < noiseLen; i++) noiseData[i] = Math.random() * 2 - 1
      this._noiseBuf = noiseBuf
      this._unlocked = true
      return ctx
    }

    isMuted() {
      return Boolean(this.muted || this.globalMuted)
    }
    _applyMuteGain() {
      if (!this.ctx) return
      const now = this.ctx.currentTime
      const m = this.isMuted()
      if (this.masterGain) this.masterGain.gain.setTargetAtTime(m ? 0 : 1.25 * this.volume, now, 0.04)
      if (this.sfxGain) this.sfxGain.gain.setTargetAtTime(m ? 0 : 0.88 * this.volume, now, 0.04)
    }
    setMuted(m) {
      this.muted = Boolean(m)
      this._applyMuteGain()
    }
    setGlobalMuted(m) {
      this.globalMuted = Boolean(m)
      this._applyMuteGain()
    }
    setVolume(v) {
      this.volume = Math.max(0, Math.min(1, Number(v) || 0))
      if (!this.ctx || this.isMuted()) return
      const now = this.ctx.currentTime
      if (this.masterGain) this.masterGain.gain.setTargetAtTime(1.25 * this.volume, now, 0.04)
      if (this.sfxGain) this.sfxGain.gain.setTargetAtTime(0.88 * this.volume, now, 0.04)
    }

    // 依檔名自動分類 4 軌角色（Drums / Bass / Harmony / Lead）
    classifyStemFiles(files) {
      const roles = [null, null, null, null]
      const leftovers = []
      for (const f of files) {
        const name = (f.name || f).toLowerCase()
        if (!roles[0] && /(drum|kick|perc|beat|rhythm)/.test(name)) roles[0] = f
        else if (!roles[1] && /(bass|sub|low)/.test(name)) roles[1] = f
        else if (!roles[2] && /(guitar|nylon|chord|pad|piano|keys|harmony|other|inst|string)/.test(name)) roles[2] = f
        else if (!roles[3] && /(lead|vocal|melody|synth|arp|voice|fx|solo)/.test(name)) roles[3] = f
        else leftovers.push(f)
      }
      for (let i = 0; i < 4; i++) {
        if (!roles[i] && leftovers.length) roles[i] = leftovers.shift()
      }
      return roles.filter(Boolean)
    }

    async loadFromFileList(fileList) {
      const audioFiles = Array.from(fileList || []).filter((f) =>
        /\.(mp3|wav|ogg|m4a|flac|aac|webm)$/i.test(f.name)
      )
      if (!audioFiles.length) return { ok: false, count: 0 }
      const ctx = this.ensureCtx()
      if (!ctx) return { ok: false, count: 0 }

      audioFiles.sort((a, b) => a.name.localeCompare(b.name))
      const ordered = this.classifyStemFiles(audioFiles).slice(0, 4)
      const bufs = [null, null, null, null]
      const labels = ['Drums', 'Bass', 'Harmony', 'Lead']
      for (let i = 0; i < ordered.length; i++) {
        const ab = await ordered[i].arrayBuffer()
        bufs[i] = await ctx.decodeAudioData(ab)
        labels[i] = ordered[i].name.replace(/\.[^.]+$/, '').slice(0, 14)
      }
      this.stemBuffers = bufs
      this.stemLabels = labels
      this.hasExternalStems = bufs.some(Boolean)
      this.externalTrackName = ordered[0]?.webkitRelativePath?.split('/')?.[0] || '自訂 4 軌音檔'
      if (this.playing) {
        this.stopMusic()
        this.startMusic()
      }
      return { ok: true, count: ordered.length, name: this.externalTrackName }
    }

    async fetchServerTrackList() {
      // 優先讀 Firebase Hosting 靜態 CDN 歌單，取不到（本機開發）再退回後端 API
      for (const url of ['/stems/manifest.json', '/api/arcade/assets/tetris/tracks']) {
        try {
          const r = await fetch(url)
          if (!r.ok) continue
          const d = await r.json()
          if (!d.ok || !Array.isArray(d.tracks) || !d.tracks.length) continue
          this.serverTracks = d.tracks
          return d.tracks
        } catch {}
      }
      return []
    }

    async _fetchTrackData(track) {
      if (!track) return null
      const cached = this.trackCache.get(track.name)
      if (cached) return cached
      const pending = this._loadingTracks.get(track.name)
      if (pending) return pending

      const ctx = this.ensureCtx()
      if (!ctx) return null

      const p = (async () => {
        const ordered = this.classifyStemFiles(track.files.map((f) => ({ name: f.split('/').pop(), path: f }))).slice(0, 4)
        const bufs = [null, null, null, null]
        const labels = ['Drums', 'Bass', 'Harmony', 'Lead']
        await Promise.all(
          ordered.map(async (item, i) => {
            let resp = null
            try {
              resp = await fetch('/' + item.path.split('/').map(encodeURIComponent).join('/'))
              const ct = resp.headers.get('content-type') || ''
              if (!resp.ok || !/audio|octet-stream/i.test(ct)) resp = null
            } catch { resp = null }
            if (!resp) resp = await fetch('/api/arcade/assets/tetris/file?v=1&path=' + encodeURIComponent(item.path))
            if (!resp.ok) return
            const ab = await resp.arrayBuffer()
            bufs[i] = await ctx.decodeAudioData(ab)
            labels[i] = item.name.replace(/\.[^.]+$/, '').slice(0, 14)
          })
        )
        if (!bufs.some(Boolean)) return null
        const data = { bufs, labels }
        this.trackCache.set(track.name, data)
        return data
      })()

      this._loadingTracks.set(track.name, p)
      try {
        return await p
      } finally {
        this._loadingTracks.delete(track.name)
      }
    }

    async preloadServerTrack(trackName) {
      const track = this.serverTracks.find((t) => t.name === trackName)
      if (!track || this.trackCache.has(track.name)) return
      try { await this._fetchTrackData(track) } catch {}
    }

    async loadServerTrack(trackName, opts = {}) {
      const { crossfade = false } = opts
      if (!trackName) {
        this.hasExternalStems = false
        this.externalTrackName = ''
        if (this.playing) { this.stopMusic(); this.startMusic() }
        return true
      }
      const track = this.serverTracks.find((t) => t.name === trackName) || this.serverTracks[0]
      if (!track) return false
      const ctx = this.ensureCtx()
      if (!ctx) return false

      const data = await this._fetchTrackData(track)
      if (!data) return false
      const wasExternal = this.hasExternalStems
      this.stemBuffers = data.bufs
      this.stemLabels = data.labels
      this.hasExternalStems = true
      this.externalTrackName = track.name
      if (this.playing) {
        if (crossfade && wasExternal) this.crossfadeToCurrentStems(1.2)
        else { this.stopMusic(); this.startMusic() }
      }
      return true
    }

    crossfadeToCurrentStems(fadeSec = 1.2) {
      const ctx = this.ctx
      if (!ctx || !this.hasExternalStems) {
        if (this.playing) { this.stopMusic(); this.startMusic() }
        return
      }
      const now = ctx.currentTime
      const oldSources = this.stemSources.slice()
      const oldFadeGain = this._activeFadeGain
      if (oldFadeGain && oldFadeGain._subGains) {
        for (const g of oldFadeGain._subGains) {
          try {
            g.gain.cancelScheduledValues(now)
            g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), now)
            g.gain.exponentialRampToValueAtTime(0.0001, now + fadeSec)
          } catch {}
        }
      }
      for (const s of oldSources) {
        if (!s) continue
        this._fadingSources.push(s)
        s.onended = () => {
          const idx = this._fadingSources.indexOf(s)
          if (idx >= 0) this._fadingSources.splice(idx, 1)
        }
        try { s.stop(now + fadeSec + 0.08) } catch {}
      }

      const t0 = now + 0.05
      const fadeHolder = { _subGains: [] }
      this._activeFadeGain = fadeHolder
      this.stemSources = [null, null, null, null]
      for (let i = 0; i < 4; i++) {
        const buf = this.stemBuffers[i]
        if (!buf) continue
        const src = ctx.createBufferSource()
        src.buffer = buf
        src.loop = true
        const stemFade = ctx.createGain()
        stemFade.gain.setValueAtTime(0.001, t0)
        stemFade.gain.linearRampToValueAtTime(1.0, t0 + fadeSec)
        src.connect(stemFade)
        stemFade.connect(this.stemGains[i])
        src.start(t0)
        this.stemSources[i] = src
        fadeHolder._subGains.push(stemFade)
      }
    }

    startMusic() {
      const ctx = this.ensureCtx()
      if (!ctx) return
      this.stopMusic()
      this.playing = true
      if (this.hasExternalStems) {
        const t0 = ctx.currentTime + 0.06
        const fadeHolder = { _subGains: [] }
        this._activeFadeGain = fadeHolder
        for (let i = 0; i < 4; i++) {
          const buf = this.stemBuffers[i]
          if (!buf) continue
          const src = ctx.createBufferSource()
          src.buffer = buf
          src.loop = true
          const stemFade = ctx.createGain()
          stemFade.gain.setValueAtTime(1.0, t0)
          src.connect(stemFade)
          stemFade.connect(this.stemGains[i])
          src.start(t0)
          this.stemSources[i] = src
          fadeHolder._subGains.push(stemFade)
        }
      } else {
        this.step = 0
        const tickMs = () => Math.round((60000 / this.bpm) / 4)
        const runStep = () => {
          if (!this.playing) return
          this.triggerSynthStep(this.step)
          this.step = (this.step + 1) % 64
          this.seqTimer = setTimeout(runStep, tickMs())
        }
        runStep()
      }
    }

    stopMusic(fadeSec = 0) {
      this.playing = false
      if (this.seqTimer) { clearTimeout(this.seqTimer); this.seqTimer = null }
      if (this.stopTimer) { clearTimeout(this.stopTimer); this.stopTimer = null }
      const toStop = []
      for (let i = 0; i < 4; i++) {
        if (this.stemSources[i]) { toStop.push(this.stemSources[i]); this.stemSources[i] = null }
      }
      for (const s of this._fadingSources) toStop.push(s)
      this._fadingSources = []
      this._activeFadeGain = null
      const ctx = this.ctx
      const hardStop = () => { for (const s of toStop) { try { s.stop() } catch {} } }
      if (fadeSec > 0 && ctx) {
        // music-out：4 軌一起淡出，留下自然尾音
        const now = ctx.currentTime
        for (let i = 0; i < 4; i++) {
          if (this.stemGains[i]) this.stemGains[i].gain.setTargetAtTime(0.0001, now, Math.max(0.08, fadeSec / 5))
        }
        this.stopTimer = setTimeout(() => {
          this.stopTimer = null
          if (!this.playing && this.ctx) {
            for (let i = 0; i < 4; i++) {
              if (this.stemGains[i]) this.stemGains[i].gain.setValueAtTime(1.0, this.ctx.currentTime)
            }
          }
          hardStop()
        }, (fadeSec + 0.25) * 1000)
      } else {
        hardStop()
      }
    }

    // 依等級、消行、波浪階段與 ZONE 狀態動態混音 4 軌音量與濾波器
    updateMix(level, lines, combo, inZone, wavePhase = 0) {
      if (!this.ctx) return
      const now = this.ctx.currentTime
      const baseBpm = Math.min(152, 116 + (level - 1) * 2.6)
      this.zoneActive = !!inZone
      // ZONE 慢板：72% 速度（「時間停滯」感）；離開 ZONE 自動回復
      this.bpm = inZone ? Math.max(70, baseBpm * 0.72) : baseBpm
      // 外部 stem：ZONE 降速拉長
      for (let i = 0; i < 4; i++) {
        if (this.stemSources[i]) {
          try { this.stemSources[i].playbackRate.setTargetAtTime(inZone ? 0.78 : 1.0, now, 0.35) } catch {}
        }
      }
      const g0 = 1.0
      const g1 = (wavePhase >= 1 || combo >= 1 || inZone) ? 1.0 : 0.52
      const g2 = (wavePhase >= 2 || inZone) ? 1.0 : (wavePhase === 1 || combo >= 2 ? 0.88 : 0.30)
      const g3 = (wavePhase >= 2 || inZone) ? 1.0 : (wavePhase === 1 || combo >= 3 ? 0.62 : 0.10)
      const targets = [g0, g1, g2, g3]
      this.mixTargets = targets
      for (let i = 0; i < 4; i++) {
        if (this.stemGains[i]) {
          this.stemGains[i].gain.setTargetAtTime(this.userStemMuted[i] ? 0.0001 : targets[i], now, 0.45)
        }
      }
      if (this.filter) {
        const targetFreq = inZone ? 3400 : (wavePhase === 2 ? 18000 : wavePhase === 1 ? 12000 : 5800)
        const targetQ = inZone ? 4.2 : (wavePhase === 2 ? 1.0 : wavePhase === 1 ? 1.2 : 1.5)
        this.filter.frequency.setTargetAtTime(targetFreq, now, 0.35)
        this.filter.Q.setTargetAtTime(targetQ, now, 0.35)
      }
      return targets
    }

    toggleUserStem(idx) {
      if (idx < 0 || idx > 3) return false
      this.userStemMuted[idx] = !this.userStemMuted[idx]
      if (this.ctx && this.stemGains[idx]) {
        const now = this.ctx.currentTime
        const tVal = this.userStemMuted[idx] ? 0.0001 : (this.mixTargets[idx] ?? 1.0)
        this.stemGains[idx].gain.setTargetAtTime(tVal, now, 0.08)
      }
      return !this.userStemMuted[idx]
    }

    getStemLevels(t = 0) {
      if (!this.playing || !this.analyser || !this.freqData || this.isMuted()) {
        return [
          this.userStemMuted[0] ? 0 : (0.14 + 0.06 * Math.sin(t * 2.1)),
          this.userStemMuted[1] ? 0 : (0.10 + 0.05 * Math.sin(t * 1.7 + 1.0)),
          this.userStemMuted[2] ? 0 : (0.08 + 0.04 * Math.sin(t * 1.4 + 2.1)),
          this.userStemMuted[3] ? 0 : (0.06 + 0.04 * Math.sin(t * 1.9 + 3.2)),
        ]
      }
      const d = this.freqData
      const n = d.length
      const avg = (a, b) => {
        let s = 0, c = 0
        const e = Math.min(n, Math.max(a + 1, b))
        for (let i = a; i < e; i++) { s += d[i] / 255; c++ }
        return c ? s / c : 0
      }
      const raw = [
        Math.min(1, avg(0, Math.floor(n * 0.12)) * 1.35),
        Math.min(1, avg(Math.floor(n * 0.10), Math.floor(n * 0.28)) * 1.4),
        Math.min(1, avg(Math.floor(n * 0.26), Math.floor(n * 0.56)) * 1.55),
        Math.min(1, avg(Math.floor(n * 0.52), Math.floor(n * 0.88)) * 1.75),
      ]
      return raw.map((v, i) => (this.userStemMuted[i] ? 0 : Math.min(1, v * (0.35 + (this.mixTargets[i] ?? 1) * 0.85))))
    }

    // 內建 4 軌 WebAudio 合成器（C 小調夢幻電子樂：Drums / Bass / Pad / Arp）
    triggerSynthStep(s) {
      const ctx = this.ctx
      if (!ctx || this.isMuted()) return
      const now = ctx.currentTime
      const stepDur = (60 / this.bpm) / 4

      // 0: Kick / Snare / Hat
      if (s % 4 === 0) {
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(135, now)
        osc.frequency.exponentialRampToValueAtTime(38, now + 0.13)
        g.gain.setValueAtTime(0.7, now)
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.18)
        osc.connect(g); g.connect(this.stemGains[0])
        osc.start(now); osc.stop(now + 0.2)
      }
      if (s % 8 === 4 && this._noiseBuf) {
        // Snare noise burst（重用預烘 _noiseBuf）
        const src = ctx.createBufferSource()
        src.buffer = this._noiseBuf
        const hp = ctx.createBiquadFilter()
        hp.type = 'highpass'; hp.frequency.value = 1200
        const g = ctx.createGain()
        g.gain.setValueAtTime(0.32, now)
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.11)
        src.connect(hp); hp.connect(g); g.connect(this.stemGains[0])
        src.start(now, Math.random() * 0.82, 0.14)
      }
      if (s % 2 === 1) {
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.type = 'square'
        osc.frequency.setValueAtTime(s % 4 === 3 ? 8400 : 6200, now)
        g.gain.setValueAtTime(0.045, now)
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.035)
        osc.connect(g); g.connect(this.stemGains[0])
        osc.start(now); osc.stop(now + 0.04)
      }

      // 和弦進行：Cm (0..15) -> Ab (16..31) -> Eb (32..47) -> Bb (48..63)
      const bar = Math.floor(s / 16)
      const bassNotes = [65.41, 51.91, 77.78, 58.27] // C2, Ab1, Eb2, Bb1
      const padChords = [
        [261.63, 311.13, 392.00], // Cm
        [207.65, 261.63, 311.13], // Ab
        [311.13, 392.00, 466.16], // Eb
        [233.08, 293.66, 349.23], // Bb
      ]
      const arpScale = [523.25, 622.25, 698.46, 783.99, 932.33, 1046.5] // C minor pentatonic

      // 1: Bass (8th notes)
      if (s % 2 === 0) {
        const osc = ctx.createOscillator()
        const lp = ctx.createBiquadFilter()
        const g = ctx.createGain()
        osc.type = 'sawtooth'
        const f = bassNotes[bar] * (s % 8 === 6 ? 1.5 : 1)
        osc.frequency.setValueAtTime(f, now)
        lp.type = 'lowpass'; lp.frequency.setValueAtTime(520, now)
        lp.frequency.exponentialRampToValueAtTime(160, now + stepDur * 1.8)
        g.gain.setValueAtTime(0.32, now)
        g.gain.exponentialRampToValueAtTime(0.001, now + stepDur * 1.9)
        osc.connect(lp); lp.connect(g); g.connect(this.stemGains[1])
        osc.start(now); osc.stop(now + stepDur * 2)
      }

      // 2: Lush Pad (on each bar start)
      if (s % 16 === 0) {
        for (const freq of padChords[bar]) {
          const osc = ctx.createOscillator()
          const g = ctx.createGain()
          osc.type = 'triangle'
          osc.frequency.setValueAtTime(freq, now)
          g.gain.setValueAtTime(0.001, now)
          g.gain.linearRampToValueAtTime(0.11, now + 0.35)
          g.gain.exponentialRampToValueAtTime(0.001, now + stepDur * 15.8)
          osc.connect(g); g.connect(this.stemGains[2])
          osc.start(now); osc.stop(now + stepDur * 16)
        }
      }

      // 3: Shimmer Arp (16th notes)
      const arpPattern = [0, 2, 3, 5, 4, 3, 2, 1]
      const idx = arpPattern[s % arpPattern.length]
      if (s % 2 === 0 || s % 7 === 0) {
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(arpScale[idx], now)
        g.gain.setValueAtTime(0.11, now)
        g.gain.exponentialRampToValueAtTime(0.001, now + stepDur * 1.6)
        osc.connect(g); g.connect(this.stemGains[3])
        osc.start(now); osc.stop(now + stepDur * 1.7)
      }

      // 4: ZONE 專屬 — 每步疊一層高八度微光（慢板光暈）
      if (this.zoneActive) {
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(arpScale[(s * 3 + 2) % arpScale.length] * 2, now)
        g.gain.setValueAtTime(0.05, now)
        g.gain.exponentialRampToValueAtTime(0.0008, now + stepDur * 1.4)
        osc.connect(g); g.connect(this.stemGains[3])
        osc.start(now); osc.stop(now + stepDur * 1.5)
      }
    }

    // 質感空間系操作音效（柔化濾波＋殘響融合，不搶走原曲風采）
    playSfx(type, param = 0) {
      if (this.isMuted()) return
      const ctx = this.ensureCtx()
      if (!ctx) return
      const now = ctx.currentTime

      const playSoftTap = (freq, dur, vol, delay = 0) => {
        const t = now + delay
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(freq, t)
        osc.frequency.exponentialRampToValueAtTime(freq * 0.86, t + dur)
        g.gain.setValueAtTime(0.001, t)
        g.gain.linearRampToValueAtTime(vol, t + 0.005)
        g.gain.exponentialRampToValueAtTime(0.0008, t + dur)
        osc.connect(g); g.connect(this.sfxGain)
        osc.start(t); osc.stop(t + dur + 0.02)
      }

      const playAirNoise = (centerHz, q, dur, vol, delay = 0) => {
        if (!this._noiseBuf) return
        const t = now + delay
        const src = ctx.createBufferSource()
        src.buffer = this._noiseBuf
        const bp = ctx.createBiquadFilter()
        bp.type = 'bandpass'; bp.frequency.value = centerHz; bp.Q.value = q
        const g = ctx.createGain()
        g.gain.setValueAtTime(Math.max(0.001, vol), t)
        g.gain.exponentialRampToValueAtTime(0.0008, t + dur)
        src.connect(bp); bp.connect(g); g.connect(this.sfxGain)
        const maxOff = Math.max(0, 0.96 - dur)
        src.start(t, Math.random() * maxOff, dur + 0.03)
      }

      if (type === 'move') {
        playAirNoise(1800, 1.8, 0.032, 0.24)
        playSoftTap(360, 0.045, 0.22)
      } else if (type === 'rotate') {
        const pitches = [523.25, 587.33, 659.25, 783.99]
        playSoftTap(pitches[param % pitches.length], 0.09, 0.32)
        playAirNoise(2600, 2.0, 0.04, 0.18)
      } else if (type === 'hold') {
        playAirNoise(1800, 1.4, 0.10, 0.26)
        playSoftTap(523.25, 0.15, 0.32)
        playSoftTap(783.99, 0.20, 0.26, 0.04)
      } else if (type === 'drop') {
        // 參數 = 落地距離，落得越遠衝擊越重
        const dist = Math.max(0, param)
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.type = 'sine'
        osc.frequency.setValueAtTime(150, now)
        osc.frequency.exponentialRampToValueAtTime(34, now + 0.16)
        g.gain.setValueAtTime(Math.min(1, 0.55 + dist * 0.028), now)
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.18)
        osc.connect(g); g.connect(this.sfxGain)
        osc.start(now); osc.stop(now + 0.2)
        playAirNoise(900 + Math.min(350, dist * 10), 1.1, 0.09, Math.min(0.55, 0.3 + dist * 0.012))
        playSoftTap(170 + Math.min(140, dist * 4), 0.07, 0.2)
      } else if (type === 'clear') {
        const count = Math.max(1, Math.min(4, param))
        playAirNoise(1400 + count * 350, 0.9, 0.30, 0.34)
        const base = [523.25, 659.25, 783.99, 1046.50]
        for (let i = 0; i < count; i++) {
          playSoftTap(base[i], 0.42, 0.34, i * 0.045)
        }
      } else if (type === 'zone_in') {
        playAirNoise(1100, 0.7, 0.48, 0.38)
        playSoftTap(392.00, 0.55, 0.36)
        playSoftTap(783.99, 0.65, 0.32, 0.06)
      } else if (type === 'zone_out') {
        playAirNoise(2000, 0.8, 0.52, 0.42)
        playSoftTap(783.99, 0.48, 0.36)
        playSoftTap(392.00, 0.62, 0.38, 0.05)
      } else if (type === 'garbage') {
        playSoftTap(98, 0.22, 0.52)
        playAirNoise(520, 1.3, 0.16, 0.36)
      } else if (type === 'speed_up') {
        playAirNoise(2200, 1.2, 0.25, 0.30)
        playSoftTap(523.25, 0.22, 0.28, 0)
        playSoftTap(659.25, 0.22, 0.30, 0.055)
        playSoftTap(783.99, 0.28, 0.34, 0.11)
      } else if (type === 'speed_down') {
        playAirNoise(1200, 1.0, 0.32, 0.26)
        playSoftTap(659.25, 0.26, 0.28, 0)
        playSoftTap(392.00, 0.34, 0.32, 0.08)
      } else if (type === 'gameover') {
        // 低頻斷電滑音（145Hz -> 30Hz 鋸齒低通掃頻）+ 下行水晶碎裂琶音 + 殘響雷鳴
        const powOsc = ctx.createOscillator()
        const powLp = ctx.createBiquadFilter()
        const powG = ctx.createGain()
        powOsc.type = 'sawtooth'
        powOsc.frequency.setValueAtTime(145, now)
        powOsc.frequency.exponentialRampToValueAtTime(30, now + 0.95)
        powLp.type = 'lowpass'
        powLp.frequency.setValueAtTime(920, now)
        powLp.frequency.exponentialRampToValueAtTime(110, now + 0.95)
        powG.gain.setValueAtTime(0.42, now)
        powG.gain.exponentialRampToValueAtTime(0.001, now + 1.05)
        powOsc.connect(powLp); powLp.connect(powG); powG.connect(this.sfxGain)
        powOsc.start(now); powOsc.stop(now + 1.1)
        playAirNoise(480, 0.7, 0.85, 0.44, 0.04)
        playAirNoise(1800, 1.4, 0.32, 0.24, 0.12)
        const fallNotes = [523.25, 466.16, 392.00, 311.13, 261.63]
        for (let i = 0; i < fallNotes.length; i++) {
          playSoftTap(fallNotes[i], 0.48, 0.28, i * 0.095)
        }
      } else if (type === 'tspin') {
        playAirNoise(2800, 1.5, 0.22, 0.30)
        playSoftTap(587.33, 0.26, 0.34, 0)
        playSoftTap(880.00, 0.32, 0.36, 0.045)
        playSoftTap(1174.66, 0.40, 0.28, 0.09)
      } else if (type === 'b2b') {
        playSoftTap(1046.50, 0.30, 0.26, 0.06)
        playSoftTap(1318.51, 0.36, 0.26, 0.12)
      } else if (type === 'perfect') {
        playAirNoise(1800, 0.8, 0.65, 0.38)
        const chord = [523.25, 659.25, 783.99, 987.77, 1046.50, 1318.51]
        for (let i = 0; i < chord.length; i++) {
          playSoftTap(chord[i], 0.55, 0.30, i * 0.055)
        }
      }
    }

    sampleEnergy() {
      if (!this.analyser || !this.freqData || !this.playing) {
        this.energy.bass *= 0.9
        this.energy.mid *= 0.9
        this.energy.high *= 0.9
        this.energy.beat *= 0.85
        this.energy.flux *= 0.85
        return this.energy
      }
      this.analyser.getByteFrequencyData(this.freqData)
      const n = this.freqData.length
      let b = 0, m = 0, h = 0
      const bEnd = Math.max(2, Math.floor(n * 0.14))
      const mEnd = Math.max(bEnd + 2, Math.floor(n * 0.5))
      for (let i = 0; i < n; i++) {
        const v = this.freqData[i] / 255
        if (i < bEnd) b += v
        else if (i < mEnd) m += v
        else h += v
      }
      const bass = b / bEnd
      const mid = m / (mEnd - bEnd)
      const high = h / Math.max(1, n - mEnd)
      const prevBass = this.energy.bass
      this.energy.bass = bass
      this.energy.mid = mid
      this.energy.high = high
      // 去掉長期平均的 bass 起伏（自動增益），讓節奏變化而非絕對音量驅動畫面
      this._bassAvg += (bass - this._bassAvg) * 0.04
      const flux = Math.min(1, Math.max(0, (bass - this._bassAvg) * 3.2))
      this.energy.flux = Math.max(flux, this.energy.flux * 0.82)
      if (
        (bass - prevBass > 0.08 || flux > 0.55) &&
        bass > this._bassAvg &&
        performance.now() - this._lastBeatTime > 220
      ) {
        this.energy.beat = 1
        this._lastBeatTime = performance.now()
      } else {
        this.energy.beat *= 0.88
      }
      return this.energy
    }
  }

  // ── 程序化 128x128 法線貼圖產生器（雙線性 Mipmap 過濾，消除顆粒噪點）──
  function makeNormalTexture(kind) {
    const size = 128
    const data = new Uint8Array(size * size * 4)
    const heights = new Float32Array(size * size)
    if (kind === 'seaglass') {
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const u = (x / size) * Math.PI * 2
          const v = (y / size) * Math.PI * 2
          heights[y * size + x] =
            Math.sin(u * 2.0 + Math.cos(v * 2.0)) * 0.48 +
            Math.cos(v * 2.0 - Math.sin(u * 2.0)) * 0.36 +
            Math.sin(u * 3.0 + v * 3.0) * 0.16
        }
      }
    } else if (kind === 'brushed') {
      for (let y = 0; y < size; y++) {
        const v = (y / size) * Math.PI * 2
        const band =
          Math.sin(v * 14.0) * 0.36 +
          Math.sin(v * 28.0 + 1.1) * 0.24 +
          Math.cos(v * 46.0 + 0.4) * 0.14
        for (let x = 0; x < size; x++) {
          const u = (x / size) * Math.PI * 2
          heights[y * size + x] = band + Math.sin(u * 2.0 + v * 2.0) * 0.08
        }
      }
    } else if (kind === 'icefacet') {
      const pts = []
      for (let i = 0; i < 10; i++) {
        const s1 = Math.sin((i + 1) * 78.233) * 43758.5453
        const s2 = Math.sin((i + 1) * 45.164) * 24634.6345
        pts.push([(s1 - Math.floor(s1)) * size, (s2 - Math.floor(s2)) * size])
      }
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          let d1 = 1e9
          let d2 = 1e9
          for (let i = 0; i < pts.length; i++) {
            let dx = Math.abs(x - pts[i][0])
            let dy = Math.abs(y - pts[i][1])
            if (dx > size * 0.5) dx = size - dx
            if (dy > size * 0.5) dy = size - dy
            const d = Math.hypot(dx, dy)
            if (d < d1) { d2 = d1; d1 = d }
            else if (d < d2) { d2 = d }
          }
          heights[y * size + x] = Math.min(1, (d2 - d1) / 28)
        }
      }
    } else {
      // circuit（平滑斜邊蝕刻電路溝槽）
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const gx = x % 32
          const gy = y % 32
          const dTrace = Math.min(Math.abs(gx - 4), Math.abs(gy - 4))
          const trace = Math.max(0, 1 - dTrace / 2.2) * -0.45
          const dBox = Math.max(Math.abs(gx - 20), Math.abs(gy - 20))
          const pad = Math.max(0, 1 - Math.abs(dBox - 5.5) / 1.8) * -0.42
          const via = Math.max(0, 1 - Math.hypot(gx - 20, gy - 20) / 3.2) * -0.65
          heights[y * size + x] = 0.5 + trace + pad + via
        }
      }
    }
    const strength = kind === 'brushed' ? 1.4 : kind === 'icefacet' ? 2.4 : kind === 'circuit' ? 2.2 : 1.2
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const xm = (x - 1 + size) % size
        const xp = (x + 1) % size
        const ym = (y - 1 + size) % size
        const yp = (y + 1) % size
        const dx = (heights[y * size + xp] - heights[y * size + xm]) * strength
        const dy = (heights[yp * size + x] - heights[ym * size + x]) * strength
        let nx = -dx
        let ny = -dy
        let nz = 1.0
        const len = Math.hypot(nx, ny, nz) || 1
        nx /= len; ny /= len; nz /= len
        const idx = (y * size + x) * 4
        data[idx] = Math.round((nx * 0.5 + 0.5) * 255)
        data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255)
        data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255)
        data[idx + 3] = 255
      }
    }
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.RepeatWrapping
    tex.magFilter = THREE.LinearFilter
    tex.minFilter = THREE.LinearMipmapLinearFilter
    tex.generateMipmaps = true
    tex.needsUpdate = true
    return tex
  }

  // ── 4 通道無縫程序化大氣／焦散／星芒雜訊貼圖（R=星雲/沙丘, G=焦散網紋, B=銳利星點, A=氣流旋渦）──
  function makeAtmosNoiseTexture(size = 128) {
    const data = new Uint8Array(size * size * 4)
    const hash2 = (ix, iy) => {
      const s = Math.sin(ix * 127.1 + iy * 311.7) * 43758.5453123
      return s - Math.floor(s)
    }
    for (let y = 0; y < size; y++) {
      const v = y / size
      const vy = v * Math.PI * 2
      for (let x = 0; x < size; x++) {
        const u = x / size
        const ux = u * Math.PI * 2
        // R: 低頻星雲 / 沙丘起伏
        const rVal =
          0.5 +
          0.26 * Math.sin(ux * 2 + Math.cos(vy * 2) * 1.4) +
          0.16 * Math.cos(vy * 3 - Math.sin(ux * 3) * 1.1) +
          0.08 * Math.sin((ux + vy) * 5)
        // G: 雙向交叉焦散亮紋
        const c1 = Math.sin(ux * 3 + Math.sin(vy * 2) * 1.6)
        const c2 = Math.cos(vy * 3 + Math.sin(ux * 2) * 1.6)
        const c3 = Math.sin((ux - vy) * 4 + Math.cos((ux + vy) * 2))
        const gVal = Math.pow(Math.max(0, 1.0 - Math.abs(c1 + c2) * 0.55), 2.4) * 0.72 + Math.pow(Math.max(0, 1.0 - Math.abs(c3)), 3.0) * 0.45
        // B: 銳利高空細針星芒晶點（避免粗大光斑，呈現清透星海）
        const gx = Math.floor(u * 48)
        const gy = Math.floor(v * 48)
        const h = hash2(gx, gy)
        const fx = (u * 48 - gx) - 0.5
        const fy = (v * 48 - gy) - 0.5
        const sd = Math.hypot(fx, fy)
        const bVal = h > 0.84 ? Math.pow(Math.max(0, 1.0 - sd * 5.6), 3.0) * (0.55 + (h - 0.84) * 2.5) : 0
        // A: 中頻氣流旋渦擾動
        const aVal =
          0.5 +
          0.28 * Math.sin(ux * 4 + Math.cos(vy * 3) * 1.8) +
          0.22 * Math.cos(vy * 5 - Math.sin(ux * 4) * 1.3)
        const idx = (y * size + x) * 4
        data[idx] = Math.max(0, Math.min(255, Math.round(rVal * 255)))
        data[idx + 1] = Math.max(0, Math.min(255, Math.round(gVal * 255)))
        data[idx + 2] = Math.max(0, Math.min(255, Math.round(bVal * 255)))
        data[idx + 3] = Math.max(0, Math.min(255, Math.round(aVal * 255)))
      }
    }
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
    tex.wrapS = THREE.RepeatWrapping
    tex.wrapT = THREE.RepeatWrapping
    tex.magFilter = THREE.LinearFilter
    tex.minFilter = THREE.LinearMipmapLinearFilter
    tex.generateMipmaps = true
    tex.needsUpdate = true
    return tex
  }

  // ── 真立方體積「六面十二導角幾何」（BoxGeometry 3x3x3 球角推出＋三色階明亮頂點色，絕無死黑側壁）──
  function buildChamferCubeGeo() {
    const inner = 0.385
    const bevel = 0.068
    const base = new THREE.BoxGeometry(1, 1, 1, 3, 3, 3)
    const posAttr = base.attributes.position
    for (let i = 0; i < posAttr.count; i++) {
      const px = posAttr.getX(i)
      const py = posAttr.getY(i)
      const pz = posAttr.getZ(i)
      const ix = Math.max(-inner, Math.min(inner, px))
      const iy = Math.max(-inner, Math.min(inner, py))
      const iz = Math.max(-inner, Math.min(inner, pz))
      const dx = px - ix
      const dy = py - iy
      const dz = pz - iz
      const len = Math.hypot(dx, dy, dz)
      if (len > 1e-5) {
        posAttr.setXYZ(i, ix + (dx / len) * bevel, iy + (dy / len) * bevel, (iz + (dz / len) * bevel) * 0.94)
      } else {
        posAttr.setXYZ(i, ix, iy, iz * 0.94)
      }
    }
    const geo = base.toNonIndexed()
    geo.computeVertexNormals()
    const p = geo.attributes.position
    const nrm = geo.attributes.normal
    const colors = new Float32Array(p.count * 3)
    for (let i = 0; i < p.count; i++) {
      const nx = nrm.getX(i)
      const ny = nrm.getY(i)
      const nz = nrm.getZ(i)
      const ax = Math.abs(nx)
      const ay = Math.abs(ny)
      const az = Math.abs(nz)
      // 區分主面與 12 條 45° 機械導角稜邊（含往 -Z 延伸的 4 條深度側稜線）
      const isEdge = (ax > 0.25 && ay > 0.25) || (ax > 0.25 && az > 0.25) || (ay > 0.25 && az > 0.25)
      let v = 1.0
      if (isEdge) {
        v = 1.24
      } else if (ay >= ax && ay >= az) {
        v = ny > 0 ? 1.15 : 0.70
      } else if (ax >= ay && ax >= az) {
        v = 0.82
      } else {
        v = nz > 0 ? 1.00 : 0.72
      }
      colors[i * 3] = v
      colors[i * 3 + 1] = v
      colors[i * 3 + 2] = v
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
    return geo
  }

  // ── 3D 十二稜全息體積落點框幾何（前框＋後框＋4 條 Z 軸透視深度稜柱）──
  function buildHologramCubeGeo() {
    const hw = 0.41
    const hz = 0.39
    const t = 0.046
    const parts = [
      // 前框 4 根
      [0,  hw,  hz, hw * 2 + t, t, t],
      [0, -hw,  hz, hw * 2 + t, t, t],
      [-hw, 0,  hz, t, hw * 2 - t, t],
      [ hw, 0,  hz, t, hw * 2 - t, t],
      // 後框 4 根
      [0,  hw, -hz, hw * 2 + t, t, t],
      [0, -hw, -hz, hw * 2 + t, t, t],
      [-hw, 0, -hz, t, hw * 2 - t, t],
      [ hw, 0, -hz, t, hw * 2 - t, t],
      // 4 條往深處延伸的 Z 軸透視稜柱
      [-hw,  hw, 0, t, t, hz * 2],
      [ hw,  hw, 0, t, t, hz * 2],
      [-hw, -hw, 0, t, t, hz * 2],
      [ hw, -hw, 0, t, t, hz * 2],
    ]
    const pos = []
    const nrm = []
    for (let i = 0; i < parts.length; i++) {
      const [cx, cy, cz, sx, sy, sz] = parts[i]
      const box = new THREE.BoxGeometry(sx, sy, sz).toNonIndexed()
      box.translate(cx, cy, cz)
      const bp = box.attributes.position.array
      const bn = box.attributes.normal.array
      for (let k = 0; k < bp.length; k++) {
        pos.push(bp[k])
        nrm.push(bn[k])
      }
      box.dispose()
    }
    const merged = new THREE.BufferGeometry()
    merged.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    merged.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3))
    return merged
  }

  // ── 4 世界方塊物理材質規格（晶透琉璃／緞面陽極合金，杜絕黑鏡金屬度）──
  const WORLD_MAT_PROFILES = [
    { tex: 'seaglass', roughness: 0.08, metalness: 0.08, clearcoat: 1.00, clearcoatRoughness: 0.03, envMapIntensity: 1.45, opacity: 1.0, normalScale: 0.14, wellTint: 0x0c2d48 },
    { tex: 'brushed',  roughness: 0.17, metalness: 0.32, clearcoat: 0.88, clearcoatRoughness: 0.08, envMapIntensity: 1.55, opacity: 1.0, normalScale: 0.22, wellTint: 0x2b103b },
    { tex: 'icefacet', roughness: 0.05, metalness: 0.14, clearcoat: 1.00, clearcoatRoughness: 0.02, envMapIntensity: 1.68, opacity: 1.0, normalScale: 0.20, wellTint: 0x0a2e2a },
    { tex: 'circuit',  roughness: 0.19, metalness: 0.36, clearcoat: 0.92, clearcoatRoughness: 0.06, envMapIntensity: 1.58, opacity: 1.0, normalScale: 0.22, wellTint: 0x182042 },
  ]

  // ── Three.js 3D 聯覺舞台（實體導角 3D 方塊棋盤＋PMREM 柔光箱＋門檻式 HDR Bloom＋4 大升級舞台）──
  class Tetris3DStage {
    constructor(canvas) {
      this.canvas = canvas
      this.enabled = Boolean(THREE)
      this.highQuality = true
      this.worldIdx = 0
      this.pulse = 0
      this.shake = 0
      this.smoothBass = 0
      this.smoothMid = 0
      this.kick = 0
      this.auroraT = 0
      this.inZone = false
      this.ready = false
      this.recoilY = 0
      this.recoilVel = 0
      this.boardYaw = 0
      this.boardPitch = 0.056
      this.boardRoll = 0
      this.camBaseZ = 8.8
      this.ptrX = 0
      this.ptrY = 0
      this.smoothPtrX = 0
      this.smoothPtrY = 0
      this.camKickYaw = 0
      this.camVelYaw = 0
      this.camKickPitch = 0
      this.camVelPitch = 0
      this.camKickRoll = 0
      this.camVelRoll = 0
      this.dollyZ = 0
      this.dollyVel = 0
      this.failAmt = 0
      this.worldShockR = 42
      this.worldShockAmp = 0
      this.holdSpin = 0
      this.nextSlide = 0
      this.previewIM = null
      this.renderScale = 1.0
      this.maxDpr = 1.5
      this._vpW = 2
      this._vpH = 2
      this._layout = null
      this.pFlowY = 0
      this.pFlowZ = 0
      this._lastOuterKey = ''
      this._lastPreviewKey = ''
      this._garbageWasActive = false
      this._beamWasActive = false
      this._sweepWasActive = false
      this._shatterWasActive = false
      this.shatterPool = Array.from({ length: 180 }, () => ({
        x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, vrx: 0, vry: 0, col: '#ffffff', life: 0, maxLife: 1,
      }))
      this.shatterCount = 0
      this.beams3d = Array.from({ length: 24 }, () => ({ gx: 0, y1: 0, y2: 0, col: '#ffffff', life: 0, maxLife: 0.28 }))
      this.beam3dCount = 0
      this.sweeps3d = Array.from({ length: 8 }, () => ({ gy: 0, col: '#ffffff', life: 0, maxLife: 0.34 }))
      this.sweep3dCount = 0
      this.shockwaves3d = []
      this._tmpObj = null
      this._tmpCol = null
      this._tmpVec = null
      this._tmpQuat = null
      this._tmpEuler = null
      this._colHot = null
      this._colEmber = null
      this._colChar = null
      this._colZone = null
      this._colLock = null
      this._lastLayoutKey = ''
      if (!THREE) return
      try {
        this.initThree()
        this.ready = true
        stageEl.classList.add('tet-3d-on')
      } catch {
        this.enabled = false
      }
    }

    initThree() {
      const r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance', alpha: false })
      r.setPixelRatio(Math.min(window.devicePixelRatio || 1, this.maxDpr))
      r.outputColorSpace = THREE.SRGBColorSpace
      this.renderer = r

      this._tmpObj = new THREE.Object3D()
      this._tmpCol = new THREE.Color()
      this._tmpVec = new THREE.Vector3()
      this._tmpQuat = new THREE.Quaternion()
      this._tmpEuler = new THREE.Euler()
      this._colHot = new THREE.Color('#ff4d6d')
      this._colEmber = new THREE.Color('#7f1d1d')
      this._colChar = new THREE.Color('#273244')
      this._colZone = new THREE.Color(0xf8fafc)
      this._colLock = new THREE.Color('#64748b')

      this.scene = new THREE.Scene()
      this.scene.fog = new THREE.FogExp2(WORLDS[0].bg, 0.017)
      this.camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.1, 180)
      this.camera.position.set(0, 0, this.camBaseZ)
      this.camera.lookAt(0, 0, 0)

      // 0. 360° 全向六面明亮柔光箱 PMREM 環境貼圖 + 固定三色階打光（消滅純黑側壁）
      const envScene = new THREE.Scene()
      envScene.background = new THREE.Color(0x3b5278)
      const panelGeo = new THREE.PlaneGeometry(16, 12)
      const topPanel = new THREE.Mesh(panelGeo, new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide }))
      topPanel.position.set(0, 8, 1); topPanel.rotation.x = Math.PI * 0.5
      envScene.add(topPanel)
      const leftPanel = new THREE.Mesh(panelGeo, new THREE.MeshBasicMaterial({ color: 0xbae6fd, side: THREE.DoubleSide }))
      leftPanel.position.set(-9, 1, 1); leftPanel.rotation.y = Math.PI * 0.5
      envScene.add(leftPanel)
      const rightPanel = new THREE.Mesh(panelGeo, new THREE.MeshBasicMaterial({ color: 0xfef3c7, side: THREE.DoubleSide }))
      rightPanel.position.set(9, 1, 1); rightPanel.rotation.y = -Math.PI * 0.5
      envScene.add(rightPanel)
      const botPanel = new THREE.Mesh(panelGeo, new THREE.MeshBasicMaterial({ color: 0x7dd3fc, side: THREE.DoubleSide }))
      botPanel.position.set(0, -8, 1); botPanel.rotation.x = -Math.PI * 0.5
      envScene.add(botPanel)
      const frontPanel = new THREE.Mesh(panelGeo, new THREE.MeshBasicMaterial({ color: 0xe2e8f0, side: THREE.DoubleSide }))
      frontPanel.position.set(0, 0, 10)
      envScene.add(frontPanel)
      const backPanel = new THREE.Mesh(panelGeo, new THREE.MeshBasicMaterial({ color: 0xc4b5fd, side: THREE.DoubleSide }))
      backPanel.position.set(0, 0, -10)
      envScene.add(backPanel)
      const pmrem = new THREE.PMREMGenerator(r)
      this.envRT = pmrem.fromScene(envScene, 0.04)
      this.scene.environment = this.envRT.texture
      pmrem.dispose()

      // 三色階彩度打光（頂面 115% -> 正面 100% -> 側壁飽滿 78% -> 底面 68%，絕不變黑）
      this.hemiLight = new THREE.HemisphereLight(0xf8fafc, 0x475569, 0.92)
      this.scene.add(this.hemiLight)
      this.keyLight = new THREE.DirectionalLight(0xffffff, 1.85)
      this.keyLight.position.set(-5.2, 10.5, 9.5)
      this.scene.add(this.keyLight)
      this.rimLight = new THREE.DirectionalLight(0xfff1f2, 1.35)
      this.rimLight.position.set(8.5, -4.5, 5.8)
      this.scene.add(this.rimLight)
      this.specLight = new THREE.DirectionalLight(0xf0f9ff, 0.55)
      this.specLight.position.set(-1.5, 4.0, 12.0)
      this.scene.add(this.specLight)

      // 環境群組（相機固定垂直對齊 3D 棋盤，改讓環境做呼吸微擺）
      this.envGroup = new THREE.Group()
      this.scene.add(this.envGroup)

      // 1. 4 通道共用程序化大氣雜訊貼圖 + 四態電影級動態大氣天穹
      this.atmosTex = makeAtmosNoiseTexture(128)
      const skyGeo = new THREE.SphereGeometry(85, 40, 28)
      this.skyMat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uBass: { value: 0 },
          uWorld: { value: 0 },
          uShock: { value: 0 },
          uZone: { value: 0 },
          tNoise: { value: this.atmosTex },
          uCol1: { value: new THREE.Color(WORLDS[0].c1) },
          uCol2: { value: new THREE.Color(WORLDS[0].c2) },
          uBg: { value: new THREE.Color(WORLDS[0].bg) },
        },
        vertexShader: 'varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: [
          'uniform float uTime; uniform float uBass; uniform float uWorld; uniform float uShock; uniform float uZone;',
          'uniform sampler2D tNoise; uniform vec3 uCol1; uniform vec3 uCol2; uniform vec3 uBg; varying vec3 vPos;',
          'float skyHash(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453123); }',
          'float skyStarLayer(vec3 dir, float scale, float t){',
          '  vec3 p = dir * scale;',
          '  vec3 id = floor(p);',
          '  vec3 f = fract(p) - 0.5;',
          '  float h = skyHash(id);',
          '  if (h < 0.962) return 0.0;',
          '  vec3 off = vec3(skyHash(id + 1.3), skyHash(id + 2.7), skyHash(id + 4.1)) * 0.56 - 0.28;',
          '  float d = length(f - off);',
          '  float tw = 0.65 + 0.35 * sin(t * 2.1 + h * 90.0);',
          '  return smoothstep(0.125, 0.0, d) * tw * smoothstep(0.962, 0.998, h);',
          '}',
          'void main(){',
          '  vec3 d = normalize(vPos);',
          '  float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);',
          '  float horiz = pow(1.0 - abs(d.y), 2.8);',
          '  vec2 sphUv = vec2(atan(d.z, d.x) * 0.15915 + 0.5, h);',
          '  vec4 n1 = texture2D(tNoise, sphUv * vec2(2.0, 1.5) + vec2(uTime * 0.008, 0.0));',
          '  vec4 n2 = texture2D(tNoise, sphUv * vec2(3.5, 2.5) - vec2(uTime * 0.006, uTime * 0.004));',
          '  vec3 sky = uBg * 0.58;',
          '  if (uWorld < 0.5) {',
          '    // 深海星塵：深淵墨藍 -> 海面天光漸層 + 頂部動態雙層陽光焦散波紋',
          '    float topLight = smoothstep(0.32, 0.98, h);',
          '    float caustic = pow(n1.g * 0.65 + n2.g * 0.55, 1.8) * topLight;',
          '    sky = mix(vec3(0.01, 0.025, 0.065), vec3(0.02, 0.14, 0.28), pow(h, 1.35));',
          '    sky += vec3(0.10, 0.52, 0.72) * caustic * (0.36 + uBass * 0.28 + uShock * 0.22);',
          '    sky += mix(uCol2, uCol1, n1.r) * horiz * (0.14 + uBass * 0.12);',
          '  } else if (uWorld < 1.5) {',
          '    // 日落霓虹：紫夜星穹 -> 紫紅晚霞 -> 橘金地平線 + 流動雲絮剪影',
          '    sky = mix(vec3(0.04, 0.015, 0.09), vec3(0.36, 0.06, 0.26), smoothstep(0.75, 0.38, h));',
          '    sky = mix(sky, vec3(0.95, 0.32, 0.18), pow(clamp(1.0 - abs(d.y) * 2.1, 0.0, 1.0), 2.4) * (0.48 + uBass * 0.18));',
          '    float cloud = smoothstep(0.42, 0.78, n1.r * 0.7 + n2.a * 0.4) * smoothstep(0.42, 0.58, h) * smoothstep(0.92, 0.62, h);',
          '    sky = mix(sky, vec3(0.16, 0.04, 0.20) + vec3(0.75, 0.28, 0.32) * (1.0 - n2.r) * 0.35, cloud * 0.55);',
          '    float stars = (skyStarLayer(d, 74.0, uTime) + skyStarLayer(d, 126.0, uTime) * 0.65) * smoothstep(0.54, 0.84, h);',
          '    sky += vec3(1.0, 0.88, 0.96) * stars * 1.15;',
          '  } else if (uWorld < 2.5) {',
          '    // 極光星雲：斜跨天穹的翡翠／紫羅蘭銀河塵埃帶 + 解析式細針雙色星海',
          '    float rotD = d.x * 0.55 + d.y * 0.83;',
          '    float band = exp(-pow(rotD * 2.7, 2.0));',
          '    float dust = n1.r * 0.6 + n2.a * 0.5;',
          '    vec3 neb = mix(vec3(0.05, 0.52, 0.42), vec3(0.46, 0.16, 0.72), smoothstep(0.25, 0.85, dust));',
          '    sky = mix(vec3(0.01, 0.03, 0.05), vec3(0.03, 0.08, 0.11), horiz);',
          '    sky += neb * band * (0.32 + uBass * 0.18 + uShock * 0.2);',
          '    float stA = skyStarLayer(d, 76.0, uTime);',
          '    float stB = skyStarLayer(d, 132.0, uTime * 1.15);',
          '    sky += vec3(0.78, 0.98, 0.94) * stA * 1.05 + vec3(0.88, 0.76, 1.0) * stB * 0.78;',
          '  } else {',
          '    // 量子核心：深邃星盤穹頂 + 經緯同步脈衝波環 + 無方格細針星點',
          '    sky = mix(vec3(0.02, 0.02, 0.06), vec3(0.05, 0.07, 0.16), horiz);',
          '    float lat = abs(fract(h * 12.0 - uTime * 0.06) - 0.5);',
          '    float lon = abs(fract((atan(d.z, d.x) * 0.15915 + 0.5) * 18.0) - 0.5);',
          '    float gridL = smoothstep(0.47, 0.495, max(lat, lon)) * smoothstep(0.05, 0.6, h);',
          '    float scanW = exp(-pow((h - fract(uTime * 0.12)) * 12.0, 2.0)) * (0.28 + uBass * 0.4 + uShock * 0.35);',
          '    sky += mix(uCol2, uCol1, n1.a) * (gridL * 0.22 + scanW * 0.26);',
          '    float qStars = skyStarLayer(d, 78.0, uTime) + skyStarLayer(d, 134.0, uTime) * 0.6;',
          '    sky += vec3(1.0, 0.92, 0.68) * qStars * 0.82;',
          '  }',
          '  sky += vec3(0.05, 0.12, 0.20) * uZone * horiz;',
          '  gl_FragColor = vec4(clamp(sky, vec3(0.0), vec3(8.0)), 1.0);',
          '}',
        ].join('\n'),
      })
      this.envGroup.add(new THREE.Mesh(skyGeo, this.skyMat))

      // 2. 柔光散景粒子星海（2,600 顆圓形發光 Bokeh 粒子）
      const pCount = 2600
      const pPos = new Float32Array(pCount * 3)
      const pAttr = new Float32Array(pCount * 3)
      for (let i = 0; i < pCount; i++) {
        pPos[i * 3] = (Math.random() - 0.5) * 44
        pPos[i * 3 + 1] = (Math.random() - 0.5) * 30
        pPos[i * 3 + 2] = (Math.random() - 0.5) * 44 - 8
        pAttr[i * 3] = Math.random() * 6.283
        pAttr[i * 3 + 1] = 0.4 + Math.pow(Math.random(), 2.0) * 1.8
        pAttr[i * 3 + 2] = Math.random()
      }
      const pGeo = new THREE.BufferGeometry()
      pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3))
      pGeo.setAttribute('aMeta', new THREE.BufferAttribute(pAttr, 3))
      this.pMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uBass: { value: 0 },
          uPulse: { value: 0 },
          uFlowY: { value: 0 },
          uFlowZ: { value: 0 },
          uCol1: { value: new THREE.Color(WORLDS[0].c1) },
          uCol2: { value: new THREE.Color(WORLDS[0].c2) },
        },
        vertexShader: [
          'attribute vec3 aMeta; uniform float uTime; uniform float uBass; uniform float uPulse; uniform float uFlowY; uniform float uFlowZ;',
          'varying float vMix; varying float vTwinkle;',
          'void main(){',
          '  vMix = aMeta.z;',
          '  vTwinkle = 0.55 + 0.45 * sin(uTime * 2.4 + aMeta.x * 3.0);',
          '  vec3 pos = position;',
          '  pos.y = mod(pos.y + uFlowY + 15.0, 30.0) - 15.0;',
          '  pos.z = mod(pos.z + uFlowZ + 26.0, 40.0) - 26.0;',
          '  vec4 mv = modelViewMatrix * vec4(pos, 1.0);',
          '  float sz = aMeta.y * (14.0 + uBass * 12.0 + uPulse * 10.0);',
          '  gl_PointSize = clamp(sz * (12.0 / max(1.0, -mv.z)), 2.0, 28.0);',
          '  gl_Position = projectionMatrix * mv;',
          '}',
        ].join('\n'),
        fragmentShader: [
          'uniform vec3 uCol1; uniform vec3 uCol2; varying float vMix; varying float vTwinkle;',
          'void main(){',
          '  float d = length(gl_PointCoord - vec2(0.5));',
          '  if (d > 0.48) discard;',
          '  float core = smoothstep(0.46, 0.0, d);',
          '  float glow = pow(core, 3.0) + pow(core, 7.0) * 0.9;',
          '  vec3 col = mix(uCol1, uCol2, vMix) * (1.05 + glow * 0.45);',
          '  gl_FragColor = vec4(col, glow * vTwinkle * 0.78);',
          '}',
        ].join('\n'),
      })
      this.particles = new THREE.Points(pGeo, this.pMat)
      this.envGroup.add(this.particles)

      // 3. 四態專屬程序化地景 Shader（取代共用 wireframe 地板：焦散海床 / 濕面落日海灣公路 / 星雲流體 / 量子星盤反應底面）
      const gridGeo = new THREE.PlaneGeometry(76, 56, 72, 52)
      gridGeo.rotateX(-Math.PI / 2)
      this.terrainMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uBass: { value: 0 },
          uPulse: { value: 0 },
          uWorld: { value: 0 },
          uShockR: { value: 42 },
          uShockAmp: { value: 0 },
          tNoise: { value: this.atmosTex },
          uCol1: { value: new THREE.Color(WORLDS[0].c1) },
          uCol2: { value: new THREE.Color(WORLDS[0].c2) },
        },
        vertexShader: [
          'uniform float uTime; uniform float uBass; uniform float uPulse; uniform float uWorld;',
          'varying vec2 vUv; varying vec3 vLocal;',
          'void main(){',
          '  vUv = uv;',
          '  vec3 p = position;',
          '  float dist = length(p.xz);',
          '  float flank = smoothstep(7.5, 22.0, abs(p.x));',
          '  if (uWorld < 0.5) {',
          '    p.y += sin(p.x * 0.22 + uTime * 0.7) * cos(p.z * 0.22 + uTime * 0.5) * (0.55 + uBass * 0.5) + flank * 2.2;',
          '  } else if (uWorld < 1.5) {',
          '    p.y += sin(p.z * 0.38 - uTime * 1.8) * 0.04;',
          '  } else if (uWorld < 2.5) {',
          '    p.y += sin(p.x * 0.26 + uTime * 0.9) * cos(p.z * 0.24 - uTime * 0.7) * (0.95 + uBass * 0.8 + uPulse * 0.6);',
          '  } else {',
          '    float ring = sin(dist * 0.85 - uTime * 1.8) * (0.42 + uBass * 0.55 + uPulse * 0.45);',
          '    p.y += ring;',
          '  }',
          '  vLocal = p;',
          '  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);',
          '}',
        ].join('\n'),
        fragmentShader: [
          'uniform float uTime; uniform float uBass; uniform float uPulse; uniform float uWorld;',
          'uniform float uShockR; uniform float uShockAmp; uniform sampler2D tNoise;',
          'uniform vec3 uCol1; uniform vec3 uCol2;',
          'varying vec2 vUv; varying vec3 vLocal;',
          'void main(){',
          '  vec2 uv = vUv;',
          '  float dist = length(vLocal.xz + vec2(0.0, 2.0));',
          '  float edgeFade = smoothstep(0.0, 0.18, uv.x) * smoothstep(1.0, 0.82, uv.x) * smoothstep(0.0, 0.22, uv.y) * smoothstep(1.0, 0.72, uv.y);',
          '  float shockRing = exp(-pow((dist - uShockR) * 0.36, 2.0)) * uShockAmp;',
          '  vec3 col = vec3(0.0);',
          '  float alpha = 0.0;',
          '  if (uWorld < 0.5) {',
          '    // 深海焦散海床 + 螢光孢子點',
          '    float c1 = texture2D(tNoise, vLocal.xz * 0.065 + vec2(uTime * 0.018, uTime * 0.012)).g;',
          '    float c2 = texture2D(tNoise, vLocal.xz * 0.11 - vec2(uTime * 0.014, uTime * 0.02)).g;',
          '    float caust = pow(c1 * c2 * 2.2, 1.15);',
          '    float spore = texture2D(tNoise, vLocal.xz * 0.09 + vec2(0.0, uTime * 0.008)).b;',
          '    col = mix(vec3(0.04, 0.38, 0.68), vec3(0.18, 0.92, 1.0), caust) * (0.28 + caust * 0.95 + uBass * 0.28);',
          '    col += vec3(0.45, 0.98, 1.0) * (spore * 1.4 + shockRing * 1.1);',
          '    alpha = (0.14 + caust * 0.42 + spore * 0.45 + shockRing * 0.55) * edgeFade;',
          '  } else if (uWorld < 1.5) {',
          '    // 濕潤鏡面 Outrun 大道 + 遠方地平線霞光倒影 + 透視光軌',
          '    float speedZ = vLocal.z + uTime * 7.5;',
          '    float gx = abs(fract(vLocal.x * 0.35 + 0.5) - 0.5);',
          '    float gz = abs(fract(speedZ * 0.35 + 0.5) - 0.5);',
          '    float line = max(smoothstep(0.445, 0.492, gx), smoothstep(0.435, 0.492, gz));',
          '    float wellCalm = mix(0.48, 1.0, smoothstep(2.4, 6.8, abs(vLocal.x)));',
          '    float farShimmer = smoothstep(4.0, -22.0, vLocal.z);',
          '    float sunStrip = exp(-pow(vLocal.x * 0.052, 2.0)) * farShimmer * (0.28 + 0.18 * sin(vLocal.z * 2.0 + uTime * 2.8));',
          '    vec3 refl = mix(vec3(0.96, 0.18, 0.52), vec3(1.0, 0.64, 0.22), farShimmer) * sunStrip;',
          '    col = mix(vec3(0.92, 0.16, 0.58), vec3(1.0, 0.52, 0.18), smoothstep(6.0, 22.0, abs(vLocal.x))) * line * wellCalm * (0.58 + uBass * 0.38);',
          '    col += refl * (0.36 * wellCalm + 0.16) + vec3(1.0, 0.82, 0.45) * shockRing * 0.9;',
          '    alpha = (line * 0.46 * wellCalm + sunStrip * 0.22 + shockRing * 0.5) * edgeFade;',
          '  } else if (uWorld < 2.5) {',
          '    // 極光星雲流體等高光絲與雙色星塵漩渦',
          '    float r1 = texture2D(tNoise, vLocal.xz * 0.045 + vec2(uTime * 0.012, -uTime * 0.008)).r;',
          '    float r2 = texture2D(tNoise, vLocal.xz * 0.06 - vec2(uTime * 0.01, uTime * 0.014)).a;',
          '    float contour = pow(abs(sin((r1 + r2) * 14.0)), 10.0);',
          '    col = mix(vec3(0.06, 0.92, 0.64), vec3(0.68, 0.28, 0.98), smoothstep(0.3, 0.75, r2)) * (0.28 + contour * 0.95 + uBass * 0.3);',
          '    col += vec3(0.55, 1.0, 0.85) * shockRing * 1.15;',
          '    alpha = (0.14 + contour * 0.46 + shockRing * 0.55) * edgeFade;',
          '  } else {',
          '    // 量子核心極座標星盤能量環 + 放射導流光子線',
          '    float ang = atan(vLocal.z + 2.0, vLocal.x);',
          '    float radRing = pow(abs(sin(dist * 1.05 - uTime * 1.2)), 14.0);',
          '    float spokes = pow(abs(sin(ang * 12.0)), 18.0) * smoothstep(2.0, 14.0, dist);',
          '    float pulseWave = pow(max(0.0, sin(dist * 0.55 - uTime * 2.8)), 6.0);',
          '    col = mix(uCol2, uCol1, radRing * 0.7 + pulseWave * 0.3) * (radRing * 0.82 + spokes * 0.62 + pulseWave * 0.36);',
          '    col += vec3(1.0, 0.92, 0.55) * shockRing * 1.2;',
          '    alpha = (0.08 + radRing * 0.38 + spokes * 0.30 + pulseWave * 0.22 + shockRing * 0.6) * edgeFade;',
          '  }',
          '  gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(6.0)), clamp(alpha, 0.0, 0.9));',
          '}',
        ].join('\n'),
      })
      this.gridMat = this.terrainMat
      this.gridMesh = new THREE.Mesh(gridGeo, this.terrainMat)
      this.gridMesh.position.set(0, -6.4, -15)
      this.envGroup.add(this.gridMesh)

      // 4a. [深海星塵] 發光水母群＋氣泡珠串＋斜射焦散光束
      this.biolumeGroup = new THREE.Group()
      this.jellies = []
      const bellGeo = new THREE.SphereGeometry(0.88, 32, 24, 0, Math.PI * 2, 0, Math.PI * 0.62)
      const tentGeo = new THREE.CylinderGeometry(0.018, 0.002, 2.2, 5, 16, true)
      tentGeo.translate(0, -1.1, 0)
      for (let i = 0; i < 8; i++) {
        const jg = new THREE.Group()
        const jCol = i % 2 === 0 ? 0x22d3ee : 0x60a5fa
        const bellMat = new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          uniforms: {
            uTime: { value: 0 },
            uContract: { value: 0 },
            uGlow: { value: 0 },
            uPhase: { value: i * 1.15 },
            uCol: { value: new THREE.Color(jCol) },
          },
          vertexShader: [
            'uniform float uTime; uniform float uContract; uniform float uPhase;',
            'varying float vFrac; varying vec3 vNorm; varying vec3 vView;',
            'void main(){',
            '  float frac = clamp((0.88 - position.y) / 1.18, 0.0, 1.0);',
            '  vFrac = frac;',
            '  float ang = atan(position.z, position.x);',
            '  float lobe = sin(ang * 8.0 + uTime * 0.7 + uPhase) * 0.045 * pow(frac, 1.6);',
            '  float billow = sin(uTime * 1.45 - frac * 2.4 + uPhase) * 0.08 * frac;',
            '  float radial = 1.0 + lobe + billow - uContract * 0.14 * pow(frac, 1.2);',
            '  vec3 p = position;',
            '  p.x *= radial;',
            '  p.z *= radial;',
            '  p.y += sin(ang * 8.0 + uTime * 0.7 + uPhase) * 0.03 * pow(frac, 2.0) + uContract * 0.08 * (1.0 - frac);',
            '  vec4 mv = modelViewMatrix * vec4(p, 1.0);',
            '  vNorm = normalize(normalMatrix * normal);',
            '  vView = normalize(-mv.xyz);',
            '  gl_Position = projectionMatrix * mv;',
            '}',
          ].join('\n'),
          fragmentShader: [
            'uniform vec3 uCol; uniform float uGlow; varying float vFrac; varying vec3 vNorm; varying vec3 vView;',
            'void main(){',
            '  float fres = pow(1.0 - abs(dot(normalize(vNorm), normalize(vView))), 2.0);',
            '  float radialRib = pow(0.5 + 0.5 * cos(atan(vNorm.z, vNorm.x) * 16.0), 6.0) * smoothstep(0.05, 0.85, vFrac);',
            '  float coreGlow = smoothstep(0.58, 0.0, vFrac) * 0.26;',
            '  float rimGlow = smoothstep(0.68, 0.96, vFrac) * 0.42;',
            '  float skirtFade = smoothstep(1.0, 0.72, vFrac);',
            '  float alpha = (0.06 + fres * (0.44 + uGlow * 0.32) + radialRib * 0.28 + coreGlow * (1.0 + uGlow * 2.2) + rimGlow) * skirtFade;',
            '  vec3 col = mix(uCol, vec3(0.75, 0.98, 1.0), fres * 0.55 + radialRib * 0.35 + coreGlow + rimGlow * 0.5 + uGlow * 0.22);',
            '  gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(6.0)), clamp(alpha, 0.0, 0.95));',
            '}',
          ].join('\n'),
        })
        const bell = new THREE.Mesh(bellGeo, bellMat)
        jg.add(bell)
        const tentMats = []
        for (let t = 0; t < 6; t++) {
          const ang = (t / 6) * Math.PI * 2
          const tMat = new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
            uniforms: {
              uTime: { value: 0 },
              uContract: { value: 0 },
              uPhase: { value: i * 1.15 + t * 0.9 },
              uDirX: { value: Math.cos(ang) },
              uDirZ: { value: Math.sin(ang) },
              uCol: { value: new THREE.Color(jCol) },
            },
            vertexShader: [
              'uniform float uTime; uniform float uContract; uniform float uPhase; uniform float uDirX; uniform float uDirZ;',
              'varying float vFrac;',
              'void main(){',
              '  float frac = clamp(-position.y / 2.2, 0.0, 1.0);',
              '  vFrac = frac;',
              '  float sway = frac * frac;',
              '  float w1 = sin(uTime * 1.45 - frac * 4.2 + uPhase) * sway * 0.42;',
              '  float w2 = cos(uTime * 1.05 - frac * 3.1 + uPhase * 1.6) * sway * 0.28;',
              '  float flare = -uContract * 0.22 * frac;',
              '  vec3 p = position;',
              '  p.x += w1 + uDirX * flare;',
              '  p.z += w2 + uDirZ * flare;',
              '  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);',
              '}',
            ].join('\n'),
            fragmentShader: [
              'uniform vec3 uCol; varying float vFrac;',
              'void main(){',
              '  float alpha = (1.0 - pow(vFrac, 1.35)) * 0.24;',
              '  gl_FragColor = vec4(uCol, alpha);',
              '}',
            ].join('\n'),
          })
          const tent = new THREE.Mesh(tentGeo, tMat)
          tent.position.set(Math.cos(ang) * 0.42, -0.15, Math.sin(ang) * 0.42)
          jg.add(tent)
          tentMats.push(tMat)
        }
        const spots = [
          [-12.2,  2.2, -4.2, 1.05],
          [ 12.4,  2.5, -4.5, 1.02],
          [-15.5, -1.6, -6.5, 0.92],
          [ 15.2, -1.2, -6.8, 0.95],
          [-10.2, -3.1, -8.5, 0.78],
          [ 10.6,  3.6, -9.0, 0.76],
          [-17.5,  3.2, -12.5, 0.72],
          [ 17.8, -2.6, -13.0, 0.70],
        ]
        const [jx, jy, jz, js] = spots[i]
        jg.position.set(jx, jy, jz)
        jg.scale.setScalar(js)
        this.biolumeGroup.add(jg)
        this.jellies.push({ group: jg, baseY: jg.position.y, phase: i * 1.15, bellMat, tentMats })
      }
      // 氣泡珠串 InstancedMesh（64 顆，自左右珊瑚熱泉蜿蜒升起）
      const bubCount = 64
      const bubGeo = new THREE.SphereGeometry(0.11, 10, 8)
      const bubMat = new THREE.MeshStandardMaterial({
        color: 0x7dd3fc,
        emissive: 0x06b6d4,
        emissiveIntensity: 0.55,
        roughness: 0.08,
        metalness: 0.1,
        transparent: true,
        opacity: 0.62,
      })
      this.bubbleIM = new THREE.InstancedMesh(bubGeo, bubMat, bubCount)
      this.bubbles = []
      for (let i = 0; i < bubCount; i++) {
        const side = i % 2 === 0 ? -1 : 1
        this.bubbles.push({
          x: side * (8.5 + Math.random() * 11.5),
          y: (Math.random() - 0.5) * 14,
          z: -3.5 - Math.random() * 14,
          s: 0.45 + Math.random() * 1.2,
          spd: 0.75 + Math.random() * 1.35,
          ph: Math.random() * 6.283,
        })
      }
      this.biolumeGroup.add(this.bubbleIM)

      // 深海雙翼鬼蝠魟巡游（2 隻 GLSL 振翅滑翔生物螢光剪影）
      this.mantaMeshes = []
      const mantaGeo = new THREE.PlaneGeometry(4.8, 2.5, 24, 12)
      mantaGeo.rotateX(-Math.PI * 0.5)
      for (let i = 0; i < 2; i++) {
        const mMat = new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          uniforms: { uTime: { value: 0 }, uPhase: { value: i * 2.4 }, uGlow: { value: 0.45 } },
          vertexShader: [
            'uniform float uTime; uniform float uPhase; varying vec2 vUv;',
            'void main(){',
            '  vUv = uv;',
            '  vec3 p = position;',
            '  float wing = abs(p.x) / 2.4;',
            '  p.y += sin(uTime * 1.85 + uPhase - wing * 2.1) * wing * wing * 0.75;',
            '  p.z += wing * 0.45;',
            '  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);',
            '}',
          ].join('\n'),
          fragmentShader: [
            'uniform float uGlow; varying vec2 vUv;',
            'void main(){',
            '  float x = abs(vUv.x - 0.5) * 2.0;',
            '  float y = vUv.y - 0.5;',
            '  float bodyShape = 1.0 - smoothstep(0.0, 0.5 - x * 0.48, abs(y + x * 0.14));',
            '  float tail = smoothstep(0.04, 0.0, abs(x)) * smoothstep(0.05, 0.48, -y) * 0.85;',
            '  float mask = max(bodyShape * smoothstep(1.0, 0.82, x), tail);',
            '  if (mask < 0.03) discard;',
            '  float spot = pow(0.5 + 0.5 * sin(x * 16.0) * cos(y * 14.0), 4.0);',
            '  vec3 col = mix(vec3(0.08, 0.52, 0.78), vec3(0.45, 0.96, 1.0), spot * 0.65 + (1.0 - bodyShape) * 0.4) * (0.7 + uGlow * 0.8);',
            '  gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(4.0)), clamp(mask * 0.58, 0.0, 0.8));',
            '}',
          ].join('\n'),
        })
        const mm = new THREE.Mesh(mantaGeo, mMat)
        mm.position.set(i === 0 ? -13.5 : 13.5, i === 0 ? 4.2 : -0.6, i === 0 ? -14.5 : -19.5)
        mm.scale.setScalar(i === 0 ? 1.15 : 0.92)
        this.biolumeGroup.add(mm)
        this.mantaMeshes.push({ mesh: mm, mat: mMat, dir: i === 0 ? 1 : -1, baseY: mm.position.y, phase: i * 2.4 })
      }

      // 斜射體積海面神光束（7 道柔和羽化漸層光幕）
      const rayGeo = new THREE.PlaneGeometry(2.6, 22)
      this.godRayMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: { uOpacity: { value: 0.08 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: [
          'uniform float uOpacity; varying vec2 vUv;',
          'void main(){',
          '  float hx = sin(vUv.x * 3.14159);',
          '  float hy = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.65, vUv.y);',
          '  gl_FragColor = vec4(vec3(0.28, 0.82, 1.0), pow(hx, 2.2) * hy * uOpacity);',
          '}',
        ].join('\n'),
      })
      for (let i = 0; i < 7; i++) {
        const ray = new THREE.Mesh(rayGeo, this.godRayMat)
        ray.position.set(-16.5 + i * 5.5, 3.2, -14 - (i % 2) * 3.5)
        ray.rotation.z = -0.26 + i * 0.08
        this.biolumeGroup.add(ray)
      }
      this.envGroup.add(this.biolumeGroup)

      // 4b. [日落霓虹] 寬景地平線巨型半沉落日穹頂＋外翼海岸稜線山脈＋平滑 Outrun 大道
      this.sunsetGroup = new THREE.Group()
      const sunGeo = new THREE.CircleGeometry(26.0, 96)
      this.sunMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uTime: { value: 0 }, uBass: { value: 0 } },
        vertexShader: [
          'varying vec2 vPos;',
          'void main(){',
          '  vPos = position.xy;',
          '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
          '}',
        ].join('\n'),
        fragmentShader: [
          'uniform float uTime; uniform float uBass; varying vec2 vPos;',
          'void main(){',
          '  float envY = vPos.y - 6.2;',
          '  float aboveHoriz = smoothstep(-6.45, -5.85, envY);',
          '  if (aboveHoriz <= 0.001) discard;',
          '  float r = length(vPos) / 21.5;',
          '  float disc = smoothstep(1.0, 0.965, r);',
          '  float corona = exp(-pow(max(0.0, r - 0.96) * 5.5, 1.5)) * 0.26;',
          '  float hNorm = clamp((envY + 6.4) / 21.7, 0.0, 1.0);',
          '  float gapDuty = mix(0.46, 0.0, smoothstep(0.04, 0.76, hNorm));',
          '  float band = fract(hNorm * 14.0 - uTime * 0.10);',
          '  float stripe = smoothstep(gapDuty - 0.03, gapDuty + 0.03, band);',
          '  vec3 lowCol = vec3(0.95, 0.14, 0.44);',
          '  vec3 midCol = vec3(0.98, 0.36, 0.22);',
          '  vec3 topCol = vec3(1.0, 0.72, 0.26);',
          '  vec3 col = mix(lowCol, midCol, smoothstep(0.05, 0.48, hNorm));',
          '  col = mix(col, topCol, smoothstep(0.42, 0.95, hNorm));',
          '  float wellVeil = mix(0.42, 0.88, smoothstep(2.6, 8.2, abs(vPos.x)));',
          '  float alpha = clamp((disc * stripe * 0.82 + corona) * aboveHoriz * wellVeil, 0.0, 0.88);',
          '  gl_FragColor = vec4(clamp(col * (0.54 + uBass * 0.16), vec3(0.0), vec3(3.0)), alpha);',
          '}',
        ].join('\n'),
      })
      const sunMesh = new THREE.Mesh(sunGeo, this.sunMat)
      sunMesh.position.set(0, -6.2, -35.0)
      this.sunsetGroup.add(sunMesh)

      // 合成波遠景無縫薄暮海岸稜線山脈（開闊海灣谷地＋銳利稜線＋霞霧融合）
      const mtnGeo = new THREE.PlaneGeometry(124, 28, 144, 38)
      const mtnPos = mtnGeo.attributes.position
      const smoothS = (a, b, v) => {
        const t = Math.max(0, Math.min(1, (v - a) / (b - a)))
        return t * t * (3 - 2 * t)
      }
      for (let k = 0; k < mtnPos.count; k++) {
        const mx = mtnPos.getX(k)
        const my = mtnPos.getY(k)
        const ax = Math.abs(mx)
        const valley = smoothS(21.5, 31.5, ax)
        const edgeX = smoothS(58.0, 42.0, ax)
        const edgeZ = smoothS(13.8, 3.0, Math.abs(my))
        const mask = valley * edgeX * edgeZ
        const r1 = 1 - Math.abs(Math.sin(mx * 0.14 + my * 0.09 + 0.6))
        const r2 = Math.pow(1 - Math.abs(Math.sin(mx * 0.27 - my * 0.21 + 1.9)), 1.4)
        const r3 = 1 - Math.abs(Math.sin(mx * 0.48 + my * 0.37 + 0.3))
        const h = mask * (0.8 + r1 * 3.1 + r2 * 2.5 + r3 * 0.85)
        mtnPos.setZ(k, h)
      }
      mtnGeo.computeVertexNormals()
      this.sunsetMtnMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: true,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uBass: { value: 0 },
          uShock: { value: 0 },
        },
        vertexShader: [
          'varying float vH; varying vec3 vNorm; varying vec3 vWorld;',
          'void main(){',
          '  vH = position.z;',
          '  vec4 wp = modelMatrix * vec4(position, 1.0);',
          '  vWorld = wp.xyz;',
          '  vNorm = normalize(mat3(modelMatrix) * normal);',
          '  gl_Position = projectionMatrix * viewMatrix * wp;',
          '}',
        ].join('\n'),
        fragmentShader: [
          'uniform float uTime; uniform float uBass; uniform float uShock;',
          'varying float vH; varying vec3 vNorm; varying vec3 vWorld;',
          'void main(){',
          '  float alpha = smoothstep(0.05, 0.72, vH);',
          '  if (alpha < 0.02) discard;',
          '  vec3 n = normalize(vNorm);',
          '  vec3 toSun = normalize(vec3(0.0, 2.0, -35.0) - vWorld);',
          '  float sunRim = pow(clamp(dot(n, toSun) * 0.5 + 0.5, 0.0, 1.0), 3.0);',
          '  float elev = clamp(vH / 6.2, 0.0, 1.0);',
          '  vec3 haze = vec3(0.38, 0.12, 0.28);',
          '  vec3 base = mix(vec3(0.28, 0.08, 0.26), vec3(0.11, 0.04, 0.19), pow(elev, 0.8));',
          '  float contour = pow(abs(sin(vH * 4.8 - uTime * 0.24)), 20.0) * smoothstep(0.6, 2.2, vH);',
          '  float ridgeLine = pow(1.0 - clamp(n.y, 0.0, 1.0), 2.2) * smoothstep(0.45, 1.9, vH);',
          '  vec3 warmGlow = mix(vec3(0.95, 0.26, 0.56), vec3(1.0, 0.62, 0.26), sunRim * 0.68 + elev * 0.32);',
          '  vec3 col = base + warmGlow * (sunRim * 0.45 + contour * (0.46 + uBass * 0.24 + uShock * 0.32) + ridgeLine * 0.28);',
          '  col = mix(haze, col, smoothstep(0.06, 1.8, vH));',
          '  gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(4.0)), alpha);',
          '}',
        ].join('\n'),
      })
      const mtnMesh = new THREE.Mesh(mtnGeo, this.sunsetMtnMat)
      mtnMesh.rotation.x = -Math.PI * 0.5
      mtnMesh.position.set(0, -6.42, -28.0)
      this.sunsetGroup.add(mtnMesh)
      this.envGroup.add(this.sunsetGroup)

      // 4c. [極光星雲] 四重環場磁力線極光天幕＋斜跨行星六角水晶環帶＋節拍流星雨
      this.auroraGroup = new THREE.Group()
      this.auroraMats = []
      for (let i = 0; i < 4; i++) {
        const rad = 25 + i * 3.8
        const aGeo = new THREE.CylinderGeometry(rad, rad, 11.8, 72, 12, true, Math.PI * 0.60, Math.PI * 0.80)
        const aMat = new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          uniforms: {
            uTime: { value: 0 },
            uMid: { value: 0 },
            uOffset: { value: i * 1.85 },
            tNoise: { value: this.atmosTex },
          },
          vertexShader: [
            'uniform float uTime; uniform float uMid; uniform float uOffset; varying vec2 vUv;',
            'void main(){',
            '  vUv = uv;',
            '  vec3 p = position;',
            '  float ang = atan(p.z, p.x);',
            '  float wave = sin(ang * 5.0 + uTime * 0.8 + uOffset) * (1.2 + uMid * 2.1);',
            '  p.x += cos(ang) * wave;',
            '  p.z += sin(ang) * wave;',
            '  p.y += sin(ang * 3.5 - uTime * 0.5 + uOffset) * 1.1;',
            '  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);',
            '}',
          ].join('\n'),
          fragmentShader: [
            'uniform float uTime; uniform float uMid; uniform float uOffset; uniform sampler2D tNoise; varying vec2 vUv;',
            'void main(){',
            '  float vFade = smoothstep(0.0, 0.24, vUv.y) * smoothstep(1.0, 0.58, vUv.y);',
            '  float hFade = smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);',
            '  float ray1 = texture2D(tNoise, vec2(vUv.x * 5.2 + uTime * 0.04 + uOffset * 0.2, 0.25)).r;',
            '  float ray2 = 0.5 + 0.5 * sin(vUv.x * 56.0 + uTime * 1.2 + uOffset);',
            '  float striations = pow(ray1 * 0.72 + ray2 * 0.42, 1.6);',
            '  vec3 col = mix(vec3(0.06, 0.96, 0.64), vec3(0.66, 0.24, 0.98), smoothstep(0.18, 0.82, vUv.y));',
            '  col = mix(col, vec3(0.95, 0.34, 0.72), smoothstep(0.65, 0.95, vUv.y) * 0.55);',
            '  float alpha = vFade * hFade * (0.22 + striations * 0.58 + uMid * 0.35);',
            '  gl_FragColor = vec4(clamp(col * (0.85 + striations * 0.5), vec3(0.0), vec3(4.0)), clamp(alpha, 0.0, 0.82));',
            '}',
          ].join('\n'),
        })
        const aMesh = new THREE.Mesh(aGeo, aMat)
        aMesh.position.set(0, 2.0 + i * 1.35, -3)
        aMesh.rotation.y = Math.PI
        this.auroraGroup.add(aMesh)
        this.auroraMats.push(aMat)
      }
      // 聯覺流星雨光梭（10 道 InstancedMesh）
      this.cometIM = new THREE.InstancedMesh(
        new THREE.BoxGeometry(2.8, 0.08, 0.08),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(0.85, 1.4, 1.25), blending: THREE.AdditiveBlending, transparent: true, opacity: 0.85 }),
        10
      )
      this.comets = []
      for (let i = 0; i < 10; i++) {
        this.comets.push({ x: -24, y: 10, z: -12, vx: 0, vy: 0, life: 0, maxLife: 1 })
      }
      this.cometIM.count = 0
      this.auroraGroup.add(this.cometIM)
      this.iceCrystals = []
      this.envGroup.add(this.auroraGroup)

      // 4d. [量子核心] 教堂級全景星盤戴森環＋雙翼同步輻射加速塔＋跨塔電漿光弧
      this.quantumGroup = new THREE.Group()
      this.rings = []
      const nodeGeo = new THREE.SphereGeometry(0.16, 10, 8)
      const nodeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.35, 0.65), blending: THREE.AdditiveBlending })
      const dRadii = [7.6, 10.2, 12.8, 15.5, 18.4]
      for (let i = 0; i < dRadii.length; i++) {
        const rr = dRadii[i]
        const rg = new THREE.TorusGeometry(rr, 0.075, 12, 88)
        const rm = new THREE.MeshStandardMaterial({
          color: 0x1e293b,
          emissive: i % 2 === 0 ? 0xfacc15 : 0x38bdf8,
          emissiveIntensity: 0.72,
          roughness: 0.2,
          metalness: 0.85,
        })
        const ringHolder = new THREE.Group()
        ringHolder.add(new THREE.Mesh(rg, rm))
        for (let n = 0; n < 8; n++) {
          const ang = (n / 8) * Math.PI * 2
          const nd = new THREE.Mesh(nodeGeo, nodeMat)
          nd.position.set(Math.cos(ang) * rr, Math.sin(ang) * rr, 0)
          ringHolder.add(nd)
        }
        ringHolder.position.set(0, 0.4, -12.5 - i * 1.9)
        this.quantumGroup.add(ringHolder)
        this.rings.push(ringHolder)
      }
      // 遠景全息電漿奇點＋Fresnel 磁約束力場＋精密三軸金屬星盤陀螺儀（退至 z = -16.5）
      this.coreMesh = new THREE.Group()
      this.coreMesh.position.set(0, 0.4, -16.5)
      this.corePlasmaMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uBass: { value: 0 },
          tNoise: { value: this.atmosTex },
        },
        vertexShader: [
          'varying vec3 vNorm; varying vec3 vView; varying vec2 vUv;',
          'void main(){',
          '  vUv = uv;',
          '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
          '  vNorm = normalize(normalMatrix * normal);',
          '  vView = normalize(-mv.xyz);',
          '  gl_Position = projectionMatrix * mv;',
          '}',
        ].join('\n'),
        fragmentShader: [
          'uniform float uTime; uniform float uBass; uniform sampler2D tNoise;',
          'varying vec3 vNorm; varying vec3 vView; varying vec2 vUv;',
          'void main(){',
          '  float ndv = clamp(dot(normalize(vNorm), normalize(vView)), 0.0, 1.0);',
          '  float n1 = texture2D(tNoise, vUv * 2.4 + vec2(uTime * 0.06, -uTime * 0.04)).r;',
          '  float n2 = texture2D(tNoise, vUv * 3.6 - vec2(uTime * 0.05, uTime * 0.07)).a;',
          '  float turb = 0.68 + 0.32 * (n1 * 0.6 + n2 * 0.4);',
          '  float core = pow(ndv, 3.6);',
          '  float corona = pow(ndv, 1.45) * turb;',
          '  vec3 col = mix(vec3(0.14, 0.68, 1.0), vec3(1.0, 0.88, 0.48), smoothstep(0.15, 0.85, core + n1 * 0.25));',
          '  col = mix(col, vec3(1.0, 0.98, 0.92), core * 0.78);',
          '  float alpha = clamp(corona * (0.72 + uBass * 0.25), 0.0, 0.92);',
          '  gl_FragColor = vec4(clamp(col * (0.95 + uBass * 0.35), vec3(0.0), vec3(4.2)), alpha);',
          '}',
        ].join('\n'),
      })
      this.corePlasma = new THREE.Mesh(new THREE.SphereGeometry(1.55, 36, 28), this.corePlasmaMat)

      this.coreShellMat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.FrontSide,
        uniforms: {
          uTime: { value: 0 },
          uBass: { value: 0 },
        },
        vertexShader: [
          'varying vec3 vNorm; varying vec3 vView; varying vec2 vUv;',
          'void main(){',
          '  vUv = uv;',
          '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
          '  vNorm = normalize(normalMatrix * normal);',
          '  vView = normalize(-mv.xyz);',
          '  gl_Position = projectionMatrix * mv;',
          '}',
        ].join('\n'),
        fragmentShader: [
          'uniform float uTime; uniform float uBass;',
          'varying vec3 vNorm; varying vec3 vView; varying vec2 vUv;',
          'void main(){',
          '  float ndv = clamp(dot(normalize(vNorm), normalize(vView)), 0.0, 1.0);',
          '  float fres = pow(1.0 - ndv, 2.7);',
          '  float bands = pow(0.5 + 0.5 * sin(vUv.y * 28.0 - uTime * 2.2), 6.0) * 0.35;',
          '  float lon = pow(0.5 + 0.5 * sin(vUv.x * 24.0 + uTime * 0.8), 8.0) * 0.22;',
          '  vec3 col = mix(vec3(0.18, 0.72, 1.0), vec3(0.98, 0.82, 0.36), bands * 0.7);',
          '  float alpha = clamp(fres * (0.68 + bands + lon + uBass * 0.22), 0.0, 0.85);',
          '  gl_FragColor = vec4(clamp(col * (0.95 + uBass * 0.25), vec3(0.0), vec3(3.6)), alpha);',
          '}',
        ].join('\n'),
      })
      this.coreShell = new THREE.Mesh(new THREE.SphereGeometry(2.35, 40, 30), this.coreShellMat)

      this.coreMat = new THREE.MeshStandardMaterial({
        color: 0x334155,
        emissive: 0xfacc15,
        emissiveIntensity: 0.68,
        roughness: 0.2,
        metalness: 0.85,
        transparent: true,
        opacity: 0.74,
      })
      this.coreCage = new THREE.Group()
      const gyroGeo = new THREE.TorusGeometry(3.15, 0.042, 12, 84)
      const gyroBeadGeo = new THREE.SphereGeometry(0.075, 8, 6)
      const gyroBeadMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 1.25, 0.58), blending: THREE.AdditiveBlending })
      const gyroAngles = [
        [0.45, 0.1, 0],
        [-0.75, 1.05, 0.4],
        [1.15, -0.55, -0.35],
      ]
      for (let g = 0; g < gyroAngles.length; g++) {
        const gh = new THREE.Group()
        gh.add(new THREE.Mesh(gyroGeo, this.coreMat))
        for (let b = 0; b < 4; b++) {
          const ang = (b / 4) * Math.PI * 2
          const bead = new THREE.Mesh(gyroBeadGeo, gyroBeadMat)
          bead.position.set(Math.cos(ang) * 3.15, Math.sin(ang) * 3.15, 0)
          gh.add(bead)
        }
        gh.rotation.set(gyroAngles[g][0], gyroAngles[g][1], gyroAngles[g][2])
        this.coreCage.add(gh)
      }
      this.coreMesh.add(this.corePlasma, this.coreShell, this.coreCage)
      this.quantumGroup.add(this.coreMesh)

      // 40 枚多切面半透明清漆水晶雙錐（三色階切面頂點色＋Fresnel 晶稜光暈＋景深霧化融合）
      const buildQuantumShardGeo = () => {
        const base = new THREE.OctahedronGeometry(0.24, 0)
        base.scale(0.56, 1.48, 0.56)
        const geo = base.toNonIndexed()
        base.dispose()
        geo.computeVertexNormals()
        const pos = geo.attributes.position
        const nrm = geo.attributes.normal
        const cols = new Float32Array(pos.count * 3)
        for (let i = 0; i < pos.count; i++) {
          const ny = nrm.getY(i)
          const nx = nrm.getX(i)
          const lum = ny > 0.35 ? 1.18 : ny < -0.35 ? 0.72 : (nx > 0 ? 1.02 : 0.84)
          cols[i * 3] = lum
          cols[i * 3 + 1] = lum
          cols[i * 3 + 2] = lum
        }
        geo.setAttribute('color', new THREE.BufferAttribute(cols, 3))
        return geo
      }
      this.qShardMat = new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        vertexColors: true,
        roughness: 0.08,
        metalness: 0.16,
        clearcoat: 1.0,
        clearcoatRoughness: 0.04,
        envMapIntensity: 1.55,
        transparent: true,
        opacity: 0.74,
        depthWrite: false,
      })
      this.qShardMat.customProgramCacheKey = () => 'tet-quantum-shard-v1'
      this.qShardMat.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vQsNrm;\nvarying vec3 vQsView;\nvarying float vQsDist;')
          .replace(
            '#include <project_vertex>',
            [
              '#include <project_vertex>',
              'vQsNrm = normalize(normal);',
              'mat3 qsMV = mat3(modelViewMatrix);',
              '#ifdef USE_INSTANCING',
              '  qsMV = qsMV * mat3(instanceMatrix);',
              '#endif',
              'vQsView = normalize(transpose(qsMV) * (-mvPosition.xyz));',
              'vQsDist = -mvPosition.z;',
            ].join('\n')
          )
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vQsNrm;\nvarying vec3 vQsView;\nvarying float vQsDist;')
          .replace(
            '#include <emissivemap_fragment>',
            [
              '#include <emissivemap_fragment>',
              'float qsFres = pow(1.0 - abs(dot(normalize(vQsNrm), normalize(vQsView))), 2.1);',
              'float qsFade = smoothstep(32.0, 12.0, vQsDist);',
              'vec3 qsTint = clamp(diffuseColor.rgb, vec3(0.05), vec3(1.4));',
              'totalEmissiveRadiance += clamp(qsTint * (0.28 + qsFres * 0.78) * qsFade, vec3(0.0), vec3(1.6));',
              'diffuseColor.a *= mix(0.32, 1.0, qsFade);',
            ].join('\n')
          )
      }
      this.quantumShardsIM = new THREE.InstancedMesh(buildQuantumShardGeo(), this.qShardMat, 40)
      this.qShardMeta = []
      for (let i = 0; i < 40; i++) {
        const side = i < 20 ? -1 : 1
        this.qShardMeta.push({
          x: side * (9.2 + Math.random() * 12.5),
          y: -4.5 + Math.random() * 10.5,
          z: -4.5 - Math.random() * 14.0,
          sc: 0.55 + Math.random() * 0.85,
          ph: i * 0.85,
        })
        this._tmpCol.setHex(i % 2 === 0 ? 0xfacc15 : 0x38bdf8)
        this.quantumShardsIM.setColorAt(i, this._tmpCol)
      }
      if (this.quantumShardsIM.instanceColor) this.quantumShardsIM.instanceColor.needsUpdate = true
      this.quantumGroup.add(this.quantumShardsIM)
      this.envGroup.add(this.quantumGroup)

      // 5. 3D 實體透視棋盤系統（boardRig：1 unit = 1 cell，與 #tet-cv 像素級對齊）
      this.initBoard3D()

      // 6. 門檻式雙層 HDR Bloom＋色散＋暗角＋ACES 色調映射
      this.initBloom()
      // 7. 預編譯所有世界與特效著色器（避免切換舞台或消行／大招時卡頓）
      this.precompileAll()
      this.setWorld(0)
    }

    initBoard3D() {
      this.boardRig = new THREE.Group()
      this.scene.add(this.boardRig)

      // 4 張常駐程序化法線貼圖
      this.normalTex = {
        seaglass: makeNormalTexture('seaglass'),
        brushed: makeNormalTexture('brushed'),
        icefacet: makeNormalTexture('icefacet'),
        circuit: makeNormalTexture('circuit'),
      }

      // 清透世界色玻璃井底背板（退後至 z = -0.84，去黑底化讓後方舞台自然透出）
      this.wellBackMat = new THREE.MeshStandardMaterial({
        color: 0x0c2d48,
        roughness: 0.25,
        metalness: 0.12,
        transparent: true,
        opacity: 0.15,
        depthWrite: false,
      })
      const backMesh = new THREE.Mesh(new THREE.PlaneGeometry(10.22, 20.22), this.wellBackMat)
      backMesh.position.set(0, 0, -0.84)
      this.boardRig.add(backMesh)

      // 3D 內格線＋井壁內側透視深度肋條（從前緣 z = +0.28 延伸至井底 z = -0.80）
      const gPts = []
      for (let x = 0; x <= 10; x++) {
        gPts.push(x - 5, -10, -0.80, x - 5, 10, -0.80)
        // 上下內緣深度肋線
        gPts.push(x - 5, -10, 0.28, x - 5, -10, -0.80)
        gPts.push(x - 5, 10, 0.28, x - 5, 10, -0.80)
      }
      for (let y = 0; y <= 20; y++) {
        gPts.push(-5, y - 10, -0.80, 5, y - 10, -0.80)
        // 左右井壁內側深度刻度肋線
        gPts.push(-5, y - 10, 0.28, -5, y - 10, -0.80)
        gPts.push(5, y - 10, 0.28, 5, y - 10, -0.80)
      }
      const gGeo = new THREE.BufferGeometry()
      gGeo.setAttribute('position', new THREE.Float32BufferAttribute(gPts, 3))
      this.wellGridMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.26 })
      this.boardRig.add(new THREE.LineSegments(gGeo, this.wellGridMat))

      // 珠光緞面銀鈦金屬立柱與底座（提亮避免融進暗色背景）
      const pillarMat = new THREE.MeshStandardMaterial({
        color: 0x64748b,
        roughness: 0.28,
        metalness: 0.46,
        normalMap: this.normalTex.brushed,
        normalScale: new THREE.Vector2(0.24, 0.24),
      })
      const sideGeo = new THREE.BoxGeometry(0.28, 20.52, 1.26)
      const leftP = new THREE.Mesh(sideGeo, pillarMat)
      leftP.position.set(-5.18, -0.02, -0.26)
      const rightP = new THREE.Mesh(sideGeo, pillarMat)
      rightP.position.set(5.18, -0.02, -0.26)
      const botP = new THREE.Mesh(new THREE.BoxGeometry(10.66, 0.30, 1.28), pillarMat)
      botP.position.set(0, -10.18, -0.26)
      this.boardRig.add(leftP, rightP, botP)

      // 發光世界嵌條
      this.trimMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 0.9, 1.25), blending: THREE.AdditiveBlending })
      const trimGeo = new THREE.BoxGeometry(0.06, 20.18, 0.08)
      const lt = new THREE.Mesh(trimGeo, this.trimMat); lt.position.set(-5.03, 0, 0.28)
      const rt = new THREE.Mesh(trimGeo, this.trimMat); rt.position.set(5.03, 0, 0.28)
      const bt = new THREE.Mesh(new THREE.BoxGeometry(10.12, 0.07, 0.08), this.trimMat); bt.position.set(0, -10.02, 0.28)
      this.boardRig.add(lt, rt, bt)

      // 頂部危險警戒線（堆疊 >= 15 行時紅光脈衝）
      this.dangerMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending })
      const dangerBar = new THREE.Mesh(new THREE.BoxGeometry(10.06, 0.07, 0.08), this.dangerMat)
      dangerBar.position.set(0, 10.04, 0.28)
      this.boardRig.add(dangerBar)

      // 左側 3D 垃圾行預警電漿柱（最多 16 格）
      const gBarGeo = new THREE.BoxGeometry(0.18, 0.78, 0.18)
      const gBarMat = new THREE.MeshBasicMaterial({ color: 0xffffff })
      this.garbageIM = new THREE.InstancedMesh(gBarGeo, gBarMat, 16)
      this.garbageIM.count = 0
      this.garbageIM.setColorAt(0, new THREE.Color(0xef4444))
      if (this.garbageIM.instanceColor) this.garbageIM.instanceColor.needsUpdate = true
      this.boardRig.add(this.garbageIM)

      // 導角圓角形狀工具（Ghost 外框繼續使用 ExtrudeGeometry）
      const mkRoundedShape = (half, rad) => {
        const s = new THREE.Shape()
        s.moveTo(-half + rad, -half)
        s.lineTo(half - rad, -half)
        s.quadraticCurveTo(half, -half, half, -half + rad)
        s.lineTo(half, half - rad)
        s.quadraticCurveTo(half, half, half - rad, half)
        s.lineTo(-half + rad, half)
        s.quadraticCurveTo(-half, half, -half, half - rad)
        s.lineTo(-half, -half + rad)
        s.quadraticCurveTo(-half, -half, -half + rad, -half)
        return s
      }

      // 六面十二導角真立方體積 3D 方塊（MeshPhysicalMaterial＋GLSL 內部折射視差晶核＋Fresnel 側壁邊緣光）
      const outerGeo = buildChamferCubeGeo()
      this.outerBlockMat = new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        roughness: 0.08,
        metalness: 0.08,
        clearcoat: 1.0,
        clearcoatRoughness: 0.03,
        envMapIntensity: 1.45,
        normalMap: this.normalTex.seaglass,
        normalScale: new THREE.Vector2(0.14, 0.14),
        vertexColors: true,
        transparent: false,
      })
      this.outerBlockMat.customProgramCacheKey = () => 'tet-crystal-cube-v1'
      this.outerBlockMat.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            [
              '#include <common>',
              'varying vec3 vTetLocalPos;',
              'varying vec3 vTetLocalNrm;',
              'varying vec3 vTetLocalView;',
            ].join('\n')
          )
          .replace(
            '#include <project_vertex>',
            [
              '#include <project_vertex>',
              'vTetLocalPos = position;',
              'vTetLocalNrm = normalize(normal);',
              'mat3 tetMV = mat3(modelViewMatrix);',
              '#ifdef USE_INSTANCING',
              '  tetMV = tetMV * mat3(instanceMatrix);',
              '#endif',
              'vTetLocalView = normalize(transpose(tetMV) * (-mvPosition.xyz));',
            ].join('\n')
          )
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            [
              '#include <common>',
              'varying vec3 vTetLocalPos;',
              'varying vec3 vTetLocalNrm;',
              'varying vec3 vTetLocalView;',
            ].join('\n')
          )
          .replace(
            '#include <emissivemap_fragment>',
            [
              '#include <emissivemap_fragment>',
              'vec3 tv = normalize(vTetLocalView);',
              'vec3 tn = normalize(vTetLocalNrm);',
              'float fres = pow(1.0 - abs(dot(tn, tv)), 2.2);',
              'float tz = max(0.25, abs(tv.z));',
              'vec2 pCore = vTetLocalPos.xy - tv.xy * ((vTetLocalPos.z + 0.10) / tz) * 0.42;',
              'float dCore = max(abs(pCore.x), abs(pCore.y));',
              'float coreGlow = smoothstep(0.27, 0.04, dCore) * smoothstep(0.35, 0.85, abs(tn.z));',
              'float sideRim = fres * (0.28 + 0.24 * (1.0 - abs(tn.z)));',
              'vec3 baseTint = clamp(diffuseColor.rgb, vec3(0.05), vec3(1.5));',
              'totalEmissiveRadiance += clamp(baseTint * (coreGlow * 0.48 + sideRim * 0.62) + vec3(coreGlow * 0.22), vec3(0.0), vec3(1.2));',
            ].join('\n')
          )
      }
      this.outerBlockIM = new THREE.InstancedMesh(outerGeo, this.outerBlockMat, 240)
      this.outerBlockIM.count = 0
      this.outerBlockIM.setColorAt(0, new THREE.Color(0xffffff))
      if (this.outerBlockIM.instanceColor) this.outerBlockIM.instanceColor.needsUpdate = true
      this.boardRig.add(this.outerBlockIM)

      // 左右翼艙 3D 晶透預覽方塊（HOLD + NEXT ×3 共 4 組 × 4 格，直屬 scene 追蹤各自 DOM 展示窗）
      this.previewIM = new THREE.InstancedMesh(outerGeo, this.outerBlockMat, 20)
      this.previewIM.count = 0
      this.previewIM.frustumCulled = false
      this.previewIM.setColorAt(0, new THREE.Color(0xffffff))
      if (this.previewIM.instanceColor) this.previewIM.instanceColor.needsUpdate = true
      this.scene.add(this.previewIM)

      // 3D 十二稜全息體積落點預示框（取代扁平 2D 方框，前後框＋4 條 Z 軸深度稜柱）
      this.ghostBlockIM = new THREE.InstancedMesh(
        buildHologramCubeGeo(),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false }),
        8
      )
      this.ghostBlockIM.count = 0
      this.ghostBlockIM.setColorAt(0, new THREE.Color(0xffffff))
      if (this.ghostBlockIM.instanceColor) this.ghostBlockIM.instanceColor.needsUpdate = true
      this.boardRig.add(this.ghostBlockIM)

      // 3D 半透明全息內體積（讓落點具備清透立體量感）
      this.ghostFillIM = new THREE.InstancedMesh(
        new THREE.BoxGeometry(0.82, 0.82, 0.76),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.14, blending: THREE.AdditiveBlending, depthWrite: false }),
        8
      )
      this.ghostFillIM.count = 0
      this.ghostFillIM.setColorAt(0, new THREE.Color(0xffffff))
      if (this.ghostFillIM.instanceColor) this.ghostFillIM.instanceColor.needsUpdate = true
      this.boardRig.add(this.ghostFillIM)

      // 垂直雷射對位導引光幕（連接活動方塊最左／最右緣與全息落點）
      this.guideBeamIM = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(0.055, 1),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
        4
      )
      this.guideBeamIM.count = 0
      this.guideBeamIM.setColorAt(0, new THREE.Color(0xffffff))
      if (this.guideBeamIM.instanceColor) this.guideBeamIM.instanceColor.needsUpdate = true
      this.boardRig.add(this.guideBeamIM)

      // 3D Hard Drop 垂直光帶
      this.beamIM = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(0.84, 1),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
        24
      )
      this.beamIM.count = 0
      this.beamIM.setColorAt(0, new THREE.Color(0xffffff))
      if (this.beamIM.instanceColor) this.beamIM.instanceColor.needsUpdate = true
      this.boardRig.add(this.beamIM)

      // 3D 消行水平雷射掃描光刃
      this.sweepIM = new THREE.InstancedMesh(
        new THREE.BoxGeometry(10.3, 0.55, 0.65),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false }),
        8
      )
      this.sweepIM.count = 0
      this.sweepIM.setColorAt(0, new THREE.Color(1.4, 1.4, 1.4))
      if (this.sweepIM.instanceColor) this.sweepIM.instanceColor.needsUpdate = true
      this.boardRig.add(this.sweepIM)

      // 3D 爆裂翻滾碎塊
      const shGeo = new THREE.OctahedronGeometry(0.20, 0)
      this.shatterIM = new THREE.InstancedMesh(
        shGeo,
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false }),
        180
      )
      this.shatterIM.count = 0
      this.shatterIM.setColorAt(0, new THREE.Color(1.3, 1.3, 1.3))
      if (this.shatterIM.instanceColor) this.shatterIM.instanceColor.needsUpdate = true
      this.boardRig.add(this.shatterIM)

      // 3D 電離等離子體衝擊波前（失敗／Perfect Clear／ZONE 共用 3 枚解析極座標 ShaderMesh，恆定極細電弧絕不變成厚圈）
      const swPlaneGeo = new THREE.PlaneGeometry(2.0, 2.0, 1, 1)
      const swVert = [
        'varying vec2 vUv;',
        'void main(){',
        '  vUv = uv;',
        '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
        '}',
      ].join('\n')
      const swFrag = [
        'uniform float uProg; uniform float uOpacity; uniform vec3 uCol; uniform float uSeed;',
        'varying vec2 vUv;',
        'void main(){',
        '  vec2 p = (vUv - 0.5) * 2.0;',
        '  float r = length(p);',
        '  if (r > 1.0 || uOpacity <= 0.002) discard;',
        '  float eased = 1.0 - pow(1.0 - clamp(uProg, 0.0, 1.0), 2.8);',
        '  float front = mix(0.05, 0.90, eased);',
        '  float ang = atan(p.y, p.x);',
        '  float wobble = (sin(ang * 7.0 + uSeed + uProg * 5.0) * 0.012 + cos(ang * 13.0 - uProg * 8.0) * 0.007) * eased;',
        '  float rf = r + wobble;',
        '  float wLead = mix(0.015, 0.030, eased);',
        '  float lead = exp(-pow((rf - front) / wLead, 2.0));',
        '  float behind = clamp((front - rf) / max(0.08, front * 0.40), 0.0, 1.0);',
        '  float wake = pow(1.0 - behind, 2.8) * step(rf, front) * smoothstep(0.02, 0.14, rf) * 0.28;',
        '  float rays = 0.60 + 0.40 * pow(0.5 + 0.5 * sin(ang * 28.0 + uSeed * 3.0 + uProg * 9.0) * cos(ang * 11.0 - uProg * 6.0), 1.5);',
        '  float echo = exp(-pow((rf - front * 0.72) / (wLead * 0.8), 2.0)) * (1.0 - eased) * 0.36;',
        '  float spokes = pow(max(0.0, sin(ang * 16.0 + uSeed * 5.0)), 14.0) * exp(-abs(rf - front * 0.86) * 10.0) * (1.0 - eased) * 0.48;',
        '  float coreFlash = exp(-r * 8.0) * pow(max(0.0, 1.0 - uProg * 3.6), 2.2);',
        '  vec3 crestCol = mix(uCol * 1.25, vec3(1.0, 0.95, 0.90), pow(lead, 1.6) * 0.82);',
        '  vec3 col = crestCol * (lead * (0.82 + 0.36 * rays) + coreFlash * 1.1) + uCol * (wake * rays * 0.80 + echo * 0.90 + spokes);',
        '  float envFade = pow(1.0 - clamp(uProg, 0.0, 1.0), 1.55) * smoothstep(0.0, 0.05, uProg) * smoothstep(1.0, 0.86, r);',
        '  float intensity = lead * (0.76 + 0.34 * rays) + wake * rays + echo * rays + spokes + coreFlash;',
        '  float alpha = clamp(intensity * envFade * uOpacity, 0.0, 0.86);',
        '  gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(3.5)), alpha);',
        '}',
      ].join('\n')
      this.shockwaveMeshes = []
      for (let i = 0; i < 3; i++) {
        const rm = new THREE.ShaderMaterial({
          uniforms: {
            uProg: { value: 0 },
            uOpacity: { value: 0 },
            uCol: { value: new THREE.Color(0xff3b6b) },
            uSeed: { value: i * 2.17 },
          },
          vertexShader: swVert,
          fragmentShader: swFrag,
          transparent: true,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
          depthWrite: false,
        })
        const ring = new THREE.Mesh(swPlaneGeo, rm)
        ring.visible = true
        ring.scale.setScalar(0.0001)
        this.boardRig.add(ring)
        this.shockwaveMeshes.push(ring)
      }
    }

    triggerShockwave3D(gx, gy, hexCol, maxScale = 7.5, delay = 0, tiltX = 0.36, tiltY = -0.12) {
      if (!this.ready || !this.shockwaveMeshes) return
      this.shockwaves3d.push({ gx, gy, col: hexCol, maxScale, delay, tiltX, tiltY, age: 0, dur: 0.78 })
      if (this.shockwaves3d.length > 3) this.shockwaves3d.shift()
    }

    spawnBeam3D(gx, yStart, yEnd, hexCol) {
      if (!this.ready) return
      const idx = this.beam3dCount < this.beams3d.length ? this.beam3dCount++ : 0
      const b = this.beams3d[idx]
      b.gx = gx; b.y1 = yStart; b.y2 = yEnd; b.col = hexCol; b.life = 0.28; b.maxLife = 0.28
    }

    spawnSweep3D(gy, hexCol) {
      if (!this.ready) return
      const idx = this.sweep3dCount < this.sweeps3d.length ? this.sweep3dCount++ : 0
      const sw = this.sweeps3d[idx]
      sw.gy = gy; sw.col = hexCol; sw.life = 0.34; sw.maxLife = 0.34
    }

    spawnShatter3D(gx, gy, hexCol, count = 4) {
      if (!this.ready || (api.reducedMotion && api.reducedMotion())) return
      const cap = this.shatterPool.length
      for (let i = 0; i < count; i++) {
        const idx = this.shatterCount < cap ? this.shatterCount++ : Math.floor(Math.random() * cap)
        const s = this.shatterPool[idx]
        s.x = gx - 4.5 + (Math.random() - 0.5) * 0.6
        s.y = 9.5 - gy + (Math.random() - 0.5) * 0.4
        s.z = 0.25 + Math.random() * 0.3
        s.vx = (Math.random() - 0.5) * 8.5
        s.vy = 1.5 + Math.random() * 6.5
        s.vz = 1.8 + Math.random() * 5.2
        s.rx = Math.random() * 6
        s.ry = Math.random() * 6
        s.vrx = (Math.random() - 0.5) * 14
        s.vry = (Math.random() - 0.5) * 14
        s.col = hexCol
        s.life = 0.55 + Math.random() * 0.42
        s.maxLife = 0.95
      }
    }

    triggerRecoil(dist) {
      if (api.reducedMotion && api.reducedMotion()) return
      this.recoilVel = Math.min(5.5, 1.4 + dist * 0.22)
    }

    kickCamera(opts) {
      if (!opts || (api.reducedMotion && api.reducedMotion())) return
      if (opts.yaw) this.camVelYaw += opts.yaw
      if (opts.pitch) this.camVelPitch += opts.pitch
      if (opts.roll) this.camVelRoll += opts.roll
      if (opts.dolly) this.dollyVel += opts.dolly
    }

    triggerHoldSpin() {
      if (api.reducedMotion && api.reducedMotion()) return
      this.holdSpin = 1.0
    }

    triggerNextAdvance() {
      if (api.reducedMotion && api.reducedMotion()) return
      this.nextSlide = 1.0
    }

    measureLayout() {
      const sRect = stageEl.getBoundingClientRect()
      const cRect = cv.getBoundingClientRect()
      if (sRect.width < 10 || sRect.height < 10) {
        this._layout = { valid: false, sw: 0, sh: 0, cvCx: 0, cvCy: 0, cvH: 0, slots: [] }
        return this._layout
      }
      const slotIds = ['tet-hold', 'tet-next', 'tet-next-2', 'tet-next-3']
      const slots = slotIds.map((id) => {
        const el = $(id)
        if (!el) return null
        const r = el.getBoundingClientRect()
        if (r.width < 8 || r.height < 8) return null
        return { cx: (r.left - sRect.left) + r.width * 0.5, cy: (r.top - sRect.top) + r.height * 0.5, w: r.width, h: r.height }
      })
      this._layout = {
        valid: true,
        sw: sRect.width,
        sh: sRect.height,
        cvCx: (cRect.left - sRect.left) + cRect.width * 0.5,
        cvCy: (cRect.top - sRect.top) + cRect.height * 0.5,
        cvH: cRect.height,
        slots,
      }
      this._lastPreviewKey = ''
      return this._layout
    }

    syncPreviewInstances(dt, t, previewState) {
      if (!this.ready || !this.previewIM || !previewState) return
      const layout = this._layout && this._layout.valid ? this._layout : this.measureLayout()
      if (!layout || !layout.valid) {
        this.previewIM.count = 0
        return
      }
      const reduced = Boolean(api.reducedMotion && api.reducedMotion())
      this.holdSpin = Math.max(0, this.holdSpin - dt * 2.8)
      this.nextSlide = Math.max(0, this.nextSlide - dt * 5.2)

      const showDemo = !previewState.running && (!previewState.nextQueue || previewState.nextQueue.length === 0) && !previewState.hasEnded
      if (reduced) {
        const pKey = [
          previewState.holdPiece === null ? 'n' : previewState.holdPiece,
          previewState.holdUsed ? 1 : 0,
          showDemo ? 'd' : (previewState.nextQueue[0] ?? 'n'),
          showDemo ? 'd' : (previewState.nextQueue[1] ?? 'n'),
          showDemo ? 'd' : (previewState.nextQueue[2] ?? 'n'),
          this.inZone ? 1 : 0,
        ].join(':')
        if (pKey === this._lastPreviewKey) return
        this._lastPreviewKey = pKey
      }

      const visH = 2 * this.camBaseZ * Math.tan((this.camera.fov * Math.PI / 180) * 0.5)
      const visW = visH * (layout.sw / layout.sh)

      const slotMeta = [
        { idx: previewState.holdPiece, isHold: true, phase: 0.4, scaleMul: 0.88 },
        { idx: showDemo ? 2 : previewState.nextQueue[0], isHold: false, phase: 1.5, scaleMul: 0.96 },
        { idx: showDemo ? 0 : previewState.nextQueue[1], isHold: false, phase: 2.7, scaleMul: 0.86 },
        { idx: showDemo ? 5 : previewState.nextQueue[2], isHold: false, phase: 3.9, scaleMul: 0.84 },
      ]

      const obj = this._tmpObj
      const col = this._tmpCol
      const vec = this._tmpVec
      const quat = this._tmpQuat
      const eul = this._tmpEuler
      const lockTint = this._colLock
      const zoneTint = this._colZone
      let pCount = 0

      for (let s = 0; s < slotMeta.length; s++) {
        const meta = slotMeta[s]
        if (meta.idx === null || meta.idx === undefined) continue
        const r = layout.slots[s]
        if (!r) continue
        const m = SHAPES[meta.idx]
        const bd = SHAPE_BOUNDS[meta.idx]
        if (!m || !bd) continue

        const slidePx = (!meta.isHold && !reduced) ? this.nextSlide * 11 : 0
        const wCx = ((r.cx / layout.sw) * 2 - 1) * (visW * 0.5)
        const wCy = (1 - ((r.cy + slidePx) / layout.sh) * 2) * (visH * 0.5)

        const fitPx = Math.min((r.w * 0.68) / Math.max(2, bd.pw), (r.h * 0.66) / Math.max(1.5, bd.ph))
        const cellW = (fitPx / layout.sh) * visH * meta.scaleMul
        const bobY = reduced ? 0 : Math.sin(t * 1.9 + meta.phase) * cellW * 0.12
        const spinAdd = (meta.isHold && !reduced) ? Math.pow(this.holdSpin, 2) * Math.PI * 2 : 0
        const rx = reduced ? 0.22 : (0.22 + Math.cos(t * 1.05 + meta.phase) * 0.11)
        const ry = reduced ? -0.28 : (Math.sin(t * 0.92 + meta.phase) * 0.34 + spinAdd)
        const rz = reduced ? 0 : Math.sin(t * 0.68 + meta.phase) * 0.05
        eul.set(rx, ry, rz)
        quat.setFromEuler(eul)

        col.set(TCOL[meta.idx] || '#ffffff')
        if (meta.isHold && previewState.holdUsed) {
          col.lerp(lockTint, 0.58).multiplyScalar(0.85)
        } else if (this.inZone) {
          col.lerp(zoneTint, 0.22).multiplyScalar(1.18)
        } else {
          col.multiplyScalar(1.22)
        }

        for (let y = bd.minY; y <= bd.maxY; y++) {
          for (let x = bd.minX; x <= bd.maxX; x++) {
            if (!m[y][x] || pCount >= 20) continue
            vec.set((x - bd.midX) * cellW, (bd.midY - y) * cellW, 0).applyQuaternion(quat)
            obj.position.set(wCx + vec.x, wCy + vec.y + bobY, vec.z)
            obj.quaternion.copy(quat)
            obj.scale.setScalar(cellW * 0.94)
            obj.updateMatrix()
            this.previewIM.setMatrixAt(pCount, obj.matrix)
            this.previewIM.setColorAt(pCount, col)
            pCount++
          }
        }
      }

      this.previewIM.count = pCount
      this.previewIM.instanceMatrix.needsUpdate = true
      if (this.previewIM.instanceColor) this.previewIM.instanceColor.needsUpdate = true
    }

    syncBoardRigLayout() {
      if (!this.ready || !this.boardRig) return
      const layout = this._layout && this._layout.valid ? this._layout : this.measureLayout()
      if (!layout || !layout.valid || layout.cvH < 10) return
      const visH = 2 * this.camBaseZ * Math.tan((this.camera.fov * Math.PI / 180) * 0.5)
      const visW = visH * (layout.sw / layout.sh)
      const worldCx = ((layout.cvCx / layout.sw) * 2 - 1) * (visW * 0.5)
      const worldCy = (1 - (layout.cvCy / layout.sh) * 2) * (visH * 0.5)
      const cellScale = ((layout.cvH / layout.sh) * visH) / 20
      this._rigBaseX = worldCx
      this._rigBaseY = worldCy
      this._rigScale = cellScale
    }

    syncBoardInstances(dt, t, boardState) {
      if (!this.ready || !this.outerBlockIM) return
      const obj = this._tmpObj
      const col = this._tmpCol
      const prof = WORLD_MAT_PROFILES[this.worldIdx] || WORLD_MAT_PROFILES[0]
      const { grid: g, cur: active, ghostOn, ghostRow, deathVal, deathDur, deathList, pendingList, danger } = boardState
      const reduced = Boolean(api.reducedMotion && api.reducedMotion())
      const beatScale = 0.92 + this.kick * 0.24 + this.smoothBass * 0.12
      const dying = deathVal >= 0 && deathList && deathList.length > 0
      const failElapsed = dying ? Math.max(0, (deathDur || 2.25) - deathVal) : 0
      this.failAmt = dying ? Math.min(1, failElapsed < 0.35 ? failElapsed / 0.35 : Math.max(0, deathVal / 0.9)) : this.failAmt * Math.pow(0.05, dt)

      // 頂部危險警戒線與井框緊急赤紅頻閃
      if (dying) {
        const strobe = 0.55 + 0.45 * Math.sin(t * 28)
        const fade = Math.max(0.18, Math.min(1, deathVal / 1.1))
        this.dangerMat.color.setHex(0xff3355)
        this.dangerMat.opacity = (0.55 + strobe * 0.45) * fade
        this.trimMat.color.setRGB(1.4 * strobe * fade + 0.2, 0.18 * fade, 0.25 * fade)
      } else if (danger && !this.inZone) {
        this.dangerMat.color.setHex(0xef4444)
        this.dangerMat.opacity = 0.5 + 0.45 * Math.sin(t * 14)
        this.trimMat.color.setHex(WORLDS[this.worldIdx].c1).multiplyScalar(1.25)
      } else {
        this.dangerMat.color.setHex(this.inZone ? 0xf8fafc : WORLDS[this.worldIdx].c1)
        this.dangerMat.opacity = this.inZone ? 0.65 : 0.25
        this.trimMat.color.setHex(WORLDS[this.worldIdx].c1).multiplyScalar(1.25)
      }

      // 寫入已鎖定／崩解方塊 + 當前活動方塊（無黑影墊片，無死黑內凹槽；dirty-check 避免靜止幀重算）
      const hotCol = this._colHot
      const emberCol = this._colEmber
      const charCol = this._colChar
      const zoneCol = this._colZone
      const outerKey = dying ? '' : (
        (boardState.boardRev || 0) + ':' +
        (active && boardState.running ? (active.i + ',' + active.x + ',' + active.y + ',' + active.rot) : 'n') + ':' +
        (this.inZone ? 1 : 0) + ':' + this.worldIdx
      )
      if (!outerKey || outerKey !== this._lastOuterKey) {
        this._lastOuterKey = outerKey
        let bIdx = 0
        const pushBlock = (gx, gy, cVal, scaleMul = 1.0, zOff = 0, rx = 0, ry = 0, rz = 0, colorOverride = null) => {
          if (bIdx >= 240) return
          const hex = TCOL[cVal - 1] || '#94a3b8'
          obj.position.set(gx - 4.5, 9.5 - gy, zOff)
          obj.rotation.set(rx, ry, rz)
          obj.scale.setScalar(scaleMul)
          obj.updateMatrix()
          this.outerBlockIM.setMatrixAt(bIdx, obj.matrix)
          if (colorOverride) {
            col.copy(colorOverride)
          } else {
            col.set(hex)
            if (cVal === 9) col.multiplyScalar(1.38)
            else if (this.inZone) col.lerp(zoneCol, 0.22)
          }
          this.outerBlockIM.setColorAt(bIdx, col)
          bIdx++
        }

        if (dying) {
          // 三幕式剛體崩解：逐行短路傳導 -> 3D 翻滾拋出與底座反彈 -> 熔紅冷卻炭化消散
          for (let i = 0; i < deathList.length; i++) {
            const dc = deathList[i]
            const localT = failElapsed - dc.delay
            if (localT < 0) {
              const warn = localT > -0.14 ? (1 + localT / 0.14) : 0
              const jx = reduced ? 0 : Math.sin(t * 70 + i) * 0.045 * (0.4 + warn)
              const jy = reduced ? 0 : Math.cos(t * 63 + i * 1.3) * 0.045 * (0.4 + warn)
              const cOver = warn > 0 ? this._tmpCol.set(TCOL[dc.c - 1] || '#fff').lerp(hotCol, warn * 0.85) : null
              pushBlock(dc.x + jx, dc.y + jy, dc.c, 1.0 + warn * 0.06, warn * 0.12, 0, 0, 0, cOver)
            } else {
              const sc = Math.max(0.01, localT > 1.05 ? 1 - (localT - 1.05) / 0.65 : 1)
              if (sc <= 0.02) continue
              const cOver = this._tmpCol.set(TCOL[dc.c - 1] || '#fff')
              if (localT < 0.22) cOver.lerp(hotCol, 0.9 - localT * 1.5).multiplyScalar(1.35)
              else if (localT < 0.72) cOver.copy(hotCol).lerp(emberCol, (localT - 0.22) / 0.5)
              else cOver.copy(emberCol).lerp(charCol, Math.min(1, (localT - 0.72) / 0.55))
              pushBlock(dc.x, dc.y, dc.c, sc, dc.z, dc.rx, dc.ry, dc.rz, cOver)
            }
          }
        } else if (g) {
          for (let y = 0; y < 20; y++) {
            const row = g[y]
            for (let x = 0; x < 10; x++) {
              const v = row[x]
              if (v > 0) pushBlock(x, y, v, 1.0, 0, 0, 0, 0, null)
            }
          }
        }

        if (active && boardState.running) {
          const m = active.m
          for (let dy = 0; dy < m.length; dy++) {
            const r = m[dy]
            const gy = active.y + dy
            if (gy < 0 || gy >= 20) continue
            for (let dx = 0; dx < r.length; dx++) {
              if (r[dx]) pushBlock(active.x + dx, gy, active.c, 1.02, 0.06, 0, 0, 0, null)
            }
          }
        }
        this.outerBlockIM.count = bIdx
        this.outerBlockIM.instanceMatrix.needsUpdate = true
        if (this.outerBlockIM.instanceColor) this.outerBlockIM.instanceColor.needsUpdate = true
      }

      // 3D 十二稜全息體積落點預示 + 半透明內體積 + 垂直導引光幕
      let gIdx = 0
      let gbIdx = 0
      if (active && boardState.running && ghostOn) {
        const gPulse = 0.95 + 0.045 * Math.sin(t * 6.5) + this.kick * 0.04
        let minCol = 99
        let maxCol = -99
        let maxActRow = -99
        let minGhostRow = 99
        active.m.forEach((row, dy) => row.forEach((v, dx) => {
          if (!v) return
          const cx = active.x + dx
          if (cx < minCol) minCol = cx
          if (cx > maxCol) maxCol = cx
          if (active.y + dy > maxActRow) maxActRow = active.y + dy
          if (ghostRow + dy < minGhostRow) minGhostRow = ghostRow + dy
          if (ghostRow + dy >= 0 && ghostRow + dy < 20 && gIdx < 8) {
            obj.position.set(cx - 4.5, 9.5 - (ghostRow + dy), 0)
            obj.rotation.set(0, 0, 0)
            obj.scale.setScalar(gPulse)
            obj.updateMatrix()
            this.ghostBlockIM.setMatrixAt(gIdx, obj.matrix)
            if (this.ghostFillIM) this.ghostFillIM.setMatrixAt(gIdx, obj.matrix)
            col.set(TCOL[active.c - 1] || '#fff').multiplyScalar(1.18)
            this.ghostBlockIM.setColorAt(gIdx, col)
            if (this.ghostFillIM) this.ghostFillIM.setColorAt(gIdx, col)
            gIdx++
          }
        }))
        if (this.guideBeamIM && ghostRow - active.y >= 2 && minCol <= maxCol) {
          const beamTop = maxActRow + 0.45
          const beamBot = minGhostRow - 0.45
          const beamH = beamBot - beamTop
          if (beamH > 0.3) {
            const beamMidY = (beamTop + beamBot) * 0.5
            for (const edgeX of [minCol - 0.44, maxCol + 0.44]) {
              if (gbIdx >= 4) break
              obj.position.set(edgeX - 4.5, 9.5 - beamMidY, 0.34)
              obj.rotation.set(0, 0, 0)
              obj.scale.set(1, beamH, 1)
              obj.updateMatrix()
              this.guideBeamIM.setMatrixAt(gbIdx, obj.matrix)
              col.set(TCOL[active.c - 1] || '#fff')
              this.guideBeamIM.setColorAt(gbIdx, col)
              gbIdx++
            }
          }
        }
      }
      this.ghostBlockIM.count = gIdx
      this.ghostBlockIM.instanceMatrix.needsUpdate = true
      if (this.ghostBlockIM.instanceColor) this.ghostBlockIM.instanceColor.needsUpdate = true
      if (this.ghostFillIM) {
        this.ghostFillIM.count = gIdx
        this.ghostFillIM.instanceMatrix.needsUpdate = true
        if (this.ghostFillIM.instanceColor) this.ghostFillIM.instanceColor.needsUpdate = true
      }
      if (this.guideBeamIM) {
        this.guideBeamIM.count = gbIdx
        this.guideBeamIM.instanceMatrix.needsUpdate = true
        if (this.guideBeamIM.instanceColor) this.guideBeamIM.instanceColor.needsUpdate = true
      }

      // 3D 左側垃圾行預警電漿柱（僅在活躍或剛歸零時上傳 GPU）
      let pTotal = 0
      let urgent = false
      if (pendingList && pendingList.length) {
        for (const p of pendingList) { pTotal += p.lines; if (p.timer < 0.9) urgent = true }
      }
      const gBars = Math.min(16, pTotal)
      if (gBars > 0 || this._garbageWasActive) {
        for (let i = 0; i < gBars; i++) {
          const pulse = urgent ? (0.85 + 0.55 * Math.sin(t * 24 + i)) : 1.0
          obj.position.set(-5.55, -9.5 + i, 0.05)
          obj.rotation.set(0, 0, 0)
          obj.scale.set(pulse, 1, 1)
          obj.updateMatrix()
          this.garbageIM.setMatrixAt(i, obj.matrix)
          col.setHex(i >= 6 || urgent ? 0xef4444 : 0xf97316).multiplyScalar(1.35)
          this.garbageIM.setColorAt(i, col)
        }
        this.garbageIM.count = gBars
        this.garbageIM.instanceMatrix.needsUpdate = true
        if (this.garbageIM.instanceColor) this.garbageIM.instanceColor.needsUpdate = true
        this._garbageWasActive = gBars > 0
      }

      // 3D Hard Drop 垂直光帶（固定物件池＋O(1) swap-and-pop）
      if (this.beam3dCount > 0 || this._beamWasActive) {
        let i = 0
        while (i < this.beam3dCount) {
          const b = this.beams3d[i]
          b.life -= dt
          if (b.life <= 0) {
            const last = --this.beam3dCount
            if (i < last) {
              const tmp = this.beams3d[i]
              this.beams3d[i] = this.beams3d[last]
              this.beams3d[last] = tmp
            }
            continue
          }
          const h = Math.max(0.2, b.y2 - b.y1)
          const midY = (b.y1 + b.y2) * 0.5
          const frac = b.life / b.maxLife
          obj.position.set(b.gx - 4.5, 9.5 - midY, -0.08)
          obj.rotation.set(0, 0, 0)
          obj.scale.set(frac, h, 1)
          obj.updateMatrix()
          this.beamIM.setMatrixAt(i, obj.matrix)
          col.set(b.col).multiplyScalar(1.25 * frac)
          this.beamIM.setColorAt(i, col)
          i++
        }
        this.beamIM.count = this.beam3dCount
        this.beamIM.instanceMatrix.needsUpdate = true
        if (this.beamIM.instanceColor) this.beamIM.instanceColor.needsUpdate = true
        this._beamWasActive = this.beam3dCount > 0
      }

      // 3D 消行水平雷射光刃（固定物件池＋O(1) swap-and-pop）
      if (this.sweep3dCount > 0 || this._sweepWasActive) {
        let i = 0
        while (i < this.sweep3dCount) {
          const sw = this.sweeps3d[i]
          sw.life -= dt
          if (sw.life <= 0) {
            const last = --this.sweep3dCount
            if (i < last) {
              const tmp = this.sweeps3d[i]
              this.sweeps3d[i] = this.sweeps3d[last]
              this.sweeps3d[last] = tmp
            }
            continue
          }
          const frac = sw.life / sw.maxLife
          obj.position.set(0, 9.5 - sw.gy, 0.35)
          obj.rotation.set(0, 0, 0)
          obj.scale.set(1.0 + (1 - frac) * 0.25, frac * 1.4, frac)
          obj.updateMatrix()
          this.sweepIM.setMatrixAt(i, obj.matrix)
          col.set(sw.col).multiplyScalar(1.5 * frac)
          this.sweepIM.setColorAt(i, col)
          i++
        }
        this.sweepIM.count = this.sweep3dCount
        this.sweepIM.instanceMatrix.needsUpdate = true
        if (this.sweepIM.instanceColor) this.sweepIM.instanceColor.needsUpdate = true
        this._sweepWasActive = this.sweep3dCount > 0
      }

      // 3D 爆裂碎塊（固定物件池＋O(1) swap-and-pop）
      if (this.shatterCount > 0 || this._shatterWasActive) {
        let i = 0
        while (i < this.shatterCount) {
          const s = this.shatterPool[i]
          s.life -= dt
          if (s.life <= 0) {
            const last = --this.shatterCount
            if (i < last) {
              const tmp = this.shatterPool[i]
              this.shatterPool[i] = this.shatterPool[last]
              this.shatterPool[last] = tmp
            }
            continue
          }
          s.x += s.vx * dt
          s.y += s.vy * dt
          s.z += s.vz * dt
          s.vy -= 18 * dt
          s.rx += s.vrx * dt
          s.ry += s.vry * dt
          const frac = Math.max(0.05, s.life / s.maxLife)
          obj.position.set(s.x, s.y, s.z)
          obj.rotation.set(s.rx, s.ry, 0)
          obj.scale.setScalar(frac * 1.15)
          obj.updateMatrix()
          this.shatterIM.setMatrixAt(i, obj.matrix)
          col.set(s.col).multiplyScalar(1.35 * frac)
          this.shatterIM.setColorAt(i, col)
          i++
        }
        this.shatterIM.count = this.shatterCount
        this.shatterIM.instanceMatrix.needsUpdate = true
        if (this.shatterIM.instanceColor) this.shatterIM.instanceColor.needsUpdate = true
        this._shatterWasActive = this.shatterCount > 0
      }

      // 3D 電離等離子體衝擊波前更新（常駐 visible=true 以利預編譯，停用時縮放至 0.0001）
      if (this.shockwaveMeshes) {
        for (let i = 0; i < this.shockwaveMeshes.length; i++) {
          this.shockwaveMeshes[i].scale.setScalar(0.0001)
          this.shockwaveMeshes[i].material.uniforms.uOpacity.value = 0
        }
        for (let i = this.shockwaves3d.length - 1; i >= 0; i--) {
          const sw = this.shockwaves3d[i]
          sw.age += dt
          const lt = sw.age - sw.delay
          if (lt >= sw.dur) { this.shockwaves3d.splice(i, 1); continue }
          if (lt < 0 || i >= this.shockwaveMeshes.length) continue
          const p = lt / sw.dur
          const mesh = this.shockwaveMeshes[i]
          mesh.position.set(sw.gx - 4.5, 9.5 - sw.gy, 0.42)
          mesh.rotation.set(sw.tiltX || 0, sw.tiltY || 0, p * 0.35)
          mesh.scale.setScalar(sw.maxScale)
          mesh.material.uniforms.uProg.value = p
          mesh.material.uniforms.uOpacity.value = 0.92
          mesh.material.uniforms.uCol.value.set(sw.col)
        }
      }

      // 二階阻尼彈簧鏡頭衝量積分（移塊側傾 / 旋轉扭力 / 重落點頭 / 大招推拉變焦）
      const stiff = 68
      const damp = 10.5
      if (reduced) {
        this.camKickYaw = 0; this.camVelYaw = 0
        this.camKickPitch = 0; this.camVelPitch = 0
        this.camKickRoll = 0; this.camVelRoll = 0
        this.dollyZ = 0; this.dollyVel = 0
      } else {
        this.camVelYaw += (-stiff * this.camKickYaw - damp * this.camVelYaw) * dt
        this.camKickYaw += this.camVelYaw * dt
        this.camVelPitch += (-stiff * this.camKickPitch - damp * this.camVelPitch) * dt
        this.camKickPitch += this.camVelPitch * dt
        this.camVelRoll += (-stiff * this.camKickRoll - damp * this.camVelRoll) * dt
        this.camKickRoll += this.camVelRoll * dt
        this.dollyVel += (-55 * this.dollyZ - 9.2 * this.dollyVel) * dt
        this.dollyZ += this.dollyVel * dt
      }

      // 8 字形錨定軌道呼吸（Lissajous）＋滑鼠微視差＋方塊追蹤
      this.smoothPtrX += (this.ptrX - this.smoothPtrX) * Math.min(1, dt * 6)
      this.smoothPtrY += (this.ptrY - this.smoothPtrY) * Math.min(1, dt * 6)
      const orbitYaw = reduced ? 0 : (Math.sin(t * 0.82) * 0.088 + Math.sin(t * 0.35) * 0.036)
      const orbitPitch = reduced ? 0.035 : (0.056 + Math.cos(t * 0.66) * 0.050 + Math.sin(t * 1.32) * 0.016)
      const orbitRoll = reduced ? 0 : Math.sin(t * 0.51 + 0.7) * 0.015
      const ptrYaw = reduced ? 0 : this.smoothPtrX * 0.065
      const ptrPitch = reduced ? 0 : -this.smoothPtrY * 0.045
      const pieceYaw = (active && !reduced) ? ((active.x + 1.5 - 4.5) / 4.5) * 0.085 : 0
      const failTilt = dying ? -0.10 * this.failAmt : 0

      const targetYaw = dying ? Math.sin(t * 3.5) * 0.06 : (orbitYaw + ptrYaw + pieceYaw)
      const targetPitch = orbitPitch + ptrPitch + failTilt
      const targetRoll = orbitRoll
      this.boardYaw += (targetYaw - this.boardYaw) * Math.min(1, dt * 7)
      this.boardPitch += (targetPitch - this.boardPitch) * Math.min(1, dt * 7)
      this.boardRoll += (targetRoll - this.boardRoll) * Math.min(1, dt * 7)

      this.recoilY += this.recoilVel * dt
      this.recoilVel -= this.recoilY * 85 * dt
      this.recoilVel *= Math.pow(0.004, dt)
      if (Math.abs(this.recoilY) < 0.001 && Math.abs(this.recoilVel) < 0.01) { this.recoilY = 0; this.recoilVel = 0 }

      this.syncBoardRigLayout()
      const sx = reduced ? 0 : Math.sin(t * 48) * this.shake * 0.28
      const sy = reduced ? 0 : Math.cos(t * 41) * this.shake * 0.24
      const rigScale = this._rigScale || 0.36
      const zBounce = reduced ? 0 : (this.dollyZ * 0.38 + this.smoothBass * 0.14 + this.kick * 0.10) * rigScale
      this.boardRig.position.set((this._rigBaseX || 0) + sx, (this._rigBaseY || 0) + sy - this.recoilY * 0.12, zBounce)
      this.boardRig.scale.setScalar(rigScale)
      this.boardRig.rotation.set(
        this.boardPitch + this.recoilY * 0.035 + this.camKickPitch,
        this.boardYaw + this.camKickYaw,
        this.boardRoll + this.camKickRoll
      )
    }

    initBloom() {
      const isWebGL2 = this.renderer.capabilities && this.renderer.capabilities.isWebGL2
      const type = isWebGL2 ? THREE.HalfFloatType : THREE.UnsignedByteType
      this.rtScene = new THREE.WebGLRenderTarget(2, 2, { type, depthBuffer: true })
      this.rtBloomA = new THREE.WebGLRenderTarget(2, 2, { type, depthBuffer: false })
      this.rtBloomB = new THREE.WebGLRenderTarget(2, 2, { type, depthBuffer: false })

      this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
      const quadGeo = new THREE.PlaneGeometry(2, 2)

      this.blurMat = new THREE.ShaderMaterial({
        uniforms: {
          tDiffuse: { value: null },
          uDir: { value: new THREE.Vector2(1, 0) },
          uRes: { value: new THREE.Vector2(1, 1) },
          uThreshold: { value: 0.92 },
        },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: [
          'uniform sampler2D tDiffuse; uniform vec2 uDir; uniform vec2 uRes; uniform float uThreshold; varying vec2 vUv;',
          'vec3 bright(vec3 c){',
          '  vec3 s = clamp(c, vec3(0.0), vec3(12.0));',
          '  if (uThreshold <= 0.01) return s;',
          '  float l = max(s.r, max(s.g, s.b));',
          '  float soft = smoothstep(uThreshold * 0.85, uThreshold * 1.25, l);',
          '  return s * soft;',
          '}',
          'void main(){',
          '  vec2 off = uDir / uRes;',
          '  vec3 sum = bright(texture2D(tDiffuse, vUv).rgb) * 0.227027;',
          '  sum += bright(texture2D(tDiffuse, vUv + off * 1.3846).rgb) * 0.316216;',
          '  sum += bright(texture2D(tDiffuse, vUv - off * 1.3846).rgb) * 0.316216;',
          '  sum += bright(texture2D(tDiffuse, vUv + off * 3.2307).rgb) * 0.070270;',
          '  sum += bright(texture2D(tDiffuse, vUv - off * 3.2307).rgb) * 0.070270;',
          '  gl_FragColor = vec4(sum, 1.0);',
          '}',
        ].join('\n'),
        depthWrite: false,
      })
      this.compMat = new THREE.ShaderMaterial({
        uniforms: {
          tBase: { value: null },
          tBloom: { value: null },
          uBloomAmt: { value: 0.78 },
          uZone: { value: 0 },
          uPulse: { value: 0 },
          uFail: { value: 0 },
        },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: [
          'uniform sampler2D tBase; uniform sampler2D tBloom; uniform float uBloomAmt; uniform float uZone; uniform float uPulse; uniform float uFail; varying vec2 vUv;',
          'vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }',
          'void main(){',
          '  vec2 dir = vUv - vec2(0.5);',
          '  float dist = length(dir);',
          '  float ca = (uPulse * 0.0038 + uZone * 0.0022 + uFail * 0.011) * dist;',
          '  float r = texture2D(tBase, vUv + dir * ca).r;',
          '  float g = texture2D(tBase, vUv).g;',
          '  float b = texture2D(tBase, vUv - dir * ca).b;',
          '  vec3 col = clamp(vec3(r, g, b), vec3(0.0), vec3(12.0)) + clamp(texture2D(tBloom, vUv).rgb, vec3(0.0), vec3(6.0)) * uBloomAmt;',
          '  if (uZone > 0.01) {',
          '    float rim = smoothstep(0.28, 0.75, dist);',
          '    col = mix(col, col * vec3(0.82, 1.08, 1.38) + vec3(0.04, 0.14, 0.24), uZone * rim * 0.78);',
          '  }',
          '  if (uFail > 0.01) {',
          '    float fRim = smoothstep(0.18, 0.78, dist);',
          '    col = mix(col, col * vec3(1.22, 0.62, 0.66) + vec3(0.22, 0.02, 0.04), uFail * fRim * 0.75);',
          '  }',
          '  float vig = 1.0 - dot(dir, dir) * 0.52;',
          '  col = aces(col * vig * 1.12);',
          '  gl_FragColor = vec4(col, 1.0);',
          '}',
        ].join('\n'),
        depthWrite: false,
      })
      this.quadScene = new THREE.Scene()
      this.quadMesh = new THREE.Mesh(quadGeo, this.blurMat)
      this.quadScene.add(this.quadMesh)
    }

    precompileAll() {
      if (!this.renderer || !this.scene || !this.camera) return
      const savedVis = [
        this.biolumeGroup.visible,
        this.sunsetGroup.visible,
        this.auroraGroup.visible,
        this.quantumGroup.visible,
      ]
      this.biolumeGroup.visible = true
      this.sunsetGroup.visible = true
      this.auroraGroup.visible = true
      this.quantumGroup.visible = true
      const transient = [
        this.outerBlockIM, this.previewIM, this.ghostBlockIM, this.ghostFillIM,
        this.guideBeamIM, this.beamIM, this.sweepIM, this.shatterIM, this.garbageIM, this.cometIM,
      ].filter(Boolean)
      const idM = new THREE.Matrix4()
      const savedCnt = transient.map((im) => im.count)
      for (const im of transient) {
        im.setMatrixAt(0, idM)
        im.count = Math.max(1, im.count)
        im.instanceMatrix.needsUpdate = true
      }
      try {
        this.renderer.setRenderTarget(this.rtScene)
        this.renderer.compile(this.scene, this.camera)
        if (this.quadScene && this.quadCam) {
          this.quadMesh.material = this.blurMat
          this.renderer.compile(this.quadScene, this.quadCam)
          this.quadMesh.material = this.compMat
          this.renderer.compile(this.quadScene, this.quadCam)
        }
      } catch {}
      this.renderer.setRenderTarget(null)
      for (let i = 0; i < transient.length; i++) transient[i].count = savedCnt[i]
      this.biolumeGroup.visible = savedVis[0]
      this.sunsetGroup.visible = savedVis[1]
      this.auroraGroup.visible = savedVis[2]
      this.quantumGroup.visible = savedVis[3]
    }

    updateRenderTargets() {
      if (!this.ready || !this.rtScene) return
      const dpr = this.renderer.getPixelRatio()
      const s = this.renderScale || 1.0
      const rw = Math.max(2, Math.floor(this._vpW * dpr * s))
      const rh = Math.max(2, Math.floor(this._vpH * dpr * s))
      const bw = Math.max(2, Math.floor(rw * 0.38))
      const bh = Math.max(2, Math.floor(rh * 0.38))
      this.rtScene.setSize(rw, rh)
      this.rtBloomA.setSize(bw, bh)
      this.rtBloomB.setSize(bw, bh)
      this.blurMat.uniforms.uRes.value.set(bw, bh)
    }

    adjustQualityScale(fps) {
      if (!this.ready || !this.highQuality) return
      if (fps < 46 && this.renderScale > 0.76) {
        this.renderScale = Math.max(0.75, Math.round((this.renderScale - 0.12) * 100) / 100)
        this.updateRenderTargets()
      } else if (fps >= 57 && this.renderScale < 1.0) {
        this.renderScale = Math.min(1.0, Math.round((this.renderScale + 0.08) * 100) / 100)
        this.updateRenderTargets()
      }
    }

    resize(w, h) {
      if (!this.ready) return
      const width = Math.max(2, Math.floor(w))
      const height = Math.max(2, Math.floor(h))
      this._vpW = width
      this._vpH = height
      this.renderer.setSize(width, height, false)
      this.camera.aspect = width / height
      this.camera.updateProjectionMatrix()
      this.updateRenderTargets()
      this.measureLayout()
      this.syncBoardRigLayout()
    }

    setWorld(idx) {
      this.worldIdx = ((idx % WORLDS.length) + WORLDS.length) % WORLDS.length
      if (!this.ready) return
      const w = WORLDS[this.worldIdx]
      const prof = WORLD_MAT_PROFILES[this.worldIdx] || WORLD_MAT_PROFILES[0]
      this.scene.fog.color.setHex(w.bg)
      this.skyMat.uniforms.uCol1.value.setHex(w.c1)
      this.skyMat.uniforms.uCol2.value.setHex(w.c2)
      this.skyMat.uniforms.uBg.value.setHex(w.bg)
      this.pMat.uniforms.uCol1.value.setHex(w.c1)
      this.pMat.uniforms.uCol2.value.setHex(w.c2)
      this.skyMat.uniforms.uWorld.value = this.worldIdx
      if (this.terrainMat) {
        this.terrainMat.uniforms.uWorld.value = this.worldIdx
        this.terrainMat.uniforms.uCol1.value.setHex(w.c1)
        this.terrainMat.uniforms.uCol2.value.setHex(w.c2)
      }
      this.rimLight.color.setHex(w.c1).lerp(new THREE.Color(0xfff7ed), 0.55)
      if (this.wellBackMat) this.wellBackMat.color.setHex(prof.wellTint || 0x0c2d48)
      this.wellGridMat.color.setHex(w.c1)
      this.trimMat.color.setHex(w.c1).multiplyScalar(1.25)
      const panelEl = $('p-tetris')
      if (panelEl && panelEl.style) {
        panelEl.style.setProperty('--tet-accent', w.accent)
        panelEl.style.setProperty('--tet-accent-rgb', w.rgb || '34,211,238')
      }

      // 切換 3D 方塊物理材質（不設 needsUpdate，避免切換世界或開局重編譯最重的 PBR Shader）
      if (this.outerBlockMat && this.normalTex) {
        this.outerBlockMat.normalMap = this.normalTex[prof.tex]
        this.outerBlockMat.normalScale.set(prof.normalScale, prof.normalScale)
        this.outerBlockMat.roughness = prof.roughness
        this.outerBlockMat.metalness = prof.metalness
        this.outerBlockMat.clearcoat = prof.clearcoat
        this.outerBlockMat.clearcoatRoughness = prof.clearcoatRoughness
        this.outerBlockMat.envMapIntensity = prof.envMapIntensity
      }
      this._lastOuterKey = ''
      this._lastPreviewKey = ''

      this.biolumeGroup.visible = this.worldIdx === 0
      this.sunsetGroup.visible = this.worldIdx === 1
      this.auroraGroup.visible = this.worldIdx === 2
      this.quantumGroup.visible = this.worldIdx === 3
    }

    triggerPulse(strength = 0.6, shake = 0.15) {
      this.pulse = Math.min(1.8, this.pulse + strength)
      this.shake = Math.min(0.45, this.shake + shake)
    }

    triggerWorldShock(amp = 1.0) {
      this.worldShockR = 2.5
      this.worldShockAmp = Math.min(2.0, Math.max(this.worldShockAmp * 0.5, amp))
      if (this.worldIdx === 2 && this.comets) {
        const spawnN = amp >= 1.1 ? 4 : 2
        let spawned = 0
        for (let i = 0; i < this.comets.length && spawned < spawnN; i++) {
          const cm = this.comets[i]
          if (cm.life <= 0) {
            const fromLeft = Math.random() < 0.5
            cm.x = fromLeft ? -26 : 26
            cm.y = 3.5 + Math.random() * 6.5
            cm.z = -9 - Math.random() * 10
            cm.vx = (fromLeft ? 1 : -1) * (20 + Math.random() * 12)
            cm.vy = -(4.5 + Math.random() * 4.0)
            cm.maxLife = 0.9 + Math.random() * 0.5
            cm.life = cm.maxLife
            spawned++
          }
        }
      }
    }

    render(t, dt, energy, inZone, waveSpeed = 1.0, boardState = null, previewState = null) {
      if (!this.ready) return
      this.inZone = inZone
      const speedScale = inZone ? 0.14 : waveSpeed
      const rawBass = energy.bass || 0
      const rawMid = energy.mid || 0
      const k = Math.min(1, dt * 8.5)
      this.smoothBass += (rawBass - this.smoothBass) * k
      this.smoothMid += (rawMid - this.smoothMid) * k
      const bass = this.smoothBass
      const mid = this.smoothMid
      const beat = energy.beat || 0
      const flux = Math.min(1, (energy.flux || 0) * 1.1)
      if (beat > 0.95) this.kick = 1
      else this.kick *= Math.pow(0.012, dt)
      const kick = this.kick * 0.66
      const swellTarget = Math.min(1, this.kick * 0.66 + flux * 0.4)
      this.swell = (this.swell || 0) + (swellTarget - (this.swell || 0)) * Math.min(1, dt * (swellTarget > (this.swell || 0) ? 2.2 : 0.7))
      const swell = this.swell
      this.pulse *= Math.pow(0.08, dt)
      this.shake *= Math.pow(0.015, dt)

      const tWrap = t % 6283.185
      this.worldShockR += dt * 26 * (inZone ? 0.45 : 1.0)
      this.worldShockAmp *= Math.pow(0.06, dt)
      this.skyMat.uniforms.uTime.value = tWrap
      this.skyMat.uniforms.uBass.value = bass * 0.7 + kick * 0.4
      this.skyMat.uniforms.uWorld.value = this.worldIdx
      this.skyMat.uniforms.uShock.value = this.worldShockAmp
      this.skyMat.uniforms.uZone.value = inZone ? 1 : 0
      this.rimLight.intensity = 1.05 + bass * 0.55 + kick * 0.45
      this.wellGridMat.opacity = 0.11 + bass * 0.09 + kick * 0.08
      if (this.outerBlockMat) {
        const prof = WORLD_MAT_PROFILES[this.worldIdx] || WORLD_MAT_PROFILES[0]
        this.outerBlockMat.envMapIntensity = inZone ? 2.15 : prof.envMapIntensity + kick * 0.25
      }

      // 散景粒子流動（100% GPU Vertex Shader 位移，零 CPU→GPU bufferSubData 上傳）
      this.pFlowY = (this.pFlowY + dt * (0.55 + bass * 1.2 + flux * 1.6) * speedScale) % 30.0
      this.pFlowZ = (this.pFlowZ + dt * (this.worldIdx === 2 ? 4.2 : 0.85) * speedScale) % 40.0
      this.particles.rotation.y += dt * 0.04 * speedScale
      this.pMat.uniforms.uTime.value = tWrap
      this.pMat.uniforms.uFlowY.value = this.pFlowY
      this.pMat.uniforms.uFlowZ.value = this.pFlowZ
      this.pMat.uniforms.uBass.value = bass * 0.6 + flux * 0.5 + kick * 0.3
      this.pMat.uniforms.uPulse.value = this.pulse

      // 更新四態專屬程序化地景 Uniforms
      if (this.terrainMat) {
        this.terrainMat.uniforms.uTime.value = tWrap
        this.terrainMat.uniforms.uBass.value = bass
        this.terrainMat.uniforms.uPulse.value = this.pulse
        this.terrainMat.uniforms.uWorld.value = this.worldIdx
        this.terrainMat.uniforms.uShockR.value = this.worldShockR
        this.terrainMat.uniforms.uShockAmp.value = this.worldShockAmp
      }

      // 專屬全景世界動畫
      const obj = this._tmpObj
      const wCol = this._tmpCol
      if (this.worldIdx === 0) {
        for (const j of this.jellies) {
          const bob = Math.sin(t * 0.72 * speedScale + j.phase)
          j.twitch = Math.max((j.twitch || 0) * Math.pow(0.03, dt), this.kick)
          const tw = j.twitch
          j.group.position.y = j.baseY + bob * 0.4 + swell * 0.22 + tw * 0.14
          j.group.rotation.y += dt * 0.10 * speedScale
          const contract = bob * 0.6 + swell * 0.45 + tw * 1.5
          j.bellMat.uniforms.uGlow.value = swell * 0.45 + tw * 1.3 + this.worldShockAmp * 0.65
          j.bellMat.uniforms.uTime.value = tWrap * speedScale
          j.bellMat.uniforms.uContract.value = contract
          for (const tm of j.tentMats) {
            tm.uniforms.uTime.value = tWrap * speedScale
            tm.uniforms.uContract.value = contract
          }
        }
        for (let i = 0; i < this.bubbles.length; i++) {
          const b = this.bubbles[i]
          b.y += b.spd * dt * speedScale
          if (b.y > 8.6) b.y = -7.8
          obj.position.set(b.x + Math.sin(t * 1.2 + b.ph) * 0.28, b.y, b.z)
          obj.rotation.set(0, 0, 0)
          obj.scale.setScalar(b.s)
          obj.updateMatrix()
          this.bubbleIM.setMatrixAt(i, obj.matrix)
        }
        this.bubbleIM.instanceMatrix.needsUpdate = true
        if (this.mantaMeshes) {
          for (const mt of this.mantaMeshes) {
            mt.mesh.position.x += mt.dir * dt * 1.35 * speedScale
            if (mt.mesh.position.x > 26) mt.mesh.position.x = -26
            else if (mt.mesh.position.x < -26) mt.mesh.position.x = 26
            mt.mesh.position.y = mt.baseY + Math.sin(t * 0.6 + mt.phase) * 0.85
            mt.mesh.rotation.y = mt.dir > 0 ? Math.PI * 0.5 : -Math.PI * 0.5
            mt.mat.uniforms.uTime.value = tWrap
            mt.mat.uniforms.uGlow.value = 0.4 + bass * 0.4 + this.worldShockAmp * 0.5
          }
        }
        if (this.godRayMat && this.godRayMat.uniforms) {
          this.godRayMat.uniforms.uOpacity.value = 0.08 + bass * 0.045 + this.pulse * 0.04 + this.worldShockAmp * 0.04
        }
      } else if (this.worldIdx === 1) {
        this.sunMat.uniforms.uTime.value = tWrap
        this.sunMat.uniforms.uBass.value = bass + this.worldShockAmp * 0.35
        if (this.sunsetMtnMat) {
          this.sunsetMtnMat.uniforms.uTime.value = tWrap
          this.sunsetMtnMat.uniforms.uBass.value = bass
          this.sunsetMtnMat.uniforms.uShock.value = this.worldShockAmp
        }
      } else if (this.worldIdx === 2) {
        this.auroraT = (this.auroraT + dt * (1 + kick * 1.0 + flux * 0.6) * speedScale) % 6283.185
        for (const am of this.auroraMats) {
          am.uniforms.uTime.value = this.auroraT
          am.uniforms.uMid.value = mid * 0.6 + bass * 0.6 + kick * 1.0 + this.pulse * 0.45 + this.worldShockAmp * 0.55
        }
        if (this.cometIM && this.comets) {
          let cCnt = 0
          for (let i = 0; i < this.comets.length; i++) {
            const cm = this.comets[i]
            if (cm.life <= 0) {
              if (Math.random() < dt * 0.25) {
                const fromLeft = Math.random() < 0.5
                cm.x = fromLeft ? -26 : 26
                cm.y = 4.0 + Math.random() * 6.0
                cm.z = -10 - Math.random() * 9
                cm.vx = (fromLeft ? 1 : -1) * (18 + Math.random() * 10)
                cm.vy = -(3.8 + Math.random() * 3.5)
                cm.maxLife = 1.05
                cm.life = cm.maxLife
              }
              continue
            }
            cm.life -= dt
            cm.x += cm.vx * dt
            cm.y += cm.vy * dt
            const frac = Math.max(0.05, cm.life / cm.maxLife)
            obj.position.set(cm.x, cm.y, cm.z)
            obj.rotation.set(0, 0, Math.atan2(cm.vy, cm.vx))
            obj.scale.set(frac * 1.4, frac, 1)
            obj.updateMatrix()
            this.cometIM.setMatrixAt(cCnt, obj.matrix)
            cCnt++
          }
          this.cometIM.count = cCnt
          this.cometIM.instanceMatrix.needsUpdate = true
        }
      } else if (this.worldIdx === 3) {
        for (let i = 0; i < this.rings.length; i++) {
          const ring = this.rings[i]
          const s = 1 + bass * 0.08 + flux * 0.14 + kick * (0.14 - i * 0.02) + this.pulse * 0.08 + Math.sin(t * 1.6 + i) * 0.02
          ring.scale.set(s, s, 1)
          ring.rotation.x = Math.sin(t * 0.32 + i) * 0.38
          ring.userData.spin = (ring.userData.spin || 0) + dt * (0.12 + i * 0.05 + kick * 0.45) * speedScale
          ring.rotation.z = ring.userData.spin * (i % 2 === 0 ? 1 : -1)
        }
        this.coreCage.rotation.x += dt * 0.25 * speedScale
        this.coreCage.rotation.y += dt * 0.38 * speedScale
        this.coreShell.rotation.y -= dt * 0.45 * speedScale
        this.coreShell.rotation.z += dt * 0.22 * speedScale
        const cs = 1 + bass * 0.14 + flux * 0.16 + kick * 0.22 + this.pulse * 0.14
        this.coreMesh.scale.setScalar(cs)
        this.coreMat.opacity = Math.min(0.9, 0.56 + kick * 0.25 + this.pulse * 0.14)
        if (this.corePlasmaMat) {
          this.corePlasmaMat.uniforms.uTime.value = tWrap
          this.corePlasmaMat.uniforms.uBass.value = bass + this.worldShockAmp * 0.35
        }
        if (this.coreShellMat) {
          this.coreShellMat.uniforms.uTime.value = tWrap
          this.coreShellMat.uniforms.uBass.value = bass + this.worldShockAmp * 0.35
        }
        if (this.quantumShardsIM && this.qShardMeta) {
          for (let i = 0; i < this.qShardMeta.length; i++) {
            const qs = this.qShardMeta[i]
            obj.position.set(qs.x, qs.y + Math.sin(t * 1.15 + qs.ph) * 0.5, qs.z)
            obj.rotation.set(t * 0.45 + qs.ph, t * 0.72 + qs.ph, 0)
            obj.scale.setScalar(qs.sc * (1 + kick * 0.18 + this.worldShockAmp * 0.18))
            obj.updateMatrix()
            this.quantumShardsIM.setMatrixAt(i, obj.matrix)
          }
          this.quantumShardsIM.instanceMatrix.needsUpdate = true
        }
      }

      // 環境群組反向視差耦合（強化前景寶石 -> 厚方塊 -> 井底 -> 宇宙背景四層運動視差）
      this.envGroup.position.x = -Math.sin(t * 0.42) * 0.48 - this.boardYaw * 3.4
      this.envGroup.position.y = -Math.cos(t * 0.33) * 0.26 + (this.boardPitch - 0.056) * 2.6
      this.envGroup.position.z = bass * 0.35 + kick * 0.22 + this.pulse * 0.35

      // 同步 3D 實體方塊棋盤與左右翼艙 3D 晶透預覽方塊
      if (boardState) this.syncBoardInstances(dt, t, boardState)
      if (previewState) this.syncPreviewInstances(dt, t, previewState)

      if (this.highQuality) {
        this.renderer.setRenderTarget(this.rtScene)
        this.renderer.render(this.scene, this.camera)

        this.quadMesh.material = this.blurMat
        this.blurMat.uniforms.tDiffuse.value = this.rtScene.texture
        this.blurMat.uniforms.uThreshold.value = 0.92
        this.blurMat.uniforms.uDir.value.set(0.95, 0)
        this.renderer.setRenderTarget(this.rtBloomA)
        this.renderer.render(this.quadScene, this.quadCam)

        this.blurMat.uniforms.tDiffuse.value = this.rtBloomA.texture
        this.blurMat.uniforms.uThreshold.value = 0.0
        this.blurMat.uniforms.uDir.value.set(0, 0.95)
        this.renderer.setRenderTarget(this.rtBloomB)
        this.renderer.render(this.quadScene, this.quadCam)

        this.quadMesh.material = this.compMat
        this.compMat.uniforms.tBase.value = this.rtScene.texture
        this.compMat.uniforms.tBloom.value = this.rtBloomB.texture
        this.compMat.uniforms.uBloomAmt.value = 0.72 + bass * 0.32 + this.pulse * 0.35 + this.failAmt * 0.25
        this.compMat.uniforms.uZone.value = inZone ? 1 : 0
        this.compMat.uniforms.uPulse.value = this.pulse
        this.compMat.uniforms.uFail.value = this.failAmt
        this.renderer.setRenderTarget(null)
        this.renderer.render(this.quadScene, this.quadCam)
      } else {
        this.renderer.setRenderTarget(null)
        this.renderer.render(this.scene, this.camera)
      }
    }
  }

  // ── 遊戲主體與粒子特效狀態 ──
  const audio = new StemAudioEngine()
  const bg3d = new Tetris3DStage(bgCv)
  let journeyMode = false
  audio.fetchServerTrackList().then(async (tracks) => {
    const sel = $('tet-track-sel')
    if (sel && tracks.length) {
      const journeyOpt = tracks.length > 1 ? '<option value="__journey__">🌊 Journey 串燒（隨舞台換歌）</option>' : ''
      sel.innerHTML = journeyOpt +
        tracks.map((t) => '<option value="' + t.name + '">🎵 ' + t.name + ' (4軌)</option>').join('') +
        '<option value="">🎹 內建聯覺合成器</option>'
      journeyMode = tracks.length > 1
      sel.value = journeyMode ? '__journey__' : tracks[0].name
      sel.onchange = async () => {
        const val = sel.value
        if (val === '__journey__') {
          journeyMode = true
          const t = tracks[waveStage % tracks.length]
          if ($('tet-audio-st')) $('tet-audio-st').textContent = '⏳ 載入 ' + t.name + ' 4軌中…'
          await audio.loadServerTrack(t.name, { crossfade: audio.playing })
          updateAudioLabel()
          if (tracks.length > 1) audio.preloadServerTrack(tracks[(waveStage + 1) % tracks.length].name)
        } else {
          journeyMode = false
          if ($('tet-audio-st')) $('tet-audio-st').textContent = val ? ('⏳ 載入 ' + val + ' 4軌中…') : '🎹 內建聯覺合成器'
          await audio.loadServerTrack(val, { crossfade: audio.playing && !!val })
          updateAudioLabel()
        }
      }
      if ($('tet-audio-st')) $('tet-audio-st').textContent = '⏳ 載入 ' + tracks[0].name + ' 4軌中…'
      const ok = await audio.loadServerTrack(tracks[0].name)
      if (ok) {
        updateAudioLabel()
        if (journeyMode && tracks.length > 1) audio.preloadServerTrack(tracks[1].name)
      }
    }
  })

  const ctx = cv.getContext('2d')
  const CELL = 27
  const COLS = 10
  const ROWS = 20
  const DPR = Math.min(window.devicePixelRatio || 1, 2)
  cv.width = COLS * CELL * DPR
  cv.height = ROWS * CELL * DPR
  cv.style.width = COLS * CELL + 'px'
  cv.style.height = ROWS * CELL + 'px'

  let grid = null
  let cur = null
  let bag = []
  let nextQueue = []
  let holdPiece = null
  let holdUsed = false
  let running = false
  let paused = false
  let score = 0
  let lines = 0
  let level = 1
  let waveStage = 0
  let wavePhase = 0
  let waveLabel = '緩流'
  let targetGrav = 0.78
  let currentGrav = 0.78
  let currentLockDelay = 0.54
  let bgWaveSpeed = 0.85

  const TETRIS_PREFS_KEY = 'tetris.prefs.v1'
  let tetPrefs = { das: 135, arr: 35, sdf: 45, ghost: true, muted: false, vol: 0.8, highQuality: true, worldIdx: 0 }
  try {
    const raw = localStorage.getItem(TETRIS_PREFS_KEY)
    if (raw) {
      const p = JSON.parse(raw)
      if (typeof p.das === 'number') tetPrefs.das = Math.max(70, Math.min(220, Math.round(p.das)))
      if (typeof p.arr === 'number') tetPrefs.arr = Math.max(0, Math.min(80, Math.round(p.arr)))
      if (typeof p.sdf === 'number') tetPrefs.sdf = Math.max(15, Math.min(80, Math.round(p.sdf)))
      if (typeof p.ghost === 'boolean') tetPrefs.ghost = p.ghost
      if (typeof p.muted === 'boolean') tetPrefs.muted = p.muted
      if (typeof p.vol === 'number') tetPrefs.vol = Math.max(0, Math.min(1, p.vol))
      if (typeof p.highQuality === 'boolean') tetPrefs.highQuality = p.highQuality
      if (typeof p.worldIdx === 'number') tetPrefs.worldIdx = Math.max(0, Math.min(WORLDS.length - 1, Math.floor(p.worldIdx)))
    }
  } catch {}
  function saveTetPrefs() {
    try { localStorage.setItem(TETRIS_PREFS_KEY, JSON.stringify(tetPrefs)) } catch {}
  }
  const pendingGarbage = []

  function computeWave(totalLines) {
    const stage = Math.floor(totalLines / 15)
    const stageLine = totalLines % 15
    const phase = stageLine < 5 ? 0 : stageLine < 10 ? 1 : 2
    const baseLv = Math.min(10, 1 + stage * 2)
    const speedLv = Math.min(15, baseLv + [0, 3, 6][phase])
    const gravInterval = Math.max(0.032, 0.78 * Math.pow(0.79, speedLv - 1))
    const lockDelay = Math.max(0.32, 0.54 - (speedLv - 1) * 0.015)
    const bgSpeed = [0.85, 1.25, 1.75][phase] + Math.min(0.45, stage * 0.1)
    const label = ['緩流', '加速', '高潮'][phase]
    return { stage, phase, speedLv, label, gravInterval, lockDelay, bgSpeed }
  }

  function syncWaveProgression(announce = true) {
    const w = computeWave(lines)
    const stageChanged = w.stage > waveStage
    const phaseChanged = w.phase !== wavePhase
    waveStage = w.stage
    wavePhase = w.phase
    waveLabel = w.label
    level = w.speedLv
    targetGrav = w.gravInterval
    currentLockDelay = w.lockDelay
    bgWaveSpeed = w.bgSpeed
    if (!announce) {
      currentGrav = w.gravInterval
      return
    }
    if (stageChanged) {
      worldIdx = w.stage % WORLDS.length
      bg3d.setWorld(worldIdx)
      audio.playSfx('speed_down')
      bg3d.triggerPulse(1.3, 0.18)
      showCallout('🌌 STAGE: ' + WORLDS[worldIdx].name + ' · 緩流')
      if (journeyMode && audio.serverTracks.length > 1) {
        const nextTrack = audio.serverTracks[w.stage % audio.serverTracks.length]
        audio.loadServerTrack(nextTrack.name, { crossfade: true }).then(() => updateAudioLabel())
      }
    } else if (phaseChanged) {
      if (w.phase === 1) {
        audio.playSfx('speed_up')
        bg3d.triggerPulse(0.85, 0.14)
        showCallout('⚡ SPEED UP · SPD ' + w.speedLv)
      } else if (w.phase === 2) {
        audio.playSfx('speed_up')
        bg3d.triggerPulse(1.25, 0.22)
        showCallout('🔥 CLIMAX · SPD ' + w.speedLv)
        if (journeyMode && audio.serverTracks.length > 1) {
          audio.preloadServerTrack(audio.serverTracks[(w.stage + 1) % audio.serverTracks.length].name)
        }
      }
    }
  }
  let combo = -1
  let b2b = -1
  let stats = { maxCombo: 0, tetrises: 0, tSpins: 0, maxB2b: 0, perfectClears: 0, maxSpd: 1 }
  let lastClearLabel = ''
  let lastCalloutSub = ''
  let resultOpen = false
  let pendingResultPayload = null
  let displayScore = 0
  let gameStartTs = 0
  let hasEnded = false
  const TETRIS_PB_KEY = 'tetris.pb.v1'
  let tetPb = { bestScore: 0, bestLines: 0, bestCombo: 0, bestGrade: 'C' }
  try {
    const rawPb = localStorage.getItem(TETRIS_PB_KEY)
    if (rawPb) {
      const p = JSON.parse(rawPb)
      if (typeof p.bestScore === 'number') tetPb.bestScore = Math.max(0, Math.floor(p.bestScore))
      if (typeof p.bestLines === 'number') tetPb.bestLines = Math.max(0, Math.floor(p.bestLines))
      if (typeof p.bestCombo === 'number') tetPb.bestCombo = Math.max(0, Math.floor(p.bestCombo))
      if (typeof p.bestGrade === 'string') tetPb.bestGrade = p.bestGrade
    }
  } catch {}
  function saveTetPb() {
    try { localStorage.setItem(TETRIS_PB_KEY, JSON.stringify(tetPb)) } catch {}
  }
  function computeTetGrade(sc) {
    if (sc >= 35000) return { g: 'SSS', next: 35000, prev: 35000 }
    if (sc >= 20000) return { g: 'SS', next: 35000, prev: 20000 }
    if (sc >= 10000) return { g: 'S', next: 20000, prev: 10000 }
    if (sc >= 4500) return { g: 'A', next: 10000, prev: 4500 }
    if (sc >= 1500) return { g: 'B', next: 4500, prev: 1500 }
    return { g: 'C', next: 1500, prev: 0 }
  }
  let dropAcc = 0
  let lockAcc = 0
  let lockResets = 0
  let lastTs = 0
  let worldIdx = 0

  const KICKS_180 = [[0, 0], [0, 1], [1, 1], [-1, 1], [1, 0], [-1, 0], [0, -1]]

  // ZONE 系統
  let zoneMeter = 0 // 0..100
  let inZone = false
  let zoneTimer = 0
  const ZONE_DURATION = 8.5
  let zoneLines = 0

  // 目標模式（TE 式目標關卡：消行／TETRIS 目標＋時間限制，失敗重來該目標）
  let goalMode = false
  const GOALS = [
    { type: 'lines', target: 10, time: 45 },
    { type: 'tetris', target: 1, time: 50 },
    { type: 'lines', target: 16, time: 50 },
    { type: 'tetris', target: 2, time: 60 },
    { type: 'lines', target: 24, time: 55 },
  ]
  let goalStage = 0 // 1..GOALS.length；0 = 未開啟或已全部達成
  let goalDeadline = 0
  let goalProgress = 0
  let goalWon = false

  // 每日挑戰：固定 seed（同一天所有人的 7-bag 順序相同）
  let dailyMode = false
  let bagRand = Math.random

  // 視覺粒子與光束（預分配物件池＋離屏發光精靈＋Callout 離屏快取，零逐幀 shadowBlur）
  const SPARK_CAP = 140
  const sparkPool = Array.from({ length: SPARK_CAP }, () => ({ x: 0, y: 0, vx: 0, vy: 0, size: 4, col: '#ffffff', life: 0, maxLife: 0.75 }))
  let sparkCount = 0
  const sparkSpriteCache = new Map()
  function getSparkSprite(hex) {
    let spr = sparkSpriteCache.get(hex)
    if (spr) return spr
    spr = document.createElement('canvas')
    spr.width = 32
    spr.height = 32
    const sctx = spr.getContext('2d')
    const grad = sctx.createRadialGradient(16, 16, 1, 16, 16, 15)
    grad.addColorStop(0, '#ffffff')
    grad.addColorStop(0.28, hex)
    grad.addColorStop(1, 'rgba(0,0,0,0)')
    sctx.fillStyle = grad
    sctx.fillRect(0, 0, 32, 32)
    sparkSpriteCache.set(hex, spr)
    return spr
  }
  const calloutCacheCv = document.createElement('canvas')
  calloutCacheCv.width = 540
  calloutCacheCv.height = 130
  const calloutCacheCtx = calloutCacheCv.getContext('2d')
  const miniChars = new Array(200)
  const dom = {
    panel: $('p-tetris'),
    wingL: document.querySelector('#p-tetris .tet-wing-l'),
    wingR: document.querySelector('#p-tetris .tet-wing-r'),
    sc: $('tet-sc'),
    scDelta: $('tet-sc-delta'),
    ln: $('tet-ln'),
    lv: $('tet-lv'),
    mulTag: $('tet-mul-tag'),
    lpmTag: $('tet-lpm-tag'),
    stageTag: $('tet-stage-tag'),
    wSegs: [$('tet-wseg-0'), $('tet-wseg-1'), $('tet-wseg-2')],
    stBars: [$('tet-st-0'), $('tet-st-1'), $('tet-st-2'), $('tet-st-3')],
    zoneFill: $('tet-zone-fill'),
    zoneBtn: $('tet-zone-btn'),
    zoneProg: $('tet-zone-prog'),
    zoneCore: $('tet-zone-core'),
    holdSt: $('tet-hold-st'),
    rank: $('tet-rank'),
    chainPill: $('tet-chain-pill'),
    b2bPill: $('tet-b2b-pill'),
    spinPill: $('tet-spin-pill'),
    gradePill: $('tet-grade-pill'),
    techTs: $('tet-tech-ts'),
    techTsBox: $('tet-tech-ts-box'),
    techTet: $('tet-tech-tet'),
    techTetBox: $('tet-tech-tet-box'),
    techCmb: $('tet-tech-cmb'),
    techCmbBox: $('tet-tech-cmb-box'),
    worldLbl: $('tet-world-lbl'),
    goalmode: $('tet-goalmode'),
    daily: $('tet-daily'),
  }
  let _lastWingKey = ''
  let _lastPbHtmlKey = ''
  let _cvWasDirty = true
  let _lastScoreSyncTs = 0
  let boardRev = 0
  const beams = []
  let hitPause = 0
  let boardShake = 0
  let clearFlash = 0
  let deathT = -1 // game over「崩解」演出剩餘秒數（-1 = 未在演出）
  let deathDuration = 2.25
  let deathCells = []
  let failBanner = null
  let lastHudScore = -1
  let lastHudLines = -1
  let fpsWin = 0
  let fpsCnt = 0
  let lowFpsHits = 0
  let calloutText = ''
  let calloutAlpha = 0

  function refillBag() {
    const arr = [0, 1, 2, 3, 4, 5, 6]
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(bagRand() * (i + 1))
      ;[arr[i], arr[j]] = [arr[j], arr[i]]
    }
    bag.push(...arr)
  }

  function takePieceIdx() {
    if (bag.length < 7) refillBag()
    return bag.shift()
  }

  function makePiece(i) {
    const m = SHAPES[i].map((r) => [...r])
    return { i, m, c: i + 1, x: i === 1 ? 4 : 3, y: i === 0 ? -1 : 0, rot: 0, lastRot: false, lastKick: 0 }
  }

  function collide(m, ox, oy) {
    for (let y = 0; y < m.length; y++) {
      for (let x = 0; x < m[y].length; x++) {
        if (!m[y][x]) continue
        const nx = ox + x
        const ny = oy + y
        if (nx < 0 || nx >= COLS || ny >= ROWS) return true
        if (ny >= 0 && grid[ny][nx]) return true
      }
    }
    return false
  }

  function ghostY() {
    if (!cur) return 0
    let y = cur.y
    while (!collide(cur.m, cur.x, y + 1)) y++
    return y
  }

  function spawnSparks(gx, gy, color, count = 12) {
    if (api.reducedMotion && api.reducedMotion()) return
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2
      const spd = 60 + Math.random() * 200
      const idx = sparkCount < SPARK_CAP ? sparkCount++ : Math.floor(Math.random() * SPARK_CAP)
      const s = sparkPool[idx]
      s.x = gx * CELL + CELL * 0.5
      s.y = gy * CELL + CELL * 0.5
      s.vx = Math.cos(ang) * spd
      s.vy = Math.sin(ang) * spd - 40
      s.size = 3 + Math.random() * 4
      s.col = color
      s.life = 0.45 + Math.random() * 0.35
      s.maxLife = 0.75
    }
  }

  function showCallout(text, sub = '') {
    calloutText = text
    lastCalloutSub = sub
    calloutAlpha = 1.45
    if (calloutCacheCtx) {
      calloutCacheCtx.clearRect(0, 0, calloutCacheCv.width, calloutCacheCv.height)
      calloutCacheCtx.save()
      calloutCacheCtx.translate(calloutCacheCv.width * 0.5, 58)
      calloutCacheCtx.font = '900 36px ui-sans-serif, system-ui, sans-serif'
      calloutCacheCtx.textAlign = 'center'
      calloutCacheCtx.shadowColor = WORLDS[worldIdx].accent
      calloutCacheCtx.shadowBlur = 22
      calloutCacheCtx.fillStyle = '#ffffff'
      calloutCacheCtx.fillText(text, 0, 0)
      if (sub) {
        calloutCacheCtx.font = '800 22px ui-monospace, SFMono-Regular, Menlo, monospace'
        calloutCacheCtx.fillStyle = '#fde047'
        calloutCacheCtx.shadowBlur = 14
        calloutCacheCtx.fillText(sub, 0, 36)
      }
      calloutCacheCtx.restore()
    }
  }

  function detectTSpin(p) {
    if (!p || p.i !== 2 || !p.lastRot) return null
    const cx = p.x + 1
    const cy = p.y + 1
    const occ = (tx, ty) => tx < 0 || tx >= COLS || ty >= ROWS || (ty >= 0 && grid[ty][tx] > 0)
    const cTL = occ(cx - 1, cy - 1)
    const cTR = occ(cx + 1, cy - 1)
    const cBL = occ(cx - 1, cy + 1)
    const cBR = occ(cx + 1, cy + 1)
    const total = (cTL ? 1 : 0) + (cTR ? 1 : 0) + (cBL ? 1 : 0) + (cBR ? 1 : 0)
    if (total < 3) return null
    let front = 0
    if (p.rot === 0) front = (cTL ? 1 : 0) + (cTR ? 1 : 0)
    else if (p.rot === 1) front = (cTR ? 1 : 0) + (cBR ? 1 : 0)
    else if (p.rot === 2) front = (cBL ? 1 : 0) + (cBR ? 1 : 0)
    else front = (cTL ? 1 : 0) + (cBL ? 1 : 0)
    return (front === 2 || p.lastKick === 4) ? 'full' : 'mini'
  }

  function isPerfectClear() {
    if (!grid) return false
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if (grid[y][x] > 0 && grid[y][x] !== 9) return false
      }
    }
    return true
  }

  function computeGarbageLines(cleared, tSpin, b2bActive, comboIdx, pc) {
    let base = 0
    if (tSpin === 'full') base = cleared === 1 ? 2 : cleared === 2 ? 4 : cleared >= 3 ? 6 : 0
    else if (tSpin === 'mini') base = cleared >= 2 ? 1 : 0
    else base = cleared === 2 ? 1 : cleared === 3 ? 2 : cleared >= 4 ? 4 : 0
    if (b2bActive && base >= 0 && (cleared >= 4 || (tSpin && cleared > 0))) base += 1
    const cTable = [0, 0, 1, 1, 2, 2, 3, 3, 4]
    const cBonus = comboIdx > 0 ? cTable[Math.min(8, comboIdx)] : 0
    return base + cBonus + (pc ? 6 : 0)
  }

  function openResultModal(title, isWin = false) {
    resultOpen = true
    pendingResultPayload = null
    const el = $('tet-result')
    if (!el) return
    el.classList.remove('hidden')
    const tEl = $('tet-res-title')
    if (tEl) {
      tEl.textContent = title
      tEl.style.color = isWin ? '#fde047' : '#f8fafc'
    }
    const modeLbl = dailyMode ? ('每日挑戰 ' + todayLabel()) : goalMode ? '目標模式' : '自由聯覺'
    if ($('tet-res-sub')) $('tet-res-sub').textContent = WORLDS[worldIdx].name + ' · ' + modeLbl
    if ($('tet-res-sc')) $('tet-res-sc').textContent = score.toLocaleString()
    if ($('tet-res-ln')) $('tet-res-ln').textContent = lines + ' · SPD ' + Math.max(level, stats.maxSpd)
    if ($('tet-res-cmb')) $('tet-res-cmb').textContent = stats.maxCombo + ' · ×' + stats.maxB2b
    if ($('tet-res-tech')) $('tet-res-tech').textContent = stats.tSpins + ' / ' + stats.tetrises + ' / ' + stats.perfectClears
  }

  function closeResultModal() {
    resultOpen = false
    pendingResultPayload = null
    $('tet-result')?.classList.add('hidden')
  }

  function drawSmall(cvId, idx) {
    const el = $(cvId)
    if (!el) return
    const c = el.getContext('2d')
    c.clearRect(0, 0, el.width, el.height)
    // 3D WebGL 就緒時交由底層 previewIM 繪製無模糊真 3D 晶透旋轉方塊，避免 2D 圖重疊遮擋
    if (bg3d && bg3d.ready) return
    if (idx === null || idx === undefined) return
    const m = SHAPES[idx]
    const col = TCOL[idx]
    let minX = 9, maxX = -1, minY = 9, maxY = -1
    m.forEach((r, y) => r.forEach((v, x) => {
      if (v) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y) }
    }))
    const pw = maxX - minX + 1
    const ph = maxY - minY + 1
    const sz = cvId === 'tet-next' ? 16 : cvId === 'tet-hold' ? 15 : 13
    const ox = Math.floor((el.width - pw * sz) / 2)
    const oy = Math.floor((el.height - ph * sz) / 2)
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (!m[y][x]) continue
        const px = ox + (x - minX) * sz + 0.5
        const py = oy + (y - minY) * sz + 0.5
        const bs = sz - 1.5
        const b = Math.max(2.5, bs * 0.24)
        c.save()
        // 主色底（無死黑底邊與黑坑，呈現清爽明亮的晶透立體感）
        c.fillStyle = col
        c.fillRect(px, py, bs, bs)
        // 四片明亮高彩斜角（頂亮面 / 左次亮面 / 右柔暗面 / 底溫潤暗面）
        c.fillStyle = 'rgba(255,255,255,0.48)'
        c.beginPath(); c.moveTo(px, py); c.lineTo(px + bs, py); c.lineTo(px + bs - b, py + b); c.lineTo(px + b, py + b); c.closePath(); c.fill()
        c.fillStyle = 'rgba(255,255,255,0.18)'
        c.beginPath(); c.moveTo(px, py); c.lineTo(px + b, py + b); c.lineTo(px + b, py + bs - b); c.lineTo(px, py + bs); c.closePath(); c.fill()
        c.fillStyle = 'rgba(15,23,42,0.16)'
        c.beginPath(); c.moveTo(px + bs, py); c.lineTo(px + bs, py + bs); c.lineTo(px + bs - b, py + bs - b); c.lineTo(px + bs - b, py + b); c.closePath(); c.fill()
        c.fillStyle = 'rgba(15,23,42,0.26)'
        c.beginPath(); c.moveTo(px, py + bs); c.lineTo(px + b, py + bs - b); c.lineTo(px + bs - b, py + bs - b); c.lineTo(px + bs, py + bs); c.closePath(); c.fill()
        // 內嵌柔和發光晶核
        const gb = Math.max(2, bs - b * 2.5)
        c.fillStyle = 'rgba(255,255,255,0.34)'
        c.fillRect(px + (bs - gb) * 0.5, py + (bs - gb) * 0.5, gb, gb)
        c.strokeStyle = 'rgba(255,255,255,0.62)'
        c.lineWidth = 0.75
        c.strokeRect(px + 0.5, py + 0.5, bs - 1, bs - 1)
        c.restore()
      }
    }
  }

  function drawNextQueue() {
    drawSmall('tet-next', nextQueue[0])
    drawSmall('tet-next-2', nextQueue[1])
    drawSmall('tet-next-3', nextQueue[2])
  }

  function encodeMini() {
    if (!grid) return ''
    let k = 0
    for (let y = 0; y < ROWS; y++) {
      const row = grid[y]
      for (let x = 0; x < COLS; x++) miniChars[k++] = String(row[x] || 0)
    }
    return miniChars.join('')
  }

  function syncScoreToServer(payload, immediate = false) {
    if (api.getMe && !api.getMe()) return
    const now = performance.now()
    if (!immediate && now - _lastScoreSyncTs < 350) return
    _lastScoreSyncTs = now
    api.post('tetris/score', payload)
  }

  function bumpEl(el) {
    if (!el || !el.animate || (api.reducedMotion && api.reducedMotion())) return
    el.animate(
      [{ scale: '1' }, { scale: '1.24' }, { scale: '1' }],
      { duration: 240, easing: 'ease-out' }
    )
  }

  function updatePbRankFallback() {
    const rkEl = dom.rank
    if (!rkEl || !rkEl.hasAttribute('data-empty')) return
    const info = computeTetGrade(score)
    const span = Math.max(1, info.next - info.prev)
    const pct = info.g === 'SSS' ? 100 : Math.max(0, Math.min(100, Math.round(((score - info.prev) / span) * 100)))
    const isNew = score > 0 && score >= tetPb.bestScore
    const pbKey = tetPb.bestScore + ':' + tetPb.bestLines + ':' + info.g + ':' + pct + ':' + (isNew ? 1 : 0)
    if (pbKey === _lastPbHtmlKey) return
    _lastPbHtmlKey = pbKey
    const nextLbl = info.g === 'SSS' ? 'MAX GRADE' : ('NEXT ' + info.next.toLocaleString())
    rkEl.innerHTML =
      '<div class="tet-pb-card">' +
      '<div class="tet-pb-row"><span>LOCAL PB ' + (isNew ? '<span class="tet-pb-new">NEW!</span>' : '') + '</span><b>' + tetPb.bestScore.toLocaleString() + '</b></div>' +
      '<div class="tet-pb-row"><span>BEST LINES</span><b>' + tetPb.bestLines + ' L</b></div>' +
      '<div class="tet-pb-row"><span>' + info.g + ' → ' + nextLbl + '</span><span>' + pct + '%</span></div>' +
      '<div class="tet-pb-bar"><i style="width:' + pct + '%"></i></div>' +
      '</div>'
  }

  function updateHud() {
    const w = WORLDS[worldIdx]
    const panelEl = dom.panel
    if (panelEl && panelEl.style && panelEl._lastAccent !== w.accent) {
      panelEl._lastAccent = w.accent
      panelEl.style.setProperty('--tet-accent', w.accent)
      panelEl.style.setProperty('--tet-accent-rgb', w.rgb || '34,211,238')
    }
    if (score > tetPb.bestScore || lines > tetPb.bestLines || stats.maxCombo > tetPb.bestCombo) {
      if (score > tetPb.bestScore) tetPb.bestScore = score
      if (lines > tetPb.bestLines) tetPb.bestLines = lines
      if (stats.maxCombo > tetPb.bestCombo) tetPb.bestCombo = stats.maxCombo
      tetPb.bestGrade = computeTetGrade(tetPb.bestScore).g
      saveTetPb()
    }
    const scEl = dom.sc
    const scDelta = dom.scDelta
    if (scEl) {
      const diff = lastHudScore >= 0 ? score - lastHudScore : 0
      if (diff >= 10 && scDelta && scDelta.animate) {
        scDelta.textContent = '+' + diff.toLocaleString()
        scDelta.animate(
          [{ opacity: 1, translate: '0 4px' }, { opacity: 0, translate: '0 -12px' }],
          { duration: 750, easing: 'ease-out', fill: 'forwards' }
        )
      }
      if (!running || (api.reducedMotion && api.reducedMotion()) || Math.abs(score - displayScore) <= 2) {
        displayScore = score
        scEl.textContent = Math.round(displayScore).toLocaleString()
      }
      if (score > lastHudScore && lastHudScore >= 0) bumpEl(scEl)
    }
    lastHudScore = score
    const lnEl = dom.ln
    if (lnEl) {
      lnEl.textContent = String(lines)
      if (lines > lastHudLines && lastHudLines >= 0) bumpEl(lnEl)
    }
    lastHudLines = lines
    if (dom.mulTag) dom.mulTag.textContent = '×' + level + ' LV'
    if (dom.lpmTag) {
      const mins = gameStartTs > 0 ? Math.max(0.08, (performance.now() - gameStartTs) / 60000) : 0
      dom.lpmTag.textContent = (mins > 0 && lines > 0 ? Math.round(lines / mins) : 0) + ' L/M'
    }
    if (dom.techTs) { dom.techTs.textContent = String(stats.tSpins); dom.techTsBox?.classList.toggle('lit', stats.tSpins > 0) }
    if (dom.techTet) { dom.techTet.textContent = String(stats.tetrises); dom.techTetBox?.classList.toggle('lit', stats.tetrises > 0) }
    if (dom.techCmb) { dom.techCmb.textContent = String(stats.maxCombo); dom.techCmbBox?.classList.toggle('lit', stats.maxCombo >= 2) }
    const gInfo = computeTetGrade(score)
    if (dom.gradePill) dom.gradePill.textContent = 'GRADE ' + gInfo.g
    updatePbRankFallback()

    if (dom.holdSt) {
      dom.holdSt.textContent = holdPiece === null ? 'EMPTY' : holdUsed ? 'LOCKED' : 'READY'
      dom.holdSt.classList.toggle('locked', holdPiece === null || holdUsed)
    }

    if (dom.stageTag) dom.stageTag.textContent = 'STAGE ' + (waveStage + 1)
    const stageMod = lines % 15
    for (let i = 0; i < 3; i++) {
      const segEl = dom.wSegs[i]
      if (segEl) {
        const segRatio = Math.max(0, Math.min(1, (stageMod - i * 5) / 5))
        segEl.style.transform = 'scaleX(' + segRatio.toFixed(3) + ')'
      }
    }
    if (dom.lv) {
      dom.lv.textContent = 'SPD ' + level + ' · ' + waveLabel
      dom.lv.style.color = wavePhase === 2 ? '#facc15' : wavePhase === 1 ? '#38bdf8' : '#94a3b8'
      dom.lv.style.textShadow = wavePhase === 2 ? '0 0 10px rgba(250,204,21,0.6)' : 'none'
    }
    const zPct = inZone ? Math.max(0, Math.round((zoneTimer / ZONE_DURATION) * 100)) : Math.round(zoneMeter)
    if (dom.zoneFill) dom.zoneFill.style.transform = 'scaleX(' + (zPct / 100).toFixed(3) + ')'
    if (dom.zoneProg) {
      dom.zoneProg.setAttribute('value', String(zPct))
      dom.zoneProg.setAttribute('aria-valuetext', inZone ? ('ZONE 剩餘 ' + zoneTimer.toFixed(1) + ' 秒') : ('ZONE 能量 ' + zPct + '%'))
      dom.zoneProg.style.setProperty('--zone-val', String(zPct))
      dom.zoneProg.style.setProperty('--zone-col', inZone ? '#f8fafc' : (zoneMeter >= 100 ? '#facc15' : w.accent))
    }
    if (dom.zoneCore) {
      dom.zoneCore.classList.toggle('ready', !inZone && zoneMeter >= 100)
      dom.zoneCore.classList.toggle('active', inZone)
    }
    if (dom.zoneBtn) {
      dom.zoneBtn.classList.toggle('ready', !inZone && zoneMeter >= 100)
      dom.zoneBtn.classList.toggle('active', inZone)
      dom.zoneBtn.textContent = inZone
        ? '⚡ ZONE ' + zoneTimer.toFixed(1) + 's'
        : (zoneMeter >= 100 ? '⚡ 發動 ZONE (E)' : '⚡ ZONE ' + Math.round(zoneMeter) + '%')
    }
    if (dom.goalmode) {
      dom.goalmode.classList.toggle('pri', goalMode)
      dom.goalmode.textContent = goalMode
        ? (goalStage >= 1 ? '🎯 目標開 ' + goalStage + '/' + GOALS.length : '🎯 目標開 ✓ 達成')
        : '🎯 目標：關'
    }
    if (dom.daily) {
      dom.daily.classList.toggle('pri', dailyMode)
      dom.daily.textContent = dailyMode ? '📅 每日開 ' + todayLabel() : '📅 每日挑戰'
    }
    if (dom.worldLbl) dom.worldLbl.textContent = w.name
    if (level > stats.maxSpd) stats.maxSpd = level
    if (dom.chainPill) {
      dom.chainPill.textContent = combo >= 1 ? ('COMBO ' + (combo + 1) + 'x') : 'COMBO —'
      dom.chainPill.classList.toggle('hot', combo >= 1)
    }
    if (dom.b2bPill) {
      dom.b2bPill.textContent = b2b >= 1 ? ('B2B ×' + b2b) : 'B2B —'
      dom.b2bPill.classList.toggle('hot', b2b >= 1)
    }
    if (dom.spinPill) {
      const pTotal = pendingGarbage.reduce((acc, g) => acc + g.lines, 0)
      if (pTotal > 0) {
        dom.spinPill.textContent = '⚠️ 來襲 +' + pTotal + ' 行'
        dom.spinPill.className = 'tet-stat-pill warn'
      } else if (lastClearLabel) {
        dom.spinPill.textContent = lastClearLabel
        dom.spinPill.className = 'tet-stat-pill ' + (/T-SPIN|PERFECT/.test(lastClearLabel) ? 'spin' : 'hot')
      } else {
        dom.spinPill.textContent = bg3d.ready ? '✨ 3D 實體方塊 · ' + w.name : '2D 降級模式'
        dom.spinPill.className = 'tet-stat-pill'
      }
    }
    audio.updateMix(level, lines, Math.max(0, combo), inZone, wavePhase)
  }

  function updateAudioLabel() {
    const el = $('tet-audio-st')
    if (!el) return
    if (audio.hasExternalStems) {
      el.textContent = (journeyMode ? '🌊 Journey：' : '🎵 4軌外掛：') + audio.externalTrackName
    } else {
      el.textContent = '🎹 內建 4 軌聯覺合成器 (' + Math.round(audio.bpm) + ' BPM)'
    }
  }

  function triggerFailureCollapse(modalTitle, bannerTitle, bannerSub, killerPiece = null) {
    if (inZone) exitZone()
    running = false
    hasEnded = true
    const cells = []
    if (grid) {
      for (let y = 0; y < ROWS; y++) {
        for (let x = 0; x < COLS; x++) {
          if (grid[y][x] > 0) cells.push({ gx: x, gy: y, c: grid[y][x] })
        }
      }
    }
    if (killerPiece && killerPiece.m) {
      killerPiece.m.forEach((r, dy) => r.forEach((v, dx) => {
        if (v && killerPiece.y + dy >= 0 && killerPiece.y + dy < ROWS) {
          cells.push({ gx: killerPiece.x + dx, gy: killerPiece.y + dy, c: killerPiece.c })
        }
      }))
    }
    cur = null
    deathCells = cells.map((cell) => ({
      x: cell.gx,
      y: cell.gy,
      z: 0,
      c: cell.c,
      delay: (cell.gy / ROWS) * 0.45 + Math.abs(cell.gx - 4.5) * 0.018,
      ignited: false,
      bounced: false,
      vx: (cell.gx - 4.5) * 0.85 + (Math.random() - 0.5) * 2.8,
      vy: -(2.4 + Math.random() * 3.2), // 網格 y 往下為正，先負值向上微彈
      vz: 2.2 + Math.random() * 4.6,
      rx: 0,
      ry: 0,
      rz: 0,
      vrx: (Math.random() - 0.5) * 8.5,
      vry: (Math.random() - 0.5) * 9.5,
      vrz: (Math.random() - 0.5) * 7.5,
    }))
    deathDuration = 2.25
    deathT = deathDuration
    failBanner = { title: bannerTitle, sub: bannerSub }
    clearFlash = 0.55
    if (!(api.reducedMotion && api.reducedMotion())) boardShake = Math.max(boardShake, 0.55)
    bg3d.triggerPulse(2.5, 0.58)
    bg3d.triggerWorldShock(1.65)
    bg3d.kickCamera({ dolly: -2.2, pitch: 0.16, roll: 0.14 })
    const epicY = killerPiece ? Math.max(1, killerPiece.y + 1) : 2.5
    const epicX = killerPiece ? (killerPiece.x + 1.5) : 4.5
    bg3d.triggerShockwave3D(epicX, epicY, '#ff3b6b', 8.2, 0, 0.46, -0.16)
    bg3d.triggerShockwave3D(epicX, epicY, '#fb923c', 6.4, 0.11, -0.34, 0.22)
    audio.playSfx('gameover')
    audio.stopMusic(1.6)
    pendingResultPayload = { title: modalTitle, isWin: false }
  }

  function spawnPiece() {
    while (nextQueue.length < 4) nextQueue.push(takePieceIdx())
    const idx = nextQueue.shift()
    cur = makePiece(idx)
    holdUsed = false
    dropAcc = 0
    lockAcc = 0
    lockResets = 0
    bg3d.triggerNextAdvance()
    drawNextQueue()
    drawSmall('tet-hold', holdPiece)
    if (collide(cur.m, cur.x, cur.y)) {
      const killer = cur
      if ($('tet-start')) {
        $('tet-start').textContent = '開始／重來'
        $('tet-start').classList.add('pri')
      }
      triggerFailureCollapse('⚡ SYNESTHESIA OVER', 'MATRIX OVERLOAD', '聯覺崩解 // TOP-OUT', killer)
      api.toast('Game Over！分數 ' + score)
      syncScoreToServer({ score, linesDelta: 0, mini: encodeMini(), alive: false }, true)
    }
  }

  function enterZone() {
    if (!running || paused || inZone || zoneMeter < 100) return
    inZone = true
    zoneMeter = 0
    zoneTimer = ZONE_DURATION
    zoneLines = 0
    audio.playSfx('zone_in')
      bg3d.triggerPulse(1.4, 0.3)
      bg3d.triggerWorldShock(1.6)
      bg3d.kickCamera({ dolly: 2.8, pitch: -0.14, roll: 0.18 })
      bg3d.triggerShockwave3D(4.5, 10, '#38bdf8', 7.2, 0)
    clearFlash = 0.3
    if (!(api.reducedMotion && api.reducedMotion())) boardShake = Math.max(boardShake, 0.3)
    showCallout('⚡ ZONE ACTIVATED')
    updateHud()
  }

  function exitZone() {
    if (!inZone) return
    inZone = false
    const cleared = zoneLines
    zoneLines = 0
    // 移除底部累積的銀色 ZONE 行（值為 9）
    for (let y = ROWS - 1; y >= 0; y--) {
      if (grid[y].every((v) => v === 9)) {
        for (let x = 0; x < COLS; x++) {
          spawnSparks(x, y, '#ffffff', bg3d.ready ? 3 : 6)
          bg3d.spawnShatter3D(x, y, '#f8fafc', 3)
        }
        bg3d.spawnSweep3D(y, '#f8fafc')
        grid.splice(y, 1)
        grid.unshift(Array(COLS).fill(0))
        boardRev++
        y++
      }
    }
    audio.playSfx('zone_out')
    bg3d.triggerPulse(1.6, 0.4)
    bg3d.triggerWorldShock(1.6)
    clearFlash = Math.max(clearFlash, 0.45)
    if (!(api.reducedMotion && api.reducedMotion())) boardShake = Math.max(boardShake, 0.4)
    if (cleared > 0) {
      const bonus = cleared * cleared * 150 * level
      score += bonus
      lines += cleared
      const label = cleared >= 12 ? 'ULTIMATRIS!!' : cleared >= 8 ? 'OCTARIS!' : cleared >= 4 ? 'TETRIS ZONE!' : 'ZONE CLEAR!'
      showCallout(label + ' +' + bonus)
      syncScoreToServer({ score, linesDelta: cleared, mini: encodeMini(), alive: true }, true)
      bumpGoal(cleared)
    }
    syncWaveProgression(true)
    updateHud()
  }

  function goalText(g) {
    return g.type === 'lines' ? '消 ' + g.target + ' 行' : 'TETRIS ×' + g.target
  }

  function goalStageClear() {
    const bonus = Math.round(Math.max(0, goalDeadline) * 80) + goalStage * 500
    score += bonus
    clearFlash = Math.max(clearFlash, 0.3)
    bg3d.triggerPulse(1.25, 0.3)
    if (!(api.reducedMotion && api.reducedMotion())) boardShake = Math.max(boardShake, 0.25)
    audio.playSfx('clear', 4)
    if (goalStage >= GOALS.length) {
      goalStage = 0
      goalWon = true
      running = false
      audio.playSfx('zone_out')
      audio.stopMusic(1.6)
      showCallout('🏆 全目標達成！ +' + bonus)
      api.toast('🏆 全部 ' + GOALS.length + ' 個目標達成！總分 ' + score)
      if ($('tet-start')) {
        $('tet-start').textContent = '開始／重來'
        $('tet-start').classList.add('pri')
      }
      openResultModal('🏆 全目標達成！', true)
      syncScoreToServer({ score, linesDelta: 0, mini: encodeMini(), alive: false }, true)
    } else {
      goalStage++
      goalProgress = 0
      goalDeadline = GOALS[goalStage - 1].time
      showCallout('🎯 目標 ' + goalStage + ' / ' + GOALS.length + '：' + goalText(GOALS[goalStage - 1]))
      syncScoreToServer({ score, linesDelta: 0, mini: encodeMini(), alive: true }, false)
    }
    updateHud()
  }

  function goalFail() {
    if (goalStage < 1) return
    if ($('tet-start')) {
      $('tet-start').textContent = '↻ 重來目標 ' + goalStage
      $('tet-start').classList.add('pri')
    }
    triggerFailureCollapse('⏰ 目標未達成', 'TIME EXPIRED', '目標 ' + goalStage + ' 逾時未達成', cur)
    api.toast('目標 ' + goalStage + ' 未達成 — 按「重來」再挑戰這個目標')
    syncScoreToServer({ score, linesDelta: 0, mini: encodeMini(), alive: false }, true)
    updateHud()
  }

  // 只計入「與當前目標類型相符」的成績（避免 TETRIS 一消同時灌進下一個目標）
  function bumpGoal(cleared) {
    if (!goalMode || goalStage < 1 || goalStage > GOALS.length) return
    const g = GOALS[goalStage - 1]
    if (g.type === 'lines') goalProgress += cleared
    else if (g.type === 'tetris' && cleared >= 4) goalProgress++
    if (goalProgress >= g.target) goalStageClear()
  }

  function setGoalMode(on) {
    goalMode = !!on
    if (goalMode) {
      goalWon = false
      if (goalStage < 1 || goalStage > GOALS.length) goalStage = 1
      goalProgress = 0
      goalDeadline = GOALS[goalStage - 1].time
      if (running) showCallout('🎯 目標 ' + goalStage + ' / ' + GOALS.length + '：' + goalText(GOALS[goalStage - 1]))
    } else {
      goalStage = 0
      goalProgress = 0
      goalDeadline = 0
    }
    updateHud()
  }

  // ── 每日挑戰（固定 seed 7-bag）──
  function mulberry32(a) {
    return function () {
      a |= 0
      a = (a + 0x6d2b79f5) | 0
      let t = Math.imul(a ^ (a >>> 15), 1 | a)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }
  function todaySeed() {
    const d = new Date()
    return ((d.getFullYear() * 100 + d.getMonth() + 1) * 100 + d.getDate()) ^ 0x9e3779b9
  }
  function todayLabel() {
    const d = new Date()
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
  }
  function dailySequence(n) {
    const r = mulberry32(todaySeed())
    const b = []
    const out = []
    for (let i = 0; i < n; i++) {
      if (b.length === 0) {
        const arr = [0, 1, 2, 3, 4, 5, 6]
        for (let k = arr.length - 1; k > 0; k--) {
          const j = Math.floor(r() * (k + 1))
          ;[arr[k], arr[j]] = [arr[j], arr[k]]
        }
        b.push(...arr)
      }
      out.push(b.shift())
    }
    return out
  }
  function setDailyMode(on) {
    dailyMode = !!on
    if (on) {
      bagRand = mulberry32(todaySeed())
      setGoalMode(true)
      if (!running) startGame()
      showCallout('📅 每日挑戰 ' + todayLabel() + '（固定出題）')
    } else {
      bagRand = Math.random
      setGoalMode(false)
      showCallout('每日挑戰已關閉')
    }
    updateHud()
  }

  // 自動節能：連續 3 個 2 秒窗 FPS < 22 就降 3D 品質
  function autoDowngradeIfLow(fps) {
    if (fps < 22 && bg3d.highQuality) {
      lowFpsHits++
      if (lowFpsHits >= 3) {
        bg3d.highQuality = false
        tetPrefs.highQuality = false
        saveTetPrefs()
        syncTetPrefsUi()
        api.toast('⚡ 已自動切節能模式（偵測到 FPS 偏低）')
        return 'downgraded'
      }
    } else {
      lowFpsHits = 0
    }
    return 'ok'
  }

  function lockPiece() {
    if (!cur) return
    const tSpin = detectTSpin(cur)
    cur.m.forEach((r, dy) => r.forEach((v, dx) => {
      if (v && cur.y + dy >= 0 && cur.y + dy < ROWS) {
        grid[cur.y + dy][cur.x + dx] = cur.c
      }
    }))
    boardRev++

    // 檢查消行
    let cleared = 0
    for (let y = ROWS - 1; y >= 0; y--) {
      if (grid[y].every((v) => v > 0 && v !== 9)) {
        for (let x = 0; x < COLS; x++) {
          const cellCol = TCOL[grid[y][x] - 1] || '#fff'
          spawnSparks(x, y, cellCol, bg3d.ready ? 3 : 6)
          bg3d.spawnShatter3D(x, y, cellCol, 3)
        }
        bg3d.spawnSweep3D(y, tSpin ? '#e879f9' : cleared >= 3 ? '#facc15' : WORLDS[worldIdx].accent)
        grid.splice(y, 1)
        if (inZone) {
          grid.push(Array(COLS).fill(9))
          zoneLines++
        } else {
          grid.unshift(Array(COLS).fill(0))
        }
        cleared++
        if (!inZone) y++
      }
    }

    if (cleared > 0) {
      combo++
      if (combo > stats.maxCombo) stats.maxCombo = combo
      if (cleared >= 4) stats.tetrises++
      if (tSpin) stats.tSpins++

      const isDifficult = cleared >= 4 || Boolean(tSpin)
      if (isDifficult) {
        b2b++
        if (b2b > stats.maxB2b) stats.maxB2b = b2b
      } else {
        b2b = -1
      }
      const b2bActive = isDifficult && b2b >= 1
      const pc = !inZone && isPerfectClear()
      if (pc) stats.perfectClears++

      clearFlash = pc ? 0.52 : (cleared >= 4 || tSpin) ? 0.38 : 0.24
      if (pc) {
        audio.playSfx('perfect')
        bg3d.triggerShockwave3D(4.5, 10, '#fde047', 8.5, 0, 0.36, -0.12)
        bg3d.triggerShockwave3D(4.5, 10, '#38bdf8', 6.5, 0.12, -0.30, 0.18)
      }
      else if (tSpin) audio.playSfx('tspin')
      else audio.playSfx('clear', cleared)
      if (b2bActive) audio.playSfx('b2b')

      bg3d.triggerPulse(0.45 + cleared * 0.28 + (tSpin ? 0.35 : 0) + (pc ? 0.8 : 0), 0.08 + cleared * 0.07)
      bg3d.triggerWorldShock(pc ? 1.85 : (cleared >= 4 || tSpin ? 1.35 : 0.65 + cleared * 0.2))
      bg3d.kickCamera({
        dolly: pc ? 3.8 : (cleared >= 4 || tSpin ? 2.4 : 0.9 + cleared * 0.35),
        pitch: -0.10 - cleared * 0.025,
        roll: tSpin ? 0.24 : (cleared >= 4 ? -0.18 : 0),
      })
      if (pc || cleared >= 4 || tSpin === 'full') {
        if (!(api.reducedMotion && api.reducedMotion())) boardShake = Math.max(boardShake, pc ? 0.48 : 0.34)
      } else if (!(api.reducedMotion && api.reducedMotion())) {
        boardShake = Math.max(boardShake, 0.04 + cleared * 0.05)
      }

      if (!inZone) {
        lines += cleared
        let remainOffset = cleared
        let offsetCount = 0
        while (remainOffset > 0 && pendingGarbage.length > 0) {
          const head = pendingGarbage[0]
          const cut = Math.min(remainOffset, head.lines)
          head.lines -= cut
          remainOffset -= cut
          offsetCount += cut
          if (head.lines <= 0) pendingGarbage.shift()
        }

        let basePts = [0, 100, 300, 500, 800][cleared] || cleared * 250
        if (tSpin === 'full') basePts = [400, 800, 1200, 1600][Math.min(3, cleared)]
        else if (tSpin === 'mini') basePts = [100, 200, 400][Math.min(2, cleared)]
        if (b2bActive) basePts = Math.round(basePts * 1.5)
        const comboBonus = combo > 0 ? combo * 50 * level : 0
        const pcBonus = pc ? 3000 * level : 0
        score += basePts * level + comboBonus + pcBonus
        zoneMeter = Math.min(100, zoneMeter + [0, 14, 28, 45, 68][Math.min(4, cleared)] + (tSpin ? 20 : 0) + (pc ? 50 : 0))

        const clearNames = ['', 'SINGLE', 'DOUBLE', 'TRIPLE', 'TETRIS!']
        let headline = clearNames[cleared] || (cleared + ' LINES')
        if (tSpin === 'full') headline = 'T-SPIN ' + (clearNames[cleared] || '')
        else if (tSpin === 'mini') headline = 'T-SPIN MINI ' + (clearNames[cleared] || '')
        if (pc) headline = '🌟 PERFECT CLEAR!'
        lastClearLabel = headline.trim()

        const subParts = []
        if (b2bActive) subParts.push('🔥 B2B ×' + b2b)
        if (combo > 0) subParts.push((combo + 1) + 'x COMBO')
        if (offsetCount > 0) subParts.push('🛡 OFFSET -' + offsetCount)
        const subText = subParts.join(' · ')

        if (offsetCount > 0 && !pc && !tSpin) {
          showCallout('🛡 OFFSET -' + offsetCount, headline)
        } else if (pc || tSpin || cleared >= 2 || combo >= 1 || b2bActive) {
          showCallout(headline, subText)
        }

        const rawGarbage = computeGarbageLines(cleared, tSpin, b2bActive, combo, pc)
        const garbageSent = Math.max(0, rawGarbage - offsetCount)
        syncWaveProgression(true)
        syncScoreToServer({ score, linesDelta: cleared, attackLines: Math.max(0, cleared - offsetCount), garbageSent, mini: encodeMini(), alive: true }, true)
        bumpGoal(cleared)
      } else {
        showCallout('ZONE +' + zoneLines + ' LINES', tSpin ? 'T-SPIN!!' : '')
      }
    } else {
      combo = -1
      if (tSpin) {
        stats.tSpins++
        const pts = (tSpin === 'full' ? 400 : 100) * level
        score += pts
        lastClearLabel = tSpin === 'full' ? 'T-SPIN' : 'T-SPIN MINI'
        showCallout(lastClearLabel, '+' + pts)
        audio.playSfx('tspin')
      }
      syncScoreToServer({ score, linesDelta: 0, mini: encodeMini(), alive: true }, false)
    }

    updateHud()
    updateAudioLabel()
    spawnPiece()
  }

  function moveX(dx) {
    if (!running || paused || !cur) return false
    if (!collide(cur.m, cur.x + dx, cur.y)) {
      cur.x += dx
      cur.lastRot = false
      if (collide(cur.m, cur.x, cur.y + 1) && lockResets < 15) {
        lockAcc = 0
        lockResets++
      }
      bg3d.kickCamera({ yaw: dx * 0.22, roll: -dx * 0.09 })
      audio.playSfx('move')
      return true
    }
    return false
  }

  function rotateMatrix(m, dir) {
    const N = m.length
    const res = Array.from({ length: N }, () => Array(N).fill(0))
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        if (dir > 0) res[x][N - 1 - y] = m[y][x]
        else res[N - 1 - x][y] = m[y][x]
      }
    }
    return res
  }

  function rotatePiece(dir = 1) {
    if (!running || paused || !cur || cur.i === 1) return // O 方塊不旋轉
    if (dir === 2) {
      // 180° 翻轉（含 7 組 Guideline 牆踢位移）
      const nextRot = (cur.rot + 2) % 4
      const rotM = rotateMatrix(rotateMatrix(cur.m, 1), 1)
      for (let k = 0; k < KICKS_180.length; k++) {
        const [kx, ky] = KICKS_180[k]
        if (!collide(rotM, cur.x + kx, cur.y - ky)) {
          cur.m = rotM
          cur.x += kx
          cur.y -= ky
          cur.rot = nextRot
          cur.lastRot = true
          cur.lastKick = k
          if (collide(cur.m, cur.x, cur.y + 1) && lockResets < 15) {
            lockAcc = 0
            lockResets++
          }
          bg3d.kickCamera({ roll: 0.24, dolly: 0.25 })
          audio.playSfx('rotate', nextRot)
          return
        }
      }
      return
    }
    const nextRot = (cur.rot + (dir > 0 ? 1 : 3)) % 4
    const key = cur.rot + '>' + nextRot
    const kicks = (cur.i === 0 ? KICKS_I : KICKS_JLSTZ)[key] || [[0, 0]]
    const rotM = rotateMatrix(cur.m, dir)
    for (let k = 0; k < kicks.length; k++) {
      const [kx, ky] = kicks[k]
      if (!collide(rotM, cur.x + kx, cur.y - ky)) {
        cur.m = rotM
        cur.x += kx
        cur.y -= ky
        cur.rot = nextRot
        cur.lastRot = true
        cur.lastKick = k
        if (collide(cur.m, cur.x, cur.y + 1) && lockResets < 15) {
          lockAcc = 0
          lockResets++
        }
        bg3d.kickCamera({ roll: dir * 0.14, dolly: 0.20 })
        audio.playSfx('rotate', nextRot)
        return
      }
    }
  }

  function softDrop() {
    if (!running || paused || !cur) return
    if (!collide(cur.m, cur.x, cur.y + 1)) {
      cur.y++
      cur.lastRot = false
      score += 1
      dropAcc = 0
      if ($('tet-sc')) $('tet-sc').textContent = String(score)
    }
  }

  function hardDrop() {
    if (!running || paused || !cur) return
    const startY = cur.y
    const gy = ghostY()
    const dist = Math.max(0, gy - startY)
    cur.y = gy
    if (dist > 0) cur.lastRot = false
    score += dist * 2
    // 落地衝擊：hit-pause（落得越遠凍得越久）＋棋盤震動＋3D 彈簧後座力
    hitPause = Math.min(0.09, 0.04 + dist * 0.004)
    if (!(api.reducedMotion && api.reducedMotion())) boardShake = Math.min(0.42, 0.14 + dist * 0.022)
    bg3d.triggerRecoil(dist)
    bg3d.kickCamera({ pitch: 0.24 + Math.min(0.28, dist * 0.015), dolly: -(1.4 + Math.min(1.6, dist * 0.08)) })
    // 新增光束拖尾特效（2D＋3D）
    cur.m.forEach((r, dy) => r.forEach((v, dx) => {
      if (v) {
        beams.push({
          x: (cur.x + dx) * CELL,
          y1: (startY + dy) * CELL,
          y2: (gy + dy + 1) * CELL,
          col: TCOL[cur.c - 1],
          life: 0.24,
        })
        bg3d.spawnBeam3D(cur.x + dx, startY + dy, gy + dy + 1, TCOL[cur.c - 1])
      }
    }))
    audio.playSfx('drop', dist)
    bg3d.triggerPulse(0.32 + Math.min(0.5, dist * 0.025), 0.06)
    bg3d.triggerWorldShock(0.32 + Math.min(0.35, dist * 0.02))
    lockPiece()
  }

  function holdSwap() {
    if (!running || paused || !cur || holdUsed) return
    holdUsed = true
    const curIdx = cur.i
    if (holdPiece !== null) {
      cur = makePiece(holdPiece)
      holdPiece = curIdx
    } else {
      holdPiece = curIdx
      spawnPiece()
      holdUsed = true
    }
    audio.playSfx('hold')
    bg3d.triggerHoldSpin()
    drawSmall('tet-hold', holdPiece)
    updateHud()
  }

  function addGarbageLines(n) {
    if (!grid || !running) return
    for (let i = 0; i < n; i++) {
      const hole = Math.floor(Math.random() * COLS)
      const row = Array.from({ length: COLS }, (_, x) => (x === hole ? 0 : 8))
      grid.shift()
      grid.push(row)
    }
    boardRev++
    audio.playSfx('garbage')
    bg3d.triggerPulse(0.7, 0.22)
  }

  function startGame() {
    audio.ensureCtx()
    grid = Array.from({ length: ROWS }, () => Array(COLS).fill(0))
    bag = []
    nextQueue = []
    holdPiece = null
    holdUsed = false
    score = 0
    displayScore = 0
    gameStartTs = performance.now()
    hasEnded = false
    lines = 0
    waveStage = 0
    wavePhase = 0
    syncWaveProgression(false)
    combo = -1
    b2b = -1
    stats = { maxCombo: 0, tetrises: 0, tSpins: 0, maxB2b: 0, perfectClears: 0, maxSpd: 1 }
    lastClearLabel = ''
    lastCalloutSub = ''
    closeResultModal()
    zoneMeter = 0
    inZone = false
    zoneTimer = 0
    zoneLines = 0
    paused = false
    running = true
    pendingGarbage.length = 0
    // 目標模式：失敗重來維持原目標；達成後重開從目標 1 開始
    if (goalMode) {
      goalWon = false
      if (goalStage < 1 || goalStage > GOALS.length) goalStage = 1
      goalProgress = 0
      goalDeadline = GOALS[goalStage - 1].time
    }
    // 每日挑戰：每次重開都從同一天的固定出題順序開始
    if (dailyMode) bagRand = mulberry32(todaySeed())
    sparkCount = 0
    beams.length = 0
    boardRev++
    hitPause = 0
    boardShake = 0
    deathT = -1
    deathCells = []
    failBanner = null
    lastHudScore = -1
    lastHudLines = -1
    bg3d.setWorld(worldIdx)
    if ($('tet-start')) {
      $('tet-start').textContent = '↻ 重來'
      $('tet-start').classList.remove('pri')
    }
    if ($('tet-pause')) $('tet-pause').textContent = '暫停'
    spawnPiece()
    if (goalMode && goalStage >= 1 && goalStage <= GOALS.length) {
      showCallout('🎯 目標 ' + goalStage + ' / ' + GOALS.length + '：' + goalText(GOALS[goalStage - 1]))
    }
    updateHud()
    audio.startMusic()
    if (journeyMode && audio.serverTracks.length > 0 && audio.externalTrackName !== audio.serverTracks[0].name) {
      audio.loadServerTrack(audio.serverTracks[0].name).then(() => updateAudioLabel())
    }
    updateAudioLabel()
    syncScoreToServer({ score: 0, linesDelta: 0, mini: encodeMini(), alive: true }, true)
  }

  // ── 高解析 2D 水晶寶石方塊＋粒子＋光束繪製 ──
  function drawBlock(x, y, colIdx, alpha = 1, isGhost = false) {
    const px = x * CELL
    const py = y * CELL
    const col = TCOL[colIdx - 1] || '#94a3b8'
    ctx.save()
    ctx.globalAlpha = alpha
    if (isGhost) {
      ctx.strokeStyle = col
      ctx.lineWidth = 1.4
      ctx.strokeRect(px + 2.5, py + 2.5, CELL - 5, CELL - 5)
      ctx.fillStyle = TGLOW[colIdx - 1] || 'rgba(255,255,255,0.2)'
      ctx.globalAlpha = 0.14
      ctx.fillRect(px + 3, py + 3, CELL - 6, CELL - 6)
    } else {
      const grad = ctx.createLinearGradient(px, py, px + CELL, py + CELL)
      grad.addColorStop(0, '#ffffff')
      grad.addColorStop(0.22, col)
      grad.addColorStop(1, col)
      ctx.shadowColor = TGLOW[colIdx - 1] || col
      ctx.shadowBlur = 12
      ctx.fillStyle = grad
      ctx.fillRect(px + 1.5, py + 1.5, CELL - 3, CELL - 3)
      // 寶石斜角高光與內框
      ctx.shadowBlur = 0
      ctx.strokeStyle = 'rgba(255,255,255,0.45)'
      ctx.lineWidth = 1
      ctx.strokeRect(px + 3, py + 3, CELL - 6, CELL - 6)
      ctx.fillStyle = 'rgba(255,255,255,0.34)'
      ctx.fillRect(px + 3, py + 3, CELL - 6, 3.5)
      ctx.fillStyle = 'rgba(0,0,0,0.28)'
      ctx.fillRect(px + 3, py + CELL - 6.5, CELL - 6, 3.5)
    }
    ctx.restore()
  }

  function renderBoard(dt, energy) {
    const use3D = bg3d.ready
    const groundedLock = Boolean(cur && running && !paused && collide(cur.m, cur.x, cur.y + 1))
    const hasOverlay =
      sparkCount > 0 ||
      clearFlash > 0 ||
      calloutAlpha > 0 ||
      deathT > 0 ||
      groundedLock ||
      (goalMode && goalStage >= 1 && goalStage <= GOALS.length) ||
      pendingGarbage.length > 0 ||
      (!running && !resultOpen && deathT < 0) ||
      paused
    if (use3D && !hasOverlay) {
      if (_cvWasDirty) {
        ctx.clearRect(0, 0, cv.width, cv.height)
        _cvWasDirty = false
      }
      return
    }
    _cvWasDirty = true

    ctx.save()
    ctx.scale(DPR, DPR)
    const W = COLS * CELL
    const H = ROWS * CELL

    // 棋盤級鏡頭震動（僅 2D 降級模式套用於 Canvas）
    if (boardShake > 0.002) {
      boardShake *= Math.pow(0.008, dt)
      if (!use3D) {
        const nowMs = performance.now()
        ctx.translate(Math.sin(nowMs * 0.062) * boardShake * 11, Math.cos(nowMs * 0.055) * boardShake * 9)
      }
    } else {
      boardShake = 0
    }

    ctx.clearRect(0, 0, W, H)

    if (!use3D) {
      // 2D 降級模式：繪製半透明黑底、格線、光束與平面寶石方塊
      ctx.fillStyle = inZone ? 'rgba(12, 18, 30, 0.82)' : 'rgba(5, 9, 18, 0.70)'
      ctx.fillRect(0, 0, W, H)
      const gridAlpha = 0.06 + (energy.bass || 0) * 0.08
      ctx.strokeStyle = inZone ? 'rgba(226, 232, 240, 0.16)' : ('rgba(148, 163, 184, ' + gridAlpha.toFixed(3) + ')')
      ctx.lineWidth = 1
      ctx.beginPath()
      for (let x = 1; x < COLS; x++) { ctx.moveTo(x * CELL, 0); ctx.lineTo(x * CELL, H) }
      for (let y = 1; y < ROWS; y++) { ctx.moveTo(0, y * CELL); ctx.lineTo(W, y * CELL) }
      ctx.stroke()

      for (let i = beams.length - 1; i >= 0; i--) {
        const b = beams[i]
        b.life -= dt
        if (b.life <= 0) { beams.splice(i, 1); continue }
        const grad = ctx.createLinearGradient(0, b.y1, 0, b.y2)
        grad.addColorStop(0, 'rgba(255,255,255,0)')
        grad.addColorStop(1, b.col)
        ctx.save()
        ctx.globalAlpha = (b.life / 0.24) * 0.36
        ctx.fillStyle = grad
        ctx.fillRect(b.x + 2, b.y1, CELL - 4, Math.max(0, b.y2 - b.y1))
        ctx.restore()
      }

      if (grid) {
        const dying = deathT >= 0
        const dt2 = dying ? 1.4 - deathT : 0
        for (let y = 0; y < ROWS; y++) {
          let fall = 0
          let alpha = 1
          if (dying) {
            fall = 16 * dt2 * dt2 * (0.35 + ((ROWS - y) / ROWS) * 1.3) * CELL
            alpha = Math.max(0, 1 - dt2 / 1.4)
          }
          if (fall > 0.5 || dying) {
            ctx.save()
            ctx.translate(0, fall)
            for (let x = 0; x < COLS; x++) {
              if (grid[y][x]) drawBlock(x, y, grid[y][x], alpha)
            }
            ctx.restore()
          } else {
            for (let x = 0; x < COLS; x++) {
              if (grid[y][x]) drawBlock(x, y, grid[y][x])
            }
          }
        }
      }

      if (cur && running) {
        if (tetPrefs.ghost) {
          const gy = ghostY()
          cur.m.forEach((r, dy) => r.forEach((v, dx) => {
            if (v && gy + dy >= 0) drawBlock(cur.x + dx, gy + dy, cur.c, 1, true)
          }))
        }
        cur.m.forEach((r, dy) => r.forEach((v, dx) => {
          if (v && cur.y + dy >= 0) drawBlock(cur.x + dx, cur.y + dy, cur.c, 1, false)
        }))
      }
    } else {
      // 3D 模式下仍遞減舊 beams 避免堆積
      if (beams.length) beams.length = 0
    }

    // 接地 Lock-Delay 細光條與剩餘重置點數（3D / 2D 共用）
    if (cur && running && !paused && collide(cur.m, cur.x, cur.y + 1)) {
      const ratio = Math.max(0, 1 - lockAcc / Math.max(0.05, currentLockDelay))
      ctx.save()
      ctx.fillStyle = 'rgba(15, 23, 42, 0.55)'
      ctx.fillRect(10, H - 10, W - 20, 4)
      ctx.fillStyle = ratio < 0.3 ? '#f87171' : '#38bdf8'
      ctx.fillRect(10, H - 10, (W - 20) * ratio, 4)
      const pipsLeft = Math.max(0, 15 - lockResets)
      for (let i = 0; i < 15; i++) {
        ctx.fillStyle = i < pipsLeft ? 'rgba(125,211,252,0.85)' : 'rgba(100,116,139,0.28)'
        ctx.fillRect(10 + i * 7, H - 15, 4, 2.5)
      }
      ctx.restore()
    }

    // 目標模式：頂部目標橫幅＋倒數＋進度
    if (goalMode && goalStage >= 1 && goalStage <= GOALS.length) {
      const g = GOALS[goalStage - 1]
      const prog = Math.min(1, goalProgress / g.target)
      ctx.save()
      ctx.fillStyle = 'rgba(8, 12, 24, 0.78)'
      ctx.fillRect(0, 0, W, 26)
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)'
      ctx.lineWidth = 1
      ctx.strokeRect(0.5, 0.5, W - 1, 25)
      ctx.fillStyle = '#e0f2fe'
      ctx.font = 'bold 11px monospace'
      ctx.textAlign = 'left'
      ctx.fillText('🎯 ' + goalStage + '/' + GOALS.length + ' ' + goalText(g), 8, 17)
      ctx.textAlign = 'right'
      const urgent = goalDeadline < 8
      if (urgent) ctx.globalAlpha = 0.55 + 0.45 * Math.sin(performance.now() * 0.014)
      ctx.fillStyle = urgent ? '#f87171' : '#7dd3fc'
      ctx.fillText(goalDeadline.toFixed(1) + 's', W - 8, 17)
      ctx.globalAlpha = 1
      ctx.fillStyle = 'rgba(56, 189, 248, 0.22)'
      ctx.fillRect(0, 22, W, 4)
      ctx.fillStyle = 'rgba(125, 211, 252, 0.92)'
      ctx.fillRect(0, 22, W * prog, 4)
      ctx.restore()
    }

    // 左側對戰垃圾行數值標籤（3D 電漿柱已在 boardRig 左側渲染）
    if (pendingGarbage.length > 0) {
      const totalG = pendingGarbage.reduce((acc, g) => acc + g.lines, 0)
      const minT = Math.max(0, Math.min(...pendingGarbage.map((g) => g.timer)))
      const barH = Math.min(H - 8, totalG * CELL)
      const pulse = minT < 0.9 ? (0.55 + 0.45 * Math.sin(performance.now() * 0.02)) : 0.85
      ctx.save()
      if (!use3D) {
        ctx.fillStyle = 'rgba(239, 68, 68, ' + pulse.toFixed(2) + ')'
        ctx.fillRect(0, H - barH, 6, barH)
      }
      ctx.fillStyle = 'rgba(15, 23, 42, 0.86)'
      ctx.fillRect(8, H - Math.max(22, barH), 54, 18)
      ctx.fillStyle = '#fca5a5'
      ctx.font = 'bold 10px monospace'
      ctx.textAlign = 'left'
      ctx.fillText('+' + totalG + ' ' + minT.toFixed(1) + 's', 11, H - Math.max(22, barH) + 13)
      ctx.restore()
    }

    // 消行白閃
    if (clearFlash > 0) {
      clearFlash = Math.max(0, clearFlash - dt)
      if (!(api.reducedMotion && api.reducedMotion())) {
        ctx.fillStyle = 'rgba(255,255,255,' + (clearFlash * (use3D ? 0.45 : 1.15)).toFixed(3) + ')'
        ctx.fillRect(0, 0, W, H)
      }
    }

    // 離屏發光精靈粒子＋核心光絲拖尾（零 shadowBlur，消行數百顆粒子維持滿幀）
    if (sparkCount > 0) {
      ctx.save()
      ctx.globalCompositeOperation = 'lighter'
      ctx.shadowBlur = 0
      ctx.lineCap = 'round'
      let i = 0
      while (i < sparkCount) {
        const s = sparkPool[i]
        s.life -= dt
        if (s.life <= 0) {
          const last = --sparkCount
          if (i < last) {
            const tmp = sparkPool[i]
            sparkPool[i] = sparkPool[last]
            sparkPool[last] = tmp
          }
          continue
        }
        const px = s.x
        const py = s.y
        s.x += s.vx * dt
        s.y += s.vy * dt
        s.vy += 280 * dt
        const alpha = Math.max(0, s.life / s.maxLife)
        const rad = Math.max(3.5, s.size * (use3D ? 1.8 : 2.3) * alpha)
        ctx.globalAlpha = alpha * (use3D ? 0.62 : 0.88)
        ctx.drawImage(getSparkSprite(s.col), s.x - rad, s.y - rad, rad * 2, rad * 2)
        ctx.strokeStyle = s.col
        ctx.lineWidth = Math.max(1.0, s.size * 0.35 * alpha)
        ctx.beginPath()
        ctx.moveTo(px, py)
        ctx.lineTo(s.x, s.y)
        ctx.stroke()
        i++
      }
      ctx.restore()
    }

    // Callout 橫幅（使用 showCallout 預繪離屏快取，零逐幀文字 shadowBlur）
    if (calloutAlpha > 0) {
      calloutAlpha = Math.max(0, calloutAlpha - dt * 0.85)
      ctx.save()
      const a = Math.min(1, calloutAlpha)
      ctx.globalAlpha = a
      const pop = calloutAlpha > 1.15 ? 1 + (calloutAlpha - 1.15) * 0.65 : 1
      ctx.translate(W / 2, H * 0.34)
      ctx.scale(pop, pop)
      ctx.drawImage(calloutCacheCv, -135, -29, 270, 65)
      ctx.restore()
    }

    // 待機／暫停／失敗警示橫幅（結算彈窗開啟時不重複遮擋）
    if (deathT > 0 && failBanner) {
      const elapsed = Math.max(0, deathDuration - deathT)
      const alpha = elapsed < 0.12 ? elapsed / 0.12 : Math.min(1, deathT / 0.55)
      const jx = (api.reducedMotion && api.reducedMotion()) ? 0 : Math.sin(performance.now() * 0.08) * (elapsed < 0.35 ? 3 : 0.6)
      ctx.save()
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha))
      ctx.translate(W / 2 + jx, H * 0.34)
      ctx.fillStyle = 'rgba(24, 6, 12, 0.78)'
      ctx.strokeStyle = 'rgba(255, 77, 109, 0.85)'
      ctx.lineWidth = 1.5
      ctx.fillRect(-W * 0.44, -26, W * 0.88, 54)
      ctx.strokeRect(-W * 0.44, -26, W * 0.88, 54)
      // 動態掃描線
      ctx.fillStyle = 'rgba(255, 77, 109, 0.18)'
      const scanY = -24 + ((performance.now() * 0.09) % 48)
      ctx.fillRect(-W * 0.44, scanY, W * 0.88, 3)
      ctx.font = '900 17px ui-monospace, SFMono-Regular, Menlo, monospace'
      ctx.textAlign = 'center'
      ctx.shadowColor = '#ff3355'
      ctx.shadowBlur = 16
      ctx.fillStyle = '#ffffff'
      ctx.fillText('⚡ ' + failBanner.title, 0, -2)
      ctx.font = '800 10.5px ui-monospace, SFMono-Regular, Menlo, monospace'
      ctx.fillStyle = '#fda4af'
      ctx.shadowBlur = 8
      ctx.fillText(failBanner.sub, 0, 16)
      ctx.restore()
    } else if (!running && !resultOpen && deathT < 0) {
      ctx.fillStyle = 'rgba(4, 7, 14, 0.45)'
      ctx.fillRect(0, 0, W, H)
      ctx.fillStyle = '#f8fafc'
      ctx.font = '900 18px ui-sans-serif, system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('TETRIS SYNESTHESIA', W / 2, H * 0.44)
      ctx.fillStyle = '#7dd3fc'
      ctx.font = '700 11px ui-sans-serif, system-ui, sans-serif'
      ctx.fillText('3D 實體方塊 · 4 大聯覺舞台', W / 2, H * 0.49)
      ctx.fillStyle = '#cbd5e1'
      ctx.font = '600 12px ui-sans-serif, system-ui, sans-serif'
      ctx.fillText('按「開始／重來」啟用音樂與舞台', W / 2, H * 0.55)
    } else if (paused) {
      ctx.fillStyle = 'rgba(4, 7, 14, 0.58)'
      ctx.fillRect(0, 0, W, H)
      ctx.fillStyle = '#fff'
      ctx.font = '900 22px ui-sans-serif, system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('PAUSED', W / 2, H / 2)
    }

    // 2D 降級模式的發光外框
    if (!use3D) {
      cv.style.boxShadow = inZone
        ? '0 0 28px rgba(255,255,255,0.45)'
        : wavePhase === 2
          ? ('0 0 ' + Math.round(20 + (energy.bass || 0) * 24) + 'px rgba(250,204,21,0.55)')
          : ('0 0 ' + Math.round(14 + (energy.bass || 0) * 20) + 'px ' + WORLDS[worldIdx].accent + '55')
    }

    ctx.restore()
  }

  // ── 主動畫迴圈（60fps）──
  function syncBgSize() {
    const rect = stageEl.getBoundingClientRect()
    if (rect.width > 10 && rect.height > 10) bg3d.resize(rect.width, rect.height)
  }
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncBgSize) : null
  if (ro) ro.observe(stageEl)
  syncBgSize()
  stageEl.addEventListener('pointermove', (e) => {
    const r = stageEl.getBoundingClientRect()
    if (r.width > 10 && r.height > 10) {
      bg3d.ptrX = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1))
      bg3d.ptrY = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1))
    }
  }, { passive: true })
  stageEl.addEventListener('pointerleave', () => {
    bg3d.ptrX = 0
    bg3d.ptrY = 0
  }, { passive: true })

  let gpTetPrev = { a: false, b: false, x: false, y: false, lb: false, rb: false, up: false, start: false, dir: 0 }
  let gpMoveNextAt = 0
  let gpSoftNextAt = 0
  function pollTetGamepad(ts) {
    const gp = api.readGamepad && api.readGamepad()
    if (!gp) {
      gpTetPrev.dir = 0
      gpTetPrev.start = false
      return
    }
    if (gp.start && !gpTetPrev.start && running) $('tet-pause')?.click()
    gpTetPrev.start = gp.start
    if (!running || paused || !cur) return
    const dir = (gp.dpadL || gp.lx < -0.45) ? -1 : (gp.dpadR || gp.lx > 0.45) ? 1 : 0
    if (dir !== 0) {
      if (dir !== gpTetPrev.dir) {
        moveX(dir)
        gpMoveNextAt = ts + tetPrefs.das
      } else if (ts >= gpMoveNextAt) {
        moveX(dir)
        gpMoveNextAt = ts + Math.max(10, tetPrefs.arr)
      }
    }
    gpTetPrev.dir = dir
    if (gp.dpadD || gp.ly > 0.5) {
      if (ts >= gpSoftNextAt) {
        softDrop()
        gpSoftNextAt = ts + tetPrefs.sdf
      }
    } else {
      gpSoftNextAt = 0
    }
    if (gp.a && !gpTetPrev.a) rotatePiece(1)
    if (gp.b && !gpTetPrev.b) rotatePiece(-1)
    if ((gp.x || gp.dpadU) && !(gpTetPrev.x || gpTetPrev.up)) hardDrop()
    if ((gp.lb || gp.rb) && !(gpTetPrev.lb || gpTetPrev.rb)) holdSwap()
    if ((gp.y || gp.rt > 0.5) && !gpTetPrev.y) enterZone()
    gpTetPrev.a = gp.a; gpTetPrev.b = gp.b; gpTetPrev.x = gp.x; gpTetPrev.up = gp.dpadU
    gpTetPrev.lb = gp.lb; gpTetPrev.rb = gp.rb; gpTetPrev.y = gp.y || gp.rt > 0.5
  }

  const eqCv = $('tet-eq-cv')
  const eqCtx = eqCv ? eqCv.getContext('2d') : null
  function drawEqBars(energy, nowSec) {
    if (!eqCtx || !eqCv) return
    const w = eqCv.width, h = eqCv.height
    eqCtx.clearRect(0, 0, w, h)
    const bars = 16
    const bw = 2.6
    const gap = (w - bars * bw) / (bars - 1)
    const fData = audio.playing && audio.freqData ? audio.freqData : null
    const acc = WORLDS[worldIdx].accent
    eqCtx.fillStyle = acc
    for (let i = 0; i < bars; i++) {
      let lvl = 0.14 + 0.12 * (0.5 + 0.5 * Math.sin(nowSec * 3.0 + i * 0.55))
      if (fData && !audio.isMuted()) {
        const bin = Math.min(fData.length - 1, Math.floor((i / bars) * (fData.length * 0.85)))
        lvl = Math.max(0.12, fData[bin] / 255)
      } else if (energy) {
        lvl = Math.max(lvl, (i < 5 ? energy.bass : i < 11 ? energy.mid : energy.high) * 0.85)
      }
      const bh = Math.max(2, Math.round(lvl * (h - 2)))
      eqCtx.globalAlpha = 0.45 + lvl * 0.55
      eqCtx.fillRect(i * (bw + gap), h - bh - 1, bw, bh)
    }
    eqCtx.globalAlpha = 1
  }

  function loop(ts) {
    requestAnimationFrame(loop)
    if (!lastTs) lastTs = ts
    const dt = Math.min(0.05, (ts - lastTs) / 1000)
    lastTs = ts

    const panelActive = $('p-tetris')?.classList.contains('active')
    if (!panelActive) return

    pollTetGamepad(ts)
    const energy = audio.sampleEnergy()

    if (running && !paused && cur) {
      if (hitPause > 0) {
        // 落地 hit-pause：整個模擬瞬間凍結（TE 的「衝擊幀」手感）
        hitPause = Math.max(0, hitPause - dt)
      } else {
      currentGrav += (targetGrav - currentGrav) * Math.min(1, dt * 4.5)
      if (inZone) {
        zoneTimer -= dt
        if (zoneTimer <= 0) exitZone()
      } else {
        dropAcc += dt
        while (dropAcc >= currentGrav) {
          dropAcc -= currentGrav
          if (!collide(cur.m, cur.x, cur.y + 1)) {
            cur.y++
            cur.lastRot = false
            lockAcc = 0
          } else {
            break
          }
        }
      }
      // 目標模式倒數（ZONE 時間停滯期間不扣，符合「時間停滯」主題）
      if (goalMode && goalStage >= 1 && goalStage <= GOALS.length && !inZone) {
        goalDeadline -= dt
        if (goalDeadline <= 0) {
          goalDeadline = 0
          goalFail()
        }
      }
      if (collide(cur.m, cur.x, cur.y + 1)) {
        lockAcc += dt
        if (lockAcc >= currentLockDelay) lockPiece()
      } else {
        lockAcc = 0
      }
      if (inZone && dom.zoneFill) {
        dom.zoneFill.style.transform = 'scaleX(' + Math.max(0, zoneTimer / ZONE_DURATION).toFixed(3) + ')'
      }
      if (!inZone && pendingGarbage.length > 0) {
        for (let i = pendingGarbage.length - 1; i >= 0; i--) {
          pendingGarbage[i].timer -= dt
          if (pendingGarbage[i].timer <= 0) {
            const g = pendingGarbage.splice(i, 1)[0]
            addGarbageLines(g.lines)
          }
        }
      }
      }
    }

    // game over 三幕式 3D 剛體崩解物理模擬（逐行短路 -> 拋射翻滾＆底座反彈 -> 結算彈窗）
    if (deathT > -1) {
      deathT -= dt
      if (deathT >= 0 && deathCells.length > 0) {
        const elapsed = Math.max(0, deathDuration - deathT)
        for (let i = 0; i < deathCells.length; i++) {
          const dc = deathCells[i]
          const localT = elapsed - dc.delay
          if (localT < 0) continue
          if (!dc.ignited) {
            dc.ignited = true
            bg3d.spawnShatter3D(dc.x, dc.y, TCOL[dc.c - 1] || '#ff4d6d', 2)
          }
          dc.x += dc.vx * dt
          dc.y += dc.vy * dt
          dc.z += dc.vz * dt
          dc.vy += 24 * dt // 重力向下（網格 y 往下為正）
          if (!dc.bounced && dc.y >= 19.15 && Math.abs(dc.x - 4.5) < 5.3 && dc.vy > 0) {
            dc.y = 19.15
            dc.vy = -Math.abs(dc.vy) * 0.42
            dc.vz += 2.0
            dc.bounced = true
            bg3d.spawnShatter3D(dc.x, 19.2, '#ff6b6b', 2)
          }
          dc.rx += dc.vrx * dt
          dc.ry += dc.vry * dt
          dc.rz += dc.vrz * dt
        }
      }
      if (deathT < 0 && pendingResultPayload) {
        failBanner = null
        openResultModal(pendingResultPayload.title, pendingResultPayload.isWin)
      }
      if (deathT < -1) deathT = -1
    }

    // 自動節能與動態解析度縮放：優先平滑調整 renderScale 維持 60fps 高特效，極端低 FPS 才降節能
    fpsWin += dt
    fpsCnt++
    if (fpsWin >= 2) {
      const curFps = fpsCnt / fpsWin
      bg3d.adjustQualityScale(curFps)
      autoDowngradeIfLow(curFps)
      fpsWin = 0
      fpsCnt = 0
    }

    // 計算頂部危險警戒（最高堆疊 >= 15 行）
    let topDanger = false
    if (grid) {
      for (let y = 0; y < 5; y++) {
        if (grid[y].some((v) => v > 0 && v !== 9)) { topDanger = true; break }
      }
    }
    const boardState = {
      boardRev,
      grid,
      cur,
      running,
      ghostOn: tetPrefs.ghost && running && !paused,
      ghostRow: cur ? ghostY() : 0,
      deathVal: deathT,
      deathDur: deathDuration,
      deathList: deathCells,
      pendingList: pendingGarbage,
      danger: topDanger,
    }
    const reduced = Boolean(api.reducedMotion && api.reducedMotion())
    const nowSec = ts / 1000
    if (dom.wingL && dom.wingR) {
      if (window.innerWidth >= 781 && bg3d.ready && !reduced) {
        const yDeg = Math.round(Math.max(-5.5, Math.min(5.5, ((bg3d.boardYaw + bg3d.camKickYaw) * 180 / Math.PI) * 0.42)) * 20) / 20
        const pDeg = Math.round(Math.max(-4.0, Math.min(4.0, -((bg3d.boardPitch - 0.056 + bg3d.camKickPitch) * 180 / Math.PI) * 0.38)) * 20) / 20
        const recPx = Math.round(bg3d.recoilY * 2.2 * 5) / 5
        const wKey = yDeg + ':' + pDeg + ':' + recPx
        if (wKey !== _lastWingKey) {
          _lastWingKey = wKey
          dom.wingL.style.transform = 'rotateY(' + (7.5 + yDeg) + 'deg) rotateX(' + pDeg + 'deg) translateY(' + recPx + 'px)'
          dom.wingR.style.transform = 'rotateY(' + (-7.5 + yDeg) + 'deg) rotateX(' + pDeg + 'deg) translateY(' + recPx + 'px)'
        }
      } else if (_lastWingKey !== 'reset') {
        _lastWingKey = 'reset'
        dom.wingL.style.transform = ''
        dom.wingR.style.transform = ''
      }
    }
    if (Math.abs(score - displayScore) > 0.5) {
      const k = reduced ? 1 : Math.min(1, dt * 11)
      displayScore += (score - displayScore) * k
      if (Math.abs(score - displayScore) <= 1.2) displayScore = score
      if (dom.sc) dom.sc.textContent = Math.round(displayScore).toLocaleString()
    }
    const stemLvls = audio.getStemLevels(nowSec)
    for (let i = 0; i < 4; i++) {
      const bar = dom.stBars[i]
      if (bar) {
        const sVal = Math.round(stemLvls[i] * 200) / 200
        if (bar._lastS !== sVal) {
          bar._lastS = sVal
          bar.style.transform = 'scaleX(' + sVal.toFixed(3) + ')'
        }
      }
    }
    drawEqBars(energy, nowSec)
    if (inZone && dom.zoneProg) {
      const zPctLive = Math.max(0, Math.round((zoneTimer / ZONE_DURATION) * 100))
      dom.zoneProg.setAttribute('value', String(zPctLive))
      dom.zoneProg.style.setProperty('--zone-val', String(zPctLive))
    }

    const previewState = { running, hasEnded, holdPiece, holdUsed, nextQueue }
    bg3d.render(nowSec, dt, energy, inZone, deathT >= 0 ? 0.15 : bgWaveSpeed, boardState, previewState)
    renderBoard(dt, energy)
  }
  requestAnimationFrame(loop)

  // ── UI 與輸入控制（DAS/ARR 鍵盤 + 手機觸控手勢 + 按鈕）──
  if ($('tet-start')) $('tet-start').onclick = (e) => { e.currentTarget?.blur?.(); startGame() }
  if ($('tet-pause')) $('tet-pause').onclick = (e) => {
    e.currentTarget?.blur?.()
    if (!running) return
    paused = !paused
    $('tet-pause').textContent = paused ? '繼續' : '暫停'
    if (paused) audio.stopMusic()
    else audio.startMusic()
  }
  if ($('tet-zone-btn')) $('tet-zone-btn').onclick = (e) => { e.currentTarget?.blur?.(); enterZone() }
  if ($('tet-goalmode')) $('tet-goalmode').onclick = (e) => {
    e.currentTarget?.blur?.()
    const on = !goalMode
    setGoalMode(on)
    if (on && !running) startGame()
    else if (!on) showCallout('目標模式已關閉')
  }
  if ($('tet-daily')) $('tet-daily').onclick = (e) => {
    e.currentTarget?.blur?.()
    setDailyMode(!dailyMode)
  }
  function syncTetPrefsUi() {
    if ($('tet-fx-btn')) $('tet-fx-btn').textContent = bg3d.highQuality ? '✨ 高畫質' : '⚡ 節能'
    if ($('tet-mute-btn')) $('tet-mute-btn').textContent = audio.muted ? '🔇 靜音' : '🔊 音樂'
    if ($('tet-das')) $('tet-das').value = String(tetPrefs.das)
    if ($('tet-das-v')) $('tet-das-v').textContent = tetPrefs.das + 'ms'
    if ($('tet-arr')) $('tet-arr').value = String(tetPrefs.arr)
    if ($('tet-arr-v')) $('tet-arr-v').textContent = tetPrefs.arr + 'ms'
    if ($('tet-sdf')) $('tet-sdf').value = String(tetPrefs.sdf)
    if ($('tet-sdf-v')) $('tet-sdf-v').textContent = tetPrefs.sdf + 'ms'
    if ($('tet-ghost-btn')) {
      $('tet-ghost-btn').textContent = tetPrefs.ghost ? '👻 Ghost：開' : '👻 Ghost：關'
      $('tet-ghost-btn').classList.toggle('pri', tetPrefs.ghost)
    }
    if ($('tet-vol')) $('tet-vol').value = String(Math.round(tetPrefs.vol * 100))
    if ($('tet-vol-v')) $('tet-vol-v').textContent = Math.round(tetPrefs.vol * 100) + '%'
  }
  worldIdx = tetPrefs.worldIdx
  bg3d.setWorld(worldIdx)
  bg3d.highQuality = tetPrefs.highQuality
  audio.setMuted(tetPrefs.muted)
  audio.setGlobalMuted(Boolean(api.sfxOn && !api.sfxOn()))
  if (api.onSfxChange) api.onSfxChange((on) => audio.setGlobalMuted(!on))
  audio.setVolume(tetPrefs.vol)
  syncTetPrefsUi()

  if ($('tet-world-btn')) $('tet-world-btn').onclick = (e) => {
    e.currentTarget?.blur?.()
    worldIdx = (worldIdx + 1) % WORLDS.length
    tetPrefs.worldIdx = worldIdx
    saveTetPrefs()
    bg3d.setWorld(worldIdx)
    updateHud()
    showCallout('STAGE: ' + WORLDS[worldIdx].name)
  }
  if ($('tet-fx-btn')) $('tet-fx-btn').onclick = (e) => {
    e.currentTarget?.blur?.()
    bg3d.highQuality = !bg3d.highQuality
    tetPrefs.highQuality = bg3d.highQuality
    saveTetPrefs()
    syncTetPrefsUi()
  }
  if ($('tet-mute-btn')) $('tet-mute-btn').onclick = (e) => {
    e.currentTarget?.blur?.()
    audio.setMuted(!audio.muted)
    tetPrefs.muted = audio.muted
    saveTetPrefs()
    syncTetPrefsUi()
  }
  if ($('tet-cfg-btn')) $('tet-cfg-btn').onclick = (e) => {
    e.currentTarget?.blur?.()
    const bar = $('tet-cfg-bar')
    if (bar) {
      bar.classList.toggle('hidden')
      e.currentTarget.classList.toggle('pri', !bar.classList.contains('hidden'))
    }
  }
  if ($('tet-das')) $('tet-das').oninput = (e) => {
    tetPrefs.das = Math.max(70, Math.min(220, Number(e.target.value) || 135))
    saveTetPrefs(); syncTetPrefsUi()
  }
  if ($('tet-arr')) $('tet-arr').oninput = (e) => {
    tetPrefs.arr = Math.max(0, Math.min(80, Number(e.target.value) || 0))
    saveTetPrefs(); syncTetPrefsUi()
  }
  if ($('tet-sdf')) $('tet-sdf').oninput = (e) => {
    tetPrefs.sdf = Math.max(15, Math.min(80, Number(e.target.value) || 45))
    saveTetPrefs(); syncTetPrefsUi()
  }
  if ($('tet-preset')) $('tet-preset').onchange = (e) => {
    const [d, a] = String(e.target.value).split(',').map(Number)
    if (!Number.isFinite(d) || !Number.isFinite(a)) return
    tetPrefs.das = Math.max(70, Math.min(220, d))
    tetPrefs.arr = Math.max(0, Math.min(80, a))
    saveTetPrefs(); syncTetPrefsUi()
    if (e.target && 'value' in e.target) e.target.value = ''
  }
  if ($('tet-ghost-btn')) $('tet-ghost-btn').onclick = (e) => {
    e.currentTarget?.blur?.()
    tetPrefs.ghost = !tetPrefs.ghost
    saveTetPrefs(); syncTetPrefsUi()
  }
  if ($('tet-vol')) $('tet-vol').oninput = (e) => {
    tetPrefs.vol = Math.max(0, Math.min(1, Number(e.target.value) / 100))
    audio.setVolume(tetPrefs.vol)
    saveTetPrefs(); syncTetPrefsUi()
  }
  if ($('tet-load-btn') && $('tet-file-in')) {
    $('tet-load-btn').onclick = () => $('tet-file-in').click()
    $('tet-file-in').onchange = async (e) => {
      const res = await audio.loadFromFileList(e.target.files)
      if (res.ok) {
        updateAudioLabel()
        api.toast('已載入 ' + res.count + ' 軌音檔（' + res.name + '）！')
      } else {
        api.toast('未找到支援的音訊檔（mp3 / wav / ogg / m4a）')
      }
    }
  }

  // 觸控按鈕綁定
  const resetters = []
  function bindTetButton(id, fn, repeatMs) {
    const el = $(id)
    if (!el) return
    let timer = null
    const stop = () => { if (timer) { clearInterval(timer); timer = null }; el.classList.remove('held') }
    resetters.push(stop)
    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      e.preventDefault()
      try { el.setPointerCapture(e.pointerId) } catch {}
      stop(); el.classList.add('held'); fn()
      if (repeatMs) timer = setInterval(fn, repeatMs)
      if (navigator.vibrate) navigator.vibrate(6)
    })
    const up = (e) => { e.preventDefault(); stop() }
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    el.addEventListener('lostpointercapture', stop)
    el.addEventListener('contextmenu', (e) => e.preventDefault())
    el.addEventListener('click', (e) => { if (e.detail === 0) fn() })
  }
  bindTetButton('t-l', () => moveX(-1), 85)
  bindTetButton('t-r', () => moveX(1), 85)
  bindTetButton('t-soft', softDrop, 55)
  bindTetButton('t-rot', () => rotatePiece(1), 0)
  bindTetButton('t-ccw', () => rotatePiece(-1), 0)
  bindTetButton('t-rot180', () => rotatePiece(2), 0)
  bindTetButton('t-hard', hardDrop, 0)
  bindTetButton('t-hold', holdSwap, 0)
  if ($('tet-hold-box')) $('tet-hold-box').onclick = (e) => { e.currentTarget?.blur?.(); holdSwap() }
  document.querySelectorAll('.tet-stem-ch[data-stem]').forEach((btn) => {
    btn.onclick = (e) => {
      e.currentTarget?.blur?.()
      const idx = Number(btn.dataset.stem)
      const on = audio.toggleUserStem(idx)
      btn.classList.toggle('muted', !on)
      const lbl = $('tet-st-lbl-' + idx)
      if (lbl) lbl.textContent = on ? 'ON' : 'MUTE'
      audio.playSfx(on ? 'rotate' : 'move', idx)
    }
  })
  function flashKbd(kId) {
    const els = document.querySelectorAll('.tet-audio-bar kbd[data-k="' + kId + '"]')
    els.forEach((el) => {
      el.classList.add('kbd-hit')
      clearTimeout(el._hitT)
      el._hitT = setTimeout(() => el.classList.remove('kbd-hit'), 150)
    })
  }
  if ($('tet-res-retry')) $('tet-res-retry').onclick = (e) => { e.currentTarget?.blur?.(); closeResultModal(); startGame() }
  if ($('tet-res-close')) $('tet-res-close').onclick = (e) => { e.currentTarget?.blur?.(); closeResultModal() }

  // 棋盤手勢：左右拖曳、下滑慢落、上滑 Hard Drop、點擊旋轉
  ;(() => {
    let drag = null
    const cancel = () => { drag = null }
    resetters.push(cancel)
    cv.addEventListener('pointerdown', (e) => {
      if (!$('p-tetris')?.classList.contains('active')) return
      e.preventDefault()
      try { cv.setPointerCapture(e.pointerId) } catch {}
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), did: false }
    })
    cv.addEventListener('pointermove', (e) => {
      if (!drag || drag.id !== e.pointerId) return
      e.preventDefault()
      const dx = e.clientX - drag.x
      const dy = e.clientY - drag.y
      if (Math.abs(dx) >= 24 && Math.abs(dx) >= Math.abs(dy) * 0.8) {
        const steps = Math.trunc(dx / 24)
        for (let i = 0; i < Math.abs(steps); i++) moveX(steps > 0 ? 1 : -1)
        drag.x += steps * 24
        drag.did = true
      } else if (dy >= 26 && Math.abs(dy) > Math.abs(dx) * 1.1) {
        const steps = Math.trunc(dy / 26)
        for (let i = 0; i < steps; i++) softDrop()
        drag.y += steps * 26
        drag.did = true
      }
    })
    const end = (e) => {
      if (!drag || drag.id !== e.pointerId) return
      const d = drag; drag = null
      if (e.type === 'pointercancel') return
      const totalX = e.clientX - d.sx
      const totalY = e.clientY - d.sy
      if (!d.did && performance.now() - d.t < 320 && Math.hypot(totalX, totalY) < 14) rotatePiece(1)
      else if (!d.did && totalY < -44 && Math.abs(totalY) > Math.abs(totalX) * 1.2) hardDrop()
    }
    cv.addEventListener('pointerup', end)
    cv.addEventListener('pointercancel', end)
    cv.addEventListener('lostpointercapture', cancel)
    cv.addEventListener('contextmenu', (e) => e.preventDefault())
  })()

  // 鍵盤 DAS/ARR 控制
  const keysHeld = new Set()
  let dasTimer = null
  let arrTimer = null
  let softTimer = null
  function clearMoveRepeat() {
    if (dasTimer) { clearTimeout(dasTimer); dasTimer = null }
    if (arrTimer) { clearInterval(arrTimer); arrTimer = null }
  }
  function clearSoftRepeat() {
    if (softTimer) { clearInterval(softTimer); softTimer = null }
  }
  window.addEventListener('blur', () => { keysHeld.clear(); clearMoveRepeat(); clearSoftRepeat(); resetters.forEach((f) => f()) })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && running && !paused) {
      paused = true
      if ($('tet-pause')) $('tet-pause').textContent = '繼續'
      audio.stopMusic()
    }
  })

  // ── 全螢幕：優先原生 Fullscreen API，不支援（如 iPhone Safari / 部分 WebView）時退回 CSS 偽全螢幕 ──
  function fsElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null
  }
  function isTetFs() {
    return !!$('p-tetris')?.classList.contains('tet-fs')
  }
  const applyFsState = (on) => {
    const panel = dom.panel
    if (!panel) return
    panel.classList.toggle('tet-fs', on)
    document.body.classList.toggle('tet-fs-lock', on)
    const btn = $('tet-fs-btn')
    if (btn) btn.textContent = on ? '⛶ 離開全螢幕' : '⛶ 全螢幕'
    if (typeof bg3d.measureLayout === 'function') bg3d.measureLayout()
    requestAnimationFrame(syncBgSize)
  }
  async function toggleFullscreen() {
    const panel = $('p-tetris')
    if (!panel) return
    if (isTetFs()) {
      if (fsElement()) {
        try { await (document.exitFullscreen || document.webkitExitFullscreen).call(document) } catch {}
      }
      applyFsState(false)
      return
    }
    applyFsState(true)
    const req = panel.requestFullscreen || panel.webkitRequestFullscreen
    if (req) {
      try {
        await req.call(panel, { navigationUI: 'hide' })
        try { await screen.orientation?.lock?.('portrait') } catch {}
      } catch {}
    }
  }
  const onFsChange = () => { if (!fsElement() && isTetFs()) applyFsState(false) }
  document.addEventListener('fullscreenchange', onFsChange)
  document.addEventListener('webkitfullscreenchange', onFsChange)
  $('tet-fs-btn')?.addEventListener('click', () => { toggleFullscreen() })
  addEventListener('keydown', (e) => {
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return
    if (!$('p-tetris')?.classList.contains('active')) return
    if ((e.key === 'f' || e.key === 'F') && !e.repeat) { e.preventDefault(); toggleFullscreen() }
    else if (e.key === 'Escape' && isTetFs() && !fsElement()) applyFsState(false)
  })

  addEventListener('keydown', (e) => {
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return
    if (!$('p-tetris')?.classList.contains('active') || !running) return
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      flashKbd('move')
      if (keysHeld.has(e.key)) return
      keysHeld.add(e.key)
      const dir = e.key === 'ArrowLeft' ? -1 : 1
      moveX(dir)
      clearMoveRepeat()
      dasTimer = setTimeout(() => {
        arrTimer = setInterval(() => moveX(dir), Math.max(10, tetPrefs.arr))
      }, tetPrefs.das)
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      flashKbd('soft')
      if (keysHeld.has('ArrowDown')) return
      keysHeld.add('ArrowDown')
      softDrop()
      clearSoftRepeat()
      softTimer = setInterval(softDrop, tetPrefs.sdf)
    } else if (e.repeat) {
      return
    } else if (e.key === 'ArrowUp' || e.key === 'x' || e.key === 'X') { e.preventDefault(); flashKbd('rot'); rotatePiece(1) }
    else if (e.key === 'z' || e.key === 'Z') { e.preventDefault(); flashKbd('rot'); rotatePiece(-1) }
    else if (e.key === 'a' || e.key === 'A') { e.preventDefault(); flashKbd('rot'); rotatePiece(2) }
    else if (e.key === ' ') { e.preventDefault(); flashKbd('hard'); hardDrop() }
    else if (e.key === 'c' || e.key === 'C') { flashKbd('hold'); holdSwap() }
    else if (e.key === 'e' || e.key === 'E' || e.key === 'Shift') { flashKbd('zone'); enterZone() }
    else if (e.key === 'p' || e.key === 'P') $('tet-pause')?.click()
  })
  addEventListener('keyup', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      keysHeld.delete(e.key)
      clearMoveRepeat()
    } else if (e.key === 'ArrowDown') {
      keysHeld.delete('ArrowDown')
      clearSoftRepeat()
    }
  })

  // ── 接收多人對戰垃圾行與狀態同步 ──
  window.__TETRIS_ON_STATE__ = (te, meUid) => {
    if (!te) return
    if (te.mode === 'versus' && te.lastGarbage && te.lastGarbage.fromUid !== meUid && running && !paused) {
      pendingGarbage.push({ lines: te.lastGarbage.lines, timer: 2.6, fromName: te.lastGarbage.fromName })
      api.toast('⚔️ ' + te.lastGarbage.fromName + ' 來襲 ' + te.lastGarbage.lines + ' 行（2.6s 後落下，消行可抵銷！）')
    }
  }

  // QA／除錯用狀態快照（headless 截圖、自動測試）
  window.__TETRIS_DEBUG__ = () => ({
    running,
    paused,
    score,
    lines,
    level,
    zoneMeter,
    inZone,
    combo,
    b2b,
    tSpins: stats.tSpins,
    tetrises: stats.tetrises,
    perfectClears: stats.perfectClears,
    lastClear: lastClearLabel,
    board3d: bg3d.ready,
    worldIdx,
    worldId: WORLDS[worldIdx].id,
    cameraFov: bg3d.camera ? bg3d.camera.fov : 0,
    boardYaw: Math.round((bg3d.boardYaw || 0) * 1000) / 1000,
    boardPitch: Math.round((bg3d.boardPitch || 0) * 1000) / 1000,
    resultOpen,
    cur: cur ? { i: cur.i, x: cur.x, y: cur.y, rot: cur.rot, lastRot: Boolean(cur.lastRot) } : null,
    stackRows: grid ? grid.filter((r) => r.some((v) => v > 0)).length : -1,
    das: tetPrefs.das,
    arr: tetPrefs.arr,
    goalMode,
    goalStage,
    goalDeadline: Math.round(goalDeadline * 10) / 10,
    goalProgress,
    goalWon,
    dailyMode,
    dailyLabel: todayLabel(),
    deathT: Math.round(deathT * 100) / 100,
    highQuality: bg3d.highQuality,
  })

  // QA 用 3D / T-Spin / 結算確定性輔助
  window.__TETRIS_QA__ = {
    setWorld: (idx) => {
      worldIdx = ((Number(idx) || 0) % WORLDS.length + WORLDS.length) % WORLDS.length
      bg3d.setWorld(worldIdx)
      updateHud()
      return WORLDS[worldIdx].id
    },
    seedDemoStack: () => {
      if (!running) startGame()
      grid = Array.from({ length: ROWS }, () => Array(COLS).fill(0))
      const rows = [
        [6,6,5,5,4,4,0,3,3,2],
        [6,1,1,1,1,4,0,3,2,2],
        [7,7,5,0,0,0,0,3,3,4],
        [7,6,5,5,2,2,0,1,1,1],
        [7,6,6,3,3,2,2,0,5,5],
        [4,4,3,3,7,7,6,6,0,5],
        [0,4,4,2,2,7,6,6,5,5],
        [2,2,0,0,0,1,1,1,1,3],
      ]
      for (let i = 0; i < rows.length; i++) grid[ROWS - 1 - i] = rows[i].slice()
      boardRev++
      zoneMeter = 100
      lines = Math.max(lines, 14)
      score = Math.max(score, 4850)
      combo = 2
      b2b = 1
      syncWaveProgression(false)
      updateHud()
      return 'seeded'
    },
    triggerTSpinDouble: () => {
      if (!running) startGame()
      grid = Array.from({ length: ROWS }, () => Array(COLS).fill(0))
      grid[19] = [6,6,6,0,7,7,5,5,4,4]
      grid[18] = [6,2,0,0,0,7,5,5,4,4]
      grid[17] = [3,3,0,0,7,7,2,2,1,1]
      boardRev++
      // 放一個 T 方塊準備旋轉卡入
      cur = { i: 2, m: rotateMatrix(SHAPES[2], 1), c: 3, x: 2, y: 17, rot: 1, lastRot: true, lastKick: 0 }
      rotatePiece(1) // 轉成 2 (朝下卡入 3-corner)
      cur.lastRot = true
      cur.lastKick = 0
      lockPiece()
      return { tSpins: stats.tSpins, b2b, lastClear: lastClearLabel }
    },
    triggerZone: () => {
      zoneMeter = 100
      enterZone()
      return inZone
    },
    triggerGameOver: (remainSec = 2.25) => {
      if (!running) {
        startGame()
        window.__TETRIS_QA__.seedDemoStack()
      }
      triggerFailureCollapse('⚡ SYNESTHESIA OVER', 'MATRIX OVERLOAD', '聯覺崩解 // TOP-OUT', cur)
      if (typeof remainSec === 'number' && remainSec >= 0 && remainSec < deathDuration) {
        deathT = remainSec
      }
      return 'collapsing'
    },
  }

  // QA 用目標模式測試輔助（跳過實際消行直接驗收/倒數歸零）
  window.__TETRIS_GOAL_TEST__ = {
    // 一路打到當前目標完成（tetris×2 目標需要多次）
    advance: () => {
      if (goalStage < 1 || goalStage > GOALS.length) return 'not-in-goal'
      const before = goalStage
      for (let k = 0; k < 6 && goalStage === before; k++) bumpGoal(101)
      return goalStage === 0 ? 'won' : 'stage-' + goalStage
    },
    setDeadline: (s) => { goalDeadline = Math.max(0, Number(s) || 0); updateHud() },
  }

  // QA 用每日挑戰測試輔助（固定 seed 的出題序列）
  window.__TETRIS_DAILY_TEST__ = {
    on: () => dailyMode,
    seed: () => todaySeed(),
    // 從固定 seed 重算前 n 個出題（不影響實際棋盤）
    sequence: (n) => dailySequence(Number(n) || 14).join(''),
    // 實際已發出的當前方塊＋ NEXT 隊列（用於比對確定性）
    dealt: () => {
      const d = [cur ? cur.i : -1]
      for (let i = 0; i < nextQueue.length; i++) d.push(nextQueue[i])
      return d.join('')
    },
  }

  // QA 用打磨功能測試輔助（自動節能的確定性測試）
  window.__TETRIS_POLISH_TEST__ = {
    // 模擬一個「FPS 偏低」的 2 秒窗
    tick: (fps) => autoDowngradeIfLow(Number(fps) || 0),
  }

  updateHud()
  updateAudioLabel()
})()
`
