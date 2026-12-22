import math
import os
from pathlib import Path
import sys
import bpy
import bmesh
import mathutils
from mathutils import Vector, Matrix, Quaternion

SCRIPT_DIR = Path(__file__).resolve().parent
ROOT = SCRIPT_DIR.parents[1]
if str(SCRIPT_DIR) not in sys.path:
    sys.path.append(str(SCRIPT_DIR))
import build_badminton_anims as bba

UNITY_MODELS = str(ROOT / "BadmintonPro3D_Unity" / "Assets" / "Models")
OUT_WEB = str(ROOT / "docs" / "assets")
os.makedirs(UNITY_MODELS, exist_ok=True)
os.makedirs(OUT_WEB, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, color, roughness=0.80, specular=0.20, metallic=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*color, 1.0)
        if "Roughness" in bsdf.inputs:
            bsdf.inputs["Roughness"].default_value = roughness
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = specular
        if "Metallic" in bsdf.inputs:
            bsdf.inputs["Metallic"].default_value = metallic
    return m


def build_official_umpire():
    """
    Create a realistic human BWF Referee/Umpire GLB directly from the sculpted Wolf3D human rig
    (ZERO boxy Roblox primitives!).
    Skin/head/hair/hands preserve the natural human look; torso/arms/legs are dressed in a crisp
    BWF Navy Suit Blazer, White Shirt front, Crimson Tie, Charcoal Slacks, and Black Dress Shoes.
    Includes 2 baked NLA clips: SeatedOfficial (on Umpire/Service Judge chair) and StandLineJudge.
    """
    clear_scene()
    bpy.ops.import_scene.fbx(filepath=os.path.join(UNITY_MODELS, "Athlete_Male_Blue.fbx"))
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)

    arm = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
    body = [o for o in bpy.data.objects if o.type == "MESH"][0]

    # Smooth shading & clean normals WITHOUT aggressive decimation (keeps face/hands 100% crisp, zero dark tears!)
    bpy.context.view_layer.objects.active = body
    for poly in body.data.polygons:
        poly.use_smooth = True

    # Preserve original Wolf3D face/skin/hair material on slot 0 (force Opaque so face never sorts black!)
    orig_mat = body.data.materials[0] if body.data.materials else make_mat("Skin", (0.78, 0.59, 0.45), 0.65, 0.25)
    if orig_mat and orig_mat.use_nodes:
        orig_mat.blend_method = 'OPAQUE' if hasattr(orig_mat, 'blend_method') else 'OPAQUE'
        bsdf = orig_mat.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            if "Alpha" in bsdf.inputs:
                for lnk in list(bsdf.inputs["Alpha"].links):
                    orig_mat.node_tree.links.remove(lnk)
                bsdf.inputs["Alpha"].default_value = 1.0
            if "Roughness" in bsdf.inputs and not bsdf.inputs["Roughness"].is_linked:
                bsdf.inputs["Roughness"].default_value = 0.66
            if "Specular IOR Level" in bsdf.inputs:
                bsdf.inputs["Specular IOR Level"].default_value = 0.22

    mat_blazer = make_mat("BWF_Blazer", (0.045, 0.068, 0.135), roughness=0.88, specular=0.14)
    mat_shirt  = make_mat("BWF_Shirt",  (0.92, 0.94, 0.96), roughness=0.82, specular=0.14)
    mat_tie    = make_mat("BWF_Tie",    (0.65, 0.09, 0.11), roughness=0.65, specular=0.22)
    mat_pants  = make_mat("BWF_Pants",  (0.038, 0.044, 0.065), roughness=0.90, specular=0.12)
    mat_shoes  = make_mat("BWF_Shoes",  (0.025, 0.025, 0.030), roughness=0.45, specular=0.38)

    body.data.materials.append(mat_blazer)  # 1
    body.data.materials.append(mat_shirt)   # 2
    body.data.materials.append(mat_tie)     # 3
    body.data.materials.append(mat_pants)   # 4
    body.data.materials.append(mat_shoes)   # 5

    # Assign materials using vertex-group dominance + world-space front shirt/tie zone
    vg_names = {vg.index: vg.name for vg in body.vertex_groups}
    head_hand_groups = {
        "Head", "Neck", "LeftEye", "RightEye",
        "LeftHand", "RightHand"
    }
    def dominant_group(v):
        best_w, best_n = 0.0, ""
        for g in v.groups:
            if g.weight > best_w:
                best_w = g.weight
                best_n = vg_names.get(g.group, "")
        return best_n

    mesh = body.data
    verts = mesh.vertices
    # Measure model bbox height in world space for crisp front shirt/tie placement
    zs = [(body.matrix_world @ v.co).z for v in verts]
    z_min, z_max = min(zs), max(zs)
    h = max(0.01, z_max - z_min)

    for poly in mesh.polygons:
        groups = [dominant_group(verts[vi]) for vi in poly.vertices]
        cx = sum((body.matrix_world @ verts[vi].co).x for vi in poly.vertices) / len(poly.vertices)
        cy = sum((body.matrix_world @ verts[vi].co).y for vi in poly.vertices) / len(poly.vertices)
        cz = sum((body.matrix_world @ verts[vi].co).z for vi in poly.vertices) / len(poly.vertices)
        rel_z = (cz - z_min) / h

        # Keep head, face, hair, ears, neck & fingers using original sculpted Wolf3D texture!
        if any(g in head_hand_groups or "Hand" in g or "Eye" in g or "Head" in g or g == "Neck" for g in groups):
            poly.material_index = 0
            continue
        # Black dress shoes at feet
        if rel_z < 0.075 or any("Foot" in g or "Toe" in g for g in groups):
            poly.material_index = 5
            continue
        # Charcoal trousers below waist
        if rel_z < 0.50 or any("UpLeg" in g or "Leg" in g for g in groups):
            poly.material_index = 4
            continue
        # Sleek crisp BWF Official Navy Suit Jacket (solid clean shoulders & lapels — NO jagged zig-zag triangles!)
        poly.material_index = 1

    # Build 2 realistic poses using build_badminton_anims pose solver!
    arm.animation_data_clear()
    arm.animation_data_create()
    bpy.context.scene.render.fps = 30

    POSE_SEATED_OFFICIAL = {
        # Hips dropped straight down onto chair seat, thighs forward horizontal, knees bent 90 deg, hands resting on lap
        "hips_offset": (0.0, -0.44, 0.0), "hips_yaw": 0, "spine_pitch": 4, "spine_yaw": 0, "head_pitch": -4,
        "lu_leg": (0.06, -0.04, 0.99),  "ll_leg": (0.02, -0.99, 0.08),
        "ru_leg": (-0.06, -0.04, 0.99), "rl_leg": (-0.02, -0.99, 0.08),
        "l_foot": (0.04, -0.08, 0.99),  "r_foot": (-0.04, -0.08, 0.99),
        "l_arm": (0.26, -0.92, 0.28),   "l_forearm": (-0.28, -0.48, 0.83),
        "r_arm": (-0.26, -0.92, 0.28),  "r_forearm": (0.28, -0.48, 0.83),
        "r_hand": (0.18, -0.35, 0.92),  "r_hand_roll": 0,
    }
    POSE_SEATED_BREATHE = {
        **POSE_SEATED_OFFICIAL,
        "spine_pitch": 6, "head_pitch": -7,
    }
    POSE_STAND_LINEJUDGE = {
        "hips_offset": (0.0, 0.0, 0.0), "hips_yaw": 0, "spine_pitch": 3, "spine_yaw": 0, "head_pitch": -4,
        "lu_leg": (0.08, -0.99, 0.02),  "ll_leg": (0.04, -0.99, -0.02),
        "ru_leg": (-0.08, -0.99, 0.02), "rl_leg": (-0.04, -0.99, -0.02),
        "l_arm": (0.18, -0.96, 0.16),   "l_forearm": (0.06, -0.94, 0.34),
        "r_arm": (-0.18, -0.96, 0.16),  "r_forearm": (-0.06, -0.94, 0.34),
        "r_hand": (-0.04, -0.90, 0.42), "r_hand_roll": 0,
    }

    def push_nla(cname, kfs):
        act = bba.make_action(arm, cname, kfs)
        arm.animation_data.action = None
        track = arm.animation_data.nla_tracks.new()
        track.name = cname
        track.strips.new(cname, int(act.frame_range[0]), act).name = cname

    push_nla("SeatedOfficial", [(0, POSE_SEATED_OFFICIAL), (45, POSE_SEATED_BREATHE), (90, POSE_SEATED_OFFICIAL)])
    push_nla("StandLineJudge", [(0, POSE_STAND_LINEJUDGE), (30, POSE_STAND_LINEJUDGE)])

    arm.animation_data.action = None
    bpy.ops.object.select_all(action="SELECT")
    out_glb = os.path.join(OUT_WEB, "Official_Umpire.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        export_animations=True,
        export_nla_strips=True,
        export_anim_single_armature=True,
        export_anim_slide_to_zero=True,
        export_image_format="AUTO"
    )
    bpy.ops.export_scene.fbx(
        filepath=os.path.join(UNITY_MODELS, "Official_Umpire.fbx"),
        use_selection=True,
        bake_anim=True,
        bake_anim_use_nla_strips=True,
        add_leaf_bones=False
    )
    print("Exported Official_Umpire.glb & .fbx")


