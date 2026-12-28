import * as THREE from 'three';
import { COURT, SHUTTLE_RADIUS } from './constants.js?v=56';
import { getLang } from './i18n.js?v=56';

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
    if (absZ + SHUTTLE_RADIUS < COURT.SHORT_SRV_Z) return { isValid: false, call: 'SHORT', reason: 'LỖI GIAO NON (SHORT FAULT)!' };
    if (absZ - SHUTTLE_RADIUS > COURT.DOUBLES_LONG_SRV_Z) return { isValid: false, call: 'LONG', reason: 'OUT - QUÁ VẠCH GIAO ĐÔI (5.94m)!' };
    if (Math.abs(pos.x) - SHUTTLE_RADIUS > COURT.HALF_W_DOUBLES) return { isValid: false, call: 'WIDE_SIDE', reason: 'OUT - GIAO RA BIÊN NGANG!' };
    if (pos.x + SHUTTLE_RADIUS < box.minX || pos.x - SHUTTLE_RADIUS > box.maxX) return { isValid: false, call: 'WRONG_BOX', reason: 'FAULT - GIAO SAI Ô CHÉO!' };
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
  startCharge(shotType, stamina, isTouchEasy = false) {
    this.isCharging = true;
    this.holdTime = 0;
    this.isTouchEasy = !!isTouchEasy;
    this.tapThreshold = isTouchEasy ? 0.17 : 0.12;
    this.currentPower = isTouchEasy ? 0.42 : 0.25;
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
  releaseCharge(stamina) {
    const wasCharging = this.isCharging;
    const held = this.holdTime;
    const p = this.currentPower;
    const easy = this.isTouchEasy;
    this.isCharging = false;
    this.holdTime = 0;
    // Quick tap (<150-170ms): ALWAYS crisp Sweet-Spot power (never punished as WEAK on mobile!)
    if (!wasCharging || held < this.tapThreshold) {
      this.flashTimer = 0.12;
      return { powerRatio: 0.68, zone: 'SWEET_SPOT', speedMultiplier: 1.04, depthScale: 1.0, errorMargin: 0.0, isQuickTap: true };
    }
    const sweetMax = easy ? 0.94 : (stamina > 50 ? 0.88 : 0.78);
    if (p < 0.35) {
      return { powerRatio: p, zone: 'WEAK', speedMultiplier: 0.84 + p * 0.35, depthScale: 0.86, errorMargin: easy ? 0.08 : 0.18, isQuickTap: false };
    } else if (p <= sweetMax) {
      this.flashTimer = 0.14;
      return { powerRatio: p, zone: 'SWEET_SPOT', speedMultiplier: 1.02 + (p - 0.35) * 0.32, depthScale: 1.0, errorMargin: 0.0, isQuickTap: false };
    } else {
      const outRisk = Math.random() < (easy ? 0.12 : (stamina < 30 ? 0.42 : 0.22));
      return { powerRatio: p, zone: 'OVERPOWER', speedMultiplier: 1.22, depthScale: 1.06, errorMargin: outRisk ? 0.38 : 0.06, isQuickTap: false };
    }
  }
  cancel() { this.isCharging = false; this.holdTime = 0; }
}

