// 福委會專用小工具領域邏輯：團購點餐、隨機分組、民調範本/名額/匯出、批次抽獎

import { randomInt } from 'node:crypto'

export interface WelfareMember {
	uid: string
	name: string
}

// ── 1. 🧋 團購／下午茶點餐 ─────────────────────────────────────

export interface MenuItem {
	id: string
	name: string
	price: number
}

export interface OrderEntry {
	id: string
	uid: string
	name: string
	itemId: string
	itemName: string
	price: number
	extraPrice?: number
	note: string
	qty: number
	paid: boolean
	at: number
}

export interface OrderState {
	shopName: string
	deadline?: string
	payInfo?: string
	menu: MenuItem[]
	entries: OrderEntry[]
	closed: boolean
}

export const ORDER_TEMPLATES: Record<string, { shopName: string; menu: MenuItem[] }> = {
	drinks: {
		shopName: '五十嵐飲料團',
		menu: [
			{ id: 'm1', name: '珍珠奶茶', price: 60 },
			{ id: 'm2', name: '波霸紅茶拿鐵', price: 70 },
			{ id: 'm3', name: '四季春青茶', price: 35 },
			{ id: 'm4', name: '8冰綠', price: 50 },
			{ id: 'm5', name: '多多綠茶', price: 55 },
		],
	},
	coffee: {
		shopName: '下午茶咖啡輕食',
		menu: [
			{ id: 'm1', name: '美式咖啡', price: 65 },
			{ id: 'm2', name: '拿鐵咖啡', price: 85 },
			{ id: 'm3', name: '西西里檸檬咖啡', price: 90 },
			{ id: 'm4', name: '提拉米蘇', price: 95 },
			{ id: 'm5', name: '可頌麵包', price: 55 },
		],
	},
	bento: {
		shopName: '午餐便當團購',
		menu: [
			{ id: 'm1', name: '招牌排骨飯', price: 115 },
			{ id: 'm2', name: '酥炸雞腿飯', price: 125 },
			{ id: 'm3', name: '滷控肉飯', price: 110 },
			{ id: 'm4', name: '健康舒肥雞胸餐盒', price: 130 },
			{ id: 'm5', name: '素食養生便當', price: 105 },
		],
	},
}

export function newOrderState(shopName = '下午茶團購'): OrderState {
	return {
		shopName,
		deadline: '',
		payInfo: '',
		menu: [...ORDER_TEMPLATES.drinks.menu],
		entries: [],
		closed: false,
	}
}

/**
 * 解析批次貼上的菜單文字，每行一個品項，支援：
 *   「珍珠奶茶 60」、「四季春 $35」、「排骨便當 - 110」、「雞排 85元」
 */
export function parseMenuLines(raw: string): MenuItem[] {
	const out: MenuItem[] = []
	const lines = raw
		.split(/\r?\n/)
		.map((s) => s.trim())
		.filter(Boolean)
		.slice(0, 40)
	for (const line of lines) {
		const m = /^(.*?)(?:[\s,:\-—|]+)\$?(\d+)\s*元?$/.exec(line)
		const name = (m ? m[1] : line).trim().slice(0, 40)
		const price = m ? Math.max(0, Math.min(99999, Number(m[2]))) : 0
		if (!name) continue
		out.push({ id: `m${out.length + 1}`, name, price })
	}
	return out
}

export interface ShopSummaryRow {
	itemName: string
	note: string
	price: number
	qty: number
	subtotal: number
	buyers: string[]
}

