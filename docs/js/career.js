// ============================================================================
// BADMINTON PRO 3D — REAL BWF WORLD TOUR CAREER ENGINE
// Inspired by real BWF World Tour calendar + Pure Badminton + EA FC 26 Career:
//   • Rookie Onboarding: Create athlete + Origin Story + Archetype (OVR ~54-57!)
//   • 12-Tournament 52-Week Season: S100 -> S300 -> S500 -> S750 -> S1000 -> Worlds -> WT Finals
//   • Authentic Formats: Qualifying (S100/S300), R32/R16/QF/SF/F Knockout,
//     AND Group Stage (2 Groups x 4 players, 3 round-robin matches) + SF/F for WT Finals!
// ============================================================================

export const ORIGIN_STORIES = [
  {
    id: 'academy',
    icon: '🎓',
    age: 17,
    nameVi: 'Học viện Trẻ',
    nameEn: 'Youth Academy',
    descVi: 'Tuổi 17 • OVR khởi đầu 54 • +25% XP khi tập luyện & thi đấu',
    descEn: 'Age 17 • Start 54 OVR • +25% XP from training & matches',
    statMod: { smash: -1, speed: 0, net: 0, stamina: -1 },
    xpMul: 1.25,
    coinMul: 1.0,
    startForm: 76
  },
  {
    id: 'street',
    icon: '🔥',
    age: 19,
    nameVi: 'Thần đồng Phủi',
    nameEn: 'Street Prodigy',
    descVi: 'Tuổi 19 • OVR khởi đầu 57 • Đập mạnh & Phong độ cao từ đầu',
    descEn: 'Age 19 • Start 57 OVR • Bonus smash power & high starting form',
    statMod: { smash: 3, speed: 2, net: 0, stamina: 1 },
    xpMul: 1.0,
    coinMul: 1.1,
    startForm: 86
  },
  {
    id: 'comeback',
    icon: '💪',
    age: 21,
    nameVi: 'Vượt khó Trở lại',
    nameEn: 'Comeback Story',
    descVi: 'Tuổi 21 • OVR khởi đầu 55 • Thể lực bền & +30% Xu thưởng giải',
    descEn: 'Age 21 • Start 55 OVR • Extra stamina & +30% tournament Coins',
    statMod: { smash: -1, speed: 0, net: 1, stamina: 3 },
    xpMul: 1.08,
    coinMul: 1.3,
    startForm: 72
  }
];

export const CAREER_ARCHETYPES = [
  {
    id: 'smasher',
    icon: '💥',
    nameVi: 'Sát thủ Đập cầu',
    nameEn: 'Power Smasher',
    descVi: 'Chuyên nhảy đập cắm sân & ép cuối biên',
    descEn: 'Explosive jump smash & steep backcourt attack',
    base: { smash: 60, speed: 54, net: 50, stamina: 54 }
  },
  {
    id: 'net_wizard',
    icon: '🕸️',
    nameVi: 'Phù thủy Lưới',
    nameEn: 'Net Magician',
    descVi: 'Bỏ nhỏ sát băng, xoa cầu & điều cầu biến hóa',
    descEn: 'Deceptive net spins, tight drops & sharp placement',
    base: { smash: 49, speed: 56, net: 61, stamina: 52 }
  },
  {
    id: 'defender',
    icon: '🛡️',
    nameVi: 'Bức tường Thép',
    nameEn: 'Iron Defender',
    descVi: 'Tốc độ di chuyển & thể lực bền bỉ cứu mọi pha cầu',
    descEn: 'Relentless footwork, defense & stamina recovery',
    base: { smash: 48, speed: 57, net: 53, stamina: 60 }
  },
  {
    id: 'all_rounder',
    icon: '⭐',
    nameVi: 'Toàn diện BWF',
    nameEn: 'All-Rounder',
    descVi: 'Cân bằng 4 kỹ năng, dễ thích nghi mọi chiến thuật',
    descEn: 'Balanced across all 4 attributes & tactics',
    base: { smash: 55, speed: 55, net: 55, stamina: 55 }
  }
];

