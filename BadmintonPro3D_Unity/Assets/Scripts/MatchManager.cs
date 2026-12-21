using System.Collections;
using UnityEngine;

namespace BadmintonPro
{
    public class MatchManager : MonoBehaviour
    {
        public static MatchManager Instance { get; private set; }

        [Header("Scene References")]
        public ShuttlePhysics Shuttle;
        public CameraController CamCtrl;
        public Transform AimReticle;
        public Transform ImpactMarker;
        public Transform TrainingTargetRing;
        public Transform LandingRingOuter;
        public Transform LandingRingInner;
        public Transform HitShockwave;
        public GameObject RacketPrefab;
        public GameObject[] AthletePrefabs; // 0: Male_Red, 1: Male_Blue, 2: Female_Gold, 3: Female_Teal
        public RuntimeAnimatorController PlayerAnimController;

        [Header("Match State")]
        public GameMode CurrentMode = GameMode.QuickMatchSingles;
        public AIDifficulty CurrentDifficulty = AIDifficulty.National;
        public TrainingType CurrentTraining = TrainingType.SmashTarget;
        public int CurrentTourIndex = 0;

        public int PlayerScore { get; private set; }
        public int OpponentScore { get; private set; }
        public int PlayerSets { get; private set; }
        public int OpponentSets { get; private set; }
        public int ServingTeam { get; private set; } = -1; // -1 player, +1 opponent
        public bool IsRallyActive { get; private set; }
        public bool IsWaitingForPlayerServe { get; private set; }
        public int PlayerChallengesLeft { get; private set; } = 2;
        public bool CanChallengeLastCall { get; private set; }
        public bool IsMatchOver { get; private set; }
        public bool IsPaused { get; private set; }
        public int TrainingHits { get; private set; }
        public int TrainingAttempts { get; private set; }
        public bool IsMenuDemo { get; private set; }
        public bool PointReplayEnabled { get; private set; } = true;
        public bool IsReplayActive { get; private set; }
        public string DoublesTeamState { get; set; } = "ATTACK";
        public bool PartnerIsClaiming { get; set; }
        public bool IsWaitingForPartnerServe { get; private set; }
        public bool IsPowerCharging { get; private set; }
        public float PowerHoldTime { get; private set; }
        public float CurrentPowerRatio { get; private set; } = 0.65f;
        public float PowerFlashTimer { get; private set; }
        public float LastLineDistMM { get; private set; } = 5.0f;
        public bool LastPlayerWasSweetJumpSmash { get; private set; }
        public AIDifficulty DefaultDifficulty { get; private set; } = AIDifficulty.National;
        private bool _playerOnRight = true;
        private bool _opp1OnRight = true;
        private readonly System.Collections.Generic.List<Vector3> _hawkEyeTrail = new System.Collections.Generic.List<Vector3>(90);
        private float _demoServeTimer;
        public event System.Action<bool> OnPauseChanged;
        public event System.Action<bool> OnReplayStateChanged;

        private struct ReplayFrame
        {
            public Vector3 sPos;
            public Quaternion sRot;
            public Vector3 pPos;
            public Vector3 oPos;
        }
        private readonly System.Collections.Generic.List<ReplayFrame> _replayFrames = new System.Collections.Generic.List<ReplayFrame>(80);
        private float _replaySampleAccum;
        private float _replayPlayIdx;
        private Vector3 _savedPPos, _savedOPos, _savedSPos;

        public BadmintonPlayerController HumanPlayer { get; private set; }
        public BadmintonPlayerController PrimaryOpponent { get; private set; }
        private BadmintonPlayerController _partnerPlayer;
        private BadmintonPlayerController _secondOpponent;

        // Input state from HUD / Keyboard
        private Vector2 _joystickMove;
        private Vector2 _aimOffset = Vector2.zero; // [-1..1] lateral, [-1..1] depth
        private float _footworkAssist = 0f; // Default OFF (0%): player NEVER auto-moves unless user presses input!
        public float FootworkAssist => _footworkAssist;
        private Renderer _landingOuterRend;
        private Renderer _landingInnerRend;
        private float _shockwaveTimer;
        // Pure Badminton / Badminton 27 0.40s Shot Input Buffer!
        private bool _hasQueuedShot;
        private ShotType _queuedShot;
        private bool _queuedJumpSmash;
        private bool _queuedDive;
        private float _queuedTTL;
        public int ArenaThemeIndex { get; private set; } = 4; // Default Super 1000 All England dark theater!
        private Vector3 _lastImpactPos;
        private bool _lastImpactWasIn;
        private int _lastPointWinner;
        private bool _isCurrentStrokeServe;
        private bool _serveFromRightBox;
        private bool _intervalShownThisSet;
        private float _trainingTimer;
        private Vector3 _trainingTargetPos;

        public event System.Action OnScoreUpdated;
        public event System.Action<string, Color> OnBannerMessage;
        public event System.Action<bool> OnMatchEnded;
        public event System.Action<float> OnSmashSpeedRecorded;

        private void Awake()
        {
            if (Instance != null && Instance != this) { Destroy(gameObject); return; }
            Instance = this;
        }

        private void Start()
        {
            if (Shuttle != null)
            {
                Shuttle.OnFloorImpact += HandleFloorImpact;
                Shuttle.OnNetCordTouch += () => AudioManager.Instance?.PlayNetHit();
                Shuttle.OnNetCordResult += HandleNetCordResult;
            }
            if (AimReticle != null) AimReticle.gameObject.SetActive(false);
            if (ImpactMarker != null) ImpactMarker.gameObject.SetActive(false);
            if (TrainingTargetRing != null) TrainingTargetRing.gameObject.SetActive(false);
            if (LandingRingOuter != null)
            {
                _landingOuterRend = LandingRingOuter.GetComponent<Renderer>();
                LandingRingOuter.gameObject.SetActive(false);
            }
            if (LandingRingInner != null)
            {
                _landingInnerRend = LandingRingInner.GetComponent<Renderer>();
                LandingRingInner.gameObject.SetActive(false);
            }
            if (HitShockwave != null) HitShockwave.gameObject.SetActive(false);

            _footworkAssist = PlayerPrefs.GetFloat("FootworkAssistV3", 0f);
            PointReplayEnabled = PlayerPrefs.GetInt("PointReplayEnabled", 1) == 1;
            DefaultDifficulty = (AIDifficulty)Mathf.Clamp(PlayerPrefs.GetInt("DefaultDifficulty", 1), 0, 3);
            ArenaThemeIndex = PlayerPrefs.GetInt("ArenaTheme", 4);
            ApplyArenaTheme(ArenaThemeIndex);
        }

        public AIDifficulty CycleDefaultDifficulty()
        {
            DefaultDifficulty = (AIDifficulty)(((int)DefaultDifficulty + 1) % 4);
            PlayerPrefs.SetInt("DefaultDifficulty", (int)DefaultDifficulty);
            PlayerPrefs.Save();
            return DefaultDifficulty;
        }

        public bool TogglePointReplay()
        {
            PointReplayEnabled = !PointReplayEnabled;
            PlayerPrefs.SetInt("PointReplayEnabled", PointReplayEnabled ? 1 : 0);
            PlayerPrefs.Save();
            return PointReplayEnabled;
        }

        private void HandleNetCordResult(bool luckyRollOver)
        {
            if (IsMenuDemo) return;
            if (luckyRollOver)
                OnBannerMessage?.Invoke("CẠP LƯỚI ĂN MAY! (NET CORD)", new Color(1f, 0.84f, 0.28f));
            else
                OnBannerMessage?.Invoke("CẠP LƯỚI RƠI XUỐNG!", new Color(1f, 0.36f, 0.30f));
        }

        public void CycleArenaTheme()
        {
            ArenaThemeIndex = (ArenaThemeIndex + 1) % 6;
            PlayerPrefs.SetInt("ArenaTheme", ArenaThemeIndex);
            ApplyArenaTheme(ArenaThemeIndex);
        }

        public string GetArenaThemeName() => ArenaThemeIndex switch
        {
            0 => "SUPER 100 • VIETNAM OPEN",
            1 => "SUPER 300 • THAILAND MASTERS",
            2 => "SUPER 500 • MALAYSIA OPEN",
            3 => "SUPER 750 • DENMARK OPEN",
            4 => "SUPER 1000 • ALL ENGLAND",
            _ => "BWF WORLD TOUR FINALS"
        };

