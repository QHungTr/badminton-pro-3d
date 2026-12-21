#if UNITY_EDITOR
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.Animations;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace BadmintonPro.Editor
{
    public static class BadmintonProjectSetup
    {
        private const string ScenePath = "Assets/Scenes/BadmintonPro.unity";
        private const string AcPath = "Assets/Animations/BadmintonPlayerAC.controller";
        private const string UpperMaskPath = "Assets/Animations/UpperBodyMask.mask";

        [MenuItem("BadmintonPro/1. Setup Full Project & Scene")]
        public static void SetupFullProject()
        {
            ConfigureModelsAndAvatars();
            ConfigureMaterialsAndTextures();
            var ac = BuildAnimatorController();
            BuildMainScene(ac);
            ConfigureAndroidPlayerSettings();
            AssetDatabase.SaveAssets();
            AssetDatabase.Refresh();
            Debug.Log("[BadmintonPro] Full Project & Scene Setup Complete!");
        }

        [MenuItem("BadmintonPro/2. Build Android APK")]
        public static void BuildAndroidAPK()
        {
            SetupFullProject();

            string apkOut = Path.GetFullPath(Path.Combine(Application.dataPath, "..", "..", "BadmintonPro3D.apk"));
            EditorUserBuildSettings.SwitchActiveBuildTarget(BuildTargetGroup.Android, BuildTarget.Android);

            var opts = new BuildPlayerOptions
            {
                scenes = new[] { ScenePath },
                locationPathName = apkOut,
                target = BuildTarget.Android,
                options = BuildOptions.None
            };

            BuildReport report = BuildPipeline.BuildPlayer(opts);
            if (report.summary.result == BuildResult.Succeeded)
            {
                Debug.Log($"[BadmintonPro] APK Build SUCCEEDED: {apkOut} ({report.summary.totalSize / (1024 * 1024)} MB)");
            }
            else
            {
                Debug.LogError($"[BadmintonPro] APK Build FAILED: {report.summary.result}");
                if (Application.isBatchMode) EditorApplication.Exit(1);
            }
        }

        private static void ConfigureModelsAndAvatars()
        {
            string[] athleteFiles = {
                "Assets/Models/Athlete_Male_Red.fbx",
                "Assets/Models/Athlete_Male_Blue.fbx",
                "Assets/Models/Athlete_Female_Gold.fbx",
                "Assets/Models/Athlete_Female_Teal.fbx"
            };

            Avatar masterAvatar = null;
            foreach (string path in athleteFiles)
            {
                var imp = AssetImporter.GetAtPath(path) as ModelImporter;
                if (imp == null) continue;
                imp.animationType = ModelImporterAnimationType.Human;
                imp.avatarSetup = ModelImporterAvatarSetup.CreateFromThisModel;
                imp.materialImportMode = ModelImporterMaterialImportMode.ImportViaMaterialDescription;
                imp.SaveAndReimport();
                if (masterAvatar == null)
                    masterAvatar = AssetDatabase.LoadAllAssetsAtPath(path).OfType<Avatar>().FirstOrDefault();
            }

            // Configure all animations to Humanoid using masterAvatar
            string[] animGuids = AssetDatabase.FindAssets("t:Model", new[] { "Assets/Animations" });
            foreach (string g in animGuids)
            {
                string path = AssetDatabase.GUIDToAssetPath(g);
                var imp = AssetImporter.GetAtPath(path) as ModelImporter;
                if (imp == null) continue;
                imp.animationType = ModelImporterAnimationType.Human;
                if (masterAvatar != null)
                {
                    imp.avatarSetup = ModelImporterAvatarSetup.CopyFromOther;
                    imp.sourceAvatar = masterAvatar;
                }

                bool shouldLoop = path.Contains("Idle") || path.Contains("Run") || path.Contains("Strafe");
                float impactRatio = -1f;
                if (path.Contains("ForehandOverhead")) impactRatio = 0.45f;
                else if (path.Contains("JumpSmash")) impactRatio = 0.51f;
                else if (path.Contains("ForehandDrive") || path.Contains("BackhandDrive")) impactRatio = 0.55f;
                else if (path.Contains("BackhandClear")) impactRatio = 0.54f;
                else if (path.Contains("DiveRescue")) impactRatio = 0.27f;
                else if (path.Contains("ForehandNetDrop") || path.Contains("BackhandNetDrop")) impactRatio = 0.32f;
                else if (path.Contains("UnderhandLift")) impactRatio = 0.54f;
                else if (path.Contains("ServeShort")) impactRatio = 0.60f;
                else if (path.Contains("ServeHigh")) impactRatio = 0.52f;

                var clips = imp.defaultClipAnimations;
                if (clips != null && clips.Length > 0)
                {
                    for (int i = 0; i < clips.Length; i++)
                    {
                        clips[i].loopTime = shouldLoop;
                        clips[i].lockRootRotation = true;
                        clips[i].lockRootHeightY = true;
                        clips[i].lockRootPositionXZ = true;
                        clips[i].keepOriginalOrientation = true;
                        clips[i].keepOriginalPositionXZ = false;
                        clips[i].keepOriginalPositionY = false;
                        clips[i].heightFromFeet = true; // Plant feet cleanly on court floor y = 0!
                        if (impactRatio > 0f)
                        {
                            clips[i].events = new[]
                            {
                                new AnimationEvent
                                {
                                    functionName = "OnRacketHitBall",
                                    time = impactRatio
                                }
                            };
                        }
                    }
                    imp.clipAnimations = clips;
                }
                imp.SaveAndReimport();
            }
        }

        private static void ConfigureMaterialsAndTextures()
        {
            string[] extractPaths = { "Assets/Models/BadmintonArena.fbx", "Assets/Models/ProRacket.fbx" };
            foreach (string ep in extractPaths)
            {
                var imp = AssetImporter.GetAtPath(ep) as ModelImporter;
                if (imp != null)
                {
                    imp.ExtractTextures("Assets/Textures");
                    imp.materialLocation = ModelImporterMaterialLocation.External;
                    imp.SaveAndReimport();
                }
            }

            // Ensure transparent alpha textures have alphaIsTransparency enabled
            string[] alphaTexPaths = { "Assets/Textures/net_mesh.png", "Assets/Textures/racket_strings.png" };
            foreach (string tp in alphaTexPaths)
            {
                var texImp = AssetImporter.GetAtPath(tp) as TextureImporter;
                if (texImp != null)
                {
                    texImp.alphaIsTransparency = true;
                    texImp.SaveAndReimport();
                }
            }

            // Remap or patch Arena materials cleanly for URP
            Shader urpLit = Shader.Find("Universal Render Pipeline/Lit");
            if (urpLit != null)
            {
                string[] matGuids = AssetDatabase.FindAssets("t:Material", new[] { "Assets/Models", "Assets/Materials" });
                foreach (string g in matGuids)
                {
                    string mp = AssetDatabase.GUIDToAssetPath(g);
                    var m = AssetDatabase.LoadAssetAtPath<Material>(mp);
                    if (m == null) continue;
                    if (m.name.Contains("CourtSurface"))
                    {
                        m.shader = urpLit;
                        m.mainTexture = AssetDatabase.LoadAssetAtPath<Texture2D>("Assets/Textures/court_albedo.png");
                        m.color = new Color(0.64f, 0.85f, 0.78f, 1f);
                        m.SetFloat("_Smoothness", 0.25f);
                    }
                    else if (m.name.Contains("ArenaWall"))
                    {
                        m.shader = urpLit;
                        m.color = new Color(0.06f, 0.05f, 0.14f, 1f);
                        m.SetFloat("_Smoothness", 0.05f);
                    }
                    else if (m.name.Contains("BadmintonNet"))
                    {
                        m.shader = urpLit;
                        m.mainTexture = AssetDatabase.LoadAssetAtPath<Texture2D>("Assets/Textures/net_mesh.png");
                        m.SetFloat("_AlphaClip", 1f);
                        m.EnableKeyword("_ALPHATEST_ON");
                        m.SetFloat("_Cutoff", 0.2f);
                        m.SetFloat("_Cull", 0f);
                        m.SetOverrideTag("RenderType", "TransparentCutout");
                        m.renderQueue = 2450;
                    }
                    else if (m.name.Contains("NetTopTape"))
                    {
                        m.shader = urpLit;
                        m.color = new Color(0.96f, 0.97f, 0.99f, 1f);
                        m.SetFloat("_Cull", 0f);
                    }
                    else if (m.name.Contains("AdBoardLED"))
                    {
                        m.shader = urpLit;
                        var adTex = AssetDatabase.LoadAssetAtPath<Texture2D>("Assets/Textures/adboard_tex.png");
                        m.mainTexture = adTex;
                        m.EnableKeyword("_EMISSION");
                        m.SetTexture("_EmissionMap", adTex);
                        m.SetColor("_EmissionColor", Color.white * 1.35f);
                    }
                    else if (m.name.Contains("StadiumCrowd"))
                    {
                        m.shader = urpLit;
                        var crowdTex = AssetDatabase.LoadAssetAtPath<Texture2D>("Assets/Textures/stadium_crowd.png");
                        if (crowdTex != null) m.mainTexture = crowdTex;
                        m.color = new Color(0.28f, 0.25f, 0.40f, 1f);
                        m.SetFloat("_Smoothness", 0.08f);
                    }
                    else if (m.name.Contains("FloodlightLamp"))
                    {
                        m.shader = urpLit;
                        m.color = new Color(0.98f, 0.99f, 1f, 1f);
                        m.EnableKeyword("_EMISSION");
                        m.SetColor("_EmissionColor", new Color(0.95f, 0.98f, 1f) * 2.2f);
                    }
                    else if (m.name.Contains("RacketStrings"))
                    {
                        m.shader = urpLit;
                        var strTex = AssetDatabase.LoadAssetAtPath<Texture2D>("Assets/Textures/racket_strings.png");
                        if (strTex != null) m.mainTexture = strTex;
                        m.SetFloat("_AlphaClip", 1f);
                        m.EnableKeyword("_ALPHATEST_ON");
                        m.SetFloat("_Cutoff", 0.22f);
                        m.SetFloat("_Cull", 0f);
                        m.SetOverrideTag("RenderType", "TransparentCutout");
                        m.renderQueue = 2450;
                    }
                    else if (m.name.Contains("Skin") || m.name.Contains("Head") || m.name.Contains("Body") || m.name.Contains("Wolf3D") || m.name.Contains("Avatar"))
                    {
                        // Fix waxy/plastic face look: URP Lit with low Smoothness (0.28) for natural matte skin!
                        m.shader = urpLit;
                        m.SetFloat("_Smoothness", 0.28f);
                        m.SetFloat("_Metallic", 0.0f);
                    }
                    EditorUtility.SetDirty(m);
                }
            }
        }

        private static AnimationClip LoadClip(string fbxPath)
        {
            return AssetDatabase.LoadAllAssetsAtPath(fbxPath).OfType<AnimationClip>()
                .FirstOrDefault(c => !c.name.StartsWith("__preview__"));
        }

        private static AnimatorController BuildAnimatorController()
        {
            if (File.Exists(AcPath)) AssetDatabase.DeleteAsset(AcPath);
            var ac = AnimatorController.CreateAnimatorControllerAtPath(AcPath);

            ac.AddParameter("LocomotionX", AnimatorControllerParameterType.Float);
            ac.AddParameter("LocomotionZ", AnimatorControllerParameterType.Float);
            ac.AddParameter("Speed", AnimatorControllerParameterType.Float);

            string[] triggers = {
                "TrigSplitStep", "TrigOverhead", "TrigJumpSmash",
                "TrigFHDrive", "TrigBHDrive", "TrigBHClear",
                "TrigFHNet", "TrigBHNet", "TrigLift", "TrigDiveRescue",
                "TrigServeShort", "TrigServeHigh",
                "TrigCelebrate", "TrigFrustrated"
            };
            foreach (string t in triggers)
                ac.AddParameter(t, AnimatorControllerParameterType.Trigger);

            // Base Layer (Layer 0): Legs & Full-Body Footwork (2D Freeform BlendTree + Jump/Dive/SplitStep)
            var baseSm = ac.layers[0].stateMachine;
            var locoState = baseSm.AddState("Locomotion");
            var bt = new BlendTree
            {
                name = "BadmintonFootwork",
                blendType = BlendTreeType.FreeformDirectional2D,
                blendParameter = "LocomotionX",
                blendParameterY = "LocomotionZ"
            };
            AssetDatabase.AddObjectToAsset(bt, ac);

            var readyClip = LoadClip("Assets/Animations/Anim_ReadyIdle.fbx") ?? LoadClip("Assets/Animations/M_Standing_Idle_001.fbx");
            var runFwd = LoadClip("Assets/Animations/M_Run_001.fbx") ?? readyClip;
            var runBack = LoadClip("Assets/Animations/M_Run_Backwards_002.fbx") ?? runFwd;
            var runL = LoadClip("Assets/Animations/M_Run_Strafe_Left_002.fbx") ?? runFwd;
            var runR = LoadClip("Assets/Animations/M_Run_Strafe_Right_002.fbx") ?? runFwd;

            bt.AddChild(readyClip, new Vector2(0f, 0f));
            bt.AddChild(runFwd, new Vector2(0f, 1f));
            bt.AddChild(runBack, new Vector2(0f, -1f));
            bt.AddChild(runL, new Vector2(-1f, 0f));
            bt.AddChild(runR, new Vector2(1f, 0f));
            locoState.motion = bt;
            baseSm.defaultState = locoState;

            void AddStateOn(AnimatorStateMachine sm, AnimatorState returnState, string stateName, string trigName, string fbxPath, float speed = 1.25f)
            {
                var clip = LoadClip(fbxPath) ?? readyClip;
                var st = sm.AddState(stateName);
                st.motion = clip;
                st.speed = speed;
                var tIn = sm.AddAnyStateTransition(st);
                tIn.AddCondition(AnimatorConditionMode.If, 0, trigName);
                tIn.duration = 0.05f;
                tIn.hasExitTime = false;
                var tOut = st.AddTransition(returnState);
                tOut.hasExitTime = true;
                tOut.exitTime = 0.88f;
                tOut.duration = 0.12f;
            }

            // Full-body airborne/lunge/expression states on Base Layer (crisp 1.45x badminton tempo!)
            AddStateOn(baseSm, locoState, "SplitStep",   "TrigSplitStep",  "Assets/Animations/Anim_SplitStep.fbx", 1.38f);
            AddStateOn(baseSm, locoState, "JumpSmash",   "TrigJumpSmash",  "Assets/Animations/Anim_JumpSmash.fbx", 1.48f);
            AddStateOn(baseSm, locoState, "DiveRescue",  "TrigDiveRescue", "Assets/Animations/Anim_DiveRescue.fbx", 1.38f);
            AddStateOn(baseSm, locoState, "Celebrate",   "TrigCelebrate",  "Assets/Animations/M_Standing_Expressions_001.fbx", 1.0f);
            AddStateOn(baseSm, locoState, "Frustrated",  "TrigFrustrated", "Assets/Animations/M_Standing_Expressions_010.fbx", 1.0f);

            // Upper Body AvatarMask Layer (Layer 1): Waist-Up + Head + Both Arms + Hands ONLY!
            // Enables simultaneous running/strafing on Base Layer + racket swings on UpperBody Layer (zero foot sliding!)
            var mask = new AvatarMask();
            mask.SetHumanoidBodyPartActive(AvatarMaskBodyPart.Root, false);
            mask.SetHumanoidBodyPartActive(AvatarMaskBodyPart.LeftLeg, false);
            mask.SetHumanoidBodyPartActive(AvatarMaskBodyPart.RightLeg, false);
            mask.SetHumanoidBodyPartActive(AvatarMaskBodyPart.LeftFootIK, false);
            mask.SetHumanoidBodyPartActive(AvatarMaskBodyPart.RightFootIK, false);
            mask.SetHumanoidBodyPartActive(AvatarMaskBodyPart.Body, true);
            mask.SetHumanoidBodyPartActive(AvatarMaskBodyPart.Head, true);
            mask.SetHumanoidBodyPartActive(AvatarMaskBodyPart.LeftArm, true);
            mask.SetHumanoidBodyPartActive(AvatarMaskBodyPart.RightArm, true);
            mask.SetHumanoidBodyPartActive(AvatarMaskBodyPart.LeftFingers, true);
            mask.SetHumanoidBodyPartActive(AvatarMaskBodyPart.RightFingers, true);
            AssetDatabase.CreateAsset(mask, UpperMaskPath);

            ac.AddLayer("UpperBodyStrokes");
            var layers = ac.layers;
            layers[0].iKPass = true;
            layers[1].avatarMask = mask;
            layers[1].defaultWeight = 1.0f;
            layers[1].iKPass = true; // Enables OnAnimatorIK right-hand shuttle tracking!
            var ubSm = layers[1].stateMachine;
            var ubReady = ubSm.AddState("UpperReady");
            ubReady.motion = readyClip;
            ubSm.defaultState = ubReady;

            // All racket strokes run at snappy badminton speed (1.42x - 1.55x) on UpperBodyStrokes layer!
            AddStateOn(ubSm, ubReady, "ForehandOverhead", "TrigOverhead",   "Assets/Animations/Anim_ForehandOverhead.fbx", 1.52f);
            AddStateOn(ubSm, ubReady, "ForehandDrive",    "TrigFHDrive",    "Assets/Animations/Anim_ForehandDrive.fbx", 1.55f);
            AddStateOn(ubSm, ubReady, "BackhandDrive",    "TrigBHDrive",    "Assets/Animations/Anim_BackhandDrive.fbx", 1.52f);
            AddStateOn(ubSm, ubReady, "BackhandClear",    "TrigBHClear",    "Assets/Animations/Anim_BackhandClear.fbx", 1.48f);
            AddStateOn(ubSm, ubReady, "ForehandNetDrop",  "TrigFHNet",      "Assets/Animations/Anim_ForehandNetDrop.fbx", 1.45f);
            AddStateOn(ubSm, ubReady, "BackhandNetDrop",  "TrigBHNet",      "Assets/Animations/Anim_BackhandNetDrop.fbx", 1.45f);
            AddStateOn(ubSm, ubReady, "UnderhandLift",    "TrigLift",       "Assets/Animations/Anim_UnderhandLift.fbx", 1.42f);
            AddStateOn(ubSm, ubReady, "ServeShort",       "TrigServeShort", "Assets/Animations/Anim_ServeShort.fbx", 1.32f);
            AddStateOn(ubSm, ubReady, "ServeHigh",        "TrigServeHigh",  "Assets/Animations/Anim_ServeHigh.fbx", 1.32f);

            ac.layers = layers;

            EditorUtility.SetDirty(ac);
            return ac;
        }

        private static void BuildMainScene(AnimatorController ac)
        {
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);

            // 1. Arena + 3D Chair Umpire, Service Judge, Line Judges & Seated Stadium Spectators!
            var arenaPrefab = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/Models/BadmintonArena.fbx");
            if (arenaPrefab != null)
            {
                var arena = (GameObject)PrefabUtility.InstantiatePrefab(arenaPrefab);
                arena.name = "BadmintonArena";
                arena.transform.position = Vector3.zero;
            }
            BuildStadiumOfficialsAndCrowd();

            // 2. Dark Theater BWF Arena Lighting (Dim ambiance + focused court spotlights so WHITE shuttlecock pops!)
            var sunGo = new GameObject("ArenaMainLight");
            var sun = sunGo.AddComponent<Light>();
            sun.type = LightType.Directional;
            sun.intensity = 1.38f;
            sun.color = new Color(1f, 0.98f, 0.94f);
            sun.shadows = LightShadows.Soft;
            sunGo.transform.rotation = Quaternion.Euler(54f, -25f, 0f);

            var fillGo = new GameObject("ArenaFillLight");
            var fill = fillGo.AddComponent<Light>();
            fill.type = LightType.Directional;
            fill.intensity = 0.35f;
            fill.color = new Color(0.62f, 0.78f, 1f);
            fillGo.transform.rotation = Quaternion.Euler(35f, 155f, 0f);

            // Warm Rim/Face Sculpting Light so character faces have realistic depth (never flat/wax!)
            var warmRimGo = new GameObject("ArenaWarmRimLight");
            var warmRim = warmRimGo.AddComponent<Light>();
            warmRim.type = LightType.Directional;
            warmRim.intensity = 0.56f;
            warmRim.color = new Color(1.0f, 0.88f, 0.75f);
            warmRimGo.transform.rotation = Quaternion.Euler(24f, -38f, 0f);

            // Slightly warmer dark theater ambient so faces stay natural while shuttle pops!
            RenderSettings.ambientMode = AmbientMode.Flat;
            RenderSettings.ambientLight = new Color(0.18f, 0.17f, 0.22f);

            // 3. Camera (Full-court BWF Broadcast POV!)
            var camGo = new GameObject("Main Camera");
            camGo.tag = "MainCamera";
            var cam = camGo.AddComponent<Camera>();
            cam.fieldOfView = 45f;
            cam.backgroundColor = new Color(0.03f, 0.02f, 0.08f);
            cam.clearFlags = CameraClearFlags.SolidColor;
            camGo.AddComponent<AudioListener>();
            camGo.AddComponent<UniversalAdditionalCameraData>();
            var camCtrl = camGo.AddComponent<CameraController>();
            camGo.transform.position = new Vector3(0f, 6.8f, -13.6f);
            camGo.transform.LookAt(new Vector3(0f, 0.75f, -0.55f));

            // 4. High-Visibility Luminous Snow-White Shuttlecock
            var shuttleGo = new GameObject("Shuttlecock");
            var shuttlePhys = shuttleGo.AddComponent<ShuttlePhysics>();
            var shuttleVisualPrefab = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/Models/ProShuttlecock.fbx");
            if (shuttleVisualPrefab != null)
            {
                var sv = (GameObject)PrefabUtility.InstantiatePrefab(shuttleVisualPrefab);
                sv.transform.SetParent(shuttleGo.transform, false);
                sv.transform.localScale = Vector3.one * 1.65f;
                shuttlePhys.ShuttleVisual = sv.transform;
            }
            var trail = shuttleGo.AddComponent<TrailRenderer>();
            trail.time = 0.22f;
            trail.startWidth = 0.075f;
            trail.endWidth = 0.005f;
            trail.material = new Material(Shader.Find("Sprites/Default"));
            shuttlePhys.FeatherTrail = trail;

            var shadowGo = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
            shadowGo.name = "ShuttleShadowBlob";
            Object.DestroyImmediate(shadowGo.GetComponent<Collider>());
            shadowGo.transform.localScale = new Vector3(0.28f, 0.004f, 0.28f);
            var shMat = new Material(Shader.Find("Universal Render Pipeline/Unlit"));
            shMat.color = new Color(0.21f, 0.96f, 0.78f, 0.85f); // Crisp glowing Ring 1 at current shuttle (X, Z)!
            shadowGo.GetComponent<Renderer>().sharedMaterial = shMat;
            shuttlePhys.ShadowBlob = shadowGo.transform;

            // 5. Reticles & Markers
            GameObject MakeRing(string name, Color col, float scale)
            {
                var g = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
                g.name = name;
                Object.DestroyImmediate(g.GetComponent<Collider>());
                g.transform.localScale = new Vector3(scale, 0.004f, scale);
                var m = new Material(Shader.Find("Universal Render Pipeline/Unlit"));
                m.color = col;
                g.GetComponent<Renderer>().sharedMaterial = m;
                return g;
            }
            var aimRet = MakeRing("AimReticle", new Color(0.2f, 0.95f, 0.78f, 0.65f), 0.55f);
            var impMark = MakeRing("ImpactMarker", new Color(1f, 0.3f, 0.2f, 0.9f), 0.32f);
            var trainRing = MakeRing("TrainingTargetRing", new Color(1f, 0.85f, 0.1f, 0.8f), 1.35f);
            var landOuter = MakeRing("LandingRingOuter", new Color(1f, 0.84f, 0.32f, 0.9f), 1.08f);
            var landInner = MakeRing("LandingRingInner", new Color(1f, 1f, 1f, 0.95f), 0.55f);

            var shockGo = GameObject.CreatePrimitive(PrimitiveType.Sphere);
            shockGo.name = "HitShockwave";
            Object.DestroyImmediate(shockGo.GetComponent<Collider>());
            var shockMat = new Material(Shader.Find("Universal Render Pipeline/Unlit"));
            shockMat.color = new Color(1f, 0.72f, 0.22f, 0.85f);
            shockGo.GetComponent<Renderer>().sharedMaterial = shockMat;
            shockGo.SetActive(false);

            // 6. AudioManager
            var audioGo = new GameObject("AudioManager");
            var am = audioGo.AddComponent<AudioManager>();
            am.jumpSmashClip = AssetDatabase.LoadAssetAtPath<AudioClip>("Assets/Audio/sfx_jumpsmash.wav");
            am.smashClip = AssetDatabase.LoadAssetAtPath<AudioClip>("Assets/Audio/sfx_smash.wav");
            am.driveClip = AssetDatabase.LoadAssetAtPath<AudioClip>("Assets/Audio/sfx_drive.wav");
            am.clearClip = AssetDatabase.LoadAssetAtPath<AudioClip>("Assets/Audio/sfx_clear.wav");
            am.backhandClip = AssetDatabase.LoadAssetAtPath<AudioClip>("Assets/Audio/sfx_backhand.wav");
            am.dropClip = AssetDatabase.LoadAssetAtPath<AudioClip>("Assets/Audio/sfx_drop.wav");
            am.netHitClip = AssetDatabase.LoadAssetAtPath<AudioClip>("Assets/Audio/sfx_net_hit.wav");
            am.shoeSqueakClip = AssetDatabase.LoadAssetAtPath<AudioClip>("Assets/Audio/sfx_shoe_squeak.wav");
            am.crowdCheerClip = AssetDatabase.LoadAssetAtPath<AudioClip>("Assets/Audio/sfx_crowd_cheer.wav");
            am.arenaAmbienceClip = AssetDatabase.LoadAssetAtPath<AudioClip>("Assets/Audio/amb_arena_hum.wav");
            am.pointWinClip = AssetDatabase.LoadAssetAtPath<AudioClip>("Assets/Audio/sfx_point_win.wav");
            am.pointLoseClip = AssetDatabase.LoadAssetAtPath<AudioClip>("Assets/Audio/sfx_point_lose.wav");
            am.uiClickClip = AssetDatabase.LoadAssetAtPath<AudioClip>("Assets/Audio/sfx_ui_click.wav");

            // 7. MatchManager & HUD
            var gameGo = new GameObject("GameController");
            var mm = gameGo.AddComponent<MatchManager>();
            mm.Shuttle = shuttlePhys;
            mm.CamCtrl = camCtrl;
            mm.AimReticle = aimRet.transform;
            mm.ImpactMarker = impMark.transform;
            mm.TrainingTargetRing = trainRing.transform;
            mm.LandingRingOuter = landOuter.transform;
            mm.LandingRingInner = landInner.transform;
            mm.HitShockwave = shockGo.transform;
            mm.RacketPrefab = AssetDatabase.LoadAssetAtPath<GameObject>("Assets/Models/ProRacket.fbx");
            mm.PlayerAnimController = ac;
            mm.AthletePrefabs = new[] {
                AssetDatabase.LoadAssetAtPath<GameObject>("Assets/Models/Athlete_Male_Red.fbx"),
                AssetDatabase.LoadAssetAtPath<GameObject>("Assets/Models/Athlete_Male_Blue.fbx"),
                AssetDatabase.LoadAssetAtPath<GameObject>("Assets/Models/Athlete_Female_Gold.fbx"),
                AssetDatabase.LoadAssetAtPath<GameObject>("Assets/Models/Athlete_Female_Teal.fbx")
            };

            var hud = gameGo.AddComponent<BadmintonHUD>();
            hud.Match = mm;
            hud.CamCtrl = camCtrl;

            EditorSceneManager.SaveScene(scene, ScenePath);
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };
        }

        private static void BuildStadiumOfficialsAndCrowd()
        {
            var urpLit = Shader.Find("Universal Render Pipeline/Lit") ?? Shader.Find("Standard");
            Material MakeMat(Color c)
            {
                var m = new Material(urpLit);
                m.color = c;
                if (m.HasProperty("_Smoothness")) m.SetFloat("_Smoothness", 0.22f);
                return m;
            }

            var root = new GameObject("StadiumOfficialsAndCrowd");
            var skinMat = MakeMat(new Color(0.90f, 0.72f, 0.58f));
            var pantsMat = MakeMat(new Color(0.10f, 0.12f, 0.17f));
            var shirtMat = MakeMat(new Color(0.95f, 0.96f, 0.98f));
            var hairMat = MakeMat(new Color(0.12f, 0.10f, 0.08f));

            void SpawnOfficial(string name, Vector3 seatPos, float rotY, Color blazerCol, Color tieCol)
            {
                var g = new GameObject(name);
                g.transform.SetParent(root.transform, false);
                g.transform.position = seatPos;
                g.transform.rotation = Quaternion.Euler(0f, rotY, 0f);
                var blazerMat = MakeMat(blazerCol);
                var tieMat = MakeMat(tieCol);

                void Part(PrimitiveType pt, Vector3 lp, Vector3 ls, Material mat, Vector3? lr = null)
                {
                    var o = GameObject.CreatePrimitive(pt);
                    Object.DestroyImmediate(o.GetComponent<Collider>());
                    o.transform.SetParent(g.transform, false);
                    o.transform.localPosition = lp;
                    o.transform.localScale = ls;
                    if (lr.HasValue) o.transform.localRotation = Quaternion.Euler(lr.Value);
                    o.GetComponent<Renderer>().sharedMaterial = mat;
                }

                Part(PrimitiveType.Cube, new Vector3(0f, 0.08f, 0.12f), new Vector3(0.38f, 0.14f, 0.42f), pantsMat);
                Part(PrimitiveType.Cube, new Vector3(0f, -0.18f, 0.28f), new Vector3(0.36f, 0.44f, 0.14f), pantsMat);
                Part(PrimitiveType.Cube, new Vector3(0f, 0.38f, -0.02f), new Vector3(0.42f, 0.50f, 0.24f), blazerMat);
                Part(PrimitiveType.Cube, new Vector3(0f, 0.44f, -0.01f), new Vector3(0.14f, 0.34f, 0.255f), shirtMat);
                Part(PrimitiveType.Cube, new Vector3(0f, 0.40f, -0.005f), new Vector3(0.045f, 0.26f, 0.265f), tieMat);
                Part(PrimitiveType.Sphere, new Vector3(0f, 0.72f, 0f), new Vector3(0.24f, 0.25f, 0.24f), skinMat);
                Part(PrimitiveType.Sphere, new Vector3(0f, 0.77f, -0.02f), new Vector3(0.25f, 0.15f, 0.25f), hairMat);
            }

            // Chair Umpire, Service Judge & 2 Baseline Line Judges
            SpawnOfficial("ChairUmpire", new Vector3(3.85f, 1.93f, 0f), -90f, new Color(0.09f, 0.14f, 0.24f), new Color(0.85f, 0.15f, 0.15f));
            SpawnOfficial("ServiceJudge", new Vector3(-3.85f, 0.58f, 0f), 90f, new Color(0.11f, 0.17f, 0.28f), new Color(0.21f, 0.96f, 0.78f));
            SpawnOfficial("LineJudge_L", new Vector3(-2.9f, 0.45f, 7.65f), 180f, new Color(0.12f, 0.16f, 0.24f), new Color(1f, 0.84f, 0.35f));
            SpawnOfficial("LineJudge_R", new Vector3(2.9f, 0.45f, 7.65f), 180f, new Color(0.12f, 0.16f, 0.24f), new Color(1f, 0.84f, 0.35f));

            // 130+ Seated 3D Spectators across Side & Far Stands (GPU-instanced shared materials!)
            Color[] palette = {
                new Color(0.82f, 0.16f, 0.16f), new Color(0.16f, 0.38f, 0.86f), new Color(0.08f, 0.62f, 0.88f),
                new Color(0.90f, 0.60f, 0.10f), new Color(0.08f, 0.68f, 0.46f), new Color(0.82f, 0.86f, 0.92f)
            };
            Material[] bodyMats = palette.Select(c => { var m = MakeMat(c); m.enableInstancing = true; return m; }).ToArray();
            skinMat.enableInstancing = true;

            int idx = 0;
            void AddSpectator(Vector3 pos, float rotY)
            {
                var body = GameObject.CreatePrimitive(PrimitiveType.Cube);
                Object.DestroyImmediate(body.GetComponent<Collider>());
                body.transform.SetParent(root.transform, false);
                body.transform.position = pos;
                body.transform.rotation = Quaternion.Euler(0f, rotY, 0f);
                body.transform.localScale = new Vector3(0.42f, 0.52f, 0.26f);
                body.GetComponent<Renderer>().sharedMaterial = bodyMats[idx % bodyMats.Length];
                body.isStatic = true;

                var head = GameObject.CreatePrimitive(PrimitiveType.Sphere);
                Object.DestroyImmediate(head.GetComponent<Collider>());
                head.transform.SetParent(root.transform, false);
                head.transform.position = pos + new Vector3(0f, 0.39f, 0f);
                head.transform.localScale = Vector3.one * 0.25f;
                head.GetComponent<Renderer>().sharedMaterial = skinMat;
                head.isStatic = true;
                idx++;
            }

            for (int side = -1; side <= 1; side += 2)
                for (int row = 0; row < 4; row++)
                    for (float z = -8.0f; z <= 9.0f; z += 1.45f)
                        AddSpectator(new Vector3(side * (8.05f + row * 0.72f), 0.78f + row * 0.88f, z), side < 0 ? 90f : -90f);

            for (int row = 0; row < 3; row++)
                for (float x = -8.4f; x <= 8.4f; x += 1.25f)
                    AddSpectator(new Vector3(x, 0.70f + row * 0.82f, 11.6f + row * 0.88f), 180f);
        }

        private static void ConfigureAndroidPlayerSettings()
        {
            PlayerSettings.companyName = "BadmintonProStudio";
            PlayerSettings.productName = "Badminton Pro 3D";
            PlayerSettings.SetApplicationIdentifier(UnityEditor.Build.NamedBuildTarget.Android, "com.badmintonpro.vn3d");
            PlayerSettings.defaultInterfaceOrientation = UIOrientation.AutoRotation;
            PlayerSettings.allowedAutorotateToLandscapeLeft = true;
            PlayerSettings.allowedAutorotateToLandscapeRight = true;
            PlayerSettings.allowedAutorotateToPortrait = true;
            PlayerSettings.allowedAutorotateToPortraitUpsideDown = false;
            PlayerSettings.Android.renderOutsideSafeArea = true;
            PlayerSettings.SetScriptingBackend(UnityEditor.Build.NamedBuildTarget.Android, ScriptingImplementation.IL2CPP);
            PlayerSettings.Android.targetArchitectures = AndroidArchitecture.ARM64 | AndroidArchitecture.X86_64;
            PlayerSettings.Android.minSdkVersion = AndroidSdkVersions.AndroidApiLevel24;
            PlayerSettings.Android.targetSdkVersion = AndroidSdkVersions.AndroidApiLevel35;

            var mobileRP = AssetDatabase.LoadAssetAtPath<RenderPipelineAsset>("Assets/Settings/Mobile_RPAsset.asset");
            if (mobileRP != null)
                GraphicsSettings.defaultRenderPipeline = mobileRP;
        }
    }
}
#endif
