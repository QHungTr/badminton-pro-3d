// ============================================================================
// BADMINTON PRO 3D — GACHA CRATE HALL (6 CRATES • RATE-UP, NO 100% GUARANTEE!)
// Balanced coin pricing with authentic RNG drop rates.
// Every crate showcases real studio product photos of its featured gear!
// ============================================================================

import { ASSET_VERSION } from './constants.js?v=113';
import { RACKET_TIERS, RACKET_TIER_META, getRacketPreviewSrc } from './rackets.js?v=113';
import { SHOE_TIERS, SHOE_TIER_META, getShoePreviewSrc } from './shoes.js?v=113';

const STANDARD_RATES = [
  { key: 'GAME',    alt: 'BASIC',   pct: 55.00, color: '#94a3b8', label: 'PLAY / BASIC', labelVi: 'PLAY / CƠ BẢN', refund: 60 },
  { key: 'TOUR',    alt: 'TOUR',    pct: 28.00, color: '#38bdf8', label: 'TOUR',         labelVi: 'TOUR',          refund: 160 },
  { key: 'PRO',     alt: 'PRO',     pct: 12.50, color: '#35f5c6', label: 'PRO',          labelVi: 'PRO',           refund: 450 },
  { key: 'LIMITED', alt: 'LIMITED', pct: 3.60,  color: '#c084fc', label: 'LIMITED',      labelVi: 'GIỚI HẠN',      refund: 1100 },
  { key: 'LEGEND',  alt: 'LEGEND',  pct: 0.80,  color: '#ffd65a', label: 'LEGEND',       labelVi: 'HUYỀN THOẠI',   refund: 2600 },
  { key: 'MYTHIC',  alt: 'MYTHIC',  pct: 0.10,  color: '#ff5c7c', label: 'MYTHIC',       labelVi: 'TỐI THƯỢNG',    refund: 5500 }
];

const LIMITED_RATES = [
  { key: 'TOUR',    alt: 'TOUR',    pct: 28.00, color: '#38bdf8', label: 'TOUR',         labelVi: 'TOUR',          refund: 200 },
  { key: 'PRO',     alt: 'PRO',     pct: 44.00, color: '#35f5c6', label: 'PRO',          labelVi: 'PRO',           refund: 500 },
  { key: 'LIMITED', alt: 'LIMITED', pct: 23.00, color: '#c084fc', label: 'LIMITED',      labelVi: 'GIỚI HẠN',      refund: 1300 },
  { key: 'LEGEND',  alt: 'LEGEND',  pct: 4.20,  color: '#ffd65a', label: 'LEGEND',       labelVi: 'HUYỀN THOẠI',   refund: 3000 },
  { key: 'MYTHIC',  alt: 'MYTHIC',  pct: 0.80,  color: '#ff5c7c', label: 'MYTHIC',       labelVi: 'TỐI THƯỢNG',    refund: 6500 }
];

const LEGEND_RATES = [
  { key: 'TOUR',    alt: 'TOUR',    pct: 12.00, color: '#38bdf8', label: 'TOUR',         labelVi: 'TOUR',          refund: 240 },
  { key: 'PRO',     alt: 'PRO',     pct: 30.00, color: '#35f5c6', label: 'PRO',          labelVi: 'PRO',           refund: 650 },
  { key: 'LIMITED', alt: 'LIMITED', pct: 36.00, color: '#c084fc', label: 'LIMITED',      labelVi: 'GIỚI HẠN',      refund: 1800 },
  { key: 'LEGEND',  alt: 'LEGEND',  pct: 19.00, color: '#ffd65a', label: 'LEGEND',       labelVi: 'HUYỀN THOẠI',   refund: 4500 },
  { key: 'MYTHIC',  alt: 'MYTHIC',  pct: 3.00,  color: '#ff5c7c', label: 'MYTHIC',       labelVi: 'TỐI THƯỢNG',    refund: 9000 }
];

