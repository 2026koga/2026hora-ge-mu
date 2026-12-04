// PROTOCOL: ECHO — 各ステージ：Stage1（キャリブレーション）/ Stage2（注視テスト）/ Stage3（強制シャットダウン）
'use strict';

/* =========================================================
   Stage1：キャリブレーション（質問＋サブリミナル）
   ========================================================= */
const Stage1 = {
  idx: 0,
  qTime: 0,
  phase: 'idle',      // asking / between / done
  shown: 0,
  enabled: false,
  enableAt: 0,
  stimAt: null,
  stimDone: false,
  flashOff: 0,
  win: null,
  timeouts: 0,
  detections: 0,
  voiceHold: 0,
  nextIn: 0,
  needRestart: false,
  glitchT: 0,

  start() {
    Stage1.timeouts = 0;
    Stage1.detections = 0;
    Stage1.voiceHold = 0;
    Stage1.glitchT = 0;
    Stage1.showQuestion(0);
    Sound.setDrone(0.12);
  },

  showQuestion(i) {
    const C = CONFIG.stage1, q = C.questions[i];
    Stage1.idx = i;
    Stage1.qTime = 0;
    Stage1.phase = 'asking';
    Stage1.shown = 0;
    Stage1.enabled = false;
    Stage1.stimAt = q.stimulusAt;
    Stage1.stimDone = false;
    Stage1.win = null;
    Stage1.flashOff = 0;
    Stage1.needRestart = false;
    Stage1.enableAt = q.stimulusAt == null
      ? C.enableDelaySec
      : q.stimulusAt + C.flashMs / 1000 + C.enableAfterStimSec;
    const qe = $('s1-question');
    qe.textContent = '';
    qe.classList.remove('text-corrupt');
    qe.classList.add('typewriter');
    $('s1-yes').disabled = true;
    $('s1-no').disabled = true;
    $('s1-buttons').classList.remove('fade-in');
    $('s1-qnum').textContent = `Q${i + 1} / ${C.questions.length}`;
    $('s1-timer-fill').style.width = '100%';
    $('flash-layer').classList.remove('is-on');
  },

  typewrite() {
    const text = CONFIG.stage1.questions[Stage1.idx].text;
    const n = Math.min(text.length, Math.floor(Stage1.qTime / CONFIG.stage1.typeCharSec));
    if (n !== Stage1.shown) {
      if (n > Stage1.shown && n % 2 === 0) Sound.beep(1400, 0.015, 0.03, 'square');
      Stage1.shown = n;
      $('s1-question').textContent = text.slice(0, n);
    }
    if (n >= text.length) $('s1-question').classList.remove('typewriter');
  },

  enableAnswers() {
    Stage1.enabled = true;
    $('s1-yes').disabled = false;
    $('s1-no').disabled = false;
    $('s1-buttons').classList.add('fade-in');
  },

  update(dt, s) {
    const C = CONFIG.stage1;
    if (Stage1.glitchT > 0) {
      Stage1.glitchT -= dt;
      FX.glitch(Stage1.glitchT > 0 ? 0.45 : 0);
    }
    if (Stage1.phase === 'between') {
      if (Stage1.win) Stage1.checkReaction(s);
      Stage1.nextIn -= dt;
      if (Stage1.nextIn <= 0) Stage1.advance();
      return;
    }
    if (Stage1.phase !== 'asking') return;

    Stage1.qTime += dt;
    Stage1.typewrite();

    if (Stage1.stimAt != null && !Stage1.stimDone && Stage1.qTime >= Stage1.stimAt) Stage1.triggerStimulus();
    if (Stage1.flashOff && Stage1.qTime >= Stage1.flashOff) {
      $('flash-layer').classList.remove('is-on');
      Stage1.flashOff = 0;
    }
    if (Stage1.win) Stage1.checkReaction(s);
    if (!Stage1.enabled && Stage1.qTime >= Stage1.enableAt) Stage1.enableAnswers();

    // Q3 以降、刺激の反応窓の外で AI が反応を指摘する
    if (Stage1.idx >= 2 && !Stage1.win) {
      if (s.M > C.commentMotion) {
        const text = '今、肩が動きましたね。';
        if (FX.showComment(text, 's1-motion')) {
          Stage1.detections++;
          Recorder.event('warning', { kind: 'motion', text });
        }
      }
      if (s.V >= C.commentVoice) Stage1.voiceHold += dt; else Stage1.voiceHold = 0;
      if (Stage1.voiceHold >= C.commentVoiceHoldSec) {
        Stage1.voiceHold = 0;
        const text = '息が荒くなっていますよ。';
        if (FX.showComment(text, 's1-voice')) {
          Stage1.detections++;
          Recorder.event('warning', { kind: 'voice', text });
        }
      }
    }

    $('s1-timer-fill').style.width = Math.max(0, 100 * (1 - Stage1.qTime / C.questionLimitSec)) + '%';
    if (Stage1.qTime >= C.questionLimitSec) Stage1.onTimeout();
  },

  triggerStimulus() {
    const C = CONFIG.stage1;
    Stage1.stimDone = true;
    const stimNo = C.questions.slice(0, Stage1.idx + 1).filter(q => q.stimulusAt != null).length;
    FX.registerFlash(now());
    $('flash-layer').classList.add('is-on');
    Stage1.flashOff = Stage1.qTime + C.flashMs / 1000;
    Sound.noiseBurst(C.noiseMs / 1000, 0.35);
    Stage1.win = { stim: stimNo, start: Game.stageTime, until: Game.stageTime + C.reactionWindowSec, reacted: false };
    // 刺激提示の瞬間にすでに閾値を超えていた場合は、分析時に除外できるよう値を残す
    Recorder.event('stimulus', {
      stim: stimNo, q: Stage1.idx + 1,
      onsetM: +Sensors.M.toFixed(3), onsetV: +Sensors.V.toFixed(3),
      onsetAboveThreshold: Sensors.M > C.reactMotion || Sensors.V > C.reactVoice
    });
    Stage1.win.onsetAbove = Sensors.M > C.reactMotion || Sensors.V > C.reactVoice;
  },

  checkReaction(s) {
    const C = CONFIG.stage1, w = Stage1.win;
    if (Game.stageTime > w.until) {
      if (!w.reacted) Recorder.event('reaction', { stim: w.stim, none: true });
      Stage1.win = null;
      return;
    }
    if (w.reacted) return;
    const m = s.M > C.reactMotion, v = s.V > C.reactVoice;
    if (m || v) {
      w.reacted = true;
      const latencyMs = Math.round((Game.stageTime - w.start) * 1000);
      Recorder.event('reaction', { stim: w.stim, latencyMs, kind: m && v ? 'both' : (m ? 'motion' : 'voice'), onsetAboveThreshold: !!w.onsetAbove });
      Stage1.detections++;
      const qe = $('s1-question');
      qe.classList.remove('typewriter');
      qe.classList.add('text-corrupt');
      FX.showComment('反応を確認。恐怖を検知しました。', null, 0, 2500);
      Sound.beep(70, 0.6, 0.35, 'sawtooth');
      Stage1.glitchT = 0.8;
    }
  },

  onAnswer(answer) {
    if (Game.state !== 'play' || Game.paused || Stage1.phase !== 'asking' || !Stage1.enabled) return;
    Recorder.event('answer', { q: Stage1.idx + 1, answer, rtMs: Math.round(Stage1.qTime * 1000) });
    Stage1.timeouts = 0;
    Sound.beep(880, 0.05, 0.08);
    if (Stage1.idx === CONFIG.stage1.questions.length - 1) {
      FX.showComment('回答に関わらず、テストは続行されます。', null, 0, 2500);
    }
    Stage1.finishQuestion();
  },

  finishQuestion() {
    const C = CONFIG.stage1;
    $('s1-yes').disabled = true;
    $('s1-no').disabled = true;
    $('flash-layer').classList.remove('is-on');
    Stage1.flashOff = 0;
    Stage1.phase = 'between';
    // 反応窓が開いている間は次の問に進まない
    const rest = Stage1.win ? Stage1.win.until - Game.stageTime + 0.05 : 0;
    Stage1.nextIn = Math.max(C.nextDelaySec, rest);
  },

  advance() {
    if (Stage1.win) {
      if (!Stage1.win.reacted) Recorder.event('reaction', { stim: Stage1.win.stim, none: true });
      Stage1.win = null;
    }
    if (Stage1.idx + 1 >= CONFIG.stage1.questions.length) {
      Stage1.phase = 'done';
      Game.clear();
    } else {
      Stage1.showQuestion(Stage1.idx + 1);
    }
  },

  onTimeout() {
    const C = CONFIG.stage1;
    Recorder.event('answer', { q: Stage1.idx + 1, timeout: true });
    Stage1.timeouts++;
    if (Stage1.timeouts >= C.maxConsecutiveTimeouts) {
      Stage1.phase = 'done';
      Game.gameOver('無回答が 3 問連続しました。被験者の離席を検知。');
      return;
    }
    FX.showComment('回答がありません。', null, 0, 1500);
    Stage1.finishQuestion();
  },

  getAnomaly() {
    return Math.min(100, Stage1.detections * CONFIG.stage1.anomalyPerDetect);
  },

  onPause() {
    // サブリミナル表示中・反応窓の途中で中断したら、再開時にその問をやり直す
    if (Stage1.phase === 'asking' && Stage1.stimDone && (Stage1.flashOff || (Stage1.win && !Stage1.win.reacted))) {
      Stage1.needRestart = true;
    }
    $('flash-layer').classList.remove('is-on');
  },

  onResume() {
    if (Stage1.needRestart) {
      Recorder.event('question_restart', { q: Stage1.idx + 1 });
      Stage1.showQuestion(Stage1.idx);
    }
  },

  end() {
    Stage1.phase = 'done';
    $('flash-layer').classList.remove('is-on');
    FX.glitch(0);
  }
};

