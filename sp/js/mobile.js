// PROTOCOL: ECHO — スマホ版だけの追加処理（PC 版のファイルには入れない）
// ・最初に「横画面推奨・イヤホン推奨・スマホを固定」の案内画面を出す
// ・縦向きになったら案内を出し、プレイ中なら一時停止する
// ・TEST 02：画面のどこでも指でなぞると、照準が同じ向きに動く（指で円が隠れないように）
// ・TEST 03：スペースキーの代わりに、画面左下の「強制終了」ボタンを長押しする
// ・TEST 03：エラーの × を大きくし、触れた瞬間に閉じる（もう一方の指で長押し中でも押せる）
'use strict';

const Mobile = {
  lastTouch: null,     // TEST 02 の相対移動用（前回の指の位置）

  isPortrait() {
    return window.innerHeight > window.innerWidth;
  },

  // 画面上の位置 → ゲーム内（1280×720）の座標
  toApp(clientX, clientY) {
    const r = $('app').getBoundingClientRect();
    return { x: (clientX - r.left) / Game.scale, y: (clientY - r.top) / Game.scale };
  },

  setup() {
    // 縦向きの案内は、拡大縮小される #app の外に置く
    document.body.appendChild($('rotate-overlay'));
    $('btn-intro-ok').addEventListener('click', () => {
      Sound.init();   // iPhone では、音はタップのあとでないと鳴らせない
      Game.go('title');
    });
    Mobile.updateOrientation();
    window.addEventListener('resize', Mobile.updateOrientation);
    window.addEventListener('orientationchange', () => setTimeout(Mobile.updateOrientation, 200));
    Mobile.bindTouch();
    Mobile.bindHoldButton();
    Mobile.setupSurveyLink();
    document.addEventListener('contextmenu', e => { if (Game.state !== 'title' && Game.state !== 'intro') e.preventDefault(); });
  },

  updateOrientation() {
    const portrait = Mobile.isPortrait();
    document.body.classList.toggle('is-portrait', portrait);
    const st = $('intro-status');
    if (st) {
      st.textContent = portrait ? '⟲ いまは縦向きです。横向きにしてください。' : '✓ 横向きになっています。';
      st.classList.toggle('is-ok', !portrait);
    }
    if (portrait && Game.state === 'play' && !Game.paused) Game.pause('orientation');
  },

  bindTouch() {
    const onTouch = (e, start) => {
      if (!e.touches.length) return;
      const inPlay = Game.state === 'play' && !Game.paused;
      if (inPlay && Game.stage === 2) {
        // 相対移動：指を動かした分だけ照準を動かす（どこを触っても良い）
        const t = e.touches[0];
        if (!start && Mobile.lastTouch) {
          const dx = (t.clientX - Mobile.lastTouch.x) / Game.scale;
          const dy = (t.clientY - Mobile.lastTouch.y) / Game.scale;
          if (!Game.mouse.valid) { Game.mouse.x = 640; Game.mouse.y = 392; }
          Game.mouse.x = clamp(Game.mouse.x + dx * CONFIG.mobile.dragGain, 0, 1280);
          Game.mouse.y = clamp(Game.mouse.y + dy * CONFIG.mobile.dragGain, 64, 720);
          Game.mouse.valid = true;
        }
        Mobile.lastTouch = { x: t.clientX, y: t.clientY };
        e.preventDefault();
        return;
      }
      // それ以外：長押しボタン以外の指の位置を、マウスの位置として扱う（TEST 03 の追ってくる窓など）
      for (const t of e.touches) {
        if (t.target && t.target.closest && t.target.closest('#s3-hold')) continue;
        const p = Mobile.toApp(t.clientX, t.clientY);
        Game.mouse.x = p.x;
        Game.mouse.y = p.y;
        Game.mouse.valid = true;
        break;
      }
      if (inPlay && !start) e.preventDefault();   // プレイ中は画面がスクロール・拡大しないように
    };
    window.addEventListener('touchstart', e => onTouch(e, true), { passive: true });
    window.addEventListener('touchmove', e => onTouch(e, false), { passive: false });
    window.addEventListener('touchend', e => { if (!e.touches.length) Mobile.lastTouch = null; });
    window.addEventListener('touchcancel', () => { Mobile.lastTouch = null; });
  },

  // v4.2：アンケートは本物のリンク（<a>）にする。スマホのブラウザは、ボタンから window.open で開く新しいタブを止めることがあるため
  surveyUrl() {
    const S = CONFIG.survey;
    const url = new URL(S.formUrl);
    if (S.idEntry) {
      url.searchParams.set('usp', 'pp_url');
      url.searchParams.set(S.idEntry, Recorder.subjectId);
      if (S.versionEntry) url.searchParams.set(S.versionEntry, CONFIG.version);
    }
    return url.toString();
  },

  setupSurveyLink() {
    const old = $('btn-survey');
    const a = document.createElement('a');
    a.id = 'btn-survey';
    a.className = old.className;
    a.textContent = old.textContent;
    a.target = '_blank';
    a.rel = 'noopener';
    a.href = CONFIG.survey.formUrl;
    old.replaceWith(a);   // PC 版の click 処理（window.open）は外れる
    a.addEventListener('click', () => {
      const S = CONFIG.survey;
      a.href = Mobile.surveyUrl();
      if (!S.idEntry) Game.copyId();
      Recorder.event('survey_open', { prefilled: !!S.idEntry, autoSaved: S.autoSave && !Recorder.surveySaved, via: 'link' });
      if (S.autoSave && !Recorder.surveySaved) {
        Recorder.download(`${Recorder.subjectId}_timeseries.csv`, Recorder.toCSV(), 'text/csv;charset=utf-8');
        Recorder.download(`${Recorder.subjectId}_profile.json`, Recorder.toJSON(), 'application/json');
        Recorder.surveySaved = true;
      }
      const note = $('survey-note');
      note.innerHTML = S.idEntry
        ? 'アンケートを新しいタブで開きました（被験者 ID は入力済みです）。'
        : `アンケートを新しいタブで開きました。<br>最初の質問に、被験者 ID <b>${escapeHtml(Recorder.subjectId)}</b> を入力してください（コピー済み）。<br>開かない場合は <a href="${a.href}" target="_blank" rel="noopener">ここをタップ</a>`;
      note.hidden = false;
      // リンクの通常の動き（新しいタブで開く）はそのまま
    });
  },

  bindHoldButton() {
    const b = $('s3-hold');
    const press = on => {
      const ok = on && Game.state === 'play' && !Game.paused && Game.stage === 3;
      b.classList.toggle('is-pressed', !!ok);
      if (Game.stage === 3) Stage3.setHolding(!!ok);
    };
    b.addEventListener('pointerdown', e => {
      e.preventDefault();
      try { b.setPointerCapture(e.pointerId); } catch (err) { /* 古いブラウザ */ }
      press(true);
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => b.addEventListener(ev, () => press(false)));
    b.addEventListener('click', e => e.preventDefault());
  }
};

/* ---------- 設定（スマホ版だけ） ---------- */
CONFIG.mobile = {
  dragGain: 1.0        // TEST 02：指を動かした量に対する照準の動く量
};

/* ---------- 既存の処理に、スマホ用の動きを足す ---------- */
(function patch() {
  Game.state = 'intro';   // 最初は案内画面

  // フルスクリーンにできる端末（Android など）では、横向きに固定する
  Game.enterFullscreen = function () {
    const el = document.documentElement;
    const lock = () => {
      try { if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {}); } catch (e) { /* 非対応 */ }
    };
    if (document.fullscreenElement) { lock(); return; }
    try {
      if (el.requestFullscreen) el.requestFullscreen().then(lock).catch(() => {});
      else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
    } catch (e) { /* iPhone などはフルスクリーン不可。そのまま続行 */ }
  };

  // 一時停止したら長押しを離したことにする
  const origPause = Game.pause;
  Game.pause = function (reason) {
    origPause.call(Game, reason);
    if (Game.stage === 3 && typeof Stage3 !== 'undefined') {
      Stage3.setHolding(false);
      $('s3-hold').classList.remove('is-pressed');
    }
  };
  // 縦向きのままでは再開しない
  const origResume = Game.resume;
  Game.resume = function () {
    if (Mobile.isPortrait()) {
      $('pause-reason').textContent = TEXT.pauseReason.orientation;
      return;
    }
    origResume.call(Game);
  };

  // TEST 02：開始時に照準を点の位置に置く（指を置いた場所に飛ばない相対移動のため）
  const origS2Start = Stage2.start;
  Stage2.start = function () {
    origS2Start.call(Stage2);
    Game.mouse.x = Stage2.dotX;
    Game.mouse.y = Stage2.dotY + 64;
    Game.mouse.valid = true;
    Mobile.lastTouch = null;
    Stage2.drawCursor();
    $('s2-guide').textContent = '画面のどこでも指でなぞって、黄色の照準を円の中に保ってください';
  };

  // TEST 03：開始時に長押しボタンの状態を戻す
  const origS3Start = Stage3.start;
  Stage3.start = function () {
    $('s3-hold').classList.remove('is-pressed');
    origS3Start.call(Stage3);
  };

  // TEST 03：× ボタンは触れた瞬間に閉じる（click を待たないので、長押し中のもう一方の指でも押せる）
  const origMake = Stage3.makeWindow;
  Stage3.makeWindow = function (title, bodyHtml, cls) {
    const w = origMake.call(Stage3, title, bodyHtml, cls);
    const old = w.querySelector('.error-close');
    const btn = old.cloneNode(true);   // PC 版の click 処理を外す
    old.replaceWith(btn);
    btn.addEventListener('pointerdown', e => {
      e.preventDefault();
      e.stopPropagation();
      if (w._tapClosed || Game.paused) return;
      w._tapClosed = true;
      Stage3.closeError(w, true);
    });
    // 画面の端からはみ出さない位置に置き直す（窓が大きくなった分）
    w.style.left = clamp(parseFloat(w.style.left), 10, 1280 - 420) + 'px';
    w.style.top = clamp(parseFloat(w.style.top), 50, 656 - 270) + 'px';
    return w;
  };

  // 記録：スマホ版で遊んだことを JSON に残す（既存の項目はそのまま）
  const origJSON = Recorder.toJSON;
  Recorder.toJSON = function () {
    const o = JSON.parse(origJSON.call(Recorder));
    o.platform = {
      type: 'mobile',
      touch: ('ontouchstart' in window) || navigator.maxTouchPoints > 0,
      viewport: `${window.innerWidth}x${window.innerHeight}`,
      orientation: Mobile.isPortrait() ? 'portrait' : 'landscape',
      stage3Input: 'hold-button',
      stage2Input: 'relative-drag'
    };
    return JSON.stringify(o, null, 2);
  };

  // 結果画面を出すときに、リンク先（ID 入り）を用意しておく
  const origShow = Game.showResult;
  Game.showResult = function () {
    origShow.call(Game);
    const a = $('btn-survey');
    if (a && a.tagName === 'A') a.href = Mobile.surveyUrl();
    $('scr-result').scrollTop = 0;
  };

  window.addEventListener('DOMContentLoaded', () => Mobile.setup());
})();
