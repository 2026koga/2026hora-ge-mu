// PROTOCOL: ECHO — v2 ホラー演出：カメラ映像の加工（CamFX）・立体音響と心拍（Audio3D）・即時フィードバックとジャンプスケア（Horror）
'use strict';

/* =========================================================
   CamFX：プレイヤーのカメラ映像をモノクロ・低解像度・グリッチ風に加工して描く
   ※映像は画面に描くだけで、保存も送信もしない
   ========================================================= */
const CamFX = {
  src: null,          // 加工済みの低解像度フレーム
  sctx: null,
  last: 0,
  glitch: 0.3,        // グリッチの強さ（0〜1）
  entityImg: null,
  targets: [],        // 描画先：{ canvas, ctx, opts }
  history: [],        // v3：遅延映像用に、加工済みフレームを数秒分ためる
  keepHistory: false, // v3：プレイ中は描画先がなくても加工してためておく
  tmp: null,
  face: null,         // v3：驚いた瞬間の顔（メモリ内のみ）
  faceMag: 0,
  faceMeta: null,

  setup() {
    const c = document.createElement('canvas');
    c.width = CONFIG.horror.camW;
    c.height = CONFIG.horror.camH;
    CamFX.src = c;
    CamFX.sctx = c.getContext('2d', { willReadFrequently: true });
    CamFX.tmp = document.createElement('canvas');
    CamFX.tmp.width = c.width;
    CamFX.tmp.height = c.height;
    CamFX.face = document.createElement('canvas');
    CamFX.face.width = 320;
    CamFX.face.height = 240;
    // v4.3：確定前の顔の画像（すぐにカメラが塞がれたら、手の画像なので捨てる）
    CamFX.pend = document.createElement('canvas');
    CamFX.pend.width = 320;
    CamFX.pend.height = 240;
  },

  setEntity(url) {
    if (!url) return;
    const img = new Image();
    img.src = url;
    CamFX.entityImg = img;
  },

  // opts: { entity: false | 0〜1（合成の濃さ）, entityX: 0〜1, label: 文字 }
  attach(canvas, opts = {}) {
    const found = CamFX.targets.find(x => x.canvas === canvas);
    if (found) { found.opts = opts; return found; }
    const tg = { canvas, ctx: canvas.getContext('2d'), opts };
    CamFX.targets.push(tg);
    return tg;
  },

  detach(canvas) {
    CamFX.targets = CamFX.targets.filter(x => x.canvas !== canvas);
  },

  clear() {
    CamFX.targets = [];
  },

  update(t) {
    if (!CamFX.src || (!CamFX.targets.length && !CamFX.keepHistory)) return;
    if (t - CamFX.last < CONFIG.horror.camIntervalMs) return;
    CamFX.last = t;
    CamFX.process();
    // v3：遅延映像のために、加工済みフレームをためる
    const maxLen = Math.ceil(CONFIG.horror.videoDelaySec * 1000 / CONFIG.horror.camIntervalMs) + 2;
    CamFX.history.push(CamFX.sctx.getImageData(0, 0, CamFX.src.width, CamFX.src.height));
    while (CamFX.history.length > maxLen) CamFX.history.shift();
    CamFX.targets = CamFX.targets.filter(tg => tg.canvas.isConnected);
    CamFX.targets.forEach(tg => CamFX.draw(tg, t));
  },

  process() {
    const W = CamFX.src.width, H = CamFX.src.height, ctx = CamFX.sctx;
    const v = Sensors.video;
    const live = Sensors.hasCam && v && v.readyState >= 2;
    if (live) {
      // 鏡のように左右反転して描く
      ctx.save();
      ctx.translate(W, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(v, 0, 0, W, H);
      ctx.restore();
    } else {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, H);
    }
    const img = ctx.getImageData(0, 0, W, H), d = img.data;
    const levels = CONFIG.horror.camLevels, step = 255 / (levels - 1);
    for (let p = 0, i = 0; p < d.length; p += 4, i++) {
      let y = live ? (0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2]) : 40;
      y = (y - 128) * 1.35 + 128;                          // コントラストを上げる
      y += (Math.random() - 0.5) * (live ? 42 : 170);      // ノイズ（映像がなければ砂嵐）
      y = Math.round(clamp(y, 0, 255) / step) * step;      // 階調を落とす
      if (((i / W) | 0) % 2) y *= 0.7;                     // 走査線
      d[p] = y; d[p + 1] = y; d[p + 2] = y;
    }
    ctx.putImageData(img, 0, 0);
    // 横方向にずれる帯（グリッチ）
    const g = CamFX.glitch, n = 1 + Math.floor(g * 4);
    for (let k = 0; k < n; k++) {
      if (Math.random() > 0.45 + g * 0.45) continue;
      const y0 = Math.floor(Math.random() * H), h = 2 + Math.floor(Math.random() * 8);
      const dx = Math.round((Math.random() - 0.5) * 18 * (0.5 + g));
      ctx.drawImage(CamFX.src, 0, y0, W, h, dx, y0, W, h);
    }
  },

  draw(tg, t) {
    const { canvas, ctx, opts } = tg;
    const W = canvas.width, H = canvas.height;
    let S = CamFX.src;
    // v3：遅延映像（videoDelaySec 前のフレームを描く）
    if (opts.delay) {
      const back = Math.round(CONFIG.horror.videoDelaySec * 1000 / CONFIG.horror.camIntervalMs);
      const frame = CamFX.history[Math.max(0, CamFX.history.length - 1 - back)];
      if (frame) {
        CamFX.tmp.getContext('2d').putImageData(frame, 0, 0);
        S = CamFX.tmp;
      }
    }
    ctx.imageSmoothingEnabled = false;
    // 縦横比を保って画面いっぱいに描く
    const sr = S.width / S.height, dr = W / H;
    let sw = S.width, sh = S.height, sx = 0, sy = 0;
    if (dr > sr) { sh = sw / dr; sy = (S.height - sh) / 2; } else { sw = sh * dr; sx = (S.width - sw) / 2; }
    ctx.drawImage(S, sx, sy, sw, sh, 0, 0, W, H);

    // 背後の「存在」を合成する（screen 合成で暗い部分に浮かび上がる）
    const img = CamFX.entityImg;
    if (opts.entity && img && img.complete && img.naturalWidth) {
      const a = typeof opts.entity === 'number' ? opts.entity : 0.6;
      const iw = img.naturalWidth, ih = img.naturalHeight;
      const sc = opts.entityScale || 1;
      const eh = H * 1.1 * sc, ew = eh * (iw * 0.5) / ih;
      const ex = W * (opts.entityX != null ? opts.entityX : 0.06), ey = -H * 0.1;
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = clamp(a, 0, 1);
      ctx.filter = 'grayscale(1) contrast(1.2)';
      ctx.drawImage(img, iw * 0.25, 0, iw * 0.5, ih, ex, ey, ew, eh);
      ctx.restore();
    }

    // 監視カメラ風の表示
    const fs = Math.max(10, Math.round(H * 0.055));
    ctx.font = `${fs}px monospace`;
    ctx.fillStyle = 'rgba(255,59,59,.95)';
    if (Math.floor(t / 500) % 2 === 0) ctx.fillText('● REC', 8, fs + 4);
    ctx.fillStyle = 'rgba(215,227,224,.85)';
    ctx.fillText(opts.label || 'SUBJECT FEED', 8, H - 8);
    if (opts.delay) {
      ctx.fillStyle = 'rgba(242,179,61,.9)';
      ctx.fillText(`DELAY −${CONFIG.horror.videoDelaySec.toFixed(1)}s`, W - fs * 6.5, fs + 4);
    }
  },

  // v3：驚愕スパイクが最大だった瞬間の顔を、メモリ内の canvas に一時保持する（保存・送信しない）
  // v4.3：いったん「確定前」に置き、その後しばらくカメラが塞がれなかったら確定する（commitFace）
  pendMag: 0, pendMeta: null, pendAt: 0,
  captureFace(mag, meta) {
    const v = Sensors.video;
    if (!Sensors.hasCam || !v || v.readyState < 2 || !CamFX.face || mag <= CamFX.faceMag || mag <= CamFX.pendMag) return;
    if (Sensors.coverIgnoring || Sensors.covered) return;
    const ctx = CamFX.pend.getContext('2d');
    ctx.save();
    ctx.filter = 'grayscale(1) contrast(1.35) brightness(0.95)';
    ctx.translate(CamFX.face.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(v, 0, 0, CamFX.face.width, CamFX.face.height);
    ctx.restore();
    CamFX.pendMag = mag;
    CamFX.pendMeta = meta;
    CamFX.pendAt = now();
  },

  // v4.3：確定前の顔を確定する（force = 結果画面に移るときなど、待たずに確定）
  commitFace(t, force) {
    if (!CamFX.pendMeta) return;
    if (Sensors.covered || Sensors.coverCand) return;   // 塞ぎかけ・塞いでいる間は決めない
    if (!force && t - CamFX.pendAt < CONFIG.horror.faceCommitDelayMs) return;
    const ctx = CamFX.face.getContext('2d');
    ctx.clearRect(0, 0, CamFX.face.width, CamFX.face.height);
    ctx.drawImage(CamFX.pend, 0, 0);
    CamFX.faceMag = CamFX.pendMag;
    CamFX.faceMeta = CamFX.pendMeta;
    CamFX.pendMag = 0; CamFX.pendMeta = null;
  },

  // v4.3：カメラを塞ぎ始めた時刻より前 ms 以内に撮った確定前の顔は、手の画像なので捨てる
  dropPendingFace(sinceWall) {
    if (CamFX.pendMeta && CamFX.pendAt >= sinceWall) { CamFX.pendMag = 0; CamFX.pendMeta = null; return true; }
    return false;
  },

  hasFace() {
    return CamFX.faceMag > 0 && !!CamFX.faceMeta;
  },

  // v3：顔の画像を破棄する（タイトルに戻るとき・次の被験者を始めるとき）
  discardFace() {
    if (CamFX.face) CamFX.face.getContext('2d').clearRect(0, 0, CamFX.face.width, CamFX.face.height);
    CamFX.faceMag = 0;
    CamFX.faceMeta = null;
    CamFX.pendMag = 0;
    CamFX.pendMeta = null;
    if (CamFX.pend) CamFX.pend.getContext('2d').clearRect(0, 0, CamFX.pend.width, CamFX.pend.height);
    CamFX.history = [];
  }
};

