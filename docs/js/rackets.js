// ============================================================================
// BADMINTON PRO 3D — 108 AUTHENTIC PRO RACKETS CATALOG (8 Original + 100 New)
// Tier-Scaled Stat Hierarchy:
//   GAME    (Play/Lite)   : modest starter stats (+0%..+6% Power)
//   TOUR                  : solid mid-tier boost (+9%..+15% Power)
//   PRO                   : BIG jump (+26%..+38% Power, +Speed, +Stamina)
//   LIMITED (Signature)   : VERY HIGH (+44%..+56% Power)
//   LEGEND  (Collectors)  : MASSIVE (+62%..+76% Power)
//   MYTHIC  (God-Tier)    : EXTREME (+85%..+105% Power, +2.0 Speed, +220 Stam)
// ============================================================================

import { ASSET_VERSION } from './constants.js?v=117';

export const RACKET_TIER_ORDER = ['GAME', 'TOUR', 'PRO', 'LIMITED', 'LEGEND', 'MYTHIC'];

export const RACKET_TIER_META = {
  GAME:    { label: 'PLAY',    labelVi: 'PLAY',      color: '#94a3b8', bg: '#1e293b', glow: 'rgba(148,163,184,0.28)' },
  TOUR:    { label: 'TOUR',    labelVi: 'TOUR',      color: '#38bdf8', bg: '#0c2744', glow: 'rgba(56,189,248,0.32)' },
  PRO:     { label: 'PRO',     labelVi: 'PRO',       color: '#35f5c6', bg: '#0c332d', glow: 'rgba(53,245,198,0.38)' },
  LIMITED: { label: 'LIMITED', labelVi: 'GIỚI HẠN',  color: '#c084fc', bg: '#2b1447', glow: 'rgba(192,132,252,0.42)' },
  LEGEND:  { label: 'LEGEND',  labelVi: 'HUYỀN THOẠI', color: '#ffd65a', bg: '#3f2d08', glow: 'rgba(255,214,90,0.48)' },
  MYTHIC:  { label: 'MYTHIC',  labelVi: 'TỐI THƯỢNG', color: '#ff5c7c', bg: '#450d1e', glow: 'rgba(255,92,124,0.55)' }
};

function makeRacket(spec) {
  const [id, brand, name, tier, cost, powerBonus, precBonus, speedBonus, staminaBonus, frameHex, accentHex, secHex, gripHex, stringHex, img] = spec;
  const stamRecBonus = tier === 'MYTHIC' ? 0.55
    : tier === 'LEGEND' ? 0.36
    : tier === 'LIMITED' ? 0.24
    : tier === 'PRO' ? 0.14
    : tier === 'TOUR' ? 0.05
    : 0.0;
  return {
    id, brand, name, tier, cost,
    powerBonus, precBonus, speedBonus, staminaBonus, stamRecBonus,
    frameHex, accentHex, secHex, gripHex, stringHex,
    img: img || null
  };
}

