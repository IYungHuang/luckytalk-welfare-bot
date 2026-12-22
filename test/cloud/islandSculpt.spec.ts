// @ts-expect-error three 未附型別宣告
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { AQUARIUM_CLIENT_JS } from '../../src/cli/h5-aquarium-client.js'
import { ISLAND_CLIENT_JS } from '../../src/cli/h5-island-client.js'
import { ISLAND_CRITTERS_JS } from '../../src/cli/h5-island-critters.js'
import { ISLAND_SCENERY_JS } from '../../src/cli/h5-island-scenery.js'
import { ISLAND_SCULPT_JS } from '../../src/cli/h5-island-sculpt.js'

const load = () =>
	new Function(
		'window',
		ISLAND_SCULPT_JS +
			ISLAND_CRITTERS_JS +
			ISLAND_SCENERY_JS +
			'\nreturn { createClaySculptor, createCastAvatarRig, createClayCritters, createClayScenery, leanCritter, createSculptedAvatar, createSculptClayMat, updateClayLod, avatarLook, guestRole, applyClayGait, updateClayLife, keepApart, keepPlayerApart, steerClear, glide, capStep, planAvatar, AVATAR_CAST, GUEST_LOOKS, CLAY_SLOTS }',
	)({ matchMedia: () => ({ matches: true }) })
