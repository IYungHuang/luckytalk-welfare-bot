import { createHmac } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Code } from '../../src/contract/types'
import { manualClock, type ManualClock } from '../../src/fake-backend/clock'
import {
	appendLaunchFragment,
	buildInitData,
	deriveSecretKey,
	isValidWebAppDomain,
} from '../../src/fake-backend/webapp'
import { BOT_ID, BOT_TOKEN, cid, ROOM, startHarness, type Harness } from '../helpers'

// [§17.3] 固定測試向量：逐位元組相符
describe('§17.3 固定測試向量（W9a）', () => {
	const secret = deriveSecretKey('ltbot-0123456789abcdef')
	const r = buildInitData(
		{
			authDate: '1764720000',
			buttonId: 'play',
			lang: 'zh-TW',
			memberCount: '3',
			messageId: '9001',
			role: 'member',
			roomId: '212006',
			uid: '10086',
			user: JSON.stringify({
				nickName: 'A&B=C 🎮 x/y',
				avatarUrl: 'https://lt.example.com/resource/a1b2.png',
			}),
		},
		secret,
	)

	it('secretKey', () => {
		expect(secret.toString('hex')).toBe(
			'4ddd2142dd5d6e9b9b63f27ad65d942247128810b344b5f19d34fe030121dd17',
		)
	})
	it('hash', () => {
		expect(r.hash).toBe('028663c29b368c405695af906f9bf45ab8bcc4453274283871e080e223f9fa7a')
	})
	it('initData', () => {
		expect(r.initData).toBe(
			'authDate=1764720000&buttonId=play&lang=zh-TW&memberCount=3&messageId=9001&role=member&roomId=212006&uid=10086&user=%7B%22nickName%22%3A%22A%26B%3DC%20%F0%9F%8E%AE%20x%2Fy%22%2C%22avatarUrl%22%3A%22https%3A%2F%2Flt.example.com%2Fresource%2Fa1b2.png%22%7D&hash=028663c29b368c405695af906f9bf45ab8bcc4453274283871e080e223f9fa7a',
		)
	})
})

describe('§17.3 launchUrl 片段', () => {
	it('無 # → 補 #ltWebAppData=', () => {
		expect(appendLaunchFragment('https://a.example.com/p', 'x=1')).toBe(
			'https://a.example.com/p#ltWebAppData=x%3D1',
		)
	})
	it('以 # 或 & 結尾 → 直接附加', () => {
		expect(appendLaunchFragment('https://a.example.com/p#', 'x')).toBe(
			'https://a.example.com/p#ltWebAppData=x',
		)
		expect(appendLaunchFragment('https://a.example.com/p#a=1&', 'x')).toBe(
			'https://a.example.com/p#a=1&ltWebAppData=x',
		)
	})
	it('既有 #frag → &ltWebAppData=', () => {
		expect(appendLaunchFragment('https://a.example.com/p#game', 'x')).toBe(
			'https://a.example.com/p#game&ltWebAppData=x',
		)
	})
})

describe('§17.1 網域格式', () => {
	it.each(['app.example.com', 'h5.localtest.me', 'a-b.c'])('合法：%s', (d) => {
		expect(isValidWebAppDomain(d)).toBe(true)
	})
	it.each([
		'http://a.com',
		'127.0.0.1',
		'localhost',
		'a.com:8443',
		'a.com/',
		'*.a.com',
		'a.com.',
		'nodot',
		'a.123',
		'0x7f.1',
		'[::1]',
	])('不合法：%s', (d) => {
		expect(isValidWebAppDomain(d)).toBe(false)
	})
})

