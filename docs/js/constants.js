// Shared cache-busting version for dynamic assets
export const ASSET_VERSION = 'v=130';

// ============================================================================
// BWF OFFICIAL COURT CONSTANTS & LAWS OF BADMINTON
// Three.js Right-Handed World Axes - Camera at Z < 0 looking +Z:
//   +Z = Forward toward Opponent / Net
//   -Z = Backward toward Player baseline
//   -X = Screen RIGHT for Player Forehand side & Right Service Box
//   +X = Screen LEFT for Player Backhand side & Left Service Box
// White lines in court_albedo.png are centered at 2.59 / 3.05 / 6.70 / 5.94 / 1.98
// with thickness 0.042m (+/-0.021m). A shuttle is IN if ANY part of the cork
// footprint (radius 0.023m) overlaps ANY part of the painted white line!
// ============================================================================
export const SHUTTLE_RADIUS = 0.023;

export const COURT = {
  HALF_W_SINGLES: 2.59,
  HALF_W_DOUBLES: 3.05,
  HALF_L: 6.70,
  SHORT_SRV_Z: 1.98,
  DOUBLES_LONG_SRV_Z: 5.94,
  LINE_WIDTH: 0.042,
  LINE_HALF_W: 0.021,
  NET_CENTER_H: 1.524,
  NET_POST_H: 1.55,
  getNetHeight(x) {
    const t = Math.min(1, Math.abs(x) / this.HALF_W_DOUBLES);
    return this.NET_CENTER_H + (this.NET_POST_H - this.NET_CENTER_H) * (t * t);
  },
  // Unified exact BWF line-overlap check shared by Referee AND Hawk-Eye!
  evaluateLanding(x, z, isDoubles, isServe = false, servingSide = -1, serverScore = 0) {
    const hw = isDoubles ? this.HALF_W_DOUBLES : this.HALF_W_SINGLES;
    const backL = (isServe && isDoubles) ? this.DOUBLES_LONG_SRV_Z : this.HALF_L;
    const lh = this.LINE_HALF_W;
    const sideOuter = hw + lh;
    const backOuter = backL + lh;
    const signedSide = Math.abs(x) - sideOuter;
    const signedBack = Math.abs(z) - backOuter;

    let worstSigned = Math.max(signedSide, signedBack);
    let axis = signedSide >= signedBack ? 'SIDE' : 'BACK';
    let lineCenter = axis === 'SIDE' ? (Math.sign(x || 1) * hw) : (Math.sign(z || 1) * backL);
    let lineOuter = axis === 'SIDE' ? (Math.sign(x || 1) * sideOuter) : (Math.sign(z || 1) * backOuter);

    if (isServe) {
      const shortOuter = this.SHORT_SRV_Z - lh; // inner court-facing edge of short service line
      const signedShort = shortOuter - Math.abs(z);
      if (signedShort > worstSigned) {
        worstSigned = signedShort;
        axis = 'SHORT';
        lineCenter = Math.sign(z || -servingSide) * this.SHORT_SRV_Z;
        lineOuter = Math.sign(z || -servingSide) * shortOuter;
      }
      const isEven = (serverScore % 2) === 0;
      const expectPosX = (servingSide < 0) ? isEven : !isEven;
      const centerOuter = expectPosX ? -lh : lh;
      const signedCenter = expectPosX ? (centerOuter - x) : (x - centerOuter);
      if (signedCenter > worstSigned) {
        worstSigned = signedCenter;
        axis = 'CENTER';
        lineCenter = 0;
        lineOuter = centerOuter;
      }
    }

    const isIn = worstSigned <= SHUTTLE_RADIUS;
    const touchesLine = isIn && worstSigned >= -(this.LINE_WIDTH + SHUTTLE_RADIUS);
    // Exact millimeter gap:
    //  • OUT: gap from outer painted white line edge to closest cork edge (> 0)
    //  • IN:  margin from closest cork outer edge to going completely outside line (>= 0)
    const distanceToLineMM = isIn
      ? Math.max(0.1, (SHUTTLE_RADIUS - worstSigned) * 1000)
      : Math.max(0.1, (worstSigned - SHUTTLE_RADIUS) * 1000);

    return {
      isIn,
      touchesLine,
      distanceToLineMM,
      signedEdgeDist: worstSigned,
      axis,
      lineCenter,
      lineOuter,
      isDoubles,
      isServe
    };
  },
  isInBounds(x, z, isDoubles, extraTol = 0.0) {
    const hw = isDoubles ? this.HALF_W_DOUBLES : this.HALF_W_SINGLES;
    const allow = this.LINE_HALF_W + SHUTTLE_RADIUS + extraTol;
    return Math.abs(x) <= hw + allow && Math.abs(z) <= this.HALF_L + allow;
  },
  validateServiceLanding(x, z, servingSide, serverScore, isDoubles) {
    if (z * servingSide >= 0) return { ok: false, reason: 'LỖI GIAO CẦU KHÔNG QUA LƯỚI!' };
    const ev = this.evaluateLanding(x, z, isDoubles, true, servingSide, serverScore);
    if (ev.isIn) return { ok: true, reason: '', eval: ev };
    if (ev.axis === 'SHORT') return { ok: false, reason: 'LỖI GIAO CẦU NGẮN (SHORT FAULT)!', eval: ev };
    if (ev.axis === 'BACK') return { ok: false, reason: isDoubles ? 'LỖI GIAO CẦU DÀI ĐÔI (LONG FAULT)!' : 'LỖI GIAO CẦU NGOÀI SÂN!', eval: ev };
    if (ev.axis === 'CENTER') return { ok: false, reason: 'LỖI SAI Ô CHÉO GIAO CẦU!', eval: ev };
    return { ok: false, reason: 'LỖI GIAO CẦU RA NGOÀI BIÊN!', eval: ev };
  }
};