        public void ApplyArenaTheme(int idx)
        {
            ArenaThemeIndex = ((idx % 6) + 6) % 6;
            Color bg, wall, crowd, court;
            switch (ArenaThemeIndex)
            {
                case 0: bg = new Color(0.02f, 0.04f, 0.08f); wall = new Color(0.05f, 0.09f, 0.15f); crowd = new Color(0.24f, 0.30f, 0.38f); court = new Color(0.68f, 0.88f, 0.80f); break;
                case 1: bg = new Color(0.02f, 0.03f, 0.09f); wall = new Color(0.04f, 0.07f, 0.16f); crowd = new Color(0.22f, 0.26f, 0.40f); court = new Color(0.62f, 0.86f, 0.84f); break;
                case 2: bg = new Color(0.02f, 0.03f, 0.07f); wall = new Color(0.06f, 0.08f, 0.14f); crowd = new Color(0.26f, 0.26f, 0.36f); court = new Color(0.62f, 0.85f, 0.74f); break;
                case 3: bg = new Color(0.015f, 0.025f, 0.07f); wall = new Color(0.03f, 0.06f, 0.13f); crowd = new Color(0.20f, 0.25f, 0.36f); court = new Color(0.58f, 0.78f, 0.88f); break;
                case 4: bg = new Color(0.03f, 0.02f, 0.08f); wall = new Color(0.07f, 0.05f, 0.15f); crowd = new Color(0.26f, 0.22f, 0.38f); court = new Color(0.62f, 0.84f, 0.78f); break;
                default: bg = new Color(0.06f, 0.015f, 0.035f); wall = new Color(0.11f, 0.035f, 0.07f); crowd = new Color(0.32f, 0.19f, 0.24f); court = new Color(0.62f, 0.82f, 0.74f); break;
            }
            if (Camera.main != null) Camera.main.backgroundColor = bg;
            var arena = GameObject.Find("BadmintonArena");
            if (arena != null)
            {
                foreach (var r in arena.GetComponentsInChildren<Renderer>())
                {
                    if (r.sharedMaterial == null) continue;
                    string mn = r.sharedMaterial.name;
                    if (mn.Contains("ArenaWall")) r.material.color = wall;
                    else if (mn.Contains("StadiumCrowd")) r.material.color = crowd;
                    else if (mn.Contains("CourtSurface")) r.material.color = court;
                }
            }
        }

        public void SetMoveJoystick(Vector2 dir) => _joystickMove = dir;
        public void SetAimBias(Vector2 aim) => _aimOffset = new Vector2(Mathf.Clamp(aim.x, -1f, 1f), Mathf.Clamp(aim.y, -1f, 1f));
        public void SetFootworkAssist(float val)
        {
            _footworkAssist = Mathf.Clamp01(val);
            PlayerPrefs.SetFloat("FootworkAssistV3", _footworkAssist);
        }
        public float CycleFootworkAssist()
        {
            if (_footworkAssist <= 0.05f) SetFootworkAssist(0.55f);
            else if (_footworkAssist < 0.80f) SetFootworkAssist(0.85f);
            else SetFootworkAssist(0f);
            return _footworkAssist;
        }

        public int KnockoutRound { get; private set; } = 0; // 0: QF, 1: SF, 2: Final

        public void SetPaused(bool paused)
        {
            if (IsMenuDemo || IsMatchOver) paused = false;
            IsPaused = paused;
            Time.timeScale = IsPaused ? 0f : 1f;
            OnPauseChanged?.Invoke(IsPaused);
        }

        public void TogglePause() => SetPaused(!IsPaused);

        public void StartMenuExhibition()
        {
            SetPaused(false);
            IsMenuDemo = true;
            IsMatchOver = false;
            IsWaitingForPlayerServe = false;
            ClearSpawnedPlayers();

            HumanPlayer = SpawnAthlete(0, new Vector3(0.7f, 0f, -3.4f), -1, false, "DemoPlayerA");
            PrimaryOpponent = SpawnAthlete(1, new Vector3(-0.7f, 0f, 3.4f), 1, false, "DemoPlayerB");

            var aiA = HumanPlayer.gameObject.AddComponent<BadmintonAI>();
            aiA.Player = HumanPlayer; aiA.Shuttle = Shuttle; aiA.PrimaryOpponent = PrimaryOpponent;
            aiA.ConfigureDifficulty(AIDifficulty.WorldTop10);

            var aiB = PrimaryOpponent.gameObject.AddComponent<BadmintonAI>();
            aiB.Player = PrimaryOpponent; aiB.Shuttle = Shuttle; aiB.PrimaryOpponent = HumanPlayer;
            aiB.ConfigureDifficulty(AIDifficulty.WorldTop10);

            if (AimReticle != null) AimReticle.gameObject.SetActive(false);
            if (ImpactMarker != null) ImpactMarker.gameObject.SetActive(false);
            if (TrainingTargetRing != null) TrainingTargetRing.gameObject.SetActive(false);
            if (LandingRingOuter != null) LandingRingOuter.gameObject.SetActive(false);
            if (LandingRingInner != null) LandingRingInner.gameObject.SetActive(false);
            if (CamCtrl != null) { CamCtrl.IsMenuCinematic = true; CamCtrl.Shuttle = Shuttle; }

            IsRallyActive = true;
            _demoServeTimer = 0.25f;
        }

        public void StartGame(GameMode mode, AIDifficulty diff, int tourIdx = 0, TrainingType trainType = TrainingType.SmashTarget)
        {
            SetPaused(false);
            IsMenuDemo = false;
            CurrentMode = mode;
            CurrentDifficulty = diff;
            CurrentTourIndex = tourIdx;
            CurrentTraining = trainType;

            if (mode == GameMode.CareerMatch && tourIdx >= 0 && tourIdx < CareerAndProgression.Tournaments.Length)
                CurrentDifficulty = CareerAndProgression.Tournaments[tourIdx].difficulty;

            ClearSpawnedPlayers();
            SpawnParticipants();

            PlayerScore = 0;
            OpponentScore = 0;
            PlayerSets = 0;
            OpponentSets = 0;
            PlayerChallengesLeft = 2; // Official BWF: 2 challenges per set
            _intervalShownThisSet = false;
            _isCurrentStrokeServe = false;
            _playerOnRight = true;
            _opp1OnRight = true;
            DoublesTeamState = "ATTACK";
            PartnerIsClaiming = false;
            IsWaitingForPartnerServe = false;
            IsPowerCharging = false;
            IsMatchOver = false;
            ServingTeam = -1;
            TrainingHits = 0;
            TrainingAttempts = 0;
            Shuttle.ResetShuttleCondition();

            if (CamCtrl != null)
            {
                CamCtrl.IsMenuCinematic = false;
                CamCtrl.IsDoublesMode = (mode == GameMode.QuickMatchDoubles);
                CamCtrl.FollowTarget = HumanPlayer.transform;
                CamCtrl.PlayerCtrl = HumanPlayer;
                CamCtrl.Shuttle = Shuttle;
                CamCtrl.ExitHawkEye();
            }

            if (TrainingTargetRing != null)
                TrainingTargetRing.gameObject.SetActive(mode == GameMode.TrainingDrill);
            if (AimReticle != null)
                AimReticle.gameObject.SetActive(true);

            OnScoreUpdated?.Invoke();

            if (mode == GameMode.TrainingDrill)
                PrepareTrainingDrill();
            else
                PrepareServe();
        }

        private void ClearSpawnedPlayers()
        {
            if (HumanPlayer != null) Destroy(HumanPlayer.gameObject);
            if (PrimaryOpponent != null) Destroy(PrimaryOpponent.gameObject);
            if (_partnerPlayer != null) Destroy(_partnerPlayer.gameObject);
            if (_secondOpponent != null) Destroy(_secondOpponent.gameObject);
        }

        private BadmintonPlayerController SpawnAthlete(int prefabIdx, Vector3 pos, int teamSide, bool isHuman, string objName)
        {
            GameObject prefab = (AthletePrefabs != null && AthletePrefabs.Length > 0)
                ? AthletePrefabs[Mathf.Clamp(prefabIdx, 0, AthletePrefabs.Length - 1)]
                : GameObject.CreatePrimitive(PrimitiveType.Capsule);

            GameObject go = Instantiate(prefab, pos, Quaternion.LookRotation(teamSide < 0 ? Vector3.forward : Vector3.back));
            go.name = objName;

            Animator anim = go.GetComponentInChildren<Animator>();
            if (anim != null && PlayerAnimController != null)
            {
                anim.runtimeAnimatorController = PlayerAnimController;
                anim.applyRootMotion = false;
            }

            var ctrl = go.AddComponent<BadmintonPlayerController>();
            ctrl.TeamSide = teamSide;
            ctrl.IsHumanControlled = isHuman;
            ctrl.RacketPrefab = RacketPrefab;
            ctrl.Shuttle = Shuttle;
            ctrl.Anim = anim;

            if (isHuman)
            {
                ctrl.Attributes = CareerAndProgression.BuildPlayerAttributes();
                ctrl.OnHitImpact += HandleHumanHitImpact;
            }

            return ctrl;
        }

