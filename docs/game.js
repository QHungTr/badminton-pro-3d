import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { SocialMultiManager } from './multiplayer.js?v=51';
import { getLang, setLang, t } from './i18n.js?v=51';
import { RACKET_TIERS, RACKET_TIER_META, RACKET_TIER_ORDER, getRacketPreviewSrc } from './rackets.js?v=51';
import { SHOE_TIERS, SHOE_TIER_META, SHOE_TIER_ORDER, getShoePreviewSrc } from './shoes.js?v=51';

// ============================================================================
// BWF OFFICIAL COURT CONSTANTS & LAWS OF BADMINTON
// Three.js Right-Handed World Axes (Camera at Z < 0 looking +Z):
//   +Z = Forward (toward Opponent / Net)
//   -Z = Backward (toward Player baseline)
//   -X = Screen RIGHT (Player's Dominant / Forehand side & Right Service Box)
//   +X = Screen LEFT  (Player's Non-Dominant / Backhand side & Left Service Box)
// ============================================================================
const COURT = {
  HALF_W_SINGLES: 2.59,
  HALF_W_DOUBLES: 3.05,
  HALF_L: 6.70,
  SHORT_SRV_Z: 1.98,
  DOUBLES_LONG_SRV_Z: 5.94,
  NET_CENTER_H: 1.524,
  NET_POST_H: 1.55,
  getNetHeight(x) {
    const t = Math.min(1, Math.abs(x) / this.HALF_W_DOUBLES);
    return this.NET_CENTER_H + (this.NET_POST_H - this.NET_CENTER_H) * (t * t);
  },
  isInBounds(x, z, isDoubles, tol = 0.03) {
    const hw = (isDoubles ? this.HALF_W_DOUBLES : this.HALF_W_SINGLES) + tol;
    return Math.abs(x) <= hw && Math.abs(z) <= this.HALF_L + tol;
  },
  validateServiceLanding(x, z, servingSide, serverScore, isDoubles) {
    if (z * servingSide >= 0) return { ok: false, reason: 'LỖI GIAO CẦU KHÔNG QUA LƯỚI!' };
    const absZ = Math.abs(z);
    const maxZ = isDoubles ? this.DOUBLES_LONG_SRV_Z : this.HALF_L;
    const maxX = isDoubles ? this.HALF_W_DOUBLES : this.HALF_W_SINGLES;
    if (absZ < this.SHORT_SRV_Z - 0.03) return { ok: false, reason: 'LỖI GIAO CẦU NGẮN (SHORT FAULT)!' };
    if (absZ > maxZ + 0.03) return { ok: false, reason: isDoubles ? 'LỖI GIAO CẦU DÀI ĐÔI (LONG FAULT)!' : 'LỖI GIAO CẦU NGOÀI SÂN!' };
    if (Math.abs(x) > maxX + 0.03) return { ok: false, reason: 'LỖI GIAO CẦU RA NGOÀI BIÊN!' };
    const isEven = (serverScore % 2) === 0;
    const expectPositiveX = (servingSide < 0) ? isEven : !isEven;
    if (expectPositiveX && x < -0.05) return { ok: false, reason: 'LỖI SAI Ô CHÉO GIAO CẦU!' };
    if (!expectPositiveX && x > 0.05) return { ok: false, reason: 'LỖI SAI Ô CHÉO GIAO CẦU!' };
    return { ok: true, reason: '' };
  }
};

const GRAVITY = 9.81;
const BASE_VT = 6.55; // Real Yonex AS-50 feather shuttle terminal velocity -> strong k = g/vt^2 quadratic drag & steep parachute drop!
const SHUTTLE_RADIUS = 0.032; // Official 3.2cm cork radius for BWF line-touch (IN) tolerance & Hawk-Eye mm accuracy!

// ============================================================================
// OFFICIAL BWF 2v2 DOUBLES SERVE & POSITION MANAGER (Three.js: -X = RIGHT, +X = LEFT!)
// ============================================================================
class DoublesServeManager {
  constructor() { this.reset(); }
  reset() {
    this.servingTeam = 'PLAYER_TEAM';
    this.slots = [
      { id: 'PLAYER',  team: 'PLAYER_TEAM', side: 'RIGHT' },
      { id: 'PARTNER', team: 'PLAYER_TEAM', side: 'LEFT' },
      { id: 'AI_1',    team: 'AI_TEAM',     side: 'RIGHT' },
      { id: 'AI_2',    team: 'AI_TEAM',     side: 'LEFT' }
    ];
  }
  onRallyEnd(winnerTeam) {
    if (winnerTeam === this.servingTeam) {
      // BWF Law: ONLY the serving team swaps Left <-> Right when scoring!
      for (const s of this.slots) {
        if (s.team === winnerTeam) s.side = (s.side === 'RIGHT') ? 'LEFT' : 'RIGHT';
      }
    } else {
      // Receiving team scores -> NOBODY swaps positions; serve switches to player already in Even/Odd box!
      this.servingTeam = winnerTeam;
    }
  }
  getCurrentServeSetup(playerScore, oppScore) {
    const score = this.servingTeam === 'PLAYER_TEAM' ? playerScore : oppScore;
    const reqSide = (score % 2 === 0) ? 'RIGHT' : 'LEFT';
    const recvTeam = this.servingTeam === 'PLAYER_TEAM' ? 'AI_TEAM' : 'PLAYER_TEAM';
    const server = this.slots.find(s => s.team === this.servingTeam && s.side === reqSide) || this.slots[0];
    const receiver = this.slots.find(s => s.team === recvTeam && s.side === reqSide) || this.slots[2];
    return {
      server,
      receiver,
      requiredSide: reqSide,
      serveTargetBox: this.getValidServeBox(this.servingTeam, reqSide)
    };
  }
  getValidServeBox(servingTeam, side) {
    // Three.js Right-Handed: Player RIGHT = -X -> Diagonal AI RIGHT = +X!
    if (servingTeam === 'PLAYER_TEAM') {
      const targetPosX = (side === 'RIGHT');
      return {
        minX: targetPosX ? 0 : -COURT.HALF_W_DOUBLES,
        maxX: targetPosX ? COURT.HALF_W_DOUBLES : 0,
        minZ: COURT.SHORT_SRV_Z,
        maxZ: COURT.DOUBLES_LONG_SRV_Z
      };
    } else {
      const targetNegX = (side === 'RIGHT');
      return {
        minX: targetNegX ? -COURT.HALF_W_DOUBLES : 0,
        maxX: targetNegX ? 0 : COURT.HALF_W_DOUBLES,
        minZ: -COURT.DOUBLES_LONG_SRV_Z,
        maxZ: -COURT.SHORT_SRV_Z
      };
    }
  }
  getStartingPositions(setup) {
    const out = {};
    for (const slot of this.slots) {
      const isP = slot.team === 'PLAYER_TEAM';
      const dirZ = isP ? -1 : 1;
      // Three.js: Player RIGHT = -X (-1), AI RIGHT = +X (+1)
      const sideSign = isP ? (slot.side === 'RIGHT' ? -1 : 1) : (slot.side === 'RIGHT' ? 1 : -1);
      let x = 0, z = 0;
      if (slot.id === setup.server.id) {
        x = sideSign * 0.68; z = dirZ * 2.18; // Near T-line ready to serve
      } else if (slot.team === setup.server.team) {
        x = -sideSign * 0.50; z = dirZ * 4.65; // Front-back cover behind server
      } else if (slot.id === setup.receiver.id) {
        x = sideSign * 1.45; z = dirZ * 3.00; // Mid receiving box ready to rush
      } else {
        x = sideSign * 1.50; z = dirZ * 4.25; // Deep cover on opposite half
      }
      out[slot.id] = { x, z, side: slot.side };
    }
    return out;
  }
  static checkServeLanding(pos, servingTeam, box) {
    const absZ = Math.abs(pos.z);
    const onOppSide = (servingTeam === 'PLAYER_TEAM' && pos.z > 0) || (servingTeam === 'AI_TEAM' && pos.z < 0);
    if (!onOppSide) return { isValid: false, call: 'SHORT', reason: 'LỖI GIAO CẦU KHÔNG QUA LƯỚI!' };
    if (absZ + SHUTTLE_RADIUS < COURT.SHORT_SRV_Z) return { isValid: false, call: 'SHORT', reason: 'LỖI GIAO NON (SHORT FAULT)!' };
    if (absZ - SHUTTLE_RADIUS > COURT.DOUBLES_LONG_SRV_Z) return { isValid: false, call: 'LONG', reason: 'OUT - QUÁ VẠCH GIAO ĐÔI (5.94m)!' };
    if (Math.abs(pos.x) - SHUTTLE_RADIUS > COURT.HALF_W_DOUBLES) return { isValid: false, call: 'WIDE_SIDE', reason: 'OUT - GIAO RA BIÊN NGANG!' };
    if (pos.x + SHUTTLE_RADIUS < box.minX || pos.x - SHUTTLE_RADIUS > box.maxX) return { isValid: false, call: 'WRONG_BOX', reason: 'FAULT - GIAO SAI Ô CHÉO!' };
    return { isValid: true, call: 'IN', reason: '' };
  }
}

// ============================================================================
// DYNAMIC CHARGE & SWEET-SPOT SHOT POWER GAUGE (Zero-Lag Tap <120ms + Hold!)
// ============================================================================
class ShotPowerGauge {
  constructor() {
    this.isCharging = false;
    this.holdTime = 0;
    this.currentPower = 0.65;
    this.chargeSpeed = 1.8;
    this.activeShot = null;
    this.flashTimer = 0;
  }
  startCharge(shotType, stamina) {
    this.isCharging = true;
    this.holdTime = 0;
    this.currentPower = 0.15;
    this.activeShot = shotType;
    this.chargeSpeed = stamina < 30 ? 2.4 : 1.8;
  }
  update(dt) {
    if (this.flashTimer > 0) this.flashTimer -= dt;
    if (!this.isCharging) return;
    this.holdTime += dt;
    if (this.holdTime >= 0.12) {
      this.currentPower = Math.min(1.0, this.currentPower + this.chargeSpeed * dt);
    }
  }
  releaseCharge(stamina) {
    const wasCharging = this.isCharging;
    const held = this.holdTime;
    const p = this.currentPower;
    this.isCharging = false;
    this.holdTime = 0;
    // Fast Tap (< 0.12s): Instant optimal 65% Sweet-Spot with ZERO lag for rapid badminton defense/drives!
    if (!wasCharging || held < 0.12) {
      return { powerRatio: 0.65, zone: 'SWEET_SPOT', speedMultiplier: 1.03, depthScale: 1.0, errorMargin: 0.0, isQuickTap: true };
    }
    const sweetMax = stamina > 50 ? 0.88 : 0.78;
    if (p < 0.35) {
      return { powerRatio: p, zone: 'WEAK', speedMultiplier: 0.78 + p * 0.40, depthScale: 0.82, errorMargin: 0.22, isQuickTap: false };
    } else if (p <= sweetMax) {
      this.flashTimer = 0.14;
      return { powerRatio: p, zone: 'SWEET_SPOT', speedMultiplier: 1.02 + (p - 0.35) * 0.32, depthScale: 1.0, errorMargin: 0.0, isQuickTap: false };
    } else {
      const outRisk = Math.random() < (stamina < 30 ? 0.45 : 0.25);
      return { powerRatio: p, zone: 'OVERPOWER', speedMultiplier: 1.24, depthScale: 1.07, errorMargin: outRisk ? 0.45 : 0.08, isQuickTap: false };
    }
  }
  cancel() { this.isCharging = false; this.holdTime = 0; }
}

// ============================================================================
// 3D TV-BROADCAST HAWK-EYE CHALLENGE SYSTEM (Tube Trajectory + Top-Down mm!)
// ============================================================================
class HawkEyeSystem {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this.isPlaying = false;
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.progress = 0;
    this.duration = 3.2;
    this.curve = null;
    this.mockShuttle = null;
    this.impactMark = null;
    this.data = null;
    this.onFinish = null;
    this.phase3Started = false;
  }
  start(data, athletes, onFinish) {
    if (this.isPlaying) return;
    this.clear();
    this.isPlaying = true;
    this.progress = 0;
    this.data = data;
    this.onFinish = onFinish;
    this.phase3Started = false;
    this.hiddenAthletes = athletes;
    athletes.forEach(a => { a.root.visible = false; });

    // Build deduplicated smooth trajectory curve ending precisely at landingPos (prevents NaN on mobile!)
    const rawPts = (data.trajectory && data.trajectory.length >= 2) ? data.trajectory : [];
    const pts = [];
    for (let i = 0; i < rawPts.length; i++) {
      const p = rawPts[i];
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) continue;
      if (pts.length === 0 || pts[pts.length - 1].distanceTo(p) > 0.04) pts.push(p.clone());
    }
    const lp = data.landingPos.clone();
    if (pts.length < 2) {
      pts.length = 0;
      const startZ = lp.z >= 0 ? Math.max(-2.5, lp.z - 4.2) : Math.min(2.5, lp.z + 4.2);
      pts.push(
        new THREE.Vector3(lp.x * 0.65, 2.35, startZ),
        new THREE.Vector3(lp.x * 0.88, 1.35, (startZ + lp.z) * 0.5),
        lp.clone()
      );
    } else if (pts[pts.length - 1].distanceTo(lp) > 0.04) {
      pts.push(lp.clone());
    }
    this.curve = new THREE.CatmullRomCurve3(pts);

    const tubeGeo = new THREE.TubeGeometry(this.curve, 52, 0.016, 8, false);
    const tubeMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.82 });
    this.group.add(new THREE.Mesh(tubeGeo, tubeMat));

    this.mockShuttle = new THREE.Mesh(
      new THREE.SphereGeometry(SHUTTLE_RADIUS * 1.15, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xffe600 })
    );
    this.group.add(this.mockShuttle);

    const markGeo = new THREE.CircleGeometry(SHUTTLE_RADIUS * 1.15, 32);
    markGeo.rotateX(-Math.PI / 2);
    this.impactMark = new THREE.Mesh(
      markGeo,
      new THREE.MeshBasicMaterial({ color: data.isIn ? 0x00ff66 : 0xff2222, transparent: true, opacity: 0.96 })
    );
    this.impactMark.position.set(lp.x, 0.016, lp.z);
    this.impactMark.visible = false;
    this.group.add(this.impactMark);

    const pulseGeo = new THREE.RingGeometry(SHUTTLE_RADIUS * 1.4, SHUTTLE_RADIUS * 2.1, 32);
    pulseGeo.rotateX(-Math.PI / 2);
    this.pulseRing = new THREE.Mesh(
      pulseGeo,
      new THREE.MeshBasicMaterial({ color: data.isIn ? 0x00ff66 : 0xff3b30, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    );
    this.pulseRing.position.set(lp.x, 0.018, lp.z);
    this.pulseRing.visible = false;
    this.group.add(this.pulseRing);
  }
  update(dt) {
    if (!this.isPlaying || !this.curve) return;
    const stepDt = Math.min(0.05, Math.max(0.001, dt));
    this.progress = Math.min(1, this.progress + stepDt / this.duration);
    const lp = this.data.landingPos;
    const isPortrait = this.camera.aspect < 0.95;
    if (this.progress < 0.52) {
      const t = this.progress / 0.52;
      const p = this.curve.getPointAt(t);
      this.mockShuttle.position.copy(p);
      this.mockShuttle.visible = true;
      this.impactMark.visible = false;
      if (this.pulseRing) this.pulseRing.visible = false;
      const sideOff = isPortrait ? 0.95 : 0.72;
      const camX = p.x + (p.x >= 0 ? sideOff : -sideOff);
      const camGoal = new THREE.Vector3(camX, Math.max(0.38, p.y + 0.42), p.z + (p.z >= 0 ? -1.05 : 1.05));
      this.camera.position.lerp(camGoal, Math.min(1, 9 * stepDt));
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, isPortrait ? 52 : 42, Math.min(1, 7 * stepDt));
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(p);
    } else {
      this.mockShuttle.visible = false;
      this.impactMark.visible = true;
      const tZoom = (this.progress - 0.52) / 0.48;
      if (this.pulseRing) {
        this.pulseRing.visible = true;
        const sc = 1.0 + Math.sin(tZoom * Math.PI * 4) * 0.25 + tZoom * 0.6;
        this.pulseRing.scale.setScalar(sc);
        this.pulseRing.material.opacity = Math.max(0.15, 0.9 * (1 - tZoom * 0.65));
      }
      const topY = isPortrait ? 1.15 : 0.62;
      const topCam = new THREE.Vector3(lp.x, topY, lp.z + 0.02);
      this.camera.position.lerp(topCam, Math.min(1, (0.14 + tZoom * 0.28) * 60 * stepDt));
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, isPortrait ? 46 : 36, Math.min(1, 7 * stepDt));
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(lp.x, 0, lp.z);
    }
    if (this.progress >= 1 && !this.phase3Started) {
      this.phase3Started = true;
      const b = document.getElementById('hawkeye-banner');
      const v = document.getElementById('he-verdict');
      const m = document.getElementById('he-mm');
      const en = getLang() === 'en';
      if (b && v && m) {
        v.textContent = this.data.isIn ? 'IN' : 'OUT';
        v.className = 'he-verdict ' + (this.data.isIn ? 'in' : 'out');
        const mm = (this.data.distanceToLineMM || 0).toFixed(1);
        m.textContent = en
          ? (this.data.isIn ? `IN COURT • ${mm} MM FROM LINE` : `OUT • ${mm} MM WIDE/LONG`)
          : (this.data.isIn ? `TRONG SÂN • CÁCH VẠCH ${mm} MM` : `NGOÀI SÂN • LỆCH VẠCH ${mm} MM`);
        b.style.display = 'block';
      }
      setTimeout(() => {
        if (b) b.style.display = 'none';
        this.clear();
        if (this.hiddenAthletes) this.hiddenAthletes.forEach(a => { a.root.visible = true; });
        this.isPlaying = false;
        if (this.onFinish) this.onFinish();
      }, 1750);
    }
  }
  clear() {
    while (this.group.children.length > 0) {
      const c = this.group.children[0];
      if (c.geometry) c.geometry.dispose();
      if (c.material) c.material.dispose();
      this.group.remove(c);
    }
  }
}

const TOURNAMENTS = [
  { name: 'Giải CLB Hà Nội', tier: 'SUPER 100', arenaIdx: 0, opp: 'Minh Anh', diff: 0, coins: 250, pts: 120, model: 'Athlete_Male_Blue' },
  { name: 'Vietnam Open S100', tier: 'SUPER 100', arenaIdx: 0, opp: 'Tuấn Kiệt', diff: 0, coins: 400, pts: 220, model: 'Athlete_Female_Gold' },
  { name: 'Thailand Masters S300', tier: 'SUPER 300', arenaIdx: 1, opp: 'Kunlavut S.', diff: 1, coins: 650, pts: 380, model: 'Athlete_Male_Blue' },
  { name: 'Malaysia Open S500', tier: 'SUPER 500', arenaIdx: 2, opp: 'Lee Zii K.', diff: 1, coins: 900, pts: 550, model: 'Athlete_Female_Teal' },
  { name: 'Denmark Open S750', tier: 'SUPER 750', arenaIdx: 3, opp: 'Anthony G.', diff: 2, coins: 1400, pts: 850, model: 'Athlete_Male_Blue' },
  { name: 'All England S1000', tier: 'SUPER 1000', arenaIdx: 4, opp: 'Viktor A.', diff: 2, coins: 2000, pts: 1200, model: 'Athlete_Female_Gold' },
  { name: 'BWF World Tour Finals', tier: 'WT FINALS', arenaIdx: 5, opp: 'Shi Yu Q.', diff: 3, coins: 3000, pts: 1800, model: 'Athlete_Male_Blue' },
  { name: 'Vô Địch Thế Giới', tier: 'WT FINALS', arenaIdx: 5, opp: 'Lin Dan Prime', diff: 3, coins: 5000, pts: 3000, model: 'Athlete_Female_Teal' }
];

// AUTHENTIC DARK-THEATER BWF TOURNAMENT ARENAS (High contrast so the snow-white shuttlecock ALWAYS pops!)
const ARENA_THEMES = [
  {
    id: 's100', label: 'SUPER 100 • VIETNAM OPEN', banner: 'BWF TOUR SUPER 100  •  VIETNAM OPEN  •  BADMINTON PRO',
    bgHex: 0x050a14, wallHex: 0x0b1526, courtTint: 0x9bd6be, crowdTint: 0x3b4860,
    ledBg: '#09182e', ledAccent: '#25e6a8', ledText: '#ffffff', keyInt: 1.55
  },
  {
    id: 's300', label: 'SUPER 300 • THAILAND MASTERS', banner: 'BWF WORLD TOUR SUPER 300  •  THAILAND MASTERS  •  HSBC',
    bgHex: 0x050918, wallHex: 0x0a1129, courtTint: 0x8fd2c8, crowdTint: 0x384266,
    ledBg: '#0c1230', ledAccent: '#38bdf8', ledText: '#ffd65a', keyInt: 1.55
  },
  {
    id: 's500', label: 'SUPER 500 • MALAYSIA MASTERS', banner: 'BWF WORLD TOUR SUPER 500  •  MALAYSIA OPEN  •  PRO TOUR',
    bgHex: 0x060812, wallHex: 0x0d1222, courtTint: 0x8cccae, crowdTint: 0x3d3f58,
    ledBg: '#1a0c18', ledAccent: '#f97316', ledText: '#ffffff', keyInt: 1.52
  },
  {
    id: 's750', label: 'SUPER 750 • DENMARK OPEN', banner: 'BWF WORLD TOUR SUPER 750  •  DENMARK OPEN  •  VICTOR',
    bgHex: 0x040711, wallHex: 0x081020, courtTint: 0x86c0d4, crowdTint: 0x323d59,
    ledBg: '#08182e', ledAccent: '#00d4ff', ledText: '#e6f9ff', keyInt: 1.50
  },
  {
    id: 's1000', label: 'SUPER 1000 • ALL ENGLAND', banner: 'YONEX ALL ENGLAND OPEN  •  BWF SUPER 1000  •  ARENA',
    bgHex: 0x070514, wallHex: 0x110c26, courtTint: 0x8dc9bc, crowdTint: 0x41385e,
    ledBg: '#190f36', ledAccent: '#ffd65a', ledText: '#ffffff', keyInt: 1.50
  },
  {
    id: 'finals', label: 'BWF WORLD TOUR FINALS', banner: 'HSBC BWF WORLD TOUR FINALS  •  CHAMPIONSHIP COURT',
    bgHex: 0x100409, wallHex: 0x1d0912, courtTint: 0x8ec6b2, crowdTint: 0x4d2f3c,
    ledBg: '#2b0914', ledAccent: '#ff3b4d', ledText: '#ffd65a', keyInt: 1.52
  }
];

const CUSTOM_FLAGS = ['🇻🇳', '🇯🇵', '🇮🇩', '🇩🇰', '🇲🇾', '🇰🇷', '🇨🇳', '🇹🇭', '🇺🇸'];
const CUSTOM_JERSEYS = [
  { name: 'Gốc', hex: null },
  { name: 'Đỏ VN', hex: '#d92626' },
  { name: 'Xanh Yonex', hex: '#1d6fe8' },
  { name: 'Vàng Gold', hex: '#e8a416' },
  { name: 'Ngọc Bích', hex: '#0d9488' },
  { name: 'Đen Carbon', hex: '#1e2430' },
  { name: 'Trắng Bạch Hổ', hex: '#e2e8f0' },
  { name: 'Tím Ryuga', hex: '#7c3aed' },
  { name: 'Cam Cháy', hex: '#ea580c' },
  { name: 'Hồng Neon', hex: '#db2777' }
];
const CUSTOM_SKINS = [
  { name: 'Mặc định', mul: [1.0, 1.0, 1.0] },
  { name: 'Sáng',     mul: [1.10, 1.08, 1.06] },
  { name: 'Châu Á',   mul: [1.02, 0.99, 0.94] },
  { name: 'Rám nắng', mul: [0.90, 0.84, 0.78] },
  { name: 'Nâu mật',  mul: [0.76, 0.68, 0.60] },
  { name: 'Nâu đậm',  mul: [0.58, 0.50, 0.44] }
];
const CUSTOM_BANDS = ['#d92626', '#0ea5e9', '#ffd65a', '#10b981', '#ffffff', '#111827', '#a855f7', '#f97316'];

const ATHLETE_KEYS = ['Athlete_Male_Red', 'Athlete_Male_Blue', 'Athlete_Female_Gold', 'Athlete_Female_Teal'];
const ATHLETE_NAMES = ['Nam Á (Đỏ)', 'Nam Pro (Xanh)', 'Nữ Tóc Búi', 'Nữ Tóc Ngọc'];

const Save = {
  get coins() { return +(localStorage.getItem('bp_coins') ?? 500); },
  set coins(v) { localStorage.setItem('bp_coins', Math.max(0, Math.round(v))); },
  get rankPts() { return +(localStorage.getItem('bp_rpts') ?? 0); },
  set rankPts(v) { localStorage.setItem('bp_rpts', Math.max(0, Math.round(v))); },
  get worldRank() { return Math.max(1, 150 - Math.floor(this.rankPts / 55)); },
  get unlockedTour() { return +(localStorage.getItem('bp_tour') ?? 0); },
  set unlockedTour(v) { localStorage.setItem('bp_tour', Math.min(TOURNAMENTS.length - 1, v)); },
  get athleteIdx() { return +(localStorage.getItem('bp_ath') ?? 0) % 4; },
  set athleteIdx(v) { localStorage.setItem('bp_ath', ((v % 4) + 4) % 4); },
  get racketTier() { return Math.min(RACKET_TIERS.length - 1, Math.max(0, +(localStorage.getItem('bp_rkt') ?? 0))); },
  set racketTier(v) { localStorage.setItem('bp_rkt', Math.min(RACKET_TIERS.length - 1, Math.max(0, v))); },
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
  },
  get customAthlete() {
    const def = {
      name: '', flag: '🇻🇳', baseIdx: this.athleteIdx, heightCm: 178, build: 1.0,
      jerseyHex: null, skinIdx: 0, headband: true, headbandHex: '#d92626',
      glasses: false, wristbands: false, armSleeve: false, kneeBrace: false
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
    return next;
  },
  get shoeTier() { return Math.min(SHOE_TIERS.length - 1, Math.max(0, +(localStorage.getItem('bp_shoe') ?? 0))); },
  set shoeTier(v) { localStorage.setItem('bp_shoe', Math.min(SHOE_TIERS.length - 1, Math.max(0, v))); },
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
  },
  MAX_STAT: 99,
  getStat(k) { return Math.min(99, Math.max(1, +(localStorage.getItem('bp_stat_' + k) ?? 1))); },
  setStat(k, v) { localStorage.setItem('bp_stat_' + k, Math.min(99, Math.max(1, Math.round(v)))); },
  upgradeCost(lvl) { return 80 + lvl * 25; },
  getAttributes() {
    const rt = RACKET_TIERS[this.racketTier] || RACKET_TIERS[0];
    const st = SHOE_TIERS[this.shoeTier] || SHOE_TIERS[0];
    const spN = (this.getStat('speed') - 1) / 98;
    const smN = (this.getStat('smash') - 1) / 98;
    const ntN = (this.getStat('net') - 1) / 98;
    const stN = (this.getStat('stamina') - 1) / 98;
    return {
      moveSpeed: 4.45 + spN * 1.95 + (st.speedBonus || 0) + (rt.speedBonus || 0),
      smashPower: 0.98 + smN * 0.44 + (rt.powerBonus || 0),
      netPrecision: 0.98 + ntN * 0.52 + (rt.precBonus || 0),
      staminaRecovery: 1.0 + (st.stamRecBonus || 0) + stN * 0.35 + (rt.stamRecBonus || 0),
      maxStamina: Math.round(100 + stN * 120 + (rt.staminaBonus || 0) + (st.staminaBonus || 0))
    };
  }
};

