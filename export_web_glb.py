import os
import sys
import bpy

ROOT = r"d:\Linh tinh\BadmintonPro3D"
sys.path.append(ROOT)
import build_badminton_anims as bba

UNITY_MODELS = os.path.join(ROOT, "UnityAssets", "Models")
UNITY_ANIMS = os.path.join(ROOT, "UnityAssets", "Animations")
OUT_WEB = os.path.join(ROOT, "docs", "assets")
os.makedirs(OUT_WEB, exist_ok=True)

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

    for cname, kfs in biomech_clips.items():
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
