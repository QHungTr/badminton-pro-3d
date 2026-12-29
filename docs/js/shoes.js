// ============================================================================
// BADMINTON PRO 3D — 104 AUTHENTIC BADMINTON COURT SHOES (4 Original + 100 New)
// Real Speed + Stamina + Stamina Recovery scaling strongly with price!
//   BASIC   (0..650)       : starter court shoes
//   TOUR    (850..1900)    : mid-tier tournament cushioning
//   PRO     (2200..4800)   : pro BWF tour speed + carbon shank
//   LIMITED (5400..9200)   : athlete signature & special editions
//   LEGEND  (10500..16500) : collector gold-label champions
//   MYTHIC  (18000..28000) : ultimate featherweight speed + infinite stamina
// ============================================================================

import { ASSET_VERSION } from './constants.js?v=129';

export const SHOE_TIER_ORDER = ['BASIC', 'TOUR', 'PRO', 'LIMITED', 'LEGEND', 'MYTHIC'];

export const SHOE_TIER_META = {
  BASIC:   { label: 'BASIC',   labelVi: 'CƠ BẢN',      color: '#94a3b8', bg: '#1e293b' },
  TOUR:    { label: 'TOUR',    labelVi: 'TOUR',        color: '#38bdf8', bg: '#0c2744' },
  PRO:     { label: 'PRO',     labelVi: 'PRO',         color: '#35f5c6', bg: '#0c332d' },
  LIMITED: { label: 'LIMITED', labelVi: 'GIỚI HẠN',    color: '#c084fc', bg: '#2b1447' },
  LEGEND:  { label: 'LEGEND',  labelVi: 'HUYỀN THOẠI', color: '#ffd65a', bg: '#3f2d08' },
  MYTHIC:  { label: 'MYTHIC',  labelVi: 'TỐI THƯỢNG',  color: '#ff5c7c', bg: '#450d1e' }
};

function makeShoe(spec) {
  const [id, brand, name, tier, cost, speedBonus, staminaBonus, stamRecBonus, img] = spec;
  return { id, brand, name, tier, cost, speedBonus, staminaBonus, stamRecBonus, img: img || '' };
}

