// Cloud Firestore 通用文件儲存抽象層（附帶記憶體實作供單元測試）

import { Firestore } from '@google-cloud/firestore'

export interface KvBackend {
	readonly kind: 'firestore' | 'memory'
	list<T extends Record<string, unknown>>(
		collection: string,
	): Promise<Array<{ id: string; data: T }>>
	get<T extends Record<string, unknown>>(collection: string, id: string): Promise<T | undefined>
	set(collection: string, id: string, data: Record<string, unknown>): Promise<void>
	close(): Promise<void>
}

export function sanitizeDocId(id: string): string {
	return id.replace(/\//g, '__').slice(0, 500) || '_empty_'
}

export class FirestoreKvBackend implements KvBackend {
	readonly kind = 'firestore' as const
	private readonly db: Firestore
	private readonly prefix: string

	constructor(opts: { projectId?: string; databaseId?: string; prefix?: string } = {}) {
		this.db = new Firestore({
			...(opts.projectId ? { projectId: opts.projectId } : {}),
			...(opts.databaseId ? { databaseId: opts.databaseId } : {}),
			ignoreUndefinedProperties: true,
		})
		this.prefix = opts.prefix ?? process.env.FIRESTORE_PREFIX ?? 'lt_'
	}

	private col(name: string) {
		return this.db.collection(`${this.prefix}${name}`)
	}

	async list<T extends Record<string, unknown>>(
		collection: string,
	): Promise<Array<{ id: string; data: T }>> {
		const snap = await this.col(collection).get()
		return snap.docs.map((d) => ({ id: d.id, data: d.data() as T }))
	}

	async get<T extends Record<string, unknown>>(
		collection: string,
		id: string,
	): Promise<T | undefined> {
		const doc = await this.col(collection).doc(sanitizeDocId(id)).get()
		return doc.exists ? (doc.data() as T) : undefined
	}

	async set(collection: string, id: string, data: Record<string, unknown>): Promise<void> {
		await this.col(collection).doc(sanitizeDocId(id)).set(data)
	}

	async close(): Promise<void> {
		await this.db.terminate()
	}
}

export class MemoryKvBackend implements KvBackend {
	readonly kind = 'memory' as const
	private readonly cols = new Map<string, Map<string, Record<string, unknown>>>()

	private col(name: string) {
		let m = this.cols.get(name)
		if (!m) {
			m = new Map()
			this.cols.set(name, m)
		}
		return m
	}

	async list<T extends Record<string, unknown>>(
		collection: string,
	): Promise<Array<{ id: string; data: T }>> {
		return [...this.col(collection).entries()].map(([id, data]) => ({
			id,
			data: structuredClone(data) as T,
		}))
	}

	async get<T extends Record<string, unknown>>(
		collection: string,
		id: string,
	): Promise<T | undefined> {
		const data = this.col(collection).get(sanitizeDocId(id))
		return data ? (structuredClone(data) as T) : undefined
	}

	async set(collection: string, id: string, data: Record<string, unknown>): Promise<void> {
		this.col(collection).set(sanitizeDocId(id), structuredClone(data))
	}

	async close(): Promise<void> {
		// no-op
	}
}
