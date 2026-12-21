using System.Collections;
using UnityEngine;

namespace BadmintonPro
{
    public class BadmintonPlayerController : MonoBehaviour
    {
        [Header("Identity & Team")]
        public int TeamSide = -1; // -1 = Near/Player side (Z < 0), +1 = Far/Opponent side (Z > 0)
        public bool IsHumanControlled = true;
        public bool IsDoublesPartner = false;

        [Header("Stats")]
        public PlayerAttributes Attributes = PlayerAttributes.Default;
        public float Stamina = 100f;

        [Header("References")]
        public Animator Anim;
        public Transform RacketMount;
        public GameObject RacketPrefab;
        public TrailRenderer RacketSwingTrail;
        public ShuttlePhysics Shuttle;

        [Header("Movement & Reach")]
        public float Acceleration = 15f;
        public float GripFactor = 14f;
        public float HitReachRadius = 1.85f;
        public float HitReachHeight = 3.25f;

        // Runtime state
        public Vector3 Velocity { get; private set; }
        public bool IsJumping { get; private set; }
        public bool IsSwinging { get; private set; }
        public float SwingCooldown { get; private set; }
        public bool LastStrokeWasBackhand { get; private set; }
        public bool LastStrokeWasJumpSmash { get; private set; }
        public bool LastStrokeWasDive { get; private set; }
        public float LastSweetSpot { get; private set; } = 1f;
        public bool HasPendingStroke => _pendingStroke.active;
        public float StaminaRatio => Stamina / Mathf.Max(1f, Attributes.maxStamina);
        public event System.Action<ShotType, Vector3, bool, bool, bool> OnHitImpact; // shot, impactPos, isJumpSmash, isBackhand, isDive

        private struct PendingStroke
        {
            public bool active;
            public ShotType shot;
            public Vector3 target;
            public float powerMul;
            public float fallbackTimer;
            public bool isJumpSmash;
            public bool isBackhand;
            public bool isDive;
            public bool isServe;
        }
        private PendingStroke _pendingStroke;
        private bool _isFullBodyOverride;
        private float _fullBodyTimer;
        private float _ikTimer;
        private Vector3 _ikTargetWorld;
        private Transform _rightShoulder;

        private Vector3 _moveInput;
        private Vector3 _lungeVel;
        private float _lungeTimer;
        private float _verticalY;
        private float _verticalVel;
        private float _baseY;
        private float _footOffsetY = 0.96f;
        private float _swingTrailTimer;
        private Transform _headBone;
        private Transform _spineBone;
        private Transform _rightHandBone;
        private Transform _racketSocket;
        private Transform _racketHolder;
        private Transform _racketInstance;
        private Transform _sweetSpotNode;
        private readonly System.Collections.Generic.List<Transform> _fingerBones = new System.Collections.Generic.List<Transform>(12);
        private Transform _thumbBone;
        private Quaternion _targetGripRot;
        private Vector3 _prevDir;
        private float _targetBodyYawOffset;
        private float _targetSpineTwistY;

        // Procedural Badminton Wrist Snap (24-34 deg in LateUpdate right at contact!)
        private float _wristSnapTimer;
        private float _wristSnapDeg;
        private bool _wristSnapBackhand;

        // Facial Expressions (BlendShapes: Auto-Blink every 3-4s + Focus brow + Mouth breath!)
        private SkinnedMeshRenderer[] _faceRenderers;
        private float _blinkCooldown = 2.5f;
        private float _blinkPhase;

        // Anatomically calibrated palm-socket shaft-axis grip rolls (Forehand V-Grip <-> Backhand Thumb Grip +55 deg!)
        private static readonly Quaternion GripReady    = Quaternion.Euler(0f, -6f, 0f);
        private static readonly Quaternion GripForehand = Quaternion.Euler(-3f, -10f, 0f);
        private static readonly Quaternion GripBackhand = Quaternion.Euler(6f, 55f, 0f);
        private static readonly Quaternion GripServe    = Quaternion.Euler(12f, 45f, 0f);

        private static readonly int HashLocX = Animator.StringToHash("LocomotionX");
        private static readonly int HashLocZ = Animator.StringToHash("LocomotionZ");
        private static readonly int HashSpeed = Animator.StringToHash("Speed");

        private void Awake()
        {
            _baseY = transform.position.y;
            if (Anim == null) Anim = GetComponentInChildren<Animator>();
        }

