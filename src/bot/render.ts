// 投票卡片的內文與元件。
// 票數條放在程式碼區塊裡：契約 §15.2 不支援表格，程式碼區塊才等寬。
// 條與票數放在選項名之前：中文字在等寬字型裡也不是半形寬，放後面才對得齊。

import type { BotComponent, Button } from '../contract/types'
import type { PollRow } from './store'
import type { OptionTally } from './tally'

export const END_LABEL = '結束投票'
export const SELECT_ID = 'pick'
export const END_ID = 'end'
const BAR_WIDTH = 10

/** 跳脫所有 ASCII 標點：契約 §15.2「反斜線跳脫 \* → *」 */
export function escapeMarkdown(s: string): string {
	return s.replace(/[!-/:-@[-`{-~]/g, (c) => '\\' + c)
}

function bars(options: OptionTally[], voters: number): string {
	const w = String(Math.max(0, ...options.map((o) => o.count))).length
	return options
		.map((o) => {
			const ratio = voters === 0 ? 0 : o.count / voters
			const filled = Math.round(ratio * BAR_WIDTH)
			const bar = '█'.repeat(filled) + '░'.repeat(BAR_WIDTH - filled)
			const pct = String(Math.round(ratio * 100)).padStart(3)
			return `${bar} ${String(o.count).padStart(w)} 票 ${pct}%  ${o.label}`
		})
		.join('\n')
}

export interface Card {
	content: string
	components: BotComponent[] | null
	buttons: Button[][] | null
}

export function renderPoll(poll: PollRow, options: OptionTally[], voters: number): Card {
	const mode = poll.multi ? '複選' : '單選'
	const head = `**📊 ${escapeMarkdown(poll.title)}**（${poll.closed ? '已結束' : mode}）`
	const body = '```\n' + bars(options, voters) + '\n```'
	// 分母是發起當下的人數（契約 §19.1 memberCount），之後有人進出不更新
	const turnout = poll.memberCount === null ? `${voters} 人` : `${voters}／${poll.memberCount} 人`

	if (poll.closed) {
		const max = Math.max(0, ...options.map((o) => o.count))
		const top =
			max === 0
				? '無'
				: options
						.filter((o) => o.count === max)
						.map((o) => o.label)
						.join('、')
		return {
			content: `${head}\n${body}\n投票已結束，共 ${turnout}投票。最高票：${escapeMarkdown(top)}`,
			components: null,
			buttons: null,
		}
	}

	return {
		content:
			`${head}\n${body}\n${turnout}已投票。` +
			`用下方選單投票，重選即改票。發起人可按「${END_LABEL}」。`,
		components: [
			{
				kind: 'select',
				id: SELECT_ID,
				placeholder: poll.multi ? '選擇一或多個選項' : '選擇一個選項',
				options: options.map((o) => ({ value: o.value, label: o.label })),
				minValues: 1,
				maxValues: poll.multi ? options.length : 1,
			},
		],
		buttons: [[{ id: END_ID, label: END_LABEL, style: 'danger', allowedUids: [poll.creatorUid] }]],
	}
}

/** ack text：trim 後 ≤ 100 UTF-16 code unit（契約 §9.5）。不切開代理對 */
export function clampAckText(s: string): string {
	if (s.length <= 100) return s
	let out = ''
	for (const ch of s) {
		if (out.length + ch.length > 99) break
		out += ch
	}
	return out + '…'
}
