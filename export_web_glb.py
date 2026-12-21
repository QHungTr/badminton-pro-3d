import json
import os
import sys
import bpy
from mathutils import Vector

ROOT = r"d:\Linh tinh\BadmintonPro3D"
sys.path.append(ROOT)
import build_badminton_anims as bba

UNITY_MODELS = os.path.join(ROOT, "UnityAssets", "Models")
UNITY_ANIMS = os.path.join(ROOT, "UnityAssets", "Animations")
MOCAP_DIR = os.path.join(ROOT, "mocap_data")
OUT_WEB = os.path.join(ROOT, "docs", "assets")
os.makedirs(OUT_WEB, exist_ok=True)


def make_mocap_action(arm, clip_name, json_path):
    """Retarget real YouTube MediaPipe 3D pose landmarks onto Wolf3D rig using zero-twist shortest-arc swings!"""
    with open(json_path, "r", encoding="utf-8") as fp:
        data = json.load(fp)
    frames = data.get("frames", [])
    if len(frames) < 8:
        return None
    act = bpy.data.actions.new(name=clip_name)
    arm.animation_data.action = act

    import math
    from mathutils import Matrix

    # Respect source coordinate space: GVHMR SMPL-X is already proper RH Y-up (det=+1)!
    # Legacy MediaPipe JSONs stored (-mp.x, -mp.y, -mp.z) (det=-1) so need X unmirror.
    is_smplx = (data.get("space") == "smplx_rh_yup")
    def unmirror(pt):
        return Vector(pt) if is_smplx else Vector((-pt[0], pt[1], pt[2]))

    # Align clip's average horizontal hip line (l_hip -> r_hip) onto rig's local -X axis
    # (rig has RightArm/RightUpLeg at -X, LeftArm/LeftUpLeg at +X, facing +Z toward net).
    avg_lr = Vector((0.0, 0.0, 0.0))
    for f in frames:
        avg_lr += (unmirror(f["r_hip"]) - unmirror(f["l_hip"]))
    avg_lr.y = 0.0
    if avg_lr.length > 1e-4:
        # Angle in XZ plane from avg_lr to (-1, 0, 0) around +Y
        # In Blender right-handed Y-up: rotating (x,0,z) by +theta around Y maps:
        #   x' = x cos(t) + z sin(t),  z' = -x sin(t) + z cos(t)
        yaw = math.atan2(avg_lr.z, avg_lr.x) - math.pi
        yaw = (yaw + math.pi) % (2.0 * math.pi) - math.pi
        yaw_mat = Matrix.Rotation(yaw, 3, 'Y')
    else:
        yaw = 0.0
        yaw_mat = Matrix.Identity(3)
    print(f"  [YawAlign] {clip_name}: avg_lr=({avg_lr.x/len(frames):+.3f},{avg_lr.z/len(frames):+.3f}) -> yaw={math.degrees(yaw):+.1f} deg")

    def rot_pt(pt):
        return yaw_mat @ unmirror(pt)

    def dir_vec(f, a, b):
        va = rot_pt(f[a])
        vb = rot_pt(f[b])
        d = vb - va
        return d.normalized() if d.length > 1e-4 else Vector((0, -1, 0))

    # Ground hip-height reference (keeps feet planted and allows authentic athletic dip/hop!)
    hip_heights = []
    for f in frames:
        hm = (rot_pt(f["l_hip"]) + rot_pt(f["r_hip"])) * 0.5
        am = (rot_pt(f["l_ankle"]) + rot_pt(f["r_ankle"])) * 0.5
        hip_heights.append(hm.y - am.y)
    ref_hip_h = max(0.3, sum(hip_heights) / len(hip_heights))

    for fi, f in enumerate(frames):
        frame_num = fi + 1
        bba.reset_pose(arm)
        hip_mid = (rot_pt(f["l_hip"]) + rot_pt(f["r_hip"])) * 0.5
        sh_mid = (rot_pt(f["l_shoulder"]) + rot_pt(f["r_shoulder"])) * 0.5
        torso_d = (sh_mid - hip_mid).normalized()
        # Subtle hip dip/hop mapped to rig cm (clamped so character never sinks/flies wildly)
        dh_cm = max(-14.0, min(14.0, (hip_heights[fi] - ref_hip_h) * 85.0))
        hips = arm.pose.bones["Hips"]
        hips.location = (0.0, -7.0 + dh_cm, 0.0)
        hips.keyframe_insert(data_path="location", frame=frame_num)

        # Gentle torso pitch/yaw lean from real player motion
        lean_x = max(-0.35, min(0.35, torso_d.z))
        lean_z = max(-0.30, min(0.30, -torso_d.x))
        for sname in ["Spine", "Spine1", "Spine2"]:
            sp = arm.pose.bones[sname]
            sp.rotation_mode = 'QUATERNION'
            sp.rotation_quaternion = Vector((0, 1, 0)).rotation_difference(Vector((lean_z * 0.35, 1.0, lean_x * 0.35)).normalized())
            sp.keyframe_insert(data_path="rotation_quaternion", frame=frame_num)
        bpy.context.view_layer.update()

        # Legs (real athlete footwork stance from MediaPipe!)
        bba.swing_bone_to_dir(arm, "LeftUpLeg",  dir_vec(f, "l_hip", "l_knee"))
        bba.swing_bone_to_dir(arm, "LeftLeg",    dir_vec(f, "l_knee", "l_ankle"))
        bba.swing_bone_to_dir(arm, "RightUpLeg", dir_vec(f, "r_hip", "r_knee"))
        bba.swing_bone_to_dir(arm, "RightLeg",   dir_vec(f, "r_knee", "r_ankle"))

        # Arms with ZERO shoulder candy-wrapper twist (shortest-arc swing from T-pose!)
        l_arm_d = dir_vec(f, "l_shoulder", "l_elbow")
        l_fa_d  = dir_vec(f, "l_elbow", "l_wrist")
        r_arm_d = dir_vec(f, "r_shoulder", "r_elbow")
        r_fa_d  = dir_vec(f, "r_elbow", "r_wrist")

        bba.swing_bone_to_dir(arm, "LeftArm",     l_arm_d)
        bba.swing_bone_to_dir(arm, "LeftForeArm", l_fa_d)
        bba.swing_bone_to_dir(arm, "RightArm",    r_arm_d)
        bba.swing_bone_to_dir(arm, "RightForeArm", r_fa_d)
        bba.swing_bone_to_dir(arm, "RightHand",   r_fa_d)
        bba.set_finger_grip(arm)

        # Key all posed bones
        for pb in arm.pose.bones:
            pb.keyframe_insert(data_path="rotation_quaternion", frame=frame_num)
    return act

