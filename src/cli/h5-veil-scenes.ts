// 載入畫面：以遊戲本身的 3D 場景離線算圖，背景與每位角色各自一層，載入時做視差
// 圖層由 scripts/render-veil-plates.js 拍攝；載入期間主執行緒會被建模佔住，動畫只用 transform

import { readFileSync } from 'node:fs'
import { createStaticAsset, type StaticAsset } from './httpAssets.js'

type Rect = [x: number, y: number, w: number, h: number]
type Who = 'blue' | 'rice' | 'me' | 'orange'

/** 角色在畫框中的位置（比例），由拍攝腳本回傳；順序由遠到近 */
const PLATES: Record<'isl' | 'aq', Record<'wide' | 'tall', Record<Who, Rect>>> = {
	isl: {
		wide: {
			blue: [0.735, 0.1536, 0.23, 0.6976],
			rice: [0.021, 0.2664, 0.2315, 0.5896],
			me: [0.25, 0.2528, 0.2455, 0.6192],
			orange: [0.51, 0.2552, 0.241, 0.6224],
		},
		tall: {
			blue: [0.714, 0.3187, 0.27, 0.346],
			rice: [0.016, 0.3773, 0.269, 0.294],
			me: [0.177, 0.3973, 0.363, 0.3773],
			orange: [0.497, 0.398, 0.356, 0.3833],
		},
	},
	aq: {
		wide: {
			blue: [0.631, 0.468, 0.199, 0.532],
			rice: [0.1515, 0.548, 0.177, 0.452],
			me: [0.321, 0.548, 0.1825, 0.452],
			orange: [0.498, 0.548, 0.1845, 0.452],
		},
		tall: {
			blue: [0.59, 0.4907, 0.297, 0.352],
			rice: [0.14, 0.5487, 0.249, 0.3],
			me: [0.184, 0.5427, 0.33, 0.368],
			orange: [0.495, 0.5427, 0.334, 0.392],
		},
	},
}
const WHO: Who[] = ['blue', 'rice', 'me', 'orange']

const readPlate = (name: string) =>
	readFileSync(new URL(`../../assets/veil/${name}.webp`, import.meta.url))

const assets = new Map<string, StaticAsset>()
for (const scene of ['isl', 'aq'])
	for (const part of ['far', ...WHO])
		for (const suffix of ['', '_tall']) {
			const name = `${scene}_${part}${suffix}`
			assets.set(name, createStaticAsset(readPlate(name)))
		}

// 進度條：托板、泥條、帶路的偶（四格），由 scripts/render-veil-bar.js 拍攝
for (const scene of ['isl', 'aq'])
	for (const part of ['bar', 'bar_fill', 'bar_who']) {
		const name = `${scene}_${part}`
		assets.set(name, createStaticAsset(readPlate(name)))
	}

export function getVeilAsset(name: string): StaticAsset | undefined {
	return assets.get(name)
}

const url = (name: string) => {
	const ver = assets
		.get(name)!
		.etag.replace(/[^a-zA-Z0-9]/g, '')
		.slice(0, 10)
	return `url(/api/arcade/assets/veil/${name}?v=${ver})`
}
const blurUp = (name: string) =>
	`url(data:image/webp;base64,${readPlate(`${name}_lq`).toString('base64')})`
const pct = (v: number) => `${+(v * 100).toFixed(2)}%`

function sceneCss(scene: 'isl' | 'aq', layout: 'wide' | 'tall'): string {
	const suffix = layout === 'tall' ? '_tall' : ''
	const far = `${scene}_far${suffix}`
	return [
		`.vs-${scene} .vs-far { background-image: ${url(far)}, ${blurUp(far)}; }`,
		...WHO.map((who) => {
			const [x, y, w, h] = PLATES[scene][layout][who]
			return `.vs-${scene} .vs-${who} { left: ${pct(x)}; top: ${pct(y)}; width: ${pct(w)}; height: ${pct(h)}; background-image: ${url(`${scene}_${who}${suffix}`)}; }`
		}),
	].join('\n  ')
}

const sceneHtml = (scene: 'isl' | 'aq') =>
	`<div class="vs vs-${scene}" aria-hidden="true"><div class="vs-frame"><div class="vs-far"></div><div class="vs-mid"><i class="vs-blue"></i><i class="vs-rice"></i></div><div class="vs-front"><i class="vs-me"></i><i class="vs-orange"></i></div></div><div class="vs-shade"></div></div>`

export const ISLAND_VEIL_SCENE = sceneHtml('isl')
export const AQUARIUM_VEIL_SCENE = sceneHtml('aq')

