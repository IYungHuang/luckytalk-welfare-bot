// §17 按鈕開啟 H5：set-web-app-domains（§17.1）、launch 與 initData 簽章（§17.3）。
// 假後端沒做：§17.6 平台停用與封鎖網域（I15／I16／M11），BotItem.webAppSuspended 恆 false。
// 也沒做 §19.3 1-on-1 私聊房的綁定豁免與 allowDirectMessage → I4（W13）。

import { createHmac } from 'node:crypto'
import { Code } from '../contract/types'
import { fail, ok, type BotRec, type HttpResult, type State } from './state'

/** [§17.3] secretKey = HMAC_SHA256(key = "LTWebAppData", message = apiToken)，原始 32 位元組 */
export function deriveSecretKey(apiToken: string): Buffer {
	return createHmac('sha256', 'LTWebAppData').update(apiToken, 'utf8').digest()
}

/** [§17.3] 鍵名字母序；dataCheckString 用原值，initData 用 encodeURIComponent（空白 %20） */
export function buildInitData(
	fields: Record<string, string>,
	secretKey: Buffer,
): { initData: string; hash: string } {
	const keys = Object.keys(fields).sort()
	const dcs = keys.map((k) => `${k}=${fields[k]}`).join('\n')
	const hash = createHmac('sha256', secretKey).update(dcs, 'utf8').digest('hex')
	const initData =
		keys.map((k) => `${k}=${encodeURIComponent(fields[k])}`).join('&') + `&hash=${hash}`
	return { initData, hash }
}

/** [§17.3] ltWebAppData 放進 URL hash fragment */
export function appendLaunchFragment(url: string, initData: string): string {
	const param = `ltWebAppData=${encodeURIComponent(initData)}`
	const i = url.indexOf('#')
	if (i < 0) return `${url}#${param}`
	if (url.endsWith('#') || url.endsWith('&')) return url + param
	return `${url}&${param}`
}

const IPV6ISH = /[:[\]]/
/** [§17.1] 純主機名：RFC 1123、≤ 253、含 `.`、末段非純數字、非 IP／localhost */
export function isValidWebAppDomain(d: string): boolean {
	if (typeof d !== 'string' || d.length < 1 || d.length > 253) return false
	if (d.toLowerCase() === 'localhost' || IPV6ISH.test(d)) return false
	const labels = d.split('.')
	if (labels.length < 2) return false
	if (!labels.every((l) => /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(l))) return false
	const last = labels[labels.length - 1]
	// 末段純數字（IPv4 與十進位／八進位寫法）或 0x 十六進位都算 IP
	if (/^\d+$/.test(last) || /^0x[0-9a-f]*$/i.test(last)) return false
	if (labels.every((l) => /^(0x[0-9a-f]+|\d+)$/i.test(l))) return false
	return true
}

function botItem(bot: BotRec) {
	return {
		id: bot.botId,
		uid: bot.uid,
		name: bot.name,
		enabled: bot.enabled,
		replyEnabled: bot.replyEnabled,
		webAppDomains: [...bot.webAppDomains],
		webAppSuspended: false,
	}
}

/** [§17.1] POST /api/bot/set-web-app-domains { id, domains } */
export function setWebAppDomains(state: State, uid: string, form: URLSearchParams): HttpResult {
	const bot = state.bots.get(Number(form.get('id')))
	if (!bot) return fail(Code.M3_NO_BOT)
	if (!uid || bot.owner !== uid) return fail(Code.M1_FORBIDDEN)
	const raw = form.get('domains')
	if (raw === null) return fail(Code.M9_BAD_DOMAINS)
	let list: unknown
	try {
		list = JSON.parse(raw)
	} catch {
		return fail(Code.M9_BAD_DOMAINS)
	}
	if (!Array.isArray(list) || list.length > 5) return fail(Code.M9_BAD_DOMAINS)
	if (!list.every((d) => typeof d === 'string' && isValidWebAppDomain(d)))
		return fail(Code.M9_BAD_DOMAINS)
	const lower = (list as string[]).map((d) => d.toLowerCase())
	if (new Set(lower).size !== lower.length) return fail(Code.M9_BAD_DOMAINS)
	bot.webAppDomains = lower
	return ok(botItem(bot))
}