        private void HandleHumanHitImpact(ShotType shot, Vector3 impactPos, bool isJumpSmash, bool isBackhand, bool isDive)
        {
            _isCurrentStrokeServe = false;
            if (CurrentMode == GameMode.QuickMatchDoubles)
            {
                DoublesTeamState = (shot == ShotType.Clear || shot == ShotType.Lift || shot == ShotType.ServeHigh) ? "DEFENSE" : "ATTACK";
            }
            if (isJumpSmash)
            {
                CamCtrl?.TriggerShake(0.11f, 0.14f);
                TriggerSmashImpactFeedback(impactPos, 0.055f);
                OnBannerMessage?.Invoke("NHẢY ĐẬP SẤM SÉT! (JUMP SMASH)", new Color(1f, 0.42f, 0.15f));
                OnSmashSpeedRecorded?.Invoke(Shuttle.LastLaunchSpeedKmh);
            }
            else if (isDive)
            {
                CamCtrl?.TriggerShake(0.07f, 0.10f);
                OnBannerMessage?.Invoke("BAY NGƯỜI CỨU CẦU! (DIVE RESCUE)", new Color(0.72f, 0.45f, 1f));
            }
            else if (isBackhand)
            {
                OnBannerMessage?.Invoke("TRÁI TAY CHUẨN (BACKHAND)!", new Color(1f, 0.85f, 0.25f));
            }
            else if (shot == ShotType.Smash)
            {
                CamCtrl?.TriggerShake(0.075f, 0.10f);
                TriggerSmashImpactFeedback(impactPos, 0.042f);
                OnSmashSpeedRecorded?.Invoke(Shuttle.LastLaunchSpeedKmh);
            }
            else if (shot == ShotType.Drive || shot == ShotType.Clear)
            {
                StartCoroutine(HitstopRoutine(0.024f));
            }
        }

        private void SpawnParticipants()
        {
            int pIdx = CareerAndProgression.SelectedAthleteIndex;
            int oppIdx = (pIdx == 1) ? 0 : 1;
            if (CurrentMode == GameMode.CareerMatch)
            {
                string mName = CareerAndProgression.Tournaments[CurrentTourIndex].opponentModelName;
                if (mName.Contains("Gold")) oppIdx = 2;
                else if (mName.Contains("Teal")) oppIdx = 3;
            }

            bool doubles = CurrentMode == GameMode.QuickMatchDoubles;
            HumanPlayer = SpawnAthlete(pIdx, new Vector3(doubles ? -1.3f : 0f, 0f, -3.5f), -1, true, "HumanPlayer");
            PrimaryOpponent = SpawnAthlete(oppIdx, new Vector3(doubles ? 1.3f : 0f, 0f, 3.5f), 1, false, "Opponent1");

            var oppAI = PrimaryOpponent.gameObject.AddComponent<BadmintonAI>();
            oppAI.Player = PrimaryOpponent;
            oppAI.Shuttle = Shuttle;
            oppAI.PrimaryOpponent = HumanPlayer;
            oppAI.IsDoubles = doubles;
            oppAI.IsFrontRoleInDoubles = false;
            oppAI.ConfigureDifficulty(CurrentDifficulty);

            if (doubles)
            {
                _partnerPlayer = SpawnAthlete((pIdx + 2) % AthletePrefabs.Length, new Vector3(1.3f, 0f, -4.6f), -1, false, "PartnerAI");
                _partnerPlayer.IsDoublesPartner = true;
                var partAI = _partnerPlayer.gameObject.AddComponent<BadmintonAI>();
                partAI.Player = _partnerPlayer;
                partAI.Shuttle = Shuttle;
                partAI.PrimaryOpponent = PrimaryOpponent;
                partAI.IsDoubles = true;
                partAI.IsFrontRoleInDoubles = true;
                partAI.ConfigureDifficulty(AIDifficulty.WorldTop10);

                _secondOpponent = SpawnAthlete((oppIdx + 1) % AthletePrefabs.Length, new Vector3(-1.3f, 0f, 2.2f), 1, false, "Opponent2");
                var opp2AI = _secondOpponent.gameObject.AddComponent<BadmintonAI>();
                opp2AI.Player = _secondOpponent;
                opp2AI.Shuttle = Shuttle;
                opp2AI.PrimaryOpponent = HumanPlayer;
                opp2AI.IsDoubles = true;
                opp2AI.IsFrontRoleInDoubles = true;
                opp2AI.PartnerAI = oppAI;
                oppAI.PartnerAI = opp2AI;
                opp2AI.ConfigureDifficulty(CurrentDifficulty);
            }
        }

