// 載入畫面景深圖層的離線算圖工具（在瀏覽器頁面內執行，不進正式包）
// 由 render-veil-plates.js 載入；角色造型或場景大改後要重算 assets/veil/
;(() => {
	const TO_LINEAR = new Float32Array(256).map((_, i) => Math.pow(i / 255, 2.2))
	const toByte = (v) =>
		Math.max(0, Math.min(255, Math.round(Math.pow(Math.max(0, v), 1 / 2.2) * 255)))

	/** 光圈取樣：相機沿鏡片平移並反向偏移投影，使對焦距離上的點不動、其餘散開 */
	function lens(camera, ox, oy, jx, jy, focus, W, H) {
		camera.updateProjectionMatrix()
		const e = camera.projectionMatrix.elements
		e[8] = (-e[0] * ox) / focus + (jx * 2) / W
		e[9] = (-e[5] * oy) / focus + (jy * 2) / H
		camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
	}

	function accumulate(cap, opt) {
		const { THREE, renderer, scene, camera } = cap
		const { W, H, samples, aperture, focus, draw } = opt
		const cv = document.createElement('canvas')
		cv.width = W
		cv.height = H
		const g = cv.getContext('2d', { willReadFrequently: true })
		const sum = new Float32Array(W * H * 3)
		const base = camera.position.clone()
		const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0)
		const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1)
		for (let i = 0; i < samples; i++) {
			const r = aperture * Math.sqrt((i + 0.5) / samples)
			const a = i * 2.399963
			const ox = Math.cos(a) * r
			const oy = Math.sin(a) * r
			camera.position.copy(base).addScaledVector(right, ox).addScaledVector(up, oy)
			lens(camera, ox, oy, ((i * 0.7549) % 1) - 0.5, ((i * 0.5698) % 1) - 0.5, focus, W, H)
			camera.updateMatrixWorld(true)
			draw(scene, camera)
			g.drawImage(renderer.domElement, 0, 0, W, H)
			const d = g.getImageData(0, 0, W, H).data
			for (let p = 0, q = 0; p < d.length; p += 4, q += 3) {
				sum[q] += TO_LINEAR[d[p]]
				sum[q + 1] += TO_LINEAR[d[p + 1]]
				sum[q + 2] += TO_LINEAR[d[p + 2]]
			}
		}
		camera.position.copy(base)
		camera.updateProjectionMatrix()
		camera.updateMatrixWorld(true)
		for (let i = 0; i < sum.length; i++) sum[i] /= samples
		return sum
	}

	/** 只留 keep 與燈光，其餘隱藏；回傳還原函式 */
	function isolate(scene, keep) {
		const off = []
		for (const o of scene.children) {
			if (o.isLight || !o.visible || keep.includes(o)) continue
			if (o.isObject3D && o.children.some((c) => c.isLight)) continue
			o.visible = false
			off.push(o)
		}
		return () => off.forEach((o) => (o.visible = true))
	}

	function toCanvas(rgb, matte, W, H) {
		const cv = document.createElement('canvas')
		cv.width = W
		cv.height = H
		const g = cv.getContext('2d')
		const img = g.createImageData(W, H)
		let x0 = W,
			y0 = H,
			x1 = 0,
			y1 = 0
		for (let i = 0; i < W * H; i++) {
			const a = matte ? Math.min(1, matte[i * 3]) : 1
			if (a > 0.004) {
				const x = i % W,
					y = (i / W) | 0
				if (x < x0) x0 = x
				if (x > x1) x1 = x
				if (y < y0) y0 = y
				if (y > y1) y1 = y
			}
			for (let c = 0; c < 3; c++) img.data[i * 4 + c] = a > 0.004 ? toByte(rgb[i * 3 + c] / a) : 0
			img.data[i * 4 + 3] = Math.round(a * 255)
		}
		g.putImageData(img, 0, 0)
		if (!matte) return { cv, rect: [0, 0, 1, 1] }
		const w = x1 - x0 + 1,
			h = y1 - y0 + 1
		const out = document.createElement('canvas')
		out.width = w
		out.height = h
		out.getContext('2d').drawImage(cv, -x0, -y0)
		return { cv: out, rect: [x0 / W, y0 / H, w / W, h / H].map((v) => +v.toFixed(4)) }
	}

	window.__veilPlate = function (cap, opt) {
		const { THREE, renderer, scene } = cap
		const o = Object.assign({ W: 2000, H: 1250, samples: 48, aperture: 0, focus: 5 }, opt)
		const old = {
			size: renderer.getSize(new THREE.Vector2()),
			dpr: renderer.getPixelRatio(),
			bg: scene.background,
			fog: scene.fog,
		}
		renderer.setPixelRatio(1)
		renderer.setSize(o.W, o.H, false)
		cap.resize(o.W, o.H)
		cap.camera.aspect = o.W / o.H
		cap.camera.updateProjectionMatrix()
		cap.camera.updateMatrixWorld(true)
		let result
		if (!o.keep) {
			result = toCanvas(accumulate(cap, { ...o, draw: cap.draw }), null, o.W, o.H)
		} else {
			const back = isolate(scene, o.keep)
			scene.background = new THREE.Color(0)
			scene.fog = null
			const rgb = accumulate(cap, { ...o, draw: cap.draw })
			scene.overrideMaterial = new THREE.MeshBasicMaterial({
				color: '#ffffff',
				side: THREE.DoubleSide,
				toneMapped: false,
			})
			const matte = accumulate(cap, {
				...o,
				draw: (s, c) => {
					renderer.setRenderTarget(null)
					renderer.render(s, c)
				},
			})
			scene.overrideMaterial = null
			scene.background = old.bg
			scene.fog = old.fog
			back()
			result = toCanvas(rgb, matte, o.W, o.H)
		}
		renderer.setPixelRatio(old.dpr)
		renderer.setSize(old.size.x, old.size.y, false)
		cap.resize(old.size.x, old.size.y)
		return result
	}
})()
