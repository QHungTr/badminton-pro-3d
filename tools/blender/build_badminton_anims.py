import math
import os
from pathlib import Path
import bpy
from mathutils import Vector, Matrix, Quaternion

ROOT = Path(__file__).resolve().parents[2]
UNITY_ASSETS = ROOT / "BadmintonPro3D_Unity" / "Assets"
EXT_DIR = str(ROOT / "ExternalAssets")
MODELS_DIR = str(UNITY_ASSETS / "Models")
OUT_ANIMS = str(UNITY_ASSETS / "Animations")
os.makedirs(OUT_ANIMS, exist_ok=True)

FPS = 30

def basis_from_y_and_hint(y_dir, hint_dir, hint_axis='Z'):
    """Build right-handed 3x3 rotation matrix whose col[1] = normalized y_dir."""
    y = Vector(y_dir).normalized()
    h = Vector(hint_dir).normalized()
    if abs(y.dot(h)) > 0.98:
        h = Vector((1, 0, 0)) if abs(y.x) < 0.9 else Vector((0, 0, 1))
    if hint_axis == 'Z':
        x = y.cross(h).normalized()
        z = x.cross(y).normalized()
    else:  # hint_axis == 'X'
        z = h.cross(y).normalized()
        x = y.cross(z).normalized()
    return Matrix((x, y, z)).transposed()

def swing_bone_to_dir(arm, bone_name, target_dir, twist_deg=0.0):
    """
    Zero-candy-wrapper shortest-arc swing quaternion!
    Rotates bone's natural local +Y direction smoothly onto target_dir in Armature space
    WITHOUT forcing arbitrary hint_dir roll that twists/collapses shoulders & sleeves!
    """
    pb = arm.pose.bones[bone_name]
    tgt = Vector(target_dir).normalized()
    rest_rot = pb.bone.matrix_local.to_3x3()
    if pb.parent:
        parent_pose_rot = pb.parent.matrix.to_3x3()
        parent_rest_rot = pb.parent.bone.matrix_local.to_3x3()
        base_rot = parent_pose_rot @ (parent_rest_rot.inverted() @ rest_rot)
    else:
        base_rot = rest_rot
    cur_y = base_rot.col[1].normalized()
    # Shortest-arc swing preserves natural anatomical roll of T-pose deltoid/elbow/knee!
    swing_q = cur_y.rotation_difference(tgt)
    desired = swing_q.to_matrix() @ base_rot
    if abs(twist_deg) > 1e-4:
        desired = Matrix.Rotation(math.radians(twist_deg), 3, tgt) @ desired
    pb.rotation_mode = 'QUATERNION'
    pb.rotation_quaternion = (base_rot.inverted() @ desired).to_quaternion()
    bpy.context.view_layer.update()


def set_bone_world(arm, bone_name, y_dir, hint_dir=None, hint_axis='Z', roll_deg=0.0):
    """Shortest-arc swing preserving shoulder anatomy while enabling real badminton forearm pronation/supination!"""
    if bone_name in ("RightForeArm", "RightHand", "LeftForeArm", "LeftHand"):
        # Forearm pronation/supination & wrist whip are essential to authentic badminton strokes!
        safe_twist = max(-65.0, min(65.0, roll_deg * 0.72))
    else:
        # Keep upper arm / deltoid twist gentle so shoulders never candy-wrapper
        safe_twist = max(-18.0, min(18.0, roll_deg * 0.28))
    swing_bone_to_dir(arm, bone_name, y_dir, twist_deg=safe_twist)

def set_finger_grip(arm):
    """Graduated Pistol/Cupping badminton racket grip across ALL 4 phalanx bones (Index brace -> Pinky tight wrap + Thumb V-press)."""
    finger_angles = {
        "Index":  [(1, 32), (2, 46), (3, 30), (4, 18)],
        "Middle": [(1, 60), (2, 76), (3, 50), (4, 30)],
        "Ring":   [(1, 68), (2, 82), (3, 54), (4, 32)],
        "Pinky":  [(1, 74), (2, 86), (3, 58), (4, 35)],
    }
    for finger, segs in finger_angles.items():
        for seg, ang in segs:
            bname = f"RightHand{finger}{seg}"
            if bname in arm.pose.bones:
                pb = arm.pose.bones[bname]
                pb.rotation_mode = 'QUATERNION'
                pb.rotation_quaternion = Quaternion(Vector((1, 0, 0)), math.radians(ang))
    # Thumb wraps cleanly over index/middle knuckle into the palm (+X curl + slight -Z inward tilt)
    for seg, ang_x, ang_z in [(1, 36, -10), (2, 48, 0), (3, 32, 0)]:
        bname = f"RightHandThumb{seg}"
        if bname in arm.pose.bones:
            pb = arm.pose.bones[bname]
            pb.rotation_mode = 'QUATERNION'
            pb.rotation_quaternion = (
                Quaternion(Vector((1, 0, 0)), math.radians(ang_x)) @
                Quaternion(Vector((0, 0, 1)), math.radians(ang_z))
            )
    # Relax non-racket left hand slightly (natural athletic balance, NOT stiff open palm!)
    for finger in ["Index", "Middle", "Ring", "Pinky"]:
        for seg, ang in [(1, 18), (2, 26), (3, 18), (4, 12)]:
            bname = f"LeftHand{finger}{seg}"
            if bname in arm.pose.bones:
                pb = arm.pose.bones[bname]
                pb.rotation_mode = 'QUATERNION'
                pb.rotation_quaternion = Quaternion(Vector((1, 0, 0)), math.radians(ang))

def reset_pose(arm):
    for pb in arm.pose.bones:
        pb.location = (0, 0, 0)
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = Quaternion((1, 0, 0, 0))
    bpy.context.view_layer.update()

def auto_ground_feet(arm, sole_clearance=0.035):
    """Shift Hips vertically so the lowest planted foot/toe sits flush on court floor (Y=0.00m) — ZERO floating!"""
    bpy.context.view_layer.update()
    foot_zs = []
    for bn in ("LeftFoot", "RightFoot", "LeftToeBase", "RightToeBase"):
        if bn in arm.pose.bones:
            pb = arm.pose.bones[bn]
            foot_zs.append((arm.matrix_world @ pb.tail).z)
            foot_zs.append((arm.matrix_world @ pb.head).z)
    if not foot_zs:
        return
    min_z = min(foot_zs)
    dz_cm = (sole_clearance - min_z) * 100.0
    arm.pose.bones["Hips"].location.y += dz_cm
    bpy.context.view_layer.update()