export const GRAVITY = 9.81;
export const BASE_VT = 6.55;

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
    bgHex: 0x050a14, wallHex: 0x0b1526, carpetHex: 0x731826, trimHex: 0x25e6a8, spotlightHex: 0xd2f4ff,
    courtTint: 0x9bd6be, crowdTint: 0x263144,
    ledBg: '#09182e', ledAccent: '#25e6a8', ledText: '#ffffff', keyInt: 1.55
  },
  {
    id: 's300', label: 'SUPER 300 • THAILAND MASTERS', banner: 'BWF WORLD TOUR SUPER 300  •  THAILAND MASTERS  •  HSBC',
    bgHex: 0x050918, wallHex: 0x0a1129, carpetHex: 0x15356e, trimHex: 0x38bdf8, spotlightHex: 0xc2e6ff,
    courtTint: 0x8fd2c8, crowdTint: 0x242c46,
    ledBg: '#0c1230', ledAccent: '#38bdf8', ledText: '#ffd65a', keyInt: 1.55
  },
  {
    id: 's500', label: 'SUPER 500 • MALAYSIA MASTERS', banner: 'BWF WORLD TOUR SUPER 500  •  MALAYSIA OPEN  •  PRO TOUR',
    bgHex: 0x060812, wallHex: 0x0d1222, carpetHex: 0x7e1c1c, trimHex: 0xf97316, spotlightHex: 0xffe6cc,
    courtTint: 0x8cccae, crowdTint: 0x292b3d,
    ledBg: '#1a0c18', ledAccent: '#f97316', ledText: '#ffffff', keyInt: 1.52
  },
  {
    id: 's750', label: 'SUPER 750 • DENMARK OPEN', banner: 'BWF WORLD TOUR SUPER 750  •  DENMARK OPEN  •  VICTOR',
    bgHex: 0x040711, wallHex: 0x081020, carpetHex: 0x122b54, trimHex: 0x00d4ff, spotlightHex: 0xd0f0ff,
    courtTint: 0x86c0d4, crowdTint: 0x21293d,
    ledBg: '#08182e', ledAccent: '#00d4ff', ledText: '#e6f9ff', keyInt: 1.50
  },
  {
    id: 's1000', label: 'SUPER 1000 • ALL ENGLAND', banner: 'YONEX ALL ENGLAND OPEN  •  BWF SUPER 1000  •  ARENA',
    bgHex: 0x070514, wallHex: 0x110c26, carpetHex: 0x2d1659, trimHex: 0xffd65a, spotlightHex: 0xf2e4ff,
    courtTint: 0x8dc9bc, crowdTint: 0x2a2440,
    ledBg: '#190f36', ledAccent: '#ffd65a', ledText: '#ffffff', keyInt: 1.50
  },
  {
    id: 'finals', label: 'BWF WORLD TOUR FINALS', banner: 'HSBC BWF WORLD TOUR FINALS  •  CHAMPIONSHIP COURT',
    bgHex: 0x100409, wallHex: 0x1d0912, carpetHex: 0x751126, trimHex: 0xff3b4d, spotlightHex: 0xffdede,
    courtTint: 0x8ec6b2, crowdTint: 0x331f28,
    ledBg: '#2b0914', ledAccent: '#ff3b4d', ledText: '#ffd65a', keyInt: 1.52
  }
];