        private void Start()
        {
            Stamina = Attributes.maxStamina;
            AttachRacketIfNeeded();
            EnsureHitboxTrigger();
            PolishFaceAndAccessories();
            if (Anim != null && Anim.isHuman)
            {
                _headBone = Anim.GetBoneTransform(HumanBodyBones.Head);
                _spineBone = Anim.GetBoneTransform(HumanBodyBones.Chest) ?? Anim.GetBoneTransform(HumanBodyBones.Spine);
                _rightShoulder = Anim.GetBoneTransform(HumanBodyBones.RightShoulder);
                _rightHandBone = Anim.GetBoneTransform(HumanBodyBones.RightHand);
                HumanBodyBones[] fingers = {
                    HumanBodyBones.RightIndexProximal, HumanBodyBones.RightIndexIntermediate, HumanBodyBones.RightIndexDistal,
                    HumanBodyBones.RightMiddleProximal, HumanBodyBones.RightMiddleIntermediate, HumanBodyBones.RightMiddleDistal,
                    HumanBodyBones.RightRingProximal, HumanBodyBones.RightRingIntermediate, HumanBodyBones.RightRingDistal,
                    HumanBodyBones.RightLittleProximal, HumanBodyBones.RightLittleIntermediate, HumanBodyBones.RightLittleDistal
                };
                foreach (var fb in fingers)
                {
                    var bt = Anim.GetBoneTransform(fb);
                    if (bt != null) _fingerBones.Add(bt);
                }
                _thumbBone = Anim.GetBoneTransform(HumanBodyBones.RightThumbIntermediate) ?? Anim.GetBoneTransform(HumanBodyBones.RightThumbProximal);
            }
        }

        /// <summary>
        /// Fixes waxy plastic faces (low Smoothness 0.28), attaches a Pro BWF Headband on the Head bone,
        /// and caches BlendShape renderers for automatic blinking & focus/exertion expressions!
        /// </summary>
        private void PolishFaceAndAccessories()
        {
            _faceRenderers = GetComponentsInChildren<SkinnedMeshRenderer>(true);
            foreach (var r in GetComponentsInChildren<Renderer>(true))
            {
                foreach (var m in r.materials)
                {
                    if (m == null) continue;
                    if (m.HasProperty("_Smoothness")) m.SetFloat("_Smoothness", Mathf.Min(m.GetFloat("_Smoothness"), 0.28f));
                    if (m.HasProperty("_Glossiness")) m.SetFloat("_Glossiness", Mathf.Min(m.GetFloat("_Glossiness"), 0.28f));
                    if (m.HasProperty("_Metallic")) m.SetFloat("_Metallic", 0f);
                }
            }

            if (Anim != null && Anim.isHuman)
            {
                Transform head = Anim.GetBoneTransform(HumanBodyBones.Head);
                if (head != null && head.Find("ProHeadband") == null)
                {
                    float inv = 1f / Mathf.Max(0.001f, head.lossyScale.x);
                    GameObject hb = GameObject.CreatePrimitive(PrimitiveType.Cylinder);
                    hb.name = "ProHeadband";
                    Destroy(hb.GetComponent<Collider>());
                    hb.transform.SetParent(head, false);
                    hb.transform.localPosition = new Vector3(0f, 0.115f * inv, 0.008f * inv);
                    hb.transform.localRotation = Quaternion.Euler(-8f, 0f, 0f);
                    hb.transform.localScale = new Vector3(0.205f * inv, 0.022f * inv, 0.225f * inv);
                    var sh = Shader.Find("Universal Render Pipeline/Lit") ?? Shader.Find("Standard");
                    var mat = new Material(sh);
                    mat.color = TeamSide < 0 ? new Color(0.85f, 0.14f, 0.14f) : new Color(0.06f, 0.65f, 0.92f);
                    if (mat.HasProperty("_Smoothness")) mat.SetFloat("_Smoothness", 0.18f);
                    hb.GetComponent<Renderer>().sharedMaterial = mat;
                }
            }
            _blinkCooldown = Random.Range(1.8f, 3.6f);
        }

        private void UpdateFacialExpressions(float dt, float moveRatio)
        {
            if (_faceRenderers == null || _faceRenderers.Length == 0) return;
            _blinkCooldown -= dt;
            if (_blinkCooldown <= 0f)
            {
                _blinkPhase += dt / 0.13f;
                if (_blinkPhase >= 1f)
                {
                    _blinkPhase = 0f;
                    _blinkCooldown = Random.Range(3.0f, 4.2f);
                }
            }
            float blinkWeight = _blinkPhase > 0f ? Mathf.Sin(_blinkPhase * Mathf.PI) * 100f : 0f;
            float focusWeight = IsSwinging ? 55f : 25f;
            float breathWeight = (IsSwinging || StaminaRatio < 0.35f || moveRatio > 0.65f)
                ? Mathf.Min(45f, 18f + Mathf.Abs(Mathf.Sin(Time.time * 8f)) * 22f) : 4f;

            foreach (var smr in _faceRenderers)
            {
                if (smr == null || smr.sharedMesh == null || smr.sharedMesh.blendShapeCount == 0) continue;
                int count = smr.sharedMesh.blendShapeCount;
                for (int i = 0; i < count; i++)
                {
                    string n = smr.sharedMesh.GetBlendShapeName(i).ToLowerInvariant();
                    if (n.Contains("blink")) smr.SetBlendShapeWeight(i, blinkWeight);
                    else if (n.Contains("angry") || n.Contains("focus") || n.Contains("browdown")) smr.SetBlendShapeWeight(i, focusWeight);
                    else if (n.Contains("mouthopen") || n.Contains("jawopen")) smr.SetBlendShapeWeight(i, breathWeight);
                }
            }
        }

        private SphereCollider _hitboxTrigger;
        private void EnsureHitboxTrigger()
        {
            if (_hitboxTrigger != null) return;
            _hitboxTrigger = gameObject.AddComponent<SphereCollider>();
            _hitboxTrigger.isTrigger = true;
            _hitboxTrigger.center = new Vector3(0f, 1.45f, 0.32f);
            _hitboxTrigger.radius = HitReachRadius;
        }

