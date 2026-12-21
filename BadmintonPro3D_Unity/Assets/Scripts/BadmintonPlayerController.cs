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

        private Vector3 _moveInput;
        private Vector3 _lungeVel;
        private float _lungeTimer;
        private float _verticalY;
        private float _verticalVel;
        private float _baseY;
        private float _footOffsetY = 0.96f;
        private float _swingTrailTimer;
        private Transform _headBone;
        private Transform _racketInstance;
        private Vector3 _prevDir;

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
            if (Anim != null && Anim.isHuman)
            {
                _headBone = Anim.GetBoneTransform(HumanBodyBones.Head);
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

            GameObject go = Instantiate(RacketPrefab, hand);
            go.name = "EquippedProRacket";
            float invScale = 1f / Mathf.Max(0.001f, hand.lossyScale.x);
            go.transform.localScale = Vector3.one * invScale;
            go.transform.localPosition = new Vector3(0.0f, 0.04f * invScale, 0.02f * invScale);
            go.transform.localRotation = Quaternion.Euler(-82f, 0f, 0f);
            _racketInstance = go.transform;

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
            SwingCooldown = 0f;
            transform.position = new Vector3(pos.x, _baseY, pos.z);
            transform.rotation = Quaternion.LookRotation(TeamSide < 0 ? Vector3.forward : Vector3.back, Vector3.up);
        }

        public void StartJumpAnticipation()
        {
            if (!IsJumping && Stamina >= 10f)
            {
                IsJumping = true;
                _verticalVel = 5.0f;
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
                Anim.SetTrigger(won ? "TrigCelebrate" : "TrigFrustrated");
        }

        private void Update()
        {
            float dt = Time.deltaTime;
            if (SwingCooldown > 0f) SwingCooldown -= dt;
            if (_swingTrailTimer > 0f)
            {
                _swingTrailTimer -= dt;
                if (_swingTrailTimer <= 0f && RacketSwingTrail != null)
                    RacketSwingTrail.emitting = false;
            }

            // Stamina modifier when exhausted (< 25%)
            float staminaFactor = Stamina < 25f ? Mathf.Lerp(0.72f, 1.0f, Stamina / 25f) : 1.0f;
            float maxSpd = Attributes.moveSpeed * staminaFactor;

            Vector3 targetVel = _moveInput * maxSpd;
            if (_lungeTimer > 0f)
            {
                _lungeTimer -= dt;
                targetVel = _lungeVel;
            }

            Velocity = Vector3.MoveTowards(Velocity, targetVel, Acceleration * dt);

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

            // Always face the net smoothly (slight lean toward movement)
            Vector3 faceDir = TeamSide < 0 ? Vector3.forward : Vector3.back;
            Quaternion targetRot = Quaternion.LookRotation(faceDir, Vector3.up);
            transform.rotation = Quaternion.Slerp(transform.rotation, targetRot, 12f * dt);

            // Stamina drain / recovery
            float moveRatio = Velocity.magnitude / Mathf.Max(0.1f, Attributes.moveSpeed);
            if (moveRatio > 0.72f)
                Stamina = Mathf.Max(0f, Stamina - 5.5f * dt);
            else
                Stamina = Mathf.Min(Attributes.maxStamina, Stamina + 13.5f * dt);

            // Drive Animator locomotion parameters in character-local space
            if (Anim != null)
            {
                Vector3 localVel = transform.InverseTransformDirection(Velocity) / Mathf.Max(0.1f, Attributes.moveSpeed);
                Anim.SetFloat(HashLocX, localVel.x, 0.08f, dt);
                Anim.SetFloat(HashLocZ, localVel.z, 0.08f, dt);
                Anim.SetFloat(HashSpeed, localVel.magnitude, 0.08f, dt);
                if (Anim.layerCount > 1)
                {
                    float targetW = (IsSwinging || IsJumping) ? 0f : 0.85f;
                    Anim.SetLayerWeight(1, Mathf.Lerp(Anim.GetLayerWeight(1), targetW, 18f * dt));
                }
            }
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

        /// <summary>
        /// Execute a biomechanically accurate badminton stroke (with explicit Jump Smash, Backhand, and Dive Rescue support)!
        /// </summary>
        public bool TryHitShuttle(ShotType requestedShot, Vector3 targetOnCourt, float assistRadius = 0.25f, bool isJumpSmash = false, bool forceBackhand = false, bool isDive = false)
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

            // Pure Badminton automatic positional Backhand: triggers whenever shuttle is on player's left (non-dominant) side!
            Vector3 localS = transform.InverseTransformPoint(sPos);
            bool isBackhand = localS.x < -0.08f;
            bool nearNet = Mathf.Abs(sPos.z) < 2.25f;
            bool isHigh = sPos.y >= 1.82f;
            bool isLow = sPos.y < 1.15f;

            float dist = new Vector2(sPos.x - transform.position.x, sPos.z - transform.position.z).magnitude;
            float balancePenalty = Mathf.Min(0.25f, Velocity.magnitude / 22f);
            LastSweetSpot = Mathf.Clamp(1.0f - Mathf.Max(0f, dist - 0.55f) * 0.65f - balancePenalty, 0.2f, 1.0f);

            ShotType actualShot = requestedShot;
            string trigName;
            LastStrokeWasBackhand = isBackhand;
            LastStrokeWasJumpSmash = false;
            LastStrokeWasDive = false;

            if (isDive)
            {
                actualShot = ShotType.Lift;
                trigName = "TrigDiveRescue";
                LastStrokeWasDive = true;
                TriggerLungeToward(sPos);
                Stamina = Mathf.Max(0f, Stamina - 9f);
            }
            else if (actualShot == ShotType.Smash)
            {
                if (isJumpSmash && sPos.y >= 1.45f && localS.x >= -0.35f)
                {
                    trigName = "TrigJumpSmash";
                    LastStrokeWasJumpSmash = true;
                    if (!IsJumping && Stamina >= 10f)
                    {
                        IsJumping = true;
                        _verticalVel = 5.2f;
                        Stamina = Mathf.Max(0f, Stamina - 12f);
                    }
                }
                else if (isHigh)
                {
                    trigName = isBackhand ? "TrigBHClear" : "TrigOverhead";
                }
                else
                {
                    actualShot = ShotType.Drive;
                    trigName = isBackhand ? "TrigBHDrive" : "TrigFHDrive";
                }
            }
            else if (actualShot == ShotType.Drop || actualShot == ShotType.NetShot)
            {
                if (nearNet && sPos.y < 1.85f)
                {
                    actualShot = ShotType.NetShot;
                    trigName = isBackhand ? "TrigBHNet" : "TrigFHNet";
                    TriggerLungeToward(sPos);
                }
                else if (isHigh)
                {
                    trigName = isBackhand ? "TrigBHClear" : "TrigOverhead";
                }
                else
                {
                    trigName = isBackhand ? "TrigBHNet" : "TrigFHNet";
                    TriggerLungeToward(sPos);
                }
            }
            else if (actualShot == ShotType.Clear || actualShot == ShotType.Lift)
            {
                if (isLow)
                {
                    actualShot = ShotType.Lift;
                    trigName = isBackhand ? "TrigBHNet" : "TrigLift";
                    TriggerLungeToward(sPos);
                }
                else
                {
                    actualShot = ShotType.Clear;
                    trigName = isBackhand ? "TrigBHClear" : "TrigOverhead";
                }
            }
            else // Drive
            {
                trigName = isBackhand ? "TrigBHDrive" : "TrigFHDrive";
            }

            // Sweet-Spot timing scatter & realistic backhand overhead power scaling
            float staminaPenalty = Stamina < 25f ? 0.25f : 0f;
            float scatter = (0.09f + (1f - LastSweetSpot) * 0.34f + staminaPenalty) / Mathf.Max(0.5f, Attributes.netPrecision);
            Vector3 aimedTarget = targetOnCourt + new Vector3(Random.Range(-scatter, scatter), 0f, Random.Range(-scatter * 0.8f, scatter * 0.8f));

            // Launch shuttle with aerodynamic solver
            Vector3 launchPos = sPos;
            float bhMul = (isBackhand && actualShot == ShotType.Smash) ? 0.86f : 1.0f;
            float timingMul = Mathf.Lerp(0.88f, 1.07f, LastSweetSpot);
            float powerMul = Attributes.smashPower * bhMul * timingMul;
            if (LastStrokeWasJumpSmash)
            {
                launchPos.y = Mathf.Max(sPos.y, 2.68f);
                powerMul *= 1.15f;
            }
            else if (actualShot == ShotType.Smash && isHigh)
            {
                launchPos.y = Mathf.Max(sPos.y, 2.40f);
            }
            Vector3 launchVel = Shuttle.SolveShotVelocity(launchPos, aimedTarget, actualShot, powerMul);
            Shuttle.Launch(launchPos, launchVel, TeamSide, actualShot);

            // Trigger biomechanical animation, swing trail & Pure Badminton acoustic SFX
            TriggerSwingAnim(trigName, actualShot, LastStrokeWasJumpSmash, isBackhand);
            Stamina = Mathf.Max(0f, Stamina - (actualShot == ShotType.Smash ? 6f : 2.5f));
            return true;
        }

        public void ExecuteServe(Vector3 targetOnCourt, bool highServe)
        {
            ShotType st = highServe ? ShotType.ServeHigh : ShotType.ServeShort;
            string trig = highServe ? "TrigServeHigh" : "TrigServeShort";
            Vector3 servePos = transform.position + new Vector3(0.18f * -TeamSide, 1.05f, 0.35f * -TeamSide);
            Vector3 vel = Shuttle.SolveShotVelocity(servePos, targetOnCourt, st, Attributes.smashPower);
            Shuttle.Launch(servePos, vel, TeamSide, st);
            TriggerSwingAnim(trig, st);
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

        private void TriggerSwingAnim(string trigName, ShotType shot, bool isJumpSmash = false, bool isBackhand = false)
        {
            SwingCooldown = 0.28f;
            IsSwinging = true;
            if (Anim != null) Anim.SetTrigger(trigName);
            if (RacketSwingTrail != null)
            {
                RacketSwingTrail.Clear();
                RacketSwingTrail.emitting = true;
                RacketSwingTrail.startColor = (shot == ShotType.Smash || isJumpSmash) ? new Color(1f, 0.5f, 0.1f, 0.75f) : new Color(0.85f, 0.96f, 1f, 0.45f);
                _swingTrailTimer = 0.18f;
            }
            AudioManager.Instance?.PlayHit(shot, isJumpSmash, isBackhand);
            StartCoroutine(ClearSwingFlag());
        }

        private IEnumerator ClearSwingFlag()
        {
            yield return new WaitForSeconds(0.26f);
            IsSwinging = false;
        }
    }
}