// 8 Original studio-photo rackets (tier-aligned so PRO >> TOUR >> PLAY) + 100 NEW rackets = 108 total!
export const RACKET_TIERS = [
  // ---- ORIGINAL 8 (WITH REAL STUDIO PHOTOS) ----
  makeRacket(['arcsaber7',      'YONEX',    'Yonex Arcsaber 7 Play',              'GAME',    0,     0.00, 0.04, 0.00, 0,   0xd8dce3, 0xfacc15, 0x334155, 0xf1f5f9, 0xffffff, 'assets/rackets/arcsaber7.jpg']),
  makeRacket(['windstorm72',    'LI-NING',  'Li-Ning Windstorm 72',               'TOUR',    900,   0.11, 0.16, 0.28, 18,  0xeaf0f6, 0xf472b6, 0x38bdf8, 0xf8fafc, 0xffffff, 'assets/rackets/windstorm72.jpg']),
  makeRacket(['ryuga2pro',      'VICTOR',   'Victor Thruster Ryuga II Pro',       'PRO',     2900,  0.31, 0.26, 0.50, 44,  0x161922, 0xa855f7, 0x6b21a8, 0x111318, 0xe2e8f0, 'assets/rackets/ryuga2pro.jpg']),
  makeRacket(['auraspeed100x',  'VICTOR',   'Victor Auraspeed 100X Ultra',        'PRO',     3300,  0.30, 0.34, 0.68, 52,  0x115e59, 0xd4af37, 0x0f766e, 0x111318, 0xf1f5f9, 'assets/rackets/auraspeed100x.jpg']),
  makeRacket(['nanoflare1000z', 'YONEX',    'Yonex Nanoflare 1000Z',              'PRO',     3800,  0.33, 0.36, 0.72, 56,  0x14171f, 0xffe600, 0xeab308, 0x111318, 0xfef08a, 'assets/rackets/nanoflare1000z.jpg']),
  makeRacket(['axforce100',     'LI-NING',  'Li-Ning Axforce 100',                'PRO',     4100,  0.36, 0.32, 0.58, 58,  0x151923, 0xd9a441, 0x1e293b, 0x111318, 0xf8fafc, 'assets/rackets/axforce100.jpg']),
  makeRacket(['astrox99pro',    'YONEX',    'Yonex Astrox 99 Pro White Tiger',    'PRO',     4300,  0.37, 0.33, 0.56, 60,  0xf1f5f9, 0xd97706, 0x1e293b, 0xf8fafc, 0xffffff, 'assets/rackets/astrox99pro.jpg']),
  makeRacket(['astrox100zz',    'YONEX',    'Yonex Astrox 100 ZZ Kurenai',        'PRO',     4500,  0.38, 0.37, 0.64, 65,  0x16213e, 0xdc2626, 0x991b1b, 0xf8fafc, 0xffffff, 'assets/rackets/astrox100zz.jpg']),

  // ---- NEW 100 RACKETS ----
  // === TIER: GAME / PLAY (14 new) — modest starter boosts ===
  makeRacket(['astrox01f',      'YONEX',    'Yonex Astrox 01 Feel',               'GAME',    180,   0.02, 0.05, 0.04, 4,   0x1e293b, 0x38bdf8, 0x0f172a, 0x111318, 0xffffff]),
  makeRacket(['astrox01c',      'YONEX',    'Yonex Astrox 01 Clear',              'GAME',    200,   0.03, 0.05, 0.03, 4,   0x1f2937, 0x22c55e, 0x14532d, 0x111318, 0xffffff]),
  makeRacket(['astrox01a',      'YONEX',    'Yonex Astrox 01 Ability',            'GAME',    220,   0.03, 0.06, 0.05, 5,   0x0f172a, 0xf43f5e, 0x881337, 0x111318, 0xffffff]),
  makeRacket(['astrox88dplay',  'YONEX',    'Yonex Astrox 88D Play',              'GAME',    360,   0.05, 0.06, 0.06, 6,   0x0f172a, 0x38bdf8, 0x1d4ed8, 0x111318, 0xf8fafc]),
  makeRacket(['astrox88splay',  'YONEX',    'Yonex Astrox 88S Play',              'GAME',    360,   0.04, 0.08, 0.08, 6,   0x0f172a, 0x2dd4bf, 0x0f766e, 0x111318, 0xf8fafc]),
  makeRacket(['astrox99play',   'YONEX',    'Yonex Astrox 99 Play',               'GAME',    400,   0.06, 0.06, 0.06, 7,   0xe2e8f0, 0xf59e0b, 0x334155, 0xf8fafc, 0xffffff]),
  makeRacket(['nanoflare001c',  'YONEX',    'Yonex Nanoflare 001 Clear',          'GAME',    260,   0.02, 0.07, 0.10, 5,   0x1e293b, 0x60a5fa, 0x1d4ed8, 0x111318, 0xffffff]),
  makeRacket(['nanoflare700pl', 'YONEX',    'Yonex Nanoflare 700 Play',           'GAME',    420,   0.04, 0.09, 0.12, 8,   0x111827, 0xa855f7, 0x3b82f6, 0x111318, 0xf1f5f9]),
  makeRacket(['halbertec2000',  'LI-NING',  'Li-Ning Halbertec 2000',             'GAME',    480,   0.04, 0.09, 0.10, 8,   0x1e293b, 0x34d399, 0xf472b6, 0xf8fafc, 0xffffff]),
  makeRacket(['axforce20',      'LI-NING',  'Li-Ning Axforce 20',                 'GAME',    380,   0.05, 0.06, 0.06, 7,   0x18181b, 0x38bdf8, 0x1e3a8a, 0x111318, 0xffffff]),
  makeRacket(['challenger9500', 'VICTOR',   'Victor Challenger 9500',             'GAME',    240,   0.03, 0.06, 0.06, 5,   0x1e293b, 0xef4444, 0x334155, 0x111318, 0xffffff]),
  makeRacket(['apacsfinapi232', 'APACS',    'Apacs Finapi 232',                   'GAME',    300,   0.05, 0.06, 0.07, 6,   0x0f172a, 0xeab308, 0x1f2937, 0x111318, 0xffffff]),
  makeRacket(['apacsedge7',     'APACS',    'Apacs Edgesaber 7',                  'GAME',    320,   0.04, 0.08, 0.08, 6,   0xf1f5f9, 0xef4444, 0x1e293b, 0xf8fafc, 0xffffff]),
  makeRacket(['kawasaki6900',   'KAWASAKI', 'Kawasaki Passion P69',               'GAME',    340,   0.04, 0.07, 0.09, 6,   0x1e1b4b, 0x818cf8, 0x312e81, 0xf8fafc, 0xffffff]),

  // === TIER: TOUR (18 new) — moderate tournament upgrade (NOT as huge as PRO!) ===
  makeRacket(['astrox88dtour',  'YONEX',    'Yonex Astrox 88D Tour',              'TOUR',    1150,  0.14, 0.12, 0.20, 22,  0x0f172a, 0x0ea5e9, 0x1e3a8a, 0x111318, 0xf1f5f9]),
  makeRacket(['astrox88stour',  'YONEX',    'Yonex Astrox 88S Tour',              'TOUR',    1150,  0.12, 0.16, 0.26, 22,  0x0f172a, 0x10b981, 0x065f46, 0x111318, 0xf1f5f9]),
  makeRacket(['astrox99tour',   'YONEX',    'Yonex Astrox 99 Tour',               'TOUR',    1350,  0.15, 0.13, 0.18, 24,  0xf1f5f9, 0xea580c, 0x1e293b, 0xf8fafc, 0xffffff]),
  makeRacket(['astrox100tour',  'YONEX',    'Yonex Astrox 100 Tour',              'TOUR',    1450,  0.15, 0.15, 0.24, 26,  0x1e293b, 0xdc2626, 0x7f1d1d, 0xf8fafc, 0xffffff]),
  makeRacket(['astrox77tour',   'YONEX',    'Yonex Astrox 77 Tour',               'TOUR',    1100,  0.12, 0.15, 0.24, 20,  0x18181b, 0xf97316, 0x334155, 0x111318, 0xffffff]),
  makeRacket(['arcsaber11tour', 'YONEX',    'Yonex Arcsaber 11 Tour',             'TOUR',    1300,  0.11, 0.18, 0.24, 24,  0x1f2937, 0xdc2626, 0x64748b, 0xf8fafc, 0xffffff]),
  makeRacket(['arcsaber7tour',  'YONEX',    'Yonex Arcsaber 7 Tour',              'TOUR',    1050,  0.10, 0.17, 0.25, 20,  0xd1d5db, 0xfacc15, 0x374151, 0xf8fafc, 0xffffff]),
  makeRacket(['nf800tour',      'YONEX',    'Yonex Nanoflare 800 Tour',           'TOUR',    1280,  0.11, 0.17, 0.31, 22,  0x0f172a, 0x14b8a6, 0x134e4a, 0x111318, 0xf8fafc]),
  makeRacket(['nf700tour',      'YONEX',    'Yonex Nanoflare 700 Tour',           'TOUR',    1200,  0.10, 0.18, 0.32, 22,  0x111827, 0x8b5cf6, 0x06b6d4, 0x111318, 0xf8fafc]),
  makeRacket(['nfnextage',      'YONEX',    'Yonex Nanoflare Nextage',            'TOUR',    980,   0.10, 0.14, 0.29, 18,  0xf1f5f9, 0x64748b, 0x0f172a, 0xf8fafc, 0xffffff]),
  makeRacket(['axforce50',      'LI-NING',  'Li-Ning Axforce 50',                 'TOUR',    1080,  0.13, 0.13, 0.22, 20,  0x171717, 0xf59e0b, 0x451a03, 0x111318, 0xfef08a]),
  makeRacket(['axforce60',      'LI-NING',  'Li-Ning Axforce 60',                 'TOUR',    1250,  0.14, 0.15, 0.26, 22,  0xf8fafc, 0x60a5fa, 0xc084fc, 0xf8fafc, 0xffffff]),
  makeRacket(['halbertec4000',  'LI-NING',  'Li-Ning Halbertec 4000',             'TOUR',    1020,  0.11, 0.15, 0.24, 19,  0x1e293b, 0x2dd4bf, 0x0f766e, 0xf8fafc, 0xffffff]),
  makeRacket(['blx700',         'LI-NING',  'Li-Ning Bladex 700',                 'TOUR',    1380,  0.12, 0.16, 0.33, 24,  0xe2e8f0, 0x2563eb, 0x0f172a, 0xf8fafc, 0xffffff]),
  makeRacket(['drivex9x',       'VICTOR',   'Victor DriveX 9X',                   'TOUR',    1220,  0.12, 0.17, 0.26, 22,  0x111827, 0x06b6d4, 0x1e3a8a, 0x111318, 0xffffff]),
  makeRacket(['ars90k2',        'VICTOR',   'Victor Auraspeed 90K II',            'TOUR',    1420,  0.14, 0.15, 0.34, 26,  0x0f172a, 0xf43f5e, 0x1e293b, 0x111318, 0xffffff]),
  makeRacket(['satelitepwr',    'BABOLAT',  'Babolat Satelite Power',             'TOUR',    960,   0.13, 0.13, 0.20, 18,  0x1e293b, 0xef4444, 0x7f1d1d, 0x111318, 0xffffff]),
  makeRacket(['fortius30',      'MIZUNO',   'Mizuno Fortius 30 Power',            'TOUR',    1180,  0.14, 0.14, 0.22, 22,  0x0f172a, 0xd946ef, 0x4c1d95, 0x111318, 0xffffff]),

  // === TIER: PRO (28 new) — BIG STAT JUMP OVER TOUR! (+26%..+38% Power/Control) ===
  makeRacket(['astrox88dpro',   'YONEX',    'Yonex Astrox 88D Pro (3rd Gen)',     'PRO',     3600,  0.36, 0.29, 0.56, 56,  0x0c1220, 0x0ea5e9, 0x0369a1, 0x111318, 0xe0f2fe]),
  makeRacket(['astrox88spro',   'YONEX',    'Yonex Astrox 88S Pro (3rd Gen)',     'PRO',     3550,  0.31, 0.36, 0.66, 54,  0x0c1220, 0x10b981, 0x047857, 0x111318, 0xd1fae5]),
  makeRacket(['astrox77pro',    'YONEX',    'Yonex Astrox 77 Pro',                'PRO',     3150,  0.32, 0.33, 0.60, 48,  0x111827, 0xf97316, 0x9a3412, 0x111318, 0xfef3c7]),
  makeRacket(['astrox99proc',   'YONEX',    'Yonex Astrox 99 Pro Cherry',         'PRO',     4250,  0.37, 0.31, 0.52, 58,  0x1f0a12, 0xe11d48, 0x881337, 0x111318, 0xfce7f3]),
  makeRacket(['arcsaber11pro',  'YONEX',    'Yonex Arcsaber 11 Pro',              'PRO',     3900,  0.29, 0.38, 0.62, 58,  0x18181b, 0xdc2626, 0x94a3b8, 0xf8fafc, 0xffffff]),
  makeRacket(['arcsaber7pro',   'YONEX',    'Yonex Arcsaber 7 Pro',               'PRO',     3100,  0.27, 0.37, 0.60, 50,  0xcbd5e1, 0xeab308, 0x334155, 0xf8fafc, 0xffffff]),
  makeRacket(['nf800pro',       'YONEX',    'Yonex Nanoflare 800 Pro',            'PRO',     3750,  0.29, 0.37, 0.74, 54,  0x0b1720, 0x14b8a6, 0x0f766e, 0x111318, 0xccfbf1]),
  makeRacket(['nf700pro',       'YONEX',    'Yonex Nanoflare 700 Pro',            'PRO',     3450,  0.28, 0.36, 0.72, 52,  0x0f172a, 0x8b5cf6, 0x06b6d4, 0x111318, 0xf8fafc]),
  makeRacket(['duora10',        'YONEX',    'Yonex Duora 10 Pro',                 'PRO',     3250,  0.33, 0.34, 0.58, 50,  0x111827, 0x22c55e, 0xf97316, 0x111318, 0xffffff]),
  makeRacket(['duora_zstrike',  'YONEX',    'Yonex Duora Z-Strike',               'PRO',     3850,  0.36, 0.35, 0.62, 56,  0x111318, 0xf8fafc, 0xdc2626, 0xf8fafc, 0xffffff]),
  makeRacket(['voltric80et',    'YONEX',    'Yonex Voltric 80 E-Tune',            'PRO',     3400,  0.36, 0.28, 0.46, 48,  0x1c1917, 0xdc2626, 0xfbbf24, 0x111318, 0xffffff]),
  makeRacket(['axforce90max',   'LI-NING',  'Li-Ning Axforce 90 Tiger Max',       'PRO',     4050,  0.38, 0.30, 0.52, 58,  0x14171f, 0xd97706, 0x0d9488, 0x111318, 0xfef08a]),
  makeRacket(['axforce90drgn',  'LI-NING',  'Li-Ning Axforce 90 Dragon Max',      'PRO',     4050,  0.38, 0.31, 0.54, 58,  0x0b1220, 0x38bdf8, 0xeab308, 0x111318, 0xe0f2fe]),
  makeRacket(['axforce80',      'LI-NING',  'Li-Ning Axforce 80 Pro',             'PRO',     3400,  0.34, 0.31, 0.55, 52,  0x141418, 0xeab308, 0xbe123c, 0x111318, 0xffffff]),
  makeRacket(['halbertec9000',  'LI-NING',  'Li-Ning Halbertec 9000',             'PRO',     3950,  0.31, 0.38, 0.64, 58,  0x0f172a, 0x22c55e, 0xa855f7, 0xf8fafc, 0xffffff]),
  makeRacket(['halbertec8000',  'LI-NING',  'Li-Ning Halbertec 8000',             'PRO',     3200,  0.29, 0.36, 0.62, 50,  0x0c191f, 0x34d399, 0xf472b6, 0xf8fafc, 0xffffff]),
  makeRacket(['blx900moon',     'LI-NING',  'Li-Ning Bladex 900 Moon Max',        'PRO',     3700,  0.30, 0.35, 0.72, 54,  0x1e293b, 0x60a5fa, 0x0f172a, 0xf8fafc, 0xffffff]),
  makeRacket(['blx900sun',      'LI-NING',  'Li-Ning Bladex 900 Sun Max',         'PRO',     3700,  0.32, 0.33, 0.70, 54,  0x2a0e10, 0xf97316, 0xfacc15, 0xf8fafc, 0xffffff]),
  makeRacket(['ryuga_met',      'VICTOR',   'Victor Thruster Ryuga Metallic',     'PRO',     3950,  0.37, 0.30, 0.56, 56,  0x111827, 0xef4444, 0x991b1b, 0x111318, 0xfecaca]),
  makeRacket(['ryuga_td',       'VICTOR',   'Victor Thruster Ryuga',              'PRO',     3300,  0.35, 0.28, 0.52, 50,  0xf8fafc, 0xf97316, 0x111827, 0xf8fafc, 0xffffff]),
  makeRacket(['thrusterf_enh',  'VICTOR',   'Victor Thruster F Enhanced',         'PRO',     3500,  0.34, 0.34, 0.60, 52,  0x171717, 0xd4af37, 0x3b82f6, 0x111318, 0xfef08a]),
  makeRacket(['drivex12',       'VICTOR',   'Victor DriveX 12 Pro',               'PRO',     3350,  0.29, 0.37, 0.64, 52,  0x0f172a, 0x06b6d4, 0x0284c7, 0x111318, 0xffffff]),
  makeRacket(['ars100x',        'VICTOR',   'Victor Auraspeed 100X',              'PRO',     3200,  0.29, 0.35, 0.69, 50,  0x111827, 0x14b8a6, 0xd4af37, 0x111318, 0xffffff]),
  makeRacket(['fortius11q',     'MIZUNO',   'Mizuno Fortius 11 Quick',            'PRO',     3450,  0.35, 0.31, 0.58, 52,  0x090d16, 0xfacc15, 0xdc2626, 0x111318, 0xffffff]),
  makeRacket(['fortius11p',     'MIZUNO',   'Mizuno Fortius 11 Power',            'PRO',     3550,  0.37, 0.30, 0.52, 54,  0x0c0c12, 0xf97316, 0x7c2d12, 0x111318, 0xffffff]),
  makeRacket(['babolat_blast',  'BABOLAT',  'Babolat Satelite Gravity Blast',     'PRO',     2400,  0.28, 0.32, 0.54, 42,  0x1e293b, 0x38bdf8, 0xf43f5e, 0x111318, 0xffffff]),
  makeRacket(['felet_tj1000',   'FELET',    'Felet TJ Power 1000 Pro',            'PRO',     2200,  0.30, 0.28, 0.48, 40,  0x18181b, 0xeab308, 0x713f12, 0x111318, 0xffffff]),
  makeRacket(['hundred_nrg',    'HUNDRED',  'Hundred Nitrix 70 Pro',              'PRO',     2100,  0.27, 0.31, 0.56, 38,  0x0f172a, 0x22d3ee, 0xa855f7, 0xf8fafc, 0xffffff]),

  // === TIER: LIMITED / SIGNATURE (18 new) — VERY HIGH (+44%..+56% Power/Control!) ===
  makeRacket(['ax100zz_viktor', 'YONEX',    'Yonex Astrox 100ZZ VA Edition',      'LIMITED', 7800,  0.54, 0.49, 0.98, 96,  0x0b172a, 0xd4af37, 0xdc2626, 0xf8fafc, 0xfef08a]),
  makeRacket(['ax99_lcw',       'YONEX',    'Yonex Astrox 99 LCW Limited',        'LIMITED', 7200,  0.53, 0.47, 0.92, 92,  0x0f172a, 0x22c55e, 0xa855f7, 0x111318, 0xffffff]),
  makeRacket(['ax99_momota',    'YONEX',    'Yonex Astrox 99 Sapphire Momota',    'LIMITED', 7000,  0.52, 0.50, 0.90, 90,  0x0a1c42, 0x38bdf8, 0x1e3a8a, 0xf8fafc, 0xe0f2fe]),
  makeRacket(['vtldf_gold',     'YONEX',    'Yonex Voltric LD-Force Gold',        'LIMITED', 6800,  0.55, 0.44, 0.84, 88,  0x18181b, 0xfacc15, 0xd97706, 0x111318, 0xfef08a]),
  makeRacket(['vt_zforce2_lcw', 'YONEX',    'Yonex Voltric Z-Force II LCW',       'LIMITED', 6600,  0.56, 0.43, 0.82, 86,  0x1e1b4b, 0xf43f5e, 0x38bdf8, 0x111318, 0xffffff]),
  makeRacket(['nf1000_playoff', 'YONEX',    'Yonex Nanoflare 1000Z Tour Finals',  'LIMITED', 6900,  0.49, 0.52, 1.06, 92,  0x0d1117, 0xffd65a, 0x22d3ee, 0x111318, 0xfef08a]),
  makeRacket(['arcs11_bp',      'YONEX',    'Yonex Arcsaber 11 Pro BP Edition',   'LIMITED', 6200,  0.45, 0.52, 0.94, 88,  0x1f2937, 0xf43f5e, 0xe2e8f0, 0xf8fafc, 0xffffff]),
  makeRacket(['ax88d_kevin',    'YONEX',    'Yonex Astrox 88D Pro Minions',       'LIMITED', 6400,  0.51, 0.48, 0.96, 86,  0x111827, 0xfacc15, 0x3b82f6, 0x111318, 0xffffff]),
  makeRacket(['lining_n99_rio', 'LI-NING',  'Li-Ning N99 Olympic Rio Gold',       'LIMITED', 6100,  0.50, 0.46, 0.88, 84,  0x18181b, 0xfbbf24, 0xdc2626, 0xf8fafc, 0xfef08a]),
  makeRacket(['lining_ax100gd', 'LI-NING',  'Li-Ning Axforce 100 Golden Kirin',   'LIMITED', 7900,  0.55, 0.48, 0.96, 98,  0x0c0f16, 0xfacc15, 0xb45309, 0x111318, 0xfef08a]),
  makeRacket(['lining_hb9000c', 'LI-NING',  'Li-Ning Halbertec 9000 China Ed.',   'LIMITED', 6700,  0.48, 0.52, 0.95, 92,  0x1c0b12, 0xef4444, 0xfacc15, 0xf8fafc, 0xffffff]),
  makeRacket(['lining_aeron9c', 'LI-NING',  'Li-Ning Aeronaut 9000C Limited',     'LIMITED', 5800,  0.47, 0.46, 0.86, 82,  0x0f172a, 0xe11d48, 0x1d4ed8, 0x111318, 0xffffff]),
  makeRacket(['ryuga_lzj_ltd',  'VICTOR',   'Victor Ryuga II Lee Zii Jia Ltd.',   'LIMITED', 7400,  0.54, 0.46, 0.92, 94,  0x160b24, 0xc084fc, 0xfacc15, 0x111318, 0xf3e8ff]),
  makeRacket(['ttf_tai',        'VICTOR',   'Victor Thruster F Tai Tzu Ying',     'LIMITED', 6500,  0.46, 0.52, 0.98, 90,  0xf8fafc, 0x06b6d4, 0xec4899, 0xf8fafc, 0xffffff]),
  makeRacket(['ars90k_hend',    'VICTOR',   'Victor Auraspeed 90K Metallic Ltd.', 'LIMITED', 6300,  0.48, 0.49, 1.04, 88,  0x0d1117, 0x38bdf8, 0xf43f5e, 0x111318, 0xe0f2fe]),
  makeRacket(['mizuno_jp_gold', 'MIZUNO',   'Mizuno Fortius 10 Power Japan Ed.',  'LIMITED', 5600,  0.49, 0.44, 0.84, 80,  0x111827, 0xd4af37, 0xdc2626, 0x111318, 0xffffff]),
  makeRacket(['forza_ht_ltd',   'FORZA',    'FZ Forza Precision 10000 Ltd.',      'LIMITED', 5200,  0.44, 0.46, 0.82, 76,  0x0f172a, 0x2dd4bf, 0x1e3a8a, 0x111318, 0xffffff]),
  makeRacket(['apacs_t200_ltd', 'APACS',    'Apacs Tantrum 200 II Collector',     'LIMITED', 5000,  0.44, 0.42, 0.78, 72,  0x111827, 0x22c55e, 0x0ea5e9, 0x111318, 0xffffff]),

  // === TIER: LEGEND (12 new) — MASSIVE STATS (+62%..+76% Power/Control!) ===
  makeRacket(['leg_lindan',     'YONEX',    'Lin Dan Z-Force II Legend Gold',     'LEGEND',  11500, 0.72, 0.62, 1.24, 132, 0x0f0f12, 0xffd65a, 0xea580c, 0x111318, 0xfef08a]),
  makeRacket(['leg_lcw',        'YONEX',    'Lee Chong Wei Arcsaber 11 Legend',   'LEGEND',  11200, 0.66, 0.69, 1.36, 136, 0x0c1a33, 0x38bdf8, 0xffd65a, 0xf8fafc, 0xe0f2fe]),
  makeRacket(['leg_viktor',     'YONEX',    'Viktor Axelsen 100ZZ Olympic Crown', 'LEGEND',  12800, 0.75, 0.67, 1.38, 146, 0x10182b, 0xffd65a, 0xef4444, 0xf8fafc, 0xfef08a]),
  makeRacket(['leg_kento',      'YONEX',    'Kento Momota 99 Pro Emperor',        'LEGEND',  12000, 0.71, 0.68, 1.30, 138, 0x071636, 0x60a5fa, 0xf8fafc, 0xf8fafc, 0xe0f2fe]),
  makeRacket(['leg_chenlong',   'LI-NING',  'Chen Long N99 Emperor Gold',         'LEGEND',  11800, 0.70, 0.65, 1.28, 140, 0x1c0a0d, 0xfacc15, 0xdc2626, 0xf8fafc, 0xfef08a]),
  makeRacket(['leg_taufik',     'YONEX',    'Taufik Hidayat Arcsaber Z-Slash',    'LEGEND',  11000, 0.68, 0.66, 1.34, 128, 0x111827, 0xfacc15, 0x0ea5e9, 0x111318, 0xffffff]),
  makeRacket(['leg_peter',      'YONEX',    'Peter Gade Arcsaber 10 Classic',     'LEGEND',  10200, 0.63, 0.65, 1.20, 120, 0x1f0a0a, 0xdc2626, 0xf8fafc, 0xf8fafc, 0xffffff]),
  makeRacket(['leg_hendraset',  'VICTOR',   'Hendra/Ahsan Auraspeed 100X Crown',  'LEGEND',  12400, 0.69, 0.70, 1.46, 144, 0x082f2a, 0x2dd4bf, 0xffd65a, 0x111318, 0xccfbf1]),
  makeRacket(['leg_antonsen',   'VICTOR',   'Anders Antonsen Aura 90K Legend',    'LEGEND',  10800, 0.65, 0.64, 1.32, 126, 0x141720, 0xef4444, 0x38bdf8, 0x111318, 0xffffff]),
  makeRacket(['leg_fuhaifeng',  'LI-NING',  'Fu Haifeng N90-IV Thunder Legend',   'LEGEND',  13200, 0.76, 0.60, 1.22, 142, 0x1a090c, 0xff5c4d, 0xffd65a, 0x111318, 0xfef08a]),
  makeRacket(['leg_as_jp',      'YONEX',    'All England 100ZZ Master JP Code',   'LEGEND',  13800, 0.74, 0.70, 1.42, 150, 0x11132b, 0xffd65a, 0xc084fc, 0xf8fafc, 0xfef08a]),
  makeRacket(['leg_bwf_finals', 'LI-NING',  'BWF Finals Axforce Sovereign',       'LEGEND',  14500, 0.75, 0.68, 1.48, 155, 0x190814, 0xf43f5e, 0xffd65a, 0xf8fafc, 0xfef08a]),

  // === TIER: MYTHIC (10 new) — GOD-TIER (+85%..+105% Power, +1.55..+2.05 Speed, +165..+220 Stam!) ===
  makeRacket(['myt_godslayer',  'YONEX',    'Astrox 100ZZ Godslayer Kurenai X',   'MYTHIC',  16500, 0.88, 0.78, 1.60, 170, 0x1a060b, 0xff3b5c, 0xffd65a, 0x111318, 0xffd65a]),
  makeRacket(['myt_thunder',    'YONEX',    'Nanoflare 1000Z Lightning Apex',     'MYTHIC',  17500, 0.86, 0.84, 1.85, 178, 0x050914, 0x00f0ff, 0xffe600, 0x111318, 0xe0f2fe]),
  makeRacket(['myt_celestial',  'LI-NING',  'Axforce 100 Celestial Dragon',       'MYTHIC',  18500, 0.92, 0.80, 1.72, 185, 0x0f0b1e, 0xffd65a, 0xa855f7, 0xf8fafc, 0xfef08a]),
  makeRacket(['myt_ryuga_x',    'VICTOR',   'Thruster Ryuga X Eclipse',           'MYTHIC',  19500, 0.94, 0.82, 1.76, 190, 0x12061e, 0xd946ef, 0x38bdf8, 0x111318, 0xf5d0fe]),
  makeRacket(['myt_phoenix',    'LI-NING',  'Halbertec Phoenix Rising',           'MYTHIC',  20000, 0.90, 0.88, 1.88, 196, 0x1f0a06, 0xf97316, 0xffd65a, 0xf8fafc, 0xfef08a]),
  makeRacket(['myt_valkyrie',   'VICTOR',   'Auraspeed Valkyrie Zero',            'MYTHIC',  21000, 0.91, 0.90, 1.98, 200, 0x041d22, 0x35f5c6, 0xffd65a, 0x111318, 0xccfbf1]),
  makeRacket(['myt_titan99',    'YONEX',    'Astrox 99 Pro Titan Imperial',       'MYTHIC',  22000, 0.98, 0.84, 1.80, 205, 0xf8fafc, 0xdc2626, 0xffd65a, 0xf8fafc, 0xfef08a]),
  makeRacket(['myt_eclipse',    'MIZUNO',   'Fortius Eclipse Infinity',           'MYTHIC',  23000, 0.96, 0.87, 1.90, 208, 0x090612, 0x818cf8, 0xff5c7c, 0x111318, 0xe0e7ff]),
  makeRacket(['myt_bwf_crown',  'YONEX',    'BWF World No.1 Sovereign 1000',      'MYTHIC',  24000, 1.00, 0.92, 1.96, 212, 0x110a24, 0xffd65a, 0x35f5c6, 0xf8fafc, 0xfef08a]),
  makeRacket(['myt_olympus',    'YONEX',    'Olympus Eternal Carbon X',           'MYTHIC',  25000, 1.05, 0.95, 2.05, 220, 0x0a0414, 0xff3b5c, 0x00f0ff, 0xffd65a, 0xffffff])
];

