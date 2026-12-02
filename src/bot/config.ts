// 只認 BASE_URL 與 BOT_TOKEN。換接真後端時只改這兩個值。

export interface BotConfig {
	baseUrl: string
	token: string
	dbPath: string
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): BotConfig {
	const baseUrl = env.BASE_URL
	const token = env.BOT_TOKEN
	if (!baseUrl) throw new Error('缺少 BASE_URL')
	if (!token) throw new Error('缺少 BOT_TOKEN')
	return { baseUrl, token, dbPath: env.DB_PATH ?? './vote.db' }
}