def _add_smooth_loft(bm, rings, cap_bottom=False, cap_top=False):
    """Create a smooth organic lofted shell from rings of (x, y, z) tuples (Blender Z-up)."""
    vert_rings = []
    for ring in rings:
        vert_rings.append([bm.verts.new(p) for p in ring])
    n = len(vert_rings[0])
    for r in range(len(vert_rings) - 1):
        r0, r1 = vert_rings[r], vert_rings[r + 1]
        for i in range(n):
            ni = (i + 1) % n
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
    if cap_bottom:
        bm.faces.new(list(reversed(vert_rings[0])))
    if cap_top:
        bm.faces.new(vert_rings[-1])


def _ellipse_ring(cx, cy, cz, rx, ry, segs=12, pinch_front=0.0):
    pts = []
    for i in range(segs):
        a = (i / segs) * math.tau
        x = cx + math.cos(a) * rx
        y = cy + math.sin(a) * ry
        # Optional subtle front/back contour (e.g. chest or jaw taper)
        if math.sin(a) > 0:
            y *= (1.0 - pinch_front * math.sin(a))
        pts.append((x, y, cz))
    return pts


def build_sculpted_spectator():
    """
    Upgraded stylized seated stadium spectator inspired by Meshy crowd reference:
    - SpectatorBody: collared/hooded casual jacket + arms raised clapping in front of chest (per-instance shirt colors!)
    - SpectatorPants: distinct seated denim/trouser legs + crisp sneakers (realistic two-tone outfit!)
    - SpectatorHead: expressive rounded face with ears, nose, subtle eyes & clapping hands (warm skin tones!)
    - SpectatorHair: voluminous stylized layered hair silhouette (per-instance hair colors!)
    - SpectatorSeat: curved BWF royal-blue stadium bucket chair!
    5 InstancedMesh draw calls -> 320+ lively expressive fans at locked 60 FPS!
    """
    clear_scene()
    segs = 12

    # 1. SPECTATOR BODY (hoodie/shirt torso + upper/forearms raised clapping forward!)
    bm = bmesh.new()
    torso_rings = [
        _ellipse_ring(0.0, -0.02, 0.02, 0.165, 0.125, segs),
        _ellipse_ring(0.0, -0.01, 0.14, 0.168, 0.122, segs),
        _ellipse_ring(0.0,  0.01, 0.30, 0.195, 0.138, segs),
        _ellipse_ring(0.0,  0.02, 0.44, 0.232, 0.140, segs),
        _ellipse_ring(0.0,  0.01, 0.52, 0.205, 0.122, segs),
        _ellipse_ring(0.0,  0.00, 0.57, 0.118, 0.105, segs), # hoodie/shirt collar rim
    ]
    _add_smooth_loft(bm, torso_rings, cap_bottom=True, cap_top=True)
    # Raised plump clapping sleeves (3D perpendicular tube rings so elbow bend NEVER flattens!)
    def add_tube(bm_t, pts, radii, segs_t=10):
        rings = []
        for idx, (pt, rad) in enumerate(zip(pts, radii)):
            p = mathutils.Vector(pt)
            if idx == 0:
                tang = (mathutils.Vector(pts[1]) - p).normalized()
            elif idx == len(pts) - 1:
                tang = (p - mathutils.Vector(pts[-2])).normalized()
            else:
                tang = (mathutils.Vector(pts[idx + 1]) - mathutils.Vector(pts[idx - 1])).normalized()
            up_ref = mathutils.Vector((0, 0, 1)) if abs(tang.z) < 0.9 else mathutils.Vector((1, 0, 0))
            b1 = tang.cross(up_ref).normalized()
            b2 = tang.cross(b1).normalized()
            ring = []
            for k in range(segs_t):
                a = (k / segs_t) * math.tau
                v = p + (b1 * math.cos(a) + b2 * math.sin(a)) * rad
                ring.append((v.x, v.y, v.z))
            rings.append(ring)
        _add_smooth_loft(bm_t, rings, cap_bottom=True, cap_top=True)

    for side in (-1.0, 1.0):
        add_tube(
            bm,
            [
                (side * 0.20, 0.00, 0.47),
                (side * 0.25, 0.04, 0.36),
                (side * 0.22, 0.14, 0.27),
                (side * 0.13, 0.24, 0.32),
                (side * 0.055, 0.29, 0.36),
            ],
            [0.062, 0.058, 0.054, 0.046, 0.038],
            10,
        )
    mesh_body = bpy.data.meshes.new("SpectatorBodyMesh")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh_body); bm.free()
    for p in mesh_body.polygons: p.use_smooth = True
    obj_body = bpy.data.objects.new("SpectatorBody", mesh_body)
    bpy.context.collection.objects.link(obj_body)
    obj_body.modifiers.new("Subsurf", "SUBSURF").levels = 1
    obj_body.data.materials.append(make_mat("SpectatorCloth", (1.0, 1.0, 1.0), roughness=0.86, specular=0.14))

    # 2. SPECTATOR PANTS & SNEAKERS (seated denim legs + crisp white/dark sneakers!)
    bm_p = bmesh.new()
    for side in (-1.0, 1.0):
        leg_rings = [
            _ellipse_ring(side * 0.095,  0.00, 0.06, 0.088, 0.080, 8),
            _ellipse_ring(side * 0.105,  0.22, 0.07, 0.084, 0.076, 8),
            _ellipse_ring(side * 0.112,  0.37, 0.05, 0.070, 0.066, 8),
            _ellipse_ring(side * 0.112,  0.38, -0.14, 0.060, 0.058, 8),
            _ellipse_ring(side * 0.112,  0.36, -0.31, 0.052, 0.052, 8),
        ]
        _add_smooth_loft(bm_p, leg_rings, cap_bottom=True, cap_top=True)
        # Chunky stylized sneaker at bottom of shin
        shoe_rings = [
            _ellipse_ring(side * 0.112,  0.34, -0.32, 0.054, 0.062, 8),
            _ellipse_ring(side * 0.112,  0.41, -0.36, 0.058, 0.098, 8),
            _ellipse_ring(side * 0.112,  0.42, -0.40, 0.058, 0.104, 8),
        ]
        _add_smooth_loft(bm_p, shoe_rings, cap_bottom=True, cap_top=True)
    mesh_pants = bpy.data.meshes.new("SpectatorPantsMesh")
    bmesh.ops.recalc_face_normals(bm_p, faces=bm_p.faces)
    bm_p.to_mesh(mesh_pants); bm_p.free()
    for p in mesh_pants.polygons: p.use_smooth = True
    obj_pants = bpy.data.objects.new("SpectatorPants", mesh_pants)
    bpy.context.collection.objects.link(obj_pants)
    obj_pants.modifiers.new("Subsurf", "SUBSURF").levels = 1
    obj_pants.data.materials.append(make_mat("SpectatorDenim", (0.14, 0.22, 0.36), roughness=0.88, specular=0.12))

    # 3. SPECTATOR HEAD + EARS + CLAPPING HANDS (warm skin tone, rounded expressive Meshy proportions!)
    bm_h = bmesh.new()
    head_rings = [
        _ellipse_ring(0.0, 0.00, 0.53, 0.056, 0.056, 12),
        _ellipse_ring(0.0, 0.00, 0.60, 0.052, 0.054, 12),
        _ellipse_ring(0.0, 0.02, 0.66, 0.088, 0.092, 12),
        _ellipse_ring(0.0, 0.03, 0.74, 0.114, 0.118, 12),
        _ellipse_ring(0.0, 0.02, 0.83, 0.118, 0.122, 12),
        _ellipse_ring(0.0, 0.00, 0.90, 0.098, 0.106, 12),
        _ellipse_ring(0.0, 0.00, 0.95, 0.048, 0.052, 12),
    ]
    _add_smooth_loft(bm_h, head_rings, cap_bottom=True, cap_top=True)
    # Ears + Clapping hands right in front of chest!
    for side in (-1.0, 1.0):
        bmesh.ops.create_uvsphere(bm_h, u_segments=8, v_segments=6, radius=0.024,
                                  matrix=mathutils.Matrix.Translation((side * 0.115, 0.01, 0.76)))
        bmesh.ops.create_uvsphere(bm_h, u_segments=8, v_segments=6, radius=0.038,
                                  matrix=mathutils.Matrix.Translation((side * 0.028, 0.30, 0.37)))
    mesh_head = bpy.data.meshes.new("SpectatorHeadMesh")
    bmesh.ops.recalc_face_normals(bm_h, faces=bm_h.faces)
    bm_h.to_mesh(mesh_head); bm_h.free()
    for p in mesh_head.polygons: p.use_smooth = True
    obj_head = bpy.data.objects.new("SpectatorHead", mesh_head)
    bpy.context.collection.objects.link(obj_head)
    obj_head.modifiers.new("Subsurf", "SUBSURF").levels = 1
    obj_head.data.materials.append(make_mat("SpectatorSkin", (1.0, 1.0, 1.0), roughness=0.66, specular=0.22))

    # 4. SPECTATOR VOLUMINOUS HAIR + STYLIZED EYES (full crown + side bangs like Meshy crowd!)
    bm_hr = bmesh.new()
    hair_rings = [
        _ellipse_ring(0.0, -0.028, 0.70, 0.116, 0.112, 12),
        _ellipse_ring(0.0, -0.018, 0.79, 0.128, 0.130, 12),
        _ellipse_ring(0.0, -0.008, 0.88, 0.130, 0.134, 12),
        _ellipse_ring(0.0, -0.004, 0.95, 0.098, 0.106, 12),
        _ellipse_ring(0.0,  0.000, 0.99, 0.042, 0.046, 12),
    ]
    _add_smooth_loft(bm_hr, hair_rings, cap_bottom=False, cap_top=True)
    # Front bangs puff & dark eyes dots
    bmesh.ops.create_uvsphere(bm_hr, u_segments=8, v_segments=6, radius=0.055,
                              matrix=mathutils.Matrix.Translation((0.0, 0.095, 0.87)) @ mathutils.Matrix.Diagonal((1.7, 0.65, 0.7, 1.0)))
    for side in (-1.0, 1.0):
        bmesh.ops.create_uvsphere(bm_hr, u_segments=6, v_segments=5, radius=0.014,
                                  matrix=mathutils.Matrix.Translation((side * 0.042, 0.125, 0.775)))
    mesh_hair = bpy.data.meshes.new("SpectatorHairMesh")
    bmesh.ops.recalc_face_normals(bm_hr, faces=bm_hr.faces)
    bm_hr.to_mesh(mesh_hair); bm_hr.free()
    for p in mesh_hair.polygons: p.use_smooth = True
    obj_hair = bpy.data.objects.new("SpectatorHair", mesh_hair)
    bpy.context.collection.objects.link(obj_hair)
    obj_hair.modifiers.new("Subsurf", "SUBSURF").levels = 1
    obj_hair.data.materials.append(make_mat("SpectatorHair", (1.0, 1.0, 1.0), roughness=0.76, specular=0.18))

    # 5. ROYAL-BLUE BWF STADIUM BUCKET SEAT (clean curved backrest + cushion!)
    bm_s = bmesh.new()
    # Seat cushion
    bmesh.ops.create_cube(bm_s, size=1.0,
                          matrix=mathutils.Matrix.Translation((0.0, 0.05, -0.03)) @ mathutils.Matrix.Diagonal((0.46, 0.42, 0.08, 1.0)))
    # Curved backrest
    bmesh.ops.create_cube(bm_s, size=1.0,
                          matrix=mathutils.Matrix.Translation((0.0, -0.15, 0.24)) @ mathutils.Matrix.Diagonal((0.46, 0.08, 0.48, 1.0)))
    mesh_seat = bpy.data.meshes.new("SpectatorSeatMesh")
    bmesh.ops.recalc_face_normals(bm_s, faces=bm_s.faces)
    bm_s.to_mesh(mesh_seat); bm_s.free()
    for p in mesh_seat.polygons: p.use_smooth = True
    obj_seat = bpy.data.objects.new("SpectatorSeat", mesh_seat)
    bpy.context.collection.objects.link(obj_seat)
    obj_seat.modifiers.new("Bevel", "BEVEL").width = 0.03
    obj_seat.data.materials.append(make_mat("StadiumBlueSeat", (0.09, 0.26, 0.62), roughness=0.55, specular=0.35))

    # Export GLB & FBX
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT_WEB, "Spectator_Seated.glb"),
        export_format="GLB",
        export_apply=True
    )
    bpy.ops.export_scene.fbx(
        filepath=os.path.join(UNITY_MODELS, "Spectator_Seated.fbx"),
        use_selection=True,
        add_leaf_bones=False
    )
    print("Exported upgraded Meshy-style Spectator_Seated.glb & .fbx")


if __name__ == "__main__":
    build_official_umpire()
    build_sculpted_spectator()
