import * as THREE from 'three';

// ============================================================================
// CAMERA-FACING BILLBOARD SHUTTLE TRAIL + FEATHER BURST + BLOB SHADOWS
// ============================================================================
export function createSoftBlobShadow(radius = 0.42) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,0.48)');
  g.addColorStop(0.65, 'rgba(0,0,0,0.18)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
  const m = new THREE.Mesh(geo, mat);
  m.position.y = 0.006;
  return m;
}

export class FeatherBurstFX {
  constructor(scene) {
    this.scene = scene;
    this.geo = new THREE.PlaneGeometry(0.022, 0.072);
    this.sharedMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide, transparent: true, opacity: 0.92 });
    // Pre-allocated zero-GC pool (eliminates mobile shader/material churn lag during long matches!)
    this.maxFeathers = 24;
    this.feathers = [];
    this.cursor = 0;
    for (let i = 0; i < this.maxFeathers; i++) {
      const mesh = new THREE.Mesh(this.geo, this.sharedMat);
      mesh.visible = false;
      scene.add(mesh);
      this.feathers.push({
        mesh,
        active: false,
        vel: new THREE.Vector3(),
        spin: new THREE.Vector3(),
        age: 0, life: 2.0, phase: 0
      });
    }
  }
  spawn(pos, dir, count = 3) {
    const n = Math.min(count, 6);
    for (let i = 0; i < n; i++) {
      const f = this.feathers[this.cursor];
      this.cursor = (this.cursor + 1) % this.maxFeathers;
      f.active = true;
      f.mesh.visible = true;
      f.mesh.scale.setScalar(1);
      f.mesh.position.copy(pos);
      f.mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      const speed = 1.6 + Math.random() * 2.1;
      f.vel.set(
        dir.x * 0.15 + (Math.random() - 0.5) * speed,
        0.6 + Math.random() * 1.4,
        dir.z * 0.15 + (Math.random() - 0.5) * speed
      );
      f.spin.set((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9);
      f.age = 0;
      f.life = 1.8 + Math.random() * 0.9;
      f.phase = Math.random() * 6.28;
    }
  }
  update(rawDt) {
    for (let i = 0; i < this.maxFeathers; i++) {
      const f = this.feathers[i];
      if (!f.active) continue;
      f.age += rawDt;
      if (f.age >= f.life) {
        f.active = false;
        f.mesh.visible = false;
        continue;
      }
      if (f.mesh.position.y > 0.018) {
        f.vel.multiplyScalar(Math.max(0, 1 - 4.2 * rawDt));
        f.vel.y -= 1.35 * rawDt;
        f.vel.x += Math.sin(f.age * 7 + f.phase) * 0.65 * rawDt;
        f.mesh.position.addScaledVector(f.vel, rawDt);
        if (f.mesh.position.y < 0.018) f.mesh.position.y = 0.018;
        f.mesh.rotation.x += f.spin.x * rawDt;
        f.mesh.rotation.y += f.spin.y * rawDt;
        f.mesh.rotation.z += f.spin.z * rawDt;
      }
      if (f.age > f.life - 0.6) {
        f.mesh.scale.setScalar(Math.max(0.05, (f.life - f.age) / 0.6));
      }
    }
  }
}

export class SmashShockwaveEffect {
  constructor(scene) {
    this.scene = scene;
    this.waves = [];
  }
  spawn() {}
  update() {}
}