def apply_pose(arm, p):
    """
    Apply a high-level biomechanical pose dict p in character Armature space:
    +Z = facing net, +Y = up, -X = player's right (racket side), +X = player's left.
    """
    reset_pose(arm)

    # Hips offset (in Armature local cm; 100cm = 1m)
    hips = arm.pose.bones["Hips"]
    hips.location = Vector(p.get("hips_offset", (0, 0, 0))) * 100.0
    yaw = math.radians(p.get("hips_yaw", 0.0))
    pitch = math.radians(p.get("hips_pitch", 0.0))
    roll = math.radians(p.get("hips_roll", 0.0))
    hips_q = Quaternion(Vector((0, 1, 0)), yaw) @ Quaternion(Vector((1, 0, 0)), pitch) @ Quaternion(Vector((0, 0, 1)), roll)
    hips.rotation_quaternion = hips_q
    bpy.context.view_layer.update()

    # Spine chain (pitch forward + twist yaw)
    sp_pitch = math.radians(p.get("spine_pitch", 12.0)) / 3.0
    sp_yaw = math.radians(p.get("spine_yaw", 0.0)) / 3.0
    sp_roll = math.radians(p.get("spine_roll", 0.0)) / 3.0
    for sname in ["Spine", "Spine1", "Spine2"]:
        pb = arm.pose.bones[sname]
        pb.rotation_quaternion = (
            Quaternion(Vector((0, 1, 0)), sp_yaw) @
            Quaternion(Vector((1, 0, 0)), sp_pitch) @
            Quaternion(Vector((0, 0, 1)), sp_roll)
        )
    bpy.context.view_layer.update()

    # Head counter-rotates to keep eyes locked on shuttle/net!
    head = arm.pose.bones["Head"]
    head_pitch = math.radians(p.get("head_pitch", -8.0))
    head_yaw = math.radians(p.get("head_yaw", -p.get("hips_yaw", 0.0) - p.get("spine_yaw", 0.0)))
    head.rotation_quaternion = Quaternion(Vector((0, 1, 0)), head_yaw) @ Quaternion(Vector((1, 0, 0)), head_pitch)
    bpy.context.view_layer.update()

    # Legs (Note: in bone space, down is -Y, forward is +Z)
    if "lu_leg" in p:
        set_bone_world(arm, "LeftUpLeg",  p["lu_leg"],  p.get("l_leg_hint", (0, 0, 1)), 'Z')
        set_bone_world(arm, "LeftLeg",    p["ll_leg"],  p.get("l_leg_hint", (0, 0, 1)), 'Z')
        set_bone_world(arm, "LeftFoot",   p.get("l_foot", (0.08, -0.35, 0.93)), (0, 1, 0), 'Z')
    if "ru_leg" in p:
        set_bone_world(arm, "RightUpLeg", p["ru_leg"],  p.get("r_leg_hint", (0, 0, 1)), 'Z')
        set_bone_world(arm, "RightLeg",   p["rl_leg"],  p.get("r_leg_hint", (0, 0, 1)), 'Z')
        set_bone_world(arm, "RightFoot",  p.get("r_foot", (-0.08, -0.35, 0.93)), (0, 1, 0), 'Z')

    # Left (non-racket) arm
    if "l_arm" in p:
        set_bone_world(arm, "LeftArm",     p["l_arm"],     p.get("l_arm_hint", (0, 1, 0)), 'Z')
        set_bone_world(arm, "LeftForeArm", p["l_forearm"], p.get("l_fa_hint", (0, 1, 0)), 'Z')

    # Right (racket) arm + pronation/supination roll
    if "r_arm" in p:
        set_bone_world(arm, "RightArm",     p["r_arm"],     p.get("r_arm_hint", (0, 1, 0)), 'Z', roll_deg=p.get("r_arm_roll", 0.0))
        set_bone_world(arm, "RightForeArm", p["r_forearm"], p.get("r_fa_hint", (0, 1, 0)), 'Z', roll_deg=p.get("r_fa_roll", 0.0))
        hand_roll = p.get("r_hand_roll", 0.0) + 16.0  # 16 deg natural ulnar deviation for badminton racket angle
        set_bone_world(arm, "RightHand",    p.get("r_hand", p["r_forearm"]), p.get("r_hand_hint", (0, 1, 0)), 'Z', roll_deg=hand_roll)

    set_finger_grip(arm)
    # Lock grounded poses flush on the court floor (skip airborne jump-smash apex frames!)
    if not p.get("airborne", False):
        auto_ground_feet(arm, sole_clearance=p.get("ground_clearance", 0.035))

# --- BIOMECHANICAL KEYFRAME DEFINITIONS ---

# Pure Badminton-style wide low athletic ready stance:
# Both arms flared cleanly OUTSIDE torso/hips — racket held UP in front of chest (pro ready stance!), left arm balanced!
POSE_READY = {
    "hips_offset": (0.0, -0.13, 0.0), "hips_yaw": -12, "spine_pitch": 17, "spine_yaw": 6, "head_pitch": -14,
    "lu_leg": (0.36, -0.84, 0.36),  "ll_leg": (0.16, -0.92, -0.34),
    "ru_leg": (-0.36, -0.84, 0.30), "rl_leg": (-0.16, -0.92, -0.32),
    "l_arm": (0.44, -0.78, 0.34),   "l_forearm": (0.28, -0.45, 0.84),
    "r_arm": (-0.54, -0.62, 0.56),  "r_forearm": (-0.16, 0.12, 0.98), "r_fa_roll": -48,
    "r_hand": (-0.08, 0.24, 0.96),  "r_hand_hint": (1, 0, 0), "r_hand_roll": -8,
}

POSE_READY_BOB = {
    **POSE_READY,
    "hips_offset": (0.0, -0.165, 0.0),
    "lu_leg": (0.40, -0.81, 0.40),  "ll_leg": (0.16, -0.90, -0.38),
    "ru_leg": (-0.40, -0.81, 0.34), "rl_leg": (-0.16, -0.90, -0.36),
    "r_forearm": (-0.14, 0.16, 0.97),
}

POSE_SPLIT_STEP = {
    **POSE_READY,
    "hips_offset": (0.0, -0.21, 0.0), "hips_yaw": -4, "spine_pitch": 23,
    "lu_leg": (0.50, -0.74, 0.44),  "ll_leg": (0.22, -0.88, -0.40),
    "ru_leg": (-0.50, -0.74, 0.42), "rl_leg": (-0.22, -0.88, -0.40),
    "l_arm": (0.52, -0.72, 0.38),   "l_forearm": (0.36, -0.40, 0.84),
    "r_arm": (-0.60, -0.58, 0.54),  "r_forearm": (-0.20, 0.14, 0.97), "r_fa_roll": -45,
}

# Overhead Forehand Clear / Smash / Drop:
# FULL 85-90 DEG SIDEWAYS BODY TURN (left shoulder pointing at net!) -> Elbow Lead -> Scissor-Kick Hip Snap Impact -> Cross-Body Follow!
POSE_FH_PREP = {
    "hips_offset": (0.0, -0.06, -0.06), "hips_yaw": -84, "spine_pitch": -4, "spine_yaw": -18, "head_pitch": -24, "head_yaw": 88,
    "lu_leg": (0.14, -0.86, 0.48), "ll_leg": (0.10, -0.96, -0.22),
    "ru_leg": (-0.24, -0.84, -0.48), "rl_leg": (-0.18, -0.88, -0.44),
    "l_arm": (0.18, 0.78, 0.60), "l_forearm": (0.04, 0.84, 0.54),
    "r_arm": (-0.74, 0.46, -0.48), "r_forearm": (-0.22, -0.46, -0.86), "r_fa_roll": 64,
    "r_hand": (-0.14, -0.52, -0.84), "r_hand_hint": (0, 1, 0), "r_hand_roll": 28,
}

