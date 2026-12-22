// @ts-expect-error three 未附型別宣告
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { AQUARIUM_CLIENT_JS } from '../../src/cli/h5-aquarium-client.js'
import { ISLAND_CLIENT_JS } from '../../src/cli/h5-island-client.js'
import { ISLAND_SCULPT_JS } from '../../src/cli/h5-island-sculpt.js'

const { createClaySculptor, createSculptedAvatar } = new Function(
	ISLAND_SCULPT_JS + '\nreturn { createClaySculptor, createSculptedAvatar }',
)()

function inspect(geo: any) {
	const p = geo.attributes.position.array as Float32Array
	const idx = geo.getIndex().array as Uint32Array
	const edges = new Map<string, number>()
	let volume = 0
	for (let i = 0; i < idx.length; i += 3) {
		const t = [idx[i], idx[i + 1], idx[i + 2]]
		const [a, b, c] = t.map((v) => [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]])
		volume +=
			(a[0] * (b[1] * c[2] - b[2] * c[1]) -
				a[1] * (b[0] * c[2] - b[2] * c[0]) +
				a[2] * (b[0] * c[1] - b[1] * c[0])) /
			6
		for (let e = 0; e < 3; e++) {
			const key = `${t[e]}>${t[(e + 1) % 3]}`
			edges.set(key, (edges.get(key) ?? 0) + 1)
		}
	}
	let open = 0
	for (const [key, n] of edges) {
		const [a, b] = key.split('>')
		if (edges.get(`${b}>${a}`) !== n) open++
	}
	return { volume, open, triangles: idx.length / 3 }
}

describe('clay sculptor', () => {
	it('meshes a sphere as a closed, outward-facing surface with the right volume', () => {
		const S = createClaySculptor(THREE)
		const sdf = (x: number, y: number, z: number) => S.ell(x, y, z, 0, 0, 0, 0.3, 0.3, 0.3)
		const geo = S.build(
			[{ sdf, box: [-0.4, -0.4, -0.4, 0.4, 0.4, 0.4], color: '#ffffff' }],
			[0, 0, 0],
			0.03,
		)
		const r = inspect(geo)
		expect(r.open).toBe(0)
		expect(r.volume).toBeCloseTo((4 / 3) * Math.PI * 0.027, 2)
	})

	it('builds a full avatar: closed parts, finite data, feet on the ground', () => {
		const color = '#888888'
		const look = Object.fromEntries(
			'skin skinWarm blush hair mouth coat coatTrim button scarf scarfStripe pack packTrim trouser boot sole'
				.split(' ')
				.map((k) => [k, color]),
		)
		const rig = createSculptedAvatar(THREE, new THREE.MeshBasicMaterial(), look, 0.034)
		for (const k of ['bodyRig', 'headRig', 'eyes', 'armL', 'armR', 'legL', 'legR'])
			expect(rig[k], k).toBeTruthy()
		let triangles = 0
		rig.bodyRig.traverse((o: any) => {
			if (!o.isMesh || !o.geometry.attributes.color) return
			const r = inspect(o.geometry)
			expect(r.open).toBe(0)
			expect(r.volume).toBeGreaterThan(0)
			triangles += r.triangles
			for (const name of ['position', 'normal', 'color'])
				expect(o.geometry.attributes[name].array.every(Number.isFinite), name).toBe(true)
		})
		expect(triangles).toBeGreaterThan(3000)
		const box = new THREE.Box3().setFromObject(rig.bodyRig)
		expect(box.min.y).toBeGreaterThan(-0.02)
		expect(box.min.y).toBeLessThan(0.02)
	})

	it('island and aquarium share one player avatar source', () => {
		for (const bundle of [ISLAND_CLIENT_JS, AQUARIUM_CLIENT_JS]) {
			expect(bundle.split('function createPlayerAvatarRig(')).toHaveLength(2)
			expect(bundle.split('createPlayerAvatarRig(THREE, coatHex, hairHex, scarfHex)')).toHaveLength(
				3,
			)
		}
	})

	it('aquarium gait swings each arm opposite to the leg on the same side', () => {
		const start = AQUARIUM_CLIENT_JS.indexOf('function applyMuseumGait(')
		const end = AQUARIUM_CLIENT_JS.indexOf('const visitorObj', start)
		const gait = new Function(AQUARIUM_CLIENT_JS.slice(start, end) + '\nreturn applyMuseumGait')()
		const part = () => ({ position: new THREE.Vector3(), rotation: new THREE.Euler() })
		const av = {
			bodyRig: { position: new THREE.Vector3(), scale: new THREE.Vector3(1, 1, 1) },
			armL: part(),
			armR: part(),
			legL: part(),
			legR: part(),
			legRestY: 0.3,
			waveTimer: 0,
		}
		for (let i = 0; i < 200; i++) gait(av, Math.PI / 2, true, 0.016, 1)
		expect(av.legL.position.z).toBeGreaterThan(0)
		expect(-Math.sin(av.armL.rotation.x)).toBeLessThan(0)
		expect(av.legR.position.z).toBeLessThan(0)
		expect(-Math.sin(av.armR.rotation.x)).toBeGreaterThan(0)
	})
})