describe('§17 端點', () => {
	let h: Harness
	let clock: ManualClock
	const OWNER = 'u1'

	const setDomains = (uid: string, domains: unknown) =>
		h.user(uid, '/api/bot/set-web-app-domains', {
			id: String(BOT_ID),
			domains: typeof domains === 'string' ? domains : JSON.stringify(domains),
		})
	const sendButtons = (buttons: unknown) =>
		h.bot('POST', '/api/bot/v1/messages/send', {
			clientMsgId: cid(),
			roomId: ROOM,
			content: '開 遊戲',
			buttons,
		})
	const launch = (uid: string, messageId: number, extra: Record<string, string> = {}) =>
		h.user(uid, '/api/bot/webapp/launch', {
			roomId: String(ROOM),
			messageId: String(messageId),
			buttonId: 'play',
			...extra,
		})
	const parseLaunch = (launchUrl: string) => {
		const frag = new URL(launchUrl).hash.slice(1)
		const raw = new URLSearchParams(frag.replace(/\+/g, '%2B')).get('ltWebAppData')!
		const fields: Record<string, string> = {}
		for (const kv of raw.split('&')) {
			const i = kv.indexOf('=')
			fields[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1))
		}
		return { raw, fields }
	}
	// H5 後端的驗簽：取全部鍵（排除 hash）依字母序重組
	const verify = (fields: Record<string, string>, token: string) => {
		const { hash, ...rest } = fields
		const dcs = Object.keys(rest)
			.sort()
			.map((k) => `${k}=${rest[k]}`)
			.join('\n')
		const secret = createHmac('sha256', 'LTWebAppData').update(token).digest()
		return createHmac('sha256', secret).update(dcs, 'utf8').digest('hex') === hash
	}

	beforeEach(async () => {
		clock = manualClock(1_764_720_000_000)
		h = await startHarness({ clock, members: ['u1', 'u2'] })
		await h.test('POST', '/__test/bots', {
			botId: BOT_ID,
			uid: 'bot-vote',
			token: BOT_TOKEN,
			owner: OWNER,
		})
		await h.test('POST', '/__test/users', {
			uid: 'u1',
			nickName: 'A&B=C 🎮 x/y',
			avatar: 'a1b2.png',
		})
	})
	afterEach(() => h.fb.close())

	it('W1：擁有者設定與清空；格式不合回 M9；非擁有者 M1；BOT 不存在 M3', async () => {
		let r = await setDomains(OWNER, ['App.Example.com'])
		expect(r.body.code).toBe(Code.OK)
		expect(r.body.data.webAppDomains).toEqual(['app.example.com'])
		expect(r.body.data.webAppSuspended).toBe(false)
		r = await setDomains(OWNER, '[]')
		expect(r.body.data.webAppDomains).toEqual([])
		for (const bad of [['http://a.com'], ['127.0.0.1'], ['localhost'], ['A.COM', 'a.com']]) {
			expect((await setDomains(OWNER, bad)).body.code).toBe(Code.M9_BAD_DOMAINS)
		}
		expect((await setDomains(OWNER, 'not json')).body.code).toBe(Code.M9_BAD_DOMAINS)
		expect((await setDomains(OWNER, ['a.b', 'c.d', 'e.f', 'g.h', 'i.j', 'k.l'])).body.code).toBe(
			Code.M9_BAD_DOMAINS,
		)
		expect((await setDomains('u2', ['a.example.com'])).body.code).toBe(Code.M1_FORBIDDEN)
		const r3 = await h.user(OWNER, '/api/bot/set-web-app-domains', { id: '999', domains: '[]' })
		expect(r3.body.code).toBe(Code.M3_NO_BOT)
	})

	it('W2：webApp 按鈕網域須在清單內、與 url 互斥', async () => {
		await setDomains(OWNER, ['app.example.com'])
		const ok = await sendButtons([
			[
				{
					id: 'play',
					label: '遊戲',
					webApp: { url: 'https://app.example.com/form' },
					allowedUids: ['u1'],
				},
			],
		])
		expect(ok.body.code).toBe(Code.OK)
		const other = await sendButtons([
			[{ id: 'play', label: '遊戲', webApp: { url: 'https://evil.example.com/' } }],
		])
		expect(other.body.code).toBe(Code.I1_BAD_BUTTONS)
		const both = await sendButtons([
			[
				{
					id: 'play',
					label: '遊戲',
					url: 'https://app.example.com/',
					webApp: { url: 'https://app.example.com/' },
				},
			],
		])
		expect(both.body.code).toBe(Code.I1_BAD_BUTTONS)
		for (const webApp of [
			{ url: 'http://app.example.com/' },
			{ url: 'https://app.example.com/', title: '  ' },
			{ url: 'https://app.example.com/', extra: 1 },
			{ url: 'https://u:p@app.example.com/' },
			{ url: 'https://app.example.com/' + 'a'.repeat(2048) },
			{ url: 'https://app.example.com/a\u0085' },
			{ url: 'https://app.example.com/a\u202e' },
			{ url: 'https://app.example.com/a\u2066' },
		]) {
			const r = await sendButtons([[{ id: 'play', label: '遊戲', webApp }]])
			expect(r.body.code, JSON.stringify(webApp)).toBe(Code.I1_BAD_BUTTONS)
		}
	})

	async function sendGame(allowedUids?: string[]) {
		await setDomains(OWNER, ['app.example.com'])
		const r = await sendButtons([
			[
				{
					id: 'play',
					label: '遊戲',
					webApp: { url: 'https://app.example.com/g?x=1', title: '小遊戲' },
					...(allowedUids ? { allowedUids } : {}),
				},
			],
		])
		expect(r.body.code).toBe(Code.OK)
		return r.body.data.messageId as number
	}

	it('W3／W8／W9：簽發 launchUrl，HMAC 驗得過，lang 與 user 正確', async () => {
		const mid = await sendGame()
		const r = await launch('u1', mid, { lang: 'zh-TW' })
		expect(r.body.code).toBe(Code.OK)
		const d = r.body.data
		expect(d.origin).toBe('https://app.example.com')
		expect(d.title).toBe('小遊戲')
		expect(d.launchUrl.startsWith('https://app.example.com/g?x=1#ltWebAppData=')).toBe(true)
		const { raw, fields } = parseLaunch(d.launchUrl)
		expect(raw).not.toContain('+')
		expect(fields.authDate).toBe('1764720000')
		expect(d.expiresAt).toBe(1764720000 * 1000 + 300_000)
		expect(fields.lang).toBe('zh-TW')
		expect(fields.roomId).toBe(String(ROOM))
		expect(fields.messageId).toBe(String(mid))
		expect(fields.buttonId).toBe('play')
		expect(fields.uid).toBe('u1')
		expect(fields.user).toBe(
			'{"nickName":"A&B=C 🎮 x/y","avatarUrl":"https://lt.example.com/resource/a1b2.png"}',
		)
		expect(verify(fields, BOT_TOKEN)).toBe(true)
		expect(verify(fields, 'wrong-token')).toBe(false)

		for (const lang of ['fr', 'zh-tw', '']) {
			const x = parseLaunch((await launch('u1', mid, { lang })).body.data.launchUrl)
			expect('lang' in x.fields).toBe(false)
			expect(verify(x.fields, BOT_TOKEN)).toBe(true)
		}
		const none = parseLaunch((await launch('u1', mid)).body.data.launchUrl)
		expect('lang' in none.fields).toBe(false)
	})

	it('W9：群組暱稱優先（原值不 trim），全空白則退回個人暱稱', async () => {
		const mid = await sendGame()
		const nick = async () =>
			JSON.parse(parseLaunch((await launch('u1', mid)).body.data.launchUrl).fields.user).nickName
		await h.test('POST', '/__test/rooms/nick', { roomId: ROOM, uid: 'u1', groupNickName: '   ' })
		expect(await nick()).toBe('A&B=C 🎮 x/y')
		await h.test('POST', '/__test/rooms/nick', { roomId: ROOM, uid: 'u1', groupNickName: ' 隊長 ' })
		expect(await nick()).toBe(' 隊長 ')
		await h.test('POST', '/__test/rooms/nick', { roomId: ROOM, uid: 'u1', groupNickName: '' })
		await h.test('POST', '/__test/users', { uid: 'u1', nickName: '  ', avatar: '' })
		expect(await nick()).toBe('')
	})

	it('§17.3：暱稱含落單代理字元時換成 U+FFFD', async () => {
		const mid = await sendGame()
		await h.test('POST', '/__test/users', { uid: 'u1', nickName: 'a\uD800b', avatar: '' })
		const u = parseLaunch((await launch('u1', mid)).body.data.launchUrl).fields.user
		expect(JSON.parse(u).nickName).toBe('a\uFFFDb')
	})

	it('W9b：頭像對照表', async () => {
		const mid = await sendGame()
		const cases: Array<[string, string]> = [
			['', ''],
			['#ff0000', ''],
			['https://cdn.example.com/a.png', 'https://cdn.example.com/a.png'],
			['/resource/x1.png', 'https://lt.example.com/resource/x1.png'],
			[
				'default_avatar_3.png',
				'https://lt.example.com/luckyTalk/default_avatar/default_avatar_3.png',
			],
			['a1b2.png', 'https://lt.example.com/resource/a1b2.png'],
		]
		for (const [avatar, want] of cases) {
			await h.test('POST', '/__test/users', { uid: 'u1', nickName: 'n', avatar })
			const u = parseLaunch((await launch('u1', mid)).body.data.launchUrl).fields.user
			expect(JSON.parse(u).avatarUrl, avatar).toBe(want)
		}
	})

	it('W14：memberCount 為簽發當下的人類成員數，有人退出後下次簽發跟著變', async () => {
		const mid = await sendGame()
		const a = parseLaunch((await launch('u1', mid)).body.data.launchUrl).fields
		expect(a.memberCount).toBe('2')
		expect(verify(a, BOT_TOKEN)).toBe(true)
		await h.test('POST', '/__test/rooms/leave', { roomId: ROOM, uid: 'u2' })
		const b = parseLaunch((await launch('u1', mid)).body.data.launchUrl).fields
		expect(b.memberCount).toBe('1')
	})

	it('W15：群主 role=owner，其他人 role=member', async () => {
		const mid = await sendGame()
		await h.test('POST', '/__test/rooms/owner', { roomId: ROOM, uid: 'u1' })
		const a = parseLaunch((await launch('u1', mid)).body.data.launchUrl).fields
		const b = parseLaunch((await launch('u2', mid)).body.data.launchUrl).fields
		expect(a.role).toBe('owner')
		expect(b.role).toBe('member')
		expect(verify(a, BOT_TOKEN) && verify(b, BOT_TOKEN)).toBe(true)
	})

	it('W4：allowedUids 不含觸發者 → I6', async () => {
		const mid = await sendGame(['u2'])
		expect((await launch('u1', mid)).body.code).toBe(Code.I6_NOT_ALLOWED)
		expect((await launch('u2', mid)).body.code).toBe(Code.OK)
	})

	it('W5：網域移出清單後 → I5；按鈕不是 webApp → I5', async () => {
		const mid = await sendGame()
		await setDomains(OWNER, [])
		expect((await launch('u1', mid)).body.code).toBe(Code.I5_BAD_OPTION)
		expect((await launch('u1', mid, { buttonId: 'nope' })).body.code).toBe(Code.I5_BAD_OPTION)
	})

	it('W6：BOT 停用或不可回覆 → I4；非成員 I2；訊息不對 I3', async () => {
		const mid = await sendGame()
		expect((await launch('u9', mid)).body.code).toBe(Code.I2_NOT_MEMBER)
		expect((await launch('u1', 123456)).body.code).toBe(Code.I3_BAD_MESSAGE)
		const msg = h.fb.state.messages.get(mid)!
		msg.roomId = 999
		expect((await launch('u1', mid)).body.code, '在別的房').toBe(Code.I3_BAD_MESSAGE)
		msg.roomId = ROOM
		msg.withdrawn = true
		expect((await launch('u1', mid)).body.code, '已撤回').toBe(Code.I3_BAD_MESSAGE)
		msg.withdrawn = false
		h.fb.state.rooms.get(ROOM)!.bots.delete(BOT_ID)
		expect((await launch('u1', mid)).body.code, '未綁定').toBe(Code.I4_BOT_UNAVAILABLE)
		h.fb.state.rooms.get(ROOM)!.bots.add(BOT_ID)
		expect((await launch('u1', mid)).body.code).toBe(Code.OK)
		await h.test('POST', '/__test/bots', {
			botId: BOT_ID,
			uid: 'bot-vote',
			token: BOT_TOKEN,
			owner: OWNER,
			webAppDomains: ['app.example.com'],
			replyEnabled: false,
		})
		expect((await launch('u1', mid)).body.code).toBe(Code.I4_BOT_UNAVAILABLE)
	})

	it('W7：press webApp 按鈕 → I5', async () => {
		const mid = await sendGame()
		const r = await h.user('u1', '/api/bot/interaction/press', {
			roomId: String(ROOM),
			messageId: String(mid),
			buttonId: 'play',
		})
		expect(r.body.code).toBe(Code.I5_BAD_OPTION)
	})

	it('§17.3 第 1 列：每人每分鐘 20 次，超過 I7', async () => {
		const mid = await sendGame()
		for (let i = 0; i < 20; i++) expect((await launch('u1', mid)).body.code).toBe(Code.OK)
		expect((await launch('u1', mid)).body.code).toBe(Code.I7_TOO_FREQUENT)
		clock.advance(60_000)
		expect((await launch('u1', mid)).body.code).toBe(Code.OK)
	})
})