POSE_FH_ELBOW_LEAD = {
    "hips_offset": (0.0, -0.02, -0.01), "hips_yaw": -34, "spine_pitch": 4, "spine_yaw": -10, "head_pitch": -26, "head_yaw": 40,
    "lu_leg": (0.15, -0.90, 0.38), "ll_leg": (0.10, -0.97, -0.18),
    "ru_leg": (-0.22, -0.92, -0.30), "rl_leg": (-0.16, -0.92, -0.34),
    "l_arm": (0.34, 0.08, 0.82), "l_forearm": (0.22, -0.20, 0.90),
    "r_arm": (-0.42, 0.86, 0.28), "r_forearm": (-0.20, 0.18, -0.95), "r_fa_roll": 44,
    "r_hand": (-0.14, 0.02, -0.98), "r_hand_hint": (0, 1, 0), "r_hand_roll": 20,
}

POSE_FH_IMPACT = {
    "hips_offset": (0.0, 0.04, 0.05), "hips_yaw": 22, "spine_pitch": 13, "spine_yaw": 18, "head_pitch": -25, "head_yaw": -34,
    "lu_leg": (0.14, -0.92, -0.32), "ll_leg": (0.10, -0.94, -0.30),
    "ru_leg": (-0.18, -0.88, 0.44), "rl_leg": (-0.14, -0.96, -0.22),
    "l_arm": (0.44, -0.70, -0.32), "l_forearm": (0.30, -0.54, 0.48),
    "r_arm": (-0.22, 0.93, 0.28), "r_forearm": (-0.08, 0.93, 0.34), "r_fa_roll": -72,
    "r_hand": (-0.04, 0.84, 0.54), "r_hand_hint": (1, 0, 0), "r_hand_roll": -30,
}

POSE_FH_FOLLOW = {
    "hips_offset": (0.0, -0.06, 0.09), "hips_yaw": 44, "spine_pitch": 22, "spine_yaw": 20, "head_pitch": -14, "head_yaw": -54,
    "lu_leg": (0.18, -0.88, -0.40), "ll_leg": (0.14, -0.92, -0.34),
    "ru_leg": (-0.16, -0.82, 0.54), "rl_leg": (-0.12, -0.96, -0.20),
    "l_arm": (0.50, -0.62, -0.36), "l_forearm": (0.40, -0.38, 0.40),
    "r_arm": (0.36, -0.18, 0.91), "r_forearm": (0.66, -0.48, 0.57), "r_fa_roll": -82,
    "r_hand": (0.64, -0.58, 0.50), "r_hand_hint": (0, 1, 0), "r_hand_roll": -22,
}

# Universal Mid-Air Trophy Coil (shared by JumpSmash, JumpDrop, JumpClear, JumpDrive -> true 2-beat deception!)
POSE_JS_CROUCH = {
    "hips_offset": (0.0, -0.20, -0.04), "hips_yaw": -68, "spine_pitch": 26, "spine_yaw": -20, "head_pitch": -28, "head_yaw": 78,
    "lu_leg": (0.20, -0.74, 0.64), "ll_leg": (0.14, -0.80, -0.58),
    "ru_leg": (-0.22, -0.74, 0.64), "rl_leg": (-0.16, -0.80, -0.58),
    "l_arm": (0.24, 0.50, 0.82), "l_forearm": (0.10, 0.74, 0.66),
    "r_arm": (-0.70, 0.36, -0.48), "r_forearm": (-0.24, -0.46, -0.85), "r_fa_roll": 58,
    "r_hand": (-0.18, -0.52, -0.83), "r_hand_roll": 22,
}

POSE_JS_APEX_PREP = {
    "airborne": True,
    "hips_offset": (0.0, 0.44, -0.02), "hips_yaw": -80, "spine_pitch": -16, "spine_yaw": -24, "head_pitch": -22, "head_yaw": 88,
    "lu_leg": (0.16, -0.70, 0.68), "ll_leg": (0.12, -0.76, -0.62),
    "ru_leg": (-0.20, -0.68, -0.70), "rl_leg": (-0.16, -0.76, -0.62),
    "l_arm": (0.20, 0.78, 0.58), "l_forearm": (0.10, 0.64, 0.76),
    "r_arm": (-0.60, 0.76, -0.30), "r_forearm": (-0.22, -0.44, -0.87), "r_fa_roll": 78,
    "r_hand": (-0.12, -0.56, -0.82), "r_hand_roll": 28,
}

POSE_JS_APEX_STRIKE = {
    "airborne": True,
    "hips_offset": (0.0, 0.47, 0.06), "hips_yaw": 26, "spine_pitch": 20, "spine_yaw": 20, "head_pitch": -22, "head_yaw": -40,
    "lu_leg": (0.16, -0.74, -0.64), "ll_leg": (0.12, -0.80, -0.56),
    "ru_leg": (-0.18, -0.66, 0.72), "rl_leg": (-0.14, -0.92, 0.36),
    "l_arm": (0.48, -0.74, -0.36), "l_forearm": (0.38, -0.76, 0.16),
    "r_arm": (-0.22, 0.88, 0.42), "r_forearm": (-0.06, 0.80, 0.59), "r_fa_roll": -76,
    "r_hand": (0.06, 0.60, 0.80), "r_hand_hint": (1, 0, 0), "r_hand_roll": -32,
}

# Deceptive Mid-Air Fake-Smash Drop (same arched apex coil -> soft checked wrist slice over net!)
POSE_JDROP_STRIKE = {
    "airborne": True,
    "hips_offset": (0.0, 0.44, 0.04), "hips_yaw": -8, "spine_pitch": 10, "spine_yaw": 8, "head_pitch": -20, "head_yaw": 0,
    "lu_leg": (0.16, -0.78, -0.56), "ll_leg": (0.12, -0.84, -0.50),
    "ru_leg": (-0.18, -0.72, 0.66), "rl_leg": (-0.14, -0.94, 0.28),
    "l_arm": (0.44, -0.64, -0.26), "l_forearm": (0.34, -0.52, 0.36),
    "r_arm": (-0.26, 0.90, 0.34), "r_forearm": (-0.06, 0.86, 0.50), "r_fa_roll": -38,
    "r_hand": (0.12, 0.78, 0.61), "r_hand_hint": (1, 0, 0), "r_hand_roll": -14,
}

# Mid-Air Jump Punch Clear (same coil -> crisp high upward punch extension!)
POSE_JCLEAR_STRIKE = {
    "airborne": True,
    "hips_offset": (0.0, 0.46, 0.04), "hips_yaw": 14, "spine_pitch": 2, "spine_yaw": 14, "head_pitch": -28, "head_yaw": -22,
    "lu_leg": (0.16, -0.78, -0.54), "ll_leg": (0.12, -0.84, -0.48),
    "ru_leg": (-0.18, -0.70, 0.68), "rl_leg": (-0.14, -0.94, 0.28),
    "l_arm": (0.44, -0.68, -0.30), "l_forearm": (0.34, -0.60, 0.28),
    "r_arm": (-0.20, 0.96, 0.16), "r_forearm": (-0.08, 0.98, 0.18), "r_fa_roll": -68,
    "r_hand": (-0.04, 0.96, 0.26), "r_hand_hint": (1, 0, 0), "r_hand_roll": -26,
}

