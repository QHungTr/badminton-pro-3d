import math
import os
from pathlib import Path
import bpy
import bmesh
import numpy as np
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
UNITY_ASSETS = ROOT / "BadmintonPro3D_Unity" / "Assets"
OUT_MODELS = str(UNITY_ASSETS / "Models")
TEX_DIR = str(UNITY_ASSETS / "Textures")
EXT_DIR = str(ROOT / "ExternalAssets")
os.makedirs(OUT_MODELS, exist_ok=True)

def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def shade_smooth(obj):
    if obj.type == 'MESH':
        for p in obj.data.polygons:
            p.use_smooth = True

def make_mat(name, color, metallic=0.0, roughness=0.5, emission=None, tex_path=None, alpha=False, double_sided=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if emission is not None:
        bsdf.inputs["Emission Color"].default_value = (*emission[:3], 1.0)
        bsdf.inputs["Emission Strength"].default_value = emission[3] if len(emission) > 3 else 1.5
    if tex_path and os.path.exists(tex_path):
        tex = mat.node_tree.nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(tex_path)
        tex.image.pack()
        mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        if alpha:
            mat.node_tree.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
            if hasattr(mat, 'blend_method'):
                mat.blend_method = 'BLEND'
        if emission is not None:
            mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
    mat.use_backface_culling = not double_sided
    return mat

def build_pro_racket():
    """Photorealistic Aero-Box Carbon Badminton Racket with stenciled string bed & spiral grip."""
    clear_scene()
    objs = []

    mat_carbon = make_mat("CarbonFrame", (0.07, 0.08, 0.11), metallic=0.55, roughness=0.22)
    mat_crimson = make_mat("RacketCrimson", (0.88, 0.10, 0.14), metallic=0.45, roughness=0.24)
    mat_gold = make_mat("RacketGold", (0.95, 0.74, 0.18), metallic=0.75, roughness=0.25)
    mat_grip = make_mat("RacketGrip", (0.12, 0.13, 0.15), metallic=0.0, roughness=0.88)
    mat_string = make_mat("RacketStringBed", (1, 1, 1), roughness=0.35, tex_path=os.path.join(TEX_DIR, "racket_strings.png"), alpha=True, double_sided=True)

    # 1. Grip handle (-0.075 to +0.105) with subtle spiral ridges
    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.014, depth=0.18, location=(0, 0.015, 0), rotation=(math.radians(90), 0, 0))
    grip = bpy.context.active_object
    grip.name = "Racket_Grip"
    shade_smooth(grip)
    grip.data.materials.append(mat_grip)
    objs.append(grip)

    # Spiral grip wrap rings
    for i in range(9):
        y = -0.062 + i * 0.0185
        bpy.ops.mesh.primitive_torus_add(major_radius=0.0143, minor_radius=0.0014, major_segments=20, minor_segments=8,
                                         location=(0, y, 0), rotation=(math.radians(82), math.radians(12), 0))
        ring = bpy.context.active_object
        shade_smooth(ring)
        ring.data.materials.append(mat_grip)
        objs.append(ring)

    # Metallic Gold Butt Cap & Grip Finishing Tape
    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.0165, depth=0.015, location=(0, -0.078, 0), rotation=(math.radians(90), 0, 0))
    cap = bpy.context.active_object; shade_smooth(cap); cap.data.materials.append(mat_gold); objs.append(cap)

    bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.0146, depth=0.014, location=(0, 0.103, 0), rotation=(math.radians(90), 0, 0))
    tape = bpy.context.active_object; shade_smooth(tape); tape.data.materials.append(mat_crimson); objs.append(tape)

    # Sculpted Front Cone
    bpy.ops.mesh.primitive_cone_add(vertices=20, radius1=0.0132, radius2=0.0046, depth=0.048, location=(0, 0.132, 0), rotation=(math.radians(-90), 0, 0))
    cone = bpy.context.active_object; shade_smooth(cone); cone.data.materials.append(mat_carbon); objs.append(cone)

    # Slim High-Modulus Graphite Shaft (+0.15 to +0.365) with gold graphic band
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.0038, depth=0.215, location=(0, 0.258, 0), rotation=(math.radians(90), 0, 0))
    shaft = bpy.context.active_object; shade_smooth(shaft); shaft.data.materials.append(mat_carbon); objs.append(shaft)

    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.0041, depth=0.035, location=(0, 0.265, 0), rotation=(math.radians(90), 0, 0))
    sband = bpy.context.active_object; shade_smooth(sband); sband.data.materials.append(mat_gold); objs.append(sband)

    # Sculpted T-Joint
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0.365, 0))
    tj = bpy.context.active_object
    tj.scale = (0.022, 0.018, 0.011)
    bpy.ops.object.transform_apply(scale=True)
    shade_smooth(tj)
    tj.data.materials.append(mat_crimson)
    objs.append(tj)

    # 2. High-res 48-segment Isometric Aero-Box Head Frame (with 3-material accents!)
    bm = bmesh.new()
    segs = 48
    rx, ry = 0.100, 0.124
    cy = 0.488
    ring_pts = []
    for i in range(segs):
        a = 2 * math.pi * i / segs
        px = math.copysign(abs(math.cos(a)) ** 0.86 * rx, math.cos(a))
        py = cy + math.copysign(abs(math.sin(a)) ** 0.88 * ry, math.sin(a))
        ring_pts.append(Vector((px, py, 0.0)))

    tube_rx, tube_rz, sides = 0.0052, 0.0066, 12
    loops = []
    for i, p in enumerate(ring_pts):
        p_next = ring_pts[(i + 1) % segs]
        p_prev = ring_pts[(i - 1) % segs]
        tan = (p_next - p_prev).normalized()
        nxy = Vector((tan.y, -tan.x, 0.0)).normalized()
        nz = Vector((0.0, 0.0, 1.0))
        loop = []
        for j in range(sides):
            ang = 2 * math.pi * j / sides
            v_pos = p + nxy * (math.cos(ang) * tube_rx) + nz * (math.sin(ang) * tube_rz)
            loop.append(bm.verts.new(v_pos))
        loops.append(loop)

    for i in range(segs):
        l1, l2 = loops[i], loops[(i + 1) % segs]
        # Accent striping: top & sides crimson/gold, rest sleek dark carbon
        ang_deg = (i / segs) * 360.0
        mat_idx = 0
        if (60 <= ang_deg <= 120) or (255 <= ang_deg <= 285):
            mat_idx = 1  # Crimson top & T-throat
        elif (15 <= ang_deg <= 40) or (140 <= ang_deg <= 165):
            mat_idx = 2  # Gold side aero highlights
        for j in range(sides):
            jn = (j + 1) % sides
            f = bm.faces.new((l1[j], l2[j], l2[jn], l1[jn]))
            f.material_index = mat_idx
            f.smooth = True

    fmesh = bpy.data.meshes.new("Racket_Frame_Mesh")
    bm.to_mesh(fmesh); bm.free()
    frame = bpy.data.objects.new("Racket_Frame", fmesh)
    bpy.context.collection.objects.link(frame)
    frame.data.materials.append(mat_carbon)
    frame.data.materials.append(mat_crimson)
    frame.data.materials.append(mat_gold)
    objs.append(frame)

    # 3. Crisp Alpha-Textured String Bed Plane inside the isometric head!
    sbm = bmesh.new()
    s_verts = []
    for p in ring_pts:
        # Shrink slightly inside frame inner rim
        rel = p - Vector((0, cy, 0))
        inner = Vector((rel.x * 0.96, cy + rel.y * 0.96, 0.0))
        s_verts.append(sbm.verts.new(inner))
    center_v = sbm.verts.new((0, cy, 0.0))
    uv_layer = sbm.loops.layers.uv.new("UVMap")
    for i in range(segs):
        v1 = s_verts[i]
        v2 = s_verts[(i + 1) % segs]
        face = sbm.faces.new((center_v, v1, v2))
        for loop in face.loops:
            co = loop.vert.co
            u = (co.x / (rx * 1.96)) + 0.5
            v = ((co.y - cy) / (ry * 1.96)) + 0.5
            loop[uv_layer].uv = (u, v)

    smesh = bpy.data.meshes.new("Racket_StringBed_Mesh")
    sbm.to_mesh(smesh); sbm.free()
    strings = bpy.data.objects.new("Racket_Strings", smesh)
    bpy.context.collection.objects.link(strings)
    strings.data.materials.append(mat_string)
    objs.append(strings)

    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = grip
    bpy.ops.object.join()
    grip.name = "ProRacket"
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bpy.ops.export_scene.fbx(filepath=os.path.join(OUT_MODELS, "ProRacket.fbx"), use_selection=True, path_mode='COPY', embed_textures=True, apply_scale_options='FBX_SCALE_ALL')
    print("Exported upgraded ProRacket.fbx")