export const BWF_RIVALS = [
  { name: 'Viktor A.',   flag: '🇩🇰', model: 'Athlete_Male_Blue',   basePts: 9200, ovr: 92 },
  { name: 'Shi Yu Q.',   flag: '🇨🇳', model: 'Athlete_Male_Red',    basePts: 8600, ovr: 90 },
  { name: 'Kunlavut S.', flag: '🇹🇭', model: 'Athlete_Male_Blue',   basePts: 7900, ovr: 88 },
  { name: 'Lee Zii K.',  flag: '🇲🇾', model: 'Athlete_Male_Red',    basePts: 7200, ovr: 86 },
  { name: 'Jonatan C.',  flag: '🇮🇩', model: 'Athlete_Male_Blue',   basePts: 6500, ovr: 84 },
  { name: 'Kodai N.',    flag: '🇯🇵', model: 'Athlete_Male_Red',    basePts: 5900, ovr: 82 },
  { name: 'Anthony G.',  flag: '🇮🇩', model: 'Athlete_Male_Blue',   basePts: 5200, ovr: 80 },
  { name: 'Anders A.',   flag: '🇩🇰', model: 'Athlete_Male_Blue',   basePts: 4600, ovr: 78 },
  { name: 'Kenta N.',    flag: '🇯🇵', model: 'Athlete_Male_Red',    basePts: 3400, ovr: 72 },
  { name: 'Loh Kean Y.', flag: '🇸🇬', model: 'Athlete_Male_Blue',   basePts: 2800, ovr: 70 },
  { name: 'Tuấn Kiệt',   flag: '🇻🇳', model: 'Athlete_Male_Red',    basePts: 1450, ovr: 62 },
  { name: 'Minh Anh',    flag: '🇻🇳', model: 'Athlete_Female_Gold', basePts: 950,  ovr: 58 },
  { name: 'Ryu Tanaka',  flag: '🇯🇵', model: 'Athlete_Male_Blue',   basePts: 680,  ovr: 55 },
  { name: 'Surya P.',    flag: '🇮🇩', model: 'Athlete_Male_Red',    basePts: 420,  ovr: 53 },
  { name: 'Lucas Meyer', flag: '🇩🇪', model: 'Athlete_Male_Blue',   basePts: 260,  ovr: 51 }
];

// Full 52-week BWF World Tour Season Calendar (authentic tiers, formats, qualifying & WT Finals group stage!)
export const BWF_CALENDAR = [
  { id: 'vn_s100',     week: 2,  name: 'Vietnam Open S100',          tier: 'SUPER 100',  arenaIdx: 0, format: 'KO', drawSize: 16, hasQual: true,  reqRank: 200, rounds: ['Q', 'QF', 'SF', 'F'],            ptsChampion: 180,  coinsChampion: 320,  diffBase: 0 },
  { id: 'in_s100',     week: 6,  name: 'Guwahati Masters S100',      tier: 'SUPER 100',  arenaIdx: 0, format: 'KO', drawSize: 16, hasQual: true,  reqRank: 200, rounds: ['Q', 'QF', 'SF', 'F'],            ptsChampion: 220,  coinsChampion: 380,  diffBase: 0 },
  { id: 'th_s300',     week: 10, name: 'Thailand Masters S300',      tier: 'SUPER 300',  arenaIdx: 1, format: 'KO', drawSize: 32, hasQual: true,  reqRank: 165, rounds: ['Q', 'R16', 'QF', 'SF', 'F'],     ptsChampion: 400,  coinsChampion: 580,  diffBase: 0 },
  { id: 'de_s300',     week: 14, name: 'German Open S300',           tier: 'SUPER 300',  arenaIdx: 1, format: 'KO', drawSize: 32, hasQual: false, reqRank: 140, rounds: ['R16', 'QF', 'SF', 'F'],          ptsChampion: 460,  coinsChampion: 680,  diffBase: 1 },
  { id: 'id_s500',     week: 18, name: 'Indonesia Masters S500',     tier: 'SUPER 500',  arenaIdx: 2, format: 'KO', drawSize: 32, hasQual: true,  reqRank: 120, rounds: ['R32', 'R16', 'QF', 'SF', 'F'],   ptsChampion: 700,  coinsChampion: 950,  diffBase: 1 },
  { id: 'my_s500',     week: 22, name: 'Malaysia Masters S500',      tier: 'SUPER 500',  arenaIdx: 2, format: 'KO', drawSize: 32, hasQual: false, reqRank: 100, rounds: ['R32', 'R16', 'QF', 'SF', 'F'],   ptsChampion: 780,  coinsChampion: 1100, diffBase: 1 },
  { id: 'jp_s750',     week: 27, name: 'Japan Open S750',            tier: 'SUPER 750',  arenaIdx: 3, format: 'KO', drawSize: 32, hasQual: false, reqRank: 80,  rounds: ['R32', 'R16', 'QF', 'SF', 'F'],   ptsChampion: 1100, coinsChampion: 1600, diffBase: 2 },
  { id: 'dk_s750',     week: 32, name: 'Denmark Open S750',          tier: 'SUPER 750',  arenaIdx: 3, format: 'KO', drawSize: 32, hasQual: false, reqRank: 65,  rounds: ['R32', 'R16', 'QF', 'SF', 'F'],   ptsChampion: 1200, coinsChampion: 1750, diffBase: 2 },
  { id: 'ae_s1000',    week: 36, name: 'All England Open S1000',     tier: 'SUPER 1000', arenaIdx: 4, format: 'KO', drawSize: 32, hasQual: false, reqRank: 45,  rounds: ['R32', 'R16', 'QF', 'SF', 'F'],   ptsChampion: 1800, coinsChampion: 2600, diffBase: 2 },
  { id: 'id_s1000',    week: 40, name: 'Indonesia Open S1000',       tier: 'SUPER 1000', arenaIdx: 4, format: 'KO', drawSize: 32, hasQual: false, reqRank: 32,  rounds: ['R32', 'R16', 'QF', 'SF', 'F'],   ptsChampion: 1950, coinsChampion: 2800, diffBase: 3 },
  { id: 'worlds',      week: 45, name: 'BWF World Championships',    tier: 'WORLDS',     arenaIdx: 5, format: 'KO', drawSize: 32, hasQual: false, reqRank: 24,  rounds: ['R32', 'R16', 'QF', 'SF', 'F'],   ptsChampion: 2600, coinsChampion: 4000, diffBase: 3 },
  { id: 'wt_finals',   week: 50, name: 'BWF World Tour Finals',      tier: 'WT FINALS',  arenaIdx: 5, format: 'GROUP_KO', drawSize: 8, hasQual: false, reqRank: 8, rounds: ['G1', 'G2', 'G3', 'SF', 'F'], ptsChampion: 3200, coinsChampion: 5500, diffBase: 3 }
];

