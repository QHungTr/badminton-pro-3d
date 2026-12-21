using System;
using UnityEngine;

namespace BadmintonPro
{
    /// <summary>
    /// Authentic aerodynamic feather shuttlecock physics:
    /// a(t) = g - (g / vt^2) * |v| * v
    /// Matches real feather shuttle rapid deceleration after smash and steep vertical drop!
    /// Also provides an exact numerical ballistic solver so aimed shots clear the net accurately.
    /// </summary>
    public class ShuttlePhysics : MonoBehaviour
    {
        public const float Gravity = 9.81f;
        public const float BaseTerminalVelocity = 6.55f; // Authentic Yonex AS-50 feather shuttle quadratic drag k = g/vt^2 (~0.229) for asymmetric parachute drop!

        [Header("State")]
        public Vector3 Velocity;
        public bool IsInFlight;
        public int LastHitterTeam; // -1 = Player side (Z < 0), +1 = Opponent side (Z > 0)
        public ShotType LastShotType;
        public float ShuttleWear = 100f; // 100% fresh -> 0% worn
        public float LastLaunchSpeedKmh;

        [Header("Visuals")]
        public Transform ShuttleVisual;
        public TrailRenderer FeatherTrail;
        public Transform ShadowBlob;
        public ParticleSystem HitSparkVfx;

        public event Action<Vector3, bool> OnFloorImpact; // position, hitNetFirst
        public event Action OnNetCordTouch;
        public event Action<bool> OnNetCordResult; // true = lucky roll-over across net, false = dead drop back

        private bool _touchedNetThisStroke;
        private bool _netResolvedThisStroke;
        private float _postHitFlipTimer;
        private Quaternion _flipStartRot;
        private float _flightAge;
        public float FlightAge => _flightAge;

        public float EffectiveTerminalVelocity
        {
            get
            {
                // Worn shuttle has slightly higher drag (lower terminal velocity)
                float wearFactor = Mathf.Lerp(0.90f, 1.0f, Mathf.Clamp01(ShuttleWear / 100f));
                return BaseTerminalVelocity * wearFactor;
            }
        }

        private void Awake()
        {
            if (FeatherTrail == null)
                FeatherTrail = GetComponentInChildren<TrailRenderer>();
        }

        public void PlaceOnServe(Vector3 pos)
        {
            IsInFlight = false;
            Velocity = Vector3.zero;
            transform.position = pos;
            if (FeatherTrail != null)
            {
                FeatherTrail.Clear();
                FeatherTrail.emitting = false;
            }
            UpdateShadow();
        }

        public void Launch(Vector3 startPos, Vector3 initialVelocity, int hitterTeam, ShotType shotType)
        {
            transform.position = startPos;
            Velocity = initialVelocity;
            IsInFlight = true;
            LastHitterTeam = hitterTeam;
            LastShotType = shotType;
            _touchedNetThisStroke = false;
            _netResolvedThisStroke = false;
            _flightAge = 0f;
            _postHitFlipTimer = 0.08f;
            _flipStartRot = transform.rotation;

            LastLaunchSpeedKmh = initialVelocity.magnitude * 3.6f;

            // Wear down shuttle realistically per stroke (smashes wear feathers faster)
            float wearCost = shotType == ShotType.Smash ? 2.4f : (shotType == ShotType.Clear ? 1.2f : 0.7f);
            ShuttleWear = Mathf.Max(10f, ShuttleWear - wearCost);

            if (FeatherTrail != null)
            {
                FeatherTrail.Clear();
                FeatherTrail.emitting = true;
                // Tiered Trail Color & Length by Shot Power:
                // Drop/Net -> short white | Clear/Lift -> cyan-blue | Drive -> light gold | Smash -> long fiery red/orange!
                Color c;
                if (shotType == ShotType.Smash)
                {
                    c = new Color(1f, 0.32f, 0.10f, 0.94f);
                    FeatherTrail.time = 0.28f;
                    FeatherTrail.startWidth = 0.095f;
                }
                else if (shotType == ShotType.Drive)
                {
                    c = new Color(1f, 0.88f, 0.35f, 0.78f);
                    FeatherTrail.time = 0.19f;
                    FeatherTrail.startWidth = 0.065f;
                }
                else if (shotType == ShotType.Clear || shotType == ShotType.Lift || shotType == ShotType.ServeHigh)
                {
                    c = new Color(0.32f, 0.90f, 1f, 0.72f);
                    FeatherTrail.time = 0.20f;
                    FeatherTrail.startWidth = 0.065f;
                }
                else
                {
                    c = new Color(0.94f, 0.97f, 1f, 0.45f);
                    FeatherTrail.time = 0.11f;
                    FeatherTrail.startWidth = 0.045f;
                }
                FeatherTrail.startColor = c;
                FeatherTrail.endColor = new Color(c.r, c.g, c.b, 0f);
            }

            if (HitSparkVfx != null)
            {
                HitSparkVfx.transform.position = startPos;
                HitSparkVfx.Play();
            }
        }

