// 投票 BOT 入口。BASE_URL=http://127.0.0.1:8787 BOT_TOKEN=... npm run bot

import { pathToFileURL } from 'node:url'
import { ApiClient } from './apiClient.js'
import { loadConfig, type BotConfig } from './config.js'
import { EditQueue } from './editQueue.js'
import { COMMAND_NAME, Handlers } from './handlers.js'
import { offsetKeyFor, runPoller } from './poller.js'
import { Store } from './store.js'
import { VERIFY_COMMANDS } from './verifyHandlers.js'
import { startWebhookServer } from './webhookServer.js'

export interface RunningBot {
	store: Store
	webhookUrl?: string
	/** 等所有排隊中的編輯送完 */
	idle(): Promise<void>
	stop(): Promise<void>
}

export async function startBot(
	cfg: BotConfig,
	opts: { log?: (msg: string) => void; pollTimeoutSec?: number } = {},
): Promise<RunningBot> {
	const log = opts.log ?? ((m: string) => console.log(`[vote-bot] ${m}`))
	const api = new ApiClient(cfg.baseUrl, cfg.token)
	const store = new Store(cfg.dbPath)
	const edits = new EditQueue(api, log)
	const handlers = new Handlers(api, store, edits, log, {
		h5Url: cfg.h5Url,
		reactionEmoji: cfg.reactionEmoji,
	})

	// [§19.1] 註冊斜線指令；name 只能用 [a-z0-9_-]（至多 20 個）
	const r = await api.setCommands([
		{ name: COMMAND_NAME, description: '發起投票', argsHint: '標題 | 選項1 | 選項2 [--multi]' },
		...VERIFY_COMMANDS,
	])
	if (r.code !== 1) throw new Error(`commands/set 失敗 code=${r.code}`)

	if (cfg.mode === 'webhook') {
		if (!cfg.webhookSecret) throw new Error('webhook 模式缺少 webhookSecret')
		const wh = await startWebhookServer({
			port: cfg.webhookPort ?? 8790,
			path: cfg.webhookPath ?? '/webhook',
			secret: cfg.webhookSecret,
			store,
			handle: (u) => handlers.handle(u),
			log,
		})
		return {
			store,
			webhookUrl: wh.url,
			idle: () => edits.idle(),
			async stop() {
				await wh.close()
				await edits.idle()
				store.close()
			},
		}
	}

	const ac = new AbortController()
	const loop = runPoller({
		api,
		store,
		handle: (u) => handlers.handle(u),
		signal: ac.signal,
		offsetKey: offsetKeyFor(cfg.baseUrl, cfg.token),
		timeoutSec: opts.pollTimeoutSec,
		log,
	})

	return {
		store,
		idle: () => edits.idle(),
		async stop() {
			ac.abort()
			await loop
			await edits.idle()
			store.close()
		},
	}
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	const bot = await startBot(loadConfig())
	console.log('[vote-bot] 已啟動')
	const shutdown = () => bot.stop().then(() => process.exit(0))
	process.on('SIGINT', shutdown)
	process.on('SIGTERM', shutdown)
}