// 4 Original + 100 NEW badminton court shoes = 104 total (all mapped to real studio JPG photos!)
export const SHOE_TIERS = [
  // ---- ORIGINAL 4 ----
  makeShoe(['courtgrip50',     'YONEX',    'Court Grip 50',                    'BASIC',   0,     0.00, 0,   0.00]),
  makeShoe(['pc65z_orig',      'YONEX',    'Power Cushion 65Z3 White',         'TOUR',    900,   0.36, 28,  0.15]),
  makeShoe(['aerusz2_orig',    'YONEX',    'Aerus Z2 Featherlight',            'PRO',     2400,  0.80, 72,  0.36]),
  makeShoe(['bwfcarbon_orig',  'YONEX',    'BWF Carbon Pro X',                 'LIMITED', 5600,  1.46, 136, 0.68]),

  // ---- NEW 100 SHOES ----
  // === BASIC (15 new) : 0..650 ===
  makeShoe(['yx_tokyo',        'YONEX',    'Yonex Tokyo Court Lite',           'BASIC',   160,   0.06, 4,   0.02]),
  makeShoe(['yx_mach',         'YONEX',    'Yonex Strider Beat',               'BASIC',   220,   0.08, 6,   0.03]),
  makeShoe(['yx_velo100',      'YONEX',    'Yonex Velo 100 Indoor',            'BASIC',   280,   0.10, 7,   0.03]),
  makeShoe(['yx_pc39',         'YONEX',    'Yonex Power Cushion 39',           'BASIC',   340,   0.12, 9,   0.04]),
  makeShoe(['yx_pc47',         'YONEX',    'Yonex Power Cushion 47',           'BASIC',   410,   0.15, 11,  0.05]),
  makeShoe(['ln_saga_lite',    'LI-NING',  'Li-Ning Saga Lite 4',              'BASIC',   250,   0.09, 6,   0.03]),
  makeShoe(['ln_ultra3',       'LI-NING',  'Li-Ning Ultra III',                'BASIC',   320,   0.12, 8,   0.04]),
  makeShoe(['ln_cloud_ace',    'LI-NING',  'Li-Ning Cloud Ace Club',           'BASIC',   440,   0.16, 12,  0.05]),
  makeShoe(['vc_a170',         'VICTOR',   'Victor A170 II',                   'BASIC',   290,   0.11, 7,   0.03]),
  makeShoe(['vc_p8510',        'VICTOR',   'Victor P8510Lite',                 'BASIC',   370,   0.14, 10,  0.04]),
  makeShoe(['vc_s81lite',      'VICTOR',   'Victor S81 Club',                  'BASIC',   480,   0.18, 13,  0.06]),
  makeShoe(['mz_skyblaster',   'MIZUNO',   'Mizuno Sky Blaster 3',             'BASIC',   390,   0.15, 10,  0.05]),
  makeShoe(['as_upcourt5',     'ASICS',    'Asics Upcourt 5 Indoor',           'BASIC',   520,   0.20, 14,  0.06]),
  makeShoe(['bb_shadowtour',   'BABOLAT',  'Babolat Shadow Team',              'BASIC',   580,   0.22, 16,  0.07]),
  makeShoe(['kw_k363',         'KAWASAKI', 'Kawasaki K-363 Court',             'BASIC',   640,   0.26, 18,  0.08]),

  // === TOUR (19 new) : 850..1900 ===
  makeShoe(['yx_pc65z3_blk',   'YONEX',    'Yonex 65Z3 Tour Black',            'TOUR',    950,   0.38, 30,  0.16]),
  makeShoe(['yx_pc65z3_nv',    'YONEX',    'Yonex 65Z3 Navy/Orange',           'TOUR',    1020,  0.40, 32,  0.17]),
  makeShoe(['yx_pc65z3_c90',   'YONEX',    'Yonex 65Z3 C-90 Wide',             'TOUR',    1100,  0.42, 34,  0.18]),
  makeShoe(['yx_eclipzion_t',  'YONEX',    'Yonex Eclipsion Z3 Tour',          'TOUR',    1260,  0.46, 38,  0.20]),
  makeShoe(['yx_cascadia',     'YONEX',    'Yonex Cascade Accel',              'TOUR',    1180,  0.44, 36,  0.19]),
  makeShoe(['yx_cascade_d',    'YONEX',    'Yonex Cascade Drive',              'TOUR',    1340,  0.48, 40,  0.21]),
  makeShoe(['yx_comfort_t',    'YONEX',    'Yonex Comfort Z2 Tour',            'TOUR',    1420,  0.50, 42,  0.22]),
  makeShoe(['ln_ranger_td',    'LI-NING',  'Li-Ning Ranger TD SE',             'TOUR',    880,   0.35, 26,  0.14]),
  makeShoe(['ln_blade_td',     'LI-NING',  'Li-Ning Blade Lite Tour',          'TOUR',    1080,  0.41, 33,  0.17]),
  makeShoe(['ln_halberd_t',    'LI-NING',  'Li-Ning Halbertec Court',          'TOUR',    1220,  0.45, 37,  0.19]),
  makeShoe(['ln_sound_t',      'LI-NING',  'Li-Ning Soundwave II Tour',        'TOUR',    1500,  0.52, 44,  0.22]),
  makeShoe(['vc_a362',         'VICTOR',   'Victor A362 Tour',                 'TOUR',    920,   0.37, 29,  0.15]),
  makeShoe(['vc_p9200td',      'VICTOR',   'Victor P9200 TD',                  'TOUR',    1160,  0.43, 35,  0.18]),
  makeShoe(['vc_s82_t',        'VICTOR',   'Victor S82 II Tour',               'TOUR',    1460,  0.51, 43,  0.22]),
  makeShoe(['mz_claw_el2',     'MIZUNO',   'Mizuno Wave Claw EL 2',            'TOUR',    1380,  0.49, 41,  0.21]),
  makeShoe(['mz_fang_nx',      'MIZUNO',   'Mizuno Wave Fang NX',              'TOUR',    1580,  0.54, 46,  0.23]),
  makeShoe(['as_gelrocket11',  'ASICS',    'Asics Gel-Rocket 11 Pro',          'TOUR',    1680,  0.57, 48,  0.24]),
  makeShoe(['as_gelblade8',    'ASICS',    'Asics Gel-Blade 8 Tour',           'TOUR',    1790,  0.59, 50,  0.25]),
  makeShoe(['bb_shadow_t',     'BABOLAT',  'Babolat Shadow Spirit Tour',       'TOUR',    1890,  0.62, 52,  0.26]),

  // === PRO (27 new) : 2200..4800 ===
  makeShoe(['yx_65z4_white',   'YONEX',    'Yonex Power Cushion 65Z4 Pro',     'PRO',     2650,  0.86, 76,  0.39]),
  makeShoe(['yx_65z4_red',     'YONEX',    'Yonex 65Z4 Slim Crimson',          'PRO',     2780,  0.88, 79,  0.40]),
  makeShoe(['yx_65z4_wide',    'YONEX',    'Yonex 65Z4 Wide Sapphire',         'PRO',     2900,  0.90, 81,  0.41]),
  makeShoe(['yx_aerusz2_mint', 'YONEX',    'Yonex Aerus Z2 Mint Feather',      'PRO',     3100,  0.96, 84,  0.43]),
  makeShoe(['yx_aerusz2_org',  'YONEX',    'Yonex Aerus Z2 Bright Coral',      'PRO',     3250,  0.99, 86,  0.44]),
  makeShoe(['yx_aerusz2_blk',  'YONEX',    'Yonex Aerus Z2 Dark Carbon',       'PRO',     3400,  1.02, 88,  0.45]),
  makeShoe(['yx_eclipzionz3',  'YONEX',    'Yonex Eclipsion Z3 Pro',           'PRO',     3550,  1.05, 92,  0.47]),
  makeShoe(['yx_comfortz3',    'YONEX',    'Yonex Comfort Z3 Power',           'PRO',     3700,  1.07, 96,  0.49]),
  makeShoe(['yx_infinity2',    'YONEX',    'Yonex Power Cushion Infinity 2',   'PRO',     4100,  1.15, 102, 0.52]),
  makeShoe(['ln_bladepro',     'LI-NING',  'Li-Ning Blade Pro',                'PRO',     2520,  0.83, 74,  0.38]),
  makeShoe(['ln_ranger6',      'LI-NING',  'Li-Ning Ranger VI Pro',            'PRO',     2840,  0.89, 80,  0.41]),
  makeShoe(['ln_sonicboom5',   'LI-NING',  'Li-Ning Sonic Boom V Pro',         'PRO',     3320,  1.00, 87,  0.45]),
  makeShoe(['ln_ayau005',      'LI-NING',  'Li-Ning Mirage SE Pro',            'PRO',     3620,  1.06, 94,  0.48]),
  makeShoe(['ln_jf01',         'LI-NING',  'Li-Ning JF-01 Lightning Pro',      'PRO',     4250,  1.18, 105, 0.53]),
  makeShoe(['vc_a970nitro',    'VICTOR',   'Victor A970 NitroLite',            'PRO',     2980,  0.93, 82,  0.42]),
  makeShoe(['vc_p9200cc',      'VICTOR',   'Victor P9200 CC Pro',              'PRO',     3180,  0.97, 85,  0.44]),
  makeShoe(['vc_p8500ii',      'VICTOR',   'Victor P8500 II Pro',              'PRO',     3480,  1.04, 90,  0.46]),
  makeShoe(['vc_s82iii',       'VICTOR',   'Victor S82 III Nitro',             'PRO',     3850,  1.10, 98,  0.50]),
  makeShoe(['vc_c90nl',        'VICTOR',   'Victor C90 NitroLite',             'PRO',     4400,  1.21, 108, 0.55]),
  makeShoe(['mz_claw3',        'MIZUNO',   'Mizuno Wave Claw 3 Pro',           'PRO',     3050,  0.95, 83,  0.43]),
  makeShoe(['mz_fangpro',      'MIZUNO',   'Mizuno Wave Fang Pro',             'PRO',     3950,  1.12, 100, 0.51]),
  makeShoe(['mz_claw_neo2',    'MIZUNO',   'Mizuno Wave Claw Neo 2',           'PRO',     4550,  1.24, 110, 0.56]),
  makeShoe(['as_crtctrl3',     'ASICS',    'Asics Court Control FF 3',         'PRO',     4050,  1.14, 101, 0.52]),
  makeShoe(['as_gelblade9',    'ASICS',    'Asics Gel-Blade FF Pro',           'PRO',     3380,  1.01, 88,  0.45]),
  makeShoe(['bb_shadowtour5',  'BABOLAT',  'Babolat Shadow Tour 5 Pro',        'PRO',     2350,  0.79, 70,  0.35]),
  makeShoe(['ap_speedpro',     'APACS',    'Apacs Pro Commander X',            'PRO',     2200,  0.76, 68,  0.34]),
  makeShoe(['kw_k175pro',      'KAWASAKI', 'Kawasaki K-175 Pro Carbon',        'PRO',     4780,  1.28, 115, 0.58]),

  // === LIMITED (17 new) : 5400..9200 ===
  makeShoe(['yx_65z4_va',      'YONEX',    'Yonex 65Z4 VA Viktor Edition',     'LIMITED', 7600,  1.76, 165, 0.82]),
  makeShoe(['yx_65z3_va',      'YONEX',    'Yonex 65Z3 Viktor Gold/White',     'LIMITED', 6800,  1.64, 154, 0.77]),
  makeShoe(['yx_aerusz2_gold', 'YONEX',    'Yonex Aerus Z2 Ruby Gold Ltd.',    'LIMITED', 7200,  1.70, 160, 0.80]),
  makeShoe(['yx_eclipzion_ltd','YONEX',    'Yonex Eclipsion Z3 Men Emerald',   'LIMITED', 6200,  1.56, 145, 0.72]),
  makeShoe(['yx_65z2_momota',  'YONEX',    'Yonex 65Z2 Sapphire Momota',       'LIMITED', 6400,  1.59, 148, 0.74]),
  makeShoe(['yx_65z2_lcw',     'YONEX',    'Yonex 65Z2 LCW Limited',           'LIMITED', 7900,  1.80, 169, 0.84]),
  makeShoe(['ln_blade_syq',    'LI-NING',  'Li-Ning Blade Shi Yu Qi Ltd.',     'LIMITED', 6900,  1.66, 156, 0.78]),
  makeShoe(['ln_iron_pro',     'LI-NING',  'Li-Ning Boom Carbon Dragon Ed.',   'LIMITED', 8200,  1.84, 173, 0.86]),
  makeShoe(['ln_jf01_gold',    'LI-NING',  'Li-Ning JF-01 China Gold',         'LIMITED', 8600,  1.90, 178, 0.89]),
  makeShoe(['vc_a970_lzj',     'VICTOR',   'Victor A970NL Lee Zii Jia Ltd.',   'LIMITED', 7400,  1.73, 163, 0.81]),
  makeShoe(['vc_p9200_tty',    'VICTOR',   'Victor P9200TTY Tai Tzu Ying',     'LIMITED', 6600,  1.62, 151, 0.75]),
  makeShoe(['vc_s82_hend',     'VICTOR',   'Victor S82 III Daddies Crown',     'LIMITED', 7100,  1.68, 158, 0.79]),
  makeShoe(['vc_vg2_capsule',  'VICTOR',   'Victor VG2 Drop-In Nitro Ltd.',    'LIMITED', 5900,  1.51, 141, 0.70]),
  makeShoe(['mz_fang_zero',    'MIZUNO',   'Mizuno Wave Fang Zero Japan',      'LIMITED', 6000,  1.53, 143, 0.71]),
  makeShoe(['mz_claw_neo_jp',  'MIZUNO',   'Mizuno Wave Claw Neo Gold Ed.',    'LIMITED', 8900,  1.94, 182, 0.90]),
  makeShoe(['as_crtctrl_ff_g', 'ASICS',    'Asics Court Control FF Gold',      'LIMITED', 9200,  1.98, 185, 0.92]),
  makeShoe(['bb_shadow_lim',   'BABOLAT',  'Babolat Shadow Tour Paris Ed.',    'LIMITED', 5400,  1.42, 132, 0.66]),

  // === LEGEND (12 new) : 10500..16500 ===
  makeShoe(['leg_ld_hero',     'YONEX',    'Lin Dan Hero II Gold Legend',      'LEGEND',  12000, 2.32, 224, 1.14]),
  makeShoe(['leg_lcw_shb03',   'YONEX',    'Lee Chong Wei SHB-03Z Legend',     'LEGEND',  11600, 2.27, 218, 1.11]),
  makeShoe(['leg_va_olympic',  'YONEX',    'Viktor Axelsen Olympic 65Z4',      'LEGEND',  14200, 2.55, 248, 1.26]),
  makeShoe(['leg_momota_emp',  'YONEX',    'Kento Momota SHB-65Z Emperor',     'LEGEND',  12800, 2.40, 232, 1.18]),
  makeShoe(['leg_taufik_shb',  'YONEX',    'Taufik Hidayat SHB-101 Legend',    'LEGEND',  10800, 2.18, 208, 1.07]),
  makeShoe(['leg_gade_classic','YONEX',    'Peter Gade Classic White Gold',    'LEGEND',  10500, 2.15, 205, 1.05]),
  makeShoe(['leg_cl_boom',     'LI-NING',  'Chen Long Olympic Boom Legend',    'LEGEND',  13400, 2.46, 239, 1.22]),
  makeShoe(['leg_fhf_thunder', 'LI-NING',  'Fu Haifeng Sonic Thunder X',       'LEGEND',  14800, 2.61, 255, 1.29]),
  makeShoe(['leg_hend_ahsan',  'VICTOR',   'Hendra/Ahsan A970 Crown',          'LEGEND',  13800, 2.51, 244, 1.24]),
  makeShoe(['leg_antonsen_v',  'VICTOR',   'Anders Antonsen P9200 Legend',     'LEGEND',  11200, 2.22, 214, 1.09]),
  makeShoe(['leg_mz_jp',       'MIZUNO',   'Mizuno Wave Fang Japan Master',    'LEGEND',  15600, 2.69, 265, 1.34]),
  makeShoe(['leg_bwf_finals',  'YONEX',    'BWF World Tour Finals Sovereign',  'LEGEND',  16500, 2.78, 275, 1.38]),

  // === MYTHIC (10 new) : 18000..28000 ===
  makeShoe(['myt_aerus_god',   'YONEX',    'Aerus Godspeed Zero Carbon',       'MYTHIC',  18500, 3.05, 305, 1.52]),
  makeShoe(['myt_65z_apex',    'YONEX',    '65Z Imperial Lightning Apex',      'MYTHIC',  19800, 3.16, 320, 1.60]),
  makeShoe(['myt_boom_drgn',   'LI-NING',  'Sonic Boom Celestial Dragon',      'MYTHIC',  20800, 3.25, 334, 1.66]),
  makeShoe(['myt_nitro_eclip', 'VICTOR',   'NitroLite Eclipse X',              'MYTHIC',  21800, 3.34, 346, 1.72]),
  makeShoe(['myt_phoenix_s',   'LI-NING',  'Phoenix Rising Carbon Sole',       'MYTHIC',  22800, 3.42, 358, 1.78]),
  makeShoe(['myt_valk_step',   'VICTOR',   'Valkyrie Hyper-Step Zero',         'MYTHIC',  23800, 3.51, 370, 1.84]),
  makeShoe(['myt_titan_wing',  'YONEX',    'Power Cushion Titan Wings',        'MYTHIC',  24800, 3.59, 382, 1.90]),
  makeShoe(['myt_mizuno_inf',  'MIZUNO',   'Wave Claw Infinity God Edition',   'MYTHIC',  25800, 3.68, 395, 1.96]),
  makeShoe(['myt_bwf_no1',     'YONEX',    'BWF World No.1 Phantom Step',      'MYTHIC',  26900, 3.76, 408, 2.03]),
  makeShoe(['myt_olympus_s',   'YONEX',    'Olympus Eternal Feather X',        'MYTHIC',  28000, 3.85, 420, 2.10])
];

