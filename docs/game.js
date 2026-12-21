import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

// ============================================================================
// BWF COURT CONSTANTS & AERODYNAMIC SHUTTLE PHYSICS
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
  }
};

const GRAVITY = 9.81;
const BASE_VT = 6.85; // Real feather shuttlecock terminal velocity (m/s)

const TOURNAMENTS = [
  { name: 'Giải CLB Hà Nội', opp: 'Minh Anh', diff: 0, coins: 250, pts: 120, model: 'Athlete_Male_Blue' },
  { name: 'Vietnam Open S100', opp: 'Tuấn Kiệt', diff: 0, coins: 400, pts: 220, model: 'Athlete_Female_Gold' },
  { name: 'Thailand Masters S300', opp: 'Kunlavut S.', diff: 1, coins: 650, pts: 380, model: 'Athlete_Male_Blue' },
  { name: 'Malaysia Open S500', opp: 'Lee Zii K.', diff: 1, coins: 900, pts: 550, model: 'Athlete_Female_Teal' },
  { name: 'Indonesia Open S1000', opp: 'Anthony G.', diff: 2, coins: 1400, pts: 850, model: 'Athlete_Male_Blue' },
  { name: 'All England Open', opp: 'Viktor A.', diff: 2, coins: 2000, pts: 1200, model: 'Athlete_Female_Gold' },
  { name: 'BWF World Tour Finals', opp: 'Shi Yu Q.', diff: 3, coins: 3000, pts: 1800, model: 'Athlete_Male_Blue' },
  { name: 'Vô Địch Thế Giới', opp: 'Lin Dan Prime', diff: 3, coins: 5000, pts: 3000, model: 'Athlete_Female_Teal' }
];

const ATHLETE_KEYS = ['Athlete_Male_Red', 'Athlete_Male_Blue', 'Athlete_Female_Gold', 'Athlete_Female_Teal'];
const ATHLETE_NAMES = ['Minh Quân (Đỏ VN)', 'Alex (Xanh Pro)', 'Linh Chi (Vàng)', 'Hana (Ngọc)'];

// Persistent Career Save
const Save = {
  get coins() { return +(localStorage.getItem('bp_coins') ?? 500); },
  set coins(v) { localStorage.setItem('bp_coins', Math.max(0, Math.round(v))); },
  get rankPts() { return +(localStorage.getItem('bp_rpts') ?? 0); },
  set rankPts(v) { localStorage.setItem('bp_rpts', Math.max(0, Math.round(v))); },
  get worldRank() { return Math.max(1, 150 - Math.floor(this.rankPts / 55)); },
  get unlockedTour() { return +(localStorage.getItem('bp_tour') ?? 0); },
  set unlockedTour(v) { localStorage.setItem('bp_tour', Math.min(TOURNAMENTS.length - 1, v)); },
  get athleteIdx() { return +(localStorage.getItem('bp_ath') ?? 0); },
  set athleteIdx(v) { localStorage.setItem('bp_ath', v % 4); },
  getStat(k) { return +(localStorage.getItem('bp_stat_' + k) ?? 1); },
  setStat(k, v) { localStorage.setItem('bp_stat_' + k, Math.min(10, Math.max(1, v))); },
  upgradeCost(lvl) { return 150 + lvl * 120; },
  getAttributes() {
    return {
      moveSpeed: 5.45 + (this.getStat('speed') - 1) * 0.19,
      smashPower: 0.96 + (this.getStat('smash') - 1) * 0.04,
      netPrecision: 0.95 + (this.getStat('net') - 1) * 0.05,
      maxStamina: 100 + (this.getStat('stamina') - 1) * 10
    };
  }
};

// ============================================================================
// AUDIO ENGINE
// ============================================================================
class SoundBank {
  constructor() {
    this.ctx = null;
    this.buffers = {};
    this.enabled = (localStorage.getItem('bp_sfx') ?? '1') === '1';
    this.lastSqueak = 0;
  }
  async loadAll() {
    const files = {
      smash: 'assets/audio/sfx_smash.wav',
      clear: 'assets/audio/sfx_clear.wav',
      drop: 'assets/audio/sfx_drop.wav',
      net: 'assets/audio/sfx_net_hit.wav',
      squeak: 'assets/audio/sfx_shoe_squeak.wav',
      cheer: 'assets/audio/sfx_crowd_cheer.wav',
      win: 'assets/audio/sfx_point_win.wav',
      lose: 'assets/audio/sfx_point_lose.wav',
      click: 'assets/audio/sfx_ui_click.wav'
    };
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      await Promise.all(Object.entries(files).map(async ([k, url]) => {
        const res = await fetch(url);
        const arr = await res.arrayBuffer();
        this.buffers[k] = await this.ctx.decodeAudioData(arr);
      }));
    } catch (e) { console.warn('Audio init deferred:', e); }
  }
  play(key, vol = 0.7, rate = 1.0) {
    if (!this.enabled || !this.ctx || !this.buffers[key]) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const src = this.ctx.createBufferSource();
    src.buffer = this.buffers[key];
    src.playbackRate.value = rate;
    const gain = this.ctx.createGain();
    gain.gain.value = vol;
    src.connect(gain).connect(this.ctx.destination);
    src.start();
  }
  playHit(shot) {
    const key = shot === 'Smash' ? 'smash' : (shot === 'Drop' || shot === 'NetShot' || shot === 'ServeShort' ? 'drop' : 'clear');
    this.play(key, 0.85, 0.95 + Math.random() * 0.12);
  }
  playSqueak() {
    const now = performance.now();
    if (now - this.lastSqueak < 380) return;
    this.lastSqueak = now;
    this.play('squeak', 0.3, 0.92 + Math.random() * 0.18);
  }
}

// ============================================================================
// AERODYNAMIC SHUTTLECOCK & BALLISTIC SOLVER
// ============================================================================
function stepShuttle(p, v, dt, dragC) {
  const spd = Math.hypot(v.x, v.y, v.z);
  const ax = -dragC * spd * v.x;
  const ay = -GRAVITY - dragC * spd * v.y;
  const az = -dragC * spd * v.z;
  p.x += v.x * dt + 0.5 * ax * dt * dt;
  p.y += v.y * dt + 0.5 * ay * dt * dt;
  p.z += v.z * dt + 0.5 * az * dt * dt;
  v.x += ax * dt;
  v.y += ay * dt;
  v.z += az * dt;
}

function simulateLanding(startPos, startVel, vt) {
  const p = { x: startPos.x, y: startPos.y, z: startPos.z };
  const v = { x: startVel.x, y: startVel.y, z: startVel.z };
  const dt = 0.012;
  const dragC = GRAVITY / (vt * vt);
  let t = 0;
  let netClearY = -99;
  for (let i = 0; i < 450; i++) {
    const prevP = { ...p };
    stepShuttle(p, v, dt, dragC);
    t += dt;
    if ((p.z <= 0 && prevP.z >= 0) || (p.z >= 0 && prevP.z <= 0)) {
      const alpha = Math.abs(p.z) / (Math.abs(p.z) + Math.abs(prevP.z) + 1e-6);
      netClearY = prevP.y + (p.y - prevP.y) * alpha;
    }
    if (p.y <= 0.025) {
      p.y = 0.025;
      return { pos: p, time: t, netClearY };
    }
  }
  return { pos: p, time: t, netClearY };
}