export function summarizeForShop(entries: OrderEntry[]): {
	rows: ShopSummaryRow[]
	totalQty: number
	totalAmount: number
} {
	const map = new Map<string, ShopSummaryRow>()
	let totalQty = 0
	let totalAmount = 0
	for (const e of entries) {
		const note = e.note.trim()
		const unitPrice = e.price + Math.max(0, Number(e.extraPrice) || 0)
		const key = `${e.itemName}\u0000${note}\u0000${unitPrice}`
		let row = map.get(key)
		if (!row) {
			row = { itemName: e.itemName, note, price: unitPrice, qty: 0, subtotal: 0, buyers: [] }
			map.set(key, row)
		}
		row.qty += e.qty
		row.subtotal += unitPrice * e.qty
		row.buyers.push(e.qty > 1 ? `${e.name}×${e.qty}` : e.name)
		totalQty += e.qty
		totalAmount += unitPrice * e.qty
	}
	const rows = [...map.values()].sort((a, b) => a.itemName.localeCompare(b.itemName, 'zh-Hant'))
	return { rows, totalQty, totalAmount }
}

export interface PersonBillRow {
	uid: string
	name: string
	items: OrderEntry[]
	totalQty: number
	totalAmount: number
	allPaid: boolean
}

export function summarizeByPerson(entries: OrderEntry[]): {
	rows: PersonBillRow[]
	paidCount: number
	unpaidAmount: number
	totalAmount: number
} {
	const map = new Map<string, PersonBillRow>()
	for (const e of entries) {
		let row = map.get(e.uid)
		if (!row) {
			row = { uid: e.uid, name: e.name, items: [], totalQty: 0, totalAmount: 0, allPaid: true }
			map.set(e.uid, row)
		}
		row.name = e.name
		row.items.push(e)
		row.totalQty += e.qty
		const unitPrice = e.price + Math.max(0, Number(e.extraPrice) || 0)
		row.totalAmount += unitPrice * e.qty
		if (!e.paid) row.allPaid = false
	}
	const rows = [...map.values()]
	let paidCount = 0
	let unpaidAmount = 0
	let totalAmount = 0
	for (const r of rows) {
		totalAmount += r.totalAmount
		if (r.allPaid) paidCount += 1
		else
			unpaidAmount += r.items
				.filter((i) => !i.paid)
				.reduce((s, i) => s + (i.price + Math.max(0, Number(i.extraPrice) || 0)) * i.qty, 0)
	}
	return { rows, paidCount, unpaidAmount, totalAmount }
}

export function formatOrderShare(order: OrderState, mode: 'shop' | 'billing'): string {
	if (order.entries.length === 0) {
		return `🧋 **${order.shopName}** 目前尚無人點餐`
	}
	if (mode === 'shop') {
		const { rows, totalQty, totalAmount } = summarizeForShop(order.entries)
		const lines = [`🧋 **${order.shopName} — 店家品項彙總**${order.closed ? '（已截單）' : ''}`]
		for (const r of rows) {
			const noteStr = r.note ? `（${r.note}）` : ''
			const priceStr = r.price > 0 ? ` — $${r.subtotal}` : ''
			lines.push(`• ${r.itemName}${noteStr} × ${r.qty}${priceStr}`)
		}
		lines.push(`合計：共 ${totalQty} 份${totalAmount > 0 ? `，總金額 $${totalAmount}` : ''}`)
		return lines.join('\n')
	}
	const { rows, paidCount, unpaidAmount, totalAmount } = summarizeByPerson(order.entries)
	const lines = [`💰 **${order.shopName} — 個人收款清單**（已收 ${paidCount}/${rows.length} 人）`]
	if (order.payInfo) lines.push(`📌 收款方式：${order.payInfo}`)
	for (const r of rows) {
		const mark = r.allPaid ? '✅' : '⏳'
		const detail = r.items
			.map((i) => {
				const extra = Number(i.extraPrice) || 0
				return `${i.itemName}${i.note ? `(${i.note})` : ''}${extra > 0 ? `+$${extra}` : ''}${i.qty > 1 ? `×${i.qty}` : ''}`
			})
			.join('、')
		lines.push(`${mark} ${r.name}：$${r.totalAmount}（${detail}）`)
	}
	lines.push(`總計 $${totalAmount}｜待收 $${unpaidAmount}`)
	return lines.join('\n')
}

