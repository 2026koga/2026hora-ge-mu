// PROTOCOL: ECHO — 共通部分：Util / Assets / Sound / Sensors / Recorder / HUD / FX
'use strict';

/* =========================================================
   Util
   ========================================================= */
const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const ema = (prev, v, a) => a * v + (1 - a) * prev;
const now = () => performance.now();
const fmtMs = ms => (ms / 1000).toFixed(1) + ' 秒';
const fmtDb = db => (db >= 0 ? '+' : '') + db.toFixed(1) + ' dB';
const pad2 = n => String(n).padStart(2, '0');
function seededRandom(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* =========================================================
   Assets：画像のプリロードとフォールバック
   ========================================================= */
const Assets = {
  ok: {},
  urls: {},
  failed: [],

  loadOne(name) {
    return new Promise(resolve => {
      const img = new Image();
      img.onload = () => resolve({ name, ok: true });
      img.onerror = () => resolve({ name, ok: false });
      img.src = ASSETS[name].file;
    });
  },

  // 写真ファイルは常にそのまま使う。読み込みに時間がかかっても待ち続け、
  // 代わりの絵に切り替えるのは「ファイルが見つからない・壊れている」ときだけ
  // （以前は 5 秒で打ち切っていたため、回線が遅いと写真が代わりの絵に置き換わっていた）
  async load() {
    const names = Object.keys(ASSETS);
    names.forEach(n => { Assets.ok[n] = true; });
    Assets.applyFallbacks();   // まず写真ファイルを設定する（読み込めた順に表示される）
    await Promise.all(names.map(n => Assets.loadOne(n).then(r => {
      if (r.ok) return;
      Assets.ok[n] = false;
      Assets.failed.push(ASSETS[n].file);
      console.warn('[ECHO] 画像ファイルが見つからないため代替表示を使います: ' + ASSETS[n].file);
      Assets.applyFallbacks();
    })));
  },

  applyFallbacks() {
    const app = $('app');
    if (Assets.ok.bg) app.style.backgroundImage = `url("${ASSETS.bg.file}")`;
    else { app.style.backgroundImage = ''; app.classList.add('fallback-bg'); }

    Assets.urls.rorschach = Assets.ok.rorschach ? ASSETS.rorschach.file : Assets.drawRorschachFallback();
    Assets.urls.subliminal = Assets.ok.subliminal ? ASSETS.subliminal.file : Assets.drawSubliminalFallback();
    Assets.urls.entity = Assets.ok.entity ? ASSETS.entity.file : Assets.drawEntityFallback();
    Assets.urls.error = Assets.ok.error ? ASSETS.error.file : null;

    $('s1-figure').src = Assets.urls.rorschach;
    $('subliminal').src = Assets.urls.subliminal;
    document.querySelectorAll('.s2-entity').forEach(img => { img.src = Assets.urls.entity; });
    $('go-entity').src = Assets.urls.entity;
    CamFX.setEntity(Assets.urls.entity);
    $('s3-threat-entity').src = Assets.urls.entity;
    $('s3-bg').style.backgroundImage = Assets.urls.error ? `url("${Assets.urls.error}")` : '';

    // 画面背景（読み込みに失敗した画像は使わず、従来の見た目のままにする）
    ['title', 'eye', 'pause', 'chair', 'report', 'shutdown'].forEach(k => { Assets.urls[k] = Assets.ok[k] ? ASSETS[k].file : null; });
    Assets.setBg($('scr-title'), Assets.urls.title, 'radial-gradient(ellipse at center,rgba(0,0,0,.62) 25%,rgba(0,0,0,.3) 75%)');
    Assets.setBg($('scr-briefing'), Assets.urls.eye, 'radial-gradient(ellipse at center,rgba(0,0,0,.25) 20%,rgba(0,0,0,.7) 75%)');
    Assets.setBg($('scr-pause'), Assets.urls.pause, 'linear-gradient(rgba(0,0,0,.55),rgba(0,0,0,.55))');
    Assets.setBg($('scr-result'), Assets.urls.report, 'linear-gradient(rgba(0,0,0,.8),rgba(0,0,0,.8))');
    // CSS 変数の url() は style.css の場所を基準に解釈されるため、完全な URL にして渡す
    if (Assets.urls.shutdown) $('app').style.setProperty('--shutdown-img', `url("${new URL(Assets.urls.shutdown, location.href).href}")`);
    else $('app').style.removeProperty('--shutdown-img');
  },

  // 暗くするグラデーション（dim）を重ねて、画面の背景に画像を敷く
  setBg(el, url, dim) {
    if (!url) { el.style.backgroundImage = ''; return; }
    el.style.backgroundImage = `${dim},url("${url}")`;
    el.style.backgroundSize = 'cover';
    el.style.backgroundPosition = 'center';
    el.style.backgroundRepeat = 'no-repeat';
  },

  // 左右対称の黒い染み
  drawRorschachFallback() {
    const c = document.createElement('canvas');
    c.width = 480; c.height = 480;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#e9e4d8';
    ctx.fillRect(0, 0, 480, 480);
    const rnd = seededRandom(7);
    ctx.fillStyle = '#121010';
    for (let i = 0; i < 80; i++) {
      const y = 60 + rnd() * 360;
      const spread = 1 - Math.abs(y - 240) / 260;
      const x = 240 - rnd() * 190 * spread;
      const r = 4 + rnd() * 34 * spread;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(480 - x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#e9e4d8';
    ctx.beginPath(); ctx.ellipse(200, 190, 14, 22, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(280, 190, 14, 22, 0, 0, Math.PI * 2); ctx.fill();
    return c.toDataURL();
  },

  // 白黒反転フラッシュ＋文字
  drawSubliminalFallback() {
    const c = document.createElement('canvas');
    c.width = 1280; c.height = 720;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, 1280, 720);
    ctx.fillStyle = '#000';
    ctx.font = 'bold 220px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('見ている', 640, 360);
    return c.toDataURL();
  },

  // 黒背景に淡い顔のような影（screen 合成で見える明るさにする）
  drawEntityFallback() {
    const c = document.createElement('canvas');
    c.width = 512; c.height = 512;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, 512, 512);
    const rnd = seededRandom(13);
    for (let i = 0; i < 3; i++) {
      const x = 140 + rnd() * 240, y = 140 + rnd() * 240, r = 70 + rnd() * 60;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(225,225,225,0.55)');
      g.addColorStop(1, 'rgba(225,225,225,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.ellipse(x, y, r * 0.75, r, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#000';
      ctx.beginPath(); ctx.ellipse(x - r * 0.25, y - r * 0.15, r * 0.1, r * 0.14, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(x + r * 0.25, y - r * 0.15, r * 0.1, r * 0.14, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(x, y + r * 0.35, r * 0.12, r * 0.2, 0, 0, Math.PI * 2); ctx.fill();
    }
    const img = ctx.getImageData(0, 0, 512, 512);
    for (let p = 0; p < img.data.length; p += 4) {
      const n = (rnd() * 40) | 0;
      img.data[p] += n; img.data[p + 1] += n; img.data[p + 2] += n;
    }
    ctx.putImageData(img, 0, 0);
    return c.toDataURL();
  }
};

/* =========================================================
   Sound：Web Audio API による効果音生成（出力用の AudioContext）
   ========================================================= */
const Sound = {
  ctx: null,
  master: null,
  hfOsc: null,
  hfGain: null,
  droneGain: null,
  noiseBuffer: null,

  // 必ずクリック等のユーザー操作のハンドラ内で呼ぶ
  init() {
    if (Sound.ctx) { Sound.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    Sound.ctx = ctx;

    Sound.master = ctx.createGain();
    Sound.master.gain.value = CONFIG.sound.masterGain;
    // v2：音量の上限（リミッター）。ジャンプスケアなどの大きな音もここで圧縮する
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = CONFIG.sound.limiterThresholdDb;
    lim.knee.value = 0;
    lim.ratio.value = CONFIG.sound.limiterRatio;
    lim.attack.value = 0.003;
    lim.release.value = 0.25;
    Sound.master.connect(lim).connect(ctx.destination);

    const len = ctx.sampleRate;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    Sound.noiseBuffer = buf;

    // 高周波音：マスターとは別系統にし、hfGainMax を絶対的な上限にする
    Sound.hfOsc = ctx.createOscillator();
    Sound.hfOsc.type = 'sine';
    Sound.hfOsc.frequency.value = CONFIG.sound.hfFreq;
    Sound.hfGain = ctx.createGain();
    Sound.hfGain.gain.value = 0;
    Sound.hfOsc.connect(Sound.hfGain).connect(ctx.destination);
    Sound.hfOsc.start();

    // 低音ドローン：わずかにずらした2つのノコギリ波＋ローパス
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator();
    o1.type = 'sawtooth'; o2.type = 'sawtooth';
    o1.frequency.value = 55; o2.frequency.value = 58.3;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 280;
    Sound.droneGain = ctx.createGain();
    Sound.droneGain.gain.value = 0;
    o1.connect(lp); o2.connect(lp);
    lp.connect(Sound.droneGain).connect(Sound.master);
    o1.start(); o2.start();
    Sound.loadSamples();
  },

  resume() {
    if (Sound.ctx && Sound.ctx.state !== 'running') Sound.ctx.resume().catch(() => {});
  },

  suspend() {
    if (Sound.ctx && Sound.ctx.state === 'running') Sound.ctx.suspend().catch(() => {});
  },

  beep(freq = 440, dur = 0.12, vol = 0.2, type = 'sine') {
    if (!Sound.ctx || Sound.ctx.state !== 'running') return;
    const ctx = Sound.ctx, t = ctx.currentTime;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(Sound.master);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  },

  noiseBurst(dur = 0.15, vol = 0.25) {
    if (!Sound.ctx || Sound.ctx.state !== 'running') return;
    const ctx = Sound.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = Sound.noiseBuffer;
    g.gain.setValueAtTime(vol, t);
    g.gain.setValueAtTime(vol, t + Math.max(0, dur - 0.02));
    g.gain.linearRampToValueAtTime(0, t + dur);
    src.connect(g).connect(Sound.master);
    src.start(t);
    src.stop(t + dur + 0.05);
  },

  // v3：効果音ファイルの読み込み（無い・読めない場合は null のまま → 合成音で代用）
  samples: {},
  loadSamples() {
    if (!Sound.ctx || Sound.samplesLoading) return;
    Sound.samplesLoading = true;
    Object.entries(CONFIG.sfxFiles).forEach(([key, url]) => {
      Sound.samples[key] = null;
      fetch(url)
        .then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
        .then(ab => Sound.ctx.decodeAudioData(ab))
        .then(buf => { Sound.samples[key] = buf; })
        .catch(() => { console.info('[ECHO] 効果音ファイルが無いため合成音を使います: ' + url); });
    });
  },

  // 読み込んだ効果音を鳴らす。ファイルが無ければ false を返す（呼び出し側で合成音にする）
  playSample(key, { pan = 0, vol = 0.3, when = 0, rate = 1 } = {}) {
    const buf = Sound.samples[key];
    if (!buf || !Sound.ctx || Sound.ctx.state !== 'running') return false;
    const ctx = Sound.ctx, t = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = Math.min(vol, 0.6);
    let node = src.connect(g);
    if (ctx.createStereoPanner) {
      const p = ctx.createStereoPanner();
      p.pan.value = clamp(pan, -1, 1);
      node = node.connect(p);
    }
    node.connect(Sound.master);
    src.start(t);
    return true;
  },

  setHighFreq(level, tc = 0.08) {
    if (!Sound.hfGain) return;
    const g = clamp(level, 0, 1) * CONFIG.sound.hfGainMax;
    Sound.hfGain.gain.setTargetAtTime(g, Sound.ctx.currentTime, tc);
  },

  setDrone(level) {
    if (!Sound.droneGain) return;
    const g = clamp(level, 0, 1) * CONFIG.sound.droneGainMax;
    Sound.droneGain.gain.setTargetAtTime(g, Sound.ctx.currentTime, 0.3);
  },

  silence() {
    Sound.setHighFreq(0, 0.05);
    Sound.setDrone(0);
  }
};

/* =========================================================
   Sensors：カメラ動体検知・マイク音量検知・キャリブレーション
   ========================================================= */
const Sensors = {
  stream: null,
  hasCam: false,
  hasMic: false,
  ready: false,
  // マイク解析専用の AudioContext（中断中も止めず、HUD 表示を続けるため出力用と分ける）
  actx: null,
  analyser: null,
  timeBuf: null,
  video: null,
  cctx: null,
  prevLuma: null,
  hasPrev: false,
  lastAnalysis: 0,
  suppressUntil: 0,
  motionFresh: false,
  rawMotion: 0,
  emaMotion: 0,
  M: 0,
  // v2：中央（本人）と端（背景）の動き
  rawMc: 0, rawMe: 0, emaMc: 0, emaMe: 0, Mc: 0, Me: 0,
  // v3：映像の平均の明るさと、カメラを手で塞いでいるか
  luma: 0, lumaRef: 0, covered: false, coverCand: 0,
  coverReleaseUntil: 0,   // v4.3：手を離したあと、動きを測らない時刻まで
  expectCoverUntil: 0,    // v4.3：「カメラを塞いで」の指示中は動きを測らない（Infinity = 指示中）
  coverIgnoring: false,   // v4.3：いま塞ぐ前後のため動きを測っていないか
  dBInst: -100,
  dB: -100,
  V: 0,
  baseline: null,
  calib: null,
  dbHistory: [],
  lastSpike: { motion: -1e9, audio: -1e9 },

  setup() {
    Sensors.video = $('cam');
    const c = $('motion-canvas');
    c.width = CONFIG.camera.analysisW;
    c.height = CONFIG.camera.analysisH;
    Sensors.cctx = c.getContext('2d', { willReadFrequently: true });
    Sensors.prevLuma = new Uint8Array(CONFIG.camera.analysisW * CONFIG.camera.analysisH);
  },

  // ユーザー操作のハンドラ内で呼ぶ
  prepareAudio() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!Sensors.actx) Sensors.actx = new AC();
    if (Sensors.actx.state !== 'running') Sensors.actx.resume().catch(() => {});
  },

  async init() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return { ok: false, error: { name: 'InsecureContext' } };
    }
    const vC = { width: { ideal: CONFIG.camera.width }, height: { ideal: CONFIG.camera.height }, facingMode: 'user' };
    const aC = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
    let stream = null, firstErr = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: vC, audio: aC });
    } catch (e) {
      firstErr = e;
      // 片方だけでも取得できればセンサ欠損モードで続行する
      const tracks = [];
      try { const s = await navigator.mediaDevices.getUserMedia({ audio: aC }); tracks.push(...s.getTracks()); } catch (e2) { /* マイクなし */ }
      try { const s = await navigator.mediaDevices.getUserMedia({ video: vC }); tracks.push(...s.getTracks()); } catch (e3) { /* カメラなし */ }
      if (tracks.length) stream = new MediaStream(tracks);
    }
    if (!stream) return { ok: false, error: firstErr };
    Sensors.attach(stream);
    return { ok: true, partial: !(Sensors.hasCam && Sensors.hasMic), error: firstErr };
  },

  attach(stream) {
    Sensors.stream = stream;
    const vt = stream.getVideoTracks(), at = stream.getAudioTracks();
    Sensors.hasCam = vt.length > 0;
    Sensors.hasMic = at.length > 0;
    if (Sensors.hasCam) {
      const vs = new MediaStream(vt);
      Sensors.video.srcObject = vs;
      Sensors.video.play().catch(() => {});
      const pv = $('calib-preview');
      pv.srcObject = vs;
      pv.play().catch(() => {});
    }
    if (Sensors.hasMic && Sensors.actx) {
      const src = Sensors.actx.createMediaStreamSource(new MediaStream(at));
      Sensors.micSource = src;   // v3：声の遅延エコーで使う
      const an = Sensors.actx.createAnalyser();
      an.fftSize = CONFIG.mic.fftSize;
      an.smoothingTimeConstant = 0;
      src.connect(an);
      // スピーカーには音を出さない（音量 0 のノードを経由して処理だけを回す）
      const mute = Sensors.actx.createGain();
      mute.gain.value = 0;
      an.connect(mute).connect(Sensors.actx.destination);
      Sensors.analyser = an;
      Sensors.timeBuf = new Float32Array(an.fftSize);
    }
    Sensors.ready = true;
  },

  updateCover(d, t) {
    const H = CONFIG.horror;
    let sum = 0;
    for (let p = 0; p < d.length; p += 4) sum += 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];
    const luma = sum / (d.length / 4);
    Sensors.luma = luma;
    const ref = (Sensors.baseline && Sensors.baseline.luma) || Sensors.lumaRef || luma;
    const dark = luma < Math.max(H.coverMinLuma, ref * H.coverRatio);
    if (!Sensors.covered && !dark) Sensors.lumaRef = Sensors.lumaRef ? ema(Sensors.lumaRef, luma, 0.02) : luma;
    if (dark && !Sensors.covered) {
      if (!Sensors.coverCand) Sensors.coverCand = t;
      if (t - Sensors.coverCand >= H.coverHoldMs) {
        Sensors.covered = true;
        const darkSince = Sensors.coverCand;
        Sensors.coverCand = 0;
        Sensors.suppressMotion(400);     // 塞いだ瞬間の明るさの変化を「動き」と数えない
        // v4.3：暗くなり始める前の手の動き（カメラに手を近づける動き）を、あとから無効にする
        if (typeof Game !== 'undefined' && Game.onCoverStart) Game.onCoverStart(darkSince);
      }
    } else if (!dark) {
      Sensors.coverCand = 0;
      if (Sensors.covered) {
        Sensors.covered = false;
        Sensors.suppressMotion(400);     // 手を離した瞬間も同様
        // v4.3：手を離したあとしばらくは動きを測らない（手を離す動き・カメラの明るさの再調整を驚きと数えない）
        Sensors.coverReleaseUntil = t + H.coverReleaseIgnoreMs;
      }
    }
    const cal = Sensors.calib;
    if (cal && !cal.done && t - cal.start >= CONFIG.calibration.discardMs) cal.luma.push(luma);
  },

  stop() {
    if (Sensors.stream) Sensors.stream.getTracks().forEach(t => t.stop());
  },

  base() {
    return Sensors.baseline || CONFIG.calibration.defaults;
  },

  // v4.3：カメラを塞ぐ前後で、動きを測らない時間か
  //   暗くなりかけている間・塞いでいる間・手を離してから一定時間・「カメラを塞いで」の指示中
  coverIgnoreActive(t) {
    return Sensors.covered || !!Sensors.coverCand || t < Sensors.coverReleaseUntil || t < Sensors.expectCoverUntil;
  },

  // v4.3：「カメラを塞いで」の指示の開始（on=true）と終了（on=false）。終了後も少しのあいだ動きを測らない
  expectCover(on) {
    Sensors.expectCoverUntil = on ? Infinity : now() + CONFIG.horror.coverReleaseIgnoreMs;
  },

  // フラッシュ等で画面の光が変わる間は動体解析を止め、反射を動きと誤検知しない
  suppressMotion(ms) {
    Sensors.suppressUntil = Math.max(Sensors.suppressUntil, now() + ms);
    Sensors.hasPrev = false;
  },

  update(t) {
    if (Sensors.hasCam && t - Sensors.lastAnalysis >= CONFIG.camera.analysisIntervalMs) {
      Sensors.lastAnalysis = t;
      Sensors.analyzeMotion(t);
    }
    if (Sensors.hasMic) Sensors.analyzeAudio(t);
    return Sensors.detectSpikes(t);
  },

  analyzeMotion(t) {
    const v = Sensors.video;
    if (!v || v.readyState < 2) return;
    const C = CONFIG.camera, W = C.analysisW, H = C.analysisH;
    Sensors.cctx.drawImage(v, 0, 0, W, H);
    const d = Sensors.cctx.getImageData(0, 0, W, H).data;
    // v3：平均の明るさから「カメラを手で塞いだ」を判定する
    Sensors.updateCover(d, t);
    // v4.3：塞ぐ前後は動きを 0 にして測らない（驚愕スパイク・顔の画像・TEST 03 の巻き戻しにも使われない）
    Sensors.coverIgnoring = Sensors.hasCam && Sensors.coverIgnoreActive(t);
    if (t < Sensors.suppressUntil || Sensors.coverIgnoring) {
      Sensors.hasPrev = false;
      if (Sensors.coverIgnoring) {
        Sensors.M = 0; Sensors.Mc = 0; Sensors.Me = 0; Sensors.rawMotion = 0; Sensors.motionFresh = false;
        // 平滑化の値も平常時に戻す（手の動きの名残りが、測定再開後の M に残らないように）
        const b0 = Sensors.base(), D0 = CONFIG.calibration.defaults;
        Sensors.emaMotion = b0.muM;
        Sensors.emaMc = b0.muMc != null ? b0.muMc : D0.muMc;
        Sensors.emaMe = b0.muMe != null ? b0.muMe : D0.muMe;
      }
      return;
    }
    const x0 = Math.floor(W * C.roi.left), x1 = Math.ceil(W * C.roi.right);
    const y0 = Math.floor(H * C.roi.top), y1 = Math.ceil(H * C.roi.bottom);
    const prev = Sensors.prevLuma, thr = C.pixelDiffThreshold, hadPrev = Sensors.hasPrev;
    // v2：中央（本人）と端（背景）の範囲
    const cr = C.centerRoi;
    const cx0 = Math.floor(W * cr.left), cx1 = Math.ceil(W * cr.right), cy0 = Math.floor(H * cr.top), cy1 = Math.ceil(H * cr.bottom);
    const ex0 = Math.floor(W * C.edgeSide), ex1 = Math.ceil(W * (1 - C.edgeSide));
    const eyTop = Math.ceil(H * C.edgeTop), eyBottom = Math.ceil(H * C.edgeBottom);
    let changed = 0, count = 0, cChanged = 0, cCount = 0, eChanged = 0, eCount = 0;
    for (let i = 0, p = 0, n = W * H; i < n; i++, p += 4) {
      const luma = (0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2]) | 0;
      if (hadPrev) {
        const px = i % W, py = (i / W) | 0;
        const diff = Math.abs(luma - prev[i]) > thr;
        if (px >= x0 && px < x1 && py >= y0 && py < y1) {
          count++;
          if (diff) changed++;
        }
        if (px >= cx0 && px < cx1 && py >= cy0 && py < cy1) {
          cCount++;
          if (diff) cChanged++;
        }
        if (py < eyBottom && (px < ex0 || px >= ex1 || py < eyTop)) {
          eCount++;
          if (diff) eChanged++;
        }
      }
      prev[i] = luma;
    }
    if (!hadPrev) { Sensors.hasPrev = true; return; }
    Sensors.rawMotion = count ? changed / count : 0;
    Sensors.emaMotion = ema(Sensors.emaMotion, Sensors.rawMotion, C.emaAlpha);
    const b = Sensors.base();
    Sensors.M = clamp((Sensors.emaMotion - b.muM - C.sigmaK * b.sigmaM) / C.motionFullScale, 0, 1);
    Sensors.rawMc = cCount ? cChanged / cCount : 0;
    Sensors.rawMe = eCount ? eChanged / eCount : 0;
    Sensors.emaMc = ema(Sensors.emaMc, Sensors.rawMc, C.emaAlpha);
    Sensors.emaMe = ema(Sensors.emaMe, Sensors.rawMe, C.emaAlpha);
    const D = CONFIG.calibration.defaults;
    const muMc = b.muMc != null ? b.muMc : D.muMc, sgMc = b.sigmaMc != null ? b.sigmaMc : D.sigmaMc;
    const muMe = b.muMe != null ? b.muMe : D.muMe, sgMe = b.sigmaMe != null ? b.sigmaMe : D.sigmaMe;
    Sensors.Mc = clamp((Sensors.emaMc - muMc - C.sigmaK * sgMc) / C.motionFullScale, 0, 1);
    Sensors.Me = clamp((Sensors.emaMe - muMe - C.sigmaK * sgMe) / C.motionFullScale, 0, 1);
    Sensors.motionFresh = true;
    const cal = Sensors.calib;
    if (cal && !cal.done && t - cal.start >= CONFIG.calibration.discardMs) {
      cal.m.push(Sensors.emaMotion);
      cal.mc.push(Sensors.emaMc);
      cal.me.push(Sensors.emaMe);
    }
  },

  analyzeAudio(t) {
    const an = Sensors.analyser;
    if (!an) return;
    const buf = Sensors.timeBuf;
    an.getFloatTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    const rms = Math.sqrt(sum / buf.length);
    const dbI = 20 * Math.log10(Math.max(rms, CONFIG.mic.floorRms));
    Sensors.dBInst = dbI;
    Sensors.dB = dbI > Sensors.dB ? dbI : ema(Sensors.dB, dbI, CONFIG.mic.releaseAlpha);
    const b = Sensors.base();
    Sensors.V = clamp((Sensors.dB - b.dB0 - CONFIG.mic.dbOffset) / CONFIG.mic.dbRange, 0, 1);
    const hist = Sensors.dbHistory;
    hist.push({ t, db: dbI });
    while (hist.length && t - hist[0].t > CONFIG.spike.audioWindowMs) hist.shift();
    const cal = Sensors.calib;
    if (cal && !cal.done && t - cal.start >= CONFIG.calibration.discardMs) cal.db.push(Sensors.dB);
  },

  detectSpikes(t) {
    const out = [], S = CONFIG.spike;
    if (Sensors.motionFresh) {
      Sensors.motionFresh = false;
      if (Sensors.rawMotion - Sensors.emaMotion > S.motionJump && Sensors.M > S.motionMin &&
          t - Sensors.lastSpike.motion >= S.refractoryMs) {
        Sensors.lastSpike.motion = t;
        out.push({ kind: 'motion', M: +Sensors.M.toFixed(3), V: +Sensors.V.toFixed(3) });
      }
    }
    if (Sensors.hasMic && Sensors.dbHistory.length > 1) {
      let mn = Infinity;
      for (const h of Sensors.dbHistory) if (h.db < mn) mn = h.db;
      if (Sensors.dBInst - mn >= S.audioRiseDb && Sensors.V > S.audioMin &&
          t - Sensors.lastSpike.audio >= S.refractoryMs) {
        Sensors.lastSpike.audio = t;
        out.push({ kind: 'audio', M: +Sensors.M.toFixed(3), V: +Sensors.V.toFixed(3) });
      }
    }
    return out;
  },

  startCalibration() {
    Sensors.baseline = null;
    Sensors.calib = { start: now(), m: [], mc: [], me: [], db: [], luma: [], done: false };
  },

  finishCalibration() {
    const c = Sensors.calib;
    c.done = true;
    const D = CONFIG.calibration.defaults;
    const mean = a => a.reduce((s, x) => s + x, 0) / a.length;
    let muM = 0, sigmaM = 0, dB0 = D.dB0;
    if (Sensors.hasCam && c.m.length) {
      muM = mean(c.m);
      sigmaM = Math.sqrt(mean(c.m.map(x => (x - muM) * (x - muM))));
    } else if (Sensors.hasCam) {
      muM = D.muM; sigmaM = D.sigmaM;
    }
    if (Sensors.hasMic && c.db.length) dB0 = mean(c.db);
    const stats = a => {
      if (!a.length) return [D.muMc, D.sigmaMc];
      const m = mean(a);
      return [m, Math.sqrt(mean(a.map(x => (x - m) * (x - m))))];
    };
    const [muMc, sigmaMc] = stats(c.mc), [muMe, sigmaMe] = stats(c.me);
    const unstable = (Sensors.hasCam && muM > CONFIG.calibration.unstableMotionMu) ||
                     (Sensors.hasMic && dB0 > CONFIG.calibration.unstableDb0);
    Sensors.baseline = {
      muM: +muM.toFixed(5), sigmaM: +sigmaM.toFixed(5), dB0: +dB0.toFixed(2),
      unstable, motionSamples: c.m.length, audioSamples: c.db.length,
      muMc: +muMc.toFixed(5), sigmaMc: +sigmaMc.toFixed(5), muMe: +muMe.toFixed(5), sigmaMe: +sigmaMe.toFixed(5),
      luma: c.luma.length ? +mean(c.luma).toFixed(1) : null,
      calibratedAt: new Date().toISOString()
    };
    return Sensors.baseline;
  }
};