        private void OnDrawGizmosSelected()
        {
            Gizmos.color = new Color(0.2f, 0.96f, 0.72f, 0.35f);
            Gizmos.DrawWireSphere(transform.TransformPoint(new Vector3(0f, 1.45f, 0.32f)), HitReachRadius);
        }

        public void AttachRacketIfNeeded()
        {
            if (RacketPrefab == null || Anim == null) return;
            if (_racketInstance != null) return;

            Transform hand = Anim.isHuman ? Anim.GetBoneTransform(HumanBodyBones.RightHand) : RacketMount;
            if (hand == null) hand = transform;

            // 1. Palm Socket: exact palm crease center (0.4, 7.2, 1.5) cm in RightHand space!
            float invScale = 1f / Mathf.Max(0.001f, hand.lossyScale.x);
            GameObject socket = new GameObject("RacketSocket");
            socket.transform.SetParent(hand, false);
            socket.transform.localScale = Vector3.one * invScale;
            socket.transform.localPosition = new Vector3(0.004f * invScale, 0.072f * invScale, 0.015f * invScale);
            socket.transform.localRotation = Quaternion.Euler(-38f, -117f, 0f);
            _racketSocket = socket.transform;

            // 2. Inner Grip Pivot (rolls cleanly around shaft axis between Forehand V-Grip & Backhand Thumb Grip!)
            GameObject holder = new GameObject("RacketHolder");
            holder.transform.SetParent(_racketSocket, false);
            holder.transform.localScale = Vector3.one;
            holder.transform.localPosition = Vector3.zero;
            holder.transform.localRotation = GripReady;
            _racketHolder = holder.transform;
            _targetGripRot = GripReady;

            GameObject go = Instantiate(RacketPrefab, _racketHolder);
            go.name = "EquippedProRacket";
            go.transform.localScale = Vector3.one;
            go.transform.localPosition = Vector3.zero;
            go.transform.localRotation = Quaternion.identity;
            _racketInstance = go.transform;

            // 3. Dedicated SweetSpotNode at string-bed center for exact Magnet Snap contact!
            GameObject ss = new GameObject("RacketSweetSpot");
            ss.transform.SetParent(_racketInstance, false);
            ss.transform.localPosition = new Vector3(0f, 0.473f, 0f);
            _sweetSpotNode = ss.transform;

            if (RacketSwingTrail == null)
            {
                GameObject tip = new GameObject("RacketTipTrail");
                tip.transform.SetParent(_racketInstance, false);
                tip.transform.localPosition = new Vector3(0f, 0.54f, 0f);
                RacketSwingTrail = tip.AddComponent<TrailRenderer>();
                RacketSwingTrail.time = 0.14f;
                RacketSwingTrail.startWidth = 0.08f;
                RacketSwingTrail.endWidth = 0.0f;
                RacketSwingTrail.emitting = false;
                RacketSwingTrail.material = new Material(Shader.Find("Sprites/Default"));
                RacketSwingTrail.startColor = new Color(1f, 1f, 1f, 0.45f);
                RacketSwingTrail.endColor = new Color(1f, 1f, 1f, 0f);
            }
        }

        public void SetRacketGrip(string gripMode)
        {
            _targetGripRot = gripMode switch
            {
                "backhand" => GripBackhand,
                "forehand" => GripForehand,
                "serve" => GripServe,
                _ => GripReady
            };
        }

        // Animation Event hooks for direct wrist/RacketHolder bevel switching inside animation clips
        public void OnSetForehandGrip() => SetRacketGrip("forehand");
        public void OnSetBackhandGrip() => SetRacketGrip("backhand");
        public void OnSetServeGrip() => SetRacketGrip("serve");
        public void OnSetReadyGrip() => SetRacketGrip("ready");

        public void SetMoveInput(Vector3 worldMoveDir)
        {
            worldMoveDir.y = 0f;
            if (worldMoveDir.sqrMagnitude > 1f) worldMoveDir.Normalize();
            _moveInput = worldMoveDir;
        }

        public void ResetToPosition(Vector3 pos)
        {
            Velocity = Vector3.zero;
            _moveInput = Vector3.zero;
            _lungeVel = Vector3.zero;
            _lungeTimer = 0f;
            _verticalY = 0f;
            _verticalVel = 0f;
            IsJumping = false;
            IsSwinging = false;
            _isFullBodyOverride = false;
            _pendingStroke.active = false;
            _ikTimer = 0f;
            SwingCooldown = 0f;
            SetRacketGrip("ready");
            if (_racketHolder != null) _racketHolder.localRotation = GripReady;
            transform.position = new Vector3(pos.x, _baseY, pos.z);
            transform.rotation = Quaternion.LookRotation(TeamSide < 0 ? Vector3.forward : Vector3.back, Vector3.up);
        }

        public void StartJumpAnticipation()
        {
            if (!IsJumping && Stamina >= 18f)
            {
                IsJumping = true;
                _verticalVel = 5.0f;
                SetRacketGrip("forehand");
                if (Anim != null) Anim.SetTrigger("TrigJumpSmash");
            }
        }