        public void ResetShuttleCondition()
        {
            ShuttleWear = 100f;
        }

        private void FixedUpdate()
        {
            if (!IsInFlight)
            {
                UpdateShadow();
                return;
            }

            // Sub-step integration (4 sub-steps per FixedUpdate) for razor-sharp net & line precision
            int subSteps = 4;
            float dt = Time.fixedDeltaTime / subSteps;
            float vt = EffectiveTerminalVelocity;
            float dragCoeff = Gravity / (vt * vt);

            for (int i = 0; i < subSteps; i++)
            {
                Vector3 oldPos = transform.position;
                Vector3 newPos = oldPos;
                StepPhysics(ref newPos, ref Velocity, dt, dragCoeff, _flightAge);
                _flightAge += dt;

                // Subtle lateral wobble if shuttle is heavily worn (< 40%)
                if (ShuttleWear < 40f)
                {
                    float wobble = (40f - ShuttleWear) * 0.018f;
                    Velocity.x += Mathf.Sin(_flightAge * 18f) * wobble * dt;
                }

                // Realistic Soft Nylon Net Collision + Probabilistic Top Net-Cord Trickle (NOT a brick wall!)
                if (!_netResolvedThisStroke && ((newPos.z <= 0f && oldPos.z >= 0f) || (newPos.z >= 0f && oldPos.z <= 0f)))
                {
                    float tCross = Mathf.Abs(oldPos.z) / (Mathf.Abs(oldPos.z) + Mathf.Abs(newPos.z) + 1e-6f);
                    Vector3 crossPos = Vector3.Lerp(oldPos, newPos, tCross);
                    float netH = CourtConstants.GetNetHeightAtX(crossPos.x);

                    if (Mathf.Abs(crossPos.x) <= CourtConstants.HalfWidthDoubles + 0.04f)
                    {
                        float hitSideSign = oldPos.z != 0f ? Mathf.Sign(oldPos.z) : Mathf.Sign(LastHitterTeam != 0 ? LastHitterTeam : -1);
                        if (crossPos.y < netH - 0.07f)
                        {
                            // Lower soft nylon mesh: shuttle tangles and drops almost straight down on hitting side!
                            _touchedNetThisStroke = true;
                            _netResolvedThisStroke = true;
                            newPos.z = hitSideSign * 0.05f;
                            Velocity = new Vector3(Velocity.x * 0.08f, -0.95f, hitSideSign * 0.12f);
                            OnNetCordTouch?.Invoke();
                        }
                        else if (crossPos.y <= netH + 0.035f)
                        {
                            // Clipped top white net cord tape! 58% lucky tumble over vs 42% dead drop back!
                            _touchedNetThisStroke = true;
                            _netResolvedThisStroke = true;
                            bool luckyRollOver = UnityEngine.Random.value < 0.58f;
                            OnNetCordTouch?.Invoke();
                            OnNetCordResult?.Invoke(luckyRollOver);
                            if (luckyRollOver)
                            {
                                newPos.z = -hitSideSign * 0.05f;
                                newPos.y = netH + 0.04f;
                                float overSpd = Mathf.Max(1.85f, Mathf.Abs(Velocity.z) * 0.34f);
                                Velocity = new Vector3(Velocity.x * 0.52f, Mathf.Max(1.15f, Velocity.y * 0.25f + 1.25f), -hitSideSign * overSpd);
                            }
                            else
                            {
                                newPos.z = hitSideSign * 0.05f;
                                Velocity = new Vector3(Velocity.x * 0.10f, -0.85f, hitSideSign * 0.16f);
                            }
                        }
                    }
                }

                transform.position = newPos;

                // Floor impact check (y <= 0.025m)
                if (transform.position.y <= 0.025f)
                {
                    Vector3 landPos = transform.position;
                    landPos.y = 0.025f;
                    transform.position = landPos;
                    IsInFlight = false;
                    Velocity = Vector3.zero;
                    if (FeatherTrail != null) FeatherTrail.emitting = false;
                    UpdateShadow();
                    OnFloorImpact?.Invoke(landPos, _touchedNetThisStroke);
                    return;
                }
            }

            // Orient shuttlecock cork nose (+Z) cleanly along velocity vector
            if (Velocity.sqrMagnitude > 0.05f)
            {
                Quaternion targetRot = Quaternion.LookRotation(Velocity.normalized, Vector3.up);
                if (_postHitFlipTimer > 0f)
                {
                    _postHitFlipTimer -= Time.fixedDeltaTime;
                    float alpha = 1f - Mathf.Clamp01(_postHitFlipTimer / 0.08f);
                    transform.rotation = Quaternion.Slerp(_flipStartRot, targetRot, alpha);
                }
                else
                {
                    transform.rotation = Quaternion.Slerp(transform.rotation, targetRot, 22f * Time.fixedDeltaTime);
                }
            }

            UpdateShadow();
        }

