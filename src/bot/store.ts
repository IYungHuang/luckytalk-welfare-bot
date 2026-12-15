// SQLite 存放投票資料。用 Node 內建 node:sqlite（Node ≥ 22.5）。

import { DatabaseSync } from 'node:sqlite'

export interface PollRow {
	id: number
	commandInteractionId: string
	roomId: number
	threadRootId: string | null
	messageId: number | null
	creatorUid: string
	title: string
	multi: boolean
	closed: boolean
	/** [§19.1 v0.9.1] 發起當下的群組人數；舊資料為 null */
	memberCount: number | null
}

export interface OptionRow {
	value: string
	label: string
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS polls (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	command_interaction_id TEXT NOT NULL UNIQUE,
	room_id INTEGER NOT NULL,
	thread_root_id TEXT,
	message_id INTEGER,
	creator_uid TEXT NOT NULL,
	title TEXT NOT NULL,
	multi INTEGER NOT NULL,
	closed INTEGER NOT NULL DEFAULT 0,
	created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS ix_polls_message ON polls (room_id, message_id);
CREATE TABLE IF NOT EXISTS poll_options (
	poll_id INTEGER NOT NULL REFERENCES polls(id),
	idx INTEGER NOT NULL,
	value TEXT NOT NULL,
	label TEXT NOT NULL,
	PRIMARY KEY (poll_id, idx)
);
CREATE TABLE IF NOT EXISTS votes (
	poll_id INTEGER NOT NULL REFERENCES polls(id),
	uid TEXT NOT NULL,
	value TEXT NOT NULL,
	PRIMARY KEY (poll_id, uid, value)
);
CREATE TABLE IF NOT EXISTS processed_interactions (
	interaction_id TEXT PRIMARY KEY,
	poll_id INTEGER NOT NULL,
	at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS meta (
	key TEXT PRIMARY KEY,
	value TEXT NOT NULL
);
`

type Row = Record<string, unknown>

function toPoll(r: Row): PollRow {
	return {
		id: Number(r.id),
		commandInteractionId: String(r.command_interaction_id),
		roomId: Number(r.room_id),
		threadRootId: r.thread_root_id === null ? null : String(r.thread_root_id),
		messageId: r.message_id === null ? null : Number(r.message_id),
		creatorUid: String(r.creator_uid),
		title: String(r.title),
		multi: Number(r.multi) === 1,
		closed: Number(r.closed) === 1,
		memberCount: r.member_count == null ? null : Number(r.member_count),
	}
}

export class Store {
	readonly db: DatabaseSync

	constructor(path: string) {
		this.db = new DatabaseSync(path)
		this.db.exec('PRAGMA foreign_keys = ON')
		if (path !== ':memory:') this.db.exec('PRAGMA journal_mode = WAL')
		this.db.exec(SCHEMA)
		// 舊庫補欄位（v0.9.1 之前建的投票沒有人數）
		const cols = this.db.prepare('PRAGMA table_info(polls)').all() as Row[]
		if (!cols.some((c) => c.name === 'member_count'))
			this.db.exec('ALTER TABLE polls ADD COLUMN member_count INTEGER')
	}

	close(): void {
		this.db.close()
	}

	/** 同步交易：fn 丟例外就 rollback */
	tx<T>(fn: () => T): T {
		this.db.exec('BEGIN IMMEDIATE')
		try {
			const r = fn()
			this.db.exec('COMMIT')
			return r
		} catch (e) {
			this.db.exec('ROLLBACK')
			throw e
		}
	}

	/** 以指令的 interactionId 冪等建立：同一個指令重送時回既有那一筆 */
	createPoll(p: {
		commandInteractionId: string
		roomId: number
		threadRootId: string | null
		creatorUid: string
		title: string
		multi: boolean
		options: string[]
		memberCount: number | null
	}): PollRow {
		return this.tx(() => {
			const existing = this.db
				.prepare('SELECT * FROM polls WHERE command_interaction_id = ?')
				.get(p.commandInteractionId) as Row | undefined
			if (existing) return toPoll(existing)
			const r = this.db
				.prepare(
					`INSERT INTO polls (command_interaction_id, room_id, thread_root_id, creator_uid, title, multi, member_count, created_at)
					 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
				)
				.run(
					p.commandInteractionId,
					p.roomId,
					p.threadRootId,
					p.creatorUid,
					p.title,
					p.multi ? 1 : 0,
					p.memberCount,
					Date.now(),
				)
			const id = Number(r.lastInsertRowid)
			const ins = this.db.prepare(
				'INSERT INTO poll_options (poll_id, idx, value, label) VALUES (?, ?, ?, ?)',
			)
			p.options.forEach((label, i) => ins.run(id, i, `o${i}`, label))
			return this.getPoll(id)!
		})
	}

	setMessageId(pollId: number, messageId: number): void {
		this.db.prepare('UPDATE polls SET message_id = ? WHERE id = ?').run(messageId, pollId)
	}

	getPoll(id: number): PollRow | undefined {
		const r = this.db.prepare('SELECT * FROM polls WHERE id = ?').get(id) as Row | undefined
		return r ? toPoll(r) : undefined
	}

	pollByMessage(roomId: number, messageId: number): PollRow | undefined {
		const r = this.db
			.prepare('SELECT * FROM polls WHERE room_id = ? AND message_id = ?')
			.get(roomId, messageId) as Row | undefined
		return r ? toPoll(r) : undefined
	}

	options(pollId: number): OptionRow[] {
		return (
			this.db
				.prepare('SELECT value, label FROM poll_options WHERE poll_id = ? ORDER BY idx')
				.all(pollId) as Row[]
		).map((r) => ({ value: String(r.value), label: String(r.label) }))
	}

	/** 記一筆已處理的互動。回 false＝之前處理過（契約 §1.3 Q7：至少一次，BOT 自行去重） */
	markProcessed(interactionId: string, pollId: number): boolean {
		const r = this.db
			.prepare(
				'INSERT OR IGNORE INTO processed_interactions (interaction_id, poll_id, at) VALUES (?, ?, ?)',
			)
			.run(interactionId, pollId, Date.now())
		return Number(r.changes) === 1
	}

	replaceVotes(pollId: number, uid: string, values: string[]): void {
		this.db.prepare('DELETE FROM votes WHERE poll_id = ? AND uid = ?').run(pollId, uid)
		const ins = this.db.prepare('INSERT INTO votes (poll_id, uid, value) VALUES (?, ?, ?)')
		for (const v of values) ins.run(pollId, uid, v)
	}

	votesOf(pollId: number, uid: string): string[] {
		return (
			this.db
				.prepare('SELECT value FROM votes WHERE poll_id = ? AND uid = ? ORDER BY value')
				.all(pollId, uid) as Row[]
		).map((r) => String(r.value))
	}

	counts(pollId: number): Map<string, number> {
		const rows = this.db
			.prepare('SELECT value, COUNT(*) AS n FROM votes WHERE poll_id = ? GROUP BY value')
			.all(pollId) as Row[]
		return new Map(rows.map((r) => [String(r.value), Number(r.n)]))
	}

	voterCount(pollId: number): number {
		const r = this.db
			.prepare('SELECT COUNT(DISTINCT uid) AS n FROM votes WHERE poll_id = ?')
			.get(pollId) as Row
		return Number(r.n)
	}

	closePoll(pollId: number): void {
		this.db.prepare('UPDATE polls SET closed = 1 WHERE id = ?').run(pollId)
	}

	getMeta(key: string): string | undefined {
		const r = this.db.prepare('SELECT value FROM meta WHERE key = ?').get(key) as Row | undefined
		return r ? String(r.value) : undefined
	}

	setMeta(key: string, value: string): void {
		this.db
			.prepare(
				'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
			)
			.run(key, value)
	}
}