// Real studio product photo palette map (rk_01.jpg .. rk_36.jpg — all 280x280 photorealistic JPGs on dark navy studio backdrop!)
const RACKET_PHOTO_PALETTE = [
  ['rk_01.jpg', 0x16213e, 0xdc2626], // navy & crimson
  ['rk_02.jpg', 0xf1f5f9, 0xf97316], // white & tiger orange
  ['rk_03.jpg', 0x14171f, 0xffe600], // matte black & neon yellow
  ['rk_04.jpg', 0x115e59, 0xd4af37], // metallic emerald teal & gold
  ['rk_05.jpg', 0x1b102c, 0xa855f7], // royal purple & black
  ['rk_06.jpg', 0x151923, 0xd9a441], // matte black & champagne gold
  ['rk_07.jpg', 0x0c4a6e, 0x38bdf8], // sky blue & sapphire
  ['rk_08.jpg', 0x1f242d, 0xf97316], // coral orange & charcoal
  ['rk_09.jpg', 0xcbd5e1, 0xdc2626], // silver titanium & crimson
  ['rk_10.jpg', 0x0f3b66, 0xf8fafc], // ocean blue & white
  ['rk_11.jpg', 0x161b22, 0x22c55e], // charcoal black & emerald
  ['rk_12.jpg', 0xf4e8ee, 0xe11d48], // cherry rose & pearl white
  ['rk_13.jpg', 0xd9a441, 0xdc2626], // royal gold & crimson
  ['rk_14.jpg', 0x101824, 0x06b6d4], // matte black & electric cyan
  ['rk_15.jpg', 0xf1f5f9, 0xa855f7], // pure white & sky-violet
  ['rk_16.jpg', 0x064e3b, 0xfacc15], // forest emerald & gold
  ['rk_17.jpg', 0x1e293b, 0xa3e635], // dark slate & neon lime
  ['rk_18.jpg', 0x260910, 0xef4444], // crimson ruby & black
  ['rk_19.jpg', 0xe2e8f0, 0x1e3a8a], // pearl white & navy
  ['rk_20.jpg', 0x141418, 0xea580c], // matte black & orange-amber
  ['rk_21.jpg', 0x1d4ed8, 0xfacc15], // cobalt blue & gold
  ['rk_22.jpg', 0x450a1e, 0xd4af37], // burgundy wine & gold
  ['rk_23.jpg', 0x1f2937, 0x34d399], // dark titanium & mint
  ['rk_24.jpg', 0x2e1065, 0xd946ef], // ultra-violet magenta & blue
  ['rk_25.jpg', 0x111318, 0x94a3b8], // stealth black & silver
  ['rk_26.jpg', 0x0d9488, 0xec4899], // turquoise aqua & magenta
  ['rk_27.jpg', 0x3b1f0e, 0xd97706], // bronze copper & obsidian
  ['rk_28.jpg', 0x1a060b, 0xff3b5c], // cosmic black & crimson-gold (Mythic)
  ['rk_29.jpg', 0x050914, 0x00f0ff], // electric cyan & neon yellow (Mythic)
  ['rk_30.jpg', 0x0f0b1e, 0xa855f7], // obsidian & violet-gold (Mythic)
  ['rk_31.jpg', 0x12061e, 0xd946ef], // midnight plum & fuchsia-blue (Mythic)
  ['rk_32.jpg', 0x1f0a06, 0xf97316], // fiery phoenix orange-gold (Mythic)
  ['rk_33.jpg', 0x041d22, 0x35f5c6], // deep teal & mint-gold (Mythic)
  ['rk_34.jpg', 0xf8fafc, 0xdc2626], // arctic white & crimson-gold (Mythic)
  ['rk_35.jpg', 0x090612, 0x818cf8], // dark indigo & cyan-rose (Mythic)
  ['rk_36.jpg', 0x0a0414, 0xffd65a]  // obsidian & gold-teal (Mythic)
];

