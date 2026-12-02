// 解析 `/vote 標題 | 選項1 | 選項2 ... [--multi]` 的 args（契約 §19.1 command update 的 args）。

export interface PollSpec {
	title: string
	options: string[]
	multi: boolean
}

export const USAGE = '用法：/vote 標題 | 選項1 | 選項2 …（加 --multi 可複選）'

const MAX_TITLE = 100
const MAX_LABEL = 40 // 契約 §16.2 select option label ≤ 40
const MAX_OPTIONS = 25 // 契約 §16.2 options ≤ 25

/** 回傳 PollSpec，或一段給使用者看的錯誤訊息（會放進 ack text，≤ 100 字） */
export function parseVoteArgs(args: string | null): PollSpec | string {
	if (!args || !args.trim()) return USAGE
	let multi = false
	const text = args
		.split(/\s+/)
		.filter((tok) => {
			if (tok === '--multi') {
				multi = true
				return false
			}
			return true
		})
		.join(' ')
	if (/[\r\n]/.test(args)) return '標題與選項不能換行'
	if (args.includes('```')) return '標題與選項不能含 ```'

	const parts = text.split('|').map((s) => s.trim())
	const [title, ...options] = parts
	if (!title) return USAGE
	if (title.length > MAX_TITLE) return `標題最多 ${MAX_TITLE} 字`
	if (options.length < 2) return '至少要兩個選項。' + USAGE
	if (options.length > MAX_OPTIONS) return `選項最多 ${MAX_OPTIONS} 個`
	if (options.some((o) => !o)) return '選項不能是空的'
	if (options.some((o) => o.length > MAX_LABEL)) return `每個選項最多 ${MAX_LABEL} 字`
	if (new Set(options).size !== options.length) return '選項不能重複'
	return { title, options, multi }
}
