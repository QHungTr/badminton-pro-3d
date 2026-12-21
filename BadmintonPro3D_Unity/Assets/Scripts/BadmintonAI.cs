using UnityEngine;

namespace BadmintonPro
{
    /// <summary>
    /// Tactical Badminton AI supporting Singles & Doubles (front/back attack & side-by-side defense rotation).
    /// Reads shuttle trajectory, moves cleanly to intercept, and picks smart tactical targets!
    /// </summary>
    public class BadmintonAI : MonoBehaviour
    {
        public BadmintonPlayerController Player;
        public ShuttlePhysics Shuttle;
        public AIDifficulty Difficulty = AIDifficulty.National;
        public bool IsDoubles;
        public BadmintonAI PartnerAI;
        public BadmintonPlayerController PrimaryOpponent;
        public bool IsFrontRoleInDoubles;

        private float _reactionTimer;
        private Vector3 _plannedMoveTarget;
        private bool _hasReactedToCurrentShot;
        private int _lastSeenHitterTeam = 0;

        private void Awake()
        {
            if (Player == null) Player = GetComponent<BadmintonPlayerController>();
        }

        public void ConfigureDifficulty(AIDifficulty diff)
        {
            Difficulty = diff;
            if (Player == null) return;
            switch (diff)
            {
                case AIDifficulty.Club:
                    Player.Attributes = new PlayerAttributes { moveSpeed = 3.55f, smashPower = 0.88f, netPrecision = 0.94f, maxStamina = 95f, staminaRecovery = 0.95f };
                    break;
                case AIDifficulty.National:
                    Player.Attributes = new PlayerAttributes { moveSpeed = 4.25f, smashPower = 1.00f, netPrecision = 1.04f, maxStamina = 110f, staminaRecovery = 1.05f };
                    break;
                case AIDifficulty.WorldTop10:
                    Player.Attributes = new PlayerAttributes { moveSpeed = 4.78f, smashPower = 1.11f, netPrecision = 1.16f, maxStamina = 122f, staminaRecovery = 1.15f };
                    break;
                case AIDifficulty.Legend:
                    Player.Attributes = new PlayerAttributes { moveSpeed = 5.18f, smashPower = 1.21f, netPrecision = 1.26f, maxStamina = 135f, staminaRecovery = 1.22f };
                    break;
            }
            Player.Stamina = Player.Attributes.maxStamina;
        }

