// 投票 BOT 入口。BASE_URL=http://127.0.0.1:8787 BOT_TOKEN=... npm run bot

import { pathToFileURL } from 'node:url'
import { ApiClient } from './apiClient'
import { loadConfig, type BotConfig } from './config'
import { EditQueue } from './editQueue'
import { COMMAND_NAME, Handlers } from './handlers'
import { runPoller } from './poller'
import { Store } from './store'

export interface RunningBot {
	store: Store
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
	const handlers = new Handlers(api, store, edits, log)

	// [§19.1] 註冊斜線指令；name 只能用 [a-z0-9_-]
	const r = await api.setCommands([
		{ name: COMMAND_NAME, description: '發起投票', argsHint: '標題 | 選項1 | 選項2 [--multi]' },
	])
	if (r.code !== 1) throw new Error(`commands/set 失敗 code=${r.code}`)

	const ac = new AbortController()
	const loop = runPoller({
		api,
		store,
		handle: (u) => handlers.handle(u),
		signal: ac.signal,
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
