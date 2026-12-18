// PROTOCOL: ECHO — 設定：閾値・係数・画像パス・文言（予備実験ではこのファイルを編集する）
'use strict';

/* =========================================================
   ★ 授業用：制限時間（秒）。ここを変えるだけで、演出のタイミングも自動で配置し直される
   ========================================================= */
const STAGE1_QUESTION_LIMIT = 10;   // TEST 01：1 問あたりの制限時間（答えなければ自動で次へ）
const STAGE2_DURATION = 30;         // TEST 02：注視テストの時間（3 段階に等分、最後の 8 秒は息止め）※v4.1 で 45 → 30
const STAGE3_DURATION = 60;         // TEST 03：強制シャットダウンの時間（時間切れでも必ず終了する）
const STAGE3_SHOUT_ENABLED = false; // TEST 03：最後の叫び（v4.0 では使わない。true にすると復活）
const STAGE3_SHOUT_DURATION = 10;   // TEST 03：叫びを使う場合の時間
const TOTAL_DURATION = 300;         // v4.1：全体の制限時間（秒）。キャリブレーション開始から数え、過ぎたらどの場面でも結果画面（ID・スコア）へ移る。0 で無効

/* =========================================================
   CONFIG：閾値と係数（予備実験ではここを調整する）
   ========================================================= */
