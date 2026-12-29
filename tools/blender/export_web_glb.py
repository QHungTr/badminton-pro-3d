import json
import os
from pathlib import Path
import sys
import bpy
from mathutils import Vector

SCRIPT_DIR = Path(__file__).resolve().parent
ROOT = SCRIPT_DIR.parents[1]
if str(SCRIPT_DIR) not in sys.path:
    sys.path.append(str(SCRIPT_DIR))
import build_badminton_anims as bba

UNITY_ASSETS = ROOT / "BadmintonPro3D_Unity" / "Assets"
UNITY_MODELS = str(UNITY_ASSETS / "Models")
UNITY_ANIMS = str(UNITY_ASSETS / "Animations")
MOCAP_DIR = str(ROOT / "data" / "mocap")
OUT_WEB = str(ROOT / "docs" / "assets")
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

    # 3-tap temporal Gaussian smooth [0.22, 0.56, 0.22] on joint positions to remove micro-jitter
    raw_pts = [{k: rot_pt(v) for k, v in f.items()} for f in frames]
    smooth_pts = []
    n_fr = len(raw_pts)
    for fi in range(n_fr):
        p0 = raw_pts[max(0, fi - 1)]
        p1 = raw_pts[fi]
        p2 = raw_pts[min(n_fr - 1, fi + 1)]
        smooth_pts.append({k: p0[k] * 0.22 + p1[k] * 0.56 + p2[k] * 0.22 for k in p1})

    def dir_vec(f, a, b):
        d = f[b] - f[a]
        return d.normalized() if d.length > 1e-4 else Vector((0, -1, 0))

    # Ground & hip-height reference: captures BOTH knee-dip AND true vertical jump airtime (SMPL-X)!
    hip_heights = []
    ankle_mins = []
    for f in smooth_pts:
        hm = (f["l_hip"] + f["r_hip"]) * 0.5
        am = (f["l_ankle"] + f["r_ankle"]) * 0.5
        hip_heights.append(hm.y - am.y)
        ankle_mins.append(min(f["l_ankle"].y, f["r_ankle"].y))
    ref_hip_h = max(0.3, sum(hip_heights) / len(hip_heights))
    ground_y = min(ankle_mins) if ankle_mins else 0.0

    from mathutils import Quaternion

    for fi, f in enumerate(smooth_pts):
        frame_num = fi + 1
        bba.reset_pose(arm)
        hip_mid = (f["l_hip"] + f["r_hip"]) * 0.5
        sh_mid = (f["l_shoulder"] + f["r_shoulder"]) * 0.5
        torso_d = (sh_mid - hip_mid).normalized()

        # Real knee-dip + true SMPL-X vertical jump clearance above court floor!
        dh_cm = max(-14.0, min(14.0, (hip_heights[fi] - ref_hip_h) * 85.0))
        jump_cm = 0.0
        if is_smplx:
            raw_jump = (ankle_mins[fi] - ground_y) * 95.0
            max_j = 48.0 if clip_name == "JumpSmash" else 18.0
            jump_cm = max(0.0, min(max_j, raw_jump))
        hips = arm.pose.bones["Hips"]
        hips.location = (0.0, -7.0 + dh_cm + jump_cm, 0.0)
        hips.keyframe_insert(data_path="location", frame=frame_num)

        # Real per-frame hip yaw & shoulder-vs-hip coil/uncoil twist!
        hip_lr = f["r_hip"] - f["l_hip"]
        hip_yaw = math.atan2(hip_lr.z, hip_lr.x) - math.pi
        hip_yaw = (hip_yaw + math.pi) % (2.0 * math.pi) - math.pi
        hip_yaw_clamped = max(-0.72, min(0.72, -hip_yaw * 0.65))
        hips.rotation_mode = 'QUATERNION'
        hips.rotation_quaternion = Quaternion((0, 1, 0), hip_yaw_clamped)

        sh_lr = f["r_shoulder"] - f["l_shoulder"]
        sh_yaw = math.atan2(sh_lr.z, sh_lr.x) - math.pi
        sh_yaw = (sh_yaw + math.pi) % (2.0 * math.pi) - math.pi
        rel_twist = (sh_yaw - hip_yaw + math.pi) % (2.0 * math.pi) - math.pi
        rel_twist = max(-0.62, min(0.62, -rel_twist * 0.72))

        # Torso lean + athletic shoulder coil distributed smoothly across Spine -> Spine1 -> Spine2
        lean_x = max(-0.36, min(0.36, torso_d.z))
        lean_z = max(-0.30, min(0.30, -torso_d.x))
        for sname, tw_w in [("Spine", 0.30), ("Spine1", 0.35), ("Spine2", 0.35)]:
            sp = arm.pose.bones[sname]
            sp.rotation_mode = 'QUATERNION'
            q_lean = Vector((0, 1, 0)).rotation_difference(Vector((lean_z * 0.35, 1.0, lean_x * 0.35)).normalized())
            q_twist = Quaternion((0, 1, 0), rel_twist * tw_w)
            sp.rotation_quaternion = q_twist @ q_lean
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