const MYTHIC_RATES = [
  { key: 'PRO',     alt: 'PRO',     pct: 16.00, color: '#35f5c6', label: 'PRO',          labelVi: 'PRO',           refund: 800 },
  { key: 'LIMITED', alt: 'LIMITED', pct: 34.00, color: '#c084fc', label: 'LIMITED',      labelVi: 'GIỚI HẠN',      refund: 2200 },
  { key: 'LEGEND',  alt: 'LEGEND',  pct: 38.00, color: '#ffd65a', label: 'LEGEND',       labelVi: 'HUYỀN THOẠI',   refund: 6000 },
  { key: 'MYTHIC',  alt: 'MYTHIC',  pct: 12.00, color: '#ff5c7c', label: 'MYTHIC',       labelVi: 'TỐI THƯỢNG',    refund: 12000 }
];

export const GACHA_RATE_TABLE = STANDARD_RATES;

export const GACHA_CRATES = [
  {
    id: 'racket',
    icon: '🏸',
    tagVi: 'TIÊU CHUẨN',
    tagEn: 'STANDARD',
    nameVi: 'HÒM VỢT BWF PRO',
    nameEn: 'BWF PRO RACKET CRATE',
    descVi: '108 mẫu vợt • Legend 0.8% • Mythic 0.1% (1/1.000)',
    descEn: '108 rackets • 0.8% Legend • 0.1% Mythic',
    cost1: 200,
    cost10: 1800,
    accent: '#35f5c6',
    gradient: 'linear-gradient(135deg, rgba(14,116,105,0.92), rgba(11,36,68,0.96))',
    rates: STANDARD_RATES,
    kind: 'racket',
    promoImgs: [
      `assets/rackets/rk_01.jpg?${ASSET_VERSION}`,
      `assets/rackets/rk_03.jpg?${ASSET_VERSION}`,
      `assets/rackets/rk_05.jpg?${ASSET_VERSION}`
    ]
  },
  {
    id: 'shoe',
    icon: '👟',
    tagVi: 'TIÊU CHUẨN',
    tagEn: 'STANDARD',
    nameVi: 'HÒM GIÀY TỐC ĐỘ',
    nameEn: 'SPEED COURT SHOE CRATE',
    descVi: '104 đôi giày • Legend 0.8% • Mythic 0.1% (1/1.000)',
    descEn: '104 court shoes • 0.8% Legend • 0.1% Mythic',
    cost1: 200,
    cost10: 1800,
    accent: '#38bdf8',
    gradient: 'linear-gradient(135deg, rgba(12,74,110,0.94), rgba(18,22,52,0.96))',
    rates: STANDARD_RATES,
    kind: 'shoe',
    promoImgs: [
      `assets/shoes/sh_02.jpg?${ASSET_VERSION}`,
      `assets/shoes/sh_07.jpg?${ASSET_VERSION}`,
      `assets/shoes/sh_12.jpg?${ASSET_VERSION}`
    ]
  },
  {
    id: 'mixed',
    icon: '👑',
    tagVi: 'ĐA DẠNG',
    tagEn: 'ALL-STAR',
    nameVi: 'HÒM HỖN HỢP',
    nameEn: 'ROYAL ALL-STAR CRATE',
    descVi: 'Cả Vợt & Giày (212 món) • Đủ mọi thương hiệu',
    descEn: 'All 212 Rackets & Shoes • Every brand featured',
    cost1: 250,
    cost10: 2250,
    accent: '#94a3b8',
    gradient: 'linear-gradient(135deg, rgba(38,48,76,0.94), rgba(16,24,42,0.97))',
    rates: STANDARD_RATES,
    kind: 'mixed',
    promoImgs: [
      `assets/rackets/rk_02.jpg?${ASSET_VERSION}`,
      `assets/shoes/sh_18.jpg?${ASSET_VERSION}`,
      `assets/rackets/rk_04.jpg?${ASSET_VERSION}`
    ]
  },
  {
    id: 'limited_banner',
    icon: '⚡',
    tagVi: 'TĂNG TỶ LỆ PRO+',
    tagEn: 'RATE-UP PRO+',
    nameVi: 'RƯƠNG GIỚI HẠN & PRO',
    nameEn: 'SIGNATURE LIMITED CRATE',
    descVi: 'Tăng tỷ lệ: Limited 23% • Legend 4.2% • Mythic 0.8%',
    descEn: 'Rate-Up: 23% Limited • 4.2% Legend • 0.8% Mythic',
    cost1: 900,
    cost10: 8100,
    accent: '#c084fc',
    gradient: 'linear-gradient(135deg, rgba(88,28,135,0.94), rgba(30,18,58,0.98))',
    rates: LIMITED_RATES,
    kind: 'mixed',
    promoImgs: [
      `assets/rackets/rk_13.jpg?${ASSET_VERSION}`,
      `assets/shoes/sh_22.jpg?${ASSET_VERSION}`,
      `assets/rackets/rk_24.jpg?${ASSET_VERSION}`
    ]
  },
  {
    id: 'legend_banner',
    icon: '🏆',
    tagVi: 'TĂNG TỶ LỆ LEGEND',
    tagEn: 'RATE-UP LEGEND',
    nameVi: 'RƯƠNG HUYỀN THOẠI',
    nameEn: 'LEGENDARY CROWN CRATE',
    descVi: 'Tăng tỷ lệ cao: Limited 36% • Legend 19% • Mythic 3%',
    descEn: 'Boosted odds: 36% Limited • 19% Legend • 3% Mythic',
    cost1: 2800,
    cost10: 25200,
    accent: '#ffd65a',
    gradient: 'linear-gradient(135deg, rgba(132,76,8,0.96), rgba(54,24,8,0.98))',
    rates: LEGEND_RATES,
    kind: 'mixed',
    promoImgs: [
      `assets/rackets/rk_21.jpg?${ASSET_VERSION}`,
      `assets/shoes/sh_27.jpg?${ASSET_VERSION}`,
      `assets/rackets/rk_16.jpg?${ASSET_VERSION}`
    ]
  },
  {
    id: 'mythic_banner',
    icon: '🔥',
    tagVi: 'TĂNG TỶ LỆ MYTHIC',
    tagEn: 'RATE-UP MYTHIC',
    nameVi: 'RƯƠNG TỐI THƯỢNG',
    nameEn: 'MYTHIC APEX CRATE',
    descVi: 'Tăng mạnh tỷ lệ hiếm: Legend 38% • Mythic 12%',
    descEn: 'High rate-up odds: 38% Legend • 12% Mythic',
    cost1: 5500,
    cost10: 49500,
    accent: '#ff5c7c',
    gradient: 'linear-gradient(135deg, rgba(140,18,46,0.96), rgba(28,8,38,0.98))',
    rates: MYTHIC_RATES,
    kind: 'mixed',
    promoImgs: [
      `assets/rackets/rk_28.jpg?${ASSET_VERSION}`,
      `assets/shoes/sh_28.jpg?${ASSET_VERSION}`,
      `assets/rackets/rk_29.jpg?${ASSET_VERSION}`
    ]
  }
];