def build_pro_shuttlecock():
    """Photorealistic BWF 16-feather goose shuttlecock with cork, red/gold bands, rachis quills & dual stitch rings."""
    clear_scene()
    mat_cork = make_mat("ShuttleCork", (0.98, 0.97, 0.95), roughness=0.38)
    mat_red = make_mat("ShuttleBandRed", (0.86, 0.10, 0.12), roughness=0.32)
    mat_gold = make_mat("ShuttleBandGold", (0.96, 0.78, 0.22), metallic=0.65, roughness=0.25)
    mat_feather = make_mat("ShuttleFeather", (0.99, 0.99, 0.98), roughness=0.48, double_sided=True)
    mat_quill = make_mat("ShuttleQuill", (0.94, 0.93, 0.89), roughness=0.42)

    objs = []
    # Smooth cork hemisphere dome (+Z nose)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=14, radius=0.0138, location=(0, 0, 0.012))
    cork = bpy.context.active_object
    cork.scale = (1.0, 1.0, 1.18)
    shade_smooth(cork)
    cork.data.materials.append(mat_cork)
    objs.append(cork)

    # Red & Gold BWF Tournament Collar Bands
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.0141, depth=0.0045, location=(0, 0, 0.0025))
    b1 = bpy.context.active_object; shade_smooth(b1); b1.data.materials.append(mat_red); objs.append(b1)
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.0142, depth=0.0022, location=(0, 0, -0.0005))
    b2 = bpy.context.active_object; shade_smooth(b2); b2.data.materials.append(mat_gold); objs.append(b2)

    # Dual white cotton thread stitching rings tying the 16 quills
    for z_ring, r_ring in [(-0.014, 0.0168), (-0.025, 0.0205)]:
        bpy.ops.mesh.primitive_torus_add(major_radius=r_ring, minor_radius=0.00085, major_segments=24, minor_segments=6, location=(0, 0, z_ring))
        sr = bpy.context.active_object; shade_smooth(sr); sr.data.materials.append(mat_quill); objs.append(sr)

    # 16 overlapping curved goose feathers + individual quills (rachis)
    bm_f = bmesh.new()
    bm_q = bmesh.new()
    n_f = 16
    for i in range(n_f):
        ang = 2 * math.pi * i / n_f
        rad = Vector((math.cos(ang), math.sin(ang), 0))
        tan = Vector((-math.sin(ang), math.cos(ang), 0))

        # Quill shaft from cork (r=0.0115, z=0.0) to feather tip (r=0.0325, z=-0.068)
        p_start = rad * 0.0115 + Vector((0, 0, 0.0))
        p_end   = rad * 0.0325 + Vector((0, 0, -0.068))
        q_w = 0.0009
        qv0 = bm_q.verts.new(p_start - tan * q_w)
        qv1 = bm_q.verts.new(p_start + tan * q_w)
        qv2 = bm_q.verts.new(p_end   + tan * q_w)
        qv3 = bm_q.verts.new(p_end   - tan * q_w)
        bm_q.faces.new((qv0, qv1, qv2, qv3))

        # Tapered curved feather vane starting from upper stitch ring (z=-0.022) to rounded tip (z=-0.069)
        p_m0 = rad * 0.0195 + Vector((0, 0, -0.022)) - tan * 0.0028
        p_m1 = rad * 0.0195 + Vector((0, 0, -0.022)) + tan * 0.0036
        p_w0 = rad * 0.0290 + Vector((0, 0, -0.052)) - tan * 0.0052 + rad * 0.0014
        p_w1 = rad * 0.0290 + Vector((0, 0, -0.052)) + tan * 0.0074 - rad * 0.0008
        p_t0 = rad * 0.0332 + Vector((0, 0, -0.068)) - tan * 0.0038 + rad * 0.0016
        p_t1 = rad * 0.0332 + Vector((0, 0, -0.068)) + tan * 0.0056 - rad * 0.0010

        v0, v1 = bm_f.verts.new(p_m0), bm_f.verts.new(p_m1)
        v2, v3 = bm_f.verts.new(p_w1), bm_f.verts.new(p_w0)
        v4, v5 = bm_f.verts.new(p_t1), bm_f.verts.new(p_t0)
        f1 = bm_f.faces.new((v0, v1, v2, v3)); f1.smooth = True
        f2 = bm_f.faces.new((v3, v2, v4, v5)); f2.smooth = True

    qmesh = bpy.data.meshes.new("Quills"); bm_q.to_mesh(qmesh); bm_q.free()
    qobj = bpy.data.objects.new("ShuttleQuills", qmesh); bpy.context.collection.objects.link(qobj); qobj.data.materials.append(mat_quill); objs.append(qobj)

    fmesh = bpy.data.meshes.new("Feathers"); bm_f.to_mesh(fmesh); bm_f.free()
    fobj = bpy.data.objects.new("ShuttleFeathers", fmesh); bpy.context.collection.objects.link(fobj); fobj.data.materials.append(mat_feather); objs.append(fobj)

    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = cork
    bpy.ops.object.join()
    cork.name = "ProShuttlecock"
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bpy.ops.export_scene.fbx(filepath=os.path.join(OUT_MODELS, "ProShuttlecock.fbx"), use_selection=True, apply_scale_options='FBX_SCALE_ALL')
    print("Exported upgraded ProShuttlecock.fbx")

