// 只認 BASE_URL 與 BOT_TOKEN。換接真後端時只改這兩個值。

export interface BotConfig {
	baseUrl: string
	token: string
	dbPath: string
	h5Url?: string
	mode?: 'polling' | 'webhook'
	webhookPort?: number
	webhookSecret?: string
	webhookPath?: string
	reactionEmoji?: string
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): BotConfig {
	const baseUrl = env.BASE_URL
	const token = env.BOT_TOKEN
	if (!baseUrl) throw new Error('缺少 BASE_URL')
	if (!token) throw new Error('缺少 BOT_TOKEN')
	const mode = env.BOT_MODE === 'webhook' ? 'webhook' : 'polling'
	const webhookSecret = env.WEBHOOK_SECRET
	if (mode === 'webhook' && !webhookSecret) {
		throw new Error('webhook 模式缺少 WEBHOOK_SECRET')
	}
	return {
		baseUrl,
		token,
		dbPath: env.DB_PATH ?? './vote.db',
		...(env.H5_URL ? { h5Url: env.H5_URL } : {}),
		mode,
		...(mode === 'webhook' ? { webhookPort: Number(env.WEBHOOK_PORT ?? 8790) } : {}),
		...(webhookSecret ? { webhookSecret } : {}),
		webhookPath: env.WEBHOOK_PATH ?? '/webhook',
		reactionEmoji: env.REACTION_EMOJI ?? '👍',
	}
}
