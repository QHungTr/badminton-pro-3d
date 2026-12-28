import * as THREE from 'three';
import { COURT, SHUTTLE_RADIUS } from './constants.js?v=71';
import { getLang } from './i18n.js?v=71';

// ============================================================================
// OFFICIAL BWF 2v2 DOUBLES SERVE & POSITION MANAGER
// ============================================================================
export class DoublesServeManager {
  constructor() { this.reset(); }
  reset() {
    this.servingTeam = 'PLAYER_TEAM';
    this.slots = [
      { id: 'PLAYER',  team: 'PLAYER_TEAM', side: 'RIGHT' },
      { id: 'PARTNER', team: 'PLAYER_TEAM', side: 'LEFT' },
      { id: 'AI_1',    team: 'AI_TEAM',     side: 'RIGHT' },
      { id: 'AI_2',    team: 'AI_TEAM',     side: 'LEFT' }
    ];
  }
  onRallyEnd(winnerTeam) {
    if (winnerTeam === this.servingTeam) {
      for (const s of this.slots) {
        if (s.team === winnerTeam) s.side = (s.side === 'RIGHT') ? 'LEFT' : 'RIGHT';
      }
    } else {
      this.servingTeam = winnerTeam;
    }
  }
  getCurrentServeSetup(playerScore, oppScore) {
    const score = this.servingTeam === 'PLAYER_TEAM' ? playerScore : oppScore;
    const reqSide = (score % 2 === 0) ? 'RIGHT' : 'LEFT';
    const recvTeam = this.servingTeam === 'PLAYER_TEAM' ? 'AI_TEAM' : 'PLAYER_TEAM';
    const server = this.slots.find(s => s.team === this.servingTeam && s.side === reqSide) || this.slots[0];
    const receiver = this.slots.find(s => s.team === recvTeam && s.side === reqSide) || this.slots[2];
    return {
      server,
      receiver,
      requiredSide: reqSide,
      serveTargetBox: this.getValidServeBox(this.servingTeam, reqSide)
    };
  }
  getValidServeBox(servingTeam, side) {
    if (servingTeam === 'PLAYER_TEAM') {
      const targetPosX = (side === 'RIGHT');
      return {
        minX: targetPosX ? 0 : -COURT.HALF_W_DOUBLES,
        maxX: targetPosX ? COURT.HALF_W_DOUBLES : 0,
        minZ: COURT.SHORT_SRV_Z,
        maxZ: COURT.DOUBLES_LONG_SRV_Z
      };
    } else {
      const targetNegX = (side === 'RIGHT');
      return {
        minX: targetNegX ? -COURT.HALF_W_DOUBLES : 0,
        maxX: targetNegX ? 0 : COURT.HALF_W_DOUBLES,
        minZ: -COURT.DOUBLES_LONG_SRV_Z,
        maxZ: -COURT.SHORT_SRV_Z
      };
    }
  }
  getStartingPositions(setup) {
    const out = {};
    for (const slot of this.slots) {
      const isP = slot.team === 'PLAYER_TEAM';
      const dirZ = isP ? -1 : 1;
      const sideSign = isP ? (slot.side === 'RIGHT' ? -1 : 1) : (slot.side === 'RIGHT' ? 1 : -1);
      let x = 0, z = 0;
      if (slot.id === setup.server.id) {
        x = sideSign * 0.68; z = dirZ * 2.18;
      } else if (slot.team === setup.server.team) {
        x = -sideSign * 0.50; z = dirZ * 4.65;
      } else if (slot.id === setup.receiver.id) {
        x = sideSign * 1.45; z = dirZ * 3.00;
      } else {
        x = sideSign * 1.50; z = dirZ * 4.25;
      }
      out[slot.id] = { x, z, side: slot.side };
    }
    return out;
  }
  static checkServeLanding(pos, servingTeam, box) {
    const absZ = Math.abs(pos.z);
    const onOppSide = (servingTeam === 'PLAYER_TEAM' && pos.z > 0) || (servingTeam === 'AI_TEAM' && pos.z < 0);
    if (!onOppSide) return { isValid: false, call: 'SHORT', reason: 'LỖI GIAO CẦU KHÔNG QUA LƯỚI!' };
    const lh = COURT.LINE_HALF_W;
    if (absZ + SHUTTLE_RADIUS < COURT.SHORT_SRV_Z - lh) return { isValid: false, call: 'SHORT', reason: 'LỖI GIAO NON (SHORT FAULT)!' };
    if (absZ - SHUTTLE_RADIUS > COURT.DOUBLES_LONG_SRV_Z + lh) return { isValid: false, call: 'LONG', reason: 'OUT - QUÁ VẠCH GIAO ĐÔI (5.94m)!' };
    if (Math.abs(pos.x) - SHUTTLE_RADIUS > COURT.HALF_W_DOUBLES + lh) return { isValid: false, call: 'WIDE_SIDE', reason: 'OUT - GIAO RA BIÊN NGANG!' };
    if (pos.x + SHUTTLE_RADIUS < box.minX - lh || pos.x - SHUTTLE_RADIUS > box.maxX + lh) return { isValid: false, call: 'WRONG_BOX', reason: 'FAULT - GIAO SAI Ô CHÉO!' };
    return { isValid: true, call: 'IN', reason: '' };
  }
}