# Mid-Air Jump Flat Drive / Net Tap
POSE_JDRIVE_STRIKE = {
    "airborne": True,
    "hips_offset": (0.0, 0.34, 0.08), "hips_yaw": 18, "spine_pitch": 18, "spine_yaw": 16, "head_pitch": -18, "head_yaw": -28,
    "lu_leg": (0.18, -0.82, -0.52), "ll_leg": (0.12, -0.86, -0.46),
    "ru_leg": (-0.18, -0.72, 0.66), "rl_leg": (-0.14, -0.94, 0.28),
    "l_arm": (0.46, -0.62, -0.28), "l_forearm": (0.36, -0.48, 0.38),
    "r_arm": (-0.42, 0.38, 0.82), "r_forearm": (0.06, 0.42, 0.90), "r_fa_roll": -52,
    "r_hand": (0.24, 0.44, 0.86), "r_hand_hint": (1, 0, 0), "r_hand_roll": -22,
}

POSE_JS_LAND = {
    "hips_offset": (0.0, -0.14, 0.12), "hips_yaw": 30, "spine_pitch": 24, "spine_yaw": 18, "head_pitch": -15, "head_yaw": -42,
    "lu_leg": (0.18, -0.80, -0.56), "ll_leg": (0.14, -0.88, -0.44),
    "ru_leg": (-0.18, -0.74, 0.62), "rl_leg": (-0.12, -0.96, -0.24),
    "l_arm": (0.48, -0.65, -0.35), "l_forearm": (0.40, -0.45, 0.35),
    "r_arm": (0.30, -0.26, 0.91), "r_forearm": (0.60, -0.52, 0.61), "r_fa_roll": -80,
    "r_hand": (0.56, -0.62, 0.54), "r_hand_roll": -22,
}

# Forehand Drive (authentic sideways rotation to right -> snap forward!)
POSE_FH_DRIVE_PREP = {
    "hips_offset": (0.0, -0.08, 0.0), "hips_yaw": -64, "spine_pitch": 16, "spine_yaw": -16, "head_pitch": -14, "head_yaw": 72,
    "lu_leg": (0.20, -0.86, 0.46), "ll_leg": (0.14, -0.94, -0.30),
    "ru_leg": (-0.28, -0.86, -0.40), "rl_leg": (-0.20, -0.92, -0.34),
    "l_arm": (0.32, -0.42, 0.84), "l_forearm": (-0.10, 0.25, 0.96),
    "r_arm": (-0.84, 0.08, -0.54), "r_forearm": (-0.42, 0.48, 0.77), "r_fa_roll": 40,
    "r_hand": (-0.20, 0.55, 0.81),
}

POSE_FH_DRIVE_HIT = {
    "hips_offset": (0.0, -0.08, 0.04), "hips_yaw": 18, "spine_pitch": 18, "spine_yaw": 14, "head_pitch": -16, "head_yaw": -28,
    "lu_leg": (0.20, -0.88, -0.32), "ll_leg": (0.14, -0.94, -0.30),
    "ru_leg": (-0.26, -0.84, 0.46), "rl_leg": (-0.18, -0.94, -0.26),
    "l_arm": (0.45, -0.55, 0.55), "l_forearm": (0.20, -0.25, 0.85),
    "r_arm": (-0.52, 0.06, 0.85), "r_forearm": (0.15, 0.22, 0.96), "r_fa_roll": -46,
    "r_hand": (0.38, 0.28, 0.88),
}

# Backhand Drive (natural sideways turn +82 deg -> right shoulder leads -> clean snap, ZERO spine twist!)
POSE_BH_PREP = {
    "hips_offset": (0.0, -0.09, 0.0), "hips_yaw": 82, "spine_pitch": 13, "spine_yaw": 10, "head_pitch": -12, "head_yaw": -62,
    "lu_leg": (0.20, -0.88, -0.40), "ll_leg": (0.14, -0.94, -0.28),
    "ru_leg": (-0.20, -0.82, 0.52), "rl_leg": (-0.12, -0.95, -0.24),
    "l_arm": (0.42, -0.66, -0.44), "l_forearm": (0.36, -0.42, 0.42),
    "r_arm": (0.44, -0.14, 0.88), "r_forearm": (0.46, 0.30, 0.82), "r_fa_roll": -32,
    "r_hand": (0.40, 0.38, 0.82),
}

POSE_BH_HIT = {
    "hips_offset": (0.0, -0.07, 0.04), "hips_yaw": 64, "spine_pitch": 11, "spine_yaw": 4, "head_pitch": -10, "head_yaw": -50,
    "lu_leg": (0.20, -0.88, -0.36), "ll_leg": (0.14, -0.94, -0.28),
    "ru_leg": (-0.24, -0.84, 0.48), "rl_leg": (-0.16, -0.96, -0.22),
    "l_arm": (0.46, -0.74, -0.36), "l_forearm": (0.40, -0.46, 0.38),
    "r_arm": (-0.36, 0.16, 0.92), "r_forearm": (-0.42, 0.28, 0.86), "r_fa_roll": 44,
    "r_hand": (-0.40, 0.36, 0.84),
}

# TAUFIK HIDAYAT / LEE ZII JIA ANATOMICAL BACKHAND (Clear / Smash / Drop!)
# Natural human rotation: hips +118 deg + spine +12 deg (= ~130 deg back-shoulder-to-net),
# neck safely <= 74 deg (NO Exorcist head twist, NO pretzel spine!).
POSE_BH_CLEAR_PREP = {
    "hips_offset": (0.0, -0.10, -0.02), "hips_yaw": 118, "spine_pitch": 10, "spine_yaw": 12, "head_pitch": -16, "head_yaw": -74,
    "lu_leg": (0.22, -0.86, -0.42), "ll_leg": (0.16, -0.92, -0.32),
    "ru_leg": (-0.26, -0.78, 0.56), "rl_leg": (-0.18, -0.94, -0.26),
    "l_arm": (0.42, -0.68, -0.40), "l_forearm": (0.36, -0.42, 0.42),
    "r_arm": (0.34, 0.22, 0.91), "r_forearm": (0.44, 0.16, 0.88), "r_fa_roll": -38,
    "r_hand": (0.42, 0.20, 0.88),
}

# 2. Clean vertical elbow drive (hips +110, spine +10, head -70 — natural alignment!)
POSE_BH_CLEAR_ELBOW = {
    "hips_offset": (0.0, -0.05, 0.0), "hips_yaw": 110, "spine_pitch": 8, "spine_yaw": 10, "head_pitch": -19, "head_yaw": -70,
    "lu_leg": (0.20, -0.88, -0.38), "ll_leg": (0.14, -0.94, -0.28),
    "ru_leg": (-0.24, -0.82, 0.50), "rl_leg": (-0.16, -0.95, -0.24),
    "l_arm": (0.46, -0.68, -0.40), "l_forearm": (0.40, -0.42, 0.36),
    "r_arm": (-0.06, 0.72, 0.69), "r_forearm": (0.16, 0.52, 0.84), "r_fa_roll": -8,
    "r_hand": (0.18, 0.54, 0.82),
}

