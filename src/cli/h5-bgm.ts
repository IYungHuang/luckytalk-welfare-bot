// 拼盤頁的背景音樂：幸運島兩首輪播、水族館與 Boss 戰各一首循環，其他分頁靜音（各遊戲有自己的音樂）。
// 這是送進瀏覽器的 JS，模板內不可有反引號、${ 或 TypeScript 語法。
export const BGM_JS = String.raw`
function createBgm(makeAudio, soundOn, doc) {
  const PLAYLISTS = { island: ['island_1', 'island_2'], aquarium: ['aquarium'], boss: ['boss'] }
  let audio = null, tab = '', loaded = '', index = 0
  function sync() {
    const list = PLAYLISTS[tab]
    if (!list || !soundOn() || doc.hidden) { if (audio) audio.pause(); return }
    if (!audio) {
      audio = makeAudio()
      audio.onended = () => { index++; sync() }
    }
    const name = list[index % list.length]
    if (loaded !== name) {
      loaded = name
      audio.src = '/api/arcade/assets/bgm/' + name + '?v=3'
    }
    audio.loop = list.length === 1
    if (!audio.paused) return
    const p = audio.play()
    if (p && p.catch) p.catch(() => {})
  }
  // 瀏覽器擋自動播放時，靠第一次操作補播
  doc.addEventListener('pointerdown', sync)
  doc.addEventListener('keydown', sync)
  doc.addEventListener('visibilitychange', sync)
  return {
    sync,
    setTab(t) {
      if (tab === 'island' && t !== tab) index++ // 重回主島換另一首
      tab = t
      sync()
    },
  }
}
`