const LANGS = new Set(['zh-TW', 'zh-CN', 'en'])

/** [§17.3] 落單代理字元換成 U+FFFD（tsconfig lib 沒有 String.prototype.toWellFormed） */
const wellFormed = (s: string) =>
	s.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '\uFFFD')

/** [§17.3] nickName：群組暱稱 trim 後非空取原值，否則個人暱稱，否則 "" */
function displayName(state: State, roomId: number, uid: string): string {
	const group = state.rooms.get(roomId)?.nicks.get(uid) ?? ''
	if (group.trim()) return group
	const own = state.users.get(uid)?.nickName ?? ''
	return own.trim() ? own : ''
}

/** [§17.3] avatarUrl 對照表，由上而下取第一個符合的列 */
export function avatarUrl(site: string, avatar: string | null | undefined): string {
	if (!avatar) return ''
	if (avatar.startsWith('#')) return ''
	if (avatar.startsWith('https://')) return avatar
	if (avatar.startsWith('/luckyTalk/') || avatar.startsWith('/resource/')) return site + avatar
	if (avatar.includes('default_avatar')) return `${site}/luckyTalk/default_avatar/${avatar}`
	return `${site}/resource/${avatar}`
}

/** [§17.3] POST /api/bot/webapp/launch { roomId, messageId, buttonId, lang? } */
export function launch(state: State, uid: string, form: URLSearchParams): HttpResult {
	// 1. 限流：每人每分鐘 20 次
	if (state.limiter.hit(`webapp-launch:${uid}`, 20, 60_000) !== null)
		return fail(Code.I7_TOO_FREQUENT)
	const roomId = Number(form.get('roomId'))
	const messageId = Number(form.get('messageId'))
	const buttonId = form.get('buttonId') ?? ''
	// 2. 有效成員
	const room = state.rooms.get(roomId)
	if (!room || !room.members.has(uid)) return fail(Code.I2_NOT_MEMBER)
	// 3. 訊息存在、在該房、未撤回、為 BOT 訊息
	const msg = state.messages.get(messageId)
	if (!msg || msg.roomId !== roomId || msg.withdrawn || msg.botId === null)
		return fail(Code.I3_BAD_MESSAGE)
	// 4. BOT 可用（假後端的 token 一律在，視同 web_app_secret_enc 非 null）
	const bot = state.bots.get(msg.botId)
	if (!bot || !bot.enabled || !bot.replyEnabled || !bot.token || !room.bots.has(bot.botId))
		return fail(Code.I4_BOT_UNAVAILABLE)
	// 5. §17.6 停用：假後端未實作
	// 6. 按鈕存在且帶 webApp，主機仍在清單內
	const button = msg.buttons?.flat().find((b) => b.id === buttonId)
	if (!button?.webApp) return fail(Code.I5_BAD_OPTION)
	const target = new URL(button.webApp.url)
	if (!bot.webAppDomains.includes(target.hostname.toLowerCase())) return fail(Code.I5_BAD_OPTION)
	// 7. §17.6 封鎖網域：假後端未實作
	// 8. allowedUids
	if (button.allowedUids && !button.allowedUids.includes(uid)) return fail(Code.I6_NOT_ALLOWED)

	const authDate = Math.floor(state.clock.now() / 1000)
	const lang = form.get('lang')
	const user = JSON.stringify({
		nickName: wellFormed(displayName(state, roomId, uid)),
		avatarUrl: avatarUrl(state.siteOrigin, state.users.get(uid)?.avatar),
	})
	const fields: Record<string, string> = {
		authDate: String(authDate),
		buttonId,
		// v0.11.0：人類成員數（members 只放人類）與觸發者本人的身分
		memberCount: String(room.members.size),
		messageId: String(messageId),
		role: room.owner === uid ? 'owner' : 'member',
		roomId: String(roomId),
		uid,
		user,
	}
	if (lang !== null && LANGS.has(lang)) fields.lang = lang
	const { initData } = buildInitData(fields, deriveSecretKey(bot.token))
	return ok({
		launchUrl: appendLaunchFragment(button.webApp.url, initData),
		origin: target.origin,
		title: button.webApp.title || button.label,
		expiresAt: authDate * 1000 + 300_000,
	})
}