const {
	createClaySculptor,
	createCastAvatarRig,
	createClayCritters,
	createClayScenery,
	leanCritter,
	createSculptedAvatar,
	applyClayGait,
	updateClayLife,
	avatarLook,
	guestRole,
	keepApart,
	keepPlayerApart,
	steerClear,
	glide,
	capStep,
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

	const open = (_x: number, _z: number, x: number, z: number) => ({ x, z })
	it('walking straight at someone slides past without ever overlapping', () => {
		for (const offset of [0, 0.05, -0.4]) {
			const me: any = { x: offset, z: 4, rot: Math.PI }
			const other = { x: 0, z: 0 }
			let nearest = 9
			for (let i = 0; i < 240; i++) {
				const [px, pz] = [me.x, me.z]
				me.z -= 5 / 60
				keepPlayerApart(me, [other], 1.12, 1 / 60, open, px, pz, true)
				nearest = Math.min(nearest, Math.hypot(me.x, me.z))
			}
			expect(nearest).toBeGreaterThan(1.05)
			expect(me.z).toBeLessThan(-4)
		}
	})

	it('people spawned on the same spot spread apart smoothly', () => {
		const me = { x: 0, z: 0 }
		const other = { x: 0, z: 0, seed: 2 }
		for (let i = 0; i < 30; i++)
			expect(keepApart(me, [other], 1.12, 0.1, open)).toBeLessThanOrEqual(0.1001)
		expect(Math.hypot(me.x, me.z)).toBeCloseTo(1.12, 2)
	})

	it('someone standing in a narrow passage cannot trap the player', () => {
		const me: any = { x: 0, z: 3, rot: Math.PI }
		const corridor = (_x: number, _z: number, x: number, z: number) => ({
			x: Math.max(-0.5, Math.min(0.5, x)),
			z,
		})
		for (let i = 0; i < 480; i++) {
			const [px, pz] = [me.x, me.z]
			me.z -= 5 / 60
			keepPlayerApart(me, [{ x: 0, z: 0 }], 1.12, 1 / 60, corridor, px, pz, true)
		}
		expect(me.z).toBeLessThan(-2)
	})

	it('pushing straight at someone in the open never eats into the spacing', () => {
		const me: any = { x: 0, z: 3, rot: Math.PI }
		let nearest = 9
		for (let i = 0; i < 600; i++) {
			const [px, pz] = [me.x, me.z]
			// 每一步都重新對準對方，模擬玩家一直頂著人走
			me.rot = Math.atan2(-me.x, -me.z)
			me.x += (Math.sin(me.rot) * 5) / 60
			me.z += (Math.cos(me.rot) * 5) / 60
			keepPlayerApart(me, [{ x: 0, z: 0 }], 1.12, 1 / 60, open, px, pz, true)
			nearest = Math.min(nearest, Math.hypot(me.x, me.z))
		}
		expect(nearest).toBeGreaterThan(1.05)
	})

	it('walking and shoving never alternate frame by frame, and never exceed the speed limit', () => {
		// 走路往前、推擠往後輪流出現：合成後應該站定，而不是來回抖
		const n: any = { x: 0, z: 0 }
		let last = 0
		let reversals = 0
		for (let i = 0; i < 300; i++) {
			const [fx, fz] = [n.x, n.z]
			n.x += i % 2 ? 0.16 : -0.16
			expect(glide(n, fx, fz, 1.9, 1 / 60, open)).toBeLessThanOrEqual(1.9001)
			const step = n.x - fx
			if (step * last < 0) reversals++
			if (step) last = step
		}
		expect(reversals).toBeLessThan(3)
		const p = { x: 3, z: 4 }
		capStep(p, 0, 0, 0.1)
		expect(Math.hypot(p.x, p.z)).toBeCloseTo(0.1, 6)
	})

	it('a stroller walks around someone standing in the way without swapping sides', () => {
		const n: any = { x: 0, z: 4 }
		const other = { x: 0.05, z: 0 }
		let nearest = 9
		const sides = new Set<number>()
		for (let i = 0; i < 600 && n.z > -3; i++) {
			const d = Math.hypot(n.x, n.z + 4)
			const dir = steerClear(n, -n.x / d, (-4 - n.z) / d, [other], 2.1)
			if (n.dodge) sides.add(n.dodge.side)
			n.x += (dir.x * 1.35) / 60
			n.z += (dir.z * 1.35) / 60
			nearest = Math.min(nearest, Math.hypot(n.x - other.x, n.z - other.z))
		}
		expect(n.z).toBeLessThan(-2.9)
		expect(nearest).toBeGreaterThan(1.0)
		expect(sides.size).toBe(1)
	})

	it('pressing against a wall next to someone does not squeeze into them', () => {
		const me: any = { x: 0.9, z: 0, rot: Math.PI }
		const wall = (_x: number, _z: number, x: number, z: number) => ({ x, z: Math.max(0, z) })
		for (let i = 0; i < 300; i++) {
			const [px, pz] = [me.x, me.z]
			me.z = Math.max(0, me.z - 5 / 60)
			keepPlayerApart(me, [{ x: 0, z: 0 }], 1.12, 1 / 60, wall, px, pz, true)
		}
		expect(Math.hypot(me.x, me.z)).toBeGreaterThan(1.1)
	})

	it('scenery that shoves the player toward someone never causes an overlap', () => {
		// 圓形障礙緊貼著站立的人，玩家從另一側擠進夾縫
		const shove = (_x: number, _z: number, x: number, z: number) => {
			const d = Math.hypot(x - 1.2, z)
			return d < 0.9 ? { x: 1.2 + ((x - 1.2) / d) * 0.9, z: (z / d) * 0.9 } : { x, z }
		}
		const me: any = { x: 0.7, z: 3, rot: Math.PI }
		let nearest = 9
		for (let i = 0; i < 30; i++) {
			const [px, pz] = [me.x, me.z]
			Object.assign(me, shove(px, pz, me.x, me.z - 5 / 60))
			keepPlayerApart(me, [{ x: 0, z: 0 }], 1.12, 1 / 60, shove, px, pz, true)
			nearest = Math.min(nearest, Math.hypot(me.x, me.z))
		}
		expect(nearest).toBeGreaterThan(1.0)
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

	it('standing characters blink, look at each other and shift weight with feet planted', () => {
		const make = (role: string, x: number) => {
			const av: any = {
				...createCastAvatarRig(THREE, role),
				group: new THREE.Group(),
				waveTimer: 0,
			}
			av.group.position.x = x
			new THREE.Scene().add(av.group)
			return av
		}
		// 面向 +z 站著，對方在右前方
		const a = make('me', 0)
		const b = make('orange', 1.5)
		b.group.position.z = 1
		const feet = [a.legL, a.legR].map((l: any) => l.position.clone())
		const seen = { half: 0, shut: 0, open: 0 }
		const sides = new Set<number>()
		let maxYaw = 0
		let toward = 0
		for (let i = 0; i < 60 * 60; i++) {
			for (const av of [a, b]) applyClayGait(av, 0, false, 1 / 60, 1)
			updateClayLife([a, b], 1 / 60)
			if (a.lids.shut?.visible) {
				seen.shut++
				expect(a.eyes.visible).toBe(false)
			} else if (a.lids.half?.visible) seen.half++
			else seen.open++
			maxYaw = Math.max(maxYaw, Math.abs(a.headRig.rotation.y))
			if (a.headRig.rotation.y > 0.4) toward++
			if (Math.abs(a.torso.rotation.z) > 0.03) sides.add(Math.sign(a.torso.rotation.z))
			expect(a.legL.position.distanceTo(feet[0])).toBeLessThan(1e-6)
			expect(a.legR.position.distanceTo(feet[1])).toBeLessThan(1e-6)
		}
		expect(seen.shut).toBeGreaterThan(20)
		expect(seen.half).toBeGreaterThan(seen.shut)
		expect(seen.open).toBeGreaterThan(3000)
		expect(maxYaw).toBeLessThan(0.63)
		expect(toward).toBeGreaterThan(600)
		expect(sides.size).toBe(2)
		for (const lid of [a.lids.half, a.lids.shut]) expect(inspect(lid.geometry).open).toBe(0)
	})

	it('critters: closed clay, feet on the ground, one shape per kind, legs stay put when pecking', () => {
		const build = createClayCritters(THREE)
		const specs = [
			{ kind: 'rooster', color: '#c9343b' },
			{ kind: 'hen', color: '#c97b42' },
			{ kind: 'chick', color: '#f5b727', accent: '#e0483e' },
			{ kind: 'chick', color: '#ffc933', accent: '#3fa0dc' },
			{ kind: 'egg', color: '#e5989b' },
			{ kind: 'egg', color: '#7fb8d9' },
		]
		const made = specs.map((s) => build(s))
		made.forEach((c: any, i: number) => {
			let triangles = 0
			c.bodyRig.traverse((o: any) => {
				if (!o.isMesh || !o.geometry.attributes.color) return
				const r = inspect(o.geometry)
				expect(r.open, specs[i].kind).toBe(0)
				expect(r.volume).toBeGreaterThan(0)
				triangles += r.triangles
				for (const name of ['position', 'normal', 'color'])
					expect(o.geometry.attributes[name].array.every(Number.isFinite), name).toBe(true)
			})
			expect(triangles).toBeLessThan(20000)
			c.bodyRig.updateMatrixWorld(true)
			const low = new THREE.Box3().setFromObject(c.bodyRig, true).min.y
			expect(Math.abs(low)).toBeLessThan(0.012)
			if (specs[i].kind === 'egg') expect(c.shellCap.position.y).toBeCloseTo(0.46)
			else expect(c.wingL && c.wingR).toBeTruthy()
			// 啄食時上身往前，不可插進地面，腳留在原地
			leanCritter(c, specs[i].kind === 'egg' ? 0.34 : 0.62)
			c.bodyRig.updateMatrixWorld(true)
			expect(new THREE.Box3().setFromObject(c.torso, true).min.y).toBeGreaterThan(-0.02)
			expect(c.legL.position.y).toBeCloseTo(0.07)
		})
		const torsoGeo = (i: number) => made[i].torso.children[0].geometry
		expect(torsoGeo(2).attributes.position.array).toBe(torsoGeo(3).attributes.position.array)
		expect(torsoGeo(2).attributes.color.array).not.toEqual(torsoGeo(3).attributes.color.array)
	})

	it('plants: closed clay whose tips are not cut off by the sculpting box', () => {
		const scenery = createClayScenery(THREE)
		const placed: any[] = []
		const yard = { add: (geo: any) => placed.push(geo) }
		scenery.flowerClump(yard, 0, 0, 0, 0, '#ece2cf')
		scenery.flowerClump(yard, 1, 0, 0, 0, '#e5989b')
		scenery.planter(yard, 0, 0, 0, 0, 0, 1, '#e8c468')
		scenery.planter(yard, 1, 0, 0, 0, 0, -1, '#e5989b')
		scenery.mushroom(yard, 0, 0, 0, 0, 1)
		scenery.mushroom(yard, 1, 0, 0, 0, 1)
		for (let i = 0; i < 3; i++) scenery.leaf(yard, i, [0, 0, 0], '#577e2e', 0.2, [0, 0, 0], true)
		scenery.flower(yard, 0, [0, 0, 0], '#ece2cf', 0.1, [0, 0, 0], true)
		const geos = [...new Set(placed), scenery.lilyPad(0, '#588a3a'), scenery.lilyPad(1, '#6b9a45')]
		geos.push(scenery.lotus())
		for (const geo of geos) {
			const r = inspect(geo)
			expect(r.open).toBe(0)
			expect(r.volume).toBeGreaterThan(0)
			// 被範圍切掉的地方會留下一整片同方向的軸向平面
			const p = geo.attributes.position
			geo.computeBoundingBox()
			for (const axis of ['x', 'y', 'z'] as const) {
				const at = { x: 'getX', y: 'getY', z: 'getZ' }[axis]
				const { min, max } = geo.boundingBox
				const span = max[axis] - min[axis]
				let flat = 0
				for (let i = 0; i < p.count; i++) if (max[axis] - p[at](i) < span * 0.002) flat++
				if (axis === 'z') expect(flat / p.count).toBeLessThan(0.05)
			}
		}
		// 青蛙與烏龜站在荷葉上，葉面高度不可變
		scenery.lilyPad(0, '#588a3a').computeBoundingBox()
		expect(scenery.lilyPad(0, '#588a3a').boundingBox.max.y).toBeLessThan(0.06)
	})

	it('pond frog and turtle: closed clay, resting on the lily pad, movable joints', () => {
		const { frog, turtle } = createClayCritters(THREE)
		const f = frog()
		const u = turtle()
		for (const rig of [f.rig, u.rig]) {
			let triangles = 0
			rig.traverse((o: any) => {
				if (!o.isMesh || !o.geometry.attributes.color) return
				const r = inspect(o.geometry)
				expect(r.open).toBe(0)
				expect(r.volume).toBeGreaterThan(0)
				triangles += r.triangles
				for (const name of ['position', 'normal', 'color'])
					expect(o.geometry.attributes[name].array.every(Number.isFinite), name).toBe(true)
			})
			expect(triangles).toBeLessThan(25000)
			rig.updateMatrixWorld(true)
			const box = new THREE.Box3().setFromObject(rig, true)
			expect(Math.abs(box.min.y)).toBeLessThan(0.02)
			expect(box.max.y).toBeLessThan(0.56)
		}
		expect(f.throat && f.armL && f.armR && f.legL && f.legR).toBeTruthy()
		expect(u.head && u.tail).toBeTruthy()
		expect(u.limbs.map((m: any) => Math.sign(m.position.x))).toEqual([1, -1, 1, -1])
	})

	it('player, NPCs and remote players in both scenes share the clay gait', () => {
		for (const call of ['player', 'n.av', 'r.av'])
			expect(ISLAND_CLIENT_JS).toContain(`applyClayGait(${call}, `)
		for (const call of ['visitorObj', 'n.av', 'r.av'])
			expect(AQUARIUM_CLIENT_JS).toContain(`applyClayGait(${call}, `)
	})
})
