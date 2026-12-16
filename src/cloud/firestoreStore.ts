// Firestore 持久化的 BOT Store：啟動時從 Firestore 載入至記憶體 SQLite，
// 每次變更寫入佇列，並於 Webhook 回傳 200 前 flush 至 Firestore 確保持久化。

import { Store, type OptionRow, type PollRow } from '../bot/store.js'
import type { KvBackend } from './kvBackend.js'

interface PersistedPollDoc {
	id: number
	commandInteractionId: string
	roomId: number
	threadRootId: string | null
	messageId: number | null
	creatorUid: string
	title: string
	multi: boolean
	closed: boolean
	memberCount: number | null
	createdAt: number
	options: OptionRow[]
	votes: Record<string, string[]>
	processedInteractions: Record<string, number>
	updatedAt: number
}

interface PersistedMetaDoc {
	key: string
	value: string
	updatedAt: number
}

const POLLS_COL = 'polls'
const META_COL = 'meta'

export class FirestoreBackedStore extends Store {
	private readonly dirtyPolls = new Set<number>()
	private readonly dirtyMeta = new Set<string>()
	private hydrating = false
	private flushChain: Promise<void> = Promise.resolve()

	constructor(
		private readonly backend: KvBackend,
		private readonly log: (msg: string) => void = (m) => console.log(`[firestore-store] ${m}`),
	) {
		super(':memory:')
	}

