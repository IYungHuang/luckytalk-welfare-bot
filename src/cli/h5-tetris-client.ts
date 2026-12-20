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
    { id: 'biolume', name: '深海星塵', sub: 'THE DEEP BIOLUME', bg: 0x030816, c1: 0x06b6d4, c2: 0x3b82f6, accent: '#22d3ee' },
    { id: 'sunset',  name: '日落霓虹', sub: 'SUNSET NYLON',     bg: 0x13061a, c1: 0xf97316, c2: 0xec4899, accent: '#fb923c' },
    { id: 'aurora',  name: '極光星雲', sub: 'AURORA COSMOS',    bg: 0x041214, c1: 0x10b981, c2: 0xa855f7, accent: '#34d399' },
    { id: 'quantum', name: '量子核心', sub: 'QUANTUM CORE',     bg: 0x090818, c1: 0xfacc15, c2: 0x38bdf8, accent: '#facc15' },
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
      for (let i = 0; i < 4; i++) {
        if (this.stemGains[i]) {
          this.stemGains[i].gain.setTargetAtTime(targets[i], now, 0.45)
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
      if (s % 8 === 4) {
        // Snare noise burst
        const len = Math.floor(ctx.sampleRate * 0.11)
        const buf = ctx.createBuffer(1, len, ctx.sampleRate)
        const data = buf.getChannelData(0)
        for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.35))
        const src = ctx.createBufferSource()
        src.buffer = buf
        const hp = ctx.createBiquadFilter()
        hp.type = 'highpass'; hp.frequency.value = 1200
        const g = ctx.createGain()
        g.gain.setValueAtTime(0.32, now)
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.11)
        src.connect(hp); hp.connect(g); g.connect(this.stemGains[0])
        src.start(now)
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
        const t = now + delay
        const len = Math.max(64, Math.floor(ctx.sampleRate * dur))
        const buf = ctx.createBuffer(1, len, ctx.sampleRate)
        const data = buf.getChannelData(0)
        for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.38))
        const src = ctx.createBufferSource()
        src.buffer = buf
        const bp = ctx.createBiquadFilter()
        bp.type = 'bandpass'; bp.frequency.value = centerHz; bp.Q.value = q
        const g = ctx.createGain()
        g.gain.setValueAtTime(vol, t)
        g.gain.exponentialRampToValueAtTime(0.001, t + dur)
        src.connect(bp); bp.connect(g); g.connect(this.sfxGain)
        src.start(t)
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
        playAirNoise(750, 0.8, 0.5, 0.34)
        playSoftTap(392.00, 0.4, 0.30)
        playSoftTap(261.63, 0.5, 0.30, 0.14)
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

  // ── Three.js 3D 聯覺舞台（GLSL 天穹＋柔光散景粒子＋4大專屬場景＋HDR Bloom＋色散後製）──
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
      this.shockwaves = []
      if (!THREE) return
      try {
        this.initThree()
        this.ready = true
      } catch {
        this.enabled = false
      }
    }

    initThree() {
      const r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance', alpha: false })
      r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75))
      r.outputColorSpace = THREE.SRGBColorSpace
      this.renderer = r

      this.scene = new THREE.Scene()
      this.scene.fog = new THREE.FogExp2(WORLDS[0].bg, 0.022)
      this.camera = new THREE.PerspectiveCamera(56, 16 / 9, 0.1, 180)
      this.camera.position.set(0, 1.4, 13.5)

      // 1. 動態大氣天穹（GLSL 漸層＋極光／水波光影）
      const skyGeo = new THREE.SphereGeometry(85, 32, 24)
      this.skyMat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uBass: { value: 0 },
          uCol1: { value: new THREE.Color(WORLDS[0].c1) },
          uCol2: { value: new THREE.Color(WORLDS[0].c2) },
          uBg: { value: new THREE.Color(WORLDS[0].bg) },
        },
        vertexShader: 'varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: [
          'uniform float uTime; uniform float uBass; uniform vec3 uCol1; uniform vec3 uCol2; uniform vec3 uBg; varying vec3 vPos;',
          'void main(){',
          '  vec3 d = normalize(vPos);',
          '  float h = clamp(d.y * 0.5 + 0.5, 0.0, 1.0);',
          '  float wave = sin(d.x * 5.0 + uTime * 0.6) * cos(d.z * 4.0 - uTime * 0.4) * 0.5 + 0.5;',
          '  vec3 sky = mix(uBg * 0.6, mix(uCol2, uCol1, wave) * (0.22 + uBass * 0.25), pow(1.0 - abs(d.y), 2.2));',
          '  sky += uCol1 * smoothstep(0.55, 1.0, h) * 0.08;',
          '  gl_FragColor = vec4(sky, 1.0);',
          '}',
        ].join('\n'),
      })
      this.scene.add(new THREE.Mesh(skyGeo, this.skyMat))

      // 2. 柔光散景粒子星海（2,600 顆圓形發光 Bokeh 粒子）
      const pCount = 2600
      const pPos = new Float32Array(pCount * 3)
      const pAttr = new Float32Array(pCount * 3) // [seed, size, colorMix]
      for (let i = 0; i < pCount; i++) {
        pPos[i * 3] = (Math.random() - 0.5) * 44
        pPos[i * 3 + 1] = (Math.random() - 0.5) * 30
        pPos[i * 3 + 2] = (Math.random() - 0.5) * 44 - 6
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
          uCol1: { value: new THREE.Color(WORLDS[0].c1) },
          uCol2: { value: new THREE.Color(WORLDS[0].c2) },
        },
        vertexShader: [
          'attribute vec3 aMeta; uniform float uTime; uniform float uBass; uniform float uPulse;',
          'varying float vMix; varying float vTwinkle;',
          'void main(){',
          '  vMix = aMeta.z;',
          '  vTwinkle = 0.55 + 0.45 * sin(uTime * 2.4 + aMeta.x * 3.0);',
          '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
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
          '  vec3 col = mix(uCol1, uCol2, vMix) * (1.1 + glow * 0.5);',
          '  gl_FragColor = vec4(col, glow * vTwinkle * 0.82);',
          '}',
        ].join('\n'),
      })
      this.particles = new THREE.Points(pGeo, this.pMat)
      this.scene.add(this.particles)

      // 3. 透視起伏地形網格（帶有距離衰減的發光線框）
      const gridGeo = new THREE.PlaneGeometry(58, 58, 44, 44)
      gridGeo.rotateX(-Math.PI / 2)
      this.gridMat = new THREE.MeshBasicMaterial({
        color: WORLDS[0].c2,
        wireframe: true,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
      })
      this.gridMesh = new THREE.Mesh(gridGeo, this.gridMat)
      this.gridMesh.position.set(0, -6.2, -10)
      this.scene.add(this.gridMesh)

      // 4. 場景專屬主視覺群組
      // 4a. [深海星塵] 發光水母群（半透明傘帽＋延遲波浪律動觸手）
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
            '  float fres = pow(1.0 - abs(dot(normalize(vNorm), normalize(vView))), 2.1);',
            '  float coreGlow = smoothstep(0.55, 0.0, vFrac) * 0.12;',
            '  float skirtFade = smoothstep(1.0, 0.68, vFrac);',
            '  float alpha = (0.04 + fres * (0.34 + uGlow * 0.3) + coreGlow * (1.0 + uGlow * 2.5)) * skirtFade;',
            '  vec3 col = mix(uCol, vec3(0.75, 0.96, 1.0), fres * 0.55 + coreGlow + uGlow * 0.2);',
            '  gl_FragColor = vec4(col, alpha);',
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
        // 左右兩側開放水域各放 3 隻（避開中央棋盤與資訊面板），深處放 2 隻遠景
        const spots = [
          [-8.6,  1.6,  1.2, 0.92],
          [ 8.8,  1.8,  0.8, 0.88],
          [-10.4, -1.6, -1.4, 0.78],
          [ 10.2, -1.4, -1.8, 0.82],
          [-7.6, -2.5, -4.2, 0.68],
          [ 8.0,  2.8, -4.5, 0.66],
          [-4.8,  2.2, -10.5, 0.58],
          [ 5.2, -1.8, -11.5, 0.56],
        ]
        const [jx, jy, jz, js] = spots[i]
        jg.position.set(jx, jy, jz)
        jg.scale.setScalar(js)
        this.biolumeGroup.add(jg)
        this.jellies.push({ group: jg, baseY: jg.position.y, phase: i * 1.15, bellMat, tentMats })
      }
      this.scene.add(this.biolumeGroup)

      // 4b. [日落霓虹] 復古掃描線落日＋32 根對稱音頻頻譜光柱
      this.sunsetGroup = new THREE.Group()
      const sunGeo = new THREE.CircleGeometry(6.8, 64)
      this.sunMat = new THREE.ShaderMaterial({
        transparent: true,
        blending: THREE.AdditiveBlending,
        uniforms: { uTime: { value: 0 }, uBass: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: [
          'uniform float uTime; uniform float uBass; varying vec2 vUv;',
          'void main(){',
          '  float y = vUv.y;',
          '  float stripe = step(0.18, fract(y * 11.0 - uTime * 0.15)) + step(0.55, y);',
          '  stripe = clamp(stripe, 0.0, 1.0);',
          '  vec3 col = mix(vec3(1.0, 0.18, 0.55), vec3(1.0, 0.78, 0.22), y);',
          '  float edge = smoothstep(0.5, 0.47, length(vUv - 0.5));',
          '  gl_FragColor = vec4(col * (1.1 + uBass * 0.45), stripe * edge * 0.82);',
          '}',
        ].join('\n'),
      })
      const sunMesh = new THREE.Mesh(sunGeo, this.sunMat)
      sunMesh.position.set(0, 1.8, -24)
      this.sunsetGroup.add(sunMesh)

      this.bars = []
      const barGeo = new THREE.CylinderGeometry(0.08, 0.08, 1, 12)
      for (let i = 0; i < 24; i++) {
        const side = i < 12 ? -1 : 1
        const idx = i % 12
        const bm = new THREE.MeshBasicMaterial({
          color: idx % 2 === 0 ? 0xf97316 : 0xec4899,
          transparent: true,
          opacity: 0.65,
          blending: THREE.AdditiveBlending,
        })
        const bar = new THREE.Mesh(barGeo, bm)
        bar.position.set(side * (5.5 + idx * 0.68), -3.8, -4.0 - idx * 0.35)
        this.sunsetGroup.add(bar)
        this.bars.push(bar)
      }
      this.scene.add(this.sunsetGroup)

      // 4c. [極光星雲] 雙層 GLSL 流動極光布幕
      this.auroraGroup = new THREE.Group()
      this.auroraMats = []
      for (let i = 0; i < 2; i++) {
        const aGeo = new THREE.PlaneGeometry(36, 12, 48, 8)
        const aMat = new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          uniforms: {
            uTime: { value: 0 },
            uMid: { value: 0 },
            uOffset: { value: i * 2.1 },
          },
          vertexShader: [
            'uniform float uTime; uniform float uMid; uniform float uOffset; varying vec2 vUv;',
            'void main(){',
            '  vUv = uv;',
            '  vec3 p = position;',
            '  p.z += sin(p.x * 0.24 + uTime * 0.9 + uOffset) * (1.8 + uMid * 2.6);',
            '  p.y += uMid * 0.9 * sin(p.x * 0.3 + uOffset);',
            '  p.y += cos(p.x * 0.16 - uTime * 0.6 + uOffset) * 0.9;',
            '  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);',
            '}',
          ].join('\n'),
          fragmentShader: [
            'uniform float uTime; uniform float uMid; uniform float uOffset; varying vec2 vUv;',
            'void main(){',
            '  float vFade = sin(vUv.y * 3.14159);',
            '  float hFade = smoothstep(0.0, 0.2, vUv.x) * smoothstep(1.0, 0.8, vUv.x);',
            '  float curtain = 0.5 + 0.5 * sin(vUv.x * 22.0 + uTime * 1.3 + uOffset);',
            '  vec3 col = mix(vec3(0.08, 0.95, 0.62), vec3(0.68, 0.28, 0.98), vUv.y + curtain * 0.35);',
            '  float alpha = pow(vFade, 1.6) * hFade * (0.28 + curtain * 0.35 + uMid * 0.55);',
            '  gl_FragColor = vec4(col, alpha);',
            '}',
          ].join('\n'),
        })
        const aMesh = new THREE.Mesh(aGeo, aMat)
        aMesh.position.set(0, 2.2 + i * 1.5, -14 - i * 4.5)
        aMesh.rotation.x = 0.18
        this.auroraGroup.add(aMesh)
        this.auroraMats.push(aMat)
      }
      this.scene.add(this.auroraGroup)

      // 4d. [量子核心] 戴森能量環＋Fresnel 發光水晶核心
      this.quantumGroup = new THREE.Group()
      this.rings = []
      for (let i = 0; i < 5; i++) {
        const rg = new THREE.TorusGeometry(4.0 + i * 1.45, 0.045, 10, 72)
        const rm = new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? 0xfacc15 : 0x38bdf8,
          transparent: true,
          opacity: 0.42 - i * 0.05,
          blending: THREE.AdditiveBlending,
        })
        const mesh = new THREE.Mesh(rg, rm)
        mesh.position.set(0, 0.3, -5 - i * 1.6)
        this.quantumGroup.add(mesh)
        this.rings.push(mesh)
      }
      const coreGeo = new THREE.IcosahedronGeometry(2.9, 1)
      this.coreMat = new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        wireframe: true,
        transparent: true,
        opacity: 0.38,
        blending: THREE.AdditiveBlending,
      })
      this.coreMesh = new THREE.Mesh(coreGeo, this.coreMat)
      this.coreMesh.position.set(0, 0.3, -7)
      this.quantumGroup.add(this.coreMesh)
      this.scene.add(this.quantumGroup)

      // 5. 雙層 HDR Bloom＋色散＋暗角＋ACES 色調映射
      this.initBloom()
      this.setWorld(0)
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
        uniforms: { tDiffuse: { value: null }, uDir: { value: new THREE.Vector2(1, 0) }, uRes: { value: new THREE.Vector2(1, 1) } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: [
          'uniform sampler2D tDiffuse; uniform vec2 uDir; uniform vec2 uRes; varying vec2 vUv;',
          'void main(){',
          '  vec2 off = uDir / uRes;',
          '  vec4 sum = texture2D(tDiffuse, vUv) * 0.227027;',
          '  sum += texture2D(tDiffuse, vUv + off * 1.3846) * 0.316216;',
          '  sum += texture2D(tDiffuse, vUv - off * 1.3846) * 0.316216;',
          '  sum += texture2D(tDiffuse, vUv + off * 3.2307) * 0.070270;',
          '  sum += texture2D(tDiffuse, vUv - off * 3.2307) * 0.070270;',
          '  gl_FragColor = sum;',
          '}',
        ].join('\n'),
        depthWrite: false,
      })
      this.compMat = new THREE.ShaderMaterial({
        uniforms: {
          tBase: { value: null },
          tBloom: { value: null },
          uBloomAmt: { value: 0.95 },
          uZone: { value: 0 },
          uPulse: { value: 0 },
        },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: [
          'uniform sampler2D tBase; uniform sampler2D tBloom; uniform float uBloomAmt; uniform float uZone; uniform float uPulse; varying vec2 vUv;',
          'vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }',
          'void main(){',
          '  vec2 dir = vUv - vec2(0.5);',
          '  float ca = uPulse * 0.0045;',
          '  float r = texture2D(tBase, vUv + dir * ca).r;',
          '  float g = texture2D(tBase, vUv).g;',
          '  float b = texture2D(tBase, vUv - dir * ca).b;',
          '  vec3 col = vec3(r, g, b) + texture2D(tBloom, vUv).rgb * uBloomAmt;',
          '  if (uZone > 0.01) {',
          '    float luma = dot(col, vec3(0.299, 0.587, 0.114));',
          '    vec3 zc = vec3(luma * 0.85, luma * 1.10, luma * 1.32);',
          '    col = mix(col, zc, uZone * 0.86);',
          '  }',
          '  float vig = 1.0 - dot(dir, dir) * 0.65;',
          '  col = aces(col * vig * 1.15);',
          '  gl_FragColor = vec4(col, 1.0);',
          '}',
        ].join('\n'),
        depthWrite: false,
      })
      this.quadScene = new THREE.Scene()
      this.quadMesh = new THREE.Mesh(quadGeo, this.blurMat)
      this.quadScene.add(this.quadMesh)
    }

    resize(w, h) {
      if (!this.ready) return
      const width = Math.max(2, Math.floor(w))
      const height = Math.max(2, Math.floor(h))
      this.renderer.setSize(width, height, false)
      this.camera.aspect = width / height
      this.camera.updateProjectionMatrix()
      const dpr = this.renderer.getPixelRatio()
      const bw = Math.max(2, Math.floor((width * dpr) / 2))
      const bh = Math.max(2, Math.floor((height * dpr) / 2))
      this.rtScene.setSize(Math.floor(width * dpr), Math.floor(height * dpr))
      this.rtBloomA.setSize(bw, bh)
      this.rtBloomB.setSize(bw, bh)
      this.blurMat.uniforms.uRes.value.set(bw, bh)
    }

    setWorld(idx) {
      this.worldIdx = ((idx % WORLDS.length) + WORLDS.length) % WORLDS.length
      if (!this.ready) return
      const w = WORLDS[this.worldIdx]
      this.scene.fog.color.setHex(w.bg)
      this.skyMat.uniforms.uCol1.value.setHex(w.c1)
      this.skyMat.uniforms.uCol2.value.setHex(w.c2)
      this.skyMat.uniforms.uBg.value.setHex(w.bg)
      this.pMat.uniforms.uCol1.value.setHex(w.c1)
      this.pMat.uniforms.uCol2.value.setHex(w.c2)
      this.gridMat.color.setHex(w.c2)

      this.biolumeGroup.visible = this.worldIdx === 0
      this.sunsetGroup.visible = this.worldIdx === 1
      this.auroraGroup.visible = this.worldIdx === 2
      this.quantumGroup.visible = this.worldIdx === 3
    }

    triggerPulse(strength = 0.6, shake = 0.15) {
      this.pulse = Math.min(1.8, this.pulse + strength)
      this.shake = Math.min(0.45, this.shake + shake)
    }

    render(t, dt, energy, inZone, waveSpeed = 1.0) {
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
      // 鼓點包絡：瞬間拉滿、快速衰減
      if (beat > 0.95) this.kick = 1
      else this.kick *= Math.pow(0.012, dt)
      const kick = this.kick * 0.66
      // 水母用的慢包絡：緩升緩降，像隨水流呼吸而非被鼓打
      const swellTarget = Math.min(1, this.kick * 0.66 + flux * 0.4)
      this.swell = (this.swell || 0) + (swellTarget - (this.swell || 0)) * Math.min(1, dt * (swellTarget > (this.swell || 0) ? 2.2 : 0.7))
      const swell = this.swell
      this.pulse *= Math.pow(0.08, dt)
      this.shake *= Math.pow(0.015, dt)

      this.skyMat.uniforms.uTime.value = t
      this.skyMat.uniforms.uBass.value = bass * 0.7 + kick * 0.4

      // 散景粒子流動
      const pos = this.particles.geometry.attributes.position
      const arr = pos.array
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] += dt * (0.55 + bass * 1.2 + flux * 1.6) * speedScale
        arr[i + 2] += dt * (this.worldIdx === 2 ? 4.2 : 0.85) * speedScale
        if (arr[i + 1] > 15) arr[i + 1] = -15
        if (arr[i + 2] > 14) arr[i + 2] = -26
      }
      pos.needsUpdate = true
      this.particles.rotation.y += dt * 0.04 * speedScale
      this.pMat.uniforms.uTime.value = t
      this.pMat.uniforms.uBass.value = bass * 0.6 + flux * 0.5 + kick * 0.3
      this.pMat.uniforms.uPulse.value = this.pulse

      // 起伏海床／霓虹網格
      const gPos = this.gridMesh.geometry.attributes.position
      const gArr = gPos.array
      for (let i = 0; i < gArr.length; i += 3) {
        const gx = gArr[i]
        const gz = gArr[i + 2]
        const wave = Math.sin(gx * 0.28 + t * 1.4 * speedScale) * Math.cos(gz * 0.28 + t * 1.1 * speedScale)
        gArr[i + 1] = wave * (0.65 + bass * 1.3 + flux * 1.0 + kick * 0.5 + this.pulse * 0.9)
      }
      gPos.needsUpdate = true
      this.gridMat.opacity = 0.16 + bass * 0.14 + kick * 0.3 + this.pulse * 0.2

      // 專屬世界動畫
      if (this.worldIdx === 0) {
        for (const j of this.jellies) {
          const bob = Math.sin(t * 0.72 * speedScale + j.phase)
          // 鼓點時傘體急縮推水並上浮，之後慢慢放開
          // 受激：鼓點時輕微一顫＋發光閃一下（快起、中速退），慢呼吸仍是主調
          j.twitch = Math.max((j.twitch || 0) * Math.pow(0.03, dt), this.kick)
          const tw = j.twitch
          j.group.position.y = j.baseY + bob * 0.4 + swell * 0.22 + tw * 0.14
          j.group.rotation.y += dt * 0.10 * speedScale
          const contract = bob * 0.6 + swell * 0.45 + tw * 1.5
          j.bellMat.uniforms.uGlow.value = swell * 0.45 + tw * 1.3
          j.bellMat.uniforms.uTime.value = t * speedScale
          j.bellMat.uniforms.uContract.value = contract
          for (const tm of j.tentMats) {
            tm.uniforms.uTime.value = t * speedScale
            tm.uniforms.uContract.value = contract
          }
        }
      } else if (this.worldIdx === 1) {
        this.sunMat.uniforms.uTime.value = t
        this.sunMat.uniforms.uBass.value = bass
        for (let i = 0; i < this.bars.length; i++) {
          const bar = this.bars[i]
          const idx = i % 12
          const h = 0.9 + (idx % 2 === 0 ? bass : mid) * (5.2 - idx * 0.28) + kick * 1.6 + flux * 1.2 + this.pulse * 1.3
          bar.scale.y = Math.max(0.4, h)
          bar.position.y = -4.2 + h * 0.5
        }
      } else if (this.worldIdx === 2) {
        // 鼓點讓極光簾幕加速翻湧、亮度跳升
        this.auroraT += dt * (1 + kick * 1.0 + flux * 0.6) * speedScale
        for (const am of this.auroraMats) {
          am.uniforms.uTime.value = this.auroraT
          am.uniforms.uMid.value = mid * 0.6 + bass * 0.6 + kick * 1.1 + this.pulse * 0.5
        }
      } else if (this.worldIdx === 3) {
        for (let i = 0; i < this.rings.length; i++) {
          const ring = this.rings[i]
          const s = 1 + bass * 0.15 + flux * 0.35 + kick * (0.3 - i * 0.04) + this.pulse * 0.14 + Math.sin(t * 2 + i) * 0.04
          ring.scale.set(s, s, 1)
          ring.rotation.x = Math.sin(t * 0.4 + i) * 0.35
          ring.userData.spin = (ring.userData.spin || 0) + dt * (0.16 + i * 0.06 + kick * 0.6) * speedScale
          ring.rotation.z = ring.userData.spin * (i % 2 === 0 ? 1 : -1)
        }
        this.coreMesh.rotation.x += dt * 0.3 * speedScale
        this.coreMesh.rotation.y += dt * 0.45 * speedScale
        const cs = 1 + bass * 0.2 + flux * 0.25 + kick * 0.4 + this.pulse * 0.22
        this.coreMesh.scale.set(cs, cs, cs)
        this.coreMat.opacity = Math.min(1, 0.22 + kick * 0.6 + flux * 0.2 + this.pulse * 0.2)
      }

      // 相機呼吸與平滑微震
      const sx = Math.sin(t * 42.0) * this.shake * 0.45
      const sy = Math.cos(t * 35.0) * this.shake * 0.45
      this.camera.position.x = Math.sin(t * 0.42) * 0.55 + sx
      this.camera.position.y = 1.4 + Math.cos(t * 0.33) * 0.32 + sy
      this.camera.position.z = 13.5 - bass * 0.4 - kick * 0.2 - this.pulse * 0.45
      this.camera.lookAt(0, 0.2, -5)

      if (this.highQuality) {
        this.renderer.setRenderTarget(this.rtScene)
        this.renderer.render(this.scene, this.camera)

        this.quadMesh.material = this.blurMat
        this.blurMat.uniforms.tDiffuse.value = this.rtScene.texture
        this.blurMat.uniforms.uDir.value.set(2.2, 0)
        this.renderer.setRenderTarget(this.rtBloomA)
        this.renderer.render(this.quadScene, this.quadCam)

        this.blurMat.uniforms.tDiffuse.value = this.rtBloomA.texture
        this.blurMat.uniforms.uDir.value.set(0, 2.2)
        this.renderer.setRenderTarget(this.rtBloomB)
        this.renderer.render(this.quadScene, this.quadCam)

        this.quadMesh.material = this.compMat
        this.compMat.uniforms.tBase.value = this.rtScene.texture
        this.compMat.uniforms.tBloom.value = this.rtBloomB.texture
        this.compMat.uniforms.uBloomAmt.value = 0.85 + bass * 0.55 + this.pulse * 0.45
        this.compMat.uniforms.uZone.value = inZone ? 1 : 0
        this.compMat.uniforms.uPulse.value = this.pulse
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
  const CELL = 26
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
  let dropAcc = 0
  let lockAcc = 0
  let lockResets = 0
  let lastTs = 0
  let worldIdx = 0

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

  // 視覺粒子與光束
  const sparks = []
  const beams = []
  let hitPause = 0
  let boardShake = 0
  let clearFlash = 0
  let deathT = -1 // game over「崩解」演出剩餘秒數（-1 = 未在演出）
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
    return { i, m, c: i + 1, x: i === 1 ? 4 : 3, y: i === 0 ? -1 : 0, rot: 0 }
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
      sparks.push({
        x: gx * CELL + CELL * 0.5,
        y: gy * CELL + CELL * 0.5,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 40,
        size: 3 + Math.random() * 4,
        col: color,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.75,
      })
    }
  }

  function showCallout(text) {
    calloutText = text
    calloutAlpha = 1.4
  }

  function drawSmall(cvId, idx) {
    const el = $(cvId)
    if (!el) return
    const c = el.getContext('2d')
    c.clearRect(0, 0, el.width, el.height)
    if (idx === null || idx === undefined) return
    const m = SHAPES[idx]
    const col = TCOL[idx]
    // 計算非空邊界以置中顯示
    let minX = 9, maxX = -1, minY = 9, maxY = -1
    m.forEach((r, y) => r.forEach((v, x) => {
      if (v) { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y) }
    }))
    const pw = maxX - minX + 1
    const ph = maxY - minY + 1
    const sz = 11
    const ox = Math.floor((el.width - pw * sz) / 2)
    const oy = Math.floor((el.height - ph * sz) / 2)
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        if (!m[y][x]) continue
        c.fillStyle = col
        c.shadowColor = col
        c.shadowBlur = 6
        c.fillRect(ox + (x - minX) * sz, oy + (y - minY) * sz, sz - 1.5, sz - 1.5)
      }
    }
    c.shadowBlur = 0
  }

  function drawNextQueue() {
    drawSmall('tet-next', nextQueue[0])
    drawSmall('tet-next-2', nextQueue[1])
    drawSmall('tet-next-3', nextQueue[2])
  }

  function encodeMini() {
    if (!grid) return ''
    let s = ''
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) s += String(grid[y][x] || 0)
    return s
  }

  function updateHud() {
    const scEl = $('tet-sc')
    if (scEl) {
      scEl.textContent = String(score)
      if (score > lastHudScore) {
        scEl.classList.remove('bump')
        void scEl.offsetWidth
        scEl.classList.add('bump')
      }
    }
    lastHudScore = score
    const lnEl = $('tet-ln')
    if (lnEl) {
      lnEl.textContent = String(lines)
      if (lines > lastHudLines) {
        lnEl.classList.remove('bump')
        void lnEl.offsetWidth
        lnEl.classList.add('bump')
      }
    }
    lastHudLines = lines
    const lvEl = $('tet-lv')
    if (lvEl) {
      lvEl.textContent = 'SPD ' + level + ' · ' + waveLabel
      lvEl.style.color = wavePhase === 2 ? '#facc15' : wavePhase === 1 ? '#38bdf8' : '#94a3b8'
      lvEl.style.textShadow = wavePhase === 2 ? '0 0 10px rgba(250,204,21,0.6)' : 'none'
    }
    const zBar = $('tet-zone-fill')
    const zBtn = $('tet-zone-btn')
    if (zBar) zBar.style.width = (inZone ? Math.round((zoneTimer / ZONE_DURATION) * 100) : Math.round(zoneMeter)) + '%'
    if (zBtn) {
      zBtn.classList.toggle('ready', !inZone && zoneMeter >= 100)
      zBtn.classList.toggle('active', inZone)
      zBtn.textContent = inZone
        ? '⚡ ZONE ' + zoneTimer.toFixed(1) + 's'
        : (zoneMeter >= 100 ? '⚡ 發動 ZONE (E)' : '⚡ ZONE ' + Math.round(zoneMeter) + '%')
    }
    const gm = $('tet-goalmode')
    if (gm) {
      gm.classList.toggle('pri', goalMode)
      gm.textContent = goalMode
        ? (goalStage >= 1 ? '🎯 目標開 ' + goalStage + '/' + GOALS.length : '🎯 目標開 ✓ 達成')
        : '🎯 目標：關'
    }
    const dm = $('tet-daily')
    if (dm) {
      dm.classList.toggle('pri', dailyMode)
      dm.textContent = dailyMode ? '📅 每日開 ' + todayLabel() : '📅 每日挑戰'
    }
    const w = WORLDS[worldIdx]
    if ($('tet-world-lbl')) $('tet-world-lbl').textContent = w.name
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

  function spawnPiece() {
    while (nextQueue.length < 4) nextQueue.push(takePieceIdx())
    const idx = nextQueue.shift()
    cur = makePiece(idx)
    holdUsed = false
    dropAcc = 0
    lockAcc = 0
    lockResets = 0
    drawNextQueue()
    drawSmall('tet-hold', holdPiece)
    if (collide(cur.m, cur.x, cur.y)) {
      if (inZone) exitZone()
      running = false
      cur = null
      // game over 演出：白閃＋強震＋棋盤崩解＋舞台凝滯
      deathT = 1.4
      clearFlash = 0.5
      if (!(api.reducedMotion && api.reducedMotion())) boardShake = Math.max(boardShake, 0.5)
      bg3d.triggerPulse(2.4, 0.55)
      audio.playSfx('gameover')
      audio.stopMusic(1.4)
      if ($('tet-start')) {
        $('tet-start').textContent = '開始／重來'
        $('tet-start').classList.add('pri')
      }
      api.toast('Game Over！分數 ' + score)
      api.post('tetris/score', { score, linesDelta: 0, mini: encodeMini(), alive: false })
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
        for (let x = 0; x < COLS; x++) spawnSparks(x, y, '#ffffff', 6)
        grid.splice(y, 1)
        grid.unshift(Array(COLS).fill(0))
        y++
      }
    }
    audio.playSfx('zone_out')
    bg3d.triggerPulse(1.6, 0.4)
    clearFlash = Math.max(clearFlash, 0.45)
    if (!(api.reducedMotion && api.reducedMotion())) boardShake = Math.max(boardShake, 0.4)
    if (cleared > 0) {
      const bonus = cleared * cleared * 150 * level
      score += bonus
      lines += cleared
      const label = cleared >= 12 ? 'ULTIMATRIS!!' : cleared >= 8 ? 'OCTARIS!' : cleared >= 4 ? 'TETRIS ZONE!' : 'ZONE CLEAR!'
      showCallout(label + ' +' + bonus)
      api.post('tetris/score', { score, linesDelta: cleared, mini: encodeMini(), alive: true })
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
      api.post('tetris/score', { score, linesDelta: 0, mini: encodeMini(), alive: false })
    } else {
      goalStage++
      goalProgress = 0
      goalDeadline = GOALS[goalStage - 1].time
      showCallout('🎯 目標 ' + goalStage + ' / ' + GOALS.length + '：' + goalText(GOALS[goalStage - 1]))
      api.post('tetris/score', { score, linesDelta: 0, mini: encodeMini(), alive: true })
    }
    updateHud()
  }

  function goalFail() {
    if (goalStage < 1) return
    running = false
    audio.playSfx('gameover')
    audio.stopMusic(1.4)
    showCallout('⏰ 時間到！目標未達成')
    api.toast('目標 ' + goalStage + ' 未達成 — 按「重來」再挑戰這個目標')
    if ($('tet-start')) {
      $('tet-start').textContent = '↻ 重來目標 ' + goalStage
      $('tet-start').classList.add('pri')
    }
    api.post('tetris/score', { score, linesDelta: 0, mini: encodeMini(), alive: false })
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
    cur.m.forEach((r, dy) => r.forEach((v, dx) => {
      if (v && cur.y + dy >= 0 && cur.y + dy < ROWS) {
        grid[cur.y + dy][cur.x + dx] = cur.c
      }
    }))

    // 檢查消行
    let cleared = 0
    for (let y = ROWS - 1; y >= 0; y--) {
      if (grid[y].every((v) => v > 0 && v !== 9)) {
        for (let x = 0; x < COLS; x++) spawnSparks(x, y, TCOL[grid[y][x] - 1] || '#fff', 7)
        grid.splice(y, 1)
        if (inZone) {
          // ZONE 模式將消除的行暫存到底部成為銀色行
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
      clearFlash = 0.28
      audio.playSfx('clear', cleared)
      bg3d.triggerPulse(0.45 + cleared * 0.28, 0.08 + cleared * 0.07)
      if (cleared >= 4) {
        // TETRIS 四連：白閃＋強烈震動，儀式感
        clearFlash = Math.max(clearFlash, 0.42)
        if (!(api.reducedMotion && api.reducedMotion())) boardShake = Math.max(boardShake, 0.36)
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
        const netCleared = Math.max(0, cleared - offsetCount)
        const basePts = [0, 100, 300, 500, 800][cleared] || cleared * 250
        const comboBonus = combo > 0 ? combo * 50 * level : 0
        score += basePts * level + comboBonus
        zoneMeter = Math.min(100, zoneMeter + [0, 14, 28, 45, 68][cleared])
        const names = ['', 'SINGLE', 'DOUBLE', 'TRIPLE', 'TETRIS!']
        if (offsetCount > 0) {
          showCallout('🛡 OFFSET -' + offsetCount)
        } else if (cleared >= 2 || combo >= 2) {
          showCallout((names[cleared] || cleared + ' LINES') + (combo > 0 ? ' · ' + (combo + 1) + 'x COMBO' : ''))
        }
        syncWaveProgression(true)
        api.post('tetris/score', { score, linesDelta: cleared, attackLines: netCleared, mini: encodeMini(), alive: true })
        bumpGoal(cleared)
      } else {
        showCallout('ZONE +' + zoneLines + ' LINES')
      }
    } else {
      combo = -1
      api.post('tetris/score', { score, linesDelta: 0, mini: encodeMini(), alive: true })
    }

    updateHud()
    updateAudioLabel()
    spawnPiece()
  }

  function moveX(dx) {
    if (!running || paused || !cur) return false
    if (!collide(cur.m, cur.x + dx, cur.y)) {
      cur.x += dx
      if (collide(cur.m, cur.x, cur.y + 1) && lockResets < 15) {
        lockAcc = 0
        lockResets++
      }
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
    const nextRot = (cur.rot + (dir > 0 ? 1 : 3)) % 4
    const key = cur.rot + '>' + nextRot
    const kicks = (cur.i === 0 ? KICKS_I : KICKS_JLSTZ)[key] || [[0, 0]]
    const rotM = rotateMatrix(cur.m, dir)
    for (const [kx, ky] of kicks) {
      if (!collide(rotM, cur.x + kx, cur.y - ky)) {
        cur.m = rotM
        cur.x += kx
        cur.y -= ky
        cur.rot = nextRot
        if (collide(cur.m, cur.x, cur.y + 1) && lockResets < 15) {
          lockAcc = 0
          lockResets++
        }
        audio.playSfx('rotate', nextRot)
        return
      }
    }
  }

  function softDrop() {
    if (!running || paused || !cur) return
    if (!collide(cur.m, cur.x, cur.y + 1)) {
      cur.y++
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
    score += dist * 2
    // 落地衝擊：hit-pause（落得越遠凍得越久）＋棋盤震動
    hitPause = Math.min(0.09, 0.04 + dist * 0.004)
    if (!(api.reducedMotion && api.reducedMotion())) boardShake = Math.min(0.42, 0.14 + dist * 0.022)
    // 新增光束拖尾特效
    cur.m.forEach((r, dy) => r.forEach((v, dx) => {
      if (v) {
        beams.push({
          x: (cur.x + dx) * CELL,
          y1: (startY + dy) * CELL,
          y2: (gy + dy + 1) * CELL,
          col: TCOL[cur.c - 1],
          life: 0.24,
        })
      }
    }))
    audio.playSfx('drop', dist)
    bg3d.triggerPulse(0.32 + Math.min(0.5, dist * 0.025), 0.06)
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
    drawSmall('tet-hold', holdPiece)
  }

  function addGarbageLines(n) {
    if (!grid || !running) return
    for (let i = 0; i < n; i++) {
      const hole = Math.floor(Math.random() * COLS)
      const row = Array.from({ length: COLS }, (_, x) => (x === hole ? 0 : 8))
      grid.shift()
      grid.push(row)
    }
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
    lines = 0
    waveStage = 0
    wavePhase = 0
    syncWaveProgression(false)
    combo = -1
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
    sparks.length = 0
    beams.length = 0
    hitPause = 0
    boardShake = 0
    deathT = -1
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
    api.post('tetris/score', { score: 0, linesDelta: 0, mini: encodeMini(), alive: true })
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
    ctx.save()
    ctx.scale(DPR, DPR)
    const W = COLS * CELL
    const H = ROWS * CELL

    // 棋盤級鏡頭震動（hard drop / TETRIS / ZONE 衝擊）
    if (boardShake > 0.002) {
      boardShake *= Math.pow(0.008, dt)
      const nowMs = performance.now()
      ctx.translate(Math.sin(nowMs * 0.062) * boardShake * 11, Math.cos(nowMs * 0.055) * boardShake * 9)
    } else {
      boardShake = 0
    }

    // 半透明玻璃棋盤底，讓後方 3D 宇宙透出
    ctx.clearRect(0, 0, W, H)
    ctx.fillStyle = inZone ? 'rgba(12, 18, 30, 0.82)' : 'rgba(5, 9, 18, 0.70)'
    ctx.fillRect(0, 0, W, H)

    // 隨節拍呼吸的格線
    const gridAlpha = 0.06 + (energy.bass || 0) * 0.08
    ctx.strokeStyle = inZone ? 'rgba(226, 232, 240, 0.16)' : ('rgba(148, 163, 184, ' + gridAlpha.toFixed(3) + ')')
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let x = 1; x < COLS; x++) { ctx.moveTo(x * CELL, 0); ctx.lineTo(x * CELL, H) }
    for (let y = 1; y < ROWS; y++) { ctx.moveTo(0, y * CELL); ctx.lineTo(W, y * CELL) }
    ctx.stroke()

    // 落地光束拖尾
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

    // 已鎖定方塊（game over 時整盤崩解：逐行墜落＋變淡）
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
      if (dying) {
        ctx.fillStyle = 'rgba(2, 4, 10, ' + Math.min(0.6, dt2 * 0.5).toFixed(3) + ')'
        ctx.fillRect(0, 0, W, H)
      }
    }

    // 影子與當前方塊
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

    // 左側對戰垃圾行預告條（高度對應待落行數＋倒數秒數）
    if (pendingGarbage.length > 0) {
      const totalG = pendingGarbage.reduce((acc, g) => acc + g.lines, 0)
      const minT = Math.max(0, Math.min(...pendingGarbage.map((g) => g.timer)))
      const barH = Math.min(H - 8, totalG * CELL)
      const pulse = minT < 0.9 ? (0.55 + 0.45 * Math.sin(performance.now() * 0.02)) : 0.85
      ctx.save()
      ctx.fillStyle = 'rgba(239, 68, 68, ' + pulse.toFixed(2) + ')'
      ctx.fillRect(0, H - barH, 6, barH)
      ctx.fillStyle = 'rgba(15, 23, 42, 0.86)'
      ctx.fillRect(8, H - Math.max(22, barH), 44, 18)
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
        ctx.fillStyle = 'rgba(255,255,255,' + (clearFlash * 1.2).toFixed(3) + ')'
        ctx.fillRect(0, 0, W, H)
      }
    }

    // 圓形柔光粒子＋光絲拖尾（無任何方形顆粒）
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i]
      s.life -= dt
      if (s.life <= 0) { sparks.splice(i, 1); continue }
      const px = s.x
      const py = s.y
      s.x += s.vx * dt
      s.y += s.vy * dt
      s.vy += 280 * dt
      const alpha = Math.max(0, s.life / s.maxLife)
      ctx.save()
      ctx.globalAlpha = alpha * 0.9
      ctx.strokeStyle = s.col
      ctx.fillStyle = '#ffffff'
      ctx.shadowColor = s.col
      ctx.shadowBlur = 10
      ctx.lineWidth = Math.max(1.2, s.size * 0.45 * alpha)
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(px, py)
      ctx.lineTo(s.x, s.y)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(s.x, s.y, Math.max(1, s.size * 0.35 * alpha), 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }

    // Callout 橫幅（TETRIS / ZONE / STAGE）
    if (calloutAlpha > 0) {
      calloutAlpha = Math.max(0, calloutAlpha - dt * 0.9)
      ctx.save()
      ctx.globalAlpha = Math.min(1, calloutAlpha)
      ctx.font = '900 18px ui-sans-serif, system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.shadowColor = WORLDS[worldIdx].accent
      ctx.shadowBlur = 14
      ctx.fillStyle = '#ffffff'
      ctx.fillText(calloutText, W / 2, H * 0.34)
      ctx.restore()
    }

    // 待機／暫停覆蓋層
    if (!running) {
      ctx.fillStyle = 'rgba(4, 7, 14, 0.55)'
      ctx.fillRect(0, 0, W, H)
      ctx.fillStyle = '#f8fafc'
      ctx.font = '800 17px ui-sans-serif, system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('TETRIS SYNESTHESIA', W / 2, H * 0.45)
      ctx.fillStyle = '#94a3b8'
      ctx.font = '600 12px ui-sans-serif, system-ui, sans-serif'
      ctx.fillText('按「開始／重來」啟用音樂與舞台', W / 2, H * 0.52)
    } else if (paused) {
      ctx.fillStyle = 'rgba(4, 7, 14, 0.65)'
      ctx.fillRect(0, 0, W, H)
      ctx.fillStyle = '#fff'
      ctx.font = '900 22px ui-sans-serif, system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('PAUSED', W / 2, H / 2)
    }

    // 棋盤發光外框隨節拍閃耀
    cv.style.boxShadow = inZone
      ? '0 0 28px rgba(255,255,255,0.45)'
      : wavePhase === 2
        ? ('0 0 ' + Math.round(20 + (energy.bass || 0) * 24) + 'px rgba(250,204,21,0.55)')
        : ('0 0 ' + Math.round(14 + (energy.bass || 0) * 20) + 'px ' + WORLDS[worldIdx].accent + '55')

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
      if (inZone && $('tet-zone-fill')) {
        $('tet-zone-fill').style.width = Math.max(0, Math.round((zoneTimer / ZONE_DURATION) * 100)) + '%'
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

    // game over 崩解倒數（遊戲已停、演出繼續跑）
    if (deathT > -1) {
      deathT -= dt
      if (deathT < -1) deathT = -1
    }

    // 自動節能：FPS 持續偏低就降 3D 品質（低行動裝置效能降級）
    fpsWin += dt
    fpsCnt++
    if (fpsWin >= 2) {
      autoDowngradeIfLow(fpsCnt / fpsWin)
      fpsWin = 0
      fpsCnt = 0
    }

    bg3d.render(ts / 1000, dt, energy, inZone, deathT >= 0 ? 0.15 : bgWaveSpeed)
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
  bindTetButton('t-hard', hardDrop, 0)
  bindTetButton('t-hold', holdSwap, 0)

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
  function applyFsState(on) {
    const panel = $('p-tetris')
    if (!panel) return
    panel.classList.toggle('tet-fs', on)
    document.body.classList.toggle('tet-fs-lock', on)
    const btn = $('tet-fs-btn')
    if (btn) btn.textContent = on ? '⛶ 離開全螢幕' : '⛶ 全螢幕'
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
      if (keysHeld.has('ArrowDown')) return
      keysHeld.add('ArrowDown')
      softDrop()
      clearSoftRepeat()
      softTimer = setInterval(softDrop, tetPrefs.sdf)
    } else if (e.repeat) {
      return
    } else if (e.key === 'ArrowUp' || e.key === 'x' || e.key === 'X') { e.preventDefault(); rotatePiece(1) }
    else if (e.key === 'z' || e.key === 'Z') { e.preventDefault(); rotatePiece(-1) }
    else if (e.key === ' ') { e.preventDefault(); hardDrop() }
    else if (e.key === 'c' || e.key === 'C') holdSwap()
    else if (e.key === 'e' || e.key === 'E' || e.key === 'Shift') enterZone()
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
    cur: cur ? { i: cur.i, x: cur.x, y: cur.y, rot: cur.rot } : null,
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