export class ShuttleTrailRenderer {
  constructor(scene) {
    this.maxBuf = 24;
    this.maxPoints = 0;
    this.baseWidth = 0.028;
    // Zero-GC pre-allocated ring buffer (eliminates 60 Vector3 clones/sec on mobile!)
    this.ring = Array.from({ length: this.maxBuf }, () => new THREE.Vector3());
    this.head = 0;
    this.count = 0;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(this.maxBuf * 6 * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.material = new THREE.MeshBasicMaterial({
      color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.34, depthWrite: false
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.geometry.setDrawRange(0, 0);
    scene.add(this.mesh);
    this._dir = new THREE.Vector3();
    this._toCam = new THREE.Vector3();
    this._side = new THREE.Vector3();
    this._cL = new THREE.Vector3(); this._cR = new THREE.Vector3();
    this._nL = new THREE.Vector3(); this._nR = new THREE.Vector3();
  }
  setShotStyle(shotType) {
    this.material.color.setHex(0xffffff);
    if (shotType === 'JumpSmash' || shotType === 'Smash') {
      this.material.opacity = shotType === 'JumpSmash' ? 0.44 : 0.34;
      this.baseWidth = shotType === 'JumpSmash' ? 0.042 : 0.034;
      this.maxPoints = shotType === 'JumpSmash' ? 20 : 16;
    } else if (shotType === 'Drive' || shotType === 'AttackClear') {
      this.material.opacity = 0.22;
      this.baseWidth = 0.024;
      this.maxPoints = 12;
    } else if (shotType === 'Clear' || shotType === 'Lift' || shotType === 'ServeHigh' || shotType === 'ServeFlick') {
      this.material.opacity = 0.14;
      this.baseWidth = 0.018;
      this.maxPoints = 9;
    } else {
      this.material.opacity = 0.0;
      this.baseWidth = 0.0;
      this.maxPoints = 0;
    }
  }
  update(shuttlePos, cameraPos, isMoving) {
    if (!isMoving || this.maxPoints < 2) { this.clear(); return; }
    this.head = (this.head + this.maxBuf - 1) % this.maxBuf;
    this.ring[this.head].copy(shuttlePos);
    const cap = Math.min(this.maxPoints, this.maxBuf);
    this.count = Math.min(this.count + 1, cap);
    const n = this.count;
    if (n < 2) { this.mesh.geometry.setDrawRange(0, 0); return; }
    const posAttr = this.mesh.geometry.attributes.position;
    const arr = posAttr.array;
    let vi = 0;
    const segs = n - 1;
    for (let i = 0; i < segs; i++) {
      const curr = this.ring[(this.head + i) % this.maxBuf];
      const next = this.ring[(this.head + i + 1) % this.maxBuf];
      this._dir.subVectors(next, curr).normalize();
      this._toCam.subVectors(cameraPos, curr).normalize();
      this._side.crossVectors(this._dir, this._toCam).normalize();
      if (this._side.lengthSq() < 0.01) this._side.set(1, 0, 0);
      const wC = this.baseWidth * Math.pow(1 - i / n, 1.75);
      const wN = this.baseWidth * Math.pow(1 - (i + 1) / n, 1.75);
      this._cL.copy(curr).addScaledVector(this._side, wC);
      this._cR.copy(curr).addScaledVector(this._side, -wC);
      this._nL.copy(next).addScaledVector(this._side, wN);
      this._nR.copy(next).addScaledVector(this._side, -wN);
      arr[vi++] = this._cL.x; arr[vi++] = this._cL.y; arr[vi++] = this._cL.z;
      arr[vi++] = this._cR.x; arr[vi++] = this._cR.y; arr[vi++] = this._cR.z;
      arr[vi++] = this._nL.x; arr[vi++] = this._nL.y; arr[vi++] = this._nL.z;
      arr[vi++] = this._cR.x; arr[vi++] = this._cR.y; arr[vi++] = this._cR.z;
      arr[vi++] = this._nR.x; arr[vi++] = this._nR.y; arr[vi++] = this._nR.z;
      arr[vi++] = this._nL.x; arr[vi++] = this._nL.y; arr[vi++] = this._nL.z;
    }
    posAttr.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, vi / 3);
  }
  clear() {
    this.count = 0;
    this.mesh.geometry.setDrawRange(0, 0);
  }
}

// ============================================================================
// REALISTIC DESTRUCTIBLE 16-FEATHER GOOSE SHUTTLECOCK BUILDER & WEAR UPDATER
// Lets individual feathers bend outward, fray shorter, scuff warm grey, AND
// physically snap off / leave gaps in the skirt as wear drops from 100% → 10%!
// ============================================================================
export function attachDestructibleFeathers(shuttleGroup, shuttleInner) {
  // Hide baked static feather/quill primitives while keeping cork + red/gold collar bands!
  shuttleInner.traverse(o => {
    if (!o.isMesh) return;
    const mn = ((o.name || '') + ' ' + (o.material?.name || '')).toLowerCase();
    if (mn.includes('feather') || mn.includes('quill')) o.visible = false;
  });

  const skirt = new THREE.Group();
  skirt.name = 'DestructibleFeatherSkirt';
  const s = 1.68; // matches shuttleInner scale

  const quillMat = new THREE.MeshStandardMaterial({ color: 0xf4f1e6, roughness: 0.45, metalness: 0.0 });
  const featherMat = new THREE.MeshStandardMaterial({
    color: 0xfbfdff,
    roughness: 0.72,
    metalness: 0.0,
    emissive: 0x94a3b8,
    emissiveIntensity: 0.34,
    side: THREE.DoubleSide
  });

  // Two thin cotton stitch rings tying the 16 quills (matches ProShuttlecock.glb proportions)
  [[-0.014 * s, 0.0168 * s], [-0.025 * s, 0.0205 * s]].forEach(([rz, rr]) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.00095 * s, 6, 20), quillMat);
    ring.position.z = rz;
    skirt.add(ring);
  });

  // Tapered curved goose feather blade geometry pointing along -Z from its quill socket
  const bladeGeo = new THREE.BufferGeometry();
  const verts = new Float32Array([
    -0.0032 * s, 0.000, -0.020 * s,
     0.0040 * s, 0.001, -0.020 * s,
     0.0080 * s, 0.002, -0.052 * s,
    -0.0056 * s, 0.001, -0.052 * s,
     0.0062 * s, 0.002, -0.070 * s,
    -0.0040 * s, 0.001, -0.070 * s
  ]);
  bladeGeo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  bladeGeo.setIndex([0, 1, 2, 0, 2, 3, 3, 2, 4, 3, 4, 5]);
  bladeGeo.computeVertexNormals();

  const quillGeo = new THREE.CylinderGeometry(0.00085 * s, 0.0011 * s, 0.068 * s, 5);
  quillGeo.rotateX(Math.PI / 2);
  quillGeo.translate(0, 0, -0.034 * s);

  // Deterministic pseudo-random break order so adjacent gaps look ragged & organic!
  const breakOrder = [3, 11, 7, 14, 1, 9, 4, 12, 6, 15, 2, 10, 0, 8, 5, 13];
  const feathers = [];
  const nF = 16;
  for (let i = 0; i < nF; i++) {
    const ang = (Math.PI * 2 * i) / nF;
    const pivot = new THREE.Group();
    pivot.position.set(Math.cos(ang) * 0.0115 * s, Math.sin(ang) * 0.0115 * s, 0.0);
    // Outward cone splay ~17.5 deg around tangent axis
    const baseOut = 0.305;
    const holder = new THREE.Group();
    holder.rotation.z = ang - Math.PI / 2;
    const fNode = new THREE.Group();
    fNode.rotation.x = baseOut;

    const qMesh = new THREE.Mesh(quillGeo, quillMat);
    const bMesh = new THREE.Mesh(bladeGeo, featherMat);
    fNode.add(qMesh, bMesh);
    holder.add(fNode);
    pivot.add(holder);
    skirt.add(pivot);

    feathers.push({
      fNode,
      bMesh,
      qMesh,
      baseOut,
      breakRank: breakOrder.indexOf(i),
      splayDir: (i % 2 === 0 ? 1 : -1) * (0.65 + ((i * 7) % 5) * 0.14),
      twistSeed: ((i * 13) % 7) - 3
    });
  }

  shuttleGroup.add(skirt);
  return { skirt, feathers, featherMat, quillMat, lastWear: -1 };
}

