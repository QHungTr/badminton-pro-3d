using System;
using UnityEngine;
using UnityEngine.EventSystems;
using UnityEngine.UI;

namespace BadmintonPro
{
    /// <summary>
    /// Complete mobile-first procedural UGUI for Badminton Pro 3D:
    /// Main Menu, Career Tour, Pro Shop/Upgrades, Training Drills, Settings (VN/EN),
    /// and Live TV-Broadcast Match HUD with Virtual Joystick + 4 Tactical Shot Buttons + Hawk-Eye Challenge.
    /// </summary>
    public class BadmintonHUD : MonoBehaviour
    {
        public MatchManager Match;
        public CameraController CamCtrl;

        private bool _isVN = true;
        private Font _font;
        private Sprite _circleSprite;
        private Canvas _canvas;
        private RectTransform _safeRoot;
        private Rect _lastSafeArea;
        private Vector2Int _lastScreenSize;

        // Screens
        private GameObject _menuPanel;
        private GameObject _careerPanel;
        private GameObject _shopPanel;
        private GameObject _settingsPanel;
        private GameObject _hudPanel;
        private GameObject _pausePanel;
        private GameObject _endPanel;

        // HUD elements
        private Text _scorePlayerTxt, _scoreOppTxt, _setsTxt, _shuttleCondTxt, _bannerTxt, _smashSpeedTxt;
        private Image _staminaFill, _shuttleBarFill, _timingRing;
        private GameObject _powerGaugeObj;
        private Image _powerGaugeFill;
        private Text _powerGaugeLbl;
        private Button _challengeBtn, _changeShuttleBtn, _assistHudBtn;
        private GameObject _replayBannerObj;
        private Text _settingsReplayTxt, _pauseReplayTxt, _settingsDiffTxt;
        private Text _endTitleTxt, _endDetailTxt;
        private Text _coinsTxt, _rankTxt;
        private Text _shopSpeedTxt, _shopSmashTxt, _shopStaminaTxt, _shopControlTxt;
        private Text _shopRacketTxt, _shopShoeTxt, _shopAthleteTxt;

        // Joystick
        private RectTransform _joyBg, _joyKnob;
        private bool _joyActive;
        private int _joyPointerId = -1;

        private float _smashPopupTimer;

        private void Awake()
        {
            _isVN = PlayerPrefs.GetInt("LangVN", 1) == 1;
            _font = Resources.GetBuiltinResource<Font>("LegacyRuntime.ttf");
            if (_font == null) _font = Font.CreateDynamicFontFromOSFont("Arial", 28);
            _circleSprite = CreateCircleSprite(128);
            BuildUI();
        }

        private static Sprite CreateCircleSprite(int size)
        {
            var tex = new Texture2D(size, size, TextureFormat.RGBA32, false);
            float c = (size - 1) * 0.5f;
            float r = size * 0.48f;
            for (int y = 0; y < size; y++)
                for (int x = 0; x < size; x++)
                {
                    float d = Vector2.Distance(new Vector2(x, y), new Vector2(c, c));
                    float a = Mathf.Clamp01((r - d) * 0.7f);
                    tex.SetPixel(x, y, new Color(1f, 1f, 1f, a));
                }
            tex.Apply();
            return Sprite.Create(tex, new Rect(0, 0, size, size), new Vector2(0.5f, 0.5f));
        }

        private void Start()
        {
            if (Match != null)
            {
                Match.OnScoreUpdated += RefreshHUD;
                Match.OnBannerMessage += ShowBanner;
                Match.OnMatchEnded += ShowMatchEnd;
                Match.OnSmashSpeedRecorded += ShowSmashSpeed;
                Match.OnPauseChanged += paused => { if (_pausePanel != null) _pausePanel.SetActive(paused); RefreshReplayToggleTexts(); };
                Match.OnReplayStateChanged += active => { if (_replayBannerObj != null) _replayBannerObj.SetActive(active); };
            }
            RefreshReplayToggleTexts();
            ShowMenu();
        }

        private void Update()
        {
            ApplySafeAreaIfChanged();
            if (Match == null) return;
            if (_hudPanel.activeSelf && Match.HumanPlayer != null)
            {
                float sRatio = Match.HumanPlayer.Stamina / Mathf.Max(1f, Match.HumanPlayer.Attributes.maxStamina);
                _staminaFill.fillAmount = sRatio;
                if (sRatio < 0.28f)
                {
                    float pulse = 0.5f + 0.5f * Mathf.Sin(Time.unscaledTime * 10f);
                    _staminaFill.color = Color.Lerp(new Color(0.96f, 0.18f, 0.16f), new Color(1f, 0.58f, 0.15f), pulse);
                }
                else
                {
                    _staminaFill.color = new Color(0.15f, 0.9f, 0.55f);
                }

                if (Match.Shuttle != null)
                {
                    float wear = Match.Shuttle.ShuttleWear;
                    float wRatio = wear / 100f;
                    _shuttleBarFill.fillAmount = wRatio;
                    _shuttleBarFill.color = wear < 40f
                        ? new Color(1f, 0.28f, 0.24f)
                        : (wear < 65f ? new Color(1f, 0.76f, 0.18f) : new Color(0.32f, 0.88f, 1f));
                    _shuttleCondTxt.text = wear < 65f ? $"{Mathf.RoundToInt(wear)}% NÁT" : $"{Mathf.RoundToInt(wear)}%";

                    // Timing ring pulses green when shuttle is within player's reach!
                    bool canHit = Match.IsRallyActive && Match.HumanPlayer.CanReachShuttle(Match.Shuttle.transform.position, 0.45f);
                    _timingRing.gameObject.SetActive(canHit);
                    if (canHit && Camera.main != null)
                    {
                        Vector3 sp = Camera.main.WorldToScreenPoint(Match.Shuttle.transform.position);
                        _timingRing.rectTransform.position = sp;
                    }
                }

                // Dynamic Shot Power Gauge (visible when holding shot button >= 0.12s or flashing on Sweet Spot!)
                if (_powerGaugeObj != null)
                {
                    bool showPg = (Match.IsPowerCharging && Match.PowerHoldTime >= 0.12f) || Match.PowerFlashTimer > 0f;
                    _powerGaugeObj.SetActive(showPg);
                    if (showPg && _powerGaugeFill != null)
                    {
                        float p = Match.CurrentPowerRatio;
                        _powerGaugeFill.fillAmount = p;
                        float sweetMax = Match.HumanPlayer.Stamina > 50f ? 0.88f : 0.78f;
                        Color c = Match.PowerFlashTimer > 0f
                            ? Color.white
                            : (p < 0.35f ? new Color(1f, 0.84f, 0.35f) : (p <= sweetMax ? new Color(0.18f, 0.96f, 0.62f) : new Color(1f, 0.24f, 0.20f)));
                        _powerGaugeFill.color = c;
                        if (_powerGaugeLbl != null)
                        {
                            _powerGaugeLbl.text = p < 0.35f ? "NHẸ" : (p <= sweetMax ? "CHUẨN" : "QUÁ LỰC!");
                            _powerGaugeLbl.color = c;
                        }
                    }
                }

                if (_challengeBtn != null)
                    _challengeBtn.gameObject.SetActive(Match.CanChallengeLastCall && Match.PlayerChallengesLeft > 0);
                if (_changeShuttleBtn != null)
                {
                    bool showSwap = !Match.IsRallyActive && Match.Shuttle != null && Match.Shuttle.ShuttleWear < 78f;
                    _changeShuttleBtn.gameObject.SetActive(showSwap);
                    if (showSwap)
                    {
                        var img = _changeShuttleBtn.GetComponent<Image>();
                        if (img != null) img.color = Match.Shuttle.ShuttleWear < 65f
                            ? new Color(0.10f, 0.76f, 0.54f, 0.96f)
                            : new Color(0.10f, 0.56f, 0.74f, 0.92f);
                    }
                }
            }

            if (_smashPopupTimer > 0f)
            {
                _smashPopupTimer -= Time.deltaTime;
                if (_smashPopupTimer <= 0f && _smashSpeedTxt != null)
                    _smashSpeedTxt.gameObject.SetActive(false);
            }
        }