const _colorDist = (a, b) => {
  const dr = ((a >> 16) & 255) - ((b >> 16) & 255);
  const dg = ((a >> 8) & 255) - ((b >> 8) & 255);
  const db = (a & 255) - (b & 255);
  return dr * dr * 0.30 + dg * dg * 0.59 + db * db * 0.11;
};

const _rkPhotoCache = new Map();

// Exact pixel-verified 5-color palettes matching ALL 44 studio JPG photos in assets/rackets/!
// [frameHex, accentHex, secHex, gripHex, stringHex]
export const RACKET_REAL_PALETTES = {
  // 8 original flagship pro rackets
  'arcsaber7.jpg':      [0xf1f5f9, 0xd4e626, 0x334155, 0xf8fafc, 0xffffff],
  'astrox100zz.jpg':    [0x16213e, 0xdc2626, 0x991b1b, 0xf8fafc, 0xffffff],
  'astrox99pro.jpg':    [0xf4f5f7, 0xd99b26, 0x1e293b, 0xf8fafc, 0xffffff],
  'auraspeed100x.jpg':  [0x115e59, 0xd4af37, 0x0f766e, 0x14161b, 0xf1f5f9],
  'axforce100.jpg':     [0x181a22, 0xd9a441, 0x262933, 0x14161b, 0xf1f5f9],
  'nanoflare1000z.jpg': [0x151820, 0xffe600, 0xeab308, 0x14161b, 0xf8fafc],
  'ryuga2pro.jpg':      [0x181a24, 0xa855f7, 0x581c87, 0x14161b, 0xe2e8f0],
  'windstorm72.jpg':    [0xf4f6f9, 0xf472b6, 0x38bdf8, 0xf8fafc, 0xffffff],
  // 36 studio photos rk_01 .. rk_36 (verified directly from contact sheets!)
  'rk_01.jpg':          [0x16213e, 0xdc2626, 0x1e3a8a, 0xf8fafc, 0xffffff],
  'rk_02.jpg':          [0xf4f5f7, 0xf97316, 0xd97706, 0xf8fafc, 0xffffff],
  'rk_03.jpg':          [0x161922, 0xffe600, 0x334155, 0x14161b, 0xf8fafc],
  'rk_04.jpg':          [0x115e59, 0xd4af37, 0x0d9488, 0x14161b, 0xf1f5f9],
  'rk_05.jpg':          [0x1b102c, 0xa855f7, 0x6b21a8, 0x14161b, 0xe2e8f0],
  'rk_06.jpg':          [0x171a22, 0xd9a441, 0x334155, 0x14161b, 0xf1f5f9],
  'rk_07.jpg':          [0x1877c9, 0x38bdf8, 0x0c4a6e, 0xf8fafc, 0xffffff],
  'rk_08.jpg':          [0x1f242d, 0xf95b22, 0xea580c, 0x14161b, 0xf1f5f9],
  'rk_09.jpg':          [0xd1d5db, 0xdc2626, 0x991b1b, 0xf8fafc, 0xffffff],
  'rk_10.jpg':          [0x0f5ba3, 0xf8fafc, 0x1e3a8a, 0xf8fafc, 0xffffff],
  'rk_11.jpg':          [0x181d26, 0x22c55e, 0x15803d, 0x14161b, 0xf1f5f9],
  'rk_12.jpg':          [0xf4eef2, 0xe11d48, 0xf472b6, 0xf8fafc, 0xffffff],
  'rk_13.jpg':          [0xd9a441, 0xdc2626, 0xb45309, 0xf8fafc, 0xffffff],
  'rk_14.jpg':          [0x141c28, 0x06b6d4, 0x0284c7, 0x14161b, 0xe0f2fe],
  'rk_15.jpg':          [0xf4f5f8, 0xa78bfa, 0xc4b5fd, 0xf8fafc, 0xffffff],
  'rk_16.jpg':          [0x0f523e, 0xd4a94f, 0x14532d, 0x14161b, 0xf1f5f9],
  'rk_17.jpg':          [0x1e2530, 0xbef224, 0x84cc16, 0x14161b, 0xf8fafc],
  'rk_18.jpg':          [0x200c12, 0xe11d2e, 0x991b1b, 0x14161b, 0xf1f5f9],
  'rk_19.jpg':          [0xf1f5f9, 0x1e3a8a, 0x334155, 0xf8fafc, 0xffffff],
  'rk_20.jpg':          [0x18191e, 0xf97316, 0xc2410c, 0x14161b, 0xf1f5f9],
  'rk_21.jpg':          [0x1d4ed8, 0xfacc15, 0x1e3a8a, 0xf8fafc, 0xffffff],
  'rk_22.jpg':          [0x4c131d, 0xd4a94f, 0x7f1d1d, 0x14161b, 0xf1f5f9],
  'rk_23.jpg':          [0x1f2937, 0x34d399, 0x0d9488, 0xf8fafc, 0xffffff],
  'rk_24.jpg':          [0x3b1578, 0xd946ef, 0x2563eb, 0x14161b, 0xf3e8ff],
  'rk_25.jpg':          [0x14171f, 0x94a3b8, 0x334155, 0x14161b, 0xf1f5f9],
  'rk_26.jpg':          [0x0d9488, 0xec4899, 0x0891b2, 0xf8fafc, 0xffffff],
  'rk_27.jpg':          [0x3b1f0e, 0xd97706, 0x92400e, 0x14161b, 0xf1f5f9],
  // MYTHIC dedicated set
  'rk_28.jpg':          [0x1a0b10, 0xff3b5c, 0xffd65a, 0x14161b, 0xf8fafc],
  'rk_29.jpg':          [0x0d6ec2, 0xffe600, 0x00f0ff, 0x14161b, 0xe0f2fe],
  'rk_30.jpg':          [0x18122b, 0xa855f7, 0xffd65a, 0xf8fafc, 0xf3e8ff],
  'rk_31.jpg':          [0x1b112c, 0xd946ef, 0x38bdf8, 0x14161b, 0xf5d0fe],
  'rk_32.jpg':          [0xc9301e, 0xfbbf24, 0xf97316, 0xf8fafc, 0xffffff],
  'rk_33.jpg':          [0x0d5c63, 0x35f5c6, 0xffd65a, 0x14161b, 0xccfbf1],
  'rk_34.jpg':          [0xf5f6f8, 0xdc2626, 0xd4a94f, 0xf8fafc, 0xffffff],
  'rk_35.jpg':          [0x1a2038, 0x60a5fa, 0xf472b6, 0x14161b, 0xe0e7ff],
  'rk_36.jpg':          [0x151820, 0xd4af37, 0x0f766e, 0xd4af37, 0xfef08a]
};

