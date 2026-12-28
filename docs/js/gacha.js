// ============================================================================
// BADMINTON PRO 3D — GACHA CRATE SYSTEM (ULTRA-LOW TOP-TIER DROP RATES)
// Rates total 100.00%:
//   GAME/BASIC (Play / Cơ bản) : 55.00%
//   TOUR                       : 28.00%
//   PRO                        : 12.50%
//   LIMITED (Giới hạn)         :  3.60%
//   LEGEND  (Huyền thoại)      :  0.80%  (1 / 125)
//   MYTHIC  (Tối thượng)       :  0.10%  (1 / 1,000!)
// ============================================================================

import { RACKET_TIERS, RACKET_TIER_META, getRacketPreviewSrc } from './rackets.js?v=63';
import { SHOE_TIERS, SHOE_TIER_META, getShoePreviewSrc } from './shoes.js?v=63';

export const GACHA_RATE_TABLE = [
  { key: 'GAME',    alt: 'BASIC',   pct: 55.00, color: '#94a3b8', label: 'PLAY / BASIC', labelVi: 'PLAY / CƠ BẢN', refund: 60 },
  { key: 'TOUR',    alt: 'TOUR',    pct: 28.00, color: '#38bdf8', label: 'TOUR',         labelVi: 'TOUR',          refund: 180 },
  { key: 'PRO',     alt: 'PRO',     pct: 12.50, color: '#35f5c6', label: 'PRO',          labelVi: 'PRO',           refund: 550 },
  { key: 'LIMITED', alt: 'LIMITED', pct: 3.60,  color: '#c084fc', label: 'LIMITED',      labelVi: 'GIỚI HẠN',      refund: 1500 },
  { key: 'LEGEND',  alt: 'LEGEND',  pct: 0.80,  color: '#ffd65a', label: 'LEGEND',       labelVi: 'HUYỀN THOẠI',   refund: 3500 },
  { key: 'MYTHIC',  alt: 'MYTHIC',  pct: 0.10,  color: '#ff5c7c', label: 'MYTHIC',       labelVi: 'TỐI THƯỢNG',    refund: 8000 }
];

export const GACHA_CRATES = [
  {
    id: 'racket',
    icon: '🏸',
    nameVi: 'HÒM VỢT BWF PRO',
    nameEn: 'BWF PRO RACKET CRATE',
    descVi: '108 mẫu vợt • Cơ hội nổ Legend 0.8% & Mythic 0.1%',
    descEn: '108 pro rackets • 0.8% Legend & 0.1% Mythic',
    cost1: 250,
    cost10: 2250,
    accent: '#35f5c6',
    gradient: 'linear-gradient(135deg, rgba(14,116,105,0.9), rgba(11,36,68,0.96))'
  },
  {
    id: 'shoe',
    icon: '👟',
    nameVi: 'HÒM GIÀY TỐC ĐỘ',
    nameEn: 'SPEED COURT SHOE CRATE',
    descVi: '104 đôi giày • Cơ hội nổ Legend 0.8% & Mythic 0.1%',
    descEn: '104 court shoes • 0.8% Legend & 0.1% Mythic',
    cost1: 250,
    cost10: 2250,
    accent: '#38bdf8',
    gradient: 'linear-gradient(135deg, rgba(12,74,110,0.92), rgba(18,22,52,0.96))'
  },
  {
    id: 'mixed',
    icon: '👑',
    nameVi: 'HÒM HỖN HỢP HOÀNG GIA',
    nameEn: 'ROYAL ALL-STAR CRATE',
    descVi: 'Cả Vợt & Giày (212 món) • Độc quyền cảm giác nổ hũ',
    descEn: 'Both Rackets & Shoes (212 items) • Ultimate jackpot thrill',
    cost1: 300,
    cost10: 2700,
    accent: '#ffd65a',
    gradient: 'linear-gradient(135deg, rgba(96,52,12,0.92), rgba(60,12,34,0.96))'
  }
];

const _tierOrderRank = { GAME: 0, BASIC: 0, TOUR: 1, PRO: 2, LIMITED: 3, LEGEND: 4, MYTHIC: 5 };

export function tierRank(tier) {
  return _tierOrderRank[tier] ?? 0;
}

export function getRefundCoins(tier) {
  const row = GACHA_RATE_TABLE.find(r => r.key === tier || r.alt === tier);
  return row ? row.refund : 60;
}

export function getTierMetaForItem(kind, tier) {
  if (kind === 'shoe') return SHOE_TIER_META[tier] || SHOE_TIER_META.BASIC;
  return RACKET_TIER_META[tier] || RACKET_TIER_META.GAME;
}

export function rollGachaTier(rng = Math.random) {
  const x = rng() * 100;
  let acc = 0;
  for (let i = 0; i < GACHA_RATE_TABLE.length; i++) {
    acc += GACHA_RATE_TABLE[i].pct;
    if (x < acc) return GACHA_RATE_TABLE[i].key;
  }
  return 'GAME';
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
  const kind = crateId === 'mixed' ? (rng() < 0.5 ? 'racket' : 'shoe') : crateId;
  const rolledTier = rollGachaTier(rng);
  const poolMap = kind === 'shoe' ? SHOE_POOL : RACKET_POOL;
  const candidates = poolMap.get(rolledTier) || poolMap.get('GAME') || [];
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
    refund: getRefundCoins(chosen.item.tier)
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