        private void BuildUI()
        {
            // Ensure EventSystem exists
            if (FindFirstObjectByType<EventSystem>() == null)
            {
                var es = new GameObject("EventSystem");
                es.AddComponent<EventSystem>();
                es.AddComponent<StandaloneInputModule>();
            }

            GameObject cObj = new GameObject("BadmintonCanvas");
            _canvas = cObj.AddComponent<Canvas>();
            _canvas.renderMode = RenderMode.ScreenSpaceOverlay;
            var scaler = cObj.AddComponent<CanvasScaler>();
            scaler.uiScaleMode = CanvasScaler.ScaleMode.ScaleWithScreenSize;
            scaler.referenceResolution = new Vector2(1920, 1080);
            scaler.matchWidthOrHeight = 0.5f;
            cObj.AddComponent<GraphicRaycaster>();

            GameObject safeObj = new GameObject("SafeAreaRoot");
            safeObj.transform.SetParent(_canvas.transform, false);
            _safeRoot = safeObj.AddComponent<RectTransform>();
            _safeRoot.anchorMin = Vector2.zero; _safeRoot.anchorMax = Vector2.one;
            _safeRoot.offsetMin = Vector2.zero; _safeRoot.offsetMax = Vector2.zero;
            ApplySafeAreaIfChanged();

            BuildMainMenu();
            BuildCareerPanel();
            BuildShopPanel();
            BuildSettingsPanel();
            BuildMatchHUD();
            BuildPausePanel();
            BuildEndPanel();
        }

        private void ApplySafeAreaIfChanged()
        {
            if (_safeRoot == null) return;
            Rect sa = Screen.safeArea;
            Vector2Int sz = new Vector2Int(Screen.width, Screen.height);
            if (sa == _lastSafeArea && sz == _lastScreenSize) return;
            _lastSafeArea = sa;
            _lastScreenSize = sz;
            if (sz.x <= 0 || sz.y <= 0) return;

            var scaler = _canvas != null ? _canvas.GetComponent<CanvasScaler>() : null;
            if (scaler != null)
            {
                bool portrait = sz.y > sz.x;
                scaler.referenceResolution = portrait ? new Vector2(1080, 1920) : new Vector2(1920, 1080);
                scaler.matchWidthOrHeight = portrait ? 0.25f : 0.5f;
            }
            _safeRoot.anchorMin = new Vector2(sa.x / sz.x, sa.y / sz.y);
            _safeRoot.anchorMax = new Vector2((sa.x + sa.width) / sz.x, (sa.y + sa.height) / sz.y);
            _safeRoot.offsetMin = Vector2.zero;
            _safeRoot.offsetMax = Vector2.zero;
        }

        private GameObject CreatePanel(string name, Color bg)
        {
            GameObject p = new GameObject(name);
            p.transform.SetParent(_safeRoot != null ? _safeRoot : _canvas.transform, false);
            var rt = p.AddComponent<RectTransform>();
            rt.anchorMin = Vector2.zero; rt.anchorMax = Vector2.one;
            rt.offsetMin = Vector2.zero; rt.offsetMax = Vector2.zero;
            var img = p.AddComponent<Image>();
            img.color = bg;
            return p;
        }

        private Text CreateText(Transform parent, string txt, int size, Color col, TextAnchor align, Vector2 anchorMin, Vector2 anchorMax, Vector2 anchoredPos, Vector2 sizeDelta)
        {
            GameObject go = new GameObject("Txt_" + txt.Substring(0, Mathf.Min(10, txt.Length)));
            go.transform.SetParent(parent, false);
            var rt = go.AddComponent<RectTransform>();
            rt.anchorMin = anchorMin; rt.anchorMax = anchorMax;
            rt.anchoredPosition = anchoredPos; rt.sizeDelta = sizeDelta;
            var t = go.AddComponent<Text>();
            t.font = _font; t.text = txt; t.fontSize = size; t.color = col; t.alignment = align;
            t.fontStyle = FontStyle.Bold;
            var sh = go.AddComponent<Shadow>();
            sh.effectColor = new Color(0, 0, 0, 0.7f);
            sh.effectDistance = new Vector2(2, -2);
            return t;
        }

        private Button CreateButton(Transform parent, string label, Color bg, Vector2 anchorMin, Vector2 anchorMax, Vector2 pos, Vector2 size, Action onClick, int fontSize = 30)
        {
            GameObject go = new GameObject("Btn_" + label);
            go.transform.SetParent(parent, false);
            var rt = go.AddComponent<RectTransform>();
            rt.anchorMin = anchorMin; rt.anchorMax = anchorMax;
            rt.anchoredPosition = pos; rt.sizeDelta = size;
            var img = go.AddComponent<Image>();
            img.color = bg;
            var btn = go.AddComponent<Button>();
            btn.onClick.AddListener(() => { AudioManager.Instance?.PlayUIClick(); onClick?.Invoke(); });
            CreateText(go.transform, label, fontSize, Color.white, TextAnchor.MiddleCenter, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero);
            return btn;
        }

