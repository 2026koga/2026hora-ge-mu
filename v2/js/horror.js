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

  setup() {
    const c = document.createElement('canvas');
    c.width = CONFIG.horror.camW;
    c.height = CONFIG.horror.camH;
    CamFX.src = c;
    CamFX.sctx = c.getContext('2d', { willReadFrequently: true });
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
    if (!CamFX.targets.length || !CamFX.src) return;
    if (t - CamFX.last < CONFIG.horror.camIntervalMs) return;
    CamFX.last = t;
    CamFX.process();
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
    const W = canvas.width, H = canvas.height, S = CamFX.src;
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
      const eh = H * 1.1, ew = eh * (iw * 0.5) / ih;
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

  // ささやき風のノイズ：帯域を絞ったノイズを、音節のように細かく区切って鳴らす
  whisper(pan = 0, dur = 1.6, vol = 0.15, when = 0) {
    if (!Audio3D.ok()) return;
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

  resetStage() {
    Horror.scareReaction = null;
    Horror.betrayalOn = false;
    Horror.spikeCount = { motion: 0, audio: 0 };
    Audio3D.hbLevel = 0;
    Audio3D.setHeartbeat(true);
  },

  stopAll() {
    Audio3D.setHeartbeat(false);
    Horror.betrayalOn = false;
    Horror.scareReaction = null;
    $('cam-full').classList.remove('is-on');
    $('hud').classList.remove('is-scare');
    $('btn-pause').classList.remove('is-scare');
    $('scr-play').classList.remove('scare-shake', 'tear');
    $('flash-layer').classList.remove('jumpscare');
  },

  update(dt, s) {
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
    if (Horror.betrayalOn) return;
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
    Sound.noiseBurst(C.jumpScareMs / 1000 + 0.15, C.jumpScareNoiseGain);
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
  }
};