def build_arena():
    """BWF Super 1000 Stadium Arena with packed crowd stands, roof trusses, glowing floodlights, umpire & line judge chairs."""
    clear_scene()
    mat_court = make_mat("CourtSurface", (1, 1, 1), roughness=0.36, tex_path=os.path.join(TEX_DIR, "court_albedo.png"))
    mat_net = make_mat("BadmintonNet", (1, 1, 1), roughness=0.65, tex_path=os.path.join(TEX_DIR, "net_mesh.png"), alpha=True, double_sided=True)
    mat_tape = make_mat("NetTopTape", (0.97, 0.98, 0.99), roughness=0.38, double_sided=True)
    mat_metal = make_mat("NetPostMetal", (0.22, 0.25, 0.30), metallic=0.88, roughness=0.25)
    mat_ad = make_mat("AdBoardLED", (1, 1, 1), roughness=0.28, emission=(1, 1, 1, 0.95), tex_path=os.path.join(TEX_DIR, "adboard_tex.png"))
    mat_crowd = make_mat("StadiumCrowd", (1, 1, 1), roughness=0.82, tex_path=os.path.join(TEX_DIR, "stadium_crowd.png"))
    mat_chair = make_mat("UmpireChair", (0.14, 0.22, 0.34), metallic=0.25, roughness=0.4)
    mat_wall = make_mat("ArenaWall", (0.07, 0.10, 0.16), roughness=0.82)
    mat_truss = make_mat("RoofTruss", (0.12, 0.15, 0.22), metallic=0.7, roughness=0.4)
    mat_lamp = make_mat("FloodlightLamp", (1.0, 0.98, 0.94), emission=(1.0, 0.98, 0.92, 4.0))

    # 1. Court Surface (12.0m x 20.0m) + Arena Hall Floor
    bpy.ops.mesh.primitive_plane_add(size=1.0, location=(0, 0, 0))
    court = bpy.context.active_object; court.name = "Court_Floor"; court.scale = (12.0, 20.0, 1.0)
    bpy.ops.object.transform_apply(scale=True); court.data.materials.append(mat_court)

    bpy.ops.mesh.primitive_plane_add(size=1.0, location=(0, 0, -0.02))
    hall = bpy.context.active_object; hall.name = "Arena_OuterFloor"; hall.scale = (44.0, 50.0, 1.0)
    bpy.ops.object.transform_apply(scale=True); hall.data.materials.append(mat_wall)

    # 2. BWF Net Posts, Weighted Wheel Bases & Tensioned Net
    for sx, name in [(-3.05, "NetPost_L"), (3.05, "NetPost_R")]:
        bpy.ops.mesh.primitive_cylinder_add(vertices=18, radius=0.026, depth=1.55, location=(sx, 0, 0.775))
        p = bpy.context.active_object; p.name = name; shade_smooth(p); p.data.materials.append(mat_metal)
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(sx + (0.16 if sx > 0 else -0.16), 0, 0.055))
        b = bpy.context.active_object; b.scale = (0.38, 0.28, 0.11); bpy.ops.object.transform_apply(scale=True); b.data.materials.append(mat_metal)

    bm = bmesh.new()
    nx = 28
    vb, vt = [], []
    for i in range(nx + 1):
        x = -3.05 + 6.10 * (i / nx)
        sag = 0.026 * (1.0 - (x / 3.05) ** 2)
        vb.append(bm.verts.new((x, 0, 0.79)))
        vt.append(bm.verts.new((x, 0, 1.55 - sag - 0.045)))
    uv_l = bm.loops.layers.uv.new("UVMap")
    for i in range(nx):
        f = bm.faces.new((vb[i], vb[i+1], vt[i+1], vt[i]))
        u0, u1 = i / nx * 12.0, (i + 1) / nx * 12.0
        for loop, uv in zip(f.loops, [(u0, 0), (u1, 0), (u1, 1.5), (u0, 1.5)]):
            loop[uv_l].uv = uv
    nmesh = bpy.data.meshes.new("BadmintonNetMesh"); bm.to_mesh(nmesh); bm.free()
    nobj = bpy.data.objects.new("Court_NetMesh", nmesh); bpy.context.collection.objects.link(nobj); nobj.data.materials.append(mat_net)

    bm_t = bmesh.new()
    tb, tt = [], []
    for i in range(nx + 1):
        x = -3.05 + 6.10 * (i / nx)
        sag = 0.026 * (1.0 - (x / 3.05) ** 2)
        tb.append(bm_t.verts.new((x, 0, 1.55 - sag - 0.05)))
        tt.append(bm_t.verts.new((x, 0, 1.55 - sag)))
    for i in range(nx):
        bm_t.faces.new((tb[i], tb[i+1], tt[i+1], tt[i]))
    tmesh = bpy.data.meshes.new("NetTopTapeMesh"); bm_t.to_mesh(tmesh); bm_t.free()
    tobj = bpy.data.objects.new("Court_NetTape", tmesh); bpy.context.collection.objects.link(tobj); tobj.data.materials.append(mat_tape)

    # 3. Detailed Umpire High Chair (right side from player view: -X = right in Three.js, +X = left; keep at -3.85)
    for lx, ly in [(-4.05, -0.34), (-3.65, -0.34), (-4.05, 0.34), (-3.65, 0.34)]:
        bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.022, depth=1.9, location=(lx, ly, 0.95))
        bpy.context.active_object.data.materials.append(mat_metal)
    for step_z in (0.45, 0.90, 1.35):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(-3.85, -0.34, step_z))
        st = bpy.context.active_object; st.scale = (0.42, 0.05, 0.03); bpy.ops.object.transform_apply(scale=True); st.data.materials.append(mat_metal)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(-3.85, 0, 1.90))
    seat = bpy.context.active_object; seat.scale = (0.50, 0.52, 0.07); bpy.ops.object.transform_apply(scale=True); seat.data.materials.append(mat_chair)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(-4.08, 0, 2.22))
    back = bpy.context.active_object; back.scale = (0.07, 0.52, 0.58); bpy.ops.object.transform_apply(scale=True); back.data.materials.append(mat_chair)

    # Service Judge Chair (opposite side)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(3.85, 0, 0.55))
    sj = bpy.context.active_object; sj.scale = (0.48, 0.48, 0.06); bpy.ops.object.transform_apply(scale=True); sj.data.materials.append(mat_chair)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(4.07, 0, 0.85))
    sjb = bpy.context.active_object; sjb.scale = (0.06, 0.48, 0.55); bpy.ops.object.transform_apply(scale=True); sjb.data.materials.append(mat_chair)

    # 4. Glowing LED Perimeter Sponsor Boards
    def add_adboard(name, loc, rot_z, length):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=(0, 0, math.radians(rot_z)))
        b = bpy.context.active_object; b.name = name
        b.scale = (length, 0.16, 0.78); bpy.ops.object.transform_apply(scale=True); b.data.materials.append(mat_ad)

    add_adboard("AdBoard_Back", (0, 10.2, 0.39), 0, 12.2)
    add_adboard("AdBoard_Left_1", (-6.1, -4.6, 0.39), 90, 8.6)
    add_adboard("AdBoard_Left_2", (-6.1, 4.6, 0.39), 90, 8.6)
    add_adboard("AdBoard_Right_1", (6.1, -4.6, 0.39), 90, 8.6)
    add_adboard("AdBoard_Right_2", (6.1, 4.6, 0.39), 90, 8.6)

    # 5. Packed Sloped Stadium Crowd Stands (Back + Left + Right)
    def add_crowd_slope(name, loc, rot, sx, sy):
        bpy.ops.mesh.primitive_plane_add(size=1.0, location=loc, rotation=rot)
        p = bpy.context.active_object; p.name = name
        p.scale = (sx, sy, 1.0); bpy.ops.object.transform_apply(scale=True)
        p.data.materials.append(mat_crowd)

    # Far end grandstands (facing camera at -Y looking +Y)
    add_crowd_slope("Crowd_Back_Lower", (0, 13.8, 2.7), (math.radians(58), 0, 0), 22.0, 6.2)
    add_crowd_slope("Crowd_Back_Upper", (0, 17.5, 6.4), (math.radians(52), 0, 0), 26.0, 5.8)
    # Left & Right side grandstands
    add_crowd_slope("Crowd_Side_L", (-9.4, 0, 2.9), (math.radians(58), 0, math.radians(-90)), 22.0, 6.5)
    add_crowd_slope("Crowd_Side_R", (9.4, 0, 2.9),  (math.radians(58), 0, math.radians(90)),  22.0, 6.5)

    # Dark curved backdrop wall behind grandstands
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 20.5, 6.5))
    bw = bpy.context.active_object; bw.scale = (36.0, 0.5, 14.0); bpy.ops.object.transform_apply(scale=True); bw.data.materials.append(mat_wall)

    # 6. Overhead BWF Stadium Roof Trusses & 8 Glowing LED Floodlight Banks!
    for y_beam in (-5.0, 0.0, 5.0, 10.5):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, y_beam, 9.6))
        tr = bpy.context.active_object; tr.scale = (24.0, 0.35, 0.45); bpy.ops.object.transform_apply(scale=True); tr.data.materials.append(mat_truss)
        for lx in (-4.8, 0.0, 4.8):
            bpy.ops.mesh.primitive_cube_add(size=1.0, location=(lx, y_beam, 9.25))
            fl = bpy.context.active_object; fl.scale = (1.6, 0.55, 0.14); bpy.ops.object.transform_apply(scale=True); fl.data.materials.append(mat_lamp)

    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.fbx(filepath=os.path.join(OUT_MODELS, "BadmintonArena.fbx"), use_selection=True, path_mode='COPY', embed_textures=True, apply_scale_options='FBX_SCALE_ALL')
    print("Exported upgraded BadmintonArena.fbx")

