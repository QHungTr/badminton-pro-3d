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
    this.feathers = [];
  }
  spawn(pos, dir, count = 3) {
    for (let i = 0; i < count; i++) {
      if (this.feathers.length > 48) {
        const old = this.feathers.shift();
        this.scene.remove(old.mesh);
        old.mat.dispose();
      }
      const mat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide, transparent: true, opacity: 0.95 });
      const mesh = new THREE.Mesh(this.geo, mat);
      mesh.position.copy(pos);
      mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      this.scene.add(mesh);
      const speed = 1.6 + Math.random() * 2.2;
      this.feathers.push({
        mesh, mat,
        vel: new THREE.Vector3(
          dir.x * 0.15 + (Math.random() - 0.5) * speed,
          0.6 + Math.random() * 1.4,
          dir.z * 0.15 + (Math.random() - 0.5) * speed
        ),
        age: 0, life: 2.2 + Math.random() * 1.0,
        spin: new THREE.Vector3((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9),
        phase: Math.random() * 6.28
      });
    }
  }
  update(rawDt) {
    for (let i = this.feathers.length - 1; i >= 0; i--) {
      const f = this.feathers[i];
      f.age += rawDt;
      if (f.age >= f.life) {
        this.scene.remove(f.mesh);
        f.mat.dispose();
        this.feathers.splice(i, 1);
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
      if (f.age > f.life - 0.7) {
        f.mat.opacity = Math.max(0, (f.life - f.age) / 0.7);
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
    this.points = [];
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
    this.points.unshift(shuttlePos.clone());
    if (this.points.length > this.maxPoints) this.points.pop();
    const n = this.points.length;
    if (n < 2) { this.mesh.geometry.setDrawRange(0, 0); return; }
    const posAttr = this.mesh.geometry.attributes.position;
    const arr = posAttr.array;
    let vi = 0;
    const segs = Math.min(n - 1, this.maxBuf);
    for (let i = 0; i < segs; i++) {
      const curr = this.points[i], next = this.points[i + 1];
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
    this.points.length = 0;
    this.mesh.geometry.setDrawRange(0, 0);
  }
}
