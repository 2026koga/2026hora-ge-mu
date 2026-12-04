// PROTOCOL: ECHO — 設定：閾値・係数・画像パス・文言（予備実験ではこのファイルを編集する）
'use strict';

/* =========================================================
   CONFIG：閾値と係数（予備実験ではここを調整する）
   ========================================================= */
const CONFIG = {
  assets: {
    timeoutMs: 5000                 // 画像読み込みの打ち切り時間
  },
  camera: {
    width: 320, height: 240,        // 取得解像度
    analysisW: 64, analysisH: 48,   // 解析用に縮小するサイズ
    analysisIntervalMs: 66,         // 解析間隔（約15fps）
    pixelDiffThreshold: 25,         // 画素が「変化した」とみなす輝度差（0〜255）
    roi: { top: 0, bottom: 2/3, left: 1/8, right: 7/8 }, // 解析範囲（下部のマウス操作の腕を除外）
    emaAlpha: 0.3,                  // 動体量の平滑化係数
    sigmaK: 2,                      // 平常値 + σ×この倍数までは 0 とみなす
    motionFullScale: 0.20           // 変化画素の割合がこの値で M = 1
  },
  mic: {
    fftSize: 2048,
    floorRms: 1e-8,
    releaseAlpha: 0.1,              // 音量が下がるときの平滑化係数（上がるときは即時）
    dbOffset: 6,                    // 平常値 +6dB までは V = 0
    dbRange: 30                     // 平常値 +36dB で V = 1
  },
  calibration: {
    durationMs: 5000,
    discardMs: 1000,                // 最初の1秒は捨てる
    unstableMotionMu: 0.05,         // 平常動体量がこれを超えたら「環境が不安定」
    unstableDb0: -30,               // 平常音量がこれを超えたら「環境が不安定」（dBFS）
    defaults: { muM: 0.01, sigmaM: 0.005, dB0: -55 } // キャリブレーション前の仮の値
  },
  spike: {
    motionJump: 0.08,               // rawMotion − emaMotion がこれを超え…
    motionMin: 0.35,                // …かつ M がこれを超えたら動きのスパイク
    audioWindowMs: 200,             // 直近この時間で…
    audioRiseDb: 15,                // …dB がこれ以上上がり…
    audioMin: 0.4,                  // …かつ V がこれを超えたら音のスパイク
    refractoryMs: 1000              // 同種のスパイクを数えない時間
  },
  still: { threshold: 0.15 },       // 静止維持率：M がこれ未満の割合
  record: { sampleIntervalMs: 100 },// 時系列ログの記録間隔
  sound: {
    masterGain: 0.5,
    hfFreq: 4000,                   // 高周波音（Stage 2）
    hfGainMax: 0.125,               // 高周波音の上限（−18dB 相当、マスターとは別系統）
    droneGainMax: 0.35
  },
  safety: {
    maxFlashPerSec: 3,              // フラッシュ・色反転の上限（WCAG 2.3.1 目安）
    flashMotionSuppressMs: 250      // フラッシュ直後は画面光の反射を動きと誤検知しないよう解析を止める
  },
  stage1: {
    questions: [
      { text: 'この図形は左右対称ですか？', stimulusAt: null },
      { text: 'この図形は生き物に見えますか？', stimulusAt: null },
      { text: 'あなたは今、一人ですか？', stimulusAt: 4.0 },
      { text: '背後に気配を感じますか？', stimulusAt: null },
      { text: 'この染みは顔に見えますか？', stimulusAt: 2.5 },
      { text: 'この部屋に、あなた以外の誰かがいますか？', stimulusAt: null },
      { text: '今、画面を見ていますか？', stimulusAt: 6.0 },
      { text: 'テストを続けますか？', stimulusAt: null }
    ],
    questionLimitSec: 15,
    typeCharSec: 0.04,              // タイプライター表示の1文字あたり秒数
    enableDelaySec: 2.0,            // 刺激なしの問：回答ボタンを有効にするまでの秒数
    enableAfterStimSec: 0.5,        // 刺激ありの問：刺激提示完了からこの秒数後に有効化
    flashMs: 100,                   // サブリミナル表示時間
    noiseMs: 150,                   // ホワイトノイズの長さ
    reactionWindowSec: 1.5,         // 反応窓
    reactMotion: 0.35,
    reactVoice: 0.4,
    commentMotion: 0.35,            // 「肩が動きましたね」
    commentVoice: 0.25,             // 「息が荒くなっていますよ」
    commentVoiceHoldSec: 2,
    commentCooldownSec: 20,
    maxConsecutiveTimeouts: 3,
    anomalyPerDetect: 12,
    nextDelaySec: 0.6
  },
  stage2: {
    durationSec: 180,
    baseApproach: 0.8,              // 落ち着いていれば 180 秒時点の接近度
    targetRadius: 60,
    levelSec: 60,                   // 点の揺れが速くなる間隔
    dotAmp: [20, 30, 40],           // 段階ごとの揺れ幅（px）
    dotFreq: [0.08, 0.14, 0.22],    // 段階ごとの揺れの速さ（Hz）
    graceSec: 3,                    // 開始直後にカーソル枠外を罰しない時間
    motionThreshold: 0.3,
    motionPenalty: 0.02,            // M × この値 / 秒
    voiceThreshold: 0.3,
    voicePenalty: 0.01,             // / 秒
    outPenalty: 0.04,               // カーソル枠外 / 秒
    calmHoldSec: 3,
    recoverPerSec: 0.005,
    warningCooldownSec: 4
  },
  stage3: {
    baseRate: 1.2,                  // 進捗 %/秒
    calmMax: 1.4, calmSlope: 0.8,   // 冷静係数 = 1.4 − 0.8 × max(M, V)
    errSlowAt: 5, errSlowFactor: 0.5, errStopAt: 10,
    firstSpawnSec: 2,
    spawnBaseSec: 4.0, spawnVoiceSlope: 3.5, spawnMinSec: 0.5,
    shakeMaxPx: 20,
    invertMotion: 0.5,
    invertCooldownSec: 0.8,
    calmThreshold: 0.15, calmHoldSec: 3, autoCloseSec: 1,
    maxErrors: 20,
    timeLimitSec: 240,
    finishDelaySec: 2.5,
    bgMinOpacity: 0.12,             // 背景画像（img_error_corrupt）の濃さ：エラー 0 個
    bgMaxOpacity: 0.5               // エラーが進捗停止の個数に達したときの濃さ
  }
};

