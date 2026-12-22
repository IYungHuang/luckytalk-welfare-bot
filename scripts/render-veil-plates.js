// 載入畫面圖層的拍攝腳本：以 Playwright MCP 的 browser_run_code_unsafe（filename 參數）執行
// 前置：PORT=8790 pnpm h5:lab；輸出 PNG 到 OUT，再用 scripts/encode-veil-plates.sh 轉 webp
;async (page) => {
	const OUT = '/tmp/veil-plates/'
	const URL_ = 'http://127.0.0.1:8790/dev/arcade?uid=plates&name=P'
	const errs = []
	page.on('pageerror', (e) => errs.push(e.message))
	await page.unrouteAll({ behavior: 'ignoreErrors' })
	await page.route('**/api/arcade/assets/*.js*', async (route) => {
		if (!/island\.js|aquarium\.js/.test(route.request().url())) return route.continue()
		const r = await route.fetch()
		let b = await r.text()
		const swap = (from, to) => {
			if (b.includes(from)) b = b.replace(from, to)
		}
		// 離線算圖用高精度網格
		swap("role === 'me' ? 0.025 : 0.029", '0.0145')
		swap(
			'camera.lookAt(viewX, 1.35, viewZ)',
			'camera.lookAt(viewX, 1.35, viewZ); window.__cap = { THREE, renderer, scene, camera, player, npcs, critters: CRITTERS, coins, heightAt, animatedFoliage, fireflyPoints, ripple, fountainGroup, fpPool, resize: (w, h) => hdrPipeline.resize(w, h), draw: () => hdrPipeline.render(3) }',
		)
		swap(
			'hallCam.lookAt(camLookCur)',
			'hallCam.lookAt(camLookCur); window.__hcap = { THREE, renderer, scene: hallScene, camera: hallCam, visitorObj, hallNpcs, walkRipple, resize: (w, h) => shaders.hdrPipeline.resize(w, h), draw: () => shaders.hdrPipeline.render(hallScene, hallCam, 3, currentGrade) }',
		)
		await route.fulfill({ response: r, body: b })
	})
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto(URL_)
	await page.waitForFunction(() => window.__cap, null, { timeout: 40000 })
	// 遠近版本依遊戲鏡頭切換，拍攝時一律用近看版
	await page.evaluate(() => (window.__CLAY_LOD__ = 'high'))
	await page.waitForTimeout(1500)
	const clock = page.locator('button', { hasText: /日間|黃昏|夜景/ }).first()
	for (let i = 0; i < 3 && !/黃昏/.test(await clock.textContent()); i++) {
		await clock.evaluate((b) => b.click())
		await page.waitForTimeout(400)
	}
	await page.waitForTimeout(6000)
	await page.addScriptTag({ path: 'scripts/veil-plates.js' })
	await page.evaluate(() => {
		const save = (name, r) => {
			const a = document.createElement('a')
			a.download = name + '.png'
			a.href = r.cv.toDataURL('image/png')
			a.click()
			return r.rect
		}
		const pose = (v, [x, z, ry], y, sc) => {
			v.group.position.set(x, y, z)
			v.group.rotation.set(0, ry, 0)
			v.bodyRig.position.y = 0
			v.bodyRig.rotation.set(0, 0, 0)
			v.bodyRig.scale.setScalar(sc)
			for (const k of ['armL', 'armR', 'legL', 'legR']) v[k].rotation.set(0, 0, 0)
			for (const k of ['legL', 'legR']) v[k].position.set(0, v.legRestY, 0.04)
			v.headRig.rotation.set(0, 0, 0)
			// 眨眼與換腳站停在中立姿勢
			v.torso.position.set(0, 0, 0)
			v.torso.rotation.set(0, 0, 0)
			v.eyes.visible = true
			if (v.lids.half) v.lids.half.visible = v.lids.shut.visible = false
		}
		const run = (c, L, hide, lights, name, o) => {
			const all = Object.values(L).map((v) => v.group)
			const off = hide.filter((x) => x && x.visible)
			off.forEach((x) => (x.visible = false))
			if (o.who) {
				o.keep = [L[o.who].group]
				lights.forEach((l) => c.scene.add(l, l.target))
			}
			// 背景層：人不顯示但仍投影，腳下才有接觸陰影
			const ghosts = []
			if (!o.who)
				all.forEach((g) =>
					g.traverse((m) => {
						if (!m.isMesh || m.geometry.type === 'CircleGeometry') return
						ghosts.push([m, m.material])
						m.material = m.material.clone()
						m.material.colorWrite = m.material.depthWrite = false
					}),
				)
			const r = window.__veilPlate(c, o)
			ghosts.forEach(([m, mat]) => (m.material = mat))
			lights.forEach((l) => c.scene.remove(l, l.target))
			all.forEach((g) => (g.visible = true))
			off.forEach((x) => (x.visible = true))
			return save(name, r)
		}
		const light = (c, color, power, from, to) => {
			const l = new c.THREE.DirectionalLight(color, power)
			l.position.set(...from)
			l.target.position.set(...to)
			return l
		}
		window.__island = (name, o) => {
			const c = window.__cap
			const cz = 3.6
			const gy = c.heightAt(0, cz)
			const L = { me: c.player, orange: c.npcs[0].av, blue: c.npcs[1].av, rice: c.npcs[2].av }
			const P = o.tall
				? {
						rice: [-1.5, 2.3, 0.24],
						me: [-0.52, 4.2, 0.1],
						orange: [0.56, 4.3, -0.08],
						blue: [1.56, 2.1, -0.22],
					}
				: {
						rice: [-1.86, 3.7, 0.3],
						me: [-0.68, 3.9, 0.12],
						orange: [0.62, 3.98, -0.1],
						blue: [1.86, 3.6, -0.28],
					}
			for (const k in L) pose(L[k], P[k], gy, 1.22)
			L.me.armR.rotation.set(-2.5, 0, 0.35)
			L.me.headRig.rotation.set(-0.03, 0.08, 0.06)
			L.orange.headRig.rotation.set(-0.02, -0.06, -0.08)
			L.orange.armL.rotation.set(-0.35, 0, -0.12)
			L.orange.armR.rotation.set(-0.35, 0, 0.12)
			L.blue.headRig.rotation.set(0, -0.1, 0.05)
			L.rice.headRig.rotation.set(-0.05, 0.1, -0.06)
			L.rice.armL.rotation.set(-2.4, 0, -0.3)
			const cam = c.camera
			cam.fov = o.tall ? 40 : 27
			cam.position.set(0, gy + (o.tall ? 2.5 : 1.62), cz + (o.tall ? 7.6 : 6.9))
			cam.lookAt(0, gy + (o.tall ? 1.3 : 1.12), cz)
			cam.updateMatrixWorld(true)
			const hide = [
				...c.critters.map((x) => x.group),
				...c.coins.map((x) => x.mesh),
				c.ripple,
				c.fireflyPoints,
				...c.fpPool.map((x) => x.mesh),
				...(o.who ? Object.values(L).map((v) => v.group.children[0]) : []),
			]
			// 噴泉水珠在失焦時會變成白色圓點
			c.fountainGroup.traverse((m) => {
				if (m.isMesh && /Sphere|Icosa/.test(m.geometry.type) && m.geometry.parameters.radius < 0.2)
					hide.push(m)
			})
			const lights = [
				light(c, '#ffd9a0', 3, [-6, gy + 5, cz - 7], [0, gy + 1.2, cz]),
				light(c, '#ff9fb4', 1.6, [7, gy + 3.5, cz - 5], [0, gy + 1.2, cz]),
			]
			const rect = run(c, L, hide, lights, name, { focus: o.tall ? 6.9 : 6.55, ...o })
			return rect
		}
		window.__hall = (name, o) => {
			const c = window.__hcap
			const L = {
				me: c.visitorObj,
				orange: c.hallNpcs[0].av,
				blue: c.hallNpcs[1].av,
				rice: c.hallNpcs[2].av,
			}
			const P = o.tall
				? {
						rice: [-0.72, 8.3, Math.PI - 0.1],
						me: [-0.36, 9.0, Math.PI - 0.05],
						orange: [0.36, 9.1, -0.3],
						blue: [0.74, 8.2, Math.PI + 0.1],
					}
				: {
						rice: [-1.12, 9.1, Math.PI - 0.12],
						me: [-0.38, 8.95, Math.PI - 0.05],
						orange: [0.36, 9.05, -0.34],
						blue: [1.1, 8.8, Math.PI + 0.12],
					}
			for (const k in L) pose(L[k], P[k], 0, 0.86)
			L.me.headRig.rotation.set(-0.16, 0.05, 0)
			// 小橘回頭招手
			L.orange.headRig.rotation.set(-0.04, 0.16, -0.08)
			L.orange.armR.rotation.set(-2.5, 0, 0.35)
			L.blue.armR.rotation.set(-2.3, 0, 0.2)
			L.blue.headRig.rotation.set(-0.12, 0.05, 0)
			L.rice.headRig.rotation.set(-0.2, -0.15, 0.03)
			const cam = c.camera
			cam.fov = o.tall ? 56 : 47
			cam.position.set(0, o.tall ? 1.35 : 1.05, o.tall ? 12.6 : 12.3)
			cam.lookAt(0, o.tall ? 1.75 : 2.15, 4)
			cam.updateMatrixWorld(true)
			const hide = [c.walkRipple, ...(o.who ? Object.values(L).map((v) => v.shadow) : [])]
			return run(
				c,
				L,
				hide,
				[
					light(c, '#8fe4ff', 2.8, [0, 6, -4], [0, 0.8, 9]),
					light(c, '#fff1dc', 1.5, [-3, 3.5, 14], [0, 0.8, 9]),
				],
				name,
				{ focus: 3.3, ...o },
			)
		}
	})
	const rects = {}
	const cap = async (fn, name, opt) => {
		const d = page.waitForEvent('download')
		rects[name] = await page.evaluate(([f, n, o]) => window[f](n, o), [fn, name, opt])
		await (await d).saveAs(OUT + name + '.png')
	}
	const WHO = ['me', 'orange', 'blue', 'rice']
	const TALL = { tall: true, W: 1000, H: 1500 }
	const both = async (fn, id, blur, sharp) => {
		for (const [suffix, size] of [
			['', {}],
			['_tall', TALL],
		]) {
			await cap(fn, id + '_far' + suffix, { ...size, samples: 128, aperture: blur })
			for (const who of WHO)
				await cap(fn, id + '_' + who + suffix, { ...size, who, samples: 16, aperture: sharp })
		}
	}
	await both('__island', 'isl', 0.055, 0.004)
	await page.evaluate(() => document.querySelector('[data-t="aquarium"]').click())
	await page.waitForFunction(() => window.__hcap, null, { timeout: 40000 })
	await page.waitForTimeout(9000)
	await both('__hall', 'aq', 0.022, 0.002)
	return { errs, rects }
}
