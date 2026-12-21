import math
import os
import bpy
import bmesh
from mathutils import Vector, Euler

OUT_MODELS = r"d:\Linh tinh\BadmintonPro3D\UnityAssets\Models"
TEX_DIR = r"d:\Linh tinh\BadmintonPro3D\UnityAssets\Textures"
EXT_DIR = r"d:\Linh tinh\BadmintonPro3D\ExternalAssets"
os.makedirs(OUT_MODELS, exist_ok=True)

def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def make_mat(name, color, metallic=0.0, roughness=0.5, emission=None, tex_path=None, alpha=False):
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
        mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        if alpha:
            mat.node_tree.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
            mat.blend_method = 'BLEND' if hasattr(mat, 'blend_method') else 'OPAQUE'
        if emission is not None:
            mat.node_tree.links.new(tex.outputs["Color"], bsdf.inputs["Emission Color"])
    return mat

def build_pro_racket():
    clear_scene()
    objs = []

    mat_carbon = make_mat("CarbonFrame", (0.06, 0.07, 0.09), metallic=0.4, roughness=0.25)
    mat_accent = make_mat("RacketAccent", (0.95, 0.18, 0.12), metallic=0.2, roughness=0.3)
    mat_grip = make_mat("RacketGrip", (0.14, 0.14, 0.16), metallic=0.0, roughness=0.85)
    mat_string = make_mat("RacketString", (0.92, 0.96, 1.0), metallic=0.0, roughness=0.35)

    # Origin (0,0,0) = center of palm grip. Racket extends along +Y up to +0.60m, butt cap at -0.075m.
    # 1. Handle grip (-0.075 to +0.105)
    bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.0145, depth=0.18, location=(0, 0.015, 0), rotation=(math.radians(90), 0, 0))
    grip = bpy.context.active_object
    grip.name = "Racket_Grip"
    grip.data.materials.append(mat_grip)
    objs.append(grip)

    # Butt cap
    bpy.ops.mesh.primitive_cylinder_add(vertices=14, radius=0.0165, depth=0.014, location=(0, -0.075, 0), rotation=(math.radians(90), 0, 0))
    cap = bpy.context.active_object
    cap.name = "Racket_ButtCap"
    cap.data.materials.append(mat_accent)
    objs.append(cap)

    # Cone
    bpy.ops.mesh.primitive_cone_add(vertices=14, radius1=0.013, radius2=0.0055, depth=0.045, location=(0, 0.125, 0), rotation=(math.radians(-90), 0, 0))
    cone = bpy.context.active_object
    cone.name = "Racket_Cone"
    cone.data.materials.append(mat_carbon)
    objs.append(cone)

    # Shaft (+0.14 to +0.365)
    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.0042, depth=0.225, location=(0, 0.252, 0), rotation=(math.radians(90), 0, 0))
    shaft = bpy.context.active_object
    shaft.name = "Racket_Shaft"
    shaft.data.materials.append(mat_carbon)
    objs.append(shaft)

    # Isometric Head Frame (loop in X-Y plane, centered at Y = 0.485, radius X=0.100, radius Y=0.122)
    bm = bmesh.new()
    segs = 36
    rx, ry = 0.098, 0.122
    cy = 0.485
    ring_pts = []
    for i in range(segs):
        a = 2 * math.pi * i / segs
        # Slight isometric squaring on upper head
        px = math.copysign(abs(math.cos(a)) ** 0.88 * rx, math.cos(a))
        py = cy + math.copysign(abs(math.sin(a)) ** 0.90 * ry, math.sin(a))
        ring_pts.append(Vector((px, py, 0.0)))

    # Extrude octagonal cross-section along ring
    tube_r_x = 0.0055
    tube_r_z = 0.0065
    tube_sides = 8
    loops = []
    for i, p in enumerate(ring_pts):
        p_next = ring_pts[(i + 1) % segs]
        p_prev = ring_pts[(i - 1) % segs]
        tangent = (p_next - p_prev).normalized()
        normal_xy = Vector((tangent.y, -tangent.x, 0.0)).normalized()
        normal_z = Vector((0.0, 0.0, 1.0))
        loop = []
        for j in range(tube_sides):
            ang = 2 * math.pi * j / tube_sides
            v_pos = p + normal_xy * (math.cos(ang) * tube_r_x) + normal_z * (math.sin(ang) * tube_r_z)
            loop.append(bm.verts.new(v_pos))
        loops.append(loop)

    for i in range(segs):
        l1 = loops[i]
        l2 = loops[(i + 1) % segs]
        for j in range(tube_sides):
            jn = (j + 1) % tube_sides
            bm.faces.new((l1[j], l2[j], l2[jn], l1[jn]))

    frame_mesh = bpy.data.meshes.new("Racket_Frame_Mesh")
    bm.to_mesh(frame_mesh)
    bm.free()
    frame = bpy.data.objects.new("Racket_Frame", frame_mesh)
    bpy.context.collection.objects.link(frame)
    frame.data.materials.append(mat_accent)
    objs.append(frame)

    # Strings (crisp thin crossed strings inside the head)
    s_bm = bmesh.new()
    def add_string_box(p0, p1, r=0.0008):
        d = (p1 - p0)
        length = d.length
        if length < 0.01:
            return
        mid = (p0 + p1) * 0.5
        ret = bmesh.ops.create_cube(s_bm, size=1.0)
        verts = ret["verts"]
        # Orient along d
        up = Vector((0, 0, 1))
        dir_n = d.normalized()
        side = dir_n.cross(up).normalized()
        for v in verts:
            lx, ly, lz = v.co.x * length, v.co.y * r * 2, v.co.z * r * 2
            v.co = mid + dir_n * lx + side * ly + up * lz

    for ix in range(-8, 9):
        x = ix * 0.0105
        if abs(x) < rx * 0.92:
            y_span = ry * (1.0 - (abs(x) / rx) ** 2.2) ** 0.45
            add_string_box(Vector((x, cy - y_span, 0)), Vector((x, cy + y_span, 0)))

    for iy in range(-10, 11):
        dy = iy * 0.0105
        if abs(dy) < ry * 0.92:
            x_span = rx * (1.0 - (abs(dy) / ry) ** 2.2) ** 0.45
            add_string_box(Vector((-x_span, cy + dy, 0)), Vector((x_span, cy + dy, 0)))

    s_mesh = bpy.data.meshes.new("Racket_Strings_Mesh")
    s_bm.to_mesh(s_mesh)
    s_bm.free()
    strings = bpy.data.objects.new("Racket_Strings", s_mesh)
    bpy.context.collection.objects.link(strings)
    strings.data.materials.append(mat_string)
    objs.append(strings)

    # Join all parts into one clean mesh object
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = grip
    bpy.ops.object.join()
    grip.name = "ProRacket"
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bpy.ops.export_scene.fbx(filepath=os.path.join(OUT_MODELS, "ProRacket.fbx"), use_selection=True, apply_scale_options='FBX_SCALE_ALL')
    print("Exported ProRacket.fbx")