        public void TriggerSplitStep()
        {
            if (Anim != null && !IsSwinging && !IsJumping)
                Anim.SetTrigger("TrigSplitStep");
        }

        public void PlayCelebrate(bool won)
        {
            if (Anim != null)
            {
                _isFullBodyOverride = true;
                _fullBodyTimer = 0.85f;
                Anim.SetTrigger(won ? "TrigCelebrate" : "TrigFrustrated");
            }
        }

        private void Update()
        {
            float dt = Time.deltaTime;
            if (SwingCooldown > 0f) SwingCooldown -= dt;
            if (_ikTimer > 0f) _ikTimer -= dt;
            if (_fullBodyTimer > 0f)
            {
                _fullBodyTimer -= dt;
                if (_fullBodyTimer <= 0f) _isFullBodyOverride = false;
            }
            // Failsafe trigger if Animation Event was clipped during rapid blend transitions
            if (_pendingStroke.active)
            {
                _pendingStroke.fallbackTimer -= dt;
                if (Shuttle != null && Shuttle.IsInFlight)
                    _ikTargetWorld = Shuttle.transform.position;
                if (_pendingStroke.fallbackTimer <= 0f)
                    OnRacketHitBall();
            }
            if (_swingTrailTimer > 0f)
            {
                _swingTrailTimer -= dt;
                if (_swingTrailTimer <= 0f && RacketSwingTrail != null)
                    RacketSwingTrail.emitting = false;
            }

            if (_racketHolder != null)
            {
                _racketHolder.localRotation = Quaternion.Slerp(_racketHolder.localRotation, _targetGripRot, 22f * dt);
            }

            // Stamina pacing fatigue penalty when exhausted (< 28%): speed drops smoothly down to 68%!
            float stamRatio = StaminaRatio;
            float staminaFactor = stamRatio < 0.28f ? Mathf.Lerp(0.68f, 1.0f, stamRatio / 0.28f) : 1.0f;
            float maxSpd = Attributes.moveSpeed * staminaFactor;

            Vector3 targetVel = _moveInput * maxSpd;
            if (_lungeTimer > 0f)
            {
                _lungeTimer -= dt;
                targetVel = _lungeVel;
            }

            float lerpGrip = _moveInput.sqrMagnitude > 0.01f
                ? (IsHumanControlled ? 14f : GripFactor)
                : (IsHumanControlled ? 20f : Mathf.Max(5.5f, GripFactor * 1.35f));
            Velocity = Vector3.Lerp(Velocity, targetVel, Mathf.Min(1f, dt * lerpGrip));

            // Detect sharp cut for realistic court shoe squeak
            if (_moveInput.sqrMagnitude > 0.4f && _prevDir.sqrMagnitude > 0.4f)
            {
                if (Vector3.Dot(_moveInput.normalized, _prevDir.normalized) < -0.35f && Velocity.magnitude > 3.2f)
                {
                    AudioManager.Instance?.PlayShoeSqueak();
                }
            }
            if (_moveInput.sqrMagnitude > 0.2f) _prevDir = _moveInput;

            // Apply horizontal movement & allow deep backcourt movement behind -6.70m/+6.70m baseline!
            Vector3 pos = transform.position + Velocity * dt;
            float minZ = TeamSide < 0 ? -8.35f : 0.38f;
            float maxZ = TeamSide < 0 ? -0.38f : 8.35f;
            pos.x = Mathf.Clamp(pos.x, -3.95f, 3.95f);
            pos.z = Mathf.Clamp(pos.z, minZ, maxZ);

            // Vertical Jump Smash arc
            if (IsJumping)
            {
                _verticalVel -= 19.5f * dt;
                _verticalY += _verticalVel * dt;
                if (_verticalY <= 0f)
                {
                    _verticalY = 0f;
                    _verticalVel = 0f;
                    IsJumping = false;
                }
            }
            pos.y = _footOffsetY + _verticalY;
            transform.position = pos;

            // Face the net with dynamic Body Turn (±35 deg during shot, subtle ±14 deg tracking while ready!)
            Vector3 faceDir = TeamSide < 0 ? Vector3.forward : Vector3.back;
            Quaternion baseRot = Quaternion.LookRotation(faceDir, Vector3.up);
            if (!IsSwinging && Shuttle != null && Shuttle.IsInFlight)
            {
                Vector3 localBall = transform.InverseTransformPoint(Shuttle.transform.position);
                bool bhAnticipate = localBall.x < (Shuttle.transform.position.y > 1.75f ? -0.42f : -0.16f);
                SetRacketGrip(bhAnticipate ? "backhand" : "forehand");
                float yawToBall = Mathf.Atan2(Shuttle.transform.position.x - transform.position.x,
                    (Shuttle.transform.position.z - transform.position.z) * (TeamSide < 0 ? 1f : -1f)) * Mathf.Rad2Deg;
                _targetBodyYawOffset = Mathf.Clamp(yawToBall, -14f, 14f);
                _targetSpineTwistY = 0f;
            }
            Quaternion targetRot = baseRot * Quaternion.Euler(0f, _targetBodyYawOffset, 0f);
            transform.rotation = Quaternion.Slerp(transform.rotation, targetRot, 14f * dt);

            // Stamina drain / recovery (Pro Shoes boost staminaRecovery multiplier!)
            float moveRatio = Velocity.magnitude / Mathf.Max(0.1f, Attributes.moveSpeed);
            float recMul = Mathf.Max(0.5f, Attributes.staminaRecovery);
            if (moveRatio > 0.72f)
                Stamina = Mathf.Max(0f, Stamina - 5.2f * dt);
            else
                Stamina = Mathf.Min(Attributes.maxStamina, Stamina + 13.8f * recMul * dt);

            // Drive Animator locomotion parameters in character-local space
            if (Anim != null)
            {
                Vector3 localVel = transform.InverseTransformDirection(Velocity) / Mathf.Max(0.1f, Attributes.moveSpeed);
                Anim.SetFloat(HashLocX, localVel.x, 0.08f, dt);
                Anim.SetFloat(HashLocZ, localVel.z, 0.08f, dt);
                Anim.SetFloat(HashSpeed, localVel.magnitude, 0.08f, dt);
                if (Anim.layerCount > 1)
                {
                    // Layer 1 (UpperBodyStrokes AvatarMask) stays active at 1.0 during running + racket swings!
                    // Only yield Layer 1 to Base Layer during full-body JumpSmash / DiveRescue / Celebrate.
                    float targetW = (_isFullBodyOverride || IsJumping) ? 0f : 1.0f;
                    Anim.SetLayerWeight(1, Mathf.Lerp(Anim.GetLayerWeight(1), targetW, 18f * dt));
                }
            }

            UpdateFacialExpressions(dt, moveRatio);
        }