/* =========================================================
   VoiceEcho：マイクの声を遅らせて歪ませ、ヘッドホンに小さく返す（v3）
   ※マイク解析用の AudioContext で処理する。録音・保存はしない
   ========================================================= */
const VoiceEcho = {
  gain: null,
  level: 0,           // 演出として望む強さ（0〜1）
  muted: false,       // 中断・暗転中は一時的に消す

  build() {
    if (VoiceEcho.gain || !Sensors.actx || !Sensors.micSource) return;
    const ctx = Sensors.actx, H = CONFIG.horror;
    const delay = ctx.createDelay(5);
    delay.delayTime.value = H.echoDelaySec;
    const shaper = ctx.createWaveShaper();
    const n = 1024, curve = new Float32Array(n), k = H.echoDrive;
    for (let i = 0; i < n; i++) {
      const x = i * 2 / n - 1;
      curve[i] = (1 + k) * x / (1 + k * Math.abs(x));
    }
    shaper.curve = curve;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 1300; bp.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.value = 0;
    Sensors.micSource.connect(delay).connect(shaper).connect(bp).connect(g).connect(ctx.destination);
    VoiceEcho.gain = g;
  },

  apply() {
    if (!VoiceEcho.gain) return;
    const v = VoiceEcho.muted ? 0 : clamp(VoiceEcho.level, 0, 1) * CONFIG.horror.echoMaxGain;
    VoiceEcho.gain.gain.setTargetAtTime(v, Sensors.actx.currentTime, 0.15);
  },

  setLevel(level) {
    VoiceEcho.build();
    VoiceEcho.level = level;
    VoiceEcho.apply();
  },

  mute(on) {
    VoiceEcho.muted = on;
    VoiceEcho.apply();
  }
};