        private void UpdateShadow()
        {
            if (ShadowBlob != null)
            {
                // Ring 1: Raycast straight down to court floor at current shuttle (X, Z)
                float groundY = 0.014f;
                if (Physics.Raycast(transform.position, Vector3.down, out RaycastHit hit, 15f))
                    groundY = hit.point.y + 0.014f;
                ShadowBlob.position = new Vector3(transform.position.x, groundY, transform.position.z);
                float h = Mathf.Clamp(transform.position.y, 0f, 8f);
                float s = Mathf.Lerp(0.24f, 0.46f, h / 8f);
                ShadowBlob.localScale = new Vector3(s, 0.004f, s);
            }
        }

        private static void StepPhysics(ref Vector3 pos, ref Vector3 vel, float dt, float dragCoeff, float age)
        {
            float spd = vel.magnitude;
            Vector3 accel = new Vector3(0f, -Gravity, 0f) - dragCoeff * spd * vel;
            pos += vel * dt + 0.5f * accel * dt * dt;
            vel += accel * dt;
        }

        /// <summary>
        /// Simulate shuttle trajectory without mutating the scene (used by both AI prediction & Shot Ballistic Solver).
        /// </summary>
        public static Vector3 SimulateLanding(Vector3 startPos, Vector3 startVel, float vt, out float flightTime, out float netClearanceY)
        {
            Vector3 p = startPos;
            Vector3 v = startVel;
            float dt = 0.012f;
            float dragCoeff = Gravity / (vt * vt);
            flightTime = 0f;
            netClearanceY = -99f;

            for (int step = 0; step < 450; step++)
            {
                Vector3 prevP = p;
                StepPhysics(ref p, ref v, dt, dragCoeff, flightTime);
                flightTime += dt;

                if ((p.z <= 0f && prevP.z >= 0f) || (p.z >= 0f && prevP.z <= 0f))
                {
                    float t = Mathf.Abs(p.z) / (Mathf.Abs(p.z) + Mathf.Abs(prevP.z) + 1e-6f);
                    netClearanceY = Mathf.Lerp(prevP.y, p.y, t);
                }

                if (p.y <= 0.025f)
                {
                    p.y = 0.025f;
                    return p;
                }
            }
            return p;
        }

        /// <summary>
        /// Predict where the current active shuttle will land, or where it is at a given height/time.
        /// </summary>
        public Vector3 PredictLanding(out float timeToLand)
        {
            return SimulateLanding(transform.position, Velocity, EffectiveTerminalVelocity, out timeToLand, out _);
        }

        public Vector3 SamplePositionAfterTime(float targetTime)
        {
            Vector3 p = transform.position;
            Vector3 v = Velocity;
            float dt = 0.012f;
            float dragCoeff = Gravity / (EffectiveTerminalVelocity * EffectiveTerminalVelocity);
            float t = 0f;
            while (t < targetTime && p.y > 0.03f)
            {
                StepPhysics(ref p, ref v, dt, dragCoeff, t);
                t += dt;
            }
            return p;
        }

