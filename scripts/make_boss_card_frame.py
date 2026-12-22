"""Boss 手牌的雕花外框（card_frame.glb）與石龕背景（card_alcove.png）。

用法：blender -b --python-exit-code 1 -P scripts/make_boss_card_frame.py -- assets/boss/card_frame.glb assets/boss/card_alcove.png [預覽.png]

外框分三種材質，client 依名稱上色：gold（共用金屬）、iron（名牌底板）、enamel（牌色）。
頂點色存遮蔽與磨亮，取代貼圖。石龕圖 R＝亮度、G＝深度（1＝最近，供視差）、B 未用。
"""
import math
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

args = sys.argv[sys.argv.index("--") + 1 :]
OUT_GLB, OUT_PNG = args[0], args[1]
PREVIEW = args[2] if len(args) > 2 else None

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
IRON = material("iron", (0.07, 0.06, 0.085), 0.5, 0.5)
ENAMEL = material("enamel", (0.05, 0.3, 0.8), 0.25, 0.18)
AMBER = material("amber", (0.55, 0.2, 0.02), 0.2, 0.22)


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


def frame_path(w, h, notch, step=0.03):
    """四角內凹的矩形，逆時針、等距取樣。"""
    hw, hh = w / 2, h / 2
    pts = []
    for cx, cy, a0 in ((hw, hh, -90), (-hw, hh, 0), (-hw, -hh, 90), (hw, -hh, 180)):
        for i in range(9):
            a = math.radians(a0 - 90 * i / 8)
            pts.append(Vector((cx + notch * math.cos(a), cy + notch * math.sin(a), 0)))
    dense = []
    for i, p in enumerate(pts):
        q = pts[(i + 1) % len(pts)]
        n = max(1, round((q - p).length / step))
        dense += [p.lerp(q, k / n) for k in range(n)]
    return dense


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


# ── 主框：階梯線腳 ──
path = frame_path(1.16, 1.62, 0.1)
sweep(
    "body",
    path,
    [(0.05, -0.08), (0.062, -0.03), (0.055, 0.025), (0.036, 0.05), (0.018, 0.052), (0.012, 0.03), (-0.022, 0.03), (-0.03, 0.055), (-0.046, 0.05), (-0.056, 0.015), (-0.06, -0.08)],
    GOLD,
)
# 琺瑯槽：牌色嵌在兩道金線之間
sweep("inlay", path, [(0.013, 0.02), (0.008, 0.037), (-0.004, 0.043), (-0.017, 0.037), (-0.023, 0.02)], ENAMEL)
# 內側絞繩
inner = frame_path(1.03, 1.49, 0.1, 0.014)
ns = normals2d(inner)
turns = round(len(inner) / 7)
for k in (0, 1):
    pts = []
    for i, (p, n) in enumerate(zip(inner, ns)):
        a = 2 * math.pi * turns * i / len(inner) + k * math.pi
        pts.append(p + n * (0.012 * math.cos(a)) + Vector((0, 0, 0.012 + 0.012 * math.sin(a))))
    tube("rope%d" % k, pts + [pts[0]], [0.0125] * (len(pts) + 1), GOLD, seg=6)

# ── 四角：莨苕葉護角與寶石 ──
for sx, sy in ((1, 1), (-1, 1), (-1, -1), (1, -1)):
    c = Vector((sx * 0.545, sy * 0.775, 0.045))
    inward = math.atan2(-sy, -sx)
    for off, ln, w in ((-0.83, 0.3, 0.05), (0.83, 0.3, 0.05), (-0.38, 0.18, 0.036), (0.38, 0.18, 0.036), (math.pi, 0.13, 0.05)):
        leaf("leaf", c, inward + off, ln, w, 0.02)
    gem("corner", c + Vector((0, 0, 0.055)), 0.042, 0.042)

# ── 冠飾：霸王之角與主寶石 ──
for sx in (-1, 1):
    pts, rad = [], []
    for i in range(19):
        u = i / 18
        a = math.radians(-20 + 125 * u)
        pts.append(Vector((sx * (0.07 + 0.27 * math.sin(a) + 0.03 * u), 0.835 + 0.2 * (1 - math.cos(a)) + 0.02, 0.06 + 0.03 * math.sin(u * 3))))
        rad.append(0.046 * (1 - u) ** 0.8 * (1 + 0.1 * math.sin(u * 46)) + 0.003)
    tube("horn", pts, rad, GOLD, seg=10)
    leaf("crest", Vector((sx * 0.05, 0.83, 0.045)), math.radians(90 - sx * 100), 0.32, 0.05, 0.02)
gem("crown", Vector((0, 0.85, 0.085)), 0.062, 0.078)
leaf("tail", Vector((-0.02, -0.82, 0.04)), math.radians(180), 0.26, 0.042, 0.018)
leaf("tail", Vector((0.02, -0.82, 0.04)), 0, 0.26, 0.042, 0.018)
gem("foot", Vector((0, -0.82, 0.07)), 0.04, 0.034)

# ── 名牌：微彎的鍛鐵板鑲金邊 ──
NY, NW, NH = 0.565, 1.12, 0.3