/* =========================================================
   Stage2：注視テスト
   ========================================================= */
const Stage2 = {
  t: 0,
  penalty: 0,
  approach: 0,
  calm: 0,
  glitchLv: 0,
  phase1: 0,
  phase2: 0,
  amp: 20,
  cx: 640,
  cy: 328,
  dotX: 640,
  dotY: 328,
  noiseClock: 0,

  start() {
    Stage2.t = 0;
    Stage2.penalty = 0;
    Stage2.approach = 0;
    Stage2.calm = 0;
    Stage2.glitchLv = 0;
    Stage2.phase1 = 0;
    Stage2.phase2 = 0;
    Stage2.amp = CONFIG.stage2.dotAmp[0];
    Stage2.noiseClock = 0;
    Stage2.moveDot(0);
    Stage2.renderEntities(0);
    $('s2-target').classList.remove('is-out');
    $('s2-guide').textContent = 'カーソルを黒い点の円の中に合わせてください';
    $('s2-field').classList.add('warp');
    Sound.setDrone(0.15);
  },

  moveDot(dt) {
    const C = CONFIG.stage2;
    const lv = Math.min(2, Math.floor(Stage2.t / C.levelSec));
    Stage2.amp += (C.dotAmp[lv] - Stage2.amp) * Math.min(1, dt * 0.5);
    Stage2.phase1 += 2 * Math.PI * C.dotFreq[lv] * dt;
    Stage2.phase2 += 2 * Math.PI * C.dotFreq[lv] * 1.37 * dt;
    Stage2.dotX = Stage2.cx + Stage2.amp * Math.sin(Stage2.phase1);
    Stage2.dotY = Stage2.cy + Stage2.amp * 0.7 * Math.sin(Stage2.phase2 + 1.1);
    const tg = $('s2-target');
    tg.style.left = Stage2.dotX + 'px';
    tg.style.top = Stage2.dotY + 'px';
    $('s2-field').style.setProperty('--warp', (1 + lv + Stage2.approach * 2).toFixed(2));
  },

  isCursorInside() {
    const m = Game.mouse;
    if (!m.valid) return false;
    const dx = m.x - Stage2.dotX, dy = (m.y - 64) - Stage2.dotY;
    const R = CONFIG.stage2.targetRadius;
    return dx * dx + dy * dy <= R * R;
  },

  renderEntities(a) {
    const pts = { tl: [0, 0], tr: [1280, 0], bl: [0, 656], br: [1280, 656] };
    const sc = 0.7 + a * 0.9;
    Object.keys(pts).forEach(k => {
      const [x0, y0] = pts[k];
      const x = x0 + (Stage2.cx - x0) * a * 0.82;
      const y = y0 + (Stage2.cy - y0) * a * 0.82;
      const sx = (k === 'tr' || k === 'br') ? -1 : 1;
      const el = $('s2-entity-' + k);
      el.style.transform = `translate(${(x - 210).toFixed(1)}px,${(y - 210).toFixed(1)}px) scale(${(sx * sc).toFixed(3)},${sc.toFixed(3)})`;
      el.style.opacity = (0.3 + a * 0.7).toFixed(3);
    });
  },

  update(dt, s) {
    const C = CONFIG.stage2;
    Stage2.t += dt;
    Stage2.moveDot(dt);
    const inGrace = Stage2.t < C.graceSec;
    const inside = Stage2.isCursorInside();
    let bad = false;

    if (s.M > C.motionThreshold) {
      bad = true;
      Stage2.penalty += s.M * C.motionPenalty * dt;
      Sound.setHighFreq(s.M);
      Stage2.glitchLv = Math.max(Stage2.glitchLv, 0.3 + s.M * 0.7);
      const text = '目を逸らさないでください。';
      if (FX.showComment(text, 's2-motion', C.warningCooldownSec, 2000)) Recorder.event('warning', { kind: 'motion', text });
    }
    if (s.V > C.voiceThreshold) {
      bad = true;
      Stage2.penalty += C.voicePenalty * dt;
      Stage2.noiseClock -= dt;
      if (Stage2.noiseClock <= 0) { Stage2.noiseClock = 1; Sound.noiseBurst(0.12, 0.15); }
      const text = '発声を検知。';
      if (FX.showComment(text, 's2-voice', C.warningCooldownSec, 2000)) Recorder.event('warning', { kind: 'voice', text });
    }
    if (!inside && !inGrace) {
      bad = true;
      Stage2.penalty += C.outPenalty * dt;
      const text = 'カーソルが離れています。';
      if (FX.showComment(text, 's2-out', C.warningCooldownSec, 2000)) Recorder.event('warning', { kind: 'cursor', text });
    }
    $('s2-target').classList.toggle('is-out', !inside);
    FX.vignette(!inside && !inGrace ? 0.8 : Stage2.approach * 0.4);

    if (bad) Stage2.calm = 0; else Stage2.calm += dt;
    const isCalm = Stage2.calm >= C.calmHoldSec;
    if (isCalm) {
      Sound.setHighFreq(0, 0.3);   // 約 1 秒で消える
      Stage2.penalty = Math.max(0, Stage2.penalty - C.recoverPerSec * dt);
    }
    Stage2.glitchLv = Math.max(0, Stage2.glitchLv - dt * (isCalm ? 1 : 0.15));
    FX.glitch(Stage2.glitchLv);

    Stage2.approach = Math.min(Stage2.t, C.durationSec) / C.durationSec * C.baseApproach + Stage2.penalty;
    Stage2.renderEntities(Math.min(1, Stage2.approach));
    Sound.setDrone(0.15 + Math.min(1, Stage2.approach) * 0.5);

    $('s2-timer').textContent = `残り ${Math.max(0, Math.ceil(C.durationSec - Stage2.t))} 秒`;
    $('s2-guide').textContent = inGrace ? 'カーソルを黒い点の円の中に合わせてください' : '';

    if (Stage2.approach >= 1) {
      Game.gameOver('存在が中央に到達しました。あなたは目を逸らしました。');
      return;
    }
    if (Stage2.t >= C.durationSec) Game.clear();
  },

  getAnomaly() {
    return Math.min(100, Stage2.approach * 100);
  },

  onPause() {},
  onResume() {},

  end() {
    Sound.setHighFreq(0, 0.05);
    FX.vignette(0);
    FX.glitch(0);
    $('s2-field').classList.remove('warp');
  }
};