def build_pro_shuttlecock():
    clear_scene()
    mat_cork = make_mat("ShuttleCork", (0.97, 0.96, 0.94), roughness=0.45)
    mat_band = make_mat("ShuttleBand", (0.85, 0.12, 0.12), roughness=0.35)
    mat_feather = make_mat("ShuttleFeather", (0.98, 0.98, 0.97), roughness=0.55)

    objs = []
    # Origin at cork center. Nose points toward +Z (in Blender Y-up FBX export, let's build nose at +Z).
    bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=10, radius=0.0135, location=(0, 0, 0.012))
    cork = bpy.context.active_object
    cork.scale = (1.0, 1.0, 1.15)
    cork.data.materials.append(mat_cork)
    objs.append(cork)

    # Red collar tape
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.0138, depth=0.006, location=(0, 0, 0.002))
    band = bpy.context.active_object
    band.data.materials.append(mat_band)
    objs.append(band)

    # 16 angled overlapping tapered feathers extending toward -Z (skirt flare radius ~0.033m at z=-0.068m)
    bm = bmesh.new()
    n_feathers = 16
    for i in range(n_feathers):
        ang = 2 * math.pi * i / n_feathers
        # Inner quill base at r=0.012, z=0.000; outer tip at r=0.033, z=-0.066
        r0, z0 = 0.012, 0.000
        r1, z1 = 0.033, -0.066
        w0, w1 = 0.0032, 0.0072
        rad = Vector((math.cos(ang), math.sin(ang), 0))
        tan = Vector((-math.sin(ang), math.cos(ang), 0))
        # Slight overlap twist
        twist = rad * 0.0012
        p_b0 = rad * r0 + Vector((0, 0, z0)) - tan * w0
        p_b1 = rad * r0 + Vector((0, 0, z0)) + tan * w0
        p_t1 = rad * r1 + Vector((0, 0, z1)) + tan * w1 + twist
        p_t0 = rad * r1 + Vector((0, 0, z1)) - tan * w1 - twist
        v0 = bm.verts.new(p_b0)
        v1 = bm.verts.new(p_b1)
        v2 = bm.verts.new(p_t1)
        v3 = bm.verts.new(p_t0)
        bm.faces.new((v0, v1, v2, v3))

    f_mesh = bpy.data.meshes.new("Shuttle_Feathers")
    bm.to_mesh(f_mesh)
    bm.free()
    feathers = bpy.data.objects.new("Feathers", f_mesh)
    bpy.context.collection.objects.link(feathers)
    feathers.data.materials.append(mat_feather)
    objs.append(feathers)

    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = cork
    bpy.ops.object.join()
    cork.name = "ProShuttlecock"
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    bpy.ops.export_scene.fbx(filepath=os.path.join(OUT_MODELS, "ProShuttlecock.fbx"), use_selection=True, apply_scale_options='FBX_SCALE_ALL')
    print("Exported ProShuttlecock.fbx")