// Assign real studio JPG photos (sh_01.jpg .. sh_36.jpg) — dedicated Mythic set + distributed colorways!
const MYTHIC_SHOE_PHOTOS = {
  myt_aerus_god:   'sh_28.jpg',
  myt_65z_apex:    'sh_29.jpg',
  myt_boom_drgn:   'sh_30.jpg',
  myt_nitro_eclip: 'sh_31.jpg',
  myt_phoenix_s:   'sh_32.jpg',
  myt_valk_step:   'sh_33.jpg',
  myt_titan_wing:  'sh_34.jpg',
  myt_mizuno_inf:  'sh_35.jpg',
  myt_bwf_no1:     'sh_36.jpg',
  myt_olympus_s:   'sh_36.jpg'
};
const _shPhotoCache = new Map();

// Real studio photo color palettes matching assets/shoes/sh_01.jpg .. sh_36.jpg pixel-for-pixel!
// [upperHex, accentHex, collarHex, soleHex, lacesHex]
export const SHOE_PHOTO_PALETTES = {
  'sh_01.jpg': [0xf1f5f9, 0x1d4ed8, 0x1e3a8a, 0xb87a3d, 0xf8fafc], // White / Royal Blue / Gum
  'sh_02.jpg': [0x1a1c22, 0xe11d2e, 0xdc2626, 0x991b1b, 0x111318], // Black / Red
  'sh_03.jpg': [0xf1f5f9, 0x0d9488, 0x0f766e, 0xb87a3d, 0xf8fafc], // White / Teal / Gum
  'sh_04.jpg': [0xd9f22b, 0x181a20, 0x181a20, 0x22252c, 0xd9f22b], // Neon Volt / Black
  'sh_05.jpg': [0xf4f5f7, 0xc9a152, 0xb08a42, 0xa87035, 0xf8fafc], // White / Champagne Gold / Gum
  'sh_06.jpg': [0x1e2c52, 0xf95b22, 0xea580c, 0xc2410c, 0x1d2b4d], // Navy / Orange
  'sh_07.jpg': [0x1b1c22, 0x7e22ce, 0x6b21a8, 0x181a20, 0x141519], // Black / Purple
  'sh_08.jpg': [0xb8c0cb, 0x22b8e6, 0x0ea5e9, 0x38bdf8, 0x94a3b8], // Silver / Cyan
  'sh_09.jpg': [0xf24e3d, 0xf8fafc, 0xe11d2e, 0xb87a3d, 0xf45f4f], // Coral Red / White / Gum
  'sh_10.jpg': [0xf4f5f7, 0x15803d, 0x166534, 0xb87a3d, 0xf8fafc], // White / Emerald / Gum
  'sh_11.jpg': [0x16181e, 0xd4a94f, 0xb8903c, 0x181a20, 0x111318], // Black / Gold
  'sh_12.jpg': [0x1d58c4, 0xfacc15, 0xeab308, 0xb87a3d, 0x2563eb], // Royal Blue / Yellow / Gum
  'sh_13.jpg': [0x3a3f4a, 0x3ee29b, 0x34d399, 0x2dd4bf, 0x5eead4], // Charcoal / Mint
  'sh_14.jpg': [0x17254a, 0x0ea5e9, 0x0284c7, 0x0369a1, 0x1e3a5f], // Navy / Electric Cyan
  'sh_15.jpg': [0xf6f4f7, 0xf4a7bd, 0xec8aa8, 0xb87a3d, 0xf8fafc], // White / Sakura Pink / Gum
  'sh_16.jpg': [0x191b22, 0xf95b1e, 0xea580c, 0xd9480f, 0x14151a], // Black / Neon Orange
  'sh_17.jpg': [0xf4f5f7, 0xb91c2c, 0x991b2b, 0xb87a3d, 0xf8fafc], // White / Crimson / Gum
  'sh_18.jpg': [0x1c2544, 0xd1d5db, 0x1e293b, 0x475569, 0x232e54], // Deep Navy / Silver
  'sh_19.jpg': [0x0e9aa7, 0xe0f7fa, 0x0d7a8a, 0xb87a3d, 0x14b8a6], // Teal Aqua / Gum
  'sh_20.jpg': [0xf5f6f8, 0x1e3159, 0x172545, 0xb87a3d, 0xf8fafc], // White / Navy / Gum
  'sh_21.jpg': [0x171a22, 0x67e8f9, 0x1f2430, 0x7dd3fc, 0x14171d], // Black / Ice Blue
  'sh_22.jpg': [0xf97316, 0xf8fafc, 0xea580c, 0xb87a3d, 0xfb923c], // Orange / White / Gum
  'sh_23.jpg': [0xb8a3d9, 0xf3e8ff, 0x9d86c4, 0xb87a3d, 0xc4b5fd], // Lavender / Gum
  'sh_24.jpg': [0x5c1824, 0xd4a94f, 0x4c131d, 0x271216, 0x6e1d2b], // Burgundy / Gold
  'sh_25.jpg': [0x1f2229, 0xa3e635, 0x84cc16, 0x99cc29, 0x1a1d23], // Charcoal / Lime
  'sh_26.jpg': [0xd8be78, 0x181a20, 0x181a20, 0x1c1e24, 0x111318], // Champagne Gold / Black
  'sh_27.jpg': [0x255ec4, 0xe11d2e, 0xdc2626, 0xb91c1c, 0x1d4ed8], // Royal Blue / Red
  // MYTHIC dedicated set
  'sh_28.jpg': [0x16181f, 0xe11d2e, 0xb91c1c, 0x9c6d38, 0x181a20], // Obsidian / Crimson
  'sh_29.jpg': [0x1492e6, 0xd9f932, 0xbef264, 0xb87a3d, 0x0ea5e9], // Electric Blue / Neon Lime
  'sh_30.jpg': [0x46296b, 0xeab854, 0x3b1e5e, 0x26173a, 0x583385], // Royal Purple / Gold
  'sh_31.jpg': [0x151720, 0xe11d9c, 0x22d3ee, 0x0891b2, 0x14161e], // Black / Magenta-Cyan
  'sh_32.jpg': [0xd93822, 0xfbbf24, 0xb91c1c, 0xa86f32, 0xef4444], // Phoenix Red / Gold
  'sh_33.jpg': [0x155263, 0x7ef2c8, 0x5eead4, 0xb87a3d, 0x1d6f80], // Sea Teal / Mint
  'sh_34.jpg': [0xf5f6f8, 0xb91c2c, 0xd4a94f, 0xb87a3d, 0xf8fafc], // Pearl White / Ruby Gold
  'sh_35.jpg': [0x15171e, 0x3b82f6, 0x1e3a8a, 0x9c6d38, 0x14161d], // Carbon / Cobalt Blue
  'sh_36.jpg': [0x16181f, 0xe5be52, 0x0f766e, 0x9c6d38, 0x14161d]  // Obsidian / Gold-Emerald
};