// ============================================================================
// 3D TV-BROADCAST HAWK-EYE CHALLENGE SYSTEM
// ============================================================================
export class HawkEyeSystem {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this.isPlaying = false;
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.progress = 0;
    this.duration = 3.2;
    this.curve = null;
    this.mockShuttle = null;
    this.impactMark = null;
    this.data = null;
    this.onFinish = null;
    this.phase3Started = false;
  }
  start(data, athletes, onFinish) {
    if (this.isPlaying) return;
    this.clear();
    this.isPlaying = true;
    this.progress = 0;
    this.data = data;
    this.onFinish = onFinish;
    this.phase3Started = false;
    this.hiddenAthletes = athletes;
    athletes.forEach(a => { a.root.visible = false; });

    const rawPts = (data.trajectory && data.trajectory.length >= 2) ? data.trajectory : [];
    const pts = [];
    for (let i = 0; i < rawPts.length; i++) {
      const p = rawPts[i];
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z)) continue;
      if (pts.length === 0 || pts[pts.length - 1].distanceTo(p) > 0.04) pts.push(p.clone());
    }
    const lp = data.landingPos.clone();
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

    const tubeGeo = new THREE.TubeGeometry(this.curve, 52, 0.016, 8, false);
    const tubeMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.82 });
    this.group.add(new THREE.Mesh(tubeGeo, tubeMat));

    this.mockShuttle = new THREE.Mesh(
      new THREE.SphereGeometry(SHUTTLE_RADIUS * 1.15, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xffe600 })
    );
    this.group.add(this.mockShuttle);

    const markGeo = new THREE.CircleGeometry(SHUTTLE_RADIUS * 1.15, 32);
    markGeo.rotateX(-Math.PI / 2);
    this.impactMark = new THREE.Mesh(
      markGeo,
      new THREE.MeshBasicMaterial({ color: data.isIn ? 0x00ff66 : 0xff2222, transparent: true, opacity: 0.96 })
    );
    this.impactMark.position.set(lp.x, 0.016, lp.z);
    this.impactMark.visible = false;
    this.group.add(this.impactMark);

    const pulseGeo = new THREE.RingGeometry(SHUTTLE_RADIUS * 1.4, SHUTTLE_RADIUS * 2.1, 32);
    pulseGeo.rotateX(-Math.PI / 2);
    this.pulseRing = new THREE.Mesh(
      pulseGeo,
      new THREE.MeshBasicMaterial({ color: data.isIn ? 0x00ff66 : 0xff3b30, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    );
    this.pulseRing.position.set(lp.x, 0.018, lp.z);
    this.pulseRing.visible = false;
    this.group.add(this.pulseRing);
  }
  update(dt) {
    if (!this.isPlaying || !this.curve) return;
    const stepDt = Math.min(0.05, Math.max(0.001, dt));
    this.progress = Math.min(1, this.progress + stepDt / this.duration);
    const lp = this.data.landingPos;
    const isPortrait = this.camera.aspect < 0.95;
    if (this.progress < 0.52) {
      const t = this.progress / 0.52;
      const p = this.curve.getPointAt(t);
      this.mockShuttle.position.copy(p);
      this.mockShuttle.visible = true;
      this.impactMark.visible = false;
      if (this.pulseRing) this.pulseRing.visible = false;
      const sideOff = isPortrait ? 0.95 : 0.72;
      const camX = p.x + (p.x >= 0 ? sideOff : -sideOff);
      const camGoal = new THREE.Vector3(camX, Math.max(0.38, p.y + 0.42), p.z + (p.z >= 0 ? -1.05 : 1.05));
      this.camera.position.lerp(camGoal, Math.min(1, 9 * stepDt));
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, isPortrait ? 52 : 42, Math.min(1, 7 * stepDt));
      this.camera.updateProjectionMatrix();
      this.camera.lookAt(p);
    } else {
      this.mockShuttle.visible = false;
      this.impactMark.visible = true;
      const tZoom = (this.progress - 0.52) / 0.48;
      if (this.pulseRing) {
        this.pulseRing.visible = true;
        const sc = 1.0 + Math.sin(tZoom * Math.PI * 4) * 0.25 + tZoom * 0.6;
        this.pulseRing.scale.setScalar(sc);
        this.pulseRing.material.opacity = Math.max(0.15, 0.9 * (1 - tZoom * 0.65));
      }
      const topY = isPortrait ? 1.15 : 0.62;
      const topCam = new THREE.Vector3(lp.x, topY, lp.z + 0.02);
      this.camera.position.lerp(topCam, Math.min(1, (0.14 + tZoom * 0.28) * 60 * stepDt));
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, isPortrait ? 46 : 36, Math.min(1, 7 * stepDt));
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
        m.textContent = en
          ? (this.data.isIn ? `IN COURT • ${mm} MM FROM LINE` : `OUT • ${mm} MM WIDE/LONG`)
          : (this.data.isIn ? `TRONG SÂN • CÁCH VẠCH ${mm} MM` : `NGOÀI SÂN • LỆCH VẠCH ${mm} MM`);
        b.style.display = 'block';
      }
      setTimeout(() => {
        if (b) b.style.display = 'none';
        this.clear();
        if (this.hiddenAthletes) this.hiddenAthletes.forEach(a => { a.root.visible = true; });
        this.isPlaying = false;
        if (this.onFinish) this.onFinish();
      }, 1750);
    }
  }
  clear() {
    while (this.group.children.length > 0) {
      const c = this.group.children[0];
      if (c.geometry) c.geometry.dispose();
      if (c.material) c.material.dispose();
      this.group.remove(c);
    }
  }
}