        /// <summary>
        /// Built-in Humanoid Right-Hand IK: gently pulls racket hand toward the shuttlecock during contact window!
        /// </summary>
        private void OnAnimatorIK(int layerIndex)
        {
            if (Anim == null || !Anim.isHuman) return;
            if (_ikTimer > 0f && _rightShoulder != null)
            {
                float weight = Mathf.Clamp01(_ikTimer / 0.16f) * 0.65f;
                Vector3 toBall = _ikTargetWorld - _rightShoulder.position;
                // Offset 0.36m back along arm so the RACKET HEAD (not wrist) meets the shuttle cork!
                float dist = toBall.magnitude;
                Vector3 handTarget = _rightShoulder.position + toBall.normalized * Mathf.Clamp(dist - 0.36f, 0.25f, 0.72f);
                Anim.SetIKPositionWeight(AvatarIKGoal.RightHand, weight);
                Anim.SetIKPosition(AvatarIKGoal.RightHand, handTarget);
            }
            else
            {
                Anim.SetIKPositionWeight(AvatarIKGoal.RightHand, 0f);
            }
        }

        /// <summary>
        /// Called by Unity Animation Event at the exact peak-contact frame of every stroke clip!
        /// Launches the shuttlecock directly from the racket sweet-spot with synchronized audio & hitstop!
        /// </summary>
        public void OnRacketHitBall()
        {
            if (!_pendingStroke.active || Shuttle == null) return;
            var ps = _pendingStroke;
            _pendingStroke.active = false;

            // Official BWF Serve Law: shuttle contact strictly below waist (y = 1.02m <= 1.15m)!
            Vector3 launchPos = ps.isServe
                ? new Vector3(transform.position.x + 0.18f * -TeamSide, 1.02f, transform.position.z + 0.32f * -TeamSide)
                : Shuttle.transform.position;

            if (!ps.isServe)
            {
                if (ps.isJumpSmash) launchPos.y = Mathf.Max(launchPos.y, 2.65f);
                else if (ps.shot == ShotType.Smash && launchPos.y > 1.8f) launchPos.y = Mathf.Max(launchPos.y, 2.38f);
                // Magnet Snap shuttle right into exact RacketSweetSpot string-bed center when within 0.65m!
                if (_sweetSpotNode != null)
                {
                    Vector3 racketHead = _sweetSpotNode.position;
                    float dHead = Vector3.Distance(racketHead, launchPos);
                    if (dHead < 0.65f) launchPos = racketHead;
                    else if (dHead < 1.05f) launchPos = Vector3.Lerp(launchPos, racketHead, 0.55f);
                }
            }

            Vector3 launchVel = Shuttle.SolveShotVelocity(launchPos, ps.target, ps.shot, ps.powerMul);
            Shuttle.Launch(launchPos, launchVel, TeamSide, ps.shot);

            // Trigger authentic 24-34 deg procedural badminton wrist snap in LateUpdate right at contact!
            _wristSnapTimer = 0.15f;
            _wristSnapDeg = (ps.isJumpSmash || ps.shot == ShotType.Smash) ? 34f : (ps.shot == ShotType.Drive ? 28f : 22f);
            _wristSnapBackhand = ps.isBackhand;

            if (RacketSwingTrail != null)
            {
                RacketSwingTrail.Clear();
                RacketSwingTrail.emitting = true;
                RacketSwingTrail.startColor = (ps.shot == ShotType.Smash || ps.isJumpSmash)
                    ? new Color(1f, 0.42f, 0.12f, 0.82f)
                    : new Color(0.85f, 0.96f, 1f, 0.48f);
                _swingTrailTimer = 0.18f;
            }
            AudioManager.Instance?.PlayHit(ps.shot, ps.isJumpSmash, ps.isBackhand);
            OnHitImpact?.Invoke(ps.shot, launchPos, ps.isJumpSmash, ps.isBackhand, ps.isDive);
        }