def build_arena():
    clear_scene()
    # Blender is Z-up; FBX export converts Z-up -> Y-up automatically for Unity!
    # So in Blender: X = court width (-3.05..+3.05), Y = court length (-6.7..+6.7), Z = height up!
    mat_court = make_mat("CourtSurface", (1, 1, 1), roughness=0.42, tex_path=os.path.join(TEX_DIR, "court_albedo.png"))
    mat_net = make_mat("BadmintonNet", (1, 1, 1), roughness=0.7, tex_path=os.path.join(TEX_DIR, "net_mesh.png"), alpha=True)
    mat_tape = make_mat("NetTopTape", (0.96, 0.97, 0.98), roughness=0.4)
    mat_metal = make_mat("NetPostMetal", (0.18, 0.20, 0.24), metallic=0.85, roughness=0.28)
    mat_ad = make_mat("AdBoardLED", (1, 1, 1), roughness=0.3, emission=(1, 1, 1, 0.9), tex_path=os.path.join(TEX_DIR, "adboard_tex.png"))
    mat_chair = make_mat("UmpireChair", (0.12, 0.18, 0.28), metallic=0.3, roughness=0.45)
    mat_seat = make_mat("StadiumStands", (0.10, 0.13, 0.19), roughness=0.75)
    mat_seat_accent = make_mat("SeatRowAccent", (0.15, 0.32, 0.55), roughness=0.65)
    mat_wall = make_mat("ArenaWall", (0.06, 0.08, 0.12), roughness=0.85)

    # 1. Court Floor Mat (11.0m x 19.0m at Z=0)
    bpy.ops.mesh.primitive_plane_add(size=1.0, location=(0, 0, 0))
    court = bpy.context.active_object
    court.name = "Court_Floor"
    court.scale = (11.0, 19.0, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    court.data.materials.append(mat_court)

    # Outer stadium hall floor (30m x 38m at Z=-0.01)
    bpy.ops.mesh.primitive_plane_add(size=1.0, location=(0, 0, -0.015))
    hall = bpy.context.active_object
    hall.name = "Arena_OuterFloor"
    hall.scale = (34.0, 42.0, 1.0)
    bpy.ops.object.transform_apply(scale=True)
    hall.data.materials.append(mat_wall)

    # 2. BWF Net Posts at X = ±3.05, Y = 0
    for sx, name in [(-3.05, "NetPost_L"), (3.05, "NetPost_R")]:
        bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.025, depth=1.55, location=(sx, 0, 0.775))
        post = bpy.context.active_object
        post.name = name
        post.data.materials.append(mat_metal)
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(sx + (0.12 if sx > 0 else -0.12), 0, 0.05))
        base = bpy.context.active_object
        base.name = name + "_Base"
        base.scale = (0.34, 0.24, 0.10)
        bpy.ops.object.transform_apply(scale=True)
        base.data.materials.append(mat_metal)

    # 3. Net Mesh (X: -3.05..+3.05, Z: 0.79..1.55 with gentle BWF center sag to 1.524m)
    bm = bmesh.new()
    nx = 24
    verts_bot, verts_top = [], []
    for i in range(nx + 1):
        t = i / nx
        x = -3.05 + 6.10 * t
        sag = 0.026 * (1.0 - ((x / 3.05) ** 2))
        z_top = 1.55 - sag - 0.04
        z_bot = 0.79
        verts_bot.append(bm.verts.new((x, 0, z_bot)))
        verts_top.append(bm.verts.new((x, 0, z_top)))
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for i in range(nx):
        f = bm.faces.new((verts_bot[i], verts_bot[i+1], verts_top[i+1], verts_top[i]))
        u0, u1 = i / nx * 12.0, (i + 1) / nx * 12.0
        uvs = [(u0, 0), (u1, 0), (u1, 1.5), (u0, 1.5)]
        for loop, uv in zip(f.loops, uvs):
            loop[uv_layer].uv = uv
    net_mesh = bpy.data.meshes.new("BadmintonNetMesh")
    bm.to_mesh(net_mesh)
    bm.free()
    net_obj = bpy.data.objects.new("Court_NetMesh", net_mesh)
    bpy.context.collection.objects.link(net_obj)
    net_obj.data.materials.append(mat_net)

    # White Net Top Tape
    bm_t = bmesh.new()
    vt_b, vt_t = [], []
    for i in range(nx + 1):
        x = -3.05 + 6.10 * (i / nx)
        sag = 0.026 * (1.0 - ((x / 3.05) ** 2))
        z_top = 1.55 - sag
        vt_b.append(bm_t.verts.new((x, 0, z_top - 0.05)))
        vt_t.append(bm_t.verts.new((x, 0, z_top)))
    for i in range(nx):
        bm_t.faces.new((vt_b[i], vt_b[i+1], vt_t[i+1], vt_t[i]))
    tape_mesh = bpy.data.meshes.new("NetTopTapeMesh")
    bm_t.to_mesh(tape_mesh)
    bm_t.free()
    tape_obj = bpy.data.objects.new("Court_NetTape", tape_mesh)
    bpy.context.collection.objects.link(tape_obj)
    tape_obj.data.materials.append(mat_tape)

    # 4. Umpire High Chair (X = -3.75, Y = 0)
    for lx, ly in [(-3.95, -0.35), (-3.55, -0.35), (-3.95, 0.35), (-3.55, 0.35)]:
        bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.022, depth=1.85, location=(lx, ly, 0.925))
        bpy.context.active_object.data.materials.append(mat_metal)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(-3.75, 0, 1.85))
    seat = bpy.context.active_object
    seat.scale = (0.48, 0.50, 0.06)
    bpy.ops.object.transform_apply(scale=True)
    seat.data.materials.append(mat_chair)
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(-3.96, 0, 2.15))
    back = bpy.context.active_object
    back.scale = (0.06, 0.50, 0.55)
    bpy.ops.object.transform_apply(scale=True)
    back.data.materials.append(mat_chair)

    # 5. Perimeter LED Sponsor Boards (left, right, far end)
    def add_adboard(name, loc, rot_z, length):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=(0, 0, math.radians(rot_z)))
        b = bpy.context.active_object
        b.name = name
        b.scale = (length, 0.14, 0.72)
        bpy.ops.object.transform_apply(scale=True)
        b.data.materials.append(mat_ad)

    add_adboard("AdBoard_Back", (0, 9.8, 0.36), 0, 11.4)
    add_adboard("AdBoard_Left_1", (-5.6, -4.5, 0.36), 90, 8.2)
    add_adboard("AdBoard_Left_2", (-5.6, 4.5, 0.36), 90, 8.2)
    add_adboard("AdBoard_Right_1", (5.6, -4.5, 0.36), 90, 8.2)
    add_adboard("AdBoard_Right_2", (5.6, 4.5, 0.36), 90, 8.2)

    # 6. Stadium Bleacher Tiers (back & sides)
    for tier in range(5):
        z_t = 0.6 + tier * 0.65
        dist_y = 11.4 + tier * 1.15
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, dist_y, z_t / 2))
        st = bpy.context.active_object
        st.scale = (20.0, 1.1, z_t)
        bpy.ops.object.transform_apply(scale=True)
        st.data.materials.append(mat_seat_accent if tier % 2 == 0 else mat_seat)

        dist_x = 7.2 + tier * 1.15
        for side in (-1, 1):
            bpy.ops.mesh.primitive_cube_add(size=1.0, location=(side * dist_x, 0, z_t / 2))
            ss = bpy.context.active_object
            ss.scale = (1.1, 20.0, z_t)
            bpy.ops.object.transform_apply(scale=True)
            ss.data.materials.append(mat_seat_accent if tier % 2 == 0 else mat_seat)

    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.fbx(filepath=os.path.join(OUT_MODELS, "BadmintonArena.fbx"), use_selection=True, apply_scale_options='FBX_SCALE_ALL')
    print("Exported BadmintonArena.fbx")

