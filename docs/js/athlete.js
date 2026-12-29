import * as THREE from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { COURT, CUSTOM_SKINS, GRAVITY, SWING_TIMING } from './constants.js?v=129';
import { getShoePalette } from './shoes.js?v=129';
import { getRacketVisualPalette } from './rackets.js?v=129';
import { stepShuttle } from './physics.js?v=129';
import { createSoftBlobShadow } from './vfx.js?v=129';

// ============================================================================
// ATHLETE ACTOR WITH IN-PLACE ROOT-MOTION LOCK
// ============================================================================
export class AthleteActor {
  constructor(gltfAsset, racketTemplate, teamSide, isHuman, attrs) {
    this.teamSide = teamSide;
    this.isHuman = isHuman;
    this.attrs = attrs;
    this.dominantHand = 'R'; // 'R' (Right-handed) or 'L' (Left-handed)
    this.stamina = attrs.maxStamina;
    this.isDoublesPartner = false;

    this.root = SkeletonUtils.clone(gltfAsset.scene);
    this.morphMeshes = [];
    const _isMobGpu = (typeof window !== 'undefined') && (Math.min(window.innerWidth || 999, window.innerHeight || 999) < 760 || /Mobi|Android/i.test(navigator.userAgent));
    this.root.traverse(o => {
      if (o.isMesh) {
        o.castShadow = !_isMobGpu;
        o.receiveShadow = !_isMobGpu;
        if (o.material) {
          // Demote heavy MeshPhysicalMaterial -> lighter MeshStandardMaterial on mobile (zero visual loss for matte skin/jerseys!)
          if (_isMobGpu && o.material.isMeshPhysicalMaterial) {
            const old = o.material;
            o.material = new THREE.MeshStandardMaterial({
              name: old.name,
              color: old.color ? old.color.clone() : new THREE.Color(0xffffff),
              map: old.map || null,
              normalMap: old.normalMap || null,
              normalScale: old.normalScale ? old.normalScale.clone() : new THREE.Vector2(1, 1),
              roughness: Math.max(0.70, old.roughness ?? 0.72),
              metalness: 0.0,
              emissive: old.emissive ? old.emissive.clone() : new THREE.Color(0x000000),
              emissiveMap: old.emissiveMap || null,
              emissiveIntensity: old.emissiveIntensity ?? 0,
              side: old.side,
              transparent: old.transparent,
              opacity: old.opacity,
              alphaTest: old.alphaTest,
              vertexColors: old.vertexColors
            });
          } else {
            o.material.metalness = 0.0;
            o.material.roughness = Math.max(0.70, o.material.roughness ?? 0.72);
          }
        }
        if (o.morphTargetDictionary && o.morphTargetInfluences) {
          this.morphMeshes.push(o);
        }
      }
    });

    this.blobShadow = createSoftBlobShadow(0.46);
    this.root.add(this.blobShadow);

    let rightHand = null;
    let headBone = null;
    this.headBone = null;
    this.rightArmBone = null;
    this.rightForeArmBone = null;
    this.rightHandBone = null;
    this.leftArmBone = null;
    this.leftForeArmBone = null;
    this.leftHandBone = null;
    this.spine1Bone = null;
    this.fingerBones = [];
    this.thumbBones = [];
    this.leftFingerBones = [];
    this.leftThumbBones = [];
    this.leftPinchNode = null;
    this.isHoldingServeShuttle = false;
    const FINGER_RE = /^RightHand(Index|Middle|Ring|Pinky)[1234]$/;
    const LFINGER_RE = /^LeftHand(Index|Middle|Ring|Pinky)[1234]$/;
    const THUMB_RE = /^RightHandThumb[123]$/;
    const LTHUMB_RE = /^LeftHandThumb[123]$/;
    const CURL = {
      Index:  [30, 42, 26, 16],
      Middle: [55, 70, 45, 26],
      Ring:   [62, 75, 48, 28],
      Pinky:  [68, 80, 50, 30]
    };
    const curlQ = (deg) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(deg));
    this.root.traverse(b => {
      if (!b.isBone) return;
      if (b.name === 'RightArm') this.rightArmBone = b;
      else if (b.name === 'RightForeArm') this.rightForeArmBone = b;
      else if (b.name === 'RightHand') { rightHand = b; this.rightHandBone = b; }
      else if (b.name === 'LeftArm') this.leftArmBone = b;
      else if (b.name === 'LeftForeArm') this.leftForeArmBone = b;
      else if (b.name === 'LeftHand') {
        this.leftHandBone = b;
        this.leftPinchNode = new THREE.Object3D();
        this.leftPinchNode.name = 'LeftServePinchNode';
        this.leftPinchNode.position.set(-2.6, 13.0, 3.8);
        b.add(this.leftPinchNode);
      }
      else if (b.name === 'Hips') this.hipsBone = b;
      else if (b.name === 'LeftUpLeg') this.leftUpLegBone = b;
      else if (b.name === 'LeftLeg') this.leftLegBone = b;
      else if (b.name === 'LeftFoot') this.leftFootBone = b;
      else if (b.name === 'RightUpLeg') this.rightUpLegBone = b;
      else if (b.name === 'RightLeg') this.rightLegBone = b;
      else if (b.name === 'RightFoot') this.rightFootBone = b;
      else if (b.name === 'Spine1') this.spine1Bone = b;
      else if (b.name === 'Head') {
        headBone = b;
        this.headBone = b;
        this.headRestQ = b.quaternion.clone();
        this.headYaw = 0;
        this.headPitch = 0;
        this._qHead = new THREE.Quaternion();
        this._eHead = new THREE.Euler(0, 0, 0, 'YXZ');
      }
      else if (FINGER_RE.test(b.name)) {
        const m = b.name.match(FINGER_RE);
        const seg = +b.name.slice(-1) - 1;
        b.userData.restQ = b.quaternion.clone();
        b.userData.gripQ = b.quaternion.clone().multiply(curlQ(CURL[m[1]][seg]));
        this.fingerBones.push(b);
      } else if (THUMB_RE.test(b.name)) {
        const seg = +b.name.slice(-1);
        b.userData.restQ = b.quaternion.clone();
        b.userData.gripQ = b.quaternion.clone().multiply(curlQ(seg === 1 ? 36 : (seg === 2 ? 48 : 32)));
        this.thumbBones.push(b);
      } else if (LFINGER_RE.test(b.name)) {
        const seg = +b.name.slice(-1) - 1;
        b.userData.gripQ = b.quaternion.clone().multiply(curlQ([22, 32, 22, 12][seg]));
        b.userData.pinchQ = b.name.includes('Index')
          ? b.quaternion.clone().multiply(curlQ([46, 58, 40, 22][seg]))
          : b.quaternion.clone().multiply(curlQ([18, 26, 16, 10][seg]));
        this.leftFingerBones.push(b);
      } else if (LTHUMB_RE.test(b.name)) {
        const seg = +b.name.slice(-1);
        b.userData.restQ = b.quaternion.clone();
        b.userData.pinchQ = b.quaternion.clone().multiply(curlQ(seg === 1 ? 36 : (seg === 2 ? 44 : 28)));
        this.leftThumbBones.push(b);
      }
    });

    // Cache key skeleton bones for 1:1 exact instant-replay quaternion capture & playback!
    const rbOrder = [
      'Hips', 'Spine', 'Spine1', 'Neck', 'Head',
      'LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand',
      'RightShoulder', 'RightArm', 'RightForeArm', 'RightHand',
      'LeftUpLeg', 'LeftLeg', 'LeftFoot',
      'RightUpLeg', 'RightLeg', 'RightFoot'
    ];
    this._replayBones = [];
    this.root.traverse(b => {
      if (b.isBone) {
        const idx = rbOrder.indexOf(b.name);
        if (idx >= 0) this._replayBones[idx] = b;
      }
    });
    this._replayBones = this._replayBones.filter(Boolean);

