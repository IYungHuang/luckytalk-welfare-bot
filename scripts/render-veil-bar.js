// 載入進度條的黏土算圖：托板、泥條、帶路的小雞與小魚，材質與塑形引擎和角色同一套
// 以 Playwright MCP 的 browser_run_code_unsafe（filename 參數）執行；前置與轉檔方式同 render-veil-plates.js
;async (page) => {
	const OUT = '/tmp/veil-plates/'
	const errs = []
	const p = await page.context().newPage()
	p.on('pageerror', (e) => errs.push(e.message))
	await p.route('**/api/arcade/assets/island.js*', async (route) => {
		const r = await route.fetch()
		const b = await r.text()
		const at = 'camera.lookAt(viewX, 1.35, viewZ)'
		if (b.split(at).length !== 2) throw new Error('hook')
		await route.fulfill({
			response: r,
			body: b.replace(
				at,
				at + '; window.__clay = { THREE, createClaySculptor, createSculptClayMat }',
			),
		})
	})
	await p.goto('http://127.0.0.1:8790/dev/arcade?uid=plates&name=P')
	await p.waitForFunction(() => window.__clay, null, { timeout: 40000 })
	await p.evaluate(() => {
		const { THREE, createClaySculptor, createSculptClayMat } = window.__clay
		const S = createClaySculptor(THREE)
		const { ell, cap, chain, smin, smax, wobble } = S
		const mat = createSculptClayMat(THREE)
		const renderer = new THREE.WebGLRenderer({
			alpha: true,
			antialias: true,
			preserveDrawingBuffer: true,
		})
		renderer.setPixelRatio(1)
		renderer.setClearColor(0, 0)
		renderer.toneMapping = THREE.ACESFilmicToneMapping
		renderer.toneMappingExposure = 1.12
		renderer.shadowMap.enabled = true
		renderer.shadowMap.type = THREE.PCFSoftShadowMap
		const scene = new THREE.Scene()
		scene.add(new THREE.HemisphereLight('#ffe9d2', '#6b4a3c', 1.5))
		const key = new THREE.DirectionalLight('#ffe2b8', 3.4)
		key.position.set(-4, 7, 5)
		key.castShadow = true
		key.shadow.mapSize.set(4096, 2048)
		Object.assign(key.shadow.camera, { left: -7, right: 7, top: 3, bottom: -3, near: 1, far: 20 })
		key.shadow.radius = 5
		key.shadow.normalBias = 0.02
		const rim = new THREE.DirectionalLight('#ffb7a0', 1.3)
		rim.position.set(5, 3, -5)
		scene.add(key, rim)

		const mesh = (parts, cell) => {
			const m = new THREE.Mesh(S.build(parts, [0, 0, 0], cell, null), mat)
			m.castShadow = m.receiveShadow = true
			return m
		}
		/** 正交鏡頭；pitch 為俯角，2 倍取樣後縮小 */
		const shoot = (objs, W, H, unitsW, pitch, cy) => {
			const cam = new THREE.OrthographicCamera(
				-unitsW / 2,
				unitsW / 2,
				(unitsW / 2) * (H / W),
				(-unitsW / 2) * (H / W),
				0.1,
				40,
			)
			cam.position.set(0, cy + Math.sin(pitch) * 15, Math.cos(pitch) * 15)
			cam.lookAt(0, cy, 0)
			renderer.setSize(W * 2, H * 2, false)
			objs.forEach((o) => scene.add(o))
			renderer.render(scene, cam)
			objs.forEach((o) => scene.remove(o))
			const cv = document.createElement('canvas')
			cv.width = W
			cv.height = H
			const g = cv.getContext('2d')
			g.imageSmoothingQuality = 'high'
			g.drawImage(renderer.domElement, 0, 0, W, H)
			return cv
		}

		// ── 托板：一條擀平的黏土，中間壓出凹槽，邊緣留拇指印 ──
		const tray = (color, groove) => {
			const inner = new THREE.Color(groove)
			return {
				color,
				box: [-6.3, -0.4, -0.85, 6.3, 0.55, 0.85],
				sdf: (x, y, z) => {
					const ex = Math.max(0, Math.abs(x) - 5.45)
					let d = smax(
						Math.hypot(ex, z) - 0.62 - 0.02 * Math.sin(x * 2.3) - 0.015 * Math.sin(x * 5.1 + z),
						Math.abs(y) - 0.24,
						0.16,
					)
					d = smax(d, -cap(x, y, z, [-5.4, 0.3, 0], [5.4, 0.3, 0], 0.36, 0.36), 0.08)
					for (let i = 0; i < 9; i++) {
						const s = i % 2 ? 1 : -1
						d = smax(
							d,
							-ell(
								x,
								y,
								z,
								-5 + i * 1.25 + Math.sin(i * 7) * 0.25,
								0.27,
								s * 0.62,
								0.24,
								0.09,
								0.15,
							),
							0.07,
						)
					}
					return d + wobble(x * 0.6, y, z, 0.012, 3)
				},
				tint: (c, x, y, z) => {
					const g = Math.hypot(Math.max(0, Math.abs(x) - 5.4), z)
					const k = Math.max(0, Math.min(1, (0.4 - g) / 0.08)) * (y > -0.12 ? 1 : 0)
					c.lerp(inner, k)
				},
			}
		}
		// ── 泥條：兩色搓在一起，嵌進凹槽 ──
		const strand = (color, phase) => ({
			color,
			box: [-5.75, -0.2, -0.45, 5.75, 0.6, 0.45],
			sdf: (x, y, z) => {
				const a = x * 2.7 + phase + 0.18 * Math.sin(x * 1.3)
				const r = 0.185 + 0.012 * Math.sin(x * 3.7 + phase)
				const d = (Math.hypot(y - 0.2 - Math.cos(a) * 0.15, z - Math.sin(a) * 0.15) - r) * 0.86
				return smax(d, Math.abs(x) - 5.58, 0.12) + wobble(x, y, z, 0.008, 5 + phase)
			},
		})

		// ── 小雞：四格走路，換格時整隻左右歪 ──
		const eyeParts = (x, y, z, r) =>
			[1, -1].flatMap((s) => [
				{
					color: '#1d1512',
					box: [
						x - r * 1.5,
						y - r * 1.5,
						s * z - r * 1.5,
						x + r * 1.5,
						y + r * 1.5,
						s * z + r * 1.5,
					],
					sdf: (a, b, c) => ell(a, b, c, x, y, s * z, r, r * 1.12, r * 0.6),
				},
				{
					color: '#ffffff',
					box: [x - r, y, s * z - r, x + r * 1.2, y + r * 1.4, s * z + r],
					sdf: (a, b, c) =>
						ell(
							a,
							b,
							c,
							x + r * 0.25,
							y + r * 0.42,
							s * (z + r * 0.42),
							r * 0.3,
							r * 0.3,
							r * 0.25,
						),
				},
			])
		const chick = (f) => {
			const swing = [0.16, 0, -0.16, 0][f]
			const lift = [0, 0.07, 0, -0.07][f]
			const g = new THREE.Group()
			const body = mesh(
				[
					{
						color: '#f4c13c',
						box: [-0.62, 0.1, -0.5, 0.62, 1.4, 0.5],
						sdf: (x, y, z) => {
							let d = ell(x, y, z, -0.05, 0.47, 0, 0.42, 0.34, 0.36)
							d = smin(d, ell(x, y, z, 0.12, 0.9, 0, 0.33, 0.31, 0.32), 0.14)
							d = smin(
								d,
								chain(
									x,
									y,
									z,
									[
										[-0.35, 0.55, 0, 0.12],
										[-0.52, 0.72, 0, 0.05],
									],
									0.03,
								),
								0.1,
							)
							return d + wobble(x, y, z, 0.01, 2)
						},
						tint: (c, x, y) => c.multiplyScalar(0.9 + 0.14 * Math.min(1, y)),
					},
					...[1, -1].map((s) => ({
						color: '#e9a92f',
						box: [-0.4, 0.25, s > 0 ? 0.2 : -0.55, 0.25, 0.75, s > 0 ? 0.55 : -0.2],
						sdf: (x, y, z) =>
							smin(
								ell(x, y, z, -0.02, 0.5, s * 0.35, 0.2, 0.14, 0.09),
								ell(x, y, z, -0.18, 0.53, s * 0.36, 0.12, 0.07, 0.07),
								0.06,
							),
					})),
					{
						color: '#e8702a',
						box: [0.35, 0.7, -0.18, 0.68, 1.0, 0.18],
						sdf: (x, y, z) =>
							smax(
								ell(x, y, z, 0.45, 0.86, 0, 0.16, 0.075, 0.12),
								-(Math.abs(y - 0.855) - 0.008),
								0.02,
							),
					},
					{
						color: '#e0483e',
						box: [-0.1, 1.08, -0.12, 0.35, 1.42, 0.12],
						sdf: (x, y, z) =>
							smin(
								ell(x, y, z, 0.06, 1.22, 0, 0.07, 0.12, 0.06),
								ell(x, y, z, 0.17, 1.23, 0, 0.06, 0.1, 0.055),
								0.04,
							),
					},
					...[1, -1].map((s) => ({
						color: '#f08a72',
						box: [0.15, 0.7, s > 0 ? 0.15 : -0.4, 0.45, 0.95, s > 0 ? 0.4 : -0.15],
						sdf: (x, y, z) => ell(x, y, z, 0.27, 0.81, s * 0.265, 0.07, 0.05, 0.04),
					})),
					...eyeParts(0.3, 0.95, 0.24, 0.062),
				],
				0.022,
			)
			body.position.y = 0.06
			body.rotation.x = [0.09, 0, -0.09, 0][f]
			body.rotation.z = [-0.04, 0.02, -0.04, 0.02][f]
			g.add(body)
			for (const s of [1, -1]) {
				const dx = swing * s
				const up = Math.max(0, lift * s)
				g.add(
					mesh(
						[
							{
								color: '#e07a2c',
								box: [-0.5, -0.05, s * 0.16 - 0.2, 0.6, 0.5, s * 0.16 + 0.2],
								sdf: (x, y, z) => {
									let d = chain(
										x,
										y,
										z,
										[
											[-0.03, 0.34, s * 0.15, 0.055],
											[dx, 0.07 + up, s * 0.16, 0.05],
										],
										0.02,
									)
									for (const t of [-0.09, 0, 0.09])
										d = smin(
											d,
											cap(
												x,
												y,
												z,
												[dx, 0.05 + up, s * 0.16],
												[dx + 0.17, 0.045 + up, s * 0.16 + t],
												0.045,
												0.04,
											),
											0.03,
										)
									return d
								},
							},
						],
						0.022,
					),
				)
			}
			g.rotation.y = -0.62
			return g
		}
		// ── 小魚：尾巴左右擺 ──
		const fish = (f) => {
			const wag = [0.34, 0.05, -0.34, -0.05][f]
			const cream = new THREE.Color('#fbeed3')
			const g = new THREE.Group()
			g.add(
				mesh(
					[
						{
							color: '#ee7a36',
							box: [-0.5, 0.1, -0.4, 0.75, 1.0, 0.4],
							sdf: (x, y, z) =>
								smin(
									ell(x, y, z, 0.12, 0.55, 0, 0.5, 0.37, 0.28),
									ell(x, y, z, -0.26, 0.55, 0, 0.2, 0.17, 0.12),
									0.12,
								) + wobble(x, y, z, 0.01, 4),
							tint: (c, x) => {
								const band = (at, w) => Math.max(0, Math.min(1, (w - Math.abs(x - at)) / 0.02))
								c.lerp(cream, Math.max(band(0.2, 0.07), band(-0.16, 0.055)))
							},
						},
						{
							color: '#e2622b',
							box: [-0.35, 0.75, -0.12, 0.45, 1.2, 0.12],
							sdf: (x, y, z) =>
								smin(
									ell(x, y, z, 0.1, 0.92, 0, 0.2, 0.13, 0.05),
									ell(x, y, z, -0.08, 0.9, 0, 0.14, 0.1, 0.05),
									0.05,
								),
						},
						...[1, -1].map((s) => ({
							color: '#e2622b',
							box: [-0.25, 0.2, s > 0 ? 0.15 : -0.5, 0.25, 0.6, s > 0 ? 0.5 : -0.15],
							sdf: (x, y, z) => ell(x, y, z, 0.0, 0.42, s * 0.31, 0.15, 0.09, 0.05),
						})),
						...eyeParts(0.43, 0.63, 0.205, 0.075),
					],
					0.022,
				),
			)
			const tail = mesh(
				[
					{
						color: '#e2622b',
						box: [-0.6, -0.4, -0.12, 0.15, 0.4, 0.12],
						sdf: (x, y, z) =>
							smin(
								smin(
									cap(x, y, z, [0, 0, 0], [-0.3, 0.2, 0], 0.07, 0.1),
									cap(x, y, z, [0, 0, 0], [-0.3, -0.2, 0], 0.07, 0.1),
									0.08,
								),
								1,
								0.01,
							) +
							Math.abs(z) * 0.5,
					},
				],
				0.022,
			)
			tail.position.set(-0.38, 0.55, 0)
			tail.rotation.y = wag
			g.add(tail)
			g.rotation.y = -0.5 - wag * 0.25
			return g
		}

		const save = (name, cv) => {
			const a = document.createElement('a')
			a.download = name + '.png'
			a.href = cv.toDataURL('image/png')
			a.click()
		}
		const SETS = {
			isl: { tray: ['#d9bd92', '#9c7450'], rope: ['#e5722c', '#ffd877'], who: chick },
			aq: { tray: ['#3f7f94', '#1d4254'], rope: ['#58c8d6', '#fff0cf'], who: fish },
		}
		window.__bar = (id, part) => {
			const s = SETS[id]
			if (part !== 'who') {
				const objs = [mesh([tray(...s.tray)], 0.035)]
				if (part === 'fill')
					objs.push(mesh([strand(s.rope[0], 0), strand(s.rope[1], Math.PI)], 0.03))
				return save(
					id + '_bar' + (part === 'fill' ? '_fill' : ''),
					shoot(objs, 1240, 136, 12.4, 0.95, 0),
				)
			}
			const N = 192
			const strip = document.createElement('canvas')
			strip.width = N * 4
			strip.height = N
			for (let f = 0; f < 4; f++)
				strip.getContext('2d').drawImage(shoot([s.who(f)], N, N, 1.55, 0.2, 0.68), f * N, 0)
			save(id + '_bar_who', strip)
		}
	})
	for (const id of ['isl', 'aq'])
		for (const part of ['tray', 'fill', 'who']) {
			const d = p.waitForEvent('download')
			await p.evaluate(([i, q]) => window.__bar(i, q), [id, part])
			const f = await d
			await f.saveAs(OUT + f.suggestedFilename())
		}
	await p.close()
	return { errs }
}
