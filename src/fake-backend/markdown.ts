// [§15.2] Markdown → content＋entities 的「子集」實作。
// 支援：圍欄程式碼區塊（``` 與 ~~~，含 language、未關閉、關閉圍欄較短不算關閉）、
//       粗體 ** __、斜體 * _、刪除線（剛好兩個 ~）、行內程式碼、反斜線跳脫、
//       無序清單標記換成「• 」、標題與水平線整行照原文。
//       引用（壓平成單層、不採 lazy continuation）。
// 不支援（照原文輸出，與真後端不同）：命名連結、縮排程式碼區塊、跨行的行內語法、
//       引用內的程式碼區塊。
// 哪些向量在支援範圍內，見 test/fake-backend/markdown.spec.ts 的 SUPPORTED 清單。

import type { MessageEntity } from '../contract/types'

export interface ParseResult {
	content: string
	entities: MessageEntity[] | null
}

const ASCII_PUNCT = /[!-/:-@[-`{-~]/

const FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})(.*)$/
const HEADING = /^ {0,3}#{1,6}(\s|$)/
const HRULE = /^ {0,3}([-*_])(?: *\1){2,} *$/
const BULLET = /^( {0,3})[-*+]( +)(.*)$/

export function parseMarkdown(src: string): ParseResult {
	const entities: MessageEntity[] = []
	let out = ''
	const lines = src.match(/[^\n]*\n|[^\n]+$/g) ?? []
	let fence: { ch: string; len: number; start: number; lang?: string } | null = null

	const closeFence = () => {
		if (!fence) return
		let end = out.length
		if (out.endsWith('\n')) end -= 1
		if (end > fence.start) {
			const e: MessageEntity = { type: 'pre', offset: fence.start, length: end - fence.start }
			if (fence.lang) e.language = fence.lang
			entities.push(e)
		}
		fence = null
	}

	let quoteStart = -1
	const closeQuote = () => {
		if (quoteStart < 0) return
		let end = out.length
		if (out.endsWith('\n')) end -= 1
		if (end > quoteStart) {
			entities.push({ type: 'blockquote', offset: quoteStart, length: end - quoteStart })
		}
		quoteStart = -1
	}

	for (const raw of lines) {
		const hasNl = raw.endsWith('\n')
		const body = hasNl ? raw.slice(0, -1) : raw
		const bare = body.endsWith('\r') ? body.slice(0, -1) : body
		const tail = raw.slice(bare.length) // '\r\n'、'\n' 或 ''

		// 引用：不採 lazy continuation，非 > 開頭的行就結束引用
		const quote = fence ? null : /^ {0,3}>/.exec(bare)
		if (!quote) closeQuote()
		if (quote) {
			if (quoteStart < 0) quoteStart = out.length
			let rest = bare.replace(/^ {0,3}/, '')
			while (rest.startsWith('>')) rest = rest.slice(1).replace(/^ /, '')
			appendInline(rest)
			out += tail
			continue
		}

		if (fence) {
			const m = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(bare)
			if (m && m[1][0] === fence.ch && m[1].length >= fence.len) {
				// 關閉行在文末（後面沒有換行）時，連同它前面那個換行一起刪（向量「程式碼區塊帶語言」）
				if (!hasNl) out = out.replace(/\r?\n$/, '')
				closeFence()
				continue
			}
			out += raw
			continue
		}

		const open = FENCE_OPEN.exec(bare)
		if (open && !(open[1][0] === '`' && open[2].includes('`'))) {
			const info = open[2].trim()
			const lang = info ? info.split(/\s+/)[0].slice(0, 64) : undefined
			fence = { ch: open[1][0], len: open[1].length, start: out.length, lang }
			continue
		}

		if (HEADING.test(bare) || HRULE.test(bare)) {
			out += raw
			continue
		}

		const bullet = BULLET.exec(bare)
		if (bullet && bullet[3].length > 0) {
			out += bullet[1] + '• ' + bullet[2].slice(1)
			appendInline(bullet[3])
			out += tail
			continue
		}

		appendInline(bare)
		out += tail
	}
	closeFence()
	closeQuote()

	function appendInline(text: string) {
		const r = parseInline(text)
		for (const e of r.entities) entities.push({ ...e, offset: e.offset + out.length })
		out += r.out
	}

	return { content: out, entities: entities.length ? entities : null }
}

function parseInline(text: string): { out: string; entities: MessageEntity[] } {
	let out = ''
	const entities: MessageEntity[] = []
	let i = 0

	const pushInner = (inner: string, type: MessageEntity['type']) => {
		const r = parseInline(inner)
		const start = out.length
		for (const e of r.entities) entities.push({ ...e, offset: e.offset + start })
		out += r.out
		if (r.out.length > 0) entities.push({ type, offset: start, length: r.out.length })
	}

	while (i < text.length) {
		const c = text[i]

		if (c === '\\' && i + 1 < text.length && ASCII_PUNCT.test(text[i + 1])) {
			out += text[i + 1]
			i += 2
			continue
		}

		if (c === '`') {
			const n = runLength(text, i, '`')
			const close = findRun(text, i + n, '`', n)
			if (close >= 0) {
				const inner = text.slice(i + n, close)
				if (inner.length > 0) {
					entities.push({ type: 'code', offset: out.length, length: inner.length })
				}
				out += inner
				i = close + n
				continue
			}
			out += text.slice(i, i + n)
			i += n
			continue
		}

		if (c === '~') {
			const n = runLength(text, i, '~')
			if (n === 2) {
				const close = findRun(text, i + 2, '~', 2)
				if (close > i + 2) {
					pushInner(text.slice(i + 2, close), 'strike')
					i = close + 2
					continue
				}
			}
			out += text.slice(i, i + n)
			i += n
			continue
		}

		if (c === '*' || c === '_') {
			const n = runLength(text, i, c)
			if (n === 2 || n === 1) {
				const close = findDelim(text, i, c, n)
				if (close >= 0) {
					pushInner(text.slice(i + n, close), n === 2 ? 'bold' : 'italic')
					i = close + n
					continue
				}
			}
			out += text.slice(i, i + n)
			i += n
			continue
		}

		out += c
		i += 1
	}
	return { out, entities }
}