# 3. Crisp overhead extension + real forearm supination (+58 deg, zero broken wrist!) while back-shoulder faces net (+98 deg)
POSE_BH_CLEAR_HIT = {
    "hips_offset": (0.0, 0.02, 0.02), "hips_yaw": 98, "spine_pitch": 5, "spine_yaw": 6, "head_pitch": -20, "head_yaw": -64,
    "lu_leg": (0.18, -0.91, -0.32), "ll_leg": (0.14, -0.95, -0.24),
    "ru_leg": (-0.22, -0.86, 0.44), "rl_leg": (-0.16, -0.96, -0.22),
    "l_arm": (0.48, -0.70, -0.38), "l_forearm": (0.42, -0.44, 0.34),
    "r_arm": (-0.20, 0.90, 0.38), "r_forearm": (-0.14, 0.94, 0.30), "r_fa_roll": 58,
    "r_hand": (-0.10, 0.94, 0.32), "r_hand_hint": (1, 0, 0), "r_hand_roll": 18,
}

# 4. Balanced natural follow-through (+82 deg) — smoothly transitions back to ReadyIdle!
POSE_BH_CLEAR_FOLLOW = {
    "hips_offset": (0.0, -0.05, 0.02), "hips_yaw": 82, "spine_pitch": 9, "spine_yaw": 2, "head_pitch": -14, "head_yaw": -56,
    "lu_leg": (0.20, -0.88, -0.36), "ll_leg": (0.14, -0.94, -0.28),
    "ru_leg": (-0.22, -0.84, 0.46), "rl_leg": (-0.16, -0.95, -0.24),
    "l_arm": (0.46, -0.72, -0.36), "l_forearm": (0.40, -0.46, 0.38),
    "r_arm": (-0.32, 0.38, 0.86), "r_forearm": (-0.34, 0.42, 0.84), "r_fa_roll": 34,
    "r_hand": (-0.30, 0.44, 0.84),
}

# TAUFIK / LZJ JUMPING BACKHAND (Natural +122 deg hips + 12 deg spine, safe -76 deg neck, relaxed open legs!)
POSE_JBH_APEX_PREP = {
    **POSE_BH_CLEAR_PREP,
    "airborne": True,
    "hips_offset": (0.0, 0.24, -0.02), "hips_yaw": 122, "spine_yaw": 12, "head_yaw": -76,
    "lu_leg": (0.16, -0.94, 0.28), "ll_leg": (0.12, -0.97, 0.14),
    "ru_leg": (-0.18, -0.92, -0.32), "rl_leg": (-0.12, -0.97, -0.18),
}

POSE_JBH_APEX_HIT = {
    **POSE_BH_CLEAR_HIT,
    "airborne": True,
    "hips_offset": (0.0, 0.28, 0.02), "hips_yaw": 102, "spine_yaw": 6, "head_yaw": -66,
    "lu_leg": (0.18, -0.93, 0.32), "ll_leg": (0.12, -0.97, 0.16),
    "ru_leg": (-0.18, -0.92, -0.30), "rl_leg": (-0.12, -0.97, -0.18),
    "r_arm": (-0.20, 0.88, 0.42), "r_forearm": (-0.12, 0.86, 0.48), "r_fa_roll": 60,
    "r_hand": (-0.08, 0.78, 0.62), "r_hand_hint": (1, 0, 0), "r_hand_roll": 20,
}

POSE_DIVE_RESCUE = {
    "hips_offset": (0.0, -0.42, 0.24), "hips_yaw": -28, "spine_pitch": 46, "spine_yaw": 14, "head_pitch": -34,
    "lu_leg": (0.18, -0.48, -0.86), "ll_leg": (0.14, -0.42, -0.89),
    "ru_leg": (-0.22, -0.22, 0.95), "rl_leg": (-0.14, -0.96, 0.22),
    "l_arm": (0.55, -0.15, -0.82), "l_forearm": (0.62, 0.05, -0.78),
    "r_arm": (-0.42, -0.35, 0.84), "r_forearm": (-0.20, -0.10, 0.97), "r_fa_roll": -18,
    "r_hand": (-0.10, 0.18, 0.98),
}

# Deep Front-Right Lunge Net Drop (Signature Badminton Footwork!)
POSE_NET_LUNGE_FH = {
    "hips_offset": (0.0, -0.24, 0.18), "hips_yaw": -18, "spine_pitch": 28, "spine_yaw": 8, "head_pitch": -22,
    "lu_leg": (0.15, -0.68, -0.71), "ll_leg": (0.12, -0.72, -0.68),
    "ru_leg": (-0.16, -0.34, 0.93), "rl_leg": (-0.10, -0.98, 0.12),
    "r_foot": (-0.12, -0.20, 0.97),
    "l_arm": (0.45, -0.25, -0.85), "l_forearm": (0.55, -0.15, -0.82),
    "r_arm": (-0.32, -0.18, 0.93), "r_forearm": (-0.12, 0.15, 0.98), "r_fa_roll": -15,
    "r_hand": (-0.08, 0.25, 0.96),
}

POSE_NET_LUNGE_BH = {
    **POSE_NET_LUNGE_FH,
    "hips_offset": (0.0, -0.22, 0.16), "hips_yaw": 72, "spine_pitch": 16, "spine_yaw": 8, "head_pitch": -15, "head_yaw": -58,
    "lu_leg": (0.18, -0.68, -0.68), "ll_leg": (0.12, -0.76, -0.62),
    "ru_leg": (-0.22, -0.34, 0.90), "rl_leg": (-0.12, -0.96, 0.14),
    "r_arm": (-0.18, -0.10, 0.97), "r_forearm": (-0.26, 0.14, 0.95), "r_fa_roll": 42,
    "r_hand": (-0.28, 0.22, 0.93),
}

# Underhand Defensive Lift (low crouch scoop upward)
POSE_LIFT_LOW = {
    "hips_offset": (0.0, -0.22, 0.08), "hips_yaw": -22, "spine_pitch": 30, "spine_yaw": 10, "head_pitch": -24,
    "lu_leg": (0.22, -0.68, -0.69), "ll_leg": (0.16, -0.78, -0.60),
    "ru_leg": (-0.24, -0.45, 0.86), "rl_leg": (-0.16, -0.96, -0.20),
    "l_arm": (0.42, -0.30, -0.85), "l_forearm": (0.48, -0.10, -0.87),
    "r_arm": (-0.38, -0.68, 0.62), "r_forearm": (-0.15, -0.35, 0.92), "r_fa_roll": -10,
    "r_hand": (-0.05, 0.15, 0.98),
}

POSE_LIFT_HIGH = {
    **POSE_LIFT_LOW,
    "hips_offset": (0.0, -0.10, 0.04), "spine_pitch": 16,
    "r_arm": (-0.30, 0.15, 0.94), "r_forearm": (-0.10, 0.62, 0.78), "r_fa_roll": -25,
    "r_hand": (-0.05, 0.72, 0.69),
}

