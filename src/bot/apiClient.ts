// BOT 端點的 HTTP 客戶端（契約 §0.2、§4）。只認 BASE_URL 與 token。

import type {
	BotCommand,
	EditRequest,
	EditResult,
	Envelope,
	SendRequest,
	SendResult,
	Update,
} from '../contract/types'

export class ApiError extends Error {
	constructor(
		public status: number,
		public code: number | null,
	) {
		super(`HTTP ${status} code ${code}`)
	}
}

export class Superseded extends Error {}

export type Sleep = (ms: number, signal?: AbortSignal) => Promise<void>

export const realSleep: Sleep = (ms, signal) =>
	new Promise((resolve, reject) => {
		const t = setTimeout(resolve, ms)
		signal?.addEventListener('abort', () => {
			clearTimeout(t)
			reject(signal.reason)
		})
	})

export class ApiClient {
	constructor(
		private baseUrl: string,
		private token: string,
		private sleep: Sleep = realSleep,
		private maxRetries = 5,
	) {}

	private async call<T>(
		method: string,
		path: string,
		body?: unknown,
		signal?: AbortSignal,
	): Promise<Envelope<T>> {
		for (let attempt = 0; ; attempt++) {
			const res = await fetch(this.baseUrl.replace(/\/$/, '') + path, {
				method,
				signal,
				headers: {
					Authorization: `Bot ${this.token}`,
					...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
				},
				body: body === undefined ? undefined : JSON.stringify(body),
			})
			const text = await res.text()
			const env = text ? (JSON.parse(text) as Envelope<T>) : null
			// [§0.2] 429 必帶 Retry-After（秒）。照它等，再重送
			if (res.status === 429 && attempt < this.maxRetries) {
				const sec = Number(res.headers.get('retry-after') ?? '1')
				await this.sleep(Math.max(1, Number.isFinite(sec) ? sec : 1) * 1000, signal)
				continue
			}
			if (res.status === 409) throw new Superseded() // [§4.2] 被同一支 BOT 的新請求取代
			if (res.status !== 200 || !env) throw new ApiError(res.status, env?.code ?? null)
			return env // 業務錯誤（code ≠ 1）交給呼叫端判斷
		}
	}

	getUpdates(offset: number | undefined, timeout: number, signal?: AbortSignal) {
		const q = new URLSearchParams({ timeout: String(timeout) })
		if (offset !== undefined) q.set('offset', String(offset))
		return this.call<Update[]>('GET', `/api/bot/v1/updates?${q}`, undefined, signal)
	}

	send(req: SendRequest) {
		return this.call<SendResult>('POST', '/api/bot/v1/messages/send', req)
	}

	edit(req: EditRequest) {
		return this.call<EditResult>('POST', '/api/bot/v1/messages/edit', req)
	}

	ack(interactionId: string, text?: string) {
		return this.call<null>('POST', '/api/bot/v1/interactions/ack', {
			interactionId,
			...(text ? { text } : {}),
		})
	}

	setCommands(commands: BotCommand[]) {
		return this.call<{ commands: BotCommand[] }>('POST', '/api/bot/v1/commands/set', { commands })
	}
}
