import * as THREE from 'three';

// ============================================================================
// INTERACTIVE 7-STEP PLAYABLE TUTORIAL ON THE LIVE 3D COURT (MOBILE + PC)
// ============================================================================
export const TUTORIAL_STEPS = [
  {
    id: 'move',
    highlight: ['#joystick-zone'],
    highlightPc: ['.pc-move-hint'],
    vi: {
      title: 'BƯỚC 1/7 • DI CHUYỂN',
      mobile: 'Kéo Joystick trái chạy vào vòng vàng.',
      pc: 'Nhấn W A S D chạy vào vòng vàng.',
      tipMobile: 'Hoàn thành 7 bước → +1.000 Xu!',
      tip: 'Hoàn thành 7 bước → +1.000 Xu!'
    },
    en: {
      title: 'STEP 1/7 • MOVE',
      mobile: 'Drag left joystick into the golden ring.',
      pc: 'Press W A S D to reach the golden ring.',
      tipMobile: 'Finish 7 steps → +1,000 Coins!',
      tip: 'Finish 7 steps → +1,000 Coins!'
    }
  },
  {
    id: 'serve',
    highlight: ['.circle-btn.drop', '.circle-btn.clear'],
    highlightPc: ['.pc-key.drop', '.pc-key.clear'],
    vi: {
      title: 'BƯỚC 2/7 • GIAO CẦU + AIM',
      mobile: 'Giữ nút GIAO → kéo Aim chọn điểm rơi → thả.',
      pc: 'Giữ K hoặc J → WASD chọn điểm rơi → thả.',
      tipMobile: 'Ngắn = sát lưới • Cao = cuối sân.',
      tip: 'K = Giao ngắn • J = Giao cao.'
    },
    en: {
      title: 'STEP 2/7 • SERVE + AIM',
      mobile: 'Hold SRV → drag to aim reticle → release.',
      pc: 'Hold K or J → WASD to aim → release.',
      tipMobile: 'Short = net • High = deep baseline.',
      tip: 'K = Short • J = High.'
    }
  },
  {
    id: 'clear',
    highlight: ['.circle-btn.clear'],
    highlightPc: ['.pc-key.clear'],
    vi: {
      title: 'BƯỚC 3/7 • PHÔNG (DƯỚI ĐẤT) + AIM',
      mobile: 'Giữ nút PHÔNG → kéo Aim cuối sân → thả.',
      pc: 'Giữ J → WASD chỉnh góc cuối sân → thả.',
      tipMobile: 'Giữ nút = chân tự đứng yên để Aim chuẩn.',
      tip: 'Giữ J = khóa chân đứng yên để Aim chuẩn.'
    },
    en: {
      title: 'STEP 3/7 • CLEAR (GROUND) + AIM',
      mobile: 'Hold CLEAR → drag aim deep → release.',
      pc: 'Hold J → WASD aim deep → release.',
      tipMobile: 'Holding locks feet for accurate aiming.',
      tip: 'Holding J locks feet for accurate aiming.'
    }
  },
  {
    id: 'drop',
    highlight: ['.circle-btn.drop'],
    highlightPc: ['.pc-key.drop'],
    vi: {
      title: 'BƯỚC 4/7 • BỎ NHỎ (DƯỚI ĐẤT) + AIM',
      mobile: 'Giữ BỎ NHỎ → kéo Aim sát lưới → thả.',
      pc: 'Giữ K → WASD chỉnh góc sát lưới → thả.',
      tipMobile: 'Cầu xa tự bay người cứu cầu!',
      tip: 'Cầu xa tự bay người cứu cầu!'
    },
    en: {
      title: 'STEP 4/7 • DROP (GROUND) + AIM',
      mobile: 'Hold DROP → drag aim near net → release.',
      pc: 'Hold K → WASD aim near net → release.',
      tipMobile: 'Far shuttles auto-dive to rescue!',
      tip: 'Far shuttles auto-dive to rescue!'
    }
  },
  {
    id: 'ground_smash',
    highlight: ['.circle-btn.smash'],
    highlightPc: ['.pc-key.smash'],
    vi: {
      title: 'BƯỚC 5/7 • ĐẬP / TẠT (DƯỚI ĐẤT) + AIM',
      mobile: 'Giữ ĐẬP → kéo Aim chéo sân → thả.',
      pc: 'Giữ L → WASD chọn góc chéo sân → thả.',
      tipMobile: 'Cầu thấp tự chuyển thành Tạt nhanh.',
      tip: 'Cầu thấp tự chuyển thành Tạt nhanh.'
    },
    en: {
      title: 'STEP 5/7 • SMASH / DRIVE + AIM',
      mobile: 'Hold SMASH → drag cross-court → release.',
      pc: 'Hold L → WASD aim cross-court → release.',
      tipMobile: 'Low shuttle auto-switches to Drive.',
      tip: 'Low shuttle auto-switches to Drive.'
    }
  },
  {
    id: 'smash',
    highlight: ['.circle-btn.jump', '.circle-btn.smash', '.circle-btn.drop'],
    highlightPc: ['.pc-key.jump', '.pc-key.smash', '.pc-key.drop'],
    vi: {
      title: 'BƯỚC 6/7 • NHẢY + KÉO KỸ NĂNG + AIM',
      mobile: '1. Giữ NHẢY → 2. Kéo sang ĐẬP/CHÉM → 3. Kéo Aim → 4. Thả.',
      pc: '1. SPACE (nhảy) → 2. Giữ L/K/J → 3. WASD Aim → 4. Thả.',
      tipMobile: 'Chạm ĐẬP xong là khóa skill, kéo tiếp chỉ chỉnh hướng!',
      tip: 'L = Nhảy đập • K = Chém/Xoa • J = Nhảy phông.'
    },
    en: {
      title: 'STEP 6/7 • JUMP + COMBO + AIM',
      mobile: '1. Hold JUMP → 2. Drag to SMASH/SLICE → 3. Aim → 4. Release.',
      pc: '1. SPACE (jump) → 2. Hold L/K/J → 3. WASD Aim → 4. Release.',
      tipMobile: 'Locks skill once entered; keep dragging to aim!',
      tip: 'L = Jump Smash • K = Slice Drop • J = Jump Clear.'
    }
  },
  {
    id: 'backhand',
    highlight: ['.circle-btn.clear', '.circle-btn.drop'],
    highlightPc: ['.pc-key.clear', '.pc-key.drop'],
    vi: {
      title: 'BƯỚC 7/7 • TRÁI TAY TỰ ĐỘNG',
      mobile: 'Cầu sang trái → giữ PHÔNG/BỎ NHỎ → kéo Aim → thả.',
      pc: 'Cầu sang trái → giữ J/K → WASD Aim → thả.',
      tipMobile: 'Tự quay lưng đánh trái tay • Xong nhận +1.000 Xu!',
      tip: 'Tự quay lưng đánh trái tay • Xong nhận +1.000 Xu!'
    },
    en: {
      title: 'STEP 7/7 • AUTO BACKHAND',
      mobile: 'Shuttle on left → hold CLEAR/DROP → drag aim → release.',
      pc: 'Shuttle on left → hold J/K → WASD aim → release.',
      tipMobile: 'Auto back-to-net pivot • Finish for +1,000 Coins!',
      tip: 'Auto back-to-net pivot • Finish for +1,000 Coins!'
    }
  }
];