        private void LateUpdate()
        {
            // Ground feet cleanly onto court floor y = 0 (+ jump height _verticalY)
            if (Anim != null && Anim.isHuman)
            {
                Transform lf = Anim.GetBoneTransform(HumanBodyBones.LeftFoot);
                Transform rf = Anim.GetBoneTransform(HumanBodyBones.RightFoot);
                if (lf != null && rf != null)
                {
                    float soleY = Mathf.Min(lf.position.y, rf.position.y) - 0.085f;
                    float corr = _verticalY - soleY;
                    _footOffsetY = Mathf.Clamp(_footOffsetY + corr, -0.2f, 1.4f);
                    Vector3 p = transform.position;
                    p.y += corr;
                    transform.position = p;
                }
            }

            // Graduated Pistol/Cupping Badminton Finger Grip (Index brace 25/35/20 -> Pinky wrap 65/80/48 + Thumb V-press!)
            for (int i = 0; i < _fingerBones.Count; i++)
            {
                string bn = _fingerBones[i].name;
                float deg = 56f;
                if (bn.Contains("Index1")) deg = 25f;
                else if (bn.Contains("Index2")) deg = 35f;
                else if (bn.Contains("Index3")) deg = 20f;
                else if (bn.Contains("Middle1")) deg = 50f;
                else if (bn.Contains("Middle2")) deg = 68f;
                else if (bn.Contains("Middle3")) deg = 42f;
                else if (bn.Contains("Ring1")) deg = 58f;
                else if (bn.Contains("Ring2")) deg = 74f;
                else if (bn.Contains("Ring3")) deg = 45f;
                else if (bn.Contains("Pinky1")) deg = 65f;
                else if (bn.Contains("Pinky2")) deg = 80f;
                else if (bn.Contains("Pinky3")) deg = 48f;
                _fingerBones[i].localRotation *= Quaternion.Euler(0f, 0f, deg);
            }
            if (_thumbBone != null)
                _thumbBone.localRotation *= Quaternion.Euler(34f, 0f, 22f);

            // Subtle Spine/Chest twist toward shot target (±18 deg)
            if (_spineBone != null && Mathf.Abs(_targetSpineTwistY) > 0.5f)
                _spineBone.localRotation *= Quaternion.Euler(0f, _targetSpineTwistY, 0f);

            // Procedural Badminton Wrist Snap (22-34 deg whip flick on RightHand after animation evaluation!)
            if (_wristSnapTimer > 0f && _rightHandBone != null)
            {
                _wristSnapTimer = Mathf.Max(0f, _wristSnapTimer - Time.deltaTime);
                float t = _wristSnapTimer / 0.15f;
                float snap = Mathf.Sin(t * Mathf.PI) * _wristSnapDeg;
                float sign = _wristSnapBackhand ? -1f : 1f;
                _rightHandBone.localRotation *= Quaternion.Euler(snap * sign, snap * 0.35f * sign, snap * 0.25f * sign);
            }

            // Keep eyes/head smoothly tracking shuttlecock in flight!
            if (_headBone != null && Shuttle != null && Shuttle.IsInFlight)
            {
                Vector3 toShuttle = (Shuttle.transform.position - _headBone.position).normalized;
                Vector3 forward = TeamSide < 0 ? Vector3.forward : Vector3.back;
                float angle = Vector3.Angle(forward, toShuttle);
                if (angle < 75f)
                {
                    Quaternion lookQ = Quaternion.LookRotation(toShuttle, Vector3.up);
                    _headBone.rotation = Quaternion.Slerp(_headBone.rotation, lookQ, 0.45f);
                }
            }
        }

        // Volumetric Hitbox Detection Zone (asymmetric ellipsoid in front of torso — eliminates thin-racket tunneling!)
        public bool CanReachShuttle(Vector3 shuttlePos, float assistBonus = 0f)
        {
            float fwdSign = TeamSide < 0 ? 1f : -1f;
            float localDx = shuttlePos.x - transform.position.x;
            float localDz = (shuttlePos.z - transform.position.z) * fwdSign;
            float rx = HitReachRadius + assistBonus;
            float rz = (localDz >= 0f ? HitReachRadius + 0.25f : HitReachRadius - 0.45f) + assistBonus;
            float normDist = Mathf.Sqrt((localDx * localDx) / (rx * rx) + (localDz * localDz) / (rz * rz));
            return normDist <= 1f && shuttlePos.y <= HitReachHeight + 0.2f && shuttlePos.y >= 0.05f;
        }

        // Tight difficulty-scoped reach for AI (0.65m Easy .. 1.20m Legend; prevents Easy AI from reaching sideline winners!)
        public bool CanReachShuttleRadius(Vector3 shuttlePos, float maxRadius)
        {
            float dx = shuttlePos.x - transform.position.x;
            float dz = shuttlePos.z - transform.position.z;
            return Mathf.Sqrt(dx * dx + dz * dz) <= maxRadius && shuttlePos.y <= 3.10f && shuttlePos.y >= 0.05f;
        }