        private void PrepareServe()
        {
            if (IsMatchOver) return;
            IsRallyActive = false;
            IsReplayActive = false;
            IsWaitingForPartnerServe = false;
            PartnerIsClaiming = false;
            IsPowerCharging = false;
            _replayFrames.Clear();
            _hawkEyeTrail.Clear();
            OnReplayStateChanged?.Invoke(false);
            CamCtrl?.ExitPointReplay();
            CanChallengeLastCall = false;
            if (ImpactMarker != null) ImpactMarker.gameObject.SetActive(false);
            if (AimReticle != null && CurrentMode != GameMode.TrainingDrill) AimReticle.gameObject.SetActive(true);
            CamCtrl?.ExitHawkEye();

            bool doubles = CurrentMode == GameMode.QuickMatchDoubles;
            int serverScore = ServingTeam < 0 ? PlayerScore : OpponentScore;
            bool rightBox = (serverScore % 2) == 0;

            if (doubles && _partnerPlayer != null && _secondOpponent != null)
            {
                // OFFICIAL BWF 2v2 DOUBLES 4-PLAYER SERVE ROTATION & TACTICAL STARTING POSITIONS!
                bool playerTeamServes = ServingTeam < 0;
                bool humanIsServer = playerTeamServes && (_playerOnRight == rightBox);
                bool partnerIsServer = playerTeamServes && !humanIsServer;
                bool opp1IsServer = !playerTeamServes && (_opp1OnRight == rightBox);

                float pSign = _playerOnRight ? 1f : -1f;
                float partSign = -pSign;
                float o1Sign = _opp1OnRight ? -1f : 1f;
                float o2Sign = -o1Sign;

                if (humanIsServer)
                {
                    HumanPlayer.ResetToPosition(new Vector3(pSign * 0.68f, 0f, -2.18f));
                    _partnerPlayer.ResetToPosition(new Vector3(-pSign * 0.50f, 0f, -4.65f));
                }
                else if (partnerIsServer)
                {
                    _partnerPlayer.ResetToPosition(new Vector3(partSign * 0.68f, 0f, -2.18f));
                    HumanPlayer.ResetToPosition(new Vector3(-partSign * 0.50f, 0f, -4.65f));
                }
                else
                {
                    bool humanIsRec = (_playerOnRight == rightBox);
                    HumanPlayer.ResetToPosition(new Vector3(pSign * (humanIsRec ? 1.45f : 1.50f), 0f, humanIsRec ? -3.00f : -4.25f));
                    _partnerPlayer.ResetToPosition(new Vector3(partSign * (!humanIsRec ? 1.45f : 1.50f), 0f, !humanIsRec ? -3.00f : -4.25f));
                }

                if (!playerTeamServes)
                {
                    if (opp1IsServer)
                    {
                        PrimaryOpponent.ResetToPosition(new Vector3(o1Sign * 0.68f, 0f, 2.18f));
                        _secondOpponent.ResetToPosition(new Vector3(-o1Sign * 0.50f, 0f, 4.65f));
                    }
                    else
                    {
                        _secondOpponent.ResetToPosition(new Vector3(o2Sign * 0.68f, 0f, 2.18f));
                        PrimaryOpponent.ResetToPosition(new Vector3(-o2Sign * 0.50f, 0f, 4.65f));
                    }
                }
                else
                {
                    bool o1IsRec = (_opp1OnRight == rightBox);
                    PrimaryOpponent.ResetToPosition(new Vector3(o1Sign * (o1IsRec ? 1.45f : 1.50f), 0f, o1IsRec ? 3.00f : 4.25f));
                    _secondOpponent.ResetToPosition(new Vector3(o2Sign * (!o1IsRec ? 1.45f : 1.50f), 0f, !o1IsRec ? 3.00f : 4.25f));
                }

                string boxLbl = rightBox ? "Ô PHẢI (CHẴN)" : "Ô TRÁI (LẺ)";
                if (humanIsServer)
                {
                    Shuttle.PlaceOnServe(new Vector3(HumanPlayer.transform.position.x + 0.18f, 1.02f, HumanPlayer.transform.position.z + 0.30f));
                    HumanPlayer.SetRacketGrip("serve");
                    IsWaitingForPlayerServe = true;
                    OnBannerMessage?.Invoke($"2v2 BẠN GIAO CẦU {boxLbl} • Ô NGẮN ĐÔI (5.94m)!", new Color(0.2f, 0.92f, 0.75f));
                }
                else if (partnerIsServer)
                {
                    Shuttle.PlaceOnServe(new Vector3(_partnerPlayer.transform.position.x + 0.18f, 1.02f, _partnerPlayer.transform.position.z + 0.30f));
                    _partnerPlayer.SetRacketGrip("serve");
                    IsWaitingForPlayerServe = false;
                    IsWaitingForPartnerServe = true;
                    OnBannerMessage?.Invoke($"ĐỒNG ĐỘI GIAO CẦU {boxLbl} • BẠN BỌC LÓT SÂN SAU!", new Color(0.30f, 0.90f, 1f));
                    StartCoroutine(DoublesPartnerServeRoutine(rightBox));
                }
                else
                {
                    var srvOpp = opp1IsServer ? PrimaryOpponent : _secondOpponent;
                    Shuttle.PlaceOnServe(new Vector3(srvOpp.transform.position.x - 0.18f, 1.02f, srvOpp.transform.position.z - 0.30f));
                    srvOpp.SetRacketGrip("serve");
                    IsWaitingForPlayerServe = false;
                    StartCoroutine(AIServeRoutine(srvOpp.transform.position.x, srvOpp));
                }
                return;
            }

            float boxX = rightBox ? 1.15f : -1.15f;

            if (ServingTeam < 0)
            {
                // Player serves from near side (Z = -2.35)
                HumanPlayer.ResetToPosition(new Vector3(boxX, 0f, -2.35f));
                PrimaryOpponent.ResetToPosition(new Vector3(-boxX, 0f, 3.65f));
                if (doubles && _partnerPlayer != null && _secondOpponent != null)
                {
                    _partnerPlayer.ResetToPosition(new Vector3(-boxX, 0f, -4.5f));
                    _secondOpponent.ResetToPosition(new Vector3(boxX, 0f, 4.4f));
                }
                Shuttle.PlaceOnServe(new Vector3(boxX + 0.18f, 1.02f, -2.03f));
                HumanPlayer.SetRacketGrip("serve");
                IsWaitingForPlayerServe = true;
                string boxLbl = rightBox ? "Ô PHẢI (CHẴN)" : "Ô TRÁI (LẺ)";
                OnBannerMessage?.Invoke($"GIAO CẦU CHÉO {boxLbl} • DƯỚI THẮT LƯNG • KHÔNG DẪM VẠCH", new Color(0.2f, 0.92f, 0.75f));
            }
            else
            {
                // Opponent serves from far side (Z = +2.35)
                float farBoxX = rightBox ? -1.15f : 1.15f;
                PrimaryOpponent.ResetToPosition(new Vector3(farBoxX, 0f, 2.35f));
                HumanPlayer.ResetToPosition(new Vector3(-farBoxX, 0f, -3.65f));
                if (doubles && _partnerPlayer != null && _secondOpponent != null)
                {
                    _secondOpponent.ResetToPosition(new Vector3(-farBoxX, 0f, 4.5f));
                    _partnerPlayer.ResetToPosition(new Vector3(farBoxX, 0f, -4.4f));
                }
                Shuttle.PlaceOnServe(new Vector3(farBoxX - 0.18f, 1.02f, 2.03f));
                PrimaryOpponent.SetRacketGrip("serve");
                IsWaitingForPlayerServe = false;
                StartCoroutine(AIServeRoutine(farBoxX));
            }
        }

        private IEnumerator DoublesPartnerServeRoutine(bool rightBox)
        {
            yield return new WaitForSeconds(1.1f);
            if (IsMatchOver || _partnerPlayer == null) yield break;
            IsWaitingForPartnerServe = false;
            bool isFlick = Random.value < 0.18f;
            float diagX = rightBox ? -1f : 1f;
            float tx = diagX * (Random.value < 0.72f ? 0.35f : 2.55f);
            float tz = isFlick ? 5.60f : Random.Range(2.18f, 2.45f);
            IsRallyActive = true;
            _isCurrentStrokeServe = true;
            _serveFromRightBox = rightBox;
            DoublesTeamState = isFlick ? "DEFENSE" : "ATTACK";
            _partnerPlayer.ExecuteServe(new Vector3(tx, 0f, tz), isFlick);
            HumanPlayer.TriggerSplitStep();
            OnBannerMessage?.Invoke("", Color.white);
        }

        private IEnumerator AIServeRoutine(float farBoxX, BadmintonPlayerController serverCtrl = null)
        {
            var srv = serverCtrl != null ? serverCtrl : PrimaryOpponent;
            OnBannerMessage?.Invoke("ĐỐI THỦ CHUẨN BỊ GIAO CẦU...", new Color(1f, 0.78f, 0.25f));
            yield return new WaitForSeconds(1.1f);
            if (IsMatchOver || srv == null) yield break;

            bool highServe = CurrentMode != GameMode.QuickMatchDoubles ? Random.value < 0.45f : Random.value < 0.18f;
            float targetX = -Mathf.Sign(farBoxX) * Random.Range(0.45f, 1.85f);
            float targetZ = highServe
                ? (CurrentMode == GameMode.QuickMatchDoubles ? -5.55f : Random.Range(-5.6f, -6.15f))
                : Random.Range(-2.20f, -2.65f);
            IsRallyActive = true;
            _isCurrentStrokeServe = true;
            _serveFromRightBox = (OpponentScore % 2) == 0;
            if (CurrentMode == GameMode.QuickMatchDoubles) DoublesTeamState = highServe ? "ATTACK" : "DEFENSE";
            srv.ExecuteServe(new Vector3(targetX, 0f, targetZ), highServe);
            HumanPlayer.TriggerSplitStep();
        }

        private void PrepareTrainingDrill()
        {
            IsRallyActive = true;
            IsWaitingForPlayerServe = false;
            HumanPlayer.ResetToPosition(new Vector3(0f, 0f, -3.6f));
            PrimaryOpponent.ResetToPosition(new Vector3(0f, 0f, 4.5f));
            PickNextTrainingTarget();
            _trainingTimer = 0.8f;
            OnBannerMessage?.Invoke("CHẾ ĐỘ LUYỆN TẬP • NGẮM VÀO VÒNG MỤC TIÊU", new Color(0.25f, 0.85f, 1f));
        }

        private void PickNextTrainingTarget()
        {
            float tx = Random.Range(-2.0f, 2.0f);
            float tz = CurrentTraining == TrainingType.NetPrecision ? Random.Range(0.8f, 1.9f) : Random.Range(3.2f, 6.0f);
            _trainingTargetPos = new Vector3(tx, 0.02f, tz);
            if (TrainingTargetRing != null)
                TrainingTargetRing.position = _trainingTargetPos;
        }

