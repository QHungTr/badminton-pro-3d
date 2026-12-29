import * as THREE from 'three';
import { COURT, GRAVITY } from './constants.js?v=107';

// ============================================================================
// AERODYNAMIC SHUTTLECOCK & BALLISTIC SOLVER
// ============================================================================
export function stepShuttle(p, v, dt, dragC) {
  const spd = Math.hypot(v.x, v.y, v.z);
  const df = 1 / (1 + dragC * spd * dt);
  v.x *= df;
  v.y = (v.y - GRAVITY * dt) * df;
  v.z *= df;
  p.x += v.x * dt;
  p.y += v.y * dt;
  p.z += v.z * dt;
}

export function simulateLanding(startPos, startVel, vt) {
  const p = { x: startPos.x, y: startPos.y, z: startPos.z };
  const v = { x: startVel.x, y: startVel.y, z: startVel.z };
  const initSpd = Math.hypot(v.x, v.y, v.z);
  const dt = initSpd > 42 ? 0.005 : 0.014;
  const maxSteps = initSpd > 42 ? 420 : 320;
  const dragC = GRAVITY / (vt * vt);
  let t = 0;
  let netClearY = -99;
  for (let i = 0; i < maxSteps; i++) {
    const pz = p.z, py = p.y;
    stepShuttle(p, v, dt, dragC);
    t += dt;
    if ((p.z <= 0 && pz >= 0) || (p.z >= 0 && pz <= 0)) {
      const alpha = Math.abs(p.z) / (Math.abs(p.z) + Math.abs(pz) + 1e-6);
      netClearY = py + (p.y - py) * alpha;
    }
    if (p.y <= 0.025) {
      p.y = 0.025;
      return { pos: p, time: t, netClearY };
    }
  }
  return { pos: p, time: t, netClearY };
}

