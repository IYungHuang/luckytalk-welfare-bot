"""Boss 戰環狀選單的金屬件（menu_ring.glb）：inner 為可轉動的齒環，outer 為開口的外弧。

用法：blender -b --python-exit-code 1 -P scripts/make_boss_menu_ring.py -- assets/boss/menu_ring.glb [預覽.png]

單位：inner 半徑 1、outer 半徑 1.5；圓心在原點、面朝玩家。材質 gold（金屬）、enamel（類別色）由 client 上色。
"""
import math
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

args = sys.argv[sys.argv.index("--") + 1 :]
OUT_GLB = args[0]
PREVIEW = args[1] if len(args) > 1 else None

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def material(name, color, metallic, rough):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metallic
    b.inputs["Roughness"].default_value = rough
    return m


GOLD = material("gold", (0.86, 0.56, 0.22), 0.85, 0.34)
ENAMEL = material("enamel", (0.05, 0.3, 0.8), 0.25, 0.18)


# 座標：x 右、y 上、z 朝玩家；輸出前轉成 Blender 的 Z-up
def mesh_from(name, verts, faces, mat, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([Vector(v) for v in verts], [], faces)
    me.materials.append(mat)
    for p in me.polygons:
        p.use_smooth = smooth
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    return ob


def normals2d(path):
    out = []
    for i in range(len(path)):
        t = (path[(i + 1) % len(path)] - path[i - 1]).normalized()
        out.append(Vector((t.y, -t.x, 0)))
    return out


def sweep(name, path, profile, mat):
    """profile：(外移, 高度) 的封閉截面。"""
    ns, m = normals2d(path), len(profile)
    verts = [p + n * o + Vector((0, 0, z)) for p, n in zip(path, ns) for o, z in profile]
    faces = [
        (i * m + j, i * m + (j + 1) % m, ((i + 1) % len(path)) * m + (j + 1) % m, ((i + 1) % len(path)) * m + j)
        for i in range(len(path))
        for j in range(m)
    ]
    return mesh_from(name, verts, faces, mat)


def tube(name, pts, radii, mat, seg=10, flat=1.0):
    verts, faces = [], []
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        side = t.cross(Vector((0, 0, 1))).normalized()
        up = side.cross(t)
        for s in range(seg):
            a = 2 * math.pi * s / seg
            verts.append(p + side * math.cos(a) * radii[i] + up * math.sin(a) * radii[i] * flat)
    for i in range(len(pts) - 1):
        for s in range(seg):
            faces.append((i * seg + s, i * seg + (s + 1) % seg, (i + 1) * seg + (s + 1) % seg, (i + 1) * seg + s))
    faces += [tuple(range(seg)), tuple((len(pts) - 1) * seg + s for s in range(seg))]
    return mesh_from(name, verts, faces, mat)


def leaf(name, base, ang, length, width, lift):
    """莨苕葉：中脈凹、葉緣起伏、葉尖上捲。"""
    nu, nv = 14, 8
    d, s = Vector((math.cos(ang), math.sin(ang), 0)), Vector((-math.sin(ang), math.cos(ang), 0))
    verts, faces = [], []
    for layer in (0, 1):
        for i in range(nu + 1):
            u = i / nu
            w = width * math.sin(math.pi * min(1, 0.12 + u * 0.88)) ** 0.75 * (1 + 0.16 * math.sin(u * 19))
            for j in range(nv + 1):
                v = j / nv * 2 - 1
                z = lift * (0.35 + 0.65 * math.sin(u * 2.2)) + 0.028 * abs(v) ** 0.8 - 0.03 * v**4 + 0.05 * u**3
                verts.append(base + d * (u * length) + s * (v * w) + Vector((0, 0, z - layer * 0.022)))
    k = (nu + 1) * (nv + 1)
    for i in range(nu):
        for j in range(nv):
            a = i * (nv + 1) + j
            q = (a, a + 1, a + nv + 2, a + nv + 1)
            faces += [q, tuple(k + x for x in reversed(q))]
    rim = [j for j in range(nv + 1)] + [i * (nv + 1) + nv for i in range(1, nu + 1)]
    rim += [nu * (nv + 1) + j for j in range(nv - 1, -1, -1)] + [i * (nv + 1) for i in range(nu - 1, 0, -1)]
    faces += [(rim[i], rim[(i + 1) % len(rim)], k + rim[(i + 1) % len(rim)], k + rim[i]) for i in range(len(rim))]
    return mesh_from(name, verts, faces, GOLD)


def dome(name, c, rx, ry, h, mat, seg=20, rings=6):
    verts, faces = [c + Vector((0, 0, h))], []
    for r in range(1, rings + 1):
        a = r / rings * math.pi / 2
        for s in range(seg):
            b = 2 * math.pi * s / seg
            verts.append(c + Vector((rx * math.sin(a) * math.cos(b), ry * math.sin(a) * math.sin(b), h * math.cos(a))))
    faces += [(0, 1 + s, 1 + (s + 1) % seg) for s in range(seg)]
    for r in range(rings - 1):
        for s in range(seg):
            a, b = 1 + r * seg, 1 + (r + 1) * seg
            faces.append((a + s, b + s, b + (s + 1) % seg, a + (s + 1) % seg))
    return mesh_from(name, verts, faces, mat)


def gem(prefix, c, rx, ry):
    ring = [c + Vector((math.cos(a) * rx * 1.12, math.sin(a) * ry * 1.12, 0)) for a in (2 * math.pi * i / 28 for i in range(28))]
    sweep(prefix + "_ring", ring, [(0.022, -0.03), (0.022, 0.012), (0.008, 0.03), (-0.01, 0.02), (-0.014, -0.03)], GOLD)
    dome(prefix, c - Vector((0, 0, 0.004)), rx, ry, 0.055, ENAMEL)


def circle(rad, n, a0=0.0, a1=2 * math.pi, closed=True):
    m = n if closed else n - 1
    return [Vector((math.cos(a0 + (a1 - a0) * i / m) * rad, math.sin(a0 + (a1 - a0) * i / m) * rad, 0)) for i in range(n)]


def arc_sweep(name, rad, a0, a1, n, profile, mat):
    m, verts, faces = len(profile), [], []
    for i in range(n):
        a = a0 + (a1 - a0) * i / (n - 1)
        taper = min(1, 0.35 + 6 * min(i, n - 1 - i) / n)
        for o, z in profile:
            verts.append(((rad + o * taper) * math.cos(a), (rad + o * taper) * math.sin(a), z * taper))
    for i in range(n - 1):
        for j in range(m):
            faces.append((i * m + j, i * m + (j + 1) % m, (i + 1) * m + (j + 1) % m, (i + 1) * m + j))
    faces += [tuple(range(m)), tuple((n - 1) * m + j for j in range(m))]
    return mesh_from(name, verts, faces, mat)


def polar(rad, a, z=0.0):
    return Vector((math.cos(a) * rad, math.sin(a) * rad, z))


# ── 內環：雙線腳夾琺瑯，每 10 度一齒，四方嵌寶石與莨苕葉 ──
sweep("in_body", circle(1, 160), [(0.024, -0.03), (0.028, 0.0), (0.016, 0.02), (0.008, 0.01), (-0.008, 0.01), (-0.016, 0.02), (-0.028, 0.0), (-0.024, -0.03)], GOLD)
sweep("in_inlay", circle(1, 160), [(0.009, 0.004), (0.005, 0.015), (-0.005, 0.015), (-0.009, 0.004)], ENAMEL)
for i in range(36):
    a = math.radians(i * 10)
    if i % 9 == 0:
        c = polar(1, a, 0.03)
        gem("in_gem", c, 0.034, 0.034)
        for off in (-1.571, 1.571):
            leaf("in_leaf", c - Vector((0, 0, 0.012)), a + off, 0.17, 0.026, 0.012)
    else:
        ln = 0.052 if i % 3 == 0 else 0.03
        tube("tooth", [polar(1.022, a), polar(1.03 + ln * 0.6, a, 0.006), polar(1.03 + ln, a)], [0.0085, 0.007, 0.002], GOLD, seg=6)
INNER = [o for o in scene.objects if o.type == "MESH"]

# ── 外弧：絞繩鑲邊，兩端收成霸王之角 ──
E = math.radians(66)
arc_sweep("out_body", 1.53, -E, E, 90, [(0.026, -0.03), (0.032, 0.0), (0.018, 0.024), (0.006, 0.014), (-0.012, 0.014), (-0.022, 0.024), (-0.03, 0.0), (-0.026, -0.03)], GOLD)
arc_sweep("out_inlay", 1.527, -E * 0.96, E * 0.96, 80, [(0.006, 0.006), (0.002, 0.02), (-0.008, 0.02), (-0.012, 0.006)], ENAMEL)
for k in (0, 1):
    pts = []
    for i in range(260):
        a, t = -E * 0.94 + 2 * E * 0.94 * i / 259, i * 0.62 + k * math.pi
        pts.append(polar(1.483 + 0.0085 * math.cos(t), a, 0.004 + 0.0085 * math.sin(t)))
    tube("out_rope%d" % k, pts, [0.0085] * 260, GOLD, seg=5)
for sg in (-1, 1):
    pts, rad = [], []
    for i in range(20):
        u = i / 19
        pts.append(polar(1.53 + 0.2 * u**1.7, sg * (E + 0.27 * u), 0.05 * math.sin(u * 3)))
        rad.append(0.046 * (1 - u) ** 0.8 * (1 + 0.1 * math.sin(u * 40)) + 0.002)
    tube("horn", pts, rad, GOLD, seg=10)
    c = polar(1.53, sg * E, 0.035)
    gem("out_gem", c, 0.045, 0.045)
    for off, ln in ((-sg * 1.571, 0.3), (-sg * 2.1, 0.17), (-sg * 1.0, 0.17), (sg * 0.7, 0.13), (sg * 2.4, 0.13)):
        leaf("out_leaf", c - Vector((0, 0, 0.02)), sg * E + off, ln, 0.04, 0.016)
for d in (-40, -20, 20, 40):
    a = math.radians(d)
    leaf("fin", polar(1.55, a, 0.0), a, 0.085, 0.022, 0.01)
OUTER = [o for o in scene.objects if o.type == "MESH" and o not in INNER]


def finish(parts, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    ob = bpy.context.object
    ob.name = name
    me = ob.data
    for v in me.vertices:  # 手工鍛打的細微起伏
        v.co += v.normal * 0.0028 * noise.noise(v.co * 26)
    me.update()
    bvh = BVHTree.FromPolygons([v.co for v in me.vertices], [p.vertices for p in me.polygons])
    dirs = []
    for i in range(24):
        z, a = 0.08 + 0.9 * i / 23, i * 2.39996
        dirs.append(Vector((math.sqrt(1 - z * z) * math.cos(a), math.sqrt(1 - z * z) * math.sin(a), z)))
    col = me.color_attributes.new("Color", "FLOAT_COLOR", "POINT")
    for v in me.vertices:
        q = Vector((0, 0, 1)).rotation_difference(v.normal)
        hit = sum(1 for d in dirs if bvh.ray_cast(v.co + v.normal * 0.004, q @ d, 0.16)[0])
        ao = 1 - hit / len(dirs)
        g = 0.3 + 0.75 * ao**1.2 + 0.08 * noise.noise(v.co * 9)
        col.data[v.index].color = (g, g * (0.93 + 0.07 * ao), g * (0.84 + 0.16 * ao), 1)
    ob.matrix_world = Matrix.Rotation(math.pi / 2, 4, "X")
    bpy.ops.object.transform_apply(rotation=True)
    print("TRIS", name, sum(len(p.vertices) - 2 for p in me.polygons))
    return ob


inner, outer = finish(INNER, "inner"), finish(OUTER, "outer")
inner.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT_GLB, use_selection=True, export_vertex_color="ACTIVE", export_all_vertex_colors=False)

if PREVIEW:
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.22, 0.24, 0.34, 1)
    scene.world = world
    for loc, energy, color in (((-3, -5, 4), 500, (1, 0.9, 0.75)), ((4, -3, -2), 220, (0.5, 0.7, 1))):
        data = bpy.data.lights.new("l", "AREA")
        data.energy, data.color, data.size = energy, color, 2
        ob = bpy.data.objects.new("l", data)
        ob.location, ob.rotation_euler = loc, (-Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(ob)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    cam.location = (-1.2, -6, 0.6)
    cam.rotation_euler = (Vector((0.25, 0, 0)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.engine = "CYCLES"
    scene.cycles.samples, scene.cycles.use_denoising = 24, True
    scene.view_settings.view_transform = "Standard"
    scene.render.resolution_x = scene.render.resolution_y = 900
    scene.render.filepath = PREVIEW
    bpy.ops.render.render(write_still=True)