const _tierOrderRank = { GAME: 0, BASIC: 0, TOUR: 1, PRO: 2, LIMITED: 3, LEGEND: 4, MYTHIC: 5 };

export function tierRank(tier) {
  return _tierOrderRank[tier] ?? 0;
}

export function getCrateById(crateId) {
  return GACHA_CRATES.find(c => c.id === crateId) || GACHA_CRATES[0];
}

export function getRefundCoins(tier, rates = STANDARD_RATES) {
  const row = rates.find(r => r.key === tier || r.alt === tier)
    || STANDARD_RATES.find(r => r.key === tier || r.alt === tier);
  return row ? row.refund : 60;
}

export function getTierMetaForItem(kind, tier) {
  if (kind === 'shoe') return SHOE_TIER_META[tier] || SHOE_TIER_META.BASIC;
  return RACKET_TIER_META[tier] || RACKET_TIER_META.GAME;
}

export function rollGachaTier(rng = Math.random, rates = STANDARD_RATES) {
  const x = rng() * 100;
  let acc = 0;
  for (let i = 0; i < rates.length; i++) {
    acc += rates[i].pct;
    if (x < acc) return rates[i].key;
  }
  return rates[0].key;
}

function buildPoolByTier(kind) {
  const map = new Map();
  const list = kind === 'shoe' ? SHOE_TIERS : RACKET_TIERS;
  list.forEach((item, idx) => {
    const normTier = item.tier === 'BASIC' ? 'GAME' : item.tier;
    if (!map.has(normTier)) map.set(normTier, []);
    map.get(normTier).push({ kind, idx, item });
  });
  return map;
}

