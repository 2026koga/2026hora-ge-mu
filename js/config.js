// PROTOCOL: ECHO — 設定：閾値・係数・画像パス・文言（予備実験ではこのファイルを編集する）
'use strict';

/* =========================================================
   CONFIG：閾値と係数（予備実験ではここを調整する）
   ========================================================= */
const CONFIG = {
  version: '2.0',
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
    motionFullScale: 0.20,          // 変化画素の割合がこの値で M = 1
    // v2：カメラ映像を「中央（本人）」と「端（背景）」に分けて動きを測る
    centerRoi: { left: 0.30, right: 0.70, top: 0.05, bottom: 0.80 },
    edgeSide: 0.15,                 // 左右の端の幅（この割合より外側を背景とみなす）
    edgeTop: 0.12,                  // 上端の高さ
    edgeBottom: 0.70                // 背景として見る下限（机やキーボードの手元を除外）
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
    defaults: { muM: 0.01, sigmaM: 0.005, dB0: -55, muMc: 0.01, sigmaMc: 0.005, muMe: 0.01, sigmaMe: 0.005 } // キャリブレーション前の仮の値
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
    droneGainMax: 0.25,
    // v2：全体の音量の上限（リミッター）。これより大きい音は圧縮される
    limiterThresholdDb: -12,
    limiterRatio: 20
  },
  // v2：ホラー演出（カメラ映像・立体音響・心拍・ジャンプスケア）
  horror: {
    camW: 160, camH: 120,           // 演出用カメラ映像の解像度（低いほどざらつく）
    camIntervalMs: 66,              // 映像の更新間隔
    camLevels: 6,                   // 階調数
    hbBpmMin: 62, hbBpmMax: 140,    // 心拍のテンポ（静止時〜最大反応時）
    hbGainMin: 0.05, hbGainMax: 0.32,
    sfxMaxGain: 0.4,                // 足音・ささやきの音量の上限
    feedbackCooldownSec: 5,         // 驚愕スパイクへの指摘を同じ種類で繰り返さない間隔
    bgMotionThreshold: 0.35,        // 背景（端）の動きがこれを超え…
    bgCenterMax: 0.25,              // …本人（中央）の動きがこれ未満なら「背後で何か」
    bgCooldownSec: 20,
    jumpScareMs: 300,               // ジャンプスケアの表示時間（0.2〜0.4 秒）
    jumpScareNoiseGain: 0.6,
    jumpScareToneGain: 0.1,
    scareWindowSec: 2.0,            // ジャンプスケア後に反応を測る時間
    reactMotion: 0.35,              // 反応ありとみなす値（Stage 1 と同じ基準）
    reactVoice: 0.4
  },
  safety: {
    maxFlashPerSec: 3,              // フラッシュ・色反転の上限（WCAG 2.3.1 目安）
    flashMotionSuppressMs: 250      // フラッシュ直後は画面光の反射を動きと誤検知しないよう解析を止める
  },
  stage1: {
    // stimulusAt：サブリミナル刺激の時刻（v1 と同じ 3 回・同じ時刻）
    // kind：alone（回答を記憶）/ self（途中でライブ映像に切り替え）/ behind（自分の映像＋背後の存在）
    // camAt：ライブ映像に切り替える時刻、swapText：切り替え後の質問文、sfx：固定の効果音
    questions: [
      { text: 'この図形は左右対称ですか？', stimulusAt: null },
      { text: 'この図形は生き物に見えますか？', stimulusAt: null },
      { text: 'あなたは今、一人ですか？', stimulusAt: 4.0, kind: 'alone' },
      { text: '背後に気配を感じますか？', stimulusAt: null, sfx: { at: 1.0, type: 'footsteps', from: -1, to: -0.2, count: 6, interval: 0.5, volFrom: 0.04, volTo: 0.2 } },
      { text: 'この染みは顔に見えますか？', stimulusAt: 2.5 },
      { text: 'この図形を、よく見てください。', stimulusAt: null, kind: 'self', camAt: 2.2, swapText: 'これは、あなたですか？' },
      { text: 'この部屋に、あなた以外の誰かがいますか？', stimulusAt: null, sfx: { at: 2.0, type: 'whisper', pan: 0.85, dur: 1.6, vol: 0.13 } },
      { text: '今、画面を見ていますか？', stimulusAt: 6.0 },
      { text: '本当に、一人ですか？', stimulusAt: null, kind: 'behind', camAt: 0.6, altText: 'その人は、今もそこにいますか？', sfx: { at: 0.4, type: 'footsteps', from: 0.9, to: 0, count: 5, interval: 0.45, volFrom: 0.06, volTo: 0.26 } },
      { text: 'テストを続けますか？', stimulusAt: null }
    ],
    enableAfterCamSec: 1.4,         // ライブ映像に切り替わってから回答できるまでの秒数
    behindRampSec: 3.0,             // 背後の存在が濃くなるまでの秒数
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
    durationSec: 90,                // v2：180 秒 → 90 秒（30 秒 × 3 段階）
    phaseSec: 30,
    baseApproach: 0.7,              // 落ち着いていれば 90 秒時点の接近度
    radiusStart: 60, radiusEnd: 35, // 追従する円の半径（時間とともに小さくなる）
    pathAmpX: [200, 250, 300],      // 段階ごとの点の移動幅（横、px）
    pathAmpY: [130, 170, 210],      // 段階ごとの点の移動幅（縦、px）
    pathFreq: [0.07, 0.10, 0.13],   // 段階ごとの点の速さ（Hz）
    warpTimes: [9, 17, 26, 37, 45, 63, 70, 76],  // 点が急にワープする時刻（全被験者で固定）
    warpPhase: 2.4,                 // ワープの大きさ（軌道上で進める量、ラジアン）
    spikeJumpPhase: 0.9,            // 驚いて体が動いたときに点が跳ぶ量
    graceSec: 3,                    // 開始直後にカーソル枠外を罰しない時間
    motionThreshold: 0.3,
    motionPenalty: 0.03,            // M × この値 / 秒
    voiceThreshold: 0.3,
    voicePenalty: 0.015,            // / 秒
    outPenalty: 0.05,               // カーソル枠外 / 秒
    outRushPerSec: 1.2,             // 枠外の間、存在が一気に迫る速さ（見た目）
    outRushMax: 0.4,
    outRushDecay: 0.8,
    calmHoldSec: 3,
    recoverPerSec: 0.005,
    warningCooldownSec: 4,
    droneByPhase: [0.08, 0.16, 0.26],
    silenceSec: 50,                 // ここから無音にして…
    jumpScareSec: 57,               // …この時刻にジャンプスケア（全被験者で固定）
    breathStartSec: 80,             // 残り 10 秒：息を止める指示
    breathThreshold: 0.12,          // これを超える音量は「呼吸音が聞こえる」とみなす
    breathPenalty: 0.04,
    betrayalSec: 86.5,              // この時刻に静止していれば裏切り演出
    betrayalStillSec: 2,            // 直前この秒数、静止・無音を続けていることが条件
    betrayalStillM: 0.15,
    betrayalDurSec: 3.5,
    // 固定の効果音（at：秒、pan：−1 左〜1 右）
    sfx: [
      { at: 20, type: 'footsteps', from: -1, to: -0.3, count: 8, interval: 0.6, volFrom: 0.04, volTo: 0.24 },
      { at: 33, type: 'whisper', pan: 0.85, dur: 1.8, vol: 0.13 },
      { at: 40, type: 'footsteps', from: 1, to: 0, count: 10, interval: 0.5, volFrom: 0.05, volTo: 0.36 },
      { at: 64, type: 'whisper', pan: -0.9, dur: 1.6, vol: 0.15 },
      { at: 69, type: 'whisper', pan: 0.9, dur: 1.6, vol: 0.17 },
      { at: 73, type: 'footsteps', from: -0.6, to: 0, count: 6, interval: 0.4, volFrom: 0.1, volTo: 0.34 }
    ]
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
    bgMaxOpacity: 0.5,              // エラーが進捗停止の個数に達したときの濃さ
    // v2：パニック検知（動き・声が大きいとエラー増殖）と、安定時の停止
    panicThreshold: 0.35,           // max(M, V) がこれを超えるとパニック
    panicSpawnFactor: 0.35,         // パニック中はエラーの出現間隔をこの倍率にする
    panicShakePx: 12,               // パニック中に声でも揺れを足す量
    camWindowEvery: 3               // この数ごとに 1 つ、エラー窓に自分の映像を映す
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
    2: { title: 'TEST 02　注視テスト', body: '黒い点を囲む円の中に、マウスカーソルを保ち続けてください。<br>点は動き回り、ときどき跳びます。円は少しずつ小さくなります。<br>時間は 90 秒です。目を逸らさず、体を動かさず、声を出さないでください。' },
    3: { title: 'TEST 03　強制シャットダウン', body: 'システムに異常が発生しました。<br><b>スペースキーを押し続けて</b>、ECHO を強制終了してください。<br>出現するエラーは × で閉じてください。<br>冷静さを保つほど、早く終了できます。<br>取り乱すと、エラーは増殖します。' }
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