# Low Serve (BWF backhand flick/short serve posture)
POSE_SERVE_SHORT_PREP = {
    "hips_offset": (0.0, -0.05, 0.0), "hips_yaw": 18, "spine_pitch": 14, "spine_yaw": 8, "head_pitch": -14,
    "lu_leg": (0.16, -0.92, -0.36), "ll_leg": (0.12, -0.96, -0.24),
    "ru_leg": (-0.16, -0.90, 0.40), "rl_leg": (-0.12, -0.96, -0.22),
    "l_arm": (0.12, -0.58, 0.80), "l_forearm": (-0.28, 0.05, 0.96),
    "r_arm": (-0.18, -0.62, 0.76), "r_forearm": (0.38, -0.25, 0.89), "r_fa_roll": 35,
    "r_hand": (0.28, -0.15, 0.94),
}

POSE_SERVE_SHORT_PUSH = {
    **POSE_SERVE_SHORT_PREP,
    "l_arm": (0.22, -0.68, 0.70), "l_forearm": (0.15, -0.45, 0.88),
    "r_arm": (-0.15, -0.55, 0.82), "r_forearm": (0.12, -0.05, 0.99), "r_fa_roll": 20,
    "r_hand": (-0.05, 0.15, 0.98),
}

# High Forehand Singles Serve
POSE_SERVE_HIGH_PREP = {
    "hips_offset": (0.0, -0.04, 0.0), "hips_yaw": -48, "spine_pitch": 10, "spine_yaw": -20, "head_pitch": -12,
    "lu_leg": (0.16, -0.92, 0.36), "ll_leg": (0.12, -0.96, -0.22),
    "ru_leg": (-0.20, -0.92, -0.34), "rl_leg": (-0.14, -0.95, -0.28),
    "l_arm": (0.18, -0.45, 0.87), "l_forearm": (-0.15, 0.18, 0.97),
    "r_arm": (-0.55, -0.72, -0.42), "r_forearm": (-0.35, -0.82, -0.45), "r_fa_roll": 20,
    "r_hand": (-0.25, -0.85, -0.46),
}

POSE_SERVE_HIGH_FOLLOW = {
    **POSE_SERVE_HIGH_PREP,
    "hips_yaw": 22, "spine_yaw": 18,
    "r_arm": (0.18, 0.10, 0.98), "r_forearm": (0.45, 0.65, 0.61), "r_fa_roll": -45,
    "r_hand": (0.48, 0.72, 0.50),
}

# ============================================================================
# AUTHENTIC TAUFIK HIDAYAT / BWF BADMINTON FOOTWORK CYCLES (24-FRAME, 0.80s)
# Real badminton footwork uses CHASSE + RACKET-LEG LUNGE LEAD + SIDEWAYS RETREAT
# (NEVER stiff treadmill jogging squarely facing the net!) + auto_ground_feet()!
# ============================================================================

# 1. RUN FORWARD (Taufik Net Approach: angled hips -24 deg, right racket-leg leads forward chasse-lunge, racket held UP!)
POSE_RUN_FWD_0 = {
    **POSE_READY,
    "hips_yaw": -26, "spine_pitch": 24, "spine_yaw": 16, "head_pitch": -18, "head_yaw": 12,
    "ru_leg": (-0.18, -0.56, 0.81), "rl_leg": (-0.12, -0.96, 0.24), "r_foot": (-0.08, 0.06, 0.99),
    "lu_leg": (0.18, -0.76, -0.62), "ll_leg": (0.12, -0.58, -0.80), "l_foot": (0.08, -0.76, 0.64),
    "l_arm": (0.46, -0.48, -0.72), "l_forearm": (0.42, -0.28, -0.84),
    "r_arm": (-0.42, -0.34, 0.84), "r_forearm": (-0.14, 0.16, 0.98), "r_fa_roll": -35,
}
POSE_RUN_FWD_6 = {
    **POSE_READY,
    "hips_yaw": -22, "spine_pitch": 22, "spine_yaw": 14, "head_pitch": -16, "head_yaw": 10,
    "ru_leg": (-0.18, -0.88, 0.44), "rl_leg": (-0.12, -0.96, -0.24), "r_foot": (-0.08, -0.34, 0.93),
    "lu_leg": (0.20, -0.72, 0.66), "ll_leg": (0.14, -0.88, -0.45), "l_foot": (0.08, -0.48, 0.87),
    "l_arm": (0.44, -0.62, -0.52), "l_forearm": (0.38, -0.42, 0.62),
    "r_arm": (-0.44, -0.38, 0.81), "r_forearm": (-0.16, 0.18, 0.97), "r_fa_roll": -38,
}
POSE_RUN_FWD_12 = {
    **POSE_READY,
    "hips_yaw": -28, "spine_pitch": 26, "spine_yaw": 18, "head_pitch": -18, "head_yaw": 12,
    "ru_leg": (-0.16, -0.48, 0.86), "rl_leg": (-0.10, -0.98, 0.16), "r_foot": (-0.06, 0.02, 0.99),
    "lu_leg": (0.20, -0.72, -0.66), "ll_leg": (0.14, -0.62, -0.76), "l_foot": (0.08, -0.72, 0.68),
    "l_arm": (0.48, -0.42, -0.76), "l_forearm": (0.48, -0.22, -0.84),
    "r_arm": (-0.38, -0.26, 0.88), "r_forearm": (-0.12, 0.20, 0.97), "r_fa_roll": -32,
}
POSE_RUN_FWD_18 = {
    **POSE_READY,
    "hips_yaw": -20, "spine_pitch": 20, "spine_yaw": 12, "head_pitch": -16, "head_yaw": 10,
    "ru_leg": (-0.18, -0.84, 0.50), "rl_leg": (-0.12, -0.94, -0.30), "r_foot": (-0.08, -0.36, 0.92),
    "lu_leg": (0.18, -0.82, 0.54), "ll_leg": (0.12, -0.90, -0.40), "l_foot": (0.08, -0.42, 0.90),
    "l_arm": (0.44, -0.66, -0.42), "l_forearm": (0.34, -0.44, 0.72),
    "r_arm": (-0.46, -0.44, 0.76), "r_forearm": (-0.16, 0.16, 0.97), "r_fa_roll": -42,
}