/* =========================================================
   Audio3D：立体音響（足音・ささやき）・心拍・不協和音
   ========================================================= */
const Audio3D = {
  hbOn: false,
  hbNext: 0,
  hbLevel: 0,

  ok() {
    return Sound.ctx && Sound.ctx.state === 'running' && Sound.noiseBuffer;
  },

  panner(pan) {
    const ctx = Sound.ctx;
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = clamp(pan, -1, 1);
      return p;
    }
    return ctx.createGain();   // StereoPanner 非対応のブラウザでは中央で鳴らす
  },

  // 足音 1 回：pan は −1（左）〜 1（右）、muffle が大きいほど遠くこもった音
  footstep(pan, vol, when = 0, muffle = 0.5) {
    if (!Audio3D.ok()) return;
    const ctx = Sound.ctx, t = ctx.currentTime + when;
    vol = Math.min(vol, CONFIG.horror.sfxMaxGain);
    const p = Audio3D.panner(pan);
    p.connect(Sound.master);
    const src = ctx.createBufferSource();
    src.buffer = Sound.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260 + (1 - muffle) * 1100;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);
    src.connect(lp).connect(g).connect(p);
    src.start(t, Math.random() * 0.5);
    src.stop(t + 0.2);
    const o = ctx.createOscillator(), g2 = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(95, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    g2.gain.setValueAtTime(0.0001, t);
    g2.gain.exponentialRampToValueAtTime(vol * 0.9, t + 0.01);
    g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    o.connect(g2).connect(p);
    o.start(t);
    o.stop(t + 0.17);
  },

  // 左右から背後（中央）へ近づく足音の連続
  footsteps({ from = -1, to = 0, count = 8, interval = 0.55, volFrom = 0.05, volTo = 0.3 }) {
    for (let i = 0; i < count; i++) {
      const f = count > 1 ? i / (count - 1) : 1;
      Audio3D.footstep(from + (to - from) * f, volFrom + (volTo - volFrom) * f, i * interval + (i % 2 ? 0.05 : 0), 1 - f);
    }
  },

  // v3：ノック音（se_knock.mp3 があればそれを、無ければ合成音）
  knock(pan = 0, vol = 0.3, when = 0) {
    if (!Audio3D.ok()) return;
    if (Sound.playSample('knock', { pan, vol, when })) return;
    Audio3D.footstep(pan, vol, when, 0.15);
    Audio3D.footstep(pan, vol * 0.8, when + 0.14, 0.15);
  },

  knocks({ from = -1, to = 0, count = 4, interval = 0.7, volFrom = 0.08, volTo = 0.35 }) {
    for (let i = 0; i < count; i++) {
      const f = count > 1 ? i / (count - 1) : 1;
      Audio3D.knock(from + (to - from) * f, volFrom + (volTo - volFrom) * f, i * interval);
    }
  },

  // ささやき風のノイズ：帯域を絞ったノイズを、音節のように細かく区切って鳴らす
  // v3：se_whisper.mp3 があればそれを使う
  whisper(pan = 0, dur = 1.6, vol = 0.15, when = 0) {
    if (!Audio3D.ok()) return;
    if (Sound.playSample('whisper', { pan, vol: vol * 1.6, when })) return;
    const ctx = Sound.ctx, t = ctx.currentTime + when;
    vol = Math.min(vol, CONFIG.horror.sfxMaxGain);
    const p = Audio3D.panner(pan);
    if (p.pan) p.pan.linearRampToValueAtTime(clamp(pan * 0.25, -1, 1), t + dur);   // 背後へ回り込む
    p.connect(Sound.master);
    const src = ctx.createBufferSource();
    src.buffer = Sound.noiseBuffer;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 1.4;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 900;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    // 固定の音節パターン（全被験者で同じ聞こえ方にするため乱数を使わない）
    const pattern = [0.12, 0.07, 0.18, 0.06, 0.1, 0.09, 0.22, 0.08, 0.14, 0.05, 0.16, 0.1];
    let x = t, k = 0;
    while (x < t + dur) {
      const len = pattern[k % pattern.length];
      const on = k % 2 === 0;
      g.gain.linearRampToValueAtTime(on ? vol : vol * 0.08, x + len * 0.4);
      x += len;
      k++;
    }
    g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.1);
    src.connect(bp).connect(hp).connect(g).connect(p);
    src.start(t);
    src.stop(t + dur + 0.2);
  },

  // 心拍：level（0〜1）が大きいほど速く・大きくなる
  setHeartbeat(on) {
    Audio3D.hbOn = on;
    Audio3D.hbNext = 0;
  },

  heartbeat(level) {
    if (!Audio3D.hbOn || !Audio3D.ok()) return;
    const C = CONFIG.horror, ctx = Sound.ctx;
    Audio3D.hbLevel = ema(Audio3D.hbLevel, clamp(level, 0, 1), 0.04);
    const L = Audio3D.hbLevel;
    const bpm = C.hbBpmMin + (C.hbBpmMax - C.hbBpmMin) * L;
    const vol = C.hbGainMin + (C.hbGainMax - C.hbGainMin) * L;
    if (Audio3D.hbNext < ctx.currentTime) Audio3D.hbNext = ctx.currentTime + 0.05;
    while (Audio3D.hbNext < ctx.currentTime + 0.25) {
      Audio3D.thump(Audio3D.hbNext, vol);
      Audio3D.thump(Audio3D.hbNext + 0.17, vol * 0.65);
      Audio3D.hbNext += 60 / bpm;
    }
  },

  thump(t, vol) {
    const ctx = Sound.ctx;
    const o = ctx.createOscillator(), g = ctx.createGain(), lp = ctx.createBiquadFilter();
    o.type = 'sine';
    o.frequency.setValueAtTime(62, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.12);
    lp.type = 'lowpass'; lp.frequency.value = 160;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(lp).connect(g).connect(Sound.master);
    o.start(t);
    o.stop(t + 0.18);
  },

  // 不協和音（ジャンプスケア用）
  dissonance(dur = 0.8, vol = 0.1) {
    if (!Audio3D.ok()) return;
    const ctx = Sound.ctx, t = ctx.currentTime;
    [155.6, 233.1, 246.9, 261.6, 277.2, 466.2].forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = i % 2 ? 'sawtooth' : 'square';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(Sound.master);
      o.start(t);
      o.stop(t + dur + 0.05);
    });
  },

  // 固定スケジュールの効果音を鳴らす（CONFIG の sfx 定義から）
  play(fx) {
    if (fx.type === 'footsteps') Audio3D.footsteps(fx);
    else if (fx.type === 'knocks') Audio3D.knocks(fx);
    else if (fx.type === 'whisper') Audio3D.whisper(fx.pan, fx.dur, fx.vol);
  }
};

