// 欄位驗證：§8.2 buttons、§16.2 components、§8.4 content 不變式、§19.1 commands。
// 回傳 null＝合法，否則回錯誤碼。

import { Code, type BotCommand, type BotComponent, type Button } from '../contract/types'

const ID_RE = /^[A-Za-z0-9_-]{1,64}$/
const OPTION_VALUE_RE = /^[A-Za-z0-9_.-]{1,64}$/
const FIELD_NAME_RE = /^[A-Za-z0-9_-]{1,32}$/
const COMMAND_NAME_RE = /^[a-z0-9_-]{1,32}$/

const isObj = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v)
const isStr = (v: unknown): v is string => typeof v === 'string'
const trimLen = (s: string) => s.trim().length // JS 字串長度即 UTF-16 code unit
const absent = (v: unknown) => v === undefined || v === null

function validUids(v: unknown): boolean {
	// [§8.2] allowedUids：1–50 個、不重複，[] 不合法
	if (!Array.isArray(v) || v.length < 1 || v.length > 50) return false
	if (!v.every(isStr)) return false
	return new Set(v).size === v.length
}

/** [§17.2] webApp：只准 url／title；url 為 https、無帳密、≤ 2048、無空白控制字元、主機在清單內 */
function validWebApp(w: unknown, domains: string[]): boolean {
	if (!isObj(w)) return false
	if (Object.keys(w).some((k) => k !== 'url' && k !== 'title')) return false
	// [§15.3 E6／E7] 空白、C0／C1 控制字元、雙向覆寫字元
	if (
		!isStr(w.url) ||
		w.url.length > 2048 ||
		/[\s\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(w.url)
	)
		return false
	let u: URL
	try {
		u = new URL(w.url)
	} catch {
		return false
	}
	if (u.protocol !== 'https:' || u.username || u.password) return false
	if (!domains.includes(u.hostname.toLowerCase())) return false
	if (!absent(w.title)) {
		if (!isStr(w.title) || trimLen(w.title) < 1 || trimLen(w.title) > 40) return false
	}
	return true
}

/** [§8.2] buttons 形狀與值域。不合 → I1 */
export function validateButtons(v: unknown, webAppDomains: string[] = []): number | null {
	if (!Array.isArray(v) || v.length < 1 || v.length > 5) return Code.I1_BAD_BUTTONS // [§8.2] 列數 1–5
	let total = 0
	const ids = new Set<string>()
	for (const row of v) {
		if (!Array.isArray(row) || row.length < 1 || row.length > 4) return Code.I1_BAD_BUTTONS // [§8.2] 每列 1–4
		for (const b of row) {
			total++
			if (!isObj(b)) return Code.I1_BAD_BUTTONS
			if (!isStr(b.id) || !ID_RE.test(b.id) || ids.has(b.id)) return Code.I1_BAD_BUTTONS // [§8.1]
			ids.add(b.id)
			if (!isStr(b.label) || trimLen(b.label) < 1 || trimLen(b.label) > 40)
				return Code.I1_BAD_BUTTONS
			if (!absent(b.style) && !['primary', 'secondary', 'danger'].includes(b.style as string)) {
				return Code.I1_BAD_BUTTONS
			}
			if (!absent(b.url)) {
				// [§8.2] url：URL parser 成功、http/https、≤ 2048、無控制字元與空白
				if (!isStr(b.url) || b.url.length > 2048 || /[\s\u0000-\u001f\u007f]/.test(b.url)) {
					return Code.I1_BAD_BUTTONS
				}
				try {
					const u = new URL(b.url)
					if (u.protocol !== 'http:' && u.protocol !== 'https:') return Code.I1_BAD_BUTTONS
				} catch {
					return Code.I1_BAD_BUTTONS
				}
				if (!absent(b.allowedUids)) return Code.I1_BAD_BUTTONS // [§8.2] url 與 allowedUids 不得同時有值
			}
			if (!absent(b.webApp)) {
				if (!absent(b.url)) return Code.I1_BAD_BUTTONS // [§17.2] 與 url 互斥
				if (!validWebApp(b.webApp, webAppDomains)) return Code.I1_BAD_BUTTONS
			}
			if (!absent(b.allowedUids) && !validUids(b.allowedUids)) return Code.I1_BAD_BUTTONS
		}
	}
	if (total > 10) return Code.I1_BAD_BUTTONS // [§8.2] 全部個數 ≤ 10
	return null
}

function validOption(o: unknown): o is { value: string; label: string } {
	if (!isObj(o)) return false
	if (!isStr(o.value) || !OPTION_VALUE_RE.test(o.value)) return false
	if (!isStr(o.label) || trimLen(o.label) < 1 || trimLen(o.label) > 40) return false
	if (!absent(o.description)) {
		if (!isStr(o.description) || trimLen(o.description) < 1 || trimLen(o.description) > 60)
			return false
	}
	return true
}

function validOptions(v: unknown): boolean {
	// [§16.2] options 1–25 項、value 不重複
	if (!Array.isArray(v) || v.length < 1 || v.length > 25) return false
	if (!v.every(validOption)) return false
	return new Set(v.map((o) => (o as { value: string }).value)).size === v.length
}

/** [§16.2] components 形狀與值域。不合 → I1 */
export function validateComponents(v: unknown): number | null {
	if (!Array.isArray(v) || v.length < 1 || v.length > 5) return Code.I1_BAD_BUTTONS // [§16.2] 1–5 個，[] 不合法
	const ids = new Set<string>()
	for (const c of v) {
		if (!isObj(c)) return Code.I1_BAD_BUTTONS
		if (!isStr(c.id) || !ID_RE.test(c.id) || ids.has(c.id)) return Code.I1_BAD_BUTTONS
		ids.add(c.id)
		if (!absent(c.allowedUids) && !validUids(c.allowedUids)) return Code.I1_BAD_BUTTONS
		if (c.kind === 'select') {
			if (!validOptions(c.options)) return Code.I1_BAD_BUTTONS
			const n = (c.options as unknown[]).length
			if (!absent(c.placeholder) && (!isStr(c.placeholder) || c.placeholder.length > 40)) {
				return Code.I1_BAD_BUTTONS
			}
			// [§16.2] minValues 1–options.length（預設 1）；maxValues minValues–options.length（預設 1）
			const min = absent(c.minValues) ? 1 : c.minValues
			const max = absent(c.maxValues) ? 1 : c.maxValues
			if (!Number.isInteger(min) || !Number.isInteger(max)) return Code.I1_BAD_BUTTONS
			if ((min as number) < 1 || (min as number) > n) return Code.I1_BAD_BUTTONS
			if ((max as number) < (min as number) || (max as number) > n) return Code.I1_BAD_BUTTONS
		} else if (c.kind === 'formButton') {
			if (!isStr(c.label) || trimLen(c.label) < 1 || trimLen(c.label) > 40)
				return Code.I1_BAD_BUTTONS
			const modal = c.modal
			if (
				!isObj(modal) ||
				!isStr(modal.title) ||
				trimLen(modal.title) < 1 ||
				trimLen(modal.title) > 60
			) {
				return Code.I1_BAD_BUTTONS
			}
			if (!Array.isArray(modal.fields) || modal.fields.length < 1 || modal.fields.length > 5) {
				return Code.I1_BAD_BUTTONS
			}
			const names = new Set<string>()
			for (const f of modal.fields) {
				if (!isObj(f) || !isStr(f.name) || !FIELD_NAME_RE.test(f.name) || names.has(f.name)) {
					return Code.I1_BAD_BUTTONS
				}
				names.add(f.name)
				if (!['text', 'textarea', 'select'].includes(f.inputType as string))
					return Code.I1_BAD_BUTTONS
				if (f.inputType === 'select' && !validOptions(f.options)) return Code.I1_BAD_BUTTONS
			}
		} else if (c.kind === 'checklist') {
			if (!absent(c.title) && (!isStr(c.title) || trimLen(c.title) < 1 || trimLen(c.title) > 60)) {
				return Code.I1_BAD_BUTTONS
			}
			if (!Array.isArray(c.items) || c.items.length < 1 || c.items.length > 20) {
				return Code.I1_BAD_BUTTONS
			}
			const values = new Set<string>()
			for (const item of c.items) {
				if (!isObj(item)) return Code.I1_BAD_BUTTONS
				if (!isStr(item.value) || !OPTION_VALUE_RE.test(item.value) || values.has(item.value)) {
					return Code.I1_BAD_BUTTONS
				}
				values.add(item.value)
				if (!isStr(item.label) || trimLen(item.label) < 1 || trimLen(item.label) > 100) {
					return Code.I1_BAD_BUTTONS
				}
				if (!absent(item.checked) && typeof item.checked !== 'boolean') {
					return Code.I1_BAD_BUTTONS
				}
			}
		} else {
			return Code.I1_BAD_BUTTONS
		}
	}
	return null
}

/** [§16.2] 同一則訊息的 buttons 與 components 的 id 不得重複 → I1 */
export function idsDisjoint(
	buttons: Button[][] | null,
	components: BotComponent[] | null,
): boolean {
	if (!buttons || !components) return true
	const ids = new Set(buttons.flat().map((b) => b.id))
	return components.every((c) => !ids.has(c.id))
}

/** [§8.4][§16.2] 每個 button label 與 formButton label（trim 後）必須是 content 的子字串 → I14 */
export function labelsInContent(
	content: string,
	buttons: Button[][] | null,
	components: BotComponent[] | null,
): boolean {
	for (const b of buttons?.flat() ?? []) if (!content.includes(b.label.trim())) return false
	for (const c of components ?? []) {
		if (c.kind === 'formButton' && !content.includes(c.label.trim())) return false
	}
	return true
}

/** [§15.2] 落單代理字元與 U+0000 → B6。JS 的 JSON.parse 保留落單代理字元，解碼後檢查即可 */
export function hasBadChars(s: string): boolean {
	if (s.includes('\u0000')) return true
	for (let i = 0; i < s.length; i++) {
		const c = s.charCodeAt(i)
		if (c >= 0xd800 && c <= 0xdbff) {
			const n = s.charCodeAt(i + 1)
			if (!(n >= 0xdc00 && n <= 0xdfff)) return true
			i++
		} else if (c >= 0xdc00 && c <= 0xdfff) {
			return true
		}
	}
	return false
}

/** [§19.1] commands/set。不合 → B6 */
export function validateCommands(v: unknown): BotCommand[] | null {
	if (!Array.isArray(v) || v.length > 20) return null // [§19.1] 0–20 個
	const names = new Set<string>()
	const out: BotCommand[] = []
	for (const c of v) {
		if (!isObj(c) || !isStr(c.name) || !COMMAND_NAME_RE.test(c.name) || names.has(c.name))
			return null
		names.add(c.name)
		if (!isStr(c.description) || trimLen(c.description) < 1 || trimLen(c.description) > 60)
			return null
		if (!absent(c.argsHint) && (!isStr(c.argsHint) || c.argsHint.length > 40)) return null
		const cmd: BotCommand = { name: c.name, description: c.description }
		if (isStr(c.argsHint)) cmd.argsHint = c.argsHint
		out.push(cmd)
	}
	return out
}

const GENERIC_CARD_KEYS = new Set([
	'v',
	'kind',
	'title',
	'subtitle',
	'color',
	'fields',
	'image',
	'link',
	'footer',
	'table',
])
const CARD_COLORS = new Set(['info', 'success', 'warning', 'danger', 'neutral'])
const TABLE_ALIGNS = new Set(['left', 'center', 'right'])

/** [§16.1] 驗證 GenericBotCard。不合 → Code.B10_BAD_CARD，否則 null */
export function validateGenericCard(card: unknown, isEdit = false): number | null {
	if (!isObj(card)) return Code.B10_BAD_CARD
	if (Object.prototype.hasOwnProperty.call(card, 'target')) return Code.B10_BAD_CARD
	if (card.kind !== 'generic') return null // 非 generic 卡片沿用舊假後端簡化檢查
	for (const k of Object.keys(card)) {
		if (!GENERIC_CARD_KEYS.has(k)) return Code.B10_BAD_CARD
	}
	if (card.v !== 1) return Code.B10_BAD_CARD
	if (!isStr(card.title) || trimLen(card.title) < 1 || trimLen(card.title) > 100) {
		return Code.B10_BAD_CARD
	}
	if (
		!absent(card.subtitle) &&
		(!isStr(card.subtitle) || trimLen(card.subtitle) < 1 || card.subtitle.length > 200)
	) {
		return Code.B10_BAD_CARD
	}
	if (!absent(card.color) && (!isStr(card.color) || !CARD_COLORS.has(card.color))) {
		return Code.B10_BAD_CARD
	}
	if (
		!absent(card.footer) &&
		(!isStr(card.footer) || trimLen(card.footer) < 1 || card.footer.length > 100)
	) {
		return Code.B10_BAD_CARD
	}
	if (!absent(card.fields)) {
		if (!Array.isArray(card.fields) || card.fields.length < 1 || card.fields.length > 10) {
			return Code.B10_BAD_CARD
		}
		for (const f of card.fields) {
			if (!isObj(f)) return Code.B10_BAD_CARD
			if (!isStr(f.name) || trimLen(f.name) < 1 || trimLen(f.name) > 40) return Code.B10_BAD_CARD
			if (!isStr(f.value) || trimLen(f.value) < 1 || trimLen(f.value) > 200)
				return Code.B10_BAD_CARD
			if (!absent(f.inline) && typeof f.inline !== 'boolean') return Code.B10_BAD_CARD
		}
	}
	if (!absent(card.link)) {
		if (!isObj(card.link) || !isStr(card.link.url) || card.link.url.length > 2048) {
			return Code.B10_BAD_CARD
		}
		if (/[\s\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(card.link.url)) {
			return Code.B10_BAD_CARD
		}
		try {
			const u = new URL(card.link.url)
			if (u.protocol !== 'http:' && u.protocol !== 'https:') return Code.B10_BAD_CARD
		} catch {
			return Code.B10_BAD_CARD
		}
		if (
			!absent(card.link.label) &&
			(!isStr(card.link.label) || trimLen(card.link.label) < 1 || trimLen(card.link.label) > 40)
		) {
			return Code.B10_BAD_CARD
		}
	}
	if (!absent(card.image)) {
		if (!isObj(card.image) || Object.keys(card.image).length === 0) return Code.B10_BAD_CARD
		if (!isEdit && !absent(card.image.filePath)) return Code.B10_BAD_CARD
		if (!absent(card.image.uploadId) && !isStr(card.image.uploadId)) return Code.B10_BAD_CARD
		if (!absent(card.image.filePath) && !isStr(card.image.filePath)) return Code.B10_BAD_CARD
		if (
			!absent(card.image.alt) &&
			(!isStr(card.image.alt) || trimLen(card.image.alt) < 1 || card.image.alt.length > 100)
		) {
			return Code.B10_BAD_CARD
		}
	}
	if (!absent(card.table)) {
		if (!isObj(card.table)) return Code.B10_BAD_CARD
		const t = card.table
		if (!Array.isArray(t.headers) || t.headers.length < 1 || t.headers.length > 6) {
			return Code.B10_BAD_CARD
		}
		for (const h of t.headers) {
			if (!isStr(h) || trimLen(h) < 1 || trimLen(h) > 40) return Code.B10_BAD_CARD
		}
		if (!absent(t.align)) {
			if (!Array.isArray(t.align) || t.align.length !== t.headers.length) return Code.B10_BAD_CARD
			if (!t.align.every((a) => isStr(a) && TABLE_ALIGNS.has(a))) return Code.B10_BAD_CARD
		}
		if (!Array.isArray(t.rows) || t.rows.length < 1 || t.rows.length > 20) {
			return Code.B10_BAD_CARD
		}
		for (const row of t.rows) {
			if (!Array.isArray(row) || row.length !== t.headers.length) return Code.B10_BAD_CARD
			for (const cell of row) {
				if (!isStr(cell) || cell.length > 200) return Code.B10_BAD_CARD
			}
		}
	}
	return null
}