# 2. RUN BACKWARD (Taufik Sideways Chasse / China-Step Retreat: body turns sideways -62 deg, rapid low chasse back loading scissor-kick!)
POSE_RUN_BWD_0 = {
    **POSE_READY,
    "hips_yaw": -64, "spine_pitch": 12, "spine_yaw": -10, "head_pitch": -16, "head_yaw": 68,
    "lu_leg": (0.20, -0.74, 0.64), "ll_leg": (0.14, -0.94, -0.28), "l_foot": (0.08, -0.30, 0.95),
    "ru_leg": (-0.28, -0.72, -0.64), "rl_leg": (-0.20, -0.94, -0.26), "r_foot": (-0.12, -0.58, 0.80),
    "l_arm": (0.28, 0.18, 0.94), "l_forearm": (0.16, 0.42, 0.89),
    "r_arm": (-0.64, -0.10, -0.76), "r_forearm": (-0.34, 0.52, -0.78), "r_fa_roll": 35,
}
POSE_RUN_BWD_6 = {
    **POSE_READY,
    "hips_yaw": -58, "spine_pitch": 14, "spine_yaw": -8, "head_pitch": -16, "head_yaw": 62,
    "lu_leg": (0.18, -0.84, -0.48), "ll_leg": (0.14, -0.86, -0.46), "l_foot": (0.08, -0.50, 0.86),
    "ru_leg": (-0.24, -0.84, 0.48), "rl_leg": (-0.16, -0.92, -0.34), "r_foot": (-0.10, -0.36, 0.92),
    "l_arm": (0.30, 0.10, 0.94), "l_forearm": (0.18, 0.34, 0.92),
    "r_arm": (-0.62, -0.02, -0.78), "r_forearm": (-0.32, 0.58, -0.74), "r_fa_roll": 42,
}
POSE_RUN_BWD_12 = {
    **POSE_READY,
    "hips_yaw": -68, "spine_pitch": 11, "spine_yaw": -12, "head_pitch": -18, "head_yaw": 74,
    "lu_leg": (0.22, -0.70, 0.68), "ll_leg": (0.14, -0.94, -0.30), "l_foot": (0.08, -0.28, 0.95),
    "ru_leg": (-0.28, -0.68, -0.68), "rl_leg": (-0.20, -0.96, -0.18), "r_foot": (-0.12, -0.62, 0.77),
    "l_arm": (0.26, 0.24, 0.93), "l_forearm": (0.14, 0.48, 0.86),
    "r_arm": (-0.66, 0.08, -0.74), "r_forearm": (-0.32, 0.62, -0.72), "r_fa_roll": 48,
}
POSE_RUN_BWD_18 = {
    **POSE_READY,
    "hips_yaw": -54, "spine_pitch": 14, "spine_yaw": -6, "head_pitch": -16, "head_yaw": 58,
    "lu_leg": (0.20, -0.86, 0.44), "ll_leg": (0.14, -0.90, -0.40), "l_foot": (0.08, -0.40, 0.91),
    "ru_leg": (-0.26, -0.84, -0.46), "rl_leg": (-0.18, -0.88, -0.42), "r_foot": (-0.10, -0.48, 0.87),
    "l_arm": (0.30, 0.08, 0.94), "l_forearm": (0.18, 0.30, 0.93),
    "r_arm": (-0.60, -0.12, -0.78), "r_forearm": (-0.34, 0.48, -0.80), "r_fa_roll": 30,
}

# 3. STRAFE LEFT (Backhand-Side Chasse & Crossover Step toward +X left corner — hips angle +38 deg ready to pivot back!)
POSE_STRAFE_L_0 = {
    **POSE_READY,
    "hips_yaw": 38, "spine_pitch": 18, "spine_roll": 6, "head_yaw": -34,
    "lu_leg": (0.64, -0.70, 0.30), "ll_leg": (0.34, -0.92, -0.20), "l_foot": (0.22, -0.30, 0.92),
    "ru_leg": (-0.18, -0.88, 0.42), "rl_leg": (-0.12, -0.84, -0.52), "r_foot": (-0.06, -0.52, 0.85),
}
POSE_STRAFE_L_6 = {
    **POSE_READY,
    "hips_yaw": 26, "spine_pitch": 16, "spine_roll": 4, "head_yaw": -24,
    "lu_leg": (0.26, -0.84, 0.46), "ll_leg": (0.16, -0.92, -0.36), "l_foot": (0.10, -0.36, 0.92),
    "ru_leg": (0.12, -0.74, 0.66), "rl_leg": (0.06, -0.88, -0.46), "r_foot": (0.04, -0.48, 0.87),
}
POSE_STRAFE_L_12 = {
    **POSE_READY,
    "hips_yaw": 44, "spine_pitch": 19, "spine_roll": 7, "head_yaw": -40,
    "lu_leg": (0.60, -0.74, 0.30), "ll_leg": (0.28, -0.94, -0.20), "l_foot": (0.18, -0.32, 0.93),
    "ru_leg": (-0.36, -0.86, 0.34), "rl_leg": (-0.22, -0.92, -0.30), "r_foot": (-0.12, -0.46, 0.88),
}
POSE_STRAFE_L_18 = {
    **POSE_READY,
    "hips_yaw": 28, "spine_pitch": 16, "spine_roll": 4, "head_yaw": -26,
    "lu_leg": (0.38, -0.78, 0.48), "ll_leg": (0.20, -0.88, -0.42), "l_foot": (0.12, -0.44, 0.89),
    "ru_leg": (-0.14, -0.88, 0.46), "rl_leg": (-0.08, -0.94, -0.32), "r_foot": (-0.06, -0.36, 0.93),
}

# 4. STRAFE RIGHT (Forehand-Side Chasse Step toward -X right court — hips angle -38 deg opening forehand side!)
POSE_STRAFE_R_0 = {
    **POSE_READY,
    "hips_yaw": -38, "spine_pitch": 18, "spine_roll": -6, "head_yaw": 34,
    "ru_leg": (-0.64, -0.70, 0.30), "rl_leg": (-0.34, -0.92, -0.20), "r_foot": (-0.22, -0.30, 0.92),
    "lu_leg": (0.18, -0.88, 0.42), "ll_leg": (0.12, -0.84, -0.52), "l_foot": (0.06, -0.52, 0.85),
}
POSE_STRAFE_R_6 = {
    **POSE_READY,
    "hips_yaw": -26, "spine_pitch": 16, "spine_roll": -4, "head_yaw": 24,
    "ru_leg": (-0.26, -0.84, 0.46), "rl_leg": (-0.16, -0.92, -0.36), "r_foot": (-0.10, -0.36, 0.92),
    "lu_leg": (-0.12, -0.74, 0.66), "ll_leg": (-0.06, -0.88, -0.46), "l_foot": (-0.04, -0.48, 0.87),
}
POSE_STRAFE_R_12 = {
    **POSE_READY,
    "hips_yaw": -44, "spine_pitch": 19, "spine_roll": -7, "head_yaw": 40,
    "ru_leg": (-0.60, -0.74, 0.30), "rl_leg": (-0.28, -0.94, -0.20), "r_foot": (-0.18, -0.32, 0.93),
    "lu_leg": (0.36, -0.86, 0.34), "ll_leg": (0.22, -0.92, -0.30), "l_foot": (0.12, -0.46, 0.88),
}
POSE_STRAFE_R_18 = {
    **POSE_READY,
    "hips_yaw": -28, "spine_pitch": 16, "spine_roll": -4, "head_yaw": 26,
    "ru_leg": (-0.38, -0.78, 0.48), "rl_leg": (-0.20, -0.88, -0.42), "r_foot": (-0.12, -0.44, 0.89),
    "lu_leg": (0.14, -0.88, 0.46), "ll_leg": (0.08, -0.94, -0.32), "l_foot": (0.06, -0.36, 0.93),
}

def key_all_bones(arm, frame):
    arm.keyframe_insert(data_path='pose.bones["Hips"].location', frame=frame)
    for pb in arm.pose.bones:
        pb.keyframe_insert(data_path="rotation_quaternion", frame=frame)