export class TutorialManager {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.stepIdx = 0;
    this.feedTimer = 0;
    this.stepAdvanceTimer = 0;
    this.stepCompleted = false;
    this.moveTarget = new THREE.Vector3(-1.35, 0.02, -2.65);
    this.missCount = 0;
    this._highlightedEls = [];
  }

  get currentStep() {
    return TUTORIAL_STEPS[this.stepIdx] || null;
  }

  start() {
    const g = this.game;
    this.active = true;
    this.stepIdx = 0;
    this.stepCompleted = false;
    this.stepAdvanceTimer = 0;
    this.missCount = 0;

    // Launch a clean Training-like match setup in Tutorial mode
    g.startMatch('Tutorial', 0, 0);
    const bar = document.getElementById('tutorial-bar');
    if (bar) bar.classList.add('active');
    const isMandatory = !localStorage.getItem('bp_tut_done');
    const skipBtn = document.getElementById('btn-tut-skip');
    const exitBtn = document.getElementById('btn-tut-exit');
    if (skipBtn) skipBtn.style.display = isMandatory ? 'none' : '';
    if (exitBtn) exitBtn.style.display = isMandatory ? 'none' : '';
    const doneEl = document.getElementById('tutorial-complete-screen');
    if (doneEl) doneEl.classList.remove('active');
    this.enterStep(0);
  }

  stop(returnToMenu = false) {
    this.active = false;
    this.clearHighlights();
    const bar = document.getElementById('tutorial-bar');
    if (bar) bar.classList.remove('active');
    const doneEl = document.getElementById('tutorial-complete-screen');
    if (doneEl) doneEl.classList.remove('active');
    if (this.game.trainingRing) this.game.trainingRing.visible = false;
    if (returnToMenu) this.game.showMenu();
  }

  clearHighlights() {
    this._highlightedEls.forEach(el => el.classList.remove('tut-spotlight', 'tut-swipe-up'));
    this._highlightedEls = [];
  }

  isTouchUI() {
    const g = this.game;
    if (document.body.classList.contains('is-pc')) return false;
    return !!(document.body.classList.contains('is-touch') || g.isMobile || g.isTouchDevice);
  }

  applyHighlights(step) {
    this.clearHighlights();
    if (!step) return;
    const isTouch = this.isTouchUI();
    const sels = (!isTouch && step.highlightPc) ? step.highlightPc : step.highlight;
    if (!sels) return;
    sels.forEach(sel => {
      const el = document.querySelector(sel);
      if (!el) return;
      el.classList.add('tut-spotlight');
      if (isTouch && step.id === 'smash' && el.classList.contains('jump')) el.classList.add('tut-swipe-up');
      this._highlightedEls.push(el);
    });
  }

  enterStep(idx) {
    const g = this.game;
    if (idx >= TUTORIAL_STEPS.length) {
      this.finishAll();
      return;
    }
    this.stepIdx = idx;
    this.stepCompleted = false;
    this.stepAdvanceTimer = 0;
    this.missCount = 0;
    this.feedTimer = 0.65;

    const step = this.currentStep;
    g.pendingImpacts = [];
    g.queuedShot = null;
    g.shuttleInFlight = false;
    g.isRallyActive = false;
    g.waitingPlayerServe = false;
    g.impactMarker.visible = false;
    g.landingGroup.visible = false;
    g.shuttleWear = 100;
    if (g.human) {
      g.human.stamina = g.human.attrs.maxStamina;
      g.human.swingCooldown = 0;
    }

    if (step.id === 'move') {
      g.human.resetPos(0.15, -4.10);
      g.opp1.resetPos(0, 3.6);
      this.moveTarget.set(-1.35, 0.02, -2.55);
      g.trainingRing.position.copy(this.moveTarget);
      g.trainingRing.visible = true;
      g.shuttlePos.set(0, 1.15, 3.3);
    } else if (step.id === 'serve') {
      g.trainingRing.visible = false;
      g.playerScore = 0;
      g.servingTeam = -1;
      g.human.resetPos(-1.15, -2.35);
      g.opp1.resetPos(1.15, 3.75);
      g.shuttlePos.set(-1.31, 1.02, -2.02);
      g.waitingPlayerServe = true;
      g.human.setGrip('serve');
    } else if (step.id === 'clear') {
      g.trainingRing.visible = false;
      g.human.resetPos(0, -3.65);
      g.opp1.resetPos(0, 4.4);
    } else if (step.id === 'drop') {
      g.trainingRing.visible = false;
      g.human.resetPos(0, -3.10);
      g.opp1.resetPos(0, 4.6);
    } else if (step.id === 'ground_smash') {
      g.trainingRing.visible = false;
      g.human.resetPos(-0.15, -3.15);
      g.opp1.resetPos(0.15, 4.5);
    } else if (step.id === 'smash') {
      g.trainingRing.visible = false;
      g.human.resetPos(-0.20, -3.35);
      g.opp1.resetPos(0.2, 4.5);
    } else if (step.id === 'backhand') {
      g.trainingRing.visible = false;
      g.human.resetPos(0.25, -3.55);
      g.opp1.resetPos(-0.3, 4.5);
    }

    this.applyHighlights(step);
    this.renderBar();
    g.refreshScoreboard();
  }

  buildVisualHtml(step, isTouch, en) {
    const lbl = (vi, enT) => en ? enT : vi;
    const wasd = `<span class="tut-wasd-mini"><b class="empty"></b><b>W</b><b class="empty"></b><b>A</b><b>S</b><b>D</b></span>`;
    const arr = `<span class="tut-arrow">➜</span>`;
    const rel = `<span class="tut-phase"><span class="tut-release-pill anim-p4">${lbl('THẢ', 'RELEASE')}</span><span class="tut-phase-lbl">${lbl('Đánh!', 'Hit!')}</span></span>`;
    const aimPc = `<span class="tut-phase"><span class="tut-key-pair anim-p3">${wasd}<span class="tut-reticle-mini"></span></span><span class="tut-phase-lbl">${lbl('AIM điểm rơi', 'Aim spot')}</span></span>`;

    if (!isTouch) {
      if (step.id === 'move') {
        return `<div class="tut-seq">
          <span class="tut-phase"><span class="anim-p1">${wasd}</span><span class="tut-phase-lbl">${lbl('Di chuyển', 'Move')}</span></span>
          ${arr}
          <span class="tut-phase"><span class="tut-reticle-mini"></span><span class="tut-phase-lbl">${lbl('Vào vòng vàng', 'Golden ring')}</span></span>
        </div>`;
      }
      if (step.id === 'serve') {
        return `<div class="tut-seq">
          <span class="tut-phase"><span class="tut-key-pair"><span class="tut-keycap k-green anim-hold">K</span><span class="tut-keycap k-blue anim-hold">J</span></span><span class="tut-phase-lbl">${lbl('1. Giữ giao', '1. Hold')}</span></span>
          ${arr}${aimPc}${arr}${rel}
        </div>`;
      }
      if (step.id === 'clear') {
        return `<div class="tut-seq">
          <span class="tut-phase"><span class="tut-keycap k-blue anim-hold">J</span><span class="tut-phase-lbl">${lbl('1. Giữ Phông', '1. Hold Clear')}</span></span>
          ${arr}${aimPc}${arr}${rel}
        </div>`;
      }
      if (step.id === 'drop') {
        return `<div class="tut-seq">
          <span class="tut-phase"><span class="tut-keycap k-green anim-hold">K</span><span class="tut-phase-lbl">${lbl('1. Giữ Bỏ nhỏ', '1. Hold Drop')}</span></span>
          ${arr}${aimPc}${arr}${rel}
        </div>`;
      }
      if (step.id === 'ground_smash') {
        return `<div class="tut-seq">
          <span class="tut-phase"><span class="tut-keycap k-red anim-hold">L</span><span class="tut-phase-lbl">${lbl('1. Giữ Đập/Tạt', '1. Hold Smash')}</span></span>
          ${arr}${aimPc}${arr}${rel}
        </div>`;
      }
      if (step.id === 'smash') {
        return `<div class="tut-seq">
          <span class="tut-phase"><span class="tut-keycap k-orange k-wide anim-p1">SPACE</span><span class="tut-phase-lbl">${lbl('1. Nhảy', '1. Jump')}</span></span>
          ${arr}
          <span class="tut-phase"><span class="tut-key-pair"><span class="tut-keycap k-red anim-p2">L</span><span class="tut-keycap k-green anim-p2">K</span><span class="tut-keycap k-blue anim-p2">J</span></span><span class="tut-phase-lbl">${lbl('2. Giữ skill', '2. Hold')}</span></span>
          ${arr}${aimPc}${arr}${rel}
        </div>`;
      }
      // backhand
      return `<div class="tut-seq">
        <span class="tut-phase"><span class="tut-shuttle-chip">🏸 ⬅ ${lbl('TRÁI', 'LEFT')}</span><span class="tut-phase-lbl">${lbl('Cầu ép trái', 'Left side')}</span></span>
        ${arr}
        <span class="tut-phase"><span class="tut-key-pair"><span class="tut-keycap k-blue anim-hold">J</span><span class="tut-keycap k-green anim-hold">K</span></span><span class="tut-phase-lbl">${lbl('1. Giữ', '1. Hold')}</span></span>
        ${arr}${aimPc}${arr}
        <span class="tut-phase"><span class="tut-release-pill anim-p4">↺ ${lbl('TRÁI TAY', 'BACKHAND')}</span><span class="tut-phase-lbl">${lbl('Tự xoay', 'Auto pivot')}</span></span>
      </div>`;
    }

    // MOBILE TOUCH ANIMATED GESTURE STAGES
    if (step.id === 'move') {
      return `<div class="tut-seq">
        <div class="tut-touch-stage">
          <div class="tut-mini-joy"></div>
          <div class="tut-drag-trail" style="left:33px;width:62px;"></div>
          <div class="tut-mini-goal"></div>
          <div class="tut-finger f-joy"></div>
        </div>
        <span class="tut-phase"><span class="tut-release-pill">${lbl('KÉO JOYSTICK', 'DRAG JOYSTICK')}</span><span class="tut-phase-lbl">${lbl('Chạy vào vòng vàng', 'Go to gold ring')}</span></span>
      </div>`;
    }
    if (step.id === 'smash') {
      return `<div class="tut-seq">
        <div class="tut-touch-stage" style="width:152px;">
          <div class="tut-demo-btn orange jump-pulse" style="left:10px;top:10px;">⬆<br>${lbl('NHẢY','JMP')}</div>
          <div class="tut-drag-trail" style="left:42px;width:20px;"></div>
          <div class="tut-demo-btn red lock-pulse" style="left:56px;top:10px;">▲<br>${lbl('ĐẬP','SMH')}</div>
          <div class="tut-drag-trail" style="left:88px;width:30px;"></div>
          <div class="tut-mini-reticle" style="right:8px;top:13px;"></div>
          <div class="tut-finger f-jump-drag"></div>
        </div>
        <span class="tut-phase">
          <span class="tut-key-pair" style="font-size:9px;font-weight:900;color:#ffe49c;">
            <span>1.${lbl('GIỮ','HLD')}</span>➜<span>2.${lbl('KÉO','DRG')}</span>➜<span>3.AIM</span>➜<span>4.${lbl('THẢ','REL')}</span>
          </span>
          <span class="tut-phase-lbl">${lbl('Chạm Đập = khóa skill', 'Locks skill on drag')}</span>
        </span>
      </div>`;
    }
    const btnMap = {
      serve: { cls: 'green', txt: lbl('GIAO','SRV') },
      clear: { cls: 'blue',  txt: lbl('PHÔNG','CLR') },
      drop:  { cls: 'green', txt: lbl('NHỎ','DRP') },
      ground_smash: { cls: 'red', txt: lbl('ĐẬP','SMH') },
      backhand: { cls: 'blue', txt: lbl('TRÁI','BH') },
    };
    const b = btnMap[step.id] || btnMap.clear;
    return `<div class="tut-seq">
      <div class="tut-touch-stage">
        <div class="tut-demo-btn ${b.cls}" style="left:14px;top:10px;">${b.txt}</div>
        <div class="tut-drag-trail" style="left:46px;width:62px;"></div>
        <div class="tut-mini-reticle" style="right:14px;top:13px;"></div>
        <div class="tut-finger f-hold-aim"></div>
      </div>
      <span class="tut-phase">
        <span class="tut-key-pair" style="font-size:9px;font-weight:900;color:#ffe49c;">
          <span>1.${lbl('GIỮ','HLD')}</span>➜<span>2.${lbl('KÉO AIM','DRAG AIM')}</span>➜<span>3.${lbl('THẢ','REL')}</span>
        </span>
        <span class="tut-phase-lbl">${step.id === 'backhand' ? lbl('Cầu trái → tự xoay lưng', 'Left → auto backhand') : lbl('Đứng yên để aim chuẩn', 'Feet lock to aim')}</span>
      </span>
    </div>`;
  }

  renderBar(overrideMsg = null, isSuccess = false) {
    const step = this.currentStep;
    if (!step) return;
    const g = this.game;
    const en = (g.lang === 'en');
    const copy = en ? step.en : step.vi;
    const isTouch = this.isTouchUI();

    const titleEl = document.getElementById('tut-step-title');
    const visEl = document.getElementById('tut-visual');
    const descEl = document.getElementById('tut-step-desc');
    const tipEl = document.getElementById('tut-step-tip');
    const pipsEl = document.getElementById('tut-pips');
    const bar = document.getElementById('tutorial-bar');

    if (titleEl) titleEl.textContent = copy.title;
    if (visEl) visEl.innerHTML = isSuccess ? `<div class="tut-release-pill" style="font-size:12px;padding:6px 14px;">✔ ${en ? 'AWESOME!' : 'CHUẨN XÁC!'}</div>` : this.buildVisualHtml(step, isTouch, en);
    if (descEl) descEl.textContent = overrideMsg || (isTouch ? copy.mobile : copy.pc);
    if (tipEl) tipEl.textContent = (isTouch && copy.tipMobile) ? copy.tipMobile : copy.tip;
    if (bar) bar.classList.toggle('tut-ok', !!isSuccess);
    if (pipsEl) {
      pipsEl.innerHTML = TUTORIAL_STEPS.map((_, i) =>
        `<span class="tut-pip ${i < this.stepIdx ? 'done' : (i === this.stepIdx ? 'cur' : '')}"></span>`
      ).join('');
    }
  }

  feedForStep() {
    const g = this.game;
    const step = this.currentStep;
    if (!step || !g.opp1 || !g.human) return;
    g.isRallyActive = true;
    g.isServeShotInFlight = false;
    g.shuttleWear = 100;
    g.human.stamina = g.human.attrs.maxStamina;

    const fStart = new THREE.Vector3(0, 1.85, 4.35);
    let fTgt = new THREE.Vector3(-0.35, 0, -3.55);
    let fShot = 'Clear';

    if (step.id === 'clear') {
      fTgt.set(-0.35, 0, -3.65);
      fShot = 'Clear';
    } else if (step.id === 'drop') {
      fTgt.set(0.10, 0, -2.35);
      fShot = 'Clear';
    } else if (step.id === 'ground_smash') {
      fTgt.set(-0.30, 0, -2.95);
      fShot = 'Clear';
    } else if (step.id === 'smash') {
      fTgt.set(-0.45, 0, -3.20);
      fShot = 'Clear';
    } else if (step.id === 'backhand') {
      // Feed to athlete's NON-DOMINANT side (+X LEFT for Right-hander, -X RIGHT for Left-hander!)
      const nonDomSign = (g.human && g.human.dominantHand === 'L') ? -1 : 1;
      fTgt.set(1.35 * nonDomSign, 0, -3.55);
      fShot = 'Clear';
    }
    g.opp1.resetPos(fStart.x, fStart.z);
    g.opp1.playStrokeAnim('ForehandOverhead', false, 1.1, 'forehand');
    g.launchShuttle(fStart, fTgt, 1, fShot, g.opp1, false, 1.0);
  }

  markStepDone(successMsg) {
    if (this.stepCompleted) return;
    this.stepCompleted = true;
    this.stepAdvanceTimer = 1.25;
    this.clearHighlights();
    this.game.sound.play('win', 0.85);
    this.renderBar(successMsg, true);
  }

  onPlayerServe() {
    if (!this.active || this.stepCompleted) return;
    const step = this.currentStep;
    if (step && step.id === 'serve') {
      const en = this.game.lang === 'en';
      this.markStepDone(en ? '✔ Great serve! Moving to next drill...' : '✔ Giao cầu chuẩn xác! Sang bước tiếp theo...');
    }
  }

  onPlayerStroke(shotType, isBackhand) {
    if (!this.active || this.stepCompleted) return;
    const step = this.currentStep;
    if (!step) return;
    const en = this.game.lang === 'en';

    if (step.id === 'clear') {
      if (shotType === 'Clear' || shotType === 'AttackClear' || shotType === 'Lift' || this.missCount >= 1) {
        this.markStepDone(en ? '✔ Clean deep Clear!' : '✔ Tuyệt vời! Quả Phông cầu rất sâu và đẹp!');
      } else {
        this.renderBar(en ? 'Try tapping the blue CLEAR button!' : 'Hãy thử bấm nút PHÔNG (xanh dương) nhé!');
      }
    } else if (step.id === 'drop') {
      if (shotType === 'Drop' || shotType === 'NetShot' || this.missCount >= 1) {
        this.markStepDone(en ? '✔ Silky Drop shot right over the net!' : '✔ Quá mượt! Bỏ nhỏ sát mép lưới cực chuẩn!');
      } else {
        this.renderBar(en ? 'Hold DROP (green), drag aim near the net and release!' : 'Giữ nút BỎ NHỎ (xanh lá), kéo aim sát lưới rồi thả!');
      }
    } else if (step.id === 'ground_smash') {
      if (shotType === 'Smash' || shotType === 'Drive' || shotType === 'JumpSmash' || this.missCount >= 1) {
        this.markStepDone(en ? '✔ Crisp ground Smash/Drive! Next: Jump + Drag!' : '✔ Đập/Tạt dưới đất cực chuẩn! Giờ học Nhảy + Kéo kỹ năng!');
      } else {
        this.renderBar(en ? 'Hold SMASH (red / L) on the ground, aim cross-court & release!' : 'Đứng dưới đất, giữ nút ĐẬP (đỏ / L), kéo aim chéo sân rồi thả!');
      }
    } else if (step.id === 'smash') {
      const touch = this.isTouchUI();
      if (shotType === 'JumpSmash' || shotType === 'JumpDrop' || shotType === 'JumpClear' || shotType === 'JumpDrive') {
        const isFake = shotType === 'JumpDrop' || shotType === 'JumpClear';
        this.markStepDone(en
          ? (isFake ? '✔🔥 Masterful 2-Beat Mid-Air Deception!' : '✔🔥 Explosive Mid-Air JUMP SMASH!')
          : (isFake ? '✔🔥 Quá đẳng cấp! Cú NHẢY LỪA 2 NHỊP chuẩn Taufik!' : '✔🔥 Quá cháy! Cú NHẢY ĐẬP trên không uy lực!'));
      } else if (shotType === 'Smash' || this.missCount >= 1) {
        this.markStepDone(en
          ? (touch ? '✔ Powerful Smash! (Hold ⬆ JUMP then drag into ▲ SMASH to charge & jump-smash!)' : '✔ Powerful Smash! (Hold SPACE then press L for Jump Smash!)')
          : (touch ? '✔ Đập cầu mạnh! (Mẹo: giữ ⬆ NHẢY rồi kéo vào ▲ ĐẬP để nạp lực nhảy đập!)' : '✔ Đập cầu mạnh! (Mẹo: giữ SPACE rồi bấm L để nhảy đập!)'));
      } else {
        this.renderBar(en
          ? (touch ? 'Hold ⬆ JUMP first, then drag onto ▲ SMASH and release!' : 'Hold SPACE then press L (Jump Smash) or K (Slice Drop)!')
          : (touch ? 'Bấm GIỮ nút ⬆ NHẢY trước, rồi kéo sang nút ▲ ĐẬP và thả tay!' : 'Giữ phím SPACE rồi bấm L (Nhảy Đập) hoặc K (Chém/Xoa)!'));
      }
    } else if (step.id === 'backhand') {
      if (isBackhand) {
        this.markStepDone(en ? '✔⚡ Clean Auto-Backhand!' : '✔⚡ Quá đỉnh! Nhân vật đã tự đánh Trái tay (Backhand)!');
      } else {
        this.missCount++;
        if (this.missCount >= 2) {
          this.markStepDone(en ? '✔ Great return! Whenever the shuttle is on your left, Backhand triggers automatically.' : '✔ Đánh trả tốt! Cứ để cầu nằm bên TRÁI người là game tự ra đòn Trái tay!');
        } else {
          this.renderBar(en ? 'Keep the shuttle on your LEFT side (stand slightly right of the ring) for Auto Backhand!' : 'Đứng hơi lệch phải vòng tròn để cầu nằm bên TRÁI người, rồi bấm PHÔNG / BỎ NHỎ nhé!');
        }
      }
    }
  }

  onShuttleLanded() {
    if (!this.active || this.stepCompleted) return;
    const step = this.currentStep;
    if (!step || step.id === 'move' || step.id === 'serve') return;
    this.missCount++;
    this.feedTimer = 0.85;
    const en = this.game.lang === 'en';
    this.renderBar(en
      ? 'Almost! Move into the ring and tap as soon as it turns GREEN!'
      : 'Suýt trúng! Chạy vào vòng tròn và bấm nút ngay khi vòng tròn hóa XANH LÁ nhé!');
  }

  skipStep() {
    if (!this.active || !localStorage.getItem('bp_tut_done')) return;
    this.game.sound.play('click');
    this.enterStep(this.stepIdx + 1);
  }

  update(dt) {
    if (!this.active) return;
    const g = this.game;
    const step = this.currentStep;
    if (!step) return;

    if (this.stepCompleted) {
      this.stepAdvanceTimer -= dt;
      if (this.stepAdvanceTimer <= 0) {
        this.enterStep(this.stepIdx + 1);
      }
      return;
    }

    if (step.id === 'move') {
      if (g.trainingRing) {
        const pulse = 1.0 + Math.sin(performance.now() * 0.01) * 0.08;
        g.trainingRing.scale.setScalar(pulse);
      }
      if (g.human) {
        const d = Math.hypot(g.human.root.position.x - this.moveTarget.x, g.human.root.position.z - this.moveTarget.z);
        if (d < 0.82) {
          const en = g.lang === 'en';
          this.markStepDone(en ? '✔ Smooth footwork! Ready to learn Serving!' : '✔ Di chuyển rất mượt! Giờ học Giao cầu nhé!');
        }
      }
      return;
    }

    if (step.id === 'serve') {
      return;
    }

    // Steps 3–7: auto-feed shuttle whenever idle
    if (!g.shuttleInFlight && g.pendingImpacts.length === 0) {
      this.feedTimer -= dt;
      if (this.feedTimer <= 0) {
        this.feedTimer = 2.0;
        this.feedForStep();
      }
    }
  }

  finishAll() {
    const g = this.game;
    this.active = false;
    this.clearHighlights();
    localStorage.setItem('bp_tut_done', '1');
    const bar = document.getElementById('tutorial-bar');
    if (bar) bar.classList.remove('active');
    if (g.trainingRing) g.trainingRing.visible = false;

    const firstTime = !localStorage.getItem('bp_tut_rewarded');
    if (firstTime) {
      localStorage.setItem('bp_tut_rewarded', '1');
      const curCoins = +(localStorage.getItem('bp_coins') ?? 500);
      localStorage.setItem('bp_coins', curCoins + 1000);
      const mc = document.getElementById('menu-coins');
      if (mc) mc.textContent = `${g.lang === 'en' ? 'COINS' : 'XU'}: ${curCoins + 1000}`;
      if (g.authCloud && g.authCloud.scheduleSync) g.authCloud.scheduleSync();
    }
    const skipBtn = document.getElementById('btn-tut-skip');
    const exitBtn = document.getElementById('btn-tut-exit');
    if (skipBtn) skipBtn.style.display = '';
    if (exitBtn) exitBtn.style.display = '';
    g.sound.playCrowdApplause('BIG_POINT');
    g.sound.play('win', 0.9);

    const en = g.lang === 'en';
    const bonusEl = document.getElementById('tut-done-bonus');
    if (bonusEl) {
      bonusEl.textContent = firstTime
        ? (en ? '🎁 MANDATORY TUTORIAL REWARD: +1,000 COINS!' : '🎁 THƯỞNG HOÀN THÀNH HƯỚNG DẪN: +1.000 XU!')
        : (en ? '✓ Tutorial completed — you are match-ready!' : '✓ Hoàn thành luyện tập — sẵn sàng ra sân!');
    }
    const doneEl = document.getElementById('tutorial-complete-screen');
    if (doneEl) doneEl.classList.add('active');
  }
}
