import * as THREE from 'three';
import { ASSET_VERSION } from './constants.js?v=117';

// ============================================================================
// HYBRID PURE BADMINTON AUDIO ENGINE
// ============================================================================
export class SoundBank {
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
    const V = '?' + ASSET_VERSION;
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
      squeak_2: 'assets/audio/sfx_shoe_squeak_2.wav' + V,
      squeak_3: 'assets/audio/sfx_shoe_squeak_3.wav' + V,
      jump_takeoff: 'assets/audio/sfx_jump_takeoff.wav' + V,
      jump_land: 'assets/audio/sfx_jump_land.wav' + V,
      jump_land_2: 'assets/audio/sfx_jump_land_2.wav' + V,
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
    else if (shot === 'Drive' || shot === 'JumpDrive' || shot === 'AttackClear' || shot === 'JumpClear') { baseFreq = 295 + powerRatio * 65; punchGain = 0.46; snapGain = 0.38; decay = 0.08; fltFreq = 2900; }
    else if (shot === 'Drop' || shot === 'JumpDrop' || shot === 'NetShot' || shot === 'ServeShort') { baseFreq = 185 + powerRatio * 35; punchGain = 0.25; snapGain = 0.14; decay = 0.055; fltFreq = 1250; }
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
    if (shot === 'JumpSmash') { base = isBackhand ? 'backhand' : 'jumpsmash'; vol = 0.96; }
    else if (shot === 'Smash') { base = isBackhand ? 'backhand' : 'smash'; vol = 0.90; }
    else if (shot === 'Drive' || shot === 'JumpDrive' || shot === 'AttackClear' || shot === 'JumpClear') { base = isBackhand ? 'backhand' : 'drive'; vol = 0.85; }
    else if (shot === 'Drop' || shot === 'JumpDrop' || shot === 'NetShot' || shot === 'ServeShort') { base = 'drop'; vol = 0.64; }
    else if (isBackhand) { base = 'backhand'; vol = 0.80; }
    const alt = base + '_2';
    let key = base;
    if (this.buffers[alt]) {
      const prev = this.lastVariant ? this.lastVariant[base] : 0;
      key = prev === 1 ? alt : base;
      if (this.lastVariant) this.lastVariant[base] = key === base ? 1 : 2;
    }
    if (this.buffers[key]) {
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
  playSqueak(worldX = 0, isMenuDemo = false, intensity = 1.0) {
    const now = performance.now();
    if (now - this.lastSqueak < 320) return;
    this.lastSqueak = now;
    const pool = ['squeak', 'squeak_2', 'squeak_3'].filter(k => this.buffers[k]);
    if (pool.length === 0) return;
    const prev = this.lastVariant && this.lastVariant._sq;
    const avail = pool.length > 1 ? pool.filter(k => k !== prev) : pool;
    const key = avail[Math.floor(Math.random() * avail.length)];
    if (this.lastVariant) this.lastVariant._sq = key;
    const pan = THREE.MathUtils.clamp(-worldX / 3.8, -0.6, 0.6);
    const vol = (isMenuDemo ? 0.06 : (0.20 + 0.09 * Math.min(1.2, intensity)));
    const rate = 0.91 + Math.random() * 0.20;
    // Soften high-end slightly (7200Hz LP) so rubber squeak sits naturally in an indoor BWF hall!
    this.play(key, vol, rate, pan, 'court', 7200);
  }
  playJumpTakeoff(worldX = 0, isMenuDemo = false) {
    const now = performance.now();
    if (now - (this.lastJump || 0) < 220) return;
    this.lastJump = now;
    const pan = THREE.MathUtils.clamp(-worldX / 3.8, -0.6, 0.6);
    const vol = isMenuDemo ? 0.12 : 0.36;
    const rate = 0.94 + Math.random() * 0.14;
    if (this.buffers.jump_takeoff) {
      this.play('jump_takeoff', vol, rate, pan, 'court', 5600);
    }
    // Subtle quick sneaker grip chirp (only 45% of takeoffs so it feels organic, never plastic!)
    if (this.buffers.squeak_3 && Math.random() < 0.45 && !isMenuDemo) {
      this.play('squeak_3', 0.11, 0.96 + Math.random() * 0.14, pan, 'court', 6800);
    }
  }
  playJumpLand(worldX = 0, isMenuDemo = false, intensity = 1.0) {
    const now = performance.now();
    if (now - (this.lastLand || 0) < 180) return;
    this.lastLand = now;
    const pool = ['jump_land', 'jump_land_2'].filter(k => this.buffers[k]);
    if (pool.length === 0) return;
    const key = pool[Math.floor(Math.random() * pool.length)];
    const pan = THREE.MathUtils.clamp(-worldX / 3.8, -0.6, 0.6);
    const vol = (isMenuDemo ? 0.14 : 0.42) * THREE.MathUtils.clamp(intensity, 0.55, 1.25);
    const rate = 0.93 + Math.random() * 0.15;
    this.play(key, vol, rate, pan, 'court', 5200);
  }
}