        /// <summary>
        /// Execute a biomechanically accurate badminton stroke (with explicit Jump Smash, Backhand, and Dive Rescue support)!
        /// </summary>
        public bool TryHitShuttle(ShotType requestedShot, Vector3 targetOnCourt, float assistRadius = 0.25f, bool isJumpSmash = false, bool forceBackhand = false, bool isDive = false, float powerSpeedMul = 1.0f, float extraError = 0f)
        {
            if (Shuttle == null || SwingCooldown > 0f) return false;
            // Official BWF Rule: Cannot double-hit on the same team's stroke
            if (Shuttle.IsInFlight && Shuttle.LastHitterTeam == TeamSide) return false;

            Vector3 sPos = Shuttle.transform.position;
            float reachBonus = assistRadius + (isDive ? 0.55f : 0f) + (isJumpSmash ? 0.2f : 0f);
            if (!CanReachShuttle(sPos, reachBonus)) return false;

            // Only hit if shuttle is on our side of the net (or tight net kill above tape)
            if (TeamSide < 0 && sPos.z > 0.18f) return false;
            if (TeamSide > 0 && sPos.z < -0.18f) return false;

            // FIXED AUTHENTIC BADMINTON BACKHAND LOGIC (Around-the-Head Forehand vs True Backhand!):
            // In Unity (+X = Right/Forehand, -X = Left/Backhand in character local space):
            //   • Overhead / High shots (y > 1.75m or Smash): Around-the-head FOREHAND covers down to -0.42m!
            //     True Backhand ONLY triggers when shuttle is deeply pushed to the left (< -0.42m)!
            //   • Mid / Low shots (y <= 1.75m): Forehand covers center torso; Backhand triggers when < -0.16m!
            Vector3 localBallPos = transform.InverseTransformPoint(sPos);
            bool isHigh = localBallPos.y > 1.75f;
            bool isLow = localBallPos.y < 0.82f;
            bool nearNet = Mathf.Abs(sPos.z) < 2.25f;
            float bhThreshold = (isHigh || requestedShot == ShotType.Smash) ? -0.42f : -0.16f;
            bool isBackhand = localBallPos.x < bhThreshold;

            float dist = new Vector2(sPos.x - transform.position.x, sPos.z - transform.position.z).magnitude;
            float balancePenalty = Mathf.Min(0.25f, Velocity.magnitude / 22f);
            LastSweetSpot = Mathf.Clamp(1.0f - Mathf.Max(0f, dist - 0.55f) * 0.65f - balancePenalty, 0.2f, 1.0f);

            ShotType actualShot = requestedShot;
            string trigName;
            bool useFullBody = false;
            float stamCost = 3.2f;
            LastStrokeWasBackhand = isBackhand;
            LastStrokeWasJumpSmash = false;
            LastStrokeWasDive = false;

            if (isDive)
            {
                actualShot = ShotType.Lift;
                if (Stamina >= 8f)
                {
                    trigName = "TrigDiveRescue";
                    useFullBody = true;
                    LastStrokeWasDive = true;
                    stamCost = 22f; // Heavy stamina drain for full-court Dive Rescue!
                    TriggerLungeToward(sPos);
                }
                else
                {
                    trigName = isBackhand ? "TrigBHNet" : "TrigLift";
                    stamCost = 6f;
                }
            }
            else if (actualShot == ShotType.Smash)
            {
                if (isJumpSmash && localBallPos.y >= 1.55f && localBallPos.x >= -0.42f && Stamina >= 18f)
                {
                    trigName = "TrigJumpSmash";
                    useFullBody = true;
                    LastStrokeWasJumpSmash = true;
                    stamCost = 18f; // Heavy stamina cost prevents infinite Jump Smash spamming!
                    if (!IsJumping)
                    {
                        IsJumping = true;
                        _verticalVel = 5.2f;
                    }
                }
                else if (isHigh)
                {
                    trigName = isBackhand ? "TrigBHClear" : "TrigOverhead";
                    stamCost = 9.5f;
                }
                else
                {
                    actualShot = ShotType.Drive;
                    trigName = isBackhand ? "TrigBHDrive" : "TrigFHDrive";
                    stamCost = 4.2f;
                }
            }
            else if (actualShot == ShotType.Drop || actualShot == ShotType.NetShot)
            {
                if (isLow || (nearNet && !isHigh))
                {
                    actualShot = ShotType.NetShot;
                    trigName = isBackhand ? "TrigBHNet" : "TrigFHNet";
                    stamCost = 8f; // Lunge forward to net costs extra stamina
                    TriggerLungeToward(sPos);
                }
                else if (isHigh)
                {
                    trigName = isBackhand ? "TrigBHClear" : "TrigOverhead";
                }
                else
                {
                    trigName = isBackhand ? "TrigBHDrive" : "TrigFHDrive";
                }
            }
            else if (actualShot == ShotType.Clear || actualShot == ShotType.Lift)
            {
                if (isLow)
                {
                    actualShot = ShotType.Lift;
                    trigName = isBackhand ? "TrigBHNet" : "TrigLift";
                    stamCost = 8f; // Defensive lunge lift costs extra stamina
                    TriggerLungeToward(sPos);
                }
                else if (isHigh)
                {
                    actualShot = ShotType.Clear;
                    trigName = isBackhand ? "TrigBHClear" : "TrigOverhead";
                }
                else
                {
                    actualShot = ShotType.Clear;
                    trigName = isBackhand ? "TrigBHDrive" : "TrigFHDrive";
                }
            }
            else // Drive (Mid height 0.8 - 1.8m flat exchange!)
            {
                trigName = isLow ? (isBackhand ? "TrigBHNet" : "TrigLift") : (isBackhand ? "TrigBHDrive" : "TrigFHDrive");
            }

            // Sweet-Spot timing + Stamina fatigue + Worn Shuttlecock Accuracy Penalty (< 65% wear widens scatter!)
            float stamRatio = StaminaRatio;
            float staminaScatterPenalty = stamRatio < 0.28f ? 0.28f : 0f;
            float wearScatterPenalty = (Shuttle != null && Shuttle.ShuttleWear < 65f) ? ((65f - Shuttle.ShuttleWear) / 65f) * 0.44f : 0f;
            float fatiguePowerMul = stamRatio < 0.28f ? Mathf.Lerp(0.76f, 1.0f, stamRatio / 0.28f) : 1.0f;
            float scatter = (0.09f + (1f - LastSweetSpot) * 0.34f + staminaScatterPenalty + wearScatterPenalty + extraError) / Mathf.Max(0.5f, Attributes.netPrecision);
            Vector3 aimedTarget = targetOnCourt + new Vector3(Random.Range(-scatter, scatter), 0f, Random.Range(-scatter * 0.8f, scatter * 0.8f));

            float bhMul = (isBackhand && actualShot == ShotType.Smash) ? 0.86f : 1.0f;
            float timingMul = Mathf.Lerp(0.88f, 1.07f, LastSweetSpot);
            float powerMul = Attributes.smashPower * bhMul * timingMul * fatiguePowerMul * powerSpeedMul * (LastStrokeWasJumpSmash ? 1.15f : 1.0f);

            // Stage synchronized impact for OnRacketHitBall() Animation Event + activate Right-Hand IK tracking!
            _pendingStroke = new PendingStroke
            {
                active = true,
                shot = actualShot,
                target = aimedTarget,
                powerMul = powerMul,
                fallbackTimer = LastStrokeWasJumpSmash ? 0.14f : 0.11f,
                isJumpSmash = LastStrokeWasJumpSmash,
                isBackhand = isBackhand,
                isDive = LastStrokeWasDive,
                isServe = false
            };
            _ikTargetWorld = sPos;
            _ikTimer = 0.22f;
            if (useFullBody) { _isFullBodyOverride = true; _fullBodyTimer = 0.55f; }

            // Rotate body (±35 deg) & Spine twist (±18 deg) toward shot target + RacketHolder grip bevel!
            float dxT = aimedTarget.x - transform.position.x;
            float dzT = (aimedTarget.z - transform.position.z) * (TeamSide < 0 ? 1f : -1f);
            float shotYaw = Mathf.Clamp(Mathf.Atan2(dxT, Mathf.Max(0.2f, dzT)) * Mathf.Rad2Deg, -35f, 35f);
            _targetBodyYawOffset = shotYaw + (isBackhand ? -12f : 8f);
            _targetSpineTwistY = shotYaw * 0.5f;

            SetRacketGrip(isBackhand ? "backhand" : "forehand");
            TriggerSwingAnim(trigName);
            Stamina = Mathf.Max(0f, Stamina - stamCost);
            return true;
        }