function solveShotVelocity(startPos, targetPos, shotType, vt, powerMult = 1.0) {
  const dx = targetPos.x - startPos.x;
  const dz = targetPos.z - startPos.z;
  const dist = Math.max(0.5, Math.hypot(dx, dz));
  const dirX = dx / dist;
  const dirZ = dz / dist;

  let elevDeg, minS, maxS;
  switch (shotType) {
    case 'Smash':
      elevDeg = startPos.y > 2.35 ? -9.5 : (startPos.y > 1.95 ? -2.0 : 5.5);
      minS = 36; maxS = 84 * powerMult; break;
    case 'Drive':
      elevDeg = startPos.y > 1.7 ? 2.5 : 9.0;
      minS = 24; maxS = 58 * powerMult; break;
    case 'Drop':
      elevDeg = startPos.y > 2.1 ? 4.0 : 14.0;
      minS = 10; maxS = 34; break;
    case 'NetShot':
      elevDeg = 34; minS = 6; maxS = 22; break;
    case 'Lift':
      elevDeg = 54; minS = 16; maxS = 48; break;
    case 'ServeShort':
      elevDeg = 18; minS = 9; maxS = 24; break;
    case 'ServeHigh':
      elevDeg = 60; minS = 20; maxS = 52; break;
    default: // Clear
      elevDeg = 46; minS = 18; maxS = 54 * powerMult; break;
  }

  for (let aTry = 0; aTry < 5; aTry++) {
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
    const reqH = COURT.getNetHeight((startPos.x + targetPos.x) * 0.5) + 0.05;
    if (bestClearY >= reqH || bestClearY < -10) {
      return new THREE.Vector3(ux * bestS, uy * bestS, uz * bestS);
    }
    elevDeg += (shotType === 'Smash' || shotType === 'Drive') ? 3.5 : 5.0;
  }
  const rad = elevDeg * Math.PI / 180;
  const spd = (minS + maxS) * 0.55;
  return new THREE.Vector3(dirX * Math.cos(rad) * spd, Math.sin(rad) * spd, dirZ * Math.cos(rad) * spd);
}

// ============================================================================
// ATHLETE ACTOR (Skeleton, Racket Attachment, Biomechanical Animations)
// ============================================================================
class AthleteActor {
  constructor(gltfAsset, racketTemplate, teamSide, isHuman, attrs) {
    this.teamSide = teamSide; // -1 near (Z<0), +1 far (Z>0)
    this.isHuman = isHuman;
    this.attrs = attrs;
    this.stamina = attrs.maxStamina;
    this.isDoublesPartner = false;

    this.root = SkeletonUtils.clone(gltfAsset.scene);
    this.root.traverse(o => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });

    // Attach ProRacket to RightHand bone
    let rightHand = null;
    let headBone = null;
    this.root.traverse(b => {
      if (b.isBone && b.name === 'RightHand') rightHand = b;
      if (b.isBone && b.name === 'Head') headBone = b;
    });
    this.headBone = headBone;
    if (rightHand && racketTemplate) {
      const racket = racketTemplate.clone();
      racket.scale.set(100, 100, 100); // Match ReadyPlayerMe 0.01 armature scale!
      racket.position.set(0, 4.5, 2.5);
      racket.rotation.set(THREE.MathUtils.degToRad(82), 0, 0);
      rightHand.add(racket);
    }

    // Setup AnimationMixer & Actions
    this.mixer = new THREE.AnimationMixer(this.root);
    this.actions = {};
    for (const clip of gltfAsset.animations) {
      const act = this.mixer.clipAction(clip);
      const isLoop = clip.name === 'ReadyIdle' || clip.name.startsWith('Run') || clip.name.startsWith('Strafe');
      act.setLoop(isLoop ? THREE.LoopRepeat : THREE.LoopOnce);
      act.clampWhenFinished = !isLoop;
      this.actions[clip.name] = act;
    }

    this.currentAction = null;
    this.playAnim('ReadyIdle', 0.05);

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
    this.isFrontDoubles = false;
    this.partner = null;
    this.primaryOpp = null;
  }

  playAnim(name, fade = 0.12, timeScale = 1.15) {
    const next = this.actions[name] || this.actions['ReadyIdle'];
    if (!next || next === this.currentAction) return;
    next.reset();
    next.setEffectiveTimeScale(timeScale);
    next.setEffectiveWeight(1);
    next.play();
    if (this.currentAction) {
      this.currentAction.crossFadeTo(next, fade, false);
    }
    this.currentAction = next;
  }

  resetPos(x, z) {
    this.root.position.set(x, 0, z);
    this.root.rotation.y = this.teamSide < 0 ? 0 : Math.PI;
    this.vel.set(0, 0, 0);
    this.moveInput.set(0, 0, 0);
    this.verticalY = 0;
    this.verticalVel = 0;
    this.isJumping = false;
    this.isSwinging = false;
    this.swingCooldown = 0;
    this.lungeTimer = 0;
    this.playAnim('ReadyIdle', 0.1);
  }

  canReach(sPos, bonus = 0) {
    const dist = Math.hypot(sPos.x - this.root.position.x, sPos.z - this.root.position.z);
    return dist <= (1.65 + bonus) && sPos.y <= 3.0 && sPos.y >= 0.12;
  }

  update(dt, shuttlePos, shuttleInFlight, soundBank) {
    if (this.swingCooldown > 0) this.swingCooldown -= dt;
    if (this.swingTimer > 0) {
      this.swingTimer -= dt;
      if (this.swingTimer <= 0) this.isSwinging = false;
    }

    const stamFactor = this.stamina < 25 ? THREE.MathUtils.lerp(0.72, 1.0, this.stamina / 25) : 1.0;
    const maxSpd = this.attrs.moveSpeed * stamFactor;

    let targetVx = this.moveInput.x * maxSpd;
    let targetVz = this.moveInput.z * maxSpd;
    if (this.lungeTimer > 0) {
      this.lungeTimer -= dt;
      targetVx = this.lungeVel.x;
      targetVz = this.lungeVel.z;
    }

    const accel = 24 * dt;
    this.vel.x = THREE.MathUtils.lerp(this.vel.x, targetVx, Math.min(1, accel * 0.45));
    this.vel.z = THREE.MathUtils.lerp(this.vel.z, targetVz, Math.min(1, accel * 0.45));

    // Shoe squeak on sharp direction cut
    if (this.moveInput.lengthSq() > 0.3 && this.prevDir.lengthSq() > 0.3) {
      if (this.moveInput.dot(this.prevDir) < -0.35 && this.vel.length() > 3.0) {
        soundBank.playSqueak();
      }
    }
    if (this.moveInput.lengthSq() > 0.2) this.prevDir.copy(this.moveInput).normalize();

    let nx = this.root.position.x + this.vel.x * dt;
    let nz = this.root.position.z + this.vel.z * dt;
    nx = THREE.MathUtils.clamp(nx, -3.75, 3.75);
    nz = this.teamSide < 0 ? THREE.MathUtils.clamp(nz, -7.5, -0.45) : THREE.MathUtils.clamp(nz, 0.45, 7.5);

    if (this.isJumping) {
      this.verticalVel -= 19.5 * dt;
      this.verticalY += this.verticalVel * dt;
      if (this.verticalY <= 0) {
        this.verticalY = 0;
        this.verticalVel = 0;
        this.isJumping = false;
      }
    }
    this.root.position.set(nx, this.verticalY, nz);

    const speedRatio = this.vel.length() / Math.max(0.1, this.attrs.moveSpeed);
    if (speedRatio > 0.72) this.stamina = Math.max(0, this.stamina - 5.2 * dt);
    else this.stamina = Math.min(this.attrs.maxStamina, this.stamina + 13.5 * dt);

    // Locomotion animation selection when not swinging
    if (!this.isSwinging && !this.isJumping) {
      if (speedRatio < 0.16) {
        this.playAnim('ReadyIdle', 0.14, 1.0);
      } else {
        // Local velocity relative to facing net
        const fwd = this.teamSide < 0 ? this.vel.z : -this.vel.z;
        const right = this.teamSide < 0 ? -this.vel.x : this.vel.x;
        if (Math.abs(fwd) >= Math.abs(right)) {
          this.playAnim(fwd >= 0 ? 'RunForward' : 'RunBackward', 0.12, 1.15);
        } else {
          this.playAnim(right > 0 ? 'StrafeRight' : 'StrafeLeft', 0.12, 1.15);
        }
      }
    }

    this.mixer.update(dt);
  }
}