export function applyShuttleFeatherWear(ctrl, wearPct) {
  if (!ctrl) return;
  const w = THREE.MathUtils.clamp(wearPct, 0, 100);
  if (Math.abs(w - ctrl.lastWear) < 0.4) return;
  ctrl.lastWear = w;
  const dmg = 1.0 - w / 100; // 0 = brand new, 0.90 = wrecked

  // Tint pearl white feathers slightly warm/scuffed grey as shuttle ages
  ctrl.featherMat.color.setHex(0xfbfdff).lerp(new THREE.Color(0xd2d6dc), dmg * 0.85);
  ctrl.featherMat.emissiveIntensity = THREE.MathUtils.lerp(0.36, 0.18, dmg);

  // Realistic progressive feather loss:
  //  100%..88% -> 0 missing (pristine!)
  //   87%..65% -> 1..2 feathers bent/missing
  //   64%..40% -> 3..5 feathers missing & noticeably splayed
  //   39%..10% -> 6..9 feathers missing, frayed stubs & wide erratic skirt flare!
  const missingCount = w >= 88 ? 0 : Math.min(9, Math.floor(((88 - w) / 78) * 9.5));

  for (let i = 0; i < ctrl.feathers.length; i++) {
    const f = ctrl.feathers[i];
    if (f.breakRank < missingCount) {
      // Snapped feather: blade gone, short jagged quill stub left sticking out!
      f.bMesh.visible = false;
      f.qMesh.scale.set(1, 1, 0.24 + (f.breakRank % 3) * 0.08);
      f.fNode.rotation.x = f.baseOut + 0.22 * f.splayDir;
      f.fNode.rotation.y = f.twistSeed * 0.08;
    } else {
      f.bMesh.visible = true;
      f.qMesh.scale.set(1, 1, 1);
      // Damaged surviving feathers flare & fray asymmetrically (real BWF worn shuttle!)
      const localDmg = THREE.MathUtils.clamp((dmg - 0.10) / 0.90, 0, 1);
      const fray = (f.breakRank < missingCount + 3) ? localDmg * 0.36 : localDmg * 0.14;
      f.bMesh.scale.set(1 - fray * 0.22, 1, 1 - fray * 0.45);
      f.fNode.rotation.x = f.baseOut + localDmg * 0.26 * (f.breakRank < missingCount + 3 ? 1.5 : 0.7) * Math.max(0.25, f.splayDir);
      f.fNode.rotation.y = localDmg * f.twistSeed * 0.09;
    }
  }
}