        private void Update()
        {
            if (Player == null || Shuttle == null || Player.IsHumanControlled) return;
            if (MatchManager.Instance != null && !MatchManager.Instance.IsRallyActive)
            {
                Player.SetMoveInput(Vector3.zero);
                _hasReactedToCurrentShot = false;
                _lastSeenHitterTeam = 0;
                return;
            }

            if (!Shuttle.IsInFlight)
            {
                Player.SetMoveInput(Vector3.zero);
                return;
            }

            // DEDICATED 2v2 DOUBLES PARTNER AI: Front-Back (ATTACK) & Side-by-Side (DEFENSE) + Human-Priority Ball Claiming!
            if (Player.IsDoublesPartner && MatchManager.Instance != null && MatchManager.Instance.HumanPlayer != null)
            {
                var mm = MatchManager.Instance;
                Vector3 pPos = mm.HumanPlayer.transform.position;
                bool headingToUs = Shuttle.Velocity.z < -0.1f && Shuttle.LastHitterTeam > 0;
                if (headingToUs)
                {
                    Vector3 landP = Shuttle.PredictLanding(out _);
                    float dPlayer = Vector2.Distance(new Vector2(pPos.x, pPos.z), new Vector2(landP.x, landP.z));
                    float dMe = Vector2.Distance(new Vector2(transform.position.x, transform.position.z), new Vector2(landP.x, landP.z));
                    bool humanSteppingIn = mm.HumanPlayer.Velocity.sqrMagnitude > 0.6f && dPlayer < 1.55f;

                    // Human Priority: Partner claims ONLY if at least 0.72m closer (or player is far > 2.65m)!
                    bool claim = !humanSteppingIn && (dMe + 0.72f < dPlayer || (dPlayer > 2.65f && dMe < dPlayer));
                    mm.PartnerIsClaiming = claim;
                    if (claim)
                    {
                        MoveToward(new Vector3(landP.x - 0.14f, 0f, landP.z - 0.22f));
                        if (Player.CanReachShuttle(Shuttle.transform.position, 0.25f) && Shuttle.transform.position.z < 0.15f)
                            ChooseAndExecuteTacticalShot(Shuttle.transform.position);
                        return;
                    }
                }
                else
                {
                    mm.PartnerIsClaiming = false;
                }

                // Dynamic Tactical Rotation (ATTACK = Front & Back | DEFENSE = Side-by-Side)
                Vector3 rotTarget;
                if (mm.DoublesTeamState == "ATTACK")
                {
                    if (pPos.z < -3.8f)
                        rotTarget = new Vector3(Mathf.Clamp(Shuttle.transform.position.x * 0.5f, -1.8f, 1.8f), 0f, -1.80f);
                    else
                        rotTarget = new Vector3(-pPos.x * 0.40f, 0f, -4.85f);
                }
                else
                {
                    rotTarget = new Vector3(pPos.x < 0f ? 1.50f : -1.50f, 0f, -3.85f);
                }
                MoveToward(rotTarget);
                return;
            }

            bool shuttleHeadingToMySide = (Player.TeamSide > 0 && Shuttle.Velocity.z > 0.1f) ||
                                          (Player.TeamSide < 0 && Shuttle.Velocity.z < -0.1f);

            // Detect new incoming shot -> simulate reaction delay & predict intercept point
            if (shuttleHeadingToMySide && Shuttle.LastHitterTeam != Player.TeamSide)
            {
                if (!_hasReactedToCurrentShot || _lastSeenHitterTeam != Shuttle.LastHitterTeam)
                {
                    _hasReactedToCurrentShot = true;
                    _lastSeenHitterTeam = Shuttle.LastHitterTeam;
                    bool isFastSmash = Shuttle.Velocity.magnitude > 52f;
                    float fatigueDelay = Player.StaminaRatio < 0.30f ? 0.06f : 0f;
                    float jsReward = (Player.TeamSide > 0 && MatchManager.Instance != null && MatchManager.Instance.LastPlayerWasSweetJumpSmash) ? 0.12f : 0f;
                    float baseReact = Difficulty switch
                    {
                        AIDifficulty.Club => 0.30f,
                        AIDifficulty.National => 0.20f,
                        AIDifficulty.WorldTop10 => 0.13f,
                        _ => isFastSmash ? 0.095f : 0.080f
                    };
                    _reactionTimer = baseReact + fatigueDelay + jsReward;
                    Player.TriggerSplitStep();
                }

                if (_reactionTimer > 0f)
                {
                    _reactionTimer -= Time.deltaTime;
                    Player.SetMoveInput(Vector3.zero);
                    return;
                }

                // Predict where shuttle lands or hits optimal reach height (~1.6m)
                Vector3 land = Shuttle.PredictLanding(out float timeToLand);
                Vector3 intercept = land;
                if (timeToLand > 0.35f)
                {
                    Vector3 earlier = Shuttle.SamplePositionAfterTime(timeToLand * 0.78f);
                    if (Mathf.Sign(earlier.z) == Player.TeamSide && earlier.y < 2.5f)
                        intercept = earlier;
                }

                // In doubles, let the closer/assigned partner take the shuttle while the other covers opposite zone
                if (IsDoubles && PartnerAI != null)
                {
                    float myDist = Vector2.Distance(new Vector2(transform.position.x, transform.position.z), new Vector2(intercept.x, intercept.z));
                    float partnerDist = Vector2.Distance(new Vector2(PartnerAI.transform.position.x, PartnerAI.transform.position.z), new Vector2(intercept.x, intercept.z));
                    if (myDist > partnerDist + 0.35f)
                    {
                        MoveToward(GetDoublesSupportPosition(intercept));
                        return;
                    }
                }

                // Offset slightly behind & left of shuttle so right-hand forehand strikes cleanly!
                Vector3 idealHitStand = new Vector3(intercept.x - 0.15f * -Player.TeamSide, 0f, intercept.z + 0.28f * Player.TeamSide);
                MoveToward(idealHitStand);

                // Realistic reach so Legend AI doesn't teleport-save sharp sideline smashes!
                float aiReach = Difficulty == AIDifficulty.Legend ? 0.19f : 0.22f;
                if (Player.CanReachShuttle(Shuttle.transform.position, aiReach))
                {
                    ChooseAndExecuteTacticalShot(Shuttle.transform.position);
                }
            }
            else
            {
                _hasReactedToCurrentShot = false;
                // Recover smoothly to center base
                Vector3 basePos = GetRecoveryBase();
                MoveToward(basePos);
            }
        }

        private Vector3 GetRecoveryBase()
        {
            if (!IsDoubles)
                return new Vector3(0f, 0f, 3.65f * Player.TeamSide);

            // Doubles: side-by-side defense vs front-back attack
            bool teamAttacking = Shuttle.LastHitterTeam == Player.TeamSide &&
                                 (Shuttle.LastShotType == ShotType.Smash || Shuttle.LastShotType == ShotType.Drop || Shuttle.LastShotType == ShotType.NetShot);
            if (teamAttacking)
                return new Vector3(0f, 0f, (IsFrontRoleInDoubles ? 1.85f : 4.75f) * Player.TeamSide);
            else
                return new Vector3(IsFrontRoleInDoubles ? -1.35f : 1.35f, 0f, 3.55f * Player.TeamSide);
        }