// ============================================================================
// HYBRID PURE BADMINTON AUDIO ENGINE (Zero-Latency Web Audio Synth + WAV + Whistle + Crowd!)
// ============================================================================
class SoundBank {
  constructor() {
    this.ctx = null;
    this.noiseBuffer = null;
    this.buffers = {};
    this.enabled = (localStorage.getItem('bp_sfx') ?? '1') === '1';
    this.volMaster = +(localStorage.getItem('bp_vol_master') ?? 100) / 100;
    this.volHit = +(localStorage.getItem('bp_vol_hit') ?? 100) / 100;
    this.volCourt = +(localStorage.getItem('bp_vol_court') ?? 85) / 100;
    this.volCrowd = +(localStorage.getItem('bp_vol_crowd') ?? 75) / 100;
    this.lastSqueak = 0;
  }
  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * 0.5);
      this.noiseBuffer = this.ctx.createBuffer(1, len, sr);
      const d = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } catch (e) { console.warn('Audio init deferred:', e); }
  }
  async loadAll() {
    const V = '?v=42';
    const files = {
      jumpsmash: 'assets/audio/sfx_jumpsmash.wav' + V,
      jumpsmash_2: 'assets/audio/sfx_jumpsmash_2.wav' + V,
      smash: 'assets/audio/sfx_smash.wav' + V,
      smash_2: 'assets/audio/sfx_smash_2.wav' + V,
      drive: 'assets/audio/sfx_drive.wav' + V,
      drive_2: 'assets/audio/sfx_drive_2.wav' + V,
      clear: 'assets/audio/sfx_clear.wav' + V,
      clear_2: 'assets/audio/sfx_clear_2.wav' + V,
      backhand: 'assets/audio/sfx_backhand.wav' + V,
      backhand_2: 'assets/audio/sfx_backhand_2.wav' + V,
      drop: 'assets/audio/sfx_drop.wav' + V,
      drop_2: 'assets/audio/sfx_drop_2.wav' + V,
      net: 'assets/audio/sfx_net_hit.wav' + V,
      squeak: 'assets/audio/sfx_shoe_squeak.wav' + V,
      cheer: 'assets/audio/sfx_crowd_cheer.wav' + V,
      win: 'assets/audio/sfx_point_win.wav' + V,
      lose: 'assets/audio/sfx_point_lose.wav' + V,
      click: 'assets/audio/sfx_ui_click.wav' + V
    };
    this.lastVariant = {};
    this.init();
    if (!this.ctx) return;
    try {
      await Promise.all(Object.entries(files).map(async ([k, url]) => {
        const res = await fetch(url);
        if (!res.ok) return;
        const arr = await res.arrayBuffer();
        this.buffers[k] = await this.ctx.decodeAudioData(arr);
      }));
    } catch (e) { console.warn('Audio deferred:', e); }
  }
  play(key, vol = 0.78, rate = 1.0, pan = 0, channel = 'hit', lowpassHz = 0) {
    if (!this.enabled || !this.ctx || !this.buffers[key]) return;
    const chMul = channel === 'court' ? this.volCourt : (channel === 'crowd' ? this.volCrowd : (channel === 'ui' ? 0.85 : this.volHit));
    const finalVol = vol * this.volMaster * chMul;
    if (finalVol <= 0.004) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffers[key];
    src.playbackRate.value = rate;
    const gain = this.ctx.createGain();
    gain.gain.value = finalVol;
    let node = src;
    if (lowpassHz > 0 && this.ctx.createBiquadFilter) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = lowpassHz;
      node.connect(lp);
      node = lp;
    }
    node.connect(gain);
    if (this.ctx.createStereoPanner) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = THREE.MathUtils.clamp(pan, -0.75, 0.75);
      gain.connect(panner).connect(this.ctx.destination);
    } else {
      gain.connect(this.ctx.destination);
    }
    src.start();
  }
  playRacketWhoosh(speedFactor = 1.0, isMenuDemo = false) {
    if (!this.enabled || isMenuDemo) return;
    if (!this.ctx) this.init();
    if (!this.ctx || !this.noiseBuffer) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const now = this.ctx.currentTime;
    const dur = 0.13;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(320, now);
    flt.frequency.exponentialRampToValueAtTime(920 * speedFactor, now + dur * 0.55);
    flt.frequency.exponentialRampToValueAtTime(260, now + dur);
    flt.Q.setValueAtTime(2.0, now);
    const g = this.ctx.createGain();
    const finalVol = 0.14 * speedFactor * this.volMaster * this.volHit;
    if (finalVol <= 0.004) return;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(finalVol, now + dur * 0.5);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(flt).connect(g).connect(this.ctx.destination);
    src.start(now); src.stop(now + dur + 0.01);
  }
  playSynthRacketHit(shot, powerRatio = 0.72, pan = 0, demoMul = 1.0) {
    if (!this.enabled) return;
    if (!this.ctx) this.init();
    if (!this.ctx || !this.noiseBuffer) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const now = this.ctx.currentTime;
    let baseFreq = 260, punchGain = 0.42, snapGain = 0.34, decay = 0.09, fltFreq = 2400;
    if (shot === 'JumpSmash') { baseFreq = 380 + powerRatio * 100; punchGain = 0.62; snapGain = 0.56; decay = 0.15; fltFreq = 4400; }
    else if (shot === 'Smash') { baseFreq = 330 + powerRatio * 85; punchGain = 0.56; snapGain = 0.48; decay = 0.12; fltFreq = 3600; }
    else if (shot === 'Drive' || shot === 'AttackClear') { baseFreq = 290 + powerRatio * 60; punchGain = 0.45; snapGain = 0.36; decay = 0.075; fltFreq = 2800; }
    else if (shot === 'Drop' || shot === 'NetShot' || shot === 'ServeShort') { baseFreq = 185 + powerRatio * 35; punchGain = 0.25; snapGain = 0.14; decay = 0.055; fltFreq = 1250; }
    else if (shot === 'NetClip') { baseFreq = 140; punchGain = 0.22; snapGain = 0.26; decay = 0.04; fltFreq = 900; }
    const rnd = 0.96 + Math.random() * 0.08;
    baseFreq *= rnd;

    const dest = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    if (dest) { dest.pan.value = THREE.MathUtils.clamp(pan, -0.7, 0.7); dest.connect(this.ctx.destination); }
    const out = dest || this.ctx.destination;

    const osc = this.ctx.createOscillator();
    const og = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq * 2.2, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.45, now + 0.035);
    og.gain.setValueAtTime(0.001, now);
    og.gain.linearRampToValueAtTime(punchGain * demoMul, now + 0.003);
    og.gain.exponentialRampToValueAtTime(0.001, now + decay);
    osc.connect(og).connect(out);
    osc.start(now); osc.stop(now + decay + 0.01);

    const nSrc = this.ctx.createBufferSource();
    nSrc.buffer = this.noiseBuffer;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(fltFreq * rnd, now);
    flt.Q.setValueAtTime(1.4, now);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.001, now);
    ng.gain.linearRampToValueAtTime(snapGain * demoMul, now + 0.002);
    ng.gain.exponentialRampToValueAtTime(0.001, now + decay * 1.15);
    nSrc.connect(flt).connect(ng).connect(out);
    nSrc.start(now); nSrc.stop(now + decay * 1.2);
  }
  playHit(shot, isBackhand = false, worldX = 0, sweetSpot = 1.0, isMenuDemo = false, worldZ = 0) {
    const pan = THREE.MathUtils.clamp(-worldX / 3.8, -0.65, 0.65);
    const farSide = worldZ > 0.6;
    const distMul = farSide ? 0.84 : 1.0;
    const lpHz = farSide ? 6800 : 0;
    const demoMul = isMenuDemo ? 0.30 : 1.0;
    const pitchBase = 0.96 + sweetSpot * 0.08 + (Math.random() - 0.5) * 0.05;
    let base = 'clear', vol = 0.82;
    if (shot === 'JumpSmash') { base = 'jumpsmash'; vol = 0.96; }
    else if (shot === 'Smash') { base = isBackhand ? 'backhand' : 'smash'; vol = 0.90; }
    else if (shot === 'Drive' || shot === 'AttackClear') { base = isBackhand ? 'backhand' : 'drive'; vol = 0.84; }
    else if (shot === 'Drop' || shot === 'NetShot' || shot === 'ServeShort') { base = 'drop'; vol = 0.62; }
    else if (isBackhand) { base = 'backhand'; vol = 0.80; }
    const alt = base + '_2';
    let key = base;
    if (this.buffers[alt]) {
      const prev = this.lastVariant ? this.lastVariant[base] : 0;
      key = prev === 1 ? alt : base;
      if (this.lastVariant) this.lastVariant[base] = key === base ? 1 : 2;
    }
    if (this.buffers[key]) {
      // Pure real recorded YouTube indoor badminton hit (multi-variation + 3D court depth filter)
      this.play(key, vol * demoMul * distMul, pitchBase, pan, 'hit', lpHz);
    } else {
      this.playSynthRacketHit(shot, sweetSpot, pan, demoMul * distMul * this.volMaster * this.volHit);
    }
  }
  playRefereeWhistle(type = 'FAULT') {
    if (!this.enabled) return;
    if (!this.ctx) this.init();
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const now = this.ctx.currentTime;
    const dur = type === 'MATCH_END' ? 0.82 : 0.34;
    const carrier = this.ctx.createOscillator();
    carrier.type = 'sine';
    carrier.frequency.setValueAtTime(2750, now);
    carrier.frequency.exponentialRampToValueAtTime(2920, now + 0.04);
    if (type === 'MATCH_END') {
      carrier.frequency.setValueAtTime(2920, now + dur - 0.15);
      carrier.frequency.exponentialRampToValueAtTime(2650, now + dur);
    }
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(38, now);
    lfoGain.gain.setValueAtTime(85, now);
    lfo.connect(lfoGain).connect(carrier.frequency);
    const g = this.ctx.createGain();
    const wVol = 0.24 * this.volMaster * this.volCourt;
    if (wVol <= 0.004) return;
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(wVol, now + 0.02);
    g.gain.setValueAtTime(wVol, now + dur - 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    carrier.connect(g).connect(this.ctx.destination);
    carrier.start(now); lfo.start(now);
    carrier.stop(now + dur + 0.02); lfo.stop(now + dur + 0.02);
  }
  playCrowdApplause(intensity = 'POINT') {
    if (!this.enabled) return;
    if (!this.ctx) this.init();
    if (!this.ctx || !this.noiseBuffer) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const now = this.ctx.currentTime;
    const totalDur = intensity === 'BIG_POINT' ? 2.4 : 1.3;
    const clapCount = intensity === 'BIG_POINT' ? 38 : 18;
    const roar = this.ctx.createBufferSource();
    roar.buffer = this.noiseBuffer; roar.loop = true;
    const rFlt = this.ctx.createBiquadFilter();
    rFlt.type = 'bandpass'; rFlt.frequency.setValueAtTime(650, now); rFlt.Q.setValueAtTime(0.7, now);
    const rGain = this.ctx.createGain();
    const cMul = this.volMaster * this.volCrowd;
    if (cMul <= 0.004) return;
    rGain.gain.setValueAtTime(0.001, now);
    rGain.gain.linearRampToValueAtTime((intensity === 'BIG_POINT' ? 0.24 : 0.13) * cMul, now + 0.22);
    rGain.gain.exponentialRampToValueAtTime(0.001, now + totalDur);
    roar.connect(rFlt).connect(rGain).connect(this.ctx.destination);
    roar.start(now); roar.stop(now + totalDur);
    for (let i = 0; i < clapCount; i++) {
      const delay = Math.pow(Math.random(), 1.3) * (totalDur * 0.72);
      const t0 = now + delay;
      const len = 0.032 + Math.random() * 0.022;
      const cSrc = this.ctx.createBufferSource();
      cSrc.buffer = this.noiseBuffer;
      const cFlt = this.ctx.createBiquadFilter();
      cFlt.type = 'bandpass'; cFlt.frequency.setValueAtTime(900 + Math.random() * 1300, t0); cFlt.Q.setValueAtTime(1.8, t0);
      const cGain = this.ctx.createGain();
      const v = (0.06 + Math.random() * 0.09) * (1 - delay / totalDur) * cMul;
      cGain.gain.setValueAtTime(0.001, t0);
      cGain.gain.linearRampToValueAtTime(v, t0 + 0.004);
      cGain.gain.exponentialRampToValueAtTime(0.001, t0 + len);
      cSrc.connect(cFlt).connect(cGain).connect(this.ctx.destination);
      cSrc.start(t0); cSrc.stop(t0 + len + 0.01);
    }
  }
  playSqueak(worldX = 0, isMenuDemo = false) {
    const now = performance.now();
    if (now - this.lastSqueak < 380) return;
    this.lastSqueak = now;
    const pan = THREE.MathUtils.clamp(-worldX / 3.8, -0.6, 0.6);
    this.play('squeak', isMenuDemo ? 0.10 : 0.28, 0.92 + Math.random() * 0.16, pan, 'court');
  }
}

// ============================================================================
// CAMERA-FACING BILLBOARD SHUTTLE TRAIL + DUAL-RING ADDITIVE SHOCKWAVE + BLOB SHADOWS
// ============================================================================
function createSoftBlobShadow(radius = 0.42) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,0.48)');
  g.addColorStop(0.65, 'rgba(0,0,0,0.18)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
  const m = new THREE.Mesh(geo, mat);
  m.position.y = 0.006;
  return m;
}

class FeatherBurstFX {
  constructor(scene) {
    this.scene = scene;
    this.geo = new THREE.PlaneGeometry(0.022, 0.072);
    this.feathers = [];
  }
  spawn(pos, dir, count = 3) {
    for (let i = 0; i < count; i++) {
      if (this.feathers.length > 48) {
        const old = this.feathers.shift();
        this.scene.remove(old.mesh);
        old.mat.dispose();
      }
      const mat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide, transparent: true, opacity: 0.95 });
      const mesh = new THREE.Mesh(this.geo, mat);
      mesh.position.copy(pos);
      mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      this.scene.add(mesh);
      const speed = 1.6 + Math.random() * 2.2;
      this.feathers.push({
        mesh, mat,
        vel: new THREE.Vector3(
          dir.x * 0.15 + (Math.random() - 0.5) * speed,
          0.6 + Math.random() * 1.4,
          dir.z * 0.15 + (Math.random() - 0.5) * speed
        ),
        age: 0, life: 2.2 + Math.random() * 1.0,
        spin: new THREE.Vector3((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9),
        phase: Math.random() * 6.28
      });
    }
  }
  update(rawDt) {
    for (let i = this.feathers.length - 1; i >= 0; i--) {
      const f = this.feathers[i];
      f.age += rawDt;
      if (f.age >= f.life) {
        this.scene.remove(f.mesh);
        f.mat.dispose();
        this.feathers.splice(i, 1);
        continue;
      }
      if (f.mesh.position.y > 0.018) {
        // High air drag + soft flutter tumble like real goose feather debris!
        f.vel.multiplyScalar(Math.max(0, 1 - 4.2 * rawDt));
        f.vel.y -= 1.35 * rawDt;
        f.vel.x += Math.sin(f.age * 7 + f.phase) * 0.65 * rawDt;
        f.mesh.position.addScaledVector(f.vel, rawDt);
        if (f.mesh.position.y < 0.018) f.mesh.position.y = 0.018;
        f.mesh.rotation.x += f.spin.x * rawDt;
        f.mesh.rotation.y += f.spin.y * rawDt;
        f.mesh.rotation.z += f.spin.z * rawDt;
      }
      if (f.age > f.life - 0.7) {
        f.mat.opacity = Math.max(0, (f.life - f.age) / 0.7);
      }
    }
  }
}

class SmashShockwaveEffect {
  constructor(scene) {
    this.scene = scene;
    this.waves = [];
  }
  spawn() {
    // Removed colored arcade rings — pure realistic shuttle motion blur only!
  }
  update() {}
}

class ShuttleTrailRenderer {
  constructor(scene) {
    this.maxBuf = 24;
    this.maxPoints = 0;
    this.baseWidth = 0.028;
    this.points = [];
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(this.maxBuf * 6 * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.material = new THREE.MeshBasicMaterial({
      color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.34, depthWrite: false
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.geometry.setDrawRange(0, 0);
    scene.add(this.mesh);
    this._dir = new THREE.Vector3();
    this._toCam = new THREE.Vector3();
    this._side = new THREE.Vector3();
    this._cL = new THREE.Vector3(); this._cR = new THREE.Vector3();
    this._nL = new THREE.Vector3(); this._nR = new THREE.Vector3();
  }
  setShotStyle(shotType) {
    // Pure realistic colorless white air-whoosh ONLY (no red/yellow/orange/cyan arcade outlines!)
    this.material.color.setHex(0xffffff);
    if (shotType === 'JumpSmash' || shotType === 'Smash') {
      this.material.opacity = shotType === 'JumpSmash' ? 0.44 : 0.34;
      this.baseWidth = shotType === 'JumpSmash' ? 0.042 : 0.034;
      this.maxPoints = shotType === 'JumpSmash' ? 20 : 16;
    } else if (shotType === 'Drive' || shotType === 'AttackClear') {
      this.material.opacity = 0.22;
      this.baseWidth = 0.024;
      this.maxPoints = 12;
    } else if (shotType === 'Clear' || shotType === 'Lift' || shotType === 'ServeHigh' || shotType === 'ServeFlick') {
      this.material.opacity = 0.14;
      this.baseWidth = 0.018;
      this.maxPoints = 9;
    } else {
      // Soft drops / net shots / short serves: zero trail, pure shuttlecock flight!
      this.material.opacity = 0.0;
      this.baseWidth = 0.0;
      this.maxPoints = 0;
    }
  }
  update(shuttlePos, cameraPos, isMoving) {
    if (!isMoving || this.maxPoints < 2) { this.clear(); return; }
    this.points.unshift(shuttlePos.clone());
    if (this.points.length > this.maxPoints) this.points.pop();
    const n = this.points.length;
    if (n < 2) { this.mesh.geometry.setDrawRange(0, 0); return; }
    const posAttr = this.mesh.geometry.attributes.position;
    const arr = posAttr.array;
    let vi = 0;
    const segs = Math.min(n - 1, this.maxBuf);
    for (let i = 0; i < segs; i++) {
      const curr = this.points[i], next = this.points[i + 1];
      this._dir.subVectors(next, curr).normalize();
      this._toCam.subVectors(cameraPos, curr).normalize();
      this._side.crossVectors(this._dir, this._toCam).normalize();
      if (this._side.lengthSq() < 0.01) this._side.set(1, 0, 0);
      // Razor-sharp quadratic needle taper for sleek pure-white air-whoosh feel
      const wC = this.baseWidth * Math.pow(1 - i / n, 1.75);
      const wN = this.baseWidth * Math.pow(1 - (i + 1) / n, 1.75);
      this._cL.copy(curr).addScaledVector(this._side, wC);
      this._cR.copy(curr).addScaledVector(this._side, -wC);
      this._nL.copy(next).addScaledVector(this._side, wN);
      this._nR.copy(next).addScaledVector(this._side, -wN);
      arr[vi++] = this._cL.x; arr[vi++] = this._cL.y; arr[vi++] = this._cL.z;
      arr[vi++] = this._cR.x; arr[vi++] = this._cR.y; arr[vi++] = this._cR.z;
      arr[vi++] = this._nL.x; arr[vi++] = this._nL.y; arr[vi++] = this._nL.z;
      arr[vi++] = this._cR.x; arr[vi++] = this._cR.y; arr[vi++] = this._cR.z;
      arr[vi++] = this._nR.x; arr[vi++] = this._nR.y; arr[vi++] = this._nR.z;
      arr[vi++] = this._nL.x; arr[vi++] = this._nL.y; arr[vi++] = this._nL.z;
    }
    posAttr.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, vi / 3);
  }
  clear() {
    this.points.length = 0;
    this.mesh.geometry.setDrawRange(0, 0);
  }
}

// 2-Phase Badminton Swing Timing Profiles (Explosive wind-up -> Smooth Follow-Through!)
const SWING_TIMING = {
  Drive:       { clipImpactRatio: 0.32, desiredImpactTime: 0.10, followThrough: 1.35 },
  Drop:        { clipImpactRatio: 0.34, desiredImpactTime: 0.14, followThrough: 1.15 },
  NetShot:     { clipImpactRatio: 0.32, desiredImpactTime: 0.13, followThrough: 1.15 },
  Clear:       { clipImpactRatio: 0.38, desiredImpactTime: 0.17, followThrough: 1.20 },
  AttackClear: { clipImpactRatio: 0.36, desiredImpactTime: 0.15, followThrough: 1.25 },
  Lift:        { clipImpactRatio: 0.38, desiredImpactTime: 0.15, followThrough: 1.20 },
  Smash:       { clipImpactRatio: 0.36, desiredImpactTime: 0.15, followThrough: 1.30 },
  JumpSmash:   { clipImpactRatio: 0.44, desiredImpactTime: 0.21, followThrough: 1.20 },
  DiveRescue:  { clipImpactRatio: 0.30, desiredImpactTime: 0.13, followThrough: 1.15 }
};

// 4-Tier Responsive Human-Like BWF AI Profiles (zero frozen statues, crisp close-range tracking!)
const AI_PROFILES = [
  { name: 'CÂU LẠC BỘ',   moveSpeed: 4.55, reaction: 0.19, aiHitRadius: 0.94, predictionError: 0.34, gripFactor: 6.2,  recovery: 0.56, iq: 0.35, margin: 0.44, unforcedErr: 0.08, jumpSmash: 0.20, smashPower: 0.90, netPrec: 0.96, stamRec: 1.00, maxStam: 100 },
  { name: 'QUỐC GIA',     moveSpeed: 5.30, reaction: 0.14, aiHitRadius: 1.06, predictionError: 0.18, gripFactor: 9.0,  recovery: 0.78, iq: 0.65, margin: 0.28, unforcedErr: 0.04, jumpSmash: 0.50, smashPower: 1.02, netPrec: 1.06, stamRec: 1.08, maxStam: 112 },
  { name: 'TOP 10 TG',    moveSpeed: 5.85, reaction: 0.10, aiHitRadius: 1.16, predictionError: 0.09, gripFactor: 12.0, recovery: 0.92, iq: 0.87, margin: 0.16, unforcedErr: 0.02, jumpSmash: 0.75, smashPower: 1.13, netPrec: 1.18, stamRec: 1.16, maxStam: 124 },
  { name: 'HUYỀN THOẠI',  moveSpeed: 6.30, reaction: 0.07, aiHitRadius: 1.24, predictionError: 0.04, gripFactor: 15.0, recovery: 1.00, iq: 0.97, margin: 0.10, unforcedErr: 0.01, jumpSmash: 0.90, smashPower: 1.22, netPrec: 1.26, stamRec: 1.24, maxStam: 136 }
];

// Online multiplayer physics and synchronization constants
const NET_PHYSICS_DT = 1 / 60;
const NET_MAX_SUBSTEPS = 4;
const NET_HISTORY_MS = 420;
const NET_MAX_REWIND_MS = 260;
const NET_MAX_SHOT_AGE_MS = 650;
const NET_INPUT_TIMEOUT_MS = 480;
const NET_INTERP_DELAY_P2P_MS = 50;
const NET_INTERP_DELAY_HIGH_P2P_MS = 75;
const NET_INTERP_DELAY_CLOUD_MS = 95;
const NET_REMOTE_MAX_EXTRAP_MS = 60;
const NET_SHUTTLE_SNAP_ERR = 0.95;
const NET_SHUTTLE_SOFT_ERR = 0.16;
const NET_VISUAL_DECAY_RATE = 16;
const NET_REMOTE_MAX_BUF = 24;
const NET_REMOTE_BUF_MAX_AGE_MS = 700;
const NET_SHUTTLE_MAX_EXTRAP_SEC = 0.24;
const NET_REMOTE_POS_REPORT_TOLERANCE = 1.35;
const NET_ONLINE_PLAYER_STATS = {
  moveSpeed: 5.65,
  smashPower: 1.08,
  netPrecision: 1.08,
  staminaRecovery: 1.10,
  maxStamina: 115
};

// ============================================================================
// AERODYNAMIC SHUTTLECOCK & BALLISTIC SOLVER
// ============================================================================
function stepShuttle(p, v, dt, dragC) {
  const spd = Math.hypot(v.x, v.y, v.z);
  // Semi-implicit drag integration: unconditionally stable even at real 500-565 km/h (155+ m/s) smashes!
  const df = 1 / (1 + dragC * spd * dt);
  v.x *= df;
  v.y = (v.y - GRAVITY * dt) * df;
  v.z *= df;
  p.x += v.x * dt;
  p.y += v.y * dt;
  p.z += v.z * dt;
}

function simulateLanding(startPos, startVel, vt) {
  const p = { x: startPos.x, y: startPos.y, z: startPos.z };
  const v = { x: startVel.x, y: startVel.y, z: startVel.z };
  const initSpd = Math.hypot(v.x, v.y, v.z);
  // Adaptive step size: fine 5ms steps for blistering 400+ km/h smashes, lighter 14ms steps for clears/drops (saves ~90% mobile CPU!)
  const dt = initSpd > 42 ? 0.005 : 0.014;
  const maxSteps = initSpd > 42 ? 420 : 320;
  const dragC = GRAVITY / (vt * vt);
  let t = 0;
  let netClearY = -99;
  for (let i = 0; i < maxSteps; i++) {
    const pz = p.z, py = p.y;
    stepShuttle(p, v, dt, dragC);
    t += dt;
    if ((p.z <= 0 && pz >= 0) || (p.z >= 0 && pz <= 0)) {
      const alpha = Math.abs(p.z) / (Math.abs(p.z) + Math.abs(pz) + 1e-6);
      netClearY = py + (p.y - py) * alpha;
    }
    if (p.y <= 0.025) {
      p.y = 0.025;
      return { pos: p, time: t, netClearY };
    }
  }
  return { pos: p, time: t, netClearY };
}

// DISTINCT PEAK-HEIGHT TRAJECTORY SOLVER (Clear = soaring 5.0m drop; Smash = laser downward vy < 0; Drop = net-skim 1.65m; Drive = flat!)
function solveShotVelocity(startPos, targetPos, shotType, vt, powerMult = 1.0) {
  const dx = targetPos.x - startPos.x;
  const dz = targetPos.z - startPos.z;
  const dist = Math.max(0.45, Math.hypot(dx, dz));
  const dirX = dx / dist;
  const dirZ = dz / dist;
  const netH = COURT.getNetHeight((startPos.x + targetPos.x) * 0.5);

  // 1. SMASH / JUMP_SMASH: TRUE real-world speed strictly gated by RPG stats + Racket tier + Sweet-Spot!
  //    Starter/Tour sweet-spot ≈ 315-362 km/h | Pro + high stats ≈ 400-440 | Legend/Mythic + maxed ≈ 480-565 km/h
  if (shotType === 'JumpSmash' || shotType === 'Smash') {
    const isJS = (shotType === 'JumpSmash');
    const pNorm = THREE.MathUtils.clamp(powerMult, 0.75, 2.75);
    const baseKmh = isJS ? 256 : 228;
    const gainKmh = isJS ? 114 : 96;
    const exitKmh = THREE.MathUtils.clamp(baseKmh + Math.pow(Math.max(0, pNorm - 0.50), 1.18) * gainKmh, 220, 565);
    const speed = exitKmh / 3.6;
    let lo = -0.62, hi = 0.24;
    let bestVel = new THREE.Vector3();
    let bestInfo = null;
    for (let it = 0; it < 14; it++) {
      const sl = (lo + hi) * 0.5;
      const mag = Math.hypot(1, sl);
      bestVel.set(dirX * (speed / mag), (sl * speed) / mag, dirZ * (speed / mag));
      bestInfo = simulateLanding(startPos, bestVel, vt);
      const achieved = (bestInfo.pos.x - startPos.x) * dirX + (bestInfo.pos.z - startPos.z) * dirZ;
      if (achieved < dist) lo = sl; else hi = sl;
    }
    // Guarantee clean net-tape clearance at full laser speed without ballooning into a Clear!
    if (bestInfo && bestInfo.netClearY > -10 && bestInfo.netClearY < netH + 0.05) {
      let aLo = Math.atan2(bestVel.y, Math.hypot(bestVel.x, bestVel.z));
      let aHi = 0.26;
      for (let it = 0; it < 10; it++) {
        const ang = (aLo + aHi) * 0.5;
        bestVel.set(dirX * speed * Math.cos(ang), speed * Math.sin(ang), dirZ * speed * Math.cos(ang));
        const chk = simulateLanding(startPos, bestVel, vt);
        if (chk.netClearY < netH + 0.06) aLo = ang; else aHi = ang;
      }
    }
    return bestVel;
  }

  // 2. DISTINCT PEAK-HEIGHT ANALYTICAL SEED + EXACT DRAG REFINEMENT FOR ALL OTHER STROKES
  let peakY, minS, maxS, elevSeed;
  switch (shotType) {
    case 'Drop':
      peakY = Math.max(startPos.y + 0.06, 1.66); // razor-low net skimmer (~11cm over 1.55m net!)
      elevSeed = startPos.y > 1.9 ? 2.5 : 14.0;
      minS = 8; maxS = 34; break;
    case 'NetShot':
      peakY = Math.max(startPos.y + 0.05, 1.66); // ultra-tight hairpin (~11cm over net!)
      elevSeed = 40; minS = 5.5; maxS = 24; break;
    case 'ServeShort':
      peakY = 1.64; elevSeed = 22; minS = 9; maxS = 26; break;
    case 'Drive':
      peakY = Math.max(startPos.y + 0.04, 1.72); // blistering flat drive!
      elevSeed = startPos.y > 1.65 ? 2.0 : 8.0;
      minS = 28; maxS = 75 * powerMult; break;
    case 'AttackClear':
      peakY = 3.35; // fast punching offensive clear
      elevSeed = 26; minS = 24; maxS = 72 * powerMult; break;
    case 'ServeFlick':
      peakY = 3.85; elevSeed = 34; minS = 20; maxS = 54; break;
    case 'Lift':
      peakY = 4.45; elevSeed = 44; minS = 18; maxS = 65; break;
    case 'ServeHigh':
      peakY = 5.65; elevSeed = 46; minS = 22; maxS = 68; break;
    default: // Clear: high soaring 5.5-5.9m arc -> aerodynamic drag drops it vertically near back baseline!
      peakY = 5.60; elevSeed = 36; minS = 20; maxS = 75 * powerMult; break;
  }

  let elevDeg = elevSeed;
  const margin = (shotType === 'NetShot' || shotType === 'ServeShort' || shotType === 'Drop') ? 0.03 : 0.08;
  for (let aTry = 0; aTry < 7; aTry++) {
    const rad = elevDeg * Math.PI / 180;
    const ux = dirX * Math.cos(rad);
    const uy = Math.sin(rad);
    const uz = dirZ * Math.cos(rad);
    let lo = minS, hi = maxS, bestS = (lo + hi) * 0.5, bestClearY = 0;
    for (let it = 0; it < 14; it++) {
      const mid = (lo + hi) * 0.5;
      const sim = simulateLanding(startPos, { x: ux * mid, y: uy * mid, z: uz * mid }, vt);
      const achieved = (sim.pos.x - startPos.x) * dirX + (sim.pos.z - startPos.z) * dirZ;
      bestS = mid; bestClearY = sim.netClearY;
      if (achieved < dist) lo = mid; else hi = mid;
    }
    if (bestClearY >= netH + margin || bestClearY < -10) {
      return new THREE.Vector3(ux * bestS, uy * bestS, uz * bestS);
    }
    elevDeg += (shotType === 'Drive') ? 2.5 : 4.2;
  }
  const rad = elevDeg * Math.PI / 180;
  const spd = (minS + maxS) * 0.55;
  return new THREE.Vector3(dirX * Math.cos(rad) * spd, Math.sin(rad) * spd, dirZ * Math.cos(rad) * spd);
}

// ============================================================================
// ATHLETE ACTOR (With In-Place Root-Motion Lock — ZERO Teleport!)
// ============================================================================
class AthleteActor {
  constructor(gltfAsset, racketTemplate, teamSide, isHuman, attrs) {
    this.teamSide = teamSide;
    this.isHuman = isHuman;
    this.attrs = attrs;
    this.stamina = attrs.maxStamina;
    this.isDoublesPartner = false;

    this.root = SkeletonUtils.clone(gltfAsset.scene);
    this.morphMeshes = [];
    this.root.traverse(o => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        if (o.material) {
          // Matte natural skin/fabric shading (roughness ~0.72 = Unity smoothness 0.28, zero waxy plastic look!)
          o.material.metalness = 0.0;
          o.material.roughness = Math.max(0.70, o.material.roughness ?? 0.72);
        }
        if (o.morphTargetDictionary && o.morphTargetInfluences) {
          this.morphMeshes.push(o);
        }
      }
    });

    // Soft radial Blob Shadow directly under feet (fast 60 FPS grounding even on mobile without shadow maps!)
    this.blobShadow = createSoftBlobShadow(0.46);
    this.root.add(this.blobShadow);

    let rightHand = null;
    let headBone = null;
    this.headBone = null;
    this.rightArmBone = null;
    this.rightForeArmBone = null;
    this.rightHandBone = null;
    this.leftHandBone = null;
    this.spine1Bone = null;
    this.fingerBones = [];
    this.thumbBones = [];
    this.leftFingerBones = [];
    this.leftThumbBones = [];
    this.leftPinchNode = null;
    this.isHoldingServeShuttle = false;
    // Wolf3D rig: 4 phalanx bones per finger (1..4), palm faces local +Z, so +X rotation curls fingers INTO the palm.
    const FINGER_RE = /^RightHand(Index|Middle|Ring|Pinky)[1234]$/;
    const LFINGER_RE = /^LeftHand(Index|Middle|Ring|Pinky)[1234]$/;
    const THUMB_RE = /^RightHandThumb[123]$/;
    const LTHUMB_RE = /^LeftHandThumb[123]$/;
    // Curl angles (deg) per finger & segment: Index braces the handle (looser), Pinky wraps tightest.
    const CURL = {
      Index:  [30, 42, 26, 16],
      Middle: [55, 70, 45, 26],
      Ring:   [62, 75, 48, 28],
      Pinky:  [68, 80, 50, 30]
    };
    const curlQ = (deg) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(deg));
    this.root.traverse(b => {
      if (!b.isBone) return;
      if (b.name === 'RightArm') this.rightArmBone = b;
      else if (b.name === 'RightForeArm') this.rightForeArmBone = b;
      else if (b.name === 'RightHand') { rightHand = b; this.rightHandBone = b; }
      else if (b.name === 'LeftHand') {
        this.leftHandBone = b;
        // Exact Left Thumb-Index pinch fingertip point (NOT the wrist joint!)
        this.leftPinchNode = new THREE.Object3D();
        this.leftPinchNode.name = 'LeftServePinchNode';
        this.leftPinchNode.position.set(-2.6, 13.0, 3.8);
        b.add(this.leftPinchNode);
      }
      else if (b.name === 'RightLeg') this.rightLegBone = b;
      else if (b.name === 'Spine1') this.spine1Bone = b;
      else if (b.name === 'Head') {
        headBone = b;
        this.headBone = b;
        this.headRestQ = b.quaternion.clone();
        this.headYaw = 0;
        this.headPitch = 0;
        this._qHead = new THREE.Quaternion();
        this._eHead = new THREE.Euler(0, 0, 0, 'YXZ');
      }
      else if (FINGER_RE.test(b.name)) {
        const m = b.name.match(FINGER_RE);
        const seg = +b.name.slice(-1) - 1;
        b.userData.restQ = b.quaternion.clone();
        b.userData.gripQ = b.quaternion.clone().multiply(curlQ(CURL[m[1]][seg]));
        this.fingerBones.push(b);
      } else if (THUMB_RE.test(b.name)) {
        const seg = +b.name.slice(-1);
        b.userData.restQ = b.quaternion.clone();
        // Thumb wraps cleanly inward around +X (no sticking straight out sideways!).
        b.userData.gripQ = b.quaternion.clone().multiply(curlQ(seg === 1 ? 36 : (seg === 2 ? 48 : 32)));
        this.thumbBones.push(b);
      } else if (LFINGER_RE.test(b.name)) {
        const seg = +b.name.slice(-1) - 1;
        b.userData.gripQ = b.quaternion.clone().multiply(curlQ([22, 32, 22, 12][seg]));
        // Pinch pose for Left Index finger while holding serve shuttlecock by the feather rim!
        b.userData.pinchQ = b.name.includes('Index')
          ? b.quaternion.clone().multiply(curlQ([46, 58, 40, 22][seg]))
          : b.quaternion.clone().multiply(curlQ([18, 26, 16, 10][seg]));
        this.leftFingerBones.push(b);
      } else if (LTHUMB_RE.test(b.name)) {
        const seg = +b.name.slice(-1);
        b.userData.restQ = b.quaternion.clone();
        b.userData.pinchQ = b.quaternion.clone().multiply(curlQ(seg === 1 ? 36 : (seg === 2 ? 44 : 28)));
        this.leftThumbBones.push(b);
      }
    });

