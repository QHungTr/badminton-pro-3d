// ============================================================================
// BADMINTON PRO 3D — FEATURED GACHA BANNER HALL (6 BANNERS!)
// Includes 3 Standard Crates (ultra-low top-tier odds) + 3 High-Roller Banners:
//   • LIMITED/PRO BANNER : 2,500 Xu  (10x: 22,500 Xu)  — Guaranteed PRO+
//   • LEGEND BANNER      : 35,000 Xu (10x: 315,000 Xu) — Pricier than buying Legend gear!
//   • MYTHIC BANNER      : 60,000 Xu (10x: 540,000 Xu) — Pricier than buying Mythic gear!
// Every banner showcases real studio product photos of its featured gear!
// ============================================================================

import { ASSET_VERSION } from './constants.js?v=68';
import { RACKET_TIERS, RACKET_TIER_META, getRacketPreviewSrc } from './rackets.js?v=68';
import { SHOE_TIERS, SHOE_TIER_META, getShoePreviewSrc } from './shoes.js?v=68';

const STANDARD_RATES = [
  { key: 'GAME',    alt: 'BASIC',   pct: 55.00, color: '#94a3b8', label: 'PLAY / BASIC', labelVi: 'PLAY / CƠ BẢN', refund: 60 },
  { key: 'TOUR',    alt: 'TOUR',    pct: 28.00, color: '#38bdf8', label: 'TOUR',         labelVi: 'TOUR',          refund: 180 },
  { key: 'PRO',     alt: 'PRO',     pct: 12.50, color: '#35f5c6', label: 'PRO',          labelVi: 'PRO',           refund: 550 },
  { key: 'LIMITED', alt: 'LIMITED', pct: 3.60,  color: '#c084fc', label: 'LIMITED',      labelVi: 'GIỚI HẠN',      refund: 1500 },
  { key: 'LEGEND',  alt: 'LEGEND',  pct: 0.80,  color: '#ffd65a', label: 'LEGEND',       labelVi: 'HUYỀN THOẠI',   refund: 3500 },
  { key: 'MYTHIC',  alt: 'MYTHIC',  pct: 0.10,  color: '#ff5c7c', label: 'MYTHIC',       labelVi: 'TỐI THƯỢNG',    refund: 8000 }
];

const LIMITED_RATES = [
  { key: 'PRO',     alt: 'PRO',     pct: 72.00, color: '#35f5c6', label: 'PRO',          labelVi: 'PRO',           refund: 650 },
  { key: 'LIMITED', alt: 'LIMITED', pct: 24.00, color: '#c084fc', label: 'LIMITED',      labelVi: 'GIỚI HẠN',      refund: 1800 },
  { key: 'LEGEND',  alt: 'LEGEND',  pct: 3.50,  color: '#ffd65a', label: 'LEGEND',       labelVi: 'HUYỀN THOẠI',   refund: 4000 },
  { key: 'MYTHIC',  alt: 'MYTHIC',  pct: 0.50,  color: '#ff5c7c', label: 'MYTHIC',       labelVi: 'TỐI THƯỢNG',    refund: 9000 }
];

const LEGEND_RATES = [
  { key: 'LIMITED', alt: 'LIMITED', pct: 78.00, color: '#c084fc', label: 'LIMITED',      labelVi: 'GIỚI HẠN',      refund: 4500 },
  { key: 'LEGEND',  alt: 'LEGEND',  pct: 19.50, color: '#ffd65a', label: 'LEGEND',       labelVi: 'HUYỀN THOẠI',   refund: 12000 },
  { key: 'MYTHIC',  alt: 'MYTHIC',  pct: 2.50,  color: '#ff5c7c', label: 'MYTHIC',       labelVi: 'TỐI THƯỢNG',    refund: 24000 }
];

const MYTHIC_RATES = [
  { key: 'LEGEND',  alt: 'LEGEND',  pct: 88.00, color: '#ffd65a', label: 'LEGEND',       labelVi: 'HUYỀN THOẠI',   refund: 18000 },
  { key: 'MYTHIC',  alt: 'MYTHIC',  pct: 12.00, color: '#ff5c7c', label: 'MYTHIC',       labelVi: 'TỐI THƯỢNG',    refund: 32000 }
];

export const GACHA_RATE_TABLE = STANDARD_RATES;

export const GACHA_CRATES = [
  {
    id: 'racket',
    icon: '🏸',
    tagVi: 'TIÊU CHUẨN',
    tagEn: 'STANDARD',
    nameVi: 'BANNER VỢT BWF PRO',
    nameEn: 'BWF PRO RACKET BANNER',
    descVi: '108 mẫu vợt • Legend 0.8% • Mythic 0.1% (1/1.000)',
    descEn: '108 rackets • 0.8% Legend • 0.1% Mythic',
    cost1: 250,
    cost10: 2250,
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
    nameVi: 'BANNER GIÀY TỐC ĐỘ',
    nameEn: 'SPEED COURT SHOE BANNER',
    descVi: '104 đôi giày • Legend 0.8% • Mythic 0.1% (1/1.000)',
    descEn: '104 court shoes • 0.8% Legend • 0.1% Mythic',
    cost1: 250,
    cost10: 2250,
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
    nameVi: 'BANNER HỖN HỢP',
    nameEn: 'ROYAL ALL-STAR BANNER',
    descVi: 'Cả Vợt & Giày (212 món) • Đủ mọi thương hiệu',
    descEn: 'All 212 Rackets & Shoes • Every brand featured',
    cost1: 300,
    cost10: 2700,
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
    tagVi: 'ĐẢM BẢO PRO+',
    tagEn: 'PRO+ ONLY',
    nameVi: 'BANNER GIỚI HẠN & PRO',
    nameEn: 'SIGNATURE LIMITED BANNER',
    descVi: 'Không ra đồ PLAY/CƠ BẢN! Limited 24% • Legend 3.5%',
    descEn: 'Zero Basic drops! 24% Limited • 3.5% Legend',
    cost1: 2500,
    cost10: 22500,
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
    tagVi: 'SIÊU VIP • LIMITED+',
    tagEn: 'VIP • LIMITED+',
    nameVi: 'BANNER HUYỀN THOẠI',
    nameEn: 'LEGENDARY CROWN BANNER',
    descVi: 'Đắt hơn mua lẻ! Đảm bảo Limited+ • Legend 19.5% • Mythic 2.5%',
    descEn: 'High-roller banner! Guaranteed Limited+ • 19.5% Legend',
    cost1: 35000,
    cost10: 315000,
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
    tagVi: 'TỐI THƯỢNG • LEGEND+',
    tagEn: 'APEX • LEGEND+',
    nameVi: 'BANNER TỐI THƯỢNG (MYTHIC)',
    nameEn: 'MYTHIC APEX BANNER',
    descVi: 'CỰC ĐẮT • 100% Legend/Mythic! Tỉ lệ nổ MYTHIC 12.0%',
    descEn: 'Ultra-expensive! 100% Legend/Mythic • 12% MYTHIC',
    cost1: 60000,
    cost10: 540000,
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