const RACKET_POOL = buildPoolByTier('racket');
const SHOE_POOL = buildPoolByTier('shoe');

export function rollCrateItem(crateId, rng = Math.random) {
  const crate = getCrateById(crateId);
  const kind = crate.kind === 'mixed' ? (rng() < 0.5 ? 'racket' : 'shoe') : crate.kind;
  const rolledTier = rollGachaTier(rng, crate.rates);
  const poolMap = kind === 'shoe' ? SHOE_POOL : RACKET_POOL;
  const candidates = poolMap.get(rolledTier) || poolMap.get('PRO') || poolMap.get('GAME') || [];
  const chosen = candidates[Math.floor(rng() * candidates.length)];
  const meta = getTierMetaForItem(kind, chosen.item.tier);
  const imgSrc = kind === 'shoe' ? getShoePreviewSrc(chosen.item) : getRacketPreviewSrc(chosen.item);
  return {
    kind,
    idx: chosen.idx,
    item: chosen.item,
    tier: chosen.item.tier,
    normTier: rolledTier,
    color: meta.color,
    bg: meta.bg,
    label: meta.label,
    labelVi: meta.labelVi,
    imgSrc,
    refund: getRefundCoins(chosen.item.tier, crate.rates)
  };
}

export function loadGachaStats() {
  const def = { totalPulls: 0, mythicPulled: 0, legendPulled: 0, limitedPulled: 0, lastResults: [] };
  try {
    const raw = JSON.parse(localStorage.getItem('bp_gacha_stats') || 'null');
    if (!raw || typeof raw !== 'object') return def;
    return {
      totalPulls: Math.max(0, +raw.totalPulls || 0),
      mythicPulled: Math.max(0, +raw.mythicPulled || 0),
      legendPulled: Math.max(0, +raw.legendPulled || 0),
      limitedPulled: Math.max(0, +raw.limitedPulled || 0),
      lastResults: Array.isArray(raw.lastResults) ? raw.lastResults.slice(0, 12) : []
    };
  } catch {
    return def;
  }
}

export function saveGachaStats(stats) {
  try {
    localStorage.setItem('bp_gacha_stats', JSON.stringify({
      totalPulls: stats.totalPulls || 0,
      mythicPulled: stats.mythicPulled || 0,
      legendPulled: stats.legendPulled || 0,
      limitedPulled: stats.limitedPulled || 0,
      lastResults: (stats.lastResults || []).slice(0, 12)
    }));
  } catch {}
}

export function recordGachaPulls(pulls) {
  const st = loadGachaStats();
  st.totalPulls += pulls.length;
  pulls.forEach(p => {
    if (p.normTier === 'MYTHIC') st.mythicPulled++;
    else if (p.normTier === 'LEGEND') st.legendPulled++;
    else if (p.normTier === 'LIMITED') st.limitedPulled++;
  });
  const compact = pulls.map(p => ({
    kind: p.kind,
    idx: p.idx,
    name: p.item.name,
    tier: p.tier,
    color: p.color
  }));
  st.lastResults = [...compact, ...st.lastResults].slice(0, 12);
  saveGachaStats(st);
  return st;
}
