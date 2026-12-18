// PROTOCOL: ECHO — 画面遷移・メインループ・入力・起動
'use strict';

/* =========================================================
   Game：画面遷移とメインループ
   ========================================================= */
const Game = {
  state: 'title',
  mode: 'full',          // full（通し）/ single（ステージ単体）
  stage: 1,
  paused: false,
  pauseReason: null,
  pauseStart: 0,
  stageTime: 0,
  lastTs: 0,
  sampleClock: 0,
  attempts: { 1: 0, 2: 0, 3: 0 },
  mouse: { x: 0, y: 0, valid: false },
  scale: 1,
  calibrating: false,
  calibStart: 0,
  fps: 0,
  lastFrame: 0,
  totalStart: 0,         // v4.1：全体の制限時間の起点（0 = 未開始）

  init() {
    Sensors.setup();
    CamFX.setup();
    Game.scaleApp();
    Game.bindInputs();
    if (location.protocol === 'file:' || !window.isSecureContext) $('title-file-warning').hidden = false;
    if (DEBUG) $('debug-panel').hidden = false;
    HUD.setRecording(false);
    $('title-version').textContent = 'v' + CONFIG.version;
    if (Recorder.surveySendsData()) $('notice-send').hidden = false;   // v4.4：結果の数値をアンケートで研究者に送ることを説明する
    if (Game.pasteMode()) {   // v4.4.1：貼り付けで集める場合の説明と、ボタン・案内の文言
      const ns = $('notice-send');
      ns.innerHTML = '<strong>終了後、結果の数値（スコアと、動き・音量の集計）をアンケートに貼り付けて送信してもらいます。送信すると研究者に届きます。</strong>映像・音声は含みません。研究以外には使いません。';
      ns.hidden = false;
      $('btn-copy-id').textContent = Game.copyLabel();
      $('result-id-hint').textContent = 'ID と結果をコピーして、アンケートの被験者 ID の欄に貼り付けてください';
    }
    // v5.0：被験者 ID はページを開いたときに決める（同じタブで読み込み直したときは、一時保存した ID と結果を使う）
    Recorder.reset();
    Recorder.restore();
    $('time-note').textContent = 'テストを 1 つずつ選んで遊び、終わったら「アンケートへ」から回答してください（各テストの最新の結果が送られます）';
    Game.renderTitleStatus();
    Assets.load();
    requestAnimationFrame(Game.loop);
  },

  go(state) {
    Game.state = state;
    $('app').classList.toggle('is-playing', state === 'play');
    document.querySelectorAll('.screen').forEach(el => {
      if (!el.classList.contains('overlay')) el.classList.toggle('is-active', el.id === 'scr-' + state);
    });
    $('scr-pause').classList.remove('is-active');
    HUD.show(Sensors.ready && state !== 'title' && state !== 'permission');
    $('btn-pause').classList.toggle('is-visible', state === 'play' && !Game.paused);
    HUD.setRecording(state === 'play' && !Game.paused);
    if (state === 'title') Game.renderTitleStatus();   // v5.0
  },

  // v5.0：タイトルに、被験者 ID と各テストの最新の結果（○ / × / 未プレイ）を表示する
  renderTitleStatus() {
    const el = $('title-status');
    if (!el) return;
    const sum = Recorder.summary();
    const parts = [1, 2, 3].map(n => {
      const st = Recorder.stageStatus(n);
      const m = sum.stages[n];
      const cls = st === '○' ? 'ok' : st === '×' ? 'ng' : 'none';
      const score = m && st !== '未プレイ' ? ` ${m.score} 点` : '';
      return `<span class="ts-item ts-${cls}">TEST 0${n}：<b>${st}</b>${score}</span>`;
    });
    el.innerHTML = `<span class="ts-id">被験者 ID <b>${escapeHtml(Recorder.subjectId)}</b></span>${parts.join('')}`;
    const a = $('btn-title-survey');
    if (a) a.href = Recorder.surveyUrl();
  },

  enterFullscreen() {
    if (!CONFIG.fullscreen) return;   // v5.2.2：タブのまま遊ぶ設定
    const el = document.documentElement;
    if (document.fullscreenElement) return;
    try {
      if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
      else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
    } catch (e) { /* フルスクリーン不可でも続行 */ }
  },

  scaleApp() {
    const k = Math.min(window.innerWidth / 1280, window.innerHeight / 720);
    Game.scale = k;
    $('app').style.transform = `translate(-50%,-50%) scale(${k})`;
  },

  // タイトルのボタンから同期的に呼ぶ（AudioContext とフルスクリーンにはユーザー操作が必要）
  begin(mode, stage) {
    Sound.init();
    Sensors.prepareAudio();
    Game.enterFullscreen();
    Game.mode = mode;
    Game.stage = stage;
    Game.totalStart = 0;
    // v5.0：テストを 1 つずつ選んで遊ぶ。被験者 ID とこれまでの結果は消さずに、遊んだテストだけ最新の結果に入れ替える
    if (Sensors.ready) { Game.startCalibration(); return; }
    Game.go('permission');
    Game.requestSensors();
  },

  async requestSensors() {
    $('perm-status').textContent = 'カメラとマイクの使用許可を求めています…';
    $('perm-error').textContent = '';
    $('btn-perm-retry').hidden = true;
    $('btn-perm-continue').hidden = true;
    const r = await Sensors.init();
    if (Game.state !== 'permission') return;
    if (!r.ok) {
      $('perm-status').textContent = 'センサを初期化できませんでした';
      $('perm-error').textContent = Game.permissionMessage(r.error);
      $('btn-perm-retry').hidden = false;
      return;
    }
    if (r.partial) {
      const missing = [!Sensors.hasCam ? 'カメラ' : null, !Sensors.hasMic ? 'マイク' : null].filter(Boolean).join('・');
      $('perm-status').textContent = 'センサ欠損モード';
      $('perm-error').textContent = `${missing}が利用できません（${Game.permissionMessage(r.error)}）。欠けた値は 0 として扱い、結果に記録します。`;
      $('btn-perm-continue').hidden = false;
      $('btn-perm-retry').hidden = false;
      return;
    }
    Game.startCalibration();
  },

  permissionMessage(err) {
    const name = err && err.name ? err.name : 'UnknownError';
    switch (name) {
      case 'NotAllowedError':
      case 'SecurityError':
        return 'カメラ・マイクの使用が拒否されました。アドレスバー左側のアイコンから「許可」に変更し、再試行してください。';
      case 'NotFoundError':
      case 'OverconstrainedError':
        return 'カメラまたはマイクが見つかりません。機器を接続してから再試行してください。';
      case 'NotReadableError':
      case 'AbortError':
        return 'カメラまたはマイクが他のアプリで使用中です。ビデオ会議アプリなどを閉じてから再試行してください。';
      case 'InsecureContext':
        return '安全な接続（HTTPS）で開かれていないため、カメラ・マイクを使用できません。GitHub Pages かローカルサーバーで開いてください。';
      default:
        return `センサの初期化に失敗しました（${name}）。`;
    }
  },

  startCalibration() {
    Recorder.flags.sensorMissing = (Sensors.hasCam && Sensors.hasMic) ? null : { camera: !Sensors.hasCam, mic: !Sensors.hasMic };
    Game.go('calibrate');
    $('calib-warning').hidden = true;
    $('calib-msg').textContent = '楽な姿勢で静止し、声を出さないでください';
    $('calib-count').textContent = String(Math.ceil(CONFIG.calibration.durationMs / 1000));
    $('calib-bar').firstElementChild.style.width = '0%';
    $('calib-preview').hidden = !Sensors.hasCam;
    Sensors.startCalibration();
    Game.calibStart = now();
    // v4.1：通しプレイでは、最初のキャリブレーション開始から全体の制限時間を数える
    if (Game.mode === 'full' && !Game.totalStart && CONFIG.timeLimits.totalSec > 0) Game.totalStart = Game.calibStart;
    Game.calibrating = true;
  },

  updateCalibration(t) {
    if (!Game.calibrating) return;
    const D = CONFIG.calibration.durationMs;
    const el = t - Game.calibStart;
    $('calib-count').textContent = String(Math.max(0, Math.ceil((D - el) / 1000)));
    $('calib-bar').firstElementChild.style.width = clamp(el / D * 100, 0, 100) + '%';
    // v2：顔に重ねた計測枠の数値（実測値をそのまま見せ、最初から測られている実感を与える）
    const rel = Sensors.hasMic ? (Sensors.dB - Sensors.base().dB0) : 0;
    $('calib-readout').innerHTML =
      `MOTION ${Sensors.hasCam ? (Sensors.rawMotion * 100).toFixed(1) + '%' : 'N/A'}<br>` +
      `VOICE ${Sensors.hasMic ? Sensors.dB.toFixed(1) + ' dBFS' : 'N/A'}<br>` +
      `SUBJECT ${el > 1500 ? 'LOCKED' : 'SEARCHING…'}`;
    $('calib-label').textContent = el > 1500 ? '被験者を識別しました' : '被験者を識別中…';
    if (el >= D) {
      Game.calibrating = false;
      const b = Sensors.finishCalibration();
      if (b.unstable) {
        const reasons = [];
        if (Sensors.hasCam && b.muM > CONFIG.calibration.unstableMotionMu) reasons.push('背景の動きや照明のちらつきが大きい');
        if (Sensors.hasMic && b.dB0 > CONFIG.calibration.unstableDb0) reasons.push('周囲の音が大きい');
        $('calib-warning-text').textContent = `環境が不安定です（${reasons.join('・')}）。やり直すか、このまま続行するかを選んでください。`;
        $('calib-warning').hidden = false;
      } else {
        Game.toBriefing(Game.stage);
      }
    }
  },

  toBriefing(n) {
    Game.stage = n;
    $('brief-title').textContent = TEXT.briefing[n].title;
    $('brief-text').innerHTML = TEXT.briefing[n].body;
    Game.go('briefing');
  },

  startStage(n) {
    Game.stage = n;
    Game.attempts[n]++;
    Game.stageTime = 0;
    Game.sampleClock = 0;
    Game.paused = false;
    Recorder.beginStage(n, Game.attempts[n]);
    FX.reset();
    Horror.resetStage();
    document.querySelectorAll('.stage').forEach(el => el.classList.toggle('is-active', el.id === 'stage' + n));
    Sound.resume();
    Game.go('play');
    STAGES[n].start();
    Recorder.event('stage_start', { mode: Game.mode });
    Game.lastTs = now();
  },

  clear(opts = {}) {
    if (Game.state !== 'play') return;
    const n = Game.stage;
    STAGES[n].end();
    Recorder.endStage(n, 'clear', opts.timeMs);
    Sound.silence();
    FX.reset();
    if (Game.mode === 'full' && n === 3) {
      Game.showResult();
      return;
    }
    $('clear-title').textContent = `TEST 0${n} 完了`;
    const cm = Recorder.stageMetrics(n);
    $('clear-score').innerHTML = `<div class="cs-label">SCORE</div><div class="cs-num">${cm.score}<span> / 100</span></div><div class="cs-detail">${escapeHtml(Game.scoreDetailText(n, cm.scoreDetail))}</div>`;
    $('clear-stats').innerHTML = Game.renderStageStats(Recorder.stageMetrics(n));
    // v5.1：タイトルに戻らずに次のテストへ進める。TEST 03 のあとは、その場からアンケートへ進める
    $('btn-next').hidden = n >= 3;
    $('btn-next').textContent = `次のテストへ（TEST 0${n + 1}）`;
    $('btn-clear-survey').hidden = n < 3;
    $('btn-clear-survey').href = Recorder.surveyUrl();
    // v5.0：結果は一時保存され、タイトルの「アンケートへ」で送られることを伝える
    $('clear-saved').textContent = n < 3
      ? `この結果（${Recorder.stageStatus(n)}）を保存しました。次のテストへ進むか、ステージ選択に戻ってください。`
      : `この結果（${Recorder.stageStatus(n)}）を保存しました。「アンケートへ」から回答してください（ステージ選択に戻ってやり直すこともできます）。`;
    Game.go('clear');
    Sound.beep(660, 0.15, 0.05);
    setTimeout(() => Sound.beep(880, 0.2, 0.05), 160);
  },

  gameOver(reason) {
    if (Game.state !== 'play') return;
    const n = Game.stage;
    STAGES[n].end();
    Recorder.endStage(n, 'gameover');
    Sound.silence();
    FX.reset();
    // TEST 01：離席（無人の椅子）、TEST 02：迫る存在、TEST 03：エラー画面
    const goBg = $('go-bg'), goEnt = $('go-entity');
    if (n === 1 && Assets.urls.chair) {
      goBg.style.backgroundImage = `linear-gradient(rgba(0,0,0,.35),rgba(0,0,0,.35)),url("${Assets.urls.chair}")`;
      goBg.hidden = false;
      goEnt.hidden = true;
    } else {
      goBg.style.backgroundImage = 'none';
      goBg.hidden = true;
      goEnt.hidden = false;
      goEnt.src = (n === 3 && Assets.urls.error) ? Assets.urls.error : Assets.urls.entity;
    }
    $('go-stage').textContent = `TEST 0${n} ── 被験者データ破損`;
    $('go-message').textContent = reason;
    Game.go('gameover');
    Sound.noiseBurst(0.6, 0.3);
    Sound.beep(55, 1.0, 0.35, 'sawtooth');
  },

  pause(reason) {
    if (Game.state !== 'play' || Game.paused) return;
    Game.paused = true;
    Game.pauseReason = reason;
    Game.pauseStart = now();
    const st = STAGES[Game.stage];
    if (st.onPause) st.onPause();
    FX.shake(0);
    FX.applyShake();
    Sound.suspend();
    if (Recorder.current) Recorder.current.pauses++;
    Recorder.event('pause', { reason });
    $('pause-reason').textContent = TEXT.pauseReason[reason] || '';
    Horror.onPause();
    $('scr-pause').classList.add('is-active');
    $('btn-pause').classList.remove('is-visible');
    HUD.setRecording(false);
  },

  resume() {
    if (!Game.paused) return;
    const dur = now() - Game.pauseStart;
    Game.paused = false;
    if (Recorder.current) Recorder.current.pausedMs += dur;
    Recorder.event('resume', { durationMs: Math.round(dur) });
    $('scr-pause').classList.remove('is-active');
    $('btn-pause').classList.add('is-visible');
    HUD.setRecording(true);
    Sound.resume();
    Game.lastTs = now();
    const st = STAGES[Game.stage];
    if (st.onResume) st.onResume();
    Horror.onResume();
  },

  // 中断画面からの離脱（やり直し・タイトルへ）
  abortStage() {
    if (Game.paused && Recorder.current) Recorder.current.pausedMs += now() - Game.pauseStart;
    Game.paused = false;
    $('scr-pause').classList.remove('is-active');
    STAGES[Game.stage].end();
    Recorder.endStage(Game.stage, 'abort');
    Sound.resume();
    Sound.silence();
    FX.reset();
  },

  restartStage() {
    Game.abortStage();
    Game.toBriefing(Game.stage);
  },

  toTitle(force = false) {
    if (!force && Game.state === 'result' && !Recorder.saved && Recorder.hasData()) {
      $('modal-unsaved').classList.add('is-active');
      return;
    }
    $('modal-unsaved').classList.remove('is-active');
    Sound.resume();
    Sound.silence();
    FX.reset();
    Game.paused = false;
    Game.calibrating = false;
    Game.cancelFakeEnd();
    Game.totalStart = 0;
    CamFX.discardFace();       // v3：驚いた顔の画像はタイトルに戻ると破棄する
    $('survey-note').hidden = true;
    Sensors.baseline = null;   // キャリブレーションはタイトルへ戻るまで保持
    Game.go('title');
  },

  // v4.4：アンケートを開いたあとの案内（PC 版・スマホ版で共通）
  showSurveyNote(saved, fallbackHref) {
    const note = $('survey-note');
    const head = (saved ? 'データを保存し、' : '') + 'アンケートを新しいタブで開きました。';
    const fb = fallbackHref ? `<br>開かない場合は <a href="${fallbackHref}" target="_blank" rel="noopener">ここをタップ</a>` : '';
    if (Recorder.surveySendsData()) {
      note.innerHTML = `${head}<br>被験者 ID と結果の数値は入力済みです。<b>結果の欄は変更せずに</b>、そのまま回答・送信してください。${fb}`;
    } else if (Recorder.surveyPrefilled()) {
      note.innerHTML = `${head}（被験者 ID は入力済みです）${fb}`;
    } else if (Game.pasteMode()) {
      note.innerHTML = `${head}<br><b>被験者 ID と結果の数値をコピーしました。</b>アンケートの被験者 ID の欄に、そのまま全部貼り付けてください（長い文字列ですが、消さずに貼ってください）。<br>貼り付けられない場合は、被験者 ID <b>${escapeHtml(Recorder.subjectId)}</b> だけを入力してください。${fb}`;
    } else {
      note.innerHTML = `${head}<br>最初の質問に、被験者 ID <b>${escapeHtml(Recorder.subjectId)}</b> を貼り付けてください（コピー済み。貼り付けられない場合は、この ID を入力してください）。${fb}`;
    }
    note.hidden = false;
  },

  /* ---------- v4.3：カメラを塞いだときの後処理 ---------- */
  // 暗くなり始めた時刻（darkSince）より前の少しの間の「動き」は、カメラに手を近づける動きなので無効にする
  onCoverStart(darkSince) {
    const H = CONFIG.horror;
    const fromWall = darkSince - H.coverPreIgnoreMs;
    const droppedFace = CamFX.dropPendingFace(fromWall);
    const st = Recorder.current;
    if (!st || Game.state !== 'play') return;
    const fromMs = Math.round((Game.stageTime - (now() - fromWall) / 1000) * 1000);   // ステージ内の時刻に直す
    let voided = 0, flagged = 0;
    st.events.forEach(e => {
      if (e.type === 'spike' && e.kind === 'motion' && !e.voided && e.t >= fromMs) { e.voided = 'cover'; voided++; }
    });
    st.samples.forEach(s => { if (s.t >= fromMs && !s.coverIgnored) { s.coverIgnored = 1; flagged++; } });
    if (Game.stage === 3 && typeof Stage3 !== 'undefined' && Stage3.restoreProgressSince) Stage3.restoreProgressSince(fromMs);
    Recorder.event('cover_motion_ignored', { fromMs, voidedSpikes: voided, flaggedSamples: flagged, droppedFace });
  },

  /* ---------- v4.1：全体の制限時間 ---------- */
  totalLeftSec(t = now()) {
    if (!Game.totalStart) return null;
    return CONFIG.timeLimits.totalSec - (t - Game.totalStart) / 1000;
  },

  updateTotalTimer(t) {
    const el = $('total-timer');
    const active = Game.totalStart && Game.state !== 'title' && Game.state !== 'result' && Game.state !== 'permission';
    el.classList.toggle('is-on', !!active);
    if (!active) return;
    const left = Game.totalLeftSec(t);
    if (left <= 0) { Game.totalTimeout(); return; }
    const s = Math.ceil(left);
    el.textContent = `全体 残り ${Math.floor(s / 60)}:${pad2(s % 60)}`;
    el.classList.toggle('is-low', left <= 30);
  },

  // 時間になったら、どの場面にいても結果画面へ移り、被験者コードとスコアを必ず表示する
  totalTimeout() {
    if (!Game.totalStart || Game.state === 'result' || Game.state === 'title') return;
    const from = Game.state, n = Game.stage;
    const elapsedSec = Math.round((now() - Game.totalStart) / 100) / 10;
    Game.totalStart = 0;
    Recorder.flags.totalTimeout = { limitSec: CONFIG.timeLimits.totalSec, elapsedSec, state: from, stage: n, wall: new Date().toISOString() };
    Game.calibrating = false;
    $('calib-warning').hidden = true;
    if (from === 'play') {
      if (Game.paused && Recorder.current) Recorder.current.pausedMs += now() - Game.pauseStart;
      Game.paused = false;
      $('scr-pause').classList.remove('is-active');
      Recorder.event('total_timeout', { limitSec: CONFIG.timeLimits.totalSec, elapsedSec, state: from });
      STAGES[n].end();
      Recorder.endStage(n, 'timeout');
    } else {
      // ステージの外（説明・完了画面など）。記録はステージに属さない全体のイベントとして残す
      Recorder.event('total_timeout', { limitSec: CONFIG.timeLimits.totalSec, elapsedSec, state: from });
    }
    Sound.resume();
    Sound.silence();
    FX.reset();
    Game.showResult();
  },

  showResult() {
    const sum = Recorder.summary();
    $('result-id').textContent = Recorder.subjectId;
    $('result-stats').innerHTML = Game.renderResultTable(sum);
    $('result-score').innerHTML = Game.renderResultScore(sum);
    $('result-comment').innerHTML =
      Recorder.buildComment(sum).map(l => `<div>${escapeHtml(l)}</div>`).join('') +
      '<div class="fiction">※ 本評価はフィクションです。医学的・心理学的な診断ではありません。</div>';
    const flags = [];
    if (Recorder.flags.sensorMissing) flags.push(`センサ欠損：${Recorder.flags.sensorMissing.camera ? 'カメラ ' : ''}${Recorder.flags.sensorMissing.mic ? 'マイク' : ''}`);
    if (Recorder.flags.unstableEnv) flags.push('キャリブレーション時に環境が不安定でした');
    if (Assets.failed.length) flags.push(`画像代替表示：${Assets.failed.join(', ')}`);
    const to = Recorder.flags.totalTimeout;
    $('result-timeout').hidden = !to;
    if (to) $('result-timeout').textContent = `全体の制限時間（${Math.round(to.limitSec / 60 * 10) / 10} 分）になったため、${({ play: `TEST 0${to.stage} の途中`, briefing: `TEST 0${to.stage} の開始前`, clear: `TEST 0${to.stage} の完了後`, calibrate: 'キャリブレーション中' })[to.state] || `TEST 0${to.stage}`}で終了しました。未実施の部分は 0 点です。`;
    $('result-flags').innerHTML = flags.map(f => `<div>⚠ ${escapeHtml(f)}</div>`).join('');
    Recorder.saved = false;
    Game.go('result');
    Recorder.drawTimeline($('result-timeline'));
    // v4.1：全体の時間切れのときは、ID が隠れないように偽の終了演出を出さない
    if (!to) Game.scheduleFakeEnd();
    else Game.cancelFakeEnd();
  },

  /* ---------- v3：偽の終了（リザルトが乱れ、ECHO が数秒だけ戻る。全被験者で固定） ---------- */
  fakeTimers: [],

  cancelFakeEnd() {
    Game.fakeTimers.forEach(clearTimeout);
    Game.fakeTimers = [];
    $('fake-end').classList.remove('is-on', 'show-face');
    $('scr-result').classList.remove('result-glitch');
  },

  scheduleFakeEnd() {
    Game.cancelFakeEnd();
    CamFX.commitFace(now(), true);   // v4.3：確定前の顔があれば確定する
    const at = (ms, fn) => Game.fakeTimers.push(setTimeout(() => { if (Game.state === 'result') fn(); }, ms));
    at(2500, () => {
      $('scr-result').classList.add('result-glitch');
      Sound.resume();
      Sound.noiseBurst(0.25, 0.2);
    });
    at(3100, () => {
      const hasFace = CamFX.hasFace();
      $('fake-end').classList.add('is-on');
      Audio3D.whisper(0, 1.8, 0.16);
      VoiceEcho.setLevel(0.5);
      $('fake-face-text').textContent = hasFace
        ? 'これが、あなたが怖がった顔です。'
        : 'あなたは、一度も怖がりませんでした。……本当に？';
      if (hasFace) {
        const ctx = $('fake-face').getContext('2d');
        ctx.clearRect(0, 0, 320, 240);
        ctx.drawImage(CamFX.face, 0, 0);
      }
      $('fake-face').hidden = !hasFace;
      Recorder.event('fake_end', { face: hasFace, faceStage: hasFace ? CamFX.faceMeta.stage : null, faceT: hasFace ? CamFX.faceMeta.t : null });
    });
    at(5300, () => { $('fake-end').classList.add('show-face'); Audio3D.thump(Sound.ctx ? Sound.ctx.currentTime : 0, 0.35); });
    at(9300, () => {
      $('fake-end').classList.remove('is-on', 'show-face');
      $('scr-result').classList.remove('result-glitch');
      VoiceEcho.setLevel(0);
    });
  },

  // v3：アンケートを開く（CSV・JSON を自動保存 → フォームを新しいタブで開く）
  openSurvey() {
    // 自動入力できないときは、フォームのタブに移る前に（このページにフォーカスがあるうちに）ID をコピーする
    if (!Recorder.surveyPrefilled()) Game.copyId();
    const saved = CONFIG.survey.autoSave && !Recorder.surveySaved;
    Recorder.openSurvey();
    Game.showSurveyNote(saved, '');

  },

  // v4：スコアの内訳を一行で
  scoreDetailText(n, d) {
    if (!d) return '';
    if (n === 1) return `回答 ${d.answered}/${d.questions}（${d.completion} 点）＋ 安定度 ${d.stability} 点`;
    if (n === 2) return `追従 ${d.trackRate}%（${d.track} 点）＋ 息止め ${d.breathRate}%（${d.breath} 点）− 動き ${d.penalty} 点`;
    const cover = { covered: '成功', skipped: '対象外', failed: '失敗' }[d.cover] || '—';
    return `進捗 ${d.progress}%（${d.progressPts} 点）＋ 撃退 ${d.closed} 個（${d.closedPts} 点）＋ 防御 ${cover}（${d.coverPts} 点）＋ 早期達成 ${d.timePts} 点`;
  },

  // v4：リザルト上部の大きなスコア表示
  renderResultScore(sum) {
    const T = sum.total;
    const cards = [1, 2, 3].map(n => {
      const m = sum.stages[n];
      return `<div class="rs-card"><div class="rs-name">TEST 0${n}</div><div class="rs-num">${m ? m.score : '—'}<span>/100</span></div>` +
        `<div class="rs-detail">${m ? escapeHtml(Game.scoreDetailText(n, m.scoreDetail)) : (Game.mode === 'full' ? '未実施（0 点）' : '未実施')}</div></div>`;
    }).join('');
    return `<div class="rs-total rank-${T.rank}"><div class="rs-label">総合スコア</div><div class="rs-big">${T.score100}<span> / 100</span></div>` +
      `<div class="rs-rank">RANK <b>${T.rank}</b></div><div class="rs-sum">合計 ${T.score} / ${T.scoreMax}</div></div>${cards}`;
  },

  // v4：プレイ中の「残り時間」と「現在スコア」
  updateScorePanel(t) {
    if (t - (Game.lastScoreUpdate || 0) < 250) return;
    Game.lastScoreUpdate = t;
    const n = Game.stage, m = Recorder.stageMetrics(n);
    if (!m) return;
    $('score-panel').classList.toggle('no-score', !CONFIG.showScoreDuringPlay);   // v5.2：残り時間だけ表示し、スコアは隠す
    let time;
    if (n === 1) {
      const left = Math.max(0, Math.ceil(CONFIG.stage1.questionLimitSec - Stage1.qTime));
      time = `Q${Stage1.idx + 1}/${CONFIG.stage1.questions.length}　残り ${left} 秒`;
    } else if (n === 2) {
      time = `残り ${Math.max(0, Math.ceil(CONFIG.stage2.durationSec - Stage2.t))} 秒`;
    } else {
      time = `残り ${Math.max(0, Math.ceil(CONFIG.stage3.timeLimitSec - Stage3.t))} 秒`;
    }
    $('sp-time').textContent = time;
    $('sp-score').textContent = m.score;
  },

  statRows() {
    return [
      ['スコア', m => m.scoreMax ? `${m.score} / ${m.scoreMax}` : `${m.score} / 100`],
      ['結果', m => TEXT.outcome[m.outcome] || m.outcome],
      ['クリア時間（中断除く）', m => fmtMs(m.timeMs)],
      ['最大音量', m => Sensors.hasMic ? fmtDb(m.maxDbRel) : 'N/A'],
      ['最大動き量', m => Sensors.hasCam ? `${(m.maxM * 100).toFixed(0)} %` : 'N/A'],
      ['平均動き量', m => Sensors.hasCam ? `${(m.avgM * 100).toFixed(1)} %` : 'N/A'],
      ['平均音量', m => Sensors.hasMic ? fmtDb(m.avgDbRel) : 'N/A'],
      ['驚愕スパイク（動き／音）', m => `${m.spikes} 回（${m.spikesMotion}／${m.spikesAudio}）`],
      ['静止維持率', m => Sensors.hasCam ? `${(m.stillRate * 100).toFixed(1)} %` : 'N/A'],
      ['試行回数／中断回数', m => `${m.attempt != null ? m.attempt : m.attempts}／${m.pauses}`]
    ];
  },

  reactionRows(m) {
    if (!m || !m.reactions) return [];
    const rows = m.reactions.map((v, i) => [`刺激 ${i + 1} の反応時間`, v != null ? `${v} ms` : '反応なし']);
    rows.push(['平均反応時間', m.avgLatency != null ? `${Math.round(m.avgLatency)} ms` : '—']);
    rows.push(['反応率', `${(m.reactionRate * 100).toFixed(0)} %`]);
    return rows;
  },

  renderStageStats(m) {
    if (!m) return '';
    const rows = Game.statRows().map(([label, fn]) => [label, fn(m)]).concat(Game.reactionRows(m));
    return '<table class="kv">' + rows.map(([k, v]) => `<tr><th>${escapeHtml(k)}</th><td>${escapeHtml(v)}</td></tr>`).join('') + '</table>';
  },

  renderResultTable(sum) {
    const cols = [1, 2, 3].map(n => sum.stages[n]);
    let html = '<table class="stats"><thead><tr><th>項目</th><th>TEST 01</th><th>TEST 02</th><th>TEST 03</th><th>全体</th></tr></thead><tbody>';
    Game.statRows().forEach(([label, fn], i) => {
      const cells = cols.map(m => m ? escapeHtml(fn(m)) : '—');
      let total;
      if (i === 0) total = '—';
      else total = escapeHtml(fn(Object.assign({ outcome: '' }, sum.total)));
      html += `<tr><td>${escapeHtml(label)}</td>${cells.map(c => `<td>${c}</td>`).join('')}<td>${total}</td></tr>`;
    });
    const s1 = sum.stages[1];
    if (s1 && s1.reactions) {
      const rr = Game.reactionRows(s1);
      html += `<tr><td>TEST 01 反応時間（刺激 1／2／3）</td><td colspan="4" style="text-align:left">${escapeHtml(rr.slice(0, s1.reactions.length).map(r => r[1]).join('／'))}</td></tr>`;
      html += `<tr><td>TEST 01 平均反応時間／反応率</td><td colspan="4" style="text-align:left">${escapeHtml(rr[rr.length - 2][1] + '／' + rr[rr.length - 1][1])}</td></tr>`;
    }
    const s2 = sum.stages[2];
    if (s2 && s2.scareShown) {
      const lat = s2.scareLatency != null ? `${s2.scareLatency} ms` : '反応なし';
      const peak = `最大 動き ${Math.round((s2.scarePeakM || 0) * 100)}%／音 ${Math.round((s2.scarePeakV || 0) * 100)}%`;
      html += `<tr><td>TEST 02 ジャンプスケア反応</td><td colspan="4" style="text-align:left">${escapeHtml(lat + '（' + peak + '）')}</td></tr>`;
    }
    const s3 = sum.stages[3];
    if (s3 && (s3.shoutSuccess != null || s3.coverThreat != null)) {
      const sh = s3.shoutSuccess == null ? '—' : `${s3.shoutSuccess ? '成功' : '失敗'}（最大 ${s3.shoutPeakDbRel != null ? fmtDb(s3.shoutPeakDbRel) : '—'}）`;
      const ct = { covered: '回避', failed: '失敗', skipped: 'なし（カメラなし）', cancelled: '中止' }[s3.coverThreat] || '—';
      html += `<tr><td>TEST 03 叫び／カメラ塞ぎの脅威／罠</td><td colspan="4" style="text-align:left">${escapeHtml(sh + '／' + ct + '／' + s3.traps + ' 回')}</td></tr>`;
    }
    html += `<tr><td>カメラを塞いでいた合計時間</td><td colspan="4" style="text-align:left">${escapeHtml(fmtMs(sum.total.coverMs || 0))}</td></tr>`;
    if (s2 && (s2.breathOkRate != null || s2.betrayal != null)) {
      const br = s2.breathOkRate != null ? `${Math.round(s2.breathOkRate * 100)} %` : '—';
      const bt = s2.betrayal ? '発生（静止を維持）' : (s2.betrayal === false ? 'なし' : '—');
      html += `<tr><td>TEST 02 息止め成功率／裏切り演出</td><td colspan="4" style="text-align:left">${escapeHtml(br + '／' + bt)}</td></tr>`;
    }
    html += '</tbody></table>';
    return html;
  },

  // v4.4.1：結果の数値を貼り付けで集めるか（事前入力 URL が無く、pasteData が true のとき）
  pasteMode() {
    return !!CONFIG.survey.pasteData && !Recorder.surveySendsData();
  },

  copyLabel() {
    return Game.pasteMode() ? 'ID と結果をコピー' : 'ID をコピー';
  },

  async copyId() {
    // v4.4.1：貼り付けで集める場合は「ID 半角スペース 結果の数値」をまとめてコピーする
    const id = Game.pasteMode() ? `${Recorder.subjectId} ${Recorder.resultCode()}` : Recorder.subjectId;
    const btn = $('btn-copy-id');
    const done = ok => {
      btn.textContent = ok ? 'コピーしました' : 'コピーできませんでした';
      setTimeout(() => { btn.textContent = Game.copyLabel(); }, 1500);
    };
    try {
      await navigator.clipboard.writeText(id);
      done(true);
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = id;
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
      ta.remove();
      done(ok);
    }
  },

  bindInputs() {
    const on = (id, fn) => $(id).addEventListener('click', fn);

    // v2：同意のチェックを入れるまで開始できない
    const startBtns = [...document.querySelectorAll('.stage-select button[data-stage]')];   // v5.0：通しで開始するボタンはなくした
    const syncConsent = () => startBtns.forEach(b => { b.disabled = !$('consent-check').checked; });
    $('consent-check').addEventListener('change', syncConsent);
    syncConsent();
    // v5.0：タイトルの「アンケートへ」（本物のリンク。押した時点の最新の結果を入れて開く）
    // v5.1：TEST 03 の結果画面の「アンケートへ」も同じ動き
    [['btn-title-survey', 'title'], ['btn-clear-survey', 'clear']].forEach(([id, via]) => {
      const ts = $(id);
      ts.addEventListener('click', () => {
        ts.href = Recorder.surveyUrl();
        if (!Recorder.surveyPrefilled()) Game.copyId();
        Recorder.event('survey_open', { prefilled: Recorder.surveyPrefilled(), withData: Recorder.surveySendsData(), via,
          status: [1, 2, 3].map(n => Recorder.stageStatus(n)).join('/') });
        Game.showSurveyNote(false, ts.href);
        clearTimeout(Game.noteTimer);
        Game.noteTimer = setTimeout(() => { if (Game.state === 'title' || Game.state === 'clear') $('survey-note').hidden = true; }, 15000);
      });
    });
    document.querySelectorAll('.stage-select button[data-stage]').forEach(b => {
      b.addEventListener('click', () => Game.begin('single', Number(b.dataset.stage)));
    });
    on('btn-perm-retry', () => { Sound.init(); Sensors.prepareAudio(); Game.requestSensors(); });
    on('btn-perm-continue', () => Game.startCalibration());
    on('btn-perm-title', () => Game.toTitle(true));
    on('btn-calib-redo', () => Game.startCalibration());
    on('btn-calib-continue', () => { Recorder.flags.unstableEnv = true; Game.toBriefing(Game.stage); });
    on('btn-brief-start', () => { Sound.init(); Game.enterFullscreen(); Game.startStage(Game.stage); });
    on('s1-yes', () => Stage1.onAnswer('はい'));
    on('s1-no', () => Stage1.onAnswer('いいえ'));
    on('btn-pause', () => Game.pause('button'));
    on('btn-resume', () => { Game.enterFullscreen(); Game.resume(); });
    on('btn-restart-stage', () => Game.restartStage());
    on('btn-pause-title', () => { Game.abortStage(); Game.toTitle(true); });
    on('btn-next', () => Game.toBriefing(Game.stage + 1));
    on('btn-retry-clear', () => Game.toBriefing(Game.stage));
    on('btn-select-clear', () => Game.toTitle());
    on('btn-retry-go', () => Game.toBriefing(Game.stage));
    on('btn-select-go', () => Game.toTitle());
    on('btn-copy-id', () => Game.copyId());
    on('btn-save-csv', () => Recorder.download(`${Recorder.subjectId}_timeseries.csv`, Recorder.toCSV(), 'text/csv;charset=utf-8'));
    on('btn-save-json', () => Recorder.download(`${Recorder.subjectId}_profile.json`, Recorder.toJSON(), 'application/json'));
    on('btn-result-title', () => Game.toTitle());
    on('btn-survey', () => Game.openSurvey());
    on('btn-unsaved-stay', () => $('modal-unsaved').classList.remove('is-active'));
    on('btn-unsaved-leave', () => Game.toTitle(true));

    // プレイ中にクリックしたボタンはフォーカスを外す（スペースキーでの誤作動防止）
    document.addEventListener('click', e => {
      if (Game.state === 'play' && e.target instanceof HTMLElement && e.target.closest('button')) {
        e.target.closest('button').blur();
      }
    });

    window.addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        if (Game.state === 'play' && !Game.paused) Game.pause('esc');
        return;
      }
      if (e.code === 'Space' || e.key === ' ') {
        if (Game.state === 'play') {
          e.preventDefault();
          if (!Game.paused && Game.stage === 3) Stage3.setHolding(true);
        }
      }
    });
    window.addEventListener('keyup', e => {
      if ((e.code === 'Space' || e.key === ' ') && Game.stage === 3) Stage3.setHolding(false);
    });
    window.addEventListener('mousemove', e => {
      const r = $('app').getBoundingClientRect();
      Game.mouse.x = (e.clientX - r.left) / Game.scale;
      Game.mouse.y = (e.clientY - r.top) / Game.scale;
      Game.mouse.valid = true;
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden) Game.pause('hidden'); });
    window.addEventListener('blur', () => Game.pause('blur'));
    document.addEventListener('fullscreenchange', () => { if (CONFIG.fullscreen && !document.fullscreenElement) Game.pause('fullscreen'); });
    window.addEventListener('pagehide', () => Sensors.stop());
    window.addEventListener('resize', () => Game.scaleApp());
  },

  loop() {
    const t = now();
    if (Game.lastFrame) Game.fps = ema(Game.fps, 1000 / Math.max(1, t - Game.lastFrame), 0.05);
    Game.lastFrame = t;

    const spikes = Sensors.ready ? Sensors.update(t) : [];
    CamFX.commitFace(t, false);   // v4.3
    Game.updateTotalTimer(t);   // v4.1
    if (Game.state === 'calibrate') Game.updateCalibration(t);

    let anomaly = 0;
    if (Game.state === 'play') {
      const st = STAGES[Game.stage];
      if (!Game.paused) {
        // v4.2：処理が重く 1 秒あたりのコマ数が落ちても、ゲーム内の時間が遅れないように上限を 0.1 → 0.25 秒に
        const dt = Math.min(0.25, Math.max(0, (t - Game.lastTs) / 1000));
        Game.lastTs = t;
        Game.stageTime += dt;
        const s = { M: Sensors.M, V: Sensors.V, dB: Sensors.dB, raw: Sensors.rawMotion };
        Horror.update(dt, s);
        st.update(dt, s);
        if (Game.state === 'play' && !Game.paused) {
          anomaly = st.getAnomaly();
          spikes.forEach(sp => {
            Recorder.event('spike', sp);
            HUD.flash(t);
            Horror.onSpike(sp);                 // v2：画面を裂いて赤文字で指摘
            if (st.onSpike) st.onSpike(sp);     // v2：Stage 2 では点が跳ぶ
          });
          Game.sampleClock += dt;
          const step = CONFIG.record.sampleIntervalMs / 1000;
          while (Game.sampleClock >= step) {
            Game.sampleClock -= step;
            Recorder.sample(s, anomaly);
          }
          FX.applyShake();
          Game.updateScorePanel(t);   // v4
        }
      } else {
        anomaly = st.getAnomaly();
      }
    }
    if (Sensors.ready) {
      HUD.update(t, anomaly);
      CamFX.update(t);
    }
    if (DEBUG) Game.updateDebug();
    requestAnimationFrame(Game.loop);
  },

  updateDebug() {
    const b = Sensors.baseline;
    $('debug-panel').textContent =
      `state=${Game.state} stage=${Game.stage} paused=${Game.paused} fps=${Game.fps.toFixed(0)}\n` +
      `cam=${Sensors.hasCam} mic=${Sensors.hasMic}\n` +
      `raw=${Sensors.rawMotion.toFixed(3)} ema=${Sensors.emaMotion.toFixed(3)} M=${Sensors.M.toFixed(3)}\n` +
      `Mc=${Sensors.Mc.toFixed(3)} Me=${Sensors.Me.toFixed(3)}（中央／背景）\n` +
      `dB=${Sensors.dB.toFixed(1)} V=${Sensors.V.toFixed(3)}\n` +
      `baseline=${b ? JSON.stringify({ muM: b.muM, sigmaM: b.sigmaM, dB0: b.dB0 }) : '(未測定)'}\n` +
      `stageTime=${Game.stageTime.toFixed(1)}\n` +
      `画像失敗: ${Assets.failed.length ? Assets.failed.join(', ') : 'なし'}`;
  }
};

/* =========================================================
   起動
   ========================================================= */
window.addEventListener('DOMContentLoaded', () => Game.init());