/* =========================================================
   Horror：即時フィードバック・背景の動き・ジャンプスケア・裏切り演出
   ========================================================= */
const Horror = {
  spikeCount: { motion: 0, audio: 0 },
  scareReaction: null,
  betrayalOn: false,
  blackoutOn: false,  // v3：完全な暗転中
  wasCovered: false,  // v3：カメラを塞いでいたか（前のフレーム）
  coverStart: 0,
  coverStep: 0,
  coverStepT: 0,
  obsCd: {},          // v3：観測ログの種類ごとの間隔
  obsLines: [],
  stillT: 0,
  recallTimer: null,

  resetStage() {
    Horror.scareReaction = null;
    Horror.betrayalOn = false;
    Horror.blackoutOn = false;
    Horror.wasCovered = false;
    Horror.stillT = 0;
    Horror.obsCd = {};
    CamFX.keepHistory = true;
    Horror.spikeCount = { motion: 0, audio: 0 };
    Audio3D.hbLevel = 0;
    Audio3D.setHeartbeat(true);
  },

  stopAll() {
    Audio3D.setHeartbeat(false);
    Horror.betrayalOn = false;
    Horror.scareReaction = null;
    Horror.setBlackout(false, true);
    Horror.endCover(true);
    VoiceEcho.setLevel(0);
    VoiceEcho.mute(false);
    CamFX.keepHistory = false;
    Horror.obsLines = [];
    $('obs-log').innerHTML = '';
    clearTimeout(Horror.recallTimer);
    $('echo-voice').classList.remove('is-on');
    $('cam-full').classList.remove('is-on');
    $('hud').classList.remove('is-scare');
    $('btn-pause').classList.remove('is-scare');
    $('scr-play').classList.remove('scare-shake', 'tear');
    $('flash-layer').classList.remove('jumpscare');
  },

  update(dt, s) {
    Horror.updateCover(dt);
    Horror.updateObs(dt, s);
    if (Horror.blackoutOn) return;
    Audio3D.heartbeat(Math.max(s.M, s.V));
    CamFX.glitch = clamp(0.25 + Math.max(s.M, s.V) * 0.75, 0, 1);

    // 背景（カメラの端）だけが動いたとき
    const C = CONFIG.horror;
    if (Sensors.hasCam && Sensors.Me > C.bgMotionThreshold && Sensors.Mc < C.bgCenterMax) {
      const text = 'あなたの背後で何かが動きました。';
      if (FX.showComment(text, 'bg-motion', C.bgCooldownSec, 3000)) {
        Recorder.event('background_motion', { Mc: +Sensors.Mc.toFixed(3), Me: +Sensors.Me.toFixed(3), text });
        Audio3D.whisper(0, 1.0, 0.1);
      }
    }
    if (Horror.scareReaction) Horror.trackScareReaction(s);
  },

  // 驚愕スパイクの瞬間に、画面を裂いて赤文字で指摘する
  onSpike(sp) {
    // v3：驚愕スパイクが最大だった瞬間の顔を一時保持する（メモリ内のみ）
    CamFX.captureFace(Math.max(sp.M, sp.V), { stage: Game.stage, t: Math.round(Game.stageTime * 1000), kind: sp.kind });
    Horror.obs(sp.kind === 'motion' ? `驚愕反応を記録：身体（M=${sp.M.toFixed(2)}）` : `驚愕反応を記録：発声（V=${sp.V.toFixed(2)}）`, true);
    if (Horror.betrayalOn || Horror.blackoutOn) return;
    FX.tear();
    const C = CONFIG.horror;
    let text, key;
    if (sp.kind === 'motion') {
      text = '今、動きましたね。';
      key = 'fb-motion';
    } else {
      // 文言は乱数ではなく順番に切り替える（全被験者で同じ順序）
      text = Horror.spikeCount.audio % 2 === 0 ? '息が荒くなっています。' : '静かにしてください。';
      key = 'fb-audio';
    }
    if (FX.showComment(text, key, C.feedbackCooldownSec, 1800)) {
      Horror.spikeCount[sp.kind === 'motion' ? 'motion' : 'audio']++;
      Recorder.event('feedback', { kind: sp.kind, text });
    }
  },

  // ジャンプスケア：全画面の顔＋振動＋色反転＋ノイズ＋不協和音（全被験者で同じ時刻に1回だけ）
  jumpScare(tag) {
    const C = CONFIG.horror, t = now();
    const onsetM = Sensors.M, onsetV = Sensors.V;
    FX.registerFlash(t);
    const fl = $('flash-layer');
    fl.classList.add('is-on', 'jumpscare');
    $('hud').classList.add('is-scare');
    $('btn-pause').classList.add('is-scare');
    const play = $('scr-play');
    play.classList.remove('scare-shake');
    void play.offsetWidth;
    play.classList.add('scare-shake');
    // v3：se_jumpscare.mp3 があればそれを鳴らし、無ければ合成音
    if (!Sound.playSample('jumpscare', { vol: 0.6 })) Sound.noiseBurst(C.jumpScareMs / 1000 + 0.15, C.jumpScareNoiseGain);
    Audio3D.dissonance(0.9, C.jumpScareToneGain);
    setTimeout(() => {
      if (FX.canFlash(now())) {
        FX.registerFlash(now());
        $('app').classList.add('invert-flash');
        setTimeout(() => $('app').classList.remove('invert-flash'), 100);
      }
    }, Math.round(C.jumpScareMs * 0.45));
    setTimeout(() => {
      fl.classList.remove('is-on', 'jumpscare');
      $('hud').classList.remove('is-scare');
      $('btn-pause').classList.remove('is-scare');
    }, C.jumpScareMs);
    setTimeout(() => play.classList.remove('scare-shake'), 650);
    Recorder.event('jumpscare', {
      tag, durationMs: C.jumpScareMs,
      onsetM: +onsetM.toFixed(3), onsetV: +onsetV.toFixed(3),
      onsetAboveThreshold: onsetM > C.reactMotion || onsetV > C.reactVoice
    });
    Horror.scareReaction = { tag, start: Game.stageTime, until: Game.stageTime + C.scareWindowSec, peakM: 0, peakV: 0, latencyMs: null };
  },

  trackScareReaction(s) {
    const r = Horror.scareReaction, C = CONFIG.horror;
    if (Game.stageTime > r.until) {
      Recorder.event('jumpscare_reaction', {
        tag: r.tag, latencyMs: r.latencyMs,
        peakM: +r.peakM.toFixed(3), peakV: +r.peakV.toFixed(3),
        reacted: r.latencyMs != null
      });
      Horror.scareReaction = null;
      return;
    }
    r.peakM = Math.max(r.peakM, s.M);
    r.peakV = Math.max(r.peakV, s.V);
    if (r.latencyMs == null && (s.M > C.reactMotion || s.V > C.reactVoice)) {
      r.latencyMs = Math.round((Game.stageTime - r.start) * 1000);
    }
  },

  // 裏切り演出：静止しているときに限って、自分の映像の背後に存在が現れる
  betrayal(tag, text) {
    Horror.betrayalOn = true;
    Sensors.suppressMotion(CONFIG.safety.flashMotionSuppressMs);
    Audio3D.setHeartbeat(false);
    Sound.silence();
    FX.shake(0);
    FX.applyShake();
    FX.glitch(0);
    const box = $('cam-full');
    $('cam-full-text').textContent = text;
    box.classList.add('is-on');
    CamFX.attach($('cam-full-canvas'), { entity: 0.0, entityX: 0.55, label: 'SUBJECT FEED — ANOMALY DETECTED' });
    Audio3D.whisper(0, 2.2, 0.22, 0.4);
    Recorder.event('betrayal', { tag, triggered: true, M: +Sensors.M.toFixed(3), V: +Sensors.V.toFixed(3) });
  },

  // 裏切り演出中、存在をゆっくり濃くする（p：0〜1）
  betrayalProgress(p) {
    const tg = CamFX.targets.find(x => x.canvas.id === 'cam-full-canvas');
    if (tg) tg.opts.entity = clamp(p * 1.4, 0, 0.75);
  },

  hideBetrayal() {
    Horror.betrayalOn = false;
    $('cam-full').classList.remove('is-on');
    CamFX.detach($('cam-full-canvas'));
  },

  /* ---------- v3：完全な暗転＋無音 ---------- */
  setBlackout(on, quiet = false) {
    if (Horror.blackoutOn === on) return;
    Horror.blackoutOn = on;
    $('blackout').classList.toggle('is-on', on);
    $('hud').classList.toggle('is-scare', on);
    $('btn-pause').classList.toggle('is-scare', on);
    VoiceEcho.mute(on);
    if (on) {
      Sound.silence();
      Audio3D.setHeartbeat(false);
      FX.shake(0);
      FX.applyShake();
    }
    if (!quiet) Recorder.event(on ? 'blackout_start' : 'blackout_end', {});
  },

  /* ---------- v3：カメラを手で塞ぐ ---------- */
  updateCover(dt) {
    const cov = Sensors.hasCam && Sensors.covered;
    if (cov && !Horror.wasCovered) {
      Horror.wasCovered = true;
      Horror.coverStart = Game.stageTime;
      Horror.coverStep = 0;
      Horror.coverStepT = 0.4;
      $('cover-black').classList.add('is-on');
      Recorder.event('cover_start', {});
      Horror.obs('視覚入力が遮断されました', true);
    } else if (!cov && Horror.wasCovered) {
      Horror.endCover(false);
    }
    if (!cov) return;
    if (Recorder.current) Recorder.current.coverMs = (Recorder.current.coverMs || 0) + dt * 1000;
    // 塞いでいる間は、音だけが左右から近づいてくる
    Horror.coverStepT -= dt;
    if (Horror.coverStepT <= 0) {
      Horror.coverStepT = CONFIG.horror.coverStepSec;
      const k = Horror.coverStep++;
      const side = k % 2 ? 1 : -1;
      const near = Math.min(1, k / 8);
      Audio3D.knock(side * (1 - near * 0.85), 0.06 + near * 0.3);
      if (k === 6) Audio3D.whisper(0, 1.4, 0.16);
    }
  },

  endCover(quiet) {
    if (!Horror.wasCovered) { $('cover-black').classList.remove('is-on'); return; }
    Horror.wasCovered = false;
    $('cover-black').classList.remove('is-on');
    if (!quiet) {
      Recorder.event('cover_end', { durationMs: Math.round((Game.stageTime - Horror.coverStart) * 1000) });
      Horror.obs('視覚入力が復帰しました', true);
    }
  },

  /* ---------- v3：観測ログ（実測値に合わせて解釈付きで流す） ---------- */
  obs(text, force = false, key = text) {
    const now_ = now();
    if (!force && Horror.obsCd[key] > now_) return;
    Horror.obsCd[key] = now_ + CONFIG.horror.obsCooldownSec * 1000;
    const ts = Game.stageTime.toFixed(1).padStart(5, '0');
    Horror.obsLines.push(`[${ts}] ${text}`);
    while (Horror.obsLines.length > CONFIG.horror.obsLogLines) Horror.obsLines.shift();
    $('obs-log').innerHTML = Horror.obsLines.map((l, i) =>
      `<div${i === Horror.obsLines.length - 1 ? ' class="new"' : ''}>${escapeHtml(l)}</div>`).join('');
  },

  updateObs(dt, s) {
    if (Sensors.covered) return;
    const b = Sensors.base();
    if (Sensors.hasCam && Sensors.Mc > 0.2) Horror.obs(`被験者の肩部に動きを検知（${Math.round(Sensors.Mc * 100)}%）`, false, 'mc');
    if (Sensors.hasCam && Sensors.Me > 0.25) Horror.obs(`背景領域に動体を検知（${Math.round(Sensors.Me * 100)}%）`, false, 'me');
    if (Sensors.hasMic && s.V > 0.2) Horror.obs(`呼吸音の上昇を確認（+${Math.max(0, s.dB - b.dB0).toFixed(0)} dB）`, false, 'v');
    if (s.M < 0.1 && s.V < 0.1) {
      Horror.stillT += dt;
      if (Horror.stillT > 6) Horror.obs(`被験者は静止を維持（${Math.floor(Horror.stillT)} 秒）`, false, 'still');
    } else {
      Horror.stillT = 0;
    }
  },

  /* ---------- v3：実測値の読み上げ ---------- */
  recallText(context) {
    const s1 = Recorder.stages[1], s2 = Recorder.stages[2];
    if (context === 3 && s2) {
      const js = s2.events.filter(e => e.type === 'jumpscare_reaction').pop();
      if (js && js.latencyMs != null) return `TEST 02 で顔が現れたとき、あなたは ${js.latencyMs} ミリ秒で反応しました。`;
    }
    if (s1) {
      const r = s1.events.find(e => e.type === 'reaction' && !e.none && !e.onsetAboveThreshold);
      if (r) {
        const st = s1.events.find(e => e.type === 'stimulus' && e.stim === r.stim);
        return `あなたは Q${st ? st.q : '?'} で、${(r.latencyMs / 1000).toFixed(2)} 秒後に${r.kind === 'voice' ? '息を呑みました' : '肩を震わせました'}。`;
      }
    }
    let best = null;
    [1, 2, 3].forEach(n => {
      const st = Recorder.stages[n];
      if (!st) return;
      st.events.filter(e => e.type === 'spike').forEach(e => {
        const m = Math.max(e.M, e.V);
        if (!best || m > best.m) best = { m, n, t: e.t, kind: e.kind };
      });
    });
    if (best) return `あなたは TEST 0${best.n} の ${(best.t / 1000).toFixed(1)} 秒地点で、${best.kind === 'audio' ? '声を漏らしました' : '大きく体を動かしました'}。`;
    let all = 0, still = 0;
    [1, 2, 3].forEach(n => {
      const st = Recorder.stages[n];
      if (!st) return;
      st.samples.forEach(x => { all++; if (x.M < CONFIG.still.threshold) still++; });
    });
    if (all) return `あなたは ${Math.round(still / all * 100)}% の時間、静止していました。……よく、我慢していますね。`;
    return 'あなたの反応は、すべて記録されています。';
  },

  recall(context) {
    const text = Horror.recallText(context);
    const el = $('echo-voice');
    el.textContent = text;
    el.classList.add('is-on');
    clearTimeout(Horror.recallTimer);
    Horror.recallTimer = setTimeout(() => el.classList.remove('is-on'), CONFIG.horror.recallShowSec * 1000);
    Audio3D.whisper(0, 1.2, 0.08);
    Recorder.event('recall', { context, text });
  },

  /* ---------- v3：中断・再開 ---------- */
  onPause() {
    VoiceEcho.mute(true);
  },

  onResume() {
    if (!Horror.blackoutOn) VoiceEcho.mute(false);
  }
};