        private void Update()
        {
            if (IsMenuDemo)
            {
                if (Shuttle != null && !Shuttle.IsInFlight && HumanPlayer != null)
                {
                    _demoServeTimer -= Time.deltaTime;
                    if (_demoServeTimer <= 0f)
                    {
                        _demoServeTimer = 1.2f;
                        HumanPlayer.ResetToPosition(new Vector3(0.6f, 0f, -2.9f));
                        PrimaryOpponent.ResetToPosition(new Vector3(-0.6f, 0f, 3.5f));
                        Shuttle.ResetShuttleCondition();
                        HumanPlayer.ExecuteServe(new Vector3(-0.85f, 0f, 5.1f), true);
                    }
                }
                return;
            }
            if (HumanPlayer == null || IsMatchOver) return;
            if (Input.GetKeyDown(KeyCode.Escape))
            {
                TogglePause();
                return;
            }
            if (IsPaused) return;

            // Play back automatic 0.42x Slow-Mo Point-Winner Broadcast Replay!
            if (IsReplayActive)
            {
                if (Input.GetKeyDown(KeyCode.Space) || Input.GetKeyDown(KeyCode.Return))
                {
                    SkipPointReplay();
                    return;
                }
                float rdt = Mathf.Min(0.05f, Time.unscaledDeltaTime);
                _replayPlayIdx += rdt * 30f * 0.42f;
                int idx = Mathf.FloorToInt(_replayPlayIdx);
                if (idx >= _replayFrames.Count - 1)
                {
                    SkipPointReplay();
                }
                else
                {
                    var f0 = _replayFrames[idx];
                    var f1 = _replayFrames[idx + 1];
                    float a = _replayPlayIdx - idx;
                    if (Shuttle != null)
                    {
                        Shuttle.transform.position = Vector3.Lerp(f0.sPos, f1.sPos, a);
                        Shuttle.transform.rotation = Quaternion.Slerp(f0.sRot, f1.sRot, a);
                    }
                    if (HumanPlayer != null) HumanPlayer.transform.position = Vector3.Lerp(f0.pPos, f1.pPos, a);
                    if (PrimaryOpponent != null) PrimaryOpponent.transform.position = Vector3.Lerp(f0.oPos, f1.oPos, a);
                }
                return;
            }

            // Update Dynamic Shot Power Gauge (Quick Tap < 0.12s = instant 65% Sweet Spot; Hold charges 15% -> 100%!)
            if (PowerFlashTimer > 0f) PowerFlashTimer -= Time.deltaTime;
            if (IsPowerCharging && HumanPlayer != null)
            {
                PowerHoldTime += Time.deltaTime;
                if (PowerHoldTime >= 0.12f)
                {
                    float spd = HumanPlayer.Stamina < 30f ? 2.4f : 1.8f;
                    CurrentPowerRatio = Mathf.Min(1f, CurrentPowerRatio + spd * Time.deltaTime);
                }
            }

            // Record lightweight 30Hz ring-buffer during rally for automatic Point Replay + Hawk-Eye 3D trajectory!
            if (IsRallyActive && CurrentMode != GameMode.TrainingDrill && Shuttle != null && PrimaryOpponent != null)
            {
                if (Shuttle.IsInFlight && (_hawkEyeTrail.Count == 0 || Vector3.Distance(_hawkEyeTrail[_hawkEyeTrail.Count - 1], Shuttle.transform.position) > 0.08f))
                {
                    _hawkEyeTrail.Add(Shuttle.transform.position);
                    if (_hawkEyeTrail.Count > 85) _hawkEyeTrail.RemoveAt(0);
                }
                _replaySampleAccum += Time.deltaTime;
                if (_replaySampleAccum >= 0.032f)
                {
                    _replaySampleAccum = 0f;
                    _replayFrames.Add(new ReplayFrame
                    {
                        sPos = Shuttle.transform.position,
                        sRot = Shuttle.transform.rotation,
                        pPos = HumanPlayer.transform.position,
                        oPos = PrimaryOpponent.transform.position
                    });
                    if (_replayFrames.Count > 78) _replayFrames.RemoveAt(0);
                }
            }

            // Combine Mobile Joystick + Keyboard WASD/Arrows
            Vector2 kb = Vector2.zero;
            if (Input.GetKey(KeyCode.W) || Input.GetKey(KeyCode.UpArrow)) kb.y += 1f;
            if (Input.GetKey(KeyCode.S) || Input.GetKey(KeyCode.DownArrow)) kb.y -= 1f;
            if (Input.GetKey(KeyCode.D) || Input.GetKey(KeyCode.RightArrow)) kb.x += 1f;
            if (Input.GetKey(KeyCode.A) || Input.GetKey(KeyCode.LeftArrow)) kb.x -= 1f;

            Vector2 move2D = (_joystickMove.sqrMagnitude > 0.02f) ? _joystickMove : kb;
            Vector3 moveDir = new Vector3(move2D.x, 0f, move2D.y);

            // Predict incoming shuttle landing for visual Landing Marker (Pure Badminton / Badminton 27 style) & Smart Move Assist!
            bool showLanding = false;
            Vector3 predLand = Vector3.zero;
            float timeToLand = 0f;
            if (IsRallyActive && Shuttle.IsInFlight && Shuttle.LastHitterTeam > 0)
            {
                predLand = Shuttle.PredictLanding(out timeToLand);
                if (predLand.z < 0.25f)
                {
                    showLanding = true;
                    bool doubles = CurrentMode == GameMode.QuickMatchDoubles;
                    bool willBeIn = CourtConstants.IsInBounds(predLand, doubles, 0.04f);
                    float distToLand = Vector2.Distance(
                        new Vector2(predLand.x, predLand.z),
                        new Vector2(HumanPlayer.transform.position.x, HumanPlayer.transform.position.z));
                    bool inReach = distToLand <= 1.25f;

                    Color c = !willBeIn
                        ? new Color(1f, 0.30f, 0.30f, 0.85f)
                        : (inReach ? new Color(0.18f, 0.96f, 0.62f, 0.92f) : new Color(1f, 0.84f, 0.32f, 0.92f));

                    if (LandingRingOuter != null)
                    {
                        LandingRingOuter.gameObject.SetActive(true);
                        LandingRingOuter.position = new Vector3(predLand.x, 0.022f, predLand.z);
                        float pulse = 1.0f + Mathf.Sin(Time.time * 10f) * 0.06f;
                        LandingRingOuter.localScale = new Vector3(1.08f * pulse, 0.004f, 1.08f * pulse);
                        if (_landingOuterRend != null) _landingOuterRend.sharedMaterial.color = c;
                    }
                    if (LandingRingInner != null)
                    {
                        LandingRingInner.gameObject.SetActive(true);
                        LandingRingInner.position = new Vector3(predLand.x, 0.026f, predLand.z);
                        float shrink = Mathf.Clamp(timeToLand / 1.15f, 0.16f, 1.0f);
                        LandingRingInner.localScale = new Vector3(0.95f * shrink, 0.005f, 0.95f * shrink);
                        if (_landingInnerRend != null) _landingInnerRend.sharedMaterial.color = Color.white;
                    }
                }
            }
            if (!showLanding)
            {
                if (LandingRingOuter != null && LandingRingOuter.gameObject.activeSelf) LandingRingOuter.gameObject.SetActive(false);
                if (LandingRingInner != null && LandingRingInner.gameObject.activeSelf) LandingRingInner.gameObject.SetActive(false);
            }

            if (_shockwaveTimer > 0f && HitShockwave != null)
            {
                _shockwaveTimer -= Time.unscaledDeltaTime;
                HitShockwave.localScale += Vector3.one * (6.5f * Time.unscaledDeltaTime);
                if (_shockwaveTimer <= 0f) HitShockwave.gameObject.SetActive(false);
            }

            // STRICT MANUAL-FIRST MOVEMENT: Player model NEVER auto-moves when user is not pressing input!
            // Optional Move Assist (when toggled ON) ONLY gently guides steering WHILE user presses WASD/Joystick!
            if (IsRallyActive && !IsWaitingForPlayerServe && _footworkAssist > 0.05f && moveDir.sqrMagnitude > 0.02f && showLanding)
            {
                Vector3 idealPos = new Vector3(predLand.x - 0.14f, 0f, Mathf.Clamp(predLand.z - 0.24f, -7.8f, -0.65f));
                Vector3 toPred = new Vector3(idealPos.x - HumanPlayer.transform.position.x, 0f, idealPos.z - HumanPlayer.transform.position.z);
                float d = toPred.magnitude;
                if (d > 0.34f)
                {
                    Vector3 assistDir = toPred / d;
                    if (Vector3.Dot(moveDir.normalized, assistDir) > 0.20f)
                        moveDir = Vector3.Lerp(moveDir, assistDir, 0.30f * _footworkAssist);
                }
            }

            if (IsWaitingForPlayerServe)
            {
                // Allow subtle stance adjustment while preparing to serve (stepping onto line causes BWF Foot Fault!)
                moveDir *= 0.38f;
                if (Shuttle != null)
                {
                    Vector3 hp = HumanPlayer.transform.position;
                    Shuttle.PlaceOnServe(new Vector3(hp.x + 0.18f, 1.02f, hp.z + 0.32f));
                    bool rightBox = (PlayerScore % 2) == 0;
                    float maxW = CurrentMode == GameMode.QuickMatchDoubles ? CourtConstants.HalfWidthDoubles : CourtConstants.HalfWidthSingles;
                    bool onLine = hp.z > -2.02f || (rightBox ? hp.x < 0.10f : hp.x > -0.10f) || Mathf.Abs(hp.x) > (maxW - 0.04f) || hp.z < -(CourtConstants.HalfLength - 0.04f);
                    if (onLine)
                        OnBannerMessage?.Invoke("⚠ CẢNH BÁO: CHÂN DẪM VẠCH GIAO CẦU (FOOT FAULT)!", new Color(1f, 0.36f, 0.30f));
                }
            }

            else if (IsWaitingForPartnerServe)
            {
                moveDir = new Vector3(moveDir.x * 0.35f, 0f, Mathf.Min(0f, moveDir.z * 0.35f));
            }

            // OFFICIAL BWF BODY TOUCH FAULT: shuttle strikes a non-swinging opponent's torso capsule!
            if (CurrentMode != GameMode.TrainingDrill && IsRallyActive && Shuttle != null && Shuttle.IsInFlight && Shuttle.FlightAge > 0.15f)
            {
                Vector3 sp = Shuttle.transform.position;
                if (sp.y >= 0.55f && sp.y <= 1.60f)
                {
                    BadmintonPlayerController[] actors = { HumanPlayer, PrimaryOpponent, _partnerPlayer, _secondOpponent };
                    foreach (var a in actors)
                    {
                        if (a == null || a.TeamSide == Shuttle.LastHitterTeam || a.IsSwinging || a.IsJumping || a.HasPendingStroke) continue;
                        float distXZ = Vector2.Distance(new Vector2(sp.x, sp.z), new Vector2(a.transform.position.x, a.transform.position.z));
                        if (distXZ < 0.24f)
                        {
                            CallRefereeFault(Shuttle.LastHitterTeam, "LỖI CẦU CHẠM NGƯỜI (BODY TOUCH FAULT)!");
                            return;
                        }
                    }
                }
            }

            // Process 0.40s Shot Input Buffer so early presses snap cleanly at sweet-spot contact!
            if (_hasQueuedShot)
            {
                _queuedTTL -= Time.deltaTime;
                if (TryExecuteHumanShot(_queuedShot, _queuedJumpSmash, _queuedDive) || _queuedTTL <= 0f)
                    _hasQueuedShot = false;
            }

            HumanPlayer.SetMoveInput(moveDir);

            // Update Aim Reticle on opponent court
            if (AimReticle != null && AimReticle.gameObject.activeSelf)
            {
                Vector3 retPos = ComputePlayerTarget(ShotType.Clear, move2D);
                retPos.y = 0.025f;
                AimReticle.position = Vector3.Lerp(AimReticle.position, retPos, 14f * Time.deltaTime);
            }

            // PC Keyboard shortcut bindings (Backhand is automatic based on shuttle position!)
            if (Input.GetKeyDown(KeyCode.J) || Input.GetKeyDown(KeyCode.Alpha1)) OnPlayerShotButton(ShotType.Clear);
            if (Input.GetKeyDown(KeyCode.K) || Input.GetKeyDown(KeyCode.Alpha2)) OnPlayerShotButton(ShotType.Drop);
            if (Input.GetKeyDown(KeyCode.L) || Input.GetKeyDown(KeyCode.Alpha3)) OnPlayerShotButton(ShotType.Smash);
            if (Input.GetKeyDown(KeyCode.Space) || Input.GetKeyDown(KeyCode.U)) OnPlayerShotButton(ShotType.Smash, true, false, false);
            if (Input.GetKeyDown(KeyCode.I) || Input.GetKeyDown(KeyCode.H) || Input.GetKeyDown(KeyCode.Alpha4)) OnPlayerShotButton(ShotType.Drive);

            // Training drill shuttle feeder
            if (CurrentMode == GameMode.TrainingDrill && !Shuttle.IsInFlight)
            {
                _trainingTimer -= Time.deltaTime;
                if (_trainingTimer <= 0f)
                {
                    _trainingTimer = 2.0f;
                    TrainingAttempts++;
                    Vector3 feedStart = new Vector3(Random.Range(-1.2f, 1.2f), 1.65f, 4.8f);
                    Vector3 feedTarget = CurrentTraining == TrainingType.NetPrecision
                        ? new Vector3(Random.Range(-1.6f, 1.6f), 0f, -1.6f)
                        : (CurrentTraining == TrainingType.BackhandMastery
                            ? new Vector3(Random.Range(-2.15f, -0.95f), 0f, -4.2f) // Feed to player's backhand (-X in Unity)
                            : new Vector3(Random.Range(-1.6f, 1.6f), 0f, -4.1f));
                    ShotType feedType = CurrentTraining == TrainingType.DefenseSurvival ? ShotType.Smash : ShotType.Clear;
                    Vector3 vel = Shuttle.SolveShotVelocity(feedStart, feedTarget, feedType, 0.95f);
                    Shuttle.Launch(feedStart, vel, 1, feedType);
                    OnScoreUpdated?.Invoke();
                }
            }
        }

