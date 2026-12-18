// PROTOCOL: ECHO — 各ステージ：Stage1（キャリブレーション）/ Stage2（注視テスト）/ Stage3（強制シャットダウン）
'use strict';

/* =========================================================
   Stage1：キャリブレーション（質問＋サブリミナル＋自分の映像）
   ========================================================= */
const Stage1 = {
  idx: 0,
  qTime: 0,
  phase: 'idle',      // asking / between / done
  shown: 0,
  text: '',           // いま表示中の質問文
  typeT0: 0,          // タイプライター表示を始めた時刻
  enabled: false,
  enableAt: 0,
  stimAt: null,
  stimDone: false,
  camDone: false,
  sfxDone: false,
  flashOff: 0,
  win: null,
  timeouts: 0,
  detections: 0,
  voiceHold: 0,
  nextIn: 0,
  needRestart: false,
  glitchT: 0,
  alone: null,        // 「あなたは今、一人ですか？」への回答

  start() {
    Stage1.timeouts = 0;
    Stage1.detections = 0;
    Stage1.voiceHold = 0;
    Stage1.glitchT = 0;
    Stage1.alone = null;
    Stage1.showQuestion(0);
    Sound.setDrone(0.06);
  },

  q() {
    return CONFIG.stage1.questions[Stage1.idx];
  },

  showQuestion(i) {
    const C = CONFIG.stage1, q = C.questions[i];
    Stage1.idx = i;
    Stage1.qTime = 0;
    Stage1.phase = 'asking';
    Stage1.shown = 0;
    Stage1.typeT0 = 0;
    // 「本当に一人ですか？」は、一人だと答えたかどうかで文言を変える
    Stage1.text = (q.kind === 'behind' && Stage1.alone !== 'はい' && q.altText) ? q.altText : q.text;
    Stage1.enabled = false;
    Stage1.stimAt = q.stimulusAt;
    Stage1.stimDone = false;
    Stage1.camDone = false;
    Stage1.sfxDone = false;
    Stage1.win = null;
    Stage1.flashOff = 0;
    Stage1.needRestart = false;
    if (q.camAt != null) Stage1.enableAt = q.camAt + C.enableAfterCamSec;
    else if (q.stimulusAt != null) Stage1.enableAt = q.stimulusAt + C.flashMs / 1000 + C.enableAfterStimSec;
    else Stage1.enableAt = C.enableDelaySec;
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
    Stage1.showFigure();
    // v3：後半の問から、自分の声が遅れて返ってくる
    if (i + 1 === C.echoFromQ) {
      VoiceEcho.setLevel(C.echoGain);
      Recorder.event('echo_on', { q: i + 1 });
    }
  },

  showFigure() {
    $('s1-figure').classList.remove('is-off');
    $('s1-cam').classList.remove('is-on');
    CamFX.detach($('s1-cam'));
  },

  // 図形をプレイヤーのライブ映像に切り替える
  swapToCamera() {
    const q = Stage1.q();
    Stage1.camDone = true;
    $('s1-figure').classList.add('is-off');
    $('s1-cam').classList.add('is-on');
    const behind = q.kind === 'behind' && Stage1.alone === 'はい';
    CamFX.attach($('s1-cam'), { entity: behind ? 0.001 : false, entityX: 0.55, delay: !!q.delay, label: behind ? 'SUBJECT FEED — 2 ENTITIES' : 'SUBJECT FEED' });
    FX.tear();
    Sound.noiseBurst(0.08, 0.12);
    if (q.swapText) {
      Stage1.text = q.swapText;
      Stage1.typeT0 = Stage1.qTime;
      Stage1.shown = 0;
      $('s1-question').classList.add('typewriter');
    }
    Recorder.event('camera_swap', { q: Stage1.idx + 1, kind: q.kind, alone: Stage1.alone, entity: behind, delayed: !!q.delay });
  },

  typewrite() {
    const text = Stage1.text;
    const n = Math.min(text.length, Math.floor((Stage1.qTime - Stage1.typeT0) / CONFIG.stage1.typeCharSec));
    if (n !== Stage1.shown) {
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
    const C = CONFIG.stage1, q = Stage1.q();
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
    if (q.camAt != null && !Stage1.camDone && Stage1.qTime >= q.camAt) Stage1.swapToCamera();
    // 背後の存在を、数秒かけてゆっくり濃くする
    if (q.kind === 'behind' && Stage1.camDone && Stage1.alone === 'はい') {
      const tg = CamFX.targets.find(x => x.canvas.id === 's1-cam');
      if (tg) tg.opts.entity = clamp((Stage1.qTime - q.camAt) / C.behindRampSec, 0.001, 1) * 0.7;
    }
    if (q.sfx && !Stage1.sfxDone && Stage1.qTime >= q.sfx.at) {
      Stage1.sfxDone = true;
      Audio3D.play(q.sfx);
      Recorder.event('sfx', { q: Stage1.idx + 1, sfx: q.sfx.type });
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
      FX.tear();
      Audio3D.thump(Sound.ctx ? Sound.ctx.currentTime : 0, 0.3);
      Stage1.glitchT = 0.8;
    }
  },

  onAnswer(answer) {
    if (Game.state !== 'play' || Game.paused || Stage1.phase !== 'asking' || !Stage1.enabled) return;
    const q = Stage1.q();
    Recorder.event('answer', { q: Stage1.idx + 1, answer, rtMs: Math.round(Stage1.qTime * 1000), kind: q.kind || null });
    if (q.kind === 'alone') Stage1.alone = answer;
    Stage1.timeouts = 0;
    if (Recorder.current) Recorder.current.live.answered = (Recorder.current.live.answered || 0) + 1;   // v4：スコア用
    Sound.beep(880, 0.04, 0.03);
    if (Stage1.idx === CONFIG.stage1.questions.length - 1) {
      FX.showComment('回答に関わらず、テストは続行されます。', null, 0, 2500);
    } else if (q.kind === 'self' && answer === 'いいえ') {
      FX.showComment('では、そこに映っているのは誰ですか？', null, 0, 2500);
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
    // v4：時間内に必ず終わるよう、無回答が続いても失敗にせず次の問へ進む
    Recorder.event('answer', { q: Stage1.idx + 1, timeout: true });
    Stage1.timeouts++;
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
    VoiceEcho.setLevel(0);
    Stage1.showFigure();
    FX.glitch(0);
  }
};

/* =========================================================
   Stage2：注視テスト（90 秒・3 段階）
   ========================================================= */
const Stage2 = {
  t: 0,
  penalty: 0,
  approach: 0,
  rush: 0,            // カーソルが外れている間、存在が一気に迫る量（見た目）
  outTime: 0,
  calm: 0,
  still: 0,
  glitchLv: 0,
  ph1: 0,
  ph2: 0,
  cx: 640,
  cy: 330,
  dotX: 640,
  dotY: 330,
  radius: 60,
  noiseClock: 0,
  phaseNo: 0,
  warpIdx: 0,
  sfxIdx: 0,
  silent: false,
  scared: false,
  breath: false,
  breathSamples: 0,
  breathOk: 0,
  betrayalChecked: false,
  betrayalT: 0,
  recalled: false,    // v3
  bo1: false,         // v3：ジャンプスケア前の暗転
  bo2: false,         // v3：裏切り演出前の暗転

  start() {
    const C = CONFIG.stage2;
    Object.assign(Stage2, {
      t: 0, penalty: 0, approach: 0, rush: 0, outTime: 0, calm: 0, still: 0, glitchLv: 0,
      ph1: 0, ph2: 0, radius: C.radiusStart, noiseClock: 0, phaseNo: 0, warpIdx: 0, sfxIdx: 0,
      silent: false, scared: false, breath: false, breathSamples: 0, breathOk: 0,
      betrayalChecked: false, betrayalT: 0, recalled: false, bo1: false, bo2: false, reached: false
    });
    Stage2.moveDot(0);
    Stage2.drawCursor();
    Stage2.renderEntities(0);
    $('s2-target').classList.remove('is-out');
    $('s2-guide').textContent = '指でなぞって、黄色の照準を円の中に合わせてください';
    $('s2-breath').classList.remove('is-on');
    $('s2-field').classList.add('warp');
    Stage2.showPhase(1);
  },

  showPhase(n) {
    Stage2.phaseNo = n;
    const el = $('s2-phase');
    el.textContent = `PHASE ${n} / 3`;
    el.classList.add('is-show');
    setTimeout(() => el.classList.remove('is-show'), 1800);
    if (!Stage2.silent) Sound.setDrone(CONFIG.stage2.droneByPhase[n - 1]);
    Recorder.event('phase', { phase: n });
  },

  lv() {
    return Math.min(2, Math.floor(Stage2.t / CONFIG.stage2.phaseSec));
  },

  moveDot(dt) {
    const C = CONFIG.stage2, lv = Stage2.lv();
    Stage2.ph1 += 2 * Math.PI * C.pathFreq[lv] * dt;
    Stage2.ph2 += 2 * Math.PI * C.pathFreq[lv] * 1.37 * dt;
    Stage2.dotX = Stage2.cx + C.pathAmpX[lv] * Math.sin(Stage2.ph1);
    Stage2.dotY = Stage2.cy + C.pathAmpY[lv] * Math.sin(Stage2.ph2 + 1.1);
    Stage2.radius = C.radiusStart + (C.radiusEnd - C.radiusStart) * Math.min(1, Stage2.t / C.durationSec);
    const tg = $('s2-target'), R = Stage2.radius;
    tg.style.left = Stage2.dotX + 'px';
    tg.style.top = Stage2.dotY + 'px';
    tg.style.width = tg.style.height = (R * 2) + 'px';
    tg.style.margin = `${-R}px 0 0 ${-R}px`;
    $('s2-field').style.setProperty('--warp', (1 + lv + Stage2.approach * 2).toFixed(2));
  },

  // 点を軌道上の別の場所へ瞬間移動させる（乱数を使わず、全被験者で同じ動きにする）
  warp(amount, cause) {
    Stage2.ph1 += amount;
    Stage2.ph2 += amount * 0.7;
    FX.tear();
    Recorder.event('target_warp', { cause });
  },

  // v3.1：絵に紛れないよう、マウスの位置に専用の照準を描く
  drawCursor() {
    const el = $('s2-cursor'), m = Game.mouse;
    el.style.display = m.valid ? 'block' : 'none';
    if (!m.valid) return;
    el.style.left = m.x + 'px';
    el.style.top = m.y + 'px';
    el.classList.toggle('is-in', Stage2.isCursorInside());
  },

  isCursorInside() {
    const m = Game.mouse;
    if (!m.valid) return false;
    const dx = m.x - Stage2.dotX, dy = (m.y - 64) - Stage2.dotY;
    const R = Stage2.radius;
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

  onSpike(sp) {
    // 驚いて体が動いた瞬間、点も跳ぶ
    if (sp.kind === 'motion' && !Stage2.betrayalT) Stage2.warp(CONFIG.stage2.spikeJumpPhase, 'motion');
  },

  update(dt, s) {
    const C = CONFIG.stage2;

    // 裏切り演出の最中
    if (Stage2.betrayalT > 0) {
      Stage2.betrayalT -= dt;
      Horror.betrayalProgress(1 - Stage2.betrayalT / C.betrayalDurSec);
      if (Stage2.betrayalT <= 0) {
        Horror.hideBetrayal();
        Stage2.finishBreath();
        Game.clear();
      }
      return;
    }

    Stage2.t += dt;
    const t = Stage2.t;

    // 段階の切り替え
    const ph = Stage2.lv() + 1;
    if (ph !== Stage2.phaseNo) Stage2.showPhase(ph);

    // 固定のワープ
    while (Stage2.warpIdx < C.warpTimes.length && t >= C.warpTimes[Stage2.warpIdx]) {
      Stage2.warp(C.warpPhase, 'scheduled');
      Stage2.warpIdx++;
    }
    // 固定の効果音
    while (Stage2.sfxIdx < C.sfx.length && t >= C.sfx[Stage2.sfxIdx].at) {
      const fx = C.sfx[Stage2.sfxIdx];
      if (!Stage2.silent) Audio3D.play(fx);
      Recorder.event('sfx', { sfx: fx.type, at: fx.at });
      Stage2.sfxIdx++;
    }
    // 無音 → ジャンプスケア
    if (!Stage2.silent && !Stage2.scared && t >= C.silenceSec) {
      Stage2.silent = true;
      Audio3D.setHeartbeat(false);
      Sound.setDrone(0);
      Sound.setHighFreq(0, 0.3);
      Recorder.event('silence_start', {});
    }
    // v3：実測値の読み上げ
    if (!Stage2.recalled && t >= 5) {
      Stage2.recalled = true;
      Horror.recall(2);
    }
    // v3：ジャンプスケアの直前に、完全な暗転＋無音
    if (!Stage2.scared && !Stage2.bo1 && t >= C.blackoutBeforeScareSec) {
      Stage2.bo1 = true;
      Horror.setBlackout(true);
    }
    if (!Stage2.scared && t >= C.jumpScareSec) {
      Stage2.scared = true;
      Stage2.silent = false;
      Horror.setBlackout(false);
      Horror.jumpScare('stage2');
      Audio3D.setHeartbeat(true);
      Audio3D.hbLevel = 0.8;
      Sound.setDrone(C.droneByPhase[Stage2.lv()]);
    }

    // v3：裏切り演出の直前にも暗転する（暗転中も静止は判定する）
    if (!Stage2.bo2 && t >= C.blackoutBeforeBetrayalSec) {
      Stage2.bo2 = true;
      $('s2-breath').classList.remove('is-on');
      Horror.setBlackout(true);
    }
    if (s.M < C.betrayalStillM && s.V < C.breathThreshold) Stage2.still += dt; else Stage2.still = 0;
    if (!Stage2.betrayalChecked && t >= C.betrayalSec) {
      Stage2.betrayalChecked = true;
      Horror.setBlackout(false);
      if (Stage2.still >= C.betrayalStillSec) {
        Stage2.betrayalT = C.betrayalDurSec;
        Horror.betrayal('stage2', '動かなければ、安全だと思いましたか？');
        return;
      }
      Recorder.event('betrayal', { tag: 'stage2', triggered: false, M: +s.M.toFixed(3), V: +s.V.toFixed(3) });
      $('s2-breath').classList.add('is-on');   // 残りの数秒は息止めの表示に戻す
    }
    // 暗転中は点だけ動かし、罰は与えない（見えないため）
    if (Horror.blackoutOn) {
      Stage2.moveDot(dt);
      $('s2-timer').textContent = `残り ${Math.max(0, Math.ceil(C.durationSec - t))} 秒`;
      return;
    }

    Stage2.moveDot(dt);
    Stage2.drawCursor();
    const inGrace = t < C.graceSec;
    const inside = Stage2.isCursorInside();
    let bad = false;

    if (s.M > C.motionThreshold) {
      bad = true;
      Stage2.penalty += s.M * C.motionPenalty * dt;
      if (!Stage2.silent) Sound.setHighFreq(s.M);
      Stage2.glitchLv = Math.max(Stage2.glitchLv, 0.3 + s.M * 0.7);
      const text = '目を逸らさないでください。';
      if (FX.showComment(text, 's2-motion', C.warningCooldownSec, 2000)) Recorder.event('warning', { kind: 'motion', text });
    }
    if (s.V > C.voiceThreshold) {
      bad = true;
      Stage2.penalty += C.voicePenalty * dt;
      Stage2.noiseClock -= dt;
      if (Stage2.noiseClock <= 0 && !Stage2.silent) { Stage2.noiseClock = 1; Sound.noiseBurst(0.12, 0.12); }
      const text = '静かにしてください。';
      if (FX.showComment(text, 's2-voice', C.warningCooldownSec, 2000)) Recorder.event('warning', { kind: 'voice', text });
    }
    if (!inside && !inGrace) {
      bad = true;
      Stage2.outTime += dt;
      Stage2.penalty += C.outPenalty * dt;
      Stage2.rush = Math.min(C.outRushMax, Stage2.rush + C.outRushPerSec * dt);
      if (!Stage2.silent) Sound.setHighFreq(Math.min(1, 0.35 + Stage2.outTime * 0.5));
      const text = '照準が離れています。';
      if (FX.showComment(text, 's2-out', C.warningCooldownSec, 2000)) Recorder.event('warning', { kind: 'cursor', text });
    } else {
      Stage2.outTime = 0;
      Stage2.rush = Math.max(0, Stage2.rush - C.outRushDecay * dt);
    }
    $('s2-target').classList.toggle('is-out', !inside);
    FX.vignette(!inside && !inGrace ? 0.8 : Stage2.approach * 0.4);
    // v4：スコア用に、円の中にいられた時間を数える（開始直後の猶予と暗転中は除く）
    if (!inGrace && Recorder.current) {
      const lv = Recorder.current.live;
      lv.eligibleMs = (lv.eligibleMs || 0) + dt * 1000;
      if (inside) lv.insideMs = (lv.insideMs || 0) + dt * 1000;
    }

    // 残り 10 秒：息を止める
    if (t >= C.breathStartSec) {
      if (!Stage2.breath) {
        Stage2.breath = true;
        $('s2-breath').classList.add('is-on');
        Recorder.event('breath_start', {});
        Audio3D.hbLevel = Math.max(Audio3D.hbLevel, 0.6);
      }
      Stage2.breathSamples++;
      const loud = s.V > C.breathThreshold;
      if (loud) {
        bad = true;
        Stage2.penalty += C.breathPenalty * dt;
        if (FX.showComment('まだ、呼吸が聞こえています。', 's2-breath', 3, 1800)) Recorder.event('warning', { kind: 'breath', text: 'まだ、呼吸が聞こえています。' });
      } else {
        Stage2.breathOk++;
      }
      if (Recorder.current) { Recorder.current.live.breathOk = Stage2.breathOk; Recorder.current.live.breathSamples = Stage2.breathSamples; }
      $('s2-breath-meter').style.width = Math.min(100, s.V / Math.max(0.01, C.breathThreshold) * 50) + '%';
      $('s2-breath-meter').classList.toggle('is-loud', loud);
    }

    if (bad) Stage2.calm = 0; else Stage2.calm += dt;
    const isCalm = Stage2.calm >= C.calmHoldSec;
    if (isCalm) {
      Sound.setHighFreq(0, 0.3);   // 約 1 秒で消える
      Stage2.penalty = Math.max(0, Stage2.penalty - C.recoverPerSec * dt);
    }
    Stage2.glitchLv = Math.max(0, Stage2.glitchLv - dt * (isCalm ? 1 : 0.15));
    FX.glitch(Stage2.glitchLv);

    Stage2.approach = Math.min(t, C.durationSec) / C.durationSec * C.baseApproach + Stage2.penalty;
    Stage2.renderEntities(Math.min(1, Stage2.approach + Stage2.rush));

    $('s2-timer').textContent = `残り ${Math.max(0, Math.ceil(C.durationSec - t))} 秒`;
    $('s2-guide').textContent = inGrace ? '指でなぞって、黄色の照準を円の中に合わせてください' : '';

    // v4：存在が中央に届いても失敗にせず、時間まで続ける（スコアが下がる）
    if (Stage2.approach >= 1 && !Stage2.reached) {
      Stage2.reached = true;
      FX.showComment('存在が中央に到達しました。', null, 0, 2500);
      Recorder.event('entity_reached', {});
    }

    if (t >= C.durationSec) {
      Stage2.finishBreath();
      Game.clear();
    }
  },

  finishBreath() {
    if (Stage2.breath && Stage2.breathSamples) {
      Recorder.event('breath_hold', { okRate: +(Stage2.breathOk / Stage2.breathSamples).toFixed(3) });
      Stage2.breathSamples = 0;
    }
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
    $('s2-breath').classList.remove('is-on');
    $('s2-cursor').style.display = 'none';
    Horror.hideBetrayal();
  }
};

/* =========================================================
   Stage3：強制シャットダウン（v3 全面改修）
   - スペースキーを押し、かつ動いていないときだけ進捗が進む（大きく動くと戻る）
   - 取り乱すとエラー増殖、落ち着くと停止（v2 から継続）
   - 固定時刻：追いかける窓・遅れた映像の窓・罠の窓・カメラを塞ぐ脅威
   - 進捗 90% で最終認証（叫ぶ）
   ========================================================= */
const Stage3 = {
  t: 0,
  progress: 0,
  holding: false,
  spawnClock: 0,
  spawned: 0,
  normalSpawned: 0,
  closed: 0,
  calm: 0,
  autoClock: 0,
  errors: [],
  finishing: false,
  finishT: 0,
  clearTimeMs: 0,
  invertCd: 0,
  mode: '',
  recalled: false,
  chaseIdx: 0,
  delayIdx: 0,
  trapIdx: 0,
  threat: null,       // { state: 'blackout' | 'active' | 'done', t0, cover }
  shout: null,        // { state: 'blackout' | 'active' | 'done', t0, hold, peakV, peakDb }

  start() {
    Object.assign(Stage3, {
      t: 0, progress: 0, holding: false, spawnClock: 0, spawned: 0, normalSpawned: 0, closed: 0, calm: 0,
      autoClock: 0, errors: [], finishing: false, invertCd: 0, mode: '', recalled: false,
      chaseIdx: 0, delayIdx: 0, trapIdx: 0, threat: null, shout: null, progHist: []
    });
    Sensors.expectCoverUntil = 0;   // v4.3
    $('s3-error-layer').innerHTML = '';
    $('s3-bg').style.opacity = Assets.urls.error ? String(CONFIG.stage3.bgMinOpacity) : '0';
    $('s3-progress').classList.remove('is-holding');
    $('s3-threat').classList.remove('is-on');
    $('s3-shout').classList.remove('is-on');
    Stage3.renderProgress('');
    $('s3-hint').textContent = '左下のボタンを長押しして強制終了してください。動くと止まります';
    Stage3.setMode('normal');
    Sound.setDrone(0.08);
    VoiceEcho.setLevel(CONFIG.stage3.echoGain);
  },

  setMode(mode) {
    if (Stage3.mode === mode) return;
    const prev = Stage3.mode;
    Stage3.mode = mode;
    const el = $('s3-status');
    el.classList.toggle('is-panic', mode === 'panic' || mode === 'blind');
    el.classList.toggle('is-stable', mode === 'stable');
    el.textContent = {
      panic: 'パニックを検知：エラー増殖',
      stable: '安定を確認：エラーの増殖を停止',
      blind: '観測不能：カメラが塞がれています（進捗停止）',
      normal: '被験者を監視中'
    }[mode];
    if (prev) Recorder.event('stage3_mode', { from: prev, to: mode });
    if (mode === 'panic') { FX.tear(); Audio3D.whisper(0, 0.8, 0.12); }
  },

  /* ---------- エラー窓 ---------- */
  makeWindow(title, bodyHtml, cls) {
    const w = document.createElement('div');
    w.className = 'error-window' + (cls ? ' ' + cls : '');
    w.style.left = (20 + Math.random() * (1280 - 360)).toFixed(0) + 'px';
    w.style.top = (60 + Math.random() * (656 - 320)).toFixed(0) + 'px';
    w.innerHTML =
      `<div class="error-titlebar"><span>${escapeHtml(title)}</span>` +
      '<button class="error-close" type="button" aria-label="閉じる">×</button></div>' +
      `<div class="error-body">${bodyHtml}</div>`;
    w.querySelector('.error-close').addEventListener('click', e => {
      e.currentTarget.blur();   // フォーカス残りによるスペースキーでの連打を防ぐ
      Stage3.closeError(w, true);
    });
    $('s3-error-layer').appendChild(w);
    Stage3.errors.push(w);
    Stage3.spawned++;
    return w;
  },

  spawnError() {
    const C = CONFIG.stage3;
    if (Stage3.errors.length >= C.maxErrors) return;   // v4：上限に達しても失敗にせず、それ以上は増やさない
    Stage3.normalSpawned++;
    const withCam = Sensors.hasCam && Stage3.normalSpawned % C.camWindowEvery === 0;
    if (withCam) {
      const w = Stage3.makeWindow('ECHO.exe — 致命的エラー', '<canvas class="error-cam" width="320" height="110"></canvas>', 'has-cam');
      CamFX.attach(w.querySelector('canvas'), { label: 'SUBJECT LIVE' });
    } else {
      const msgs = TEXT.errorMessages;
      Stage3.makeWindow('ECHO.exe — 致命的エラー', `<span>${escapeHtml(msgs[Math.floor(Math.random() * msgs.length)])}</span>`);
    }
    Sound.beep(620, 0.06, 0.05, 'square');
  },

  // 固定時刻に出る特殊な窓
  spawnSpecial(kind) {
    let w;
    if (kind === 'chase') {
      w = Stage3.makeWindow('ECHO.exe — 追跡中', '<span>逃げても、無駄です。</span>', 'is-chase');
      w._chase = true;
    } else if (kind === 'delay' && Sensors.hasCam) {
      w = Stage3.makeWindow(`SUBJECT FEED — 遅延 ${CONFIG.horror.videoDelaySec.toFixed(1)} 秒`, '<canvas class="error-cam" width="320" height="110"></canvas>', 'has-cam is-delay');
      w._delayBorn = Stage3.t;
      w._tg = CamFX.attach(w.querySelector('canvas'), { delay: true, entity: 0.001, entityX: 0.78, entityScale: 0.55, label: 'SUBJECT FEED' });
    } else if (kind === 'delay') {
      w = Stage3.makeWindow('SUBJECT FEED — 信号なし', '<span>映像が取得できません。……それでも、見えています。</span>');
    } else if (kind === 'trap') {
      const msgs = TEXT.errorMessages;
      w = Stage3.makeWindow('ECHO.exe — 致命的エラー', `<span>${escapeHtml(msgs[Stage3.trapIdx % msgs.length])}</span>`);
      w._trap = Stage3.trapIdx;
    }
    Sound.beep(520, 0.08, 0.05, 'square');
    Recorder.event('special_window', { kind, idx: kind === 'trap' ? w._trap : undefined });
  },

  closeError(w, byUser) {
    if (Game.paused) return;
    const i = Stage3.errors.indexOf(w);
    if (i < 0) return;
    Stage3.errors.splice(i, 1);
    const cv = w.querySelector('canvas');
    if (cv) CamFX.detach(cv);
    w.remove();
    if (byUser) {
      Stage3.closed++;
      if (Recorder.current) Recorder.current.live.closed = Stage3.closed;   // v4：スコア用
      Sound.beep(300, 0.04, 0.03);
      if (w._trap != null) Stage3.trap(w._trap);
    }
  },

  // 罠の窓：× を押すと顔が飛び出す
  trap(idx) {
    const t = now();
    if (FX.canFlash(t)) {
      FX.registerFlash(t);
      const fl = $('flash-layer');
      fl.classList.add('is-on', 'jumpscare');
      $('hud').classList.add('is-scare');
      setTimeout(() => { fl.classList.remove('is-on', 'jumpscare'); $('hud').classList.remove('is-scare'); }, 250);
    }
    const play = $('scr-play');
    play.classList.remove('scare-shake');
    void play.offsetWidth;
    play.classList.add('scare-shake');
    setTimeout(() => play.classList.remove('scare-shake'), 650);
    if (!Sound.playSample('jumpscare', { vol: 0.45 })) Sound.noiseBurst(0.3, 0.4);
    Audio3D.dissonance(0.6, 0.07);
    Recorder.event('trap_triggered', { idx, onsetM: +Sensors.M.toFixed(3), onsetV: +Sensors.V.toFixed(3) });
  },

  autoClose() {
    // 罠・追いかける窓・遅れた映像の窓は自動では閉じない（固定の演出を全員に見せるため）
    const w = Stage3.errors.find(x => x._trap == null && !x._chase && !x._delayBorn);
    if (w) Stage3.closeError(w, false);
  },

  removeAll() {
    Stage3.errors.slice().forEach(w => {
      const cv = w.querySelector('canvas');
      if (cv) CamFX.detach(cv);
      w.remove();
    });
    Stage3.errors = [];
  },

  setHolding(on) {
    Stage3.holding = on;
    $('s3-progress').classList.toggle('is-holding', on);
  },

  renderProgress(note) {
    $('s3-progress-fill').style.width = Stage3.progress + '%';
    $('s3-progress-label').textContent = `強制終了 ${Stage3.progress.toFixed(1)}%${note ? '　　' + note : ''}`;
  },

  /* ---------- 固定時刻の演出 ---------- */
  updateThreat(dt, s) {
    const C = CONFIG.stage3, H = CONFIG.horror;
    const th = Stage3.threat;
    if (!th) {
      if (Stage3.t < C.coverThreatSec || Stage3.shout) return;
      if (!Sensors.hasCam) {
        Stage3.threat = { state: 'done' };
        Recorder.event('cover_threat_result', { result: 'skipped' });
      if (Recorder.current) Recorder.current.live.cover = 'skipped';
        return;
      }
      Stage3.threat = { state: 'blackout', t0: Stage3.t, cover: 0 };
      Horror.setBlackout(true);
      return;
    }
    if (th.state === 'blackout' && Stage3.t - th.t0 >= H.blackoutSec) {
      Horror.setBlackout(false);
      th.state = 'active';
      th.t0 = Stage3.t;
      $('s3-threat').classList.add('is-on');
      Sensors.expectCover(true);   // v4.3：塞ぐ指示の間は、手の動きを驚きと数えない
      Audio3D.knocks({ from: -1, to: 0, count: 9, interval: C.coverWindowSec / 10, volFrom: 0.08, volTo: 0.4 });
      Audio3D.setHeartbeat(true);
      Audio3D.hbLevel = 0.9;
      Recorder.event('cover_threat_start', {});
      Horror.obs('脅威が接近しています', true);
      return;
    }
    if (th.state !== 'active') return;
    const p = Math.min(1, (Stage3.t - th.t0) / C.coverWindowSec);
    const ent = $('s3-threat-entity');
    ent.style.transform = `translate(-50%,-50%) scale(${(0.5 + p * 1.3).toFixed(3)})`;
    ent.style.opacity = (0.35 + p * 0.65).toFixed(3);
    if (Sensors.covered) th.cover += dt;
    $('s3-threat-meter').style.width = Math.min(100, th.cover / C.coverNeedSec * 100) + '%';
    if (th.cover >= C.coverNeedSec) {
      th.state = 'done';
      Sensors.expectCover(false);   // v4.3：手を離す時間を見込んで、少しのあいだ測らない
      $('s3-threat').classList.remove('is-on');
      Recorder.event('cover_threat_result', { result: 'covered', coverMs: Math.round(th.cover * 1000), timeMs: Math.round((Stage3.t - th.t0) * 1000) });
      if (Recorder.current) Recorder.current.live.cover = 'covered';
      FX.showComment('……見えなくなれば、いなくなると思いましたか？', null, 0, 3000);
      return;
    }
    if (p >= 1) {
      th.state = 'done';
      Sensors.expectCover(false);   // v4.3
      $('s3-threat').classList.remove('is-on');
      Stage3.trap(-1);
      for (let i = 0; i < C.coverFailErrors; i++) Stage3.spawnError();
      Stage3.progress = Math.max(0, Stage3.progress - C.coverFailProgress);
      Recorder.event('cover_threat_result', { result: 'failed', coverMs: Math.round(th.cover * 1000) });
      if (Recorder.current) Recorder.current.live.cover = 'failed';
      FX.showComment('見てしまいましたね。', null, 0, 2500);
    }
  },

  updateShout(dt, s) {
    const C = CONFIG.stage3, H = CONFIG.horror;
    const sh = Stage3.shout;
    if (!sh) {
      // v4：叫びは設定で切り替え。使う場合は「進捗 90%」か「時間切れ」で移る
      if (!C.shoutEnabled) return false;
      if (Stage3.progress < C.shoutAtProgress && Stage3.t < C.timeLimitSec) return false;
      // 脅威の途中なら打ち切る
      if (Stage3.threat && Stage3.threat.state !== 'done') {
        if (Stage3.threat.state === 'blackout') Horror.setBlackout(false);
        Stage3.threat.state = 'done';
        $('s3-threat').classList.remove('is-on');
        Recorder.event('cover_threat_result', { result: 'cancelled' });
      }
      Stage3.shout = { state: 'blackout', t0: Stage3.t, hold: 0, peakV: 0, peakDb: -Infinity };
      Stage3.setHolding(false);
      Stage3.removeAll();
      FX.shake(0);
      Horror.setBlackout(true);
      return true;
    }
    if (sh.state === 'blackout') {
      if (Stage3.t - sh.t0 >= H.blackoutSec) {
        Horror.setBlackout(false);
        sh.state = 'active';
        sh.t0 = Stage3.t;
        $('s3-shout').classList.add('is-on');
        VoiceEcho.setLevel(1);
        Recorder.event('shout_start', {});
        Horror.obs('最終認証：音声入力を待機', true);
      }
      return true;
    }
    if (sh.state !== 'active') return sh.state === 'done';
    const el = Stage3.t - sh.t0;
    if (!Sensors.hasMic) {
      if (el >= 3) Stage3.finishShout(true, true);
      return true;
    }
    const dbRel = s.dB - Sensors.base().dB0;
    sh.peakV = Math.max(sh.peakV, s.V);
    sh.peakDb = Math.max(sh.peakDb, dbRel);
    if (s.V >= C.shoutThreshold) sh.hold += dt;
    else sh.hold = Math.max(0, sh.hold - dt * 3);   // 一瞬途切れても大きくは戻さない
    $('s3-shout-meter').style.width = Math.min(100, sh.hold / C.shoutHoldSec * 100) + '%';
    $('s3-shout-level').style.width = Math.min(100, s.V * 100) + '%';
    $('s3-shout-level').classList.toggle('is-over', s.V >= C.shoutThreshold);
    FX.shake(s.V * 18);
    if (sh.hold >= C.shoutHoldSec) Stage3.finishShout(true, false);
    else if (el >= C.shoutLimitSec) Stage3.finishShout(false, false);
    return true;
  },

  finishShout(success, skipped) {
    const sh = Stage3.shout;
    sh.state = 'done';
    $('s3-shout').classList.remove('is-on');
    FX.shake(0);
    Recorder.event('shout_result', {
      success, skipped,
      peakV: +sh.peakV.toFixed(3),
      peakDbRel: isFinite(sh.peakDb) ? +sh.peakDb.toFixed(1) : null,
      timeMs: Math.round((Stage3.t - sh.t0) * 1000)
    });
    // v4：叫べなくても失敗にせず、そのまま終了する（スコアは進捗のまま）
    if (success) Stage3.progress = 100;
    Stage3.finish(success ? 'shout_success' : 'shout_fail');
  },

  // v4：TEST 03 を終える（完了・時間切れ・叫びの結果のどれでも、必ずここを通る）
  finish(reason) {
    const C = CONFIG.stage3;
    if (Stage3.finishing) return;
    const remain = Math.max(0, C.timeLimitSec - Stage3.t);
    const early = reason === 'complete';
    if (Recorder.current) {
      const lv = Recorder.current.live;
      lv.progress = +Stage3.progress.toFixed(1);
      lv.closed = Stage3.closed;
      lv.earlyRemainSec = early ? +remain.toFixed(2) : 0;
      lv.reason = reason;
    }
    Recorder.event('stage3_end', { reason, progress: +Stage3.progress.toFixed(1), remainSec: +remain.toFixed(2), closed: Stage3.closed });
    if (Horror.blackoutOn) Horror.setBlackout(false);
    $('s3-threat').classList.remove('is-on');
    $('s3-shout').classList.remove('is-on');
    Stage3.removeAll();
    Stage3.renderProgress('');
    Stage3.finishing = true;
    Stage3.finishT = CONFIG.stage3.finishDelaySec;
    Stage3.clearTimeMs = Game.stageTime * 1000;
    Stage3.setHolding(false);
    FX.glitch(0);
    Sound.setDrone(0);
    Audio3D.setHeartbeat(false);
    VoiceEcho.setLevel(0);
    Sound.beep(110, 1.2, 0.2, 'sine');
    $('app').classList.add('fade-black');
    Recorder.event('shutdown_complete', {});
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

    if (!Stage3.recalled && Stage3.t >= 5) {
      Stage3.recalled = true;
      Horror.recall(3);
    }

    // 最終認証の段階（エラーも進捗操作も止まる）
    if (Stage3.updateShout(dt, s)) return;

    Stage3.updateThreat(dt, s);
    if (Horror.blackoutOn) return;

    // 固定時刻の特殊な窓
    while (Stage3.chaseIdx < C.chaseTimes.length && Stage3.t >= C.chaseTimes[Stage3.chaseIdx]) { Stage3.chaseIdx++; Stage3.spawnSpecial('chase'); }
    while (Stage3.delayIdx < C.delayTimes.length && Stage3.t >= C.delayTimes[Stage3.delayIdx]) { Stage3.delayIdx++; Stage3.spawnSpecial('delay'); }
    while (Stage3.trapIdx < C.trapTimes.length && Stage3.t >= C.trapTimes[Stage3.trapIdx]) { Stage3.spawnSpecial('trap'); Stage3.trapIdx++; }

    // 落ち着いているか・取り乱しているか
    if (s.M < C.calmThreshold && s.V < C.calmThreshold && !Sensors.covered) Stage3.calm += dt; else Stage3.calm = 0;
    const isCalm = Stage3.calm >= C.calmHoldSec;
    const panic = Math.max(s.M, s.V) > C.panicThreshold;
    Stage3.setMode(Sensors.covered ? 'blind' : (panic ? 'panic' : (isCalm ? 'stable' : 'normal')));

    // 通常のエラー：声が大きいほど速く、パニック中はさらに速く、安定中は止まる
    let interval = Math.max(C.spawnMinSec, C.spawnBaseSec - C.spawnVoiceSlope * s.V);
    if (panic) interval = Math.max(C.spawnMinSec * 0.6, interval * C.panicSpawnFactor);
    if (!isCalm || Stage3.spawned === 0) Stage3.spawnClock += dt;
    const need = Stage3.spawned === 0 ? C.firstSpawnSec : interval;
    if (Stage3.spawnClock >= need) { Stage3.spawnClock = 0; Stage3.spawnError(); }
    if (isCalm) {
      Stage3.autoClock += dt;
      if (Stage3.autoClock >= C.autoCloseSec) { Stage3.autoClock = 0; Stage3.autoClose(); }
    } else {
      Stage3.autoClock = 0;
    }

    // 追いかける窓・遅れた映像の窓
    const mx = Game.mouse.x, my = Game.mouse.y - 64;
    Stage3.errors.forEach(w => {
      if (w._chase && Game.mouse.valid) {
        const x = parseFloat(w.style.left), y = parseFloat(w.style.top);
        const cx = x + 160, cy = y + 70;
        const inside = mx >= x && mx <= x + 320 && my >= y && my <= y + 140;
        if (!inside) {
          const dx = mx - cx, dy = my - cy, d = Math.hypot(dx, dy) || 1;
          const step = Math.min(d, C.chaseSpeed * dt);
          w.style.left = clamp(x + dx / d * step, 0, 1280 - 320).toFixed(1) + 'px';
          w.style.top = clamp(y + dy / d * step, 0, 656 - 150).toFixed(1) + 'px';
        }
      }
      if (w._tg) {
        const p = Math.min(1, (Stage3.t - w._delayBorn) / C.delayEntitySec);
        w._tg.opts.entity = 0.001 + p * 0.75;
        w._tg.opts.entityScale = 0.55 + p * 0.6;
        w._tg.opts.entityX = 0.78 - p * 0.45;
      }
    });

    // v4.3：進捗の履歴（カメラを塞いだとき、手を近づける動きで戻った分を元に戻すため）
    const nowMs = Math.round(Game.stageTime * 1000);
    Stage3.progHist.push({ t: nowMs, p: Stage3.progress });
    while (Stage3.progHist.length && Stage3.progHist[0].t < nowMs - 4000) Stage3.progHist.shift();
    // 進捗：押している ＋ 動いていない ＋ カメラを塞いでいない ときだけ進む。大きく動くと戻る
    const n = Stage3.errors.length;
    const errF = n >= C.errStopAt ? 0 : (n >= C.errSlowAt ? C.errSlowFactor : 1);
    let note = '';
    if (s.M >= C.rollbackM) {
      Stage3.progress = Math.max(0, Stage3.progress - C.rollbackPerSec * dt);
      note = '大きな動きを検知：進捗が戻っています';
    } else if (Stage3.holding && Sensors.covered) {
      note = '観測不能：進捗停止';
    } else if (Stage3.holding && s.M >= C.moveStopM) {
      note = '動きを検知：進捗停止';
    } else if (Stage3.holding) {
      Stage3.progress = Math.min(C.shoutEnabled ? C.shoutAtProgress : 100, Stage3.progress + C.progressRate * errF * dt);
      note = errF < 1 ? (errF === 0 ? 'エラー過多：進捗停止' : 'エラー多数：進捗低下') : '';
    }
    Stage3.renderProgress(note);
    $('s3-progress').classList.toggle('is-blocked', !!note && Stage3.holding);

    // 揺れ・色反転・音
    FX.shake(s.M * C.shakeMaxPx + (panic ? s.V * C.panicShakePx : 0));
    Stage3.invertCd -= dt;
    if (s.M > C.invertMotion && Stage3.invertCd <= 0) {
      if (FX.invertFlash()) Stage3.invertCd = C.invertCooldownSec;
    }
    if (!Horror.blackoutOn) Sound.setDrone(0.08 + n / C.maxErrors * 0.9);
    FX.glitch(n / C.maxErrors);
    if (Assets.urls.error) $('s3-bg').style.opacity = (C.bgMinOpacity + (C.bgMaxOpacity - C.bgMinOpacity) * Math.min(1, n / C.errStopAt)).toFixed(3);

    if (Recorder.current) Recorder.current.live.progress = +Stage3.progress.toFixed(1);
    // v4：100% に達したら早期達成で終了、時間切れならその時点の進捗で終了（叫びを使う場合は次のフレームで叫びへ）
    if (!C.shoutEnabled && Stage3.progress >= 100) { Stage3.finish('complete'); return; }
    if (!C.shoutEnabled && Stage3.t >= C.timeLimitSec) Stage3.finish('timeup');
  },

  getAnomaly() {
    return Math.min(100, Stage3.errors.length / CONFIG.stage3.maxErrors * 100);
  },

  onPause() {
    Stage3.setHolding(false);
  },

  onResume() {},

  // v4.3：手を近づける動きで戻った進捗を取り消す（fromMs はステージ内の時刻）
  restoreProgressSince(fromMs) {
    // 手を近づけ始めてから暗くなるまでの間で、いちばん進んでいた値に戻す
    const h = (Stage3.progHist || []).filter(x => x.t >= fromMs);
    const before = h.length ? Math.max(...h.map(x => x.p)) : null;
    if (before != null && before > Stage3.progress) {
      Recorder.event('progress_restored', { from: +Stage3.progress.toFixed(2), to: +before.toFixed(2) });
      Stage3.progress = before;
    }
  },

  end() {
    Sensors.expectCoverUntil = 0;   // v4.3
    Stage3.setHolding(false);
    Stage3.removeAll();
    Stage3.finishing = false;
    $('s3-threat').classList.remove('is-on');
    $('s3-shout').classList.remove('is-on');
    VoiceEcho.setLevel(0);
    FX.shake(0);
    FX.glitch(0);
    $('app').classList.remove('fade-black');
  }
};

const STAGES = { 1: Stage1, 2: Stage2, 3: Stage3 };