export const VEIL_SCENE_CSS = `
  .vs { position: absolute; inset: 0; overflow: hidden; pointer-events: none; container-type: size; }
  /* 畫框以 cover 方式鋪滿，圖層比例永遠一致 */
  .vs-frame { --ar: 1.6; position: absolute; left: 50%; top: 50%; width: max(100cqw, 100cqh * var(--ar)); aspect-ratio: var(--ar); transform: translate(-50%, -50%); }
  .vs-aq .vs-frame { top: auto; bottom: 0; transform: translate(-50%, 0); }
  .vs-far, .vs-mid, .vs-front { position: absolute; inset: 0; transform-origin: 50% 88%; will-change: transform; animation: 11s ease-in-out infinite alternate; }
  .vs-far { background: center / 100% 100% no-repeat; animation-name: vsFar; }
  .vs-mid { animation-name: vsMid; }
  .vs-front { animation-name: vsFront; }
  /* 鏡頭緩推加橫移：愈近的層移動愈多 */
  @keyframes vsFar { from { transform: translateX(0.7%) scale(1.03); } to { transform: translateX(-0.7%) scale(1.05); } }
  @keyframes vsMid { from { transform: translateX(1.0%) scale(1.03); } to { transform: translateX(-1.0%) scale(1.065); } }
  @keyframes vsFront { from { transform: translateX(1.5%) scale(1.03); } to { transform: translateX(-1.5%) scale(1.085); } }
  /* 黏土偶逐格擺動：停拍而非補間 */
  .vs i { position: absolute; background: center / 100% 100% no-repeat; transform-origin: 50% 100%; animation: vsPose 1.9s steps(1) infinite; }
  .vs .vs-rice { animation-duration: 2.3s; animation-delay: -0.7s; }
  .vs .vs-blue { animation-duration: 2.7s; animation-delay: -1.4s; }
  .vs .vs-orange { animation-duration: 2.1s; animation-delay: -1.1s; }
  @keyframes vsPose { 0% { transform: rotate(-0.5deg); } 25% { transform: rotate(0.1deg); } 50% { transform: rotate(0.6deg); } 75% { transform: rotate(0.2deg); } }
  .vs-shade { position: absolute; inset: 0; background: linear-gradient(180deg, transparent 56%, rgba(30, 18, 14, 0.5) 78%, rgba(22, 13, 11, 0.88) 100%); }
  .vs-aq .vs-shade { background: linear-gradient(180deg, transparent 58%, rgba(10, 16, 26, 0.55) 78%, rgba(6, 11, 20, 0.92) 100%); }
  ${sceneCss('isl', 'wide')}
  ${sceneCss('aq', 'wide')}
  @media (max-width: 700px) and (orientation: portrait) {
  .vs-frame { --ar: 0.66667; }
  ${sceneCss('isl', 'tall')}
  ${sceneCss('aq', 'tall')}
  }
  .arcade-veil.av-island, #aq-loading { justify-content: flex-end; background: linear-gradient(180deg, #d9b3a8 30%, #22140f 80%); }
  .av-island .av-card, .aq-ld-card { background: none; border: 0; box-shadow: none; backdrop-filter: none; gap: 7px; width: min(400px, 86%); padding: 0 0 max(22px, 4%); }
  .av-island .av-crest, .aq-ld-crest { display: none; }
  .av-island .av-title, .aq-ld-title { font-size: 21px; letter-spacing: 0.1em; color: #fff4dd; text-shadow: 0 2px 14px rgba(0, 0, 0, 0.65); }
  .av-island .av-status, #aq-ld-status { font-size: 13px; color: #fff8ec; opacity: 1; text-shadow: 0 1px 8px rgba(0, 0, 0, 0.8); }
  /* 泥條沿凹槽鋪開：fill 只改寬度，圖固定以整條托板為基準，所以是「露出」而不是拉長 */
  .av-island .av-bar, .aq-ld-bar { height: auto; aspect-ratio: 1240 / 136; margin-top: 30px; border: 0; border-radius: 0; box-shadow: none; overflow: visible; container-type: inline-size; background: center / 100% 100% no-repeat; filter: drop-shadow(0 5px 8px rgba(0, 0, 0, 0.45)); }
  .av-island .av-fill, #aq-ld-fill { position: relative; border-radius: 0; box-shadow: none; background: 0 0 / 100cqw 100% no-repeat; }
  .av-island .av-bar { background-image: ${url('isl_bar')}; }
  .av-island .av-fill { background-image: ${url('isl_bar_fill')}; }
  .aq-ld-bar { background-image: ${url('aq_bar')}; }
  #aq-ld-fill { background-image: ${url('aq_bar_fill')}; }
  .av-island .av-fill::after, #aq-ld-fill::after { content: ''; position: absolute; right: -27px; bottom: 46%; width: 54px; height: 54px; background: 0 0 / 400% 100% no-repeat; transform-origin: 50% 100%; animation: vbStep 0.72s steps(4, jump-none) infinite, vsPose 0.72s steps(1) infinite; }
  .av-island .av-fill::after { background-image: ${url('isl_bar_who')}; }
  #aq-ld-fill::after { background-image: ${url('aq_bar_who')}; bottom: 34%; animation-duration: 0.96s; }
  @keyframes vbStep { to { background-position: 100% 0; } }
  .av-island .av-meta, #aq-ld-meta { color: #ecdcc6; text-shadow: 0 1px 6px rgba(0, 0, 0, 0.8); }
  /* 收場：鏡頭往畫面深處推進 */
  .arcade-veil.av-island.av-done, #aq-loading.aq-ld-done { transform: scale(1.12); }
  @media (prefers-reduced-motion: reduce) { .vs-far, .vs-mid, .vs-front, .vs i, .av-island .av-fill::after, #aq-ld-fill::after { animation: none; } }
`