const _rkMythicMap = {
  myt_godslayer: 'rk_28.jpg',
  myt_thunder:   'rk_29.jpg',
  myt_celestial: 'rk_30.jpg',
  myt_ryuga_x:   'rk_31.jpg',
  myt_phoenix:   'rk_32.jpg',
  myt_valkyrie:  'rk_33.jpg',
  myt_titan99:   'rk_34.jpg',
  myt_eclipse:   'rk_35.jpg',
  myt_bwf_crown: 'rk_36.jpg',
  myt_olympus:   'rk_36.jpg'
};

export function getRacketPhotoFile(rk) {
  if (!rk) return 'arcsaber7.jpg';
  if (rk.img) return rk.img.split('/').pop();
  if (_rkMythicMap[rk.id]) return _rkMythicMap[rk.id];
  let bestFile = 'rk_01.jpg';
  let bestScore = Infinity;
  for (let i = 0; i < 27; i++) {
    const [fn, fHex, aHex] = RACKET_PHOTO_PALETTE[i];
    const sc = _colorDist(rk.frameHex, fHex) * 0.45 + _colorDist(rk.accentHex, aHex) * 0.55;
    if (sc < bestScore) { bestScore = sc; bestFile = fn; }
  }
  return bestFile;
}

export function getRacketVisualPalette(rk) {
  const fn = getRacketPhotoFile(rk);
  const pal = RACKET_REAL_PALETTES[fn];
  if (!pal) {
    return {
      photo: fn,
      frameHex: rk?.frameHex ?? 0xd8dce3,
      accentHex: rk?.accentHex ?? 0xfacc15,
      secHex: rk?.secHex ?? 0x334155,
      gripHex: rk?.gripHex ?? 0xf1f5f9,
      stringHex: rk?.stringHex ?? 0xffffff
    };
  }
  return {
    photo: fn,
    frameHex: pal[0],
    accentHex: pal[1],
    secHex: pal[2],
    gripHex: pal[3],
    stringHex: pal[4]
  };
}

export function getRacketPreviewSrc(rk, ver = ASSET_VERSION) {
  if (rk.img) return `${rk.img}?${ver}`;
  if (_rkPhotoCache.has(rk.id)) return _rkPhotoCache.get(rk.id);
  const bestFile = getRacketPhotoFile(rk);
  const url = `assets/rackets/${bestFile}?${ver}`;
  _rkPhotoCache.set(rk.id, url);
  return url;
}