def customize_and_export_athletes():
    """Create 4 clean BWF Pro Athlete FBXs with custom sports jersey patterns & ZERO 'Ready Player Me' text."""
    configs = [
        ("Athlete_Male_Red",    os.path.join(EXT_DIR, "Anims", "Masculine_TPose.fbx"), (0.94, 0.12, 0.16), (0.98, 0.80, 0.15)),
        ("Athlete_Male_Blue",   os.path.join(EXT_DIR, "Anims", "Masculine_TPose.fbx"), (0.10, 0.46, 0.96), (0.15, 0.90, 0.95)),
        ("Athlete_Female_Gold", os.path.join(EXT_DIR, "Anims", "Feminine_TPose.fbx"),  (0.96, 0.70, 0.10), (0.14, 0.18, 0.28)),
        ("Athlete_Female_Teal", os.path.join(EXT_DIR, "Anims", "Feminine_TPose.fbx"),  (0.08, 0.78, 0.64), (0.98, 0.98, 1.00)),
    ]

    for out_name, src_fbx, jersey_rgb, accent_rgb in configs:
        clear_scene()
        bpy.ops.import_scene.fbx(filepath=src_fbx)
        for act in list(bpy.data.actions):
            bpy.data.actions.remove(act)
        arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
        if arm.animation_data:
            arm.animation_data_clear()

        mesh_obj = [o for o in bpy.data.objects if o.type == 'MESH'][0]
        mesh = mesh_obj.data
        uv_layer = mesh.uv_layers.active.data if mesh.uv_layers.active else None

        for mat in bpy.data.materials:
            if not mat.use_nodes:
                continue
            bsdf = mat.node_tree.nodes.get("Principled BSDF")
            if bsdf:
                if "Roughness" in bsdf.inputs: bsdf.inputs["Roughness"].default_value = 0.72
                if "Metallic" in bsdf.inputs: bsdf.inputs["Metallic"].default_value = 0.0
            for node in mat.node_tree.nodes:
                if node.type == 'TEX_IMAGE' and node.image and "Diffuse" in node.image.name:
                    img = node.image
                    if img.packed_file:
                        img.unpack(method='REMOVE')
                    W, H = img.size[0], img.size[1]
                    arr = np.array(img.pixels[:], dtype=np.float32).reshape((H, W, 4))

                    # Full torso + sleeves shirt mask (0.94 <= world Z <= 1.54)
                    shirt_uv_mask = np.zeros((H, W), dtype=bool)
                    if uv_layer is not None:
                        mw = mesh_obj.matrix_world
                        for poly in mesh.polygons:
                            center = mw @ poly.center
                            if 0.94 <= center.z <= 1.54 and abs(center.x) < 0.36:
                                uvs = [uv_layer[li].uv for li in poly.loop_indices]
                                xs = [int(np.clip(u.x, 0, 1) * (W - 1)) for u in uvs]
                                ys = [int(np.clip(u.y, 0, 1) * (H - 1)) for u in uvs]
                                x0, x1 = max(0, min(xs) - 2), min(W - 1, max(xs) + 2)
                                y0, y1 = max(0, min(ys) - 2), min(H - 1, max(ys) + 2)
                                shirt_uv_mask[y0:y1+1, x0:x1+1] = True

                    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
                    lum = 0.299 * r + 0.587 * g + 0.114 * b
                    # Skin pixels are strictly warm (r > b + 0.06); paint OVER the white RPM logo too!
                    is_skin = (r > b + 0.055) & (lum > 0.15)
                    is_shirt = shirt_uv_mask & (~is_skin)

                    # Add sleek diagonal pro badminton stripe pattern in UV space
                    yy, xx = np.mgrid[0:H, 0:W]
                    diag_band = ((xx + yy) % 240 > 195) & ((xx + yy) % 240 < 220)
                    # Smooth cloth shading preservation (flatten old logo contrast)
                    cloth_shade = np.where(lum > 0.45, 0.78, np.clip(lum * 2.4 + 0.58, 0.55, 0.94))

                    for ch in range(3):
                        c_target = np.where(diag_band, accent_rgb[ch], jersey_rgb[ch])
                        arr[:, :, ch] = np.where(is_shirt, np.clip(cloth_shade * c_target, 0.0, 1.0), arr[:, :, ch])

                    img.pixels.foreach_set(arr.ravel())
                    img.update()
                    safe_img_name = img.name.replace(" ", "_")
                    tmp_png = os.path.join(TEX_DIR, f"{out_name}_{safe_img_name}.png")
                    img.filepath_raw = tmp_png
                    img.file_format = 'PNG'
                    img.save()
                    img.filepath = tmp_png
                    img.pack()

        bpy.ops.object.select_all(action='SELECT')
        out_fbx = os.path.join(OUT_MODELS, f"{out_name}.fbx")
        bpy.ops.export_scene.fbx(
            filepath=out_fbx,
            use_selection=True,
            path_mode='COPY',
            embed_textures=True,
            apply_scale_options='FBX_SCALE_ALL'
        )
        print("Exported upgraded", out_fbx)

if __name__ == "__main__":
    build_pro_racket()
    build_pro_shuttlecock()
    build_arena()
    customize_and_export_athletes()
