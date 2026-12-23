// Boss 戰的取樣混音：每個事件疊 2～3 層 CC0 短音，同一層隨機換變體並微調音高。
// 素材來源見 assets/sfx/ATTRIBUTION.md。抬手與刀光提示、判定音、勝負樂句不在此表，維持合成音。
// 這是送進瀏覽器的 JS，模板內不可有反引號、${ 或 TypeScript 語法。
export const BOSS_SFX_JS = String.raw`
const BossSfx = (() => {
  // pick_1..pick_n 為變體；gain 音量、at 延遲秒數、rate 基準音高
  const L = (pick, n, gain, at, rate) => ({ pick, n, gain, at: at || 0, rate: rate || 1 })
  const RECIPES = {
    slash: [L('swing', 3, 0.42), L('swing', 3, 0.16, 0.04, 1.3)],
    clash: [L('clang', 3, 0.3), L('slam', 3, 0.3)],
    parry: [L('clang', 3, 0.5), L('clang', 3, 0.18, 0.015, 1.35), L('slam', 3, 0.22)],
    dodge: [L('swing', 3, 0.35, 0, 0.82)],
    slam: [L('slam', 3, 0.55), L('rockfall', 3, 0.25, 0.04, 0.85)],
    cast: [L('charge', 2, 0.3)],
    beam: [L('fire', 2, 0.45), L('charge', 2, 0.14, 0, 1.5)],
    blast: [L('burst', 1, 0.38), L('rockbreak', 2, 0.22, 0.03), L('fire', 2, 0.16, 0, 0.7)],
    arrow: [L('swing', 3, 0.3, 0, 1.6)],
    arrowHit: [L('slam', 3, 0.3, 0, 1.4), L('clang', 3, 0.1, 0, 1.6)],
    frost: [L('frost', 2, 0.4), L('charge', 2, 0.18, 0, 1.25)],
    rally: [L('gong', 1, 0.3), L('charge', 2, 0.2, 0.05, 0.8)],
    roar: [L('roar', 2, 0.4, 0, 0.78), L('roar', 2, 0.2, 0.03, 0.55)],
    crumble: [L('rockbreak', 2, 0.55), L('rockfall', 3, 0.35, 0.12), L('rockfall', 3, 0.22, 0.3, 0.8)],
    collapse: [L('rockbreak', 2, 0.55, 0, 0.7), L('rockfall', 3, 0.45, 0.18, 0.75), L('rockfall', 3, 0.35, 0.45, 0.6), L('slam', 3, 0.3, 0, 0.6)],
    select: [L('ui', 1, 0.25)],
  }
  const URL_BASE = '/api/arcade/assets/sfx/', VERSION = '?v=1', GAP = 0.04
  function create(env) {
    const random = env.random || Math.random
    const buffers = {}, last = {}, played = {}
    let bus = null, loading = null
    function load() {
      if (loading) return loading
      const ctx = env.getCtx(); if (!ctx) return Promise.resolve()
      const names = new Set()
      for (const k in RECIPES) for (const l of RECIPES[k]) for (let i = 1; i <= l.n; i++) names.add(l.pick + '_' + i)
      loading = Promise.all([...names].map((n) => env.fetch(URL_BASE + n + '.wav' + VERSION)
        .then((r) => { if (!r.ok) throw new Error('sfx ' + n); return r.arrayBuffer() })
        .then((data) => new Promise((ok, fail) => ctx.decodeAudioData(data, ok, fail)))
        .then((b) => { buffers[n] = b })
        .catch(() => {})))
      return loading
    }
    function output(ctx) {
      if (bus) return bus
      bus = ctx.createGain(); bus.gain.value = 0.9
      const comp = ctx.createDynamicsCompressor()
      bus.connect(comp); comp.connect(ctx.destination)
      return bus
    }
    function variant(key, l) {
      let i = Math.floor(random() * l.n)
      if (l.n > 1 && i === last[key]) i = (i + 1) % l.n
      last[key] = i
      return l.pick + '_' + (i + 1)
    }
    /** 回傳 false 代表素材還沒好，呼叫端改用合成音 */
    function play(name) {
      const recipe = RECIPES[name]
      if (!recipe) return false
      if (!env.enabled()) return true
      const ctx = env.getCtx(); if (!ctx) return false
      load()
      const picks = recipe.map((l, i) => variant(name + i, l))
      if (picks.some((n) => !buffers[n])) return false
      const now = ctx.currentTime
      if (played[name] !== undefined && now - played[name] < GAP) return true
      played[name] = now
      recipe.forEach((l, i) => {
        const src = ctx.createBufferSource(), g = ctx.createGain()
        src.buffer = buffers[picks[i]]
        src.playbackRate.value = l.rate * (0.96 + random() * 0.08)
        g.gain.value = l.gain
        src.connect(g); g.connect(output(ctx))
        src.start(now + l.at)
      })
      return true
    }
    return { load, play }
  }
  return { RECIPES, create }
})();
`