        private Vector3 ComputePlayerTarget(ShotType shot, Vector2 moveStick)
        {
            bool doubles = CurrentMode == GameMode.QuickMatchDoubles;
            float hw = (doubles ? CourtConstants.HalfWidthDoubles : CourtConstants.HalfWidthSingles) - 0.22f;

            // Use explicit aim bias if dragging, otherwise subtle joystick steering
            float biasX = Mathf.Abs(_aimOffset.x) > 0.05f ? _aimOffset.x : moveStick.x * 0.75f;
            float targetX = biasX * hw;

            float targetZ = shot switch
            {
                ShotType.Drop or ShotType.NetShot => Mathf.Lerp(0.85f, 1.95f, (_aimOffset.y + 1f) * 0.5f),
                ShotType.Smash => Mathf.Lerp(2.8f, 4.85f, (_aimOffset.y + 1f) * 0.5f),
                ShotType.Drive => Mathf.Lerp(3.6f, 5.4f, (_aimOffset.y + 1f) * 0.5f),
                ShotType.ServeShort => 2.35f,
                ShotType.ServeHigh => 5.85f,
                _ => Mathf.Lerp(4.9f, 6.35f, (_aimOffset.y + 1f) * 0.5f) // Clear / Lift
            };

            return new Vector3(targetX, 0f, targetZ);
        }

        public void OnPlayerShotButton(ShotType shot, bool isJumpSmash = false, bool forceBackhand = false, bool isDive = false)
        {
            if (HumanPlayer == null || IsMatchOver) return;
            if (Input.GetKeyDown(KeyCode.Escape))
            {
                TogglePause();
                return;
            }
            if (IsPaused) return;

            if (IsWaitingForPlayerServe)
            {
                bool rightBox = (PlayerScore % 2) == 0;
                bool doubles = CurrentMode == GameMode.QuickMatchDoubles;
                float maxW = doubles ? CourtConstants.HalfWidthDoubles : CourtConstants.HalfWidthSingles;
                Vector3 hp = HumanPlayer.transform.position;
                bool onShortLine = hp.z > -2.02f;
                bool wrongCenterBox = rightBox ? (hp.x < 0.10f) : (hp.x > -0.10f);
                bool outSideBack = Mathf.Abs(hp.x) > (maxW - 0.04f) || hp.z < -(CourtConstants.HalfLength - 0.04f);
                if (onShortLine || wrongCenterBox || outSideBack)
                {
                    IsWaitingForPlayerServe = false;
                    CallRefereeFault(1, "LỖI TRỌNG TÀI: CHÂN DẪM VẠCH GIAO CẦU (FOOT FAULT)!");
                    return;
                }

                IsWaitingForPlayerServe = false;
                IsRallyActive = true;
                bool highServe = (shot == ShotType.Clear || shot == ShotType.Lift || isJumpSmash);
                float targetX = (rightBox ? -1f : 1f) * Random.Range(0.75f, 1.65f);
                float targetZ = highServe
                    ? (doubles ? 5.35f : 5.95f)
                    : 2.32f;
                _isCurrentStrokeServe = true;
                _serveFromRightBox = rightBox;
                HumanPlayer.ExecuteServe(new Vector3(targetX, 0f, targetZ), highServe);
                OnBannerMessage?.Invoke("", Color.white);
                return;
            }

            if (!IsRallyActive) return;

            // OFFICIAL BWF DOUBLE-HIT FAULT: swinging a 2nd time at your own shuttle still on your half!
            if (CurrentMode != GameMode.TrainingDrill && Shuttle != null && Shuttle.IsInFlight && Shuttle.LastHitterTeam == -1)
            {
                if (Shuttle.FlightAge > 0.16f && Shuttle.transform.position.z < -0.15f &&
                    !HumanPlayer.HasPendingStroke && HumanPlayer.CanReachShuttle(Shuttle.transform.position, 0.22f))
                {
                    CallRefereeFault(1, "LỖI ĐÁNH 2 CHẠM (DOUBLE HIT FAULT)!");
                }
                return;
            }

            if (!TryExecuteHumanShot(shot, isJumpSmash, isDive))
            {
                _hasQueuedShot = true;
                _queuedShot = shot;
                _queuedJumpSmash = isJumpSmash;
                _queuedDive = isDive;
                _queuedTTL = 0.40f;
                if (shot == ShotType.Smash && isJumpSmash && Shuttle != null && Shuttle.transform.position.z < 2.2f && Shuttle.transform.position.y > 1.7f)
                {
                    if (HumanPlayer.Stamina >= 18f)
                        HumanPlayer.StartJumpAnticipation();
                    else
                        OnBannerMessage?.Invoke("THIẾU THỂ LỰC • KHÔNG THỂ NHẢY ĐẬP!", new Color(1f, 0.36f, 0.30f));
                }
            }
        }