// ── 2. 🎲 隨機分組（Team Building / 尾牙桌次）──────────────────

export interface TeamState {
	title: string
	members: WelfareMember[]
	extraNames: string[]
	groupCount: number
	groups: string[][]
	lastShuffledBy: string | null
	lastShuffledAt: number
}

export function newTeamState(): TeamState {
	return {
		title: '活動隨機分組',
		members: [],
		extraNames: [],
		groupCount: 2,
		groups: [],
		lastShuffledBy: null,
		lastShuffledAt: 0,
	}
}

export function shuffleIntoGroups(
	names: string[],
	count: number,
	mode: 'byGroups' | 'bySize' = 'byGroups',
): string[][] {
	const clean = names.map((s) => s.trim()).filter(Boolean)
	if (clean.length === 0) return []
	const k =
		mode === 'bySize'
			? Math.max(1, Math.ceil(clean.length / Math.max(2, Math.min(20, Math.floor(count) || 2))))
			: Math.max(2, Math.min(12, Math.floor(count) || 2))
	const copy = [...clean]
	for (let i = copy.length - 1; i > 0; i -= 1) {
		const j = randomInt(i + 1)
		const tmp = copy[i]
		copy[i] = copy[j]
		copy[j] = tmp
	}
	const groups: string[][] = Array.from({ length: k }, () => [])
	copy.forEach((name, idx) => {
		groups[idx % k].push(name)
	})
	return groups.filter((g) => g.length > 0)
}

export function formatTeamsShare(team: TeamState): string {
	if (team.groups.length === 0) return `🎲 **${team.title}** 尚未產生分組結果`
	const lines = [`🎲 **${team.title}**（共 ${team.groups.length} 組）`]
	team.groups.forEach((g, i) => {
		lines.push(`• 第 ${i + 1} 組（${g.length} 人）：${g.join('、')}`)
	})
	return lines.join('\n')
}

// ── 3. 🎡 尾牙／活動批次抽獎 ───────────────────────────────────

export interface PrizeWinnerRecord {
	prize: string
	names: string[]
	at: number
	by: string
}

export function drawMultipleItems(
	items: string[],
	count: number,
	noRepeat: boolean,
): { picked: string[]; remaining: string[] } {
	const pool = [...items]
	const n = Math.max(1, Math.min(20, Math.floor(count) || 1))
	const picked: string[] = []
	if (pool.length === 0) return { picked, remaining: pool }
	if (noRepeat) {
		const actual = Math.min(n, pool.length)
		for (let i = 0; i < actual; i += 1) {
			const idx = randomInt(pool.length)
			picked.push(pool[idx])
			pool.splice(idx, 1)
		}
		return { picked, remaining: pool }
	}
	for (let i = 0; i < n; i += 1) {
		picked.push(pool[randomInt(pool.length)])
	}
	return { picked, remaining: pool }
}

// ── 4. 📊 福委會民調範本 ───────────────────────────────────────

export const POLL_TEMPLATES: Record<
	string,
	{ title: string; multi: boolean; anonymous: boolean; capacity: number | null; options: string[] }
> = {
	dinner: {
		title: '本月部門聚餐時間',
		multi: true,
		anonymous: false,
		capacity: null,
		options: ['週三晚上', '週四晚上', '週五晚上', '週五中午'],
	},
	trip: {
		title: '員工旅遊地點調查',
		multi: false,
		anonymous: false,
		capacity: null,
		options: ['宜蘭礁溪', '台中日月潭', '台南美食行', '澎湖跳島'],
	},
	signup: {
		title: '週五羽球社活動報名（限額 8 人）',
		multi: false,
		anonymous: false,
		capacity: 8,
		options: ['🙋 我要報名', '👀 先觀望'],
	},
	survey: {
		title: '福委會活動滿意度（匿名）',
		multi: false,
		anonymous: true,
		capacity: null,
		options: ['非常滿意 👍', '滿意 🙂', '普通 😐', '有改進建議 💬'],
	},
}
