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
      title: 'BƯỚC 1/7 • DI CHUYỂN (FOOTWORK)',
      mobile: 'Chạm & kéo Joystick góc dưới trái để chạy vào vòng tròn vàng trên sân!',
      pc: 'Dùng phím W A S D (hoặc phím mũi tên) chạy vào vòng tròn vàng trên sân!',
      tipMobile: 'Bắt buộc hoàn thành để mở khóa toàn bộ chế độ & nhận thưởng +1.000 Xu!',
      tip: 'Bắt buộc hoàn thành để mở khóa toàn bộ chế độ & nhận thưởng +1.000 Xu!'
    },
    en: {
      title: 'STEP 1/7 • COURT FOOTWORK',
      mobile: 'Touch & drag the left joystick to run into the glowing golden ring!',
      pc: 'Use W A S D (or Arrow keys) to run into the glowing golden ring!',
      tipMobile: 'Complete all 7 steps to unlock every game mode & claim +1,000 Coins!',
      tip: 'Complete all 7 steps to unlock every game mode & claim +1,000 Coins!'
    }
  },
  {
    id: 'serve',
    highlight: ['.circle-btn.drop', '.circle-btn.clear'],
    highlightPc: ['.pc-key.drop', '.pc-key.clear'],
    vi: {
      title: 'BƯỚC 2/7 • GIAO CẦU & KÉO CHỌN ĐIỂM RƠI (AIM)',
      mobile: 'Bấm giữ GIAO NGẮN (xanh lá) hoặc GIAO CAO (xanh dương) → KÉO chọn vị trí vòng tròn rơi trên sân đối thủ → thả tay!',
      pc: 'Bấm giữ K (Giao ngắn) hoặc J (Giao cao) → dùng W A S D di chuyển vòng tròn chọn điểm rơi → thả phím!',
      tipMobile: 'Mẹo: Khi giao cầu bạn chỉ được đứng trong ô hợp lệ; kéo tay để chọn giao gần hay sâu!',
      tip: 'Mẹo: Khi giữ nút đánh, nhân vật đứng yên để bạn dùng WASD chỉnh chính xác vòng tròn rơi cầu.'
    },
    en: {
      title: 'STEP 2/7 • SERVE & AIM RETICLE',
      mobile: 'Hold SHORT SRV (green) or HIGH SRV (blue) → DRAG to aim the landing reticle → release!',
      pc: 'Hold K (Short Serve) or J (High Serve) → aim the landing reticle with WASD → release!',
      tipMobile: 'Tip: Players stay inside the legal serve box while dragging to aim short or deep!',
      tip: 'Tip: Holding a stroke button locks your feet so WASD steers your aim reticle accurately.'
    }
  },
  {
    id: 'clear',
    highlight: ['.circle-btn.clear'],
    highlightPc: ['.pc-key.clear'],
    vi: {
      title: 'BƯỚC 3/7 • ĐÁNH DƯỚI ĐẤT • PHÔNG + AIM',
      mobile: 'Đứng dưới đất, bấm giữ PHÔNG (xanh dương) → KÉO chỉnh điểm rơi về cuối sân → thả tay khi thanh lực vào vùng xanh/vàng!',
      pc: 'Đứng dưới đất, bấm giữ phím J → dùng W A S D chọn góc cuối sân (nhân vật tự khóa đứng yên để aim!) → thả phím!',
      tipMobile: 'Mọi kỹ thuật đều cho phép kéo hướng trước khi thả để ép trái/phải đối thủ!',
      tip: 'Nhân vật tự khóa đứng yên ngay khi giữ J/K/L để bạn căn góc đánh cầu cực chuẩn.'
    },
    en: {
      title: 'STEP 3/7 • GROUND CLEAR + AIM',
      mobile: 'On the ground, hold CLEAR (blue) → DRAG to aim deep baseline → release inside the sweet spot!',
      pc: 'On the ground, hold J → steer aim to the deep corners with WASD (feet locked!) → release!',
      tipMobile: 'Drag in any direction before releasing to push your opponent wide!',
      tip: 'Holding J/K/L locks your feet so you can aim corners with precision.'
    }
  },
  {
    id: 'drop',
    highlight: ['.circle-btn.drop'],
    highlightPc: ['.pc-key.drop'],
    vi: {
      title: 'BƯỚC 4/7 • ĐÁNH DƯỚI ĐẤT • BỎ NHỎ + AIM',
      mobile: 'Đứng dưới đất, bấm giữ BỎ NHỎ (xanh lá) → KÉO chỉnh góc sát mép lưới trái/phải → thả tay!',
      pc: 'Đứng dưới đất, bấm giữ phím K → dùng W A S D chọn góc rơi sát lưới → thả phím!',
      tipMobile: 'Nếu cầu rơi xa tầm với, PHÔNG và BỎ NHỎ sẽ tự bay người cứu cầu!',
      tip: 'Khi cầu rơi xa tầm với, J và K tự động chuyển sang bay người cứu cầu!'
    },
    en: {
      title: 'STEP 4/7 • GROUND DROP + AIM',
      mobile: 'On the ground, hold DROP (green) → DRAG tightly near the left/right net → release!',
      pc: 'On the ground, hold K → aim tight to the net corners with WASD → release!',
      tipMobile: 'Far shuttles automatically trigger a full-body diving save on CLEAR/DROP!',
      tip: 'Far shuttles automatically trigger a full-body diving save on J/K!'
    }
  },
  {
    id: 'ground_smash',
    highlight: ['.circle-btn.smash'],
    highlightPc: ['.pc-key.smash'],
    vi: {
      title: 'BƯỚC 5/7 • ĐÁNH DƯỚI ĐẤT • ĐẬP / TẠT + AIM',
      mobile: 'Đứng dưới đất, bấm giữ ĐẬP (đỏ) → KÉO chọn góc chéo sân → thả khi lực lên vùng vàng/xanh lá!',
      pc: 'Đứng dưới đất, bấm giữ phím L → dùng W A S D chọn góc chéo sân → thả phím để Đập/Tạt!',
      tipMobile: 'Nút ĐẬP tự động chuyển sang TẠT cầu khi gặp đường cầu thấp ngang lưới.',
      tip: 'Phím L tự động chuyển thành Tạt cầu khi gặp cầu thấp ngang lưới.'
    },
    en: {
      title: 'STEP 5/7 • GROUND SMASH / DRIVE + AIM',
      mobile: 'On the ground, hold SMASH (red) → DRAG cross-court → release in the power sweet spot!',
      pc: 'On the ground, hold L → aim cross-court with WASD → release to Smash/Drive!',
      tipMobile: 'SMASH automatically turns into a fast flat Drive on low shuttles.',
      tip: 'L automatically switches to a fast flat Drive on low shuttles.'
    }
  },
  {
    id: 'smash',
    highlight: ['.circle-btn.jump', '.circle-btn.smash', '.circle-btn.drop'],
    highlightPc: ['.pc-key.jump', '.pc-key.smash', '.pc-key.drop'],
    vi: {
      title: 'BƯỚC 6/7 • NHẢY + KÉO KỸ NĂNG & AIM TRÊN KHÔNG',
      mobile: 'Bấm GIỮ nút ⬆ NHẢY để bật lên trước → KÉO sang ▲ ĐẬP (thanh lực bắt đầu nạp & khóa kỹ năng!) → di tay tiếp để AIM điểm rơi → thả!',
      pc: 'Bấm SPACE nhảy lên trước (lúc này vẫn di chuyển được!) → bấm giữ L (Nhảy Đập) / K (Chém-Xoa) / J (Nhảy Phông) → aim bằng W A S D → thả!',
      tipMobile: 'Đã kéo sang kỹ năng nào sẽ KHÔNG bị đổi nhầm sang kỹ năng khác; chỉ di chuyển vòng tròn điểm rơi!',
      tip: 'SPACE bật nhảy tự do; khi bấm J/K/L trên không thì khóa đứng yên để bạn aim điểm rơi chuẩn xác.'
    },
    en: {
      title: 'STEP 6/7 • JUMP + DRAG SKILL & MID-AIR AIM',
      mobile: 'HOLD ⬆ JUMP to leap first → DRAG onto ▲ SMASH (locks skill & charges power!) → keep dragging to AIM → release!',
      pc: 'Press SPACE to leap (still free to adjust!) → hold L (Jump Smash) / K (Slice Drop) / J (Jump Clear) → aim with WASD → release!',
      tipMobile: 'Once locked onto a skill while dragging, moving your thumb only steers the aim reticle!',
      tip: 'SPACE leaps freely; holding J/K/L mid-air locks onto that skill so WASD steers your aim!'
    }
  },
  {
    id: 'backhand',
    highlight: ['.circle-btn.clear', '.circle-btn.drop'],
    highlightPc: ['.pc-key.clear', '.pc-key.drop'],
    vi: {
      title: 'BƯỚC 7/7 • TRÁI TAY TỰ ĐỘNG (BACKHAND)',
      mobile: 'Cầu bay sang phía tay không thuận! Chạy đón & bấm giữ PHÔNG / BỎ NHỎ + kéo AIM để tự xoay đánh Trái tay!',
      pc: 'Cầu sang phía tay không thuận! Chạy tới & bấm giữ J / K + W A S D để tự xoay lưng đánh Trái tay!',
      tipMobile: 'Hoàn thành bước này nhận ngay +1.000 XU và mở khóa toàn bộ chế độ chơi!',
      tip: 'Hoàn thành bước này nhận ngay +1.000 XU và mở khóa toàn bộ chế độ chơi!'
    },
    en: {
      title: 'STEP 7/7 • AUTO BACKHAND',
      mobile: 'Shuttle fed to your non-dominant side! Tap/hold CLEAR or DROP + drag AIM for automatic Backhand!',
      pc: 'Shuttle fed to your non-dominant side! Hold J/K + WASD to auto-turn and hit a clean Backhand!',
      tipMobile: 'Finish this final step to earn +1,000 COINS & unlock all game modes!',
      tip: 'Finish this final step to earn +1,000 COINS & unlock all game modes!'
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

  renderBar(overrideMsg = null, isSuccess = false) {
    const step = this.currentStep;
    if (!step) return;
    const g = this.game;
    const en = (g.lang === 'en');
    const copy = en ? step.en : step.vi;
    const isTouch = this.isTouchUI();

    const titleEl = document.getElementById('tut-step-title');
    const descEl = document.getElementById('tut-step-desc');
    const tipEl = document.getElementById('tut-step-tip');
    const pipsEl = document.getElementById('tut-pips');
    const bar = document.getElementById('tutorial-bar');

    if (titleEl) titleEl.textContent = copy.title;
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