/* =========================================================
   Recorder：反応の記録とリザルトの集計
   ========================================================= */
const Recorder = {
  subjectId: '',
  createdAt: null,
  events: [],
  stages: {},
  current: null,
  flags: { sensorMissing: null, unstableEnv: false, totalTimeout: null },
  saved: false,

  reset() {
    Recorder.subjectId = Recorder.newSubjectId();
    Recorder.createdAt = new Date().toISOString();
    Recorder.events = [];
    Recorder.stages = {};
    Recorder.current = null;
    Recorder.flags = { sensorMissing: null, unstableEnv: false, totalTimeout: null };
    Recorder.saved = false;
    Recorder.surveySaved = false;
    Recorder.restored = { stages: {}, status: {} };
    if (typeof CamFX !== 'undefined') CamFX.discardFace();   // v3：驚いた顔の画像を破棄
  },

  newSubjectId() {
    const d = new Date();
    return `ECHO-${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}`;
  },

  hasData() {
    return Object.values(Recorder.stages).some(st => st.samples.length > 0);
  },

  beginStage(n, attempt) {
    const prev = Recorder.stages[n];
    const history = prev ? [...prev.history, { attempt: prev.attempt, outcome: prev.outcome, metrics: Recorder.stageMetrics(n) }] : [];
    Recorder.stages[n] = { n, attempt, outcome: 'playing', timeMs: 0, samples: [], events: [], pauses: 0, pausedMs: 0, coverMs: 0, live: {}, history };
    Recorder.current = Recorder.stages[n];
  },

  sample(s, anomaly) {
    const st = Recorder.current;
    if (!st) return;
    const b = Sensors.base();
    st.samples.push({
      t: Math.round(Game.stageTime * 1000),
      raw: +Sensors.rawMotion.toFixed(4),
      M: +s.M.toFixed(4),
      dB: +s.dB.toFixed(2),
      dBRel: Sensors.hasMic ? +(s.dB - b.dB0).toFixed(2) : 0,
      V: +s.V.toFixed(4),
      anomaly: Math.round(anomaly),
      // v2 で追加（v1 の項目はそのまま）
      Mc: +Sensors.Mc.toFixed(4),
      Me: +Sensors.Me.toFixed(4),
      // v3 で追加
      covered: Sensors.covered ? 1 : 0,
      luma: Math.round(Sensors.luma),
      // v4.3 で追加：塞ぐ前後のため動きを測っていない（または、あとから無効にした）なら 1
      coverIgnored: Sensors.coverIgnoring ? 1 : 0
    });
  },

  event(type, data = {}) {
    const st = Recorder.current;
    const e = Object.assign({
      type,
      stage: Game.stage,
      attempt: st ? st.attempt : 0,
      t: Math.round(Game.stageTime * 1000),
      wall: new Date().toISOString()
    }, data);
    Recorder.events.push(e);
    if (st) st.events.push(e);
  },

  endStage(n, outcome, timeMs) {
    const st = Recorder.stages[n];
    if (!st) return;
    st.outcome = outcome;
    st.timeMs = (timeMs != null) ? Math.round(timeMs) : Math.round(Game.stageTime * 1000);
    Recorder.event(outcome, { timeMs: st.timeMs });
    Recorder.current = null;
    Recorder.persist();   // v5.0：最新の結果を一時保存（タブを読み込み直しても残る）
  },

  stageMetrics(n) {
    const st = Recorder.stages[n];
    if (!st) return null;
    const S = st.samples;
    let maxM = 0, maxDb = 0, sumM = 0, sumDb = 0, still = 0;
    S.forEach((s, i) => {
      const m = s.coverIgnored ? 0 : s.M;   // v4.3：塞ぐ前後の手の動きは数えない（記録した値は CSV にそのまま残る）
      if (m > maxM) maxM = m;
      if (i === 0 || s.dBRel > maxDb) maxDb = s.dBRel;
      sumM += m;
      sumDb += s.dBRel;
      if (m < CONFIG.still.threshold) still++;
    });
    const k = S.length || 1;
    const spikes = st.events.filter(e => e.type === 'spike' && !e.voided);   // v4.3：塞ぐ前後で無効にした驚愕スパイクは数えない
    const res = {
      n,
      attempt: st.attempt,
      outcome: st.outcome,
      timeMs: st.timeMs,
      samples: S.length,
      maxM,
      maxDbRel: S.length ? maxDb : 0,
      avgM: sumM / k,
      avgDbRel: sumDb / k,
      spikes: spikes.length,
      spikesMotion: spikes.filter(e => e.kind === 'motion').length,
      spikesAudio: spikes.filter(e => e.kind === 'audio').length,
      stillRate: S.length ? still / S.length : 0,
      pauses: st.pauses,
      pausedMs: Math.round(st.pausedMs),
      coverMs: Math.round(st.coverMs || 0)      // v3：カメラを塞いでいた合計時間
    };
    if (n === 3) {
      // v3：最終認証（叫び）・カメラ塞ぎの脅威・罠の窓
      const sh = st.events.filter(e => e.type === 'shout_result').pop();
      res.shoutPeakDbRel = sh ? sh.peakDbRel : null;
      res.shoutPeakV = sh ? sh.peakV : null;
      res.shoutSuccess = sh ? sh.success : null;
      res.shoutTimeMs = sh ? sh.timeMs : null;
      const ct = st.events.filter(e => e.type === 'cover_threat_result').pop();
      res.coverThreat = ct ? ct.result : null;
      res.traps = st.events.filter(e => e.type === 'trap_triggered' && e.idx >= 0).length;
    }
    if (n === 2) {
      // v2：ジャンプスケアへの反応・息止め・裏切り演出
      const js = st.events.filter(e => e.type === 'jumpscare_reaction').pop();
      res.scareLatency = js ? js.latencyMs : null;
      res.scarePeakM = js ? js.peakM : null;
      res.scarePeakV = js ? js.peakV : null;
      res.scareShown = st.events.some(e => e.type === 'jumpscare');
      const bh = st.events.filter(e => e.type === 'breath_hold').pop();
      res.breathOkRate = bh ? bh.okRate : null;
      const bt = st.events.filter(e => e.type === 'betrayal').pop();
      res.betrayal = bt ? bt.triggered : null;
    }
    if (n === 1) {
      const last = {};
      st.events.filter(e => e.type === 'reaction').forEach(e => { last[e.stim] = e; });
      const stimCount = CONFIG.stage1.questions.filter(q => q.stimulusAt != null).length;
      res.reactions = [];
      for (let i = 1; i <= stimCount; i++) {
        const e = last[i];
        res.reactions.push(e && !e.none ? e.latencyMs : null);
      }
      const got = res.reactions.filter(x => x != null);
      res.reactionRate = stimCount ? got.length / stimCount : 0;
      res.avgLatency = got.length ? got.reduce((a, b) => a + b, 0) / got.length : null;
    }
    // v4：ステージのスコア（100 点満点）
    const sc = Score.fromMetrics(n, res, st);
    res.score = sc.score;
    res.scoreDetail = sc.detail;
    res.timeLimitSec = Score.timeLimit(n);
    return res;
  },

  summary() {
    const stages = {};
    // v5.0：この画面で遊んでいないテストは、一時保存した結果（読み込み直す前に遊んだ分）を使う
    [1, 2, 3].forEach(n => { stages[n] = Recorder.stageMetrics(n) || (Recorder.restored.stages[n] || null); });
    const list = Object.values(stages).filter(Boolean);
    const totalSamples = list.reduce((a, m) => a + m.samples, 0);
    const w = key => totalSamples ? list.reduce((a, m) => a + m[key] * m.samples, 0) / totalSamples : 0;
    const total = {
      timeMs: list.reduce((a, m) => a + m.timeMs, 0),
      maxM: list.reduce((a, m) => Math.max(a, m.maxM), 0),
      maxDbRel: list.length ? Math.max(...list.map(m => m.maxDbRel)) : 0,
      avgM: w('avgM'),
      avgDbRel: w('avgDbRel'),
      spikes: list.reduce((a, m) => a + m.spikes, 0),
      spikesMotion: list.reduce((a, m) => a + m.spikesMotion, 0),
      spikesAudio: list.reduce((a, m) => a + m.spikesAudio, 0),
      stillRate: w('stillRate'),
      attempts: list.reduce((a, m) => a + m.attempt, 0),
      pauses: list.reduce((a, m) => a + m.pauses, 0),
      samples: totalSamples,
      coverMs: list.reduce((a, m) => a + (m.coverMs || 0), 0)
    };
    // v4：総合スコア（遊んだステージの合計と、100 点換算・ランク）
    total.score = list.reduce((a, m) => a + (m.score || 0), 0);
    // v4.1：通しプレイでは未実施のステージも 0 点として数える（制限時間内にどこまでできたかを反映する）
    // v5.0：1 つずつ選んで遊ぶ形になったので、常に 3 テスト分（300 点満点）で数える
    total.scoreMax = 300;
    total.score100 = total.scoreMax ? Math.round(total.score / total.scoreMax * 100) : 0;
    total.rank = Score.rankOf(total.score100);
    return { stages, total };
  },

  buildComment(sum) {
    const lines = [];
    const T = sum.total, s1 = sum.stages[1];
    if (T.stillRate >= 0.8) lines.push('被験者は試験全体を通じて、高い身体的自己制御を示しました。');
    else if (T.stillRate >= 0.5) lines.push('被験者の身体反応は中程度で、刺激に応じた揺らぎが観測されました。');
    else lines.push('被験者は試験中、持続的な身体の動揺を示しました。');

    if (s1 && s1.reactions) {
      if (s1.reactionRate >= 1 && s1.avgLatency != null && s1.avgLatency < 400) lines.push('視覚刺激への感受性は非常に高く、反応はほぼ即時的です。');
      else if (s1.reactionRate >= 0.66) lines.push('視覚刺激に対し、明確な驚愕反応が記録されました。');
      else if (s1.reactionRate > 0) lines.push('一部の刺激にのみ反応が見られました。');
      else lines.push('視覚刺激への反応は検出されませんでした。抑制傾向、あるいは観測外の反応の可能性があります。');
    }

    if (T.spikes >= 10) lines.push('驚愕スパイクが頻発しており、恐怖への耐性は低いと推定されます。');
    else if (T.spikes >= 4) lines.push('いくつかの場面で強い驚愕が観測されました。');
    else lines.push('驚愕スパイクは少なく、情動は比較的安定していました。');

    if (T.maxDbRel >= 25) lines.push('発声を伴う強い情動反応が記録されています。');
    const s2 = sum.stages[2];
    if (s2 && s2.scareShown) {
      if (s2.scareLatency != null) lines.push(`突然の刺激に対し、${s2.scareLatency} ms で身体が反応しました。`);
      else lines.push('突然の刺激にも、身体の反応は検出されませんでした。');
    }
    if (s2 && s2.betrayal) lines.push('被験者は静止を保ちました。――それが、見つかった理由です。');
    lines.push('――ECHO は引き続き、あなたを観測します。');
    return lines;
  },

  toCSV() {
    // v1 の列はそのままの順番で残し、v2 の列は末尾に追加する
    // v4.1：さらに末尾に「全体の制限時間（秒）」「全体の時間切れで終わったか（1/0）」を追加
    // v4：末尾に「ステージのスコア」「総合スコア（合計）」「そのステージの制限時間（秒）」を追加
    const sum = Recorder.summary();
    const rows = ['subject_id,stage,attempt,t_ms,raw_motion,M,dB,dB_rel,V,anomaly,M_center,M_edge,version,covered,luma,stage_score,total_score,stage_time_limit,total_time_limit,total_timeout,cover_ignored'];
    [1, 2, 3].forEach(n => {
      const st = Recorder.stages[n];
      if (!st) return;
      st.samples.forEach(s => {
        rows.push([Recorder.subjectId, n, st.attempt, s.t, s.raw, s.M, s.dB, s.dBRel, s.V, s.anomaly, s.Mc, s.Me, CONFIG.version, s.covered, s.luma,
          sum.stages[n] ? sum.stages[n].score : '', sum.total.score, Score.timeLimit(n),
          CONFIG.timeLimits.totalSec, Recorder.flags.totalTimeout ? 1 : 0,   // v4.1 で 2 列追加
          s.coverIgnored ? 1 : 0].join(','));                                 // v4.3 で 1 列追加
      });
    });
    return '﻿' + rows.join('\r\n');
  },

  toJSON() {
    const sum = Recorder.summary();
    const stages = {};
    [1, 2, 3].forEach(n => {
      const st = Recorder.stages[n];
      if (st) stages[n] = { attempt: st.attempt, outcome: st.outcome, timeMs: st.timeMs, pauses: st.pauses, pausedMs: Math.round(st.pausedMs), coverMs: Math.round(st.coverMs || 0), live: st.live, history: st.history };
    });
    return JSON.stringify({
      subjectId: Recorder.subjectId,
      version: CONFIG.version,
      timeLimits: CONFIG.timeLimits,   // v4：設定した制限時間
      score: { total: sum.total.score, max: sum.total.scoreMax, score100: sum.total.score100, rank: sum.total.rank,
               stages: [1, 2, 3].reduce((o, n) => { if (sum.stages[n]) o[n] = { score: sum.stages[n].score, detail: sum.stages[n].scoreDetail }; return o; }, {}) },
      createdAt: Recorder.createdAt,
      exportedAt: new Date().toISOString(),
      mode: Game.mode,
      calibration: Sensors.baseline,
      flags: Recorder.flags,
      environment: {
        userAgent: navigator.userAgent,
        screen: `${screen.width}x${screen.height}`,
        hasCam: Sensors.hasCam,
        hasMic: Sensors.hasMic,
        assetsFailed: Assets.failed
      },
      summary: sum,
      aiComment: Recorder.buildComment(sum),
      stages,
      events: Recorder.events,
      config: CONFIG
    }, null, 2);
  },

  /* ---------- v5.0：テストごとの状態と一時保存 ---------- */
  restored: { stages: {}, status: {} },
  STORE_KEY: 'protocol-echo-session',

  // ○ = 最後まで終えた（TEST 03 は 100% に到達）、× = 時間切れ・中断など、未プレイ = まだ遊んでいない
  stageStatus(n) {
    const st = Recorder.stages[n];
    if (!st) return Recorder.restored.status[n] || '未プレイ';
    if (st.outcome !== 'clear') return '×';
    if (n === 3 && st.live && st.live.reason && st.live.reason !== 'complete') return '×';
    return '○';
  },

  // 最新の結果の要約を、このタブの sessionStorage に入れる（映像・音声は含まない。タブを閉じると消える）
  persist() {
    try {
      const data = { subjectId: Recorder.subjectId, createdAt: Recorder.createdAt, stages: {}, status: {}, env: Recorder.envFlags() };
      [1, 2, 3].forEach(n => {
        const m = Recorder.stageMetrics(n) || Recorder.restored.stages[n];
        if (m) data.stages[n] = m;
        const s = Recorder.stageStatus(n);
        if (s !== '未プレイ') data.status[n] = s;
      });
      sessionStorage.setItem(Recorder.STORE_KEY, JSON.stringify(data));
    } catch (e) { /* 保存できない環境ではメモリ内だけで動く */ }
  },

  // カメラ・マイクが使えたか、環境が不安定だったか（読み込み直した直後は、一時保存した値を使う）
  envFlags() {
    const r = Recorder.restored.env;
    if (!Sensors.ready && r) return r;
    return {
      cam: Sensors.hasCam ? 1 : 0,
      mic: Sensors.hasMic ? 1 : 0,
      unstable: (Recorder.flags.unstableEnv || (r && r.unstable)) ? 1 : 0
    };
  },

  restore() {
    try {
      const raw = sessionStorage.getItem(Recorder.STORE_KEY);
      if (!raw) return false;
      const d = JSON.parse(raw);
      if (!d || !d.subjectId) return false;
      Recorder.subjectId = d.subjectId;
      Recorder.createdAt = d.createdAt || Recorder.createdAt;
      Recorder.restored = { stages: d.stages || {}, status: d.status || {}, env: d.env || null };
      return true;
    } catch (e) { return false; }
  },

  // v4.4：アンケートに入れる結果の数値（1 行、カンマ区切り。項目の順番は README の「結果データの列」）
  //   映像・音声は含まない。各テストの集計とスコアだけ
  resultCode() {
    const sum = Recorder.summary();
    const T = sum.total;
    const r1 = x => x == null || isNaN(x) ? '' : (Math.round(x * 10) / 10);
    const pct = x => x == null || isNaN(x) ? '' : Math.round(x * 1000) / 10;
    const base = m => m ? [m.score, m.outcome, r1(m.timeMs / 1000), pct(m.maxM), pct(m.avgM), r1(m.maxDbRel), m.spikesMotion, m.spikesAudio, pct(m.stillRate)] : ['', '', '', '', '', '', '', '', ''];
    const m1 = sum.stages[1], m2 = sum.stages[2], m3 = sum.stages[3];
    const env = Recorder.envFlags();
    const out = ['E1', CONFIG.version, /sp$/.test(CONFIG.version) ? 'sp' : 'pc', env.cam, env.mic,
      T.score, T.score100, T.rank, Recorder.flags.totalTimeout ? 1 : 0, env.unstable,
      ...base(m1), m1 ? pct(m1.reactionRate) : '', m1 && m1.avgLatency != null ? Math.round(m1.avgLatency) : '',
      ...base(m2), m2 && m2.scareLatency != null ? Math.round(m2.scareLatency) : '', m2 && m2.breathOkRate != null ? pct(m2.breathOkRate) : '',
      ...base(m3), m3 && m3.scoreDetail ? m3.scoreDetail.progress : '', m3 && m3.scoreDetail ? m3.scoreDetail.closed : '', m3 ? (m3.coverThreat || '') : '',
      // v5.0 で追加（45–48 列）：各テストの状態（○ クリア ／ × クリアできなかった・中断 ／ 未プレイ）と遊び方
      Recorder.stageStatus(1), Recorder.stageStatus(2), Recorder.stageStatus(3), 'select'];
    return out.map(v => String(v).replace(/[,\s"]/g, '')).join(',');
  },

  // v4.4：アンケートの URL（事前入力 URL があれば、ID と結果の数値を入れる）
  surveyUrl() {
    const S = CONFIG.survey;
    if (S.prefillUrl) {
      return S.prefillUrl
        .split('ECHOID').join(encodeURIComponent(Recorder.subjectId))
        .split('ECHODATA').join(encodeURIComponent(Recorder.resultCode()));
    }
    const url = new URL(S.formUrl);
    if (S.idEntry) {   // Google フォーム用（v3）
      url.searchParams.set('usp', 'pp_url');
      url.searchParams.set(S.idEntry, Recorder.subjectId);
      if (S.versionEntry) url.searchParams.set(S.versionEntry, CONFIG.version);
    }
    return url.toString();
  },

  // v4.4：ID が自動で入るか
  surveyPrefilled() {
    const S = CONFIG.survey;
    return S.prefillUrl ? S.prefillUrl.includes('ECHOID') : !!S.idEntry;
  },

  // v4.4：結果の数値もアンケートに入るか
  surveySendsData() {
    return !!CONFIG.survey.prefillUrl && CONFIG.survey.prefillUrl.includes('ECHODATA');
  },

  // v3：アンケートを開く（先に CSV と JSON を自動保存し、被験者 ID を自動入力する）
  // ※ポップアップを止められないよう、必ずボタンのクリックから同期的に呼ぶ
  openSurvey() {
    const S = CONFIG.survey;
    Recorder.event('survey_open', { prefilled: Recorder.surveyPrefilled(), withData: Recorder.surveySendsData(), autoSaved: S.autoSave && !Recorder.surveySaved });
    if (S.autoSave && !Recorder.surveySaved) {
      Recorder.download(`${Recorder.subjectId}_timeseries.csv`, Recorder.toCSV(), 'text/csv;charset=utf-8');
      Recorder.download(`${Recorder.subjectId}_profile.json`, Recorder.toJSON(), 'application/json');
      Recorder.surveySaved = true;
    }
    window.open(Recorder.surveyUrl(), '_blank', 'noopener');
    return Recorder.surveyPrefilled();
  },

  download(name, text, mime) {
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    Recorder.saved = true;
  },

  drawTimeline(canvas) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#0b1110';
    ctx.fillRect(0, 0, W, H);
    const segs = [1, 2, 3].filter(n => Recorder.stages[n] && Recorder.stages[n].samples.length);
    ctx.font = '11px monospace';
    if (!segs.length) {
      ctx.fillStyle = '#7d8b88';
      ctx.fillText('記録データがありません', 20, H / 2);
      return;
    }
    const padL = 34, padR = 12, padT = 20, padB = 18;
    const pw = W - padL - padR, ph = H - padT - padB;
    const durs = segs.map(n => { const S = Recorder.stages[n].samples; return S[S.length - 1].t + CONFIG.record.sampleIntervalMs; });
    const total = durs.reduce((a, b) => a + b, 0);
    // 軸
    ctx.strokeStyle = '#2a3633';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padL, padT); ctx.lineTo(padL, padT + ph); ctx.lineTo(padL + pw, padT + ph);
    ctx.stroke();
    ctx.fillStyle = '#7d8b88';
    ctx.fillText('1.0', 6, padT + 4);
    ctx.fillText('0', 18, padT + ph);
    let offset = 0;
    segs.forEach((n, si) => {
      const st = Recorder.stages[n];
      const X = t => padL + (offset + t) / total * pw;
      const Y = v => padT + (1 - v) * ph;
      // 境目
      ctx.strokeStyle = '#3c4a47';
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(X(0), padT); ctx.lineTo(X(0), padT + ph); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#7d8b88';
      ctx.fillText(`TEST 0${n}`, X(0) + 4, padT + ph - 4);
      // M と V
      [['M', '#7fe0c4'], ['V', '#f2b33d']].forEach(([key, color]) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        st.samples.forEach((s, i) => { const x = X(s.t), y = Y(s[key]); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
        ctx.stroke();
      });
      // 刺激
      ctx.fillStyle = '#ffffff';
      st.events.filter(e => e.type === 'stimulus').forEach(e => {
        const x = X(e.t);
        ctx.beginPath(); ctx.moveTo(x - 5, padT); ctx.lineTo(x + 5, padT); ctx.lineTo(x, padT + 8); ctx.closePath(); ctx.fill();
      });
      // スパイク
      ctx.strokeStyle = '#ff3b3b';
      ctx.lineWidth = 2;
      st.events.filter(e => e.type === 'spike').forEach(e => {
        const x = X(e.t);
        ctx.beginPath(); ctx.moveTo(x, padT + ph); ctx.lineTo(x, padT + ph - 10); ctx.stroke();
      });
      offset += durs[si];
    });
    // 凡例
    const lg = [['動体量 M', '#7fe0c4'], ['音量 V', '#f2b33d'], ['▼ 刺激', '#ffffff'], ['| スパイク', '#ff3b3b']];
    let lx = W - 330;
    lg.forEach(([label, color]) => { ctx.fillStyle = color; ctx.fillText(label, lx, 12); lx += 82; });
  }
};

/* =========================================================
   HUD：被験者バイタル監視バー
   ========================================================= */
/* =========================================================
   Score：各ステージ 100 点満点のスコア（v4）
   記録されたデータ（metrics と live）から計算するので、あとから JSON で同じ値を再計算できる
   ========================================================= */
const Score = {
  timeLimit(n) {
    const L = CONFIG.timeLimits;
    return n === 1 ? L.stage1QuestionSec * CONFIG.stage1.questions.length : (n === 2 ? L.stage2Sec : L.stage3Sec);
  },

  rankOf(p) {
    for (const [th, r] of CONFIG.score.ranks) if (p >= th) return r;
    return 'D';
  },

  fromMetrics(n, m, st) {
    const lv = st.live || {}, W = CONFIG.score;
    const r1 = x => Math.round(x * 10) / 10;
    let detail;
    if (n === 1) {
      // 回答の完了度 ＋ センサーの安定度（静止維持率 − 驚愕の回数）
      const total = CONFIG.stage1.questions.length;
      const completion = W.s1.completion * Math.min(1, (lv.answered || 0) / total);
      const still = Sensors.hasCam ? m.stillRate : 1;
      // v4.1：全体の時間切れで途中終了した場合、安定度は答えた割合だけ与える
      const frac1 = st.outcome === 'timeout' ? Math.min(1, (lv.answered || 0) / total) : 1;
      const stability = clamp(W.s1.stability * still - W.s1.spikePenalty * m.spikes, 0, W.s1.stability) * frac1;
      detail = { answered: lv.answered || 0, questions: total, completion: r1(completion), stability: r1(stability) };
    } else if (n === 2) {
      // 追従維持率 ＋ 息止め成功ボーナス − 動体ペナルティ
      // v4.1：全体の時間切れで途中終了した場合、追従率は遊べた時間の割合だけ与える
      const frac2 = st.outcome === 'timeout' ? clamp((st.timeMs || 0) / (CONFIG.timeLimits.stage2Sec * 1000), 0, 1) : 1;
      const track = (lv.eligibleMs ? (lv.insideMs || 0) / lv.eligibleMs : 0) * frac2;
      const breathRate = m.breathOkRate != null ? m.breathOkRate : (lv.breathSamples ? lv.breathOk / lv.breathSamples : 0);
      const trackPts = W.s2.track * track;
      const breathPts = W.s2.breath * breathRate;
      const penalty = W.s2.spikePenalty * m.spikesMotion + W.s2.avgMPenalty * m.avgM;
      detail = { trackRate: r1(track * 100), track: r1(trackPts), breathRate: r1(breathRate * 100), breath: r1(breathPts), penalty: r1(penalty) };
    } else {
      // シャットダウン進捗率 ＋ エラー窓の撃退数 ＋ カメラ塞ぎ防御 ＋ 早期達成の残り時間
      const progress = clamp(lv.progress || 0, 0, 100);
      const progressPts = W.s3.progress * progress / 100;
      const closedPts = Math.min(W.s3.closeMax, W.s3.closeEach * (lv.closed || 0));
      const coverPts = (lv.cover === 'covered' || lv.cover === 'skipped') ? W.s3.cover : 0;   // カメラが無い場合は満点扱い
      const timePts = W.s3.time * Math.min(1, (lv.earlyRemainSec || 0) / CONFIG.timeLimits.stage3Sec);
      detail = { progress: r1(progress), progressPts: r1(progressPts), closed: lv.closed || 0, closedPts: r1(closedPts),
                 cover: lv.cover || null, coverPts, earlyRemainSec: lv.earlyRemainSec || 0, timePts: r1(timePts) };
    }
    const raw = n === 1 ? detail.completion + detail.stability
      : n === 2 ? detail.track + detail.breath - detail.penalty
      : detail.progressPts + detail.closedPts + detail.coverPts + detail.timePts;
    return { score: Math.round(clamp(raw, 0, 100)), detail };
  }
};

const HUD = {
  waveM: [],
  waveV: [],
  waveLen: 100,        // 10 秒分（10Hz）
  lastNum: 0,
  flashUntil: 0,
  pendingMark: false,

  show(visible) {
    $('hud').classList.toggle('is-visible', visible);
  },

  setRecording(on) {
    const el = $('hud-rec');
    el.textContent = on ? '● REC 記録中' : '記録停止中';
    el.classList.toggle('is-rec', on);
  },

  setLevel(el, level) {
    el.classList.toggle('is-warn', level === 1);
    el.classList.toggle('is-danger', level === 2);
  },

  update(t, anomaly) {
    const M = Sensors.M, V = Sensors.V, b = Sensors.base();
    const stability = 100 * (1 - M);
    $('hud-motion-bar').style.width = (Sensors.hasCam ? stability : 0) + '%';
    $('hud-audio-bar').style.width = (Sensors.hasMic ? V * 100 : 0) + '%';
    $('hud-anomaly-bar').style.width = clamp(anomaly, 0, 100) + '%';

    if (t - HUD.lastNum >= 100) {
      HUD.lastNum = t;
      const mark = HUD.pendingMark;
      HUD.pendingMark = false;
      HUD.waveM.push({ v: M, mark });
      HUD.waveV.push({ v: V, mark });
      if (HUD.waveM.length > HUD.waveLen) HUD.waveM.shift();
      if (HUD.waveV.length > HUD.waveLen) HUD.waveV.shift();

      if (Sensors.hasCam) {
        $('hud-motion-val').textContent = Math.round(stability) + '%';
        HUD.setLevel($('hud-motion'), stability < 40 ? 2 : (stability < 70 ? 1 : 0));
      } else {
        $('hud-motion-val').textContent = 'N/A';
        HUD.setLevel($('hud-motion'), 0);
      }
      if (Sensors.hasMic) {
        const rel = Sensors.dB - b.dB0;
        $('hud-audio-val').textContent = (rel >= 0 ? '+' : '') + rel.toFixed(0) + 'dB';
        HUD.setLevel($('hud-audio'), V > 0.6 ? 2 : (V >= 0.3 ? 1 : 0));
      } else {
        $('hud-audio-val').textContent = 'N/A';
        HUD.setLevel($('hud-audio'), 0);
      }
      $('hud-anomaly-val').textContent = Math.round(anomaly) + '%';
      HUD.setLevel($('hud-anomaly'), anomaly > 80 ? 2 : (anomaly > 50 ? 1 : 0));

      HUD.drawWave($('hud-motion-wave'), HUD.waveM, '#7fe0c4');
      HUD.drawWave($('hud-audio-wave'), HUD.waveV, '#f2b33d');
    }
    if (HUD.flashUntil && t > HUD.flashUntil) {
      HUD.flashUntil = 0;
      $('hud').classList.remove('hud-flash');
    }
  },

  drawWave(canvas, buf, color) {
    const ctx = canvas.getContext('2d');
    const W = canvas.width, H = canvas.height;
    ctx.clearRect(0, 0, W, H);
    const step = W / (HUD.waveLen - 1);
    const start = HUD.waveLen - buf.length;
    ctx.strokeStyle = '#ff3b3b';
    ctx.lineWidth = 1;
    buf.forEach((p, i) => {
      if (p.mark) {
        const x = (start + i) * step;
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
      }
    });
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    buf.forEach((p, i) => {
      const x = (start + i) * step, y = H - 2 - p.v * (H - 4);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
  },

  flash(t) {
    $('hud').classList.add('hud-flash');
    HUD.flashUntil = t + 200;
    HUD.pendingMark = true;
  }
};

/* =========================================================
   FX：画面演出
   ========================================================= */
const FX = {
  flashTimes: [],
  commentCooldown: {},
  commentTimer: null,
  shakePx: 0,

  reset() {
    FX.glitch(0);
    FX.shake(0);
    FX.applyShake();
    FX.vignette(0);
    clearTimeout(FX.commentTimer);
    $('ai-comment').classList.remove('is-show');
    FX.commentCooldown = {};
    document.querySelectorAll('.stage').forEach(s => s.classList.remove('glitch', 'glitch-strong'));
    $('app').classList.remove('invert-flash', 'fade-black');
    $('flash-layer').classList.remove('is-on');
    // v2：カメラ映像・心拍・裏切り演出を片付ける
    if (typeof Horror !== 'undefined') Horror.stopAll();
    if (typeof CamFX !== 'undefined') CamFX.clear();
    $('s1-cam').classList.remove('is-on');
    $('s1-figure').classList.remove('is-off');
  },

  // v2：反応した瞬間に画面を裂く（短い 1 回の動きなので、明るさの点滅にはしない）
  tear() {
    const el = $('scr-play');
    el.classList.remove('tear');
    void el.offsetWidth;
    el.classList.add('tear');
    clearTimeout(FX.tearTimer);
    FX.tearTimer = setTimeout(() => el.classList.remove('tear'), 340);
    $('fx-glitch').style.opacity = '0.9';
  },

  canFlash(t) {
    FX.flashTimes = FX.flashTimes.filter(x => t - x < 1000);
    return FX.flashTimes.length < CONFIG.safety.maxFlashPerSec;
  },

  registerFlash(t) {
    FX.flashTimes.push(t);
    Sensors.suppressMotion(CONFIG.safety.flashMotionSuppressMs);
  },

  glitch(level) {
    document.querySelectorAll('.stage').forEach(st => {
      const active = st.id === 'stage' + Game.stage;
      st.classList.toggle('glitch', active && level > 0.15 && level <= 0.6);
      st.classList.toggle('glitch-strong', active && level > 0.6);
    });
    $('fx-glitch').style.opacity = (clamp(level, 0, 1) * 0.9).toFixed(3);
  },

  invertFlash() {
    const t = now();
    if (!FX.canFlash(t)) return false;
    FX.registerFlash(t);
    const app = $('app');
    app.classList.add('invert-flash');
    setTimeout(() => app.classList.remove('invert-flash'), 120);
    return true;
  },

  shake(px) {
    FX.shakePx = px;
  },

  applyShake() {
    const el = $('scr-play');
    if (FX.shakePx > 0.5) {
      const x = (Math.random() * 2 - 1) * FX.shakePx, y = (Math.random() * 2 - 1) * FX.shakePx;
      el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    } else if (el.style.transform) {
      el.style.transform = '';
    }
  },

  vignette(v) {
    $('fx-vignette').style.opacity = clamp(v, 0, 1).toFixed(3);
  },

  // key ごとに cooldownSec の間は同じ指摘を出さない（key が null なら常に表示）
  showComment(text, key, cooldownSec = CONFIG.stage1.commentCooldownSec, holdMs = 3000) {
    const t = now();
    if (key && FX.commentCooldown[key] > t) return false;
    if (key) FX.commentCooldown[key] = t + cooldownSec * 1000;
    const el = $('ai-comment');
    el.textContent = text;
    el.classList.add('is-show');
    clearTimeout(FX.commentTimer);
    FX.commentTimer = setTimeout(() => el.classList.remove('is-show'), holdMs);
    return true;
  }
};