const CONFIG = {
  version: '5.2.2-sp',   // スマホ版（PC 版のデータと区別できるように）
  // アンケート（v4.2 から Microsoft Forms）。被験者 ID の事前入力を使う場合は idEntry を設定する
  //   例：idEntry: 'entry.123456789' → 開くときに ID が自動入力される
  //   空のままなら、ID をクリップボードにコピーしてからフォームを開く
  // v4.4：Microsoft Forms の「事前入力された URL」を prefillUrl に入れると、被験者 ID と結果の数値を回答欄に自動で入れて開く
  //   作り方：ID の欄に ECHOID、結果の欄に ECHODATA と入れて「事前入力された URL を取得」→ その URL をそのまま貼る
  //   空のままなら formUrl を開き、ID をコピーして貼り付けてもらう
  survey: {
    formUrl: 'https://forms.cloud.microsoft/r/WDpWZhET5f',
    prefillUrl: 'https://forms.cloud.microsoft/Pages/ResponsePage.aspx?id=qWO15txntkauWBaZ2Ig18qSxgxCa_OJFnWs0kd71uNZUOUJLSFRCNE9VN08yNldZT0JIRk1TRTFRUS4u&r20c541b94e0f4bb8b71f42d93731d753=ECHOID&rfa15c291623b45df9b429dd43ac7175d=ECHODATA',   // v4.4.2：被験者 ID と測定結果の事前入力 URL
    idEntry: '',                    // 被験者 ID の質問（例：'entry.123456789'）
    versionEntry: '',               // バージョン番号の質問（フォームに無ければ空のまま）
    pasteData: true,                // v4.4.1：事前入力 URL が無いとき、「ID をコピー」で ID と結果の数値をまとめてコピーし、アンケートの ID 欄に貼ってもらう
    autoSave: false                 // v4.4：参加者の端末にファイルを残さない（true でフォームを開く前に CSV と JSON を自動保存）
  },
  assets: {
    timeoutMs: 5000                 // （v3.3 以降は使わない：写真ファイルは読み込み終わるまで待つ）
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
    camIntervalMs: 100,             // 映像の更新間隔（スマホ版は軽くするため 66 → 100）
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
    reactVoice: 0.4,
    // v3：声の遅延エコー（マイクの音を遅らせて歪ませ、ヘッドホンに小さく返す）
    echoDelaySec: 2.5,
    echoMaxGain: 0.15,              // 返す音量の上限（ハウリング防止のため小さく）
    echoDrive: 40,                  // 歪みの強さ
    // v3：映像の遅延
    videoDelaySec: 2.0,
    // v3：カメラを手で塞いだ判定（映像の平均の明るさが急に落ちたとき）
    coverRatio: 0.35,               // 平常時の明るさのこの割合を下回ったら…
    coverMinLuma: 28,               // …またはこの明るさ（0〜255）を下回ったら塞いだとみなす
    coverHoldMs: 250,               // この時間続いたら確定
    // v4.3：カメラを塞ぐ前後の手の動きを「驚き」と数えない
    coverPreIgnoreMs: 1200,         // 暗くなり始める前のこの時間の動き（手を近づける動き）を、あとから無効にする
    coverReleaseIgnoreMs: 2000,     // 手を離したあと、この時間は動きを測らない（手を離す動き・カメラの明るさの再調整）
    faceCommitDelayMs: 1300,        // 驚いた顔の画像は、この時間カメラが塞がれなかったら確定する
    coverStepSec: 0.8,              // 塞いでいる間、音が近づいてくる間隔
    // v3：完全な暗転
    blackoutSec: 2.5,
    // v3：観測ログ
    obsLogLines: 6,
    obsCooldownSec: 2.5,
    // v3：実測値の読み上げを表示する時間
    recallShowSec: 5
  },
  // v3：効果音ファイル（index.html と同じフォルダに置く。無ければ合成音で代用）
  sfxFiles: {
    knock: './se_knock.mp3',
    whisper: './se_whisper.mp3',
    jumpscare: './se_jumpscare.mp3'
  },
  safety: {
    maxFlashPerSec: 3,              // フラッシュ・色反転の上限（WCAG 2.3.1 目安）
    flashMotionSuppressMs: 250      // フラッシュ直後は画面光の反射を動きと誤検知しないよう解析を止める
  },
  // v4：スコア（各ステージ 100 点満点）
  // v5.2：プレイ中はスコアを表示しない（点数を意識して反応を我慢すると、恐怖ではなく我慢の量を測ってしまうため）。結果画面では表示する
  showScoreDuringPlay: false,
  fullscreen: true,   // スマホ版：フルスクリーンにできる端末では全画面＋横向き固定
  score: {
    s1: { completion: 50, stability: 50, spikePenalty: 5 },               // 回答の完了度 ＋ センサーの安定度
    s2: { track: 80, breath: 20, spikePenalty: 4, avgMPenalty: 20 },        // 追従維持率 ＋ 息止め − 動き
    s3: { progress: 60, closeEach: 2, closeMax: 15, cover: 15, time: 10 },  // 進捗 ＋ 撃退数 ＋ 防御 ＋ 早期達成
    ranks: [[90, 'S'], [75, 'A'], [60, 'B'], [40, 'C'], [0, 'D']]           // 100 点換算のランク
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
      { text: 'この図形を、よく見てください。', stimulusAt: null, kind: 'self', camAt: 2.2, swapText: 'これは、あなたですか？', delay: true },
      { text: 'この部屋に、あなた以外の誰かがいますか？', stimulusAt: null, sfx: { at: 2.0, type: 'whisper', pan: 0.85, dur: 1.6, vol: 0.13 } },
      { text: '今、画面を見ていますか？', stimulusAt: 6.0 },
      { text: '本当に、一人ですか？', stimulusAt: null, kind: 'behind', camAt: 0.6, altText: 'その人は、今もそこにいますか？', sfx: { at: 0.4, type: 'footsteps', from: 0.9, to: 0, count: 5, interval: 0.45, volFrom: 0.06, volTo: 0.26 } },
      { text: 'テストを続けますか？', stimulusAt: null }
    ],
    enableAfterCamSec: 1.4,         // ライブ映像に切り替わってから回答できるまでの秒数
    behindRampSec: 3.0,             // 背後の存在が濃くなるまでの秒数
    echoFromQ: 7,                   // v3：この問から声の遅延エコーを返し始める
    echoGain: 0.6,                  // エコーの強さ（echoMaxGain に対する割合）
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
    radiusStart: 68, radiusEnd: 50, // 追従する円の半径（時間とともに小さくなる）※v4.1 で 60/40 → 68/50
    pathAmpX: [180, 220, 260],      // ※v4.1 で少し狭く      // 段階ごとの点の移動幅（横、px）
    pathAmpY: [120, 150, 180],      // ※v4.1 で少し狭く      // 段階ごとの点の移動幅（縦、px）
    pathFreq: [0.05, 0.07, 0.09],   // 段階ごとの点の速さ（Hz）※v4.1 でさらに遅く
    warpTimes: [17, 37, 63],        // 点が急にワープする時刻（全被験者で固定）※v4.1 で 8 回 → 3 回（30 秒版では 5.7・12.3・21 秒）
    warpPhase: 1.5,                 // ワープの大きさ（軌道上で進める量、ラジアン）※v4.1 で 2.0 → 1.5
    spikeJumpPhase: 0.5,            // 驚いて体が動いたときに点が跳ぶ量 ※v4.1 で 0.7 → 0.5
    graceSec: 3,                    // 開始直後にカーソル枠外を罰しない時間
    motionThreshold: 0.3,
    motionPenalty: 0.03,            // M × この値 / 秒
    voiceThreshold: 0.3,
    voicePenalty: 0.015,            // / 秒
    outPenalty: 0.03,               // カーソル枠外 / 秒 ※v4.1 で 0.04 → 0.03
    outRushPerSec: 0.9,             // ※v4.1 で 1.2 → 0.9             // 枠外の間、存在が一気に迫る速さ（見た目）
    outRushMax: 0.3,                // ※v4.1 で 0.4 → 0.3
    outRushDecay: 0.8,
    calmHoldSec: 3,
    recoverPerSec: 0.005,
    warningCooldownSec: 4,
    droneByPhase: [0.08, 0.16, 0.26],
    silenceSec: 50,                 // ここから無音にして…
    blackoutBeforeScareSec: 54.5,   // v3：ここから完全な暗転＋無音にして…
    jumpScareSec: 57,               // …この時刻にジャンプスケア（全被験者で固定）
    breathStartSec: 80,             // 残り 10 秒：息を止める指示
    breathThreshold: 0.12,          // これを超える音量は「呼吸音が聞こえる」とみなす
    breathPenalty: 0.04,
    blackoutBeforeBetrayalSec: 84,  // v3：ここから暗転して…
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
    maxErrors: 14,   // スマホ版：画面が小さく重くなるため 20 → 14
    timeLimitSec: 150,              // v3：240 秒 → 150 秒
    finishDelaySec: 2.5,
    bgMinOpacity: 0.12,             // 背景画像（img_error_corrupt）の濃さ：エラー 0 個
    bgMaxOpacity: 0.5,              // エラーが進捗停止の個数に達したときの濃さ
    // v2：パニック検知（動き・声が大きいとエラー増殖）と、安定時の停止
    panicThreshold: 0.35,           // max(M, V) がこれを超えるとパニック
    panicSpawnFactor: 0.35,         // パニック中はエラーの出現間隔をこの倍率にする
    panicShakePx: 12,               // パニック中に声でも揺れを足す量
    camWindowEvery: 3,              // この数ごとに 1 つ、エラー窓に自分の映像を映す
    // v3：進捗は「スペースキーを押している」かつ「動いていない」ときだけ進む
    progressRate: 1.3,              // 進捗 %/秒（動いていないとき）
    moveStopM: 0.2,                 // M がこれ以上なら進捗が止まる
    rollbackM: 0.5,                 // M がこれ以上なら進捗が戻る
    rollbackPerSec: 3,              // 戻る速さ %/秒
    // v3：特殊な窓（出る時刻は全被験者で固定）
    chaseTimes: [12, 33, 58, 80],   // カーソルを追いかけてくる窓
    chaseSpeed: 70,                 // 追いかける速さ px/秒
    delayTimes: [25, 52],           // 遅れた自分の映像に存在が近づく窓
    delayEntitySec: 6,              // 存在が近づききるまでの秒数
    trapTimes: [20, 45, 70],        // × を押すと顔が飛び出す罠の窓
    // v3：カメラを塞いでやり過ごす脅威
    coverThreatSec: 60,             // この時刻に暗転 → 脅威
    coverWindowSec: 8,              // 塞ぐための猶予
    coverNeedSec: 2,                // この秒数塞げば回避
    coverFailErrors: 5,             // 失敗するとエラーが増え…
    coverFailProgress: 10,          // …進捗がこの % 戻る
    // v3：最終認証（叫ぶ）
    shoutAtProgress: 90,
    shoutThreshold: 0.6,            // V がこれ以上の声を…
    shoutHoldSec: 2,                // …この秒数続ける
    shoutLimitSec: 25,              // この時間内に叫べなければ失敗
    echoGain: 0.8                   // Stage 3 のエコーの強さ（echoMaxGain に対する割合）
  }
};