        public void StartShotCharge()
        {
            if (HumanPlayer == null || !IsRallyActive || IsWaitingForPlayerServe) return;
            IsPowerCharging = true;
            PowerHoldTime = 0f;
            CurrentPowerRatio = 0.15f;
        }

        public void ReleaseShotCharge(ShotType shot, bool isJumpSmash = false, bool isDive = false)
        {
            float powerMul = 1.0f;
            float extraErr = 0f;
            if (IsPowerCharging && HumanPlayer != null)
            {
                bool quickTap = PowerHoldTime < 0.12f;
                float p = CurrentPowerRatio;
                IsPowerCharging = false;
                PowerHoldTime = 0f;
                if (!quickTap)
                {
                    float sweetMax = HumanPlayer.Stamina > 50f ? 0.88f : 0.78f;
                    if (p < 0.35f) { powerMul = 0.78f + p * 0.40f; extraErr = 0.22f; }
                    else if (p <= sweetMax) { powerMul = 1.02f + (p - 0.35f) * 0.32f; PowerFlashTimer = 0.14f; }
                    else { powerMul = 1.24f; extraErr = Random.value < (HumanPlayer.Stamina < 30f ? 0.45f : 0.25f) ? 0.45f : 0.08f; }
                }
            }
            _pendingPowerMul = powerMul;
            _pendingPowerErr = extraErr;
            OnPlayerShotButton(shot, isJumpSmash, false, isDive);
            _pendingPowerMul = 1.0f;
            _pendingPowerErr = 0f;
        }

        private float _pendingPowerMul = 1.0f;
        private float _pendingPowerErr = 0f;

        private bool TryExecuteHumanShot(ShotType shot, bool isJumpSmash, bool isDive)
        {
            if (HumanPlayer == null || !IsRallyActive || Shuttle == null || !Shuttle.IsInFlight) return false;
            Vector3 target = ComputePlayerTarget(shot, _joystickMove);
            bool hit = HumanPlayer.TryHitShuttle(shot, target, 0.55f, isJumpSmash, false, isDive, _pendingPowerMul, _pendingPowerErr);
            if (hit)
            {
                _hasQueuedShot = false;
                PartnerIsClaiming = false;
                LastPlayerWasSweetJumpSmash = (isJumpSmash && _pendingPowerErr <= 0.01f && Mathf.Abs(target.x) > 1.75f);
            }
            return hit;
        }

        private void TriggerSmashImpactFeedback(Vector3 impactPos, float hitstopDuration)
        {
            if (HitShockwave != null)
            {
                HitShockwave.position = impactPos;
                HitShockwave.localScale = Vector3.one * 0.18f;
                HitShockwave.gameObject.SetActive(true);
                _shockwaveTimer = 0.14f;
            }
            StartCoroutine(HitstopRoutine(hitstopDuration));
        }

        private IEnumerator HitstopRoutine(float duration)
        {
            Time.timeScale = 0.05f;
            yield return new WaitForSecondsRealtime(duration);
            if (!IsPaused) Time.timeScale = 1f;
        }

        public void RequestShuttleChange(bool allowDuringPause = false)
        {
            if (IsRallyActive && !allowDuringPause) return;
            Shuttle.ResetShuttleCondition();
            AudioManager.Instance?.PlayUIClick();
            OnBannerMessage?.Invoke("ĐÃ ĐỔI CẦU LÔNG VŨ MỚI • ĐỘ CHUẨN 100%!", new Color(0.3f, 1f, 0.6f));
            OnScoreUpdated?.Invoke();
        }

        public void SkipPointReplay()
        {
            if (!IsReplayActive) return;
            IsReplayActive = false;
            OnReplayStateChanged?.Invoke(false);
            CamCtrl?.ExitPointReplay();
            if (HumanPlayer != null) HumanPlayer.transform.position = _savedPPos;
            if (PrimaryOpponent != null) PrimaryOpponent.transform.position = _savedOPos;
            if (Shuttle != null) Shuttle.transform.position = _savedSPos;
            if (!IsMatchOver && !IsMenuDemo) PrepareServe();
        }

        public void TriggerHawkEyeChallenge()
        {
            if (!CanChallengeLastCall || PlayerChallengesLeft <= 0) return;
            CanChallengeLastCall = false;
            // Official BWF Rule: Only lose a challenge if the call stood against you
            StartCoroutine(HawkEyeSequence());
        }

        private IEnumerator HawkEyeSequence()
        {
            CamCtrl?.EnterHawkEye(_lastImpactPos, _hawkEyeTrail.ToArray());
            OnBannerMessage?.Invoke("HAWK-EYE 3D OFFICIAL CHECK...", new Color(0.0f, 0.94f, 1f));
            yield return new WaitForSeconds(2.9f);
            bool playerCorrect = (_lastPointWinner < 0);
            if (!playerCorrect) PlayerChallengesLeft = Mathf.Max(0, PlayerChallengesLeft - 1);
            string call = _lastImpactWasIn
                ? $"HAWK-EYE: IN! (CÁCH VẠCH {LastLineDistMM:0.1f} MM) • CÒN {PlayerChallengesLeft} CHALLENGE"
                : $"HAWK-EYE: OUT! (LỆCH VẠCH {LastLineDistMM:0.1f} MM) • CÒN {PlayerChallengesLeft} CHALLENGE";
            OnBannerMessage?.Invoke(call, _lastImpactWasIn ? new Color(0.2f, 1f, 0.45f) : new Color(1f, 0.3f, 0.3f));
            yield return new WaitForSeconds(1.75f);
            CamCtrl?.ExitHawkEye();
            PrepareServe();
        }

        private void HandleFloorImpact(Vector3 pos, bool hitNet)
        {
            if (IsMenuDemo) { _demoServeTimer = 0.85f; return; }
            if (IsMatchOver) return;
            _lastImpactPos = pos;

            if (ImpactMarker != null)
            {
                ImpactMarker.position = new Vector3(pos.x, 0.02f, pos.z);
                ImpactMarker.gameObject.SetActive(true);
            }

            if (CurrentMode == GameMode.TrainingDrill)
            {
                if (Shuttle.LastHitterTeam < 0 && pos.z > 0.1f)
                {
                    float dist = Vector2.Distance(new Vector2(pos.x, pos.z), new Vector2(_trainingTargetPos.x, _trainingTargetPos.z));
                    if (dist <= 1.25f)
                    {
                        TrainingHits++;
                        AudioManager.Instance?.PlayPointResult(true);
                        OnBannerMessage?.Invoke($"CHÍNH XÁC! ({TrainingHits}/{TrainingAttempts})", new Color(0.25f, 1f, 0.55f));
                        PickNextTrainingTarget();
                    }
                    else
                    {
                        OnBannerMessage?.Invoke($"LỆCH {dist:0.1f}m", new Color(1f, 0.78f, 0.25f));
                    }
                    OnScoreUpdated?.Invoke();
                }
                return;
            }

            IsRallyActive = false;
            bool doubles = CurrentMode == GameMode.QuickMatchDoubles;
            bool inBounds = CourtConstants.IsInBounds(pos, doubles);
            _lastImpactWasIn = inBounds;

            int hitter = Shuttle.LastHitterTeam; // -1 player, +1 opponent
            int pointWinner;

            // Check official BWF Service Fault validation if this was a serve!
            if (_isCurrentStrokeServe)
            {
                _isCurrentStrokeServe = false;
                if (pos.z * hitter > 0f)
                {
                    pointWinner = -hitter;
                    OnBannerMessage?.Invoke(hitNet ? "LỖI GIAO CẦU VƯỚNG LƯỚI!" : "LỖI GIAO CẦU!", new Color(1f, 0.45f, 0.35f));
                }
                else if (!CourtConstants.IsValidServiceLanding(pos, hitter, _serveFromRightBox, doubles))
                {
                    pointWinner = -hitter;
                    string reason = Mathf.Abs(pos.z) < CourtConstants.ShortServiceZ
                        ? "LỖI GIAO CẦU NGẮN (SHORT FAULT)!"
                        : (doubles && Mathf.Abs(pos.z) > CourtConstants.DoublesLongServiceZ
                            ? "LỖI GIAO CẦU DÀI (DOUBLES LONG)!"
                            : "LỖI GIAO CẦU SAI Ô CHÉO!");
                    OnBannerMessage?.Invoke(reason, new Color(1f, 0.45f, 0.35f));
                }
                else
                {
                    pointWinner = hitter;
                    OnBannerMessage?.Invoke("ACE! GIAO CẦU ĂN ĐIỂM!", new Color(0.25f, 1f, 0.55f));
                }
            }
            // Normal rally landing
            else if (pos.z * hitter > 0f)
            {
                pointWinner = -hitter;
                OnBannerMessage?.Invoke(hitNet ? "CẦU VƯỚNG LƯỚI!" : "LỖI!", new Color(1f, 0.45f, 0.35f));
            }
            else if (inBounds)
            {
                pointWinner = hitter;
                OnBannerMessage?.Invoke("TRONG SÂN!", new Color(0.25f, 1f, 0.55f));
            }
            else
            {
                pointWinner = -hitter;
                OnBannerMessage?.Invoke("NGOÀI SÂN!", new Color(1f, 0.45f, 0.35f));
            }

            // Enable Hawk-Eye Challenge if close to boundary line + compute exact mm distance using 3.2cm cork radius!
            float hw = doubles ? CourtConstants.HalfWidthDoubles : CourtConstants.HalfWidthSingles;
            float lineDist = Mathf.Min(Mathf.Abs(Mathf.Abs(pos.x) - hw), Mathf.Abs(Mathf.Abs(pos.z) - CourtConstants.HalfLength));
            LastLineDistMM = Mathf.Max(0.5f, Mathf.Abs(lineDist - 0.032f) * 1000f);
            CanChallengeLastCall = (lineDist <= 0.26f && PlayerChallengesLeft > 0);

            _lastPointWinner = pointWinner;
            AwardPoint(pointWinner);
        }