    // Pro BWF Athlete Headband + Sport Visor/Eyewear + Wristbands + Compression Sleeve + Knee Brace!
    this.headbandGroup = null;
    this.headbandMat = null;
    this.glassesGroup = null;
    this.wristbandMeshes = [];
    this.armSleeveMesh = null;
    this.kneeBraceMesh = null;
    if (headBone) {
      const hbGrp = new THREE.Group();
      const bandColor = teamSide < 0 ? 0xd92626 : 0x0ea5e9;
      const bandGeo = new THREE.TorusGeometry(9.6, 1.55, 8, 22);
      const bandMat = new THREE.MeshStandardMaterial({ color: bandColor, roughness: 0.85, metalness: 0.0 });
      const headband = new THREE.Mesh(bandGeo, bandMat);
      headband.name = 'ProHeadband';
      headband.position.set(0, 11.2, 0.8);
      headband.rotation.x = Math.PI / 2 - 0.14;
      headband.scale.set(0.96, 1.08, 1.25);
      hbGrp.add(headband);
      const crest = new THREE.Mesh(
        new THREE.BoxGeometry(3.2, 1.6, 1.2),
        new THREE.MeshStandardMaterial({ color: 0xffd65a, roughness: 0.4, metalness: 0.25 })
      );
      crest.position.set(0, 11.4, 10.6);
      hbGrp.add(crest);
      headBone.add(hbGrp);
      this.headbandGroup = hbGrp;
      this.headbandMat = bandMat;

      const glGrp = new THREE.Group();
      const frameMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.3, metalness: 0.4 });
      const lensMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.15, metalness: 0.65, transparent: true, opacity: 0.82 });
      const visor = new THREE.Mesh(new THREE.BoxGeometry(14.5, 3.6, 2.2), lensMat);
      visor.position.set(0, 6.2, 9.6);
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(15.2, 1.0, 1.5), frameMat);
      bridge.position.set(0, 7.6, 9.8);
      const armL = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 10.5), frameMat);
      armL.position.set(7.4, 6.8, 4.8);
      const armR = armL.clone(); armR.position.x = -7.4;
      glGrp.add(visor, bridge, armL, armR);
      glGrp.visible = false;
      headBone.add(glGrp);
      this.glassesGroup = glGrp;
    }
    const accMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85, metalness: 0.0 });
    [this.leftHandBone, this.rightHandBone].forEach(hb => {
      if (!hb) return;
      const wb = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.5, 5.2, 12), accMat);
      wb.position.set(0, -1.5, 0);
      wb.visible = false;
      hb.add(wb);
      this.wristbandMeshes.push(wb);
    });
    if (this.rightForeArmBone) {
      const sl = new THREE.Mesh(
        new THREE.CylinderGeometry(4.1, 3.3, 21.0, 12),
        new THREE.MeshStandardMaterial({ color: 0x182032, roughness: 0.88, metalness: 0.0 })
      );
      sl.position.set(0, 11.5, 0);
      sl.visible = false;
      this.rightForeArmBone.add(sl);
      this.armSleeveMesh = sl;
    }
    if (this.rightLegBone) {
      const kb = new THREE.Mesh(
        new THREE.CylinderGeometry(6.3, 5.9, 12.5, 14),
        new THREE.MeshStandardMaterial({ color: 0x161d2e, roughness: 0.85, metalness: 0.0 })
      );
      kb.position.set(0, 3.0, 0);
      kb.visible = false;
      this.rightLegBone.add(kb);
      this.kneeBraceMesh = kb;
    }

    // Natural Facial Expression & Auto-Blink state (3-4s blinks + Focus brow + Mouth breath!)
    this.blinkCooldown = 1.5 + Math.random() * 2.5;
    this.blinkPhase = 0;
    this.wristSnapTimer = 0;
    this.wristSnapDeg = 0;
    this.wristSnapBackhand = false;
    // Pre-allocated scratch math objects (zero per-frame GC allocation!)
    this._vArm = new THREE.Vector3();
    this._vHand = new THREE.Vector3();
    this._vCur = new THREE.Vector3();
    this._vDes = new THREE.Vector3();
    this._qDelta = new THREE.Quaternion();
    this._qId = new THREE.Quaternion();
    this._qSlerp = new THREE.Quaternion();
    this._qParent = new THREE.Quaternion();
    this._qArm = new THREE.Quaternion();
    this._qWrist = new THREE.Quaternion();
    this._eWrist = new THREE.Euler();
    // FIXED ANATOMICAL PALM RACKET SOCKET + SHAFT-AXIS ROLL (Forehand V-Grip <-> Backhand Thumb Grip +55°!)
    // Verified directly from Athlete_Male_Red.glb (Middle1 = [0.92, 10.02, -0.35] cm) & ProRacket.glb (shaft = -Z, strings = ±Y, center = -0.473m):
    this.racketSocket = null;
    this.racketHolder = null;
    this.racketMesh = null;
    this.sweetSpotNode = null;
    // Pure shaft-axis (Z) handle roll inside racketSocket so handle stays locked in closed palm!
    this.gripQuats = {
      ready:    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, THREE.MathUtils.degToRad(-6))),
      forehand: new THREE.Quaternion().setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(-3), 0, THREE.MathUtils.degToRad(-10))),
      backhand: new THREE.Quaternion().setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(6), 0, THREE.MathUtils.degToRad(55))),
      serve:    new THREE.Quaternion().setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(12), 0, THREE.MathUtils.degToRad(45)))
    };
    this.targetGripQuat = this.gripQuats.ready.clone();
    if (rightHand && racketTemplate) {
      // 1. Palm Socket (RightHand space, cm; fingers = +Y, thumb side = +X, palm faces +Z):
      // Handle lies DIAGONALLY across the palm (NOT as an extension of the fingers!):
      // butt cap just below the pinky heel (-4.5, 2.5, 1.8), shaft exits past the index knuckle on the PALM side,
      // string face parallel to the palm (shakehand forehand grip) so curled fingers wrap around the handle.
      this.racketSocket = new THREE.Group();
      this.racketSocket.name = 'RacketSocket';
      const shaftDir = new THREE.Vector3(0.73, 0.68, 0.08).normalize();   // racket local -Z
      const faceN = new THREE.Vector3(0, 0, 1);
      faceN.addScaledVector(shaftDir, -faceN.dot(shaftDir)).normalize(); // racket local +Y (string normal)
      const buttDir = shaftDir.clone().negate();                          // racket local +Z
      const sideX = new THREE.Vector3().crossVectors(faceN, buttDir);     // racket local +X
      this.racketSocket.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(sideX, faceN, buttDir));
      // Handle centre = butt + 9cm along shaft
      this.racketSocket.position.set(-4.5, 2.5, 1.8).addScaledVector(shaftDir, 9.0);
      rightHand.add(this.racketSocket);

      // 2. Inner Grip Pivot (rolls cleanly around the handle's exact Z axis for Forehand <-> Backhand!)
      this.racketHolder = new THREE.Group();
      this.racketHolder.name = 'RacketHolder';
      this.racketHolder.quaternion.copy(this.gripQuats.ready);
      this.racketSocket.add(this.racketHolder);

      const racket = racketTemplate.clone();
      racket.scale.set(100, 100, 100);
      racket.position.set(0, 0, 0);
      racket.rotation.set(0, 0, 0);
      this.racketHolder.add(racket);
      this.racketMesh = racket;
      this.stringBedMat = null;
      this.shaftFlexTimer = 0;
      this.shaftFlexAmp = 0;
      this.leanX = 0;
      this.leanZ = 0;
      this.stridePhase = 0;
      racket.traverse(o => {
        if (o.isMesh && o.material && (o.material.name || '').toLowerCase().includes('stringbed')) {
          o.material = o.material.clone();
          o.material.emissive = new THREE.Color(0x35f5c6);
          o.material.emissiveIntensity = 0.0;
          this.stringBedMat = o.material;
        }
      });

      // 3. Dedicated SweetSpotNode at exact string-bed center (z = -0.473m in ProRacket.glb)!
      this.sweetSpotNode = new THREE.Object3D();
      this.sweetSpotNode.name = 'RacketSweetSpot';
      this.sweetSpotNode.position.set(0, 0, -0.473);
      racket.add(this.sweetSpotNode);
    }

    // Body Orientation (Body Turn ±35° + Spine1 Twist ±18°) & Predictive Swing Slide Assist state
    this.baseRotY = teamSide < 0 ? 0 : Math.PI;
    this.targetBodyRotY = this.baseRotY;
    this.targetSpineTwistY = 0;
    this.swingAssistActive = false;
    this.swingAssistStart = new THREE.Vector3();
    this.swingAssistTarget = new THREE.Vector3();
    this.swingAssistElapsed = 0;
    this.swingAssistDur = 0.16;
    this.activeSwingAction = null;
    this.activeSwingFollowSpeed = 1.25;
    this.activeSwingImpactLeft = 0;
    this._vSweet = new THREE.Vector3();
    this._vLocalBall = new THREE.Vector3();

    // TRUE DUAL-LAYER ANIMATION SYSTEM (AvatarMask Equivalent in Three.js!):
    // Layer 0 (Lower/Base): Smooth locomotion legs (ReadyIdle, RunForward, RunBackward, StrafeLeft, StrafeRight) + Full-body JumpSmash/DiveRescue
    // Layer 1 (Upper-Body Masked): Waist-up + Head + Both Arms ONLY -> allows running & swinging simultaneously with ZERO foot sliding!
    this.mixer = new THREE.AnimationMixer(this.root);
    this.actions = {};
    this.upperActions = {};
    const IN_PLACE_CLIPS = new Set(['RunForward', 'RunBackward', 'StrafeLeft', 'StrafeRight', 'Celebrate']);
    const UPPER_STROKE_CLIPS = new Set([
      'ReadyIdle', 'ForehandOverhead', 'BackhandClear', 'ForehandDrive', 'BackhandDrive',
      'ForehandNetDrop', 'BackhandNetDrop', 'UnderhandLift', 'ServeShort', 'ServeHigh'
    ]);
    const UPPER_BONE_RE = /^(Spine|Spine1|Spine2|Neck|Head|LeftShoulder|LeftArm|LeftForeArm|LeftHand|RightShoulder|RightArm|RightForeArm|RightHand)/;

    for (const rawClip of gltfAsset.animations) {
      let clip = rawClip;
      if (IN_PLACE_CLIPS.has(rawClip.name)) {
        clip = rawClip.clone();
        for (const tr of clip.tracks) {
          if (tr.name === 'Hips.position' || tr.name.endsWith('Hips.position')) {
            const vals = tr.values;
            let sumZ = 0;
            const n = vals.length / 3;
            for (let i = 0; i < vals.length; i += 3) sumZ += vals[i + 2];
            const avgZ = n > 0 ? sumZ / n : -95.5;
            for (let i = 0; i < vals.length; i += 3) {
              vals[i] = 0.0;
              vals[i + 1] = 0.8;
              vals[i + 2] = -95.5 + (vals[i + 2] - avgZ);
            }
          }
        }
      }
      const act = this.mixer.clipAction(clip);
      const isLoop = clip.name === 'ReadyIdle' || clip.name.startsWith('Run') || clip.name.startsWith('Strafe');
      act.setLoop(isLoop ? THREE.LoopRepeat : THREE.LoopOnce);
      act.clampWhenFinished = !isLoop;
      this.actions[clip.name] = act;

      // Build Upper-Body Masked clip (waist-up tracks ONLY) for simultaneous running + swinging!
      if (UPPER_STROKE_CLIPS.has(rawClip.name)) {
        const ubTracks = rawClip.tracks.filter(tr => {
          const boneName = tr.name.split('.')[0].split('/').pop();
          return UPPER_BONE_RE.test(boneName);
        }).map(tr => tr.clone());
        if (ubTracks.length > 0) {
          const ubClip = new THREE.AnimationClip(rawClip.name + '_Upper', rawClip.duration, ubTracks);
          const ubAct = this.mixer.clipAction(ubClip);
          const ubLoop = rawClip.name === 'ReadyIdle';
          ubAct.setLoop(ubLoop ? THREE.LoopRepeat : THREE.LoopOnce);
          ubAct.clampWhenFinished = !ubLoop;
          this.upperActions[rawClip.name] = ubAct;
        }
      }
    }

    this.currentAction = null;
    this.currentActionName = 'ReadyIdle';
    this.currentUpperAction = null;
    this.currentUpperActionName = 'ReadyIdle';
    this.isFullBodyAnim = false;
    this.fullBodyTimer = 0;
    this.ikTimer = 0;
    this.ikTargetWorld = new THREE.Vector3();
    this.playAnim('ReadyIdle', 0.05);
    this.playUpperAnim('ReadyIdle', 0.05, 1.0);

    this.vel = new THREE.Vector3();
    this.moveInput = new THREE.Vector3();
    this.prevDir = new THREE.Vector3();
    this.verticalY = 0;
    this.verticalVel = 0;
    this.isJumping = false;
    this.isSwinging = false;
    this.swingCooldown = 0;
    this.swingTimer = 0;
    this.lungeVel = new THREE.Vector3();
    this.lungeTimer = 0;
    this.aiReactionTimer = 0;
    this.aiReacted = false;
    this.aiLastHitter = 0;
    this.aiLockedTarget = new THREE.Vector3();
    this.aiShotHitRadius = 0.85;
    this.gripFactor = isHuman ? 14.0 : (attrs.gripFactor || 6.5);
    this.isFrontDoubles = false;
    this.partner = null;
    this.primaryOpp = null;
    this.netTargetPos = null;
    this.netTargetRotY = null;
    this.netInterpBuf = [];
    this._physX = 0;
    this._physZ = 0;
  }

  applyRacketVisual(spec) {
    if (!this.racketMesh || !spec) return;
    this.racketMesh.traverse(o => {
      if (!o.isMesh || !o.material) return;
      o.material = o.material.clone();
      const mn = (o.material.name || '').toLowerCase();
      if (mn.includes('stringbed')) {
        o.material.color.setHex(spec.stringHex || 0xffffff);
        o.material.emissive = new THREE.Color(0x35f5c6);
        o.material.emissiveIntensity = 0.0;
        this.stringBedMat = o.material;
      } else if (mn.includes('grip')) {
        o.material.color.setHex(spec.gripHex || 0x111318);
      } else if (mn.includes('gold')) {
        o.material.color.setHex(spec.accentHex || 0xffd65a);
      } else if (mn.includes('crimson')) {
        o.material.color.setHex(spec.secHex || 0xdc2626);
      } else {
        o.material.color.setHex(spec.frameHex || 0x151923);
      }
      o.material.needsUpdate = true;
    });
  }

  applyCustomAppearance(custom) {
    if (!custom) return;
    const hScale = THREE.MathUtils.clamp((custom.heightCm || 178) / 178, 0.90, 1.12);
    const bScale = THREE.MathUtils.clamp(custom.build || 1.0, 0.88, 1.14) * hScale;
    this.root.scale.set(bScale, hScale, bScale);

    if (this.headbandGroup) this.headbandGroup.visible = custom.headband !== false;
    if (this.headbandMat && custom.headbandHex) this.headbandMat.color.set(custom.headbandHex);
    if (this.glassesGroup) this.glassesGroup.visible = !!custom.glasses;
    this.wristbandMeshes.forEach(w => { w.visible = !!custom.wristbands; });
    if (this.armSleeveMesh) this.armSleeveMesh.visible = !!custom.armSleeve;
    if (this.kneeBraceMesh) this.kneeBraceMesh.visible = !!custom.kneeBrace;

    const wantJersey = !!custom.jerseyHex;
    const skinPreset = CUSTOM_SKINS[custom.skinIdx || 0] || CUSTOM_SKINS[0];
    const wantSkin = (custom.skinIdx || 0) !== 0;
    if (!wantJersey && !wantSkin) return;
    const jCol = wantJersey ? new THREE.Color(custom.jerseyHex) : null;

    this.root.traverse(o => {
      if (!o.isMesh || !o.material || !o.material.map || !o.material.map.image) return;
      const img = o.material.map.image;
      if (!img || !img.width || !img.height) return;
      try {
        const w = Math.min(512, img.width), h = Math.min(512, img.height);
        const cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        const ctx = cv.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        const idata = ctx.getImageData(0, 0, w, h);
        const d = idata.data;
        const jr = jCol ? jCol.r : 1, jg = jCol ? jCol.g : 1, jb = jCol ? jCol.b : 1;
        const [sr, sg, sb] = skinPreset.mul;
        for (let i = 0; i < d.length; i += 4) {
          const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
          const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
          const diff = mx - mn;
          const sat = mx > 0.001 ? diff / mx : 0;
          let hue = 0;
          if (diff > 0.001) {
            if (mx === r) hue = ((g - b) / diff + (g < b ? 6 : 0)) * 60;
            else if (mx === g) hue = ((b - r) / diff + 2) * 60;
            else hue = ((r - g) / diff + 4) * 60;
          }
          const isSkinTone = (hue >= 10 && hue <= 38 && sat >= 0.14 && sat <= 0.48 && mx >= 0.42);
          const isJersey = !isSkinTone && sat > 0.36 && mx > 0.22;
          if (wantJersey && isJersey) {
            const lum = Math.min(1.25, 0.28 + mx * 0.85);
            d[i]     = Math.min(255, Math.round(jr * lum * 255));
            d[i + 1] = Math.min(255, Math.round(jg * lum * 255));
            d[i + 2] = Math.min(255, Math.round(jb * lum * 255));
          } else if (wantSkin && isSkinTone) {
            d[i]     = Math.min(255, Math.round(d[i] * sr));
            d[i + 1] = Math.min(255, Math.round(d[i + 1] * sg));
            d[i + 2] = Math.min(255, Math.round(d[i + 2] * sb));
          }
        }
        ctx.putImageData(idata, 0, 0);
        const tex = new THREE.CanvasTexture(cv);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.flipY = o.material.map.flipY;
        tex.needsUpdate = true;
        o.material = o.material.clone();
        o.material.map = tex;
        o.material.needsUpdate = true;
      } catch {}
    });
  }

  playAnim(name, fade = 0.1, timeScale = 1.2) {
    const next = this.actions[name] || this.actions['ReadyIdle'];
    if (!next) return;
    if (next === this.currentAction && (name === 'ReadyIdle' || name.startsWith('Run') || name.startsWith('Strafe'))) return;
    next.reset();
    next.setEffectiveTimeScale(timeScale);
    next.setEffectiveWeight(1);
    next.play();
    if (this.currentAction && this.currentAction !== next) {
      this.currentAction.crossFadeTo(next, fade, false);
    }
    this.currentAction = next;
    this.currentActionName = name;
  }

  playUpperAnim(name, fade = 0.06, timeScale = 1.35) {
    const next = this.upperActions[name] || this.upperActions['ReadyIdle'];
    if (!next) return;
    if (next === this.currentUpperAction && name === 'ReadyIdle') return;
    next.reset();
    next.setEffectiveTimeScale(timeScale);
    next.setEffectiveWeight(1);
    next.play();
    if (this.currentUpperAction && this.currentUpperAction !== next) {
      this.currentUpperAction.crossFadeTo(next, fade, false);
    }
    this.currentUpperAction = next;
    this.currentUpperActionName = name;
  }

  setGrip(mode = 'ready') {
    const q = this.gripQuats[mode] || this.gripQuats.ready;
    this.targetGripQuat.copy(q);
  }

  playStrokeAnim(name, fullBody = false, timeScale = 1.38, gripMode = 'forehand', shotKey = null) {
    this.setGrip(gripMode);
    let act = null;
    let impactDelay = 0.14;
    const prof = shotKey ? SWING_TIMING[shotKey] : null;
    if (fullBody) {
      this.isFullBodyAnim = true;
      this.fullBodyTimer = 0.54;
      if (this.currentUpperAction) this.currentUpperAction.setEffectiveWeight(0);
      act = this.actions[name] || this.actions['ReadyIdle'];
      if (act && prof) {
        const dynTs = THREE.MathUtils.clamp((act.getClip().duration * prof.clipImpactRatio) / prof.desiredImpactTime, 1.25, 2.35);
        timeScale = dynTs;
        impactDelay = prof.desiredImpactTime;
      }
      this.playAnim(name, 0.05, timeScale);
    } else {
      this.isFullBodyAnim = false;
      act = this.upperActions[name] || this.upperActions['ReadyIdle'];
      if (act && prof) {
        const dynTs = THREE.MathUtils.clamp((act.getClip().duration * prof.clipImpactRatio) / prof.desiredImpactTime, 1.25, 2.35);
        timeScale = dynTs;
        impactDelay = prof.desiredImpactTime;
      }
      this.playUpperAnim(name, 0.05, timeScale);
    }
    this.activeSwingAction = act;
    this.activeSwingFollowSpeed = prof ? prof.followThrough : 1.2;
    this.activeSwingImpactLeft = impactDelay;
    return impactDelay;
  }

  // Graduated Pistol/Cupping Badminton Finger Grip (SET post-mixer so baked animations NEVER double-curl!)
  closeRightHandFingers() {
    // Absolute pose (bind rotation * curl) applied post-mixer: overrides any open-hand keys in the clips.
    for (let i = 0; i < this.fingerBones.length; i++) this.fingerBones[i].quaternion.copy(this.fingerBones[i].userData.gripQ);
    for (let i = 0; i < this.thumbBones.length; i++) this.thumbBones[i].quaternion.copy(this.thumbBones[i].userData.gripQ);
    // Non-racket hand: pinch feather skirt neatly with thumb + index while serving; otherwise relaxed side fist!
    if (this.isHoldingServeShuttle) {
      for (let i = 0; i < this.leftFingerBones.length; i++) this.leftFingerBones[i].quaternion.copy(this.leftFingerBones[i].userData.pinchQ);
      for (let i = 0; i < this.leftThumbBones.length; i++) this.leftThumbBones[i].quaternion.copy(this.leftThumbBones[i].userData.pinchQ);
    } else {
      for (let i = 0; i < this.leftFingerBones.length; i++) this.leftFingerBones[i].quaternion.copy(this.leftFingerBones[i].userData.gripQ);
      for (let i = 0; i < this.leftThumbBones.length; i++) this.leftThumbBones[i].quaternion.copy(this.leftThumbBones[i].userData.restQ);
    }
  }

  // Continuous Pre-Swing Grip anticipation (locks once isSwinging == true so face never flips mid-swing!)
  updatePreSwingGrip(shuttleWorldPos) {
    if (this.isSwinging || !shuttleWorldPos) return;
    this._vLocalBall.copy(shuttleWorldPos);
    this.root.worldToLocal(this._vLocalBall);
    const isHigh = shuttleWorldPos.y > 1.65;
    const useBackhand = this._vLocalBall.x > (isHigh ? 0.14 : 0.06);
    this.setGrip(useBackhand ? 'backhand' : 'forehand');
  }

  // Natural Body Turn (±35°) + Authentic Pro Backhand Shoulder Pivot (-46°) & Spine1 Twist!
  faceShotDirection(targetLandingPos, isBackhand) {
    const dx = targetLandingPos.x - this.root.position.x;
    const dz = targetLandingPos.z - this.root.position.z;
    const raw = Math.atan2(dx, dz);
    let diff = raw - this.baseRotY;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const maxTurn = THREE.MathUtils.degToRad(35);
    const clamped = THREE.MathUtils.clamp(diff, -maxTurn, maxTurn);
    const bhBias = isBackhand ? THREE.MathUtils.degToRad(-46) : THREE.MathUtils.degToRad(10);
    this.targetBodyRotY = this.baseRotY + clamped + bhBias;
    this.targetSpineTwistY = isBackhand ? THREE.MathUtils.degToRad(-20) : clamped * 0.5;
  }

  resetBodyOrientation(shuttlePos) {
    if (shuttlePos) {
      const dx = shuttlePos.x - this.root.position.x;
      const dz = shuttlePos.z - this.root.position.z;
      let diff = Math.atan2(dx, dz) - this.baseRotY;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const maxSubtle = THREE.MathUtils.degToRad(14);
      this.targetBodyRotY = this.baseRotY + THREE.MathUtils.clamp(diff, -maxSubtle, maxSubtle);
    } else {
      this.targetBodyRotY = this.baseRotY;
    }
    this.targetSpineTwistY = 0;
  }

  // Predictive Positioning & Root Motion Slide Assist (only on active shot press — never auto-walks idle!)
  startSwingAssist(shuttlePos, shuttleVel, vt, impactDelay, assistLevel = 0.0) {
    // Predict shuttle position after impactDelay seconds with exact quadratic drag!
    const p = { x: shuttlePos.x, y: shuttlePos.y, z: shuttlePos.z };
    const v = { x: shuttleVel.x, y: shuttleVel.y, z: shuttleVel.z };
    const dragC = GRAVITY / (vt * vt);
    let t = 0;
    while (t < impactDelay) {
      const step = Math.min(0.01, impactDelay - t);
      stepShuttle(p, v, step, dragC);
      if (p.y < 0.05) { p.y = 0.05; break; }
      t += step;
    }
    const maxAssist = THREE.MathUtils.lerp(0.55, 1.65, assistLevel);
    const reachR = 0.72;
    const cx = this.root.position.x, cz = this.root.position.z;
    const dx = p.x - cx, dz = p.z - cz;
    const dist = Math.hypot(dx, dz);
    if (dist > maxAssist + reachR || dist <= reachR) {
      this.swingAssistActive = false;
      return;
    }
    const moveDist = dist - reachR;
    let tx = cx + (dx / dist) * moveDist;
    let tz = cz + (dz / dist) * moveDist;
    tx = THREE.MathUtils.clamp(tx, -3.9, 3.9);
    tz = this.teamSide < 0 ? Math.min(tz, -0.45) : Math.max(tz, 0.45);
    this.swingAssistStart.set(cx, 0, cz);
    this.swingAssistTarget.set(tx, 0, tz);
    this.swingAssistElapsed = 0;
    this.swingAssistDur = Math.max(0.08, impactDelay);
    this.swingAssistActive = true;
  }

  // Real-time Right-Arm IK Pull during contact window (zero-GC pre-allocated scratch math!)
  applyRightArmIK() {
    if (this.ikTimer <= 0 || !this.rightArmBone || !this.rightHandBone) return;
    this.root.updateMatrixWorld(true);
    this.rightArmBone.getWorldPosition(this._vArm);
    this.rightHandBone.getWorldPosition(this._vHand);
    this._vCur.subVectors(this._vHand, this._vArm).normalize();
    this._vDes.subVectors(this.ikTargetWorld, this._vArm).normalize();
    if (this._vCur.lengthSq() < 0.01 || this._vDes.lengthSq() < 0.01) return;

    const blend = Math.min(1, this.ikTimer / 0.14) * 0.46;
    this._qDelta.setFromUnitVectors(this._vCur, this._vDes);
    this._qSlerp.slerpQuaternions(this._qId, this._qDelta, blend);

    this.rightArmBone.parent.getWorldQuaternion(this._qParent);
    this.rightArmBone.getWorldQuaternion(this._qArm);
    this._qSlerp.multiply(this._qArm);
    this.rightArmBone.quaternion.copy(this._qParent.invert().multiply(this._qSlerp));
  }

  // Real carbon racket shaft whip flex + string-bed trampoline flash!
  triggerShaftFlex(shotType = 'Smash') {
    this.shaftFlexTimer = 0.28;
    if (shotType === 'JumpSmash') this.shaftFlexAmp = 18;
    else if (shotType === 'Smash') this.shaftFlexAmp = 13;
    else if (shotType === 'Drive' || shotType === 'Clear' || shotType === 'AttackClear') this.shaftFlexAmp = 8;
    else this.shaftFlexAmp = 3.5;
    if (this.stringBedMat) {
      this.stringBedMat.emissive.setHex(shotType === 'JumpSmash' ? 0xff7b29 : (shotType === 'Smash' ? 0xffd65a : 0x35f5c6));
      this.stringBedMat.emissiveIntensity = 2.6;
    }
  }

  // Procedural Badminton Wrist Snap (24-34 deg crisp whip flick on RightHand post-mixer!)
  triggerWristSnap(deg = 30, isBackhand = false) {
    this.wristSnapTimer = 0.15;
    this.wristSnapDeg = deg;
    this.wristSnapBackhand = isBackhand;
  }

  applyWristSnap(dt) {
    if (this.wristSnapTimer <= 0 || !this.rightHandBone) return;
    this.wristSnapTimer = Math.max(0, this.wristSnapTimer - dt);
    const t = this.wristSnapTimer / 0.15; // 1 -> 0
    const snapEnvelope = Math.sin(t * Math.PI); // snappy whip curve peaking right after impact
    const rad = THREE.MathUtils.degToRad(this.wristSnapDeg * snapEnvelope);
    const sign = this.wristSnapBackhand ? -1 : 1;
    this._eWrist.set(rad * sign, rad * 0.35 * sign, rad * 0.25 * sign);
    this._qWrist.setFromEuler(this._eWrist);
    this.rightHandBone.quaternion.multiply(this._qWrist);
  }

  // Facial Expressions (BlendShapes: Auto-Blink every 3-4s, Focus/Angry brow, Exertion breath!)
  updateFacialExpressions(dt, speedRatio) {
    if (this.morphMeshes.length === 0) return;
    this.blinkCooldown -= dt;
    if (this.blinkCooldown <= 0) {
      this.blinkPhase += dt / 0.13;
      if (this.blinkPhase >= 1) {
        this.blinkPhase = 0;
        this.blinkCooldown = 3.0 + Math.random() * 1.4;
      }
    }
    const blinkVal = this.blinkPhase > 0 ? Math.sin(this.blinkPhase * Math.PI) : 0;
    const focusVal = this.isSwinging ? 0.55 : 0.25;
    const stamRatio = this.stamina / Math.max(1, this.attrs.maxStamina);
    const breathVal = (this.isSwinging || stamRatio < 0.35 || speedRatio > 0.65)
      ? Math.min(0.45, 0.18 + Math.abs(Math.sin(performance.now() * 0.008)) * 0.22) : 0.04;

    for (const m of this.morphMeshes) {
      const dict = m.morphTargetDictionary;
      const inf = m.morphTargetInfluences;
      for (const k in dict) {
        const kl = k.toLowerCase();
        if (kl.includes('blink')) inf[dict[k]] = blinkVal;
        else if (kl.includes('angry') || kl.includes('focus') || kl.includes('browdown')) inf[dict[k]] = focusVal;
        else if (kl.includes('mouthopen') || kl.includes('jawopen')) inf[dict[k]] = breathVal;
      }
    }
  }

  getRacketHeadWorldPos(fallback) {
    if (this.sweetSpotNode) {
      this.root.updateMatrixWorld(true);
      this.sweetSpotNode.getWorldPosition(this._vSweet);
      // Magnet Snap into string-bed center when within 0.65m so eye sees crisp racket contact!
      if (this._vSweet.distanceTo(fallback) < 0.65) return this._vSweet.clone();
      if (this._vSweet.distanceTo(fallback) < 1.05) return fallback.clone().lerp(this._vSweet, 0.55);
    }
    return fallback.clone();
  }

  resetPos(x, z) {
    this.root.position.set(x, 0, z);
    this._physX = x;
    this._physZ = z;
    this.netInterpBuf = [];
    this.root.rotation.y = this.baseRotY;
    this.targetBodyRotY = this.baseRotY;
    this.targetSpineTwistY = 0;
    this.swingAssistActive = false;
    this.vel.set(0, 0, 0);
    this.moveInput.set(0, 0, 0);
    this.verticalY = 0;
    this.verticalVel = 0;
    this.isJumping = false;
    this.isSwinging = false;
    this.isFullBodyAnim = false;
    this.fullBodyTimer = 0;
    this.ikTimer = 0;
    this.swingCooldown = 0;
    this.lungeTimer = 0;
    this.setGrip('ready');
    if (this.racketHolder) this.racketHolder.quaternion.copy(this.gripQuats.ready);
    this.playAnim('ReadyIdle', 0.08);
    this.playUpperAnim('ReadyIdle', 0.08, 1.0);
  }

  // Asymmetric volumetric Hitbox Trigger in front of athlete (prevents thin-racket tunneling at high shuttle speed!)
  canReach(sPos, bonus = 0) {
    const fwdSign = this.teamSide < 0 ? 1 : -1;
    const localDx = sPos.x - this.root.position.x;
    const localDz = (sPos.z - this.root.position.z) * fwdSign; // > 0 in front of player, < 0 behind
    const rx = 1.85 + bonus;
    const rz = (localDz >= 0 ? 2.10 : 1.40) + bonus;
    const normDist = Math.hypot(localDx / rx, localDz / rz);
    return normDist <= 1.0 && sPos.y <= 3.45 && sPos.y >= 0.05;
  }

  // Tight difficulty-scoped reach for AI (0.65m Easy .. 1.20m Legend; prevents Easy AI from reaching sideline/net winners!)
  canReachRadius(sPos, maxRadius = 0.85) {
    const dx = sPos.x - this.root.position.x;
    const dz = sPos.z - this.root.position.z;
    const dist2D = Math.hypot(dx, dz);
    return dist2D <= maxRadius && sPos.y <= 3.10 && sPos.y >= 0.05;
  }

  // Pure 3-axis local OBB hitbox check at an explicit actor pose for server rewind
  checkPreciseHitboxAt(actorPos, actorRotY, shuttleWorldPos, requestedShot, reachScale = 1.0) {
    const dx = shuttleWorldPos.x - actorPos.x;
    const dz = shuttleWorldPos.z - actorPos.z;
    const cosY = Math.cos(actorRotY);
    const sinY = Math.sin(actorRotY);
    const lx = dx * cosY - dz * sinY;
    const lz = dx * sinY + dz * cosY;
    const ly = shuttleWorldPos.y - actorPos.y;
    const localOffset = new THREE.Vector3(lx, ly, lz);
    const maxSideX = 1.22 * reachScale;
    const maxFrontZ = 1.12 * reachScale;
    const maxBackZ = -0.38 * reachScale;
    const withinXZ = Math.abs(lx) <= maxSideX && lz <= maxFrontZ && lz >= maxBackZ;
    if (!withinXZ || shuttleWorldPos.y < 0.12 || shuttleWorldPos.y > 3.25) {
      return { canHit: false, resolvedShot: requestedShot, localOffset };
    }
    let finalShot = requestedShot;
    if (requestedShot === 'Smash' || requestedShot === 'JumpSmash') {
      const isLeftBH = lx > 0.14;
      const minSmashY = isLeftBH ? 1.45 : 1.62;
      if (shuttleWorldPos.y < minSmashY) {
        finalShot = shuttleWorldPos.y < 0.85 ? 'Lift' : 'Drive';
      }
    }
    return { canHit: true, resolvedShot: finalShot, localOffset };
  }

  // PRECISE 3-AXIS LOCAL OBB HITBOX + HEIGHT AUTO-DOWNGRADE
  checkPreciseHitbox(shuttleWorldPos, requestedShot, reachScale = 1.0) {
    return this.checkPreciseHitboxAt(this.root.position, this.root.rotation.y, shuttleWorldPos, requestedShot, reachScale);
  }

  // Safe clamped Head/Gaze tracking (NEVER accumulates += so head can NEVER spin!)
  updateHeadTracking(shuttleWorldPos) {
    if (!this.headBone || !this.headRestQ || !shuttleWorldPos) return;
    const lp = this.root.worldToLocal(shuttleWorldPos.clone());
    const horiz = Math.max(0.45, Math.hypot(lp.x, lp.z));
    // Clamp gently within natural human neck range (±25° yaw, -20°/+11° pitch)
    const targetYaw = THREE.MathUtils.clamp(Math.atan2(lp.x, Math.max(0.35, lp.z)), -0.44, 0.44);
    const targetPitch = THREE.MathUtils.clamp(-Math.atan2(lp.y - 1.55, horiz), -0.35, 0.20);
    this.headYaw = THREE.MathUtils.lerp(this.headYaw || 0, targetYaw, 0.14);
    this.headPitch = THREE.MathUtils.lerp(this.headPitch || 0, targetPitch, 0.14);
    this._eHead.set(this.headPitch, this.headYaw, 0, 'YXZ');
    this._qHead.setFromEuler(this._eHead);
    // Reset to bind rest quaternion BEFORE multiplying clamped neck angle -> ZERO spin accumulation!
    this.headBone.quaternion.copy(this.headRestQ).multiply(this._qHead);
  }

  stepKinematics(mx, mz, dt, soundBank = null, isMenuDemo = false) {
    this.moveInput.set(mx, 0, mz);
    const stamRatio = this.stamina / Math.max(1, this.attrs.maxStamina);
    const stamFactor = stamRatio < 0.28 ? THREE.MathUtils.lerp(0.68, 1.0, stamRatio / 0.28) : 1.0;
    const isStrafing = Math.abs(mx) > Math.abs(mz) * 1.15;
    const strafeFactor = isStrafing ? 0.85 : 1.0;
    const maxSpd = this.attrs.moveSpeed * stamFactor * strafeFactor;

    let targetVx = mx * maxSpd;
    let targetVz = mz * maxSpd;
    if (this.lungeTimer > 0) {
      this.lungeTimer -= dt;
      targetVx = this.lungeVel.x;
      targetVz = this.lungeVel.z;
    }

    const inputLenSq = mx * mx + mz * mz;
    const isPlayerControlled = this.isHuman || this.isRemoteHuman;
    const accel = inputLenSq > 0.01
      ? (isPlayerControlled ? 8.8 : this.gripFactor)
      : (isPlayerControlled ? 13.2 : Math.max(5.5, this.gripFactor * 1.35));
    const blend = Math.min(1, accel * dt);
    this.vel.x = THREE.MathUtils.lerp(this.vel.x, targetVx, blend);
    this.vel.z = THREE.MathUtils.lerp(this.vel.z, targetVz, blend);

    if (soundBank && inputLenSq > 0.3 && this.prevDir.lengthSq() > 0.3) {
      const dot = mx * this.prevDir.x + mz * this.prevDir.z;
      if (dot < -0.35 && this.vel.length() > 2.8) {
        soundBank.playSqueak(this.root.position.x, isMenuDemo);
      }
    }
    if (inputLenSq > 0.2) this.prevDir.set(mx, 0, mz).normalize();

    let nx = this.root.position.x + this.vel.x * dt;
    let nz = this.root.position.z + this.vel.z * dt;
    if (this.swingAssistActive) {
      this.swingAssistElapsed += dt;
      const tA = Math.min(1, this.swingAssistElapsed / this.swingAssistDur);
      const easeOut = 1 - Math.pow(1 - tA, 3);
      nx = THREE.MathUtils.lerp(this.swingAssistStart.x, this.swingAssistTarget.x, easeOut);
      nz = THREE.MathUtils.lerp(this.swingAssistStart.z, this.swingAssistTarget.z, easeOut);
      if (tA >= 1) this.swingAssistActive = false;
    }
    nx = THREE.MathUtils.clamp(nx, -3.95, 3.95);
    nz = this.teamSide < 0 ? THREE.MathUtils.clamp(nz, -8.35, -0.38) : THREE.MathUtils.clamp(nz, 0.38, 8.35);

    if (this.isJumping) {
      this.verticalVel -= 20.5 * dt;
      this.verticalY += this.verticalVel * dt;
      if (this.verticalY <= 0) {
        this.verticalY = 0;
        this.verticalVel = 0;
        this.isJumping = false;
      }
    }
    const speedRatio = this.vel.length() / Math.max(0.1, this.attrs.moveSpeed);
    let strideBob = 0;
    if (!this.isJumping && speedRatio >= 0.08) {
      this.stridePhase += dt * (7.5 + speedRatio * 5.0);
      strideBob = Math.abs(Math.sin(this.stridePhase)) * 0.032 * Math.min(1, speedRatio);
    } else {
      this.stridePhase = 0;
    }
    this._physX = nx;
    this._physZ = nz;
    this.root.position.set(nx, this.verticalY + strideBob, nz);

    const recMul = this.attrs.staminaRecovery || 1.0;
    if (speedRatio > 0.72) this.stamina = Math.max(0, this.stamina - 5.2 * dt);
    else this.stamina = Math.min(this.attrs.maxStamina, this.stamina + 13.8 * recMul * dt);
    return speedRatio;
  }

  update(dt, soundBank, isMenuDemo = false, skipKinematics = false) {
    if (this.swingCooldown > 0) this.swingCooldown -= dt;
    if (this.ikTimer > 0) this.ikTimer -= dt;
    if (this.fullBodyTimer > 0) {
      this.fullBodyTimer -= dt;
      if (this.fullBodyTimer <= 0) {
        this.isFullBodyAnim = false;
        this.playUpperAnim('ReadyIdle', 0.12, 1.0);
      }
    }
    if (this.swingTimer > 0) {
      this.swingTimer -= dt;
      if (this.activeSwingImpactLeft > 0) {
        this.activeSwingImpactLeft -= dt;
        if (this.activeSwingImpactLeft <= 0 && this.activeSwingAction) {
          this.activeSwingAction.setEffectiveTimeScale(this.activeSwingFollowSpeed);
        }
      }
      if (this.swingTimer <= 0) {
        this.isSwinging = false;
        this.activeSwingAction = null;
        this.setGrip('ready');
        this.resetBodyOrientation();
        if (!this.isFullBodyAnim) this.playUpperAnim('ReadyIdle', 0.14, 1.0);
      }
    }
    if (this.racketHolder) {
      this.racketHolder.quaternion.slerp(this.targetGripQuat, Math.min(1, 16 * dt));
    }
    if (this.shaftFlexTimer > 0 && this.racketMesh) {
      this.shaftFlexTimer = Math.max(0, this.shaftFlexTimer - dt);
      const elapsed = 0.28 - this.shaftFlexTimer;
      const whip = Math.sin(elapsed * 52) * Math.exp(-elapsed * 13) * THREE.MathUtils.degToRad(this.shaftFlexAmp);
      this.racketMesh.rotation.x = whip;
      if (this.shaftFlexTimer === 0) this.racketMesh.rotation.x = 0;
    }
    if (this.stringBedMat && this.stringBedMat.emissiveIntensity > 0.01) {
      this.stringBedMat.emissiveIntensity = Math.max(0, this.stringBedMat.emissiveIntensity - dt * 18);
    }

    const speedRatio = skipKinematics
      ? (this.vel.length() / Math.max(0.1, this.attrs.moveSpeed))
      : this.stepKinematics(this.moveInput.x, this.moveInput.z, dt, soundBank, isMenuDemo);

    // Keep soft radial blob shadow grounded on court floor and shrink gently when jumping
    if (this.blobShadow) {
      this.blobShadow.position.y = -this.root.position.y + 0.008;
      const shS = THREE.MathUtils.lerp(1.0, 0.62, Math.min(1, this.verticalY / 1.4));
      this.blobShadow.scale.setScalar(shS);
    }

    // Layer 0 (Legs): Speed-matched footwork (0.08 threshold) so character NEVER slides while standing or walking!
    if (!this.isFullBodyAnim && !this.isJumping) {
      if (speedRatio < 0.08) {
        this.playAnim('ReadyIdle', 0.12, 1.0);
      } else {
        const fwd = this.teamSide < 0 ? this.vel.z : -this.vel.z;
        const leftDir = this.teamSide < 0 ? this.vel.x : -this.vel.x;
        const legSpd = 0.85 + Math.min(1.2, speedRatio) * 0.55;
        if (Math.abs(fwd) >= Math.abs(leftDir)) {
          this.playAnim(fwd >= 0 ? 'RunForward' : 'RunBackward', 0.09, legSpd);
        } else {
          this.playAnim(leftDir > 0 ? 'StrafeLeft' : 'StrafeRight', 0.09, legSpd);
        }
      }
    }

    // ALWAYS keep Upper-Body mask at 1.0 during locomotion (Run/Strafe) so flared ReadyIdle arms
    // NEVER get replaced by M_Run_001.fbx's inward chest-crossing sprint arms!
    const useUpperMask = !this.isFullBodyAnim;
    if (this.currentUpperAction) {
      const targetW = useUpperMask ? 1.0 : 0.0;
      const curW = this.currentUpperAction.getEffectiveWeight();
      this.currentUpperAction.setEffectiveWeight(THREE.MathUtils.lerp(curW, targetW, Math.min(1, 16 * dt)));
    }
    this.mixer.update(dt);
    // Post-mixer procedural layers: Body Turn + Weighted Velocity Lean + Spine Twist + Closed Fingers + IK + Wrist Snap!
    this.root.rotation.y = THREE.MathUtils.lerp(this.root.rotation.y, this.targetBodyRotY, Math.min(1, 14 * dt));
    const fwdSignL = this.teamSide < 0 ? 1 : -1;
    const tgtLeanX = THREE.MathUtils.clamp((this.vel.z * fwdSignL) / Math.max(1, this.attrs.moveSpeed) * 0.13, -0.14, 0.14);
    const tgtLeanZ = THREE.MathUtils.clamp(-(this.vel.x * fwdSignL) / Math.max(1, this.attrs.moveSpeed) * 0.11, -0.12, 0.12);
    this.leanX = THREE.MathUtils.lerp(this.leanX || 0, tgtLeanX, Math.min(1, 9 * dt));
    this.leanZ = THREE.MathUtils.lerp(this.leanZ || 0, tgtLeanZ, Math.min(1, 9 * dt));
    this.root.rotation.x = this.leanX;
    this.root.rotation.z = this.leanZ;
    if (this.spine1Bone && Math.abs(this.targetSpineTwistY) > 0.005) {
      this.spine1Bone.rotation.y += this.targetSpineTwistY;
    }
    this.closeRightHandFingers();
    this.applyRightArmIK();
    this.applyWristSnap(dt);
    this.updateFacialExpressions(dt, speedRatio);
  }
}