function runLength(s: string, i: number, ch: string): number {
	let n = 0
	while (s[i + n] === ch) n++
	return n
}

/** 找下一個長度剛好為 n 的 ch 連續段 */
function findRun(s: string, from: number, ch: string, n: number): number {
	let i = from
	while (i < s.length) {
		if (s[i] === '\\') {
			i += 2
			continue
		}
		if (s[i] === ch) {
			const len = runLength(s, i, ch)
			if (len === n) return i
			i += len
			continue
		}
		i++
	}
	return -1
}

const isWs = (ch: string | undefined) => ch === undefined || /\s/.test(ch)
const isWordChar = (ch: string | undefined) => ch !== undefined && /[A-Za-z0-9]/.test(ch)

/** 簡化的 delimiter run：開頭後不接空白、結尾前不接空白；底線不得在英數字中間 */
function findDelim(s: string, start: number, ch: string, n: number): number {
	if (isWs(s[start + n])) return -1
	if (ch === '_' && isWordChar(s[start - 1])) return -1
	let i = start + n
	while (i < s.length) {
		if (s[i] === '\\') {
			i += 2
			continue
		}
		if (s[i] === '`') {
			const len = runLength(s, i, '`')
			const close = findRun(s, i + len, '`', len)
			i = close >= 0 ? close + len : i + len
			continue
		}
		if (s[i] === ch) {
			const len = runLength(s, i, ch)
			if (len === n && i > start + n && !isWs(s[i - 1])) {
				if (ch === '_' && isWordChar(s[i + n])) {
					i += len
					continue
				}
				return i
			}
			i += len
			continue
		}
		i++
	}
	return -1
}