        private void CallRefereeFault(int winnerTeam, string reason)
        {
            if (IsMatchOver || IsMenuDemo) return;
            IsRallyActive = false;
            IsWaitingForPlayerServe = false;
            _hasQueuedShot = false;
            CanChallengeLastCall = false;
            if (Shuttle != null)
            {
                Shuttle.IsInFlight = false;
                Shuttle.Velocity = Vector3.zero;
            }
            _lastPointWinner = winnerTeam;
            AudioManager.Instance?.PlayNetHit();
            OnBannerMessage?.Invoke(reason, new Color(1f, 0.32f, 0.28f));
            AwardPoint(winnerTeam);
        }

        private void AwardPoint(int winnerTeam)
        {
            bool sameServerScored = (winnerTeam == ServingTeam);
            bool playerWonPoint = winnerTeam < 0;
            if (playerWonPoint) PlayerScore++; else OpponentScore++;

            // Official BWF 2v2 Doubles Swap Law: ONLY serving team swaps Left <-> Right when scoring!
            if (CurrentMode == GameMode.QuickMatchDoubles && sameServerScored)
            {
                if (winnerTeam < 0) _playerOnRight = !_playerOnRight;
                else _opp1OnRight = !_opp1OnRight;
            }
            ServingTeam = winnerTeam;
            AudioManager.Instance?.PlayPointResult(playerWonPoint);
            HumanPlayer.PlayCelebrate(playerWonPoint);
            PrimaryOpponent.PlayCelebrate(!playerWonPoint);

            // Official BWF 11-point Mid-Set Interval stamina recovery + Deuce / Sudden Death callouts
            if (!_intervalShownThisSet && (PlayerScore == 11 || OpponentScore == 11))
            {
                _intervalShownThisSet = true;
                HumanPlayer.Stamina = HumanPlayer.Attributes.maxStamina;
                PrimaryOpponent.Stamina = PrimaryOpponent.Attributes.maxStamina;
                OnBannerMessage?.Invoke("NGHỈ GIỮA HIỆP (11 ĐIỂM) • HỒI PHỤC THỂ LỰC!", new Color(0.25f, 0.88f, 1f));
            }
            else if (PlayerScore == 29 && OpponentScore == 29)
            {
                OnBannerMessage?.Invoke("29 - 29 • ĐIỂM QUYẾT ĐỊNH (SUDDEN DEATH 30)!", new Color(1f, 0.35f, 0.2f));
            }
            else if (PlayerScore >= 20 && OpponentScore >= 20 && PlayerScore == OpponentScore)
            {
                OnBannerMessage?.Invoke($"DEUCE {PlayerScore} - {OpponentScore} • CÁCH BIỆT 2 ĐIỂM!", new Color(1f, 0.82f, 0.25f));
            }

            // Check Set Win (BWF 21 points, win by 2, cap at 30)
            bool setEnded = false;
            bool playerWonSet = false;
            if ((PlayerScore >= 21 && PlayerScore - OpponentScore >= 2) || PlayerScore >= 30)
            {
                setEnded = true;
                playerWonSet = true;
                PlayerSets++;
            }
            else if ((OpponentScore >= 21 && OpponentScore - PlayerScore >= 2) || OpponentScore >= 30)
            {
                setEnded = true;
                playerWonSet = false;
                OpponentSets++;
            }

            if (setEnded)
            {
                if (PlayerSets >= 2 || OpponentSets >= 2)
                {
                    IsMatchOver = true;
                    bool playerWonMatch = PlayerSets > OpponentSets;
                    if (playerWonMatch)
                    {
                        int coins = CurrentMode == GameMode.CareerMatch
                            ? CareerAndProgression.Tournaments[CurrentTourIndex].rewardCoins
                            : 150 + (int)CurrentDifficulty * 100;
                        int rPts = CurrentMode == GameMode.CareerMatch
                            ? CareerAndProgression.Tournaments[CurrentTourIndex].rankPoints
                            : 60 + (int)CurrentDifficulty * 45;
                        CareerAndProgression.Coins += coins;
                        CareerAndProgression.RankPoints += rPts;
                        if (CurrentMode == GameMode.CareerMatch && CurrentTourIndex == CareerAndProgression.UnlockedTourIndex)
                            CareerAndProgression.UnlockedTourIndex = CurrentTourIndex + 1;
                    }
                    OnScoreUpdated?.Invoke();
                    OnMatchEnded?.Invoke(playerWonMatch);
                    return;
                }
                else
                {
                    PlayerScore = 0;
                    OpponentScore = 0;
                    PlayerChallengesLeft = 2; // Reset 2 BWF challenges for new set
                    _intervalShownThisSet = false;
                    OnBannerMessage?.Invoke(playerWonSet ? "THẮNG SET!" : "THUA SET!", playerWonSet ? Color.green : Color.red);
                }
            }

            OnScoreUpdated?.Invoke();
            StartCoroutine(NextPointDelay());
        }

        private IEnumerator NextPointDelay()
        {
            bool canReplay = PointReplayEnabled && !IsMenuDemo && CurrentMode != GameMode.TrainingDrill && _replayFrames.Count >= 16;
            if (canReplay)
            {
                yield return new WaitForSeconds(CanChallengeLastCall ? 1.65f : 0.80f);
                if (!IsMatchOver && !IsRallyActive && !IsMenuDemo && (CamCtrl == null || !CanChallengeLastCall))
                {
                    CanChallengeLastCall = false;
                    IsReplayActive = true;
                    _replayPlayIdx = Mathf.Max(0, _replayFrames.Count - 46);
                    _savedPPos = HumanPlayer != null ? HumanPlayer.transform.position : Vector3.zero;
                    _savedOPos = PrimaryOpponent != null ? PrimaryOpponent.transform.position : Vector3.zero;
                    _savedSPos = Shuttle != null ? Shuttle.transform.position : Vector3.zero;
                    if (AimReticle != null) AimReticle.gameObject.SetActive(false);
                    if (LandingRingOuter != null) LandingRingOuter.gameObject.SetActive(false);
                    if (LandingRingInner != null) LandingRingInner.gameObject.SetActive(false);
                    CamCtrl?.EnterPointReplay(Shuttle != null ? Shuttle.transform : null);
                    OnReplayStateChanged?.Invoke(true);
                }
            }
            else
            {
                yield return new WaitForSeconds(CanChallengeLastCall ? 2.4f : 1.55f);
                if (!IsMatchOver && (CamCtrl == null || !CanChallengeLastCall))
                    PrepareServe();
            }
        }
    }
}