	/** 冷啟動時從 Firestore 還原全部投票、去重紀錄與 meta */
	async hydrate(): Promise<void> {
		this.hydrating = true
		try {
			const [metaDocs, pollDocs] = await Promise.all([
				this.backend.list<PersistedMetaDoc & Record<string, unknown>>(META_COL),
				this.backend.list<PersistedPollDoc & Record<string, unknown>>(POLLS_COL),
			])

			this.tx(() => {
				const insMeta = this.db.prepare(
					'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
				)
				for (const { data } of metaDocs) {
					if (typeof data.key === 'string' && typeof data.value === 'string') {
						insMeta.run(data.key, data.value)
					}
				}

				const sorted = [...pollDocs].sort((a, b) => Number(a.data.id) - Number(b.data.id))
				const insPoll = this.db.prepare(
					`INSERT OR REPLACE INTO polls
					 (id, command_interaction_id, room_id, thread_root_id, message_id, creator_uid, title, multi, closed, member_count, created_at)
					 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
				)
				const insOpt = this.db.prepare(
					'INSERT OR REPLACE INTO poll_options (poll_id, idx, value, label) VALUES (?, ?, ?, ?)',
				)
				const insVote = this.db.prepare(
					'INSERT OR REPLACE INTO votes (poll_id, uid, value) VALUES (?, ?, ?)',
				)
				const insProc = this.db.prepare(
					'INSERT OR REPLACE INTO processed_interactions (interaction_id, poll_id, at) VALUES (?, ?, ?)',
				)

				for (const { data: p } of sorted) {
					insPoll.run(
						Number(p.id),
						String(p.commandInteractionId),
						Number(p.roomId),
						p.threadRootId ?? null,
						p.messageId ?? null,
						String(p.creatorUid),
						String(p.title),
						p.multi ? 1 : 0,
						p.closed ? 1 : 0,
						p.memberCount ?? null,
						Number(p.createdAt ?? Date.now()),
					)
					if (Array.isArray(p.options)) {
						p.options.forEach((opt, idx) => {
							insOpt.run(Number(p.id), idx, String(opt.value), String(opt.label))
						})
					}
					if (p.votes && typeof p.votes === 'object') {
						for (const [uid, vals] of Object.entries(p.votes)) {
							if (Array.isArray(vals)) {
								for (const v of vals) insVote.run(Number(p.id), uid, String(v))
							}
						}
					}
					if (p.processedInteractions && typeof p.processedInteractions === 'object') {
						for (const [iid, at] of Object.entries(p.processedInteractions)) {
							insProc.run(iid, Number(p.id), Number(at ?? Date.now()))
						}
					}
				}
			})

			this.log(`hydrated polls=${pollDocs.length} meta=${metaDocs.length} (${this.backend.kind})`)
		} finally {
			this.hydrating = false
		}
	}

	private snapshotPoll(pollId: number): PersistedPollDoc | null {
		const poll = this.getPoll(pollId)
		if (!poll) return null
		const raw = this.db.prepare('SELECT created_at FROM polls WHERE id = ?').get(pollId) as
			{ created_at?: number } | undefined
		const options = this.options(pollId)
		const voteRows = this.db
			.prepare('SELECT uid, value FROM votes WHERE poll_id = ? ORDER BY uid, value')
			.all(pollId) as Array<{ uid: string; value: string }>
		const votes: Record<string, string[]> = {}
		for (const r of voteRows) {
			if (!votes[r.uid]) votes[r.uid] = []
			votes[r.uid].push(r.value)
		}
		const procRows = this.db
			.prepare('SELECT interaction_id, at FROM processed_interactions WHERE poll_id = ?')
			.all(pollId) as Array<{ interaction_id: string; at: number }>
		const processedInteractions: Record<string, number> = {}
		for (const r of procRows) {
			processedInteractions[r.interaction_id] = Number(r.at)
		}
		return {
			...poll,
			createdAt: Number(raw?.created_at ?? Date.now()),
			options,
			votes,
			processedInteractions,
			updatedAt: Date.now(),
		}
	}

	override createPoll(p: {
		commandInteractionId: string
		roomId: number
		threadRootId: string | null
		creatorUid: string
		title: string
		multi: boolean
		options: string[]
		memberCount: number | null
	}): PollRow {
		const row = super.createPoll(p)
		if (!this.hydrating) this.dirtyPolls.add(row.id)
		return row
	}

	override setMessageId(pollId: number, messageId: number): void {
		super.setMessageId(pollId, messageId)
		if (!this.hydrating) this.dirtyPolls.add(pollId)
	}

	override markProcessed(interactionId: string, pollId: number): boolean {
		const ok = super.markProcessed(interactionId, pollId)
		if (ok && !this.hydrating) this.dirtyPolls.add(pollId)
		return ok
	}

	override replaceVotes(pollId: number, uid: string, values: string[]): void {
		super.replaceVotes(pollId, uid, values)
		if (!this.hydrating) this.dirtyPolls.add(pollId)
	}

	override closePoll(pollId: number): void {
		super.closePoll(pollId)
		if (!this.hydrating) this.dirtyPolls.add(pollId)
	}

	override setMeta(key: string, value: string): void {
		super.setMeta(key, value)
		if (!this.hydrating) this.dirtyMeta.add(key)
	}

	/** 將所有待寫入的變更同步到 Firestore（失敗時保留 dirty 鍵供下次重試，且不破壞 flushChain） */
	flush(): Promise<void> {
		const next = this.flushChain.then(async () => {
			if (this.dirtyPolls.size === 0 && this.dirtyMeta.size === 0) return

			const pollIds = [...this.dirtyPolls]
			const metaKeys = [...this.dirtyMeta]
			this.dirtyPolls.clear()
			this.dirtyMeta.clear()

			const results = await Promise.allSettled([
				...pollIds.map(async (id) => {
					const doc = this.snapshotPoll(id)
					if (doc) {
						await this.backend.set(POLLS_COL, String(id), doc as unknown as Record<string, unknown>)
					}
					return { kind: 'poll' as const, id }
				}),
				...metaKeys.map(async (key) => {
					const value = this.getMeta(key)
					if (value !== undefined) {
						const doc: PersistedMetaDoc = { key, value, updatedAt: Date.now() }
						await this.backend.set(META_COL, key, doc as unknown as Record<string, unknown>)
					}
					return { kind: 'meta' as const, key }
				}),
			])

			const errors: unknown[] = []
			results.forEach((r, idx) => {
				if (r.status === 'rejected') {
					errors.push(r.reason)
					if (idx < pollIds.length) this.dirtyPolls.add(pollIds[idx])
					else this.dirtyMeta.add(metaKeys[idx - pollIds.length])
				}
			})
			if (errors.length > 0) {
				throw errors[0]
			}
		})
		// 確保 flushChain 永不卡在 rejected，同時將當次錯誤回傳給呼叫端
		this.flushChain = next.catch(() => {})
		return next
	}
}