def make_action(arm, name, keyframes):
    """keyframes = list of (frame_num, pose_dict)."""
    act = bpy.data.actions.new(name=name)
    if not arm.animation_data:
        arm.animation_data_create()
    arm.animation_data.action = act
    bpy.context.scene.render.fps = FPS
    for fr, pdict in keyframes:
        bpy.context.scene.frame_set(fr)
        apply_pose(arm, pdict)
        key_all_bones(arm, fr)
    # Set smooth overshoot-free AUTO_CLAMPED Bezier interpolation!
    for fc in act.fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = 'BEZIER'
            kp.handle_left_type = 'AUTO_CLAMPED'
            kp.handle_right_type = 'AUTO_CLAMPED'
        fc.update()
    return act

def build_and_export_anims():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath=os.path.join(EXT_DIR, "Anims", "Masculine_TPose.fbx"))
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)
    arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]

    clips = {
        "Anim_ReadyIdle": [(0, POSE_READY), (20, POSE_READY_BOB), (40, POSE_READY)],
        "Anim_SplitStep": [(0, POSE_READY), (5, POSE_SPLIT_STEP), (13, POSE_READY)],
        "Anim_ForehandOverhead": [(0, POSE_READY), (6, POSE_FH_PREP), (10, POSE_FH_ELBOW_LEAD), (13, POSE_FH_IMPACT), (21, POSE_FH_FOLLOW), (31, POSE_READY)],
        "Anim_JumpSmash": [(0, POSE_READY), (6, POSE_JS_CROUCH), (13, POSE_JS_APEX_PREP), (17, POSE_JS_APEX_STRIKE), (25, POSE_JS_LAND), (35, POSE_READY)],
        "Anim_ForehandDrive": [(0, POSE_READY), (6, POSE_FH_DRIVE_PREP), (11, POSE_FH_DRIVE_HIT), (19, POSE_READY)],
        "Anim_BackhandDrive": [(0, POSE_READY), (6, POSE_BH_PREP), (11, POSE_BH_HIT), (19, POSE_READY)],
        "Anim_BackhandClear": [(0, POSE_READY), (7, POSE_BH_CLEAR_PREP), (13, POSE_BH_CLEAR_HIT), (24, POSE_READY)],
        "Anim_DiveRescue": [(0, POSE_READY), (7, POSE_DIVE_RESCUE), (15, POSE_DIVE_RESCUE), (26, POSE_READY)],
        "Anim_ForehandNetDrop": [(0, POSE_READY), (9, POSE_NET_LUNGE_FH), (15, POSE_NET_LUNGE_FH), (26, POSE_READY)],
        "Anim_BackhandNetDrop": [(0, POSE_READY), (9, POSE_NET_LUNGE_BH), (15, POSE_NET_LUNGE_BH), (26, POSE_READY)],
        "Anim_UnderhandLift": [(0, POSE_READY), (8, POSE_LIFT_LOW), (13, POSE_LIFT_HIGH), (23, POSE_READY)],
        "Anim_ServeShort": [(0, POSE_SERVE_SHORT_PREP), (12, POSE_SERVE_SHORT_PREP), (18, POSE_SERVE_SHORT_PUSH), (28, POSE_READY)],
        "Anim_ServeHigh": [(0, POSE_SERVE_HIGH_PREP), (10, POSE_SERVE_HIGH_PREP), (17, POSE_SERVE_HIGH_FOLLOW), (28, POSE_READY)],
    }

    # Export each animation clip cleanly using NLA track baking in Blender 4.5
    for clip_name, kfs in clips.items():
        act = make_action(arm, clip_name, kfs)
        arm.animation_data.action = None
        for tr in list(arm.animation_data.nla_tracks):
            arm.animation_data.nla_tracks.remove(tr)
        tr = arm.animation_data.nla_tracks.new()
        tr.name = clip_name
        tr.strips.new(clip_name, int(act.frame_range[0]), act)

        bpy.context.scene.frame_start = kfs[0][0]
        bpy.context.scene.frame_end = kfs[-1][0]
        bpy.ops.object.select_all(action='DESELECT')
        arm.select_set(True)
        bpy.context.view_layer.objects.active = arm
        out_fbx = os.path.join(OUT_ANIMS, f"{clip_name}.fbx")
        bpy.ops.export_scene.fbx(
            filepath=out_fbx,
            use_selection=True,
            object_types={'ARMATURE'},
            bake_anim=True,
            bake_anim_use_all_actions=False,
            bake_anim_use_nla_strips=True,
            bake_anim_step=1.0,
            bake_anim_simplify_factor=0.0,
            add_leaf_bones=False,
            apply_scale_options='FBX_SCALE_ALL',
        )
        print("Exported", out_fbx)

    # Clear active action so manual pose evaluation renders each distinct pose cleanly
    if arm.animation_data:
        arm.animation_data_clear()

    # Now attach ProRacket.fbx to RightHand via ChildOf constraint and render 6 poses!
    bpy.ops.import_scene.fbx(filepath=os.path.join(MODELS_DIR, "ProRacket.fbx"))
    racket = bpy.data.objects["ProRacket"]
    con = racket.constraints.new('CHILD_OF')
    con.target = arm
    con.subtarget = "RightHand"
    con.inverse_matrix = Matrix.Identity(4)
    # In RightHand bone space (arm scale=0.01): +Y goes along palm/fingers, +Z is palm normal
    racket.location = (0.0, 4.5, 2.5)
    racket.rotation_euler = (math.radians(82), math.radians(0), math.radians(0))
    racket.scale = (100.0, 100.0, 100.0)

    # Bright studio lighting
    bpy.ops.object.light_add(type='SUN', location=(3, -4, 6))
    bpy.data.objects["Sun"].data.energy = 3.5
    bpy.ops.object.light_add(type='AREA', location=(-2, -3, 2.5))
    bpy.data.objects["Area"].data.energy = 120.0
    bpy.context.scene.world = bpy.data.worlds.new("World")
    bpy.context.scene.world.use_nodes = True
    bpy.context.scene.world.node_tree.nodes["Background"].inputs[0].default_value = (0.12, 0.16, 0.22, 1.0)

    bpy.ops.object.camera_add(location=(1.8, -2.9, 1.25), rotation=(math.radians(84), 0, math.radians(30)))
    bpy.context.scene.camera = bpy.data.objects["Camera"]
    bpy.context.scene.render.engine = 'BLENDER_EEVEE_NEXT'
    bpy.context.scene.render.resolution_x = 512
    bpy.context.scene.render.resolution_y = 512

    verify_poses = [
        ("ReadyIdle", POSE_READY),
        ("FH_Prep", POSE_FH_PREP),
        ("JumpSmash", POSE_JS_APEX_STRIKE),
        ("NetLunge", POSE_NET_LUNGE_FH),
        ("BH_Hit", POSE_BH_HIT),
        ("ServeShort", POSE_SERVE_SHORT_PREP),
    ]
    for pname, pdict in verify_poses:
        apply_pose(arm, pdict)
        bpy.context.scene.render.filepath = os.path.join(EXT_DIR, f"pose_{pname}.png")
        bpy.ops.render.render(write_still=True)

if __name__ == "__main__":
    build_and_export_anims()