export const CUSTOM_FLAGS = ['🇻🇳', '🇯🇵', '🇮🇩', '🇩🇰', '🇲🇾', '🇰🇷', '🇨🇳', '🇹🇭', '🇺🇸', '🇮🇳', '🇹🇼', '🇬🇧'];
export const REGION_PRESETS = {
  '🇻🇳': { labelVi: 'Việt Nam',   labelEn: 'Vietnam',     skinIdx: 2, heightCm: 173, build: 0.96, jerseyHex: '#d92626', headbandHex: '#ffd65a' },
  '🇯🇵': { labelVi: 'Nhật Bản',   labelEn: 'Japan',       skinIdx: 1, heightCm: 174, build: 0.96, jerseyHex: '#e2e8f0', headbandHex: '#d92626' },
  '🇮🇩': { labelVi: 'Indonesia',  labelEn: 'Indonesia',   skinIdx: 3, heightCm: 172, build: 0.98, jerseyHex: '#ea580c', headbandHex: '#d92626' },
  '🇩🇰': { labelVi: 'Đan Mạch',   labelEn: 'Denmark',     skinIdx: 1, heightCm: 192, build: 1.04, jerseyHex: '#1d6fe8', headbandHex: '#ffffff' },
  '🇲🇾': { labelVi: 'Malaysia',   labelEn: 'Malaysia',    skinIdx: 3, heightCm: 177, build: 0.98, jerseyHex: '#e8a416', headbandHex: '#111827' },
  '🇰🇷': { labelVi: 'Hàn Quốc',   labelEn: 'South Korea', skinIdx: 1, heightCm: 179, build: 1.00, jerseyHex: '#1e2430', headbandHex: '#0ea5e9' },
  '🇨🇳': { labelVi: 'Trung Quốc', labelEn: 'China',       skinIdx: 2, heightCm: 184, build: 1.02, jerseyHex: '#d92626', headbandHex: '#d92626' },
  '🇹🇭': { labelVi: 'Thái Lan',   labelEn: 'Thailand',    skinIdx: 3, heightCm: 175, build: 0.97, jerseyHex: '#1d6fe8', headbandHex: '#ffd65a' },
  '🇺🇸': { labelVi: 'Hoa Kỳ',     labelEn: 'USA',         skinIdx: 4, heightCm: 187, build: 1.06, jerseyHex: '#1e2430', headbandHex: '#ffffff' },
  '🇮🇳': { labelVi: 'Ấn Độ',      labelEn: 'India',       skinIdx: 4, heightCm: 178, build: 0.99, jerseyHex: '#0ea5e9', headbandHex: '#f97316' },
  '🇹🇼': { labelVi: 'Đài Loan',   labelEn: 'Chinese Taipei', skinIdx: 2, heightCm: 180, build: 1.00, jerseyHex: '#1d6fe8', headbandHex: '#ffd65a' },
  '🇬🇧': { labelVi: 'Anh Quốc',   labelEn: 'Great Britain', skinIdx: 0, heightCm: 185, build: 1.02, jerseyHex: '#0f172a', headbandHex: '#d92626' }
};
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
  { name: 'Hồng Neon', hex: '#db2777' },
  { name: 'Xanh Navy', hex: '#0f2952' },
  { name: 'Xám Titan', hex: '#64748b' },
  { name: 'Xanh Rêu', hex: '#15803d' },
  { name: 'Vàng Chanh', hex: '#84cc16' }
];
export const CUSTOM_SHORTS = [
  { name: 'Gốc', hex: null },
  { name: 'Đen Pro', hex: '#111827' },
  { name: 'Trắng', hex: '#f1f5f9' },
  { name: 'Xanh Navy', hex: '#1e3a8a' },
  { name: 'Đỏ Đậm', hex: '#991b1b' },
  { name: 'Xám', hex: '#475569' },
  { name: 'Vàng Gold', hex: '#b45309' },
  { name: 'Xanh Ngọc', hex: '#0f766e' }
];
export const CUSTOM_HAIRS = [
  { name: 'Gốc', hex: null },
  { name: 'Đen', hex: '#111318' },
  { name: 'Nâu đậm', hex: '#3b2416' },
  { name: 'Hạt dẻ', hex: '#6e4228' },
  { name: 'Bạch kim', hex: '#e5d3a3' },
  { name: 'Bạc', hex: '#9ca3af' },
  { name: 'Đỏ rượu', hex: '#7f1d1d' },
  { name: 'Tím Neon', hex: '#6d28d9' }
];
export const CUSTOM_SKINS = [
  { name: 'Mặc định', mul: [1.00, 1.00, 1.00] },
  { name: 'Trắng sáng', mul: [1.26, 1.21, 1.18] },
  { name: 'Sáng',     mul: [1.18, 1.12, 1.08] },
  { name: 'Châu Á',   mul: [1.06, 0.98, 0.86] },
  { name: 'Vàng ấm',  mul: [0.98, 0.88, 0.72] },
  { name: 'Rám nắng', mul: [0.88, 0.76, 0.64] },
  { name: 'Nâu mật',  mul: [0.70, 0.56, 0.44] },
  { name: 'Nâu đậm',  mul: [0.50, 0.39, 0.30] }
];
export const CUSTOM_BANDS = ['#d92626', '#0ea5e9', '#ffd65a', '#10b981', '#ffffff', '#111827', '#a855f7', '#f97316', '#ec4899', '#22d3ee'];
export const CUSTOM_GLASSES_FRAMES = ['#111827', '#e2e8f0', '#ffd65a', '#dc2626', '#0ea5e9'];
export const CUSTOM_CELEBS = [
  { id: 'fist',   vi: 'Nắm đấm',      en: 'Fist Pump' },
  { id: 'roar',   vi: 'Nhảy hét',     en: 'Jump Roar' },
  { id: 'bow',    vi: 'Chào khán giả', en: 'Crowd Bow' },
  { id: 'calm',   vi: 'Điềm tĩnh',    en: 'Ice Cold' }
];