export const ROUND_LABELS = {
  Q:   { vi: 'Vòng loại (Q)',      en: 'Qualifying (Q)' },
  R32: { vi: 'Vòng 1/32 (R32)',    en: 'Round of 32' },
  R16: { vi: 'Vòng 1/16 (R16)',    en: 'Round of 16' },
  QF:  { vi: 'Tứ kết (QF)',        en: 'Quarter-Final' },
  SF:  { vi: 'Bán kết (SF)',       en: 'Semi-Final' },
  F:   { vi: 'Chung kết (F)',      en: 'FINAL' },
  G1:  { vi: 'Bảng A • Trận 1/3',  en: 'Group A • Match 1/3' },
  G2:  { vi: 'Bảng A • Trận 2/3',  en: 'Group A • Match 2/3' },
  G3:  { vi: 'Bảng A • Trận 3/3',  en: 'Group A • Match 3/3' }
};

export const SEASON_OBJECTIVES = [
  { id: 'win3',   target: 3,  key: 'wins',     rewardCoins: 400,  rewardRp: 120, vi: 'Thắng 3 trận đấu chính thức',          en: 'Win 3 official matches' },
  { id: 'title1', target: 1,  key: 'trophies', rewardCoins: 800,  rewardRp: 250, vi: 'Vô địch 1 giải BWF Tour bất kỳ',       en: 'Win your first BWF Tour title' },
  { id: 'rank50', target: 50, key: 'rankMax',  rewardCoins: 1200, rewardRp: 400, vi: 'Lọt vào Top 50 Thế giới',              en: 'Break into World Top 50' },
  { id: 'ovr68',  target: 68, key: 'ovr',      rewardCoins: 900,  rewardRp: 300, vi: 'Phát triển VĐV đạt OVR 68+',           en: 'Develop your athlete to 68+ OVR' },
  { id: 'wtf',    target: 8,  key: 'rankMax',  rewardCoins: 2500, rewardRp: 800, vi: 'Lọt Top 8 dự World Tour Finals',       en: 'Qualify Top 8 for World Tour Finals' }
];

export function calcOVR(stats) {
  if (!stats) return 54;
  return Math.round(((stats.smash || 50) + (stats.speed || 50) + (stats.net || 50) + (stats.stamina || 50)) / 4);
}

export function calcWorldRankFromPts(pts) {
  // Smooth realistic curve: 0 pts -> #180, 1200 -> #95, 3500 -> #28, 7000 -> #5, 9200+ -> #1
  if (pts >= 9200) return 1;
  if (pts >= 8000) return 2 + Math.floor((9200 - pts) / 600);
  if (pts >= 4500) return 4 + Math.floor((8000 - pts) / 220);
  if (pts >= 1500) return 20 + Math.floor((4500 - pts) / 60);
  return Math.max(70, Math.min(200, 180 - Math.floor(pts / 14)));
}