// ============================================================================
// DYNAMIC CHARGE & SWEET-SPOT SHOT POWER GAUGE
// ============================================================================
export class ShotPowerGauge {
  constructor() {
    this.isCharging = false;
    this.holdTime = 0;
    this.currentPower = 0.68;
    this.chargeSpeed = 1.55;
    this.tapThreshold = 0.15;
    this.activeShot = null;
    this.flashTimer = 0;
    this.isTouchEasy = false;
  }
  startCharge(shotType, stamina, isTouchEasy = false, immediate = false) {
    this.isCharging = true;
    this.holdTime = immediate ? 0.18 : 0;
    this.isTouchEasy = !!isTouchEasy;
    this.tapThreshold = immediate ? 0.0 : (isTouchEasy ? 0.17 : 0.12);
    this.currentPower = immediate ? 0.30 : (isTouchEasy ? 0.42 : 0.25);
    this.activeShot = shotType;
    // Controllable human-paced fill (~0.45s across sweet spot instead of instant 0.2s rocket!)
    this.chargeSpeed = isTouchEasy ? (stamina < 30 ? 1.55 : 1.35) : (stamina < 30 ? 2.15 : 1.75);
  }
  update(dt) {
    if (this.flashTimer > 0) this.flashTimer -= dt;
    if (!this.isCharging) return;
    this.holdTime += dt;
    if (this.holdTime >= this.tapThreshold) {
      // Gentle speed inside the green sweet-spot so players can release accurately on phones
      const inSweet = this.currentPower >= 0.45 && this.currentPower <= 0.86;
      const spd = inSweet ? this.chargeSpeed * 0.72 : this.chargeSpeed;
      this.currentPower = Math.min(1.0, this.currentPower + spd * dt);
    }
  }
  releaseCharge(stamina, assistLevel = 0) {
    const wasCharging = this.isCharging;
    const held = this.holdTime;
    const p = this.currentPower;
    const easy = this.isTouchEasy;
    const isMaxAssist = assistLevel > 0.80;
    const isOnAssist = assistLevel > 0.05;
    this.isCharging = false;
    this.holdTime = 0;

    // ASSIST MAX: locks every contact to clean Max Sweet-Spot power & zero whiff/out risk!
    if (isMaxAssist) {
      this.flashTimer = 0.16;
      return { powerRatio: Math.max(0.82, Math.min(0.90, p || 0.84)), zone: 'SWEET_SPOT', speedMultiplier: 1.21, depthScale: 1.0, errorMargin: 0.0, isQuickTap: held < this.tapThreshold, assisted: 'MAX' };
    }

    // Quick tap (<150-170ms): ALWAYS crisp Sweet-Spot power (never punished as WEAK on mobile!)
    if (!wasCharging || held < this.tapThreshold) {
      this.flashTimer = 0.12;
      return { powerRatio: isOnAssist ? 0.74 : 0.68, zone: 'SWEET_SPOT', speedMultiplier: isOnAssist ? 1.12 : 1.04, depthScale: 1.0, errorMargin: 0.0, isQuickTap: true, assisted: isOnAssist ? 'ON' : null };
    }
    const sweetMax = (easy || isOnAssist) ? 0.94 : (stamina > 50 ? 0.88 : 0.78);
    if (p < (isOnAssist ? 0.24 : 0.35)) {
      return { powerRatio: p, zone: 'WEAK', speedMultiplier: 0.84 + p * 0.35, depthScale: 0.86, errorMargin: (easy || isOnAssist) ? 0.06 : 0.18, isQuickTap: false };
    } else if (p <= sweetMax) {
      this.flashTimer = 0.14;
      const bonus = isOnAssist ? 0.06 : 0.0;
      return { powerRatio: Math.max(p, isOnAssist ? 0.72 : p), zone: 'SWEET_SPOT', speedMultiplier: 1.02 + (p - 0.35) * 0.32 + bonus, depthScale: 1.0, errorMargin: 0.0, isQuickTap: false };
    } else {
      const outRisk = Math.random() < (isOnAssist ? 0.05 : (easy ? 0.12 : (stamina < 30 ? 0.42 : 0.22)));
      return { powerRatio: p, zone: 'OVERPOWER', speedMultiplier: 1.22, depthScale: 1.06, errorMargin: outRisk ? 0.38 : 0.06, isQuickTap: false };
    }
  }
  cancel() { this.isCharging = false; this.holdTime = 0; }
}