export const ATHLETE_KEYS = ['Athlete_Male_Red', 'Athlete_Male_Blue', 'Athlete_Female_Gold', 'Athlete_Female_Teal'];
export const ATHLETE_NAMES = ['Nam Á', 'Nam Âu', 'Nữ Á', 'Nữ Âu'];
export const ATHLETE_NAMES_EN = ['Asian Male', 'European Male', 'Asian Female', 'European Female'];

export const SWING_TIMING = {
  Drive:        { clipImpactRatio: 0.55, desiredImpactTime: 0.11, followThrough: 1.25 },
  Drop:         { clipImpactRatio: 0.28, desiredImpactTime: 0.13, followThrough: 1.05 },
  NetShot:      { clipImpactRatio: 0.28, desiredImpactTime: 0.12, followThrough: 1.05 },
  Clear:        { clipImpactRatio: 0.42, desiredImpactTime: 0.16, followThrough: 1.12 },
  AttackClear:  { clipImpactRatio: 0.42, desiredImpactTime: 0.14, followThrough: 1.18 },
  Lift:         { clipImpactRatio: 0.54, desiredImpactTime: 0.15, followThrough: 1.15 },
  Smash:        { clipImpactRatio: 0.42, desiredImpactTime: 0.14, followThrough: 1.22 },
  JumpSmash:    { clipImpactRatio: 0.48, desiredImpactTime: 0.18, followThrough: 1.15 },
  JumpDrop:     { clipImpactRatio: 0.44, desiredImpactTime: 0.14, followThrough: 1.08 },
  JumpClear:    { clipImpactRatio: 0.46, desiredImpactTime: 0.15, followThrough: 1.16 },
  JumpDrive:    { clipImpactRatio: 0.44, desiredImpactTime: 0.13, followThrough: 1.24 },
  JumpBackhand: { clipImpactRatio: 0.46, desiredImpactTime: 0.15, followThrough: 1.15 },
  DiveRescue:   { clipImpactRatio: 0.30, desiredImpactTime: 0.13, followThrough: 1.10 }
};