export function getShoePhotoFile(sh) {
  if (!sh) return 'sh_01.jpg';
  let fn = MYTHIC_SHOE_PHOTOS[sh.id];
  if (!fn) {
    let h = 0;
    for (let i = 0; i < sh.id.length; i++) h = (h * 31 + sh.id.charCodeAt(i)) >>> 0;
    const n = (h % 27) + 1;
    fn = `sh_${String(n).padStart(2, '0')}.jpg`;
  }
  return fn;
}

export function getShoePalette(sh) {
  const fn = getShoePhotoFile(sh);
  const pal = SHOE_PHOTO_PALETTES[fn] || SHOE_PHOTO_PALETTES['sh_01.jpg'];
  return {
    photo: fn,
    upperHex: pal[0],
    accentHex: pal[1],
    collarHex: pal[2],
    soleHex: pal[3],
    lacesHex: pal[4]
  };
}

export function getShoePreviewSrc(sh, ver = ASSET_VERSION) {
  if (sh.img) return `${sh.img}?${ver}`;
  if (_shPhotoCache.has(sh.id)) return _shPhotoCache.get(sh.id);
  const fn = getShoePhotoFile(sh);
  const url = `assets/shoes/${fn}?${ver}`;
  _shPhotoCache.set(sh.id, url);
  return url;
}