// ============================================================================
// MAIN GAME ENGINE (Pure Badminton Simulation + Live Animated Menu Rally)
// ============================================================================
class BadmintonGame {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.lang = getLang();
    this.sound = new SoundBank();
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
    this.canChallenge = false;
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
    this.camPreset = +(localStorage.getItem('bp_cam') ?? 0) % 3;
    this.arenaThemeIdx = +(localStorage.getItem('bp_arena') ?? 4) % ARENA_THEMES.length;
    // Default Move Assist = OFF (0): player model NEVER moves unless user presses WASD / drags Joystick!
    this.footworkAssist = +(localStorage.getItem('bp_assist_v3') ?? 0);
    // Point-Winner Broadcast Slow-Mo Replay: DEFAULT ON (toggleable in Settings & Pause!)
    this.pointReplayEnabled = (localStorage.getItem('bp_replay') ?? '1') === '1';
    this.replayFrames = [];
    this.replaySampleAccum = 0;
    this.replayActive = false;
    this.replayPlayIdx = 0;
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
    this.joystickScale = Math.max(70, Math.min(150, +(localStorage.getItem('bp_joy_scale') ?? 100)));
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
    this.loadAssets();
  }

  getViewportSize() {
    const vv = window.visualViewport;
    const w = Math.max(1, Math.round(vv ? vv.width : window.innerWidth));
    const h = Math.max(1, Math.round(vv ? vv.height : window.innerHeight));
    return { w, h };
  }

  updateViewportAndCamera() {
    const { w, h } = this.getViewportSize();
    this.viewAspect = w / h;
    this.isMobile = Math.min(w, h) < 760 || /Mobi|Android/i.test(navigator.userAgent);
    const baseDpr = this.isMobile ? Math.min(window.devicePixelRatio || 1, 1.0) : Math.min(window.devicePixelRatio || 1, 1.5);
    if (!this.curDpr) this.curDpr = baseDpr;
    this.minDpr = this.isMobile ? 0.75 : 1.0;
    this.maxDpr = this.isMobile ? Math.min(window.devicePixelRatio || 1, 1.15) : Math.min(window.devicePixelRatio || 1, 1.75);
    this.renderer.setPixelRatio(this.curDpr);
    this.renderer.setSize(w, h, false);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';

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
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: !isMobile, powerPreference: 'high-performance', stencil: false, preserveDrawingBuffer: false });
    // On mobile phones, soft Blob Shadows give locked 60 FPS even in 2v2 without heavy shadow-map pass!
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

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene = new THREE.Scene();
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    if ('environmentIntensity' in this.scene) this.scene.environmentIntensity = 0.28;
    this.scene.background = new THREE.Color(0x090c12);
    this.scene.fog = new THREE.FogExp2(0x090c12, 0.025);

    this.camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 120);
    this.updateViewportAndCamera();
    this.camera.position.set(0, 4.25, -11.45);
    this.camera.lookAt(0, 0.72, -1.55);

    // Authentic BWF Theater Lighting + Warm Face Sculpting Rim Light (prevents flat/waxy character faces!)
    this.hemiLight = new THREE.HemisphereLight(0xdce8ff, 0x16141a, 0.62);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfffaf2, 1.52);
    this.keyLight.position.set(3.5, 14.5, -5.5);
    this.keyLight.castShadow = !isMobile;
    const shRes = isMobile ? 512 : 1024;
    this.keyLight.shadow.mapSize.set(shRes, shRes);
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.camera.left = -7.2; this.keyLight.shadow.camera.right = 7.2;
    this.keyLight.shadow.camera.top = 9.0; this.keyLight.shadow.camera.bottom = -9.0;
    this.scene.add(this.keyLight);

    this.courtSpot = new THREE.SpotLight(0xffffff, 2.2, 34, Math.PI / 3.2, 0.55, 1.1);
    this.courtSpot.position.set(0, 12.5, 0);
    this.courtSpot.target.position.set(0, 0, 0);
    this.scene.add(this.courtSpot, this.courtSpot.target);

    // Warm rim/fill light to give natural cheekbone & facial depth on MPFB/athlete models!
    const warmRim = new THREE.DirectionalLight(0xffe0c0, 0.56);
    warmRim.position.set(4.5, 4.8, -6.5);
    this.scene.add(warmRim);

    const coolRim = new THREE.DirectionalLight(0x6fb8ff, 0.45);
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

    this.aimReticle = new THREE.Mesh(
      new THREE.RingGeometry(0.24, 0.34, 32),
      new THREE.MeshBasicMaterial({ color: 0x35f5c6, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    this.aimReticle.rotation.x = -Math.PI / 2;
    this.aimReticle.position.y = 0.018;
    this.aimReticle.visible = false;
    this.scene.add(this.aimReticle);

    this.impactMarker = new THREE.Mesh(
      new THREE.CircleGeometry(0.14, 24),
      new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.92 })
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
    this.arenaWind = new THREE.Vector3((Math.random() - 0.5) * 0.55, 0, (Math.random() - 0.5) * 0.30);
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
    const V = '?v=42';
    const list = [
      ['arena', 'assets/BadmintonArena.glb' + V],
      ['racket', 'assets/ProRacket.glb' + V],
      ['shuttle', 'assets/ProShuttlecock.glb' + V],
      ['Athlete_Male_Red', 'assets/Athlete_Male_Red.glb' + V],
      ['Athlete_Male_Blue', 'assets/Athlete_Male_Blue.glb' + V],
      ['Athlete_Female_Gold', 'assets/Athlete_Female_Gold.glb' + V],
      ['Athlete_Female_Teal', 'assets/Athlete_Female_Teal.glb' + V],
      ['umpire', 'assets/Official_Umpire.glb' + V],
      ['spectator', 'assets/Spectator_Seated.glb' + V]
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

    // Realistic Tournament Feather Shuttlecock: matte warm cream cork + green/gold BWF band + pearl-white feathers!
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
        } else {
          o.material.color = new THREE.Color(0xfbfdff);
          o.material.roughness = 0.72;
          o.material.metalness = 0.0;
          o.material.emissive = new THREE.Color(0x94a3b8);
          o.material.emissiveIntensity = 0.36;
          this.shuttleFeatherMat = o.material;
        }
      }
    });
    // Classic BWF emerald-gold tape band around the cork waist
    const tapeBand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 0.008, 16),
      new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.48, metalness: 0.15, emissive: 0x042f2e, emissiveIntensity: 0.25 })
    );
    tapeBand.rotation.x = Math.PI / 2;
    tapeBand.position.z = -0.016;
    this.shuttleObj.add(shuttleInner, tapeBand);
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
          o.receiveShadow = true;
          if (o.material) {
            o.material.metalness = 0.0;
            o.material.roughness = Math.max(0.70, o.material.roughness ?? 0.78);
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
    // 2. Service Judge seated FLUSH on low judge chair Cube.007 (0.58m - 0.52m pelvis height = 0.06m!)
    spawnOfficial(3.85, 0.06, 0.0, -Math.PI / 2, 'SeatedOfficial', false);
    // 3. Two Baseline Line Judges standing firmly on floor (y = 0.00m) behind opponent baseline!
    spawnOfficial(-2.9, 0.0, 7.65, Math.PI, 'StandLineJudge', false);
    spawnOfficial(2.9, 0.0, 7.65, Math.PI, 'StandLineJudge', false);
    this.scene.add(officialsGroup);

    // 4. 320+ Meshy-style Expressive Seated Spectators across Side & Far Stands (5 InstancedMesh draw calls!)
    if (!this.assets.spectator) return;
    let bodyGeo = null, pantsGeo = null, headGeo = null, hairGeo = null, seatGeo = null;
    this.assets.spectator.scene.traverse(o => {
      if (!o.isMesh) return;
      const n = o.name.toLowerCase();
      if (n.includes('body')) bodyGeo = o.geometry.clone();
      else if (n.includes('pants')) pantsGeo = o.geometry.clone();
      else if (n.includes('head')) headGeo = o.geometry.clone();
      else if (n.includes('hair')) hairGeo = o.geometry.clone();
      else if (n.includes('seat')) seatGeo = o.geometry.clone();
    });
    if (!bodyGeo || !headGeo || !hairGeo) return;

    const seats = [];
    for (const side of [-1, 1]) {
      for (let row = 0; row < 5; row++) {
        const x = side * (7.95 + row * 0.68);
        const y = 0.62 + row * 0.88;
        for (let z = -8.5; z <= 9.5; z += 0.92) {
          if (Math.random() < 0.14) continue;
          seats.push({ x, y, z: z + (Math.random() - 0.5) * 0.22, rotY: side < 0 ? -Math.PI / 2 : Math.PI / 2, phase: Math.random() * 6.28, scaleY: 0.94 + Math.random() * 0.14 });
        }
      }
    }
    for (let row = 0; row < 5; row++) {
      const z = 11.5 + row * 0.82;
      const y = 0.56 + row * 0.82;
      for (let x = -9.2; x <= 9.2; x += 0.86) {
        if (Math.random() < 0.12) continue;
        seats.push({ x: x + (Math.random() - 0.5) * 0.18, y, z, rotY: 0, phase: Math.random() * 6.28, scaleY: 0.94 + Math.random() * 0.14 });
      }
    }

    const count = seats.length;
    const bodyMat  = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.84, metalness: 0.0 });
    const pantsMat = new THREE.MeshStandardMaterial({ color: 0x263c5e, roughness: 0.88, metalness: 0.0 });
    const headMat  = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.66, metalness: 0.0 });
    const hairMat  = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.76, metalness: 0.0 });
    const seatMat  = new THREE.MeshStandardMaterial({ color: 0x1a4ea8, roughness: 0.55, metalness: 0.05 });
    const bodyInst  = new THREE.InstancedMesh(bodyGeo, bodyMat, count);
    const pantsInst = pantsGeo ? new THREE.InstancedMesh(pantsGeo, pantsMat, count) : null;
    const headInst  = new THREE.InstancedMesh(headGeo, headMat, count);
    const hairInst  = new THREE.InstancedMesh(hairGeo, hairMat, count);
    const seatInst  = seatGeo ? new THREE.InstancedMesh(seatGeo, seatMat, count) : null;

    // Cozy realistic casual fan shirts (inspired by Meshy crowd palette, toned cleanly for dark BWF theater!)
    const clothes = [0xd96b52, 0x3b7a6c, 0x5084b8, 0xc8a962, 0x9b7bb8, 0xd4d0c5, 0x344663, 0xb85c6f, 0x456b4d, 0x566278, 0xc47e43, 0x2b3a54];
    const skins   = [0xf0c29e, 0xe4b089, 0xd09568, 0xf2caa8, 0xc28a60];
    const hairs   = [0x151210, 0x241c17, 0x35251a, 0x1c1918, 0x4b3626, 0x9ca3af];
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const s = seats[i];
      dummy.position.set(s.x, s.y, s.z);
      dummy.rotation.set(0, s.rotY, 0);
      dummy.scale.set(1, s.scaleY, 1);
      dummy.updateMatrix();
      bodyInst.setMatrixAt(i, dummy.matrix);
      if (pantsInst) pantsInst.setMatrixAt(i, dummy.matrix);
      headInst.setMatrixAt(i, dummy.matrix);
      hairInst.setMatrixAt(i, dummy.matrix);
      if (seatInst) {
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        seatInst.setMatrixAt(i, dummy.matrix);
      }
      col.setHex(clothes[i % clothes.length]).multiplyScalar(0.72 + Math.random() * 0.24);
      bodyInst.setColorAt(i, col);
      col.setHex(skins[i % skins.length]).multiplyScalar(0.84);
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
    c.width = 1024; c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = theme.ledBg;
    ctx.fillRect(0, 0, 1024, 128);
    ctx.fillStyle = theme.ledAccent;
    ctx.fillRect(0, 0, 1024, 10);
    ctx.fillRect(0, 118, 1024, 10);
    ctx.fillStyle = theme.ledText;
    ctx.font = '900 40px "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(theme.banner, 512, 66);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    return tex;
  }

  applyArenaTheme(idx) {
    this.arenaThemeIdx = ((idx % ARENA_THEMES.length) + ARENA_THEMES.length) % ARENA_THEMES.length;
    const theme = ARENA_THEMES[this.arenaThemeIdx];
    this.scene.background = new THREE.Color(theme.bgHex);
    this.scene.fog = new THREE.FogExp2(theme.bgHex, 0.015);
    if (this.keyLight) this.keyLight.intensity = theme.keyInt;

    const ledTex = this.buildLedBannerTexture(theme);
    if (this.arenaScene) {
      this.arenaScene.traverse(o => {
        if (!o.isMesh || !o.material) return;
        const m = o.material;
        const name = (m.name || o.name || '').toLowerCase();
        if (name.includes('arenawall') || o.name === 'Arena_OuterFloor') {
          m.color = new THREE.Color(theme.wallHex);
          m.roughness = 0.96;
          m.metalness = 0.0;
          if ('envMapIntensity' in m) m.envMapIntensity = 0.08;
        } else if (name.includes('stadiumcrowd') || o.name.startsWith('Crowd_')) {
          m.color = new THREE.Color(theme.crowdTint);
          m.roughness = 0.95;
          if ('envMapIntensity' in m) m.envMapIntensity = 0.12;
        } else if (name.includes('courtsurface') || o.name === 'Court_Floor') {
          m.color = new THREE.Color(theme.courtTint);
          m.roughness = 0.74;
          if ('envMapIntensity' in m) m.envMapIntensity = 0.22;
        } else if (name.includes('adboardled') || o.name.startsWith('AdBoard_')) {
          m.map = ledTex;
          m.color = new THREE.Color(0xffffff);
          m.emissiveMap = ledTex;
          m.emissive = new THREE.Color(0xffffff);
          m.emissiveIntensity = 0.65;
          m.needsUpdate = true;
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

  cycleMoveAssist() {
    if (this.footworkAssist <= 0.05) this.footworkAssist = 0.55;
    else if (this.footworkAssist < 0.80) this.footworkAssist = 0.85;
    else this.footworkAssist = 0;
    localStorage.setItem('bp_assist_v3', this.footworkAssist);
    this.refreshSettingsUI();
    const label = this.footworkAssist <= 0.05 ? 'TẮT (Tự điều khiển 100%)' : (this.footworkAssist > 0.80 ? 'MẠNH (chỉ hỗ trợ khi bấm di chuyển)' : 'VỪA (chỉ hỗ trợ khi bấm di chuyển)');
    this.showToast(`Move Assist: ${label}`);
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
    $('btn-mp-lobby').onclick = () => { this.sound.play('click'); this.social.renderUI(); this.social.pingAllFriends(); showOnly('mp-lobby-screen'); };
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
    // Delegated clicks for Friend Requests, Invites & Friend List actions
    if ($('mp-lobby-screen')) $('mp-lobby-screen').addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      if (btn.dataset.acceptReq) { this.sound.play('click'); this.social.acceptFriendRequest(btn.dataset.acceptReq); }
      else if (btn.dataset.rejectReq) { this.sound.play('click'); this.social.rejectFriendRequest(btn.dataset.rejectReq); }
      else if (btn.dataset.invPvp) { this.sound.play('click'); this.social.inviteFriend(btn.dataset.invPvp, '1v1'); }
      else if (btn.dataset.invCoop) { this.sound.play('click'); this.social.inviteFriend(btn.dataset.invCoop, 'coop2v2'); }
      else if (btn.dataset.resendReq) { this.sound.play('click'); this.social.addFriend(btn.dataset.resendReq); }
      else if (btn.dataset.delFriend) { this.sound.play('click'); this.social.removeFriend(btn.dataset.delFriend); }
      else if (btn.dataset.joinInvite) { this.sound.play('click'); this.social.joinRoom(btn.dataset.joinInvite, btn.dataset.host || null); }
    });
    $('btn-career').onclick = () => { this.sound.play('click'); this.renderCareer(); showOnly('career-screen'); };
    $('btn-training').onclick = () => { this.sound.play('click'); showOnly('training-screen'); };
    $('btn-shop').onclick = () => { this.sound.play('click'); this.renderShop(); showOnly('shop-screen'); };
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
    $('btn-pause-sfx').onclick = () => { $('btn-toggle-sfx').click(); };
    $('btn-pause-menu').onclick = () => { this.sound.play('click'); this.setPaused(false); this.showMenu(); };
    $('btn-skip-replay').addEventListener('click', e => { e.stopPropagation(); this.finishPointReplay(); });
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
    const onChalTrigger = (e) => { if (e) { e.preventDefault(); e.stopPropagation(); } this.triggerHawkEye(); };
    $('btn-challenge').addEventListener('pointerdown', onChalTrigger);
    $('btn-challenge').addEventListener('click', onChalTrigger);
    $('btn-replay').onclick = () => this.startMatch(this.mode, this.difficulty, this.tourIdx);
    $('btn-next-ko').onclick = () => { this.renderKnockout(); showOnly('knockout-screen'); };
    $('btn-end-menu').onclick = () => this.showMenu();

    // Pro Shop 3-tab switcher (Stats 1-99 / Real Rackets / Custom Athlete Creator)
    document.querySelectorAll('[data-shop-tab]').forEach(tabBtn => {
      tabBtn.onclick = () => {
        this.sound.play('click');
        this.activeShopTab = tabBtn.dataset.shopTab;
        document.querySelectorAll('[data-shop-tab]').forEach(b => b.classList.toggle('active', b === tabBtn));
        document.querySelectorAll('.shop-pane').forEach(p => p.classList.remove('active'));
        const pane = document.getElementById('shop-pane-' + this.activeShopTab);
        if (pane) pane.classList.add('active');
        this.renderShop();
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

    // Synced Joystick Size Sliders (Settings + Pause ESC menu!)
    const bindJoySlider = (id) => {
      const el = $(id);
      if (!el) return;
      el.value = this.joystickScale;
      el.addEventListener('input', () => this.setJoystickScale(+el.value));
    };
    bindJoySlider('joy-size-settings');
    bindJoySlider('joy-size-pause');
    this.setJoystickScale(this.joystickScale);
    if ($('btn-test-smash')) $('btn-test-smash').onclick = () => { this.sound.init(); this.sound.playHit('JumpSmash', false, 0, 1.0, false); };
    if ($('btn-test-drop')) $('btn-test-drop').onclick = () => { this.sound.init(); this.sound.playHit('Drop', false, 0, 1.0, false); };

    // SLEEK CIRCULAR BADMINTON 27 ACTION BUTTONS (Zero-Lag Tap <120ms + Dynamic Charge Gauge on Hold!)
    const dragHint = $('drag-gesture-hint');
    document.querySelectorAll('.circle-btn').forEach(btn => {
      let pid = null, sx = 0, sy = 0, isDragUp = false;
      btn.addEventListener('pointerdown', e => {
        e.preventDefault();
        e.stopPropagation();
        pid = e.pointerId;
        sx = e.clientX; sy = e.clientY;
        isDragUp = false;
        btn.setPointerCapture(e.pointerId);
        btn.classList.add('charging');
        this.dragAimBias.set(0, 0);
        if (this.human && this.isRallyActive && !this.waitingPlayerServe) {
          this.powerGauge.startCharge(btn.dataset.shot, this.human.stamina);
        }
      });
      btn.addEventListener('pointermove', e => {
        if (pid !== e.pointerId) return;
        e.preventDefault();
        e.stopPropagation();
        const dx = e.clientX - sx;
        const dy = e.clientY - sy;
        this.dragAimBias.set(THREE.MathUtils.clamp(dx / 60, -1, 1), THREE.MathUtils.clamp(-dy / 60, -1, 1));
        isDragUp = (dy < -24);
        btn.classList.toggle('drag-up-ready', isDragUp);
        if (isDragUp) {
          dragHint.textContent = btn.dataset.dragLabel || '↑ KỸ THUẬT CAO!';
          dragHint.style.display = 'block';
        } else {
          dragHint.style.display = 'none';
        }
      });
      const release = e => {
        if (pid !== e.pointerId) return;
        pid = null;
        btn.classList.remove('charging', 'drag-up-ready');
        dragHint.style.display = 'none';
        const pRes = this.powerGauge.releaseCharge(this.human ? this.human.stamina : 100);
        this.onPlayerCircularShot(btn.dataset.shot, isDragUp, pRes);
        this.dragAimBias.set(0, 0);
      };
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
    });

    // Touch Joystick (Deadzone + Smooth Analog Curve — Zero Teleport!)
    const jZone = $('joystick-zone');
    const jBg = $('joystick-bg');
    const jKnob = $('joystick-knob');
    let jPid = null;
    const updateJoy = (cx, cy) => {
      const r = jBg.getBoundingClientRect();
      const dx = cx - (r.left + r.width / 2);
      const dy = cy - (r.top + r.height / 2);
      const maxR = Math.max(36, r.width * 0.42);
      const dist = Math.hypot(dx, dy);
      const clampedDist = Math.min(dist, maxR);
      const nx = dist > 0.001 ? dx / dist : 0;
      const ny = dist > 0.001 ? dy / dist : 0;
      jKnob.style.transform = `translate(${nx * clampedDist}px, ${ny * clampedDist}px)`;
      const rawMag = clampedDist / maxR;
      const deadzone = 0.12;
      if (rawMag <= deadzone) {
        this.joystickVec.set(0, 0);
      } else {
        const curved = Math.pow((rawMag - deadzone) / (1 - deadzone), 1.35);
        this.joystickVec.set(nx * curved, -ny * curved);
      }
    };
    jZone.addEventListener('pointerdown', e => { e.preventDefault(); jPid = e.pointerId; jZone.setPointerCapture(e.pointerId); updateJoy(e.clientX, e.clientY); });
    jZone.addEventListener('pointermove', e => { if (jPid === e.pointerId) { e.preventDefault(); updateJoy(e.clientX, e.clientY); } });
    const endJoy = e => { if (jPid === e.pointerId) { jPid = null; jKnob.style.transform = 'translate(0,0)'; this.joystickVec.set(0, 0); } };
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
      if (this.isPaused) return;
      if (this.replayActive && (code === 'Space' || code === 'Enter')) {
        e.preventDefault();
        this.finishPointReplay();
        return;
      }
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) e.preventDefault();
      this.keys[code] = true;
      if (!document.getElementById('hud-screen').classList.contains('active')) return;
      if (e.repeat) return;
      let btnType = null, dragUp = e.shiftKey;
      if (code === 'KeyJ' || code === 'Digit1') btnType = 'Clear';
      else if (code === 'KeyK' || code === 'Digit2') btnType = 'Drop';
      else if (code === 'KeyL' || code === 'Digit3') btnType = 'Smash';
      else if (code === 'Space' || code === 'KeyU') { btnType = 'Smash'; dragUp = true; }
      else if (code === 'KeyI' || code === 'KeyH' || code === 'Digit4') btnType = 'Drive';
      if (btnType) {
        if (this.waitingPlayerServe && !this.umpireToss) {
          this.onPlayerCircularShot(btnType, dragUp, null);
        } else {
          this.kbChargeKey = code;
          this.kbChargeBtn = btnType;
          this.kbChargeDrag = dragUp;
          if (this.human && this.isRallyActive) this.powerGauge.startCharge(btnType, this.human.stamina);
        }
      }
    });
    window.addEventListener('keyup', e => {
      const code = e.code;
      this.keys[code] = false;
      if (this.kbChargeKey && code === this.kbChargeKey) {
        const btnType = this.kbChargeBtn, dragUp = this.kbChargeDrag;
        this.kbChargeKey = null; this.kbChargeBtn = null;
        const pRes = this.powerGauge.releaseCharge(this.human ? this.human.stamina : 100);
        this.onPlayerCircularShot(btnType, dragUp, pRes);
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
    const clamped = Math.max(70, Math.min(150, Math.round(pct)));
    this.joystickScale = clamped;
    localStorage.setItem('bp_joy_scale', clamped);
    document.documentElement.style.setProperty('--joy-scale', (clamped / 100).toFixed(2));
    ['joy-size-settings', 'joy-size-pause'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = clamped;
      const vl = document.getElementById(id + '-val');
      if (vl) vl.textContent = `${clamped}%`;
    });
  }

  replaceShuttlecock(allowDuringPause = false) {
    const en = (this.lang === 'en');
    // Official BWF Shuttle Change Rule:
    // Allowed between points when wear <= 50%, emergency swap <= 10%, OR anytime from Pause menu!
    if (this.shuttleWear > 50 && !allowDuringPause) {
      this.showToast(en
        ? `Shuttle is still fresh (${Math.round(this.shuttleWear)}%)! Change allowed at ≤ 50%.`
        : `Cầu còn tốt (${Math.round(this.shuttleWear)}%)! Chỉ được xin đổi khi cầu ≤ 50%.`);
      return;
    }
    if (this.isRallyActive && this.shuttleWear > 10 && !allowDuringPause) {
      this.showToast(en ? 'Wait until the rally ends to change shuttle!' : 'Chờ hết pha cầu (điểm xong) mới được đổi cầu mới!');
      return;
    }
    if (this.umpireToss) return; // Already animating exchange!
    if (this.replayActive) this.finishPointReplay();
    this.shuttleWear = 100;
    if (this.shuttleInnerRef) this.shuttleInnerRef.scale.setScalar(1.68);
    if (this.shuttleFeatherMat) this.shuttleFeatherMat.color.setHex(0xfbfdff);
    this.sound.play('click', 0.8);
    this.showToast(en ? '🏸 Umpire tossing a fresh feather shuttlecock...' : '🏸 Trọng tài chính đang tung cầu lông vũ mới cho bạn...', 2200);

    // Launch Full 1.85s 3-Phase Cinematic Exchange (Umpire arm raise -> High Arc Toss -> Player Catch!)
    if (this.human && this.tossShuttleObj) {
      const pPos = this.human.root.position;
      this.umpireToss = {
        elapsed: 0,
        dur: 1.85,
        tossedSound: false,
        caughtSound: false,
        playerRequested: false,
        playerCaught: false,
        savedRotY: this.human.targetBodyRotY,
        start: new THREE.Vector3(-3.42, 2.52, 0.06),
        end: new THREE.Vector3(pPos.x + 0.18, 1.32, pPos.z + 0.22)
      };
      // Turn player toward Chair Umpire (-3.85, 0) & wave hand up to request shuttle!
      const dxU = -3.85 - pPos.x;
      const dzU = 0.0 - pPos.z;
      this.human.targetBodyRotY = Math.atan2(dxU, dzU);
      this.human.playStrokeAnim('ForehandDrive', false, 0.85, 'forehand');
      this.tossShuttleObj.position.copy(this.umpireToss.start);
      this.tossShuttleObj.scale.setScalar(1.38); // Slightly boosted during toss so clearly visible on mobile!
      this.tossShuttleObj.visible = true;
      if (this.shuttleObj) this.shuttleObj.visible = false; // Hide old shuttle while Umpire tosses fresh one!
    }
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
    setT('#btn-shop .mc-title', 'shopTitle'); setT('#btn-shop .mc-sub', 'shopSub');
    setT('#btn-settings .mc-title', 'settingsTitle');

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
    setT('#btn-test-smash', 'testSmash'); setT('#btn-test-drop', 'testDrop');
    setH('.controls-help', 'controlsHelp');

    // HUD & Action Pad & BWF Speed Box
    setT('.bwf-team.p1 .team-code', 'you');
    const oppLbl = document.getElementById('label-opp');
    if (oppLbl && (oppLbl.textContent === 'ĐỐI THỦ' || oppLbl.textContent === 'OPP')) oppLbl.textContent = t('opp', l);
    const shLbl = document.querySelectorAll('.micro-meter span')[1];
    if (shLbl && shLbl.firstChild) shLbl.firstChild.nodeValue = t('shuttleLbl', l) + ' ';
    setT('#btn-change-shuttle', 'changeShuttle');
    setT('#bh-indicator', 'bhBadge');
    setT('#bwf-speed-lbl', 'speedLbl');
    const repPill = document.querySelector('.replay-pill');
    if (repPill) repPill.innerHTML = `<span class="rec-dot"></span> ${t('replayPill', l)}`;
    setT('#btn-skip-replay', 'skipReplay');
    setT('.circle-btn.smash .c-title', 'btnSmash'); setT('.circle-btn.smash .c-sub', 'btnSmashSub');
    setT('.circle-btn.clear .c-title', 'btnClear'); setT('.circle-btn.clear .c-sub', 'btnClearSub');
    setT('.circle-btn.drop .c-title', 'btnDrop'); setT('.circle-btn.drop .c-sub', 'btnDropSub');
    setT('.circle-btn.drive .c-title', 'btnDrive'); setT('.circle-btn.drive .c-sub', 'btnDriveSub');

    // Pause & End
    setT('#pause-screen .bwf-badge', 'pauseBadge');
    setT('#pause-screen h1', 'pauseTitle');
    setT('#btn-pause-resume', 'pauseResume'); setT('#btn-pause-restart', 'pauseRestart');
    setT('#btn-pause-shuttle', 'pauseShuttle'); setT('#btn-pause-cam', 'pauseCam'); setT('#btn-pause-menu', 'pauseMenu');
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
    const pSfx = document.getElementById('btn-pause-sfx');
    if (pSfx) pSfx.textContent = (l === 'en' ? 'AUDIO: ' : 'ÂM THANH: ') + (this.sound.enabled ? t('on', l) : t('off', l));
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

    this.athletes.forEach(a => this.scene.remove(a.root));
    this.athletes = [];

    const demoAttrs = { moveSpeed: 4.5, smashPower: 1.05, netPrecision: 1.15, staminaRecovery: 1.15, maxStamina: 120 };
    const cust = Save.customAthlete;
    const pKey = ATHLETE_KEYS[(cust.baseIdx ?? Save.athleteIdx) % 4];
    const oppKey = pKey === 'Athlete_Male_Blue' ? 'Athlete_Male_Red' : 'Athlete_Male_Blue';
    const a1 = new AthleteActor(this.assets[pKey], this.assets.racket.scene, -1, false, demoAttrs);
    a1.applyCustomAppearance(cust);
    a1.applyRacketVisual(RACKET_TIERS[Save.racketTier]);
    const a2 = new AthleteActor(this.assets[oppKey], this.assets.racket.scene, 1, false, demoAttrs);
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
    const box = document.getElementById('career-list');
    const en = (this.lang === 'en');
    box.innerHTML = '';
    TOURNAMENTS.forEach((tr, idx) => {
      const unlocked = idx <= Save.unlockedTour;
      const b = document.createElement('button');
      b.className = 'btn ' + (unlocked ? 'blue' : 'dark');
      b.disabled = !unlocked;
      b.innerHTML = `${tr.name}<small>vs ${tr.opp} • +${tr.coins} ${en ? 'Coins' : 'Xu'}</small>`;
      b.onclick = () => { this.sound.play('click'); this.startMatch('Career', tr.diff, idx); };
      box.appendChild(b);
    });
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
          this.showToast(en ? `Equipped ${sh.name}!` : `Đã mang giày ${sh.name}!`);
          this.renderShop();
        } else if (Save.coins >= sh.cost) {
          Save.coins -= sh.cost;
          Save.addOwnedShoe(idx);
          Save.shoeTier = idx;
          this.sound.play('win');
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
        const b = document.createElement('button');
        b.className = 'btn ' + cls;
        b.innerHTML = `${label} (${lvl}/99)<small>${lvl >= 99 ? 'MAX (99/99)' : `${en ? 'Upgrade' : 'Nâng cấp'}: ${cost} ${cUnit}`}</small>`;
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

    // TAB 3: FULL CUSTOM ATHLETE CREATOR (Name, Flag, Base, Height, Build, Jersey, Skin, Headband, 5 3D Accessories!)
    const cForm = document.getElementById('custom-athlete-form');
    if (cForm) {
      const c = Save.customAthlete;
      const updateCustom = (patch, rebuildDemo = true) => {
        Save.setCustomAthlete(patch);
        this.sound.play('click');
        if (rebuildDemo && this.isMenuDemo) this.startMenuExhibition();
        this.renderShop();
      };
      cForm.innerHTML = `
        <div class="ca-section">
          <div class="ca-lbl">${en ? 'ATHLETE NAME & FLAG' : 'TÊN VĐV & QUỐC KỲ'}</div>
          <div style="display:flex;gap:6px;">
            <input type="text" id="ca-name-inp" class="mp-input" maxlength="14" value="${(c.name || '').replace(/"/g, '&quot;')}" placeholder="${en ? 'Your pro name...' : 'Nhập tên VĐV của bạn...'}" />
            <button class="btn-mini green" id="ca-save-name">${en ? 'SAVE' : 'LƯU'}</button>
          </div>
          <div class="chip-row" id="ca-flags">
            ${CUSTOM_FLAGS.map(fl => `<button class="chip-btn ${c.flag === fl ? 'active' : ''}" data-flag="${fl}">${fl}</button>`).join('')}
          </div>
          <div class="ca-lbl" style="margin-top:4px;">${en ? 'BASE MODEL / GENDER' : 'DÁNG NGƯỜI GỐC (NAM / NỮ)'}</div>
          <div class="chip-row" id="ca-bases">
            ${ATHLETE_NAMES.map((nm, i) => `<button class="chip-btn ${(c.baseIdx ?? 0) === i ? 'active' : ''}" data-base="${i}">${nm}</button>`).join('')}
          </div>
        </div>

        <div class="ca-section">
          <div class="ca-lbl">${en ? 'BODY PROPORTIONS' : 'CHIỀU CAO & THỂ HÌNH'}</div>
          <label class="mixer-row">
            <span>${en ? 'Height' : 'Chiều cao'}</span>
            <input type="range" id="ca-height" min="162" max="196" step="1" value="${c.heightCm || 178}" />
            <b id="ca-height-val">${c.heightCm || 178}cm</b>
          </label>
          <label class="mixer-row">
            <span>${en ? 'Build' : 'Thể hình'}</span>
            <input type="range" id="ca-build" min="90" max="112" step="2" value="${Math.round((c.build || 1.0) * 100)}" />
            <b id="ca-build-val">${Math.round((c.build || 1.0) * 100)}%</b>
          </label>
          <div class="ca-lbl" style="margin-top:2px;">${en ? 'SKIN TONE' : 'MÀU DA'}</div>
          <div class="chip-row" id="ca-skins">
            ${CUSTOM_SKINS.map((sk, i) => `<button class="chip-btn ${(c.skinIdx || 0) === i ? 'active' : ''}" data-skin="${i}">${sk.name}</button>`).join('')}
          </div>
        </div>

        <div class="ca-section">
          <div class="ca-lbl">${en ? 'CUSTOM JERSEY COLOR' : 'MÀU ÁO ĐẤU TÙY CHỈNH'}</div>
          <div class="swatch-row" id="ca-jerseys">
            ${CUSTOM_JERSEYS.map((j, i) => `<button class="swatch-btn ${c.jerseyHex === j.hex ? 'active' : ''}" data-jidx="${i}" title="${j.name}" style="background:${j.hex || 'linear-gradient(135deg,#d92626,#1d6fe8,#e8a416)'};"></button>`).join('')}
          </div>
          <div class="ca-lbl" style="margin-top:4px;">${en ? 'HEADBAND COLOR' : 'MÀU BĂNG TRÁN'}</div>
          <div class="swatch-row" id="ca-bands">
            ${CUSTOM_BANDS.map(hex => `<button class="swatch-btn ${c.headbandHex === hex ? 'active' : ''}" data-bhex="${hex}" style="background:${hex};"></button>`).join('')}
          </div>
        </div>

        <div class="ca-section">
          <div class="ca-lbl">${en ? '3D PRO ACCESSORIES' : 'PHỤ KIỆN 3D THI ĐẤU'}</div>
          <div class="ca-toggle-grid">
            <button class="chip-btn ${c.headband !== false ? 'active' : ''}" data-acc="headband">${c.headband !== false ? '✓ ' : ''}${en ? 'Headband' : 'Băng trán'}</button>
            <button class="chip-btn ${c.glasses ? 'active' : ''}" data-acc="glasses">${c.glasses ? '✓ ' : ''}${en ? 'Sports Glasses' : 'Kính thể thao'}</button>
            <button class="chip-btn ${c.wristbands ? 'active' : ''}" data-acc="wristbands">${c.wristbands ? '✓ ' : ''}${en ? 'Wristbands' : 'Băng cổ tay'}</button>
            <button class="chip-btn ${c.armSleeve ? 'active' : ''}" data-acc="armSleeve">${c.armSleeve ? '✓ ' : ''}${en ? 'Arm Sleeve' : 'Ống tay bảo hộ'}</button>
            <button class="chip-btn ${c.kneeBrace ? 'active' : ''}" data-acc="kneeBrace">${c.kneeBrace ? '✓ ' : ''}${en ? 'Knee Brace' : 'Băng gối'}</button>
          </div>
          <button class="btn primary small-btn" id="ca-apply-btn" style="margin-top:4px;">${en ? '✓ APPLY & PREVIEW ON COURT' : '✓ ÁP DỤNG & XEM TRÊN SÂN'}</button>
        </div>
      `;

      cForm.querySelector('#ca-save-name').onclick = () => {
        const val = cForm.querySelector('#ca-name-inp').value.trim().slice(0, 14);
        updateCustom({ name: val }, false);
        this.showToast(en ? `Athlete name saved: ${val || 'YOU'}` : `Đã lưu tên VĐV: ${val || 'BẠN'}`);
      };
      cForm.querySelectorAll('[data-flag]').forEach(b => b.onclick = () => updateCustom({ flag: b.dataset.flag }, false));
      cForm.querySelectorAll('[data-base]').forEach(b => b.onclick = () => updateCustom({ baseIdx: +b.dataset.base }, true));
      cForm.querySelectorAll('[data-skin]').forEach(b => b.onclick = () => updateCustom({ skinIdx: +b.dataset.skin }, true));
      cForm.querySelectorAll('[data-jidx]').forEach(b => b.onclick = () => updateCustom({ jerseyHex: CUSTOM_JERSEYS[+b.dataset.jidx].hex }, true));
      cForm.querySelectorAll('[data-bhex]').forEach(b => b.onclick = () => updateCustom({ headbandHex: b.dataset.bhex, headband: true }, true));
      cForm.querySelectorAll('[data-acc]').forEach(b => b.onclick = () => {
        const key = b.dataset.acc;
        const cur = key === 'headband' ? (c.headband !== false) : !!c[key];
        updateCustom({ [key]: !cur }, true);
      });
      const hSl = cForm.querySelector('#ca-height'), hVl = cForm.querySelector('#ca-height-val');
      hSl.oninput = () => { hVl.textContent = `${hSl.value}cm`; };
      hSl.onchange = () => updateCustom({ heightCm: +hSl.value }, true);
      const bSl = cForm.querySelector('#ca-build'), bVl = cForm.querySelector('#ca-build-val');
      bSl.oninput = () => { bVl.textContent = `${bSl.value}%`; };
      bSl.onchange = () => updateCustom({ build: (+bSl.value) / 100 }, true);
      cForm.querySelector('#ca-apply-btn').onclick = () => {
        const val = cForm.querySelector('#ca-name-inp').value.trim().slice(0, 14);
        Save.setCustomAthlete({ name: val });
        this.sound.play('win');
        if (this.isMenuDemo) this.startMenuExhibition();
        this.showToast(en ? '✓ Custom Athlete applied to 3D court!' : '✓ Đã áp dụng nhân vật tùy chỉnh lên sân 3D!');
      };
    }
  }

  startMatch(mode, diff, tourIdx) {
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

    this.athletes.forEach(a => this.scene.remove(a.root));
    this.athletes = [];

    const cust = Save.customAthlete;
    const pKey = ATHLETE_KEYS[(cust.baseIdx ?? Save.athleteIdx) % 4];
    const oppKey = mode === 'Career' ? TOURNAMENTS[tourIdx].model : (pKey === 'Athlete_Male_Blue' ? 'Athlete_Male_Red' : 'Athlete_Male_Blue');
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

    this.human = new AthleteActor(this.assets[pKey], this.assets.racket.scene, -1, true, Save.getAttributes());
    this.human.applyCustomAppearance(cust);
    this.human.applyRacketVisual(RACKET_TIERS[Save.racketTier]);
    this.opp1 = new AthleteActor(this.assets[oppKey], this.assets.racket.scene, 1, false, diffStats);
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
    if (doubles) {
      const p2 = new AthleteActor(this.assets[ATHLETE_KEYS[(Save.athleteIdx + 2) % 4]], this.assets.racket.scene, -1, false, diffStats);
      p2.isDoublesPartner = true; p2.isFrontDoubles = true; p2.primaryOpp = this.opp1;
      const o2 = new AthleteActor(this.assets[ATHLETE_KEYS[(Save.athleteIdx + 3) % 4]], this.assets.racket.scene, 1, false, diffStats);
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
    this.shuttleWear = 100;
    this.trainHits = 0; this.trainAttempts = 0;

    const p1Lbl = document.querySelector('.bwf-team.p1 .team-code');
    if (p1Lbl) {
      const custN = Save.customAthlete;
      p1Lbl.textContent = custN.name ? `${custN.flag || ''} ${custN.name.toUpperCase()}`.trim() : `${custN.flag || ''} ${t('you', this.lang)}`.trim();
    }
    const pingEl = document.getElementById('hud-ping-badge');
    if (pingEl) pingEl.style.display = 'none';
    document.getElementById('label-opp').textContent = mode === 'Career'
      ? TOURNAMENTS[tourIdx].opp.toUpperCase()
      : (mode === 'Knockout' ? this.koBracket.opps[tourIdx].split(' ')[0].toUpperCase() : t('opp', this.lang));

    document.querySelectorAll('.overlay').forEach(el => el.classList.remove('active'));
    document.getElementById('hud-screen').classList.add('active');
    this.aimReticle.visible = true;
    this.trainingRing.visible = (mode === 'Training');
    this.impactMarker.visible = false;
    this.landingGroup.visible = false;

    this.refreshSettingsUI();
    this.refreshScoreboard();
    if (mode === 'Training') this.prepareTraining();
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
      lt: this.shuttleLastTeam,
      rid: this.netRallyId,
      svId: this._shuttleVersion || 0,
      sp: [+this.shuttlePos.x.toFixed(2), +this.shuttlePos.y.toFixed(2), +this.shuttlePos.z.toFixed(2)],
      sv: [+this.shuttleVel.x.toFixed(2), +this.shuttleVel.y.toFixed(2), +this.shuttleVel.z.toFixed(2)],
      sc: [this.playerScore, this.oppScore, this.playerSets, this.oppSets, this.servingTeam],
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
      snap.vt = +this.effectiveVt.toFixed(2);
      if (this.arenaWind) {
        snap.w = [+this.arenaWind.x.toFixed(3), +this.arenaWind.z.toFixed(3)];
      }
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
      stepShuttle(posObj, velObj, step, dragC);
      if (windX !== 0 || windZ !== 0) {
        const altFactor = THREE.MathUtils.clamp(posObj.y / 3.5, 0.15, 1.25);
        velObj.x += windX * altFactor * step;
        velObj.z += windZ * altFactor * step;
      }
      if (posObj.y <= 0.025) {
        posObj.y = 0.025;
        velObj.x = 0;
        velObj.y = 0;
        velObj.z = 0;
        break;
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
      hitter.playStrokeAnim(anim, ev.shot === 'JumpSmash', 1.32, ev.bh ? 'backhand' : 'forehand');
    }
    this.sound.playHit(ev.shot || 'Clear', !!ev.bh, this.shuttlePos.x, 0.9, false, this.shuttlePos.z);
    const spdVal = document.getElementById('bwf-speed-val');
    const spdBox = document.getElementById('bwf-speed-box');
    if (spdVal && ev.kmh) spdVal.textContent = `${ev.kmh}`;
    if (spdBox && ev.kmh) spdBox.classList.toggle('hot', ev.kmh >= 260 || ev.shot === 'JumpSmash' || ev.shot === 'Smash');
  }

  applyReliableNetEvent(eventData) {
    if (!this.isOnlineMatch || this.onlineIsHost || !eventData) return;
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
    } else if (eventData.kind === 'SERVE_RESET' && eventData.rid !== this._guestRallyId) {
      this._guestRallyId = eventData.rid;
      this.pendingInputs = [];
      this._reconcileOffset.set(0, 0);
      this._shuttleVisualOffset.set(0, 0, 0);
      this._guestShuttleVer = -1;
      this._optimisticShot = null;
      this.athletes.forEach(a => {
        if (!a) return;
        a.netInterpBuf = [];
        a._lastHostT = null;
      });
    } else if (eventData.kind === 'HIT' && eventData.ev) {
      if (eventData.svId != null && this._optimisticShot && eventData.svId !== this._optimisticShot.preSvId) {
        this._optimisticShot = null;
      }
      if (eventData.svId != null && eventData.svId !== this._guestShuttleVer && eventData.sp && eventData.sv) {
        this._guestShuttleVer = eventData.svId;
        if (eventData.vt) this._remoteVt = eventData.vt;
        const projP = { x: eventData.sp[0], y: eventData.sp[1], z: eventData.sp[2] };
        const projV = { x: eventData.sv[0], y: eventData.sv[1], z: eventData.sv[2] };
        const oneWaySec = THREE.MathUtils.clamp((this.social.pingMs != null ? this.social.pingMs * 0.5 : 0) / 1000, 0, NET_SHUTTLE_MAX_EXTRAP_SEC);
        if (oneWaySec > 0.002) {
          this._stepShuttleForward(projP, projV, oneWaySec, this._remoteVt, this._remoteWind.x, this._remoteWind.y);
        }
        const dispX = this.shuttlePos.x + this._shuttleVisualOffset.x;
        const dispY = this.shuttlePos.y + this._shuttleVisualOffset.y;
        const dispZ = this.shuttlePos.z + this._shuttleVisualOffset.z;
        this.shuttlePos.set(projP.x, projP.y, projP.z);
        this.shuttleVel.set(projV.x, projV.y, projV.z);
        this.shuttleInFlight = true;
        this._shuttleVersion = (this._shuttleVersion || 0) + 1;
        const hitter = this.athletes[eventData.ev.ai];
        if (hitter) this.shuttleLastTeam = hitter.teamSide;
        if (eventData.ev.shotId && eventData.ev.shotId === this._lastOptimisticShotId) {
          this._shuttleVisualOffset.set(dispX - projP.x, dispY - projP.y, dispZ - projP.z);
        } else {
          this._shuttleVisualOffset.set(0, 0, 0);
        }
      }
      if (eventData.ev.shotId && eventData.ev.shotId === this._lastOptimisticShotId) {
        this._optimisticShot = null;
        return;
      }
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
      tx = THREE.MathUtils.clamp(tx, -3.95, 3.95);
      tz = remAct.teamSide < 0 ? THREE.MathUtils.clamp(tz, -8.35, -0.38) : THREE.MathUtils.clamp(tz, 0.38, 8.35);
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
        const ex = THREE.MathUtils.clamp(last.x + last.vx * overSec, -3.95, 3.95);
        const ez = act.teamSide < 0
          ? THREE.MathUtils.clamp(last.z + last.vz * overSec, -8.35, -0.38)
          : THREE.MathUtils.clamp(last.z + last.vz * overSec, 0.38, 8.35);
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
    // Mark human-controlled remote slots and unify movement physics across Host and Guest
    room.slots.forEach(s => {
      const act = this._getActorBySlot(s.slot);
      if (act && s.id && !s.isAI) {
        act.isRemoteHuman = (s.slot !== 0);
        Object.assign(act.attrs, NET_ONLINE_PLAYER_STATS);
        act.stamina = act.attrs.maxStamina;
      }
    });
    const oppNames = room.slots.filter(s => s.team > 0 && s.id).map(s => s.name);
    const lblOpp = document.getElementById('label-opp');
    if (lblOpp) lblOpp.textContent = oppNames.length ? oppNames.join('/').slice(0, 12).toUpperCase() : (room.mode === 'coop2v2' ? 'BWF AI 2v2' : 'ĐỐI THỦ');
    const tag = room.mode === 'coop2v2' ? '🤝 CO-OP 2v2 ONLINE' : (isDoubles ? '🏆 ĐÁNH ĐÔI 2v2 ONLINE' : '⚔ ĐẤU 1v1 ONLINE');
    this.showBanner(`${tag} • PHÒNG ${room.code}`, '#4ee6ff');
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
    const actor = this._getActorBySlot(slot);
    if (!actor || !this.isRallyActive || !this.shuttleInFlight) return;
    if (this.shuttleLastTeam === actor.teamSide) return;
    // Reject shots belonging to an earlier rally
    if (cmd.rallyId != null && cmd.rallyId !== this.netRallyId) return;

    const now = performance.now();
    const estRTT = this.social.getSlotRTT(slot);
    const viewDelay = THREE.MathUtils.clamp(cmd.viewDelayMs || 0, 0, 100);
    let rewindMs = estRTT * 0.5;
    if (typeof cmd.hostTime === 'number' && Number.isFinite(cmd.hostTime)) {
      const rawAge = now - cmd.hostTime;
      if (rawAge > NET_MAX_SHOT_AGE_MS) return;
      if (rawAge >= -25 && rawAge <= NET_MAX_REWIND_MS + 120) {
        rewindMs = Math.max(0, rawAge) + viewDelay * 0.5;
      }
    }
    rewindMs = THREE.MathUtils.clamp(rewindMs, 0, NET_MAX_REWIND_MS);

    let shotType = cmd.baseBtn || 'Clear';
    if (cmd.baseBtn === 'Smash') shotType = cmd.isDragUp ? 'JumpSmash' : 'Smash';
    else if (cmd.baseBtn === 'Clear') shotType = cmd.isDragUp ? 'AttackClear' : 'Clear';
    else if (cmd.baseBtn === 'Drop') shotType = cmd.isDragUp ? 'NetShot' : 'Drop';
    else if (cmd.baseBtn === 'Drive') shotType = cmd.isDragUp ? 'DiveRescue' : 'Drive';

    // Check rewound state first for lag compensation, then bounded reported pose, then bounded high-ping client contact, then live state
    let hitChk = null;
    let contactShuttlePos = null;
    const repTol = Math.min(2.6, Math.max(NET_REMOTE_POS_REPORT_TOLERANCE, (estRTT / 1000) * 6.0));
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
      const rewoundChk = actor.checkPreciseHitboxAt(pastActor, pastActor.rotY, pastShuttle, shotType, 1.30);
      if (rewoundChk.canHit) {
        hitChk = rewoundChk;
        contactShuttlePos = pastShuttle;
      } else if (repPose) {
        const repDist = Math.hypot(repPose.x - pastActor.x, repPose.z - pastActor.z);
        if (repDist <= repTol) {
          const repChk = actor.checkPreciseHitboxAt(repPose, repRotY, pastShuttle, shotType, 1.30);
          if (repChk.canHit) {
            hitChk = repChk;
            contactShuttlePos = pastShuttle;
          }
        }
      }
    }
    if (!hitChk) {
      const liveChk = actor.checkPreciseHitbox(this.shuttlePos, shotType, 1.30);
      if (liveChk.canHit) {
        hitChk = liveChk;
      }
    }
    // High-ping / cross-device FPS-skew graceful acceptance: trust bounded shooter-side contact point
    if (!hitChk && repPose && Array.isArray(cmd.shuttlePos) && cmd.shuttlePos.length >= 3) {
      const cs = new THREE.Vector3(cmd.shuttlePos[0], cmd.shuttlePos[1], cmd.shuttlePos[2]);
      const onOwnHalf = cs.z * actor.teamSide > 0.05 && Math.abs(cs.z) <= 8.2 && Math.abs(cs.x) <= 4.3 && cs.y >= 0.12 && cs.y <= 3.45;
      const distLive = cs.distanceTo(this.shuttlePos);
      const distPast = pastShuttle ? cs.distanceTo(pastShuttle) : distLive;
      const maxSkew = Math.min(3.2, Math.max(1.25, (estRTT / 1000) * 7.5 + 0.6));
      if (onOwnHalf && Math.min(distLive, distPast) <= maxSkew) {
        const clientChk = actor.checkPreciseHitboxAt(repPose, repRotY, cs, shotType, 1.38);
        if (clientChk.canHit) {
          hitChk = clientChk;
          contactShuttlePos = cs;
        }
      }
    }
    if (!hitChk) return;

    const oppSide = -actor.teamSide;
    const hw = (this.mode === 'Doubles' ? COURT.HALF_W_DOUBLES : COURT.HALF_W_SINGLES) - 0.28;
    const tx = -(cmd.aimX || 0) * hw * (actor.teamSide < 0 ? 1 : -1);
    let tz = 5.65;
    if (hitChk.resolvedShot === 'NetShot') tz = 1.0;
    else if (hitChk.resolvedShot === 'Drop') tz = 1.68;
    else if (hitChk.resolvedShot === 'JumpSmash') tz = 3.4;
    else if (hitChk.resolvedShot === 'Smash') tz = 4.1;
    else if (hitChk.resolvedShot === 'Drive') tz = 4.65;
    this.executeStroke(actor, hitChk.resolvedShot, new THREE.Vector3(tx, 0, tz * oppSide), cmd.powerResult || null, contactShuttlePos, cmd.shotId || null);
  }

  applyOnlineSnapshot(snap) {
    if (!this.isOnlineMatch || this.onlineIsHost || !snap) return;
    const recvTime = performance.now();
    const rallyChanged = snap.rid != null && snap.rid !== this._guestRallyId;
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
    const isNewShuttleLaunch = rallyChanged || incomingSvId !== this._guestShuttleVer || !!(snap.ev && snap.ev.kind !== 'serve');
    if (this._optimisticShot) {
      const confirmedByHost = incomingSvId !== this._optimisticShot.preSvId || (snap.ev && snap.ev.shotId === this._optimisticShot.shotId);
      const expired = recvTime > this._optimisticShot.until || !snap.r;
      if (confirmedByHost || expired) {
        this._optimisticShot = null;
      }
    }

    this.isRallyActive = !!snap.r;
    if (!this._optimisticShot) {
      this.shuttleInFlight = !!snap.f;
      this.shuttleLastTeam = snap.lt ?? this.shuttleLastTeam;
    }

    let ageMs = this.social.pingMs != null ? (this.social.pingMs * 0.5) : 0;
    if (snap.t != null && this.social.isClockSynced()) {
      ageMs = this.social.getHostTimeNow() - snap.t;
    }
    const ageSec = THREE.MathUtils.clamp(ageMs / 1000, 0, NET_SHUTTLE_MAX_EXTRAP_SEC);
    if (snap.vt) this._remoteVt = snap.vt;
    if (snap.w) this._remoteWind.set(snap.w[0], snap.w[1]);

    const sp = snap.sp, sv = snap.sv;
    // Ignore stale pre-hit shuttle snapshots while optimistic local hit is awaiting Host confirmation
    if (sp && sv && !this._optimisticShot) {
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

      if (isNewShuttleLaunch || !this.shuttleInFlight || err > NET_SHUTTLE_SNAP_ERR) {
        this._guestShuttleVer = incomingSvId;
        this.shuttlePos.copy(this._tmpProj);
        this.shuttleVel.set(projV.x, projV.y, projV.z);
        this._shuttleVersion = (this._shuttleVersion || 0) + 1;
        // Smooth blend when confirming our own optimistic shot instead of snapping harshly
        if (snap.ev && snap.ev.shotId && snap.ev.shotId === this._lastOptimisticShotId && err <= 1.6) {
          this._shuttleVisualOffset.set(dispX - projP.x, dispY - projP.y, dispZ - projP.z);
        } else {
          this._shuttleVisualOffset.set(0, 0, 0);
        }
      } else if (err > NET_SHUTTLE_SOFT_ERR) {
        // Gentle mid-flight drift correction preserves glass-smooth 60 FPS trajectory
        this.shuttlePos.lerp(this._tmpProj, 0.14);
        this.shuttleVel.lerp(this._tmpDir.set(projV.x, projV.y, projV.z), 0.14);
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
          // Local position authority for Guest: only snap on new serve reset or out-of-bounds
          if (rallyChanged || (snap.ev && snap.ev.kind === 'serve')) {
            act._physX = st[0];
            act._physZ = st[2];
            act.root.position.set(st[0], st[1], st[2]);
            act.root.rotation.y = st[3];
            act.vel.set(0, 0, 0);
          }
        } else {
          this._pushRemoteInterpSample(act, recvTime, snap.t ?? null, st);
        }
      });
    }
    if (snap.ev && snap.ev.kind !== 'serve') {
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
    this.social.sendReliableMatchEvent({ kind: 'SERVE_RESET', rid: this.netRallyId });
    this.social.sendHostSnapshot(this._buildOnlineSnapshot({ kind: 'serve' }), true);
  }

  prepareServe() {
    if (this.isMatchOver || this.isMenuDemo) return;
    if (this.isOnlineMatch && this.onlineIsHost) {
      this.netRallyId += 1;
      this.netHistory = [];
    }
    this.isRallyActive = false;
    this.pendingImpacts = [];
    this.replayFrames = [];
    this.replayActive = false;
    document.getElementById('replay-overlay').style.display = 'none';
    this.isServeShotInFlight = false;
    this.canChallenge = false;
    this.hawkEyeActive = false;
    this.hawkEyeTrail = [];
    this.partnerIsClaiming = false;
    this.waitingPartnerServe = false;
    this.powerGauge.cancel();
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
      } else if (setup.server.id === 'PARTNER') {
        this.shuttlePos.set(starts.PARTNER.x - 0.16, 1.02, starts.PARTNER.z + 0.30);
        this.waitingPlayerServe = false;
        this.waitingPartnerServe = true;
        this.showBanner(en ? `PARTNER SERVING ${boxLbl} • COVER THE BACKCOURT!` : `ĐỒNG ĐỘI ĐANG GIAO CẦU ${boxLbl} • BẠN BỌC LÓT SÂN SAU!`, '#4ee6ff');
        this.triggerDoublesAIServe(this.partnerActor, receiverActor, setup, -1);
      } else {
        this.shuttlePos.set(serverActor.root.position.x + 0.16, 1.02, serverActor.root.position.z - 0.30);
        this.waitingPlayerServe = false;
        this.showBanner(en ? `OPPONENT 2v2 SERVING (${boxLbl})...` : `ĐỐI THỦ GIAO CẦU 2v2 (${boxLbl})...`, '#ffd65a');
        this.triggerDoublesAIServe(serverActor, receiverActor, setup, 1);
      }
      this._broadcastServeReset();
      return;
    }

    const en = (this.lang === 'en');
    const srvScore = this.servingTeam < 0 ? this.playerScore : this.oppScore;
    const rightBox = (srvScore % 2) === 0;
    const playerBoxX = rightBox ? -1.15 : 1.15;

    if (this.servingTeam < 0) {
      this.human.resetPos(playerBoxX, -2.30);
      this.opp1.resetPos(-playerBoxX, 3.65);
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
      setTimeout(() => {
        if (this.isMatchOver || this.waitingPlayerServe || this.isMenuDemo) return;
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
    }
    this._broadcastServeReset();
  }

  // Automatic BWF 2v2 Tactical Serve for AI Partner (85% Low Short to T / 15% Flick Deep) or AI Opponents!
  triggerDoublesAIServe(serverActor, receiverActor, setup, teamSide) {
    setTimeout(() => {
      if (this.isMatchOver || this.isMenuDemo || this.waitingPlayerServe) return;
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
        if (this.isMatchOver || this.isMenuDemo) return;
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
    return BASE_VT * THREE.MathUtils.lerp(0.90, 1.0, Math.max(0, this.shuttleWear / 100));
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
      this.shuttleWear = Math.max(10, this.shuttleWear - (shotType === 'JumpSmash' ? 2.8 : (shotType === 'Smash' ? 2.1 : 0.95)));
      // Racket carbon shaft whip flex + string-bed trampoline flash!
      if (hitterActor && hitterActor.triggerShaftFlex) hitterActor.triggerShaftFlex(shotType);
      // Real feather debris bursts off worn/smashed shuttlecock!
      if (this.featherFX) {
        const fCount = shotType === 'JumpSmash' ? 4 : (shotType === 'Smash' ? 3 : (this.shuttleWear < 65 ? 2 : (Math.random() < 0.35 ? 1 : 0)));
        if (fCount > 0) this.featherFX.spawn(startPos, vel, fCount);
      }
      // Progressive visual shuttle wear: skirt flares wider & scuffs grey/warm as feathers break!
      if (this.shuttleInnerRef) {
        const worn = 1.0 - THREE.MathUtils.clamp(this.shuttleWear / 100, 0.1, 1.0);
        this.shuttleInnerRef.scale.set(1.68 * (1 + worn * 0.15), 1.68 * (1 - worn * 0.05), 1.68 * (1 + worn * 0.15));
      }
      if (this.shuttleFeatherMat) {
        const c = new THREE.Color(0xfbfdff).lerp(new THREE.Color(0xcbd2d9), 1.0 - THREE.MathUtils.clamp(this.shuttleWear / 100, 0, 1));
        this.shuttleFeatherMat.color.copy(c);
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

  // Handle 4 Authentic Badminton Circular Strokes + Dynamic Shot Power Gauge result!
  onPlayerCircularShot(baseBtn, isDragUp, powerResult = null) {
    if (!this.human || this.isMatchOver || this.isMenuDemo || this.replayActive || this.hawkEyeActive) return;
    if (this.isOnlineMatch && !this.onlineIsHost) {
      const stick = this.getScreenStick();
      const flip = this.onlineSlot >= 2 ? -1 : 1;
      const myAct = this._getActorBySlot(this.onlineSlot);
      let reqShot = baseBtn || 'Clear';
      if (baseBtn === 'Smash') reqShot = isDragUp ? 'JumpSmash' : 'Smash';
      else if (baseBtn === 'Clear') reqShot = isDragUp ? 'AttackClear' : 'Clear';
      else if (baseBtn === 'Drop') reqShot = isDragUp ? 'NetShot' : 'Drop';
      else if (baseBtn === 'Drive') reqShot = isDragUp ? 'DiveRescue' : 'Drive';

      const shotId = this.social.nextShotId();
      const viewDelayMs = this._getGuestInterpDelayMs();
      const rallyId = this._guestRallyId >= 0 ? this._guestRallyId : 0;
      const posState = myAct ? {
        x: myAct.root.position.x,
        z: myAct.root.position.z,
        vx: myAct.vel.x,
        vz: myAct.vel.z,
        rotY: myAct.root.rotation.y,
        rid: rallyId
      } : null;

      // Local instant swing visual feedback and optimistic hit prediction at 0 ms delay
      if (myAct) {
        const leftOff = (myAct.teamSide < 0 ? 1 : -1) * (this.shuttlePos.x - myAct.root.position.x);
        const isBH = leftOff > (this.shuttlePos.y > 1.65 ? 0.14 : 0.06);
        if (!myAct.isSwinging) {
          const anim = (baseBtn === 'Smash' && isDragUp) ? 'JumpSmash'
            : (baseBtn === 'Drop' ? (isBH ? 'BackhandNetDrop' : 'ForehandNetDrop')
            : (baseBtn === 'Drive' ? (isBH ? 'BackhandDrive' : 'ForehandDrive')
            : (isBH ? 'BackhandClear' : 'ForehandOverhead')));
          myAct.playStrokeAnim(anim, baseBtn === 'Smash' && isDragUp, 1.30, isBH ? 'backhand' : 'forehand');
        }
        if (this.isRallyActive && this.shuttleInFlight && this.shuttleLastTeam !== myAct.teamSide && !this._optimisticShot) {
          const hitChk = myAct.checkPreciseHitbox(this.shuttlePos, reqShot, 1.28);
          if (hitChk.canHit) {
            const oppSide = -myAct.teamSide;
            const hw = (this.mode === 'Doubles' ? COURT.HALF_W_DOUBLES : COURT.HALF_W_SINGLES) - 0.28;
            const tx = -(stick.x * flip) * hw * (myAct.teamSide < 0 ? 1 : -1);
            let tz = 5.65;
            if (hitChk.resolvedShot === 'NetShot') tz = 1.0;
            else if (hitChk.resolvedShot === 'Drop') tz = 1.68;
            else if (hitChk.resolvedShot === 'JumpSmash') tz = 3.4;
            else if (hitChk.resolvedShot === 'Smash') tz = 4.1;
            else if (hitChk.resolvedShot === 'Drive') tz = 4.65;
            const pMul = (powerResult ? powerResult.speedMultiplier : 1.0) * myAct.attrs.smashPower;
            const predVel = solveShotVelocity(this.shuttlePos, new THREE.Vector3(tx, 0, tz * oppSide), hitChk.resolvedShot, this._remoteVt || BASE_VT, pMul);
            this.shuttleVel.copy(predVel);
            this.shuttleLastTeam = myAct.teamSide;
            this._shuttleVisualOffset.set(0, 0, 0);
            this._shuttleVersion = (this._shuttleVersion || 0) + 1;
            this.shuttleTrail.clear();
            this.shuttleTrail.setShotStyle(hitChk.resolvedShot);
            this.sound.playHit(hitChk.resolvedShot, isBH, this.shuttlePos.x, 0.92, false, this.shuttlePos.z);
            const rtt = this.social.pingMs != null ? this.social.pingMs : 120;
            this._lastOptimisticShotId = shotId;
            this._optimisticShot = {
              shotId,
              preSvId: this._guestShuttleVer,
              until: performance.now() + THREE.MathUtils.clamp(rtt + 180, 260, 600)
            };
          }
        }
      }

      const actorPos = myAct ? [+myAct.root.position.x.toFixed(2), +myAct.root.position.y.toFixed(2), +myAct.root.position.z.toFixed(2)] : null;
      const actorRotY = myAct ? +myAct.root.rotation.y.toFixed(2) : 0;
      const shuttlePos = [+this.shuttlePos.x.toFixed(2), +this.shuttlePos.y.toFixed(2), +this.shuttlePos.z.toFixed(2)];
      const sentSeq = this.social.sendGuestInput(
        -stick.x * flip,
        stick.y * flip,
        { shotId, baseBtn, isDragUp, aimX: stick.x * flip, powerResult, rallyId, viewDelayMs, actorPos, actorRotY, shuttlePos },
        null,
        posState
      );
      if (sentSeq != null) this._lastGuestInputSentSeq = sentSeq;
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
      const diagSignX = rightBox ? 1 : -1;
      const tx = diagSignX * (doubles ? (0.45 + Math.random() * 1.65) : (0.78 + Math.random() * 1.1));
      let srvType = 'ServeShort', tz = 2.28;
      if (baseBtn === 'Clear') {
        srvType = 'ServeHigh';
        tz = doubles ? 5.55 : 6.05;
      } else if (baseBtn === 'Smash' || baseBtn === 'Drive' || isDragUp) {
        srvType = 'ServeFlick';
        tz = doubles ? 5.45 : 5.55;
      }
      // Official BWF Serve Waist-Height Rule (<= 1.15m!)
      const serveH = Math.min(this.shuttlePos.y, 1.02);
      if (serveH > 1.15) {
        this.waitingPlayerServe = false;
        this.callRefereeFault(1, 'LỖI GIAO CẦU QUÁ THẮT LƯNG (ABOVE 1.15m)!');
        return;
      }
      const serveContact = new THREE.Vector3(px + 0.14, serveH, pz + 0.30);
      this.launchShuttle(serveContact, new THREE.Vector3(tx, 0, tz), -1, srvType, this.human, false, 1.0);
      this.human.isSwinging = true; this.human.swingTimer = 0.34;
      this.human.playStrokeAnim(srvType === 'ServeHigh' ? 'ServeHigh' : 'ServeShort', false, 1.25, 'serve');
      this.showBanner('', '#fff');
      return;
    }

    if (!this.isRallyActive || !this.shuttleInFlight) return;
    if (this.shuttleLastTeam === -1) {
      // OFFICIAL BWF DOUBLE-HIT FAULT: swinging a 2nd time at your own shuttle still on your court!
      if (this.mode !== 'Training' && this.shuttleFlightAge > 0.16 && this.shuttlePos.z < -0.15 &&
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

    // Try hitting immediately; if slightly early (0.40s) queue it — if way too far (>2.65m), anti-spam whiff swing + 0.35s cooldown!
    const distToBall = Math.hypot(this.human.root.position.x - this.shuttlePos.x, this.human.root.position.z - this.shuttlePos.z);
    if (this.human.swingCooldown > 0) return;
    if (!this.tryExecuteHumanShot(baseBtn, isDragUp, powerResult)) {
      if (distToBall > 2.65 || this.shuttlePos.z > 2.2) {
        this.human.isSwinging = true;
        this.human.swingCooldown = 0.35;
        this.human.swingTimer = 0.30;
        this.human.playStrokeAnim(baseBtn === 'Drop' ? 'ForehandNetDrop' : 'ForehandDrive', false, 1.45, 'forehand');
        this.sound.playRacketWhoosh(1.0, false);
        this.showTimingFeedback('HỤT CẦU • BẤM SỚM!', '#ff9a52');
        return;
      }
      this.queuedShot = { baseBtn, isDragUp, ttl: 0.40, aimX: this.dragAimBias.x, powerResult };
      if (baseBtn === 'Smash' && isDragUp && !this.human.isJumping && this.shuttlePos.z < 2.2 && this.shuttlePos.y > 1.7) {
        if (this.human.stamina >= 18) {
          this.human.isJumping = true;
          this.human.verticalVel = 5.0;
          this.human.playStrokeAnim('JumpSmash', true, 1.15, 'forehand');
        } else {
          this.showTimingFeedback('THIẾU THỂ LỰC • KHÔNG THỂ NHẢY ĐẬP!', '#ff5c4d');
        }
      }
    }
  }

  tryExecuteHumanShot(baseBtn, isDragUp, powerResult = null) {
    if (!this.isRallyActive || !this.shuttleInFlight || this.shuttleLastTeam === -1) return false;
    if (this.shuttlePos.z > 0.35) return false;

    const isDiveRescue = (baseBtn === 'Drive' && isDragUp);
    const reachScale = isDiveRescue ? 1.38 : (baseBtn === 'Smash' && isDragUp ? 1.18 : 1.06);
    let shotType = baseBtn;
    if (baseBtn === 'Smash') shotType = isDragUp ? 'JumpSmash' : 'Smash';
    else if (baseBtn === 'Clear') shotType = isDragUp ? 'AttackClear' : 'Clear';
    else if (baseBtn === 'Drop') shotType = isDragUp ? 'NetShot' : 'Drop';
    else if (baseBtn === 'Drive') shotType = isDragUp ? 'DiveRescue' : 'Drive';

    const hitChk = this.human.checkPreciseHitbox(this.shuttlePos, shotType, reachScale);
    if (!hitChk.canHit) return false;
    shotType = hitChk.resolvedShot;

    this.isServeShotInFlight = false;
    this.queuedShot = null;
    this.partnerIsClaiming = false;

    const target = this.computePlayerTarget(shotType);
    // High-contact Drop (Fast Drop slice from backcourt) lands slightly deeper (2.05-2.45m) so it cleanly clears net tape!
    if (shotType === 'Drop' && this.shuttlePos.y > 1.90) {
      target.z = Math.max(target.z, 2.08 + Math.random() * 0.35);
    }
    if (powerResult) {
      if (powerResult.zone === 'WEAK') target.z *= powerResult.depthScale;
      else if (powerResult.zone === 'OVERPOWER') target.z = Math.min(7.15, target.z * powerResult.depthScale);
    }
    this.executeStroke(this.human, shotType, target, powerResult);
    return true;
  }

  computePlayerTarget(shotType) {
    const hw = (this.mode === 'Doubles' ? COURT.HALF_W_DOUBLES : COURT.HALF_W_SINGLES) - 0.24;
    const stick = this.getScreenStick();
    const aimScreenX = Math.abs(this.dragAimBias.x) > 0.12 ? this.dragAimBias.x : stick.x * 0.82;
    const tx = -aimScreenX * hw;

    let tz = 5.75;
    if (shotType === 'NetShot') tz = 0.95;
    else if (shotType === 'Drop') tz = 1.65;
    else if (shotType === 'JumpSmash') tz = 3.35;
    else if (shotType === 'Smash') tz = 4.10;
    else if (shotType === 'Drive') tz = 4.65;
    else if (shotType === 'AttackClear') tz = 6.15;
    return new THREE.Vector3(tx, 0, tz);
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

  executeStroke(actor, reqShot, targetPos, powerResult = null, overrideShuttlePos = null, shotId = null) {
    if (actor.swingCooldown > 0) return;
    const sPos = overrideShuttlePos ? overrideShuttlePos.clone() : this.shuttlePos.clone();

    // AUTHENTIC RESPONSIVE BADMINTON BACKHAND LOGIC (Works cleanly for Clear, Smash, Drop, Net, Drive, Lift!):
    // In Three.js (-X = Right/Forehand, +X = Left/Backhand for player):
    //   • High / Overhead shots (y > 1.65m): Backhand triggers cleanly when shuttle is > 0.14m on left side!
    //   • Mid / Low shots (y <= 1.65m): Backhand triggers cleanly when shuttle is > 0.06m on left side!
    const leftOffset = (actor.teamSide < 0 ? 1 : -1) * (sPos.x - actor.root.position.x);
    const isHigh = sPos.y > 1.65;
    const isLow = sPos.y < 0.85;
    const nearNet = Math.abs(sPos.z) < 2.35;
    const bhThreshold = isHigh ? 0.14 : 0.06;
    const isBackhand = leftOffset > bhThreshold;

    // Pure Badminton Sweet-Spot Timing & Balance Quality (0..1)
    const dist = Math.hypot(sPos.x - actor.root.position.x, sPos.z - actor.root.position.z);
    const balancePenalty = Math.min(0.25, actor.vel.length() / 22);
    const sweetSpot = THREE.MathUtils.clamp(1.0 - Math.max(0, dist - 0.55) * 0.65 - balancePenalty, 0.2, 1.0);

    let shot = reqShot;
    let animName = 'ForehandOverhead';
    let fullBody = false;
    let animSpeed = 1.48;
    let impactDelay = 0.085; // Synchronized to peak racket contact frame of clip!
    let stamCost = 3.2;
    let blockedJumpByStamina = false;

    if (shot === 'DiveRescue') {
      shot = 'Lift';
      if (actor.stamina >= 8) {
        animName = 'DiveRescue';
        fullBody = true;
        impactDelay = 0.075;
        stamCost = 22.0;
        this.triggerLunge(actor, sPos, 1.18);
        if (actor.isHuman) {
          this.showTimingFeedback('BAY NGƯỜI CỨU CẦU! (-22 STAMINA)', '#ffd65a');
          this.shakeTimer = 0.10;
          this.shakeAmp = 0.07;
        }
      } else {
        animName = isBackhand ? 'BackhandNetDrop' : 'UnderhandLift';
        impactDelay = 0.08;
        stamCost = 6.0;
        if (actor.isHuman) this.showTimingFeedback('CẠN THỂ LỰC • KHÔNG THỂ BAY CỨU!', '#ff5c4d');
      }
    } else if (shot === 'JumpSmash') {
      if (sPos.y >= 1.55 && !isBackhand && actor.stamina >= 18) {
        animName = 'JumpSmash';
        fullBody = true;
        impactDelay = 0.10;
        stamCost = 18.0;
        if (!actor.isJumping) { actor.isJumping = true; actor.verticalVel = 5.2; }
      } else if (isBackhand && sPos.y >= 1.45) {
        // Authentic Pro Backhand Smash (steep snap down with backhand pivot!)
        shot = 'Smash';
        animName = 'BackhandClear';
        fullBody = actor.vel.length() < 2.2;
        animSpeed = 1.72;
        impactDelay = 0.085;
        stamCost = 11.0;
      } else if (sPos.y >= 1.55 && !isBackhand && actor.stamina < 18) {
        blockedJumpByStamina = true;
        shot = 'Smash';
        animName = 'ForehandOverhead';
        impactDelay = 0.09;
        stamCost = 9.5;
      } else {
        shot = 'Drive';
        animName = isBackhand ? 'BackhandDrive' : 'ForehandDrive';
        impactDelay = 0.075;
        stamCost = 4.2;
      }
    } else if (shot === 'Smash') {
      if (isBackhand && sPos.y >= 1.45) {
        // Backhand Smash (Đập trái tay!)
        shot = 'Smash';
        animName = 'BackhandClear';
        fullBody = actor.vel.length() < 2.2;
        animSpeed = 1.68;
        impactDelay = 0.085;
        stamCost = 10.5;
      } else if (isHigh) {
        animName = 'ForehandOverhead';
        impactDelay = 0.095;
        stamCost = 9.5;
      } else {
        shot = 'Drive';
        animName = isBackhand ? 'BackhandDrive' : 'ForehandDrive';
        impactDelay = 0.08;
        stamCost = 4.2;
      }
    } else if (shot === 'NetShot' || shot === 'Drop') {
      if (isLow || (nearNet && !isHigh)) {
        shot = 'NetShot';
        animName = isBackhand ? 'BackhandNetDrop' : 'ForehandNetDrop';
        impactDelay = 0.075;
        stamCost = 8.0;
        this.triggerLunge(actor, sPos, 1.0);
      } else if (isHigh) {
        // Backhand Overhead Drop (Bỏ nhỏ trái tay từ cuối sân!) lands tight at 1.45-2.05m
        shot = 'Drop';
        animName = isBackhand ? 'BackhandClear' : 'ForehandOverhead';
        fullBody = isBackhand && actor.vel.length() < 2.2;
        animSpeed = isBackhand ? 1.25 : 1.38;
        impactDelay = 0.09;
      } else {
        shot = 'Drop';
        animName = isBackhand ? 'BackhandNetDrop' : 'ForehandNetDrop';
        impactDelay = 0.08;
      }
    } else if (shot === 'Clear' || shot === 'AttackClear' || shot === 'Lift') {
      if (isLow) {
        shot = 'Lift';
        animName = isBackhand ? 'BackhandNetDrop' : 'UnderhandLift';
        impactDelay = 0.08;
        stamCost = 8.0;
        this.triggerLunge(actor, sPos, 0.98);
      } else if (isHigh || isBackhand) {
        // Backhand Clear (Phông trái tay!) works smoothly from shoulder height up!
        animName = isBackhand ? 'BackhandClear' : 'ForehandOverhead';
        fullBody = isBackhand && actor.vel.length() < 2.4;
        animSpeed = isBackhand ? 1.56 : 1.48;
        impactDelay = 0.09;
      } else {
        animName = 'ForehandDrive';
        impactDelay = 0.08;
      }
    } else {
      animName = isLow ? (isBackhand ? 'BackhandNetDrop' : 'UnderhandLift') : (isBackhand ? 'BackhandDrive' : 'ForehandDrive');
      impactDelay = 0.08;
    }

    if (actor.isHuman) {
      this.lastStrokeDebug = { reqShot, shot, isBackhand, animName, leftOffset: +leftOffset.toFixed(3), y: +sPos.y.toFixed(3), ts: Date.now() };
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
      if (shot === 'JumpSmash') actKey = 'actJumpSmash';
      else if (shot === 'Smash') actKey = isBackhand ? 'actBhSmash' : 'actSmash';
      else if (shot === 'Drop') actKey = isBackhand ? 'actBhDrop' : 'actDrop';
      else if (shot === 'NetShot') actKey = isBackhand ? 'actBhNet' : 'actNet';
      else if (shot === 'Clear') actKey = isBackhand ? 'actBhClear' : 'actClear';
      else if (shot === 'AttackClear') actKey = isBackhand ? 'actBhClear' : 'actAtkClear';
      else if (shot === 'Lift') actKey = isBackhand ? 'actBhLift' : 'actLift';
      else if (shot === 'Drive') actKey = isBackhand ? 'actBhDrive' : 'actDrive';
      const col = isBackhand ? '#4ee6ff'
        : (shot === 'JumpSmash' || shot === 'Smash') ? '#ff7a3d'
        : (shot === 'Drop' || shot === 'NetShot') ? '#35f5c6' : '#ffd65a';
      this.showTimingFeedback(t(actKey, l), col);
    }

    const fatigueScatter = isExhausted ? 0.28 : 0.0;
    // Worn Shuttlecock Accuracy Penalty: below 65% wear, feathers wobble & widen scatter -> swap shuttle to restore 100% accuracy!
    const wearScatter = (!this.isMenuDemo && this.shuttleWear < 65) ? ((65 - this.shuttleWear) / 65) * 0.44 : 0.0;
    const gaugeErr = powerResult ? powerResult.errorMargin : 0.0;
    const gaugeSpeedMul = (powerResult ? powerResult.speedMultiplier : 1.0) * postureQuality * timingSpeedBonus;
    const baseScatter = timingState === 'PERFECT' ? 0.05 : (0.14 + (1 - sweetSpot) * 0.34 + (1 - postureQuality) * 0.30);
    const scatter = (baseScatter + fatigueScatter + wearScatter + gaugeErr) / Math.max(0.6, actor.attrs.netPrecision);
    targetPos.x += (Math.random() - 0.5) * scatter;
    targetPos.z += (Math.random() - 0.5) * scatter;
    // Clamp Club AI shots lightly inside court so beginner AI rallies fairly without bizarre wild unforced errors!
    if (!actor.isHuman && this.difficulty === 0) {
      const hwC = (this.mode === 'Doubles' ? COURT.HALF_W_DOUBLES : COURT.HALF_W_SINGLES) - 0.12;
      targetPos.x = THREE.MathUtils.clamp(targetPos.x, -hwC, hwC);
      targetPos.z = THREE.MathUtils.clamp(targetPos.z, -(COURT.HALF_L - 0.15), COURT.HALF_L - 0.15);
    }

    actor.isSwinging = true;
    actor.swingCooldown = 0.26;
    actor.swingTimer = 0.44;
    actor.ikTargetWorld.copy(sPos);
    actor.ikTimer = 0.20;
    // Rotate athlete body (±35°) & Spine1 twist (±18°) toward target landing spot!
    actor.faceShotDirection(targetPos, isBackhand);
    // 2-Phase Dynamic Swing Animator (Fast explosive wind-up -> Smooth Follow-Through!)
    const dynDelay = actor.playStrokeAnim(animName, fullBody, animSpeed, isBackhand ? 'backhand' : 'forehand', shot);
    // Predictive Root-Motion Slide Assist into racket reach (scaled by Move Assist setting!)
    if (actor.isHuman && this.shuttleInFlight) {
      actor.startSwingAssist(this.shuttlePos, this.shuttleVel, this.effectiveVt, dynDelay, this.footworkAssist);
    }
    // Crisp Racket Whoosh right at swing start!
    this.sound.playRacketWhoosh(shot === 'JumpSmash' || shot === 'Smash' ? 1.25 : 0.92, this.isMenuDemo);
    actor.stamina = Math.max(0, actor.stamina - stamCost);

    // Sweet-Spot Sideline Jump Smash rewards player with +0.12s AI reaction delay!
    this.lastPlayerWasSweetJumpSmash = (actor.isHuman && shot === 'JumpSmash' && (!powerResult || powerResult.zone === 'SWEET_SPOT') && Math.abs(targetPos.x) > 1.75);

    // Mark shuttle already claimed so opponent/double-hit can't interfere during wind-up to exact racket contact!
    this.shuttleLastTeam = actor.teamSide;
    this.pendingImpacts.push({
      delay: Math.min(dynDelay, 0.16),
      actor,
      shot,
      targetPos: targetPos.clone(),
      isBackhand,
      sweetSpot,
      powerExtraMul: gaugeSpeedMul,
      overrideShuttlePos: overrideShuttlePos ? overrideShuttlePos.clone() : null,
      shotId: shotId || null
    });
  }

  onRacketHitBall(imp) {
    if (!this.isRallyActive && !this.isMenuDemo) return;
    let contactPos = imp.overrideShuttlePos ? imp.overrideShuttlePos.clone() : this.shuttlePos.clone();
    // Clamp biomechanical contact height per shot type (no hitting a knee-high ball on JumpSmash!)
    if (imp.shot === 'JumpSmash') contactPos.y = THREE.MathUtils.clamp(contactPos.y, 2.42, 2.75);
    else if (imp.shot === 'Smash' || imp.shot === 'Clear' || imp.shot === 'AttackClear') {
      if (contactPos.y >= 1.65) contactPos.y = THREE.MathUtils.clamp(contactPos.y, 1.98, 2.28);
    }
    contactPos = imp.actor.getRacketHeadWorldPos(contactPos);
    // Crisp procedural badminton wrist snap (24-34 deg) at exact impact frame!
    const snapDeg = (imp.shot === 'JumpSmash' || imp.shot === 'Smash') ? 34 : (imp.shot === 'Drive' ? 28 : 22);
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
    if (actor.isHuman || !this.isRallyActive || !this.shuttleInFlight) {
      actor.moveInput.set(0, 0, 0);
      return;
    }

    // DEDICATED 2v2 DOUBLES PARTNER AI: Front-Back (ATTACK) & Side-by-Side (DEFENSE) + Ball Claiming!
    if (actor.isDoublesPartner && this.human) {
      const headingToUs = this.shuttleVel.z < -0.1 && this.shuttleLastTeam > 0;
      if (headingToUs) {
        const sim = simulateLanding(this.shuttlePos, this.shuttleVel, this.effectiveVt);
        const intercept = sim.pos;
        const pPos = this.human.root.position;
        const aPos = actor.root.position;
        const dPlayer = Math.hypot(pPos.x - intercept.x, pPos.z - intercept.z);
        const dPartner = Math.hypot(aPos.x - intercept.x, aPos.z - intercept.z);
        const humanSteppingIn = this.getScreenStick().lengthSq() > 0.05 && dPlayer < 1.55;

        // Human Priority Ball Claiming: Partner claims ONLY if at least 0.72m closer (or player is far > 2.65m)!
        this.partnerIsClaiming = !humanSteppingIn && (dPartner + 0.72 < dPlayer || (dPlayer > 2.65 && dPartner < dPlayer));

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

      // Dynamic Tactical Rotation when Human takes the shot or shuttle travels to opponent:
      const pPos = this.human.root.position;
      let tx = 0, tz = -3.8;
      if (this.doublesTeamState === 'ATTACK') {
        // FRONT & BACK FORMATION!
        if (pPos.z < -3.8) {
          tz = -1.80; // Human attacking from back -> Partner rushes T-line at net!
          tx = THREE.MathUtils.clamp(this.shuttlePos.x * 0.5, -1.8, 1.8);
        } else {
          tz = -4.85; // Human pressing at net -> Partner covers deep backcourt!
          tx = -pPos.x * 0.40;
        }
      } else {
        // SIDE-BY-SIDE DEFENSE FORMATION against opponent Smash!
        tz = -3.85;
        tx = pPos.x < 0 ? 1.50 : -1.50;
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
          THREE.MathUtils.clamp(simInit.pos.x + Math.cos(ang) * off, -3.75, 3.75),
          0,
          actor.teamSide > 0
            ? THREE.MathUtils.clamp(simInit.pos.z + Math.sin(ang) * off, 0.48, 7.35)
            : THREE.MathUtils.clamp(simInit.pos.z + Math.sin(ang) * off, -7.35, -0.48)
        );
        // 2. Human-like AI Reaction + Fatigue + fair Easy-mode Smash freeze (ONLY 22% on sweet-spot Jump Smash!)
        const aiStamRatio = actor.stamina / Math.max(1, actor.attrs.maxStamina);
        const fatigueDelay = aiStamRatio < 0.30 ? 0.05 : 0;
        const jsReward = (actor.teamSide > 0 && this.lastPlayerWasSweetJumpSmash) ? 0.09 : 0;
        const isSweetJumpSmash = (this.lastShotType === 'JumpSmash' && this.lastPlayerWasSweetJumpSmash);
        const easyFreeze = (!this.isMenuDemo && this.difficulty === 0 && actor.teamSide > 0 && isSweetJumpSmash && Math.random() < 0.22);
        actor.aiShotHitRadius = this.isMenuDemo ? 1.35 : (easyFreeze ? 0.68 : prof.aiHitRadius);
        actor.aiReactionTimer = this.isMenuDemo ? 0.05 : (easyFreeze ? 0.30 : (prof.reaction + fatigueDelay + jsReward));
        actor.playAnim('SplitStep', 0.06, 1.3);
      }
      if (actor.aiReactionTimer > 0) {
        actor.aiReactionTimer -= dt;
        actor.moveInput.set(0, 0, 0);
        return;
      }

      // Close-range visual homing: once shuttle approaches AI side or drops near AI, correct predictionError smoothly
      // so Easy/Normal AI NEVER stands dumbly ignoring reachable shuttles right next to it!
      const rawDist = Math.hypot(this.shuttlePos.x - actor.root.position.x, this.shuttlePos.z - actor.root.position.z);
      const intercept = actor.aiLockedTarget;
      let txSteer = intercept.x + 0.12 * actor.teamSide;
      let tzSteer = intercept.z + 0.18 * actor.teamSide;
      if (rawDist < 2.85 || (this.shuttlePos.y < 2.15 && Math.sign(this.shuttlePos.z) === actor.teamSide)) {
        const homing = THREE.MathUtils.clamp((2.85 - rawDist) / 2.0, 0.28, 0.92);
        txSteer = THREE.MathUtils.lerp(txSteer, this.shuttlePos.x, homing);
        tzSteer = THREE.MathUtils.lerp(tzSteer, this.shuttlePos.z + 0.10 * actor.teamSide, homing);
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

      // Always allow reaching a falling shuttle within body radius (prevents Easy/Normal AI dropping freebies!)
      const activeReach = Math.max(actor.aiShotHitRadius, (this.shuttlePos.y < 1.85 && this.shuttleVel.y < 1.5 && this.difficulty <= 1) ? 0.98 : 0);
      if (actor.canReachRadius(this.shuttlePos, activeReach) && ((actor.teamSide > 0 && this.shuttlePos.z > -0.15) || (actor.teamSide < 0 && this.shuttlePos.z < 0.15))) {
        this.isServeShotInFlight = false;
        const oppSide = -actor.teamSide;
        const hw = (this.mode === 'Doubles' ? COURT.HALF_W_DOUBLES : COURT.HALF_W_SINGLES) - 0.30;
        const ox = actor.primaryOpp ? actor.primaryOpp.root.position.x : 0;
        const oz = actor.primaryOpp ? actor.primaryOpp.root.position.z : 3.6 * oppSide;
        // Tactical 4-corner targeting: attack the open side opposite the player!
        const tx = ox > 0.45 ? -hw * 0.85 : (ox < -0.45 ? hw * 0.85 : (Math.random() > 0.5 ? hw * 0.82 : -hw * 0.82));
        const smashChance = this.isMenuDemo ? 0.42 : [0.22, 0.50, 0.70, 0.84][this.difficulty];
        const oppAtNet = Math.abs(oz) < 2.65;
        const oppDeep = Math.abs(oz) > 4.55;
        let shot = 'Clear', tz = 5.75 * oppSide;
        if (this.shuttlePos.y < 1.15) {
          // Player hugging net -> deep defensive Lift over head; Player deep -> tight Net Hairpin!
          if (!oppAtNet && Math.abs(this.shuttlePos.z) < 2.35 && oppDeep && Math.random() < 0.58) {
            shot = 'NetShot'; tz = (0.95 + Math.random() * 0.55) * oppSide;
          } else {
            shot = 'Lift'; tz = (5.75 + Math.random() * 0.65) * oppSide;
          }
        } else if (oppAtNet && Math.random() < 0.78) {
          // Player stands close to net -> AI prioritizes deep attacking Clear to back baseline!
          shot = this.difficulty >= 1 ? 'AttackClear' : 'Clear';
          tz = (5.85 + Math.random() * 0.55) * oppSide;
        } else if (this.shuttlePos.y > 2.08 && Math.abs(this.shuttlePos.z) < 5.4 && Math.random() < smashChance) {
          shot = (this.isMenuDemo || this.difficulty >= 2) ? 'JumpSmash' : 'Smash';
          tz = (3.1 + Math.random() * 1.6) * oppSide;
        } else if (oppDeep && Math.random() < 0.65) {
          // Player stuck deep at baseline -> AI punishes with tight Drop shot!
          shot = 'Drop'; tz = (1.10 + Math.random() * 0.75) * oppSide;
        } else if (Math.random() < 0.35) {
          shot = 'Drive'; tz = (4.1 + Math.random() * 1.2) * oppSide;
        }
        this.executeStroke(actor, shot, new THREE.Vector3(tx, 0, tz));
      }
    } else {
      actor.aiReacted = false;
      // Core Badminton Tactical Rule: Always return immediately to Center Base after every shot!
      const baseX = actor.partner ? (actor.isFrontDoubles ? -1.2 : 1.2) : 0;
      const baseZ = (actor.partner && actor.isFrontDoubles ? 2.1 : 3.55) * actor.teamSide;
      this.steerActor(actor, baseX, baseZ);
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
            this._cachedLandingVer = -1;
            this._shuttleVersion = (this._shuttleVersion || 0) + 1;
            this.shuttlePos.z = hitSideSign * 0.05;
            this.shuttleVel.set(this.shuttleVel.x * 0.08, -1.25, -hitSideSign * 0.12);
            this.sound.play('net', this.isMenuDemo ? 0.22 : 0.88, 1.0, 0, 'court');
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
          }
        }
      }

      // OFFICIAL BWF BODY TOUCH FAULT: shuttle strikes a non-swinging opponent's torso capsule!
      if (!this.isMenuDemo && this.mode !== 'Training' && this.isRallyActive &&
          this.shuttleFlightAge > 0.15 && this.pendingImpacts.length === 0 &&
          this.shuttlePos.y >= 0.55 && this.shuttlePos.y <= 1.60) {
        for (const a of this.athletes) {
          if (a.teamSide === this.shuttleLastTeam || a.isSwinging || a.isJumping) continue;
          const distXZ = Math.hypot(this.shuttlePos.x - a.root.position.x, this.shuttlePos.z - a.root.position.z);
          if (distXZ < 0.24) {
            this.shuttleInFlight = false;
            this.shuttleVel.set(0, 0, 0);
            this.callRefereeFault(this.shuttleLastTeam, 'LỖI CẦU CHẠM NGƯỜI (BODY TOUCH FAULT)!');
            return;
          }
        }
      }

      // Keep shuttle hovering right at racket sweet-spot during the brief 80ms OnRacketHitBall wind-up so it cannot touch floor!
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
      // Subtle authentic feather wobble right after leaving racket strings (< 0.12s)!
      if (this.shuttleFlightAge < 0.12) {
        const wob = (1.0 - this.shuttleFlightAge / 0.12) * Math.sin(this.shuttleFlightAge * 46) * 0.18;
        this._vShuttleDir.x += wob * spd * 0.2;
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
    const doubles = this.mode === 'Doubles';
    let winner;
    let inB = COURT.isInBounds(pos.x, pos.z, doubles);

    if (this.isServeShotInFlight) {
      if (doubles && this.currentServeSetup) {
        const srvTeamStr = this.servingTeam < 0 ? 'PLAYER_TEAM' : 'AI_TEAM';
        const dRes = DoublesServeManager.checkServeLanding(pos, srvTeamStr, this.currentServeSetup.serveTargetBox);
        inB = dRes.isValid;
        if (dRes.isValid) {
          winner = this.servingTeam;
          this.showBanner('ACE! GIAO CẦU 2v2 ĂN ĐIỂM TRỰC TIẾP!', '#35f5c6');
        } else {
          winner = -this.servingTeam;
          this.showBanner(dRes.reason, '#ff5c4d');
        }
      } else {
        const srvScore = this.servingTeam < 0 ? this.playerScore : this.oppScore;
        const srvCheck = COURT.validateServiceLanding(pos.x, pos.z, this.servingTeam, srvScore, doubles);
        inB = srvCheck.ok;
        if (srvCheck.ok) {
          winner = this.servingTeam;
          this.showBanner('ACE! GIAO CẦU ĂN ĐIỂM TRỰC TIẾP!', '#35f5c6');
        } else {
          winner = -this.servingTeam;
          this.showBanner(srvCheck.reason, '#ff5c4d');
        }
      }
    } else if (pos.z * this.shuttleLastTeam > 0) {
      winner = -this.shuttleLastTeam;
      this.showBanner(this.touchedNet ? 'CẦU VƯỚNG LƯỚI (NET FAULT)!' : 'LỖI!', '#ff5c4d');
    } else if (inB) {
      winner = this.shuttleLastTeam;
      this.showBanner('TRONG SÂN (IN)!', '#35f5c6');
    } else {
      winner = -this.shuttleLastTeam;
      this.showBanner('NGOÀI SÂN (OUT)!', '#ff5c4d');
    }

    this.lastImpactIn = inB;
    this.lastPointWinner = winner;

    const hw = doubles ? COURT.HALF_W_DOUBLES : COURT.HALF_W_SINGLES;
    const checkZ = (this.isServeShotInFlight && doubles) ? COURT.DOUBLES_LONG_SRV_Z : COURT.HALF_L;
    const rawLineDist = Math.min(Math.abs(Math.abs(pos.x) - hw), Math.abs(Math.abs(pos.z) - checkZ));
    this.lastLineDistMM = Math.max(0.5, Math.abs(rawLineDist - SHUTTLE_RADIUS) * 1000);
    // Auto-suggest Hawk-Eye Challenge for close calls within 0.26m of any line!
    this.canChallenge = (rawLineDist <= 0.26 && this.challengesLeft > 0);
    document.getElementById('btn-challenge').style.display = this.canChallenge ? 'block' : 'none';

    this.awardPointAndAdvance(winner);
  }

  callRefereeFault(winnerTeam, reason) {
    if (this.isMatchOver || this.isMenuDemo) return;
    this.isRallyActive = false;
    this.waitingPlayerServe = false;
    this.shuttleInFlight = false;
    this.pendingImpacts = [];
    this.queuedShot = null;
    this.canChallenge = false;
    document.getElementById('btn-challenge').style.display = 'none';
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
      if (this.playerSets >= 2 || this.oppSets >= 2) {
        this.finishMatch(this.playerSets > this.oppSets);
        return;
      }
      this.playerScore = 0; this.oppScore = 0;
      this.intervalShown = false;
      this.challengesLeft = 2;
      this.showUmpireCall(`HẾT SET • ĐỔI SÂN SANG SET ${this.playerSets + this.oppSets + 1}!`);
    }

    this.refreshScoreboard();
    if (this.isOnlineMatch && this.onlineIsHost) {
      const sc = [this.playerScore, this.oppScore, this.playerSets, this.oppSets, this.servingTeam];
      this.social.sendReliableMatchEvent({ kind: 'SCORE', sc });
      this.social.sendHostSnapshot(this._buildOnlineSnapshot(), true);
    }
    // Disable slow-mo replay during online matches so Host never freezes snapshots
    const canReplay = this.pointReplayEnabled && !this.isOnlineMatch && !this.isMenuDemo && this.mode !== 'Training' &&
                      !this.hawkEyeActive && this.replayFrames.length >= 16;
    if (canReplay) {
      setTimeout(() => {
        if (!this.isMatchOver && !this.hawkEyeActive && !this.isMenuDemo && !this.isRallyActive) {
          this.startPointReplay();
        }
      }, this.canChallenge ? 2600 : 750);
    } else {
      setTimeout(() => {
        if (!this.isMatchOver && !this.hawkEyeActive && !this.isMenuDemo) this.prepareServe();
      }, this.canChallenge ? 3200 : 1500);
    }
  }

  captureActorReplay(a) {
    return {
      pos: a.root.position.clone(),
      rotY: a.root.rotation.y,
      rotX: a.root.rotation.x,
      rotZ: a.root.rotation.z,
      actName: a.currentActionName || 'ReadyIdle',
      actTime: a.currentAction ? a.currentAction.time : 0,
      upName: a.currentUpperActionName || 'ReadyIdle',
      upTime: a.currentUpperAction ? a.currentUpperAction.time : 0,
      upW: a.currentUpperAction ? a.currentUpperAction.getEffectiveWeight() : 1.0,
      racketQ: a.racketHolder ? a.racketHolder.quaternion.clone() : null
    };
  }

  applyActorReplay(a, s0, s1, alpha, shuttleWorldPos) {
    a.root.position.lerpVectors(s0.pos, s1.pos, alpha);
    a.root.rotation.y = THREE.MathUtils.lerp(s0.rotY, s1.rotY, alpha);
    a.root.rotation.x = THREE.MathUtils.lerp(s0.rotX, s1.rotX, alpha);
    a.root.rotation.z = THREE.MathUtils.lerp(s0.rotZ, s1.rotZ, alpha);
    if (a.blobShadow) {
      a.blobShadow.position.y = -a.root.position.y + 0.008;
      a.blobShadow.scale.setScalar(THREE.MathUtils.lerp(1.0, 0.62, Math.min(1, a.root.position.y / 1.4)));
    }
    if (a.mixer) {
      // Stop all clips cleanly and scrub exact recorded body + upper-body swing pose!
      for (const k in a.actions) { a.actions[k].setEffectiveWeight(0); }
      for (const k in a.upperActions) { a.upperActions[k].setEffectiveWeight(0); }
      const baseAct = a.actions[s0.actName] || a.actions['ReadyIdle'];
      if (baseAct) {
        baseAct.enabled = true;
        baseAct.setEffectiveWeight(1.0);
        baseAct.setEffectiveTimeScale(0);
        baseAct.play();
        const dur = baseAct.getClip().duration || 1;
        baseAct.time = ((s0.actName === s1.actName ? THREE.MathUtils.lerp(s0.actTime, s1.actTime, alpha) : s0.actTime) % dur + dur) % dur;
      }
      if (s0.upW > 0.05) {
        const upAct = a.upperActions[s0.upName] || a.upperActions['ReadyIdle'];
        if (upAct) {
          upAct.enabled = true;
          upAct.setEffectiveWeight(THREE.MathUtils.lerp(s0.upW, s1.upW, alpha));
          upAct.setEffectiveTimeScale(0);
          upAct.play();
          const udur = upAct.getClip().duration || 1;
          upAct.time = ((s0.upName === s1.upName ? THREE.MathUtils.lerp(s0.upTime, s1.upTime, alpha) : s0.upTime) % udur + udur) % udur;
        }
      }
      a.mixer.update(0);
    }
    if (a.racketHolder && s0.racketQ && s1.racketQ) {
      a.racketHolder.quaternion.slerpQuaternions(s0.racketQ, s1.racketQ, alpha);
    }
    a.closeRightHandFingers();
    if (shuttleWorldPos) a.updateHeadTracking(shuttleWorldPos);
  }

  startPointReplay() {
    if (this.replayActive || this.replayFrames.length < 14) {
      this.prepareServe();
      return;
    }
    this.replayActive = true;
    this._lastReplayIdx = -1;
    // Keep HAWK-EYE button visible & clickable during replay if player still has a close-line challenge!
    document.getElementById('btn-challenge').style.display = this.canChallenge ? 'block' : 'none';
    document.getElementById('replay-overlay').style.display = 'flex';
    this.shuttleTrail.clear();
    // Play back up to the final ~2.5s of the winning rally (up to 76 frames @ 30Hz) at crisp 0.48x slow-mo!
    const startIdx = Math.max(0, this.replayFrames.length - 76);
    this.replayPlayIdx = startIdx;
    this.replaySavedState = {
      athletes: this.athletes.map(a => ({ a, pos: a.root.position.clone(), rotY: a.root.rotation.y, rotX: a.root.rotation.x, rotZ: a.root.rotation.z })),
      sPos: this.shuttlePos.clone()
    };
  }

  finishPointReplay() {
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
    if (!this.isMatchOver && !this.hawkEyeActive && !this.isMenuDemo) this.prepareServe();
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
        coins = TOURNAMENTS[this.tourIdx].coins;
        pts = TOURNAMENTS[this.tourIdx].pts;
        if (this.tourIdx === Save.unlockedTour) Save.unlockedTour = this.tourIdx + 1;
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
    document.getElementById('hud-screen').classList.remove('active');
    document.getElementById('end-screen').classList.add('active');
    document.getElementById('end-title').textContent = matchWon
      ? (this.mode === 'Knockout' && this.koBracket?.finished ? '🏆 VÔ ĐỊCH BWF CUP!' : 'CHIẾN THẮNG TUYỆT ĐỐI!')
      : 'CỐ GẮNG LẦN SAU!';
    document.getElementById('end-detail').textContent = `Tỉ số Set: ${this.playerSets} - ${this.oppSets} • Xu: ${Save.coins} • Hạng TG: #${Save.worldRank}`;
  }

  triggerHawkEye() {
    if (!this.canChallenge || this.challengesLeft <= 0 || this.hawkEyeActive) return;
    this.canChallenge = false;
    this.hawkEyeActive = true;
    this.replayActive = false;
    document.getElementById('replay-overlay').style.display = 'none';
    document.getElementById('btn-challenge').style.display = 'none';
    this.landingGroup.visible = false;
    this.aimReticle.visible = false;
    this.showBanner('HAWK-EYE 3D OFFICIAL CHALLENGE...', '#00f0ff');

    // Dim green court floor during Hawk-Eye so white lines & 3.2cm cork impact mark pop!
    const savedCourtColors = [];
    if (this.arenaScene) {
      this.arenaScene.traverse(o => {
        if (o.isMesh && o.material && ((o.material.name || o.name || '').toLowerCase().includes('courtsurface') || o.name === 'Court_Floor')) {
          savedCourtColors.push([o.material, o.material.color.clone()]);
          o.material.color.setHex(0x0a2e1a);
        }
      });
    }

    this.hawkEyeSystem.start({
      trajectory: this.hawkEyeTrail,
      landingPos: this.lastImpactPos.clone(),
      isIn: this.lastImpactIn,
      distanceToLineMM: this.lastLineDistMM
    }, this.athletes, () => {
      savedCourtColors.forEach(([m, c]) => m.color.copy(c));
      const playerWasAwarded = this.lastPointWinner < 0;
      if (!playerWasAwarded) this.challengesLeft = Math.max(0, this.challengesLeft - 1);
      this.refreshScoreboard();
      this.hawkEyeActive = false;
      this.aimReticle.visible = true;
      if (!this.isMatchOver && !this.isMenuDemo) this.prepareServe();
    });
  }

  refreshScoreboard() {
    document.getElementById('challenge-dots').textContent = 'CHALLENGE ' + ('●'.repeat(this.challengesLeft) || '0');
    if (this.mode === 'Training') {
      document.getElementById('score-player').textContent = this.trainHits;
      document.getElementById('sets-player').textContent = '★';
      document.getElementById('sets-opp').textContent = '•';
      document.getElementById('score-sets').textContent = 'DRILL';
      document.getElementById('score-opp').textContent = this.trainAttempts;
      return;
    }
    document.getElementById('score-player').textContent = this.playerScore;
    document.getElementById('score-opp').textContent = this.oppScore;
    document.getElementById('sets-player').textContent = this.playerSets;
    document.getElementById('sets-opp').textContent = this.oppSets;
    document.getElementById('score-sets').textContent = `SET ${this.playerSets + this.oppSets + 1}`;
    document.getElementById('srv-player').classList.toggle('on', this.servingTeam < 0);
    document.getElementById('srv-opp').classList.toggle('on', this.servingTeam > 0);
  }

  showBanner() {
    // Intentionally hidden — clean unobstructed court (all stroke/skill tags show cleanly beside the Power Gauge!)
  }

  showUmpireCall() {
    // Intentionally hidden — clean unobstructed court!
  }

  loop(now) {
    if (this.isPaused) {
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
      if (this._fpsAccum >= 2.5 && this._dprCooldown <= 0) {
        const avgFps = this._fpsFrames / this._fpsAccum;
        this._fpsFrames = 0;
        this._fpsAccum = 0;
        let nextDpr = this.curDpr;
        if (avgFps < 40 && this.curDpr > this.minDpr) nextDpr = Math.max(this.minDpr, +(this.curDpr - 0.15).toFixed(2));
        else if (!this.isMobile && avgFps >= 58 && this.curDpr < this.maxDpr) nextDpr = Math.min(this.maxDpr, +(this.curDpr + 0.10).toFixed(2));
        if (Math.abs(nextDpr - this.curDpr) >= 0.05) {
          this.curDpr = nextDpr;
          this.renderer.setPixelRatio(this.curDpr);
          this._dprCooldown = 5.0;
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

    // Update realistic Official animations (throttled to ~20 Hz on mobile to save ~65% skinning CPU!)
    if (this.officialMixers && this.officialMixers.length > 0) {
      if (this.isMobile) {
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
    // FULL 1.85s 3-PHASE CINEMATIC SHUTTLE EXCHANGE (Umpire Arm Lift -> Parabolic Toss -> Player Catch!)
    if (this.umpireToss) {
      const ut = this.umpireToss;
      ut.elapsed += rawDt;
      const t = Math.min(1, ut.elapsed / ut.dur);
      const isPortrait = this.camera.aspect < 0.95;

      // Update Player endpoint live
      if (this.human) {
        ut.end.set(this.human.root.position.x + 0.18, 1.32, this.human.root.position.z + 0.22);
      }

      // 1. Chair Umpire animated arm lift & overhead flick toss (applied AFTER mixer so always visibly moves!)
      let armLift = 0;
      if (t < 0.32) {
        armLift = (t / 0.32) * 1.45; // Raise arm high holding new shuttle
      } else if (t < 0.56) {
        const f = (t - 0.32) / 0.24;
        armLift = 1.45 - Math.sin(f * Math.PI * 0.5) * 1.15; // Brisk forward toss flick!
      } else {
        armLift = Math.max(0, 0.30 * (1 - (t - 0.56) / 0.44));
      }
      if (this.umpireRightArm) {
        this._uQuat.setFromAxisAngle(this._tmpProj.set(1, 0, 0), -armLift);
        this.umpireRightArm.quaternion.multiply(this._uQuat);
      }
      if (this.umpireRightForeArm) {
        this._uQuat.setFromAxisAngle(this._tmpProj.set(1, 0, 0), -armLift * 0.45);
        this.umpireRightForeArm.quaternion.multiply(this._uQuat);
      }
      if (this.umpireSpine) {
        const lean = Math.sin(Math.min(1, t * 1.5) * Math.PI) * 0.24;
        this._uQuat.setFromAxisAngle(this._tmpProj.set(1, 0, 0), lean);
        this.umpireSpine.quaternion.multiply(this._uQuat);
      }

      // 2. Shuttlecock trajectory across phases (held -> high arc toss -> caught in player's hand!)
      if (this.tossShuttleObj) {
        if (t < 0.32) {
          this.tossShuttleObj.position.set(ut.start.x, ut.start.y + (t / 0.32) * 0.32, ut.start.z);
          this.tossShuttleObj.rotation.set(-0.4, t * 6, 0);
        } else if (t < 0.74) {
          if (!ut.tossedSound) {
            ut.tossedSound = true;
            this.sound.playHit('NetShot', false, -2.5, 0.9, false, 0);
          }
          const ft = (t - 0.32) / 0.42;
          this.tossShuttleObj.position.lerpVectors(ut.start, ut.end, ft);
          this.tossShuttleObj.position.y += 0.32 * (1 - ft) + Math.sin(ft * Math.PI) * 1.55;
          this.tossShuttleObj.rotation.y += rawDt * 11;
          this.tossShuttleObj.rotation.x = -0.8 + ft * 1.8;
        } else {
          if (!ut.caughtSound) {
            ut.caughtSound = true;
            this.sound.play('win', 0.58);
            if (this.human) this.human.playStrokeAnim('ServeShort', false, 1.15, 'serve');
          }
          this.tossShuttleObj.position.copy(ut.end);
          this.tossShuttleObj.position.y = 1.12;
          this.tossShuttleObj.scale.setScalar(1.0);
        }
      }

      // 3. Broadcast Camera pan framing BOTH Chair Umpire (-3.85, 2.4, 0) & Player cleanly on mobile + PC!
      if (this.human && !this.hawkEyeActive && !this.replayActive) {
        const pPos = this.human.root.position;
        const focusX = THREE.MathUtils.lerp(-2.35, pPos.x, Math.min(1, Math.max(0, (t - 0.15) / 0.65)));
        const focusY = THREE.MathUtils.lerp(2.05, 1.30, Math.min(1, Math.max(0, (t - 0.20) / 0.60)));
        const focusZ = THREE.MathUtils.lerp(0.0, pPos.z, Math.min(1, Math.max(0, (t - 0.15) / 0.65)));
        const camDist = isPortrait ? 6.8 : 5.2;
        this._camGoal.set(focusX * 0.45 + 1.2, 2.85, pPos.z - camDist);
        this.camera.position.lerp(this._camGoal, Math.min(1, 5.5 * rawDt));
        this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, isPortrait ? 56 : 46, Math.min(1, 5 * rawDt));
        this.camera.updateProjectionMatrix();
        this.camera.lookAt(focusX, focusY, focusZ);
        if (this.tossShuttleObj) this.human.updateHeadTracking(this.tossShuttleObj.position);
      }

      if (t >= 1) {
        if (this.human) {
          this.human.targetBodyRotY = 0;
          this.human.playAnim('ReadyIdle', 0.15, 1.0);
        }
        if (this.tossShuttleObj) {
          this.tossShuttleObj.scale.setScalar(1.0);
          this.tossShuttleObj.visible = false;
        }
        if (this.shuttleObj) this.shuttleObj.visible = true;
        this.umpireToss = null;
      }
    }
    if (this.crowdData && this.crowdCheerTimer > 0) {
      this.crowdCheerTimer = Math.max(0, this.crowdCheerTimer - rawDt);
      this._crowdTick = ((this._crowdTick || 0) + 1) % (this.isMobile ? 4 : 1);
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
      // FULL ANIMATED 0.48x Broadcast Slow-Mo Point Replay (athletes run, jump-smash, swing, trail & shockwave!)
      const rDt = Math.min(0.05, rawDt);
      this.replayPlayIdx += rDt * 30 * 0.48;
      const idx = Math.floor(this.replayPlayIdx);
      if (idx >= this.replayFrames.length - 1) {
        this.finishPointReplay();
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
            this.applyActorReplay(this.athletes[ai], f0.actors[ai], f1.actors[ai], a, this.shuttleObj.position);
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
        const sp = this.shuttleObj.position;
        const sideX = sp.x >= 0 ? -5.1 : 5.1;
        this._camGoal.set(sideX, 2.55, THREE.MathUtils.clamp(sp.z - 2.6, -8.2, 5.8));
        this.camera.position.lerp(this._camGoal, 4.5 * rDt);
        this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, 42, 4.5 * rDt);
        this.camera.updateProjectionMatrix();
        this.camera.lookAt(sp.x * 0.55, Math.max(0.55, sp.y * 0.68), sp.z * 0.80);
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
      this.camera.position.lerp(new THREE.Vector3(cx, cy, cz), 3.5 * dt);
      this.camera.lookAt(0.4, 1.15, 0.3);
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
          const willBeIn = COURT.isInBounds(predSim.pos.x, predSim.pos.z, doubles, 0.04);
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
      this.landingGroup.visible = showLanding;

      // Optional Move Assist nudges steering only while player is holding WASD or Joystick
      if (this.footworkAssist > 0.05 && this.isRallyActive && !this.waitingPlayerServe && stick.lengthSq() > 0.02 && showLanding && predSim && localAct) {
        const idealX = predSim.pos.x + 0.14 * localFlip;
        const idealZ = localTeam < 0
          ? THREE.MathUtils.clamp(predSim.pos.z - 0.24, -7.8, -0.65)
          : THREE.MathUtils.clamp(predSim.pos.z + 0.24, 0.65, 7.8);
        const dx = (idealX - localAct.root.position.x) * localFlip;
        const dz = (idealZ - localAct.root.position.z) * localFlip;
        const d = Math.hypot(dx, dz);
        if (d > 0.34) {
          const ax = dx / d, az = dz / d;
          const dot = mx * ax + mz * az;
          if (dot > 0.20) {
            mx = THREE.MathUtils.lerp(mx, ax, 0.30 * this.footworkAssist);
            mz = THREE.MathUtils.lerp(mz, az, 0.30 * this.footworkAssist);
          }
        }
      }

      // Process 0.40s Pure Badminton / Badminton 27 Shot Input Buffer (carrying charged powerResult!)
      if (this.queuedShot) {
        this.queuedShot.ttl -= dt;
        const prevBiasX = this.dragAimBias.x;
        this.dragAimBias.x = this.queuedShot.aimX;
        const fired = this.tryExecuteHumanShot(this.queuedShot.baseBtn, this.queuedShot.isDragUp, this.queuedShot.powerResult);
        this.dragAimBias.x = prevBiasX;
        if (fired || this.queuedShot.ttl <= 0) this.queuedShot = null;
      }

      if (this.waitingPlayerServe && !this.umpireToss) {
        // Allow subtle stance adjustment while preparing to serve (stepping on line triggers BWF Foot Fault on serve!)
        mx *= 0.38; mz *= 0.38;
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
      const showGauge = (this.powerGauge.isCharging && this.powerGauge.holdTime >= 0.12) || this.powerGauge.flashTimer > 0 || this.shotActionTimer > 0;
      if (actBox) actBox.style.display = this.shotActionTimer > 0 ? 'block' : 'none';
      if (pgWrap) {
        pgWrap.style.display = showGauge ? 'flex' : 'none';
        if (showGauge) {
          const { w, h } = this.getViewportSize();
          this._tmpProj.copy(this.human.root.position);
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
          const sweetMax = this.human.stamina > 50 ? 0.88 : 0.78;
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

      const tgt = this.computePlayerTarget('Clear');
      this.aimReticle.position.set(tgt.x, 0.018, tgt.z);

      if (this.mode === 'Training' && !this.shuttleInFlight) {
        this.trainTimer -= dt;
        if (this.trainTimer <= 0) {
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
          myAct.update(dt, this.sound, false, true);
          if (this.shuttleInFlight) myAct.updateHeadTracking(this.shuttlePos);
          const posState = {
            x: myAct.root.position.x,
            z: myAct.root.position.z,
            vx: myAct.vel.x,
            vz: myAct.vel.z,
            rotY: myAct.root.rotation.y,
            rid: this._guestRallyId >= 0 ? this._guestRallyId : 0
          };
          const sentSeq = this.social.sendGuestInput(gx, gz, null, null, posState);
          if (sentSeq != null) this._lastGuestInputSentSeq = sentSeq;
        }

        // Local-clock adaptive snapshot interpolation buffer for remote athletes
        const interpDelay = this._getGuestInterpDelayMs();
        const renderTime = nowPerf - interpDelay;
        this.athletes.forEach(a => {
          if (a === myAct) return;
          const sample = this._sampleRemoteInterp(a, renderTime);
          if (sample) {
            const dx = sample.x - a.root.position.x;
            const dz = sample.z - a.root.position.z;
            const moveSpd = Math.hypot(dx, dz) / Math.max(0.001, dt);
            a.root.position.set(sample.x, sample.y, sample.z);
            a.root.rotation.y = sample.rotY;
            if (!a.isFullBodyAnim && !a.isSwinging) {
              if (moveSpd > 0.35) {
                const fwd = a.teamSide < 0 ? dz : -dz;
                a.playAnim(fwd >= 0 ? 'RunForward' : 'RunBackward', 0.10, 1.15);
              } else {
                a.playAnim('ReadyIdle', 0.12, 1.0);
              }
            }
          }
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
        this.shuttleTrail.update(this.shuttlePos, this.camera.position, this.shuttleInFlight);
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
        // Offline singleplayer path
        this.athletes.forEach(a => {
          if (!a.isHuman && !a.isRemoteHuman) this.updateAI(a, dt);
          if (this.isRallyActive && this.shuttleInFlight) {
            a.updatePreSwingGrip(this.shuttlePos);
            if (!a.isSwinging) a.resetBodyOrientation(this.shuttlePos);
          }
          a.update(dt, this.sound, false);
          if (this.shuttleInFlight) a.updateHeadTracking(this.shuttlePos);
        });
        this.stepShuttlePhysics(dt);
      }

      // Record 30Hz ring-buffer with FULL athlete animations, swings, grips & hit events for Point-Winner Slow-Mo Replay!
      if (this.isRallyActive && this.mode !== 'Training') {
        this.replaySampleAccum += dt;
        if (this.replaySampleAccum >= 0.032 || this._pendingHitReplay) {
          this.replaySampleAccum = 0;
          this.replayFrames.push({
            sPos: this.shuttlePos.clone(),
            sQuat: this.shuttleObj.quaternion.clone(),
            actors: this.athletes.map(a => this.captureActorReplay(a)),
            hitEvent: this._pendingHitReplay || null
          });
          this._pendingHitReplay = null;
          if (this.replayFrames.length > 110) this.replayFrames.shift();
        }
      }

      if (this.waitingPlayerServe && !this.umpireToss) {
        // Pinch the shuttlecock by the feather rim with Left Thumb + Index fingertips (NOT stabbed into wrist!)
        this.human.isHoldingServeShuttle = true;
        if (this.human.currentUpperAction !== this.human.upperActions['ServeShort']) {
          this.human.playUpperAnim('ServeShort', 0.14, 0.08);
        }
        if (this.human.leftPinchNode) {
          this.human.root.updateMatrixWorld(true);
          this.human.leftPinchNode.getWorldPosition(this.shuttlePos);
          // Offset shuttle center forward/down from feather-rim pinch so cork hangs cleanly toward racket face!
          this.shuttlePos.x -= 0.042;
          this.shuttlePos.y = Math.min(this.shuttlePos.y - 0.068, 1.04);
          this.shuttlePos.z += 0.036;
        } else {
          this.shuttlePos.set(this.human.root.position.x + 0.14, 1.02, this.human.root.position.z + 0.28);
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

      const stamRatio = this.human.stamina / Math.max(1, this.human.attrs.maxStamina);
      const stamFill = this.dom.stamFill || (this.dom.stamFill = document.getElementById('stamina-fill'));
      stamFill.style.width = `${stamRatio * 100}%`;
      stamFill.classList.toggle('low-stamina', stamRatio < 0.28);

      const shFill = this.dom.shFill || (this.dom.shFill = document.getElementById('shuttle-fill'));
      shFill.style.width = `${this.shuttleWear}%`;
      shFill.classList.toggle('warn-shuttle', this.shuttleWear < 65 && this.shuttleWear >= 40);
      shFill.classList.toggle('worn-shuttle', this.shuttleWear < 40);
      const shPct = this.dom.shPct || (this.dom.shPct = document.getElementById('shuttle-pct'));
      const shTxt = this.shuttleWear <= 10 ? `${Math.round(this.shuttleWear)}% (HỎNG)` : (this.shuttleWear <= 50 ? `${Math.round(this.shuttleWear)}% (NÁT)` : `${Math.round(this.shuttleWear)}%`);
      if (shPct.textContent !== shTxt) shPct.textContent = shTxt;
      const swapBtn = this.dom.swapBtn || (this.dom.swapBtn = document.getElementById('btn-change-shuttle'));
      const needSwap = ((!this.isRallyActive && this.shuttleWear <= 50) || this.shuttleWear <= 10);
      swapBtn.style.display = needSwap ? 'inline-block' : 'none';
      swapBtn.classList.toggle('pulse-shuttle', needSwap);

      const ring = this.dom.ring || (this.dom.ring = document.getElementById('timing-ring'));
      const bhInd = this.dom.bhInd || (this.dom.bhInd = document.getElementById('bh-indicator'));
      const canHit = this.isRallyActive && this.shuttleInFlight && this.shuttleLastTeam !== -1 &&
                     this.human.canReach(this.shuttlePos, 0.48) && this.shuttlePos.z < 0.28;
      const incomingBH = this.isRallyActive && this.shuttleInFlight && this.shuttleLastTeam !== -1 &&
                         this.shuttlePos.z < 1.2 &&
                         (this.shuttlePos.x - this.human.root.position.x) > (this.shuttlePos.y > 1.65 ? 0.14 : 0.06);
      if (bhInd) bhInd.style.display = incomingBH ? 'block' : 'none';
      ring.style.display = canHit ? 'block' : 'none';
      if (canHit) {
        const { w, h } = this.getViewportSize();
        this._tmpProj.copy(this.shuttlePos).project(this.camera);
        ring.style.left = `${(this._tmpProj.x * 0.5 + 0.5) * w}px`;
        ring.style.top = `${(-this._tmpProj.y * 0.5 + 0.5) * h}px`;
        // Closing Concentric Timing Ring: Cyan (Backhand!) | Gold (Early) -> Emerald (Perfect!) -> Red (Late!)
        const localZ = this.shuttlePos.z - this.human.root.position.z;
        const tScale = THREE.MathUtils.clamp(0.75 + Math.max(0, localZ) * 0.95, 0.65, 1.85);
        ring.style.transform = `translate(-50%, -50%) scale(${tScale.toFixed(2)})`;
        ring.style.borderColor = incomingBH ? '#4ee6ff' : (localZ > 0.72 ? '#ffd65a' : (localZ < -0.06 || this.shuttlePos.y < 0.85 ? '#ff5c4d' : '#35f5c6'));
      }

      if (!this.umpireToss) {
        const portraitPull = this.viewAspect < 1.1 ? (1.1 - this.viewAspect) * 2.5 : 0;

        // DYNAMIC CONTEXTUAL FOV & ZOOM + 2v2 WIDER DOUBLES CAMERA (+5 deg FOV & +1.75m back so Partner is always in view!)
        const isDoubles = this.mode === 'Doubles';
        const isHighDeepLob = this.isRallyActive && this.shuttleInFlight && this.shuttleLastTeam > 0 &&
                              (this.shuttlePos.y > 3.5 || (predSim && predSim.pos.z < -4.8));
        const isJumpSmashing = this.human.isJumping;
        const doublesFov = isDoubles ? 5.0 : 0;
        const targetFov = this.baseFov + doublesFov + (isJumpSmashing ? -4.5 : (isHighDeepLob ? 5.0 : 0));
        if (Math.abs(this.camera.fov - targetFov) > 0.05) {
          this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFov, 5.5 * dt);
          this.camera.updateProjectionMatrix();
        }
        const doublesPullZ = isDoubles ? -1.75 : 0;
        const zoomZ = (isJumpSmashing ? 0.75 : (isHighDeepLob ? -0.90 : 0)) + doublesPullZ;

        const camActor = (this.isOnlineMatch && !this.onlineIsHost) ? (this._getActorBySlot(this.onlineSlot) || this.human) : this.human;
        const flipZ = (this.isOnlineMatch && !this.onlineIsHost && this.onlineSlot >= 2) ? -1 : 1;

        if (this.camPreset === 0) {
          const followX = camActor.root.position.x * 0.35;
          const deepBackPull = Math.max(0, (Math.abs(camActor.root.position.z) - 5.5) * 0.65);
          this._camGoal.set(followX, 4.25 + (isDoubles ? 0.45 : 0) + portraitPull * 0.40, flipZ * (-11.45 - portraitPull - deepBackPull + zoomZ));
          this.camera.position.lerp(this._camGoal, 6.0 * dt);
          this.camera.lookAt(followX * 0.45, 0.72, flipZ * (-1.55 - deepBackPull * 0.25));
        } else if (this.camPreset === 1) {
          const p = camActor.root.position;
          const followX = p.x * 0.40;
          const cz = flipZ * (Math.min(-10.4, (p.z * flipZ) - 5.2) - portraitPull * 0.7 + zoomZ);
          this._camGoal.set(followX, 3.65 + (isDoubles ? 0.4 : 0) + portraitPull * 0.35, cz);
          this.camera.position.lerp(this._camGoal, 6.5 * dt);
          this.camera.lookAt(followX * 0.45, 1.15, flipZ * 0.65);
        } else {
          const followX = camActor.root.position.x * 0.30;
          this._camGoal.set(followX, 7.6 + (isDoubles ? 0.6 : 0) + portraitPull * 0.5, flipZ * (-12.4 - portraitPull + zoomZ));
          this.camera.position.lerp(this._camGoal, 6.0 * dt);
          this.camera.lookAt(followX * 0.35, 0.45, flipZ * -0.55);
        }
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