def make_wrapped_bh_mocap_action(arm, clip_name, json_path, total_frames=32, f_start=0, f_end=None,
                                 blend_in=5, blend_out=7, yaw_bias_deg=0.0, max_jump_cm=0.0,
                                 force_straight_legs=False, hand_roll_deg=55.0, head_look_deg=0.0,
                                 smooth_passes=2, stance_dip_scale=1.0, hip_yaw_scale=0.85,
                                 extra_body_yaw_curve=None):
    """
    Build a silky-smooth, game-ready Backhand action from RTX 5070 GVHMR SMPL-X 3D mocap JSON!
    - Wraps tracked 3D motion seamlessly inside POSE_READY at frame 0 and final frame (zero pop!)
    - Applies multi-pass [0.2, 0.6, 0.2] temporal smoothing (eliminates micro-jitter!)
    - Adds optional Taufik Hidayat back-to-net pivot yaw bias curve + supination wrist roll
    - Respects JumpBackhand straight/relaxed airborne leg rule (no knee tuck — only JumpSmash tucks!)
    """
    import math
    from mathutils import Matrix, Quaternion

    if not os.path.exists(json_path):
        print(f"  [BH MOCAP MISS] {json_path}")
        return None
    with open(json_path, "r", encoding="utf-8") as fp:
        data = json.load(fp)
    raw_frames = data.get("frames", [])
    if f_end is None:
        f_end = len(raw_frames)
    src_frames = raw_frames[max(0, f_start):min(len(raw_frames), f_end)]
    if len(src_frames) < 6:
        return None

    is_smplx = (data.get("space") == "smplx_rh_yup")
    def unmirror(pt):
        return Vector(pt) if is_smplx else Vector((-pt[0], pt[1], pt[2]))

    # Align clip's average horizontal hip line onto rig's local -X axis (facing +Z toward net)
    avg_lr = Vector((0.0, 0.0, 0.0))
    for f in src_frames:
        avg_lr += (unmirror(f["r_hip"]) - unmirror(f["l_hip"]))
    avg_lr.y = 0.0
    if avg_lr.length > 1e-4:
        yaw = math.atan2(avg_lr.z, avg_lr.x) - math.pi
        yaw = (yaw + math.pi) % (2.0 * math.pi) - math.pi
        yaw_mat = Matrix.Rotation(yaw, 3, 'Y')
    else:
        yaw_mat = Matrix.Identity(3)

    pts_seq = [{k: yaw_mat @ unmirror(v) for k, v in f.items()} for f in src_frames]
    for _ in range(smooth_passes):
        nxt = []
        n = len(pts_seq)
        for i in range(n):
            p0 = pts_seq[max(0, i - 1)]
            p1 = pts_seq[i]
            p2 = pts_seq[min(n - 1, i + 1)]
            nxt.append({k: p0[k] * 0.22 + p1[k] * 0.56 + p2[k] * 0.22 for k in p1})
        pts_seq = nxt

    def resample(u):
        idx_f = max(0.0, min(len(pts_seq) - 1.0, u * (len(pts_seq) - 1)))
        i0 = int(math.floor(idx_f))
        i1 = min(len(pts_seq) - 1, i0 + 1)
        a = idx_f - i0
        return {k: pts_seq[i0][k].lerp(pts_seq[i1][k], a) for k in pts_seq[i0]}

    def dir_vec(f, a, b):
        d = f[b] - f[a]
        return d.normalized() if d.length > 1e-4 else Vector((0, -1, 0))

    # Capture POSE_READY reference bone transforms for seamless entry/exit slerp!
    bba.reset_pose(arm)
    bba.apply_pose(arm, bba.POSE_READY)
    bpy.context.view_layer.update()
    ready_q = {pb.name: pb.rotation_quaternion.copy() for pb in arm.pose.bones}
    ready_hips_loc = arm.pose.bones["Hips"].location.copy()

    # Ground/hip height reference from tracked clip
    hip_heights = [((f["l_hip"] + f["r_hip"]) * 0.5).y - ((f["l_ankle"] + f["r_ankle"]) * 0.5).y for f in pts_seq]
    ankle_mins = [min(f["l_ankle"].y, f["r_ankle"].y) for f in pts_seq]
    ref_hip_h = max(0.3, sum(hip_heights) / len(hip_heights))
    ground_y = min(ankle_mins)

    act = bpy.data.actions.new(name=clip_name)
    arm.animation_data.action = act

    def smoothstep(t):
        t = max(0.0, min(1.0, t))
        return t * t * (3.0 - 2.0 * t)

    active_span = max(1, total_frames - blend_in - blend_out)
    for fi in range(total_frames + 1):
        # Blend weight w=0 at ReadyIdle ends, w=1 across core GVHMR stroke!
        if fi <= blend_in:
            w = smoothstep(fi / max(1, blend_in))
            u = 0.0
        elif fi >= total_frames - blend_out:
            w = smoothstep((total_frames - fi) / max(1, blend_out))
            u = 1.0
        else:
            w = 1.0
            u = (fi - blend_in) / active_span

        f = resample(u)
        bba.reset_pose(arm)
        hip_mid = (f["l_hip"] + f["r_hip"]) * 0.5
        sh_mid = (f["l_shoulder"] + f["r_shoulder"]) * 0.5
        torso_d = (sh_mid - hip_mid).normalized()

        # Dynamic hip drop/rise + smooth optional airborne arc (JumpBackhand)
        hm_y = hip_mid.y - ((f["l_ankle"] + f["r_ankle"]) * 0.5).y
        dh_cm = max(-14.0, min(10.0, (hm_y - ref_hip_h) * 80.0 * stance_dip_scale))
        air_arc = math.sin(max(0.0, min(1.0, fi / max(1, total_frames))) * math.pi)
        jump_cm = max_jump_cm * (air_arc ** 0.85) if max_jump_cm > 0 else 0.0

        hips = arm.pose.bones["Hips"]
        hips.location = Vector((0.0, -7.0 + dh_cm + jump_cm, 0.0))

        # Real tracked hip yaw + optional Taufik back-to-net pivot bias!
        hip_lr = f["r_hip"] - f["l_hip"]
        hip_yaw = math.atan2(hip_lr.z, hip_lr.x) - math.pi
        hip_yaw = (hip_yaw + math.pi) % (2.0 * math.pi) - math.pi
        bias_rad = math.radians(yaw_bias_deg)
        if extra_body_yaw_curve:
            # smooth bell/coil bias over u in [0..1]
            bias_rad = math.radians(extra_body_yaw_curve(u))
        raw_hy = max(-1.15, min(1.15, -hip_yaw * hip_yaw_scale))
        hips.rotation_mode = 'QUATERNION'
        hips.rotation_quaternion = Quaternion((0, 1, 0), raw_hy + bias_rad)

        sh_lr = f["r_shoulder"] - f["l_shoulder"]
        sh_yaw = math.atan2(sh_lr.z, sh_lr.x) - math.pi
        sh_yaw = (sh_yaw + math.pi) % (2.0 * math.pi) - math.pi
        rel_twist = (sh_yaw - hip_yaw + math.pi) % (2.0 * math.pi) - math.pi
        rel_twist = max(-0.68, min(0.68, -rel_twist * 0.72))

        lean_x = max(-0.34, min(0.34, torso_d.z))
        lean_z = max(-0.28, min(0.28, -torso_d.x))
        for sname, tw_w in [("Spine", 0.30), ("Spine1", 0.35), ("Spine2", 0.35)]:
            sp = arm.pose.bones[sname]
            sp.rotation_mode = 'QUATERNION'
            q_lean = Vector((0, 1, 0)).rotation_difference(Vector((lean_z * 0.35, 1.0, lean_x * 0.35)).normalized())
            q_twist = Quaternion((0, 1, 0), rel_twist * tw_w)
            sp.rotation_quaternion = q_twist @ q_lean

        # Counter-rotate head toward net/shuttle when body turns back-to-net!
        if "Head" in arm.pose.bones:
            hd = arm.pose.bones["Head"]
            hd.rotation_mode = 'QUATERNION'
            look_r = math.radians(head_look_deg) - (bias_rad * 0.68)
            look_r = max(-1.35, min(1.35, look_r))
            hd.rotation_quaternion = Quaternion((0, 1, 0), look_r)

        bpy.context.view_layer.update()

        if force_straight_legs:
            # Relaxed natural athletic airborne split stance (NO knee tuck — ONLY JumpSmash tucks knees!)
            bba.swing_bone_to_dir(arm, "LeftUpLeg",  Vector((0.18, -0.92, 0.34)).normalized())
            bba.swing_bone_to_dir(arm, "LeftLeg",    Vector((0.12, -0.97, 0.18)).normalized())
            bba.swing_bone_to_dir(arm, "RightUpLeg", Vector((-0.20, -0.91, -0.34)).normalized())
            bba.swing_bone_to_dir(arm, "RightLeg",   Vector((-0.14, -0.96, -0.22)).normalized())
        else:
            bba.swing_bone_to_dir(arm, "LeftUpLeg",  dir_vec(f, "l_hip", "l_knee"))
            bba.swing_bone_to_dir(arm, "LeftLeg",    dir_vec(f, "l_knee", "l_ankle"))
            bba.swing_bone_to_dir(arm, "RightUpLeg", dir_vec(f, "r_hip", "r_knee"))
            bba.swing_bone_to_dir(arm, "RightLeg",   dir_vec(f, "r_knee", "r_ankle"))

        l_arm_d = dir_vec(f, "l_shoulder", "l_elbow")
        l_fa_d  = dir_vec(f, "l_elbow", "l_wrist")
        r_arm_d = dir_vec(f, "r_shoulder", "r_elbow")
        r_fa_d  = dir_vec(f, "r_elbow", "r_wrist")

        bba.swing_bone_to_dir(arm, "LeftArm",      l_arm_d)
        bba.swing_bone_to_dir(arm, "LeftForeArm",  l_fa_d)
        bba.swing_bone_to_dir(arm, "RightArm",     r_arm_d)
        bba.swing_bone_to_dir(arm, "RightForeArm", r_fa_d)
        # Authentic forearm supination roll for crisp backhand whip!
        r_fa = arm.pose.bones["RightForeArm"]
        r_fa.rotation_quaternion = r_fa.rotation_quaternion @ Quaternion((0, 1, 0), math.radians(hand_roll_deg * (0.2 + 0.8 * math.sin(u * math.pi))))
        bba.swing_bone_to_dir(arm, "RightHand",    r_fa_d)
        bba.set_finger_grip(arm)

        # Seamless quaternion slerp blend with POSE_READY at entry/exit!
        hips.location = ready_hips_loc.lerp(hips.location, w)
        hips.keyframe_insert(data_path="location", frame=fi)
        for pb in arm.pose.bones:
            pb.rotation_mode = 'QUATERNION'
            rq = ready_q.get(pb.name)
            if rq is not None and w < 0.999:
                pb.rotation_quaternion = rq.slerp(pb.rotation_quaternion, w)
            pb.keyframe_insert(data_path="rotation_quaternion", frame=fi)

    print(f"  [BH MOCAP BAKED] {clip_name:16s} <- {os.path.basename(json_path)} (f={f_start}..{f_end}, {total_frames+1}fr)")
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

    # Clean, overshoot-free multi-stage biomechanical badminton clips (exact wrist pronation/supination,
    # seamless ReadyIdle entry/exit, zero YouTube-angle shoulder distortion, exact racket-face orientation!)
    biomech_clips = {
        "ReadyIdle":        [(0, bba.POSE_READY), (20, bba.POSE_READY_BOB), (40, bba.POSE_READY)],
        "RunForward":       [(0, bba.POSE_RUN_FWD_0), (6, bba.POSE_RUN_FWD_6), (12, bba.POSE_RUN_FWD_12), (18, bba.POSE_RUN_FWD_18), (24, bba.POSE_RUN_FWD_0)],
        "RunBackward":      [(0, bba.POSE_RUN_BWD_0), (6, bba.POSE_RUN_BWD_6), (12, bba.POSE_RUN_BWD_12), (18, bba.POSE_RUN_BWD_18), (24, bba.POSE_RUN_BWD_0)],
        "StrafeLeft":       [(0, bba.POSE_STRAFE_L_0), (6, bba.POSE_STRAFE_L_6), (12, bba.POSE_STRAFE_L_12), (18, bba.POSE_STRAFE_L_18), (24, bba.POSE_STRAFE_L_0)],
        "StrafeRight":      [(0, bba.POSE_STRAFE_R_0), (6, bba.POSE_STRAFE_R_6), (12, bba.POSE_STRAFE_R_12), (18, bba.POSE_STRAFE_R_18), (24, bba.POSE_STRAFE_R_0)],
        "SplitStep":        [(0, bba.POSE_READY), (5, bba.POSE_SPLIT_STEP), (13, bba.POSE_READY)],
        "ForehandOverhead": [(0, bba.POSE_READY), (6, bba.POSE_FH_PREP), (10, bba.POSE_FH_ELBOW_LEAD), (13, bba.POSE_FH_IMPACT), (21, bba.POSE_FH_FOLLOW), (30, bba.POSE_READY)],
        "JumpPrepCoil":     [(0, bba.POSE_JS_CROUCH), (6, bba.POSE_JS_APEX_PREP), (18, bba.POSE_JS_APEX_PREP)],
        "JumpSmash":        [(0, bba.POSE_READY), (5, bba.POSE_JS_CROUCH), (11, bba.POSE_JS_APEX_PREP), (15, bba.POSE_JS_APEX_STRIKE), (24, bba.POSE_JS_LAND), (33, bba.POSE_READY)],
        "JumpDrop":         [(0, bba.POSE_READY), (5, bba.POSE_JS_CROUCH), (11, bba.POSE_JS_APEX_PREP), (16, bba.POSE_JDROP_STRIKE), (24, bba.POSE_JS_LAND), (32, bba.POSE_READY)],
        "JumpClear":        [(0, bba.POSE_READY), (5, bba.POSE_JS_CROUCH), (11, bba.POSE_JS_APEX_PREP), (15, bba.POSE_JCLEAR_STRIKE), (24, bba.POSE_JS_LAND), (32, bba.POSE_READY)],
        "JumpDrive":        [(0, bba.POSE_READY), (4, bba.POSE_JS_CROUCH), (9, bba.POSE_JS_APEX_PREP), (14, bba.POSE_JDRIVE_STRIKE), (22, bba.POSE_JS_LAND), (30, bba.POSE_READY)],
        "JumpBackhand":     [(0, bba.POSE_READY), (5, bba.POSE_BH_CLEAR_PREP), (11, bba.POSE_JBH_APEX_PREP), (16, bba.POSE_JBH_APEX_HIT), (24, bba.POSE_BH_HIT), (32, bba.POSE_READY)],
        "ForehandDrive":    [(0, bba.POSE_READY), (5, bba.POSE_FH_DRIVE_PREP), (10, bba.POSE_FH_DRIVE_HIT), (18, bba.POSE_READY)],
        "BackhandDrive":    [(0, bba.POSE_READY), (5, bba.POSE_BH_PREP), (10, bba.POSE_BH_HIT), (18, bba.POSE_READY)],
        "BackhandClear":    [(0, bba.POSE_READY), (6, bba.POSE_BH_CLEAR_PREP), (10, bba.POSE_BH_CLEAR_ELBOW), (13, bba.POSE_BH_CLEAR_HIT), (20, bba.POSE_BH_HIT), (29, bba.POSE_READY)],
        "DiveRescue":       [(0, bba.POSE_READY), (6, bba.POSE_DIVE_RESCUE), (15, bba.POSE_DIVE_RESCUE), (26, bba.POSE_READY)],
        "ForehandNetDrop":  [(0, bba.POSE_READY), (7, bba.POSE_NET_LUNGE_FH), (14, bba.POSE_NET_LUNGE_FH), (25, bba.POSE_READY)],
        "BackhandNetDrop":  [(0, bba.POSE_READY), (7, bba.POSE_NET_LUNGE_BH), (14, bba.POSE_NET_LUNGE_BH), (25, bba.POSE_READY)],
        "UnderhandLift":    [(0, bba.POSE_READY), (6, bba.POSE_LIFT_LOW), (12, bba.POSE_LIFT_HIGH), (22, bba.POSE_READY)],
        "ServeShort":       [(0, bba.POSE_SERVE_SHORT_PREP), (10, bba.POSE_SERVE_SHORT_PREP), (16, bba.POSE_SERVE_SHORT_PUSH), (26, bba.POSE_READY)],
        "ServeHigh":        [(0, bba.POSE_SERVE_HIGH_PREP), (9, bba.POSE_SERVE_HIGH_PREP), (16, bba.POSE_SERVE_HIGH_FOLLOW), (27, bba.POSE_READY)],
    }

    for cname, kfs in biomech_clips.items():
        if cname in ("BackhandClear", "BackhandDrive", "BackhandNetDrop", "JumpBackhand"):
            continue  # Replaced below by RTX 5070 GVHMR SMPL-X real tracked backhand mocap!
        act = bba.make_action(main_arm, cname, kfs)
        main_arm.animation_data.action = None
        push_nla(main_arm, cname, act)

    # Upgrade ALL 4 Backhand animations using verified RTX 5070 GVHMR SMPL-X tracked clips!
    bh_dir = str(ROOT / "mocap_data" / "bh_tracked")
    bh_specs = [
        # 1. BackhandClear: backhand_alt ALREADY contains real 121° back-to-net coil + 1.01m lunge!
        #    Add only gentle +32° bias (NOT +128° double-rotation!) & natural grounded hip motion.
        ("BackhandClear", os.path.join(bh_dir, "backhand_alt.json"), dict(
            total_frames=32, f_start=0, f_end=26, blend_in=5, blend_out=6,
            extra_body_yaw_curve=lambda u: 32.0 * (1.0 - 0.5 * u),
            hand_roll_deg=58.0, head_look_deg=-12.0, smooth_passes=2, stance_dip_scale=0.65,
            hip_yaw_scale=0.80,
        )),
        # 2. JumpBackhand: Overhead reach (rw_h=+1.04m) + athletic back-to-net leap (open straight legs, zero pencil-pose!)
        ("JumpBackhand", os.path.join(bh_dir, "bh_BackhandClear_3_3FeqQ2LDvJk.json"), dict(
            total_frames=32, f_start=0, f_end=28, blend_in=6, blend_out=6,
            extra_body_yaw_curve=lambda u: 68.0 * (1.0 - 0.35 * u),
            max_jump_cm=14.0, force_straight_legs=True,
            hand_roll_deg=62.0, head_look_deg=-16.0, smooth_passes=2, stance_dip_scale=0.20,
            hip_yaw_scale=0.80,
        )),
        # 3. BackhandDrive: Side-court clean whip (excludes end kick frame — frames 0..19 only!)
        ("BackhandDrive", os.path.join(bh_dir, "bh_BackhandClear_4_DuF7-KdW2j8.json"), dict(
            total_frames=20, f_start=0, f_end=19, blend_in=3, blend_out=4,
            extra_body_yaw_curve=lambda u: 36.0 * (1.0 - 0.45 * u),
            hand_roll_deg=48.0, head_look_deg=-8.0, smooth_passes=2, stance_dip_scale=0.60,
        )),
        # 4. BackhandNetDrop: REAL Taufik Hidayat deep lunge (0.95m signature extension & delicate touch!)
        ("BackhandNetDrop", os.path.join(bh_dir, "bh_BackhandClear_2_UNhM3NvLmr0.json"), dict(
            total_frames=26, f_start=0, f_end=28, blend_in=7, blend_out=8,
            extra_body_yaw_curve=lambda u: 28.0 + 10.0 * (1.0 - u),
            hand_roll_deg=40.0, head_look_deg=0.0, smooth_passes=2, stance_dip_scale=1.0,
        )),
    ]
    for cname, jpath, kw in bh_specs:
        act = make_wrapped_bh_mocap_action(main_arm, cname, jpath, **kw)
        if act is None:
            act = bba.make_action(main_arm, cname, biomech_clips[cname])
        main_arm.animation_data.action = None
        push_nla(main_arm, cname, act)

    mocap_files = [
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
    athletes_only = ("--athletes-only" in sys.argv)
    if not athletes_only:
        export_static_glb("ProRacket.fbx", "ProRacket.glb")
        export_static_glb("ProShuttlecock.fbx", "ProShuttlecock.glb")
        export_static_glb("BadmintonArena.fbx", "BadmintonArena.glb")
    export_animated_athlete("Athlete_Male_Red.fbx", "Athlete_Male_Red.glb")
    export_animated_athlete("Athlete_Male_Blue.fbx", "Athlete_Male_Blue.glb")
    export_animated_athlete("Athlete_Female_Gold.fbx", "Athlete_Female_Gold.glb")
    export_animated_athlete("Athlete_Female_Teal.fbx", "Athlete_Female_Teal.glb")