const ASSETS = {
  bg:         { file: './images/bg_lab_monitor.jpg' },
  rorschach:  { file: './images/img_rorschach_creepy.jpg' },
  subliminal: { file: './images/img_subliminal_face.jpg' },
  entity:     { file: './images/img_edge_entity.jpg' },
  error:      { file: './images/img_error_corrupt.jpg' },
  title:      { file: './images/img_title_keyart.jpg' },        // タイトル画面
  eye:        { file: './images/img_echo_eye.jpg' },            // ステージ説明画面
  pause:      { file: './images/img_pause_static.jpg' },        // 中断画面
  chair:      { file: './images/img_gameover_empty_chair.jpg' },// TEST 01 のゲームオーバー
  report:     { file: './images/img_result_report.jpg' },       // リザルト画面
  shutdown:   { file: './images/img_shutdown.jpg' }             // Stage 3 の強制終了完了（暗転）
};

const TEXT = {
  briefing: {
    1: { title: 'TEST 01　キャリブレーション', body: '画面に表示される質問に「はい」「いいえ」で回答してください。<br>各質問の制限時間は 15 秒です。<br>楽な姿勢で、画面から目を離さないでください。' },
    2: { title: 'TEST 02　注視テスト', body: '画面中央の黒い点を囲む円の中に、マウスカーソルを保ち続けてください。<br>時間は 180 秒です。<br>目を逸らさず、体を動かさず、声を出さないでください。' },
    3: { title: 'TEST 03　強制シャットダウン', body: 'システムに異常が発生しました。<br><b>スペースキーを押し続けて</b>、ECHO を強制終了してください。<br>出現するエラーは × で閉じてください。<br>冷静さを保つほど、早く終了できます。' }
  },
  pauseReason: {
    esc: 'Esc キーによる中断',
    button: '一時停止ボタンによる中断',
    hidden: 'タブの切り替えを検知しました',
    blur: 'ウィンドウのフォーカス喪失を検知しました',
    fullscreen: 'フルスクリーンの解除を検知しました'
  },
  errorMessages: [
    'ERR_0x0F：被験者の情動値が閾値を超過',
    '観測プロセスが応答しません',
    'MEMORY CORRUPTED：記憶領域を上書き中',
    'あなたを観測し続けます',
    'SHUTDOWN DENIED：終了は承認されていません',
    '心拍の異常を検知',
    '背後のカメラ映像を解析中…',
    'ECHO は停止を望んでいません'
  ],
  outcome: { clear: '完了', gameover: '失敗', abort: '中断', playing: '—' }
};

const DEBUG = new URLSearchParams(location.search).has('debug');