def bulge(x):
    return 0.075 + 0.035 * math.cos(x / (NW / 2) * math.pi / 2)


def plate_outline(w, h, cut):
    hw, hh = w / 2, h / 2
    corners = [(hw - cut, -hh), (hw, -hh + cut), (hw, hh - cut), (hw - cut, hh), (-hw + cut, hh), (-hw, hh - cut), (-hw, -hh + cut), (-hw + cut, -hh)]
    out = []
    for i, p in enumerate(corners):
        q = corners[(i + 1) % 8]
        n = max(1, round(math.dist(p, q) / 0.04))
        out += [Vector((p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n, 0)) for k in range(n)]
    return out


gx, gy = 40, 10
verts = [((i / gx - 0.5) * NW, NY + (j / gy - 0.5) * NH, bulge((i / gx - 0.5) * NW)) for i in range(gx + 1) for j in range(gy + 1)]
verts = [(x, y, z + 0.0022 * noise.noise(Vector((x * 22, y * 22, 3)))) for x, y, z in verts]
mesh_from("plate", verts, [(i * (gy + 1) + j, (i + 1) * (gy + 1) + j, (i + 1) * (gy + 1) + j + 1, i * (gy + 1) + j + 1) for i in range(gx) for j in range(gy)], IRON)
rim = [Vector((p.x, NY + p.y, bulge(p.x))) for p in plate_outline(NW, NH, 0.05)]
sweep("plate_rim", rim, [(0.024, -0.06), (0.026, 0.004), (0.012, 0.022), (-0.004, 0.018), (-0.012, 0.0), (-0.012, -0.02)], GOLD)

# ── 費用徽章：獨立節點，免費的牌不顯示 ──
bpy.ops.object.select_all(action="DESELECT")
FRAME_PARTS = [o for o in scene.objects if o.type == "MESH"]
BC = Vector((-0.5, 0.8, 0.13))
ring = [BC + Vector((math.cos(a) * 0.15, math.sin(a) * 0.15, 0)) for a in (2 * math.pi * i / 40 for i in range(40))]
sweep("badge_ring", ring, [(0.03, -0.08), (0.034, 0.0), (0.016, 0.03), (-0.004, 0.022), (-0.016, 0.034), (-0.026, 0.01), (-0.026, -0.08)], GOLD)
for i in range(8):
    a = math.pi / 4 * i + math.pi / 8
    leaf("badge_leaf", BC + Vector((math.cos(a) * 0.15, math.sin(a) * 0.15, -0.03)), a, 0.075, 0.034, 0.01)
dome("badge_dome", BC - Vector((0, 0, 0.01)), 0.135, 0.135, 0.035, AMBER, seg=28)
BADGE_PARTS = [o for o in scene.objects if o.type == "MESH" and o not in FRAME_PARTS]

# ── 合併，烘焙遮蔽＋磨亮到頂點色 ──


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


frame, badge = finish(FRAME_PARTS, "frame"), finish(BADGE_PARTS, "badge")
frame.select_set(True)
badge.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT_GLB, use_selection=True, export_vertex_color="ACTIVE", export_all_vertex_colors=False)

# ── 預覽 ──
cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
scene.collection.objects.link(cam)
scene.camera = cam


def light(kind, loc, energy, color, size=1.0, target=(0, 0, 0)):
    data = bpy.data.lights.new("l", kind)
    data.energy, data.color = energy, color
    if kind == "AREA":
        data.size = size
    if kind == "POINT":
        data.shadow_soft_size = size
    ob = bpy.data.objects.new("l", data)
    ob.location = loc
    ob.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    scene.collection.objects.link(ob)
    return ob


world = bpy.data.worlds.new("w")
world.use_nodes = True
scene.world = world
scene.render.engine = "CYCLES"
scene.cycles.use_denoising = True
scene.view_settings.view_transform = "Standard"

