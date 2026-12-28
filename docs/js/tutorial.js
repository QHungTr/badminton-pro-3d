import * as THREE from 'three';

// ============================================================================
// INTERACTIVE 6-STEP PLAYABLE TUTORIAL ON THE LIVE 3D COURT (MOBILE + PC)
// ============================================================================
export const TUTORIAL_STEPS = [
  {
    id: 'move',
    highlight: ['#joystick-zone'],
    highlightPc: ['.pc-move-hint'],
    vi: {
      title: 'BƯỚC 1/6 • DI CHUYỂN (FOOTWORK)',
      mobile: 'Chạm & kéo ngón cái TRÁI ở bất kỳ đâu góc dưới trái để chạy vào vòng tròn vàng trên sân!',
      pc: 'Dùng phím W A S D (hoặc Phím mũi tên) chạy vào vòng tròn vàng trên sân!',
      tipMobile: 'Mẹo: Di chuyển mượt 8 hướng; khi đứng vào vòng tròn, Joystick tự đổi sang căn hướng đánh cầu.',
      tip: 'Mẹo: Di chuyển mượt theo 8 hướng; khi đứng vào vòng tròn, phím di chuyển tự đổi sang căn hướng đánh cầu.'
    },
    en: {
      title: 'STEP 1/6 • COURT FOOTWORK',
      mobile: 'Touch & drag anywhere in the lower-left area to run into the glowing golden ring!',
      pc: 'Use W A S D (or Arrow keys) to run into the glowing golden ring on court!',
      tipMobile: 'Tip: Smooth 8-way footwork; once inside the ring, the joystick aims your shot.',
      tip: 'Tip: Smooth 8-way footwork; once inside the landing ring, directions aim your shot.'
    }
  },
  {
    id: 'serve',
    highlight: ['.circle-btn.drop', '.circle-btn.clear'],
    highlightPc: ['.pc-key.drop', '.pc-key.clear'],
    vi: {
      title: 'BƯỚC 2/6 • GIAO CẦU CHÉO SÂN',
      mobile: 'Chạm nút GIAO NGẮN (xanh lá) hoặc GIAO CAO (xanh dương) để phát cầu qua lưới!',
      pc: 'Bấm phím K (Giao ngắn) hoặc J (Giao cao) để phát cầu chéo sân qua lưới!',
      tip: 'Khi tới lượt giao cầu, thanh nút tự đổi tên thành GIAO NGẮN / GIAO CAO rất dễ nhận biết.'
    },
    en: {
      title: 'STEP 2/6 • CROSS-COURT SERVE',
      mobile: 'Tap SHORT SRV (green) or HIGH SRV (blue) to serve across the net!',
      pc: 'Press K (Short Serve) or J (High Serve) to serve cross-court!',
      tip: 'Action buttons automatically relabel for Serving whenever it is your serve.'
    }
  },
  {
    id: 'clear',
    highlight: ['.circle-btn.clear'],
    highlightPc: ['.pc-key.clear'],
    vi: {
      title: 'BƯỚC 3/6 • PHÔNG CẦU SÂU (CLEAR)',
      mobile: 'Chạy tới vòng tròn điểm rơi — khi vòng tròn hóa XANH LÁ, bấm nhanh nút PHÔNG!',
      pc: 'Chạy vào vòng tròn điểm rơi — khi hóa XANH LÁ, bấm phím J để Phông sâu!',
      tipMobile: 'Chạm nhanh = ra cầu chuẩn lực Sweet-Spot ngay! Nhấn giữ nút lâu hơn để căn thanh lực.',
      tip: 'Bấm nhanh = ra cầu chuẩn lực Sweet-Spot ngay! Giữ phím lâu hơn để căn thanh lực.'
    },
    en: {
      title: 'STEP 3/6 • HIGH DEEP CLEAR',
      mobile: 'Move to the landing ring — when it turns GREEN, tap CLEAR!',
      pc: 'Run into the landing ring — when it turns GREEN, press J for a deep Clear!',
      tipMobile: 'A quick tap always delivers crisp Sweet-Spot power! Hold longer to charge.',
      tip: 'A quick tap/press always delivers crisp Sweet-Spot power!'
    }
  },
  {
    id: 'drop',
    highlight: ['.circle-btn.drop'],
    highlightPc: ['.pc-key.drop'],
    vi: {
      title: 'BƯỚC 4/6 • BỎ NHỎ GÀI LƯỚI (DROP)',
      mobile: 'Đón quả cầu giữa sân và bấm nút BỎ NHỎ (xanh lá) để gài cầu sát mép lưới!',
      pc: 'Đón cầu và bấm phím K để Bỏ nhỏ sát lưới kéo đối thủ lên trước!',
      tipMobile: 'Kết hợp kéo Joystick trái/phải lúc đánh để điều hướng cầu chéo góc cực hiểm.',
      tip: 'Kết hợp A/D (hoặc Joystick trái/phải) lúc đánh để điều hướng cầu chéo góc cực hiểm.'
    },
    en: {
      title: 'STEP 4/6 • TIGHT DROP SHOT',
      mobile: 'Reach the shuttle and tap DROP (green) to place it tight over the net!',
      pc: 'Reach the shuttle and press K for a tight Drop shot!',
      tip: 'Hold Left/Right while hitting to aim sharp cross-court angles.'
    }
  },
  {
    id: 'smash',
    highlight: ['.circle-btn.jump', '.circle-btn.smash', '.circle-btn.drop'],
    highlightPc: ['.pc-key.jump', '.pc-key.smash', '.pc-key.drop'],
    vi: {
      title: 'BƯỚC 5/6 • NHẢY + KÉO VÀO KỸ NĂNG & NẠP LỰC',
      mobile: 'Bấm GIỮ nút ⬆ NHẢY để bật lên trước → KÉO sang ▲ ĐẬP (thanh lực bắt đầu chạy!) → thả tay để NHẢY ĐẬP!',
      pc: 'Giữ hoặc bấm SPACE rồi bấm giữ L (Nhảy Đập), K (Chém/Xoa), hoặc J (Nhảy Phông)!',
      tipMobile: 'Kéo sang BỎ NHỎ = Chém/Xoa lừa 2 nhịp; kéo sang PHÔNG = Nhảy Phông! Kéo ra ngoài sẽ tự hủy lực.',
      tip: 'Nút ĐẬP tự Tạt khi cầu thấp; PHÔNG & BỎ NHỎ tự Bay Cứu khi cầu rơi xa tầm với!'
    },
    en: {
      title: 'STEP 5/6 • HOLD JUMP, DRAG TO SKILL & CHARGE',
      mobile: 'Press & HOLD ⬆ JUMP to leap first → DRAG onto ▲ SMASH (live power charges!) → release to JUMP SMASH!',
      pc: 'Hold or tap SPACE then press L (Jump Smash), K (Slice Drop), or J (Jump Clear)!',
      tipMobile: 'Drag to DROP for deceptive Slice Drop; drag to CLEAR for Jump Clear! Drag off to cancel.',
      tip: 'SMASH auto-drives low balls; CLEAR & DROP automatically Dive-Save far shuttles!'
    }
  },
  {
    id: 'backhand',
    highlight: ['.circle-btn.clear', '.circle-btn.drop'],
    highlightPc: ['.pc-key.clear', '.pc-key.drop'],
    vi: {
      title: 'BƯỚC 6/6 • TRÁI TAY TỰ ĐỘNG (BACKHAND)',
      mobile: 'Cầu bay sang góc TRÁI! Không cần nút riêng — bấm PHÔNG hoặc BỎ NHỎ để tự đánh Trái tay!',
      pc: 'Cầu sang góc TRÁI! Chạy tới gần và bấm J hoặc K — nhân vật tự xoay đánh Trái tay!',
      tip: 'Mọi kỹ năng tự nhận diện Thuận tay / Trái tay theo vị trí cầu so với thân người.'
    },
    en: {
      title: 'STEP 6/6 • AUTO BACKHAND',
      mobile: 'Shuttle fed to your LEFT side! No extra button needed — tap CLEAR or DROP for auto Backhand!',
      pc: 'Shuttle fed to your LEFT side! Move close and press J or K for automatic Backhand!',
      tip: 'Every shot automatically switches between Forehand & Backhand based on shuttle side.'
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
        this.renderBar(en ? 'Try tapping the green DROP button!' : 'Hãy thử bấm nút BỎ NHỎ (xanh lá) nhé!');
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
    if (!this.active) return;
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

    // Steps 3–6: auto-feed shuttle whenever idle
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
      localStorage.setItem('bp_coins', curCoins + 200);
    }
    g.sound.playCrowdApplause('BIG_POINT');
    g.sound.play('win', 0.9);

    const en = g.lang === 'en';
    const bonusEl = document.getElementById('tut-done-bonus');
    if (bonusEl) {
      bonusEl.textContent = firstTime
        ? (en ? '🎁 FIRST-TIME REWARD: +200 COINS!' : '🎁 THƯỞNG HOÀN THÀNH LẦN ĐẦU: +200 XU!')
        : (en ? '✓ Tutorial completed — you are match-ready!' : '✓ Hoàn thành luyện tập — sẵn sàng ra sân!');
    }
    const doneEl = document.getElementById('tutorial-complete-screen');
    if (doneEl) doneEl.classList.add('active');
  }
}
