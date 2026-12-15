// 收到 update 之後做的事。

import type { CommandUpdate, InteractionUpdate, Update } from '../contract/types'
import { ApiError, type ApiClient } from './apiClient.js'
import type { EditQueue } from './editQueue.js'
import { parseVoteArgs } from './parseCommand.js'
import { clampAckText, END_ID, renderPoll, SELECT_ID } from './render.js'
import type { PollRow, Store } from './store.js'
import { VoteService } from './tally.js'
import { VerifyHandlers, type VerifyOptions } from './verifyHandlers.js'

export const COMMAND_NAME = 'vote'

export class Handlers {
	private votes: VoteService
	private verify: VerifyHandlers

	constructor(
		private api: ApiClient,
		private store: Store,
		private edits: EditQueue,
		private log: (msg: string) => void = () => {},
		verifyOpts: VerifyOptions = {},
	) {
		this.votes = new VoteService(store)
		this.verify = new VerifyHandlers(api, edits, { ...verifyOpts, log })
	}

	async handle(u: Update): Promise<void> {
		if (u.kind === 'command') return this.onCommand(u)
		if (u.kind === 'interaction') return this.onInteraction(u)
		if (u.kind === 'message') return this.verify.handleMessage(u)
		if (u.kind === 'message_withdrawn') return this.verify.handleWithdrawn(u)
		if (u.kind === 'message_edited') return this.verify.handleEdited(u)
	}

	private async ack(interactionId: string, text: string): Promise<void> {
		try {
			const r = await this.api.ack(interactionId, clampAckText(text))
			// I9＝已逾期：使用者那邊已收到 expired，這裡只記錄
			if (r.code !== 1) this.log(`ack ${interactionId} code=${r.code}`)
		} catch (e) {
			this.log(`ack 例外 ${String(e)}`)
		}
	}

	private card(poll: PollRow) {
		const fresh = this.store.getPoll(poll.id) ?? poll
		const t = this.votes.tally(poll.id)
		return renderPoll(fresh, t.options, t.voters)
	}

	private scheduleEdit(poll: PollRow): void {
		if (poll.messageId === null) return
		this.edits.schedule(poll.id, {
			roomId: poll.roomId,
			messageId: poll.messageId,
			build: () => this.card(poll),
		})
	}

	private async onCommand(u: CommandUpdate): Promise<void> {
		if (u.command !== COMMAND_NAME) return this.verify.handleCommand(u)
		const spec = parseVoteArgs(u.args)
		if (typeof spec === 'string') return this.ack(u.interactionId, spec)

		// 以指令的 interactionId 冪等：同一個指令重送（§1.3 Q7）不會建兩個投票、發兩張卡
		const poll = this.store.createPoll({
			commandInteractionId: u.interactionId,
			roomId: u.roomId,
			threadRootId: u.threadRootId,
			creatorUid: u.presserUid,
			title: spec.title,
			multi: spec.multi,
			options: spec.options,
			// 契約 v0.9.1 前的後端不帶；正整數以外一律當沒有
			memberCount: Number.isInteger(u.memberCount) && u.memberCount > 0 ? u.memberCount : null,
		})
		const card = this.card(poll)
		try {
			const r = await this.api.send({
				clientMsgId: `vote-${u.interactionId}`, // [§1.4] 同一個 clientMsgId 重送回第一次的結果
				roomId: u.roomId,
				...(u.threadRootId ? { threadRootId: u.threadRootId } : {}),
				content: card.content,
				parseMode: 'markdown',
				components: card.components ?? undefined,
				buttons: card.buttons ?? undefined,
			})
			if (r.code !== 1) return this.ack(u.interactionId, `建立投票失敗（錯誤碼 ${r.code}）`)
			this.store.setMessageId(poll.id, r.data.messageId)
		} catch (e) {
			this.log(`send 例外 ${String(e)}`)
			const code = e instanceof ApiError ? e.status : '?'
			return this.ack(u.interactionId, `建立投票失敗（${code}）`)
		}
		// 寫出標題與選項數：第一段是標題，使用者常誤以為是選項（2026-12-02 實測）
		return this.ack(
			u.interactionId,
			`已建立投票「${spec.title}」，${spec.options.length} 個選項（第一段是標題）`,
		)
	}

	private async onInteraction(u: InteractionUpdate): Promise<void> {
		if (u.buttonId.startsWith('v_')) return this.verify.handleInteraction(u)
		const poll = this.store.pollByMessage(u.roomId, u.messageId)
		if (!poll) return this.ack(u.interactionId, '找不到這個投票')

		if (u.buttonId === SELECT_ID) {
			// 先寫庫（去重＋記票），再 ack，最後排編輯：ack 不等編輯，免得超過 10 秒期限
			const r = this.votes.castVote(poll, u.presserUid, u.values ?? [], u.interactionId)
			if (r.status === 'closed') {
				// 卡片若還沒定案（上次最終編輯失敗、或 BOT 重啟過），補送一次
				this.scheduleEdit(poll)
				return this.ack(u.interactionId, '投票已結束')
			}
			if (r.status === 'invalid') return this.ack(u.interactionId, '選項不正確')
			if (r.status === 'duplicate') return this.ack(u.interactionId, '已記錄')
			const labels = this.store
				.options(poll.id)
				.filter((o) => r.values.includes(o.value))
				.map((o) => o.label)
			await this.ack(u.interactionId, `已記錄：${labels.join('、')}`)
			this.scheduleEdit(poll)
			return
		}

		if (u.buttonId === END_ID) {
			const r = this.votes.endPoll(poll, u.presserUid, u.interactionId)
			if (r.status === 'notCreator') return this.ack(u.interactionId, '只有發起人能結束投票')
			if (r.status === 'alreadyClosed' || r.status === 'duplicate') {
				this.scheduleEdit(poll)
				return this.ack(u.interactionId, '投票已結束')
			}
			await this.ack(u.interactionId, '投票已結束')
			this.scheduleEdit(poll) // 最終編輯：components 與 buttons 送 null 移除
			return
		}

		return this.ack(u.interactionId, '不認得這個選項')
	}
}
