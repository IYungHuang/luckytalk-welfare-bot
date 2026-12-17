// 產生 public/stems/manifest.json：Firebase Hosting 靜態提供方塊 Effect 4 軌音樂歌單
// 用法：node scripts/gen-stems-manifest.mjs（新增／刪除 public/stems/<曲名>/ 後重跑）
import { readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = new URL('../public/stems', import.meta.url).pathname
const audioRe = /\.(mp3|wav|ogg|m4a|flac|aac|webm|opus)$/i
const tracks = []
for (const entry of readdirSync(root).sort()) {
	const dir = join(root, entry)
	if (!statSync(dir).isDirectory()) continue
	const files = readdirSync(dir)
		.filter((f) => audioRe.test(f))
		.sort()
		.map((f) => `stems/${entry}/${f}`)
	if (files.length) tracks.push({ name: entry, files })
}
writeFileSync(join(root, 'manifest.json'), JSON.stringify({ ok: true, tracks }, null, '\t') + '\n')
console.log(`manifest.json：${tracks.length} 首`)