        private void BuildMainMenu()
        {
            // Transparent overlay so the live animated 3D BWF exhibition rally shines behind the floating menu!
            _menuPanel = CreatePanel("MenuPanel", new Color(0.03f, 0.06f, 0.12f, 0.34f));

            GameObject dock = new GameObject("MenuGlassDock");
            dock.transform.SetParent(_menuPanel.transform, false);
            var dRt = dock.AddComponent<RectTransform>();
            dRt.anchorMin = new Vector2(0.5f, 0.5f); dRt.anchorMax = new Vector2(0.5f, 0.5f);
            dRt.anchoredPosition = new Vector2(0, -25); dRt.sizeDelta = new Vector2(980, 620);
            dock.AddComponent<Image>().color = new Color(0.04f, 0.08f, 0.16f, 0.68f);

            CreateText(_menuPanel.transform, "BADMINTON PRO 3D", 62, new Color(0.21f, 0.96f, 0.78f), TextAnchor.MiddleCenter, new Vector2(0.5f, 1f), new Vector2(0.5f, 1f), new Vector2(0, -112), new Vector2(1020, 82));
            CreateText(_menuPanel.transform, "LIVE BWF ARENA • PURE BADMINTON • TỰ ĐỘNG THUẬN/TRÁI TAY", 22, new Color(0.88f, 0.94f, 1f), TextAnchor.MiddleCenter, new Vector2(0.5f, 1f), new Vector2(0.5f, 1f), new Vector2(0, -164), new Vector2(1020, 40));

            _coinsTxt = CreateText(_menuPanel.transform, "XU: 500", 26, new Color(1f, 0.85f, 0.28f), TextAnchor.MiddleLeft, new Vector2(0, 1), new Vector2(0, 1), new Vector2(155, -42), new Vector2(260, 42));
            _rankTxt = CreateText(_menuPanel.transform, "HẠNG TG: #150", 26, new Color(0.32f, 0.9f, 1f), TextAnchor.MiddleRight, new Vector2(1, 1), new Vector2(1, 1), new Vector2(-165, -42), new Vector2(280, 42));

            CreateButton(dock.transform, "ĐẤU NHANH 1v1 (SINGLES)", new Color(0.06f, 0.60f, 0.45f, 0.94f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(-232, 185), new Vector2(436, 94), () => StartPlay(GameMode.QuickMatchSingles, Match != null ? Match.DefaultDifficulty : AIDifficulty.National), 27);
            CreateButton(dock.transform, "ĐÁNH ĐÔI 2v2 (DOUBLES)", new Color(0.11f, 0.46f, 0.82f, 0.94f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(232, 185), new Vector2(436, 94), () => StartPlay(GameMode.QuickMatchDoubles, Match != null ? Match.DefaultDifficulty : AIDifficulty.National), 27);
            CreateButton(dock.transform, "GIẢI LOẠI TRỰC TIẾP (KNOCKOUT)", new Color(0.84f, 0.54f, 0.08f, 0.94f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(-232, 72), new Vector2(436, 94), () => StartPlay(GameMode.KnockoutTournament, AIDifficulty.WorldTop10), 25);
            CreateButton(dock.transform, "SỰ NGHIỆP (CAREER TOUR)", new Color(0.85f, 0.38f, 0.10f, 0.94f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(232, 72), new Vector2(436, 94), () => { _menuPanel.SetActive(false); RefreshCareerPanel(); _careerPanel.SetActive(true); }, 27);
            CreateButton(dock.transform, "LUYỆN TẬP (ÉP TRÁI & ĐẬP)", new Color(0.46f, 0.28f, 0.78f, 0.94f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(-232, -41), new Vector2(436, 94), () => StartPlay(GameMode.TrainingDrill, AIDifficulty.National, 0, TrainingType.BackhandMastery), 26);
            CreateButton(dock.transform, "CỬA HÀNG & NÂNG CẤP", new Color(0.16f, 0.24f, 0.36f, 0.94f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(232, -41), new Vector2(436, 94), () => { _menuPanel.SetActive(false); RefreshShopPanel(); _shopPanel.SetActive(true); }, 27);
            CreateButton(dock.transform, "CÀI ĐẶT (SETTINGS)", new Color(0.15f, 0.22f, 0.34f, 0.92f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0, -152), new Vector2(540, 82), () => { _menuPanel.SetActive(false); _settingsPanel.SetActive(true); }, 26);
        }

        private void BuildCareerPanel()
        {
            _careerPanel = CreatePanel("CareerPanel", new Color(0.05f, 0.08f, 0.14f, 0.96f));
            CreateText(_careerPanel.transform, "CHẾ ĐỘ SỰ NGHIỆP • BWF WORLD TOUR", 48, new Color(1f, 0.78f, 0.25f), TextAnchor.MiddleCenter, new Vector2(0.5f, 1), new Vector2(0.5f, 1), new Vector2(0, -70), new Vector2(1200, 70));
            CreateButton(_careerPanel.transform, "< QUAY LẠI", new Color(0.35f, 0.2f, 0.2f), new Vector2(0, 1), new Vector2(0, 1), new Vector2(150, -70), new Vector2(220, 65), ShowMenu, 26);

            for (int i = 0; i < CareerAndProgression.Tournaments.Length; i++)
            {
                int idx = i;
                var t = CareerAndProgression.Tournaments[i];
                int col = i % 2;
                int row = i / 2;
                float x = col == 0 ? -340 : 340;
                float y = 140 - row * 125;
                CreateButton(_careerPanel.transform, $"{t.nameVN}\nvs {t.opponentName} (+{t.rewardCoins} Xu)", new Color(0.12f, 0.35f, 0.55f),
                    new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(x, y), new Vector2(620, 100),
                    () =>
                    {
                        if (idx <= CareerAndProgression.UnlockedTourIndex)
                            StartPlay(GameMode.CareerMatch, t.difficulty, idx);
                    }, 24);
            }
            _careerPanel.SetActive(false);
        }

        private void RefreshCareerPanel()
        {
            var btns = _careerPanel.GetComponentsInChildren<Button>(true);
            for (int i = 1; i < btns.Length && i - 1 < CareerAndProgression.Tournaments.Length; i++)
            {
                int idx = i - 1;
                bool unlocked = idx <= CareerAndProgression.UnlockedTourIndex;
                btns[i].interactable = unlocked;
                btns[i].GetComponent<Image>().color = unlocked ? new Color(0.12f, 0.45f, 0.65f) : new Color(0.16f, 0.18f, 0.22f);
            }
        }

        private void BuildShopPanel()
        {
            _shopPanel = CreatePanel("ShopPanel", new Color(0.05f, 0.08f, 0.14f, 0.96f));
            CreateText(_shopPanel.transform, "CỬA HÀNG RPG • VỢT, GIÀY & VĐV", 46, new Color(0.25f, 0.95f, 0.78f), TextAnchor.MiddleCenter, new Vector2(0.5f, 1), new Vector2(0.5f, 1), new Vector2(0, -68), new Vector2(1150, 70));
            CreateButton(_shopPanel.transform, "< QUAY LẠI", new Color(0.35f, 0.2f, 0.2f), new Vector2(0, 1), new Vector2(0, 1), new Vector2(150, -68), new Vector2(220, 65), ShowMenu, 26);

            _shopSpeedTxt   = CreateButton(_shopPanel.transform, "TỐC ĐỘ (SPEED)", new Color(0.15f, 0.52f, 0.72f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(-300, 165), new Vector2(540, 86), () => UpgradeStat("Speed"), 24).GetComponentInChildren<Text>();
            _shopSmashTxt   = CreateButton(_shopPanel.transform, "LỰC ĐẬP (SMASH)", new Color(0.72f, 0.25f, 0.15f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(300, 165), new Vector2(540, 86), () => UpgradeStat("Smash"), 24).GetComponentInChildren<Text>();
            _shopStaminaTxt = CreateButton(_shopPanel.transform, "THỂ LỰC (STAMINA)", new Color(0.15f, 0.62f, 0.38f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(-300, 58), new Vector2(540, 86), () => UpgradeStat("Stamina"), 24).GetComponentInChildren<Text>();
            _shopControlTxt = CreateButton(_shopPanel.transform, "ĐỘ CHUẨN (CONTROL)", new Color(0.52f, 0.32f, 0.72f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(300, 58), new Vector2(540, 86), () => UpgradeStat("Net"), 24).GetComponentInChildren<Text>();

            _shopRacketTxt = CreateButton(_shopPanel.transform, "NÂNG CẤP VỢT", new Color(0.84f, 0.56f, 0.10f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(-300, -58), new Vector2(540, 86), () =>
            {
                int next = CareerAndProgression.RacketTier + 1;
                if (next < CareerAndProgression.RacketCosts.Length && CareerAndProgression.Coins >= CareerAndProgression.RacketCosts[next])
                {
                    CareerAndProgression.Coins -= CareerAndProgression.RacketCosts[next];
                    CareerAndProgression.RacketTier = next;
                    AudioManager.Instance?.PlayPointResult(true);
                    RefreshShopPanel();
                }
            }, 22).GetComponentInChildren<Text>();

            _shopShoeTxt = CreateButton(_shopPanel.transform, "NÂNG CẤP GIÀY", new Color(0.12f, 0.66f, 0.58f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(300, -58), new Vector2(540, 86), () =>
            {
                int next = CareerAndProgression.ShoeTier + 1;
                if (next < CareerAndProgression.ShoeCosts.Length && CareerAndProgression.Coins >= CareerAndProgression.ShoeCosts[next])
                {
                    CareerAndProgression.Coins -= CareerAndProgression.ShoeCosts[next];
                    CareerAndProgression.ShoeTier = next;
                    AudioManager.Instance?.PlayPointResult(true);
                    RefreshShopPanel();
                }
            }, 22).GetComponentInChildren<Text>();

            _shopAthleteTxt = CreateButton(_shopPanel.transform, "ĐỔI VĐV", new Color(0.22f, 0.28f, 0.38f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0, -172), new Vector2(960, 84), () =>
            {
                CareerAndProgression.SelectedAthleteIndex = (CareerAndProgression.SelectedAthleteIndex + 1) % 4;
                RefreshShopPanel();
            }, 25).GetComponentInChildren<Text>();

            _shopPanel.SetActive(false);
        }

        private void UpgradeStat(string stat)
        {
            int cur = stat switch
            {
                "Smash" => CareerAndProgression.SmashLevel,
                "Speed" => CareerAndProgression.SpeedLevel,
                "Stamina" => CareerAndProgression.StaminaLevel,
                _ => CareerAndProgression.NetLevel
            };
            int cost = CareerAndProgression.GetUpgradeCost(cur);
            if (cur >= 10 || CareerAndProgression.Coins < cost) return;
            CareerAndProgression.Coins -= cost;
            if (stat == "Smash") CareerAndProgression.SmashLevel = cur + 1;
            else if (stat == "Speed") CareerAndProgression.SpeedLevel = cur + 1;
            else if (stat == "Stamina") CareerAndProgression.StaminaLevel = cur + 1;
            else CareerAndProgression.NetLevel = cur + 1;
            RefreshShopPanel();
        }

        private void RefreshShopPanel()
        {
            if (_shopSpeedTxt != null) _shopSpeedTxt.text = $"SPEED (TỐC ĐỘ) Lv.{CareerAndProgression.SpeedLevel}/10 ({CareerAndProgression.GetUpgradeCost(CareerAndProgression.SpeedLevel)} Xu)";
            if (_shopSmashTxt != null) _shopSmashTxt.text = $"SMASH (LỰC ĐẬP) Lv.{CareerAndProgression.SmashLevel}/10 ({CareerAndProgression.GetUpgradeCost(CareerAndProgression.SmashLevel)} Xu)";
            if (_shopStaminaTxt != null) _shopStaminaTxt.text = $"STAMINA (THỂ LỰC) Lv.{CareerAndProgression.StaminaLevel}/10 ({CareerAndProgression.GetUpgradeCost(CareerAndProgression.StaminaLevel)} Xu)";
            if (_shopControlTxt != null) _shopControlTxt.text = $"CONTROL (CHUẨN XÁC) Lv.{CareerAndProgression.NetLevel}/10 ({CareerAndProgression.GetUpgradeCost(CareerAndProgression.NetLevel)} Xu)";

            int rt = CareerAndProgression.RacketTier;
            if (_shopRacketTxt != null)
            {
                _shopRacketTxt.text = rt < 3
                    ? $"VỢT: {CareerAndProgression.RacketNames[rt]} → {CareerAndProgression.RacketNames[rt + 1]} ({CareerAndProgression.RacketCosts[rt + 1]} Xu)"
                    : $"VỢT TỐI THƯỢNG: {CareerAndProgression.RacketNames[rt]} (MAX)";
            }

            int st = CareerAndProgression.ShoeTier;
            if (_shopShoeTxt != null)
            {
                _shopShoeTxt.text = st < 3
                    ? $"GIÀY: {CareerAndProgression.ShoeNames[st]} → {CareerAndProgression.ShoeNames[st + 1]} ({CareerAndProgression.ShoeCosts[st + 1]} Xu)"
                    : $"GIÀY TỐI THƯỢNG: {CareerAndProgression.ShoeNames[st]} (MAX)";
            }

            string[] names = { "VĐV: Minh Quân (Đỏ VN)", "VĐV: Alex (Xanh Pro)", "VĐV: Linh Chi (Vàng)", "VĐV: Hana (Ngọc)" };
            if (_shopAthleteTxt != null)
                _shopAthleteTxt.text = $"{names[CareerAndProgression.SelectedAthleteIndex]}  •  Xu: {CareerAndProgression.Coins}";
        }

        private void BuildSettingsPanel()
        {
            _settingsPanel = CreatePanel("SettingsPanel", new Color(0.05f, 0.08f, 0.14f, 0.96f));
            CreateText(_settingsPanel.transform, "CÀI ĐẶT GAME", 48, Color.white, TextAnchor.MiddleCenter, new Vector2(0.5f, 1), new Vector2(0.5f, 1), new Vector2(0, -70), new Vector2(800, 70));
            CreateButton(_settingsPanel.transform, "< QUAY LẠI", new Color(0.35f, 0.2f, 0.2f), new Vector2(0, 1), new Vector2(0, 1), new Vector2(150, -70), new Vector2(220, 65), ShowMenu, 26);

            _settingsDiffTxt = CreateButton(_settingsPanel.transform, "ĐỘ KHÓ MẶC ĐỊNH: QUỐC GIA (NORMAL)", new Color(0.84f, 0.42f, 0.12f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0, 210), new Vector2(740, 74), () =>
            {
                Match?.CycleDefaultDifficulty();
                RefreshReplayToggleTexts();
            }, 22).GetComponentInChildren<Text>();
            CreateButton(_settingsPanel.transform, "ĐỔI GÓC CAMERA (BWF FULL / PURE ACTION / CAO)", new Color(0.15f, 0.45f, 0.65f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0, 120), new Vector2(740, 74), () =>
            {
                if (CamCtrl != null)
                    CamCtrl.Preset = (CameraPreset)(((int)CamCtrl.Preset + 1) % 3);
            }, 22);
            CreateButton(_settingsPanel.transform, "ĐỔI SÂN GIẢI ĐẤU (SUPER 100 / 300 / 500 / 1000 / FINALS)", new Color(0.76f, 0.48f, 0.10f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0, 30), new Vector2(740, 74), () =>
            {
                Match?.CycleArenaTheme();
            }, 21);
            _settingsReplayTxt = CreateButton(_settingsPanel.transform, "REPLAY PHA ĂN ĐIỂM: BẬT", new Color(0.12f, 0.62f, 0.46f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0, -60), new Vector2(740, 74), () =>
            {
                Match?.TogglePointReplay();
                RefreshReplayToggleTexts();
            }, 23).GetComponentInChildren<Text>();
            CreateButton(_settingsPanel.transform, "HỖ TRỢ DI CHUYỂN (MOVE ASSIST): TẮT / VỪA / MẠNH", new Color(0.22f, 0.34f, 0.52f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0, -150), new Vector2(740, 74), () =>
            {
                if (Match != null)
                {
                    Match.CycleFootworkAssist();
                    RefreshAssistButton();
                }
            }, 22);

            _settingsPanel.SetActive(false);
        }

        private void BuildMatchHUD()
        {
            _hudPanel = CreatePanel("MatchHUD", new Color(0, 0, 0, 0));

            // Top-Left Sleek BWF Broadcast Scoreboard + Integrated Micro-Meters
            GameObject sb = new GameObject("Scoreboard");
            sb.transform.SetParent(_hudPanel.transform, false);
            var sbRt = sb.AddComponent<RectTransform>();
            sbRt.anchorMin = new Vector2(0f, 1f); sbRt.anchorMax = new Vector2(0f, 1f);
            sbRt.anchoredPosition = new Vector2(360, -56); sbRt.sizeDelta = new Vector2(680, 92);
            sb.AddComponent<Image>().color = new Color(0.04f, 0.08f, 0.16f, 0.84f);

            // Team color accent stripes
            GameObject s1 = new GameObject("StripeP1"); s1.transform.SetParent(sb.transform, false);
            var s1Rt = s1.AddComponent<RectTransform>(); s1Rt.anchorMin = new Vector2(0, 0.35f); s1Rt.anchorMax = new Vector2(0, 0.92f);
            s1Rt.anchoredPosition = new Vector2(8, 0); s1Rt.sizeDelta = new Vector2(8, 0);
            s1.AddComponent<Image>().color = new Color(0.21f, 0.96f, 0.78f);

            GameObject s2 = new GameObject("StripeP2"); s2.transform.SetParent(sb.transform, false);
            var s2Rt = s2.AddComponent<RectTransform>(); s2Rt.anchorMin = new Vector2(1, 0.35f); s2Rt.anchorMax = new Vector2(1, 0.92f);
            s2Rt.anchoredPosition = new Vector2(-8, 0); s2Rt.sizeDelta = new Vector2(8, 0);
            s2.AddComponent<Image>().color = new Color(1f, 0.48f, 0.25f);

            _scorePlayerTxt = CreateText(sb.transform, "BẠN  0", 30, new Color(0.21f, 0.96f, 0.78f), TextAnchor.MiddleLeft, new Vector2(0, 0.32f), new Vector2(0.42f, 1f), new Vector2(24, 0), Vector2.zero);
            _setsTxt = CreateText(sb.transform, "SET 0 - 0", 20, new Color(0.82f, 0.90f, 1f), TextAnchor.MiddleCenter, new Vector2(0.40f, 0.32f), new Vector2(0.60f, 1f), Vector2.zero, Vector2.zero);
            _scoreOppTxt = CreateText(sb.transform, "0  ĐỐI THỦ", 30, new Color(1f, 0.56f, 0.32f), TextAnchor.MiddleRight, new Vector2(0.58f, 0.32f), new Vector2(1f, 1f), new Vector2(-24, 0), Vector2.zero);

            // Integrated slim Stamina & Shuttle micro-bars inside bottom of Broadcast strip
            CreateText(sb.transform, "STAMINA", 14, new Color(0.72f, 0.82f, 0.94f), TextAnchor.MiddleLeft, new Vector2(0, 0), new Vector2(0.14f, 0.32f), new Vector2(16, 0), Vector2.zero);
            GameObject stBg = new GameObject("StaminaBg");
            stBg.transform.SetParent(sb.transform, false);
            var stRt = stBg.AddComponent<RectTransform>();
            stRt.anchorMin = new Vector2(0.14f, 0.10f); stRt.anchorMax = new Vector2(0.47f, 0.24f);
            stRt.offsetMin = Vector2.zero; stRt.offsetMax = Vector2.zero;
            stBg.AddComponent<Image>().color = new Color(1f, 1f, 1f, 0.14f);
            GameObject stFill = new GameObject("StaminaFill");
            stFill.transform.SetParent(stBg.transform, false);
            var sfRt = stFill.AddComponent<RectTransform>();
            sfRt.anchorMin = Vector2.zero; sfRt.anchorMax = Vector2.one; sfRt.offsetMin = Vector2.zero; sfRt.offsetMax = Vector2.zero;
            _staminaFill = stFill.AddComponent<Image>();
            _staminaFill.type = Image.Type.Filled; _staminaFill.fillMethod = Image.FillMethod.Horizontal;

            _shuttleCondTxt = CreateText(sb.transform, "100%", 14, new Color(0.72f, 0.82f, 0.94f), TextAnchor.MiddleRight, new Vector2(0.50f, 0), new Vector2(0.64f, 0.32f), Vector2.zero, Vector2.zero);
            GameObject shBg = new GameObject("ShuttleBg");
            shBg.transform.SetParent(sb.transform, false);
            var shRt = shBg.AddComponent<RectTransform>();
            shRt.anchorMin = new Vector2(0.66f, 0.10f); shRt.anchorMax = new Vector2(0.97f, 0.24f);
            shRt.offsetMin = Vector2.zero; shRt.offsetMax = Vector2.zero;
            shBg.AddComponent<Image>().color = new Color(1f, 1f, 1f, 0.14f);
            GameObject shFill = new GameObject("ShuttleFill");
            shFill.transform.SetParent(shBg.transform, false);
            var shfRt = shFill.AddComponent<RectTransform>();
            shfRt.anchorMin = Vector2.zero; shfRt.anchorMax = Vector2.one; shfRt.offsetMin = Vector2.zero; shfRt.offsetMax = Vector2.zero;
            _shuttleBarFill = shFill.AddComponent<Image>();
            _shuttleBarFill.color = new Color(0.32f, 0.88f, 1f);
            _shuttleBarFill.type = Image.Type.Filled; _shuttleBarFill.fillMethod = Image.FillMethod.Horizontal;

            // Compact Top-Right Utility Pills (Pause button + Camera + Move Assist + Change Shuttle!)
            CreateButton(_hudPanel.transform, "❚❚", new Color(0.82f, 0.48f, 0.10f, 0.90f), new Vector2(1, 1), new Vector2(1, 1), new Vector2(-46, -42), new Vector2(64, 48), () => Match?.TogglePause(), 22);
            CreateButton(_hudPanel.transform, "CAM", new Color(0.06f, 0.10f, 0.20f, 0.82f), new Vector2(1, 1), new Vector2(1, 1), new Vector2(-132, -42), new Vector2(88, 48), () =>
            {
                if (CamCtrl != null)
                    CamCtrl.Preset = (CameraPreset)(((int)CamCtrl.Preset + 1) % 3);
            }, 20);
            _assistHudBtn = CreateButton(_hudPanel.transform, "ASSIST: OFF", new Color(0.16f, 0.20f, 0.28f, 0.85f), new Vector2(1, 1), new Vector2(1, 1), new Vector2(-264, -42), new Vector2(152, 48), () =>
            {
                if (Match != null)
                {
                    Match.CycleFootworkAssist();
                    RefreshAssistButton();
                }
            }, 18);
            _changeShuttleBtn = CreateButton(_hudPanel.transform, "ĐỔI CẦU MỚI", new Color(0.10f, 0.56f, 0.74f, 0.92f), new Vector2(1, 1), new Vector2(1, 1), new Vector2(-430, -42), new Vector2(158, 48), () => Match?.RequestShuttleChange(false), 19);
            _challengeBtn = CreateButton(_hudPanel.transform, "HAWK-EYE CHALLENGE", new Color(0.92f, 0.50f, 0.12f, 0.95f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0, 120), new Vector2(310, 68), () => Match?.TriggerHawkEyeChallenge(), 24);

            // Point-Winner Broadcast Slow-Mo Replay Pill + Skip Button
            _replayBannerObj = new GameObject("ReplayBanner");
            _replayBannerObj.transform.SetParent(_hudPanel.transform, false);
            var rbRt = _replayBannerObj.AddComponent<RectTransform>();
            rbRt.anchorMin = new Vector2(0.5f, 0f); rbRt.anchorMax = new Vector2(0.5f, 0f);
            rbRt.anchoredPosition = new Vector2(0, 74); rbRt.sizeDelta = new Vector2(580, 64);
            _replayBannerObj.AddComponent<Image>().color = new Color(0.04f, 0.08f, 0.16f, 0.90f);
            CreateText(_replayBannerObj.transform, "● REPLAY • PHA ĂN ĐIỂM", 22, new Color(1f, 0.42f, 0.36f), TextAnchor.MiddleLeft, new Vector2(0, 0), new Vector2(0.68f, 1), new Vector2(22, 0), Vector2.zero);
            CreateButton(_replayBannerObj.transform, "BỎ QUA ▶", new Color(0.84f, 0.56f, 0.10f), new Vector2(1, 0.5f), new Vector2(1, 0.5f), new Vector2(-92, 0), new Vector2(160, 46), () => Match?.SkipPointReplay(), 20);
            _replayBannerObj.SetActive(false);

            _bannerTxt = CreateText(_hudPanel.transform, "", 40, Color.white, TextAnchor.MiddleCenter, new Vector2(0.5f, 0.78f), new Vector2(0.5f, 0.78f), Vector2.zero, new Vector2(1450, 70));
            _bannerTxt.horizontalOverflow = HorizontalWrapMode.Overflow;
            _smashSpeedTxt = CreateText(_hudPanel.transform, "265 KM/H!", 52, new Color(1f, 0.45f, 0.1f), TextAnchor.MiddleCenter, new Vector2(0.5f, 0.68f), new Vector2(0.5f, 0.68f), Vector2.zero, new Vector2(600, 70));
            _smashSpeedTxt.gameObject.SetActive(false);

            // Sweet-Spot Timing Ring around shuttle
            GameObject trObj = new GameObject("TimingRing");
            trObj.transform.SetParent(_hudPanel.transform, false);
            var trRt = trObj.AddComponent<RectTransform>();
            trRt.sizeDelta = new Vector2(82, 82);
            _timingRing = trObj.AddComponent<Image>();
            _timingRing.sprite = _circleSprite;
            _timingRing.color = new Color(0.2f, 1f, 0.5f, 0.42f);
            trObj.SetActive(false);

            // Left Virtual Touch Joystick
            GameObject jBg = new GameObject("VirtualJoystickBg");
            jBg.transform.SetParent(_hudPanel.transform, false);
            _joyBg = jBg.AddComponent<RectTransform>();
            _joyBg.anchorMin = new Vector2(0, 0); _joyBg.anchorMax = new Vector2(0, 0);
            _joyBg.anchoredPosition = new Vector2(210, 200); _joyBg.sizeDelta = new Vector2(240, 240);
            var jBgImg = jBg.AddComponent<Image>();
            jBgImg.sprite = _circleSprite;
            jBgImg.color = new Color(1f, 1f, 1f, 0.16f);

            GameObject jKb = new GameObject("JoystickKnob");
            jKb.transform.SetParent(jBg.transform, false);
            _joyKnob = jKb.AddComponent<RectTransform>();
            _joyKnob.sizeDelta = new Vector2(96, 96);
            var jKbImg = jKb.AddComponent<Image>();
            jKbImg.sprite = _circleSprite;
            jKbImg.color = new Color(0.25f, 0.95f, 0.78f, 0.75f);

            var trigger = jBg.AddComponent<EventTrigger>();
            AddTrigger(trigger, EventTriggerType.PointerDown, OnJoyDown);
            AddTrigger(trigger, EventTriggerType.Drag, OnJoyDrag);
            AddTrigger(trigger, EventTriggerType.PointerUp, OnJoyUp);

            // Dynamic Shot Power Gauge right above the circular action pad!
            _powerGaugeObj = new GameObject("ShotPowerGauge");
            _powerGaugeObj.transform.SetParent(_hudPanel.transform, false);
            var pgRt = _powerGaugeObj.AddComponent<RectTransform>();
            pgRt.anchorMin = new Vector2(1, 0); pgRt.anchorMax = new Vector2(1, 0);
            pgRt.anchoredPosition = new Vector2(-210, 420); pgRt.sizeDelta = new Vector2(210, 26);
            _powerGaugeObj.AddComponent<Image>().color = new Color(0.04f, 0.08f, 0.16f, 0.88f);
            var pgFillObj = new GameObject("Fill");
            pgFillObj.transform.SetParent(_powerGaugeObj.transform, false);
            var pgfRt = pgFillObj.AddComponent<RectTransform>();
            pgfRt.anchorMin = Vector2.zero; pgfRt.anchorMax = Vector2.one; pgfRt.offsetMin = new Vector2(3, 3); pgfRt.offsetMax = new Vector2(-3, -3);
            _powerGaugeFill = pgFillObj.AddComponent<Image>();
            _powerGaugeFill.type = Image.Type.Filled; _powerGaugeFill.fillMethod = Image.FillMethod.Horizontal;
            _powerGaugeLbl = CreateText(_powerGaugeObj.transform, "CHUẨN", 16, Color.white, TextAnchor.MiddleCenter, Vector2.zero, Vector2.one, new Vector2(0, 24), new Vector2(0, 24));
            _powerGaugeObj.SetActive(false);

            // Right Side 4 Authentic Badminton Circular Action Buttons (Zero-Lag Tap <0.12s + Power Gauge on Hold!)
            CreateCircularActionButton(_hudPanel.transform, "ĐẬP CẦU\nKÉO ↑ NHẢY", new Color(0.90f, 0.22f, 0.18f, 0.90f), new Vector2(-132, 248), 162f,
                onTap: () => Match?.ReleaseShotCharge(ShotType.Smash, false, false),
                onDragUp: () => Match?.ReleaseShotCharge(ShotType.Smash, true, false),
                dragUpBanner: "↑ NHẢY ĐẬP!");

            CreateCircularActionButton(_hudPanel.transform, "PHÔNG\nBỔNG [J]", new Color(0.12f, 0.54f, 0.88f, 0.88f), new Vector2(-298, 306), 138f,
                onTap: () => Match?.ReleaseShotCharge(ShotType.Clear, false, false),
                onDragUp: () => Match?.ReleaseShotCharge(ShotType.Clear, false, false),
                dragUpBanner: "↑ PHÔNG NHANH!");

            CreateCircularActionButton(_hudPanel.transform, "BỎ NHỎ\nLƯỚI [K]", new Color(0.12f, 0.70f, 0.44f, 0.88f), new Vector2(-290, 140), 138f,
                onTap: () => Match?.ReleaseShotCharge(ShotType.Drop, false, false),
                onDragUp: () => Match?.ReleaseShotCharge(ShotType.NetShot, false, false),
                dragUpBanner: "↑ GÀI LƯỚI SÁT!");

            CreateCircularActionButton(_hudPanel.transform, "TẠT CẦU\nKÉO ↑ CỨU", new Color(0.86f, 0.58f, 0.10f, 0.88f), new Vector2(-128, 96), 128f,
                onTap: () => Match?.ReleaseShotCharge(ShotType.Drive, false, false),
                onDragUp: () => Match?.ReleaseShotCharge(ShotType.Lift, false, true),
                dragUpBanner: "↑ BAY NGƯỜI CỨU CẦU!");

            _hudPanel.SetActive(false);
        }

        private void CreateCircularActionButton(Transform parent, string label, Color bg, Vector2 pos, float diameter, Action onTap, Action onDragUp, string dragUpBanner)
        {
            GameObject go = new GameObject("CircleBtn_" + label.Split('\n')[0]);
            go.transform.SetParent(parent, false);
            var rt = go.AddComponent<RectTransform>();
            rt.anchorMin = new Vector2(1, 0); rt.anchorMax = new Vector2(1, 0);
            rt.anchoredPosition = pos; rt.sizeDelta = new Vector2(diameter, diameter);
            var img = go.AddComponent<Image>();
            img.sprite = _circleSprite;
            img.color = bg;

            var txt = CreateText(go.transform, label, diameter > 150 ? 22 : 20, Color.white, TextAnchor.MiddleCenter, Vector2.zero, Vector2.one, Vector2.zero, Vector2.zero);
            txt.raycastTarget = false;

            var et = go.AddComponent<EventTrigger>();
            Vector2 startPos = Vector2.zero;
            bool draggedUp = false;
            Color origColor = bg;

            AddTrigger(et, EventTriggerType.PointerDown, d =>
            {
                var pd = (PointerEventData)d;
                startPos = pd.position;
                draggedUp = false;
                rt.localScale = Vector3.one * 0.93f;
                Match?.StartShotCharge();
            });
            AddTrigger(et, EventTriggerType.Drag, d =>
            {
                var pd = (PointerEventData)d;
                if (pd.position.y - startPos.y > 38f)
                {
                    if (!draggedUp)
                    {
                        draggedUp = true;
                        img.color = Color.Lerp(origColor, Color.yellow, 0.45f);
                        rt.localScale = Vector3.one * 1.08f;
                        ShowBanner(dragUpBanner, new Color(1f, 0.85f, 0.2f));
                    }
                }
            });
            AddTrigger(et, EventTriggerType.PointerUp, d =>
            {
                img.color = origColor;
                rt.localScale = Vector3.one;
                AudioManager.Instance?.PlayUIClick();
                if (draggedUp) onDragUp?.Invoke();
                else onTap?.Invoke();
            });
        }

        private void BuildPausePanel()
        {
            _pausePanel = CreatePanel("PausePanel", new Color(0.03f, 0.06f, 0.12f, 0.86f));
            CreateText(_pausePanel.transform, "TẠM DỪNG (PAUSED)", 56, new Color(1f, 0.84f, 0.30f), TextAnchor.MiddleCenter, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0, 245), new Vector2(820, 76));
            CreateButton(_pausePanel.transform, "▶ TIẾP TỤC (ESC)", new Color(0.08f, 0.62f, 0.45f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0, 145), new Vector2(490, 72), () => Match?.SetPaused(false), 26);
            CreateButton(_pausePanel.transform, "ĐỔI CẦU MỚI (100% CHUẨN)", new Color(0.84f, 0.54f, 0.10f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0, 62), new Vector2(490, 68), () =>
            {
                Match?.RequestShuttleChange(true);
                Match?.SetPaused(false);
            }, 24);
            _pauseReplayTxt = CreateButton(_pausePanel.transform, "REPLAY PHA ĂN ĐIỂM: BẬT", new Color(0.18f, 0.38f, 0.58f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0, -18), new Vector2(490, 66), () =>
            {
                Match?.TogglePointReplay();
                RefreshReplayToggleTexts();
            }, 23).GetComponentInChildren<Text>();
            CreateButton(_pausePanel.transform, "CHƠI LẠI TRẬN NÀY", new Color(0.14f, 0.48f, 0.80f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0, -98), new Vector2(490, 66), () => Match?.StartGame(Match.CurrentMode, Match.CurrentDifficulty, Match.CurrentTourIndex, Match.CurrentTraining), 24);
            CreateButton(_pausePanel.transform, "ĐỔI GÓC CAMERA", new Color(0.22f, 0.30f, 0.44f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0, -174), new Vector2(490, 62), () =>
            {
                if (CamCtrl != null) CamCtrl.Preset = (CameraPreset)(((int)CamCtrl.Preset + 1) % 3);
            }, 22);
            CreateButton(_pausePanel.transform, "VỀ MENU CHÍNH", new Color(0.58f, 0.20f, 0.20f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0, -248), new Vector2(490, 66), ShowMenu, 24);
            _pausePanel.SetActive(false);
        }

        private void RefreshReplayToggleTexts()
        {
            bool on = Match == null || Match.PointReplayEnabled;
            string lbl = $"REPLAY PHA ĂN ĐIỂM: {(on ? "BẬT" : "TẮT")}";
            if (_settingsReplayTxt != null) _settingsReplayTxt.text = lbl;
            if (_pauseReplayTxt != null) _pauseReplayTxt.text = lbl;
            if (_settingsDiffTxt != null && Match != null)
            {
                string dName = Match.DefaultDifficulty switch
                {
                    AIDifficulty.Club => "CÂU LẠC BỘ (DỄ)",
                    AIDifficulty.National => "QUỐC GIA (NORMAL)",
                    AIDifficulty.WorldTop10 => "TOP 10 TG (KHÓ)",
                    _ => "HUYỀN THOẠI BWF"
                };
                _settingsDiffTxt.text = $"ĐỘ KHÓ MẶC ĐỊNH: {dName}";
            }
        }

        private void BuildEndPanel()
        {
            _endPanel = CreatePanel("EndPanel", new Color(0.04f, 0.07f, 0.12f, 0.94f));
            _endTitleTxt = CreateText(_endPanel.transform, "CHIẾN THẮNG!", 68, new Color(0.25f, 1f, 0.65f), TextAnchor.MiddleCenter, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0, 140), new Vector2(900, 100));
            _endDetailTxt = CreateText(_endPanel.transform, "", 34, Color.white, TextAnchor.MiddleCenter, new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(0, 25), new Vector2(900, 90));
            CreateButton(_endPanel.transform, "CHƠI LẠI", new Color(0.12f, 0.6f, 0.45f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(-180, -130), new Vector2(300, 85), () => Match?.StartGame(Match.CurrentMode, Match.CurrentDifficulty, Match.CurrentTourIndex, Match.CurrentTraining), 30);
            CreateButton(_endPanel.transform, "VỀ MENU", new Color(0.25f, 0.35f, 0.52f), new Vector2(0.5f, 0.5f), new Vector2(0.5f, 0.5f), new Vector2(180, -130), new Vector2(300, 85), ShowMenu, 30);
            _endPanel.SetActive(false);
        }

        private void AddTrigger(EventTrigger trig, EventTriggerType type, Action<BaseEventData> cb)
        {
            var entry = new EventTrigger.Entry { eventID = type };
            entry.callback.AddListener(d => cb(d));
            trig.triggers.Add(entry);
        }

        private void OnJoyDown(BaseEventData d)
        {
            var pd = (PointerEventData)d;
            _joyActive = true;
            _joyPointerId = pd.pointerId;
            UpdateJoy(pd);
        }

        private void OnJoyDrag(BaseEventData d)
        {
            var pd = (PointerEventData)d;
            if (_joyActive && pd.pointerId == _joyPointerId) UpdateJoy(pd);
        }

        private void OnJoyUp(BaseEventData d)
        {
            _joyActive = false;
            _joyKnob.anchoredPosition = Vector2.zero;
            Match?.SetMoveJoystick(Vector2.zero);
        }

        private void UpdateJoy(PointerEventData pd)
        {
            RectTransformUtility.ScreenPointToLocalPointInRectangle(_joyBg, pd.position, pd.pressEventCamera, out Vector2 local);
            float maxR = 100f;
            Vector2 clamped = Vector2.ClampMagnitude(local, maxR);
            _joyKnob.anchoredPosition = clamped;
            float rawMag = clamped.magnitude / maxR;
            const float deadzone = 0.12f;
            if (rawMag <= deadzone)
            {
                Match?.SetMoveJoystick(Vector2.zero);
            }
            else
            {
                float curved = Mathf.Pow((rawMag - deadzone) / (1f - deadzone), 1.35f);
                Match?.SetMoveJoystick(clamped.normalized * curved);
            }
        }

        private void StartPlay(GameMode mode, AIDifficulty diff, int tourIdx = 0, TrainingType trainType = TrainingType.SmashTarget)
        {
            _menuPanel.SetActive(false);
            _careerPanel.SetActive(false);
            _shopPanel.SetActive(false);
            _settingsPanel.SetActive(false);
            _endPanel.SetActive(false);
            _hudPanel.SetActive(true);
            Match?.StartGame(mode, diff, tourIdx, trainType);
            RefreshAssistButton();
            RefreshHUD();
        }

        private void RefreshAssistButton()
        {
            if (_assistHudBtn == null || Match == null) return;
            float a = Match.FootworkAssist;
            var txt = _assistHudBtn.GetComponentInChildren<Text>();
            var img = _assistHudBtn.GetComponent<Image>();
            if (a <= 0.05f)
            {
                if (txt != null) txt.text = "ASSIST: OFF";
                if (img != null) img.color = new Color(0.16f, 0.20f, 0.28f, 0.85f);
            }
            else if (a > 0.85f)
            {
                if (txt != null) txt.text = "ASSIST: MAX";
                if (img != null) img.color = new Color(0.12f, 0.72f, 0.48f, 0.95f);
            }
            else
            {
                if (txt != null) txt.text = "ASSIST: ON";
                if (img != null) img.color = new Color(0.08f, 0.60f, 0.42f, 0.90f);
            }
        }

        public void ShowMenu()
        {
            _menuPanel.SetActive(true);
            _careerPanel.SetActive(false);
            _shopPanel.SetActive(false);
            _settingsPanel.SetActive(false);
            _hudPanel.SetActive(false);
            if (_pausePanel != null) _pausePanel.SetActive(false);
            _endPanel.SetActive(false);
            if (_coinsTxt != null) _coinsTxt.text = $"XU: {CareerAndProgression.Coins}";
            if (_rankTxt != null) _rankTxt.text = $"HẠNG TG: #{CareerAndProgression.WorldRank}";
            Match?.StartMenuExhibition();
        }

        private void RefreshHUD()
        {
            if (Match == null) return;
            if (Match.CurrentMode == GameMode.TrainingDrill)
            {
                _scorePlayerTxt.text = $"TRÚNG: {Match.TrainingHits}";
                _setsTxt.text = "LUYỆN TẬP";
                _scoreOppTxt.text = $"LƯỢT: {Match.TrainingAttempts}";
            }
            else
            {
                string srvP = Match.ServingTeam < 0 ? "● " : "";
                string srvO = Match.ServingTeam > 0 ? " ●" : "";
                _scorePlayerTxt.text = $"{srvP}BẠN  {Match.PlayerScore}";
                _setsTxt.text = $"SET {Match.PlayerSets} - {Match.OpponentSets}";
                _scoreOppTxt.text = $"{Match.OpponentScore}  ĐỐI THỦ{srvO}";
            }
        }

        private void ShowBanner(string msg, Color col)
        {
            if (_bannerTxt == null) return;
            _bannerTxt.text = msg;
            _bannerTxt.color = col;
        }

        private void ShowSmashSpeed(float kmh)
        {
            if (_smashSpeedTxt == null) return;
            _smashSpeedTxt.text = $"SMASH {Mathf.RoundToInt(kmh)} KM/H!";
            _smashSpeedTxt.gameObject.SetActive(true);
            _smashPopupTimer = 1.25f;
        }

        private void ShowMatchEnd(bool playerWon)
        {
            _hudPanel.SetActive(false);
            _endPanel.SetActive(true);
            _endTitleTxt.text = playerWon ? "CHIẾN THẮNG TUYỆT ĐỐI!" : "CỐ GẮNG LẦN SAU!";
            _endTitleTxt.color = playerWon ? new Color(0.25f, 1f, 0.65f) : new Color(1f, 0.45f, 0.35f);
            _endDetailTxt.text = $"Tỉ số Set: {Match.PlayerSets} - {Match.OpponentSets}\nTổng Xu: {CareerAndProgression.Coins}  |  Hạng Thế Giới: #{CareerAndProgression.WorldRank}";
        }
    }
}
