// Shared cache-busting version for dynamic assets
export const ASSET_VERSION = 'v=53';

// ============================================================================
// BWF OFFICIAL COURT CONSTANTS & LAWS OF BADMINTON
// Three.js Right-Handed World Axes - Camera at Z < 0 looking +Z:
//   +Z = Forward toward Opponent / Net
//   -Z = Backward toward Player baseline
//   -X = Screen RIGHT for Player Forehand side & Right Service Box
//   +X = Screen LEFT for Player Backhand side & Left Service Box
// ============================================================================
export const COURT = {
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

export const GRAVITY = 9.81;
export const BASE_VT = 6.55;
export const SHUTTLE_RADIUS = 0.032;

export const TOURNAMENTS = [
  { name: 'Giải CLB Hà Nội', tier: 'SUPER 100', arenaIdx: 0, opp: 'Minh Anh', diff: 0, coins: 250, pts: 120, model: 'Athlete_Male_Blue' },
  { name: 'Vietnam Open S100', tier: 'SUPER 100', arenaIdx: 0, opp: 'Tuấn Kiệt', diff: 0, coins: 400, pts: 220, model: 'Athlete_Female_Gold' },
  { name: 'Thailand Masters S300', tier: 'SUPER 300', arenaIdx: 1, opp: 'Kunlavut S.', diff: 1, coins: 650, pts: 380, model: 'Athlete_Male_Blue' },
  { name: 'Malaysia Open S500', tier: 'SUPER 500', arenaIdx: 2, opp: 'Lee Zii K.', diff: 1, coins: 900, pts: 550, model: 'Athlete_Female_Teal' },
  { name: 'Denmark Open S750', tier: 'SUPER 750', arenaIdx: 3, opp: 'Anthony G.', diff: 2, coins: 1400, pts: 850, model: 'Athlete_Male_Blue' },
  { name: 'All England S1000', tier: 'SUPER 1000', arenaIdx: 4, opp: 'Viktor A.', diff: 2, coins: 2000, pts: 1200, model: 'Athlete_Female_Gold' },
  { name: 'BWF World Tour Finals', tier: 'WT FINALS', arenaIdx: 5, opp: 'Shi Yu Q.', diff: 3, coins: 3000, pts: 1800, model: 'Athlete_Male_Blue' },
  { name: 'Vô Địch Thế Giới', tier: 'WT FINALS', arenaIdx: 5, opp: 'Lin Dan Prime', diff: 3, coins: 5000, pts: 3000, model: 'Athlete_Female_Teal' }
];

export const ARENA_THEMES = [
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

export const CUSTOM_FLAGS = ['🇻🇳', '🇯🇵', '🇮🇩', '🇩🇰', '🇲🇾', '🇰🇷', '🇨🇳', '🇹🇭', '🇺🇸'];
export const CUSTOM_JERSEYS = [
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
export const CUSTOM_SKINS = [
  { name: 'Mặc định', mul: [1.0, 1.0, 1.0] },
  { name: 'Sáng',     mul: [1.10, 1.08, 1.06] },
  { name: 'Châu Á',   mul: [1.02, 0.99, 0.94] },
  { name: 'Rám nắng', mul: [0.90, 0.84, 0.78] },
  { name: 'Nâu mật',  mul: [0.76, 0.68, 0.60] },
  { name: 'Nâu đậm',  mul: [0.58, 0.50, 0.44] }
];
export const CUSTOM_BANDS = ['#d92626', '#0ea5e9', '#ffd65a', '#10b981', '#ffffff', '#111827', '#a855f7', '#f97316'];

export const ATHLETE_KEYS = ['Athlete_Male_Red', 'Athlete_Male_Blue', 'Athlete_Female_Gold', 'Athlete_Female_Teal'];
export const ATHLETE_NAMES = ['Nam Á (Đỏ)', 'Nam Pro (Xanh)', 'Nữ Tóc Búi', 'Nữ Tóc Ngọc'];

export const SWING_TIMING = {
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

export const AI_PROFILES = [
  { name: 'CÂU LẠC BỘ',   moveSpeed: 4.55, reaction: 0.19, aiHitRadius: 0.94, predictionError: 0.34, gripFactor: 6.2,  recovery: 0.56, iq: 0.35, margin: 0.44, unforcedErr: 0.08, jumpSmash: 0.20, smashPower: 0.90, netPrec: 0.96, stamRec: 1.00, maxStam: 100 },
  { name: 'QUỐC GIA',     moveSpeed: 5.30, reaction: 0.14, aiHitRadius: 1.06, predictionError: 0.18, gripFactor: 9.0,  recovery: 0.78, iq: 0.65, margin: 0.28, unforcedErr: 0.04, jumpSmash: 0.50, smashPower: 1.02, netPrec: 1.06, stamRec: 1.08, maxStam: 112 },
  { name: 'TOP 10 TG',    moveSpeed: 5.85, reaction: 0.10, aiHitRadius: 1.16, predictionError: 0.09, gripFactor: 12.0, recovery: 0.92, iq: 0.87, margin: 0.16, unforcedErr: 0.02, jumpSmash: 0.75, smashPower: 1.13, netPrec: 1.18, stamRec: 1.16, maxStam: 124 },
  { name: 'HUYỀN THOẠI',  moveSpeed: 6.30, reaction: 0.07, aiHitRadius: 1.24, predictionError: 0.04, gripFactor: 15.0, recovery: 1.00, iq: 0.97, margin: 0.10, unforcedErr: 0.01, jumpSmash: 0.90, smashPower: 1.22, netPrec: 1.26, stamRec: 1.24, maxStam: 136 }
];

// Online multiplayer physics and synchronization constants
export const NET_PHYSICS_DT = 1 / 60;
export const NET_MAX_SUBSTEPS = 4;
export const NET_HISTORY_MS = 420;
export const NET_MAX_REWIND_MS = 260;
export const NET_MAX_SHOT_AGE_MS = 650;
export const NET_INPUT_TIMEOUT_MS = 480;
export const NET_INTERP_DELAY_P2P_MS = 50;
export const NET_INTERP_DELAY_HIGH_P2P_MS = 75;
export const NET_INTERP_DELAY_CLOUD_MS = 95;
export const NET_REMOTE_MAX_EXTRAP_MS = 60;
export const NET_SHUTTLE_SNAP_ERR = 0.95;
export const NET_SHUTTLE_SOFT_ERR = 0.16;
export const NET_VISUAL_DECAY_RATE = 16;
export const NET_REMOTE_MAX_BUF = 24;
export const NET_REMOTE_BUF_MAX_AGE_MS = 700;
export const NET_SHUTTLE_MAX_EXTRAP_SEC = 0.24;
export const NET_REMOTE_POS_REPORT_TOLERANCE = 1.35;
export const NET_ONLINE_PLAYER_STATS = {
  moveSpeed: 5.65,
  smashPower: 1.08,
  netPrecision: 1.08,
  staminaRecovery: 1.10,
  maxStamina: 115
};