// ============================================================================
// MAIN GAME APPLICATION
// ============================================================================
class BadmintonGame {
  constructor() {
    this.canvas = document.getElementById('game-canvas');
    this.sound = new SoundBank();
    this.assets = {};
    this.athletes = [];
    this.human = null;
    this.opp1 = null;

    this.mode = 'Singles';
    this.difficulty = 1;
    this.tourIdx = 0;
    this.playerScore = 0;
    this.oppScore = 0;
    this.playerSets = 0;
    this.oppSets = 0;
    this.servingTeam = -1;
    this.isRallyActive = false;
    this.waitingPlayerServe = false;
    this.isMatchOver = false;
    this.challengesLeft = 3;
    this.canChallenge = false;
    this.lastImpactPos = new THREE.Vector3();
    this.lastImpactIn = true;

    // Shuttle state
    this.shuttlePos = new THREE.Vector3(0, 1.1, -2.3);
    this.shuttleVel = new THREE.Vector3();
    this.shuttleInFlight = false;
    this.shuttleLastTeam = -1;
    this.shuttleLastShot = 'ServeShort';
    this.shuttleWear = 100;
    this.touchedNet = false;

    // Input & camera
    this.keys = {};
    this.joystickVec = new THREE.Vector2();
    this.camPreset = +(localStorage.getItem('bp_cam') ?? 0);
    this.footworkAssist = +(localStorage.getItem('bp_assist') ?? 0.72);
    this.hawkEyeActive = false;
    this.shakeTimer = 0;

    // Training
    this.trainHits = 0;
    this.trainAttempts = 0;
    this.trainTimer = 0;
    this.trainTarget = new THREE.Vector3(0, 0.02, 4.5);

    this.initThree();
    this.bindUI();
    this.loadAssets();
  }

  initThree() {
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x111c33);
    this.scene.fog = new THREE.FogExp2(0x111c33, 0.014);