if PREVIEW:
    for m in (GOLD, IRON, ENAMEL, AMBER):
        nt = m.node_tree
        at = nt.nodes.new("ShaderNodeVertexColor")
        at.layer_name = "Color"
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type, mix.blend_type = "RGBA", "MULTIPLY"
        mix.inputs["Factor"].default_value = 1
        b = nt.nodes["Principled BSDF"]
        mix.inputs["A"].default_value = b.inputs["Base Color"].default_value
        nt.links.new(at.outputs["Color"], mix.inputs["B"])
        nt.links.new(mix.outputs["Result"], b.inputs["Base Color"])
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.3, 0.32, 0.42, 1)
    ls = [light("AREA", (-2, -3, 3), 140, (1, 0.9, 0.75), 1.5), light("AREA", (2.5, -2, -1), 60, (0.5, 0.7, 1), 1.5)]
    cam.location, cam.data.lens = (0.9, -5, 0.5), 80
    cam.rotation_euler = (Vector((0, 0, 0.05)) - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.cycles.samples = 24
    scene.render.resolution_x, scene.render.resolution_y = 700, 900
    scene.render.filepath = PREVIEW
    bpy.ops.render.render(write_still=True)
    for o in ls:
        bpy.data.objects.remove(o)

# ── 石龕：無色調的岩洞神龕，牌色由 shader 打上去 ──
bpy.data.objects.remove(frame)
bpy.data.objects.remove(badge)
STONE = bpy.data.materials.new("stone")
STONE.use_nodes = True
nt = STONE.node_tree
b = nt.nodes["Principled BSDF"]
b.inputs["Roughness"].default_value = 0.72
tex = nt.nodes.new("ShaderNodeTexNoise")
tex.inputs["Scale"].default_value, tex.inputs["Detail"].default_value = 5, 9
ramp = nt.nodes.new("ShaderNodeValToRGB")
ramp.color_ramp.elements[0].color, ramp.color_ramp.elements[1].color = (0.09, 0.09, 0.09, 1), (0.42, 0.42, 0.42, 1)
bump = nt.nodes.new("ShaderNodeBump")
bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = 0.55, 0.04
nt.links.new(tex.outputs["Fac"], ramp.inputs["Fac"])
nt.links.new(ramp.outputs["Color"], b.inputs["Base Color"])
nt.links.new(tex.outputs["Fac"], bump.inputs["Height"])
nt.links.new(bump.outputs["Normal"], b.inputs["Normal"])


def block(c, size, rot=(0, 0, 0), bev=0.035, seed=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    bmesh.ops.bevel(bm, geom=bm.edges, offset=min(bev, min(size) * 0.3), segments=3, affect="EDGES")
    bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if e.calc_length() > 0.12], cuts=3, use_grid_fill=True)
    m2 = bpy.data.meshes.new("b")
    bm.to_mesh(m2)
    bm.free()
    for v in m2.vertices:
        v.co += v.normal * 0.022 * noise.noise(v.co * 6 + Vector((seed, seed * 2, 0)))
    for p in m2.polygons:
        p.use_smooth = True
    m2.materials.append(STONE)
    ob = bpy.data.objects.new("b", m2)
    ob.location, ob.rotation_euler = c, rot
    scene.collection.objects.link(ob)


# 三重尖拱往深處退縮，地面為階梯
for ring in range(4):
    depth, sc = ring * 0.62, 1 - ring * 0.13
    for i in range(6):
        for sx in (-1, 1):
            block((sx * 0.66 * sc, depth, -0.85 + i * 0.245), (0.26, 0.4, 0.235), (0, 0, sx * 0.04 * math.sin(i * 3 + ring)), seed=ring * 9 + i + sx)
    for i in range(6):
        a = math.radians(8 + i * 14.5)
        for sx in (-1, 1):
            x, z = 0.66 * sc - 1.0 * sc * (1 - math.cos(a)), 0.62 * sc + 0.86 * sc * math.sin(a)
            block((sx * x, depth, z), (0.27, 0.42, 0.25), (0, -sx * a * 0.8, 0), seed=ring * 13 + i + sx * 4)
    block((0, depth, -1.02 + ring * 0.09), (2.4, 0.66, 0.2), seed=ring + 50)
block((0, 2.9, 0), (4, 0.2, 5), seed=77)
for sx in (-1, 1):
    block((sx * 1.35, 0.3, 0), (1.1, 1.2, 4), seed=90 + sx)

world.node_tree.nodes["Background"].inputs[0].default_value = (0.03, 0.03, 0.03, 1)
light("POINT", (0, 2.1, 0.1), 60, (1, 1, 1), 0.25)
light("AREA", (0, 1.7, 1.7), 45, (1, 1, 1), 0.7, (0, 0.9, -0.9))
light("AREA", (-0.5, -2.6, 1.4), 26, (1, 1, 1), 1.0)
cam.location, cam.data.lens = (0, -3.6, 0.05), 62
cam.rotation_euler = (math.pi / 2, 0, 0)
cam.data.sensor_fit = "VERTICAL"
cam.data.sensor_height = 36
scene.cycles.samples = 40
scene.render.resolution_x, scene.render.resolution_y = 512, 736
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGB"
scene.render.filepath = OUT_PNG
bpy.ops.render.render(write_still=True)

# 深度寫進 G 通道
deps = bpy.context.evaluated_depsgraph_get()
W, H = 128, 184
img = bpy.data.images.new("d", W, H)
px = []
fv = 36 / 62 / 2
for y in range(H):
    for x in range(W):
        d = Vector(((x + 0.5 - W / 2) / (H / 2) * fv, 1, (y + 0.5 - H / 2) / (H / 2) * fv))
        hit, loc, *_ = scene.ray_cast(deps, cam.location, d.normalized())
        t = 1 - min(1, max(0, (loc.y + 0.3) / 3.1)) if hit else 0
        px += [t, t, t, 1]
img.pixels = px
img.scale(512, 736)
lum = bpy.data.images.load(OUT_PNG)
a, d = list(lum.pixels), list(img.pixels)
for i in range(0, len(a), 4):
    a[i + 1], a[i + 2] = d[i], 0
out = bpy.data.images.new("alcove", 512, 736)
out.colorspace_settings.name = lum.colorspace_settings.name
out.pixels = a
out.scale(384, 552)
out.filepath_raw, out.file_format = OUT_PNG, "PNG"
out.save()