    this.headbandGroup = null;
    this.headbandMat = null;
    this.glassesGroup = null;
    this.wristbandMeshes = [];
    this.armSleeveMesh = null;
    this.kneeBraceMesh = null;
    if (headBone) {
      const hbGrp = new THREE.Group();
      const bandColor = teamSide < 0 ? 0xd92626 : 0x0ea5e9;
      const bandGeo = new THREE.TorusGeometry(9.6, 1.55, 8, 22);
      const bandMat = new THREE.MeshStandardMaterial({ color: bandColor, roughness: 0.85, metalness: 0.0 });
      const headband = new THREE.Mesh(bandGeo, bandMat);
      headband.name = 'ProHeadband';
      headband.position.set(0, 11.2, 0.8);
      headband.rotation.x = Math.PI / 2 - 0.14;
      headband.scale.set(0.96, 1.08, 1.25);
      hbGrp.add(headband);
      const crest = new THREE.Mesh(
        new THREE.BoxGeometry(3.2, 1.6, 1.2),
        new THREE.MeshStandardMaterial({ color: 0xffd65a, roughness: 0.4, metalness: 0.25 })
      );
      crest.position.set(0, 11.4, 10.6);
      hbGrp.add(crest);
      headBone.add(hbGrp);
      this.headbandGroup = hbGrp;
      this.headbandMat = bandMat;

      const glGrp = new THREE.Group();
      const frameMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.3, metalness: 0.4 });
      const lensMat = new THREE.MeshStandardMaterial({ color: 0x0ea5e9, roughness: 0.15, metalness: 0.65, transparent: true, opacity: 0.82 });
      this.glassesFrameMat = frameMat;
      this.glassesLensMat = lensMat;
      const visor = new THREE.Mesh(new THREE.BoxGeometry(14.5, 3.6, 2.2), lensMat);
      visor.position.set(0, 6.2, 9.6);
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(15.2, 1.0, 1.5), frameMat);
      bridge.position.set(0, 7.6, 9.8);
      const armL = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.1, 10.5), frameMat);
      armL.position.set(7.4, 6.8, 4.8);
      const armR = armL.clone(); armR.position.x = -7.4;
      glGrp.add(visor, bridge, armL, armR);
      glGrp.visible = false;
      headBone.add(glGrp);
      this.glassesGroup = glGrp;
    }
    const accMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85, metalness: 0.0 });
    this.wristbandMat = accMat;
    [this.leftHandBone, this.rightHandBone].forEach(hb => {
      if (!hb) return;
      const wb = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 3.5, 5.2, 12), accMat);
      wb.position.set(0, -1.5, 0);
      wb.visible = false;
      hb.add(wb);
      this.wristbandMeshes.push(wb);
    });
    this.ankleWrapMeshes = [];
    this.ankleWrapMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.86, metalness: 0.0 });
    [this.leftFootBone, this.rightFootBone].forEach(fb => {
      if (!fb) return;
      const aw = new THREE.Mesh(new THREE.CylinderGeometry(3.8, 3.4, 5.8, 12), this.ankleWrapMat);
      aw.position.set(0, 2.2, -1.0);
      aw.visible = false;
      fb.add(aw);
      this.ankleWrapMeshes.push(aw);
    });
    if (this.rightForeArmBone) {
      const sl = new THREE.Mesh(
        new THREE.CylinderGeometry(4.1, 3.3, 21.0, 12),
        new THREE.MeshStandardMaterial({ color: 0x182032, roughness: 0.88, metalness: 0.0 })
      );
      sl.position.set(0, 11.5, 0);
      sl.visible = false;
      this.rightForeArmBone.add(sl);
      this.armSleeveMesh = sl;
    }
    if (this.rightLegBone) {
      const kb = new THREE.Mesh(
        new THREE.CylinderGeometry(6.3, 5.9, 12.5, 14),
        new THREE.MeshStandardMaterial({ color: 0x161d2e, roughness: 0.85, metalness: 0.0 })
      );
      kb.position.set(0, 3.0, 0);
      kb.visible = false;
      this.rightLegBone.add(kb);
      this.kneeBraceMesh = kb;
    }

    // Build exact floor-aligned local mounts on LeftFoot / RightFoot in bind pose so real 3D shoes fit ALL 4 models cleanly!
    this._shoeMounts = [];
    this._shoeGroups = [];
    this._shoeSparkleMotes = [];
    this._shoeAuraMotes = [];
    this._shoeAuraRings = [];
    this._shoeAuraDiscs = [];
    this._shoeEffectTime = 0;
    this._shoeSpec = null;
    this._shoeTier = 'BASIC';
    this._glbShoesStripped = false;
    this._strippedGeos = [];
    this.root.updateMatrixWorld(true);
    const _wPos = new THREE.Vector3();
    const _wQuat = new THREE.Quaternion();
    [this.leftFootBone, this.rightFootBone].forEach((fb, si) => {
      if (!fb) return;
      fb.getWorldPosition(_wPos);
      fb.getWorldQuaternion(_wQuat);
      const mount = new THREE.Group();
      mount.name = si === 0 ? 'LeftShoeMount' : 'RightShoeMount';
      const localFloor = fb.worldToLocal(new THREE.Vector3(_wPos.x, 0.0, _wPos.z));
      mount.position.copy(localFloor);
      mount.quaternion.copy(_wQuat).invert();
      fb.add(mount);
      this._shoeMounts.push({ bone: fb, mount, side: si === 0 ? 1 : -1 });
    });

    this.blinkCooldown = 1.5 + Math.random() * 2.5;
    this.blinkPhase = 0;
    this.wristSnapTimer = 0;
    this.wristSnapDeg = 0;
    this.wristSnapBackhand = false;
    this._vArm = new THREE.Vector3();
    this._vHand = new THREE.Vector3();
    this._vCur = new THREE.Vector3();
    this._vDes = new THREE.Vector3();
    this._qDelta = new THREE.Quaternion();
    this._qId = new THREE.Quaternion();
    this._qSlerp = new THREE.Quaternion();
    this._qParent = new THREE.Quaternion();
    this._qArm = new THREE.Quaternion();
    this._qWrist = new THREE.Quaternion();
    this._eWrist = new THREE.Euler();
    this._xAxis = new THREE.Vector3(1, 0, 0);
    this._qLegTmp = new THREE.Quaternion();
    this._procCoilW = 0;
    this.isJumpSmashCoil = false;
    this.racketSocket = null;
    this.racketHolder = null;
    this.racketMesh = null;
    this.sweetSpotNode = null;
    this.gripQuats = {
      ready:    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, THREE.MathUtils.degToRad(-6))),
      forehand: new THREE.Quaternion().setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(-3), 0, THREE.MathUtils.degToRad(-10))),
      backhand: new THREE.Quaternion().setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(6), 0, THREE.MathUtils.degToRad(55))),
      serve:    new THREE.Quaternion().setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(12), 0, THREE.MathUtils.degToRad(45)))
    };
    this.targetGripQuat = this.gripQuats.ready.clone();
    if (rightHand && racketTemplate) {
      this.racketSocket = new THREE.Group();
      this.racketSocket.name = 'RacketSocket';
      const shaftDir = new THREE.Vector3(0.73, 0.68, 0.08).normalize();
      const faceN = new THREE.Vector3(0, 0, 1);
      faceN.addScaledVector(shaftDir, -faceN.dot(shaftDir)).normalize();
      const buttDir = shaftDir.clone().negate();
      const sideX = new THREE.Vector3().crossVectors(faceN, buttDir);
      this.racketSocket.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(sideX, faceN, buttDir));
      this.racketSocket.position.set(-4.5, 2.5, 1.8).addScaledVector(shaftDir, 9.0);
      rightHand.add(this.racketSocket);

      this.racketHolder = new THREE.Group();
      this.racketHolder.name = 'RacketHolder';
      this.racketHolder.quaternion.copy(this.gripQuats.ready);
      this.racketSocket.add(this.racketHolder);

      const racket = racketTemplate.clone();
      racket.scale.set(100, 100, 100);
      racket.position.set(0, 0, 0);
      racket.rotation.set(0, 0, 0);
      this.racketHolder.add(racket);
      this.racketMesh = racket;
      this.stringBedMat = null;
      this.shaftFlexTimer = 0;
      this.shaftFlexAmp = 0;
      this.leanX = 0;
      this.leanZ = 0;
      this.stridePhase = 0;
      racket.traverse(o => {
        if (o.isMesh && o.material && (o.material.name || '').toLowerCase().includes('stringbed')) {
          o.material = o.material.clone();
          o.material.emissive = new THREE.Color(0x35f5c6);
          o.material.emissiveIntensity = 0.0;
          this.stringBedMat = o.material;
        }
      });

      this.sweetSpotNode = new THREE.Object3D();
      this.sweetSpotNode.name = 'RacketSweetSpot';
      this.sweetSpotNode.position.set(0, 0, -0.473);
      racket.add(this.sweetSpotNode);
    }

    this.baseRotY = teamSide < 0 ? 0 : Math.PI;
    this.targetBodyRotY = this.baseRotY;
    this.targetSpineTwistY = 0;
    this.spineTwistY = 0;
    this.activeOneShotBase = null;
    this.locoLayerWeight = 1.0;
    this.swingAssistActive = false;
    this.swingAssistStart = new THREE.Vector3();
    this.swingAssistTarget = new THREE.Vector3();
    this.swingAssistElapsed = 0;
    this.swingAssistDur = 0.16;
    this.activeSwingAction = null;
    this.activeSwingFollowSpeed = 1.25;
    this.activeSwingImpactLeft = 0;
    this._vSweet = new THREE.Vector3();
    this._vLocalBall = new THREE.Vector3();

    this.mixer = new THREE.AnimationMixer(this.root);
    this.actions = {};
    this.upperActions = {};
    // Locomotion clips are natively in-place & auto-grounded at Y=0.00m in Blender!
    const IN_PLACE_CLIPS = new Set(['Celebrate']);
    const UPPER_STROKE_CLIPS = new Set([
      'ReadyIdle', 'ForehandOverhead', 'BackhandClear', 'ForehandDrive', 'BackhandDrive',
      'ForehandNetDrop', 'BackhandNetDrop', 'UnderhandLift', 'ServeShort', 'ServeHigh'
    ]);
    const UPPER_BONE_RE = /^(Spine|Spine1|Spine2|Neck|Head|LeftShoulder|LeftArm|LeftForeArm|LeftHand|RightShoulder|RightArm|RightForeArm|RightHand)/;

    for (const rawClip of gltfAsset.animations) {
      let clip = rawClip;
      if (IN_PLACE_CLIPS.has(rawClip.name)) {
        clip = rawClip.clone();
        for (const tr of clip.tracks) {
          if (tr.name === 'Hips.position' || tr.name.endsWith('Hips.position')) {
            const vals = tr.values;
            let sumZ = 0;
            const n = vals.length / 3;
            for (let i = 0; i < vals.length; i += 3) sumZ += vals[i + 2];
            const avgZ = n > 0 ? sumZ / n : -95.5;
            for (let i = 0; i < vals.length; i += 3) {
              vals[i] = 0.0;
              vals[i + 1] = 0.8;
              vals[i + 2] = -95.5 + (vals[i + 2] - avgZ);
            }
          }
        }
      }
      const act = this.mixer.clipAction(clip);
      const isLoop = clip.name === 'ReadyIdle' || clip.name.startsWith('Run') || clip.name.startsWith('Strafe');
      act.setLoop(isLoop ? THREE.LoopRepeat : THREE.LoopOnce);
      // Only hold final pose for Celebrate / JumpPrepCoil — SplitStep & one-shots MUST NOT freeze legs via isRunning()===true!
      act.clampWhenFinished = (clip.name === 'Celebrate' || clip.name === 'JumpPrepCoil');
      this.actions[clip.name] = act;

      if (UPPER_STROKE_CLIPS.has(rawClip.name)) {
        const ubTracks = rawClip.tracks.filter(tr => {
          const boneName = tr.name.split('.')[0].split('/').pop();
          return UPPER_BONE_RE.test(boneName);
        }).map(tr => tr.clone());
        if (ubTracks.length > 0) {
          const ubClip = new THREE.AnimationClip(rawClip.name + '_Upper', rawClip.duration, ubTracks);
          const ubAct = this.mixer.clipAction(ubClip);
          const ubLoop = rawClip.name === 'ReadyIdle';
          ubAct.setLoop(ubLoop ? THREE.LoopRepeat : THREE.LoopOnce);
          ubAct.clampWhenFinished = !ubLoop;
          this.upperActions[rawClip.name] = ubAct;
        }
      }
    }

    this.currentAction = null;
    this.currentActionName = 'ReadyIdle';
    this.currentUpperAction = null;
    this.currentUpperActionName = 'ReadyIdle';
    this.isFullBodyAnim = false;
    this.fullBodyTimer = 0;
    this.ikTimer = 0;
    this.ikTargetWorld = new THREE.Vector3();

    // TRUE 2D LOCOMOTION BLEND TREE (Idle + RunForward + RunBackward + StrafeLeft + StrafeRight)
    // All 5 clips stay continuously running & phase-blended by velocity -> ZERO diagonal leg snap or walk-cycle reset!
    this.locoNames = ['ReadyIdle', 'RunForward', 'RunBackward', 'StrafeLeft', 'StrafeRight'];
    this.locoWeights = { ReadyIdle: 1, RunForward: 0, RunBackward: 0, StrafeLeft: 0, StrafeRight: 0 };
    this.locoLayerWeight = 1.0;
    this.locoCycleTime = 0;
    this.activeOneShotBase = null;
    this.oneShotTimer = 0;
    this.oneShotElapsed = 0;
    this.spineTwistY = 0;
    for (const ln of this.locoNames) {
      const a = this.actions[ln];
      if (a) {
        a.reset();
        a.setEffectiveTimeScale(1.0);
        a.setEffectiveWeight(ln === 'ReadyIdle' ? 1.0 : 0.0);
        a.play();
      }
    }
    this.currentAction = this.actions['ReadyIdle'] || null;
    this.playUpperAnim('ReadyIdle', 0.05, 1.0);

    this.vel = new THREE.Vector3();
    this.moveInput = new THREE.Vector3();
    this.prevDir = new THREE.Vector3();
    this.verticalY = 0;
    this.verticalVel = 0;
    this.isJumping = false;
    this.isHoldJump = false;
    this.holdHangTime = 0;
    this._procCoilW = 0;
    this.isJumpSmashCoil = false;
    this.isAirborneCoiling = false;
    this.airJumpStartTime = 0;
    this.airStrokeFired = false;
    this.isSwinging = false;
    this.swingCooldown = 0;
    this.swingTimer = 0;
    this.recoveryLockTimer = 0;
    this.lungeVel = new THREE.Vector3();
    this.lungeTimer = 0;
    this.diveTimer = 0;
    this.diveDur = 0.38;
    this.diveDirX = 0;
    this.diveDirZ = 1;
    this.aiReactionTimer = 0;
    this.aiReacted = false;
    this.aiLastHitter = 0;
    this.aiLockedTarget = new THREE.Vector3();
    this.aiShotHitRadius = 0.85;
    this.gripFactor = isHuman ? 14.0 : (attrs.gripFactor || 6.5);
    this.isFrontDoubles = false;
    this.partner = null;
    this.primaryOpp = null;
    this.netTargetPos = null;
    this.netTargetRotY = null;
    this.netInterpBuf = [];
    this._physX = 0;
    this._physZ = 0;
  }

  static _ensureStarGlintTex() {
    if (AthleteActor._starGlintTex) return AthleteActor._starGlintTex;
    const cv = document.createElement('canvas');
    cv.width = 128; cv.height = 128;
    const ctx = cv.getContext('2d');
    const cx = 64, cy = 64;
    const rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, 24);
    rg.addColorStop(0.0, 'rgba(255,255,255,1.0)');
    rg.addColorStop(0.28, 'rgba(255,255,255,0.75)');
    rg.addColorStop(1.0, 'rgba(255,255,255,0.0)');
    ctx.fillStyle = rg;
    ctx.beginPath(); ctx.arc(cx, cy, 24, 0, Math.PI * 2); ctx.fill();
    const drawSpike = (ang, len, thick, alpha) => {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(ang);
      const lg = ctx.createLinearGradient(-len, 0, len, 0);
      lg.addColorStop(0.0, 'rgba(255,255,255,0)');
      lg.addColorStop(0.45, `rgba(255,255,255,${alpha})`);
      lg.addColorStop(0.5, 'rgba(255,255,255,1)');
      lg.addColorStop(0.55, `rgba(255,255,255,${alpha})`);
      lg.addColorStop(1.0, 'rgba(255,255,255,0)');
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.moveTo(-len, 0);
      ctx.lineTo(0, -thick);
      ctx.lineTo(len, 0);
      ctx.lineTo(0, thick);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };
    drawSpike(0, 62, 3.0, 0.94);
    drawSpike(Math.PI / 2, 62, 3.0, 0.94);
    drawSpike(Math.PI / 4, 34, 1.9, 0.72);
    drawSpike(-Math.PI / 4, 34, 1.9, 0.72);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    AthleteActor._starGlintTex = tex;
    return tex;
  }

  static _ensureRedAuraTex() {
    if (AthleteActor._redAuraTex) return AthleteActor._redAuraTex;
    const cv = document.createElement('canvas');
    cv.width = 128; cv.height = 128;
    const ctx = cv.getContext('2d');
    const rg = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
    rg.addColorStop(0.00, 'rgba(255,230,210,1.0)');
    rg.addColorStop(0.18, 'rgba(255,70,70,0.92)');
    rg.addColorStop(0.45, 'rgba(235,18,45,0.58)');
    rg.addColorStop(0.75, 'rgba(180,8,28,0.22)');
    rg.addColorStop(1.00, 'rgba(120,0,18,0.0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    AthleteActor._redAuraTex = tex;
    return tex;
  }

  static _ensureRedAuraRingTex() {
    if (AthleteActor._redAuraRingTex) return AthleteActor._redAuraRingTex;
    const cv = document.createElement('canvas');
    cv.width = 128; cv.height = 128;
    const ctx = cv.getContext('2d');
    const rg = ctx.createRadialGradient(64, 64, 10, 64, 64, 62);
    rg.addColorStop(0.00, 'rgba(255,45,60,0.0)');
    rg.addColorStop(0.32, 'rgba(255,35,55,0.34)');
    rg.addColorStop(0.54, 'rgba(255,75,75,0.88)');
    rg.addColorStop(0.70, 'rgba(255,15,40,0.45)');
    rg.addColorStop(1.00, 'rgba(180,0,20,0.0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    AthleteActor._redAuraRingTex = tex;
    return tex;
  }

  static _getShoeGeometries() {
    if (AthleteActor._shoeGeos) return AthleteActor._shoeGeos;

    // TRUE PARAMETRIC SMOOTH ROUNDED 3D SNEAKER LOFT (ZERO flat boxy ExtrudeGeometry slabs!)
    // Measures matched 1:1 to real athlete ankle stump (7.6cm wide, y=11.1..15.7, centered at x=0, z=+1.3):
    //   Total sneaker: ~27.0cm long (heel -6.8 .. toe +20.2), ~9.2cm max forefoot width, ~12.2cm collar!
    // Each ring profile: { z, rx, yBot, yTop, archBias (flat bottom vs domed top!) }
    const buildSmoothLoft = (slices, segs = 20, capEnds = true) => {
      const positions = [];
      const indices = [];
      const nS = slices.length;
      const ringSize = segs;

      for (let i = 0; i < nS; i++) {
        const s = slices[i];
        const cy = (s.yBot + s.yTop) * 0.5;
        const ry = Math.max(0.08, (s.yTop - s.yBot) * 0.5);
        const rx = Math.max(0.08, s.rx);
        const flatBot = s.flatBot ?? 0.55; // flatter sole bottom, smoothly domed upper top!
        const zOff = s.z;
        const xOff = s.xOff ?? 0;

        for (let j = 0; j < ringSize; j++) {
          const ang = (j / ringSize) * Math.PI * 2;
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          // Smooth superellipse: plump rounded sneaker sides, gently flattened outsole contact!
          const sx = Math.sign(ca) * Math.pow(Math.abs(ca), s.roundX ?? 0.86);
          const syRaw = Math.sign(sa) * Math.pow(Math.abs(sa), sa < 0 ? flatBot : (s.roundTop ?? 0.90));
          // Slight natural forward tuck on lower edge
          const y = cy + ry * syRaw;
          const x = xOff + rx * sx;
          // Slight heel/toe curve warp along Z so front & back round smoothly
          positions.push(x, y, zOff);
        }
      }

      for (let i = 0; i < nS - 1; i++) {
        const a0 = i * ringSize;
        const b0 = (i + 1) * ringSize;
        for (let j = 0; j < ringSize; j++) {
          const j1 = (j + 1) % ringSize;
          // Outward-facing CCW winding for +Z sweep with (cos(ang), sin(ang)) ring!
          indices.push(a0 + j, a0 + j1, b0 + j);
          indices.push(a0 + j1, b0 + j1, b0 + j);
        }
      }

      if (capEnds) {
        const sBack = slices[0];
        const cBackIdx = positions.length / 3;
        positions.push(sBack.xOff ?? 0, (sBack.yBot + sBack.yTop) * 0.5, sBack.z - (sBack.capBulge ?? 0.45));
        for (let j = 0; j < ringSize; j++) {
          const j1 = (j + 1) % ringSize;
          indices.push(cBackIdx, 0 + j1, 0 + j);
        }

        const sFront = slices[nS - 1];
        const cFrontIdx = positions.length / 3;
        const lastBase = (nS - 1) * ringSize;
        positions.push(sFront.xOff ?? 0, (sFront.yBot + sFront.yTop) * 0.5, sFront.z + (sFront.capBulge ?? 0.55));
        for (let j = 0; j < ringSize; j++) {
          const j1 = (j + 1) % ringSize;
          indices.push(cFrontIdx, lastBase + j, lastBase + j1);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      return geo;
    };

    // 1. Sleek rounded rubber/gum outsole (flat ground contact, smooth curved toe rocker!)
    const sole = buildSmoothLoft([
      { z: -6.2, rx: 1.9, yBot: 0.35, yTop: 1.65, flatBot: 0.65, capBulge: 0.65 },
      { z: -4.8, rx: 3.8, yBot: 0.05, yTop: 1.65, flatBot: 0.42 },
      { z: -1.5, rx: 4.1, yBot: 0.00, yTop: 1.60, flatBot: 0.36 },
      { z:  3.0, rx: 3.9, yBot: 0.02, yTop: 1.55, flatBot: 0.36 },
      { z:  8.5, rx: 4.3, yBot: 0.00, yTop: 1.50, flatBot: 0.34 },
      { z: 13.0, rx: 4.8, yBot: 0.00, yTop: 1.55, flatBot: 0.34 },
      { z: 16.5, rx: 4.5, yBot: 0.15, yTop: 1.75, flatBot: 0.40 },
      { z: 19.0, rx: 3.2, yBot: 0.60, yTop: 2.15, flatBot: 0.55 },
      { z: 20.3, rx: 1.4, yBot: 1.25, yTop: 2.40, flatBot: 0.72, capBulge: 0.45 }
    ], 22, true);

    // 2. Contoured cushioning midsole foam (smooth curved layer tucked slightly inside sole!)
    const midsole = buildSmoothLoft([
      { z: -6.3, rx: 1.8, yBot: 1.50, yTop: 3.60, flatBot: 0.60, capBulge: 0.55 },
      { z: -4.7, rx: 3.7, yBot: 1.35, yTop: 3.65, flatBot: 0.48 },
      { z: -1.5, rx: 3.9, yBot: 1.30, yTop: 3.50, flatBot: 0.48 },
      { z:  3.0, rx: 3.8, yBot: 1.28, yTop: 3.25, flatBot: 0.48 },
      { z:  8.5, rx: 4.1, yBot: 1.26, yTop: 3.15, flatBot: 0.48 },
      { z: 13.0, rx: 4.6, yBot: 1.28, yTop: 3.15, flatBot: 0.46 },
      { z: 16.4, rx: 4.3, yBot: 1.45, yTop: 3.25, flatBot: 0.50 },
      { z: 18.8, rx: 3.0, yBot: 1.80, yTop: 3.35, flatBot: 0.60 },
      { z: 20.1, rx: 1.3, yBot: 2.15, yTop: 3.35, flatBot: 0.72, capBulge: 0.40 }
    ], 22, true);

    // 3. Plump, aerodynamic, completely rounded BWF sneaker upper!
    const upper = buildSmoothLoft([
      { z: -6.4, rx: 1.8, yBot: 3.2, yTop: 10.6, roundTop: 0.85, capBulge: 0.65 },
      { z: -4.9, rx: 3.7, yBot: 3.0, yTop: 11.7, roundTop: 0.85 },
      { z: -1.8, rx: 4.1, yBot: 2.8, yTop: 12.1, roundTop: 0.82 },
      { z:  2.2, rx: 4.1, yBot: 2.7, yTop: 12.0, roundTop: 0.85 },
      { z:  5.8, rx: 4.0, yBot: 2.7, yTop: 11.2, roundTop: 0.90 },
      { z:  9.2, rx: 4.2, yBot: 2.6, yTop:  9.3, roundTop: 0.92 },
      { z: 12.8, rx: 4.5, yBot: 2.6, yTop:  7.8, roundTop: 0.90 },
      { z: 16.0, rx: 4.2, yBot: 2.7, yTop:  6.7, roundTop: 0.88 },
      { z: 18.4, rx: 3.0, yBot: 2.8, yTop:  5.5, roundTop: 0.85 },
      { z: 19.9, rx: 1.2, yBot: 3.0, yTop:  4.3, roundTop: 0.88, capBulge: 0.48 }
    ], 22, true);

    // 4. Padded rounded ankle collar hugging the athlete's real 7.6cm ankle seamlessly!
    const collar = new THREE.TorusGeometry(4.05, 1.05, 10, 22);
    collar.rotateX(Math.PI / 2);
    collar.scale(1.04, 1.28, 1.22);

    // 5. Smooth curved athletic side brand swooshes (outer & inner contoured TubeGeometry!)
    const mkSideSwoosh = (sgn) => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(sgn * 3.85, 7.6, -4.0),
        new THREE.Vector3(sgn * 4.22, 6.2,  1.2),
        new THREE.Vector3(sgn * 4.28, 5.1,  6.8),
        new THREE.Vector3(sgn * 4.52, 4.9, 12.2)
      ]);
      return new THREE.TubeGeometry(curve, 16, 0.56, 8, false);
    };
    const wing = mkSideSwoosh(1);
    const wingInner = mkSideSwoosh(-1);

    // 6. Smooth curved rounded toe cap guard (slightly proud of upper -> zero z-fighting!)
    const bumper = buildSmoothLoft([
      { z: 16.0, rx: 4.38, yBot: 2.65, yTop: 6.50, roundTop: 0.88, capBulge: 0.1 },
      { z: 18.6, rx: 3.22, yBot: 2.75, yTop: 5.65, roundTop: 0.86 },
      { z: 20.2, rx: 1.44, yBot: 2.95, yTop: 4.45, roundTop: 0.88, capBulge: 0.58 }
    ], 20, true);

    // 7. Smooth curved heel counter stabilizer cradling the rounded heel (slightly proud -> zero z-fighting!)
    const heelClip = buildSmoothLoft([
      { z: -6.7, rx: 2.02, yBot: 3.05, yTop: 8.65, roundTop: 0.86, capBulge: 0.68 },
      { z: -4.9, rx: 4.02, yBot: 2.90, yTop: 8.45, roundTop: 0.86 },
      { z: -2.4, rx: 4.28, yBot: 2.80, yTop: 6.80, roundTop: 0.86, capBulge: 0.15 }
    ], 18, true);

    // 8. Merge all 4 arched shoelace cords into ONE single BufferGeometry -> -6 draw calls/athlete (-24 in Doubles!)
    const laceCoords = [
      [10.9,  6.2, 0.88],
      [ 9.6,  8.1, 0.96],
      [ 8.6, 10.1, 1.04],
      [ 7.8, 12.1, 1.08]
    ];
    const baseLaceCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-2.6, -0.35, 0),
      new THREE.Vector3(-1.3,  0.30, 0),
      new THREE.Vector3( 0.0,  0.48, 0),
      new THREE.Vector3( 1.3,  0.30, 0),
      new THREE.Vector3( 2.6, -0.35, 0)
    ]);
    const laceBaseGeo = new THREE.TubeGeometry(baseLaceCurve, 12, 0.30, 6, false);
    const lPosArr = [];
    const lIdxArr = [];
    const lMat4 = new THREE.Matrix4();
    const lQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.42);
    const lV = new THREE.Vector3();
    let lVertOff = 0;
    for (let li = 0; li < laceCoords.length; li++) {
      const [ly, lz, lsx] = laceCoords[li];
      lMat4.compose(new THREE.Vector3(0, ly, lz), lQ, new THREE.Vector3(lsx, 1, 1));
      const bp = laceBaseGeo.attributes.position;
      for (let i = 0; i < bp.count; i++) {
        lV.fromBufferAttribute(bp, i).applyMatrix4(lMat4);
        lPosArr.push(lV.x, lV.y, lV.z);
      }
      const bi = laceBaseGeo.index;
      for (let i = 0; i < bi.count; i++) lIdxArr.push(bi.getX(i) + lVertOff);
      lVertOff += bp.count;
    }
    laceBaseGeo.dispose();
    const laceBar = new THREE.BufferGeometry();
    laceBar.setAttribute('position', new THREE.Float32BufferAttribute(lPosArr, 3));
    laceBar.setIndex(lIdxArr);
    laceBar.computeVertexNormals();

    // 9. Compact soft radial ground aura discs scaled right around the sleek 27cm sneaker!
    const auraRing = new THREE.PlaneGeometry(24, 34);
    auraRing.rotateX(-Math.PI / 2);

    const auraDisc = new THREE.PlaneGeometry(32, 44);
    auraDisc.rotateX(-Math.PI / 2);

    AthleteActor._shoeGeos = { sole, midsole, upper, collar, wing, wingInner, bumper, heelClip, laceBar, auraRing, auraDisc };
    return AthleteActor._shoeGeos;
  }

  _clearShoeVisuals() {
    if (this._shoeGroups && this._shoeGroups.length) {
      this._shoeGroups.forEach(g => {
        if (g.parent) g.parent.remove(g);
        g.traverse(c => {
          if (c.isSprite && c.material) c.material.dispose();
          else if (c.isMesh && c.material && c.material.userData && c.material.userData.ownedShoeMat) {
            c.material.dispose();
          }
        });
      });
    }
    this._shoeGroups = [];
    this._shoeSparkleMotes = [];
    this._shoeAuraMotes = [];
    this._shoeAuraRings = [];
    this._shoeAuraDiscs = [];
  }

  _stripDefaultGlbShoes() {
    if (this._glbShoesStripped) return;
    this._glbShoesStripped = true;
    if (!AthleteActor._strippedGeoCache) AthleteActor._strippedGeoCache = new WeakMap();
    const cache = AthleteActor._strippedGeoCache;
    this.root.traverse(o => {
      if (!o.isSkinnedMesh || !o.geometry || !o.geometry.index || !o.skeleton) return;
      const geo = o.geometry;
      if (cache.has(geo)) {
        o.geometry = cache.get(geo);
        return;
      }
      const bNames = o.skeleton.bones.map(b => b.name);
      const footSet = new Set([
        bNames.indexOf('LeftFoot'), bNames.indexOf('LeftToeBase'), bNames.indexOf('LeftToe_End'),
        bNames.indexOf('RightFoot'), bNames.indexOf('RightToeBase'), bNames.indexOf('RightToe_End')
      ].filter(i => i >= 0));
      if (!footSet.size) return;
      const idx = geo.index;
      const si = geo.attributes.skinIndex;
      const sw = geo.attributes.skinWeight;
      if (!si || !sw) return;
      const footWeight = (vi) => {
        let fw = 0;
        for (let k = 0; k < 4; k++) {
          if (footSet.has(si.getComponent(vi, k))) fw += sw.getComponent(vi, k);
        }
        return fw;
      };
      const kept = [];
      for (let t = 0; t < idx.count; t += 3) {
        const i0 = idx.getX(t), i1 = idx.getX(t + 1), i2 = idx.getX(t + 2);
        // Drop ONLY pure foot/white-shoe triangles; keep ankle/sock transition ring intact!
        if (footWeight(i0) > 0.55 && footWeight(i1) > 0.55 && footWeight(i2) > 0.55) continue;
        kept.push(i0, i1, i2);
      }
      if (kept.length > 0 && kept.length < idx.count) {
        const newGeo = geo.clone();
        // Share vertex buffers safely across ALL matches via WeakMap cache (ZERO leak & ZERO extra VRAM!)
        newGeo.attributes = geo.attributes;
        const Arr = geo.attributes.position.count > 65535 ? Uint32Array : Uint16Array;
        newGeo.setIndex(new THREE.BufferAttribute(new Arr(kept), 1));
        cache.set(geo, newGeo);
        o.geometry = newGeo;
      }
    });
  }

  applyShoeVisual(spec) {
    if (!this._shoeMounts || !this._shoeMounts.length) return;
    this._clearShoeVisuals();
    if (!spec) return;
    this._stripDefaultGlbShoes();
    this._shoeSpec = spec;
    const tier = spec.tier || 'BASIC';
    this._shoeTier = tier;

    const pal = getShoePalette(spec);
    const _isMobGpu = (typeof window !== 'undefined') && (Math.min(window.innerWidth || 999, window.innerHeight || 999) < 760 || /Mobi|Android/i.test(navigator.userAgent));
    const isMythic = tier === 'MYTHIC';
    const isLegend = tier === 'LEGEND';
    const isLimited = tier === 'LIMITED';

    // Tier PBR sheen calibrated to match applyRacketVisual quality (MYTHIC = mirror-glossy + crimson aura!)
    const pbr = {
      BASIC:   { metal: 0.06, rough: 0.68, upEm: 0.00, accEm: 0.00, sparkles: 0, aura: false },
      TOUR:    { metal: 0.16, rough: 0.46, upEm: 0.00, accEm: 0.05, sparkles: 0, aura: false },
      PRO:     { metal: 0.34, rough: 0.30, upEm: 0.03, accEm: 0.14, sparkles: 0, aura: false },
      LIMITED: { metal: 0.54, rough: 0.22, upEm: 0.08, accEm: 0.32, sparkles: 2, aura: false },
      LEGEND:  { metal: 0.72, rough: 0.15, upEm: 0.14, accEm: 0.55, sparkles: 4, aura: false },
      MYTHIC:  { metal: 0.86, rough: 0.10, upEm: 0.22, accEm: 0.95, sparkles: 5, aura: true }
    }[tier] || { metal: 0.06, rough: 0.68, upEm: 0, accEm: 0, sparkles: 0, aura: false };

    const mkMat = (hex, metal, rough, emHex = 0x000000, emInt = 0) => {
      const m = new THREE.MeshStandardMaterial({
        color: hex,
        metalness: metal,
        roughness: rough,
        emissive: emHex,
        emissiveIntensity: emInt
      });
      m.userData.ownedShoeMat = true;
      return m;
    };

    // Match midsole brightness to real studio photo (light midsole on bright shoes, dark midsole on dark shoes)
    const upCol = new THREE.Color(pal.upperHex);
    const upLum = 0.299 * upCol.r + 0.587 * upCol.g + 0.114 * upCol.b;
    const midsoleHex = (pal.soleHex === 0xb87a3d || pal.soleHex === 0xa87035 || pal.soleHex === 0xa86f32 || pal.soleHex === 0x9c6d38 || upLum > 0.45)
      ? 0xf4f5f8
      : pal.upperHex;

    // Keep shoe body 100% faithful to its real store photo colors (MYTHIC red aura radiates AROUND the shoe, NOT tinting blue shoes purple!)
    const soleMat    = mkMat(pal.soleHex, isMythic ? 0.18 : 0.04, 0.72, 0x000000, 0);
    const midsoleMat = mkMat(midsoleHex, isMythic ? 0.14 : 0.04, 0.58, 0x000000, 0);
    const upperMat   = mkMat(pal.upperHex, pbr.metal * 0.70, pbr.rough, pal.upperHex, isMythic ? 0.12 : pbr.upEm);
    const collarMat  = mkMat(pal.collarHex, pbr.metal * 0.35, Math.min(0.75, pbr.rough + 0.18), pal.collarHex, isMythic ? 0.16 : pbr.upEm * 0.6);
    const accentMat  = mkMat(pal.accentHex, Math.min(1, pbr.metal + 0.12), Math.max(0.08, pbr.rough - 0.05), pal.accentHex, isMythic ? 0.42 : pbr.accEm);
    const lacesMat   = mkMat(pal.lacesHex, 0.05, 0.75);

    const geos = AthleteActor._getShoeGeometries();
    const starTex = pbr.sparkles > 0 ? AthleteActor._ensureStarGlintTex() : null;
    const auraTex = pbr.aura ? AthleteActor._ensureRedAuraTex() : null;
    const ringTex = pbr.aura ? AthleteActor._ensureRedAuraRingTex() : null;

    const isFemale = /female/i.test(this.modelKey || '');
    const footScale = isFemale ? 0.90 : 1.00;
    this._shoeMounts.forEach(({ mount, side }, mi) => {
      const grp = new THREE.Group();
      grp.name = mi === 0 ? 'CourtShoeLeft' : 'CourtShoeRight';
      // Centered DIRECTLY beneath real athlete ankle stump (x=0, z=+1.3) -> tailored true-to-size fit!
      grp.position.set(0.0, 0.0, 0.0);
      grp.rotation.y = side * 0.055;
      grp.scale.set(footScale, footScale, footScale);

      const mSole = new THREE.Mesh(geos.sole, soleMat);
      const mMid = new THREE.Mesh(geos.midsole, midsoleMat);
      const mUpper = new THREE.Mesh(geos.upper, upperMat);
      const mCollar = new THREE.Mesh(geos.collar, collarMat);
      mCollar.position.set(0, 11.7, -0.2);
      const mWing = new THREE.Mesh(geos.wing, accentMat);
      const mWingIn = new THREE.Mesh(geos.wingInner, accentMat);
      const mBumper = new THREE.Mesh(geos.bumper, accentMat);
      const mHeel = new THREE.Mesh(geos.heelClip, accentMat);
      grp.add(mSole, mMid, mUpper, mCollar, mWing, mWingIn, mBumper, mHeel);

      // Single merged draw call for all 4 curved shoelaces!
      const mLaces = new THREE.Mesh(geos.laceBar, lacesMat);
      grp.add(mLaces);

      // Delicate starburst sparkles for LIMITED / LEGEND / MYTHIC
      if (pbr.sparkles > 0 && starTex) {
        const colA = new THREE.Color(isMythic ? 0xff425c : (isLegend ? 0xffd65a : (pal.accentHex || 0xc084fc)));
        const colW = new THREE.Color(0xffffff);
        const spCount = _isMobGpu ? Math.max(2, pbr.sparkles - 1) : pbr.sparkles;
        for (let i = 0; i < spCount; i++) {
          const mat = new THREE.SpriteMaterial({
            map: starTex,
            color: (i % 2 === 0) ? colW : colA,
            transparent: true,
            opacity: 0.95,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            sizeAttenuation: true
          });
          const sp = new THREE.Sprite(mat);
          const baseScale = (isMythic ? 10.0 : (isLegend ? 7.8 : 6.4)) * (i % 3 === 0 ? 1.25 : 0.85);
          sp.scale.set(baseScale, baseScale, 1);
          grp.add(sp);
          this._shoeSparkleMotes.push({
            sprite: sp, mat, baseScale,
            footIdx: mi,
            phase: mi * 1.9 + (Math.PI * 2 * i) / spCount,
            radX: 6.2 + (i % 2) * 1.8,
            radZ: 12.2 + (i % 3) * 1.8,
            yBase: 5.5 + (i % 3) * 2.6,
            speed: (isMythic ? 2.1 : 1.4) + (i % 2) * 0.35,
            twinkleSpd: 3.6 + (i % 3) * 1.1
          });
        }
      }

      // BLAZING RED AURA on ALL MYTHIC (TỐI THƯỢNG) shoes! (Sleek glow hugging the 27cm sneaker!)
      if (pbr.aura && auraTex && ringTex) {
        const discMat = new THREE.MeshBasicMaterial({
          map: ringTex,
          color: 0xff1e38,
          transparent: true,
          opacity: 0.80,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide
        });
        discMat.userData.ownedShoeMat = true;
        const disc = new THREE.Mesh(geos.auraDisc, discMat);
        disc.position.set(0, 0.7, 6.2);
        grp.add(disc);
        this._shoeAuraDiscs.push({ mesh: disc, mat: discMat, phase: mi * 1.4 });

        const rMat = new THREE.MeshBasicMaterial({
          map: ringTex,
          color: 0xff4848,
          transparent: true,
          opacity: 0.62,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide
        });
        rMat.userData.ownedShoeMat = true;
        const ring = new THREE.Mesh(geos.auraRing, rMat);
        ring.position.set(0, 1.0, 6.2);
        grp.add(ring);
        this._shoeAuraRings.push({ mesh: ring, mat: rMat, phase: mi * 1.2, idx: 0 });

        const emCount = _isMobGpu ? 5 : 9;
        for (let ei = 0; ei < emCount; ei++) {
          const eMat = new THREE.SpriteMaterial({
            map: auraTex,
            color: ei % 3 === 0 ? 0xff5a3c : (ei % 3 === 1 ? 0xff1832 : 0xd90a2a),
            transparent: true,
            opacity: 0.76,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            sizeAttenuation: true
          });
          const sp = new THREE.Sprite(eMat);
          const baseScale = 12.2 + (ei % 3) * 3.8;
          sp.scale.set(baseScale, baseScale * 1.22, 1);
          grp.add(sp);
          this._shoeAuraMotes.push({
            sprite: sp, mat: eMat, baseScale,
            phase: mi * 1.7 + ei * (Math.PI * 2 / emCount),
            ang: (Math.PI * 2 * ei) / emCount,
            radX: 5.2 + (ei % 2) * 1.6,
            radZ: 10.6 + (ei % 3) * 2.4,
            zCenter: 6.2,
            speed: 0.95 + (ei % 3) * 0.28,
            riseSpd: 0.88 + (ei % 2) * 0.32
          });
        }
      }

      mount.add(grp);
      this._shoeGroups.push(grp);
    });

    this._shoeEffectTime = 0;
    this.updateShoeEffects(0.016);
  }

  updateShoeEffects(dt) {
    if (!this._shoeGroups || !this._shoeGroups.length) return;
    if (!this._shoeSparkleMotes.length && !this._shoeAuraMotes.length && !this._shoeAuraRings.length) return;
    this._shoeEffectTime = (this._shoeEffectTime || 0) + dt;
    const t = this._shoeEffectTime;

    for (let i = 0; i < this._shoeSparkleMotes.length; i++) {
      const m = this._shoeSparkleMotes[i];
      const ang = m.phase + t * m.speed;
      m.sprite.position.set(
        Math.cos(ang) * m.radX,
        m.yBase + Math.sin(ang * 1.7) * 2.4,
        6.2 + Math.sin(ang) * m.radZ
      );
      const tw = Math.pow(Math.max(0, Math.sin(t * m.twinkleSpd + m.phase * 2.0)), 2.0);
      const s = m.baseScale * (0.35 + tw * 1.15);
      m.sprite.scale.set(s, s, 1);
      m.mat.rotation = m.phase + tw * 0.4;
      m.mat.opacity = 0.25 + tw * 0.75;
    }

    for (let i = 0; i < this._shoeAuraDiscs.length; i++) {
      const d = this._shoeAuraDiscs[i];
      const pulse = 0.88 + 0.16 * Math.sin(t * 4.2 + d.phase);
      d.mesh.scale.set(pulse, 1, pulse);
      d.mat.opacity = 0.50 + 0.28 * Math.sin(t * 5.0 + d.phase);
    }

    for (let i = 0; i < this._shoeAuraRings.length; i++) {
      const r = this._shoeAuraRings[i];
      const cyc = (t * 0.72 + r.phase * 0.35) % 1.0;
      const expand = 0.68 + cyc * 0.72;
      r.mesh.scale.set(expand, 1.0, expand);
      r.mesh.position.y = 1.1 + cyc * 2.2;
      r.mat.opacity = Math.sin(cyc * Math.PI) * 0.75;
    }

    for (let i = 0; i < this._shoeAuraMotes.length; i++) {
      const m = this._shoeAuraMotes[i];
      const cyc = (t * m.riseSpd + m.phase * 0.21) % 1.0;
      const swirl = m.ang + t * m.speed + cyc * 1.1;
      m.sprite.position.set(
        Math.cos(swirl) * m.radX * (1.0 - cyc * 0.22),
        2.8 + cyc * 22.0,
        m.zCenter + Math.sin(swirl) * m.radZ * (1.0 - cyc * 0.18)
      );
      const env = Math.sin(cyc * Math.PI);
      const s = m.baseScale * (0.65 + env * 0.55);
      m.sprite.scale.set(s, s * 1.25, 1);
      m.mat.opacity = env * 0.68;
    }
  }

  applyRacketVisual(spec) {
    if (!this.racketMesh || !spec) return;
    const tier = spec.tier || 'GAME';
    const rPal = getRacketVisualPalette(spec);
    // Tier-calibrated PBR glossy metallic sheen (MYTHIC = mirror-glossy chrome + emissive glow + live sparkles!)
    const pbr = {
      GAME:    { metal: 0.16, rough: 0.48, frameEm: 0.00, accEm: 0.00, strEm: 0.00, sparkles: 0 },
      TOUR:    { metal: 0.34, rough: 0.34, frameEm: 0.00, accEm: 0.08, strEm: 0.00, sparkles: 0 },
      PRO:     { metal: 0.56, rough: 0.24, frameEm: 0.04, accEm: 0.18, strEm: 0.04, sparkles: 0 },
      LIMITED: { metal: 0.72, rough: 0.18, frameEm: 0.10, accEm: 0.36, strEm: 0.10, sparkles: 4 },
      LEGEND:  { metal: 0.86, rough: 0.13, frameEm: 0.16, accEm: 0.62, strEm: 0.18, sparkles: 7 },
      MYTHIC:  { metal: 0.94, rough: 0.08, frameEm: 0.24, accEm: 1.05, strEm: 0.32, sparkles: 12 }
    }[tier] || { metal: 0.16, rough: 0.48, frameEm: 0, accEm: 0, strEm: 0, sparkles: 0 };

    this._racketTier = tier;
    this._racketBaseStrEm = pbr.strEm;

    this.racketMesh.traverse(o => {
      if (!o.isMesh || !o.material) return;
      if (!o.userData.clonedRktMat) {
        o.material = o.material.clone();
        o.userData.clonedRktMat = true;
      }
      const mn = (o.material.name || '').toLowerCase();
      if (mn.includes('stringbed')) {
        o.material.color.setHex(rPal.stringHex);
        o.material.metalness = pbr.sparkles ? 0.22 : 0.0;
        o.material.roughness = pbr.sparkles ? 0.30 : 0.62;
        o.material.emissive = new THREE.Color(pbr.strEm > 0 ? rPal.stringHex : 0x35f5c6);
        o.material.emissiveIntensity = pbr.strEm;
        this.stringBedMat = o.material;
      } else if (mn.includes('grip')) {
        o.material.color.setHex(rPal.gripHex);
        o.material.metalness = tier === 'MYTHIC' ? 0.24 : 0.04;
        o.material.roughness = tier === 'MYTHIC' ? 0.44 : 0.78;
        o.material.emissive.setHex(0x000000);
        o.material.emissiveIntensity = 0.0;
      } else if (mn.includes('gold')) {
        o.material.color.setHex(rPal.accentHex);
        o.material.metalness = Math.min(1, pbr.metal + 0.08);
        o.material.roughness = Math.max(0.06, pbr.rough - 0.03);
        o.material.emissive.setHex(rPal.accentHex);
        o.material.emissiveIntensity = pbr.accEm;
      } else if (mn.includes('crimson')) {
        o.material.color.setHex(rPal.secHex);
        o.material.metalness = pbr.metal;
        o.material.roughness = pbr.rough;
        o.material.emissive.setHex(rPal.secHex);
        o.material.emissiveIntensity = pbr.frameEm * 0.9;
      } else {
        // Keep frame color 100% faithful to Store photo (emissive matches frameHex, NEVER washes out!)
        o.material.color.setHex(rPal.frameHex);
        o.material.metalness = pbr.metal;
        o.material.roughness = pbr.rough;
        o.material.emissive.setHex(rPal.frameHex);
        o.material.emissiveIntensity = pbr.frameEm;
      }
      o.material.needsUpdate = true;
    });

    // Attach / refresh delicate crisp 4/8-point starburst glint sprites around racket head for LIMITED / LEGEND / MYTHIC!
    if (this._sparkleGroup) {
      this.racketMesh.remove(this._sparkleGroup);
      this._sparkleGroup.traverse(c => {
        if (c.isSprite && c.material) c.material.dispose();
        else if (c.isMesh) {
          if (c.geometry) c.geometry.dispose();
          if (c.material) c.material.dispose();
        }
      });
      this._sparkleGroup = null;
      this._sparkleMotes = [];
    }
    if (pbr.sparkles > 0) {
      AthleteActor._ensureStarGlintTex();
      const grp = new THREE.Group();
      grp.name = 'RacketSparkleAura';
      const motes = [];
      const colAccent = new THREE.Color(rPal.accentHex || 0xffd65a);
      const colWhite = new THREE.Color(0xffffff);
      const count = tier === 'MYTHIC' ? 14 : (tier === 'LEGEND' ? 9 : 5);
      for (let i = 0; i < count; i++) {
        const mat = new THREE.SpriteMaterial({
          map: AthleteActor._starGlintTex,
          color: i % 3 === 0 ? colAccent : colWhite,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          sizeAttenuation: true
        });
        const sp = new THREE.Sprite(mat);
        const baseScale = (tier === 'MYTHIC' ? 0.082 : 0.064) * (i % 4 === 0 ? 1.45 : (i % 2 === 0 ? 0.92 : 0.58));
        sp.scale.set(baseScale, baseScale, 1);
        grp.add(sp);
        motes.push({
          sprite: sp, mat, baseScale,
          phase: (Math.PI * 2 * i) / count + i * 0.73,
          radX: 0.095 + (i % 3) * 0.022,
          radZ: 0.125 + (i % 2) * 0.028,
          speed: (tier === 'MYTHIC' ? 1.9 : 1.25) + (i % 3) * 0.35,
          twinkleSpd: 3.4 + (i % 4) * 1.15,
          zOff: -0.45 + ((i % 5) - 2) * 0.042,
          onShaft: i === count - 1
        });
      }
      this.racketMesh.add(grp);
      this._sparkleGroup = grp;
      this._sparkleMotes = motes;
      this._sparkleTime = 0;
      this.updateRacketSparkles(0.016);
    }
  }

  updateRacketSparkles(dt) {
    if (!this._sparkleMotes || this._sparkleMotes.length === 0) return;
    this._sparkleTime = (this._sparkleTime || 0) + dt;
    const t = this._sparkleTime;
    for (let i = 0; i < this._sparkleMotes.length; i++) {
      const m = this._sparkleMotes[i];
      if (!m.sprite) continue;
      if (m.onShaft) {
        m.sprite.position.set(0.012, 0.015, -0.22 + Math.sin(t * 1.6) * 0.08);
      } else {
        const ang = m.phase + t * m.speed;
        m.sprite.position.set(Math.cos(ang) * m.radX, Math.sin(ang * 1.5) * 0.028, m.zOff + Math.sin(ang) * m.radZ * 0.62);
      }
      const tw = Math.pow(Math.max(0, Math.sin(t * m.twinkleSpd + m.phase * 2.1)), 2.2);
      const s = m.baseScale * (0.28 + tw * 1.18);
      m.sprite.scale.set(s, s, 1);
      m.mat.rotation = m.phase + tw * 0.35;
      m.mat.opacity = 0.20 + tw * 0.80;
    }
  }

  disposeCustomResources() {
    // 1. Release Three.js AnimationMixer internal skeleton/property-binding cache (major restart leak!)
    if (this.mixer) {
      this.mixer.stopAllAction();
      this.mixer.uncacheRoot(this.root);
    }
    // 2. Dispose custom cloned textures, materials & per-actor accessory geometries
    this.root.traverse(o => {
      if (!o.isMesh) return;
      if (o.userData.origMap && o.material && o.material.map && o.material.map !== o.userData.origMap) {
        o.material.map.dispose();
        o.material.dispose();
      } else if (o.userData.clonedRktMat && o.material) {
        o.material.dispose();
      }
    });
    const disposeGroup = (g) => {
      if (!g) return;
      g.traverse(c => {
        if (c.isMesh) {
          if (c.geometry) c.geometry.dispose();
          if (c.material) {
            if (Array.isArray(c.material)) c.material.forEach(m => m && m.dispose());
            else c.material.dispose();
          }
        }
      });
    };
    disposeGroup(this.headbandGroup);
    disposeGroup(this.glassesGroup);
    if (this.wristbandMeshes) this.wristbandMeshes.forEach(w => { if (w && w.geometry) w.geometry.dispose(); if (w && w.material) w.material.dispose(); });
    if (this.ankleWrapMeshes) this.ankleWrapMeshes.forEach(aw => { if (aw && aw.geometry) aw.geometry.dispose(); if (aw && aw.material) aw.material.dispose(); });
    if (this.armSleeveMesh) { if (this.armSleeveMesh.geometry) this.armSleeveMesh.geometry.dispose(); if (this.armSleeveMesh.material) this.armSleeveMesh.material.dispose(); }
    if (this.kneeBraceMesh) { if (this.kneeBraceMesh.geometry) this.kneeBraceMesh.geometry.dispose(); if (this.kneeBraceMesh.material) this.kneeBraceMesh.material.dispose(); }
    if (this.blobShadow) {
      if (this.blobShadow.geometry) this.blobShadow.geometry.dispose();
      if (this.blobShadow.material) {
        if (this.blobShadow.material.map) this.blobShadow.material.map.dispose();
        this.blobShadow.material.dispose();
      }
    }
    if (this._sparkleGroup) {
      this._sparkleGroup.traverse(c => {
        if (c.isSprite && c.material) c.material.dispose();
        else if (c.isMesh) {
          if (c.geometry) c.geometry.dispose();
          if (c.material) c.material.dispose();
        }
      });
      this._sparkleGroup = null;
      this._sparkleMotes = [];
    }
    this._clearShoeVisuals();
    this._strippedGeos = [];
  }

  applyCustomAppearance(custom) {
    if (!custom) return;
    this.dominantHand = custom.dominantHand === 'L' ? 'L' : 'R';
    const handMirror = this.dominantHand === 'L' ? -1 : 1;
    const hScale = THREE.MathUtils.clamp((custom.heightCm || 178) / 178, 0.89, 1.13);
    const bScale = THREE.MathUtils.clamp(custom.build || 1.0, 0.88, 1.14) * hScale;
    const shScale = THREE.MathUtils.clamp(custom.shoulderScale || 1.0, 0.90, 1.10);
    // True geometric mirror for Left-Handed pro athletes (racket in real Left hand, mirrored FH/BH pivots & serve hand!)
    this.root.scale.set(bScale * shScale * handMirror, hScale, bScale);

    if (this.headbandGroup) this.headbandGroup.visible = custom.headband !== false;
    if (this.headbandMat && custom.headbandHex) this.headbandMat.color.set(custom.headbandHex);
    if (this.glassesGroup) this.glassesGroup.visible = !!custom.glasses;
    if (this.glassesFrameMat && custom.glassesHex) this.glassesFrameMat.color.set(custom.glassesHex);
    if (this.glassesLensMat && custom.glassesHex) this.glassesLensMat.color.set(custom.glassesHex);
    this.wristbandMeshes.forEach(w => { w.visible = !!custom.wristbands; });
    if (this.wristbandMat && custom.wristbandHex) this.wristbandMat.color.set(custom.wristbandHex);
    if (this.armSleeveMesh) {
      this.armSleeveMesh.visible = !!custom.armSleeve;
      if (custom.sleeveHex && this.armSleeveMesh.material) this.armSleeveMesh.material.color.set(custom.sleeveHex);
    }
    if (this.kneeBraceMesh) {
      this.kneeBraceMesh.visible = !!custom.kneeBrace;
      if (custom.kneeHex && this.kneeBraceMesh.material) this.kneeBraceMesh.material.color.set(custom.kneeHex);
    }
    if (this.ankleWrapMeshes) {
      this.ankleWrapMeshes.forEach(aw => { aw.visible = !!custom.ankleWrap; });
      if (this.ankleWrapMat && custom.ankleHex) this.ankleWrapMat.color.set(custom.ankleHex);
    }

    this.root.traverse(o => {
      if (!o.isMesh || !o.material || !o.material.map || !o.material.map.image) return;
      if (!o.userData.origMap) {
        o.userData.origMap = o.material.map;
        o.userData.origMat = o.material;
      }
    });

    const wantJersey = !!custom.jerseyHex;
    const wantShorts = !!custom.shortsHex;
    const wantHair = !!custom.hairHex;
    const skinPreset = CUSTOM_SKINS[custom.skinIdx || 0] || CUSTOM_SKINS[0];
    const wantSkin = (custom.skinIdx || 0) !== 0;
    if (!wantJersey && !wantShorts && !wantHair && !wantSkin) {
      // Restore original unmodified texture when resetting back to default!
      this.root.traverse(o => {
        if (!o.isMesh || !o.userData.origMat) return;
        if (o.material !== o.userData.origMat) {
          o.material = o.userData.origMat;
          o.material.needsUpdate = true;
        }
      });
      return;
    }
    const jCol = wantJersey ? new THREE.Color(custom.jerseyHex) : null;
    const shCol = wantShorts ? new THREE.Color(custom.shortsHex) : null;
    const hrCol = wantHair ? new THREE.Color(custom.hairHex) : null;

    this.root.traverse(o => {
      if (!o.isMesh || !o.userData.origMap || !o.userData.origMap.image) return;
      const origMap = o.userData.origMap;
      const img = origMap.image;
      if (!img || !img.width || !img.height) return;
      try {
        const w = Math.min(512, img.width), h = Math.min(512, img.height);
        const cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        const ctx = cv.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        const idata = ctx.getImageData(0, 0, w, h);
        const d = idata.data;
        const jr = jCol ? jCol.r : 1, jg = jCol ? jCol.g : 1, jb = jCol ? jCol.b : 1;
        const shr = shCol ? shCol.r : 1, shg = shCol ? shCol.g : 1, shb = shCol ? shCol.b : 1;
        const hrr = hrCol ? hrCol.r : 1, hrg = hrCol ? hrCol.g : 1, hrb = hrCol ? hrCol.b : 1;
        const matName = ((o.name || '') + ' ' + ((o.userData.origMat && o.userData.origMat.name) || '')).toLowerCase();
        const isHairMesh = matName.includes('hair');
        const isShortsMesh = matName.includes('short') || matName.includes('pant') || matName.includes('bottom');
        const [sr, sg, sb] = skinPreset.mul;
        for (let i = 0; i < d.length; i += 4) {
          const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
          const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
          const diff = mx - mn;
          const sat = mx > 0.001 ? diff / mx : 0;
          let hue = 0;
          if (diff > 0.001) {
            if (mx === r) hue = ((g - b) / diff + (g < b ? 6 : 0)) * 60;
            else if (mx === g) hue = ((b - r) / diff + 2) * 60;
            else hue = ((r - g) / diff + 4) * 60;
          }
          const isSkinTone = (
            ((hue >= 0 && hue <= 44) || hue >= 342) &&
            r >= g * 0.96 && g >= b * 0.92 &&
            sat >= 0.08 && sat <= 0.68 &&
            mx >= 0.14 && mx <= 0.96
          );
          // Exclude bright yellow gold jersey on Female_Gold (high saturation + vivid yellow-gold) while protecting shadowed brown skin!
          const isVividGold = (hue >= 36 && hue <= 60 && sat > 0.56 && mx > 0.52 && b < 0.30);
          const isJersey = (!isSkinTone || isVividGold) && sat > 0.38 && mx > 0.24;
          const isDarkFabric = !isSkinTone && !isJersey && mx <= 0.26 && sat < 0.36;
          const isHairDark = !isSkinTone && !isJersey && mx < 0.13 && sat < 0.42;
          if (wantJersey && isJersey) {
            const lum = Math.min(1.25, 0.28 + mx * 0.85);
            d[i]     = Math.min(255, Math.round(jr * lum * 255));
            d[i + 1] = Math.min(255, Math.round(jg * lum * 255));
            d[i + 2] = Math.min(255, Math.round(jb * lum * 255));
          } else if (wantHair && isHairMesh && isHairDark) {
            const lum = Math.min(1.0, 0.34 + mx * 2.1);
            d[i]     = Math.min(255, Math.round(hrr * lum * 255));
            d[i + 1] = Math.min(255, Math.round(hrg * lum * 255));
            d[i + 2] = Math.min(255, Math.round(hrb * lum * 255));
          } else if (wantShorts && !isHairMesh && (isShortsMesh || isDarkFabric)) {
            const lum = Math.min(1.02, 0.72 + mx * 1.15);
            d[i]     = Math.min(255, Math.round(shr * lum * 255));
            d[i + 1] = Math.min(255, Math.round(shg * lum * 255));
            d[i + 2] = Math.min(255, Math.round(shb * lum * 255));
          } else if (wantHair && !wantShorts && !isShortsMesh && isHairDark) {
            const lum = Math.min(1.0, 0.30 + mx * 2.2);
            d[i]     = Math.min(255, Math.round(hrr * lum * 255));
            d[i + 1] = Math.min(255, Math.round(hrg * lum * 255));
            d[i + 2] = Math.min(255, Math.round(hrb * lum * 255));
          } else if (wantSkin && isSkinTone && !isVividGold) {
            d[i]     = Math.min(255, Math.round(d[i] * sr));
            d[i + 1] = Math.min(255, Math.round(d[i + 1] * sg));
            d[i + 2] = Math.min(255, Math.round(d[i + 2] * sb));
          }
        }
        ctx.putImageData(idata, 0, 0);
        const tex = new THREE.CanvasTexture(cv);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.flipY = origMap.flipY;
        tex.needsUpdate = true;
        if (o.material === o.userData.origMat) {
          o.material = o.userData.origMat.clone();
        } else if (o.material && o.material.map && o.material.map !== origMap) {
          o.material.map.dispose();
        }
        o.material.map = tex;
        o.material.needsUpdate = true;
      } catch {}
    });
  }

  playAnim(name, fade = 0.1, timeScale = 1.2) {
    // Locomotion loops are smoothly driven by updateLocomotionBlendTree — never hard-reset mid-stride!
    if (this.locoNames && this.locoNames.includes(name)) {
      if (this.activeOneShotBase) {
        this.activeOneShotBase.fadeOut(Math.max(0.08, fade));
        this.activeOneShotBase = null;
      }
      this.currentAction = this.actions[name] || this.actions['ReadyIdle'];
      this.currentActionName = name;
      return;
    }
    const next = this.actions[name] || this.actions['ReadyIdle'];
    if (!next) return;
    if (this.activeOneShotBase && this.activeOneShotBase !== next) {
      this.activeOneShotBase.fadeOut(Math.max(0.06, fade));
    }
    next.reset();
    next.setEffectiveTimeScale(timeScale);
    next.setEffectiveWeight(1);
    next.fadeIn(Math.max(0.05, fade));
    next.play();
    this.activeOneShotBase = next;
    this.oneShotTimer = (name === 'Celebrate') ? 999 : ((next.getClip().duration || 0.45) / Math.max(0.25, timeScale));
    this.oneShotElapsed = 0;
    this.currentAction = next;
    this.currentActionName = name;
  }

  _dampAngle(cur, tgt, lambda, dt) {
    let diff = tgt - cur;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return cur + diff * (1 - Math.exp(-lambda * dt));
  }

  updateLocomotionBlendTree(dt, speedRatio) {
    // Project world velocity into athlete's local forward (+fwd) and left (+side) axes
    const fwdSign = this.teamSide < 0 ? 1 : -1;
    const maxS = Math.max(0.1, this.attrs.moveSpeed);
    const localFwd = THREE.MathUtils.clamp((this.vel.z * fwdSign) / maxS, -1.2, 1.2);
    const localLeft = THREE.MathUtils.clamp((this.vel.x * fwdSign) / maxS, -1.2, 1.2);
    const moveMag = Math.min(1, Math.hypot(localFwd, localLeft));

    // CRITICAL FIX: Release finished one-shots (especially SplitStep!) — clampWhenFinished keeps Three.js isRunning()===true forever!
    if (this.activeOneShotBase && !this.isFullBodyAnim) {
      const clipName = this.activeOneShotBase.getClip().name;
      if (clipName !== 'Celebrate') {
        this.oneShotElapsed = (this.oneShotElapsed || 0) + dt;
        this.oneShotTimer = Math.max(0, (this.oneShotTimer || 0) - dt);
        const cancelSplitForRun = (clipName === 'SplitStep' && moveMag > 0.22 && this.oneShotElapsed >= 0.08);
        if (this.oneShotTimer <= 0 || cancelSplitForRun) {
          this.activeOneShotBase.fadeOut(0.08);
          this.activeOneShotBase = null;
          this.oneShotTimer = 0;
        }
      }
    }

    const targetLayer = (this.isFullBodyAnim || this.isJumping || this.activeOneShotBase) ? 0.0 : 1.0;
    this.locoLayerWeight = THREE.MathUtils.damp(this.locoLayerWeight, targetLayer, 16, dt);

    let tIdle = 1.0, tFwd = 0, tBack = 0, tLeft = 0, tRight = 0;
    if (moveMag > 0.05) {
      const aF = Math.max(0, localFwd);
      const aB = Math.max(0, -localFwd);
      const aL = Math.max(0, localLeft);
      const aR = Math.max(0, -localLeft);
      const sum = aF + aB + aL + aR + 1e-5;
      const runW = THREE.MathUtils.smoothstep(moveMag, 0.05, 0.26);
      tIdle = 1.0 - runW;
      tFwd = (aF / sum) * runW;
      tBack = (aB / sum) * runW;
      tLeft = (aL / sum) * runW;
      tRight = (aR / sum) * runW;
    }

    const targets = { ReadyIdle: tIdle, RunForward: tFwd, RunBackward: tBack, StrafeLeft: tLeft, StrafeRight: tRight };
    // Match leg cycle speed directly to real court travel speed + phase-lock all 4 directions (ZERO skating/gliding!)
    const actualSpd = Math.hypot(this.vel.x, this.vel.z);
    const legSpd = THREE.MathUtils.clamp(actualSpd / 2.25, 0.85, 2.55);
    const moveCycleDur = (this.actions['RunForward'] && this.actions['RunForward'].getClip().duration) || 0.80;
    if (moveMag > 0.05) {
      this.locoCycleTime = (this.locoCycleTime + dt * legSpd) % moveCycleDur;
    }
    let bestName = 'ReadyIdle', bestW = -1;
    for (const ln of this.locoNames) {
      this.locoWeights[ln] = THREE.MathUtils.damp(this.locoWeights[ln], targets[ln], 16, dt);
      const act = this.actions[ln];
      if (!act) continue;
      if (!act.isRunning()) act.play();
      act.paused = false;
      act.enabled = true;
      const effW = this.locoWeights[ln] * this.locoLayerWeight;
      act.setEffectiveWeight(effW);
      if (ln === 'ReadyIdle') {
        act.setEffectiveTimeScale(1.0);
      } else {
        act.setEffectiveTimeScale(0.0);
        act.time = this.locoCycleTime;
      }
      if (this.locoWeights[ln] > bestW) { bestW = this.locoWeights[ln]; bestName = ln; }
    }
    if (!this.isFullBodyAnim && !this.isJumping && !this.activeOneShotBase) {
      this.currentActionName = bestName;
      this.currentAction = this.actions[bestName] || this.actions['ReadyIdle'];
    }
  }

  playUpperAnim(name, fade = 0.06, timeScale = 1.35) {
    const next = this.upperActions[name] || this.upperActions['ReadyIdle'];
    if (!next) return;
    if (next === this.currentUpperAction && name === 'ReadyIdle') return;
    next.reset();
    next.setEffectiveTimeScale(timeScale);
    next.setEffectiveWeight(1);
    next.play();
    if (this.currentUpperAction && this.currentUpperAction !== next) {
      this.currentUpperAction.crossFadeTo(next, fade, false);
    }
    this.currentUpperAction = next;
    this.currentUpperActionName = name;
  }

  setGrip(mode = 'ready') {
    const q = this.gripQuats[mode] || this.gripQuats.ready;
    this.targetGripQuat.copy(q);
  }

  playStrokeAnim(name, fullBody = false, timeScale = 1.38, gripMode = 'forehand', shotKey = null, startFromAirApex = false) {
    // Always play Backhand / JumpBackhand clips FULL-BODY so the Hips 90–170° back-to-net pivot is never masked out!
    if (name && (name.startsWith('Backhand') || name === 'JumpBackhand')) fullBody = true;
    this.setGrip(gripMode);
    let act = null;
    let impactDelay = 0.14;
    const prof = shotKey ? SWING_TIMING[shotKey] : null;
    if (fullBody) {
      this.isFullBodyAnim = true;
      act = this.actions[name] || this.actions['ReadyIdle'];
      if (act && prof) {
        const dynTs = THREE.MathUtils.clamp((act.getClip().duration * prof.clipImpactRatio) / prof.desiredImpactTime, 1.15, 2.25);
        timeScale = dynTs;
        impactDelay = prof.desiredImpactTime;
      }
      const clipDur = act ? (act.getClip().duration / Math.max(0.5, timeScale)) : 0.56;
      this.fullBodyTimer = THREE.MathUtils.clamp(clipDur * 0.92, 0.44, 0.72);
      this.playAnim(name, startFromAirApex ? 0.04 : 0.06, timeScale);
      if (startFromAirApex && act) {
        // Player already leaped via JumpPrepCoil -> skip ground crouch and strike straight from mid-air apex!
        act.time = act.getClip().duration * 0.24;
        impactDelay = Math.max(0.065, impactDelay * 0.56);
        this.fullBodyTimer = Math.max(0.32, this.fullBodyTimer * 0.72);
      }
    } else {
      this.isFullBodyAnim = false;
      if (this.activeOneShotBase && this.activeOneShotBase.getClip().name !== 'Celebrate') {
        this.activeOneShotBase.fadeOut(0.06);
        this.activeOneShotBase = null;
        this.oneShotTimer = 0;
      }
      act = this.upperActions[name] || this.upperActions['ReadyIdle'];
      if (act && prof) {
        const dynTs = THREE.MathUtils.clamp((act.getClip().duration * prof.clipImpactRatio) / prof.desiredImpactTime, 1.15, 2.25);
        timeScale = dynTs;
        impactDelay = prof.desiredImpactTime;
      }
      this.playUpperAnim(name, 0.06, timeScale);
    }
    this.activeSwingAction = act;
    this.activeSwingFollowSpeed = prof ? prof.followThrough : 1.15;
    this.activeSwingImpactLeft = impactDelay;
    return impactDelay;
  }

  closeRightHandFingers() {
    for (let i = 0; i < this.fingerBones.length; i++) this.fingerBones[i].quaternion.copy(this.fingerBones[i].userData.gripQ);
    for (let i = 0; i < this.thumbBones.length; i++) this.thumbBones[i].quaternion.copy(this.thumbBones[i].userData.gripQ);
    if (this.isHoldingServeShuttle) {
      for (let i = 0; i < this.leftFingerBones.length; i++) this.leftFingerBones[i].quaternion.copy(this.leftFingerBones[i].userData.pinchQ);
      for (let i = 0; i < this.leftThumbBones.length; i++) this.leftThumbBones[i].quaternion.copy(this.leftThumbBones[i].userData.pinchQ);
    } else {
      for (let i = 0; i < this.leftFingerBones.length; i++) this.leftFingerBones[i].quaternion.copy(this.leftFingerBones[i].userData.gripQ);
      for (let i = 0; i < this.leftThumbBones.length; i++) this.leftThumbBones[i].quaternion.copy(this.leftThumbBones[i].userData.restQ);
    }
  }

  // UNIFIED BWF DOMINANT-HAND BACKHAND RULE:
  // A shot is BACKHAND ONLY when the shuttle is pressured onto the non-dominant side of the athlete:
  //   • Right-handed ('R'): dominant = RIGHT (-X for player), non-dominant = LEFT (+X for player).
  //   • Left-handed  ('L'): dominant = LEFT  (+X for player), non-dominant = RIGHT (-X for player).
  // Key rules:
  //   1. Shuttle pushed to the NON-DOMINANT half of the court (> +0.28m):
  //        ALWAYS Backhand (auto back-to-net pivot regardless of left/right target aim!),
  //        UNLESS the player specifically ran ALL the way around behind it first (shuttle >= 0.28m on dominant side!).
  //   2. Shuttle on the DOMINANT half of the court (< -0.28m):
  //        ALWAYS Forehand (even if aiming cross-court or slightly overshooting!).
  //   3. Narrow center corridor (-0.28..+0.28m):
  //        Forehand preference unless shuttle sits clearly (> 0.22m) on the non-dominant side.
  isShuttleBackhand(shuttleWorldPos) {
    if (!shuttleWorldPos) return false;
    const fwdSign = this.teamSide < 0 ? 1 : -1;
    const handSign = this.dominantHand === 'L' ? -1 : 1;
    const nonDomCourtX = shuttleWorldPos.x * fwdSign * handSign;
    const nonDomRelX = (shuttleWorldPos.x - this.root.position.x) * fwdSign * handSign;
    if (nonDomCourtX > 0.28) return nonDomRelX > -0.28;
    if (nonDomCourtX < -0.28) return nonDomRelX > 0.65;
    return nonDomRelX > 0.22;
  }

  updatePreSwingGrip(shuttleWorldPos) {
    if (this.isSwinging || !shuttleWorldPos) return;
    this.setGrip(this.isShuttleBackhand(shuttleWorldPos) ? 'backhand' : 'forehand');
  }

  faceShotDirection(targetLandingPos, isBackhand) {
    if (isBackhand) {
      // Backhand auto-turns full body back-to-net symmetrically regardless of aiming left or right!
      this.targetBodyRotY = this.baseRotY;
      this.targetSpineTwistY = 0;
      return;
    }
    const dx = targetLandingPos.x - this.root.position.x;
    const dz = targetLandingPos.z - this.root.position.z;
    const raw = Math.atan2(dx, dz);
    let diff = raw - this.baseRotY;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const maxTurn = THREE.MathUtils.degToRad(24);
    const clamped = THREE.MathUtils.clamp(diff, -maxTurn, maxTurn);
    this.targetBodyRotY = this.baseRotY + clamped;
    this.targetSpineTwistY = clamped * 0.40;
  }

  resetBodyOrientation(shuttlePos) {
    if (shuttlePos) {
      const dx = shuttlePos.x - this.root.position.x;
      const dz = shuttlePos.z - this.root.position.z;
      let diff = Math.atan2(dx, dz) - this.baseRotY;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const maxSubtle = THREE.MathUtils.degToRad(14);
      this.targetBodyRotY = this.baseRotY + THREE.MathUtils.clamp(diff, -maxSubtle, maxSubtle);
    } else {
      this.targetBodyRotY = this.baseRotY;
    }
    this.targetSpineTwistY = 0;
  }

  // Authentic footwork recovery plant after hitting deep baseline clears, net lunges, backhands, or jump smashes.
  // Higher moveSpeed (from RPG Speed stat & pro shoes!) significantly shortens recovery time!
  triggerRecoveryDelay(sPos, shotType, isBackhand = false) {
    const absZ = Math.abs(sPos.z);
    let baseDelay = 0.06;
    if (shotType === 'DiveRescue') baseDelay = 0.28;
    else if (shotType === 'NetShot' || shotType === 'Lift') baseDelay = 0.17;
    else if (shotType === 'JumpSmash') baseDelay = 0.20;
    else if (absZ >= 4.75) baseDelay = 0.17;
    else if (absZ <= 2.15) baseDelay = 0.13;
    if (isBackhand) baseDelay += 0.04;
    // Scale down recovery time smoothly as Speed stat / pro shoes grow (4.0 m/s -> 1.0x, 7.2+ m/s -> 0.52x!)
    const spdFactor = THREE.MathUtils.clamp((this.attrs.moveSpeed - 4.0) / 3.2, 0, 1);
    this.recoveryLockTimer = Math.max(this.recoveryLockTimer || 0, baseDelay * THREE.MathUtils.lerp(1.0, 0.52, spdFactor));
  }

  startSwingAssist(shuttlePos, shuttleVel, vt, impactDelay, assistLevel = 0.0) {
    const p = { x: shuttlePos.x, y: shuttlePos.y, z: shuttlePos.z };
    const v = { x: shuttleVel.x, y: shuttleVel.y, z: shuttleVel.z };
    const dragC = GRAVITY / (vt * vt);
    let t = 0;
    while (t < impactDelay) {
      const step = Math.min(0.01, impactDelay - t);
      stepShuttle(p, v, step, dragC);
      if (p.y < 0.05) { p.y = 0.05; break; }
      t += step;
    }
    // Realistic subtle contact snap only (no 1.65m teleport across the court!)
    const maxAssist = THREE.MathUtils.lerp(0.16, 0.42, assistLevel);
    const reachR = 0.72;
    const cx = this.root.position.x, cz = this.root.position.z;
    const dx = p.x - cx, dz = p.z - cz;
    const dist = Math.hypot(dx, dz);
    if (dist > maxAssist + reachR || dist <= reachR) {
      this.swingAssistActive = false;
      return;
    }
    const moveDist = dist - reachR;
    let tx = cx + (dx / dist) * moveDist;
    let tz = cz + (dz / dist) * moveDist;
    tx = THREE.MathUtils.clamp(tx, -3.9, 3.9);
    tz = this.teamSide < 0 ? Math.min(tz, -0.45) : Math.max(tz, 0.45);
    this.swingAssistStart.set(cx, 0, cz);
    this.swingAssistTarget.set(tx, 0, tz);
    this.swingAssistElapsed = 0;
    this.swingAssistDur = Math.max(0.08, impactDelay);
    this.swingAssistActive = true;
  }

  // Biomechanical overhead/jump arm correction:
  // Fixes twisted forearm keyframes in JumpPrepCoil/JumpSmash/JumpClear/JumpDrop/JumpDrive/ForehandOverhead
  // (cocked trophy pose snapped +92° behind neck; follow-through corkscrewed -66° axially!).
  correctOverheadArmPose() {
    const rA = this.rightArmBone, rF = this.rightForeArmBone, rH = this.rightHandBone;
    if (!rA || !rF || !rH || !rA.parent) return;

    const OH_FULL = new Set(['JumpPrepCoil', 'JumpSmash', 'JumpClear', 'JumpDrop', 'JumpDrive', 'ForehandOverhead']);
    let act = null, nm = null;
    if (this.activeOneShotBase && OH_FULL.has(this.activeOneShotBase.getClip().name) && this.activeOneShotBase.getEffectiveWeight() > 0.25) {
      act = this.activeOneShotBase;
      nm = act.getClip().name;
    } else if (!this.isFullBodyAnim && this.currentUpperAction && this.currentUpperActionName === 'ForehandOverhead' && this.currentUpperAction.getEffectiveWeight() > 0.25) {
      act = this.currentUpperAction;
      nm = 'ForehandOverhead';
    }
    if (!act || !nm) return;

    const dur = act.getClip().duration || 1;
    const f = THREE.MathUtils.clamp(act.time / dur, 0, 1);

    // Smooth trophy/cocked pose blend weight (zero pop entering or exiting!)
    let tw = 0;
    if (nm === 'JumpPrepCoil') {
      tw = THREE.MathUtils.smoothstep(f, 0.04, 0.18) * 0.94;
    } else {
      const rampIn = THREE.MathUtils.smoothstep(f, 0.06, 0.22);
      const rampOut = 1.0 - THREE.MathUtils.smoothstep(f, 0.36, 0.48);
      tw = rampIn * rampOut * 0.92;
    }

    const tw_mirrorSavedSX = this.root.scale.x;
    const tw_isMirrored = tw_mirrorSavedSX < 0;
    if (tw_isMirrored) {
      // Factor out negative-X mirror scale during quaternion IK/aim math so left-handed arms NEVER invert or break!
      this.root.scale.x = -tw_mirrorSavedSX;
      this.root.updateMatrixWorld(true);
    }

    const aimDir = (bone, child, lx, ly, lz, w) => {
      if (w <= 0.01) return;
      this.root.updateMatrixWorld(true);
      this._vDes.set(lx, ly, lz).normalize();
      this.root.getWorldQuaternion(this._qArm);
      this._vDes.applyQuaternion(this._qArm);
      bone.getWorldPosition(this._vArm);
      child.getWorldPosition(this._vHand);
      this._vCur.subVectors(this._vHand, this._vArm);
      if (this._vCur.lengthSq() < 1e-4) return;
      this._vCur.normalize();
      this._qDelta.setFromUnitVectors(this._vCur, this._vDes);
      this._qSlerp.slerpQuaternions(this._qId, this._qDelta, w);
      bone.parent.getWorldQuaternion(this._qParent);
      bone.getWorldQuaternion(this._qArm);
      this._qSlerp.multiply(this._qArm);
      bone.quaternion.copy(this._qParent.invert().multiply(this._qSlerp));
    };

    if (tw > 0.01) {
      // Iconic BWF jump trophy pose (Lee Chong Wei / Viktor Axelsen / Tago):
      // Right upper arm wide out to the side (~shoulder height, crisp open 90° "L")
      // Right forearm tall straight UP beside right shoulder (racket completely clear of head/ear)
      aimDir(rA, rF, -0.95, -0.14, -0.22, tw);
      aimDir(rF, rH, -0.14, 0.96, -0.16, tw);
      // Left non-racket balance arm swept wide out-left & UP-forward (open chest bow!)
      if (this.isJumping && this.leftArmBone && this.leftForeArmBone && this.leftHandBone) {
        aimDir(this.leftArmBone, this.leftForeArmBone, 0.80, 0.48, 0.24, tw * 0.95);
        aimDir(this.leftForeArmBone, this.leftHandBone, 0.68, 0.68, 0.22, tw * 0.95);
      }
    }

    // Smoothly eliminate impossible axial forearm twist & hyperextension across the whole overhead clip
    const cw = (nm === 'JumpPrepCoil') ? 1.0 : (THREE.MathUtils.smoothstep(f, 0.06, 0.14) * (1.0 - THREE.MathUtils.smoothstep(f, 0.86, 0.97)));
    if (cw > 0.01) {
      const maxForeY = THREE.MathUtils.degToRad(22);
      const clampedY = THREE.MathUtils.clamp(rF.rotation.y, -maxForeY, maxForeY);
      rF.rotation.y = THREE.MathUtils.lerp(rF.rotation.y, clampedY, cw);
      if (this.leftForeArmBone) {
        const lClampedY = THREE.MathUtils.clamp(this.leftForeArmBone.rotation.y, -maxForeY, maxForeY);
        this.leftForeArmBone.rotation.y = THREE.MathUtils.lerp(this.leftForeArmBone.rotation.y, lClampedY, cw);
      }
      if (nm !== 'JumpPrepCoil' && f >= 0.45) {
        const minZ = THREE.MathUtils.degToRad(-68);
        const maxZ = THREE.MathUtils.degToRad(-8);
        const clampedZ = THREE.MathUtils.clamp(rF.rotation.z, minZ, maxZ);
        rF.rotation.z = THREE.MathUtils.lerp(rF.rotation.z, clampedZ, cw);
      }
      rH.rotation.x = THREE.MathUtils.lerp(rH.rotation.x, THREE.MathUtils.clamp(rH.rotation.x, -0.22, 0.22), cw);
      rH.rotation.y = THREE.MathUtils.lerp(rH.rotation.y, THREE.MathUtils.clamp(rH.rotation.y, -0.22, 0.22), cw);
      rH.rotation.z = THREE.MathUtils.lerp(rH.rotation.z, THREE.MathUtils.clamp(rH.rotation.z, -0.18, 0.18), cw);
    }

    if (tw_isMirrored) {
      this.root.scale.x = tw_mirrorSavedSX;
      this.root.updateMatrixWorld(true);
    }
  }

  // Gentle single-bone damped shoulder aim (skip during full-body overhead/jump/dive clips so elbows NEVER twist!)
  applyRightArmIK() {
    if (this.ikTimer <= 0 || this.isFullBodyAnim || this.isJumping || !this.rightArmBone || !this.rightHandBone) return;
    const env = Math.sin(Math.min(1, this.ikTimer / 0.18) * Math.PI);
    if (env <= 0.02) return;
    const savedSX = this.root.scale.x;
    const isMirrored = savedSX < 0;
    const targetTmp = this._vArmTgt || (this._vArmTgt = new THREE.Vector3());
    targetTmp.copy(this.ikTargetWorld);
    if (isMirrored) {
      // Un-mirror world target across actor's local YZ plane before solving right-handed shoulder IK!
      this.root.scale.x = -savedSX;
      this.root.updateMatrixWorld(true);
      this.root.worldToLocal(targetTmp);
      targetTmp.x = -targetTmp.x;
      this.root.localToWorld(targetTmp);
    }
    const applyJoint = (bone, weight, maxRad) => {
      if (!bone || !bone.parent) return;
      this.root.updateMatrixWorld(true);
      bone.getWorldPosition(this._vArm);
      this.rightHandBone.getWorldPosition(this._vHand);
      this._vCur.subVectors(this._vHand, this._vArm).normalize();
      this._vDes.subVectors(targetTmp, this._vArm).normalize();
      if (this._vCur.lengthSq() < 0.01 || this._vDes.lengthSq() < 0.01) return;
      const dot = THREE.MathUtils.clamp(this._vCur.dot(this._vDes), -1, 1);
      const ang = Math.acos(dot);
      if (ang < 0.02 || ang > 1.85) return;
      const effBlend = Math.min(1, (maxRad / Math.max(ang, 1e-4))) * weight * env;
      this._qDelta.setFromUnitVectors(this._vCur, this._vDes);
      this._qSlerp.slerpQuaternions(this._qId, this._qDelta, effBlend);
      bone.parent.getWorldQuaternion(this._qParent);
      bone.getWorldQuaternion(this._qArm);
      this._qSlerp.multiply(this._qArm);
      bone.quaternion.copy(this._qParent.invert().multiply(this._qSlerp));
    };
    // Shoulder-only subtle aim — NEVER twist the forearm hinge joint unconstrained!
    applyJoint(this.rightArmBone, 0.14, THREE.MathUtils.degToRad(10));
    if (isMirrored) {
      this.root.scale.x = savedSX;
      this.root.updateMatrixWorld(true);
    }
  }

  triggerShaftFlex(shotType = 'Smash') {
    this.shaftFlexTimer = 0.28;
    if (shotType === 'JumpSmash') this.shaftFlexAmp = 18;
    else if (shotType === 'Smash') this.shaftFlexAmp = 13;
    else if (shotType === 'JumpClear' || shotType === 'JumpDrive') this.shaftFlexAmp = 11;
    else if (shotType === 'Drive' || shotType === 'Clear' || shotType === 'AttackClear') this.shaftFlexAmp = 8;
    else if (shotType === 'JumpDrop') this.shaftFlexAmp = 6;
    else this.shaftFlexAmp = 3.5;
    if (this.stringBedMat) {
      this.stringBedMat.emissive.setHex(shotType === 'JumpSmash' ? 0xff7b29 : (shotType === 'Smash' || shotType === 'JumpClear' ? 0xffd65a : 0x35f5c6));
      this.stringBedMat.emissiveIntensity = 2.6;
    }
  }

  triggerWristSnap(deg = 30, isBackhand = false) {
    this.wristSnapTimer = 0.26;
    this.wristSnapDur = 0.26;
    this.wristSnapDeg = deg;
    this.wristSnapBackhand = isBackhand;
  }

  applyWristSnap(dt) {
    if (this.wristSnapTimer <= 0 || !this.rightHandBone) return;
    this.wristSnapTimer = Math.max(0, this.wristSnapTimer - dt);
    const dur = this.wristSnapDur || 0.26;
    // Explosive fast crack (0.42 exponent) with juicy visible follow-through & smooth rebound!
    const prog = 1.0 - (this.wristSnapTimer / dur);
    const snapEnv = Math.sin(Math.pow(prog, 0.42) * Math.PI);
    const isBH = this.wristSnapBackhand;

    // 1. REAL BIOMECHANICAL POWER (Taufik Hidayat / Lee Zii Jia):
    //    Deep Forearm SUPINATION (+68..+78° backhand / -48° forehand — natural range is ~160°!)
    if (this.rightForeArmBone) {
      const faDeg = isBH
        ? Math.min(78, 42 + this.wristSnapDeg * 0.98)
        : Math.min(50, 22 + this.wristSnapDeg * 0.72);
      const faRad = THREE.MathUtils.degToRad(faDeg * snapEnv) * (isBH ? 1 : -1);
      if (!this._yAxis) this._yAxis = new THREE.Vector3(0, 1, 0);
      if (!this._qFaSnap) this._qFaSnap = new THREE.Quaternion();
      this._qFaSnap.setFromAxisAngle(this._yAxis, faRad);
      this.rightForeArmBone.quaternion.multiply(this._qFaSnap);
    }

    // 2. Clearly visible yet ANATOMICALLY SAFE Wrist Flexion/Extension snap (<= 32° — crisp crack, zero broken bone!)
    const cappedDeg = Math.min(32, Math.max(16, this.wristSnapDeg * 0.88));
    const rad = THREE.MathUtils.degToRad(cappedDeg * snapEnv);
    const sign = isBH ? -1 : 1;
    this._eWrist.set(rad * sign, 0, 0);
    this._qWrist.setFromEuler(this._eWrist);
    this.rightHandBone.quaternion.multiply(this._qWrist);

    // 3. Snappy racket-head whip kick inside racketHolder so the paddle visibly cracks through contact!
    if (this.racketMesh) {
      const kick = THREE.MathUtils.degToRad((isBH ? 26 : 18) * snapEnv);
      this.racketMesh.rotation.z = isBH ? kick : -kick;
      if (this.wristSnapTimer === 0) this.racketMesh.rotation.z = 0;
    }
  }

  // BIOMECHANICAL BENT-KNEE JUMP COIL & DYNAMIC RUNNING STRIDE (Fixes stiff/straight-legged GLB clips!)
  applyProceduralLegMotion(dt) {
    if (!this.leftLegBone || !this.rightLegBone) return;
    const deg = THREE.MathUtils.degToRad;

    const addLocalX = (bone, rad) => {
      if (!bone || Math.abs(rad) < 0.002) return;
      this._qLegTmp.setFromAxisAngle(this._xAxis, rad);
      bone.quaternion.multiply(this._qLegTmp);
    };

    const fwdSign = this.teamSide < 0 ? 1 : -1;
    const maxS = Math.max(0.1, this.attrs.moveSpeed);
    const localFwd = THREE.MathUtils.clamp((this.vel.z * fwdSign) / maxS, -1.2, 1.2);
    const localLeft = THREE.MathUtils.clamp((this.vel.x * fwdSign) / maxS, -1.2, 1.2);
    const moveMag = Math.min(1, Math.hypot(localFwd, localLeft));

    // Smooth airborne coil factor:
    //   • DRAMATIC double-knee tuck (78°–86°) ONLY for JUMP SMASH AT THE LANDING SPOT!
    //   • All other jumps (normal jump / off-spot JumpSmash / JumpClear / JumpDrop / JumpDrive / JumpBackhand) use a relaxed natural hop!
    const isSmashAir = this.isJumping && this.isJumpSmashCoil;
    const tgtCoil = isSmashAir ? (this.airStrokeFired ? 0.42 : 1.0) : 0.0;
    this._procCoilW = THREE.MathUtils.damp(this._procCoilW || 0, tgtCoil, 16, dt);

    if (this._procCoilW > 0.02) {
      const cw = this._procCoilW;
      // Ensure BOTH knees flex sharply back ONLY during Jump Smash (natural double-knee tuck!)
      const ensureMinKneeBend = (kneeBone, minRad) => {
        const curBend = -2 * Math.atan2(kneeBone.quaternion.x, kneeBone.quaternion.w);
        const deficit = Math.max(0, minRad - curBend);
        if (deficit > 0.01) addLocalX(kneeBone, -deficit * cw);
      };
      ensureMinKneeBend(this.leftLegBone, deg(78));
      ensureMinKneeBend(this.rightLegBone, deg(86));
      addLocalX(this.leftUpLegBone, -deg(22) * cw);
      addLocalX(this.rightUpLegBone, -deg(26) * cw);
      addLocalX(this.leftFootBone, deg(22) * cw);
      addLocalX(this.rightFootBone, deg(24) * cw);
      return;
    }

    // Non-smash jumps (plain Jump, JumpClear, JumpDrop, JumpDrive, JumpBackhand, off-spot JumpSmash):
    // Keep legs STRAIGHT & relaxed (remove baked GLB knee bend — ONLY Jump Smash tucks legs!).
    if (this.isJumping) {
      const straightenKnee = (kneeBone, maxDeg = 8) => {
        const curBend = -2 * Math.atan2(kneeBone.quaternion.x, kneeBone.quaternion.w);
        const maxRad = deg(maxDeg);
        if (Math.abs(curBend) > maxRad) {
          const targetRad = Math.sign(curBend) * maxRad;
          addLocalX(kneeBone, (curBend - targetRad) * 0.92);
        }
      };
      straightenKnee(this.leftLegBone, 8);
      straightenKnee(this.rightLegBone, 8);
      if (this.leftUpLegBone) this.leftUpLegBone.rotation.x *= 0.25;
      if (this.rightUpLegBone) this.rightUpLegBone.rotation.x *= 0.25;
      return;
    }

    if (this.isFullBodyAnim) return;

    // Grounded dynamic knee flexion & alternating athletic stride synced directly to locoCycleTime!
    const moveCycleDur = (this.actions['RunForward'] && this.actions['RunForward'].getClip().duration) || 0.80;
    const phase = ((this.locoCycleTime || 0) / Math.max(0.2, moveCycleDur)) * Math.PI * 2;
    const runEnv = THREE.MathUtils.smoothstep(moveMag, 0.05, 0.25);

    const ensureMinKnee = (kneeBone, minRad) => {
      const curBend = -2 * Math.atan2(kneeBone.quaternion.x, kneeBone.quaternion.w);
      if (curBend < minRad) addLocalX(kneeBone, -(minRad - curBend));
    };

    if (runEnv > 0.02) {
      // Dynamic alternating knee lift (always 22°..74° bent during stride — ZERO stiff straight-leg skating!)
      const lLift = Math.max(0, Math.sin(phase));
      const rLift = Math.max(0, Math.sin(phase + Math.PI));
      const baseBend = deg(22 * runEnv + 16 * (1 - runEnv));
      ensureMinKnee(this.leftLegBone, baseBend + deg(50 * lLift * runEnv));
      ensureMinKnee(this.rightLegBone, baseBend + deg(50 * rLift * runEnv));

      // Subtle alternating thigh drive synced to run direction (forward/back)
      const fwdDrive = THREE.MathUtils.clamp(localFwd, -1, 1);
      const swingAmp = deg(18 * runEnv * (0.45 + 0.55 * Math.abs(fwdDrive)));
      const dirSgn = fwdDrive < -0.15 ? -1 : 1;
      addLocalX(this.leftUpLegBone, -swingAmp * Math.sin(phase) * dirSgn);
      addLocalX(this.rightUpLegBone, -swingAmp * Math.sin(phase + Math.PI) * dirSgn);

      // Dynamic ankle flex during push-off vs lift
      addLocalX(this.leftFootBone, deg(14 * lLift * runEnv));
      addLocalX(this.rightFootBone, deg(14 * rLift * runEnv));
    } else {
      // Ready stance: soft spring-loaded athletic knees (~18° minimum bend)
      ensureMinKnee(this.leftLegBone, deg(18));
      ensureMinKnee(this.rightLegBone, deg(18));
    }
  }

  updateFacialExpressions(dt, speedRatio) {
    if (this.morphMeshes.length === 0) return;
    this.blinkCooldown -= dt;
    if (this.blinkCooldown <= 0) {
      this.blinkPhase += dt / 0.13;
      if (this.blinkPhase >= 1) {
        this.blinkPhase = 0;
        this.blinkCooldown = 3.0 + Math.random() * 1.4;
      }
    }
    const blinkVal = this.blinkPhase > 0 ? Math.sin(this.blinkPhase * Math.PI) : 0;
    const focusVal = this.isSwinging ? 0.55 : 0.25;
    const stamRatio = this.stamina / Math.max(1, this.attrs.maxStamina);
    const breathVal = (this.isSwinging || stamRatio < 0.35 || speedRatio > 0.65)
      ? Math.min(0.45, 0.18 + Math.abs(Math.sin(performance.now() * 0.008)) * 0.22) : 0.04;

    for (const m of this.morphMeshes) {
      const dict = m.morphTargetDictionary;
      const inf = m.morphTargetInfluences;
      for (const k in dict) {
        const kl = k.toLowerCase();
        if (kl.includes('blink')) inf[dict[k]] = blinkVal;
        else if (kl.includes('angry') || kl.includes('focus') || kl.includes('browdown')) inf[dict[k]] = focusVal;
        else if (kl.includes('mouthopen') || kl.includes('jawopen')) inf[dict[k]] = breathVal;
      }
    }
  }

  getRacketHeadWorldPos(fallback) {
    if (this.sweetSpotNode) {
      this.root.updateMatrixWorld(true);
      this.sweetSpotNode.getWorldPosition(this._vSweet);
      if (this._vSweet.distanceTo(fallback) < 0.65) return this._vSweet.clone();
      if (this._vSweet.distanceTo(fallback) < 1.05) return fallback.clone().lerp(this._vSweet, 0.55);
    }
    return fallback.clone();
  }

  resetPos(x, z) {
    this.root.position.set(x, 0, z);
    this._physX = x;
    this._physZ = z;
    this.netInterpBuf = [];
    this.root.rotation.y = this.baseRotY;
    this.targetBodyRotY = this.baseRotY;
    this.targetSpineTwistY = 0;
    this.spineTwistY = 0;
    this.activeOneShotBase = null;
    this.oneShotTimer = 0;
    this.oneShotElapsed = 0;
    this.locoLayerWeight = 1.0;
    this.swingAssistActive = false;
    this.vel.set(0, 0, 0);
    this.moveInput.set(0, 0, 0);
    this.verticalY = 0;
    this.verticalVel = 0;
    this.isJumping = false;
    this.isHoldJump = false;
    this.holdHangTime = 0;
    this._procCoilW = 0;
    this.isJumpSmashCoil = false;
    this.isAirborneCoiling = false;
    this.airJumpStartTime = 0;
    this.airStrokeFired = false;
    this.isSwinging = false;
    this.isFullBodyAnim = false;
    this.fullBodyTimer = 0;
    this.ikTimer = 0;
    this.swingCooldown = 0;
    this.recoveryLockTimer = 0;
    this.lungeTimer = 0;
    this.setGrip('ready');
    if (this.racketHolder) this.racketHolder.quaternion.copy(this.gripQuats.ready);
    if (this.racketMesh) this.racketMesh.rotation.set(0, 0, 0);
    this.playAnim('ReadyIdle', 0.08);
    this.playUpperAnim('ReadyIdle', 0.08, 1.0);
  }

  canReach(sPos, bonus = 0) {
    const fwdSign = this.teamSide < 0 ? 1 : -1;
    const localDx = sPos.x - this.root.position.x;
    const localDz = (sPos.z - this.root.position.z) * fwdSign;
    const rx = 1.90 + bonus;
    const rz = (localDz >= 0 ? 2.15 : 1.70) + bonus;
    const normDist = Math.hypot(localDx / rx, localDz / rz);
    return normDist <= 1.0 && sPos.y <= 3.45 && sPos.y >= 0.04;
  }

  canReachRadius(sPos, maxRadius = 0.85) {
    const dx = sPos.x - this.root.position.x;
    const dz = sPos.z - this.root.position.z;
    const dist2D = Math.hypot(dx, dz);
    return dist2D <= maxRadius && sPos.y <= 3.10 && sPos.y >= 0.04;
  }

  checkPreciseHitboxAt(actorPos, actorRotY, shuttleWorldPos, requestedShot, reachScale = 1.0, isAirborneOverride = null) {
    const dx = shuttleWorldPos.x - actorPos.x;
    const dz = shuttleWorldPos.z - actorPos.z;
    const cosY = Math.cos(actorRotY);
    const sinY = Math.sin(actorRotY);
    const lx = dx * cosY - dz * sinY;
    const lz = dx * sinY + dz * cosY;
    const ly = shuttleWorldPos.y - actorPos.y;
    const localOffset = new THREE.Vector3(lx, ly, lz);
    const maxSideX = 1.08 * reachScale;
    const maxFrontZ = 0.98 * reachScale;
    // Realistic close-body / hip-depth reach (still hittable near torso, no free 2.5m teleport!)
    const maxBackZ = -0.46 * reachScale;
    const withinXZ = Math.abs(lx) <= maxSideX && lz <= maxFrontZ && lz >= maxBackZ;
    // Standing overhead reach ≈ 2.65m; airborne Jump reach ≈ 3.38m (enables JumpSmash, JumpDrop, JumpClear, JumpDrive, JumpBackhand!)
    const isAir = isAirborneOverride !== null ? !!isAirborneOverride : !!(this.isJumping || this.verticalY > 0.14);
    const maxHitY = isAir ? 3.38 : 2.64;
    if (!withinXZ || shuttleWorldPos.y < 0.08 || shuttleWorldPos.y > maxHitY) {
      return { canHit: false, resolvedShot: requestedShot, localOffset };
    }
    let finalShot = requestedShot;
    if (requestedShot === 'Smash' || requestedShot === 'JumpSmash') {
      const isLeftBH = lx > 0.14;
      const minSmashY = isAir ? 1.35 : (isLeftBH ? 1.45 : 1.62);
      if (shuttleWorldPos.y < minSmashY) {
        finalShot = shuttleWorldPos.y < 0.85 ? 'Lift' : 'Drive';
      }
    }
    return { canHit: true, resolvedShot: finalShot, localOffset };
  }

  checkPreciseHitbox(shuttleWorldPos, requestedShot, reachScale = 1.0, isAirborneOverride = null) {
    return this.checkPreciseHitboxAt(this.root.position, this.root.rotation.y, shuttleWorldPos, requestedShot, reachScale, isAirborneOverride);
  }

  updateHeadTracking(shuttleWorldPos) {
    if (!this.headBone || !this.headRestQ || !shuttleWorldPos) return;
    const lp = this.root.worldToLocal(shuttleWorldPos.clone());
    const horiz = Math.max(0.45, Math.hypot(lp.x, lp.z));
    const targetYaw = THREE.MathUtils.clamp(Math.atan2(lp.x, Math.max(0.35, lp.z)), -0.44, 0.44);
    const targetPitch = THREE.MathUtils.clamp(-Math.atan2(lp.y - 1.55, horiz), -0.35, 0.20);
    this.headYaw = THREE.MathUtils.lerp(this.headYaw || 0, targetYaw, 0.14);
    this.headPitch = THREE.MathUtils.lerp(this.headPitch || 0, targetPitch, 0.14);
    this._eHead.set(this.headPitch, this.headYaw, 0, 'YXZ');
    this._qHead.setFromEuler(this._eHead);
    this.headBone.quaternion.copy(this.headRestQ).multiply(this._qHead);
  }

  stepKinematics(mx, mz, dt, soundBank = null, isMenuDemo = false) {
    this.moveInput.set(mx, 0, mz);
    const stamRatio = this.stamina / Math.max(1, this.attrs.maxStamina);
    const stamFactor = stamRatio < 0.28 ? THREE.MathUtils.lerp(0.68, 1.0, stamRatio / 0.28) : 1.0;
    const isStrafing = Math.abs(mx) > Math.abs(mz) * 1.15;
    const strafeFactor = isStrafing ? 0.86 : 1.0;
    // Realistic plant/recovery brake right after hitting from deep baseline, net lunge, or backhand!
    let recMulSpd = 1.0;
    if (this.recoveryLockTimer > 0) {
      this.recoveryLockTimer = Math.max(0, this.recoveryLockTimer - dt);
      recMulSpd = 0.28;
    }
    const maxSpd = this.attrs.moveSpeed * stamFactor * strafeFactor * recMulSpd;

    let targetVx = mx * maxSpd;
    let targetVz = mz * maxSpd;
    if (this.lungeTimer > 0) {
      this.lungeTimer -= dt;
      targetVx = this.lungeVel.x;
      targetVz = this.lungeVel.z;
    }
    if (this.diveTimer > 0) {
      this.diveTimer = Math.max(0, this.diveTimer - dt);
      const frac = this.diveTimer / Math.max(0.05, this.diveDur || 0.38);
      // Fast burst dive flying out -> smooth floor-slide deceleration!
      const slideMul = 0.35 + 0.65 * frac;
      targetVx = this.lungeVel.x * slideMul;
      targetVz = this.lungeVel.z * slideMul;
    }

    const inputLenSq = mx * mx + mz * mz;
    const isPlayerControlled = this.isHuman || this.isRemoteHuman;
    const curSpdSq = this.vel.x * this.vel.x + this.vel.z * this.vel.z;
    const reversing = inputLenSq > 0.05 && curSpdSq > 1.2 && ((mx * this.vel.x + mz * this.vel.z) < -0.25);
    // Authentic braking inertia when reversing suddenly (e.g. pushed deep back -> sudden tight drop!)
    const spdStatNorm = THREE.MathUtils.clamp((this.attrs.moveSpeed - 4.0) / 3.2, 0, 1);
    const revAccel = THREE.MathUtils.lerp(5.2, 9.8, spdStatNorm);
    const accel = inputLenSq > 0.01
      ? (reversing ? Math.max(revAccel, isPlayerControlled ? 9.2 : revAccel) : (isPlayerControlled ? 10.6 : this.gripFactor))
      : (isPlayerControlled ? 13.5 : Math.max(5.5, this.gripFactor * 1.3));
    const blend = Math.min(1, accel * dt);
    this.vel.x = THREE.MathUtils.lerp(this.vel.x, targetVx, blend);
    this.vel.z = THREE.MathUtils.lerp(this.vel.z, targetVz, blend);

    if (soundBank && inputLenSq > 0.3 && this.prevDir.lengthSq() > 0.3) {
      const dot = mx * this.prevDir.x + mz * this.prevDir.z;
      if (dot < -0.35 && this.vel.length() > 2.8) {
        soundBank.playSqueak(this.root.position.x, isMenuDemo);
      }
    }
    if (inputLenSq > 0.2) this.prevDir.set(mx, 0, mz).normalize();

    let nx = this.root.position.x + this.vel.x * dt;
    let nz = this.root.position.z + this.vel.z * dt;
    if (this.swingAssistActive) {
      this.swingAssistElapsed += dt;
      const tA = Math.min(1, this.swingAssistElapsed / this.swingAssistDur);
      const easeOut = 1 - Math.pow(1 - tA, 3);
      nx = THREE.MathUtils.lerp(this.swingAssistStart.x, this.swingAssistTarget.x, easeOut);
      nz = THREE.MathUtils.lerp(this.swingAssistStart.z, this.swingAssistTarget.z, easeOut);
      if (tA >= 1) this.swingAssistActive = false;
    }
    const maxX = COURT.HALF_W_DOUBLES;
    const minZ = this.teamSide < 0 ? -COURT.HALF_L : 0.40;
    const maxZ = this.teamSide < 0 ? -0.40 : COURT.HALF_L;
    const cx = THREE.MathUtils.clamp(nx, -maxX, maxX);
    const cz = THREE.MathUtils.clamp(nz, minZ, maxZ);
    if (cx !== nx) this.vel.x = 0;
    if (cz !== nz) this.vel.z = 0;
    nx = cx;
    nz = cz;

    if (this.isJumping) {
      let gEff = Math.abs(this.verticalVel) < 1.55 ? 9.8 : 15.8;
      // Hold-Jump airborne hang-time assist: float coiled near apex while thumb slides onto skill & charges power gauge!
      if (this.isHoldJump && this.verticalVel < 0.35 && this.verticalY > 0.38 && (this.holdHangTime || 0) < 0.95) {
        gEff = 2.6;
        this.holdHangTime = (this.holdHangTime || 0) + dt;
      }
      this.verticalVel -= gEff * dt;
      this.verticalY += this.verticalVel * dt;
      if (this.verticalY <= 0) {
        const impactVel = Math.abs(this.verticalVel);
        this.verticalY = 0;
        this.verticalVel = 0;
        this.isJumping = false;
        if (soundBank && soundBank.playJumpLand && impactVel > 1.2) {
          soundBank.playJumpLand(this.root.position.x, isMenuDemo, Math.min(1.2, impactVel / 4.2));
        }
        this.isHoldJump = false;
        this.holdHangTime = 0;
        this.isJumpSmashCoil = false;
        this.isAirborneCoiling = false;
        this.airStrokeFired = false;
        if (this.activeOneShotBase && this.activeOneShotBase.getClip().name === 'JumpPrepCoil') {
          this.activeOneShotBase.fadeOut(0.08);
          this.activeOneShotBase = null;
          this.oneShotTimer = 0;
        }
      }
    }
    const speedRatio = this.vel.length() / Math.max(0.1, this.attrs.moveSpeed);
    // Real leg clips already contain natural hip bounce -> keep root.y grounded (no double-bounce floating!)
    this._physX = nx;
    this._physZ = nz;
    this.root.position.set(nx, this.verticalY, nz);

    const recMul = this.attrs.staminaRecovery || 1.0;
    if (speedRatio > 0.72) this.stamina = Math.max(0, this.stamina - 5.2 * dt);
    else this.stamina = Math.min(this.attrs.maxStamina, this.stamina + 13.8 * recMul * dt);
    return speedRatio;
  }

  update(dt, soundBank, isMenuDemo = false, skipKinematics = false) {
    if (this.swingCooldown > 0) this.swingCooldown -= dt;
    if (this.ikTimer > 0) this.ikTimer -= dt;
    if (this.fullBodyTimer > 0) {
      this.fullBodyTimer -= dt;
      if (this.fullBodyTimer <= 0) {
        this.isFullBodyAnim = false;
        if (this.activeOneShotBase) {
          this.activeOneShotBase.fadeOut(0.14);
          this.activeOneShotBase = null;
        }
        this.playUpperAnim('ReadyIdle', 0.14, 1.0);
      }
    }
    if (this.swingTimer > 0) {
      this.swingTimer -= dt;
      if (this.activeSwingImpactLeft > 0) {
        this.activeSwingImpactLeft -= dt;
        if (this.activeSwingImpactLeft <= 0 && this.activeSwingAction) {
          this.activeSwingAction.setEffectiveTimeScale(this.activeSwingFollowSpeed);
        }
      }
      if (this.swingTimer <= 0) {
        this.isSwinging = false;
        this.activeSwingAction = null;
        this.setGrip('ready');
        this.resetBodyOrientation();
        if (!this.isFullBodyAnim) this.playUpperAnim('ReadyIdle', 0.18, 1.0);
      }
    }
    if (this.racketHolder) {
      this.racketHolder.quaternion.slerp(this.targetGripQuat, Math.min(1, 16 * dt));
    }
    if (this.shaftFlexTimer > 0 && this.racketMesh) {
      this.shaftFlexTimer = Math.max(0, this.shaftFlexTimer - dt);
      const elapsed = 0.28 - this.shaftFlexTimer;
      const whip = Math.sin(elapsed * 52) * Math.exp(-elapsed * 13) * THREE.MathUtils.degToRad(this.shaftFlexAmp);
      this.racketMesh.rotation.x = whip;
      if (this.shaftFlexTimer === 0) this.racketMesh.rotation.x = 0;
    }
    if (this.stringBedMat && this.stringBedMat.emissiveIntensity > (this._racketBaseStrEm || 0) + 0.01) {
      this.stringBedMat.emissiveIntensity = Math.max(this._racketBaseStrEm || 0, this.stringBedMat.emissiveIntensity - dt * 18);
    }
    this.updateRacketSparkles(dt);
    this.updateShoeEffects(dt);

    const speedRatio = skipKinematics
      ? (this.vel.length() / Math.max(0.1, this.attrs.moveSpeed))
      : this.stepKinematics(this.moveInput.x, this.moveInput.z, dt, soundBank, isMenuDemo);

    if (this.blobShadow) {
      this.blobShadow.position.y = -this.root.position.y + 0.008;
      const shS = THREE.MathUtils.lerp(1.0, 0.62, Math.min(1, this.verticalY / 1.4));
      this.blobShadow.scale.setScalar(shS);
    }

    this.updateLocomotionBlendTree(dt, speedRatio);

    const useUpperMask = !this.isFullBodyAnim;
    if (this.currentUpperAction) {
      const targetW = useUpperMask ? 1.0 : 0.0;
      const curW = this.currentUpperAction.getEffectiveWeight();
      this.currentUpperAction.setEffectiveWeight(THREE.MathUtils.damp(curW, targetW, useUpperMask ? 14 : 36, dt));
    }
    this.mixer.update(dt);
    this.applyProceduralLegMotion(dt);
    this.root.rotation.y = this._dampAngle(this.root.rotation.y, this.targetBodyRotY, 14, dt);
    const fwdSignL = this.teamSide < 0 ? 1 : -1;
    let tgtLeanX = THREE.MathUtils.clamp((this.vel.z * fwdSignL) / Math.max(1, this.attrs.moveSpeed) * 0.11, -0.12, 0.12);
    let tgtLeanZ = THREE.MathUtils.clamp(-(this.vel.x * fwdSignL) / Math.max(1, this.attrs.moveSpeed) * 0.09, -0.10, 0.10);
    if (this.diveTimer > 0) {
      const diveFrac = Math.sin(Math.min(1, this.diveTimer / Math.max(0.05, this.diveDur || 0.38)) * Math.PI);
      // Dramatic full-body horizontal dive & court slide toward the shuttlecock!
      tgtLeanX = THREE.MathUtils.clamp(this.diveDirZ * fwdSignL * 0.88 * diveFrac, -0.92, 0.92);
      tgtLeanZ = THREE.MathUtils.clamp(-this.diveDirX * fwdSignL * 0.82 * diveFrac, -0.88, 0.88);
    }
    this.leanX = THREE.MathUtils.damp(this.leanX || 0, tgtLeanX, this.diveTimer > 0 ? 18 : 10, dt);
    this.leanZ = THREE.MathUtils.damp(this.leanZ || 0, tgtLeanZ, this.diveTimer > 0 ? 18 : 10, dt);
    this.root.rotation.x = this.leanX;
    this.root.rotation.z = this.leanZ;
    this.spineTwistY = THREE.MathUtils.damp(this.spineTwistY || 0, this.targetSpineTwistY, 14, dt);
    if (this.spine1Bone && Math.abs(this.spineTwistY) > 0.002) {
      this.spine1Bone.rotation.y += this.spineTwistY;
    }
    this.closeRightHandFingers();
    this.correctOverheadArmPose();
    this.applyRightArmIK();
    this.applyWristSnap(dt);
    this.updateFacialExpressions(dt, speedRatio);
  }
}