// ============================================================================
// 3D TV-BROADCAST BWF HAWK-EYE CHALLENGE SYSTEM (Pure Straight Top-Down View!)
// ============================================================================
export class HawkEyeSystem {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this.isPlaying = false;
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.progress = 0;
    this.duration = 2.6;
    this.curve = null;
    this.mockShuttle = null;
    this.impactMark = null;
    this.data = null;
    this.onFinish = null;
    this.phase3Started = false;
    this.savedCamUp = new THREE.Vector3(0, 1, 0);
  }
  _addCrispLine(x, z, w, l, colorHex = 0xffffff, y = 0.012) {
    const geo = new THREE.PlaneGeometry(w, l);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color: colorHex, depthWrite: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    this.group.add(mesh);
    return mesh;
  }
  start(data, athletes, onFinish) {
    if (this.isPlaying) return;
    this.clear();
    this.isPlaying = true;
    this.progress = 0;
    this.data = data;
    this.onFinish = onFinish;
    this.phase3Started = false;
    this.savedCamUp.copy(this.camera.up);
    this.hiddenAthletes = athletes;
    athletes.forEach(a => { a.root.visible = false; });

    const lp = data.landingPos.clone();

    // 1. Clean high-contrast BWF Hawk-Eye dark-teal broadcast surface + razor-sharp 42mm white 3D lines!
    // (Eliminates blurry texture pixels & removes the distracting big red ground circle completely!)
    const floorGeo = new THREE.PlaneGeometry(10.0, 18.0);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshBasicMaterial({ color: 0x0b2d26 });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.set(0, 0.008, 0);
    this.group.add(floor);

    const lw = COURT.LINE_WIDTH; // 0.042m exact match to court_albedo.png
    const hw = COURT.HALF_W_DOUBLES;
    const hws = COURT.HALF_W_SINGLES;
    const hl = COURT.HALF_L;
    const activeW = data.isDoubles ? hw : hws;
    // Highlight the active boundary lines crisp pure white, inactive slightly dimmer!
    this._addCrispLine(0, -hl, hw * 2 + lw, lw, 0xffffff, 0.012);
    this._addCrispLine(0,  hl, hw * 2 + lw, lw, 0xffffff, 0.012);
    this._addCrispLine(-hw, 0, lw, hl * 2 + lw, data.isDoubles ? 0xffffff : 0x7aa8a0, 0.0115);
    this._addCrispLine( hw, 0, lw, hl * 2 + lw, data.isDoubles ? 0xffffff : 0x7aa8a0, 0.0115);
    this._addCrispLine(-hws, 0, lw, hl * 2 + lw, data.isDoubles ? 0x7aa8a0 : 0xffffff, 0.012);
    this._addCrispLine( hws, 0, lw, hl * 2 + lw, data.isDoubles ? 0x7aa8a0 : 0xffffff, 0.012);
    this._addCrispLine(0, -COURT.DOUBLES_LONG_SRV_Z, hw * 2 + lw, lw, data.isServe && data.isDoubles ? 0x35f5c6 : 0xffffff, 0.012);
    this._addCrispLine(0,  COURT.DOUBLES_LONG_SRV_Z, hw * 2 + lw, lw, data.isServe && data.isDoubles ? 0x35f5c6 : 0xffffff, 0.012);
    this._addCrispLine(0, -COURT.SHORT_SRV_Z, hw * 2 + lw, lw, 0xffffff, 0.012);
    this._addCrispLine(0,  COURT.SHORT_SRV_Z, hw * 2 + lw, lw, 0xffffff, 0.012);
    this._addCrispLine(0, -(hl + COURT.SHORT_SRV_Z) * 0.5, lw, hl - COURT.SHORT_SRV_Z, 0xffffff, 0.012);
    this._addCrispLine(0,  (hl + COURT.SHORT_SRV_Z) * 0.5, lw, hl - COURT.SHORT_SRV_Z, 0xffffff, 0.012);
    // Faint court-side tint outside active boundary so IN vs OUT side is unmistakably clear!
    if (Math.abs(lp.x) > activeW - 0.5 || Math.abs(lp.z) > hl - 0.5) {
      const tintGeo = new THREE.PlaneGeometry(activeW * 2, hl * 2);
      tintGeo.rotateX(-Math.PI / 2);
      const tintMat = new THREE.MeshBasicMaterial({ color: 0x0f5c48, transparent: true, opacity: 0.45, depthWrite: false });
      const tint = new THREE.Mesh(tintGeo, tintMat);
      tint.position.set(0, 0.0095, 0);
      this.group.add(tint);
    }

    // 2. Smooth glowing cyan flight arc
    const rawPts = (data.trajectory && data.trajectory.length >= 2) ? data.trajectory : [];
    const pts = [];
    for (let i = 0; i < rawPts.length; i++) {
      const p = rawPts[i];
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) continue;
      if (pts.length === 0 || pts[pts.length - 1].distanceTo(p) > 0.04) pts.push(p.clone());
    }
    if (pts.length < 2) {
      pts.length = 0;
      const startZ = lp.z >= 0 ? Math.max(-2.5, lp.z - 4.2) : Math.min(2.5, lp.z + 4.2);
      pts.push(
        new THREE.Vector3(lp.x * 0.65, 2.35, startZ),
        new THREE.Vector3(lp.x * 0.88, 1.35, (startZ + lp.z) * 0.5),
        lp.clone()
      );
    } else if (pts[pts.length - 1].distanceTo(lp) > 0.04) {
      pts.push(lp.clone());
    }
    this.curve = new THREE.CatmullRomCurve3(pts);

    const tubeGeo = new THREE.TubeGeometry(this.curve, 52, 0.011, 8, false);
    const tubeMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.72 });
    this.tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
    this.group.add(this.tubeMesh);

    this.mockShuttle = new THREE.Mesh(
      new THREE.SphereGeometry(SHUTTLE_RADIUS, 18, 18),
      new THREE.MeshBasicMaterial({ color: 0xffe600 })
    );
    this.group.add(this.mockShuttle);

    // 3. EXACT cork footprint disc (radius = exact 23mm!) with ultra-crisp edge (NO giant red pulsing halo!)
    const markGeo = new THREE.CircleGeometry(SHUTTLE_RADIUS, 40);
    markGeo.rotateX(-Math.PI / 2);
    this.impactMark = new THREE.Mesh(
      markGeo,
      new THREE.MeshBasicMaterial({ color: data.isIn ? 0x00ff66 : 0xff3b30, transparent: true, opacity: 0.96, depthWrite: false })
    );
    this.impactMark.position.set(lp.x, 0.015, lp.z);
    this.impactMark.visible = false;
    this.group.add(this.impactMark);

    const rimGeo = new THREE.RingGeometry(SHUTTLE_RADIUS * 0.96, SHUTTLE_RADIUS + 0.0022, 40);
    rimGeo.rotateX(-Math.PI / 2);
    this.impactRim = new THREE.Mesh(
      rimGeo,
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, depthWrite: false })
    );
    this.impactRim.position.set(lp.x, 0.016, lp.z);
    this.impactRim.visible = false;
    this.group.add(this.impactRim);

    // 4. Precision hairline outer-edge indicator & caliper bar (pure BWF TV graphic!)
    this.caliperLine = null;
    if (data.axis === 'SIDE' || data.axis === 'BACK' || data.axis === 'SHORT' || data.axis === 'CENTER') {
      const lo = data.lineOuter;
      const isX = (data.axis === 'SIDE' || data.axis === 'CENTER');
      const outerHighlight = isX
        ? this._addCrispLine(lo, lp.z, 0.003, 0.42, data.isIn ? 0x00ff66 : 0xffd65a, 0.0165)
        : this._addCrispLine(lp.x, lo, 0.42, 0.003, data.isIn ? 0x00ff66 : 0xffd65a, 0.0165);
      outerHighlight.visible = false;
      this.caliperLine = outerHighlight;
    }
  }
  update(dt) {
    if (!this.isPlaying || !this.curve) return;
    const stepDt = Math.min(0.05, Math.max(0.001, dt));
    this.progress = Math.min(1, this.progress + stepDt / this.duration);
    const lp = this.data.landingPos;
    const isPortrait = this.camera.aspect < 0.95;

    if (this.progress < 0.36) {
      // Phase 1: Quick high rear-angle trace showing shuttle dropping straight onto the line
      const t = this.progress / 0.36;
      const p = this.curve.getPointAt(t);
      this.mockShuttle.position.copy(p);
      this.mockShuttle.visible = true;
      this.impactMark.visible = false;
      if (this.impactRim) this.impactRim.visible = false;
      if (this.caliperLine) this.caliperLine.visible = false;
      const camGoal = new THREE.Vector3(p.x * 0.85, Math.max(2.6, p.y + 1.85), p.z + (p.z >= 0 ? -2.2 : 2.2));
      this.camera.position.lerp(camGoal, Math.min(1, 9 * stepDt));
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, isPortrait ? 48 : 38, Math.min(1, 7 * stepDt));
      this.camera.up.set(0, 1, 0);
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(p);
    } else {
      // Phase 2: PURE BWF STRAIGHT TOP-DOWN 90° OVERHEAD CAMERA (zero side tilt, near-orthographic FOV 24°!)
      this.mockShuttle.visible = false;
      if (this.tubeMesh) this.tubeMesh.visible = false; // clean unobstructed top-down view of cork vs white line!
      this.impactMark.visible = true;
      if (this.impactRim) this.impactRim.visible = true;
      if (this.caliperLine) this.caliperLine.visible = true;
      const topY = isPortrait ? 1.55 : 0.98;
      // Micro -0.002 Z offset prevents gimbal flip while keeping camera 99.9% straight overhead (net = top of frame!)
      const topCam = new THREE.Vector3(lp.x, topY, lp.z - 0.002);
      const tZoom = (this.progress - 0.36) / 0.64;
      const lerpAlpha = Math.min(1, (0.20 + tZoom * 0.55) * 60 * stepDt);
      this.camera.position.lerp(topCam, lerpAlpha);
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, isPortrait ? 34 : 24, Math.min(1, 8 * stepDt));
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(lp.x, 0, lp.z);
    }
    if (this.progress >= 1 && !this.phase3Started) {
      this.phase3Started = true;
      const b = document.getElementById('hawkeye-banner');
      const v = document.getElementById('he-verdict');
      const m = document.getElementById('he-mm');
      const en = getLang() === 'en';
      if (b && v && m) {
        v.textContent = this.data.isIn ? 'IN' : 'OUT';
        v.className = 'he-verdict ' + (this.data.isIn ? 'in' : 'out');
        const mm = (this.data.distanceToLineMM || 0).toFixed(1);
        if (this.data.isIn) {
          m.textContent = this.data.touchesLine
            ? (en ? `ON THE LINE • IN BY ${mm} MM` : `CHẠM VẠCH • TRONG SÂN (+${mm} MM)`)
            : (en ? `IN COURT • ${mm} MM INSIDE` : `TRONG SÂN • CÁCH VẠCH ${mm} MM`);
        } else {
          m.textContent = en ? `OUT • ${mm} MM BEYOND LINE` : `NGOÀI SÂN • LỆCH ${mm} MM`;
        }
        b.style.display = 'block';
      }
      setTimeout(() => {
        if (b) b.style.display = 'none';
        this.clear();
        this.camera.up.copy(this.savedCamUp);
        if (this.hiddenAthletes) this.hiddenAthletes.forEach(a => { a.root.visible = true; });
        this.isPlaying = false;
        if (this.onFinish) this.onFinish();
      }, 1900);
    }
  }
  clear() {
    while (this.group.children.length > 0) {
      const c = this.group.children[0];
      if (c.geometry) c.geometry.dispose();
      if (c.material) c.material.dispose();
      this.group.remove(c);
    }
    this.tubeMesh = null;
    this.impactMark = null;
    this.impactRim = null;
    this.caliperLine = null;
    this.mockShuttle = null;
  }
}