def customize_and_export_athletes():
    """Create 4 distinct Badminton Athlete FBXs with bright pro badminton jerseys."""
    import numpy as np

    configs = [
        ("Athlete_Male_Red",    os.path.join(EXT_DIR, "Anims", "Masculine_TPose.fbx"), (0.94, 0.14, 0.18)),
        ("Athlete_Male_Blue",   os.path.join(EXT_DIR, "Anims", "Masculine_TPose.fbx"), (0.12, 0.48, 0.96)),
        ("Athlete_Female_Gold", os.path.join(EXT_DIR, "Anims", "Feminine_TPose.fbx"),  (0.96, 0.72, 0.12)),
        ("Athlete_Female_Teal", os.path.join(EXT_DIR, "Anims", "Feminine_TPose.fbx"),  (0.10, 0.78, 0.66)),
    ]

    for out_name, src_fbx, jersey_rgb in configs:
        clear_scene()
        bpy.ops.import_scene.fbx(filepath=src_fbx)
        for act in list(bpy.data.actions):
            bpy.data.actions.remove(act)
        arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
        if arm.animation_data:
            arm.animation_data_clear()

        # Assign crisp bright jersey material by splitting upper-torso shirt triangles or tinting dark outfit pixels
        # First collect UV bounding mask for torso shirt faces (world Z between 0.96m and 1.46m in Blender before scale)
        mesh_obj = [o for o in bpy.data.objects if o.type == 'MESH'][0]
        mesh = mesh_obj.data
        uv_layer = mesh.uv_layers.active.data if mesh.uv_layers.active else None

        for mat in bpy.data.materials:
            if not mat.use_nodes:
                continue
            bsdf = mat.node_tree.nodes.get("Principled BSDF")
            if bsdf:
                if "Roughness" in bsdf.inputs: bsdf.inputs["Roughness"].default_value = 0.65
                if "Metallic" in bsdf.inputs: bsdf.inputs["Metallic"].default_value = 0.0
            for node in mat.node_tree.nodes:
                if node.type == 'TEX_IMAGE' and node.image and "Diffuse" in node.image.name:
                    img = node.image
                    if img.packed_file:
                        img.unpack(method='REMOVE')
                    W, H = img.size[0], img.size[1]
                    arr = np.array(img.pixels[:], dtype=np.float32).reshape((H, W, 4))

                    # Build mask of pixels belonging to torso shirt via UV triangles (0.98 <= world Z <= 1.45)
                    shirt_uv_mask = np.zeros((H, W), dtype=bool)
                    if uv_layer is not None:
                        mw = mesh_obj.matrix_world
                        for poly in mesh.polygons:
                            center = mw @ poly.center
                            if 0.98 <= center.z <= 1.45:
                                uvs = [uv_layer[li].uv for li in poly.loop_indices]
                                xs = [int(np.clip(u.x, 0, 1) * (W - 1)) for u in uvs]
                                ys = [int(np.clip(u.y, 0, 1) * (H - 1)) for u in uvs]
                                x0, x1 = max(0, min(xs) - 1), min(W - 1, max(xs) + 1)
                                y0, y1 = max(0, min(ys) - 1), min(H - 1, max(ys) + 1)
                                shirt_uv_mask[y0:y1+1, x0:x1+1] = True

                    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
                    lum = 0.299 * r + 0.587 * g + 0.114 * b
                    # Keep skin (warm r > b + 0.05 and lum > 0.16) and bright logo text (lum > 0.65)
                    is_skin = (r > b + 0.05) & (lum > 0.16)
                    is_logo = lum > 0.65
                    is_shirt = shirt_uv_mask & (~is_skin) & (~is_logo)
                    boosted_lum = np.clip(lum * 3.0 + 0.55, 0.50, 0.96)
                    for ch, c_val in enumerate(jersey_rgb):
                        arr[:, :, ch] = np.where(is_shirt, np.clip(boosted_lum * c_val, 0.0, 1.0), arr[:, :, ch])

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
        print("Exported", out_fbx)

if __name__ == "__main__":
    build_pro_racket()
    build_pro_shuttlecock()
    build_arena()
    customize_and_export_athletes()