def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def export_static_glb(fbx_name, glb_name):
    clear_scene()
    bpy.ops.import_scene.fbx(filepath=os.path.join(UNITY_MODELS, fbx_name))
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT_WEB, glb_name),
        export_format='GLB',
        export_apply=True
    )
    print("Exported", glb_name)

def push_nla(arm, clip_name, act):
    act.name = clip_name
    track = arm.animation_data.nla_tracks.new()
    track.name = clip_name
    strip = track.strips.new(clip_name, int(act.frame_range[0]), act)
    strip.name = clip_name

def export_animated_athlete(model_fbx, glb_name):
    clear_scene()
    bpy.ops.import_scene.fbx(filepath=os.path.join(UNITY_MODELS, model_fbx))
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)

    # Smooth-shade all athlete meshes + natural matte skin/fabric Principled BSDF (Roughness 0.68, Specular 0.25)
    for obj in bpy.data.objects:
        if obj.type == 'MESH' and obj.data:
            for poly in obj.data.polygons:
                poly.use_smooth = True
            for mat in obj.data.materials:
                if mat and mat.use_nodes:
                    for node in mat.node_tree.nodes:
                        if node.type == 'BSDF_PRINCIPLED':
                            if 'Alpha' in node.inputs:
                                for lnk in list(node.inputs['Alpha'].links):
                                    mat.node_tree.links.remove(lnk)
                                node.inputs['Alpha'].default_value = 1.0
                            if 'Roughness' in node.inputs and not node.inputs['Roughness'].is_linked:
                                node.inputs['Roughness'].default_value = 0.72
                            if 'Specular IOR Level' in node.inputs:
                                node.inputs['Specular IOR Level'].default_value = 0.25
                            elif 'Specular' in node.inputs:
                                node.inputs['Specular'].default_value = 0.25

    main_arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
    main_arm.animation_data_clear()
    main_arm.animation_data_create()
    bpy.context.scene.render.fps = bba.FPS

    biomech_clips = {
        "ReadyIdle":        [(0, bba.POSE_READY), (15, bba.POSE_READY_BOB), (30, bba.POSE_READY)],
        "SplitStep":        [(0, bba.POSE_READY), (5, bba.POSE_SPLIT_STEP), (13, bba.POSE_READY)],
        "ForehandOverhead": [(0, bba.POSE_READY), (7, bba.POSE_FH_PREP), (13, bba.POSE_FH_IMPACT), (20, bba.POSE_FH_FOLLOW), (29, bba.POSE_READY)],
        "JumpSmash":        [(0, bba.POSE_READY), (6, bba.POSE_JS_CROUCH), (13, bba.POSE_JS_APEX_PREP), (17, bba.POSE_JS_APEX_STRIKE), (24, bba.POSE_JS_LAND), (33, bba.POSE_READY)],
        "ForehandDrive":    [(0, bba.POSE_READY), (5, bba.POSE_FH_DRIVE_PREP), (10, bba.POSE_FH_DRIVE_HIT), (18, bba.POSE_READY)],
        "BackhandDrive":    [(0, bba.POSE_READY), (5, bba.POSE_BH_PREP), (10, bba.POSE_BH_HIT), (18, bba.POSE_READY)],
        "BackhandClear":    [(0, bba.POSE_READY), (7, bba.POSE_BH_CLEAR_PREP), (13, bba.POSE_BH_CLEAR_HIT), (24, bba.POSE_READY)],
        "DiveRescue":       [(0, bba.POSE_READY), (7, bba.POSE_DIVE_RESCUE), (15, bba.POSE_DIVE_RESCUE), (26, bba.POSE_READY)],
        "ForehandNetDrop":  [(0, bba.POSE_READY), (8, bba.POSE_NET_LUNGE_FH), (14, bba.POSE_NET_LUNGE_FH), (25, bba.POSE_READY)],
        "BackhandNetDrop":  [(0, bba.POSE_READY), (8, bba.POSE_NET_LUNGE_BH), (14, bba.POSE_NET_LUNGE_BH), (25, bba.POSE_READY)],
        "UnderhandLift":    [(0, bba.POSE_READY), (7, bba.POSE_LIFT_LOW), (12, bba.POSE_LIFT_HIGH), (22, bba.POSE_READY)],
        "ServeShort":       [(0, bba.POSE_SERVE_SHORT_PREP), (10, bba.POSE_SERVE_SHORT_PREP), (16, bba.POSE_SERVE_SHORT_PUSH), (26, bba.POSE_READY)],
        "ServeHigh":        [(0, bba.POSE_SERVE_HIGH_PREP), (9, bba.POSE_SERVE_HIGH_PREP), (16, bba.POSE_SERVE_HIGH_FOLLOW), (27, bba.POSE_READY)],
    }

    # Prefer world-grounded GVHMR SMPL-X 3D mocap JSONs (gravity-aligned, zero sliding)!
    VERIFIED_GVHMR_CLIPS = {"SplitStep", "BackhandClear", "DiveRescue", "ForehandOverhead", "ForehandNetDrop"}
    VERIFIED_MOCAP_CLIPS = {"SplitStep", "BackhandClear", "DiveRescue", "ForehandNetDrop"}
    for cname, kfs in biomech_clips.items():
        gvhmr_json = os.path.join(MOCAP_DIR, f"gvhmr_{cname}.json")
        mocap_json = os.path.join(MOCAP_DIR, f"{cname}.json")
        act = None
        if cname in VERIFIED_GVHMR_CLIPS and os.path.exists(gvhmr_json):
            print(f"Using GVHMR SMPL-X 3D mocap for {cname}: {gvhmr_json}")
            act = make_mocap_action(main_arm, cname, gvhmr_json)
        elif cname in VERIFIED_MOCAP_CLIPS and os.path.exists(mocap_json):
            print(f"Using REAL YouTube MediaPipe mocap for {cname}: {mocap_json}")
            act = make_mocap_action(main_arm, cname, mocap_json)
        if act is None:
            act = bba.make_action(main_arm, cname, kfs)
        main_arm.animation_data.action = None
        push_nla(main_arm, cname, act)

    mocap_files = [
        ("RunForward", "M_Run_001.fbx"),
        ("RunBackward", "M_Run_Backwards_002.fbx"),
        ("StrafeLeft", "M_Run_Strafe_Left_002.fbx"),
        ("StrafeRight", "M_Run_Strafe_Right_002.fbx"),
        ("Celebrate", "M_Standing_Expressions_001.fbx"),
    ]
    for clip_name, afbx in mocap_files:
        fpath = os.path.join(UNITY_ANIMS, afbx)
        if not os.path.exists(fpath):
            continue
        before_objs = set(bpy.data.objects)
        before_acts = set(bpy.data.actions)
        bpy.ops.import_scene.fbx(filepath=fpath)
        new_objs = [o for o in bpy.data.objects if o not in before_objs]
        new_acts = [a for a in bpy.data.actions if a not in before_acts]
        if new_acts:
            push_nla(main_arm, clip_name, new_acts[0])
        for o in new_objs:
            bpy.data.objects.remove(o, do_unlink=True)

    main_arm.animation_data.action = None
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(
        filepath=os.path.join(OUT_WEB, glb_name),
        export_format='GLB',
        export_animations=True,
        export_nla_strips=True,
        export_nla_strips_merged_animation_name="Unused",
        export_anim_single_armature=True,
        export_optimize_animation_size=False,
        export_anim_slide_to_zero=True,
        export_image_format='AUTO'
    )
    print("Exported animated", glb_name)

if __name__ == "__main__":
    export_static_glb("ProRacket.fbx", "ProRacket.glb")
    export_static_glb("ProShuttlecock.fbx", "ProShuttlecock.glb")
    export_static_glb("BadmintonArena.fbx", "BadmintonArena.glb")
    export_animated_athlete("Athlete_Male_Red.fbx", "Athlete_Male_Red.glb")
    export_animated_athlete("Athlete_Male_Blue.fbx", "Athlete_Male_Blue.glb")
    export_animated_athlete("Athlete_Female_Gold.fbx", "Athlete_Female_Gold.glb")
    export_animated_athlete("Athlete_Female_Teal.fbx", "Athlete_Female_Teal.glb")