/* =========================================================
   Stage3：強制シャットダウン
   ========================================================= */
const Stage3 = {
  t: 0,
  progress: 0,
  holding: false,
  spawnClock: 0,
  spawned: 0,
  closed: 0,
  calm: 0,
  autoClock: 0,
  errors: [],
  finishing: false,
  finishT: 0,
  clearTimeMs: 0,
  invertCd: 0,

  start() {
    Stage3.t = 0;
    Stage3.progress = 0;
    Stage3.holding = false;
    Stage3.spawnClock = 0;
    Stage3.spawned = 0;
    Stage3.closed = 0;
    Stage3.calm = 0;
    Stage3.autoClock = 0;
    Stage3.errors = [];
    Stage3.finishing = false;
    Stage3.invertCd = 0;
    $('s3-error-layer').innerHTML = '';
    $('s3-bg').style.opacity = Assets.urls.error ? String(CONFIG.stage3.bgMinOpacity) : '0';
    $('s3-progress').classList.remove('is-holding');
    Stage3.renderProgress(1);
    $('s3-hint').textContent = 'スペースキーを押し続けて強制終了してください';
    $('s3-hint').classList.remove('is-calm');
    Sound.setDrone(0.1);
  },

  spawnError() {
    const w = document.createElement('div');
    w.className = 'error-window';
    w.style.left = (20 + Math.random() * (1280 - 360)).toFixed(0) + 'px';
    w.style.top = (20 + Math.random() * (656 - 280)).toFixed(0) + 'px';
    const msgs = TEXT.errorMessages;
    const msg = msgs[Math.floor(Math.random() * msgs.length)];
    w.innerHTML =
      '<div class="error-titlebar"><span>ECHO.exe — 致命的エラー</span>' +
      '<button class="error-close" type="button" aria-label="閉じる">×</button></div>' +
      `<div class="error-body"><span>${escapeHtml(msg)}</span></div>`;
    w.querySelector('.error-close').addEventListener('click', e => {
      e.currentTarget.blur();   // フォーカス残りによるスペースキーでの連打を防ぐ
      Stage3.closeError(w, true);
    });
    $('s3-error-layer').appendChild(w);
    Stage3.errors.push(w);
    Stage3.spawned++;
    Sound.beep(620, 0.08, 0.12, 'square');
  },

  closeError(w, byUser) {
    if (Game.paused) return;
    const i = Stage3.errors.indexOf(w);
    if (i < 0) return;
    Stage3.errors.splice(i, 1);
    w.remove();
    if (byUser) { Stage3.closed++; Sound.beep(300, 0.04, 0.06); }
  },

  autoClose() {
    if (Stage3.errors.length) Stage3.closeError(Stage3.errors[0], false);
  },

  setHolding(on) {
    Stage3.holding = on;
    $('s3-progress').classList.toggle('is-holding', on);
  },

  renderProgress(rate) {
    $('s3-progress-fill').style.width = Stage3.progress + '%';
    $('s3-progress-label').textContent = `強制終了 ${Stage3.progress.toFixed(1)}%　　速度 ×${rate.toFixed(2)}`;
  },

  update(dt, s) {
    const C = CONFIG.stage3;
    if (Stage3.finishing) {
      Stage3.finishT -= dt;
      if (Stage3.finishT <= 0) {
        Stage3.finishing = false;
        Game.clear({ timeMs: Stage3.clearTimeMs });
      }
      return;
    }
    Stage3.t += dt;

    // エラーの出現（声が大きいほど間隔が短い）
    const interval = Math.max(C.spawnMinSec, C.spawnBaseSec - C.spawnVoiceSlope * s.V);
    Stage3.spawnClock += dt;
    const need = Stage3.spawned === 0 ? C.firstSpawnSec : interval;
    if (Stage3.spawnClock >= need) { Stage3.spawnClock = 0; Stage3.spawnError(); }

    // 落ち着いているとエラーが自動で閉じる
    if (s.M < C.calmThreshold && s.V < C.calmThreshold) Stage3.calm += dt; else Stage3.calm = 0;
    const isCalm = Stage3.calm >= C.calmHoldSec;
    if (isCalm) {
      Stage3.autoClock += dt;
      if (Stage3.autoClock >= C.autoCloseSec) { Stage3.autoClock = 0; Stage3.autoClose(); }
    } else {
      Stage3.autoClock = 0;
    }
    const hint = $('s3-hint');
    hint.classList.toggle('is-calm', isCalm);
    hint.textContent = isCalm ? '被験者の安定を確認。エラーを自動修復中…' : 'スペースキーを押し続けて強制終了してください';

    // 進捗
    const n = Stage3.errors.length;
    const errF = n >= C.errStopAt ? 0 : (n >= C.errSlowAt ? C.errSlowFactor : 1);
    const calmF = clamp(C.calmMax - C.calmSlope * Math.max(s.M, s.V), C.calmMax - C.calmSlope, C.calmMax);
    if (Stage3.holding) Stage3.progress = Math.min(100, Stage3.progress + C.baseRate * calmF * errF * dt);
    Stage3.renderProgress(calmF * errF);

    // 揺れ・色反転・音
    FX.shake(s.M * C.shakeMaxPx);
    Stage3.invertCd -= dt;
    if (s.M > C.invertMotion && Stage3.invertCd <= 0) {
      if (FX.invertFlash()) Stage3.invertCd = C.invertCooldownSec;
    }
    Sound.setDrone(0.1 + n / C.maxErrors * 0.9);
    FX.glitch(n / C.maxErrors);
    if (Assets.urls.error) $('s3-bg').style.opacity = (C.bgMinOpacity + (C.bgMaxOpacity - C.bgMinOpacity) * Math.min(1, n / C.errStopAt)).toFixed(3);

    if (Stage3.progress >= 100) {
      Stage3.finishing = true;
      Stage3.finishT = C.finishDelaySec;
      Stage3.clearTimeMs = Game.stageTime * 1000;
      Stage3.setHolding(false);
      Stage3.errors.slice().forEach(w => w.remove());
      Stage3.errors = [];
      FX.shake(0);
      FX.glitch(0);
      Sound.setDrone(0);
      Sound.beep(110, 1.2, 0.3, 'sine');
      $('app').classList.add('fade-black');
      Recorder.event('shutdown_complete', {});
      return;
    }
    if (n >= C.maxErrors) {
      Game.gameOver('エラーが限界数に達しました。システムは制御を失いました。');
      return;
    }
    if (Stage3.t >= C.timeLimitSec) Game.gameOver('制限時間を超過しました。強制終了に失敗。');
  },

  getAnomaly() {
    return Math.min(100, Stage3.errors.length / CONFIG.stage3.maxErrors * 100);
  },

  onPause() {
    Stage3.setHolding(false);
  },

  onResume() {},

  end() {
    Stage3.setHolding(false);
    Stage3.errors.slice().forEach(w => w.remove());
    Stage3.errors = [];
    Stage3.finishing = false;
    FX.shake(0);
    FX.glitch(0);
    $('app').classList.remove('fade-black');
  }
};

const STAGES = { 1: Stage1, 2: Stage2, 3: Stage3 };