        /// <summary>
        /// Numerical ballistic solver: computes exact initial launch velocity from startPos to land accurately at targetXZ
        /// with realistic badminton shot arc (Clear, Drop, Smash, Drive, Lift, NetShot, ServeShort, ServeHigh).
        /// </summary>
        public Vector3 SolveShotVelocity(Vector3 startPos, Vector3 targetPos, ShotType shotType, float powerMultiplier = 1.0f)
        {
            float vt = EffectiveTerminalVelocity;
            Vector3 horiz = new Vector3(targetPos.x - startPos.x, 0f, targetPos.z - startPos.z);
            float dist = Mathf.Max(0.5f, horiz.magnitude);
            Vector3 dirXZ = horiz / dist;
            float netH = CourtConstants.GetNetHeightAtX((startPos.x + targetPos.x) * 0.5f);

            // 1. SMASH: Pure steep downward laser (NO rainbow sky-arc!)
            if (shotType == ShotType.Smash)
            {
                bool isHigh = startPos.y > 1.75f;
                float smashTime = (startPos.y > 2.35f ? 0.36f : 0.45f) / Mathf.Clamp(Mathf.Sqrt(powerMultiplier), 0.85f, 1.25f);
                float dragK = Gravity / (vt * vt);
                float vx = (horiz.x / smashTime) * (1f + dragK * dist * 1.15f);
                float vz = (horiz.z / smashTime) * (1f + dragK * dist * 1.15f);
                float vy = (targetPos.y - startPos.y) / smashTime + 0.32f * Gravity * smashTime;
                if (isHigh) vy = Mathf.Min(vy, startPos.y > 2.35f ? -5.6f : -3.2f);
                Vector3 bestV = new Vector3(vx, vy, vz);
                float lo = 0.30f, hi = 1.55f;
                for (int it = 0; it < 12; it++)
                {
                    float m = (lo + hi) * 0.5f;
                    Vector3 simLand = SimulateLanding(startPos, new Vector3(vx * m, vy, vz * m), vt, out _, out _);
                    float achieved = Vector3.Dot(new Vector3(simLand.x - startPos.x, 0f, simLand.z - startPos.z), dirXZ);
                    bestV = new Vector3(vx * m, vy, vz * m);
                    if (achieved < dist) lo = m; else hi = m;
                }
                SimulateLanding(startPos, bestV, vt, out _, out float cY);
                if (cY > -10f && cY < netH + 0.03f)
                    bestV.y += (netH + 0.06f - cY) * 3.8f;
                return bestV;
            }

            // Choose biomechanical elevation angle & base speed per distinct shot trajectory
            float elevDeg;
            float minSpeed, maxSpeed;

            switch (shotType)
            {
                case ShotType.Drive:
                    elevDeg = startPos.y > 1.65f ? 2.0f : 8.0f;
                    minSpeed = 28f;
                    maxSpeed = 75f * powerMultiplier;
                    break;
                case ShotType.Drop:
                    elevDeg = startPos.y > 1.9f ? 2.5f : 14.0f;
                    minSpeed = 8f;
                    maxSpeed = 34f;
                    break;
                case ShotType.NetShot:
                    elevDeg = 40f;
                    minSpeed = 5.5f;
                    maxSpeed = 24f;
                    break;
                case ShotType.Lift:
                    elevDeg = 54f;
                    minSpeed = 16f;
                    maxSpeed = 48f;
                    break;
                case ShotType.ServeShort:
                    elevDeg = 18f;
                    minSpeed = 9f;
                    maxSpeed = 24f;
                    break;
                case ShotType.ServeHigh:
                    elevDeg = 60f;
                    minSpeed = 20f;
                    maxSpeed = 52f;
                    break;
                case ShotType.Clear:
                default:
                    elevDeg = 46f;
                    minSpeed = 18f;
                    maxSpeed = 54f * powerMultiplier;
                    break;
            }

            // Binary search speed so range along dirXZ matches dist cleanly, and nudge angle if needed to clear the net!
            for (int angleTry = 0; angleTry < 5; angleTry++)
            {
                float rad = elevDeg * Mathf.Deg2Rad;
                Vector3 unitLaunch = (dirXZ * Mathf.Cos(rad) + Vector3.up * Mathf.Sin(rad)).normalized;

                float lo = minSpeed, hi = maxSpeed;
                float bestSpeed = (lo + hi) * 0.5f;
                float bestClearY = 0f;

                for (int iter = 0; iter < 14; iter++)
                {
                    float mid = (lo + hi) * 0.5f;
                    Vector3 land = SimulateLanding(startPos, unitLaunch * mid, vt, out _, out float clearY);
                    float achievedDist = Vector3.Dot(new Vector3(land.x - startPos.x, 0f, land.z - startPos.z), dirXZ);
                    bestSpeed = mid;
                    bestClearY = clearY;

                    if (achievedDist < dist)
                        lo = mid;
                    else
                        hi = mid;
                }

                float reqNetH = CourtConstants.GetNetHeightAtX(Mathf.Lerp(startPos.x, targetPos.x, 0.5f)) + 0.05f;
                if (bestClearY >= reqNetH || bestClearY < -10f) // cleared net (or shot stayed on same side)
                {
                    return unitLaunch * bestSpeed;
                }

                // Slightly raise elevation angle so it clears the net tape cleanly!
                elevDeg += (shotType == ShotType.Smash || shotType == ShotType.Drive) ? 3.5f : 5.0f;
            }

            float finalRad = elevDeg * Mathf.Deg2Rad;
            Vector3 fallbackDir = (dirXZ * Mathf.Cos(finalRad) + Vector3.up * Mathf.Sin(finalRad)).normalized;
            return fallbackDir * ((minSpeed + maxSpeed) * 0.55f);
        }
    }
}