/* =========================================================
   v4：制限時間に合わせて、演出のタイミングを自動で配置し直す
   （下の値は 90 秒版・150 秒版を基準にした時刻。ここで比例させる）
   ========================================================= */
(function applyDurations() {
  const S1 = CONFIG.stage1, S2 = CONFIG.stage2, S3 = CONFIG.stage3, H = CONFIG.horror;
  const r = x => Math.round(x * 100) / 100;
  S1.questionLimitSec = STAGE1_QUESTION_LIMIT;

  // TEST 02（基準 90 秒）
  const D2 = STAGE2_DURATION, k2 = D2 / S2.durationSec;
  S2.baseDurationSec = S2.durationSec;
  S2.durationSec = D2;
  S2.phaseSec = D2 / 3;
  S2.warpTimes = S2.warpTimes.map(t => r(t * k2));
  S2.sfx = S2.sfx.map(f => Object.assign({}, f, { at: r(f.at * k2) }));
  S2.jumpScareSec = r(S2.jumpScareSec * k2);
  S2.blackoutBeforeScareSec = r(S2.jumpScareSec - H.blackoutSec);
  S2.silenceSec = r(Math.min(S2.silenceSec * k2, S2.blackoutBeforeScareSec - 0.5));
  const longVer = D2 >= 90;
  S2.breathStartSec = D2 - (longVer ? 10 : 8);                    // 最後の 8 秒（90 秒版は 10 秒）は息止め
  S2.betrayalDurSec = longVer ? 3.5 : 2.5;
  S2.betrayalSec = r(D2 - S2.betrayalDurSec);
  S2.blackoutBeforeBetrayalSec = r(S2.betrayalSec - (longVer ? 2.5 : 1.5));

  // TEST 03（基準 150 秒）
  const D3 = STAGE3_DURATION, k3 = D3 / S3.timeLimitSec;
  S3.baseTimeLimitSec = S3.timeLimitSec;
  S3.timeLimitSec = D3;
  S3.chaseTimes = S3.chaseTimes.map(t => r(t * k3));
  S3.delayTimes = S3.delayTimes.map(t => r(t * k3));
  S3.trapTimes = S3.trapTimes.map(t => r(t * k3));
  S3.coverThreatSec = r(S3.coverThreatSec * k3);
  S3.shoutEnabled = STAGE3_SHOUT_ENABLED;
  S3.shoutLimitSec = STAGE3_SHOUT_DURATION;
  // 落ち着いて押し続ければ、制限時間の約 75% で終わる速さにする
  S3.progressRate = r((S3.shoutEnabled ? S3.shoutAtProgress : 100) / (D3 * 0.75));

  // 記録用：設定した制限時間
  CONFIG.timeLimits = {
    stage1QuestionSec: STAGE1_QUESTION_LIMIT,
    stage2Sec: D2,
    stage3Sec: D3,
    stage3ShoutEnabled: STAGE3_SHOUT_ENABLED,
    stage3ShoutSec: STAGE3_SHOUT_DURATION,
    totalSec: TOTAL_DURATION         // v4.1：全体の制限時間
  };
})();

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
    1: { title: 'TEST 01　キャリブレーション', body: `画面に表示される質問に「はい」「いいえ」で回答してください。<br>各質問の制限時間は ${STAGE1_QUESTION_LIMIT} 秒です。<br>楽な姿勢で、画面から目を離さないでください。<br><b>結果（スコア）は、テストが終わってから表示されます。</b>` },
    2: { title: 'TEST 02　注視テスト', body: `黒い点を囲む円の中に、<b>照準（黄色の十字）</b>を保ち続けてください。<br>画面のどこでも、指でなぞると照準が同じ向きに動きます（指で円が隠れないように）。<br>点は動き回り、ときどき跳びます。円は少しずつ小さくなります。<br>時間は ${STAGE2_DURATION} 秒です。<br>目を逸らさず、体を動かさず、声を出さないでください。<br><b>結果（スコア）は、テストが終わってから表示されます。</b>` },
    3: { title: 'TEST 03　強制シャットダウン', body: `システムに異常が発生しました。<br><b>画面左下の「強制終了」ボタンを長押しして</b>、ECHO を強制終了してください。動いている間は進みません。<br>出現するエラーは、右上の大きな × をタップして閉じてください。取り乱すと、エラーは増殖します。<br>制限時間は ${STAGE3_DURATION} 秒です。<br><b>結果（スコア）は、テストが終わってから表示されます。</b>` }
  },
  pauseReason: {
    esc: 'Esc キーによる中断',
    orientation: '画面が縦向きになったため中断しました（横向きに戻してから再開してください）',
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
  outcome: { clear: '完了', gameover: '失敗', abort: '中断', timeout: '全体の時間切れ', playing: '—' }
};

const DEBUG = new URLSearchParams(location.search).has('debug');
