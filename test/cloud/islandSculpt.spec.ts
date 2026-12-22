// @ts-expect-error three 未附型別宣告
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { AQUARIUM_CLIENT_JS } from '../../src/cli/h5-aquarium-client.js'
import { ISLAND_CLIENT_JS } from '../../src/cli/h5-island-client.js'
import { ISLAND_SCULPT_JS } from '../../src/cli/h5-island-sculpt.js'

const load = () =>
	new Function(
		'window',
		ISLAND_SCULPT_JS +
			'\nreturn { createClaySculptor, createCastAvatarRig, createSculptedAvatar, createSculptClayMat, updateClayLod, avatarLook, guestRole, applyClayGait, planAvatar, AVATAR_CAST, GUEST_LOOKS, CLAY_SLOTS }',
	)({ matchMedia: () => ({ matches: true }) })
const {
	createClaySculptor,
	createCastAvatarRig,
	createSculptedAvatar,
	applyClayGait,
	avatarLook,
	guestRole,
	planAvatar,
	AVATAR_CAST,
	GUEST_LOOKS,
	CLAY_SLOTS,
} = load()
const GUEST_ROLES: string[] = GUEST_LOOKS.flatMap((g: any, i: number) =>
	g.ways.map((_: any, w: number) => `g${i}.${w}`),
)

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

	it.each([...Object.keys(AVATAR_CAST), 'g0.0', 'g3.1', 'g8.2'])(
		'builds %s: closed parts, finite data, feet on the ground',
		(role) => {
			const rig = createCastAvatarRig(THREE, role)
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
		},
	)

	it('island and aquarium share one cast', () => {
		for (const bundle of [ISLAND_CLIENT_JS, AQUARIUM_CLIENT_JS]) {
			expect(bundle.split('function createCastAvatarRig(')).toHaveLength(2)
			expect(bundle.split('createCastAvatarRig(THREE, role)')).toHaveLength(3)
		}
	})

	it('shares geometry inside a scene; another scene reuses the baked clay in its own geometry', () => {
		const geos = (rig: any) => {
			const list: any[] = []
			rig.bodyRig.traverse(
				(o: any) => o.isMesh && o.geometry.attributes.color && list.push(o.geometry),
			)
			return list
		}
		const look = avatarLook('rice')
		const scene = new THREE.MeshBasicMaterial()
		const a = geos(createSculptedAvatar(THREE, scene, look, 'low'))
		expect(geos(createSculptedAvatar(THREE, scene, look, 'low'))).toEqual(a)
		const b = geos(createSculptedAvatar(THREE, new THREE.MeshBasicMaterial(), look, 'low'))
		expect(b).toHaveLength(a.length)
		a.forEach((g, i) => {
			expect(b[i]).not.toBe(g)
			expect(b[i].attributes.position.array).toBe(g.attributes.position.array)
		})
	})

	it('gives each guest one stable look that is never a named character', () => {
		const seen = new Set<string>()
		for (let i = 0; i < 2000; i++) {
			const role = guestRole(`user-${i}`)
			expect(guestRole(`user-${i}`)).toBe(role)
			seen.add(role)
		}
		expect([...seen].sort()).toEqual([...GUEST_ROLES].sort())
		const pairs = [...Object.values<any>(AVATAR_CAST), ...GUEST_LOOKS]
		expect(new Set(pairs.map((l) => l.hairStyle + l.outfit)).size).toBe(pairs.length)
	})

	it.each(GUEST_ROLES)('guest %s defines every colour its parts use', (role) => {
		const plan = planAvatar(THREE, avatarLook(role), 0.055, true)
		for (const slot of CLAY_SLOTS)
			for (const part of plan.jobs[slot][0]) expect(part.color, slot).toMatch(/^#[0-9a-f]{6}$/)
	})

	it('swaps detail by on-screen size without rebuilding the rig, and frees shared clay with the scene', () => {
		const C = load()
		const av = {
			...C.createCastAvatarRig(THREE, 'g1.0'),
			group: new THREE.Group(),
		}
		const count = () => av.legL.geometry.getIndex().count + av.bodyRig.children.length
		const legL = av.legL
		const far = count()
		expect(av.clay.level).toBe('low')
		const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100)
		const settle = (z: number, level: string) => {
			camera.position.set(0, 0, z)
			for (let i = 0; i < 4000 && av.clay.level !== level; i++)
				C.updateClayLod(THREE, [av], camera, 640)
			expect(av.clay.level).toBe(level)
		}
		settle(6, 'high')
		expect(av.legL).toBe(legL)
		expect(count()).toBeGreaterThan(far)
		let freed = 0
		for (const m of Object.values<any>(av.clay.meshes))
			m.geometry.addEventListener('dispose', () => freed++)
		// 切回遠看版後，已不在場景樹上的近看版也要能隨材質釋放
		settle(60, 'low')
		expect(count()).toBe(far)
		C.createSculptClayMat(THREE).dispose()
		expect(freed).toBe(CLAY_SLOTS.length)
	})

	it('both scenes use every named character by role', () => {
		for (const bundle of [ISLAND_CLIENT_JS, AQUARIUM_CLIENT_JS])
			for (const role of ['me', 'orange', 'blue', 'rice'])
				expect(bundle.split(`'${role}'`).length, role).toBeGreaterThan(1)
	})

	it('clay gait: opposite arm and leg, no stretch, poses held between frames', () => {
		const av = { ...createCastAvatarRig(THREE, 'me'), waveTimer: 0 }
		const scale = av.bodyRig.scale.clone()
		for (let i = 0; i < 200; i++) applyClayGait(av, Math.PI / 2, true, 0.016, 1)
		expect(av.legL.position.z).toBeGreaterThan(av.legR.position.z)
		expect(-Math.sin(av.armL.rotation.x)).toBeLessThan(0)
		expect(-Math.sin(av.armR.rotation.x)).toBeGreaterThan(0)
		const held = av.legL.rotation.x
		applyClayGait(av, Math.PI / 2 + 0.3, true, 0.016, 1)
		expect(av.legL.rotation.x).toBeCloseTo(held, 4)
		const box = new THREE.Box3()
		for (let p = 0; p < 16; p++) {
			applyClayGait(av, (p * Math.PI) / 8, true, 0.016, 1)
			expect(av.bodyRig.position.y).toBeLessThan(0.03)
			expect(av.bodyRig.scale.equals(scale)).toBe(true)
			av.bodyRig.updateMatrixWorld(true)
			// 鞋底不可插進地面，也不可整個人懸空
			const low = Math.min(
				box.setFromObject(av.legL, true).min.y,
				box.setFromObject(av.legR, true).min.y,
			)
			expect(low).toBeGreaterThan(-0.03)
			expect(low).toBeLessThan(0.05)
		}
	})

	it('player, NPCs and remote players in both scenes share the clay gait', () => {
		for (const call of ['player', 'n.av', 'r.av'])
			expect(ISLAND_CLIENT_JS).toContain(`applyClayGait(${call}, `)
		for (const call of ['visitorObj', 'n.av', 'r.av'])
			expect(AQUARIUM_CLIENT_JS).toContain(`applyClayGait(${call}, `)
	})
})