        private Vector3 GetDoublesSupportPosition(Vector3 partnerIntercept)
        {
            bool interceptNearNet = Mathf.Abs(partnerIntercept.z) < 2.6f;
            if (interceptNearNet)
                return new Vector3(-partnerIntercept.x * 0.4f, 0f, 4.65f * Player.TeamSide);
            else
                return new Vector3(-partnerIntercept.x * 0.3f, 0f, 1.95f * Player.TeamSide);
        }

        private void MoveToward(Vector3 target)
        {
            Vector3 diff = target - transform.position;
            diff.y = 0f;
            if (diff.magnitude < 0.16f)
                Player.SetMoveInput(Vector3.zero);
            else
                Player.SetMoveInput(diff.normalized);
        }

        private void ChooseAndExecuteTacticalShot(Vector3 sPos)
        {
            int oppSide = -Player.TeamSide;
            float hw = (IsDoubles ? CourtConstants.HalfWidthDoubles : CourtConstants.HalfWidthSingles) - 0.32f;
            Vector3 oppPos = PrimaryOpponent != null ? PrimaryOpponent.transform.position : new Vector3(0f, 0f, 3.6f * oppSide);

            // Aim away from opponent's X position!
            float targetX = oppPos.x > 0.25f ? Random.Range(-hw, -0.75f) :
                            (oppPos.x < -0.25f ? Random.Range(0.75f, hw) : (Random.value > 0.5f ? hw * 0.85f : -hw * 0.85f));

            ShotType chosen;
            float targetZ;

            bool highEnoughToSmash = sPos.y > 2.08f && Mathf.Abs(sPos.z) < 5.4f;
            bool oppDeep = Mathf.Abs(oppPos.z) > 4.55f;
            bool oppAtNet = Mathf.Abs(oppPos.z) < 2.65f;

            float smashChance = Difficulty switch
            {
                AIDifficulty.Club => 0.25f,
                AIDifficulty.National => 0.52f,
                AIDifficulty.WorldTop10 => 0.70f,
                _ => 0.82f
            };

            if (sPos.y < 1.15f)
            {
                // Player hugging net -> deep defensive Lift over head; Player deep -> tight Net Hairpin!
                if (!oppAtNet && Mathf.Abs(sPos.z) < 2.35f && oppDeep && Random.value < 0.58f)
                {
                    chosen = ShotType.NetShot;
                    targetZ = Random.Range(0.85f, 1.50f) * oppSide;
                }
                else
                {
                    chosen = ShotType.Lift;
                    targetZ = Random.Range(5.75f, 6.40f) * oppSide;
                }
            }
            else if (oppAtNet && Random.value < 0.78f)
            {
                // Player stands close to net -> AI prioritizes deep Clear to back baseline!
                chosen = ShotType.Clear;
                targetZ = Random.Range(5.85f, 6.40f) * oppSide;
            }
            else if (highEnoughToSmash && Random.value < smashChance)
            {
                chosen = ShotType.Smash;
                targetZ = Random.Range(2.9f, 4.9f) * oppSide;
            }
            else if (oppDeep && Random.value < 0.65f)
            {
                // Player stuck deep -> AI punishes with tight Drop shot!
                chosen = ShotType.Drop;
                targetZ = Random.Range(1.05f, 1.90f) * oppSide;
            }
            else if (Random.value < 0.55f)
            {
                chosen = ShotType.Clear;
                targetZ = Random.Range(5.4f, 6.3f) * oppSide;
            }
            else
            {
                chosen = ShotType.Drive;
                targetZ = Random.Range(3.9f, 5.4f) * oppSide;
            }

            // Balanced accuracy: Club rallies fairly inside court bounds without silly wild unforced errors!
            float err = Difficulty == AIDifficulty.Club ? 0.20f : (Difficulty == AIDifficulty.National ? 0.16f : 0.08f);
            Vector3 target = new Vector3(targetX + Random.Range(-err, err), 0f, targetZ + Random.Range(-err, err));
            if (Difficulty == AIDifficulty.Club)
            {
                float hwC = (IsDoubles ? CourtConstants.HalfWidthDoubles : CourtConstants.HalfWidthSingles) - 0.14f;
                target.x = Mathf.Clamp(target.x, -hwC, hwC);
                target.z = Mathf.Clamp(target.z, -(CourtConstants.HalfLength - 0.15f), CourtConstants.HalfLength - 0.15f);
            }
            bool useJumpSmash = chosen == ShotType.Smash && Difficulty >= AIDifficulty.WorldTop10 && Player.Stamina >= 22f;
            Player.TryHitShuttle(chosen, target, 0.30f, useJumpSmash);
        }
    }
}