        public void ExecuteServe(Vector3 targetOnCourt, bool highServe)
        {
            ShotType st = highServe ? ShotType.ServeHigh : ShotType.ServeShort;
            string trig = highServe ? "TrigServeHigh" : "TrigServeShort";
            _pendingStroke = new PendingStroke
            {
                active = true,
                shot = st,
                target = targetOnCourt,
                powerMul = Attributes.smashPower,
                fallbackTimer = 0.16f,
                isJumpSmash = false,
                isBackhand = false,
                isDive = false,
                isServe = true
            };
            SetRacketGrip("serve");
            TriggerSwingAnim(trig);
        }

        private void TriggerLungeToward(Vector3 targetPos)
        {
            Vector3 dir = targetPos - transform.position;
            dir.y = 0f;
            if (dir.magnitude > 0.25f)
            {
                _lungeVel = dir.normalized * (Attributes.moveSpeed * 1.0f);
                _lungeTimer = 0.18f;
            }
        }

        private void TriggerSwingAnim(string trigName)
        {
            SwingCooldown = 0.28f;
            IsSwinging = true;
            if (Anim != null) Anim.SetTrigger(trigName);
            StartCoroutine(ClearSwingFlag());
        }

        private IEnumerator ClearSwingFlag()
        {
            yield return new WaitForSeconds(0.32f);
            IsSwinging = false;
            SetRacketGrip("ready");
        }
    }
}