    this.camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 100);
    this.camera.position.set(0, 6.2, -10.8);
    this.camera.lookAt(0, 0.9, 0.4);

    // Pro Arena Lighting
    const hemi = new THREE.HemisphereLight(0xf0f6ff, 0x30405a, 1.45);
    this.scene.add(hemi);

    const dir = new THREE.DirectionalLight(0xfff8eb, 2.1);
    dir.position.set(5, 13, -7);
    dir.castShadow = true;
    dir.shadow.mapSize.set(2048, 2048);
    dir.shadow.camera.left = -8; dir.shadow.camera.right = 8;
    dir.shadow.camera.top = 10; dir.shadow.camera.bottom = -10;
    this.scene.add(dir);

    const rim = new THREE.DirectionalLight(0x7cc8ff, 0.85);
    rim.position.set(-6, 9, 8);
    this.scene.add(rim);

    // Court markers (Shadow, Aim Reticle, Impact Marker, Training Target)
    this.shadowBlob = new THREE.Mesh(
      new THREE.CircleGeometry(0.16, 20),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55 })
    );
    this.shadowBlob.rotation.x = -Math.PI / 2;
    this.shadowBlob.position.y = 0.012;
    this.scene.add(this.shadowBlob);

    this.aimReticle = new THREE.Mesh(
      new THREE.RingGeometry(0.22, 0.30, 28),
      new THREE.MeshBasicMaterial({ color: 0x2ef5c8, side: THREE.DoubleSide, transparent: true, opacity: 0.78 })
    );
    this.aimReticle.rotation.x = -Math.PI / 2;
    this.aimReticle.position.y = 0.018;
    this.aimReticle.visible = false;
    this.scene.add(this.aimReticle);

    this.impactMarker = new THREE.Mesh(
      new THREE.CircleGeometry(0.14, 24),
      new THREE.MeshBasicMaterial({ color: 0xff3b30, transparent: true, opacity: 0.9 })
    );
    this.impactMarker.rotation.x = -Math.PI / 2;
    this.impactMarker.position.y = 0.019;
    this.impactMarker.visible = false;
    this.scene.add(this.impactMarker);

    this.trainingRing = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.75, 32),
      new THREE.MeshBasicMaterial({ color: 0xffd44d, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    this.trainingRing.rotation.x = -Math.PI / 2;
    this.trainingRing.position.y = 0.02;
    this.trainingRing.visible = false;
    this.scene.add(this.trainingRing);

    // Shuttle Trail Line
    this.trailPoints = [];
    const trailGeo = new THREE.BufferGeometry();
    this.trailLine = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 }));
    this.scene.add(this.trailLine);

    window.addEventListener('resize', () => {
      this.camera.aspect = window.innerWidth / window.innerHeight;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(window.innerWidth, window.innerHeight);
    });
  }

  async loadAssets() {
    const loader = new GLTFLoader();
    const list = [
      ['arena', 'assets/BadmintonArena.glb?v=3'],
      ['racket', 'assets/ProRacket.glb?v=3'],
      ['shuttle', 'assets/ProShuttlecock.glb?v=3'],
      ['Athlete_Male_Red', 'assets/Athlete_Male_Red.glb?v=3'],
      ['Athlete_Male_Blue', 'assets/Athlete_Male_Blue.glb?v=3'],
      ['Athlete_Female_Gold', 'assets/Athlete_Female_Gold.glb?v=3'],
      ['Athlete_Female_Teal', 'assets/Athlete_Female_Teal.glb?v=3']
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

    // Add Arena & Shuttlecock to scene
    const arena = this.assets.arena.scene;
    arena.traverse(o => { if (o.isMesh) o.receiveShadow = true; });
    this.scene.add(arena);

    this.shuttleObj = this.assets.shuttle.scene;
    this.shuttleObj.scale.setScalar(1.45);
    this.scene.add(this.shuttleObj);

    this.sound.loadAll();

    document.getElementById('loading-screen').classList.remove('active');
    this.showMenu();
    this.lastTime = performance.now();
    requestAnimationFrame(t => this.loop(t));
  }

  bindUI() {
    const $ = id => document.getElementById(id);
    const showOnly = id => {
      document.querySelectorAll('.overlay').forEach(el => el.classList.remove('active'));
      if (id) $(id).classList.add('active');
    };

    $('btn-singles').onclick = () => { this.sound.play('click'); this.pendingMode = 'Singles'; showOnly('diff-screen'); };
    $('btn-doubles').onclick = () => { this.sound.play('click'); this.pendingMode = 'Doubles'; showOnly('diff-screen'); };
    $('btn-career').onclick = () => { this.sound.play('click'); this.renderCareer(); showOnly('career-screen'); };
    $('btn-training').onclick = () => { this.sound.play('click'); this.startMatch('Training', 1, 0); };
    $('btn-shop').onclick = () => { this.sound.play('click'); this.renderShop(); showOnly('shop-screen'); };
    $('btn-settings').onclick = () => { this.sound.play('click'); showOnly('settings-screen'); };

    document.querySelectorAll('[data-back="menu"]').forEach(b => b.onclick = () => { this.sound.play('click'); this.showMenu(); });
    document.querySelectorAll('[data-diff]').forEach(b => {
      b.onclick = () => { this.sound.play('click'); this.startMatch(this.pendingMode || 'Singles', +b.dataset.diff, 0); };
    });

    $('btn-hud-menu').onclick = () => { this.sound.play('click'); this.showMenu(); };
    $('btn-change-shuttle').onclick = () => {
      if (this.isRallyActive) return;
      this.shuttleWear = 100;
      this.sound.play('click');
      this.showBanner('ĐÃ ĐỔI CẦU MỚI (100%)', '#4dff9a');
    };
    $('btn-challenge').onclick = () => this.triggerHawkEye();
    $('btn-replay').onclick = () => this.startMatch(this.mode, this.difficulty, this.tourIdx);
    $('btn-end-menu').onclick = () => this.showMenu();

    $('btn-cycle-athlete').onclick = () => {
      Save.athleteIdx = (Save.athleteIdx + 1) % 4;
      this.sound.play('click');
      this.renderShop();
    };
    $('btn-toggle-cam').onclick = () => {
      this.camPreset = (this.camPreset + 1) % 2;
      localStorage.setItem('bp_cam', this.camPreset);
      $('btn-toggle-cam').textContent = 'CAMERA: ' + (this.camPreset === 0 ? 'TV BROADCAST' : 'SAU LƯNG VĐV');
    };
    $('btn-toggle-assist').onclick = () => {
      this.footworkAssist = this.footworkAssist > 0.2 ? 0.15 : 0.78;
      localStorage.setItem('bp_assist', this.footworkAssist);
      $('btn-toggle-assist').textContent = `HỖ TRỢ BƯỚC CHÂN: ${Math.round(this.footworkAssist * 100)}%`;
    };
    $('btn-toggle-sfx').onclick = () => {
      this.sound.enabled = !this.sound.enabled;
      localStorage.setItem('bp_sfx', this.sound.enabled ? '1' : '0');
      $('btn-toggle-sfx').textContent = 'ÂM THANH: ' + (this.sound.enabled ? 'BẬT' : 'TẮT');
    };

    // Shot buttons
    document.querySelectorAll('.shot-btn').forEach(btn => {
      btn.addEventListener('pointerdown', e => {
        e.preventDefault();
        this.onPlayerShot(btn.dataset.shot);
      });
    });

    // Touch Joystick
    const jZone = $('joystick-zone');
    const jBg = $('joystick-bg');
    const jKnob = $('joystick-knob');
    let jPid = null;
    const updateJoy = (cx, cy) => {
      const r = jBg.getBoundingClientRect();
      const dx = cx - (r.left + r.width / 2);
      const dy = cy - (r.top + r.height / 2);
      const maxR = 48;
      const dist = Math.hypot(dx, dy);
      const s = dist > maxR ? maxR / dist : 1;
      jKnob.style.transform = `translate(${dx * s}px, ${dy * s}px)`;
      this.joystickVec.set((dx * s) / maxR, -(dy * s) / maxR); // +Y up = +Z forward
    };
    jZone.addEventListener('pointerdown', e => { jPid = e.pointerId; jZone.setPointerCapture(e.pointerId); updateJoy(e.clientX, e.clientY); });
    jZone.addEventListener('pointermove', e => { if (jPid === e.pointerId) updateJoy(e.clientX, e.clientY); });
    const endJoy = e => {
      if (jPid === e.pointerId) { jPid = null; jKnob.style.transform = 'translate(0,0)'; this.joystickVec.set(0, 0); }
    };
    jZone.addEventListener('pointerup', endJoy);
    jZone.addEventListener('pointercancel', endJoy);

    // Keyboard controls
    window.addEventListener('keydown', e => {
      const k = e.key.toLowerCase();
      this.keys[k] = true;
      if (!document.getElementById('hud-screen').classList.contains('active')) return;
      if (k === 'j' || k === '1') this.onPlayerShot('Clear');
      if (k === 'k' || k === '2') this.onPlayerShot('Drop');
      if (k === 'l' || k === '3') this.onPlayerShot('Smash');
      if (k === 'i' || k === '4') this.onPlayerShot('Drive');
    });
    window.addEventListener('keyup', e => { this.keys[e.key.toLowerCase()] = false; });
  }

  showMenu() {
    document.querySelectorAll('.overlay').forEach(el => el.classList.remove('active'));
    document.getElementById('hud-screen').classList.remove('active');
    document.getElementById('menu-screen').classList.add('active');
    document.getElementById('menu-coins').textContent = `XU: ${Save.coins}`;
    document.getElementById('menu-rank').textContent = `HẠNG TG: #${Save.worldRank}`;
    this.isRallyActive = false;
    this.shuttleInFlight = false;
  }

  renderCareer() {
    const box = document.getElementById('career-list');
    box.innerHTML = '';
    TOURNAMENTS.forEach((t, idx) => {
      const unlocked = idx <= Save.unlockedTour;
      const b = document.createElement('button');
      b.className = 'btn ' + (unlocked ? 'blue' : 'dark');
      b.disabled = !unlocked;
      b.innerHTML = `${t.name}<small>vs ${t.opp} • +${t.coins} Xu</small>`;
      b.onclick = () => { this.sound.play('click'); this.startMatch('Career', t.diff, idx); };
      box.appendChild(b);
    });
  }

  renderShop() {
    document.getElementById('shop-coins').textContent = `XU: ${Save.coins}`;
    document.getElementById('btn-cycle-athlete').textContent = `ĐỔI VĐV: ${ATHLETE_NAMES[Save.athleteIdx]}`;
    const box = document.getElementById('shop-stats');
    box.innerHTML = '';
    const items = [
      ['smash', 'LỰC ĐẬP CẦU (SMASH)', 'red'],
      ['speed', 'TỐC ĐỘ DI CHUYỂN', 'blue'],
      ['stamina', 'THỂ LỰC (STAMINA)', 'primary'],
      ['net', 'ĐỘ CHUẨN BỎ NHỎ', 'purple']
    ];
    items.forEach(([k, label, cls]) => {
      const lvl = Save.getStat(k);
      const cost = Save.upgradeCost(lvl);
      const b = document.createElement('button');
      b.className = 'btn ' + cls;
      b.innerHTML = `${label} (Lv.${lvl}/10)<small>${lvl >= 10 ? 'TỐI ĐA' : `Nâng cấp: ${cost} Xu`}</small>`;
      b.onclick = () => {
        if (lvl < 10 && Save.coins >= cost) {
          Save.coins -= cost;
          Save.setStat(k, lvl + 1);
          this.sound.play('click');
          this.renderShop();
        }
      };
      box.appendChild(b);
    });
  }

  startMatch(mode, diff, tourIdx) {
    this.mode = mode;
    this.difficulty = diff;
    this.tourIdx = tourIdx;

    // Clear previous athletes
    this.athletes.forEach(a => this.scene.remove(a.root));
    this.athletes = [];

    const pKey = ATHLETE_KEYS[Save.athleteIdx];
    const oppKey = mode === 'Career' ? TOURNAMENTS[tourIdx].model : (pKey === 'Athlete_Male_Blue' ? 'Athlete_Male_Red' : 'Athlete_Male_Blue');
    const doubles = mode === 'Doubles';

    const diffStats = [
      { moveSpeed: 4.5, smashPower: 0.88, netPrecision: 0.85, maxStamina: 95 },
      { moveSpeed: 5.5, smashPower: 1.00, netPrecision: 1.02, maxStamina: 110 },
      { moveSpeed: 6.2, smashPower: 1.12, netPrecision: 1.18, maxStamina: 125 },
      { moveSpeed: 6.8, smashPower: 1.24, netPrecision: 1.32, maxStamina: 145 }
    ][diff];

    this.human = new AthleteActor(this.assets[pKey], this.assets.racket.scene, -1, true, Save.getAttributes());
    this.opp1 = new AthleteActor(this.assets[oppKey], this.assets.racket.scene, 1, false, diffStats);
    this.athletes.push(this.human, this.opp1);
    this.scene.add(this.human.root, this.opp1.root);

    this.opp1.primaryOpp = this.human;
    if (doubles) {
      const p2 = new AthleteActor(this.assets[ATHLETE_KEYS[(Save.athleteIdx + 2) % 4]], this.assets.racket.scene, -1, false, diffStats);
      p2.isDoublesPartner = true; p2.isFrontDoubles = true; p2.primaryOpp = this.opp1;
      const o2 = new AthleteActor(this.assets[ATHLETE_KEYS[(Save.athleteIdx + 3) % 4]], this.assets.racket.scene, 1, false, diffStats);
      o2.isFrontDoubles = true; o2.primaryOpp = this.human;
      o2.partner = this.opp1; this.opp1.partner = o2;
      this.athletes.push(p2, o2);
      this.scene.add(p2.root, o2.root);
    }

    this.playerScore = 0; this.oppScore = 0;
    this.playerSets = 0; this.oppSets = 0;
    this.servingTeam = -1;
    this.isMatchOver = false;
    this.challengesLeft = 3;
    this.shuttleWear = 100;
    this.trainHits = 0; this.trainAttempts = 0;

    document.querySelectorAll('.overlay').forEach(el => el.classList.remove('active'));
    document.getElementById('hud-screen').classList.add('active');
    this.aimReticle.visible = true;
    this.trainingRing.visible = (mode === 'Training');
    this.impactMarker.visible = false;

    this.refreshScoreboard();
    if (mode === 'Training') this.prepareTraining();
    else this.prepareServe();
  }

  prepareTraining() {
    this.isRallyActive = true;
    this.waitingPlayerServe = false;
    this.human.resetPos(0, -3.6);
    this.opp1.resetPos(0, 4.6);
    this.pickTrainingTarget();
    this.trainTimer = 0.7;
    this.showBanner('LUYỆN TẬP • NGẮM VÀO VÒNG VÀNG!', '#4de8ff');
  }

  pickTrainingTarget() {
    this.trainTarget.set((Math.random() - 0.5) * 3.8, 0.02, 2.8 + Math.random() * 3.1);
    this.trainingRing.position.set(this.trainTarget.x, 0.02, this.trainTarget.z);
  }

  prepareServe() {
    if (this.isMatchOver) return;
    this.isRallyActive = false;
    this.canChallenge = false;
    this.hawkEyeActive = false;
    this.impactMarker.visible = false;
    document.getElementById('btn-challenge').style.display = 'none';

    const doubles = this.mode === 'Doubles';
    const srvScore = this.servingTeam < 0 ? this.playerScore : this.oppScore;
    const rightBox = (srvScore % 2) === 0;
    const bx = rightBox ? 1.15 : -1.15;

    if (this.servingTeam < 0) {
      this.human.resetPos(bx, -2.35);
      this.opp1.resetPos(-bx, 3.65);
      if (doubles) { this.athletes[2].resetPos(-bx, -4.4); this.athletes[3].resetPos(bx, 4.4); }
      this.shuttlePos.set(bx + 0.18, 1.05, -2.0);
      this.shuttleInFlight = false;
      this.waitingPlayerServe = true;
      this.showBanner('LƯỢT BẠN GIAO CẦU • CHỌN NÚT ĐỂ PHÁT', '#36f2c7');
    } else {
      const fbx = rightBox ? -1.15 : 1.15;
      this.opp1.resetPos(fbx, 2.35);
      this.human.resetPos(-fbx, -3.65);
      if (doubles) { this.athletes[3].resetPos(-fbx, 4.4); this.athletes[2].resetPos(fbx, -4.4); }
      this.shuttlePos.set(fbx - 0.18, 1.05, 2.0);
      this.shuttleInFlight = false;
      this.waitingPlayerServe = false;
      this.showBanner('ĐỐI THỦ CHUẨN BỊ GIAO CẦU...', '#ffd44d');
      setTimeout(() => {
        if (this.isMatchOver || this.waitingPlayerServe) return;
        const high = !doubles && Math.random() < 0.45;
        const tx = -Math.sign(fbx) * (0.75 + Math.random() * 1.0);
        const tz = high ? -(5.5 + Math.random() * 0.6) : -(2.25 + Math.random() * 0.5);
        this.isRallyActive = true;
        this.launchShuttle(this.shuttlePos, new THREE.Vector3(tx, 0, tz), 1, high ? 'ServeHigh' : 'ServeShort', this.opp1);
        this.opp1.playAnim(high ? 'ServeHigh' : 'ServeShort', 0.08, 1.2);
        this.human.playAnim('SplitStep', 0.08, 1.3);
        this.showBanner('', '#fff');
      }, 1000);
    }
  }

  get effectiveVt() {
    return BASE_VT * THREE.MathUtils.lerp(0.90, 1.0, Math.max(0, this.shuttleWear / 100));
  }

  launchShuttle(startPos, targetPos, teamSide, shotType, hitterActor) {
    const vel = solveShotVelocity(startPos, targetPos, shotType, this.effectiveVt, hitterActor.attrs.smashPower);
    this.shuttlePos.copy(startPos);
    this.shuttleVel.copy(vel);
    this.shuttleInFlight = true;
    this.shuttleLastTeam = teamSide;
    this.shuttleLastShot = shotType;
    this.touchedNet = false;
    this.trailPoints = [startPos.clone()];
    this.shuttleWear = Math.max(10, this.shuttleWear - (shotType === 'Smash' ? 2.4 : 0.9));
    this.sound.playHit(shotType);

    if (shotType === 'Smash' && teamSide < 0) {
      const kmh = Math.round(vel.length() * 3.6);
      const sp = document.getElementById('smash-speed');
      sp.textContent = `SMASH ${kmh} KM/H!`;
      sp.style.display = 'block';
      setTimeout(() => sp.style.display = 'none', 1200);
      this.shakeTimer = 0.16;
    }
  }

  onPlayerShot(shotType) {
    if (!this.human || this.isMatchOver) return;

    if (this.waitingPlayerServe) {
      this.waitingPlayerServe = false;
      this.isRallyActive = true;
      const rightBox = (this.playerScore % 2) === 0;
      const high = (shotType === 'Clear');
      const tx = (rightBox ? -1 : 1) * (0.75 + Math.random() * 0.9);
      const tz = high ? (this.mode === 'Doubles' ? 5.3 : 5.95) : 2.3;
      this.launchShuttle(this.shuttlePos, new THREE.Vector3(tx, 0, tz), -1, high ? 'ServeHigh' : 'ServeShort', this.human);
      this.human.isSwinging = true; this.human.swingTimer = 0.35;
      this.human.playAnim(high ? 'ServeHigh' : 'ServeShort', 0.06, 1.25);
      this.showBanner('', '#fff');
      return;
    }

    if (!this.isRallyActive || !this.shuttleInFlight) return;
    if (!this.human.canReach(this.shuttlePos, 0.45) || this.shuttlePos.z > 0.25) return;

    this.executeStroke(this.human, shotType, this.computePlayerTarget(shotType));
  }

  computePlayerTarget(shotType) {
    const hw = (this.mode === 'Doubles' ? COURT.HALF_W_DOUBLES : COURT.HALF_W_SINGLES) - 0.24;
    const stick = this.getMoveStick();
    const tx = stick.x * hw * 0.88;
    let tz = 5.65;
    if (shotType === 'Drop' || shotType === 'NetShot') tz = 1.45;
    else if (shotType === 'Smash') tz = 3.85;
    else if (shotType === 'Drive') tz = 4.55;
    return new THREE.Vector3(tx, 0, tz);
  }

  executeStroke(actor, reqShot, targetPos) {
    if (actor.swingCooldown > 0) return;
    const sPos = this.shuttlePos.clone();
    const localX = (actor.teamSide < 0 ? 1 : -1) * (sPos.x - actor.root.position.x);
    const isBackhand = localX < -0.18;
    const nearNet = Math.abs(sPos.z) < 2.25;
    const isHigh = sPos.y >= 1.92;
    const isLow = sPos.y < 1.15;

    let shot = reqShot;
    let animName = 'ForehandOverhead';

    if (shot === 'Smash') {
      if (isHigh) {
        animName = 'JumpSmash';
        if (!actor.isJumping) { actor.isJumping = true; actor.verticalVel = 4.5; }
        sPos.y = Math.max(sPos.y, 2.42);
      } else {
        shot = 'Drive';
        animName = isBackhand ? 'BackhandDrive' : 'ForehandDrive';
      }
    } else if (shot === 'Drop' || shot === 'NetShot') {
      if (nearNet && sPos.y < 1.85) {
        shot = 'NetShot';
        animName = isBackhand ? 'BackhandNetDrop' : 'ForehandNetDrop';
        this.triggerLunge(actor, sPos);
      } else if (isHigh) {
        animName = isBackhand ? 'BackhandClear' : 'ForehandOverhead';
      } else {
        animName = isBackhand ? 'BackhandNetDrop' : 'ForehandNetDrop';
        this.triggerLunge(actor, sPos);
      }
    } else if (shot === 'Clear' || shot === 'Lift') {
      if (isLow) {
        shot = 'Lift';
        animName = 'UnderhandLift';
        this.triggerLunge(actor, sPos);
      } else {
        shot = 'Clear';
        animName = isBackhand ? 'BackhandClear' : 'ForehandOverhead';
      }
    } else {
      animName = isBackhand ? 'BackhandDrive' : 'ForehandDrive';
    }

    const dist = Math.hypot(sPos.x - actor.root.position.x, sPos.z - actor.root.position.z);
    const scatter = (0.12 + Math.max(0, dist - 0.65) * 0.25) / Math.max(0.6, actor.attrs.netPrecision);
    targetPos.x += (Math.random() - 0.5) * scatter;
    targetPos.z += (Math.random() - 0.5) * scatter;

    actor.isSwinging = true;
    actor.swingCooldown = 0.28;
    actor.swingTimer = 0.34;
    actor.playAnim(animName, 0.06, 1.3);
    actor.stamina = Math.max(0, actor.stamina - (shot === 'Smash' ? 6 : 2.5));
    this.launchShuttle(sPos, targetPos, actor.teamSide, shot, actor);
  }

  triggerLunge(actor, sPos) {
    const dx = sPos.x - actor.root.position.x;
    const dz = sPos.z - actor.root.position.z;
    const len = Math.hypot(dx, dz);
    if (len > 0.25) {
      actor.lungeVel.set((dx / len) * actor.attrs.moveSpeed * 1.15, 0, (dz / len) * actor.attrs.moveSpeed * 1.15);
      actor.lungeTimer = 0.22;
    }
  }

  getMoveStick() {
    let kx = (this.keys['d'] || this.keys['arrowright'] ? 1 : 0) - (this.keys['a'] || this.keys['arrowleft'] ? 1 : 0);
    let ky = (this.keys['w'] || this.keys['arrowup'] ? 1 : 0) - (this.keys['s'] || this.keys['arrowdown'] ? 1 : 0);
    if (this.joystickVec.lengthSq() > 0.02) return this.joystickVec;
    const v = new THREE.Vector2(kx, ky);
    if (v.lengthSq() > 1) v.normalize();
    return v;
  }

  updateAI(actor, dt) {
    if (actor.isHuman || !this.isRallyActive || !this.shuttleInFlight) {
      actor.moveInput.set(0, 0, 0);
      return;
    }
    const headingToMe = (actor.teamSide > 0 && this.shuttleVel.z > 0.1) || (actor.teamSide < 0 && this.shuttleVel.z < -0.1);
    if (headingToMe && this.shuttleLastTeam !== actor.teamSide) {
      if (!actor.aiReacted || actor.aiLastHitter !== this.shuttleLastTeam) {
        actor.aiReacted = true;
        actor.aiLastHitter = this.shuttleLastTeam;
        actor.aiReactionTimer = [0.22, 0.14, 0.08, 0.04][this.difficulty];
        actor.playAnim('SplitStep', 0.06, 1.3);
      }
      if (actor.aiReactionTimer > 0) {
        actor.aiReactionTimer -= dt;
        actor.moveInput.set(0, 0, 0);
        return;
      }

      const sim = simulateLanding(this.shuttlePos, this.shuttleVel, this.effectiveVt);
      const intercept = sim.pos;

      // Doubles coordination
      if (actor.partner) {
        const dMe = Math.hypot(actor.root.position.x - intercept.x, actor.root.position.z - intercept.z);
        const dPart = Math.hypot(actor.partner.root.position.x - intercept.x, actor.partner.root.position.z - intercept.z);
        if (dMe > dPart + 0.35) {
          this.steerActor(actor, -intercept.x * 0.35, (Math.abs(intercept.z) < 2.6 ? 4.6 : 2.0) * actor.teamSide);
          return;
        }
      }

      this.steerActor(actor, intercept.x + 0.15 * actor.teamSide, intercept.z + 0.25 * actor.teamSide);

      if (actor.canReach(this.shuttlePos, 0.28) && ((actor.teamSide > 0 && this.shuttlePos.z > -0.15) || (actor.teamSide < 0 && this.shuttlePos.z < 0.15))) {
        const oppSide = -actor.teamSide;
        const hw = (this.mode === 'Doubles' ? COURT.HALF_W_DOUBLES : COURT.HALF_W_SINGLES) - 0.32;
        const ox = actor.primaryOpp ? actor.primaryOpp.root.position.x : 0;
        const oz = actor.primaryOpp ? actor.primaryOpp.root.position.z : 3.6 * oppSide;
        const tx = ox > 0.25 ? -hw * 0.85 : (ox < -0.25 ? hw * 0.85 : (Math.random() > 0.5 ? hw * 0.8 : -hw * 0.8));
        const smashChance = [0.25, 0.55, 0.72, 0.84][this.difficulty];
        let shot = 'Clear', tz = 5.6 * oppSide;
        if (this.shuttlePos.y < 1.15) {
          shot = (Math.abs(this.shuttlePos.z) < 2.3 && Math.abs(oz) > 4.0 && Math.random() < 0.45) ? 'NetShot' : 'Lift';
          tz = (shot === 'NetShot' ? 1.15 : 5.7) * oppSide;
        } else if (this.shuttlePos.y > 2.1 && Math.abs(this.shuttlePos.z) < 5.3 && Math.random() < smashChance) {
          shot = 'Smash'; tz = (3.0 + Math.random() * 1.8) * oppSide;
        } else if (Math.abs(oz) > 4.1 && Math.random() < 0.45) {
          shot = 'Drop'; tz = (1.2 + Math.random() * 0.8) * oppSide;
        } else if (Math.random() < 0.35) {
          shot = 'Drive'; tz = (4.0 + Math.random() * 1.2) * oppSide;
        }
        this.executeStroke(actor, shot, new THREE.Vector3(tx, 0, tz));
      }
    } else {
      actor.aiReacted = false;
      const baseX = actor.partner ? (actor.isFrontDoubles ? -1.2 : 1.2) : 0;
      const baseZ = (actor.partner && actor.isFrontDoubles ? 2.1 : 3.65) * actor.teamSide;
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
    const sub = 4;
    const sdt = dt / sub;
    const vt = this.effectiveVt;
    const dragC = GRAVITY / (vt * vt);

    for (let i = 0; i < sub; i++) {
      const prevZ = this.shuttlePos.z;
      const prevY = this.shuttlePos.y;
      stepShuttle(this.shuttlePos, this.shuttleVel, sdt, dragC);

      if ((this.shuttlePos.z <= 0 && prevZ >= 0) || (this.shuttlePos.z >= 0 && prevZ <= 0)) {
        const netH = COURT.getNetHeight(this.shuttlePos.x);
        if (Math.abs(this.shuttlePos.x) <= COURT.HALF_W_DOUBLES + 0.04) {
          if (this.shuttlePos.y < netH - 0.05) {
            this.touchedNet = true;
            this.shuttlePos.z = Math.sign(prevZ) * 0.05;
            this.shuttleVel.set(this.shuttleVel.x * 0.1, -1.2, -this.shuttleVel.z * 0.12);
            this.sound.play('net', 0.85);
          } else if (this.shuttlePos.y < netH + 0.02) {
            this.touchedNet = true;
            this.shuttleVel.y += 1.5;
            this.shuttleVel.z *= 0.44;
            this.sound.play('net', 0.7);
          }
        }
      }

      if (this.shuttlePos.y <= 0.025) {
        this.shuttlePos.y = 0.025;
        this.shuttleInFlight = false;
        this.shuttleVel.set(0, 0, 0);
        this.handleLanding(this.shuttlePos.clone());
        return;
      }
    }

    if (this.shuttleVel.lengthSq() > 0.05) {
      const look = this.shuttlePos.clone().add(this.shuttleVel);
      this.shuttleObj.lookAt(look);
    }

    this.trailPoints.push(this.shuttlePos.clone());
    if (this.trailPoints.length > 22) this.trailPoints.shift();
    this.trailLine.geometry.setFromPoints(this.trailPoints);
  }

  handleLanding(pos) {
    this.lastImpactPos.copy(pos);
    this.impactMarker.position.set(pos.x, 0.019, pos.z);
    this.impactMarker.visible = true;

    if (this.mode === 'Training') {
      if (this.shuttleLastTeam < 0 && pos.z > 0.1) {
        const d = Math.hypot(pos.x - this.trainTarget.x, pos.z - this.trainTarget.z);
        if (d <= 1.25) {
          this.trainHits++;
          this.sound.play('win', 0.8);
          this.showBanner(`CHÍNH XÁC! (${this.trainHits}/${this.trainAttempts})`, '#36f28a');
          this.pickTrainingTarget();
        } else {
          this.showBanner(`LỆCH ${d.toFixed(1)}m`, '#ffd44d');
        }
        this.refreshScoreboard();
      }
      return;
    }

    this.isRallyActive = false;
    const doubles = this.mode === 'Doubles';
    const inB = COURT.isInBounds(pos.x, pos.z, doubles);
    this.lastImpactIn = inB;

    let winner;
    if (pos.z * this.shuttleLastTeam > 0) {
      winner = -this.shuttleLastTeam;
      this.showBanner(this.touchedNet ? 'CẦU VƯỚNG LƯỚI!' : 'LỖI!', '#ff5c4d');
    } else if (inB) {
      winner = this.shuttleLastTeam;
      this.showBanner('TRONG SÂN!', '#36f28a');
    } else {
      winner = -this.shuttleLastTeam;
      this.showBanner('NGOÀI SÂN!', '#ff5c4d');
    }

    const hw = doubles ? COURT.HALF_W_DOUBLES : COURT.HALF_W_SINGLES;
    const lineDist = Math.min(Math.abs(Math.abs(pos.x) - hw), Math.abs(Math.abs(pos.z) - COURT.HALF_L));
    this.canChallenge = lineDist <= 0.25 && this.challengesLeft > 0;
    document.getElementById('btn-challenge').style.display = this.canChallenge ? 'block' : 'none';

    const pWon = winner < 0;
    if (pWon) this.playerScore++; else this.oppScore++;
    this.servingTeam = winner;
    this.sound.play(pWon ? 'win' : 'lose', 0.75);
    if (pWon) this.sound.play('cheer', 0.55);
    this.human.playAnim(pWon ? 'Celebrate' : 'ReadyIdle', 0.1, 1.0);

    let setEnded = false;
    if ((this.playerScore >= 21 && this.playerScore - this.oppScore >= 2) || this.playerScore >= 30) {
      setEnded = true; this.playerSets++;
    } else if ((this.oppScore >= 21 && this.oppScore - this.playerScore >= 2) || this.oppScore >= 30) {
      setEnded = true; this.oppSets++;
    }

    if (setEnded) {
      if (this.playerSets >= 2 || this.oppSets >= 2) {
        this.isMatchOver = true;
        const matchWon = this.playerSets > this.oppSets;
        if (matchWon) {
          const coins = this.mode === 'Career' ? TOURNAMENTS[this.tourIdx].coins : (150 + this.difficulty * 100);
          const pts = this.mode === 'Career' ? TOURNAMENTS[this.tourIdx].pts : (60 + this.difficulty * 45);
          Save.coins += coins; Save.rankPts += pts;
          if (this.mode === 'Career' && this.tourIdx === Save.unlockedTour) Save.unlockedTour = this.tourIdx + 1;
        }
        this.refreshScoreboard();
        document.getElementById('hud-screen').classList.remove('active');
        document.getElementById('end-screen').classList.add('active');
        document.getElementById('end-title').textContent = matchWon ? 'CHIẾN THẮNG TUYỆT ĐỐI!' : 'CỐ GẮNG LẦN SAU!';
        document.getElementById('end-detail').textContent = `Tỉ số Set: ${this.playerSets} - ${this.oppSets} • Xu: ${Save.coins} • Hạng TG: #${Save.worldRank}`;
        return;
      }
      this.playerScore = 0; this.oppScore = 0;
    }

    this.refreshScoreboard();
    setTimeout(() => {
      if (!this.isMatchOver && !this.hawkEyeActive) this.prepareServe();
    }, this.canChallenge ? 2400 : 1550);
  }

  triggerHawkEye() {
    if (!this.canChallenge || this.challengesLeft <= 0) return;
    this.canChallenge = false;
    this.challengesLeft--;
    this.hawkEyeActive = true;
    document.getElementById('btn-challenge').style.display = 'none';
    this.showBanner('HAWK-EYE CHECK...', '#4de8ff');
    setTimeout(() => {
      this.showBanner(this.lastImpactIn ? 'IN! (TRONG SÂN)' : 'OUT! (NGOÀI SÂN)', this.lastImpactIn ? '#36f28a' : '#ff4d4d');
      setTimeout(() => { this.hawkEyeActive = false; this.prepareServe(); }, 1500);
    }, 1700);
  }

  refreshScoreboard() {
    if (this.mode === 'Training') {
      document.getElementById('score-player').textContent = this.trainHits;
      document.getElementById('score-sets').textContent = 'LUYỆN TẬP';
      document.getElementById('score-opp').textContent = this.trainAttempts;
      return;
    }
    document.getElementById('score-player').textContent = this.playerScore;
    document.getElementById('score-opp').textContent = this.oppScore;
    document.getElementById('score-sets').textContent = `SET ${this.playerSets} - ${this.oppSets}`;
    document.getElementById('srv-player').textContent = this.servingTeam < 0 ? '●' : '';
    document.getElementById('srv-opp').textContent = this.servingTeam > 0 ? '●' : '';
  }

  showBanner(msg, col) {
    const b = document.getElementById('banner-msg');
    b.textContent = msg;
    b.style.color = col;
  }

  loop(now) {
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    if (this.human && document.getElementById('hud-screen').classList.contains('active')) {
      // Player Movement + Footwork Assist
      const stick = this.getMoveStick();
      let mx = stick.x, mz = stick.y;
      if (this.isRallyActive && this.shuttleInFlight && this.shuttleLastTeam > 0 && this.footworkAssist > 0.05) {
        const sim = simulateLanding(this.shuttlePos, this.shuttleVel, this.effectiveVt);
        if (sim.pos.z < 0.1) {
          const dx = sim.pos.x - this.human.root.position.x;
          const dz = sim.pos.z - this.human.root.position.z;
          const d = Math.hypot(dx, dz);
          if (d > 0.45) {
            const ax = dx / d, az = dz / d;
            if (Math.hypot(mx, mz) < 0.05) { mx = ax * this.footworkAssist * 0.65; mz = az * this.footworkAssist * 0.65; }
            else { mx = THREE.MathUtils.lerp(mx, ax, this.footworkAssist * 0.35); mz = THREE.MathUtils.lerp(mz, az, this.footworkAssist * 0.35); }
          }
        }
      }
      if (this.waitingPlayerServe) { mx = 0; mz = 0; }
      this.human.moveInput.set(mx, 0, mz);

      // Update Aim Reticle
      const tgt = this.computePlayerTarget('Clear');
      this.aimReticle.position.set(tgt.x, 0.018, tgt.z);

      // Training feeder
      if (this.mode === 'Training' && !this.shuttleInFlight) {
        this.trainTimer -= dt;
        if (this.trainTimer <= 0) {
          this.trainTimer = 2.0;
          this.trainAttempts++;
          const fStart = new THREE.Vector3((Math.random() - 0.5) * 2.4, 1.65, 4.8);
          const fTgt = new THREE.Vector3((Math.random() - 0.5) * 3.0, 0, -3.9);
          this.launchShuttle(fStart, fTgt, 1, 'Clear', this.opp1);
          this.refreshScoreboard();
        }
      }

      // Update Athletes & Shuttle
      this.athletes.forEach(a => {
        if (!a.isHuman) this.updateAI(a, dt);
        a.update(dt, this.shuttlePos, this.shuttleInFlight, this.sound);
      });
      this.stepShuttlePhysics(dt);

      // Sync shuttle visual & shadow
      this.shuttleObj.position.copy(this.shuttlePos);
      this.shadowBlob.position.set(this.shuttlePos.x, 0.012, this.shuttlePos.z);
      const sScale = THREE.MathUtils.lerp(0.7, 1.6, Math.min(1, this.shuttlePos.y / 6));
      this.shadowBlob.scale.setScalar(sScale);

      // Update HUD bars & Timing Ring
      document.getElementById('stamina-fill').style.width = `${(this.human.stamina / this.human.attrs.maxStamina) * 100}%`;
      document.getElementById('shuttle-fill').style.width = `${this.shuttleWear}%`;
      document.getElementById('shuttle-pct').textContent = `${Math.round(this.shuttleWear)}%`;
      document.getElementById('btn-change-shuttle').style.display = (!this.isRallyActive && this.shuttleWear < 80) ? 'inline-block' : 'none';

      const ring = document.getElementById('timing-ring');
      const canHit = this.isRallyActive && this.shuttleInFlight && this.human.canReach(this.shuttlePos, 0.45) && this.shuttlePos.z < 0.25;
      ring.style.display = canHit ? 'block' : 'none';
      if (canHit) {
        const proj = this.shuttlePos.clone().project(this.camera);
        ring.style.left = `${(proj.x * 0.5 + 0.5) * window.innerWidth}px`;
        ring.style.top = `${(-proj.y * 0.5 + 0.5) * window.innerHeight}px`;
      }

      // Camera Update
      if (this.hawkEyeActive) {
        const sx = this.lastImpactPos.x >= 0 ? 1.4 : -1.4;
        const sz = this.lastImpactPos.z >= 0 ? 1.4 : -1.4;
        this.camera.position.lerp(new THREE.Vector3(this.lastImpactPos.x + sx, 0.95, this.lastImpactPos.z + sz), 6 * dt);
        this.camera.lookAt(this.lastImpactPos);
      } else if (this.camPreset === 0) {
        const tx = this.human.root.position.x * 0.25 + (this.shuttleInFlight ? this.shuttlePos.x * 0.15 : 0);
        this.camera.position.lerp(new THREE.Vector3(tx, 6.2, -10.8), 7 * dt);
        this.camera.lookAt(tx * 0.5, 0.9, 0.4);
      } else {
        const p = this.human.root.position;
        this.camera.position.lerp(new THREE.Vector3(p.x * 0.65, 3.6, p.z - 4.8), 7 * dt);
        this.camera.lookAt(p.x * 0.4, 1.25, 1.8);
      }

      if (this.shakeTimer > 0) {
        this.shakeTimer -= dt;
        this.camera.position.x += (Math.random() - 0.5) * 0.12;
        this.camera.position.y += (Math.random() - 0.5) * 0.12;
      }
    } else {
      // Gentle showcase orbit on menu
      const t = now * 0.00025;
      this.camera.position.set(Math.sin(t) * 6.5, 4.8, -9.2 + Math.cos(t) * 1.4);
      this.camera.lookAt(0, 1.1, 0);
    }

    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame(t => this.loop(t));
  }
}

window.addEventListener('DOMContentLoaded', () => new BadmintonGame());