export function createRookieCareer({ name, flag, dominantHand, originId, archetypeId, age }) {
  const origin = ORIGIN_STORIES.find(o => o.id === originId) || ORIGIN_STORIES[0];
  const arch = CAREER_ARCHETYPES.find(a => a.id === archetypeId) || CAREER_ARCHETYPES[3];
  const stats = {
    smash: Math.max(42, Math.min(68, arch.base.smash + origin.statMod.smash)),
    speed: Math.max(42, Math.min(68, arch.base.speed + origin.statMod.speed)),
    net: Math.max(42, Math.min(68, arch.base.net + origin.statMod.net)),
    stamina: Math.max(42, Math.min(68, arch.base.stamina + origin.statMod.stamina))
  };
  return {
    created: true,
    name: (name || '').trim() || 'Tân Binh',
    flag: flag || '🇻🇳',
    dominantHand: dominantHand === 'L' ? 'L' : 'R',
    originId: origin.id,
    archetypeId: arch.id,
    age: age || origin.age,
    week: 1,
    season: 1,
    energy: 100,
    form: origin.startForm,
    wins: 0,
    losses: 0,
    streak: 0,
    rp: 0,
    bestRank: 180,
    trophies: [], // array of tour ids won
    claimedObjectives: [],
    stats,
    xp: { smash: 0, speed: 0, net: 0, stamina: 0 },
    activeTour: null,
    resultsHistory: [] // { tourName, tier, roundReached, season }
  };
}

export function createTournamentDraw(tour, playerName, playerFlag) {
  const rivalsPool = [...BWF_RIVALS];
  const pickOpp = (roundIdx, totalRounds) => {
    const prog = totalRounds <= 1 ? 1 : roundIdx / (totalRounds - 1);
    // Low rounds pick lower-ranked opponents; Finals pick elite Top 8 bosses!
    const wantIdx = Math.max(0, Math.min(rivalsPool.length - 1, Math.round((1 - prog) * (rivalsPool.length - 1) * (tour.diffBase >= 2 ? 0.55 : 0.92))));
    const base = rivalsPool[wantIdx];
    const diff = Math.min(3, Math.max(0, Math.round(tour.diffBase + prog * 1.15 - 0.35)));
    return { name: base.name, flag: base.flag, model: base.model, diff, ovr: base.ovr };
  };

  if (tour.format === 'GROUP_KO') {
    const top7 = rivalsPool.slice(0, 7).map(r => ({ ...r, w: 0, l: 0, pd: 0 }));
    const groupA = [
      { name: playerName || 'BẠN', flag: playerFlag || '🇻🇳', isMe: true, w: 0, l: 0, pd: 0 },
      top7[1], top7[3], top7[5]
    ];
    const groupB = [top7[0], top7[2], top7[4], top7[6]];
    return {
      tourId: tour.id,
      roundIdx: 0,
      rounds: tour.rounds,
      eliminated: false,
      champion: false,
      groupA,
      groupB,
      matchLog: []
    };
  }

  const rounds = tour.rounds;
  const opponents = rounds.map((_, i) => pickOpp(i, rounds.length));
  return {
    tourId: tour.id,
    roundIdx: 0,
    rounds,
    opponents,
    eliminated: false,
    champion: false,
    matchLog: []
  };
}

export function getActiveMatchInfo(career) {
  if (!career || !career.activeTour) return null;
  const tour = BWF_CALENDAR.find(t => t.id === career.activeTour.tourId);
  if (!tour) return null;
  const at = career.activeTour;
  const rCode = at.rounds[at.roundIdx] || 'F';
  if (tour.format === 'GROUP_KO') {
    let opp = null;
    if (rCode.startsWith('G')) {
      const oppIdx = Math.min(3, Math.max(1, at.roundIdx + 1));
      const p = at.groupA[oppIdx] || at.groupA[1];
      opp = { name: p.name, flag: p.flag, model: p.model || 'Athlete_Male_Blue', diff: 3, ovr: p.ovr || 85 };
    } else if (rCode === 'SF') {
      const bSorted = [...at.groupB].sort((x, y) => y.w - x.w || y.pd - x.pd);
      const p = bSorted[1] || bSorted[0];
      opp = { name: p.name, flag: p.flag, model: p.model || 'Athlete_Male_Blue', diff: 3, ovr: p.ovr || 88 };
    } else {
      const bSorted = [...at.groupB].sort((x, y) => y.w - x.w || y.pd - x.pd);
      const p = bSorted[0];
      opp = { name: p.name, flag: p.flag, model: p.model || 'Athlete_Male_Red', diff: 3, ovr: p.ovr || 91 };
    }
    return { tour, rCode, opp, roundIdx: at.roundIdx, totalRounds: at.rounds.length };
  }
  const opp = at.opponents[at.roundIdx] || at.opponents[at.opponents.length - 1];
  return { tour, rCode, opp, roundIdx: at.roundIdx, totalRounds: at.rounds.length };
}