export function solveShotVelocity(startPos, targetPos, shotType, vt, powerMult = 1.0) {
  const dx = targetPos.x - startPos.x;
  const dz = targetPos.z - startPos.z;
  const dist = Math.max(0.45, Math.hypot(dx, dz));
  const dirX = dx / dist;
  const dirZ = dz / dist;
  const netH = COURT.getNetHeight((startPos.x + targetPos.x) * 0.5);

  if (shotType === 'JumpSmash' || shotType === 'Smash') {
    const isJS = (shotType === 'JumpSmash');
    const pNorm = THREE.MathUtils.clamp(powerMult, 0.75, 2.75);
    const baseKmh = isJS ? 256 : 228;
    const gainKmh = isJS ? 114 : 96;
    const exitKmh = THREE.MathUtils.clamp(baseKmh + Math.pow(Math.max(0, pNorm - 0.50), 1.18) * gainKmh, 220, 565);
    const speed = exitKmh / 3.6;
    let lo = -0.62, hi = 0.24;
    let bestVel = new THREE.Vector3();
    let bestInfo = null;
    for (let it = 0; it < 14; it++) {
      const sl = (lo + hi) * 0.5;
      const mag = Math.hypot(1, sl);
      bestVel.set(dirX * (speed / mag), (sl * speed) / mag, dirZ * (speed / mag));
      bestInfo = simulateLanding(startPos, bestVel, vt);
      const achieved = (bestInfo.pos.x - startPos.x) * dirX + (bestInfo.pos.z - startPos.z) * dirZ;
      if (achieved < dist) lo = sl; else hi = sl;
    }
    if (bestInfo && bestInfo.netClearY > -10 && bestInfo.netClearY < netH + 0.05) {
      let aLo = Math.atan2(bestVel.y, Math.hypot(bestVel.x, bestVel.z));
      let aHi = 0.26;
      for (let it = 0; it < 10; it++) {
        const ang = (aLo + aHi) * 0.5;
        bestVel.set(dirX * speed * Math.cos(ang), speed * Math.sin(ang), dirZ * speed * Math.cos(ang));
        const chk = simulateLanding(startPos, bestVel, vt);
        if (chk.netClearY < netH + 0.06) aLo = ang; else aHi = ang;
      }
      // CRITICAL FIX: Re-solve speed downward along the lifted net-clearing angle so the smash
      // BOTH clears the net (>= netH + 0.06) AND lands RIGHT ON TARGET without overshooting +1.7m OUT!
      let safeAng = aHi;
      for (let pass = 0; pass < 5; pass++) {
        const cA = Math.cos(safeAng), sA = Math.sin(safeAng);
        bestVel.set(dirX * speed * cA, speed * sA, dirZ * speed * cA);
        const chkUp = simulateLanding(startPos, bestVel, vt);
        const achUp = (chkUp.pos.x - startPos.x) * dirX + (chkUp.pos.z - startPos.z) * dirZ;
        if (achUp <= dist + 0.12 && chkUp.netClearY >= netH + 0.06) break;
        let sLo = 18, sHi = speed;
        let solved = chkUp;
        for (let it = 0; it < 14; it++) {
          const sMid = (sLo + sHi) * 0.5;
          bestVel.set(dirX * sMid * cA, sMid * sA, dirZ * sMid * cA);
          solved = simulateLanding(startPos, bestVel, vt);
          const achS = (solved.pos.x - startPos.x) * dirX + (solved.pos.z - startPos.z) * dirZ;
          if (achS < dist) sLo = sMid; else sHi = sMid;
        }
        if (solved.netClearY >= netH + 0.06 || solved.netClearY < -10) break;
        safeAng = Math.min(0.45, safeAng + 0.04);
      }
    }
    return bestVel;
  }

  let peakY, minS, maxS, elevSeed;
  switch (shotType) {
    case 'JumpDrop':
      // High-contact 2-beat deceptive fake-smash drop! Slices sharply downward just over net & dies near short line
      peakY = Math.max(startPos.y + 0.02, 1.61);
      elevSeed = startPos.y > 2.0 ? -5.8 : 4.0;
      minS = 5.0; maxS = 44; break;
    case 'Drop':
      // Crisp downward sliced drop from backcourt (lands tight at net in ~0.72–0.84s -> punishes players stuck deep!)
      peakY = Math.max(startPos.y + 0.04, 1.62);
      elevSeed = startPos.y > 1.9 ? -1.5 : 11.5;
      minS = 4.5; maxS = 40; break;
    case 'NetShot':
      peakY = Math.max(startPos.y + 0.05, 1.64);
      elevSeed = 36; minS = 3.5; maxS = 24; break;
    case 'ServeShort':
      peakY = 1.64; elevSeed = 22; minS = 4.5; maxS = 26; break;
    case 'JumpDrive':
      // Flat explosive mid-air intercept drive from high contact (lower minS prevents mid-court overshoot!)
      peakY = Math.max(startPos.y + 0.02, 1.70);
      elevSeed = startPos.y > 2.0 ? -2.8 : 4.5;
      minS = 12; maxS = 84 * powerMult; break;
    case 'Drive':
      peakY = Math.max(startPos.y + 0.04, 1.72);
      elevSeed = startPos.y > 1.65 ? 2.0 : 8.0;
      minS = 11; maxS = 75 * powerMult; break;
    case 'JumpClear':
      // Explosive mid-air punch clear over opponent's head (2-beat deception from identical smash arch!)
      peakY = 3.70;
      elevSeed = 21; minS = 10; maxS = 84 * powerMult; break;
    case 'AttackClear':
      // Crisp punching clear over a net-hugger (~1.25s from net to deep baseline, arcs high enough past net overhead!)
      peakY = 3.25;
      elevSeed = 28; minS = 10; maxS = 78 * powerMult; break;
    case 'ServeFlick':
      peakY = 3.55; elevSeed = 28; minS = 10; maxS = 58; break;
    case 'Lift':
      peakY = 4.35; elevSeed = 40; minS = 9; maxS = 68; break;
    case 'ServeHigh':
      peakY = 5.65; elevSeed = 46; minS = 10; maxS = 68; break;
    default:
      peakY = 5.40; elevSeed = 34; minS = 9; maxS = 76 * powerMult; break;
  }

  let elevDeg = elevSeed;
  const margin = (shotType === 'NetShot' || shotType === 'ServeShort' || shotType === 'Drop' || shotType === 'JumpDrop') ? 0.03 : 0.08;
  let lastBestVel = null;
  for (let aTry = 0; aTry < 7; aTry++) {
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
    lastBestVel = new THREE.Vector3(ux * bestS, uy * bestS, uz * bestS);
    if (bestClearY >= netH + margin || bestClearY < -10) {
      return lastBestVel;
    }
    elevDeg += (shotType === 'Drive') ? 2.5 : 4.2;
  }
  // Never fire an unsolved (minS + maxS) * 0.55 rocket (fixes rare Drive 8m overshoot!)
  return lastBestVel || new THREE.Vector3(dirX * 14, 4.5, dirZ * 14);
}