export const AI_PROFILES = [
  { name: 'CÂU LẠC BỘ',   moveSpeed: 4.85, reaction: 0.20, aiHitRadius: 0.80, predictionError: 0.24, gripFactor: 6.2,  recovery: 0.56, iq: 0.42, margin: 0.40, unforcedErr: 0.05, jumpSmash: 0.22, smashPower: 0.88, netPrec: 1.02, stamRec: 1.02, maxStam: 102 },
  { name: 'QUỐC GIA',     moveSpeed: 5.55, reaction: 0.15, aiHitRadius: 0.88, predictionError: 0.14, gripFactor: 8.6,  recovery: 0.74, iq: 0.70, margin: 0.28, unforcedErr: 0.03, jumpSmash: 0.52, smashPower: 1.00, netPrec: 1.12, stamRec: 1.08, maxStam: 114 },
  { name: 'TOP 10 TG',    moveSpeed: 6.20, reaction: 0.11, aiHitRadius: 0.94, predictionError: 0.07, gripFactor: 11.2, recovery: 0.88, iq: 0.89, margin: 0.22, unforcedErr: 0.015, jumpSmash: 0.76, smashPower: 1.12, netPrec: 1.24, stamRec: 1.16, maxStam: 126 },
  { name: 'HUYỀN THOẠI',  moveSpeed: 6.72, reaction: 0.10, aiHitRadius: 0.96, predictionError: 0.04, gripFactor: 13.6, recovery: 0.94, iq: 0.96, margin: 0.24, unforcedErr: 0.004, jumpSmash: 0.88, smashPower: 1.20, netPrec: 1.38, stamRec: 1.24, maxStam: 138 }
];

// Online multiplayer physics and synchronization constants
export const NET_PHYSICS_DT = 1 / 60;
export const NET_MAX_SUBSTEPS = 4;
export const NET_HISTORY_MS = 480;
export const NET_MAX_REWIND_MS = 320;
export const NET_MAX_SHOT_AGE_MS = 780;
export const NET_INPUT_TIMEOUT_MS = 480;
export const NET_INTERP_DELAY_P2P_MS = 72;
export const NET_INTERP_DELAY_HIGH_P2P_MS = 96;
export const NET_INTERP_DELAY_CLOUD_MS = 115;
export const NET_REMOTE_MAX_EXTRAP_MS = 85;
export const NET_SHUTTLE_SNAP_ERR = 2.85;
export const NET_SHUTTLE_SOFT_ERR = 0.55;
export const NET_VISUAL_DECAY_RATE = 12;
export const NET_REMOTE_MAX_BUF = 24;
export const NET_REMOTE_BUF_MAX_AGE_MS = 700;
export const NET_SHUTTLE_MAX_EXTRAP_SEC = 0.24;
export const NET_REMOTE_POS_REPORT_TOLERANCE = 1.65;
export const NET_ONLINE_PLAYER_STATS = {
  moveSpeed: 6.35,
  smashPower: 1.08,
  netPrecision: 1.08,
  staminaRecovery: 1.10,
  maxStamina: 115
};
