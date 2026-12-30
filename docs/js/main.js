import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import {
  ASSET_VERSION, COURT, GRAVITY, BASE_VT, SHUTTLE_RADIUS,
  TOURNAMENTS, ARENA_THEMES, CUSTOM_FLAGS, REGION_PRESETS, CUSTOM_JERSEYS,
  CUSTOM_SHORTS, CUSTOM_HAIRS, CUSTOM_SKINS, CUSTOM_BANDS, CUSTOM_GLASSES_FRAMES, CUSTOM_CELEBS,
  ATHLETE_KEYS, ATHLETE_NAMES, ATHLETE_NAMES_EN, AI_PROFILES,
  NET_PHYSICS_DT, NET_MAX_SUBSTEPS, NET_HISTORY_MS, NET_MAX_REWIND_MS,
  NET_MAX_SHOT_AGE_MS, NET_INPUT_TIMEOUT_MS, NET_INTERP_DELAY_P2P_MS,
  NET_INTERP_DELAY_HIGH_P2P_MS, NET_INTERP_DELAY_CLOUD_MS, NET_REMOTE_MAX_EXTRAP_MS,
  NET_SHUTTLE_SNAP_ERR, NET_SHUTTLE_SOFT_ERR, NET_VISUAL_DECAY_RATE,
  NET_REMOTE_MAX_BUF, NET_REMOTE_BUF_MAX_AGE_MS, NET_SHUTTLE_MAX_EXTRAP_SEC,
  NET_REMOTE_POS_REPORT_TOLERANCE, NET_ONLINE_PLAYER_STATS
} from './constants.js?v=130';
import {
  ORIGIN_STORIES, CAREER_ARCHETYPES, BWF_RIVALS, BWF_CALENDAR,
  ROUND_LABELS, SEASON_OBJECTIVES, calcOVR, calcWorldRankFromPts,
  createRookieCareer, createTournamentDraw, getActiveMatchInfo
} from './career.js?v=130';
import { stepShuttle, simulateLanding, solveShotVelocity } from './physics.js?v=130';
import { DoublesServeManager, ShotPowerGauge, HawkEyeSystem } from './rules.js?v=130';
import { SoundBank } from './audio.js?v=130';
import { createSoftBlobShadow, FeatherBurstFX, SmashShockwaveEffect, ShuttleTrailRenderer, attachDestructibleFeathers, applyShuttleFeatherWear } from './vfx.js?v=130';
import { AthleteActor } from './athlete.js?v=130';
import { SocialMultiManager } from './multiplayer.js?v=130';
import { getLang, setLang, t } from './i18n.js?v=130';
import { RACKET_TIERS, RACKET_TIER_META, RACKET_TIER_ORDER, getRacketPreviewSrc } from './rackets.js?v=130';
import { SHOE_TIERS, SHOE_TIER_META, SHOE_TIER_ORDER, getShoePreviewSrc } from './shoes.js?v=130';
import {
  GACHA_RATE_TABLE, GACHA_CRATES, getCrateById, tierRank,
  rollCrateItem, loadGachaStats, recordGachaPulls
} from './gacha.js?v=130';
import { TutorialManager } from './tutorial.js?v=130';
import { AuthCloud } from './auth.js?v=130';

const Save = {
  get coins() { return +(localStorage.getItem('bp_coins') ?? 500); },
  set coins(v) { localStorage.setItem('bp_coins', Math.max(0, Math.round(v))); AuthCloud.scheduleSync(); },
  get rankPts() { return +(localStorage.getItem('bp_rpts') ?? 0); },
  set rankPts(v) { localStorage.setItem('bp_rpts', Math.max(0, Math.round(v))); AuthCloud.scheduleSync(); },
  get worldRank() { return Math.max(1, 150 - Math.floor(this.rankPts / 55)); },
  get unlockedTour() { return +(localStorage.getItem('bp_tour') ?? 0); },
  set unlockedTour(v) { localStorage.setItem('bp_tour', Math.min(TOURNAMENTS.length - 1, v)); AuthCloud.scheduleSync(); },
  get athleteIdx() { return +(localStorage.getItem('bp_ath') ?? 0) % 4; },
  set athleteIdx(v) { localStorage.setItem('bp_ath', ((v % 4) + 4) % 4); AuthCloud.scheduleSync(); },
  get racketTier() { return Math.min(RACKET_TIERS.length - 1, Math.max(0, +(localStorage.getItem('bp_rkt') ?? 0))); },
  set racketTier(v) { localStorage.setItem('bp_rkt', Math.min(RACKET_TIERS.length - 1, Math.max(0, v))); AuthCloud.scheduleSync(); },
  get ownedRackets() {
    try {
      const arr = JSON.parse(localStorage.getItem('bp_owned_rkts') || '[0]');
      const s = new Set([0, this.racketTier, ...(Array.isArray(arr) ? arr : [])]);
      return [...s].filter(i => i >= 0 && i < RACKET_TIERS.length);
    } catch { return [0]; }
  },
  addOwnedRacket(idx) {
    const s = new Set(this.ownedRackets);
    s.add(idx);
    localStorage.setItem('bp_owned_rkts', JSON.stringify([...s]));
    AuthCloud.scheduleSync();
  },
  removeOwnedRacket(idx) {
    if (idx <= 0) return false;
    const s = new Set(this.ownedRackets);
    if (!s.has(idx)) return false;
    s.delete(idx);
    if (this.racketTier === idx) this.racketTier = 0;
    localStorage.setItem('bp_owned_rkts', JSON.stringify([...s]));
    AuthCloud.scheduleSync();
    return true;
  },
  get customAthlete() {
    const def = {
      name: '', flag: '🇻🇳', baseIdx: this.athleteIdx, dominantHand: 'R', heightCm: 178, build: 1.0,
      shoulderScale: 1.0, age: 20, jerseyNum: 7,
      jerseyHex: null, shortsHex: null, hairHex: null, skinIdx: 0,
      headband: true, headbandHex: '#d92626',
      glasses: false, glassesHex: '#111827',
      wristbands: false, wristbandHex: '#f8fafc',
      armSleeve: false, sleeveHex: '#182032',
      kneeBrace: false, kneeHex: '#161d2e',
      ankleWrap: false, ankleHex: '#111827',
      archetype: 'all_rounder', celebration: 'fist'
    };
    try {
      const saved = JSON.parse(localStorage.getItem('bp_custom_ath') || 'null');
      return saved ? { ...def, ...saved } : def;
    } catch { return def; }
  },
  setCustomAthlete(patch) {
    const next = { ...this.customAthlete, ...patch };
    if (typeof next.baseIdx === 'number') this.athleteIdx = next.baseIdx;
    localStorage.setItem('bp_custom_ath', JSON.stringify(next));
    AuthCloud.scheduleSync();
    return next;
  },
  get shoeTier() { return Math.min(SHOE_TIERS.length - 1, Math.max(0, +(localStorage.getItem('bp_shoe') ?? 0))); },
  set shoeTier(v) { localStorage.setItem('bp_shoe', Math.min(SHOE_TIERS.length - 1, Math.max(0, v))); AuthCloud.scheduleSync(); },
  get ownedShoes() {
    try {
      const arr = JSON.parse(localStorage.getItem('bp_owned_shoes') || '[0]');
      const s = new Set([0, this.shoeTier, ...(Array.isArray(arr) ? arr : [])]);
      return [...s].filter(i => i >= 0 && i < SHOE_TIERS.length);
    } catch { return [0]; }
  },
  addOwnedShoe(idx) {
    const s = new Set(this.ownedShoes);
    s.add(idx);
    localStorage.setItem('bp_owned_shoes', JSON.stringify([...s]));
    AuthCloud.scheduleSync();
  },
  removeOwnedShoe(idx) {
    if (idx <= 0) return false;
    const s = new Set(this.ownedShoes);
    if (!s.has(idx)) return false;
    s.delete(idx);
    if (this.shoeTier === idx) this.shoeTier = 0;
    localStorage.setItem('bp_owned_shoes', JSON.stringify([...s]));
    AuthCloud.scheduleSync();
    return true;
  },
  get career() {
    const def = {
      created: false, week: 1, season: 1, energy: 100, form: 75, wins: 0, losses: 0, streak: 0,
      rp: 0, bestRank: 180, trophies: [], claimedObjectives: [],
      stats: { smash: 54, speed: 54, net: 54, stamina: 54 },
      xp: { smash: 0, speed: 0, net: 0, stamina: 0 },
      originId: 'academy', archetypeId: 'all_rounder', age: 17,
      activeTour: null, resultsHistory: []
    };
    try {
      const c = JSON.parse(localStorage.getItem('bp_career_v2') || 'null');
      if (!c) return def;
      return {
        ...def,
        ...c,
        stats: { ...def.stats, ...(c.stats || {}) },
        xp: { ...def.xp, ...(c.xp || {}) },
        trophies: Array.isArray(c.trophies) ? c.trophies : [],
        claimedObjectives: Array.isArray(c.claimedObjectives) ? c.claimedObjectives : [],
        resultsHistory: Array.isArray(c.resultsHistory) ? c.resultsHistory : []
      };
    } catch { return def; }
  },
  setCareer(patch) {
    const cur = this.career;
    const next = { ...cur, ...patch };
    if (patch.stats) next.stats = { ...cur.stats, ...patch.stats };
    if (patch.xp) next.xp = { ...cur.xp, ...patch.xp };
    next.energy = Math.max(0, Math.min(100, Math.round(next.energy)));
    next.form = Math.max(0, Math.min(100, Math.round(next.form)));
    const curRank = calcWorldRankFromPts(next.rp || 0);
    next.bestRank = Math.min(next.bestRank || 180, curRank);
    if (next.week > 52) { next.season += 1; next.week = 1; next.age = (next.age || 17) + 1; }
    localStorage.setItem('bp_career_v2', JSON.stringify(next));
    AuthCloud.scheduleSync();
    return next;
  },
  resetCareer() {
    localStorage.removeItem('bp_career_v2');
    this.unlockedTour = 0;
    AuthCloud.scheduleSync();
    return this.career;
  },
  addCareerXP(statKey, amount) {
    const c = this.career;
    const origin = ORIGIN_STORIES.find(o => o.id === c.originId) || ORIGIN_STORIES[0];
    const gain = Math.round(amount * (origin.xpMul || 1.0));
    const curVal = c.stats[statKey] || 54;
    let curXp = (c.xp[statKey] || 0) + gain;
    let nextVal = curVal;
    while (curXp >= 100 && nextVal < 99) {
      curXp -= 100;
      nextVal += 1;
    }
    if (nextVal >= 99) curXp = 0;
    this.setCareer({ stats: { [statKey]: nextVal }, xp: { [statKey]: curXp } });
    return { leveledUp: nextVal > curVal, nextVal, gain };
  },
  getCareerMatchAttrs() {
    // True Rookie-to-Legend scaling! 54 OVR Rookie feels genuinely humble & grows dramatically as you train/win!
    const c = this.career;
    const s = c.stats || { smash: 54, speed: 54, net: 54, stamina: 54 };
    const rt = RACKET_TIERS[this.racketTier] || RACKET_TIERS[0];
    const st = SHOE_TIERS[this.shoeTier] || SHOE_TIERS[0];
    const spN = Math.max(0, (s.speed - 40) / 59);
    const smN = Math.max(0, (s.smash - 40) / 59);
    const ntN = Math.max(0, (s.net - 40) / 59);
    const stN = Math.max(0, (s.stamina - 40) / 59);
    const tireMul = c.energy < 20 ? 0.88 : (c.energy < 40 ? 0.94 : 1.0);
    return {
      moveSpeed: (4.35 + spN * 2.55 + (st.speedBonus || 0) * 0.45 + (rt.speedBonus || 0) * 0.35) * tireMul,
      smashPower: (0.86 + smN * 0.50 + (rt.powerBonus || 0) * 0.45) * tireMul,
      netPrecision: (0.84 + ntN * 0.56 + (rt.precBonus || 0) * 0.45),
      staminaRecovery: (0.88 + stN * 0.50 + (st.stamRecBonus || 0) * 0.45),
      maxStamina: Math.round((85 + stN * 125 + (rt.staminaBonus || 0) * 0.35 + (st.staminaBonus || 0) * 0.35) * tireMul)
    };
  },
  MAX_STAT: 99,
  getStat(k) { return Math.min(99, Math.max(1, +(localStorage.getItem('bp_stat_' + k) ?? 1))); },
  setStat(k, v) { localStorage.setItem('bp_stat_' + k, Math.min(99, Math.max(1, Math.round(v)))); AuthCloud.scheduleSync(); },
  upgradeCost(lvl) { return 80 + lvl * 25; },
  getAttributes() {
    const rt = RACKET_TIERS[this.racketTier] || RACKET_TIERS[0];
    const st = SHOE_TIERS[this.shoeTier] || SHOE_TIERS[0];
    const spN = (this.getStat('speed') - 1) / 98;
    const smN = (this.getStat('smash') - 1) / 98;
    const ntN = (this.getStat('net') - 1) / 98;
    const stN = (this.getStat('stamina') - 1) / 98;
    return {
      // Snappier athletic court pace: Starter Lv1/basic shoes = 4.90 m/s (+21% over old 4.05 m/s),
      // scaling cleanly to ~8.5 m/s with Lv99 Speed stat + Mythic shoes!
      moveSpeed: 4.90 + spN * 2.10 + (st.speedBonus || 0) + (rt.speedBonus || 0),
      smashPower: 0.98 + smN * 0.44 + (rt.powerBonus || 0),
      netPrecision: 0.98 + ntN * 0.52 + (rt.precBonus || 0),
      staminaRecovery: 1.0 + (st.stamRecBonus || 0) + stN * 0.35 + (rt.stamRecBonus || 0),
      maxStamina: Math.round(100 + stN * 120 + (rt.staminaBonus || 0) + (st.staminaBonus || 0))
    };
  }
};

// ============================================================================
// MAIN GAME ENGINE (Pure Badminton Simulation + Live Animated Menu Rally)
// ============================================================================
class BadmintonGame {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.lang = getLang();
    this.sound = new SoundBank();
    this.authCloud = AuthCloud;
    this.social = new SocialMultiManager(this);
    this.shotActionTimer = 0;
    this.shotActionText = '';
    this.shotActionColor = '#35f5c6';
    this.isOnlineMatch = false;
    this.onlineIsHost = false;
    this.onlineSlot = 0;
    this.netRallyId = 0;
    this._guestRallyId = -1;
    this.netHistory = [];
    this.pendingInputs = [];
    this._guestPhysAccum = 0;
    this._hostPhysAccum = 0;
    this._reconcileOffset = new THREE.Vector2();
    this._shuttleVisualOffset = new THREE.Vector3();
    this._remoteWind = new THREE.Vector2();
    this._remoteVt = BASE_VT;
    this._lastGuestInputSentSeq = 0;
    this.lastStrokeDebug = null;
    this.assets = {};
    this.athletes = [];
    this.human = null;
    this.opp1 = null;

    this.isMenuDemo = false;
    this.demoRestartTimer = 0;

    this.mode = 'Singles';
    // Default Difficulty = 1 (QUỐC GIA / NORMAL), configurable in Settings!
    this.defaultDifficulty = +(localStorage.getItem('bp_diff') ?? 1) % 4;
    this.difficulty = this.defaultDifficulty;
    this.tourIdx = 0;
    this.trainType = 'SmashTarget';
    this.koBracket = null;

    this.playerScore = 0;
    this.oppScore = 0;
    this.playerSets = 0;
    this.oppSets = 0;
    this.servingTeam = -1;
    this.isServeShotInFlight = false;
    this.intervalShown = false;
    this.isRallyActive = false;
    this.waitingPlayerServe = false;
    this.isMatchOver = false;
    this.isPaused = false;
    this.pendingImpacts = []; // Synchronized Animation-Event OnRacketHitBall queue!
    this.challengesLeft = 2;
    this.oppChallengesLeft = 2;
    this.canChallenge = false;
    this.challengeSecLeft = 0;
    this._challengeTickId = null;
    this._challengeAdvanceId = null;
    this._botChallengeTimerId = null;
    this._utLookCur = new THREE.Vector3();
    this.shuttleTubeCap = null;
    this.shuttleTubePos = new THREE.Vector3(-3.42, 1.98, 0.24);
    this.lastImpactPos = new THREE.Vector3();
    this.lastImpactIn = true;
    this.lastPointWinner = -1;

    this.shuttlePos = new THREE.Vector3(0, 1.1, -2.3);
    this.shuttleVel = new THREE.Vector3();
    this.shuttleInFlight = false;
    this.shuttleLastTeam = -1;
    this.shuttleLastShot = 'ServeShort';
    this.shuttleWear = 100;
    this.touchedNet = false;
    this.shuttleFlightAge = 0;
    this.netResolvedThisStroke = false;

    this.keys = {};
    this.joystickVec = new THREE.Vector2();
    this.dragAimBias = new THREE.Vector2();
    this.aimCursor = new THREE.Vector2(0, 0);
    this.serveAimCursor = new THREE.Vector2(0, 0);
    this.isAtLandingAimLock = false;
    this.setBreakActive = false;
    this.inServeBoxPhase = false;
    this._netWaitingServe = false;
    this._netServeRight = true;
    this._lastAppliedServeResetRid = -1;
    this._guestQueuedShot = null;
    this.setSummaries = [];
    this._initMatchStats();
    this._aimLockShuttleVer = -1;
    this._aimLockTime = 0;
    this._aimLockHoldStick = false;
    this.touchChargeBtn = null;
    this.touchChargeDrag = false;
    this.lastPreviewShot = 'Clear';
    this.camPreset = +(localStorage.getItem('bp_cam') ?? 0) % 3;
    this.arenaThemeIdx = +(localStorage.getItem('bp_arena') ?? 4) % ARENA_THEMES.length;
    const isCoarsePointer = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    this.isTouchDevice = isCoarsePointer || /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    this.uiKindMode = localStorage.getItem('bp_ui_kind') || 'auto';
    // Graphics sharpness mode: 'native' (default = crisp full devicePixelRatio up to 3.0x!), 'balanced' (2.0x), 'eco' (1.25x)
    this.gfxQuality = localStorage.getItem('bp_gfx') || 'native';
    // Mobile touch defaults to Easy Touch Mode (forgiving timing & wider hitbox) + Medium Move Assist (only when dragging stick!)
    const savedCtrlEasy = localStorage.getItem('bp_ctrl_easy');
    this.easyTouchMode = savedCtrlEasy !== null ? savedCtrlEasy === '1' : this.isTouchDevice;
    this.swapHands = (localStorage.getItem('bp_swap_hands') ?? '0') === '1';
    this.joyMode = (localStorage.getItem('bp_joy_mode') === 'fixed') ? 'fixed' : 'moved';
    this.btnScale = Math.max(80, Math.min(135, +(localStorage.getItem('bp_btn_scale') ?? 100)));
    const savedAssist = localStorage.getItem('bp_assist_v4');
    this.footworkAssist = savedAssist !== null ? +savedAssist : (this.isTouchDevice ? 0.55 : 0);
    this._btnServeMode = null;
    this.tutorial = new TutorialManager(this);
    // Point-Winner Broadcast Slow-Mo Replay: DEFAULT ON (toggleable in Settings & Pause!)
    this.pointReplayEnabled = (localStorage.getItem('bp_replay') ?? '1') === '1';
    this.replayFrames = [];
    this.replaySampleAccum = 0;
    this.replayActive = false;
    this.replayPlayIdx = 0;
    this.replayCamIdx = 0; // 0: TV, 1: ACTION, 2: NET, 3: TOP
    this._replayScorerTeam = -1;
    this._replayCanSkip = true;
    this.replaySavedState = null;
    this.hawkEyeActive = false;
    this.hawkEyeTrail = [];
    this.lastLineDistMM = 5.0;
    this.doublesServeMgr = new DoublesServeManager();
    this.doublesTeamState = 'ATTACK';
    this.currentServeSetup = null;
    this.partnerActor = null;
    this.opp2 = null;
    this.partnerIsClaiming = false;
    this.waitingPartnerServe = false;
    this.powerGauge = new ShotPowerGauge();
    this.kbChargeKey = null;
    this.kbChargeBtn = null;
    this.kbChargeDrag = false;
    this.shakeTimer = 0;
    this.shakeDuration = 0.14;
    this.shakeAmp = 0.08;
    this.hitStopTimer = 0;
    this.hitStopScale = 0.04;
    this.crowdCheerTimer = 0;
    this.umpireHead = null;
    this.umpireModel = null;
    this.umpireRightArm = null;
    this.umpireRightForeArm = null;
    this.umpireSpine = null;
    this.umpireToss = null;
    this.joystickScale = Math.max(50, Math.min(160, +(localStorage.getItem('bp_joy_scale') ?? 100)));
    this.officialMixers = [];
    this.crowdData = null;
    this.queuedShot = null;
    this.baseFov = 50;
    this.viewAspect = 16 / 9;

    this.trainHits = 0;
    this.trainAttempts = 0;
    this.trainTimer = 0;
    this.trainTarget = new THREE.Vector3(0, 0.02, 4.5);

    this.initThree();
    this.bindUI();
    this.bindAuthUI();
    this.loadAssets();
  }

  getViewportSize() {
    const vv = window.visualViewport;
    const w = Math.max(1, Math.round(vv ? vv.width : window.innerWidth));
    const h = Math.max(1, Math.round(vv ? vv.height : window.innerHeight));
    return { w, h };
  }

  getDprBounds() {
    const nativeDpr = Math.max(1, window.devicePixelRatio || 1);
    const isMob = this.isTouchDevice || Math.min(window.innerWidth || 800, window.innerHeight || 600) <= 560 || /Mobi|Android/i.test(navigator.userAgent);
    if (this.gfxQuality === 'eco') {
      return isMob
        ? { base: 1.0, min: 0.85, max: 1.15 }
        : { base: Math.min(nativeDpr, 1.25), min: 1.0, max: Math.min(nativeDpr, 1.35) };
    }
    if (this.gfxQuality === 'balanced') {
      return isMob
        ? { base: Math.min(nativeDpr, 1.45), min: 1.05, max: Math.min(nativeDpr, 1.65) }
        : { base: Math.min(nativeDpr, 2.0), min: Math.min(nativeDpr, 1.35), max: Math.min(nativeDpr, 2.0) };
    }
    // Crisp HD on phones without overloading mobile tile-GPUs at 2.5x+ (steps down cleanly to 1.25x if FPS dips!)
    if (isMob) {
      return { base: Math.min(nativeDpr, 1.85), min: Math.min(nativeDpr, 1.25), max: Math.min(nativeDpr, 2.0) };
    }
    return { base: Math.min(nativeDpr, 2.5), min: Math.min(nativeDpr, 1.75), max: Math.min(nativeDpr, 2.5) };
  }

  toggleGfxQuality() {
    const order = ['native', 'balanced', 'eco'];
    const idx = order.indexOf(this.gfxQuality);
    this.gfxQuality = order[(idx + 1) % order.length];
    localStorage.setItem('bp_gfx', this.gfxQuality);
    this.curDpr = null;
    this.updateViewportAndCamera();
    this.refreshSettingsUI();
    const en = this.lang === 'en';
    const lbl = this.gfxQuality === 'native'
      ? (en ? 'Native HD (Crisp)' : 'Native HD (Sắc nét)')
      : (this.gfxQuality === 'balanced' ? (en ? 'Balanced (2x)' : 'Cân bằng (2x)') : (en ? 'Battery Saver' : 'Tiết kiệm pin'));
    this.showToast((en ? 'Graphics: ' : 'Đồ họa: ') + lbl);
  }

  updateViewportAndCamera() {
    const { w, h } = this.getViewportSize();
    this.viewAspect = w / h;
    this.isMobile = this.isTouchDevice || Math.min(w, h) < 560;
    if (this.applyControlUIMode) this.applyControlUIMode();
    const dprB = this.getDprBounds();
    this.minDpr = dprB.min;
    this.maxDpr = dprB.max;
    if (!this.curDpr || this.curDpr < this.minDpr || this.curDpr > this.maxDpr) {
      this.curDpr = dprB.base;
    }
    this.renderer.setPixelRatio(this.curDpr);
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.updateOrientationGate(w, h);

    // Adaptive base FOV (50 deg standard on 16:9, wider on portrait phones so sidelines never clip!)
    if (this.viewAspect < 1.35) {
      const targetHFovRad = THREE.MathUtils.degToRad(62);
      const vFovRad = 2 * Math.atan(Math.tan(targetHFovRad / 2) / Math.max(0.45, this.viewAspect));
      this.baseFov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(vFovRad), 50, 76);
    } else if (this.viewAspect > 2.05) {
      this.baseFov = 46;
    } else {
      this.baseFov = 50;
    }
    this.camera.fov = this.baseFov;
    this.camera.aspect = this.viewAspect;
    this.camera.updateProjectionMatrix();
  }

  initThree() {
    const { w, h } = this.getViewportSize();
    const isMobile = Math.min(w, h) < 760 || /Mobi|Android/i.test(navigator.userAgent);
    this.isMobile = isMobile;
    // Mobile tile-GPU fast-path: disable heavy 4x MSAA resolve (high DPR keeps edges crisp!) & shadowMap!
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: !isMobile, powerPreference: 'high-performance', stencil: false, preserveDrawingBuffer: false });
    this.renderer.shadowMap.enabled = !isMobile;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    // Reusable scratch objects & adaptive FPS state (zero GC stutter in loop!)
    this._camGoal = new THREE.Vector3();
    this._camLook = new THREE.Vector3();
    this._tmpProj = new THREE.Vector3();
    this._tmpDir = new THREE.Vector3();
    this._tmpQ = new THREE.Quaternion();
    this._qShuttleTmp = new THREE.Quaternion();
    this._mShuttleTmp = new THREE.Matrix4();
    this._vShuttleDir = new THREE.Vector3();
    this._vShuttleUp = new THREE.Vector3(0, 1, 0);
    this._uAxis = new THREE.Vector3(0, 1, 0);
    this._uQuat = new THREE.Quaternion();
    this._fpsFrames = 0;
    this._fpsAccum = 0;
    this._shuttleVersion = 0;
    this._cachedLandingVer = -1;
    this._cachedLanding = null;
    this._pendingHitReplay = null;
    this._pauseRendered = false;
    this._lastReplayIdx = -1;
    this.dom = {};

    this.scene = new THREE.Scene();
    if (!this.isMobile) {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const roomEnv = new RoomEnvironment();
      this.scene.environment = pmrem.fromScene(roomEnv, 0.04).texture;
      roomEnv.dispose();
      pmrem.dispose();
      if ('environmentIntensity' in this.scene) this.scene.environmentIntensity = 0.28;
    }
    this.scene.background = new THREE.Color(0x090c12);
    this.scene.fog = new THREE.FogExp2(0x090c12, 0.025);

    this.camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 120);
    this.updateViewportAndCamera();
    this._camBasePos = new THREE.Vector3(0, 4.25, -11.45);
    this._camLook = new THREE.Vector3(0, 0.72, -1.55);
    this._camLookGoal = new THREE.Vector3(0, 0.72, -1.55);
    this._camLobActive = false;
    this._camInitDone = false;
    this._replayActionSide = -1;
    this._replayNetSide = -1;
    this.camera.position.copy(this._camBasePos);
    this.camera.lookAt(this._camLook);

    // Authentic BWF Theater Lighting (3 crisp lights on mobile, 5 lights + SpotLight on desktop!)
    this.hemiLight = new THREE.HemisphereLight(0xdce8ff, isMobile ? 0x201c2c : 0x16141a, isMobile ? 0.96 : 0.62);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfffaf2, isMobile ? 1.65 : 1.52);
    this.keyLight.position.set(3.5, 14.5, -5.5);
    this.keyLight.castShadow = !isMobile;
    const shRes = isMobile ? 512 : 1024;
    this.keyLight.shadow.mapSize.set(shRes, shRes);
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.camera.left = -7.2; this.keyLight.shadow.camera.right = 7.2;
    this.keyLight.shadow.camera.top = 9.0; this.keyLight.shadow.camera.bottom = -9.0;
    this.scene.add(this.keyLight);

    if (!isMobile) {
      this.courtSpot = new THREE.SpotLight(0xffffff, 2.2, 34, Math.PI / 3.2, 0.55, 1.1);
      this.courtSpot.position.set(0, 12.5, 0);
      this.courtSpot.target.position.set(0, 0, 0);
      this.scene.add(this.courtSpot, this.courtSpot.target);

      // Warm rim/fill light to give natural cheekbone & facial depth on desktop!
      const warmRim = new THREE.DirectionalLight(0xffe0c0, 0.56);
      warmRim.position.set(4.5, 4.8, -6.5);
      this.scene.add(warmRim);
    }

    const coolRim = new THREE.DirectionalLight(0x7cc4ff, isMobile ? 0.62 : 0.45);
    coolRim.position.set(-5, 8, 9);
    this.scene.add(coolRim);

    // RING 1 (Mandatory Current Shuttle X,Z Ground Projection Ring + Dark Shadow — zero vertical string!)
    this.shadowBlob = new THREE.Group();
    const shCore = new THREE.Mesh(
      new THREE.CircleGeometry(0.14, 24),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.58, depthWrite: false })
    );
    shCore.rotation.x = -Math.PI / 2;
    this.shadowBlob.add(shCore);
    const shRing = new THREE.Mesh(
      new THREE.RingGeometry(0.16, 0.22, 28),
      new THREE.MeshBasicMaterial({ color: 0x35f5c6, transparent: true, opacity: 0.90, side: THREE.DoubleSide, depthWrite: false })
    );
    shRing.rotation.x = -Math.PI / 2;
    shRing.position.y = 0.004;
    this.shadowBlob.add(shRing);
    this.shadowBlob.position.y = 0.014;
    this.scene.add(this.shadowBlob);

    this.aimReticle = new THREE.Group();
    this.aimReticleRingMat = new THREE.MeshBasicMaterial({ color: 0x35f5c6, side: THREE.DoubleSide, transparent: true, opacity: 0.92, depthWrite: false });
    const aimRing = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.40, 36), this.aimReticleRingMat);
    aimRing.rotation.x = -Math.PI / 2;
    this.aimReticle.add(aimRing);
    this.aimReticleFillMat = new THREE.MeshBasicMaterial({ color: 0x35f5c6, side: THREE.DoubleSide, transparent: true, opacity: 0.18, depthWrite: false });
    const aimFill = new THREE.Mesh(new THREE.CircleGeometry(0.28, 32), this.aimReticleFillMat);
    aimFill.rotation.x = -Math.PI / 2;
    aimFill.position.y = -0.002;
    this.aimReticle.add(aimFill);
    this.aimReticleDotMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthWrite: false });
    const aimDot = new THREE.Mesh(new THREE.CircleGeometry(0.065, 20), this.aimReticleDotMat);
    aimDot.rotation.x = -Math.PI / 2;
    aimDot.position.y = 0.002;
    this.aimReticle.add(aimDot);
    this.aimReticle.position.y = 0.022;
    this.aimReticle.visible = false;
    this.scene.add(this.aimReticle);

    this.impactMarker = new THREE.Mesh(
      new THREE.CircleGeometry(0.068, 24),
      new THREE.MeshBasicMaterial({ color: 0xffd65a, transparent: true, opacity: 0.78, depthWrite: false })
    );
    this.impactMarker.rotation.x = -Math.PI / 2;
    this.impactMarker.position.y = 0.019;
    this.impactMarker.visible = false;
    this.scene.add(this.impactMarker);

    this.trainingRing = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.78, 36),
      new THREE.MeshBasicMaterial({ color: 0xffd65a, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
    );
    this.trainingRing.rotation.x = -Math.PI / 2;
    this.trainingRing.position.y = 0.02;
    this.trainingRing.visible = false;
    this.scene.add(this.trainingRing);

    // INCOMING SHUTTLE LANDING INDICATOR (Pure Badminton / Badminton 27 style:
    // Outer sweet-spot ring + shrinking countdown timer ring + bright center bullseye + vertical height guide!)
    this.landingGroup = new THREE.Group();
    this.landingOuterMat = new THREE.MeshBasicMaterial({ color: 0xffd65a, side: THREE.DoubleSide, transparent: true, opacity: 0.92, depthWrite: false });
    this.landingOuter = new THREE.Mesh(new THREE.RingGeometry(0.46, 0.56, 40), this.landingOuterMat);
    this.landingOuter.rotation.x = -Math.PI / 2;
    this.landingOuter.position.y = 0.026;
    this.landingGroup.add(this.landingOuter);

    this.landingFillMat = new THREE.MeshBasicMaterial({ color: 0xffd65a, side: THREE.DoubleSide, transparent: true, opacity: 0.18, depthWrite: false });
    this.landingFill = new THREE.Mesh(new THREE.CircleGeometry(0.46, 36), this.landingFillMat);
    this.landingFill.rotation.x = -Math.PI / 2;
    this.landingFill.position.y = 0.023;
    this.landingGroup.add(this.landingFill);

    this.landingTimerMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthWrite: false });
    this.landingTimerRing = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.48, 36), this.landingTimerMat);
    this.landingTimerRing.rotation.x = -Math.PI / 2;
    this.landingTimerRing.position.y = 0.029;
    this.landingGroup.add(this.landingTimerRing);

    this.landingDotMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthWrite: false });
    this.landingDot = new THREE.Mesh(new THREE.CircleGeometry(0.09, 20), this.landingDotMat);
    this.landingDot.rotation.x = -Math.PI / 2;
    this.landingDot.position.y = 0.031;
    this.landingGroup.add(this.landingDot);

    this.landingGroup.visible = false;
    this.scene.add(this.landingGroup);

    // Dual-Ring Additive Smash Shockwave + Feather Debris FX + Camera-Facing Billboard Ribbon Trail (Zero-GC 60 FPS!)
    this.shockwaves = new SmashShockwaveEffect(this.scene);
    this.featherFX = new FeatherBurstFX(this.scene);
    this.arenaWind = new THREE.Vector3((Math.random() - 0.5) * 0.18, 0, (Math.random() - 0.5) * 0.10);
    this.shuttleTrail = new ShuttleTrailRenderer(this.scene);
    this.hawkEyeSystem = new HawkEyeSystem(this.scene, this.camera);

    const onResize = () => {
      this.updateViewportAndCamera();
      setTimeout(() => this.updateViewportAndCamera(), 180);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    document.addEventListener('fullscreenchange', () => { this.syncFullscreenUI(); onResize(); });
    document.addEventListener('webkitfullscreenchange', () => { this.syncFullscreenUI(); onResize(); });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', onResize);
    this.updateOrientationGate();
  }

  // MOBILE LANDSCAPE ROTATE & iPHONE ADD-TO-HOME-SCREEN GATE
  updateOrientationGate(vw = null, vh = null) {
    const gate = document.getElementById('orientation-gate');
    if (!gate) return;
    const w = vw || this.getViewportSize().w;
    const h = vh || this.getViewportSize().h;
    const ua = navigator.userAgent || '';
    const isIPhone = /iPhone|iPod/i.test(ua);
    const isAndroidPhone = /Android/i.test(ua) && /Mobile/i.test(ua);
    const isPhoneSize = Math.min(w, h) <= 560 && (this.isTouchDevice || (navigator.maxTouchPoints || 0) > 0);
    const isStandalone = window.navigator.standalone === true ||
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
    const isPortrait = h > w;

    const l = this.lang || getLang();
    const titleEl = document.getElementById('og-title');
    const subEl = document.getElementById('og-sub');
    const stepsEl = document.getElementById('og-ios-steps');
    const s1 = document.getElementById('og-step-1');
    const s2 = document.getElementById('og-step-2');
    const s3 = document.getElementById('og-step-3');
    const contBtn = document.getElementById('btn-og-continue');

    if (contBtn && !contBtn._boundOg) {
      contBtn._boundOg = true;
      contBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this._ogBrowserBypass = true;
        try { sessionStorage.setItem('bp_og_bypass', '1'); } catch {}
        // Re-evaluate immediately: if still in portrait, switch straight to mandatory Rotate gate!
        this.updateOrientationGate();
        this.updateViewportAndCamera();
      });
    }
    if (contBtn) contBtn.textContent = t('ogContinueBtn', l);

    if (this._ogBrowserBypass === undefined) {
      try { this._ogBrowserBypass = sessionStorage.getItem('bp_og_bypass') === '1'; } catch { this._ogBrowserBypass = false; }
    }

    // 1. iPhone Safari (not installed to Home Screen): show Add-to-Home-Screen guide + "Continue in browser"
    if (isIPhone && !isStandalone && !this._ogBrowserBypass) {
      this._orientationBlocked = true;
      gate.classList.add('active', 'mode-ios');
      gate.classList.remove('mode-rotate');
      gate.setAttribute('aria-hidden', 'false');
      if (titleEl) titleEl.textContent = t('iosTitle', l);
      if (subEl) subEl.textContent = t('iosSub', l);
      if (stepsEl) stepsEl.style.display = 'flex';
      if (contBtn) contBtn.style.display = '';
      if (s1) s1.textContent = t('iosStep1', l);
      if (s2) s2.textContent = t('iosStep2', l);
      if (s3) s3.textContent = t('iosStep3', l);
      return;
    }

    // 2. Mandatory Landscape Rotate gate for ALL phones in portrait (even in browser after bypassing iOS guide!)
    if ((isIPhone || isAndroidPhone || isPhoneSize) && isPortrait) {
      this._orientationBlocked = true;
      gate.classList.add('active', 'mode-rotate');
      gate.classList.remove('mode-ios');
      gate.setAttribute('aria-hidden', 'false');
      if (titleEl) titleEl.textContent = t('rotTitle', l);
      if (subEl) subEl.textContent = t('rotSub', l);
      if (stepsEl) stepsEl.style.display = 'none';
      if (contBtn) contBtn.style.display = 'none';
      return;
    }

    this._orientationBlocked = false;
    gate.classList.remove('active', 'mode-ios', 'mode-rotate');
    gate.setAttribute('aria-hidden', 'true');
    if (contBtn) contBtn.style.display = 'none';
  }

  showToast(msg, ms = 2200) {
    const el = document.getElementById('toast-msg');
    if (!el) return;
    el.textContent = msg;
    el.style.display = 'block';
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => { el.style.display = 'none'; }, ms);
  }

  syncFullscreenUI() {
    const isFs = !!(document.fullscreenElement || document.webkitFullscreenElement || document.mozFullScreenElement || document.msFullscreenElement);
    ['btn-menu-fs', 'btn-hud-fs'].forEach(id => {
      const b = document.getElementById(id);
      if (b) {
        b.classList.toggle('fs-active', isFs);
        b.textContent = isFs ? '🗗' : '⛶';
      }
    });
  }

  async loadAssets() {
    const loader = new GLTFLoader();
    const V = '?' + ASSET_VERSION;
    const list = [
      ['arena', 'assets/BadmintonArena.glb' + V],
      ['racket', 'assets/ProRacket.glb' + V],
      ['shuttle', 'assets/ProShuttlecock.glb' + V],
      ['Athlete_Male_Red', 'assets/Athlete_Male_Red.glb' + V],
      ['Athlete_Male_Blue', 'assets/Athlete_Male_Blue.glb' + V],
      ['Athlete_Female_Gold', 'assets/Athlete_Female_Gold.glb' + V],
      ['Athlete_Female_Teal', 'assets/Athlete_Female_Teal.glb' + V],
      ['umpire', 'assets/Official_Umpire.glb' + V]
    ];
    const bar = document.getElementById('loading-bar');
    const st = document.getElementById('loading-status');
    let done = 0;

    await Promise.all(list.map(([key, url]) => new Promise((resolve, reject) => {
      loader.load(url, gltf => {
        this.assets[key] = gltf;
        done++;
        const pct = Math.round((done / list.length) * 100);
        bar.style.width = pct + '%';
        st.textContent = pct + '%';
        resolve();
      }, undefined, reject);
    })));

    const arena = this.assets.arena.scene;
    this.arenaScene = arena;
    arena.traverse(o => {
      if (o.isMesh) o.receiveShadow = true;
      // Lock static stadium matrices for 60 FPS WebGL!
      o.matrixAutoUpdate = false;
      o.updateMatrix();
    });
    this.scene.add(arena);
    this.buildStadiumOfficialsAndCrowd();
    this.buildBadminton27StadiumProps();

    // Realistic Destructible 16-Feather Tournament Shuttlecock (individual feathers bend, fray & fall off!)
    this.shuttleObj = new THREE.Group();
    const shuttleInner = this.assets.shuttle.scene;
    shuttleInner.rotation.x = Math.PI / 2;
    shuttleInner.scale.setScalar(1.68);
    this.shuttleFeatherMat = null;
    this.shuttleInnerRef = shuttleInner;
    shuttleInner.traverse(o => {
      if (o.isMesh && o.material) {
        o.material = o.material.clone();
        const mn = (o.name + ' ' + (o.material.name || '')).toLowerCase();
        if (mn.includes('cork')) {
          o.material.color = new THREE.Color(0xf0dfc0);
          o.material.roughness = 0.80;
          o.material.metalness = 0.0;
          o.material.emissive = new THREE.Color(0x554433);
          o.material.emissiveIntensity = 0.22;
        }
      }
    });
    // Classic BWF emerald-gold tape band wrapped cleanly around the cork waist (clear of the 16 quill shafts!)
    const tapeBand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0242, 0.0242, 0.006, 16),
      new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.48, metalness: 0.15, emissive: 0x042f2e, emissiveIntensity: 0.25 })
    );
    tapeBand.rotation.x = Math.PI / 2;
    tapeBand.position.z = 0.008;
    this.shuttleObj.add(shuttleInner, tapeBand);
    this.shuttleFeatherCtrl = attachDestructibleFeathers(this.shuttleObj, shuttleInner);
    applyShuttleFeatherWear(this.shuttleFeatherCtrl, 100);
    this.shuttleDriftBias = new THREE.Vector2(0, 0);
    this.shuttleWobbleSeed = 0;
    this._holdFeatherDropTimer = 1.4;
    this._warnedLowWear = false;
    this.scene.add(this.shuttleObj);

    // Separate visual shuttle used when Chair Umpire tosses a fresh shuttlecock to the player!
    this.tossShuttleObj = this.shuttleObj.clone();
    this.tossShuttleObj.visible = false;
    this.scene.add(this.tossShuttleObj);

    this.applyArenaTheme(this.arenaThemeIdx);

    this.sound.loadAll();
    this.showMenu();
    // Pre-compile WebGL shaders before revealing scene -> eliminates first-serve / first-Jump-Smash frame stutter!
    try { this.renderer.compile(this.scene, this.camera); } catch {}
    document.getElementById('loading-screen').classList.remove('active');
    this.initAuthGate();
    this.lastTime = performance.now();
    requestAnimationFrame(t => this.loop(t));
  }

  // REALISTIC SCULPTED HUMAN OFFICIALS (Official_Umpire.glb) + SMOOTH SCULPTED SPECTATORS (Spectator_Seated.glb) — ZERO Roblox boxes!
  buildStadiumOfficialsAndCrowd() {
    const officialsGroup = new THREE.Group();
    officialsGroup.name = 'StadiumOfficials';
    this.officialMixers = [];

    const spawnOfficial = (x, y, z, faceRotY, clipName, trackHead = false) => {
      if (!this.assets.umpire) return null;
      const model = SkeletonUtils.clone(this.assets.umpire.scene);
      model.position.set(x, y, z);
      model.rotation.y = faceRotY;
      model.traverse(o => {
        if (o.isMesh) {
          o.castShadow = false;
          o.receiveShadow = !this.isMobile;
          if (o.material) {
            if (this.isMobile && (o.material.isMeshPhysicalMaterial || o.material.isMeshStandardMaterial)) {
              const old = o.material;
              o.material = new THREE.MeshLambertMaterial({
                name: old.name,
                color: old.color ? old.color.clone() : new THREE.Color(0xffffff),
                map: old.map || null,
                emissive: old.emissive ? old.emissive.clone() : new THREE.Color(0x000000),
                side: old.side
              });
            } else {
              o.material.metalness = 0.0;
              o.material.roughness = Math.max(0.70, o.material.roughness ?? 0.78);
            }
          }
        }
      });
      const mixer = new THREE.AnimationMixer(model);
      const clip = this.assets.umpire.animations.find(c => c.name === clipName) || this.assets.umpire.animations[0];
      if (clip) {
        const act = mixer.clipAction(clip);
        act.setLoop(THREE.LoopRepeat);
        act.play();
      }
      this.officialMixers.push(mixer);
      officialsGroup.add(model);
      if (trackHead) {
        let head = null, rArm = null, rForeArm = null, spine = null;
        model.traverse(b => {
          if (!b.isBone) return;
          if (b.name === 'Head') head = b;
          else if (b.name === 'RightArm') rArm = b;
          else if (b.name === 'RightForeArm') rForeArm = b;
          else if (b.name === 'Spine1' || b.name === 'Spine') spine = spine || b;
        });
        this.umpireModel = model;
        this.umpireRightArm = rArm;
        this.umpireRightForeArm = rForeArm;
        this.umpireSpine = spine;
        this.umpireRightArmRestQ = rArm ? rArm.quaternion.clone() : null;
        this.umpireHeadRestQ = head ? head.quaternion.clone() : null;
        return head;
      }
      return null;
    };

    // 1. Chair Umpire seated FLUSH on high chair seat Cube.005 (1.93m - 0.52m pelvis height = 1.41m!)
    this.umpireHead = spawnOfficial(-3.85, 1.41, 0.0, Math.PI / 2, 'SeatedOfficial', true);
    // 1b. BWF Feather Shuttlecock Tube mounted right beside Chair Umpire's right hand (animated lid + pull-out swap!)
    {
      const tubeGrp = new THREE.Group();
      tubeGrp.name = 'UmpireShuttleTube';
      tubeGrp.position.set(-3.40, 1.56, 0.24);
      const tMat = new THREE.MeshStandardMaterial({ color: 0xf4f6f9, roughness: 0.42, metalness: 0.08 });
      const bMat = new THREE.MeshStandardMaterial({ color: 0x0f2557, roughness: 0.35, metalness: 0.25 });
      const gMat = new THREE.MeshStandardMaterial({ color: 0xd4af37, roughness: 0.32, metalness: 0.65 });
      const cMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.38, metalness: 0.18 });
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.44, 16, 1, false), tMat);
      body.position.y = 0.22;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.0535, 0.0535, 0.16, 16), bMat);
      band.position.y = 0.24;
      const trim = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.054, 0.022, 16), gMat);
      trim.position.y = 0.33;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.008, 8, 16), gMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.44;
      // Stacked feather edge visible right inside top of tube
      const innerFeather = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.032, 0.06, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      innerFeather.position.y = 0.41;
      // Small tray / mount arm connecting tube cleanly to umpire chair side
      const shelf = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.07, 0.04, 12), new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 }));
      shelf.position.y = -0.01;
      // Removable animated royal-blue cap
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.057, 0.057, 0.045, 16), cMat);
      cap.position.set(0, 0.455, 0);
      tubeGrp.add(body, band, trim, rim, innerFeather, shelf, cap);
      officialsGroup.add(tubeGrp);
      this.shuttleTubeCap = cap;
      this.shuttleTubePos = new THREE.Vector3(-3.40, 2.00, 0.24);
    }
    // 2. Service Judge chair — hide misaligned/floating GLB Cube007/Cube008 and build a crisp grounded BWF chair at x=4.21!
    if (this.arenaScene) {
      this.arenaScene.traverse(o => {
        if (o.name === 'Cube007' || o.name === 'Cube008' || o.name === 'Cube.007' || o.name === 'Cube.008') {
          o.visible = false;
        }
      });
    }
    {
      const sx = 4.21;
      const legMat = new THREE.MeshStandardMaterial({ color: 0x161c28, roughness: 0.50, metalness: 0.45 });
      const cushMat = new THREE.MeshStandardMaterial({ color: 0x3b4e6b, roughness: 0.72, metalness: 0.08 });
      const seatPan = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.065, 0.48), cushMat);
      seatPan.position.set(sx, 0.55, 0);
      const seatBack = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.56, 0.48), cushMat);
      seatBack.position.set(sx + 0.22, 0.85, 0);
      const legGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.54, 8);
      for (const lx of [-0.20, 0.20]) {
        for (const lz of [-0.20, 0.20]) {
          const leg = new THREE.Mesh(legGeo, legMat);
          leg.position.set(sx + lx, 0.27, lz);
          officialsGroup.add(leg);
        }
      }
      const braceGeo = new THREE.BoxGeometry(0.42, 0.022, 0.022);
      for (const bz of [-0.20, 0.20]) {
        const b = new THREE.Mesh(braceGeo, legMat);
        b.position.set(sx, 0.16, bz);
        officialsGroup.add(b);
      }
      const sideBraceGeo = new THREE.BoxGeometry(0.022, 0.022, 0.42);
      for (const bx of [-0.20, 0.20]) {
        const b = new THREE.Mesh(sideBraceGeo, legMat);
        b.position.set(sx + bx, 0.16, 0);
        officialsGroup.add(b);
      }
      officialsGroup.add(seatPan, seatBack);
    }
    // Service Judge seated DEAD-CENTER & FLUSH on grounded BWF chair (feet clear of net post base!)
    spawnOfficial(4.21, 0.04, 0.0, -Math.PI / 2, 'SeatedOfficial', false);
    // 3. Two Baseline Line Judges standing firmly on floor (y = 0.00m) behind opponent baseline!
    spawnOfficial(-2.9, 0.0, 7.65, Math.PI, 'StandLineJudge', false);
    spawnOfficial(2.9, 0.0, 7.65, Math.PI, 'StandLineJudge', false);
    this.scene.add(officialsGroup);

    // Helper: merge small BufferGeometries (position + normal) into 1 crisp InstancedMesh geometry!
    const mergeSimpleGeos = (geos) => {
      let totalV = 0;
      const parts = geos.map(g => {
        const ng = g.index ? g.toNonIndexed() : g.clone();
        if (!ng.attributes.normal) ng.computeVertexNormals();
        totalV += ng.attributes.position.count;
        return ng;
      });
      const pos = new Float32Array(totalV * 3);
      const norm = new Float32Array(totalV * 3);
      let off = 0;
      parts.forEach(p => {
        pos.set(p.attributes.position.array, off * 3);
        norm.set(p.attributes.normal.array, off * 3);
        off += p.attributes.position.count;
        p.dispose();
      });
      const out = new THREE.BufferGeometry();
      out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      out.setAttribute('normal', new THREE.BufferAttribute(norm, 3));
      return out;
    };

    const seg = this.isMobile ? 8 : 10;
    // 1. REALISTIC ROUNDED HUMAN TORSO + BROAD SHOULDERS + BOTH ARMS/SLEEVES (ZERO Roblox cylinder/blocks!)
    const torsoPts = [
      new THREE.Vector2(0.01, 0.28),
      new THREE.Vector2(0.15, 0.30),
      new THREE.Vector2(0.145, 0.42),
      new THREE.Vector2(0.185, 0.58),
      new THREE.Vector2(0.195, 0.66),
      new THREE.Vector2(0.135, 0.72),
      new THREE.Vector2(0.055, 0.73)
    ];
    const torsoCore = new THREE.LatheGeometry(torsoPts, seg);
    torsoCore.scale(1.14, 1.0, 0.70);
    torsoCore.translate(0, 0, -0.04);
    const armL = new THREE.CapsuleGeometry(0.056, 0.25, 3, this.isMobile ? 5 : 6);
    armL.rotateX(0.38);
    armL.rotateZ(-0.18);
    armL.translate(-0.22, 0.53, 0.02);
    const armR = new THREE.CapsuleGeometry(0.056, 0.25, 3, this.isMobile ? 5 : 6);
    armR.rotateX(0.38);
    armR.rotateZ(0.18);
    armR.translate(0.22, 0.53, 0.02);
    const bodyGeo = mergeSimpleGeos([torsoCore, armL, armR]);
    torsoCore.dispose(); armL.dispose(); armR.dispose();

    // 2. REALISTIC SEATED LEGS (Two rounded thighs + bent knees + shins resting down toward riser!)
    const thighL = new THREE.CapsuleGeometry(0.068, 0.24, 3, this.isMobile ? 5 : 6);
    thighL.rotateX(Math.PI / 2 - 0.08);
    thighL.translate(-0.10, 0.28, 0.12);
    const thighR = thighL.clone();
    thighR.translate(0.20, 0, 0);
    const shinL = new THREE.CapsuleGeometry(0.054, 0.24, 3, this.isMobile ? 5 : 6);
    shinL.rotateX(0.06);
    shinL.translate(-0.10, 0.11, 0.27);
    const shinR = shinL.clone();
    shinR.translate(0.20, 0, 0);
    const pantsGeo = mergeSimpleGeos([thighL, thighR, shinL, shinR]);
    thighL.dispose(); thighR.dispose(); shinL.dispose(); shinR.dispose();

    // 3. SCULPTED HEAD + NECK (smooth human oval, ZERO floating spheres!)
    const neck = new THREE.CylinderGeometry(0.048, 0.056, 0.08, this.isMobile ? 6 : 8);
    neck.translate(0, 0.74, -0.02);
    const skull = new THREE.SphereGeometry(0.106, seg, this.isMobile ? 6 : 8);
    skull.scale(0.92, 1.09, 0.98);
    skull.translate(0, 0.86, -0.01);
    const headGeo = mergeSimpleGeos([neck, skull]);
    neck.dispose(); skull.dispose();

    // 4. SCULPTED HAIR CAP hugging skull cleanly
    const hairGeo = new THREE.SphereGeometry(0.112, seg, this.isMobile ? 4 : 5, 0, Math.PI * 2, 0, Math.PI * 0.60);
    hairGeo.scale(0.94, 1.06, 1.00);
    hairGeo.rotateX(-0.14);
    hairGeo.translate(0, 0.875, -0.025);

    // 5. FULL MOLDED BWF STADIUM BUCKET CHAIR (seat pan + curved backrest + pedestal base -> ZERO floating chairs!)
    const seatPan = new THREE.BoxGeometry(0.50, 0.075, 0.44);
    seatPan.translate(0, 0.20, 0.02);
    const seatBack = new THREE.BoxGeometry(0.48, 0.46, 0.065);
    seatBack.rotateX(-0.12);
    seatBack.translate(0, 0.45, -0.18);
    const seatPedestal = new THREE.CylinderGeometry(0.09, 0.14, 0.20, 6);
    seatPedestal.translate(0, 0.08, -0.02);
    const seatArmL = new THREE.BoxGeometry(0.05, 0.045, 0.30);
    seatArmL.translate(-0.24, 0.34, 0.0);
    const seatArmR = seatArmL.clone();
    seatArmR.translate(0.48, 0, 0);
    const seatGeo = mergeSimpleGeos([seatPan, seatBack, seatPedestal, seatArmL, seatArmR]);
    seatPan.dispose(); seatBack.dispose(); seatPedestal.dispose(); seatArmL.dispose(); seatArmR.dispose();

    // Build continuous tiered stand steps & EVERY stadium bucket seat (84% occupied, 16% realistic EMPTY chairs!)
    const allChairs = [];
    const seats = [];
    const riserMat = new (this.isMobile ? THREE.MeshLambertMaterial : THREE.MeshStandardMaterial)({
      color: 0x0f1626, ...(this.isMobile ? {} : { roughness: 0.92, metalness: 0.0 })
    });
    const addRiser = (w, h, d, x, y, z) => {
      const r = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), riserMat);
      r.position.set(x, y, z);
      this.scene.add(r);
    };
    for (const side of [-1, 1]) {
      for (let row = 0; row < 5; row++) {
        const x = side * (7.95 + row * 0.68);
        const y = 0.50 + row * 0.88;
        addRiser(0.72, y + 0.12, 19.6, x, (y - 0.12) * 0.5, 0.5);
        for (let z = -8.5; z <= 9.5; z += 0.88) {
          const rotY = side < 0 ? Math.PI / 2 : -Math.PI / 2; // face straight IN toward the court!
          allChairs.push({ x, y, z, rotY });
          if (Math.random() < 0.16) continue; // realistic empty BWF stadium chair!
          seats.push({ x, y, z: z + (Math.random() - 0.5) * 0.05, rotY: rotY + (Math.random() - 0.5) * 0.12, phase: Math.random() * 6.28, scaleY: 0.95 + Math.random() * 0.10 });
        }
      }
    }
    for (let row = 0; row < 5; row++) {
      const z = 11.5 + row * 0.82;
      const y = 0.44 + row * 0.82;
      addRiser(19.6, y + 0.12, 0.84, 0, (y - 0.12) * 0.5, z);
      for (let x = -9.2; x <= 9.2; x += 0.82) {
        const rotY = Math.PI; // face straight toward the court (-Z)!
        allChairs.push({ x, y, z, rotY });
        if (Math.random() < 0.15) continue; // realistic empty BWF stadium chair!
        seats.push({ x: x + (Math.random() - 0.5) * 0.05, y, z, rotY: rotY + (Math.random() - 0.5) * 0.14, phase: Math.random() * 6.28, scaleY: 0.95 + Math.random() * 0.10 });
      }
    }

    const count = seats.length;
    const chairCount = allChairs.length;
    const MatCtor = this.isMobile ? THREE.MeshLambertMaterial : THREE.MeshStandardMaterial;
    const bodyMat  = new MatCtor(this.isMobile ? { color: 0xffffff } : { color: 0xffffff, roughness: 0.86, metalness: 0.0 });
    const pantsMat = new MatCtor(this.isMobile ? { color: 0x162033 } : { color: 0x162033, roughness: 0.90, metalness: 0.0 });
    const headMat  = new MatCtor(this.isMobile ? { color: 0xffffff } : { color: 0xffffff, roughness: 0.74, metalness: 0.0 });
    const hairMat  = new MatCtor(this.isMobile ? { color: 0xffffff } : { color: 0xffffff, roughness: 0.84, metalness: 0.0 });
    const seatMat  = new MatCtor(this.isMobile ? { color: 0xffffff } : { color: 0xffffff, roughness: 0.65, metalness: 0.08 });
    const bodyInst  = new THREE.InstancedMesh(bodyGeo, bodyMat, count);
    const pantsInst = new THREE.InstancedMesh(pantsGeo, pantsMat, count);
    const headInst  = new THREE.InstancedMesh(headGeo, headMat, count);
    const hairInst  = new THREE.InstancedMesh(hairGeo, hairMat, count);
    const seatInst  = new THREE.InstancedMesh(seatGeo, seatMat, chairCount);

    // Realistic muted theater-lit stadium crowd wardrobe (court, carpet & athletes pop dramatically!)
    const clothes = [0xb04138, 0x2f645a, 0x3b6796, 0x9e8349, 0x6f5788, 0x969aa3, 0x2b3e5c, 0x8f4156, 0x345942, 0x454f64, 0x9c6236, 0x1f2d47];
    const skins   = [0xdcb08e, 0xd09e79, 0xbe8960, 0xdfb697, 0xad7a52];
    const hairs   = [0x110e0d, 0x1c1512, 0x2a1e15, 0x151313, 0x38281c, 0x6b7280];
    const chairCols = [0x1a2742, 0x17233b, 0x1d2b49, 0x242038];
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    // Place ALL stadium bucket chairs (both occupied & empty!)
    for (let i = 0; i < chairCount; i++) {
      const ch = allChairs[i];
      dummy.position.set(ch.x, ch.y, ch.z);
      dummy.rotation.set(0, ch.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      seatInst.setMatrixAt(i, dummy.matrix);
      col.setHex(chairCols[i % chairCols.length]);
      seatInst.setColorAt(i, col);
    }

    // Place rounded sculpted seated fans squarely INTO their bucket chairs!
    for (let i = 0; i < count; i++) {
      const s = seats[i];
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, s.rotY, 0);
      dummy.scale.set(1, s.scaleY, 1);
      dummy.updateMatrix();
      bodyInst.setMatrixAt(i, dummy.matrix);
      pantsInst.setMatrixAt(i, dummy.matrix);
      headInst.setMatrixAt(i, dummy.matrix);
      hairInst.setMatrixAt(i, dummy.matrix);
      col.setHex(clothes[i % clothes.length]).multiplyScalar(0.56 + Math.random() * 0.22);
      bodyInst.setColorAt(i, col);
      col.setHex(skins[i % skins.length]).multiplyScalar(0.72);
      headInst.setColorAt(i, col);
      col.setHex(hairs[i % hairs.length]);
      hairInst.setColorAt(i, col);
    }
    [bodyInst, pantsInst, headInst, hairInst, seatInst].forEach(inst => {
      if (!inst) return;
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      this.scene.add(inst);
    });
    this.crowdData = { bodyInst, pantsInst, headInst, hairInst, seatInst, seats, dummy };
  }

  buildLedBannerTexture(theme) {
    const c = document.createElement('canvas');
    c.width = 2048; c.height = 256;
    const ctx = c.getContext('2d');
    ctx.fillStyle = theme.ledBg;
    ctx.fillRect(0, 0, 2048, 256);
    ctx.fillStyle = theme.ledAccent;
    ctx.fillRect(0, 0, 2048, 16);
    ctx.fillRect(0, 240, 2048, 16);
    ctx.fillStyle = theme.ledText;
    ctx.font = '900 76px "Be Vietnam Pro", "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(theme.banner, 1024, 130);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy() || 1);
    tex.needsUpdate = true;
    return tex;
  }

  // Crisp multi-brand segmented courtside sponsor A-boards (Badminton 27 / BWF World Tour aesthetic — ZERO stretched text!)
  buildSponsorBoardTexture(theme, panels) {
    const c = document.createElement('canvas');
    c.width = 2048; c.height = 256;
    const ctx = c.getContext('2d');
    const n = panels.length;
    const pw = 2048 / n;
    panels.forEach((p, idx) => {
      const x0 = idx * pw;
      const g = ctx.createLinearGradient(x0, 0, x0 + pw, 256);
      g.addColorStop(0, p.bg0);
      g.addColorStop(1, p.bg1);
      ctx.fillStyle = g;
      ctx.fillRect(x0, 0, pw, 256);
      // Crisp top & bottom LED accent bar
      ctx.fillStyle = p.accent || theme.ledAccent;
      ctx.fillRect(x0, 0, pw, 12);
      ctx.fillRect(x0, 244, pw, 12);
      // Panel divider seam
      ctx.fillStyle = 'rgba(0,0,0,0.68)';
      ctx.fillRect(x0, 0, 6, 256);
      // Geometric brand emblem mark on left of each tile
      const cx = x0 + 78, cy = 128;
      ctx.fillStyle = p.accent || '#ffffff';
      ctx.beginPath();
      if (idx % 3 === 0) {
        ctx.moveTo(cx, cy - 38); ctx.lineTo(cx + 38, cy); ctx.lineTo(cx, cy + 38); ctx.lineTo(cx - 38, cy);
      } else if (idx % 3 === 1) {
        ctx.arc(cx, cy, 34, 0, Math.PI * 2);
      } else {
        ctx.moveTo(cx - 34, cy + 32); ctx.lineTo(cx, cy - 36); ctx.lineTo(cx + 34, cy + 32);
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = p.bg0;
      ctx.beginPath();
      ctx.arc(cx, cy, 12, 0, Math.PI * 2);
      ctx.fill();
      // Main sponsor brand wordmark + subtitle
      ctx.fillStyle = p.fg || '#ffffff';
      ctx.font = '900 66px "Be Vietnam Pro", "Segoe UI", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(p.title, x0 + 132, 112);
      ctx.fillStyle = p.subCol || 'rgba(255,255,255,0.78)';
      ctx.font = '700 28px "Be Vietnam Pro", "Segoe UI", system-ui, sans-serif';
      ctx.fillText(p.sub, x0 + 134, 174);
    });
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy() || 1);
    tex.needsUpdate = true;
    return tex;
  }

  // BADMINTON 27-INSPIRED PREMIUM 3D STADIUM PROPS:
  // Multi-brand courtside A-boards, court carpet border trim, towel/gear boxes + water bottles,
  // shuttlecock dispenser stand, giant live-updating 3D Jumbotron, lit staircase aisle LEDs,
  // upper concourse LED fascia ribbon, hanging country flags & subtle overhead spotlight cones!
  buildBadminton27StadiumProps() {
    if (this.b27StadiumGroup) return;
    const grp = new THREE.Group();
    grp.name = 'Badminton27StadiumProps';
    this.b27StadiumGroup = grp;

    const frameMat = new THREE.MeshStandardMaterial({ color: 0x0c111c, roughness: 0.55, metalness: 0.45 });

    // 1. CRISP MULTI-BRAND COURTSIDE SPONSOR A-BOARDS (Zero stretched UVs!)
    this.b27BackBoardMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.05, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.62 });
    this.b27SideBoardMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.05, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.58 });

    const addBoard = (w, h, x, y, z, rotY, mat) => {
      const wrap = new THREE.Group();
      wrap.position.set(x, y, z);
      wrap.rotation.y = rotY;
      // Sleek A-board housing angled gently like real BWF LED boards
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(w + 0.08, h + 0.06, 0.14), frameMat);
      chassis.position.z = -0.08;
      chassis.rotation.x = -0.10;
      const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      face.rotation.x = -0.10;
      wrap.add(chassis, face);
      grp.add(wrap);
    };
    // Back baseline A-boards (3 crisp 5.7m panels facing camera)
    addBoard(5.70, 0.86, -5.82, 0.44, 9.35, Math.PI, this.b27BackBoardMat);
    addBoard(5.70, 0.86,  0.00, 0.44, 9.35, Math.PI, this.b27BackBoardMat);
    addBoard(5.70, 0.86,  5.82, 0.44, 9.35, Math.PI, this.b27BackBoardMat);
    // Left sideline A-boards (with clean gap around Chair Umpire at z=0!)
    addBoard(5.60, 0.82, -5.95, 0.42, -4.65,  Math.PI / 2, this.b27SideBoardMat);
    addBoard(5.60, 0.82, -5.95, 0.42,  4.85,  Math.PI / 2, this.b27SideBoardMat);
    // Right sideline A-boards (with clean gap around Service Judge at z=0!)
    addBoard(5.60, 0.82,  5.95, 0.42, -4.65, -Math.PI / 2, this.b27SideBoardMat);
    addBoard(5.60, 0.82,  5.95, 0.42,  4.85, -Math.PI / 2, this.b27SideBoardMat);

    // 2. BADMINTON 27 SIGNATURE TOURNAMENT CARPET SURROUND + CRISP COURT TRIM FRAME!
    // Covers the dark baked apron + dull wood border with rich matte crimson/blue/purple BWF carpet!
    this.b27CarpetMat = new THREE.MeshStandardMaterial({ color: 0x851829, roughness: 0.86, metalness: 0.0 });
    const cw = 7.12, cl = 14.52; // exact emerald playing mat outer edges
    const outerW = 12.6, outerL = 19.6;
    const sideW = (outerW - cw) * 0.5;
    const endL = (outerL - cl) * 0.5;
    const addCarpet = (w, l, x, z) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), this.b27CarpetMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, 0.009, z);
      m.receiveShadow = true;
      grp.add(m);
    };
    addCarpet(sideW, outerL, -(cw * 0.5 + sideW * 0.5), 0); // Left carpet apron
    addCarpet(sideW, outerL,  (cw * 0.5 + sideW * 0.5), 0); // Right carpet apron
    addCarpet(cw, endL, 0, -(cl * 0.5 + endL * 0.5));       // Player baseline carpet apron
    addCarpet(cw, endL, 0,  (cl * 0.5 + endL * 0.5));       // Far baseline carpet apron

    this.b27TrimMat = new THREE.MeshBasicMaterial({ color: 0x25e6a8 });
    const trimW = 0.065;
    const tFront = new THREE.Mesh(new THREE.PlaneGeometry(cw + trimW * 2, trimW), this.b27TrimMat);
    tFront.rotation.x = -Math.PI / 2; tFront.position.set(0, 0.013, -cl * 0.5);
    const tBack = tFront.clone(); tBack.position.z = cl * 0.5;
    const tLeft = new THREE.Mesh(new THREE.PlaneGeometry(trimW, cl), this.b27TrimMat);
    tLeft.rotation.x = -Math.PI / 2; tLeft.position.set(-cw * 0.5, 0.013, 0);
    const tRight = tLeft.clone(); tRight.position.x = cw * 0.5;
    grp.add(tFront, tBack, tLeft, tRight);

    // 3. COURTSIDE TOWEL / GEAR BOXES WITH FOLDED TOWELS & WATER BOTTLES (Signature Badminton 27 / BWF detail!)
    const boxRedMat   = new THREE.MeshStandardMaterial({ color: 0xb91c2c, roughness: 0.48, metalness: 0.10 });
    const boxDarkMat  = new THREE.MeshStandardMaterial({ color: 0x162033, roughness: 0.55, metalness: 0.15 });
    const towelWhite  = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.92 });
    const bottleBlue  = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.30, metalness: 0.15 });
    const bottleGold  = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.30, metalness: 0.15 });
    const capMat      = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.45 });

    const boxSpots = [
      [-4.45, -4.75, 0.15, true],
      [ 4.45, -4.75, -0.15, false],
      [-4.45,  4.75, -0.15, false],
      [ 4.45,  4.75, 0.15, true]
    ];
    boxSpots.forEach(([bx, bz, ry, isRed]) => {
      const boxG = new THREE.Group();
      boxG.position.set(bx, 0, bz);
      boxG.rotation.y = ry;
      const bin = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.36, 0.38), isRed ? boxRedMat : boxDarkMat);
      bin.position.y = 0.18;
      const rim = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.04, 0.42), frameMat);
      rim.position.y = 0.37;
      // Folded athlete towel draped over edge
      const towel = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.08, 0.24), towelWhite);
      towel.position.set(-0.08, 0.40, 0.04);
      towel.rotation.z = 0.08;
      // Two sport hydration bottles standing inside
      const b1 = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.038, 0.24, 10), bottleBlue);
      b1.position.set(0.14, 0.42, -0.05);
      const c1 = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.04, 8), capMat);
      c1.position.set(0.14, 0.55, -0.05);
      const b2 = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.036, 0.21, 10), bottleGold);
      b2.position.set(0.18, 0.40, 0.07);
      const c2 = new THREE.Mesh(new THREE.CylinderGeometry(0.020, 0.024, 0.04, 8), capMat);
      c2.position.set(0.18, 0.52, 0.07);
      boxG.add(bin, rim, towel, b1, c1, b2, c2);
      grp.add(boxG);
    });

    // 4. SHUTTLECOCK DISPENSER TUBE STAND BESIDE SERVICE JUDGE
    const standG = new THREE.Group();
    standG.position.set(3.98, 0, 0.78);
    const sBase = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.24, 0.04, 14), frameMat);
    sBase.position.y = 0.02;
    const sPole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.86, 10), frameMat);
    sPole.position.y = 0.45;
    const sTube = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.42, 14), towelWhite);
    sTube.position.set(0, 0.92, 0);
    const sRing = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.06, 14), boxRedMat);
    sRing.position.set(0, 1.04, 0);
    standG.add(sBase, sPole, sTube, sRing);
    grp.add(standG);

    // 5. GIANT SUSPENDED 3D LIVE JUMBOTRON SCOREBOARD ABOVE FAR STANDS
    this.jumbotronCanvas = document.createElement('canvas');
    this.jumbotronCanvas.width = 1024;
    this.jumbotronCanvas.height = 320;
    this.jumbotronTex = new THREE.CanvasTexture(this.jumbotronCanvas);
    this.jumbotronTex.colorSpace = THREE.SRGBColorSpace;
    this.jumbotronMat = new THREE.MeshBasicMaterial({ map: this.jumbotronTex, fog: false, toneMapped: false });

    const jumboG = new THREE.Group();
    // Framed clearly in the upper-center broadcast view right above the far stands!
    jumboG.position.set(0, 6.22, 15.1);
    const jFrame = new THREE.Mesh(new THREE.BoxGeometry(6.9, 2.02, 0.30), frameMat);
    jFrame.position.z = 0.18;
    const jScreen = new THREE.Mesh(new THREE.PlaneGeometry(6.62, 1.82), this.jumbotronMat);
    jScreen.rotation.y = Math.PI;
    // Suspension cables to ceiling
    const cableL = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 4.2, 6), frameMat);
    cableL.position.set(-2.7, 2.9, 0.18);
    const cableR = cableL.clone(); cableR.position.x = 2.7;
    jumboG.add(jFrame, jScreen, cableL, cableR);
    grp.add(jumboG);

    // 6. ILLUMINATED STADIUM STAIRCASE AISLE LEDs + UPPER CONCOURSE LED FASCIA RIBBON (Iconic Badminton 27 depth!)
    this.b27AisleMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.72, fog: false });
    [-6.2, -2.05, 2.05, 6.2].forEach(ax => {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.04, 4.4), this.b27AisleMat);
      strip.position.set(ax, 2.45, 13.15);
      strip.rotation.x = -0.68;
      grp.add(strip);
    });
    this.b27FasciaMat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, toneMapped: false });
    const fascia = new THREE.Mesh(new THREE.PlaneGeometry(23.5, 0.58), this.b27FasciaMat);
    fascia.position.set(0, 4.82, 15.65);
    fascia.rotation.y = Math.PI;
    grp.add(fascia);

    // 7. HANGING CHAMPIONSHIP COUNTRY FLAGS UNDER ROOF TRUSS
    const flagSpecs = [
      { bg: '#da251d', type: 'star', fg: '#ffff00' },          // Vietnam
      { bg: '#ce1126', type: 'bicol', fg: '#ffffff' },         // Indonesia
      { bg: '#ffffff', type: 'dot', fg: '#bc002d' },           // Japan
      { bg: '#c8102e', type: 'cross', fg: '#ffffff' },         // Denmark
      { bg: '#010066', type: 'stripe', fg: '#cc0001' },        // Malaysia
      { bg: '#de2910', type: 'star', fg: '#ffde00' },          // China
      { bg: '#ffffff', type: 'dot', fg: '#0047a0' },           // Korea
      { bg: '#a51931', type: 'tricol', fg: '#2d2a4a' }         // Thailand
    ];
    flagSpecs.forEach((fs, idx) => {
      const fc = document.createElement('canvas');
      fc.width = 128; fc.height = 84;
      const fctx = fc.getContext('2d');
      fctx.fillStyle = fs.bg;
      fctx.fillRect(0, 0, 128, 84);
      if (fs.type === 'bicol') {
        fctx.fillStyle = fs.fg; fctx.fillRect(0, 42, 128, 42);
      } else if (fs.type === 'dot') {
        fctx.fillStyle = fs.fg; fctx.beginPath(); fctx.arc(64, 42, 22, 0, Math.PI * 2); fctx.fill();
      } else if (fs.type === 'cross') {
        fctx.fillStyle = fs.fg; fctx.fillRect(36, 0, 16, 84); fctx.fillRect(0, 34, 128, 16);
      } else if (fs.type === 'stripe') {
        for (let r = 0; r < 6; r++) { fctx.fillStyle = r % 2 === 0 ? fs.fg : '#fff'; fctx.fillRect(0, r * 14, 128, 14); }
        fctx.fillStyle = fs.bg; fctx.fillRect(0, 0, 56, 46);
      } else if (fs.type === 'tricol') {
        fctx.fillStyle = '#ffffff'; fctx.fillRect(0, 14, 128, 56);
        fctx.fillStyle = fs.fg; fctx.fillRect(0, 26, 128, 32);
      } else if (fs.type === 'star') {
        fctx.fillStyle = fs.fg; fctx.beginPath(); fctx.arc(64, 42, 16, 0, Math.PI * 2); fctx.fill();
      }
      const ftex = new THREE.CanvasTexture(fc);
      ftex.colorSpace = THREE.SRGBColorSpace;
      const flag = new THREE.Mesh(
        new THREE.PlaneGeometry(1.18, 0.78),
        new THREE.MeshBasicMaterial({ map: ftex, side: THREE.DoubleSide, fog: false })
      );
      const fx = -7.0 + idx * 2.0;
      flag.position.set(fx, 9.75, 12.6);
      grp.add(flag);
    });

    // 8. SUBTLE VOLUMETRIC OVERHEAD SPOTLIGHT CONES (Cinematic BWF TV broadcast atmosphere!)
    this.b27SpotConeMat = new THREE.MeshBasicMaterial({
      color: 0xd2f4ff,
      transparent: true,
      opacity: 0.022,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false
    });
    const coneGeo = new THREE.ConeGeometry(4.8, 12.0, 20, 1, true);
    [[-3.8, -2.5], [3.8, -2.5], [-3.8, 3.2], [3.8, 3.2]].forEach(([sx, sz]) => {
      const cone = new THREE.Mesh(coneGeo, this.b27SpotConeMat);
      cone.position.set(sx * 0.74, 7.1, sz * 0.74);
      cone.rotation.z = sx > 0 ? 0.14 : -0.14;
      cone.rotation.x = sz > 0 ? -0.10 : 0.10;
      grp.add(cone);
    });

    grp.traverse(o => { o.matrixAutoUpdate = false; o.updateMatrix(); });
    this.scene.add(grp);
    this.updateJumbotronScore();
  }

  updateJumbotronScore() {
    if (!this.jumbotronCanvas || !this.jumbotronTex) return;
    const theme = ARENA_THEMES[this.arenaThemeIdx] || ARENA_THEMES[0];
    const ctx = this.jumbotronCanvas.getContext('2d');
    const w = 1024, h = 320;
    ctx.fillStyle = '#070e1c';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = theme.ledAccent;
    ctx.fillRect(0, 0, w, 12);
    ctx.fillRect(0, h - 12, w, 12);
    // Header tournament badge
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(24, 24, w - 48, 52);
    ctx.fillStyle = theme.ledAccent;
    ctx.font = '800 28px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`BWF WORLD TOUR  •  ${theme.label}`, w / 2, 50);

    const p1Lbl = (document.querySelector('.bwf-team.p1 .team-code')?.textContent || 'YOU').slice(0, 14);
    const p2Lbl = (document.getElementById('label-opp')?.textContent || 'OPP').slice(0, 14);
    const flipView = this.isOnlineMatch && !this.onlineIsHost && this.onlineSlot >= 2;
    const s1 = this.isMenuDemo ? 18 : ((flipView ? this.oppScore : this.playerScore) || 0);
    const s2 = this.isMenuDemo ? 16 : ((flipView ? this.playerScore : this.oppScore) || 0);
    const set1 = this.isMenuDemo ? 1 : ((flipView ? this.oppSets : this.playerSets) || 0);
    const set2 = this.isMenuDemo ? 1 : ((flipView ? this.playerSets : this.oppSets) || 0);

    // Left Team Card
    ctx.fillStyle = 'rgba(22, 163, 74, 0.22)';
    ctx.fillRect(36, 98, 410, 186);
    ctx.fillStyle = '#35f5c6';
    ctx.fillRect(36, 98, 10, 186);
    ctx.fillStyle = '#e2f1ff';
    ctx.font = '800 34px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(p1Lbl, 66, 145);
    ctx.fillStyle = '#ffd65a';
    ctx.font = '800 26px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText(`SET: ${set1}`, 66, 192);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 108px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(String(s1), 426, 200);

    // Center VS / Set
    ctx.fillStyle = theme.ledAccent;
    ctx.font = '900 32px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`SET ${set1 + set2 + 1}`, w / 2, 166);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '800 24px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText('LIVE', w / 2, 212);

    // Right Team Card
    ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
    ctx.fillRect(w - 446, 98, 410, 186);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(w - 46, 98, 10, 186);
    ctx.fillStyle = '#e2f1ff';
    ctx.font = '800 34px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(p2Lbl, w - 66, 145);
    ctx.fillStyle = '#ffd65a';
    ctx.font = '800 26px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.fillText(`SET: ${set2}`, w - 66, 192);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 108px "Be Vietnam Pro", "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(String(s2), w - 426, 200);

    this.jumbotronTex.needsUpdate = true;
  }

  ensureArenaBackdrop() {
    if (this.arenaBackdropMesh) return;
    // Grand curved real-photo stadium panorama behind the stands (fog:false, toneMapped:false -> razor sharp!)
    const geo = new THREE.CylinderGeometry(28.0, 28.0, 17.5, 64, 1, true, -Math.PI * 0.60, Math.PI * 1.20);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xd8dce6,
      side: THREE.BackSide,
      fog: false,
      toneMapped: false
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, 8.6, -2.5);
    mesh.name = 'ArenaRealPhotoBackdrop';
    this.scene.add(mesh);
    this.arenaBackdropMesh = mesh;
    this._arenaTexLoader = new THREE.TextureLoader();
    this._arenaBgTextures = {};
  }

  applyArenaTheme(idx) {
    this.arenaThemeIdx = ((idx % ARENA_THEMES.length) + ARENA_THEMES.length) % ARENA_THEMES.length;
    const theme = ARENA_THEMES[this.arenaThemeIdx];
    this.scene.background = new THREE.Color(theme.bgHex);
    // Virtually zero fog haze -> razor-sharp court, spectators, LEDs, and real stadium photo backdrop!
    this.scene.fog = new THREE.FogExp2(theme.bgHex, 0.0018);
    if (this.keyLight) this.keyLight.intensity = theme.keyInt;

    this.ensureArenaBackdrop();
    const tid = theme.id;
    const maxAniso = this.isMobile ? Math.min(2, this.renderer.capabilities.getMaxAnisotropy() || 1) : Math.min(8, this.renderer.capabilities.getMaxAnisotropy() || 1);
    if (this._arenaBgTextures[tid]) {
      this.arenaBackdropMesh.material.map = this._arenaBgTextures[tid];
      this.arenaBackdropMesh.material.needsUpdate = true;
    } else {
      const url = `assets/arenas/${tid}.jpg?${ASSET_VERSION}`;
      this._arenaTexLoader.load(url, tex => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = maxAniso;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        // Mirror horizontally so the BackSide cylinder displays photo naturally left-to-right!
        tex.wrapS = THREE.RepeatWrapping;
        tex.repeat.x = -1;
        tex.offset.x = 1;
        tex.needsUpdate = true;
        this._arenaBgTextures[tid] = tex;
        if (ARENA_THEMES[this.arenaThemeIdx].id === tid && this.arenaBackdropMesh) {
          this.arenaBackdropMesh.material.map = tex;
          this.arenaBackdropMesh.material.needsUpdate = true;
        }
      });
    }

    const ledTex = this.buildLedBannerTexture(theme);
    // Update Badminton 27 segmented sponsor A-boards, court carpet surround, aisle LEDs & Jumbotron!
    // Dispose previous dynamic CanvasTextures to prevent GPU texture leak on every arena switch / match start!
    if (this.b27BackBoardMat && this.b27SideBoardMat) {
      const oldBack = this.b27BackBoardMat.map;
      const oldSide = this.b27SideBoardMat.map;
      const backSponsorTex = this.buildSponsorBoardTexture(theme, [
        { title: 'YONEX', sub: 'PRO TOUR OFFICIAL', bg0: '#0a1f44', bg1: '#123873', accent: '#38bdf8', fg: '#ffffff' },
        { title: 'BWF TOUR', sub: theme.label.split('•')[0].trim(), bg0: theme.ledBg, bg1: '#18243c', accent: theme.ledAccent, fg: theme.ledText },
        { title: 'HSBC', sub: 'WORLD TOUR PARTNER', bg0: '#4a0b16', bg1: '#7d1324', accent: '#ff3b4d', fg: '#ffffff' }
      ]);
      const sideSponsorTex = this.buildSponsorBoardTexture(theme, [
        { title: 'VICTOR', sub: 'READY TO WIN', bg0: '#0d1a2e', bg1: '#183052', accent: '#25e6a8', fg: '#ffffff' },
        { title: 'LI-NING', sub: 'BADMINTON PRO 3D', bg0: '#3b0c12', bg1: '#6e1622', accent: '#ffd65a', fg: '#ffffff' },
        { title: 'PRO 3D', sub: 'CHAMPIONSHIP', bg0: '#091f24', bg1: '#11404a', accent: theme.ledAccent, fg: '#ffffff' }
      ]);
      this.b27BackBoardMat.map = backSponsorTex;
      this.b27BackBoardMat.emissiveMap = backSponsorTex;
      this.b27BackBoardMat.needsUpdate = true;
      this.b27SideBoardMat.map = sideSponsorTex;
      this.b27SideBoardMat.emissiveMap = sideSponsorTex;
      this.b27SideBoardMat.needsUpdate = true;
      if (oldBack && oldBack !== backSponsorTex) oldBack.dispose();
      if (oldSide && oldSide !== sideSponsorTex) oldSide.dispose();
    }
    if (this.b27CarpetMat) this.b27CarpetMat.color.setHex(theme.carpetHex || 0x731826);
    if (this.b27TrimMat) this.b27TrimMat.color.setHex(theme.trimHex || 0x25e6a8);
    if (this.b27AisleMat) this.b27AisleMat.color.setHex(theme.trimHex || 0x38bdf8);
    if (this.b27SpotConeMat) this.b27SpotConeMat.color.setHex(theme.spotlightHex || 0xd2f4ff);
    if (this.b27FasciaMat) {
      const oldLed = this.b27FasciaMat.map;
      this.b27FasciaMat.map = ledTex;
      this.b27FasciaMat.needsUpdate = true;
      if (oldLed && oldLed !== ledTex) oldLed.dispose();
    } else if (ledTex) {
      ledTex.dispose();
    }
    this.updateJumbotronScore();

    if (this.arenaScene) {
      this.arenaScene.traverse(o => {
        if (!o.isMesh || !o.material) return;
        const m = o.material;
        const name = (m.name || o.name || '').toLowerCase();
        // Hide old flat back wall & old UV-stretched GLB AdBoards (replaced by crisp Badminton 27 segmented A-boards!)
        if (o.name === 'Cube.009' || o.name === 'Crowd_Back_Upper' || o.name.startsWith('AdBoard_')) {
          o.visible = false;
          return;
        }
        if (o.name === 'Arena_OuterFloor') {
          // Rich Badminton 27 tournament-colored court surround carpet (crimson / royal blue / All England purple)!
          m.color = new THREE.Color(theme.carpetHex || 0x731826);
          m.roughness = 0.88;
          m.metalness = 0.0;
          if ('envMapIntensity' in m) m.envMapIntensity = 0.14;
        } else if (name.includes('arenawall')) {
          m.color = new THREE.Color(theme.wallHex);
          m.roughness = 0.96;
          m.metalness = 0.0;
          if ('envMapIntensity' in m) m.envMapIntensity = 0.08;
        } else if (name.includes('stadiumcrowd') || o.name.startsWith('Crowd_')) {
          m.color = new THREE.Color(theme.crowdTint);
          m.roughness = 0.96;
          if ('envMapIntensity' in m) m.envMapIntensity = 0.08;
        } else if (name.includes('courtsurface') || o.name === 'Court_Floor') {
          m.color = new THREE.Color(theme.courtTint);
          m.roughness = 0.72;
          if ('envMapIntensity' in m) m.envMapIntensity = 0.22;
        } else if (name.includes('rooftruss')) {
          m.color = new THREE.Color(0x0b101d);
          m.roughness = 0.9;
        }
      });
    }
    const liveTag = document.querySelector('.live-tag');
    if (liveTag) liveTag.textContent = `LIVE ARENA • ${theme.label}`;
    this.refreshSettingsUI();
  }

  async toggleFullscreen() {
    const doc = document;
    const isFs = !!(doc.fullscreenElement || doc.webkitFullscreenElement || doc.mozFullScreenElement || doc.msFullscreenElement);
    try {
      if (!isFs) {
        const el = doc.documentElement;
        const req = el.requestFullscreen || el.webkitRequestFullscreen || el.mozRequestFullScreen || el.msRequestFullscreen
          || doc.body.requestFullscreen || doc.body.webkitRequestFullscreen;
        if (req) {
          try {
            await req.call(el.requestFullscreen || el.webkitRequestFullscreen ? el : doc.body, { navigationUI: 'hide' });
          } catch {
            await req.call(el.requestFullscreen || el.webkitRequestFullscreen ? el : doc.body);
          }
          // Best-effort landscape lock on Android Chrome when entering fullscreen
          if (screen.orientation && screen.orientation.lock && Math.min(window.innerWidth, window.innerHeight) < 700) {
            screen.orientation.lock('landscape').catch(() => {});
          }
          this.showToast('Đã bật Toàn màn hình (Fullscreen)!');
        } else {
          // iOS Safari fallback (Safari does not expose Fullscreen API on mobile)
          window.scrollTo(0, 1);
          this.showToast('iOS Safari: bấm Chia sẻ ↑ → Thêm vào MH chính để Fullscreen 100%!', 3400);
        }
      } else {
        const ex = doc.exitFullscreen || doc.webkitExitFullscreen || doc.mozCancelFullScreen || doc.msExitFullscreen;
        if (ex) await ex.call(doc);
        if (screen.orientation && screen.orientation.unlock) {
          try { screen.orientation.unlock(); } catch {}
        }
        this.showToast('Đã thoát Toàn màn hình');
      }
    } catch {
      window.scrollTo(0, 1);
      this.showToast('Trình duyệt chặn Fullscreen • Hãy thêm vào MH chính hoặc xoay ngang!', 3000);
    }
    this.syncFullscreenUI();
    setTimeout(() => this.updateViewportAndCamera(), 180);
  }

  vibrate(ms = 14) {
    if (this.isTouchDevice && navigator.vibrate) {
      try { navigator.vibrate(ms); } catch {}
    }
  }

  cycleMoveAssist() {
    if (this.footworkAssist <= 0.05) this.footworkAssist = 0.55;
    else if (this.footworkAssist < 0.80) this.footworkAssist = 0.85;
    else this.footworkAssist = 0;
    localStorage.setItem('bp_assist_v4', this.footworkAssist);
    this.refreshSettingsUI();
    const en = this.lang === 'en';
    const label = this.footworkAssist <= 0.05
      ? (en ? 'OFF — Landing ring always on • Manual timing & power' : 'TẮT — Luôn hiện vòng rơi • Tự căn nhịp & lực đánh')
      : (this.footworkAssist > 0.80
        ? (en ? 'MAX — Timing ring + auto max Sweet-Spot power & anti-whiff' : 'MẠNH — Vòng canh nhịp + tự max lực Sweet-Spot & chống trượt cầu')
        : (en ? 'ON — Timing ring + Sweet-Spot power assist & anti-whiff' : 'VỪA — Vòng canh nhịp + hỗ trợ lực chuẩn & chống trượt cầu'));
    this.showToast(`Assist: ${label}`, 2800);
  }

  toggleControlMode() {
    this.easyTouchMode = !this.easyTouchMode;
    localStorage.setItem('bp_ctrl_easy', this.easyTouchMode ? '1' : '0');
    this.refreshSettingsUI();
    const en = this.lang === 'en';
    this.showToast(this.easyTouchMode
      ? (en ? 'Easy Touch Mode ON (wider reach & sweet-spot tap!)' : 'Chế độ Dễ chơi Mobile: BẬT (tầm với rộng, bấm dễ trúng!)')
      : (en ? 'Pro Simulation Mode ON (tight hitbox & full manual power)' : 'Chế độ Chuẩn Pro: BẬT (hitbox chuẩn thi đấu)'));
  }

  toggleSwapHands() {
    this.swapHands = !this.swapHands;
    localStorage.setItem('bp_swap_hands', this.swapHands ? '1' : '0');
    document.body.classList.toggle('swap-hands', this.swapHands);
    this.refreshSettingsUI();
    const en = this.lang === 'en';
    this.showToast(this.swapHands
      ? (en ? 'Left-Handed Layout (Joystick Right, Buttons Left)' : 'Đã đảo bố cục: Thuận tay trái (Joystick phải)')
      : (en ? 'Right-Handed Layout (Joystick Left, Buttons Right)' : 'Bố cục mặc định: Thuận tay phải (Joystick trái)'));
  }

  applyControlUIMode() {
    const useTouch = this.uiKindMode === 'touch'
      ? true
      : (this.uiKindMode === 'pc' ? false : !!this.isTouchDevice);
    document.body.classList.toggle('is-touch', useTouch);
    document.body.classList.toggle('is-pc', !useTouch);
    if (this.tutorial && this.tutorial.active) {
      this.tutorial.applyHighlights(this.tutorial.currentStep);
      this.tutorial.renderBar();
    }
  }

  toggleControlUIMode() {
    const order = ['auto', 'pc', 'touch'];
    this.uiKindMode = order[(order.indexOf(this.uiKindMode) + 1) % order.length];
    localStorage.setItem('bp_ui_kind', this.uiKindMode);
    this.applyControlUIMode();
    this.refreshSettingsUI();
  }

  setButtonScale(pct) {
    const clamped = Math.max(80, Math.min(135, Math.round(pct)));
    this.btnScale = clamped;
    localStorage.setItem('bp_btn_scale', clamped);
    document.documentElement.style.setProperty('--btn-scale', (clamped / 100).toFixed(2));
    ['btn-size-settings', 'btn-size-pause'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = clamped;
      const vl = document.getElementById(id + '-val');
      if (vl) vl.textContent = `${clamped}%`;
    });
  }

  bindUI() {
    const $ = id => document.getElementById(id);
    const showOnly = id => {
      document.querySelectorAll('.overlay').forEach(el => el.classList.remove('active'));
      if (id) $(id).classList.add('active');
    };

    // Unlock zero-latency Web Audio API on first touch/click anywhere (iOS/Android Safari compliance!)
    window.addEventListener('pointerdown', () => this.sound.init(), { once: true });

    $('btn-singles').onclick = () => { this.sound.play('click'); this.pendingMode = 'Singles'; $('diff-title').textContent = (this.lang === 'en') ? 'QUICK MATCH 1v1 • SELECT AI' : 'ĐẤU NHANH 1v1 • CHỌN TRÌNH ĐỘ'; showOnly('diff-screen'); };
    $('btn-doubles').onclick = () => { this.sound.play('click'); this.pendingMode = 'Doubles'; $('diff-title').textContent = (this.lang === 'en') ? 'DOUBLES 2v2 • SELECT AI' : 'ĐÁNH ĐÔI 2v2 • CHỌN TRÌNH ĐỘ'; showOnly('diff-screen'); };
    $('btn-mp-lobby').onclick = () => { this.sound.play('click'); showOnly('mp-lobby-screen'); this.social.onOpenLobby(); };
    $('btn-knockout').onclick = () => { this.sound.play('click'); if (!this.koBracket) this.initKnockout(); this.renderKnockout(); showOnly('knockout-screen'); };

    // Friends / Add Friend / Multi 1v1 & Co-op 2v2 UI wiring
    if ($('btn-copy-id')) $('btn-copy-id').onclick = () => {
      this.sound.play('click');
      navigator.clipboard?.writeText(this.social.myId).catch(() => {});
      this.showToast(`Đã sao chép mã kết bạn: ${this.social.myId}`);
    };
    if ($('btn-save-name')) $('btn-save-name').onclick = () => {
      this.sound.play('click');
      this.social.setMyName($('my-nickname-input')?.value || '');
      this.showToast(`Đã lưu tên hiển thị: ${this.social.myName}`);
    };
    if ($('btn-add-friend')) $('btn-add-friend').onclick = () => {
      this.sound.play('click');
      const code = $('input-friend-code')?.value || '';
      const note = $('input-friend-note')?.value || '';
      const res = this.social.addFriend(code, note);
      if (res.ok) {
        if ($('input-friend-code')) $('input-friend-code').value = '';
        if ($('input-friend-note')) $('input-friend-note').value = '';
      }
    };
    if ($('btn-room-1v1')) $('btn-room-1v1').onclick = () => { this.sound.play('click'); this.social.createRoom('1v1'); };
    if ($('btn-room-coop')) $('btn-room-coop').onclick = () => { this.sound.play('click'); this.social.createRoom('coop2v2'); };
    if ($('btn-room-2v2')) $('btn-room-2v2').onclick = () => { this.sound.play('click'); this.social.createRoom('pvp2v2'); };
    if ($('btn-join-room')) $('btn-join-room').onclick = () => {
      this.sound.play('click');
      this.social.joinRoom($('input-room-code')?.value || '');
    };
    if ($('btn-copy-room')) $('btn-copy-room').onclick = () => {
      if (!this.social.room) return;
      this.sound.play('click');
      navigator.clipboard?.writeText(this.social.room.code).catch(() => {});
      this.showToast(`Đã sao chép mã phòng: ${this.social.room.code}`);
    };
    if ($('btn-leave-room')) $('btn-leave-room').onclick = () => { this.sound.play('click'); this.social.leaveRoom(); };
    if ($('btn-room-start')) $('btn-room-start').onclick = () => { this.sound.play('click'); this.social.startNetMatch(); };
    if ($('btn-connect-srv')) $('btn-connect-srv').onclick = () => {
      this.sound.play('click');
      const u = ($('input-server-url')?.value || '').trim();
      this.social.setDedicatedServer(u);
    };
    if ($('btn-reset-srv')) $('btn-reset-srv').onclick = () => {
      this.sound.play('click');
      if ($('input-server-url')) $('input-server-url').value = '';
      this.social.setDedicatedServer('');
    };
    if ($('mp-invite-popup')) $('mp-invite-popup').addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      if (btn.dataset.joinInvite) {
        this.sound.play('click');
        this.social.joinRoom(btn.dataset.joinInvite, btn.dataset.host || null);
      } else if (btn.dataset.dismissInvite) {
        this.sound.play('click');
        this.social.dismissInvite(btn.dataset.dismissInvite);
      } else if (btn.dataset.claimGift) {
        this.claimIncomingGift(btn.dataset.claimGift);
      } else if (btn.dataset.dismissGift) {
        this.sound.play('click');
        this.social.declineGift(btn.dataset.dismissGift);
      }
    });
    // Delegated clicks for Friend Requests, Invites, Friend List & In-Room Kick/Add Friend actions
    if ($('mp-lobby-screen')) $('mp-lobby-screen').addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      if (btn.dataset.back === 'menu') { this.social.onCloseLobby(); }
      else if (btn.dataset.acceptReq) { this.sound.play('click'); this.social.acceptFriendRequest(btn.dataset.acceptReq); }
      else if (btn.dataset.rejectReq) { this.sound.play('click'); this.social.rejectFriendRequest(btn.dataset.rejectReq); }
      else if (btn.dataset.invPvp) { this.sound.play('click'); this.social.inviteFriend(btn.dataset.invPvp, '1v1'); }
      else if (btn.dataset.invCoop) { this.sound.play('click'); this.social.inviteFriend(btn.dataset.invCoop, 'coop2v2'); }
      else if (btn.dataset.resendReq) { this.sound.play('click'); this.social.addFriend(btn.dataset.resendReq); }
      else if (btn.dataset.delFriend) { this.sound.play('click'); this.social.removeFriend(btn.dataset.delFriend); }
      else if (btn.dataset.joinInvite) { this.sound.play('click'); this.social.joinRoom(btn.dataset.joinInvite, btn.dataset.host || null); }
      else if (btn.dataset.kickSlot) { this.sound.play('click'); this.social.kickPlayer(btn.dataset.kickSlot); }
      else if (btn.dataset.roomAddFriend) { this.sound.play('click'); this.social.addFriend(btn.dataset.roomAddFriend, btn.dataset.friendName || ''); }
    });
    $('btn-career').onclick = () => { this.sound.play('click'); this._careerTab = this._careerTab || 'calendar'; this.renderCareer(); showOnly('career-screen'); };
    if ($('career-tabs')) $('career-tabs').addEventListener('click', e => {
      const btn = e.target.closest('[data-ctab]');
      if (!btn) return;
      this.sound.play('click');
      this._careerTab = btn.dataset.ctab;
      this.renderCareer();
    });
    if ($('btn-friends')) $('btn-friends').onclick = () => {
      this.sound.play('click');
      this._friendsTab = this._friendsTab || 'list';
      this.social.renderUI();
      this.renderFriendsModal();
      showOnly('friends-screen');
    };
    if ($('btn-fr-copy-id')) $('btn-fr-copy-id').onclick = () => {
      navigator.clipboard?.writeText(this.social.myId).catch(() => {});
      this.sound.play('click');
      this.showToast(this.lang === 'en' ? `Copied ID: ${this.social.myId}` : `Đã sao chép mã: ${this.social.myId}`);
    };
    if ($('btn-fr-add')) $('btn-fr-add').onclick = () => {
      const inp = $('fr-input-code');
      const code = (inp?.value || '').trim();
      if (!code) return;
      this.sound.play('click');
      this.social.addFriend(code, '');
      if (inp) inp.value = '';
      this.renderFriendsModal();
    };
    if ($('friends-tabs')) $('friends-tabs').addEventListener('click', e => {
      const btn = e.target.closest('[data-ftab]');
      if (!btn) return;
      this.sound.play('click');
      this._friendsTab = btn.dataset.ftab;
      this.renderFriendsModal();
    });
    if ($('friends-modal-body')) $('friends-modal-body').addEventListener('click', e => {
      const btn = e.target.closest('button');
      if (!btn) return;
      if (btn.dataset.giftFriend) { this.sound.play('click'); this.openGiftModal(btn.dataset.giftFriend); }
      else if (btn.dataset.invPvp) { this.sound.play('click'); this.social.inviteFriend(btn.dataset.invPvp, '1v1'); showOnly('mp-lobby-screen'); }
      else if (btn.dataset.invCoop) { this.sound.play('click'); this.social.inviteFriend(btn.dataset.invCoop, 'coop2v2'); showOnly('mp-lobby-screen'); }
      else if (btn.dataset.joinInvite) { this.sound.play('click'); this.social.joinRoom(btn.dataset.joinInvite, btn.dataset.host || null); showOnly('mp-lobby-screen'); }
      else if (btn.dataset.acceptReq) { this.sound.play('click'); this.social.acceptFriendRequest(btn.dataset.acceptReq); this.renderFriendsModal(); }
      else if (btn.dataset.rejectReq) { this.sound.play('click'); this.social.rejectFriendRequest(btn.dataset.rejectReq); this.renderFriendsModal(); }
      else if (btn.dataset.delFriend) { this.sound.play('click'); this.social.removeFriend(btn.dataset.delFriend); this.renderFriendsModal(); }
      else if (btn.dataset.resendReq) { this.sound.play('click'); this.social.addFriend(btn.dataset.resendReq); this.renderFriendsModal(); }
      else if (btn.dataset.claimGift) { this.claimIncomingGift(btn.dataset.claimGift); }
      else if (btn.dataset.dismissGift) { this.sound.play('click'); this.social.declineGift(btn.dataset.dismissGift); this.renderFriendsModal(); }
    });
    if ($('btn-gift-close')) $('btn-gift-close').onclick = () => {
      this.sound.play('click');
      $('gift-screen')?.classList.remove('active');
      $('friends-screen')?.classList.add('active');
    };
    if ($('gift-tabs')) $('gift-tabs').addEventListener('click', e => {
      const btn = e.target.closest('[data-gtab]');
      if (!btn) return;
      this.sound.play('click');
      this._giftTab = btn.dataset.gtab;
      this._giftFilter = 'ALL';
      this._giftQuery = '';
      this.renderGiftGrid();
    });
    if ($('btn-inventory')) $('btn-inventory').onclick = () => {
      this.sound.play('click');
      this._invTab = this._invTab || 'racket';
      this._invFilter = 'ALL';
      this._invQuery = '';
      this._invGiftPick = null;
      this.renderInventoryModal();
      showOnly('inventory-screen');
    };
    if ($('inv-tabs')) $('inv-tabs').addEventListener('click', e => {
      const btn = e.target.closest('[data-itab]');
      if (!btn) return;
      this.sound.play('click');
      this._invTab = btn.dataset.itab;
      this._invFilter = 'ALL';
      this._invQuery = '';
      this._invGiftPick = null;
      this.renderInventoryModal();
    });
    $('btn-training').onclick = () => { this.sound.play('click'); showOnly('training-screen'); };
    if ($('btn-tutorial')) $('btn-tutorial').onclick = () => { this.sound.play('click'); this.tutorial.start(); };
    if ($('btn-settings-tutorial')) $('btn-settings-tutorial').onclick = () => { this.sound.play('click'); this.tutorial.start(); };
    if ($('btn-pause-tutorial')) $('btn-pause-tutorial').onclick = () => { this.sound.play('click'); this.setPaused(false); this.tutorial.start(); };
    if ($('btn-tut-skip')) $('btn-tut-skip').onclick = (e) => { e.stopPropagation(); this.tutorial.skipStep(); };
    if ($('btn-tut-exit')) $('btn-tut-exit').onclick = (e) => {
      e.stopPropagation();
      if (!localStorage.getItem('bp_tut_done')) {
        this.showToast(this.lang === 'en' ? 'Complete all 7 steps first to unlock the game (+1,000 Coins)!' : 'Hãy hoàn thành đủ 7 bước hướng dẫn để mở khóa game (+1.000 Xu)!');
        return;
      }
      this.sound.play('click');
      this.tutorial.stop(true);
    };
    if ($('btn-tut-welcome-start')) $('btn-tut-welcome-start').onclick = () => {
      this.sound.play('click');
      $('tutorial-welcome-screen').classList.remove('active');
      this.tutorial.start();
    };
    if ($('btn-tut-welcome-skip')) $('btn-tut-welcome-skip').onclick = () => {
      if (!localStorage.getItem('bp_tut_done')) return;
      this.sound.play('click');
      $('tutorial-welcome-screen').classList.remove('active');
    };
    if ($('btn-tut-done-play')) $('btn-tut-done-play').onclick = () => {
      this.sound.play('click');
      $('tutorial-complete-screen').classList.remove('active');
      this.startMatch('Singles', 0, 0);
    };
    if ($('btn-tut-done-menu')) $('btn-tut-done-menu').onclick = () => {
      this.sound.play('click');
      this.tutorial.stop(true);
    };
    $('btn-shop').onclick = () => {
      this.sound.play('click');
      this.renderShop();
      showOnly('shop-screen');
      if (this.activeShopTab === 'custom') this.syncCustomPreview();
    };
    $('btn-settings').onclick = () => { this.sound.play('click'); this.refreshSettingsUI(); showOnly('settings-screen'); };
    if ($('btn-menu-lang')) $('btn-menu-lang').onclick = (e) => { e.stopPropagation(); this.sound.play('click'); this.toggleLanguage(); };
    if ($('btn-toggle-lang')) $('btn-toggle-lang').onclick = () => { this.sound.play('click'); this.toggleLanguage(); };
    if ($('btn-pause-lang')) $('btn-pause-lang').onclick = () => { this.sound.play('click'); this.toggleLanguage(); };
    $('btn-menu-fs').addEventListener('click', e => { e.stopPropagation(); this.toggleFullscreen(); });
    $('btn-hud-fs').addEventListener('click', e => { e.stopPropagation(); this.toggleFullscreen(); });
    $('btn-hud-assist').addEventListener('click', e => { e.stopPropagation(); this.sound.play('click'); this.cycleMoveAssist(); });

    document.querySelectorAll('[data-back="menu"]').forEach(b => b.onclick = () => { this.sound.play('click'); this.showMenu(); });
    document.querySelectorAll('[data-diff]').forEach(b => {
      b.onclick = () => {
        this.sound.play('click');
        const d = +b.dataset.diff;
        this.defaultDifficulty = d;
        localStorage.setItem('bp_diff', d);
        this.startMatch(this.pendingMode || 'Singles', d, 0);
      };
    });
    document.querySelectorAll('[data-train]').forEach(b => {
      b.onclick = () => { this.sound.play('click'); this.trainType = b.dataset.train; this.startMatch('Training', this.defaultDifficulty, 0); };
    });

    $('btn-ko-play').onclick = () => {
      if (!this.koBracket || this.koBracket.finished) this.initKnockout();
      const round = this.koBracket.round;
      this.startMatch('Knockout', Math.min(3, round + 1), round);
    };
    $('btn-ko-reset').onclick = () => { this.initKnockout(); this.renderKnockout(); };

    $('btn-hud-pause').addEventListener('click', e => { e.stopPropagation(); this.sound.play('click'); this.togglePause(); });
    $('btn-pause-resume').onclick = () => { this.sound.play('click'); this.setPaused(false); };
    $('btn-pause-restart').onclick = () => { this.sound.play('click'); this.setPaused(false); this.startMatch(this.mode, this.difficulty, this.tourIdx); };
    $('btn-pause-shuttle').onclick = () => { this.setPaused(false); this.replaceShuttlecock(true); };
    $('btn-pause-cam').onclick = () => { $('btn-hud-cam').click(); };
    $('btn-pause-replay').onclick = () => { this.togglePointReplay(); };
    $('btn-pause-assist').onclick = () => { this.sound.play('click'); this.cycleMoveAssist(); };
    if ($('btn-pause-ctrlmode')) $('btn-pause-ctrlmode').onclick = () => { this.sound.play('click'); this.toggleControlMode(); };
    if ($('btn-pause-swaphands')) $('btn-pause-swaphands').onclick = () => { this.sound.play('click'); this.toggleSwapHands(); };
    $('btn-pause-sfx').onclick = () => { $('btn-toggle-sfx').click(); };
    $('btn-pause-menu').onclick = () => {
      if (this.tutorial && this.tutorial.active && !localStorage.getItem('bp_tut_done')) {
        this.showToast(this.lang === 'en' ? 'Finish all 7 tutorial steps to unlock the main menu (+1,000 Coins)!' : 'Hãy hoàn thành đủ 7 bước hướng dẫn để mở khóa Menu (+1.000 Xu)!');
        return;
      }
      this.sound.play('click'); this.setPaused(false); if (this.tutorial.active) this.tutorial.stop(false); this.showMenu();
    };
    $('btn-skip-replay').addEventListener('click', e => { e.stopPropagation(); this.requestSkipReplay(); });
    if ($('btn-replay-cam')) $('btn-replay-cam').addEventListener('click', e => { e.stopPropagation(); this.sound.play('click'); this.cycleReplayCamera(); });
    $('btn-hud-cam').onclick = () => {
      this.camPreset = (this.camPreset + 1) % 3;
      localStorage.setItem('bp_cam', this.camPreset);
      this.sound.play('click');
      const camNames = ['BWF BROADCAST (FULL SÂN)', 'PURE ACTION (SAU LƯNG)', 'HIGH TACTICAL (GÓC CAO)'];
      this.showToast(`Góc Cam: ${camNames[this.camPreset]}`);
      this.refreshSettingsUI();
    };
    const cycleArena = () => {
      this.sound.play('click');
      const next = (this.arenaThemeIdx + 1) % ARENA_THEMES.length;
      localStorage.setItem('bp_arena', next);
      this.applyArenaTheme(next);
      this.showToast(`Sân đấu: ${ARENA_THEMES[next].label}`);
    };
    $('btn-diff-arena').onclick = cycleArena;
    $('btn-toggle-arena').onclick = cycleArena;
    const onSwapClick = (e) => { if (e) { e.preventDefault(); e.stopPropagation(); } this.replaceShuttlecock(false); };
    $('btn-change-shuttle').addEventListener('pointerdown', onSwapClick);
    $('btn-change-shuttle').addEventListener('click', (e) => { e.stopPropagation(); });
    const onChalTrigger = (e) => { if (e) { e.preventDefault(); e.stopPropagation(); } this.triggerHawkEye('player'); };
    $('btn-challenge').addEventListener('pointerdown', onChalTrigger);
    $('btn-challenge').addEventListener('click', onChalTrigger);
    $('btn-replay').onclick = () => this.startMatch(this.mode, this.difficulty, this.tourIdx);
    $('btn-next-ko').onclick = () => { this.renderKnockout(); showOnly('knockout-screen'); };
    if ($('btn-next-set')) $('btn-next-set').onclick = () => { this.sound.play('click'); this.continueAfterSetBreak(); };
    $('btn-end-menu').onclick = () => this.showMenu();

    // Pro Shop 5-tab switcher (Stats 1-99 / 108 Rackets / 104 Shoes / Gacha Crates / 3D Athlete Studio)
    document.querySelectorAll('[data-shop-tab]').forEach(tabBtn => {
      tabBtn.onclick = () => {
        this.sound.play('click');
        this.activeShopTab = tabBtn.dataset.shopTab;
        document.querySelectorAll('[data-shop-tab]').forEach(b => b.classList.toggle('active', b === tabBtn));
        document.querySelectorAll('.shop-pane').forEach(p => p.classList.remove('active'));
        const pane = document.getElementById('shop-pane-' + this.activeShopTab);
        if (pane) {
          pane.classList.add('active');
          pane.scrollTop = 0;
        }
        this.renderShop();
        if (this.activeShopTab === 'custom') {
          requestAnimationFrame(() => this.syncCustomPreview());
        } else {
          this.stopCustomPreview();
        }
      };
    });
    if ($('btn-upgrade-shoes')) $('btn-upgrade-shoes').onclick = () => {
      const next = Save.shoeTier + 1;
      if (next < SHOE_TIERS.length && Save.coins >= SHOE_TIERS[next].cost) {
        Save.coins -= SHOE_TIERS[next].cost;
        Save.shoeTier = next;
        this.sound.play('win');
        this.renderShop();
      } else if (next < SHOE_TIERS.length) {
        const en = this.lang === 'en';
        this.showToast(en ? `Need ${SHOE_TIERS[next].cost} Coins!` : `Cần ${SHOE_TIERS[next].cost} Xu!`);
      }
    };

    $('btn-toggle-diff').onclick = () => {
      this.defaultDifficulty = (this.defaultDifficulty + 1) % 4;
      localStorage.setItem('bp_diff', this.defaultDifficulty);
      this.sound.play('click');
      this.refreshSettingsUI();
      this.showToast(`Độ khó mặc định: ${AI_PROFILES[this.defaultDifficulty].name}`);
    };
    $('btn-toggle-cam').onclick = () => {
      this.camPreset = (this.camPreset + 1) % 3;
      localStorage.setItem('bp_cam', this.camPreset);
      this.sound.play('click');
      this.refreshSettingsUI();
    };
    $('btn-toggle-replay').onclick = () => this.togglePointReplay();
    $('btn-toggle-assist').onclick = () => {
      this.sound.play('click');
      this.cycleMoveAssist();
    };
    if ($('btn-toggle-ctrlmode')) $('btn-toggle-ctrlmode').onclick = () => { this.sound.play('click'); this.toggleControlMode(); };
    if ($('btn-toggle-swaphands')) $('btn-toggle-swaphands').onclick = () => { this.sound.play('click'); this.toggleSwapHands(); };
    if ($('btn-toggle-uikind')) $('btn-toggle-uikind').onclick = () => { this.sound.play('click'); this.toggleControlUIMode(); };
    if ($('btn-toggle-gfx')) $('btn-toggle-gfx').onclick = () => { this.sound.play('click'); this.toggleGfxQuality(); };
    document.body.classList.toggle('swap-hands', this.swapHands);
    this.applyControlUIMode();

    // Clean 4-Key PC Action Bar (WASD + SPACE Jump + J/K/L Context-Smart Strokes!)
    document.querySelectorAll('.pc-key').forEach(btn => {
      if (btn.dataset.pcAction === 'Jump') {
        btn.addEventListener('pointerdown', e => {
          e.preventDefault(); e.stopPropagation();
          if (this.umpireToss) return;
          btn.classList.add('pressed');
          if (this.waitingPlayerServe) {
            this.onPlayerCircularShot('Smash', true, null);
          } else {
            this.triggerPlayerJump();
          }
        });
        const relJ = () => btn.classList.remove('pressed');
        btn.addEventListener('pointerup', relJ);
        btn.addEventListener('pointercancel', relJ);
        btn.addEventListener('pointerleave', relJ);
        return;
      }
      let pid = null, servedOnDown = false, firedInAir = false;
      const baseShot = btn.dataset.pcShot;
      btn.addEventListener('pointerdown', e => {
        e.preventDefault();
        e.stopPropagation();
        if (this.umpireToss) return;
        pid = e.pointerId;
        servedOnDown = false;
        firedInAir = false;
        btn.classList.add('pressed');
        if (this.waitingPlayerServe && !this.umpireToss) {
          this.lastPreviewShot = baseShot === 'Clear' ? 'ServeHigh' : ((baseShot === 'Smash' || baseShot === 'Drive') ? 'ServeFlick' : 'ServeShort');
          this.powerGauge.startCharge(baseShot, this.human ? this.human.stamina : 100, this.easyTouchMode, true);
          return;
        }
        const localA = (this.isOnlineMatch && !this.onlineIsHost) ? (this._getActorBySlot(this.onlineSlot) || this.human) : this.human;
        if (localA && (localA.isJumping || localA.verticalY > 0.14 || this.keys['Space'])) {
          firedInAir = true;
          const airP = this.powerGauge.releaseCharge(localA.stamina, Math.max(0.55, this.footworkAssist));
          this.onPlayerCircularShot(baseShot, false, airP, true);
          return;
        }
        this.lastPreviewShot = this._resolveShotType(baseShot, false);
        if (this.human && this.isRallyActive) {
          this.powerGauge.startCharge(baseShot, this.human.stamina, this.easyTouchMode);
        }
      });
      const rel = e => {
        if (pid !== e.pointerId) return;
        pid = null;
        btn.classList.remove('pressed');
        if (servedOnDown || firedInAir) { servedOnDown = false; firedInAir = false; return; }
        const pRes = this.powerGauge.releaseCharge(this.human ? this.human.stamina : 100, this.footworkAssist);
        this.onPlayerCircularShot(baseShot, false, pRes);
      };
      btn.addEventListener('pointerup', rel);
      btn.addEventListener('pointercancel', rel);
    });
    $('btn-toggle-sfx').onclick = () => {
      this.sound.enabled = !this.sound.enabled;
      localStorage.setItem('bp_sfx', this.sound.enabled ? '1' : '0');
      this.refreshSettingsUI();
    };
    const bindSlider = (id, valId, prop, storeKey) => {
      const el = $(id), vl = $(valId);
      if (!el) return;
      el.value = Math.round(this.sound[prop] * 100);
      if (vl) vl.textContent = `${el.value}%`;
      el.addEventListener('input', () => {
        const pct = +el.value;
        this.sound[prop] = pct / 100;
        localStorage.setItem(storeKey, pct);
        if (vl) vl.textContent = `${pct}%`;
      });
    };
    bindSlider('vol-master', 'vol-master-val', 'volMaster', 'bp_vol_master');
    bindSlider('vol-hit', 'vol-hit-val', 'volHit', 'bp_vol_hit');
    bindSlider('vol-court', 'vol-court-val', 'volCourt', 'bp_vol_court');
    bindSlider('vol-crowd', 'vol-crowd-val', 'volCrowd', 'bp_vol_crowd');

    // Synced Joystick & Action Button Size Sliders (Settings + Pause ESC menu!)
    const bindJoySlider = (id) => {
      const el = $(id);
      if (!el) return;
      el.value = this.joystickScale;
      el.addEventListener('input', () => this.setJoystickScale(+el.value));
    };
    bindJoySlider('joy-size-settings');
    bindJoySlider('joy-size-pause');
    document.querySelectorAll('[data-joy-preset]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.sound.play('click');
        this.setJoystickScale(+btn.dataset.joyPreset);
      });
    });
    this.setJoystickScale(this.joystickScale);

    const bindBtnSlider = (id) => {
      const el = $(id);
      if (!el) return;
      el.value = this.btnScale;
      el.addEventListener('input', () => this.setButtonScale(+el.value));
    };
    bindBtnSlider('btn-size-settings');
    bindBtnSlider('btn-size-pause');
    this.setButtonScale(this.btnScale);
    if ($('btn-test-smash')) $('btn-test-smash').onclick = () => { this.sound.init(); this.sound.playHit('JumpSmash', false, 0, 1.0, false); };
    if ($('btn-test-drop')) $('btn-test-drop').onclick = () => { this.sound.init(); this.sound.playHit('Drop', false, 0, 1.0, false); };

    // STREAMLINED 4-BUTTON MOBILE PAD:
    //  • Drag from ⬆ NHẢY directly into ĐẬP (Jump Smash/Drive), BỎ NHỎ (Chém/Xoa!), or PHÔNG (Jump Clear)!
    //  • Tap ⬆ NHẢY alone -> leaps into airborne coil (2-beat deception!)
    //  • ĐẬP = auto Smash (high) / Drive (mid-low); PHÔNG & BỎ NHỎ = auto Clear/Drop + Dive Rescue when far!
    const dragHint = $('drag-gesture-hint');
    const dragSvg = $('jump-drag-svg');
    const dragLine = $('jump-drag-line');
    const dragDot = $('jump-drag-dot');
    const skillBtns = Array.from(document.querySelectorAll('.circle-btn[data-shot]'));
    document.querySelectorAll('.circle-btn').forEach(btn => {
      if (btn.dataset.action === 'Jump') {
        let jPid = null, jStartX = 0, jStartY = 0, jCx = 0, jCy = 0, hoveredBtn = null;
        const clearHover = () => {
          skillBtns.forEach(sb => sb.classList.remove('jump-hover-target'));
          hoveredBtn = null;
          if (dragSvg) dragSvg.classList.remove('active');
          if (dragHint) dragHint.style.display = 'none';
        };
        const hitTestSkill = (cx, cy) => {
          let best = null, bestD = 9999;
          for (const sb of skillBtns) {
            const r = sb.getBoundingClientRect();
            const scx = r.left + r.width * 0.5;
            const scy = r.top + r.height * 0.5;
            const rad = Math.max(r.width, r.height) * 0.5 + 4; // tight hit-zone prevents grabbing neighbor button!
            const d = Math.hypot(cx - scx, cy - scy);
            if (d <= rad && d < bestD) { best = sb; bestD = d; }
          }
          return best;
        };
        let lockOriginX = 0, lockOriginY = 0;
        btn.addEventListener('pointerdown', e => {
          e.preventDefault(); e.stopPropagation();
          jPid = e.pointerId;
          jStartX = e.clientX; jStartY = e.clientY;
          const br = btn.getBoundingClientRect();
          jCx = br.left + br.width * 0.5;
          jCy = br.top + br.height * 0.5;
          hoveredBtn = null;
          lockOriginX = 0; lockOriginY = 0;
          this.dragAimBias.set(0, 0);
          try { btn.setPointerCapture(e.pointerId); } catch {}
          btn.classList.add('charging');
          if (this.waitingPlayerServe && !this.umpireToss) {
            // Unified Serve Drag-to-Aim: hold & slide this button just like standing shots!
            this.lastPreviewShot = 'ServeFlick';
            this.powerGauge.startCharge('Smash', this.human ? this.human.stamina : 100, this.easyTouchMode, true);
            return;
          }
          // HOLD-TO-JUMP FIRST: launch athlete UP into coiled JumpPrepCoil immediately while holding NHẢY!
          // Power gauge does NOT charge yet — it only starts charging when thumb drags into ĐẬP / PHÔNG / BỎ NHỎ!
          this.powerGauge.cancel();
          this.touchChargeBtn = null;
          this.touchChargeDrag = false;
          this.triggerPlayerJump(true);
          if (dragSvg && dragLine && dragDot) {
            dragLine.setAttribute('x1', jCx); dragLine.setAttribute('y1', jCy);
            dragLine.setAttribute('x2', e.clientX); dragLine.setAttribute('y2', e.clientY);
            dragDot.setAttribute('cx', e.clientX); dragDot.setAttribute('cy', e.clientY);
            dragSvg.classList.add('active');
          }
        });
        btn.addEventListener('pointermove', e => {
          if (jPid !== e.pointerId) return;
          e.preventDefault(); e.stopPropagation();
          if (this.waitingPlayerServe && !this.umpireToss) {
            // Unified Serve Drag-to-Aim directly on right thumb!
            const dx = e.clientX - jStartX;
            const dy = e.clientY - jStartY;
            if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
              this.dragAimBias.set(THREE.MathUtils.clamp(dx / 62, -1, 1), THREE.MathUtils.clamp(-dy / 70, -0.85, 0.85));
            } else {
              this.dragAimBias.set(0, 0);
            }
            return;
          }
          if (dragLine && dragDot) {
            dragLine.setAttribute('x2', e.clientX); dragLine.setAttribute('y2', e.clientY);
            dragDot.setAttribute('cx', e.clientX); dragDot.setAttribute('cy', e.clientY);
          }
          // ONCE LOCKED ONTO A JUMP SKILL, NEVER SWITCH TO ANOTHER SKILL!
          // Every further thumb movement strictly aims the shuttle direction (left/right/short/deep)!
          if (hoveredBtn) {
            const dx = e.clientX - lockOriginX;
            const dy = e.clientY - lockOriginY;
            if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
              this.dragAimBias.set(THREE.MathUtils.clamp(dx / 62, -1, 1), THREE.MathUtils.clamp(-dy / 70, -0.85, 0.85));
            } else {
              this.dragAimBias.set(0, 0);
            }
            return;
          }
          const moved = Math.hypot(e.clientX - jStartX, e.clientY - jStartY);
          const next = moved >= 20 ? hitTestSkill(e.clientX, e.clientY) : null;
          if (next) {
            skillBtns.forEach(sb => sb.classList.remove('jump-hover-target'));
            hoveredBtn = next;
            lockOriginX = e.clientX;
            lockOriginY = e.clientY;
            this.dragAimBias.set(0, 0);
            const localA = (this.isOnlineMatch && !this.onlineIsHost) ? (this._getActorBySlot(this.onlineSlot) || this.human) : this.human;
            hoveredBtn.classList.add('jump-hover-target');
            this.vibrate(16);
            if (dragHint) {
              const en = this.lang === 'en';
              dragHint.textContent = en
                ? `🔒 LOCKED: ${hoveredBtn.dataset.jumpLabel || 'SKILL'} • DRAG AIM`
                : `🔒 ĐÃ KHÓA: ${hoveredBtn.dataset.jumpLabel || 'KỸ NĂNG'} • KÉO HƯỚNG`;
              dragHint.style.display = 'block';
            }
            // LOCK & START charging live Power Gauge right when thumb enters airborne skill button!
            const hShot = hoveredBtn.dataset.shot;
            this.touchChargeBtn = hShot;
            this.touchChargeDrag = true;
            this.lastPreviewShot = this._resolveShotType(hShot, false, true);
            if (localA) localA.isJumpSmashCoil = (hShot === 'Smash') && this.isAtJumpSmashSpot(localA);
            if (localA && this.isRallyActive) {
              this.powerGauge.startCharge(hShot, localA.stamina, this.easyTouchMode, true);
            }
          }
        });
        const relJump = e => {
          if (jPid !== e.pointerId) return;
          jPid = null;
          btn.classList.remove('charging');
          const chosen = hoveredBtn;
          clearHover();
          const localA = (this.isOnlineMatch && !this.onlineIsHost) ? (this._getActorBySlot(this.onlineSlot) || this.human) : this.human;
          if (this.waitingPlayerServe && !this.umpireToss) {
            const srvP = this.powerGauge.releaseCharge(localA ? localA.stamina : 100, this.footworkAssist);
            this.vibrate(14);
            this.onPlayerCircularShot('Smash', true, srvP);
            this.dragAimBias.set(0, 0);
            return;
          }
          if (localA) localA.isHoldJump = false;
          this.touchChargeBtn = null;
          this.touchChargeDrag = false;
          if (chosen) {
            // Release -> fire the LOCKED skill using LIVE charged power & exact dragAimBias direction!
            const shot = chosen.dataset.shot;
            if (localA) localA.isJumpSmashCoil = (shot === 'Smash') && this.isAtJumpSmashSpot(localA);
            if (localA && !localA.isJumping && localA.verticalY <= 0.08) this.triggerPlayerJump(false);
            this.vibrate(22);
            const liveP = this.powerGauge.releaseCharge(localA ? localA.stamina : 100, this.footworkAssist);
            this.onPlayerCircularShot(shot, false, liveP, true);
          } else {
            if (localA) localA.isJumpSmashCoil = false;
            this.powerGauge.cancel();
          }
          this.dragAimBias.set(0, 0);
        };
        btn.addEventListener('pointerup', relJump);
        btn.addEventListener('pointercancel', relJump);
        return;
      }
      let pid = null, sx = 0, sy = 0, servedOnDown = false, chargeWasAirborne = false;
      btn.addEventListener('pointerdown', e => {
        e.preventDefault();
        e.stopPropagation();
        pid = e.pointerId;
        sx = e.clientX; sy = e.clientY;
        servedOnDown = false;
        try { btn.setPointerCapture(e.pointerId); } catch {}
        btn.classList.add('charging');
        this.dragAimBias.set(0, 0);
        const localA = (this.isOnlineMatch && !this.onlineIsHost) ? (this._getActorBySlot(this.onlineSlot) || this.human) : this.human;
        chargeWasAirborne = !!(localA && (localA.isJumping || localA.verticalY > 0.14));
        this.touchChargeBtn = btn.dataset.shot;
        this.touchChargeDrag = chargeWasAirborne;
        this.lastPreviewShot = this._resolveShotType(btn.dataset.shot, false, chargeWasAirborne);
        if (this.waitingPlayerServe && !this.umpireToss) {
          // Hold Serve button on mobile to charge live serve power while left thumb aims target spot in diagonal box!
          this.lastPreviewShot = btn.dataset.shot === 'Clear' ? 'ServeHigh' : ((btn.dataset.shot === 'Smash' || btn.dataset.shot === 'Drive') ? 'ServeFlick' : 'ServeShort');
          this.powerGauge.startCharge(btn.dataset.shot, localA ? localA.stamina : 100, this.easyTouchMode, true);
          return;
        }
        // Always charge the live Power Gauge (immediately when airborne, tap-friendly threshold when standing!)
        if (localA && this.isRallyActive) {
          this.powerGauge.startCharge(btn.dataset.shot, localA.stamina, this.easyTouchMode, chargeWasAirborne);
        }
      });
      btn.addEventListener('pointermove', e => {
        if (pid !== e.pointerId || servedOnDown) return;
        e.preventDefault();
        e.stopPropagation();
        const dx = e.clientX - sx;
        const dy = e.clientY - sy;
        if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
          this.dragAimBias.set(THREE.MathUtils.clamp(dx / 62, -1, 1), THREE.MathUtils.clamp(-dy / 70, -0.85, 0.85));
        } else {
          this.dragAimBias.set(0, 0);
        }
      });
      const release = e => {
        if (pid !== e.pointerId) return;
        pid = null;
        btn.classList.remove('charging');
        this.touchChargeBtn = null;
        this.touchChargeDrag = false;
        if (servedOnDown) {
          servedOnDown = false;
          this.dragAimBias.set(0, 0);
          return;
        }
        const localA = (this.isOnlineMatch && !this.onlineIsHost) ? (this._getActorBySlot(this.onlineSlot) || this.human) : this.human;
        const stillAir = chargeWasAirborne || !!(localA && (localA.isJumping || localA.verticalY > 0.14));
        const pRes = this.powerGauge.releaseCharge(localA ? localA.stamina : 100, this.footworkAssist);
        this.vibrate(stillAir ? 18 : 12);
        this.onPlayerCircularShot(btn.dataset.shot, false, pRes, stillAir);
        this.dragAimBias.set(0, 0);
        chargeWasAirborne = false;
      };
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
    });

    // FLOATING DYNAMIC TOUCH JOYSTICK (Catches thumb anywhere in lower-left zone — zero missed touches!)
    const jZone = $('joystick-zone');
    const jBg = $('joystick-bg');
    const jKnob = $('joystick-knob');
    const jDir = $('joystick-dir');
    let jPid = null, jOriginX = 0, jOriginY = 0;
    const updateJoy = (cx, cy) => {
      const r = jBg.getBoundingClientRect();
      const maxR = Math.max(24, r.width * 0.44);
      const dx = cx - jOriginX;
      const dy = cy - jOriginY;
      const dist = Math.hypot(dx, dy);
      const clampedDist = Math.min(dist, maxR);
      const nx = dist > 0.001 ? dx / dist : 0;
      const ny = dist > 0.001 ? dy / dist : 0;
      jKnob.style.transform = `translate(${nx * clampedDist}px, ${ny * clampedDist}px)`;
      if (jDir && dist > 6) {
        const deg = Math.atan2(dy, dx) * (180 / Math.PI) + 90;
        jDir.style.transform = `rotate(${deg.toFixed(1)}deg)`;
      }
      const rawMag = clampedDist / maxR;
      const deadzone = 0.10;
      if (rawMag <= deadzone) {
        this.joystickVec.set(0, 0);
      } else {
        const curved = Math.pow((rawMag - deadzone) / (1 - deadzone), 1.18);
        this.joystickVec.set(nx * curved, -ny * curved);
      }
    };
    const toggleJoyMode = () => {
      this.sound.play('click');
      this.joyMode = (this.joyMode === 'fixed') ? 'moved' : 'fixed';
      localStorage.setItem('bp_joy_mode', this.joyMode);
      const bg = $('joystick-bg');
      if (bg && this.joyMode === 'fixed') {
        bg.style.left = ''; bg.style.top = ''; bg.style.right = ''; bg.style.bottom = '';
      }
      this.refreshSettingsUI();
      const en = this.lang === 'en';
      this.showToast(this.joyMode === 'fixed'
        ? (en ? 'Joystick: FIXED' : 'Joystick: CỐ ĐỊNH (Fixed)')
        : (en ? 'Joystick: MOVED (Dynamic)' : 'Joystick: DI ĐỘNG (Moved)'));
    };
    if ($('btn-toggle-joymode')) $('btn-toggle-joymode').onclick = toggleJoyMode;
    if ($('btn-pause-joymode')) $('btn-pause-joymode').onclick = toggleJoyMode;
    jZone.addEventListener('pointerdown', e => {
      e.preventDefault();
      jPid = e.pointerId;
      try { jZone.setPointerCapture(e.pointerId); } catch {}
      const zr = jZone.getBoundingClientRect();
      const br = jBg.getBoundingClientRect();
      const halfW = br.width * 0.5;
      const halfH = br.height * 0.5;
      if (this.joyMode === 'fixed') {
        // Fixed mode: keep joystick base anchored at bottom-left corner
        jBg.style.left = ''; jBg.style.top = ''; jBg.style.right = ''; jBg.style.bottom = '';
        jBg.classList.add('active-touch');
        const fixedBr = jBg.getBoundingClientRect();
        jOriginX = fixedBr.left + fixedBr.width * 0.5;
        jOriginY = fixedBr.top + fixedBr.height * 0.5;
      } else {
        // Moved (dynamic floating) mode: snap base directly under the player's thumb
        const lx = THREE.MathUtils.clamp(e.clientX - zr.left, halfW + 6, Math.max(halfW + 6, zr.width - halfW - 6));
        const ly = THREE.MathUtils.clamp(e.clientY - zr.top, halfH + 6, Math.max(halfH + 6, zr.height - halfH - 6));
        jBg.style.left = `${lx - halfW}px`;
        jBg.style.top = `${ly - halfH}px`;
        jBg.style.right = 'auto';
        jBg.style.bottom = 'auto';
        jBg.classList.add('active-touch');
        jOriginX = zr.left + lx;
        jOriginY = zr.top + ly;
      }
      updateJoy(e.clientX, e.clientY);
    });
    jZone.addEventListener('pointermove', e => { if (jPid === e.pointerId) { e.preventDefault(); updateJoy(e.clientX, e.clientY); } });
    const endJoy = e => {
      if (jPid === e.pointerId) {
        jPid = null;
        jBg.classList.remove('active-touch');
        jBg.style.left = '';
        jBg.style.top = '';
        jBg.style.right = '';
        jBg.style.bottom = '';
        jKnob.style.transform = 'translate(0,0)';
        this.joystickVec.set(0, 0);
      }
    };
    jZone.addEventListener('pointerup', endJoy);
    jZone.addEventListener('pointercancel', endJoy);

    // PHYSICAL HARDWARE KEYBOARD CONTROLS (Uses e.code -> 100% IMMUNE to Vietnamese IME / UniKey / Telex / VNI bugs!)
    const clearAllKeys = () => {
      for (const k in this.keys) this.keys[k] = false;
      this.joystickVec.set(0, 0);
      if (this.kbChargeKey) {
        this.kbChargeKey = null; this.kbChargeBtn = null;
        this.powerGauge.cancel();
      }
      this.touchChargeBtn = null;
      this.touchChargeDrag = false;
    };
    window.addEventListener('blur', clearAllKeys);
    document.addEventListener('visibilitychange', () => { if (document.hidden) clearAllKeys(); });

    window.addEventListener('keydown', e => {
      if (document.activeElement && (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA')) return;
      const code = e.code;
      if (code === 'Escape' && !e.repeat) {
        if (!this.isMenuDemo && !this.isMatchOver && document.getElementById('hud-screen').classList.contains('active')) {
          e.preventDefault();
          this.togglePause();
        }
        return;
      }
      if (this.isPaused || this.umpireToss) return;
      if (this.replayActive && (code === 'Space' || code === 'Enter')) {
        e.preventDefault();
        this.requestSkipReplay();
        return;
      }
      if (this.replayActive && code === 'KeyC') {
        e.preventDefault();
        this.cycleReplayCamera();
        return;
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) e.preventDefault();
      this.keys[code] = true;
      if (!document.getElementById('hud-screen').classList.contains('active')) return;
      if (e.repeat) return;
      // Clean 4-Key PC Layout: WASD (Move) + SPACE (Jump) + J (Clear/Dive) + K (Drop/Dive) + L (Smash/Drive)!
      // Hold OR tap SPACE then press J / K / L for Jump Clear / Slice Drop (Chém/Xoa) / Jump Smash!
      if (code === 'Space') {
        const pcEl = document.querySelector('.pc-key[data-pc-code="Space"]');
        if (pcEl) pcEl.classList.add('pressed');
        if (this.waitingPlayerServe) {
          this.onPlayerCircularShot('Smash', true, null);
        } else {
          this.triggerPlayerJump();
        }
        return;
      }
      let btnType = null, dragUp = e.shiftKey, pcKeyCode = code;
      if (code === 'KeyJ' || code === 'Digit1') { btnType = 'Clear'; pcKeyCode = 'KeyJ'; }
      else if (code === 'KeyK' || code === 'Digit2') { btnType = 'Drop'; pcKeyCode = 'KeyK'; }
      else if (code === 'KeyL' || code === 'Digit3') { btnType = 'Smash'; pcKeyCode = 'KeyL'; }
      if (btnType) {
        const pcEl = document.querySelector(`.pc-key[data-pc-code="${pcKeyCode}"]`);
        if (pcEl) pcEl.classList.add('pressed');
        if (this.waitingPlayerServe && !this.umpireToss) {
          this.kbChargeKey = code;
          this.kbChargeBtn = btnType;
          this.kbChargeDrag = dragUp;
          this.kbChargePcCode = pcKeyCode;
          this.lastPreviewShot = btnType === 'Clear' ? 'ServeHigh' : ((btnType === 'Smash' || btnType === 'Drive') ? 'ServeFlick' : 'ServeShort');
          this.powerGauge.startCharge(btnType, this.human ? this.human.stamina : 100, this.easyTouchMode, true);
        } else {
          const localA = (this.isOnlineMatch && !this.onlineIsHost) ? (this._getActorBySlot(this.onlineSlot) || this.human) : this.human;
          const chordJump = !!this.keys['Space'];
          const isAirNow = !!(localA && (localA.isJumping || localA.verticalY > 0.14 || chordJump));
          if (isAirNow) {
            if (chordJump && !localA.isJumping) this.triggerPlayerJump(true);
            else if (localA) localA.isHoldJump = true;
            this.kbChargeKey = code;
            this.kbChargeBtn = btnType;
            this.kbChargeDrag = dragUp;
            this.kbChargeAir = true;
            this.kbChargePcCode = pcKeyCode;
            this.lastPreviewShot = this._resolveShotType(btnType, false, true);
            if (localA) localA.isJumpSmashCoil = (btnType === 'Smash') && this.isAtJumpSmashSpot(localA);
            if (localA && this.isRallyActive) this.powerGauge.startCharge(btnType, localA.stamina, this.easyTouchMode, true);
            return;
          }
          this.kbChargeKey = code;
          this.kbChargeBtn = btnType;
          this.kbChargeDrag = dragUp;
          this.kbChargeAir = false;
          this.kbChargePcCode = pcKeyCode;
          this.lastPreviewShot = this._resolveShotType(btnType, dragUp);
          if (localA && this.isRallyActive) this.powerGauge.startCharge(btnType, localA.stamina, this.easyTouchMode);
        }
      }
    });
    window.addEventListener('keyup', e => {
      const code = e.code;
      this.keys[code] = false;
      const pcCodeMap = { KeyJ: 'KeyJ', Digit1: 'KeyJ', KeyK: 'KeyK', Digit2: 'KeyK', KeyL: 'KeyL', Digit3: 'KeyL', Space: 'Space' };
      const mapped = pcCodeMap[code];
      if (mapped) {
        const pcEl = document.querySelector(`.pc-key[data-pc-code="${mapped}"]`);
        if (pcEl) pcEl.classList.remove('pressed');
      }
      if (this.kbChargeKey && code === this.kbChargeKey) {
        const btnType = this.kbChargeBtn, dragUp = this.kbChargeDrag, wasAir = !!this.kbChargeAir;
        this.kbChargeKey = null; this.kbChargeBtn = null; this.kbChargeAir = false;
        const localA = (this.isOnlineMatch && !this.onlineIsHost) ? (this._getActorBySlot(this.onlineSlot) || this.human) : this.human;
        if (localA) localA.isHoldJump = false;
        if (this.umpireToss) { this.powerGauge.cancel(); return; }
        const stillAir = wasAir || !!(localA && (localA.isJumping || localA.verticalY > 0.14));
        const pRes = this.powerGauge.releaseCharge(localA ? localA.stamina : 100, stillAir ? Math.max(0.55, this.footworkAssist) : this.footworkAssist);
        this.onPlayerCircularShot(btnType, wasAir ? false : dragUp, pRes, stillAir);
      }
    });

    // Apply saved VI / EN language immediately across all UI
    this.applyLanguage();
  }

  setPaused(paused) {
    if (this.isMenuDemo || this.isMatchOver) paused = false;
    this.isPaused = paused;
    const pEl = document.getElementById('pause-screen');
    if (pEl) pEl.classList.toggle('active', this.isPaused);
    if (!this.isPaused) this.lastTime = performance.now();
    this.refreshSettingsUI();
  }

  togglePause() {
    this.setPaused(!this.isPaused);
  }

  togglePointReplay() {
    this.pointReplayEnabled = !this.pointReplayEnabled;
    localStorage.setItem('bp_replay', this.pointReplayEnabled ? '1' : '0');
    this.sound.play('click');
    this.refreshSettingsUI();
    this.showToast(`Replay pha ăn điểm: ${this.pointReplayEnabled ? 'BẬT' : 'TẮT'}`);
  }

  setJoystickScale(pct) {
    const clamped = Math.max(50, Math.min(160, Math.round(pct)));
    this.joystickScale = clamped;
    localStorage.setItem('bp_joy_scale', clamped);
    document.documentElement.style.setProperty('--joy-scale', (clamped / 100).toFixed(2));
    ['joy-size-settings', 'joy-size-pause'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = clamped;
      const vl = document.getElementById(id + '-val');
      if (vl) vl.textContent = `${clamped}%`;
    });
    document.querySelectorAll('[data-joy-preset]').forEach(btn => {
      btn.classList.toggle('active', +btn.dataset.joyPreset === clamped);
    });
  }

  _getCurrentServerSlotAndActor() {
    if (this.mode === 'Doubles' && this.partnerActor && this.opp2) {
      const setup = this.currentServeSetup || this.doublesServeMgr?.getCurrentServeSetup(this.playerScore, this.oppScore);
      const id = setup?.server?.id || (this.servingTeam < 0 ? 'PLAYER' : 'AI_1');
      if (id === 'PARTNER') return { slot: 1, actor: this.partnerActor };
      if (id === 'AI_1') return { slot: 2, actor: this.opp1 };
      if (id === 'AI_2') return { slot: 3, actor: this.opp2 };
      return { slot: 0, actor: this.human };
    }
    return this.servingTeam < 0 ? { slot: 0, actor: this.human } : { slot: 2, actor: this.opp1 };
  }

  replaceShuttlecock(allowDuringPause = false) {
    const en = (this.lang === 'en');
    if (this.umpireToss) return;
    const localAct = (this.isOnlineMatch && !this.onlineIsHost) ? (this._getActorBySlot(this.onlineSlot) || this.human) : this.human;
    const localTeam = localAct ? localAct.teamSide : -1;
    const srvInfo = this._getCurrentServerSlotAndActor();
    const activeSrvSlot = (this.isOnlineMatch && !this.onlineIsHost && typeof this._netServerSlot === 'number') ? this._netServerSlot : srvInfo.slot;
    // OFFICIAL BWF RULE: ONLY the exact current server (between points, before serving) can request a shuttle change!
    const isPlayerServingNow = this.isOnlineMatch
      ? (!this.isRallyActive && !this.shuttleInFlight && (this.mode === 'Doubles' ? (activeSrvSlot === (this.onlineSlot ?? 0)) : (this.servingTeam === localTeam)) && (this.onlineIsHost ? (this.waitingPlayerServe || this.inServeBoxPhase) : !!this._netWaitingServe))
      : (this.waitingPlayerServe && !this.isRallyActive && srvInfo.actor === this.human);
    if (!isPlayerServingNow) {
      this.showToast(en
        ? 'Only the current server (between points) can request a new shuttle!'
        : 'Chỉ người đang giao cầu (giữa các điểm) mới được quyền đổi cầu mới!');
      return;
    }
    if (this.shuttleWear > 50 && !allowDuringPause) {
      this.showToast(en
        ? `Shuttle is still fresh (${Math.round(this.shuttleWear)}%)! Change allowed at ≤ 50%.`
        : `Cầu còn tốt (${Math.round(this.shuttleWear)}%)! Chỉ được đổi khi cầu ≤ 50%.`);
      return;
    }
    if (this.replayActive) this.finishPointReplay(this.isOnlineMatch);
    if (this.isOnlineMatch) {
      if (this.onlineIsHost) {
        const sSlot = srvInfo.slot;
        this.startUmpireShuttleSwap(srvInfo.actor || this.human, null);
        if (this.social) {
          this.social.sendReliableMatchEvent({ kind: 'SHUTTLE_SWAP', serverSlot: sSlot });
          this.social.sendHostSnapshot(this._buildOnlineSnapshot(), true);
        }
      } else {
        // Guest asks Host authoritatively so BOTH players watch the exact same swap animation & reset to 100%!
        const stick = this.getScreenStick();
        const flip = this.onlineSlot >= 2 ? -1 : 1;
        this.social.sendGuestInput(
          -stick.x * flip,
          stick.y * flip,
          { kind: 'SHUTTLE_SWAP_REQ', allowAny: !!allowDuringPause, shotId: this.social.nextShotId() }
        );
      }
      return;
    }
    this.startUmpireShuttleSwap(this.human, null);
  }

  // Clean, fully paused 2.0s Chair Umpire -> Server shuttlecock handoff (zero input/movement bugs!)
  startUmpireShuttleSwap(serverActor, onComplete = null) {
    if (!serverActor || !this.tossShuttleObj || this.umpireToss) {
      if (onComplete) onComplete();
      return;
    }
    const en = (this.lang === 'en');
    // Freeze ALL athletes, inputs, and pending shots so play cleanly stops while the Umpire hands over the new shuttle!
    this.queuedShot = null;
    this.pendingImpacts = [];
    this.powerGauge.cancel();
    this.kbChargeKey = null;
    this.joystickVec.set(0, 0);
    this.athletes.forEach(a => {
      if (!a) return;
      a.vel.set(0, 0, 0);
      a.moveInput.set(0, 0, 0);
      a.swingAssistActive = false;
      a.isHoldingServeShuttle = false;
    });

    this.sound.play('click', 0.8);
    // Old worn shuttle visibly sheds 3 loose feathers as player hands it back for a swap!
    if (this.shuttleWear < 70 && this.featherFX && serverActor) {
      const dropP = serverActor.root.position.clone();
      dropP.y = 1.25;
      this.featherFX.spawn(dropP, { x: 0.15, y: 0.3, z: 0.15 }, 3);
    }
    const localActToast = (this.isOnlineMatch && !this.onlineIsHost) ? (this._getActorBySlot(this.onlineSlot) || this.human) : this.human;
    const isHumanSrv = (serverActor === localActToast);
    const isTeammateSrv = !isHumanSrv && localActToast && serverActor.teamSide === localActToast.teamSide;
    this.showToast(isHumanSrv
      ? (en ? '🏸 Play paused — Umpire handing you a fresh shuttlecock...' : '🏸 Tạm dừng đổi cầu — Trọng tài đang đưa cầu mới cho bạn...')
      : (isTeammateSrv
        ? (en ? '🏸 Partner requested a fresh shuttlecock (worn)...' : '🏸 Đồng đội xin đổi cầu mới (cầu nát)...')
        : (en ? '🏸 Opponent requested a fresh shuttlecock (worn)...' : '🏸 Đối thủ xin đổi cầu mới (cầu nát)...')), 2100);

    const pPos = serverActor.root.position;
    const tTop = this.shuttleTubePos || new THREE.Vector3(-3.40, 2.00, 0.24);
    this.umpireToss = {
      serverActor,
      serverSlot: serverActor === this.partnerActor ? 1 : (serverActor === this.opp1 ? 2 : (serverActor === this.opp2 ? 3 : 0)),
      onComplete,
      elapsed: 0,
      dur: 2.55,
      lastNetSync: 0,
      pulledSound: false,
      tossedSound: false,
      caughtSound: false,
      savedRotY: serverActor.baseRotY,
      tubeTop: tTop.clone(),
      start: new THREE.Vector3(-3.40, 2.56, 0.14),
      end: new THREE.Vector3(pPos.x + (serverActor.teamSide < 0 ? 0.16 : -0.16), 1.32, pPos.z + (serverActor.teamSide < 0 ? 0.24 : -0.24))
    };
    if (!this._utLookCur) this._utLookCur = new THREE.Vector3();
    this._utLookCur.set(-2.6, 1.85, 0.15);
    const dxU = -3.85 - pPos.x;
    const dzU = 0.0 - pPos.z;
    serverActor.targetBodyRotY = Math.atan2(dxU, dzU);
    serverActor.playStrokeAnim('ForehandDrive', false, 0.82, 'forehand');
    this.tossShuttleObj.position.set(tTop.x, tTop.y - 0.18, tTop.z);
    this.tossShuttleObj.rotation.set(Math.PI * 0.5, 0, 0);
    this.tossShuttleObj.scale.setScalar(1.38);
    this.tossShuttleObj.visible = true;
    if (this.shuttleObj) this.shuttleObj.visible = false;
    const swapBtn = document.getElementById('btn-change-shuttle');
    if (swapBtn) swapBtn.style.display = 'none';
  }

  toggleLanguage() {
    this.lang = setLang(this.lang === 'vi' ? 'en' : 'vi');
    this.applyLanguage();
    this.showToast(this.lang === 'en' ? 'Language switched to English' : 'Đã chuyển sang Tiếng Việt');
  }

  applyLanguage() {
    const l = this.lang || getLang();
    const setT = (sel, key) => { const el = document.querySelector(sel); if (el) el.textContent = t(key, l); };
    const setH = (sel, key) => { const el = document.querySelector(sel); if (el) el.innerHTML = t(key, l); };
    const setPh = (id, key) => { const el = document.getElementById(id); if (el) el.placeholder = t(key, l); };

    setT('#btn-menu-lang', 'langBtn');
    setT('#btn-toggle-lang', 'langSetting');
    const pLang = document.getElementById('btn-pause-lang');
    if (pLang) pLang.textContent = l === 'en' ? '🌐 LANGUAGE: EN' : '🌐 NGÔN NGỮ: VI';

    setT('#loading-screen .subtitle', 'loadingSub');
    setT('.hero-sub', 'heroSub');
    document.querySelectorAll('[data-back="menu"]').forEach(b => b.textContent = t('close', l));

    // Main Menu cards
    setT('#btn-singles .mc-title', 'singlesTitle'); setT('#btn-singles .mc-sub', 'singlesSub');
    setT('#btn-doubles .mc-title', 'doublesTitle'); setT('#btn-doubles .mc-sub', 'doublesSub');
    const sCard = document.querySelector('#btn-mp-lobby .mc-title');
    if (sCard) {
      const badge = document.getElementById('menu-friend-badge');
      sCard.childNodes[0].nodeValue = t('socialTitle', l) + ' ';
      if (badge) sCard.appendChild(badge);
    }
    setT('#btn-mp-lobby .mc-sub', 'socialSub');
    setT('#btn-knockout .mc-title', 'koTitle'); setT('#btn-knockout .mc-sub', 'koSub');
    setT('#btn-career .mc-title', 'careerTitle'); setT('#btn-career .mc-sub', 'careerSub');
    setT('#btn-training .mc-title', 'trainTitle'); setT('#btn-training .mc-sub', 'trainSub');
    setT('#btn-tutorial .mc-title', 'tutTitle'); setT('#btn-tutorial .mc-sub', 'tutSub');
    const invTitle = document.querySelector('#btn-inventory .mc-title');
    if (invTitle) invTitle.textContent = l === 'en' ? 'INVENTORY' : 'TÚI ĐỒ';
    const invSub = document.querySelector('#btn-inventory .mc-sub');
    if (invSub) invSub.textContent = l === 'en' ? 'Owned Rackets & Shoes' : 'Vợt & Giày đã sở hữu';
    setT('#btn-shop .mc-title', 'shopTitle'); setT('#btn-shop .mc-sub', 'shopSub');
    setT('#btn-settings .mc-title', 'settingsTitle');
    setT('#btn-settings-tutorial', 'btnPlayTutorial');
    setT('#tut-welcome-title', 'tutWelcomeTitle');
    setT('#tut-welcome-sub', 'tutWelcomeSub');
    setT('#btn-tut-welcome-start', 'tutWelcomeStart');
    setT('#btn-tut-welcome-skip', 'tutWelcomeSkip');
    setT('#btn-tut-skip', 'tutSkipStep');
    setT('#btn-tut-exit', 'tutExit');
    setT('#tut-done-title', 'tutDoneTitle');
    setT('#tut-done-sub', 'tutDoneSub');
    setT('#btn-tut-done-play', 'tutDonePlay');
    setT('#btn-tut-done-menu', 'tutDoneMenu');

    // Modals
    setT('#diff-title', 'diffTitle');
    setT('.arena-picker-lbl', 'arenaPickLbl');
    for (let i = 0; i < 4; i++) {
      setT(`[data-diff="${i}"] .mc-title`, `diff${i}`);
      setT(`[data-diff="${i}"] .mc-sub`, `diff${i}Sub`);
    }
    setT('#knockout-screen h2', 'koHead'); setT('#btn-ko-play', 'koPlay'); setT('#btn-ko-reset', 'koReset');
    setT('#career-screen h2', 'careerHead');
    setT('#training-screen h2', 'trainHead');
    setT('[data-train="SmashTarget"] .mc-title', 'trSmash'); setT('[data-train="SmashTarget"] .mc-sub', 'trSmashSub');
    setT('[data-train="NetPrecision"] .mc-title', 'trNet'); setT('[data-train="NetPrecision"] .mc-sub', 'trNetSub');
    setT('[data-train="DefenseSurvival"] .mc-title', 'trDef'); setT('[data-train="DefenseSurvival"] .mc-sub', 'trDefSub');
    setT('[data-train="BackhandMastery"] .mc-title', 'trBh'); setT('[data-train="BackhandMastery"] .mc-sub', 'trBhSub');
    setT('#shop-screen h2', 'shopHead');
    setT('#tab-shop-stats', 'shopTabStats');
    setT('#tab-shop-rackets', 'shopTabRackets');
    setT('#tab-shop-shoes', 'shopTabShoes');
    setT('#tab-shop-gacha', 'shopTabGacha');
    setT('#tab-shop-custom', 'shopTabCustom');

    // Multiplayer / Friends modal
    setT('#mp-lobby-screen h2', 'socialHead');
    setT('.mp-lbl', 'myCodeLbl');
    setT('#btn-copy-id', 'copyBtn');
    setT('#btn-save-name', 'saveNameBtn');
    setT('#btn-add-friend', 'addFriendBtn');
    const colTitles = document.querySelectorAll('.mp-col-title');
    if (colTitles[0]) colTitles[0].textContent = t('friendsCol', l);
    if (colTitles[1]) colTitles[1].textContent = t('roomsCol', l);
    setT('#btn-room-1v1', 'room1v1'); setT('#btn-room-coop', 'roomCoop'); setT('#btn-room-2v2', 'room2v2');
    setT('#btn-join-room', 'joinRoomBtn'); setT('#btn-copy-room', 'copyRoomBtn');
    setT('#btn-leave-room', 'leaveRoomBtn'); setT('#btn-room-start', 'startRoomBtn');
    setPh('input-friend-code', 'phFriendCode'); setPh('input-friend-note', 'phFriendNote');
    setPh('input-room-code', 'phRoomCode'); setPh('my-nickname-input', 'phNickname');

    // Settings & Mixer
    setT('#settings-screen h2', 'settingsHead');
    setT('.mixer-title', 'mixerTitle');
    const mRows = document.querySelectorAll('.mixer-row span');
    ['volMaster', 'volHit', 'volCourt', 'volCrowd'].forEach((k, idx) => { if (mRows[idx]) mRows[idx].textContent = t(k, l); });
    document.querySelectorAll('.joy-size-lbl').forEach(el => { el.textContent = t('joySize', l); });
    document.querySelectorAll('.btn-size-lbl').forEach(el => { el.textContent = t('btnSize', l); });
    setT('#btn-test-smash', 'testSmash'); setT('#btn-test-drop', 'testDrop');
    setH('.controls-help', 'controlsHelp');

    // HUD & Action Pad & BWF Speed Box
    const custForHud = Save.customAthlete;
    const p1CodeEl = document.querySelector('.bwf-team.p1 .team-code');
    if (p1CodeEl && !this.isOnlineMatch) {
      p1CodeEl.textContent = custForHud.name
        ? `${custForHud.flag || ''} ${custForHud.name.toUpperCase()}`.trim()
        : `${custForHud.flag || ''} ${t('you', l)}`.trim();
    }
    const oppLbl = document.getElementById('label-opp');
    if (this.isOnlineMatch) {
      this._applyOnlineScoreboardNames?.();
    } else if (oppLbl && (oppLbl.textContent === 'ĐỐI THỦ' || oppLbl.textContent === 'OPP')) {
      oppLbl.textContent = t('opp', l);
    }
    const shLbl = document.querySelectorAll('.micro-meter span')[1];
    if (shLbl && shLbl.firstChild) shLbl.firstChild.nodeValue = t('shuttleLbl', l) + ' ';
    setT('#btn-change-shuttle', 'changeShuttle');
    setT('#bh-indicator', 'bhBadge');
    setT('#bwf-speed-lbl', 'speedLbl');
    const repPill = document.querySelector('.replay-pill');
    if (repPill) repPill.innerHTML = `<span class="rec-dot"></span> ${t('replayPill', l)}`;
    if (this.updateOrientationGate) this.updateOrientationGate();
    setT('#btn-skip-replay', 'skipReplay');
    setT('.circle-btn.jump .c-title', 'btnJump'); setT('.circle-btn.jump .c-sub', 'btnJumpSub');
    setT('.circle-btn.smash .c-title', 'btnSmash'); setT('.circle-btn.smash .c-sub', 'btnSmashSub');
    setT('.circle-btn.clear .c-title', 'btnClear'); setT('.circle-btn.clear .c-sub', 'btnClearSub');
    setT('.circle-btn.drop .c-title', 'btnDrop'); setT('.circle-btn.drop .c-sub', 'btnDropSub');
    this._btnPadStateKey = null;
    if (this.tutorial && this.tutorial.active) this.tutorial.renderBar();

    // Pause & End
    setT('#pause-screen .bwf-badge', 'pauseBadge');
    setT('#pause-screen h1', 'pauseTitle');
    setT('#btn-pause-resume', 'pauseResume'); setT('#btn-pause-restart', 'pauseRestart');
    setT('#btn-pause-shuttle', 'pauseShuttle'); setT('#btn-pause-cam', 'pauseCam'); setT('#btn-pause-menu', 'pauseMenu');
    setT('.pause-more summary', 'pauseMore');
    setT('#btn-replay', 'endReplay'); setT('#btn-next-ko', 'endNext'); setT('#btn-end-menu', 'endMenu');

    this.refreshSettingsUI();
    if (this.social) this.social.renderUI();
    const mc = document.getElementById('menu-coins');
    if (mc) mc.textContent = `${t('coins', l)}: ${Save.coins}`;
    const mr = document.getElementById('menu-rank');
    if (mr) mr.textContent = `${t('rank', l)}: #${Save.worldRank}`;
  }

  refreshSettingsUI() {
    const l = this.lang || getLang();
    const diffNames = l === 'en'
      ? ['CLUB (EASY)', 'NATIONAL (NORMAL)', 'TOP 10 (HARD)', 'BWF LEGEND']
      : ['CÂU LẠC BỘ (DỄ)', 'QUỐC GIA (NORMAL)', 'TOP 10 TG (KHÓ)', 'HUYỀN THOẠI BWF'];
    const bDiff = document.getElementById('btn-toggle-diff');
    if (bDiff) bDiff.textContent = (l === 'en' ? 'DEFAULT AI: ' : 'ĐỘ KHÓ MẶC ĐỊNH: ') + diffNames[this.defaultDifficulty % 4];
    const camNames = ['BWF BROADCAST', 'PURE ACTION', 'HIGH TACTICAL'];
    document.getElementById('btn-toggle-cam').textContent = 'CAMERA: ' + camNames[this.camPreset % 3];
    const aLabel = ARENA_THEMES[this.arenaThemeIdx].label;
    const bArena = document.getElementById('btn-toggle-arena');
    if (bArena) bArena.textContent = (l === 'en' ? 'ARENA: ' : 'SÂN: ') + aLabel;
    const dArena = document.getElementById('btn-diff-arena');
    if (dArena) dArena.textContent = aLabel;
    const repBtn = document.getElementById('btn-toggle-replay');
    if (repBtn) repBtn.textContent = (l === 'en' ? 'POINT REPLAY: ' : 'REPLAY PHA ĂN ĐIỂM: ') + (this.pointReplayEnabled ? t('on', l) : t('off', l));
    const assistText = this.footworkAssist <= 0.05 ? t('assistOff', l) : (this.footworkAssist > 0.80 ? t('assistHigh', l) : t('assistMid', l));
    document.getElementById('btn-toggle-assist').textContent = (l === 'en' ? 'MOVE ASSIST: ' : 'HỖ TRỢ DI CHUYỂN: ') + assistText;
    document.getElementById('btn-toggle-sfx').textContent = (l === 'en' ? 'MASTER AUDIO: ' : 'ÂM THANH TỔNG: ') + (this.sound.enabled ? t('on', l) : t('off', l));
    [['vol-master','vol-master-val','volMaster'],['vol-hit','vol-hit-val','volHit'],['vol-court','vol-court-val','volCourt'],['vol-crowd','vol-crowd-val','volCrowd']].forEach(([id, vid, prop]) => {
      const el = document.getElementById(id), vl = document.getElementById(vid);
      if (el) el.value = Math.round(this.sound[prop] * 100);
      if (vl) vl.textContent = `${Math.round(this.sound[prop] * 100)}%`;
    });
    const hudAssist = document.getElementById('btn-hud-assist');
    if (hudAssist) {
      hudAssist.classList.toggle('assist-on', this.footworkAssist > 0.05);
      hudAssist.textContent = this.footworkAssist <= 0.05 ? 'ASSIST: OFF' : (this.footworkAssist > 0.80 ? 'ASSIST: MAX' : 'ASSIST: ON');
    }
    const pCam = document.getElementById('btn-pause-cam');
    if (pCam) pCam.textContent = `CAM: ${camNames[this.camPreset % 3]}`;
    const pRep = document.getElementById('btn-pause-replay');
    if (pRep) pRep.textContent = `REPLAY: ${this.pointReplayEnabled ? t('on', l) : t('off', l)}`;
    const pAss = document.getElementById('btn-pause-assist');
    if (pAss) pAss.textContent = `ASSIST: ${assistText}`;
    const bCtrl = document.getElementById('btn-toggle-ctrlmode');
    if (bCtrl) bCtrl.textContent = this.easyTouchMode ? t('ctrlModeEasy', l) : t('ctrlModePro', l);
    const pCtrl = document.getElementById('btn-pause-ctrlmode');
    if (pCtrl) pCtrl.textContent = l === 'en' ? (this.easyTouchMode ? 'CTRL: EASY' : 'CTRL: PRO') : (this.easyTouchMode ? 'ĐIỀU KHIỂN: DỄ' : 'ĐIỀU KHIỂN: PRO');
    const bSwap = document.getElementById('btn-toggle-swaphands');
    if (bSwap) bSwap.textContent = this.swapHands ? t('swapHandsOn', l) : t('swapHandsOff', l);
    const bUiK = document.getElementById('btn-toggle-uikind');
    if (bUiK) bUiK.textContent = this.uiKindMode === 'pc' ? t('uiKindPc', l) : (this.uiKindMode === 'touch' ? t('uiKindTouch', l) : t('uiKindAuto', l));
    const bGfx = document.getElementById('btn-toggle-gfx');
    if (bGfx) bGfx.textContent = this.gfxQuality === 'eco' ? t('gfxEco', l) : (this.gfxQuality === 'balanced' ? t('gfxBalanced', l) : t('gfxNative', l));
    const pcMv = document.getElementById('pc-move-lbl');
    if (pcMv) pcMv.textContent = t('pcMoveLbl', l);
    const pSwap = document.getElementById('btn-pause-swaphands');
    if (pSwap) pSwap.textContent = l === 'en' ? (this.swapHands ? 'HAND: LEFT' : 'HAND: RIGHT') : (this.swapHands ? 'TAY: TRÁI' : 'TAY: PHẢI');
    const isFix = (this.joyMode === 'fixed');
    const bJoyM = document.getElementById('btn-toggle-joymode');
    if (bJoyM) bJoyM.textContent = l === 'en' ? (isFix ? 'JOYSTICK: FIXED' : 'JOYSTICK: MOVED') : (isFix ? 'JOYSTICK: CỐ ĐỊNH (FIXED)' : 'JOYSTICK: DI ĐỘNG (MOVED)');
    const pJoyM = document.getElementById('btn-pause-joymode');
    if (pJoyM) pJoyM.textContent = l === 'en' ? (isFix ? 'JOY: FIXED' : 'JOY: MOVED') : (isFix ? 'JOYSTICK: CỐ ĐỊNH' : 'JOYSTICK: DI ĐỘNG');
    const pTut = document.getElementById('btn-pause-tutorial');
    if (pTut) pTut.textContent = l === 'en' ? '🎓 TUTORIAL' : '🎓 HƯỚNG DẪN';
    const pSfx = document.getElementById('btn-pause-sfx');
    if (pSfx) pSfx.textContent = (l === 'en' ? 'AUDIO: ' : 'ÂM THANH: ') + (this.sound.enabled ? t('on', l) : t('off', l));
    this.applyAuthLang();
    this.updateAccountPill();
  }

  // ========================================================================
  // POKÉSURVIVOR-STYLE LOGIN, GOOGLE OAUTH, RECOVERY CODE & CLOUD SAVE SYNC
  // ========================================================================
  bindAuthUI() {
    this.auth = AuthCloud;
    this.authMode = 'login'; // 'login' | 'signup' | 'reset'
    const $ = id => document.getElementById(id);
    const setMsg = (txt, ok = false) => {
      const el = $('auth-msg');
      if (!el) return;
      el.textContent = txt || '';
      el.classList.toggle('ok', !!ok);
    };
    const setBusy = (busy) => {
      ['btn-auth-submit', 'btn-auth-google', 'btn-auth-guest'].forEach(id => {
        const b = $(id);
        if (b) b.disabled = !!busy;
      });
    };
    const switchMode = (mode) => {
      this.authMode = mode;
      setMsg('');
      const tabL = $('tab-auth-login'), tabS = $('tab-auth-signup');
      if (tabL) tabL.classList.toggle('active', mode === 'login');
      if (tabS) tabS.classList.toggle('active', mode === 'signup');
      const tabs = $('auth-tabs');
      if (tabs) tabs.style.display = mode === 'reset' ? 'none' : 'grid';
      const resetWrap = $('auth-fields-reset');
      if (resetWrap) resetWrap.style.display = mode === 'reset' ? '' : 'none';
      const passLbl = $('auth-password')?.closest('.auth-field');
      if (passLbl) passLbl.style.display = mode === 'reset' ? 'none' : '';
      const forgotBtn = $('btn-auth-forgot');
      if (forgotBtn) forgotBtn.style.visibility = 'visible';
      const alt = $('auth-alt-stack');
      if (alt) alt.style.display = mode === 'reset' ? 'none' : '';
      this.applyAuthLang();
    };
    this._switchAuthMode = switchMode;

    if ($('tab-auth-login')) $('tab-auth-login').onclick = () => { this.sound.play('click'); switchMode('login'); };
    if ($('tab-auth-signup')) $('tab-auth-signup').onclick = () => { this.sound.play('click'); switchMode('signup'); };
    if ($('btn-auth-forgot')) $('btn-auth-forgot').onclick = () => {
      this.sound.play('click');
      switchMode(this.authMode === 'reset' ? 'login' : 'reset');
    };
    if ($('btn-auth-lang')) $('btn-auth-lang').onclick = () => { this.sound.play('click'); this.toggleLanguage(); };

    const authErrText = (code) => {
      const en = this.lang === 'en';
      const map = {
        INVALID_USERNAME: en ? 'Name must be 3–16 letters/numbers' : 'Tên cần 3–16 ký tự (chữ/số)',
        INVALID_PASSWORD: en ? 'Password must be 6+ characters' : 'Mật khẩu tối thiểu 6 ký tự',
        USERNAME_TAKEN: en ? 'That name is already taken' : 'Tên tài khoản đã tồn tại',
        INVALID_CREDENTIALS: en ? 'Wrong name or password' : 'Sai tên tài khoản hoặc mật khẩu',
        INVALID_CODE: en ? 'Invalid recovery code' : 'Mã khôi phục không đúng',
        GOOGLE_NOT_ENABLED: en ? 'Google OAuth not enabled in Supabase yet' : 'Google OAuth chưa bật trên Supabase Dashboard',
        OFFLINE: en ? 'Offline — try Guest mode' : 'Mất kết nối — hãy dùng Chơi khách'
      };
      return map[code] || (en ? `Error: ${code}` : `Lỗi: ${code}`);
    };

    const finishLoginUI = (restored = false) => {
      const authEl = $('auth-screen');
      if (authEl) authEl.classList.remove('active');
      document.getElementById('menu-screen')?.classList.add('active');
      if (restored) {
        const l = this.lang || getLang();
        const mc = document.getElementById('menu-coins');
        const mr = document.getElementById('menu-rank');
        if (mc) mc.textContent = `${t('coins', l)}: ${Save.coins}`;
        if (mr) mr.textContent = `${t('rank', l)}: #${Save.worldRank}`;
        this.applyLanguage();
        if (this.isMenuDemo) this.startMenuExhibition();
      }
      this.updateAccountPill();
      this.maybeShowTutorialWelcome();
    };

    if ($('auth-form')) $('auth-form').onsubmit = async (e) => {
      e.preventDefault();
      this.sound.play('click');
      const en = this.lang === 'en';
      const name = ($('auth-username')?.value || '').trim();
      const pass = $('auth-password')?.value || '';
      setBusy(true);
      setMsg(en ? 'Connecting...' : 'Đang kết nối...', true);

      try {
        if (this.authMode === 'login') {
          const res = await AuthCloud.signIn(name, pass);
          if (!res.ok) { setMsg(authErrText(res.error)); return; }
          if (this.social && name && !localStorage.getItem('bp_player_name')) {
            localStorage.setItem('bp_player_name', name.slice(0, 14));
          }
          finishLoginUI(!!res.restored);
          this.showToast(en ? `Signed in as ${res.profile?.displayName || name} ☁` : `Đã đăng nhập: ${res.profile?.displayName || name} ☁`);
        } else if (this.authMode === 'signup') {
          const res = await AuthCloud.signUp(name, pass);
          if (!res.ok) { setMsg(authErrText(res.error)); return; }
          if ($('auth-rec-code')) $('auth-rec-code').textContent = res.recoveryCode || '----';
          $('auth-screen')?.classList.remove('active');
          $('auth-recovery-screen')?.classList.add('active');
          this.updateAccountPill();
        } else {
          const code = ($('auth-recovery-code')?.value || '').trim();
          const newPass = $('auth-new-password')?.value || '';
          const res = await AuthCloud.resetPasswordWithCode(name, code, newPass);
          if (!res.ok) { setMsg(authErrText(res.error)); return; }
          if ($('auth-rec-code')) $('auth-rec-code').textContent = res.recoveryCode || '----';
          $('auth-screen')?.classList.remove('active');
          $('auth-recovery-screen')?.classList.add('active');
          this.updateAccountPill();
        }
      } finally {
        setBusy(false);
      }
    };

    if ($('btn-auth-google')) $('btn-auth-google').onclick = async () => {
      this.sound.play('click');
      setBusy(true);
      const res = await AuthCloud.signInWithGoogle();
      setBusy(false);
      if (!res.ok) {
        if (res.error === 'GOOGLE_NOT_ENABLED') {
          $('google-setup-screen')?.classList.add('active');
        } else {
          setMsg(authErrText(res.error));
          this.showToast(authErrText(res.error));
        }
      }
    };
    if ($('btn-gs-close')) $('btn-gs-close').onclick = () => {
      this.sound.play('click');
      $('google-setup-screen')?.classList.remove('active');
    };
    if ($('btn-gs-close-primary')) $('btn-gs-close-primary').onclick = () => {
      this.sound.play('click');
      $('google-setup-screen')?.classList.remove('active');
    };
    if ($('btn-gs-copy-cb')) $('btn-gs-copy-cb').onclick = () => {
      navigator.clipboard?.writeText('https://beohdqooppgstvijzhmk.supabase.co/auth/v1/callback').catch(() => {});
      this.sound.play('click');
      this.showToast(this.lang === 'en' ? 'Copied Callback URI!' : 'Đã sao chép Callback URI!');
    };
    if ($('btn-gs-copy-site')) $('btn-gs-copy-site').onclick = () => {
      navigator.clipboard?.writeText('https://qhungtr.github.io/badminton-pro-3d/').catch(() => {});
      this.sound.play('click');
      this.showToast(this.lang === 'en' ? 'Copied Site URL!' : 'Đã sao chép URL game!');
    };

    if ($('btn-auth-guest')) $('btn-auth-guest').onclick = () => {
      this.sound.play('click');
      AuthCloud.playAsGuest();
      finishLoginUI(false);
    };

    if ($('btn-auth-rec-copy')) $('btn-auth-rec-copy').onclick = () => {
      const code = ($('auth-rec-code')?.textContent || '').trim();
      navigator.clipboard?.writeText(code).catch(() => {});
      this.sound.play('click');
      this.showToast(this.lang === 'en' ? `Copied: ${code}` : `Đã sao chép: ${code}`);
    };
    if ($('btn-auth-rec-done')) $('btn-auth-rec-done').onclick = () => {
      this.sound.play('click');
      $('auth-recovery-screen')?.classList.remove('active');
      finishLoginUI(false);
    };

    if ($('btn-menu-account')) $('btn-menu-account').onclick = (e) => {
      e.stopPropagation();
      this.sound.play('click');
      this.openAccountModal();
    };
    if ($('btn-acct-sync')) $('btn-acct-sync').onclick = async () => {
      this.sound.play('click');
      const res = await AuthCloud.pushSaveNow();
      this.openAccountModal();
      this.showToast(res.ok
        ? (this.lang === 'en' ? 'Cloud Save synced ✓' : 'Đã đồng bộ Cloud Save ✓')
        : (this.lang === 'en' ? 'Cloud sync failed' : 'Đồng bộ Cloud thất bại'));
    };
    const saveNick = async () => {
      const en = this.lang === 'en';
      const inp = $('acct-nick-input');
      const raw = (inp?.value || '').trim().slice(0, 16);
      if (raw.length < 2) {
        this.showToast(en ? 'Nickname must be 2–16 characters' : 'Tên hiển thị cần 2–16 ký tự');
        inp?.focus();
        return;
      }
      this.sound.play('click');
      // Unified rename across Multiplayer, Custom Athlete, Scoreboard, Account Pill & Cloud Save!
      if (this.social && typeof this.social.setMyName === 'function') this.social.setMyName(raw);
      else localStorage.setItem('bp_player_name', raw);
      Save.setCustomAthlete({ name: raw });
      const res = await AuthCloud.setDisplayName(raw);
      const l = this.lang || getLang();
      const p1CodeEl = document.querySelector('.bwf-team.p1 .team-code');
      if (p1CodeEl && !this.isOnlineMatch) {
        p1CodeEl.textContent = `${Save.customAthlete.flag || ''} ${raw.toUpperCase()}`.trim();
      }
      this.updateAccountPill();
      this.openAccountModal();
      if (this.isMenuDemo) this.startMenuExhibition();
      this.showToast(en
        ? (res.synced ? `Nickname saved & synced: ${raw} ☁` : `Nickname saved: ${raw}`)
        : (res.synced ? `Đã đổi tên & lưu Cloud: ${raw} ☁` : `Đã đổi tên: ${raw}`));
    };
    if ($('btn-acct-save-nick')) $('btn-acct-save-nick').onclick = saveNick;
    if ($('acct-nick-input')) $('acct-nick-input').addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); saveNick(); }
    });
    if ($('btn-acct-open-login')) $('btn-acct-open-login').onclick = () => {
      this.sound.play('click');
      $('account-screen')?.classList.remove('active');
      this._switchAuthMode?.('login');
      $('auth-screen')?.classList.add('active');
    };
    if ($('btn-acct-logout')) $('btn-acct-logout').onclick = async () => {
      this.sound.play('click');
      await AuthCloud.signOut();
      $('account-screen')?.classList.remove('active');
      $('menu-screen')?.classList.remove('active');
      this._switchAuthMode?.('login');
      $('auth-screen')?.classList.add('active');
      this.updateAccountPill();
    };

    AuthCloud.onChange(() => this.updateAccountPill());
    this.applyAuthLang();
    this.updateAccountPill();
  }

  async initAuthGate() {
    const st = await AuthCloud.init();
    this.updateAccountPill();
    if (st.loggedIn) {
      const l = this.lang || getLang();
      const mc = document.getElementById('menu-coins');
      const mr = document.getElementById('menu-rank');
      if (mc) mc.textContent = `${t('coins', l)}: ${Save.coins}`;
      if (mr) mr.textContent = `${t('rank', l)}: #${Save.worldRank}`;
      this.applyLanguage();
      this.maybeShowTutorialWelcome();
    } else if (st.isGuest) {
      this.maybeShowTutorialWelcome();
    } else {
      document.getElementById('menu-screen')?.classList.remove('active');
      this._switchAuthMode?.('login');
      document.getElementById('auth-screen')?.classList.add('active');
    }
  }

  maybeShowTutorialWelcome() {
    const hasProgress = Save.rankPts > 0;
    if (!hasProgress && !localStorage.getItem('bp_tut_done')) {
      const skipW = document.getElementById('btn-tut-welcome-skip');
      if (skipW) skipW.style.display = 'none';
      const wEl = document.getElementById('tutorial-welcome-screen');
      if (wEl) wEl.classList.add('active');
    }
  }

  applyAuthLang() {
    const en = this.lang === 'en';
    const setT = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setT('btn-auth-lang', en ? '🌐 EN' : '🌐 VI');
    setT('auth-tagline', en
      ? 'Realistic 3D badminton · free on PC and mobile'
      : 'Đấu cầu lông 3D chân thực · miễn phí trên máy tính & điện thoại');
    setT('auth-notice', en
      ? 'Official site • Free Cloud Save powered by Supabase'
      : 'Trang chính thức • Đồng bộ Cloud Save qua Supabase miễn phí');
    setT('tab-auth-login', en ? 'Log in' : 'Đăng nhập');
    setT('tab-auth-signup', en ? 'Sign up' : 'Đăng ký');
    setT('lbl-auth-name', en ? 'Name' : 'Tên tài khoản');
    setT('lbl-auth-pass', en ? 'Password' : 'Mật khẩu');
    setT('lbl-auth-code', en ? 'Recovery code' : 'Mã khôi phục');
    setT('lbl-auth-newpass', en ? 'New password' : 'Mật khẩu mới');
    const nameInp = document.getElementById('auth-username');
    if (nameInp) nameInp.placeholder = en ? 'e.g. hungpro' : 'vd: hungpro';
    const passInp = document.getElementById('auth-password');
    if (passInp) passInp.placeholder = en ? 'Min 6 characters' : 'Tối thiểu 6 ký tự';
    const newPassInp = document.getElementById('auth-new-password');
    if (newPassInp) newPassInp.placeholder = en ? 'Min 6 characters' : 'Tối thiểu 6 ký tự';
    const m = this.authMode || 'login';
    setT('btn-auth-forgot', m === 'reset'
      ? (en ? '← Back to Log in' : '← Quay lại Đăng nhập')
      : (en ? 'Forgot your password?' : 'Quên mật khẩu?'));
    setT('btn-auth-submit', m === 'signup'
      ? (en ? 'Sign up' : 'Đăng ký')
      : (m === 'reset' ? (en ? 'Reset password' : 'Đặt lại mật khẩu')
        : (en ? 'Log in' : 'Đăng nhập')));
    setT('gs-title', en ? 'GOOGLE OAUTH NOT ENABLED YET' : 'CHƯA BẬT GOOGLE TRÊN SUPABASE');
    setT('gs-sub', en
      ? 'Google Sign-In is 100% wired in code. Paste Client ID / Secret once in Supabase:'
      : 'Nút Đăng nhập bằng Google đã sẵn sàng 100% trong code. Chủ server chỉ cần dán Client ID / Secret 1 lần:');
    setT('btn-gs-close-primary', en ? 'Got it' : 'Đã hiểu');
    setT('btn-gs-close', en ? '← Close' : '← Đóng');
    setT('lbl-auth-google', en ? 'Sign in with Google' : 'Đăng nhập bằng Google');
    setT('btn-auth-guest', en ? 'Play as guest' : 'Chơi với tư cách Khách');
    setT('auth-foot', en
      ? 'Your game is saved in the cloud: log in from any device. Guest progress stays local on this device.'
      : 'Tiến trình được lưu lên đám mây: đăng nhập ở mọi máy hoặc điện thoại. Khách chỉ lưu tạm trên thiết bị này.');
    setT('auth-rec-title', en ? 'SAVE YOUR RECOVERY CODE' : 'LƯU MÃ KHÔI PHỤC MẬT KHẨU');
    setT('auth-rec-sub', en
      ? 'Write this down to reset your password anytime (shown once):'
      : 'Ghi lại mã này để lấy lại tài khoản nếu quên mật khẩu (chỉ hiện 1 lần):');
    setT('btn-auth-rec-copy', en ? '📋 Copy code' : '📋 Sao chép mã');
    setT('btn-auth-rec-done', en ? '▶ Enter game' : '▶ Vào game');
    setT('acct-modal-title', en ? 'ACCOUNT & CLOUD' : 'TÀI KHOẢN & CLOUD');
    setT('lbl-acct-nick', en ? 'NICKNAME (MULTIPLAYER & SCOREBOARD)' : 'TÊN HIỂN THỊ (MULTIPLAYER & BẢNG ĐIỂM)');
    setT('btn-acct-save-nick', en ? 'SAVE' : 'LƯU');
    const nkInp = document.getElementById('acct-nick-input');
    if (nkInp) nkInp.placeholder = en ? 'Enter nickname...' : 'Nhập nickname...';
    setT('btn-acct-sync', en ? '☁ SYNC CLOUD NOW' : '☁ ĐỒNG BỘ CLOUD NGAY');
    setT('btn-acct-open-login', en ? 'LOG IN / SIGN UP' : 'ĐĂNG NHẬP / ĐĂNG KÝ');
    setT('btn-acct-logout', en ? 'SIGN OUT' : 'ĐĂNG XUẤT');
  }

  updateAccountPill() {
    const lbl = document.getElementById('acct-pill-lbl');
    const dot = document.getElementById('acct-dot');
    if (!lbl || !dot) return;
    const st = AuthCloud.getStatus();
    const en = this.lang === 'en';
    dot.className = 'acct-dot';
    if (st.loggedIn) {
      lbl.textContent = (st.displayName || st.username || 'PRO').slice(0, 12);
      dot.classList.add(st.syncState === 'syncing' ? 'syncing' : (st.syncState === 'error' ? 'error' : 'synced'));
    } else if (st.isGuest) {
      lbl.textContent = en ? 'GUEST' : 'KHÁCH';
      dot.classList.add('guest');
    } else {
      lbl.textContent = en ? 'LOG IN' : 'ĐĂNG NHẬP';
    }
  }

  openAccountModal() {
    const st = AuthCloud.getStatus();
    const en = this.lang === 'en';
    const box = document.getElementById('acct-summary');
    const btnSync = document.getElementById('btn-acct-sync');
    const btnLogin = document.getElementById('btn-acct-open-login');
    const btnOut = document.getElementById('btn-acct-logout');
    if (box) {
      if (st.loggedIn) {
        const syncLbl = st.syncState === 'syncing'
          ? (en ? 'Syncing...' : 'Đang đồng bộ...')
          : (st.syncState === 'error' ? (en ? 'Sync error' : 'Lỗi đồng bộ') : (en ? 'Cloud synced ✓' : 'Đã lưu Cloud ✓'));
        const tStr = st.lastSyncAt ? new Date(st.lastSyncAt).toLocaleTimeString() : '—';
        box.innerHTML = `
          <div><b>${en ? 'Account' : 'Tài khoản'}:</b> ${st.displayName || st.username} (@${st.username})</div>
          <div><b>${en ? 'Status' : 'Trạng thái'}:</b> ${syncLbl} (${tStr})</div>
          <div><b>${en ? 'Coins / Rank' : 'Xu / Hạng'}:</b> ${Save.coins.toLocaleString()} • #${Save.worldRank}</div>
        `;
      } else {
        box.innerHTML = en
          ? `<div><b>Mode:</b> Guest (Local device only)</div><div><b>Coins / Rank:</b> ${Save.coins.toLocaleString()} • #${Save.worldRank}</div><div style="margin-top:6px;color:#ffd65a;">Sign in to save your rackets, shoes &amp; rank to the cloud!</div>`
          : `<div><b>Chế độ:</b> Khách (chỉ lưu trên máy này)</div><div><b>Xu / Hạng:</b> ${Save.coins.toLocaleString()} • #${Save.worldRank}</div><div style="margin-top:6px;color:#ffd65a;">Đăng nhập để lưu vợt, giày &amp; hạng lên đám mây!</div>`;
      }
    }
    if (btnSync) btnSync.style.display = st.loggedIn ? '' : 'none';
    if (btnLogin) btnLogin.style.display = st.loggedIn ? 'none' : '';
    if (btnOut) btnOut.style.display = st.loggedIn ? '' : 'none';
    const nkInp = document.getElementById('acct-nick-input');
    if (nkInp && document.activeElement !== nkInp) {
      nkInp.value = (Save.customAthlete.name || st.displayName || (this.social && this.social.myName) || '').slice(0, 16);
    }
    this.applyAuthLang();
    document.getElementById('account-screen')?.classList.add('active');
  }

  updateActionPadState(canHitNow, isHighLob) {
    const l = this.lang || getLang();
    const isServe = !!this.waitingPlayerServe && !this.umpireToss;
    const localA = (this.isOnlineMatch && !this.onlineIsHost) ? (this._getActorBySlot(this.onlineSlot) || this.human) : this.human;
    const isAir = !isServe && !!(localA && (localA.isJumping || localA.verticalY > 0.14));
    if (!this._padBtns) {
      this._padBtns = {
        jump:  document.querySelector('.circle-btn.jump'),
        smash: document.querySelector('.circle-btn.smash'),
        clear: document.querySelector('.circle-btn.clear'),
        drop:  document.querySelector('.circle-btn.drop')
      };
      this._pcBtns = {
        jump:  document.querySelector('.pc-key.jump'),
        clear: document.querySelector('.pc-key.clear'),
        drop:  document.querySelector('.pc-key.drop'),
        smash: document.querySelector('.pc-key.smash')
      };
    }
    const stateKey = `${l}_${isServe ? 'S' : (isAir ? 'A' : 'G')}`;
    if (this._btnPadStateKey !== stateKey) {
      this._btnPadStateKey = stateKey;
      const setLbl = (el, tk, sk) => {
        if (!el) return;
        const tEl = el.querySelector('.c-title');
        const sEl = el.querySelector('.c-sub');
        if (tEl) tEl.textContent = t(tk, l);
        if (sEl && sk) sEl.textContent = t(sk, l);
        el.classList.toggle('serve-mode', isServe);
      };
      const setPc = (el, tk) => {
        if (!el) return;
        const tEl = el.querySelector('.pk-title');
        if (tEl) tEl.textContent = t(tk, l);
        el.classList.toggle('serve-mode', isServe);
      };
      if (isServe) {
        setLbl(this._padBtns.jump,  'srvAimHold', 'srvAimHoldSub');
        setLbl(this._padBtns.smash, 'srvFlick', 'srvFlickSub');
        setLbl(this._padBtns.clear, 'srvHigh', 'srvHighSub');
        setLbl(this._padBtns.drop,  'srvShort', 'srvShortSub');
        setPc(this._pcBtns.jump,  'srvAimHold');
        setPc(this._pcBtns.clear, 'srvHigh');
        setPc(this._pcBtns.drop,  'srvShort');
        setPc(this._pcBtns.smash, 'srvFlick');
      } else if (isAir) {
        setLbl(this._padBtns.jump,  'airJump',  'btnJumpSub');
        setLbl(this._padBtns.smash, 'airSmash', 'btnJumpSub');
        setLbl(this._padBtns.clear, 'airClear', 'btnJumpSub');
        setLbl(this._padBtns.drop,  'airDrop',  'btnJumpSub');
        setPc(this._pcBtns.jump,  'airJump');
        setPc(this._pcBtns.clear, 'airClear');
        setPc(this._pcBtns.drop,  'airDrop');
        setPc(this._pcBtns.smash, 'airSmash');
      } else {
        setLbl(this._padBtns.jump,  'btnJump',  'btnJumpSub');
        setLbl(this._padBtns.smash, 'btnSmash', 'btnSmashSub');
        setLbl(this._padBtns.clear, 'btnClear', 'btnClearSub');
        setLbl(this._padBtns.drop,  'btnDrop',  'btnDropSub');
        setPc(this._pcBtns.jump,  'pcJump');
        setPc(this._pcBtns.clear, 'pcClearCtx');
        setPc(this._pcBtns.drop,  'pcDropCtx');
        setPc(this._pcBtns.smash, 'pcSmashCtx');
      }
    }
    const { jump, smash, clear, drop } = this._padBtns;
    const ready = !isServe && canHitNow;
    if (jump)  { jump.classList.toggle('smash-hot', ready && isHighLob && !isAir); jump.classList.toggle('air-ready', isAir); }
    if (smash) { smash.classList.toggle('hit-ready', ready && !isHighLob && !isAir); smash.classList.toggle('smash-hot', ready && isHighLob && !isAir); smash.classList.toggle('air-ready', isAir); }
    if (clear) { clear.classList.toggle('hit-ready', ready && !isAir); clear.classList.toggle('air-ready', isAir); }
    if (drop)  { drop.classList.toggle('hit-ready', ready && !isAir); drop.classList.toggle('air-ready', isAir); }
    if (this._pcBtns) {
      const { jump: pj, clear: pc, drop: pd, smash: ps } = this._pcBtns;
      if (pj) { pj.classList.toggle('smash-hot', ready && isHighLob && !isAir); pj.classList.toggle('air-ready', isAir); }
      if (pc) { pc.classList.toggle('hit-ready', ready && !isAir); pc.classList.toggle('air-ready', isAir); }
      if (pd) { pd.classList.toggle('hit-ready', ready && !isAir); pd.classList.toggle('air-ready', isAir); }
      if (ps) { ps.classList.toggle('hit-ready', ready && !isHighLob && !isAir); ps.classList.toggle('smash-hot', ready && isHighLob && !isAir); ps.classList.toggle('air-ready', isAir); }
    }
  }

  initKnockout() {
    this.koBracket = {
      round: 0,
      finished: false,
      opps: ['Minh Anh (Hạt giống #8)', 'Kunlavut S. (Bán kết)', 'Viktor A. (Chung kết BWF Cup)']
    };
  }

  renderKnockout() {
    const b = this.koBracket;
    const view = document.getElementById('bracket-view');
    const en = (this.lang === 'en');
    const rNames = en ? ['QUARTER-FINAL (QF)', 'SEMI-FINAL (SF)', 'GRAND FINAL'] : ['TỨ KẾT (QF)', 'BÁN KẾT (SF)', 'CHUNG KẾT (FINAL)'];
    view.innerHTML = rNames.map((rn, idx) => {
      const cls = idx < b.round ? 'won-slot' : (idx === b.round ? 'player-slot' : '');
      const status = idx < b.round ? (en ? '✔ WON' : '✔ ĐÃ THẮNG')
        : (idx === b.round ? (b.finished ? (en ? '🏆 CHAMPION!' : '🏆 VÔ ĐỊCH!') : (en ? '▶ CURRENT MATCH' : '▶ TRẬN HIỆN TẠI'))
        : (en ? 'Awaiting prev round' : 'Chờ vòng trước'));
      return `<div class="bracket-col"><h3>${rn}</h3>
        <div class="match-slot ${cls}"><b>${en ? 'YOU' : 'BẠN'}</b> vs <b>${b.opps[idx]}</b><br/><small>${status}</small></div>
      </div>`;
    }).join('');
    document.getElementById('btn-ko-play').textContent = b.finished ? (en ? 'NEW TOURNAMENT' : 'CHƠI GIẢI MỚI') : `${en ? 'PLAY' : 'ĐẤU'} ${rNames[b.round]}`;
  }

  // LIVE ANIMATED 3D STADIUM EXHIBITION RALLY ON THE MAIN MENU!
  startMenuExhibition() {
    this.isMenuDemo = true;
    this.isMatchOver = false;
    this.waitingPlayerServe = false;
    this.aimReticle.visible = false;
    this.impactMarker.visible = false;
    this.trainingRing.visible = false;

    this.athletes.forEach(a => {
      if (a.disposeCustomResources) a.disposeCustomResources();
      this.scene.remove(a.root);
    });
    this.athletes = [];
    if (this.renderer && this.renderer.renderLists) this.renderer.renderLists.dispose();

    const demoAttrs = { moveSpeed: 4.5, smashPower: 1.05, netPrecision: 1.15, staminaRecovery: 1.15, maxStamina: 120 };
    const cust = Save.customAthlete;
    const pKey = ATHLETE_KEYS[(cust.baseIdx ?? Save.athleteIdx) % 4];
    const oppKey = pKey === 'Athlete_Male_Blue' ? 'Athlete_Male_Red' : 'Athlete_Male_Blue';
    const a1 = new AthleteActor(this.assets[pKey], this.assets.racket.scene, -1, false, demoAttrs);
    a1.modelKey = pKey;
    a1.applyCustomAppearance(cust);
    a1.applyRacketVisual(RACKET_TIERS[Save.racketTier]);
    a1.applyShoeVisual(SHOE_TIERS[Save.shoeTier]);
    const a2 = new AthleteActor(this.assets[oppKey], this.assets.racket.scene, 1, false, demoAttrs);
    a2.modelKey = oppKey;
    a2.applyShoeVisual(SHOE_TIERS.find(s => s.id === 'yx_pc65z3_nv') || SHOE_TIERS[1]);
    a1.primaryOpp = a2;
    a2.primaryOpp = a1;
    a1.resetPos(-0.8, -3.5);
    a2.resetPos(0.8, 3.5);
    this.athletes.push(a1, a2);
    this.scene.add(a1.root, a2.root);
    this.human = null;
    this.opp1 = a2;
    this.launchMenuDemoServe();
  }

  launchMenuDemoServe() {
    if (!this.isMenuDemo || this.athletes.length < 2) return;
    this.athletes[0].resetPos(-0.6, -2.8);
    this.athletes[1].resetPos(0.6, 3.4);
    this.isRallyActive = true;
    this.isServeShotInFlight = false;
    this.shuttleWear = 100;
    const start = new THREE.Vector3(-0.6, 1.35, -2.35);
    const target = new THREE.Vector3(0.95, 0, 5.2);
    this.launchShuttle(start, target, -1, 'Clear', this.athletes[0], false, 1.0);
    this.athletes[0].playAnim('ServeHigh', 0.08, 1.15);
  }

  showMenu() {
    this.isPaused = false;
    this.isOnlineMatch = false;
    this.stopCustomPreview();
    if (this.tutorial && this.tutorial.active) this.tutorial.stop(false);
    this.pendingImpacts = [];
    const pb = document.getElementById('hud-ping-badge');
    if (pb) pb.style.display = 'none';
    document.querySelectorAll('.overlay').forEach(el => el.classList.remove('active'));
    document.getElementById('hud-screen').classList.remove('active');
    document.getElementById('menu-screen').classList.add('active');
    const l = this.lang || getLang();
    document.getElementById('menu-coins').textContent = `${t('coins', l)}: ${Save.coins}`;
    document.getElementById('menu-rank').textContent = `${t('rank', l)}: #${Save.worldRank}`;
    this.applyLanguage();
    this.startMenuExhibition();
  }

  renderCareer() {
    const en = (this.lang === 'en');
    const c = Save.career;
    const body = document.getElementById('career-body');
    const hud = document.getElementById('career-hud');
    const tabsBar = document.getElementById('career-tabs');
    if (!body) return;
    const esc = s => String(s || '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

    const tEl = document.getElementById('career-modal-title');
    const sEl = document.getElementById('career-modal-sub');

    // === PHASE 0: NEW CAREER ROOKIE CREATOR (EA FC 26 Origin + Archetype + Low Starting OVR ~54-57!) ===
    if (!c.created) {
      if (tabsBar) tabsBar.style.display = 'none';
      if (hud) hud.style.display = 'none';
      if (tEl) tEl.textContent = en ? '🌟 CREATE YOUR CAREER ROOKIE' : '🌟 TẠO TÂN BINH SỰ NGHIỆP BWF';
      if (sEl) sEl.textContent = en ? 'Start low (~54-57 OVR, Rank #180) and climb the real 52-week BWF World Tour!' : 'Bắt đầu từ tân binh (OVR ~54–57, Hạng #180) & leo lên đỉnh BWF World Tour 52 tuần!';
      if (!this._rookieDraft) {
        this._rookieDraft = {
          name: Save.customAthlete.name || '',
          flag: Save.customAthlete.flag || '🇻🇳',
          dominantHand: Save.customAthlete.dominantHand || 'R',
          originId: 'academy',
          archetypeId: 'all_rounder'
        };
      }
      const d = this._rookieDraft;
      const preview = createRookieCareer(d);
      const ovr = calcOVR(preview.stats);
      body.innerHTML = `
        <div class="career-rookie-box">
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <input type="text" id="rk-name" class="mp-input" style="flex:1 1 180px;" maxlength="14" value="${esc(d.name)}" placeholder="${en ? 'Athlete name...' : 'Nhập tên VĐV tân binh...'}" />
            <button type="button" class="btn-mini ${d.dominantHand === 'R' ? 'cyan' : 'dark'}" data-rk-hand="R">👉 ${en ? 'Right' : 'Phải'}</button>
            <button type="button" class="btn-mini ${d.dominantHand === 'L' ? 'cyan' : 'dark'}" data-rk-hand="L">👈 ${en ? 'Left' : 'Trái'}</button>
            <button type="button" class="btn-mini amber" id="btn-rk-open-3d">🎨 ${en ? '3D Look' : 'Sửa 3D'}</button>
          </div>
          <div class="chip-row">
            ${CUSTOM_FLAGS.map(fl => `<button type="button" class="chip-btn ${d.flag === fl ? 'active' : ''}" data-rk-flag="${fl}">${fl}</button>`).join('')}
          </div>
          <div class="ca-lbl">${en ? '1. ORIGIN STORY (EA FC 26 STYLE)' : '1. XUẤT THÂN TÂN BINH (KIỂU EA FC 26)'}</div>
          <div class="career-origin-grid">
            ${ORIGIN_STORIES.map(o => `
              <button type="button" class="career-pick-card ${d.originId === o.id ? 'active' : ''}" data-rk-origin="${o.id}">
                <div style="font-weight:800;font-size:12px;">${o.icon} ${en ? o.nameEn : o.nameVi}</div>
                <div class="ctc-meta">${en ? o.descEn : o.descVi}</div>
              </button>
            `).join('')}
          </div>
          <div class="ca-lbl">${en ? '2. PLAYSTYLE ARCHETYPE' : '2. LỐI CHƠI / ARCHETYPE'}</div>
          <div class="career-arch-grid">
            ${CAREER_ARCHETYPES.map(a => `
              <button type="button" class="career-pick-card ${d.archetypeId === a.id ? 'active' : ''}" data-rk-arch="${a.id}">
                <div style="font-weight:800;font-size:12px;">${a.icon} ${en ? a.nameEn : a.nameVi}</div>
                <div class="ctc-meta">${en ? a.descEn : a.descVi}</div>
              </button>
            `).join('')}
          </div>
          <div class="career-ovr-card">
            <div class="career-ovr-badge">
              <span class="career-ovr-num">${ovr}</span>
              <span class="career-ovr-lbl">OVR</span>
            </div>
            <div class="career-attr-grid">
              <div class="career-attr-item">SMASH: <b style="color:#ff7b54;">${preview.stats.smash}</b></div>
              <div class="career-attr-item">SPEED: <b style="color:#38bdf8;">${preview.stats.speed}</b></div>
              <div class="career-attr-item">NET: <b style="color:#35f5c6;">${preview.stats.net}</b></div>
              <div class="career-attr-item">STAMINA: <b style="color:#ffd65a;">${preview.stats.stamina}</b></div>
            </div>
          </div>
          <button type="button" class="btn primary full-span" id="btn-rk-start">▶ ${en ? `START CAREER (${ovr} OVR • #180)` : `BẮT ĐẦU SỰ NGHIỆP (OVR ${ovr} • HẠNG #180)`}</button>
        </div>
      `;
      body.querySelector('#rk-name').oninput = (e) => { d.name = e.target.value; };
      body.querySelectorAll('[data-rk-hand]').forEach(b => b.onclick = () => { d.dominantHand = b.dataset.rkHand; this.renderCareer(); });
      body.querySelectorAll('[data-rk-flag]').forEach(b => b.onclick = () => { d.flag = b.dataset.rkFlag; this.renderCareer(); });
      body.querySelectorAll('[data-rk-origin]').forEach(b => b.onclick = () => { d.originId = b.dataset.rkOrigin; this.renderCareer(); });
      body.querySelectorAll('[data-rk-arch]').forEach(b => b.onclick = () => { d.archetypeId = b.dataset.rkArch; this.renderCareer(); });
      body.querySelector('#btn-rk-open-3d').onclick = () => {
        Save.setCustomAthlete({ name: d.name.trim(), flag: d.flag, dominantHand: d.dominantHand });
        this.activeShopTab = 'custom';
        document.querySelectorAll('[data-shop-tab]').forEach(x => x.classList.toggle('active', x.dataset.shopTab === 'custom'));
        document.querySelectorAll('.shop-pane').forEach(p => p.classList.toggle('active', p.id === 'shop-pane-custom'));
        this.renderShop();
        document.querySelectorAll('.overlay').forEach(o => o.classList.remove('active'));
        document.getElementById('shop-screen')?.classList.add('active');
        requestAnimationFrame(() => this.syncCustomPreview());
      };
      body.querySelector('#btn-rk-start').onclick = () => {
        d.name = (body.querySelector('#rk-name')?.value || '').trim().slice(0, 14) || (en ? 'Rookie' : 'Tân Binh');
        Save.setCustomAthlete({ name: d.name, flag: d.flag, dominantHand: d.dominantHand, archetype: d.archetypeId });
        const fresh = createRookieCareer(d);
        localStorage.setItem('bp_career_v2', JSON.stringify(fresh));
        AuthCloud.scheduleSync();
        this.sound.play('win');
        this._careerTab = 'calendar';
        this.showToast(en ? `🌟 Welcome to BWF Tour! ${d.name} (${calcOVR(fresh.stats)} OVR • #180)` : `🌟 Chào mừng ${d.name} gia nhập BWF Tour! (OVR ${calcOVR(fresh.stats)} • Hạng #180)`);
        this.renderCareer();
        body.scrollTop = 0;
      };
      return;
    }

    // === MAIN 5-TAB BWF WORLD TOUR CAREER HUB ===
    if (tabsBar) tabsBar.style.display = 'flex';
    if (hud) hud.style.display = 'grid';
    const tab = this._careerTab || 'calendar';
    document.querySelectorAll('#career-tabs [data-ctab]').forEach(el => {
      el.classList.toggle('active', el.dataset.ctab === tab);
    });
    const ovr = calcOVR(c.stats);
    const wRank = calcWorldRankFromPts(c.rp || 0);
    if (tEl) tEl.textContent = en ? `🌍 BWF CAREER • ${c.flag} ${c.name.toUpperCase()}` : `🌍 SỰ NGHIỆP BWF • ${c.flag} ${c.name.toUpperCase()}`;
    if (sEl) sEl.textContent = en ? `Week ${c.week}/52 • Season ${c.season} • Age ${c.age} • OVR ${ovr}` : `Tuần ${c.week}/52 • Mùa ${c.season} • Tuổi ${c.age} • OVR ${ovr}`;
    const cTabLbl = (id, v) => { const x = document.getElementById(id); if (x) x.textContent = v; };
    cTabLbl('ctab-calendar', en ? '📅 CALENDAR' : '📅 LỊCH & GIẢI');
    cTabLbl('ctab-draw', en ? '🏆 DRAW / GROUP' : '🏆 BẢNG / NHÁNH');
    cTabLbl('ctab-training', en ? '🎯 TRAINING' : '🎯 TẬP LUYỆN');
    cTabLbl('ctab-profile', en ? '📊 OVR & GOALS' : '📊 HỒ SƠ & OVR');
    cTabLbl('ctab-ranking', en ? '🌍 RANKING' : '🌍 BXH BWF');

    const eColor = c.energy >= 55 ? '#10b981' : (c.energy >= 25 ? '#f59e0b' : '#ef4444');
    const fColor = c.form >= 70 ? '#38bdf8' : (c.form >= 40 ? '#a78bfa' : '#f87171');
    if (hud) {
      hud.innerHTML = `
        <div class="career-stat-box">
          <span class="csb-lbl">${en ? 'WORLD RANK / OVR' : 'HẠNG BWF / OVR'}</span>
          <span class="csb-val gold">#${wRank} • ${ovr}</span>
          <span class="csb-lbl">${(c.rp || 0).toLocaleString()} RP</span>
        </div>
        <div class="career-stat-box">
          <span class="csb-lbl">⚡ ${en ? 'ENERGY' : 'THỂ LỰC'} (${c.energy}%)</span>
          <div class="career-bar-track"><div class="career-bar-fill" style="width:${c.energy}%;background:${eColor};"></div></div>
          <span class="csb-lbl">${c.energy < 25 ? (en ? 'Low — Rest!' : 'Mệt — Hãy nghỉ!') : (en ? 'Match -18 • Drill -20' : 'Đấu -18 • Tập -20')}</span>
        </div>
        <div class="career-stat-box">
          <span class="csb-lbl">🔥 ${en ? 'FORM' : 'PHONG ĐỘ'} (${c.form}%)</span>
          <div class="career-bar-track"><div class="career-bar-fill" style="width:${c.form}%;background:${fColor};"></div></div>
          <span class="csb-lbl">${c.form >= 75 ? '+15% RP/XP' : (c.form >= 50 ? '100%' : '-10%')}</span>
        </div>
        <div class="career-stat-box">
          <span class="csb-lbl">${en ? 'RECORD / TITLES' : 'THÀNH TÍCH / CÚP'}</span>
          <span class="csb-val mint">${c.wins}W - ${c.losses}L</span>
          <span class="csb-lbl">🏆 ${c.trophies.length}/${BWF_CALENDAR.length} ${en ? 'titles' : 'cúp'}</span>
        </div>
      `;
    }

    body.innerHTML = '';
    body.scrollTop = 0;
    const activeInfo = getActiveMatchInfo(c);

    // === TAB 1: 52-WEEK BWF WORLD TOUR CALENDAR ===
    if (tab === 'calendar') {
      if (activeInfo && !c.activeTour.eliminated && !c.activeTour.champion) {
        const rl = ROUND_LABELS[activeInfo.rCode] || { vi: activeInfo.rCode, en: activeInfo.rCode };
        const bn = document.createElement('div');
        bn.className = 'career-active-banner';
        bn.innerHTML = `
          <div>
            <div style="font-size:10px;font-weight:800;color:#35f5c6;">🔥 ${en ? 'ACTIVE TOURNAMENT' : 'GIẢI ĐANG THI ĐẤU'} • ${activeInfo.tour.tier}</div>
            <div style="font-size:15px;font-weight:900;color:#fff;">${esc(activeInfo.tour.name)} — ${en ? rl.en : rl.vi}</div>
            <div class="ctc-meta">vs <b>${activeInfo.opp.flag} ${esc(activeInfo.opp.name)}</b> (OVR ${activeInfo.opp.ovr})</div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn primary small-btn" id="btn-c-play-active">▶ ${en ? 'PLAY MATCH (-18⚡)' : 'ĐẤU NGAY (-18⚡)'}</button>
            <button type="button" class="btn blue small-btn" id="btn-c-view-draw">🏆 ${en ? 'VIEW DRAW' : 'XEM BẢNG'}</button>
          </div>
        `;
        bn.querySelector('#btn-c-play-active').onclick = () => {
          this.sound.play('click');
          Save.setCareer({ energy: Math.max(0, Save.career.energy - 18) });
          this.startMatch('Career', activeInfo.opp.diff, activeInfo.tour.arenaIdx);
        };
        bn.querySelector('#btn-c-view-draw').onclick = () => { this._careerTab = 'draw'; this.renderCareer(); };
        body.appendChild(bn);
      }

      const grid = document.createElement('div');
      grid.className = 'career-tour-grid';
      BWF_CALENDAR.forEach((tr) => {
        const won = c.trophies.includes(tr.id);
        const isActive = c.activeTour && c.activeTour.tourId === tr.id && !c.activeTour.eliminated && !c.activeTour.champion;
        const canEnter = wRank <= tr.reqRank;
        const fmtLbl = tr.format === 'GROUP_KO'
          ? (en ? '2 Groups×4 → SF → F' : 'Vòng bảng 2×4 → BK → CK')
          : `${tr.rounds.join(' → ')}`;
        const card = document.createElement('div');
        card.className = 'career-tour-card' + (won ? ' won' : '') + (!canEnter ? ' locked' : '');
        card.innerHTML = `
          <div class="ctc-top">
            <span class="ctc-tier">${tr.tier} • ${en ? 'WK' : 'T'}${tr.week}</span>
            <span class="ctc-trophy">${won ? (en ? '🏆 WON' : '🏆 VÔ ĐỊCH') : (isActive ? '🔥 LIVE' : (canEnter ? `TOP ${tr.reqRank}` : `🔒 TOP ${tr.reqRank}`))}</span>
          </div>
          <div class="ctc-name">${esc(tr.name)}</div>
          <div class="ctc-meta">${fmtLbl} • +${tr.coinsChampion.toLocaleString()} ${en ? 'Coins' : 'Xu'} • +${tr.ptsChampion} RP</div>
          <div class="ctc-actions">
            <button type="button" class="btn ${isActive ? 'gold-btn' : (canEnter ? 'primary' : 'dark')} small-btn full-span" ${!canEnter ? 'disabled' : ''}>
              ${!canEnter ? (en ? `🔒 Need Rank #${tr.reqRank}` : `🔒 Cần Hạng #${tr.reqRank}`) : (isActive ? (en ? '▶ CONTINUE MATCH' : '▶ TIẾP TỤC VÒNG ĐẤU') : (en ? '📝 ENTER TOURNAMENT' : '📝 ĐĂNG KÝ THI ĐẤU'))}
            </button>
          </div>
        `;
        const playBtn = card.querySelector('button');
        if (playBtn && canEnter) {
          playBtn.onclick = () => {
            this.sound.play('click');
            if (!isActive) {
              const draw = createTournamentDraw(tr, c.name, c.flag);
              Save.setCareer({ activeTour: draw, week: Math.max(c.week, tr.week) });
            }
            this._careerTab = 'draw';
            this.renderCareer();
          };
        }
        grid.appendChild(card);
      });
      body.appendChild(grid);
      return;
    }

    // === TAB 2: LIVE KNOCKOUT DRAW OR WT FINALS GROUP STAGE TABLE ===
    if (tab === 'draw') {
      if (!activeInfo) {
        body.innerHTML = `<div class="empty-friends">${en ? 'Enter a tournament from the Calendar tab to view its draw or group stage!' : 'Hãy đăng ký 1 giải trong tab LỊCH & GIẢI để xem Vòng bảng / Nhánh đấu!'}</div>`;
        return;
      }
      const at = c.activeTour;
      const tr = activeInfo.tour;
      const head = document.createElement('div');
      head.className = 'career-active-banner';
      const rl = ROUND_LABELS[activeInfo.rCode] || { vi: activeInfo.rCode, en: activeInfo.rCode };
      head.innerHTML = `
        <div>
          <div style="font-size:10px;font-weight:800;color:#ffd65a;">${tr.tier} • ${tr.format === 'GROUP_KO' ? (en ? 'GROUP STAGE + KNOCKOUT' : 'VÒNG BẢNG 2×4 + KNOCKOUT') : (en ? 'SINGLE-ELIMINATION DRAW' : 'LOẠI TRỰC TIẾP')}</div>
          <div style="font-size:15px;font-weight:900;color:#fff;">${esc(tr.name)}</div>
          <div class="ctc-meta">${at.champion ? (en ? '🏆 CHAMPION!' : '🏆 ĐÃ VÔ ĐỊCH!') : (at.eliminated ? (en ? 'Eliminated' : 'Đã dừng bước') : `${en ? rl.en : rl.vi} vs ${activeInfo.opp.flag} ${esc(activeInfo.opp.name)} (OVR ${activeInfo.opp.ovr})`)}</div>
        </div>
        ${!at.champion && !at.eliminated ? `<button type="button" class="btn primary small-btn" id="btn-draw-play">▶ ${en ? 'PLAY MATCH (-18⚡)' : 'VÀO TRẬN (-18⚡)'}</button>` : `<button type="button" class="btn dark small-btn" id="btn-draw-back">${en ? '📅 CALENDAR' : '📅 VỀ LỊCH'}</button>`}
      `;
      const dp = head.querySelector('#btn-draw-play');
      if (dp) dp.onclick = () => {
        this.sound.play('click');
        Save.setCareer({ energy: Math.max(0, Save.career.energy - 18) });
        this.startMatch('Career', activeInfo.opp.diff, tr.arenaIdx);
      };
      const db = head.querySelector('#btn-draw-back');
      if (db) db.onclick = () => { this._careerTab = 'calendar'; this.renderCareer(); };
      body.appendChild(head);

      if (tr.format === 'GROUP_KO') {
        const renderGrp = (title, list) => {
          const sorted = [...list].sort((x, y) => y.w - x.w || y.pd - x.pd);
          return `<div class="career-lb"><div class="mp-col-title">${title}</div><table class="career-group-table"><thead><tr><th>#</th><th>${en ? 'PLAYER' : 'VĐV'}</th><th>W</th><th>L</th><th>+/-</th></tr></thead><tbody>` +
            sorted.map((p, i) => `<tr class="${p.isMe ? 'me-row' : ''} ${i < 2 ? 'qual-row' : ''}"><td>${i + 1}</td><td>${p.flag || ''} ${esc(p.name)}</td><td>${p.w}</td><td>${p.l}</td><td>${p.pd >= 0 ? '+' : ''}${p.pd}</td></tr>`).join('') +
            `</tbody></table></div>`;
        };
        const grpWrap = document.createElement('div');
        grpWrap.className = 'career-tour-grid';
        grpWrap.innerHTML = renderGrp(en ? 'GROUP A (Top 2 -> SF)' : 'BẢNG A (Top 2 vào Bán kết)', at.groupA) + renderGrp(en ? 'GROUP B (Top 2 -> SF)' : 'BẢNG B (Top 2 vào Bán kết)', at.groupB);
        body.appendChild(grpWrap);
      } else {
        const ko = document.createElement('div');
        ko.className = 'career-ko-strip';
        ko.innerHTML = at.rounds.map((rc, i) => {
          const opp = at.opponents[i];
          const cls = i < at.roundIdx ? 'done' : (i === at.roundIdx && !at.eliminated && !at.champion ? 'cur' : '');
          const rLabel = ROUND_LABELS[rc] ? (en ? ROUND_LABELS[rc].en : ROUND_LABELS[rc].vi) : rc;
          return `<div class="career-ko-node ${cls}">
            <span style="font-size:10px;font-weight:800;color:#ffd65a;">${rLabel}</span>
            <span style="font-size:12px;font-weight:800;color:#fff;">${opp.flag} ${esc(opp.name)}</span>
            <span class="ctc-meta">OVR ${opp.ovr} • ${i < at.roundIdx ? '✓ WIN' : (i === at.roundIdx ? '▶ NEXT' : '—')}</span>
          </div>`;
        }).join('');
        body.appendChild(ko);
      }
      return;
    }

    // === TAB 3: PURE BADMINTON TRAINING DRILLS (XP -> OVR GROWTH!) ===
    if (tab === 'training') {
      const drills = [
        { key: 'speed', train: 'DefenseSurvival', icon: '👟', nameVi: 'Bộ pháp & Tốc độ (Footwork)', nameEn: 'Footwork & Speed Drill', descVi: 'Tăng tốc độ di chuyển ngang & cứu cầu xa', descEn: 'Boost lateral speed & court coverage' },
        { key: 'smash', train: 'SmashTarget', icon: '💥', nameVi: 'Nhảy đập & Tạt cầu (Smash/Drive)', nameEn: 'Smash & Drive Drill', descVi: 'Tăng lực đập & độ cắm khi đánh trên không', descEn: 'Increase smash power & steep angles' },
        { key: 'net', train: 'NetPrecision', icon: '🕸️', nameVi: 'Bỏ nhỏ & Gài lưới (Drop/Net)', nameEn: 'Drop & Net Drill', descVi: 'Tăng độ tinh tế gài sát mép lưới', descEn: 'Sharpen tight net kills & drops' },
        { key: 'stamina', train: 'BackhandMastery', icon: '🛡️', nameVi: 'Thể lực & Ép trái (Stamina/BH)', nameEn: 'Stamina & Backhand Drill', descVi: 'Tăng sức bền & xoay trái tay phòng ngự', descEn: 'Build stamina pool & backhand defense' }
      ];
      const grid = document.createElement('div');
      grid.className = 'career-drill-grid';
      drills.forEach(d => {
        const cur = c.stats[d.key] || 54;
        const xp = (c.xp && c.xp[d.key]) || 0;
        const tierLv = cur >= 80 ? 3 : (cur >= 65 ? 2 : 1);
        const card = document.createElement('div');
        card.className = 'career-drill-card';
        card.innerHTML = `
          <div class="ctc-top">
            <span class="ctc-tier">${d.icon} Lv.${tierLv} • ${cur}/99</span>
            <span class="ctc-trophy" style="color:#35f5c6;">XP ${xp}% • -20⚡</span>
          </div>
          <div class="career-bar-track"><div class="career-bar-fill" style="width:${xp}%;background:#35f5c6;"></div></div>
          <div class="ctc-name">${en ? d.nameEn : d.nameVi}</div>
          <div class="ctc-meta">${en ? d.descEn : d.descVi}</div>
          <div class="ctc-actions">
            <button type="button" class="btn primary small-btn" data-qtrain="${d.key}">${en ? '⚡ Quick Train (+XP)' : '⚡ Tập nhanh (+XP)'}</button>
            <button type="button" class="btn blue small-btn" data-ltrain="${d.train}">${en ? '▶ 3D Drill' : '▶ Tập sân 3D'}</button>
          </div>
        `;
        card.querySelector('[data-qtrain]').onclick = () => {
          const cc = Save.career;
          if (cc.energy < 20) {
            this.showToast(en ? 'Need 20⚡ Energy. Rest 1 week!' : 'Cần 20⚡ Thể lực! Hãy Nghỉ ngơi 1 tuần.');
            return;
          }
          const xpRes = Save.addCareerXP(d.key, 55 + Math.floor(Math.random() * 20));
          Save.setCareer({ week: cc.week + 1, energy: cc.energy - 20, form: cc.form + 4 });
          this.sound.play('win');
          this.showToast(xpRes.leveledUp
            ? (en ? `🎉 LEVEL UP! ${d.key.toUpperCase()} -> ${xpRes.nextVal}!` : `🎉 LÊN CẤP! ${d.key.toUpperCase()} đạt ${xpRes.nextVal}!`)
            : (en ? `+${xpRes.gain} XP to ${d.key.toUpperCase()}` : `+${xpRes.gain} XP cho ${d.key.toUpperCase()}!`));
          this.renderCareer();
        };
        card.querySelector('[data-ltrain]').onclick = () => { this.sound.play('click'); this.trainType = d.train; this.startMatch('Training', this.defaultDifficulty, 0); };
        grid.appendChild(card);
      });
      body.appendChild(grid);
      return;
    }

    // === TAB 4: EA FC 26 OVR CARD, OBJECTIVES & REST ===
    if (tab === 'profile') {
      const orig = ORIGIN_STORIES.find(o => o.id === c.originId) || ORIGIN_STORIES[0];
      const arch = CAREER_ARCHETYPES.find(a => a.id === c.archetypeId) || CAREER_ARCHETYPES[3];
      const ovrBox = document.createElement('div');
      ovrBox.className = 'career-ovr-card';
      ovrBox.innerHTML = `
        <div class="career-ovr-badge"><span class="career-ovr-num">${ovr}</span><span class="career-ovr-lbl">OVR</span></div>
        <div style="flex:1;min-width:140px;">
          <div style="font-size:15px;font-weight:900;color:#fff;">${c.flag} ${esc(c.name)} <span style="font-size:11px;color:#93c5fd;">(${c.age} ${en ? 'yo' : 'tuổi'})</span></div>
          <div class="ctc-meta">${orig.icon} ${en ? orig.nameEn : orig.nameVi} • ${arch.icon} ${en ? arch.nameEn : arch.nameVi}</div>
          <div class="career-attr-grid" style="margin-top:6px;">
            <div class="career-attr-item">SMASH <b style="color:#ff7b54;">${c.stats.smash}</b></div>
            <div class="career-attr-item">SPEED <b style="color:#38bdf8;">${c.stats.speed}</b></div>
            <div class="career-attr-item">NET <b style="color:#35f5c6;">${c.stats.net}</b></div>
            <div class="career-attr-item">STAMINA <b style="color:#ffd65a;">${c.stats.stamina}</b></div>
          </div>
        </div>
      `;
      body.appendChild(ovrBox);

      const restBox = document.createElement('div');
      restBox.className = 'career-rest-box';
      restBox.innerHTML = `
        <div>
          <div class="ctc-name">😴 ${en ? 'REST & RECOVERY WEEK' : 'NGHỈ NGƠI & PHỤC HỒI 1 TUẦN'}</div>
          <div class="ctc-meta">${en ? '+1 Week • +50% Energy • +10% Form' : '+1 Tuần • Hồi +50% Thể lực • Tăng +10% Phong độ'}</div>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn primary small-btn" id="btn-career-rest">😴 ${en ? 'REST (+50⚡)' : 'NGHỈ (+50⚡)'}</button>
          <button type="button" class="btn red small-btn" id="btn-career-reset">↺ ${en ? 'New Career' : 'Tạo lại'}</button>
        </div>
      `;
      restBox.querySelector('#btn-career-rest').onclick = () => {
        Save.setCareer({ week: c.week + 1, energy: c.energy + 50, form: c.form + 10 });
        this.sound.play('click');
        this.showToast(en ? `Rested! Energy ${Save.career.energy}%` : `😴 Đã nghỉ! Thể lực ${Save.career.energy}%`);
        this.renderCareer();
      };
      restBox.querySelector('#btn-career-reset').onclick = () => {
        this._rookieDraft = null;
        Save.resetCareer();
        this.sound.play('click');
        this.renderCareer();
      };
      body.appendChild(restBox);

      const objWrap = document.createElement('div');
      objWrap.className = 'career-lb';
      objWrap.innerHTML = `<div class="mp-col-title">🎯 ${en ? 'SEASON OBJECTIVES (EA FC 26)' : 'MỤC TIÊU MÙA GIẢI'}</div>`;
      SEASON_OBJECTIVES.forEach(ob => {
        const claimed = c.claimedObjectives.includes(ob.id);
        const val = ob.key === 'wins' ? c.wins : (ob.key === 'trophies' ? c.trophies.length : (ob.key === 'ovr' ? ovr : wRank));
        const met = ob.key === 'rankMax' ? (val <= ob.target) : (val >= ob.target);
        const row = document.createElement('div');
        row.className = 'career-obj-row' + (met ? ' done' : '');
        row.innerHTML = `
          <span>${met ? '✅' : '⬜'} <b>${en ? ob.en : ob.vi}</b> <span class="ctc-meta">(+${ob.rewardCoins} Xu • +${ob.rewardRp} RP)</span></span>
          ${claimed ? `<span class="ctc-meta">✓ ${en ? 'CLAIMED' : 'ĐÃ NHẬN'}</span>` : (met ? `<button type="button" class="btn-mini green" data-claim-obj="${ob.id}">${en ? 'CLAIM' : 'NHẬN'}</button>` : `<span class="ctc-meta">${val}/${ob.target}</span>`)}
        `;
        const cb = row.querySelector('[data-claim-obj]');
        if (cb) cb.onclick = () => {
          Save.coins += ob.rewardCoins;
          Save.setCareer({ rp: (Save.career.rp || 0) + ob.rewardRp, claimedObjectives: [...Save.career.claimedObjectives, ob.id] });
          this.sound.play('win');
          this.showToast(en ? `Claimed +${ob.rewardCoins} Coins & +${ob.rewardRp} RP!` : `🎉 Đã nhận +${ob.rewardCoins} Xu & +${ob.rewardRp} RP!`);
          this.renderCareer();
        };
        objWrap.appendChild(row);
      });
      body.appendChild(objWrap);
      return;
    }

    // === TAB 5: BWF WORLD RANKING & RACE TO FINALS (TOP 8!) ===
    const rows = [
      ...BWF_RIVALS.map(r => ({ name: `${r.flag} ${r.name}`, pts: r.basePts, ovr: r.ovr })),
      { name: `${c.flag} ${c.name} (OVR ${ovr})`, pts: c.rp || 0, ovr, me: true }
    ].sort((a, b) => b.pts - a.pts);

    const lb = document.createElement('div');
    lb.className = 'career-lb';
    lb.innerHTML = `<div class="mp-col-title" style="margin-bottom:4px;">🏆 ${en ? 'BWF WORLD RANKING & RACE TO FINALS (TOP 8)' : 'BXH BWF THẾ GIỚI & RACE TO FINALS (TOP 8)'} • ${en ? 'Best' : 'Cao nhất'}: #${c.bestRank}</div>` +
      rows.map((r, i) => `
        <div class="career-rank-row ${r.me ? 'me' : ''} ${i === 7 ? 'cutoff' : ''}">
          <span><b>#${r.me ? Math.min(i + 1, wRank) : i + 1}</b> &nbsp;${esc(r.name)}</span>
          <span>${r.pts.toLocaleString()} RP</span>
        </div>
      `).join('');
    body.appendChild(lb);
  }

  claimIncomingGift(giftId) {
    const en = this.lang === 'en';
    const g = this.social.claimGift(giftId);
    if (!g) return;
    if (g.itemKind === 'racket' && g.itemIdx >= 1 && g.itemIdx < RACKET_TIERS.length) {
      Save.addOwnedRacket(g.itemIdx);
      const rk = RACKET_TIERS[g.itemIdx];
      this.sound.play('win');
      this.showToast(en ? `🎁 Received racket: ${rk.name}!` : `🎁 Đã nhận vợt: ${rk.name}!`);
    } else if (g.itemKind === 'shoe' && g.itemIdx >= 1 && g.itemIdx < SHOE_TIERS.length) {
      Save.addOwnedShoe(g.itemIdx);
      const sh = SHOE_TIERS[g.itemIdx];
      this.sound.play('win');
      this.showToast(en ? `🎁 Received shoes: ${sh.name}!` : `🎁 Đã nhận giày: ${sh.name}!`);
    }
    this.renderFriendsModal();
  }

  renderFriendsModal() {
    const en = this.lang === 'en';
    const tab = this._friendsTab || 'list';
    const esc = s => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const myIdEl = document.getElementById('fr-my-friend-id');
    if (myIdEl) myIdEl.textContent = this.social.myId;
    document.querySelectorAll('#friends-tabs [data-ftab]').forEach(el => {
      el.classList.toggle('active', el.dataset.ftab === tab);
    });
    const setT = (id, v) => { const x = document.getElementById(id); if (x) x.textContent = v; };
    setT('friends-modal-title', en ? '👥 FRIENDS & GIFTS' : '👥 BẠN BÈ & TẶNG QUÀ');
    setT('fr-my-id-lbl', en ? 'YOUR ID:' : 'MÃ CỦA BẠN:');
    setT('btn-fr-copy-id', en ? '📋 COPY' : '📋 SAO CHÉP');
    setT('btn-fr-add', en ? '➕ ADD' : '➕ KẾT BẠN');

    const body = document.getElementById('friends-modal-body');
    if (!body) return;
    if (tab === 'list') {
      if (this.social.friends.length === 0) {
        body.innerHTML = `<div class="empty-friends">${en ? 'No friends yet. Share your code or add a friend using BP-XXXX!' : 'Chưa có bạn bè. Chia sẻ mã hoặc nhập mã BP-XXXX để kết bạn và tặng vợt/giày!'}</div>`;
        return;
      }
      const sorted = [...this.social.friends].sort((a, b) => (b.online ? 1 : 0) - (a.online ? 1 : 0));
      body.innerHTML = sorted.map(f => {
        const stTxt = f.status === 'pending'
          ? (en ? 'Pending...' : 'Đang chờ đồng ý...')
          : (!f.online ? (en ? 'Offline' : 'Ngoại tuyến') : (f.inMatch ? (en ? 'In match' : 'Đang đấu') : (en ? '🟢 Online' : '🟢 Trực tuyến')));
        const acts = f.status === 'accepted'
          ? `<button type="button" class="btn-mini amber" data-gift-friend="${esc(f.id)}">🎁 ${en ? 'GIFT' : 'TẶNG QUÀ'}</button>
             <button type="button" class="btn-mini cyan" data-inv-pvp="${esc(f.id)}">⚔ 1v1</button>
             <button type="button" class="btn-mini green" data-inv-coop="${esc(f.id)}">🤝 2v2</button>`
          : `<button type="button" class="btn-mini amber" data-resend-req="${esc(f.id)}">${en ? 'RESEND' : 'GỬI LẠI'}</button>`;
        return `<div class="friend-row">
          <div class="fr-info">
            <div class="fr-name">${esc(f.name)} <span class="fr-code">${esc(f.id)}</span></div>
            <div class="fr-id">${stTxt}</div>
          </div>
          <div class="fr-actions">
            ${acts}
            <button type="button" class="btn-mini dark" data-del-friend="${esc(f.id)}" title="Remove">✕</button>
          </div>
        </div>`;
      }).join('');
      return;
    }

    if (tab === 'requests') {
      let html = '';
      this.social.incomingInvites.forEach(iv => {
        html += `<div class="friend-row invite-row">
          <div class="fr-info">
            <div class="fr-name">🏸 ${en ? 'Match Invite' : 'Mời đấu'} ${esc(this.social._modeLabel(iv.mode))}</div>
            <div class="fr-id">${esc(iv.fromName)} • ${en ? 'Room' : 'Phòng'} <b>${esc(iv.roomCode)}</b></div>
          </div>
          <div class="fr-actions">
            <button type="button" class="btn-mini green" data-join-invite="${esc(iv.roomCode)}" data-host="${esc(iv.fromId)}">${en ? 'JOIN' : 'VÀO'}</button>
          </div>
        </div>`;
      });
      this.social.incomingReqs.forEach(r => {
        html += `<div class="friend-row req-row">
          <div class="fr-info">
            <div class="fr-name">🔔 ${esc(r.name)}</div>
            <div class="fr-id">${en ? 'Code' : 'Mã'}: <b>${esc(r.id)}</b></div>
          </div>
          <div class="fr-actions">
            <button type="button" class="btn-mini green" data-accept-req="${esc(r.id)}">${en ? 'ACCEPT' : 'ĐỒNG Ý'}</button>
            <button type="button" class="btn-mini red" data-reject-req="${esc(r.id)}">✕</button>
          </div>
        </div>`;
      });
      body.innerHTML = html || `<div class="empty-friends">${en ? 'No pending requests or invites.' : 'Không có lời mời kết bạn hay đấu nào.'}</div>`;
      return;
    }

    // Tab 3: Gifts (incoming claimable + history)
    let gHtml = '';
    this.social.incomingGifts.forEach(g => {
      const item = g.itemKind === 'racket' ? RACKET_TIERS[g.itemIdx] : SHOE_TIERS[g.itemIdx];
      const thumb = item ? (g.itemKind === 'racket' ? getRacketPreviewSrc(item, 'v=48') : getShoePreviewSrc(item, 'v=48')) : '';
      const iName = item ? item.name : g.itemName;
      gHtml += `<div class="gift-row">
        ${thumb ? `<img src="${thumb}" alt="${esc(iName)}" />` : ''}
        <div class="fr-info">
          <div class="fr-name">🎁 ${esc(iName)}</div>
          <div class="fr-id">${g.itemKind === 'racket' ? '🏸 ' + (en ? 'Racket' : 'Vợt') : '👟 ' + (en ? 'Shoes' : 'Giày')} • ${en ? 'From' : 'Từ'} <b>${esc(g.fromName)}</b></div>
        </div>
        <div class="fr-actions">
          <button type="button" class="btn-mini green" data-claim-gift="${esc(g.giftId)}">${en ? 'CLAIM' : 'NHẬN'}</button>
          <button type="button" class="btn-mini red" data-dismiss-gift="${esc(g.giftId)}">✕</button>
        </div>
      </div>`;
    });
    if (this.social.giftHistory.length > 0) {
      gHtml += `<div class="mp-col-title" style="margin-top:8px;">${en ? 'GIFT HISTORY' : 'LỊCH SỬ TẶNG / NHẬN QUÀ'}</div>`;
      this.social.giftHistory.slice(0, 12).forEach(h => {
        const dirTxt = h.dir === 'sent' ? (en ? 'Sent to' : 'Đã tặng') : (en ? 'Received from' : 'Nhận từ');
        gHtml += `<div class="gift-row claimed">
          <div class="fr-info">
            <div class="fr-name">${h.itemKind === 'racket' ? '🏸' : '👟'} ${esc(h.itemName)}</div>
            <div class="fr-id">${dirTxt} <b>${esc(h.peerName)}</b></div>
          </div>
        </div>`;
      });
    }
    body.innerHTML = gHtml || `<div class="empty-friends">${en ? 'No gifts yet. Gift a racket or shoes to any friend!' : 'Chưa có quà nào. Chọn bạn bè để tặng Vợt hoặc Giày!'}</div>`;
  }

  openGiftModal(friendId) {
    const f = this.social.friends.find(x => x.id === friendId && x.status === 'accepted');
    if (!f) return;
    this._giftTargetId = friendId;
    this._giftTab = this._giftTab || 'racket';
    this._giftFilter = 'ALL';
    this._giftQuery = '';
    const en = this.lang === 'en';
    const tEl = document.getElementById('gift-modal-title');
    if (tEl) tEl.textContent = en ? `🎁 GIFT TO ${f.name.toUpperCase()}` : `🎁 TẶNG QUÀ CHO ${f.name.toUpperCase()}`;
    const sEl = document.getElementById('gift-modal-sub');
    if (sEl) sEl.textContent = en ? 'All 107 Rackets & 103 Shoes • Owned, Limited, Legend & Mythic included!' : 'Đầy đủ 107 Vợt & 103 Giày (có cả Giới Hạn, Huyền Thoại, Tối Thượng)!';
    document.querySelectorAll('.overlay').forEach(x => x.classList.remove('active'));
    document.getElementById('gift-screen')?.classList.add('active');
    this.renderGiftGrid();
  }

  _buildGearToolbar(toolbarEl, state, isRkt, onChange, includeOwnedChip = true) {
    if (!toolbarEl) return;
    const en = this.lang === 'en';
    const metaMap = isRkt ? RACKET_TIER_META : SHOE_TIER_META;
    const tierOrder = isRkt ? RACKET_TIER_ORDER : SHOE_TIER_ORDER;
    const chips = [{ key: 'ALL', label: en ? 'ALL' : 'TẤT CẢ', col: '#35f5c6' }];
    if (includeOwnedChip) chips.push({ key: 'OWNED', label: en ? 'IN BAG' : 'TRONG TÚI', col: '#38bdf8' });
    [...tierOrder].reverse().forEach(tk => {
      const m = metaMap[tk] || { label: tk, labelVi: tk, color: '#94a3b8' };
      chips.push({ key: tk, label: en ? m.label : m.labelVi, col: m.color });
    });
    const esc = s => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    toolbarEl.innerHTML = `
      <input type="search" class="inv-search" placeholder="${en ? 'Search racket/shoe name or brand...' : 'Tìm tên vợt/giày hoặc hãng...'}" value="${esc(state.query)}" />
      <div class="inv-filter-row">
        ${chips.map(c => `<button type="button" class="inv-chip${state.filter === c.key ? ' active' : ''}" data-filter="${c.key}" style="--chip-col:${c.col};">${c.label}</button>`).join('')}
      </div>
    `;
    const inp = toolbarEl.querySelector('input');
    if (inp) {
      inp.oninput = () => { state.query = inp.value; onChange(false); };
    }
    toolbarEl.querySelectorAll('[data-filter]').forEach(b => {
      b.onclick = () => {
        this.sound.play('click');
        state.filter = b.dataset.filter;
        onChange(true);
      };
    });
  }

  renderGiftGrid(rebuildToolbar = true) {
    const en = this.lang === 'en';
    const kind = (this._giftTab === 'shoe') ? 'shoe' : 'racket';
    document.querySelectorAll('#gift-tabs [data-gtab]').forEach(el => {
      el.classList.toggle('active', el.dataset.gtab === kind);
    });
    const gtabR = document.getElementById('gtab-racket');
    const gtabS = document.getElementById('gtab-shoe');
    if (gtabR) gtabR.textContent = en ? `🏸 RACKETS (${RACKET_TIERS.length - 1})` : `🏸 VỢT (${RACKET_TIERS.length - 1})`;
    if (gtabS) gtabS.textContent = en ? `👟 SHOES (${SHOE_TIERS.length - 1})` : `👟 GIÀY (${SHOE_TIERS.length - 1})`;
    const grid = document.getElementById('gift-grid');
    if (!grid) return;
    const isRkt = kind === 'racket';
    const arr = isRkt ? RACKET_TIERS : SHOE_TIERS;
    const ownedSet = new Set(isRkt ? Save.ownedRackets : Save.ownedShoes);
    const metaMap = isRkt ? RACKET_TIER_META : SHOE_TIER_META;
    const tierRank = isRkt
      ? { GAME: 0, TOUR: 1, PRO: 2, LIMITED: 3, LEGEND: 4, MYTHIC: 5 }
      : { BASIC: 0, TOUR: 1, PRO: 2, LIMITED: 3, LEGEND: 4, MYTHIC: 5 };

    if (!this._giftFilter) this._giftFilter = 'ALL';
    if (this._giftQuery == null) this._giftQuery = '';
    const tbState = {
      get filter() { return this._f; },
      set filter(v) { this._f = v; },
      get query() { return this._q; },
      set query(v) { this._q = v; },
      _f: this._giftFilter,
      _q: this._giftQuery
    };
    const tbEl = document.getElementById('gift-toolbar');
    if (rebuildToolbar && tbEl) {
      this._buildGearToolbar(tbEl, tbState, isRkt, (rb) => {
        this._giftFilter = tbState.filter;
        this._giftQuery = tbState.query;
        this.renderGiftGrid(rb);
      }, true);
    }

    const q = (this._giftQuery || '').trim().toLowerCase();
    // Show ALL non-starter items (removed old .slice(0, 60) which hid LEGEND & MYTHIC!).
    // Sort: Owned in bag FIRST -> Highest rarity (MYTHIC Tối Thượng!) -> Highest cost.
    const items = arr.map((it, idx) => ({ it, idx }))
      .filter(({ it, idx }) => {
        if (idx < 1) return false;
        if (this._giftFilter === 'OWNED' && !ownedSet.has(idx)) return false;
        if (this._giftFilter && this._giftFilter !== 'ALL' && this._giftFilter !== 'OWNED' && it.tier !== this._giftFilter) return false;
        if (q && !it.name.toLowerCase().includes(q) && !(it.brand || '').toLowerCase().includes(q) && !(it.tier || '').toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        const oa = ownedSet.has(a.idx) ? 1 : 0;
        const ob = ownedSet.has(b.idx) ? 1 : 0;
        if (ob !== oa) return ob - oa;
        const td = (tierRank[b.it.tier] ?? 0) - (tierRank[a.it.tier] ?? 0);
        if (td !== 0) return td;
        return b.it.cost - a.it.cost;
      });

    const frag = document.createDocumentFragment();
    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-friends';
      empty.style.gridColumn = '1 / -1';
      empty.textContent = en ? 'No items match your filter.' : 'Không tìm thấy vật phẩm phù hợp.';
      frag.appendChild(empty);
    }
    items.forEach(({ it, idx }) => {
      const owned = ownedSet.has(idx);
      const meta = metaMap[it.tier] || { label: it.tier, labelVi: it.tier, color: '#38bdf8' };
      const thumb = isRkt ? getRacketPreviewSrc(it, 'v=48') : getShoePreviewSrc(it, 'v=48');
      const card = document.createElement('div');
      card.className = `gift-card tier-${it.tier}` + (owned ? ' owned' : '');
      card.innerHTML = `
        <div class="gift-thumb-wrap">
          <img class="gift-thumb" src="${thumb}" alt="${it.name}" loading="lazy" />
          <span class="gift-tier-pill" style="color:${meta.color};">${en ? meta.label : meta.labelVi}</span>
        </div>
        <div class="gift-name">${it.name}</div>
        <div class="gift-meta" style="color:${meta.color};">${owned ? (en ? '✓ In your bag' : '✓ Trong túi đồ') : `${it.cost.toLocaleString()} ${en ? 'Coins' : 'Xu'}`}</div>
        <button type="button" class="btn ${owned ? 'primary' : 'blue'} small-btn full-span">
          ${owned ? (en ? '🎁 SEND FROM BAG' : '🎁 TẶNG TỪ TÚI') : (en ? `BUY & GIFT (${it.cost.toLocaleString()})` : `MUA & TẶNG (${it.cost.toLocaleString()} Xu)`)}
        </button>
      `;
      card.querySelector('button').onclick = () => {
        const fid = this._giftTargetId;
        if (!fid) return;
        if (owned) {
          const ok = isRkt ? Save.removeOwnedRacket(idx) : Save.removeOwnedShoe(idx);
          if (!ok) return;
          const res = this.social.sendItemGift(fid, kind, idx, it.name);
          if (!res.ok) {
            if (isRkt) Save.addOwnedRacket(idx); else Save.addOwnedShoe(idx);
            this.showToast(en ? 'Gift failed' : 'Gửi quà thất bại');
            return;
          }
          this.sound.play('win');
          this.showToast(en ? `🎁 Sent ${it.name}!` : `🎁 Đã gửi tặng ${it.name}!`);
          this.renderGiftGrid(false);
        } else if (Save.coins >= it.cost) {
          Save.coins -= it.cost;
          const res = this.social.sendItemGift(fid, kind, idx, it.name);
          if (!res.ok) {
            Save.coins += it.cost;
            this.showToast(en ? 'Gift failed' : 'Gửi quà thất bại');
            return;
          }
          this.sound.play('win');
          this.showToast(en ? `🎁 Bought & gifted ${it.name}!` : `🎁 Đã mua & tặng ${it.name}!`);
          this.renderGiftGrid(false);
        } else {
          this.showToast(en ? `Need ${it.cost.toLocaleString()} Coins!` : `Cần ${it.cost.toLocaleString()} Xu!`);
        }
      };
      frag.appendChild(card);
    });
    grid.innerHTML = '';
    grid.appendChild(frag);
  }

  renderInventoryModal(rebuildToolbar = true) {
    const en = this.lang === 'en';
    const esc = s => String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const kind = (this._invTab === 'shoe') ? 'shoe' : 'racket';
    const isRkt = kind === 'racket';
    const ownedRkts = Save.ownedRackets;
    const ownedShs = Save.ownedShoes;
    const eqRktIdx = Save.racketTier;
    const eqShoeIdx = Save.shoeTier;
    const eqRkt = RACKET_TIERS[eqRktIdx] || RACKET_TIERS[0];
    const eqShoe = SHOE_TIERS[eqShoeIdx] || SHOE_TIERS[0];

    const tEl = document.getElementById('inv-modal-title');
    if (tEl) tEl.textContent = en ? '🎒 MY INVENTORY' : '🎒 TÚI ĐỒ CỦA TÔI';
    const sEl = document.getElementById('inv-modal-sub');
    if (sEl) sEl.textContent = en ? 'Equip or gift any owned Racket & Shoe (incl. Mythic / Legend)' : 'Xem, trang bị hoặc tặng Vợt & Giày đã sở hữu (có cả Tối Thượng / Huyền Thoại)';
    const pill = document.getElementById('inv-count-pill');
    if (pill) pill.textContent = en ? `${ownedRkts.length} Rackets • ${ownedShs.length} Shoes` : `${ownedRkts.length} Vợt • ${ownedShs.length} Giày`;
    const itabR = document.getElementById('itab-racket');
    const itabS = document.getElementById('itab-shoe');
    if (itabR) { itabR.textContent = `🏸 ${en ? 'RACKETS' : 'VỢT'} (${ownedRkts.length})`; itabR.classList.toggle('active', isRkt); }
    if (itabS) { itabS.textContent = `👟 ${en ? 'SHOES' : 'GIÀY'} (${ownedShs.length})`; itabS.classList.toggle('active', !isRkt); }

    const strip = document.getElementById('inv-equipped-strip');
    if (strip) {
      strip.innerHTML = `
        <div class="inv-eq-chip">
          <img src="${getRacketPreviewSrc(eqRkt, 'v=48')}" alt="${esc(eqRkt.name)}" />
          <div class="inv-eq-copy">
            <span class="inv-eq-lbl">${en ? 'EQUIPPED RACKET' : 'VỢT ĐANG DÙNG'}</span>
            <span class="inv-eq-name">${esc(eqRkt.name)}</span>
            <span class="inv-eq-stat">${en ? 'Pwr' : 'Lực'} +${Math.round((eqRkt.powerBonus || 0) * 100)}% • ${en ? 'Ctrl' : 'KS'} +${Math.round((eqRkt.precBonus || 0) * 100)}%</span>
          </div>
        </div>
        <div class="inv-eq-chip">
          <img src="${getShoePreviewSrc(eqShoe, 'v=48')}" alt="${esc(eqShoe.name)}" />
          <div class="inv-eq-copy">
            <span class="inv-eq-lbl">${en ? 'EQUIPPED SHOES' : 'GIÀY ĐANG DÙNG'}</span>
            <span class="inv-eq-name">${esc(eqShoe.name)}</span>
            <span class="inv-eq-stat">${en ? 'Spd' : 'Tốc'} +${(eqShoe.speedBonus || 0).toFixed(2)} • ${en ? 'Stam' : 'TL'} +${Math.round(eqShoe.staminaBonus || 0)}</span>
          </div>
        </div>
      `;
    }

    if (!this._invFilter) this._invFilter = 'ALL';
    if (this._invQuery == null) this._invQuery = '';
    const tbState = {
      get filter() { return this._f; },
      set filter(v) { this._f = v; },
      get query() { return this._q; },
      set query(v) { this._q = v; },
      _f: this._invFilter,
      _q: this._invQuery
    };
    const tbEl = document.getElementById('inv-toolbar');
    if (rebuildToolbar && tbEl) {
      this._buildGearToolbar(tbEl, tbState, isRkt, (rb) => {
        this._invFilter = tbState.filter;
        this._invQuery = tbState.query;
        this.renderInventoryModal(rb);
      }, false);
    }

    // Inline Friend Picker for 2-tap gifting directly from Inventory!
    const picker = document.getElementById('inv-gift-picker');
    if (picker) {
      const pick = this._invGiftPick;
      if (!pick) {
        picker.style.display = 'none';
      } else {
        const arrP = pick.kind === 'shoe' ? SHOE_TIERS : RACKET_TIERS;
        const itemP = arrP[pick.idx];
        const accepted = (this.social.friends || []).filter(f => f.status === 'accepted');
        picker.style.display = 'flex';
        picker.innerHTML = `
          <div class="inv-gp-head">
            <span>🎁 ${en ? 'Send' : 'Chọn bạn để tặng'}: <b>${esc(itemP ? itemP.name : '')}</b></span>
            <button type="button" class="btn-mini dark" id="btn-inv-gp-cancel">✕</button>
          </div>
          <div class="inv-gp-list">
            ${accepted.length
              ? accepted.map(f => `<button type="button" class="btn-mini amber" data-send-inv-fid="${esc(f.id)}">🎁 ${esc(f.name)} (${esc(f.id)})</button>`).join('')
              : `<span class="gift-meta">${en ? 'No accepted friends yet.' : 'Chưa có bạn bè nào.'}</span> <button type="button" class="btn-mini cyan" id="btn-inv-go-friends">${en ? 'ADD FRIENDS' : 'MỞ BẠN BÈ'}</button>`
            }
          </div>
        `;
        const cancelBtn = picker.querySelector('#btn-inv-gp-cancel');
        if (cancelBtn) cancelBtn.onclick = () => { this._invGiftPick = null; this.renderInventoryModal(false); };
        const goFrBtn = picker.querySelector('#btn-inv-go-friends');
        if (goFrBtn) goFrBtn.onclick = () => {
          this._invGiftPick = null;
          this.renderFriendsModal();
          document.querySelectorAll('.overlay').forEach(x => x.classList.remove('active'));
          document.getElementById('friends-screen')?.classList.add('active');
        };
        picker.querySelectorAll('[data-send-inv-fid]').forEach(btn => {
          btn.onclick = () => {
            const fid = btn.dataset.sendInvFid;
            const isR = pick.kind === 'racket';
            const ok = isR ? Save.removeOwnedRacket(pick.idx) : Save.removeOwnedShoe(pick.idx);
            if (!ok) { this.showToast(en ? 'Item not in bag' : 'Không còn món này trong túi'); return; }
            const res = this.social.sendItemGift(fid, pick.kind, pick.idx, itemP.name);
            if (!res.ok) {
              if (isR) Save.addOwnedRacket(pick.idx); else Save.addOwnedShoe(pick.idx);
              this.showToast(en ? 'Gift failed' : 'Gửi quà thất bại');
              return;
            }
            this.sound.play('win');
            this.showToast(en ? `🎁 Sent ${itemP.name}!` : `🎁 Đã gửi tặng ${itemP.name}!`);
            this._invGiftPick = null;
            this.renderInventoryModal(false);
          };
        });
      }
    }

    const grid = document.getElementById('inv-grid');
    if (!grid) return;
    const arr = isRkt ? RACKET_TIERS : SHOE_TIERS;
    const ownedArr = isRkt ? ownedRkts : ownedShs;
    const eqIdx = isRkt ? eqRktIdx : eqShoeIdx;
    const metaMap = isRkt ? RACKET_TIER_META : SHOE_TIER_META;
    const tierRank = isRkt
      ? { GAME: 0, TOUR: 1, PRO: 2, LIMITED: 3, LEGEND: 4, MYTHIC: 5 }
      : { BASIC: 0, TOUR: 1, PRO: 2, LIMITED: 3, LEGEND: 4, MYTHIC: 5 };
    const q = (this._invQuery || '').trim().toLowerCase();

    const list = ownedArr
      .map(idx => ({ it: arr[idx], idx }))
      .filter(({ it }) => {
        if (!it) return false;
        if (this._invFilter && this._invFilter !== 'ALL' && it.tier !== this._invFilter) return false;
        if (q && !it.name.toLowerCase().includes(q) && !(it.brand || '').toLowerCase().includes(q) && !(it.tier || '').toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => {
        if (a.idx === eqIdx) return -1;
        if (b.idx === eqIdx) return 1;
        const td = (tierRank[b.it.tier] ?? 0) - (tierRank[a.it.tier] ?? 0);
        if (td !== 0) return td;
        return b.it.cost - a.it.cost;
      });

    const frag = document.createDocumentFragment();
    if (list.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'empty-friends';
      empty.style.gridColumn = '1 / -1';
      empty.textContent = en ? 'No owned items match this filter.' : 'Không có vật phẩm đã sở hữu phù hợp.';
      frag.appendChild(empty);
    }
    list.forEach(({ it, idx }) => {
      const isEq = idx === eqIdx;
      const meta = metaMap[it.tier] || { label: it.tier, labelVi: it.tier, color: '#38bdf8' };
      const thumb = isRkt ? getRacketPreviewSrc(it, 'v=48') : getShoePreviewSrc(it, 'v=48');
      const card = document.createElement('div');
      card.className = `gift-card tier-${it.tier} owned` + (isEq ? ' equipped' : '');
      const statLine = isRkt
        ? `${en ? 'Pwr' : 'Lực'} +${Math.round((it.powerBonus || 0) * 100)}% • ${en ? 'Ctrl' : 'KS'} +${Math.round((it.precBonus || 0) * 100)}%`
        : `${en ? 'Spd' : 'Tốc'} +${(it.speedBonus || 0).toFixed(2)} • ${en ? 'Stam' : 'TL'} +${Math.round(it.staminaBonus || 0)}`;
      card.innerHTML = `
        <div class="gift-thumb-wrap">
          <img class="gift-thumb" src="${thumb}" alt="${esc(it.name)}" loading="lazy" />
          <span class="gift-tier-pill" style="color:${meta.color};">${en ? meta.label : meta.labelVi}</span>
        </div>
        <div class="gift-name">${esc(it.name)}</div>
        <div class="gift-meta" style="color:${meta.color};">${statLine}</div>
        <div class="gift-card-acts">
          <button type="button" class="btn ${isEq ? 'primary' : 'blue'} small-btn" data-inv-equip="1">${isEq ? (en ? '✓ USING' : '✓ ĐANG DÙNG') : (en ? 'EQUIP' : 'TRANG BỊ')}</button>
          ${idx >= 1 ? `<button type="button" class="btn gold-btn small-btn" data-inv-gift="1">🎁 ${en ? 'GIFT' : 'TẶNG'}</button>` : ''}
        </div>
      `;
      const eqBtn = card.querySelector('[data-inv-equip]');
      if (eqBtn && !isEq) {
        eqBtn.onclick = () => {
          if (isRkt) {
            Save.racketTier = idx;
            if (this.isMenuDemo && this.athletes[0]) this.athletes[0].applyRacketVisual(it);
          } else {
            Save.shoeTier = idx;
            if (this.isMenuDemo && this.athletes[0]) this.athletes[0].applyShoeVisual(it);
          }
          this.sound.play('click');
          this.showToast(en ? `Equipped ${it.name}!` : `Đã trang bị ${it.name}!`);
          this.renderInventoryModal(false);
        };
      }
      const gfBtn = card.querySelector('[data-inv-gift]');
      if (gfBtn) {
        gfBtn.onclick = () => {
          this.sound.play('click');
          this._invGiftPick = { kind, idx };
          this.renderInventoryModal(false);
          const pk = document.getElementById('inv-gift-picker');
          if (pk) pk.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        };
      }
      frag.appendChild(card);
    });
    grid.innerHTML = '';
    grid.appendChild(frag);
  }

  renderShopRacketGrid(owned, eqIdx, en, cUnit) {
    const rGrid = document.getElementById('rackets-grid');
    if (!rGrid) return;
    const tierRank = { GAME: 0, TOUR: 1, PRO: 2, LIMITED: 3, LEGEND: 4, MYTHIC: 5 };
    const q = (this._rktQuery || '').trim().toLowerCase();
    const list = RACKET_TIERS
      .map((rk, idx) => ({ rk, idx }))
      .filter(({ rk, idx }) => {
        if (this._rktFilter === 'OWNED' && !owned.has(idx)) return false;
        if (this._rktFilter && this._rktFilter !== 'ALL' && this._rktFilter !== 'OWNED' && rk.tier !== this._rktFilter) return false;
        if (this._rktBrand && this._rktBrand !== 'ALL' && rk.brand !== this._rktBrand) return false;
        if (q && !rk.name.toLowerCase().includes(q) && !rk.brand.toLowerCase().includes(q) && !rk.tier.toLowerCase().includes(q)) return false;
        return true;
      });
    const sortMode = this._rktSort || 'TIER';
    list.sort((a, b) => {
      if (sortMode === 'PWR_DESC') return b.rk.powerBonus - a.rk.powerBonus;
      if (sortMode === 'SPD_DESC') return (b.rk.speedBonus || 0) - (a.rk.speedBonus || 0);
      if (sortMode === 'PRICE_ASC') return a.rk.cost - b.rk.cost;
      if (sortMode === 'PRICE_DESC') return b.rk.cost - a.rk.cost;
      const td = (tierRank[a.rk.tier] ?? 0) - (tierRank[b.rk.tier] ?? 0);
      return td !== 0 ? td : a.rk.cost - b.rk.cost;
    });

    const frag = document.createDocumentFragment();
    if (list.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'rkt-empty';
      empty.textContent = en ? 'No rackets match your filter.' : 'Không tìm thấy mẫu vợt phù hợp.';
      frag.appendChild(empty);
      rGrid.innerHTML = '';
      rGrid.appendChild(frag);
      return;
    }

    list.forEach(({ rk, idx }) => {
      const isOwned = owned.has(idx);
      const isEq = (idx === eqIdx);
      const meta = RACKET_TIER_META[rk.tier] || RACKET_TIER_META.GAME;
      const card = document.createElement('div');
      card.className = `racket-card tier-${rk.tier}` + (isEq ? ' equipped' : (isOwned ? ' owned' : ''));
      const pwrPct = Math.round((rk.powerBonus || 0) * 100);
      const ctlPct = Math.round((rk.precBonus || 0) * 100);
      const spdVal = (rk.speedBonus || 0).toFixed(2);
      const stmVal = Math.round(rk.staminaBonus || 0);
      const btnCls = isEq ? 'active' : (isOwned ? 'equip' : 'buy');
      const btnTxt = isEq
        ? (en ? '✓ EQUIPPED' : '✓ ĐANG DÙNG')
        : (isOwned ? (en ? 'EQUIP' : 'TRANG BỊ') : `${en ? 'BUY' : 'MUA'} • ${rk.cost.toLocaleString()} ${cUnit}`);
      card.innerHTML = `
        <div class="racket-thumb-wrap">
          <img src="${getRacketPreviewSrc(rk, 'v=48')}" alt="${rk.name}" decoding="async" />
          <span class="racket-brand">${rk.brand}</span>
          <span class="rkt-tier-badge" style="color:${meta.color};border-color:${meta.color};background:${meta.bg};">${en ? meta.label : meta.labelVi}</span>
        </div>
        <div class="racket-name">${rk.name}</div>
        <div class="racket-specs">
          <span>${en ? 'Power' : 'Lực'}: <b>+${pwrPct}%</b></span>
          <span>${en ? 'Ctrl' : 'KS'}: <b>+${ctlPct}%</b></span>
          <span>${en ? 'Spd' : 'Tốc'}: <b>+${spdVal}</b></span>
          <span>${en ? 'Stam' : 'TL'}: <b>+${stmVal}</b></span>
        </div>
        <button class="racket-act-btn ${btnCls}" data-rkt-idx="${idx}">${btnTxt}</button>
      `;
      const actBtn = card.querySelector('button');
      actBtn.onclick = () => {
        if (isEq) return;
        if (isOwned) {
          Save.racketTier = idx;
          this.sound.play('click');
          this.showToast(en ? `Equipped ${rk.name}!` : `Đã trang bị vợt ${rk.name}!`);
          if (this.isMenuDemo && this.athletes[0]) this.athletes[0].applyRacketVisual(rk);
          this.renderShop();
        } else if (Save.coins >= rk.cost) {
          Save.coins -= rk.cost;
          Save.addOwnedRacket(idx);
          Save.racketTier = idx;
          this.sound.play('win');
          this.showToast(en ? `Purchased & equipped ${rk.name}!` : `🎉 Đã mua & trang bị ${rk.name}!`);
          if (this.isMenuDemo && this.athletes[0]) this.athletes[0].applyRacketVisual(rk);
          this.renderShop();
        } else {
          this.showToast(en ? `Need ${rk.cost.toLocaleString()} Coins (you have ${Save.coins.toLocaleString()})` : `Cần ${rk.cost.toLocaleString()} Xu (bạn có ${Save.coins.toLocaleString()} Xu)`);
        }
      };
      frag.appendChild(card);
    });
    rGrid.innerHTML = '';
    rGrid.appendChild(frag);
  }

  renderShopShoeGrid(owned, eqIdx, en, cUnit) {
    const sGrid = document.getElementById('shoes-grid');
    if (!sGrid) return;
    const tierRank = { BASIC: 0, TOUR: 1, PRO: 2, LIMITED: 3, LEGEND: 4, MYTHIC: 5 };
    const q = (this._shoeQuery || '').trim().toLowerCase();
    const list = SHOE_TIERS
      .map((sh, idx) => ({ sh, idx }))
      .filter(({ sh, idx }) => {
        if (this._shoeFilter === 'OWNED' && !owned.has(idx)) return false;
        if (this._shoeFilter && this._shoeFilter !== 'ALL' && this._shoeFilter !== 'OWNED' && sh.tier !== this._shoeFilter) return false;
        if (this._shoeBrand && this._shoeBrand !== 'ALL' && sh.brand !== this._shoeBrand) return false;
        if (q && !sh.name.toLowerCase().includes(q) && !sh.brand.toLowerCase().includes(q) && !sh.tier.toLowerCase().includes(q)) return false;
        return true;
      });
    const sortMode = this._shoeSort || 'PRICE_ASC';
    list.sort((a, b) => {
      if (sortMode === 'SPD_DESC') return (b.sh.speedBonus || 0) - (a.sh.speedBonus || 0);
      if (sortMode === 'STAM_DESC') return (b.sh.staminaBonus || 0) - (a.sh.staminaBonus || 0);
      if (sortMode === 'PRICE_DESC') return b.sh.cost - a.sh.cost;
      if (sortMode === 'TIER') {
        const td = (tierRank[a.sh.tier] ?? 0) - (tierRank[b.sh.tier] ?? 0);
        return td !== 0 ? td : a.sh.cost - b.sh.cost;
      }
      return a.sh.cost - b.sh.cost;
    });

    const frag = document.createDocumentFragment();
    if (list.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'rkt-empty';
      empty.textContent = en ? 'No shoes match your filter.' : 'Không tìm thấy mẫu giày phù hợp.';
      frag.appendChild(empty);
      sGrid.innerHTML = '';
      sGrid.appendChild(frag);
      return;
    }

    list.forEach(({ sh, idx }) => {
      const isOwned = owned.has(idx);
      const isEq = (idx === eqIdx);
      const meta = SHOE_TIER_META[sh.tier] || SHOE_TIER_META.BASIC;
      const card = document.createElement('div');
      card.className = `racket-card tier-${sh.tier}` + (isEq ? ' equipped' : (isOwned ? ' owned' : ''));
      const spdVal = (sh.speedBonus || 0).toFixed(2);
      const stmVal = Math.round(sh.staminaBonus || 0);
      const recPct = Math.round((sh.stamRecBonus || 0) * 100);
      const btnCls = isEq ? 'active' : (isOwned ? 'equip' : 'buy');
      const btnTxt = isEq
        ? (en ? '✓ EQUIPPED' : '✓ ĐANG MANG')
        : (isOwned ? (en ? 'EQUIP' : 'MANG NGAY') : `${en ? 'BUY' : 'MUA'} • ${sh.cost.toLocaleString()} ${cUnit}`);
      card.innerHTML = `
        <div class="racket-thumb-wrap">
          <img src="${getShoePreviewSrc(sh, 'v=48')}" alt="${sh.name}" decoding="async" />
          <span class="racket-brand">${sh.brand}</span>
          <span class="rkt-tier-badge" style="color:${meta.color};border-color:${meta.color};background:${meta.bg};">${en ? meta.label : meta.labelVi}</span>
        </div>
        <div class="racket-name">${sh.name}</div>
        <div class="racket-specs">
          <span>${en ? 'Speed' : 'Tốc'}: <b>+${spdVal}</b></span>
          <span>${en ? 'Stam' : 'TL'}: <b>+${stmVal}</b></span>
          <span style="grid-column:1 / -1;">${en ? 'Stam Regen' : 'Hồi TL'}: <b>+${recPct}%</b></span>
        </div>
        <button class="racket-act-btn ${btnCls}" data-shoe-idx="${idx}">${btnTxt}</button>
      `;
      const actBtn = card.querySelector('button');
      actBtn.onclick = () => {
        if (isEq) return;
        if (isOwned) {
          Save.shoeTier = idx;
          this.sound.play('click');
          this.syncCustomPreview();
          if (this.isMenuDemo && this.athletes[0]) this.athletes[0].applyShoeVisual(sh);
          this.showToast(en ? `Equipped ${sh.name}!` : `Đã mang giày ${sh.name}!`);
          this.renderShop();
        } else if (Save.coins >= sh.cost) {
          Save.coins -= sh.cost;
          Save.addOwnedShoe(idx);
          Save.shoeTier = idx;
          this.sound.play('win');
          this.syncCustomPreview();
          if (this.isMenuDemo && this.athletes[0]) this.athletes[0].applyShoeVisual(sh);
          this.showToast(en ? `Purchased & equipped ${sh.name}!` : `🎉 Đã mua & mang giày ${sh.name}!`);
          this.renderShop();
        } else {
          this.showToast(en ? `Need ${sh.cost.toLocaleString()} Coins (you have ${Save.coins.toLocaleString()})` : `Cần ${sh.cost.toLocaleString()} Xu (bạn có ${Save.coins.toLocaleString()} Xu)`);
        }
      };
      frag.appendChild(card);
    });
    sGrid.innerHTML = '';
    sGrid.appendChild(frag);
  }

  renderShop() {
    const en = (this.lang === 'en');
    const cUnit = en ? 'Coins' : 'Xu';
    document.getElementById('shop-coins').textContent = `${en ? 'COINS' : 'XU'}: ${Save.coins.toLocaleString()}`;

    // TAB 1: RPG STATS (1 -> 99) + Live Equipped Racket & Shoe Combined Summary
    const eqRkt = RACKET_TIERS[Save.racketTier] || RACKET_TIERS[0];
    const eqShoe = SHOE_TIERS[Save.shoeTier] || SHOE_TIERS[0];
    const eqMeta = RACKET_TIER_META[eqRkt.tier] || RACKET_TIER_META.GAME;
    const eqShMeta = SHOE_TIER_META[eqShoe.tier] || SHOE_TIER_META.BASIC;
    const totAttrs = Save.getAttributes();
    const sumEl = document.getElementById('shop-equipped-summary');
    if (sumEl) {
      sumEl.innerHTML = `<div class="rkt-sum-bar" style="border-color:${eqMeta.color};">
        <div style="display:flex;flex-wrap:wrap;gap:6px 12px;align-items:center;">
          <span><span class="rkt-tier-badge inline" style="color:${eqMeta.color};border-color:${eqMeta.color};background:${eqMeta.bg};">${en ? eqMeta.label : eqMeta.labelVi}</span><b>${eqRkt.name}</b></span>
          <span><span class="rkt-tier-badge inline" style="color:${eqShMeta.color};border-color:${eqShMeta.color};background:${eqShMeta.bg};">👟 ${en ? eqShMeta.label : eqShMeta.labelVi}</span><b>${eqShoe.name}</b></span>
        </div>
        <div class="rkt-sum-stats">
          <span>${en ? 'Speed' : 'Tốc độ'}: <b>${totAttrs.moveSpeed.toFixed(2)}</b></span>
          <span>${en ? 'Power' : 'Lực đập'}: <b>${Math.round(totAttrs.smashPower * 100)}%</b></span>
          <span>${en ? 'Control' : 'Kiểm soát'}: <b>${Math.round(totAttrs.netPrecision * 100)}%</b></span>
          <span>${en ? 'Stamina' : 'Thể lực'}: <b>${totAttrs.maxStamina}</b></span>
          <span>${en ? 'Regen' : 'Hồi TL'}: <b>${Math.round(totAttrs.staminaRecovery * 100)}%</b></span>
        </div>
      </div>`;
    }
    const box = document.getElementById('shop-stats');
    if (box) {
      box.innerHTML = '';
      const items = [
        ['speed', en ? 'FOOTWORK SPEED' : 'TỐC ĐỘ CHẠY (SPEED)', 'blue'],
        ['smash', en ? 'SMASH POWER' : 'LỰC ĐẬP CẦU (SMASH)', 'red'],
        ['stamina', en ? 'STAMINA' : 'THỂ LỰC (STAMINA)', 'primary'],
        ['net', en ? 'SHOT CONTROL' : 'ĐỘ CHUẨN XÁC (CONTROL)', 'orange']
      ];
      items.forEach(([k, label, cls]) => {
        const lvl = Save.getStat(k);
        const cost = Save.upgradeCost(lvl);
        const pct = Math.max(4, Math.round((lvl / 99) * 100));
        const b = document.createElement('button');
        b.className = 'btn ' + cls;
        b.innerHTML = `
          <div class="shop-stat-top"><span>${label}</span><span>LV ${lvl}/99</span></div>
          <div class="shop-stat-bar"><div class="shop-stat-fill" style="width:${pct}%"></div></div>
          <div class="shop-stat-sub"><span>${lvl >= 99 ? (en ? 'MAXIMUM POWER' : 'ĐÃ ĐẠT TỐI ĐA') : (en ? 'Tap to upgrade' : 'Chạm để nâng cấp')}</span><b>${lvl >= 99 ? 'MAX' : `${cost} ${cUnit}`}</b></div>
        `;
        b.onclick = () => {
          if (lvl >= 99) return;
          if (Save.coins >= cost) {
            Save.coins -= cost;
            Save.setStat(k, lvl + 1);
            this.sound.play('click');
            this.renderShop();
          } else {
            this.showToast(en ? `Need ${cost} Coins (you have ${Save.coins})` : `Cần ${cost} Xu (bạn đang có ${Save.coins} Xu)`);
          }
        };
        box.appendChild(b);
      });
    }

    // TAB 2: 108 PRO RACKETS (8 Studio Photos + 100 Colorway Rackets) WITH TIER/BRAND/SORT/SEARCH FILTERS
    if (!this._rktFilter) this._rktFilter = 'ALL';
    if (!this._rktBrand) this._rktBrand = 'ALL';
    if (!this._rktSort) this._rktSort = 'TIER';
    if (this._rktQuery == null) this._rktQuery = '';

    const rToolbar = document.getElementById('rackets-toolbar');
    const owned = new Set(Save.ownedRackets);
    const eqIdx = Save.racketTier;
    if (rToolbar) {
      const counts = { ALL: RACKET_TIERS.length, OWNED: owned.size };
      RACKET_TIER_ORDER.forEach(tr => { counts[tr] = 0; });
      RACKET_TIERS.forEach(rk => { counts[rk.tier] = (counts[rk.tier] || 0) + 1; });
      const brands = ['ALL', ...new Set(RACKET_TIERS.map(r => r.brand))];
      rToolbar.innerHTML = `
        <div class="rkt-filter-row">
          <button class="rkt-chip ${this._rktFilter === 'ALL' ? 'active' : ''}" data-rkt-tier="ALL">${en ? 'ALL' : 'TẤT CẢ'} (${counts.ALL})</button>
          <button class="rkt-chip ${this._rktFilter === 'OWNED' ? 'active' : ''}" data-rkt-tier="OWNED">${en ? 'OWNED' : 'ĐÃ CÓ'} (${counts.OWNED})</button>
          ${RACKET_TIER_ORDER.map(tr => {
            const mt = RACKET_TIER_META[tr];
            const act = this._rktFilter === tr ? 'active' : '';
            return `<button class="rkt-chip ${act}" data-rkt-tier="${tr}" style="--tc:${mt.color};">${en ? mt.label : mt.labelVi} (${counts[tr]})</button>`;
          }).join('')}
        </div>
        <div class="rkt-search-row">
          <input type="text" id="rkt-search-inp" class="mp-input" value="${this._rktQuery.replace(/"/g, '&quot;')}" placeholder="${en ? 'Search racket (Astrox, Ryuga, Axforce...)' : 'Tìm tên vợt (Astrox, Ryuga, Axforce...)'}" />
          <select id="rkt-brand-sel" class="mp-input short">
            ${brands.map(br => `<option value="${br}" ${this._rktBrand === br ? 'selected' : ''}>${br === 'ALL' ? (en ? 'All Brands' : 'Tất cả hãng') : br}</option>`).join('')}
          </select>
          <select id="rkt-sort-sel" class="mp-input short">
            <option value="TIER" ${this._rktSort === 'TIER' ? 'selected' : ''}>${en ? 'Sort: Tier' : 'Xếp: Hạng'}</option>
            <option value="PWR_DESC" ${this._rktSort === 'PWR_DESC' ? 'selected' : ''}>${en ? 'Power ↓' : 'Lực đập ↓'}</option>
            <option value="SPD_DESC" ${this._rktSort === 'SPD_DESC' ? 'selected' : ''}>${en ? 'Speed ↓' : 'Tốc độ ↓'}</option>
            <option value="PRICE_ASC" ${this._rktSort === 'PRICE_ASC' ? 'selected' : ''}>${en ? 'Price ↑' : 'Giá ↑'}</option>
            <option value="PRICE_DESC" ${this._rktSort === 'PRICE_DESC' ? 'selected' : ''}>${en ? 'Price ↓' : 'Giá ↓'}</option>
          </select>
        </div>
      `;
      rToolbar.querySelectorAll('[data-rkt-tier]').forEach(btn => {
        btn.onclick = () => {
          this._rktFilter = btn.dataset.rktTier;
          this.sound.play('click');
          this.renderShop();
        };
      });
      const bSel = document.getElementById('rkt-brand-sel');
      if (bSel) bSel.onchange = () => { this._rktBrand = bSel.value; this.renderShop(); };
      const sSel = document.getElementById('rkt-sort-sel');
      if (sSel) sSel.onchange = () => { this._rktSort = sSel.value; this.renderShop(); };
      const qInp = document.getElementById('rkt-search-inp');
      if (qInp) {
        qInp.oninput = () => {
          this._rktQuery = qInp.value;
          const pos = qInp.selectionStart;
          this.renderShopRacketGrid(owned, eqIdx, en, cUnit);
          const cur = document.getElementById('rkt-search-inp');
          if (cur) { cur.focus(); try { cur.setSelectionRange(pos, pos); } catch {} }
        };
      }
    }
    this.renderShopRacketGrid(owned, eqIdx, en, cUnit);

    // TAB 3: 104 PRO BADMINTON SHOES WITH REAL STUDIO PHOTOS & PRICE-SCALED SPEED + STAMINA
    if (!this._shoeFilter) this._shoeFilter = 'ALL';
    if (!this._shoeBrand) this._shoeBrand = 'ALL';
    if (!this._shoeSort) this._shoeSort = 'TIER';
    if (this._shoeQuery == null) this._shoeQuery = '';

    const sToolbar = document.getElementById('shoes-toolbar');
    const ownedSh = new Set(Save.ownedShoes);
    const eqShIdx = Save.shoeTier;
    if (sToolbar) {
      const counts = { ALL: SHOE_TIERS.length, OWNED: ownedSh.size };
      SHOE_TIER_ORDER.forEach(tr => { counts[tr] = 0; });
      SHOE_TIERS.forEach(sk => { counts[sk.tier] = (counts[sk.tier] || 0) + 1; });
      const brands = ['ALL', ...new Set(SHOE_TIERS.map(r => r.brand))];
      sToolbar.innerHTML = `
        <div class="rkt-filter-row">
          <button class="rkt-chip ${this._shoeFilter === 'ALL' ? 'active' : ''}" data-shoe-tier="ALL">${en ? 'ALL' : 'TẤT CẢ'} (${counts.ALL})</button>
          <button class="rkt-chip ${this._shoeFilter === 'OWNED' ? 'active' : ''}" data-shoe-tier="OWNED">${en ? 'OWNED' : 'ĐÃ CÓ'} (${counts.OWNED})</button>
          ${SHOE_TIER_ORDER.map(tr => {
            const mt = SHOE_TIER_META[tr];
            const act = this._shoeFilter === tr ? 'active' : '';
            return `<button class="rkt-chip ${act}" data-shoe-tier="${tr}" style="--tc:${mt.color};">${en ? mt.label : mt.labelVi} (${counts[tr]})</button>`;
          }).join('')}
        </div>
        <div class="rkt-search-row">
          <input type="text" id="shoe-search-inp" class="mp-input" value="${this._shoeQuery.replace(/"/g, '&quot;')}" placeholder="${en ? 'Search shoe (65Z, Aerus, Blade, Claw...)' : 'Tìm tên giày (65Z, Aerus, Blade, Claw...)'}" />
          <select id="shoe-brand-sel" class="mp-input short">
            ${brands.map(br => `<option value="${br}" ${this._shoeBrand === br ? 'selected' : ''}>${br === 'ALL' ? (en ? 'All Brands' : 'Tất cả hãng') : br}</option>`).join('')}
          </select>
          <select id="shoe-sort-sel" class="mp-input short">
            <option value="TIER" ${this._shoeSort === 'TIER' ? 'selected' : ''}>${en ? 'Sort: Tier' : 'Xếp: Hạng'}</option>
            <option value="SPD_DESC" ${this._shoeSort === 'SPD_DESC' ? 'selected' : ''}>${en ? 'Speed ↓' : 'Tốc độ ↓'}</option>
            <option value="STAM_DESC" ${this._shoeSort === 'STAM_DESC' ? 'selected' : ''}>${en ? 'Stamina ↓' : 'Thể lực ↓'}</option>
            <option value="PRICE_ASC" ${this._shoeSort === 'PRICE_ASC' ? 'selected' : ''}>${en ? 'Price ↑' : 'Giá ↑'}</option>
            <option value="PRICE_DESC" ${this._shoeSort === 'PRICE_DESC' ? 'selected' : ''}>${en ? 'Price ↓' : 'Giá ↓'}</option>
          </select>
        </div>
      `;
      sToolbar.querySelectorAll('[data-shoe-tier]').forEach(btn => {
        btn.onclick = () => {
          this._shoeFilter = btn.dataset.shoeTier;
          this.sound.play('click');
          this.renderShop();
        };
      });
      const bSel = document.getElementById('shoe-brand-sel');
      if (bSel) bSel.onchange = () => { this._shoeBrand = bSel.value; this.renderShop(); };
      const sSel = document.getElementById('shoe-sort-sel');
      if (sSel) sSel.onchange = () => { this._shoeSort = sSel.value; this.renderShop(); };
      const qInp = document.getElementById('shoe-search-inp');
      if (qInp) {
        qInp.oninput = () => {
          this._shoeQuery = qInp.value;
          const pos = qInp.selectionStart;
          this.renderShopShoeGrid(ownedSh, eqShIdx, en, cUnit);
          const cur = document.getElementById('shoe-search-inp');
          if (cur) { cur.focus(); try { cur.setSelectionRange(pos, pos); } catch {} }
        };
      }
    }
    this.renderShopShoeGrid(ownedSh, eqShIdx, en, cUnit);

    // TAB 4: GACHA CRATE SPIN ARENA
    this.renderGachaArena(en, cUnit);

    // TAB 5: FULL CUSTOM ATHLETE STUDIO — 7 RICH CATEGORIES (LIVE 3D PREVIEW LEFT + CONTROLS RIGHT!)
    const cForm = document.getElementById('custom-athlete-form');
    if (cForm) {
      const c = Save.customAthlete;
      const cat = this._customCat || 'profile';
      const updateCustom = (patch, rebuildDemo = true) => {
        Save.setCustomAthlete(patch);
        this.sound.play('click');
        this.syncCustomPreview();
        if (rebuildDemo && this.isMenuDemo) this.startMenuExhibition();
        this.renderShop();
      };
      const cats = [
        { id: 'profile', lbl: en ? '🪪 Profile' : '🪪 Hồ sơ' },
        { id: 'body',    lbl: en ? '📏 Body' : '📏 Thể hình' },
        { id: 'head',    lbl: en ? '🧑 Hair/Face' : '🧑 Tóc & Mặt' },
        { id: 'kit',     lbl: en ? '👕 Kit' : '👕 Trang phục' },
        { id: 'acc',     lbl: en ? '🛡️ Gear 3D' : '🛡️ Phụ kiện 3D' },
        { id: 'gear',    lbl: en ? '🏸 Racket/Shoe' : '🏸 Vợt & Giày' },
        { id: 'style',   lbl: en ? '⚡ Style' : '⚡ Phong cách' }
      ];
      let paneHtml = '';
      if (cat === 'profile') {
        paneHtml = `
          <div class="ca-section">
            <div class="ca-lbl">${en ? 'ATHLETE NAME, JERSEY # & AGE' : 'TÊN VĐV, SỐ ÁO & TUỔI'}</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <input type="text" id="ca-name-inp" class="mp-input" style="flex:1 1 130px;" maxlength="14" value="${(c.name || '').replace(/"/g, '&quot;')}" placeholder="${en ? 'Your pro name...' : 'Nhập tên VĐV...'}" />
              <input type="number" id="ca-num-inp" class="mp-input" style="width:62px;" min="1" max="99" value="${c.jerseyNum || 7}" title="Jersey #" />
              <button class="btn-mini green" id="ca-save-name">${en ? 'SAVE' : 'LƯU'}</button>
            </div>
            <div class="ca-lbl" style="margin-top:4px;">${en ? 'REGION / FLAG (12 NATIONS • AUTO PRESET)' : 'QUỐC GIA / KHU VỰC (12 NƯỚC • TỰ ĐỔI DA & DÁNG)'}</div>
            <div class="chip-row" id="ca-flags">
              ${CUSTOM_FLAGS.map(fl => {
                const rp = REGION_PRESETS[fl];
                const lbl = rp ? (en ? rp.labelEn : rp.labelVi) : fl;
                return `<button class="chip-btn region-chip ${c.flag === fl ? 'active' : ''}" data-flag="${fl}" title="${lbl}">${fl} <span>${lbl}</span></button>`;
              }).join('')}
            </div>
            <div class="ca-lbl" style="margin-top:4px;">${en ? 'BASE MODEL / REGION' : 'DÁNG NGƯỜI & KHU VỰC GỐC'}</div>
            <div class="chip-row" id="ca-bases">
              ${(en ? ATHLETE_NAMES_EN : ATHLETE_NAMES).map((nm, i) => `<button class="chip-btn ${(c.baseIdx ?? 0) === i ? 'active' : ''}" data-base="${i}">${nm}</button>`).join('')}
            </div>
            <div class="ca-lbl" style="margin-top:4px;">${t('domHandLbl', this.lang)}</div>
            <div class="chip-row" id="ca-hands">
              <button class="chip-btn ${(c.dominantHand || 'R') === 'R' ? 'active' : ''}" data-hand="R">👉 ${t('handRight', this.lang)}</button>
              <button class="chip-btn ${c.dominantHand === 'L' ? 'active' : ''}" data-hand="L">👈 ${t('handLeft', this.lang)}</button>
            </div>
          </div>`;
      } else if (cat === 'body') {
        paneHtml = `
          <div class="ca-section">
            <div class="ca-lbl">${en ? 'BODY PROPORTIONS & SHOULDERS' : 'CHIỀU CAO, THỂ HÌNH & VAI'}</div>
            <label class="mixer-row">
              <span>${en ? 'Height' : 'Chiều cao'}</span>
              <input type="range" id="ca-height" min="160" max="198" step="1" value="${c.heightCm || 178}" />
              <b id="ca-height-val">${c.heightCm || 178}cm</b>
            </label>
            <label class="mixer-row">
              <span>${en ? 'Build' : 'Thể hình'}</span>
              <input type="range" id="ca-build" min="88" max="114" step="2" value="${Math.round((c.build || 1.0) * 100)}" />
              <b id="ca-build-val">${Math.round((c.build || 1.0) * 100)}%</b>
            </label>
            <label class="mixer-row">
              <span>${en ? 'Shoulders' : 'Độ rộng vai'}</span>
              <input type="range" id="ca-shoulder" min="90" max="110" step="2" value="${Math.round((c.shoulderScale || 1.0) * 100)}" />
              <b id="ca-shoulder-val">${Math.round((c.shoulderScale || 1.0) * 100)}%</b>
            </label>
            <div class="ca-lbl" style="margin-top:4px;">${en ? 'SKIN TONE (8 SHADES)' : 'MÀU DA (8 TÔNG)'}</div>
            <div class="chip-row" id="ca-skins">
              ${CUSTOM_SKINS.map((sk, i) => `<button class="chip-btn ${(c.skinIdx || 0) === i ? 'active' : ''}" data-skin="${i}">${sk.name}</button>`).join('')}
            </div>
          </div>`;
      } else if (cat === 'head') {
        paneHtml = `
          <div class="ca-section">
            <div class="ca-lbl">${en ? 'HAIR COLOR (8 SHADES)' : 'MÀU TÓC (8 TÔNG)'}</div>
            <div class="swatch-row" id="ca-hairs">
              ${CUSTOM_HAIRS.map((hr, i) => `<button class="swatch-btn ${c.hairHex === hr.hex ? 'active' : ''}" data-hridx="${i}" title="${hr.name}" style="background:${hr.hex || 'linear-gradient(135deg,#111827,#4b5563)'};"></button>`).join('')}
            </div>
            <div class="ca-lbl" style="margin-top:6px;">${en ? 'HEADBAND COLOR (10)' : 'BĂNG TRÁN & MÀU (10)'}</div>
            <div class="chip-row"><button class="chip-btn ${c.headband !== false ? 'active' : ''}" data-acc="headband">${c.headband !== false ? '✓ ' : ''}${en ? 'Headband' : 'Đeo băng trán'}</button></div>
            <div class="swatch-row" id="ca-bands">
              ${CUSTOM_BANDS.map(hex => `<button class="swatch-btn ${c.headbandHex === hex ? 'active' : ''}" data-bhex="${hex}" style="background:${hex};"></button>`).join('')}
            </div>
            <div class="ca-lbl" style="margin-top:6px;">${en ? 'SPORTS GLASSES & FRAME' : 'KÍNH THỂ THAO & MÀU GỌNG'}</div>
            <div class="chip-row"><button class="chip-btn ${c.glasses ? 'active' : ''}" data-acc="glasses">${c.glasses ? '✓ ' : ''}${en ? 'Sports Glasses' : 'Đeo kính thể thao'}</button></div>
            <div class="swatch-row">
              ${CUSTOM_GLASSES_FRAMES.map(hex => `<button class="swatch-btn ${c.glassesHex === hex ? 'active' : ''}" data-ghex="${hex}" style="background:${hex};"></button>`).join('')}
            </div>
          </div>`;
      } else if (cat === 'kit') {
        paneHtml = `
          <div class="ca-section">
            <div class="ca-lbl">${en ? 'JERSEY COLOR (14 PRO)' : 'MÀU ÁO ĐẤU (14 MÀU PRO)'}</div>
            <div class="swatch-row" id="ca-jerseys">
              ${CUSTOM_JERSEYS.map((j, i) => `<button class="swatch-btn ${c.jerseyHex === j.hex ? 'active' : ''}" data-jidx="${i}" title="${j.name}" style="background:${j.hex || 'linear-gradient(135deg,#d92626,#1d6fe8,#e8a416)'};"></button>`).join('')}
            </div>
            <div class="ca-lbl" style="margin-top:6px;">${en ? 'SHORTS / SKIRT COLOR (8)' : 'MÀU QUẦN / VÁY (8 MÀU)'}</div>
            <div class="swatch-row" id="ca-shorts">
              ${CUSTOM_SHORTS.map((sh, i) => `<button class="swatch-btn ${c.shortsHex === sh.hex ? 'active' : ''}" data-shidx="${i}" title="${sh.name}" style="background:${sh.hex || 'linear-gradient(135deg,#111827,#475569)'};"></button>`).join('')}
            </div>
          </div>`;
      } else if (cat === 'acc') {
        paneHtml = `
          <div class="ca-section">
            <div class="ca-lbl">${en ? '3D PRO ACCESSORIES (TOGGLE & COLOR)' : 'PHỤ KIỆN 3D THI ĐẤU (BẬT/TẮT & MÀU)'}</div>
            <div class="ca-toggle-grid">
              <button class="chip-btn ${c.wristbands ? 'active' : ''}" data-acc="wristbands">${c.wristbands ? '✓ ' : ''}${en ? 'Wristbands' : 'Băng cổ tay'}</button>
              <button class="chip-btn ${c.armSleeve ? 'active' : ''}" data-acc="armSleeve">${c.armSleeve ? '✓ ' : ''}${en ? 'Arm Sleeve' : 'Ống tay bảo hộ'}</button>
              <button class="chip-btn ${c.kneeBrace ? 'active' : ''}" data-acc="kneeBrace">${c.kneeBrace ? '✓ ' : ''}${en ? 'Knee Brace' : 'Băng gối'}</button>
              <button class="chip-btn ${c.ankleWrap ? 'active' : ''}" data-acc="ankleWrap">${c.ankleWrap ? '✓ ' : ''}${en ? 'Ankle Wrap' : 'Băng cổ chân'}</button>
            </div>
            <div class="ca-lbl" style="margin-top:4px;">${en ? 'WRISTBAND COLOR' : 'MÀU BĂNG CỔ TAY'}</div>
            <div class="swatch-row">${CUSTOM_BANDS.slice(0, 6).map(hex => `<button class="swatch-btn ${c.wristbandHex === hex ? 'active' : ''}" data-wbhex="${hex}" style="background:${hex};"></button>`).join('')}</div>
            <div class="ca-lbl" style="margin-top:4px;">${en ? 'SLEEVE / KNEE / ANKLE COLOR' : 'MÀU ỐNG TAY / GỐI / CỔ CHÂN'}</div>
            <div class="swatch-row">${CUSTOM_BANDS.slice(0, 6).map(hex => `<button class="swatch-btn ${c.sleeveHex === hex ? 'active' : ''}" data-slhex="${hex}" style="background:${hex};"></button>`).join('')}</div>
          </div>`;
      } else if (cat === 'gear') {
        const rt = RACKET_TIERS[Save.racketTier] || RACKET_TIERS[0];
        const st = SHOE_TIERS[Save.shoeTier] || SHOE_TIERS[0];
        paneHtml = `
          <div class="ca-section">
            <div class="ca-lbl">${en ? 'EQUIPPED PRO GEAR' : 'VỢT & GIÀY ĐANG MANG'}</div>
            <div class="inv-eq-chip"><img src="${getRacketPreviewSrc(rt, 'v=48')}" /><div class="inv-eq-copy"><span class="inv-eq-lbl">${en ? 'RACKET' : 'VỢT'}</span><span class="inv-eq-name">${rt.name}</span></div></div>
            <div class="inv-eq-chip"><img src="${getShoePreviewSrc(st, 'v=48')}" /><div class="inv-eq-copy"><span class="inv-eq-lbl">${en ? 'SHOES' : 'GIÀY'}</span><span class="inv-eq-name">${st.name}</span></div></div>
            <div style="display:flex;gap:6px;margin-top:6px;">
              <button class="btn blue small-btn" id="ca-go-rackets" style="flex:1;">🏸 ${en ? 'Rackets' : 'Đổi vợt'}</button>
              <button class="btn primary small-btn" id="ca-go-shoes" style="flex:1;">👟 ${en ? 'Shoes' : 'Đổi giày'}</button>
            </div>
          </div>`;
      } else {
        paneHtml = `
          <div class="ca-section">
            <div class="ca-lbl">${en ? 'PLAYSTYLE ARCHETYPE' : 'PHONG CÁCH THI ĐẤU'}</div>
            <div class="chip-row">
              ${CAREER_ARCHETYPES.map(a => `<button class="chip-btn ${(c.archetype || 'all_rounder') === a.id ? 'active' : ''}" data-arch="${a.id}">${a.icon} ${en ? a.nameEn : a.nameVi}</button>`).join('')}
            </div>
            <div class="ca-lbl" style="margin-top:6px;">${en ? 'SIGNATURE CELEBRATION' : 'KIỂU ĂN MỪNG'}</div>
            <div class="chip-row">
              ${CUSTOM_CELEBS.map(cb => `<button class="chip-btn ${(c.celebration || 'fist') === cb.id ? 'active' : ''}" data-celeb="${cb.id}">${en ? cb.en : cb.vi}</button>`).join('')}
            </div>
          </div>`;
      }

      cForm.innerHTML = `
        <div class="ca-cat-tabs" id="ca-cat-tabs">
          ${cats.map(ct => `<button type="button" class="ca-cat-btn ${cat === ct.id ? 'active' : ''}" data-cacat="${ct.id}">${ct.lbl}</button>`).join('')}
        </div>
        ${paneHtml}
        <button class="btn primary small-btn full-span" id="ca-apply-btn" style="margin-top:4px;">${en ? '✓ APPLY & PREVIEW ON COURT' : '✓ ÁP DỤNG & XEM TRÊN SÂN'}</button>
      `;

      cForm.querySelectorAll('[data-cacat]').forEach(b => b.onclick = () => { this.sound.play('click'); this._customCat = b.dataset.cacat; this.renderShop(); });
      const sn = cForm.querySelector('#ca-save-name');
      if (sn) sn.onclick = () => {
        const val = (cForm.querySelector('#ca-name-inp')?.value || '').trim().slice(0, 14);
        const num = Math.max(1, Math.min(99, +(cForm.querySelector('#ca-num-inp')?.value || 7)));
        updateCustom({ name: val, jerseyNum: num }, false);
        this.showToast(en ? `Saved: ${val || 'YOU'} #${num}` : `Đã lưu: ${val || 'BẠN'} #${num}`);
      };
      cForm.querySelectorAll('[data-flag]').forEach(b => b.onclick = () => {
        const fl = b.dataset.flag;
        const rp = REGION_PRESETS[fl];
        if (rp) {
          updateCustom({ flag: fl, skinIdx: rp.skinIdx, heightCm: rp.heightCm, build: rp.build, jerseyHex: rp.jerseyHex, headbandHex: rp.headbandHex }, true);
          this.showToast(`${fl} ${en ? rp.labelEn : rp.labelVi} • ${rp.heightCm}cm`);
        } else updateCustom({ flag: fl }, true);
      });
      cForm.querySelectorAll('[data-base]').forEach(b => b.onclick = () => updateCustom({ baseIdx: +b.dataset.base }, true));
      cForm.querySelectorAll('[data-hand]').forEach(b => b.onclick = () => updateCustom({ dominantHand: b.dataset.hand }, true));
      cForm.querySelectorAll('[data-skin]').forEach(b => b.onclick = () => updateCustom({ skinIdx: +b.dataset.skin }, true));
      cForm.querySelectorAll('[data-jidx]').forEach(b => b.onclick = () => updateCustom({ jerseyHex: CUSTOM_JERSEYS[+b.dataset.jidx].hex }, true));
      cForm.querySelectorAll('[data-shidx]').forEach(b => b.onclick = () => updateCustom({ shortsHex: CUSTOM_SHORTS[+b.dataset.shidx].hex }, true));
      cForm.querySelectorAll('[data-hridx]').forEach(b => b.onclick = () => updateCustom({ hairHex: CUSTOM_HAIRS[+b.dataset.hridx].hex }, true));
      cForm.querySelectorAll('[data-bhex]').forEach(b => b.onclick = () => updateCustom({ headbandHex: b.dataset.bhex, headband: true }, true));
      cForm.querySelectorAll('[data-ghex]').forEach(b => b.onclick = () => updateCustom({ glassesHex: b.dataset.ghex, glasses: true }, true));
      cForm.querySelectorAll('[data-wbhex]').forEach(b => b.onclick = () => updateCustom({ wristbandHex: b.dataset.wbhex, wristbands: true }, true));
      cForm.querySelectorAll('[data-slhex]').forEach(b => b.onclick = () => updateCustom({ sleeveHex: b.dataset.slhex, kneeHex: b.dataset.slhex, ankleHex: b.dataset.slhex }, true));
      cForm.querySelectorAll('[data-arch]').forEach(b => b.onclick = () => updateCustom({ archetype: b.dataset.arch }, false));
      cForm.querySelectorAll('[data-celeb]').forEach(b => b.onclick = () => updateCustom({ celebration: b.dataset.celeb }, false));
      cForm.querySelectorAll('[data-acc]').forEach(b => b.onclick = () => {
        const key = b.dataset.acc;
        const cur = key === 'headband' ? (c.headband !== false) : !!c[key];
        updateCustom({ [key]: !cur }, true);
      });
      const goR = cForm.querySelector('#ca-go-rackets');
      if (goR) goR.onclick = () => document.getElementById('tab-shop-rackets')?.click();
      const goS = cForm.querySelector('#ca-go-shoes');
      if (goS) goS.onclick = () => document.getElementById('tab-shop-shoes')?.click();
      const hSl = cForm.querySelector('#ca-height'), hVl = cForm.querySelector('#ca-height-val');
      if (hSl) {
        hSl.oninput = () => { hVl.textContent = `${hSl.value}cm`; Save.setCustomAthlete({ heightCm: +hSl.value }); this.syncCustomPreview(); };
        hSl.onchange = () => updateCustom({ heightCm: +hSl.value }, true);
      }
      const bSl = cForm.querySelector('#ca-build'), bVl = cForm.querySelector('#ca-build-val');
      if (bSl) {
        bSl.oninput = () => { bVl.textContent = `${bSl.value}%`; Save.setCustomAthlete({ build: (+bSl.value) / 100 }); this.syncCustomPreview(); };
        bSl.onchange = () => updateCustom({ build: (+bSl.value) / 100 }, true);
      }
      const shSl = cForm.querySelector('#ca-shoulder'), shVl = cForm.querySelector('#ca-shoulder-val');
      if (shSl) {
        shSl.oninput = () => { shVl.textContent = `${shSl.value}%`; Save.setCustomAthlete({ shoulderScale: (+shSl.value) / 100 }); this.syncCustomPreview(); };
        shSl.onchange = () => updateCustom({ shoulderScale: (+shSl.value) / 100 }, true);
      }
      cForm.querySelector('#ca-apply-btn').onclick = () => {
        const inpEl = cForm.querySelector('#ca-name-inp');
        if (inpEl) Save.setCustomAthlete({ name: inpEl.value.trim().slice(0, 14) });
        this.syncCustomPreview();
        this.sound.play('win');
        if (this.isMenuDemo) this.startMenuExhibition();
        this.showToast(en ? '✓ Custom Athlete applied to ALL modes!' : '✓ Đã áp dụng VĐV tùy chỉnh cho TẤT CẢ chế độ!');
      };
    }
    if (this.activeShopTab === 'custom') this.syncCustomPreview();
  }

  getLocalCustomMeta() {
    const c = Save.customAthlete;
    return {
      name: (c.name || '').slice(0, 14),
      flag: c.flag || '🇻🇳',
      baseIdx: (c.baseIdx ?? Save.athleteIdx) % 4,
      dominantHand: c.dominantHand === 'L' ? 'L' : 'R',
      heightCm: c.heightCm || 178,
      build: c.build || 1.0,
      shoulderScale: c.shoulderScale || 1.0,
      jerseyHex: c.jerseyHex || null,
      shortsHex: c.shortsHex || null,
      hairHex: c.hairHex || null,
      skinIdx: c.skinIdx || 0,
      headband: c.headband !== false,
      headbandHex: c.headbandHex || '#d92626',
      glasses: !!c.glasses,
      glassesHex: c.glassesHex || '#111827',
      wristbands: !!c.wristbands,
      wristbandHex: c.wristbandHex || '#f8fafc',
      armSleeve: !!c.armSleeve,
      sleeveHex: c.sleeveHex || '#182032',
      kneeBrace: !!c.kneeBrace,
      kneeHex: c.kneeHex || '#161d2e',
      ankleWrap: !!c.ankleWrap,
      ankleHex: c.ankleHex || '#111827',
      racketTier: Save.racketTier,
      shoeIdx: Save.shoeTier
    };
  }

  renderGachaArena(en, cUnit) {
    const el = document.getElementById('gacha-arena');
    if (!el) return;
    if (this._gachaSpinning) return; // Don't clobber active roulette animation!
    if (!this._selectedGachaBanner) this._selectedGachaBanner = 'racket';
    const activeBanner = getCrateById(this._selectedGachaBanner);
    const activeRates = activeBanner.rates || GACHA_RATE_TABLE;
    const stats = loadGachaStats();
    const lastHtml = stats.lastResults.slice(0, 8).map(r =>
      `<span class="gacha-hist-chip" style="--rc:${r.color};">${r.kind === 'shoe' ? '👟' : '🏸'} ${r.name.split(' ').slice(-2).join(' ')}</span>`
    ).join('');

    el.innerHTML = `
      <div class="gacha-hero-strip">
        <div style="text-align:left;">
          <b style="color:#ffd65a;font-size:13px;letter-spacing:0.4px;">🎲 ${en ? 'BWF PRO CRATE HALL (6 CRATES • RATE-UP)' : 'SẢNH RƯƠNG QUAY BWF PRO (6 HÒM • TĂNG TỶ LỆ)'}</b>
          <div style="font-size:10.5px;color:#b8d0e8;margin-top:2px;">${en ? 'Fair pricing • Rate-Up Crates boost rare odds (real RNG — never guaranteed!).' : 'Giá hợp lý • Rương cao cấp chỉ tăng tỷ lệ rơi đồ hiếm (quay ngẫu nhiên RNG thật!).'}</div>
        </div>
        <div class="gacha-hero-stats">
          <span>${en ? 'Pulls' : 'Đã quay'}: <b>${stats.totalPulls}</b></span>
          <span>Limited: <b style="color:#c084fc;">${stats.limitedPulled}</b></span>
          <span>Legend: <b>${stats.legendPulled}</b></span>
          <span class="myth">Mythic: <b>${stats.mythicPulled}</b></span>
        </div>
      </div>

      <div class="gacha-crate-grid">
        ${GACHA_CRATES.map(cr => `
          <div class="gacha-crate-card banner-${cr.id} ${this._selectedGachaBanner === cr.id ? 'selected-banner' : ''}" data-select-banner="${cr.id}" style="background:${cr.gradient};--crate-accent:${cr.accent};">
            <div class="gacha-banner-tag" style="color:${cr.accent};border-color:${cr.accent};">${en ? cr.tagEn : cr.tagVi}</div>
            <div class="gacha-promo-fan">
              ${(cr.promoImgs || []).map((src, i) => `<img src="${src}" class="gp-fan-${i}" alt="" decoding="async" />`).join('')}
            </div>
            <div class="gacha-crate-name">${cr.icon} ${en ? cr.nameEn : cr.nameVi}</div>
            <div class="gacha-crate-desc">${en ? cr.descEn : cr.descVi}</div>
            <div class="gacha-btn-row">
              <button class="gacha-spin-btn" data-gacha-crate="${cr.id}" data-gacha-cnt="1">
                <span>${en ? 'SPIN 1x' : 'QUAY 1x'}</span>
                <small>${cr.cost1.toLocaleString()} ${cUnit}</small>
              </button>
              <button class="gacha-spin-btn ten" data-gacha-crate="${cr.id}" data-gacha-cnt="10">
                <span>${en ? 'SPIN 10x (-10%)' : 'QUAY 10x (-10%)'}</span>
                <small>${cr.cost10.toLocaleString()} ${cUnit}</small>
              </button>
            </div>
          </div>
        `).join('')}
      </div>

      <div id="gacha-stage-box" class="gacha-stage-box" style="display:${this._lastGachaMarkup ? 'block' : 'none'};">${this._lastGachaMarkup || ''}</div>

      <div class="gacha-rate-box">
        <div class="gacha-rate-title">📊 ${en ? `DROP RATES: ${activeBanner.nameEn}` : `TỈ LỆ RƠI: ${activeBanner.nameVi}`} (100.00%)</div>
        <div class="gacha-rate-bar">
          ${activeRates.map(r => `<div style="width:${r.pct}%;background:${r.color};min-width:${r.pct < 1 ? '3px' : '0'};" title="${r.label}: ${r.pct}%"></div>`).join('')}
        </div>
        <div class="gacha-rate-grid" style="grid-template-columns:repeat(${Math.min(6, activeRates.length)}, minmax(0, 1fr));">
          ${activeRates.map(r => `
            <div class="gacha-rate-pill" style="--rc:${r.color};">
              <b>${r.pct.toFixed(r.pct < 1 ? 2 : 1)}%</b>
              <span>${en ? r.label : r.labelVi}</span>
            </div>
          `).join('')}
        </div>
        ${lastHtml ? `<div class="gacha-history-row">${lastHtml}</div>` : ''}
      </div>
    `;

    el.querySelectorAll('[data-select-banner]').forEach(card => {
      card.onclick = (ev) => {
        if (ev.target.closest('button')) return;
        this._selectedGachaBanner = card.dataset.selectBanner;
        this.sound.play('click');
        this.renderGachaArena(en, cUnit);
      };
    });
    el.querySelectorAll('[data-gacha-crate]').forEach(btn => {
      btn.onclick = () => {
        this._selectedGachaBanner = btn.dataset.gachaCrate;
        this.openGachaCrate(btn.dataset.gachaCrate, +btn.dataset.gachaCnt);
      };
    });
    this._bindGachaResultButtons();
  }

  _bindGachaResultButtons() {
    const el = document.getElementById('gacha-stage-box');
    if (!el) return;
    el.querySelectorAll('[data-gacha-equip-kind]').forEach(btn => {
      btn.onclick = () => {
        const kind = btn.dataset.gachaEquipKind;
        const idx = +btn.dataset.gachaEquipIdx;
        if (kind === 'shoe') {
          Save.addOwnedShoe(idx);
          Save.shoeTier = idx;
          this.syncCustomPreview();
          if (this.isMenuDemo && this.athletes[0]) this.athletes[0].applyShoeVisual(SHOE_TIERS[idx]);
          this.showToast(this.lang === 'en' ? `Equipped ${SHOE_TIERS[idx].name}!` : `✓ Đã mang giày ${SHOE_TIERS[idx].name}!`);
        } else {
          Save.addOwnedRacket(idx);
          Save.racketTier = idx;
          this.syncCustomPreview();
          if (this.isMenuDemo && this.athletes[0]) this.athletes[0].applyRacketVisual(RACKET_TIERS[idx]);
          this.showToast(this.lang === 'en' ? `Equipped ${RACKET_TIERS[idx].name}!` : `✓ Đã trang bị vợt ${RACKET_TIERS[idx].name}!`);
        }
        this.sound.play('win');
        btn.textContent = this.lang === 'en' ? '✓ EQUIPPED' : '✓ ĐÃ TRANG BỊ';
        btn.disabled = true;
      };
    });
  }

  openGachaCrate(crateId, count = 1) {
    if (this._gachaSpinning) return;
    const en = this.lang === 'en';
    const cUnit = en ? 'Coins' : 'Xu';
    const crate = GACHA_CRATES.find(c => c.id === crateId) || GACHA_CRATES[0];
    const cost = count >= 10 ? crate.cost10 : crate.cost1;
    if (Save.coins < cost) {
      this.sound.play('click');
      this.showToast(en
        ? `Need ${cost.toLocaleString()} Coins (you have ${Save.coins.toLocaleString()})`
        : `Cần ${cost.toLocaleString()} Xu (bạn đang có ${Save.coins.toLocaleString()} Xu)`);
      return;
    }

    Save.coins -= cost;
    const ownedRkts = new Set(Save.ownedRackets);
    const ownedShs = new Set(Save.ownedShoes);
    const pulls = [];
    let totalRefund = 0;
    for (let i = 0; i < count; i++) {
      const p = rollCrateItem(crateId);
      const isDup = p.kind === 'shoe' ? ownedShs.has(p.idx) : ownedRkts.has(p.idx);
      p.isDup = isDup;
      if (isDup) {
        totalRefund += p.refund;
      } else {
        if (p.kind === 'shoe') { ownedShs.add(p.idx); Save.addOwnedShoe(p.idx); }
        else { ownedRkts.add(p.idx); Save.addOwnedRacket(p.idx); }
      }
      pulls.push(p);
    }
    if (totalRefund > 0) Save.coins += totalRefund;
    recordGachaPulls(pulls);

    const coinEl = document.getElementById('shop-coins');
    if (coinEl) coinEl.textContent = `${en ? 'COINS' : 'XU'}: ${Save.coins.toLocaleString()}`;

    const stage = document.getElementById('gacha-stage-box');
    if (!stage) return;
    stage.style.display = 'block';

    if (count === 1) {
      const win = pulls[0];
      const decoys = [];
      for (let i = 0; i < 34; i++) decoys.push(i === 28 ? win : rollCrateItem(crateId));
      this._gachaSpinning = true;
      stage.innerHTML = `
        <div class="gacha-reel-viewport">
          <div class="gacha-reel-needle"></div>
          <div class="gacha-reel-strip" id="gacha-reel-strip">
            ${decoys.map(d => `
              <div class="gacha-reel-item" style="--rc:${d.color};">
                <img src="${d.imgSrc}" alt="" decoding="async" />
                <span>${d.item.name}</span>
              </div>
            `).join('')}
          </div>
        </div>
        <div id="gacha-win-slot"></div>
      `;
      const strip = document.getElementById('gacha-reel-strip');
      const vp = stage.querySelector('.gacha-reel-viewport');
      const cardStep = 114; // 106px width + 8px gap
      const vpW = (vp && vp.clientWidth) ? vp.clientWidth : 520;
      const targetX = -(28 * cardStep + 53 + 10 - vpW / 2 + (Math.random() - 0.5) * 44);
      const startTime = performance.now();
      const dur = 1800;
      let lastTickIdx = -1;
      let finished = false;
      const finishSpin = () => {
        if (finished) return;
        finished = true;
        if (strip) strip.style.transform = `translate3d(${targetX}px, 0, 0)`;
        this._gachaSpinning = false;
        if (tierRank(win.tier) >= 3) this.sound.play('win');
        const dupLine = win.isDup
          ? (en ? `Duplicate → Refunded +${win.refund.toLocaleString()} Coins` : `Trùng món → Hoàn +${win.refund.toLocaleString()} Xu`)
          : (en ? '✨ NEW ITEM ADDED TO LOCKER!' : '✨ MÓN MỚI! ĐÃ THÊM VÀO TỦ ĐỒ');
        const resultHtml = `
          <div class="gacha-result-banner" style="--rc:${win.color};--rg:${win.color}44;">
            <div class="gacha-res-left">
              <img src="${win.imgSrc}" alt="${win.item.name}" />
              <div class="gacha-res-info">
                <span class="tier-tag">${win.kind === 'shoe' ? '👟' : '🏸'} ${en ? win.label : win.labelVi}</span>
                <h4>${win.item.name}</h4>
                <p>${dupLine}</p>
              </div>
            </div>
            <button class="btn primary small-btn" data-gacha-equip-kind="${win.kind}" data-gacha-equip-idx="${win.idx}">
              ${en ? 'EQUIP NOW' : 'TRANG BỊ NGAY'}
            </button>
          </div>
        `;
        const vpEl = stage.querySelector('.gacha-reel-viewport');
        this._lastGachaMarkup = (vpEl ? vpEl.outerHTML : '') + resultHtml;
        this.renderGachaArena(en, cUnit);
      };
      const animTick = (now) => {
        if (finished) return;
        const u = Math.min(1, (now - startTime) / dur);
        const ease = 1 - Math.pow(1 - u, 4);
        const curX = targetX * ease;
        if (strip) strip.style.transform = `translate3d(${curX}px, 0, 0)`;
        const centerIdx = Math.floor((-curX + vpW / 2) / cardStep);
        if (centerIdx !== lastTickIdx && u < 0.99) {
          lastTickIdx = centerIdx;
          this.sound.play('click');
        }
        if (u < 1) requestAnimationFrame(animTick);
        else finishSpin();
      };
      requestAnimationFrame(animTick);
      setTimeout(finishSpin, dur + 250);
    } else {
      // 10x Multi-Pull staggered reveal grid!
      let best = pulls[0];
      pulls.forEach(p => { if (tierRank(p.tier) > tierRank(best.tier)) best = p; });
      if (tierRank(best.tier) >= 2) this.sound.play('win');
      else this.sound.play('click');
      const newCount = pulls.filter(p => !p.isDup).length;
      const sumHtml = `
        <div class="gacha-result-banner" style="--rc:${best.color};--rg:${best.color}44;margin-top:0;">
          <div class="gacha-res-left">
            <img src="${best.imgSrc}" alt="${best.item.name}" />
            <div class="gacha-res-info">
              <span class="tier-tag">🏆 ${en ? 'BEST PULL' : 'MÓN XỊN NHẤT'} • ${en ? best.label : best.labelVi}</span>
              <h4>${best.item.name}</h4>
              <p>${en ? `${newCount} new • Refunded +${totalRefund.toLocaleString()} ${cUnit}` : `${newCount} món mới • Hoàn trùng +${totalRefund.toLocaleString()} ${cUnit}`}</p>
            </div>
          </div>
          <button class="btn primary small-btn" data-gacha-equip-kind="${best.kind}" data-gacha-equip-idx="${best.idx}">
            ${en ? 'EQUIP BEST' : 'DÙNG MÓN XỊN'}
          </button>
        </div>
        <div class="gacha-multi-grid">
          ${pulls.map((p, i) => `
            <div class="gacha-pull-card" style="--rc:${p.color};--rg:${p.color}33;animation-delay:${i * 45}ms;">
              <img src="${p.imgSrc}" alt="${p.item.name}" />
              <div class="gp-tier">${p.kind === 'shoe' ? '👟' : '🏸'} ${en ? p.label : p.labelVi}</div>
              <div class="gp-name">${p.item.name}</div>
              <div class="gp-tag">${p.isDup ? `+${p.refund} ${cUnit}` : (en ? 'NEW!' : 'MỚI!')}</div>
            </div>
          `).join('')}
        </div>
      `;
      this._lastGachaMarkup = sumHtml;
      this.renderGachaArena(en, cUnit);
    }
  }

  // ---- LIVE 3D CHARACTER PREVIEW STUDIO (LEFT SIDE OF TẠO VĐV) ----
  ensureCustomPreview() {
    const cv = document.getElementById('custom-preview-canvas');
    if (!cv) return null;
    if (this._cp) return this._cp;
    const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 40);
    camera.position.set(0, 1.32, 3.25);
    camera.lookAt(0, 0.96, 0);

    const hemi = new THREE.HemisphereLight(0xf0f6ff, 0x253859, 1.65);
    const key = new THREE.DirectionalLight(0xfff7ea, 2.35);
    key.position.set(1.2, 3.0, 4.2);
    const fill = new THREE.DirectionalLight(0xdbeafe, 0.95);
    fill.position.set(-2.5, 1.8, 3.0);
    const rim = new THREE.DirectionalLight(0x35f5c6, 1.35);
    rim.position.set(-2.2, 2.8, -2.8);
    scene.add(hemi, key, fill, rim);

    // Sleek studio turntable pedestal ring
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(0.78, 0.86, 0.08, 36),
      new THREE.MeshStandardMaterial({ color: 0x0f1d33, roughness: 0.35, metalness: 0.55 })
    );
    base.position.y = -0.04;
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.78, 0.018, 12, 48),
      new THREE.MeshBasicMaterial({ color: 0x35f5c6 })
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.004;
    scene.add(base, ring);

    const pivot = new THREE.Group();
    scene.add(pivot);

    const cp = {
      renderer, scene, camera, pivot, actor: null, baseIdx: -1,
      yaw: 0.28, dragX: null, autoSpin: true, raf: 0, lastT: performance.now()
    };

    cv.addEventListener('pointerdown', (e) => {
      cp.dragX = e.clientX;
      cp.autoSpin = false;
      try { cv.setPointerCapture(e.pointerId); } catch {}
    });
    cv.addEventListener('pointermove', (e) => {
      if (cp.dragX == null) return;
      cp.yaw += (e.clientX - cp.dragX) * 0.012;
      cp.dragX = e.clientX;
    });
    const endDrag = () => { cp.dragX = null; };
    cv.addEventListener('pointerup', endDrag);
    cv.addEventListener('pointercancel', endDrag);

    const resetBtn = document.getElementById('ca-preview-reset');
    if (resetBtn) {
      resetBtn.onclick = () => { cp.yaw = 0.28; cp.autoSpin = true; this.sound.play('click'); };
    }

    this._cp = cp;
    return cp;
  }

  syncCustomPreview() {
    const shopEl = document.getElementById('shop-screen');
    if (!shopEl || !shopEl.classList.contains('active') || this.activeShopTab !== 'custom') return;
    const cp = this.ensureCustomPreview();
    if (!cp || !this.assets || !this.assets.racket) return;

    const c = Save.customAthlete;
    const baseIdx = (c.baseIdx ?? Save.athleteIdx) % 4;
    const pKey = ATHLETE_KEYS[baseIdx];
    if (!this.assets[pKey]) return;

    if (!cp.actor || cp.baseIdx !== baseIdx) {
      if (cp.actor) cp.pivot.remove(cp.actor.root);
      const demoAttrs = { moveSpeed: 4.5, smashPower: 1.0, netPrecision: 1.0, staminaRecovery: 1.0, maxStamina: 100 };
      cp.actor = new AthleteActor(this.assets[pKey], this.assets.racket.scene, -1, false, demoAttrs);
      cp.actor.modelKey = pKey;
      cp.actor.root.position.set(0, 0, 0);
      cp.actor.root.rotation.set(0, 0, 0);
      cp.pivot.add(cp.actor.root);
      cp.baseIdx = baseIdx;
      cp.actor.playUpperAnim('ReadyIdle', 0.01, 1.0);
    }

    cp.actor.applyCustomAppearance(c);
    cp.actor.applyRacketVisual(RACKET_TIERS[Save.racketTier]);
    cp.actor.applyShoeVisual(SHOE_TIERS[Save.shoeTier]);

    // Update overlay badges & specs under canvas
    const en = this.lang === 'en';
    const nameEl = document.getElementById('ca-preview-name');
    const handEl = document.getElementById('ca-preview-hand');
    const hintEl = document.getElementById('ca-preview-hint');
    const specsEl = document.getElementById('ca-preview-specs');
    if (nameEl) nameEl.textContent = `${c.flag || '🇻🇳'} ${(c.name || (en ? 'YOU' : 'BẠN')).toUpperCase()}`;
    if (handEl) handEl.textContent = c.dominantHand === 'L' ? (en ? '👈 LEFT HAND' : '👈 TAY TRÁI') : (en ? '👉 RIGHT HAND' : '👉 TAY PHẢI');
    if (hintEl) hintEl.textContent = en ? '↔ Drag to rotate 360°' : '↔ Kéo xoay 360°';
    if (specsEl) {
      const rkt = RACKET_TIERS[Save.racketTier] || RACKET_TIERS[0];
      const sh = SHOE_TIERS[Save.shoeTier] || SHOE_TIERS[0];
      specsEl.innerHTML = `
        <span>${(en ? ATHLETE_NAMES_EN : ATHLETE_NAMES)[baseIdx]}</span> •
        <span><b>${c.heightCm || 178}cm</b></span> •
        <span>${en ? 'Racket' : 'Vợt'}: <b>${rkt.name.split(' ').slice(-2).join(' ')}</b></span> •
        <span>${en ? 'Shoe' : 'Giày'}: <b>${sh.name.split(' ').slice(-2).join(' ')}</b></span>
      `;
    }

    if (!cp.raf) {
      cp.lastT = performance.now();
      const tick = (now) => {
        const sc = document.getElementById('shop-screen');
        if (!sc || !sc.classList.contains('active') || this.activeShopTab !== 'custom') {
          cp.raf = 0;
          return;
        }
        const dt = Math.min(0.05, (now - cp.lastT) / 1000);
        cp.lastT = now;
        const cv = cp.renderer.domElement;
        const w = Math.max(100, cv.clientWidth || 300);
        const h = Math.max(100, cv.clientHeight || 300);
        if (cv.width !== Math.round(w * cp.renderer.getPixelRatio()) || cv.height !== Math.round(h * cp.renderer.getPixelRatio())) {
          cp.renderer.setSize(w, h, false);
          cp.camera.aspect = w / h;
          cp.camera.updateProjectionMatrix();
        }
        if (cp.autoSpin && cp.dragX == null) cp.yaw += dt * 0.42;
        cp.pivot.rotation.y = cp.yaw;
        if (cp.actor && cp.actor.mixer) cp.actor.mixer.update(dt * 0.65);
        if (cp.actor && cp.actor.updateRacketSparkles) cp.actor.updateRacketSparkles(dt);
        if (cp.actor && cp.actor.updateShoeEffects) cp.actor.updateShoeEffects(dt);
        cp.renderer.render(cp.scene, cp.camera);
        cp.raf = requestAnimationFrame(tick);
      };
      cp.raf = requestAnimationFrame(tick);
    }
  }

  stopCustomPreview() {
    if (this._cp && this._cp.raf) {
      cancelAnimationFrame(this._cp.raf);
      this._cp.raf = 0;
    }
  }

  startMatch(mode, diff, tourIdx) {
    this.stopCustomPreview();
    this.isOnlineMatch = false;
    this.onlineIsHost = false;
    this.onlineSlot = 0;
    this.netRallyId = 0;
    this._guestRallyId = -1;
    this.netHistory = [];
    this.pendingInputs = [];
    this._guestPhysAccum = 0;
    this._hostPhysAccum = 0;
    this._reconcileOffset = new THREE.Vector2();
    this._shuttleVisualOffset = new THREE.Vector3();
    this._remoteWind = new THREE.Vector2();
    this._remoteVt = BASE_VT;
    this._lastGuestInputSentSeq = 0;
    this.isMenuDemo = false;
    this.mode = mode;
    this.difficulty = diff;
    this.tourIdx = tourIdx;
    this.isPaused = false;
    this.pendingImpacts = [];
    this.queuedShot = null;
    this.hitStopTimer = 0;

    // Auto-match authentic BWF Super 100/300/500/750/1000/Finals stadium per tournament!
    if (mode === 'Career' && TOURNAMENTS[tourIdx]) {
      this.applyArenaTheme(TOURNAMENTS[tourIdx].arenaIdx);
    } else if (mode === 'Knockout') {
      this.applyArenaTheme(Math.min(5, 3 + tourIdx)); // QF=S750, SF=S1000, Final=World Tour Finals!
    } else {
      this.applyArenaTheme(this.arenaThemeIdx);
    }

    this.athletes.forEach(a => {
      if (a.disposeCustomResources) a.disposeCustomResources();
      this.scene.remove(a.root);
    });
    this.athletes = [];
    if (this.renderer && this.renderer.renderLists) this.renderer.renderLists.dispose();

    const cust = Save.customAthlete;
    const pKey = ATHLETE_KEYS[(cust.baseIdx ?? Save.athleteIdx) % 4];
    const activeCMatch = mode === 'Career' ? getActiveMatchInfo(Save.career) : null;
    const oppKey = (activeCMatch && activeCMatch.opp?.model) ? activeCMatch.opp.model : (mode === 'Career' && TOURNAMENTS[tourIdx] ? TOURNAMENTS[tourIdx].model : (pKey === 'Athlete_Male_Blue' ? 'Athlete_Male_Red' : 'Athlete_Male_Blue'));
    const doubles = mode === 'Doubles';

    // 4-Tier Human-Like AI Profiles (Default = Normal / Quốc Gia!)
    const prof = AI_PROFILES[THREE.MathUtils.clamp(diff, 0, 3)];
    const diffStats = {
      moveSpeed: prof.moveSpeed,
      smashPower: prof.smashPower,
      netPrecision: prof.netPrec,
      staminaRecovery: prof.stamRec,
      maxStamina: prof.maxStam
    };

    const humanAttrs = mode === 'Career' ? Save.getCareerMatchAttrs() : Save.getAttributes();
    this.human = new AthleteActor(this.assets[pKey], this.assets.racket.scene, -1, true, humanAttrs);
    this.human.modelKey = pKey;
    this.human.applyCustomAppearance(cust);
    this.human.applyRacketVisual(RACKET_TIERS[Save.racketTier]);
    this.human.applyShoeVisual(SHOE_TIERS[Save.shoeTier]);
    this.opp1 = new AthleteActor(this.assets[oppKey], this.assets.racket.scene, 1, false, diffStats);
    this.opp1.modelKey = oppKey;
    const oppShoeId = diff >= 3 ? 'leg_va_olympic' : (diff === 2 ? 'yx_65z4_red' : (diff === 1 ? 'yx_pc65z3_nv' : 'yx_tokyo'));
    this.opp1.applyShoeVisual(SHOE_TIERS.find(s => s.id === oppShoeId) || SHOE_TIERS[1]);
    this.athletes.push(this.human, this.opp1);
    this.scene.add(this.human.root, this.opp1.root);
    this.opp1.primaryOpp = this.human;

    this.partnerActor = null;
    this.opp2 = null;
    this.doublesServeMgr.reset();
    this.doublesTeamState = 'ATTACK';
    this.partnerIsClaiming = false;
    this.waitingPartnerServe = false;
    this.powerGauge.cancel();
    this.aimCursor.set(0, 0);
    this.isAtLandingAimLock = false;
    this._aimLockShuttleVer = -1;
    this._aimLockTime = 0;
    this._aimLockHoldStick = false;
    this.touchChargeBtn = null;
    this.touchChargeDrag = false;
    if (doubles) {
      // Realistic player appearance in Doubles/Career/Knockout — match partner/opp modelKeys too
      const p2Key = ATHLETE_KEYS[(Save.athleteIdx + 2) % 4];
      const o2Key = ATHLETE_KEYS[(Save.athleteIdx + 3) % 4];
      const p2 = new AthleteActor(this.assets[p2Key], this.assets.racket.scene, -1, false, diffStats);
      p2.modelKey = p2Key;
      p2.applyShoeVisual(SHOE_TIERS.find(s => s.id === 'yx_aerusz2_mint') || SHOE_TIERS[2]);
      p2.isDoublesPartner = true; p2.isFrontDoubles = true; p2.primaryOpp = this.opp1;
      const o2 = new AthleteActor(this.assets[o2Key], this.assets.racket.scene, 1, false, diffStats);
      o2.modelKey = o2Key;
      o2.applyShoeVisual(SHOE_TIERS.find(s => s.id === 'ln_sonicboom5') || SHOE_TIERS[1]);
      o2.isFrontDoubles = true; o2.primaryOpp = this.human;
      o2.partner = this.opp1; this.opp1.partner = o2;
      this.partnerActor = p2;
      this.opp2 = o2;
      this.athletes.push(p2, o2);
      this.scene.add(p2.root, o2.root);
    }

    this.playerScore = 0; this.oppScore = 0;
    this.playerSets = 0; this.oppSets = 0;
    this.servingTeam = -1;
    this.intervalShown = false;
    this.isMatchOver = false;
    this.challengesLeft = 2;
    this.oppChallengesLeft = 2;
    this.shuttleWear = 100;
    this._warnedLowWear = false;
    if (this.shuttleDriftBias) this.shuttleDriftBias.set(0, 0);
    if (this.shuttleFeatherCtrl) applyShuttleFeatherWear(this.shuttleFeatherCtrl, 100);
    this.trainHits = 0; this.trainAttempts = 0;

    const p1Lbl = document.querySelector('.bwf-team.p1 .team-code');
    if (p1Lbl) {
      const custN = Save.customAthlete;
      p1Lbl.textContent = custN.name ? `${custN.flag || ''} ${custN.name.toUpperCase()}`.trim() : `${custN.flag || ''} ${t('you', this.lang)}`.trim();
    }
    const pingEl = document.getElementById('hud-ping-badge');
    if (pingEl) pingEl.style.display = 'none';
    document.getElementById('label-opp').textContent = (activeCMatch && activeCMatch.opp)
      ? `${activeCMatch.opp.flag || ''} ${activeCMatch.opp.name.toUpperCase()}`.trim()
      : (mode === 'Career' && TOURNAMENTS[tourIdx]
        ? TOURNAMENTS[tourIdx].opp.toUpperCase()
        : (mode === 'Knockout' ? this.koBracket.opps[tourIdx].split(' ')[0].toUpperCase() : t('opp', this.lang)));

    document.querySelectorAll('.overlay').forEach(el => el.classList.remove('active'));
    document.getElementById('hud-screen').classList.add('active');
    this.aimReticle.visible = true;
    this.trainingRing.visible = (mode === 'Training');
    this.impactMarker.visible = false;
    this.landingGroup.visible = false;

    this.refreshSettingsUI();
    this.refreshScoreboard();
    if (mode === 'Tutorial') {
      // TutorialManager orchestrates step-by-step drills directly!
      return;
    } else if (mode === 'Training') this.prepareTraining();
    else {
      this.showUmpireCall('0 - 0, LOVE ALL • PLAY!');
      this.prepareServe();
    }
  }

  // ---- ONLINE MULTIPLAYER (1v1 PvP) & CO-OP (2v2 CÙNG ĐỘI VS AI / 4 NGƯỜI) ----
  _resetOnlineRallyState() {
    this.netHistory = [];
    this.pendingInputs = [];
    this._guestPhysAccum = 0;
    this._hostPhysAccum = 0;
    this._reconcileOffset.set(0, 0);
    this._shuttleVisualOffset.set(0, 0, 0);
    this._lastGuestInputSentSeq = 0;
    this._guestShuttleVer = -1;
    this._optimisticShot = null;
    this._lastOptimisticShotId = null;
    this._guestQueuedShot = null;
    this.athletes.forEach(a => {
      if (!a) return;
      a.netInterpBuf = [];
      a._lastHostT = null;
      a._physX = a.root.position.x;
      a._physZ = a.root.position.z;
    });
  }

  _buildOnlineSnapshot(ev = null) {
    const ack = {};
    if (this.social && this.social.guestInputSeqs) {
      for (const slStr in this.social.guestInputSeqs) {
        ack[slStr] = this.social.guestInputSeqs[slStr];
      }
    }
    const snap = {
      r: this.isRallyActive ? 1 : 0,
      f: this.shuttleInFlight ? 1 : 0,
      ws: (this.inServeBoxPhase && !this.isRallyActive && !this.shuttleInFlight && !this.isMatchOver && !this.setBreakActive) ? 1 : 0,
      sr: ((this.servingTeam < 0 ? this.playerScore : this.oppScore) % 2 === 0) ? 1 : 0,
      ss: this._getCurrentServerSlotAndActor().slot,
      lt: this.shuttleLastTeam,
      rid: this.netRallyId,
      svId: this._shuttleVersion || 0,
      sp: [+this.shuttlePos.x.toFixed(3), +this.shuttlePos.y.toFixed(3), +this.shuttlePos.z.toFixed(3)],
      sv: [+this.shuttleVel.x.toFixed(3), +this.shuttleVel.y.toFixed(3), +this.shuttleVel.z.toFixed(3)],
      sc: [this.playerScore, this.oppScore, this.playerSets, this.oppSets, this.servingTeam],
      wear: Math.round(this.shuttleWear),
      ack,
      a: this.athletes.map(a => [
        +a.root.position.x.toFixed(2),
        +a.root.position.y.toFixed(2),
        +a.root.position.z.toFixed(2),
        +a.root.rotation.y.toFixed(2),
        +a.vel.x.toFixed(2),
        +a.vel.z.toFixed(2)
      ])
    };
    if (this.shuttleInFlight) {
      snap.vt = +this.effectiveVt.toFixed(3);
      if (this.arenaWind) {
        snap.w = [+this.arenaWind.x.toFixed(4), +this.arenaWind.z.toFixed(4)];
      }
    }
    if (this.umpireToss) {
      snap.us = this.umpireToss.serverSlot ?? 0;
      snap.ue = +this.umpireToss.elapsed.toFixed(2);
    }
    if (ev) snap.ev = ev;
    return snap;
  }

  recordNetHistory() {
    if (!this.isOnlineMatch || !this.onlineIsHost) return;
    const now = performance.now();
    this.netHistory.push({
      t: now,
      rallyId: this.netRallyId,
      shuttle: {
        x: this.shuttlePos.x,
        y: this.shuttlePos.y,
        z: this.shuttlePos.z,
        vx: this.shuttleVel.x,
        vy: this.shuttleVel.y,
        vz: this.shuttleVel.z,
        inFlight: this.shuttleInFlight,
        lastTeam: this.shuttleLastTeam
      },
      actors: this.athletes.map(a => ({
        x: a.root.position.x,
        y: a.root.position.y,
        z: a.root.position.z,
        rotY: a.root.rotation.y
      }))
    });
    while (this.netHistory.length > 0 && (now - this.netHistory[0].t) > NET_HISTORY_MS) {
      this.netHistory.shift();
    }
  }

  _shortestAngleLerp(a, b, t) {
    const diff = Math.atan2(Math.sin(b - a), Math.cos(b - a));
    return a + diff * t;
  }

  getInterpolatedHistory(targetTime, rallyId) {
    const buf = this.netHistory;
    if (!buf || buf.length === 0) return null;
    let first = null;
    let last = null;
    for (let i = 0; i < buf.length; i++) {
      const h = buf[i];
      if (h.rallyId !== rallyId) continue;
      if (!first) first = h;
      if (h.t >= targetTime && last) {
        const span = Math.max(0.001, h.t - last.t);
        const f = THREE.MathUtils.clamp((targetTime - last.t) / span, 0, 1);
        return {
          t: targetTime,
          rallyId,
          shuttle: {
            x: THREE.MathUtils.lerp(last.shuttle.x, h.shuttle.x, f),
            y: THREE.MathUtils.lerp(last.shuttle.y, h.shuttle.y, f),
            z: THREE.MathUtils.lerp(last.shuttle.z, h.shuttle.z, f),
            vx: THREE.MathUtils.lerp(last.shuttle.vx, h.shuttle.vx, f),
            vy: THREE.MathUtils.lerp(last.shuttle.vy, h.shuttle.vy, f),
            vz: THREE.MathUtils.lerp(last.shuttle.vz, h.shuttle.vz, f),
            inFlight: h.shuttle.inFlight && last.shuttle.inFlight,
            lastTeam: last.shuttle.lastTeam
          },
          actors: last.actors.map((a0, idx) => {
            const a1 = h.actors[idx] || a0;
            return {
              x: THREE.MathUtils.lerp(a0.x, a1.x, f),
              y: THREE.MathUtils.lerp(a0.y, a1.y, f),
              z: THREE.MathUtils.lerp(a0.z, a1.z, f),
              rotY: this._shortestAngleLerp(a0.rotY, a1.rotY, f)
            };
          })
        };
      }
      last = h;
    }
    return last || first;
  }

  _stepShuttleForward(posObj, velObj, dtSec, vt, windX = 0, windZ = 0) {
    if (dtSec <= 0) return;
    const safeVt = Math.max(3.0, vt || BASE_VT);
    const dragC = GRAVITY / (safeVt * safeVt);
    let rem = Math.min(dtSec, NET_SHUTTLE_MAX_EXTRAP_SEC);
    while (rem > 1e-4) {
      const step = Math.min(rem, NET_PHYSICS_DT);
      const spd = Math.hypot(velObj.x, velObj.y, velObj.z);
      const sub = spd > 45 ? 12 : 6;
      const sdt = step / sub;
      for (let i = 0; i < sub; i++) {
        stepShuttle(posObj, velObj, sdt, dragC);
        if (windX !== 0 || windZ !== 0) {
          const altFactor = THREE.MathUtils.clamp(posObj.y / 3.5, 0.15, 1.25);
          velObj.x += windX * altFactor * sdt;
          velObj.z += windZ * altFactor * sdt;
        }
        if (posObj.y <= 0.025) {
          posObj.y = 0.025;
          velObj.x = 0;
          velObj.y = 0;
          velObj.z = 0;
          return;
        }
      }
      rem -= step;
    }
  }

  _playRemoteHitFeedback(ev) {
    if (!ev || ev.kind === 'serve') return;
    this.shuttleTrail.clear();
    this.shuttleTrail.setShotStyle(ev.shot || 'Clear');
    const hitter = this.athletes[ev.ai];
    if (hitter && hitter !== this._getActorBySlot(this.onlineSlot)) {
      const anim = ev.shot === 'JumpSmash' ? 'JumpSmash'
        : (ev.shot === 'NetShot' || ev.shot === 'Drop' ? (ev.bh ? 'BackhandNetDrop' : 'ForehandNetDrop')
        : (ev.shot === 'Drive' ? (ev.bh ? 'BackhandDrive' : 'ForehandDrive')
        : (ev.bh ? 'BackhandClear' : 'ForehandOverhead')));
      hitter.playStrokeAnim(anim, ev.shot === 'JumpSmash' || !!ev.bh, 1.32, ev.bh ? 'backhand' : 'forehand');
    }
    this.sound.playHit(ev.shot || 'Clear', !!ev.bh, this.shuttlePos.x, 0.9, false, this.shuttlePos.z);
    const spdVal = document.getElementById('bwf-speed-val');
    const spdBox = document.getElementById('bwf-speed-box');
    if (spdVal && ev.kmh) spdVal.textContent = `${ev.kmh}`;
    if (spdBox && ev.kmh) spdBox.classList.toggle('hot', ev.kmh >= 260 || ev.shot === 'JumpSmash' || ev.shot === 'Smash');
  }

  applyReliableNetEvent(eventData) {
    if (!this.isOnlineMatch || this.onlineIsHost || !eventData) return;
    if (eventData.kind === 'REPLAY_START') {
      if (this.pointReplayEnabled && this.replayFrames.length >= 10) {
        this._replayScorerTeam = eventData.scorerTeam ?? -1;
        this.replayCamIdx = eventData.camIdx ?? 0;
        this.startPointReplay(true);
      }
      return;
    }
    if (eventData.kind === 'REPLAY_SKIP' || eventData.kind === 'REPLAY_END') {
      if (this.replayActive) this.finishPointReplay(true);
      return;
    }
    if (eventData.kind === 'SHUTTLE_SWAP') {
      if (this.isPaused) this.setPaused(false);
      if (this.replayActive) this.finishPointReplay(true);
      const srvAct = this._getActorBySlot(eventData.serverSlot ?? 0) || this.human;
      if (!this.umpireToss) this.startUmpireShuttleSwap(srvAct, null);
      return;
    }
    if (eventData.kind === 'SHUTTLE_SWAP_DONE') {
      this.shuttleWear = 100;
      this._warnedLowWear = false;
      this.shuttleDriftBias.set(0, 0);
      if (this.shuttleFeatherCtrl) applyShuttleFeatherWear(this.shuttleFeatherCtrl, 100);
      return;
    }
    if (eventData.kind === 'SET_BREAK' && eventData.stats) {
      const en = this.lang === 'en';
      this.setBreakActive = true;
      this.setSummaries.push({ setNum: eventData.setNum, pScore: eventData.pScore, oScore: eventData.oScore, winner: eventData.pScore > eventData.oScore ? -1 : 1, stats: eventData.stats });
      const kicker = document.getElementById('set-break-kicker');
      const scEl = document.getElementById('set-break-score');
      const pillEl = document.getElementById('set-break-sets');
      const insEl = document.getElementById('set-break-insight');
      const btnNext = document.getElementById('btn-next-set');
      if (kicker) kicker.textContent = en ? `SET ${eventData.setNum} COMPLETE` : `KẾT THÚC SET ${eventData.setNum}`;
      const flipSB = this.isOnlineMatch && !this.onlineIsHost && this.onlineSlot >= 2;
      const mySb = flipSB ? eventData.oScore : eventData.pScore;
      const oppSb = flipSB ? eventData.pScore : eventData.oScore;
      const mySetsSb = flipSB ? this.oppSets : this.playerSets;
      const oppSetsSb = flipSB ? this.playerSets : this.oppSets;
      if (scEl) scEl.textContent = `${mySb} - ${oppSb}`;
      if (pillEl) pillEl.textContent = en ? `SETS: ${mySetsSb} - ${oppSetsSb}` : `TỈ SỐ SET: ${mySetsSb} - ${oppSetsSb}`;
      if (insEl) insEl.textContent = this._buildInsightText(eventData.stats, mySb > oppSb, false, en);
      if (btnNext) btnNext.textContent = en ? 'WAITING FOR HOST...' : 'CHỜ CHỦ PHÒNG TIẾP TỤC...';
      this._renderStatsGrid('set-break-stats', eventData.stats, en);
      const sbEl = document.getElementById('set-break-screen');
      if (sbEl) sbEl.classList.add('active');
      return;
    }
    if (eventData.kind === 'SET_RESUME') {
      this.setBreakActive = false;
      const sbEl = document.getElementById('set-break-screen');
      if (sbEl) sbEl.classList.remove('active');
      return;
    }
    if (eventData.sc) {
      const sc = eventData.sc;
      if (this.playerScore !== sc[0] || this.oppScore !== sc[1] || this.playerSets !== sc[2] || this.oppSets !== sc[3] || this.servingTeam !== sc[4]) {
        this.playerScore = sc[0];
        this.oppScore = sc[1];
        this.playerSets = sc[2];
        this.oppSets = sc[3];
        this.servingTeam = sc[4];
        this.refreshScoreboard();
      }
    }
    if (eventData.kind === 'MATCH_END') {
      if (!this.isMatchOver) {
        this.playerSets = eventData.playerSets ?? this.playerSets;
        this.oppSets = eventData.oppSets ?? this.oppSets;
        // Host victory is inverted for guests on team 1
        const myTeamWon = this.onlineSlot >= 2 ? !eventData.matchWon : !!eventData.matchWon;
        this.finishMatch(myTeamWon);
      }
    } else if (eventData.kind === 'SERVE_RESET' && eventData.rid !== this._lastAppliedServeResetRid) {
      this._lastAppliedServeResetRid = eventData.rid;
      this._guestRallyId = eventData.rid;
      this.isRallyActive = false;
      this.shuttleInFlight = false;
      this._netWaitingServe = true;
      if (typeof eventData.sr === 'number') this._netServeRight = eventData.sr === 1;
      this.pendingInputs = [];
      this._guestQueuedShot = null;
      this._reconcileOffset.set(0, 0);
      this._shuttleVisualOffset.set(0, 0, 0);
      this._guestShuttleVer = -1;
      this._optimisticShot = null;
      this.athletes.forEach((a, idx) => {
        if (!a) return;
        a.netInterpBuf = [];
        a._lastHostT = null;
        const st = Array.isArray(eventData.a) ? eventData.a[idx] : null;
        if (st) {
          a._physX = st[0];
          a._physZ = st[2];
          a.root.position.set(st[0], st[1], st[2]);
          a.root.rotation.y = st[3];
          a.vel.set(0, 0, 0);
          if (this.replayActive && this.replaySavedState) {
            const rs = this.replaySavedState.athletes.find(x => x.a === a);
            if (rs) { rs.pos.set(st[0], st[1], st[2]); rs.rotY = st[3]; }
          }
        }
      });
    } else if (eventData.kind === 'SHOT_REJECT') {
      // Only clear optimistic shot if Host genuinely rejected THIS shotId (rally ended / double-hit / invalid)
      if (this._optimisticShot && (!eventData.shotId || eventData.shotId === this._optimisticShot.shotId)) {
        this._optimisticShot = null;
        if (eventData.sp && eventData.sv && (eventData.svId == null || eventData.svId >= this._guestShuttleVer)) {
          if (eventData.svId != null) this._guestShuttleVer = eventData.svId;
          this.shuttlePos.set(eventData.sp[0], eventData.sp[1], eventData.sp[2]);
          this.shuttleVel.set(eventData.sv[0], eventData.sv[1], eventData.sv[2]);
          this.shuttleLastTeam = eventData.lt ?? this.shuttleLastTeam;
          this.shuttleInFlight = !!eventData.f;
          this._shuttleVisualOffset.set(0, 0, 0);
          this._shuttleVersion = (this._shuttleVersion || 0) + 1;
        }
      }
    } else if ((eventData.kind === 'HIT' && eventData.ev) || eventData.kind === 'NET_CORD') {
      // Strictly ignore stale events from earlier rallies or older shuttle versions
      if (eventData.rid != null && eventData.rid < this._guestRallyId) return;
      const rallyUp = eventData.rid != null && eventData.rid > this._guestRallyId;
      if (rallyUp) this._guestRallyId = eventData.rid;
      if (!rallyUp && eventData.svId != null && eventData.svId < this._guestShuttleVer) return;

      this.isRallyActive = true;
      this._netWaitingServe = false;
      const isOwnConfirm = !!(eventData.ev && eventData.ev.shotId && eventData.ev.shotId === this._lastOptimisticShotId);
      if (isOwnConfirm) {
        this._optimisticShot = null;
      } else if (this._optimisticShot && eventData.svId != null && eventData.svId > this._optimisticShot.preSvId) {
        const myActR = this._getActorBySlot(this.onlineSlot);
        if (myActR && eventData.lt === myActR.teamSide) this._optimisticShot = null;
      }

      const isNewVer = rallyUp || (eventData.svId != null && eventData.svId > this._guestShuttleVer);
      if (isNewVer && eventData.sp && eventData.sv) {
        if (eventData.svId != null) this._guestShuttleVer = eventData.svId;
        if (eventData.vt) this._remoteVt = eventData.vt;
        if (Array.isArray(eventData.w) && eventData.w.length >= 2) this._remoteWind.set(eventData.w[0], eventData.w[1]);
        const isFastP2P = this.social && (this.social.transportMode === 'P2P' || this.social.transportMode === 'LOCAL') && this.social.pingMs != null && this.social.pingMs < 65;
        let ageMs = this.social.pingMs != null ? (this.social.pingMs * 0.5) : 0;
        if (!isFastP2P && eventData.t != null && this.social.isClockSynced()) {
          ageMs = this.social.getHostTimeNow() - eventData.t;
        }
        const oneWaySec = THREE.MathUtils.clamp(ageMs / 1000, 0, NET_SHUTTLE_MAX_EXTRAP_SEC);
        const projP = { x: eventData.sp[0], y: eventData.sp[1], z: eventData.sp[2] };
        const projV = { x: eventData.sv[0], y: eventData.sv[1], z: eventData.sv[2] };
        if (oneWaySec > 0.002) {
          this._stepShuttleForward(projP, projV, oneWaySec, this._remoteVt, this._remoteWind.x, this._remoteWind.y);
        }
        const dispX = this.shuttlePos.x + this._shuttleVisualOffset.x;
        const dispY = this.shuttlePos.y + this._shuttleVisualOffset.y;
        const dispZ = this.shuttlePos.z + this._shuttleVisualOffset.z;
        const err = Math.hypot(dispX - projP.x, dispY - projP.y, dispZ - projP.z);
        this.shuttlePos.set(projP.x, projP.y, projP.z);
        this.shuttleVel.set(projV.x, projV.y, projV.z);
        this.shuttleInFlight = true;
        this._shuttleVersion = (this._shuttleVersion || 0) + 1;
        if (eventData.lt != null) this.shuttleLastTeam = eventData.lt;
        else if (eventData.ev && this.athletes[eventData.ev.ai]) this.shuttleLastTeam = this.athletes[eventData.ev.ai].teamSide;
        if (isOwnConfirm || err <= 1.25) {
          this._shuttleVisualOffset.set(
            THREE.MathUtils.clamp(dispX - projP.x, -1.2, 1.2),
            THREE.MathUtils.clamp(dispY - projP.y, -1.2, 1.2),
            THREE.MathUtils.clamp(dispZ - projP.z, -1.2, 1.2)
          );
        } else {
          this._shuttleVisualOffset.set(0, 0, 0);
        }
      }
      if (eventData.kind === 'NET_CORD') {
        this.sound.play('net', 0.78, 1.0, 0, 'court');
        return;
      }
      if (isOwnConfirm) return;
      const evKey = `${eventData.rid}_${eventData.svId || 0}_${eventData.ev.ai}_${eventData.ev.shot}_${eventData.ev.kmh}`;
      if (this._lastPlayedHitKey !== evKey) {
        this._lastPlayedHitKey = evKey;
        this._playRemoteHitFeedback(eventData.ev);
      }
    }
  }

  _getGuestInterpDelayMs() {
    if (!this.social) return NET_INTERP_DELAY_P2P_MS;
    if (this.social.transportMode !== 'P2P' && this.social.transportMode !== 'LOCAL') {
      return NET_INTERP_DELAY_CLOUD_MS;
    }
    const rtt = this.social.pingMs != null ? this.social.pingMs : 40;
    return rtt > 110 ? NET_INTERP_DELAY_HIGH_P2P_MS : NET_INTERP_DELAY_P2P_MS;
  }

  _applyRemoteGuestPoseOnHost(remAct, gi, dt, nowPerf) {
    if (remAct._ignoreRemotePosUntil && nowPerf < remAct._ignoreRemotePosUntil) {
      remAct.moveInput.set(0, 0, 0);
      remAct.vel.set(0, 0, 0);
      return;
    }
    const ageMs = gi ? (nowPerf - gi.ts) : 9999;
    const isFresh = !!(gi && ageMs < NET_INPUT_TIMEOUT_MS);
    const hasPos = !!(isFresh && gi.x != null && gi.z != null && (gi.rid == null || gi.rid === this.netRallyId));
    if (hasPos) {
      const deadReckonSec = Math.min(0.12, Math.max(0, ageMs / 1000));
      let tx = gi.x + (gi.vx || 0) * deadReckonSec;
      let tz = gi.z + (gi.vz || 0) * deadReckonSec;
      tx = THREE.MathUtils.clamp(tx, -COURT.HALF_W_DOUBLES, COURT.HALF_W_DOUBLES);
      tz = remAct.teamSide < 0 ? THREE.MathUtils.clamp(tz, -COURT.HALF_L, -0.40) : THREE.MathUtils.clamp(tz, 0.40, COURT.HALF_L);
      const dx = tx - remAct.root.position.x;
      const dz = tz - remAct.root.position.z;
      const dist = Math.hypot(dx, dz);
      // Bounded smooth catch-up prevents teleport exploits while keeping Guest responsive at high ping
      const maxStep = Math.max(remAct.attrs.moveSpeed, 5.65) * 1.45 * dt;
      const blendStep = dist * (1 - Math.exp(-18 * dt));
      const moveLen = Math.min(dist, Math.max(blendStep, Math.min(dist, maxStep)));
      if (dist > 0.004) {
        remAct.root.position.x += (dx / dist) * moveLen;
        remAct.root.position.z += (dz / dist) * moveLen;
      }
      remAct._physX = remAct.root.position.x;
      remAct._physZ = remAct.root.position.z;
      remAct.vel.set(gi.vx || 0, 0, gi.vz || 0);
      if (gi.y != null && (gi.jmp || gi.y > 0.05)) {
        remAct.verticalY = THREE.MathUtils.clamp(gi.y, 0, 1.35);
        remAct.root.position.y = remAct.verticalY;
        remAct.isJumping = !!gi.jmp || remAct.verticalY > 0.08;
      } else if (!remAct.isSwinging && !remAct.isJumping) {
        remAct.verticalY = 0;
        remAct.root.position.y = 0;
      }
      if (gi.rY != null && !remAct.isSwinging) remAct.targetBodyRotY = gi.rY;
      return;
    }
    if (isFresh) {
      remAct.stepKinematics(gi.mx, gi.mz, dt, this.sound, false);
    } else {
      remAct.stepKinematics(0, 0, dt, null, false);
    }
  }

  _pushRemoteInterpSample(act, recvTime, hostT, st) {
    if (!act.netInterpBuf) act.netInterpBuf = [];
    const buf = act.netInterpBuf;
    const prev = buf.length > 0 ? buf[buf.length - 1] : null;
    let sampleT = recvTime;
    if (prev) {
      if (hostT != null && act._lastHostT != null) {
        const hostDt = hostT - act._lastHostT;
        if (hostDt <= 0) return;
        const expectedT = prev.t + THREE.MathUtils.clamp(hostDt, 4, 250);
        sampleT = Math.abs(recvTime - expectedT) > 120 ? recvTime : (expectedT * 0.8 + recvTime * 0.2);
      } else if (recvTime <= prev.t) {
        return;
      }
    }
    act._lastHostT = hostT;
    if (Math.hypot(st[0] - act.root.position.x, st[2] - act.root.position.z) > 2.2) {
      buf.length = 0;
      act.root.position.set(st[0], st[1], st[2]);
      act.root.rotation.y = st[3];
    }
    buf.push({
      t: sampleT,
      x: st[0],
      y: st[1],
      z: st[2],
      rotY: st[3],
      vx: st.length >= 6 ? st[4] : 0,
      vz: st.length >= 6 ? st[5] : 0
    });
    while (buf.length > NET_REMOTE_MAX_BUF || (buf.length > 2 && (sampleT - buf[0].t) > NET_REMOTE_BUF_MAX_AGE_MS)) {
      buf.shift();
    }
  }

  _sampleRemoteInterp(act, renderTime) {
    const buf = act.netInterpBuf;
    if (!buf || buf.length === 0) return null;
    if (buf.length === 1 || renderTime <= buf[0].t) return buf[0];
    const last = buf[buf.length - 1];
    if (renderTime >= last.t) {
      // Short bounded dead-reckoning avoids opponent freeze during high-ping packet jitter
      const overSec = Math.min(NET_REMOTE_MAX_EXTRAP_MS, renderTime - last.t) / 1000;
      if (overSec > 0.001 && (last.vx || last.vz)) {
        const ex = THREE.MathUtils.clamp(last.x + last.vx * overSec, -COURT.HALF_W_DOUBLES, COURT.HALF_W_DOUBLES);
        const ez = act.teamSide < 0
          ? THREE.MathUtils.clamp(last.z + last.vz * overSec, -COURT.HALF_L, -0.40)
          : THREE.MathUtils.clamp(last.z + last.vz * overSec, 0.40, COURT.HALF_L);
        return { x: ex, y: last.y, z: ez, rotY: last.rotY };
      }
      return last;
    }
    for (let i = buf.length - 1; i >= 1; i--) {
      const s1 = buf[i];
      const s0 = buf[i - 1];
      if (renderTime >= s0.t && renderTime <= s1.t) {
        const span = Math.max(0.001, s1.t - s0.t);
        const f = THREE.MathUtils.clamp((renderTime - s0.t) / span, 0, 1);
        return {
          x: THREE.MathUtils.lerp(s0.x, s1.x, f),
          y: THREE.MathUtils.lerp(s0.y, s1.y, f),
          z: THREE.MathUtils.lerp(s0.z, s1.z, f),
          rotY: this._shortestAngleLerp(s0.rotY, s1.rotY, f)
        };
      }
    }
    return last;
  }

  startOnlineMatch(room, mySlot, isHost) {
    if (this.social && typeof this.social.onCloseLobby === 'function') this.social.onCloseLobby();
    const isDoubles = room.mode !== '1v1';
    this.startMatch(isDoubles ? 'Doubles' : 'Singles', this.defaultDifficulty, 0);
    this.isOnlineMatch = true;
    this.onlineIsHost = isHost;
    this.onlineSlot = mySlot;
    this.onlineRoom = room;
    this.netRallyId = 0;
    this._guestRallyId = -1;
    this._lastPlayedHitKey = '';
    this._resetOnlineRallyState();
    if (!isHost) {
      // Guest never runs local duplicate serve or slows movement; Host owns serve & rally physics!
      this.waitingPlayerServe = false;
      this.waitingPartnerServe = false;
    }
    // Mark human-controlled remote slots, unify movement physics, and apply EVERY player's Custom Athlete & Racket!
    const myCustomLocal = this.getLocalCustomMeta();
    room.slots.forEach(s => {
      const slotCustom = (s.slot === mySlot) ? myCustomLocal : (s.custom || null);
      if (slotCustom && !s.isAI) {
        const desiredKey = ATHLETE_KEYS[(slotCustom.baseIdx ?? 0) % 4];
        const prevAct = this._getActorBySlot(s.slot);
        if (prevAct && prevAct.modelKey !== desiredKey && this.assets[desiredKey]) {
          const teamSide = s.slot >= 2 ? 1 : -1;
          const replacement = new AthleteActor(this.assets[desiredKey], this.assets.racket.scene, teamSide, s.slot === 0, { ...NET_ONLINE_PLAYER_STATS });
          replacement.modelKey = desiredKey;
          replacement.root.position.copy(prevAct.root.position);
          replacement.root.rotation.copy(prevAct.root.rotation);
          replacement.baseRotY = prevAct.baseRotY;
          replacement.targetBodyRotY = prevAct.targetBodyRotY;
          replacement.isDoublesPartner = (s.slot === 1);
          replacement.isFrontDoubles = (s.slot === 1 || s.slot === 3);
          const idxInList = this.athletes.indexOf(prevAct);
          this.scene.remove(prevAct.root);
          if (idxInList >= 0) this.athletes[idxInList] = replacement;
          this.scene.add(replacement.root);
          if (s.slot === 0) this.human = replacement;
          else if (s.slot === 1) this.partnerActor = replacement;
          else if (s.slot === 2) this.opp1 = replacement;
          else if (s.slot === 3) this.opp2 = replacement;
        }
      }
      const act = this._getActorBySlot(s.slot);
      if (act && s.id && !s.isAI) {
        act.isRemoteHuman = (s.slot !== 0);
        Object.assign(act.attrs, NET_ONLINE_PLAYER_STATS);
        act.stamina = act.attrs.maxStamina;
        if (slotCustom) {
          act.applyCustomAppearance(slotCustom);
          act.applyRacketVisual(RACKET_TIERS[Math.min(RACKET_TIERS.length - 1, Math.max(0, slotCustom.racketTier ?? 0))]);
          act.applyShoeVisual(SHOE_TIERS[Math.min(SHOE_TIERS.length - 1, Math.max(0, slotCustom.shoeIdx ?? 0))]);
        }
      }
    });
    if (this.opp1) this.opp1.primaryOpp = this.human;
    if (this.partnerActor) this.partnerActor.primaryOpp = this.opp1;
    if (this.opp2) { this.opp2.primaryOpp = this.human; this.opp2.partner = this.opp1; if (this.opp1) this.opp1.partner = this.opp2; }
    // Always display REAL player names with the local player's OWN team FIRST (left/top slot)!
    this._applyOnlineScoreboardNames();
    this.refreshScoreboard();
    const tag = room.mode === 'coop2v2' ? '🤝 CO-OP 2v2 ONLINE' : (isDoubles ? '🏆 ĐÁNH ĐÔI 2v2 ONLINE' : '⚔ ĐẤU 1v1 ONLINE');
    this.showBanner(`${tag} • PHÒNG ${room.code}`, '#4ee6ff');
  }

  _getOnlineTeamNames() {
    const room = this.onlineRoom;
    if (!room || !Array.isArray(room.slots)) return { myName: 'P1', oppName: 'P2', myTeam: -1 };
    const mySlot = this.onlineSlot || 0;
    const myTeam = mySlot >= 2 ? 1 : -1;
    const myCustomLocal = Save.customAthlete;
    const mySocialName = (this.social && this.social.myName) ? this.social.myName.trim() : '';
    const myAuthName = (typeof AuthCloud !== 'undefined' && AuthCloud.profile?.displayName) ? AuthCloud.profile.displayName.trim() : '';

    const fmtSlot = (s) => {
      const isMe = s.slot === mySlot;
      const cs = isMe ? myCustomLocal : s.custom;
      const rawName = (isMe
        ? (mySocialName || (cs && cs.name) || myAuthName || s.name)
        : ((cs && cs.name) || s.name)
      ) || `P${s.slot + 1}`;
      const flag = (cs && cs.flag) ? `${cs.flag} ` : '';
      return `${flag}${String(rawName).trim()}`.trim();
    };

    const myTeamSlots = room.slots.filter(s => (s.slot >= 2 ? 1 : -1) === myTeam && (s.id || s.isAI || s.slot === mySlot));
    const oppTeamSlots = room.slots.filter(s => (s.slot >= 2 ? 1 : -1) !== myTeam && (s.id || s.isAI));
    const myLabel = myTeamSlots.length ? myTeamSlots.map(fmtSlot).join(' / ') : (mySocialName || 'P1');
    const oppLabel = oppTeamSlots.length ? oppTeamSlots.map(fmtSlot).join(' / ') : (room.mode === 'coop2v2' ? 'BWF AI' : 'P2');
    return {
      myTeam,
      myName: myLabel.slice(0, 22).toUpperCase(),
      oppName: oppLabel.slice(0, 22).toUpperCase()
    };
  }

  _applyOnlineScoreboardNames() {
    if (!this.isOnlineMatch || !this.onlineRoom) return;
    const { myName, oppName } = this._getOnlineTeamNames();
    const p1CodeEl = document.querySelector('.bwf-team.p1 .team-code');
    const lblOpp = document.getElementById('label-opp');
    if (p1CodeEl) p1CodeEl.textContent = myName;
    if (lblOpp) lblOpp.textContent = oppName;
  }

  _getActorBySlot(slot) {
    if (slot === 0) return this.human;
    if (slot === 1) return this.partnerActor;
    if (slot === 2) return this.opp1;
    if (slot === 3) return this.opp2;
    return null;
  }

  handleRemoteShotCommand(slot, cmd) {
    if (!this.isOnlineMatch || !this.onlineIsHost || !cmd) return;
    // Allow Guest scorer to trigger synchronized FIFA-style Replay Skip!
    if (cmd.kind === 'REPLAY_SKIP' && this.replayActive) {
      const sender = this._getActorBySlot(slot);
      if (sender && sender.teamSide === this._replayScorerTeam) {
        this.social.sendReliableMatchEvent({ kind: 'REPLAY_SKIP' });
        this.finishPointReplay(true);
      }
      return;
    }
    // Synchronized Multiplayer Shuttle Swap: ONLY exact current server between points can request!
    if (cmd.kind === 'SHUTTLE_SWAP_REQ') {
      const sender = this._getActorBySlot(slot);
      if (!sender || this.umpireToss || this.isRallyActive || this.shuttleInFlight) return;
      const srvInfo = this._getCurrentServerSlotAndActor();
      const allowedSrv = this.mode === 'Doubles' ? (srvInfo.slot === slot) : (sender.teamSide === this.servingTeam);
      if (!allowedSrv) return;
      if (!cmd.allowAny && this.shuttleWear > 50) return;
      if (this.isPaused) this.setPaused(false);
      if (this.replayActive) {
        this.social.sendReliableMatchEvent({ kind: 'REPLAY_SKIP' });
        this.finishPointReplay(true);
      }
      this.startUmpireShuttleSwap(sender, null);
      this.social.sendReliableMatchEvent({ kind: 'SHUTTLE_SWAP', serverSlot: slot });
      this.social.sendHostSnapshot(this._buildOnlineSnapshot(), true);
      return;
    }
    const actor = this._getActorBySlot(slot);
    const sendReject = () => {
      if (cmd.shotId && this.social && typeof this.social.sendReliableMatchEvent === 'function') {
        this.social.sendReliableMatchEvent({
          kind: 'SHOT_REJECT',
          shotId: cmd.shotId,
          rid: this.netRallyId,
          svId: this._shuttleVersion || 0,
          lt: this.shuttleLastTeam,
          f: this.shuttleInFlight ? 1 : 0,
          sp: [+this.shuttlePos.x.toFixed(3), +this.shuttlePos.y.toFixed(3), +this.shuttlePos.z.toFixed(3)],
          sv: [+this.shuttleVel.x.toFixed(3), +this.shuttleVel.y.toFixed(3), +this.shuttleVel.z.toFixed(3)]
        });
      }
    };
    if (!actor || !this.isRallyActive || !this.shuttleInFlight) { sendReject(); return; }
    if (this.shuttleLastTeam === actor.teamSide) { sendReject(); return; }
    // Reject shots belonging to an earlier rally
    if (cmd.rallyId != null && cmd.rallyId !== this.netRallyId) { sendReject(); return; }

    const now = performance.now();
    const estRTT = this.social.getSlotRTT(slot);
    const viewDelay = THREE.MathUtils.clamp(cmd.viewDelayMs || 0, 0, 100);
    let rewindMs = estRTT * 0.5;
    if (typeof cmd.hostTime === 'number' && Number.isFinite(cmd.hostTime)) {
      const rawAge = now - cmd.hostTime;
      if (rawAge > NET_MAX_SHOT_AGE_MS) { sendReject(); return; }
      if (rawAge >= -25 && rawAge <= NET_MAX_REWIND_MS + 140) {
        rewindMs = Math.max(0, rawAge) + viewDelay * 0.5;
      }
    }
    rewindMs = THREE.MathUtils.clamp(rewindMs, 0, NET_MAX_REWIND_MS);

    const isAirCmd = !!cmd.isAirborne;
    const isDiveCmd = !!cmd.isDive;
    let shotType = isDiveCmd
      ? ((cmd.baseBtn === 'Drop') ? 'DiveRescueNet' : 'DiveRescue')
      : this._resolveShotType(cmd.baseBtn || 'Clear', !!cmd.isDragUp, isAirCmd);
    // Match Guest's exact ASSIST reach (OFF / ON / MAX) so legitimate Guest hits are NEVER dropped by Host!
    const allowedReach = Math.max(
      THREE.MathUtils.clamp(Number(cmd.reachScale) || 1.40, 1.30, 1.72),
      isDiveCmd ? 1.68 : 1.30
    );

    // Check rewound state first for lag compensation, then bounded reported pose, then bounded client contact, then live state
    let hitChk = null;
    let contactShuttlePos = null;
    const repTol = Math.min(2.85, Math.max(NET_REMOTE_POS_REPORT_TOLERANCE, (estRTT / 1000) * 6.5));
    const repPose = (Array.isArray(cmd.actorPos) && cmd.actorPos.length >= 3)
      ? { x: cmd.actorPos[0], y: cmd.actorPos[1], z: cmd.actorPos[2] }
      : null;
    const repRotY = (repPose && typeof cmd.actorRotY === 'number') ? cmd.actorRotY : actor.root.rotation.y;

    const past = this.getInterpolatedHistory(now - rewindMs, this.netRallyId);
    const actorIdx = this.athletes.indexOf(actor);
    let pastShuttle = null;
    if (past && past.shuttle.inFlight && past.shuttle.lastTeam !== actor.teamSide && actorIdx >= 0 && past.actors[actorIdx]) {
      pastShuttle = new THREE.Vector3(past.shuttle.x, past.shuttle.y, past.shuttle.z);
      const pastActor = past.actors[actorIdx];
      const rewoundChk = actor.checkPreciseHitboxAt(pastActor, pastActor.rotY, pastShuttle, shotType, allowedReach, isAirCmd);
      if (rewoundChk.canHit) {
        hitChk = rewoundChk;
        contactShuttlePos = pastShuttle;
      } else if (repPose) {
        const repDist = Math.hypot(repPose.x - pastActor.x, repPose.z - pastActor.z);
        if (repDist <= repTol) {
          const repChk = actor.checkPreciseHitboxAt(repPose, repRotY, pastShuttle, shotType, allowedReach, isAirCmd);
          if (repChk.canHit) {
            hitChk = repChk;
            contactShuttlePos = pastShuttle;
          }
        }
      }
    }
    if (!hitChk) {
      const liveChk = actor.checkPreciseHitbox(this.shuttlePos, shotType, allowedReach, isAirCmd);
      if (liveChk.canHit) {
        hitChk = liveChk;
      }
    }
    // Cross-device FPS-skew / assist-edge graceful acceptance: trust bounded shooter-side contact point
    if (!hitChk && repPose && Array.isArray(cmd.shuttlePos) && cmd.shuttlePos.length >= 3) {
      const cs = new THREE.Vector3(cmd.shuttlePos[0], cmd.shuttlePos[1], cmd.shuttlePos[2]);
      // Match Guest's net-kill allowance (up to -0.58m past tape) so tight net kills are NEVER rolled back!
      const onOwnHalf = cs.z * actor.teamSide > -0.58 && Math.abs(cs.z) <= 8.35 && Math.abs(cs.x) <= 4.35 && cs.y >= 0.04 && cs.y <= 3.55;
      const distLive = cs.distanceTo(this.shuttlePos);
      const distPast = pastShuttle ? cs.distanceTo(pastShuttle) : distLive;
      const maxSkew = Math.min(3.8, Math.max(1.85, (estRTT / 1000) * 8.5 + 0.9));
      if (onOwnHalf && Math.min(distLive, distPast) <= maxSkew) {
        const clientChk = actor.checkPreciseHitboxAt(repPose, repRotY, cs, shotType, Math.max(allowedReach, 1.48), isAirCmd);
        if (clientChk.canHit) {
          hitChk = clientChk;
          contactShuttlePos = cs;
        }
      }
    }
    if (!hitChk) { sendReject(); return; }
    // Sync Host's Guest actor to validated contact pose so shuttle launch origin matches Guest's screen 1:1!
    if (repPose && Math.hypot(repPose.x - actor.root.position.x, repPose.z - actor.root.position.z) <= repTol) {
      const clampedRx = THREE.MathUtils.clamp(repPose.x, -COURT.HALF_W_DOUBLES, COURT.HALF_W_DOUBLES);
      const clampedRz = actor.teamSide < 0
        ? THREE.MathUtils.clamp(repPose.z, -COURT.HALF_L, -0.40)
        : THREE.MathUtils.clamp(repPose.z, 0.40, COURT.HALF_L);
      actor.root.position.x = clampedRx;
      actor.root.position.z = clampedRz;
      actor._physX = clampedRx;
      actor._physZ = clampedRz;
      if (isAirCmd && repPose.y > 0.05) {
        actor.verticalY = THREE.MathUtils.clamp(repPose.y, 0, 1.35);
        actor.root.position.y = actor.verticalY;
        actor.isJumping = true;
      }
    }

    const powerRatio = cmd.powerResult && typeof cmd.powerResult.powerRatio === 'number' ? cmd.powerResult.powerRatio : 0.65;
    const remoteAimX = (typeof cmd.aimX === 'number' ? cmd.aimX : 0) * (actor.teamSide < 0 ? 1 : -1);
    const remoteAimY = typeof cmd.aimY === 'number' ? cmd.aimY : 0;
    const resolvedType = isDiveCmd ? shotType : hitChk.resolvedShot;
    const targetShotForCalc = resolvedType === 'DiveRescueNet' ? 'NetShot' : (resolvedType === 'DiveRescue' ? 'Lift' : resolvedType);
    const remoteTarget = this.computePlayerTarget(targetShotForCalc, powerRatio, actor.teamSide, remoteAimX, remoteAimY);
    // Launch IMMEDIATELY (0ms impactDelay) so Host broadcasts HIT right away with ZERO floor-race or rollback!
    this.executeStroke(actor, resolvedType, remoteTarget, cmd.powerResult || null, contactShuttlePos, cmd.shotId || null, true);
  }

  applyOnlineSnapshot(snap) {
    if (!this.isOnlineMatch || this.onlineIsHost || !snap) return;
    const recvTime = performance.now();
    const rallyChanged = snap.rid != null && snap.rid > this._guestRallyId;
    if (snap.rid != null && snap.rid < this._guestRallyId) return;
    if (rallyChanged) {
      this._guestRallyId = snap.rid;
      this._resetOnlineRallyState();
    }
    if (snap.sc && (this.playerScore !== snap.sc[0] || this.oppScore !== snap.sc[1] || this.playerSets !== snap.sc[2] || this.oppSets !== snap.sc[3] || this.servingTeam !== snap.sc[4])) {
      this.playerScore = snap.sc[0]; this.oppScore = snap.sc[1];
      this.playerSets = snap.sc[2]; this.oppSets = snap.sc[3];
      this.servingTeam = snap.sc[4];
      this._optimisticShot = null;
      this.refreshScoreboard();
    }

    const incomingSvId = snap.svId != null ? snap.svId : this._guestShuttleVer;
    // STRICTLY MONOTONIC: never rewind shuttle on duplicate/out-of-order NET_STATE!
    const isNewShuttleLaunch = rallyChanged || (incomingSvId > this._guestShuttleVer);
    const isOwnConfirmSnap = !!(snap.ev && snap.ev.shotId && snap.ev.shotId === this._lastOptimisticShotId);
    const myActSnap = this._getActorBySlot(this.onlineSlot);
    const myTeamSnap = myActSnap ? myActSnap.teamSide : -1;
    if (this._optimisticShot) {
      const confirmedByHost = isOwnConfirmSnap || (incomingSvId > this._optimisticShot.preSvId && snap.lt === myTeamSnap);
      const expired = recvTime > this._optimisticShot.until || !snap.r;
      if (confirmedByHost || expired) {
        this._optimisticShot = null;
      }
    }

    this.isRallyActive = !!snap.r;
    if (this.isRallyActive || !!snap.f) {
      this._netWaitingServe = false;
    } else if (typeof snap.ws === 'number') {
      this._netWaitingServe = snap.ws === 1;
    }
    if (typeof snap.sr === 'number') this._netServeRight = snap.sr === 1;
    if (typeof snap.ss === 'number') this._netServerSlot = snap.ss;
    // Backup snapshot sync for shuttle swap animation (works even if a reliable NET_EVENT dropped!)
    if (typeof snap.us === 'number') {
      if (this.isPaused) this.setPaused(false);
      if (this.replayActive) this.finishPointReplay(true);
      if (!this.umpireToss) {
        const srvActSnap = this._getActorBySlot(snap.us) || this.human;
        this.startUmpireShuttleSwap(srvActSnap, null);
        if (this.umpireToss && typeof snap.ue === 'number') {
          this.umpireToss.elapsed = Math.min(this.umpireToss.dur - 0.15, Math.max(0, snap.ue));
        }
      }
    }
    // Keep shuttle wear & 3D feather skirt 100% synced between Host and Guest (never 100% vs 10%!)
    if (typeof snap.wear === 'number' && !this.umpireToss) {
      const nextWear = THREE.MathUtils.clamp(snap.wear, 10, 100);
      if (Math.abs(nextWear - this.shuttleWear) >= 0.5) {
        this.shuttleWear = nextWear;
        if (nextWear > 50) this._warnedLowWear = false;
        if (this.shuttleFeatherCtrl && Math.abs(this.shuttleWear - this.shuttleFeatherCtrl.lastWear) >= 1.5) {
          applyShuttleFeatherWear(this.shuttleFeatherCtrl, this.shuttleWear);
        }
      }
    }
    if (!this._optimisticShot) {
      this.shuttleInFlight = !!snap.f;
      if (rallyChanged || incomingSvId >= this._guestShuttleVer) {
        this.shuttleLastTeam = snap.lt ?? this.shuttleLastTeam;
      }
    }

    // Prefer ultra-stable 5-sample min RTT/2 on fast P2P links so clock-sync jitter never pops shuttle back & forth!
    const isFastP2P = this.social && (this.social.transportMode === 'P2P' || this.social.transportMode === 'LOCAL') && this.social.pingMs != null && this.social.pingMs < 65;
    let ageMs = this.social.pingMs != null ? (this.social.pingMs * 0.5) : 0;
    if (!isFastP2P && snap.t != null && this.social.isClockSynced()) {
      ageMs = this.social.getHostTimeNow() - snap.t;
    }
    const ageSec = THREE.MathUtils.clamp(ageMs / 1000, 0, NET_SHUTTLE_MAX_EXTRAP_SEC);
    if (snap.vt) this._remoteVt = snap.vt;
    if (snap.w) this._remoteWind.set(snap.w[0], snap.w[1]);

    const sp = snap.sp, sv = snap.sv;
    // Ignore stale pre-hit shuttle snapshots while optimistic local hit is awaiting Host confirmation.
    // During same-svId deterministic flight, DO NOT overwrite shuttleVel or snap shuttlePos on 30Hz packet jitter!
    if (sp && sv && !this._optimisticShot && (rallyChanged || incomingSvId >= this._guestShuttleVer)) {
      const projP = { x: sp[0], y: sp[1], z: sp[2] };
      const projV = { x: sv[0], y: sv[1], z: sv[2] };
      if (this.shuttleInFlight && ageSec > 0.002) {
        this._stepShuttleForward(projP, projV, ageSec, this._remoteVt, this._remoteWind.x, this._remoteWind.y);
      }
      this._tmpProj.set(projP.x, projP.y, projP.z);
      const dispX = this.shuttlePos.x + this._shuttleVisualOffset.x;
      const dispY = this.shuttlePos.y + this._shuttleVisualOffset.y;
      const dispZ = this.shuttlePos.z + this._shuttleVisualOffset.z;
      const err = Math.hypot(dispX - projP.x, dispY - projP.y, dispZ - projP.z);

      if (isNewShuttleLaunch || !this.shuttleInFlight) {
        this._guestShuttleVer = incomingSvId;
        this.shuttlePos.copy(this._tmpProj);
        this.shuttleVel.set(projV.x, projV.y, projV.z);
        this._shuttleVersion = (this._shuttleVersion || 0) + 1;
        // Smooth blend on new hit/confirm instead of hard-snapping!
        if (this.shuttleInFlight && (isOwnConfirmSnap || err <= 1.25)) {
          this._shuttleVisualOffset.set(
            THREE.MathUtils.clamp(dispX - projP.x, -1.2, 1.2),
            THREE.MathUtils.clamp(dispY - projP.y, -1.2, 1.2),
            THREE.MathUtils.clamp(dispZ - projP.z, -1.2, 1.2)
          );
        } else {
          this._shuttleVisualOffset.set(0, 0, 0);
        }
      } else if (err > NET_SHUTTLE_SNAP_ERR) {
        // Rare severe desync recovery only (e.g. backgrounded tab)
        this.shuttlePos.copy(this._tmpProj);
        this.shuttleVel.set(projV.x, projV.y, projV.z);
        this._shuttleVisualOffset.set(0, 0, 0);
      } else if (err > NET_SHUTTLE_SOFT_ERR) {
        // Gentle 18% drift pull preserving visual continuity — ZERO 30Hz sawtooth jitter!
        const nx = THREE.MathUtils.lerp(this.shuttlePos.x, projP.x, 0.18);
        const ny = THREE.MathUtils.lerp(this.shuttlePos.y, projP.y, 0.18);
        const nz = THREE.MathUtils.lerp(this.shuttlePos.z, projP.z, 0.18);
        this.shuttlePos.set(nx, ny, nz);
        this._shuttleVisualOffset.set(
          THREE.MathUtils.clamp(dispX - nx, -0.85, 0.85),
          THREE.MathUtils.clamp(dispY - ny, -0.85, 0.85),
          THREE.MathUtils.clamp(dispZ - nz, -0.85, 0.85)
        );
      }
    }

    if (snap.a) {
      const myAct = this._getActorBySlot(this.onlineSlot);
      snap.a.forEach((st, i) => {
        const act = this.athletes[i];
        if (!act) return;
        if (!act.netTargetPos) act.netTargetPos = new THREE.Vector3(st[0], st[1], st[2]);
        else act.netTargetPos.set(st[0], st[1], st[2]);
        act.netTargetRotY = st[3];
        if (act === myAct) {
          // STRICT LOCAL POSITION AUTHORITY FOR GUEST:
          // Only snap Guest ONCE per new serve reset BEFORE shuttle is in flight — NEVER mid-rally or at point end!
          const needServeSnap = (snap.rid != null && snap.rid !== this._lastAppliedServeResetRid) && !this.isRallyActive && !this.shuttleInFlight && !snap.r && !snap.f;
          if (needServeSnap) {
            this._lastAppliedServeResetRid = snap.rid;
            act._physX = st[0];
            act._physZ = st[2];
            act.root.position.set(st[0], st[1], st[2]);
            act.root.rotation.y = st[3];
            act.vel.set(0, 0, 0);
            if (this.replayActive && this.replaySavedState) {
              const rs = this.replaySavedState.athletes.find(x => x.a === act);
              if (rs) { rs.pos.set(st[0], st[1], st[2]); rs.rotY = st[3]; }
            }
          }
        } else {
          this._pushRemoteInterpSample(act, recvTime, snap.t ?? null, st);
        }
      });
    }
    if (snap.ev && snap.ev.kind !== 'serve' && snap.ev.kind !== 'net') {
      if (snap.ev.shotId && snap.ev.shotId === this._lastOptimisticShotId) return;
      const evKey = `${snap.rid}_${incomingSvId}_${snap.ev.ai}_${snap.ev.shot}_${snap.ev.kmh}`;
      if (this._lastPlayedHitKey !== evKey) {
        this._lastPlayedHitKey = evKey;
        this._playRemoteHitFeedback(snap.ev);
      }
    }
  }

  prepareTraining() {
    this.isRallyActive = true;
    this.waitingPlayerServe = false;
    this.human.resetPos(0, -3.6);
    this.opp1.resetPos(0, 4.7);
    this.pickTrainingTarget();
    this.trainTimer = 0.75;
    const labels = {
      SmashTarget: 'LUYỆN NHẢY ĐẬP • KÉO NÚT ĐẬP ↑ VÀO VÒNG VÀNG!',
      NetPrecision: 'LUYỆN BỎ NHỎ • GÀI LƯỚI VÀO VÒNG VÀNG!',
      DefenseSurvival: 'LUYỆN PHÒNG THỦ • ĐỠ SMASH & PHẢN CÔNG!',
      BackhandMastery: 'LUYỆN ÉP TRÁI • CẦU BAY SANG TRÁI → TỰ ĐỘNG ĐÁNH TRÁI TAY!'
    };
    this.showBanner(labels[this.trainType], '#4ee6ff');
  }

  pickTrainingTarget() {
    if (this.trainType === 'NetPrecision')
      this.trainTarget.set((Math.random() - 0.5) * 3.6, 0.02, 0.85 + Math.random() * 1.0);
    else if (this.trainType === 'BackhandMastery')
      this.trainTarget.set((Math.random() - 0.5) * 3.6, 0.02, 4.8 + Math.random() * 1.4);
    else
      this.trainTarget.set((Math.random() - 0.5) * 3.8, 0.02, 3.0 + Math.random() * 2.8);
    this.trainingRing.position.set(this.trainTarget.x, 0.02, this.trainTarget.z);
  }

  _broadcastServeReset() {
    if (!this.isOnlineMatch || !this.onlineIsHost) return;
    const holdUntil = performance.now() + 260;
    this.athletes.forEach(a => {
      if (a && a.isRemoteHuman) a._ignoreRemotePosUntil = holdUntil;
    });
    const sr = ((this.servingTeam < 0 ? this.playerScore : this.oppScore) % 2 === 0) ? 1 : 0;
    const aSnap = this.athletes.map(a => [
      +a.root.position.x.toFixed(2),
      +a.root.position.y.toFixed(2),
      +a.root.position.z.toFixed(2),
      +a.root.rotation.y.toFixed(2)
    ]);
    this.social.sendReliableMatchEvent({ kind: 'SERVE_RESET', rid: this.netRallyId, sr, a: aSnap });
    this.social.sendHostSnapshot(this._buildOnlineSnapshot({ kind: 'serve' }), true);
  }

  // All AI bots (Singles, Career, Knockout, 2v2 Partner/Opps offline & online, Training) auto-swap worn shuttles (≤ 45%)!
  _triggerBotShuttleSwapIfNeeded(serverActor, onAfter) {
    if (!serverActor || serverActor.isHuman || serverActor.isRemoteHuman || this.isMenuDemo || this.isMatchOver || this.umpireToss) {
      if (onAfter) onAfter();
      return false;
    }
    if (this.shuttleWear > 45) {
      if (onAfter) onAfter();
      return false;
    }
    const sSlot = serverActor === this.partnerActor ? 1 : (serverActor === this.opp1 ? 2 : (serverActor === this.opp2 ? 3 : 0));
    this.startUmpireShuttleSwap(serverActor, onAfter);
    if (this.isOnlineMatch && this.onlineIsHost && this.social) {
      this.social.sendReliableMatchEvent({ kind: 'SHUTTLE_SWAP', serverSlot: sSlot });
      this.social.sendHostSnapshot(this._buildOnlineSnapshot(), true);
    }
    return true;
  }

  prepareServe() {
    if (this.isMatchOver || this.isMenuDemo) return;
    if (this.isOnlineMatch && this.onlineIsHost) {
      this.netRallyId += 1;
      this.netHistory = [];
    }
    this.inServeBoxPhase = true;
    this.isRallyActive = false;
    this.pendingImpacts = [];
    this.replayFrames = [];
    this.replayActive = false;
    document.getElementById('replay-overlay').style.display = 'none';
    this.isServeShotInFlight = false;
    this._clearChallengeWindow();
    this.canChallenge = false;
    this.hawkEyeActive = false;
    this.hawkEyeTrail = [];
    this.partnerIsClaiming = false;
    this.waitingPartnerServe = false;
    this.powerGauge.cancel();
    this.aimCursor.set(0, 0);
    this.isAtLandingAimLock = false;
    this._aimLockShuttleVer = -1;
    this._aimLockTime = 0;
    this._aimLockHoldStick = false;
    this.touchChargeBtn = null;
    this.touchChargeDrag = false;
    this.impactMarker.visible = false;
    document.getElementById('btn-challenge').style.display = 'none';
    document.getElementById('hawkeye-banner').style.display = 'none';

    const doubles = this.mode === 'Doubles';
    if (doubles && this.partnerActor && this.opp2) {
      // OFFICIAL BWF 2v2 DOUBLES SERVE & 4-PLAYER STARTING FORMATION!
      const setup = this.doublesServeMgr.getCurrentServeSetup(this.playerScore, this.oppScore);
      this.currentServeSetup = setup;
      const starts = this.doublesServeMgr.getStartingPositions(setup);
      this.human.resetPos(starts.PLAYER.x, starts.PLAYER.z);
      this.partnerActor.resetPos(starts.PARTNER.x, starts.PARTNER.z);
      this.opp1.resetPos(starts.AI_1.x, starts.AI_1.z);
      this.opp2.resetPos(starts.AI_2.x, starts.AI_2.z);

      const en = (this.lang === 'en');
      const boxLbl = en
        ? (setup.requiredSide === 'RIGHT' ? 'RIGHT BOX (EVEN)' : 'LEFT BOX (ODD)')
        : (setup.requiredSide === 'RIGHT' ? 'Ô PHẢI (CHẴN)' : 'Ô TRÁI (LẺ)');
      const serverActor = setup.server.id === 'PLAYER' ? this.human
        : (setup.server.id === 'PARTNER' ? this.partnerActor : (setup.server.id === 'AI_1' ? this.opp1 : this.opp2));
      const receiverActor = setup.receiver.id === 'PLAYER' ? this.human
        : (setup.receiver.id === 'PARTNER' ? this.partnerActor : (setup.receiver.id === 'AI_1' ? this.opp1 : this.opp2));

      this.shuttleInFlight = false;
      serverActor.setGrip('serve');

      if (setup.server.id === 'PLAYER') {
        this.shuttlePos.set(starts.PLAYER.x - 0.16, 1.02, starts.PLAYER.z + 0.30);
        this.waitingPlayerServe = true;
        this.showBanner(en ? `2v2 YOUR SERVE • ${boxLbl} • DOUBLES SERVICE BOX (5.94m)` : `2v2 BẠN GIAO CẦU ${boxLbl} • Ô NGẮN ĐÔI (5.94m)!`, '#35f5c6');
        this._broadcastServeReset();
      } else if (setup.server.id === 'PARTNER') {
        this.shuttlePos.set(starts.PARTNER.x - 0.16, 1.02, starts.PARTNER.z + 0.30);
        this.waitingPlayerServe = false;
        this.waitingPartnerServe = true;
        this.showBanner(en ? `PARTNER SERVING ${boxLbl} • COVER THE BACKCOURT!` : `ĐỒNG ĐỘI ĐANG GIAO CẦU ${boxLbl} • BẠN BỌC LÓT SÂN SAU!`, '#4ee6ff');
        this._broadcastServeReset();
        const launchPartSrv = () => this.triggerDoublesAIServe(this.partnerActor, receiverActor, setup, -1);
        if (!this.partnerActor.isRemoteHuman) {
          this._triggerBotShuttleSwapIfNeeded(this.partnerActor, launchPartSrv);
        }
      } else {
        this.shuttlePos.set(serverActor.root.position.x + 0.16, 1.02, serverActor.root.position.z - 0.30);
        this.waitingPlayerServe = false;
        this.showBanner(en ? `OPPONENT 2v2 SERVING (${boxLbl})...` : `ĐỐI THỦ GIAO CẦU 2v2 (${boxLbl})...`, '#ffd65a');
        this._broadcastServeReset();
        const launchOppSrv = () => this.triggerDoublesAIServe(serverActor, receiverActor, setup, 1);
        if (!serverActor.isRemoteHuman) {
          this._triggerBotShuttleSwapIfNeeded(serverActor, launchOppSrv);
        }
      }
      return;
    }

    const en = (this.lang === 'en');
    const srvScore = this.servingTeam < 0 ? this.playerScore : this.oppScore;
    const rightBox = (srvScore % 2) === 0;
    const playerBoxX = rightBox ? -1.15 : 1.15;

    if (this.servingTeam < 0) {
      this.human.resetPos(playerBoxX, -2.30);
      this.opp1.resetPos(-playerBoxX, 2.85);
      if (doubles) { this.athletes[2].resetPos(-playerBoxX, -4.4); this.athletes[3].resetPos(playerBoxX, 4.4); }
      this.shuttlePos.set(playerBoxX - 0.16, 1.02, -1.98);
      this.shuttleInFlight = false;
      this.waitingPlayerServe = true;
      this.human.setGrip('serve');
      const boxLbl = en ? (rightBox ? 'RIGHT BOX (EVEN)' : 'LEFT BOX (ODD)') : (rightBox ? 'Ô PHẢI (CHẴN)' : 'Ô TRÁI (LẺ)');
      this.showBanner(en ? `CROSS-COURT SERVE • ${boxLbl} • BELOW WAIST • NO FOOT FAULT` : `GIAO CẦU CHÉO ${boxLbl} • DƯỚI THẮT LƯNG • KHÔNG DẪM VẠCH`, '#35f5c6');
    } else {
      const oppBoxX = rightBox ? 1.15 : -1.15;
      this.opp1.resetPos(oppBoxX, 2.30);
      this.human.resetPos(-oppBoxX, -3.65);
      if (doubles) { this.athletes[3].resetPos(-oppBoxX, 4.4); this.athletes[2].resetPos(oppBoxX, -4.4); }
      this.shuttlePos.set(oppBoxX + 0.16, 1.02, 1.98);
      this.shuttleInFlight = false;
      this.waitingPlayerServe = false;
      this.opp1.setGrip('serve');
      this.showBanner(en ? 'OPPONENT SERVING...' : 'ĐỐI THỦ ĐANG GIAO CẦU...', '#ffd65a');
      this._broadcastServeReset();
      const launchAIServe = () => {
        setTimeout(() => {
          if (this.isMatchOver || this.waitingPlayerServe || this.isMenuDemo || this.umpireToss) return;
          const high = !doubles && Math.random() < 0.45;
          const tx = -Math.sign(oppBoxX) * (0.75 + Math.random() * 1.1);
          const tz = high ? -(5.4 + Math.random() * 0.65) : -(2.28 + Math.random() * 0.45);
          this.isRallyActive = true;
          this.isServeShotInFlight = true;
          this.launchShuttle(this.shuttlePos, new THREE.Vector3(tx, 0, tz), 1, high ? 'ServeHigh' : 'ServeShort', this.opp1, false, 1.0);
          this.opp1.playStrokeAnim(high ? 'ServeHigh' : 'ServeShort', false, 1.2, 'serve');
          this.human.playAnim('SplitStep', 0.08, 1.3);
          this.showBanner('', '#fff');
        }, 900);
      };
      if (!this.opp1.isRemoteHuman) {
        this._triggerBotShuttleSwapIfNeeded(this.opp1, launchAIServe);
      }
      return;
    }
    this._broadcastServeReset();
  }

  // Automatic BWF 2v2 Tactical Serve for AI Partner (85% Low Short to T / 15% Flick Deep) or AI Opponents!
  triggerDoublesAIServe(serverActor, receiverActor, setup, teamSide) {
    if (!serverActor || serverActor.isRemoteHuman) return;
    setTimeout(() => {
      if (this.isMatchOver || this.isMenuDemo || this.waitingPlayerServe || this.umpireToss || this.isRallyActive) return;
      const box = setup.serveTargetBox;
      const isRushingNet = Math.abs(receiverActor.root.position.z) < 2.60;
      const flickChance = isRushingNet ? 0.48 : 0.16;
      const isFlick = Math.random() < flickChance;
      const isPosBox = box.maxX > 0.1;
      const teeX = isPosBox ? 0.32 : -0.32;
      const wideX = isPosBox ? 2.55 : -2.55;
      const tx = Math.random() < 0.72 ? teeX : wideX;
      const tz = teamSide < 0
        ? (isFlick ? box.maxZ - 0.25 : box.minZ + 0.22 + Math.random() * 0.24)
        : (isFlick ? box.minZ + 0.25 : box.maxZ - 0.22 - Math.random() * 0.24);
      const srvType = isFlick ? 'ServeFlick' : 'ServeShort';

      serverActor.playStrokeAnim('ServeShort', false, 1.25, 'serve');
      setTimeout(() => {
        if (this.isMatchOver || this.isMenuDemo || this.umpireToss || this.isRallyActive) return;
        this.waitingPartnerServe = false;
        this.isRallyActive = true;
        this.isServeShotInFlight = true;
        const startPos = new THREE.Vector3(
          serverActor.root.position.x + (teamSide < 0 ? -0.16 : 0.16),
          1.02,
          serverActor.root.position.z + (teamSide < 0 ? 0.30 : -0.30)
        );
        this.launchShuttle(startPos, new THREE.Vector3(tx, 0, tz), teamSide, srvType, serverActor, false, 1.0);
        // Set immediate 2v2 formation: Low Short -> ATTACK (Partner guards T); Flick -> DEFENSE (Side-by-Side)!
        if (teamSide < 0) this.doublesTeamState = isFlick ? 'DEFENSE' : 'ATTACK';
        else this.doublesTeamState = isFlick ? 'ATTACK' : 'DEFENSE';
        this.human.playAnim('SplitStep', 0.08, 1.3);
        this.showBanner('', '#fff');
      }, 320);
    }, 1050);
  }

  get effectiveVt() {
    // Damaged/missing feathers dramatically increase aerodynamic drag -> lower terminal velocity & weaker carry!
    return BASE_VT * THREE.MathUtils.lerp(0.78, 1.0, Math.max(0, this.shuttleWear / 100));
  }

  launchShuttle(startPos, targetPos, teamSide, shotType, hitterActor, isBackhand = false, sweetSpot = 1.0, powerExtraMul = 1.0, shotId = null) {
    // Pure Badminton authentic physics: Backhand overhead ~86% power; Low Stamina (< 28%) weakens shot power down to 76%!
    const bhPower = (isBackhand && (shotType === 'Smash' || shotType === 'JumpSmash')) ? 0.86 : 1.0;
    const timingPower = THREE.MathUtils.lerp(0.88, 1.07, sweetSpot);
    const stamRatio = hitterActor.stamina / Math.max(1, hitterActor.attrs.maxStamina);
    const fatiguePower = stamRatio < 0.28 ? THREE.MathUtils.lerp(0.76, 1.0, stamRatio / 0.28) : 1.0;
    const vel = solveShotVelocity(startPos, targetPos, shotType, this.effectiveVt, hitterActor.attrs.smashPower * bhPower * timingPower * fatiguePower * powerExtraMul);

    this.shuttlePos.copy(startPos);
    this.shuttleVel.copy(vel);
    this.shuttleInFlight = true;
    this.inServeBoxPhase = false;
    this.shuttleLastTeam = teamSide;
    this.shuttleLastShot = shotType;
    this.touchedNet = false;
    this.shuttleFlightAge = 0;
    this.netResolvedThisStroke = false;
    this.hawkEyeTrail = [startPos.clone()];
    this.shuttleTrail.clear();
    this.shuttleTrail.setShotStyle(shotType);
    this._shuttleVersion = (this._shuttleVersion || 0) + 1;
    if (this.isRallyActive && this.mode !== 'Training') {
      this._pendingHitReplay = {
        shot: shotType,
        pos: startPos.clone(),
        vel: vel.clone(),
        isJS: shotType === 'JumpSmash',
        isBH: isBackhand,
        team: teamSide
      };
    }

    // Auto-switch 2v2 Doubles Tactical TeamState (ATTACK = Front-Back vs DEFENSE = Side-by-Side)!
    if (this.mode === 'Doubles') {
      if (teamSide < 0) {
        if (shotType === 'Smash' || shotType === 'JumpSmash' || shotType === 'Drop' || shotType === 'NetShot' || shotType === 'Drive' || shotType === 'ServeShort') {
          this.doublesTeamState = 'ATTACK';
        } else {
          this.doublesTeamState = 'DEFENSE';
        }
      } else {
        if (shotType === 'Smash' || shotType === 'JumpSmash') this.doublesTeamState = 'DEFENSE';
        else if (shotType === 'Drop' || shotType === 'NetShot') this.doublesTeamState = 'ATTACK';
      }
    }

    if (!this.isMenuDemo) {
      // Realistic slow BWF feather shuttle wear (~25–55 shots to drop under 50%, faster with Jump Smash / slices!)
      const wearLoss = shotType === 'JumpSmash' ? 1.35
        : (shotType === 'Smash' ? 0.95
        : (shotType === 'Drive' || shotType === 'JumpDrive' || shotType === 'JumpDrop' ? 0.55
        : (shotType === 'Clear' || shotType === 'AttackClear' || shotType === 'JumpClear' || shotType === 'Lift' ? 0.42
        : 0.22)));
      const prevWear = this.shuttleWear;
      this.shuttleWear = Math.max(10, this.shuttleWear - wearLoss);
      if (this.shuttleWear <= 50 && prevWear > 50 && !this._warnedLowWear) {
        this._warnedLowWear = true;
        this.showToast(this.lang === 'en'
          ? 'Shuttle feathers are frayed! Request a new shuttle when serving.'
          : 'Quả cầu đã rụng nhiều lông & bay lắc! Khi giao cầu có thể xin đổi cầu mới.');
      }
      // Compute realistic gentle aerodynamic drift bias when shuttle is damaged (< 70%)
      if (this.shuttleWear < 70) {
        const dmg = THREE.MathUtils.clamp((70 - this.shuttleWear) / 60, 0, 1);
        this.shuttleDriftBias.set((Math.random() - 0.5) * 0.85 * dmg, (Math.random() - 0.5) * 0.45 * dmg);
      } else {
        this.shuttleDriftBias.set(0, 0);
      }
      this.shuttleWobbleSeed = Math.random() * Math.PI * 2;
      // Racket carbon shaft whip flex + string-bed trampoline flash!
      if (hitterActor && hitterActor.triggerShaftFlex) hitterActor.triggerShaftFlex(shotType);
      // Real feather debris peels off on hard smashes or damaged shuttles!
      if (this.featherFX) {
        const fCount = shotType === 'JumpSmash' ? (this.shuttleWear < 65 ? 3 : 2)
          : (shotType === 'Smash' ? (this.shuttleWear < 65 ? 2 : 1)
          : (this.shuttleWear < 45 && Math.random() < 0.65 ? 1 : (Math.random() < 0.14 ? 1 : 0)));
        if (fCount > 0) this.featherFX.spawn(startPos, vel, fCount);
      }
      // Update individual 16-feather 3D skirt (missing feathers, bent quills, jagged stubs, scuffed color!)
      if (this.shuttleFeatherCtrl && Math.abs(this.shuttleWear - this.shuttleFeatherCtrl.lastWear) >= 1.5) {
        applyShuttleFeatherWear(this.shuttleFeatherCtrl, this.shuttleWear);
      }
      // Dual-Ring Additive Shockwave + ImpactJuiceManager Hitstop (55ms Smash / 25ms Drive-Clear)!
      if (shotType === 'JumpSmash' || shotType === 'Smash') {
        const isJS = shotType === 'JumpSmash';
        this.shockwaves.spawn(startPos, vel, isJS);
        if (isJS) {
          const pCopy = startPos.clone(), vCopy = vel.clone();
          setTimeout(() => this.shockwaves.spawn(pCopy, vCopy, true, 2.3), 40);
        }
        this.hitStopTimer = isJS ? 0.036 : 0.028;
        this.hitStopScale = 0.03;
      } else if (shotType === 'Drive' || shotType === 'Clear' || shotType === 'AttackClear') {
        this.hitStopTimer = 0.024;
        this.hitStopScale = 0.10;
      }
    }
    // Authentic Pure Badminton Split-Step reaction for Player when opponent launches a shot!
    if (!this.isMenuDemo && teamSide > 0 && this.human && !this.human.isSwinging && !this.human.isJumping && this.human.vel.length() < 1.8) {
      this.human.playAnim('SplitStep', 0.05, 1.45);
    }

    this.sound.playHit(shotType, isBackhand, startPos.x, sweetSpot, this.isMenuDemo, startPos.z);

    // Sleek BWF Broadcast Speed Box — TRUE honest exit velocity (no fake 3.55x smash multiplier!)
    if (!this.isMenuDemo) {
      const radarScale = (shotType === 'JumpSmash' || shotType === 'Smash') ? 1.0 : (shotType === 'Drive' ? 1.15 : 1.0);
      const kmh = Math.max(45, Math.min(565, Math.round(vel.length() * 3.6 * radarScale)));
      if (this.mode !== 'Training' && this.mode !== 'Tutorial' && this.curSetStats && this.matchStats) {
        const side = teamSide < 0 ? 'p' : 'o';
        const isSmash = shotType === 'JumpSmash' || shotType === 'Smash';
        const isDrop = shotType === 'Drop' || shotType === 'JumpDrop' || shotType === 'NetShot';
        const isClear = shotType === 'Clear' || shotType === 'JumpClear' || shotType === 'AttackClear' || shotType === 'Lift';
        this.curSetStats.rallyHits++;
        this.matchStats.rallyHits++;
        if (this.curSetStats.rallyHits > this.curSetStats.longestRally) this.curSetStats.longestRally = this.curSetStats.rallyHits;
        if (this.matchStats.rallyHits > this.matchStats.longestRally) this.matchStats.longestRally = this.matchStats.rallyHits;
        if (isSmash) { this.curSetStats[side].smashes++; this.matchStats[side].smashes++; }
        else if (isDrop) { this.curSetStats[side].drops++; this.matchStats[side].drops++; }
        else if (isClear) { this.curSetStats[side].clears++; this.matchStats[side].clears++; }
        if (kmh > this.curSetStats[side].maxSpd) this.curSetStats[side].maxSpd = kmh;
        if (kmh > this.matchStats[side].maxSpd) this.matchStats[side].maxSpd = kmh;
      }
      const spdVal = document.getElementById('bwf-speed-val');
      const spdBox = document.getElementById('bwf-speed-box');
      if (spdVal) spdVal.textContent = `${kmh}`;
      if (spdBox) spdBox.classList.toggle('hot', kmh >= 260 || shotType === 'JumpSmash' || shotType === 'Smash');
      if ((shotType === 'JumpSmash' || shotType === 'Smash') && teamSide < 0) {
        this.shakeTimer = shotType === 'JumpSmash' ? 0.14 : 0.10;
        this.shakeDuration = this.shakeTimer;
        this.shakeAmp = shotType === 'JumpSmash' ? 0.095 : 0.065;
      }
      // Push immediate zero-delay hit event snapshot to guest players
      if (this.isOnlineMatch && this.onlineIsHost) {
        const ai = Math.max(0, this.athletes.indexOf(hitterActor));
        const ev = { ai, shot: shotType, bh: isBackhand ? 1 : 0, kmh };
        if (shotId) ev.shotId = shotId;
        this.social.sendHostSnapshot(this._buildOnlineSnapshot(ev), true);
      }
    }
  }

  _tryFireGuestOnlineShot(baseBtn, isDragUp, powerResult, forceAirborne, aimOverride = null) {
    const myAct = this._getActorBySlot(this.onlineSlot);
    if (!myAct || !this.isRallyActive || !this.shuttleInFlight || this.shuttleLastTeam === myAct.teamSide) return false;
    if (this._optimisticShot) return false;
    if (this.shuttlePos.y < 0.06) return false;
    const onMySide = (this.shuttlePos.z * myAct.teamSide) > -(this.easyTouchMode ? 0.52 : 0.30);
    if (!onMySide) return false;
    const stick = this.getScreenStick();
    const flip = this.onlineSlot >= 2 ? -1 : 1;
    const isAirNet = forceAirborne || !!(myAct.isJumping || myAct.verticalY > 0.14);
    let reqShot = this._resolveShotType(baseBtn || 'Clear', isDragUp, isAirNet);
    const assistReach = this.footworkAssist > 0.80 ? 1.28 : (this.footworkAssist > 0.05 ? 1.14 : 1.04);
    const reachScale = 1.22 * assistReach;
    let hitChk = myAct.checkPreciseHitbox(this.shuttlePos, reqShot, reachScale, isAirNet);
    let autoDive = false;
    // Context-sensitive Dive Rescue for Guest (matching offline feel!)
    if (!hitChk.canHit && (baseBtn === 'Clear' || baseBtn === 'Drop') && !isAirNet && this.shuttlePos.y < 1.38) {
      const diveScale = 1.48 * (this.easyTouchMode ? 1.08 : 1.0);
      const diveChk = myAct.checkPreciseHitbox(this.shuttlePos, 'Clear', diveScale, false);
      if (diveChk.canHit) {
        hitChk = diveChk;
        autoDive = true;
        reqShot = baseBtn === 'Drop' ? 'DiveRescueNet' : 'DiveRescue';
      }
    }
    if (!hitChk.canHit) return false;

    const shotId = this.social.nextShotId();
    const viewDelayMs = this._getGuestInterpDelayMs();
    const rallyId = this._guestRallyId >= 0 ? this._guestRallyId : 0;
    const isBH = myAct.isShuttleBackhand(this.shuttlePos);
    const finalShot = autoDive ? (reqShot === 'DiveRescueNet' ? 'NetShot' : 'Lift') : hitChk.resolvedShot;
    if (autoDive) this.triggerDive(myAct, this.shuttlePos, 1.66);
    const anim = autoDive ? 'DiveRescue'
      : (finalShot === 'JumpSmash' ? 'JumpSmash'
      : (finalShot === 'NetShot' || finalShot === 'Drop' || finalShot === 'JumpDrop' ? (isBH ? 'BackhandNetDrop' : 'ForehandNetDrop')
      : (finalShot === 'Drive' || finalShot === 'JumpDrive' ? (isBH ? 'BackhandDrive' : 'ForehandDrive')
      : (isBH ? 'BackhandClear' : 'ForehandOverhead'))));
    myAct.playStrokeAnim(anim, autoDive || finalShot === 'JumpSmash' || !!isBH, 1.30, isBH ? 'backhand' : 'forehand');

    const pRatio = powerResult && typeof powerResult.powerRatio === 'number' ? powerResult.powerRatio : 0.68;
    const effAim = aimOverride || this._getEffectiveAim(stick);
    const predTarget = this.computePlayerTarget(finalShot, pRatio, myAct.teamSide, effAim.x, effAim.y);
    const pMul = (powerResult ? powerResult.speedMultiplier : 1.0) * myAct.attrs.smashPower;
    const predVel = solveShotVelocity(this.shuttlePos, predTarget, finalShot, this._remoteVt || BASE_VT, pMul);
    this.shuttleVel.copy(predVel);
    this.shuttleLastTeam = myAct.teamSide;
    this._shuttleVisualOffset.set(0, 0, 0);
    this._shuttleVersion = (this._shuttleVersion || 0) + 1;
    this.shuttleTrail.clear();
    this.shuttleTrail.setShotStyle(finalShot);
    this.sound.playHit(finalShot, isBH, this.shuttlePos.x, 0.92, false, this.shuttlePos.z);
    const rtt = this.social.pingMs != null ? this.social.pingMs : 120;
    this._lastOptimisticShotId = shotId;
    this._optimisticShot = {
      shotId,
      preSvId: this._guestShuttleVer,
      until: performance.now() + THREE.MathUtils.clamp(rtt * 2 + 420, 520, 1100)
    };

    const posState = {
      x: myAct.root.position.x,
      y: myAct.root.position.y,
      z: myAct.root.position.z,
      vx: myAct.vel.x,
      vz: myAct.vel.z,
      rotY: myAct.root.rotation.y,
      jmp: isAirNet,
      rid: rallyId
    };
    const actorPos = [+myAct.root.position.x.toFixed(2), +myAct.root.position.y.toFixed(2), +myAct.root.position.z.toFixed(2)];
    const actorRotY = +myAct.root.rotation.y.toFixed(2);
    const shuttlePos = [+this.shuttlePos.x.toFixed(3), +this.shuttlePos.y.toFixed(3), +this.shuttlePos.z.toFixed(3)];
    const sentSeq = this.social.sendGuestInput(
      -stick.x * flip,
      stick.y * flip,
      { shotId, baseBtn, isDragUp, isAirborne: isAirNet, isDive: autoDive, reachScale: +reachScale.toFixed(3), preSvId: this._guestShuttleVer, aimX: effAim.x * flip, aimY: effAim.y, powerResult, rallyId, viewDelayMs, actorPos, actorRotY, shuttlePos },
      null,
      posState
    );
    if (sentSeq != null) this._lastGuestInputSentSeq = sentSeq;
    return true;
  }

  // Handle 4 Streamlined Badminton Strokes (drag NHẢY → Kỹ năng | ĐẬP/TẠT | PHÔNG/CỨU | BỎ NHỎ/CỨU)!
  onPlayerCircularShot(baseBtn, isDragUp, powerResult = null, forceAirborne = false) {
    if (!this.human || this.isMatchOver || this.isMenuDemo || this.replayActive || this.hawkEyeActive || this.umpireToss) return;
    if (this.isOnlineMatch && !this.onlineIsHost) {
      if (this._tryFireGuestOnlineShot(baseBtn, isDragUp, powerResult, forceAirborne)) {
        this._guestQueuedShot = null;
        return;
      }
      // Forgiving 0.50s Guest Input Buffer: pressing slightly early as you arrive at the landing spot fires cleanly on contact!
      const myAct = this._getActorBySlot(this.onlineSlot);
      if (myAct && this.isRallyActive && this.shuttleInFlight && this.shuttleLastTeam !== myAct.teamSide) {
        const effAimQ = this._getEffectiveAim();
        this._guestQueuedShot = {
          baseBtn,
          isDragUp,
          powerResult,
          forceAirborne,
          aim: { x: effAimQ.x, y: effAimQ.y },
          ttl: 0.50
        };
      }
      return;
    }

    if (this.waitingPlayerServe) {
      const doubles = this.mode === 'Doubles';
      const rightBox = doubles && this.currentServeSetup
        ? (this.currentServeSetup.requiredSide === 'RIGHT')
        : ((this.playerScore % 2) === 0);
      const maxW = doubles ? COURT.HALF_W_DOUBLES : COURT.HALF_W_SINGLES;
      const px = this.human.root.position.x;
      const pz = this.human.root.position.z;

      // OFFICIAL BWF SERVE FOOT FAULT CHECK:
      const onShortLine = pz > -2.02;
      const wrongCenterBox = rightBox ? (px > -0.10) : (px < 0.10);
      const outSideBack = Math.abs(px) > (maxW - 0.04) || pz < -(COURT.HALF_L - 0.04);
      if (onShortLine || wrongCenterBox || outSideBack) {
        this.waitingPlayerServe = false;
        this.callRefereeFault(1, 'LỖI TRỌNG TÀI: CHÂN DẪM VẠCH GIAO CẦU (FOOT FAULT)!');
        return;
      }

      this.waitingPlayerServe = false;
      this.isRallyActive = true;
      this.isServeShotInFlight = true;
      let srvType = 'ServeShort';
      if (baseBtn === 'Clear') srvType = 'ServeHigh';
      else if (baseBtn === 'Smash' || baseBtn === 'Drive' || isDragUp) srvType = 'ServeFlick';
      const srvPower = powerResult && typeof powerResult.powerRatio === 'number' ? powerResult.powerRatio : 0.68;
      const srvTgt = this.computeServeTarget(srvType, srvPower, rightBox);
      // Official BWF Serve Waist-Height Rule (<= 1.15m!)
      const serveH = Math.min(this.shuttlePos.y, 1.02);
      if (serveH > 1.15) {
        this.waitingPlayerServe = false;
        this.callRefereeFault(1, 'LỖI GIAO CẦU QUÁ THẮT LƯNG (ABOVE 1.15m)!');
        return;
      }
      const hs = this.human.dominantHand === 'L' ? -1 : 1;
      const serveContact = new THREE.Vector3(px + 0.14 * hs, serveH, pz + 0.30);
      const srvSpdMul = powerResult && powerResult.speedMultiplier ? powerResult.speedMultiplier : 1.0;
      this.launchShuttle(serveContact, srvTgt, -1, srvType, this.human, false, srvSpdMul);
      this.serveAimCursor.set(0, 0);
      this.human.isSwinging = true; this.human.swingTimer = 0.34;
      this.human.playStrokeAnim(srvType === 'ServeHigh' ? 'ServeHigh' : 'ServeShort', false, 1.25, 'serve');
      this.showBanner('', '#fff');
      if (this.mode === 'Tutorial' && this.tutorial) this.tutorial.onPlayerServe();
      return;
    }

    if (!this.isRallyActive || !this.shuttleInFlight) return;
    if (this.shuttleLastTeam === -1) {
      // OFFICIAL BWF DOUBLE-HIT FAULT: swinging a 2nd time at your own shuttle still on your court!
      if (this.mode !== 'Training' && this.mode !== 'Tutorial' && this.shuttleFlightAge > 0.16 && this.shuttlePos.z < -0.15 &&
          this.pendingImpacts.length === 0 && this.human.canReach(this.shuttlePos, 0.22)) {
        this.human.playStrokeAnim('ForehandDrive', false, 1.35, 'forehand');
        this.callRefereeFault(1, 'LỖI ĐÁNH 2 CHẠM (DOUBLE HIT FAULT)!');
      }
      return;
    }

    // Human Override in 2v2: if player actively presses hit within 1.65m of shuttle, cancel AI Partner's ball claim!
    if (this.partnerActor && Math.hypot(this.human.root.position.x - this.shuttlePos.x, this.human.root.position.z - this.shuttlePos.z) < 1.65) {
      this.partnerIsClaiming = false;
    }

    // Forgiving Mobile Input Buffer: when shuttle is approaching your side, queue cleanly instead of locking out with a whiff!
    const distToBall = Math.hypot(this.human.root.position.x - this.shuttlePos.x, this.human.root.position.z - this.shuttlePos.z);
    if (this.human.swingCooldown > 0) return;
    if (!this.tryExecuteHumanShot(baseBtn, isDragUp, powerResult, null, forceAirborne)) {
      const easyMode = this.easyTouchMode || this.mode === 'Tutorial';
      const approachingMe = this.shuttleVel.z < -0.2 && this.shuttlePos.z < (easyMode ? 4.8 : 2.5);
      const whiffDist = easyMode ? 4.4 : 2.65;
      if (!approachingMe && (distToBall > whiffDist || this.shuttlePos.z > (easyMode ? 4.8 : 2.2))) {
        this.human.isSwinging = true;
        this.human.swingCooldown = easyMode ? 0.22 : 0.35;
        this.human.swingTimer = 0.28;
        this.human.playStrokeAnim(baseBtn === 'Drop' ? 'ForehandNetDrop' : 'ForehandDrive', false, 1.45, 'forehand');
        this.sound.playRacketWhoosh(1.0, false);
        this.showTimingFeedback(this.lang === 'en' ? 'TOO EARLY!' : 'BẤM HƠI SỚM!', '#ff9a52');
        return;
      }
      const effAimQ = this._getEffectiveAim();
      this.queuedShot = { baseBtn, isDragUp, forceAirborne, ttl: easyMode ? 0.72 : 0.55, aimX: effAimQ.x, aimY: effAimQ.y, powerResult };
      if ((forceAirborne || (baseBtn === 'Smash' && isDragUp)) && !this.human.isJumping && this.shuttlePos.z < 2.2 && this.shuttlePos.y > 1.55) {
        if (this.human.stamina >= 14) {
          this.triggerPlayerJump();
        }
      }
    }
  }

  tryExecuteHumanShot(baseBtn, isDragUp, powerResult = null, overrideAim = null, forceAirborne = false) {
    if (!this.isRallyActive || !this.shuttleInFlight || this.shuttleLastTeam === -1) return false;
    if (this.shuttlePos.z > (this.easyTouchMode || this.mode === 'Tutorial' ? 0.65 : 0.35)) return false;

    const isAirNow = forceAirborne || this.human.isJumping || this.human.verticalY > 0.14;
    const assistReach = this.footworkAssist > 0.80 ? 1.26 : (this.footworkAssist > 0.05 ? 1.12 : 1.0);
    const mobileBoost = this.mode === 'Tutorial' ? 1.24 : (this.easyTouchMode ? 1.08 : 1.0);
    const reachScale = ((baseBtn === 'Smash' && isAirNow) ? 1.12 : 1.02) * mobileBoost * assistReach;
    let shotType = this._resolveShotType(baseBtn, isDragUp, isAirNow);

    let hitChk = this.human.checkPreciseHitbox(this.shuttlePos, shotType, reachScale);
    let autoDive = false;
    // Context-sensitive Dive Rescue folded cleanly into BOTH PHÔNG (Clear) and BỎ NHỎ (Drop)!
    if (!hitChk.canHit && (baseBtn === 'Clear' || baseBtn === 'Drop') && !isAirNow && this.shuttlePos.y < 1.38) {
      const diveChk = this.human.checkPreciseHitbox(this.shuttlePos, 'Clear', 1.48 * mobileBoost);
      if (diveChk.canHit) {
        hitChk = diveChk;
        autoDive = true;
        shotType = baseBtn === 'Drop' ? 'DiveRescueNet' : 'DiveRescue';
      }
    }
    if (!hitChk.canHit) return false;
    if (!autoDive) shotType = hitChk.resolvedShot;

    this.isServeShotInFlight = false;
    this.queuedShot = null;
    this.partnerIsClaiming = false;

    const pRatio = powerResult && typeof powerResult.powerRatio === 'number' ? powerResult.powerRatio : 0.65;
    const ax = overrideAim ? overrideAim.x : null;
    const ay = overrideAim ? overrideAim.y : null;
    const target = this.computePlayerTarget(shotType === 'DiveRescueNet' ? 'NetShot' : (shotType === 'DiveRescue' ? 'Lift' : shotType), pRatio, -1, ax, ay);
    if ((shotType === 'Drop' || shotType === 'JumpDrop') && this.shuttlePos.y > 1.90) {
      target.z = Math.max(target.z, 1.45);
    }
    this.executeStroke(this.human, shotType, target, powerResult);
    this.isAtLandingAimLock = false;
    this.aimCursor.set(0, 0);
    return true;
  }

  // UNIVERSAL MID-AIR JUMP (Press & hold NHẢY to leap & hang coiled first, then drag into ANY stroke mid-air!)
  triggerPlayerJump(isHold = false) {
    if (this.isMatchOver || this.isMenuDemo || this.replayActive || this.hawkEyeActive || this.umpireToss || this.waitingPlayerServe) return;
    const act = (this.isOnlineMatch && !this.onlineIsHost) ? (this._getActorBySlot(this.onlineSlot) || this.human) : this.human;
    if (!act || act.isJumping || act.verticalY > 0.08) return;
    if (act.stamina < 10) {
      this.showTimingFeedback(this.lang === 'en' ? 'LOW STAMINA!' : 'THIẾU THỂ LỰC • KHÔNG THỂ NHẢY!', '#ff5c4d');
      return;
    }
    act.stamina = Math.max(0, act.stamina - 10);
    act.isJumping = true;
    act.isHoldJump = !!isHold;
    // ONLY Jump Smash at the landing spot tucks knees — plain Jump & other jump shots stay straight!
    act.isJumpSmashCoil = false;
    act.holdHangTime = 0;
    act.verticalVel = 4.25;
    act.isAirborneCoiling = true;
    act.airJumpStartTime = performance.now();
    act.airStrokeFired = false;
    const preBH = this.shuttleInFlight && act.isShuttleBackhand(this.shuttlePos);
    act.playStrokeAnim('JumpPrepCoil', true, 1.18, preBH ? 'backhand' : 'forehand');
    this.sound.playJumpTakeoff(act.root.position.x, false);
    this.vibrate(14);
  }

  _resolveShotType(baseBtn, isDragUp = false, isAirborne = false) {
    const localA = (this.isOnlineMatch && !this.onlineIsHost) ? (this._getActorBySlot(this.onlineSlot) || this.human) : this.human;
    const air = isAirborne || !!(localA && (localA.isJumping || localA.verticalY > 0.14));
    if (baseBtn === 'Smash') return (isDragUp || air) ? 'JumpSmash' : 'Smash';
    if (baseBtn === 'Clear') return air ? 'JumpClear' : (isDragUp ? 'AttackClear' : 'Clear');
    if (baseBtn === 'Drop') return air ? 'JumpDrop' : (isDragUp ? 'NetShot' : 'Drop');
    if (baseBtn === 'Drive') return isDragUp ? 'DiveRescue' : (air ? 'JumpDrive' : 'Drive');
    return baseBtn || 'Clear';
  }

  _getEffectiveAim(stick = null) {
    if (this.dragAimBias.lengthSq() > 0.015) {
      return { x: THREE.MathUtils.clamp(this.dragAimBias.x, -1, 1), y: THREE.MathUtils.clamp(this.dragAimBias.y, -1, 1) };
    }
    if (this.isAtLandingAimLock || this.aimCursor.lengthSq() > 0.002) {
      return { x: THREE.MathUtils.clamp(this.aimCursor.x, -1, 1), y: THREE.MathUtils.clamp(this.aimCursor.y, -1, 1) };
    }
    const s = stick || this.getScreenStick();
    return { x: THREE.MathUtils.clamp(s.x * 0.85, -1, 1), y: THREE.MathUtils.clamp(s.y * 0.65, -1, 1) };
  }

  computeServeTarget(srvType, powerRatio = 0.68, rightBox = true) {
    const doubles = this.mode === 'Doubles';
    const maxW = (doubles ? COURT.HALF_W_DOUBLES : COURT.HALF_W_SINGLES) - 0.22;
    const minZ = COURT.SHORT_SRV_Z + 0.14;
    const maxZ = (doubles ? COURT.DOUBLES_LONG_SRV_Z : COURT.HALF_L) - 0.20;
    const diagSignX = rightBox ? 1 : -1;
    // Unified aim model: right-thumb drag on Serve button overrides joystick seamlessly!
    const useDrag = this.dragAimBias && this.dragAimBias.lengthSq() > 0.012;
    const ax = THREE.MathUtils.clamp(useDrag ? this.dragAimBias.x : this.serveAimCursor.x, -1, 1);
    const ay = THREE.MathUtils.clamp(useDrag ? this.dragAimBias.y : this.serveAimCursor.y, -1, 1);
    // Horizontal sweep spans across the opponent's LEGAL diagonal service box!
    const tX = THREE.MathUtils.clamp(0.5 + (-ax * diagSignX) * 0.48, 0.04, 0.96);
    const tx = diagSignX * THREE.MathUtils.lerp(0.24, maxW, tX);
    const pNorm = THREE.MathUtils.clamp((powerRatio - 0.15) / 0.85, 0, 1);
    let baseZ = minZ + 0.18;
    if (srvType === 'ServeHigh') baseZ = THREE.MathUtils.lerp(maxZ - 1.35, maxZ, pNorm);
    else if (srvType === 'ServeFlick') baseZ = THREE.MathUtils.lerp(maxZ - 1.85, maxZ - 0.12, pNorm);
    else baseZ = THREE.MathUtils.lerp(minZ + 0.06, minZ + 0.95, pNorm);
    const tz = THREE.MathUtils.clamp(baseZ + ay * 0.85, minZ, maxZ);
    return new THREE.Vector3(tx, 0, tz);
  }

  computePlayerTarget(shotType, powerRatio = 0.65, teamSide = -1, overrideAimX = null, overrideAimY = null) {
    const hw = (this.mode === 'Doubles' ? COURT.HALF_W_DOUBLES : COURT.HALF_W_SINGLES) - 0.24;
    const eff = this._getEffectiveAim();
    const aimX = THREE.MathUtils.clamp(overrideAimX !== null ? overrideAimX : eff.x, -1, 1);
    const aimY = THREE.MathUtils.clamp(overrideAimY !== null ? overrideAimY : eff.y, -1, 1);
    const sideFlip = teamSide < 0 ? 1 : -1;
    const tx = -aimX * hw * sideFlip;

    const pNorm = THREE.MathUtils.clamp((powerRatio - 0.15) / 0.85, 0, 1);
    let depth;
    if (shotType === 'NetShot') {
      depth = THREE.MathUtils.clamp(THREE.MathUtils.lerp(0.68, 1.72, pNorm) + aimY * 0.32, 0.62, 2.05);
    } else if (shotType === 'JumpDrop') {
      // Deceptive high-contact fake-smash drop! Lands sharply just over net
      depth = THREE.MathUtils.clamp(THREE.MathUtils.lerp(0.88, 2.15, pNorm) + aimY * 0.36, 0.80, 2.48);
    } else if (shotType === 'Drop') {
      depth = THREE.MathUtils.clamp(THREE.MathUtils.lerp(1.02, 2.65, pNorm) + aimY * 0.45, 0.92, 3.05);
    } else if (shotType === 'JumpSmash') {
      depth = THREE.MathUtils.clamp(THREE.MathUtils.lerp(2.35, 5.15, pNorm) + aimY * 0.65, 2.15, 5.85);
    } else if (shotType === 'Smash') {
      depth = THREE.MathUtils.clamp(THREE.MathUtils.lerp(2.75, 5.75, pNorm) + aimY * 0.65, 2.45, 6.25);
    } else if (shotType === 'JumpDrive') {
      depth = THREE.MathUtils.clamp(THREE.MathUtils.lerp(3.55, 6.45, pNorm) + aimY * 0.55, 3.15, 6.70);
    } else if (shotType === 'Drive') {
      depth = THREE.MathUtils.clamp(THREE.MathUtils.lerp(3.20, 6.35, pNorm) + aimY * 0.60, 2.90, 6.65);
    } else if (shotType === 'JumpClear') {
      depth = THREE.MathUtils.clamp(THREE.MathUtils.lerp(5.15, 6.95, pNorm) + aimY * 0.45, 4.85, 7.10);
    } else if (shotType === 'AttackClear') {
      depth = THREE.MathUtils.clamp(THREE.MathUtils.lerp(4.65, 6.95, pNorm) + aimY * 0.50, 4.35, 7.10);
    } else {
      depth = THREE.MathUtils.clamp(THREE.MathUtils.lerp(4.25, 6.90, pNorm) + aimY * 0.55, 3.95, 7.10);
    }
    return new THREE.Vector3(tx, 0, depth * (-teamSide));
  }

  showTimingFeedback(label, color) {
    // Route all stroke action labels cleanly to the compact mini-box right beside the Power Gauge!
    this.shotActionText = label;
    this.shotActionColor = color || '#35f5c6';
    this.shotActionTimer = 1.05;
    const box = document.getElementById('shot-action-box');
    if (box) {
      box.textContent = label;
      box.style.color = this.shotActionColor;
      box.style.borderColor = this.shotActionColor;
      box.style.display = 'block';
    }
    const tb = document.getElementById('timing-badge');
    if (tb) { tb.textContent = label; tb.style.display = 'none'; }
  }

  isAtJumpSmashSpot(actor) {
    if (!actor || !this.isRallyActive || !this.shuttleInFlight) return false;
    if (this.shuttleLastTeam === actor.teamSide) return false;
    const lp = this._cachedLanding && this._cachedLanding.pos;
    if (!lp) return false;
    if (lp.z * actor.teamSide <= -0.25) return false;
    return Math.hypot(actor.root.position.x - lp.x, actor.root.position.z - lp.z) <= 1.30;
  }

  _initMatchStats() {
    const empty = () => ({ p: { smashes: 0, drops: 0, clears: 0, errors: 0, maxSpd: 0 }, o: { smashes: 0, drops: 0, clears: 0, errors: 0, maxSpd: 0 }, rallyHits: 0, longestRally: 0, rallies: 0 });
    this.matchStats = empty();
    this.curSetStats = empty();
  }

  _renderStatsGrid(containerId, st, en) {
    const el = document.getElementById(containerId);
    if (!el || !st) return;
    const rows = [
      { lbl: en ? 'SMASHES' : 'ĐẬP CẦU (SMASH)', pv: st.p.smashes, ov: st.o.smashes },
      { lbl: en ? 'DROPS / NET' : 'BỎ NHỎ / GÀI LƯỚI', pv: st.p.drops, ov: st.o.drops },
      { lbl: en ? 'CLEARS / LIFTS' : 'PHÔNG / HẤT CẦU', pv: st.p.clears, ov: st.o.clears },
      { lbl: en ? 'UNFORCED ERRORS' : 'LỖI ĐÁNH HỎNG', pv: st.p.errors, ov: st.o.errors },
      { lbl: en ? 'MAX SPEED (KM/H)' : 'TỐC ĐỘ MAX (KM/H)', pv: st.p.maxSpd, ov: st.o.maxSpd }
    ];
    el.innerHTML = rows.map(r => {
      const tot = Math.max(1, r.pv + r.ov);
      const pw = Math.round((r.pv / tot) * 100);
      return `<div class="ms-row">
        <span class="ms-val p">${r.pv}</span>
        <div class="ms-mid">
          <span class="ms-lbl">${r.lbl}</span>
          <div class="ms-bar"><div class="ms-bar-p" style="width:${pw}%;"></div><div class="ms-bar-o" style="width:${100 - pw}%;"></div></div>
        </div>
        <span class="ms-val o">${r.ov}</span>
      </div>`;
    }).join('') + `<div class="ms-row"><span class="ms-val p"></span><div class="ms-mid"><span class="ms-lbl">${en ? `LONGEST RALLY: ${st.longestRally} HITS` : `PHA CẦU DÀI NHẤT: ${st.longestRally} NHỊP`}</span></div><span class="ms-val o"></span></div>`;
  }

  _buildInsightText(st, pWon, isFullMatch, en) {
    if (pWon) {
      if (st.p.smashes >= st.o.smashes + 2 && st.p.maxSpd >= 200) {
        return en ? `Strong attacking game — ${st.p.smashes} smashes (peak ${st.p.maxSpd} km/h)!` : `Thế trận tấn công áp đảo — ${st.p.smashes} cú đập (cao nhất ${st.p.maxSpd} km/h)!`;
      }
      if (st.o.errors >= st.p.errors + 2) {
        return en ? `Consistent rally play forced ${st.o.errors} opponent errors.` : `Đánh bền và chắc tay, ép đối thủ mắc ${st.o.errors} lỗi tự đánh hỏng!`;
      }
      if (st.p.drops >= st.o.drops + 2) {
        return en ? `Sharp net control (${st.p.drops} drops) kept your opponent scrambling!` : `Kiểm soát lưới quá mượt (${st.p.drops} pha bỏ nhỏ) làm đối thủ mất nhịp!`;
      }
      return isFullMatch
        ? (en ? `Balanced championship performance across ${this.setSummaries.length} sets!` : `Phong độ toàn diện và bản lĩnh trong suốt ${this.setSummaries.length} set đấu!`)
        : (en ? `Solid set win — keep up the rhythm into the next set!` : `Set đấu bản lĩnh — giữ vững nhịp độ này sang set tiếp theo!`);
    }
    if (st.p.errors >= st.o.errors + 2) {
      return en ? `Too many errors (${st.p.errors}). Slow down and aim inside the green lines!` : `Mắc hơi nhiều lỗi đánh hỏng (${st.p.errors} lỗi) — hãy căn nhịp ổn định hơn!`;
    }
    if (st.o.smashes >= st.p.smashes + 2) {
      return en ? `Opponent dominated the attack (${st.o.smashes} smashes). Try tighter drops & deeper clears!` : `Đối thủ tấn công rát (${st.o.smashes} cú đập) — thử gài lưới nhiều hơn và phông sâu!`;
    }
    return en ? `Close battle! Focus on footwork and attacking the open corners.` : `Thế trận rất cân bằng! Tập trung bộ pháp và khai thác góc trống sân đối thủ.`;
  }

  continueAfterSetBreak() {
    if (!this.setBreakActive) return;
    this.setBreakActive = false;
    const sbEl = document.getElementById('set-break-screen');
    if (sbEl) sbEl.classList.remove('active');
    if (this.isOnlineMatch && this.onlineIsHost) {
      this.social.sendReliableMatchEvent({ kind: 'SET_RESUME', sc: [this.playerScore, this.oppScore, this.playerSets, this.oppSets, this.servingTeam] });
      this.social.sendHostSnapshot(this._buildOnlineSnapshot(), true);
    }
    this.prepareServe();
  }

  clampActorToServeBox(actor, teamSide) {
    if (!actor) return;
    const doubles = this.mode === 'Doubles';
    const srvScore = this.servingTeam < 0 ? this.playerScore : this.oppScore;
    const srvRight = (this.isOnlineMatch && !this.onlineIsHost)
      ? !!this._netServeRight
      : ((doubles && this.currentServeSetup) ? (this.currentServeSetup.requiredSide === 'RIGHT') : ((srvScore % 2) === 0));
    const maxW = (doubles ? COURT.HALF_W_DOUBLES : COURT.HALF_W_SINGLES) - 0.16;
    const longZ = (doubles ? COURT.DOUBLES_LONG_SRV_Z : COURT.HALF_L) - 0.18;
    const shortZ = COURT.SHORT_SRV_Z + 0.14;
    const isRightHalf = (teamSide < 0) ? srvRight : !srvRight;
    const sMinX = isRightHalf ? -maxW : 0.16;
    const sMaxX = isRightHalf ? -0.16 : maxW;
    const sMinZ = teamSide < 0 ? -longZ : shortZ;
    const sMaxZ = teamSide < 0 ? -shortZ : longZ;
    const clX = THREE.MathUtils.clamp(actor.root.position.x, sMinX, sMaxX);
    const clZ = THREE.MathUtils.clamp(actor.root.position.z, sMinZ, sMaxZ);
    if (clX !== actor.root.position.x) { actor.root.position.x = clX; actor.vel.x = 0; }
    if (clZ !== actor.root.position.z) { actor.root.position.z = clZ; actor.vel.z = 0; }
  }

  executeStroke(actor, reqShot, targetPos, powerResult = null, overrideShuttlePos = null, shotId = null, immediateLaunch = false) {
    if (!immediateLaunch && actor.swingCooldown > 0) return;
    const sPos = overrideShuttlePos ? overrideShuttlePos.clone() : this.shuttlePos.clone();

    // UNIFIED BWF DOMINANT-HAND BACKHAND RULE (uses athlete's configured dominantHand 'R' | 'L'!):
    //   • Shuttle pressured to non-dominant side of court -> ALWAYS Backhand (auto back-to-net pivot regardless of target aim!),
    //     UNLESS the player specifically ran around behind the shuttle to take it on their dominant forehand side!
    //   • Shuttle on dominant side of court -> ALWAYS Forehand (never triggers Backhand just for aiming cross-court!).
    const handSign = actor.dominantHand === 'L' ? -1 : 1;
    const leftOffset = (actor.teamSide < 0 ? 1 : -1) * handSign * (sPos.x - actor.root.position.x);
    const isHigh = sPos.y > 1.65;
    const isLow = sPos.y < 0.85;
    const nearNet = Math.abs(sPos.z) < 2.35;
    const isBackhand = actor.isShuttleBackhand(sPos);

    // Pure Badminton Sweet-Spot Timing & Balance Quality (0..1)
    const dist = Math.hypot(sPos.x - actor.root.position.x, sPos.z - actor.root.position.z);
    const balancePenalty = Math.min(0.25, actor.vel.length() / 22);
    const sweetSpot = THREE.MathUtils.clamp(1.0 - Math.max(0, dist - 0.55) * 0.65 - balancePenalty, 0.2, 1.0);

    const alreadyAirborne = !!(actor.isJumping || actor.verticalY > 0.14);
    const airHoldMs = (alreadyAirborne && actor.isAirborneCoiling && actor.airJumpStartTime > 0)
      ? (performance.now() - actor.airJumpStartTime) : 0;
    const isTwoBeatDeception = alreadyAirborne && (reqShot === 'JumpDrop' || reqShot === 'JumpClear' || reqShot === 'JumpDrive') && airHoldMs >= 90;
    if (alreadyAirborne) {
      actor.airStrokeFired = true;
      actor.isAirborneCoiling = false;
    }

    let shot = reqShot;
    let animName = 'ForehandOverhead';
    let fullBody = true; // ALWAYS turn full-body hips & feet sideways (Forehand -84°) or 180° back-to-net (Taufik Backhand +146°)!
    let animSpeed = 1.48;
    let impactDelay = 0.085;
    let stamCost = 3.2;
    let startFromAirApex = false;
    let blockedJumpByStamina = false;

    if (shot === 'DiveRescue' || shot === 'DiveRescueNet') {
      const isNetSave = shot === 'DiveRescueNet';
      shot = isNetSave ? 'NetShot' : 'Lift';
      if (actor.stamina >= 8) {
        animName = 'DiveRescue';
        fullBody = true;
        impactDelay = 0.075;
        stamCost = 20.0;
        this.triggerDive(actor, sPos, 1.66);
        if (actor.isHuman) {
          this.showTimingFeedback(isNetSave ? (this.lang === 'en' ? 'DIVE NET SAVE!' : 'BAY CỨU LƯỚI!') : (this.lang === 'en' ? 'DIVE LIFT SAVE!' : 'BAY CỨU SÂU!'), '#ffd65a');
          this.shakeTimer = 0.12;
          this.shakeAmp = 0.09;
        }
      } else {
        animName = isBackhand ? 'BackhandNetDrop' : 'UnderhandLift';
        if (isBackhand) fullBody = true;
        impactDelay = 0.08;
        stamCost = 6.0;
      }
    } else if (shot === 'JumpDrop') {
      // UNIVERSAL MID-AIR JUMP DROP (2-Beat Fake-Smash Deception!)
      animName = isBackhand ? 'JumpBackhand' : 'JumpDrop';
      actor.isJumpSmashCoil = false;
      fullBody = true;
      startFromAirApex = alreadyAirborne;
      impactDelay = 0.085;
      stamCost = alreadyAirborne ? 4.5 : 14.0;
      if (!alreadyAirborne && actor.stamina >= 14) { actor.isJumping = true; actor.verticalVel = 3.85; this.sound.playJumpTakeoff(actor.root.position.x, this.isMenuDemo); }
    } else if (shot === 'JumpClear') {
      // UNIVERSAL MID-AIR JUMP PUNCH CLEAR (2-Beat Deception over net-rushers!)
      animName = isBackhand ? 'JumpBackhand' : 'JumpClear';
      actor.isJumpSmashCoil = false;
      fullBody = true;
      startFromAirApex = alreadyAirborne;
      impactDelay = 0.09;
      stamCost = alreadyAirborne ? 5.5 : 15.0;
      if (!alreadyAirborne && actor.stamina >= 15) { actor.isJumping = true; actor.verticalVel = 3.90; this.sound.playJumpTakeoff(actor.root.position.x, this.isMenuDemo); }
    } else if (shot === 'JumpDrive') {
      // UNIVERSAL MID-AIR JUMP DRIVE (High flat intercept!)
      animName = isBackhand ? 'JumpBackhand' : 'JumpDrive';
      actor.isJumpSmashCoil = false;
      fullBody = true;
      startFromAirApex = alreadyAirborne;
      impactDelay = 0.08;
      stamCost = alreadyAirborne ? 5.0 : 14.0;
      if (!alreadyAirborne && actor.stamina >= 14) { actor.isJumping = true; actor.verticalVel = 3.70; this.sound.playJumpTakeoff(actor.root.position.x, this.isMenuDemo); }
    } else if (shot === 'JumpSmash') {
      if (isBackhand && (sPos.y >= 1.38 || alreadyAirborne)) {
        animName = 'JumpBackhand';
        actor.isJumpSmashCoil = false;
        fullBody = true;
        startFromAirApex = alreadyAirborne;
        impactDelay = 0.09;
        stamCost = alreadyAirborne ? 6.0 : 16.0;
        if (!alreadyAirborne && actor.stamina >= 16) { actor.isJumping = true; actor.verticalVel = 3.95; this.sound.playJumpTakeoff(actor.root.position.x, this.isMenuDemo); }
      } else if (sPos.y < 1.38 && alreadyAirborne) {
        // Airborne low/mid ball on Smash -> Jump Drive!
        shot = 'JumpDrive';
        animName = 'JumpDrive';
        actor.isJumpSmashCoil = false;
        fullBody = true;
        startFromAirApex = true;
        impactDelay = 0.08;
        stamCost = 5.0;
      } else if ((sPos.y >= 1.38 || alreadyAirborne) && (alreadyAirborne || actor.stamina >= 18)) {
        animName = 'JumpSmash';
        // Dramatic double-knee tuck ONLY when jumping to smash RIGHT AT the shuttle landing spot!
        actor.isJumpSmashCoil = this.isAtJumpSmashSpot(actor);
        fullBody = true;
        startFromAirApex = alreadyAirborne;
        impactDelay = 0.10;
        stamCost = alreadyAirborne ? 6.5 : 18.0;
        if (!alreadyAirborne) { actor.isJumping = true; actor.verticalVel = 4.05; this.sound.playJumpTakeoff(actor.root.position.x, this.isMenuDemo); }
      } else if (sPos.y >= 1.55 && !isBackhand && actor.stamina < 18) {
        blockedJumpByStamina = true;
        shot = 'Smash';
        animName = 'ForehandOverhead';
        fullBody = true;
        impactDelay = 0.09;
        stamCost = 9.5;
      } else {
        shot = 'Drive';
        animName = isBackhand ? 'BackhandDrive' : 'ForehandDrive';
        fullBody = isBackhand || actor.vel.length() < 4.4;
        impactDelay = 0.075;
        stamCost = 4.2;
      }
    // Ensure shuttle height check for Smash/Drive conversion uses clean 1.50m threshold
    } else if (shot === 'Smash') {
      if (isBackhand && sPos.y >= 1.42) {
        shot = 'Smash';
        animName = 'BackhandClear';
        fullBody = true;
        animSpeed = 1.68;
        impactDelay = 0.085;
        stamCost = 10.5;
      } else if (sPos.y >= 1.50) {
        animName = 'ForehandOverhead';
        fullBody = true;
        impactDelay = 0.095;
        stamCost = 9.5;
      } else {
        // Mid/low shuttle -> automatically turns into fast flat Drive (Tạt cầu)!
        shot = 'Drive';
        animName = isBackhand ? 'BackhandDrive' : 'ForehandDrive';
        fullBody = isBackhand || actor.vel.length() < 4.4;
        impactDelay = 0.08;
        stamCost = 4.2;
      }
    } else if (shot === 'NetShot' || shot === 'Drop') {
      if (isLow || (nearNet && !isHigh)) {
        shot = 'NetShot';
        animName = isBackhand ? 'BackhandNetDrop' : 'ForehandNetDrop';
        fullBody = true;
        impactDelay = 0.075;
        stamCost = 8.0;
        this.triggerLunge(actor, sPos, 1.0);
      } else if (isHigh) {
        // Full-body Forehand/Backhand Overhead Drop (disguised identical to Clear/Smash!)
        shot = 'Drop';
        animName = isBackhand ? 'BackhandClear' : 'ForehandOverhead';
        fullBody = true;
        animSpeed = isBackhand ? 1.28 : 1.38;
        impactDelay = 0.09;
      } else {
        shot = 'Drop';
        animName = isBackhand ? 'BackhandNetDrop' : 'ForehandNetDrop';
        fullBody = true;
        impactDelay = 0.08;
      }
    } else if (shot === 'Clear' || shot === 'AttackClear' || shot === 'Lift') {
      if (isLow) {
        shot = 'Lift';
        animName = isBackhand ? 'BackhandNetDrop' : 'UnderhandLift';
        fullBody = true;
        impactDelay = 0.08;
        stamCost = 8.0;
        this.triggerLunge(actor, sPos, 0.98);
      } else if (isHigh || isBackhand) {
        // Full-body Forehand Clear or Taufik 180° Back-to-Net Backhand Clear!
        animName = isBackhand ? 'BackhandClear' : 'ForehandOverhead';
        fullBody = true;
        animSpeed = isBackhand ? 1.56 : 1.48;
        impactDelay = 0.09;
      } else {
        animName = 'ForehandDrive';
        fullBody = actor.vel.length() < 4.4;
        impactDelay = 0.08;
      }
    } else {
      animName = isLow ? (isBackhand ? 'BackhandNetDrop' : 'UnderhandLift') : (isBackhand ? 'BackhandDrive' : 'ForehandDrive');
      fullBody = isLow || actor.vel.length() < 4.4;
      impactDelay = 0.08;
    }

    if (actor.isHuman) {
      this.lastStrokeDebug = { reqShot, shot, isBackhand, animName, fullBody, alreadyAirborne, isTwoBeatDeception, leftOffset: +leftOffset.toFixed(3), y: +sPos.y.toFixed(3), ts: Date.now() };
      if (this.mode === 'Tutorial' && this.tutorial) this.tutorial.onPlayerStroke(shot, isBackhand);
    }

    const stamRatio = actor.stamina / Math.max(1, actor.attrs.maxStamina);
    const isExhausted = stamRatio < 0.28;

    // 2. PURE BADMINTON OFF-BALANCE / LATE-SHOT POSTURE PENALTY (0.65 .. 1.0)
    const runSpd = actor.vel.length();
    const fwdSignP = actor.teamSide < 0 ? 1 : -1;
    const localHitZ = (sPos.z - actor.root.position.z) * fwdSignP;
    let postureQuality = 1.0;
    if (runSpd > 3.0) postureQuality -= 0.22; // hitting while sprinting full speed!
    if (sPos.y < 1.10 && shot !== 'NetShot' && shot !== 'Lift') postureQuality -= 0.18;
    if (localHitZ < -0.15) postureQuality -= 0.22; // late shot behind shoulder!
    postureQuality = THREE.MathUtils.clamp(postureQuality, 0.65, 1.0);

    // 6. PURE BADMINTON TIMING ZONE (Early / Perfect / Late) based on contact depth Z!
    let timingState = 'PERFECT';
    if (actor.isHuman && !this.isMenuDemo && shot !== 'ServeShort' && shot !== 'ServeHigh') {
      if (localHitZ > 0.72) timingState = 'EARLY';
      else if (localHitZ < -0.06 || sPos.y < 0.85) timingState = 'LATE';
    }
    const timingSpeedBonus = timingState === 'PERFECT' ? 1.06 : (timingState === 'LATE' ? 0.82 : 0.96);
    if (timingState === 'EARLY') targetPos.x += (targetPos.x >= 0 ? 0.42 : -0.42); // Early hits swing wide!
    if (timingState === 'LATE' || postureQuality < 0.78) {
      // Weak late / off-balance shot drops shorter toward mid-court (setting up opponent!)
      targetPos.z *= (postureQuality < 0.78 ? 0.76 : 0.86);
    }

    if (actor.isHuman && !this.isMenuDemo) {
      const l = this.lang || getLang();
      let actKey = 'actDrive';
      if (animName === 'JumpBackhand') actKey = 'actJumpBh';
      else if (shot === 'JumpSmash') actKey = 'actJumpSmash';
      else if (shot === 'JumpDrop') actKey = isTwoBeatDeception ? 'actJumpDropFake' : 'actJumpDrop';
      else if (shot === 'JumpClear') actKey = 'actJumpClear';
      else if (shot === 'JumpDrive') actKey = 'actJumpDrive';
      else if (shot === 'Smash') actKey = isBackhand ? 'actBhSmash' : 'actSmash';
      else if (shot === 'Drop') actKey = isBackhand ? 'actBhDrop' : 'actDrop';
      else if (shot === 'NetShot') actKey = isBackhand ? 'actBhNet' : 'actNet';
      else if (shot === 'Clear') actKey = isBackhand ? 'actBhClear' : 'actClear';
      else if (shot === 'AttackClear') actKey = isBackhand ? 'actBhClear' : 'actAtkClear';
      else if (shot === 'Lift') actKey = isBackhand ? 'actBhLift' : 'actLift';
      else if (shot === 'Drive') actKey = isBackhand ? 'actBhDrive' : 'actDrive';
      const col = isTwoBeatDeception ? '#ffd65a'
        : isBackhand ? '#4ee6ff'
        : (shot === 'JumpSmash' || shot === 'Smash') ? '#ff7a3d'
        : (shot === 'Drop' || shot === 'JumpDrop' || shot === 'NetShot') ? '#35f5c6' : '#ffd65a';
      this.showTimingFeedback(t(actKey, l), col);
    }

    const fatigueScatter = isExhausted ? 0.28 : 0.0;
    // Worn Shuttlecock Accuracy Penalty: below 65% wear, feathers wobble & widen scatter -> swap shuttle to restore 100% accuracy!
    const wearScatter = (!this.isMenuDemo && this.shuttleWear < 70) ? ((70 - this.shuttleWear) / 60) * 0.72 : 0.0;
    const gaugeErr = powerResult ? powerResult.errorMargin : 0.0;
    const gaugeSpeedMul = (powerResult ? powerResult.speedMultiplier : 1.0) * postureQuality * timingSpeedBonus;
    const baseScatter = timingState === 'PERFECT' ? 0.05 : (0.14 + (1 - sweetSpot) * 0.34 + (1 - postureQuality) * 0.30);
    let scatter = (baseScatter + fatigueScatter + wearScatter + gaugeErr) / Math.max(0.6, actor.attrs.netPrecision);
    if (!actor.isHuman) {
      // Keep higher-tier AI shots sharp and disciplined (especially BWF Legend — very rare unforced outs!)
      const maxScat = [0.28, 0.22, 0.16, 0.10][THREE.MathUtils.clamp(this.difficulty, 0, 3)];
      scatter = Math.min(scatter, maxScat);
    }
    targetPos.x += (Math.random() - 0.5) * scatter;
    targetPos.z += (Math.random() - 0.5) * scatter;
    // Keep ALL AI shots disciplined inside the court lines (especially BWF Legend — very rare unforced outs!)
    if (!actor.isHuman && !this.isMenuDemo) {
      const wearSafe = this.shuttleWear < 70 ? 0.18 : 0.0;
      const marginX = [0.16, 0.22, 0.28, 0.36][THREE.MathUtils.clamp(this.difficulty, 0, 3)] + wearSafe;
      const marginZ = [0.18, 0.24, 0.30, 0.38][THREE.MathUtils.clamp(this.difficulty, 0, 3)] + wearSafe * 0.5;
      const hwC = (this.mode === 'Doubles' ? COURT.HALF_W_DOUBLES : COURT.HALF_W_SINGLES) - marginX;
      targetPos.x = THREE.MathUtils.clamp(targetPos.x, -hwC, hwC);
      targetPos.z = THREE.MathUtils.clamp(targetPos.z, -(COURT.HALF_L - marginZ), COURT.HALF_L - marginZ);
      // BWF Top 10 / Legend gently read the indoor arena AC draft
      if (this.difficulty >= 2 && this.arenaWind) {
        targetPos.x = THREE.MathUtils.clamp(targetPos.x - this.arenaWind.x * 0.45, -hwC, hwC);
        targetPos.z = THREE.MathUtils.clamp(targetPos.z - this.arenaWind.z * 0.45, -(COURT.HALF_L - marginZ), COURT.HALF_L - marginZ);
      }
    }

    actor.isSwinging = true;
    actor.swingCooldown = 0.26;
    actor.swingTimer = 0.44;
    actor.ikTargetWorld.copy(sPos);
    actor.ikTimer = 0.20;
    // Realistic recovery plant after deep clears, net lunges, backhands, or jump smashes!
    if (!this.isMenuDemo && this.mode !== 'Tutorial') {
      actor.triggerRecoveryDelay(sPos, shot, isBackhand);
    }
    // Rotate athlete body (±24°) toward target landing spot (Blender clips supply full -84° FH & +146°/+152° Taufik BH turn!)
    actor.faceShotDirection(targetPos, isBackhand);
    // 2-Phase Dynamic Swing Animator (Fast explosive wind-up -> Smooth Follow-Through; skips crouch if already mid-air!)
    const timingKey = (animName === 'JumpBackhand') ? 'JumpBackhand' : shot;
    const dynDelay = actor.playStrokeAnim(animName, fullBody, animSpeed, isBackhand ? 'backhand' : 'forehand', timingKey, startFromAirApex);
    // Predictive Root-Motion Slide Assist into racket reach (scaled by Move Assist setting!)
    if (actor.isHuman && this.shuttleInFlight) {
      actor.startSwingAssist(this.shuttlePos, this.shuttleVel, this.effectiveVt, dynDelay, this.footworkAssist);
    }
    // Crisp Racket Whoosh right at swing start!
    this.sound.playRacketWhoosh(shot === 'JumpSmash' || shot === 'Smash' ? 1.25 : 0.92, this.isMenuDemo);
    actor.stamina = Math.max(0, actor.stamina - stamCost);

    // Sweet-Spot Sideline Jump Smash OR Mid-Air 2-Beat Deception (Fake-Smash Drop / Jump Punch Clear) rewards player with AI freeze!
    this.lastPlayerWasSweetJumpSmash = (actor.isHuman && shot === 'JumpSmash' && (!powerResult || powerResult.zone === 'SWEET_SPOT') && Math.abs(targetPos.x) > 1.75);
    this.lastPlayerWasDeception = (actor.isHuman && (isTwoBeatDeception || (alreadyAirborne && (shot === 'JumpDrop' || shot === 'JumpClear'))));

    // Mark shuttle already claimed so opponent/double-hit can't interfere during wind-up to exact racket contact!
    this.shuttleLastTeam = actor.teamSide;
    const impObj = {
      delay: immediateLaunch ? 0 : Math.min(dynDelay, 0.16),
      actor,
      shot,
      targetPos: targetPos.clone(),
      isBackhand,
      sweetSpot,
      powerExtraMul: gaugeSpeedMul,
      overrideShuttlePos: overrideShuttlePos ? overrideShuttlePos.clone() : null,
      shotId: shotId || null
    };
    if (immediateLaunch) {
      actor.swingCooldown = 0.12;
      this.onRacketHitBall(impObj);
    } else {
      this.pendingImpacts.push(impObj);
    }
  }

  onRacketHitBall(imp) {
    if (!this.isRallyActive && !this.isMenuDemo) return;
    let contactPos = imp.overrideShuttlePos ? imp.overrideShuttlePos.clone() : this.shuttlePos.clone();
    // Clamp biomechanical contact height per shot type (no hitting a knee-high ball on Jump strokes!)
    if (imp.shot === 'JumpSmash' || imp.shot === 'JumpDrop' || imp.shot === 'JumpClear' || imp.shot === 'JumpDrive') {
      contactPos.y = THREE.MathUtils.clamp(contactPos.y, 2.36, 2.75);
    } else if (imp.shot === 'Smash' || imp.shot === 'Clear' || imp.shot === 'AttackClear') {
      if (contactPos.y >= 1.65) contactPos.y = THREE.MathUtils.clamp(contactPos.y, 1.98, 2.28);
    }
    contactPos = imp.actor.getRacketHeadWorldPos(contactPos);
    // Explosive biomechanical forearm supination + safe wrist snap (Taufik / Lee Zii Jia feel!)
    const snapDeg = (imp.shot === 'JumpSmash' || imp.shot === 'Smash') ? 36
      : (imp.shot === 'Clear' || imp.shot === 'AttackClear' ? (imp.isBackhand ? 34 : 26)
      : (imp.shot === 'Drive' || imp.shot === 'JumpDrive' ? 30 : 22));
    imp.actor.triggerWristSnap(snapDeg, imp.isBackhand);
    this.launchShuttle(contactPos, imp.targetPos, imp.actor.teamSide, imp.shot, imp.actor, imp.isBackhand, imp.sweetSpot, imp.powerExtraMul || 1.0, imp.shotId || null);
  }

  triggerLunge(actor, sPos, mult = 0.98) {
    const dx = sPos.x - actor.root.position.x;
    const dz = sPos.z - actor.root.position.z;
    const len = Math.hypot(dx, dz);
    if (len > 0.25) {
      const clampedMult = Math.min(mult, 1.18);
      actor.lungeVel.set((dx / len) * actor.attrs.moveSpeed * clampedMult, 0, (dz / len) * actor.attrs.moveSpeed * clampedMult);
      actor.lungeTimer = 0.17;
    }
  }

  // Heroic full-body Dive & Floor-Slide Rescue!
  // For the player, dives STRICTLY in the exact direction pressed (WASD / Arrow / Mobile Joystick:
  // e.g. A+K dives left, D+K dives right, S+J dives back, W+K dives forward, diagonals too!).
  triggerDive(actor, sPos, mult = 1.66) {
    const dx = sPos.x - actor.root.position.x;
    const dz = sPos.z - actor.root.position.z;
    const len = Math.hypot(dx, dz);
    let nx = len > 0.15 ? dx / len : 0;
    let nz = len > 0.15 ? dz / len : (actor.teamSide < 0 ? 1 : -1);
    if (actor.isHuman) {
      const stick = this.getScreenStick();
      if (stick && stick.lengthSq() > 0.06) {
        const flip = (this.isOnlineMatch && this.onlineSlot >= 2) ? -1 : 1;
        const ux = -stick.x * flip;
        const uz = stick.y * flip;
        const uLen = Math.hypot(ux, uz) || 1;
        nx = ux / uLen;
        nz = uz / uLen;
      }
    }
    actor.diveDirX = nx;
    actor.diveDirZ = nz;
    actor.diveDur = 0.38;
    actor.diveTimer = 0.38;
    actor.lungeTimer = 0.0;
    actor.lungeVel.set(nx * actor.attrs.moveSpeed * mult, 0, nz * actor.attrs.moveSpeed * mult);
    if (!actor.isJumping && actor.verticalY <= 0.10) {
      actor.isJumping = true;
      actor.verticalVel = 2.05; // crisp airborne takeoff before sliding along mat!
    }
  }

  getScreenStick() {
    // Physical hardware e.code -> 100% immune to Vietnamese IME (UniKey/Telex/VNI)!
    let kx = (this.keys['KeyD'] || this.keys['ArrowRight'] ? 1 : 0) - (this.keys['KeyA'] || this.keys['ArrowLeft'] ? 1 : 0);
    let ky = (this.keys['KeyW'] || this.keys['ArrowUp'] ? 1 : 0) - (this.keys['KeyS'] || this.keys['ArrowDown'] ? 1 : 0);
    if (this.joystickVec.lengthSq() > 0.005) return this.joystickVec;
    const v = new THREE.Vector2(kx, ky);
    if (v.lengthSq() > 1) v.normalize();
    return v;
  }

  updateAI(actor, dt) {
    if (actor.isHuman || this.mode === 'Tutorial' || !this.isRallyActive || !this.shuttleInFlight) {
      actor.moveInput.set(0, 0, 0);
      return;
    }

    // DEDICATED 2v2 DOUBLES PARTNER AI: STRICT HUMAN-FIRST PRIORITY!
    // Partner guards the FRONT NET by default so the player gets fun backcourt clears/smashes,
    // NEVER steals deep lobs out from under the player, and only rescues tight net shots or hopeless far corners!
    if (actor.isDoublesPartner && this.human) {
      const headingToUs = this.shuttleVel.z < -0.1 && this.shuttleLastTeam > 0;
      if (headingToUs) {
        const sim = simulateLanding(this.shuttlePos, this.shuttleVel, this.effectiveVt);
        const intercept = sim.pos;
        const pPos = this.human.root.position;
        const aPos = actor.root.position;
        const dPlayer = Math.hypot(pPos.x - intercept.x, pPos.z - intercept.z);
        const dPartner = Math.hypot(aPos.x - intercept.x, aPos.z - intercept.z);
        const stick = this.getScreenStick();
        const humanHoldingAction = !!(this.kbChargeBtn || this.touchChargeBtn || this.queuedShot || this.human.isJumping);
        let humanMovingToward = false;
        if (stick.lengthSq() > 0.04 && dPlayer > 0.2) {
          const mx = -stick.x;
          const mz = stick.y;
          const dot = (mx * (intercept.x - pPos.x) + mz * (intercept.z - pPos.z)) / (Math.hypot(mx, mz) * dPlayer);
          if (dot > 0.20) humanMovingToward = true;
        }
        const isDeepBackcourt = intercept.z < -3.35;
        const isTightNet = intercept.z > -2.35;
        const humanClearlyAtNet = pPos.z > -2.55;
        const dShuttlePartner = Math.hypot(aPos.x - this.shuttlePos.x, aPos.z - this.shuttlePos.z);
        const partnerAlreadyCommitted = (dPartner <= 1.40 && dPartner + 0.35 < dPlayer)
          || (this.partnerIsClaiming && dPartner + 0.45 < dPlayer)
          || (this.partnerIsClaiming && dShuttlePartner <= 1.65 && dPlayer > 1.85);
        const humanCloseAndReady = dPlayer <= 1.65 && (humanHoldingAction || humanMovingToward || dPlayer <= dPartner + 0.25);

        // SMART REAL-BADMINTON COMMITMENT:
        //  1) If Partner ALREADY moved into position / is clearly closer while the player is slow/far (>1.65m):
        //     Partner COMMITS and hits the shuttle — NEVER hesitate/drop the ball!
        //  2) Only yield when the player is genuinely close (<=1.65m) and ready/charging/jumping,
        //     or when the ball is clearly in the player's zone & reachable by the player.
        if (partnerAlreadyCommitted && !humanCloseAndReady) {
          this.partnerIsClaiming = true;
        } else if (humanCloseAndReady) {
          this.partnerIsClaiming = false;
        } else if (isDeepBackcourt && !humanClearlyAtNet) {
          this.partnerIsClaiming = (dPartner + 0.75 < dPlayer && dPlayer > 2.25) || (dPlayer > 3.25 && dPartner < dPlayer);
        } else if (isTightNet && pPos.z < -3.15) {
          this.partnerIsClaiming = (dPartner + 0.35 < dPlayer);
        } else {
          this.partnerIsClaiming = (dPartner + 0.65 < dPlayer && dPlayer > 2.05) || (dPlayer > 2.55 && dPartner < dPlayer);
        }

        if (this.partnerIsClaiming) {
          this.steerActor(actor, intercept.x - 0.14, intercept.z - 0.20);
          if (actor.canReach(this.shuttlePos, 0.25) && this.shuttlePos.z < 0.15) {
            this.isServeShotInFlight = false;
            const hw = COURT.HALF_W_DOUBLES - 0.30;
            const ox = this.opp1 ? this.opp1.root.position.x : 0;
            const tx = ox > 0.3 ? -hw * 0.82 : (ox < -0.3 ? hw * 0.82 : (Math.random() > 0.5 ? hw * 0.78 : -hw * 0.78));
            let shot = 'Drive', tz = 4.6;
            if (this.shuttlePos.y < 1.15) {
              shot = Math.abs(this.shuttlePos.z) < 2.2 ? 'NetShot' : 'Lift';
              tz = shot === 'NetShot' ? 1.15 : 6.05;
            } else if (this.shuttlePos.y > 2.05) {
              shot = actor.stamina >= 20 ? 'JumpSmash' : 'Smash';
              tz = 3.6 + Math.random() * 1.1;
            } else if (Math.abs(this.shuttlePos.z) < 2.3) {
              shot = 'Drop'; tz = 1.45;
            }
            this.executeStroke(actor, shot, new THREE.Vector3(tx, 0, tz));
          }
          return;
        }
      } else {
        this.partnerIsClaiming = false;
      }

      // Dynamic Tactical Rotation (NEVER camp deep backcourt at -4.85 unless player actually rushed the net!):
      const pPos = this.human.root.position;
      let tx = 0, tz = -1.95;
      if (this.doublesTeamState === 'ATTACK') {
        if (pPos.z > -2.55) {
          // Human explicitly pressing at the net -> Partner rotates behind to cover deep backcourt!
          tz = -4.65;
          tx = -pPos.x * 0.40;
        } else {
          // Default ATTACK: Human owns mid/backcourt smashes & clears -> Partner guards front T-line!
          tz = -1.95;
          tx = THREE.MathUtils.clamp(this.shuttlePos.x * 0.45, -1.7, 1.7);
        }
      } else {
        // SIDE-BY-SIDE DEFENSE: Partner holds opposite lane & yields deep middle clears to human!
        tz = -3.70;
        tx = pPos.x < 0 ? 1.55 : -1.55;
      }
      this.steerActor(actor, tx, tz);
      return;
    }

    const prof = AI_PROFILES[THREE.MathUtils.clamp(this.difficulty, 0, 3)];
    actor.gripFactor = prof.gripFactor;
    const headingToMe = (actor.teamSide > 0 && this.shuttleVel.z > 0.1) || (actor.teamSide < 0 && this.shuttleVel.z < -0.1);
    if (headingToMe && this.shuttleLastTeam !== actor.teamSide) {
      if (!actor.aiReacted || actor.aiLastHitter !== this.shuttleLastTeam) {
        actor.aiReacted = true;
        actor.aiLastHitter = this.shuttleLastTeam;
        // 1. Compute actual landing ONCE per incoming shot & lock destination with difficulty predictionError!
        const simInit = simulateLanding(this.shuttlePos, this.shuttleVel, this.effectiveVt);
        const errRad = this.isMenuDemo ? 0.12 : prof.predictionError;
        const ang = Math.random() * Math.PI * 2;
        const off = Math.random() * errRad;
        actor.aiLockedTarget.set(
          THREE.MathUtils.clamp(simInit.pos.x + Math.cos(ang) * off, -COURT.HALF_W_DOUBLES, COURT.HALF_W_DOUBLES),
          0,
          actor.teamSide > 0
            ? THREE.MathUtils.clamp(simInit.pos.z + Math.sin(ang) * off, 0.48, COURT.HALF_L)
            : THREE.MathUtils.clamp(simInit.pos.z + Math.sin(ang) * off, -COURT.HALF_L, -0.48)
        );
        // 2. Human-like AI Reaction + Wrong-Foot / Front↔Back Deception Penalty + Fatigue!
        const aiStamRatio = actor.stamina / Math.max(1, actor.attrs.maxStamina);
        const fatigueDelay = aiStamRatio < 0.30 ? 0.06 : 0;
        const jsReward = (actor.teamSide > 0 && this.lastPlayerWasSweetJumpSmash) ? (this.difficulty === 3 ? 0.11 : 0.09) : 0;
        // 2-Beat Mid-Air Deception Freeze! Opponent braced for Smash & got fooled by Fake-Smash Jump Drop / Jump Punch Clear!
        const deceptionFreeze = (!this.isMenuDemo && actor.teamSide > 0 && this.lastPlayerWasDeception) ? ([0.30, 0.24, 0.16, 0.11][this.difficulty]) : 0;
        const isSweetJumpSmash = (this.lastShotType === 'JumpSmash' && this.lastPlayerWasSweetJumpSmash);
        const aiZ = Math.abs(actor.root.position.z);
        const landZ = Math.abs(simInit.pos.z);
        // If AI is trapped deep (>=4.7m) and receives a tight drop (<=2.35m), OR hugging net (<=2.35m) and receives a deep clear (>=5.0m)!
        const trappedFrontBack = (aiZ >= 4.70 && landZ <= 2.35) || (aiZ <= 2.35 && landZ >= 5.00);
        const trapDelay = (!this.isMenuDemo && trappedFrontBack) ? ([0.24, 0.16, 0.09, 0.06][this.difficulty]) : 0;
        const easyFreeze = (!this.isMenuDemo && this.difficulty === 0 && actor.teamSide > 0 && isSweetJumpSmash && Math.random() < 0.22);
        actor.aiShotHitRadius = this.isMenuDemo ? 1.25 : (easyFreeze ? 0.62 : prof.aiHitRadius);
        // Short serve return readiness: react immediately on incoming serves so AI stops missing short serves!
        const isIncomingServe = this.isServeShotInFlight && actor.teamSide !== this.servingTeam;
        actor.aiReactionTimer = this.isMenuDemo ? 0.05 : (isIncomingServe ? Math.min(0.05, prof.reaction * 0.35) : (easyFreeze ? 0.32 : (prof.reaction + fatigueDelay + jsReward + trapDelay + deceptionFreeze)));
        actor.playAnim('SplitStep', 0.06, 1.3);
      }
      if (actor.aiReactionTimer > 0) {
        actor.aiReactionTimer -= dt;
        actor.moveInput.set(0, 0, 0);
        return;
      }

      // Smart anticipatory homing: read aimed cross-court & short-serve shots smoothly before the shuttle drops!
      const rawDist = Math.hypot(this.shuttlePos.x - actor.root.position.x, this.shuttlePos.z - actor.root.position.z);
      const intercept = actor.aiLockedTarget;
      let txSteer = intercept.x + 0.10 * actor.teamSide;
      let tzSteer = intercept.z + (this.isServeShotInFlight ? 0.05 : 0.14) * actor.teamSide;
      if (rawDist < 3.60 || this.isServeShotInFlight || (this.shuttlePos.y < 2.55 && Math.sign(this.shuttlePos.z) === actor.teamSide)) {
        const homing = this.isServeShotInFlight ? 0.85 : THREE.MathUtils.clamp((3.60 - rawDist) / 2.2, 0.35, 0.94);
        txSteer = THREE.MathUtils.lerp(txSteer, this.shuttlePos.x, homing);
        tzSteer = THREE.MathUtils.lerp(tzSteer, this.shuttlePos.z + (this.isServeShotInFlight ? 0.02 : 0.08) * actor.teamSide, homing);
      }

      if (actor.partner) {
        const dMe = Math.hypot(actor.root.position.x - txSteer, actor.root.position.z - tzSteer);
        const dPart = Math.hypot(actor.partner.root.position.x - txSteer, actor.partner.root.position.z - tzSteer);
        if (dMe > dPart + 0.35) {
          this.steerActor(actor, -txSteer * 0.35, (Math.abs(tzSteer) < 2.6 ? 4.6 : 2.0) * actor.teamSide);
          return;
        }
      }

      this.steerActor(actor, txSteer, tzSteer);

      // Realistic AI reach: respect difficulty aiHitRadius (do NOT inflate Easy/Normal to 0.98m when wrong-footed!)
      const activeReach = actor.aiShotHitRadius;
      if (actor.canReachRadius(this.shuttlePos, activeReach) && ((actor.teamSide > 0 && this.shuttlePos.z > -0.15) || (actor.teamSide < 0 && this.shuttlePos.z < 0.15))) {
        this.isServeShotInFlight = false;
        const oppSide = -actor.teamSide;
        const hw = (this.mode === 'Doubles' ? COURT.HALF_W_DOUBLES : COURT.HALF_W_SINGLES) - 0.30;
        const ox = actor.primaryOpp ? actor.primaryOpp.root.position.x : 0;
        const oz = actor.primaryOpp ? actor.primaryOpp.root.position.z : 3.6 * oppSide;
        // Tactical 4-corner targeting: attack the open side opposite the player (safer margin on worn shuttles!)
        const sideAimRatio = this.shuttleWear < 70 ? 0.72 : (this.difficulty === 3 ? 0.80 : 0.84);
        const tx = ox > 0.45 ? -hw * sideAimRatio : (ox < -0.45 ? hw * sideAimRatio : (Math.random() > 0.5 ? hw * sideAimRatio : -hw * sideAimRatio));
        const smashChance = this.isMenuDemo ? 0.42 : [0.22, 0.50, 0.70, 0.84][this.difficulty];
        const oppAtNet = Math.abs(oz) < 2.65;
        const oppDeep = Math.abs(oz) > 4.55;
        let shot = 'Clear', tz = 5.75 * oppSide;
        if (this.mode === 'Doubles' && !this.isMenuDemo) {
          // Authentic BWF 2v2 Doubles rally mix: alternate Drop/NetShot, Drive, Clear/Lift, and Smash
          // so a front-net human ALWAYS stays actively engaged (NEVER spamming 80-100% deep clears to the AI partner!)
          const r = Math.random();
          if (this.shuttlePos.y < 1.15) {
            if (Math.abs(this.shuttlePos.z) < 2.65) {
              if (r < 0.38) {
                shot = 'NetShot'; tz = (0.95 + Math.random() * 0.65) * oppSide;
              } else if (r < 0.68) {
                shot = 'Drive'; tz = (2.25 + Math.random() * 1.45) * oppSide;
              } else {
                shot = 'Lift'; tz = (5.45 + Math.random() * 0.70) * oppSide;
              }
            } else if (r < 0.44) {
              shot = 'Drive'; tz = (2.40 + Math.random() * 1.55) * oppSide;
            } else if (r < 0.68) {
              shot = 'Drop'; tz = (1.15 + Math.random() * 0.75) * oppSide;
            } else {
              shot = 'Lift'; tz = (5.50 + Math.random() * 0.65) * oppSide;
            }
          } else if (this.shuttlePos.y > 2.08 && Math.abs(this.shuttlePos.z) < 5.4 && r < Math.min(0.46, smashChance * 0.62)) {
            shot = (this.difficulty >= 2) ? 'JumpSmash' : 'Smash';
            tz = (2.15 + Math.random() * 2.15) * oppSide;
          } else if (oppAtNet) {
            // Human guarding front net: mix flat Drives, soft Drops/NetShots, occasional Clear & Smash (NO Clear spam!)
            const r2 = Math.random();
            if (r2 < 0.36) {
              shot = 'Drive'; tz = (2.15 + Math.random() * 1.65) * oppSide;
            } else if (r2 < 0.66) {
              shot = Math.abs(this.shuttlePos.z) < 2.4 ? 'NetShot' : 'Drop';
              tz = (1.05 + Math.random() * 0.75) * oppSide;
            } else if (r2 < 0.88) {
              shot = this.difficulty >= 1 ? 'AttackClear' : 'Clear';
              tz = (5.55 + Math.random() * 0.65) * oppSide;
            } else if (this.shuttlePos.y >= 1.80) {
              shot = 'Smash'; tz = (2.55 + Math.random() * 1.65) * oppSide;
            } else {
              shot = 'Drive'; tz = (2.40 + Math.random() * 1.40) * oppSide;
            }
          } else {
            // Human in mid/backcourt: lively mix of Drop, Drive, Clear, and Smash
            const r2 = Math.random();
            if (r2 < 0.32) {
              shot = 'Drop'; tz = (1.10 + Math.random() * 0.75) * oppSide;
            } else if (r2 < 0.64) {
              shot = 'Drive'; tz = (2.80 + Math.random() * 1.65) * oppSide;
            } else if (r2 < 0.82 && this.shuttlePos.y >= 1.85) {
              shot = this.difficulty >= 2 ? 'JumpSmash' : 'Smash';
              tz = (3.00 + Math.random() * 1.65) * oppSide;
            } else {
              shot = this.difficulty >= 1 ? 'AttackClear' : 'Clear';
              tz = (5.50 + Math.random() * 0.65) * oppSide;
            }
          }
        } else if (this.shuttlePos.y < 1.15) {
          // Singles: Player hugging net -> deep defensive Lift over head; Player deep -> tight Net Hairpin!
          if (!oppAtNet && Math.abs(this.shuttlePos.z) < 2.35 && oppDeep && Math.random() < 0.58) {
            shot = 'NetShot'; tz = (0.95 + Math.random() * 0.55) * oppSide;
          } else {
            shot = 'Lift'; tz = (5.75 + Math.random() * 0.65) * oppSide;
          }
        } else if (oppAtNet && Math.random() < 0.78) {
          // Singles: Player stands close to net -> AI prioritizes deep attacking Clear to back baseline!
          shot = this.difficulty >= 1 ? 'AttackClear' : 'Clear';
          tz = (5.85 + Math.random() * 0.55) * oppSide;
        } else if (this.shuttlePos.y > 2.08 && Math.abs(this.shuttlePos.z) < 5.4 && Math.random() < smashChance) {
          shot = (this.isMenuDemo || this.difficulty >= 2) ? 'JumpSmash' : 'Smash';
          tz = (3.1 + Math.random() * 1.6) * oppSide;
        } else if (oppDeep && Math.random() < 0.65) {
          // Singles: Player stuck deep at baseline -> AI punishes with tight Drop shot!
          shot = 'Drop'; tz = (1.10 + Math.random() * 0.75) * oppSide;
        } else if (Math.random() < 0.35) {
          shot = 'Drive'; tz = (4.1 + Math.random() * 1.2) * oppSide;
        }
        this.executeStroke(actor, shot, new THREE.Vector3(tx, 0, tz));
      }
    } else {
      actor.aiReacted = false;
      // Core Badminton Tactical Rule: Return smoothly to Center Base (depth scaled by AI recovery discipline!)
      const baseX = actor.partner ? (actor.isFrontDoubles ? -1.2 : 1.2) : 0;
      const baseZ = (actor.partner && actor.isFrontDoubles ? 2.1 : 3.55) * actor.teamSide;
      if (Math.hypot(actor.root.position.x - baseX, actor.root.position.z - baseZ) > 0.25) {
        this.steerActor(actor, baseX, baseZ);
      } else {
        actor.moveInput.set(0, 0, 0);
      }
    }
  }

  steerActor(actor, tx, tz) {
    const dx = tx - actor.root.position.x;
    const dz = tz - actor.root.position.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.16) actor.moveInput.set(0, 0, 0);
    else actor.moveInput.set(dx / d, 0, dz / d);
  }

  stepShuttlePhysics(dt) {
    if (!this.shuttleInFlight) return;
    // Dynamic sub-stepping prevents high-speed 400-565 km/h smashes from tunneling through net or floor!
    const sub = this.shuttleVel.length() > 45 ? 12 : 6;
    const sdt = dt / sub;
    const vt = this.effectiveVt;
    const dragC = GRAVITY / (vt * vt);

    for (let i = 0; i < sub; i++) {
      const prevZ = this.shuttlePos.z;
      stepShuttle(this.shuttlePos, this.shuttleVel, sdt, dragC);
      // Subtle indoor arena AC crosswind drift (stronger high up during Clears/Lifts!)
      if (!this.isMenuDemo && this.arenaWind) {
        const altFactor = THREE.MathUtils.clamp(this.shuttlePos.y / 3.5, 0.15, 1.25);
        this.shuttleVel.x += this.arenaWind.x * altFactor * sdt;
        this.shuttleVel.z += this.arenaWind.z * altFactor * sdt;
      }
      // Damaged / missing-feather shuttlecock aerodynamic instability & gentle lateral wobble (< 70% wear!)
      // (Skipped during live online matches so Host & Guest run identical deterministic arcs!)
      if (!this.isMenuDemo && !this.isOnlineMatch && this.shuttleWear < 70) {
        const dmg = THREE.MathUtils.clamp((70 - this.shuttleWear) / 60, 0, 1);
        const phase = this.shuttleFlightAge * (13 + dmg * 9) + (this.shuttleWobbleSeed || 0);
        const wx = Math.sin(phase) * (0.55 * dmg) + (this.shuttleDriftBias ? this.shuttleDriftBias.x : 0);
        const wz = Math.cos(phase * 0.78) * (0.35 * dmg) + (this.shuttleDriftBias ? this.shuttleDriftBias.y : 0);
        this.shuttleVel.x += wx * sdt;
        this.shuttleVel.z += wz * sdt;
      }
      this.shuttleFlightAge += sdt;

      // REALISTIC SOFT NYLON NET COLLISION + PROBABILISTIC TOP NET-CORD TRICKLE (NOT a brick wall!)
      if (!this.netResolvedThisStroke && ((this.shuttlePos.z <= 0 && prevZ >= 0) || (this.shuttlePos.z >= 0 && prevZ <= 0))) {
        const netH = COURT.getNetHeight(this.shuttlePos.x);
        if (Math.abs(this.shuttlePos.x) <= COURT.HALF_W_DOUBLES + 0.04) {
          const hitSideSign = prevZ !== 0 ? Math.sign(prevZ) : Math.sign(this.shuttleLastTeam || -1);
          if (this.shuttlePos.y < netH - 0.07) {
            // Lower soft nylon mesh (<1.48m): shuttle tangles & slides straight down hitting side!
            this.touchedNet = true;
            this.netResolvedThisStroke = true;
            if (!this.isMenuDemo) this.shuttleWear = Math.max(10, this.shuttleWear - 0.85);
            this._cachedLandingVer = -1;
            this._shuttleVersion = (this._shuttleVersion || 0) + 1;
            this.shuttlePos.z = hitSideSign * 0.05;
            this.shuttleVel.set(this.shuttleVel.x * 0.08, -1.25, -hitSideSign * 0.12);
            this.sound.play('net', this.isMenuDemo ? 0.22 : 0.88, 1.0, 0, 'court');
            if (this.isOnlineMatch && this.onlineIsHost && this.social) {
              this.social.sendHostSnapshot(this._buildOnlineSnapshot({ kind: 'net' }), true);
            }
          } else if (this.shuttlePos.y <= netH + 0.035) {
            // White top net cord tape (1.48m - 1.58m): 62% lucky tumble over if moving up/flat fast!
            this.touchedNet = true;
            this.netResolvedThisStroke = true;
            this._cachedLandingVer = -1;
            this._shuttleVersion = (this._shuttleVersion || 0) + 1;
            const fastFlat = (this.shuttleVel.y > -1.0 || Math.abs(this.shuttleVel.z) > 4.5);
            const luckyRollOver = Math.random() < (fastFlat ? 0.62 : 0.38);
            this.sound.play('net', this.isMenuDemo ? 0.18 : 0.78, 1.0, 0, 'court');
            if (luckyRollOver) {
              this.shuttlePos.z = -hitSideSign * 0.05;
              this.shuttlePos.y = netH + 0.04;
              const overSpd = Math.max(1.55, Math.abs(this.shuttleVel.z) * 0.28);
              this.shuttleVel.set(this.shuttleVel.x * 0.45, Math.max(0.95, this.shuttleVel.y * 0.20 + 1.15), -hitSideSign * overSpd);
              if (!this.isMenuDemo) this.showBanner('CẠP LƯỚI ĂN MAY! (NET CORD)', '#ffd65a');
            } else {
              this.shuttlePos.z = hitSideSign * 0.05;
              this.shuttleVel.set(this.shuttleVel.x * 0.10, -1.10, hitSideSign * 0.16);
              if (!this.isMenuDemo) this.showBanner('CẠP LƯỚI RƠI XUỐNG!', '#ff5c4d');
            }
            if (this.isOnlineMatch && this.onlineIsHost && this.social) {
              this.social.sendHostSnapshot(this._buildOnlineSnapshot({ kind: 'net' }), true);
            }
          }
        }
      }

      // Keep shuttle hovering right at racket sweet-spot during the brief 80ms OnRacketHitBall wind-up so it cannot touch floor!
      // (Body-touch fault intentionally removed so close-to-body shuttles are ALWAYS playable!)
      if (this.pendingImpacts.length > 0 && this.shuttlePos.y < 0.25) {
        this.shuttlePos.y = 0.25;
        this.shuttleVel.y = Math.max(0, this.shuttleVel.y);
      }

      if (this.shuttlePos.y <= 0.025) {
        this.shuttlePos.y = 0.025;
        this.shuttleInFlight = false;
        this.shuttleVel.set(0, 0, 0);
        this.handleLanding(this.shuttlePos.clone());
        return;
      }
    }

    // 4. PURE BADMINTON SHUTTLECOCK AERODYNAMICS: Smooth Quaternion.slerp + Apex Nose-Dive + Early Wobble!
    const spd = this.shuttleVel.length();
    if (spd > 0.05) {
      if (!this._qShuttleTmp) {
        this._qShuttleTmp = new THREE.Quaternion();
        this._mShuttleTmp = new THREE.Matrix4();
        this._vShuttleDir = new THREE.Vector3();
        this._vShuttleUp = new THREE.Vector3(0, 1, 0);
      }
      this._vShuttleDir.copy(this.shuttleVel);
      // Near trajectory apex (vy ~ 0, low speed), bias cork nose gracefully downward so it dives smoothly!
      if (spd < 4.2 && this.shuttleVel.y < 1.6) {
        this._vShuttleDir.y -= (1.0 - Math.min(1, spd / 4.2)) * 2.2;
      }
      // Visible wobble/flutter when feathers are damaged (< 70% wear) + initial racket departure wobble!
      if (this.shuttleFlightAge < 0.12) {
        const wob = (1.0 - this.shuttleFlightAge / 0.12) * Math.sin(this.shuttleFlightAge * 46) * 0.18;
        this._vShuttleDir.x += wob * spd * 0.2;
      }
      if (!this.isMenuDemo && this.shuttleWear < 70) {
        const dmg = THREE.MathUtils.clamp((70 - this.shuttleWear) / 60, 0, 1);
        const wAmp = 0.42 * dmg;
        const tW = this.shuttleFlightAge * (16 + dmg * 8) + (this.shuttleWobbleSeed || 0);
        this._vShuttleDir.x += Math.sin(tW) * wAmp;
        this._vShuttleDir.y += Math.cos(tW * 1.15) * wAmp * 0.48;
      }
      this._vShuttleDir.normalize();
      this._mShuttleTmp.lookAt(this._vShuttleDir, new THREE.Vector3(0, 0, 0), this._vShuttleUp);
      this._qShuttleTmp.setFromRotationMatrix(this._mShuttleTmp);
      const turnSpeed = THREE.MathUtils.clamp(spd * 1.5, 4.0, 20.0);
      this.shuttleObj.quaternion.slerp(this._qShuttleTmp, Math.min(1, turnSpeed * dt));
    }
    if (this.hawkEyeTrail.length === 0 || this.hawkEyeTrail[this.hawkEyeTrail.length - 1].distanceTo(this.shuttlePos) > 0.08) {
      this.hawkEyeTrail.push(this.shuttlePos.clone());
      if (this.hawkEyeTrail.length > 85) this.hawkEyeTrail.shift();
    }
    this.shuttleTrail.update(this.shuttlePos, this.camera.position, this.shuttleInFlight);
  }

  handleLanding(pos) {
    if (this.isMenuDemo) {
      this.demoRestartTimer = 0.9;
      return;
    }

    this.lastImpactPos.copy(pos);
    this.impactMarker.position.set(pos.x, 0.019, pos.z);
    this.impactMarker.visible = true;

    if (this.mode === 'Tutorial') {
      if (this.tutorial) this.tutorial.onShuttleLanded();
      return;
    }

    if (this.mode === 'Training') {
      if (this.shuttleLastTeam < 0 && pos.z > 0.1) {
        const d = Math.hypot(pos.x - this.trainTarget.x, pos.z - this.trainTarget.z);
        if (d <= 1.30) {
          this.trainHits++;
          Save.coins += 15;
          this.sound.play('win', 0.8);
          this.showBanner(`CHÍNH XÁC! +15 XU (${this.trainHits}/${this.trainAttempts})`, '#35f5c6');
          this.pickTrainingTarget();
        } else {
          this.showBanner(`LỆCH ${d.toFixed(1)}m`, '#ffd65a');
        }
        this.refreshScoreboard();
      }
      return;
    }

    this.isRallyActive = false;
    this.inServeBoxPhase = false;
    const doubles = this.mode === 'Doubles';
    const srvScoreEval = this.servingTeam < 0 ? this.playerScore : this.oppScore;
    const wasServe = this.isServeShotInFlight;
    const evalRes = COURT.evaluateLanding(pos.x, pos.z, doubles, wasServe, this.servingTeam, srvScoreEval);
    let winner;
    let inB = evalRes.isIn;

    if (wasServe) {
      if (doubles && this.currentServeSetup) {
        const srvTeamStr = this.servingTeam < 0 ? 'PLAYER_TEAM' : 'AI_TEAM';
        const dRes = DoublesServeManager.checkServeLanding(pos, srvTeamStr, this.currentServeSetup.serveTargetBox);
        inB = dRes.isValid;
        winner = dRes.isValid ? this.servingTeam : -this.servingTeam;
      } else {
        const srvCheck = COURT.validateServiceLanding(pos.x, pos.z, this.servingTeam, srvScoreEval, doubles);
        inB = srvCheck.ok;
        winner = srvCheck.ok ? this.servingTeam : -this.servingTeam;
      }
    } else if (pos.z * this.shuttleLastTeam > 0) {
      winner = -this.shuttleLastTeam;
    } else if (inB) {
      winner = this.shuttleLastTeam;
    } else {
      winner = -this.shuttleLastTeam;
    }

    this._clearChallengeWindow();
    // Subtle realistic human line-judge mistake on ultra-close shots (<= 0.10m from line, ~14% chance offline)
    // Player can catch & overturn wrong calls with Hawk-Eye Challenge!
    const trueInB = inB;
    const trueWinner = winner;
    let calledInB = trueInB;
    let calledWinner = trueWinner;
    const isCloseLine = !this.isOnlineMatch && !this.isMenuDemo && Math.abs(evalRes.signedEdgeDist) <= 0.10 && (pos.z * this.shuttleLastTeam < 0);
    if (isCloseLine && (this.challengesLeft > 0 || this.oppChallengesLeft > 0) && Math.random() < 0.14) {
      calledInB = !trueInB;
      calledWinner = -trueWinner;
    }
    this.lastImpactIn = trueInB;
    this.lastCalledIn = calledInB;
    this.lastImpactEval = { ...evalRes, isIn: trueInB };
    this.lastTrueWinner = trueWinner;
    this.lastPointWinner = calledWinner;
    this.lastUmpireWrong = (calledWinner !== trueWinner);
    this.lastLineDistMM = evalRes.distanceToLineMM;
    // Always offer Hawk-Eye Challenge after any live rally landing while player still has challenges left (max 2/set)!
    this.canChallenge = (this.challengesLeft > 0 && !this.isMenuDemo && this.mode !== 'Training' && this.mode !== 'Tutorial');
    if (this.canChallenge) {
      if (!calledInB && this.sound && typeof this.sound.playRefereeWhistle === 'function') this.sound.playRefereeWhistle('OUT');
      this._startChallengeWindow(4);
    } else {
      const cBtn = document.getElementById('btn-challenge');
      if (cBtn) cBtn.style.display = 'none';
    }
    // AI Bot can ALSO Hawk-Eye Challenge close line calls or wrong calls against it (max 2/set)!
    this._pendingBotChallenge = false;
    const isOfflineMatch = !this.isOnlineMatch && !this.isMenuDemo && this.mode !== 'Training' && this.mode !== 'Tutorial';
    const botLostPoint = (calledWinner < 0);
    if (isOfflineMatch && botLostPoint && this.oppChallengesLeft > 0 && (pos.z * this.shuttleLastTeam < 0)) {
      const absEdge = Math.abs(evalRes.signedEdgeDist);
      const diffIdx = THREE.MathUtils.clamp(this.difficulty ?? 1, 0, 3);
      let botProb = 0;
      if (this.lastUmpireWrong) {
        botProb = [0.45, 0.65, 0.80, 0.90][diffIdx];
      } else if (absEdge <= 0.14) {
        botProb = [0.16, 0.28, 0.42, 0.52][diffIdx];
      }
      if (botProb > 0 && Math.random() < botProb) {
        this._pendingBotChallenge = true;
      }
    }
    inB = calledInB;
    winner = calledWinner;

    if (this.mode !== 'Training' && this.mode !== 'Tutorial' && this.curSetStats && this.matchStats) {
      this.curSetStats.rallies++; this.matchStats.rallies++;
      this.curSetStats.rallyHits = 0; this.matchStats.rallyHits = 0;
      if (!inB || pos.z * this.shuttleLastTeam > 0) {
        const errSide = winner < 0 ? 'o' : 'p';
        this.curSetStats[errSide].errors++;
        this.matchStats[errSide].errors++;
      }
    }
    this.awardPointAndAdvance(winner);
  }

  callRefereeFault(winnerTeam, reason) {
    if (this.isMatchOver || this.isMenuDemo) return;
    this.inServeBoxPhase = false;
    this.isRallyActive = false;
    this.waitingPlayerServe = false;
    this.shuttleInFlight = false;
    this.pendingImpacts = [];
    this.queuedShot = null;
    this._clearChallengeWindow();
    this.canChallenge = false;
    const cbF = document.getElementById('btn-challenge');
    if (cbF) cbF.style.display = 'none';
    this.lastPointWinner = winnerTeam;
    this.showBanner(reason, '#ff5c4d');
    this.sound.playRefereeWhistle('FAULT');
    this.awardPointAndAdvance(winnerTeam);
  }

  awardPointAndAdvance(winner) {
    const prevServer = this.servingTeam;
    const pWon = winner < 0;
    if (pWon) this.playerScore++; else this.oppScore++;
    this.servingTeam = winner;
    if (this.mode === 'Doubles') {
      this.doublesServeMgr.onRallyEnd(pWon ? 'PLAYER_TEAM' : 'AI_TEAM');
    }

    this.sound.play(pWon ? 'win' : 'lose', 0.65);
    const bigPoint = pWon && (this.shuttleLastShot === 'JumpSmash' || this.playerScore >= 20);
    this.sound.playCrowdApplause(bigPoint ? 'BIG_POINT' : 'POINT');
    this.crowdCheerTimer = bigPoint ? 2.4 : 1.3;
    this.human.playAnim(pWon ? 'Celebrate' : 'ReadyIdle', 0.1, 1.0);

    let call = prevServer !== this.servingTeam ? 'ĐỔI GIAO CẦU • ' : '';
    if (!this.intervalShown && (this.playerScore === 11 || this.oppScore === 11)) {
      this.intervalShown = true;
      this.human.stamina = this.human.attrs.maxStamina;
      this.opp1.stamina = this.opp1.attrs.maxStamina;
      this.showUmpireCall('NGHỈ GIỮA HIỆP (11 ĐIỂM) • HỒI 100% THỂ LỰC!');
    } else if (this.playerScore >= 20 && this.oppScore >= 20) {
      if (this.playerScore === 29 && this.oppScore === 29) this.showUmpireCall('29 - 29 • ĐIỂM QUYẾT ĐỊNH (SUDDEN DEATH)!');
      else if (this.playerScore === this.oppScore) this.showUmpireCall(`HÒA ${this.playerScore} ĐỀU (DEUCE)!`);
      else this.showUmpireCall(call + ((this.playerSets === 1 && this.playerScore > this.oppScore) ? 'MATCH POINT!' : 'GAME POINT!'));
    } else if (this.playerScore === 20 || this.oppScore === 20) {
      const isMP = (this.playerScore === 20 && this.playerSets === 1) || (this.oppScore === 20 && this.oppSets === 1);
      this.showUmpireCall(call + (isMP ? 'MATCH POINT!' : 'GAME POINT!'));
    } else {
      this.showUmpireCall(`${call}${this.playerScore} - ${this.oppScore}`);
    }

    let setEnded = false;
    if ((this.playerScore >= 21 && this.playerScore - this.oppScore >= 2) || this.playerScore >= 30) {
      setEnded = true; this.playerSets++;
    } else if ((this.oppScore >= 21 && this.oppScore - this.playerScore >= 2) || this.oppScore >= 30) {
      setEnded = true; this.oppSets++;
    }

    if (setEnded) {
      const en = this.lang === 'en';
      const setNum = this.playerSets + this.oppSets;
      const doneSt = this.curSetStats || { p: { smashes: 0, drops: 0, clears: 0, errors: 0, maxSpd: 0 }, o: { smashes: 0, drops: 0, clears: 0, errors: 0, maxSpd: 0 }, longestRally: 0 };
      const sumP = this.playerScore;
      const sumO = this.oppScore;
      this.setSummaries.push({ setNum, pScore: sumP, oScore: sumO, winner: pWon ? -1 : 1, stats: JSON.parse(JSON.stringify(doneSt)) });

      if (this.playerSets >= 2 || this.oppSets >= 2) {
        this.finishMatch(this.playerSets > this.oppSets);
        return;
      }

      // Pause match & show SET BREAK INTERMISSION screen with set score + quick analysis!
      this.setBreakActive = true;
      this.isRallyActive = false;
      this.waitingPlayerServe = false;
      this.shuttleInFlight = false;
      this.playerScore = 0; this.oppScore = 0;
      this.intervalShown = false;
      this.challengesLeft = 2;
      this.oppChallengesLeft = 2;
      this._pendingBotChallenge = false;
      this.curSetStats = { p: { smashes: 0, drops: 0, clears: 0, errors: 0, maxSpd: 0 }, o: { smashes: 0, drops: 0, clears: 0, errors: 0, maxSpd: 0 }, rallyHits: 0, longestRally: 0, rallies: 0 };
      this.refreshScoreboard();

      const kicker = document.getElementById('set-break-kicker');
      const scEl = document.getElementById('set-break-score');
      const pillEl = document.getElementById('set-break-sets');
      const insEl = document.getElementById('set-break-insight');
      const btnNext = document.getElementById('btn-next-set');
      if (kicker) kicker.textContent = en ? `SET ${setNum} COMPLETE` : `KẾT THÚC SET ${setNum}`;
      if (scEl) scEl.textContent = `${sumP} - ${sumO}`;
      if (pillEl) pillEl.textContent = en ? `SETS: ${this.playerSets} - ${this.oppSets}` : `TỈ SỐ SET: ${this.playerSets} - ${this.oppSets}`;
      if (insEl) insEl.textContent = this._buildInsightText(doneSt, pWon, false, en);
      if (btnNext) btnNext.textContent = en ? `▶ CONTINUE TO SET ${setNum + 1}` : `▶ TIẾP TỤC SET ${setNum + 1}`;
      this._renderStatsGrid('set-break-stats', doneSt, en);
      const sbEl = document.getElementById('set-break-screen');
      if (sbEl) sbEl.classList.add('active');
      if (this.isOnlineMatch && this.onlineIsHost) {
        const sc = [this.playerScore, this.oppScore, this.playerSets, this.oppSets, this.servingTeam];
        this.social.sendReliableMatchEvent({ kind: 'SET_BREAK', setNum, pScore: sumP, oScore: sumO, stats: doneSt, sc });
        this.social.sendHostSnapshot(this._buildOnlineSnapshot(), true);
      }
      return;
    }

    this.refreshScoreboard();
    if (this.isOnlineMatch && this.onlineIsHost) {
      const sc = [this.playerScore, this.oppScore, this.playerSets, this.oppSets, this.servingTeam];
      this.social.sendReliableMatchEvent({ kind: 'SCORE', sc });
      this.social.sendHostSnapshot(this._buildOnlineSnapshot(), true);
    }
    // If AI Bot decided to Hawk-Eye Challenge this close/wrong call, announce & trigger cleanly!
    if (this._pendingBotChallenge && !this.isMatchOver && !this.setBreakActive && !this.hawkEyeActive && this.oppChallengesLeft > 0) {
      this._pendingBotChallenge = false;
      const en = this.lang === 'en';
      this.showToast(en ? '🤖 Opponent requests HAWK-EYE CHALLENGE!' : '🤖 ĐỐI THỦ YÊU CẦU HAWK-EYE CHALLENGE!', 2400);
      this._botChallengeTimerId = setTimeout(() => {
        this._botChallengeTimerId = null;
        if (!this.isMatchOver && !this.hawkEyeActive && !this.setBreakActive && !this.isRallyActive && this.oppChallengesLeft > 0) {
          this.triggerHawkEye('opp');
        }
      }, 1150);
      return;
    }
    this._pendingBotChallenge = false;
    // Replay ON: start Replay quickly and keep Hawk-Eye Challenge (4s) active RIGHT DURING Replay!
    // Replay OFF: wait 5s between points (4s Challenge window + breather so players recover Stamina naturally!).
    const canReplay = this.pointReplayEnabled && !this.isMenuDemo && this.mode !== 'Training' && this.mode !== 'Tutorial' &&
                      !this.hawkEyeActive && this.replayFrames.length >= 14;
    if (canReplay) {
      this._replayScorerTeam = winner;
      this._challengeAdvanceId = setTimeout(() => {
        if (!this.isMatchOver && !this.hawkEyeActive && !this.isMenuDemo && !this.isRallyActive && !this.setBreakActive) {
          this.startPointReplay(false);
        }
      }, 550);
    } else {
      // Gentle between-point stamina recovery breather when waiting 5s without Replay!
      const waitMs = this.canChallenge ? 5000 : 1500;
      if (this.canChallenge && !this.isMenuDemo) {
        this.athletes.forEach(a => {
          a.stamina = Math.min(a.attrs.maxStamina, a.stamina + Math.round(a.attrs.maxStamina * 0.14));
        });
      }
      this._challengeAdvanceId = setTimeout(() => {
        this._clearChallengeWindow();
        this.canChallenge = false;
        const cBtn = document.getElementById('btn-challenge');
        if (cBtn) cBtn.style.display = 'none';
        if (!this.isMatchOver && !this.hawkEyeActive && !this.isMenuDemo && !this.setBreakActive) {
          this.prepareServe();
        }
      }, waitMs);
    }
  }

  _clearChallengeWindow() {
    if (this._challengeTickId) { clearInterval(this._challengeTickId); this._challengeTickId = null; }
    if (this._challengeAdvanceId) { clearTimeout(this._challengeAdvanceId); this._challengeAdvanceId = null; }
    if (this._botChallengeTimerId) { clearTimeout(this._botChallengeTimerId); this._botChallengeTimerId = null; }
    this.challengeSecLeft = 0;
  }

  _startChallengeWindow(seconds = 4) {
    if (this._challengeTickId) { clearInterval(this._challengeTickId); this._challengeTickId = null; }
    const btn = document.getElementById('btn-challenge');
    if (!btn) return;
    this.challengeSecLeft = seconds;
    const renderBtn = () => {
      btn.textContent = `🦅 CHALLENGE • ${this.challengeSecLeft}s`;
      btn.classList.toggle('urgent', this.challengeSecLeft <= 1);
      btn.style.display = 'inline-flex';
    };
    renderBtn();
    this._challengeTickId = setInterval(() => {
      this.challengeSecLeft = Math.max(0, this.challengeSecLeft - 1);
      if (this.challengeSecLeft <= 0) {
        clearInterval(this._challengeTickId);
        this._challengeTickId = null;
        this.canChallenge = false;
        btn.style.display = 'none';
        btn.classList.remove('urgent');
        return;
      }
      renderBtn();
    }, 1000);
  }

  captureActorReplay(a) {
    const bones = [];
    if (a._replayBones) {
      for (let i = 0; i < a._replayBones.length; i++) {
        const q = a._replayBones[i].quaternion;
        bones.push([q.x, q.y, q.z, q.w]);
      }
    }
    return {
      pos: a.root.position.clone(),
      rotY: a.root.rotation.y,
      rotX: a.root.rotation.x,
      rotZ: a.root.rotation.z,
      hipsPos: a.hipsBone ? a.hipsBone.position.clone() : null,
      racketQ: a.racketHolder ? a.racketHolder.quaternion.clone() : null,
      racketFlex: a.racketMesh ? a.racketMesh.rotation.x : 0,
      bones
    };
  }

  applyActorReplay(a, s0, s1, alpha) {
    a.root.position.lerpVectors(s0.pos, s1.pos, alpha);
    a.root.rotation.y = this._shortestAngleLerp(s0.rotY, s1.rotY, alpha);
    a.root.rotation.x = THREE.MathUtils.lerp(s0.rotX, s1.rotX, alpha);
    a.root.rotation.z = THREE.MathUtils.lerp(s0.rotZ, s1.rotZ, alpha);
    if (a.blobShadow) {
      a.blobShadow.position.y = -a.root.position.y + 0.008;
      a.blobShadow.scale.setScalar(THREE.MathUtils.lerp(1.0, 0.62, Math.min(1, a.root.position.y / 1.4)));
    }
    if (a.hipsBone && s0.hipsPos && s1.hipsPos) {
      a.hipsBone.position.lerpVectors(s0.hipsPos, s1.hipsPos, alpha);
    }
    // 1:1 EXACT skeleton bone playback (preserves jump-smash knee tuck coil, wrist snap, shoulder rotation & lunge!)
    if (a._replayBones && s0.bones && s1.bones && s0.bones.length === a._replayBones.length && s1.bones.length === a._replayBones.length) {
      if (!this._qRep0) { this._qRep0 = new THREE.Quaternion(); this._qRep1 = new THREE.Quaternion(); }
      for (let i = 0; i < a._replayBones.length; i++) {
        const b0 = s0.bones[i], b1 = s1.bones[i];
        this._qRep0.set(b0[0], b0[1], b0[2], b0[3]);
        this._qRep1.set(b1[0], b1[1], b1[2], b1[3]);
        a._replayBones[i].quaternion.slerpQuaternions(this._qRep0, this._qRep1, alpha);
      }
    }
    if (a.racketHolder && s0.racketQ && s1.racketQ) {
      a.racketHolder.quaternion.slerpQuaternions(s0.racketQ, s1.racketQ, alpha);
    }
    if (a.racketMesh && typeof s0.racketFlex === 'number' && typeof s1.racketFlex === 'number') {
      a.racketMesh.rotation.x = THREE.MathUtils.lerp(s0.racketFlex, s1.racketFlex, alpha);
    }
  }

  canSkipReplay() {
    if (!this.isOnlineMatch) return true;
    const myAct = this._getActorBySlot(this.onlineSlot) || this.human;
    const myTeam = myAct ? myAct.teamSide : -1;
    return myTeam === this._replayScorerTeam;
  }

  _updateReplayUI() {
    const en = this.lang === 'en';
    const camNames = ['TV', 'ACTION', 'NET', 'TOP'];
    const camLabels = en
      ? { TV: 'TV BROADCAST', ACTION: 'SMASH CLOSE', NET: 'NET LEVEL', TOP: 'OVERHEAD' }
      : { TV: 'GÓC TV', ACTION: 'CẬN SMASH', NET: 'SÁT LƯỚI', TOP: 'TRÊN CAO' };
    const camKey = camNames[(this.replayCamIdx || 0) % camNames.length];
    const camBtn = document.getElementById('btn-replay-cam');
    if (camBtn) camBtn.textContent = `🎥 ${camLabels[camKey]}`;

    const skipBtn = document.getElementById('btn-skip-replay');
    const canSkip = this.canSkipReplay();
    this._replayCanSkip = canSkip;
    if (skipBtn) {
      skipBtn.disabled = !canSkip;
      skipBtn.textContent = canSkip
        ? (en ? 'SKIP ▶' : 'BỎ QUA ▶')
        : (en ? '⏳ SCORER CONTROLS SKIP' : '⏳ CHỜ ĐỐI THỦ BỎ QUA...');
    }
  }

  _lockReplayCamSides() {
    const scTeam = this._replayScorerTeam || -1;
    const scorerActor = scTeam < 0 ? this.human : this.opp1;
    const ax = scorerActor ? scorerActor.root.position.x : 0;
    const sx = this.shuttleObj ? this.shuttleObj.position.x : 0;
    this._replayActionSide = ax >= 0 ? -1 : 1;
    this._replayNetSide = sx >= 0 ? -1 : 1;
  }

  cycleReplayCamera() {
    this.replayCamIdx = ((this.replayCamIdx || 0) + 1) % 4;
    this._lockReplayCamSides();
    this._updateReplayUI();
  }

  requestSkipReplay() {
    if (!this.replayActive) return;
    const en = this.lang === 'en';
    if (!this.canSkipReplay()) {
      this.showToast(en ? 'Only the point scorer can skip replay!' : 'Chỉ người ghi điểm mới được bỏ qua replay!');
      return;
    }
    if (this.isOnlineMatch) {
      if (this.onlineIsHost) {
        this.social.sendReliableMatchEvent({ kind: 'REPLAY_SKIP' });
      } else if (this.social && this.social.room) {
        this.social._sendReliable(this.social.room.hostId, `bp3d/v4/r/${this.social.room.code}/i`, {
          type: 'NET_SHOT',
          fromId: this.social.myId,
          toId: this.social.room.hostId,
          slot: this.social.mySlot,
          seq: this.social.nextInputSeq(),
          shotCmd: { kind: 'REPLAY_SKIP', shotId: this.social.nextShotId() }
        });
      }
    }
    this.finishPointReplay(true);
  }

  startPointReplay(fromRemote = false) {
    if (this.replayActive || this.replayFrames.length < 12) {
      if (!fromRemote && (!this.isOnlineMatch || this.onlineIsHost)) this.prepareServe();
      return;
    }
    this.replayActive = true;
    this._lastReplayIdx = -1;
    if (!fromRemote) this.replayCamIdx = 0; // Smart start on elevated TV Broadcast angle!
    this._lockReplayCamSides();
    this._updateReplayUI();
    const cBtnRep = document.getElementById('btn-challenge');
    if (cBtnRep) cBtnRep.style.display = this.canChallenge ? 'inline-flex' : 'none';
    document.getElementById('replay-overlay').style.display = 'flex';
    this.shuttleTrail.clear();
    // Play final ~2.8s of the rally (up to 124 frames @ 45Hz) at smooth 0.45x slow-mo!
    const startIdx = Math.max(0, this.replayFrames.length - 124);
    this.replayPlayIdx = startIdx;
    this.replaySavedState = {
      athletes: this.athletes.map(a => ({ a, pos: a.root.position.clone(), rotY: a.root.rotation.y, rotX: a.root.rotation.x, rotZ: a.root.rotation.z })),
      sPos: this.shuttlePos.clone()
    };
    if (!fromRemote && this.isOnlineMatch && this.onlineIsHost) {
      this.social.sendReliableMatchEvent({ kind: 'REPLAY_START', scorerTeam: this._replayScorerTeam, camIdx: this.replayCamIdx });
    }
  }

  finishPointReplay(fromSync = false) {
    if (!this.replayActive) return;
    this.replayActive = false;
    document.getElementById('replay-overlay').style.display = 'none';
    this.aimReticle.visible = true;
    this.shuttleTrail.clear();
    if (this.replaySavedState) {
      this.replaySavedState.athletes.forEach(st => {
        st.a.root.position.copy(st.pos);
        st.a.root.rotation.set(st.rotX, st.rotY, st.rotZ);
        if (st.a.mixer) {
          for (const k in st.a.actions) st.a.actions[k].setEffectiveTimeScale(1);
          for (const k in st.a.upperActions) st.a.upperActions[k].setEffectiveTimeScale(1);
          st.a.playAnim('ReadyIdle', 0.08, 1.0);
          st.a.playUpperAnim('ReadyIdle', 0.08, 1.0);
        }
      });
      this.shuttlePos.copy(this.replaySavedState.sPos);
      this.replaySavedState = null;
    }
    if (!fromSync && this.isOnlineMatch && this.onlineIsHost) {
      this.social.sendReliableMatchEvent({ kind: 'REPLAY_END' });
    }
    if (!this.isMatchOver && !this.hawkEyeActive && !this.isMenuDemo && !this.setBreakActive) {
      if (!this.isOnlineMatch || this.onlineIsHost) this.prepareServe();
    }
  }

  finishMatch(matchWon) {
    this.isMatchOver = true;
    this.sound.playRefereeWhistle('MATCH_END');
    this.sound.playCrowdApplause('BIG_POINT');
    const nextKoBtn = document.getElementById('btn-next-ko');
    nextKoBtn.style.display = 'none';

    if (matchWon) {
      let coins = 150 + this.difficulty * 100;
      let pts = 60 + this.difficulty * 45;
      if (this.mode === 'Career') {
        const cc = Save.career;
        const orig = ORIGIN_STORIES.find(o => o.id === cc.originId) || ORIGIN_STORIES[0];
        const formMul = cc.form >= 75 ? 1.15 : (cc.form >= 50 ? 1.0 : 0.90);
        const ai = getActiveMatchInfo(cc);
        if (ai && cc.activeTour) {
          const at = JSON.parse(JSON.stringify(cc.activeTour));
          const isFinal = ai.rCode === 'F';
          const roundMul = (ai.roundIdx + 1) / Math.max(1, ai.totalRounds);
          coins = Math.round(ai.tour.coinsChampion * (isFinal ? 1.0 : 0.25 + roundMul * 0.45) * formMul * orig.coinMul);
          pts = Math.round(ai.tour.ptsChampion * (isFinal ? 1.0 : 0.22 + roundMul * 0.40) * formMul);
          // Update Group Stage standings for WT Finals!
          if (ai.tour.format === 'GROUP_KO' && ai.rCode.startsWith('G')) {
            const oppSlot = Math.min(3, Math.max(1, at.roundIdx + 1));
            at.groupA[0].w += 1; at.groupA[0].pd += 6;
            if (at.groupA[oppSlot]) { at.groupA[oppSlot].l += 1; at.groupA[oppSlot].pd -= 6; }
            const others = [1, 2, 3].filter(x => x !== oppSlot);
            if (others.length === 2) { at.groupA[others[0]].w += 1; at.groupA[others[0]].pd += 2; at.groupA[others[1]].l += 1; at.groupA[others[1]].pd -= 2; }
            at.groupB[0].w += 1; at.groupB[0].pd += 4; at.groupB[3].l += 1; at.groupB[3].pd -= 4;
          }
          const trophies = new Set(cc.trophies || []);
          if (isFinal) {
            at.champion = true;
            trophies.add(ai.tour.id);
          } else {
            at.roundIdx += 1;
          }
          Save.setCareer({
            week: isFinal ? cc.week + 1 : cc.week,
            rp: (cc.rp || 0) + pts,
            form: cc.form + (isFinal ? 14 : 6),
            wins: cc.wins + 1,
            streak: cc.streak + 1,
            trophies: [...trophies],
            activeTour: at
          });
          Save.addCareerXP('smash', isFinal ? 60 : 35);
          Save.addCareerXP('speed', isFinal ? 60 : 35);
          Save.addCareerXP('net', isFinal ? 60 : 35);
          Save.addCareerXP('stamina', isFinal ? 60 : 35);
        } else {
          coins = Math.round(250 * formMul);
          pts = Math.round(120 * formMul);
          Save.setCareer({ week: cc.week + 1, rp: (cc.rp || 0) + pts, form: cc.form + 8, wins: cc.wins + 1, streak: cc.streak + 1 });
        }
      } else if (this.mode === 'Knockout' && this.koBracket) {
        coins = 350 * (this.koBracket.round + 1);
        pts = 200 * (this.koBracket.round + 1);
        if (this.koBracket.round < 2) {
          this.koBracket.round++;
          nextKoBtn.style.display = 'inline-flex';
        } else {
          this.koBracket.finished = true;
          coins += 1500;
        }
      }
      Save.coins += coins; Save.rankPts += pts;
    } else if (this.mode === 'Career') {
      const cc = Save.career;
      const ai = getActiveMatchInfo(cc);
      let nextAt = cc.activeTour ? JSON.parse(JSON.stringify(cc.activeTour)) : null;
      if (ai && nextAt) {
        if (ai.tour.format === 'GROUP_KO' && ai.rCode.startsWith('G')) {
          const oppSlot = Math.min(3, Math.max(1, nextAt.roundIdx + 1));
          nextAt.groupA[0].l += 1; nextAt.groupA[0].pd -= 5;
          if (nextAt.groupA[oppSlot]) { nextAt.groupA[oppSlot].w += 1; nextAt.groupA[oppSlot].pd += 5; }
          nextAt.roundIdx += 1;
          if (nextAt.roundIdx >= 3) {
            const top2 = [...nextAt.groupA].sort((x, y) => y.w - x.w || y.pd - x.pd).slice(0, 2);
            if (!top2.some(p => p.isMe)) nextAt.eliminated = true;
          }
        } else {
          nextAt.eliminated = true;
        }
      }
      Save.coins += 65;
      Save.setCareer({
        week: cc.week + 1,
        rp: (cc.rp || 0) + 25,
        form: cc.form - 5,
        losses: cc.losses + 1,
        streak: 0,
        activeTour: nextAt
      });
      Save.addCareerXP('stamina', 28);
    }

    this.refreshScoreboard();
    if (this.isOnlineMatch && this.onlineIsHost) {
      this.social.sendReliableMatchEvent({
        kind: 'MATCH_END',
        playerSets: this.playerSets,
        oppSets: this.oppSets,
        matchWon: !!matchWon
      });
    }
    const en = this.lang === 'en';
    document.getElementById('hud-screen').classList.remove('active');
    const sbEl = document.getElementById('set-break-screen');
    if (sbEl) sbEl.classList.remove('active');
    document.getElementById('end-screen').classList.add('active');
    document.getElementById('end-title').textContent = matchWon
      ? (this.mode === 'Knockout' && this.koBracket?.finished ? (en ? '🏆 BWF CUP CHAMPION!' : '🏆 VÔ ĐỊCH BWF CUP!') : (en ? 'VICTORY!' : 'CHIẾN THẮNG TUYỆT ĐỐI!'))
      : (en ? 'GOOD MATCH — TRY AGAIN!' : 'CỐ GẮNG LẦN SAU!');
    document.getElementById('end-detail').textContent = en
      ? `Sets: ${this.playerSets} - ${this.oppSets} • Coins: ${Save.coins} • World Rank: #${Save.worldRank}`
      : `Tỉ số Set: ${this.playerSets} - ${this.oppSets} • Xu: ${Save.coins} • Hạng TG: #${Save.worldRank}`;
    const stripEl = document.getElementById('end-sets-strip');
    if (stripEl) {
      stripEl.innerHTML = (this.setSummaries || []).map(s =>
        `<span class="set-chip ${s.winner < 0 ? 'win' : 'loss'}">SET ${s.setNum}: ${s.pScore} - ${s.oScore}</span>`
      ).join('');
    }
    if (this.matchStats) {
      this._renderStatsGrid('end-stats-grid', this.matchStats, en);
      const insEl = document.getElementById('end-insight');
      if (insEl) insEl.textContent = this._buildInsightText(this.matchStats, matchWon, true, en);
    }
  }

  triggerHawkEye(challenger = 'player') {
    const isBot = (challenger === 'opp');
    if (this.hawkEyeActive) return;
    if (isBot) {
      if (this.oppChallengesLeft <= 0) return;
    } else {
      if (!this.canChallenge || this.challengesLeft <= 0) return;
    }
    this._clearChallengeWindow();
    this._pendingBotChallenge = false;
    this.canChallenge = false;
    this.hawkEyeActive = true;
    this.replayActive = false;
    document.getElementById('replay-overlay').style.display = 'none';
    const cbT = document.getElementById('btn-challenge');
    if (cbT) { cbT.style.display = 'none'; cbT.classList.remove('urgent'); }
    this.landingGroup.visible = false;
    this.aimReticle.visible = false;
    // Hide the ground red impact disc, shuttle shadow ring, live shuttle & trail so BWF top-down line view is crystal clear!
    if (this.impactMarker) this.impactMarker.visible = false;
    if (this.shadowBlob) this.shadowBlob.visible = false;
    if (this.shuttleObj) this.shuttleObj.visible = false;
    if (this.shuttleTrail) this.shuttleTrail.clear();

    const ev = this.lastImpactEval || COURT.evaluateLanding(this.lastImpactPos.x, this.lastImpactPos.z, this.mode === 'Doubles');
    this.hawkEyeSystem.start({
      trajectory: this.hawkEyeTrail,
      landingPos: this.lastImpactPos.clone(),
      isIn: this.lastImpactIn,
      touchesLine: !!ev.touchesLine,
      distanceToLineMM: ev.distanceToLineMM ?? this.lastLineDistMM,
      axis: ev.axis,
      lineOuter: ev.lineOuter,
      lineCenter: ev.lineCenter,
      isDoubles: this.mode === 'Doubles',
      isServe: !!ev.isServe
    }, this.athletes, () => {
      if (this.shadowBlob) this.shadowBlob.visible = true;
      if (this.shuttleObj) this.shuttleObj.visible = true;
      const en = this.lang === 'en';
      if (this.lastUmpireWrong) {
        // Umpire made a wrong line call -> overturn point & keep challenger's challenge!
        if (this.lastTrueWinner < 0) {
          this.oppScore = Math.max(0, this.oppScore - 1);
          this.playerScore++;
        } else {
          this.playerScore = Math.max(0, this.playerScore - 1);
          this.oppScore++;
        }
        this.servingTeam = this.lastTrueWinner;
        this.lastPointWinner = this.lastTrueWinner;
        this.lastUmpireWrong = false;
        this.sound.play(isBot ? 'lose' : 'win');
        this.showToast(isBot
          ? (en ? '🦅 OPPONENT CHALLENGE SUCCESSFUL! Call overturned.' : '🦅 ĐỐI THỦ CHALLENGE THÀNH CÔNG! Lật ngược quyết định!')
          : (en ? '🦅 CALL OVERTURNED! Challenge retained.' : '🦅 LẬT NGƯỢC QUYẾT ĐỊNH! Giữ nguyên lượt Challenge.'));
      } else {
        // Umpire was right -> deduct 1 challenge (max 2 per set)!
        if (isBot) {
          this.oppChallengesLeft = Math.max(0, this.oppChallengesLeft - 1);
          this.showToast(en ? `🦅 Call stands • Opponent has ${this.oppChallengesLeft} left` : `🦅 Quyết định giữ nguyên • Đối thủ còn ${this.oppChallengesLeft} lượt Challenge`);
        } else {
          this.challengesLeft = Math.max(0, this.challengesLeft - 1);
          this.showToast(en ? `🦅 Call stands • ${this.challengesLeft} challenge(s) left` : `🦅 Quyết định giữ nguyên • Còn ${this.challengesLeft} lượt Challenge`);
        }
      }
      this.refreshScoreboard();
      this.hawkEyeActive = false;
      this.aimReticle.visible = true;
      if (!this.isMatchOver && !this.isMenuDemo) this.prepareServe();
    });
  }

  refreshScoreboard() {
    const pDots = '●'.repeat(this.challengesLeft) + '○'.repeat(Math.max(0, 2 - this.challengesLeft));
    const oDots = '●'.repeat(this.oppChallengesLeft) + '○'.repeat(Math.max(0, 2 - this.oppChallengesLeft));
    const cdEl = document.getElementById('challenge-dots');
    if (cdEl) cdEl.textContent = `🦅 ${pDots} CHAL ${oDots}`;
    if (this.mode === 'Training' || this.mode === 'Tutorial') {
      document.getElementById('score-player').textContent = this.mode === 'Tutorial' ? (this.tutorial ? this.tutorial.stepIdx + 1 : 1) : this.trainHits;
      document.getElementById('sets-player').textContent = '★';
      document.getElementById('sets-opp').textContent = '•';
      document.getElementById('score-sets').textContent = this.mode === 'Tutorial' ? 'TUTORIAL' : 'DRILL';
      document.getElementById('score-opp').textContent = this.mode === 'Tutorial' ? 7 : this.trainAttempts;
      return;
    }
    // Online perspective: ALWAYS show the local player's OWN team score & name FIRST (left/top slot)!
    const flipView = this.isOnlineMatch && !this.onlineIsHost && this.onlineSlot >= 2;
    document.getElementById('score-player').textContent = flipView ? this.oppScore : this.playerScore;
    document.getElementById('score-opp').textContent = flipView ? this.playerScore : this.oppScore;
    document.getElementById('sets-player').textContent = flipView ? this.oppSets : this.playerSets;
    document.getElementById('sets-opp').textContent = flipView ? this.playerSets : this.oppSets;
    document.getElementById('score-sets').textContent = `SET ${this.playerSets + this.oppSets + 1}`;
    document.getElementById('srv-player').classList.toggle('on', flipView ? (this.servingTeam > 0) : (this.servingTeam < 0));
    document.getElementById('srv-opp').classList.toggle('on', flipView ? (this.servingTeam < 0) : (this.servingTeam > 0));
    if (this.isOnlineMatch) this._applyOnlineScoreboardNames();
    this.updateJumbotronScore();
  }

  showBanner() {
    // Intentionally hidden — clean unobstructed court (all stroke/skill tags show cleanly beside the Power Gauge!)
  }

  showUmpireCall() {
    // Intentionally hidden — clean unobstructed court!
  }

  loop(now) {
    if (this.isPaused || this.setBreakActive) {
      this.lastTime = now;
      if (!this._pauseRendered) {
        this._pauseRendered = true;
        this.renderer.render(this.scene, this.camera);
      }
      requestAnimationFrame(t => this.loop(t));
      return;
    }
    this._pauseRendered = false;

    let rawDt = Math.min(0.05, (now - this.lastTime) / 1000);
    let dt = rawDt;
    this.lastTime = now;

    // Adaptive FPS Resolution Scaler with strong hysteresis (eliminates periodic setPixelRatio backbuffer realloc stutter on mobile!)
    if (rawDt > 0 && rawDt < 0.25) {
      this._fpsFrames++;
      this._fpsAccum += rawDt;
      this._dprCooldown = Math.max(0, (this._dprCooldown || 0) - rawDt);
      if (this._fpsAccum >= 1.5 && this._dprCooldown <= 0) {
        const avgFps = this._fpsFrames / this._fpsAccum;
        this._fpsFrames = 0;
        this._fpsAccum = 0;
        let nextDpr = this.curDpr;
        // Proactive mobile thermal scaling: drop smoothly if sustained FPS dips below 46 (keeps gameplay silky 55-60 FPS!)
        const downThresh = this.isMobile ? 46 : 38;
        if (avgFps < downThresh && this.curDpr > this.minDpr) {
          nextDpr = Math.max(this.minDpr, +(this.curDpr - (this.isMobile ? 0.25 : 0.20)).toFixed(2));
        } else if (avgFps >= 56 && this.curDpr < this.maxDpr) {
          nextDpr = Math.min(this.maxDpr, +(this.curDpr + 0.15).toFixed(2));
        }
        if (Math.abs(nextDpr - this.curDpr) >= 0.05) {
          this.curDpr = nextDpr;
          this.renderer.setPixelRatio(this.curDpr);
          this._dprCooldown = avgFps < 46 ? 3.0 : 10.0;
        }
      }
    }

    // Fire synchronized OnRacketHitBall() impacts at peak racket contact frame!
    for (let i = this.pendingImpacts.length - 1; i >= 0; i--) {
      const imp = this.pendingImpacts[i];
      imp.delay -= dt;
      if (this.shuttleInFlight) imp.actor.ikTargetWorld.copy(this.shuttlePos);
      if (imp.delay <= 0) {
        this.pendingImpacts.splice(i, 1);
        this.onRacketHitBall(imp);
      }
    }

    // ImpactJuiceManager Hitstop (55ms Smash / 24ms Drive-Clear) while Shockwaves expand on rawDt!
    if (this.hitStopTimer > 0) {
      this.hitStopTimer -= rawDt;
      dt *= this.hitStopScale;
    }
    this.shockwaves.update(rawDt);
    if (this.featherFX) this.featherFX.update(rawDt);

    // Update realistic Official animations (throttled to ~20 Hz on mobile, EXCEPT smooth 60 FPS during active shuttle swap!)
    if (this.officialMixers && this.officialMixers.length > 0) {
      if (this.isMobile && !this.umpireToss) {
        this._offAnimDt = (this._offAnimDt || 0) + rawDt;
        this._offAnimTick = ((this._offAnimTick || 0) + 1) % 3;
        if (this._offAnimTick === 0) {
          const acc = this._offAnimDt; this._offAnimDt = 0;
          for (let i = 0; i < this.officialMixers.length; i++) this.officialMixers[i].update(acc);
        }
      } else {
        for (let i = 0; i < this.officialMixers.length; i++) this.officialMixers[i].update(rawDt);
      }
    }
    if (this.umpireHead && this.umpireHeadRestQ) {
      const yaw = THREE.MathUtils.clamp(Math.atan2(this.shuttlePos.z, 3.85 + this.shuttlePos.x), -0.55, 0.55);
      this._uYaw = THREE.MathUtils.lerp(this._uYaw || 0, -yaw, Math.min(1, 6 * rawDt));
      this._uQuat.setFromAxisAngle(this._uAxis, this._uYaw);
      this.umpireHead.quaternion.copy(this.umpireHeadRestQ).multiply(this._uQuat);
    }
    // SILKY-SMOOTH 4-PHASE SHUTTLE TUBE SWAP (Reach -> Open Lid & Pull New Shuttle From Tube -> Arc Toss -> Catch!)
    if (this.umpireToss) {
      const ut = this.umpireToss;
      const srv = ut.serverActor || this.human;
      const utDt = Math.min(rawDt, 0.033); // clamp dt so mobile frame spikes NEVER stutter!
      ut.elapsed += utDt;
      // Heartbeat snapshot every ~220ms during swap so BOTH peers stay locked to the animation even over packet loss!
      if (this.isOnlineMatch && this.onlineIsHost && this.social && (ut.elapsed - (ut.lastNetSync || 0)) >= 0.22 && ut.elapsed < ut.dur) {
        ut.lastNetSync = ut.elapsed;
        this.social.sendHostSnapshot(this._buildOnlineSnapshot(), true);
      }
      const t = Math.min(1, ut.elapsed / ut.dur);
      const isPortrait = this.camera.aspect < 0.95;
      const smooth = (u) => u * u * (3 - 2 * u);

      // Keep ALL athletes frozen in place (zero sliding/movement) while updating standing/catching pose!
      this.athletes.forEach(a => {
        if (!a) return;
        a.vel.set(0, 0, 0);
        a.moveInput.set(0, 0, 0);
        a.update(utDt, this.sound, false, true);
      });

      const tTop = ut.tubeTop || this.shuttleTubePos;
      if (srv) {
        const sSign = srv.teamSide < 0 ? 1 : -1;
        ut.end.set(srv.root.position.x + 0.16 * sSign, 1.32, srv.root.position.z + 0.24 * sSign);
      }

      // 1. Chair Umpire smooth 4-phase arm/spine choreography (reach tube -> pull shuttle up -> flick toss -> relax)
      let armLift = 0;
      let foreLift = 0;
      let spineLean = 0;
      if (t < 0.24) {
        // Phase 1: Reach slightly forward & down to open shuttle tube
        const f = smooth(t / 0.24);
        armLift = f * 0.55;
        foreLift = f * 0.45;
        spineLean = f * 0.26;
      } else if (t < 0.48) {
        // Phase 2: Pull brand-new feather shuttle straight UP out of the tube!
        const f = smooth((t - 0.24) / 0.24);
        armLift = 0.55 + f * 0.98;
        foreLift = 0.45 - f * 0.10;
        spineLean = 0.26 - f * 0.12;
      } else if (t < 0.72) {
        // Phase 3: Smooth wrist flick toss toward server
        const f = smooth((t - 0.48) / 0.24);
        armLift = 1.53 - f * 1.18;
        foreLift = 0.35 - f * 0.25;
        spineLean = 0.14 - f * 0.08;
      } else {
        // Phase 4: Relax back into seated neutral
        const f = smooth((t - 0.72) / 0.28);
        armLift = 0.35 * (1 - f);
        foreLift = 0.10 * (1 - f);
        spineLean = 0.06 * (1 - f);
      }
      if (this.umpireRightArm) {
        this._uQuat.setFromAxisAngle(this._tmpProj.set(1, 0, 0), -armLift);
        this.umpireRightArm.quaternion.multiply(this._uQuat);
      }
      if (this.umpireRightForeArm) {
        this._uQuat.setFromAxisAngle(this._tmpProj.set(1, 0, 0), -foreLift);
        this.umpireRightForeArm.quaternion.multiply(this._uQuat);
      }
      if (this.umpireSpine) {
        this._uQuat.setFromAxisAngle(this._tmpProj.set(1, 0, 0), spineLean);
        this.umpireSpine.quaternion.multiply(this._uQuat);
      }

      // 1b. Animate shuttle tube royal-blue cap (pops up & tilts open while pulling shuttle out, closes neatly after!)
      if (this.shuttleTubeCap) {
        let capOpen = 0;
        if (t < 0.20) capOpen = smooth(t / 0.20);
        else if (t < 0.56) capOpen = 1.0;
        else if (t < 0.78) capOpen = 1.0 - smooth((t - 0.56) / 0.22);
        else capOpen = 0;
        this.shuttleTubeCap.position.set(capOpen * 0.065, 0.455 + capOpen * 0.075, -capOpen * 0.025);
        this.shuttleTubeCap.rotation.z = -capOpen * 1.15;
      }

      // 2. Shuttlecock trajectory across 4 phases (hidden in tube -> pulled straight UP -> high arc toss -> caught!)
      if (this.tossShuttleObj) {
        if (t < 0.24) {
          this.tossShuttleObj.position.set(tTop.x, tTop.y - 0.16, tTop.z);
          this.tossShuttleObj.rotation.set(Math.PI * 0.5, 0, 0);
        } else if (t < 0.48) {
          if (!ut.pulledSound) {
            ut.pulledSound = true;
            this.sound.play('click', 0.55);
          }
          const f = smooth((t - 0.24) / 0.24);
          this.tossShuttleObj.position.lerpVectors(
            this._tmpProj.set(tTop.x, tTop.y - 0.14, tTop.z),
            ut.start,
            f
          );
          this.tossShuttleObj.rotation.set(Math.PI * 0.5 * (1 - f) - 0.35 * f, f * 2.5, 0);
        } else if (t < 0.78) {
          if (!ut.tossedSound) {
            ut.tossedSound = true;
            this.sound.playHit('NetShot', false, -2.5, 0.9, false, 0);
          }
          const ft = smooth((t - 0.48) / 0.30);
          this.tossShuttleObj.position.lerpVectors(ut.start, ut.end, ft);
          this.tossShuttleObj.position.y += Math.sin(ft * Math.PI) * 1.48;
          this.tossShuttleObj.rotation.y += utDt * 9.5;
          this.tossShuttleObj.rotation.x = -0.35 + ft * 1.35;
        } else {
          if (!ut.caughtSound) {
            ut.caughtSound = true;
            this.sound.play('win', 0.58);
            if (srv) srv.playStrokeAnim('ServeShort', false, 1.15, 'serve');
          }
          this.tossShuttleObj.position.copy(ut.end);
          this.tossShuttleObj.position.y = 1.12;
          this.tossShuttleObj.scale.setScalar(1.0);
        }
      }

      // 3. Exponential framerate-independent smooth Broadcast Camera framing Tube + Chair Umpire -> Server!
      if (srv && !this.hawkEyeActive && !this.replayActive) {
        const pPos = srv.root.position;
        const pan = smooth(Math.min(1, Math.max(0, (t - 0.34) / 0.52)));
        const tgtX = THREE.MathUtils.lerp(-2.85, pPos.x, pan);
        const tgtY = THREE.MathUtils.lerp(2.02, 1.28, pan);
        const tgtZ = THREE.MathUtils.lerp(0.18, pPos.z, pan);
        if (!this._utLookCur) this._utLookCur = new THREE.Vector3(tgtX, tgtY, tgtZ);
        const kCam = 1 - Math.exp(-5.8 * utDt);
        this._utLookCur.x += (tgtX - this._utLookCur.x) * kCam;
        this._utLookCur.y += (tgtY - this._utLookCur.y) * kCam;
        this._utLookCur.z += (tgtZ - this._utLookCur.z) * kCam;
        const camDist = isPortrait ? 6.6 : 5.1;
        const camSideZ = srv.teamSide < 0 ? (pPos.z - camDist) : (pPos.z - camDist - 2.0);
        const camX = THREE.MathUtils.lerp(-1.25, pPos.x * 0.45 + 1.0, pan);
        this._camGoal.set(camX, THREE.MathUtils.lerp(2.65, 2.95, pan), camSideZ);
        this.camera.position.lerp(this._camGoal, kCam);
        const tgtFov = isPortrait ? 55 : 45;
        if (Math.abs(this.camera.fov - tgtFov) > 0.05) {
          this.camera.fov += (tgtFov - this.camera.fov) * kCam;
          this.camera.updateProjectionMatrix();
        }
        this.camera.lookAt(this._utLookCur);
        if (this.tossShuttleObj) srv.updateHeadTracking(this.tossShuttleObj.position);
      }

      if (t >= 1) {
        if (this.shuttleTubeCap) {
          this.shuttleTubeCap.position.set(0, 0.455, 0);
          this.shuttleTubeCap.rotation.z = 0;
        }
        this.shuttleWear = 100;
        this._warnedLowWear = false;
        this.shuttleDriftBias.set(0, 0);
        if (this.shuttleFeatherCtrl) applyShuttleFeatherWear(this.shuttleFeatherCtrl, 100);
        if (this.isOnlineMatch && this.onlineIsHost && this.social) {
          this.social.sendReliableMatchEvent({ kind: 'SHUTTLE_SWAP_DONE', wear: 100 });
          this.social.sendHostSnapshot(this._buildOnlineSnapshot(), true);
        }
        if (srv) {
          srv.targetBodyRotY = ut.savedRotY;
          srv.playAnim('ReadyIdle', 0.12, 1.0);
          srv.setGrip('serve');
        }
        if (this.tossShuttleObj) {
          this.tossShuttleObj.scale.setScalar(1.0);
          this.tossShuttleObj.visible = false;
        }
        if (this.shuttleObj) this.shuttleObj.visible = true;
        const doneCb = ut.onComplete;
        this.umpireToss = null;
        if (doneCb) doneCb();
      }
      // Pause all gameplay simulation while Umpire hands over the fresh shuttle!
      this.renderer.render(this.scene, this.camera);
      requestAnimationFrame(tm => this.loop(tm));
      return;
    }
    if (this.crowdData && this.crowdCheerTimer > 0) {
      this.crowdCheerTimer = Math.max(0, this.crowdCheerTimer - rawDt);
      this._crowdTick = ((this._crowdTick || 0) + 1) % (this.isMobile ? 6 : 1);
      if (this._crowdTick === 0) {
        const { bodyInst, pantsInst, headInst, hairInst, seats, dummy } = this.crowdData;
        const amp = Math.min(1, this.crowdCheerTimer / 0.8) * 0.12;
        const tNow = now * 0.012;
        for (let i = 0; i < seats.length; i++) {
          const s = seats[i];
          const bob = Math.abs(Math.sin(tNow + s.phase)) * amp;
          dummy.position.set(s.x, s.y + bob, s.z);
          dummy.rotation.set(0, s.rotY, 0);
          dummy.scale.set(1, s.scaleY, 1);
          dummy.updateMatrix();
          bodyInst.setMatrixAt(i, dummy.matrix);
          if (pantsInst) pantsInst.setMatrixAt(i, dummy.matrix);
          headInst.setMatrixAt(i, dummy.matrix);
          if (hairInst) hairInst.setMatrixAt(i, dummy.matrix);
        }
        bodyInst.instanceMatrix.needsUpdate = true;
        if (pantsInst) pantsInst.instanceMatrix.needsUpdate = true;
        headInst.instanceMatrix.needsUpdate = true;
        if (hairInst) hairInst.instanceMatrix.needsUpdate = true;
      }
    }

    if (this.hawkEyeActive && this.hawkEyeSystem && this.hawkEyeSystem.isPlaying) {
      this.hawkEyeSystem.update(Math.min(0.05, rawDt));
      this.renderer.render(this.scene, this.camera);
      requestAnimationFrame(t => this.loop(t));
      return;
    }

    if (this.replayActive) {
      // 1:1 EXACT 0.45x Broadcast Slow-Mo Point Replay with 4 selectable camera angles!
      const rDt = Math.min(0.05, rawDt);
      this.replayPlayIdx += rDt * 45 * 0.45;
      const idx = Math.floor(this.replayPlayIdx);
      if (idx >= this.replayFrames.length - 1) {
        this.finishPointReplay(false);
      } else {
        const f0 = this.replayFrames[idx];
        const f1 = this.replayFrames[idx + 1];
        const a = this.replayPlayIdx - idx;
        this.shuttleObj.position.lerpVectors(f0.sPos, f1.sPos, a);
        this.shuttleObj.quaternion.slerpQuaternions(f0.sQuat, f1.sQuat, a);
        this.shadowBlob.position.set(this.shuttleObj.position.x, 0.012, this.shuttleObj.position.z);
        this.shadowBlob.scale.setScalar(THREE.MathUtils.lerp(0.7, 1.6, Math.min(1, this.shuttleObj.position.y / 6)));
        if (f0.actors && f1.actors) {
          for (let ai = 0; ai < Math.min(this.athletes.length, f0.actors.length, f1.actors.length); ai++) {
            this.applyActorReplay(this.athletes[ai], f0.actors[ai], f1.actors[ai], a);
            if (this.athletes[ai].updateRacketSparkles) this.athletes[ai].updateRacketSparkles(rDt);
          }
        }
        // Trigger trail ribbon style, shockwave & subtle slow-mo hit SFX when crossing a recorded strike!
        if (idx !== this._lastReplayIdx) {
          this._lastReplayIdx = idx;
          if (f0.hitEvent) {
            this.shuttleTrail.clear();
            this.shuttleTrail.setShotStyle(f0.hitEvent.shot);
            if (f0.hitEvent.shot === 'JumpSmash' || f0.hitEvent.shot === 'Smash') {
              this.shockwaves.spawn(f0.hitEvent.pos, f0.hitEvent.vel, f0.hitEvent.isJS);
            }
            this.sound.playHit(f0.hitEvent.shot, f0.hitEvent.isBH, f0.hitEvent.pos.x, 0.9, true, f0.hitEvent.pos.z);
          }
        }
        this.shuttleTrail.update(this.shuttleObj.position, this.camera.position, true);
        this.landingGroup.visible = false;
        this.aimReticle.visible = false;

        // 4 Broadcast Replay Camera Angles: 0=TV, 1=ACTION (Smash Close), 2=NET (Court Level), 3=TOP (Overhead)
        const sp = this.shuttleObj.position;
        const scTeam = this._replayScorerTeam || -1;
        const scorerActor = scTeam < 0 ? this.human : this.opp1;
        const ap = scorerActor ? scorerActor.root.position : sp;
        let targetFov = 44;
        let lx = sp.x * 0.35, ly = Math.max(0.75, sp.y * 0.62), lz = sp.z * 0.55;
        const cm = (this.replayCamIdx || 0) % 4;
        if (cm === 0) {
          // TV Broadcast: elevated rear-3/4 behind the point scorer (unobstructed!)
          this._camGoal.set(scTeam < 0 ? -3.4 : 3.4, 3.85, scTeam < 0 ? -9.2 : 9.2);
          targetFov = 45;
          lx = sp.x * 0.32; ly = 1.05; lz = sp.z * 0.42;
        } else if (cm === 1) {
          // ACTION Close-Up: locked court side prevents 4.7m snap when hitter crosses x=0!
          const sideX = (this._replayActionSide || -1) * 2.35;
          this._camGoal.set(ap.x + sideX, Math.max(1.55, ap.y + 1.15), ap.z + (scTeam < 0 ? -2.85 : 2.85));
          targetFov = 39;
          lx = ap.x * 0.72 + sp.x * 0.28; ly = Math.max(1.0, ap.y + 0.85); lz = ap.z * 0.72 + sp.z * 0.28;
        } else if (cm === 2) {
          // NET Level: locked court side prevents 9.1m snap when shuttle crosses x=0!
          const nx = (this._replayNetSide || -1) * 4.55;
          this._camGoal.set(nx, 1.78, scTeam < 0 ? -2.35 : 2.35);
          targetFov = 42;
          lx = sp.x * 0.25; ly = Math.max(1.22, sp.y * 0.62); lz = 0.0;
        } else {
          // TOP Overhead: clean BWF tactical aerial angle
          this._camGoal.set(0.0, 9.6, scTeam < 0 ? -2.2 : 2.2);
          targetFov = 48;
          lx = 0; ly = 0; lz = sp.z * 0.25;
        }
        const repDt = Math.min(rawDt, 0.05);
        const repAlpha = 1 - Math.exp(-5.5 * repDt);
        const repLookAlpha = 1 - Math.exp(-7.0 * repDt);
        this._camLookGoal.set(lx, ly, lz);
        this._camBasePos.lerp(this._camGoal, repAlpha);
        this._camLook.lerp(this._camLookGoal, repLookAlpha);
        this.camera.position.copy(this._camBasePos);
        if (Math.abs(this.camera.fov - targetFov) > 0.04) {
          this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, repAlpha);
          this.camera.updateProjectionMatrix();
        }
        this.camera.lookAt(this._camLook);
      }
      this.renderer.render(this.scene, this.camera);
      requestAnimationFrame(t => this.loop(t));
      return;
    }

    if (this.isMenuDemo) {
      this.landingGroup.visible = false;
      if (!this.shuttleInFlight) {
        this.demoRestartTimer -= dt;
        if (this.demoRestartTimer <= 0) this.launchMenuDemoServe();
      }
      this.athletes.forEach(a => {
        this.updateAI(a, dt);
        a.update(dt, this.sound, true);
      });
      this.stepShuttlePhysics(dt);
      this.shuttleObj.position.copy(this.shuttlePos);
      this.shadowBlob.position.set(this.shuttlePos.x, 0.012, this.shuttlePos.z);

      // Slow cinematic TV broadcast sweep over live exhibition match!
      const t = now * 0.00022;
      const pull = this.viewAspect < 1 ? 2.2 : 0;
      const cx = Math.sin(t) * 6.4 - 1.4; // slight offset right so stadium shines beside left menu dock!
      const cy = 4.6 + Math.sin(t * 1.4) * 0.65;
      const cz = -9.6 - pull + Math.cos(t) * 1.6;
      const mDt = Math.min(rawDt, 0.05);
      this._camGoal.set(cx, cy, cz);
      this._camLookGoal.set(0.4, 1.15, 0.3);
      this._camBasePos.lerp(this._camGoal, 1 - Math.exp(-3.5 * mDt));
      this._camLook.lerp(this._camLookGoal, 1 - Math.exp(-4.5 * mDt));
      this.camera.position.copy(this._camBasePos);
      this.camera.lookAt(this._camLook);
    } else if (this.human && document.getElementById('hud-screen').classList.contains('active')) {
      const stick = this.getScreenStick();
      let mx = -stick.x;
      let mz = stick.y;
      const localAct = (this.isOnlineMatch && !this.onlineIsHost) ? (this._getActorBySlot(this.onlineSlot) || this.human) : this.human;
      const localTeam = localAct ? localAct.teamSide : -1;
      const localFlip = localTeam < 0 ? 1 : -1;

      // CACHED LANDING PREDICTION: recomputed only when shuttle velocity changes
      let showLanding = false;
      let predSim = null;
      if (this.isRallyActive && this.shuttleInFlight && this.shuttleLastTeam !== localTeam) {
        if (this._cachedLandingVer !== this._shuttleVersion || !this._cachedLanding) {
          const simVt = (this.isOnlineMatch && !this.onlineIsHost) ? this._remoteVt : this.effectiveVt;
          this._cachedLanding = simulateLanding(this.shuttlePos, this.shuttleVel, simVt);
          this._cachedLandingVer = this._shuttleVersion;
          this._cachedLandingFlightAge = this.shuttleFlightAge || 0;
        }
        predSim = {
          pos: this._cachedLanding.pos,
          time: Math.max(0.02, this._cachedLanding.time - ((this.shuttleFlightAge || 0) - (this._cachedLandingFlightAge || 0))),
          netClearY: this._cachedLanding.netClearY
        };
        if (predSim.pos.z * localTeam > -0.25) {
          showLanding = true;
          const doubles = this.mode === 'Doubles';
          const willBeIn = COURT.isInBounds(predSim.pos.x, predSim.pos.z, doubles, 0.0);
          const inHitbox = localAct.checkPreciseHitbox(this.shuttlePos, 'Clear', 1.06).canHit;
          const markerHex = !willBeIn ? 0xff4d4d : (inHitbox ? 0x2ef59d : 0xffd65a);
          this.landingOuterMat.color.setHex(markerHex);
          this.landingFillMat.color.setHex(markerHex);
          this.landingDotMat.color.setHex(markerHex);
          this.landingGroup.position.set(predSim.pos.x, 0, predSim.pos.z);

          const tNorm = THREE.MathUtils.clamp(predSim.time / 1.15, 0.14, 1.0);
          this.landingTimerRing.scale.setScalar(tNorm);
          const pulse = 1.0 + Math.sin(now * 0.012) * 0.06;
          this.landingOuter.scale.setScalar(pulse);
        }
      }
      // Defense/landing circle shows ONLY when ASSIST is ON/MAX (hidden when ASSIST: OFF!).
      // The shot-direction aim reticle (this.aimReticle) stays ALWAYS visible regardless of ASSIST!
      const assistActive = this.footworkAssist > 0.05;
      const assistMax = this.footworkAssist > 0.80;
      this.landingGroup.visible = showLanding && assistActive;
      if (this.landingTimerRing) this.landingTimerRing.visible = showLanding && assistActive;
      if (showLanding && assistActive && predSim && localAct && !this.waitingPlayerServe) {
        const readyNow = localAct.checkPreciseHitbox(this.shuttlePos, 'Clear', assistMax ? 1.26 : 1.12).canHit;
        if (readyNow && this.shotActionTimer <= 0.12) {
          this.shotActionTimer = 0.22;
          const box = document.getElementById('shot-action-box');
          if (box) {
            box.textContent = assistMax ? '⚡ MAX!' : '✓ ĐÁNH NGAY!';
            box.style.color = '#2ef59d';
            box.style.borderColor = '#2ef59d';
            box.style.display = 'block';
          }
        }
      }

      // SHOT-HOLD AIM LOCK (Jump AND Far/Low Dive Rescue are the ONLY exceptions!):
      // While holding any shot button (J/K/L on PC, or standing PHÔNG/BỎ NHỎ/ĐẬP on mobile),
      // the athlete stands STILL so WASD / Joystick ONLY steers the aim reticle cleanly —
      // UNLESS jumping (SPACE/NHẢY) OR diving/lunging to save a far/low shuttle!
      const isAirAiming = !!(localAct && (localAct.isJumping || localAct.verticalY > 0.14));
      const shuttleDistNow = (this.isRallyActive && this.shuttleInFlight && this.shuttleLastTeam !== localTeam && localAct)
        ? Math.hypot(this.shuttlePos.x - localAct.root.position.x, this.shuttlePos.z - localAct.root.position.z)
        : 0;
      const isDiveRescueException = !!(localAct && (localAct.diveTimer > 0 || localAct.lungeTimer > 0)) ||
        (shuttleDistNow > 1.25 && this.shuttlePos.y < 1.85);
      // Jump ALONE (no skill selected) stays completely free!
      // ANY skill held/locked — INCLUDING mid-air after jumping — LOCKS horizontal drift so player can aim!
      const isHoldingShotBtn = !!(this.kbChargeBtn || this.touchChargeBtn);
      const isAimLocked = isHoldingShotBtn && !isDiveRescueException;
      this.isAtLandingAimLock = isAimLocked;
      if (this.waitingPlayerServe && !this.umpireToss) {
        if (isAimLocked) {
          mx = 0; mz = 0;
          if (localAct) localAct.vel.multiplyScalar(Math.max(0, 1 - 16 * dt));
        }
        this.serveAimCursor.x = THREE.MathUtils.clamp(this.serveAimCursor.x + stick.x * 2.15 * dt, -1, 1);
        this.serveAimCursor.y = THREE.MathUtils.clamp(this.serveAimCursor.y + stick.y * 1.95 * dt, -1, 1);
        this.aimCursor.copy(this.serveAimCursor);
      } else if (isAimLocked || isAirAiming || this.powerGauge.isCharging) {
        if (isAimLocked) {
          mx = 0; mz = 0;
          if (localAct) localAct.vel.multiplyScalar(Math.max(0, 1 - 16 * dt));
        }
        this.aimCursor.x = THREE.MathUtils.clamp(this.aimCursor.x + stick.x * 2.65 * dt, -1, 1);
        this.aimCursor.y = THREE.MathUtils.clamp(this.aimCursor.y + stick.y * 2.25 * dt, -1, 1);
      } else {
        if (!showLanding) this._aimLockShuttleVer = -1;
        this.aimCursor.multiplyScalar(Math.max(0, 1 - 10 * dt));
      }

      // Optional Move Assist nudges steering only while player is running to landing spot:
      //   • OFF (0%)  : 0% manual
      //   • ON  (55%) : 17% gentle steering assist toward landing spot
      //   • MAX (85%) : 60% strong steering assist toward landing spot (clearly feels different from ON!)
      if (!isAimLocked && this.footworkAssist > 0.05 && this.isRallyActive && !this.waitingPlayerServe && stick.lengthSq() > 0.02 && showLanding && predSim && localAct) {
        const hs = localAct.dominantHand === 'L' ? -1 : 1;
        const idealX = predSim.pos.x + 0.14 * localFlip * hs;
        const idealZ = localTeam < 0
          ? THREE.MathUtils.clamp(predSim.pos.z - 0.24, -COURT.HALF_L, -0.65)
          : THREE.MathUtils.clamp(predSim.pos.z + 0.24, 0.65, COURT.HALF_L);
        const dx = (idealX - localAct.root.position.x) * localFlip;
        const dz = (idealZ - localAct.root.position.z) * localFlip;
        const d = Math.hypot(dx, dz);
        if (d > 0.30) {
          const ax = dx / d, az = dz / d;
          const dot = mx * ax + mz * az;
          if (dot > (this.footworkAssist > 0.80 ? -0.10 : 0.20)) {
            const steerW = this.footworkAssist > 0.80 ? 0.60 : 0.17;
            mx = THREE.MathUtils.lerp(mx, ax, steerW);
            mz = THREE.MathUtils.lerp(mz, az, steerW);
          }
        }
      }

      // Process 0.40s Shot Input Buffer carrying charged powerResult & exact aimed coordinates
      if (this.isOnlineMatch && !this.onlineIsHost) {
        if (this._guestQueuedShot) {
          this._guestQueuedShot.ttl -= dt;
          const gq = this._guestQueuedShot;
          const firedG = this._tryFireGuestOnlineShot(gq.baseBtn, gq.isDragUp, gq.powerResult, gq.forceAirborne, gq.aim);
          if (firedG || gq.ttl <= 0 || !this.isRallyActive || !this.shuttleInFlight) this._guestQueuedShot = null;
        }
      } else if (this.queuedShot) {
        this.queuedShot.ttl -= dt;
        const qAim = { x: this.queuedShot.aimX, y: this.queuedShot.aimY || 0 };
        const fired = this.tryExecuteHumanShot(this.queuedShot.baseBtn, this.queuedShot.isDragUp, this.queuedShot.powerResult, qAim);
        if (fired || this.queuedShot.ttl <= 0) this.queuedShot = null;
      }

      if (this.waitingPlayerServe && !this.umpireToss) {
        // Keep server gently inside legal diagonal box; WASD / Joystick steers the serve target reticle!
        mx *= 0.25; mz *= 0.25;
        const srvDbl = this.mode === 'Doubles';
        const srvRight = srvDbl && this.currentServeSetup ? (this.currentServeSetup.requiredSide === 'RIGHT') : ((this.playerScore % 2) === 0);
        const srvMaxW = (srvDbl ? COURT.HALF_W_DOUBLES : COURT.HALF_W_SINGLES) - 0.16;
        const sMinX = srvRight ? -srvMaxW : 0.16;
        const sMaxX = srvRight ? -0.16 : srvMaxW;
        const sMinZ = -((srvDbl ? COURT.DOUBLES_LONG_SRV_Z : COURT.HALF_L) - 0.18);
        const sMaxZ = -(COURT.SHORT_SRV_Z + 0.14);
        if (this.human.root.position.x <= sMinX && mx < 0) mx = 0;
        if (this.human.root.position.x >= sMaxX && mx > 0) mx = 0;
        if (this.human.root.position.z <= sMinZ && mz < 0) mz = 0;
        if (this.human.root.position.z >= sMaxZ && mz > 0) mz = 0;
      } else if (this.waitingPartnerServe) {
        // BWF 2v2: while Partner prepares to serve, keep player subtly ready in backcourt (don't cross ahead of Partner!)
        mx *= 0.35; mz = Math.min(0, mz * 0.35);
      }
      this.human.moveInput.set(mx, 0, mz);

      // Update Dynamic Vertical Power Gauge + Compact Action Mini-Box right beside it!
      this.powerGauge.update(dt);
      if (this.shotActionTimer > 0) this.shotActionTimer = Math.max(0, this.shotActionTimer - rawDt);
      const pgWrap = document.getElementById('power-gauge-wrap');
      const actBox = document.getElementById('shot-action-box');
      const showGauge = (this.powerGauge.isCharging && this.powerGauge.holdTime >= 0.02) || this.powerGauge.flashTimer > 0 || this.shotActionTimer > 0;
      if (actBox) actBox.style.display = this.shotActionTimer > 0 ? 'block' : 'none';
      if (pgWrap) {
        pgWrap.style.display = showGauge ? 'flex' : 'none';
        if (showGauge) {
          const { w, h } = this.getViewportSize();
          this._tmpProj.copy((localAct || this.human).root.position);
          this._tmpProj.y += 1.55;
          this._tmpProj.project(this.camera);
          pgWrap.style.left = `${(this._tmpProj.x * 0.5 + 0.5) * w}px`;
          pgWrap.style.top = `${(-this._tmpProj.y * 0.5 + 0.5) * h}px`;
          const p = this.powerGauge.currentPower;
          const pct = Math.round(p * 100);
          const l = this.lang || getLang();
          const barFill = document.getElementById('power-bar-fill');
          const needle = document.getElementById('power-bar-needle');
          const pctLbl = document.getElementById('power-pct-lbl');
          const lbl = document.getElementById('power-zone-lbl');
          const bandSweet = document.getElementById('pg-band-sweet');
          const bandOver = document.getElementById('pg-band-over');
          const sweetMax = (localAct || this.human).stamina > 50 ? 0.88 : 0.78;
          if (bandSweet) bandSweet.style.height = `${Math.round((sweetMax - 0.35) * 100)}%`;
          if (bandOver) bandOver.style.height = `${Math.round((1.0 - sweetMax) * 100)}%`;
          const zoneCol = this.powerGauge.flashTimer > 0 ? '#ffffff' : (p < 0.35 ? '#ffd65a' : (p <= sweetMax ? '#2ef59d' : '#ff3b30'));
          if (barFill) {
            barFill.style.height = `${Math.max(2, Math.min(98, pct))}%`;
            barFill.style.background = p < 0.35
              ? 'linear-gradient(to top, #f59e0b, #ffd65a)'
              : (p <= sweetMax ? 'linear-gradient(to top, #10b981, #2ef59d)' : 'linear-gradient(to top, #ef4444, #ff6b6b)');
            barFill.style.boxShadow = `0 0 12px ${zoneCol}`;
          }
          if (needle) needle.style.bottom = `${Math.max(1, Math.min(98, pct))}%`;
          if (pctLbl) { pctLbl.textContent = `${pct}%`; pctLbl.style.color = zoneCol; }
          if (lbl) {
            lbl.textContent = p < 0.35 ? t('zoneWeak', l) : (p <= sweetMax ? t('zoneSweet', l) : t('zoneOver', l));
            lbl.style.color = zoneCol;
          }
          pgWrap.classList.toggle('flash-sweet', this.powerGauge.flashTimer > 0);
        }
      }

      // Live Opponent-Court Landing Aim Circle: reflects exact shot type + current power + WASD aim!
      let previewShot = this.lastPreviewShot || 'Clear';
      let previewPower = 0.65;
      let previewAimX = null;
      let previewAimY = null;
      if (this.powerGauge.isCharging) {
        if (this.kbChargeBtn) previewShot = this._resolveShotType(this.kbChargeBtn, this.kbChargeDrag);
        else if (this.touchChargeBtn) previewShot = this._resolveShotType(this.touchChargeBtn, this.touchChargeDrag);
        else if (this.powerGauge.activeShot) previewShot = this._resolveShotType(this.powerGauge.activeShot, false);
        previewPower = this.powerGauge.currentPower;
      } else if (this.queuedShot) {
        previewShot = this._resolveShotType(this.queuedShot.baseBtn, this.queuedShot.isDragUp);
        previewPower = this.queuedShot.powerResult ? this.queuedShot.powerResult.powerRatio : 0.65;
        previewAimX = this.queuedShot.aimX;
        previewAimY = this.queuedShot.aimY || 0;
      }
      let tgt;
      if (this.waitingPlayerServe && !this.umpireToss) {
        const srvDbl = this.mode === 'Doubles';
        const srvRight = srvDbl && this.currentServeSetup ? (this.currentServeSetup.requiredSide === 'RIGHT') : ((this.playerScore % 2) === 0);
        const srvPreviewType = previewShot.startsWith('Serve') ? previewShot : (this.lastPreviewShot && this.lastPreviewShot.startsWith('Serve') ? this.lastPreviewShot : 'ServeShort');
        tgt = this.computeServeTarget(srvPreviewType, this.powerGauge.isCharging ? this.powerGauge.currentPower : 0.68, srvRight);
      } else {
        tgt = this.computePlayerTarget(previewShot, previewPower, localTeam, previewAimX, previewAimY);
      }
      this.aimReticle.visible = true;
      this.aimReticle.position.set(tgt.x, 0.022, tgt.z);
      const sweetMaxAim = (localAct && localAct.stamina > 50) ? 0.88 : 0.78;
      let aimHex = 0x35f5c6;
      if (this.powerGauge.isCharging) {
        aimHex = previewPower < 0.35 ? 0xffd65a : (previewPower <= sweetMaxAim ? 0x2ef59d : 0xff3b30);
      } else if (previewShot === 'Smash' || previewShot === 'JumpSmash') {
        aimHex = 0xff7b29;
      } else if (previewShot === 'Drop' || previewShot === 'NetShot') {
        aimHex = 0x38bdf8;
      } else if (isAimLocked) {
        aimHex = 0x2ef59d;
      }
      this.aimReticleRingMat.color.setHex(aimHex);
      this.aimReticleFillMat.color.setHex(aimHex);
      const aimPulse = (isAimLocked || this.powerGauge.isCharging) ? (1.06 + Math.sin(now * 0.015) * 0.08) : 0.92;
      this.aimReticle.scale.setScalar(aimPulse);

      if (this.mode === 'Tutorial' && this.tutorial) {
        this.tutorial.update(dt);
      }

      if (this.mode === 'Training' && !this.shuttleInFlight) {
        this.trainTimer -= dt;
        if (this.trainTimer <= 0) {
          if (this._triggerBotShuttleSwapIfNeeded(this.opp1, () => { this.trainTimer = 0.6; })) return;
          this.trainTimer = 1.9;
          this.trainAttempts++;
          const fStart = new THREE.Vector3((Math.random() - 0.5) * 2.2, 1.75, 4.7);
          let fTgt, fShot;
          if (this.trainType === 'NetPrecision') {
            fTgt = new THREE.Vector3((Math.random() - 0.5) * 2.8, 0, -1.55); fShot = 'Drop';
          } else if (this.trainType === 'DefenseSurvival') {
            fTgt = new THREE.Vector3((Math.random() - 0.5) * 3.0, 0, -3.7); fShot = 'Smash';
          } else if (this.trainType === 'BackhandMastery') {
            fTgt = new THREE.Vector3(1.4 + Math.random() * 0.9, 0, -4.3); fShot = 'Clear';
          } else {
            fTgt = new THREE.Vector3((Math.random() - 0.5) * 2.6, 0, -3.8); fShot = 'Clear';
          }
          this.launchShuttle(fStart, fTgt, 1, fShot, this.opp1, false, 1.0);
          this.refreshScoreboard();
        }
      }

      if (this.isOnlineMatch && !this.onlineIsHost) {
        const flip = this.onlineSlot >= 2 ? -1 : 1;
        const gx = mx * flip;
        const gz = mz * flip;
        const myAct = this._getActorBySlot(this.onlineSlot) || this.human;
        const nowPerf = performance.now();

        // Local position authority for Guest: zero-lag 60 FPS movement at any ping
        if (myAct) {
          myAct.stepKinematics(gx, gz, dt, this.sound, false);
          if (this.isRallyActive && this.shuttleInFlight) {
            myAct.updatePreSwingGrip(this.shuttlePos);
            if (!myAct.isSwinging) myAct.resetBodyOrientation(this.shuttlePos);
          }
          // ONLY clamp Guest to serve box during genuine pre-serve prep (NEVER during rally, hit, or point-end!)
          if (this._netWaitingServe && !this.isRallyActive && !this.shuttleInFlight) {
            this.clampActorToServeBox(myAct, myAct.teamSide);
          }
          myAct.update(dt, this.sound, false, true);
          if (this.shuttleInFlight) myAct.updateHeadTracking(this.shuttlePos);
          const posState = {
            x: myAct.root.position.x,
            y: myAct.root.position.y,
            z: myAct.root.position.z,
            vx: myAct.vel.x,
            vz: myAct.vel.z,
            rotY: myAct.root.rotation.y,
            jmp: !!(myAct.isJumping || myAct.verticalY > 0.14),
            rid: this._guestRallyId >= 0 ? this._guestRallyId : 0
          };
          const sentSeq = this.social.sendGuestInput(gx, gz, null, null, posState);
          if (sentSeq != null) this._lastGuestInputSentSeq = sentSeq;
        }

        // Local-clock adaptive snapshot interpolation buffer for remote athletes (exponentially damped velocity prevents leg twitch!)
        const interpDelay = this._getGuestInterpDelayMs();
        const renderTime = nowPerf - interpDelay;
        const velSmoothA = 1 - Math.exp(-14 * dt);
        this.athletes.forEach(a => {
          if (a === myAct) return;
          const sample = this._sampleRemoteInterp(a, renderTime);
          if (sample) {
            const dx = sample.x - a.root.position.x;
            const dz = sample.z - a.root.position.z;
            const invDt = 1 / Math.max(0.012, dt);
            const rawVx = THREE.MathUtils.clamp(dx * invDt, -9.5, 9.5);
            const rawVz = THREE.MathUtils.clamp(dz * invDt, -9.5, 9.5);
            a.vel.x = THREE.MathUtils.lerp(a.vel.x, rawVx, velSmoothA);
            a.vel.z = THREE.MathUtils.lerp(a.vel.z, rawVz, velSmoothA);
            const moveSpd = Math.hypot(a.vel.x, a.vel.z);
            a.root.position.set(sample.x, sample.y, sample.z);
            a.root.rotation.y = this._shortestAngleLerp(a.root.rotation.y, sample.rotY, 1 - Math.exp(-18 * dt));
            a.updateLocomotionBlendTree(dt, moveSpd / Math.max(0.1, a.attrs.moveSpeed));
          }
          if (this.isRallyActive && this.shuttleInFlight) a.updatePreSwingGrip(this.shuttlePos);
          if (a.mixer) a.mixer.update(dt);
          a.closeRightHandFingers();
          if (this.shuttleInFlight) a.updateHeadTracking(this.shuttlePos);
        });

        // Deterministic local aerodynamic shuttle flight between Host hits
        if (this.shuttleInFlight) {
          this._stepShuttleForward(this.shuttlePos, this.shuttleVel, dt, this._remoteVt, this._remoteWind.x, this._remoteWind.y);
          const sDecay = Math.exp(-NET_VISUAL_DECAY_RATE * dt);
          this._shuttleVisualOffset.multiplyScalar(sDecay);
          if (this._shuttleVisualOffset.lengthSq() < 0.0001) this._shuttleVisualOffset.set(0, 0, 0);
          const spd = this.shuttleVel.length();
          if (spd > 0.05) {
            this._vShuttleDir.copy(this.shuttleVel);
            if (spd < 4.2 && this.shuttleVel.y < 1.6) {
              this._vShuttleDir.y -= (1.0 - Math.min(1, spd / 4.2)) * 2.2;
            }
            this._vShuttleDir.normalize();
            this._mShuttleTmp.lookAt(this._vShuttleDir, this._camOrigin || (this._camOrigin = new THREE.Vector3(0, 0, 0)), this._vShuttleUp);
            this._qShuttleTmp.setFromRotationMatrix(this._mShuttleTmp);
            const turnSpeed = THREE.MathUtils.clamp(spd * 1.5, 4.0, 20.0);
            this.shuttleObj.quaternion.slerp(this._qShuttleTmp, Math.min(1, turnSpeed * dt));
          }
        } else {
          this._shuttleVisualOffset.set(0, 0, 0);
        }
        // Pass visual shuttle position so trail never detaches during smooth offset decay!
        this._tmpProj.copy(this.shuttlePos).add(this._shuttleVisualOffset);
        this.shuttleTrail.update(this._tmpProj, this.camera.position, this.shuttleInFlight);
      } else if (this.isOnlineMatch && this.onlineIsHost) {
        // Host online path: tracks bounded Guest position smoothly and runs authoritative shuttle
        const nowPerf = performance.now();
        this._hostPhysAccum = Math.min(this._hostPhysAccum + dt, NET_PHYSICS_DT * NET_MAX_SUBSTEPS);
        while (this._hostPhysAccum >= NET_PHYSICS_DT) {
          this._hostPhysAccum -= NET_PHYSICS_DT;
          this.athletes.forEach(a => {
            if (a.isRemoteHuman) {
              const slotIdx = a === this.partnerActor ? 1 : (a === this.opp1 ? 2 : (a === this.opp2 ? 3 : -1));
              const gi = slotIdx >= 0 ? this.social.guestInputs[slotIdx] : null;
              this._applyRemoteGuestPoseOnHost(a, gi, NET_PHYSICS_DT, nowPerf);
              if (this.inServeBoxPhase && !this.isRallyActive && !this.shuttleInFlight && !this.isMatchOver && !this.setBreakActive) {
                this.clampActorToServeBox(a, a.teamSide);
              }
            } else {
              if (!a.isHuman) this.updateAI(a, NET_PHYSICS_DT);
              a.stepKinematics(a.moveInput.x, a.moveInput.z, NET_PHYSICS_DT, this.sound, false);
            }
          });
          this.stepShuttlePhysics(NET_PHYSICS_DT);
          this.recordNetHistory();
        }
        this.athletes.forEach(a => {
          if (this.isRallyActive && this.shuttleInFlight) {
            a.updatePreSwingGrip(this.shuttlePos);
            if (!a.isSwinging) a.resetBodyOrientation(this.shuttlePos);
          }
          a.update(dt, this.sound, false, true);
          if (this.shuttleInFlight) a.updateHeadTracking(this.shuttlePos);
        });
        this.social.sendHostSnapshot(this._buildOnlineSnapshot());
      } else {
        // Offline singleplayer path: STRICT serve-box freeze for BOTH player & AI before serve is struck!
        const lockServeBoxes = this.inServeBoxPhase && !this.isRallyActive && !this.shuttleInFlight && !this.umpireToss && !this.setBreakActive && this.mode !== 'Training' && this.mode !== 'Tutorial';
        if (lockServeBoxes) {
          this.athletes.forEach(a => {
            a.moveInput.set(0, 0, 0);
            a.vel.set(0, 0, 0);
            this.clampActorToServeBox(a, a.teamSide);
          });
        }
        this.athletes.forEach(a => {
          if (!a.isHuman && !a.isRemoteHuman) {
            if (lockServeBoxes) a.moveInput.set(0, 0, 0);
            else this.updateAI(a, dt);
          }
          if (this.isRallyActive && this.shuttleInFlight) {
            a.updatePreSwingGrip(this.shuttlePos);
            if (!a.isSwinging) a.resetBodyOrientation(this.shuttlePos);
          }
          a.update(dt, this.sound, false);
          if (this.shuttleInFlight) a.updateHeadTracking(this.shuttlePos);
        });
        this.stepShuttlePhysics(dt);
      }

      // Record crisp 45Hz ring-buffer with 1:1 skeleton bone quaternions, grips & hit events for Broadcast Slow-Mo Replay!
      if (this.isRallyActive && this.mode !== 'Training' && this.mode !== 'Tutorial') {
        this.replaySampleAccum += dt;
        if (this.replaySampleAccum >= 0.022 || this._pendingHitReplay) {
          this.replaySampleAccum = 0;
          this.replayFrames.push({
            sPos: this.shuttlePos.clone(),
            sQuat: this.shuttleObj.quaternion.clone(),
            actors: this.athletes.map(a => this.captureActorReplay(a)),
            hitEvent: this._pendingHitReplay || null
          });
          this._pendingHitReplay = null;
          if (this.replayFrames.length > 160) this.replayFrames.shift();
        }
      }

      if (this.waitingPlayerServe && !this.umpireToss) {
        // Hard-clamp strictly inside legal BWF diagonal service box after physics step too!
        const srvDbl = this.mode === 'Doubles';
        const srvRight = srvDbl && this.currentServeSetup ? (this.currentServeSetup.requiredSide === 'RIGHT') : ((this.playerScore % 2) === 0);
        const srvMaxW = (srvDbl ? COURT.HALF_W_DOUBLES : COURT.HALF_W_SINGLES) - 0.16;
        const sMinX = srvRight ? -srvMaxW : 0.16;
        const sMaxX = srvRight ? -0.16 : srvMaxW;
        const sMinZ = -((srvDbl ? COURT.DOUBLES_LONG_SRV_Z : COURT.HALF_L) - 0.18);
        const sMaxZ = -(COURT.SHORT_SRV_Z + 0.14);
        const clX = THREE.MathUtils.clamp(this.human.root.position.x, sMinX, sMaxX);
        const clZ = THREE.MathUtils.clamp(this.human.root.position.z, sMinZ, sMaxZ);
        if (clX !== this.human.root.position.x) { this.human.root.position.x = clX; this.human.vel.x = 0; }
        if (clZ !== this.human.root.position.z) { this.human.root.position.z = clZ; this.human.vel.z = 0; }
        // Pinch the shuttlecock by the feather rim with Left Thumb + Index fingertips (NOT stabbed into wrist!)
        this.human.isHoldingServeShuttle = true;
        if (this.human.currentUpperAction !== this.human.upperActions['ServeShort']) {
          this.human.playUpperAnim('ServeShort', 0.14, 0.08);
        }
        if (this.human.leftPinchNode) {
          this.human.root.updateMatrixWorld(true);
          this.human.leftPinchNode.getWorldPosition(this.shuttlePos);
          // Offset shuttle center forward/down from non-racket hand pinch so cork hangs cleanly toward racket face!
          const hs = this.human.dominantHand === 'L' ? -1 : 1;
          this.shuttlePos.x -= 0.042 * hs;
          this.shuttlePos.y = Math.min(this.shuttlePos.y - 0.068, 1.04);
          this.shuttlePos.z += 0.036;
        } else {
          this.shuttlePos.set(this.human.root.position.x + 0.14, 1.02, this.human.root.position.z + 0.28);
        }
        // Loose feathers physically peel off & flutter down while holding a worn shuttlecock!
        if (this.shuttleWear < 88 && this.featherFX) {
          this._holdFeatherDropTimer -= rawDt;
          if (this._holdFeatherDropTimer <= 0) {
            const countDrop = this.shuttleWear < 45 ? 2 : 1;
            this.featherFX.spawn(this.shuttlePos, { x: 0.05, y: 0.15, z: 0.05 }, countDrop);
            this._holdFeatherDropTimer = this.shuttleWear < 45 ? 1.15 : (this.shuttleWear < 68 ? 1.85 : 2.9);
          }
        }
        // Cork tip angled downward & toward right racket strings (real BWF serve grip!)
        this.shuttleObj.rotation.set(Math.PI * 0.34, -0.28, 0);
        const doubles = this.mode === 'Doubles';
        const rightBox = doubles && this.currentServeSetup ? (this.currentServeSetup.requiredSide === 'RIGHT') : ((this.playerScore % 2) === 0);
        const maxW = doubles ? COURT.HALF_W_DOUBLES : COURT.HALF_W_SINGLES;
        const px = this.human.root.position.x, pz = this.human.root.position.z;
        const onLine = pz > -2.02 || (rightBox ? px > -0.10 : px < 0.10) || Math.abs(px) > (maxW - 0.04) || pz < -(COURT.HALF_L - 0.04);
        if (onLine) this.showBanner('⚠ CẢNH BÁO: CHÂN DẪM VẠCH GIAO CẦU (FOOT FAULT)!', '#ff5c4d');
      } else {
        this.human.isHoldingServeShuttle = false;
      }

      if (this.isOnlineMatch && !this.onlineIsHost && this.shuttleInFlight) {
        this.shuttleObj.position.copy(this.shuttlePos).add(this._shuttleVisualOffset);
      } else {
        this.shuttleObj.position.copy(this.shuttlePos);
      }
      this.shadowBlob.position.set(this.shuttleObj.position.x, 0.012, this.shuttleObj.position.z);
      this.shadowBlob.scale.setScalar(THREE.MathUtils.lerp(0.7, 1.6, Math.min(1, this.shuttleObj.position.y / 6)));

      const hudAct = localAct || this.human;
      const stamRatio = hudAct.stamina / Math.max(1, hudAct.attrs.maxStamina);
      const stamFill = this.dom.stamFill || (this.dom.stamFill = document.getElementById('stamina-fill'));
      stamFill.style.width = `${stamRatio * 100}%`;
      stamFill.classList.toggle('low-stamina', stamRatio < 0.28);

      const shFill = this.dom.shFill || (this.dom.shFill = document.getElementById('shuttle-fill'));
      shFill.style.width = `${this.shuttleWear}%`;
      shFill.classList.toggle('warn-shuttle', this.shuttleWear < 65 && this.shuttleWear >= 40);
      shFill.classList.toggle('worn-shuttle', this.shuttleWear < 40);
      const shPct = this.dom.shPct || (this.dom.shPct = document.getElementById('shuttle-pct'));
      if (this.shuttleFeatherCtrl && Math.abs(this.shuttleWear - this.shuttleFeatherCtrl.lastWear) >= 1.5) {
        applyShuttleFeatherWear(this.shuttleFeatherCtrl, this.shuttleWear);
      }
      const shTxt = this.shuttleWear <= 10 ? `${Math.round(this.shuttleWear)}% (HỎNG)` : (this.shuttleWear <= 50 ? `${Math.round(this.shuttleWear)}% (NÁT)` : `${Math.round(this.shuttleWear)}%`);
      if (shPct.textContent !== shTxt) shPct.textContent = shTxt;
      const swapBtn = this.dom.swapBtn || (this.dom.swapBtn = document.getElementById('btn-change-shuttle'));
      // ONLY the exact current server (between points, when shuttle <= 50%) sees & can press the Swap Shuttle button!
      const srvBtnInfo = this._getCurrentServerSlotAndActor();
      const myBtnSlot = this.isOnlineMatch ? (this.onlineSlot ?? 0) : 0;
      const netSrvSlot = (this.isOnlineMatch && !this.onlineIsHost && typeof this._netServerSlot === 'number') ? this._netServerSlot : srvBtnInfo.slot;
      const isMeServerBtn = this.isOnlineMatch
        ? ((this.mode === 'Doubles' ? (netSrvSlot === myBtnSlot) : (localTeam === this.servingTeam)) && (this.onlineIsHost ? (this.waitingPlayerServe || this.inServeBoxPhase) : !!this._netWaitingServe))
        : (this.waitingPlayerServe && srvBtnInfo.actor === this.human);
      const needSwap = !this.isRallyActive && !this.shuttleInFlight && !this.umpireToss && this.shuttleWear <= 50 && isMeServerBtn;
      swapBtn.style.display = needSwap ? 'inline-block' : 'none';
      swapBtn.classList.toggle('pulse-shuttle', needSwap);

      const ring = this.dom.ring || (this.dom.ring = document.getElementById('timing-ring'));
      const bhInd = this.dom.bhInd || (this.dom.bhInd = document.getElementById('bh-indicator'));
      const onMySide = (this.shuttlePos.z * localTeam) > -(this.easyTouchMode || this.mode === 'Tutorial' ? 0.65 : 0.28);
      const canHit = this.isRallyActive && this.shuttleInFlight && this.shuttleLastTeam !== localTeam &&
                     hudAct.canReach(this.shuttlePos, this.easyTouchMode || this.mode === 'Tutorial' ? 0.78 : 0.48) &&
                     onMySide;
      const isHighLobReady = canHit && this.shuttlePos.y > 1.72;
      this.updateActionPadState(canHit, isHighLobReady);
      const incomingBH = this.isRallyActive && this.shuttleInFlight && this.shuttleLastTeam !== localTeam &&
                         (this.shuttlePos.z * localTeam) > -1.2 &&
                         hudAct.isShuttleBackhand(this.shuttlePos);
      if (bhInd) bhInd.style.display = incomingBH ? 'block' : 'none';
      ring.style.display = canHit ? 'block' : 'none';
      if (canHit) {
        const { w, h } = this.getViewportSize();
        this._tmpProj.copy(this.shuttlePos).project(this.camera);
        ring.style.left = `${(this._tmpProj.x * 0.5 + 0.5) * w}px`;
        ring.style.top = `${(-this._tmpProj.y * 0.5 + 0.5) * h}px`;
        // Closing Concentric Timing Ring: Cyan (Backhand!) | Gold (Early) -> Emerald (Perfect!) -> Red (Late!)
        const localZ = (this.shuttlePos.z - hudAct.root.position.z) * localFlip;
        const tScale = THREE.MathUtils.clamp(0.75 + Math.max(0, localZ) * 0.95, 0.65, 1.85);
        ring.style.transform = `translate(-50%, -50%) scale(${tScale.toFixed(2)})`;
        ring.style.borderColor = incomingBH ? '#4ee6ff' : (localZ > 0.72 ? '#ffd65a' : (localZ < -0.06 || this.shuttlePos.y < 0.85 ? '#ff5c4d' : '#35f5c6'));
      }

      if (!this.umpireToss) {
        const camDt = Math.min(rawDt, 0.05);
        const posAlpha = 1 - Math.exp(-5.8 * camDt);
        const lookAlpha = 1 - Math.exp(-7.2 * camDt);
        const fovAlpha = 1 - Math.exp(-4.5 * camDt);
        const portraitPull = this.viewAspect < 1.1 ? (1.1 - this.viewAspect) * 2.5 : 0;

        // Hysteresis on high-deep-lob zoom prevents FOV/Z flicker when shuttle hovers near y=3.5m!
        const isDoubles = this.mode === 'Doubles';
        const incomingShuttle = this.isRallyActive && this.shuttleInFlight && this.shuttleLastTeam !== localTeam;
        if (!incomingShuttle) {
          this._camLobActive = false;
        } else if (!this._camLobActive) {
          if (this.shuttlePos.y > 3.65 || (predSim && Math.abs(predSim.pos.z) > 5.0)) this._camLobActive = true;
        } else {
          if (this.shuttlePos.y < 2.95 && (!predSim || Math.abs(predSim.pos.z) < 4.3)) this._camLobActive = false;
        }
        const isHighDeepLob = this._camLobActive;
        const isJumpSmashing = hudAct.isJumping;
        const doublesFov = isDoubles ? 5.0 : 0;
        const targetFov = this.baseFov + doublesFov + (isJumpSmashing ? -4.0 : (isHighDeepLob ? 4.5 : 0));
        if (Math.abs(this.camera.fov - targetFov) > 0.04) {
          this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, fovAlpha);
          this.camera.updateProjectionMatrix();
        }
        const doublesPullZ = isDoubles ? -1.75 : 0;
        const zoomZ = (isJumpSmashing ? 0.65 : (isHighDeepLob ? -0.80 : 0)) + doublesPullZ;

        const camActor = (this.isOnlineMatch && !this.onlineIsHost) ? (this._getActorBySlot(this.onlineSlot) || this.human) : this.human;
        const flipZ = (this.isOnlineMatch && !this.onlineIsHost && this.onlineSlot >= 2) ? -1 : 1;

        if (this.camPreset === 0) {
          // BWF BROADCAST (Full Court)
          const followX = camActor.root.position.x * 0.35;
          const deepBackPull = Math.max(0, (Math.abs(camActor.root.position.z) - 5.5) * 0.65);
          this._camGoal.set(followX, 4.25 + (isDoubles ? 0.45 : 0) + portraitPull * 0.40, flipZ * (-11.45 - portraitPull - deepBackPull + zoomZ));
          this._camLookGoal.set(followX * 0.45, 0.72, flipZ * (-1.55 - deepBackPull * 0.25));
        } else if (this.camPreset === 1) {
          // PURE ACTION (Behind Athlete — smooth curve without hard z=-5.2 clamp knee or foot clipping!)
          const p = camActor.root.position;
          const followX = p.x * 0.32;
          const deepBackPull = Math.max(0, (Math.abs(p.z) - 5.2) * 0.38);
          this._camGoal.set(followX, 3.92 + (isDoubles ? 0.40 : 0) + portraitPull * 0.35, flipZ * (-11.15 - portraitPull * 0.75 - deepBackPull + zoomZ));
          this._camLookGoal.set(followX * 0.40, 0.78, flipZ * (-0.85 - deepBackPull * 0.18));
        } else {
          // HIGH TACTICAL (Elevated Full-Court Overview — buttery smooth damping!)
          const followX = camActor.root.position.x * 0.30;
          const deepBackPull = Math.max(0, (Math.abs(camActor.root.position.z) - 5.8) * 0.40);
          this._camGoal.set(followX, 7.45 + (isDoubles ? 0.55 : 0) + portraitPull * 0.45, flipZ * (-12.35 - portraitPull - deepBackPull + zoomZ));
          this._camLookGoal.set(followX * 0.32, 0.42, flipZ * (-0.55 - deepBackPull * 0.15));
        }
        this._camBasePos.lerp(this._camGoal, posAlpha);
        this._camLook.lerp(this._camLookGoal, lookAlpha);
        this.camera.position.copy(this._camBasePos);
        this.camera.lookAt(this._camLook);
      }

      if (this.shakeTimer > 0) {
        this.shakeTimer = Math.max(0, this.shakeTimer - rawDt);
        const decay = this.shakeTimer / Math.max(0.05, this.shakeDuration || 0.14);
        const amp = (this.shakeAmp || 0.08) * decay;
        this.camera.position.x += (Math.random() - 0.5) * amp * 2;
        this.camera.position.y += (Math.random() - 0.5) * amp * 2;
      }
    }

    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame(t => this.loop(t));
  }
}

window.addEventListener('DOMContentLoaded', () => { window.__bp3d = new BadmintonGame(); });

